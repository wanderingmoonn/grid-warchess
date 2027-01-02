/**
 * 「收容」扩展包 —— 装配车间。
 *
 * 这个文件**不含任何业务逻辑**：只负责把各收容物模块（`statue/`、`wax/`、`spiral-road/`、`halving/`、`normal/`…）
 * 和包级工具（`common/`、`constants.ts`）拼成 `CONTAINMENT`（`Expansion` 对象）。
 * 详见 `./README.md`。
 */
import type { Expansion, ExternalKind } from '../expansions.ts';
import type { AbilityDef } from '../abilities.ts';
import type { MarkKindDef } from '../marks.ts';
import type { TerrainDef } from '../terrain-defs.ts';
import type { GameState, ItemDef, SpaceDef, UnitTypeDef } from '../types.ts';
import type { UnitAiProfile } from '../expansions.ts';
import { CONTAINMENT_ID, PLACEHOLDER_STATUS } from './constants.ts';
import { SUPER_SENSE_ABILITY } from './common/abilities/super-sense.ts';
import { STATUE_MODULE } from './statue/index.ts';
import { settleStatueGazeOnTurnStart, statueGazeTargetsOf } from './statue/gaze.ts';
import { STATUE_DUST_RADIUS, STATUE_DUST_DAMAGE, STATUE_DUST_TURNS } from './statue/dust.ts';
import { WAX_MODULE } from './wax/index.ts';
import { WAXING_STATUS_DEF } from './wax/waxing.ts';
import { WAX_PETRIFY_STATUS_DEF } from './wax/petrify.ts';
import { ELDER_MODULE } from './elder/index.ts';
import { LIZARD_MODULE } from './lizard/index.ts';
import { CHICKEN_MODULE } from './chicken/index.ts';
import { SLENDER_MODULE } from './slender/index.ts';
import { EEL_MODULE } from './eel/index.ts';
import { DECAY_STATUS_DEF } from './elder/decay.ts';
import { settlePocketDecay, POCKET_BOARD, pocketPulseOf } from './elder/pocket.ts';
import { WAX_PROLIFERATE_TURNS } from './wax/proliferate.ts';
import { mergeHooks } from './common/merge-hooks.ts';
import { assignStatueArt } from './statue/art.ts';
import { assignWaxArt } from './wax/art.ts';
import { CONTAINMENT_MANUAL_UNLOCKS } from './manual-unlocks.ts';
import { CONTAINMENT_PLACEMENT_HOOKS } from './placement-hooks.ts';
import { CONTAINMENT_SUB_RULES } from './proving-rule.ts';
import {
  SPIRAL_ROAD_DEF,
  SPIRAL_ROAD_HOOKS,
  SPIRAL_ROAD_ABILITIES,
  setUnfieldedCandidateSource,
} from './spiral-road/index.ts';
import { SACRIFICE_POOL_MODULE, SACRIFICE_POOL_HOOKS } from './sacrifice-pool/index.ts';
import { POTION_MODULE } from './potion/index.ts';
import { BAGUETTE_MODULE } from './baguette/index.ts';
import { CANDY_MODULE, settleCandyUpkeep } from './candy/index.ts';
import {
  MASK_MODULE,
  MASK_MODULE_HOOKS,
  MASK_ROT_STATUS_DEF,
  settleMaskOnTurnStart,
  maskAuraTargetsOf,
} from './mask/index.ts';
import { settleEelFearOnTurnStart, fearAuraTargetsOf } from './eel/auras.ts';
import { TOASTER_MODULE, settleToasterOnTurnStart, toasterDisplayName, TOASTER_STATUS_DEF } from './toaster/index.ts';
import { POWER_ARMOR_MODULE, POWER_ARMOR_HOOKS } from './power-armor/index.ts';
import { REALITY_ANCHOR_MODULE, settleAnchorOwner, REALITY_ANCHOR, REALITY_ANCHOR_CART, ANCHOR_AURA_DEPTH } from './reality-anchor/index.ts';
import { BOUNCY_BALL_MODULE, BOUNCY_BALL_HOOKS, settleBouncyBallDropsOnTurnStart, settleBouncyBallMovementOnTurnStart, settleBouncyBallOnTurnStart } from './bouncy-ball/index.ts';
import { DOSSIER_MODULE } from './dossier/index.ts';
import { LUCKY_MODULE, LUCKY_HOOKS } from './lucky/index.ts';
import { SPOON_MODULE, SPOON_HOOKS } from './spoon/index.ts';
import { TRIBULATION_MODULE, TRIBULATION_HOOKS } from './tribulation/index.ts';
import { TRIBULATION_STATUS_DEF } from './tribulation/status.ts';
import { WARP_HOOKS, WARP_MODULE } from './warp-bubble/index.ts';
import { DEATH_GATE_HOOKS, DEATH_GATE_MODULE, HEART_MISSING_STATUS_DEF } from './death-gate/index.ts';
import { INFINITE_HOOKS, INFINITE_MODULE } from './infinite-space/index.ts';
import { registerMindPullSource } from './common/mind-pull.ts';
import { classTierBypass } from './common/class-tier-bypass.ts';

export * from './constants.ts';
export * from './statue/index.ts';
export * from './wax/index.ts';
import { rememberWaxHp } from './wax/ward.ts';
export * from './elder/index.ts';
export * from './lizard/index.ts';
export * from './chicken/index.ts';
export * from './slender/index.ts';
export * from './eel/index.ts';
export * from './spiral-road/index.ts';
export * from './sacrifice-pool/index.ts';
export * from './candy/index.ts';
export { HALVING_RULE, HALVING_ABILITY_DEF, HALVING_ABILITIES, HALVING_ABILITY, HALVING_DEPTH, halvingVetoByAnchor, isHalvingVetoed, halvingOnIncomeSettled } from './halving/rule.ts';
export { NORMAL_RULE, NORMAL, NORMAL_ABILITY, NORMAL_DEPTH, NORMAL_QUIET_ROUNDS } from './normal/index.ts';
export * from './dawn-time/index.ts';
export * from './lucky/index.ts';
export * from './spoon/index.ts';
export * from './tribulation/index.ts';
export * from './warp-bubble/index.ts';
export { SUPER_SENSE, SUPER_SENSE_ABILITY } from './common/abilities/super-sense.ts';
export {
  CONTAINMENT_MANUAL_UNLOCKS,
  CONTAINMENT_TERM_GATES,
  CONTAINMENT_UNIT_GATES,
} from './manual-unlocks.ts';

/**
 * 整个「收容」包。
 *
 * `units` / `abilities` / `unitAi` / `marks` / `terrainDefs` / `items` 都来自各收容物的 `*_MODULE`；
 * 以后加一只收容物 = 在这里的数组里加一项（收容物所在的名单统一收在一处，
 * 下面 `CONTAINMENT_MODULES` 就是「本包全部收容物模块」的唯一清单）。
 *
 * 一只收容物**可以没有兵种**：`units: []`，只出 `terrainDefs` / `items` / `abilities` + `hooks`
 *（R4 的四类非兵种收容物都走模块；只有"世界规则型"走下面的 `subRules` 子条目）。
 * 收容物单位的独立席位也不再是这张文件里的手写兵种名单——兵种自己在 `UnitTypeDef.seat` 里声明，
 * `onUnitSpawned` 只读这个字段。
 */
