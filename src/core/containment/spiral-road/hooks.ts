/**
 * 螺旋路 · 异常效应。
 *
 * 挂两个钩子：
 *   · `unitHeightAdjust`：把 `custom['spiral:height']` 叠在脚下地形高度上（单位自身的高度）。
 *   · `onUnitStep`：单位每走一格（`doMove` 的 `movePath` 逐格通知，`c.api` 是规则层的 AbilityApi）——
 *       1. 飞行单位（空中层）**不受影响**：跳过，不改高度也不计数；
 *       2. 这一步的落脚格（to）是螺旋路 → 算方向（最小外接正方形中心 + 方位角；
 *          跨中心沿用上次方向）→ 逆 +1 / 顺 −1：高度修正 += 方向，计数 += 1；
 *       3. 计数到 10 → 触发放出未进场收容物 + 相邻随机一格改螺旋路 → 计数清 0 重新数；
 *       4. 这一步的落脚格**不是**螺旋路 → 高度修正、计数、上次方向一起清零（"中途离开"）。
 *
 * 状态都在 `unit.custom`：`spiral:height` / `spiral:steps` / `spiral:lastDir`。
 */
import type { GameState, Terrain, Unit } from '../../types.ts';
import type { ExpansionHooks, ExternalKind } from '../../expansions.ts';
import { boardOf } from '../../board.ts';
import { tileAtOn } from '../../query.ts';
import { SPIRAL_HEIGHT_KEY, SPIRAL_LAST_DIR_KEY, SPIRAL_ROAD, SPIRAL_STEPS_KEY, SPIRAL_TRIGGER_STEPS, SPIRAL_ROAD_ABILITY } from './data.ts';
import { connectedSpiralRoad, minSquareCenter, turnDirection } from './geometry.ts';
import { releaseUnfieldedContainment } from './release.ts';

type Custom = Record<string, unknown>;

function numOf(u: Unit, key: string): number {
  const v = (u.custom as Custom | undefined)?.[key];
  return typeof v === 'number' && Number.isFinite(v) ? v : 0;
}

function setC(u: Unit, key: string, v: number): void {
  u.custom = { ...((u.custom ?? {}) as Custom), [key]: v };
}

function delC(u: Unit, key: string): void {
  if (!u.custom || !(key in (u.custom as Custom))) return;
  const next = { ...(u.custom as Custom) };
  delete next[key];
  u.custom = next;
}

/** 这个单位此刻的高度修正（叠在脚下地形高度上）——给 `unitHeightAdjust` 与查询用 */
export function spiralHeightDeltaOf(u: Unit): number {
  return numOf(u, SPIRAL_HEIGHT_KEY);
}

/** 在地图上找 `at` 所在的那一片**连续**螺旋路（含自己）→ 最小外接正方形中心 */
function centerAt(s: GameState, board: string, x: number, y: number): { cx: number; cy: number } | null {
  const g = boardOf(s, board as never);
  const all: Array<{ x: number; y: number }> = [];
  for (let i = 0; i < g.tiles.length; i += 1) {
    const t = g.tiles[i];
    if (!t) continue;
    if (t.terrain === SPIRAL_ROAD) all.push({ x: i % g.w, y: Math.floor(i / g.w) });
  }
  if (all.length === 0) return null;
  const region = connectedSpiralRoad(all, { x, y });
  if (region.length === 0) return null;
  return minSquareCenter(region);
}

/** 在 `x,y` 所在那一片**连续**螺旋路里，找出「四邻有非螺旋路」的边界格 →（去重后的）每一格可蔓延到的外邻格 */
function frontierOf(s: GameState, board: string, x: number, y: number): Array<{ x: number; y: number }> {
  const g = boardOf(s, board as never);
  const all: Array<{ x: number; y: number }> = [];
  for (let i = 0; i < g.tiles.length; i += 1) {
    const t = g.tiles[i];
    if (!t) continue;
    if (t.terrain === SPIRAL_ROAD) all.push({ x: i % g.w, y: Math.floor(i / g.w) });
  }
  if (all.length === 0) return [];
  // 这一片连续螺旋路（含触发者脚下这一格）
  const region = connectedSpiralRoad(all, { x, y });
  if (region.length === 0) return [];
  // 把这一片所有格子四邻里「不是螺旋路」的格子（去重）当候选——这才是「这一片地形的相邻格子」
  const seen = new Set<string>();
  const cand: Array<{ x: number; y: number }> = [];
  for (const c of region) {
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]] as const) {
      const nx = c.x + dx;
      const ny = c.y + dy;
      if (nx < 0 || ny < 0 || nx >= g.w || ny >= g.h) continue;
      const t = g.tiles[ny * g.w + nx];
      if (!t || t.terrain === SPIRAL_ROAD) continue;
      const key = `${nx},${ny}`;
      if (seen.has(key)) continue;
      seen.add(key);
      cand.push({ x: nx, y: ny });
    }
  }
  return cand;
}

