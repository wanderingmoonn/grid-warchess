/**
 * 收容包的**验收物品**（2026-12-21）。
 *
 * 只用于**验证「扩展包能带自己的物品、而核心不动」整条链路**——它不是真内容，
 * 不进掉落池、不进规则书、不刷进任何地图。
 *
 * 它跑一遍能证明的事（`scripts/test-rules.ts` 验收区两条用例）：
 *   · 开收容包：`EXPANSIONS` 里这个包的 `items` 有它，本局物品表（`state.itemTable`）
 *     查得到；
 *   · 放进单位（`addItem`）→ 槽位（`slot:'gear'`）没满就进得去、满了拦下；
 *   · 生效判定：`activate:'active'` 没点前是「未生效」，`useItemAction` 用一次后才算生效；
 *   · 对手视图可见性：`visible:'never'`，敌方视图里整件被抹掉、本人视图看得到；
 *   · 用完（`consume: true`）→ 实例从背包里拿掉（`removeItem`），单位背包恢复。
 *
 * 和 `proving-terrain.ts`（验收地形）、`proving-rule.ts`（验收子条目）是同一类：
 * 名字带「测试」两字，谁看到都知道它不是真内容。
 */
import type { ItemDef } from '../types.ts';
import { CONTAINMENT_ID } from './constants.ts';

/** 验收物品：槽位 gear、手动生效（点一下）、用一次就消失、只在本人视图里看得到 */
export const CONTAINMENT_PROVING_ITEM: ItemDef = {
  id: 'probe-item',
  name: '验收探针（测试物品）',
  summary: '收容包的验收用测试物品：不算正式内容，只在验收里出现。',
  owner: CONTAINMENT_ID,
  slot: 'gear',
  activate: 'active',
  visible: 'never',
  /* 2026-12-21 用户：探针不该泄漏到上帝模式「物品增删」面板 */
  hidden: true,
  consume: true,
  onDropOnDeath: 'destroy',
};

/** 收容包挂的物品清单（`CONTAINMENT.items` 直接引用它） */
export const CONTAINMENT_PROVING_ITEMS: readonly ItemDef[] = [CONTAINMENT_PROVING_ITEM];

export { CONTAINMENT_ID };
