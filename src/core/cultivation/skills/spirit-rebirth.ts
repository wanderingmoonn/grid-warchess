/**
 * 重生：灵体消耗一次行动，重塑肉身。
 *
 * ⚠️ 红线：本文件不许 import `../units.ts`（原因见 sky-step.ts 顶部）。
 */
import type { SkillDef } from '../../types.ts';
import { registerSkill } from '../../skill-decl.ts';
import { isSpirit } from '../identity.ts';
import {
  getRank,
  expForRank,
  getMaxHp,
  totalHpBonusForRank,
  cleanupAfterRankDrop,
  REALMS,
} from '../progression.ts';

// ── 数值 ──────────────────────────────────────────
/** 重生要跌几个境界 */
export const SPIRIT_REBIRTH_RANK_DROP = 1;
/** 重生后修为按"那一境的门槛"的多少分之一算 */
export const SPIRIT_REBIRTH_EXP_DIV = 2;
/** 重生后恢复多少比例的最大生命 */
export const SPIRIT_REBIRTH_HP_RATIO = 0.1;

// ── 数据 ──────────────────────────────────────────
export const SPIRIT_REBIRTH_SKILL: SkillDef = {
  id: 'spirit-rebirth',
  name: '重生',
  summary:
    `重塑肉身：修为按 1/${SPIRIT_REBIRTH_EXP_DIV} 重算并强制降 ${SPIRIT_REBIRTH_RANK_DROP} 境，` +
    `恢复 ${Math.round(SPIRIT_REBIRTH_HP_RATIO * 100)}% 最大生命。`,
  effect: 'spirit-rebirth',
  cooldown: 0,
  multiCast: false,
};

// ── 实现 ──────────────────────────────────────────

registerSkill({
  id: 'spirit-rebirth',
  run: (c) => {
    const { self, state } = c;
    if (!isSpirit(self)) {
      c.result.ok = false;
      c.result.reason = '只有灵体能重生';
      return;
    }
    const originType = self.custom?.originType as string | undefined;
    if (!originType) {
      c.result.ok = false;
      c.result.reason = '本源已散失，无法重生';
      return;
    }

    // 此时 TS 已经知道 originType 是 string
    const originDef = state.unitTypes[originType];
    if (!originDef) {
      c.result.ok = false;
      c.result.reason = '本源已散失，无法重生';
      return;
    }

    const oldRank = getRank(self);
    const newRank = Math.max(0, oldRank - SPIRIT_REBIRTH_RANK_DROP);
    /*
     * 新经验：目标等级的**起点**，加上"下一级门槛的一半"那一段的一半——
     * 但**必须夹在 [该级下限, 下一级门槛) 之间**（2026-12-14 修）。
     *
     * ── 原来那一版会掉两级 ──────────────────────────────────────
     *
     * 原文是 `floor(expForRank(newRank) / 2)`。可是 `expForRank(r)` 是
     * **累计**门槛（从 0 级到 r 级的全部经验），它的**一半绝对不等于**
     * "r 级里的某个位置"——等级越高、前面那段占比越大，一半越容易落回 r-1。
     *
     * 实测（q=0.05 的旧曲线就已经错，不是这次改系数引起的）：
     *   掉到 3 级：给 66，可 3 级的下限是 70  → 反推出 **2 级**
     *   掉到 4 级：给 111，下限 133           → 反推出 **3 级**
     *   掉到 5 级：给 180，下限 222           → 反推出 **4 级**
     *
     * 也就是说「灵体重生」在 4~6 级一直是**掉两级**，和技能写的"降一级"不符。
     * 2026-12-14 改系数（0.05→0.1）之后 3~5 级仍然错，测试直接抓到了。
     *
     * ── 现在的算法 ──────────────────────────────────────────────
     *
     *   下限 = expForRank(newRank - 1)      （0 级是 0）
     *   宽度 = expForRank(newRank) - 下限   （这一级本身要付多少）
     *   给   = 下限 + floor(宽度 / 2)        ← 站在这一级的一半处
     *
     * 语义和原来一样（"重生后大概练回一半"），但它**保证落在目标等级里**：
     * 等级是显式存的（`custom.rank = newRank`），经验只决定"离下一级还有多远"。
     */
    const floorExp = newRank <= 0 ? 0 : expForRank(newRank - 1);
    const width = Math.max(0, expForRank(newRank) - floorExp);
    const newExp = floorExp + Math.floor(width / SPIRIT_REBIRTH_EXP_DIV);

    // 合并技能（saved ∪ current，按 id 去重）
    const savedExtraSkills = (self.custom?.savedExtraSkills as SkillDef[]) ?? [];
    const currentExtraSkills = self.extraSkills ?? [];
    const mergedExtraSkills = [...savedExtraSkills];
    for (const k of currentExtraSkills) {
      if (!mergedExtraSkills.some((m) => m.id === k.id)) mergedExtraSkills.push(k);
    }
    // 合并能力
    const savedExtraAbilities = (self.custom?.savedExtraAbilities as string[]) ?? [];
    const currentExtraAbilities = self.extraAbilities ?? [];
    const mergedExtraAbilities = [...savedExtraAbilities];
    for (const id of currentExtraAbilities) {
      if (!mergedExtraAbilities.includes(id)) mergedExtraAbilities.push(id);
    }

    // 清 custom 上的灵体暂存字段，保留 rank / lifespan / exp
    const cachedLifespan = self.custom?.lifespan;
    self.custom = { rank: newRank, exp: newExp };
    if (typeof cachedLifespan === 'number') (self.custom as any).lifespan = cachedLifespan;

    self.type = originType;
    self.extraSkills = mergedExtraSkills;
    self.extraAbilities = mergedExtraAbilities;
    // maxHpBonus 按降级后 rank 重算（当前包内唯一来源是升级，安全）。
    // 用"累计值"而不是"逐级作差"：这样和升级路径（addExp 走 maxHpDeltaBetween）
    // 读的是同一个数，重生再练回来不会多出或少掉几点。
    self.maxHpBonus = totalHpBonusForRank(newRank);

    // 血量按比例恢复
    self.hp = Math.max(1, Math.ceil(getMaxHp(state, self) * SPIRIT_REBIRTH_HP_RATIO));
    // 行动状态：本回合不能再行动
    self.moved = true;
    self.acted = true;
    // 清技能状态
    delete self.skillCd;
    delete self.skillCharge;
    delete self.skillTurn;

    // 降级清理（跌破道果门槛时移除 spirit-ascension）
    cleanupAfterRankDrop(self, newRank);

    c.result.log = `${originDef.name} 从灵体重塑肉身（降为 ${REALMS[newRank]} 期，恢复 ${self.hp} 点生命）`;
  },
  ready: (_s, u) => {
  if (!isSpirit(u)) return '只有灵体能重生';
  if (!u.custom?.originType) return '本源已散失，无法重生';
  return true;
},
});
