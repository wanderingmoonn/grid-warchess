/**
 * 血祭：魔修的立身之本。
 *
 * ── 设计（2026-11-07 敲定）────────────────────────────────────────
 *
 * · 以**自己为圆心**抽取一圈精血，不分敌我。所以它不是"对着敌人放"，
 *   是"站在哪儿放"——站位本身就是要付的代价。
 * · 修为按**实际掉血**折算，不是按人头、也不走 `calcKillExp` 的每回合上限。
 *   这是魔修的主成长途径（打坐只有 1 点，历练转化效率只有 0.5——见 stats.ts）。
 * · 折算率随境界下降：`1 / (1 + 0.5 × 境界)`。境界越高，同一次血祭越不值钱，
 *   于是"以命换道"在后期变成一件极不划算的事——这正是要的。
 * · 每次释放减 1 年寿元。寿元本来就挂在境界上，这条等于把"修炼速度"
 *   直接接到了"还能活多久"上。
 *
 * ── 两条底线（2027-01-01 用户重定）────────────────────────────────
 *
 * 1. **友军和敌军一视同仁，也能被抽死**：不再留 1 血。
 *    代价：献祭自家兵能刷到击杀奖励（击杀数/老兵不死这类），这是明知的设计代价。
 *    实战里"先抽死自家兵再转身打人"比"抽一圈敌军"更少见，留着当魔修的玩法。
 * 2. **友军的伤害只算 25% 修为，且不给战斗历练**：
 *    - 友军也能炼，但绝不能让"围一圈自己的肉盾"成为最优刷法；
 *    - 打自己人不算战斗 → 不报 `dealDamage`（规则层同阵营也不报），只有打敌军的
 *      实际伤害才进战斗历练仓库（境界高了靠历练转化那半份）。
 *
 * ⚠️ 红线：本文件不许 import `../units.ts`（原因见 sky-step.ts 顶部）。
 */
import { inBoundsOn } from '../../query.ts';
import { EARTH } from '../../board.ts';
import type { GameState, Unit, SkillDef } from '../../types.ts';
import { registerSkill } from '../../skill-decl.ts';
import { distToUnit, unitsOnBoard } from '../../query.ts';
import { boardIdOf } from '../../board.ts';
import { addExp, getRank } from '../progression.ts';
import { burnHeavenlyDecay } from '../abilities/defier.ts';

// ── 数值 ──────────────────────────────────────────
/** 基础半径（格）。0 级就是四邻一圈 */
export const BLOOD_RITE_RADIUS_BASE = 1;
/** 境界每提高这么多级，半径再 +1 格 */
export const BLOOD_RITE_RADIUS_STEP = 3;
/** 每 1 点伤害折算多少修为（未按境界衰减前） */
export const BLOOD_RITE_EXP_PER_DAMAGE = 1.5;
/** 每级境界让折算率衰减多少：1 / (1 + 0.5 × 境界) */
export const BLOOD_RITE_EXP_DECAY = 0.5;
/** 打在友军身上的伤害，只按这个比例折算修为 */
export const BLOOD_RITE_ALLY_EXP_MUL = 0.25;
/** 每次释放要付多少年寿元 */
export const BLOOD_RITE_LIFESPAN_COST = 1;

/** 某个境界的血祭半径 */
export function bloodRiteRadiusForRank(rank: number): number {
  return BLOOD_RITE_RADIUS_BASE + Math.floor(Math.max(0, rank) / BLOOD_RITE_RADIUS_STEP);
}

/**
 * 某个境界下"每点伤害能折多少修为"。
 *
 * 面板直接印百分比，所以它是公开数值；改成查表或曲线也只需要动这一个函数。
 */
export function bloodRiteExpMul(rank: number): number {
  return BLOOD_RITE_EXP_PER_DAMAGE / (1 + Math.max(0, rank) * BLOOD_RITE_EXP_DECAY);
}

/** 血祭覆盖的格子（以自己为圆心的曼哈顿圆盘，含四角） */
export function bloodRiteCells(s: GameState, self: Unit, radius: number): Array<{ x: number; y: number }> {
  const out: Array<{ x: number; y: number }> = [];
  for (let dy = -radius; dy <= radius; dy++) {
    for (let dx = -radius; dx <= radius; dx++) {
      if (Math.abs(dx) + Math.abs(dy) > radius) continue;
      const x = self.x + dx;
      const y = self.y + dy;
      if (!inBoundsOn(s, EARTH, x, y)) continue;
      out.push({ x, y });
    }
  }
  return out;
}

