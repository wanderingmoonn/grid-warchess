import type { Action, City, GameState, PlayerId } from './types.ts';
import { boardIdOf, boardOf } from './board.ts';
import { isActiveCity, sameTeam, cityTiles } from './rules.ts';
import { playerView, type PlayerView } from './fog.ts';
import { campaignTime } from './campaign-time.ts';
import { gridLabel } from './grid-label.ts';

export type MomentType = 'loss' | 'breach' | 'capture' | 'result';
export interface BattleMoment {
  kind: MomentType;
  step: number;
  round: number;
  turn: number;
  time?: string;
  title: string;
  detail: string;
}

function inSight(view: PlayerView, city: City) {
  if (view.state.fog === false) return true;
  const id = boardIdOf(city);
  const seen = new Set(view.visibleByBoard[id] ?? []);
  const { w } = boardOf(view.state, id);
  return cityTiles(city).some(t => seen.has(t.y * w + t.x));
}

/** 战报和局部回放不取雾外城的实时归属、耐久和接管时间。 */
export function battleIntel(view: PlayerView, me: PlayerId): GameState {
  const s = view.state;
  if (!s.fog) return s;
  const cities = s.cities.filter(c => c.owner === me || inSight(view, c));
  return cities.length === s.cities.length ? s : { ...s, cities };
}

/**
 * 每个被接受的动作比较前后状态。城市被攻破和重新入驻可能发生在同一轮。
 * 只有发生变化才投影视野。只保留能分享的短句，不保存隐藏单位或敌军路线。
 */
export function battleMoments(before: GameState, after: GameState, action: Action, me: PlayerId, step: number): BattleMoment[] {
  const events: BattleMoment[] = [];
  let prior: PlayerView | undefined, next: PlayerView | undefined;
  function visibleCity(a: City, b: City): boolean {
    return a.owner === me || b.owner === me || inSight(prior ??= playerView(before, me), a) ||
      inSight(next ??= playerView(after, me), b);
  }
  function actor(): string {
    if (!('unitId' in action)) return action.type === 'END_TURN' ? '回合结算' : '';
    const v = prior ??= playerView(before, me);
    const u = v.state.units.find(t => t.id === action.unitId);
    if (!u) return '';
    return (sameTeam(before, u.owner, me) ? '我方' : '敌方') +
      (before.unitTypes[u.type]?.name ?? '部队') + ' ' + gridLabel(u.x, u.y);
  }
  function push(kind: MomentType, title: string, detail: string) {
    events.push({ kind, title, detail, step, time: campaignTime(before), turn: before.turn, round: before.round ?? before.turn });
  }
  for (let i = 0; i < before.cities.length; i++) {
    const a = before.cities[i]!;
    const b = after.cities[i]?.id === a.id ? after.cities[i] : after.cities.find(c => c.id === a.id);
    if (!b || (a.owner === b.owner && a.ruined === b.ruined)) continue;
    if (!visibleCity(a, b)) continue;
    const loc = gridLabel(a.x, a.y);
    if (isActiveCity(a) && (a.owner !== b.owner || !isActiveCity(b))) {
      const mine = a.owner && sameTeam(before, a.owner, me);
      push(mine ? 'loss' : 'breach', (mine ? '失城' : '破城') + ' · ' + loc, actor() || '城防被攻破');
    }
    if (isActiveCity(b) && (!isActiveCity(a) || a.owner !== b.owner)) {
      const who = b.owner && sameTeam(after, b.owner, me) ? '我方' : '敌方';
      push('capture', who + '接管 · ' + loc, actor() || '城址已重建');
    }
  }
  if (!before.winner && after.winner) {
    const won = sameTeam(after, after.winner, me);
    const last = events.at(-1);
    push('result', won ? '胜利' : '失败', last?.title ?? (actor() || '对局结束'));
  }
  return events;
}
