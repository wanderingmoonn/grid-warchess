/** 普通战役的前线和开支共用同一份判断。所有推断来自行动方视图。 */
import { counterRecruit } from './ai-combined-arms.ts';
import { hasFlag } from './ability-registry.ts';
import { isNaval } from './naval.ts';
import { aiLevelOf } from './ai-meta.ts';
import type { Choice } from './ai-recovery.ts';
import type { TacticalMap } from './ai-tactics.ts';
import { boardIdOf, boardOf, EARTH, idxOn } from './board.ts';
import { surfaceTerrain } from './bridges.ts';
import { canUseType, eraWindowOk } from './draft.ts';
import { nextEraLevelOf, upgradeTargetOf } from './era-routes.ts';
import type { PlayerView } from './fog.ts';
import { distance, xyOn } from './query.ts';
import { canPay } from './resources.ts';
import {
  airLayer, attackableTargets, canMove, cityGarrison, cityTiles, distToCity, effectiveRange, incomeOf, isArmed, isCampaignMode,
  movePower, orderDirectiveOf, produceAt, reachableTiles, recruitPriceOf, recruitSpawnCells, sameTeam,
  siegeTargets, unitIncomeAt, unitLayer,
} from './rules.ts';
import type { CampaignOrder, City, GameState, Unit, UnitTypeDef } from './types.ts';

type Fields = Map<string, number[]>;
type CostField = (s: GameState, city: City) => number[];
type Cell = { x: number; y: number };

function costAt(s: GameState, field: number[], cell: Cell): number {
  return field[idxOn(s, EARTH, cell.x, cell.y)] ?? Infinity;
}
function ground(s: GameState, u: Unit): boolean {
  const d = s.unitTypes[u.type];
  return !!d && d.category === 'combat' && !isNaval(d) && unitLayer(s, u) === 'ground' &&
    boardIdOf(u) === EARTH && u.hp > 0 && !u.stranded && d.move > 0;
}

/** 玩家点名、剧情或旧版矿区有自己的指令。隐匿地图时不能利用后台地形。 */
export function autonomousCampaign(view: PlayerView): boolean {
  const s = view.state;
  if (!isCampaignMode(s) || s.config.commanderMode || s.mineSites?.length || view.terrainHidden ||
      aiLevelOf(s) === 'basic') return false;
  const directive = orderDirectiveOf(s, s.current);
  return directive.strategy === 'auto' && !directive.target;
}

/** 满城不等于出不去。至少有一个还能行动的守军，且谁也到不了城外，才请外圈让路。 */
export function needsExit(s: GameState, city: City, busy: ReadonlySet<string>): boolean {
  let blocked = false;
  for (const u of cityGarrison(s, city)) {
    if (!ground(s, u) || !canMove(u) || busy.has(u.id)) continue;
    for (const i of reachableTiles(s, u).keys()) {
      if (distToCity(xyOn(s, EARTH, i), city) > 0) return false;
    }
    blocked = true;
  }
  return blocked;
}

/** 升代之前先算能够兑现的替代方案。按招募实际落点和下一次行动能到的空格核算收益。 */
function investment(s: GameState, city: City, options: UnitTypeDef[], enemies: Unit[], horizon: number) {
  let best: { type: string; turns: number } | undefined;
  for (const def of options) {
    if (def.category !== 'economy' || !def.incomeByTerrain) continue;
    const slot = recruitSpawnCells(s, city.id, undefined, def.id)[0];
    if (!slot) continue;
    const unit: Unit = {
      id: '$next', type: def.id, owner: s.current, ...slot, hp: def.maxHp, kills: 0, moved: false, acted: false,
    };
    const price = recruitPriceOf(s, s.current, def, { kind: 'city', city }).gold;
    for (const i of reachableTiles(s, unit).keys()) {
      const tile = xyOn(s, EARTH, i);
      const income = unitIncomeAt(s, unit, tile.x, tile.y);
      if (income <= 0) continue;
      const turns = 1 + price / income;
      if (turns > horizon || (best && turns >= best.turns)) continue;
      if (enemies.some(e => distance(e, tile) <= effectiveRange(s, e) + movePower(s, e))) continue;
      best = { type: def.id, turns };
    }
  }
  return best;
}

