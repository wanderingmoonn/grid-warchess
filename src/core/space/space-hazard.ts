/**
 * 外空环境的历史包袱（**现在只剩"读老存档"这一个用途**）。
 *
 * ── 2026-12-03 这三步的来龙去脉 ──────────────────────────
 *
 * 步 1：给 board 加了 `attrs`（重力/气压），环境还是手工配的。
 * 步 2：把「恶劣外空环境」一条拆成两条（低重力 / 气压不足），
 *       月球和空间站各挂两条，效果和原来一模一样。
 * 步 3：**改成从 attrs 推**。月球重力 23 → 低重力、气压 1 → 气压不足。
 *       月球和空间站上挂的那份 `hazards` 删掉了——效果完全由数值决定。
 *
 * ── 所以这个文件里只剩什么 ────────────────────────────
 *
 * | 常量 | 现在还有谁用 |
 * |---|---|
 * | `SPACE_HAZARD` | **只给老存档**：11～12 月的存档里 `board.hazard` 存的是它，读的时候还要认 |
 * | `LOW_GRAVITY` / `LOW_PRESSURE` / `SPACE_HAZARDS` | 只有测试在用（对拍"推算结果 == 手工配的那份"） |
 *
 * 真正生效的效果现在在 `core/hazard.ts` 的 `hazardsFromAttrs`：
 * 阈值（重力 < 30、气压 < 20）和系数（×0.5、÷5）都在那里，一个出处。
 *
 * 为什么不把这个文件删掉：删了 `SPACE_HAZARD`，老存档一读进来月球就变成
 * "什么都没事"。等确定没有老存档要读了再删。
 */

import type { HazardSpec } from '../types.ts';

/**
 * 旧的那一条（**保留**，给老存档用）。
 *
 * 别拿去挂在新图上——新图写 `attrs`，环境会自己推。
 */
export const SPACE_HAZARD: HazardSpec = {
  id: 'space-vacuum',
  name: '恶劣外空环境',
  armorDiv: 5,
  moveMul: 0.5,
  moveMin: 1,
};

/** 拆出来的第一条：低重力（只给测试对拍用） */
export const LOW_GRAVITY: HazardSpec = {
  id: 'space-vacuum:grav',
  name: '低重力',
  moveMul: 0.5,
  moveMin: 1,
};

/** 拆出来的第二条：气压不足（只给测试对拍用） */
export const LOW_PRESSURE: HazardSpec = {
  id: 'space-vacuum:air',
  name: '气压不足',
  armorDiv: 5,
};

/** 上面两条凑一起（只给测试对拍用） */
export const SPACE_HAZARDS: HazardSpec[] = [LOW_GRAVITY, LOW_PRESSURE];
