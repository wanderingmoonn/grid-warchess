/**
 * 收容物「从外部进场时落到哪」的落点规则。
 *
 * 作者口径：
 *   · 海鳗 → 最大的水域；没水域 → 随机一个空地；没空地 → 跟别的单位重合（兜底见 `pickFallback`）
 *   · 瘦长鬼影 / 雕像 / 蜡像 / 否决人类 → 找一块**没被视野覆盖到**的陆地
 *   · 老人 / 蜥蜴 → 城市附近；没城市 → 建筑物集中的地方；没建筑物 → 非收容物单位附近
 *   · 所有保底都换成同一个：**随机一个位置**（不管是不是空地、有没有单位）——作者 2026-12-22
 *
 * 纯函数（只读 state，不写）：给 `on*EnteredFromOutside` 钩子调用。
 * 随机一律用传入的 `hashPick`（确定性；回放/联机一致），不用 Math.random。
 */
import type { GameState, PlayerId, Terrain, UnitTypeDef } from '../types.ts';
import { boardOf, boardIds, boardIdOf } from '../board.ts';
import { WATER_TERRAINS } from '../config.ts';
import { terrainPassable, terrainNavigable } from '../terrain-defs.ts';
import { lookupAbility } from './common/ability-lookup-hook.ts';

/**
 * 「某方此刻看不看得见这一格」——由 `rules.ts` 末尾 `installContainmentPlacement` 注入
 * （收容包不许反向 import `rules.ts`，会成环：rules → expansions → CONTAINMENT → 本文件）。
 */
let visibleQuery: ((s: GameState, p: PlayerId, x: number, y: number, board: string) => boolean) | null = null;

export function installContainmentPlacement(deps: {
  visibleTo: (s: GameState, p: PlayerId, x: number, y: number, board: string) => boolean;
}): void {
  visibleQuery = deps.visibleTo;
}

export type PlacementKind = 'eel' | 'land-hidden' | 'near-city-or-building' | 'near-city' | 'near-solo-ai' | 'spiral-road';

/** 收容物自己的兵种定义不认识就返回 null（不该发生） */
function defOf(s: GameState, id: string): UnitTypeDef | null {
  return s.unitTypes[id] ?? null;
}

/** 兵种占地边长（n×n）；没写 = 1×1 */
function footprintOfType(s: GameState, typeId: string): number {
  const fp = defOf(s, typeId)?.footprint;
  return typeof fp === 'number' && Number.isInteger(fp) && fp >= 1 ? fp : 1;
}

/**
 * 锚点 (x,y) 放 `typeId` 站不站得住：**整个 n×n 都要在图内、地形能站、没有被别的单位占着**。
 *
 * 2026-12-22 用户实机：3×3 的巨型海鳗被螺旋路召唤时，落点只看了左上角那一格 →
 * 「一半在地图内、一半在地图外」。现在按占地逐格校验（和引擎的 `canStandAt` 一个口径），
 * 并且默认排除已被占的格。
 *
 * 不依赖 `rules.ts` 的 `canStandAt`（那会成环），这里自己按 `passage` + 占位判定。
 */
function fitAt(s: GameState, typeId: string, board: string, x: number, y: number, needFree = true): boolean {
  const g = boardOf(s, board as never);
  const n = footprintOfType(s, typeId);
  const domain = s.unitTypes[typeId]?.domain;
  const layer: 'ground' | 'water' = domain === 'water' ? 'water' : 'ground';
  for (let dy = 0; dy < n; dy += 1) {
    for (let dx = 0; dx < n; dx += 1) {
      const xx = x + dx;
      const yy = y + dy;
      if (xx < 0 || yy < 0 || xx >= g.w || yy >= g.h) return false;
      const t = g.tiles[yy * g.w + xx];
      if (!t) return false;
      // 站着的人（同层的）挡住这一格
      if (needFree) {
        for (const u of s.units) {
          if (u.hp <= 0) continue;
          if ((u.board ?? 'earth') !== board) continue;
          const un = footprintOfType(s, u.type);
          if (xx >= u.x && xx < u.x + un && yy >= u.y && yy < u.y + un) return false;
        }
      }
      const ok = layer === 'water' ? terrainNavigable(t.terrain) : terrainPassable(t.terrain);
      if (!ok) return false;
    }
  }
  return true;
}

