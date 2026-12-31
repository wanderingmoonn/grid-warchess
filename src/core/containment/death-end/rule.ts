/**
 * 收容物 · 世界规则型 · 「死亡终结」（R4 / D4）。
 *
 * 子条目（`Expansion` 同形状）· `id: 'death-end'`，挂进 `CONTAINMENT_SUB_RULES`。
 * 出：能力「死亡终结」（深度 66）+ 状态「身后事」（深度 66、永恒）+ 单兵 AI「死者」+ 钩子：
 *   · `interceptDeath`：拦下单位的死亡（建筑放行；现实稳定光环在 `killUnit` 里先把它无效化）
 *   · `onTurnStart`：① 全场 hp<=0 无「身后事」者施加「身后事」（走状态施加前裁决）；
 *                    ② 这一方挂着「身后事」的单位疯癫度 > 最大生命 → 转「死者」阵营（过心灵坚壁）
 *   · `classTierBypass`：「身后事」走信息深度（66），不吃兵种等级免疫
 */
import type { Expansion } from '../../expansions.ts';
import { DEATH_END, DEATH_END_ABILITY, AFTERLIFE_STATUS } from './data.ts';
import { DEATH_END_ABILITY_DEF } from './abilities.ts';
import { deathEndIntercept, deathEndAttachAfterlifeOnTurnStart, settleAfterlifeMadness } from './hooks.ts';
import { AFTERLIFE_AI } from './ai.ts';

export const DEATH_END_ABILITIES = [DEATH_END_ABILITY_DEF];

export const DEATH_END_RULE: Expansion = {
  id: DEATH_END,
  name: '死亡终结',
  blurb: '单位生命值变成 0 时不会死，而是获得「身后事」，每回合积累疯癫度，超过最大生命后转为「死者」。',
  summary:
    '任何单位生命值变成 0 时不会死去（建筑和城市不受影响），而是获得永恒负面状态「身后事」：' +
    '每个单位自己的回合开始时积累 10×n² 点疯癫度（n 为死后时间，从 0 开始），视野 +⌈疯癫度^(1/10)⌉；' +
    '疯癫度超过最大生命时陷入疯狂、转为「死者」阵营（随机移动、随机攻击）。' +
    '这一切会被现实稳定光环无效化——光环里照常死亡。',
  abilities: DEATH_END_ABILITIES,
  unitAi: [AFTERLIFE_AI],
  hooks: {
    /* 拦截死亡：建筑放行；其余拦下（先过核心的信息深度裁决：稳定锚光环内会被无效化） */
    interceptDeath: (c) => deathEndIntercept(c),
    /* 每个 turn 开始：① 补挂身后事；② 这一方疯癫度超最大生命的单位转「死者」 */
    onTurnStart: (c) => {
      deathEndAttachAfterlifeOnTurnStart(c.state);
      settleAfterlifeMadness(c.state, c.api, c.player);
    },
    /* 「身后事」这个负面状态走信息深度（66），不吃兵种等级免疫 */
    classTierBypass: (c) => c.status === AFTERLIFE_STATUS || c.sourceAbility === DEATH_END_ABILITY,
  },
  /*
   * 规则书「补充规则」 + 开局面板锁（`subRuleManualLocked`）：标记现在是空的（永远锁），
   * 等对应关卡做好再把关卡 id 填进 `<!-- unlock: ... -->`。
   */
  manualNotes: [
    '## 死亡终结 <!-- unlock: -->',
    '**死亡终结**：任何单位生命值变成 0 时不会死去（建筑和城市不受影响），而是获得永恒负面状态「身后事」：每个单位自己的回合开始时积累 10×n² 点疯癫度（n 为死后时间，从 0 开始），视野 +⌈疯癫度^(1/10)⌉；疯癫度超过最大生命时陷入疯狂、转为「死者」阵营（随机移动、随机攻击）。 <!-- unlock: -->',
  ],
};
