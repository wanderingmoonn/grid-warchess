/**
 * 在可共存的两套兵种表上核对目标判定。逐个尝试同格、贴身和射程内外，
 * 强制提交实际攻击，不用能否点选来替代结算。默认只跑代表目标，加 --all 检查全部组合。
 * node --experimental-strip-types scripts/probe-unit-targets.mjs [--all] [--trace] [--works] [分片号 总片数]
 * 每个攻击者输出一行 JSON。关闭迷雾，按已有兵种布阵，不代表每种组合能在标准地图上招募。
 */
import { strict as assert } from 'node:assert';
import { EXPANSIONS } from '../src/core/expansions.ts';
import { createMatch } from '../src/core/setup.ts';
import { UNIT_TYPES } from '../src/core/config.ts';
import {
  applyAction,
  attackableTargets,
  attacksPerTurn,
  canSiegeAt,
  canStrike,
  distBetweenUnits,
  effectiveRange,
  isArmed,
  previewAttack,
  siegeTargets,
  unitLayer,
} from '../src/core/rules.ts';
import { configOf } from './probe-unit-tactics.mjs';

const full = process.argv.includes('--all');
const trace = process.argv.includes('--trace');
const [part = 0, count = 1] = process.argv
  .slice(2)
  .filter((s) => !s.startsWith('--'))
  .map(Number);
assert(Number.isInteger(count) && count > 0 && Number.isInteger(part) && part >= 0 && part < count);
const config = configOf({ profile: 'space', size: 24, era: 6, style: 'open', first: 'A', level: 'tactic', v2: false });
const packs = EXPANSIONS.filter((p) => p.units?.length);
const defs = [...Object.values(UNIT_TYPES), ...packs.flatMap((p) => p.units)].filter((d) => d.id !== '__city__');
const blank = { terrain: 'plain', cityId: null };
const water = { terrain: 'water', cityId: null };

function game(exclude) {
  const expansionIds = [...config.expansionIds, ...packs.map((p) => p.id)].filter((id) => !exclude.includes(id));
  const s = createMatch({ ...config, expansionIds: [...new Set(expansionIds)] }, 126601);
  s.fog = false;
  s.turn = 15;
  s.round = 8;
  s.units = [];
  s.tiles = s.tiles.map(() => blank);
  s.cities = ['A', 'B'].map((owner, i) => ({ ...s.cities.find((c) => c.owner === owner), x: 2 + 17 * i, y: 2 }));
  for (const c of s.cities) paint(s, c, { terrain: 'city', cityId: c.id });
  return s;
}

function paint(s, u, tile) {
  const n = u.size ?? s.unitTypes[u.type]?.footprint ?? 1;
  for (let dy = 0; dy < n; dy++) for (let dx = 0; dx < n; dx++) s.tiles[(u.y + dy) * s.w + u.x + dx] = tile;
}

function piece(def, owner, x) {
  return { type: def.id, id: owner + '-unit', owner, x, y: 10, hp: def.maxHp, kills: 0, acted: false, moved: false };
}

