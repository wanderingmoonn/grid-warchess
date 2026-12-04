import { HERO_DIVE, HERO_ELEMENT } from './fantasy-packs.ts';
import type { HitCtx } from './ability-hooks.ts';
import type { Unit } from './types.ts';

export const BURN_MAX_LAYERS = 3;

export function applyFantasySkillBuffHit(
  ctx: HitCtx,
  _status: NonNullable<Unit['status']>,
  hasElementHook: boolean,
): void {
  const { state, self, target, api, touched } = ctx;
  /*
   * 2026-12-04 第 7 步：`heroBuff.burnLayers` / `heroBuff.elementHit`
   * 搬进了状态 `hero-dive` / `hero-element`。
   *
   * 这里直接读 `status` + `statusData` 而不是走 `STATUS_REGISTRY`：
   * 本文件只 import type（不能 import rules.ts，会成环），
   * 而"这条状态叫什么、加多少"本来就是数据不是逻辑，直接读数据就够了。
   * 状态在不在，看 `status` 里那个键有没有值——和引擎的判断完全一致。
   */
  const diveOn = (self.status?.[HERO_DIVE] ?? 0) > 0;
  const elementOn = (self.status?.[HERO_ELEMENT] ?? 0) > 0;
  if (!diveOn && !elementOn) return;

  const burn = () => {
    const layers = api.addBurnLayer(target);
    if (layers > 0) touched.push(layers === 1 ? '点燃' : '点燃 ' + layers + ' 层');
  };

  // 不死鸟俯冲的叠层先结算，即使单位还拥有常驻属性命中效果。
  const dive = self.statusData?.[HERO_DIVE] as { burnLayers?: number } | undefined;
  const layers = dive?.burnLayers ?? 0;
  for (let i = 0; i < layers; i++) burn();

  // 常驻属性钩子负责自己的效果，临时切换属性避免重复触发。
  if (hasElementHook) return;
  const elementHit = (self.statusData?.[HERO_ELEMENT] as { element?: string } | undefined)?.element;
  if (elementHit === 'fire') burn();
  else if (elementHit === 'water' && api.putStatus(state, target, 'slow', 2)) touched.push('减速');
  else if (elementHit === 'nature' && api.putStatus(state, target, 'poison', 3)) touched.push('中毒');
  else if (elementHit === 'dark' && api.putStatus(state, target, 'curse', 3)) touched.push('诅咒');
}