/** 前军要能先到，城防要能先打。后一个名额补射手，保留原候选的可用性检查。 */
function purchases(s: GameState, city: City, aim: CampaignOrder['aim'], foes: Unit[], horizon: number): string[] {
  const source = { kind: 'city', city } as const;
  const pool = Object.values(s.unitTypes).filter(d =>
    !d.summonedOnly && !d.legacy && !hasFlag(d, 'hero') && !isNaval(d) && !airLayer(d) &&
    (d.category === 'economy' || (d.category === 'combat' && d.era === city.era)) &&
    eraWindowOk(s, d, city.era) && canUseType(s, s.current, d.id) && produceAt(s, source, d).ok &&
    canPay(s.players[s.current], recruitPriceOf(s, s.current, d, source).total));
  const line = pool.filter(d => d.category === 'combat' && d.move > 0 && !d.armorFrame);
  const ranked = line.slice().sort((a, b) => b.range - a.range || a.cost - b.cost);
  const ranged = ranked[0];
  if (aim === 'guard' && ranged) {
    // 守城订单比通用招募优先，在排第一张订单时就看敌军与已有守军。仍留同代第二人和升级预算。
    const offers = ranked.flatMap(def => {
      const spawn = recruitSpawnCells(s, city.id, undefined, def.id)[0];
      return spawn ? [{ def, spawn, gold: recruitPriceOf(s, s.current, def, source).gold }] : [];
    });
    const first = counterRecruit(s, { type: 'RECRUIT', unitType: ranged.id, cityId: city.id }, offers, new Set());
    return [first.unitType, ...ranked.filter(d => d.id !== first.unitType).slice(0, 1).map(d => d.id)];
  }
  const lead = aim === 'expand' ? investment(s, city, pool, foes, horizon)?.type :
    line.filter(d => d !== ranged).sort((a, b) =>
      (aim === 'cross' ? b.move - a.move : b.range - a.range) || a.cost - b.cost)[0]?.id;
  if (aim === 'expand' && !lead) return [];
  return [lead, ranged?.id].filter((id): id is string => !!id);
}

/** 预留新兵费用和实际购买用同一个产兵池。预估时允许下一轮才付得起。 */
function lineTroops(s: GameState, city: City) {
  const source = { kind: 'city', city } as const;
  return Object.values(s.unitTypes).filter(d =>
    d.era === city.era && d.category === 'combat' && !hasFlag(d, 'hero') && !d.legacy && !d.summonedOnly && !d.armorFrame &&
    !isNaval(d) && !airLayer(d) && canUseType(s, s.current, d.id) && produceAt(s, source, d).ok);
}

function advancePrice(s: GameState, city: City): number | null {
  const target = upgradeTargetOf(s, city);
  return target && !target.blocked ? target.cost : null;
}

/** 主攻线附近的另一座城必须有成队可达的兵。按行动力折算，优先保留上一轮的同路兵。 */
function split(s: GameState, army: Unit[], dry: Fields, main: string, previous?: CampaignOrder['wing']) {
  if (army.length < 5) return;
  const mainField = dry.get(main)!;
  const limit = Math.floor((army.length - 1) / 2);
  const options = [];
  for (const c of s.cities) {
    const field = dry.get(c.id);
    if (!field || c.id === main || c.ruined || !c.owner || sameTeam(s, c.owner, s.current)) continue;
    const old = previous?.target === c.id ? previous.units : [];
    const nearest = army.map(u => {
      const d = costAt(s, field, u), home = costAt(s, mainField, u), speed = Math.max(1, s.unitTypes[u.type]!.move);
      const keep = old.includes(u.id);
      return { id: u.id, d, gap: (home - d) / speed, keep };
    }).filter(e => Number.isFinite(e.d) && e.gap >= (e.keep ? -1 : 0))
      .sort((a, b) => Number(b.keep) - Number(a.keep) || b.gap - a.gap || a.d - b.d);
    if (nearest.length < 2 || !nearest.some(e => e.keep || e.gap >= 1)) continue;
    const team = nearest.slice(0, limit);
    options.push({ target: c.id, units: team.map(e => e.id), kept: team.filter(e => e.keep).length,
      cost: team[0]!.d + team[1]!.d });
  }
  const picked = options.sort((a, b) => b.kept - a.kept || a.cost - b.cost)[0];
  return picked && { target: picked.target, units: picked.units };
}

