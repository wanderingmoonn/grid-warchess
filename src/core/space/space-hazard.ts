/**
 * 「恶劣外空环境」—— 月球与空间站共用的地图环境。
 *
 * ── 2026-12-03 步 2：一条拆成两条 ────────────────────────
 *
 * 原来是一条：护甲 ÷5 **且** 移动 ×0.5。拆开是因为它其实在说两件事：
 *
 *   低重力    移动 ×0.5（保底 1）—— 宇航服笨重，但再慢也能挪一格
 *   气压不足  护甲 ÷5（无保底）  —— 外空里没有空气挡碎片，穿什么甲都挡不住
 *
 * 拆开之后，以后可以做出"气压够但重力低"这种星球，
 * 而不是只有"能吃就全吃、不能吃就全不吃"。
 *
 * ── 这一步的效果**必须和改之前一模一样**（用户 2026-12-03 定）───────
 *
 * 所以两条的 id 暂时沿用了旧 id 的**前缀**：
 *
 *   space-vacuum:grav   ← 旧 id 加后缀
 *   space-vacuum:air
 *
 * 为什么不一上来就叫 `low-gravity` / `low-pressure`：
 * 现在"谁能免"还是靠 `hazard.id === 'space-vacuum'` 判的（宇航服、维生仓）。
 * 换 id 就得同时改判定，那是**两件事一起动**，出问题分不清是谁的锅。
 * 步 4 把豁免改成"按效果类型挂"时，会把这两个 id 换成正经名字。
 *
 * ── 谁能豁免 ────────────────────────────────────────────
 *
 * 航天员（本来就是为外空设计的）和维生仓覆盖范围内的人。
 * 判定在 `core/hazard.ts` 的注册钩子里，这里只定义"环境本身长什么样"。
 */

import type { HazardSpec } from '../types.ts';

/**
 * 旧的那一条（**保留**，给老存档用）。
 *
 * 老存档里 `board.hazard` 存的就是它。别删——删了那些存档一读进来，
 * 月球就变成"什么都没事"。
 */
export const SPACE_HAZARD: HazardSpec = {
  id: 'space-vacuum',
  name: '恶劣外空环境',
  armorDiv: 5,
  moveMul: 0.5,
  moveMin: 1,
};

/** 低重力：移动减半。id 沿用旧 id 的前缀，见文件头 */
export const LOW_GRAVITY: HazardSpec = {
  id: 'space-vacuum:grav',
  name: '低重力',
  moveMul: 0.5,
  moveMin: 1,
};

/** 气压不足：护甲 ÷5，无保底 */
export const LOW_PRESSURE: HazardSpec = {
  id: 'space-vacuum:air',
  name: '气压不足',
  armorDiv: 5,
};

/**
 * 月球/空间站现在挂的**两条**（替代原来那一条）。
 *
 * 加起来等于 `SPACE_HAZARD`：移动 ×0.5 + 护甲 ÷5，一个数都没改。
 * 有测试钉住这一点（`test-rules.ts` 的「环境拆成两条之后，月球/空间站表现不变」）。
 */
export const SPACE_HAZARDS: HazardSpec[] = [LOW_GRAVITY, LOW_PRESSURE];
