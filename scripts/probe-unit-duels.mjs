/**
 * 两两试阵。用真实 MOVE/ATTACK/END_TURN 和换边重赛观测普攻线，不将它解释为战役胜率。
 * node --experimental-strip-types scripts/probe-unit-duels.mjs [切片 same|next|both|complete] [分片号 总片数]
 * node --experimental-strip-types scripts/probe-unit-duels.mjs --trace spearman knight budget
 */
import { strict as assert } from 'node:assert';
import { pathToFileURL } from 'node:url';
import { resolve } from 'node:path';
import {
  AMMO_KEY,
  applyAction,
  canAttack,
  canMove,
  canStrike,
  distBetweenUnits,
  isArmed,
  reachableTiles,
  unitInSightOf,
  unitLayer,
} from '../src/core/rules.ts';
import { arena, defs, inspect, kits, packs, place } from './probe-unit-arena.mjs';

export const troops = defs.filter((d) => d.category === 'combat' && !d.legacy && !d.summonedOnly && !d.campOnly);
export const byId = Object.fromEntries(defs.map((u) => [u.id, u]));
// 专用生产线按实付金币另列，不能与一般购买率混算，未计设施和其他前提。
export const market = [
  ...troops,
  ...defs.filter((d) => d.category === 'combat' && d.campOnly && !d.legacy && !d.summonedOnly),
];
const readyCost = Object.fromEntries(market.map((t) => [t.id, kits.get(t.id)?.kit.add ?? inspect(t).price ?? t.cost]));
export function pairs(span = 'same') {
  const out = [];
  const pool = span === 'complete' ? market : troops;
  for (const [i, a] of pool.entries())
    for (const b of pool.slice(i + 1)) {
      const gap = Math.abs(a.era - b.era);
      if (span === 'complete' || (gap === 0 && span !== 'next') || (gap === 1 && span !== 'same'))
        out.push([a.id, b.id]);
    }
  return out;
}

// 从两方各 1 到 4 个名额中找出支出最接近的编队，比例相同用最小规模。英雄只出一名。
// 记录剩余金币。花费差大时不把结果当作同价表现。
export function squads(a, b, priceA = readyCost[a.id], priceB = readyCost[b.id]) {
  assert(priceA > 0 && priceB > 0);
  let best;
  for (let l = 1; l <= (a.hero ? 1 : 4); l++)
    for (let r = 1; r <= (b.hero ? 1 : 4); r++) {
      const L = l * priceA,
        R = r * priceB;
      const ratio = Math.min(L, R) / Math.max(L, R);
      if (!best || ratio > best.ratio) best = { l, r, L, R, ratio };
    }
  return best;
}
const isSea = (d) => d.domain === 'water';
function terrainFor(s, a, b, broken) {
  const seaA = isSea(a),
    seaB = isSea(b);
  const coast = seaA !== seaB && unitLayer(s, { type: (seaA ? b : a).id }) !== 'air';
  const tiles = {};
  for (let i = 0; i < s.tiles.length; i++) {
    if (s.tiles[i].cityId) continue;
    const x = i % s.w,
      y = Math.floor(i / s.w);
    const water = (seaA || seaB) && y >= 5 && y <= 15 && (!coast || (x < 10 ? seaA : seaB));
    const ground = broken && y >= 6 && y <= 14;
    const edge = Math.min(x, 19 - x);
    const terrain = water ? 'water' : ground && edge >= 8 ? 'forest' : ground && edge === 6 ? 'hill' : 'plain';
    s.tiles[i] = tiles[terrain] ??= { terrain, cityId: null };
  }
}
export function readyTroop(s, d, owner, x, y, kit = kits.get(d.id)) {
  const u = place(s, d.id, owner, x, y, s.tiles[y * s.w + x].terrain);
  if (kit) {
    u.items = structuredClone(kit.mounted.items);
    u.custom = structuredClone(kit.mounted.custom);
  }
  if (d.ammo != null) u.custom = { ...u.custom, [AMMO_KEY]: { left: d.ammo } };
  if (d.hatch) u.hatchLeft = d.hatch.turns;
  return u;
}

