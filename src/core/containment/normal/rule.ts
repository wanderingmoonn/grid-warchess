/**
 * 收容物 · 世界规则型 · 「常态」（R4 / D3）。
 *
 * 子条目（`Expansion` 同形状）· `id: 'normal'`，挂进 `CONTAINMENT_SUB_RULES`。
 * 出：能力「常态」`NORMAL_ABILITY_DEF`（深度 101）+ 钩子：
 *   · `onRoundEnd`：一圈走完 → 静默 +1 / 事件清零 / 达 10 进持续态 / 持续态里召唤 1 只未进场收容物；
 *   · `onTurnStart`：每方回合开始顺手检查种类数新高；
 *   · `onRuleEnabled`：开局 / 中途打开时初始化初始最高种类数。
 */
import type { Expansion } from '../../expansions.ts';
import type { AbilityDef } from '../../abilities.ts';
import { NORMAL } from './data.ts';
import { NORMAL_ABILITY_DEF } from './abilities.ts';
import { normalOnRoundEnd, normalOnTurnStart, normalOnWorldEvent, normalOnRuleEnabled } from './hooks.ts';

export const NORMAL_ABILITIES: AbilityDef[] = [NORMAL_ABILITY_DEF];

export const NORMAL_RULE: Expansion = {
  id: NORMAL,
  name: '常态',
  blurb: '连续 10 圈没有时代升级或单位种类数新纪录，之后每圈召唤一只随机收容物进场。',
  summary:
    '连续 10 圈（每人各走一次算一圈）里既没有城市升时代、也没有任何一方的单位种类数刷新历史最高，' +
    '就进入「常态」：此后每个 round 开始时随机召唤一只未进场的收容物进场；' +
    '一旦再出现一次时代升级或单位种类数新高就解除，并重新数 10 圈。',
  abilities: NORMAL_ABILITIES,
  hooks: {
    onRoundEnd: (c) => {
      normalOnRoundEnd(c.state, c.api as never);
    },
    onTurnStart: (c) => {
      normalOnTurnStart(c.state);
    },
    onWorldEvent: (c) => {
      normalOnWorldEvent(c.state, c.kind);
    },
    onRuleEnabled: (c) => {
      normalOnRuleEnabled(c.state);
    },
  },
  /*
   * 规则书「补充规则」 + 开局面板锁（`subRuleManualLocked`）：标记现在是空的（永远锁），
   * 等对应关卡做好再把关卡 id 填进 `<!-- unlock: ... -->`。
   */
  manualNotes: [
    '## 常态 <!-- unlock: -->',
    '**常态**：连续 10 圈里既没有城市升时代、也没有任何一方的单位种类数刷新历史最高，就进入「常态」：此后每个 round 开始时随机召唤一只未进场的收容物进场；再出现一次时代升级或单位种类数新高就解除，并重新数 10 圈。 <!-- unlock: -->',
  ],
  /* 归并到「常态」这只收容物名下（和破晓之时同一做法） */
} as Expansion;
