/**
 * 返璞归真（9 级 · 渡劫期获得）—— 2027-01-02 用户定。
 *
 * 规则（用户原话）：「不出手时隐形」。
 *
 * 实现：
 *   · 隐形走能力钩子 `hidden: (c) => <这个单位不出手>`。
 *     引擎的 `isHiddenFrom` 会问每个挂着 `hidden` 钩子的能力——已有的「隐匿」（vanish）
 *     用的就是同一套：`!c.self.moved && !c.self.acted`（没动过没出过手）。
 *   · 「不出手」= 这一回合既没移动也没攻击（`!moved && !acted`），和「隐匿」同口径。
 *   · 贴脸就能看见——这是引擎对所有隐匿效果共同的破法（`isHiddenFrom` 末尾）。
 */

import type { AbilityDef } from '../../abilities.ts';

export const FAN_PU_GUI_ZHEN_ID = 'fan-pu-gui-zhen';
export const FAN_PU_GUI_ZHEN_NAME = '返璞归真';
export const FAN_PU_GUI_ZHEN_MIN_RANK = 9;

export const FAN_PU_GUI_ZHEN: AbilityDef = {
  id: FAN_PU_GUI_ZHEN_ID,
  name: FAN_PU_GUI_ZHEN_NAME,
  summary: '不出手时隐形（这一回合没动过、没出过手，敌人得走到相邻格才看得见它）。',
  group: 'defense',
  hooks: {
    hidden: (c) => !c.self.moved && !c.self.acted,
  },
};
