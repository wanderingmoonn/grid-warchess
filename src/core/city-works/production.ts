/**
 * 「城郭与物料」——青铜时代生产线（2026-12-31 先行版，C 步；20:55 改过一版）。
 *
 * 口径（计划 §7.1 / §7.1·二 / §7.1·三，用户 20:43 / 20:55 拍板）：
 *
 *   · **配方是「原始配方」**（每 1 次投料产什么），**不乘速度**：
 *       冶炼铜 = **2 金属矿石 + 1 木头 → 2 铜**（冶炼要燃料，用户 20:55 定）。
 *   · **设备有速度 n 与产能 m%**（两条能力：`smelt-speed` / `smelt-bonus`，参数在 traits 沙盒）：
 *       每回合按速度 n 投料 n 次 → 产出 ⌈n × (1 + m%)⌉ × 原始产出。
 *       青铜坩埚炉：**n = 5**、m% = 0。
 *   · 原料不足（某一种不够）就**不产**（也不扣）。
 *   · 配方选择：青铜时代**只能选「冶炼铜」**，外加「**停止生产**」（不耗不产）；
 *       选配方面板放**「动作」标签页**（unitActions 钩子），按钮上显示设备的速度与产能。
 *   · 造价**不走默认配比**（不然会死锁）：**10 金 + 10 金属矿石 + 10 木头**。
 *
 * 先只做青铜时代这一条链——后面的时代一个一个设计过去。
 */

import type { AbilityDef } from '../abilities.ts';
import type { UnitTypeDef } from '../types.ts';
import type { GameState, PlayerId, Unit } from '../types.ts';
import { addRes, resOf } from '../resources.ts';
import { COPPER, METAL_ORE, WOOD } from './resources.ts';

/** 坩埚炉（时代 1 的冶炼设施） */
export const CRUCIBLE_ID = 'crucible';
/** 采矿场（旧采石场改） */
export const MINING_SITE_ID = 'quarry';

/* ── 能力化（用户 20:55 定）：速度 n / 产能 m% 各做一条能力 ── */

export const SMELT_SPEED_ABILITY_ID = 'smelt-speed';
export const SMELT_BONUS_ABILITY_ID = 'smelt-bonus';
/** 数值放在兵种 `traits` 沙盒里（能力化规矩：开关走能力，数值留数据） */
export const SMELT_SPEED_TRAIT = 'city-works:smeltSpeed';
export const SMELT_BONUS_TRAIT = 'city-works:smeltBonusPct';

export const SMELT_SPEED_ABILITY: AbilityDef = {
  id: SMELT_SPEED_ABILITY_ID,
  name: '冶炼速度',
  summary: '每回合按这个次数投料：速度 n 表示每回合投 n 份配方。',
  group: 'support',
  valueLabel: (def) => {
    const n = smeltSpeedOf(def);
    return n > 0 ? `每回合 ${n} 次投料` : null;
  },
};

export const SMELT_BONUS_ABILITY: AbilityDef = {
  id: SMELT_BONUS_ABILITY_ID,
  name: '冶炼产能',
  summary: '每回合的产出按百分比加成：产出 = ⌈投料次数 × (1 + 产能%)⌉ × 配方产出。',
  group: 'support',
  valueLabel: (def) => {
    const m = smeltBonusOf(def);
    return `产能 +${m}%`;
  },
};

/** 这个兵种是不是冶炼设施（挂了「冶炼速度」能力） */
export function isSmelter(def: UnitTypeDef | undefined): boolean {
  return !!def?.abilities?.includes(SMELT_SPEED_ABILITY_ID);
}

/** 读设备的冶炼速度 n（traits 沙盒） */
export function smeltSpeedOf(def: UnitTypeDef | undefined): number {
  const n = Number(def?.traits?.[SMELT_SPEED_TRAIT]);
  return Number.isFinite(n) && n > 0 ? Math.floor(n) : 0;
}

/** 读设备的冶炼产能 m%（traits 沙盒） */
export function smeltBonusOf(def: UnitTypeDef | undefined): number {
  const m = Number(def?.traits?.[SMELT_BONUS_TRAIT]);
  return Number.isFinite(m) ? m : 0;
}

/** 青铜时代冶炼设施：坩埚炉。 */
export const CRUCIBLE_DEF: UnitTypeDef = {
  id: CRUCIBLE_ID,
  name: '坩埚炉',
  short: '炉',
  era: 1,
  category: 'building',
  cost: 10,
  costRes: { [METAL_ORE.id]: 10, [WOOD.id]: 10 },
  move: 0,
  atk: 0,
  armor: 4,
  maxHp: 40,
  range: 0,
  vision: 3,
  abilities: [SMELT_SPEED_ABILITY_ID, SMELT_BONUS_ABILITY_ID],
  traits: {
    [SMELT_SPEED_TRAIT]: 5,
    [SMELT_BONUS_TRAIT]: 0,
  },
};

