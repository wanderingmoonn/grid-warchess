/**
 * 能力钩子：兵种"特殊能力"的计算位置。
 *
 * 这份文件只定义**接口**，不实现任何一条能力——实现归能力的主人：
 *   · 原版兵种的能力写在 abilities.ts（本体机制）；
 *   · 扩展兵种的能力写在扩展自己的文件里（见 fantasy-packs.ts 的 abilities 字段）。
 *
 * 为什么要这么分：能力是"某个兵种怎么打"，不是"引擎怎么算"。
 * 以前所有能力的实现都长在 rules.ts 里的一串 `if (hasAbility(def, 'xxx'))`，
 * 于是加一个扩展兵种要动核心文件，删一个扩展要回来找哪几行是谁的，
 * 而 rules.ts 越写越长、越写越像一张兵种清单。现在 rules 只负责
 * "在什么时机问谁"，至于"问了之后怎么算"，由能力自己回答。
 *
 * 三条纪律：
 *   1. `modify*` 语义的钩子必须是纯函数（面板预览也会调用它们）；
 *   2. 钩子里不许 Math.random——要随机就用 api.hashPick，从种子派生；
 *   3. 钩子不认识内核符号，只能通过 ctx.api 要东西。扩展 import rules
 *      会形成运行时循环依赖，也会让"写在扩展里"退化成"写在扩展文件里的内核代码"。
 *
 * 钩子的**时机**靠 stage 编号排定，不靠调用顺序。stage 的值刻意留出间隔，
 * 是为了以后能在两条老能力之间插一条新的，而不用重排整张表。
 * 顺序不是随便定的：它逐个复刻了原来 rules.ts 里那段 if 链的先后，
 * 因为那些先后有实际意义（狂暴要在加减之后乘、盾墙要在冲锋之后减）。
 */

import type { BoardId, BoardUnit, City, GameState, ItemDef, ItemInstance, PlayerId, Terrain, Tile, Unit, UnitLayer, UnitTypeDef } from './types.ts';
import { distBetweenUnits } from './query.ts';
import type { ExternalKind } from './expansions.ts';

/** 四邻方向。规则层到处都要用，放这里省得扩展自己再抄一份 */
export const DIRS: ReadonlyArray<readonly [number, number]> = [
  [1, 0],
  [-1, 0],
  [0, 1],
  [0, -1],
];

/** 面板上一条算式："指挥光环 +2" */
export interface StatItem {
  label: string;
  delta: number;
}

/**
 * 能力实现能用的工具。
 *
 * 由 rules.ts 注入，而不是让扩展文件去 `import { canStandAt } from './rules.ts'`——
 * rules 引扩展、扩展引 rules，就成了运行时循环依赖。
 *
 * ── 2026-12-02：吃坐标的方法多了一个 `board` ──────────────────────────
 *
 * 以前签名是 `tileAt(s: GameState, x, y)`——只有 `s`，于是"哪张图"这件事
 * 要么默认地球（月球上静默错），要么靠调用方塞一个 `c.view`（那张图的替身）。
 * 两种写法并存，就一定有人选错那个，而且**地球上永远看不出错**。
 *
 * 现在 `board` 是**必填**的第二个参数：
 *
 *   · 手里有单位 `u` → `api.tileAt(s, boardIdOf(u), x, y)`
 *   · 在能力/技能里 → `api.tileAt(c.state, c.board, x, y)`
 *
 * `boardIdOf` 从 `core/board.ts` 引，单位自己知道自己在哪张图，
 * 所以这个写法**自己能证明对**，不依赖"是不是碰巧指到了那张图"。
 *
 * 为什么 `s` 还留着：这张接口是**单个对象**（`abilityApi`），方法里拿不到
 * "当前是哪一局"。多传一个 `board` 就够清楚了，为此引入可变全局反而更糟。
 *
 * 吃 `Unit` 的那些方法（`tileOf` / `spawnNear` / `isAirborne` …）不用改：
 * 单位自带 board，它们本来就对。
 */
