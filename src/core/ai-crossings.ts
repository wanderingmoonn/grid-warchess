import { boardIdOf, EARTH } from './board.ts';
import { isNaval } from './naval.ts';
import { bridgeAt, bridgePositions, canLayBridgeDeck, isBridgeDef } from './bridges.ts';
import { CONFIG } from './config.ts';
import { memoByState, memoTable } from './memo.ts';
import { sameTeam, tileAtOn, xyOn } from './query.ts';
import { canPay } from './resources.ts';
import {
  attackableTargets, cityAt, crossesWater, distance, isArmed, movePower, recruitResCost,
  searchMovement, siegeTargets, underConstruction, unitInLayerOn, unitLayer, utype,
} from './rules.ts';
import type { TacticalMap } from './ai-tactics.ts';
import type { Action, BoardId, GameState, PlayerId, Unit } from './types.ts';

type Point = { x: number; y: number };

/**
 * 旧局面的单位桥会在生成玩家视图时落成中立桥。保留本轮确实看到的敌方桥编号，
 * 仅在视图中同编号的桥面仍可见时参考。普通施工已经落定，不追溯历史建造者。
 */
export function seenEnemyBridges(s: GameState, me: PlayerId): ReadonlySet<string> {
  const ids = new Set<string>();
  for (const k of s.memory[me]?.known ?? []) {
    if (k.seenAt !== s.turn || !isBridgeDef(s.unitTypes[k.type])) continue;
    const u = s.units.find((u) => u.id === k.id);
    if (u && !sameTeam(s, u.owner, me)) ids.add(k.id);
  }
  return ids;
}

/**
 * 完工桥已经是中立设施，城距不能说明谁要过桥。工兵选址和火力选靶共用
 * 同一个判断，只读该席位的视野。计划中的渡口、桥上友军、正在接桥的工程队优先。
 */
export function shouldCutCrossing(
  view: GameState, me: PlayerId, board: BoardId, at: Point, crossing: Point | null,
  enemyDeck = false,
): boolean {
  if (crossing && distance(crossing, at) <= 3) return false;
  const table = memoTable<Map<string, boolean>>('ai-cut-crossing');
  const cache = table && memoByState(table, view, () => new Map<string, boolean>());
  const key = me + ':' + board + ':' + at.x + ',' + at.y + (enemyDeck ? ':enemy' : '');
  const known = cache?.get(key);
  if (known !== undefined) return known;
  let threatened = enemyDeck;
  for (const u of view.units) {
    if (u.hp <= 0 || boardIdOf(u) !== board) continue;
    const d = distance(u, at);
    if (sameTeam(view, u.owner, me)) {
      if (d === 0 || (u.acted && d <= CONFIG.buildRange + 2 &&
          utype(view, u.type).builds?.some((id) => isBridgeDef(view.unitTypes[id])))) {
        threatened = false;
        break;
      }
      continue;
    }
    // 舰船、飞机、能独自涉水的单位和固定炮台不靠桥推进。
    if (threatened || d > 4) continue;
    const def = utype(view, u.type);
    if (def.move > 0 && d <= def.move + 1 && !isNaval(def) && !crossesWater(def) &&
        unitLayer(view, u) === 'ground' && isArmed(view, u)) threatened = true;
  }
  cache?.set(key, threatened);
  return threatened;
}

/** 施工中的桥还在单位表，完工桥在地块上。地图原生通路不占建造预算。 */
export function bridgeCount(view: GameState, me: PlayerId, board: BoardId): number {
  const table = memoTable<number>('ai-bridge-count:' + board + ':' + me);
  const count = () => view.units.filter((u) =>
    u.owner === me && boardIdOf(u) === board && isBridgeDef(utype(view, u.type))).length +
    bridgePositions(view, board).filter(({ bridge }) =>
      bridge.source === 'built' || bridge.source === 'memory').length;
  return table ? memoByState(table, view, count) : count();
}

