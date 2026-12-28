/**
 * 在可共存的两套兵种表上核对目标判定。逐个尝试同格、贴身和射程内外，
 * 强制提交实际攻击，不用能否点选来替代结算。默认只跑代表目标，加 --all 检查全部组合。
 * node --experimental-strip-types scripts/probe-unit-targets.mjs [--all] [--trace] [--works] [--aim | --spotter] [分片号 总片数]
 * 默认关闭迷雾，只传目标 ID，隔离射程与层级。--aim 附上点格坐标，包含目标格视野校验。
 * --spotter 同时开雾并在目标格上方一格放己方斥候，验证获得侦察后按坐标开火。
 * --overhead 独立检查同格。开雾，不放斥候，按实际兵种表筛选有武器的下方单位。
 * 每组执行飞入、下方点格攻击、空中先攻三个独立场景。--works 仍可切换城建优先。
 * 每个攻击者输出一行 JSON。按已有兵种布阵，不代表每种组合能在标准地图上招募。
 */
import { strict as assert } from 'node:assert';
import { hasFlag } from '../src/core/ability-registry.ts';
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

const overhead = process.argv.includes('--overhead');
const spotter = process.argv.includes('--spotter');
const aim = spotter || process.argv.includes('--aim');
const full = overhead || process.argv.includes('--all');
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
  s.fog = overhead || spotter;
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

// 初始单位均由手摆。独立阵营、回合充能等条件在普通战役中另算。
// 让对手飞入、我方朝上打、对手朝下打各用新局面，不能复用已经扣血或易主的棋子。
function checkOverhead(id) {
  const cases = [];
  for (const target of tests) {
    const source = boards.find((s) => s.unitTypes[id] && s.unitTypes[target]);
    if (!source) continue;
    const def = source.unitTypes[id],
      air = source.unitTypes[target];
    const ground = piece(def, 'A', 8),
      plane = piece(air, 'B', 8);
    if (unitLayer(source, plane) !== 'air' || !isArmed(source, ground)) continue;
    const s = { ...source, tiles: source.tiles.slice(), units: [ground, plane] };
    if (def.domain === 'water') paint(s, ground, water);
    const fire = (a, v) => ({ type: 'ATTACK', unitId: a.id, targetId: v.id, x: v.x, y: v.y });
    const direct = applyAction(s, fire(ground, plane));
    const defender = piece(def, 'B', ground.x),
      above = piece(air, 'A', plane.x);
    const reverse = { ...s, units: [above, defender] };
    const arrival = { ...s, units: [{ ...above, x: above.x - 1 }, defender] };
    const move = applyAction(arrival, { type: 'MOVE', unitId: above.id, x: above.x, y: above.y });
    const arrived = move.ok && one(move.state, above.id);
    const strike = isArmed(reverse, above) ? applyAction(reverse, fire(above, defender)) : null;
    const alive = strike?.ok && one(strike.state, defender.id);
    const budget = attacksPerTurn(reverse, defender);
    cases.push({
      target,
      range: effectiveRange(s, ground),
      budget,
      listed: attackableTargets(s, ground).includes(plane),
      direct: direct.ok,
      reason: direct.ok ? undefined : direct.reason,
      damage: direct.ok ? plane.hp - Math.max(0, one(direct.state, plane.id)?.hp ?? 0) : null,
      arrived: !!arrived && arrived.x === ground.x && arrived.y === ground.y,
      arrivalLoss: move.ok ? above.hp - (arrived?.hp ?? 0) : null,
      airAttack: strike?.ok ?? null,
      airReason: strike && !strike.ok ? strike.reason : undefined,
      noCounter: hasFlag(air, 'noCounter'),
      survives: strike?.ok ? !!alive : null,
      counter: alive ? alive.countersLeft !== undefined && alive.countersLeft < budget : null,
    });
  }
  if (cases.length) console.log(JSON.stringify({ id, cases }));
}

for (const [i, id] of tests.entries()) {
  if (i % count !== part) continue;
  const base = boards.find((s) => s.unitTypes[id]);
  assert(base, id);
  const a = base.unitTypes[id];
  const primary = piece(a, 'A', 4);
  const layer = unitLayer(base, primary);
  if (overhead) {
    if (layer !== 'air') checkOverhead(id);
    continue;
  }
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
      if (aim) Object.assign(action, { x: v.x, y: v.y });
      if (spotter) {
        const observer = piece(s.unitTypes.scout, 'A', v.x);
        s.units.push({ ...observer, id: 'observer', y: v.y - 1, acted: true, moved: true });
      }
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
