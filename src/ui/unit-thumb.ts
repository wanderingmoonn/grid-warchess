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
import { combatModel } from './combat-art.ts';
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

  /*
   * 单位美术是按「脚底 (x,y)、约 26 单位高」的 1 倍坐标画的（不画阵营环/血条，`bare`）。
   * 2026-12-18 作者：「外框不用画，直接把美术贴图画在这里；有小一圈且偏下」——所以：
   *   ① 画到一张足够大的临时画布上（留足 26 单位高的余量）；
   *   ② 量出**非透明像素**的包围盒（贴图真正的范围）；
   *   ③ 按正方形把它等比缩放到刚好装进 `px` 的方里、**居中**贴上——不留底边空隙，
   *      不因「脚底在下面 86%」而偏下。
   * 量不出（环境读不了像素）就退回原样整张贴（脚底 88%）。
   */
  const tmpSize = Math.max(px, 96);
  // 长枪、弓梢和炮口可能超出常规棋子的宽度，留足边距再测非透明包围盒。
  const scale = (tmpSize / (combatModel(artId) ? 52 : 38)) * (opts.scale ?? 1) * (opts.def?.artScale ?? 1);
  const tmp = doc.createElement('canvas');
  tmp.width = tmpSize;
  tmp.height = tmpSize;
  const tctx = tmp.getContext?.('2d') as CanvasRenderingContext2D | null;
  if (!tctx) return null;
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
    bare: true,
    scale,
    x: tmpSize / 2,
    y: tmpSize * 0.82,
    facing: 1 as const,
    unit: opts.unit,
  };
  try {
    paintAngledUnit(tctx, paintOpts);
  } catch {
    return null;
  }
  // ① 包围盒
  let bx0 = tmpSize, by0 = tmpSize, bx1 = 0, by1 = 0;
  let cropped = false;
  try {
    const img = tctx.getImageData(0, 0, tmpSize, tmpSize);
    const d = img.data;
    for (let yy = 0; yy < tmpSize; yy += 1) {
      for (let xx = 0; xx < tmpSize; xx += 1) {
        if (d[(yy * tmpSize + xx) * 4 + 3]! > 8) {
          if (xx < bx0) bx0 = xx;
          if (yy < by0) by0 = yy;
          if (xx > bx1) bx1 = xx;
          if (yy > by1) by1 = yy;
        }
      }
    }
    cropped = bx1 >= bx0 && by1 >= by0;
  } catch { cropped = false; }
  if (cropped) {
    const bw = bx1 - bx0 + 1;
    const bh = by1 - by0 + 1;
    const fit = Math.min(px / bw, px / bh);
    const dw = Math.max(1, Math.round(bw * fit));
    const dh = Math.max(1, Math.round(bh * fit));
    ctx.drawImage(tmp, bx0, by0, bw, bh, Math.round((px - dw) / 2), Math.round((px - dh) / 2), dw, dh);
  } else {
    ctx.drawImage(tmp, 0, 0, tmpSize, tmpSize, 0, 0, px, px);
  }
  // ② 雕像灰（和棋盘同口径）
  if (opts.mono) {
    try {
      const img = ctx.getImageData(0, 0, px, px);
      const d = img.data;
      for (let i = 0; i < d.length; i += 4) {
        const g = Math.round(d[i]! * 0.299 + d[i + 1]! * 0.587 + d[i + 2]! * 0.114);
        d[i] = g; d[i + 1] = g; d[i + 2] = g;
      }
      ctx.putImageData(img, 0, 0);
    } catch { /* 读不到像素就按彩色 */ }
  }
  return canvas.toDataURL('image/png');
}

/** 头像美术的 HTML（有贴图就 `<img>`，没有返回 null 让调用方走汉字） */
export function unitThumbHtml(opts: UnitThumbOpts, alt: string): string | null {
  const url = unitThumbDataUrl(opts);
  if (!url) return null;
  return `<img class="unit-chip-art" src="${url}" alt="${alt}" draggable="false">`;
}
