/**
 * node --experimental-strip-types scripts/probe-fleet-support.mjs [舰种 ID ...]
 * 双方走正式 AI。维修只改变主舰损伤，补给只改变海岸距离。每一行是一局，记录
 * 第一轮的采购、实际用到的额外航程、对岸炮击和前三轮交接时的净维修。
 */
import { strict as assert } from 'node:assert';
import { DEFAULT_BUDGET, aiStepCap } from '../src/core/ai-meta.ts';
import { EARTH, idxOn } from '../src/core/board.ts';
import { applyAction, cloneState, movePower, reachableTiles, refreshMemory } from '../src/core/rules.ts';
import { fieldScene } from './probe-field-orders.mjs';
import { paintCity } from './probe-unit-arena.mjs';
import { loadAi } from './probe-unit-tactics.mjs';

const hulls = ['nv_battleship', 'nv_battlecruiser', 'nv_heavy_cruiser', 'nv_light_cruiser',
  'nv_aviation_battleship', 'nv_large_cruiser'];

function fleetScene(level, type, repair, positive) {
  const variant = repair ? (positive ? 'repair-critical' : 'repair-scratch') : (positive ? 'speed-counter' : 'speed-close');
  const s = fieldScene(variant, level);
  const flagship = s.units.find(u => u.type === 'nv_battleship');
  const target = s.units.find(u => u.type === 'ct_howitzer');
  const d = s.unitTypes[type];
  flagship.type = type;
  flagship.hp = d.maxHp;
  if (repair) {
    flagship.hp = positive ? Math.floor(d.maxHp / 2) : d.maxHp - 1;
  } else {
    // 依照主舰的射程和航速重画海岸，使轻巡和战列舰都只差同样的一格。
    const shore = flagship.x + d.range + d.move + Number(positive);
    assert(shore < s.w && target.y === flagship.y);
    for (let y = 4; y <= 14; y++) for (let x = 4; x < s.w; x++) {
      s.tiles[idxOn(s, EARTH, x, y)] = { terrain: x < shore ? 'water' : 'plain', cityId: null };
    }
    target.x = shore;
    s.units.find(u => u.type === 'anc_watchtower').x = shore;
    for (const c of s.cities) paintCity(s, c);
  }
  refreshMemory(s);
  return { s, id: flagship.id, target: target?.id };
}

function withoutSupport(s, aid) {
  // 保留支援舰占位、阻挡和其他收入。仅在副本上关闭支援能力，重新结算同一步。
  const t = cloneState(s);
  t.unitTypes = { ...t.unitTypes, [aid]: { ...t.unitTypes[aid], abilities: [] } };
  return t;
}

function step(s, action) {
  const result = applyAction(s, action, s.current);
  assert.ok(result.ok, JSON.stringify(action) + ' ' + result.reason);
  return result.state;
}

function inspect(next, level, type, service, positive) {
  const repair = service === 'repair';
  const aid = repair ? 'nv_repair_ship' : 'nv_oiler';
  const scene = fleetScene(level, type, repair, positive);
  const ship = s => s.units.find(u => u.id === scene.id);
  let s = scene.s;
  assert.equal(s.current, 'A');
  const row = { level, service, type, name: s.unitTypes[type].name, positive,
    bought: false, extra: 0, healed: 0, hits: 0, first: '', turns: 0 };
  while (!s.winner && row.turns < 6) {
    const budget = { ...DEFAULT_BUDGET };
    const cap = aiStepCap(s);
    row.turns++;
    for (let i = 0; ; i++) {
      assert(i < cap, type + ' 行动次数触顶');
      const action = next(s, budget) ?? { type: 'END_TURN' };
      const after = step(s, action);
      if (action.type === 'RECRUIT') {
        budget.recruited++;
        if (row.turns === 1) {
          row.first ||= s.unitTypes[action.unitType].name;
          if (action.unitType === aid) row.bought = true;
        }
      }
      if (action.type === 'UPGRADE') budget.upgraded++;
      if (row.turns === 1 && action.unitId === scene.id && !repair) {
        if (action.type === 'ATTACK' && action.targetId === scene.target) row.hits++;
        if (action.type === 'MOVE' && row.bought) {
          const alt = withoutSupport(s, aid);
          if (!reachableTiles(alt, ship(alt)).has(idxOn(s, EARTH, action.x, action.y))) {
            row.extra += movePower(s, ship(s)) - movePower(alt, ship(alt));
          }
        }
      }
      if (repair && row.bought && action.type === 'END_TURN' && s.current === 'B' && ship(after)) {
        const alt = step(withoutSupport(s, aid), action);
        if (ship(alt)) row.healed += ship(after).hp - ship(alt).hp;
      }
      s = after;
      if (s.winner || action.type === 'END_TURN') break;
    }
  }
  return row;
}

const selected = process.argv.slice(2);
for (const type of selected) assert(hulls.includes(type), type);
for (const level of ['tactic', 'advanced']) {
  const next = await loadAi(level);
  for (const service of ['repair', 'speed']) for (const type of selected.length ? selected : hulls) {
    for (const positive of [true, false]) console.log(JSON.stringify(inspect(next, level, type, service, positive)));
  }
}
