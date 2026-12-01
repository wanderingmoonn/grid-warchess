/**
 * 接管层：**在 AI 之上**跑的那一层。
 *
 * ── 它为什么存在 ────────────────────────────────────────────────
 *
 * 单兵 AI（`unit-ai.ts` 的 `claim`）原本是"AI 跑的时候顺带问一句扩展"。
 * 那样有个躲不掉的毛病：**接线本身是 AI 版本的一部分**。
 * v1 接一次、v3 接一次、v4 再接一次；以后来 v5 或者某个新的敌人 AI，
 * 每一次都要再打一个补丁。
 *
 * 这一层把顺序反过来：
 *
 * ```
 *   aiNextAction(s)                      ← 唯一入口
 *      ├─ ① 接管层（本文件）：被接管的兵，这里就处理完，AI 根本看不到
 *      └─ ② AI 层（v1 / v3 / v4 / 空壳 / 以后任何版本）：只处理剩下的兵
 * ```
 *
 * 于是：**新 AI 版本零成本接入**（它只负责"剩下来的兵"）、
 * **空壳 AI 也能跑**（被接管的兵在 ① 就动完了，② 返回 null 就等于收手）。
 *
 * ── 权限边界（作者 2026-12-01 定）────────────────────────────────
 *
 * 接管**只管"这个兵做什么"**，管不了"这家造不造兵、升不升级、钱怎么花"。
 * 那些是席位级的决定，仍然归 AI。所以本文件只返回单兵动作，
 * 被拒的动作（招募 / 升级 / 结束回合）在 `unit-ai.ts` 的白名单里就挡掉了。
 *
 * ── 已知限制（写在这里，别假装没有）──────────────────────────────
 *
 * 被接管的兵对 AI 是**隐形的**：AI 算"我有几个兵能守这里"时看不到它，
 * 于是可能低估自己的实力。仙帝这种"就一个人"的情境无所谓；
 * 以后真有"一整队都被接管"的关卡，AI 的整体判断会偏。
 * 现阶段不做处理。
 */

import { playerView } from './fog.ts';
import { abilityApi, unitsOf } from './rules.ts';
import { sameTeam } from './query.ts';
import { seatsOf } from './types.ts';
import { aiActionKey, unitAiClaimsOf, unitAiOf } from './unit-ai.ts';
import type { Action, GameState, PlayerId, Unit } from './types.ts';

/**
 * 一个兵这回合的接管结果。
 *
 * `actions` 非空 = 它排好的动作，按顺序试。
 * `actions` 为空 = **接管了但原地不动**（仙帝待在沉眠地就是这种）。
 *
 * 注意：**没被接管不存成 `{ actions: [] }`**，而是这张表里压根没有这个兵
 * ——"接管了不说话"和"没接管"是两件事，用"有没有这个 key"区分。
 */
export interface UnitClaim {
  actions: Action[];
  reason?: string;
}

/**
 * 本回合的接管表。**存在局面里**（`GameState.aiUnitClaims`），一个回合一份。
 *
 * 为什么不放模块变量：AI 试走会跑同一套结算，模块级记录会被试走改乱；
 * 测试里连续几个同 seed 的小局面更会直接把上一局的表带过来。
 * 详细理由见 `types.ts` 里 `aiUnitClaims` 的注释。
 *
 * 为什么必须缓存：黑暗动乱里 `shadow-beast-edge` / `shade-spread` /
 * `shadow-lord-kite` / `blood-pool-seek` 等一长串召唤物**都带自己的 aiProfile**，
 * 仙帝一路召唤，一回合内会冒出一批。而主循环是"每拿一个动作就进一次"，
 * 不缓存就是「兵数 × 步数」次重复追问。
 */
/**
 * 这张表属于这一席吗？对不上就整张作废。
 *
 * **`turn` 和 `current` 两个都要看**：三人局里同一个 `s.turn` 内也会换席，
 * 只看 turn 会把上一席的接管表带过来——那一席的兵这会儿可能根本不在。
 */
function tableOf(s: GameState): NonNullable<GameState['aiUnitClaims']> {
  const t = s.aiUnitClaims;
  if (t && t.turn === s.turn && t.current === s.current) return t;
  /*
   * 不在局面里新建一张，**就地写回 s**。`s` 在 AI 决策期间是同一份对象
   * （`applyAction` 之前不改），所以这一手之内所有调用看到的都是这张表。
   * 换手时 `doEndTurn` 会推进 turn/current，下一次进来自然对不上，重开一张。
   */
  const fresh = { turn: s.turn, current: s.current, claims: {}, asked: [] };
  s.aiUnitClaims = fresh;
  return fresh;
}

/** 丢掉缓存。换局 / 重开 / 测试开始时调用 */
export function resetUnitClaimCache(): void {
  /* 存的是局面字段，没有全局状态可清；留给测试调用保持接口稳定 */
}

/** 一个席位的敌人 / 自己人（含同盟队友）。和 AI 内部那套口径一致 */
function sidesOf(s: GameState, me: PlayerId): { foes: Unit[]; allies: Unit[] } {
  const foes: Unit[] = [];
  const allies: Unit[] = [];
  for (const seat of seatsOf(s)) {
    if (sameTeam(s, seat, me)) allies.push(...unitsOf(s, seat));
    else foes.push(...unitsOf(s, seat));
  }
  return { foes, allies };
}

