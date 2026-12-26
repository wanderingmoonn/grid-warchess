/**
 * 「超感知」：这个单位的**视野不被遮挡**（地形高度、挡视线的单位都挡不住它）。
 *
 * 放在 `common/abilities/`：这是**包内共用能力**——目前「雕像」用，以后别的收容物
 * 也可能用（作者的判断：多数收容物能力不会共用，少数会；超感知是那个"可能会"的）。
 *
 * 实现不在能力钩子里，而是引擎在算视野时认这个能力 id（`query.inNaturalVision` /
 * `rules.visibleTilesOn` / `rules.tileVisibleTo` 里查 `abilities.includes('super-sense')`）——
 * 视野是几何，挂在能力上只登记这个名字和说明。
 */
import type { AbilityDef } from '../../../abilities.ts';

/** 「超感知」的兵种能力 id：这个单位的视野不被遮挡（地形/挡视线单位都挡不住它）。 */
export const SUPER_SENSE = 'super-sense';

/**
 * 「超感知」的信息深度（作者 2026-12-26 定：**100**）：
 *   · 用来对抗「能力隐形」（`hidden` 钩子，如黑色人影的 77）——`seeHidden` 钩子里
 *     「超感知深度 > 隐形深度」才看得穿（100 > 77 → 看得穿）。
 *   · 作者原话：超感知和隐形「从设计理念上来讲是相互冲突的」→ 需要信息深度裁决时机。
 *   · 只改这一个常量。
 */
export const SUPER_SENSE_DEPTH = 100;

export const SUPER_SENSE_ABILITY: AbilityDef = {
  id: SUPER_SENSE,
  name: '超感知',
  summary: '视野不被遮挡；并可在信息深度上**看穿**能力造成的隐形（深度高于隐形的深度才看得穿）。',
  group: 'move',
  infoDepth: SUPER_SENSE_DEPTH,
  hooks: {
    /* 看穿隐形（信息深度裁决）：超感知深度 > 隐形能力的深度 → 看得见（返回 true = 看穿） */
    seeHidden: (c) => {
      const hiddenDepth = typeof c.hiddenDepth === 'number' ? c.hiddenDepth : 0;
      /* 只跟「能力隐形」比（有 hiddenAbility）；状态给的隐匿（如刺客大师）不归它管 */
      if (c.hiddenAbility === undefined) return false;
      return SUPER_SENSE_DEPTH > hiddenDepth;
    },
  },
};

/**
 * 这个单位有没有「超感知」：视野不被遮挡（不看地形高度、不看挡视线的单位）。
 * 读的是**兵种定义**的 `abilities`（不是单位实例）——和引擎的判定同口径。
 */
export function hasSuperSense(
  s: { unitTypes: Record<string, { abilities?: readonly string[] } | undefined> },
  u: { type: string },
): boolean {
  const def = s.unitTypes[u.type];
  return !!def && (def.abilities ?? []).includes(SUPER_SENSE);
}
