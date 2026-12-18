/**
 * 属性卡左上角的小头像（2026-12-18）：**画这个具体单位的美术贴图**，而不是兜底的汉字卡片。
 *
 * 为什么以前是汉字：`panel.ts` 的 `.unit-chip` 直接印 `def.short`（兵种的简称）。
 * 同一个兵种在具体单位上可能长得不一样——雕像（`custom['statue:artId']` 随机/沿用死者）、
 * 增殖蜡像（`custom['wax:artId']`）、以后别的 `*:artId` 扩展。所以这里按**具体单位**
 * 解析美术 id（`unitArtIdOf`，和棋盘渲染层同一份），再用棋盘同一支画笔 `paintAngledUnit`
 * 画到一张小画布上。
 *
 * 约定：
 *   · 画布是 2D 的（jsdom 没有），拿不到画笔返回 null → 调用方退回汉字卡片；
 *   · 美术没注册（模块没加载、这个兵种没有画师）也返回 null → 依旧汉字卡片；
 *   · 雕像美术一律灰度（和棋盘一致，见 `angled-board` 的 `mono`）。
 */
import type { PlayerId, UnitTypeDef } from '../core/types.ts';
import { hasAngledUnitArt, paintAngledUnit, unitArtIdOf } from './angled-units.ts';

export interface UnitThumbOpts {
  /** 单位类型 id（变体也行：`rg:`/`lv:`/`#g:` 由 `unitArtIdOf` 剥回原兵种） */
  type: string;
  def?: Pick<UnitTypeDef, 'artId' | 'maxHp' | 'artScale'> | null;
  owner: PlayerId;
  hp?: number;
  /** 单位级 custom（`*:artId` 键在这里） */
  custom?: Record<string, unknown> | null;
  /** 正方形边长（CSS 像素）；默认 30，按屏幕 dpr 放大画布 */
  size?: number;
  /** 雕像等：整体灰度 */
  mono?: boolean;
  /** 具体单位对象（透传给画笔：有些画笔读 `opts.unit`，如修真境界/重生的放大） */
  unit?: unknown;
  /** 重生放大之类额外倍数（不传 = 1） */
  scale?: number;
  /** 只拿 data URL、不建元素 */
  doc?: Document;
}

/**
 * 把这个具体单位的美术画成一张小 canvas 的 data URL。
 * 返回 `null` = 这个环境没 2D 画布 / 没画师 / 没美术 → 调用方退回汉字卡片。
 */
export function unitThumbDataUrl(opts: UnitThumbOpts): string | null {
  const doc = opts.doc ?? (typeof document !== 'undefined' ? document : undefined);
  if (!doc) return null;
  const artId = unitArtIdOf(opts.type, opts.def?.artId, opts.custom);
  if (!hasAngledUnitArt(artId)) return null;
  const size = Math.max(16, opts.size ?? 30);
  const dpr = Math.max(1, Math.min(3, (typeof window !== 'undefined' && window.devicePixelRatio) || 1));
  const px = Math.round(size * dpr);
  let canvas: HTMLCanvasElement;
  try {
    canvas = doc.createElement('canvas');
    canvas.width = px;
    canvas.height = px;
  } catch {
    return null;
  }
  const ctx = canvas.getContext?.('2d') as CanvasRenderingContext2D | null;
  if (!ctx) return null;

  // 单位美术以「脚底 (x,y)、约 26 单位高」的 1 倍坐标画；缩略图里把脚底放在下方 86% 处居中
  const scale = (px / 38) * (opts.scale ?? 1) * (opts.def?.artScale ?? 1);
  const x = px / 2;
  const y = px * 0.86;
  const paintOpts = {
    typeId: artId,
    owner: opts.owner,
    hp: opts.hp ?? opts.def?.maxHp ?? 1,
    maxHp: opts.def?.maxHp ?? 1,
    selected: false,
    target: false,
    dim: false,
    isMine: false,
    spent: false,
    moved: false,
    airborne: false,
    scale,
    x,
    y,
    facing: 1 as const,
    unit: opts.unit,
  };
  try {
    ctx.save();
    // 雕像灰：和棋盘走同一套像素后处理（画到离屏再灰度贴回）
    if (opts.mono) {
      const layer = doc.createElement('canvas');
      layer.width = px;
      layer.height = px;
      const lctx = layer.getContext?.('2d') as CanvasRenderingContext2D | null;
      if (lctx) {
        paintAngledUnit(lctx, paintOpts);
        try {
          const img = lctx.getImageData(0, 0, px, px);
          const d = img.data;
          for (let i = 0; i < d.length; i += 4) {
            const g = Math.round(d[i]! * 0.299 + d[i + 1]! * 0.587 + d[i + 2]! * 0.114);
            d[i] = g; d[i + 1] = g; d[i + 2] = g;
          }
          lctx.putImageData(img, 0, 0);
        } catch { /* 跨域/安全环境读不到像素：就按彩色画 */ }
        ctx.drawImage(layer, 0, 0);
        ctx.restore();
        return canvas.toDataURL('image/png');
      }
    }
    paintAngledUnit(ctx, paintOpts);
    ctx.restore();
    return canvas.toDataURL('image/png');
  } catch {
    return null;
  }
}

/** 头像美术的 HTML（有贴图就 `<img>`，没有返回 null 让调用方走汉字） */
export function unitThumbHtml(opts: UnitThumbOpts, alt: string): string | null {
  const url = unitThumbDataUrl(opts);
  if (!url) return null;
  return `<img class="unit-chip-art" src="${url}" alt="${alt}" draggable="false">`;
}
