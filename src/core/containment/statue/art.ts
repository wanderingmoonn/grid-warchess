/**
 * 雕像 · 美术（2026-12-17）。
 *
 * 作者 16:20 定：
 *   · **粉末雨击杀** → 沿用死者贴图（有美术）；死者**没有美术** → 走随机；
 *   · **其他方式上场** → 从「非建筑美术池」**随机**挑一个；
 *   · 池子：**按开着的扩展包过滤**、**排除会动的美术**、**不限人形**；
 *   · **每次复活重抽**；变黑白（全灰，渲染层处理）。
 *
 * 数据放 `unit.custom['statue:artId']`：渲染时（angled-board）优先用它。
 */
import type { GameState, Unit } from '../../types.ts';
import { unitSourceIdOf } from '../../expansions.ts';

/** custom 键：这个雕像的美术 id */
export const STATUE_ART_KEY = 'statue:artId';

/** 雕像的美术 id（没有返回 undefined）。 */
export function statueArtOf(u: Unit): string | undefined {
  const id = (u.custom as Record<string, unknown> | undefined)?.[STATUE_ART_KEY];
  return typeof id === 'string' && id.length > 0 ? id : undefined;
}

/** 把一个美术 id 写到单位上。 */
export function setStatueArt(u: Unit, artId: string): void {
  u.custom = { ...(u.custom ?? {}), [STATUE_ART_KEY]: artId };
}

/**
 * 死者的美术：**查具体单位**（单位级的 `*:artId` 自定义美术键，如 statue:artId / wax:artId）；
 * 单位没有 → 看兵种 def.artId（复用别的兵种美术）；都没有 → undefined（走随机）。
 *
 * 2026-12-17 用户：粉末雨把增殖蜡像变成雕像后，新雕像没有美术——蜡像没有自己的兵种美术，
 * 而旧代码最后 `return victim.type` 把「兵种 id」当美术（'wax-effigy' 没画师）→ 新雕像找不到画师。
 * 修：**不再拿兵种 id 当美术**（除非 UI 注入的 hasArt 说它有画师）。
 */
export function victimArtOf(s: GameState, victim: Unit): string | undefined {
  // ① 具体单位的美术（custom 里任意 *:artId 键）
  const own = unitArtOf(victim);
  if (own) return own;
  // ② 兵种的美术（def.artId 仅在它有画师时有效——由 UI 注入判断；没有注入时保守地检查是否是「无画师兵种」）
  const def = s.unitTypes[victim.type];
  if (def?.artId) return def.artId;
  // 兵种 id 本身就是美术（如民兵 'militia' 有画师）→ 可沿用；**没有画师的兵种 id（如 'wax-effigy'）不当作美术**
  if (hasArtImpl ? hasArtImpl(victim.type) : true) return victim.type;
  return undefined;
}

/** 单位级美术：查 custom 里所有 `*:artId` 键（statue:artId / wax:artId / 未来别的）。 */
export function unitArtOf(u: Unit): string | undefined {
  const c = (u.custom ?? {}) as Record<string, unknown>;
  for (const k of Object.keys(c)) {
    if (k.endsWith(':artId') && typeof c[k] === 'string' && (c[k] as string).length > 0) return c[k] as string;
  }
  return undefined;
}

/** 是否有专属画师（UI 注入：hasAngledUnitArt）。没注入时视为“有”。 */
let hasArtImpl: ((artId: string) => boolean) | null = null;
export function registerHasUnitArt(fn: ((artId: string) => boolean) | null): void {
  hasArtImpl = fn;
}

/**
 * 随机抽一个非建筑美术 id（池：开着的扩展包 + 排除动画 + 不限人形）。
 *
 * `artPool(state)` 由 UI 层注入（美术表在 UI 侧；核心不 import UI）。
 * 返回 null = 池空。
 */
let poolImpl: ((state: GameState) => string[]) | null = null;
export function registerStatueArtPool(fn: ((state: GameState) => string[]) | null): void {
  poolImpl = fn;
}

export function pickRandomStatueArt(state: GameState, salt: number): string | null {
  if (!poolImpl) return null;
  const pool = poolImpl(state);
  if (pool.length === 0) return null;
  // 和 rules 的 hashPick 同一个算法（state.seed + turn + salt）——不推进 seed、回放一致
  const h =
    Math.imul(state.seed ^ 0x9e3779b9, 2654435761) ^
    Math.imul(state.turn + 1, 40503) ^
    Math.imul(salt + 1, 2246822519);
  return pool[Math.abs(h) % pool.length] ?? null;
}

/**
 * 给新雕像定美术：优先沿用死者的；否则随机。
 * `salt` 用雕像的 id 的哈希之类（确定、回放一致）。
 */
export function assignStatueArt(s: GameState, spawned: Unit, victim?: Unit): void {
  let art: string | undefined;
  if (victim) art = victimArtOf(s, victim);
  // 没有（或死者无美术）→ 随机
  if (!art) {
    const r = pickRandomStatueArt(s, hashStr(spawned.id + ':' + s.turn));
    if (r) art = r;
  }
  if (art) setStatueArt(spawned, art);
}

function hashStr(x: string): number {
  let h = 2166136261;
  for (let i = 0; i < x.length; i++) {
    h ^= x.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

/** 这个兵种属于哪个包（给 UI 的池子过滤用，便于测试）。 */
export function unitPackOf(id: string): string | null {
  return unitSourceIdOf(id);
}
