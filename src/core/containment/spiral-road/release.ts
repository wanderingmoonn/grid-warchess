/**
 * 螺旋路 · 放出「未进场的收容物」（2026-12-21 R4 / B 步）。
 *
 * 口径（作者 2026-12-21）：**未进场 = 检索全部地图和世界规则，找不到它**。
 * 不维护"已放出"标记：放出来它就在地图/规则里了，下次检索就找不到；死了/被清理掉了
 * 又会检索不到，就再放。
 *
 * 怎么算"在场"（都查本局现成的表，不另存状态）：
 *   · 单位型：`state.unitTypes[id]` 存在（本局启用了它 / 已放出过）；
 *   · 物品型：`state.itemTable[id]` 或本局物品表有它；
 *   · 地形型：`terrainTableFor(state.config.expansionIds)[id]` 存在；
 *   · 世界规则：`activeExpansions(state)` 里有它。
 *
 * 候选清单（收容包全部的收容物）由 `containment/index.ts` 在模块加载后注入，
 * 避免 `spiral-road` 反向 import 装配车间造成循环依赖。
 */
import type { GameState } from '../../types.ts';
import { activeExpansions } from '../../expansions.ts';
import { terrainTableFor } from '../../terrain-defs.ts';
import { itemTableFor } from '../../items.ts';

export interface ReleaseApi {
  hashPick: (s: GameState, salt: number, n: number) => number;
  releaseIntoMatch: (
    s: GameState,
    kind: 'unit' | 'item' | 'terrain' | 'ability' | 'rule',
    id: string,
    opts?: { at?: { board?: string; x: number; y: number }; by?: string | null },
  ) => boolean;
}

export interface UnfieldedCandidate {
  kind: 'unit' | 'item' | 'terrain' | 'ability' | 'rule';
  id: string;
  name: string;
}

let candidateSource: ((s: GameState) => UnfieldedCandidate[]) | null = null;

/** 由收容包 `index.ts` 在模块加载时登记：本包全部可被放出的收容物候选 */
export function setUnfieldedCandidateSource(fn: (s: GameState) => UnfieldedCandidate[]): void {
  candidateSource = fn;
}

/** 本局里**未进场**的收容物（检索地图 / 规则表，找不到 = 未进场） */
export function unfieldedContainmentOf(s: GameState): UnfieldedCandidate[] {
  if (!candidateSource) return [];
  const items = itemTableFor(s.config.expansionIds);
  const terrains = terrainTableFor(s.config.expansionIds);
  const active = activeExpansions(s);
  const present = (c: UnfieldedCandidate): boolean => {
    switch (c.kind) {
      case 'unit':
        return Object.hasOwn(s.unitTypes, c.id);
      case 'item':
        return Object.hasOwn(items, c.id) || Object.hasOwn(s.itemTable ?? {}, c.id);
      case 'terrain':
        return Object.hasOwn(terrains, c.id);
      case 'rule':
      case 'ability':
        return active.some((e) => e.id === c.id);
    }
  };
  return candidateSource(s).filter((c) => !present(c));
}

/**
 * 放出一只未进场的收容物（随机挑一只，确定性随机）；返回它的显示名，没有可放的就 null。
 * `at` = 螺旋路落脚的那一格（收容物自己定位置时作参考）。
 */
export function releaseUnfieldedContainment(
  s: GameState,
  api: ReleaseApi,
  at: { board: string; x: number; y: number },
  by: string,
): string | null {
  const cand = unfieldedContainmentOf(s);
  if (cand.length === 0) return null;
  const pick = cand[api.hashPick(s, (at.x * 92821 + at.y * 68917 + s.turn * 131) >>> 0, cand.length)]!;
  const ok = api.releaseIntoMatch(s, pick.kind, pick.id, { at, by });
  if (!ok) return null;
  return pick.name;
}
