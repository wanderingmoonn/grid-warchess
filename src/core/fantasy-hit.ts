import type { HitCtx } from './ability-hooks.ts';
import { addStatusLayer } from './statuses.ts';
import type { Unit } from './types.ts';

export const BURN_MAX_LAYERS = 3;

export function applyFantasySkillBuffHit(
  ctx: HitCtx,
  status: NonNullable<Unit['status']>,
  hasElementHook: boolean,
): void {
  const { self, touched } = ctx;
  const buff = self.heroBuff;
  if (!buff) return;
  const burn = () => {
    const layers = addStatusLayer(status, 'burn');
    if (layers !== undefined) touched.push(layers === 1 ? '点燃' : '点燃 ' + layers + ' 层');
  };

  // 不死鸟俯冲的叠层先结算，即使单位还拥有常驻属性命中效果。
  const layers = buff.burnLayers ?? 0;
  for (let i = 0; i < layers; i++) burn();

  // 常驻属性钩子负责自己的效果，临时切换属性避免重复触发。
  if (hasElementHook) return;
  if (buff.elementHit === 'fire') burn();
  else if (buff.elementHit === 'water') put(status, 'slow', 2, '减速', touched);
  else if (buff.elementHit === 'nature') put(status, 'poison', 3, '中毒', touched);
  else if (buff.elementHit === 'dark') put(status, 'curse', 3, '诅咒', touched);
}

/** 贴一层持续状态：已经贴够时长就不重复报（战报只报真正发生的事） */
function put(
  st: NonNullable<Unit['status']>,
  key: 'poison' | 'slow' | 'curse',
  turns: number,
  label: string,
  touched: string[],
): void {
  if ((st[key] ?? 0) >= turns) return;
  st[key] = turns;
  touched.push(label);
}