/**
 * 一个收容物模块的形状：**每个零件都可以是空的**。
 *
 * 单位型收容物出 `units` / `abilities` / `unitAi` / `marks` / `hooks`；非单位型只出它需要的
 * 那几样（只有地形 = 只写 `terrainDefs`；只有物品 = 只写 `items`；只有能力 = `abilities` + `hooks`），
 * 其余字段可以不写（`units: []` 与"不写"同义）。
 */
export interface ContainmentModule {
  units?: UnitTypeDef[];
  abilities?: AbilityDef[];
  unitAi?: UnitAiProfile[];
  marks?: MarkKindDef[];
  terrainDefs?: TerrainDef[];
  items?: ItemDef[];
  /**
   * 异空间型收容物：这个模块带来的**一张（或多张）懒创建的新棋盘**（2026-12-25 加）。
   * 组装车间把它汇总进 `CONTAINMENT.spaces`；`buildUnfieldedCandidates` 把每张图
   * 登记成一只收容物（`kind: 'space'`）；「在场」= `state.boards[图的 id]` 存在。
   * 照 `terrainDefs` / `items` 的写法：没有异空间的模块不用写。
   */
  spaces?: SpaceDef[];
  hooks?: Expansion['hooks'];
}

/**
 * 本包全部收容物模块的唯一清单（从 `const` 改成导出的 `let` 数组——
 * 测试里要临时挂一只假收容物（如验「物品 traits 归并」）时能 push/pop，和 `EXPANSIONS.push` 同一个用法）。
 */
export const CONTAINMENT_MODULES: ContainmentModule[] = [
  STATUE_MODULE,
  WAX_MODULE,
  ELDER_MODULE,
  LIZARD_MODULE,
  CHICKEN_MODULE,
  SLENDER_MODULE,
  EEL_MODULE,
  /* 第 8 只「螺旋路」：地形型收容物——没有兵种，只出地形 + 异常效应钩子 */
  { units: [], terrainDefs: [SPIRAL_ROAD_DEF], abilities: SPIRAL_ROAD_ABILITIES, hooks: SPIRAL_ROAD_HOOKS },
  /* 第 9 只「献祭池」：地形型——出一块地形 + 地形能力 + 收割者（带单位 AI） */
  SACRIFICE_POOL_MODULE,
  /* 第 12 只「万能药瓶」：物品型——只有一件物品（不占槽，无限次清负面回满血） */
  POTION_MODULE,
  /* 第 13 只「世界上最锋利的法棍」：物品型——近战攻击完全无视所有减伤（深度 101） */
  BAGUETTE_MODULE,
  /* 第 14 只「甜味空气糖」：物品型——生物力场（深度 37）、维护费 50 金、踏空技能 */
  CANDY_MODULE,
  /* 第 15 只「占据面具」：物品型——吸引光环、戴上面具（独立席位）、腐烂（深度 7） */
  MASK_MODULE,
  /* 第 16 只「烤面包机」：物品型——半径 3 光环（深度 56）、贴「我是一个烤面包机」、层数 >10 变阵营 */
  TOASTER_MODULE,
  /* 第 17 只「绝对排斥动力装甲」：物品型——深度 5000 的统一闸门（拒收 <5000 的影响；内生损耗除外） */
  POWER_ARMOR_MODULE,
  /* 第 18 只「现实稳定锚」：建筑（废墟可重建）/ 可移动形态 / 单兵物品；光环初始深度 90 无效化 (0, 锚当前深度) 机制 */
  REALITY_ANCHOR_MODULE,
  /* 第 19 只「弹力球」：物品/单位双形态——落地上变单位（独立席位 + 单兵 AI），直线运动/撞击/反射 */
  BOUNCY_BALL_MODULE,
  /* 第 20 只「资料卷」：物品型——持有者每 3 回合可「翻阅」，随机召唤一只未进场的收容物 */
  DOSSIER_MODULE,
  /* 第 21 只「幸运儿」：能力型（R4 · E 步）——进场挂给血量最低的单位；敌人视野多目标时不可选 */
  LUCKY_MODULE,
  /* 第 22 只「勺子」：能力型——回合开始上限−1、失 1 血；被敲死转给最近单位 */
  SPOON_MODULE,
  /* 第 23 只「渡劫者」：能力型——雷/电降到 1+回 10 血+清引雷；引雷叠层、回合结束 10×n² 溅射 */
  TRIBULATION_MODULE,
  /* 第 24 只「曲速泡」：异空间型——一张 6×6 全浅流的泡；进传送点复制、离开传送点抹杀 */
  WARP_MODULE,
  /* 第 25 只「死境之门」：异空间型——死境图 + 死境之门/生门（建筑）+ 黑色人影（隐形/夺心脏/巢穴结算） */
  DEATH_GATE_MODULE,
  /* 第 26 只「无限空间」：异空间型——和地球一样大的周期边界空间；吞人 + 视野外刷新 + 出口 */
  INFINITE_MODULE,
];

/**
 * 把几个收容物模块拼成一个 `Expansion`。
 *
 * `assembleContainment` 就是 `CONTAINMENT` 用的那套合并规则，单独拆出来是为了**能被测**：
 * 一只 `units: []` 的假模块（只带地形 / 物品 / 能力）丢进来应该被正常收下、不把别人顶掉；
 * 做成纯函数也方便以后复核「每个模块零件的形状对不对」。
 *
 * 只拼「每个模块各自独立」的那几样（units / abilities / unitAi / marks / terrainDefs / items）。
 * `hooks`、`manualNotes`、`manualUnlocks`、`subRules` 仍由下面 `CONTAINMENT` 自己写——
 * 那几样要按收容物单独决定怎么合（例如同名钩子要 `mergeHooks` 串起来），不适合机械拼。
 */
export function assembleContainment(
  modules: readonly ContainmentModule[],
): Pick<Expansion, 'units' | 'abilities' | 'unitAi' | 'marks' | 'terrainDefs' | 'items' | 'spaces'> {
  return {
    units: modules.flatMap((m) => m.units ?? []),
    abilities: modules.flatMap((m) => m.abilities ?? []),
    unitAi: modules.flatMap((m) => m.unitAi ?? []),
    marks: modules.flatMap((m) => m.marks ?? []),
    terrainDefs: modules.flatMap((m) => m.terrainDefs ?? []),
    items: modules.flatMap((m) => m.items ?? []),
    spaces: modules.flatMap((m) => m.spaces ?? []),
  };
}

