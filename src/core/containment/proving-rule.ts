/**
 * 收容包「子条目」的清单（R4 / D 步「世界规则型收容物」；F 步清理验收探针之后只剩正式内容）。
 *
 * `CONTAINMENT.subRules` 直接引用这里的 `CONTAINMENT_SUB_RULES`：
 * 半衰期 → 破晓之时 → 常态 → 死亡终结。
 */
import type { Expansion } from '../expansions.ts';
import { HALVING_RULE } from './halving/rule.ts';
import { DAWN_TIME_RULE } from './dawn-time/rule.ts';
import { NORMAL_RULE } from './normal/rule.ts';
import { DEATH_END_RULE } from './death-end/rule.ts';

/** 收容包「子条目」这一层挂的清单（`CONTAINMENT.subRules` 直接引用它）
 * R4 / D 步「世界规则型收容物」：只有这一类进子条目。顺序按作者定的
 * 半衰期 → 破晓之时 → 常态 → 死亡终结。 */
export const CONTAINMENT_SUB_RULES: readonly Expansion[] = [HALVING_RULE, DAWN_TIME_RULE, NORMAL_RULE, DEATH_END_RULE];

