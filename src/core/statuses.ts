/**
 * 状态注册表：**扩展包也能用的那一层**。
 *
 * ── 为什么单独一个文件（2026-11-13）──────────────────────────
 *
 * 以前 `STATUS_REGISTRY` 和 `registerStatus` 都长在 `rules.ts` 里。可扩展包
 * **不能** import rules（rules → expansions → 扩展 → rules 是运行时环，
 * 见 ability-hooks.ts 顶部那三条纪律）。于是"状态"这条机制名义上对外开放、
 * 实际只有核心自己能注册：中毒、灼烧、诅咒这些实质上是奇想包的内容，
 * 只能写死在核心，关掉奇想之后它们还在，成为一批"没人用的核心代码"。
 *
 * 现在把注册表下沉到这一层：rules 从这里取，各个扩展也从这里取。
 *
 * 依赖方向是死的：`statuses.ts → types.ts`。
 * **本文件不许 import rules.ts，也不许 import 任何 -packs.ts。**
 *
 * ── 状态是什么、不是什么 ──────────────────────────────────
 *
 * 状态是"挂在单位身上的一个计数器 + 几条修正"：
 *   · `onTurnStart` 每回合结算一次（掉血、回血、写战报）；
 *   · `modifyMove/Armor/Atk/Vision` 在算属性时插一脚。
 *
 * 它**不负责**伤害公式，也不该自己改 `unit.hp`——扣血一律调
 * `StatusTickCtx.hurt`，那条路会走统一出口（转移、受伤钩子、清场）。
 */
import type { GameState, Unit } from './types.ts';

/**
 * 核心的"带 `GameState` 的贴状态函数"，由 `rules.ts` 在加载时注入。
 *
 * ── 为什么要绕这一圈（2026-12-04 T3 第 3 步）──────────────────────
 *
 * 修真包的 `applySpellState`（`cultivation/spell-statuses.ts`）是那个包**所有法术
 * 挂状态的唯一出口**。它以前自己 `u.status[id] = ...`，**绕开了免疫**——
 * 于是"身上挂着诸邪辟易的修士照样能被法术贴上定身/麻痹"。
 *
 * 要修就得让它走核心的 `putStatusOn`。可它在扩展侧，**不能** import `rules.ts`
 * （`rules → 扩展 → rules` 是运行时环），也没有 `c.api`。
 *
 * 于是口子开在这里：本文件是扩展和核心**都合法 import** 的那一层。
 * `rules.ts` 加载时调 `registerPutStatusImpl` 把自己的实现塞进来，
 * 扩展那边调 `putStatusFromExtension` 去用。
 *
 * ⚠️ **不要改成"没注入就自己直写 `u.status`"的兜底**。那正是这次要治的病：
 * 兜底一旦存在，下一个扩展就会用它，然后免疫又变成"看谁在贴"。
 */
let putStatusImpl:
  | ((s: GameState, target: Unit, key: string, turns: number, source?: Unit, sourceAbility?: string) => boolean)
  | null = null;

/** 由 `rules.ts` 在加载时调用（全仓库只有这一处调用点） */
export function registerPutStatusImpl(
  impl: (s: GameState, target: Unit, key: string, turns: number, source?: Unit, sourceAbility?: string) => boolean,
): void {
  putStatusImpl = impl;
}

/**
 * 给扩展的工具函数用的贴状态入口：带 `GameState`，走核心统一门。
 *
 * 和 `AbilityApi.putStatus` 的区别只有一个：那个是塞进能力钩子上下文里的
 * （`c.api`），这个是给**手里只有单位和 state** 的普通函数用的。
 * 两者最终都落到 `putStatusOn`，**不许各自再写一份判断**。
 */
export function putStatusFromExtension(
  s: GameState,
  target: Unit,
  key: string,
  turns: number,
  source?: Unit,
  sourceAbility?: string,
): boolean {
  if (!putStatusImpl) {
    throw new Error(
      'putStatusFromExtension 还没接上：rules.ts 加载时会调 registerPutStatusImpl。'
      + '走到这里说明有文件在 import 顺序上跑到了 rules 之前。',
    );
  }
  return putStatusImpl(s, target, key, turns, source, sourceAbility);
}

