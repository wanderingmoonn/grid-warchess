/**
 * 「城郭与物料」——青铜时代生产线（2026-12-31 先行版，C 步）。
 *
 * 口径（计划 §7.1 / §7.1·二 / §7.1·三，用户 20:43 拍板）：
 *
 *   · 木头：**平原 / 森林** 直接产（经济单位按地形出，森林翻倍）。
 *   · **金属矿石** → 经 **坩埚炉**（时代 1 冶炼设施）→ **铜**。
 *   · 坩埚炉：**速度 n = 10 / 产能 m% = 0** → 每回合扣 10 金属矿石，产 10 铜；
 *     **原料不足 10 就不产**。
 *   · 配方选择：青铜时代**只能选「冶炼铜」**；选配方面板放**「动作」标签页**（unitActions 钩子）。
 *     可以换、没有代价。
 *   · 造价**不走默认配比**（不然会死锁）：**10 金 + 10 金属矿石 + 10 木头**。
 *   · 资源都在玩家资源表里（不被抢、不丢）。
 *
 * 先只做青铜时代这一条链——后面的时代一个一个设计过去。
 */

import type { UnitTypeDef } from '../types.ts';
import type { GameState, PlayerId, Unit } from '../types.ts';
import { addRes, resOf } from '../resources.ts';
import { COPPER, METAL_ORE, WOOD } from './resources.ts';

/** 坩埚炉（时代 1 的冶炼设施） */
export const CRUCIBLE_ID = 'crucible';
/** 采矿场（旧采石场改） */
export const MINING_SITE_ID = 'quarry';

/**
 * 青铜时代冶炼设施：坩埚炉。
 *
 * 造价写死成「10 金 + 10 金属矿石 + 10 木头」——不走默认配比（用户 20:43 定：
 * 按默认配比会死锁：造炉子要先有铜，可铜又要炉子炼）。
 * 所以它的 `costRes` 直接写死，并且**不参与 A/B 步的默认配比折算**（见 `writeCostRecipes` 的跳过名单）。
 */
export const CRUCIBLE_DEF: UnitTypeDef = {
  id: CRUCIBLE_ID,
  name: '坩埚炉',
  short: '炉',
  era: 1,
  category: 'building',
  cost: 10,
  // 造价：10 金（cost）+ 10 金属矿石 + 10 木头（不走默认配比，见文件头）
  costRes: { [METAL_ORE.id]: 10, [WOOD.id]: 10 },
  move: 0,
  atk: 0,
  armor: 4,
  maxHp: 40,
  range: 0,
  vision: 3,
  // 产出由「扣料结算」决定（每回合扣 10 矿 → 产 10 铜），不走 yield
};

/** 青铜冶炼：速度（每回合扣多少金属矿石） */
export const CRUCIBLE_SPEED = 10;
/** 青铜冶炼：产能（百分比，青铜时代先不管 → 0） */
export const CRUCIBLE_BONUS = 0;

/** 这个单位是不是坩埚炉 */
export function isCrucible(u: { type: string }): boolean {
  return u.type === CRUCIBLE_ID;
}

/** 某个单位的配方（目前青铜时代只有一种：铜） */
export interface CrucibleRecipe {
  id: string;
  name: string;
  /** 消耗：金属矿石数量 */
  eat: { resource: string; n: number };
  /** 产出：铜的数量（⌈n × (1+m%)⌉） */
  make: { resource: string; n: number };
}

export const RECIPE_COPPER: CrucibleRecipe = {
  id: 'copper',
  name: '冶炼铜',
  eat: { resource: METAL_ORE.id, n: CRUCIBLE_SPEED },
  make: { resource: COPPER.id, n: crucibleOutput(CRUCIBLE_SPEED, CRUCIBLE_BONUS) },
};

/** 产出 = ⌈n × (1 + m%)⌉（向上取整） */
export function crucibleOutput(n: number, bonusPct: number): number {
  return Math.ceil(n * (1 + bonusPct / 100));
}

/** 青铜时代坩埚炉能选的配方（只有一条） */
export const BRONZE_RECIPES: readonly CrucibleRecipe[] = [RECIPE_COPPER];

/** 坩埚炉当前选的配方 id（存在 unit.custom 里；没选就是默认的第一条） */
export function crucibleRecipeOf(u: Unit): CrucibleRecipe {
  const chosen = (u.custom?.['cw:recipe'] as string | undefined) ?? RECIPE_COPPER.id;
  return BRONZE_RECIPES.find((r) => r.id === chosen) ?? RECIPE_COPPER;
}

/** 给坩埚炉选配方 */
export function setCrucibleRecipe(u: Unit, recipeId: string): void {
  u.custom = { ...(u.custom ?? {}), 'cw:recipe': recipeId };
}

/**
 * 每回合的扣料结算：对某位玩家的每个坩埚炉，扣 10 金属矿石 → 产 10 铜；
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
    if (u.owner !== player || !isCrucible(u)) continue;
    if (u.hp <= 0) continue;
    const recipe = crucibleRecipeOf(u);
    if (resOf(p, recipe.eat.resource) < recipe.eat.n) continue; // 原料不足 → 不产
    addRes(p, recipe.eat.resource, -recipe.eat.n);
    addRes(p, recipe.make.resource, recipe.make.n);
    total += recipe.make.n;
  }
  return total;
}
