/**
 * 增殖蜡像 · 单兵 AI（S5，2026-12-17）。
 *
 * 口径：
 *   · **向着视野中最近的非增殖蜡像单位移动**（打最近的、不是蜡像的单位）——不分敌我
 *     （各席位都是敌人；不再有友伤字段），排除：自己、蜡像（`type === 'wax-effigy'`）、城市/建筑
 *     （`category === 'building'`）；
 *   · **若视野中没有（这类）单位** → **攻击城市**（`SIEGE`，视野里可见的敌方城），
 *     同时**和其他同类散开**；
 *   · **散开算法抄黑暗动乱的暗影（`shade-spread`）**：同类太近就选一个离同伴最远、
 *     离敌人不过分近的落点（`score = away*2 − near*0.3`，`near` 封顶 12——防 Infinity 坑）；
 *     `steps(c, move)` BFS 可走落点。
 *
 * 行为骨架同雕像 `statue-stalk`：够得着就 `ATTACK`、够不着就走向目标，走完能打顺手打。
 */
import type { Action, Unit } from '../../types.ts';
import type { UnitAiCtx, UnitAiProfile, UnitAiResult } from '../../expansions.ts';
import { boardIdOf, boardOf } from '../../board.ts';
import { WAX } from './data.ts';

const dist = (a: { x: number; y: number }, b: { x: number; y: number }): number =>
  Math.abs(a.x - b.x) + Math.abs(a.y - b.y);

/** 视野里、算数得上的目标：非蜡像、非建筑、非自己；同一张图、距自己 ≤ 视野（不分敌我）。 */
function waxTargets(c: UnitAiCtx): Unit[] {
  const s = c.state;
  const range = c.def.vision ?? 0;
  const myBoard = boardIdOf(c.unit);
  return s.units.filter(
    (f) =>
      f.id !== c.unit.id &&
      f.hp > 0 &&
      boardIdOf(f) === myBoard &&
      f.type !== WAX &&
      s.unitTypes[f.type]?.category !== 'building' &&
      dist(f, c.unit) <= range,
  );
}

/** 视野里最近的、看得见的敌方城市（左上角距离）。 */
function nearbyEnemyCities(c: UnitAiCtx): Array<{ city: { id: string; x: number; y: number; size: number }; dist: number }> {
  const s = c.state;
  const out: Array<{ city: { id: string; x: number; y: number; size: number }; dist: number }> = [];
  for (const city of s.cities) {
    if (!city.owner || city.owner === c.unit.owner) continue;
    if (city.ruined) continue;
    if (dist(c.unit, city) > (c.def.vision ?? 0)) continue; // 视野内
    out.push({ city: city as never, dist: dist(c.unit, city) });
  }
  out.sort((a, b) => a.dist - b.dist || String(a.city.id).localeCompare(String(b.city.id)));
  return out;
}

/** 在落点 spot 上能不能打到某座城（逐格问 `canSiegeAt`，城的边长可能不是 2）。 */
function canHitCityHere(c: UnitAiCtx, spot: { x: number; y: number }, city: { id: string; x: number; y: number; size: number }): boolean {
  const probe: Unit = { ...c.unit, x: spot.x, y: spot.y };
  for (let dy = 0; dy < city.size; dy += 1) {
    for (let dx = 0; dx < city.size; dx += 1) {
      if (c.api.canSiegeAt(c.state, probe, city as never, city.x + dx, city.y + dy)) return true;
    }
  }
  return false;
}

/**
 * 这一回合能走到的落点（含步数 / 走的代价）。
 *
 * 2026-12-27 用户：**按核心距离场**（`c.api.reachableTilesOn` → `searchMovement`），不再自己写
 * 不看地形的 BFS。距离场里的 `d` 是**走到的步耗**（浅流 2 步、森林/丘陵按地形表），不是曼哈顿；
 * 挑落点时用它比"离目标多远"，不用 `|dx|+|dy|`——否则蜡像会把浅流当平地、隔河也当"近"。
 *
 * `c.api.reachableTilesOn` 不在（个别测试桩/老的 api 实现）时，退一步用 `canStandAt` 的 BFS 兜底，
 * 行为降到"每格一步"，画面上和以前一样。
 */