/** 地形和阵线只在本方回合开始时评估。浓雾隐藏地形时不拿后台地貌推断路线。 */
export function campaignOrder(
  view: PlayerView, dry: Fields, fieldOf: CostField, focus?: string | null,
): CampaignOrder | undefined {
  if (!autonomousCampaign(view)) return;
  const s = view.state, me = s.current;
  const previous = s.aiFocus?.[me]?.campaign;
  const round = s.round ?? s.turn;
  if (previous?.turn === s.turn) return previous;
  const own = s.units.filter(u => u.owner === me && u.hp > 0 && boardIdOf(u) === EARTH);
  const army = own.filter(u => ground(s, u));
  const cities = s.cities.filter(c => !c.ruined && c.owner && c.statsKnown !== false && boardIdOf(c) === EARTH);
  const home = cities.filter(c => c.owner === me && c.capturedTurn !== s.turn);
  const foes = s.units.filter(u => boardIdOf(u) === EARTH && u.hp > 0 && !sameTeam(s, me, u.owner) && isArmed(s, u));
  const active = previous?.round === round - 1 ? previous : undefined;
  const routes = home.flatMap(c => cities.flatMap(enemy => {
    const field = dry.get(enemy.id);
    if (!field || sameTeam(s, enemy.owner, me)) return [];
    const gap = Math.min(...cityTiles(c).map(q => costAt(s, field, q)));
    return Number.isFinite(gap) ? [{ city: c, main: enemy.id, field, gap }] : [];
  }));
  const best = routes.sort((a, b) => a.gap - b.gap)[0];
  if (!best) return;
  const near = routes.filter(r => r.gap <= best.gap + 2);
  const route = near.find(r => r.main === active?.main) ?? near.find(r => r.main === focus) ?? best;
  const { main, gap, field } = route;

  // 接敌按已看见的射手和本地守军算。远方队友和别处的产值不能替这座城挨打。
  const threatened = home.map(city => {
    const approach = foes.filter(e => distToCity(e, city) <= effectiveRange(s, e) + movePower(s, e));
    const local = army.filter(u => distToCity(u, city) <= Math.max(2, effectiveRange(s, u)));
    const urgent = approach.some(e => distToCity(e, city) <= effectiveRange(s, e)) ||
      (approach.length > 0 && local.length <= approach.length);
    return { city, urgent, gap: local.length - approach.length };
  }).filter(c => c.urgent).sort((a, b) => a.gap - b.gap)[0];
  const city = threatened?.city ?? route.city;
  const order: CampaignOrder = { turn: s.turn, round, home: city.id, main, aim: 'march' };
  const top = Math.max(...home.map(c => c.era));
  const firstEra = top === s.config.startEra;
  const gate = advancePrice(s, city);
  const income = incomeOf(s, me);
  const cash = s.players[me].gold;
  const canAdvance = gate !== null && cash + income >= gate;
  const line = army.filter(u => distToCity(u, city) <= 3);
  const pace = Math.max(1, ...line.map(u => s.unitTypes[u.type]!.move));
  if (threatened || (firstEra && gap <= pace * 2 && line.length < 4)) {
    order.aim = 'guard';
  } else if (firstEra && canAdvance) {
    // 去敌城的最短通路上才算抢渡。只沿真实陆路找渡口，不拿插值的涉水场判断可达。
    const board = boardOf(s, EARTH);
    const fords: number[] = [];
    for (let i = 0; i < board.tiles.length; i++) {
      const t = surfaceTerrain(board.tiles[i]);
      if ((t === 'shallow' || t === 'bridge') && field[i]! > 0 && field[i]! < gap) fords.push(i);
    }
    if (fords.length) {
      const back = fieldOf(s, city);
      order.ford = fords.filter(i => back[i]! + field[i]! <= gap + 2 && back[i]! <= field[i]! + pace)
        .sort((a, b) => Math.abs(back[a]! - field[a]!) - Math.abs(back[b]! - field[b]!))[0];
    }
    if (order.ford !== undefined && line.length >= 2) order.aim = 'cross';
    else {
      const horizon = Math.ceil(gap / Math.max(2, pace)) + 1;
      if (own.filter(u => s.unitTypes[u.type]?.category === 'economy').length < home.length * 2 && horizon > 2) {
        order.buys = purchases(s, city, 'expand', foes, horizon);
      }
      order.aim = order.buys?.length ? 'expand' : 'tech';
    }
  }
  // 渡口尚未通过就换了时代，仍要让跟上的部队知道前队走的是哪一处。
  if (!threatened && active?.main === main && active.ford !== undefined && order.ford === undefined) {
    const t = surfaceTerrain(boardOf(s, EARTH).tiles[active.ford]);
    const d = field[active.ford] ?? Infinity;
    if ((t === 'shallow' || t === 'bridge') && d < gap &&
        army.some(u => Math.abs(costAt(s, field, u) - d) <= pace)) order.ford = active.ford;
  }
  if (firstEra && (order.aim === 'guard' || order.aim === 'cross')) {
    order.buys = purchases(s, city, order.aim, foes, 0);
  }
  if (firstEra && order.buys?.length && gate !== null) {
    // 收款后必须能把新产线兑现成兵。前队若还没有同代援兵，另留一次补员的费用。
    const next = { ...city, era: nextEraLevelOf(s, city)! };
    const source = { kind: 'city', city: next } as const;
    const prices = lineTroops(s, next).map(d => recruitPriceOf(s, me, d, source).gold);
    const relief = s.unitTypes[order.buys[order.buys.length - 1]!]!;
    const extra = active?.home === city.id && active.buys?.some(id => line.some(u => u.type === id)) ? 0 :
      recruitPriceOf(s, me, relief, { kind: 'city', city }).gold;
    order.reserve = Math.max(0, (prices.length ? Math.min(...prices) : 0) + extra - income);
    if (!extra && canAdvance && !threatened) {
      // 上一批已到位，升级同一座城，保留主攻方向，不用每回合重凑一支相同的队伍。
      order.buys = [];
    }
  }
  if (order.aim !== 'guard') {
    order.wing = split(s, army, dry, main, active?.wing);
  }
  return order;
}

