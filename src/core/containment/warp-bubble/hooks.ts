/**
 * 曲速泡 · 扩展钩子（2026-12-25）。
 *
 * `onSpaceEnteredFromOutside`：被从外部带进这一局（螺旋路 / 资料卷 / 常态放出）→
 *   **建图 = 进场**：懒创建 6×6 全浅流的泡、挑好地球上的 4 入口 + 4 出口。
 *   返回 true 认领这次纳入。
 *
 * `onUnitStep`：单位每走一格（`doMove` 的 `movePath` 逐格通知）——
 *   · 落脚格是传送点 → 在对面造一个完全相同的复制品；
 *   · 身上带着"传送联系"、却离开了自己那个传送点格 → 对面那个单位挨 101% 无视护甲伤害。
 *
 * 另：`extraVisionBoard` 不给视野——异空间默认按图互不可见（讨论稿口径 4）；
 * 想知道里面有什么，只能在图列表里切换过去看。
 */
import type { ExpansionHooks } from '../../expansions.ts';
import { WARP_BUBBLE } from './data.ts';
import { ensureWarpBubble, getWarpTileLines } from './board.ts';
import { settleWarpDeath, settleWarpStep } from './warp.ts';
import { WARP_ABILITY } from './data.ts';

export const WARP_HOOKS: ExpansionHooks = {
  onSpaceEnteredFromOutside: (c) => {
    if (c.kind !== 'space' || c.id !== WARP_BUBBLE) return false;
    ensureWarpBubble(c.state, c.api.hashPick);
    return true;
  },
  onUnitStep: (c) => {
    settleWarpStep(
      c.state,
      c.unit,
      { x: c.fromX, y: c.fromY },
      { x: c.toX, y: c.toY },
      c.api as never,
    );
  },
  onUnitKilled: (c) => {
    settleWarpDeath(c.state, c.victim, c.api as never);
  },
  /* 格子「说明」：传送点只给上帝模式 / 旁观席位看（普通玩家不显示） */
  getTilePanelLines: (c) => getWarpTileLines(c.state, c.board ?? 'earth', c.x, c.y, { omniscient: c.omniscient }),
};

/** 曲速泡能力 id（给装配车间 / 测试用） */
export { WARP_ABILITY };