/**
 * 状态结算时的上下文。
 *
 * 为什么给一个 `hurt` 而不是让状态自己 `u.hp -= n`：状态掉血也是"扣血"，
 * 得走统一出口（伤害转移、受伤钩子、致死清场都挂在那一处）。但它同时是
 * **内生损耗**——中毒不该被守御阵挡下来，也不该触发"挨打反击"。
 * 这条语义只有一处定义（`hurtUnit` 的 `attrition`），状态这边只管调用。
 *
 * 换句话说：谁写状态、谁都不用再想"要不要减甲、要不要转移"。
 */
export interface StatusTickCtx {
  state: GameState;
  unit: Unit;
  /** 这个状态现在的层数 / 剩余回合 */
  val: number;
  /**
   * 扣血（内生损耗：不吃护甲、不转移、不触发受伤钩子）。
   *
   * **不写战报**：`onTurnStart` 返回的那行字符串才是战报。
   * 这里也写一遍的话，一条「中毒掉 6 点」会在日志里出现两次。
   * 返回实际扣掉的血（可能为 0）。
   */
  hurt(amount: number): number;
  /**
   * 物理伤害（走护甲）：2026-12-17 加，给「衰朽」用（作者：每回合受 10% 最大生命物理伤、走护甲）。
   * 和 hurt 的区别：hurt 不吃护甲（内生损耗）；hurtPhysical 走护甲（`raw - 护甲`）。
   * 返回实际扣掉的血（可能为 0）。
   */
  hurtPhysical(amount: number): number;
  /**
   * 这个状态自己的显示名：状态掉血时核心自动带上「来源名」= 状态名
   * （灼烧、中毒、腐烂、衰朽……），渡劫者按「名字里含雷/电」判。不写 = 没名字。
   */
  statusName?: string;
  /** 这个单位此刻的生命上限（含境界加成、衰老等修正） */
  maxHpOf(unit: Unit): number;
  /** 兵种定义（状态要写"谁中毒了"，就得拿得到名字） */
  /**
   * 查兵种定义（只给状态系统要用的那几样）。
   *
   * `weakOf` 是**函数**而不是 `weak` 字段：2026-12-05 把弱点搬进了
   * `traits['fantasy-core:weak']`，这里再暴露 `weak?:` 就等于让状态系统
   * 认识核心的老字段——状态系统本来就不该认识魔法。
   */
  utypeOf(typeId: string): {
    name: string;
    armor?: number;
    weakOf: () => Partial<Record<string, number>>;
  };
}

export interface StatusDef {
  id: string;
  name: string;
  summary: string;

  // ══════════════════════════════════════════════════════════════════
  // 以下字段是 2026-12-04「状态系统并表」第 0 步加进来的**结构**。
  //
  // ⚠️ 第 0 步只声明字段，**没有任何一处逻辑读它们**。
  //   行为与加字段之前完全一致。真正的接线在后面几步：
  //   · 第 1 步：17 条状态逐条填上；
  //   · 第 2 步：按来源合并注册；
  //   · 第 4 步：`order` 接进排序（面板与结算共用）；
  //   · 第 5~7 步：把 `buff` / `heroBuff` / `custom.spellBuff` 搬进来。
  //
  //   **别在别的步里偷偷读这些字段**——那会让"哪一步改了行为"查不清。
  // ══════════════════════════════════════════════════════════════════

  /**
   * 方向：负面 / 正面 / 中性。
   *
   * 为什么不用一个数字表达（老的 `debuffTier` 就是那样）：
   * 一个数只能表达"多强"，表达不了"对谁好"。而实际上有一批状态
   * **同时有好坏两面**（仙帝凝视：境界 +1，三回合后必死），
   * 还有一个数根本归不进去的（张冠李戴：替身替我挨打）。
   *
   * 用户 2026-12-04 定：**混合体一律算 `neutral`**。
   * 后果：`neutral` 不参与等级免疫（"免疫三级负面"挡不住仙帝凝视）。
   * 这是有意的，要写进规则书。
   */
  polarity?: 'debuff' | 'buff' | 'neutral';

  /**
   * 强度。**只在同一 `polarity` 内比较。**
   *
   *   · debuff：1 = 基础（中毒/灼烧/减速/诅咒），2 = 强效（咒缚/迟缓/熔甲/虚弱），
   *     3 = 绝杀类（仙帝凝视本来就是 neutral，这里只留位置）；
   *   · buff / neutral：目前没有免疫机制读它，填 1 即可。
   *
   * 2026-12-04（T3 第 5 步）：旧的 `debuffTier` 字段已删。它只给 7 条状态填了值，
   * 而免疫读的是 `tier`——两边一分家就会出现「沉默明明是一级负面、免疫却挡不住」。
   * 现在**只有 `tier` 一份**，改值只改这里。
   */
  tier?: number;

