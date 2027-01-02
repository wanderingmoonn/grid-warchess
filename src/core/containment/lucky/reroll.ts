/**
 * 「幸运儿」随机重抽（`reroll`，2026-12-25；2026-12-25 晚改成「动作后置校验」）。
 *
 * 作者口径（见 `docs/PLAN-CONTAINMENT-R4-2026-12-21.md` §9.7）：
 *   敌人 AI 抽出的动作，若让敌人**靠近幸运儿 / 让幸运儿掉血 / 让幸运儿进敌人视野 /
 *   让幸运儿进敌人射程** → 换下一个随机数重抽；不执行被否定的动作；只看一步；
 *   每回合最多 1000 次。
 *
 * 落点：**动作后置校验**（核心 `ai-action.ts` 的 `aiNextCheckedAction`）。
 * 核心 AI（v1 / v3 / v4 / v5）、单兵 AI 接管层、空壳 AI 吐出来的动作，都经过同一个函数：
 *   · 核心问本文件注册的钩子（`veto-hook.ts` 的 `luckyActionVeto`）「这个动作能不能要」；
 *   · 本文件用 `candidateVetoed` 判：四种被否见下；返回 true → 核心**不执行**这个动作、
 *     **推进一次随机种子**（`s.seed = nextRandom(s.seed).seed`）、把动作记进 `rejected`、让 AI 重抽。
 *   · 返回 false → 放行。
 *
 * 四种被否的情况（从**动作本身**算，只看一步）：
 *   1. `MOVE` 走完离幸运儿更近；
 *   2. `MOVE` 走完幸运儿**新**进这个单位的视野（本来就看得到的不算）；
 *   3. `MOVE` 走完幸运儿**新**进这个单位的射程（本来就够得着的不算）；
 *   4. 攻击 / 技能 / 设备等以幸运儿为目标（「让幸运儿掉血」）——「不可选」那条（`abilities.ts` 的
 *      `canAttackTarget`）已经挡掉「多目标时选它当主目标」，这里把能打到它的都否掉。
 *
 * 每回合预算：一个回合里被否的动作加起来最多 1000 次；用完了就照常接受（放行）。
 * 由收容包的 `onTurnStart` 钩子清零（`LUCKY_HOOKS` → `luckyRerollOnTurnStart`）。
 */
import type { Action, GameState, PlayerId, Unit } from '../../types.ts';
import { boardIdOf } from '../../board.ts';
import { setRollVeto, type RollVetoCtx } from '../../rng.ts';
import { askBeforeRandomEvent } from '../../random-event-hook.ts';
import { containmentCanStrike, containmentSeesTarget } from '../common/strike-hook.ts';
import { registerLuckyActionVeto } from './veto-hook.ts';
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
 * 动作后置校验钩子（由 `registerLuckyActionVeto` 注册到核心）：核心每吐一个动作问一次。
 *
 * 返回 true = 这个动作不能要（核心会：不执行 + 推进种子 + 记 rejected + 重抽）。
 * 没有敌方幸运儿 / 动作不被否 / 预算用完 → 返回 false（放行）。
 */
function vetoLuckyAction(s: GameState, a: Action, me: PlayerId): boolean {
  const player = s.current ?? me;
  // 场上没有「对这位敌人来说」的幸运儿 → 放行
  if (luckyEnemiesOf(s, player).length === 0) return false;
  if (!candidateVetoed(s, a)) return false;
  // 本回合预算用完 → 放行（照常接受）
  if (rerollsLeft <= 0) return false;
  rerollsUsed += 1;
  rerollsLeft -= 1;
  return true;
}

/* 收容包加载时把口子注册到核心（核心不认识幸运儿，只负责问一句） */
registerLuckyActionVeto(vetoLuckyAction);

/** 收容包钩子入口：新回合开始 → 重抽预算清零 */
export function luckyRerollOnTurnStart(_s: GameState): void {
  resetLuckyRerollBudget();
}

