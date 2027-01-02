/**
 * 地上物品（落地物品）的美术框架与渲染入口。
 *
 * 用户原话：「格子里面落地3个以内物品的时候就把这几个物品的小美术图片散布在格子里面，
 * 大于3个就画成一个'垃圾堆'上面放前3个物品图标。然后做一个兜底用的占位符美术图标」。
 *
 * ── 绘制优先级 ────────────────────────────────────────────────────
 *
 *   1. 专属 `registerFloorDropArt(fromType, { paint })` 覆盖；
 *   2. 外部注册图片 URL（`registerFloorDropIcon(id, url)`），加载完成直接 `drawImage`；
 *   3. 内置矢量物品小图库（`floor-drop-icons.ts`：覆盖全部 10 件收容物、核心/远征装备、丹药藏书与装甲模块）；
 *   4. 兜底占位符小布袋（`paintFloorDropPlaceholder`，用于未知/旧版兵种阵亡标记或外链图加载中）。
 *
 * 纯前端、不依赖 canvas 才能 import（jsdom 下也能测）；真正画图才需要 CanvasRenderingContext2D。
 */
import { paintBuiltInFloorDropIcon } from './floor-drop-icons.ts';
export { hasBuiltInFloorDropArt, paintBuiltInFloorDropIcon } from './floor-drop-icons.ts';

/** 一格里的掉落物：从 `LootDrop.fromType` 来。形如 `item:<id>` 的是具体物品；老写法（兵种 id / `key`）兼容。 */
export interface FloorDropEntry {
  /** 掉落来源（`item:<id>` / `key` / 兵种 id） */
  fromType: string;
  /** 这一件还剩几次（不影响画什么，只给需要显示的画师） */
  left?: number;
}

/**
 * 一格最多按「散开的小图」画几件。超过它就画成「垃圾堆」——底板 + 上面只放前 3 个图标。
 * 用户原话：「3个以内……散布在格子里面，大于3个就画成一个'垃圾堆'上面放前3个物品图标」。
 */
export const FLOOR_DROP_SPREAD_MAX = 3;
/** 垃圾堆上最多放几个图标（= 前 3 个）。 */
export const FLOOR_DROP_PILE_ICONS = 3;

export interface FloorDropSlot {
  /** 相对格子中心的比例（-0.5 ~ +0.5）：x 往右、y 往下 */
  dx: number;
  dy: number;
  /** 这一版里图标的大小（相对格子边长的比例） */
  size: number;
  /** 画在垃圾堆上面时，图标往上抬一点（0 = 不抬，散开时用 0） */
  lift: number;
  /** 对应第几件掉落（下标） */
  index: number;
}

export interface FloorDropLayout {
  /** 这一格按这个版本画：≤3 散开、>3 垃圾堆 */
  mode: 'spread' | 'pile';
  /** 这一格一共几件（包括垃圾堆里没显示出来的那些） */
  total: number;
  /** 要显示几个图标（散开 = 全部；垃圾堆 = 前 3 个） */
  shown: number;
  /** 每个图标画哪：相对格子中心的偏移与大小 */
  slots: FloorDropSlot[];
}

/**
 * 一格里 `count` 件掉落物怎么摆。
 *
 *   · 1~3 件：散开（1 件居中偏上；2 件左右；3 件三角）——都直接压在格子里，不叠垃圾堆底板；
 *   · 4 件及以上：`mode: 'pile'`，上面只给前 3 个位置（三角、略抬高），其余件不画出来，
 *     但 `total` 保留着（画「+N」角标用得上）。
 */
