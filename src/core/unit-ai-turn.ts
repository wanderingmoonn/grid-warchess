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
import { CORE_UNIT_AI } from './unit-ai-core.ts';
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
  /** 产出这条接管结果时的单位快照（坐标/移动/攻击状态），未变前不重复重算 */
  stamp?: string;
}

function claimStamp(u: Unit): string {
  return `${u.x},${u.y},${u.moved ? 1 : 0},${u.acted ? 1 : 0},${u.attacksLeft ?? ''}`;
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

/**
 * 这个兵这一回合还能不能做这类动作？按引擎自己的标记判断。
 *
 * 为什么不用 `rejected`：被拒的动作才进 `rejected`，**成功的不进**。
 * 而这里要挡的恰恰是"成功过的"——第一条 MOVE 成功了，第二手还提它。
 */
function alreadyDone(u: Unit, action: Action): boolean {
  switch (action.type) {
    case 'MOVE':
    case 'LOAD':
    case 'UNLOAD':
      return u.moved === true;
    case 'ATTACK':
    case 'SIEGE':
      /*
       * 有多次攻击的单位（burst > 1 / 孽蜥成长出的「攻击次数」）要看**剩余次数**，
       * 不是 `acted`：引擎只在 `attacksLeft <= 0` 时才把 `acted` 置 true（finishStrike），
       * 看 `acted` 会让它第 1 刀打完就"这兵做完了"——剩下 100 多次全废（作者 2026-12-17）。
       */
      return u.acted === true || (u.attacksLeft ?? 1) <= 0;
    case 'HERO_SKILL':
    case 'USE_DEVICE':
    case 'BUILD':
      return u.acted === true;
    default:
      return false;
  }
}

/**
 * 一个席位的敌人 / 自己人（含同盟队友）。和 AI 内部那套口径一致。
 *
 * 另外带上 `visible`（这一方看得见的格子）：核心那几种行为要靠它区分
 * "这片没敌人"和"这片我从没看过"——后者该去搜，前者该往别处走。
 */
function sidesOf(s: GameState, me: PlayerId, visible: ReadonlySet<number>): { foes: Unit[]; allies: Unit[]; visible: ReadonlySet<number> } {
  const foes: Unit[] = [];
  const allies: Unit[] = [];
  for (const seat of seatsOf(s)) {
    if (sameTeam(s, seat, me)) allies.push(...unitsOf(s, seat));
    else foes.push(...unitsOf(s, seat));
  }
  return { foes, allies, visible };
}

/**
 * 给扩展看的那份"局面"：**真局的单位 + view 的视野裁剪**。
 *
 * ── 为什么不直接传 `view` ──────────────────────────────────────
 *
 * `view` 是 `playerView().state`，一份独立克隆。扩展在 handler 里写
 * `unit.custom`（记模式、记在外回合数）写的是克隆，**真局一字未变**——
 * 下一回合读出来还是空的。实地症状：仙帝的 `phase` 永远是空，
 * 状态机根本不转，它照旧一路往西。
 *
 * ── 为什么不直接传真局 ──────────────────────────────────────────
 *
 * 那扩展就能看见雾里没看见的敌人，boss 会隔墙开大，玩家一眼看出作弊。
 *
 * ── 于是：只把**自己这个兵**换成真局对象 ─────────────────────────
 *
 * 对自己那一席的兵来说，真局和 view 的坐标 / 血量 / custom 完全一样
 * （view 只裁掉了看不见的敌人）。所以只换这一个单位的引用就够了，
 * 其余都还是 view——既让 `custom` 写得回去，又不多看一个格。
 */
function liveView(s: GameState, view: GameState, u: Unit): GameState {
  const real = s.units.find((x) => x.id === u.id);
  if (!real || real === u) return view;
  const units = view.units.map((x) => (x.id === u.id ? real : x));
  /* 浅拷贝 view，只换 units 一张表；别的字段（tiles / overlays）照旧共用 */
  return { ...view, units };
}

/**
 * 查询本回合的接管结果。已有动作的兵按剩余行动重算，待命的通用行为在交棒前复查。
 *
 * 注意 `own` 传空数组：接管层的语义是"**先问扩展，它说了算**"，
 * 不给它看 AI 本来打算干什么。否则扩展会开始模仿 AI，
 * 那就又变回"AI 主导"了——这一层存在的意义正是反过来的。
 */
function claimOf(s: GameState, view: GameState, u: Unit, sides: { foes: Unit[]; allies: Unit[]; visible: ReadonlySet<number> }): UnitClaim | null {
  const t = tableOf(s);
  // 动过的兵在位置或剩余行动变化时按新状态重算一次；状态未变（含已移动待命）沿用本轮决定，
  // 缓存的通用待命指令由 nextClaimedAction 在交回指挥权前统一复查。
  // 只记问过谁，绝不能把同一个 ID 按行动次数反复写进每次试走和联机存档。
  if (!t.asked.includes(u.id)) t.asked.push(u.id);
  const known = t.claims[u.id];
  const stamp = claimStamp(u);
  if (known && (known.stamp === stamp || (!known.stamp && !u.moved && !u.acted))) return known;
  return reask(s, view, u, sides, t);
}

/** 问一次 handler，把"接不接管"记进表里，返回最新动作 */
function reask(
  s: GameState,
  view: GameState,
  u: Unit,
  sides: { foes: Unit[]; allies: Unit[]; visible: ReadonlySet<number> },
  t: NonNullable<GameState['aiUnitClaims']>,
): UnitClaim | null {
  const def = view.unitTypes[u.type];
  if (!def) return null;
  /* 没写 aiProfile / 自主分 ≤ 0 的兵连表都不查——这一条保证了绝大多数兵零开销 */
  if (!unitAiOf(view, u)) return null;

  const claim = unitAiClaimsOf({
    /*
     * `state` 传**真局的这个兵**：扩展会在里面写 `custom`（模式、在外回合数）。
     * 传 view 的话写进克隆就丢了——仙帝的 `phase` 永远是空，状态机不转。
     */
    view: liveView(s, view, u),
    unit: u,
    def,
    api: abilityApi,
    own: [],
    rejected: new Set(),
    foes: sides.foes,
    allies: sides.allies,
    visible: sides.visible,
  });
  if (claim === null) return null;
  const rec: UnitClaim = { actions: claim.actions, reason: claim.reason, stamp: claimStamp(u) };
  t.claims[u.id] = rec;
  return rec;
}

// 没有专属行为、也不存在本回合已接管兵时，不必为接管层克隆两次整盘。
// 每次重新检查，回合中途召唤、改写单兵行为或移除行为仍能马上生效。
function hasClaimCandidates(s: GameState): boolean {
  const t = s.aiUnitClaims;
  if (t?.turn === s.turn && t.current === s.current && Object.keys(t.claims).length) return true;
  return s.units.some(u => u.owner === s.current && u.hp > 0 && !!unitAiOf(s, u));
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
/**
 * 先把这一回合的接管表**填满**，再让 AI 跑。
 *
 * 为什么需要单独一步：AI 层要靠 `claimedIdleIds` 把被接管的兵从名单里剔掉，
 * 而那张表只有"问过"才有内容。`nextClaimedAction` 在**找到第一个动作后
 * 就返回了**，后面的兵还没问到——于是 AI 接手时看到的是"没被接管"，
 * 照样派活。
 *
 * 所以入口先调一次本函数（不管有没有动作），把表填满；AI 再跑。
 * 代价是每回合多扫一遍全席的 profile——被 `unitAiOf` 的零开销短路挡住，
 * 没写 aiProfile 的兵连 handler 都不会调。
 */
export function primeUnitClaims(s: GameState): void {
  if (!hasClaimCandidates(s)) return;
  const t = tableOf(s);
  const me = s.current;
  const asked = new Set(t.asked);
  const unasked: Unit[] = [];
  for (const u of s.units) {
    if (u.owner !== me || u.hp <= 0) continue;
    if (asked.has(u.id) || doneForTurn(u)) continue;
    if (!unitAiOf(s, u)) continue;
    unasked.push(u);
  }
  if (unasked.length === 0) return;
  const pv = playerView(s, me, false, true);
  const view = pv.state;
  const sides = sidesOf(view, me, new Set(pv.visible));
  for (const real of unasked) {
    claimOf(s, view, real, sides);
  }
}

/**
 * 这个单位这一回合的「做完了」：走也走过了，攻击次数也打光了。
 * 不能只看 `acted`——有多次攻击的单位（孽蜥成长后 100+ 次）只在 `attacksLeft <= 0`
 * 时才置 `acted`，还剩几十次就跳过的话一回合只打一刀（作者 2026-12-17）。
 */
function doneForTurn(u: Unit): boolean {
  if (!u.moved) return false;
  // `acted` 只有在攻击次数打光时才置位（finishStrike）；没置位就说明还有次数可打
  if (!u.acted) return false;
  return true;
}

export function nextClaimedAction(s: GameState, rejected: ReadonlySet<string>): Action | null {
  if (!hasClaimCandidates(s)) return null;
  const me = s.current;
  /*
   * 雾图：扩展只能看到 AI 能看到的那一份，不然 boss 会隔墙开大。
   * `.state` 才是被裁过的局面——`PlayerView` 外层是给界面用的。
   */
  const pv = playerView(s, me, false, true);
  const view = pv.state;
  const sides = sidesOf(view, me, new Set(pv.visible));
  const byId = new Map(s.units.map(unit => [unit.id, unit]));

  const waiting: Unit[] = [];
  const table = tableOf(s);
  // 用真局的行动标记过滤动作。拒过的命令、走过的移动和用完的攻击都不能重复。
  const available = (u: Unit, claim: UnitClaim | null) =>
    claim?.actions.find(a => !alreadyDone(u, a) && !rejected.has(aiActionKey(a)));

  for (const u of view.units) {
    if (u.owner !== me || u.hp <= 0) continue;
    // 扩展可以写自己的状态，其他兵和可见格只从当前视野读取。
    const real = byId.get(u.id) ?? u;
    if (doneForTurn(real)) continue;
    const prior = table.claims[real.id];
    const claim = claimOf(s, view, real, sides);
    if (!claim) continue;
    const action = available(real, claim);
    if (action) return action;
    if (claim.actions.length > 0) {
      // 原计划都被拒绝或已做完，仍按原约定给一次另选动作的机会。
      const alternative = available(real, reask(s, view, real, sides, table));
      if (alternative) return alternative;
    } else if (claim === prior) {
      // 这一手刚算过的待命无需再问。先让后面的侦察兵行动，避免每走一步
      // 都让整排守军重新寻路。剧情脚本可能改写自身状态，不能重复触发。
      waiting.push(real);
    }
  }

  // 先前看不见的目标可能已被友军照亮，堵路的同伴也可能已让开。
  // 此处沿用本次调用的视野和行动次数，仍由原行为决定是否出手。
  for (const u of waiting) {
    const profile = unitAiOf(view, u)?.profile;
    if (!profile || CORE_UNIT_AI[profile.id] !== profile.handler) continue;
    const action = available(u, reask(s, view, u, sides, table));
    if (action) return action;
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
  /*
   * **所有被接管的兵都算**，不只是"这一手没动作"的。
   *
   * 一开始只收 `actions.length === 0` 的，结果是：仙帝这一手把自己的动作
   * 都做完了（移动过、打过、技能放完），接管层返回 null，**AI 就接过去派它
   * 攻城**——实测 T60 冒出一次 `SIEGE c6`，正是这么来的。
   *
   * 语义上也只有这样才对：**接管是"这个兵归我"，不是"这一手归我"。**
   * 被接管的兵这一回合 AI 一次都不许碰，做完了就老实待着。
   */
  return new Set(Object.keys(t.claims));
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


