/**
 * 收容包的**验收地形**（2026-12-20，收容物多样化重构 R1 / F 步）。
 *
 * 只用于**验证「扩展包能带自己的地形、而核心不动」整条链路**（A~E 步）——
 * 它不是一个真内容，不进关卡、不进规则书、不刷进任何地图。
 *
 * 它跑一遍能证明的事（对应 `PLAN-TERRAIN-REFACTOR-2026-12-20.md` 的 F 步）：
 *   · 开收容包：能走（passage 'ground'）、能站、有防御（def 1）、规则书地形表能列、
 *     斜俯视有颜色（color）；
 *   · 关收容包读档：这一格读成 `void` + 警告（「属于「收容」」）——不是平原；
 *   · `terrainTableFor(['containment'])` 里有它、`terrainTableFor([])` 里没有。
 */
import type { TerrainDef } from '../terrain-defs.ts';
import { CONTAINMENT_ID } from './constants.ts';

/** 验收地形：名字带「测试」两字，谁看到都知道它不是真内容 */
export const CONTAINMENT_PROVING_TERRAIN: TerrainDef = {
  id: 'silt-probe',
  name: '淤泥探针（测试地形）',
  cost: 2,
  def: 1,
  height: 0,
  vision: 0,
  char: 'q',
  note: '收容包的验收用测试地形：不算正式内容，只在验收里出现。',
  boards: ['earth'],
  owner: CONTAINMENT_ID,
  /* 2026-12-21 用户：探针不该泄漏到上帝模式地形笔刷 / 百科 / 任何界面 */
  hidden: true,
  surface: true,
  passage: 'ground',
  color: '#7a6a4f',
};
