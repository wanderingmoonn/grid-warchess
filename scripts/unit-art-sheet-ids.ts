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
  {
    label: '★ 火箭发射井（2×2 · 420金）',
    opts: { ...makeOpts('rocket_silo', 'A'), footprint: 2 },
    scale: REAL,
    footprint: 2,
  },
  {
    label: '★ 小型火箭井（1×1 · 340金）',
    opts: makeOpts('rocket_silo_light', 'A'),
    scale: REAL,
    footprint: 1,
  },
  {
    label: '★ 重型火箭井（2×2 · 760金）',
    opts: { ...makeOpts('rocket_silo_heavy', 'A'), footprint: 2 },
    scale: REAL,
    footprint: 2,
  },
  {
    label: '★ 高级火箭井（1×1 · 1150金）',
    opts: makeOpts('rocket_silo_advanced', 'A'),
    scale: REAL,
    footprint: 1,
  },
  { label: '★ 导弹发射井（1×1 · 380金）', opts: makeOpts('missile_silo', 'A'), scale: REAL, footprint: 1 },
  { label: '★ 太阳能舱（1×1 · 240金）', opts: makeOpts('station-solar', 'A'), scale: REAL, footprint: 1 },
  { label: '★ 维生仓（1×1 · 360金）', opts: makeOpts('station-life-support', 'A'), scale: REAL, footprint: 1 },
  { label: '★ 推进器舱（1×1 · 420金）', opts: makeOpts('station-thruster', 'A'), scale: REAL, footprint: 1 },
  /* 放大的推进器舱：专门用来看喷管的立体感（2.2 倍） */
  { label: '推进器舱放大 2.2×（看喷管体积）', opts: makeOpts('station-thruster', 'A'), scale: REAL * 2.2, footprint: 1 },
  { label: '★ 遥感模块（1×1 · 380金）', opts: makeOpts('station-remote', 'A'), scale: REAL, footprint: 1 },
  { label: '★ 微重力研究室（1×1 · 450金）', opts: makeOpts('station-lab-gravity', 'A'), scale: REAL, footprint: 1 },
  { label: '★ 材料研究室（1×1 · 450金）', opts: makeOpts('station-lab-material', 'A'), scale: REAL, footprint: 1 },
  { label: '★ 通讯模块（1×1 · 340金）', opts: makeOpts('station-comm', 'A'), scale: REAL, footprint: 1 },
  { label: '★ 核心舱（1×1 · 站的主体）', opts: makeOpts('station-core', 'A'), scale: REAL, footprint: 1 },
  { label: '★ 攻击型机械臂（1×1 · 620金）', opts: makeOpts('station-cannon', 'A'), scale: REAL, footprint: 1 },
  { label: '★ 舱口（1×1 · 350金）', opts: makeOpts('station-hatch', 'A'), scale: REAL, footprint: 1 },
  { label: '★ 太空装甲（1×1 · 300金）', opts: makeOpts('station-armor', 'A'), scale: REAL, footprint: 1 },
];
