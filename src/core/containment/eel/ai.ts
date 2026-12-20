/**
 * 巨型海鳗 · 单兵 AI（2026-12-20 作者定）。
 *
 * 口径：
 *   · **平时**：寻找**最大的水域**走过去**栖息**——能完全装下它 3×3 的、连成片的
 *     最大水/深水区（按它当前所在那张图的水域算）；路上遇到**挡路**的（敌军单位 / 敌方城市）
 *     顺手干掉；**被打了只反击**（引擎自带的反击，不主动索敌）；
 *   · **觅食**：每 10~20 回合随机一次（`custom['eel:forageQuota']` 由 hooks.onTurnStart 置 3）——
 *     寻找并击杀**视野内最近的 3 个非建筑单位**；
 *   · **狂暴**：找不到能完全装下它的水域 → 索敌击杀**视野内所有单位**（收容物没有友军概念）；
 *   · 不主动攻击建筑/城市（挡路的除外）；跳层不跨图。
 *
 * 自己的回合状态（`forageQuota`）记在真局单位的 custom 上：AI 的 `c.state` 是克隆，
 * 写克隆会丢；所以用真局（`lastEelRealState`）的对象来读写。
 */
import type { Action, Unit } from '../../types.ts';
import type { UnitAiCtx, UnitAiProfile, UnitAiResult } from '../../expansions.ts';
import { boardIdOf, boardOf } from '../../board.ts';
import { distToUnit, distBetweenUnits, footprintOf, reachableTilesOf, sameTeam } from '../../query.ts';
import { EEL } from './data.ts';
import { EEL_FORAGE_LEFT_KEY, lastEelRealState } from './hooks.ts';

const dist = (a: { x: number; y: number }, b: { x: number; y: number }): number =>
  Math.abs(a.x - b.x) + Math.abs(a.y - b.y);

/** 这一格是不是水/深水（海鳗的栖息地要求：9 格全是水/深水） */
function isWater(terrain: string): boolean {
  return terrain === 'water' || terrain === 'deep';
}

export type EelWater = { x: number; y: number; area: number };

/**
 * 在 eel 当前地图上找「能完全装下 3×3 的最大水域」里离它最近的一个 3×3 锚点。
 * 水域 = 上下左右连通的水/深水格；面积取整片连通水域的格数（同面积时取离 eel 近的锚点）。
 * 没有能装下它的水域 → null（→ 狂暴）。
 */
export function bestEelWater(s: import('../../types.ts').GameState, eel: Unit): EelWater | null {
  const board = boardIdOf(eel);
  const grid = boardOf(s, board);
  const w = grid.w;
  const h = grid.h;
  const n = footprintOf(s, eel);
  const isW = (x: number, y: number): boolean => {
    if (x < 0 || y < 0 || x >= w || y >= h) return false;
    const t = grid.tiles[y * w + x];
    return !!t && isWater(t.terrain);
  };
  // 连通水域（按水域格做 BFS）
  const comp = new Int32Array(w * h).fill(-1);
  const areas: number[] = [];
  for (let y = 0; y < h; y += 1) {
    for (let x = 0; x < w; x += 1) {
      if (!isW(x, y) || comp[y * w + x] !== -1) continue;
      const id = areas.length;
      let count = 0;
      const q = [y * w + x];
      comp[y * w + x] = id;
      for (let qi = 0; qi < q.length; qi += 1) {
        const cur = q[qi]!;
        const cx = cur % w;
        const cy = Math.floor(cur / w);
        count += 1;
        for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]] as const) {
          const nx = cx + dx;
          const ny = cy + dy;
          if (!isW(nx, ny)) continue;
          const ni = ny * w + nx;
          if (comp[ni] !== -1) continue;
          comp[ni] = id;
          q.push(ni);
        }
      }
      areas.push(count);
    }
  }
  if (areas.length === 0) return null;
  let best: EelWater | null = null;
  for (let y = 0; y <= h - n; y += 1) {
    for (let x = 0; x <= w - n; x += 1) {
      // 3×3 全在水里
      let ok = true;
      for (let dy = 0; dy < n && ok; dy += 1) for (let dx = 0; dx < n; dx += 1) if (!isW(x + dx, y + dy)) { ok = false; break; }
      if (!ok) continue;
      const id = comp[y * w + x]!;
      const area = areas[id]!;
      const d = dist({ x: eel.x, y: eel.y }, { x, y });
      if (!best || area > best.area || (area === best.area && d < dist({ x: eel.x, y: eel.y }, { x: best.x, y: best.y }))) {
        best = { x, y, area };
      }
    }
  }
  return best;
}