export interface AbilityApi {
  utype(s: GameState, id: string): UnitTypeDef;
  /** 某一格的格信息。`board` 必填——见上面接口注释。 */
  tileAt(s: GameState, board: BoardId, x: number, y: number): Pick<Tile, 'terrain' | 'bridge'> | null;
  distance(a: { x: number; y: number }, b: { x: number; y: number }): number;
  strikeDistance(s: GameState, a: Unit, b: Unit): number;
  /**
   * 这一格能不能站（在 `board` 那张图上）。
   *
   * `ignoreUnits: true` 只判地形与层，不管这一格有没有人——
   * 传送这类"一群人同时换位置"的效果必须在**所有人都还没挪过去**的时候校验，
   * 否则先校验的人会被后校验的人挡住。
   */
  canStandAt(
    s: GameState,
    board: BoardId,
    x: number,
    y: number,
    type: string,
    opts?: { ignoreUnits?: boolean; moving?: Unit },
  ): boolean;
  /** 批量查询同类单位的落点，一旦单位位置改变就要重新创建。 */
  standTest?(s: GameState, board: BoardId, type: string): (x: number, y: number) => boolean;
  /**
   * 这个单位在 (x, y) 落点上能不能砸到这座城（蜡像 AI“没单位时打城”用，2026-12-17）。
   * 规则层实现（`canSiegeAt` 逐格问）——扩展不 import rules.ts（会成环），走这里。
   */
  canSiegeAt(s: GameState, attacker: Unit, city: City, x: number, y: number): boolean;
  freeNeighbor(s: GameState, u: Unit, type: string): { x: number; y: number } | null;
  /**
   * `u` 脚下那一格的地形（**按它所在的那张图**取）。
   *
   * 吃 `Unit` 而不是 `(board, x, y)`：这两种写法里，前者的 board 是
   * 单位自己带的，扩展开不可能传错。
   */
  tileOf(s: GameState, u: Unit): { terrain: Terrain } | null;
  /**
   * 造一个单位，落在 `near` 旁边一格的空地上（同一张图）。
   *
   * 这是"召唤/分裂/筑墙"该用的那一个：落点和单位由同一张图决定，
   * 不会出现"在月球上找的空地，却在地球上生出一个人"——
   * 那正是 `freeNeighbor` + `spawn` 分开写时最容易出的错。
   * 没有空地就返回 null（不生成）。
   */
  spawnNear(
    s: GameState,
    owner: PlayerId,
    type: string,
    near: Unit,
    /** 是哪条能力在生成这个单位（信息深度裁决用；同 `spawn`） */
    sourceAbility?: string,
  ): Unit | null;
  /**
   * 结算一次落水损耗，返回是否存活。调用方须为幸存者保留合法站位。
   */
  drown(s: GameState, u: Unit): boolean;
  /**
   * 给单位一组限时能力（到期由引擎统一收回）。
   *
   * 精灵女王的「林海」用它给友军 5 回合的穿林 + 林地之主。
   * **扩展不该自己往 `extraAbilities` 里塞**：那个字段是永久的，塞进去就再也拿不出来了。
   */
  grantTempAbility(s: GameState, u: Unit, ids: string[], turns: number): void;
  /**
   * 把一片格子临时改成某种地形，`turns` 回合后自动还原；返回实际改了几格。
   *
   * `board` 是必填的（2026-12-02 改）：以前只有 `s`，扩展传 `c.view`（可能是
   * 月球投影）时，写入落在**地球**那一格——月球没变、地球凭空长树。
   * 现在读、写、记三处都认这一张图，别再用"传投影、写真相"的写法。
   */
  patchTerrain(s: GameState, board: BoardId, cells: Array<{ x: number; y: number }>, terrain: Terrain, turns: number, owner?: PlayerId, sourceAbility?: string): number;
  /**
   * 把**一格**地形改成另一种（会先过「改地形前裁决」，异常场可挡）。返回是否真的改了。
   * `sourceAbility` = 是哪条能力在改（用来比信息深度；不传按 0）。
   */
  changeTerrain(s: GameState, board: BoardId, x: number, y: number, to: Terrain, sourceAbility?: string): boolean;
  /**
   * 造一个单位并放到盘上（召唤、分裂、筑墙都走它）；`board` 不传就是地球。
   *
   * `source`：`'external'` = 从**外部**带进这一局
   * （螺旋路放出来的收容物）→ 会触发各扩展的 `onUnitEnteredFromOutside`；
   * 缺省 `'internal'` = 这一局**内部**生成（自己增殖、复制、孵化、复活……）→ 不触发。
   */
  spawn(
    s: GameState,
    owner: PlayerId,
    type: string,
    x: number,
    y: number,
    board?: BoardId,
    source?: 'internal' | 'external',
    /**
     * 是哪条能力在生成这个单位（信息深度裁决用）。
     * 这一格被现实稳定光环覆盖时，深度 < 锚当前深度的生成会被无效化（不生成）。
     * 不写 = 无来源（深度 0）——只有深度为 0 的生成不在任何光环内才安全，写了才受保护。
     */
    sourceAbility?: string,
  ): void;
  /**
   * 往某格放一件**具体物品**（掉落物，写进 `state.drops`，之后可被捡起；2026-12-24 晚加）。
   *
   * 和 `spawn` 对称：`sourceAbility` = 是哪条能力在生成这件物品（信息深度裁决用）。
   * 这一格被现实稳定光环（初始深度 90）覆盖且来源深度在 (0, 锚当前深度) 之间 → 放不下来（返回 false）。
   * 日常掉落（阵亡、开箱、放下物品）不传来源 = 深度 0，照常不受光环影响。
   */
  spawnItem(
    s: GameState,
    x: number,
    y: number,
    board: BoardId | undefined,
    fromType: string,
    opts?: { sourceAbility?: string; left?: number },
  ): boolean;
  pushLog(s: GameState, player: PlayerId, text: string, open?: boolean, gmOnly?: boolean): void;
  citiesOf(s: GameState, p: PlayerId): City[];
  distToCity(u: { x: number; y: number }, city: City): number;
  cityName(city: City): string;
  /** 确定性抽样：规则层不许用 Math.random */
  hashPick(s: GameState, salt: number, n: number): number;
  /** 这个兵种有没有某条能力（少数能力之间确实有依赖，比如强再生之于再生） */
  hasAbility(s: GameState, u: Unit, id: string): boolean;
  /** 这个单位的弹药上限（能力 `ammo` 钩子里的数；没有就是 0）。给奇想 magic.ts 用（它不能引 ability-registry）。 */
  ammoOf(s: GameState, u: Unit): number;
  /** 能不能被治疗（机械单位不行） */
  canBeHealed(s: GameState, u: Unit): boolean;
  /**
   * 贴一层持续状态。**扩展贴状态只走这一条路。**
   *
   * `key` 是**任意已注册的状态 id**：核心的（减速）和各扩展用 `registerStatus`
   * 注册的都算，例如奇想包的中毒/灼烧/诅咒，修真包的麻痹/定身/迟缓/熔甲，
   * 黑暗动乱的虚弱。以前这里写死了 5 个字面量，导致扩展能注册状态却贴不上去——
   * 注册表对外开着，入口却是关的。
   *
   * `s` 是**2026-12-04 补的**（见 `docs/PLAN-T3-PUTSTATUS-STATE.md`）。
   * 不带它的时候查不了兵种的能力等级免疫（`immuneDebuffTier`），于是
   * "能不能贴状态"有两个答案：核心贴会判免疫，扩展贴不判。
   * 现在两边都过 `putStatusOn` 同一道门。
   *
   * 判三件事，任一不过就返回 false、什么都不写：
   *   ① 这条状态注册过没有（没注册**当场抛错**，不静默）；
   *   ② 目标兵种有没有「免疫 N 级负面」；
   *   ③ 目标身上有没有「诸邪辟易」这类挡负面的状态。
   *
   * 返回是否真的贴上了（已有同等或更多的回合数时返回 false，战报就不要报了）。
   */
  putStatus(
    s: GameState,
    target: Unit,
    key: string,
    turns: number,
    source?: Unit,
    sourceAbility?: string,
  ): boolean;
  /** 点燃一层；返回当前层数，到顶就返回 0 */
  addBurnLayer(target: Unit): number;
  /**
   * 对一个单位造成直接伤害。**扩展里所有直伤都该走这里**，不要直接 `u.hp -= n`。
   *
   * 这条路径会经过：伤害转移（守御阵）、受伤钩子、以及转移致死时的清场。
   * 自己改 hp 的话，这些规则对你这一下全部失效——表现就是
   * "普攻打得到阵、剑气打不到"，而且不报错、很难发现。
   */
  hurt(
    s: GameState,
    target: Unit,
    amount: number,
    opts?: {
      source?: Unit;
      logText?: string | ((dealt: number) => string);
      /**
       * **内生损耗**：自己伤自己（施法代价、反噬）。
       *
       * 只跳过两件事：伤害转移、受伤钩子。护甲照旧不吃——这是"该掉多少血"
       * 的语义（见文件顶部 hurt / hurtPhysical 的分工）。
       * 状态结算那边早就在用同一条语义（`StatusTickCtx.hurt`），这里只是把
       * 同一个口子开给技能，免得它们各自 `hp -=` 绕开统一出口。
       */
      attrition?: boolean;
      /** 这一下从哪条能力来（信息深度比较用，`onBeforeLoseHp` 减伤按它判要不要拦） */
      sourceAbility?: string;
      /** 这一下伤害的**来源名字**；渡劫者按它判「名字里含雷/电」 */
      sourceName?: string;
      /**
       * 这一下是**魔法伤害**（2027-01-02 加）：技能的伤害按扩展自己的说法（如邪龙王「陨卵」：
       * 暗属性魔法伤害）打出去时，调用方标 `magical: true`。
       * 核心不判断谁该标——它只把这次伤害的"是魔法的"记到致死那一下的账上
       * （`killUnit` 的 `magicKills` 判据据此把"用魔法打死的"算对）。
       */
      magical?: boolean;
    },
  ): void;
  /**
   * **物理直伤**：先减护甲，再把剩下的扣掉。
   *
   * 什么时候用它，什么时候用 `hurt`：
   *   · 数值是"攻击力"（地雷、陷阱、自爆冲击波、落石）→ **hurtPhysical**。
   *     这类伤害从来没有"穿甲"的理由，无视护甲会让"重甲"这个属性白买。
   *   · 数值是"已经算好的伤害"（普攻/溅射/反击走 `computeDamage` 之后）→ **hurt**。
   *     再减一次甲就是扣两遍。
   *   · 法术与真元（明示"无视护甲"是卖点）→ **hurt**，并在调用处写清这是故意的。
   *
   * 护甲取 `ownArmorOf`：**自己身上的甲**（兵种基础 + 圣剑/石化），
   * 不含地形掩护、也不含临时护甲（圣旗/护体丹）——地雷埋在脚下，
   * 不给你摆阵和吃药的时间。
   *
   * `pierce: true` 是"破甲"（甲减半），给反装甲雷那种"名字就写着反装甲"的东西用。
   * 别用它来表达"我想让这一下更强"——那应该调 `amount`。
   *
   * 返回实际扣掉的血（可能被护甲减到 0）。
   */
  hurtPhysical(
    s: GameState,
    target: Unit,
    amount: number,
    opts?: {
      source?: Unit;
      logText?: string | ((dealt: number) => string);
      pierce?: boolean;
      ignoreArmor?: boolean;
      /** 这一下从哪条能力来（信息深度比较用；不写 = 深度 0）。例：弹力球撞击 `bouncy-ball-impact` */
      sourceAbility?: string;
      /** 这一下伤害的**来源名字** */
      sourceName?: string;
      /** 这一下是魔法伤害（同 `hurt` 的 `magical`） */
      magical?: boolean;
    },
  ): number;
  /**
   * **把技能这一下造成的实际伤害报出去**（不是扣血——扣血已经由 `hurt` / `hurtPhysical` 做完）。
   *
   * 和普攻打出的伤害走同一条"造成伤害"通知（`ExpansionHooks.onDealDamage`），
   * 所以修真「战斗历练」这类挂在伤害上的规则对技能同样生效。
   *
   * 调用约定：技能自己每打出一条真实伤害就报一次（`damage > 0` 才算；0 伤害不报）；
   * 技能给自己加的代价（反噬、扣血自伤）不报。别在 `hurt` 里自动报——
   * 那样冷却扣血、回血、时代伤害都会被当成"历练"，得由技能自己知道哪几下是打人。
   */
  dealDamage?(
    s: GameState,
    attacker: Unit,
    defender: Unit,
    damage: number,
    splash?: boolean,
  ): void;
  /**
   * 这一格对这个单位算不算「被别的单位占着」（同图、同层、活着、覆盖这一格）。
   * 供扩展判断「撞上去」用——核心 `doMove` 对弹力球放行这种格子。
   */
  occupiedByOther?(s: GameState, u: Unit, x: number, y: number): boolean;
  /** 这个单位现在的生命上限（已含境界加成、衰老等修正） */
  maxHpOf(s: GameState, u: Unit): number;
  /**
   * 换主（策反、侵蚀、鬼蜮）。
   *
   * 别直接改 `unit.owner`：那样会漏掉"本回合不能再动""击杀额度清零""双方战报"，
   * 而且漏了也不报错。理由见 rules 里 `convertUnit` 的注释。
   */
  convert(s: GameState, unit: Unit, owner: PlayerId, logText?: string, mind?: { source?: Unit; sourceAbility?: string }): void;
  /** 算一下这个单位打那个单位能造成多少伤害 */
  computeDamage(s: GameState, attacker: Unit, defender: BoardUnit, isCounter?: boolean): number;
  /** 算一下这个单位现在的溅射半径 */
  splashRadiusOf(s: GameState, u: Unit): number;
  attacksPerTurn(s: GameState, u: Unit): number;
  /** 单位当前的有效数值（含地形/光环/状态/扩展改甲；2026-12-18 给收容孽蜥第 3 条看目标护甲用） */
  effectiveStats(s: GameState, u: Unit): { armor: number; atk: number };
  /**
   * 走完整的死亡流程：从棋盘删除、写战报、沉船、触发 onDeath 和 onUnitKilled。
   *
   * `logText` 是可选的战报文字（不同死法说不同的话，比如"被剑气斩杀" vs
   * "被炮火波及消灭"）。不填就用通用文案 `${name} 被消灭`。
   *
   * 如果 target 已经在 s.units 里不存在了（被别的死亡链波及删掉），
   * 这个调用是幂等的空操作，不会抛错。
   */
  killUnit(s: GameState, victim: Unit, killer: Unit | undefined, logText?: string): void;
  /** 摧毁一座城市：变废墟、挤出守军、写战报。幂等（已废墟的再打不生效）。 */
  destroyCity(s: GameState, city: City, attackerOwner: PlayerId): void;
  sameTeam(s: GameState, a: PlayerId, b: PlayerId): boolean;
  /** 对城墙造成直伤并在耐久耗尽时结算破城。 */
  hurtCity(s: GameState, city: City, amount: number, source: Unit, kind?: string): number;
  /** 把这一格记进战斗烈度（供被攻击方下回合闪红） */
  /**
   * 给"战况烈度"记一格。
   *
   * `board` 不是地球时**直接跳过**：heat 存的是一串格号，没有"图"这一维，
   * 记进去会和地球同号的格子串味（界面的红格层读的是地球那份可见格）。
   * 传了 board 才能保证"在月面放技能不会在地球上画出炸点"。
   */
  noteHeat(s: GameState, x: number, y: number, board?: BoardId): void;
  unitLayer(s: GameState, u: Unit): UnitLayer;
  isAirborne(s: GameState, u: Unit): boolean;
  /**
   * 这一格上有哪些单位（**只看 `board` 那张图**）。
   *
   * 2026-12-02 加了 `board`：原来签名只有 `(s, x, y)`，于是月面上同一个
   * 坐标站着一个地球单位时，扩展会以为"这格已经有人"——`sky-step`
   * 就在这上面栽过（上下层的判断被另一个图上的人挡住了）。
   *
   * 扩展一律传 `c.board`；手里有单位时传 `boardIdOf(u)`。
   */
  unitsAt(s: GameState, board: BoardId, x: number, y: number): Unit[];
  /** 算上扩展规则后的剩余移动力（已扣除 moveSpent） */
  movePower(s: GameState, u: Unit): number;
  /**
   * 中途加入一个新席位（2026-12-18 · 席位与回合流转 第 2 步 `addSeat`）。
   *
   * **扩展/能力/其他东西统一走这里**——不要各自往 `s.seats` 里 push。
   * 关卡事件 `{ kind: 'addSeat' }` 也调同一个规则层函数（`rules.ts` 的 `addSeat`）。
   * 签名和那个一致：`init` 可带 `id/controller/priority/team/color/city`。
   * 返回 `{ seat, state }`（state 就是传入的 s，只是类型上给回）。
   */
  addSeat(s: GameState, init: import('./types.ts').SeatInit): { seat: PlayerId; state: GameState };
  /**
   * 收容物认领自己的独立席位（2026-12-18 · 第 3.3 步）。
   *
   * 一只收容物生成时调它：找 `@<兵种>` 这个席位，没有就 `addSeat` 开一个，
   * 然后把它的 `owner` 改成这个席位（同种一只 = 同队=不互打，别的席位 = 互打）。
   * 幂等；已有结果记在 `custom['containment:seat']`。
   */
  adoptContainmentSeat(s: GameState, unit: import('./types.ts').Unit, name?: string, seatKey?: string, color?: string): PlayerId | null;
  /**
   * 把一个席位从这一局**拿掉**（2026-12-20，给海鳗记忆修改光环清理空的新阵营用）。
   *
   * 和 rules 的 `removeSeat` 同一条规则：只从 `s.seats` 里删 + 刷新记忆，
   * 不动单位/城（调用方要先确认它们都没了）。开局的 A/B… 和收容物席位不该被清。
   */
  removeSeat(s: GameState, id: PlayerId): void;
  /**
   * 对局中途开关一条世界规则（2026-12-20 R2 / D 步）。
   *
   * `ruleId` 可以是**扩展包 id**（整包开/关）也可以是**包的子条目 id**（只开/关那一条）。
   * 和 `applyAction` 的 `TOGGLE_RULE` 走**同一套规则**（`planToggleRule`）：
   *   · 关：该规则的钩子退出，已落地的数值不回滚、`unitTypes` 不动；
   *   · 开：补 `unitTypes` / 资源、把前置一起打开；**不补跑 `onMatchStart`**；
   *   · 写一条战报。
   *
   * 「权限位」——**只有能力/收容物/规则自己的钩子能调**（它们拿到的是 `c.api`）：
   *   · 普通单位没有拿到 `AbilityApi` 的路径，所以玩家**不能**靠点单位开关规则；
   *   · 玩家/事件/测试要开关，走 `TOGGLE_RULE` 动作（也是 `applyAction` 的正规入口）；
   *   · 这里再要求调用方显式传 `by`：给「这是谁在开关」一个可查的落点——
   *     基本就是当前行动方 `s.current`，也写进战报。
   *
   * 不占回合、不改 `current`；返回是否真的改了（幂等 no-op 返回 false）。
   */
  setRuleOn(s: GameState, ruleId: string, on: boolean, by: PlayerId): boolean;
  /**
   * **把一样"未进场"的收容物从外部带进这一局**。
   *
   * 螺旋路放收容物走这里：`kind` 是什么、`id` 是哪只，由调用方选好；
   * 核心只做两件事——① 调对应扩展的 `on*EnteredFromOutside` 钩子（收容物自己决定放哪、归谁）；
   * ② 如果没人认领（没有扩展挂这个钩子），按 `at` 或默认规则落一个（见实现）。
   * 返回是否真的放出去了。
   */
  releaseIntoMatch(
    s: GameState,
    kind: ExternalKind,
    id: string,
    opts?: { at?: { board?: BoardId; x: number; y: number }; by?: PlayerId | null; sourceAbility?: string },
  ): boolean;
  /**
   * **造一个完全相同的复制品**（2026-12-25 · 异空间收容物「曲速泡」用）。
   *
   * 原单位全部字段原样抄一份（血、装备、能力、状态、`custom`、行动状态），
   * 只换 id 和位置；落点被占 / 被生成前裁决（现实稳定光环）挡掉 → 返回 `null`。
   */
  cloneUnit?(
    s: GameState,
    source: Unit,
    to: { board?: BoardId; x: number; y: number },
    sourceAbility?: string,
  ): Unit | null;
  /**
   * **这一回合走得到哪些格**（key = 格号 `y*w+x`，value = 要几步）。
   * 走核心的 `searchMovement`（按单位所在图、按地形步耗/浅流代价、按攀爬、按能力改价），
   * 和玩家界面高亮的是同一把尺子（2026-12-27 单兵 AI 用：蜡像寻路从"曼哈顿最近"改成它）。
   *
   * 扩展里的单兵 AI（`unitAi` handler）要用可达格时走这里，别自己手写 BFS——
   * 手写的那份不看地形步耗，会把浅流当平地，还会漏掉水/坡。
   */
  reachableTilesOn?(s: GameState, unit: Unit): Map<number, number>;
}

