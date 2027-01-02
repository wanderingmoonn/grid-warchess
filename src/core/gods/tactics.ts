/** 神术和光环只读取指挥席已经看见的局面。所有候选仍走 AI 的试执行。 */
import { DIRS, type AbilityApi } from '../ability-hooks.ts';
import type { AiGoalCtx, AiGoalStep } from '../ai-goal.ts';
import { aiActionKey } from '../ai-meta.ts';
import { boardIdOf, xyOn } from '../board.ts';
import { isNaval } from '../naval.ts';
import {
  canSeeTileOn, distance, distToUnit, inBoundsOn, isActiveCity, sameTeam,
  tileAtOn, tilesOfUnit, unitInView,
} from '../query.ts';
import { skillDeclOf } from '../skill-decl.ts';
import type { Action, BoardUnit, GameState, Terrain, Tile, Unit, UnitTypeDef } from '../types.ts';
import { gateUseSpent, raiseOptions } from './actions.ts';
import {
  ASCEND, BLESSED, CONFUSE, CONFUSION, ODIN_TRUE_PERCENT, PANTHEON,
  PRAYER_RADIUS, RAZE, RESHAPE, SEND, SUMMON, TEMPLE, TREASURY,
  signOf, type PatronKey,
} from './data.ts';
import { divine, functioning, isProductionUnit, ordinary, owns, radiusOf } from './faith.ts';

type Plan = NonNullable<AiGoalStep['plan']>;
type Limits = Parameters<Plan>[2];
type Pool = Parameters<Plan>[1];
type Add = (a: Action, score: number) => void;
type Cell = { x: number; y: number };
export type GateSkillTarget = Cell & { score: number };
const neighbours = (p: Cell) => DIRS.map(([dx, dy]) => ({ x: p.x + dx, y: p.y + dy }));

export interface LandscapeRules {
  isAirborne(s: GameState, u: Unit): boolean;
  terrainChangeVeto(s: GameState, board: string, x: number, y: number, to: Terrain, source: string): unknown;
  terrainWalkableOn(def: UnitTypeDef, tile: Tile): boolean;
}

/** 计算单支战斗单位作为深渊低语目标的威胁分。 */
function whisperUnitThreat(d: UnitTypeDef): number {
  if (d.atk > 0) return 105 + Math.min(115, Math.round(d.atk * 1.2 + d.cost / 5));
  if (d.produce) return 135;
  if (d.category === 'building') return 0;
  return 40;
}

/**
 * 克苏鲁「深渊低语」十字落点评估（v1 / v3 / v4 / skill-decl 共用）：
 * - 每个对象在同一个十字内至多计一次（含多格城与跨格建筑）；
 * - 友军若本回合已移动且已行动（非产兵点），混乱在本方回合末即解除，误伤代价极低（-6）；
 *   仍可行动的友军按战力 1.2× 扣分，避免轻易冻住己方主力；敌方高威胁集群与产兵城高分优先。
 */
export function pickWhispers(
  s: GameState,
  god: Unit,
  radius: number,
  origin: Cell = god,
  canMoveFn?: (u: Unit) => boolean,
): GateSkillTarget[] {
  const b = boardIdOf(god);
  const scores = new Map<string, GateSkillTarget>();
  const myGold = s.players[god.owner]?.gold ?? 0;
  const mark = (u: BoardUnit, delta: number) => {
    const counted = new Set<string>();
    for (const tile of tilesOfUnit(s, u)) {
      for (const p of [tile, ...neighbours(tile)]) {
        if (!inBoundsOn(s, b, p.x, p.y)) continue;
        const id = p.x + ',' + p.y;
        if (counted.has(id) || distance(p, origin) > radius) continue;
        counted.add(id);
        const old = scores.get(id)?.score ?? 0;
        scores.set(id, { ...p, score: old + delta });
      }
    }
  };
  for (const u of s.units) {
    if (boardIdOf(u) !== b || u.hp <= 0 || distToUnit(s, origin, u) > radius + 1 ||
        (!sameTeam(s, god.owner, u.owner) && !unitInView(s, god.owner, u)) || divine(s, u) || owns(s, u, SEND)) continue;
    const d = s.unitTypes[u.type]!;
    const ally = sameTeam(s, god.owner, u.owner);
    if ((u.status?.[CONFUSION] ?? 0) > 0 && !ally) continue;
    const threat = whisperUnitThreat(d);
    if (!threat) continue;
    if (ally) {
      const movable = canMoveFn ? canMoveFn(u) : (!u.moved && d.move > 0);
      const spent = (u.acted || d.atk <= 0) && !movable && !d.produce;
      mark(u, spent ? -6 : -Math.round(threat * 1.2));
    } else {
      mark(u, threat);
    }
  }
  for (const city of s.cities) {
    if (boardIdOf(city) !== b || !isActiveCity(city) || distToUnit(s, origin, city) > radius + 1) continue;
    if (sameTeam(s, god.owner, city.owner)) {
      mark(city, myGold >= 35 ? -185 : -25);
    } else {
      mark(city, 155);
    }
  }
  return [...scores.values()]
    .filter(p => p.score >= 85)
    .map(p => ({ ...p, score: 210 + Math.min(340, p.score) }));
}