  /**
   * 这条状态来自哪个扩展包（核心写 `'core'`）。
   *
   * 用途有两个：
   *   1. 规则书 / 面板按来源分组；
   *   2. **读旧存档时**，状态 id 查不到注册表，靠它给出"这条是哪来的"提示。
   *
   * 为什么要有它：注册是**全量**的（不看这一局勾了哪些扩展），
   * 和 `abilities` / `marks` 同一个理由——自定义兵种勾了「淬毒」，
   * 在没开奇想包的局里也要生效。既然全量注册，就需要一个字段记住"它是谁的"。
   */
  from?: string;

  /**
   * 结算先后，**小的先算**。数字风格照抄 `ability-hooks.ts` 的 `DAMAGE_STAGE`
   * （100/200/300…，中间留空槽给以后插）。
   *
   * 为什么需要：现在面板（`rules.ts:2656`）和结算（`rules.ts:3629`）改护甲时
   * 都是**遍历对象键序**——两条状态同时改护甲，最终结果取决于谁先被写进对象。
   * 那是一个隐藏的不确定性。第 4 步把它换成显式排序。
   *
   * 现在 `rules.ts` 的 `STATUS_ORDER` 那 7 条字符串顺序，到时候原样搬成数字。
   */
  order?: number;

  /**
   * 面板上显示的那行字。**不写就显示「名称 N 回合」。**
   *
   * 为什么必须是函数：灼烧的值是**层数**，玩家必须看到「灼烧 3 层」，
   * 而不是「灼烧 3 回合」。固定字符串做不到这件事。
   * 以前这段判断硬写在 `ui/panel.ts` 里（"burn 是层数，其余是回合"），
   * 并表后挪回状态自己身上。
   */
  label?: (val: number) => string;

  /**
   * 悬停时的详细说明：**这条状态到底改了单位什么**。
   *
   * 2026-12-04 第 8 步补。没有它，面板只能显示「圣旗 2 回合」，
   * 悬停看到的是 `summary` 那句静态文案（"护甲、魔抗提升"），
   * 玩家永远不知道这次加的是 3 点还是 5 点——而圣旗的加值由技能参数决定，
   * 每次可能都不一样。
   *
   * 参数 `data` 是这条状态在**这个单位**身上携带的数据（`statusData[状态id]`），
   * 可能是 undefined（比如读了一份只存了回合数的旧存档）。实现必须容忍它。
   *
   * 返回 undefined 表示"没有更详细的可说"，面板会退回 `summary`。
   */
  detail?: (val: number, data: unknown) => string | undefined;

  /**
   * 同一个状态再贴一次时怎么合并。参数是"现在的值"和"这次要贴的值"。
   *
   * 不写＝**取大的那个**（老的 `putStatusOn` 就是这么做的：已有 >= 新的就忽略）。
   * 灼烧在这里自己 +1 层（有上限），因为它的值是层数不是回合数。
   *
   * 层数逻辑**不进 `StatusDef` 开专用字段**（用户 2026-12-04 定）：
   * 全仓库只有 `burn` 一条用层数，为它开 `stackLimit` 不划算，
   * 让它自己在这个回调里维护。
   */
  onRepeat?: (cur: number, incoming: number) => number;

  /** 累加状态的上限，按回合计时的状态不需要声明。@deprecated 见 `onRepeat` */
  stackLimit?: number;

  /**
   * 回合开始时的结算（比如掉血、回血）。
   * 返回字符串则写入战报，返回 null 表示不写。
   * 要扣血就调 `c.hurt(...)`，别自己改 `unit.hp`。
   */
  onTurnStart?: (c: StatusTickCtx) => string | null;

  /**
   * 状态从层数 1 **减到 0（被引擎删掉）之前**的钩子。
   *
   * 在 `tickStatuses` 的第 2 步（所有状态 −1）**之前**问：这一条马上要归零。
   * 返回 `'doom'` = 把这个单位判死（`hp` 置 0，写「已寿尽」由状态自己定），
   * 由核心把 `c.unit.hp = 0` 并写战报、`sweepDead` 走以前的死亡流程。
   *
   * 这样核心**不用认识**「天人五衰」这种具体状态（也不用写扩展的键名）：
   * 判死规则由状态自己声明（修真包的 `heavenly-decay` 返回 `'doom'`）。
   */
  onExpire?: (c: StatusTickCtx) => 'doom' | null;