/** 某个兵种是否是收容物（有 `containment:anomaly` 标识） */
export function isContainmentType(s: GameState, typeId: string): boolean {
  return typeof s.unitTypes[typeId]?.traits?.['containment:anomaly'] === 'string';
}

/**
 * **这一格的地形，这个兵种站不站得住**（不含占位/占地，只看地形——和引擎
 * `rules.terrainWalkable` 一个口径：`domain` 决定水/陆，能力旗标放行）。
 *
 * 只能在陆地上走的收容物（雕像/蜡像/瘦长/鸡人/蜥蜴/老人…）被螺旋路
 * 召唤到水里去了——`pickFallback` 原来是"任意一格"，不看地形。这里补上地形过滤：
 *   · `domain === 'water'`（水军）→ `terrainNavigable`（水面/深水/浅水/桥）；
 *   · 两栖（`amphibious` 能力：海鳗）→ 全部地形可站；
 *   · 穿墙（`terrainPhase` 能力：恐怖老人）→ 全部地形可站；
 *   · 掠水/飞行（`crossesWater` → 飞行/掠空等，空层）→ 水也能过（空层本来就是空中）；
 *   · 其余（陆兵）→ `terrainPassable`（陆地/桥/城/浅滩 **不含** 水/深水/高山）。
 *
 * 能力旗标从 `lookupAbility` 查（收容包不 import `ability-registry.ts`，走注入的小口子）。
 */
export function canStandTerrain(s: GameState, typeId: string, terrain: Terrain): boolean {
  const def = s.unitTypes[typeId];
  if (!def) return true; // 不认识的兵种：保守放行（别因为查不到定义就挑不出落点）
  const flags = new Set<string>();
  for (const id of def.abilities ?? []) {
    const h = lookupAbility(id)?.hooks;
    if (!h) continue;
    if (h.amphibious) flags.add('amphibious');
    if (h.terrainPhase) flags.add('terrainPhase');
    if (h.crossesWater) flags.add('crossesWater');
    if (h.airLayer) flags.add('airLayer');
  }
  if (def.layer === 'air' || def.flight === true) flags.add('airLayer');
  if (def.domain === 'water') return terrainNavigable(terrain);
  if (terrainPassable(terrain)) return true;
  if (flags.has('amphibious') || flags.has('terrainPhase')) return true;
  if (flags.has('airLayer')) return true; // 空层单位哪都能待（和引擎口径一致）
  if (flags.has('crossesWater')) return terrain === 'water' || terrain === 'deep';
  return false;
}

/** 所有棋盘上可选格子的全集（按图分批） */
function eachBoardCell(s: GameState, fn: (board: string, x: number, y: number, terrain: Terrain) => void): void {
  for (const b of boardIds(s)) {
    const g = boardOf(s, b);
    for (let i = 0; i < g.tiles.length; i++) {
      const t = g.tiles[i];
      if (!t) continue;
      fn(b, i % g.w, Math.floor(i / g.w), t.terrain);
    }
  }
}

/** 这块格此刻有没有被任何一方的视野覆盖 */
function anyPlayerSees(s: GameState, board: string, x: number, y: number): boolean {
  if (!visibleQuery) return true; // 没人注入时保守：当作"看得见"（宁可不放）
  for (const p of Object.keys(s.players ?? {}) as PlayerId[]) {
    if (visibleQuery(s, p, x, y, board)) return true;
  }
  return false;
}

/**
 * **最大的连续水域**里的一个随机格（按上下左右连通分片）。
 * 返回 null = 没有水域。
 */