/** 普罗塞庇娜「冥府收割」目标评估（优先高价值神坛/产兵营/炮台/经济矿场）。 */
export function pickHarvest(
  s: GameState,
  god: Unit,
  radius: number,
  origin: Cell = god,
): GateSkillTarget[] {
  const out: GateSkillTarget[] = [];
  const gold = s.players[god.owner]?.gold ?? 0;
  const weapon = s.unitTypes[god.type]!;
  for (const u of s.units) {
    const d = s.unitTypes[u.type]!;
    if (d.category !== 'building' || boardIdOf(god) !== boardIdOf(u) || sameTeam(s, god.owner, u.owner) ||
        !unitInView(s, god.owner, u) || u.hp <= 0 || owns(s, u, SEND) || d.cost > gold ||
        distToUnit(s, origin, u) > radius) continue;
    // 本身一发普攻就能白拆的残楼先交给普攻，省下金币。
    const oneShot = Math.max(1, weapon.atk - d.armor);
    if (origin === god && distToUnit(s, god, u) <= weapon.range && !god.acted && u.hp <= oneShot * 0.75) continue;
    let bonus = 0;
    if (owns(s, u, SUMMON) || owns(s, u, ASCEND)) bonus += 95;
    else if (owns(s, u, TEMPLE) || owns(s, u, TREASURY)) bonus += 75;
    else if (d.produce) bonus += 65;
    if (d.atk > 0) bonus += Math.min(75, Math.round(d.atk * 1.2));
    if (d.cost >= 70) bonus += Math.min(45, Math.round(d.cost / 4));
    const score = 205 + bonus + Math.round((u.hp / Math.max(1, d.maxHp)) * 35);
    for (const p of tilesOfUnit(s, u)) {
      if (distance(p, origin) <= radius) out.push({ ...p, score });
    }
  }
  return out;
}

/** 后土「山川」局部改造评估：破障（平地）、前线掩体（植林）、截断敌陆军推进（引水）。 */
export function pickLandscape(
  s: GameState,
  god: Unit,
  radius: number,
  rules: LandscapeRules,
  origin: Cell = god,
): Map<string, GateSkillTarget[]> {
  const b = boardIdOf(god), me = god.owner;
  const sites = new Map<string, GateSkillTarget[]>();
  const local = s.units.filter(u => u.hp > 0 && boardIdOf(u) === b && distance(origin, u) <= radius + 2 &&
    unitInView(s, me, u));
  const land = local.filter(u => {
    const d = s.unitTypes[u.type]!;
    return ordinary(s, u) && d.category === 'combat' && d.atk > 0 && !isNaval(d) && !rules.isAirborne(s, u);
  });
  const allies = land.filter(u => sameTeam(s, me, u.owner));
  const foes = land.filter(u => !sameTeam(s, me, u.owner));
  const cities = s.cities.filter(city => boardIdOf(city) === b && isActiveCity(city));
  const home = cities.filter(city => sameTeam(s, me, city.owner));
  const objectives = [...foes, ...cities.filter(city => !sameTeam(s, me, city.owner))];
  const tile = (p: Cell) => tileAtOn(s, b, p.x, p.y);
  const visible = (p: Cell) => inBoundsOn(s, b, p.x, p.y) && (!s.fog || canSeeTileOn(s, me, b, p.x, p.y));
  const nominate = (p: Cell, to: Terrain, score: number) => {
    const id = RESHAPE + '-' + to;
    if (rules.terrainChangeVeto(s, b, p.x, p.y, to, id)) return;
    const list = sites.get(id) ?? [];
    list.push({ ...p, score });
    sites.set(id, list);
  };
  for (const ally of allies) {
    if (!functioning(ally)) continue;
    const d = s.unitTypes[ally.type]!;
    for (const p of neighbours(ally)) {
      if (distance(origin, p) > radius || !visible(p)) continue;
      const t = tile(p);
      if (!t || t.bridge || t.cityId) continue;
      const approaching = objectives.some(o => distToUnit(s, p, o) < distToUnit(s, ally, o));
      if (!approaching) continue;
      if (!rules.terrainWalkableOn(d, t)) {
        if (local.some(v => isNaval(s.unitTypes[v.type]!) && distance(v, p) <= 1)) continue;
        if (foes.some(e => distance(e, p) <= 1) && home.some(h => distToUnit(s, p, h) <= 2)) continue;
        nominate(p, 'plain', 238 + neighbours(p).filter(n => tile(n)?.terrain === t.terrain).length * 14);
      } else if ((t.terrain === 'plain' || t.terrain === 'hill') &&
          foes.some(e => distance(e, p) >= 2 && distance(e, p) <= 6 && distance(e, p) < distance(e, ally)) &&
          !neighbours(ally).some(n => tile(n)?.terrain === 'forest')) {
        nominate(p, 'forest', 184 + (d.range >= 2 ? 18 : 0));
      }
    }
  }
  for (const e of foes) {
    const d = s.unitTypes[e.type]!;
    for (const p of neighbours(e)) {
      if (distance(origin, p) > radius || !visible(p)) continue;
      const t = tile(p);
      if (!t || t.bridge || t.cityId || !['plain', 'hill', 'forest'].includes(t.terrain)) continue;
      const threatensHome = home.some(h => distToUnit(s, p, h) >= 2 && distToUnit(s, p, h) <= 5 &&
        distToUnit(s, p, h) < distToUnit(s, e, h));
      const threatensRanged = allies.some(a => s.unitTypes[a.type]!.range >= 2 &&
        distance(p, a) >= 2 && distance(p, a) <= 4 && distance(p, a) < distance(e, a));
      if (!threatensHome && !threatensRanged) continue;
      if (allies.some(a => distance(a, p) <= 1) || rules.terrainWalkableOn(d, { ...t, terrain: 'water' })) continue;
      const sides = neighbours(p).filter(n => visible(n) && tile(n) && !rules.terrainWalkableOn(d, tile(n)!)).length;
      if (sides >= 2) nominate(p, 'water', 282);
      else if (sides >= 1 && (threatensHome || d.atk >= 25)) nominate(p, 'water', 218);
    }
  }
  return sites;
}