  /**
   * **不衰减**（占据面具「腐烂」用）：引擎回合末的状态 −1 跳过它。
   *
   * 这一条专门给「戴上就一直挂着、靠别的手段才消」的状态用（腐烂挂上 1 层后
   * 永远不会自己到 0）：`tickStatuses` 的递减循环、以及「1 → 0 到期前 `onExpire`」
   * 都会跳过带这个标志的状态。层数怎么加、怎么删由状态/能力自己管。
   */
  noDecay?: boolean;

  /** 修正移动力 */
  modifyMove?: (s: GameState, u: Unit, val: number, move: number) => number;

  /**
   * **完全封住移动**（2026-12-03，回轨充能用）。
   *
   * 和 `modifyMove: () => 0` 的区别：那个会被 `movePower` 的"保底 1"抬回去
   * （保底是给减速类状态准备的，不能让减速把人封死）。
   * 这里要的是**真的动不了**，所以单独开一个语义明确的开关。
   *
   * 读的地方只有 `movePower` 一处——和 `moveSpent` 归零走同一个出口。
   */
  locksMove?: boolean;

  /** 修正护甲 */
  modifyArmor?: (s: GameState, u: Unit, val: number, armor: number) => number;

  /** 修正攻击力（可以留给未来的面板和使用，目前先挂着） */
  modifyAtk?: (s: GameState, u: Unit, val: number, atk: number) => number;
  /** 临时改变上限，与永久成长和装备分开。进出状态的当前生命由状态来源维护。 */
  modifyMaxHp?: (s: GameState, u: Unit, val: number, hp: number) => number;

  /**
   * 修正射程。
   *
   * 2026-12-04 状态并表 第 3 步新接。以前这个能力只有 `heroBuff.range`
   * 有（投斧把 1 拉成 3），状态做不到——所以"法术加成射程"只能绕道
   * `custom.spellBuff`。接上之后状态能直接说"我的射程 +1"。
   *
   * 调用点在 `effectiveRange()`（结算）和 `effectiveStats()`（面板），
   * 两处都必须在扩展钩子**之前**：场地条件（浓雾、暴雨）该对任何来源
   * 的射程一视同仁，包括状态给的。
   */
  modifyRange?: (s: GameState, u: Unit, val: number, range: number) => number;

  /**
   * 修正攻击次数。
   *
   * 2026-12-04 状态并表 第 3 步新接。扩展那边早就有 `modifyAttacks` 钩子了
   * （修真包的天魔解体用它 +1 次），但状态这一层没有，所以同样只能绕道。
   *
   * 调用点在 `attacksPerTurn()`：**扩展钩子之后**。理由和射程相反——
   * 攻击次数是"这一回合还能出手几次"的最终值，状态的加成就该算在最后。
   */
  modifyAttacks?: (s: GameState, u: Unit, val: number, attacks: number) => number;

  /**
   * 修正溅射半径。
   *
   * 2026-12-04 状态并表 第 6 步补。修真包的「天魔解体大法」要 +1 溅射半径，
   * 而状态这一层没有这个钩子，所以它只能绕道 `statusData`。
   *
   * 调用点：`effectiveStats()`（面板）和溅射结算。和 `modifyRange` 一样，
   * 面板与结算必须同一位置，否则会出现"面板写 2 格、实际炸 1 格"。
   *
   * 返回 0 表示没有溅射（和扩展钩子 `modifySplash` 同一个约定）。
   */
  modifySplash?: (s: GameState, u: Unit, val: number, splash: number) => number;

  /**
   * 修正**打出去/挨到的伤害**（不是攻击力）。
   *
   * 2026-12-04 状态并表 第 7 步补。投斧的"隔远只有六成"就是这个：
   * 它改的是伤害，不是攻击力——写进攻击力会让面板和实战对不上
   * （面板显示攻击力，实战按伤害打折）。
   *
   * 调用点在 `computeDamage()` 的 `DAMAGE_STAGE.rangeMul` 那一段，
   * 和扩展钩子 `modifyDamage` 同一个阶段。
   *
   * ⚠️ 核心不认"这是什么法术"。这个钩子只是"能不能改伤害"，谁用都行。
   */
  modifyDamage?: (s: GameState, u: Unit, val: number, damage: number, distance: number) => number;

