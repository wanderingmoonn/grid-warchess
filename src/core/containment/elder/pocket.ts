/**
 * 恐怖老人 · 「口袋次元」（2026-12-17）：一张**懒创建**的新棋盘。
 *
 * 口径（作者口径）：
 *   · **新棋盘**（懒创建：没人进过就不建）——照 `cultivation/shadow-world.ts` 的 `ensureShadowWorld`；
 *   · 边长 = **地球边长的一半，下限 4**：`max(4, floor(earthSize / 2))`；
 *   · 地图 = **平原 / 丘陵 / 高原**组成的**随机迷宫**（用种子随机；生成一次写进 tiles，之后不变）；
 *   · 口袋次元里**所有单位每回合 +2 层衰朽**（层数=回合数，即 +2 回合，`addDecayTurns`）。
 *
 * 随机：`nextRandom(s.seed)`（mulberry32）—— 生成时推进种子并**写回 s.seed**（回放一致）。
 */
import type { Board, GameState, PlayerId, Tile, Unit } from '../../types.ts';
import { seatsOf } from '../../types.ts';
import { earthW, earthH } from '../../query.ts';
import { boardOf } from '../../board.ts';
import { nextRandom, nextRandomValue } from '../../rng.ts';
import { addDecayTurns } from './decay.ts';
import { ELDER, ELDER_AURA } from './data.ts';
import { askDisplaceGate, notifyDisplaced } from '../common/displace-hook.ts';

/** 口袋次元的棋盘 id */
export const POCKET_BOARD = 'pocket-dim';

/** 这张图建过没有 */
export function hasPocket(s: GameState): boolean {
  return !!s.boards?.[POCKET_BOARD];
}

/** 口袋次元的边长：地球边长的一半，下限 4 */
export function pocketSizeOf(s: GameState): number {
  const earth = Math.min(earthW(s), earthH(s));
  return Math.max(4, Math.floor(earth / 2));
}

/**
 * 没有就建一张（懒创建）。返回口袋次元的 id。
 *
 * 迷宫：用种子随机——从左上的格子开始 DFS 挖路（随机墙的"迷宫"，用 plain 当地板、hill 当墙、
 * plateau 当塔）；生成一次写进 tiles。
 */
export function ensurePocket(s: GameState): string {
  if (s.boards?.[POCKET_BOARD]) return POCKET_BOARD;
  const size = pocketSizeOf(s);
  const tiles: Tile[] = [];
  for (let i = 0; i < size * size; i++) tiles.push({ terrain: 'plain', cityId: null });
  // 用种子随机铺迷宫：随机选格子 → 山/高原（墙 + 塔），其余平原
  let seed = s.seed >>> 0;
  const take = (): number => {
    const r = nextRandom(seed);
    seed = r.seed;
    return r.value;
  };
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const r = take();
      // 边界多一点丘陵/高原当"迷宫墙"；内部大部分平原（能走）
      const border = x === 0 || y === 0 || x === size - 1 || y === size - 1;
      const isHill = border ? r < 0.55 : r < 0.18;
      const isPlateau = border ? r > 0.8 : r > 0.9;
      tiles[y * size + x].terrain = isPlateau ? 'plateau' : isHill ? 'hill' : 'plain';
    }
  }
  // 保证有落脚的路：中间横竖各一条平原（从 (1,1) 到 (size-2, ...)）
  tiles[1 * size + 1].terrain = 'plain';
  s.seed = seed >>> 0; // 种子写回（回放一致）
  s.boards = {
    ...(s.boards ?? {}),
    [POCKET_BOARD]: {
      id: POCKET_BOARD,
      kind: 'space',
      name: '口袋次元',
      w: size,
      h: size,
      tiles,
      // 每 10~20 回合把里面非恐怖老人单位随机传回地球（2026-12-17）
      // 2026-12-18 第 8 节（C10）：按**恐怖老人席位自己的回合数**（seatTurn）算，不是行动序号
      pocketNextPulseTurn: elderTurnOf(s) + 10 + Math.floor(nextRandomValue(seed) * 11),
    } as Board,
  };
  return POCKET_BOARD;
}

/** 口袋次元里某一格是不是可站的平原（迷宫"地板"）—— 选落点用。 */
export function isPocketFloor(s: GameState, x: number, y: number): boolean {
  const b = s.boards?.[POCKET_BOARD];
  if (!b || x < 0 || y < 0 || x >= b.w || y >= b.h) return false;
  return b.tiles[y * b.w + x]?.terrain === 'plain';
}

/** 口袋次元上的空格（平原、没单位）列表。 */
export function freePocketSpots(s: GameState): Array<{ x: number; y: number }> {
  const b = s.boards?.[POCKET_BOARD];
  if (!b) return [];
  const out: Array<{ x: number; y: number }> = [];
  for (let y = 0; y < b.h; y++) {
    for (let x = 0; x < b.w; x++) {
      if (b.tiles[y * b.w + x]?.terrain !== 'plain') continue;
      const occupied = s.units.some((u) => u.hp > 0 && (u.board ?? 'earth') === POCKET_BOARD && u.x === x && u.y === y);
      if (!occupied) out.push({ x, y });
    }
  }
  return out;
}