/** 供 skill-decl.ts 直接挂接的通用神术 AI 提示（兼容初级/中级/高级/指挥官模式）。 */
export function gateSkillAiHint(
  s: GameState,
  unit: Unit,
  skillId: string,
  radius: number,
  api: AbilityApi,
): { score: number; x: number; y: number } | null {
  if (unit.bornTurn === s.turn || unit.skillTurn === s.turn) return null;
  const board = boardIdOf(unit);
  let targets: GateSkillTarget[] = [];
  if (skillId === CONFUSE) {
    targets = pickWhispers(s, unit, radius);
  } else if (skillId === RAZE) {
    targets = pickHarvest(s, unit, radius);
  } else if (skillId.startsWith(RESHAPE + '-')) {
    const simpleRules: LandscapeRules = {
      isAirborne: (st, u) => api.isAirborne(st, u),
      terrainChangeVeto: () => false,
      terrainWalkableOn: (def, tile) =>
        tile.bridge ? true : isNaval(def)
          ? ['water', 'shallow', 'deep'].includes(tile.terrain)
          : !['mountain', 'water', 'shallow', 'deep', 'void', 'volcano'].includes(tile.terrain),
    };
    targets = pickLandscape(s, unit, radius, simpleRules).get(skillId) ?? [];
  }
  if (!targets.length) return null;
  const legal = skillDeclOf(skillId)?.targets?.({ state: s, board, self: unit, skill: { id: skillId, effect: skillId, name: '', summary: '', radius } }, api);
  if (!legal) return null;
  const cells = Array.isArray(legal) ? legal : legal.cells;
  const best = targets.sort((a, b) => b.score - a.score).find(p =>
    cells.some(t => p.x === t.x && p.y === t.y) && (!s.fog || canSeeTileOn(s, unit.owner, board, p.x, p.y)));
  return best ? { score: best.score, x: best.x, y: best.y } : null;
}

/** 不能用全局亡者表猜敌情，只能使用本神见证、菜单仍允许兑现的记录。 */
function raise(c: AiGoalCtx, god: Unit, recruit: boolean, limits: Limits, add: Add): boolean {
  const s = c.state;
  if (gateUseSpent(s, god) || limits.rebuilding || god.bornTurn === s.turn) return false;
  const opts = raiseOptions(s, god).filter(({ soul }) => recruit !== sameTeam(s, god.owner, soul.owner));
  if (!opts.length) return false;
  const b = boardIdOf(god);
  let queued = false;
  let blockedStrong = false;
  for (const { actionId, soul } of opts) {
    const d = s.unitTypes[soul.type]!;
    const value = Math.min(130, d.atk + d.range * 5 + d.maxHp / 5 + Math.min(24, soul.kills * 5));
    const bonus = (soul.owner === god.owner ? 18 : 26) + (soul.turn < (s.round ?? 1) ? 14 : 0);
    if (!neighbours(god).some(p => limits.rules.abilityApi.canStandAt(s, b, p.x, p.y, d.id))) {
      if (value >= 55) blockedStrong = true;
      continue;
    }
    add({ type: 'UNIT_ACTION', unitId: god.id, actionId }, 225 + value + bonus);
    queued = true;
  }
  // 有高价值可复活魂名但四邻皆满：先挪一步到空旷安全格，下步立刻兑现！
  if (!queued && blockedStrong && limits.rules.canMove(god)) {
    const sample = s.unitTypes[opts[0]!.soul.type]!;
    let move: GateSkillTarget | undefined;
    for (const i of limits.rules.reachableTiles(s, god).keys()) {
      const p = xyOn(s, b, i);
      const open = neighbours(p).filter(n => inBoundsOn(s, b, n.x, n.y) &&
        limits.rules.abilityApi.canStandAt(s, b, n.x, n.y, sample.id)).length;
      if (!open) continue;
      const score = 205 + open * 8 - distance(p, god) * 3 - (c.inDanger(p.x, p.y) ? 60 : 0);
      if (!move || score > move.score) move = { ...p, score };
    }
    if (move) add({ type: 'MOVE', unitId: god.id, x: move.x, y: move.y }, move.score);
  }
  return queued;
}