export function pickLargestWater(
  s: GameState,
  hashPick: (s: GameState, salt: number, n: number) => number,
  salt: number,
  typeId?: string,
): { board: string; x: number; y: number } | null {
  // 占地大于 1 的（巨型海鳗 3×3）不能只挑一个"水格"当左上角——
  // 要挑**能整个装下 n×n 的水域**，返回那个锚点；找不到 = 没有水域。
  const n = typeId ? footprintOfType(s, typeId) : 1;
  if (n > 1) {
    const cand: Array<{ board: string; x: number; y: number; area: number }> = [];
    const seenRegion = new Set<string>();
    for (const b of boardIds(s)) {
      const g = boardOf(s, b);
      for (let y = 0; y <= g.h - n; y += 1) {
        for (let x = 0; x <= g.w - n; x += 1) {
          let ok = true;
          for (let dy = 0; dy < n && ok; dy += 1) {
            for (let dx = 0; dx < n; dx += 1) {
              const t = g.tiles[(y + dy) * g.w + (x + dx)];
              if (!t || !WATER_TERRAINS.includes(t.terrain)) { ok = false; break; }
            }
          }
          if (!ok) continue;
          // 以这一格的连通水域面积算「最大水域」（同面积都算候选，下面随机挑）
          const key = `${b}:${x},${y}`;
          if (seenRegion.has(key)) continue;
          seenRegion.add(key);
          let area = 0;
          const q = [[x, y]];
          const seen = new Set<string>([key]);
          while (q.length > 0) {
            const [cx, cy] = q.shift()!;
            area += 1;
            for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]] as const) {
              const nx = cx + dx;
              const ny = cy + dy;
              if (nx < 0 || ny < 0 || nx >= g.w || ny >= g.h) continue;
              const nt = g.tiles[ny * g.w + nx];
              if (!nt || !WATER_TERRAINS.includes(nt.terrain)) continue;
              const nk = `${b}:${nx},${ny}`;
              if (seen.has(nk)) continue;
              seen.add(nk);
              q.push([nx, ny]);
            }
          }
          cand.push({ board: b, x, y, area });
        }
      }
    }
    if (cand.length === 0) return null;
    const maxArea = Math.max(...cand.map((c) => c.area));
    const top = cand.filter((c) => c.area === maxArea);
    const pick = top[hashPick(s, salt ^ 0x51d1, top.length)]!;
    return { board: pick.board, x: pick.x, y: pick.y };
  }

  const all: Array<{ board: string; x: number; y: number }> = [];
  eachBoardCell(s, (b, x, y, terrain) => {
    if (WATER_TERRAINS.includes(terrain)) all.push({ board: b, x, y });
  });
  if (all.length === 0) return null;
  // 连通分片（上下左右相邻）
  const key = (c: { board: string; x: number; y: number }) => `${c.board}:${c.x},${c.y}`;
  const byKey = new Map<string, (typeof all)[number]>();
  for (const c of all) byKey.set(key(c), c);
  const seen = new Set<string>();
  let best: Array<{ board: string; x: number; y: number }> = [];
  for (const start of all) {
    if (seen.has(key(start))) continue;
    const region: Array<{ board: string; x: number; y: number }> = [];
    const q = [start];
    seen.add(key(start));
    while (q.length > 0) {
      const cur = q.shift()!;
      region.push(cur);
      for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]] as const) {
        const nb = byKey.get(`${cur.board}:${cur.x + dx},${cur.y + dy}`);
        if (nb && !seen.has(key(nb))) {
          seen.add(key(nb));
          q.push(nb);
        }
      }
    }
    if (region.length > best.length) best = region;
  }
  if (best.length === 0) return null;
  const pick = best[hashPick(s, salt ^ 0x51d1, best.length)]!;
  return { board: pick.board, x: pick.x, y: pick.y };
}

/** 随机一个可以站的空地（没人站、陆地可通行），没有就 null */
export function pickRandomOpenLand(
  s: GameState,
  typeId: string,
  hashPick: (s: GameState, salt: number, n: number) => number,
  salt: number,
): { board: string; x: number; y: number } | null {
  const cand: Array<{ board: string; x: number; y: number }> = [];
  eachBoardCell(s, (b, x, y) => {
    if (!fitAt(s, typeId, b, x, y)) return;
    cand.push({ board: b, x, y });
  });
  if (cand.length === 0) return null;
  const pick = cand[hashPick(s, salt ^ 0x0a11, cand.length)]!;
  return { board: pick.board, x: pick.x, y: pick.y };
}

/** 一块没被任何一方视野覆盖到的陆地（随机一块），没有就 null */
export function pickVisibleFreeLand(
  s: GameState,
  typeId: string,
  hashPick: (s: GameState, salt: number, n: number) => number,
  salt: number,
): { board: string; x: number; y: number } | null {
  const cand: Array<{ board: string; x: number; y: number }> = [];
  eachBoardCell(s, (b, x, y) => {
    if (!fitAt(s, typeId, b, x, y)) return;
    if (anyPlayerSees(s, b, x, y)) return;
    cand.push({ board: b, x, y });
  });
  if (cand.length === 0) return null;
  const pick = cand[hashPick(s, salt ^ 0x7a3d, cand.length)]!;
  return { board: pick.board, x: pick.x, y: pick.y };
}

