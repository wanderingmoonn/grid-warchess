/**
 * 「幸运儿」的能力定义（信息深度 69）。
 *
 * 第 2 段（视野里多目标时不可选）：走能力钩子 `canAttackTarget`——
 * 攻击者（`c.unit`）是敌人，目标（`c.target`）是幸运儿的能力拥有者时，
 * 数一数**这个攻击者视野内能攻击到的敌方单位**有几个：
 *   · 多于 1 个 → 不能选幸运儿（返回理由）；
 *   · 只剩幸运儿一个 → 照常能打（返回 null）。
 *
 * 「能攻击到的」= 核心 `canStrike`（同图、有武器、射程、层）+ 攻击者自己看得见
 * （`unitSeesTarget`；无雾恒真）。两条都通过 `common/strike-hook.ts` 的零依赖注入口拿到，
 * 和 `attackableTargets` 同一把尺子（AI 的攻击候选表会自动把幸运儿滤掉）。
 * 敌人 = 不同阵营且不是同盟（`api.sameTeam` 由钩子上下文给）。
 * 溅射 / 范围效果不是「选主目标」，不经过这里（不拦）。
 */
import type { AbilityDef } from '../../abilities.ts';
import type { GameState, Unit } from '../../types.ts';
import { LUCKY_ABILITY, LUCKY_DEPTH } from './data.ts';
import { containmentCanStrike, containmentSeesTarget } from '../common/strike-hook.ts';

/**
 * 攻击者 `attacker` 视野内能攻击到的敌方单位数（`sameTeam` = 核心同队判断，由调用方传）。
 * 和核心 `attackableTargets(s, unit).length` 同口径（它不要求「这回合还能攻击」，
 * 这里同样只看「够不够得着 + 看不看得见」）。
 */
export function attackableEnemyCount(
  s: GameState,
  attacker: Unit,
  sameTeam: (a: string, b: string) => boolean,
): number {
  if (attacker.hp <= 0) return 0;
  let n = 0;
  for (const v of s.units) {
    if (v.id === attacker.id || v.hp <= 0) continue;
    if (v.owner === attacker.owner || sameTeam(v.owner, attacker.owner)) continue;
    if (containmentCanStrike(s, attacker, v) !== true) continue;
    if (containmentSeesTarget(s, attacker, v) === false) continue;
    n += 1;
  }
  return n;
}

export const LUCKY_ABILITY_DEF: AbilityDef = {
  id: LUCKY_ABILITY,
  name: '幸运儿',
  summary:
    '敌人的视野里能攻击到的目标多于一个时，敌人不能选中幸运儿作为主目标（只剩幸运儿一个时照常能打；溅射和范围效果不拦）。',
  group: 'defense',
  infoDepth: LUCKY_DEPTH,
  hooks: {
    canAttackTarget: ({ state, unit, target, api }) => {
      if (target.hp <= 0) return null;
      if (unit.owner === target.owner) return null;
      const same = api ? (a: string, b: string) => api.sameTeam(state, a as never, b as never) : () => false;
      const n = attackableEnemyCount(state, unit, same);
      if (n > 1) return `幸运儿身法飘忽：视野里还有别的目标（${n} 个），选不中幸运儿。`;
      return null;
    },
  },
};