/** 祈祷牧师安全伴随走位：跟随受伤或前排友军（3 格内）且避开危险格与产兵口。 */
export function supportPrayer(c: AiGoalCtx, priest: Unit, limits: Limits, add: Add): void {
  const { state: s, me } = c;
  if (!limits.rules.canMove(priest) || priest.bornTurn === s.turn) return;
  const b = boardIdOf(priest);
  const r = PRAYER_RADIUS;
  const reach = r + limits.rules.movePower(s, priest);
  const weights: Array<{ target: Unit; value: number }> = [];
  for (const u of s.units) {
    if (boardIdOf(u) !== b || u === priest || !sameTeam(s, me, u.owner) || !functioning(u) ||
        !ordinary(s, u) || distToUnit(s, priest, u) > reach) continue;
    const d = s.unitTypes[u.type]!;
    if (d.category !== 'combat') continue;
    const missing = limits.rules.abilityApi.maxHpOf(s, u) - u.hp;
    const val = missing > 0 && limits.rules.abilityApi.canBeHealed(s, u)
      ? Math.min(5, Math.ceil(missing / 10))
      : d.atk > 0 ? 1 : 0;
    if (val > 0) weights.push({ target: u, value: val });
  }
  if (!weights.length && !c.inDanger(priest.x, priest.y)) return;
  const cover = (p: Cell) => weights.reduce((v, w) => v + (distToUnit(s, p, w.target) <= r ? w.value : 0), 0);
  const curDanger = c.inDanger(priest.x, priest.y);
  const curCover = cover(priest);
  let move: GateSkillTarget | undefined;
  for (const i of limits.rules.reachableTiles(s, priest).keys()) {
    const p = xyOn(s, b, i);
    const danger = c.inDanger(p.x, p.y);
    const gain = cover(p) - curCover;
    if (!curDanger && (gain <= 0 || danger)) continue;
    if (curDanger && danger && gain <= 0) continue;
    const score = (curDanger && !danger ? 140 : 72) + gain * 18 - distance(p, priest) * 2 - (danger ? 75 : 0);
    if (!move || score > move.score) move = { ...p, score };
  }
  if (move) add({ type: 'MOVE', unitId: priest.id, x: move.x, y: move.y }, move.score);
}

/** 特斯卡特利波卡（烟镜，0 攻无光环）与满血时的药师佛：安全后方/护航站位，让开请神台并远离集火。 */
function retreatOrEscort(c: AiGoalCtx, god: Unit, key: PatronKey, pool: Pool, limits: Limits, add: Add): void {
  const { state: s, me } = c;
  if (!limits.rules.canMove(god) || god.bornTurn === s.turn) return;
  const b = boardIdOf(god);
  const dangerNow = c.inDanger(god.x, god.y);
  const foes = s.units.filter(u => boardIdOf(u) === b && u.hp > 0 && !sameTeam(s, me, u.owner) &&
    unitInView(s, me, u) && (s.unitTypes[u.type]?.atk ?? 0) > 0);
  const nearestFoe = (p: Cell) => foes.length ? Math.min(...foes.map(f => distance(p, f))) : 99;
  const onSpawnPad = s.units.some(u => u !== god && u.owner === me && boardIdOf(u) === b &&
    (owns(s, u, SUMMON) || owns(s, u, TEMPLE)) && distToUnit(s, god, u) === 0);
  // 禁止通用 AI 把 0 攻神明送往敌阵
  for (const item of pool) {
    if (item.action.type === 'MOVE' && item.action.unitId === god.id) {
      if (c.inDanger(item.action.x, item.action.y) || nearestFoe(item.action) <= 3) item.score -= 140;
    }
  }
  if (!dangerNow && !onSpawnPad && (key !== 'mirror' || nearestFoe(god) > 5)) return;
  const home = s.cities.filter(city => city.owner === me && boardIdOf(city) === b && isActiveCity(city));
  let best: GateSkillTarget | undefined;
  for (const i of limits.rules.reachableTiles(s, god).keys()) {
    const p = xyOn(s, b, i);
    const dFoe = nearestFoe(p);
    const danger = c.inDanger(p.x, p.y);
    if (danger && !dangerNow) continue;
    const homeDist = home.length ? Math.min(...home.map(h => distToUnit(s, p, h))) : 4;
    const score = (dangerNow && !danger ? 195 : 112) + Math.min(48, dFoe * 7) - homeDist * 4 - (danger ? 110 : 0);
    if (!best || score > best.score) best = { ...p, score };
  }
  if (best) add({ type: 'MOVE', unitId: god.id, x: best.x, y: best.y }, best.score);
}

