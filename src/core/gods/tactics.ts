/** 神术和光环只读取指挥席已经看见的局面。所有候选仍走 AI 的试执行。 */
import { DIRS } from '../ability-hooks.ts';
import type { AiGoalCtx, AiGoalStep } from '../ai-goal.ts';
import { boardIdOf, xyOn } from '../board.ts';
import { isNaval } from '../naval.ts';
import {
  canSeeTileOn, distance, distToUnit, inBoundsOn, isActiveCity, sameTeam,
  tileAtOn, tilesOfUnit, unitInView,
} from '../query.ts';
import { skillDeclOf } from '../skill-decl.ts';
import type { Action, BoardUnit, GameState, Terrain, Unit } from '../types.ts';
import { gateUseSpent, raiseOptions } from './actions.ts';
import {
  BLESSED, CHIMERA_TURNS, CONFUSE, CONFUSION, PANTHEON, RAZE, RESHAPE, SEND, signOf, type PatronKey,
} from './data.ts';
import { CHIMERA_AGE, divine, functioning, ordinary, owns, radiusOf } from './faith.ts';

type Plan = NonNullable<AiGoalStep['plan']>;
type Limits = Parameters<Plan>[2];
type Pool = Parameters<Plan>[1];
type Add = (a: Action, score: number) => void;
type Cell = { x: number; y: number };
type Target = Cell & { score: number };
const neighbours = (p: Cell) => DIRS.map(([dx, dy]) => ({ x: p.x + dx, y: p.y + dy }));

/** 不能用全局亡者表猜敌情，只能使用本神见证、菜单仍允许兑现的记录。 */
function raise(s: GameState, god: Unit, recruit: boolean, limits: Limits, add: Add) {
  if (gateUseSpent(s, god) || limits.rebuilding || god.bornTurn === s.turn) return;
  for (const { actionId, soul } of raiseOptions(s, god)) {
    const ally = sameTeam(s, god.owner, soul.owner);
    if (recruit === ally) continue; // 归魂归原主，绝不替敌方复生。黄泉只招敌兵。
    const d = s.unitTypes[soul.type]!;
    if (!neighbours(god).some(p => limits.rules.abilityApi.canStandAt(s, boardIdOf(god), p.x, p.y, d.id))) continue;
    const value = Math.min(110, d.atk + d.range * 4 + d.maxHp / 6 + Math.min(20, soul.kills * 4));
    const bonus = (soul.owner === god.owner ? 16 : 0) + (soul.turn < (s.round ?? 1) ? 12 : 0);
    add({ type: 'UNIT_ACTION', unitId: god.id, actionId }, 174 + value + bonus);
  }
}

/** 每个对象在同一个十字内至多计一次，含多格城和跨格建筑。误伤友军直接否决。 */
function whispers(s: GameState, god: Unit, radius: number): Target[] {
  const b = boardIdOf(god);
  const scores = new Map<string, Target>();
  const mark = (u: BoardUnit, value: number) => {
    const counted = new Set<string>();
    for (const tile of tilesOfUnit(s, u)) {
      for (const p of [tile, ...neighbours(tile)]) {
        const id = p.x + ',' + p.y;
        if (counted.has(id) || distance(p, god) > radius) continue;
        counted.add(id);
        const old = scores.get(id)?.score ?? 0;
        scores.set(id, { ...p, score: old + (sameTeam(s, god.owner, u.owner) ? -Infinity : value) });
      }
    }
  };
  for (const u of s.units) {
    if (boardIdOf(u) !== b || u.hp <= 0 || distToUnit(s, god, u) > radius + 1 ||
        (!sameTeam(s, god.owner, u.owner) && !unitInView(s, god.owner, u)) || divine(s, u) || owns(s, u, SEND)) continue;
    const d = s.unitTypes[u.type]!;
    if ((u.status?.[CONFUSION] ?? 0) > 0 && !sameTeam(s, god.owner, u.owner)) continue;
    const threat = d.atk > 0 ? 100 + Math.min(80, d.atk) : d.produce ? 105 : d.category === 'building' ? 0 : 35;
    mark(u, threat);
  }
  for (const city of s.cities) {
    if (boardIdOf(city) === b && isActiveCity(city) && distToUnit(s, god, city) <= radius + 1) mark(city, 145);
  }
  return [...scores.values()].filter(p => p.score > 0).map(p => ({ ...p, score: 172 + Math.min(300, p.score) }));
}

