import { EARTH, boardIdOf, boardOf } from './board.ts';
import { passable, supportsFortifiedRebuild } from './config.ts';
import type { City, GameState, MatchConfig, UnitTypeDef } from './types.ts';

export interface MineSite { x: number; y: number }

/** 旧两翼争夺存档仍按原值重放。城收调整与矿金分开，增产不额外削减城市。 */
export const MINE_GOLD = 30;
export const CITY_DIVERSION = 8;
export const mineGold = (config: MatchConfig): number => config.campaignV2 ? MINE_GOLD : 16;

export function campaignEconomyGold(config: MatchConfig, def: UnitTypeDef, gold: number): number {
  return config.campaignV2 && def.category === 'economy' && gold > 0
    ? Math.max(1, Math.floor(gold / 2)) : gold;
}

/** 12、16、20、24 格分别放 2、4、6、8 矿。更大的图每 8 格增加一对。 */
export function mineTarget(span: number): number {
  const extra = span <= 24 ? Math.floor((span - 12) / 4) : 3 + Math.floor((span - 24) / 8);
  return 2 * (1 + Math.max(0, extra));
}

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
    const fp = s.unitTypes[u.type]?.footprint;
    const n = typeof fp === 'number' && fp >= 1 ? fp : 1;
    for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) occupied.add((u.y + j) * w + u.x + i);
  }
  const span = Math.min(w, h);
  const wings: {site: MineSite; score: number; bias: number}[][] = [[], []];
  const center: typeof wings[number] = [];
  const banks: {site: MineSite; wing: number; depth: number}[][] = [[], []];
  for (let i = 0; i < tiles.length; i++) {
    const t = tiles[i]!, x = i % w, y = Math.floor(i / w);
    if (t.cityId || t.terrain === 'bridge' || t.terrain === 'shallow' || occupied.has(i)) continue;
    const bias = da[i]! - db[i]!;
    const cx = x - (w - 1) / 2, cy = y - (h - 1) / 2;
    const depth = Math.abs(nx * cx + ny * cy), wing = nx * cy - ny * cx;
    if (Math.min(da[i]!, db[i]!) < 2) {
      // 完全隔水的两岸分别留候选位。双方都到不了的孤岛、城门和水面不布矿。
      if (s.config.campaignV2 && Math.max(da[i]!, db[i]!) >= 2 && Math.min(da[i]!, db[i]!) < 0 &&
          depth <= span * 0.36 && Math.abs(wing) <= span * 0.42) {
        banks[da[i]! > 0 ? 0 : 1]!.push({site:{x,y}, wing, depth});
      }
      continue;
    }
    const score = depth * 2 + Math.abs(Math.abs(wing) - span * 0.21) * 3 +
      Math.abs(bias) * 3 + (da[i]! + db[i]!) * 0.25 + (t.terrain === 'forest' ? 2 : 0);
    const candidate = {site: {x, y}, score, bias};
    if (s.config.campaignV2 && Math.hypot(cx, cy) < span * 0.42) center.push(candidate);
    if (depth > span * 0.32 || Math.abs(wing) < span * 0.075 || Math.abs(wing) > span * 0.43) continue;
    wings[wing < 0 ? 0 : 1]!.push(candidate);
  }
  // 两点若都略偏同一侧，尽量用对翼抵消。每种路程差只需保留得分最好的位置。
  function best(group: typeof wings[number], spacing: number) {
    const picks = new Map<number, typeof group[number]>();
    for (const p of group) {
      if (result.some(q => Math.abs(q.x - p.site.x) + Math.abs(q.y - p.site.y) < spacing)) continue;
      if ((picks.get(p.bias)?.score ?? Infinity) > p.score) picks.set(p.bias, p);
    }
    return [...picks.values()];
  }
  const target = s.config.campaignV2 ? mineTarget(span) : 2;
  const result: MineSite[] = [];
  let balance = 0;
  // 中场地形拥挤时逐步放宽间距，始终成对追加，且矿格不能相邻。
  const spacings = s.config.campaignV2 ? [Math.max(3, Math.floor(span / 5)), 3, 2] : [0];
  for (const spacing of new Set(spacings)) {
    while (result.length < target) {
      const west = best(wings[0]!, spacing), east = best(wings[1]!, spacing);
      let score = Infinity;
      let pair: [MineSite, MineSite] | undefined;
      let delta = 0;
      for (const left of west) for (const right of east) {
        if (Math.abs(left.site.x - right.site.x) + Math.abs(left.site.y - right.site.y) < spacing) continue;
        const bias = left.bias + right.bias;
        const cost = left.score + right.score + Math.abs(balance + bias) * 5;
        if (cost < score) {
          pair = [left.site, right.site];
          score = cost;
          delta = bias;
        }
      }
      if (!pair) break;
      result.push(...pair);
      balance += delta;
    }
  }
  // 一翼被水域截断时，优先在中部其余双方可达的格子补齐。
  for (const spacing of [3, 2]) {
    while (result.length < target && center.length) {
      const candidates = best(center, spacing);
      const first = candidates.sort((a,b) => a.score - b.score)[0];
      if (!first) break;
      result.push(first.site);
      const cost = (p: typeof first) => p.score + 5 * Math.abs(balance + first.bias + p.bias);
      const second = best(center, spacing).sort((a,b) => cost(a) - cost(b))[0];
      if (!second) { result.pop(); break; }
      result.push(second.site);
      balance += first.bias + second.bias;
    }
  }
  // 优先用共同陆路。只有不足时才补岸矿，每对分属两侧，需渡河才能夺取对岸矿区。
  const missing = (target - result.length) / 2;
  for (let k = 0; k < missing; k++) {
    const aim = ((k + 0.5) / missing - 0.5) * span * 0.72;
    const pick = (bank: typeof banks[number], extra?: MineSite) => {
      let winner: MineSite | undefined, cost = Infinity;
      for (const p of bank) {
        const d = (q: MineSite) => Math.abs(p.site.x - q.x) + Math.abs(p.site.y - q.y);
        if (result.some(q => d(q) < 2) || (extra && d(extra) < 2)) continue;
        const value = p.depth + 2 * Math.abs(p.wing - aim);
        if (value < cost) { winner = p.site; cost = value; }
      }
      return winner;
    };
    const first = pick(banks[0]!);
    const second = pick(banks[1]!, first);
    if (first && second) result.push(first, second);
  }
  return result;
}