/** 只在覆盖收益实际变好时调动光环，优先沿用原有走位；乌尔列/努阿达优先抢在未行动友军开火前到位。 */
function support(c: AiGoalCtx, god: Unit, key: PatronKey, pool: Pool, limits: Limits, add: Add): void {
  const { state: s, me } = c;
  const r = key === 'chimera' ? Math.max(1, s.unitTypes[god.type]?.range ?? radiusOf(key)) : radiusOf(key);
  if (!r || !limits.rules.canMove(god) || god.bornTurn === s.turn) return;
  const b = boardIdOf(god);
  const reach = r + limits.rules.movePower(s, god);
  const weights: Array<{ target: BoardUnit; value: number; preAttack?: boolean }> = [];
  const visibleFoes = s.units.filter(u => boardIdOf(u) === b && u.hp > 0 && !sameTeam(s, me, u.owner) && unitInView(s, me, u));
  for (const u of s.units) {
    if (boardIdOf(u) !== b || !functioning(u) || u === god || distToUnit(s, god, u) > reach || !unitInView(s, me, u)) continue;
    const ally = sameTeam(s, me, u.owner);
    const d = s.unitTypes[u.type]!;
    if (key === 'chimera' && u.owner === me && isProductionUnit(d)) {
      const baseVal = Math.max(
        d.income ?? 0,
        ...Object.values(d.incomeByTerrain ?? {}).map(v => v ?? 0),
        ...Object.values(d.yield ?? {}).map(v => v ?? 0),
      );
      weights.push({ target: u, value: Math.max(2, Math.min(10, Math.ceil((baseVal || d.cost / 6) / 10))) });
      continue;
    }
    if (!ordinary(s, u) || d.category !== 'combat') continue;
    let value = 0;
    let preAttack = false;
    if (key === 'vishnu') {
      // 均衡同时压低高血与高攻单位：压制重坦/巨人/巨龙收益极高，避开己方精锐
      const weight = Math.min(8, Math.ceil(d.atk / 18 + d.maxHp / 80));
      value = (ally ? -1 : 1) * weight;
    } else if (ally && key === 'medicine' && limits.rules.abilityApi.canBeHealed(s, u)) {
      const missing = limits.rules.abilityApi.maxHpOf(s, u) - u.hp;
      value = missing > 0 ? Math.min(6, Math.ceil(missing / 12)) : 0;
    } else if (ally && key === 'nephthys' && !u.custom?.[BLESSED]) {
      const costly = d.cost >= 100 ? 2 : 1;
      value = u.hp < d.maxHp / 2 || c.inDanger(u.x, u.y) ? 3 + costly : costly;
    } else if (ally && key === 'uriel' && d.atk > 0) {
      const rangedBonus = d.range >= 2 ? 2 : 0;
      const nearFoe = visibleFoes.some(f => distance(u, f) <= d.range + 4);
      value = (u.acted ? 1 : 3 + rangedBonus) + (nearFoe ? 2 : 0);
      preAttack = !u.acted && nearFoe;
    } else if (ally && key === 'nuada' && d.atk > 0) {
      const nearFoe = visibleFoes.some(f => distance(u, f) <= d.range + d.move + 1);
      value = (u.acted ? 1 : 3 + Math.min(3, Math.floor(d.atk / 20))) + (nearFoe ? 2 : 0);
      preAttack = !u.acted && nearFoe;
    } else if (key === 'zonbi' && ally) {
      const costly = d.cost >= 90 ? 2 : 1;
      if (u.hp < d.maxHp * 0.6 || c.inDanger(u.x, u.y)) value = 2 + costly;
    } else if (key === 'yomi' && !ally) {
      const costly = d.cost >= 100 ? 2 : 1;
      if (u.hp < d.maxHp * 0.65) value = 2 + costly;
    }
    if (value) weights.push({ target: u, value, preAttack });
  }
  if (!weights.length) {
    if (key === 'medicine') retreatOrEscort(c, god, key, pool, limits, add);
    return;
  }
  const cover = (p: Cell) => weights.reduce((v, w) => v + (distToUnit(s, p, w.target) <= r ? w.value : 0), 0);
  const current = cover(god);
  for (const item of pool) {
    const a = item.action;
    if (a.type !== 'MOVE' || a.unitId !== god.id) continue;
    const loss = current - cover(a);
    if (loss > 0) item.score -= Math.min(150, loss * 36);
  }
  if (weights.every(w => (distToUnit(s, god, w.target) <= r) === (w.value > 0))) return;
  let move: GateSkillTarget | undefined;
  for (const i of limits.rules.reachableTiles(s, god).keys()) {
    const p = xyOn(s, b, i);
    const gain = cover(p) - current;
    if (gain <= 0) continue;
    const preBoost = weights.some(w => w.preAttack && distToUnit(s, god, w.target) > r && distToUnit(s, p, w.target) <= r);
    const base = preBoost ? 198 : 96;
    const score = base + Math.min(98, gain * 22) - distance(p, god) * 2 - (c.inDanger(p.x, p.y) ? 55 : 0);
    if (!move || score > move.score) move = { ...p, score };
  }
  if (move) add({ type: 'MOVE', unitId: god.id, x: move.x, y: move.y }, move.score);
}