/**
 * 给「还没分到美术」的蜡像 / 雕像补一次随机美术（2026-12-27）。
 *
 * 为什么要有它：`onUnitSpawned` 在**建局那一刻**就跑，而美术池是渲染层（或 main 的开局流程）
 * 才注册的——池空时挑不出美术，`unit:spawned` 的「只触发一次」标记又已经打上了。
 * 于是：建局后/渲染完成时（或老存档里已经带 `unit:spawned` 的单位）扫一遍，有池就补上。
 * 幂等：已经有 `wax:artId` / `statue:artId` 的不动。
 */
export function backfillContainmentArt(state: GameState): void {
  for (const u of state.units) {
    if (u.hp <= 0) continue;
    const c = (u.custom ?? {}) as Record<string, unknown>;
    if (u.type === 'wax-effigy' && c['wax:artId'] === undefined) assignWaxArt(state, u, { mode: 'other' });
    else if (u.type === 'statue' && c['statue:artId'] === undefined) assignStatueArt(state, u);
  }
}

export const CONTAINMENT: Expansion = {
  id: CONTAINMENT_ID,
  name: '收容',
  // 开局面板那一行（≤30 字，不列名单）
  blurb: '各具异常机制的高危收容物，仅在专属收容关卡登场。',
  // 规则书用的完整说明（面板不印它）
  summary:
    '剧情向异常收容扩展：收容物具备独立触发规则与自主行动逻辑，无法常规招募，玩家需围绕其特性完成撤离或收容控制。',
  scale: 'large',
  statuses: [PLACEHOLDER_STATUS, WAXING_STATUS_DEF, WAX_PETRIFY_STATUS_DEF, DECAY_STATUS_DEF, MASK_ROT_STATUS_DEF, TOASTER_STATUS_DEF, TRIBULATION_STATUS_DEF, HEART_MISSING_STATUS_DEF],
  /*
   * 各收容物的钩子合在一起（都是纯函数/或钩子：modifyMove / modifyAttacks /
   * onTurnStart / onUnitKilled）。hook 之间按收容物分块检查 type，互不干扰。
   */
  hooks: {
    /*
     * 各收容物的钩子**按钩子名合并**（2026-12-17 重构）：同名的**值钩子**（modifyArmor /
     * modifyMove / … 返回新值的）按顺序串——前一个的输出当后一个的输入；同名的**无值钩子**
     * （onTurnStart / onUnitKilled / onUnitDamaged / onStrike…）逐个调用。
     *
     * 以前用对象展开 `{...A, ...B}`：同名会被后一个覆盖（雕像的凝视 modifyMove 被
     * 不灭孽蜥的 modifyMove 顶掉过）。mergeHooks() 之后加新收容物不用再管冲突。
     */
    ...mergeHooks([STATUE_MODULE.hooks, WAX_MODULE.hooks, ELDER_MODULE.hooks, LIZARD_MODULE.hooks, CHICKEN_MODULE.hooks, SLENDER_MODULE.hooks, EEL_MODULE.hooks, SPIRAL_ROAD_HOOKS, SACRIFICE_POOL_HOOKS, CONTAINMENT_PLACEMENT_HOOKS, CANDY_MODULE.hooks, MASK_MODULE_HOOKS, TOASTER_MODULE.hooks, POWER_ARMOR_HOOKS, REALITY_ANCHOR_MODULE.hooks, BOUNCY_BALL_HOOKS, DOSSIER_MODULE.hooks, LUCKY_HOOKS, SPOON_HOOKS, TRIBULATION_HOOKS, WARP_HOOKS, DEATH_GATE_HOOKS, INFINITE_HOOKS]),
    /*
     * ⚠️ 多个收容物都有 `onTurnStart`（雕像：粉末雨结算；蜡像：增殖）——对象展开会把
     * 前一个覆盖掉（踩过：蜡像的 onTurnStart 把粉末雨的顶没了）。这里显式串起来：
     * 每个收容物的 onTurnStart 都跑。
     * 以后哪个钩子被多个收容物共用，也照这个方式串起来（别用 `...A.hooks, ...B.hooks`）。
     */
    onTurnStart: (c) => {
      /* 弹力球「物品落在地上 → 变成单位」：先把 drops 里的 item:bouncy-ball 转成球单位
       * （独立席位 @bouncy-ball 由 onUnitSpawned 认领；方向随机）。放在最前：
       * 这一回合就能看到球单位。 */
      settleBouncyBallDropsOnTurnStart(c.state, c.api as never);
      /* 弹力球运动：`@bouncy-ball` 席位回合 → 清零翻倍计数、球自己沿方向直线走完移动力
       * （撞上就结算速度²伤害 / 速度翻倍 / 镜面反射，再沿新方向继续走）。 */
      settleBouncyBallOnTurnStart(c.state, c.player);
      settleBouncyBallMovementOnTurnStart(c.state, c.player, c.api as never);
      /* 烤面包机光环（物品，能力深度 56）：每个「单位的回合初」给光环内单位贴 2 层
       * 「我是一个烤面包机」；层数 >10 → 阵营转变（变「烤面包机」阵营、随机乱走不攻击）。
       * 放在最前：先算这回合的环境影响，被变了阵营的单位这一回合就按新阵营处理。 */
      settleToasterOnTurnStart(c.state, c.player, c.api as never);
      /* 雕像「被凝视」（心智扭曲，深度 30）：与恐惧/勾魂/面具竞争同一拍——更深的扭曲会
       * 无效化它。放在最前（`mindPullAllowedFor` 会一次收齐所有来源，顺序不影响裁决）。 */
      settleStatueGazeOnTurnStart(c.state, c.player);
      STATUE_MODULE.hooks.onTurnStart?.(c);
      WAX_MODULE.hooks.onTurnStart?.(c);
      ELDER_MODULE.hooks.onTurnStart?.(c);
      LIZARD_MODULE.hooks.onTurnStart?.(c);
      CHICKEN_MODULE.hooks.onTurnStart?.(c);
      SLENDER_MODULE.hooks.onTurnStart?.(c);
      // 恐惧光环：**行动方自己的单位**在回合开始时
      // 若站在海鳗光环内，自动远离（逐格走过去；不影响攻击和反击）。
      {
        const fled = settleEelFearOnTurnStart(c.state, c.player);
        if (fled > 0) c.api.pushLog(c.state, c.player, `恐惧光环：${fled} 个单位被巨型海鳗吓跑了。`, true);
      }
      EEL_MODULE.hooks.onTurnStart?.(c);
      // 幸运儿随机重抽：新回合开始 → 重抽预算清零（拦截器的判断全在收容包 lucky/reroll.ts）
      LUCKY_HOOKS.onTurnStart?.(c);
      // 甜味空气糖·生物力场维护费：每回合开始从所属金库扣 50 金币
      settleCandyUpkeep(c.state, c.player);
      // 占据面具·吸引光环：每回合开始扫地上的面具，半径 2 内单位被拉近并戴上
      // （戴上面具 = 心智扭曲：过心灵坚壁；换阵营同样过；戴上当回合立刻结算一次腐烂）
      settleMaskOnTurnStart(c.state, c.player, c.api);
      settlePocketDecay(c.state, c.player);
      // 口袋次元每 10~20 回合把里面非恐怖老人单位随机传回地球（2026-12-17）
      pocketPulseOf(c.state);
    },
    /*
     * 地形卡（点空地看这一格）里补一行「粉末雨」——玩家点格子能知道这格有什么
     *（2026-12-17 用户问的"点格子能不能看到 mark 是什么"）。
     */
    /* 收容物负面永远走信息深度：跳过「兵种等级免疫」的判定（避免渡劫万邪不侵 tier3 把收容物负面全挡掉） */
    classTierBypass: (c) => classTierBypass(c),
    /* 「名字篡改」（烤面包机）：光环内 / 被贴上状态的单位显示成「烤面包机」 */
    unitDisplayName: (c) => toasterDisplayName(c),
    /* 注意：getTilePanelLines 不能在这里再写一遍——`...mergeHooks([...])` 已经按数组钩子
     * 把各收容物（雕像粉末 / 曲速泡传送点 …）拼好了；这里覆盖成单条会把别的顶掉
     * （2026-12-26 踩过：曲速泡的传送点说明被雕像粉末顶掉）。 */
    /*
     * 恐怖老人在口袋里 → 该玩家看得见口袋次元每一个格子（2026-12-17 用户：给它加个效果）。
     * 按图的额外视野；别的图返回空。
     */
    extraVisionBoard: ({ state, player, board }) => {
      if (board !== POCKET_BOARD) return [];
      const inside = state.units.some(
        (u) => state.unitTypes[u.type]?.abilities?.includes('elder-phase') && u.hp > 0 && u.owner === player && (u.board ?? 'earth') === POCKET_BOARD,
      );
      const pb = state.boards?.[POCKET_BOARD];
      if (!inside || !pb) return [];
      const out: number[] = [];
      for (let i = 0; i < pb.w * pb.h; i++) out.push(i);
      return out;
    },
    /*
     * ⚠️ onUnitKilled 雕像（粉末雨铺粉）与恐怖老人（复苏）共用 —— 必须串起来（对象展开会覆盖）。
     */
    onUnitKilled: (c) => {
      STATUE_MODULE.hooks.onUnitKilled?.(c);
      ELDER_MODULE.hooks.onUnitKilled?.(c);
      WAX_MODULE.hooks.onUnitKilled?.(c);
      LIZARD_MODULE.hooks.onUnitKilled?.(c);
      CHICKEN_MODULE.hooks.onUnitKilled?.(c);
      EEL_MODULE.hooks.onUnitKilled?.(c);
      // 占据面具：戴面具者死亡 → 面具掉回地上（死者格子；不防连锁）
      MASK_MODULE_HOOKS.onUnitKilled?.(c);
      // 勺子：被敲死的单位 → 能力转移给最近的其他单位
      SPOON_HOOKS.onUnitKilled?.(c);
      // 曲速泡：传送点上的单位倒下 → 对面那个一起抹杀
      WARP_HOOKS.onUnitKilled?.(c);
      DEATH_GATE_HOOKS.onUnitKilled?.(c);
    },
    /*
     * ⚠️ onUnitDamaged：蜡像（同化）与不灭孽蜥（无限适应触发）共用 → 串起来。
     */
    onUnitDamaged: (c) => {
      WAX_MODULE.hooks.onUnitDamaged?.(c);
      LIZARD_MODULE.hooks.onUnitDamaged?.(c);
      CHICKEN_MODULE.hooks.onUnitDamaged?.(c);
      SLENDER_MODULE.hooks.onUnitDamaged?.(c);
      EEL_MODULE.hooks.onUnitDamaged?.(c);
      // 渡劫者：被名字含雷/电的来源实际造成伤害 → 回 10 血 + 清空引雷
      TRIBULATION_HOOKS.onUnitDamaged?.(c);
    },
    /*
     * 单位出场（2026-12-17）：上帝模式摆兵 / 关卡摆的雕像、蜡像没有经过 P5/增殖/同化 ——
     * 在这里补美术（没设过才补）。雕像默认随机；蜡像默认随机。
     */
    onUnitSpawned: (c) => {
      const u = c.unit;
      const custom = (u.custom ?? {}) as Record<string, unknown>;
      if (u.type === 'statue') {
        if (custom['statue:artId'] === undefined) assignStatueArt(c.state, u);
      } else if (u.type === 'wax-effigy') {
        if (custom['wax:artId'] === undefined) assignWaxArt(c.state, u, { mode: 'other' });
        /* 彻底锁血：记下这只蜡像的锁定血量（出场时一次） */
        rememberWaxHp(u);
      }
      /*
       * 收容物独立席位（2026-12-18 第 3.3 步）：
       * 生成时找有没有自己的席位（id = `@<兵种>`，或兵种 `seat.key` 指定的），没有就 `addSeat`
       * 开一个，然后把 owner 改成这个席位——同种收容物在同一席位 = 同队（不互打），
       * 别的席位（玩家、别的收容物）= 不同队（互打）。
       * 席位 id 已开放（第 3.2 步），这里才做得成。
       *
       * 哪些兵种要开席不再由本文件的名单说了算，改成兵种自己声明
       *（`UnitTypeDef.seat`）——加一只收容物、或加一只没有兵种的收容物，都不用回来改这张表。
       * 本局兵种表里查不到定义的（理论上不该有）就不开席。
       */
      const def = c.state.unitTypes[u.type];
      const seat = def?.seat;
      if (seat !== undefined) {
        c.api.adoptContainmentSeat(c.state, u, seat.name, seat.key);
        if (u.type === 'giant-eel') EEL_MODULE.hooks.onUnitSpawned?.(c);
      }
      /* 各收容物模块自己的 onUnitSpawned（mergeHooks 合出来的那份不在这个显式函数里，
       * 这里补调——弹力球「没指定方向就随机一个」就挂在它上面） */
      BOUNCY_BALL_MODULE.hooks?.onUnitSpawned?.(c);
      /* 现实稳定锚进场归阵营（2026-12-25 用户定）：**离哪个非收容物阵营的单位或城市最近就归哪个**——
       * 不带自己的独立阵营（不写 seat）。没有可归的非收容物阵营 → 保持放它的那一方。 */
      if (u.type === REALITY_ANCHOR || u.type === REALITY_ANCHOR_CART) {
        settleAnchorOwner(c.state, u);
      }
    },
  },
  /*
   * 规则书（`npm run manual`）的补充说明：`## ` 开头是一条小标题，其余是条目
   * （见 build-manual.ts 的 manualNotes 约定）。粉末雨的机制要能在规则书里看到。
   */
  /*
   * 涂黑标记 `<!-- unlock: 关卡id|关卡id -->` 直接写在这里（2026-12-19 用户）：
   * 标记前面的文字按标记锁；没写标记 = 永远显示；`<!-- unlock: -->` = 永远锁着。
   * 改文案只改这一处，不用再去解锁表里同步。
   */
  manualNotes: [
    '## 雕像',
 `**被凝视**：雕像被敌方单位的视野罩住时，这回合不能移动、不能攻击、不能反击（心智扭曲——更强的扭曲可以把它压过，反过来操纵雕像）。 <!-- unlock: level:containment-01-evac -->`,
    `**亡语**：雕像在被打碎时，会化作粉末撒在周围半径 ${STATUE_DUST_RADIUS} 格。**站在**粉末格上的非雕像单位会因为无法看到雕像的全貌而被雕像攻击，在每个自己方回合开始时受 ${STATUE_DUST_DAMAGE} 点物理伤害。后被打碎的雕像产生的粉末会**覆盖**同一格上之前的粉末。 <!-- unlock: -->`,
    `**复活**：粉末留下 ${STATUE_DUST_TURNS} 个回合，到期时粉末重新聚合复活成一个满血雕像。 <!-- unlock: -->`,
    '**转化**：被粉末打死的单位会原地化作一只雕像（它加入 `@statue` 席、只听自己的单兵 AI，与别的席位互为敌人）；被粉末打碎的雕像则不会变出新雕像。 <!-- unlock: -->',
    '## 增殖蜡像 <!-- unlock: level:containment-02-wax -->',
    `**增殖**：每只蜡像每 ${WAX_PROLIFERATE_TURNS} 个自己方回合，在相邻的空格里复制一只满血的自己。 <!-- unlock: level:containment-02-wax -->`,
    '**同化**：被蜡像破防的非建筑单位获得「蜡像化」——1 回合后受到最大生命 101% 的无视护甲伤害，若因此死亡则原地变成一只新的增殖蜡像。 <!-- unlock: level:containment-02-wax -->',
    '**熔甲**：被蜡像攻击到的单位不论是否破防获得 1 层「蜡化」——护甲减半，持续 3 回合；再次命中叠层数并重置时长，n 层护甲 × 0.5^n。 <!-- unlock: level:containment-02-wax -->',
    `**锁血**：全场同类蜡像只剩 1 只时，它进入无敌状态——**彻底**挡下一切伤害。 <!-- unlock: level:containment-02-wax -->`,
    '## 恐怖老人 <!-- unlock: -->',
    '**穿墙**：可以穿过敌军，也能通过所有陆地地形。 <!-- unlock: -->',
    '**衰朽**：被恐怖老人攻击到的目标获得「衰朽」——持续 10 回合，每回合受到等于最大生命 10% 的物理伤害（走护甲，向上取整）；被命中再加 10 回合。 <!-- unlock: -->',
    '**捕猎**：把半径2范围内血量低于50%的单位拖进口袋次元。冷却 3 回合。 <!-- unlock: -->',
    '**口袋次元**：用平原 / 丘陵 / 高原组成的迷宫；里面的所有单位每回合 +2 层衰朽；随机若干回合会把口袋次元内的单位全部随机扔回地球上；**恐怖老人对口袋次元拥有完全视野**。 <!-- unlock: -->',
    '**复苏**：被杀死时在口袋次元里满血复活。 <!-- unlock: -->',
    '**回归**：在口袋次元里没有敌人的时候，回归地球任意一个陆地格子。 <!-- unlock: -->',
    /* 否决人类：2027-01-02 C-6「否决人类」登场，通 C-6 放出（和 CONTAINMENT_TERM_GATES 同一把尺子：五条能力已进表）。 */
    '## 否决人类 <!-- unlock: level:containment-06-chicken -->',
    '**产卵**：每 3 个自己方回合，否决人类在相邻的一个空格产下一枚卵。 <!-- unlock: level:containment-06-chicken -->',
    '**孵化**：每 3 个自己方回合，卵孵化成一只满血的否决人类。 <!-- unlock: level:containment-06-chicken -->',
    '**留卵**：否决人类死亡时，立刻原地留下一枚卵。 <!-- unlock: level:containment-06-chicken -->',
    '**卵壳**：卵免疫负面状态（深度 1：比它更深的负面仍然贴得上）。 <!-- unlock: level:containment-06-chicken -->',
    '**卵壳回血**：卵和否决人类在每个自己方回合开始时回复 10 点生命。 <!-- unlock: level:containment-06-chicken -->',
    '## 不灭孽蜥 <!-- unlock: level:containment-08-lizard -->',
    '**适应**：死亡后**血量翻倍**原地复活，并变得更加强大。 <!-- unlock: level:containment-08-lizard -->',
    '## 巨型海鳗 <!-- unlock: level:containment-07-eel -->',
    '**记忆修改光环**：半径 3 格。巨型海鳗每个回合开始时，光环内非收容物单位的阵营随机变成现存的另一个非收容物阵营、或者一个新阵营；改完永久有效，并留下「原本来自哪个阵营」的标记。新建的阵营会留下自己的标记：里面的单位死光后，这个空阵营就自动清掉。不会改收容物阵营，也不会把普通单位改成收容物阵营。 <!-- unlock: level:containment-07-eel -->',
    '**恐惧光环**：半径 3 格。在光环内的单位，在它自己的回合开始时自动远离巨型海鳗（走到它走得到、离海鳗最远的那一格）；被吓跑的移动也算「已移动」（这回合不能再被指挥移动），但不影响攻击和反击。 <!-- unlock: level:containment-07-eel -->',
    '**超速恢复**：每个自己方回合开始时回满血；死亡时原地满血复活。 <!-- unlock: level:containment-07-eel -->',
    '## 螺旋路 <!-- unlock: -->',
    '**高度**：地面单位在螺旋路上**逆时针**每走 1 格，自身高度 +1；**顺时针**每走 1 格，自身高度 −1。顺时针 / 逆时针按「这一片连续螺旋路的最小外接正方形中心」来判（跨过中心的那一步沿用此前的方向）。 <!-- unlock: -->',
    '**召唤**：每在螺旋路上走满 7 格，会把一种未进场的收容物带进这一局，并把相邻随机一格变成螺旋路（计数随后清零重新数）。 <!-- unlock: -->',
    '**离开**：路径（含落脚格）一旦离开螺旋路，这个单位的高度异常和计数就一起消失。飞行单位不受影响。 <!-- unlock: -->',
    /* 献祭池：C-4「血池」通关后放出（和 `CONTAINMENT_TERM_GATES` 同一把尺子）。
     * 「异常场」不在这里写：C-4 不涉及异常场，也没有关卡能解锁它（词条表里是 `GATE_NEVER`）。 */
    '## 献祭池 <!-- unlock: level:containment-04-pool -->',
    '**献祭**：任何地面单位在自己的回合结束时站在献祭池上，会受到相当于最大生命 101% 的无视护甲伤害（水上单位与空中单位不受影响；能挡伤害的能力照样能挡住）。 <!-- unlock: level:containment-04-pool -->',
    '**扩散**：一片连续献祭池若连续 3 回合没有杀死单位，就随机向外扩散 1 格；连续 9 回合没有杀死单位，就在随机一格献祭池上诞生「收割者」。 <!-- unlock: level:containment-04-pool -->',
    '**收割者**：强力单位，它走过的地形都会变成献祭池。 <!-- unlock: level:containment-04-pool -->',
    '## 万能药瓶 <!-- unlock: level:containment-03-aircandy -->',
    '**万能药瓶**：可以反复使用。使用后清除身上所有**负面状态**，并**恢复满血**。 <!-- unlock: level:containment-03-aircandy -->',
    '## 世界上最锋利的法棍 <!-- unlock: level:containment-02-wax -->',
    '**法棍**：装备上后，持有者的**近战攻击**（相邻格子，含同格）**完全无视所有减伤**——凡是会让伤害变小的修正（护甲、减伤、扣减）都不生效。 <!-- unlock: level:containment-02-wax -->',
    '## 甜味空气糖 <!-- unlock: level:containment-03-aircandy -->',
    '**甜味空气糖**：吃下后获得「生物力场」：射程、视野、移动力、攻击次数、护甲各**翻倍**；受到的**每一次伤害减少 10×n 点**（n = 吃糖次数）；附带技能「**踏空**」（低空与地面之间切换）。每回合开始从所属金库扣 **50 金币**，扣不起的这个回合能力失效。吃掉后它会在别的空地再出现一颗。 <!-- unlock: level:containment-03-aircandy -->',
    '## 占据面具 <!-- unlock: -->',
    '**吸引光环**：占据面具掉落（或放下）在地上时，半径 2 格亮一圈。轮到某个阵营的回合开始时，这一圈内**属于该阵营**的单位会被拉向面具所在格；被拉过来的人只要站在面具上，就会**戴上面具**。戴面具与换阵营都算**心智扭曲**（会被心灵坚壁这类抵抗拦下——被拦下的人留在原地、下一回合继续被拉，脱不了身）。 <!-- unlock: -->',
    '**占据**：被戴上的人改属「占据面具」自己的阵营，不再听任何人指挥，改由面具的单兵 AI 接管：视野翻倍、追着自己视野内**血量最少**的敌人打。物品一旦被捡进背包，也会立刻自动戴上。 <!-- unlock: -->',
 '**腐烂**：戴面具的单位每回合开始时被「腐烂」侵蚀，损失等于最大生命 10% 的生命（无视护甲；这个状态不会自己衰减）。会被更强的减伤挡下（如生物力场）。 <!-- unlock: -->',
    '**死亡**：戴面具者死亡时，面具掉回死者所在的格子，可以再把路过的人拉来戴上。 <!-- unlock: -->',
 '**心智扭曲**：同一单位在它自己的回合被多股心智扭曲（恐惧光环、勾魂、面具吸引）争抢时，只让**优先级最高**的那一股生效——优先级低的全部无效；优先级相等的都照常（引擎自己决定）。被操纵移动过的单位，这回合不能再被指挥移动。 <!-- unlock: -->',
    '## 烤面包机 <!-- unlock: -->',
    '**烤面包机光环**：物品落在地上或被单位拿着时，带一个半径 3 格的光环。每个单位的回合开始时，光环内的单位被贴 2 层负面状态「我是一个烤面包机」（层数 = 剩余回合数）。 <!-- unlock: -->',
    '**名字篡改**：烤面包机光环内的单位名字显示成「烤面包机」（落地或在背包里都是半径 3）；被贴上「我是一个烤面包机」的单位名字也变成烤面包机（状态掉光恢复原名）；若因此转变了阵营，这个名字就永远叫烤面包机。 <!-- unlock: -->',
    '**变成烤面包机**：层数超过 10 时，这个单位改属「烤面包机」阵营——只会随机乱走，不攻击。 <!-- unlock: -->',
    '## 绝对排斥动力装甲 <!-- unlock: -->',
    '**异常排斥**：凡是作用到穿戴者身上的影响包括视线在内都全部无效化。<!-- unlock: -->',
    '## 现实稳定锚 <!-- unlock: level:containment-07-eel -->',
 `**现实稳定光环**（初始现实稳定度 ${ANCHOR_AURA_DEPTH}、可花钱提升、半径 2）：光环内所有「异常影响」被无效化——普通攻击、普通状态等照常，比它更强的异常不受影响。 <!-- unlock: level:containment-07-eel -->`,
    '**可移动现实稳定锚**：原地使用「装车」把现实稳定锚变成可移动形态（移动力 3、陆地单位、光环半径 1）；可移动形态也能原地变回建筑。 <!-- unlock: level:containment-07-eel -->',
    '**单兵现实稳定锚**：物品，单位携带后获得一个半径 1 的同款光环。 <!-- unlock: level:containment-07-eel -->',
    '**废墟与重建**：现实稳定锚被打死后变成中立废墟（不删除）；陆军走上去即可重建，变回建筑并归重建者。 <!-- unlock: level:containment-07-eel -->',
    '## 弹力球 <!-- unlock: -->',
    '**落地成单位**：物品「弹力球」落在地上会变成一个「弹力球」单位（独立阵营 `@bouncy-ball`，单兵 AI 控制）：每回合朝一个方向直线运动——**速度就是它的移动力**（基础 2，撞一次 ×2 越跑越快），除高山/台地/单位/城市外所有地形直角消耗 1、斜向消耗 2。方向为 8 向（含斜向，斜向走对角线）。 <!-- unlock: -->',
 '**异常弹性**：每撞一次速度翻倍（每回合最多 3 次，基础速度 2）；撞到单位或城市造成速度²的伤害；撞击后镜面反射（正撞原路返回、斜撞折成另一条斜向）并带一点点随机扰动，再沿新方向继续走完剩余移动力。方向为 8 向（含斜向）。 <!-- unlock: -->',
 '**坚不可摧**：完全不掉血（任何伤害对球无效）。 <!-- unlock: -->',
 '**神速**：移动力 = 速度（基础 2，每撞一次 ×2），全地形直角消耗 1、斜向消耗 2。 <!-- unlock: -->',
    '**可拾取**：相邻的任何阵营单位都可以把它拾取进背包；持有它的单位可以朝某个方向把它扔出去。 <!-- unlock: -->',
    '## 半衰期 <!-- unlock: -->',
    '**半衰期**：每个阵营在自己的回合开始、收入结算之后，这个阵营的所有资源减半（向下取整，1 减半就是 0）。 <!-- unlock: -->',
    '## 破晓之时 <!-- unlock: -->',
 '**破晓之光**：每个阵营自己的回合开始时，**位置不和城市（非废墟）或建筑重合**的单位受到最大生命 50% 的无视护甲伤害（飞行单位同样按此判）。 <!-- unlock: -->',
    '**凝胶团块**：因此死亡的单位原地变成「凝胶团块」——生命 300 / 攻击 100 / 护甲 15 / 移动 2 / 射程 1 / 视野 8 的地面单位，归「破晓之时」独立阵营；优先拆建筑和城市，没有时打单位。 <!-- unlock: -->',
    '**破晓造物**：凝胶团块免疫「破晓之光」的这条伤害。 <!-- unlock: -->',
 '**破晓的同化**：凝胶团块击杀的非建筑单位会原地生成一个凝胶团块。 <!-- unlock: -->',
 '**破晓的呼唤**：破晓之时阵营的回合开始时，在场上随机陆地生成一个凝胶团块。 <!-- unlock: -->',
    '## 常态 <!-- unlock: -->',
 '**常态**：连续 10 圈（每人各走一次算一圈）里既没有城市升时代、也没有任何一方的单位种类数刷新历史最高，就进入「常态」：此后每个 round 开始时随机召唤一只未进场的收容物进场；再出现一次时代升级或单位种类数新高就解除，并重新数 10 圈。 <!-- unlock: -->',
    '## 死亡终结 <!-- unlock: -->',
 '**死亡终结**：单位生命值变成 0 时不会死去（建筑和城市不受影响、不算击杀），而是获得永恒负面「身后事」：每个单位自己的回合开始时积累 10×n² 点疯癫度（n 为死后时间，从 0 开始），视野 +⌈疯癫度^(1/10)⌉；疯癫度超过最大生命时陷入疯狂、转为「死者」阵营（随机移动、随机攻击）。这一切会被现实稳定光环无效化——光环覆盖处照常死亡。 <!-- unlock: -->',
    '## 幸运儿 <!-- unlock: -->',
 '**幸运儿**：进场时挂给场上**当前血量最低**的单位（血量并列随机挑一个）。敌人的视野里能攻击到的目标多于一个时，敌人不能选中幸运儿作为主目标；只剩幸运儿一个时照常能打（溅射和范围效果不拦）。 <!-- unlock: -->',
    '## 勺子 <!-- unlock: -->',
 '**勺子**：拥有者每个自己方回合开始时，最大生命上限 −1 并失去 1 点生命；上限被减到 0 就死。被敲死的单位会把这条能力交给同图最近的其他单位（不分阵营）；同图没有别的单位就随机交给别张图上的一个单位。 <!-- unlock: -->',
    '## 渡劫者 <!-- unlock: -->',
 '**渡劫者**：受到名字里含「雷」或「电」的来源伤害时（「引雷」爆发那一下也算，它就叫引雷），护盾之后剩下的伤害降到 1 点，并回复 10 点生命、清空引雷（被护盾全吃掉不算）。持有者每回合开始叠 1 层「引雷」；自己回合结束时按层数 n 承受 10×n² 点物理伤害（吃护甲），并溅射半径 n 内所有单位（不分阵营，各吃 10×n² 物理伤害）。 <!-- unlock: -->',
    '## 曲速泡 <!-- unlock: -->',
 '**曲速泡**：一只 6×6、全是浅流的空间（船也能开进来）。泡内左下角 4 格是入口，右上角 4 格是出口；进场时地球上也随机 4 格成为入口、随机 4 格成为出口（除城市格以外随机）。 <!-- unlock: -->',
    '**传送**：单位走上传送点，就会在对面那格造出一个完全相同的复制品（对面格被别的单位占着就不生成）。传送点上是两个一样的单位：**任意一方离开传送点格**，另一方就受到无视护甲的最大生命 101% 伤害。 <!-- unlock: -->',
    '## 死境之门 <!-- unlock: -->',
    '**死境之门**：地球上每隔 30~40 圈会随机出现一扇「死境之门」（同时最多 1 扇）。走到它**相邻格**的任何非「死境之门」席位的单位，会被传进「死境」。死境之门被摧毁时，所有生门都会关闭。 <!-- unlock: -->',
    '**死境**：一片由平原和高山组成的空间，中央 3×3 是「巢穴」（黑色，其余同平原）。死境里有 4~8 扇「生门」：走到生门相邻格的「死境之门」席位单位会传回地球的死境之门旁；其他单位站在生门旁时，可以在「动作」里选择「传送」或「关闭生门」。所有生门都关闭时，死境之门也随之消失。 <!-- unlock: -->',
    '**黑色人影**：死境里的衍生物，常态隐形、出手后现形。攻击命中时会夺取对方的**心脏**（放进自己背包），被命中的单位获得「心脏缺失」（每回合受到 200 点无视护甲伤害，持续 10 回合）——黑色人影不会主动攻击带「心脏缺失」的单位。带着心脏回到巢穴放下：在「死境之门」席位的回合末，巢穴里的心脏会被消耗并化作等量的黑色人影。死境里一只黑色人影都不剩时，会随机位置补生一只。 <!-- unlock: -->',
    '**心脏**：可以被玩家捡走，拾取后「使用」即销毁（没有其他效果）。 <!-- unlock: -->',
    '## 无限空间 <!-- unlock: -->',
    '**无限空间**：一张和地球一样大的空间，边界是周期性的——走出边界会从对面回来（走、视线、射程都绕）。 <!-- unlock: -->',
    '**吞人**：每个圈开始时有 1/10 概率吞人——随机吞一个地球上的非建筑单位（不分阵营），落进空间里一个它能站立的随机格。 <!-- unlock: -->',
    '**地形刷新**：每 turn 末，空间里所有阵营视野之外的格子按高度换成地球此刻存在的非城市地形——高度越接近（越接近它自己和周围邻格的高度）的地形越容易被选中，高度相同的平权；视野里的格子不动。 <!-- unlock: -->',
    '**出口**：空间里只有一个出口（一种橙红色的特殊地形）。踩上去会被随机传送到地球上可站立的格；出口和普通地形一样也会被刷新（视野外的出口会被刷掉），刷掉后会在视野外随机一格重新放一个。 <!-- unlock: -->',
    '## 资料卷 <!-- unlock: -->',
    '**翻阅**：持有资料卷的单位每 3 回合可以使用一次「翻阅」：随机把一只**未进场**的收容物召唤到场上（落点由那只收容物自己声明，做法同螺旋路的放出）。不占槽、不消耗。 <!-- unlock: -->',
  ],
  /*
   * 各收容物模块的零件（units / abilities / unitAi / marks / terrainDefs / items）走同一个拼装函数。
   * `SUPER_SENSE_ABILITY`（包内共用能力）不属于任何一只收容物，放在最后补进来。
   */
  ...(() => {
    const assembled = assembleContainment([...CONTAINMENT_MODULES]);
    return { ...assembled, abilities: [...(assembled.abilities ?? []), SUPER_SENSE_ABILITY] };
  })(),
  /*
   * 规则书「涂黑」的解锁表（2026-12-19）：哪条规则、哪个词条要通关哪一关才显示。
   * 全写在 `./manual-unlocks.ts` 里——核心规则只认识"条件不满足就涂黑"。
   */
  manualUnlocks: CONTAINMENT_MANUAL_UNLOCKS,
  /*
   * 世界规则型收容物（R4 / D 步）：`subRules` 里挂的是半衰期 / 破晓之时 / 常态 / 死亡终结
   * （见 `./proving-rule.ts` 的 `CONTAINMENT_SUB_RULES`）。**只有世界规则型**走这里。
   */
  subRules: CONTAINMENT_SUB_RULES,
};

