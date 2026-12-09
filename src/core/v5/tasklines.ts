/**
 * **任务线层**：只产"几条线的清单"，不产"这一手做什么"。
 *
 * 方案：`docs/PLAN-V5-2-2026-12-09.md`。施工：同文档上半部分。
 *
 * ── 这一层要解决什么 ────────────────────────────────────────
 *
 * 前三代（v1/v2/v3）和 v4 都把两件事混在同一段代码里：
 *   · **该干什么**（几条、几个手才变一次）；
 *   · **这一格怎么走**（上千、每回合都要算）。
 *
 * 混在一起的结果是：加一条新线要改主流程（v4 的 `decide.ts` 是一串 if，
 * 第一个命中就 return），而且"判断顺序"悄悄变成了"优先级"，
 * 改一下 if 的顺序就改了行为。
 *
 * 这一层**只回答前面那半截**，输出是一个数组。没有 if 链，没有 return。
 *
 * ── 这条线是什么形状 ────────────────────────────────────────
 *
 * 每条线只有六个字段，**只准记两样"跨手的东西"**（`since` / `untilTurn`）：
 *
 *     { id, kind, target, want, since, untilTurn, priority }
 *
 * **不许**往里放理由、放中间量、放"已经花掉多少"。
 * v3 的 `econUntil` 就是因为塞了中间量，最后烂成没人读的字段。
 *
 * ── 三条不做的事（用户 2026-12-09 14:14 定）────────────────
 *
 *   · **骚扰不做**——复杂行为，五道甲类题也没考它；
 *   · **不分配配额**——只交清单，处置层自己决定派谁（这一版是实验）；
 *   · **优先级用固定顺序**——以后要改成算出来的，所以只允许出现在一个函数里。
 */
import type { City, GameState } from '../types.ts';
import type { World } from './world.ts';

/** 任务线的种类。**没有 `harass`**——用户 14:14 决定这一版先不做。 */
export type LineKind = 'develop' | 'push' | 'defend';

/**
 * 一条任务线。
 *
 * 字段只有七个，**每个都必须能一眼看懂**：
 *   · `id` 天然唯一（类型 + 目标），所以同一座城不会开出两条一样的线；
 *   · `want` 是**人数**，不是"战力"、不是"金币"；
 *   · `since` / `untilTurn` 是这条线唯一的两个跨手记忆。
 */
export interface TaskLine {
  /** 类型 + 目标，例如 `push:b`、`defend:a`、`develop:a` */
  readonly id: string;
  readonly kind: LineKind;
  /** 哪座城。`develop` 也指定一座（升级是按城记的） */
  readonly target: City;
  /*
   * ⚠️ **这里没有 `want`**（2026-12-09 14:28 用户定：want 丢到处置层）。
   *
   * 原来有个 `want: number`（"这条线想要几个人"），但三种线的含义根本不一样：
   *   · `push` 要的是"打下这座城要几个人"（未来）；
   *   · `defend` 要的是"组织守军还要几手"（还是个手数，不是人数）；
   *   · `develop` 要的是"该招几个经济兵"——**这个数人根本不这么想**。
   *
   * 用户原话："人来决策不会限制自己的经济兵上限的，如果可能会把'安全区'内的
   * 格子尽可能用上……显然没有任何一个ai会算哪些格子是安全的。"
   *
   * 所以"要几个人"不是一条线该记的事，它取决于**当下有多少钱、多少兵、
   * 多少格**——那是处置层每一手现算的（海量判断）。
   */
  /** 第几手立起来的 */
  readonly since: number;
  /** 管到第几手。**到点就重算，不许"一直有效"** */
  readonly untilTurn: number;
  /** 谁先拿人。**只有 `priorityOf` 能填它**（见下面那个函数） */
  readonly priority: number;
}

/**
 * **唯一允许写"谁优先"的地方**。
 *
 * 用户 2026-12-09 14:14：**"先用固定顺序，但是以后肯定是需要经过数学计算后才排出优先级来。"**
 *
 * 所以这一版写死，但**只写在这里**。以后换成算式时（比如按"还剩几手来不及"算），
 * 改这一个函数就行；如果别处也写了"守优先"，换的时候会漏。
 *
 * 顺序依据 `PLAN-V5` §4.1（用户定的默认）：**守 > 攻 > 发展**。
 * 注意它只是默认值，不是铁律——三条换序判据留给 V5-3（资源层）。
 */
export function priorityOf(kind: LineKind): number {
  switch (kind) {
    case 'defend':
      return 0;
    case 'push':
      return 1;
    case 'develop':
      return 2;
  }
}

/**
 * 一条线管几个手。
 *
 * 为什么要有期限：**没有期限的线会悄悄变成常数**。v4 的 `Decision.untilTurn`
 * 就是这个教训（注释里明写"不许一直有效"）。
 *
 * 三个数怎么定的：
 *   · `defend` 短——守城是应急，敌情变得快；
 *   · `push` 长——打到城下要好几手；
 *   · `develop` 最长——发展本来就是按代算的。
 */
const LINE_SPAN: Record<LineKind, number> = {
  defend: 4,
  push: 8,
  develop: 10,
};

