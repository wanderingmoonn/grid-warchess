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
  ASCEND, ASCENDED, ASCEND_POWER, ASCEND_PREFIX, ASCEND_NEED, ASCEND_PRICE, ascensionGain,
  GATE, SEND, SEND_CAP, SEND_RADIUS, signOf,
} from './data.ts';
import { activeGods, divine, faith, faithOf, functioning, invocationProblem, near, ordinary, owns, radiusOf, returned, titleOf } from './faith.ts';
import { releaseBalance } from './balance.ts';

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
export const recordFallen: NonNullable<ExpansionHooks['recordFallen']> = ({ state: s, unit, record, action }) => {
  // 献祭与遣散一样不留下可复生的亡者。
  if (action.type === 'UNIT_ACTION' && action.actionId.startsWith(ASCEND_PREFIX)) return false;
  if (divine(s, unit)) return false;
  for (const g of activeGods(s)) {
    const r = souls(g).find(v => v.id === unit.id);
    if (r) Object.assign(r, record);
  }
  return true;
};
type Offer = {
  option: UnitActionOption;
  soul?: Soul;
  execute: (api: AbilityApi, targetIds?: string[]) => string | null;
};
export const occupied = (u: Unit) => !!(u.cargo?.length || stowedUnitsOfCarrier(u).length || deckOf(u).length);
/** 只限制原兵与台的距离。供奉者按全场实际贡献筛选，界面与结算共用。 */
export function ascensionSources(s: GameState, actor: Unit, chosen: Unit) {
  const sources: { unit: Unit; points: number }[] = [];
  for (const unit of s.units) {
    if (unit.owner !== actor.owner || unit.id === actor.id || unit.id === chosen.id) continue;
    const points = faithOf(s, unit);
    if (points && !divine(s, unit) && !occupied(unit)) sources.push({ unit, points });
  }
  return sources;
}

function ascendUnit(s: GameState, actor: Unit, u: Unit, api: AbilityApi, targetIds?: string[]): string | null {
  if (!Array.isArray(targetIds) || !targetIds.length) return '请先选择要献祭的己方信仰来源';
  if (targetIds.length > s.units.length) return '献祭名单无效';
  const ids = new Set(targetIds);
  if (ids.size !== targetIds.length) return '不能重复献祭';
  const eligible = new Set(ascensionSources(s, actor, u).map(v => v.unit.id));
  if (targetIds.some(id => !eligible.has(id))) return '献祭对象已失效，请重新选择';
  const grid = boardIdOf(u);
  for (const p of tilesOfUnit(s, u)) {
    if (api.unitsAt(s, grid, p.x, p.y).some(other => other.id !== u.id && !ids.has(other.id) && api.isAirborne(s, other))) {
      return '上空已有单位，先移开再登神';
    }
  }
  const before = faith(s, actor.owner);
  const remaining = s.units.filter(v => !ids.has(v.id));
  if (s.units.length - remaining.length !== ids.size) return '献祭名单无效';
  // 门槛已按献祭前的信仰检查。只移除指定单位，不走击杀、返金或招魂流程。
  s.units = remaining;
  const loss = before - faith(s, actor.owner);
  const gain = ascensionGain(loss);
  releaseBalance(s, u, api);
  u.layer = 'air';
  u.extraAbilities = [...new Set([...(u.extraAbilities ?? []), ASCENDED, 'fly-over'])];
  (u.custom ??= {})[ASCEND_POWER] = loss;
  u.maxHpBonus = (u.maxHpBonus ?? 0) + gain.hp;
  u.hp = Math.min(api.maxHpOf(s, u), u.hp + gain.hp);
  u.atkBonus = (u.atkBonus ?? 0) + gain.atk;
  api.pushLog(s, actor.owner, `献祭 ${ids.size} 个信仰来源 · 信仰 ${before} → ${before - loss} · 生命 +${gain.hp} 攻击 +${gain.atk} 移动 +${gain.move} 射程 +${gain.range}`);
  return null;
}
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
                 problem: string | null, perform: Offer['execute'], soul?: Soul) {
    const note = problem ?? (wait ? '下个己方回合可用' : wallet.gold < price ? '还差 ' + (price - wallet.gold) + ' 金' : null);
    const option: UnitActionOption = {
      id: 'gate:' + id, label: name + ' · ' + price + ' 金', detail,
      group: send ? '送神' : ascend ? '登神' : recruit ? '黄泉追兵' : '归魂',
      ...(note ? { disabled: true, note } : { confirm: name + '，支付 ' + price + ' 金？' + detail }),
    };
    result.push({ option, soul, execute(api, targetIds) {
      if (note) return note;
      const reason = perform(api, targetIds);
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
      offer('ascend:' + u.id, label + ' 登神', ASCEND_PRICE, '下一步选择献祭对象。保留原技能，获得飞行和永久强化，占用唯一神位。',
        gate ?? (occupied(u) ? '请先清空载员' : (u.status?.grounded ?? 0) > 0 ? '当前不能升空' : null),
        (api, targetIds) => ascendUnit(s, actor, u, api, targetIds));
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
        }, r);
    }
  }
  return result;
}

/** AI 从同一份有效菜单读取原主和兵种，魂名记录不进入公开操作选项。 */
export function raiseOptions(s: GameState, actor: Unit) {
  return offers(s, actor).flatMap(({ option, soul }) =>
    soul && !option.disabled ? [{ actionId: option.id, soul }] : []);
}
export const unitActions: NonNullable<ExpansionHooks['unitActions']> = ({ state, unit, viewer }) =>
  viewer === unit.owner ? offers(state, unit).map((o) => o.option) : [];
export const onUnitAction: NonNullable<ExpansionHooks['onUnitAction']> = ({ state, unit, actionId, targetIds, api }) => {
  const choice = offers(state, unit).find((o) => o.option.id === actionId);
  return choice ? choice.execute(api, targetIds) : '神术目标已失效';
};