/** 青铜冶炼：速度（每回合投料次数） */
export const CRUCIBLE_SPEED = 5;
/** 青铜冶炼：产能（百分比，青铜时代先不管 → 0） */
export const CRUCIBLE_BONUS = 0;

/** 这个单位是不是坩埚炉 */
export function isCrucible(u: { type: string }): boolean {
  return u.type === CRUCIBLE_ID;
}

/** 一次投料要的原料（可多种）与产出 */
export interface CrucibleRecipe {
  id: string;
  name: string;
  /** 一次投料的消耗；空数组 = 不消耗（如「停止生产」） */
  eat: { resource: string; n: number }[];
  /** 一次投料的产出；空数组 = 不产出 */
  make: { resource: string; n: number }[];
}

/** 冶炼铜（原始配方，不乘速度）：2 金属矿石 + 1 木头 → 2 铜 */
export const RECIPE_COPPER: CrucibleRecipe = {
  id: 'copper',
  name: '冶炼铜',
  eat: [
    { resource: METAL_ORE.id, n: 2 },
    { resource: WOOD.id, n: 1 },
  ],
  make: [{ resource: COPPER.id, n: 2 }],
};

/** 停止生产：什么都不消耗、什么都不产出 */
export const RECIPE_STOP: CrucibleRecipe = {
  id: 'stop',
  name: '停止生产',
  eat: [],
  make: [],
};

/** 青铜时代坩埚炉能选的配方：冶炼铜 + 停止生产 */
export const BRONZE_RECIPES: readonly CrucibleRecipe[] = [RECIPE_COPPER, RECIPE_STOP];

/** 坩埚炉当前选的配方 id（存在 unit.custom 里；没选就是默认的第一条） */
export function crucibleRecipeOf(u: Unit, def?: UnitTypeDef): CrucibleRecipe {
  const chosen = (u.custom?.['cw:recipe'] as string | undefined) ?? RECIPE_COPPER.id;
  void def;
  return BRONZE_RECIPES.find((r) => r.id === chosen) ?? RECIPE_COPPER;
}

/** 给坩埚炉选配方 */
export function setCrucibleRecipe(u: Unit, recipeId: string): void {
  u.custom = { ...(u.custom ?? {}), 'cw:recipe': recipeId };
}

/**
 * 每回合某项产物的总量：配方单次产出 × 投料次数（速度 n）× (1 + 产能 m%)，向上取整。
 *
 * settle（真正扣料）和「动作」页按钮上的说明共用这一个公式，免得两处漂移。
 */
export function smeltTurnOutput(perCraft: number, n: number, bonusPct: number): number {
  return Math.ceil(perCraft * n * (1 + bonusPct / 100));
}

/**
 * 每回合的扣料结算：对某位玩家的每个坩埚炉，按配方的**原始配方**投 `速度 n` 次：
 *   每次扣 `eat` 的全部原料、产 `make` 的全部产物；产出再乘 ⌈n × (1+m%)⌉。
 * **原料不足就不产**（也不扣）。
 *
 * 挂在 `onIncomeSettled`（收入结算之后、回合开始之前）。
 * 返回这一回合产了多少铜（给战报/测试看）。
 */
export function settleCrucibles(s: GameState, player: PlayerId): number {
  const p = s.players[player];
  if (!p) return 0;
  let total = 0;
  for (const u of s.units) {
    if (u.owner !== player || !isCrucible(u) || u.hp <= 0) continue;
    const def = s.unitTypes[u.type];
    const n = smeltSpeedOf(def);
    if (n <= 0) continue;
    const recipe = crucibleRecipeOf(u);
    if (recipe.eat.length === 0 && recipe.make.length === 0) continue; // 停止生产
    // 一次投料乘 n 次：看原料够不够
    const need = recipe.eat.map((e) => ({ id: e.resource, n: e.n * n }));
    if (need.some((e) => resOf(p, e.id) < e.n)) continue; // 原料不足 → 不产、不扣
    for (const e of need) addRes(p, e.id, -e.n);
    // 每回合产出 = 配方产出 × 投料次数 n × (1 + m%)，向上取整
    const bonusPct = smeltBonusOf(def);
    for (const m of recipe.make) {
      const amt = smeltTurnOutput(m.n, n, bonusPct);
      if (amt <= 0) continue;
      addRes(p, m.resource, amt);
      if (m.resource === COPPER.id) total += amt;
    }
  }
  return total;
}