export interface CampaignSpend { home: string; buy?: string; upgrade: boolean; cover: boolean }

/** 一次只提出下一笔开支。招募名额、存款承诺、拒绝动作及合法性仍由两档共用的原流程检查。 */
export function spending(s: GameState, order: CampaignOrder): CampaignSpend | undefined {
  const home = s.cities.find(c => c.id === order.home && !c.ruined && c.owner === s.current);
  if (!home || home.capturedTurn === s.turn || order.aim === 'march') return;
  const born = s.units.filter(u => u.owner === s.current && u.bornTurn === s.turn);
  if (home.era !== s.config.startEra) {
    // 即使当轮能开很多产线，也先兑现速升或抢渡所需的一名新兵。
    if ((order.aim !== 'tech' && order.aim !== 'cross') ||
        home.era !== nextEraLevelOf(s, { ...home, era: s.config.startEra }) ||
        born.some(u => s.unitTypes[u.type]?.era === home.era && ground(s, u))) return;
    const source = { kind: 'city', city: home } as const;
    const soldier = lineTroops(s, home)
      .filter(d => canPay(s.players[s.current], recruitPriceOf(s, s.current, d, source).total))
      .sort((a, b) => b.range - a.range || a.cost - b.cost)[0];
    return soldier && { home: home.id, buy: soldier.id, upgrade: false, cover: false };
  }
  const price = advancePrice(s, home);
  if (price === null) return;
  const buy = order.buys?.find(id => !born.some(u => u.type === id));
  const upgrade = s.players[s.current].gold >= price;
  if (!buy && !upgrade) return;
  const reinforcement = buy && s.unitTypes[buy];
  const pending = reinforcement ? recruitPriceOf(s, s.current, reinforcement, { kind: 'city', city: home }).gold : 0;
  const cover = upgrade && (order.reserve ?? 0) + pending > s.players[s.current].gold - price &&
    !!order.buys?.some(id => born.some(u => u.type === id));
  return { home: home.id, buy, upgrade, cover };
}

