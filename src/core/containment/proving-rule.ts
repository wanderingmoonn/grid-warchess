/**
 * 收容包的**验收子条目**（收容物多样化重构 R2 / F 步）。
 *
 * 只用于**验证「扩展包可以带自己的子条目（世界规则）、且能单独开这一条」整条链路**
 * （A~E 步）——它不是真内容，不碰 7 只收容物、不带兵种/能力/地形/资源，不开局改任何
 * 数值、不刷任何日志（挂的 `onRuleEnabled` 只在收容包被 `TOGGLE_RULE` 动态打开时记一条
 * 调试日志，证明「规则开始生效时」这个口子通得过）。
 *
 * 它跑一遍能证明的事：
 *   · 只写 `probe-rule` 这个 id 进 `expansionIds`：这条子条目生效、**7 只收容物不进场**
 *     （`activeExpansions` 里没有 `containment` 包，`state.unitTypes` 里没有被启用的收容物）；
 *   · 用 `TOGGLE_RULE` 把它打开：`onRuleEnabled` 调到一次（战报/钩子口子通）；
 *   · 关掉它：不调 `onRuleEnabled`。
 */
import type { Expansion } from '../expansions.ts';
import { CONTAINMENT_ID } from './constants.ts';
import { HALVING_RULE } from './halving/rule.ts';
import { DAWN_TIME_RULE } from './dawn-time/rule.ts';
import { NORMAL_RULE } from './normal/rule.ts';
import { DEATH_END_RULE } from './death-end/rule.ts';

/** 验收子条目：名字带「测试」两字，谁看到都知道它不是真内容 */
export const CONTAINMENT_PROVING_RULE: Expansion = {
  id: 'probe-rule',
  name: '验收探针（测试规则）',
  blurb: '收容包的验收用测试子条目：不算正式内容，只在验收里出现。',
  summary: '收容包的验收用测试子条目：不算正式内容，只在验收里出现。',
  /* 探针不该泄漏到扩展配置 UI 上（它在开局面板「收容」卡下面挂了颗勾选框） */
  hidden: true,
  // 注意：故意不写 `owner`——owner 是包级字段，子条目挂在 `CONTAINMENT.subRules` 上就够归属了
  hooks: {},
};

/** 收容包「子条目」这一层挂的清单（`CONTAINMENT.subRules` 直接引用它）
 * R4 / D 步「世界规则型收容物」：只有这一类进子条目。顺序按作者定的
 * 半衰期 → 破晓之时 → 常态 → 死亡终结；探针留着，F 步再删。 */
export const CONTAINMENT_SUB_RULES: readonly Expansion[] = [HALVING_RULE, DAWN_TIME_RULE, NORMAL_RULE, DEATH_END_RULE, CONTAINMENT_PROVING_RULE];

export { CONTAINMENT_ID };
