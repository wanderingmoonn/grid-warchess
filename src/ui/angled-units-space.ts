/**
 * 太空扩展包（`space-age`）全 32 个单位的斜俯视微缩沙盘绘制表。
 *
 * 风格锚点：**直接接在 era7（装甲时代）后面**，不另起一套语言——
 * 冷硬军绿复合装甲 + 工业警示黄 + 暗钢骨架 + 战术青蓝光电，
 * 西北受光、东南背光，0.62~0.72px 克制描边，纯色块、无渐变、无发光、无动画。
 *
 * 分五期做（计划见 `docs/SPACE-2.2-HANDOVER.md` 第零节）：
 * - 第 1 期：火箭发射井（试水，验收通过与 era7/era6 并列对照）
 * - 第 2 期：其余 3 座井 + 导弹井 + 6 种桁架舱格
 * - 第 3 期：空间站 10 件
 * - 第 4 期：5 个人形宇航兵
 * - 第 5 期：月球 7 件
 *
 * 公用零件在 `angled-units-space-parts.ts`（`poly` / `seg` / `shadow` / `ring` /
 * `getSpaceMat` / `paintDigPlatform` / `paintRocket`）。
 * **那个文件不能 import 兵种定义**，原因见它的文件头。
 */

import type { AngledUnitPaintOpts, TeamClothPalette } from './angled-units.ts';
import type { Era1UnitSpec } from './angled-units-era1.ts';
import { paintRocketSilo } from './angled-units-space-parts.ts';

export const SPACE_UNIT_SPECS: Readonly<Record<string, Era1UnitSpec>> = {
  /*
   * 火箭发射井 · 420 金 · 2×2 · 时代 5 · 视野 4
   *
   * 脚下选中圈要覆盖 2×2 的整片场地（1×1 的默认 9.8 会缩在中间一小圈，
   * 看起来像只选中了半格）。`hitTop` 用 30：火箭头 + 服务塔都在这条线以内，
   * 点得到才点得动。
   */
  rocket_silo: { paint: paintRocketSilo, ringRx: 17.6, ringRy: 7.4, barY: 8.0, hitTop: 30 },
};

/** 供本文件内画法函数使用的队伍色别名（避免每处都写三遍） */
export type SpacePal = TeamClothPalette & { readonly _?: never };

export type SpacePaint = (ctx: CanvasRenderingContext2D, pal: SpacePal, opts: AngledUnitPaintOpts) => void;
