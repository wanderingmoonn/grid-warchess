/**
 * **v5 的答题入口**（V5-2 第 4 步）。
 *
 * 架构：`docs/PLAN-V5-2-2026-12-09.md`。
 *
 * ── 它有多薄 ────────────────────────────────────────────────
 *
 * ```
 * 每手第一遍：事实层 → 线清单 → 处置层 → 一串动作，按顺序提交
 * 之后的调用： 直接从剩下的动作里取一个
 * ```
 *
 * **这一层故意没有任何判断**。判断在线清单里（`tasklines.ts`）和
 * 处置层里（`act.ts`），这里只负责"记着一手算出来的动作，一个一个交出去"。
 *
 * ── 为什么要"一手算一次"而不是"一个动作算一次" ─────────────────
 *
 * 引擎的调用方式是**一个动作问一次**（`aiNextAction` 返回一个 `Action`）。
 * 如果每次都重算线清单 + 重排动作，会有两个后果：
 *
 *   ① 慢（每手要建好几张距离场）；
 *   ② **同一个兵被反复派去同一格**——因为每次重算时局面已经变了，
 *      "离目标最近的兵"换了人。（v4 在这个坑里踩出过 4054 次
 *      "该单位本回合已经移动过"，见 `ai-v4.ts` 的注释。）
 *
 * 所以：**一手算一次，把动作排好队，一个一个交。**
 *
 * ── 现在的 v5 能做什么、不能做什么（2026-12-09）──────────────
 *
 * | 能做 | 不能做 |
 * |---|---|
 * | 朝目标走 | **造兵**（用户 15:17 定：历代都没解好，先不做） |
 * | 打射程内血最少的 | 分兵 / 拆兵（V5-3） |
 * | 多线并行（守 / 攻） | 经济兵上岗（`develop` 线空跑） |
 *
 * **所以这一版的分数不会好，这是预期的。** 目标是看"新架构的上限"，
 * 不是"立刻超过 v4"（用户 2026-12-09 15:26 明确要求：只看，不改代码）。
 */
import type { Action, GameState } from '../types.ts';
import type { AiBudget } from '../ai-meta.ts';
import { aiActionKey } from '../ai-meta.ts';
import { nextClaimedAction, primeUnitClaims } from '../unit-ai-turn.ts';
import { DEFAULT_BUDGET } from '../ai-meta.ts';
import { buildWorld } from './world.ts';
import { makeLines } from './tasklines.ts';
import { act } from './act.ts';
import { planRecruit } from './recruit.ts';

/**
 * 一手算出来的动作队列（按提交顺序）。
 *
 * 存成模块级的 Map（局面对象 → 队列），而不是"全局一个变量"：
 * 一次模拟里可能有多个局面同时存在（联机 / 回放），用全局变量会串。
 */
const planByState = new WeakMap<object, Action[]>();
/** 上一手用的是哪个局面（用来判断"要不要重算"） */
let lastState: object | null = null;
/** 上一手算的是哪一手的计划（`"<玩家>:<手数>"`） */
let lastPlanKey = '';

/**
 * **保证"这一手已经有计划"**——没有就现算一份。
 *
 * ⚠️ 这个函数的存在感很重要，之前它藏在主函数的 if 里，看代码时
 * 以为"每个动作都现算一遍"。实际上：
 *
 *   · **一手只算一次**（第一次被问时算），之后从队列里取；
 *   · 新的手 / 换了局面对象才重算。
 *
 * ── 为什么要"一手算一次"而不是"一个动作算一次" ─────────────
 *
 * 引擎是**一个动作问一次**。如果每次都重算：
 *
 *   ① 慢（每手要建好几张距离场）；
 *   ② **同一个兵会被反复派去同一格**——重算时局面已经变了，
 *      "离目标最近的兵"换了人。v4 在这个坑里踩出过 **4054 次**
 *      "该单位本回合已经移动过"。
 *
 * 所以：算一次，排队，一个一个交。
 *
 * ── 怎么判断"要不要重算" ────────────────────────────────────
 *
 * 引擎给的 `s` 是**同一个对象**、内容在变（动作结算后原地更新），
 * 所以不能靠"对象是不是新的"判断。用两个信号：
 *
 *   ① 换了局面对象（联机 / 回放里可能同时有几个）；
 *   ② `s.turn` 变了 → 新的一手。
 *
 * 队列里剩下的动作**在当前局面下是否还对得上**（那个兵还活着吗）
 * 这一版不查——出问题了再说。
 */
function ensurePlan(s: GameState, me: string): Action[] {
  const turnKey = `${me}:${s.turn}`;
  let queue = planByState.get(s as object);
  if (queue && lastState === (s as object) && lastPlanKey === turnKey) return queue;

  const world = buildWorld(s, me as never);
  const lines = makeLines({ s, world });

  /*
   * **先造兵，再走打**。
   *
   * 为什么造兵排在前面：造兵花的是"这一手开始时的钱"，
   * 而且新兵这一手就站在城里（不能动）。如果排在走打之后，
   * 会出现"先算好了谁去哪，结果造出来的兵占了格子"的冲突。
   *
   * ⚠️ 顺序不是最优，只是"不冲突"。真正的先后是"如何花钱"那个待办问题。
   */
  const recruit = planRecruit({ s, me: me as never, world });
  const { actions } = act({ s, me: me as never, lines });
  queue = [...recruit.actions, ...actions];
  planByState.set(s as object, queue);
  lastState = s as object;
  lastPlanKey = turnKey;
  return queue;
}

export function aiNextActionV5(
  s: GameState,
  _budget: AiBudget = DEFAULT_BUDGET,
  rejected: ReadonlySet<string> = new Set(),
): Action | null {
  /*
   * **接管层优先**（和 v1/v3/v4 同一行）。
   * 被扩展接管的兵在这一行就处理完了，下面整套 v5 根本看不到它。
   */
  const claimed = nextClaimedAction(s, rejected);
  if (claimed) return claimed;
  primeUnitClaims(s);

  const me = s.current;

  /* 这一手的计划（没有就现算一份；**一手只算一次**） */
  const queue = ensurePlan(s, me);

  /*
   * 从队列里取第一个**没被拒过**的动作。
   *
   * "被拒"要跳过而不是重算：如果某个动作引擎不收，重算会得到同一个动作，
   * 变成死循环（v4 在这个坑里花了很久）。跳过它，交下一个。
   */
  while (queue.length > 0) {
    const next = queue.shift()!;
    if (rejected.has(aiActionKey(next))) continue;
    return next;
  }

  /*
   * 队列空了 = 这一手没别的事可做。
   * **返回 null 让引擎结束回合**——不要在这里偷偷造兵或做别的。
   */
  return null;
}

export const aiNextAction = aiNextActionV5;
