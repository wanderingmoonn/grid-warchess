/**
 * 英雄主动技、修士成长、轨道投送。预设足够的金币、邻接空位和修为档位，测作用而非达成概率。
 * node --experimental-strip-types scripts/probe-unit-training.mjs
 */
import { strict as assert } from 'node:assert';
import { pathToFileURL } from 'node:url';
import { resolve } from 'node:path';
import { arena, place, defs } from './probe-unit-arena.mjs';
import {
  abilityApi,
  activeSkillsOf,
  applyAction,
  canMove,
  canAttack,
  maxHpOf,
  movePower,
  computeDamage,
  unitInSightOf,
  attacksPerTurn,
} from '../src/core/rules.ts';
import { skillDeclOf } from '../src/core/skill-decl.ts';
import { setCultivationRank, getRank, getExp, MAX_RANK, baseLifespanOf } from '../src/core/cultivation/progression.ts';

const self = (s, u) => s.units.find((t) => t.id === u.id);
function scenario(d, profile) {
  const s = arena(d.era, profile);
  s.players = { ...s.players, A: { ...s.players.A, gold: 20000 } };
  s.round = 8;
  s.turn = 15;
  s.seatTurn = { A: 8, B: 7 };
  return s;
}
function cast(s, u, id, p = {}) {
  const r = applyAction(s, { type: 'HERO_SKILL', unitId: u.id, skillId: id, ...p });
  assert(r.ok, u.type + ' ' + id + ' ' + r.reason);
  return r.state;
}
const hp = (s, t) => self(s, t)?.hp ?? 0;
const power = (s, u, e) => {
  const a = self(s, u);
  if (!a) return null;
  return {
    hp: a.hp,
    move: movePower(s, a),
    out: computeDamage(s, a, e),
    incoming: computeDamage(s, e, a),
    sighted: unitInSightOf(s, e.owner, a),
    canStrike: canAttack(a),
    acts: attacksPerTurn(s, a),
    tags: Object.entries(a.status ?? {})
      .filter(([, n]) => n > 0)
      .map(([id]) => id),
  };
};

export function hero(d, target = 'tank', dist = 2) {
  const s = scenario(d, 'fantasy');
  s.fog = true;
  const u = place(s, d.id, 'A', 7, 9),
    e = place(s, target, 'B', 7 + dist, 9);
  const a = place(s, 'archer', 'A', 7, 7),
    b = place(s, 'militia', 'A', 5, 9);
  a.hp = 7;
  b.hp = 9;
  const id = d.skills[0].id;
  if (id === 'raise-dead') s.fallen = [{ owner: 'A', type: 'knight', revived: false, turn: s.round }];
  const point =
    id === 'dragon-egg'
      ? { targetX: 9, targetY: 8 }
      : id === 'throw-axe'
        ? { targetX: e.x, targetY: e.y, targetId: e.id }
        : {};
  const after = cast(s, u, id, point);
  const fresh = after.units.filter((t) => !self(s, t));
  // 投斧是下一击的射程与免费次数。施法成功不能视作已经命中。
  let axe;
  if (id === 'throw-axe') {
    let state = after;
    const hits = [];
    while (self(state, u) && canAttack(self(state, u)) && hp(state, e) > 0) {
      const result = applyAction(state, { type: 'ATTACK', unitId: u.id, targetId: e.id });
      if (!result.ok) break;
      hits.push(hp(state, e) - hp(result.state, e));
      state = result.state;
      assert(hits.length <= attacksPerTurn(s, u) + 1, '投斧不应无限追加');
    }
    assert(hits.length > 0, '投斧后应能实际攻击');
    axe = { hits, damage: e.hp - hp(state, e), remaining: !!self(state, u) && canAttack(self(state, u)) };
  }
  return {
    id: d.id,
    skill: id,
    target,
    dist,
    axe,
    cost: s.players.A.gold - after.players.A.gold,
    before: power(s, u, e),
    after: power(after, u, e),
    allyIn: [computeDamage(s, e, a), computeDamage(after, e, self(after, a))],
    healed: hp(after, a) + hp(after, b) - a.hp - b.hp,
    changed: after.tiles.filter((t, i) => s.tiles[i].terrain !== t.terrain).length,
    spawned: fresh.map((t) => [t.type, t.hp, canAttack(t)]),
    damage: e.hp - hp(after, e),
    events: after.log
      .slice(s.log.length)
      .map((z) => z.text)
      .slice(-5),
  };
}