export function field(a, b, mode = 'far', opts = {}) {
  const era = Math.max(a.era, b.era);
  const extra = [
    ...new Set(
      [a, b]
        .flatMap((d) => (packs[d.id] === 'dark-turmoil' ? ['cultivation', 'dark-turmoil'] : [packs[d.id]]))
        .filter((id) =>
          ['cultivation', 'fantasy', 'space-age', 'containment', 'city-works', 'dark-turmoil'].includes(id),
        ),
    ),
  ].sort();
  const s = arena(era, 'mech', false, extra);
  s.fog = mode === 'cover' || mode === 'mist';
  // 保持首轮双方单位都能立即行动。补给设施不入战斗方阵。
  s.turn = 15;
  s.round = 8;
  s.seatTurn = { A: 8, B: 7 };
  s.players = { ...s.players, A: { ...s.players.A, gold: 700 }, B: { ...s.players.B, gold: 700 } };
  const gap =
    opts.gap ??
    (mode === 'close'
      ? 1
      : ['budget', 'line', 'skirmish'].includes(mode)
        ? Math.min(8, era + 2)
        : [0, 4, 5, 6, 7, 8, 9, 10, 12][era]);
  terrainFor(s, a, b, mode === 'cover' || mode === 'rough');
  // 报价试验可以传入预算内的固定人数和候选面板。只替换这场训练局的单位表。
  if (opts.candidate) {
    const d = opts.candidate;
    assert(d.id === a.id || d.id === b.id);
    s.unitTypes = { ...s.unitTypes, [d.id]: { ...s.unitTypes[d.id], ...d } };
  }
  const sq = opts.squad ?? (mode === 'budget' ? squads(a, b, opts.priceA, opts.priceB) : { l: 1, r: 1 });
  assert([sq.l, sq.r].every((n) => Number.isInteger(n) && n >= 1 && n <= 4));
  const X = 10 - Math.floor(gap / 2) - 1;
  const start = (d, num, owner, kit) => {
    const w = d.footprint ?? 1;
    const x = owner === 'A' ? X - (w - 1) : X + gap;
    const yList = w === 2 ? [9, 11, 7, 13] : [10, 11, 9, 12];
    let first;
    for (let i = 0; i < num; i++) {
      const u = readyTroop(s, d, owner, x, yList[i], kit);
      first ??= u;
      if (kit) place(s, kit.kit.power, owner, (owner === 'A' ? 1 : 15) + i, 17);
    }
    return first;
  };
  const l = start(a, sq.l, 'A', opts.kitA ?? kits.get(a.id));
  const r = start(b, sq.r, 'B', opts.kitB ?? kits.get(b.id));
  assert.equal(distBetweenUnits(s, l, r), gap);
  return { s, gap, sq };
}

// 完全知情时朝可打的最远落点移动。迷雾下只按能看到的敌人选位。
// 未接敌的编队沿行军轴线前进。已在射程内时原地开火，不人为给骑射兵无限风筝的空间。
const fighters = (s, p) =>
  s.units.filter((u) => u.owner === p && u.hp > 0 && s.unitTypes[u.type]?.category === 'combat' && !u.carrierId);
const visible = (s, p) => fighters(s, p === 'A' ? 'B' : 'A').filter((t) => unitInSightOf(s, p, t));
const byHp = (a, b) => a.hp - b.hp || a.id.localeCompare(b.id, 'en');
function approach(s, u, targets, withdraw = false) {
  if (!canMove(u) || !isArmed(s, u)) return;
  let best,
    bestScore = -Infinity;
  const moves = reachableTiles(s, u);
  const forward = u.owner === 'A' ? 1 : -1;
  for (const [index, cost] of moves) {
    const x = index % s.w,
      y = Math.floor(index / s.w);
    if (x === u.x && y === u.y) continue;
    const here = { ...u, x, y };
    let score;
    if (!targets.length) {
      if ((x - u.x) * forward <= 0) continue;
      score = 50 * forward * (x - u.x) - Math.abs(y - u.y);
    } else {
      let nearest = Infinity,
        bestShot = -Infinity;
      for (const v of targets) {
        const dist = distBetweenUnits(s, here, v);
        if (dist < nearest) nearest = dist;
        if (canStrike(s, here, v)) bestShot = Math.max(bestShot, 1000 + dist * 5 - Math.min(v.hp, 999) / 1000);
      }
      score = Math.max(bestShot, -nearest * 5);
    }
    score -= 0.02 * cost + 0.001 * Math.abs(y - 10);
    if (score > bestScore) {
      bestScore = score;
      best = { x, y };
    }
  }
  if (!best) return;
  if (withdraw) {
    const was = Math.max(...targets.filter((v) => canStrike(s, u, v)).map((v) => distBetweenUnits(s, u, v)));
    const moved = { ...u, ...best };
    if (!targets.some((v) => canStrike(s, moved, v) && distBetweenUnits(s, moved, v) > was)) return;
  }
  if (targets.length && bestScore < 0) {
    const current = Math.min(...targets.map((t) => distBetweenUnits(s, u, t)));
    if (-current * 5 >= bestScore) return;
  }
  return { type: 'MOVE', unitId: u.id, ...best };
}

