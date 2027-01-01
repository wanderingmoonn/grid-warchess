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

import { eraResourceOf, TITANIUM_ALLOY, OPTICAL_DEVICE, ELEMENT_CRYSTAL, RUNE_STONE, DARK_IRON, SPIRIT_HERB } from './resources.ts';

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
 * 联动包的单位/设施**换当代主 / 次**（往前累加的照旧；不依赖手写名单——来源 id 走 `unitSourceIdOf`，
 * 和界面上的「所属」是同一份数据）。目前两家：
 *   · **太空时代**（`space-age`，2027-01-01 14:45 / 15:02）：当代主 / 次 → 钛合金 / 光学器件；
 *   · **奇想**（`fantasy`，2027-01-01 16:03）：**era 3 起**，当代主 / 次 → 元素水晶 / 符文石（见 `applyFantasyOverride`）。
 * 用法：先 `recipeShares(era, base)`，再按来源判包调它。
 */
export function applyPackOverride(shares: RecipeShares, era: number, baseCost: number, packId: string | null): RecipeShares {
  if (packId === 'fantasy') {
    // 2027-01-01 16:03：奇想 era 3 起换（era 1/2 的奇想兵仍吃老表）
    return applyFantasyOverride(shares, era, baseCost);
  }
  if (packId === 'cultivation') {
    // 2027-01-01 16:28：修真 era 3 起换（era 1/2 的修真兵仍吃老表）
    return applyCultivationOverride(shares, era, baseCost);
  }
  if (packId !== 'space-age') return shares;
  const e = Math.max(1, Math.round(era));
  const base = Math.max(0, Math.round(baseCost));
  if (base <= 0) return shares;
  const primaries = shares.primaries.map((x) => (x.era === e
    ? { era: e, resourceId: TITANIUM_ALLOY.id, share: x.share, amount: Math.round(0.4 * base) }
    : x));
  // 原本这一代没进「主资源」（折算 < 10 被截断）→ 也要把钛合金这一档加回来（它在最前）
  if (!primaries.some((x) => x.era === e)) {
    primaries.unshift({ era: e, resourceId: TITANIUM_ALLOY.id, share: 0.4, amount: Math.round(0.4 * base) });
  }
  return { ...shares, primaries };
}

/** 太空时代：次要资源换成光学器件（份额照旧 = shares.secondary） */
export function spaceSecondaryId(): string {
  return OPTICAL_DEVICE.id;
}

/**
 * 奇想（`fantasy`）：**era 3 起**的奇想单位，把「当代主 / 次」换成元素水晶 / 符文石，往前累加照旧。
 * era 1/2 的奇想兵不换（那两代没有「前面的累加」，换了会把产线拉到青铜）。
 */
export function applyFantasyOverride(shares: RecipeShares, era: number, baseCost: number): RecipeShares {
  const e = Math.max(1, Math.round(era));
  if (e < 3) return shares;
  const base = Math.max(0, Math.round(baseCost));
  if (base <= 0) return shares;
  const primaries = shares.primaries.map((x) => (x.era === e
    ? { era: e, resourceId: ELEMENT_CRYSTAL.id, share: x.share, amount: Math.round(0.6 * base) }
    : x));
  if (!primaries.some((x) => x.era === e)) {
    primaries.unshift({ era: e, resourceId: ELEMENT_CRYSTAL.id, share: 0.6, amount: Math.round(0.6 * base) });
  }
  return { ...shares, primaries };
}

/** 奇想：次要资源换成符文石 */
export function fantasySecondaryId(): string {
  return RUNE_STONE.id;
}

/**
 * 修真（`cultivation`）：**era 3 起**的修真单位，把「当代主 / 次」换成玄铁 / 灵草，往前累加照旧。
 * era 1/2 的修真兵不换。
 */
export function applyCultivationOverride(shares: RecipeShares, era: number, baseCost: number): RecipeShares {
  const e = Math.max(1, Math.round(era));
  if (e < 3) return shares;
  const base = Math.max(0, Math.round(baseCost));
  if (base <= 0) return shares;
  const primaries = shares.primaries.map((x) => (x.era === e
    ? { era: e, resourceId: DARK_IRON.id, share: x.share, amount: Math.round(0.6 * base) }
    : x));
  if (!primaries.some((x) => x.era === e)) {
    primaries.unshift({ era: e, resourceId: DARK_IRON.id, share: 0.6, amount: Math.round(0.6 * base) });
  }
  return { ...shares, primaries };
}

/** 修真：次要资源换成灵草 */
export function cultivationSecondaryId(): string {
  return SPIRIT_HERB.id;
}
