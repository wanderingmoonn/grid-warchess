import { boardIdOf, EARTH, idxOn } from '../core/board.ts';
import { approachRange, knownSite, visibleCityFire } from '../core/campaign-defense.ts';
import type { PlayerView } from '../core/fog.ts';
import { gridLabel } from '../core/grid-label.ts';
import { enterMemoScope, exitMemoScope } from '../core/memo.ts';
import { xyOn } from '../core/query.ts';
import {
  canAimAtUnit, canAttack, canMove, canStrike, cityCaptureProblem, cityTiles,
  distBetweenUnits, distToCity, isArmed, isAttackTarget, movePower, previewAttack, reachableTiles, rebuildProblem, sameTeam,
  siegeTargets, visionOf,
} from '../core/rules.ts';
import type { BoardId, City, PlayerId, Unit } from '../core/types.ts';
import { readyUnits } from './board-tactics.ts';

export const groups = { all: '待命', targets: '有目标', relief: '可救城', held: '留守' } as const;
export type UnitGroup = keyof typeof groups;
interface Watch {
  hp: number;
  position: number;
  board: BoardId;
  contacts: Set<string>;
  moved: boolean;
  acted: boolean;
  attacksLeft?: number;
}

function memo<T>(read: () => T): T {
  enterMemoScope();
  try { return read(); }
  finally { exitMemoScope(); }
}

/** 只比较本方当前真实可见的敌兵。标记时已经在附近的敌人不会在下一帧重新触发。 */
function contacts(view: PlayerView, u: Unit, byBoard = new Map<BoardId, Set<number>>()): Set<string> {
  const s = view.state, board = boardIdOf(u), vision = visionOf(s, u);
  let visible = byBoard.get(board);
  if (s.fog && !visible) {
    visible = new Set(view.visibleByBoard[board]);
    byBoard.set(board, visible);
  }
  const found = new Set<string>();
  const radius = isArmed(s, u) ? approachRange(s, u, 0) : 0;
  for (const e of s.units) {
    if (e.hp <= 0 || e.owner === u.owner || boardIdOf(e) !== board ||
        (visible && !visible.has(idxOn(s, board, e.x, e.y)))) continue;
    const distance = distBetweenUnits(s, u, e);
    if ((distance <= vision || (radius && distance <= radius && canStrike(s, u, e))) &&
        !sameTeam(s, u.owner, e.owner)) found.add(e.id);
  }
  return found;
}

function targetsNow(view: PlayerView, me: PlayerId, all: Unit[]): Unit[] {
  const s = view.state, sight = view.confirmedTargets ?? 'cell';
  // 轮巡只关心有无合法目标。先筛掉远处敌军，首个能亮红框的目标即可结束查询。
  const foes = s.units.filter(e => boardIdOf(e) === EARTH && e.hp > 0 && !sameTeam(s, me, e.owner));
  return all.filter(u => {
    if (boardIdOf(u) !== EARTH || !canAttack(u) || !isArmed(s, u)) return false;
    if (siegeTargets(s, u, sight).length) return true;
    const reach = approachRange(s, u, 0);
    return foes.some(e => distBetweenUnits(s, u, e) <= reach && isAttackTarget(s, u, e, sight));
  });
}

type Cell = Pick<Unit, 'x' | 'y'>;
interface Relief { unit: Unit; city: City; rank: number; step?: Cell; target?: Unit }

function describeRelief(r: Relief): string {
  const at = (p: Cell) => gridLabel(p.x, p.y);
  const step = r.step ? '移至 ' + at(r.step) + ' ' : '';
  const goal = r.target ? '攻击 ' + at(r.target) : r.city.ruined ? '重建' : '驻防';
  return at(r.city) + ' 城 · ' + step + goal;
}

/** 用户打开筛选或正在轮巡救城部队时才查路径。每支兵的可达格至多算一次。 */
function possibleRelief(view: PlayerView, me: PlayerId, units: Unit[]): Relief[] {
  const s = view.state;
  const seen = new Set(view.visibleByBoard[EARTH]);
  const sites = s.cities.flatMap(city => {
    if (boardIdOf(city) !== EARTH || city.statsKnown === false) return [];
    if (city.ruined) {
      if (city.formerOwner !== me || !knownSite(view, city, seen)) return [];
      return [{ city, guns: [] as Unit[] }];
    }
    if (city.owner !== me) return [];
    const guns = visibleCityFire(view, me, city, seen, true).map(f => f.unit);
    return city.hp < city.maxHp || guns.length ? [{ city, guns }] : [];
  });
  if (!sites.length) return [];
  const relief: Relief[] = [];
  for (const u of units) {
    if (boardIdOf(u) !== EARTH) continue;
    let reach: Map<number, number> | undefined;
    const moves = () => reach ??= reachableTiles(s, u);
    const speed = canMove(u) ? movePower(s, u) : 0;
    const armed = isArmed(s, u) && canAttack(u);
    const radius = armed && speed > 0 ? approachRange(s, u, speed) : 0;
    const effective = (from: Unit, enemy: Unit) => canStrike(s, from, enemy) && previewAttack(s, from, enemy).toDefender > 0;
    let best: Relief | undefined;
    for (const { city, guns } of sites) {
      const consider = (rank: number, step?: Cell, target?: Unit) => {
        if (!best || best.rank < rank || (best.rank === rank && city.hp < best.city.hp)) {
          best = { unit: u, city, rank, step, target };
        }
      };
      if (city.ruined && !rebuildProblem(s, u, city)) consider(5);
      if (armed && guns.length) {
        const direct = guns.find(e => effective(u, e) && canAimAtUnit(s, me, e, view.confirmedTargets));
        if (direct) consider(4, undefined, direct);
        else if (speed > 0 && guns.some(e => distBetweenUnits(s, u, e) <= radius)) {
          for (const [i, cost] of moves()) {
            const cell = xyOn(s, EARTH, i);
            const moved = { ...u, ...cell, moved: true, moveSpent: (u.moveSpent ?? 0) + cost };
            const target = guns.find(e => effective(moved, e) &&
              canAimAtUnit({ ...s, units: s.units.map(v => v.id === u.id ? moved : v) }, me, e));
            if (target) { consider(3, cell, target); break; }
          }
        }
      }
      const gap = distToCity(u, city);
      if (!gap || gap > speed || cityCaptureProblem(s, u, city)) continue;
      for (const t of cityTiles(city)) {
        if (!moves().has(idxOn(s, EARTH, t.x, t.y))) continue;
        if (city.ruined) {
          if (rebuildProblem(s, { ...u, ...t, moved: true }, city)) continue;
          consider(3, t);
        } else if (s.unitTypes[u.type]?.category === 'combat') consider(guns.length ? 2 : 1, t);
        break;
      }
    }
    if (best) relief.push(best);
  }
  return relief.sort((a, b) => b.rank - a.rank || a.city.hp - b.city.hp);
}

