import { EARTH, boardIdOf, boardOf, idxOn } from './board.ts';
import { supportsFortifiedRebuild } from './config.ts';
import type { PlayerView } from './fog.ts';
import { gridLabel } from './grid-label.ts';
import {
  attacksPerTurn, canSiegeAt, cityTiles, damageToCity, incomeOf, isActiveCity, isArmed,
  rebuildCost, rebuiltCityHp, sameTeam, underConstruction,
} from './rules.ts';
import type { City, GameState, PlayerId, Unit } from './types.ts';

export interface CityBudget {
  label: string;
  ruined: boolean;
  damaged: boolean;
  gold: number;
  income: number;
  loss: number;
  cost: number;
  /** 负数为重建缺口。已失守只算手里的钱，尚未失守则加上下一轮其余收入。 */
  balance: number;
}

export interface RebuildPreview {
  cost: number;
  balance: number;
  hp: number;
  maxHp: number;
  fire: { x: number; y: number; label: string; damage: number }[];
  fog: boolean;
}

export function canPreviewDefense(s: GameState, me: PlayerId | null): boolean {
  return me !== null && s.current === me && supportsFortifiedRebuild(s.config) && !s.winner && !s.showAll;
}

/** 视图可能保留旧城的完整对象。与入城路线一样，四角看清后才读废墟的属性。 */
function knownSite(view: PlayerView, city: City, seen: Set<number>): boolean {
  return boardIdOf(city) === EARTH && city.statsKnown !== false &&
    (!view.state.fog || cityTiles(city).every(t => seen.has(idxOn(view.state, EARTH, t.x, t.y))));
}

/**
 * 只拿已知城防选择预算对象。优先本方刚失守的城址，其次是耐久占比最低的城，同等时先选本城。
 * 升级会同时改变重建费和产金，须用升级后的城防再算一次，不重新选择警示对象。
 */
export function cityBudget(view: PlayerView, me: PlayerId, preferred?: City, upgrade?: City): CityBudget | undefined {
  const s = view.state;
  if (!canPreviewDefense(s, me)) return;
  const seen = new Set(view.visibleByBoard[EARTH]);
  let home: City | undefined;
  for (const c of s.cities) {
    if (boardIdOf(c) !== EARTH) continue;
    if (c.ruined && c.formerOwner === me && knownSite(view, c, seen)) {
      home = c;
      break;
    }
    if (c.owner !== me || !isActiveCity(c) || c.statsKnown === false) continue;
    if (!home || c.hp * home.maxHp < home.hp * c.maxHp ||
        (c.id === preferred?.id && c.hp * home.maxHp === home.hp * c.maxHp)) home = c;
  }
  if (!home || (!preferred && !home.ruined && home.hp === home.maxHp)) return;
  const gold = s.players[me].gold;
  const city = upgrade?.id === home.id ? upgrade : home;
  const cost = rebuildCost(city);
  const common = { label: gridLabel(home.x, home.y), gold, cost, damaged: home.hp < home.maxHp };
  if (home.ruined) return { ...common, ruined: true, income: 0, loss: 0, balance: gold - cost };

  // 用规则的产金钩子重算，包含封港、矿区分流等修正。只读视图，不试走、不复制整盘。
  const before = upgrade ? { ...s, cities: s.cities.map(c => c.id === upgrade.id ? upgrade : c) } : s;
  const after = { ...before, cities: before.cities.map(c => c.id === city.id ?
    { ...c, owner: null, ruined: true, hp: 0 } : c) };
  const income = incomeOf(after, me);
  return { ...common, ruined: false, income, loss: incomeOf(before, me) - income, balance: gold + income - cost };
}

/** 玩家提示和电脑掩护用同一份视野、同一套城墙占地及单发伤害规则。 */
export function visibleCityFire(
  view: PlayerView, me: PlayerId, site: City,
  seen: ReadonlySet<number> = new Set(view.visibleByBoard[EARTH]),
): { unit: Unit; damage: number }[] {
  const s = view.state;
  const hp = rebuiltCityHp(s, site, me);
  const city = { ...site, owner: me, ruined: false, hp, formerOwner: undefined };
  const ready = { ...s, cities: s.cities.map(c => c.id === site.id ? city : c) };
  const tiles = cityTiles(city);
  const fire: { unit: Unit; damage: number }[] = [];
  for (const u of s.units) {
    if (u.hp <= 0 || boardIdOf(u) !== EARTH || sameTeam(s, me, u.owner) ||
        (s.fog && !seen.has(idxOn(s, EARTH, u.x, u.y))) || underConstruction(u) || !isArmed(s, u)) continue;
    const attacker = { ...u, acted: false, moved: false, attacksLeft: attacksPerTurn(s, u) };
    if (!attacker.attacksLeft || !tiles.some(t => canSiegeAt(ready, attacker, city, t.x, t.y))) continue;
    const damage = damageToCity(attacker, city, ready);
    if (damage <= 0) continue;
    fire.push({ unit: u, damage });
  }
  return fire;
}

/** 只估算眼前敌人从当前格各打一次的直击伤害。上轮已出手不影响下轮覆盖。 */
export function rebuildPreview(view: PlayerView, me: PlayerId, site: City): RebuildPreview | undefined {
  const s = view.state;
  if (!canPreviewDefense(s, me)) return;
  const seen = new Set(view.visibleByBoard[EARTH]);
  if (!knownSite(view, site, seen) || !site.ruined) return;
  const cost = rebuildCost(site);
  const hp = rebuiltCityHp(s, site, me);
  const fire = visibleCityFire(view, me, site, seen).map(({ unit: u, damage }) => ({
    x: u.x, y: u.y, label: s.unitTypes[u.type]!.name + ' ' + gridLabel(u.x, u.y), damage,
  }));
  fire.sort((a, b) => b.damage - a.damage);
  const fog = s.fog && seen.size < boardOf(s, EARTH).tiles.length;
  return { cost, balance: s.players[me].gold - cost, hp, maxHp: site.maxHp, fire, fog };
}