/**
 * 这条钩子站在哪一边。
 *
 * 为什么必须有：护甲和伤害这两个阶段，攻守双方的能力改的是**同一坨数字**。
 * 「破甲」削的是对手的护甲，所以它只在自家人出手时成立；
 * 「盾墙」减的是自己挨的那一下，所以它只在自家人挨打时成立。
 * 如果只按"谁的兵种有这条能力"去跑，守方的破甲就会把守方自己的护甲砍一半——
 * 一个拿着破甲刀的兵会因此变脆，这在玩家眼里只能是"算错了"。
 */
export type Side = 'attacker' | 'defender';

/**
 * 通用计算上下文。
 *
 * 一个对象走到底：`self` 是"这条能力挂在谁身上"，`foe` 是那一侧的对手。
 * 这样同一段实现既能当攻方用、也能当守方用（盾墙和冲锋共用一套字段），
 * 不必为"我是攻还是守"各写一份。
 */
export interface HookCtx {
  state: GameState;
  /**
   * 能力的主人在哪张图。
   *
   * ── 2026-12-02：原来是 `view: GameState`（那张图的替身），已删 ────────
   *
   * 删它的理由不是"不好用"，是**它和 `state` 长得一模一样**：都有 `.tiles` /
   * `.w` / `.units`，没有任何东西能拦住"顺手用 state 查格子"。而
   * `api.tileAt(c.state, x, y)` 在地球上永远是对的，只在月球/空间站上错，
   * 不报错、不崩，只是结果不对——这类错查起来最贵。
   *
   * 现在只有一种写法：
   *
   *   api.tileAt(c.board, x, y)
   *   api.canStandAt(c.board, x, y, type)
   *
   * `c.board` 就在手边，不需要再"想起要去拿 view"。
   */
  board: BoardId;
  /** 能力的主人 */
  self: Unit;
  /** 对面那个；没有对手的场合（面板数值）为 undefined */
  foe?: Unit;
  /** 能力的主人在这一下里是出手的，还是挨打的（见 Side 的说明） */
  side: Side;
  /** 攻击力（statAttack 阶段会改它） */
  atk: number;
  /** 护甲（armorPhase / statArmor 阶段会改它） */
  armor: number;
  /** 伤害（damage 阶段会改它） */
  damage: number;
  /** 面板要显示的算式 */
  items: StatItem[];
  isCounter: boolean;
  /*
   * ── 这里原来是 `trueDamagePct`，2026-12-14 删掉了 ──────────────
   *
   * 那是核心为**修真真元**单开的一个字段：每一击都要在 `rules.ts` 里查一次
   * `allyTrueDamagePctOf` 填进来，只为了让"赤炎珠光环能加到真元上"。
   *
   * 真元改回属性之后，修真自己走 `ExpansionHooks.extraTrueDamage`，
   * 光环从 `TrueDamageAddCtx.allyAuraPct('allyTrueDamagePct')` 拿——
   * 那个口子对**所有**属性通用，核心不再需要认识"真元加成"这个概念。
   */
  /** 对手脚下地形带来的护甲加成，供「穿隙」扣掉 */
  terrainBonus: number;
  /** 已被标记"无视地形掩护"（穿隙），林地之主据此不强加护甲 */
  ignoreCover: boolean;
  /** 两者之间的攻击距离（含空中 +1） */
  distance: number;
  api: AbilityApi;
}

/**
 * 带时机的修正。stage 小的先跑，同 stage 按兵种 abilities 数组的顺序。
 *
 * 所有 `apply` 都是**纯函数**：只改传进去的 ctx，不碰 state。
 * 这一条让面板预览和 AI 试算可以随便调用它们。
 */
export interface Staged<C> {
  /**
   * **只对城市生效**（野战单位之间不生效）。
   *
   * ── 语义（2026-12-14 修正，用户定）──────────────────────────
   *
   * 「城市也是一坨血，所有伤害都该照常打上去。」所以这里的默认是
   * **全部生效**，这个字段是那个方向的**反向特例**：某项加成只符合
   * "砸城墙"这一种场景时才写它。
   *
   * ── 它原来是反的 ────────────────────────────────────────────
   *
   * 老字段叫 `againstCity`，判据是 `!cityTarget || h.againstCity`——
   * 也就是说**攻城时默认全被跳过**，谁想让自己的钩子打城，得逐个加标记。
   *
   * 2026-11-30（`3fc32ba4` 统一城墙结算）引入它时只给 `破甲` / `长短皆可`
   * 两个能力补了标记，其余全漏了：实测 **18 个 damage 钩子里 17 个
   * 攻城时静默失效**（冲锋 +5、狂暴 ×1.5、追猎 +6、群势 +6、对地 +14 …）。
   * 那不是设计，是"忘了写"。
   *
   * 现在反过来：**默认生效**，只有真要限定在城墙上才写 `onlyVsCity`。
   */
  onlyVsCity?: boolean;
  stage: number;
  apply: (c: C) => void;
}

/** 面板数值的时机 */
export const STAT_STAGE = {
  base: 100,
} as const;

/**
 * 计算护甲时的时机。
 */
export const ARMOR_STAGE = {
  /** 穿隙：不吃地形那一层 */
  ignoreCover: 100,
  postIgnoreCover: 150,

  /** 林地之主：站在林丘上 +3 */
  woodland: 200,
  postWoodland: 250,

  /** 小型扩展，modifyarmor就在这里发生 */
  expanded: 500,
  postExpanded: 550,

  /** 破甲：把前面累出来的护甲砍一半 */
  pierce: 900,
  postPierce: 950,

} as const;

/**
 * 伤害公式里的时机。
 *
 * 每个数字都对应原来 rules.ts 里 `if` 的一句位置。为什么分成这么多段：
 * 因为乘法与加法**不能互换**——把狂暴挪到盾墙前面，结果会差一点，
 * 而这种"差一点"在几百局里都看不出来，只在某一次对局里突然觉得"这兵怎么不疼了"。
 */
export const DAMAGE_STAGE = {
  /** 冲锋、群势、追猎：这一下多几点 */
  attackFlat: 100,
  /** 狂暴：乘法，作用在前面所有加减之后 */
  attackMul: 200,
  /** 盾墙：守方少挨 2 点 */
  defenderFlat: 300,
  /** 威吓：被贴身的攻方手抖 */
  fear: 400,
  /** 长短皆可：扔出去的只有六成 */
  rangeMul: 500,
  /** 游骑：拉开 +3，被贴 −3 */
  rangeFlat: 600,
  
  /*
   * 游骑之后、魔法之前。
   *
   * **防空 / 对空**（`anti-air` / `anti-air-2` / `flak-fire` 的对空部分）挂在这里：
   * "先翻倍再减护甲"，所以要排在扣甲之前。
   *
   * 2026-12-05 删掉了 `postMagic: 650` / `postElement: 680` / `elementMul: 700`
   * ——魔法、元素倍率、同源护壁都搬进奇想包了，这三个阶段**一个能力都没挂**，
   * 留着只会让人以为这里还算魔法。
   */
  postRange: 610,

  /**
   * 最终伤害倍率：这里改的是"落到自己身上的这一下"（减伤、易伤）。
   *
   * 排在护甲/魔抗/属性之后，所以它乘的是**已经算完的一整条伤害**；
   * 排在真实伤害之前，所以真伤不吃它——"真元无视护甲与减伤"是既定的语义
   * （见 trueDamage 那条注释）。要"硬抗刀枪但怕真元"的兵种就挂在这里。
   */
  damageTakenMul: 800,

  /** 真实伤害阶段：不吃护甲、不吃减伤，直接扣血（留空槽） */
  trueDamage: 1000,
} as const;

