/**
 * 收容物 · 世界规则型 · 「半衰期」（R4 / D1）的常量。
 *
 * 2026-12-25 用户定：半衰期做成一条**能力**（`halving-decay`），信息深度 50——
 * 这样它能参与统一闸门 `rejectEffect` 的信息深度裁决（现实稳定光环初始 90，90 > 50 →
 * 光环覆盖到的地方，半衰期的减半被无效化）。
 *
 * 另加一个**裁决时机**：某个阵营的**每座城**（活着的城：有主且不是废墟）的**每一格**
 * 都被现实稳定光环覆盖到 → 裁决把这一方的半衰期无效化（对该阵营不生效）。
 */

/** 能力 id（也是减半这条路走 `rejectEffect` 时的 `sourceAbility`） */
export const HALVING_ABILITY = 'halving-decay';
/** 能力名 */
export const HALVING_ABILITY_NAME = '半衰期';
/** 信息深度：50（用户 2026-12-25 定；现实稳定锚初始 90 → 锚的光环能压过它） */
export const HALVING_DEPTH = 50;