/**
 * **城市附近 → 建筑物附近 → 非收容物单位附近**（老人 / 蜥蜴）。
 * 顺序满足就停；都没有 → null（调用方走兜底）。
 */
export function pickNearCityOrBuilding(
  s: GameState,
  typeId: string,
  hashPick: (s: GameState, salt: number, n: number) => number,
  salt: number,
): { board: string; x: number; y: number } | null {
  const pickFrom = (cand: Array<{ board: string; x: number; y: number }>, tag: number) => {
    if (cand.length === 0) return null;
    const p = cand[hashPick(s, salt ^ tag, cand.length)]!;
    return { board: p.board, x: p.x, y: p.y };
  };

  // ① 城市附近的格子（城占地外 2 格以内）
  const cityNear: Array<{ board: string; x: number; y: number }> = [];
  for (const city of s.cities ?? []) {
    const cb = boardIdOf(city);
    for (let dy = -city.size - 2; dy <= city.size + 2; dy++) {
      for (let dx = -city.size - 2; dx <= city.size + 2; dx++) {
        const x = city.x + dx;
        const y = city.y + dy;
        // 以前只写 `g.tiles[y * g.w + x]` 判 `!t`，**x 越界会绕到上一/下一行**（t 仍在），
        // 不灭孽蜥就被放到了地图外。统一改走 `fitAt`（含越界 + 占地 + 占位校验）。
        if (!fitAt(s, typeId, cb, x, y)) continue;
        cityNear.push({ board: cb, x, y });
      }
    }
  }
  const nearCity = pickFrom(cityNear, 0x1111);
  if (nearCity) return nearCity;

  // ② 建筑物（`category === 'building'`）附近
  const buildingNear: Array<{ board: string; x: number; y: number }> = [];
  const buildings = s.units.filter((u) => s.unitTypes[u.type]?.category === 'building');
  for (const u of buildings) {
    const ub = boardIdOf(u);
    for (let dy = -2; dy <= 2; dy++) {
      for (let dx = -2; dx <= 2; dx++) {
        const x = u.x + dx;
        const y = u.y + dy;
        if (!fitAt(s, typeId, ub, x, y)) continue;
        buildingNear.push({ board: ub, x, y });
      }
    }
  }
  const nearBuilding = pickFrom(buildingNear, 0x2222);
  if (nearBuilding) return nearBuilding;

  // ③ 非收容物单位附近
  const unitNear: Array<{ board: string; x: number; y: number }> = [];
  const others = s.units.filter((u) => !isContainmentType(s, u.type));
  for (const u of others) {
    const ub = boardIdOf(u);
    for (let dy = -2; dy <= 2; dy++) {
      for (let dx = -2; dx <= 2; dx++) {
        const x = u.x + dx;
        const y = u.y + dy;
        if (!fitAt(s, typeId, ub, x, y)) continue;
        unitNear.push({ board: ub, x, y });
      }
    }
  }
  return pickFrom(unitNear, 0x3333);
}

/**
 * **城市附近**（现实稳定锚 / 烤面包机 / 弹力球物品 / 资料卷）：城占地外扩 2 格内的可站陆地格。
 * 没城市 → null（调用方走兜底）。
 */
export function pickNearCity(
  s: GameState,
  typeId: string,
  hashPick: (s: GameState, salt: number, n: number) => number,
  salt: number,
): { board: string; x: number; y: number } | null {
  const cand: Array<{ board: string; x: number; y: number }> = [];
  for (const city of s.cities ?? []) {
    const cb = boardIdOf(city);
    for (let dy = -city.size - 2; dy <= city.size + 2; dy++) {
      for (let dx = -city.size - 2; dx <= city.size + 2; dx++) {
        const x = city.x + dx;
        const y = city.y + dy;
        if (!fitAt(s, typeId, cb, x, y)) continue;
        cand.push({ board: cb, x, y });
      }
    }
  }
  if (cand.length === 0) return null;
  const p = cand[hashPick(s, salt ^ 0x2b2b, cand.length)]!;
  return { board: p.board, x: p.x, y: p.y };
}

/**
 * **没有单兵 AI 的收容物附近**（绝对排斥动力装甲）：找一只在场、兵种没写 `aiProfile`、
 * 也没有 `seat`（不是独立席位/单兵 AI 操控）的收容物，在它周围 2 格内挑一格能站的；
 * 没有这种收容物 → null（调用方 → 城市附近 → 兜底）。
 */
