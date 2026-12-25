/**
 * 「绝对排斥动力装甲」的能力定义：「异常排斥」，信息深度 5000。
 *
 * 口径：只要涉及到穿戴者的影响，立刻做信息深度裁决——不管影响是不是
 * 来自深度 0 的「正常」单位；通过裁决**无效化**来实现「绝对排斥」；**内生损耗**
 * （中毒/腐烂/维护费这类 `attrition`）不无效化。
 *
 * 实现：核心的统一闸门 `ExpansionHooks.rejectEffect`（在伤害 / 状态 / 位移 / 心智 / 死亡
 * 五类入口问）：这里判「穿着装甲的目标 + 不是内生损耗 + 施压方深度 < 5000」→ 返回 `true`
 * = 无效化。不另挂 `diffStatusEffect` 等钩子（闸门是所有入口的总开关，避免两条路径各说各的）。
 */
import type { AbilityDef } from '../../abilities.ts';
import { TURN_START } from '../../ability-hooks.ts';
import { lookupAbility } from '../common/ability-lookup-hook.ts';
import { POWER_ARMOR, POWER_ARMOR_ABILITY, POWER_ARMOR_DEPTH } from './data.ts';
import { applyPowerArmorInvisible } from './invisible.ts';

/** 施压方深度（没有来源 = 0） */
function sourceDepthOf(id: string | undefined): number {
  if (id === undefined) return 0;
  const d = lookupAbility(id)?.infoDepth;
  return typeof d === 'number' && Number.isFinite(d) ? d : 0;
}

/** 这个单位穿着装甲（被动物品在背包里 = 生效中） */
export function isPowerArmorWearer(u: { items?: Array<{ id: string }> }): boolean {
  return (u.items ?? []).some((it) => it.id === POWER_ARMOR);
}

export const POWER_ARMOR_ABILITY_DEF: AbilityDef = {
  id: POWER_ARMOR_ABILITY,
  name: '异常排斥',
  summary:
    '凡是作用到穿戴者身上的影响（普通攻击、法术、状态、位移、心智、即死……）都先做信息深度裁决：' +
    `比它浅的（信息深度 < ${POWER_ARMOR_DEPTH}，含没有来源的普通影响）全部无效化。` +
    '中毒、腐烂这类内生损耗不在此列。穿戴者带「隐形」：出手才显形，下次自己回合开始恢复。',
  group: 'defense',
  infoDepth: POWER_ARMOR_DEPTH,
  hooks: {
    /* 物品第一次生效（进背包）→ 立刻贴「隐形」；
     * 之后每一回合自己回合开始重新贴回（出手 / 挨打会被核心摘掉）。 */
    onEquip: (c) => {
      applyPowerArmorInvisible(c.state, c.unit);
    },
    onTurnStart: [
      {
        stage: TURN_START.self + 20,
        apply: (c) => {
          if (!isPowerArmorWearer(c.self)) return;
          applyPowerArmorInvisible(c.state, c.self);
        },
      },
    ],
  },
};

/** 装甲的「统一闸门」实现（挂到 `CONTAINMENT.hooks.rejectEffect`） */
export function powerArmorReject(c: {
  target: { items?: Array<{ id: string }>; id?: string };
  sourceAbility?: string;
  source?: { id?: string };
  attrition?: boolean;
}): boolean {
  if (!isPowerArmorWearer(c.target)) return false;
  /* 内生损耗（中毒/腐烂/维护费）不无效化 */
  if (c.attrition === true) return false;
  /* 装甲自己贴的状态（「隐形」，来源 = 装甲自己的能力、施加者就是穿戴者自己）不挡——
   * 否则 5000 的 rejectEffect 会把「隐形」当 < 5000 的外部影响无效化。 */
  if (c.source !== undefined && c.source.id === c.target.id) return false;
  return sourceDepthOf(c.sourceAbility) < POWER_ARMOR_DEPTH;
}
