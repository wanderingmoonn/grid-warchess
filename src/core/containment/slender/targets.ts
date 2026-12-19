/**
 * 瘦长鬼影 · 记仇名单（2026-12-19）。
 *
 * 口径（作者）：
 *   · 被看到的单位 → **追加到名单末尾**（按被看到的顺序排队）；
 *   · 多个目标 → **按被看到的顺序追杀，先看到的先死**；
 *   · 目标死了/没了 → 从名单里划掉；
 *   · 名单空了 → 「踱步」。
 *
 * 存 `unit.custom['slender:targets'] = string[]`（单位 id 数组，顺序 = 被看到的顺序）。
 */
import type { GameState, Unit } from '../../types.ts';
import { boardIdOf } from '../../board.ts';

/** custom 键 */
export const SLENDER_TARGETS_KEY = 'slender:targets';

/** 读名单（去掉重复，保序） */
export function targetsOf(u: Unit): string[] {
  const raw = (u.custom as Record<string, unknown> | undefined)?.[SLENDER_TARGETS_KEY];
  if (!Array.isArray(raw)) return [];
  const out: string[] = [];
  for (const id of raw) {
    if (typeof id === 'string' && id && !out.includes(id)) out.push(id);
  }
  return out;
}

/** 写名单（空数组 = 删掉这个键，保持 custom 干净） */
export function setTargets(u: Unit, ids: string[]): void {
  const c: Record<string, unknown> = { ...(u.custom ?? {}) };
  if (ids.length === 0) delete c[SLENDER_TARGETS_KEY];
  else c[SLENDER_TARGETS_KEY] = [...ids];
  u.custom = c;
}

/** 把新看到的单位追加到名单末尾（已经记着的不重复加）；返回是否新增。 */
export function pushTargets(u: Unit, ids: string[]): boolean {
  const cur = targetsOf(u);
  let added = false;
  for (const id of ids) {
    if (!id || cur.includes(id)) continue;
    cur.push(id);
    added = true;
  }
  if (added) setTargets(u, cur);
  return added;
}

/** 从名单里划掉（死掉/没了的目标） */
export function removeTarget(u: Unit, id: string): void {
  const cur = targetsOf(u);
  const next = cur.filter((x) => x !== id);
  if (next.length !== cur.length) setTargets(u, next);
}

/*
 * 2026-12-19（实跑踩到）：AI 的 `c.state` 是**雾图投影（克隆）**，被裁掉了看不见的敌人——
 * 瘦长鬼影自己的视野只有 1，投影里根本看不到名单上的目标。所以「名单里谁还活着」
 * 必须去**真局**查。容器里没现成的真局钩子，就零依赖注入一个：`slender/hooks.ts` 的
 * `rememberRealState` 在回合开始时记下最近一次真局（onTurnStart 拿到的 state 就是真局）。
 */
let lastRealState: GameState | null = null;
/** 记下最近一次真局（hooks 的 onTurnStart / 测试直接调）。 */
export function rememberRealState(s: GameState): void {
  lastRealState = s;
}
/**
 * 真正局：在「传入的 s」和「记下的最近一次真局」两者里，挑**能找到名单里第一个活目标**的那个。
 *   · AI 的 `c.state` 是雾图投影（克隆）——瘦长鬼影视野只有 1，投影里看不见远处的目标
 *     → 传入的 s 里找不到 → 用记下的真局；
 *   · 测试/直接调用传的是真局 → 传入的 s 里能找到 → 就用它（不会被旧真局带偏）。
 */
export function pickLiveState(s: GameState, u: Unit): GameState {
  const myBoard = boardIdOf(u);
  const ids = targetsOf(u);
  const has = (st: GameState | null): boolean =>
    !!st && ids.some((id) => st.units.some((x) => x.id === id && x.hp > 0 && boardIdOf(x) === myBoard));
  if (has(s)) return s;
  if (lastRealState && has(lastRealState)) return lastRealState;
  return s;
}

/** 找出名单里第一个还活着的目标单位对象（同图）。没有 → null。 */
export function firstAliveTarget(s: GameState, u: Unit): Unit | null {
  const real = pickLiveState(s, u);
  const myBoard = boardIdOf(u);
  const ids = targetsOf(u);
  for (const id of ids) {
    const t = real.units.find((x) => x.id === id && x.hp > 0 && boardIdOf(x) === myBoard);
    if (t) return t;
  }
  return null;
}

/** 把名单里已经死了/不在的划掉（每回合开始调一次）。 */
export function pruneTargets(s: GameState, u: Unit): void {
  const real = pickLiveState(s, u);
  const myBoard = boardIdOf(u);
  const ids = targetsOf(u);
  if (ids.length === 0) return;
  const alive = ids.filter((id) =>
    real.units.some((x) => x.id === id && x.hp > 0 && boardIdOf(x) === myBoard),
  );
  if (alive.length !== ids.length) setTargets(u, alive);
}

/** 到「当前第一个目标」的曼哈顿距离；没有目标返回 null。 */
export function distToFirstTarget(s: GameState, u: Unit): number | null {
  const t = firstAliveTarget(s, u);
  if (!t) return null;
  return Math.abs(t.x - u.x) + Math.abs(t.y - u.y);
}

/** 距离加成：每离目标 3 格 +1，不封顶（作者定）。没有目标 = 0。 */
export function strideBonus(distance: number | null): number {
  if (distance === null || !Number.isFinite(distance)) return 0;
  return Math.floor(Math.max(0, distance) / 3);
}