export function floorDropLayout(count: number): FloorDropLayout {
  const total = Math.max(0, Math.floor(count));
  if (total <= 0) return { mode: 'spread', total: 0, shown: 0, slots: [] };
  if (total <= FLOOR_DROP_SPREAD_MAX) {
    const spread: Array<Pick<FloorDropSlot, 'dx' | 'dy'>> =
      total === 1
        ? [{ dx: 0, dy: -0.02 }]
        : total === 2
          ? [{ dx: -0.16, dy: 0.02 }, { dx: 0.16, dy: 0.02 }]
          : [{ dx: 0, dy: -0.13 }, { dx: -0.21, dy: 0.11 }, { dx: 0.21, dy: 0.11 }];
    return {
      mode: 'spread',
      total,
      shown: total,
      slots: spread.map((p, index) => ({ ...p, size: total === 1 ? 0.44 : total === 2 ? 0.35 : 0.31, lift: 0, index })),
    };
  }
  // 垃圾堆：只放前 3 个图标，靠上一点（看起来像堆在垃圾堆上）
  const pile: Array<Pick<FloorDropSlot, 'dx' | 'dy'>> = [
    { dx: -0.17, dy: 0.02 },
    { dx: 0.17, dy: 0.02 },
    { dx: 0, dy: -0.14 },
  ];
  return {
    mode: 'pile',
    total,
    shown: FLOOR_DROP_PILE_ICONS,
    slots: pile.map((p, index) => ({ ...p, size: 0.3, lift: 0.05, index })),
  };
}

/** 老的「专属美术覆盖」接口（键 = `LootDrop.fromType`）。新代码优先按「物品图标」注册。 */
export interface FloorDropArt {
  /** 兜底色（不填默认金色 `#e0b04a`） */
  color?: string;
  /** 兜底角标字（不填默认：占位符图标） */
  glyph?: string;
  /** 真正往 canvas 上画：返回 true = 已画完（不再走通用绘制）；不填/返回 false = 走通用绘制 */
  paint?: (ctx: CanvasRenderingContext2D, x: number, y: number, info: FloorDropPaintInfo) => boolean;
}

/** 画的时候传给 `paint` 的信息 */
export interface FloorDropPaintInfo {
  /** 整个格子这一版要画的布局（散开/垃圾堆 + 每个图标位置） */
  layout: FloorDropLayout;
  /** 这一格所有掉落（顺序 = `state.drops` 里的顺序） */
  items: FloorDropEntry[];
  /** 这一格有没有远征钥匙（`fromType === 'key'`）——老逻辑里要单独画个小金点 */
  hasKey: boolean;
  /** 触发这次专属绘制的那件美术 */
  custom?: FloorDropArt;
}

/** 物品小图的 URL 表（键 = `item:<id>`） */
const iconUrls = new Map<string, string>();
/** 老接口：按 fromType 注册专属覆盖 */
const registered = new Map<string, FloorDropArt>();

/** 给某件物品注册小图（url 可以是普通图片 / data URI；以后换成真美术只改这里的数据）。 */
export function registerFloorDropIcon(itemId: string, url: string): void {
  iconUrls.set(itemId.startsWith('item:') ? itemId : `item:${itemId}`, url);
}

/** 取消某件物品的小图（回落到占位符）。 */
export function unregisterFloorDropIcon(itemId: string): void {
  iconUrls.delete(itemId.startsWith('item:') ? itemId : `item:${itemId}`);
}

/** 某条掉落的小图 URL（没有就 undefined → 画占位符）。 */
export function floorDropIconUrl(fromType: string): string | undefined {
  return iconUrls.get(fromType);
}

/** 给某类地上掉落注册专属美术（老接口，兼容 2026-12-21 的写法）。 */
export function registerFloorDropArt(fromType: string, art: FloorDropArt): void {
  registered.set(fromType, art);
}

/** 取消某类掉落的专属美术。 */
export function unregisterFloorDropArt(fromType: string): void {
  registered.delete(fromType);
}

/** 清空全部注册（测试用）。 */
export function clearFloorDropArt(): void {
  registered.clear();
  iconUrls.clear();
  imageProvider = null;
  imgCache.clear();
}

/** 这一格（按掉落项的 `fromType` 找）有没有专属美术。 */
export function floorDropArtOf(fromType: string): FloorDropArt | undefined {
  return registered.get(fromType);
}

/**
 * 图片加载器接口（画的时候用来取真美术）。
 * 默认实现挂在 HTMLImageElement 上（第一次加载中 / 失败 → null，调用方先画占位符）。
 */
export interface FloorDropImageProvider {
  /** 拿一张已经载好的图（没载好/加载失败 → null，此时画占位符） */
  get(url: string): CanvasImageSource | null;
}

let imageProvider: FloorDropImageProvider | null = null;
/** 测试或以后换加载器用：传 null 恢复默认。 */
export function setFloorDropImageProvider(p: FloorDropImageProvider | null): void {
  imageProvider = p;
}

