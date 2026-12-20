/**
 * 巨型海鳗 · 动态层（2026-12-20 作者定）。
 *
 * 按它 3×3 覆盖的 9 格地形判：
 *   · 9 格**全是水/深水**（`water` / `deep`）→ `layer = 'underwater'`（水下层）；
 *   · 有任何浅水（`shallow`）或别的陆地地形 → `layer = 'ground'`（普通层）。
 * 不特判桥/城：3×3 单位怎么处理桥/城是引擎占地规则的事。
 *
 * 写 `u.layer`（unitLayer 读它优先于兵种默认层）；换层后去掉多余的显式层字段
 *（`ground` 时删掉 `layer`，老存档/回放里地球单位本来就不写层）。
 * 不 import rules.ts（成环红线）；tileAtOn 是 query 的纯查询。
 *
 * 切层时机：不只在自己回合开始——**移动到哪一格就按落点切一��**（`hooks` 的
 * `onUnitMoved` / rules 的 `refreshDynamicLayers`）；回合开始也重算一次。
 */
import type { GameState, Unit } from '../../types.ts';
import { boardIdOf, boardOf } from '../../board.ts';
import { footprintOf } from '../../query.ts';

/** 这一格是不是「水/深水」（作者口径：浅水不算 → 算陆地侧） */
function isDeepWater(terrain: string): boolean {
  return terrain === 'water' || terrain === 'deep';
}

/** 当前位置是否全身都在水/深水里（3×3 的 9 格全是水/深水） */
export function eelFullySubmerged(s: GameState, u: Unit): boolean {
  const board = boardIdOf(u);
  const grid = boardOf(s, board);
  const n = footprintOf(s, u);
  for (let dy = 0; dy < n; dy += 1) {
    for (let dx = 0; dx < n; dx += 1) {
      const x = u.x + dx;
      const y = u.y + dy;
      if (x < 0 || y < 0 || x >= grid.w || y >= grid.h) return false;
      const tile = grid.tiles[y * grid.w + x];
      if (!tile || !isDeepWater(tile.terrain)) return false;
    }
  }
  return true;
}

/** 按当前 3×3 覆盖的 9 格地形重算 `u.layer`；返回新的层 */
export function refreshEelLayer(s: GameState, u: Unit): 'underwater' | 'ground' {
  const layer: 'underwater' | 'ground' = eelFullySubmerged(s, u) ? 'underwater' : 'ground';
  if (layer === 'ground') {
    if (u.layer !== undefined) delete u.layer;
  } else {
    u.layer = 'underwater';
  }
  return layer;
}


/**
 * 全图单位按当前位置重算动态层（2026-12-20）。
 * 移动后（doMove 等把单位挪到新格子的动作）与回合开始调它——
 * 否则海鳗游到岸上/入水后层还停在上一格的状态（水下层打架/上岸还潜着）。
 *
 * 只对**带 `amphibious` 能力**的兵种生效（`hasFlag` 判——海鳗的「两栖」能力）；
 * `hasFlag` 由 rules 层传入（本文件夹不许 import rules.ts，防成环）。
 */
export function refreshDynamicLayers(
  s: GameState,
  isAmphibious: (def: import('../../types.ts').UnitTypeDef) => boolean,
  only?: Unit,
): void {
  const list = only ? [only] : s.units;
  for (const u of list) {
    if (!u || u.hp <= 0) continue;
    const def = s.unitTypes[u.type];
    if (!def) continue;
    if (!isAmphibious(def)) continue;
    refreshEelLayer(s, u);
  }
}