export function pickNearSoloAi(
  s: GameState,
  typeId: string,
  hashPick: (s: GameState, salt: number, n: number) => number,
  salt: number,
): { board: string; x: number; y: number } | null {
  const cand: Array<{ board: string; x: number; y: number }> = [];
  for (const u of s.units) {
    if (u.hp <= 0) continue;
    const ud = s.unitTypes[u.type];
    if (!ud || typeof ud.traits?.['containment:anomaly'] !== 'string') continue;
    /* 排除有单兵 AI 的（aiProfile / seat） */
    if (ud.aiProfile || ud.seat) continue;
    const ub = boardIdOf(u);
    for (let dy = -2; dy <= 2; dy++) {
      for (let dx = -2; dx <= 2; dx++) {
        const x = u.x + dx;
        const y = u.y + dy;
        if (!fitAt(s, typeId, ub, x, y)) continue;
        cand.push({ board: ub, x, y });
      }
    }
  }
  if (cand.length === 0) return null;
  const p = cand[hashPick(s, salt ^ 0x3c3c, cand.length)]!;
  return { board: p.board, x: p.x, y: p.y };
}

/**
 * **螺旋路**（地形型）：找一片**尽可能 5×5 的平原**，一次性把整块 5×5 覆盖成 `spiral-road`。
 *
 * 口径（用户 2026-12-23）：
 *   · 先找 5×5 全是「平原」(plain) 的区域 → 随机挑一块；
 *   · 没有 → 随机找个 5×5 的地方（不要求全是平原）进场；
 *   · 地图比 5×5 小 → 直接覆盖全图；
 *   · 地形进场走正常的地形修改逻辑（`changeTerrain` → 信息深度裁决），
 *     这里只负责算出「改哪几格」；`placeContainmentTerrain` 逐格调 `api.changeTerrain`。
 *
 * 返回要改成螺旋路的格子列表（可能跨多张图？只取 earth 那张图；别的图不碰）。
 */
export function pickSpiralRoadCells(
  s: GameState,
  hashPick: (s: GameState, salt: number, n: number) => number,
  salt = 1,
): Array<{ x: number; y: number }> | null {
  const b = 'earth';
  const g = boardOf(s, b as never);
  if (!g || g.w === 0 || g.h === 0) return null;
  const SIZE = 5;
  /* 地图小于 5×5 → 覆盖全图 */
  if (g.w < SIZE || g.h < SIZE) {
    const all: Array<{ x: number; y: number }> = [];
    for (let y = 0; y < g.h; y += 1) for (let x = 0; x < g.w; x += 1) all.push({ x, y });
    return all;
  }
  const plain: Array<{ x: number; y: number }> = [];
  const any: Array<{ x: number; y: number }> = [];
  for (let y = 0; y <= g.h - SIZE; y += 1) {
    for (let x = 0; x <= g.w - SIZE; x += 1) {
      let ok = true;
      for (let dy = 0; dy < SIZE && ok; dy += 1) {
        for (let dx = 0; dx < SIZE; dx += 1) {
          const t = g.tiles[(y + dy) * g.w + (x + dx)];
          if (!t || t.terrain !== 'plain') { ok = false; break; }
        }
      }
      if (ok) plain.push({ x, y });
      any.push({ x, y });
    }
  }
  const pool = plain.length > 0 ? plain : any;
  if (pool.length === 0) return null;
  const p = pool[hashPick(s, salt ^ 0x5a5a, pool.length)]!;
  const cells: Array<{ x: number; y: number }> = [];
  for (let dy = 0; dy < SIZE; dy += 1) for (let dx = 0; dx < SIZE; dx += 1) cells.push({ x: p.x + dx, y: p.y + dy });
  return cells;
}

/**
 * 统一兜底（作者 2026-12-22）：**随机一个位置**——不管是不是空地、有没有单位。
 * 用当前棋盘上的任意一格（只要求存在）。
 *
 * 占地 n×n 的兵种必须挑一个**整个 n×n 都在图内**的锚点——
 * 以前直接随机 `i % w, i / w`，3×3 海鳗会有一半掉到图外（用户实机）。
 * 传 `typeId` 就按占地挑；不传就任意一格。
 *
 * 2026-12-22 追加（用户实机）：**只能在陆地走的收容物被召唤到水里了** ——
 * `pickFallback` 原来纯随机不看地形。现在传了 `typeId` 就先按「这个兵种站不站得住
 * 这一格的地形」（`canStandTerrain`）过滤候选；过滤空了（地图上压根没它能站的格）
 * 才退回原来的"任意一格"（宁可有落点，也不返回 null）。
 */