/** 视野内（曼哈顿、同图、非建筑、非自己）的单位 */
function visibleUnits(s: import('../../types.ts').GameState, eel: Unit, radius: number): Unit[] {
  const board = boardIdOf(eel);
  return s.units.filter((u) => {
    if (u.id === eel.id || u.hp <= 0) return false;
    if (boardIdOf(u) !== board) return false;
    if (s.unitTypes[u.type]?.category === 'building') return false;
    return distBetweenUnits(s, eel, u) <= radius;
  });
}

/** 当前能打到的敌方单位（按射程 + 溅射：以射程 3 + 3×3 身体算够得着） */
function inReach(s: import('../../types.ts').GameState, eel: Unit, u: Unit): boolean {
  if (sameTeam(s, eel.owner, u.owner)) return false;
  const range = Math.max(1, Math.floor(Number(s.unitTypes[eel.type]?.range ?? 1)));
  return distBetweenUnits(s, eel, u) <= range;
}

/** 走到某目标（曼哈顿最近的锚点），够得着就打 */
function moveToward(c: UnitAiCtx, target: { x: number; y: number }, label: string): UnitAiResult {
  const me = c.unit;
  const real = lastEelRealState() ?? c.state;
  const realMe = real.units.find((u) => u.id === me.id) ?? me;
  const board = boardIdOf(realMe);
  const w = boardOf(real, board).w;
  const reach = reachableTilesOf(real, realMe);
  const spots: Array<{ x: number; y: number; d: number }> = [];
  for (const [i, cost] of reach) {
    const x = i % w;
    const y = Math.floor(i / w);
    if (x === realMe.x && y === realMe.y) continue;
    spots.push({ x, y, d: cost });
  }
  if (spots.length === 0) return { claim: { actions: [], reason: `${label}：走不动` } };
  const origin = realMe;
  const gap = (x: number, y: number): number => {
    const n = footprintOf(real, realMe);
    const gx = Math.max(0, Math.max(target.x - (x + n - 1), x - target.x));
    const gy = Math.max(0, Math.max(target.y - (y + n - 1), y - target.y));
    return gx + gy;
  };
  const curGap = gap(origin.x, origin.y);
  const best = spots.sort((a, b) => gap(a.x, a.y) - gap(b.x, b.y) || a.d - b.d || a.y - b.y || a.x - b.x)[0]!;
  if (gap(best.x, best.y) >= curGap) {
    return { claim: { actions: [], reason: `${label}：走不到` } };
  }
  return { claim: { actions: [{ type: 'MOVE', unitId: me.id, x: best.x, y: best.y } as Action], reason: label } };
}

/** 攻击一个单位（够得着直接打，够不着靠近） */
function attackUnit(c: UnitAiCtx, target: Unit, s: import('../../types.ts').GameState, label: string): UnitAiResult {
  const me = c.unit;
  if (inReach(s, me, target)) {
    return { claim: { actions: [{ type: 'ATTACK', unitId: me.id, targetId: target.id } as Action], reason: label } };
  }
  return moveToward(c, target, label);
}

/** 当前所在格是不是最好的水域栖息点 */
function atWater(eel: Unit, water: EelWater): boolean {
  return eel.x === water.x && eel.y === water.y;
}

/** 哪些格子（锚点）已经能把 3×3 全浸在水里（用于判断"已经栖息在水域里"） */
function alreadyInWater(s: import('../../types.ts').GameState, eel: Unit): boolean {
  const board = boardIdOf(eel);
  const grid = boardOf(s, board);
  const n = footprintOf(s, eel);
  for (let dy = 0; dy < n; dy += 1) {
    for (let dx = 0; dx < n; dx += 1) {
      const x = eel.x + dx;
      const y = eel.y + dy;
      if (x < 0 || y < 0 || x >= grid.w || y >= grid.h) return false;
      const t = grid.tiles[y * grid.w + x];
      if (!t || !isWater(t.terrain)) return false;
    }
  }
  return true;
}