function harvest(s: GameState, god: Unit, radius: number): Target[] {
  const out: Target[] = [];
  for (const u of s.units) {
    const d = s.unitTypes[u.type]!;
    if (d.category !== 'building' || boardIdOf(god) !== boardIdOf(u) || sameTeam(s, god.owner, u.owner) ||
        !unitInView(s, god.owner, u) || u.hp <= 0 || owns(s, u, SEND) || d.cost > s.players[god.owner].gold ||
        distToUnit(s, god, u) > radius) continue;
    // 普攻就能拆掉的残楼先交给武器，避免重复花钱。
    const weapon = s.unitTypes[god.type]!;
    if (distToUnit(s, god, u) <= weapon.range && !god.acted && u.hp <= (weapon.atk - d.armor) / 2) continue;
    const score = 174 + (d.produce ? 54 : 0) + Math.min(d.atk, 60) + u.hp / d.maxHp * 30;
    for (const p of tilesOfUnit(s, u)) out.push({ ...p, score });
  }
  return out;
}

/** 后土只比较局部有用的格子。破障、隘口截击、给前排铺掩体三者共用一次施法。 */
function landscape(s: GameState, god: Unit, radius: number, limits: Limits) {
  const b = boardIdOf(god), me = god.owner;
  const sites = new Map<string, Target[]>();
  const local = s.units.filter(u => u.hp > 0 && boardIdOf(u) === b && distance(god, u) <= radius + 2 &&
    unitInView(s, me, u));
  const land = local.filter(u => {
    const d = s.unitTypes[u.type]!;
    return ordinary(s, u) && d.category === 'combat' && d.atk > 0 && !isNaval(d) && !limits.rules.isAirborne(s, u);
  });
  const allies = land.filter(u => sameTeam(s, me, u.owner));
  const foes = land.filter(u => !sameTeam(s, me, u.owner));
  const cities = s.cities.filter(city => boardIdOf(city) === b && isActiveCity(city));
  const home = cities.filter(city => sameTeam(s, me, city.owner));
  const objectives = [...foes, ...cities.filter(city => !sameTeam(s, me, city.owner))];
  const tile = (p: Cell) => tileAtOn(s, b, p.x, p.y);
  const visible = (p: Cell) => inBoundsOn(s, b, p.x, p.y) && canSeeTileOn(s, me, b, p.x, p.y);
  const nominate = (p: Cell, to: Terrain, score: number) => {
    const id = RESHAPE + '-' + to;
    if (limits.rules.terrainChangeVeto(s, b, p.x, p.y, to, id)) return;
    const list = sites.get(id) ?? [];
    list.push({ ...p, score });
    sites.set(id, list);
  };
  for (const ally of allies) {
    if (!functioning(ally)) continue;
    const d = s.unitTypes[ally.type]!;
    for (const p of neighbours(ally)) {
      if (distance(god, p) > radius || !visible(p)) continue;
      const t = tile(p);
      if (!t || t.bridge || t.cityId) continue;
      const approaching = objectives.some(o => distToUnit(s, p, o) < distToUnit(s, ally, o));
      if (!approaching) continue;
      if (!limits.rules.terrainWalkableOn(d, t)) {
        if (local.some(v => isNaval(s.unitTypes[v.type]!) && distance(v, p) <= 1)) continue;
        if (foes.some(e => distance(e, p) <= 1) && home.some(h => distToUnit(s, p, h) <= 2)) continue;
        nominate(p, 'plain', 232 + neighbours(p).filter(n => tile(n)?.terrain === t.terrain).length * 12);
      } else if (t.terrain === 'plain' && foes.some(e => distance(e, p) >= 3 && distance(e, p) <= 5 &&
          distance(e, p) < distance(e, ally)) && !foes.some(e => distance(e, p) < 3) &&
          !neighbours(ally).some(n => tile(n)?.terrain === 'forest')) {
        nominate(p, 'forest', 168);
      }
    }
  }
  for (const e of foes) {
    const d = s.unitTypes[e.type]!;
    for (const p of neighbours(e)) {
      if (distance(god, p) > radius || !visible(p) || tile(p)?.terrain !== 'plain') continue;
      if (!home.some(h => distToUnit(s, p, h) >= 2 && distToUnit(s, p, h) <= 4 &&
          distToUnit(s, p, h) < distToUnit(s, e, h))) continue;
      if (allies.some(a => distance(a, p) <= 1) || limits.rules.terrainWalkableOn(d, { ...tile(p)!, terrain: 'water' })) continue;
      const sides = neighbours(p).filter(n => visible(n) && tile(n) && !limits.rules.terrainWalkableOn(d, tile(n)!)).length;
      if (sides >= 2) nominate(p, 'water', 270);
    }
  }
  return sites;
}