  /**
   * 设为 true 时不随回合开始递减消失，常驻直到被显式摘除或单位离场（如航母起飞的「旗舰编队」）。
   */
  persistent?: boolean;

  /**
   * 这条状态会被"免费射击"消耗掉（投斧扔出去之后射程加成该没了）。
   *
   * 2026-12-04 第 7 步。以前这件事写在 `finishStrike` 里，硬删
   * `heroBuff.range` / `heroBuff.rangeMul` 两个具体字段——核心于是
   * 认识"射程加成"是什么形状。搬进状态之后，改成"状态自己声明
   * 它会被免费射击吃掉"，核心只做通用的摘除。
   */
  consumedByFreeShot?: boolean;

  /**
   * 身上有这条状态时，**新的负面状态贴不上来**。
   *
   * 2026-12-04 状态并表 第 11 步。修真包的「诸邪辟易」就是它
   * （"一段时间内免疫减益"）。
   *
   * ── 为什么做成一个字段，而不是让核心问"有没有诸邪辟易" ──────────
   *
   * 以前这件事写在修真包三个函数里（`stunFor` / `rootFor` / `timedStatusFor`），
   * 各自 `if (ignoresDebuffOf(u)) return;`。结果它只挡得住**走那三个函数**的状态：
   * 麻痹、定身、熔甲。中毒、灼烧、减速、诅咒走的是核心的 `putStatusOn`，
   * 一条都挡不住——而说明上写的是"免疫减益"。
   *
   * 现在三个判断全部删掉，只留核心入口这一处。加任何新负面状态都自动被挡，
   * 不用再去每个施加入口补一句。
   */
  blocksDebuffs?: boolean;

  /**
   * 身上有这条状态时，单位**处于隐匿**（不会被敌方看见）。
   *
   * 2026-12-04 删 `heroBuff`（T1）时新接。刺客的「隐匿」技能就是它：
   * 主动藏起来，藏到自己的下个回合开始。
   *
   * ── 为什么它比原来的 `heroBuff.hidden` 好 ──────────────────────
   *
   * · 面板能显示「隐匿 1 回合」——原来玩家只能看到一个小角标，
   *   而那个角标只看"有没有这类能力"，不说"是技能藏的还是地形藏的"；
   * · 和其他隐匿来源统一：能力的 `hidden` 钩子 + 状态，就这两种；
   * · 将来想让"净化"清掉隐匿，改 `polarity` 就行，不用改判断。
   *
   * ⚠️ 它只表示"藏着"，不表示"对所有敌人都藏着"。
   *    贴脸就能看见的规则由 `isHiddenFrom` 照常处理。
   */
  grantsHidden?: boolean;

  /** 修正视野 */
  modifyVision?: (s: GameState, u: Unit, val: number, vision: number) => number;

  /**
   * 这个状态给单位**临时加上的能力标记**（`immuneSplash` / `noCounter` 等）。
   *
   * ── 为什么是"标记列表"而不是一个个具名字段（2026-12-04 修正）────────
   *
   * 第 5 步第一版给 `immuneSplash` 单开了一个布尔字段。用户指出：
   * "免疫溅射的东西好像也不多……有没有更好的处理方法"。
   *
   * 对——`rules.ts` 早就有一张统一的标记表（`hasFlagOn`：`passThrough` /
   * `crossesWater` / `airLayer` / `immuneSplash` / `noCounter`）。
   * 给每个标记都在这里开一个字段，以后想临时给 `noCounter` 又得加一个。
   * 所以这里只开**一个数组字段**，状态说自己加了哪些标记。
   *
   * 读的地方仍然只有 `hasFlagOn` 一处：它先问兵种表和能力，
   * 再问身上有没有状态在贡献这个标记。
   */
  grantsFlags?: ReadonlyArray<'immuneSplash' | 'noCounter' | 'passThrough' | 'crossesWater' | 'airLayer' | 'terrainPhase' | 'amphibious' | 'leapTerrain' | 'blocksVision' | 'reactionShot' | 'carryHold' | 'carryDeck' | 'carrierCapable' | 'carrierDeck' | 'terrainIncome' | 'camp' | 'placement' | 'bridge' | 'navalSurface' | 'navalUnderwater' | 'hero' | 'hatch' | 'fuse' | 'obstacle' | 'decays' | 'swordCultivator' | 'bodyCultivator' | 'bloodCultivator' | 'soulCultivator' | 'mineMountainBonus' | 'produceNear' | 'builder' | 'crush'>;