export function boardCounts(units: readonly Unit[]): ReadonlyMap<BoardId, number> {
  const totals = new Map<BoardId, number>();
  for (const unit of units) {
    const board = boardIdOf(unit);
    totals.set(board, (totals.get(board) ?? 0) + 1);
  }
  return totals;
}

function snapshot(view: PlayerView, me: PlayerId, ready: Unit[], marked: ReadonlyMap<string, Watch>) {
  const all = ready.filter(u => !marked.has(u.id)), held = ready.filter(u => marked.has(u.id));
  let targets: Unit[] | undefined, relief: Relief[] | undefined, rescue: Unit[] | undefined;
  const routes = () => relief ??= memo(() => possibleRelief(view, me, all));
  const route = (u: Unit) => routes().find(r => r.unit.id === u.id);
  return {
    all, held, route, counts: boardCounts(all),
    list(group: UnitGroup): Unit[] {
      if (group === 'all') return all;
      if (group === 'held') return held;
      if (group === 'targets') return targets ??= memo(() => targetsNow(view, me, all));
      return rescue ??= routes().map(r => r.unit);
    },
    detail(u: Unit) {
      const match = route(u);
      return match ? describeRelief(match) : '';
    },
  };
}

export type OrderSnapshot = ReturnType<typeof snapshot>;

/** 留守是本地的轮巡偏好，既不发联机指令也不写进存档。当前视图未变时复用同一次查询。 */
export function createUnitOrders() {
  const held = new Map<string, Watch>();
  let source: PlayerView | undefined, seat: PlayerId | undefined, turn: number | undefined;
  let cache: OrderSnapshot | undefined, filter: UnitGroup = 'all', wake = 0;
  const reset = () => {
    held.clear();
    filter = 'all';
    source = undefined;
    seat = undefined;
    turn = undefined;
    cache = undefined;
    wake = 0;
  };
  const read = (view: PlayerView, me: PlayerId): OrderSnapshot => {
    const s = view.state;
    if (seat !== me || turn !== s.turn) reset();
    if (cache && source === view) return cache;
    source = view;
    seat = me;
    turn = s.turn;
    const ready = readyUnits(s, me);
    const byBoard = new Map<BoardId, Set<number>>();
    const units = held.size ? new Map(ready.map(u => [u.id, u])) : undefined;
    for (const [id, w] of held) {
      const u = units?.get(id);
      if (!u || boardIdOf(u) !== w.board || w.position !== idxOn(s, w.board, u.x, u.y) ||
          u.moved !== w.moved || u.acted !== w.acted || u.attacksLeft !== w.attacksLeft) {
        held.delete(id);
        continue;
      }
      const nearby = contacts(view, u, byBoard);
      if (u.hp < w.hp || [...nearby].some(other => !w.contacts.has(other))) {
        held.delete(id);
        wake++;
      } else {
        w.contacts = nearby;
        w.hp = u.hp;
      }
    }
    cache = snapshot(view, me, ready, held);
    if (filter !== 'all' && !cache.list(filter).length) filter = 'all';
    return cache;
  };
  return {
    reset, read,
    get filter() { return filter; },
    choose(group: UnitGroup) { filter = group; },
    takeWake() { const n = wake; wake = 0; return n; },
    toggle(view: PlayerView, me: PlayerId, id: string): boolean {
      const list = read(view, me);
      if (!held.delete(id)) {
        const u = list.all.find(o => o.id === id);
        if (!u) return false;
        const board = boardIdOf(u);
        held.set(id, { board, hp: u.hp, position: idxOn(view.state, board, u.x, u.y), contacts: contacts(view, u),
          moved: u.moved, acted: u.acted, attacksLeft: u.attacksLeft });
      }
      cache = undefined;
      return true;
    },
    release() { held.clear(); cache = undefined; filter = 'all'; },
  };
}
