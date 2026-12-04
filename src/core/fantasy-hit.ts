import type { HitCtx } from './ability-hooks.ts';
import type { Unit } from './types.ts';

export const BURN_MAX_LAYERS = 3;

export function applyFantasySkillBuffHit(
  ctx: HitCtx,
  _status: NonNullable<Unit['status']>,
  hasElementHook: boolean,
): void {
  const { self, target, api, touched } = ctx;
  const buff = self.heroBuff;
  if (!buff) return;
  const burn = () => {
    const layers = api.addBurnLayer(target);
    if (layers > 0) touched.push(layers === 1 ? '点燃' : '点燃 ' + layers + ' 层');
  };

  // 不死鸟俯冲的叠层先结算，即使单位还拥有常驻属性命中效果。
  const layers = buff.burnLayers ?? 0;
  for (let i = 0; i < layers; i++) burn();

  // 常驻属性钩子负责自己的效果，临时切换属性避免重复触发。
  if (hasElementHook) return;
  if (buff.elementHit === 'fire') burn();
  else if (buff.elementHit === 'water' && api.putStatus(target, 'slow', 2)) touched.push('减速');
  else if (buff.elementHit === 'nature' && api.putStatus(target, 'poison', 3)) touched.push('中毒');
  else if (buff.elementHit === 'dark' && api.putStatus(target, 'curse', 3)) touched.push('诅咒');
}