/** 命中附带的时机 */
export const HIT_STAGE = {
  /** 淬毒、燃焰、霜缚、咒缚：命中即贴 */
  status: 100,
  postStatus: 150,

  /** 属性精研：按自身属性贴，排在普通命中之后 */
  element: 200,
  postElement: 250,
} as const;

/** 出手流程里的时机 */
export const STRIKE_STAGE = {
  /** 反击结算之后：吸血 */
  afterDamage: 100,
  postDamage: 150, 

  /** 命中状态结算之后：击退 */
  afterStatus: 200,
  postStatus: 250,
} as const;

/**
 * 回合开始的时机。
 *
 * 分四段是因为 rules 那边**中间要清一次场**：布雷能把人打死，
 * 而"召唤数量上限"数的是活人。合成一段就会让刚被炸死的单位还算一个编制。
 */
export const TURN_START = {
  /** 自身恢复：休整、再生、嗜血（在 doEndTurn 的自愈循环里） */
  self: 100,
  postSelf: 150, 

  /** 光环类：治疗光环、净化、大净化 */
  aura: 200,
  postAura: 250, 

  /** 动手类：修缮、筑墙、布雷（这段之后要清场sweepDead） */
  support: 300,
  postSupport: 350,

  /** 召唤 */
  summon: 400,
  postSummon: 450, 
} as const;

/**
 * 持续状态的定义与结算上下文，**已经搬到 `statuses.ts`**（2026-11-13）。
 *
 * 搬家的原因很实在：注册表原先长在 `rules.ts` 里，而扩展包不能 import rules
 * （运行时环），于是"扩展可以注册状态"这句话只能停在注释上——
 * 中毒、灼烧这些奇想包的内容因此被迫写死在核心。
 *
 * 这里保留 re-export，只是为了不打断既有的 `import type { StatusDef }
 * from './ability-hooks.ts'`；新代码请直接从 `./statuses.ts` 取。
 */
export type { StatusDef, StatusTickCtx } from './statuses.ts';

export interface HitCtx {
  state: GameState;
  self: Unit;
  target: Unit;
  damage: number;
  api: AbilityApi;
  /** 已经贴上去的效果名，战报要念出来 */
  touched: string[];
}

/**
 * 溅射**波及**到某个敌人时的上下文。
 *
 * `victim` 不含主目标：主目标吃的是全额伤害，走 `onHit`；这里只处理
 * "被波及的其他人"。所以"命中就有"的效果要两条钩子都写，别指望一条通吃。
 */
export interface SplashHitCtx {
  state: GameState;
  /** 开火的那个 */
  attacker: Unit;
  /** 被波及的那个 */
  victim: Unit;
  /** 这一下实际打的伤害（已经乘过溅射比例） */
  damage: number;
  api: AbilityApi;
}

export interface DeathCtx {
  state: GameState;
  /** `self` 在哪张图（2026-12-02：原来是 `view: GameState`，已删，见 `HookCtx.board`） */
  board: BoardId;
  /** 倒下的那个 */
  victim: Unit;
  killer: Unit | undefined;
  api: AbilityApi;
  /** 死亡效果留下的结果，主流程据此决定要不要清场 */
  result: { blasts: number };
}

/**
 * 挨了一下之后、判死之前。
 *
 * 这个时机是刻意的：**扣血已经发生、但还没清场**。所以在这里补血能救命——
 * 守御阵被打成 −5 时会先把守阵修士的血吸过来补上，活下来；被打成 −100 时
 * 补 9 点也无济于事，照样倒下。反过来，如果挂在"自己回合开始"回血，那就没有
 * "硬撑"这回事了：血已经见底，回合还没轮到自己就死了。
 */
export interface DamagedCtx {
  state: GameState;
  /** 实际掉血的那个。注意它**可能不是攻击者最初选的目标**——伤害被转移过 */
  self: Unit;
  /** 这一下扣了多少（已含护甲/抗性减免） */
  amount: number;
  /** 谁打的。地雷、状态、自损这类没有来源，是 undefined */
  source: Unit | undefined;
  /**
   * 这一下伤害的**来源名字**：单位名 / 技能名 / 状态名 / 地形名 /
   * 能力名 / 物品名 / 场名。不传 = undefined（没名字，不算「雷/电」）。
   * 例：普通攻击 = 兵种名（步兵、弓手）；掌心雷/五雷正法 = 技能名；灼烧/中毒/腐烂 = 状态名；
   * 献祭池 = 地形名「献祭池」；火海/刀山 = 场名；能力直伤 = 能力名。
   */
  sourceName?: string;
  api: AbilityApi;
}

/**
 * 自己回合**结束**时的上下文。
 *
 * 和 `onTurnStart` 的分工：那个在别人交棒过来时跑（`acted/moved` 已经被重置），
 * 这个在**自己刚打完**、标记还没清的时候跑——"本回合攻击过没有""相邻有没有东西"
 * 这类判断只能在这里做。
 */
export interface TurnEndCtx {
  state: GameState;
  /** 自己那张图（2026-12-02：原来是 `view: GameState`，已删） */
  board: BoardId;
  self: Unit;
  owner: PlayerId;
  api: AbilityApi;
  /**
   * 把单位自己的血扣掉（不吃护甲、不触发受伤钩子）。
   *
   * 由规则层注入（`runStaged` 那条路会带上它），和扩展层的 `TurnEndCtx.hurt`
   * 是同一件事——但**能力比扩展早写两年**，那条 ctx 上没有它，所以补在这里。
   * 归零之后照旧由 `sweepDead` 清场：能力不自己删单位。
   */
  hurt: (u: Unit, amount: number) => void;
}

/**
 * 「这一回合开过火」的标记：写在单位的 `custom` 口袋里，不占 `Unit` 字段。
 *
 * 谁需要它：太空包的「导弹类」——它要区分"我自己打完收的场"（不殉爆）
 * 和"别人把我打下来的"（要炸），判据就是这一个回合号。
 *
 * 为什么放在这个文件、又为什么要核心来记：**"这一回合开过火"是引擎的事实**，
 * 任何扩展都可能想问；而核心写它的时候不能认识"导弹"这个词。
 * 所以核心只负责"记一个号"（`markFiredTurn`）和"换回合时抹掉"
 * （`clearFiredTurn`），至于这个号怎么解释，由扩展自己判。
 *
 * 键名带 `firedTurn`：`custom` 是所有扩展共用的一个口袋，名字撞了会互相覆盖。
 */
export const FIRED_TURN_KEY = 'firedTurn';

/** 记下"这一回合开过火"（由规则层在攻击结算里调） */
export function markFiredTurn(u: Unit, turn: number): void {
  u.custom = { ...(u.custom ?? {}), [FIRED_TURN_KEY]: turn };
}

/** 读"最后一次开火是哪回合"（没开过火返回 undefined） */
export function firedTurnOf(u: Unit): number | undefined {
  const v = u.custom?.[FIRED_TURN_KEY];
  return typeof v === 'number' ? v : undefined;
}

/** 换回合时抹掉（由规则层的 `resetUnitsFor` 调） */
export function clearFiredTurn(u: Unit): void {
  if (!u.custom || !(FIRED_TURN_KEY in u.custom)) return;
  const rest = { ...u.custom };
  delete rest[FIRED_TURN_KEY];
  u.custom = rest;
}

export interface KillCtx {
  state: GameState;
  /** `self` 在哪张图（2026-12-02：原来是 `view: GameState`，已删，见 `HookCtx.board`） */
  board: BoardId;
  /** 击杀者（攻方） */
  self: Unit;
  victim: Unit;
  api: AbilityApi;
  result: { moveBack: boolean };
}

export interface StrikeCtx {
  state: GameState;
  /** `self` 在哪张图（2026-12-02：原来是 `view: GameState`，已删，见 `HookCtx.board`） */
  board: BoardId;
  self: Unit;
  target: Unit;
  /** 这一下真打出来的伤害 */
  damage: number;
  api: AbilityApi;
  /** 能力往里写结果，主流程负责念战报 */
  result: {
    /** 吸血回了几点 */
    healed: number;
    /** 目标被推开了 */
    pushed: boolean;
    /** 拖拽实际走完的格数，不包括落水后退回的那一步。 */
    pulled?: number;
    /** 开火后保留/恢复本回合移动权（如自行火炮「打完即撤」） */
    moveBack?: boolean;
  };
}

/** 攻城伤害（在扩展 modifySiegeDamage 之前） */
export interface SiegeDamageCtx {
  state: GameState;
  self: Unit;
  city: City;
  damage: number;
  api: AbilityApi;
}

/** 攻城战利品（伤害已经落到城上了，这里只捞钱） */
export interface SiegeLootCtx {
  state: GameState;
  self: Unit;
  city: City;
  damage: number;
  api: AbilityApi;
  result: { loot: number };
}

export interface MagicCtx {
  state: GameState;
  self: Unit;
  foe: Unit;
  /** 已经减过魔抗的魔法伤害 */
  magic: number;
  api: AbilityApi;
}

/**
 * 「随机事件发生前」的上下文（2027-01-02，幸运儿 × 雷暴）。
 *
 * 核心把**这次随机事件**（`event`，和 `rng.ts` 的 `RollVetoCtx.event` 同一份）
 * 和**被问的那个单位**（`unit`，这次事件可能影响到它的那一个）一起递过来。
 * 钩子只看这两样，自己判断「这次会不会伤到我」。
 */
export interface BeforeRandomEventCtx {
  state: GameState;
  /** 被问的那个单位（这次随机事件可能影响到它） */
  unit: Unit;
  /** 这次随机事件（tag / 落点 / 伤害 / 溅射半径） */
  event: import('./rng.ts').RandomEventInfo;
  /** 能力层 api（用来做距离/同队/是否建筑这类纯查询） */
  api: AbilityApi;
}

export interface TurnStartCtx {
  state: GameState;
  /** `self` 在哪张图（2026-12-02：原来是 `view: GameState`，已删，见 `HookCtx.board`） */
  board: BoardId;
  self: Unit;
  /** 自己的那一方 */
  owner: PlayerId;
  /** 这一回合开始前"没动也没打"，休整要靠它 */
  rested: boolean;
  /** 这个单位能不能被治疗（机械不行） */
  healable: boolean;
  api: AbilityApi;
}

export interface MoveCostCtx {
  state: GameState;
  unit: Unit;
  def: UnitTypeDef;
  terrain: Terrain;
  /** 当前累计出的单格步耗 */
  cost: number;
}

export interface HiddenCtx {
  state: GameState;
  self: Unit;
  viewer: PlayerId;
  api: AbilityApi;
}

/**
 * "我能不能发现它"：反潜声纳那类能力用的上下文。
 *
 * `self` 是**搜索方**的单位，`target` 是要被发现的那个（潜航的潜艇、藏起来的刺客）。
 * 默认的发现距离是贴脸一格（见 rules.isHiddenFrom），这里返回的值是**额外加几格**。
 *
 * 为什么要让它按 `target` 来判断，而不是给一个固定的"视野 +2"：
 * 声纳探的是潜艇，不是藏在树林里的刺客。写死成"全类型 +1"的话，
 * 一条扫雷舰会顺手把对面的刺客也照出来——那不是反潜，是开图。
 */
