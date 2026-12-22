/**
 * 恐怖老人 · 「复苏」+ 「回归」（2026-12-17）。
 *
 *   · 「复苏」：被杀死时，在**口袋次元**里**满血复活**。
 *     挂在 `onUnitKilled`（死亡钩子）或能力 `onDeath`：用 `api.spawn(owner, ELDER, x, y, POCKET)`。
 *   · 「回归」：在**口袋次元里没有敌人**的时候，回地球任意一个陆地格子。
 *     （ELDER_HOOKS.onTurnStart 里做：isInPocket && 无敌人 → 找地球空地。）
 */
import type { GameState, Unit } from '../../types.ts';
import type { KillCtx } from '../../expansions.ts';
import { boardOf, EARTH } from '../../board.ts';
import { ELDER } from './data.ts';
import { ensurePocket, freePocketSpots, isInPocket, POCKET_BOARD } from './pocket.ts';

/**
 * 「复苏」：被杀死时 → 在口袋次元满血复活（同主人）。
 * 在 `onUnitKilled` 钩子里调用：`victim` 已经不在 s.units 里（先 filter 再喊钩子）。
 * 口袋次元不建就先 ensurePocket。
 */
export function reviveInPocket(c: Pick<KillCtx, 'state' | 'victim' | 'api'>): boolean {
  const { state, victim, api } = c;
  if (victim.type !== ELDER) return false;
  ensurePocket(state);
  const spots = freePocketSpots(state);
  if (spots.length === 0) return false;
  // 挑一个空格（按 hashPick 随机，或第一个）——这里用第一个（确定性）
  const spot = spots[0]!;
  api.spawn(state, victim.owner, ELDER, spot.x, spot.y, POCKET_BOARD);
  api.pushLog(state, victim.owner, '恐怖老人的躯体在口袋里重新凝成。', true);
  return true;
}

/** 这个恐怖老人能不能回归（在口袋次元里、且口袋里没有敌人）。 */
export function canReturnToEarth(s: GameState, me: Unit): boolean {
  if (!isInPocket(me)) return false;
  const foes = s.units.some((u) => u.id !== me.id && u.hp > 0 && isInPocket(u) && u.owner !== me.owner);
  return !foes;
}

/**
 * 回归：把单位放回地球某格（给定坐标）。返回是否成功（那格能站）。
 * 全图**找一个能站的陆地格子**。
 *
 * 2026-12-22 用户：以前从 (0,0) 按行扫、返回**第一个**能站的格 → 每次都从同一个角落出现。
 * 现在把所有能站的格收集起来，用 `hashPick` 从种子里**随机挑一个**（规则层不许 Math.random，
 * 确定性随机保证回放/联机一致）。
 */
export function returnToEarth(
  s: GameState,
  me: Unit,
  canStand: (s: GameState, x: number, y: number, type: string) => boolean,
  hashPick?: (s: GameState, salt: number, n: number) => number,
): { x: number; y: number } | null {
  const earth = boardOf(s, EARTH);
  const cand: Array<{ x: number; y: number }> = [];
  for (let y = 0; y < earth.h; y++) {
    for (let x = 0; x < earth.w; x++) {
      if (canStand(s, x, y, me.type)) cand.push({ x, y });
    }
  }
  if (cand.length === 0) return null;
  // 没传 hashPick（老调用/测试）→ 退回第一个，保持向后兼容
  if (!hashPick) return cand[0]!;
  // 用种子里派生随机：盐里带上单位 id 长度与回合，避免每次都同一格
  const salt = (me.id.length * 131 + me.x * 31 + me.y * 7) ^ ((s.turn + 1) * 65599);
  return cand[hashPick(s, salt, cand.length)] ?? cand[0]!;
}