/*
 * 「未进场的收容物」候选清单：螺旋路触发时用来随机挑一只"没进场的"。
 * 清单 = 本包全部收容物：各模块的兵种 / 物品 / 地形 + 子条目（世界规则）；哪个「在场」由
 * `spiral-road/release.ts` 扫描全场判定（地图/单位/掉落/背包/能力/已启用规则）。
 * `hidden: true` 的测试子条目不算正式收容物，不进清单。
 *
 * 同一只收容物可能有多种形态：**每种形态**定义上都可用 `traits['containment:anomaly']`
 * 写下它属于哪一只收容物（兵种 `UnitTypeDef.traits` / 地形 `TerrainDef.traits`；
 * 否决人类和卵都写 `chicken-human`，献祭池地形和收割者都写 `sacrifice-pool`）——
 * 候选按 anomaly id **去重**，只列一条（`forms` 里记下它的全部形态，扫描时按这个查）。
 */
export function buildUnfieldedCandidates(): Array<{
  kind: ExternalKind;
  id: string;
  name: string;
  forms: Array<{ kind: ExternalKind; id: string }>;
  main: { kind: ExternalKind; id: string };
}> {
  const out: Array<{
    kind: ExternalKind;
    id: string;
    name: string;
    forms: Array<{ kind: ExternalKind; id: string }>;
    main: { kind: ExternalKind; id: string };
  }> = [];
  const byAnomaly = new Map<string, (typeof out)[number]>();
  /*
   * 每只收容物的**主体**（进场时真正放出来的那一个形态）：
   * 变体 / 衍生物（卵、收割者、可移动现实稳定锚、单兵现实稳定锚、弹力球物品……）
   * 只参与「在场」扫描，**不会被选中进场**。
   */
  const ANOMALY_MAIN: Record<string, { kind: ExternalKind; id: string }> = {
    'chicken-human': { kind: 'unit', id: 'chicken-human' },       // 不是卵
    'sacrifice-pool': { kind: 'terrain', id: 'sacrifice-pool' },  // 不是收割者
    'reality-anchor': { kind: 'unit', id: 'reality-anchor' },     // 不是可移动形态 / 单兵物品
    'bouncy-ball': { kind: 'unit', id: 'bouncy-ball' },           // 不是物品形态
    'dawn-time': { kind: 'rule', id: 'dawn-time' },               // 世界规则本身（不是凝胶团块）
    'normal': { kind: 'rule', id: 'normal' },                    // 世界规则本身（没有衍生物）
    'death-end': { kind: 'rule', id: 'death-end' },              // 世界规则本身（没有衍生物）
    'lucky': { kind: 'ability', id: 'lucky' },                    // 能力型：这条能力就是收容物本体
    'spoon': { kind: 'ability', id: 'spoon' },                    // 能力型：这条能力就是收容物本体
    'tribulation': { kind: 'ability', id: 'tribulation' },        // 能力型
    'warp-bubble': { kind: 'space', id: 'warp-bubble' },          // 异空间型：曲速泡（这张图就是收容物本体）
    'death-gate': { kind: 'space', id: 'death-gate' },            // 异空间型：死境之门（死境图就是收容物本体）
    'infinite-space': { kind: 'space', id: 'infinite-space' },    // 异空间型：无限空间（空间图就是收容物本体）
  };
  const addForm = (kind: ExternalKind, id: string, name: string, anomaly?: unknown) => {
    const key = typeof anomaly === 'string' && anomaly.length > 0 ? anomaly : id;
    let entry = byAnomaly.get(key);
    if (!entry) {
      entry = { kind, id: key, name, forms: [], main: ANOMALY_MAIN[key] ?? { kind, id } };
      byAnomaly.set(key, entry);
      out.push(entry);
    }
    if (!entry.forms.some((f) => f.kind === kind && f.id === id)) entry.forms.push({ kind, id });
  };
  for (const m of CONTAINMENT_MODULES) {
    /* 地形先收集：它才是"这只收容物的本体"（`forms[0]` = 主形态，`id`/`name` 取第一形态）。
     * 螺旋路是地形型收容物，定义上没写 traits，这里按 id 补一个 anomaly 归并键。 */
    for (const t of m.terrainDefs ?? []) if (!t.hidden) addForm('terrain', t.id, t.name, t.traits?.['containment:anomaly'] ?? t.id);
    for (const u of m.units ?? []) addForm('unit', u.id, u.name, u.traits?.['containment:anomaly']);
    for (const it of m.items ?? []) if (!it.hidden) addForm('item', it.id, it.name, it.traits?.['containment:anomaly']);
    /* 能力型收容物：能力 = 收容物本体。带 `onAbilityEnteredFromOutside` 的模块，
     * 它的每条能力就是一只收容物（lucky / spoon …）。 */
    if (m.hooks?.onAbilityEnteredFromOutside) {
      for (const ab of m.abilities ?? []) addForm('ability', ab.id, ab.name, ab.id);
    }
    /* 异空间型收容物（2026-12-25）：这个模块带的每张图就是一只收容物本体（kind: 'space'）。
     * 带 `onSpaceEnteredFromOutside` 的模块才登记（和上面能力型同一个写法）。 */
    if (m.hooks?.onSpaceEnteredFromOutside) {
      for (const sp of m.spaces ?? []) addForm('space', sp.id, sp.name, sp.id);
    }
  }
  for (const r of CONTAINMENT_SUB_RULES) {
    if (!r.hidden) addForm('rule', r.id, r.name, (r as { traits?: Record<string, unknown> }).traits?.['containment:anomaly']);
    /* 2026-12-24 R4 / D 步：子条目也能带兵种（「破晓之时」的凝胶团块）——把它的形态也收进来，
     * 这样它在场 = 这一只收容物在场；主形态仍是那条世界规则（`ANOMALY_MAIN`）。 */
    for (const u of r.units ?? []) addForm('unit', u.id, u.name, u.traits?.['containment:anomaly']);
  }
  return out;
}

setUnfieldedCandidateSource(() => buildUnfieldedCandidates());

/* 心智竞争裁决：同一单位被多股心智动作（恐惧、勾魂、面具吸引）抢时，
 * 按信息深度比大小——低深度的全部无效（`mind-pull.ts`）。这里登记收容包自己那两股。 */
registerMindPullSource({ id: 'statue-gaze', targets: (s, player) => statueGazeTargetsOf(s, player) });
registerMindPullSource({ id: 'eel-fear-aura', targets: (s, player) => fearAuraTargetsOf(s, player) });
registerMindPullSource({ id: 'possession-mask-pull', targets: (s, player) => maskAuraTargetsOf(s, player) });

/* 占据面具「进背包就自动戴上」已改由能力 `possession-mask-wearer`
 * 的 `onEquip` 钩子做（见 `mask/abilities.ts`）——`item-added-hook` 那套按 id 判的入口退役。 */
