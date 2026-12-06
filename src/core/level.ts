/**
 * 关卡：一张地图 + 一组"这一局怎么打"的设定。
 *
 * ── 它和"固定地图"是什么关系 ─────────────────────────────────────────
 *
 * 固定地图只回答"在哪打"：地形 + 城位，一个兵都不带，也没有任何规则。
 * 关卡在它上面多问几件事：开局谁有什么兵、每一家是真人还是电脑、中途会发生什么、
 * 怎么算赢。所以**关卡里包含一份地图**，而不是"引用"一张地图。
 *
 * ── 为什么整包进局面，而不是只存一个 id ───────────────────────────────
 *
 * 和 `config.fixedMap` 同一条理由：一份配置会跟着存档、联机房间、分享链接一路传下去。
 * 只存 id 的话，对方那边查不到这张关卡（或者查到的是改过之后的版本），
 * 结果就是"两边各打一局不一样的棋，而且不报错"。
 *
 * 所以进局面的永远是**那一刻的快照**（`validateLevel` 返回的就是一份深拷贝）。
 * 我们以后改关卡——调平衡、改错字、把刷兵点挪一格——老存档里的那一份不会跟着变。
 *
 * ── 现在的状态（2026-11-14，批次 0~2）───────────────────────────────
 *
 * 已经有内容的是四项：地图、几家与谁托管、开局部署、扩展规则。
 * 事件表、胜负条件在后面的批次加，加的时候直接往 `LevelDef` 上加字段，
 * 别在别处另起一份。
 *
 * 注册表里的关卡**不允许玩家修改**。等引擎稳了、编辑器开了，再谈玩家自定义；
 * 到那时候"来源"会多一种（玩家上传），但"进局面的是一份快照"这条不变。
 */

import { validateFixedMap, type FixedMap, type MapPoint } from './fixed-maps.ts';
import { expansionById } from './expansions.ts';
import { ERAS, UNIT_TYPES } from './config.ts';
import { STORY_RAW } from '../levels/story/index.ts';
/*
 * 新手教学的四张关（2026-12-05 拆过：这里只拿**数据**，建局函数在各自的 `-run.ts`）。
 *
 * 为什么不走 `registerLevelSource` 再注册一遍：那要多一份"注册"的概念
 * （谁注册、什么时候注册、注册了会不会重复）。拆完之后数据文件不依赖任何东西，
 * 直接 import 就行。这是 2026-12-05 那次拆分的全部意义。
 */
import { basics as tutorialBasics } from './tutorial-basics.ts';
import { crossing as tutorialCrossing } from './tutorial-crossing.ts';
import { build as tutorialBuild } from './tutorial-build.ts';
import { supply as tutorialSupply } from './tutorial-supply.ts';
import { mainFord } from '../levels/main-01-ford.ts';
import { mainCounter } from '../levels/main-02-counter.ts';
/* 第 2 章「铁器」五关（2026-12-06）。2a / 2b 是二选一的两条岔路 */
import { mainCh2Recon } from '../levels/main-ch2-01-recon.ts';
import { mainCh2Assault } from '../levels/main-ch2-02a-assault.ts';
import { mainCh2Hold } from '../levels/main-ch2-02b-hold.ts';
import { mainCh2Duel } from '../levels/main-ch2-03-duel.ts';
import { mainCh2Stronghold } from '../levels/main-ch2-04-stronghold.ts';
// 只取类型，编译后不留 import：types.ts 那边也是用内联 `import('./level.ts')` 的
// 类型位置引用来避开循环依赖，两边都不会在运行期真的互相加载。
import type { CardHighlight, ExtraSeat, MatchConfig, PlayerId, SeatCount, Terrain, UnitTypeDef } from './types.ts';

/**
 * 关卡规定的一个开局兵。
 *
 * 只写"什么兵、站哪"。血量、护甲、攻击全走兵种表——关卡不该另存一份数值，
 * 否则兵种一调平衡，关卡里那份就成了过期的影子。
 */
export interface DeployUnit {
  type: string;
  x: number;
  y: number;
}

/**
 * 一块矩形区域（含四边）。关卡里的"走进某片地方"就用它描述。
 *
 * 为什么先只做矩形：作者是拿坐标写的，矩形是唯一一种**看一眼就知道覆盖哪几格**
 * 的形状。以后要圆形、多边形、按地形选区域，都往 `LevelWhen.enter` 里加变体，
 * 不要另起一套。
 */
export interface LevelZone {
  x0: number;
  y0: number;
  x1: number;
  y1: number;
}

/**
 * 事件什么时候触发。
 *
 * 三条都是"只读局面"的判断——不读时间、不读随机、不读玩家本地的任何东西。
 * 这条不是为了好看：电脑在决定怎么走之前会把几种走法各试一遍（试的时候跑的是
 * 同一套结算），事件也会跟着被"演练"。只读局面的话，演练的结果和真走完全一致，
 * 试完扔掉就行；一旦读了外面的东西，试走和真走就会算出两套答案。
 */
/** `turn` 条件的比较符。不写默认 `>=`（老数据全是这个语义） */
export type TurnOp = '>=' | '<=' | '=' | '>' | '<';

/**
 * 一个「叶子」条件：单个判断。
 *
 * 三种老叶子保持不变（`turn` 多了可选的 `op`），新增 `fired`——
 * "某条事件已经发生过"。它是 `fired` 记录的直接读取，
 * 所以和"标志位"等价，只是不用另外存一个状态。
 */
export type LevelWhenLeaf =
  /**
   * 行动序号和 `at` 的关系（1 起）。注意这是"第几次行动"，不是"第几轮"。
   *
   * `op` 不写＝`>=`。**别轻易用 `=`**：某次结算没跑到事件（动作被拒之类），
   * 这一刻就永久错过且不报错——`>=` 存在的理由就是这个。
   */
  | { kind: 'turn'; at: number; op?: TurnOp }
  /** 某个单位死了。只写 owner 就是"这一家的任何一个兵死" */
  | { kind: 'unitDied'; owner?: PlayerId; type?: string }
  /** 某个单位从区域外走进区域内 */
  | { kind: 'enter'; zone: LevelZone; owner?: PlayerId }
  /**
   * 某条事件**已经发生过**。用 `id` 引用本关里的另一条事件。
   *
   * 这是"把事件串起来"的最小手段：事件 A 里说"伏兵已出动"，事件 B 的条件里
   * 写 `fired(A)`，就得到"伏兵出动之后再做 B"。
   *
   * `times` 是"发生过几次"（2026-11-17 加的计数）：
   *   · 不写 `times` ＝ 发生过就行（老的语义）；
   *   · 写 `times` 就按 `op`（默认 `>=`）比次数。**只有 `repeat: true` 的事件**
   *     次数才会涨过 1——普通事件触发一次就再也不进 pending 了。
   *
   * 同一批里能传播：这一批先执行的 A，后面的 B 在同一批的第二遍扫描里能看到
   * （看到的是**这一遍开头**的次数，所以同一批里 A 触发两次不会串成 2）。
   */
  | { kind: 'fired'; id: string; times?: number; op?: TurnOp }
  /**
   * 这一席**最高的**城的时代等级（没有城＝0）。`op` 默认 `>=`。
   *
   * 用"最高"而不是"某一座"：作者想说的是"这一家已经升到铁器了"，
   * 而不是"它第 2 座城升到铁器了"。
   */
  | { kind: 'cityEra'; seat: PlayerId; op?: TurnOp; value: number }
  /**
   * 这一席**最低的**城的血量（没有城＝0）。`op` 默认 `>=`。
   *
   * 用"最低"：想说的是"它有一座城快破了"，用 `<=` 配一个低值来写。
   */
  | { kind: 'cityHp'; seat: PlayerId; op?: TurnOp; value: number }
  /** 这一席手上的金币。`op` 默认 `>=` */
  | { kind: 'gold'; seat: PlayerId; op?: TurnOp; value: number };

/**
 * 事件条件：叶子，或者一棵组合树。
 *
 * ```
 * { all: [...] }   全部成立
 * { any: [...] }   任一成立
 * { not: X }       X 不成立
 * ```
 *
 * 为什么是树而不是"条件 + 运算符"的平坦数组：树天然带括号和优先级，
 * 不需要给作者解释"AND 比 OR 先算"。编辑器那边用缩进表达层级。
 *
 * 空组是**错误**（校验会拦），不是"永远成立"——触发器里"无条件成立"意味着
 * 每次动作都触发，那是灾难而不是特征。
 */
export type LevelWhen =
  | LevelWhenLeaf
  | { all: LevelWhen[] }
  | { any: LevelWhen[] }
  | { not: LevelWhen };

/** 事件触发后做什么。一批动作按数组顺序执行。 */
export type LevelDo =
  /**
   * **按条件分两支**（2026-11-18）。
   *
   * `when` 用的是和事件触发同一套条件树（`all` / `any` / `not` 全都能用）。
   * 真正不可替代的场景是 **`repeat` 事件 + 分支**：两条"相反条件"的事件各自
   * 只会触发一次，第二次就不响了；分支则每次都按当时的局势选一支。
   *
   * 三条语义要知道：
   *   · **条件读的是"执行到这一步时"的局面**，不是事件触发那一刻——所以
   *     "先给自己加钱、再判断有没有钱"是能工作的；
   *   · 边沿条件（`enter` / `unitDied`）在这里仍然指"**这一手**"，即使事件本身
   *     是 `turn` 触发的；
   *   · `then` / `else` 里的动作按顺序执行，可以再嵌分支（最多 3 层）。
   */
  | { kind: 'branch'; when: LevelWhen; then: LevelDo[]; else?: LevelDo[] }
  /** 刷兵：不看钱、不看产线，只看"这一格站不站得住"*/
  | { kind: 'spawn'; owner: PlayerId; units: DeployUnit[] }
  /** 播报一句。写进战报，双方都能看到（`open`） */
  | { kind: 'say'; text: string }
  /**
   * 弹一张卡，**挡住画面等玩家点继续**（2026-12-05 步 3.8）。
   *
   * 和 `say` 的区别只有一条：`say` 是"往战报里加一行"，玩家一不留神就漏过去；
   * `card` 是"挡在画面中间，不点不往下走"。**剧情演出用它**。
   *
   * 仍会进战报（点了继续之后还留在那里），所以它和 `say` 不是二选一：
   * 想让人一定看见就用 `card`，想留个记录又不想打断就用 `say`。
   *
   * `highlight` 只写"圈谁"（`unitType` / `city`），坐标由界面按当前局面算。
   */
  | { kind: 'card'; text: string; title?: string; highlight?: CardHighlight }
  /** 改这一席电脑的打法（守/攻/经营/停手），AI 下一手就按它来 */
  | { kind: 'doctrine'; seat: PlayerId; strategy: 'auto' | 'rush' | 'boom' | 'hold'; targetSeat?: PlayerId }
  /**
   * 让一个"未登场"的席位上场：放它的城、摆 `level.deploy` 里给它写好的兵。
   *
   * 只做一次（调用后把它从 `hidden` 里去掉）。重复调用不会放两座城。
   * 兵源固定用关卡自己的 `deploy`——事件里再写一遍坐标，作者会有两处要同步。
   */
  | { kind: 'deploy'; seat: PlayerId }
  /**
   * 改地形：把 `zone` 里符合条件的地形改成 `to`。
   *
   * 三条兜底由引擎做，作者不用管：城格跳过；格上站着兵就挤到最近能站的空地
   * （挤不到就没了，会在战报里说一声）；桥塌了连着桥本身一起没。
   *
   * **不自动拦截"把地图切成两块"**——"断了桥才能守住"本身就是一种设计，
   * 引擎去拦反而是拦创意。这一关能不能打完，是批量自检该管的事。
   */
  | { kind: 'terrain'; zone: LevelZone; to: LevelTerrain; only?: LevelTerrain[] }
  /**
   * 点亮一片区域：这些格子此后**一直可见**（地形和上面的单位都不再被迷雾遮住）。
   *
   * 用在不希望玩家瞎猜的地方：护送关的终点（不然开着雾根本不知道往哪走）、
   * 伏兵刷出来的位置（让"那儿有人"这件事立刻成立）。
   *
   * **这就是开关**：想点亮就加这条动作，不想让玩家看见的隐秘事件就别加。
   * 它是"信息"不是"效果"——不改地形、不刷兵、不造成任何规则变化，
   * 只是把这片从迷雾里揭出来。没开迷雾的对局里它无害（本来就全可见）。
   *
   * `turns`：亮几次行动（默认 1）。1 已经覆盖"当下 + 下一手"两个行动序号
   * （事件常在对方回合触发，只亮当下一手等于玩家没看见）。
   * **写负数 = 一直亮**（比如 `turns: -1`），给"地图上永久该知道的位置"用。
   */
  | { kind: 'reveal'; zone: LevelZone; turns?: number }
  /**
   * 给某一席加金币（`amount` 写负数就是扣，扣到 0 为止，不会变负）。
   *
   * 为什么单开一条：刷兵表达不了"这一家突然有钱了"。刷兵不看钱也不吃钱，
   * 而作者想说的话往往是"援军带着军费到了"或"补给线被劫了"——那是钱包的事，
   * 不是兵的事。扣款封底 0，避免把一个负资产丢进 AI 的估值里。
   */
  | { kind: 'gold'; seat: PlayerId; amount: number }
  /**
   * **直接判定这一席胜利**（2026-11-17）。
   *
   * 给"胜利条件写不出来的那种赢"用：护送某人到某地之后触发一段剧情，剧情走完
   * 才算赢；或者"撑到援军抵达"——援军是事件刷出来的，胜利也由那一条事件说了算。
   *
   * 判定记在 `levelState.decided`：`checkWinner` 会**先认它**，所以不会被后面
   * 的常规判定覆盖。一局只认第一次（先判先赢）。
   */
  | { kind: 'win'; seat: PlayerId }
  /**
   * **对区域内的单位或城墙造成伤害**（2026-11-19）。
   *
   * 给爆炸、毒雾、落石这类"一次性打到一片"的东西用。和刷兵一样，不经过普攻流程。
   *
   * 三条要写清楚的口径：
   *   · **经过护甲**走 `hurtPhysical`（甲先减，最低 0），`ignoreArmor: true` 则
   *     直接扣血——注意这是**真的无视**，不是"甲减半"；
   *   · `times` 是**多段**：每一段都单独过甲，所以"3 段各 5 点"打重甲比
   *     "1 段 15 点"更弱（和普攻的多段是一个道理）；
   *   · 打死的单位会**记进这一手的 `died`**，所以同一批里引用 `unitDied` 的
   *     事件能看到它——和普攻打死一样。
   */
  | {
      kind: 'damage';
      zone: LevelZone;
      amount: number;
      /** 默认只打部队和普通建筑。 */
      targets?: 'units' | 'cities' | 'both';
      /** 真＝完全无视护甲；不写＝走护甲减免 */
      ignoreArmor?: boolean;
      /** 打几段（默认 1，最多 20） */
      times?: number;
      /** 只打这一方的目标；不写＝区域内不分敌我 */
      owner?: PlayerId;
    };

/**
 * 一件事：什么时候、做什么。
 *
 * `id` 是它在这一关里的名字，**也是"已经发生过没有"的钥匙**——这个记录写在局面里
 * （`state.levelState.fired`），不放程序里。理由见上面 `LevelWhen` 那段：
 * 放程序里会被试走改乱，表现是"有时候事件不触发"，而且完全查不出来。
 */
export interface LevelEvent {
  id: string;
  when: LevelWhen;
  do: LevelDo[];
  /** 默认只触发一次。写 `true` 才是每次都触发（同一条回合数没有意义，只对 enter 有用） */
  repeat?: boolean;
}

/**
 * 这一关**写死的开局设定**。
 *
 * 为什么需要它：面板上那几个开关（时代、尺寸、先手）会直接改变这一局的强度——
 * 最要命的是**时代决定开局金币**（青铜 120，每升一级 +240）。同一张"3 打 6 死守"，
 * 玩家把时代调到信息化，守方就能靠开局那笔钱直接堆出防线，难度全没了。
 * 所以关卡必须能把这些也钉住，而不是只钉住兵力和扩展。
 *
 * 规矩和扩展规则一样：**写了就锁，没写就归玩家**。
 */
/**
 * 这一关专属的 AI 参数。
 *
 * 同一套 AI 要在"渡过一条窄河的攻坚"和"守着一个人别送死"里都表现正常，靠全局参数是做不到的：
 * 前者需要它**不管战线、各打各的**，后者需要它**极度惜命**。所以让关卡自己带一份。
 *
 * 只影响这一局（`config.level.ai` 是快照），别的对局照旧。
 */
export interface LevelAiTuning {
  /**
   * 战线收拢强度，0~2，默认 1。
   *
   * AI 有一条"跑得太靠前的停下来等队友"的规则：超过战线的人，推进分砍到 15%。
   * 这在开阔地是对的（整条线一起压），但**河会把战线切成两段**——先过去的几个
   * 永远算"在战线前面"，于是永远停着等，而后面的大部队被窄桥堵着过不来，
   * 整支部队就僵在桥头。
   *
   * 0  = 完全不管战线，谁快谁先上（攻坚图要的）；
   * 1  = 默认；
   * 2  = 收得更紧（守将这类"不能死"的场面）。
   */
  cohesion?: number;
  /**
   * 战意：放大/缩小"朝目标推进"的分数，0.2~3，默认 1。
   *
   * 和 `cohesion` 分工：那个管"要不要等队友"，这个管"值不值得往前走"。
   */
  appetite?: number;
  /**
   * 风险厌恶，0.2~2，默认 1。**这是"进攻性"的主旋钮。**
   *
   * AI 每走一格都要算"这个落点会被几个人打到、会掉多少血"，再拿这个惩罚去抵消
   * "朝目标推进"的收益。推进一格只值几分，而站进对方射程要扣二十分往上——
   * 所以守方只要摆出几个兵，它就宁可待在桥头不动。这是"AI 太胆小"的真正来源，
   * 和战术档（rush/hold）无关，那些只改倾向，改不动这笔账。
   *
   * 0.4 左右 = 愿意用伤亡换推进（攻坚图）；1 = 默认；1.5 以上 = 极度惜命（护主）。
   */
  riskAversion?: number;
  /**
   * **僵局压力**，0~3，默认 0（不启用）。
   *
   * 有些关会停在一个"谁都不动"的稳定态：攻方压在火力圈外、守方缩在城里，
   * 双方每回合的最优解都是"别动"。这个值让"朝目标推进"的分**随回合数加码**
   * （`1 + pressure × turn/25`，封顶 4 倍），越拖越往对面压。
   *
   * 和 `riskAversion` 分工不同：那个管"怕不怕死"，这个管"拖下去值不值得动"。
   * 0.5~1 是"慢慢加压"，2 以上是"这一关不允许僵持"。
   *
   * **只对没有城的席位生效**：有城的 AI 是防守方，给它加码只会让它丢下城墙去送。
   * 另外它还会打开一层"督战"：核心 AI 认为这一回合没事可做时，替它挑一个
   * 还能动、且这一步真的更接近敌城的单位走一步（否则二十多个单位里只有三四个在动）。
   */
  pressure?: number;
}
export interface LevelSetup {
  /** 开局时代（1 起）。锁了它，开局金币、可造兵种也就一起锁了 */
  startEra?: number;
  /** 谁先手。多人局本来就不能选先手（席位顺序牵着城位），所以只收 A / B */
  firstSide?: 'A' | 'B';
  /** 每家两座城 */
  twoCities?: boolean;
  /**
   * **逐席开局金**（2026-11-24）。写了就覆盖"按时代算"的那个数。
   *
   * 为什么要有：开局金原来只有一个来源 `startGoldFor(startEra)`，于是关卡想摆
   * "金不够、只能靠手里这点兵"的局面就没办法——作者只能用第 1 手的 gold 事件去扣，
   * 而那条路扣不准（扩展开局还会加钱，实测差 61 金），也看不见。
   *
   * 缺省不写＝保持老行为（按时代给），所以老关卡一个字段都不用改。
   */
  gold?: Partial<Record<PlayerId, number>>;
  /**
   * 开局雾气（2026-11-24）。`true` = 开雾、`false` = 关雾，不写 = 跟面板/默认（开）。
   *
   * 为什么需要：单机制题（考"这一格该不该站"）必须关雾，否则出题人和答题人看的不是
   * 同一张图；而关卡原来没有这个字段，于是"关卡版"和"手摆快照版"永远是两局
   * （实测同一个 S-001，关雾时 v3 绿、开雾时红）。
   */
  fog?: boolean;
}

/**
 * 事件能把格子改成哪些地形。
 *
 * 排除三种：
 *   · `city` —— 城压在格子上，格子指向城，把城格改成水会得到一座悬空的城；
 *   · `void` —— "这里还没有东西"，只有空间站棋盘才有；
 *   · `bridge` —— 桥面是**由桥这个单位维持的**（`syncBridges` 每次动作后对账，
 *     没有桥单位的桥面会被打回水面）。事件直接写 `bridge` 会在下一手被悄悄改回去，
 *     作者会以为"改了没生效"。要修桥就让工兵去修。
 */
export type LevelTerrain = Exclude<Terrain, 'city' | 'void' | 'bridge'>;

/** 运行时白名单，和上面的类型一一对应（类型在运行期查不了，所以留一份） */
export const LEVEL_TERRAINS: readonly LevelTerrain[] = [
  'plain',
  'forest',
  'hill',
  'water',
  'shallow',
  'deep',
  'mountain',
  'plateau',
  'valley',
  'marsh',
  'dune',
  // 2026-12-03 步 7：月壤/环形山搬进太空包，不属于"关卡能改的本体地形"。
  // 关卡要改月球地面的话，得让关卡也带上太空包——那是以后的事。
];

/**
 * 这一关怎么算赢。
 *
 * **`group` 决定"多条条件之间怎么连"**（2026-11-17 加）：
 *   · 同一组（`group` 相同）→ **全部满足**才算赢（and）；
 *   · 不同组 → 任一组满足即赢（or），按出战顺序判，先满足的那组说了算；
 *   · 不写 `group` → 当作第 1 组，等价于旧行为（任意一条成立即赢，因为每条自成一组的写法也能表达）。
 *
 * 为什么用"分组"而不是再加一个 `{kind:'all', of:[…]}` 的嵌套结构：
 * 嵌套会让编辑器长成一棵树（要缩进、要拖进拖出），而作者真正想说的九成是
 * "这几条要一起做到"，分组就是一颗扁平的芯片，改一个数字即可。
 * 出局/胜负的语义没变：每一组内部仍然只回答"谁赢"，不回答"谁输"。
 *
 * 只表达"谁赢"，**不表达"怎么输"**。这不是偷懒，是刻意的：原引擎的失败判定
 * （城丢光、没兵又造不起）本来就在跑，关卡不需要另写一套。于是：
 *   · 守城关：守满时限 → 提前判守方赢；城丢了 → 照普通规则判攻方赢。
 *   · 护送关：有人到达 → 判赢；护送方被灭 → 照普通规则判输。
 *
 * 好处是 `checkWinner` 只多一个"提前宣布赢"的分支，**原有判定一个字不动**，
 * 普通对局完全不受影响。这是批次 4 敢动这块地基的前提。
 */
export type LevelGoal =
  /** 守到第 `untilTurn` 次行动时（守方还活着）算赢 */
  | { kind: 'survive'; seat: PlayerId; untilTurn: number; group?: number }
  /** 这一席的任意一个兵（或指定兵种）走进区域算赢 */
  /**
   * 这一席的任意一个兵（或指定兵种）走进区域算赢。
   *
   * `label` 是显示给人看的名字（"信使"）。不写就用 `unitType` 去全局兵种表查；
   * 关卡独有兵种查不到，那就只能显示 id —— 顶栏会写成"把「messenger」送到…"。
   */
  | { kind: 'escort'; seat: PlayerId; zone: LevelZone; unitType?: string; label?: string; group?: number }
  /**
   * 斩首：`loser` 场上再没有该兵种的兵时，`winner` 赢。
   *
   * **限制**：这个兵种必须是"造不出来、这一关独有"的（关卡部署摆上去的那个）。
   * 否则对方一边死一边补同型兵，这个条件永远不会成立。P4 里没有关卡用它，
   * 留待以后给单位加"标记"之后再用它做真正的首领。
   */
  | { kind: 'assassinate'; winner: PlayerId; loser: PlayerId; unitType?: string; label?: string; group?: number }
  /**
   * 攒钱：这一席手上金币到 `amount` 就算赢。
   *
   * 和"守到第 N 次行动"是同一类"过程目标"，区别只在于衡量的是经济而不是时间。
   * 读的是**当前**金币（不是累计收入）——所以花钱会把它推远，作者想让它成立，
   * 就得保证这一关的金矿/收入撑得起这个数（或者由 `gold` 事件往里面注钱）。
   */
  | { kind: 'gold'; seat: PlayerId; amount: number; group?: number };

/**
 * 胜利条件的人话版本。顶栏、选关页、开局战报都用它，免得三处各写一遍措辞。
 *
 * `me` 是**看这句话的人坐在哪一席**，可选。
 *
 *   · 不传（选关页、开局战报）＝"以目标所有者的口吻说"，外面会补上席位名，
 *     读起来是"红方：消灭对方全部「X」"。
 *   · 传了（顶栏）＝**改写成这个人该做的事**。差别只在 `assassinate`：
 *     第二关的目标写成 `winner: 'B', loser: 'A'`（弓手死就输），
 *     等于从敌方视角声明。不翻译的话顶栏会显示
 *     "消灭对方全部我方弓手"——主语是乱的（2026-12-05 实机截图看到的）。
 */