/** 立线的上下文：只带事实层和"这是第几手" */
export interface MakeLinesInput {
  s: GameState;
  world: World;
}

/**
 * **产出线清单**。
 *
 * ── 它怎么决定开几条线 ──────────────────────────────────────
 *
 * 三个来源，**互不排斥**（这就是"并行"的意思）：
 *
 *   ① **每座我方城**开一条 `develop`——发展是按城开的（"升级哪座城"在 v4 里
 *      就是一个独立承诺 `eraPlan`，它已经是按城记的）；
 *   ② **每座"该守"的城**开一条 `defend`——判据是事实层的 `roleOf` /
 *      `cityStand`，不是"我觉得该守"；
 *   ③ **每座敌城**开一条 `push`——前提是有能打的兵、且这条路没判死。
 *
 * **不设数量上限。** v3 已经删过三个"帽"（`maxUnits`、每城 2 个经济兵、
 * `maxSquads`），删完之后全量反而更好。数量上限是 v1 自戴的帽子，不是游戏规则。
 *
 * ── 这一版明确不做的判断（留给谁）─────────────────────────
 *
 *   · "这条路在赚还是亏"（`lineLedger`）——它要读跨手账本，属于资源层（V5-3）；
 *   · "两座城同时被压先救哪座"——资源层的事，这里两条 `defend` 都开出来。
 */
export function makeLines({ s, world }: MakeLinesInput): TaskLine[] {
  const lines: TaskLine[] = [];
  const until = (kind: LineKind): number => s.turn + LINE_SPAN[kind];

  /* ── ① 发展：每座我方城一条 ─────────────────────────── */
  /*
   * `want` = 这座城还能站几个经济兵（空岗数）。
   *
   * 为什么用空岗数而不是"经济兵总名额"：经济兵只在**自己城的空岗**上产出，
   * 岗位满了再派人是白派。`econSpots()` 已经把这些算好了（含"城格只派给
   * 城里产出最高的兵种"那条规则）。
   */
  const spots = world.econSpots();
  for (const city of world.myCities) {
    /* 一个岗都没有也不开线——开出来只会占着"发展"这个名字 */
    if (!spots.some((sp) => sp.cityId === city.id)) continue;
    lines.push({
      id: `develop:${city.id}`,
      kind: 'develop',
      target: city,
      since: s.turn,
      untilTurn: until('develop'),
      priority: priorityOf('develop'),
    });
  }

  /* ── ② 守城：每座"该守"的城一条 ─────────────────────── */
  /*
   * 什么算"该守"：**敌人够得着，且撑不住**。两个条件都从事实层读：
   *
   *   · `cityStand(city).rounds` —— 按现在这股火力还能撑几轮；
   *   · `cityStand(city).threats` —— 有几个敌人的伤害真的落得到城上。
   *
   * `rounds === Infinity` 就是"撑得住，不用派人"（`PLAN-V5` §4.2 判据 A 的正面）。
   * 这一条**只决定开不开线**，不决定派几个人——那是资源层的事。
   */
  for (const city of world.myCities) {
    const stand = world.cityStand(city);
    if (stand.rounds === Infinity) continue; /* 撑得住，不占人 */
    if (stand.threats <= 0) continue; /* 没人打得到它 */
    /*
     * `want` 用 `alertNeed`：它是"组织守军还要几手"，不是人数。
     *
     * ⚠️ **这里有一个要交代的折算**（见施工文档"已知的坑 ①"）：
     * `alertNeed` 给的是手数，线清单要的是人数。这一版先粗略折成
     * "每手能补 1 个兵"，也就是 `手数` 本身当人数用。
     *
     * **这个折法是可疑的**，但它只是线清单的一个"想要"数，
     * 不分配配额时不会直接决定派几个人。等 V5-3 有了资源层再一起改。
     */
    lines.push({
      id: `defend:${city.id}`,
      kind: 'defend',
      target: city,
      since: s.turn,
      untilTurn: until('defend'),
      priority: priorityOf('defend'),
    });
  }

  /* ── ③ 攻城：每座敌城一条 ───────────────────────────── */
  /*
   * 前提：**手上至少有一个战斗兵**。
   *
   * 这不是"兵力比"门槛，是"没有兵就没法开线"。
   * v4 原来想写 2，实测不行（那道题场上只有 1 个兵、敌人看不见，
   * 下限写 2 就永远不打、发展期被经济兵吃满）。
   *
   * `want` 用 `killOneNeed`（刚挪进事实层的那个）：打死场上最厚的敌人要几个人。
   * 它是"要几个人"，不是"攒到几个才出发"——这一版不分配配额。
   */
  if (world.myCombat.length >= 1) {
    for (const foe of world.foeCities) {
      lines.push({
        id: `push:${foe.id}`,
        kind: 'push',
        target: foe,
        since: s.turn,
        untilTurn: until('push'),
        priority: priorityOf('push'),
      });
    }
  }

  /* 排序只为"打印好看"和"处置层按顺序看"；**不是配额分配** */
  return lines.sort((a, b) => a.priority - b.priority || (a.id < b.id ? -1 : 1));
}