export interface DetectCtx {
  state: GameState;
  self: Unit;
  target: Unit;
  api: AbilityApi;
}

/**
 * "我能不能**看穿**这个隐形"：超感知这类能力用的上下文（2026-12-26）。
 *
 * 和 `detect` 分工：`detect` 是「发现距离」（反潜声呐，贴脸→+n 格）；
 * 这个管的是**能力隐形**（潜行/隐匿/隐身这类由 `hidden` 钩子成立的效果）——
 * 观察者的能力里挂 `seeHidden`，自己按信息深度判能不能看穿：
 *
 *   · `hiddenAbility`：让这个单位藏起来的那条能力 id（`hidden` 钩子属于哪条能力）；
 *   · `hiddenDepth`：那条能力的信息深度（`AbilityDef.infoDepth`，没有 = 0）。
 *
 * 返回 true = 看穿（`isHiddenFrom` 直接判"看得见"）；false / undefined = 不表态。
 * 核心**不比深度**——深度比较由能力自己写（同 `diffDisplace` / `diffMind` 的约定：
 * 平手不表态，深浅由各自的能力自己判）。
 */
export interface SeeHiddenCtx {
  state: GameState;
  /** 观察者单位（挂 `seeHidden` 钩子的那条能力在这个单位身上） */
  self: Unit;
  /** 藏起来的那个单位 */
  target: Unit;
  /** 让它藏起来的能力 id（没有 = 不是能力隐形，如状态给的隐匿） */
  hiddenAbility?: string;
  /** 那条隐形能力的信息深度（没有 = 0） */
  hiddenDepth: number;
  api: AbilityApi;
}

/**
 * 「状态要不要施加上」的判定上下文（2026-12-19 用户定）。
 *
 * 给「信息深度」这类跨规则裁决用的：核心在 `putStatusOn` 里、真正写状态之前，
 * 问一遍挂了这个钩子的能力（一般是目标身上的「状态抗性」）：
 * 「这次状态施加，你让不让它生效？」
 *
 * 钩子返回：
 *   · `null`（或 undefined）→ 不表态，核心按它原来的规则（兵种等级免疫 / 诸邪辟邪）走；
 *   · `true`  → **否决**这次施加（状态不贴上去）；
 *   · `false` → 放行（硬放行：把目标身上的一般免疫也压掉，这是「更深的能力」要的效果）。
 *
 * 为什么是「钩子返回结论、核心照办」：深度比较属于收容物扩展的规则（每条能力各自
 * 填自己的深度），核心只负责「在施加前问一句、按答案执行」，不认识「信息深度」
 * 这个字段。没开收容物包时不会挂这个钩子，核心行为和以前完全一样。
 *
 * `source` 是「谁在施加」：能拿到就传（比如攻击者、施法者）；拿不到（状态自己
 * 回合叠的、来源不明的）时为 `undefined`，比较时按信息深度 0 兜底。
 */
export interface StatusApplyGateCtx {
  state: GameState;
  /** 要被贴状态的那个单位 */
  target: Unit;
  /** 哪条状态（已注册的状态 id） */
  status: string;
  /** 要贴的回合数（层数） */
  turns: number;
  /** 谁在施加（没有来源时为 undefined → 深度按 0） */
  source?: Unit;
  /** 施加方那条能力的 id（没有来源时为 undefined） */
  sourceAbility?: string;
}

/**
 * 「状态施加前」的裁决钩子（2026-12-19 新增，用户定）。
 *
 * 挂在**能力**上（`AbilityHooks.diffStatusEffect`），不是挂在 `ExpansionHooks`
 * 上——这样「哪条能力说了算」才带得上它自己的信息深度。核心在状态真正写进
 * `unit.status` 之前按顺序问一遍目标身上挂着这个钩子的能力，任何一个返回
 * `true` 就否决、返回 `false` 就硬放行（见 `StatusApplyGateCtx` 的说明）。
 *
 * 目前只有收容物扩展用它（信息深度比较）。本体和别的扩展都不挂，所以它们
 * 的行为不受影响。
 */
export type DiffStatusEffectFn = (c: StatusApplyGateCtx) => boolean | null | undefined;

/**
 * 「状态移除前」的裁决上下文。
 *
 * 一条机制（药瓶「清负面」、净化、驱散……）要**移除单位身上的一条状态**之前，
 * 会先问目标身上挂着 `diffStatusRemoval` 钩子的能力（当**被移除的状态**那一边）
 * 「这条状态你让不让移除？」。和「状态施加前」镜像对称：
 *
 *   · `true`      → **否决**移除（这条状态留着）；
 *   · `false`     → 放行（移除方更深，压过对方）；
 *   · `undefined` → 不表态（照常移除）。
 *
 * 比的是两边的**信息深度**：`removerDepth` = 移除方那条能力的深度（万能药瓶 = 10000）；
 * 抵抗方是**状态自己**的深度（`StatusDef.traits['containment:infoDepth']`，或挂在
 * 目标身上针对这条状态的 `diffStatusRemoval` 能力自己的 `infoDepth`）。
 */
export interface StatusRemoveGateCtx {
  state: GameState;
  /** 身上带着这条状态的那个单位 */
  target: Unit;
  /** 哪条状态（已注册的状态 id） */
  status: string;
  /** 移除方那条能力的 id（没有来源时为 undefined → 深度按 0） */
  removerAbility?: string;
  /** 移除方那条能力的**信息深度**（调用方直接把它的深度递过来；缺省按 removerAbility 查） */
  removerDepth?: number;
  /** 被移除那条状态自己的信息深度（`StatusDef.traits['containment:infoDepth']`；没写 = 0） */
  stateDepth?: number;
}

/**
 * 「状态移除前」的裁决钩子。
 * 核心只负责问目标身上挂着这个钩子的能力；深度比较在能力自己的钩子里算。
 */
export type DiffStatusRemovalFn = (c: StatusRemoveGateCtx) => boolean | null | undefined;

/**
 * 「强制位移前」的裁决上下文（2026-12-19 新增，给孽蜥「空间抗性」这类对策用）。
 *
 * 核心要把一个单位**强行搬走**之前（不是它自己走：捕猎把人拖进口袋、口袋脉冲把人
 * 甩回地球、回归被挤走之类），会先问目标身上挂着 `diffDisplace` 钩子的能力。
 * 和「状态施加前」是同一套形状：核心只给时机，**该不该被挡由能力自己按信息深度算**。
 */
export interface DisplaceGateCtx {
  state: GameState;
  /** 要被搬走的那个单位 */
  target: Unit;
  /** 谁在搬（没有明确来源时为 undefined → 深度按 0） */
  source?: Unit;
  /** 来源那条能力的 id（没有来源时为 undefined） */
  sourceAbility?: string;
  /** 往哪去（目标图 / 坐标；可能还没定，给个大概） */
  to?: { board?: BoardId; x?: number; y?: number };
}

/**
 * 「强制位移前」的裁决钩子。
 *
 * 挂在**能力**上（`AbilityHooks.diffDisplace`）。核心在把单位挪走之前问一遍目标
 * 身上挂着这个钩子的能力：
 *   · `true`  → **否决**这次位移（单位留在原地）；
 *   · `false` → 放行（硬放行）；
 *   · `undefined/null` → 不表态（平手 / 没有这类能力），交回核心自己的逻辑。
 *
 * 返回值语义与 `DiffStatusEffectFn` 一致。
 */
export type DiffDisplaceFn = (c: DisplaceGateCtx) => boolean | null | undefined;

/**
 * 「状态成功贴上之后」的钩子上下文（2026-12-19，给孽蜥「负面状态抗性」翻倍用）。
 *
 * 和 `StatusApplyGateCtx` 是同一个时机的前后两步：那个在「贴之前」裁决能不能贴，
 * 这个在「真的贴上去了」之后通知一声。所以它**只会**在状态真的写进 `target.status`
 * 时被调；被挡下、被免疫掉的不来。
 */
export interface StatusAppliedCtx {
  state: GameState;
  /** 状态贴到谁身上了 */
  target: Unit;
  /** 哪条状态 */
  status: string;
  /** 谁在施加（没有来源时为 undefined） */
  source?: Unit;
  /** 施加方那条能力的 id（没有来源时为 undefined） */
  sourceAbility?: string;
}

/**
 * 「状态成功贴上之后」的能力钩子。挂在能力上（`AbilityHooks.onStatusApplied`）。
 * 允许写副作用（比如把一条对策的深度翻倍）。
 */
export type StatusAppliedFn = (c: StatusAppliedCtx) => void;

/**
 * 「强制位移真的发生了」之后的钩子上下文（2026-12-19，给孽蜥「空间抗性」翻倍用）。
 * 和 `DisplaceGateCtx` 同一形状：那个在搬之前裁决、这个在搬完之后通知（只会
 * 在被真的搬走时来；被挡下的不会来）。
 */
export type DisplacedCtx = DisplaceGateCtx;

/**
 * 「强制位移之后」的能力钩子（挂在能力上，`AbilityHooks.onDisplaced`）。
 * 允许写副作用（比如把一条对策的深度翻倍）。
 */
export type DisplacedFn = (c: DisplacedCtx) => void;

/**
 * 「死亡前」的裁决上下文。
 *
 * 一条「要把某个单位直接杀死」的规则（现在只有献祭池的「即死」）在真正调用
 * `killUnit` 之前，会先问目标身上挂着 `diffKill` 钩子的能力：「这次死亡你让不让
 * 它生效？」。和「状态施加前」「强制位移前」是同一套形状与语义：
 *
 *   · `true`      → **否决**这次死亡（单位活着留在原地）；
 *   · `false`     → 放行（没有东西能取消这次死亡）；
 *   · `undefined`/`null` → 不表态（没有这类能力 / 平手），照常死。
 *
 * 注意这是「死亡前」，不是「死后复活」：孽蜥适应、海鳗超速恢复、恐怖老人复苏
 * 都在 `onUnitKilled` 阶段（已经死了之后），不在这里。
 */
export interface KillGateCtx {
  state: GameState;
  /** 要被杀死的那个单位 */
  victim: Unit;
  /** 谁在杀（没有明确凶手时为 `undefined`） */
  killer?: Unit;
  /** 杀它的那条能力的 id（没有来源时为 `undefined` → 深度按 0） */
  killerAbility?: string;
}

/**
 * 「死亡前」的裁决钩子。
 *
 * 挂在能力上（`AbilityHooks.diffKill`）。核心只负责**问**目标身上所有挂了这个
 * 钩子的能力；深度比较在收容包自己的钩子里算（`common/info-depth.ts` 的
 * `killGate`），核心不认识「信息深度」。
 */
export type DiffKillFn = (c: KillGateCtx) => boolean | null | undefined;