  /**
   * **状态级的扩展沙盒**——和 `UnitTypeDef.traits` / `TerrainDef.traits` /
   * `ItemDef.traits` 同一个约定：核心**不读、不写、不解释**，只负责透传；键名必须带命名空间。
   *
   * 目前约定：`traits['containment:infoDepth']?: number` —— 这条状态自己的**信息深度**
   * （收容物给人挂上的状态用；比较在收容包的 `statusRemoveGate`）。
   */
  traits?: Record<string, unknown>;

}

/** 全部已注册状态。键就是 `unit.status` 里的那个键 */
export const STATUS_REGISTRY: Record<string, StatusDef> = {};

/**
 * 注册一个状态。
 *
 * 重复注册会当场抛错，而不是覆盖：两个包都想注册「中毒」时，
 * 静默覆盖会让先注册的那个包的行为凭空气消失，查起来比崩一次难得多。
 *
 * ⚠️ 2026-12-04 起新代码**不要直接调它**。状态应该作为 `Expansion.statuses`
 * 声明出来，由 `registerStatuses()` 统一收进来——那样"这条状态属于谁"
 * 是写在数据里的，而不是靠"谁先 import 谁"。
 * 这个函数留着是因为 `registerStatuses` 内部要用它。
 */
export function registerStatus(def: StatusDef): void {
  if (Object.prototype.hasOwnProperty.call(STATUS_REGISTRY, def.id)) {
    throw new Error(`状态「${def.id}」已经注册过了`);
  }
  STATUS_REGISTRY[def.id] = def;
}

/**
 * 批量注册一批状态，并**自动补上 `from`**（如果它自己没写）。
 *
 * `from` 是"这条状态属于哪个扩展包"，用途有两个：
 *   1. 规则书 / 面板按来源分组；
 *   2. 读旧存档时状态 id 查不到，靠它提示"这条是哪来的"。
 *
 * 为什么要在这里补而不是让每个包手写：手写迟早会漏一个，
 * 而"漏了"的表现是规则书里那条状态没有归属，很难注意到。
 * 【2026-12-04 状态并表 第 2 步】
 */
export function registerStatuses(defs: readonly StatusDef[], from: string): void {
  for (const d of defs) {
    registerStatus(d.from ? d : { ...d, from });
  }
}

/**
 * 把一批**已经注册好**的状态挂到某个包名下。
 *
 * 为什么需要这个：状态定义散在各文件里（有的还夹在别的常量中间），
 * 把它们搬进一个数组会让 diff 巨大且容易出错。
 * 所以做法是「定义还在原处、注册还在加载时发生」，
 * 只是在包对象上**声明一次归属**：`statuses: claimStatuses('fantasy', [...ids])`。
 *
 * 它做两件事：给注册表里这些 id 补上 `from`（没写的话），
 * 并返回这些定义本身——这样 `Expansion.statuses` 就是一份真实可查的清单，
 * 规则书和面板可以直接遍历。
 *
 * 找不到某个 id 会当场抛错：说明那个包声称自己有这条状态，
 * 实际却没注册（漏 import 了？），静默留着会让规则书里少一条。
 */
export function claimStatuses(from: string, ids: readonly string[]): StatusDef[] {
  const out: StatusDef[] = [];
  for (const id of ids) {
    const def = STATUS_REGISTRY[id];
    if (!def) {
      throw new Error(`「${from}」声明了状态「${id}」，但它没有注册过`);
    }
    if (!def.from) def.from = from;
    out.push(def);
  }
  return out;
}

export function addStatusLayer(status: NonNullable<Unit['status']>, id: string): number | undefined {
  const limit = STATUS_REGISTRY[id]?.stackLimit;
  const current = status[id] ?? 0;
  if (limit === undefined || current >= limit) return undefined;
  status[id] = current + 1;
  return status[id];
}

/** 身上有哪些状态声明了"会被免费射击消耗掉"（给 `finishStrike` 用） */
export function consumedByFreeShot(ids: readonly string[]): readonly string[] {
  return ids.filter((id) => STATUS_REGISTRY[id]?.consumedByFreeShot);
}

