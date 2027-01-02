/** 只用该席位的可见局面重算下一步。手动和自动共用生产、神术菜单和献祭名单。 */
import type { AiGoal, AiGoalCtx, AiGoalStep } from '../ai-goal.ts';
import { aiActionKey } from '../ai-meta.ts';
import { boardIdOf, EARTH, xyOn } from '../board.ts';
import { produceCooldownLeft } from '../produce.ts';
import { canSeeTileOn, distance, distToUnit, sameTeam, tilesOfUnit, underConstruction, unitInView } from '../query.ts';
import { canPay } from '../resources.ts';
import type { Action, GameState, PlayerId, ProduceSource, Unit, UnitTypeDef } from '../types.ts';
import { ascensionSources, occupied, unitActions } from './actions.ts';
import { patronBonuses, supportPrayer, usePatron } from './tactics.ts';
import {
  ASCEND, ASCEND_NEED, ASCEND_PREFIX, ASCEND_PRICE, DIVINE, GATE, GODS, PANTHEON,
  PRAYER, SEND, SEND_CAP, SEND_RADIUS, SHRINE, SUMMON, TEMPLE, TREASURY, TREASURY_LIMIT, godType,
} from './data.ts';
import { divine, faith, faithOf, functioning, invocationProblem, near, ordinary, owns, returnedThisTurn } from './faith.ts';

const firstFaith = Math.min(...PANTHEON.map(p => p.faith));
const buildings = new Set([TEMPLE, SHRINE, SEND, SUMMON, ASCEND, TREASURY]);
const patrons = new Set(GODS.map(d => d.id));