/**
 * 「攻击不能减小伤害」的裁决上下文。
 *
 * 一次攻击的伤害结算里，每一条会让伤害变小的修正都会先问**攻方**身上挂着
 * `diffDamageReduce` 钩子的能力：「这一刀，让不让它减？」。
 *
 *   · `true`      → **放行**：这一条修正照常让伤害变小；
 *   · `false`     → **否决**：这一条修正不许生效（伤害保持原值）；
 *   · `undefined` → 不表态（没有这条能力 / 深度不够）。
 *
 * 比的是信息深度：`reduceDepth` 是那条「减伤」的深度（能力 → 它自己的 `infoDepth`；
 * 护甲 / 地形掩护没有对应能力 → 0），`attackerDepth` 是攻方那条能力自己的深度。
 */
export interface DamageReduceGateCtx {
  state: GameState;
  /** 出手的一方 */
  attacker: Unit;
  /** 挨打的一方（城市也适用） */
  defender: BoardUnit;
  /** 攻方那条能力的 id（没有来源时为 undefined） */
  attackerAbility?: string;
  /** 攻方那条能力的深度 */
  attackerDepth?: number;
  /** 正在被问的那条「让伤害变小」的修正的深度（护甲等无能力来源 → 0） */
  reduceDepth?: number;
  /** 这条修正是什么（便于能力区分，如 'armor' / 'damage-taken' / 'absorb'） */
  kind?: 'armor' | 'damage' | 'absorb';
  /**
   * 这一刀「不许任何减伤」时的原值（`reduce` 被否决时，把 `currentDamage` 抬回这个数）。
   * 由核心算好递进来；钩子是**纯函数**，只读不改 `state`。
   */
  originalDamage?: number;
  /** 当前伤害（被问这一条之前的值） */
  currentDamage?: number;
}

/**
 * 「攻击不能减小伤害」的裁决钩子。
 * 核心只负责问攻方身上挂着这个钩子的能力；深度比较在 `common/info-depth.ts` 的
 * `damageReduceGate` 里做。
 */
export type DiffDamageReduceFn = (c: DamageReduceGateCtx) => boolean | null | undefined;

/**
 * 「心智扭曲」的裁决上下文。
 *
 * 一次「心智扭曲」= 一个单位的动作被**不是它自己**的源头操控了：
 * 「受影响的单位」是 `target`，「源头」是 `source` / `sourceAbility`。
 * 和 `StatusApplyGateCtx` 同形：`true` = 否决（这次心智效果不生效）、
 * `false` = 放行、`undefined` = 不表态。
 */
export interface MindGateCtx {
  state: GameState;
  /** 被操控的单位 */
  target: Unit;
  /** 源头单位（恐惧光环是海鳗；勾魂是勾魂使） */
  source?: Unit;
  /** 源头的能力 id（深度比较用） */
  sourceAbility?: string;
}

/**
 * 「心智扭曲前」的裁决钩子（挂在能力上，`AbilityHooks.diffMind`）。
 * 核心只问目标身上挂了这个钩子的能力（「心灵坚壁」）；深度比较在能力自己钩子里算。
 */
export type DiffMindFn = (c: MindGateCtx) => boolean | null | undefined;

/**
 * 「心智扭曲真的生效了」之后的通知。
 * 和 `onStatusApplied` / `onDisplaced` 同形：只有真的被心智效果影响到了才会调。
 */
export type MindAppliedFn = (c: MindGateCtx) => void;

/**
 * 光环：只写数据，不写代码。
 *
 * 光环的效果就是"贴着我的友军/敌军加减几点"，没有第二种形态，
 * 所以它值得一张声明式的小表——rules 那边遍历邻居、读表、累加，
 * 完全不需要知道"哪条能力叫威吓"。
 */
export interface AuraSpec {
  /** 面板显示用的名字。不写就按属性派生一个兜底名。 */
  label?: string;
  /** 给相邻友军 */
  allyAtk?: number;
  allyArmor?: number;
  allyMove?: number;
  /** 只约束移动加成的受益者。未声明时保留普通疾行光环的作用范围。 */
  allyMoveTarget?: 'surfaceShip';
  /** 给相邻敌军 */
  foeAtk?: number;
  foeArmor?: number;
  /**
   * 给范围内敌军的**攻击力百分比**降低（0.25 = −25%）。
   *
   * 为什么单独开一个字段而不复用 `foeAtk`：`foeAtk` 是**减法**（威吓那种
   * "贴上去少 2 点"），对高攻单位几乎无效；而「虚咒」要的是**比例**，
   * 对谁都是 25%。两者语义不同，混在一个字段里会让"−2 点"和"−25%"打架。
   *
   * 多条虚咒不叠乘：取最强的一条。两个女巫贴身不该变成 −50%，
   * 那会让"多带一个女巫"变成乘法收益，而光环类效果一律按取强处理。
   */
  foeAtkPct?: number;
  /**
   * 友军攻击力**百分比**加成（0.1 = +10%）。
   *
   * 和 allyAtk 的分工：那个是加法（+2 点）——对杂兵是翻倍，对高攻单位是零头；
   * 这个是比例，对谁都是同一个百分比。"按比例统御"才像阵法，所以单独开一个字段，
   * 而不是把 allyAtk 改成能写小数（那会让现存二十多个光环的含义全变）。
   *
   * 多条不叠乘，**取最强**：两个杀伐阵重叠不该变成 ×1.21。
   */
  allyAtkPct?: number;

  /**
   * 友军**护甲百分比**加成（0.1 = +10%）。
   *
   * 为什么需要它、不直接用 allyArmor：那个是加法，对 3 甲的单位是 +4（翻倍），
   * 对 20 甲的单位是零头——同一个数字在前后期意义完全不同。百分比解决的是
   * "同一条光环在整局里权重稳定"，而加法解决的是"对杂兵立刻有感"。
   * 两种都留着，谁合适用谁。
   *
   * **保底 +1**：`round(3 × 0.1) = 0`，不给保底的话这条光环在前期等于不存在，
   * 而玄石印（2 代）主要就是给前期修士保命用的。保底由 rules 那侧加，
   * 这里只写比例。
   *
   * 多条取最强，不叠乘——和 allyAtkPct 同一条规矩。
   */
  allyArmorPct?: number;

  /**
   * 友军**真元百分比**加成（0.1 = +10%）。
   *
   * 真元（真实伤害）只有修士有，所以这条实际上只对修士生效。
   * 走 `cultivation/stats.effectiveTrueDamage` 结算，和"吃丹药临时涨真元"共用同一个出口——
   * 以后再加别的真元修正，只改那一个函数。
   *
   * 多条取最强，不叠乘。
   */
  allyTrueDamagePct?: number;

  /**
   * 敌军**移动力留存比例**（0.5 = 只剩一半，向下取整）。
   *
   * 减到 0 就真的走不动了：movePower 里"保底 1"在光环之前，
   * 所以这里的 0 不会被抬回 1（见 rules.movePower 的注释）。
   * 多条同样取最强，也就是取**最小**的留存率。
   */
  foeMovePct?: number;

  /**
   * 敌军**移动力的固定扣减**（0/1/2…）。和 foeMovePct 是两回事：
   * 那个是按比例砍，这个是减固定值，而且**在比例之后**结算。
   *
   * 封印阵用它：基础只减半，有修士守阵时再减"守阵者的境界"点，
   * 所以 0 级修士守阵等于没加成，1 级修士就能把 2 移的单位压到 0。
   */
  foeMoveFlat?: number;

  /**
   * 上面那几条"给敌军"的作用半径（格）。默认 1 = 相邻。
   *
   * 威吓、咒域都是 1（贴上去才算），「虚咒」是 3。
   */
  radius?: number;
  /** 最多叠几层（默认不限） */
  maxLayers?: number;
}

/**
 * 能力可以改的三个基础属性。
 *
 * ⚠️ **这里不许出现具体玩法概念的名字**（`magicResistance` 曾经就是，2026-12-05 改掉）。
 * 这三个键的含义：
 *   · `ownArmor`     —— 自己身上的护甲（不含地形/光环）
 *   · `extraResist`  —— **第二道抗性**。核心只知道"有些伤害不吃护甲、只被一个数平减"，
 *                       至于那个数叫魔抗还是别的，核心不管。现在用它的是奇想包的魔抗。
 *   · `finalMove`    —— 最终移动力
 */
export type BaseStatKey = 'ownArmor' | 'extraResist' | 'finalMove';

export interface BaseStatModifier {
  label: string;
  /** 返回 undefined 时能力未生效，也不会产生面板明细。 */
  modify: (def: UnitTypeDef, unit: Unit, value: number) => number | undefined;
}

/** 一条能力能挂的全部钩子。没实现的部分留空即可。 */
/**
 * 「建造」能力（`builder`）的三个数字（2026-12-30 建筑系统重构——借光环机制）。
 *
 *   · `power`        每回合给自己的建造光环范围内的**每座**工地加多少建造点数；
 *   · `sitesPerTurn` 每回合最多能**新建**几座工地（`-1` = 不占回合、可连立，原 `buildsFree`）；
 *   · `radius`       建造光环半径（格）；`-1` = 全图。
 *
 * 数字写在钩子里（每个工人可以不同），`builds` 白名单仍留在兵种表上当「会盖哪些」。
 */
export interface BuildPowerHooks {
  power: number;
  sitesPerTurn: number;
  radius: number;
}