/** 主动神术神明（克苏鲁/普罗塞庇娜/后土）与奥丁的“先飞到位再施法/狙杀”走位规划。 */
function approachForCast(
  c: AiGoalCtx,
  god: Unit,
  key: PatronKey,
  currentBestSkillScore: number,
  limits: Limits,
  add: Add,
): void {
  const { state: s, me } = c;
  if (!limits.rules.canMove(god) || god.bornTurn === s.turn) return;
  const b = boardIdOf(god);
  const tiles = [...limits.rules.reachableTiles(s, god).keys()];
  if (!tiles.length) return;

  if (key === 'odin') {
    const weapon = s.unitTypes[god.type]!;
    const foes = s.units.filter(u => boardIdOf(u) === b && u.hp > 0 && !sameTeam(s, me, u.owner) &&
      unitInView(s, me, u) && !owns(s, u, SEND));
    if (!foes.length) return;
    const curInRange = foes.some(f => distToUnit(s, god, f) <= weapon.range);
    const dangerNow = c.inDanger(god.x, god.y);
    if (curInRange && !dangerNow) return;
    let best: GateSkillTarget | undefined;
    for (const i of tiles) {
      const p = xyOn(s, b, i);
      const danger = c.inDanger(p.x, p.y);
      if (danger && !dangerNow) continue;
      let hitVal = 0;
      for (const f of foes) {
        if (distToUnit(s, p, f) > weapon.range) continue;
        const hp = s.unitTypes[f.type]?.maxHp ?? 0;
        const trueDmg = Math.floor(hp * ODIN_TRUE_PERCENT / 100);
        const splashPeers = foes.filter(o => o !== f && distance(f, o) <= 1).length;
        hitVal = Math.max(hitVal, 110 + Math.min(140, Math.round(trueDmg * 0.5)) + splashPeers * 45);
      }
      if (!hitVal) continue;
      const score = hitVal - distance(p, god) * 2 - (danger ? 80 : 0) + (dangerNow && !danger ? 70 : 0);
      if (!best || score > best.score) best = { ...p, score };
    }
    if (best) add({ type: 'MOVE', unitId: god.id, x: best.x, y: best.y }, best.score);
    return;
  }

  if (god.skillTurn === s.turn) return;
  if (key === 'cthulhu' && currentBestSkillScore < 340) {
    const def = s.unitTypes[god.type]?.skills?.find(sk => sk.id === CONFUSE);
    const radius = def?.radius ?? 7;
    const foes = s.units.filter(u => boardIdOf(u) === b && u.hp > 0 && !sameTeam(s, me, u.owner) && unitInView(s, me, u) && !divine(s, u));
    const foeCities = s.cities.filter(city => boardIdOf(city) === b && isActiveCity(city) && !sameTeam(s, me, city.owner));
    const targets: BoardUnit[] = [...foes, ...foeCities];
    if (!targets.length) return;
    // 优先朝敌群/敌城方向抽样最多 24 个安全可达格，避免 BFS 前 24 格全落在后方
    const sample = tiles
      .map(i => xyOn(s, b, i))
      .filter(p => !c.inDanger(p.x, p.y))
      .sort((a, b2) => Math.min(...targets.map(t => distToUnit(s, a, t))) - Math.min(...targets.map(t => distToUnit(s, b2, t))))
      .slice(0, 24);
    let best: GateSkillTarget | undefined;
    for (const p of sample) {
      const cand = pickWhispers(s, god, radius, p, limits.rules.canMove);
      if (!cand.length) continue;
      const top = Math.max(...cand.map(t => t.score));
      if (top < currentBestSkillScore + 75) continue;
      const score = Math.min(265, 150 + (top - 210) * 0.48) - distance(p, god) * 2;
      if (!best || score > best.score) best = { ...p, score };
    }
    if (best) add({ type: 'MOVE', unitId: god.id, x: best.x, y: best.y }, best.score);
  } else if (key === 'proserpina' && currentBestSkillScore === 0 && !limits.rebuilding) {
    const def = s.unitTypes[god.type]?.skills?.find(sk => sk.id === RAZE);
    const radius = def?.radius ?? 7;
    const gold = s.players[me]?.gold ?? 0;
    const forts = s.units.filter(u => boardIdOf(u) === b && u.hp > 0 && !sameTeam(s, me, u.owner) &&
      unitInView(s, me, u) && s.unitTypes[u.type]?.category === 'building' && !owns(s, u, SEND) &&
      (s.unitTypes[u.type]?.cost ?? Infinity) <= gold && distToUnit(s, god, u) > radius &&
      distToUnit(s, god, u) <= radius + limits.rules.movePower(s, god));
    if (!forts.length) return;
    let best: GateSkillTarget | undefined;
    for (const i of tiles) {
      const p = xyOn(s, b, i);
      if (c.inDanger(p.x, p.y)) continue;
      const reachFort = pickHarvest(s, god, radius, p);
      if (!reachFort.length) continue;
      const top = Math.max(...reachFort.map(t => t.score));
      const score = Math.min(245, 130 + (top - 200) * 0.5) - distance(p, god) * 3;
      if (!best || score > best.score) best = { ...p, score };
    }
    if (best) add({ type: 'MOVE', unitId: god.id, x: best.x, y: best.y }, best.score);
  } else if (key === 'houtu' && currentBestSkillScore === 0) {
    const def = s.unitTypes[god.type]?.skills?.[0];
    const radius = def?.radius ?? 8;
    const peers = s.units.filter(u => boardIdOf(u) === b && u.hp > 0 && u !== god && unitInView(s, me, u));
    const sample = tiles
      .map(i => xyOn(s, b, i))
      .filter(p => !c.inDanger(p.x, p.y))
      .sort((a, b2) => (peers.length ? Math.min(...peers.map(t => distance(a, t))) - Math.min(...peers.map(t => distance(b2, t))) : 0))
      .slice(0, 18);
    let best: GateSkillTarget | undefined;
    for (const p of sample) {
      const sites = pickLandscape(s, god, radius, limits.rules, p);
      let top = 0;
      for (const arr of sites.values()) for (const t of arr) if (t.score > top) top = t.score;
      if (top < 210) continue;
      const score = Math.min(220, 115 + (top - 180) * 0.55) - distance(p, god) * 3;
      if (!best || score > best.score) best = { ...p, score };
    }
    if (best) add({ type: 'MOVE', unitId: god.id, x: best.x, y: best.y }, best.score);
  }
}