function steps(c: UnitAiCtx): Array<{ x: number; y: number; d: number }> {
  const move = c.def.move ?? 0;
  if (move <= 0) return [];
  const start = { x: c.unit.x, y: c.unit.y, d: 0 };
  const field = c.api.reachableTilesOn?.(c.state, c.unit);
  if (field && field.size > 0) {
    const grid = boardOf(c.state, boardIdOf(c.unit));
    const out: Array<{ x: number; y: number; d: number }> = [start];
    for (const [key, cost] of field) {
      const x = key % grid.w;
      const y = Math.floor(key / grid.w);
      if (x === start.x && y === start.y) continue;
      out.push({ x, y, d: cost });
    }
    return out;
  }
  const seen = new Map<string, { x: number; y: number; d: number }>([[`${start.x},${start.y}`, start]]);
  let frontier = [start];
  for (let i = 0; i < move; i += 1) {
    const next: typeof frontier = [];
    for (const p of frontier) {
      for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]] as const) {
        const x = p.x + dx;
        const y = p.y + dy;
        const key = `${x},${y}`;
        if (seen.has(key)) continue;
        if (!c.api.canStandAt(c.state, boardIdOf(c.unit), x, y, c.unit.type)) continue;
        const node = { x, y, d: p.d + 1 };
        seen.set(key, node);
        next.push(node);
      }
    }
    frontier = next;
  }
  return [...seen.values()];
}

/**
 * 和同类散开（抄 `shade-spread`）：同类太近（≤3 格内）就找一个离同伴最远、
 * 离敌人不过分近的落点。返回要移动到的落点（没有合适的返回 null）。
 */
function spreadSpot(c: UnitAiCtx): { x: number; y: number } | null {
  /* 从全图找蜡像同类（比 c.allies 稳：c.allies 只认同席，蜡像若不在独立席位就找不到同类） */
  const kin = c.state.units.filter((a) => a.type === WAX && a.id !== c.unit.id && a.hp > 0);
  if (kin.length === 0) return null;
  if (Math.min(...kin.map((k) => dist(k, c.unit))) > 3) return null;
  const tiles = steps(c).filter((p) => p.d > 0);
  let best: { x: number; y: number } | null = null;
  let bestScore = -Infinity;
  for (const p of tiles) {
    const away = Math.min(...kin.map((k) => dist(k, p)));
    // near 封顶 12：场上没有敌人时 nearestFoe 返回 Infinity 会把 score 变 -Infinity（踩过的坑）
    const near = Math.min(nearestFoe(c, p), 12);
    const score = away * 2 - near * 0.3;
    if (score > bestScore) {
      bestScore = score;
      best = p;
    }
  }
  return best;
}

/** 离最近敌人有多远（没有敌人时 Infinity）。 */
function nearestFoe(c: UnitAiCtx, at: { x: number; y: number }): number {
  return Math.min(...c.foes.map((f) => dist(f, at)), Infinity);
}

/**
 * 从 `from` 走到 `target` 的**真实步数**（按地形步耗），不是曼哈顿。
 *
 * 2026-12-27 用户：「距离场就是最快的，曼哈顿最近反而慢」。做法：用核心的
 * `reachableTilesOn`（→ `searchMovement`，和玩家界面高亮同一把尺子）算**每个候选落点**
 * 出发能走到的格（含步耗，浅流 2 步、森林 2 步、上坡更贵）。目标格若是被占的（单位/城），
 * 退一步用相邻可到格的步数 + 1。
 *
 * 结果按 `from` 缓存（同一回合里 `searchMovement` 的预算只和单位移动力有关）。
 */
/**
 * 曼哈顿贴脸距离（**能打到的判定**一直是它：射程 1 = 相邻或同格；别改这个口径）。
 * 目标格被占着（单位/城）时，距离场里到不了它，只能用它。
 */
