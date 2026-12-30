/**
 * 「水面单位 / 水下单位」能力标志的查询。
 *
 * 两条能力：
 *   · `naval-surface`    —— 水域行动（能走水面/浅滩/深水/桥面）
 *   · `naval-underwater` —— 在水下层占格（潜艇）
 * 潜艇两条都挂（走水面 + 占水下）。
 *
 * 用 `hasAbility`（abilities.ts 的纯函数）判断，不引 ability-registry / rules，没有循环依赖。
 */

import type { UnitTypeDef } from './types.ts';

/** 只要有个 `abilities` 数组就能判——不要求完整的 UnitTypeDef（有些地方传的是 Partial / 轻量形状）。 */
type AbilityCarrier = Pick<UnitTypeDef, 'abilities'> | null | undefined;

function hasAbilityId(def: AbilityCarrier, id: string): boolean {
  return !!def && Array.isArray(def.abilities) && def.abilities.includes(id);
}

/** 这是不是「水军」（原来的 `domain === 'water'`）：水面单位或水下单位。 */
export function isNaval(def: AbilityCarrier): boolean {
  return hasAbilityId(def, 'naval-surface') || hasAbilityId(def, 'naval-underwater');
}

/** 水面单位（原 `domain:'water'` 且非水下那一档）。 */
export function isNavalSurface(def: AbilityCarrier): boolean {
  return hasAbilityId(def, 'naval-surface');
}

/** 水下单位（潜艇）。 */
export function isNavalUnderwater(def: AbilityCarrier): boolean {
  return hasAbilityId(def, 'naval-underwater');
}