/** 写入或提升同键候选分数，避免 skill-decl 与 gateGoal 重复压入同一条 HERO_SKILL。 */
function addOrBoost(pool: Pool, action: Action, score: number, add: Add): void {
  const k = aiActionKey(action);
  const existing = pool.find(item => aiActionKey(item.action) === k);
  if (existing) {
    if (score > existing.score) existing.score = score;
  } else {
    add(action, score);
  }
}

export function usePatron(c: AiGoalCtx, god: Unit, pool: Pool, limits: Limits, add: Add) {
  const { state: s, me } = c;
  const key = PANTHEON.find(p => owns(s, god, signOf(p.key)))?.key;
  if (!key) return;

  if (key === 'odin' && limits.mayAttack) {
    let hasAttack = false;
    for (const item of pool) {
      const a = item.action;
      if (a.type !== 'ATTACK' || a.unitId !== god.id) continue;
      const enemy = s.units.find(u => u.id === a.targetId);
      if (!enemy || sameTeam(s, me, enemy.owner) || !unitInView(s, me, enemy) || owns(s, enemy, SEND)) continue;
      const hit = limits.rules.previewAttack(s, god, enemy);
      if (!hit.toDefender) continue;
      hasAttack = true;
      const hp = s.unitTypes[enemy.type]?.maxHp ?? 0;
      const trueDmg = Math.floor(hp * ODIN_TRUE_PERCENT / 100);
      const bossBonus = Math.min(260, Math.round(trueDmg * 0.65));
      const killBonus = hit.toDefender >= enemy.hp ? 70 : 0;
      const splashBonus = hit.toSplash > 0 ? Math.min(125, Math.round(hit.toSplash * 1.1)) : 0;
      if (!hit.counter && (killBonus || splashBonus || bossBonus >= 45)) {
        item.safeVolley = true;
      }
      item.score += bossBonus + killBonus + splashBonus + (!hit.counter ? 35 : 0);
    }
    if (!hasAttack || c.inDanger(god.x, god.y)) approachForCast(c, god, 'odin', 0, limits, add);
    return;
  }

  if (key === 'mirror') {
    retreatOrEscort(c, god, 'mirror', pool, limits, add);
    return;
  }

  if (key === 'proserpina' && limits.mayAttack) {
    for (const item of pool) {
      const a = item.action;
      if (a.type !== 'ATTACK' || a.unitId !== god.id) continue;
      const enemy = s.units.find(u => u.id === a.targetId);
      if (!enemy || sameTeam(s, me, enemy.owner) || !unitInView(s, me, enemy) || owns(s, enemy, SEND)) continue;
      const hit = limits.rules.previewAttack(s, god, enemy);
      if (!hit.counter && hit.toSplash > 0) {
        item.safeVolley = true;
        item.score += 40 + Math.min(85, hit.toSplash);
      }
    }
  }

  if (key === 'zonbi' || key === 'yomi') raise(c, god, key === 'yomi', limits, add);
  support(c, god, key, pool, limits, add);

  if (!limits.mayAttack || god.skillTurn === s.turn || god.bornTurn === s.turn ||
      (key !== 'cthulhu' && key !== 'proserpina' && key !== 'houtu')) return;

  const board = boardIdOf(god);
  let sites: ReturnType<typeof pickLandscape> | undefined;
  let bestSkillScore = 0;
  for (const { def, ready } of limits.rules.activeSkillsOf(s, god)) {
    if (!ready) continue;
    const radius = def.radius ?? 0;
    let targets: GateSkillTarget[];
    if (def.id === CONFUSE) targets = pickWhispers(s, god, radius, god, limits.rules.canMove);
    else if (def.id === RAZE && !limits.rebuilding) targets = pickHarvest(s, god, radius);
    else if (def.id.startsWith(RESHAPE + '-')) {
      sites ??= pickLandscape(s, god, radius, limits.rules);
      targets = sites.get(def.id) ?? [];
    } else continue;
    if (!targets.length) continue;
    const legal = skillDeclOf(def.id)?.targets?.({ state: s, board, self: god, skill: def }, limits.rules.abilityApi);
    if (!legal) continue;
    const cells = Array.isArray(legal) ? legal : legal.cells;
    const best = targets.sort((a, b) => b.score - a.score).find(p =>
      cells.some(t => p.x === t.x && p.y === t.y) && canSeeTileOn(s, me, board, p.x, p.y));
    if (best) {
      bestSkillScore = Math.max(bestSkillScore, best.score);
      addOrBoost(pool, { type: 'HERO_SKILL', unitId: god.id, skillId: def.id, targetX: best.x, targetY: best.y }, best.score, add);
    }
  }
  approachForCast(c, god, key, bestSkillScore, limits, add);
}

