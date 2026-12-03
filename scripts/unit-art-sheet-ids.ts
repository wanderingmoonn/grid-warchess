/**
 * 对照图里要摆哪几格。单独放一个文件，改"拿谁跟谁比"时只动这里。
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

export interface Cell {
  label: string;
  opts: AngledUnitPaintOpts;
  scale: number;
}

/** 真实棋盘：一格约 19×√2 ≈ 26.9 像素（`angled-camera.ts` 的 BASE_SCALE） */
const REAL = 26.9 / 38;

export const ANGLE_TEST_IDS: Cell[] = [
  { label: '★ 新：火箭发射井（2×2，A 方）', opts: { ...makeOpts('rocket_silo', 'A'), footprint: 2 }, scale: REAL * 1.6 },
  { label: '参考：装配坞 armor_dock（era7）', opts: makeOpts('armor_dock', 'A'), scale: REAL },
  { label: '参考：现代联合作战中心 ct_industrial（era6）', opts: makeOpts('ct_industrial', 'A'), scale: REAL },
  { label: '参考：燃煤电站 armor_coal（era7）', opts: makeOpts('armor_coal', 'A'), scale: REAL },
];
