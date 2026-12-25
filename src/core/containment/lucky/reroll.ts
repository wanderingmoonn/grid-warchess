/**
 * 「幸运儿」随机重抽（`reroll`，2026-12-25）。
 *
 * 作者口径（见 `docs/PLAN-CONTAINMENT-R4-2026-12-21.md` §9.7）：
 *   敌人 AI 抽出的候选动作，若让敌人**靠近幸运儿 / 让幸运儿掉血 / 让幸运儿进敌人视野 /
 *   让幸运儿进敌人射程** → 换下一个随机数重抽；不执行被否定的动作；只看一步；
 *   每回合最多 1000 次。
 *
 * **逻辑全在这个收容包文件里**；核心只开了一个口子（`reroll-hook.ts`，核心 AI 在挑候选时问它）：
 *   · 核心 AI 在「从一小组咬得很紧的候选里挑一个」之前问这个钩子；
 *   · 这里把候选过一遍 `candidateVetoed`，**被否的剔掉**，再从剩下的里用 `hashPick`
 *     （rng 唯一入口的 hash 那一路）重抽——等于「换下一个随机数重抽」；
 *   · 返回「选中的那个动作」；没被否 / 没有敌方幸运儿 / 预算用完 → 返回 null，
 *     核心照旧用 `aiNoise` 抽（结果一个数都不变）。
 *
 * 口径里「每回合最多 1000 次」：这里按「被否掉的候选个数」计预算（一回合被否的候选
 * 加起来到 1000 个就不再重抽）；`onTurnStart`（收容包的钩子）把预算清零。
 *
 * 四种被否的情况（从**候选动作本身**算，只看一步）：
 *   1. `MOVE` 走完离幸运儿更近；
 *   2. `MOVE` 走完幸运儿**新**进这个单位的视野（本来就看得到的不算）；
 *   3. `MOVE` 走完幸运儿**新**进这个单位的射程（本来就够得着的不算）；
 *   4. 攻击 / 技能 / 设备等以幸运儿为目标（「让幸运儿掉血」）——「不可选」那条（`abilities.ts` 的
 *      `canAttackTarget`）已经挡掉「多目标时选它当主目标」，这里把能打到它的都否掉。
 *
 * 每回合预算：一个回合里所有被否的候选加起来最多 1000 次；用完了就照常接受。
 * 由收容包的 `onTurnStart` 钩子清零（`LUCKY_HOOKS` → `luckyRerollOnTurnStart`）。
 */
import type { Action, GameState, PlayerId, Unit } from '../../types.ts';
import { hashPick } from '../../rng.ts';
import { boardIdOf } from '../../board.ts';
import { containmentCanStrike, containmentSeesTarget } from '../common/strike-hook.ts';
import { registerLuckyRerollPick } from './reroll-hook.ts';
import { findLuckyCarriers, hasLucky } from './index.ts';

/** 每回合最多重抽几次（作者 2026-12-25 定：1000 次） */
export const LUCKY_REROLL_MAX = 1000;

/** 同队判断（由收容包注入核心 `sameTeam`；缺省只认 owner 相等） */
let coreSameTeamRef: ((s: GameState, a: PlayerId, b: PlayerId) => boolean) | null = null;
export function setLuckySameTeam(fn: (s: GameState, a: PlayerId, b: PlayerId) => boolean): void {
  coreSameTeamRef = fn;
}
function defaultSameTeam(s: GameState, a: PlayerId, b: PlayerId): boolean {
  return coreSameTeamRef ? coreSameTeamRef(s, a, b) : a === b;
}

/** 本回合预算：还剩几次、已用几次 */
let rerollsLeft = LUCKY_REROLL_MAX;
let rerollsUsed = 0;

/** 每回合开始（或测试里手动）把重抽预算清零 */
export function resetLuckyRerollBudget(): void {
  rerollsLeft = LUCKY_REROLL_MAX;
  rerollsUsed = 0;
}

/** 本回合还能重抽几次（诊断/测试） */
export function luckyRerollsLeft(): number {
  return rerollsLeft;
}

/** 本回合已经重抽了几次 */
export function luckyRerollsUsed(): number {
  return rerollsUsed;
}

/** 这个动作是哪个单位做的（没有具体单位 → null） */
function actorOfAction(s: GameState, a: Action): Unit | null {
  if (!('unitId' in a) || typeof a.unitId !== 'string') return null;
  return s.units.find((u) => u.id === a.unitId && u.hp > 0) ?? null;
}

/** 带着幸运儿的单位里，和 `enemyOwner` **不同队**的那些（不同队才算"敌人要躲的幸运儿"） */
function luckyEnemiesOf(s: GameState, enemyOwner: PlayerId): Unit[] {
  return findLuckyCarriers(s).filter((l) => l.owner !== enemyOwner && !defaultSameTeam(s, l.owner, enemyOwner));
}

function manhattan(a: { x: number; y: number }, b: { x: number; y: number }): number {
  return Math.abs(a.x - b.x) + Math.abs(a.y - b.y);
}