/** 从这一片连续螺旋路的边界上**随机挑一格**改成螺旋路（只排除越界与已是螺旋路；城格/桥照改）；返回候选格数 */
function expandAdjacent(
  s: GameState,
  board: string,
  x: number,
  y: number,
  hashPick: (s: GameState, salt: number, n: number) => number,
  api?: { changeTerrain?: (s: GameState, board: never, x: number, y: number, to: Terrain, sourceAbility?: string) => boolean },
): number {
  const cand = frontierOf(s, board, x, y);
  if (cand.length === 0) return 0;
  const pick = cand[hashPick(s, (x * 131 + y) ^ (cand.length << 8), cand.length)]!;
  const g = boardOf(s, board as never);
  const tile = g.tiles[pick.y * g.w + pick.x];
  if (!tile) return cand.length;
  // 「异常场」：蔓延也要过「改地形前裁决」（来源 = 螺旋路自己的能力）
  if (api?.changeTerrain) {
    api.changeTerrain(s, board as never, pick.x, pick.y, SPIRAL_ROAD as Terrain, SPIRAL_ROAD_ABILITY);
  } else {
    tile.terrain = SPIRAL_ROAD as Terrain;
  }
  return cand.length;
}

/** 单位的 `onUnitStep` 结算（单独拆出来，便于测试直接调） */
export function spiralUnitStep(c: {
  state: GameState;
  unit: Unit;
  fromX: number;
  fromY: number;
  toX: number;
  toY: number;
  api: { isAirborne: (s: GameState, u: Unit) => boolean; hashPick: (s: GameState, salt: number, n: number) => number; releaseIntoMatch: (s: GameState, kind: ExternalKind, id: string, opts?: { at?: { board?: string; x: number; y: number }; by?: string | null; sourceAbility?: string }) => boolean; pushLog: (s: GameState, player: string, text: string, open?: boolean, gmOnly?: boolean) => void };
}): void {
  const { state: s, unit } = c;
  // 飞行单位不受影响（不改高度、不计数）
  if (c.api.isAirborne(s, unit)) return;
  const board = (unit.board ?? 'earth') as string;
  const toTile = tileAtOn(s, board, c.toX, c.toY);
  if (!toTile) return;
  const onRoad = toTile.terrain === SPIRAL_ROAD;

  if (!onRoad) {
    // 中途离开（路径上出现非螺旋路，包括落脚格）→ 高度异常 + 计数 + 上次方向 一起清零
    delC(unit, SPIRAL_HEIGHT_KEY);
    delC(unit, SPIRAL_STEPS_KEY);
    delC(unit, SPIRAL_LAST_DIR_KEY);
    return;
  }

  // 在这一格螺旋路上：算方向 → 改高度与计数
  const center = centerAt(s, board, c.toX, c.toY);
  const lastDir = numOf(unit, SPIRAL_LAST_DIR_KEY);
  const dir = center ? turnDirection({ x: c.fromX, y: c.fromY }, { x: c.toX, y: c.toY }, center, lastDir) : 0;
  if (dir !== 0) setC(unit, SPIRAL_LAST_DIR_KEY, dir);
  const h = numOf(unit, SPIRAL_HEIGHT_KEY) + dir;
  const steps = numOf(unit, SPIRAL_STEPS_KEY) + 1;

  if (steps >= SPIRAL_TRIGGER_STEPS) {
    // 触发：放出一只未进场的收容物 + 旁边随机一格改螺旋路 + 计数清 0 重新数
    setC(unit, SPIRAL_HEIGHT_KEY, h);
    setC(unit, SPIRAL_STEPS_KEY, 0);
    const at = { board, x: c.toX, y: c.toY };
    /* 来源能力 = 「螺旋路」能力（深度 10）：落点被现实稳定光环覆盖时会被无效化 */
    const released = releaseUnfieldedContainment(s, c.api, at, unit.owner, SPIRAL_ROAD_ABILITY);
    if (released) {
      c.api.pushLog(s, unit.owner, `螺旋路的异常效应把触 ${released} 卷进了这个世界`, false, true);
    } else {
      // 触发时如果「未进场清单」已经空了（所有收容物都在场），以前是**静默**
      // 什么都不发生——玩家走满 7 格以为"效果消失了"。这里补一句，让人知道触发过。
      c.api.pushLog(s, unit.owner, '螺旋路的异常效应触发了：但场上已经有全部收容物，没有可放进来的', false, true);
    }
    const grew = expandAdjacent(s, board, c.toX, c.toY, c.api.hashPick, c.api as never);
    if (released && grew === 0) {
      // 相邻全是螺旋路 → 没格可扩；也说明一下（不然只看到"放了谁"却看不到"改格"）
      c.api.pushLog(s, unit.owner, '螺旋路的异常效应触发了：四周都已是螺旋路，没能继续蔓延', false, true);
    }
    return;
  }

  setC(unit, SPIRAL_HEIGHT_KEY, h);
  setC(unit, SPIRAL_STEPS_KEY, steps);
}

export const SPIRAL_ROAD_HOOKS: ExpansionHooks = {
  unitHeightAdjust: ({ unit }) => spiralHeightDeltaOf(unit),
  onUnitStep: (c) => spiralUnitStep(c),
  /*
   * 反侦察：玩家 / AI 看到螺旋路只是平原——任何一方的视角都不例外。
   * 只有上帝关雾的全图视角（`reveal = true`，`playerView` 不调这个钩子）才看到真身。
   * 玩家只能从"异常现象"（高度变化、触发、地形慢慢长过来）推断这里有螺旋路。
   */
  hideTerrain: ({ terrain }) => (terrain === SPIRAL_ROAD ? 'plain' : undefined),
};
