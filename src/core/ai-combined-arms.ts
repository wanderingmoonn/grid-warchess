/** 只比较本方视图里已经能买的兵和已经有射界的普攻，不保存目标清单。 */
import type { Choice } from './ai-recovery.ts';
import { hasFlag } from './ability-registry.ts';
import { aiActionKey } from './ai-meta.ts';
import { boardIdOf, EARTH } from './board.ts';
import {
  applyAction, attacksPerTurn, canSiegeAt, canStrike, computeDamage, damageToCity, distBetweenUnits, effectiveRange,
  isArmed, movePower, previewAttack, produceAt, sameTeam, simulateCombat, strikeDistance, underConstruction,
} from './rules.ts';
import { bestWeaponFor } from './armor-ai.ts';
import { resolveArmorWeapon } from './armor.ts';
import type { Action, City, GameState, Unit, UnitTypeDef } from './types.ts';

type Attack = Extract<Action, { type: 'ATTACK' }>;
type Buy = Extract<Action, { type: 'RECRUIT' }>;
export interface Offer { def: UnitTypeDef; gold: number; spawn: { x: number; y: number } }
type Option = Choice & { ignoreRisk?: boolean };

/** 有挂载的机体按可用武器估算，不能把机体的冲撞面板当成炮弹伤害。 */
function coverHit(s: GameState, unit: Unit, foe: Unit): number {
  if (!canStrike(s, unit, foe)) return 0;
  if (!s.unitTypes[unit.type]?.armorFrame) return computeDamage(s, unit, foe);
  const id = bestWeaponFor(s, unit, foe);
  if (!id) return strikeDistance(s, unit, foe) <= 1 ? computeDamage(s, unit, foe) : 0;
  const pick = resolveArmorWeapon(s, unit, id, s.turn + 1);
  return pick.kind === 'weapon' ? computeDamage(s, unit, foe, false, pick.w) * (pick.w.shots ?? 1) : 0;
}

/** 只分配下轮原地能打出的火力。已经出手的守军下轮也有份，每发只能抵一处缺口。 */
function defense(s: GameState, city: City, recruits: Unit[]) {
  const local = s.units.filter(u => u.hp > 0 && !u.stranded && boardIdOf(u) === EARTH &&
    s.unitTypes[u.type]?.category === 'combat' && !underConstruction(u) && isArmed(s, u));
  const incoming = local.flatMap(foe => {
    if (sameTeam(s, s.current, foe.owner)) return [];
    // 2×2 单位按最近边，炮台瞄准墙上最近一格。移动力只用于圈定潜在威胁，不承诺能走到。
    const x = Math.min(Math.max(foe.x, city.x), city.x + city.size - 1);
    const y = Math.min(Math.max(foe.y, city.y), city.y + city.size - 1);
    const firing = canSiegeAt(s, foe, city, x, y);
    if (!firing && distBetweenUnits(s, foe, city) > effectiveRange(s, foe) + movePower(s, foe)) return [];
    return [{ foe, firing, danger: damageToCity(foe, city, s) * attacksPerTurn(s, foe) }];
  });
  if (!incoming.length) return;
  // 同样紧急时，把现有火力留给新兵最难打到的那一路。只在打平或检查未覆盖目标时计算。
  const options = new Map<Unit, number>();
  const reach = (foe: Unit) => {
    if (!options.has(foe)) options.set(foe, recruits.filter(u => canStrike(s, u, foe)).length);
    return options.get(foe)!;
  };
  incoming.sort((a, b) => Number(b.firing) - Number(a.firing) || b.danger - a.danger ||
    reach(a.foe) - reach(b.foe) || a.foe.y - b.foe.y || a.foe.x - b.foe.x);
  const guns = local.filter(u => u.owner === s.current)
    .map(unit => ({
      unit, range: effectiveRange(s, unit), shots: s.unitTypes[unit.type]?.armorFrame ? 1 : attacksPerTurn(s, unit),
    })).sort((a, b) => a.range - b.range || a.unit.y - b.unit.y || a.unit.x - b.unit.x);
  for (const { foe } of incoming) {
    let gap = foe.hp;
    for (const gun of guns) {
      if (!gun.shots) continue;
      const hit = coverHit(s, gun.unit, foe);
      if (hit <= 0) continue;
      const used = Math.min(gun.shots, Math.ceil(gap / hit));
      gun.shots -= used;
      gap -= hit * used;
      if (gap <= 0) break;
    }
    if (gap > 0 && (incoming.length === 1 || reach(foe))) return { incoming, foe, gap };
  }
}

