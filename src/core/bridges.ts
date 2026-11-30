import { boardIdOf, boardIds, boardOf, EARTH, hasBoard, idxOn, setBoardTile, tileOn, type BoardGrid } from './board.ts';
import { underConstruction } from './query.ts';
import { seatsOf, type BoardId, type BridgeFacility, type GameState, type Terrain, type Tile, type Unit } from './types.ts';

/** 从当前棋盘或玩家视图查完工后的桥面。 */
export function bridgeAt(tile: Tile | null | undefined): BridgeFacility | undefined {
  return tile?.bridge;
}

/** 桥梁建筑本身不占用完工桥面的通行位置。 */
export function bridgeSupportedBy(tile: Tile | null | undefined, unit: Unit): boolean {
  const bridge = bridgeAt(tile);
  return bridge?.source === 'unit' && bridge.unitId === unit.id;
}

/** 给陆路和绘图使用的表面地形。水路直接读取 Tile.terrain。 */
export function surfaceTerrain(tile: Tile): Terrain;
export function surfaceTerrain(tile: Tile | null | undefined): Terrain | undefined;
export function surfaceTerrain(tile: Tile | null | undefined): Terrain | undefined {
  return bridgeAt(tile) ? 'bridge' : tile?.terrain;
}

export function layUnitBridge(s: GameState, unit: Unit): void {
  const def = s.unitTypes[unit.type];
  const id = boardIdOf(unit);
  if (!def?.bridges || unit.hp <= 0 || underConstruction(unit) || !hasBoard(s, id)) return;
  const tile = tileOn(s, id, unit.x, unit.y);
  if (!tile || bridgeAt(tile) || !def.buildOn?.includes(tile.terrain)) return;
  setBoardTile(boardOf(s, id), idxOn(s, id, unit.x, unit.y), { ...tile, bridge: { source: 'unit', unitId: unit.id } });
}

export function removeUnitBridge(s: GameState, unit: Unit): void {
  const id = boardIdOf(unit);
  if (!hasBoard(s, id)) return;
  const tile = tileOn(s, id, unit.x, unit.y);
  if (tile?.bridge?.source !== 'unit' || tile.bridge.unitId !== unit.id) return;
  const next = { ...tile };
  delete next.bridge;
  setBoardTile(boardOf(s, id), idxOn(s, id, unit.x, unit.y), next);
}

type LegacyBridgeGrid = BoardGrid & { mapBridges?: number[]; bridgeDeck?: Record<number, Terrain> };

/** 地图导入、存档和旧联机房间共用的原地迁移。 */
export function migrateBridges(s: GameState): GameState {
  if (s.bridgeFormat === 1) return s;

  const constructed = new Map<BoardId, Map<number, Unit>>();
  for (const u of s.units) {
    const id = boardIdOf(u);
    if (!hasBoard(s, id) || !s.unitTypes[u.type]?.bridges || u.hp <= 0 || underConstruction(u)) continue;
    let cells = constructed.get(id);
    if (!cells) {
      cells = new Map();
      constructed.set(id, cells);
    }
    cells.set(idxOn(s, id, u.x, u.y), u);
  }

  for (const id of boardIds(s)) {
    const board: LegacyBridgeGrid = boardOf(s, id);
    const statics = board.mapBridges ? new Set(board.mapBridges) : undefined;
    const built = constructed.get(id);
    const publicBridges: Record<number, true> = {};
    for (let i = 0; i < board.tiles.length; i++) {
      const tile = board.tiles[i];
      if (tile?.terrain !== 'bridge') continue;
      const unit = built?.get(i);
      const recorded = unit?.custom?.deckFrom;
      const bed = board.bridgeDeck?.[i] ?? (typeof recorded === 'string' ? recorded as Terrain : 'water');
      const next: Tile = { ...tile, terrain: bed === 'bridge' ? 'water' : bed };
      if (unit) next.bridge = { source: 'unit', unitId: unit.id };
      else if (!statics || statics.has(i)) {
        next.bridge = { source: 'map' };
        publicBridges[i] = true;
      }
      setBoardTile(board, i, next);
    }
    delete board.bridgeDeck;
    delete board.mapBridges;

    for (const p of seatsOf(s)) {
      const mem = s.memory[p];
      if (!mem) continue;
      const bridges = { ...(s.config.expansionIds.includes('blackout') ? {} : publicBridges), ...mem.bridgesByBoard?.[id] };
      for (const old of [mem.tilesByBoard?.[id], ...(id === EARTH ? [mem.tiles] : [])]) {
        for (const [i, terrain] of Object.entries(old ?? {})) {
          if (terrain !== 'bridge' || !old) continue;
          old[Number(i)] = 'water';
          bridges[Number(i)] = true;
        }
      }
      if (Object.keys(bridges).length > 0) (mem.bridgesByBoard ??= {})[id] = bridges;
    }
    for (const unit of built?.values() ?? []) layUnitBridge(s, unit);
  }
  for (const u of s.units) {
    if (u.custom) delete u.custom.deckFrom;
  }
  s.bridgeFormat = 1;
  return s;
}
