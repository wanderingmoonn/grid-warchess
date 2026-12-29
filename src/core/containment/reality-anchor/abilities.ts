/**
 * 现实稳定锚的能力定义（三条，光环初始信息深度都是 90 —— 可花钱提升；见 `depth.ts`）：
 *   · `reality-anchor-aura`          建筑「现实稳定锚」——光环半径 2
 *   · `reality-anchor-cart-aura`     可移动形态「可移动现实稳定锚」——光环半径 1
 *   · `personal-reality-anchor-aura` 物品「单兵现实稳定锚」——携带者光环半径 1
 *
 * 效果的实现在 `aura.ts` 的 `realityAnchorReject`（走核心统一闸门 `rejectEffect`）；
 * 能力本身只是「初始深度 90 + 名字/说明」的载体。
 */
import type { AbilityDef } from '../../abilities.ts';
import {
  ANCHOR_AURA_ABILITY,
  ANCHOR_AURA_DEPTH,
  ANCHOR_AURA_RADIUS,
  ANCHOR_CART_AURA_ABILITY,
  ANCHOR_CART_AURA_RADIUS,
  ANCHOR_DEPTH_KEY,
  PERSONAL_ANCHOR_AURA_ABILITY,
  PERSONAL_ANCHOR_AURA_RADIUS,
  REALITY_ANCHOR,
  REALITY_ANCHOR_CART,
} from './data.ts';
import { anchorDepthOf, inheritAnchorDepth } from './depth.ts';

const summaryOf = (radius: number): string =>
  `半径 ${radius} 格：光环内所有信息深度大于 0 且小于光环深度（初始 ${ANCHOR_AURA_DEPTH}，可提升）的机制被无效化` +
  '（深度 0 的普通攻击/普通状态照常；深度 ≥ 光环深度的不受影响）。';

export const ANCHOR_AURA_ABILITY_DEF: AbilityDef = {
  id: ANCHOR_AURA_ABILITY,
  name: '现实稳定光环',
  summary: summaryOf(ANCHOR_AURA_RADIUS),
  group: 'support',
  infoDepth: ANCHOR_AURA_DEPTH,
};

export const ANCHOR_CART_AURA_ABILITY_DEF: AbilityDef = {
  id: ANCHOR_CART_AURA_ABILITY,
  name: '现实稳定光环 · 可移动',
  summary: summaryOf(ANCHOR_CART_AURA_RADIUS),
  group: 'support',
  infoDepth: ANCHOR_AURA_DEPTH,
};

export const PERSONAL_ANCHOR_AURA_ABILITY_DEF: AbilityDef = {
  id: PERSONAL_ANCHOR_AURA_ABILITY,
  name: '现实稳定光环 · 单兵',
  summary: summaryOf(PERSONAL_ANCHOR_AURA_RADIUS),
  group: 'support',
  infoDepth: ANCHOR_AURA_DEPTH,
  hooks: {
    /* 2026-12-25：升级后制造/发出的单兵锚物品，深度和母体相同。
     * 正式入口是「制造单兵现实稳定锚」动作（`craft.ts`：制造时直接把母体深度写进物品 custom）。
     * 这里是对「物品第一次生效（进背包）」的兜底：若这件物品还没记深度（不是通过制造动作来的，
     * 比如上帝模式/关卡配置给的），就把它所属阵营里「当前场上最高深度」的锚的深度抄给它
     * （没有锚 → 保持默认初始深度）。旧实例（此前生产出来的，已有自己的深度记录或读成默认）→ 不动。 */
    onEquip: (c) => {
      const inst = c.inst as { custom?: Record<string, unknown> };
      if (inst.custom && inst.custom[ANCHOR_DEPTH_KEY] !== undefined) return; // 已经有深度：不动
      const owner = c.unit.owner;
      let best = 0;
      for (const o of c.state.units) {
        if (o.owner !== owner) continue;
        if (o.type !== REALITY_ANCHOR && o.type !== REALITY_ANCHOR_CART) continue;
        const d = anchorDepthOf(o);
        if (d > best) best = d;
      }
      if (best > ANCHOR_AURA_DEPTH) inheritAnchorDepth(inst, best);
    },
  },
};
