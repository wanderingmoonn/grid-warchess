/**
 * 增殖蜡像 · 美术（2026-12-17）。
 *
 * 作者 16:41 定：
 *   · 思路同雕像：**借用已有美术资源** + 上「蜡色」（橙黄）；
 *   · **增殖**（复制自己）→ 新蜡像用**相同**的美术贴图；
 *   · **同化** → 新蜡像用**被同化的单位**的美术贴图；
 *   · **其他情况** → 随机一个美术贴图（池 = **所有非建筑**，**可以是动图**）。
 *
 * 数据放 `unit.custom['wax:artId']`；渲染时（angled-board）优先用它；蜡色在 UI 用 filter 调。
 */
import type { GameState, Unit } from '../../types.ts';

/** custom 键：这只蜡像的美术 id */
export const WAX_ART_KEY = 'wax:artId';

/** 蜡像的美术 id（没有返回 undefined） */
export function waxArtOf(u: Unit): string | undefined {
  const id = (u.custom as Record<string, unknown> | undefined)?.[WAX_ART_KEY];
  return typeof id === 'string' && id.length > 0 ? id : undefined;
}

export function setWaxArt(u: Unit, artId: string): void {
  u.custom = { ...(u.custom ?? {}), [WAX_ART_KEY]: artId };
}

/**
 * 同化：被同化单位的**具体单位美术**（单位级 *:artId 键，如 statue:artId / wax:artId）；
 * 没有 → 兵种 artId（有画师时）；再没有 → undefined（走随机）。
 * 2026-12-17 用户：别把「兵种 id」当美术（没有画师的兵种 id 会导致新单位无美术）。
 */
export function assimilatedArtOf(s: GameState, victim: Unit): string | undefined {
  const c = (victim.custom ?? {}) as Record<string, unknown>;
  for (const k of Object.keys(c)) {
    if (k.endsWith(':artId') && typeof c[k] === 'string' && (c[k] as string).length > 0) return c[k] as string;
  }
  const def = s.unitTypes[victim.type];
  if (def?.artId) return def.artId;
  // 兵种 id 有画师（如民兵）→ 可沿用；没画师的兵种 id（如蜡像自己）→ undefined（走随机）
  if (hasArtImpl ? hasArtImpl(victim.type) : true) return victim.type;
  return undefined;
}

/** 是否有专属画师（UI 注入 hasAngledUnitArt）。没注入时视为“有”。 */
let hasArtImpl: ((artId: string) => boolean) | null = null;
export function registerHasWaxUnitArt(fn: ((artId: string) => boolean) | null): void {
  hasArtImpl = fn;
}

/** 随机池（UI 注入；池 = 所有非建筑，可为动图）。 */
let poolImpl: ((state: GameState) => string[]) | null = null;
export function registerWaxArtPool(fn: ((state: GameState) => string[]) | null): void {
  poolImpl = fn;
}

export function pickRandomWaxArt(state: GameState, salt: number): string | null {
  if (!poolImpl) return null;
  const pool = poolImpl(state);
  if (pool.length === 0) return null;
  const h =
    Math.imul(state.seed ^ 0x9e3779b9, 2654435761) ^
    Math.imul(state.turn + 1, 40503) ^
    Math.imul(salt + 1, 2246822519);
  return pool[Math.abs(h) % pool.length] ?? null;
}

function hashStr(x: string): number {
  let h = 2166136261;
  for (let i = 0; i < x.length; i++) {
    h ^= x.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

/**
 * 给新蜡像定美术：
 *   · `mode: 'clone'` + 父母 → 沿用父母的美术（相同贴图）；
 *   · `mode: 'assimilate'` + victim → 被同化单位的美术；
 *   · 其他（没有可沿用的）→ 随机。
 */
export function assignWaxArt(
  state: GameState,
  spawned: Unit,
  opts: { mode: 'clone' | 'assimilate' | 'other'; parent?: Unit; victim?: Unit },
): void {
  let art: string | undefined;
  if (opts.mode === 'clone' && opts.parent) {
    art = waxArtOf(opts.parent) ?? state.unitTypes[opts.parent.type]?.artId ?? opts.parent.type;
  } else if (opts.mode === 'assimilate' && opts.victim) {
    art = assimilatedArtOf(state, opts.victim);
  }
  if (!art) {
    const r = pickRandomWaxArt(state, hashStr(spawned.id + ':' + state.turn + ':' + opts.mode));
    if (r) art = r;
  }
  if (art) setWaxArt(spawned, art);
}
