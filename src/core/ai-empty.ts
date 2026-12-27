/**
 * 空壳 AI：**什么都不做**，永远返回 `null`。
 *
 * ── 它为什么存在 ────────────────────────────────────────────────
 *
 * 接管层（`unit-ai-turn.ts`）的核心承诺是：**被扩展接管的兵不依赖 AI**。
 * 换新 AI、换更差的 AI、甚至没有 AI，它们照样动。
 *
 * 但"承诺"和"事实"之间隔着一整层代码。这个空壳就是用来**把承诺变成可验的东西**：
 * 接上它跑一局帝骸渡，如果仙帝还能回家、出山、打城，那才叫真的独立。
 *
 * 如果空壳下它不动，说明"接管高于 AI"这个前提不成立，整个方案要重想。
 * **所以这条验收必须排在改造仙帝之前。**
 *
 * ── 它同时是一个样板 ────────────────────────────────────────────
 *
 * 以后写任何新 AI（不管多简单），只要照这个形状导出 `aiNextAction`
 * 就够了——不用知道 `claim` 存在，不用处理扩展兵种。
 * 这就是"斩断联系"的收益。
 */

import { nextClaimedAction } from './unit-ai-turn.ts';
import type { Action, GameState } from './types.ts';

/**
 * 永远不自己做事。但**接管层照常跑**——这正是要验证的那条通路。
 *
 * 注意这里和 v1 / v3 / v4 的入口完全同构：第一行问接管层。
 * 差别只在第二行——它们会接着跑一整套 AI，这里是直接认输。
 */
export function aiNextAction(
  s: GameState,
  _budget?: unknown,
  rejected: ReadonlySet<string> = new Set(),
): Action | null {
  return nextClaimedAction(s, rejected);
}