/** 只在覆盖收益实际变好时调动光环，优先沿用原有走位。不为移动而换格。 */
function support(c: AiGoalCtx, god: Unit, key: PatronKey, pool: Pool, limits: Limits, add: Add) {
  const { state: s, me } = c;
  const r = radiusOf(key);
  if (!r || !limits.rules.canMove(god) || god.bornTurn === s.turn) return;
  const b = boardIdOf(god);
  const reach = r + limits.rules.movePower(s, god);
  const weights: Array<{ target: BoardUnit; value: number }> = [];
  if (key === 'chimera') {
    if (Number(god.custom?.[CHIMERA_AGE] ?? 0) >= CHIMERA_TURNS) return;
    for (const city of s.cities) {
      if (city.owner === me && boardIdOf(city) === b && isActiveCity(city)) weights.push({ target: city, value: 4 });
    }
  }
  for (const u of s.units) {
    if (boardIdOf(u) !== b || !functioning(u) || u === god || distToUnit(s, god, u) > reach || !unitInView(s, me, u)) continue;
    const ally = sameTeam(s, me, u.owner);
    const d = s.unitTypes[u.type]!;
    if (key === 'chimera' && u.owner === me && d.produce) weights.push({ target: u, value: 1 });
    if (!ordinary(s, u) || d.category !== 'combat') continue;
    let value = 0;
    if (key === 'vishnu') value = (ally ? -1 : 1) * Math.min(6, Math.ceil(d.atk / 20));
    else if (ally && key === 'medicine' && limits.rules.abilityApi.canBeHealed(s, u)) {
      value = Math.min(5, Math.ceil((limits.rules.abilityApi.maxHpOf(s, u) - u.hp) / 12));
    } else if (ally && key === 'nephthys' && !u.custom?.[BLESSED]) value = u.hp < d.maxHp / 2 ? 4 : 1;
    else if (ally && (key === 'uriel' || key === 'nuada') && d.atk > 0) value = u.acted ? 1 : 2;
    else if (key === 'zonbi' && ally && u.hp < d.maxHp / 2) value = 2;
    else if (key === 'yomi' && !ally && u.hp < d.maxHp / 2) value = 2;
    if (value) weights.push({ target: u, value });
  }
  if (!weights.length) return;
  const cover = (p: Cell) => weights.reduce((v, w) => v + (distToUnit(s, p, w.target) <= r ? w.value : 0), 0);
  const current = cover(god);
  for (const item of pool) {
    const a = item.action;
    if (a.type !== 'MOVE' || a.unitId !== god.id) continue;
    const loss = current - cover(a);
    if (loss > 0) item.score -= Math.min(130, loss * 34);
  }
  // 普通部队走位和技能竞价时只加一个最佳格，覆盖数相同选最近的安全格。
  if (weights.every(w => (distToUnit(s, god, w.target) <= r) === (w.value > 0))) return;
  let move: Target | undefined;
  for (const i of limits.rules.reachableTiles(s, god).keys()) {
    const p = xyOn(s, b, i);
    const gain = cover(p) - current;
    if (gain <= 0) continue;
    const score = 86 + Math.min(90, gain * 21) - distance(p, god) * 2 - (c.inDanger(p.x, p.y) ? 45 : 0);
    if (!move || score > move.score) move = { ...p, score };
  }
  if (move) add({ type: 'MOVE', unitId: god.id, x: move.x, y: move.y }, move.score);
}