const imgCache = new Map<string, HTMLImageElement | 'error'>();
function defaultImage(url: string, win: Window | undefined): CanvasImageSource | null {
  const Img = (win as unknown as { Image?: new () => HTMLImageElement } | undefined)?.Image;
  if (!win || typeof Img !== 'function') return null;
  let img = imgCache.get(url);
  if (img === 'error') return null;
  if (!img) {
    const el = new Img();
    imgCache.set(url, el);
    img = el;
    el.onload = () => { imgCache.set(url, el); };
    el.onerror = () => { imgCache.set(url, 'error'); };
    el.src = url;
    return null; // 刚设 src 还没载好：这帧先画占位符，加载完下一帧就是小图
  }
  return img.complete && img.naturalWidth > 0 ? img : null;
}

/**
 * 画「占位符图标」——以后有真美术之前，所有物品都用它（**兜底美术**）。
 *
 * 一只小布袋的形状（沙色底 + 棕色收口 + 一点高光），不写任何字——缩小到几个像素时
 * 字会糊成黑点，反而看不清是什么。用户要的是「兜底用的占位符美术图标」，不是数字。
 * 坐标 `(x, y)` = 图标中心，`size` = 图标边长（像素）。
 */
export function paintFloorDropPlaceholder(ctx: CanvasRenderingContext2D, x: number, y: number, size: number): void {
  const r = Math.max(1.5, size / 2);
  ctx.save();
  // 影子
  ctx.beginPath();
  ctx.ellipse(x, y + r * 0.86, r * 0.8, r * 0.26, 0, 0, Math.PI * 2);
  ctx.fillStyle = 'rgba(0,0,0,0.22)';
  ctx.fill();
  // 袋身
  ctx.beginPath();
  ctx.moveTo(x - r * 0.62, y - r * 0.22);
  ctx.quadraticCurveTo(x - r * 0.95, y + r * 0.82, x, y + r * 0.86);
  ctx.quadraticCurveTo(x + r * 0.95, y + r * 0.82, x + r * 0.62, y - r * 0.22);
  ctx.closePath();
  ctx.fillStyle = '#d8b370';
  ctx.fill();
  ctx.lineWidth = Math.max(0.9, size * 0.07);
  ctx.strokeStyle = '#6a4a1d';
  ctx.stroke();
  // 袋口（一根扎起来的绳子）
  ctx.beginPath();
  ctx.moveTo(x - r * 0.42, y - r * 0.36);
  ctx.quadraticCurveTo(x, y - r * 0.62, x + r * 0.42, y - r * 0.36);
  ctx.strokeStyle = '#8a5a22';
  ctx.lineWidth = Math.max(1, size * 0.09);
  ctx.lineCap = 'round';
  ctx.stroke();
  // 高光
  ctx.beginPath();
  ctx.ellipse(x - r * 0.28, y + r * 0.08, r * 0.16, r * 0.26, -0.45, 0, Math.PI * 2);
  ctx.fillStyle = 'rgba(255,255,255,0.34)';
  ctx.fill();
  ctx.restore();
}

/**
 * 画「垃圾堆」底板（>3 件时用）：带投影与战利品碎箱/帆布/金属反光的杂物堆，托住上方前 3 个图标。
 * `(x, y)` = 格子中心（和图标位置同一套坐标）；`size` = 格子边长（像素）。
 */