/**
 * 这个候选动作会不会让幸运儿被靠近 / 掉血 / 进视野 / 进射程。
 * `actor` = 做动作的单位（没有就按动作的 unitId 找）。
 */
export function candidateVetoed(s: GameState, a: Action, actor?: Unit | null): boolean {
  const u = actor ?? actorOfAction(s, a);
  if (!u) return false;
  const foes = luckyEnemiesOf(s, u.owner);
  if (foes.length === 0) return false; // 幸运儿不在敌人对面（同队）→ 不管
  if (a.type === 'MOVE') {
    const from = { x: u.x, y: u.y };
    const to = { x: a.x, y: a.y };
    const boardOfU = boardIdOf(u);
    for (const l of foes) {
      const onSameBoard = boardIdOf(l) === boardOfU;
      if (!onSameBoard) continue;
      // ① 靠近：走完离幸运儿更近
      if (manhattan(to, { x: l.x, y: l.y }) < manhattan(from, { x: l.x, y: l.y })) return true;
      // ② 进视野 / ③ 进射程：**新**进入才否。本来就已经看得见 / 够得着的不算
      //    （那不是"让它进视野/射程"，它早就进去了）——否则敌人只要没走远，任何走位都会被否。
      const moved: Unit = { ...u, x: to.x, y: to.y };
      const seesBefore = containmentSeesTarget(s, u, l) === true;
      const seesAfter = containmentSeesTarget(s, moved, l) === true;
      if (!seesBefore && seesAfter) return true;
      const strikesBefore = containmentCanStrike(s, u, l) === true;
      const strikesAfter = containmentCanStrike(s, moved, l) === true;
      if (!strikesBefore && strikesAfter) return true;
    }
    return false;
  }
  // ④ 让幸运儿掉血：攻击 / 技能 / 设备等以幸运儿为目标，或落点落在幸运儿身上
  if (a.type === 'ATTACK') {
    const t = s.units.find((v) => v.id === a.targetId);
    if (t && foes.some((l) => l.id === t.id)) return true;
    if (a.x !== undefined && a.y !== undefined) {
      if (foes.some((l) => boardIdOf(l) === boardIdOf(u) && l.x === a.x && l.y === a.y)) return true;
    }
    return false;
  }
  if (a.type === 'HERO_SKILL') {
    if (a.targetX !== undefined && a.targetY !== undefined) {
      const board = a.targetBoard ?? boardIdOf(u);
      if (foes.some((l) => boardIdOf(l) === board && l.x === a.targetX && l.y === a.targetY)) return true;
    }
    return false;
  }
  if (a.type === 'USE_DEVICE') {
    if (a.targetId) {
      const t = s.units.find((v) => v.id === a.targetId);
      if (t && foes.some((l) => l.id === t.id)) return true;
    }
    if (a.x !== undefined && a.y !== undefined) {
      if (foes.some((l) => boardIdOf(l) === boardIdOf(u) && l.x === a.x && l.y === a.y)) return true;
    }
    return false;
  }
  return false;
}

/** 本局现在有没有带着幸运儿的单位 */
export function hasLuckyOnBoard(s: GameState): boolean {
  return s.units.some((u) => u.hp > 0 && hasLucky(u));
}

/**
 * 核心 AI 的候选重抽口子（由 `registerLuckyReroll` 注册到 `ai.ts`）。
 *
 * 核心把当场候选的动作（`actions`，`n` 个）和这一手轮到谁（`me`）丢进来；
 * 这里筛掉会被否的候选，再从剩下的里用 `hashPick` 重抽，返回「选第几个」。
 * **没有敌方幸运儿 / 没被否 / 预算用完 → 返回 null**，核心照旧用 `aiNoise` 抽。
 */
function pickLuckyReroll(s: GameState, actions: Action[], me: PlayerId): Action | null {
  if (actions.length === 0) return null;
  const player = s.current ?? me;
  // 场上没有「对这位敌人来说」的幸运儿 → 一个都不剔，返回 null（核心照旧）
  if (luckyEnemiesOf(s, player).length === 0) return null;
  const kept = actions.filter((a) => !candidateVetoed(s, a));
  const vetoed = actions.length - kept.length;
  if (vetoed === 0) return null; // 没被否 → 不替代，让核心自己抽
  if (rerollsLeft <= 0) return null; // 本回合预算用完 → 照常接受
  // 被否的剔完了：以「从 N 个候选中挑一个」的尺子重抽（`hashPick`，同一个 rng 入口）
  const idx = hashPick(s, 0x10c4 + rerollsUsed, kept.length);
  rerollsUsed += vetoed;
  rerollsLeft = Math.max(0, rerollsLeft - vetoed);
  return kept[idx] ?? null;
}

/* 收容包加载时把口子注册到核心 AI（核心不认识幸运儿，只负责整组问一句） */
registerLuckyRerollPick(pickLuckyReroll);

/** 收容包钩子入口：新回合开始 → 重抽预算清零 */
export function luckyRerollOnTurnStart(_s: GameState): void {
  resetLuckyRerollBudget();
}