export function playField(a, b, mode = 'far', opts = {}) {
  let { s, gap, sq } = field(a, b, mode, opts);
  opts.deploy?.(s);
  const trace = opts.trace ? [] : undefined;
  const start = s.round;
  const record = { shots: [0, 0], moves: [0, 0], first: 0, turns: 0, damage: [0, 0], back: [0, 0] };
  const get = (id) => s.units.find((u) => u.id === id);
  const snapshot = () =>
    s.units
      .filter((u) => s.unitTypes[u.type].category === 'combat')
      .map((u) => [u.id, u.type, u.owner, u.x, u.y, u.hp]);
  const act = (action) => {
    const player = s.current;
    const before = action.unitId ? get(action.unitId) : undefined;
    const target = action.targetId ? get(action.targetId) : undefined;
    const r = applyAction(s, action, player);
    if (!r.ok) {
      (record.blocks ??= []).push([player, action.type, r.reason]);
      if (trace) trace.push([s.round - start + 1, player, action, r.reason, snapshot()]);
      return false;
    }
    s = r.state;
    const i = player === 'A' ? 0 : 1;
    if (action.type === 'MOVE') record.moves[i]++;
    if (action.type === 'ATTACK') {
      record.shots[i]++;
      record.first ||= (i ? -1 : 1) * (s.turn - 14);
      record.damage[i] += Math.max(0, target.hp - (get(target.id)?.hp ?? 0));
      record.back[i] += Math.max(0, before.hp - (get(before.id)?.hp ?? 0));
    }
    if (trace) trace.push([s.round - start + 1, player, action, 'ok', snapshot()]);
    return true;
  };
  if (trace) trace.push([1, 'A', { type: 'START' }, 'ok', snapshot()]);
  const over = () => s.winner || !fighters(s, 'A').length || !fighters(s, 'B').length;
  for (let turn = 0; turn < 2 * (opts.rounds ?? 6) && !over(); turn++) {
    record.turns = turn + 1;
    const side = s.current;
    for (const { id } of fighters(s, side)) {
      let u = get(id);
      if (!u || !canAttack(u) || !isArmed(s, u)) continue;
      const seen = visible(s, side);
      const reachable = seen.some((v) => canStrike(s, u, v));
      if (!reachable || mode === 'skirmish' || opts.kiteSide === side) {
        const move = approach(s, u, seen, reachable);
        if (move) act(move);
      }
      for (let budget = 0; (u = get(id)) && canAttack(u) && !over(); budget++) {
        assert(budget < 32, '出手没有消耗次数');
        const options = visible(s, side)
          .filter((v) => canStrike(s, u, v))
          .sort(byHp);
        const plan = opts.choose ? opts.choose(s, u, options) : { target: options[0] };
        if (!plan?.target) break;
        const action = {
          type: 'ATTACK',
          unitId: id,
          targetId: plan.target.id,
          ...(plan.weapon ? { weapon: plan.weapon } : {}),
        };
        if (!act(action)) break;
      }
      if (over()) break;
    }
    if (!over() && turn + 1 < 2 * (opts.rounds ?? 6)) assert(act({ type: 'END_TURN' }));
  }
  const left = ['A', 'B'].map((p) => fighters(s, p).reduce((sum, u) => sum + u.hp, 0));
  const result = left[0] > 0 && left[1] === 0 ? 1 : left[1] > 0 && left[0] === 0 ? -1 : 0;
  return { result, ...record, left, ...(trace ? { gap, sq, trace } : {}) };
}

export const cases = ['close', 'far', 'cover', 'budget', 'line', 'skirmish', 'mist', 'rough'];
export function contest([left, right], modes = cases) {
  const a = byId[left],
    b = byId[right];
  const costs = squads(a, b);
  const battles = {};
  for (const m of modes) {
    const one = playField(a, b, m);
    const two = playField(b, a, m);
    battles[m] = [one, two];
  }
  return { a: left, b: right, costs, battles };
}
if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  const [span = 'same', a = '0', b = '1', mode = 'far'] = process.argv.slice(2);
  if (span === '--trace') console.log(JSON.stringify(playField(byId[a], byId[b], mode, { trace: true })));
  else {
    assert(
      ['same', 'next', 'both', 'complete'].includes(span) &&
        Number.isInteger(+a) &&
        Number.isInteger(+b) &&
        +a >= 0 &&
        +a < +b,
    );
    for (const [i, pair] of pairs(span).entries()) if (i % +b === +a) console.log(JSON.stringify(contest(pair)));
  }
}