const boards = [game(['city-works']), game(['cultivation', 'dark-turmoil'])];
if (process.argv.includes('--works')) boards.reverse();
const samples = ['tank', 'tower', 'nv_frigate', 'nv_fleet_sub', 'af_fighter', 'nv_carrier', 'armor_tower'];
const one = (s, id) => s.units.find((t) => t.id === id);
const newCounts = () => ({ pairs: 0, attempted: 0, listed: 0, allowed: 0, counters: 0, previewCounter: 0 });
const cityId = '__city__';
const tests = defs.map((t) => t.id);
assert.equal(new Set(tests).size, tests.length);
for (const [i, id] of tests.entries()) {
  if (i % count !== part) continue;
  const base = boards.find((s) => s.unitTypes[id]);
  assert(base, id);
  const a = base.unitTypes[id];
  const primary = piece(a, 'A', 4);
  const layer = unitLayer(base, primary);
  const site = layer === 'ground' && a.domain === 'water' ? 'surface' : layer;
  const range = effectiveRange(base, primary);
  const row = {
    trace: trace ? [] : undefined,
    id,
    name: a.name,
    era: a.era,
    category: a.category,
    site,
    range,
    armed: isArmed(base, primary),
    counts: newCounts(),
    by: {},
    shots: [],
    examples: [],
    mismatch: [],
    counterDiff: [],
    omitted: [],
  };
  for (const target of [...(full ? tests : samples), cityId]) {
    const city = target === cityId;
    const source = boards.find((s) => s.unitTypes[id] && (city || s.unitTypes[target]));
    if (!source) {
      row.omitted.push(target);
      continue;
    }
    const actual = source.unitTypes[id];
    const d = city ? null : source.unitTypes[target];
    const layerB = city ? 'city' : unitLayer(source, piece(d, 'B', 9));
    const bSite = layerB === 'ground' && d?.domain === 'water' ? 'surface' : layerB;
    const m = (row.by[bSite] ??= newCounts());
    row.counts.pairs++;
    m.pairs++;
    const pawn = source === base ? primary : piece(actual, 'A', 4);
    const reachHere = source === base ? range : effectiveRange(source, pawn);
    const offset = layerB === 'air' && layer !== 'air' ? 1 : 0;
    // 同格跨层另测。以占地边缘计算距离，保留刚好够得着与再远一格两侧。
    const gaps = new Set([1, Math.max(1, reachHere - offset), Math.max(1, reachHere - offset + 1)]);
    if (!city && layer !== layerB && (layer === 'air' || layerB === 'air' || actual.domain === d.domain)) gaps.add(0);
    let fired = false;
    for (const gap of gaps) {
      const x = pawn.x + (actual.footprint ?? 1) - 1 + gap;
      const s = { ...source, tiles: source.tiles.slice(), units: [pawn] };
      if (actual.domain === 'water') paint(s, pawn, water);
      let v;
      if (city) {
        s.cities = [source.cities[0], { ...source.cities[1], x, y: pawn.y }];
        v = s.cities[1];
        paint(s, source.cities[1], blank);
        paint(s, v, { terrain: 'city', cityId: v.id });
      } else {
        v = piece(d, 'B', x);
        s.units.push(v);
        if (d.domain === 'water') paint(s, v, water);
      }
      assert.equal(distBetweenUnits(s, pawn, v), gap, `${id} → ${target} @ ${gap}`);
      const action = city
        ? { type: 'SIEGE', unitId: pawn.id, cityId: v.id }
        : { type: 'ATTACK', unitId: pawn.id, targetId: v.id };
      const reach = city ? canSiegeAt(s, pawn, v, v.x, v.y) : canStrike(s, pawn, v);
      const listed = city ? siegeTargets(s, pawn).includes(v) : attackableTargets(s, pawn).includes(v);
      const r = applyAction(s, action);
      const preview = listed && !city ? previewAttack(s, pawn, v) : null;
      const alive = r.ok && (city ? r.state.cities.find((q) => q.id === v.id && !q.ruined) : one(r.state, v.id));
      const hit = r.ok ? v.hp - Math.max(0, alive?.hp ?? 0) : 0;
      const lost = r.ok ? pawn.hp - (one(r.state, pawn.id)?.hp ?? 0) : 0;
      // 以存活者的反击次数变化为准。特殊结算还会令本体消失、复活或转移伤害，
      // 因此下文只记录预览差异，不把差异数直接当作错误数。
      const counter = !!(
        !city &&
        alive &&
        (alive.countersLeft ?? 0) < (v.countersLeft ?? attacksPerTurn(s, v)) &&
        alive.countersLeft !== undefined
      );
      const o = { target, gap, reach, listed, ok: r.ok, hit, lost, counter, preview: preview?.counter ?? false };
      if (!r.ok) o.reason = r.reason;
      // 每条依次为目标、格距、几何与武器判定、列为可选、提交成功、实伤、自损、扣反击、预览反击。
      if (trace)
        row.trace.push([
          target,
          gap,
          Number(reach),
          Number(listed),
          Number(r.ok),
          hit,
          lost,
          Number(counter),
          Number(o.preview),
        ]);
      for (const tally of [row.counts, m]) {
        tally.attempted++;
        tally.listed += Number(listed);
        tally.allowed += Number(r.ok);
        tally.counters += Number(counter);
        tally.previewCounter += Number(o.preview);
      }
      if (listed !== r.ok || (!city && reach !== listed)) row.mismatch.push(o);
      if (preview && r.ok && counter !== preview.counter) row.counterDiff.push(o);
      if (city || samples.includes(target)) row.examples.push(o);
      if (r.ok && !fired) {
        row.shots.push([target, gap, hit, lost]);
        fired = true;
      }
    }
  }
  console.log(JSON.stringify(row));
}