/**
 * 这个兵这一回合被接管了吗？问过就记下来，本回合不再问。
 *
 * 注意 `own` 传空数组：接管层的语义是"**先问扩展，它说了算**"，
 * 不给它看 AI 本来打算干什么。否则扩展会开始模仿 AI，
 * 那就又变回"AI 主导"了——这一层存在的意义正是反过来的。
 */
function claimOf(s: GameState, view: GameState, u: Unit, sides: { foes: Unit[]; allies: Unit[] }): UnitClaim | null {
  const t = tableOf(s);
  if (t.asked.includes(u.id)) return t.claims[u.id] ?? null;

  t.asked.push(u.id);
  const def = view.unitTypes[u.type];
  if (!def) return null;
  /* 没写 aiProfile / 自主分 ≤ 0 的兵连表都不查——这一条保证了绝大多数兵零开销 */
  if (!unitAiOf(view, u)) return null;

  const claim = unitAiClaimsOf({
    view,
    unit: u,
    def,
    api: abilityApi,
    own: [],
    rejected: new Set(),
    foes: sides.foes,
    allies: sides.allies,
  });
  if (claim === null) return null;
  const rec: UnitClaim = { actions: claim.actions, reason: claim.reason };
  t.claims[u.id] = rec;
  return rec;
}

/**
 * 接管层主入口：**返回一个"该由接管层执行"的动作**，没有就返回 null。
 *
 * 调用方（所有 AI 版本的唯一入口）应该**先调它**：
 *
 * ```ts
 * const claimed = nextClaimedAction(s, rejected);
 * if (claimed) return claimed;          // 接管层说了算，AI 不用管
 * return aiNextAction(s, budget, rejected);   // 剩下的兵交给 AI
 * ```
 *
 * `rejected` 用调用方那一份：被规则拒过的动作不该反复提，
 * 这个去重和 AI 内部是同一套。
 *
 * ── 扫的顺序 ──────────────────────────────────────────────────
 *
 * 按 `s.units` 的自然顺序（出兵的先后）。**不按"哪个更急"排**——
 * 接管层没有全局视野，排序会引入 AI 该做的判断。
 * 一个兵这一手做完了，下一手回来继续扫，自然轮转。
 */
export function nextClaimedAction(s: GameState, rejected: ReadonlySet<string>): Action | null {
  const me = s.current;
  /*
   * 雾图：扩展只能看到 AI 能看到的那一份，不然 boss 会隔墙开大。
   * `.state` 才是被裁过的局面——`PlayerView` 外层是给界面用的。
   */
  const view = playerView(s, me, false, true).state;
  const sides = sidesOf(view, me);

  for (const u of view.units) {
    if (u.owner !== me || u.hp <= 0) continue;
    /* 本回合已经动完的兵不必再问：问了也白问，还多烧一次 handler */
    if (u.acted && u.moved) continue;

    const claim = claimOf(s, view, u, sides);
    if (!claim) continue;

    for (const action of claim.actions) {
      if (rejected.has(aiActionKey(action))) continue;
      return action;
    }
    /*
     * 这一个兵的动作都被拒了（或者它本来就说"原地不动"）。
     * **继续扫下一个**，不能因为它就整层放弃——别的兵可能还有话说。
     */
  }
  return null;
}

/**
 * 本回合**被接管、且这一手没有动作可做**的兵。
 *
 * AI 层要用它把这些兵从名单里**剔掉**——否则会出现最难看的一种错：
 * 扩展说"你待着别动"，AI 转头就派它去打人。
 *
 * 为什么单列一个函数而不是让 `nextClaimedAction` 返回"停手"：
 * AI 的出口类型是 `Action | null`，`null` 的语义已经定死是"收手"。
 * 硬塞一个新语义进去，所有 AI 版本都要改——那句"新 AI 零成本接入"就废了。
 * 让 AI 从名单里减掉这些兵，是唯一不用动 AI 逻辑的做法。
 */
export function claimedIdleIds(s: GameState): ReadonlySet<string> {
  const t = s.aiUnitClaims;
  if (!t || t.turn !== s.turn || t.current !== s.current) return EMPTY_IDS;
  const out = new Set<string>();
  for (const [id, rec] of Object.entries(t.claims)) if (rec.actions.length === 0) out.add(id);
  return out;
}

const EMPTY_IDS: ReadonlySet<string> = new Set();

/**
 * 这个兵本回合被接管了吗（只读查询，给诊断和测试用）。
 *
 * 返回 null 有可能是"没接管"，也有可能是"还没问过"。
 * 想要确定的答案请用 `nextClaimedAction` 走一遍主流程。
 */
export function claimedOf(s: GameState, unitId: string): UnitClaim | null {
  const t = s.aiUnitClaims;
  if (!t || t.turn !== s.turn || t.current !== s.current) return null;
  return t.claims[unitId] ?? null;
}

/** 本回合被接管的兵有多少个（只给日志 / 诊断用） */
export function claimedCount(s: GameState): number {
  const t = s.aiUnitClaims;
  if (!t || t.turn !== s.turn || t.current !== s.current) return 0;
  return Object.keys(t.claims).length;
}