/* ════════════════════════════════════════════════════════════════════
 * 随机事件重抽（2027-01-02 幸运儿 × 雷暴）—— 走核心的 `setRollVeto`。
 *
 * 语义：某条带概率的随机事件（`ctx.event`，比如雷暴 `tag: 'thunder'`）掷骰
 * **命中**时，如果这次事件会伤到带「幸运儿」的单位（由能力自己的
 * `beforeRandomEvent` 钩子判）→ 扣掉该单位本回合的随机事件重抽预算、返回 true
 * （核心 `roll` 换一个种子重抽），直到不命中或命中但没人受伤。
 *
 * 预算按**单位自己的回合数（`seatTurn`）**算：同一单位同一 seatTurn 内最多
 * `LUCKY_REROLL_MAX` 次，seatTurn 一变自动重新算起（不依赖各扩展 onTurnStart 的先后）。
 * 拿满后返回 false（放行、照常命中），和动作重抽的「到上限就放行」同一个口径。
 * ════════════════════════════════════════════════════════════════════ */

/**
 * 每个 `GameState` 实例 → （unitId → 这个 seatTurn 上已用次数）。
 * 用 WeakMap 按 state 分桶：不同对局（包括测试里每次 fresh 出的新局）互不串账；
 * 同一局的续存状态（applyAction 每次克隆 state）在克隆里会丢——这是已知的轻折中：
 * 克隆后预算从头算起（同一局面里直接调掷骰不会克隆，所以雷暴这种同步调用不受影响）。
 */
const eventRerolls = new WeakMap<GameState, Map<string, { seatTurn: number; used: number }>>();
function rerollBucket(s: GameState): Map<string, { seatTurn: number; used: number }> {
  let m = eventRerolls.get(s);
  if (!m) {
    m = new Map();
    eventRerolls.set(s, m);
  }
  return m;
}

/** 这个单位在它当前的自己的回合里还能重抽几次（诊断/测试用） */
export function luckyEventRerollsLeft(s: GameState, unit: Unit): number {
  const st = s.seatTurn?.[unit.owner] ?? 0;
  const rec = rerollBucket(s).get(unit.id);
  if (!rec || rec.seatTurn !== st) return LUCKY_REROLL_MAX;
  return Math.max(0, LUCKY_REROLL_MAX - rec.used);
}

/** 清掉某个局里的随机事件重抽记录（测试用 / 状态清空时） */
export function resetLuckyEventRerolls(s: GameState): void {
  eventRerolls.delete(s);
}

/**
 * 核心的全局随机拦截器（`setRollVeto`）：
 *   · 不认识的随机数（没带 `ctx.event` 或 `tag` 不是走这条的）→ 放行 false；
 *   · 抽到的数 `>= chance`（这次没命中）→ 放行 false（没劈中，不用问任何人）；
 *   · 抽到的数 `< chance`（这次命中）→ 拿 `event` 去问 `units` 身上能力的
 *     `beforeRandomEvent` 钩子：有人说「会伤到我」→ 这个单位本回合的随机事件
 *     重抽预算 −1、返回 true（核心换种子重抽）；预算用完 / 没人受伤 → 放行 false。
 */
function vetoRandomEvent(ctx: RollVetoCtx): boolean {
  const event = ctx.event;
  if (!event || ctx.tag !== 'thunder') return false;
  const chance = event.chance;
  if (chance === undefined || chance <= 0) return false;
  if (ctx.value >= chance) return false; // 没命中
  const state = event.state;
  const units = event.units;
  const api = event.api;
  if (!state || !units || units.length === 0 || !api) return false;
  if (!askBeforeRandomEvent({ state, units, event, api })) return false; // 没人受伤
  /* 会受伤：谁受伤扣谁的预算（钩子对每个单位单独判，这里逐个问一遍） */
  for (const u of units) {
    if (u.hp <= 0) continue;
    const hurts = askBeforeRandomEvent({ state, units: [u], event, api });
    if (!hurts) continue;
    const st = state.seatTurn?.[u.owner] ?? 0;
    const bucket = rerollBucket(state);
    const rec = bucket.get(u.id);
    if (!rec || rec.seatTurn !== st) {
      if (LUCKY_REROLL_MAX <= 0) continue; // 预算 0 = 直接放行
      bucket.set(u.id, { seatTurn: st, used: 1 });
      return true;
    }
    if (rec.used >= LUCKY_REROLL_MAX) continue; // 预算用完：放行（这个单位不再重抽）
    rec.used += 1;
    return true;
  }
  return false;
}

/* 收容包加载时把随机拦截器注册到核心（全仓唯一挂点） */
setRollVeto(vetoRandomEvent);
