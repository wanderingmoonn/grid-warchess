/**
 * 恐怖老人 · 主动技能「捕猎」（2026-12-17）。
 *
 * 口径（作者 13:42 / 13:46 定）：
 *   · 半径 **2**；残血阈值 **50%**（当前血量 / 最大血量 < 0.5）；**不分敌我**；**冷却 3 回合**；
 *   · 把半径内达标的单位**拖进口袋次元**（随机落点，`hashPick`）；
 *   · 冷却存放在 `unit.custom['elder:huntCd']`（剩余冷却回合；每回合 -1）。
 *
 * 触发在 ELDER_HOOKS.onTurnStart：冷却 0 + 有达标猎物 → 释放（单兵 AI 只提移动/攻击）。
 */
import type { GameState, Unit } from '../../types.ts';
import { sameTeam } from '../../query.ts';
import { ensurePocket, freePocketSpots, POCKET_BOARD } from './pocket.ts';
import { askDisplaceGate, notifyDisplaced } from '../common/displace-hook.ts';
import { ELDER_HUNT } from './data.ts';

/** 捕猎半径 */
export const HUNT_RADIUS = 2;
/** 残血阈值（< 50%） */
export const HUNT_THRESHOLD = 0.5;
/** 冷却回合数 */
export const HUNT_COOLDOWN = 3;
/** 冷却存放键 */
export const HUNT_CD_KEY = 'elder:huntCd';

const dist = (a: { x: number; y: number }, b: { x: number; y: number }): number =>
  Math.abs(a.x - b.x) + Math.abs(a.y - b.y);

/** 现在剩余冷却回合（0 = 可用） */
export function huntCooldownOf(u: Unit): number {
  const n = (u.custom as Record<string, unknown> | undefined)?.[HUNT_CD_KEY];
  return typeof n === 'number' ? n : 0;
}

/** 设置冷却 */
export function setHuntCooldown(u: Unit, n: number): void {
  u.custom = { ...(u.custom ?? {}), [HUNT_CD_KEY]: n };
}

/** 这个单位是不是「达到残血阈值」的猎物（残血 = 当前血/最大血 < 50%）。 */
export function isHuntPrey(s: GameState, u: Unit): boolean {
  if (u.hp <= 0) return false;
  const def = s.unitTypes[u.type];
  const max = def?.maxHp ?? 0;
  if (max <= 0) return false;
  return u.hp / max < HUNT_THRESHOLD;
}

/**
 * 半径 2 内的猎物（不分敌我；同一张图；在地球或任何图上都算——只要和老人同图）。
 */
export function huntPreyOf(s: GameState, elder: Unit): Unit[] {
  const myBoard = elder.board ?? 'earth';
  return s.units.filter(
    (u) =>
      u.id !== elder.id &&
      u.hp > 0 &&
      (u.board ?? 'earth') === myBoard &&
      // 同席同类（另一只恐怖老人）不是猎物：同类同席不互打（2026-12-19）
      !sameTeam(s, u.owner, elder.owner) &&
      dist(u, elder) <= HUNT_RADIUS &&
      isHuntPrey(s, u),
  );
}

/** AI: 冷却好了且有猎物 → 捕猎。返回捕到的猎物列表（空 = 没放）。 */
export function tryHunt(s: GameState, elder: Unit, api: { hashPick: (s: GameState, salt: number, n: number) => number }): Unit[] {
  if (huntCooldownOf(elder) > 0) return [];
  const prey = huntPreyOf(s, elder);
  if (prey.length === 0) return [];
  ensurePocket(s);
  const caught: Unit[] = [];
  for (const p of prey) {
    const spots = freePocketSpots(s);
    if (spots.length === 0) break;
    const idx = api.hashPick(s, (s.turn + 1) * 131 + (p.id.length ^ 7), spots.length);
    const spot = spots[idx % spots.length]!;
    // 强制位移前先问目标身上的「位移裁决」：孽蜥的「空间抗性」深度够就能留在原地
    const to = { board: POCKET_BOARD, x: spot.x, y: spot.y };
    if (askDisplaceGate({ state: s, target: p, source: elder, sourceAbility: ELDER_HUNT, to }) === true) continue;
    p.board = POCKET_BOARD;
    p.x = spot.x;
    p.y = spot.y;
    notifyDisplaced({ state: s, target: p, source: elder, sourceAbility: ELDER_HUNT, to });
    caught.push(p);
  }
  setHuntCooldown(elder, HUNT_COOLDOWN);
  return caught;
}