/** 只在几个可执行的开支之间调整顺序，保留战术动作原有的分数和出手时机。 */
export function rankSpending(choices: Choice[], pending: CampaignSpend): void {
  if (pending.cover) {
    for (let i = choices.length - 1; i >= 0; i--) {
      if (choices[i]!.action.type === 'UPGRADE') choices.splice(i, 1);
    }
  }
  const pay = choices.filter(c => c.action.type === 'UPGRADE' || c.action.type === 'RECRUIT');
  const preferred = pay.find(c => {
    const a = c.action;
    return a.type === 'RECRUIT' && a.cityId === pending.home && a.unitType === pending.buy;
  }) ?? (pending.upgrade && pay.find(c => c.action.type === 'UPGRADE' && c.action.cityId === pending.home));
  if (!preferred) return;
  const value = Math.max(...pay.map(c => c.score));
  if (value <= 0) return;
  preferred.score = value;
  // 不能让两个原本就接近的候选又在平分抽签里把这笔预算打散。
  for (const other of pay) if (other !== preferred) other.score = Math.min(other.score, value * 0.9);
}

interface Formation {
  target: string;
  field: number[];
  line: number;
  members: Unit[];
  ford?: number;
}
export type March = Map<string, Formation>;

/** 让两支队伍分别按自身的行军距离整队，不用另一条路的后队拴住前队。 */
export function formations(s: GameState, order: CampaignOrder, dry: Fields, busy: Set<string>): March {
  const march: March = new Map();
  if (order.aim === 'guard') return march;
  const army = s.units.filter(u => u.owner === s.current && ground(s, u) && !busy.has(u.id) &&
    u.bornTurn !== s.turn);
  const wing = army.filter(u => order.wing?.units.includes(u.id));
  const split = wing.length >= 2 && army.length - wing.length >= 2;
  const assign = (id: string, units: Unit[], ford?: number) => {
    const field = dry.get(id);
    if (!field) return;
    const members = units.filter(u => Number.isFinite(costAt(s, field, u)));
    if (members.length < 2) return;
    const costs = members.map(u => costAt(s, field, u)).sort((a, b) => a - b);
    const line = costs[Math.floor(costs.length / 2)]!;
    const group = { target: id, field, members, line, ford };
    for (const u of members) march.set(u.id, group);
  };
  if (order.wing && split) assign(order.wing.target, wing);
  assign(order.main, army.filter(u => !march.has(u.id)), order.ford);
  return march;
}

/** 只协调行军，不拦撤离、夺城、移射或已在渡口的部队。 */
export function marchScore(
  s: GameState, unit: Unit, x: number, y: number, group: Formation, tactical: TacticalMap,
): number {
  const before = costAt(s, group.field, unit);
  const after = costAt(s, group.field, { x, y });
  if (!Number.isFinite(after) || before <= 1 || after >= before || tactical.exposure(unit).damage) return 0;
  const moved = { ...unit, x, y, moved: true };
  const exposed = tactical.exposure(moved);
  if (exposed.lethal || tactical.entryToll(unit, x, y)) return 0;
  const step = before - after;
  const pace = Math.max(1, s.unitTypes[unit.type]!.move);
  const bridge = group.ford !== undefined ? group.field[group.ford] : undefined;
  let rally = 0;
  if (bridge !== undefined && group.ford !== undefined && before > bridge && after >= bridge) {
    // 只在确实缩短到敌城的路程时靠向渡口，不把已经绕到彼岸的人叫回来。
    const ford = xyOn(s, EARTH, group.ford);
    if (distance(ford, moved) < distance(ford, unit)) rally = step;
  }
  if (before >= group.line && !exposed.damage) return (step + rally) * 6;
  const passing = bridge !== undefined && before > bridge && after <= bridge;
  if (before < group.line && (after + pace < group.line || passing)) {
    const covered = group.members.some(friend => friend !== unit && distance(friend, moved) <=
      Math.max(1, effectiveRange(s, friend)) + (friend.moved ? 0 : movePower(s, friend)));
    if (!covered && (passing || tactical.soon(moved).damage > 0) &&
        !attackableTargets(s, moved).length && !siegeTargets(s, moved).length) return -step * 12;
  }
  return exposed.damage ? 0 : (step + rally) * 2;
}
