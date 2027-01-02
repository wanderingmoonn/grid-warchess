/**
 * 「资料卷」的技能「翻阅」：随机往场上召唤一只**未进场**的收容物。
 *
 * 做法和「螺旋路」放出收容物完全一样（`spiral-road/release.ts`）：
 *   · 扫描全场（单位 / 掉落 / 背包 / 地形 / 能力 / 已启用规则）列出**未进场**的收容物；
 *   · 随机挑一只（确定性随机 `hashPick`）；
 *   · 走 `api.releaseIntoMatch` 让那只收容物**自己声明落点**进场（`placement-hooks.ts`）。
 *
 * 冷却：`DOSSIER_COOLDOWN` = 3（引擎的 `skillCd` 机制，每 3 个自己的回合可用一次）。
 * 持有者用一下算一次「非移动动作」（`acted = true`）——不消耗物品。
 */
import type { SkillDef } from '../../types.ts';
import { registerSkill } from '../../skill-decl.ts';
import { DOSSIER, DOSSIER_COOLDOWN, DOSSIER_SKILL, DOSSIER_HOLDER_ABILITY } from './data.ts';
import { releaseUnfieldedContainment, unfieldedContainmentOf } from '../spiral-road/release.ts';

/** 技能定义（挂到能力 `dossier-holder` 的 `skills` 上） */
export const DOSSIER_BROWSE_SKILL_DEF: SkillDef = {
  id: DOSSIER_SKILL,
  name: '翻阅',
  summary: `随机把一只未进场的收容物召唤到场上（每 ${DOSSIER_COOLDOWN} 回合一次）。`,
  effect: DOSSIER_SKILL,
  cooldown: DOSSIER_COOLDOWN,
  multiCast: false,
  targeting: 'none',
};

registerSkill({
  id: DOSSIER_SKILL,
  run: (c) => {
    const s = c.state;
    const self = c.self;
    /* 背包里得有「资料卷」（正常情况技能只会在持有者身上出现；这里再兜一次底） */
    const has = (self.items ?? []).some((it) => it.id === DOSSIER);
    if (!has) {
      c.result.ok = false;
      c.result.reason = '背包里没有资料卷';
      return;
    }
    if (unfieldedContainmentOf(s).length === 0) {
      c.result.ok = false;
      c.result.reason = '场上已经没有未进场的收容物可召唤了';
      return;
    }
    const at = { board: (self.board ?? 'earth') as string, x: self.x, y: self.y };
    /* 来源能力 = 「资料卷持有者」（深度 42）：落点被现实稳定光环覆盖时会被无效化 */
    const released = releaseUnfieldedContainment(s, c.api as never, at, self.owner, DOSSIER_HOLDER_ABILITY);
    if (!released) {
      c.result.ok = false;
      c.result.reason = '没能召唤出收容物';
      return;
    }
    /* 翻阅算一次非移动动作（和「扔弹力球」同一口径） */
    self.acted = true;
    c.result.ok = true;
    c.result.log = `翻阅资料卷：${released} 被卷进了这个世界`;
    c.result.gmOnly = true; // 2027-01-02：召唤收容物只给上帝/观战看
  },
});