/** 档路者：在水域栖息路上挡住它的单位/建筑（敌方、同层、占住去路）——先朝它打 */
function blockerOnPath(s: import('../../types.ts').GameState, eel: Unit, water: EelWater): Unit | null {
  const board = boardIdOf(eel);
  const n = footprintOf(s, eel);
  const wx1 = water.x;
  const wy1 = water.y;
  const wx2 = water.x + n - 1;
  const wy2 = water.y + n - 1;
  // 取两者的包围盒内、敌方、同图、挡住的单位里离海鳗最近的一个
  const lo = { x: Math.max(0, Math.min(eel.x, wx1) - n), y: Math.max(0, Math.min(eel.y, wy1) - n) };
  const hi = { x: Math.min(boardOf(s, board).w - 1, Math.max(eel.x + n - 1, wx2) + n), y: Math.min(boardOf(s, board).h - 1, Math.max(eel.y + n - 1, wy2) + n) };
  let best: Unit | null = null;
  let bestD = Infinity;
  for (const u of s.units) {
    if (u.id === eel.id || u.hp <= 0) continue;
    if (boardIdOf(u) !== board) continue;
    if (sameTeam(s, eel.owner, u.owner)) continue;
    if (u.x + footprintOf(s, u) <= lo.x || u.x > hi.x || u.y + footprintOf(s, u) <= lo.y || u.y > hi.y) continue;
    const d = distBetweenUnits(s, eel, u);
    if (d < bestD) {
      bestD = d;
      best = u;
    }
  }
  return best;
}

export const EEL_AI: UnitAiProfile = {
  id: 'eel-stalk',
  handler: (c: UnitAiCtx): UnitAiResult => {
    const me = c.unit;
    if (me.type !== EEL) return { claim: { actions: [], reason: '巨型海鳗：不是巨型海鳗' } };
    const real = lastEelRealState() ?? c.state;
    const realMe = real.units.find((u) => u.id === me.id) ?? me;
    const vis = Math.max(1, Math.floor(Number(c.def.vision ?? 10)));
    const water = bestEelWater(real, realMe);

    // 0）狂暴：找不到能完全装下它的水域 → 击杀视野内所有单位（不分敌我/收容物独立阵营）
    if (!water) {
      const targets = visibleUnits(real, realMe, vis);
      if (targets.length === 0) return { claim: { actions: [], reason: '巨型海鳗：狂暴，视野内没有目标' } };
      const nearest = targets.sort((a, b) => distBetweenUnits(real, realMe, a) - distBetweenUnits(real, realMe, b))[0]!;
      return attackUnit(c, nearest, real, `巨型海鳗：狂暴，杀视野内的 ${nearest.type}`);
    }

    // 1）觅食：击杀视野内最近的 3 个非建筑单位（配额 > 0）
    const quota = Number(realMe.custom?.[EEL_FORAGE_LEFT_KEY] ?? 0);
    if (quota > 0) {
      const targets = visibleUnits(real, realMe, vis).filter((u) => u.owner !== realMe.owner);
      if (targets.length > 0) {
        const nearest = targets.sort((a, b) => distBetweenUnits(real, realMe, a) - distBetweenUnits(real, realMe, b))[0]!;
        return attackUnit(c, nearest, real, `巨型海鳗：觅食，杀视野内最近的 ${nearest.type}`);
      }
    }

    // 2）平时：已经在能装下 3×3 的水域里 → 栖息（不动、不主动攻击）
    if (alreadyInWater(real, realMe)) {
      return { claim: { actions: [], reason: '巨型海鳗：在水域栖息' } };
    }

    // 3）走向最大水域；路上有挡路的先打
    const blocker = blockerOnPath(real, realMe, water);
    if (blocker && inReach(real, realMe, blocker)) {
      return { claim: { actions: [{ type: 'ATTACK', unitId: me.id, targetId: blocker.id } as Action], reason: `巨型海鳗：清掉挡路的 ${blocker.type}` } };
    }
    if (atWater(realMe, water)) return { claim: { actions: [], reason: '巨型海鳗：已到水域' } };
    return moveToward(c, { x: water.x, y: water.y }, '巨型海鳗：朝最大水域游去');
  },
};

void distToUnit;
