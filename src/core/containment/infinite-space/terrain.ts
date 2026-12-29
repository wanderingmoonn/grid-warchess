/**
 * 「出口」地形（无限空间特有：属性同平原，只换名字和颜色）。
 *
 * 单位踩上这一格 → 随机传送到地球上一个**可站立的格**（见 `hooks.ts` / `space.ts`）。
 * 刷新地形时：出口没了就在所有「视野外」的格子里随机重挑一格放回来（全场只有一个）。
 */
import type { TerrainDef } from '../../terrain-defs.ts';
import { INFINITE_ANOMALY, INFINITE_EXIT_TERRAIN, INFINITE_OWNER } from './data.ts';

export const INFINITE_EXIT_DEF: TerrainDef = {
  id: INFINITE_EXIT_TERRAIN,
  name: '出口',
  cost: 1,
  def: 0,
  height: 0,
  vision: 0,
  char: 'Q',
  note: '踩上去会被随机送回地球。',
  boards: ['earth'],
  owner: INFINITE_OWNER,
  surface: true,
  passage: 'ground',
  /* 出口地形美术：橙红色平原（和普通平原的灰绿一眼能分开，用户 2026-12-26 要求） */
  color: '#d9532b',
  traits: { 'containment:anomaly': INFINITE_ANOMALY },
};
