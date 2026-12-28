/**
 * 机械化时代对孤立战列舰的编队检验。在中线相距 5、7、9 格交换先后手。
 * node --experimental-strip-types scripts/probe-unit-fleet.mjs
 * 紧凑与散开阵型改变僚舰的侧向位置。战列舰优先让射程内可见目标损失更多按生命折算的造价。传 --reply 核对第二轮。
 */
import { strict as assert } from 'node:assert';
import { pathToFileURL } from 'node:url';
import { resolve } from 'node:path';
import { applyAction, canMove, canStrike, reachableTiles } from '../src/core/rules.ts';
import { inspect } from './probe-unit-arena.mjs';
import { byId, field, playField, readyTroop } from './probe-unit-duels.mjs';
const enemy = 'nv_battleship';
const deep = 'nv_fleet_sub',
  sub = 'nv_submarine',
  boat = 'nv_torpedo_boat',
  plane = 'af_dive_bomber',
  balloon = 'af_balloon',
  scout = 'af_scout';
export const teams = [
  [sub, sub],
  [sub, deep],
  [deep, sub],
  [deep, deep],
  [sub, sub, sub],
  [sub, sub, balloon],
  [sub, sub, scout],
  [sub, sub, boat],
  [sub, boat, boat, boat],
  [deep, boat, boat],
  [sub, 'nv_light_cruiser'],
  [sub, 'nv_heavy_cruiser'],
  [sub, 'nv_cruiser'],
  [deep, 'nv_frigate'],
  ['nv_cruiser', 'nv_cruiser'],
  ['mod_destroyer', 'mod_destroyer'],
  [boat, boat, boat, boat],
  [plane, plane],
  [plane, plane, balloon],
  [plane, sub],
  [plane, deep],
  ['af_sturmovik', deep],
  ['af_sturmovik', 'af_sturmovik'],
  ['af_sturmovik', plane],
  ['af_heavy_bomber', scout],
  ['af_naval_plane', 'af_naval_plane', balloon],
  [sub, 'af_naval_plane', boat],
  ['nv_battlecruiser', balloon],
  ['nv_battlecruiser', boat],
  ['nv_heavy_cruiser', 'nv_frigate'],
];
const prices = Object.fromEntries([...new Set([enemy, ...teams.flat()])].map((id) => [id, inspect(byId[id]).price]));
const cost = (team) => team.reduce((v, k) => v + prices[k], 0);
const choose = (s, u, options) => {
  if (!options.length || u.type !== enemy || options.length === 1) return { target: options[0] };
  let best = -Infinity,
    target;
  for (const t of options) {
    const r = applyAction(s, { type: 'ATTACK', unitId: u.id, targetId: t.id }, u.owner);
    assert(r.ok, r.reason);
    let loss = 0;
    for (const v of options) {
      const left = r.state.units.find((o) => o.id === v.id)?.hp ?? 0;
      loss += (prices[v.type] * (v.hp - left)) / byId[v.type].maxHp;
    }
    if (loss > best) {
      best = loss;
      target = t;
    }
  }
  return { target };
};
export function plan(team, { fog = false, gap = 7, first = true, spread = false, kite = false, trace = false } = {}) {
  const side = first ? 'A' : 'B';
  const [a, b] = first ? [byId[team[0]], byId[enemy]] : [byId[enemy], byId[team[0]]];
  const opts = {
    gap,
    kiteSide: kite ? (first ? 'B' : 'A') : undefined,
    trace,
    choose,
    deploy: (s) => {
      const lead = s.units.find((u) => u.owner === side);
      const offsets = spread ? [0, 3, -3, 5] : [0, 1, -1, 2];
      for (let i = 1; i < team.length; i++) readyTroop(s, byId[team[i]], side, lead.x, lead.y + offsets[i]);
    },
  };
  return [a, b, fog ? 'mist' : 'line', opts];
}
export function fleetState(team, settings) {
  const args = plan(team, settings);
  const { s } = field(...args);
  args[3].deploy(s);
  return s;
}
export function engage(team, settings) {
  const r = playField(...plan(team, settings));
  assert(!r.blocks, JSON.stringify([team, settings, r.blocks]));
  const i = settings.first === false ? 1 : 0;
  return {
    team,
    cost: cost(team),
    ship: prices[enemy],
    ...settings,
    result: r.result * (i ? -1 : 1) || 0,
    turns: r.turns,
    own: r.left[i],
    foe: r.left[1 - i],
    shots: r.shots[i],
    fired: r.shots[1 - i],
    trace: r.trace,
  };
}
export function* fleetDrills() {
  for (const team of teams)
    for (const gap of [5, 7, 9])
      for (const fog of [false, true])
        for (const spread of [false, true])
          for (const kite of [false, true])
            for (const first of [true, false]) yield engage(team, { gap, fog, spread, kite, first });
}
// 第 26 例的战列舰在原地先攻。限定双方首轮按案例行动，第二轮再枚举移动、开火和停火。
// 只要蓝方现存某舰有办法下一击击沉对方就记录该走法，不推断首轮其他路线的结果。
function step(s, action) {
  const r = applyAction(s, action, s.current);
  assert(r.ok, r.reason);
  return r.state;
}
function* available(s, id, allowSkip = false) {
  const u = s.units.find((t) => t.id === id);
  const poses = [[s, null]];
  if (canMove(u))
    for (const i of reachableTiles(s, u).keys()) {
      const x = i % s.w,
        y = Math.floor(i / s.w);
      if (x === u.x && y === u.y) continue;
      const move = { type: 'MOVE', unitId: id, x, y };
      const r = applyAction(s, move, s.current);
      if (r.ok) poses.push([r.state, move]);
    }
  for (const [ss, move] of poses) {
    const shooter = ss.units.find((t) => t.id === id);
    for (const target of ss.units)
      if (target.owner !== ss.current && canStrike(ss, shooter, target)) {
        const attack = { type: 'ATTACK', unitId: id, targetId: target.id };
        yield [step(ss, attack), { move, attack }];
      }
    if (allowSkip) yield [ss, { move }];
  }
}
export function* secondVolley() {
  const pair = ['nv_battlecruiser', 'nv_torpedo_boat'];
  for (const spread of [false, true]) {
    const opts = { gap: 5, first: false, fog: false, spread, kite: false };
    let s = fleetState(pair, opts);
    const id = s.units.find((t) => t.type === enemy).id;
    for (const [round, side, a] of engage(pair, { ...opts, trace: true }).trace.slice(1)) {
      if (side === 'A' && round >= 2) break;
      s = step(s, a);
    }
    assert(s.current === 'A' && !s.winner, '首轮接敌结果已变，需更新第二轮的观察起点');
    for (const [state, a] of available(s, id, true)) {
      const next = state.winner ? state : step(state, { type: 'END_TURN' });
      let response = next.winner === 'B' ? { end: true } : null;
      if (!next.winner)
        search: for (const u of next.units.filter((t) => t.owner === 'B')) {
          for (const [end, answer] of available(next, u.id))
            if (!end.units.some((v) => v.id === id)) {
              response = answer;
              break search;
            }
        }
      yield { spread, ...a, enemy: next.units.map((t) => [t.id, t.hp]), response };
    }
  }
}
if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  const rows = process.argv.includes('--reply') ? secondVolley() : fleetDrills();
  for (const row of rows) console.log(JSON.stringify(row));
}