export function pickFallback(
  s: GameState,
  hashPick: (s: GameState, salt: number, n: number) => number,
  salt: number,
  typeId?: string,
): { board: string; x: number; y: number } {
  const ids = boardIds(s);
  const n = typeId ? footprintOfType(s, typeId) : 1;
  /* 按地形过滤——先把「整个 n×n 都站得住」的锚点挑出来 */
  if (typeId) {
    const cand: Array<{ board: string; x: number; y: number }> = [];
    for (const b of ids) {
      const g = boardOf(s, b);
      for (let y = 0; y <= g.h - n; y += 1) {
        for (let x = 0; x <= g.w - n; x += 1) {
          let ok = true;
          for (let dy = 0; dy < n && ok; dy += 1) {
            for (let dx = 0; dx < n; dx += 1) {
              const t = g.tiles[(y + dy) * g.w + (x + dx)];
              if (!t || !canStandTerrain(s, typeId, t.terrain)) { ok = false; break; }
            }
          }
          if (ok) cand.push({ board: b, x, y });
        }
      }
    }
    if (cand.length > 0) {
      const pick = cand[hashPick(s, salt ^ 0xbeef, cand.length)]!;
      return { board: pick.board, x: pick.x, y: pick.y };
    }
    /* 没有能站的格（比如整张图是水 + 陆兵）→ 退回原来的任意一格 */
  }
  const idsPick = ids[hashPick(s, salt ^ 0xfeed, ids.length)]!;
  const g = boardOf(s, idsPick);
  const cols = Math.max(1, g.w - n + 1);
  const rows = Math.max(1, g.h - n + 1);
  const i = hashPick(s, salt ^ 0xbeef, cols * rows);
  return { board: idsPick, x: i % cols, y: Math.floor(i / cols) };
}

/** 每个收容物一只的落点规则表（按兵种 id → 选法）。没登记的走统一兜底（随机位置）。 */
export function pickPlacement(
  s: GameState,
  typeId: string,
  hashPick: (s: GameState, salt: number, n: number) => number,
  salt = 1,
): { board: string; x: number; y: number } {
  const kind: PlacementKind | null =
    typeId === 'giant-eel' ? 'eel'
      : typeId === 'slender-man' || typeId === 'statue' || typeId === 'wax-effigy' || typeId === 'chicken-human'
        ? 'land-hidden'
        : typeId === 'horror-elder' || typeId === 'immortal-lizard'
          ? 'near-city-or-building'
          : typeId === 'reality-anchor' || typeId === 'toaster' || typeId === 'bouncy-ball'
            ? 'near-city'
            : typeId === 'absolute-repulse-power-armor'
              ? 'near-solo-ai'
              : typeId === 'spiral-road'
                ? 'spiral-road'
                : null;

  if (kind === 'eel') {
    return (
      pickLargestWater(s, hashPick, salt, typeId) ??
      pickRandomOpenLand(s, typeId, hashPick, salt) ??
      pickFallback(s, hashPick, salt, typeId)
    );
  }
  if (kind === 'land-hidden') {
    return pickVisibleFreeLand(s, typeId, hashPick, salt) ?? pickFallback(s, hashPick, salt, typeId);
  }
  if (kind === 'near-city-or-building') {
    return pickNearCityOrBuilding(s, typeId, hashPick, salt) ?? pickFallback(s, hashPick, salt, typeId);
  }
  if (kind === 'near-city') {
    return pickNearCity(s, typeId, hashPick, salt) ?? pickFallback(s, hashPick, salt, typeId);
  }
  if (kind === 'near-solo-ai') {
    return pickNearSoloAi(s, typeId, hashPick, salt) ?? pickNearCity(s, typeId, hashPick, salt) ?? pickFallback(s, hashPick, salt, typeId);
  }
  /* 地形型（螺旋路）由 `pickTerrainPlacement` 走；这里给个兜底坐标（不放在 5×5 那套上） */
  if (kind === 'spiral-road') {
    const cells = pickSpiralRoadCells(s, hashPick, salt);
    if (cells && cells.length > 0) return { board: 'earth', x: cells[0]!.x, y: cells[0]!.y };
    return pickFallback(s, hashPick, salt, typeId);
  }
  return pickFallback(s, hashPick, salt, typeId);
}