/* ==========================================================================
 * 净化（2026-12-04 状态并表 第 10 步）
 *
 * ── 以前是什么样 ──────────────────────────────────────────────
 *
 *   · 小净化：硬编码清 `['poison','burn','slow','curse']` 四条；
 *   · 大净化 / 救治：`unit.status = {}` —— **整个对象清空**。
 *
 * 前者的毛病：那四条是状态系统刚建立时的清单，后来加的咒缚、迟缓、熔甲、
 * 麻痹、沉默……一条都不在内。玩家看着"净化"两个字按下去，中毒没了、熔甲还在。
 *
 * 后者的毛病：它不清"负面"，它清一切。术法加持、护体灵光、圣旗这些
 * **自己想要的东西**一起没了。
 *
 * ── 现在 ────────────────────────────────────────────────────
 *
 * 只看 `polarity === 'debuff'`。`neutral`（仙帝凝视、张冠李戴）不清——
 * 它们不是负面，"净化把仙帝凝视清掉"是另一条规则。
 *
 * 为什么放在 `statuses.ts` 而不是 `rules.ts`：扩展（奇想包、修真包）要调它，
 * 而扩展不能 import `rules.ts`（会成环）。这里只用到注册表，不需要引擎。
 * ======================================================================== */

/** 这条状态是不是"负面"（净化只该清它）。查不到定义一律当不是 —— 宁可不删。 */
export function isDebuffStatus(id: string): boolean {
  return STATUS_REGISTRY[id]?.polarity === 'debuff';
}

/**
 * 清掉身上的负面状态，返回清掉了**几条**。
 *
 * `maxTier`：只清等级不超过它的。小净化传 1，大净化传 `Infinity`。
 *
 * 按 `order` 顺序清（小的先走），和结算顺序一致——这样"先清中毒还是先清熔甲"
 * 不会因为对象里字段的写入顺序而变。
 *
 * 清了状态顺手把 `statusData` 里对应的那份也删掉：留着不会出错
 * （读之前一律先查 status），但会一直堆在存档里。
 */
export function purgeDebuffs(u: Unit, maxTier: number): number {
  return purgeDebuffsWith(u, maxTier);
}

/**
 * 一条状态**能不能被移除**——「状态移除前」裁决的注入口。
 *
 * 和 `putStatusImpl` 同一套路：本文件是扩展和核心都合法 import 的一层，
 * `rules.ts` 加载时把 `statusRemoveGateInner` 塞进来；`purgeDebuffsWith` 在删每条
 * 状态之前问一次。返回：
 *   · `true`  → 否决（不许移除，这条状态留着）；
 *   · `false` → 放行（移除方更深）；
 *   · `undefined` → 不表态（没人挂钩子 / 平手 → 照常移除）。
 */
type StatusRemoveGateImpl = (c: {
  state: GameState;
  target: Unit;
  status: string;
  removerAbility?: string;
  removerDepth?: number;
  stateDepth?: number;
}) => boolean | undefined;
let statusRemoveGateImpl: StatusRemoveGateImpl | null = null;

/** 一条状态自己的信息深度（`traits['containment:infoDepth']`；没写 = 0） */
export function statusTraitDepth(def: StatusDef | undefined): number {
  const v = def?.traits?.['containment:infoDepth'];
  return typeof v === 'number' && Number.isFinite(v) ? v : 0;
}

/** 由 `rules.ts` 加载时登记「状态移除前」的裁决实现（全仓只有这一处调用点）。 */
export function registerStatusRemoveGateImpl(impl: StatusRemoveGateImpl): void {
  statusRemoveGateImpl = impl;
}

/**
 * 清掉身上的负面状态（**带移除方信息**的版本，2026-12-22）。
 *
 * 每条状态删之前，先过「状态移除前」裁决（`registerStatusRemoveGateImpl` 注入的实现）：
 * 由 `removerAbility`（如万能药瓶的能力）的**信息深度**对**状态自己**的深度（
 * `StatusDef.traits['containment:infoDepth']`）比大小——移除方更深才放行。
 *
 * 没注入 / 没给 `state` / 没给 `removerAbility` 时，`gate` 恒放行（保持旧行为）：
 * 只给单位、不带来源的旧调用（如测试里直接 `purgeDebuffs(u, n)`）完全不变。
 */