function adjacentSteps(from: { x: number; y: number }, target: { x: number; y: number }): number {
  return Math.abs(from.x - target.x) + Math.abs(from.y - target.y);
}

function buildStepField(c: UnitAiCtx): (from: { x: number; y: number }, target: { x: number; y: number }) => number {
  const cache = new Map<string, Map<number, number>>();
  const grid = boardOf(c.state, boardIdOf(c.unit));
  return (from, target) => {
    const key = `${from.x},${from.y}`;
    let field = cache.get(key);
    if (!field) {
      const probe: Unit = { ...c.unit, x: from.x, y: from.y } as Unit;
      field = c.api.reachableTilesOn?.(c.state, probe) ?? new Map<number, number>();
      cache.set(key, field);
    }
    const idx = target.y * grid.w + target.x;
    let steps = field.get(idx);
    if (steps !== undefined) return steps;
    steps = Infinity;
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]] as const) {
      const tx = target.x + dx;
      const ty = target.y + dy;
      if (tx < 0 || ty < 0 || tx >= grid.w || ty >= grid.h) continue;
      const v = field.get(ty * grid.w + tx);
      if (v !== undefined) steps = Math.min(steps, v + 1);
    }
    if (!Number.isFinite(steps)) steps = adjacentSteps(from, target); // 兜底（没有距离场时用曼哈顿）
    return steps;
  };
}