/** 沿用候选动作已有的试算，含装甲武器、移动折损等规则。 */
export function ineffectiveBridgeShot(before: GameState, after: GameState, a: Action): boolean {
  if (a.type !== 'ATTACK' || a.x === undefined || a.y === undefined) return false;
  const board = boardIdOf(before.units.find((u) => u.id === a.unitId));
  const old = bridgeAt(tileAtOn(before, board, a.x, a.y));
  if (old?.source !== 'built' || old.id !== a.targetId) return false;
  const next = bridgeAt(tileAtOn(after, board, a.x, a.y));
  return next?.source === 'built' && next.id === old.id && next.hp >= old.hp;
}

/**
 * 只在过河计划受阻时腾一个落脚点。移动规则允许穿过友军，searchMovement
 * 的前驱表包含被友军占住的终点，返回值只含真正能停下的格子。
 * 若工兵自己就能接近渡口，或占位者正在接战，不另派让路动作。
 */
export function yieldBridgeApproach(
  view: GameState, mine: Unit[], site: Point, tactical: TacticalMap, claimed: ReadonlySet<string>,
): Action | null {
  const me = view.current;
  const tile = tileAtOn(view, EARTH, site.x, site.y);
  if (!tile || bridgeAt(tile) || unitInLayerOn(view, EARTH, site.x, site.y)) return null;
  let worker: Unit | undefined;
  for (const u of mine) {
    if (u.acted || u.moved || u.stranded || boardIdOf(u) !== EARTH || claimed.has(u.id) || underConstruction(u)) continue;
    const def = utype(view, u.type);
    if (!def.builds?.some((id) => {
      const b = view.unitTypes[id];
      return isBridgeDef(b) && b.era <= def.era && canLayBridgeDeck(b, tile) &&
        canPay(view.players[me], recruitResCost(view, me, b));
    })) continue;
    if (!worker || distance(u, site) < distance(worker, site)) worker = u;
  }
  if (!worker) return null;
  const gap = distance(worker, site);
  if (gap <= CONFIG.buildRange || gap > CONFIG.buildRange + movePower(view, worker) + 1) return null;
  const paths = new Map<number, number>();
  const open = searchMovement(view, worker, paths);
  const at = (i: number) => xyOn(view, EARTH, i);
  for (const i of open.keys()) if (distance(at(i), site) < gap) return null;

  const posts = [...paths.keys()].map(at).filter((p) => distance(p, site) < gap)
    .sort((a, b) => distance(a, site) - distance(b, site));
  // 内圈也可能没有空位。沿可达的友军落脚点向外找，先让最外层挪一步。
  // 每次只下达一个可执行的动作，下一步重新读取实际占位。
  const visited = new Set<string>();
  for (const p of posts) {
    const guard = unitInLayerOn(view, EARTH, p.x, p.y);
    if (!guard || guard.owner !== me || visited.has(guard.id) || guard.moved || guard.acted || claimed.has(guard.id) ||
        utype(view, guard.type).category !== 'combat' || cityAt(view, p.x, p.y) ||
        view.mineSites?.some((m) => m.x === p.x && m.y === p.y) ||
        attackableTargets(view, guard).length || siegeTargets(view, guard).length) continue;
    visited.add(guard.id);
    const adjacent = new Map<number, number>();
    const free = searchMovement(view, guard, adjacent);
    for (const i of free.keys()) {
      const dest = at(i);
      if (distance(dest, site) < gap || cityAt(view, dest.x, dest.y) ||
          tactical.exposure({ ...guard, ...dest, moved: true }).damage) continue;
      return { type: 'MOVE', unitId: guard.id, ...dest };
    }
    for (const i of adjacent.keys()) {
      if (free.has(i)) continue;
      const next = at(i);
      if (distance(next, site) > distance(p, site) && distance(next, site) <= gap + CONFIG.buildRange &&
          !tactical.exposure({ ...guard, ...next, moved: true }).damage) posts.push(next);
    }
  }
  return null;
}