export function goalText(goal: LevelGoal, me?: PlayerId): string {
  if (goal.kind === 'survive') {
    // 守方是别人、我要去打它的时候，说的是"在多少步内解决掉它"
    if (me && goal.seat !== me) return `${goal.untilTurn} 次行动内解决对方`;
    return `守住 ${goal.untilTurn} 次行动`;
  }
  if (goal.kind === 'gold') {
    if (me && goal.seat !== me) return `对方要攒到 ${goal.amount} 金币（别让它攒到）`;
    return `手上攒到 ${goal.amount} 金币`;
  }
  if (goal.kind === 'escort') {
    const { x0, y0, x1, y1 } = goal.zone;
    const at = x0 === x1 && y0 === y1 ? `(${x0}, ${y0})` : `(${x0}, ${y0})–(${x1}, ${y1})`;
    const who = goal.label
      ? `「${goal.label}」`
      : goal.unitType
        ? `「${UNIT_TYPES[goal.unitType]?.name ?? goal.unitType}」`
        : '一个兵';
    if (me && goal.seat !== me) return `别让${who}走到 ${at}`;
    return `把${who}送到 ${at}`;
  }
  /*
   * `label` 是**目标所有者自己起的名字**（第二关写的是"我方弓手"）。
   * 从对面念的时候必须换掉"我方/敌方"这两个词，否则会念出
   * "消灭对方全部我方弓手"——2026-12-05 顶栏就是这个毛病。
   *
   * 只换这两个词，不重写整个名字：作者起的名字（"信使""守将"）要保住。
   */
  const flip = (name: string): string => name.replace(/我方/g, '对方').replace(/敌方/g, '我方');
  const raw = goal.label ?? (goal.unitType ? `「${UNIT_TYPES[goal.unitType]?.name ?? goal.unitType}」` : '主力');
  const mine = !me || goal.loser === me;
  const what = mine ? raw : flip(raw);
  if (me && goal.loser === me) {
    /*
     * 这是我"不能被消灭"的一方（第二关的弓手）。
     * 说成"保住"比说"别被杀"顺口，而且直接告诉玩家该干什么。
     */
    return `保住${what}，消灭对方`;
  }
  /*
   * 念法只有一种，但要看名字里有没有"对方"这个词：
   *
   *   · 作者起的名字里**没提谁家的人**（"守将""信使""主力"）→ 补一句"对方"，
   *     说清是谁家的：**消灭对方全部「守将」**；
   *   · 名字里已经写了归属（翻过来之后是"对方弓手"）→ 再说"对方"就重复了：
   *     ~~消灭对方全部对方弓手~~ → **消灭对方弓手**。
   */
  if (/对方|敌方/.test(what)) return `消灭${what}`;
  return `消灭对方全部${what}`;
}

/**
 * 这一关对扩展的要求。
 *
 * 三档语义（面板上也是这么显示的）：
 *   · `require` 必须开：玩家没勾也强制加上；
 *   · `forbid` 禁用：玩家勾了也强制去掉；
 *   · 没提到的：**保留玩家自己的选择**。
 *
 * 为什么必须有这一条：关卡里的部署和事件会点名某个兵种。
 * 作者写了"刷两个剑修"，玩家把修真包关了，那不是"少个兵"，是开局就查不到兵种。
 * `require` 管的就是这件事。
 */
export interface LevelExpansionRules {
  /** 这一关必须开 */
  require?: string[];
  /** 这一关必须禁 */
  forbid?: string[];
  /**
   * 能开，但会让这一关明显变难——只是**提示**，不锁。
   *
   * 和 require/forbid 是三件不同的事：那两个是关卡对规则的硬要求（会改这一局怎么打），
   * 这个是作者对玩家的提醒（"加了这个，这一关会从难变成难玩"）。所以它不参与锁定，
   * 只出现在简报页和扩展列表上。
   *
   * 典型例子：孤城只有 3 个守兵，开了「闪电战」或「高机动性」之后，攻方的机动优势
   * 会被放大到无法应对。这种不该禁——玩家想挑战就该让他试——但得先说一声。
   */
  warn?: string[];
}

/**
 * 关卡里"这一局几家、谁在操作、多出来的两席城在哪"。
 *
 * 单独一层是因为它和地图格式无关：`FixedMap` 是**公开**的地图格式（玩家上传的那套），
 * 只有 A/B 两组城位；第三四席属于关卡自己知道的事，不该混进公开格式里。
 */
export interface LevelSeats {
  /** 这一关几家 */
  count: SeatCount;
  /**
   * 第三、第四席的城（左上角）。A/B 用地图自带的那两组，这里只写多出来的。
   *
   * `count` 是 3 就必须给 C；是 4 就必须给 C 和 D。
   * **例外**：在 `cityless` 里点名的席位不需要城，见下面那个字段。
   */
  cities?: Partial<Record<ExtraSeat, MapPoint[]>>;
  /** 哪些席位由电脑操作。不写＝全是真人；写了 B 就是 B 交给电脑 */
  ai?: PlayerId[];
  /**
   * 逐席的开局时代。没写的席位用全局 `setup.startEra`。
   *
   * 只对"晚到的第三方"有意思：两家打了半局，第三家带着铁器时代的城和兵进场。
   * 注意城的 `era` 本来就逐城独立（收入、可造兵种、升级都读它），
   * 这里只是让建局时给某一席的城写一个别的数字，不是新机制。
   *
   * **时代的领先是暂时的**：玩家花钱升两三次城就追平。所以想让第三方真的强，
   * 要落在"入场那一刻的兵力和兵种"上，别指望科技差一直压着。
   */
  cityEra?: Partial<Record<PlayerId, number>>;  /**
   * **没有城的席位**（2026-11-16 新增）。
   *
   * 语义：这一席开局就没有城、没有产线、没有收入，靠 `deploy` 摆的兵打一场。
   * 出局条件跟着变：**兵打光即出局**（不是"城全丢光"——它从来没有城）。
   *
   * 用来表达"孤军""决斗图"这类玩法。三件事要注意：
   *   · 必须写 `deploy`，否则开局零兵＝第一帧就出局（校验会拦）；
   *   · 不能同时有城（`map.citiesA/B` 或 `seats.cities` 里给它城是自相矛盾的）；
   *   · **兵打光就输，引擎不看你后面还有没有援军**。带波次的关卡要自己保证前期不被打光。
   */
  cityless?: PlayerId[];
  /**
   * **同盟**（2026-11-16）：同一组里的席位互为友军。
   *
   * 不写＝每家各自为战（既有对局一个字都不变）。写了之后：
   *   · **不能互相攻击**（打兵、打城都拦）；
   *   · **可以穿过友军的单位**，但不能停在上面；
   *   · 胜负按**队**算：只剩一队活着才算结束（否则"打光敌人之后队友之间打不了，
   *     对局永远收不了场"）；
   *   · AI 不会把队友当目标。
   *
   * **视野不共享**：两人还是各看各的雾。共享了"两个人配合"就退化成"一个人操作两条线"，
   * 那不如直接让一个人玩两家。
   *
   * 每个坐人的席位必须**恰好**出现在一个队里；不写就是各家独立。
   */
  teams?: PlayerId[][];
  /**
   * 开局**不在场上**的席位。
   *
   * 和"出局"是两件事：出局是打没了，未登场是还没来。所以它不占回合、不算出局、
   * 不参与"还剩几家"的统计；地图上没有它的城，也没有它的兵。
   * 要靠一个 `deploy` 事件把它叫上场（那时才放城、摆兵）。
   *
   * 这一条是整套里最省事的表达方式：不用发明"中立阵营"，只是让某一席**晚一点上班**。
   */
  hidden?: PlayerId[];
}

/**
 * 关卡内容版本。
 *
 * 每一关自己带 `version`，改了内容就 +1。它的用处只有一个：
 * 读一份老存档时，能判断"这一局用的是这一关的哪一版"。
 * 不靠这个数字做迁移，只靠它说清"你打的那一局和现在这关不一样"。
 */
export const LEVEL_VERSION = 1;

export interface LevelDef {
  /** 唯一键，形如 `level:probe-flat`。以后玩家做的用 `user:<行号>` */
  id: string;
  /** 内容版本，改了就 +1（见上面） */
  version: number;
  name: string;
  /** 选关时显示的一句话。写"这一关要你干什么"，不要写剧情 */
  brief?: string;
  /**
   * 这一关的地图。建局时**优先于** `config.fixedMap`：
   * 关卡自带地图，就不该再让面板上那张随机图插一脚。
   */
  map: FixedMap;
  /**
   * 这一局几家、谁在操作、第三四席的城在哪。不写＝按面板上的选择走。
   *
   * 关卡一旦写了它，**就是这一关的硬设定**，玩家在面板上改不动
   * （改得动的只有"没被关节点掉的那些"，见批次 2 的扩展规则）。
   */
  seats?: LevelSeats;
  /** 写死的开局设定（时代 / 先手 / 双城）。没写的仍然归玩家 */
  setup?: LevelSetup;
  /**
   * **不进玩家的自由选关列表**（`playableLevels()` 会滤掉）。
   *
   * 两种用途：
   *   · 测试夹具（平地探针 / 三岔口 / 断后……）——各验一条机制，不追求好玩，
   *     放进选关列表玩家点进去只会觉得是半成品；
   *   · **新手教学的四张关**（2026-12-05 起）——它们从「关卡」页的新手章进，
   *     不该在自由对局里再出现一次（否则同一关有两个入口，其中一个还不记进度）。
   *
   * 关掉标记也不会删掉它们——探针二十多段全靠夹具，删了等于把回归覆盖一起删。
   */
  dev?: boolean;
  /**
   * **编辑器示例关**：菜单里进「编辑器」那一栏，不进「关卡」。
   *
   * 菜单分两栏之后（2026-11-17）定下的口径：
   *   · 不写 `demo` = **主线 / 教学关**，进「关卡」——那是给玩家一条完整流程的；
   *   · `demo: true` = 用来展示"关卡编辑器能做什么"的样本，进「编辑器」。
   *
   * 这两栏的区别不是难度，而是**目的**：主线关要有教学节奏和叙事，示例关只要
   * 每张演示一两个编辑器能力（部署、事件、晚到的一家、同盟……）。所以内建那五张
   * 全标了 `demo`——它们本来就是照"验证功能"做的，难度高低不代表教学价值。
   */
  demo?: boolean;
  /**
   * **支线关**（2026-11-18）：进菜单的「支线」栏。
   *
   * 为什么要有第三栏：「关卡」栏是主线 / 教学关，那条线有专人按顺序填，
   * 别人往里塞一张剧情关会打乱节奏（而且顺序、前后依赖都不在自己手里）。
   * 支线是"和主线共用世界观、但可以单独打"的关——**不占主线位置、不要求顺序**。
   *
   * 三栏的关系：
   *   · 不写任何标记 = 主线（进「关卡」）；
   *   · `demo: true`   = 编辑器示例关（进「编辑器」）；
   *   · `side: true`   = 支线（进「支线」）。
   * 优先级：`demo` > `side` > 主线。两个都写时按 `demo` 算（示例关优先，别偷偷进支线）。
   */
  side?: boolean;
  /**
   * 支线里的**分卷名**（2026-11-18）：同名的一组会在「支线」栏里归到同一个标题下。
   *
   * 为什么用显示名而不是 id：支线是给玩家看的目录，一个卷名就够了；
   * 真要做"卷 → 章节"两级结构时再换成 id + 注册表，现在不值得多一层。
   */
  chapter?: string;
  /**
   * **本地标记成"剧情关"**（2026-11-17）。
   *
   * 给开发者的自测口子：在编辑器里勾一下，这张关立刻出现在「关卡」栏，
   * 不用等它进仓库的 `src/levels/story/`。只有**本机**看得到——它随关卡 JSON
   * 一起存，但云端上传走的是另一条路，不会因为勾了它就把别人的关塞进主线。
   *
   * 和 `demo` 的分工：`demo` 是"这是示例关，进编辑器栏"；`story` 是
   * "这是主线关，进关卡栏"。两个都写时以 `story` 为准（见 `storyLevels`）。
   */
  story?: boolean;
  /**
   * 这一关自带、别的对局里没有的兵种。
   *
   * 为什么不用全局兵种表加：`守将`这种是关卡概念，不该出现在别的对局的规则书、
   * 兵种池、AI 采购表里。放在这里，只在建局时合并进本局的 `unitTypes`。
   *
   * 想做"只此一个、谁也造不出"的单位，用 `summonedOnly: true`——那条标记
   * 的语义正好是"不进产线、AI 不采购"，引擎里已经跑通（AI 三处都跳过它）。
   */
  units?: Record<string, UnitTypeDef>;
  /**
   * **这一关禁用的兵种**（id 列表）：两边都不能招募、不能被建造单位盖出来。
   *
   * 和上面的 `units` 是两件相反的事：那个是"只在这一关存在的兵"，
   * 这个是"本来存在、但这一关不许造"的兵。
   *
   * 用处是**别让玩家用敌人的招牌兵反打敌人**——比如「邪龙」关，玩家自己
   * 各造一条邪龙王就能把对面碾了，剧情上也不成立（那是黑暗势力那边的东西）。
   *
   * 事件里的 `spawn` **不受影响**：禁的是"产线"，不是"兵种表"。
   * 这一关要禁玩家造邪龙王，但敌人那边照样得靠事件把它刷出来。
   * 已经在场上的兵也不会被删（读档、或者禁用是后来才加的）。
   */
  banUnits?: string[];
  /** 这一关专属的 AI 参数（见 `LevelAiTuning`）。不写＝用默认 AI */
  ai?: LevelAiTuning;
  /**
   * 每席开局的兵。**没写的席位照旧按规则自动撒**（这是"加字段不改变老行为"的写法：
   * 关卡没提这件事，就等于这件事不存在）。
   *
   * 写了就必须写全——写了两个兵就只有两个兵，不会再自动补开局部队，也不会送经济单位。
   * 作者要的是"这一关就这么几个人"，补两个农民上去会让数字对不上。
   *
   * 只校验结构（在界内、不重叠、兵种非空）；**这个兵种在这一局存不存在**
   * 要等 `createMatch` 拿到兵种表才知道，那边再查一次，查不到就跳过并在战报里说一声。
   */
  deploy?: Partial<Record<PlayerId, DeployUnit[]>>;
  /** 这一关要求 / 禁止的扩展（见 `LevelExpansionRules`）*/
  expansions?: LevelExpansionRules;
  /**
   * 这一关会发生什么。
   *
   * 按数组顺序检查；一次动作里若有多条同时成立，就按顺序全执行。
   * 不做"事件 A 触发事件 B"这种链式依赖——那需要一个"上一件事发生过"的条件，
   * 留给以后；现在多件事写在同一个 `do` 里就能表达同样的效果。
   */
  events?: LevelEvent[];
  /**
   * 怎么算赢。不写＝按普通规则（把对手打光）。
   *
   * 写了就是"**提前**宣布赢"：目标达成立刻结束，不必等对手出局。
   */
  goals?: LevelGoal[];
  /**
   * 这一关用哪套**分步引导**（`ui/tutorial.ts` 里那套"一步一步教你做什么"的卡片）。
   *
   * 值是一个名字，对应 `ui/tutorial.ts` 里登记的一套步骤：
   *   `'basics'` / `'crossing'` / `'supply'` / `'counter'`
   *
   * **为什么放关卡上而不是节点上**：引导是"这一关怎么教"的一部分，
   * 和地图、兵力、事件同层。放在节点上会让"同一张关在两个章里引导不同"
   * 变成可能，而那不是想要的行为。
   *
   * 不写＝这一关没有引导，开打就直接是普通对局。
   *
   * **引导步骤本身还是代码**（要读局面：圈哪一格、判断做到了没有），
   * 这里只声明"用哪一套"。以后要做"剧情演出也写进数据"，那是另一条路
   * （见 `docs/DESIGN-CHAPTER-MAP-2026-12-05.md` 第 3.8 步）。
   */
  guide?: string;
}

/**
 * 按"点几个格子"的方式拼地形行。
 *
 * 为什么不用手抄：`docs/MAPS-2026-11-01-fixed-and-upload.md` 里记着一次事故——
 * 32 行的地图手抄错了一个字符，肉眼完全看不出来，最后是靠 md5 对不上才发现的。
 * 地图是数据里最经不起手抖的一种，能生成就别抄。
 */
function rowsOf(w: number, h: number, paint: Array<[number, number, string]>): string[] {
  const grid = Array.from({ length: h }, () => Array.from({ length: w }, () => '.'));
  for (const [x, y, ch] of paint) {
    const row = grid[y];
    if (row && row[x] !== undefined) row[x] = ch;
  }
  return grid.map((r) => r.join(''));
}

/**
 * 「三岔口」的地形：一条竖河把左边那家和另外两家隔开，中间留三个格子的渡口。
 *
 * 为什么这么画：三方混战最怕"两家先隔着打、第三家看戏"。所以三家要**离得差不多**——
 * 红方在左中，蓝方在右上，绿方在右下，到中间渡口的步数接近。河只隔开红方，
 * 渡口在正中间，谁想偷袭谁都得从那片开阔地过。
 */
const TRI_PAINT: Array<[number, number, string]> = (() => {
  const out: Array<[number, number, string]> = [];
  // 竖河：x=7 一列，只有正中间三格能过
  for (let y = 0; y < 16; y += 1) {
    if (y < 6 || y > 8) out.push([7, y, '~']);
  }
  // 几片林子当掩体、几块丘陵当高地。不要多：多了 AI 会绕路绕到超时
  out.push([3, 3, 'f'], [4, 3, 'f'], [3, 4, 'f']);
  out.push([10, 6, 'f'], [11, 6, 'f'], [10, 7, 'f']);
  out.push([2, 9, 'h'], [3, 9, 'h'], [2, 10, 'h']);
  out.push([5, 12, 'f'], [6, 12, 'f'], [5, 13, 'f']);
  return out;
})();

/**
 * 「断后」的地形：一条竖河横在中间，只有一座桥。
 *
 * 这张图的全部意义在那座桥上——守方一个兵卡住桥面，攻方人多也得一个一个上。
 * 河其他地方一律不通（`~` 深水，陆军过不去），所以"走别处绕过去"不成立。
 */
const REAR_PAINT: Array<[number, number, string]> = (() => {
  const out: Array<[number, number, string]> = [];
  for (let y = 0; y < 14; y += 1) out.push([6, y, '~']);
  // 唯一的一座桥。写在河之后，把那一格的水盖成桥面
  out.push([6, 7, '=']);
  out.push([3, 3, 'f'], [4, 3, 'f'], [3, 4, 'f']);
  out.push([10, 10, 'f'], [10, 11, 'f'], [11, 10, 'f']);
  return out;
})();

/**
 * 「死守」的地形：两片林子当掩体，一块高地给守方架弓。
 *
 * 没有河也没有桥——这是 P4 的样本关，要验的是"守到某时"，不是地形。
 * 地形只负责让"守"这件事有一点讲究：弓手站高地，民兵堵缺口。
 */
const HOLD_PAINT: Array<[number, number, string]> = [
  [5, 5, 'f'], [6, 5, 'f'], [5, 6, 'f'], [6, 6, 'f'],
  [2, 3, 'f'], [3, 3, 'f'],
  [7, 8, 'h'], [8, 8, 'h'], [7, 9, 'h'], [8, 9, 'h'],
];

/**
 * 「断桥」的地形：一条竖河、一座桥。
 *
 * 这张图只为一件事而存在——**桥会在你眼前消失**。所以河要够宽（陆军过不去），
 * 桥要唯一，两边的兵都要看得见对方。
 */
const CUT_PAINT: Array<[number, number, string]> = (() => {
  const out: Array<[number, number, string]> = [];
  for (let y = 0; y < 14; y += 1) out.push([7, y, '~']);
  out.push([7, 7, '=']);
  out.push([4, 4, 'f'], [5, 4, 'f'], [4, 5, 'f']);
  out.push([9, 10, 'f'], [10, 10, 'f'], [9, 11, 'f']);
  out.push([3, 10, 'h'], [4, 11, 'h']);
  return out;
})();

/**
 * 内建关卡。
 *
 * 分两层，别混：
 *   · **玩家关**（没有 `dev` 标记）：孤城 / 斩首 / 黄雀 / 护送 / 邪龙。五张各教一件事——
 *     用地形换时间、集中兵力打一点、第三方与时机、无城护送穿越、两人合作守大图。
 *   · **测试夹具**（`dev: true`）：平地探针、断后、断桥、三岔口、死守。
 *     各验一条机制，不进玩家菜单，探针二十多段靠它们跑。
 */
/**
 * 「孤城」的地形：一条竖河、一座桥。和「断桥」同一副骨架，但这是一张**给人玩**的图：
 * 城只有一座，河对面有两座城，压力从第一轮就在。
 */
/**
 * 「孤城」的地形：**两列宽的河**、**2×2 的桥面**。
 *
 * 「桥宽」说的是**过河方向的通行格数**，不是桥跨了几列河。
 * 河是竖的、过河走横向，所以通行口宽不宽只看桥面在 **y 方向**占了几个格子：
 * 只画 (7,7)(8,7) 是"跨过两列河、但只开一个口子"，还是一个兵堵得死；
 * 要真的两格宽，桥面得是 (7,7)(8,7)(7,8)(8,8) 这四格。
 *
 * 为什么非要两个宽：
 *   · 一个格子的桥＝一个兵封死全场，守方派一个人堵在那儿就赢了一半；
 *   · 一列宽的河＝"弓箭手站在西岸白打东岸"（弓手射程 3，距离 2 就够）。
 *
 * 代价是图更挤，所以把对岸的城往后挪了两格（11 起），给前排留出缓冲。
 */
const SOLO_PAINT: Array<[number, number, string]> = (() => {
  const out: Array<[number, number, string]> = [];
  for (let y = 0; y < 14; y += 1) {
    out.push([7, y, '~']);
    out.push([8, y, '~']);
  }
  // 桥面 2×2：通行口两格宽，四个格子一起塌，守方没法"先堵一格再看情况"
  out.push([7, 7, '='], [8, 7, '='], [7, 8, '='], [8, 8, '=']);
  out.push([4, 4, 'f'], [5, 4, 'f'], [4, 5, 'f']);
  out.push([10, 6, 'h'], [10, 5, 'h']);
  return out;
})();

/**
 * 「护送」的地形：一条横长 18×8 的走廊。
 *
 * 没有河——这一关的主题是"快"不是"堵"。地形只做三件事：
 *   1. 中段几片林子和丘陵，是**天然的伏击点**（经过那里会刷追兵）；
 *   2. 上下两排丘陵把走廊压窄，逼护送队走中间、没法贴边绕；
 *   3. 右端 B 的城压住出口，玩家必须从城旁冲过去，而不是绕过去。
 */
const ESCORT_PAINT: Array<[number, number, string]> = (() => {
  const out: Array<[number, number, string]> = [];
  // 上下两排丘陵：把地图压成一条 3 格高的走廊（y=2..5 是主路）
  for (let x = 4; x < 15; x += 1) {
    out.push([x, 0, 'h'], [x, 1, 'h']);
    out.push([x, 6, 'h'], [x, 7, 'h']);
  }
  // 中段伏击点：一片林子 + 一块高地
  out.push([7, 3, 'f'], [8, 3, 'f'], [7, 4, 'f']);
  out.push([11, 4, 'h'], [11, 5, 'h']);
  return out;
})();

/**
 * 「邪龙」的地形：28×18 的大图，北面一道山脊，中央开一道裂隙。
 *
 * 为什么这么大：这关要的是"发育时间"。两座城摆在南边两角，敌人的空军从北面
 * 裂隙进来，光飞过来就要三四个回合——这段时间正是玩家造兵、升时代、把火枪
 * 架到高地上的窗口。小图会把这段窗口压没。
 *
 * 地形只做三件事：
 *   1. **山脊 + 裂隙**：视觉上告诉你"威胁从哪儿来"，也顺带给地面部队一点遮挡；
 *   2. **焦土**：裂隙正下方那片沙丘，是邪龙落过的地方（`full` 事件还会把它扩大）；
 *   3. **城前丘陵**：给火枪手一点射程优势——这是全图唯一"该站人"的地方。
 *
 * 注意：敌人全是**飞行单位**，山、河、林都拦不住它们。地形在这里是给玩家用的，
 * 不是给敌人用的。别指望靠地形把它们挡住。
 */
const DRAGON_PAINT: Array<[number, number, string]> = (() => {
  const W = 28;
  const out: Array<[number, number, string]> = [];
  // 北面山脊：y=0 整行，中央 x=12..15 是裂隙（邪龙进来的口子）
  for (let x = 0; x < W; x += 1) if (x < 12 || x > 15) out.push([x, 0, '^']);
  // 山脊向两侧延伸两行，把北面压成"只有中间能过"的样子
  for (let y = 1; y <= 2; y += 1) {
    for (let x = 0; x < 7; x += 1) out.push([x, y, '^']);
    for (let x = 21; x < W; x += 1) out.push([x, y, '^']);
  }
  // 裂隙下方的焦土（沙丘）
  for (let y = 1; y <= 6; y += 1) {
    for (let x = 11; x <= 16; x += 1) {
      if (y <= 2 && (x < 12 || x > 15)) continue; // 别盖住山脊
      out.push([x, y, 'd']);
    }
  }
  // 中段掩体：两片林子
  out.push([6, 7, 'f'], [7, 7, 'f'], [6, 8, 'f'], [7, 8, 'f'], [8, 8, 'f']);
  out.push([20, 7, 'f'], [21, 7, 'f'], [20, 8, 'f'], [21, 8, 'f'], [19, 8, 'f']);
  // 正中的一块高地：谁占了谁视野好，但离两座城都不近
  out.push([13, 10, 'h'], [14, 10, 'h'], [13, 11, 'h'], [14, 11, 'h']);
  // 两座城前的阵地（丘陵：火枪站上去多一格射程）
  out.push([9, 12, 'h'], [11, 12, 'h'], [10, 13, 'h']);
  out.push([15, 12, 'h'], [17, 12, 'h'], [16, 13, 'h']);
  // 两城之间的连接线上放两棵树，别让中间一片空
  out.push([13, 14, 'f'], [14, 14, 'f']);
  return out;
})();

/**
 * 「潮」系列：三张对称关的生成器（2026-11-18）。
 *
 * 三张关的**地图、玩家兵力、敌人群数完全一样**，只有两群敌人的成分不同。
 * 这样"哪一支更难缠"是可比出来的，而不是各写一张关、各配一套兵再猜。
 *
 * 一群敌人固定是 1 头领 + 3 中坚 + 2 杂兵：
 *   · 影系：影主 + 3 暗影 + 2 蚀影
 *   · 血系：血核 + 3 淤血 + 2 血肉
 *
 * 胜负只认"头领全死"。混编那关两个头领**同属一组**（组内是"且"），
 * 所以必须两个都杀掉——这正是我们想要的；分到两组的话就变成"杀一个就赢"。
 */
