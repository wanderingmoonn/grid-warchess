/**
 * 地上物品的「美术接口」（2026-12-21 用户）。
 *
 * 用户原话：地上物品显示方法就和远征模式一样，先显示一个黄圈中数字——
 * **当然这是兜底美术**，以后可能会给地上物品一个更合适的美术，
 * 所以这里预留好接口。
 *
 * 现在的做法：
 *   · 棋盘（斜俯视 `angled-board`）画每一格地上的东西时调 `floorDropBadgeOf(tile)`；
 *   · 先问注册表里**有没有人给这类掉落注册过专属美术**（`registerFloorDropArt`）；
 *   · 没有 → 返回 `undefined`，调用方画兜底的黄圈 + 数字（和远征现在一样）。
 *
 * 以后要升级美术，只需要在启动时 `registerFloorDropArt('item:healing-pill', { glyph: '丹', color: '#8fbf6a' })`
 * 或给 `paint` 一个往 ctx 上画的小函数——棋盘那段不用再改。
 * （纯前端注册表：不依赖 canvas，jsdom 下也能安全调用。）
 */

/** 一格地上能画什么：数量 + 可选的美术覆盖。 */
export interface FloorDropBadge {
  /** 这一格掉了几件（黄圈里的数字） */
  count: number;
  /** 有没有还要单独画个小标记的东西（如钥匙）——现在只有远征有 */
  hasKey?: boolean;
  /** 专属美术：颜色（缺省 = 兜底金色 `#e0b04a`） */
  color?: string;
  /** 专属美术：角标字（缺省 = 画数字） */
  glyph?: string;
  /** 专属美术：真正的绘制函数（拿到 ctx 和屏幕坐标；返回 true 表示已画、不再画兜底黄圈） */
  paint?: (ctx: CanvasRenderingContext2D, x: number, y: number, badge: FloorDropBadge) => boolean;
}

/**
 * 一类掉落的专属美术（键 = `LootDrop.fromType`，比如 `item:healing-pill`）。
 * 一格里有多件时，按其中第一件**注册过美术**的那件的覆盖来画；都没注册 = 兜底黄圈数字。
 */
export type FloorDropArt = Omit<FloorDropBadge, 'count' | 'hasKey'>;

const registered = new Map<string, FloorDropArt>();

/** 给某类地上掉落注册专属美术（以后升级美术用；不注册 = 走兜底黄圈数字）。 */
export function registerFloorDropArt(fromType: string, art: FloorDropArt): void {
  registered.set(fromType, art);
}

/** 取消某类掉落的专属美术（回落到兜底黄圈数字）。 */
export function unregisterFloorDropArt(fromType: string): void {
  registered.delete(fromType);
}

/** 清空注册表（测试用）。 */
export function clearFloorDropArt(): void {
  registered.clear();
}

/**
 * 这一格（按掉落项的 `fromType` 找）有没有专属美术。
 * 找不到返回 undefined → 调用方画兜底黄圈 + 数字。
 */
export function floorDropArtOf(fromType: string): FloorDropArt | undefined {
  return registered.get(fromType);
}
