import { hasAbility } from '../abilities.ts';
import type { AbilityApi } from '../ability-hooks.ts';
import { boardIdOf } from '../board.ts';
import { gridLabel } from '../grid-label.ts';
import type { ExpansionHooks, UnitActionOption } from '../expansions.ts';
import { deckOf } from '../naval-carrier.ts';
import { sameTeam, tilesOfUnit, unitInView } from '../query.ts';
import { allLiveUnits, stowedUnitsOfCarrier } from '../stowed-units.ts';
import type { GameState, PlayerId, Unit } from '../types.ts';
import {
  ASCEND, ASCENDED, ASCEND_ATTACK, ASCEND_HP_MIN, ASCEND_HP_PERCENT, ASCEND_NEED, ASCEND_PRICE,
  GATE, SEND, SEND_CAP, SEND_RADIUS, signOf,
} from './data.ts';
import { activeGods, divine, functioning, invocationProblem, near, ordinary, owns, radiusOf, returned, titleOf } from './faith.ts';

const LEDGER = GATE + ':souls';
const USED = GATE + ':rite';
interface Soul {
  id: string;
  type: string;
  owner: PlayerId;
  x: number;
  y: number;
  turn: number;
  /** 生前战绩仅用于减一阶，装备、货舱和任何身份令牌都不复制。 */
  kills: number;
}
function souls(u: Unit) { return (u.custom?.[LEDGER] as Soul[] | undefined) ?? []; }
export function forgetSouls(u: Unit) {
  if (u.custom) delete u.custom[LEDGER];
}
export function pruneSouls(s: GameState, u: Unit) {
  if (u.custom?.[LEDGER]) u.custom[LEDGER] = souls(u).filter((r) => r.turn >= (s.round ?? 1) - 1);
}
function fallen(s: GameState, r: Soul) {
  return s.fallen?.find((f) => f.owner === r.owner && f.type === r.type && f.turn === r.turn && f.x === r.x && f.y === r.y && !f.revived);
}
const AVAILABLE = GATE + ':revivable';
/** 迷雾房不下发敌方阵亡总表。仅向本方报出已见证且仍可复生的目标，结算始终再查真实阵亡表。 */
export function visibleSouls(s: GameState, p: PlayerId): Record<string, unknown> {
  const ids = new Set<string>();
  for (const g of activeGods(s)) {
    if (g.owner !== p) continue;
    for (const r of souls(g)) if (fallen(s, r)) ids.add(r.id);
  }
  return ids.size ? { [AVAILABLE]: [...ids] } : {};
}