// ── 数据 ──────────────────────────────────────────
export const BLOOD_RITE_SKILL: SkillDef = {
  id: 'blood-rite',
  name: '血祭',
  summary:
    '以寿元为引，抽取周围一圈所有单位（含友军）的精血，按伤害折算修为——境界越高折算越低。',
  effect: 'blood-rite',
  cooldown: 0,
  multiCast: true,
  // 以自己为圆心，不需要选点：按一下就直接结算
  targeting: 'none',
  notReadyReason: '攻击次数不足',
};

// ── 实现 ──────────────────────────────────────────
registerSkill({
  id: 'blood-rite',
  run: (c) => {
    const self = c.self;

    // 1. 扣一次攻击（和剑气同一套收尾：出手即定身）
    if (self.attacksLeft === undefined) {
      self.attacksLeft = c.api.attacksPerTurn(c.state, self);
    }
    if (self.attacksLeft <= 0) {
      c.result.ok = false;
      c.result.reason = '本回合的攻击次数已经用光了，无法再血祭';
      return;
    }
    self.attacksLeft -= 1;
    if (self.attacksLeft <= 0) self.acted = true;
    self.moved = true;

    const rank = getRank(self);
    const radius = bloodRiteRadiusForRank(rank);

    // 2. 战况烈度：圆盘每一格都记，空地和友军那几格也算
    //    （"范围"是几何，不是"谁掉了血"）
    for (const cell of bloodRiteCells(c.state, self, radius)) {
      c.api.noteHeat(c.state, cell.x, cell.y, boardIdOf(self));
    }

    // 3. 受害者：半径内除自己以外的所有单位，不分敌我
    const victims = unitsOnBoard(c.state, c.board).filter(
      (u) =>
        u.id !== self.id &&
        u.hp > 0 &&
        distToUnit(c.state, { x: self.x, y: self.y }, u) <= radius,
    );

    let foeDamage = 0;
    let allyDamage = 0;
    let allyHit = 0;
    const doomed: Unit[] = [];

    for (const v of victims) {
      const dmg = c.api.computeDamage(c.state, self, v);
      if (dmg <= 0) continue;
      // 实际掉多少血：伤害可能被护盾/转移/减伤吃掉一截，修为和历练都按这个算
      const hpBefore = v.hp;

      if (v.owner === self.owner) {
        // 友军：一视同仁，伤害不封顶、能被抽死（2027-01-01 用户定）。
        // 不给历练：不报 dealDamage（规则层同阵营也不报）。
        c.api.hurt(c.state, v, dmg, { source: self });
        const dealt = Math.max(0, hpBefore - v.hp);
        allyDamage += dealt;
        allyHit += 1;
        if (v.hp <= 0) doomed.push(v);
        continue;
      }

      // 敌人：溢出伤害不算修为（否则打残血小兵最划算）
      foeDamage += Math.min(dmg, v.hp);
      c.api.hurt(c.state, v, dmg, { source: self });
      const dealt = Math.max(0, hpBefore - v.hp);
      // 打敌军算战斗：报这一下的实际伤害（战斗历练按它进仓库；境界高了才消化得动）
      if (dealt > 0) c.api.dealDamage?.(c.state, self, v, dealt);
      if (v.hp <= 0) doomed.push(v);
    }

    // 4. 寿元代价：燃烧寿元 = 直接把「天人五衰」层数减 1
    //    （旧的 custom.lifespan 字段不再使用）。没有天人五衰的（渡劫/无逆天者）就减不了。
    burnHeavenlyDecay(self, BLOOD_RITE_LIFESPAN_COST);

    // 5. 修为：敌方全额、友军打折，再按境界衰减。这条**不走**击杀上限。
    const exp = Math.floor(
      (foeDamage + allyDamage * BLOOD_RITE_ALLY_EXP_MUL) * bloodRiteExpMul(rank),
    );
    if (exp > 0) addExp(self, c.state, exp);

    // 6. 死亡走完整流程（亡语、沉船、击杀钩子）
    for (const v of doomed) {
      if (v.hp > 0) continue;
      if (!c.state.units.some((u) => u.id === v.id)) continue;
      c.api.killUnit(c.state, v, self, `${c.api.utype(c.state, v.type).name} 被血祭炼化`);
    }

    // 7. 战报
    const parts: string[] = [];
    if (foeDamage > 0 || doomed.length > 0) parts.push(`重创 ${foeDamage} 点`);
    if (allyHit > 0) parts.push(`波及友军 ${allyHit} 人`);
    if (parts.length === 0) parts.push('一圈之内没有活物');
    parts.push(`修为 +${exp}`);
    parts.push(`寿元 −${BLOOD_RITE_LIFESPAN_COST}`);
    c.result.log = `血祭：${parts.join('，')}`;
  },
  ready: (s, u) => {
    const left = u.attacksLeft ?? (s.unitTypes[u.type].burst ?? 1);
    return left > 0;
  },
});