/** 「潮」系列里一队敌人的编制：1 头领 + 2 中坚 + 1 杂兵 */
const TIDE_SQUAD = {
  shadow: { boss: 'shadow-lord', mid: 'shade', low: 'shadow-beast' },
  blood: { boss: 'blood-core', mid: 'blood-pool', low: 'flesh' },
  bone: { boss: 'bone-unnamed', mid: 'bone-corpse', low: 'bone-skeleton' },
} as const;

type TideKind = keyof typeof TIDE_SQUAD;

function tideLevel(o: {
  id: string;
  name: string;
  brief: string;
  groups: TideKind[];
  leader: string;
  unit?: string;
  opening: string;
  growing: string;
  down: string;
}): LevelDef {
  const squad = TIDE_SQUAD;

  /**
   * 一群敌人：1 头领 + 2 中坚 + 1 杂兵 = 4 个。
   *
   * 为什么是 4 而不是 6：第一版按"1+3+2"配，两群就是 12 个，比改动前的影潮（7 个）
   * 多了近一倍，AI 打 AI 的结果直接从"玩家能压着打"变成"20 个行动被打穿"。
   * 编队规模要贴着原来那关走，否则三张关之间能比、但和玩家记忆里的影潮对不上。
   */
  const group = (kind: TideKind, y: 'top' | 'bottom') => {
    const t = squad[kind];
    const y0 = y === 'top' ? 2 : 15;
    const dir = y === 'top' ? 1 : -1;
    return [
      { type: t.boss, x: 15, y: y0 },
      { type: t.mid, x: 14, y: y0 + dir },
      { type: t.mid, x: 16, y: y0 + dir * 2 },
      { type: t.low, x: 13, y: y0 },
    ];
  };

  const kinds = new Set(o.groups);
  const leaders = [...kinds].map((k) => squad[k].boss);

  return {
    id: o.id,
    version: LEVEL_VERSION,
    /*
     * 支线关（`side`）：进菜单「关卡」栏里的「黑暗动乱」那一卷，不占主线的位置。
     * 主线那条线有别人按顺序填，这张塞进去会打乱节奏。
     */
    side: true,
    chapter: '黑暗动乱',
    name: o.name,
    brief: `${o.brief}（数值是占位版，先看这一关的节奏对不对。）`,
    map: {
      id: `levelmap:${o.id.replace('level:', '')}`,
      name: o.name,
      w: 18,
      h: 18,
      rows: rowsOf(18, 18, [
        // 中间一片林子，把两边隔开一点，也给玩家一段可以撤退的路
        [7, 4, 'f'], [8, 4, 'f'], [7, 5, 'f'], [8, 5, 'f'], [9, 5, 'f'],
        [8, 12, 'f'], [9, 12, 'f'], [9, 13, 'f'],
        [4, 9, 'h'], [5, 9, 'h'], [12, 9, 'h'], [13, 9, 'h'],
      ]),
      citiesA: [{ x: 1, y: 8 }],
      // B 席没有城（cityless），这两组都不会用到
      citiesB: [],
      source: 'builtin',
    },
    /*
     * B 是没有城的席位：敌人不造兵，只靠"自己长大"（暗影杀人、化血、增生）。
     * 它也因此不吃"丢城"那套出局判定——兵打光才完。
     */
    seats: { count: 2, ai: ['B'], cityless: ['B'] },
    // 第 5 代：玩家得拿得出打得穿 10+ 甲的东西，不然这关只有挨打的份
    setup: { startEra: 5, firstSide: 'A' },
    expansions: { require: ['cultivation', 'dark-turmoil'] },
    deploy: {
      A: [
        { type: 'tank', x: 4, y: 7 },
        { type: 'tank', x: 4, y: 10 },
        { type: 'commando', x: 3, y: 7 },
        { type: 'commando', x: 3, y: 10 },
        { type: 'hmg', x: 2, y: 11 },
        { type: 'crew', x: 2, y: 6 },
      ],
      B: [...group(o.groups[0]!, 'top'), ...group(o.groups[1] ?? o.groups[0]!, 'bottom')],
    },
    /*
     * 只认"头领全死"。不要"守住 N 回合"那种保底胜利条件——玩家实际打下来能压着打，
     * 守满就判赢等于白打（这两版都试过了，见设计文档）。
     * 混编关两个头领写在同一组里：组内是"且"，所以必须两个都死。
     */
    goals: leaders.map((t) => ({
      kind: 'assassinate' as const,
      winner: 'A' as const,
      loser: 'B' as const,
      unitType: t,
      label: o.leader,
      group: 1,
    })),
    events: [
      { id: 'opens', when: { kind: 'turn', at: 1 }, do: [{ kind: 'say', text: o.opening }] },
      { id: 'grows', when: { kind: 'turn', at: 10 }, do: [{ kind: 'say', text: o.growing }] },
      ...leaders.map((t, i) => ({
        id: `down-${i}`,
        when: { kind: 'unitDied' as const, type: t },
        do: [{ kind: 'say' as const, text: o.down }],
      })),
    ],
  };
}

/**
 * 「大势」模板：24×24、**玩家双城**、**三队敌人**（2026-11-18）。
 *
 * 为什么另起一个模板而不是把「潮」关拉大：两群敌人只能比"两支谁更强"，
 * 要比"1 系 / 2 系 / 3 系混编"就得三群。地图也跟着放大（18→24）、玩家多一座城
 * （对面三路，一座城的经济撑不住）。
 *
 * 三队各占一条路（上/中/下），玩家两座城一上一下，中间靠机动。
 */
function tideBigLevel(o: {
  id: string;
  name: string;
  brief: string;
  groups: [TideKind, TideKind, TideKind];
  leader: string;
  opening: string;
  growing: string;
  down: string;
}): LevelDef {
  /** 一队敌人：头领 + 中坚 + 杂兵，围着锚点摆 */
  const group = (kind: TideKind, y0: number) => {
    const t = TIDE_SQUAD[kind];
    return [
      { type: t.boss, x: 21, y: y0 },
      { type: t.mid, x: 20, y: y0 - 1 },
      { type: t.mid, x: 20, y: y0 + 1 },
      { type: t.low, x: 22, y: y0 },
    ];
  };

  const kinds = new Set(o.groups);
  const leaders = [...kinds].map((k) => TIDE_SQUAD[k].boss);

  return {
    id: o.id,
    version: LEVEL_VERSION,
    side: true,
    chapter: '黑暗动乱 · 大势',
    name: o.name,
    brief: `${o.brief}（数值是占位版，先看这一关的节奏对不对。）`,
    map: {
      id: `levelmap:${o.id.replace('level:', '')}`,
      name: o.name,
      w: 24,
      h: 24,
      rows: rowsOf(24, 24, [
        // 上中下三条路各有一段林子和丘陵，给玩家卡位的地方
        [8, 5, 'f'], [9, 5, 'f'], [8, 6, 'f'], [9, 6, 'f'],
        [12, 11, 'h'], [13, 11, 'h'], [12, 12, 'h'],
        [8, 18, 'f'], [9, 18, 'f'], [8, 19, 'f'],
        [15, 8, 'h'], [16, 8, 'h'],
        [15, 16, 'h'], [16, 16, 'h'],
      ]),
      // 玩家两座城，一上一下——三队敌人从右边三路压过来
      citiesA: [{ x: 1, y: 4 }, { x: 1, y: 18 }],
      citiesB: [],
      source: 'builtin',
    },
    seats: { count: 2, ai: ['B'], cityless: ['B'] },
    setup: { startEra: 5, firstSide: 'A' },
    expansions: { require: ['cultivation', 'dark-turmoil'] },
    deploy: {
      A: [
        // 上路
        { type: 'tank', x: 4, y: 5 },
        { type: 'commando', x: 5, y: 6 },
        { type: 'hmg', x: 3, y: 6 },
        // 中路机动
        { type: 'tank', x: 5, y: 11 },
        { type: 'commando', x: 5, y: 12 },
        // 下路
        { type: 'tank', x: 4, y: 18 },
        { type: 'commando', x: 5, y: 17 },
        { type: 'hmg', x: 3, y: 17 },
        // 经济
        { type: 'crew', x: 2, y: 3 },
        { type: 'crew', x: 2, y: 19 },
      ],
      B: [
        ...group(o.groups[0], 4),
        ...group(o.groups[1], 12),
        ...group(o.groups[2], 20),
      ],
    },
    /*
     * 头领全死才算赢。同系三队只有一个头领兵种（一条目标就够），
     * 混编时每种头领一条——写在同一组里（组内是"且"），所以必须全清。
     */
    goals: leaders.map((t) => ({
      kind: 'assassinate' as const,
      winner: 'A' as const,
      loser: 'B' as const,
      unitType: t,
      label: o.leader,
      group: 1,
    })),
    events: [
      { id: 'opens', when: { kind: 'turn', at: 1 }, do: [{ kind: 'say', text: o.opening }] },
      { id: 'grows', when: { kind: 'turn', at: 12 }, do: [{ kind: 'say', text: o.growing }] },
      ...leaders.map((t, i) => ({
        id: `down-${i}`,
        when: { kind: 'unitDied' as const, type: t },
        do: [{ kind: 'say' as const, text: o.down }],
      })),
    ],
  };
}

/**
 * 「满潮」的地形：一条竖河把战场切成两半，只有两处渡口。
 *
 * 为什么给两个玩家一条河：同盟最怕"各打各的"，河把战场逼成两条战线，
 * 两个人必须先商量"谁守上渡口、谁守下渡口"，不然总有一边被穿过去。
 */
function fullTidePaint(): Array<[number, number, string]> {
  const paint: Array<[number, number, string]> = [];
  const crossings = new Set([9, 10, 22, 23]);
  for (let y = 0; y < 32; y += 1) {
    const ch = crossings.has(y) ? '=' : '~';
    paint.push([14, y, ch], [15, y, ch]);
  }
  // 东岸的山：分割出三条走廊，避免"一马平川"
  for (const [x, y] of [
    [24, 3], [25, 3], [24, 4], [30, 4], [30, 5], [24, 11], [25, 11],
    [24, 12], [30, 19], [30, 20], [25, 27], [24, 27], [24, 28], [30, 27],
  ] as const) {
    paint.push([x, y, '^']);
  }
  // 西岸（玩家侧）的林子和丘陵：给防守方一点遮蔽和卡位
  for (const [x, y] of [
    [7, 3], [8, 3], [7, 4], [9, 10], [10, 10], [8, 11], [7, 20], [8, 20], [9, 21],
    [10, 30], [11, 30], [8, 31], [12, 15], [12, 16],
  ] as const) {
    paint.push([x, y, 'f']);
  }
  for (const [x, y] of [
    [6, 12], [7, 12], [11, 6], [11, 7], [6, 18], [10, 25], [11, 26],
  ] as const) {
    paint.push([x, y, 'h']);
  }
  // 东岸的沼泽：飞行单位不怕，地面单位得绕
  for (const [x, y] of [[20, 8], [21, 9], [20, 23], [21, 24], [22, 15]] as const) {
    paint.push([x, y, 'w']);
  }
  return paint;
}

/* ══════════════════════════════════════════════════════════════════
 * 「骨海」：64×64 的程序化地形
 *
 * 手写一格一格的坐标太死板（第一版就是这样，山是长方形、林子是一团一团的）。
 * 这里改成**按顺序铺**：每一步只做一件事，前一步的结果是后一步的输入——
 * 和战役地图生成器同一套路子（山脉 → 丘陵 → 森林 → 水 → 路 → 城），
 * 只是那边的城位算法不适用（它是两家对峙，这里是一家四城）。
 *
 * 顺序（2026-11-19 作者定的）：
 *   1 中间的海 → 2 西北几条南北向山脉 → 3 东西向小山脉 → 4 山边的丘陵
 *   → 5 丘陵边的森林 → 6 三道堤坝 → 7 砍开山脉修路 → 8 摆城（两家人各四座）
 *   → 9 零星点缀
 *
 * 全程用固定种子的 LCG，同一个 seed 永远同一张图（关卡要能复现、能进存档）。
 * ══════════════════════════════════════════════════════════════════ */

const BONE_SEA = {
  w: 64,
  h: 64,
  /** 中间那条海的两端 */
  seaX0: 30,
  seaX1: 43,
  /** 海心小岛（成帝碑放这儿） */
  island: { x0: 35, x1: 38, y0: 27, y1: 29 },
  /** 三道堤坝的顶端与宽度 */
  causeways: [
    { y: 9, height: 2 },
    { y: 31, height: 3 },
    { y: 53, height: 2 },
  ],
  seed: 20261119,
} as const;