/** 这个单位在不在口袋次元里。 */
export function isInPocket(u: Unit): boolean {
  return (u.board ?? 'earth') === POCKET_BOARD;
}

/**
 * 口袋次元每回合结算（挂在 CONTAINMENT.hooks.onTurnStart）：
 * **口袋次元里的所有单位**每回合 +2 层衰朽（层数=回合数 → +2 回合）。
 * 「每回合」= 当前行动方的回合开始（对口袋里所有人，不分主人？—— 作者："里面所有单位每回合
 * 都会获得 2 层衰朽"→ 每个回合开始都对里面所有单位 +2）。
 */
/**
 * 口袋次元：每 **10~20 回合**（随机，种子化）把里面**所有非恐怖老人单位**随机传回地球
 * （2026-12-17 作者）。
 */
/**
 * 恐怖老人席位自己的「第几手」（`seatTurn`）；老人还没认领席位（老存档/手摆场景）时退回行动序号，
 * 保持旧行为不变。2026-12-18 第 8 节（C10）：「10~20 回合」按恐怖老人自己的回合数算。
 */
function elderTurnOf(s: GameState): number {
  const seat = seatsOf(s).find((p) => p === `@${ELDER}`);
  if (seat) return s.seatTurn?.[seat] ?? 0;
  return s.turn;
}

export function pocketPulseOf(s: GameState): void {
  const b = s.boards?.[POCKET_BOARD];
  if (!b) return;
  if (b.pocketNextPulseTurn === undefined) {
    b.pocketNextPulseTurn = elderTurnOf(s) + 10 + Math.floor(nextRandomValue(s.seed >>> 0) * 11);
  }
  // 2026-12-18 第 8 节（C10）：按**恐怖老人席位自己的回合数**（seatTurn）判，不是行动序号 s.turn
  if (elderTurnOf(s) < b.pocketNextPulseTurn) return;
  const victims = s.units.filter((u) => u.hp > 0 && isInPocket(u) && !s.unitTypes[u.type]?.abilities?.includes('elder-phase'));
  for (const u of victims) {
    const spot = randomEarthSpot(s);
    if (!spot) continue;
    const toPulse = { board: 'earth', x: spot.x, y: spot.y };
    if (askDisplaceGate({ state: s, target: u, sourceAbility: ELDER_AURA, to: toPulse }) === true) continue;
    u.board = 'earth';
    u.x = spot.x;
    u.y = spot.y;
    notifyDisplaced({ state: s, target: u, sourceAbility: ELDER_AURA, to: toPulse });
  }
  // 排下一次
  const r = nextRandom(s.seed >>> 0);
  s.seed = r.seed >>> 0;
  b.pocketNextPulseTurn = elderTurnOf(s) + 10 + Math.floor(r.value * 11);
}

/** 地球上一个随机可站陆地格；没找到返回 null。 */
function randomEarthSpot(s: GameState): { x: number; y: number } | null {
  const w = earthW(s);
  const h = earthH(s);
  const grid = boardOf(s, 'earth');
  const spots: Array<{ x: number; y: number }> = [];
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const t = grid.tiles[y * w + x];
      if (!t) continue;
      if (t.terrain === 'water' || t.terrain === 'mountain' || t.terrain === 'void') continue;
      if (s.units.some((u) => u.hp > 0 && (u.board ?? 'earth') === 'earth' && u.x === x && u.y === y)) continue;
      spots.push({ x, y });
    }
  }
  if (spots.length === 0) return null;
  const r = nextRandom(s.seed >>> 0);
  s.seed = r.seed >>> 0;
  return spots[Math.floor(r.value * spots.length)]!;
}

export function settlePocketDecay(s: GameState, player?: PlayerId): void {
  if (!hasPocket(s)) return;
  /*
   * 2026-12-18 第 3.3 步：收容物认领独立席位后，"每回合 +2 衰朽" 原来在**任何**席位的
   * 回合开始都跑（以前两家局恰好等于每轮一次）——现在多出 `@horror-elder` 等席位，
   * 一轮会触发好几次。口径改为**只在恐怖老人自己席位的回合开始**结算（老人没认领席位时
   * 退回旧行为：谁都算，保持老存档/手摆场景不变）。
   */
  if (player !== undefined) {
    const elderSeat = seatsOf(s).find((p) => p === `@${ELDER}`) ?? null;
    if (elderSeat && player !== elderSeat) return;
  }
  const inside = s.units.filter((u) => u.hp > 0 && isInPocket(u));
  if (inside.length === 0) return;
  for (const u of inside) addDecayTurns(u, 2, s);
}
