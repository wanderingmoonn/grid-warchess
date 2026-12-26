/**
 * 「巢穴」地形（死境中央 3×3，2026-12-26 用户：黑色，其他和平原一样）。
 *
 * 属性与平原完全一致（cost 1 / def 0 / height 0 / vision 0 / 平地可走），
 * 只有颜色和名字不同。
 */
import type { TerrainDef } from '../../terrain-defs.ts';
import { DEATH_GATE_OWNER, DEATH_GATE_ANOMALY, DEATH_NEST } from './data.ts';

export const DEATH_NEST_DEF: TerrainDef = {
  id: DEATH_NEST,
  name: '巢穴',
  cost: 1,
  def: 0,
  height: 0,
  vision: 0,
  char: 'N',
  note: '死境中央的一片漆黑之地。',
  boards: ['earth'],
  owner: DEATH_GATE_OWNER,
  surface: true,
  passage: 'ground',
  color: '#1a1620',
  traits: { 'containment:anomaly': DEATH_GATE_ANOMALY },
};