export function purgeDebuffsWith(
  u: Unit,
  maxTier: number,
  opts?: { state?: GameState; removerAbility?: string; removerDepth?: number },
): number {
  if (!u.status) return 0;
  const ids = Object.keys(u.status)
    .filter((k) => ((u.status?.[k] ?? 0) as number) > 0)
    .sort((a, b) => (STATUS_REGISTRY[a]?.order ?? Number.MAX_SAFE_INTEGER) - (STATUS_REGISTRY[b]?.order ?? Number.MAX_SAFE_INTEGER));
  let cleared = 0;
  for (const key of ids) {
    const def = STATUS_REGISTRY[key];
    if (def?.polarity !== 'debuff') continue;
    const tier = def.tier ?? 999;
    if (tier > maxTier) continue;
    /* 2026-12-22「状态移除前」裁决：有人否决就不删（如状态自己深度更深）。
     * 把「状态自己的深度」（`traits['containment:infoDepth']`，没写 = 0）一起递过去；
     * 能力钩子（diffStatusRemoval）也能做自己的判断（例如把状态揽在自己身上）。 */
    if (opts?.state && statusRemoveGateImpl) {
      const stateDepth = statusTraitDepth(def);
      const veto = statusRemoveGateImpl({ state: opts.state, target: u, status: key, removerAbility: opts.removerAbility, removerDepth: opts.removerDepth, stateDepth });
      if (veto === true) continue;
    }
    delete u.status[key];
    dropStatusData(u, key);
    cleared += 1;
  }
  return cleared;
}

/**
 * 摘掉一条状态时，把它在 `statusData` 里的那份数值也删掉。
 *
 * ── 为什么要有这个函数（2026-12-04 T3 第 6 步）───────────────────
 *
 * 以前"删状态"这件事散在五处：净化、摘隐匿、化遁术、回合结算、
 * 回合开始的兜底清理。前三处顺手删了 `statusData`，**后两处没删**。
 *
 * 后两处恰恰是最常见的：状态**自然到期**。于是套过又过期的护盾，
 * 那份"盾还剩多少血"会一直在存档里躺着；局打久了越堆越多，
 * 而且读代码的人看到 `statusData` 里有个 `spell-shield` 却不明白
 * 状态早没了——这是本轮重构反复踩过的同一个坑：
 * **搬一次家，每个清理点都得跟着搬。**
 *
 * 所以清理点只写在这里，五个地方都调它。**不要各自再写一遍
 * `const rest = {...}; delete rest[k]; u.statusData = rest;`**——
 * 那就是"第二份实现"的老病。
 */
export function dropStatusData(u: Unit, key: string): void {
  if (!u.statusData) return;
  if (!(key in u.statusData)) return;
  const rest = { ...u.statusData };
  delete rest[key];
  u.statusData = rest;
}

/**
 * 这个单位身上有没有状态在"挡掉新的负面"（诸邪辟易）。
 *
 * 只回答"有没有人在挡"，不回答"挡哪些"——目前是负面一律挡。
 * 真要分等级再说，别提前 generalization。
 */
export function blocksDebuffsOf(u: Unit): boolean {
  if (!u.status) return false;
  for (const [key, val] of Object.entries(u.status)) {
    if (typeof val !== 'number' || val <= 0) continue;
    if (STATUS_REGISTRY[key]?.blocksDebuffs) return true;
  }
  return false;
}

/**
 * 这个单位身上有没有状态在让它**隐匿**（刺客主动藏起来）。
 *
 * 和能力的 `hidesInFog` 钩子是两条来源：能力是兵种自带的（潜行、潜航），
 * 状态是临时的（技能给的）。`isHiddenFrom` 两条都要问。
 */
export function statusGrantsHidden(u: Unit): boolean {
  if (!u.status) return false;
  for (const [key, val] of Object.entries(u.status)) {
    if (typeof val !== 'number' || val <= 0) continue;
    if (STATUS_REGISTRY[key]?.grantsHidden) return true;
  }
  return false;
}

/**
 * 摘掉所有"在给隐匿"的状态（出手、挨打时用）。
 *
 * 为什么整条摘掉而不是把回合数减 1：隐匿是"藏没藏住"的二元状态，
 * 一旦现形就该立刻消失，不该再挂 1 回合（那样面板会写"隐匿 1 回合"
 * 而玩家明明已经露了）。
 *
 * 返回摘了几条（战报用）。
 */
export function clearStatusesGrantingHidden(u: Unit): number {
  if (!u.status) return 0;
  let cleared = 0;
  for (const key of Object.keys(u.status)) {
    if (!STATUS_REGISTRY[key]?.grantsHidden) continue;
    if (((u.status[key] ?? 0) as number) <= 0) continue;
    delete u.status[key];
    dropStatusData(u, key);
    cleared += 1;
  }
  return cleared;
}
