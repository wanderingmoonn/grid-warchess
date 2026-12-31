/**
 * 「城郭与物料」——配方算法（2026-12-31，A 步，§7.4 的 C 方案）。
 *
 * 配方写成一张「时代 → 资源」表（= 下面的 `ERA_RESOURCES`，在 `resources.ts`），
 * 运行时**按表算**每个单位的配比——**不往 416 个兵种的 `costRes` 里手写**。
 *
 * 口径（2026-12-31 三次讨论拍板，见计划 §二·二）：
 *   总价 100% = 20% 金币 + 20% 当代次要资源 + 60% 主资源（累加）。
 *   主资源那 60%：n 代主 → 40%，n-1 代主 → 13.3%，n-2 代 → 4.44%，每级 × 2/3；
 *   **某一档折算后 < 10 就整段截断（这一档和它后面都不要）**。
 *
 * 这是**纯函数**：只按 `era` 与原始金币价 `baseCost` 算，不读 state、不改任何东西。
 * 所以它可以直接在 `modifyResourceCost` 里调，也可以在预览/AI 里当口径用。
 */

import type { ResourceCost } from '../resources.ts';
import { eraResourceOf } from './resources.ts';

/** 截断阈值：折算后小于这个数就不要了（用户定的算法） */
export const RECIPE_CUTOFF = 10;

/** 主资源档位：每往上一代 × 2/3 */
const TIER_FACTOR = 2 / 3;

export interface RecipeShares {
  /** 金币份额（0~1）：0.2 */
  gold: number;
  /** 当代次要资源份额：0.2 */
  secondary: number;
  /** 各时代主资源的份额（n 代 → 40%，n-1 → 13.3% …），已按截断过滤 */
  primaries: { era: number; resourceId: string; share: number; amount: number }[];
}

/**
 * 计算一个「时代 era、原价 baseCost」的单位的配方。
 *
 * @returns 金币份额、次要资源份额、各时代主资源份额（含折算后的数量）。
 *          `amount` 已经按 `RECIPE_CUTOFF` 截断过：< 10 的档不会出现在 `primaries` 里。
 */
export function recipeShares(era: number, baseCost: number): RecipeShares {
  const e = Math.max(1, Math.round(era));
  const base = Math.max(0, Math.round(baseCost));

  const gold = Math.round(base * 0.2);
  const secondary = Math.round(base * 0.2);

  /* 主资源：从 e 代往前，每级 × 2/3，< 10 截断 */
  const primaries: RecipeShares['primaries'] = [];
  let share = 0.6;
  for (let k = e; k >= 1 && share > 0; k -= 1) {
    const amount = Math.round(share * base);
    if (amount < RECIPE_CUTOFF) break; // 这一档和它后面所有档都不要
    const r = eraResourceOf(k);
    primaries.push({ era: k, resourceId: r.primary.id, share, amount });
    share *= TIER_FACTOR;
  }

  return { gold, secondary, primaries };
}

/**
 * 把配方折成一份 `ResourceCost`（给 `modifyResourceCost` 用）。
 *
 * 返回**只含新增资源**的表；调用方负责和原 `costRes` 叠加（**不覆盖**）。
 */
export function recipeCost(era: number, baseCost: number): ResourceCost {
  const { secondary, primaries } = recipeShares(era, baseCost);
  const out: ResourceCost = {};
  const e = Math.max(1, Math.min(8, Math.round(era)));
  out[eraResourceOf(e).secondary.id] = secondary;
  for (const p of primaries) {
    out[p.resourceId] = (out[p.resourceId] ?? 0) + p.amount;
  }
  return out;
}