const plan: NonNullable<AiGoalStep['plan']> = (c, pool, limits) => {
  const { state: s, me } = c;
  const { canUseType, rules: { buildAuraRateOn, canMove, incomeOf, produceAt, productionQuote, reachableTiles,
    recruitCost, recruitResCost, recruitSpawnCells, unitInLayerOn } } = limits;
  const { gold } = s.players[me];
  const mine = s.units.filter(u => u.owner === me && u.hp > 0 && boardIdOf(u) === EARTH);
  const ready = mine.filter(u => functioning(u) && !limits.idle.has(u.id));
  const fighters = ready.filter(u => {
    const d = s.unitTypes[u.type]!;
    return d.category === 'combat' && d.atk > 0 && ordinary(s, u) && !occupied(u) && !u.status?.grounded;
  });
  const hostile = (u: Unit) => !sameTeam(s, me, u.owner) && u.hp > 0 && boardIdOf(u) === EARTH &&
    divine(s, u) && unitInView(s, me, u) && !occupied(u);
  const threats = limits.mayAttack ? s.units.filter(hostile) : [];
  const has = (id: string) => mine.some(u => owns(s, u, id));
  const available = (id: string) => !!s.unitTypes[id] && canUseType(s, me, id);
  const options = (unit: Unit) => unitActions({ state: s, unit, viewer: me }).filter(o => !o.disabled);
  const add = (action: Action, score: number) => {
    if (!limits.rejected.has(aiActionKey(action))) pool.push({ action, score, fundedBuild: action.type === 'BUILD' });
  };
  // 通用采购会把神殿当普通兵营。设施和唯一神位统一由下面的计划分配。
  for (let i = pool.length - 1; i >= 0; i--) {
    const a = pool[i]!.action;
    if ((a.type === 'BUILD' && buildings.has(a.unitType)) ||
        (a.type === 'RECRUIT' && patrons.has(a.unitType))) pool.splice(i, 1);
  }

  for (const god of ready) {
    if (owns(s, god, DIVINE)) usePatron(c, god, pool, limits, add);
    else if (owns(s, god, PRAYER)) supportPrayer(c, god, limits, add);
  }
  // 先处理威胁。只送走可见敌神，绝不为腾位置送走己方登神者。
  const senders = ready.filter(u => owns(s, u, SEND));
  for (const altar of senders) {
    if (!threats.length) break;
    const menu = options(altar);
    for (const enemy of threats) {
      const actionId = 'gate:send:' + enemy.id;
      if (menu.some(o => o.id === actionId)) {
        add({ type: 'UNIT_ACTION', unitId: altar.id, actionId }, 650 + Math.min(200, enemy.hp / 4));
      }
    }
  }
  const free = !invocationProblem(s, me, 0);
  const points = faith(s, me);
  const invoke = ready.filter(u => owns(s, u, SUMMON));
  const altars = ready.filter(u => owns(s, u, ASCEND));
  const investment = !limits.rebuilding && fighters.length >= 3 && (!c.urgent || fighters.length >= 5);
  // 只为能完成的下一步留钱。重建、兵力不足或无收入时释放预算。
  function reserve(cost: number) {
    if (!investment || cost <= 0 || !Number.isFinite(cost) || incomeOf(s, me) <= 0) return;
    for (let i = pool.length - 1; i >= 0; i--) {
      const a = pool[i]!.action;
      if (a.type === 'UPGRADE' || ((a.type === 'RECRUIT' || a.type === 'BUILD') &&
          !patrons.has(a.unitType) && !buildings.has(a.unitType) &&
          gold - recruitCost(s, me, s.unitTypes[a.unitType]!) < cost)) pool.splice(i, 1);
    }
  }

  // 仅在后方安全、请神台和金币都已备齐时撤回濒死真神。登神者永不送回。
  if (!free && invoke.length && investment && !c.urgent && !threats.length) {
    const replacement = Math.min(...PANTHEON.filter(p => points >= p.faith && available(godType(p.key)))
      .map(p => productionQuote(s, me, s.unitTypes[godType(p.key)]!, { kind: 'camp', camp: invoke[0]! }).gold));
    if (returnedThisTurn(s, me)) reserve(replacement);
    const hurt = ready.find(u => owns(s, u, DIVINE) && u.hp * 10 <= s.unitTypes[u.type]!.maxHp &&
      !c.inDanger(u.x, u.y) && gold >= replacement + Math.ceil(u.hp));
    if (hurt) for (const altar of senders) {
      const actionId = 'gate:send:' + hurt.id;
      if (options(altar).some(o => o.id === actionId)) {
        add({ type: 'UNIT_ACTION', unitId: altar.id, actionId }, 300);
      }
    }
  }

  // 只在能进位时调兵。已经就位的优先，不把最后一支守城兵调回远方。
  if (free && points >= ASCEND_NEED && altars.length && fighters.length) {
    let chosen = false;
    const clear = (u: Unit, x: number, y: number) => tilesOfUnit(s, u).every(t => {
      const air = unitInLayerOn(s, EARTH, x + t.x - u.x, y + t.y - u.y, 'air');
      return !air || air.id === u.id;
    });
    for (const altar of altars) {
      if (altar.bornTurn === s.turn) continue;
      for (const o of options(altar)) {
        if (!o.id.startsWith(ASCEND_PREFIX)) continue;
        const u = fighters.find(v => ASCEND_PREFIX + v.id === o.id);
        if (!u || !clear(u, u.x, u.y)) continue;
        const sources = ascensionSources(s, altar, u)
          .filter(v => !limits.idle.has(v.unit.id))
          .sort((a, b) => b.points - a.points || a.unit.hp - b.unit.hp);
        // 优先用受损或富余的固定设施，保留重新请神的门槛，牧师只作后备。
        const targetIds: string[] = [];
        let left = points;
        for (const v of sources) {
          if (left - v.points < firstFaith || (targetIds.length && v.points < 1)) continue;
          left -= v.points;
          targetIds.push(v.unit.id);
        }
        if (!targetIds.length) continue;
        const d = s.unitTypes[u.type]!;
        add({ type: 'UNIT_ACTION', unitId: altar.id, actionId: o.id, targetIds },
          490 + Math.min(100, d.atk / 2 + d.range * 6 + u.hp / d.maxHp * 20));
        chosen = true;
      }
    }
    if (chosen) return;
    if (gold < ASCEND_PRICE) reserve(ASCEND_PRICE);
    else if (investment && !c.urgent) {
      const altar = altars[0]!;
      const group = fighters.filter(u => canMove(u) && !near(s, u, altar, 1))
        .sort((a, b) => c.dist(a, altar) - c.dist(b, altar)).slice(0, 3);
      for (const u of group) {
        for (const i of reachableTiles(s, u).keys()) {
          const p = xyOn(s, EARTH, i);
          if (distToUnit(s, p, altar) > 1 || !clear(u, p.x, p.y)) continue;
          add({ type: 'MOVE', unitId: u.id, x: p.x, y: p.y }, 235 - c.dist(p, u) - (c.inDanger(p.x, p.y) ? 60 : 0));
        }
      }
    }
  }

  function purchase(src: ProduceSource, d: UnitTypeDef, score: number) {
    if (!produceAt(s, src, d).ok) return Infinity;
    const cityId = src.kind === 'city' ? src.city.id : undefined;
    const unitId = src.kind === 'camp' ? src.camp.id : undefined;
    if (!recruitSpawnCells(s, cityId, unitId, d.id).length) return Infinity;
    const quote = productionQuote(s, me, d, src);
    if (limits.mayRecruit && canPay(s.players[me], quote.total)) {
      add({ type: 'RECRUIT', ...(cityId ? { cityId } : { unitId }), unitType: d.id }, score);
    }
    return quote.gold;
  }

  if (free && points >= firstFaith && invoke.length) {
    let price = Infinity;
    const bonuses = patronBonuses(c, fighters);
    for (const camp of invoke) {
      if (produceCooldownLeft(s, camp, s.unitTypes[camp.type]!) > 0) continue;
      for (const p of PANTHEON) {
        const d = s.unitTypes[godType(p.key)];
        if (!d || points < p.faith || !available(d.id)) continue;
        const support = bonuses[p.key] ?? 0;
        const value = p.atk * ('burst' in p ? p.burst : 1) + p.hp / 10 + p.range * 5 + support;
        price = Math.min(price, purchase({ kind: 'camp', camp }, d, 260 + value / 2));
      }
    }
    if (Number.isFinite(price)) {
      reserve(price);
      if (gold >= price && limits.mayRecruit) return;
    }
  }

  const incoming = threats.filter(g => !mine.some(a => owns(s, a, SEND) && near(s, a, g, SEND_RADIUS)));
  const canCounter = incoming.length > 0 && available(SEND) &&
    incoming.some(g => c.distToNearestCity(g) <= SEND_RADIUS + 5 || ready.some(u =>
      s.unitTypes[u.type]!.builds?.includes(SEND) && c.dist(u, g) <= SEND_RADIUS + 2));
  if (threats.some(g => senders.some(a => near(s, a, g, SEND_RADIUS)))) {
    reserve(Math.min(SEND_CAP, ...threats.map(g => Math.ceil(g.hp))));
  }
  // 敌方显露高信仰来源（或敌神在场）且我方有富余金币时，顺手立金银台收贡税
  const seenEnemyFaith = s.units
    .filter(u => !sameTeam(s, me, u.owner) && u.hp > 0 && unitInView(s, me, u))
    .reduce((sum, u) => sum + faithOf(s, u) + (divine(s, u) ? 8 : 0), 0);
  const myTreasuries = mine.filter(u => owns(s, u, TREASURY)).length;
  const wantTreasury = !canCounter && investment && !c.urgent && c.era >= 3 && available(TREASURY) &&
    myTreasuries < TREASURY_LIMIT && seenEnemyFaith >= 6 &&
    gold >= (s.unitTypes[TREASURY]?.cost ?? 140) + 180;
  if (!canCounter && !wantTreasury && (!free || limits.rebuilding || c.era < 2 || (c.urgent && !investment) ||
      (!fighters.length && gold < 600))) return;

  // 已有台优先利用。前期以请神为主，进入能造登神台的时代且有合适的原兵时转向献祭。
  const ascend = has(ASCEND) || (!has(SUMMON) && c.era >= 4 && fighters.length >= 2 && available(ASCEND));
  const target = ascend ? ASCEND : SUMMON;
  let need = ascend ? ASCEND_NEED : firstFaith;
  // 尚未建台且有余钱时，为有明确战术收益的神多准备信仰。已有请神台不等远期门槛。
  if (!ascend && !has(SUMMON) && !canCounter && investment && !c.urgent && available(TEMPLE) && available(SUMMON)) {
    const bonuses = patronBonuses(c, fighters);
    let best = 99;
    for (const p of PANTHEON) {
      const bonus = bonuses[p.key] ?? 0;
      const id = godType(p.key);
      if (bonus <= best || !available(id)) continue;
      const works = Math.max(0, Math.ceil((p.faith - points) / 5));
      const price = s.unitTypes[id]!.cost + s.unitTypes[SUMMON]!.cost + works * s.unitTypes[TEMPLE]!.cost;
      if (price <= gold) {
        best = bonus;
        need = p.faith;
      }
    }
  }
  const stalled = mine.find(u => buildings.has(u.type) && underConstruction(u) && !buildAuraRateOn(s, u));
  let site: string;
  if (canCounter) site = SEND;
  else if (stalled) site = stalled.type;
  else if (!free && wantTreasury) site = TREASURY;
  else if (!has(target) && !available(target)) {
    if (wantTreasury) site = TREASURY;
    else return;
  } else if (free && points < need) {
    if (mine.some(u => underConstruction(u) && (owns(s, u, TEMPLE) || owns(s, u, SHRINE)))) return;
    site = need - points <= 2 && available(SHRINE) ? SHRINE : TEMPLE;
  } else if (free && !has(target)) site = target;
  else if (wantTreasury) site = TREASURY;
  else return;
  if (!available(site)) return;
  const def = s.unitTypes[site]!;
  const knows = (d: UnitTypeDef) => !!d.builds?.includes(site);
  const builders = mine.filter(u => knows(s.unitTypes[u.type]!));
  if (!builders.length) {
    if (!limits.mayRecruit) return;
    const workers = Object.values(s.unitTypes).filter(d => knows(d) && available(d.id)).sort((a, b) => a.cost - b.cost);
    for (const worker of workers) {
      for (const city of s.cities) {
        if (city.owner !== me || city.capturedTurn === s.turn) continue;
        const cost = purchase({ kind: 'city', city }, worker, canCounter ? 155 : 100);
        if (Number.isFinite(cost)) {
          if (gold < cost) reserve(cost);
          return;
        }
      }
    }
    return;
  }
  if (stalled && site === stalled.type) {
    // 工兵阵亡或离开后先恢复施工，避免重复开工。
    for (const worker of builders.filter(u => ready.includes(u) && canMove(u)).slice(0, 2)) {
      const distance = distToUnit(s, worker, stalled);
      for (const i of reachableTiles(s, worker).keys()) {
        const p = xyOn(s, EARTH, i);
        const next = distToUnit(s, p, stalled);
        if (next >= distance || c.inDanger(p.x, p.y)) continue;
        add({ type: 'MOVE', unitId: worker.id, x: p.x, y: p.y }, 100 + distance - next);
      }
    }
    return;
  }
  for (const builder of builders) {
    const built = builder.custom?.['build:newSites'] as { turn?: number; count?: number } | undefined;
    if (builder.acted || !functioning(builder) || limits.idle.has(builder.id) ||
        (built?.turn === s.turn && built.count)) continue;
    for (const p of c.buildSpots(site, builder)) {
      if (site === SEND && !incoming.some(g => distToUnit(s, p, g) <= SEND_RADIUS)) continue;
      if (!canPay(s.players[me], recruitResCost(s, me, def))) {
        reserve(recruitCost(s, me, def));
        return;
      }
      const staging = site === ASCEND && fighters.some(u => distToUnit(s, p, u) <= 1);
      const score = (site === SEND ? 240 : 166) + (staging ? 38 : 0) -
        Math.min(20, c.distToNearestCity(p)) - (c.inDanger(p.x, p.y) ? 40 : 0) - c.dist(p, builder) * 4;
      add({ type: 'BUILD', unitId: builder.id, unitType: site, x: p.x, y: p.y }, score);
    }
  }
};