export interface AbilityHooks {
  /** 只取兵种天赋。移动力在地形环境之后、扣除已走步数之前计算。 */
  baseStats?: Partial<Record<BaseStatKey, BaseStatModifier>>;
  /**
   * 面板显示用的名字。不写就按属性派生一个兜底名。
   * 数据里写了就用数据的——"将军光环"和"指挥光环"可以各自显示。
   */
  label?: string;
  /** 面板上的攻击力修正（狂暴那种"现在就成立"的） */
  statAttack?: Staged<HookCtx>[];
  /** 面板上的护甲修正（林地之主） */
  statArmor?: Staged<HookCtx>[];
  /**
   * 脚下这块地的护甲加成，**声明式**写在这里。
   *
   * 为什么不能只在 statArmor 里写：那是"结算时算一遍"，AI 读不到。
   * 2026-11-02 之前 AI 对地形的估值是一个与兵种无关的常数，
   * 于是"树人站丘陵 +3 甲"这件事只存在于伤害公式里，决策层完全不知道——
   * 它会为了 0.5 分的推进把树人从丘陵上挪到平地。
   *
   * 同一份数据现在有两个消费者（statArmor 用它对账面板、ai.ts 用它估地形），
   * 所以必须写在数据里，不能两边各写一个 3。
   */
  terrainArmor?: Array<{ terrains: Terrain[]; bonus: number }>;
  /** 伤害公式里的护甲阶段（穿隙、林地之主、破甲） */
  armorPhase?: Staged<HookCtx>[];
  /** 伤害公式里的伤害阶段（见 DAMAGE_STAGE） */
  damage?: Staged<HookCtx>[];
  /** 命中之后贴状态（见 HIT_STAGE） */
  onHit?: Staged<HitCtx>[];
  /**
   * 溅射**波及**到某个敌人之后。
   *
   * 和 onHit 的分工：那个只对主目标触发，这里只对"被波及的"触发。
   * 在此之前，溅射受害者只掉血、拿不到任何效果，于是"冻住一片""炸开一地"
   * 这类设计根本写不出来——只能把范围扩到 onHit，而那会顺手改掉
   * 现有三十多个溅射兵种的平衡（它们的毒/火一直只对主目标生效）。
   *
   * 所以这条**不会自动生效**：谁想要溅射也挂效果，就在自己的能力里写。
   */
  onSplash?: (c: SplashHitCtx) => void;
  /** 阵亡时（自爆、重生、分裂） */
  onDeath?: (c: DeathCtx) => void;
  /**
   * 受到伤害之后、判死之前（吸血、反伤、受击狂暴）。
   *
   * 只在**真的掉了血**时触发（amount > 0）；被护甲完全挡住不会触发——
   * "没打穿"和"打穿了但很硬"是两回事，受击类效果不该被白嫖。
   */
  onDamaged?: (c: DamagedCtx) => void;
  /** 亲手打死目标之后（收割） */
  onKill?: (c: KillCtx) => void;
  /** 攻击流程里的补充（见 STRIKE_STAGE：吸血、击退） */
  onStrike?: Staged<StrikeCtx>[];
  /** 攻城伤害修正（破城） */
  siegeDamage?: Staged<SiegeDamageCtx>[];
  /** 攻城时顺手捞一笔（窃掠），拿到的 dmg 已经乘过攻城加成了 */
  siegeLoot?: (c: SiegeLootCtx) => void;
  /** 魔法段倍率（属性精研·暗） */
  magicMul?: (c: MagicCtx) => number;
  /**
   * 能不能把这座**废墟**占下来。返回非空字符串 = 不能，内容原样给玩家看。
   *
   * 加在能力层而不是核心的 `if (type === ...)` 里：核心只负责"问一遍挂了这条能力的兵"，
   * 至于"为什么不能"是「痴愚」那种词条自己的事。
   */
  canCaptureCity?: (c: { state: GameState; unit: Unit; city: City }) => string | null;
  /**
   * 能不能打这个目标。返回非空字符串 = 不能，内容原样给玩家看。
   *
   * 和 `canCaptureCity` 同一套路：核心只负责问，**"为什么不打"由能力自己说**。
   * 用来表达"这支兵不愿意打某类目标"这种纪律（比如仆从留食物给仙帝）。
   */
  /**
   * `api`：能力自己的钩子里也要能问核心的纯查询
   * （如 `sameTeam`、`hashPick`）——以前钩子拿不到 api，只能自己重写一遍。
   * 旧钩子（不写 `api` 参数或解构时忽略）不受影响。
   */
  /**
   * ⚠️ 核心调用时的含义（幸运儿统一）：**`unit` = 攻击者（出手的那一方），`target` = 被瞄的那个**。
   * 这次出手是否被拦，核心会问**双方**身上挂的能力——攻击者的（纪律：留食 / 恐惧）
   * 和目标的（「不能被选为目标」类规则：幸运儿）都问；`c.unit` 始终是出手的那一个。
   */
  canAttackTarget?: (c: { state: GameState; unit: Unit; target: Unit; api?: AbilityApi }) => string | null;
  /**
   * 「随机事件发生前」的钩子（2027-01-02 幸运儿 × 雷暴）：某条带概率的规则要掷骰「命中」时，
   * 核心会拿这次事件的描述来问**可能受影响的那几个单位**身上挂着的能力；任何一个返回 `true`
   * → 这次命中作废（拦截器的语义等于「重抽」，见 `rng.ts` 的 RollVeto）。
   *
   * 返回 `true` = 不要（这次事件不命中）；`false` / `undefined` = 不表态 / 放行。
   * 钩子自己决定「什么算会伤到我」——比如幸运儿：事件落点或溅射范围会让我掉血就算。
   * 核心只负责问、按结论决定要不要重抽；不认识任何具体的随机事件或具体能力。
   */
  beforeRandomEvent?: (c: BeforeRandomEventCtx) => boolean | null | undefined;
  /** 武器无法命中的层及原因。与选敌纪律分开，反击和溅射也不能打到这一层。 */
  blockedTargetLayers?: Partial<Record<UnitLayer, string>>;
  /**
   * 刚刚占下一座城（废墟重建完成、已经易手之后）。
   *
   * 想在城市易手这件事上做文章的扩展（比如「断传承」让城的时代降一级）
   * 都挂这里——核心仍然只有一处易手点，不做特例。
   */
  onCityCaptured?: (c: {
    state: GameState;
    unit: Unit;
    city: City;
    prevOwner: PlayerId;
  }) => void;
  /**
   * 亲手把一座城的耐久打到 0（它刚变成废墟的那一刻）。
   *
   * 和 `onCityCaptured` 是两件事：**破城**是把墙打塌，**占领**是走进去接管。
   * 「断传承」要的是前者——它砸的不是"谁家的城"，是"那座城本身"。
   *
   * 只有**亲手砸开**才算：没有具体单位的那种破城（剑气、陨石这类由 `abilityApi`
   * 直接调的）不触发——"仆从砸开的城会退步"这件事得有个砸的人。
   */
  onCityRazed?: (c: {
    state: GameState;
    unit: Unit;
    city: City;
    prevOwner: PlayerId;
  }) => void;
  /** 自己回合开始（见 TURN_START） */
  onTurnStart?: Staged<TurnStartCtx>[];
  /**
   * 自己回合结束（标记还没被重置）。
   *
   * 只有"必须看清这一回合做过什么"的能力才该用它——比如"本回合攻击过就起飞"。
   * 单纯的回血、召唤用 `onTurnStart` 就够了，别放这儿：
   * 这里跑在切人之后、清场之前，能改动的东西比回合开始少。
   */
  onTurnEnd?: Staged<TurnEndCtx>[];
  /** 覆盖进入某格的步耗（穿林：森林丘陵按 1） */
  moveCost?: (c: MoveCostCtx) => number | undefined;
  /** 步耗倍率（重甲难行 ×2） */
  moveCostMul?: (c: MoveCostCtx) => number;
  /** 能不能穿过敌军 */
  passThrough?: boolean;
  /**
   * 碾压（2027-01-02）：寻路把「当前血量不到自己最大血量一半」的敌方地面单位
   * （含建筑、城市；桥除外）当空气——可穿过去也可停在它那一格，路径踩到就碾死。
   * 只在碾压者**自己处于陆地层**时生效（水下的巨型海鳗、空中的单位失效）。
   * 判定在 rules.ts 的 `canCrush` / `canCrushCity`（能力只声明"我能碾"）。
   */
  crush?: boolean;
  /** 能不能穿过所有陆地地形（穿墙：山、河、丘陵都过，步耗另行由 moveCost 压到 1） */
  terrainPhase?: boolean;
  /**
   * 掠过：能**路过**原本不可通行的地形（水面、深水、山、丘陵…），但**不能停在上面**。
   * 2026-12-22 用户定（雕像）："只是不能站在这些地方，还是能掠过这些地方的"。
   *
   * 和 `terrainPhase` 的区别：穿墙能穿也能站；`leapTerrain` 只能穿不能站。
   * 和 `crossesWater`（奇想「跳跃」）的关系：跳跃按 crossesWater 能过水也能**站着**水；
   * 这里只给"路过"。
   */
  leapTerrain?: boolean;
  /**
   * 两栖：水陆都能待（2026-12-20 巨型海鳗）。
   * `terrainWalkable` 放行**全部地形**（水/深水/浅水/陆地/桥/城）：海鳗全身水→水下层、
   * 沾到浅水或陆地→普通层，两种地形都站得住；步耗按规则层口径（每步进入的 n² 格平均）。
   */
  amphibious?: boolean;
  /** 能不能掠水（飞行、跳跃） */
  crossesWater?: boolean;
  /** 在不在空中层（能和地面单位同格）。目前只有「飞行」 */
  airLayer?: boolean;
  /** 藏不藏得住（潜行、隐匿） */
  hidden?: (c: HiddenCtx) => boolean;
  /**
   * 额外的发现距离（反潜声纳）。
   *
   * 返回值是"几格之外我也能看见它"，0 表示不比别人强。
   * 只影响**隐匿/潜航单位**在视野里现不现形，不改普通视野——
   * 后者是 `vision` 字段的事，两者别混。
   */
  detect?: (c: DetectCtx) => number;
  /**
   * **看穿隐形**（信息深度裁决，2026-12-26）：观察者的能力里挂它，自己按深度判
   * 能不能看穿 `hidden` 钩子造成的隐形（超感知用）。返回 true = 看穿（看得见）。
   * 见 `SeeHiddenCtx`：`hiddenAbility` / `hiddenDepth` 是隐形方那条能力 + 它的深度。
   */
  seeHidden?: (c: SeeHiddenCtx) => boolean;
  /** 免疫溅射 */
  immuneSplash?: boolean;
  /**
   * 挡视线：有这个能力的单位会挡住身后一格——它自己看得见，
   * 它后面的格子看不见；但「从高处看低处、空中看」永远不被遮挡（按脚下高度 + 1 比）。
   */
  blocksVision?: boolean;
  /**
   * 反应射击：有这条能力的单位会立刻开火——敌人踏进射程立刻打（扣本回合攻击次数），
   * 回合开始再清一轮。
   */
  reactionShot?: boolean;
  /**
   * 货舱：有这条能力的单位带 `carry.hold`——能装载相邻的友军。
   * 数值（容量 / 准入）在兵种表的 `carry` 数据里。
   */
  carryHold?: boolean;
  /** 甲板（同上）：有这条能力的单位带 `carry.deck`——能停舰载机。 */
  carryDeck?: boolean;
  /** 可上舰：有这条能力的单位（飞机）能停到航母甲板上。 */
  carrierCapable?: boolean;
  /** 舰载机位：有这条能力的单位（航母）的甲板能收纳「可上舰」的飞机（数量在 `def.carry.deck`）。 */
  carrierDeck?: boolean;
  /** 地形产金：有这条能力的单位按所站地形产金（数值在 `def.incomeByTerrain`）。 */
  terrainIncome?: boolean;
  /** 军营：有这条能力的单位是产兵点（数值在 `def.produce`）。 */
  camp?: boolean;
  /** 选址要求：有这条能力的单位有 `adjacent` / `buildOn` 约束。 */
  placement?: boolean;
  /** 架桥：有这条能力的单位能架桥（桥面地形清单在 `def.buildOn`）。 */
  bridge?: boolean;
  /** 水面单位：有这条能力的单位按「水域行动」判定通行。 */
  navalSurface?: boolean;
  /** 水下单位：有这条能力的单位在水下层占格。 */
  navalUnderwater?: boolean;
  /** 英雄：有这条能力的单位是英雄（同方场上限 1 个 + 首次招募解锁金，数值在 `def.traits['fantasy-core:unlockCost']`）。 */
  hero?: boolean;
  /** 孵化：倒计时 `turns` 个自己的回合后变成 `into`（血量按比例带过去）。 */
  hatch?: { into: string; turns: number };
  /** 聚合：合体成 `into` 那个兵种。 */
  fuse?: { into: string };
  /** 阻挡：有这条能力的单位是墙——自己人也过不去。 */
  obstacle?: boolean;
  /** 弹药：这个数就是弹药上限（炼金术士 6 发）。 */
  ammo?: number;
  /** 自损：这个数**就是每回合损的血**（只有土墙 1 个兵）。 */
  decays?: number;
  /** 剑修（修真流派）：打坐经验减半、击杀转化翻倍、普攻 ×0.8（剑气纵横期间 ×1.2）。 */
  swordCultivator?: boolean;
  /** 体修（修真流派）：境界加成偏攻击（×1.1），真元/移动/射程 ×0.5。 */
  bodyCultivator?: boolean;
  /** 魔修（修真流派）：打坐只给 1 点修为；击杀转化减半。 */
  bloodCultivator?: boolean;
  /** 魂修（修真流派）：化灵之后不吃灵体削弱。 */
  soulCultivator?: boolean;
  /** 高山灵矿：灵矿每相邻一座高山，额外产出 2 灵石（四方向）。 */
  mineMountainBonus?: boolean;
  /** 产地要求：有这条能力的单位造在产兵点边上时，要满足 `def.produceNear` 的邻里条件（数值仍在 `def.produceNear`）。 */
  produceNear?: boolean;
  /** 建造：有这条能力的单位是建造单位（三个数字在 `BuildPowerHooks`，兵种表里各自覆写）。 */
  buildPower?: BuildPowerHooks;
  /** 建造标志（布尔，给 `hasFlag(def,'builder')` 三处清单用）。 */
  builder?: boolean;
  /**
   * 「状态施加前」的裁决（信息深度，2026-12-19 用户定）。见 `DiffStatusEffectFn` /
   * `StatusApplyGateCtx`。返回 true = 否决这次施加，false = 放行（压过一般免疫），
   * null = 不表态。核心只负责问，不比深度。
   */
  diffStatusEffect?: DiffStatusEffectFn;
  /**
   * 挡负面（2027-01-02，渡劫「万邪不侵」改成「免疫所有负面」用）。
   *
   * 和 `diffStatusEffect` 分开：那个按信息深度比大小（更深的能力能压过抵抗方），
   * 这条是「免疫所有负面」——核心在 `putStatusOn` 的 `statusApplyGate` 之后、等级免疫
   * 之前，只对 debuff 调它。返回 true = 这次负面施加作废；不表态 / false = 照常走后面的
   * 等级免疫与写入。**收容物的负面（来源带信息深度 / 状态自身带深度）不归它管**——
   * 钩子拿得到 core 给的 `infoDepth`，自己选择是否放行（万邪不侵放行，见 defier）。
   * 只看目标身上（天赋 + 已挂上的能力）。
   */
  diffBlocksDebuff?: (c: {
    state: GameState;
    target: Unit;
    status: string;
    /** 这次施加来源的能力 id（没有 = undefined） */
    sourceAbility?: string;
    /** 来源的信息深度（能力 infoDepth / 状态自身 containment:infoDepth；没有 = 0） */
    infoDepth: number;
  }) => boolean | null | undefined;
  /** 「状态移除前」的裁决（信息深度，药瓶清负面用）：见 `DiffStatusRemovalFn` / `StatusRemoveGateCtx` */
  diffStatusRemoval?: DiffStatusRemovalFn;
  /** 「强制位移前」的裁决（信息深度，2026-12-19）：见 `DiffDisplaceFn` / `DisplaceGateCtx` */
  diffDisplace?: DiffDisplaceFn;
  /** 「死亡前」的裁决（信息深度，献祭池即死用）：见 `DiffKillFn` / `KillGateCtx` */
  diffKill?: DiffKillFn;
  /**
   * 「攻击不能减小伤害」（信息深度，最锋利的法棍用）：见 `DiffDamageReduceFn` / `DamageReduceGateCtx`。
   *
   * 这一发攻击算伤害时，**任何会让伤害变小的修正**（护甲、减伤倍率、扣减……）都不许生效。
   * 由**攻方**（出手方）的能力回答：`reduce` 是「被这一刀打中的人」身上那条修正的深度
   * （护甲没有对应能力 → 0）。
   */
  diffDamageReduce?: DiffDamageReduceFn;
  /** 「心智扭曲前」的裁决：见 `DiffMindFn` / `MindGateCtx` */
  diffMind?: DiffMindFn;
  /** 「心智扭曲真的生效了」：见 `MindAppliedFn` */
  onMindApplied?: MindAppliedFn;
  /** 「状态成功贴上之后」（2026-12-19，给对策翻倍用）：见 `StatusAppliedFn` */
  onStatusApplied?: StatusAppliedFn;
  /** 「强制位移之后」（2026-12-19，给对策翻倍用）：见 `DisplacedFn` */
  onDisplaced?: DisplacedFn;
  /**
   * 免疫不超过此等级的负面状态（1 = 免疫一级 debuff：中毒 / 灼烧 / 减速 / 诅咒；
   * 咒缚 / 迟缓 / 熔甲等二级及以上负面状态照常生效）。
   */
  immuneDebuffTier?: number;
  /** false = 不能被治疗（机械） */
  healable?: boolean;
  /** 不引发反击（先手） */
  noCounter?: boolean;
    /**
   * 光环。可以写一条，也可以写一组——一组里每条自带 radius，
   * 于是"攻 +2 只覆盖相邻、移动 +1 覆盖两格"这种兵种可以写成两条。
   *
   * 数组顺序不重要：数值型光环由 auras.ts 合并，效果型光环
   * （治愈、灼烧……）根本不走这个字段。
   */
  aura?: AuraSpec | AuraSpec[];

