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


/* ══════════════════════════════════════════════════════════════════
 * 2026-12-20 追加（用户）：
 *   · 「愈杀愈强」：对同一目标每攻击一次，下一次基础攻击力翻倍；换目标回基础。
 *     → `custom['slender:rage'] = { target: id, hits: n }`；翻倍 = 2^n（n = 对该目标已打次数）。
 *   · 「无视」：对同一目标打了很多次它还是不掉血（一点血都没掉）→ 列入
 *     `custom['slender:ignore'] = [目标 id…]`：就算它还活着也不再追杀（名单里跳过它）。
 *   这些是「当前正在追的第一个目标」的状态；换目标时重置。
 * ══════════════════════════════════════════════════════════════════ */

/** 无视名单键 */
export const SLENDER_IGNORE_KEY = 'slender:ignore';
/** 翻倍记录键：`{ target: id, hits: 已打次数, hpAt: 上次看到目标血量, zeroHits: 连续0伤害次数 }` */
export const SLENDER_RAGE_KEY = 'slender:rage';

export interface SlenderRage {
  target: string;
  hits: number;
  /** 连续打了很多次目标还是一点血没掉（= 不掉血） */
  zeroHits: number;
}

/** 无视名单（永远不再追杀的目标 id） */
export function ignoreListOf(u: Unit): string[] {
  const raw = (u.custom as Record<string, unknown> | undefined)?.[SLENDER_IGNORE_KEY];
  if (!Array.isArray(raw)) return [];
  return raw.filter((x): x is string => typeof x === 'string' && x.length > 0);
}

/** 添进无视名单（幂等） */
export function addIgnored(u: Unit, id: string): void {
  if (!id) return;
  const cur = ignoreListOf(u);
  if (cur.includes(id)) return;
  u.custom = { ...(u.custom ?? {}), [SLENDER_IGNORE_KEY]: [...cur, id] };
}

/** 这个目标是不是已被无视 */
export function isIgnored(u: Unit, id: string): boolean {
  return ignoreListOf(u).includes(id);
}

/** 读翻倍记录（没有返回 null） */
export function rageOf(u: Unit): SlenderRage | null {
  const r = (u.custom as Record<string, unknown> | undefined)?.[SLENDER_RAGE_KEY] as SlenderRage | undefined;
  if (!r || typeof r !== 'object' || typeof r.target !== 'string') return null;
  return { target: r.target, hits: Number(r.hits) || 0, zeroHits: Number(r.zeroHits) || 0 };
}

export function setRage(u: Unit, r: SlenderRage | null): void {
  const c: Record<string, unknown> = { ...(u.custom ?? {}) };
  if (!r) delete c[SLENDER_RAGE_KEY];
  else c[SLENDER_RAGE_KEY] = r;
  u.custom = c;
}

/** 对 targetId 的当前基础攻击力倍率：2^hits（未记录 / 换了目标 → 1） */
export function rageMulFor(u: Unit, targetId: string | null | undefined): number {
  const r = rageOf(u);
  if (!r || !targetId || r.target !== targetId) return 1;
  return Math.pow(2, Math.max(0, r.hits));
}

/** 打目标还掉不掉血：连续多少次“0 伤害”就列入无视（作者没给数，先取 8） */
export const IGNORE_ZERO_HITS = 8;

/**
 * 记一次对目标的出手：`dealt` 是这刀实际打掉的伤害（0 = 一点血没掉）。
 *   · 同一个目标 → 继续累加 hits；换目标 → 重置成 1 次（倍率回 1 × 2 = 2 之前？——
 *     翻倍从“下一次”开始：本次打完 hits+1，下次打就是 2^hits）；
 *   · 伤害为 0 → zeroHits + 1；打掉血 → zeroHits 清零；
 *   · zeroHits 达到 `IGNORE_ZERO_HITS` → 目标列入无视名单，翻倍记录清掉。
 * 返回是否把目标列进了无视名单。
 */
export function recordStrikeOnSlender(u: Unit, targetId: string, dealt: number): boolean {
  let r = rageOf(u);
  if (!r || r.target !== targetId) r = { target: targetId, hits: 0, zeroHits: 0 };
  r = { ...r, hits: r.hits + 1, zeroHits: dealt > 0 ? 0 : r.zeroHits + 1 };
  setRage(u, r);
  if (r.zeroHits >= IGNORE_ZERO_HITS) {
    addIgnored(u, targetId);
    setRage(u, null);
    return true;
  }
  return false;
}

/** 换目标时：翻倍记录清零（回到基础攻击力）。 */
export function resetRage(u: Unit): void {
  if (rageOf(u)) setRage(u, null);
}

/** 第一个「还活着、且没有被列入无视」的目标（同图）。没有 → null。 */
export function firstWantedTarget(s: GameState, u: Unit): Unit | null {
  const real = pickLiveState(s, u);
  const myBoard = boardIdOf(u);
  const ignored = new Set(ignoreListOf(u));
  for (const id of targetsOf(u)) {
    if (ignored.has(id)) continue;
    const t = real.units.find((x) => x.id === id && x.hp > 0 && boardIdOf(x) === myBoard);
    if (t) return t;
  }
  return null;
}

/** 当前目标变了没有：如果 rage 记的目标不是现在的第一个想打的目标 → 清零并返回 true。 */
export function syncRageWithTarget(u: Unit, currentTargetId: string | null): boolean {
  const r = rageOf(u);
  if (!r) return false;
  if (r.target !== currentTargetId) {
    setRage(u, null);
    return true;
  }
  return false;
}
