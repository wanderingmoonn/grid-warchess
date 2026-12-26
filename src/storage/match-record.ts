import { shareBoardTiles } from '../core/board.ts';
import { decodeGameState, encodeGameState, type StoredGameState } from '../core/state-file.ts';
import type { Board, BoardId, GameState, Tile } from '../core/types.ts';

export const MATCH_KEY = 'warchess:match:v1';
const deltaKey = (key: string): string => key + ':delta';

type TileChange = [index: number, tile: Tile];
type TerrainBase = Pick<Board, 'w' | 'h' | 'tiles'>;
type BoardDelta = Omit<Board, 'tiles'> & { cells?: TileChange[] };
interface MatchDelta {
  saveId: string;
  state: Omit<StoredGameState, 'unitTypes' | 'tiles' | 'boards'>;
  cells?: TileChange[];
  boards?: Record<BoardId, BoardDelta>;
}

interface Checkpoint extends TerrainBase {
  key: string;
  saveId: string;
  seed: number;
  unitTypes: GameState['unitTypes'];
  unitTypesJson?: string;
  boards?: Record<BoardId, TerrainBase>;
}

let checkpoint: Checkpoint | null = null;

function sharedTerrain({ w, h, tiles }: TerrainBase): TerrainBase {
  return { w, h, tiles: shareBoardTiles(tiles) };
}

function tileChanges(base: Tile[], current: Tile[], compareContents: boolean): TileChange[] | undefined {
  if (base === current) return undefined;
  const cells: TileChange[] = [];
  for (let i = 0; i < current.length; i++) {
    const tile = current[i]!;
    const stored = base[i];
    if (tile === stored || (compareContents && JSON.stringify(tile) === JSON.stringify(stored))) continue;
    cells.push([i, tile]);
  }
  return cells.length ? cells : undefined;
}

function sameDimensions(a: TerrainBase, b: TerrainBase): boolean {
  return a.w === b.w && a.h === b.h && a.tiles.length === b.tiles.length;
}

function compatible(base: Checkpoint, key: string, s: GameState, compareContents: boolean): boolean {
  if (base.key !== key || base.seed !== s.seed || !sameDimensions(base, s)) return false;
  const sameUnits = compareContents
    ? base.unitTypesJson === JSON.stringify(s.unitTypes)
    : base.unitTypes === s.unitTypes;
  if (!sameUnits) return false;
  const boards = Object.entries(s.boards ?? {});
  return boards.length === Object.keys(base.boards ?? {}).length && boards.every(([id, board]) => {
    const original = base.boards?.[id];
    return original !== undefined && sameDimensions(original, board);
  });
}

export function fullMatchRecord(s: GameState): { saveId: string; text: string } {
  const saveId = globalThis.crypto?.randomUUID?.() ?? (Date.now() + '-' + Math.random());
  return { saveId, text: JSON.stringify({ ...encodeGameState(s), saveId }) };
}

/** 主键保留可独立恢复的完整检查点。平时只覆盖同一检查点的动态字段。 */
export function writeMatchRecord(storage: Storage, key: string, s: GameState, { roomSnapshot = false } = {}): void {
  if (checkpoint && compatible(checkpoint, key, s, roomSnapshot)) {
    const { tiles, unitTypes, boards, ...state } = encodeGameState(s);
    const base = checkpoint;
    const delta: MatchDelta = {
      saveId: base.saveId,
      state,
      cells: tileChanges(base.tiles, tiles, roomSnapshot),
      boards: boards && Object.fromEntries(Object.entries(boards).map(([id, { tiles, ...meta }]) =>
        [id, { ...meta, cells: tileChanges(base.boards![id]!.tiles, tiles, roomSnapshot) }])),
    };
    storage.setItem(deltaKey(key), JSON.stringify(delta));
    return;
  }

  const { saveId, text } = fullMatchRecord(s);
  storage.setItem(key, text);
  checkpoint = {
    ...sharedTerrain(s), key, saveId, seed: s.seed, unitTypes: s.unitTypes,
    unitTypesJson: roomSnapshot ? JSON.stringify(s.unitTypes) : undefined,
    boards: s.boards && Object.fromEntries(Object.entries(s.boards).map(([id, board]) => [id, sharedTerrain(board)])),
  };
  storage.removeItem(deltaKey(key));
}

function patchedTiles(tiles: Tile[], changes?: TileChange[]): Tile[] {
  if (!changes?.length) return tiles;
  const copy = tiles.slice();
  for (const [index, tile] of changes) {
    if (!Number.isInteger(index) || index < 0 || index >= copy.length || !tile) throw new Error('无效的存档地形增量');
    copy[index] = tile;
  }
  return copy;
}

export function readMatchRecord(storage: Storage, key = MATCH_KEY): GameState | null {
  const raw = storage.getItem(key);
  if (!raw) return null;
  const parsed = JSON.parse(raw) as { saveId?: string } | null;
  if (!parsed) return null;
  const { saveId, ...stored } = parsed;
  const base = decodeGameState(stored);
  if (!base || !saveId) return base;
  const update = storage.getItem(deltaKey(key));
  if (!update) return base;
  try {
    const delta = JSON.parse(update) as MatchDelta;
    // 名字不叫 `state`：这是**存储格式**（`StoredGameState` 的增量），
    // 不是 `GameState`。叫 `state` 会让多图护栏以为在读地球宽高。
    const stored = delta.state;
    /*
     * 版本的比较在 2026-12-04 拿掉了。
     *
     * 原来写的是 `stored.version !== base.version` —— 但 `base` 已经被
     * `decodeGameState` 的迁移链升到 `CURRENT_VERSION`，而增量是**旧版本写的**、
     * 里面那个 `version` 还停在旧数。两者一比必然不等，于是**每一次读档都会
     * 悄悄丢掉增量、退回上一份完整存档**——玩家表现为"进度倒退了几步"。
     *
     * 版本一致性本来就不该用这个字段判：`saveId` 已经保证"这份增量是给这一局的"，
     * `seed/w/h` 保证"是同一张图"。版本交给迁移链去处理。
     */
    if (delta.saveId !== saveId || stored.seed !== base.seed ||
        stored.w !== base.w || stored.h !== base.h) return base;
    const boards = delta.boards && Object.fromEntries(Object.entries(delta.boards).map(([id, { cells, ...board }]) =>
      [id, { ...board, tiles: patchedTiles(base.boards![id]!.tiles, cells) }]));
    return decodeGameState({ ...stored, unitTypes: base.unitTypes, tiles: patchedTiles(base.tiles, delta.cells), boards }) ?? base;
  } catch {
    return base;
  }
}

export function clearMatchRecord(storage: Storage, key: string): void {
  forgetMatchCheckpoint(key);
  storage.removeItem(key);
  storage.removeItem(deltaKey(key));
}

export function forgetMatchCheckpoint(key: string | null): void {
  if (checkpoint && (key === null || checkpoint.key === key)) checkpoint = null;
}