export function paintFloorDropPile(ctx: CanvasRenderingContext2D, x: number, y: number, size: number): void {
  const w = size * 0.78;
  const h = size * 0.44;
  ctx.save();
  // 贴地暗影
  ctx.beginPath();
  ctx.ellipse(x, y + size * 0.17, w * 0.54, h * 0.52, 0, 0, Math.PI * 2);
  ctx.fillStyle = 'rgba(0,0,0,0.28)';
  ctx.fill();
  // 主杂物土丘/麻布底堆
  ctx.beginPath();
  ctx.ellipse(x, y + size * 0.12, w / 2, h / 2, 0, 0, Math.PI * 2);
  ctx.fillStyle = '#7c6a51';
  ctx.fill();
  ctx.strokeStyle = '#3d3123';
  ctx.lineWidth = Math.max(0.9, size * 0.035);
  ctx.stroke();
  // 受光麻布褶与散落木箱/金属碎件
  ctx.fillStyle = '#a48f6e';
  ctx.beginPath();
  ctx.ellipse(x - w * 0.16, y + size * 0.07, w * 0.18, h * 0.24, -0.2, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#8b5e34';
  ctx.fillRect(x + w * 0.08, y + size * 0.04, w * 0.17, h * 0.34);
  ctx.fillStyle = '#cbd5e1';
  ctx.beginPath();
  ctx.ellipse(x - w * 0.24, y + size * 0.13, w * 0.08, h * 0.13, 0.5, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#d4a24c';
  ctx.beginPath();
  ctx.ellipse(x + w * 0.02, y + size * 0.16, w * 0.09, h * 0.14, 0.1, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

/**
 * 画一格里所有落地物品的小图（散开 / 垃圾堆 / 占位符）——**斜俯视与平面棋盘共用这一条**。
 *
 * @param ctx   canvas 2d 上下文（已经 setTransform 好，坐标即「格子投影后的像素」）
 * @param x     格子中心 x（像素）
 * @param y     格子中心 y（像素）
 * @param cell  这一格在屏幕上的边长（像素）——图标按它缩放
 * @param items 这一格的掉落（顺序 = `state.drops` 里的顺序，前 3 个用这个顺序）
 * @param opts.hasKey 有没有远征钥匙（`fromType === 'key'`），有就角上点个小金点
 * @returns true = 画了东西；false = 这一格没有需要画的东西
 */
export function paintFloorDrops(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  cell: number,
  items: readonly FloorDropEntry[],
  opts: { hasKey?: boolean; window?: Window } = {},
): boolean {
  if (items.length === 0) return false;
  const layout = floorDropLayout(items.length);
  const hasKey = opts.hasKey === true;
  // 这一格有没有专属 `paint`（老的按 fromType 注册的）——有就让它自己画完
  const custom = items.map((it) => floorDropArtOf(it.fromType)).find((a) => !!a?.paint);
  if (custom?.paint) {
    const info: FloorDropPaintInfo = { layout, items: [...items], hasKey, custom };
    try {
      if (custom.paint(ctx, x, y, info)) return true;
    } catch {
      /* 画师抛错就退回通用绘制，别让整个棋盘重绘崩 */
    }
  }

  const win = opts.window ?? (ctx.canvas?.ownerDocument?.defaultView ?? undefined);
  ctx.save();
  if (layout.mode === 'pile') paintFloorDropPile(ctx, x, y, cell);

  const shown = layout.slots.length;
  for (const slot of layout.slots) {
    const item = items[slot.index]!;
    const ix = x + slot.dx * cell;
    const iy = y + (slot.dy - slot.lift) * cell;
    const size = Math.max(8, slot.size * cell);
    const url = floorDropIconUrl(item.fromType);
    const img = url ? (imageProvider ? imageProvider.get(url) : defaultImage(url, win)) : null;
    if (img) {
      ctx.drawImage(img, ix - size / 2, iy - size / 2, size, size);
    } else if (!url && paintBuiltInFloorDropIcon(ctx, item.fromType, ix, iy, size)) {
      // 已用内置矢量美术绘制具体物品
    } else {
      paintFloorDropPlaceholder(ctx, ix, iy, size);
    }
  }

  // 老兜底的一点：远征钥匙单独画个小金点（放右下角，不抢物品图标）
  if (hasKey) {
    ctx.beginPath();
    ctx.arc(x + cell * 0.24, y + cell * 0.24, Math.max(2, cell * 0.06), 0, Math.PI * 2);
    ctx.fillStyle = '#c9a227';
    ctx.fill();
  }
  // 垃圾堆超过 3 件：角落里给一个「+N」小字（提示还有多少藏在堆里）
  if (layout.mode === 'pile' && layout.total > shown) {
    ctx.font = `bold ${Math.max(7, Math.round(cell * 0.2))}px system-ui, sans-serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    const plusX = x + cell * 0.3;
    const plusY = y - cell * 0.3;
    ctx.fillStyle = 'rgba(30,22,10,0.72)';
    ctx.beginPath();
    ctx.ellipse(plusX, plusY, cell * 0.13, cell * 0.11, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#ffe7a8';
    ctx.fillText(`+${layout.total - shown}`, plusX, plusY + 0.5);
  }
  ctx.restore();
  return true;
}