/**
 * **物品型收容物**「从外部进场时落到哪」：**某个城市附近的陆地格**，
 * 不一定是空地（单位和物品可以同格——掉落物只是 `state.drops` 里的坐标）。
 *
 * 口径：
 *   · 在某座城占地的「外扩 1 圈」范围内随机挑一个**陆地**格（能站人的地形，不含水）；
 *   · 没有城市 → 任意陆地格；都没有 → 统一兜底（随机一格）。
 * 只有认得出「自己有落点」的物品才抢：这里只认 `omnipotent-potion`（其余物品返回 null，
 * 走核心的默认落点 `at` 那格）。
 */
export function pickItemPlacement(
  s: GameState,
  itemId: string,
  hashPick: (s: GameState, salt: number, n: number) => number,
  salt = 1,
): { board: string; x: number; y: number } | null {
  /* 资料卷 / 烤面包机 / 弹力球（物品形态）：城市附近（没有城市 → 任意陆地 → 兜底） */
  if (itemId === 'dossier' || itemId === 'toaster' || itemId === 'bouncy-ball') {
    const nearCity = pickNearCity(s, itemId, hashPick, salt);
    if (nearCity) return nearCity;
    const land: Array<{ board: string; x: number; y: number }> = [];
    eachBoardCell(s, (b, x, y, terrain) => {
      if (terrain === 'water' || terrain === 'deep' || terrain === 'shallow') return;
      land.push({ board: b, x, y });
    });
    if (land.length === 0) return pickFallback(s, hashPick, salt);
    const pick = land[hashPick(s, salt ^ 0x2c2c, land.length)]!;
    return { board: pick.board, x: pick.x, y: pick.y };
  }
  /* 绝对排斥动力装甲：**没有单兵 AI 的收容物附近** → 没有 → 城市附近 → 兜底 */
  if (itemId === 'absolute-repulse-power-armor') {
    const nearSolo = pickNearSoloAi(s, itemId, hashPick, salt);
    if (nearSolo) return nearSolo;
    const nearCity = pickNearCity(s, itemId, hashPick, salt);
    if (nearCity) return nearCity;
    const land: Array<{ board: string; x: number; y: number }> = [];
    eachBoardCell(s, (b, x, y, terrain) => {
      if (terrain === 'water' || terrain === 'deep' || terrain === 'shallow') return;
      land.push({ board: b, x, y });
    });
    if (land.length === 0) return pickFallback(s, hashPick, salt);
    const pick = land[hashPick(s, salt ^ 0x2d2d, land.length)]!;
    return { board: pick.board, x: pick.x, y: pick.y };
  }
  /* 法棍进场=随机一个陆地格（不像药瓶要挑城市附近） */
  if (itemId === 'sharpest-baguette') {
    const land: Array<{ board: string; x: number; y: number }> = [];
    eachBoardCell(s, (b, x, y, terrain) => {
      if (terrain === 'water' || terrain === 'deep' || terrain === 'shallow') return;
      land.push({ board: b, x, y });
    });
    if (land.length === 0) return pickFallback(s, hashPick, salt);
    const pick = land[hashPick(s, salt ^ 0x1b17, land.length)]!;
    return { board: pick.board, x: pick.x, y: pick.y };
  }
  /* 甜味空气糖进场 = 随机一个陆地格（和法棍同口径，不挑城市附近） */
  if (itemId === 'sweet-air-candy') {
    const land: Array<{ board: string; x: number; y: number }> = [];
    eachBoardCell(s, (b, x, y, terrain) => {
      if (terrain === 'water' || terrain === 'deep' || terrain === 'shallow') return;
      land.push({ board: b, x, y });
    });
    if (land.length === 0) return pickFallback(s, hashPick, salt);
    const pick = land[hashPick(s, salt ^ 0x1d17, land.length)]!;
    return { board: pick.board, x: pick.x, y: pick.y };
  }
  /* 占据面具进场 = 随机一个陆地格（和法棍、糖同口径） */
  if (itemId === 'possession-mask') {
    const land: Array<{ board: string; x: number; y: number }> = [];
    eachBoardCell(s, (b, x, y, terrain) => {
      if (terrain === 'water' || terrain === 'deep' || terrain === 'shallow') return;
      land.push({ board: b, x, y });
    });
    if (land.length === 0) return pickFallback(s, hashPick, salt);
    const pick = land[hashPick(s, salt ^ 0x1f17, land.length)]!;
    return { board: pick.board, x: pick.x, y: pick.y };
  }
  if (itemId !== 'omnipotent-potion') return null;
  const nearCity: Array<{ board: string; x: number; y: number }> = [];
  for (const city of s.cities ?? []) {
    const cb = boardIdOf(city);
    const g = boardOf(s, cb);
    for (let dy = -1; dy <= city.size; dy += 1) {
      for (let dx = -1; dx <= city.size; dx += 1) {
        const x = city.x + dx;
        const y = city.y + dy;
        if (x < 0 || y < 0 || x >= g.w || y >= g.h) continue;
        /* 城占的那几格本身也算「城市附近」（物品可以落在城格上） */
        const t = g.tiles[y * g.w + x];
        if (!t) continue;
        if (t.terrain === 'water' || t.terrain === 'shallow') continue;
        nearCity.push({ board: cb, x, y });
      }
    }
  }
  if (nearCity.length > 0) {
    const pick = nearCity[hashPick(s, salt ^ 0x1c17, nearCity.length)]!;
    return { board: pick.board, x: pick.x, y: pick.y };
  }
  /* 没有城市 → 任意陆地格 */
  const land: Array<{ board: string; x: number; y: number }> = [];
  eachBoardCell(s, (b, x, y, terrain) => {
    if (terrain === 'water' || terrain === 'shallow') return;
    land.push({ board: b, x, y });
  });
  if (land.length === 0) return pickFallback(s, hashPick, salt);
  const pick = land[hashPick(s, salt ^ 0x1a17, land.length)]!;
  return { board: pick.board, x: pick.x, y: pick.y };
}