/** 线性同余：只要确定性，不要质量（和 mapgen 里那个同款） */
function boneSeaRng(seed: number): () => number {
  let s = (seed >>> 0) || 1;
  return () => {
    s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

/**
 * 生成「骨海」的地图。
 *
 * 返回 `rows` 和**它自己摆的城位**——两件事必须由同一次调用产出，
 * 否则关卡里的城会和地形对不上（第一版就是手写坐标，改地形时忘了一起改）。
 */
export function boneSeaMap(): { rows: string[]; citiesA: MapPoint[]; citiesB: MapPoint[] } {
  const { w, h } = BONE_SEA;
  const rng = boneSeaRng(BONE_SEA.seed);
  const g: string[] = new Array(w * h).fill('.');
  const at = (x: number, y: number): string => g[y * w + x] ?? '.';
  const put = (x: number, y: number, ch: string): void => {
    if (x < 0 || y < 0 || x >= w || y >= h) return;
    g[y * w + x] = ch;
  };
  /** 这一圈有没有指定地形 */
  const near = (x: number, y: number, ch: string, r = 1): boolean => {
    for (let dy = -r; dy <= r; dy += 1) {
      for (let dx = -r; dx <= r; dx += 1) {
        if (dx === 0 && dy === 0) continue;
        if (at(x + dx, y + dy) === ch) return true;
      }
    }
    return false;
  };

  // ── 1. 中间的海 ────────────────────────────────────────────────
  for (let y = 0; y < h; y += 1) {
    for (let x = BONE_SEA.seaX0; x <= BONE_SEA.seaX1; x += 1) put(x, y, '~');
  }
  // 海岸线不是一把直尺：两侧各随机啃掉/长出一点
  for (let y = 0; y < h; y += 1) {
    if (rng() < 0.35) put(BONE_SEA.seaX0 - 1, y, '~');
    if (rng() < 0.35) put(BONE_SEA.seaX1 + 1, y, '~');
  }

  // ── 2. 西侧几条南北向山脉 ──────────────────────────────────────
  // 每条山脊在走的过程中左右抖动，中间留缺口（后面再决定哪些是路）
  for (const [baseX, top, bottom] of [
    [8, 0, 63],
    [18, 2, 40],
    [26, 20, 63],
  ] as Array<[number, number, number]>) {
    let x = baseX;
    for (let y = top; y <= bottom; y += 1) {
      if (rng() < 0.4) x += rng() < 0.5 ? -1 : 1;
      x = Math.max(1, Math.min(29, x));
      put(x, y, '^');
      if (rng() < 0.35) put(x + 1, y, '^');
    }
  }

  // ── 3. 东西向的小山脉 ──────────────────────────────────────────
  for (const [y0, x0, x1] of [
    [21, 0, 6],
    [35, 0, 6],
    [47, 12, 17],
    [12, 20, 25],
    [55, 19, 24],
  ] as const) {
    let y = y0;
    for (let x = x0; x <= x1; x += 1) {
      if (rng() < 0.3) y += rng() < 0.5 ? -1 : 1;
      put(x, y, '^');
      if (rng() < 0.3) put(x, y + 1, '^');
    }
  }

  // ── 4. 山脉旁边的丘陵 ──────────────────────────────────────────
  for (let y = 0; y < h; y += 1) {
    for (let x = 0; x < w; x += 1) {
      if (at(x, y) !== '.' || x > 29) continue;
      if (near(x, y, '^', 1) && rng() < 0.55) put(x, y, 'h');
    }
  }

  // ── 5. 丘陵旁边的森林 ──────────────────────────────────────────
  for (let y = 0; y < h; y += 1) {
    for (let x = 0; x < w; x += 1) {
      if (at(x, y) !== '.' || x > 29) continue;
      if (near(x, y, 'h', 1) && rng() < 0.5) put(x, y, 'f');
    }
  }

  // ── 6. 三道堤坝：浅流 → 踩实的平原 → 沼泽 → 平原 → 浅流 ────────
  for (const cw of BONE_SEA.causeways) {
    for (let dy = 0; dy < cw.height; dy += 1) {
      const y = cw.y + dy;
      for (let x = BONE_SEA.seaX0 - 1; x <= BONE_SEA.seaX1 + 1; x += 1) {
        if (x <= BONE_SEA.seaX0 + 2 || x >= BONE_SEA.seaX1 - 2) put(x, y, 's');
        else if (x === 36 || x === 37) put(x, y, 'w');
        else put(x, y, '.');
      }
    }
  }

  // ── 7. 砍开山脉修路 ────────────────────────────────────────────
  // 每两条山脊之间打通两条横路（南北各一条），三条堤坝各有一条引道接过来
  for (const y of [6, 16, 27, 38, 50, 60]) {
    for (let x = 1; x <= 29; x += 1) {
      if (at(x, y) === '^') put(x, y, '.');
      if (at(x, y + 1) === '^') put(x, y + 1, '.');
    }
  }
  for (const cw of BONE_SEA.causeways) {
    const y = cw.y + Math.floor(cw.height / 2);
    for (let x = 20; x <= 29; x += 1) {
      if (at(x, y) === '^') put(x, y, '.');
    }
  }

  // ── 8. 摆城：两家人各四座，全在西侧 ────────────────────────────
  /** 2×2 全是平地、且离已有的城够远 */
  const clear4 = (x: number, y: number, taken: MapPoint[]): boolean => {
    if (x < 1 || y < 1 || x + 1 > 29 || y + 1 > h - 1) return false;
    for (const t of taken) if (Math.abs(t.x - x) < 7 && Math.abs(t.y - y) < 7) return false;
    for (let dy = 0; dy < 2; dy += 1) {
      for (let dx = 0; dx < 2; dx += 1) if (at(x + dx, y + dy) !== '.') return false;
    }
    return true;
  };
  /** 在理想位置附近找一个能安城的地方 */
  const settle = (wantX: number, wantY: number, taken: MapPoint[]): MapPoint | null => {
    for (let r = 0; r <= 10; r += 1) {
      for (let dy = -r; dy <= r; dy += 1) {
        for (let dx = -r; dx <= r; dx += 1) {
          if (Math.abs(dx) !== r && Math.abs(dy) !== r) continue;
          const x = wantX + dx;
          const y = wantY + dy;
          if (clear4(x, y, taken)) return { x, y };
        }
      }
    }
    return null;
  };

  const taken: MapPoint[] = [];
  const place = (wantX: number, wantY: number): MapPoint => {
    const p = settle(wantX, wantY, taken) ?? { x: 2, y: 2 };
    taken.push(p);
    return p;
  };
  // A 在北半个谷地、B 在南半个；x 交替放在两条山脊之间
  const citiesA = [place(2, 3), place(12, 8), place(3, 25), place(13, 24)];
  const citiesB = [place(2, 42), place(12, 47), place(3, 57), place(13, 56)];

  // 城周围清出一圈空地：城要能出兵、兵要能走出去
  for (const c of [...citiesA, ...citiesB]) {
    for (let dy = -1; dy <= 2; dy += 1) {
      for (let dx = -1; dx <= 2; dx += 1) {
        const ch = at(c.x + dx, c.y + dy);
        if (ch === '^' || ch === '~') put(c.x + dx, c.y + dy, '.');
      }
    }
  }

  // ── 9. 零星点缀（西侧）＋ 东岸刻意平（仙帝不需要遮掩）──────────────
  for (let y = 0; y < h; y += 1) {
    for (let x = 0; x < w; x += 1) {
      if (at(x, y) !== '.' || x > 29) continue;
      const roll = rng();
      if (roll < 0.05) put(x, y, 'f');
      else if (roll < 0.07) put(x, y, 'h');
      else if (roll < 0.075) put(x, y, 'w');
    }
  }
  // 东岸：稀疏的林丘，保证仙帝的兵能铺开
  for (let y = 0; y < h; y += 1) {
    for (let x = BONE_SEA.seaX1 + 2; x < w; x += 1) {
      const roll = rng();
      if (roll < 0.06) put(x, y, 'f');
      else if (roll < 0.09) put(x, y, 'h');
    }
  }

  // 海心小岛：先把这一片的海填回来，保证陆军上不去
  const isl = BONE_SEA.island;
  for (let y = isl.y0 - 1; y <= isl.y1 + 1; y += 1) {
    for (let x = isl.x0 - 1; x <= isl.x1 + 1; x += 1) put(x, y, '~');
  }
  for (let y = isl.y0; y <= isl.y1; y += 1) {
    for (let x = isl.x0; x <= isl.x1; x += 1) put(x, y, '.');
  }

  // 仙帝的营地：最东边清出一片空地
  for (let y = 26; y <= 36; y += 1) {
    for (let x = 50; x <= 62; x += 1) put(x, y, '.');
  }
  // 骨灰罐的角落：也清出来（不然 2×2 的罐子放不下）
  for (let y = 58; y <= 63; y += 1) {
    for (let x = 57; x <= 63; x += 1) put(x, y, '.');
  }

  return {
    rows: Array.from({ length: h }, (_, y) => g.slice(y * w, (y + 1) * w).join('')),
    citiesA,
    citiesB,
  };
}

/** 骨海的地图与城位（同一份数据，关卡和部署都用它，免得两边对不上） */
const BONE_SEA_MAP = boneSeaMap();

/**
 * 从城位派生开局兵：每座城门口一个民兵 + 一个**工匠**，另外第一座城多给一个**炼气士**。
 *
 * 2026-11-19 改的两处：
 *   · 原来第二格放的是 `crew`（建筑队，**第 5 代**，280 金）——开局是青铜时代，
 *     放一个五代单位等于白送，玩家会觉得"我什么时候能造这个？"（他自己也发现不对）。
 *     换成同时代同职能的**工匠**（`anc_engineer`，1 代、55 金）。
 *   · 每方多送**一个炼气士**：这一关的实话是"只有修真的路线能对上仙帝"，
 *     那就别让玩家自己摸索前 30 回合，开局手上先有一个能练的种子。
 */
function boneSeaDeploy(cities: MapPoint[]): Array<{ type: string; x: number; y: number }> {
  const out: Array<{ type: string; x: number; y: number }> = [];
  cities.forEach((c, i) => {
    const ring: Array<[number, number]> = [
      [c.x, c.y + 2], [c.x + 2, c.y], [c.x - 1, c.y], [c.x, c.y - 1],
      [c.x + 1, c.y + 2], [c.x - 1, c.y + 1], [c.x + 2, c.y + 1], [c.x + 1, c.y - 1],
    ];
    const free = ring.filter(([x, y]) => BONE_SEA_MAP.rows[y]?.[x] === '.');
    if (free.length < 2) return;
    out.push({ type: 'militia', x: free[0]![0], y: free[0]![1] });
    out.push({ type: 'anc_engineer', x: free[1]![0], y: free[1]![1] });
    // 第一座城多一个炼气士（i === 0），别每座城都塞——那是八个，太厚了
    if (i === 0 && free[2]) out.push({ type: 'qi-cultivator', x: free[2]![0], y: free[2]![1] });
  });
  return out;
}

/**
 * 新手教学的四张关——**唯一一处"关卡文件 → 关卡对象"的登记**。
 *
 * ── 加一张新手关要改哪几处 ──────────────────────────────────────
 *
 *   **两处**：
 *     1. 写一个 `LevelDef`（`tutorial-xxx.ts`）；
 *     2. 在 `levels/chapters.ts` 的节点里写它的 `levelId`。
 *
 * 还要在下面这张表里加一行 import —— 但**这不是"加关要记得改的地方"**，
 * 它是"TS 怎么知道有这么一个文件"的手续。漏了的话 tsc 当场红
 * （章节里的 id 查不到），不会像以前那样静默跑到运行时才出问题。
 *
 * ── 以前错在哪 ──────────────────────────────────────────────────
 *
 * 以前是 `TUTORIAL_LEVELS: LevelDef[] = [...]` 一张手写的顺序清单，
 * 它和章节里的节点**说的是同一件事**（"这几张关存在"）。两边都要改，
 * 漏一处不报错——2026-12-05 的"点新手关跳到战役页"就是这么来的。
 *
 * 现在只留一张 `Record<id, LevelDef>`：**id 是键，不存在"顺序"这一层含义**。
 * 顺序归章节管。`TUTORIAL_LEVELS` 从这张表派生，不再是第二份数据。
 *
 * ── 为什么还要 `dev: true` ──────────────────────────────────────
 *
 * 这四关从「关卡」页的新手章进，不该在自由选关里再出现一次
 * （同一关两个入口、其中一个还不记进度）。`dev` 是"进不进自由选关"的安排，
 * 不写进关卡文件——那是这一层的事，不是关卡本身的性质。
 */
const TUTORIAL_BY_ID: Record<string, LevelDef> = {
  [tutorialBasics.id]: tutorialBasics,
  [tutorialCrossing.id]: tutorialCrossing,
  [tutorialBuild.id]: tutorialBuild,
  [tutorialSupply.id]: tutorialSupply,
};

/**
 * 新手教学的四张关，带 `dev`。——**从上面那张表派生，不是第二份数据**。
 *
 * `allLevels()` 用它（让"全部关卡"里有这四张），`levelById()` 走同一个来源。
 * 顺序取对象键的顺序（= 上面字面量的书写顺序），但**别依赖这个顺序**：
 * 真正的顺序在 `levels/chapters.ts`。
 */
export const TUTORIAL_LEVELS: LevelDef[] = Object.values(TUTORIAL_BY_ID).map((l) => ({ ...l, dev: true as const }));

/** 按 id 找教程关。返回的是 `TUTORIAL_LEVELS` 里的那一份（带 `dev`） */
function tutorialById(id: string): LevelDef | null {
  return TUTORIAL_LEVELS.find((l) => l.id === id) ?? null;
}

export const LEVELS: LevelDef[] = [
  /* ── 玩家关 1：孤城（防守）────────────────────────────────── */
  {
    id: 'level:lone-city',
    version: LEVEL_VERSION,
    demo: true,
    name: '孤城',
    brief: '14×14。你只有一座城，河对岸有两座。桥会被炸，水会退——撑到第 30 次行动。',
    map: {
      id: 'levelmap:lone-city',
      name: '孤城',
      w: 14,
      h: 14,
      rows: rowsOf(14, 14, SOLO_PAINT),
      citiesA: [{ x: 1, y: 6 }],
      citiesB: [
        { x: 11, y: 3 },
        { x: 11, y: 10 },
      ],
      source: 'builtin',
    },
    seats: { count: 2, ai: ['B'] },
    setup: { startEra: 1, firstSide: 'A' },
    ai: { riskAversion: 0.2, cohesion: 0, appetite: 3 },
    deploy: {
      A: [
        { type: 'lumberjack', x: 4, y: 4 },
        { type: 'militia', x: 4, y: 7 },
        { type: 'archer', x: 3, y: 7 },
        { type: 'militia', x: 4, y: 8 },
      ],
      B: [
        { type: 'militia', x: 9, y: 7 },
        { type: 'militia', x: 9, y: 8 },
        { type: 'militia', x: 10, y: 7 },
        { type: 'militia', x: 10, y: 8 },
        { type: 'archer', x: 10, y: 5 },
        { type: 'archer', x: 10, y: 6 },
        { type: 'archer', x: 10, y: 9 },
        { type: 'archer', x: 10, y: 10 },
        { type: 'tower', x: 9, y: 6 },
        { type: 'tower', x: 9, y: 9 },
      ],
    },
    goals: [{ kind: 'survive', seat: 'A', untilTurn: 30 }],
    expansions: { require:['era-arms'] , forbid: ['turn-order-comp', 'blackout', 'bloodbath'], warn: ['blitz', 'high-mobility'] },
    /*
     * 三段压力：
     *   1~5 次行动：
     *   第 11 次行动：整条河退成浅流——防线从 1 格变成 14 格，逼他把人收拢到城下硬撑。
     *
     * 第二段刻意**不写 `only`**：整条河一起变，包括桥墩那一格。
     * 留着桥墩是深坑也没用——那格谁都过不去，等于少一个突破点，压力反而不够。
     */
    events: [
      {
        id: 'flank-1',
        when: { kind: 'turn', at: 6 },
        do: [
          { kind: 'say', text: '北边冒出斥候，小心之后更多的援兵。' },
          { kind: 'spawn', owner: 'B', units: [{ type: 'scout', x: 2, y: 0 }] },
        ],
      },
      {
        id: 'wave-1',
        when: { kind: 'turn', at: 8 },
        do: [
          { kind: 'say', text: '对岸有人在动。' },
          { kind: 'spawn', owner: 'B', units: [{ type: 'knight', x: 12, y: 7 }] },
        ],
      },
      {
        id: 'blow',
        when: { kind: 'turn', at: 10 },
        do: [
          { kind: 'say', text: '桥被洪水冲垮了。' },
          { kind: 'terrain', zone: { x0: 7, y0: 0, x1: 8, y1: 13 }, to: 'deep' },
        ],
      },
      {
        id: 'wave-2',
        when: { kind: 'turn', at: 12 },
        do: [
          { kind: 'say', text: '东岸又有人在集结。' },
          { kind: 'spawn', owner: 'B', units: [{ type: 'knight', x: 12, y: 7 }, { type: 'knight', x: 12, y: 8 }] },
        ],
      },
      {
        id: 'flank-2',
        when: { kind: 'turn', at: 15 },
        do: [
          { kind: 'say', text: '北边骑兵绕行来了，南边也有先遣部队。' },
          { kind: 'spawn', owner: 'B', units: [{ type: 'knight', x: 2, y: 0 }, { type: 'scout', x: 3, y: 13 }] },
        ],
      },
      {
        id: 'wave-3',
        when: { kind: 'turn', at: 15 },
        do: [
          { kind: 'say', text: '又上来一队人，这次带着长弓手。' },
          { kind: 'spawn', owner: 'B', units: [{ type: 'knight', x: 12, y: 7 }, { type: 'knight', x: 12, y: 8 }, { type: 'longbow', x: 13, y: 7 }, { type: 'longbow', x: 13, y: 8 }] },
        ],
      },
      {
        id: 'ebb',
        when: { kind: 'turn', at: 18 },
        do: [
          { kind: 'say', text: '水位退了。整条河都能淌过去。' },
          { kind: 'terrain', zone: { x0: 7, y0: 0, x1: 8, y1: 13 }, to: 'shallow' },
        ],
      },
      {
        id: 'wave-4',
        when: { kind: 'turn', at: 18 },
        do: [
          { kind: 'say', text: '又上来一队长弓手。' },
          { kind: 'spawn', owner: 'B', units: [{ type: 'longbow', x: 13, y: 7 }, { type: 'longbow', x: 13, y: 8 }] },
        ],
      },
      {
        id: 'end',
        when: { kind: 'turn', at: 22 },
        do: [
          { kind: 'say', text: '河断流了。' },
          { kind: 'terrain', zone: { x0: 7, y0: 0, x1: 8, y1: 13 }, to: 'plain' },
        ],
      },
      {
        id: 'wave-5',
        when: { kind: 'turn', at: 22 },
        do: [
          { kind: 'say', text: '东岸又有人在集结。' },
          { kind: 'spawn', owner: 'B', units: [{ type: 'knight', x: 12, y: 7 }, { type: 'knight', x: 12, y: 8 }, { type: 'knight', x: 13, y: 7 }, { type: 'knight', x: 13, y: 8 }] },
        ],
      },
      {
        id: 'flank-3',
        when: { kind: 'turn', at: 24 },
        do: [
          { kind: 'say', text: '这次是南北夹击。' },
          { kind: 'spawn', owner: 'B', units: [{ type: 'knight', x: 2, y: 0 }, { type: 'knight', x: 3, y: 0 }, { type: 'knight', x: 2, y: 13 }, { type: 'knight', x: 3, y: 13 }] },
        ],
      },
    ],
  },

  /* ── 玩家关 2：斩首（进攻）────────────────────────────────── */
  {
    id: 'level:behead',
    version: LEVEL_VERSION,
    demo: true,
    name: '斩首',
    brief: '12×12。敌方主帅缩在城下的箭塔后面。第 18 次行动之前杀掉他，否则他撑住了。',
    map: {
      id: 'levelmap:behead',
      name: '斩首',
      w: 12,
      h: 12,
      rows: rowsOf(12, 12, [
        [4, 3, 'f'], [5, 3, 'f'], [4, 4, 'f'],
        [7, 8, 'h'], [8, 8, 'h'], [7, 9, 'h'],
      ]),
      citiesA: [{ x: 1, y: 8 }],
      citiesB: [{ x: 9, y: 1 }],
      source: 'builtin',
    },
    seats: { count: 2, ai: ['B'] },
    setup: { startEra: 1, firstSide: 'A' },
    /*
     * 守将是一条 `summonedOnly` 的兵种：不进产线、AI 不采购，全图只有部署上来的这一个。
     * 这样"斩杀某个单位"才有确定的判定对象——用普通兵种的话，对面会一直补同型的兵。
     */
    units: {
      warden: {
        id: 'warden',
        name: '守将',
        short: '将',
        era: 1,
        category: 'combat',
        // 不可建造：钱数只是占位，产线根本不列它
        cost: 60,
        move: 2,
        atk: 18,
        armor: 9,
        maxHp: 70,
        range: 1,
        vision: 3,
        summonedOnly: true,
      },
    },
    deploy: {
      A: [
        { type: 'militia', x: 2, y: 7 },
        { type: 'archer', x: 3, y: 8 },
        { type: 'militia', x: 2, y: 9 },
        { type: 'militia', x: 4, y: 6 },
        { type: 'archer', x: 3, y: 10 },
      ],
      B: [
        { type: 'warden', x: 9, y: 3 },
        // 箭塔：强杀守将要先吃它的火力，除非先花两三个兵把塔拆了
        { type: 'tower', x: 8, y: 3 },
        { type: 'militia', x: 8, y: 4 },
        { type: 'archer', x: 8, y: 2 },
        { type: 'militia', x: 10, y: 4 },
        { type: 'archer', x: 7, y: 3 },
        { type: 'militia', x: 9, y: 4 },
      ],
    },
    /*
     * 两条目标同时挂着，按顺序判：
     *   1. 杀掉守将 → 玩家赢（写在前面，同一手同时成立时玩家优先）；
     *   2. 敌方撑满 15 次行动 → 敌方赢。
     *
     * 这样就得到了"限时击杀"，**不需要给胜负判定加任何新东西**——
     * 用的是已有的 assassinate + survive。
     */
    /*
     * `group` 必须分开：不写 group 的几条会被引擎当成**同一组**，而组内是"且"。
     * 这两条一个是"玩家杀掉守将"、一个是"守方撑满 18 次行动"，永远不可能同时成立
     * ——不分组的话，两条都等于不存在，这一关只能靠把对面打光才结束
     * （2026-11-18 实测：把守将删掉之后交棒，胜者仍是"未决"）。
     */
    goals: [
      { kind: 'assassinate', winner: 'A', loser: 'B', unitType: 'warden', label: '守将', group: 1 },
      { kind: 'survive', seat: 'B', untilTurn: 18, group: 2 },
    ],
    events: [
      {
        /*
         * 让守将待在城里别乱跑。
         *
         * 电脑不会保护特定单位——不给它这条，它会自己把守将推上前线送掉，
         * 玩家三个回合就赢了，这关等于没有难度。
         */
        id: 'hold',
        when: { kind: 'turn', at: 1 },
        do: [{ kind: 'doctrine', seat: 'B', strategy: 'hold' }],
      },
    ],
  },

  /* ── 玩家关 3：黄雀（混战）────────────────────────────────── */
  {
    id: 'level:latecomer',
    version: LEVEL_VERSION,
    demo: true,
    name: '黄雀',
    brief: '16×16。先和对面打。第 8 次行动，第三家带着铁器时代的兵从东南角进场。',
    map: {
      id: 'levelmap:latecomer',
      name: '黄雀',
      w: 16,
      h: 16,
      // 和「三岔口」同一副地形（一条竖河、中间一个渡口），换的是规则不是图
      rows: rowsOf(16, 16, TRI_PAINT),
      citiesA: [{ x: 1, y: 6 }],
      citiesB: [{ x: 12, y: 1 }],
      source: 'builtin',
    },
    seats: {
      count: 3,
      cities: { C: [{ x: 12, y: 12 }] },
      ai: ['B', 'C'],
      /*
       * 绿方开局**不在场上**：没有城、没有兵、不占回合。
       * 前 8 次行动就是红蓝两家的事。
       */
      hidden: ['C'],
      /*
       * 它一进城就是**铁器时代**的城：能直接造长枪兵、长弓手，
       * 不用像玩家那样先攒钱升城。这是它"后发而强"的全部来源。
       */
      cityEra: { C: 2 },
    },
    setup: { startEra: 1, firstSide: 'A' },
    deploy: {
      A: [
        { type: 'militia', x: 2, y: 6 },
        { type: 'archer', x: 3, y: 7 },
        { type: 'militia', x: 2, y: 8 },
        { type: 'militia', x: 3, y: 5 },
      ],
      B: [
        { type: 'militia', x: 11, y: 2 },
        { type: 'archer', x: 10, y: 3 },
        { type: 'militia', x: 11, y: 4 },
        { type: 'archer', x: 10, y: 5 },
      ],
      /*
       * 绿方入场时的兵：五个铁器兵。对它来说这是"开局"，对打了 8 次行动的
       * 两家来说这是**压过来的一堵墙**——所以数量不再给多，强在兵种和那座城。
       */
      C: [
        { type: 'spearman', x: 10, y: 11 },
        { type: 'spearman', x: 11, y: 11 },
        { type: 'longbow', x: 10, y: 13 },
        { type: 'longbow', x: 11, y: 13 },
        { type: 'knight', x: 9, y: 12 },
      ],
    },
    events: [
      {
        id: 'arrive',
        when: { kind: 'turn', at: 8 },
        do: [
          { kind: 'say', text: '东南角立起一座城——旌旗是铁器时代的。第三家来了。' },
          { kind: 'deploy', seat: 'C' },
          /*
           * 直接扑向人数最多的那一家。
           *
           * 光靠"时代高"不足以让 AI 把它当威胁（它算的是当下的兵力和威胁，
           * 不是科技），所以用一句指令把压力做实，而不是指望数值。
           */
          { kind: 'doctrine', seat: 'C', strategy: 'rush' },
        ],
      },
    ],
  },

  /* ── 玩家关 4：护送（无城 + 护送目标）────────────────────── */
  {
    id: 'level:escort',
    version: LEVEL_VERSION,
    demo: true,
    name: '护送',
    brief: '18×8。你没有城，带着信使穿过走廊。东边城下一片箭塔，路上还有追兵。',
    map: {
      id: 'levelmap:escort',
      name: '护送',
      w: 18,
      h: 8,
      rows: rowsOf(18, 8, ESCORT_PAINT),
      citiesA: [],
      citiesB: [{ x: 15, y: 3 }],
      source: 'builtin',
    },
    seats: {
      count: 2,
      ai: ['B'],
      /*
       * 玩家**没有城**：没有产线、没有收入，开局这几个兵就是全部家底。
       *
       * 这正是这一关想展示的"孤军"玩法——护送一个目标穿越敌境，打不起也守不起，
       * 只能靠移动和走位。兵打光就输（cityless 的出局条件），所以护卫队不能乱送。
       */
      cityless: ['A'],
      /*
       * 敌方的城**压回青铜**：这一关的"玩家兵种领先"就落在这里。
       *
       * `setup.startEra` 是双方共用的开局时代——写成 2 的话 B 的城也是铁器城，
       * 一样能造长枪兵，领先就没了。所以单独把 B 的城按到时代 1：它只能造
       * 民兵/弓手/斥候，而玩家的护卫队是铁器兵（骑士/长弓/弩兵）。
       *
       * "城防高"不靠时代，靠**开局摆在城前的一片箭塔**（见下面的部署）：
       * 塔是静态建筑，只压路线、不滚雪球。之前试过把城时代抬到机械化来表示
       * "城硬"，结果城时代决定造兵时代，AI 直接刷坦克把护送队碾碎（实测踩过）。
       */
      cityEra: { B: 1 },
    },
    setup: { startEra: 3, firstSide: 'A' },
    /*
     * 开局兵力：一支**火器时代**的护卫队 + 一个信使。
     *
     * 玩家兵种领先（时代 2 铁器，对面青铜），但**没有城**——领先只体现在这
     * 几个兵身上，打完就没了。信使是护送目标，弱、跑不快，得有人护着。
     */
    deploy: {
      A: [
        // 信使单独在前，东边留出通道；护卫队散在两侧和后头，别把路堵死
        { type: 'messenger', x: 2, y: 3 },
        /*
         * 护卫队是**火器（第 3 代）**，敌城压在青铜：这是这一关的"科技优势"。
         *
         * 以前给的是铁器（骑士/长弓/弩兵），只领先一代——实机里 AI 开局就把城
         * 升上去，优势当场没了。两把火枪（射程 4、破甲）配戟兵顶线、骠骑兵收尾，
         * 对青铜的民兵/弓手是压着打；但只要 AI 把钱花在升级上，这个差距还是会被抹平
         * （见 `cityEra` 那段注释）。
         */
        { type: 'musketeer', x: 1, y: 2 },
        { type: 'musketeer', x: 1, y: 5 },
        { type: 'halberdier', x: 0, y: 4 },
        { type: 'hussar', x: 0, y: 2 },
      ],
      /*
       * 城防 = 五座箭塔围住城（射程 3，覆盖两条绕城通道）。
       *
       * 玩家要么先花回合清塔（塔 30 血、还会还手），要么拿护卫队顶火力硬冲。
       * 塔不会像"城造兵"那样滚雪球，压在路线上就是一道固定的墙——这正是
       * "城防高"该有的手感：你打不动它，只能想办法过去。
       */
      B: [
        { type: 'tower', x: 13, y: 2 }, // 北通道前哨
        { type: 'tower', x: 13, y: 5 }, // 南通道前哨
        { type: 'tower', x: 14, y: 3 }, // 城前正面
        { type: 'militia', x: 14, y: 4 },
        { type: 'archer', x: 14, y: 5 },
        { type: 'militia', x: 15, y: 2 },
      ],
    },
    /*
     * 关卡独有兵种：信使。
     *
     * 护送目标必须是一个**造不出来**的兵种（summonedOnly），否则 escort 的
     * unitType 指向一个普通兵种时，AI 也能造出来、场面就乱了。
     * 它没攻击力，但**跑得比谁都快**（move 4，轻骑快马）：塔阵从 x=10 就开始覆盖，
     * move 2 会在射程里多待两回合、直接被磨死。move 4 是"全速冲才活得下来"的那个数——
     * 实测：连挨两轮塔（14 + 21）刚好 35，36 血剩 1 点进终点。慢一步就死。
     */
    units: {
      messenger: {
        id: 'messenger',
        name: '信使',
        short: '信',
        era: 2,
        category: 'combat',
        cost: 1,
        move: 4,
        atk: 1,
        armor: 3,
        maxHp: 36,
        range: 1,
        vision: 2,
        summonedOnly: true,
      },
    },
    events: [
      {
        id: 'first-gate',
        when: { kind: 'turn', at: 1 },
        do: [
          { kind: 'say', text: '护送信使穿过走廊，到东边去。别让追兵追上。' },
          /*
           * 开局把**终点区域**点亮，亮 10 次行动（约 5 轮）。
           *
           * 区域必须和 `goals[].zone` **一模一样**（15..17 × 2..5）。以前这里写成
           * 14..17 × 1..6，比真正的终点大一圈——玩家看着"信使已经在亮着的区域里了"，
           * 其实还差一列（x=14 不算），于是"到了却没赢"。亮区就是判定区，
           * 别让它俩有任何差别。
           */
          { kind: 'reveal', zone: { x0: 15, y0: 2, x1: 17, y1: 5 }, turns: 10 },
        ],
      },
      /*
       * 经过中段伏击点（x=7 那片林子）时，追兵从北边冒出来。
       *
       * 用 `enter` + 指定 owner：只有当**你的兵**踩进那片区域才触发，
       * 追兵不会因为自己的兵路过就自己刷自己。
       */
      {
        id: 'ambush-1',
        when: { kind: 'enter', zone: { x0: 7, y0: 3, x1: 8, y1: 4 }, owner: 'A' },
        do: [
          { kind: 'say', text: '北边的林子后头窜出一队追兵！' },
          { kind: 'spawn', owner: 'B', units: [{ type: 'militia', x: 8, y: 2 }, { type: 'archer', x: 9, y: 2 }] },
          // 伏兵的位置亮一下就走（默认 1 次）：玩家看清"那儿有人"，下一手重新没入迷雾
          { kind: 'reveal', zone: { x0: 7, y0: 1, x1: 10, y1: 3 } },
        ],
      },
      /*
       * 再往前走，接近出口时又来一拨——这一拨从**身后**追，堵住退路。
       */
      {
        id: 'ambush-2',
        when: { kind: 'enter', zone: { x0: 11, y0: 3, x1: 12, y1: 5 }, owner: 'A' },
        do: [
          { kind: 'say', text: '身后又追上来一队——退路被断了。' },
          /*
           * 追兵用**青铜兵**（民兵），比玩家的铁器兵弱：玩家单挑打得过，
           * 但它们是**从身后堵退路**的，逼玩家往前、不能回头磨。
           */
          { kind: 'spawn', owner: 'B', units: [{ type: 'militia', x: 6, y: 4 }, { type: 'militia', x: 6, y: 5 }] },
          { kind: 'reveal', zone: { x0: 5, y0: 3, x1: 7, y1: 6 } },
        ],
      },
      /*
       * 信使一旦倒下，这一关就输了（escort 目标永远不成立）。
       * 兵死触发一句播报，让玩家立刻知道"护送目标没了"。
       */
      {
        id: 'messenger-down',
        when: { kind: 'unitDied', type: 'messenger' },
        do: [{ kind: 'say', text: '信使倒下了——护送失败了。' }],
      },
    ],
    /*
     * 胜利：信使走进东边终点区（x≥15）。
     *
     * escort 的 unitType 指向信使，所以只有它到达才算赢，护卫队到没用。
     * 失败不用另写：cityless 的"兵打光即输"自动兜住。
     */
    goals: [
      {
        kind: 'escort',
        seat: 'A',
        zone: { x0: 15, y0: 2, x1: 17, y1: 5 },
        unitType: 'messenger',
        label: '信使',
      },
    ],
  },

  /* ── 玩家关 5：邪龙（两人合作）────────────────────────────── */
  {
    id: 'level:evil-dragon',
    version: LEVEL_VERSION,
    demo: true,
    name: '邪龙',
    brief: '28×18，两人各守一座城。北面裂隙里会不断飞出龙——先攒兵，再谈反击。',
    map: {
      id: 'levelmap:evil-dragon',
      name: '邪龙',
      w: 28,
      h: 18,
      rows: rowsOf(28, 18, DRAGON_PAINT),
      citiesA: [{ x: 9, y: 14 }],
      citiesB: [{ x: 16, y: 14 }],
      source: 'builtin',
    },
    seats: {
      count: 3,
      /*
       * A、B 是两个真人（热座或联机），C 是电脑控制的邪龙军团。
       * `teams` 一写，A/B 就不能互打、可以穿过对方的兵，胜负也按队算——
       * 打光邪龙那一队就一起赢。
       */
      ai: ['C'],
      cityless: ['C'],
      teams: [['A', 'B'], ['C']],
    },
    /*
     * 开局时代定在 6（信息化）：玩家一上来就有打得动重甲、够得着空中的兵，
     * 收入也够连着造——这就是"发育准备"的起点。
     *
     * 不是白送：敌人是第五、六代的飞行单位（恶魔 78 血 42 攻、骷髅飞龙 92 血、
     * 邪龙王 190 血）。从青铜/铁器起手的话，第一批龙飞到时玩家还在攒弓箭手。
     */
    setup: { startEra: 6, firstSide: 'A' },
    /*
     * 固定三个包：
     *   · **fantasy**：邪龙王、恶魔、骷髅飞龙、龙骑兵全在奇想里，这是这一关的主角；
     *   · **air**：玩家的"眼睛"。开局送的两只侦察气球（9 格视野）负责看见北面
     *     裂隙里什么时候出来东西——没有它，开雾的图上玩家只能干等；
     *   · **pack-contemporary**：玩家开局第六代（信息化）要靠它，邪龙王自己也是
     *     兵种级 requiresPack（不写这个包，`s.unitTypes['evil-dragon-king']` 不存在，
     *     事件刷兵只会留一句系统日志）。
     */
    expansions: { require: ['fantasy', 'air', 'pack-contemporary'] },
    /*
     * 禁用兵种：**黑暗势力那一套玩家不该有**。
     *
     * 不禁的话，两个玩家各造一条邪龙王就能把对面碾了（190 血、range 4），
     * 而且从情境上说不通——那是对面军团的招牌。
     *
     * 禁的是**产线**：事件里的 `spawn` 不受影响，敌人照样按波次把这几样放出来。
     * 5 代以上的奇想英雄（至尊法师、天使、圣剑勇者）一起禁，理由同上：
     * 这一关的神话战力只该出现在邪龙那一边。
     */
    banUnits: [
      'evil-dragon-king',
      'demon',
      'bone-dragon',
      'dragoon-rider',
      'archmage',
      'angel',
      'sword-saint',
    ],
    /*
     * 三个旋钮 + 一个僵局压力：
     *   · riskAversion 0.3：愿意用伤亡换推进，但不至于站着送；
     *   · cohesion 0：不等队友，谁快谁先上；
     *   · appetite 3：推进分放大三倍；
     *   · pressure 2：**越拖越压**。观战里出现过"三方都不动"的稳定态——
     *     攻方压在圈外、守方缩在城里，每回合的最优解都是"别动"。
     *     光把前面三项拉满治不了这个（它们改的是"怕不怕死"，不是"拖下去值不值得动"），
     *     所以再加一条随回合加码的推进分：turn 25 时 ×2、turn 50 时 ×3、封顶 ×4；
     *     核心 AI 认为"没事可做"时还会督战推进一步（见 ai.ts 的 `pressureAdvance`）。
     */
    ai: { riskAversion: 0.3, cohesion: 0, appetite: 3, pressure: 1 },
    /*
     * 开局兵力：每城一辆坦克、两个步兵班、两个重机枪组、一个建筑队，
     * 外加两只侦察气球。
     *
     * **一个近战都不给**：敌人全是飞行单位，射程 1 的兵（戟兵、骠骑兵）
     * 按 canStrike 的"地面打空中要够得着"根本打不到，给了只会让玩家以为
     * "我有一队兵"然后看着它们站着不动。
     * 坦克（88 血 10 甲）顶在前面，步兵班/重机枪是输出，建筑队拉经济。
     */
    deploy: {
      A: [
        { type: 'tank', x: 10, y: 12 },
        { type: 'commando', x: 9, y: 13 },
        { type: 'commando', x: 9, y: 11 },
        { type: 'hmg', x: 11, y: 13 },
        { type: 'hmg', x: 10, y: 11 },
        { type: 'crew', x: 8, y: 14 },
        /*
         * 两只侦察气球：不能打、一碰就掉，但视野 9——全游戏最便宜的"看见"。
         *
         * 这一关开雾，敌人的空军从北面十几格外飞过来。没有气球的话，玩家只能
         * 盯着雾等第一波砸到脸上；有了它，至少能提前两三个回合知道"来了几条、
         * 从哪个方向绕"。气球迷失不影响胜负，掉了再造（空军包已经强制开）。
         */
        { type: 'af_balloon', x: 10, y: 10 },
        { type: 'af_balloon', x: 12, y: 13 },
      ],
      B: [
        { type: 'tank', x: 16, y: 12 },
        { type: 'commando', x: 17, y: 13 },
        { type: 'commando', x: 17, y: 11 },
        { type: 'hmg', x: 15, y: 13 },
        { type: 'hmg', x: 16, y: 11 },
        { type: 'crew', x: 18, y: 14 },
        { type: 'af_balloon', x: 16, y: 10 },
        { type: 'af_balloon', x: 14, y: 13 },
      ],
      /*
       * 邪龙开局就有一个先遣：一条龙骑兵在北面裂隙外。
       *
       * 它不是为了立刻打人——它离两座城 13 格，飞过来要三个回合。
       * 它是**这一席的存在证明**：cityless 席位的出局条件是"兵打光"，
       * 开局一个兵都没有的话，第一帧就判 C 出局、玩家什么都没干就赢了。
       */
      C: [{ type: 'dragoon-rider', x: 13, y: 1 }, { type: 'dragoon-rider', x: 14, y: 1 }],
    },
    events: [
      /*
       * 开场：告诉玩家"威胁从北面来"，并把裂隙点亮一段（12 次行动≈6 轮）。
       *
       * 开雾的局里，玩家看不见北面那一片，也就不知道敌人在哪、还有多远。
       * 点亮不是永久信息，看够就熄——后面的侦察仍然要自己做。
       */
      {
        id: 'omen',
        when: { kind: 'turn', at: 1 },
        do: [
          { kind: 'say', text: '北面的山裂开了一道缝。有东西要下来了——趁现在把兵攒起来。' },
          { kind: 'reveal', zone: { x0: 11, y0: 0, x1: 16, y1: 6 }, turns: 12 },
        ],
      },

      /*
       * 第一波：再补一条龙骑兵。
       *
       * 从第 5 次行动开始——玩家已经有两次自己的回合可以造兵/挪人。
       * 之后每 4 次行动一波，一波比一波重，直到邪龙王本体下场。
       * 节奏是"给你喘气的时间，但不给太多"。
       */
      {
        id: 'wave-1',
        when: { kind: 'turn', at: 7 },
        do: [
          { kind: 'say', text: '又一队龙骑兵从裂隙里钻出来，贴着山脊往南飞。' },
          {
            kind: 'spawn',
            owner: 'C',
            units: [
              { type: 'dragoon-rider', x: 14, y: 1 },
              { type: 'dragoon-rider', x: 14, y: 2 },
              { type: 'dragoon-rider', x: 12, y: 1 },
              { type: 'dragoon-rider', x: 12, y: 2 },
            ],
          },
          { kind: 'reveal', zone: { x0: 11, y0: 0, x1: 16, y1: 6 }, turns: 3 },
        ],
      },
      {
        id: 'wave-2',
        when: { kind: 'turn', at: 12 },
        do: [
          { kind: 'say', text: '一些恶魔跟着下来了。' },
          {
            kind: 'spawn',
            owner: 'C',
            units: [
              { type: 'demon', x: 12, y: 1 },
              { type: 'demon', x: 14, y: 1 },
              { type: 'dragoon-rider', x: 12, y: 2 },
              { type: 'dragoon-rider', x: 14, y: 2 },
            ],
          },
          // 让 AI 从这一波开始主动扑：前两波它会先打最近的兵，这一波之后盯着城
          { kind: 'doctrine', seat: 'C', strategy: 'rush' },
          { kind: 'reveal', zone: { x0: 11, y0: 0, x1: 16, y1: 7 }, turns: 3 },
        ],
      },

      /*
       * 第三波：骷髅飞龙。它带 `siege-master`，是专门拆城的那个——
       * 播报要点明，否则玩家看着城血掉得莫名其妙。
       */
      {
        id: 'wave-3',
        when: { kind: 'turn', at: 17 },
        do: [
          { kind: 'say', text: '骷髅飞龙从云里钻出来了——它专门拆城，别让它靠近。' },
          { kind: 'spawn', owner: 'C', units: [
            { type: 'bone-dragon', x: 13, y: 1 },
            { type: 'bone-dragon', x: 13, y: 2 },
            { type: 'demon', x: 12, y: 1 },
            { type: 'demon', x: 14, y: 1 },
            { type: 'dragoon-rider', x: 12, y: 2 },
            { type: 'dragoon-rider', x: 14, y: 2 },
          ] },
          { kind: 'reveal', zone: { x0: 10, y0: 0, x1: 17, y1: 8 }, turns: 3 },
        ],
      },

      /*
       * 完全体：邪龙王 + 一整队随从。
       *
       * 这一刻是这一关的"下半场"。之前所有波次都是在逼玩家别停下来发育；
       * 这一波之后就没得发育了，只能硬接。
       * 顺带把中央那片烧成焦土——纯气氛，但对玩家是个信号："它真的来了"。
       */
      {
        id: 'full',
        when: { kind: 'turn', at: 26 },
        do: [
          { kind: 'say', text: '天黑了。邪龙王亲自下来了——它身后还跟着一整队。' },
          {
            kind: 'spawn',
            owner: 'C',
            units: [
              { type: 'evil-dragon-king', x: 13, y: 1 },
              { type: 'bone-dragon', x: 11, y: 1 },
              { type: 'bone-dragon', x: 11, y: 2 },
              { type: 'demon', x: 14, y: 1 },
              { type: 'demon', x: 14, y: 2 },
              { type: 'dragoon-rider', x: 12, y: 1 },
              { type: 'dragoon-rider', x: 12, y: 2 },
            ],
          },
          { kind: 'terrain', zone: { x0: 10, y0: 7, x1: 17, y1: 12 }, to: 'dune' },
          { kind: 'doctrine', seat: 'C', strategy: 'rush' },
          { kind: 'reveal', zone: { x0: 8, y0: 0, x1: 19, y1: 10 }, turns: 4 },
        ],
      },

      /*
       * 邪龙王倒下：这一关的"心理终点"。
       *
       * 它一死，剩下那些飞龙虽然还在，但玩家已经知道赢定了。
       * 不刷兵、不改规则——只给一句话，别让胜利在沉默里发生。
       */
      {
        id: 'dragon-down',
        when: { kind: 'unitDied', type: 'evil-dragon-king' },
        do: [{ kind: 'say', text: '邪龙王栽下去了。剩下的不过是一群没了主人的野兽——清干净。' }],
      },
    ],
  },

  /* ── 玩家关 6：黑暗动乱（剧情 / 限时）────────────────────────── */
  {
    id: 'level:dark-turmoil',
    version: LEVEL_VERSION,
    // 2026-11-18：从「编辑器」栏挪到「支线」——它是剧情关，不是编辑器示例
    side: true,
    chapter: '黑暗动乱',
    name: '黑暗动乱',
    brief:
      '16×16。尸骸仙帝在沉眠地苟延残喘，寿元将尽。在它把天地吃干之前杀掉它——或者，等它自己老死。' +
      '（数值是占位版，先看循环能不能跑。）',
    map: {
      id: 'levelmap:dark-turmoil',
      name: '黑暗动乱',
      w: 16,
      h: 16,
      rows: rowsOf(16, 16, [
        [5, 5, 'f'], [6, 5, 'f'], [5, 6, 'f'], [6, 6, 'f'],
        [10, 9, 'f'], [11, 9, 'f'], [10, 10, 'f'],
        [7, 2, 'h'], [8, 2, 'h'], [7, 3, 'h'],
        [3, 12, 'h'], [4, 12, 'h'],
      ]),
      citiesA: [{ x: 1, y: 7 }],
      // B 席没有城（cityless），这两组都不会用到
      citiesB: [],
      source: 'builtin',
    },
    /*
     * B 是**没有城的席位**：仙帝的军团没有产线，全靠开局摆上去的那几个。
     * 它也因此不吃"丢城"那套出局判定——兵打光就完。
     */
    seats: { count: 2, ai: ['B'], cityless: ['B'] },
    setup: { startEra: 2, firstSide: 'A' },
    // 这一关讲的是修真包的事，两个包都必须开
    expansions: { require: ['cultivation', 'dark-turmoil'] },
    deploy: {
      A: [
        { type: 'qi-cultivator', x: 2, y: 6 },
        { type: 'qi-cultivator', x: 2, y: 8 },
        { type: 'sword-cultivator', x: 3, y: 7 },
        { type: 'body-cultivator', x: 3, y: 9 },
        { type: 'cultivation-servant', x: 1, y: 10 },
      ],
      B: [
        { type: 'corpse-emperor', x: 12, y: 5 },
        { type: 'slumber-site', x: 12, y: 7 },
        // 两具"应急食品"：仙帝饿起来会先吃它们，玩家能亲眼看到这一幕
        { type: 'qi-cultivator', x: 11, y: 6 },
        { type: 'qi-cultivator', x: 13, y: 6 },
      ],
    },
    /*
     * 两条判据顺序很关键：
     *   1. 仙帝没了（被打死，或者老死）→ 玩家赢。**老死也算赢**，这是这一关的核心张力：
     *      你可以不打，但你得熬得住它出山吃人。
     *   2. 它撑到第 60 次行动 → 它赢（不能无限拖）。
     */
    goals: [
      { kind: 'assassinate', winner: 'A', loser: 'B', unitType: 'corpse-emperor', label: '尸骸仙帝', group: 1 },
      { kind: 'survive', seat: 'B', untilTurn: 60, group: 2 },
    ],
    events: [
      {
        id: 'wake',
        when: { kind: 'turn', at: 1 },
        do: [
          { kind: 'say', text: '沉眠地的白骨又动了一下。它在数这个天地间还剩多少活物。' },
        ],
      },
      {
        id: 'devour-warning',
        when: { kind: 'turn', at: 6 },
        do: [{ kind: 'say', text: '仙帝的呼吸越来越重——它快饿死了，而它带来的那两个"侍从"正站在它身边。' }],
      },
      {
        id: 'emperor-down',
        when: { kind: 'unitDied', type: 'corpse-emperor' },
        do: [{ kind: 'say', text: '尸骸散落一地。天地间忽然安静下来，只剩下风声。' }],
      },
    ],
  },

  /* ── 支线 1~3：三张对称关（影 / 血 / 混编）─────────────────────
   *
   * 为什么要做成**对称**的三张：这一套敌人（影系、血系）都是"越打越多"的设计，
   * 强度到底合不合适，只跑空场看不出来。三张关的地图、玩家兵力、敌人**群数**
   * 完全一样，只有两群敌人的成分不同：
   *
   *   影潮 = 影 + 影      血潮 = 血 + 血      浊潮 = 影 + 血
   *
   * 同一张图、同一批玩家兵，打三遍就能对照出"哪一支更难缠"，
   * 而且不用改任何别的东西。等数值定下来，这三张关可以只留一张。
   */
  tideLevel({
    id: 'level:shadow-tide',
    name: '影潮',
    brief:
      '18×18。两团影主在远处的黑暗里醒来，它们会自己长大：影主定期分裂出暗影，' +
      '暗影杀掉的每一个兵都会变成蚀影。**把两个影主都杀掉**，影潮才会退。',
    groups: ['shadow', 'shadow'],
    leader: '影主',
    unit: 'shadow-lord',
    opening: '远处的黑先动了。那不是夜——那是影潮。',
    growing: '它们比开战时更多了。你打死的每一个，都会站起来。',
    down: '一团影主散开了。剩下的那片黑，收得更紧了。',
  }),
  tideLevel({
    id: 'level:blood-tide',
    name: '血潮',
    brief:
      '18×18。两团血肉结晶在远处鼓胀：血核每回合自愈，满血就剥出新的血肉；' +
      '每一具被它们打死的尸体都会重新站起来。**把两个血核都杀掉**，血潮才会干。',
    groups: ['blood', 'blood'],
    leader: '血核',
    unit: 'blood-core',
    opening: '风里有股铁锈味。地上的血在往一处聚。',
    growing: '它们比开战时更多了。你流出来的每一滴，都成了它们。',
    down: '一颗血核塌了。血还在流，但慢了。',
  }),
  tideLevel({
    id: 'level:mixed-tide',
    name: '浊潮',
    brief:
      '18×18。一边是影，一边是血——两种"会自己长大"的东西撞在同一片地上。' +
      '**把影主和血核都杀掉**，这一夜才算过去。',
    groups: ['shadow', 'blood'],
    leader: '影主 / 血核',
    unit: undefined,
    opening: '一边在暗，一边在红。它们不是一伙的，但它们都在往你这边来。',
    growing: '影在长，血也在长。你打死的每一个，都会换个样子站起来。',
    down: '一头栽下去了。另一边的呼吸，变得更响。',
  }),

  /* ── 大势 1~5：24×24、玩家双城、三队敌人 ────────────────────────
   *
   * 三队分别占上/中/下三条路。五张关的**玩家兵力、地图、群数完全相同**，
   * 只有三队的成分不同，所以"1 系 → 2 系 → 3 系混编"是能一条线比下来的：
   *
   *   三影 / 三血 / 三骨   ← 单系基线
   *   影血               ← 两系
   *   影血骨             ← 三系全上
   */
  tideBigLevel({
    id: 'level:tide-all-shadow',
    name: '三影',
    brief:
      '24×24，你有两座城，对面三条路各压来一队影。纯影系的基线：看它把三条路铺满要多久。',
    groups: ['shadow', 'shadow', 'shadow'],
    leader: '影主',
    opening: '三条路上，黑一起涌过来了。',
    growing: '影在复制自己。你杀掉的，正站在你面前。',
    down: '一个影主散了。另外两片黑没有回头。',
  }),
  tideBigLevel({
    id: 'level:tide-all-blood',
    name: '三血',
    brief:
      '24×24，双城对三条路上的三队血肉。纯血系的基线：它们不会追你，但你也杀不干净。',
    groups: ['blood', 'blood', 'blood'],
    leader: '血核',
    opening: '三条路上的土都湿了，腥味从三个方向来。',
    growing: '血越铺越厚。你打出去的每一刀都在喂它。',
    down: '一颗血核塌了。地上的血还在往别处流。',
  }),
  tideBigLevel({
    id: 'level:tide-all-bone',
    name: '三骨',
    brief:
      '24×24，双城对三条路上的三队枯骨。骨系不吃人，它**拼人**：骨头会吞掉血肉和暗影，长成更麻烦的东西。',
    groups: ['bone', 'bone', 'bone'],
    leader: '不详',
    opening: '三条路上响起了骨头摩擦的声音。',
    growing: '它们开始互相拼了。你打碎的每一块，都会去找下一块。',
    down: '一具"不详"散了。地上散落的骨、血、影，正各自爬起来。',
  }),
  tideBigLevel({
    id: 'level:tide-shadow-blood',
    name: '影血',
    brief:
      '24×24，双城对三队敌人：两路影、一路血。两系混编——影会再生，血会吸血，看它们怎么互相掩护。',
    groups: ['shadow', 'shadow', 'blood'],
    leader: '影主 / 血核',
    opening: '一边是黑，一边是红，中间那道最安静。',
    growing: '影在长，血也在长。它们不打起来，只一起朝你来。',
    down: '一队倒了。另外两队的呼吸没变。',
  }),
  tideBigLevel({
    id: 'level:tide-three',
    name: '影血骨',
    brief:
      '24×24，双城对**三系全上**。骨的零件会变成血、血会被骨吞掉长成骨——这是这套设计最极端的形状。',
    groups: ['shadow', 'blood', 'bone'],
    leader: '影主 / 血核 / 不详',
    opening: '上、中、下三条路，三种东西同时醒了。',
    growing: '它们开始交换零件了。你已经分不清哪一摊是哪一系。',
    down: '一路清空了。另外两路，正把它剩下的东西捡走。',
  }),

  /*
   * ── 满潮：32×32、两座城、三家（两个真人同盟 vs 全系列诡异）──────────
   *
   * 这是给"两个人一起打"用的：A/B 是同盟的两座城（各在北岸 / 南岸），
   * C 是同一条河北岸……不，是**南岸**的荒野，铺满了三系 + 三个零散的东西。
   * 河把两边隔开，只有两处渡口，所以"谁守哪一段、什么时候过河"是两个人要商量的事。
   */
  {
    id: 'level:full-tide',
    version: LEVEL_VERSION,
    side: true,
    chapter: '黑暗动乱 · 大势',
    name: '满潮',
    brief:
      '32×32，两座城（A / B 同盟）对**全系列诡异**：影、血、骨三支 + 黑茧、黑蝗、诡异。' +
      '一条河隔开两岸，只有两处渡口。把影主、血核、不详三个头都砍掉就算赢，' +
      '但在这之前它们会一直往外长。（数值是占位版。）',
    map: {
      id: 'levelmap:full-tide',
      name: '满潮',
      w: 32,
      h: 32,
      rows: rowsOf(32, 32, fullTidePaint()),
      citiesA: [{ x: 2, y: 6 }],
      citiesB: [{ x: 2, y: 24 }],
      source: 'builtin',
    },
    seats: {
      count: 3,
      ai: ['C'],
      cityless: ['C'],
      // A 和 B 是同盟：不能互打、可以穿过对方的兵，胜负按队算
      teams: [['A', 'B'], ['C']],
    },
    setup: { startEra: 5, firstSide: 'A' },
    expansions: { require: ['cultivation', 'dark-turmoil'] },
    deploy: {
      A: [
        { type: 'tank', x: 5, y: 5 },
        { type: 'tank', x: 5, y: 8 },
        { type: 'commando', x: 4, y: 6 },
        { type: 'commando', x: 4, y: 9 },
        { type: 'hmg', x: 3, y: 8 },
        { type: 'crew', x: 3, y: 4 },
      ],
      B: [
        { type: 'tank', x: 5, y: 23 },
        { type: 'tank', x: 5, y: 26 },
        { type: 'commando', x: 4, y: 24 },
        { type: 'commando', x: 4, y: 27 },
        { type: 'hmg', x: 3, y: 25 },
        { type: 'crew', x: 3, y: 28 },
      ],
      C: [
        // 影
        { type: 'shadow-lord', x: 28, y: 6 },
        { type: 'shade', x: 27, y: 7 },
        { type: 'shade', x: 29, y: 7 },
        { type: 'shadow-beast', x: 27, y: 6 },
        // 血
        { type: 'blood-core', x: 28, y: 16 },
        { type: 'blood-pool', x: 27, y: 17 },
        { type: 'blood-pool', x: 29, y: 17 },
        { type: 'flesh', x: 27, y: 16 },
        // 骨
        { type: 'bone-unnamed', x: 28, y: 26 },
        { type: 'bone-corpse', x: 27, y: 25 },
        { type: 'bone-skeleton', x: 29, y: 25 },
        // 不成系的三个
        { type: 'black-cocoon', x: 30, y: 11 },
        { type: 'black-locust', x: 29, y: 12 },
        { type: 'black-locust', x: 29, y: 13 },
        { type: 'unnamable', x: 26, y: 21 },
        // 仆从：会占城的东西。带两个是为了让「断传承」在实战里看得见
        { type: 'bronze-guard', x: 20, y: 10 },
        { type: 'bronze-guard', x: 20, y: 22 },
        { type: 'shadow-guard', x: 18, y: 6 },
        { type: 'horn-guard', x: 19, y: 16 },
        // 仆系：会造兵、会拉人、会（带毒地）治疗
        { type: 'puppet-master', x: 22, y: 13 },
        { type: 'soul-hooker', x: 19, y: 25 },
        { type: 'blood-medic', x: 22, y: 8 },
        // 裔系：仙帝的直系——看到弱城会撤
        { type: 'offspring', x: 24, y: 20 },
        { type: 'descendant', x: 25, y: 9 },
        { type: 'kindred', x: 23, y: 26 },
      ],
    },
    /*
     * 三个头都死才算赢——写在同一组里（组内是"且"）。
     * C 没有城，兵打光本来也会出局，所以"清剿干净"是另一条路。
     */
    goals: [
      { kind: 'assassinate', winner: 'A', loser: 'C', unitType: 'shadow-lord', label: '影主', group: 1 },
      { kind: 'assassinate', winner: 'A', loser: 'C', unitType: 'blood-core', label: '血核', group: 1 },
      { kind: 'assassinate', winner: 'A', loser: 'C', unitType: 'bone-unnamed', label: '不详', group: 1 },
    ],
    events: [
      {
        id: 'opens',
        when: { kind: 'turn', at: 1 },
        do: [{ kind: 'say', text: '河对岸开始动了。不是一支，是整片。' }],
      },
      {
        id: 'grows',
        when: { kind: 'turn', at: 14 },
        do: [{ kind: 'say', text: '它们已经过了河。你们得决定谁守哪一段。' }],
      },
      {
        id: 'one-down',
        when: { kind: 'unitDied', type: 'bone-unnamed' },
        do: [{ kind: 'say', text: '那具拼起来的东西散了。地上的零件还在动。' }],
      },
    ],
  },

  /*
   * ── 骨海：64×64、两人合作、八座城 ────────────────────────────────
   *
   * 作者定的骨架：
   *   · A / B 两家**同盟**，各四座城，都在西侧；起步**青铜时代**（1 代）；
   *   · 仙帝在最东边，只有他和沉眠地；成帝碑在海中央的小岛上；
   *   · 骨灰罐藏在东南角（"藏起来"——因为它才是仙帝能反复回来的原因）；
   *   · 中间是海，只有三条堤坝过得去。
   *
   * 强制打开的四个扩展不是给玩家当拐杖的：前期靠它们活下来（海军过海、空军够到岛），
   * 后期真正解决问题要靠修真。所以 `require` 里五个一起锁死。
   */
  {
    id: 'level:bone-sea',
    version: LEVEL_VERSION,
    side: true,
    chapter: '黑暗动乱 · 终局',
    name: '帝骸渡',
    brief:
      '64×64，两人合作，各四座城。中间是海，只有三条堤坝；对岸只有尸骸仙帝和他的沉眠地，' +
      '成帝碑立在海心的小岛上，而**骨灰罐藏在东南角**。' +
      '目标：杀死尸骸仙帝。但罐子还在的话，他会一次次站起来，一次比一次薄。',
    map: {
      id: 'levelmap:bone-sea',
      name: '帝骸渡',
      w: 64,
      h: 64,
      // 地形与城位由 `boneSeaMap()` 一次生成：两边必须同源，否则改地形忘改城就会错位
      rows: BONE_SEA_MAP.rows,
      citiesA: BONE_SEA_MAP.citiesA,
      citiesB: BONE_SEA_MAP.citiesB,
      source: 'builtin',
    },
    seats: {
      count: 3,
      ai: ['C'],
      cityless: ['C'],
      teams: [['A', 'B'], ['C']],
    },
    setup: { startEra: 1, firstSide: 'A' },
    /*
     * 2026-12-01（作者）：
     *   · **必须开浓雾蔽野**——这一关的核心是"你不知道那边有什么"，
     *     配合黑暗动乱的"暗影抹记忆"，才叫未知的恐怖；
     *   · **禁止血战**——血战会给双方加金币、提前解锁高阶兵，
     *     把前期那段"摸黑发展"直接跳过去了，和关卡节奏冲突。
     */
    expansions: {
      require: ['dark-turmoil', 'cultivation', 'era-arms', 'naval', 'air', 'blackout'],
      forbid: ['bloodbath'],
    },
    deploy: {
      // 开局兵从城位派生（每城一民兵一工兵），不手写坐标
      A: boneSeaDeploy(BONE_SEA_MAP.citiesA),
      B: boneSeaDeploy(BONE_SEA_MAP.citiesB),
      C: [
        // 最东边：只有他和沉眠地
        { type: 'slumber-site', x: 58, y: 31 },
        { type: 'corpse-emperor', x: 55, y: 31 },
        // 海心小岛上的碑（陆军上不去，只有飞得到）
        { type: 'imperial-stele', x: 36, y: 28 },
        /*
         * 罐子在沉眠地正右方（2026-12-01 从东南角 (61,61) 挪过来）。
         *
         * 为什么挪：玩家反馈"生成的怪物对下方玩家不友好"。实测距离 ——
         *   原位置 (61,61)：A 玩家最近 87 格，**B 玩家最近 53 格**（差 34 格）
         *   新位置 (62,31)：A 58 格，B 65 格（差 7 格）
         * 原来罐子每回合召唤的怪物直接砸进下方玩家脸上，上方隔着一整片海。
         *
         * 顺带也更合剧情：罐子是他的来历，放在他歇脚的地方，
         * 比扔在地图角落更说得通。
         */
        { type: 'funerary-urn', x: 62, y: 31 },
      ],
    },
    goals: [
      { kind: 'assassinate', winner: 'A', loser: 'C', unitType: 'corpse-emperor', label: '尸骸仙帝', group: 1 },
    ],
    events: [
      {
        /*
         * ── 开局那半张地图（2026-12-01，作者）────────────────────────
         *
         * 浓雾蔽野是这一关的硬要求，可一开局全黑的话玩家连自己的城在哪都要摸，
         * 前几回合全花在"试探地图"上，没有发展窗口。
         *
         * 所以**前 5 回合把河左边那半张图点亮**——x 0~28，全高。
         *
         * 为什么是"河的左边"而不是"上下各一半"（2026-12-01 作者改正）：
         *   · 两家的城全在左岸（A 的 x 是 1/2/10/12，B 的 x 是 2/3/10/13）；
         *   · 河在 x 29~44，右岸只有帝骸渡和海心碑；
         *   · 按上下分的话，两边各自那半加起来就是**整张图**，等于开局没雾。
         *
         * 按左右分才留得住"那边是什么"——河对岸永远是黑的，
         * 直到你自己过去看。
         *
         * `turns: 15` = 持续 15 次行动。**这一关是三家（A/B/C），
         * 所以 5 回合 = 15 次行动**，不是 10 次——实测写 10 会在第 11 次
         * 就熄灯，只亮了不到 4 回合。
         *
         * 5 回合之后熄灭——**从亮着到全黑**这个转折就是"黑暗正在笼罩"。
         * 比一开局就黑更有压迫感：你刚刚看清了自己的家，然后灯灭了。
         */
        id: 'first-light',
        when: { kind: 'turn', at: 1 },
        do: [
          { kind: 'reveal', zone: { x0: 0, y0: 0, x1: 28, y1: 63 }, turns: 15 },
          { kind: 'say', text: '还有一点光。趁它还在，把家看好——河那边，从来就看不清楚。' },
        ],
      },
      {
        id: 'opens',
        when: { kind: 'turn', at: 1 },
        do: [{ kind: 'say', text: '海那边很安静。安静得不像有活物。' }],
      },
      {
        /*
         * 这件事必须在开局就说：他倒下了还会从东南角的罐子里爬回来，
         * 一次比一次薄。不说的话玩家会以为"打一次就完了"，然后被第二次吓一跳。
         */
        id: 'urn-hint',
        when: { kind: 'turn', at: 2 },
        do: [
          {
            kind: 'say',
            text: '他倒下不是结束——东南角有一只罐子，里面还留着一份他自己。想让他真的死，先砸了那只罐子。',
          },
        ],
      },
      {
        /*
         * 灯灭的那一刻（2026-12-01，作者要的氛围）。
         *
         * `first-light` 亮了 15 次行动（三家 × 5 回合），第 16 次起不再点亮。
         * 这条放在第 16 次行动，正好接上"刚刚还看得见，现在看不见了"。
         *
         * 用 `>=` 而不是 `=`：万一某次结算没跑到（动作被拒之类），
         * `=` 会让这一刻永久错过且不报错。
         */
        id: 'dark-closing',
        when: { kind: 'turn', at: 16 },
        do: [{ kind: 'say', text: '黑暗正在笼罩。刚才还看得清的地方，现在只剩下记忆——而记忆也不总是靠得住。' }],
      },
      {
        id: 'cross',
        when: { kind: 'turn', at: 10 },
        do: [{ kind: 'say', text: '三条堤坝都在退潮时露出来——它们也知道。' }],
      },
      {
        id: 'down',
        when: { kind: 'unitDied', type: 'corpse-emperor' },
        do: [{ kind: 'say', text: '他倒下了。但海那边，罐子还开着。' }],
      },
    ],
  },

  {
    id: 'level:probe-flat',
    version: LEVEL_VERSION,
    dev: true,
    name: '平地探针',
    brief: '12×12 全平地，两座城。不是给人玩的关卡，用来验证链路。',
    map: {
      id: 'levelmap:probe-flat',
      name: '平地探针',
      w: 12,
      h: 12,
      // 用生成而不是手抄：历史上手抄 32 行地形抄错过一个字符，
      // 肉眼完全看不出来，最后是靠 md5 对不上才发现的。
      rows: Array.from({ length: 12 }, () => '.'.repeat(12)),
      citiesA: [{ x: 1, y: 10 }],
      citiesB: [{ x: 8, y: 1 }],
      source: 'builtin',
    },
    seats: { count: 2, ai: [] },
    setup: { startEra: 1, firstSide: 'A' },
  },
  {
    id: 'level:tri-corner',
    version: LEVEL_VERSION,
    dev: true,
    name: '三岔口',
    brief: '16×16，三家分立：红蓝两家由真人操作，绿方是电脑，见谁都打。',
    map: {
      id: 'levelmap:tri-corner',
      name: '三岔口',
      w: 16,
      h: 16,
      rows: rowsOf(16, 16, TRI_PAINT),
      // 红方左中、蓝方右上、绿方右下
      citiesA: [{ x: 1, y: 6 }],
      citiesB: [{ x: 12, y: 1 }],
      source: 'builtin',
    },
    seats: {
      count: 3,
      // 第三家的城不在地图格式里（FixedMap 只有 A/B 两组），由关卡自己带
      cities: { C: [{ x: 12, y: 12 }] },
      // 绿方交给电脑。红蓝留给玩家——这就是"两个玩家对打 + 电脑骚扰"。
      ai: ['C'],
    },
    // 三家分立全靠地形，跟科技没关系；锁青铜，免得玩家带坦克进来
    setup: { startEra: 1 },
  },
  {
    id: 'level:rear-guard',
    version: LEVEL_VERSION,
    dev: true,
    name: '断后',
    brief: '14×14，一座桥。你只有 1 个兵，对面 5 个，守住 24 次行动等援军。',
    map: {
      id: 'levelmap:rear-guard',
      name: '断后',
      w: 14,
      h: 14,
      rows: rowsOf(14, 14, REAR_PAINT),
      citiesA: [{ x: 2, y: 7 }],
      citiesB: [{ x: 11, y: 7 }],
      source: 'builtin',
    },
    seats: { count: 2, ai: ['B'] },
    /*
     * 锁青铜 + 守方先手。
     *
     * 时代一放开，玩家就能把开局金币从 120 抬到上千金——这张图的全部设计
     * （一个兵能扛多久）立刻失效。先手也锁：让攻方先动等于白送一回合。
     */
    setup: { startEra: 1, firstSide: 'A' },
    /*
     * 开局兵力由关卡写死：守方一个民兵卡在桥面，攻方五个兵在河东岸。
     *
     * 写了部署就**不再自动撒开局部队、也不送经济单位**——否则"你只有 1 个兵"
     * 这句话当场变成三个兵，作者要的数字对不上。
     */
    deploy: {
      A: [{ type: 'militia', x: 6, y: 7 }],
      B: [
        { type: 'militia', x: 10, y: 5 },
        { type: 'archer', x: 10, y: 6 },
        { type: 'archer', x: 9, y: 7 },
        { type: 'militia', x: 9, y: 8 },
        { type: 'militia', x: 10, y: 9 },
      ],
    },
    /*
     * 扩展规则的两个真实理由，不是凑数：
     *   · **必须开「哀兵必胜」**：这张图的主题就是"城丢了反而更能打"，不开这一包，
     *     守方没有任何翻盘手段，五个兵碾过来就完了；
     *   · **禁用「先后手补偿」**：这张图是不对称布阵（1 打 5），后手再补一笔金币，
     *     等于把作者好不容易调出来的强弱差悄悄抹掉一截。
     */
    expansions: {
      require: ['last-stand'],
      forbid: ['turn-order-comp'],
    },
    /*
     * 三个事件，把 P3 的三种条件、三种动作都跑一遍：
     *   · 第 3 次行动时，攻方来了一队援兵（turn + spawn + say）；
     *   · 攻方有人踩上西岸，提醒玩家"过桥了"（enter + say）；
     *   · 守桥那个兵倒下，攻方转成猛攻（unitDied + say + doctrine）。
     *
     * 回合数用的是**行动序号**（`turn`），不是"第几轮"。两家局里一轮 = 两次行动，
     * 所以写 3 显得很早——这是故意的：这一关本来就只有几个回合的缓冲。
     */
    events: [
      {
        id: 'reinforce',
        when: { kind: 'turn', at: 3 },        do: [
          { kind: 'say', text: '对岸的旌旗又多了两面——他们加了人。' },
          {
            kind: 'spawn',
            owner: 'B',
            units: [
              { type: 'militia', x: 11, y: 5 },
              { type: 'archer', x: 11, y: 9 },
            ],
          },
        ],
      },
      {
        id: 'crossed',
        /*
         * 走"推到桥头"而不是"踩上桥面"。
         *
         * 一开始写的是"攻方踏上桥面"（甚至更早写的是"过到西岸"），结果实战里几乎不成立：
         * 守方会不断补兵堵桥头，攻方的兵可能几十个回合都踩不到那一格。**一个永远不触发
         * 的事件比没有还糟**——作者会以为是自己写错了。改成东岸紧贴桥那一格（7,7）：
         * 攻方推进的第一步就会经过它。
         */
        when: { kind: 'enter', zone: { x0: 7, y0: 7, x1: 7, y1: 7 }, owner: 'B' },
        do: [{ kind: 'say', text: '他们推到桥头了，桥随时会丢。' }],
      },
      {
        id: 'bridge-lost',
        when: { kind: 'unitDied', owner: 'A' },
        do: [
          { kind: 'say', text: '桥头那个兵倒下了。' },
          { kind: 'doctrine', seat: 'B', strategy: 'rush' },
        ],
      },
    ],
    /*
     * 守到第 24 次行动算赢。
     *
     * 没有这条，这一关会**永远打不完**：一个兵卡在唯一的桥面上，攻方再多也过不来，
     * 而"打光对方"这个默认条件永远不成立。（2026-11-15 修好"地图桥不该自己塌"
     * 之后才暴露出来——在那之前守桥兵第一手就淹死了，所以看着"能打完"。）
     */
    goals: [{ kind: 'survive', seat: 'A', untilTurn: 24 }],
  },
  {
    id: 'level:hold-out',
    version: LEVEL_VERSION,
    dev: true,
    name: '死守',
    brief: '12×12，守住 20 次行动。城破了就输——这是第一张能赢也能输的关卡。',
    map: {
      id: 'levelmap:hold-out',
      name: '死守',
      w: 12,
      h: 12,
      rows: rowsOf(12, 12, HOLD_PAINT),
      citiesA: [{ x: 1, y: 8 }],
      citiesB: [{ x: 8, y: 1 }],
      source: 'builtin',
    },
    seats: { count: 2, ai: ['B'] },
    /*
     * 锁青铜 + 守方先手。
     *
     * 时代一放开，玩家就能把开局金币从 120 抬到上千金——这张图的全部设计
     * （3 个兵能扛多久）立刻失效。先手也锁：让攻方先动等于白送一回合。
     */
    setup: { startEra: 1, firstSide: 'A' },
    /*
     * 3 打 6。守方靠城、林子和高地撑着，攻方人多但要走过来。
     * 这个比例是估的，没实测——P7 打磨内容时要按实机胜率再调。
     */
    deploy: {
      A: [
        { type: 'militia', x: 2, y: 7 },
        { type: 'archer', x: 3, y: 8 },
        { type: 'militia', x: 3, y: 9 },
      ],
      B: [
        { type: 'militia', x: 8, y: 4 },
        { type: 'archer', x: 9, y: 4 },
        { type: 'militia', x: 10, y: 3 },
        { type: 'archer', x: 7, y: 5 },
        { type: 'militia', x: 8, y: 6 },
        { type: 'militia', x: 9, y: 6 },
      ],
    },
    /** 撑到第 20 次行动就算赢；城破了照普通规则判输 */
    goals: [{ kind: 'survive', seat: 'A', untilTurn: 20 }],
    events: [
      {
        id: 'relief',
        when: { kind: 'turn', at: 10 },
        do: [
          { kind: 'say', text: '后面来人了——援军到了，堵上去。' },
          {
            kind: 'spawn',
            owner: 'A',
            units: [
              { type: 'militia', x: 3, y: 10 },
              { type: 'militia', x: 4, y: 10 },
            ],
          },
        ],
      },
    ],
  },
  {
    id: 'level:cut-bridge',
    version: LEVEL_VERSION,
    dev: true,
    name: '断桥',
    brief: '14×14，一座桥。第 4 次行动桥被炸掉，第 8 次行动水退了——守住 10 次行动。',
    map: {
      id: 'levelmap:cut-bridge',
      name: '断桥',
      w: 14,
      h: 14,
      rows: rowsOf(14, 14, CUT_PAINT),
      citiesA: [{ x: 2, y: 6 }],
      citiesB: [{ x: 10, y: 6 }],
      source: 'builtin',
    },
    seats: { count: 2, ai: ['B'] },
    setup: { startEra: 1, firstSide: 'A' },
    deploy: {
      A: [
        { type: 'militia', x: 5, y: 6 },
        { type: 'archer', x: 5, y: 7 },
        { type: 'militia', x: 4, y: 8 },
      ],
      B: [
        { type: 'militia', x: 8, y: 5 },
        { type: 'archer', x: 8, y: 6 },
        { type: 'militia', x: 8, y: 7 },
        { type: 'militia', x: 8, y: 8 },
        { type: 'archer', x: 9, y: 9 },
      ],
    },
    goals: [{ kind: 'survive', seat: 'A', untilTurn: 10 }],
    /*
     * 两次改地形，一次比一次"不合理"，但都是设计：
     *   · 第 4 次行动：桥没了。攻方五个人全堵在东岸，只能隔河干瞪眼；
     *   · 第 8 次行动：水退了，河变成浅流，陆军能涉水过来——最后一搏。
     * 第二件事专门用了 `only: ['water']`：桥墩那一格现在是深水，
     * 不该跟着一起变浅，正好把"只改指定地形"这条也走一遍。
     */
    events: [
      {
        id: 'blow-bridge',
        when: { kind: 'turn', at: 4 },
        do: [
          { kind: 'say', text: '轰的一声——桥没了。' },
          { kind: 'terrain', zone: { x0: 7, y0: 7, x1: 8, y1: 7 }, to: 'deep' },
        ],
      },
      {
        id: 'ebb',
        when: { kind: 'turn', at: 8 },
        do: [
          { kind: 'say', text: '水位落下去了一截，河床露了出来——他们能淌过来了。' },
          { kind: 'terrain', zone: { x0: 7, y0: 0, x1: 7, y1: 13 }, to: 'shallow', only: ['water'] },
        ],
      },
    ],
  },
  /*
   * ── 主线前两关（2026-12-05 从新手教程搬过来）──────────────────
   *
   * 它们**既不标 demo 也不标 dev**，于是自动进 `storyLevels()`
   * （见那个函数的注释：`LEVELS` 里没标 demo 的内建关算主线）。
   *
   * 为什么不标 dev：dev 是"不进自由选关"的安排，而这正是要给玩家打的主线。
   */
  mainFord,
  mainCounter,
  /* ── 第 2 章「铁器」（2026-12-06）── */
  mainCh2Recon,
  mainCh2Assault,
  mainCh2Hold,
  mainCh2Duel,
  mainCh2Stronghold,
];

/**
 * 内置关卡之外的来源（玩家在本机做的那些）。
 *
 * 用"注册回调"而不是直接 import `userLevels.ts`，是为了**避免循环依赖**：
 * 那个文件要 import `validateLevel`，这里再反过来 import 它，启动时就会炸。
 * 回调是惰性的，`allLevels()` 每次现取——玩家刚存的一张关，下一次问就在了。
 *
 * 一个来源抛错不该让整个注册表消失（表现会是"所有关卡都不见了"），所以逐个 try。
 */
const extraSources: Array<() => LevelDef[]> = [];

export function registerLevelSource(fn: () => LevelDef[]): void {
  if (!extraSources.includes(fn)) extraSources.push(fn);
}

function extraLevels(): LevelDef[] {
  if (extraSources.length === 0) return [];
  const out: LevelDef[] = [];
  for (const fn of extraSources) {
    try {
      out.push(...fn());
    } catch {
      // 一个来源坏了就当它没贡献，别连累内置关卡
    }
  }
  return out;
}

/**
 * 全部关卡（含测试夹具、含玩家做的）。探针、自检、内部跳转用它。
 *
 * **玩家菜单不该用它**——那种地方要用 `playableLevels()`，否则"1 个兵打 5 个"
 * 这种专门用来验机制的图会出现在选关列表里，玩家点进去只会觉得是半成品。
 */
/**
 * 清洗过的剧情关。第一次用到时才算（懒加载），之后走缓存。
 *
 * 每条都过 `validateLevel`：
 *   · 合法的留下，并且**自动丢掉 `demo` 标记**（validateLevel 的返回里没有这个字段）
 *     ——所以 JSON 里就算手滑写了 `demo: true`，它也不会跑去「编辑器」栏；
 *   · 不合法的**跳过并记一条日志**，不能让一份手改坏的 JSON 把整个游戏打不开。
 */
let storyCache: LevelDef[] | null = null;
function storyList(): LevelDef[] {
  if (storyCache) return storyCache;
  const out: LevelDef[] = [];
  for (const raw of STORY_RAW) {
    const v = validateLevel(raw);
    if (v.ok) out.push(v.level);
    else console.warn('[story] 主线关数据不合法，已跳过：', v.errors.join('；'));
  }
  storyCache = out;
  return out;
}

export function allLevels(): LevelDef[] {
  const extra = extraLevels();
  const story = storyList();
  /*
   * 教程关也算"全部关卡"（2026-12-05 补）。
   *
   * 漏过这一步，选关面板就点不动新手教学：那里面板查 `allLevels()`，
   * 查不到就把 `picked` 当成 null，于是被当成"点了自由对局"、直接切到战役页。
   * 表现是"点新手关跳去了战役页"，完全不报错——`smoke-dom` 有一条用例
   * 盯着这个（只验渲染不验点击是抓不到的）。
   *
   * **注意 `playableLevels()` 会把它们滤掉**（标了 `dev`），所以自由选关里
   * 还是看不到教程关，只在「关卡」页的新手章里出现。
   */
  return [...LEVELS, ...TUTORIAL_LEVELS, ...story, ...extra];
}

/** 玩家能选到的关卡（去掉 `dev` 那些测试夹具） */
export function playableLevels(): LevelDef[] {
  return allLevels().filter((l) => l.dev !== true);
}

/**
 * **主线 / 教学关**（菜单的「关卡」栏）。
 *
 * 2026-11-17 菜单分成「关卡」和「编辑器」两栏之后的口径：这一栏装的是"给玩家
 * 一条完整流程"的关——有教学节奏、有叙事。内建那五张都不在这里：它们是照
 * "验证编辑器功能"做的，难度高低不代表教学价值，所以全标了 `demo`。
 *
 * 现在返回空数组是**正常状态**：主线设计还没定。界面那边有专门的空状态。
 */
export function storyLevels(): LevelDef[] {
  /*
   * 两个来源：
   *   · `src/levels/story/` 下的 JSON（开发者和维护者提交进来的）；
   *   · `LEVELS` 里没标 `demo` 的内建关（以后如果直接写在代码里）。
   * 玩家自制关和云端关不算主线——它们在「编辑器」栏的"我的关卡 / 别人的"里。
   */
  return [
    ...storyList(),
    // `side` 的关走支线栏，不进主线（见 LevelDef.side）
    ...LEVELS.filter((l) => l.dev !== true && l.demo !== true && l.side !== true),
    // 本机自己做的、在编辑器里勾了「这一关是剧情关」的（给开发者自测用）
    ...extraLevels().filter((l) => l.story === true && l.dev !== true),
  ];
}

/** **编辑器示例关**（菜单的「编辑器」栏）：演示编辑器能做哪些事。 */
export function demoLevels(): LevelDef[] {
  // 同上：内建示例关。玩家复制出来的那份没有 demo 标记，会出现在"我的关卡"里
  return LEVELS.filter((l) => l.dev !== true && l.demo === true);
}

/**
 * **支线**（菜单的「支线」栏，2026-11-18）。
 *
 * 和主线的区别只有一条：**不要求顺序、不占主线的位置**。
 * 所以它不读 `storyList()`（那是主线的 JSON 目录），只看内建关里的 `side` 标记。
 * 玩家自制关想进这一栏，得先有"支线"这个概念在关卡 JSON 里——现在还没有，先不做。
 */
export function sideLevels(): LevelDef[] {
  return LEVELS.filter((l) => l.dev !== true && l.side === true && l.demo !== true);
}

/**
 * 按 id 找关卡。**先内置、后玩家**：同 id 时内置优先，
 * 这样玩家不可能用一个自制关卡顶掉"孤城"（表现会非常难查）。
 */
export function levelById(id: string | null | undefined): LevelDef | null {
  if (!id) return null;
  return (
    LEVELS.find((l) => l.id === id) ??
    tutorialById(id) ??
    storyList().find((l) => l.id === id) ??
    extraLevels().find((l) => l.id === id) ??
    null
  );
}

/**
 * "选了哪一关" → 一份开局配置。
 *
 * **只在这里翻译一次。** 面板和脚本都走这条，谁也不许自己去读
 * `level.seats.count` / `level.seats.ai` —— 两处各读一份，迟早有一处漏掉，
 * 表现就是"面板上写着三家、建出来是两家"，而且不报错。
 *
 * 传 `null` 就是"不玩关卡"：把 `level` 清掉，其余设置原样留着
 * （地图、人数、对手都还是玩家上一次选的，不用重选）。
 *
 * 关卡自带地图，所以顺手把 `fixedMap` 清空：两份地图同时躺在 config 里，
 * 谁也说不清最后用的是哪一份。
 */
export function applyLevelToConfig(base: MatchConfig, level: LevelDef | null): MatchConfig {
  if (!level) return { ...base, level: undefined };
  const s = level.setup;
  return {
    ...base,
    level,
    fixedMap: undefined,
    /*
     * 关卡是"照着打的一局"，不是沙盒也不是观战：
     * 上帝模式、指挥官模式、选卡都在这一层关掉。
     *
     * 光在界面上把它们灰掉是不够的——配置会跟着存档、房间、分享链接传，
     * 而且"上一个关卡"留下的模式会被带进下一关（`applyLevelToConfig` 是拷贝 base 的）。
     */
    godMode: false,
    commanderMode: false,
    draftMode: false,
    // 选了关卡，尺寸就是关卡地图的尺寸；面板上那个数字跟着走，免得显示和事实相反
    size: level.map.w,
    playerCount: level.seats?.count ?? base.playerCount,
    // 关卡没规定托管就沿用面板（"这一关没意见，你自己挑"）
    ...(level.seats?.ai !== undefined ? { aiSeats: [...level.seats.ai] } : {}),
    // 开局设定：写死的就覆盖，没写的（＝这一关不在乎）保留玩家原来的选择
    ...(s?.startEra !== undefined ? { startEra: s.startEra } : {}),
    ...(s?.firstSide !== undefined ? { firstSide: s.firstSide } : {}),
    ...(s?.twoCities !== undefined ? { twoCities: s.twoCities } : {}),
  };
}

/**
 * 校验一份"来路不明"的关卡数据，顺便返回一份**深拷贝**。
 *
 * 两件事合成一件是有意的：进局面的那份必须是拷贝，否则界面上改一下关卡注册表，
 * 正在打的那一局会跟着变（那正是我们要防的"存档跟着关卡漂移"）。
 * 调用方（`createMatch`）本来也要校验，所以拷贝不额外收钱。
 *
 * 判据只有三条：身份（id / name）、地图（复用 `validateFixedMap`）、几家与谁托管。
 * 后面的批次每加一个字段，就在这里加一条检查——**这里必须是唯一入口**，
 * 否则"坏关卡能建局"只是时间问题。
 */
export function validateLevel(raw: unknown): { ok: true; level: LevelDef } | { ok: false; errors: string[] } {
  const errors: string[] = [];
  const obj = (raw ?? {}) as Partial<LevelDef> & Record<string, unknown>;

  const id = typeof obj.id === 'string' ? obj.id.trim() : '';
  if (!id) errors.push('缺少关卡 id');
  const name = typeof obj.name === 'string' ? obj.name.trim() : '';
  if (!name) errors.push('缺少关卡名');
  if (name.length > 24) errors.push('关卡名太长（最多 24 个字）');

  /*
   * 先看 `seats.cityless`，再校验地图。
   *
   * 顺序不能反：地图校验会拦"某一方没有城"，而"没有城"正是无城席位该有的样子。
   * 这里只做**最宽松的预读**（能认出席位就行），真正的合法性由 `normalizeSeats` 判。
   */
  const rawSeats = (obj.seats ?? {}) as Partial<LevelSeats> & Record<string, unknown>;
  const rawCityless = (Array.isArray(rawSeats.cityless) ? rawSeats.cityless : [])
    .map((p) => String(p).toUpperCase())
    .filter((p) => SEAT_ORDER.includes(p as 'A' | 'B' | ExtraSeat));
  const checkedMap = validateFixedMap(obj.map, { allowEmpty: rawCityless });
  if (!checkedMap.ok) {
    // 地图的错因原样带出来：作者在关卡里写错一格，和在地图文件里写错一格，
    // 要看到的是同一句话。
    errors.push(...checkedMap.errors.map((e) => `关卡地图：${e}`));
  }
  if (!checkedMap.ok) return { ok: false, errors };

  const map = (checkedMap as { ok: true; map: FixedMap }).map;
  const seats = normalizeSeats(obj.seats, map, errors);
  const expansions = normalizeExpansions(obj.expansions, errors);
  const deploy = normalizeDeploy(obj.deploy, map, seats, errors);
  /*
   * `units` 要排在 `events` 前面（2026-12-06）。
   *
   * 事件里的 `card.highlight` 会圈一个兵种，校验时要去兵种表里核对。
   * 原来只认全局 `UNIT_TYPES`，于是**关卡自带的兵种（`summonedOnly` 那种首领）
   * 圈不了自己**——报"没这个兵种"，而它明明就在同一份数据里。
   * 把顺序换一下、把这一关的兵种传进去，就能认了。
   */
  const units = normalizeLevelUnits(obj.units, errors);
  const events = normalizeEvents(obj.events, map, seats, errors, units);
  const goals = normalizeGoals(obj.goals, map, seats, errors);
  const setup = normalizeSetup(obj.setup, seats, errors);
  const banUnits = normalizeBanUnits(obj.banUnits, errors);
  const aiTuning = normalizeAiTuning(obj.ai, errors);
  if (errors.length > 0) return { ok: false, errors };

  return {
    ok: true,
    level: {
      id,
      version: Number.isFinite(Number(obj.version)) ? Math.max(1, Math.round(Number(obj.version))) : LEVEL_VERSION,
      name,
      brief: typeof obj.brief === 'string' ? obj.brief.slice(0, 120) : undefined,
      // structuredClone 而不是 JSON 往返：地图里没有函数，但 JSON 往返会把
      // undefined 字段悄悄删掉，"这个字段有没有"就变得分不清了。
      map: structuredClone(map),
      ...(seats ? { seats: structuredClone(seats) } : {}),
      ...(deploy ? { deploy: structuredClone(deploy) } : {}),
      ...(expansions ? { expansions: structuredClone(expansions) } : {}),
      ...(events ? { events: structuredClone(events) } : {}),
      ...(goals ? { goals: structuredClone(goals) } : {}),
      ...(setup ? { setup: structuredClone(setup) } : {}),
      ...(units ? { units: structuredClone(units) } : {}),
      ...(banUnits ? { banUnits: [...banUnits] } : {}),
      ...(obj.story === true ? { story: true } : {}),
      ...(aiTuning ? { ai: aiTuning } : {}),
      /*
       * `guide` 必须在这里显式列出（2026-12-05 步 3.7）。
       *
       * 这个函数是**白名单**：只把上面点过名的字段返回给调用方。新加一个字段
       * 忘了写在这里，表现是"关卡上明明写了，建局之后就是没有"——
       * 而且不报错。步 3.7 第一次就是栽在这：`createMatch` 拿到的是这里的返回值，
       * 于是 `state.config.level.guide` 是 undefined，引导永远挂不上。
       *
       * 只收字符串、并且认得出是哪一套（`GUIDE_TO_LESSON` 里有它），
       * 认不出的当没有——写错名字不该让一整关打不开。
       */
      ...(typeof obj.guide === 'string' && obj.guide ? { guide: String(obj.guide).slice(0, 40) } : {}),
    },
  };
}

/**
 * 校验"这一关要求 / 禁止哪些扩展"。
 *
 * 只查两件事：id 认不认识、有没有自相矛盾（同一个包既要求开又要求禁用）。
 * **不查"这个包和那个包冲突"**——那是面板在勾选时做的判断（`conflictsWith`），
 * 而关卡是我们自己写的，写之前就该知道；真写上去了，`createMatch` 里
 * `enabledExpansionIds` 也会把前置不满足的整条剔掉，不会造出坏局面。
 */
function normalizeExpansions(raw: unknown, errors: string[]): LevelExpansionRules | undefined {
  if (raw === undefined || raw === null) return undefined;
  const obj = raw as Partial<LevelExpansionRules>;

  const clean = (list: unknown, label: string): string[] => {
    const out: string[] = [];
    for (const item of Array.isArray(list) ? list : []) {
      const id = String(item);
      if (!expansionById(id)) {
        errors.push(`${label}里的「${id}」不是一个已知的扩展`);
        continue;
      }
      if (!out.includes(id)) out.push(id);
    }
    return out;
  };
  const require = clean(obj.require, '必须开的扩展');
  const forbid = clean(obj.forbid, '禁用的扩展');
  /*
   * 警告档：只留"既不必须开、也没被禁"的那些。
   *
   * 同时出现在 require/forbid 里的警告没有意义——玩家要么非开不可、要么根本开不了，
   * 再提醒一句"会变难"只会让人困惑。静默剔掉，不报错：作者多半是在三个数组之间复制时
   * 忘了删，报错反而打断他。
   */
  const warn = clean(obj.warn, '会变难的扩展').filter(
    (id) => !require.includes(id) && !forbid.includes(id),
  );
  const both = require.filter((id) => forbid.includes(id));
  if (both.length > 0) {
    errors.push(`「${both.map((id) => expansionById(id)?.name ?? id).join('、')}」被同时要求开启和禁用`);
  }
  if (require.length === 0 && forbid.length === 0 && warn.length === 0) return undefined;
  return {
    ...(require.length > 0 ? { require } : {}),
    ...(forbid.length > 0 ? { forbid } : {}),
    ...(warn.length > 0 ? { warn } : {}),
  };
}

/**
 * 校验"每席开局的兵"。
 *
 * 这一层只查结构：席位坐不坐人、坐标在不在界内、有没有两处叠在同一格。
 * **兵种在不在这一局**要到 `createMatch` 才查得了（那时才有兵种表），见那边的说明。
 */
function normalizeDeploy(
  raw: unknown,
  map: FixedMap,
  seats: LevelSeats | undefined,
  errors: string[],
): Partial<Record<PlayerId, DeployUnit[]>> | undefined {
  if (raw === undefined || raw === null) return undefined;
  const obj = raw as Partial<Record<PlayerId, unknown>>;
  // 关卡没写几家就按两家算：A/B 是永远存在的两席
  const seated = (seats ? SEAT_ORDER.slice(0, seats.count) : ['A', 'B']) as readonly PlayerId[];

  const out: Partial<Record<PlayerId, DeployUnit[]>> = {};
  /** 已经被占掉的格：跨席位也算，两家不能把兵摆在同一个格子上 */
  const taken = new Set<string>();
  for (const key of Object.keys(obj)) {
    const seat = String(key).toUpperCase() as PlayerId;
    if (!SEAT_ORDER.includes(seat as 'A' | 'B' | ExtraSeat)) {
      errors.push(`部署里的席位「${key}」不是 A/B/C/D`);
      continue;
    }
    if (!seated.includes(seat)) {
      errors.push(`部署里有第 ${seat} 家，但这一关只坐 ${seated.join(' / ')}`);
      continue;
    }
    const list = obj[seat];
    // 明写空数组 = "这一席开局没有兵"，是合法作者意图，不该报错
    if (Array.isArray(list) && list.length === 0) {
      out[seat] = [];
      continue;
    }
    const units = normUnits(list, `第 ${seat} 家的部署`, map, taken, errors);
    /*
     * **空数组也要留下来**（2026-11-18）。
     *
     * 这里原来只在 `units.length > 0` 时写键，于是"作者明确写了这一席 0 个兵"
     * 和"作者根本没提这一席"在校验后就分不清了——两者都会变成"没有这个键"。
     * 建局时那一侧看到"没这个键"就按常规开局自动撒兵，作者的意图被悄悄推翻。
     */
    out[seat] = units;
  }
  return Object.keys(out).length > 0 ? out : undefined;
}

/**
 * 一串"兵种 + 坐标"。部署和事件刷兵共用这一份判据。
 *
 * `taken` 由调用方传：部署要把**整关所有席位**摆过的格都算进去（两家不能叠），
 * 而事件刷兵是"打到一半突然出现"，只跟同一次刷出来的兵比——那时候开局部署的兵
 * 早就走开了。两者不能共用同一个集合，所以集合从外面进来。
 */
function normUnits(
  raw: unknown,
  label: string,
  map: FixedMap,
  taken: Set<string>,
  errors: string[],
): DeployUnit[] {
  if (!Array.isArray(raw) || raw.length === 0) {
    errors.push(`${label}是空的：要么不写，要么至少写一个兵`);
    return [];
  }
  const units: DeployUnit[] = [];
  for (const item of raw) {
    const u = item as Partial<DeployUnit>;
    const type = typeof u?.type === 'string' ? u.type.trim() : '';
    const x = Math.round(Number(u?.x));
    const y = Math.round(Number(u?.y));
    if (!type) {
      errors.push(`${label}里有一个兵没写兵种`);
      continue;
    }
    if (!Number.isFinite(x) || !Number.isFinite(y) || x < 0 || y < 0 || x >= map.w || y >= map.h) {
      errors.push(`${label}里的「${type}」站在 (${String(u?.x)}, ${String(u?.y)})，超出棋盘`);
      continue;
    }
    const key = `${x},${y}`;
    if (taken.has(key)) {
      errors.push(`${label}里有两处叠在 (${x}, ${y}) 上`);
      continue;
    }
    taken.add(key);
    units.push({ type, x, y });
  }
  return units;
}

/** 席位顺序。和 `PLAYER_ORDER` 同一份；本地重复一遍是为了不把运行期依赖引进来 */
const SEAT_ORDER = ['A', 'B', 'C', 'D', 'E', 'F'] as const;

/**
 * 校验事件表。
 *
 * 判据的原则是"**能让这一关卡住的都拦掉**"：
 *   · id 重复 → 触发记录分不清是哪一件（`fired` 是按 id 记的）；
 *   · 归属席位没坐人 → 给一个不存在的敌人刷兵；
 *   · 区域越界 → 条件永远不成立，作者会以为"事件没生效"；
 *   · 动作为空 → 触发了什么都不做，等于写错。
 *
 * 反过来，**兵种存不存在**这里查不了（要等建局时的兵种表），那一条在 `createMatch`
 * 里处理：查不到就跳过那个兵并在战报里说一声，不炸整局。
 */
/**
 * 正在校验的这份关卡自带的兵种（`level.units`）。
 *
 * 为什么用模块级变量而不是一路传参：`card.highlight` 在
 * `normalizeEvents → normalizeDoList → normalizeDo → branch` 四层深处，
 * 为了一个"认不认得出这个兵种"给四层都加参数不划算，而且每加一层就多一个
 * 忘了传的地方。校验是同步、单线程、一次一份的，用完就清，没有并发风险。
 */
let validatingLevelUnits: Record<string, UnitTypeDef> = {};

function normalizeEvents(
  raw: unknown,
  map: FixedMap,
  seats: LevelSeats | undefined,
  errors: string[],
  /** 这一关自带的兵种（`level.units`）。卡片圈兵种时要连它们一起认 */
  levelUnits: Record<string, UnitTypeDef> = {},
): LevelEvent[] | undefined {
  /* 记下来给深层的 `normalizeDo` 用；本函数返回时恢复，别影响下一份 */
  const prevUnits = validatingLevelUnits;
  validatingLevelUnits = levelUnits;
  try {
    return normalizeEventsInner(raw, map, seats, errors);
  } finally {
    validatingLevelUnits = prevUnits;
  }
}

function normalizeEventsInner(
  raw: unknown,
  map: FixedMap,
  seats: LevelSeats | undefined,
  errors: string[],
): LevelEvent[] | undefined {
  if (raw === undefined || raw === null) return undefined;
  if (!Array.isArray(raw)) {
    errors.push('events 应该是一串事件');
    return undefined;
  }
  const seated = (seats ? SEAT_ORDER.slice(0, seats.count) : ['A', 'B']) as readonly PlayerId[];
  const seen = new Set<string>();
  const out: LevelEvent[] = [];

  for (const item of raw) {
    const e = (item ?? {}) as Partial<LevelEvent>;
    const id = typeof e.id === 'string' ? e.id.trim() : '';
    if (!id) {
      errors.push('有一个事件没写 id');
      continue;
    }
    if (seen.has(id)) {
      errors.push(`事件 id「${id}」重复了：触发记录是按 id 存的，重名会分不清`);
      continue;
    }
    seen.add(id);

    const when = normalizeWhen(e.when, id, map, seated, errors);
    const rawDo = Array.isArray(e.do) ? e.do : [];
    if (rawDo.length === 0) {
      errors.push(`事件「${id}」没有任何动作`);
      continue;
    }
    const acts: LevelDo[] = [];
    for (const a of rawDo) {
      const act = normalizeDo(a, id, map, seated, errors);
      if (act) acts.push(act);
    }
    if (when && acts.length > 0) {
      out.push({ id, when, do: acts, ...(e.repeat === true ? { repeat: true } : {}) });
    }
  }
  return out.length > 0 ? out : undefined;
}

/**
 * 校验一条触发条件：可能是叶子，也可能是组合树。
 *
 * 三个约束：
 *   · **空组是错误**（不是"恒真"）。触发器里"无条件成立"意味着每次动作都触发。
 *   · 嵌套最多 3 层。再深说明作者写出了绕来绕去的东西，编辑器也没法展示。
 *   · 组里的子条件只要有一条不合法，那一组整体作废（`undefined`），
 *     不保留"半棵树"——半棵树的行为没人能预期。
 */
function normalizeWhen(
  raw: unknown,
  id: string,
  map: FixedMap,
  seated: readonly PlayerId[],
  errors: string[],
  depth = 0,
): LevelWhen | undefined {
  if (!raw || typeof raw !== 'object') {
    errors.push(`事件「${id}」的触发条件是空的`);
    return undefined;
  }
  if (depth > 3) {
    errors.push(`事件「${id}」的条件嵌套超过 3 层，收拢一下`);
    return undefined;
  }
  const group = (key: 'all' | 'any', value: unknown): LevelWhen | undefined => {
    if (!Array.isArray(value)) {
      errors.push(`事件「${id}」的「${key}」应该是一串条件`);
      return undefined;
    }
    if (value.length === 0) {
      errors.push(`事件「${id}」的「${key}」里一个条件都没有：空组的含义是"无条件成立"，不是作者想要的`);
      return undefined;
    }
    const list: LevelWhen[] = [];
    for (const sub of value) {
      const n = normalizeWhen(sub, id, map, seated, errors, depth + 1);
      if (!n) return undefined;
      list.push(n);
    }
    return key === 'all' ? { all: list } : { any: list };
  };
  const raw2 = raw as Record<string, unknown>;
  if ('all' in raw2) return group('all', raw2.all);
  if ('any' in raw2) return group('any', raw2.any);
  if ('not' in raw2) {
    const inner = normalizeWhen(raw2.not, id, map, seated, errors, depth + 1);
    return inner ? { not: inner } : undefined;
  }

  const w = raw2;
  const kind = String(w.kind ?? '');
  /* 归属席位：可写可不写，写了就必须是这一局坐人的 */
  const ownerOf = (value: unknown): PlayerId | undefined | null => {
    if (value === undefined || value === null || value === '') return undefined;
    const seat = String(value).toUpperCase() as PlayerId;
    if (!seated.includes(seat)) {
      errors.push(`事件「${id}」的条件指了第 ${String(value)} 家，但这一关只坐 ${seated.join(' / ')}`);
      return null;
    }
    return seat;
  };

  if (kind === 'turn') {
    const at = Math.round(Number(w.at));
    if (!Number.isFinite(at) || at < 1 || at > 999) {
      errors.push(`事件「${id}」的回合数要在 1~999（现在 ${String(w.at)}）`);
      return undefined;
    }
    const rawOp = w.op === undefined ? '>=' : String(w.op);
    if (!['>=', '<=', '=', '>', '<'].includes(rawOp)) {
      errors.push(`事件「${id}」的比较符「${rawOp}」不认识（只能是 >= / <= / = / > / <）`);
      return undefined;
    }
    // 默认 >= 不写进数据：老关卡的 JSON 里本来就没有这个字段
    return rawOp === '>=' ? { kind: 'turn', at } : { kind: 'turn', at, op: rawOp as TurnOp };
  }

  if (kind === 'cityEra' || kind === 'cityHp' || kind === 'gold') {
    const seat = ownerOf(w.seat);
    if (!seat) {
      errors.push(`事件「${id}」的「${kind}」条件要写是哪一家（seat）`);
      return undefined;
    }
    const value = Math.round(Number(w.value));
    if (!Number.isFinite(value) || value < 0 || value > 99999) {
      errors.push(`事件「${id}」的「${kind}」阈值要在 0~99999（现在 ${String(w.value)}）`);
      return undefined;
    }
    const rawOp = w.op === undefined ? '>=' : String(w.op);
    if (!['>=', '<=', '=', '>', '<'].includes(rawOp)) {
      errors.push(`事件「${id}」的比较符「${rawOp}」不认识（只能是 >= / <= / = / > / <）`);
      return undefined;
    }
    const out = { kind, seat, value } as { kind: typeof kind; seat: PlayerId; value: number; op?: TurnOp };
    if (rawOp !== '>=') out.op = rawOp as TurnOp;
    return out;
  }

  if (kind === 'fired') {
    const ref = typeof w.id === 'string' ? w.id.trim() : '';
    if (!ref) {
      errors.push(`事件「${id}」的「已发生」条件没写事件 id`);
      return undefined;
    }
    /*
     * 自引用：`fired(自己)`。
     *
     * **不是一律禁止**（2026-12-06 改）。要分清两种：
     *
     *   ① 不带 `times`、或者写 `times: 0` / `<= 0`——
     *      要求"触发之前它就已经触发过"，永远不可能成立，事件真的死掉了。禁掉。
     *
     *   ② **带 `times >= 1`**——这是"至少触发过一次"，靠 `not` 包起来
     *      就是教科书式的"只做一次"写法：
     *
     *      ```
     *      repeat: true,
     *      when: { all: [ 别的条件, { not: { all: [ fired(seen), fired(自己, times: 1) ] } } ] }
     *      ```
     *
     *      第一次触发后 counts 涨到 1，条件变成"看过 + 刷过"→ 假，于是不再进 pending。
     *      这是**写"每个级别只触发一次"的唯一手段**（主线的"升一次时代刷一波兵"
     *      就靠它）。禁掉它等于逼作者给每个级别手工编一对事件，而级别上限还会变。
     *
     * 判据只看 `times` 和 `op`：`>=` / `>` 配 `>= 1` 是安全的；`=` 配 0 是死的。
     */
    {
      /*
       * 自引用能不能成立，只看一件事：**触发之后条件会不会变成真**。
       * 触发之前 counts 是 0，触发之后是 1（至少）。
       * 所以"counts 到达 1 之后仍然成立的比较"，自引用才有意义。
       *
       *   `times: 1` + `>=`  → 触发后 1 >= 1 成立  ✅
       *   `times: 1` + `>`   → 触发后 1 > 1 不成立  ❌（要 2 次，可它只响一次）
       *   `times: 0` + `>=`  → 触发前就已经成立，等于没条件，起不到"只做一次"的作用
       *   `times` 不写        → 等价于 `>= 1`，但它只用于 `fired` 的"发生过吗"，
       *                        不带计数的自引用在判定里读的是"这一遍开头"的快照，
       *                        永远看到 0 —— 真死了
       */
      const selfSafe =
        ref === id && w.times !== undefined && Math.round(Number(w.times)) >= 1 && (w.op ?? '>=') === '>=';
      if (ref === id && !selfSafe) {
        errors.push(`事件「${id}」的条件引用了它自己：永远不会触发`);
        return undefined;
      }
    }
    let times: number | undefined;
    if (w.times !== undefined) {
      times = Math.round(Number(w.times));
      if (!Number.isFinite(times) || times < 1 || times > 999) {
        errors.push(`事件「${id}」的「已经发生过几次」要在 1~999（现在 ${String(w.times)}）`);
        return undefined;
      }
    }
    const rawOp = w.op === undefined ? '>=' : String(w.op);
    if (!['>=', '<=', '=', '>', '<'].includes(rawOp)) {
      errors.push(`事件「${id}」的比较符「${rawOp}」不认识（只能是 >= / <= / = / > / <）`);
      return undefined;
    }
    if (times === undefined) return { kind: 'fired', id: ref };
    return { kind: 'fired', id: ref, times, ...(rawOp === '>=' ? {} : { op: rawOp as TurnOp }) };
  }

  if (kind === 'unitDied') {
    const owner = ownerOf(w.owner);
    if (owner === null) return undefined;
    const type = typeof w.type === 'string' && w.type.trim() ? w.type.trim() : undefined;
    return { kind: 'unitDied', ...(owner ? { owner } : {}), ...(type ? { type } : {}) };
  }

  if (kind === 'enter') {
    const zone = normZone(w.zone, `事件「${id}」的触发区域`, map, errors);
    if (!zone) return undefined;
    const owner = ownerOf(w.owner);
    if (owner === null) return undefined;
    return { kind: 'enter', zone, ...(owner ? { owner } : {}) };
  }

  errors.push(
    `事件「${id}」的触发条件「${kind}」不认识（只能是 turn / unitDied / enter / fired，或者 all / any / not 组合）`,
  );
  return undefined;
}

/** 关卡的 AI 参数：两个数都夹在合理区间，写错了退回默认而不是拒整张图 */
function normalizeAiTuning(raw: unknown, errors: string[]): LevelAiTuning | undefined {
  if (raw === undefined || raw === null) return undefined;
  const obj = raw as Partial<LevelAiTuning> & Record<string, unknown>;
  const out: LevelAiTuning = {};
  const num = (v: unknown, min: number, max: number, label: string): number | undefined => {
    if (v === undefined) return undefined;
    const n = Number(v);
    if (!Number.isFinite(n)) {
      errors.push(`关卡的 AI 参数「${label}」不是数字（现在 ${String(v)}）`);
      return undefined;
    }
    return Math.min(max, Math.max(min, n));
  };
  const cohesion = num(obj.cohesion, 0, 2, 'cohesion');
  const appetite = num(obj.appetite, 0.2, 3, 'appetite');
  /*
   * 区间必须和 `LevelAiTuning` 的注释、编辑器的滑杆**同一份**。
   *
   * 这里曾经卡在 0.2，而文档和界面上早就写着"0 = 完全不计伤亡"——于是关卡里
   * 写 `riskAversion: 0`，被这一行悄悄夹回 0.2，作者看到的和实际生效的不是一回事。
   * 同一个坑还让 `pressure` 整个丢掉（normalize 不认识它）。
   */
  const riskAversion = num(obj.riskAversion, 0, 2, 'riskAversion');
  const pressure = num(obj.pressure, 0, 3, 'pressure');
  if (cohesion !== undefined) out.cohesion = cohesion;
  if (appetite !== undefined) out.appetite = appetite;
  if (riskAversion !== undefined) out.riskAversion = riskAversion;
  if (pressure !== undefined) out.pressure = pressure;
  return Object.keys(out).length > 0 ? out : undefined;
}

/**
 * 校验"这一关自带的兵种"。
 *
 * 只查"能不能用"：名字、时代、类别。数值不查——那是作者调平衡的事，
 * 校验拦不住也不该拦。`id` 一律以 map 的 key 为准，免得出现
 * "key 叫 warden、def.id 叫 hero"这种对不上的情况。
 */
/**
 * 校验"这一关禁用哪些兵种"。
 *
 * 只查**结构**（数组、每项是字符串、不重复），不查"这个兵种存不存在"——
 * 那要等 `createMatch` 拿到本局扩展池才知道（同一个 id 在没开对应扩展的局里
 * 根本不存在）。写错 id 不会造出坏局面：`canUseType` 只做字符串比较，
 * 不存在的 id 永远匹配不上，等于没写。lint 那边另有一条"认不出来"的提醒。
 */
function normalizeBanUnits(raw: unknown, errors: string[]): string[] | undefined {
  if (raw === undefined || raw === null) return undefined;
  if (!Array.isArray(raw)) {
    errors.push('"banUnits" 要写成兵种 id 的数组，比如 ["evil-dragon-king"]');
    return undefined;
  }
  const out: string[] = [];
  for (const x of raw) {
    const id = typeof x === 'string' ? x.trim() : '';
    if (!id) {
      errors.push('"banUnits" 里有空项：每一项都要是兵种 id');
      continue;
    }
    if (!out.includes(id)) out.push(id);
  }
  if (out.length > 300) errors.push(`"banUnits" 写了 ${out.length} 个兵种，最多 300 个`);
  return out.length > 0 ? out : undefined;
}

function normalizeLevelUnits(
  raw: unknown,
  errors: string[],
): Record<string, UnitTypeDef> | undefined {
  if (raw === undefined || raw === null) return undefined;
  const out: Record<string, UnitTypeDef> = {};
  for (const [key, val] of Object.entries(raw as Record<string, UnitTypeDef>)) {
    const def = val;
    if (!def || typeof def !== 'object') {
      errors.push(`关卡兵种「${key}」不是一份定义`);
      continue;
    }
    if (typeof def.name !== 'string' || !def.name.trim()) {
      errors.push(`关卡兵种「${key}」没写名字`);
      continue;
    }
    const era = Math.round(Number(def.era));
    if (!Number.isFinite(era) || era < 1 || era > ERAS.length) {
      errors.push(`关卡兵种「${key}」的时代要落在 1~${ERAS.length}（现在 ${String(def.era)}）`);
      continue;
    }
    if (!def.category) {
      errors.push(`关卡兵种「${key}」没写类别（combat / economy / builder / building）`);
      continue;
    }
    out[key] = { ...def, id: key, era };
  }
  return Object.keys(out).length > 0 ? out : undefined;
}

/** 一块矩形区域。事件和胜利条件共用同一份判据 */
function normZone(raw: unknown, label: string, map: FixedMap, errors: string[]): LevelZone | undefined {  const z = (raw ?? {}) as Partial<LevelZone>;
  const nums = [z.x0, z.y0, z.x1, z.y1].map((v) => Math.round(Number(v)));
  if (nums.some((v) => !Number.isFinite(v))) {
    errors.push(`${label}要写 x0/y0/x1/y1 四个数`);
    return undefined;
  }
  const [x0, y0, x1, y1] = nums as [number, number, number, number];
  if (x0 > x1 || y0 > y1) {
    errors.push(`${label}的左上角应该在右下角左边/上边（现在是 (${x0},${y0}) 到 (${x1},${y1})）`);
    return undefined;
  }
  if (x0 < 0 || y0 < 0 || x1 >= map.w || y1 >= map.h) {
    errors.push(`${label}超出棋盘（棋盘是 ${map.w}×${map.h}）`);
    return undefined;
  }
  return { x0, y0, x1, y1 };
}

/**
 * 校验"写死的开局设定"。
 *
 * 只查两件事：时代在不在这一版的范围内、先手是不是这一局坐人的席位。
 * **不查"这一关的时代配不配它的兵"**——那是内容设计的问题，得靠实测，
 * 校验拦不住也不该拦。
 */
function normalizeSetup(
  raw: unknown,
  seats: LevelSeats | undefined,
  errors: string[],
): LevelSetup | undefined {
  if (raw === undefined || raw === null) return undefined;
  const o = raw as Partial<LevelSetup>;
  const out: LevelSetup = {};

  if (o.startEra !== undefined) {
    const era = Math.round(Number(o.startEra));
    if (!Number.isFinite(era) || era < 1 || era > ERAS.length) {
      errors.push(`开局时代要落在 1~${ERAS.length} 之间（现在 ${String(o.startEra)}）`);
    } else {
      out.startEra = era;
    }
  }

  if (o.firstSide !== undefined) {
    const seated = (seats ? SEAT_ORDER.slice(0, seats.count) : ['A', 'B']) as readonly PlayerId[];
    const seat = String(o.firstSide).toUpperCase();
    if (seat !== 'A' && seat !== 'B') {
      // 多人局的先手是抽的（席位顺序牵着城位），关卡不该也不能指定 C/D 先动
      errors.push(`先手只能是 A 或 B（现在 ${String(o.firstSide)}）：多人局的先手随种子抽`);
    } else if (!seated.includes(seat as PlayerId)) {
      errors.push(`先手写的是第 ${seat} 家，但这一关只坐 ${seated.join(' / ')}`);
    } else {
      out.firstSide = seat;
    }
  }

  if (o.twoCities !== undefined) out.twoCities = o.twoCities === true;
  if (o.fog !== undefined) out.fog = o.fog === true;

  /* 逐席开局金：0 是合法值（"一分钱都不给"），所以要判 undefined 而不是 falsy */
  if (o.gold !== undefined) {
    const seated = (seats ? SEAT_ORDER.slice(0, seats.count) : ['A', 'B']) as readonly PlayerId[];
    const raw = o.gold as Record<string, unknown>;
    const gold: Partial<Record<PlayerId, number>> = {};
    for (const [key, value] of Object.entries(raw ?? {})) {
      const seat = String(key).toUpperCase() as PlayerId;
      if (!seated.includes(seat)) {
        errors.push(`开局金写的是第 ${seat} 家，但这一关只坐 ${seated.join(' / ')}`);
        continue;
      }
      const n = Math.round(Number(value));
      if (!Number.isFinite(n) || n < 0 || n > 9999) {
        errors.push(`第 ${seat} 家的开局金要落在 0~9999 之间（现在 ${String(value)}）`);
        continue;
      }
      gold[seat] = n;
    }
    if (Object.keys(gold).length > 0) out.gold = gold;
  }

  return Object.keys(out).length > 0 ? out : undefined;
}

/**
 * 校验胜利条件。
 *
 * 和事件一样，只查"写错了会造出怪局面/永远不成立"的：席位认不认识、
 * 时限在不在范围内、两块地是不是同一个席位（赢了又输）。
 */
function normalizeGoals(
  raw: unknown,
  map: FixedMap,
  seats: LevelSeats | undefined,
  errors: string[],
): LevelGoal[] | undefined {
  if (raw === undefined || raw === null) return undefined;
  if (!Array.isArray(raw)) {
    errors.push('goals 应该是一串胜利条件');
    return undefined;
  }
  const seated = (seats ? SEAT_ORDER.slice(0, seats.count) : ['A', 'B']) as readonly PlayerId[];
  const seatOf = (value: unknown, label: string): PlayerId | undefined => {
    const seat = String(value ?? '').toUpperCase() as PlayerId;
    if (!seated.includes(seat)) {
      errors.push(`${label}写的是第 ${String(value)} 家，但这一关只坐 ${seated.join(' / ')}`);
      return undefined;
    }
    return seat;
  };

  /**
   * 解析"这一条属于第几组"。缺省 = 第 1 组（旧关卡都走这条，行为不变）。
   * 越界要报错而不是静默夹住：作者写了 0 或 12 却不知道被改成了什么，最难查。
   */
  const groupOf = (
    value: unknown,
    label: string,
    errs: string[],
  ): { group?: number } => {
    if (value === undefined || value === null || value === '') return {};
    const n = Math.round(Number(value));
    if (!Number.isFinite(n) || n < 1 || n > 9) {
      errs.push(`胜利条件「${label}」的分组要在 1~9（现在是 ${String(value)}）`);
      return {};
    }
    return n === 1 ? {} : { group: n };
  };

  const out: LevelGoal[] = [];
  for (const item of raw) {
    const g = (item ?? {}) as Record<string, unknown>;
    const kind = String(g.kind ?? '');

    if (kind === 'survive') {
      const seat = seatOf(g.seat, `胜利条件「守到第 N 次行动」的守方`);
      if (!seat) continue;
      const untilTurn = Math.round(Number(g.untilTurn));
      if (!Number.isFinite(untilTurn) || untilTurn < 1 || untilTurn > 999) {
        errors.push(`胜利条件「守到第 N 次行动」的时限要在 1~999（现在 ${String(g.untilTurn)}）`);
        continue;
      }
      out.push({ kind: 'survive', seat, untilTurn, ...groupOf(g.group, '守到第 N 次行动', errors) });
      continue;
    }

    if (kind === 'escort') {
      const seat = seatOf(g.seat, '胜利条件「护送」的那一方');
      if (!seat) continue;
      const zone = normZone(g.zone, '胜利条件「护送」的终点区域', map, errors);
      if (!zone) continue;
      const unitType = typeof g.unitType === 'string' && g.unitType.trim() ? g.unitType.trim() : undefined;
      const label = typeof g.label === 'string' && g.label.trim() ? g.label.trim().slice(0, 12) : undefined;
      out.push({
        kind: 'escort',
        seat,
        zone,
        ...(unitType ? { unitType } : {}),
        ...(label ? { label } : {}),
        ...groupOf(g.group, '护送', errors),
      });
      continue;
    }

    if (kind === 'assassinate') {
      const winner = seatOf(g.winner, '胜利条件「斩首」的获胜方');
      const loser = seatOf(g.loser, '胜利条件「斩首」的被斩方');
      if (!winner || !loser) continue;
      if (winner === loser) {
        errors.push('胜利条件「斩首」的获胜方和被斩方是同一家');
        continue;
      }
      const unitType = typeof g.unitType === 'string' && g.unitType.trim() ? g.unitType.trim() : undefined;
      const label = typeof g.label === 'string' && g.label.trim() ? g.label.trim() : undefined;
      out.push({
        kind: 'assassinate',
        winner,
        loser,
        ...(unitType ? { unitType } : {}),
        ...(label ? { label } : {}),
        ...groupOf(g.group, '斩首', errors),
      });
      continue;
    }

    if (kind === 'gold') {
      const seat = seatOf(g.seat, '胜利条件「攒钱」的那一方');
      if (!seat) continue;
      const amount = Math.round(Number(g.amount));
      if (!Number.isFinite(amount) || amount < 1 || amount > 99999) {
        errors.push(`胜利条件「攒钱」的金额要在 1~99999（现在 ${String(g.amount)}）`);
        continue;
      }
      out.push({ kind: 'gold', seat, amount, ...groupOf(g.group, '攒钱', errors) });
      continue;
    }

    errors.push(`胜利条件「${kind}」不认识（只能是 survive / escort / assassinate / gold）`);
  }
  return out.length > 0 ? out : undefined;
}

/** 分支里的一组动作。空数组算错（渲染出来是一块空白，作者会以为保存坏了） */
function normalizeDoList(
  raw: unknown,
  id: string,
  map: FixedMap,
  seated: readonly PlayerId[],
  errors: string[],
  depth: number,
  label: string,
): LevelDo[] | undefined {
  if (!Array.isArray(raw) || raw.length === 0) {
    errors.push(`事件「${id}」的分支里「${label}」没有动作`);
    return undefined;
  }
  const out: LevelDo[] = [];
  for (const item of raw) {
    const act = normalizeDo(item, id, map, seated, errors, depth);
    if (act) out.push(act);
  }
  return out.length > 0 ? out : undefined;
}

function normalizeDo(
  raw: unknown,
  id: string,
  map: FixedMap,
  seated: readonly PlayerId[],
  errors: string[],
  depth = 0,
): LevelDo | undefined {
  const a = (raw ?? {}) as Record<string, unknown>;
  const kind = String(a.kind ?? '');

  if (depth > 3) {
    errors.push(`事件「${id}」的动作嵌套超过 3 层，收拢一下`);
    return undefined;
  }

  /*
   * 分支：`when` 和事件触发用同一套条件树；`then` / `else` 递归成动作列表。
   * `then` 至少要有一个动作（空分支等于写错，而且渲染出来是一块空白）。
   */
  if (kind === 'branch') {
    if (!a.when) {
      errors.push(`事件「${id}」的分支没写条件`);
      return undefined;
    }
    const when = normalizeWhen(a.when, id, map, seated, errors);
    if (!when) return undefined;
    const then = normalizeDoList(a.then, id, map, seated, errors, depth + 1, '满足时');
    if (!then) return undefined;
    const els = a.else === undefined ? undefined : normalizeDoList(a.else, id, map, seated, errors, depth + 1, '否则');
    if (a.else !== undefined && !els) return undefined;
    return { kind: 'branch', when, then, ...(els ? { else: els } : {}) };
  }

  if (kind === 'spawn') {
    const owner = String(a.owner ?? '').toUpperCase() as PlayerId;
    if (!seated.includes(owner)) {
      errors.push(`事件「${id}」刷的兵归「${String(a.owner)}」所有，但这一关只坐 ${seated.join(' / ')}`);
      return undefined;
    }
    const units = normUnits(a.units, `事件「${id}」刷的兵`, map, new Set(), errors);
    if (units.length === 0) return undefined;
    return { kind: 'spawn', owner, units };
  }

  if (kind === 'say') {
    const text = typeof a.text === 'string' ? a.text.trim() : '';
    if (!text) {
      errors.push(`事件「${id}」的播报是空的`);
      return undefined;
    }
    if (text.length > 120) {
      errors.push(`事件「${id}」的播报太长（最多 120 字）`);
      return undefined;
    }
    return { kind: 'say', text };
  }

  if (kind === 'card') {
    /*
     * 弹卡（2026-12-05 步 3.8）。正文的规矩和 `say` 一样（非空、不超过 120 字），
     * 标题更短（一行放得下）。`highlight` 只收认得的两种写法——
     * 写错就报错而不是静默丢掉：作者会以为"我明明写了圈谁"。
     */
    const text = typeof a.text === 'string' ? a.text.trim() : '';
    if (!text) {
      errors.push(`事件「${id}」的卡片是空的`);
      return undefined;
    }
    if (text.length > 120) {
      errors.push(`事件「${id}」的卡片正文太长（最多 120 字）`);
      return undefined;
    }
    const title = typeof a.title === 'string' ? a.title.trim() : '';
    if (title.length > 24) {
      errors.push(`事件「${id}」的卡片标题太长（最多 24 字，一行放不下）`);
      return undefined;
    }
    let highlight: CardHighlight | undefined;
    if (a.highlight !== undefined && a.highlight !== null) {
      const h = a.highlight as Record<string, unknown>;
      if (h.kind === 'unitType') {
        const type = String(h.type ?? '');
        if (!UNIT_TYPES[type] && !validatingLevelUnits[type]) {
          errors.push(`事件「${id}」的卡片要圈兵种「${type}」，但没这个兵种`);
          return undefined;
        }
        const owner = h.owner === undefined ? undefined : (String(h.owner).toUpperCase() as PlayerId);
        if (owner !== undefined && !seated.includes(owner)) {
          errors.push(`事件「${id}」的卡片要圈第 ${String(h.owner)} 家的兵，但这一关只坐 ${seated.join(' / ')}`);
          return undefined;
        }
        highlight = { kind: 'unitType', type, ...(owner ? { owner } : {}) };
      } else if (h.kind === 'city') {
        const seat = String(h.seat ?? '').toUpperCase() as PlayerId;
        if (!seated.includes(seat)) {
          errors.push(`事件「${id}」的卡片要圈第 ${String(h.seat)} 家的城，但这一关只坐 ${seated.join(' / ')}`);
          return undefined;
        }
        highlight = { kind: 'city', seat };
      } else {
        errors.push(`事件「${id}」的卡片 highlight 只支持 unitType / city，实际写了「${String(h.kind)}」`);
        return undefined;
      }
    }
    return { kind: 'card', text, ...(title ? { title } : {}), ...(highlight ? { highlight } : {}) };
  }

  if (kind === 'doctrine') {
    const seat = String(a.seat ?? '').toUpperCase() as PlayerId;
    if (!seated.includes(seat)) {
      errors.push(`事件「${id}」要改第 ${String(a.seat)} 家的打法，但这一关只坐 ${seated.join(' / ')}`);
      return undefined;
    }
    const strategy = String(a.strategy ?? '');
    if (strategy !== 'auto' && strategy !== 'rush' && strategy !== 'boom' && strategy !== 'hold') {
      errors.push(`事件「${id}」的打法「${strategy}」不认识（只能是 auto / rush / boom / hold）`);
      return undefined;
    }
    let targetSeat: PlayerId | undefined;
    if (a.targetSeat !== undefined && a.targetSeat !== '') {
      const t = String(a.targetSeat).toUpperCase() as PlayerId;
      if (!seated.includes(t)) {
        errors.push(`事件「${id}」指定了主攻第 ${String(a.targetSeat)} 家，但这一关没这一家`);
        return undefined;
      }
      targetSeat = t;
    }
    return { kind: 'doctrine', seat, strategy, ...(targetSeat ? { targetSeat } : {}) };
  }

  if (kind === 'deploy') {
    const seat = String(a.seat ?? '').toUpperCase() as PlayerId;
    if (!seated.includes(seat)) {
      errors.push(`事件「${id}」要让第 ${String(a.seat)} 家登场，但这一关只坐 ${seated.join(' / ')}`);
      return undefined;
    }
    return { kind: 'deploy', seat };
  }

  if (kind === 'terrain') {
    const zone = normZone(a.zone, `事件「${id}」改地形的范围`, map, errors);
    if (!zone) return undefined;
    const to = String(a.to ?? '');
    if (!LEVEL_TERRAINS.includes(to as LevelTerrain)) {
      errors.push(
        `事件「${id}」要把地形改成「${to}」，这个改不了（能改的是：${LEVEL_TERRAINS.join(' / ')}）`,
      );
      return undefined;
    }
    let only: LevelTerrain[] | undefined;
    if (a.only !== undefined) {
      only = [];
      for (const raw of Array.isArray(a.only) ? a.only : []) {
        const t = String(raw);
        if (!LEVEL_TERRAINS.includes(t as LevelTerrain)) {
          errors.push(`事件「${id}」的 only 里有「${t}」，不是能改的地形`);
          continue;
        }
        only.push(t as LevelTerrain);
      }
    }
    return { kind: 'terrain', zone, to: to as LevelTerrain, ...(only && only.length > 0 ? { only } : {}) };
  }

  if (kind === 'reveal') {
    const zone = normZone(a.zone, `事件「${id}」点亮区域的范围`, map, errors);
    if (!zone) return undefined;
    let turns: number | undefined;
    if (a.turns !== undefined && a.turns !== '') {
      const n = Math.round(Number(a.turns));
      // 负数统一成 -1（一直亮）；正数 1~99
      if (!Number.isFinite(n) || n === 0 || n < -1 || n > 99) {
        errors.push(`事件「${id}」点亮要持续「${String(a.turns)}」次行动：1~99，或者写负数表示一直亮`);
      } else {
        turns = n < 0 ? -1 : n;
      }
    }
    // 1 是默认值，不写进 JSON
    return { kind: 'reveal', zone, ...(turns !== undefined && turns !== 1 ? { turns } : {}) };
  }

  if (kind === 'gold') {
    const seat = String(a.seat ?? '').toUpperCase() as PlayerId;
    if (!seated.includes(seat)) {
      errors.push(`事件「${id}」给金币的对象是「${String(a.seat)}」，但这一关只坐 ${seated.join(' / ')}`);
      return undefined;
    }
    const amount = Math.round(Number(a.amount));
    if (!Number.isFinite(amount) || amount === 0 || amount < -9999 || amount > 9999) {
      errors.push(
        `事件「${id}」给的金币要在 -9999~9999 之间且不能是 0（现在 ${String(a.amount)}）；负数表示扣`,
      );
      return undefined;
    }
    return { kind: 'gold', seat, amount };
  }

  if (kind === 'damage') {
    const zone = normZone(a.zone, `事件「${id}」的伤害区域`, map, errors);
    if (!zone) return undefined;
    const targets = a.targets;
    if (targets !== undefined && targets !== 'units' && targets !== 'cities' && targets !== 'both') {
      errors.push(`事件「${id}」的伤害目标应为单位、城墙或两者`);
      return undefined;
    }
    const amount = Math.round(Number(a.amount));
    if (!Number.isFinite(amount) || amount < 1 || amount > 9999) {
      errors.push(`事件「${id}」的伤害值要在 1~9999（现在 ${String(a.amount)}）`);
      return undefined;
    }
    let times: number | undefined;
    if (a.times !== undefined) {
      times = Math.round(Number(a.times));
      if (!Number.isFinite(times) || times < 1 || times > 20) {
        errors.push(`事件「${id}」的伤害段数要在 1~20（现在 ${String(a.times)}）`);
        return undefined;
      }
    }
    let owner: PlayerId | undefined;
    if (a.owner !== undefined && a.owner !== '') {
      const seat = String(a.owner).toUpperCase() as PlayerId;
      if (!seated.includes(seat)) {
        errors.push(`事件「${id}」的伤害只打「${String(a.owner)}」，但这一关只坐 ${seated.join(' / ')}`);
        return undefined;
      }
      owner = seat;
    }
    return {
      kind: 'damage',
      zone,
      amount,
      ...(targets === 'cities' || targets === 'both' ? { targets } : {}),
      ...(a.ignoreArmor === true ? { ignoreArmor: true } : {}),
      // 1 段是默认值，不写进 JSON
      ...(times !== undefined && times !== 1 ? { times } : {}),
      ...(owner ? { owner } : {}),
    };
  }

  if (kind === 'win') {
    const seat = String(a.seat ?? '').toUpperCase() as PlayerId;
    if (!seated.includes(seat)) {
      errors.push(`事件「${id}」判胜利的那一方是「${String(a.seat)}」，但这一关只坐 ${seated.join(' / ')}`);
      return undefined;
    }
    return { kind: 'win', seat };
  }

  errors.push(
    `事件「${id}」里有个不认识的动作「${kind}」（只能是 spawn / say / doctrine / deploy / terrain / reveal / gold / win / branch / damage）`,
  );
  return undefined;
}

/**
 * 把动作树拍平（分支递归展开）。
 *
 * 校验和界面里有十来处"这一关有没有某类动作"的检查，它们不关心层级，
 * 只想知道"有没有"。树化之后这些地方统一走这个函数，别各写一份递归。
 */
export function flattenDo(list: LevelDo[]): LevelDo[] {
  const out: LevelDo[] = [];
  for (const act of list) {
    out.push(act);
    if (act.kind === 'branch') out.push(...flattenDo(act.then), ...flattenDo(act.else ?? []));
  }
  return out;
}

/**
 * 校验"几家、谁托管、多出来的城在哪"。
 *
 * 三条都是**会造出坏局面**的：
 *   · 第三席没有城 → 它第一回合就被判出局，玩家看到的是"三家局里只有两家在打"；
 *   · AI 席位写成没坐人的席位（三家局里写 D）→ 电脑控制一个不存在的敌人；
 *   · 城叠在一起或者伸出棋盘 → 建局时那一格有两个城，规则层从没设计过这种局面。
 */
function normalizeSeats(
  raw: unknown,
  map: FixedMap,
  errors: string[],
): LevelSeats | undefined {
  if (raw === undefined || raw === null) return undefined;
  const obj = raw as Partial<LevelSeats> & Record<string, unknown>;

  const count = Math.round(Number(obj.count));
  if (!(count >= 2 && count <= 6)) {
    errors.push(`关卡有几家（seats.count）只能是 2~6，现在是 ${String(obj.count)}`);
    return undefined;
  }
  const seated = SEAT_ORDER.slice(0, count) as readonly PlayerId[];

  /*
   * 无城席位（`cityless`）。
   *
   * 两道判断：① 只能是这一局坐人的席位；② 不能和城位同时存在——
   * 两边都写是自相矛盾的配置，静默取一个会让作者查半天。
   */
  const cityless: PlayerId[] = [];
  for (const p of Array.isArray(obj.cityless) ? obj.cityless : []) {
    const seat = String(p).toUpperCase() as PlayerId;
    if (!SEAT_ORDER.includes(seat as 'A' | 'B' | ExtraSeat)) {
      errors.push(`「没有城」的席位「${String(p)}」不是有效席位（只能是 A~F）`);
      continue;
    }
    if (!seated.includes(seat)) {
      errors.push(`「没有城」的席位「${seat}」这一局没坐人（这一关只有 ${seated.join(' / ')} 家）`);
      continue;
    }
    if (!cityless.includes(seat)) cityless.push(seat);
  }
  for (const seat of cityless) {
    const own = [
      ...(seat === 'A' ? map.citiesA : seat === 'B' ? map.citiesB : []),
      ...(((obj.cities ?? {}) as Partial<Record<ExtraSeat, MapPoint[]>>)[seat as ExtraSeat] ?? []),
    ];
    if (own.length > 0) {
      errors.push(
        `第 ${seat} 家同时被标成「没有城」又有 ${own.length} 座城位：这两件事只能选一个（想让它没城就把城位删掉）`,
      );
    }
  }

  /*
   * 同盟。三条都是"写错就会造出坏局面"的：
   *   · 某个坐人的席位**没进任何队**：它默认和所有人敌对，作者以为它在队里；
   *   · 同一席位出现在两个队：敌我关系直接自相矛盾；
   *   · 只有一个队：那就没有敌人了，第一帧就"全队胜利"。
   */
  let teams: PlayerId[][] | undefined;
  if (Array.isArray(obj.teams) && obj.teams.length > 0) {
    const out: PlayerId[][] = [];
    const seen = new Map<PlayerId, number>();
    for (const [gi, raw] of obj.teams.entries()) {
      const group: PlayerId[] = [];
      for (const p of Array.isArray(raw) ? raw : []) {
        const seat = String(p).toUpperCase() as PlayerId;
        if (!SEAT_ORDER.includes(seat as 'A' | 'B' | ExtraSeat)) {
          errors.push(`同盟第 ${gi + 1} 队里有「${String(p)}」，不是有效席位（只能是 A~F）`);
          continue;
        }
        if (!seated.includes(seat)) {
          errors.push(`同盟第 ${gi + 1} 队里有「${seat}」，但这一局没坐这一家`);
          continue;
        }
        if (seen.has(seat)) {
          errors.push(`第 ${seat} 家同时出现在同盟第 ${seen.get(seat)! + 1} 队和第 ${gi + 1} 队：一家只能在一个队里`);
          continue;
        }
        seen.set(seat, gi);
        if (!group.includes(seat)) group.push(seat);
      }
      if (group.length > 0) out.push(group);
    }
    const missing = seated.filter((p) => !seen.has(p));
    if (missing.length > 0) {
      errors.push(`同盟里漏了 ${missing.join(' / ')}：写了 teams 就要把每个坐人的席位都放进某一队`);
    }
    if (out.length < 2) {
      errors.push('同盟至少要两个队（只有一个队就没有敌人了）');
    }
    if (out.length >= 2) teams = out;
  }

  const aiRaw = Array.isArray(obj.ai) ? obj.ai : [];
  const ai: PlayerId[] = [];
  for (const p of aiRaw) {
    const seat = String(p).toUpperCase() as PlayerId;
    if (!SEAT_ORDER.includes(seat as 'A' | 'B' | ExtraSeat)) {
      errors.push(`AI 席位「${String(p)}」不是有效席位（只能是 A/B/C/D）`);
      continue;
    }
    if (!seated.includes(seat)) {
      errors.push(`AI 席位「${seat}」这一局没坐人（这一关只有 ${seated.join(' / ')} 三家）`);
      continue;
    }
    if (!ai.includes(seat)) ai.push(seat);
  }

  const cities: Partial<Record<ExtraSeat, MapPoint[]>> = {};
  const extraSeats = seated.slice(2) as Array<ExtraSeat>;
  const rawCities = (obj.cities ?? {}) as Partial<Record<ExtraSeat, unknown>>;
  /** 已经占掉的城位：地图自带的 A/B 也进来，防止第三家的城压在别人的城上 */
  const taken: MapPoint[] = [...map.citiesA, ...map.citiesB];
  const overlaps = (p: MapPoint): boolean =>
    // 城的边长可能被「城郭」抬到 3，但校验只保证 2×2 放得下（和 validateFixedMap 同一口径）
    taken.some((q) => Math.abs(q.x - p.x) < 2 && Math.abs(q.y - p.y) < 2);

  for (const p of extraSeats) {
    const list = rawCities[p];
    const pts: MapPoint[] = Array.isArray(list)
      ? list
          .map((c) => ({ x: Math.round(Number((c as MapPoint)?.x)), y: Math.round(Number((c as MapPoint)?.y)) }))
          .filter((c) => Number.isFinite(c.x) && Number.isFinite(c.y))
      : [];
    /*
     * 「没有城」的席位（合作关里靠事件刷兵的邪龙军团）**故意**没有城。
     * 以前这里一刀切要求第三/第四家必须有城，于是 cityless 只能用在两家局
     * （护送关的 A 走的是 citiesA 为空那条路）——三家局的"无城敌人"根本写不出来。
     */
    if (cityless.includes(p)) {
      if (pts.length > 0) {
        errors.push(`第 ${p} 家既标了「没有城」，又在 seats.cities.${p} 里写了城位：二选一`);
      }
      continue;
    }
    if (pts.length === 0) {
      errors.push(`第 ${p} 家没有城：这一关是 ${count} 家局，必须在 seats.cities.${p} 里给它一座城`);
      continue;
    }
    if (pts.length > 8) errors.push(`第 ${p} 家的城太多（最多 8 座）`);
    for (const c of pts) {
      if (c.x < 0 || c.y < 0 || c.x + 2 > map.w || c.y + 2 > map.h) {
        errors.push(`第 ${p} 家的城 (${c.x}, ${c.y}) 超出棋盘：2×2 的城左上角最多到 ${map.w - 2}, ${map.h - 2}`);
        break;
      }
      if (overlaps(c)) {
        errors.push(`第 ${p} 家的城 (${c.x}, ${c.y}) 和别的城叠在一起了`);
        break;
      }
      taken.push(c);
    }
    cities[p] = pts;
  }

  /*
   * 逐席的开局时代（只有"晚到的一家"会用）。
   *
   * 必须在这里过一遍再带出去：`validateLevel` 返回的是一份**重新拼的对象**，
   * 不在这里收，`cityEra` 就在校验那一步丢了——表现是"第三方进城还是青铜"，
   * 而关卡里明明写的是铁器，查半天查不出原因。
   */
  const rawCityEra = (obj.cityEra ?? {}) as Partial<Record<PlayerId, unknown>>;
  const cityEra: Partial<Record<PlayerId, number>> = {};
  for (const [rawSeat, rawEra] of Object.entries(rawCityEra)) {
    const seat = String(rawSeat).toUpperCase() as PlayerId;
    if (!seated.includes(seat)) {
      errors.push(`第 ${seat} 家的开局时代写了，但这一关没这一家`);
      continue;
    }
    const era = Math.round(Number(rawEra));
    if (!Number.isFinite(era) || era < 1 || era > ERAS.length) {
      errors.push(`第 ${seat} 家的开局时代要落在 1~${ERAS.length}（现在 ${String(rawEra)}）`);
      continue;
    }
    cityEra[seat] = era;
  }

  /*
   * 未登场的席位：必须是这一局坐人的。
   * 它有没有城由下面的 extraSeats 那段管（C/D 必须有 seats.cities，A/B 用地图的）。
   */
  const hidden: PlayerId[] = [];
  for (const raw of Array.isArray(obj.hidden) ? obj.hidden : []) {
    const seat = String(raw).toUpperCase() as PlayerId;
    if (!SEAT_ORDER.includes(seat as 'A' | 'B' | ExtraSeat)) {
      errors.push(`未登场的席位「${String(raw)}」不是 A/B/C/D`);
      continue;
    }
    if (!seated.includes(seat)) {
      errors.push(`第 ${seat} 家被写成未登场，但这一关只坐 ${seated.join(' / ')}`);
      continue;
    }
    if (!hidden.includes(seat)) hidden.push(seat);
  }

  return {
    count: count as 2 | 3 | 4,
    ...(Object.keys(cities).length > 0 ? { cities } : {}),
    ...(cityless.length > 0 ? { cityless } : {}),
    ...(teams ? { teams } : {}),
    ai,
    ...(hidden.length > 0 ? { hidden } : {}),
    ...(Object.keys(cityEra).length > 0 ? { cityEra } : {}),
  };
}