export function usePatron(c: AiGoalCtx, god: Unit, pool: Pool, limits: Limits, add: Add) {
  const { state: s, me } = c;
  const key = PANTHEON.find(p => owns(s, god, signOf(p.key)))?.key;
  if (!key) return;
  if (key === 'odin' && limits.mayAttack) {
    for (const item of pool) {
      const a = item.action;
      if (a.type !== 'ATTACK' || a.unitId !== god.id) continue;
      const enemy = s.units.find(u => u.id === a.targetId);
      if (!enemy || sameTeam(s, me, enemy.owner) || !unitInView(s, me, enemy) || owns(s, enemy, SEND)) continue;
      const hit = limits.rules.previewAttack(s, god, enemy);
      if (hit.counter || !hit.toDefender) continue;
      if (hit.toDefender >= enemy.hp || hit.toSplash > 0) {
        item.safeVolley = true;
        item.score += 50 + Math.min(80, hit.toSplash);
      }
    }
    return;
  }
  if (key === 'zonbi' || key === 'yomi') raise(s, god, key === 'yomi', limits, add);
  support(c, god, key, pool, limits, add);
  if (!limits.mayAttack || god.skillTurn === s.turn || god.bornTurn === s.turn ||
      (key !== 'cthulhu' && key !== 'proserpina' && key !== 'houtu')) return;
  const board = boardIdOf(god);
  let sites: ReturnType<typeof landscape> | undefined;
  for (const { def, ready } of limits.rules.activeSkillsOf(s, god)) {
    if (!ready) continue;
    const radius = def.radius ?? 0;
    let targets: Target[];
    if (def.id === CONFUSE) targets = whispers(s, god, radius);
    else if (def.id === RAZE && !limits.rebuilding) targets = harvest(s, god, radius);
    else if (def.id.startsWith(RESHAPE + '-')) {
      sites ??= landscape(s, god, radius, limits);
      targets = sites.get(def.id) ?? [];
    } else continue;
    if (!targets.length) continue;
    // 和玩家点选用同一份目标表，包括视野、桥梁、空位、特殊地貌与不可拆目标。
    const legal = skillDeclOf(def.id)?.targets?.({ state: s, board, self: god, skill: def }, limits.rules.abilityApi);
    if (!legal) continue;
    const cells = Array.isArray(legal) ? legal : legal.cells;
    const best = targets.sort((a, b) => b.score - a.score).find(p =>
      cells.some(t => p.x === t.x && p.y === t.y) && canSeeTileOn(s, me, board, p.x, p.y));
    if (best) add({ type: 'HERO_SKILL', unitId: god.id, skillId: def.id, targetX: best.x, targetY: best.y }, best.score);
  }
}

/** 同样负担得起时，按战场形势选神。只计可见敌兵。 */
export function patronBonuses(c: AiGoalCtx, fighters: Unit[]): Partial<Record<PatronKey, number>> {
  const { state: s, me } = c;
  const enemy = s.units.filter(u => !sameTeam(s, me, u.owner) && functioning(u) && unitInView(s, me, u) && !divine(s, u));
  const soldiers = enemy.filter(u => s.unitTypes[u.type]?.category === 'combat');
  const wounded = fighters.filter(u => u.hp < s.unitTypes[u.type]!.maxHp / 2).length;
  const enemyHurt = soldiers.filter(u => u.hp < s.unitTypes[u.type]!.maxHp / 2).length;
  const forts = enemy.filter(u => s.unitTypes[u.type]?.category === 'building' && !owns(s, u, SEND)).length;
  // 两队敌军能被同一个十字覆盖，不在大图上做全军两两比较。
  const seen = new Set<string>();
  const cluster = soldiers.some(u => [u, ...neighbours(u)].some(p => {
    const id = boardIdOf(u) + ':' + p.x + ',' + p.y;
    if (seen.has(id)) return true;
    seen.add(id);
    return false;
  }));
  const blocked = fighters.some(u => !isNaval(s.unitTypes[u.type]!) && neighbours(u).filter(p => {
    const t = tileAtOn(s, boardIdOf(u), p.x, p.y);
    return t && !t.bridge && ['mountain', 'water', 'deep', 'shallow'].includes(t.terrain);
  }).length >= 2);
  return {
    medicine: Math.min(5, wounded) * 65, uriel: Math.min(6, fighters.length) * 9,
    cthulhu: cluster ? 155 : 0, houtu: blocked ? 145 : 0,
    proserpina: Math.min(3, forts) * 64, yomi: Math.min(4, enemyHurt) * 43,
    zonbi: Math.min(4, wounded) * 40, nuada: Math.min(6, fighters.length) * 11,
    nephthys: wounded > 0 && c.urgent ? 160 : 0,
    vishnu: soldiers.length > fighters.length * 2 && soldiers.length > 3 ? 200 : 0,
  };
}
