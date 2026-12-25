/**
 * 收容物「从外部进场时自己声明落点」。
 *
 * 核心给我们 5 个「外部纳入」时机（`onUnitEnteredFromOutside` 等）；收容包在这里统一接住：
 *   · 单位型：按兵种 id 查 `placement.pickPlacement`（海鳗找最大水域 / 雕像等找视野外陆地 /
 *     老人蜥蜴找城附近 / 现实稳定锚找城市附近 / ……）→ `api.spawn(..., 'internal')` 放下去
 *     （用 internal：这次外部纳入本身已经由钩子代表，避免在钩子里再触发一次外部纳入造成递归）；
 *   · 物品型：`placement.pickItemPlacement`（药瓶/法棍/糖/面具/烤面包机/弹力球/资料卷 → 城附近或随机陆地）；
 *   · 地形型：`placement.pickTerrainPlacement`（献祭池找邻水陆地的水格；螺旋路整块 5×5 平原，
 *     逐格走 `api.changeTerrain` 过信息深度裁决）；
 *   · 能力 / 规则：不收容物内容里还没有这两类，留给核心兜底（`at` 那格）。
 *
 * 返回值：返回 `true` 表示收容包认领了这一只（核心不再走它的默认落点）。
 */
import type { ExpansionHooks } from '../expansions.ts';
import type { GameState, PlayerId, Terrain } from '../types.ts';
import { boardOf } from '../board.ts';
import { pickItemPlacement, pickPlacement, pickTerrainPlacement, pickSpiralRoadCells } from './placement.ts';

/** 收容物从外部进场（单位型）：自己挑位置 → 放下 → 认领 */
export function placeContainmentUnit(
  s: GameState,
  unitTypeId: string,
  api: {
    hashPick: (s: GameState, salt: number, n: number) => number;
    spawn: (s: GameState, owner: PlayerId, type: string, x: number, y: number, board?: never, source?: 'internal' | 'external', sourceAbility?: string) => void;
  },
  by?: PlayerId | null,
  /** 是哪条能力把这只收容物从外面带进来的（信息深度裁决用；不传 = 深度 0） */
  sourceAbility?: string,
): boolean {
  const at = pickPlacement(s, unitTypeId, api.hashPick);
  api.spawn(s, (by ?? s.current) as PlayerId, unitTypeId, at.x, at.y, at.board as never, 'internal', sourceAbility);
  return true;
}

/**
 * 收容物从外部进场（**地形型**，）：自己挑落点 → 把那一格改成该地形 → 认领。
 *
 * 作者口径：放到**相邻陆地的水域**上（水格的四邻有一格是陆地）；没有这种地方 → 随机一格。
 * 只认「有自己落点声明」的地形（见 `pickTerrainPlacement`）；别的地形不抢，留给核心兜底（at 那格）。
 */
export function placeContainmentTerrain(
  s: GameState,
  terrainId: string,
  api: { hashPick: (s: GameState, salt: number, n: number) => number; changeTerrain?: (s: GameState, b: never, x: number, y: number, to: Terrain, src?: string) => boolean },
  /** 是哪条能力把这块地形从外面带进来的（信息深度裁决用；不传 = 深度 0） */
  sourceAbility?: string,
): boolean {
  /* 螺旋路：找一片 5×5 平原 → 整块覆盖成螺旋路；每格都走 `api.changeTerrain`（信息深度裁决）。 */
  if (terrainId === 'spiral-road') {
    const cells = pickSpiralRoadCells(s, api.hashPick);
    if (!cells || cells.length === 0) return false;
    let changed = 0;
    for (const c of cells) {
      if (api.changeTerrain) {
        if (api.changeTerrain(s, 'earth' as never, c.x, c.y, terrainId as Terrain, sourceAbility)) changed += 1;
      } else {
        const g = boardOf(s, 'earth' as never);
        const tile = g.tiles[c.y * g.w + c.x];
        if (tile) { tile.terrain = terrainId as Terrain; changed += 1; }
      }
    }
    return changed > 0;
  }
  const at = pickTerrainPlacement(s, terrainId, api.hashPick);
  if (!at) return false;
  const g = boardOf(s, at.board as never);
  const tile = g.tiles[at.y * g.w + at.x];
  if (!tile) return false;
  // 「异常场」：落地也过「改地形前裁决」；来源能力带上（2026-12-24 晚）
  if (api.changeTerrain) return api.changeTerrain(s, at.board as never, at.x, at.y, terrainId as Terrain, sourceAbility);
  tile.terrain = terrainId as Terrain;
  return true;
}

/**
 * 收容物从外部进场（**物品型**，）：自己挑落点 → 往 `state.drops` 写一条 → 认领。
 *
 * 拾取/掉落都用 `item:<id>` 这个写法；落点不要求空地（物品只是 drops 里的坐标）。
 * 只认「自己有落点声明」的物品（见 `pickItemPlacement`）；别的物品不抢，留给核心兜底。
 */
export function placeContainmentItem(
  s: GameState,
  itemId: string,
  api: { hashPick: (s: GameState, salt: number, n: number) => number; spawnItem?: (s: GameState, x: number, y: number, board: never, fromType: string, opts?: { sourceAbility?: string }) => boolean },
  /** 是哪条能力把这件物品从外面带进来的（信息深度裁决用；不传 = 深度 0） */
  sourceAbility?: string,
): boolean {
  const at = pickItemPlacement(s, itemId, api.hashPick);
  if (!at) return false;
  /* 生成物品前裁决（2026-12-24 晚）：走 api.spawnItem——光环覆盖且来源深度 (0, 锚当前深度) → 放不下来 */
  if (api.spawnItem) {
    return api.spawnItem(s, at.x, at.y, (at.board ?? 'earth') as never, `item:${itemId}`, { sourceAbility });
  }
  s.drops = s.drops ?? [];
  s.drops.push({ x: at.x, y: at.y, ...(at.board && at.board !== 'earth' ? { board: at.board } : {}), fromType: `item:${itemId}` });
  return true;
}

export const CONTAINMENT_PLACEMENT_HOOKS: ExpansionHooks = {
  onUnitEnteredFromOutside: (c) => {
    if (c.kind !== 'unit') return false;
    const typeId = c.id;
    // 本包只认收容物兵种（有 containment:anomaly 标识的）；别的扩展的兵种不抢
    const def = c.state.unitTypes[typeId];
    if (typeof def?.traits?.['containment:anomaly'] !== 'string') return false;
    return placeContainmentUnit(c.state, typeId, c.api, c.by, c.sourceAbility);
  },
  onItemEnteredFromOutside: (c) => {
    if (c.kind !== 'item') return false;
    return placeContainmentItem(c.state, c.id, c.api, c.sourceAbility);
  },
  onTerrainEnteredFromOutside: (c) => {
    if (c.kind !== 'terrain') return false;
    return placeContainmentTerrain(c.state, c.id, c.api, c.sourceAbility);
  },
};
