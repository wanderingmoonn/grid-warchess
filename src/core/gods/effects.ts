import type { AbilityApi } from '../ability-hooks.ts';
import type { ExpansionHooks } from '../expansions.ts';
import { sameTeam } from '../query.ts';
import { allLiveUnits } from '../stowed-units.ts';
import { registerStatuses, type StatusDef } from '../statuses.ts';
import type { GameState, Unit } from '../types.ts';
import { CONFUSION, GATE, MEDICINE_HEAL, PRAYER, PRAYER_HEAL, PRAYER_RADIUS, signOf } from './data.ts';
import { FOG_CITIES, CHIMERA_AGE, activeGods, clearCityLocks, covers, functioning, near, ordinary, owns, radiusOf } from './faith.ts';
import { pruneSouls } from './actions.ts';

const BALANCE = 'gate-balance';
function logStat(_s: GameState, _u: Unit, _val: number, n: number) {
  return n > 0 ? 1 + Math.floor(Math.log2(n)) : n;
}
export const statuses: StatusDef[] = [
  { id: CONFUSION, name: '混乱', summary: '本方回合结束前不能移动、攻击、生产和施技。',
    noDecay: true, locksMove: true, modifyAttacks: () => 0, polarity: 'debuff' },
  { id: BALANCE, name: '均衡', summary: '在毗湿奴附近，生命上限和攻击按对数压缩。离开恢复原尺度，保留伤势。',
    noDecay: true, polarity: 'neutral', modifyAtk: logStat, modifyMaxHp: logStat },
];
registerStatuses(statuses, GATE);

type Before = { hp: number; cap: number; shown: number; limited: number };
/** 始终以进场前的血量为锚点。来回跨边界且没受伤时逐点还原，杜绝靠取整回血。 */
export function syncBalance(s: GameState, api: AbilityApi, off = false): void {
  const gods = off ? [] : activeGods(s).filter(g => owns(s, g, signOf('vishnu')));
  if (!gods.length && !s.custom?.[BALANCE]) return;
  if (gods.length) (s.custom ??= {})[BALANCE] = true;
  else if (s.custom) delete s.custom[BALANCE];
  const onMap = new Set(s.units);
  for (const u of allLiveUnits(s)) {
    const before = u.statusData?.[BALANCE] as Before | undefined;
    const inside = gods.length && onMap.has(u) && ordinary(s, u) && gods.some(g => near(s, g, u, radiusOf('vishnu')));
    if (!before && !inside) continue;
    if (before && inside && u.status?.[BALANCE]) continue;
    if (before) {
      if (u.status) delete u.status[BALANCE];
      delete u.statusData![BALANCE];
      const fraction = before.hp / before.cap + (u.hp - before.shown) / before.limited;
      const cap = api.maxHpOf(s, u);
      u.hp = Math.min(cap, Math.max(1, Math.round(cap * fraction)));
    }
    if (inside) {
      const cap = api.maxHpOf(s, u);
      const hp = u.hp;
      (u.status ??= {})[BALANCE] = 1;
      const limited = api.maxHpOf(s, u);
      const shown = Math.max(1, Math.min(limited, Math.ceil(hp * limited / cap)));
      u.hp = shown;
      (u.statusData ??= {})[BALANCE] = { hp, cap, shown, limited };
    }
  }
}

const SILVER = GATE + ':extra-shot';
/** 普通攻击在第一击时锁定总次数。失去银手只扣尚未消费的那一击，重返范围不重置。 */
function syncSilver(s: GameState, off = false) {
  if (s.custom?.[SILVER] !== s.turn) return;
  for (const u of s.units) {
    if (u.owner !== s.current || u.custom?.[SILVER] !== s.turn || !u.attacksLeft || u.acted) continue;
    if (off || !ordinary(s, u) || !covers(s, 'nuada', u)) {
      delete u.custom[SILVER];
      if (--u.attacksLeft === 0) u.acted = true;
    }
  }
}
export const syncAuras: NonNullable<ExpansionHooks['afterAction']> = ({ state, previous, action, api }) => {
  // 首次开火时才分配次数。天生连射的单位先打、后入圈，不能被扣掉本来就有的那一发。
  if (action.type === 'ATTACK' || action.type === 'SIEGE') {
    const before = previous.units.find(u => u.id === action.unitId);
    if (before && before.attacksLeft === undefined && ordinary(previous, before) && covers(previous, 'nuada', before)) {
      const u = state.units.find(v => v.id === before.id);
      if (u?.attacksLeft && !u.acted) {
        (u.custom ??= {})[SILVER] = state.turn;
        (state.custom ??= {})[SILVER] = state.turn;
      }
    }
  }
  syncBalance(state, api);
  syncSilver(state);
};
function clearConfusion(u: Unit): void {
  if (u.status) delete u.status[CONFUSION];
  if (u.statusData) delete u.statusData[CONFUSION];
}
export const stopRites: NonNullable<ExpansionHooks['onRuleDisabled']> = ({ state, api }) => {
  syncBalance(state, api, true);
  syncSilver(state, true);
  if (state.custom) delete state.custom[FOG_CITIES];
  for (const u of allLiveUnits(state)) clearConfusion(u);
};

export const onTurnStart: NonNullable<ExpansionHooks['onTurnStart']> = ({ state: s, player, api }) => {
  syncBalance(s, api);
  for (const u of s.units) {
    if (u.owner !== player) continue;
    pruneSouls(s, u);
    if (!functioning(u)) continue;
    const prayer = owns(s, u, PRAYER);
    if (!prayer && !owns(s, u, signOf('medicine'))) continue;
    const radius = prayer ? PRAYER_RADIUS : radiusOf('medicine');
    const hurt = s.units.filter(v => v !== u && ordinary(s, v) && v.hp > 0 && sameTeam(s, v.owner, player)
      && near(s, u, v, radius) && v.hp < api.maxHpOf(s, v) && api.canBeHealed(s, v));
    if (prayer && hurt.length > 1) {
      const gap = (v: Unit) => api.maxHpOf(s, v) - v.hp;
      hurt.sort((a, b) => gap(b) - gap(a));
      hurt.length = 1;
    }
    for (const v of hurt) v.hp = Math.min(api.maxHpOf(s, v), v.hp + (prayer ? PRAYER_HEAL : MEDICINE_HEAL));
  }
};
export const onTurnEnd: NonNullable<ExpansionHooks['onTurnEnd']> = ({ state: s, player }) => {
  for (const u of allLiveUnits(s)) {
    if (u.owner !== player) continue;
    if (u.status?.[CONFUSION]) clearConfusion(u);
    if (u.custom) delete u.custom[SILVER];
    if (owns(s, u, signOf('chimera'))) (u.custom ??= {})[CHIMERA_AGE] = Number(u.custom?.[CHIMERA_AGE] ?? 0) + 1;
  }
  clearCityLocks(s, player);
};