export const recordSoul: NonNullable<ExpansionHooks['onUnitKilled']> = ({ state: s, victim }) => {
  const def = s.unitTypes[victim.type];
  if (!def || !ordinary(s, victim) || hasAbility(def, 'hero') || def.cost <= 0 || def.armorFrame) return;
  for (const g of activeGods(s)) {
    const key = owns(s, g, signOf('zonbi')) ? 'zonbi' : owns(s, g, signOf('yomi')) ? 'yomi' : null;
    if (!key || !near(s, g, victim, radiusOf(key))) continue;
    const ally = sameTeam(s, victim.owner, g.owner);
    if ((key === 'yomi' && ally) || (!ally && !unitInView(s, g.owner, victim))) continue;
    const entry: Soul = { id: victim.id, type: victim.type, owner: victim.owner, turn: s.round ?? 1,
      x: victim.x, y: victim.y, kills: victim.kills };
    (g.custom ??= {})[LEDGER] = [...souls(g), entry];
  }
};
/** 移动时踩陷阱、回合交界阵亡时，通用名单按动作前的位置与轮次记账。 */
export const recordFallen: NonNullable<ExpansionHooks['recordFallen']> = ({ state: s, unit, record }) => {
  if (divine(s, unit)) return false;
  for (const g of activeGods(s)) {
    const r = souls(g).find(v => v.id === unit.id);
    if (r) Object.assign(r, record);
  }
  return true;
};
type Offer = {
  option: UnitActionOption;
  execute: (api: AbilityApi) => string | null;
};
const occupied = (u: Unit) => !!(u.cargo?.length || stowedUnitsOfCarrier(u).length || deckOf(u).length);
export const gateUseSpent = (s: GameState, u: Unit) => u.custom?.[USED] === s.turn;
function offers(s: GameState, actor: Unit): Offer[] {
  const owner = actor.owner;
  if (owner !== s.current || !functioning(actor)) return [];
  const send = owns(s, actor, SEND);
  const ascend = owns(s, actor, ASCEND);
  const recruit = owns(s, actor, signOf('yomi'));
  if (!send && !ascend && !recruit && !owns(s, actor, signOf('zonbi'))) return [];
  const result: Offer[] = [];
  const wallet = s.players[owner];
  const wait = gateUseSpent(s, actor) || actor.bornTurn === s.turn;
  function offer(id: string, name: string, price: number, detail: string,
                 problem: string | null, perform: Offer['execute']) {
    const note = problem ?? (wait ? '下个己方回合可用' : wallet.gold < price ? '还差 ' + (price - wallet.gold) + ' 金' : null);
    const option: UnitActionOption = {
      id: 'gate:' + id, label: name + ' · ' + price + ' 金', detail,
      group: send ? '送神' : ascend ? '登神' : recruit ? '黄泉追兵' : '归魂',
      ...(note ? { disabled: true, note } : { confirm: name + '，支付 ' + price + ' 金？' + detail }),
    };
    result.push({ option, execute(api) {
      if (note) return note;
      const reason = perform(api);
      if (reason) return reason;
      wallet.gold -= price;
      (actor.custom ??= {})[USED] = s.turn;
      api.pushLog(s, owner, titleOf(s, actor) + ' · ' + name + '，支付 ' + price + ' 金');
      return null;
    } });
  }

  if (send) {
    for (const g of s.units) {
      if (g.hp <= 0 || !divine(s, g) || !near(s, actor, g, SEND_RADIUS)) continue;
      const own = g.owner === owner;
      if (!own && (sameTeam(s, g.owner, owner) || !unitInView(s, owner, g))) continue;
      offer('send:' + g.id, (own ? '送回己方' : '送走敌方') + titleOf(s, g), Math.min(SEND_CAP, Math.ceil(g.hp)),
        gridLabel(g.x, g.y) + ' · ' + (own ? '不返还造价，下轮可换神。' : '敌神离场。'),
        occupied(g) ? '请先清空载员' : null,
        () => {
          if (own) returned(s, owner);
          s.units = s.units.filter((u) => u.id !== g.id);
          return null;
        });
    }
  } else if (ascend) {
    const gate = invocationProblem(s, owner, ASCEND_NEED);
    for (const u of s.units) {
      if (u.owner !== owner || !ordinary(s, u) || !functioning(u) || !near(s, actor, u, 1)) continue;
      const label = titleOf(s, u) + ' ' + gridLabel(u.x, u.y);
      const base = s.unitTypes[u.type]!;
      const hp = Math.max(ASCEND_HP_MIN, Math.ceil(base.maxHp * ASCEND_HP_PERCENT / 100));
      const gain = '保留原技能，获得飞行、生命 +' + hp + (base.atk > 0 ? '、攻击 +' + ASCEND_ATTACK : '') + '。占用唯一神位。';
      offer('ascend:' + u.id, label + ' 登神', ASCEND_PRICE, gain,
        gate ?? (occupied(u) ? '请先清空载员' : (u.status?.grounded ?? 0) > 0 ? '当前不能升空' : null),
        (api) => {
          const grid = boardIdOf(u);
          for (const p of tilesOfUnit(s, u)) {
            if (api.unitsAt(s, grid, p.x, p.y).some((other) => other.id !== u.id && api.isAirborne(s, other))) {
              return '上空已有单位，先移开再登神';
            }
          }
          u.layer = 'air';
          u.extraAbilities = [...new Set([...(u.extraAbilities ?? []), ASCENDED, 'fly-over'])];
          u.maxHpBonus = (u.maxHpBonus ?? 0) + hp;
          u.hp = Math.min(api.maxHpOf(s, u), u.hp + hp);
          if (base.atk > 0) u.atkBonus = (u.atkBonus ?? 0) + ASCEND_ATTACK;
          return null;
        });
    }
  } else {
    for (const r of souls(actor)) {
      const d = s.unitTypes[r.type];
      const available = s.custom?.[AVAILABLE];
      if (!d || r.turn < (s.round ?? 1) - 1 ||
          (!fallen(s, r) && !(Array.isArray(available) && available.includes(r.id)))) continue;
      const to = recruit ? owner : r.owner;
      if (!s.players[to]) continue;
      offer('raise:' + r.id, (recruit ? '招回' : '复生') + d.name, d.cost,
        (to === owner ? '归入本方' : '仍归原主') + '，满血登场，本轮不能行动。', null,
        (api) => {
          const rec = fallen(s, r);
          if (!rec) return '这名亡者已经归队';
          const born = api.spawnNear(s, to, d.id, actor, recruit ? signOf('yomi') : signOf('zonbi'));
          if (!born) return '神明身边没有可用的落点';
          delete born.summoned;
          born.kills = Math.max(0, r.kills - 1);
          born.hp = api.maxHpOf(s, born);
          rec.revived = true;
          for (const g of allLiveUnits(s)) {
            if (g.custom?.[LEDGER]) g.custom[LEDGER] = souls(g).filter((v) => v.id !== r.id);
          }
          return null;
        });
    }
  }
  return result;
}

export const unitActions: NonNullable<ExpansionHooks['unitActions']> = ({ state, unit, viewer }) =>
  viewer === unit.owner ? offers(state, unit).map((o) => o.option) : [];
export const onUnitAction: NonNullable<ExpansionHooks['onUnitAction']> = ({ state, unit, actionId, api }) => {
  const choice = offers(state, unit).find((o) => o.option.id === actionId);
  return choice ? choice.execute(api) : '神术目标已失效';
};
