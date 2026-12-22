/**
 * 地形能力调用器（2026-12-22 R4 / B 步：「能力」也能挂到地形上）。
 *
 * 背景：`AbilityDef.hooks` 的钩子是「单位向」的（入参是 `HookCtx{self, foe…}`），
 * 不能直接喂给地形。所以地形这里只认**能力里地形能理解的那几个钩子**：
 *
 *   · `onEnter`      —— 单位踩进这块地形（和 `TerrainHooks.onEnter` 同一时机）；
 *   · `onRoundStart` —— 每回合轮到一个玩家（和 `TerrainHooks.onRoundStart` 同一时机）；
 *   · `onUnitKilled` —— 有单位死亡（`KillCtx` 原样给，地形能力自己判断和这块地形有没有关系）。
 *
 * 能力定义要写 `mount: 'terrain' | 'both'` 才会被这里调用（缺省 `'unit'` 只走兵种）。
 * 地形定义写 `abilities: ['能力 id']` 挂上来。
 *
 * **不进 `AbilityHooks` 类型**（那是单位向的）——这里用一个结构类型描述"地形能力"
 * 的三个可选钩子，避免为了地形去改单位能力的契约。
 */
import type { GameState, PlayerId, Terrain } from './types.ts';
import type { AbilityApi } from './ability-hooks.ts';
import type { KillCtx } from './expansions.ts';
import type { TerrainHookCtx } from './terrain-defs.ts';
import { abilityById } from './ability-registry.ts';

/** 地形能力能实现的钩子子集（结构上；不塞进 `AbilityHooks` 的类型） */
export interface TerrainAbilityHooks {
  onEnter?: (c: TerrainHookCtx) => void;
  onRoundStart?: (c: TerrainHookCtx) => void;
  onUnitKilled?: (c: KillCtx) => void;
  /**
   * 「要改这块地形了，你让不让？」（2026-12-22「异常场」用）。
   * 返回 `true` = 否决（这格地形保持原样）、`false` = 放行（压过——没有东西能挡）、
   * `undefined` = 不表态（照常改）。
   */
  terrainChange?: (c: TerrainChangeCtx) => boolean | undefined;
}

/** 「改地形前裁决」的上下文：谁、想把这格的什么地形改成什么 */
export interface TerrainChangeCtx {
  state: GameState;
  /** 这格现在的地形（也是挂「异常场」能力的那块地形） */
  terrain: Terrain;
  board: string;
  x: number;
  y: number;
  /** 想改成什么地形 */
  to: Terrain;
  /** 是哪条能力在改（深度比较用；没来源 = 深度 0） */
  sourceAbility?: string;
}

/** 能力能不能挂在地形上（写了 mount: 'terrain' / 'both'） */
export function canMountOnTerrain(abilityId: string): boolean {
  const def = abilityById(abilityId);
  const m = def?.mount;
  return m === 'terrain' || m === 'both';
}

function hooksOf(abilityId: string): TerrainAbilityHooks | null {
  if (!canMountOnTerrain(abilityId)) return null;
  const def = abilityById(abilityId);
  return def?.terrainHooks ?? null;
}

/**
 * 调这块地形上挂的、带某个钩子的能力。
 * `terrainId` 这一种地形定义上 `abilities: [...]` 里的 id 全过一遍。
 */
export function runTerrainAbilityHook(
  terrainId: Terrain,
  hook: 'onEnter' | 'onRoundStart',
  c: TerrainHookCtx,
  abilitiesOfTerrain: (terrain: Terrain) => readonly string[],
): void {
  for (const id of abilitiesOfTerrain(terrainId)) {
    const h = hooksOf(id);
    const fn = h?.[hook];
    if (fn) fn(c);
  }
}

/** 地形能力对"有单位死亡"的反应（`onUnitKilled`，KillCtx 原样传） */
export function runTerrainAbilityOnUnitKilled(
  terrainId: Terrain,
  c: KillCtx,
  abilitiesOfTerrain: (terrain: Terrain) => readonly string[],
): void {
  for (const id of abilitiesOfTerrain(terrainId)) {
    const fn = hooksOf(id)?.onUnitKilled;
    if (fn) fn(c);
  }
}

/** 地形「回合开始」：给每种正在用的地形调 `hooks.onRoundStart` + 它挂的地形能力（`onRoundStart`） */
export function runTerrainRoundStart(
  s: GameState,
  terrainIds: Iterable<Terrain>,
  player: PlayerId,
  api: AbilityApi,
  abilitiesOfTerrain: (terrain: Terrain) => readonly string[],
  hooksOfTerrain: (terrain: Terrain) => { onRoundStart?: (c: TerrainHookCtx) => void } | undefined,
): void {
  for (const terrainId of terrainIds) {
    const ctx: TerrainHookCtx = { state: s, terrain: terrainId, unit: null, player, api };
    hooksOfTerrain(terrainId)?.onRoundStart?.(ctx);
    runTerrainAbilityHook(terrainId, 'onRoundStart', ctx, abilitiesOfTerrain);
  }
}

/** 某个单位踩进地形：调地形 `hooks.onEnter` + 它挂的地形能力（`onEnter`） */
export function runTerrainEnter(
  terrainId: Terrain,
  ctx: TerrainHookCtx,
  abilitiesOfTerrain: (terrain: Terrain) => readonly string[],
  hooksOfTerrain: (terrain: Terrain) => { onEnter?: (c: TerrainHookCtx) => void } | undefined,
): void {
  hooksOfTerrain(terrainId)?.onEnter?.(ctx);
  runTerrainAbilityHook(terrainId, 'onEnter', ctx, abilitiesOfTerrain);
}

/** 地形能力 `onUnitKilled`（走 `AbilityDef.terrainHooks`）：有单位死了，扫一遍场上出现过的地形、挨个问（少见的钩子，全扫可接受） */
export function runTerrainAbilityKilled(
  c: KillCtx,
  terrainIds: Iterable<Terrain>,
  abilitiesOfTerrain: (terrain: Terrain) => readonly string[],
): void {
  for (const terrainId of terrainIds) runTerrainAbilityOnUnitKilled(terrainId, c, abilitiesOfTerrain);
}

/**
 * 改地形前问这一格的地形能力（「异常场」）：`true` = 否决；`false` = 放行；
 * `undefined` = 没人表态（照常改）。
 *
 * 只看**当前这格地形**挂了的地形能力，按 id 顺序问，第一个表态的说了算。
 */
export function runTerrainAbilityTerrainChange(
  c: TerrainChangeCtx,
  abilitiesOfTerrain: (terrain: Terrain) => readonly string[],
): boolean | undefined {
  for (const id of abilitiesOfTerrain(c.terrain)) {
    const fn = hooksOf(id)?.terrainChange;
    if (!fn) continue;
    const verdict = fn(c);
    if (verdict !== undefined) return verdict;
  }
  return undefined;
}

/** 这块地形（定义上）挂了哪些能力 id */
export function terrainAbilitiesOf(terrainDef: { abilities?: string[] } | undefined): readonly string[] {
  return terrainDef?.abilities ?? [];
}