/** 增殖蜡像的单兵 AI。 */
export const WAX_AI: UnitAiProfile = {
  id: 'wax-spread',
  handler: (c: UnitAiCtx): UnitAiResult => {
    const me = c.unit;
    const range = c.def.range ?? 1;
    const targets = waxTargets(c);

    if (targets.length > 0) {
      // ① 有目标：挑最近的（同距离按坐标稳定排序）
      const meDist = buildStepField(c);
      /* 挑"最近的"目标：先比能贴到的曼哈顿（射程口径），再比距离场步数，最后按坐标稳定 */
      const target = [...targets].sort(
        (a, b) => dist(a, me) - dist(b, me) || meDist(me, a) - meDist(me, b) || a.y - b.y || a.x - b.x,
      )[0]!;
      /*
       * 目标距离 = **走几步能贴到它**：距离场（到目标格的步耗）；目标格被占着就直接用曼哈顿
       * —— 能打到的判定一直是 `|dx|+|dy| ≤ 射程`（射程 1 = 相邻或同格），别在这里改口径。
       */
      const d = dist(target, me);
      const spots0 = steps(c).filter((p) => p.d > 0);
      /*
       * 「确保这些收容物除了收割者都是先移动再攻击，其他都不要站着不动攻击」
       * —— 能原地打也**先挪一步**到「离目标更近、走一步能打到」的落点再打（朝目标方向，
       * 不往后退；否则会在两点之间横跳）。没有这样的落点才原地打。
       */
      if (d <= range) {
        const nearer = spots0
          .filter((sp) => dist(target, sp) < d && dist(target, sp) <= range)
          .sort((a, b) => dist(target, a) - dist(target, b) || meDist(a, target) - meDist(b, target) || a.d - b.d || a.y - b.y || a.x - b.x)[0];
        if (nearer) {
          return {
            claim: {
              actions: [
                { type: 'MOVE', unitId: me.id, x: nearer.x, y: nearer.y } as Action,
                { type: 'ATTACK', unitId: me.id, targetId: target.id } as Action,
              ],
              reason: `蜡像：先挪一步再打最近的 ${target.type}`,
            },
          };
        }
        return { claim: { actions: [{ type: 'ATTACK', unitId: me.id, targetId: target.id } as Action], reason: `蜡像：打最近的 ${target.type}` } };
      }
      // 够不着 → 朝它走（挑离目标最近的可走落点），走完能打顺手打
      const spots = spots0;
      if (spots.length === 0) return { claim: { actions: [], reason: '蜡像：走不动（四周围满了）' } };
      /*
       * 落点：**按"从落点走到目标还要几步"（距离场）选**——浅流 2 步、森林 2 步，所以会绕；
       * 走完的代价一样才看能贴多近（射程口径 = 曼哈顿）。距离场到不了目标（目标格被占着）时
       * 它退回曼哈顿；这时按"能贴多近"算，不会被落点自己的代价带偏。
       */
      const hereField = meDist(me, target);
      const useField = Number.isFinite(hereField);
      const best = spots
        .map((sp) => ({ sp, f: meDist(sp, target), d: dist(target, sp) }))
        .sort((a, b) => {
          if (useField) return a.f - b.f || a.d - b.d || a.sp.d - b.sp.d || a.sp.y - b.sp.y || a.sp.x - b.sp.x;
          return a.d - b.d || a.sp.d - b.sp.d || a.sp.y - b.sp.y || a.sp.x - b.sp.x;
        })[0]!;
      const hereBetter = useField ? best.f < hereField : best.d < dist(target, me);
      if (!hereBetter) return { claim: { actions: [], reason: '蜡像：没有更近的落点' } };
      const acts: Action[] = [{ type: 'MOVE', unitId: me.id, x: best.sp.x, y: best.sp.y } as Action];
      /* 走完这一步能贴到（射程口径 = 曼哈顿 ≤ range）就顺手打 */
      if (best.d <= range) acts.push({ type: 'ATTACK', unitId: me.id, targetId: target.id } as Action);
      return { claim: { actions: acts, reason: `蜡像：朝 ${target.type} 走` } };
    }

    /*
     * ② 视野里**没有可攻击目标** → **先和视野里的同类散开**（用户：
     * "视野里面没有可以攻击的目标时就要和视野里的同类散开"）。放在砸城之前：
     * 以前没单位但视野里有城 → 直接砸城/朝城走，不散开 → 散得不够。
     */
    const sp0 = spreadSpot(c);
    if (sp0) {
      return { claim: { actions: [{ type: 'MOVE', unitId: me.id, x: sp0.x, y: sp0.y } as Action], reason: '蜡像：视野里没目标，和同类散开' } };
    }

    // ③ 视野里没有（非蜡像的）单位 → 攻击城市
    const cities = nearbyEnemyCities(c);
    if (cities.length > 0) {
      // 先移动再攻击：先找「走一步能砸城」的落点（原地能砸也先挪）；没有才原地砸
      for (const sp of steps(c).filter((p) => p.d > 0)) {
        for (const { city } of cities) {
          if (!canHitCityHere(c, sp, city)) continue;
          return {
            claim: {
              actions: [
                { type: 'MOVE', unitId: me.id, x: sp.x, y: sp.y } as Action,
                { type: 'SIEGE', unitId: me.id, cityId: city.id } as Action,
              ],
              reason: '蜡像：走过去砸城',
            },
          };
        }
      }
      // 没有能走到的砸城落点 → 原地能砸就砸
      for (const { city } of cities) {
        if (canHitCityHere(c, { x: me.x, y: me.y }, city)) {
          return { claim: { actions: [{ type: 'SIEGE', unitId: me.id, cityId: city.id } as Action], reason: '蜡像：视野里没单位，砸城' } };
        }
      }
      // 离城远 → 朝最近的城走（顺带散开）
      const spots = steps(c).filter((p) => p.d > 0);
      if (spots.length > 0) {
        const nearCity = cities[0]!;
        const cityField = buildStepField(c);
        const cityTarget = { x: nearCity.city.x, y: nearCity.city.y };
        const best = spots
          .map((sp) => ({ sp, d: dist(cityTarget, sp), f: cityField(sp, cityTarget) }))
          .sort((a, b) => a.d - b.d || a.f - b.f || a.sp.y - b.sp.y || a.sp.x - b.sp.x)[0]!;
        if (best.d < dist(cityTarget, me)) {
          return { claim: { actions: [{ type: 'MOVE', unitId: me.id, x: best.sp.x, y: best.sp.y } as Action], reason: '蜡像：朝城走' } };
        }
      }
    }

    return { claim: { actions: [], reason: '蜡像：视野里什么都没有' } };
  },
};