  /**
   * 动态光环：数值和半径要按"此刻场上有谁"来算的，用这个。
   *
   * 静态 `aura` 是兵种数据里写死的一项，查询时原样返回；而「杀伐阵」要
   * "相邻有几个修士 / 最高几级"决定半径和加成，只能每次现算。
   *
   * 只在 `aurasOfUnit(s, u)` 里合并，所以面板、AI、伤害结算拿到的都是同一份。
   * 代价是它进了每次光环查询的热路径（移动力、攻击力、护甲都要扫一遍），
   * 里面别做 O(n²) 的事。
   */
  auraDynamic?: (c: { state: GameState; self: Unit }) => AuraSpec | AuraSpec[] | null;
  /** 这个能力涉及范围时的默认半径（供效果型光环等使用） */
  radius?: number;

  /* ── 物品向钩子────────────────────────────────
   *
   * 物品的**机制**挂在「物品自己的那条能力」上（不再写死在 `ItemDef.onUse` /
   * `grantsAbility` 上）。物品是挂在某条能力上 / 或者自带能力的，核心不替它们猜：
   *   · `onEquip`   —— 物品**第一次生效**那一刻（进背包 / 主动物品被点生效）
   *   · `onUnequip` —— 物品**不再生效**那一刻（拿走、丢弃、卸下、用完被消耗）
   *   · `onUse`     —— 玩家点「使用」时（替代 `ItemDef.onUse` 函数）
   *   · `canUse`    —— 现在能不能用（返回理由 = 用不上，面板置灰与规则拒绝共用）
   *
   * 物品能力怎么挂到物品上 / 怎么被核心问到 —— 见 `ItemDef.ability` 字段，
   * 以及 `items.ts` 的 `itemAbilityDefOf`。 */

  /** 物品第一次生效那一刻（进背包 / 主动物品被点 `on = true`）：见 `ItemEquipCtx` */
  onEquip?: (c: ItemEquipCtx) => void;
  /** 物品不再生效那一刻（拿走 / 丢弃 / 卸下 / 用完被消耗）：见 `ItemEquipCtx` */
  onUnequip?: (c: ItemEquipCtx) => void;
  /** 物品被「使用」时（替代 `ItemDef.onUse`）：见 `ItemUseCtx`。返回战报；`null` = 这一下不该用 */
  onUse?: (c: ItemUseCtx) => string | null | undefined;
  /** 这件物品现在能不能用（返回理由 = 不能；null/undefined = 能用）：见 `ItemUseCtx` */
  canUse?: (c: ItemUseCtx) => string | null | undefined;
}

/** 「物品第一次生效 / 不再生效」的上下文（`AbilityHooks.onEquip` / `onUnequip` 用） */
export interface ItemEquipCtx {
  state: GameState;
  /** 物品的主人（背包里那位） */
  unit: Unit;
  /** 物品定义 */
  item: ItemDef;
  /** 这一件实例（uid / left / on） */
  inst: ItemInstance;
}

/** 「物品被使用 / 能不能用」的上下文（`AbilityHooks.onUse` / `canUse` 用） */
export interface ItemUseCtx {
  state: GameState;
  /** 使用的人 */
  unit: Unit;
  /** 物品定义 */
  item: ItemDef;
  /** 这一件实例 */
  inst: ItemInstance;
  api: AbilityApi;
}

/**
 * 按 stage 升序跑一组修正。
 *
 * `from` / `to` 用来把同一批钩子劈成几段跑：护甲那段必须夹在
 * "扩展 modifyArmor" 前后各跑一次（穿隙和林地之主在扩展之前、破甲在之后），
 * 伤害那段要夹着魔法段和属性段，回合开始那段中间要清场。
 * 而它们的先后又是规则的一部分，不能合起来算。
 */
export function runStaged<C>(
  list: Staged<C>[] | undefined,
  ctx: C,
  range?: { from?: number; to?: number },
): void {
  if (!list || list.length === 0) return;
  const from = range?.from ?? -Infinity;
  const to = range?.to ?? Infinity;
  const picked = list.filter((h) => h.stage >= from && h.stage < to);
  if (picked.length === 0) return;
  if (picked.length === 1) {
    picked[0]!.apply(ctx);
    return;
  }
  picked.sort((a, b) => a.stage - b.stage);
  for (const h of picked) h.apply(ctx);
}

/**
 * 按对手类型增加固定伤害。伤害阶段同时遍历攻守双方的能力，
 * 只有这一击的出手方能获得加成。反击时出手方会随之交换。
 */
export function attackBonusAgainst(
  amount: number,
  matches: (c: HookCtx, target: Unit) => boolean,
): Staged<HookCtx> {
  return {
    stage: DAMAGE_STAGE.attackFlat,
    apply: (c) => {
      if (c.side === 'attacker' && c.foe && matches(c, c.foe)) c.damage += amount;
    },
  };
}

/**
 * 光环的目标：自己 + 半径内的友军。
 *
 * 治疗光环、大小净化都要这一份名单，而且顺序有意义（先自己，后按棋盘顺序），
 * 所以别让每个扩展各写一遍——写反了战报里的"治愈了 N 个"就会时对时错。
 */
export function auraTargets(c: TurnStartCtx, radius = 1): Unit[] {
  const self = c.self;
  return [
    self,
    ...c.state.units.filter(
      (u) => u.owner === self.owner && u.id !== self.id && distBetweenUnits(c.state, u, self) <= radius,
    ),
  ];
}