export const gateGoal: AiGoal = {
  id: GATE,
  value: c => c.state.config.expansionIds?.includes(GATE) ? 1 : 0,
  steps: [{ id: 'gate-rites', done: () => false, plan }],
};

type PlanLimits = Parameters<NonNullable<AiGoalStep['plan']>>[2];
export type V4GodsRules = PlanLimits['rules'] & {
  attackableTargets(s: GameState, u: Unit): Unit[];
  canUseType: PlanLimits['canUseType'];
};

/**
 * 供 v4 测试 AI 复用的诸神之门神明技能与神坛决策入口：
 * 与 v1/v3 共用同一套 `usePatron` / `supportPrayer` / 送神 / 登神逻辑，零作弊（严格走 `unitInView` / `canSeeTileOn`），
 * 仅在开启 `gate-of-the-gods` 且场上有我方神明/牧师/送神台/登神台时激活，对其他对局零影响。
 */
export function pickV4GodsAction(
  s: GameState,
  me: PlayerId,
  rejected: ReadonlySet<string>,
  idle: ReadonlySet<string>,
  rules: V4GodsRules,
): Action | null {
  if (!s.config.expansionIds?.includes(GATE)) return null;
  const mine = s.units.filter(u => u.owner === me && u.hp > 0 && boardIdOf(u) === EARTH && functioning(u) && !idle.has(u.id));
  const hasGodActor = mine.some(u => owns(s, u, DIVINE) || owns(s, u, PRAYER) || owns(s, u, SEND) || owns(s, u, ASCEND));
  if (!hasGodActor) return null;

  const foes = s.units.filter(u => !sameTeam(s, me, u.owner) && u.hp > 0 && boardIdOf(u) === EARTH &&
    unitInView(s, me, u) && (s.unitTypes[u.type]?.atk ?? 0) > 0);
  const myCities = s.cities.filter(city => city.owner === me && boardIdOf(city) === EARTH);
  const inDanger = (x: number, y: number) => foes.some(f => {
    const d = s.unitTypes[f.type]!;
    return distance({ x, y }, f) <= d.move + d.range;
  });
  const ctx: AiGoalCtx = {
    state: s,
    me,
    era: myCities.reduce((m, city) => Math.max(m, city.era ?? 1), 1),
    cityCount: myCities.length,
    count: pred => s.units.filter(u => u.owner === me && u.hp > 0 && pred(s.unitTypes[u.type]!)).length,
    buildSpots: () => [],
    inDanger,
    dist: (a, b) => distance(a, b),
    distToNearestCity: p => myCities.length ? Math.min(...myCities.map(city => distToUnit(s, p, city))) : 8,
    urgent: myCities.some(city => foes.some(f => distToUnit(s, f, city) <= 4)),
    threat: 0,
    commit: null,
    scarce: new Set<string>(),
  };

  const pool: Array<{ action: Action; score: number; fundedBuild?: boolean; safeVolley?: boolean }> = [];
  const add = (action: Action, score: number) => {
    if (!rejected.has(aiActionKey(action))) pool.push({ action, score });
  };
  const limits: PlanLimits = {
    mayRecruit: false,
    mayAttack: true,
    rebuilding: false,
    idle,
    rejected,
    rules,
    canUseType: rules.canUseType,
  };

  // 为奥丁/普罗塞庇娜预填入合法普攻候选，使 usePatron 可对其无限真伤与溅射目标提权
  for (const god of mine) {
    if (!owns(s, god, DIVINE)) continue;
    if (!god.acted) {
      for (const foe of rules.attackableTargets(s, god)) {
        if (!sameTeam(s, me, foe.owner) && unitInView(s, me, foe) && canSeeTileOn(s, me, EARTH, foe.x, foe.y)) {
          add({ type: 'ATTACK', unitId: god.id, targetId: foe.id }, 120);
        }
      }
    }
    usePatron(ctx, god, pool, limits, add);
  }
  for (const priest of mine) {
    if (owns(s, priest, PRAYER)) supportPrayer(ctx, priest, limits, add);
  }

  // 送神台驱逐可见敌神
  const threats = s.units.filter(u => !sameTeam(s, me, u.owner) && u.hp > 0 && boardIdOf(u) === EARTH &&
    divine(s, u) && unitInView(s, me, u) && !occupied(u));
  for (const altar of mine) {
    if (!owns(s, altar, SEND) || !threats.length) continue;
    const menu = unitActions({ state: s, unit: altar, viewer: me }).filter(o => !o.disabled);
    for (const enemy of threats) {
      const actionId = 'gate:send:' + enemy.id;
      if (menu.some(o => o.id === actionId)) {
        add({ type: 'UNIT_ACTION', unitId: altar.id, actionId }, 650 + Math.min(200, enemy.hp / 4));
      }
    }
  }

  // 登神台就位原兵直接献祭登神
  const points = faith(s, me);
  if (!invocationProblem(s, me, 0) && points >= ASCEND_NEED) {
    const fighters = mine.filter(u => {
      const d = s.unitTypes[u.type]!;
      return d.category === 'combat' && d.atk > 0 && ordinary(s, u) && !occupied(u) && !u.status?.grounded;
    });
    for (const altar of mine) {
      if (!owns(s, altar, ASCEND) || altar.bornTurn === s.turn) continue;
      for (const o of unitActions({ state: s, unit: altar, viewer: me }).filter(x => !x.disabled)) {
        if (!o.id.startsWith(ASCEND_PREFIX)) continue;
        const u = fighters.find(v => ASCEND_PREFIX + v.id === o.id);
        if (!u) continue;
        const sources = ascensionSources(s, altar, u)
          .filter(v => !idle.has(v.unit.id))
          .sort((a, b) => b.points - a.points || a.unit.hp - b.unit.hp);
        const targetIds: string[] = [];
        let left = points;
        for (const v of sources) {
          if (left - v.points < firstFaith || (targetIds.length && v.points < 1)) continue;
          left -= v.points;
          targetIds.push(v.unit.id);
        }
        if (targetIds.length) {
          const d = s.unitTypes[u.type]!;
          add({ type: 'UNIT_ACTION', unitId: altar.id, actionId: o.id, targetIds },
            490 + Math.min(100, d.atk / 2 + d.range * 6 + (u.hp / d.maxHp) * 20));
        }
      }
    }
  }

  // 只放行高价值的技能、仪式、神明走位与奥丁/普罗塞庇娜提权攻击（普通 120 分攻击交回 v4 常规流水线）
  const actionable = pool.filter(item =>
    item.action.type === 'HERO_SKILL' ||
    item.action.type === 'UNIT_ACTION' ||
    item.action.type === 'MOVE' ||
    (item.action.type === 'ATTACK' && item.score >= 180));
  if (!actionable.length) return null;
  actionable.sort((a, b) => b.score - a.score);
  return actionable[0]!.action;
}