/** 同样负担得起时，按战场形势选神。只计可见敌兵。 */
export function patronBonuses(c: AiGoalCtx, fighters: Unit[]): Partial<Record<PatronKey, number>> {
  const { state: s, me } = c;
  const enemy = s.units.filter(u => !sameTeam(s, me, u.owner) && functioning(u) && unitInView(s, me, u) && !divine(s, u));
  const soldiers = enemy.filter(u => s.unitTypes[u.type]?.category === 'combat');
  const wounded = fighters.filter(u => u.hp < s.unitTypes[u.type]!.maxHp / 2).length;
  const enemyHurt = soldiers.filter(u => u.hp < s.unitTypes[u.type]!.maxHp / 2).length;
  const forts = enemy.filter(u => s.unitTypes[u.type]?.category === 'building' && !owns(s, u, SEND)).length;
  // 敌方有高血量单位/神明/Boss 时，奥丁 35% 无上限真伤收益极高
  const heavyTitans = s.units.filter(u => !sameTeam(s, me, u.owner) && u.hp > 0 && unitInView(s, me, u) &&
    !owns(s, u, SEND) && (s.unitTypes[u.type]?.maxHp ?? 0) >= 140).length;
  const enemyCities = s.cities.filter(city => !sameTeam(s, me, city.owner) && isActiveCity(city)).length;
  const myProducers = s.units.filter(u => u.owner === me && functioning(u) && isProductionUnit(s.unitTypes[u.type])).length;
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
    odin: Math.min(3, heavyTitans) * 62,
    medicine: Math.min(5, wounded) * 65,
    uriel: Math.min(6, fighters.length) * 10,
    cthulhu: cluster ? 165 : 0,
    houtu: blocked ? 145 : 0,
    proserpina: Math.min(3, forts) * 68,
    yomi: Math.min(4, enemyHurt) * 48,
    zonbi: Math.min(4, wounded) * 44,
    nuada: Math.min(6, fighters.length) * 14,
    nephthys: wounded > 0 && c.urgent ? 165 : 0,
    vishnu: soldiers.length > fighters.length * 2 && soldiers.length > 3 ? 205 : 0,
    mirror: enemyCities >= 2 ? 95 : 0,
    chimera: myProducers >= 2 ? Math.min(190, myProducers * 42) : 0,
  };
}