/** 原计划已决定在这座城买战斗兵。只换同一生产点能直接覆盖缺口的普通兵，保留专门排产。 */
export function counterRecruit(s: GameState, original: Buy, offers: Offer[], rejected: ReadonlySet<string>): Buy {
  if (!original.cityId || offers.length < 2 || original.x !== undefined || original.y !== undefined) return original;
  const city = s.cities.find(c => c.id === original.cityId && c.owner === s.current && !c.ruined);
  if (!city || boardIdOf(city) !== EARTH || city.capturedTurn === s.turn) return original;
  const choices = offers.flatMap(({ def, gold, spawn }) => {
    if (def.armorFrame || hasFlag(def, 'hero') || def.summonedOnly || def.legacy) return [];
    const buy: Buy = def.id === original.unitType ? original : { ...original, unitType: def.id };
    if (rejected.has(aiActionKey(buy)) || !produceAt(s, { kind: 'city', city }, def).ok) return [];
    const unit: Unit = {
      id: '$next', owner: s.current, type: def.id, ...spawn, hp: def.maxHp, kills: 0, moved: false, acted: false,
    };
    return [{ unit, buy, gold }];
  });
  const chosen = choices.find(o => o.buy === original);
  if (!chosen || choices.length < 2) return original;
  const need = defense(s, city, choices.map(o => o.unit));
  if (!need) return original;
  const { incoming, foe, gap } = need;
  const compare = ({ unit, gold }: typeof choices[number]) => {
    if (!canStrike(s, unit, foe)) return;
    const hit = Math.min(gap, Math.max(0, computeDamage(s, unit, foe)) * attacksPerTurn(s, unit));
    if (hit <= 0) return;
    // 新兵当轮不能动。不为省几枚金币丢掉其他方向的射界，或把它送进敌人一轮火力里。
    let cover = 0;
    for (const { foe: enemy } of incoming) {
      const shots = s.unitTypes[enemy.type]?.armorFrame ? 1 : attacksPerTurn(s, enemy);
      if (coverHit(s, enemy, unit) * shots >= unit.hp) return;
      if (canStrike(s, unit, enemy)) cover++;
    }
    return { hit, cover, rate: hit / Math.max(1, gold) };
  };
  const base = compare(chosen);
  let best = base;
  let picked = original;
  for (const offer of choices) {
    if (offer === chosen) continue;
    const value = compare(offer);
    if (!value) continue;
    // 未能补足时要求同时提高火力和每金伤害。都能补足时，只为省钱且不缩小覆盖面才换兵。
    if (base && !(value.hit === gap && base.hit < gap) &&
        !(value.hit >= base.hit && value.rate > base.rate && value.cover >= base.cover)) continue;
    if (best && (value.hit < best.hit || (value.hit === best.hit && value.rate <= best.rate))) continue;
    best = value;
    picked = offer.buy;
  }
  return picked !== original && applyAction(s, picked).ok ? picked : original;
}

interface Shot { action: Attack; unit: Unit; damage: number; counter: number; other: number; splash: number }

/** 同一目标有多支火力时，别浪费还能处理另一目标的射手，也别让能被反击的单位先动。 */
export function combineFire(s: GameState, first: Attack, options: readonly Option[]): Attack {
  if (!first.targetId || first.weapon) return first;
  const target = s.units.find(u => u.id === first.targetId);
  if (!target || sameTeam(s, s.current, target.owner) || s.unitTypes[target.type]?.category !== 'combat') return first;
  const attacks = new Map<string, Attack>();
  const others = new Map<string, { score: number; action: Attack | Extract<Action, { type: 'SIEGE' }> }>();
  for (const c of options) {
    const a = c.action;
    if (c.ignoreRisk || c.score <= 0 || (a.type !== 'ATTACK' && a.type !== 'SIEGE')) continue;
    if (a.type === 'ATTACK' && a.targetId === target.id) {
      if (!a.weapon && !attacks.has(a.unitId)) attacks.set(a.unitId, a);
    } else if (c.score > (others.get(a.unitId)?.score ?? 0)) {
      others.set(a.unitId, { score: c.score, action: a });
    }
  }
  if (attacks.size < 2 || !attacks.has(first.unitId)) return first;
  const shots: Shot[] = [];
  for (const action of attacks.values()) {
    const unit = s.units.find(u => u.id === action.unitId && u.owner === s.current);
    if (!unit || s.unitTypes[unit.type]?.armorFrame) continue;
    const p = previewAttack(s, unit, target);
    if (p.toDefender > 0) shots.push({
      action, unit, damage: p.toDefender, counter: p.toAttacker, splash: p.toSplash,
      other: others.get(unit.id)?.score ?? 0,
    });
  }
  const lead = shots.find(a => a.unit.id === first.unitId);
  if (!lead || shots.length < 2) return first;
  const kills = shots.filter(a => a.damage >= target.hp && a.splash >= lead.splash);
  if (kills.length) {
    // 留出另一发高价值攻击；若没有其他目标，不按账面溢伤打乱原顺序。
    const next = kills.sort((a, b) => a.other - b.other)[0]!;
    if (lead.damage >= target.hp && next.other >= lead.other) return first;
    const result = simulateCombat(s, next.action);
    if (!result.ok || result.state.units.some(u => u.id === target.id && u.hp > 0) ||
        !result.state.units.some(u => u.id === next.unit.id && u.hp >= next.unit.hp)) return first;
    // 溅射可能已消灭备选目标。先确认留出的那发仍有用，再换人收尾。
    const follow = others.get(first.unitId);
    if (lead.damage >= target.hp && (!follow || !simulateCombat(result.state, follow.action).ok)) return first;
    return next.action;
  }
  if (!lead.counter) return first;
  for (const a of shots) {
    if (a === lead || a.counter > 0 || a.damage + lead.damage < target.hp || a.splash < lead.splash) continue;
    const open = simulateCombat(s, a.action);
    if (!open.ok) continue;
    const finish = simulateCombat(open.state, first);
    if (finish.ok && !finish.state.units.some(u => u.id === target.id && u.hp > 0) &&
        [a.unit, lead.unit].every(u => finish.state.units.some(v => v.id === u.id && v.hp >= u.hp))) return a.action;
  }
  return first;
}

/** 两档共享同一出口。确定下一手以后正常重算视野和战况，不强行执行过期的第二手。 */
export function combinedAction(s: GameState, choice: Option, options: readonly Option[],
  offers: Map<string, Offer[]>, rejected: ReadonlySet<string>): Action {
  const a = choice.action;
  if (choice.ignoreRisk) return a;
  if (a.type === 'ATTACK') return combineFire(s, a, options);
  if (a.type === 'RECRUIT' && a.cityId) return counterRecruit(s, a, offers.get(a.cityId) ?? [], rejected);
  return a;
}