/**
 * **献祭池**「从外部进场时落到哪」：
 *   · **相邻陆地的水域**上的一个随机格（水格的上/下/左/右挨着陆地，而且这一格不是陆地本身）；
 *   · 没有这种地方 → **随机一个格子**（`pickFallback`）。
 *
 * 2026-12-22 用户澄清：**「自己挑格子」这套逻辑是献祭池地形的东西，不是所有地形型收容物都走**。
 * 别的地形（包括螺旋路自己）不声明落点 → 返回 null → 调用方走核心默认（at 那格）。
 */
export function pickTerrainPlacement(
  s: GameState,
  terrainId: string,
  hashPick: (s: GameState, salt: number, n: number) => number,
  salt = 1,
): { board: string; x: number; y: number } | null {
  // 只有献祭池自己声明落点；别的地形不抢（回 null 走默认）
  if (terrainId !== 'sacrifice-pool') return null;
  const byWaterNearLand = pickWaterNextToLand(s, hashPick, salt);
  if (byWaterNearLand) return byWaterNearLand;
  return pickFallback(s, hashPick, salt);
}

/** 水域（`WATER_TERRAINS`）里、四邻里挨着一块陆地的随机一格；没有 → null */
export function pickWaterNextToLand(
  s: GameState,
  hashPick: (s: GameState, salt: number, n: number) => number,
  salt: number,
): { board: string; x: number; y: number } | null {
  const cand: Array<{ board: string; x: number; y: number }> = [];
  for (const b of boardIds(s)) {
    const g = boardOf(s, b);
    for (let y = 0; y < g.h; y += 1) {
      for (let x = 0; x < g.w; x += 1) {
        const t = g.tiles[y * g.w + x];
        if (!t || !WATER_TERRAINS.includes(t.terrain)) continue;
        let nearLand = false;
        for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]] as const) {
          const nx = x + dx;
          const ny = y + dy;
          if (nx < 0 || ny < 0 || nx >= g.w || ny >= g.h) continue;
          const nt = g.tiles[ny * g.w + nx];
          if (nt && terrainPassable(nt.terrain)) { nearLand = true; break; }
        }
        if (nearLand) cand.push({ board: b, x, y });
      }
    }
  }
  if (cand.length === 0) return null;
  const pick = cand[hashPick(s, salt ^ 0x77aa, cand.length)]!;
  return { board: pick.board, x: pick.x, y: pick.y };
}
