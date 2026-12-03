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
  /* ── 第 5 期：月球七件 ── */
  { label: '月球定居点 2×2', opts: { ...makeOpts('moon_settlement', 'A'), footprint: 2 }, scale: REAL, footprint: 2 },
  { label: '氦-3 采集站', opts: makeOpts('moon_helium3', 'A'), scale: REAL, footprint: 1 },
  { label: '钛采矿站', opts: makeOpts('moon_titanium', 'A'), scale: REAL, footprint: 1 },
  { label: '纪念碑', opts: makeOpts('moon_monument', 'A'), scale: REAL, footprint: 1 },
  { label: '质量投射器', opts: makeOpts('moon_mass_driver', 'A'), scale: REAL, footprint: 1 },
  { label: '接驳站 2×2', opts: { ...makeOpts('landing-pad', 'A'), footprint: 2 }, scale: REAL, footprint: 2 },
  { label: '货箱', opts: makeOpts('cargo-pod', 'A'), scale: REAL, footprint: 1 },
  /* ── 第 5 期：四种导弹 ── */
  { label: '集束导弹 射3', opts: makeOpts('missile-cluster', 'A'), scale: REAL, footprint: 1 },
  { label: '巡航导弹 射7', opts: makeOpts('missile-cruise', 'A'), scale: REAL, footprint: 1 },
  { label: '弹道导弹 射2', opts: makeOpts('missile-ballistic', 'A'), scale: REAL, footprint: 1 },
  { label: '拦截弹 射10', opts: makeOpts('missile-intercept', 'A'), scale: REAL, footprint: 1 },
  /* ── 放大看细节 ── */
  { label: '放大 定居点', opts: { ...makeOpts('moon_settlement', 'A'), footprint: 2 }, scale: REAL * 1.4, footprint: 2 },
  { label: '放大 氦-3', opts: makeOpts('moon_helium3', 'A'), scale: REAL * 2.0, footprint: 1 },
  { label: '放大 钛矿', opts: makeOpts('moon_titanium', 'A'), scale: REAL * 2.0, footprint: 1 },
  { label: '放大 纪念碑', opts: makeOpts('moon_monument', 'A'), scale: REAL * 1.8, footprint: 1 },
  { label: '放大 质量投射器', opts: makeOpts('moon_mass_driver', 'A'), scale: REAL * 1.7, footprint: 1 },
  { label: '放大 接驳站', opts: { ...makeOpts('landing-pad', 'A'), footprint: 2 }, scale: REAL * 1.4, footprint: 2 },
  { label: '放大 货箱', opts: makeOpts('cargo-pod', 'A'), scale: REAL * 2.0, footprint: 1 },
  { label: '放大 集束', opts: makeOpts('missile-cluster', 'A'), scale: REAL * 2.0, footprint: 1 },
  { label: '放大 巡航', opts: makeOpts('missile-cruise', 'A'), scale: REAL * 1.9, footprint: 1 },
  { label: '放大 弹道', opts: makeOpts('missile-ballistic', 'A'), scale: REAL * 1.8, footprint: 1 },
  { label: '放大 拦截', opts: makeOpts('missile-intercept', 'A'), scale: REAL * 1.9, footprint: 1 },
];
