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
   * ── 三条尺寸的来由（2026-12-03 第 1 期返工，用户实机说"太小了"）──
   *
   * 踩过的坑：上一版按 1×1 的尺度画（台面半宽 13），指望渲染层把 2×2 放大，
   * 但渲染层**不放大**——它只是以两格中心为锚点画，`ringRx` 只影响选中圈，
   * 不影响模型本身。结果模型宽 35.2，占两格斜宽的 46%，而 era6/era7 的
   * 1×1 建筑都占 76%，所以井看着和民兵差不多大。
   *
   * 现在的口径：模型按两格画满（台面半宽 32、半高 16、火箭顶到 -37）。
   * 实测模型宽 64 局部单位 = 45px，占两格斜宽（53.8px）的 **84%**，
   * 和 era6/era7 的 1×1 建筑（占 76%）在同一档。
   *   - `ringRx` 26 / `ringRy` 9.2：脚下一圈**扁椭圆**，盖住两格的横宽又不溢出。
   *     别跟着模型给到 32——选中圈是菱形的，32 会伸到相邻格上去。
   *   - `barY` 10.4：血条压在台面前沿下方一点，不挡火箭。
   *   - `hitTop` 42：火箭头在 -37，留 5 的余量；这条也决定 2×2 的点击四边形高度。
   */
  rocket_silo: { paint: paintRocketSilo, ringRx: 26, ringRy: 9.2, barY: 10.4, hitTop: 42 },
};

/** 供本文件内画法函数使用的队伍色别名（避免每处都写三遍） */
export type SpacePal = TeamClothPalette & { readonly _?: never };

export type SpacePaint = (ctx: CanvasRenderingContext2D, pal: SpacePal, opts: AngledUnitPaintOpts) => void;
