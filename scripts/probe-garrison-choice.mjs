/**
 * 两个内核在同一个守城问题上如何选兵。参数是用于对照的旧版 src/core 目录。
 * 示例 node --experimental-strip-types scripts/probe-garrison-choice.mjs ../prior/src/core > pressure.json
 * 第一手由各自 AI 决定。可见时原地交换回合，再用真实规则打完新兵的普攻。
 * 敌人没有移动、还击以外的进攻或增援。只比较选兵是否合适，不比较整局输赢。
 */
import { strict as assert } from 'node:assert';
import { isDeepStrictEqual } from 'node:util';
import { createMatch } from '../src/core/setup.ts';
import { configOf, loadAi } from './probe-unit-tactics.mjs';
import { applyAction, canAttack, canStrike, cloneState, refreshMemory } from '../src/core/rules.ts';
import { playerView } from '../src/core/fog.ts';
import { DEFAULT_BUDGET } from '../src/core/ai-meta.ts';

const dir = process.argv[2];
assert(dir, '传入用于对照的旧版 src/core 路径');

function arena(era, level, seed, bank) {
  const s = createMatch(
    configOf({ profile: 'joint', size: 16, era, level, style: 'open', first: 'A', v2: false }),
    seed,
  );
  s.fog = true;
  s.config.aiVision = true;
  s.players.A.gold = bank;
  s.players.B.gold = 10;
  s.turn = 15;
  s.round = 8;
  s.units = [];
  s.cities = ['A', 'B'].map((owner, i) => ({
    ...s.cities.find((c) => c.owner === owner),
    x: i ? 13 : 3,
    y: i ? 12 : 6,
  }));
  for (let y = 0; y < s.h; y++)
    for (let x = 0; x < s.w; x++) {
      const c = s.cities.find((c) => x >= c.x && y >= c.y && x < c.x + c.size && y < c.y + c.size);
      s.tiles[y * s.w + x] = { terrain: c ? 'city' : 'plain', cityId: c?.id ?? null };
    }
  return s;
}
function place(s, owner, type, x, y) {
  const u = {
    id: 'u' + s.nextUnitSeq++,
    type,
    owner,
    x,
    y,
    hp: s.unitTypes[type].maxHp,
    kills: 0,
    moved: false,
    acted: false,
  };
  s.units.push(u);
  return u;
}
const tests = {
  2: ['knight', 'longbow', 'med_trebuchet', 'nv_dromon'],
  3: ['musketeer', 'mortar', 'hussar', 'nv_galleon'],
  4: ['armoredcar', 'ind_howitzer', 'af_biplane', 'nv_submarine'],
  5: ['tank', 'mod_heavytank', 'af_fighter', 'af_heavy_bomber', 'nv_battleship', 'nv_fleet_sub'],
  6: ['cnt_mbt', 'cnt_mlrs', 'af_jet', 'af_heli', 'nv_aegis', 'nv_attack_sub'],
};
const costs = { 2: [85, 135], 3: [130, 200], 4: [185, 285], 5: [320, 450], 6: [420, 750] };
const rows = [];
function measure(s, fn, foe, seen) {
  const a = fn(cloneState(s), { ...DEFAULT_BUDGET });
  if (!seen) {
    const hidden = cloneState(s);
    hidden.units = hidden.units.filter((q) => q.id !== foe.id);
    const b = fn(hidden, { ...DEFAULT_BUDGET });
    return { same: isDeepStrictEqual(a, b), order: a?.type ?? '-', buy: a?.unitType ?? '' };
  }
  if (!a) return { order: '-' };
  const r = applyAction(s, a);
  assert(r.ok, 'unexpected ' + JSON.stringify(a) + r.reason);
  if (a.type !== 'RECRUIT') return { order: a.type };
  const gun = r.state.units.find((u) => u.type === a.unitType && !s.units.some((v) => v.id === u.id));
  assert(gun && gun.acted);
  const o = {
    order: a.type,
    buy: a.unitType,
    paid: s.players.A.gold - r.state.players.A.gold,
    sight: canStrike(r.state, gun, foe),
    hit: 0,
    lost: 0,
    n: 0,
    finish: false,
  };
  let v = r.state;
  for (let i = 0; i < 2; i++) {
    if (v.winner) return { ...o, stop: true };
    const e = applyAction(v, { type: 'END_TURN' });
    assert(e.ok, e.reason);
    v = e.state;
  }
  const actor = () => v.units.find((u) => u.id === gun.id),
    target = () => v.units.find((u) => u.id === foe.id);
  if (v.winner || !target() || !actor()) return { ...o, stop: true };
  const before = target().hp,
    hp = actor().hp;
  while (!v.winner && target() && actor() && canAttack(actor())) {
    const attempt = applyAction(v, { type: 'ATTACK', unitId: gun.id, targetId: foe.id });
    if (!attempt.ok) break;
    v = attempt.state;
    o.n++;
    assert(o.n < 12);
  }
  o.hit = before - (target()?.hp ?? 0);
  o.lost = hp - (actor()?.hp ?? 0);
  o.finish = !target();
  return o;
}
for (const level of ['tactic', 'advanced']) {
  const fn1 = await loadAi(level, dir),
    fn2 = await loadAi(level);
  for (const [age, types] of Object.entries(tests))
    for (const type of types) {
      const era = Number(age);
      for (const gap of [2, 3, 4, 5])
        for (const gold of costs[age])
          for (const seed of [126601, 126719]) {
            const s = arena(era, level, seed, gold);
            assert.equal(s.unitTypes[type].era, era, type);
            if (s.unitTypes[type].domain === 'water') {
              for (let y = 6; y < 10; y++) for (let x = 5; x < 13; x++) s.tiles[y * s.w + x].terrain = 'water';
            }
            const scout = place(s, 'A', 'scout', 5, 5);
            scout.moved = scout.acted = true;
            const enemy = place(s, 'B', type, 4 + gap, 6);
            refreshMemory(s);
            const seen = playerView(s, s.current, false, true).state.units.some((u) => u.id === enemy.id);
            rows.push({
              level,
              era,
              type,
              seed,
              gap,
              gold,
              seen,
              old: measure(s, fn1, enemy, seen),
              now: measure(s, fn2, enemy, seen),
            });
          }
    }
}
console.log(JSON.stringify(rows));
