/**
 * 收容物 · 世界规则型 · 「破晓之时」（R4 / D2）。
 *
 * 子条目（`Expansion` 同形状）· `id: 'dawn-time'`，挂进 `CONTAINMENT_SUB_RULES`。
 * 出：兵种「凝胶团块」`GEL_DEF` + 单兵 AI `GEL_AI` + 四条能力（`dawn-time-strike` 破晓之光 /
 * `dawn-born` 破晓造物 / `dawn-assimilate` 破晓的同化 / `dawn-call` 破晓的呼唤）+ 钩子：
 *   · `onTurnStart`：这一方回合开始 →
 *       - 破晓之时阵营（`@dawn-time`）：在场上随机陆地生成 1 只凝胶团块（「破晓的呼唤」；不刷在非收容物阵营的可攻击范围里）；
 *       - 其他阵营：自己方的单位里「不站在城市/建筑上」的受 50% 最大生命无视护甲伤害
 *         （来源 = `dawn-time-strike`「破晓之光」），因此死的原地变成凝胶团块；
 *   · `rejectEffect`：带「破晓造物」的目标免疫 `dawn-time-strike` 的伤害；
 *   · `onUnitKilled`：凝胶团块击杀的非建筑单位 → 原地生成凝胶团块（「破晓的同化」）；
 *   · `onUnitSpawned`：只开子条目（不开整包）时 `CONTAINMENT.hooks.onUnitSpawned` 不会跑
 *     （`activeExpansions` 里没有包），这里的 `def.seat` 认领要自己补一遍——
 *     调 `adoptContainmentSeat` 给凝胶团块认 `@dawn-time` 席位。
 */
import type { Expansion } from '../../expansions.ts';
import type { AbilityDef } from '../../abilities.ts';
import { GEL, GEL_DEF, DAWN_TIME, DAWN_TIME_SEAT_KEY, DAWN_TIME_SEAT_NAME, DAWN_TIME_SEAT_COLOR } from './data.ts';
import {
  DAWN_TIME_ABILITY_DEF,
  DAWN_BORN_ABILITY_DEF,
  DAWN_ASSIMILATE_ABILITY_DEF,
  DAWN_CALL_ABILITY_DEF,
} from './abilities.ts';
import {
  settleDawnTimeOnTurnStart,
  dawnTimeReject,
  dawnCallOnTurnStart,
  dawnAssimilateOnKilled,
  isDawnSeat,
} from './hooks.ts';
import { GEL_AI } from './ai.ts';

export const DAWN_TIME_ABILITIES: AbilityDef[] = [
  DAWN_TIME_ABILITY_DEF,
  DAWN_BORN_ABILITY_DEF,
  DAWN_ASSIMILATE_ABILITY_DEF,
  DAWN_CALL_ABILITY_DEF,
];

export const DAWN_TIME_RULE: Expansion = {
  id: DAWN_TIME,
  name: '破晓之时',
  blurb: '不和城市/建筑重合的单位每回合受 50% 生命伤害；死掉的会原地变成凝胶团块。',
  summary:
    '每个阵营自己的回合开始时，脚下不和城市（非废墟）或建筑重合的单位受到最大生命 50% 的无视护甲伤害；' +
    '因此死亡的单位原地变成「凝胶团块」，它会去拆建筑和城市。' +
    '破晓之时阵营的回合开始时会在随机陆地长出新的凝胶团块（不会长在非收容物阵营的可攻击范围里）；凝胶团块击杀的非建筑单位也会被同化。',
  units: [GEL_DEF],
  abilities: DAWN_TIME_ABILITIES,
  unitAi: [GEL_AI],
  hooks: {
    onTurnStart: (c) => {
      if (isDawnSeat(c.player)) {
        /* 破晓之时阵营的回合：随机陆地生成 1 只凝胶团块（「破晓的呼唤」） */
        dawnCallOnTurnStart(c.state, c.api, c.player);
        return;
      }
      settleDawnTimeOnTurnStart(c.state, c.api, c.player);
    },
    rejectEffect: (c) => dawnTimeReject(c),
    onUnitKilled: (c) => {
      dawnAssimilateOnKilled(c);
    },
    onUnitSpawned: (c) => {
      /* 只开子条目（不开整包）时，包的 onUnitSpawned 不会跑 → 这里按兵种 seat 自己认领 */
      if (c.unit.type !== GEL) return;
      c.api.adoptContainmentSeat(c.state, c.unit, DAWN_TIME_SEAT_NAME, DAWN_TIME_SEAT_KEY, DAWN_TIME_SEAT_COLOR);
    },
  },
  /*
   * 规则书「补充规则」 + 开局面板锁（`subRuleManualLocked`）：
   * 标题行带 `<!-- unlock: level:containment-05b-dawntime -->` → 通关 C-5b 才放出。
   */
  manualNotes: [
    '## 破晓之时 <!-- unlock: level:containment-05b-dawntime -->',
    '**破晓之光**：每个阵营自己的回合开始时，脚下不和城市（非废墟）或建筑重合的单位受到最大生命 50% 的无视护甲伤害。 <!-- unlock: level:containment-05b-dawntime -->',
    '**凝胶团块**：因此死亡的单位原地变成「凝胶团块」（破晓之时阵营），它会去拆建筑和城市。 <!-- unlock: level:containment-05b-dawntime -->',
    '**破晓的呼唤**：破晓之时阵营的回合开始时，在随机陆地生成 1 只凝胶团块；不会长在非收容物阵营的「可攻击范围」里（= 那一方的视野并集 ∩ 射程并集）。 <!-- unlock: level:containment-05b-dawntime -->',
    '**破晓的同化**：凝胶团块击杀的非建筑单位会变成新的凝胶团块。 <!-- unlock: level:containment-05b-dawntime -->',
  ],
};
