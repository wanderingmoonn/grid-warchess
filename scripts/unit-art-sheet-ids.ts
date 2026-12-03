/**
 * 对照图里要摆哪几格。单独放一个文件，改"拿谁跟谁比"时只动这里。
 *
 * ── 尺寸口径（2026-12-03 第 1 期返工后定下）──
 *
 * 对照图**必须按真实棋盘的相对比例画**，否则看不出"我这台比它大还是小"。
 *
 * 真实棋盘：一格 ≈ 19×√2 ≈ 26.9 像素（`angled-camera.ts` 的 `BASE_SCALE`）。
 * 所以 `scale = REAL` 时，局部坐标的 38 单位正好是一格。
 *
 * 2×2 的单位**不会**在渲染层放大，它只是以两格中心为锚点、按自己的坐标画。
 * 所以对照图里 2×2 的参考格就画两格宽，模型自然显出"占满两格"。
 * `footprint` 字段只用来画脚下那圈参考格，不参与缩放。
 */

import type { AngledUnitPaintOpts } from '../src/ui/angled-units.ts';

function makeOpts(typeId: string, owner: 'A' | 'B' = 'A'): AngledUnitPaintOpts {
  return {
    typeId,
    owner,
    hp: 100,
    maxHp: 100,
    selected: false,
    target: false,
    dim: false,
    isMine: false,
    spent: false,
    moved: false,
    airborne: false,
    scale: 1,
    x: 0,
    y: 0,
    facing: 1,
  };
}

/** 一格 26.9 像素（真实棋盘）；局部坐标 38 单位 = 一格 */
export const REAL = 26.9 / 38;

export interface Cell {
  label: string;
  opts: AngledUnitPaintOpts;
  scale: number;
  /** 脚下参考格的边长（以"格"为单位）：1 或 2 */
  footprint: number;
}

export const ANGLE_TEST_IDS: Cell[] = [
  /* ── 第 4 期：五个宇航兵，一格大小（真实比例）── */
  { label: '航天员 220金 血24', opts: makeOpts('astronaut', 'A'), scale: REAL, footprint: 1 },
  { label: '航天工程师 300金 血36', opts: makeOpts('space_engineer', 'A'), scale: REAL, footprint: 1 },
  { label: '太空突击队 380金 血52', opts: makeOpts('space_trooper', 'A'), scale: REAL, footprint: 1 },
  { label: '轨道空降师 480金 血140', opts: makeOpts('orbital_trooper', 'A'), scale: REAL, footprint: 1 },
  { label: '轨道空天军 760金 血340', opts: makeOpts('orbital_guard', 'A'), scale: REAL, footprint: 1 },
  /* ── 放大 2 倍：看细节和级别的递进 ── */
  { label: '放大：航天员', opts: makeOpts('astronaut', 'A'), scale: REAL * 2.0, footprint: 1 },
  { label: '放大：工程师', opts: makeOpts('space_engineer', 'A'), scale: REAL * 2.0, footprint: 1 },
  { label: '放大：突击队', opts: makeOpts('space_trooper', 'A'), scale: REAL * 2.0, footprint: 1 },
  { label: '放大：空降师', opts: makeOpts('orbital_trooper', 'A'), scale: REAL * 1.85, footprint: 1 },
  { label: '放大：空天军', opts: makeOpts('orbital_guard', 'A'), scale: REAL * 1.6, footprint: 1 },
];
