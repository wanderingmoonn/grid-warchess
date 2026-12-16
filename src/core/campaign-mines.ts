import { EARTH, boardIdOf, boardOf } from './board.ts';
import { passable, supportsFortifiedRebuild } from './config.ts';
import type { City, GameState, MatchConfig } from './types.ts';

export interface MineSite { x: number; y: number }

/** 双人标准开局共四城。各占一矿时，双方的城市与矿区合计收入都与经典相同。 */
export const MINE_GOLD = 16;
export const CITY_DIVERSION = MINE_GOLD / 2;

export function supportsMines(c: MatchConfig): boolean {
  return supportsFortifiedRebuild(c) && (c.playerCount ?? 2) === 2;
}

/** 只读开局地形，不使用随机数。用两边城门出发的最短陆路筛掉孤岛与偏向一方的矿址。 */
export function placeCampaignMines(s: GameState): MineSite[] {
  const { w, h, tiles } = boardOf(s, EARTH);
  const homes = (side: 'A' | 'B') => s.cities.filter(c => boardIdOf(c) === EARTH && c.owner === side);
  const a = homes('A'), b = homes('B');
  if (a.length !== 2 || b.length !== 2) return [];
  const distances = (cities: City[]) => {
    const d = new Int32Array(w * h).fill(-1);
    const queue: number[] = [];
    for (const c of cities) for (let y = c.y; y < c.y + c.size; y++) {
      for (let x = c.x; x < c.x + c.size; x++) {
        const i = y * w + x;
        d[i] = 0;
        queue.push(i);
      }
    }
    function visit(i: number, next: number) {
      const t = tiles[i];
      if (!t || d[i] !== -1 || t.cityId || !passable(t.terrain)) return;
      d[i] = next;
      queue.push(i);
    }
    for (let head = 0; head < queue.length; head++) {
      const i = queue[head]!, next = d[i]! + 1;
      if (i % w) visit(i - 1, next);
      if (i % w < w - 1) visit(i + 1, next);
      visit(i - w, next);
      visit(i + w, next);
    }
    return d;
  };
  const da = distances(a), db = distances(b);
  const mean = (cities: City[], axis: 'x' | 'y') =>
    cities.reduce((sum, c) => sum + c[axis] + (c.size - 1) / 2, 0) / cities.length;
  const dx = mean(b, 'x') - mean(a, 'x'), dy = mean(b, 'y') - mean(a, 'y');
  const length = Math.hypot(dx, dy) || 1;
  const nx = dx || dy ? dx / length : 1, ny = dy / length;
  const occupied = new Set<number>();
  for (const u of s.units) {
    if (boardIdOf(u) !== EARTH) continue;
    const n = s.unitTypes[u.type]?.footprint ?? 1;
    for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) occupied.add((u.y + j) * w + u.x + i);
  }
  const span = Math.min(w, h);
  const wings: {site: MineSite; score: number; bias: number}[][] = [[], []];
  for (let i = 0; i < tiles.length; i++) {
    const t = tiles[i]!, x = i % w, y = Math.floor(i / w);
    if (t.cityId || t.terrain === 'bridge' || t.terrain === 'shallow' || occupied.has(i)) continue;
    const bias = da[i]! - db[i]!;
    if (Math.min(da[i]!, db[i]!) < 2) continue;
    const cx = x - (w - 1) / 2, cy = y - (h - 1) / 2;
    const depth = Math.abs(nx * cx + ny * cy), wing = nx * cy - ny * cx;
    if (depth > span * 0.32 || Math.abs(wing) < span * 0.075 || Math.abs(wing) > span * 0.43) continue;
    const score = depth * 2 + Math.abs(Math.abs(wing) - span * 0.21) * 3 +
      Math.abs(bias) * 3 + (da[i]! + db[i]!) * 0.25 + (t.terrain === 'forest' ? 2 : 0);
    wings[wing < 0 ? 0 : 1]!.push({site: {x, y}, score, bias});
  }
  // 两点若都略偏同一侧，尽量用对翼抵消。每种路程差只需保留得分最好的位置。
  function best(group: typeof wings[number]) {
    const picks = new Map<number, typeof group[number]>();
    for (const p of group) if ((picks.get(p.bias)?.score ?? Infinity) > p.score) picks.set(p.bias, p);
    return [...picks.values()];
  }
  let score = Infinity, result: MineSite[] = [];
  for (const left of best(wings[0]!)) for (const right of best(wings[1]!)) {
    const cost = left.score + right.score + Math.abs(left.bias + right.bias) * 5;
    if (cost < score) {
      result = [left.site, right.site];
      score = cost;
    }
  }
  return result;
}