export function growth(d, target = 'tank') {
  return {
    id: d.id,
    target,
    levels: [0, 2, 4, 6, MAX_RANK].map((rank) => {
      const s = scenario(d, 'dao');
      const u = place(s, d.id, 'A', 6, 9);
      if (rank) setCultivationRank(u, s, rank);
      u.hp = maxHpOf(s, u);
      const v = [7, 8, 9].map((x) => place(s, target, 'B', x, 9));
      const other = place(s, target, 'B', 6, 10),
        ally = place(s, target, 'A', 6, 8);
      const foes = [...v, other];
      const row = { rank: getRank(u), exp: getExp(u), life: baseLifespanOf(rank), ...power(s, u, v[0]) };
      const atk = applyAction(s, { type: 'ATTACK', unitId: u.id, targetId: v[0].id });
      if (atk.ok) row.normal = v[0].hp - hp(atk.state, v[0]);
      for (const skill of d.skills ?? []) {
        const after = cast(s, u, skill.id, skill.id === 'sword-sweep' ? { targetX: 10, targetY: 9 } : {});
        row.skill = {
          id: skill.id,
          victims: foes.filter((t) => hp(after, t) < t.hp).length,
          total: foes.reduce((n, t) => n + t.hp - hp(after, t), 0),
          friendly: ally.hp - hp(after, ally),
          exp: self(after, u) ? getExp(self(after, u)) - getExp(u) : 0,
          events: after.log
            .slice(s.log.length)
            .map((t) => t.text)
            .slice(-2),
        };
      }
      u.hp = 1;
      s.current = 'B';
      const fall = applyAction(s, { type: 'ATTACK', unitId: v[0].id, targetId: u.id });
      if (fall.ok) {
        const spirit = fall.state.units.find((t) => t.type === 'cultivator-spirit' && t.owner === 'A');
        row.survived = !!self(fall.state, u);
        row.spirit = spirit ? { hp: spirit.hp, rank: getRank(spirit), exp: getExp(spirit) } : null;
      }
      return row;
    }),
  };
}
function orbit(d) {
  let s = scenario(d, 'space');
  const silo = place(s, 'rocket_silo', 'A', 5, 6);
  place(s, 'militia', 'B', 18, 17);
  const creation = applyAction(s, { type: 'UNIT_ACTION', unitId: silo.id, actionId: 'silo:core:core-outpost' });
  assert(creation.ok, creation.reason);
  const coreGold = s.players.A.gold - creation.state.players.A.gold;
  s = creation.state;
  const board = s.starmap.stations[0].board;
  const crew = s.units.find((t) => t.board === board && t.type === 'astronaut');
  assert(crew);
  const u = { ...crew, type: d.id, hp: d.maxHp, moved: false, acted: false };
  s.units = s.units.map((t) => (t === crew ? u : t));
  const spots = (s, key) => {
    const actor = self(s, u);
    const k = activeSkillsOf(s, actor).find((t) => t.def.id === key);
    return skillDeclOf(key).targets({ state: s, board: actor.board, self: actor, skill: k.def }, abilityApi);
  };
  const dest = spots(s, 'orbital-drop');
  assert(dest.cells.length);
  s = cast(s, u, 'orbital-drop', { targetX: dest.cells[0].x, targetY: dest.cells[0].y, targetBoard: dest.board });
  const landed = self(s, u);
  const row = {
    id: d.id,
    coreGold,
    cells: dest.cells.length,
    board: landed.board,
    move: canMove(landed),
    attack: canAttack(landed),
  };
  if (d.skills.some((t) => t.id === 'return-to-orbit')) {
    const startReturn = applyAction(s, { type: 'HERO_SKILL', unitId: u.id, skillId: 'return-to-orbit' });
    row.immediate = startReturn.ok;
    if (!startReturn.ok) {
      for (let j = 0; j < 2; j++) {
        const next = applyAction(s, { type: 'END_TURN' });
        assert(next.ok, next.reason);
        s = next.state;
      }
      s = cast(s, u, 'return-to-orbit');
    } else s = startReturn.state;
    let turns = 0;
    for (; turns < 5; turns++) {
      const r = spots(s, 'return-to-orbit');
      if (
        r?.cells?.length &&
        r.board === board &&
        activeSkillsOf(s, self(s, u)).find((t) => t.def.id === 'return-to-orbit')?.ready
      ) {
        s = cast(s, u, 'return-to-orbit', { targetX: r.cells[0].x, targetY: r.cells[0].y, targetBoard: r.board });
        break;
      }
      for (let j = 0; j < 2; j++) {
        const next = applyAction(s, { type: 'END_TURN' });
        assert(next.ok, next.reason);
        s = next.state;
      }
    }
    assert.equal(self(s, u).board, board);
    row.returnTurns = turns;
  }
  return row;
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  const heroes = defs.filter((d) => d.hero && d.skills?.length).map((d) => hero(d));
  const axe = defs.find((d) => d.id === 'dwarf-king');
  const axes = ['militia', 'tank'].flatMap((t) => [1, 2, 3].map((n) => hero(axe, t, n)));
  const cultivation = defs
    .filter(
      (d) =>
        d.category === 'combat' && d.traits?.['cultivation:trueDamage'] !== undefined && !d.summonedOnly && !d.campOnly,
    )
    .map((d) => growth(d));
  const early = defs.filter((d) => cultivation.some((t) => t.id === d.id)).map((d) => growth(d, 'militia'));
  const space = defs.filter((d) => d.skills?.some((t) => t.id === 'orbital-drop')).map(orbit);
  console.log(JSON.stringify({ heroes, axes, cultivation, early, space }));
}
