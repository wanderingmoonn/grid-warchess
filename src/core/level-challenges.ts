/**
 * 关卡模式「困难模式 / 三星挑战」接口与纯规则评估模块。
 *
 * ── 设计原则 ──────────────────────────────────────────────────────
 *
 * 1. **随时可挑战**：支持困难模式的关卡，进简报即可勾选 0~3 项困难要求（不要求先通关普通模式）；
 *    每达成 1 项要求获得 1 颗星（最多 3 星），跨多次挑战累计取并集，永不回退。
 * 2. **显式接口 + 自动兜底**：
 *    - 关卡作者可在 `LevelDef.challenges` 上声明最多 3 项定制挑战（修饰规则 + 通关判据）；
 *    - 未显式编写 `challenges` 的既有/自制关卡，由 `resolveLevelChallenges(level)` 按该关
 *      特征（是否有城、是否守城时限、地图规模）自动生成 3 项合理、可玩的困难挑战，
 *      新手教学只提供常规通关。
 * 3. **零侵入普通对局**：未选择困难挑战（`config.levelChallenges` 为空）时，
 *    所有修饰钩子立即短路，普通对局、旧存档与全部 AI 探针行为零变化。
 */

import { CHAPTERS } from '../levels/chapters.ts';
import type { LevelDef } from './level.ts';
import { terrainNameOf } from './terrain-defs.ts';
import { boardOf, EARTH } from './board.ts';
import type { GameState, MatchConfig, PlayerId, Unit } from './types.ts';
import { eraDef } from './config.ts';
import { baseUnitType } from './unit-variant.ts';

/** 困难模式生效的规则增难修饰（可选：开局与战斗实时生效） */
export interface LevelChallengeModifier {
  /** 敌方非建筑单位生命加成百分比（如 25 表示 +25% 血量） */
  enemyHpPct?: number;
  /** 敌方单位攻击加成百分比（如 15 表示 +15% 攻击） */
  enemyAtkPct?: number;
  /** 敌方非建筑单位护甲固定加成（如 1 表示 +1 甲） */
  enemyArmorBonus?: number;
  /** 敌方开局额外金币（仅对有城席位生效） */
  enemyGoldBonus?: number;
  /** 玩家开局金币比例（百分比，如 50 表示开局金币减半） */
  playerGoldPct?: number;
  /**
   * 玩家开局金币**固定为这个数**（2027-01-02 加；C-7「囊中羞涩」用：开局金币减少到 200）。
   * 和 `playerGoldPct` 同时写时取更少的那个（% 折扣先算，再和这个数取小）。
   */
  playerGoldFlat?: number;
  /** 禁止玩家升级城市时代 */
  forbidUpgrade?: boolean;
  /** 强制开启战争迷雾（覆盖关卡原本的 fog: false） */
  forceFog?: boolean;
  /** 禁止玩家额外生产指定兵种 id */
  banUnits?: string[];
  /**
   * 开局**从玩家手里拿掉**若干单位（2026-12-09）。
   *
   * 用来表达"兵微将寡"这类要求：普通模式多给一个兵，选上这条就抽掉它。
   * 只动玩家席位（`isPlayerSeatInChallenge`），敌方部署不受影响；
   * 按兵种计数，从后往前抽（部署列表里排在后面的先走）。
   */
  removePlayerUnits?: Array<{ type: string; count?: number }>;
  /**
   * 敌方某种兵的**射程 / 视野**加成（2026-12-09）。
   *
   * 注意口径：改的是**本局该兵种的定义**（`state.unitTypes[type]`），不是逐单位。
   * 射程/视野在引擎里只有兵种一级（没有逐单位覆盖），所以这里只能这么写。
   * 因此作者要保证**玩家不会用同一个兵种**——否则玩家也会被加强。
   * 「来路不明的人」是安全的：玩家用长弓，敌人用弓手。
   */
  enemyTypeStats?: Array<{ type: string; range?: number; vision?: number }>;
  /**
   * 开局在地图上**额外给敌方摆几个兵**（2026-12-09）。
   *
   * 走的是和 `deploy` 一样的落位判定：站不住会跳过并写战报。
   * 兵种可以引用户外/关卡自定义兵种（关卡 `units` 里定义的）。
   */
  extraEnemyUnits?: Array<{
    type: string;
    x: number;
    y: number;
    /** 单兵 AI（和 `deploy` 里那两个字段同义） */
    aiProfile?: string;
    aiAutonomy?: number;
  }>;
  /**
   * 开局在地图上**额外给玩家摆几个兵**（2027-01-02 加；C-7「巨型海鳗」的困难词条
   * 「迷失之人」用：开局在海鳗附近放一些**玩家自己阵营**的兵——它们会被记忆修改改阵营、
   * 被恐惧光环吓跑，变成骚扰玩家的人）。
   *
   * 语义和 `extraEnemyUnits` 对称：走 `deploy` 同款落位判定，站不住跳过并写战报；
   * 归**玩家席位**（`isPlayerSeatInChallenge` 的那一席）。
   */
  extraPlayerUnits?: Array<{
    type: string;
    x: number;
    y: number;
    aiProfile?: string;
    aiAutonomy?: number;
  }>;
  /**
   * 开局把**敌方某种兵整体挪一段**（2026-12-09）。
   *
   * 用来写"敌方信使初始距离更远"这类要求：不改 `deploy` 里的原坐标，
   * 只在勾选困难时把场上的兵往一个方向推。落点站不住就**保留原位**并写战报，
   * 不会把人塞进水里或者塞到别人身上。
   */
  shiftEnemyUnits?: Array<{ type: string; dx?: number; dy?: number }>;
  /**
   * 玩家**同时拥有的非建筑单位上限**（2026-12-09，「三千越甲」用）。
   *
   * 超过就不再允许生产（城市产兵直接拒），已有单位不受影响——
   * 这条改的是"养得起多少人"，不是"抹掉你的人"。
   */
  maxPlayerUnits?: number;
  /**
   * 困难词条「产能爬坡」（2026-12-15）：
   * 玩家**每造一次**某个兵种，该兵种的金币成本就乘 1.1，多次叠乘。
   *
   * 只作用于玩家方、按兵种各自累计；向上取整。
   * 例：100 金 → 第 2 个 110 → 第 3 个 121 → 第 4 个 134……
   * 只涨**金币**那一段（多资源扩展的粮/材不涨）。
   */
  risingCost?: boolean;
  /**
   * 困难词条「产能过热」（2026-12-15 晚更新，用户改口径）：
   * 玩家每造出某个兵种，该兵种的金币成本倍率 **+1.5**（上不封顶）；
   * **玩家自己的每个回合开始时** -0.5，下限 1。
   *
   * 只作用于玩家方、按兵种各自算；向上取整。
   * 例子：原价 100 → 造一个后 2.5 倍（250）→ 顶着再造就 4 倍（400）→
   * 自己的下一个回合开始时回落 0.5。
   * 对手的回合**不会**让倍率变凉（冷却挂在"玩家自己的回合开始"这个点上）。
   * 和「产能爬坡」同时勾时两者相乘。
   */
  productionOverheat?: boolean;
  /**
   * 困难词条「两城俱全」（2026-12-15，4-4 用）：
   * 关卡里我方**任意一座城丢了就判负**（普通玩法要两城全毁才输）。
   *
   * 由 `checkWinner` 读 `cityLostSeats` 判（城塌之后 owner 置空、`cityHp`
   * 又回到另一座城的血，写成事件抓不到）。
   */
  loseOnCityLost?: boolean;
  /**
   * 困难词条「涉水而过」（2026-12-15）：
   * 开局把所有**地形桥**都变成浅流（桥面拆掉、桥的底座改浅流）。
   *
   * 实现上就是建局后自动跑一段「把所有带桥的格子改成 shallow」的地形事件。
   */
  bridgeToShallow?: boolean;
  /**
   * 困难词条「崎岖难行」（2026-12-30，C-4 用）：**开局把某种地形改成另一种**。
   *
   * 例：`terrainBoost: [{ from: 'plain', to: 'hill' }]` —— 把所有平原变成丘陵（路更难走）。
   * 可选 `area`（只改这个矩形区域里的格子，含端点）+ 可选 `when`（按坐标再筛一层，
   * 让同一个 `to` 之外还能混着几种难走的地形）——用在「只把*通往血池的路*变难走」上。
   * 走和关卡地形事件（`applyTerrainEvent`）同一条路：只改 `terrain` 字段、保留城/桥不动，
   * 不经过异常场裁决（这是关卡自己的开局修饰，不是「别的机制」在改地形）；
   * 和「涉水而过」同一个时段（建局最后、摆完兵之后）统一改，改完刷新视野记忆。
   * 只认地球（关卡事件的 `terrain` 动作也只作用地球）。
   */
  terrainBoost?: Array<{
    from: string;
    to: string;
    /** 只改这个矩形里的格子（含端点）；不写 = 整张图 */
    area?: { x0: number; y0: number; x1: number; y1: number };
    /**
     * 只改「到 `at` 这格的距离（切比雪夫距离 `max(|dx|, |dy|)`）在 `[min, max]` 之间」的格子。
     * 用 = 「围着某个点扩 N 层」：C-4「崎岖难行」把血池（4×4）外面 5 层全变成难走地形，
     * 把池子围成一圈墙，绕不过去。
     */
    ring?: { at: [number, number]; min?: number; max: number };
    /** 按坐标筛选：`mod: [n, r]` 表示 `(x + 2y) % n === r` 的格子才改（x、y 都参与） */
    when?: { mod?: [number, number] };
  }>;
  /**
   * 困难词条「只认击杀」（2026-12-30，C-3 第 3 星「直捣黄龙」用）：
   * 这一局里**「守到第 N 轮」（survive）不算胜利**——只剩别的胜利条件（比如打掉某只兵/某建筑）。
   * 由 `singleGoalWinner` 的 survive 分支读：激活时 survive 恒不成立。
   * 卡片上显示的标签是「不能靠守赢」（`challengeModifierTags`）。
   */
  forbidSurvive?: boolean;
  /**
   * 这一类胜利目标**只在还没达成某些事时**才算（2026-12-31 加；C-5a 半衰期「围魏救赵」用：
   * 「占领敌城提前取胜」——占领敌城之前照常能守到轮数赢，占了敌城就只认它）。
   * 目前只认 `'survive'`：激活时，`survive` 目标只有在**还没达成任何 `takeCity` 目标**时才算成立。
   * 由 `singleGoalWinner` 的 survive 分支读。
   */
  forbidSurviveOn?: 'takeCity';
  /**
   * 困难词条「守得更久」：`survive` 胜利条件要**多守 N 轮**才能赢（2027-01-02 加；C-8「不灭孽蜥」用）。
   * `singleGoalWinner` 的 survive 分支读：判定用 `untilTurn + extraSurviveRounds`。
   * 多个词条同时写时累加。
   */
  extraSurviveRounds?: number;
}

/** 困难模式通关时的星级判定条件 */
export type LevelChallengeCheck =
  /**
   * 在第 `max` **轮**内取得胜利（`state.round <= max`）。
   *
   * 2026-12-27 晚用户：原来这个叫 `maxTurns`，判的是 `state.turn`（行动序号，
   * 两人局里一轮涨两下），卡面和文案却写"第 N 回合"，对不上顶栏的轮数。
   * 现在按轮判（`state.round`：双方各行动一次算一轮）；字段名也改成 `maxRounds`。
   * 老地图上的旧写法 `maxTurns` 仍然认（`evaluateChallenges` 里两个都读），
   * 但新写的挑战一律用 `maxRounds`。
   */
  | { kind: 'maxRounds'; max: number }
  /** 我方阵亡非建筑单位不超过 `max` 个（`0` 即零损通关） */
  | { kind: 'maxLosses'; max: number }
  /** 我方城池全程未失守（没有被攻破/变废墟） */
  | { kind: 'noCityLost' }
  | { kind: 'holdHalfWall' }
  /**
   * 通关时敌方（非我方席位）的城**都没有了**（被打掉或占领都算）——2026-12-31 加；
   * C-5a 半衰期「围魏救赵」用：配合 `modifier.forbidSurviveOn: 'takeCity'`，
   * 占领敌城就提前赢、整颗星就是它。和 `takeCity` 目标同一套判法（看归属，不看坐标）。
   */
  | { kind: 'takeCityAll' }
  /**
   * 通关时我方**至少有 `count` 座时代 ≥ `era` 的城市**（2026-12-31 加；C-5b「破晓之时」的
   * 困难三星第一颗「信息化」用：胜利时手里有 ≥ 2 座时代 6 的城市）。
   * 只数还归我方、没变废墟（`!ruined`）的城；没打完显示进度，通关才定星。
   */
  | { kind: 'cityEraCount'; count: number; era: number }
  | { kind: 'waxHandover'; max: number }
  /** 通关时我方至少存活 `min` 个非建筑单位 */
  | { kind: 'minAlive'; min: number }
  /** 通关时我方手上至少剩余 `min` 金币 */
  | { kind: 'minGold'; min: number }
  /**
   * 这一局里我方**任意一个回合**的收入结算至少 `min` 金（2026-12-31 加，C-5a「备战充足」用）。
   * 看的是**增量**不是存量：收入在 `settleIncome` 时记进 `state.incomeTally[席位]`（是结算当场那一笔，
   * 不受半衰期这类「结算后再动资源」的规则影响——半衰期砍的是手里剩下的钱，砍不到这回合挣了多少）。
   * 任意一回合达标就算达成（历史最大）；通关（赢了）才给星。
   */
  | { kind: 'incomeMin'; min: number }
  /** 全程未升级城市时代 */
  | { kind: 'noUpgrade' }
  /** 仅需勾选对应增难修饰并获胜即可得星（不写 check 时的默认行为） */
  | { kind: 'clearWithModifier' }
  /**
   * 我方**击杀数最多的兵种**必须是 `type`（2026-12-09，等效 MVP）。
   *
   * 读的是 `killTally`（按兵种累计），所以死掉的兵的人头也算——
   * "戟兵打得最凶"不该因为那个戟兵最后阵亡就失效。
   * 并列也算达成：只要最高击杀数被这个兵种拿到即可；全员 0 杀时算失败。
   */
  | { kind: 'topKillerType'; type: string }
  /**
   * 在 `withinTurns` 个行动序号之内击杀至少 `count` 个敌军（2026-12-09）。
   *
   * "两回合内杀掉三个"这类节奏要求。**注意口径是行动序号**：
   * 双方各走一次算 2，所以"两回合"通常写 4。
   */
  | { kind: 'killWindow'; count: number; withinTurns: number }
  /** 首名守军达到进化终点的时限，或胜利时必须存活的满级守军数。 */
  | { kind: 'musouPeakBy'; turn: number }
  | { kind: 'musouPeakAlive'; min: number }
  /** 关卡记录的事件不可触发。进度读数分别用于未触发、已触发，默认表示越线。 */
  | { kind: 'avoidEvent'; eventId: string; progress?: [string, string] }
  /** 胜利前完成全部指定事件，顺序和所用轮数不限。 */
  | { kind: 'requireEvents'; ids: string[] }
  /** 两条指定事件应在同一个己方回合首次触发。 */
  | { kind: 'sameTurnEvents'; first: string; last: string }
  /** 我方**该兵种零阵亡**（2026-12-09，「保护臼炮」这类要求） */
  | { kind: 'noLossOfType'; type: string }
  /**
   * 地图上某种地形的格数**不超过 `max`**（2026-12-30，C-4「池子别扩太大」用）。
   *
   * 只数地球那张图（`state.tiles`，关卡事件与献祭池扩散都只作用地球）。
   * 对局中显示当前格数；一旦超过就算失败（不必等到结算），赢了才算拿到星。
   */
  | { kind: 'terrainMax'; terrain: string; max: number }
  /**
   * 指定敌方兵种（`types`）的每一次死亡，击杀者都必须有魔法攻击力
   * （2027-01-02 加，C-6「否决人类」的困难星「奇术打击」用；只针对**卵**，否决人类本体不判）。
   *
   * 记账由规则层 `killUnit` 写进 `state.levelState.historic.magicKills[types]`（按被击杀兵种）：
   * `bad` 记「非魔法击杀」数，`total` 记总击杀数；关卡 `winner` 定了才算通过（有 bad 即刻失星）。
   * 「魔法击杀」= 击杀者兵种魔攻 > 0，**或**这一下带 `magical` 标记（技能写明是魔法伤害，如陨卵）。
   */
  | { kind: 'magicKills'; types: string[] }
  /**
   * 这些兵种（`types`）在场数量**全程不超过 `max`**（2027-01-02 加，C-6「种群控制」用：
   * 否决人类不超过 5 个）。规则层每手动作结算完记 `state.levelState.historic.unitPeak[types]`
   * 的**历史最高**；超过一次即失星（不必等通关），通关时没超过才算通过。
   */
  | { kind: 'unitMax'; types: string[]; max: number }
  /** 预留扩展点：按注册表 id 调用自定义星级判定器 */
  | { kind: 'custom'; id: string };

/** 单条困难通关要求（1 项 = 1 颗星，每关最多 3 项） */
export interface LevelChallenge {
  /** 关卡内唯一标识（如 'fast' / 'low-loss' / 'iron-foe'），用于进度持久化 */
  id: string;
  /** 简短标题（4~8 字） */
  title: string;
  /** 一句话说明，展示在简报勾选卡与悬停提示 */
  desc: string;
  /** 勾选增难修饰时显示在战场的短提示，详细规则仍以 desc 为准。 */
  hint?: string;
  /** 可选：本项带来的实时增难修饰 */
  modifier?: LevelChallengeModifier;
  /** 可选：通关判据，缺省按 `clearWithModifier` 处理 */
  check?: LevelChallengeCheck;
}

export type ChallengeEvalStatus = 'pending' | 'pass' | 'fail';

export interface ChallengeEvalResult {
  id: string;
  title: string;
  desc: string;
  status: ChallengeEvalStatus;
  /** 对局中或结算时的简短状态读数（如 "剩 6 步" / "已损 0/1"） */
  progressText?: string;
  /** 顶栏和详情共用判定时的原始数值。达标后仍要赢下对局才能得星。 */
  meter?: { label: string; value: number; goal: number; met?: boolean; best?: number; remaining?: boolean; clock?: 'round'; floor?: number };
}

export type CustomChallengeEvaluator = (
  state: GameState,
  me: PlayerId,
  challenge: LevelChallenge,
) => { status: ChallengeEvalStatus; progressText?: string };

const customEvaluators = new Map<string, CustomChallengeEvaluator>();

/** 注册自定义困难挑战判定器（给扩展包或特殊关卡留出零侵入接口） */
export function registerChallengeEvaluator(id: string, fn: CustomChallengeEvaluator): void {
  customEvaluators.set(id, fn);
}

/** 一关最多允许的困难挑战数（对应 3 颗星） */
export const MAX_LEVEL_CHALLENGES = 3;

const tutorialLevelIds = new Set(CHAPTERS.filter((chapter) => chapter.kind === 'tutorial')
  .flatMap((chapter) => chapter.nodes.map((node) => node.levelId)));

/** 按关卡 ID 判断，旧存档里的关卡快照也沿用当前的新手教学规则。 */
export function supportsLevelChallenges(level: LevelDef): boolean {
  return !tutorialLevelIds.has(level.id);
}

/** 推算关卡里玩家操作的主席位（第一个非 AI 席位，默认 'A'） */
export function primaryPlayerSeatOfLevel(level: LevelDef): PlayerId {
  const count = level.seats?.count ?? 2;
  const seats: PlayerId[] = (['A', 'B', 'C', 'D'] as PlayerId[]).slice(0, count);
  const ai = new Set(level.seats?.ai ?? []);
  return seats.find((p) => !ai.has(p)) ?? 'A';
}

/** 推算该关玩家是否拥有城市（2026-12-18 第 3 步：删了 cityless，直接看城位） */
function playerHasCityInLevel(level: LevelDef, seat: PlayerId): boolean {
  if (seat === 'A') return level.map.citiesA.length > 0;
  if (seat === 'B') return level.map.citiesB.length > 0;
  return (level.seats?.cities?.[seat as 'C' | 'D']?.length ?? 0) > 0;
}

/**
 * 当前是第几轮（`state.round`：双方各行动一次算一轮）。
 * 老存档没记 `round` 时按行动序号和席位数反推（和 `updateTopbar` 的兜底一致）。
 */
function roundOf(state: Pick<GameState, 'round' | 'turn' | 'seats'>): number {
  if (state.round && state.round > 0) return state.round;
  const seats = typeof state.seats === 'number' && state.seats > 0 ? state.seats : 2;
  return Math.max(1, Math.ceil(state.turn / seats));
}

/**
 * 限时挑战的说明。按**轮**计数（`state.round`：双方各行动一次算一轮，移动、生产或射击不另计）——
 * 2026-12-27 早用户：括号里那句"双方轮流计数，移动和攻击不另计"是常识，不写出来；
 * 2026-12-27 晚用户：原来判的是 `state.turn`（行动序号），一轮涨两下，是错的，改成判轮。
 */
export function winByTurn(max: number, objective = '取胜'): Pick<LevelChallenge, 'desc' | 'check'> {
  return {
    desc: `最迟在第 ${max} 回合${objective}`,
    check: { kind: 'maxRounds', max },
  };
}

/**
 * 为没有手写 `challenges` 的关卡生成 3 项适配该关结构的默认困难要求，
 * 用于支持困难模式的关卡。
 */
export function defaultChallengesForLevel(level: LevelDef): LevelChallenge[] {
  const me = primaryPlayerSeatOfLevel(level);
  const hasCity = playerHasCityInLevel(level, me);
  const surviveGoal = (level.goals ?? []).find((g) => g.kind === 'survive' && g.seat === me);
  const mapSpan = Math.max(level.map.w, level.map.h);
  const wax = level.goals?.find(g => g.kind === 'waxBelow' && g.seat === me);
  const handover = wax && level.events?.find(e => e.do.some(a => a.kind === 'aiControl' && a.seat === me));
  const limit = Math.max(12, Math.min(36, mapSpan * 2), wax?.kind === 'waxBelow' ? wax.afterTurn : 0);

  // 第 1 星：节奏/防线要求（守城关改考防线完好或高存活，普通关考限步速胜）
  const c1: LevelChallenge = handover
    ? {
        // 沿用旧星位的 id。只在首次交接时记录，获胜后才发星。
        id: 'def-fast',
        title: '交接清场',
        desc: '交给 AI 值守时，场上至多剩 1 只增殖蜡像，随后获胜',
        check: { kind: 'waxHandover', max: 1 },
      }
    : surviveGoal
    ? hasCity
      ? {
          id: 'def-hold',
          title: '城池不失',
          desc: '守住全部我方城池，全程没有城池沦陷',
          check: { kind: 'noCityLost' },
        }
      : {
          id: 'def-alive',
          title: '全员坚守',
          desc: '通关时我方至少保留 2 个作战单位',
          check: { kind: 'minAlive', min: 2 },
        }
    : {
        id: 'def-fast',
        title: '速战速决',
        ...winByTurn(limit),
      };

  // 第 2 星：战损控制（无城遭遇战考零损，有城战役考阵亡不超过 2）
  const maxLoss = hasCity ? 2 : 0;
  const c2: LevelChallenge = {
    id: 'def-losses',
    title: maxLoss === 0 ? '零损通关' : '精兵少损',
    desc: maxLoss === 0 ? '通关时我方没有任何单位阵亡' : `通关时我方阵亡单位不超过 ${maxLoss} 个`,
    check: { kind: 'maxLosses', max: maxLoss },
  };

  // 第 3 星：硬核增难修饰（有城关禁升时代或强敌，无城关强敌增血增攻）
  const c3: LevelChallenge = hasCity && (level.setup?.startEra ?? 1) < 5
    ? {
        id: 'def-iron-foe',
        title: '铁壁强敌',
        desc: '敌军全员生命 +25%、攻击 +15%，且不升级时代获胜',
        modifier: { enemyHpPct: 25, enemyAtkPct: 15, forbidUpgrade: true },
        check: { kind: 'noUpgrade' },
      }
    : {
        id: 'def-elite-foe',
        title: '精锐敌军',
        desc: '敌军全员生命 +25%、攻击 +15%',
        modifier: { enemyHpPct: 25, enemyAtkPct: 15 },
        check: { kind: 'clearWithModifier' },
      };

  return [c1, c2, c3];
}

/** 获取某张关卡可用的 3 项困难挑战（优先使用关卡手写配置，否则走自动适配默认集） */
export function resolveLevelChallenges(level: LevelDef | null | undefined): LevelChallenge[] {
  if (!level || !supportsLevelChallenges(level)) return [];
  const authored = level.challenges;
  if (authored && authored.length > 0) {
    return authored.slice(0, MAX_LEVEL_CHALLENGES);
  }
  return defaultChallengesForLevel(level);
}

/** 从 MatchConfig 取出当前对局已激活的困难挑战列表 */
export function activeChallengesOfConfig(config: MatchConfig): LevelChallenge[] {
  const ids = config.levelChallenges;
  if (!config.level || !ids || ids.length === 0) return [];
  const all = resolveLevelChallenges(config.level);
  const picked = new Set(ids);
  return all.filter((c) => picked.has(c.id));
}

/** 从 GameState 取出当前对局已激活的困难挑战列表 */
export function activeChallengesOf(state: GameState): LevelChallenge[] {
  return activeChallengesOfConfig(state.config);
}

/** 判断某席位是否是困难模式里的“玩家方”（未托管或与主席位同队） */
export function isPlayerSeatInChallenge(state: GameState, seat: PlayerId): boolean {
  const level = state.config.level;
  if (!level) return seat === 'A';
  const primary = primaryPlayerSeatOfLevel(level);
  if (seat === primary) return true;
  const teams = level.seats?.teams;
  if (teams) {
    const grp = teams.find((t) => t.includes(primary));
    if (grp) return grp.includes(seat);
  }
  const ai = new Set(state.config.aiSeats ?? level.seats?.ai ?? []);
  return !ai.has(seat);
}

/** 汇总当前激活挑战对敌军的属性增幅 */
export function challengeEnemyBuffs(state: GameState): {
  hpPct: number;
  atkPct: number;
  armorBonus: number;
  goldBonus: number;
} {
  let hpPct = 0;
  let atkPct = 0;
  let armorBonus = 0;
  let goldBonus = 0;
  for (const c of activeChallengesOf(state)) {
    const m = c.modifier;
    if (!m) continue;
    if (m.enemyHpPct) hpPct += m.enemyHpPct;
    if (m.enemyAtkPct) atkPct += m.enemyAtkPct;
    if (m.enemyArmorBonus) armorBonus += m.enemyArmorBonus;
    if (m.enemyGoldBonus) goldBonus += m.enemyGoldBonus;
  }
  return { hpPct, atkPct, armorBonus, goldBonus };
}

/** 汇总当前激活挑战对玩家方的限制修饰 */
export function challengePlayerLimits(state: Pick<GameState, 'config'>): {
  goldPct: number;
  goldFlat?: number;
  forbidUpgrade: boolean;
  forceFog: boolean;
  banUnits: string[];
} {
  let goldPct = 100;
  let goldFlat: number | undefined;
  let forbidUpgrade = false;
  let forceFog = false;
  const banned = new Set<string>();
  for (const c of activeChallengesOfConfig(state.config)) {
    const m = c.modifier;
    if (!m) continue;
    if (m.playerGoldPct !== undefined) goldPct = Math.min(goldPct, m.playerGoldPct);
    if (typeof m.playerGoldFlat === 'number' && Number.isFinite(m.playerGoldFlat)) {
      goldFlat = goldFlat === undefined ? Math.max(0, Math.round(m.playerGoldFlat)) : Math.min(goldFlat, Math.max(0, Math.round(m.playerGoldFlat)));
    }
    if (m.forbidUpgrade) forbidUpgrade = true;
    if (m.forceFog) forceFog = true;
    for (const id of m.banUnits ?? []) banned.add(id);
  }
  return { goldPct, ...(goldFlat !== undefined ? { goldFlat } : {}), forbidUpgrade, forceFog, banUnits: [...banned] };
}

/** 简报和建局用相同的折扣与取整规则，0 金开局也要如实显示。 */
export function challengeOpeningGold(gold: number, pct: number): number {
  return pct < 100 ? Math.max(0, Math.floor((gold * pct) / 100)) : gold;
}

/** 汇总当前激活挑战要"拿掉"的玩家单位（按兵种累加，同兵种取最大值） */
export function challengeUnitRemovals(state: GameState): Array<{ type: string; count: number }> {
  if (!state.config.levelChallenges?.length) return [];
  const want = new Map<string, number>();
  for (const c of activeChallengesOf(state)) {
    for (const r of c.modifier?.removePlayerUnits ?? []) {
      if (!r.type) continue;
      want.set(r.type, Math.max(want.get(r.type) ?? 0, Math.max(1, r.count ?? 1)));
    }
  }
  return [...want].map(([type, count]) => ({ type, count }));
}

/** 这一局有没有勾选某条困难要求（事件条件 `challenge` 用） */
export function isChallengeActive(state: GameState, id: string): boolean {
  const { level, levelChallenges } = state.config;
  return levelChallenges?.includes(id) === true && (!level || supportsLevelChallenges(level));
}

/** 当前挑战给玩家方的**单位上限**（0 = 不限制） */
export function challengePlayerUnitCap(state: GameState): number {
  if (!state.config.levelChallenges?.length) return 0;
  let cap = 0;
  for (const c of activeChallengesOf(state)) {
    const n = c.modifier?.maxPlayerUnits;
    if (typeof n === 'number' && n > 0) cap = cap === 0 ? n : Math.min(cap, n);
  }
  return cap;
}

/** 某席位当前是否因困难挑战而被禁止升级时代 */
export function isChallengeUpgradeForbidden(state: GameState, seat: PlayerId): boolean {
  if (!state.config.levelChallenges?.length) return false;
  if (!isPlayerSeatInChallenge(state, seat)) return false;
  return challengePlayerLimits(state).forbidUpgrade;
}

/** 某席位生产某兵种是否被困难挑战禁用 */
export function isChallengeUnitBanned(state: GameState, seat: PlayerId, typeId: string): boolean {
  if (!state.config.levelChallenges?.length) return false;
  if (!isPlayerSeatInChallenge(state, seat)) return false;
  if (challengePlayerLimits(state).banUnits.includes(typeId)) return true;
  /*
   * 「某兵种零阵亡」类挑战（`noLossOfType`）附带**禁止玩家再造这个兵种**（2026-12-15）。
   *
   * 为什么：玩家能自己造炮艇/臼炮的话，打赢了也分不清场上那条船是不是开局那两条；
   * "一条都不许沉"会变成"沉的只是我新造的"，判据就散了（4-3 油港 玩家能造船，
   * 用户报的）。自动禁掉，口径只剩"开局发的那几条，一条都不能沉"。
   */
  for (const c of activeChallengesOf(state)) {
    if (c.check?.kind === 'noLossOfType' && c.check.type === typeId) return true;
  }
  return false;
}

/**
 * 困难词条「产能爬坡」开关（只认勾了这个词条的挑战）。
 */
export function isRisingCostActive(state: Pick<GameState, 'config'>): boolean {
  if (!state.config.levelChallenges?.length) return false;
  return activeChallengesOfConfig(state.config).some((c) => c.modifier?.risingCost === true);
}

/**
 * 困难词条「产能过热」开关（只认勾了这个词条的挑战）。
 */
export function isProductionOverheatActive(state: Pick<GameState, 'config'>): boolean {
  if (!state.config.levelChallenges?.length) return false;
  return activeChallengesOfConfig(state.config).some((c) => c.modifier?.productionOverheat === true);
}

/**
 * 困难词条「涉水而过」开关（只认勾了这个词条的挑战）。
 */
export function isBridgeToShallowActive(state: Pick<GameState, 'config'>): boolean {
  if (!state.config.levelChallenges?.length) return false;
  return activeChallengesOfConfig(state.config).some((c) => c.modifier?.bridgeToShallow === true);
}

/**
 * 产能爬坡（2026-12-16 改，用户口径）：**阶梯倍率**——第一次 ×1.01，
 * 之后每次乘的倍率再 +0.01（第二次 ×1.02、第三次 ×1.03……），
 * 也就是第 k 次（从 1 数起）乘 `1.00 + 0.01*k`。
 * 目的：前几件涨得缓、越往后越陡。
 */
export const RISING_COST_BASE_FACTOR = 1.01;
export const RISING_COST_FACTOR_STEP = 0.01;

/** 第 k 次（k 从 1 数起）爬坡乘的倍率：1.01、1.02、1.03…… */
export function risingCostStepFactor(k: number): number {
  return RISING_COST_BASE_FACTOR + RISING_COST_FACTOR_STEP * (Math.max(1, k) - 1);
}

/** 已造 `made` 次时的爬坡总倍率：连乘 1.05 × 1.06 × … */
export function risingCostMultiplier(made: number): number {
  if (made <= 0) return 1;
  let m = 1;
  for (let k = 1; k <= made; k += 1) m *= risingCostStepFactor(k);
  return m;
}
/**
 * 产能过热（2026-12-15 晚改，用户口径）：
 *   · 每造一次这个兵种，它的倍率 **+1.5**（上不封顶——顶着倍率继续造就继续加）；
 *   · 冷却只在**玩家自己的回合**里发生：每过一个自己的回合，倍率 -0.5，下限 1。
 *
 * 前两版是"归一个时间戳、按行动序号差算"——那样对手的回合也会让它凉 0.5，
 * 比玩家自己的回合凉得更快。现在改成**玩家自己的回合开始时**扣一次（由
 * `tickChallengeOverheat` 在 `doEndTurn` 把回合交给下一家时、仅当下一家是
 * 玩家席位才调用），只存当前绝对倍率 `overheat[owner][typeId]`，不存时间戳。
 */
export const OVERHEAT_STEP_UP = 1.5;
export const OVERHEAT_RECOVER_STEP = 0.5;
/** 最低回到 1 倍 */
export const OVERHEAT_MIN = 1;

/**
 * 这个兵种当前的金币成本倍率（玩家方、按兵种）。
 *
 * 两条词条各管各的倍率，最后相乘：
 *   · 产能爬坡：`1.01 × 1.02 × 1.03 × …`（第 k 次乘 `1.00 + 0.01k`，永久累计）；
 *   · 产能过热：`overheat[owner][typeId]` 存的就是当前绝对倍率（初始不存在 = 1）。
 * 没有勾任何成本类词条时返回 1（普通对局零影响）。
 */
export function challengeCostMultiplier(
  state: Pick<GameState, 'config' | 'levelState'>,
  owner: PlayerId,
  typeId: string,
): number {
  let mult = 1;
  if (isRisingCostActive(state)) {
    const made = state.levelState?.challengeCost?.built?.[owner]?.[typeId] ?? 0;
    if (made > 0) mult *= risingCostMultiplier(made);
  }
  if (isProductionOverheatActive(state)) {
    const m = state.levelState?.challengeCost?.overheat?.[owner]?.[typeId];
    if (typeof m === 'number' && m > 1) mult *= m;
  }
  return mult;
}

/**
 * 玩家**自己的回合开始时**降一次温（由 rules.ts 的 `doEndTurn` 在把手交给
 * nextPlayer 之后、当 nextPlayer 是玩家席位时调用）。
 *
 * 只对"下一个行动的人"这一席的 overheat 生效：对手的回合不会让玩家的倍率变凉。
 * 每条降到 1 就删掉（"不存在 = 1"），表不会随回合越滚越长。
 */
export function tickChallengeOverheat(state: GameState, seat: PlayerId): void {
  if (!isProductionOverheatActive(state)) return;
  const box = state.levelState?.challengeCost?.overheat?.[seat];
  if (!box) return;
  for (const typeId of Object.keys(box)) {
    const cur = box[typeId] ?? 1;
    const next = Math.max(OVERHEAT_MIN, cur - OVERHEAT_RECOVER_STEP);
    if (next <= OVERHEAT_MIN + 1e-9) delete box[typeId];
    else box[typeId] = next;
  }
}

/** 把倍率套到单价上：向上取整（玩家只会多付、不会少付）。 */
export function challengeCostWithMultiplier(gold: number, mult: number): number {
  if (mult <= 1) return gold;
  return Math.ceil(gold * mult - 1e-9);
}

/**
 * 记一次"玩家造出了某个兵种"（只在勾了产能爬坡或产能过热时生效）。
 * 由 `doRecruit` 在扣钱、放兵之后调用。
 */
export function noteChallengeProductionMade(state: GameState, owner: PlayerId, typeId: string): void {
  const rising = isRisingCostActive(state);
  const overheat = isProductionOverheatActive(state);
  if (!rising && !overheat) return;
  if (!state.levelState) state.levelState = { fired: [] };
  const cc = (state.levelState.challengeCost ??= { built: {}, overheat: {} });
  if (rising) {
    const box = ((cc.built ??= {})[owner] ??= {});
    box[typeId] = (box[typeId] ?? 0) + 1;
  }
  if (overheat) {
    const box = ((cc.overheat ??= {})[owner] ??= {});
    // 每造一次 +1.5，上不封顶（当前倍率是"顶着倍率再造也照样往上加"）
    box[typeId] = (box[typeId] ?? 1) + OVERHEAT_STEP_UP;
  }
}

/** 某席位单位享有的困难模式敌军攻击百分比加成（返回 0 表示无加成） */
export function challengeEnemyAtkPct(state: GameState, seat: PlayerId): number {
  if (!state.config.levelChallenges?.length) return 0;
  if (isPlayerSeatInChallenge(state, seat)) return 0;
  return challengeEnemyBuffs(state).atkPct;
}

/**
 * 为敌方非建筑单位施加困难模式生命/护甲加成（幂等：打标 `_challengeBuffed` 防重复叠加）。
 * 适用于开局部署、城市产兵与事件刷兵。
 */
export function applyChallengeUnitBuff(state: GameState, unit: Unit): void {
  if (!state.config.levelChallenges?.length) return;
  if (isPlayerSeatInChallenge(state, unit.owner)) return;
  const def = state.unitTypes[unit.type];
  if (!def || def.category === 'building') return;
  if (unit.custom?._challengeBuffed) return;
  const { hpPct, armorBonus } = challengeEnemyBuffs(state);
  if (hpPct <= 0 && armorBonus <= 0) return;

  if (hpPct > 0) {
    const baseMax = def.maxHp + (unit.maxHpBonus ?? 0);
    const extra = Math.max(1, Math.round((baseMax * hpPct) / 100));
    unit.maxHpBonus = (unit.maxHpBonus ?? 0) + extra;
    unit.hp += extra;
  }
  if (armorBonus > 0) {
    unit.armorBonus = (unit.armorBonus ?? 0) + armorBonus;
  }
  unit.custom = { ...(unit.custom ?? {}), _challengeBuffed: true };
}

/** 简短概括一条挑战的修饰标签（给 UI 徽章用） */
export function challengeModifierTags(c: LevelChallenge): string[] {
  const m = c.modifier;
  if (!m) return [];
  const tags: string[] = [];
  if (m.enemyHpPct) tags.push(`敌血 +${m.enemyHpPct}%`);
  if (m.enemyAtkPct) tags.push(`敌攻 +${m.enemyAtkPct}%`);
  if (m.enemyArmorBonus) tags.push(`敌甲 +${m.enemyArmorBonus}`);
  if (m.enemyGoldBonus) tags.push(`敌金 +${m.enemyGoldBonus}`);
  if (m.playerGoldPct !== undefined && m.playerGoldPct < 100) tags.push(`开局金 ${m.playerGoldPct}%`);
  if (typeof m.playerGoldFlat === 'number') tags.push(`开局金 ${Math.round(m.playerGoldFlat)}`);
  if (m.forbidUpgrade) tags.push('禁升时代');
  if (m.forceFog) tags.push('强制迷雾');
  if (m.banUnits?.length) tags.push(`禁造 ${m.banUnits.length} 兵种`);
  if (m.risingCost) tags.push('越造越贵');
  if (m.productionOverheat) tags.push('造完涨价');
  if (m.bridgeToShallow) tags.push('桥变浅流');
  if (m.loseOnCityLost) tags.push('丢城即败');
  if (m.forbidSurvive) tags.push('不能靠守赢');
  if (m.forbidSurviveOn === 'takeCity') tags.push('占城后只认占城');
  if (typeof m.extraSurviveRounds === 'number' && m.extraSurviveRounds > 0) tags.push(`多守 ${m.extraSurviveRounds} 轮`);
  if (m.terrainBoost?.length) tags.push('路更难走');
  if (m.extraPlayerUnits?.length) tags.push('开局多友军');
  return tags;
}

/** 关卡事件结算后记下首次触发的回合。复制后再写，不能改到撤销前的快照。 */
export function noteChallengeEvents(state: GameState, firedNow: ReadonlySet<string>): void {
  const ls = state.levelState;
  if (!ls || !state.config.levelChallenges?.length) return;
  for (const { check } of activeChallengesOf(state)) {
    if (check?.kind !== 'sameTurnEvents') continue;
    for (const id of [check.first, check.last]) {
      if (!firedNow.has(id) || Object.hasOwn(ls.historic?.challengeEvents ?? {}, id)) continue;
      const entry = { turn: state.turn, seat: state.current };
      ls.historic = { ...ls.historic, challengeEvents: { ...ls.historic?.challengeEvents, [id]: entry } };
    }
  }
}

/** 实时与终局评估当前所有已勾选的困难挑战 */
export function evaluateChallenges(state: GameState, me: PlayerId): ChallengeEvalResult[] {
  const active = activeChallengesOf(state);
  if (active.length === 0) return [];
  const won = state.winner === me;
  const lost = state.winner !== null && state.winner !== me;
  const losses = state.lossTally?.[me] ?? 0;

  return active.map((c) => {
    const check = c.check ?? { kind: 'clearWithModifier' };

    if (check.kind === 'custom') {
      const fn = customEvaluators.get(check.id);
      if (fn) {
        const res = fn(state, me, c);
        return { id: c.id, title: c.title, desc: c.desc, status: res.status, progressText: res.progressText };
      }
      return { id: c.id, title: c.title, desc: c.desc, status: won ? 'pass' : lost ? 'fail' : 'pending' };
    }

    if (check.kind === 'musouPeakBy') {
      const turn = state.levelState?.musouPeak?.turn;
      const met = turn !== undefined && turn <= check.turn;
      const missed = !met && (state.turn > check.turn || won);
      return {
        id: c.id, title: c.title, desc: c.desc,
        status: lost || missed ? 'fail' : won ? 'pass' : 'pending',
        meter: { label: '满级限时', value: turn ?? state.turn, goal: check.turn, met },
        progressText: turn === undefined ? `最晚第${check.turn}回合满级` : `第${turn}回合满级`,
      };
    }

    if (check.kind === 'musouPeakAlive') {
      const ids = state.levelState?.musouPeak?.unitIds ?? [];
      const living = state.units.filter((u) => u.owner === me && u.hp > 0);
      const count = living.filter((u) => ids.includes(u.id)).length;
      const missing = state.levelState?.musouRoster?.filter((slot) => !living.some((u) => u.id === slot.unitId)).length ?? 0;
      const failed = lost || living.length + missing < check.min || (won && count < check.min);
      return {
        id: c.id, title: c.title, desc: c.desc, status: failed ? 'fail' : won ? 'pass' : 'pending',
        meter: { label: '满级', value: count, goal: check.min, met: count >= check.min },
        progressText: `满级 ${count}/${check.min}`,
      };
    }

    if (check.kind === 'requireEvents') {
      const count = check.ids.filter(id => state.levelState?.fired.includes(id)).length;
      const goal = check.ids.length;
      const met = count === goal;
      return {
        id: c.id, title: c.title, desc: c.desc,
        status: lost || (won && !met) ? 'fail' : won ? 'pass' : 'pending',
        progressText: met ? '已完成' : `进度 ${count}/${goal}`,
        meter: { label: '进度', value: count, goal, met },
      };
    }

    if (check.kind === 'sameTurnEvents') {
      const seen = state.levelState?.historic?.challengeEvents;
      const first = seen?.[check.first], last = seen?.[check.last];
      const met = !!first && !!last && first.turn === last.turn && first.seat === me && last.seat === me;
      const missed = !met && (!!last || (!!first && (first.seat !== me || first.turn !== state.turn)));
      const failed = lost || missed || (won && !met);
      return {
        id: c.id, title: c.title, desc: c.desc,
        status: failed ? 'fail' : met && won ? 'pass' : 'pending',
        progressText: failed ? '未能同步' : met ? '已同步' : first ? '本回合内完成第二项' : '等待同步',
        meter: { label: c.hint ?? '同步', value: met ? 2 : first ? 1 : 0, goal: 2, met },
      };
    }

    if (check.kind === 'avoidEvent') {
      const breached = state.levelState?.fired.includes(check.eventId);
      // 指定回合才检查的事件（如咒塔召援）在触发前给出倒计时。
      const when = state.config.level?.events?.find((event) => event.id === check.eventId)?.when;
      const deadline = when && 'all' in when ? when.all.find((w) => 'kind' in w && w.kind === 'turn' && !w.op) : undefined;
      const timer = deadline && 'kind' in deadline && deadline.kind === 'turn' ? deadline : undefined;
      const time = timer?.clock === 'round' ? state.round ?? 1 : state.turn;
      const safe = !!timer && time >= timer.at && !breached;
      return {
        id: c.id, title: c.title, desc: c.desc, status: lost || breached ? 'fail' : won ? 'pass' : 'pending',
        ...(timer && time < timer.at ? { meter: { label: '剩', value: timer.at - time, goal: timer.at - 1, remaining: true, clock: timer.clock } } : {}),
        progressText: breached ? check.progress?.[1] ?? '已越线' : safe && timer.clock === 'round'
          ? '已按时完成' : check.progress?.[0] ?? '未越线',
      };
    }

    /*
     * 限时挑战：按**轮**判（2026-12-27 晚用户）。
     * 读 `state.round`（双方各行动一次算一轮），老档没记轮号就按行动序号反推。
     * 字段从 `maxTurns` 改名成 `maxRounds`；旧快照/旧存档里残留的 `maxTurns` 一并认
     * （运行时按字符串查，不走类型联合）。
     */
    const legacy = check as unknown as { kind?: string; max?: number };
    const roundLimit =
      check.kind === 'maxRounds' ? check.max : legacy.kind === 'maxTurns' && typeof legacy.max === 'number' ? legacy.max : null;
    if (roundLimit !== null) {
      const round = roundOf(state);
      const ok = round <= roundLimit;
      const status: ChallengeEvalStatus = !ok || lost ? 'fail' : won ? 'pass' : 'pending';
      const label = state.config.level?.goals?.some(g => g.kind === 'survive' && g.clock === 'round') ? '轮次' : '总回合';
      const progressText = ok ? `${label} ${round}/${roundLimit}` : `已超时 ${round}/${roundLimit}`;
      return {
        id: c.id, title: c.title, desc: c.desc, status, progressText,
        meter: { label, value: round, goal: roundLimit },
      };
    }

    if (check.kind === 'terrainMax') {
      /* 地球那张图上这种地形有多少格——献祭池扩散 / 关卡地形事件都只作用地球 */
      let count = 0;
      for (const t of boardOf(state, EARTH).tiles) if (t && t.terrain === check.terrain) count += 1;
      /* 看**历史峰值**（`levelState.historic.terrainPeak`，由规则层每手记）：中途长到上限以上又缩回去（比如
       * 收割者被清、池子被覆盖）也算失败——守到最后池子没长回来也不能算数。 */
      const peak = Math.max(state.levelState?.historic?.terrainPeak?.[check.terrain] ?? 0, count);
      const ok = peak <= check.max;
      const status: ChallengeEvalStatus = !ok || lost ? 'fail' : won ? 'pass' : 'pending';
      const name = terrainNameOf(check.terrain) ?? check.terrain;
      return {
        id: c.id, title: c.title, desc: c.desc, status,
        progressText: `${name} ${count}/${check.max} 格（最高 ${peak}）`,
        meter: { label: `${name}格数`, value: count, goal: check.max, met: ok },
      };
    }

    if (check.kind === 'magicKills') {
      /* 「奇术打击」（2027-01-02）：这些兵种每次死亡，击杀者都要有魔攻或带 `magical` 标记——出现一次非魔攻击杀就失星 */
      const rec = state.levelState?.historic?.magicKills ?? {};
      let bad = 0;
      let total = 0;
      for (const t of check.types) {
        const r = rec[t];
        if (r) { bad += r.bad; total += r.total; }
      }
      const ok = bad === 0 && total > 0;
      const status: ChallengeEvalStatus = bad > 0 || lost ? 'fail' : won ? (ok ? 'pass' : 'fail') : 'pending';
      return {
        id: c.id, title: c.title, desc: c.desc, status,
        progressText: bad > 0 ? `无魔攻击杀 ${bad} 只` : `魔攻击杀 ${total} 只`,
        meter: { label: '魔攻击杀', value: total - bad, goal: total, met: bad === 0 && total > 0 },
      };
    }

    if (check.kind === 'unitMax') {
      /* 「种群控制」：这些兵种在场数全程不超过 max（看历史峰值；超了立刻失星） */
      const peaks = state.levelState?.historic?.unitPeak ?? {};
      let peak = 0;
      for (const t of check.types) {
        const base = baseUnitType(t);
        peak = Math.max(peak, peaks[t] ?? 0, peaks[base] ?? 0);
      }
      const ok = peak <= check.max;
      const status: ChallengeEvalStatus = !ok || lost ? 'fail' : won ? 'pass' : 'pending';
      return {
        id: c.id, title: c.title, desc: c.desc, status,
        progressText: `最高 ${peak}/${check.max} 只`,
        meter: { label: '最高数量', value: peak, goal: check.max, met: ok },
      };
    }

    if (check.kind === 'maxLosses') {
      const ok = losses <= check.max;
      const status: ChallengeEvalStatus = !ok || lost ? 'fail' : won ? 'pass' : 'pending';
      const progressText = `已损 ${losses}/${check.max}`;
      return { id: c.id, title: c.title, desc: c.desc, status, progressText };
    }

    if (check.kind === 'waxHandover') {
      const n = state.levelState?.historic?.waxAtHandover;
      const valid = n !== undefined && n <= check.max;
      const status = lost || (n !== undefined && !valid) || (won && !valid) ? 'fail' : won ? 'pass' : 'pending';
      return {
        id: c.id, title: c.title, desc: c.desc, status,
        progressText: n === undefined ? `交接时 ≤${check.max} 只` : `交接时 ${n}/${check.max} 只`,
      };
    }

    if (check.kind === 'holdHalfWall') {
      const wall = state.levelState?.historic?.defendedCity;
      const city = wall && state.cities.find(c => c.id === wall.id && c.owner === me);
      if (!wall || !city || wall.owner !== me || (state.cityLostSeats ?? []).includes(me)) {
        return { id: c.id, title: c.title, desc: c.desc, status: 'fail', progressText: '原城失守' };
      }
      const floor = Math.ceil(wall.initial / 2);
      const lowest = Math.min(wall.lowest, city.hp);
      const status = lost || lowest < floor ? 'fail' : won ? 'pass' : 'pending';
      return {
        id: c.id, title: c.title, desc: c.desc, status,
        progressText: `最低 ${lowest} · 底线 ${floor}`,
        meter: { label: '最低城防', value: lowest, goal: wall.initial, floor },
      };
    }

    if (check.kind === 'takeCityAll') {
      /* 敌方（非我方席位）的城：还「属于他们、没塌」的剩下几座 */
      const foes = Object.keys(state.players ?? {}).filter((p) => p !== me);
      const foeCities = state.cities.filter((c) => {
        const who = c.originOwner ?? c.formerOwner ?? c.owner;
        return who !== null && who !== undefined && foes.includes(who);
      });
      const held = foeCities.filter((c) => c.owner !== null && !c.ruined && foes.includes(c.owner));
      const ok = foeCities.length > 0 && held.length === 0;
      const status: ChallengeEvalStatus = lost ? 'fail' : won ? (ok ? 'pass' : 'fail') : 'pending';
      const total = foeCities.length;
      return {
        id: c.id, title: c.title, desc: c.desc, status,
        progressText: total === 0 ? '没有敌方城池' : `敌方城池剩 ${held.length}/${total} 座`,
        meter: { label: '敌方失利城池', value: total - held.length, goal: total, met: ok },
      };
    }

    if (check.kind === 'cityEraCount') {
      /* 通关时我方时代 >= check.era 的城市数（还归我方、没废墟） */
      const mine = state.cities.filter((c) => c.owner === me && c.ruined !== true && c.era >= check.era).length;
      const ok = mine >= check.count;
      const status: ChallengeEvalStatus = lost ? 'fail' : won ? (ok ? 'pass' : 'fail') : 'pending';
      const eraName = eraDef(check.era).name;
      return {
        id: c.id, title: c.title, desc: c.desc, status,
        progressText: `${eraName}城池 ${mine}/${check.count} 座`,
        meter: { label: '时代城池', value: mine, goal: check.count, met: ok },
      };
    }

    if (check.kind === 'noCityLost') {
      const lostCity = (state.cityLostSeats ?? []).includes(me);
      const status: ChallengeEvalStatus = lostCity || lost ? 'fail' : won ? 'pass' : 'pending';
      return { id: c.id, title: c.title, desc: c.desc, status, progressText: lostCity ? '城池已失' : '城池完好' };
    }

    if (check.kind === 'noUpgrade') {
      const upgraded = (state.upgradedSeats ?? []).includes(me);
      const status: ChallengeEvalStatus = upgraded || lost ? 'fail' : won ? 'pass' : 'pending';
      return { id: c.id, title: c.title, desc: c.desc, status, progressText: upgraded ? '已升级' : '未升级' };
    }

    if (check.kind === 'minAlive') {
      const alive = state.units.filter(
        (u) => u.owner === me && u.hp > 0 && state.unitTypes[u.type]?.category !== 'building',
      ).length;
      const ok = alive >= check.min;
      const status: ChallengeEvalStatus = lost ? 'fail' : won ? (ok ? 'pass' : 'fail') : 'pending';
      return { id: c.id, title: c.title, desc: c.desc, status, progressText: `存活 ${alive}/${check.min}` };
    }

    if (check.kind === 'minGold') {
      const gold = state.players[me]?.gold ?? 0;
      const ok = gold >= check.min;
      const status: ChallengeEvalStatus = lost ? 'fail' : won ? (ok ? 'pass' : 'fail') : 'pending';
      return { id: c.id, title: c.title, desc: c.desc, status, progressText: `${gold}/${check.min} 金` };
    }

    if (check.kind === 'incomeMin') {
      /* 历史最高单回合收入（增量）：任意一个回合结算 ≥ min 金就算达成；通关才给星 */
      const best = state.incomeTally?.[me] ?? 0;
      const met = best >= check.min;
      const status: ChallengeEvalStatus = lost ? 'fail' : won ? (met ? 'pass' : 'fail') : 'pending';
      return {
        id: c.id, title: c.title, desc: c.desc, status,
        meter: { label: '单回合收入', value: best, goal: check.min, met, best },
        progressText: `单回合最高收入 ${best}/${check.min} 金`,
      };
    }

    if (check.kind === 'topKillerType') {
      /*
       * 等效 MVP：我方**击杀数最多的兵种**必须是它。
       * 并列也算（两个戟兵都是 5 杀，最高确实是戟兵），全员 0 杀算失败。
       */
      const tally = state.killTally?.[me] ?? {};
      const best = Math.max(0, ...Object.values(tally));
      const mine = tally[check.type] ?? 0;
      const ok = best > 0 && mine === best;
      const name = state.unitTypes[check.type]?.name ?? check.type;
      const status: ChallengeEvalStatus = lost ? 'fail' : won ? (ok ? 'pass' : 'fail') : 'pending';
      return {
        id: c.id, title: c.title, desc: c.desc, status,
        progressText: `${name} ${mine} 杀 / 最高 ${best}`,
      };
    }

    if (check.kind === 'killWindow') {
      /*
       * 节奏要求：任意一段「行动序号跨度 < withinTurns」的窗口里，击杀数 ≥ count。
       * 注意跨度是**不含**的上界：withinTurns = 4 表示第 t 手到第 t+3 手。
       */
      const turns = [...(state.killTurns?.[me] ?? [])].sort((a, b) => a - b);
      let most = 0;
      let start = 0;
      for (let i = 0; i < turns.length; i += 1) {
        while (start <= i && turns[i]! - turns[start]! >= check.withinTurns) start++;
        most = Math.max(most, i - start + 1);
      }
      const current = turns.filter((t) => t <= state.turn && state.turn - t < check.withinTurns).length;
      const ok = most >= check.count;
      const status: ChallengeEvalStatus = lost ? 'fail' : won ? (ok ? 'pass' : 'fail') : 'pending';
      return {
        id: c.id, title: c.title, desc: c.desc, status,
        meter: { label: check.withinTurns === 1 ? '本回合' : '窗口', value: current, goal: check.count, best: most, met: ok },
        progressText: `${check.withinTurns === 1 ? '单回合' : '窗口内'}最多 ${most}/${check.count} 杀`,
      };
    }

    if (check.kind === 'noLossOfType') {
      const lost2 = state.lossByType?.[me]?.[check.type] ?? 0;
      const ok = lost2 === 0;
      const name = state.unitTypes[check.type]?.name ?? check.type;
      const status: ChallengeEvalStatus = !ok || lost ? 'fail' : won ? 'pass' : 'pending';
      return {
        id: c.id, title: c.title, desc: c.desc, status,
        progressText: ok ? `${name}未损 · 禁造${name}` : `${name}已损 ${lost2}`,
      };
    }

    // clearWithModifier：勾选增难修饰并获胜即得星
    return {
      id: c.id,
      title: c.title,
      desc: c.desc,
      status: won ? 'pass' : lost ? 'fail' : 'pending',
      progressText: won ? '已达成' : c.hint || challengeModifierTags(c).join(' · ') || undefined,
    };
  });
}

/** 获胜后返回本次新/实达成的所有挑战 id（每项 = 1 颗星） */
export function earnedChallengeIds(state: GameState, me: PlayerId): string[] {
  if (state.winner !== me) return [];
  return evaluateChallenges(state, me)
    .filter((r) => r.status === 'pass')
    .map((r) => r.id);
}

/** 校验并深拷贝 `LevelDef.challenges`（供 `validateLevel` 调用） */
export function validateLevelChallenges(
  raw: unknown,
): { ok: true; challenges: LevelChallenge[] } | { ok: false; error: string } {
  if (raw === undefined) return { ok: true, challenges: [] };
  if (!Array.isArray(raw)) return { ok: false, error: 'challenges 必须是数组' };
  if (raw.length > MAX_LEVEL_CHALLENGES) {
    return { ok: false, error: `challenges 最多只能写 ${MAX_LEVEL_CHALLENGES} 项（对应 3 颗星）` };
  }
  const seen = new Set<string>();
  const out: LevelChallenge[] = [];
  for (let i = 0; i < raw.length; i++) {
    const item = raw[i];
    if (!item || typeof item !== 'object') return { ok: false, error: `challenges[${i}] 必须是对象` };
    const o = item as Record<string, unknown>;
    if (typeof o.id !== 'string' || !o.id.trim()) return { ok: false, error: `challenges[${i}].id 不能为空` };
    if (seen.has(o.id)) return { ok: false, error: `challenges 出现重复 id：${o.id}` };
    seen.add(o.id);
    if (typeof o.title !== 'string' || !o.title.trim()) return { ok: false, error: `challenges[${i}].title 不能为空` };
    if (typeof o.desc !== 'string' || !o.desc.trim()) return { ok: false, error: `challenges[${i}].desc 不能为空` };
    const clone: LevelChallenge = { id: o.id.trim(), title: o.title.trim(), desc: o.desc.trim() };
    if (typeof o.hint === 'string' && o.hint.trim()) clone.hint = o.hint.trim();
    if (o.modifier && typeof o.modifier === 'object') {
      const m = o.modifier as LevelChallengeModifier;
      clone.modifier = {
        ...(typeof m.enemyHpPct === 'number' && Number.isFinite(m.enemyHpPct) ? { enemyHpPct: m.enemyHpPct } : {}),
        ...(typeof m.enemyAtkPct === 'number' && Number.isFinite(m.enemyAtkPct) ? { enemyAtkPct: m.enemyAtkPct } : {}),
        ...(typeof m.enemyArmorBonus === 'number' && Number.isFinite(m.enemyArmorBonus) ? { enemyArmorBonus: m.enemyArmorBonus } : {}),
        ...(typeof m.enemyGoldBonus === 'number' && Number.isFinite(m.enemyGoldBonus) ? { enemyGoldBonus: m.enemyGoldBonus } : {}),
        ...(typeof m.playerGoldPct === 'number' && Number.isFinite(m.playerGoldPct) ? { playerGoldPct: m.playerGoldPct } : {}),
        ...(typeof m.playerGoldFlat === 'number' && Number.isFinite(m.playerGoldFlat) ? { playerGoldFlat: Math.max(0, Math.round(m.playerGoldFlat)) } : {}),
        ...(m.forbidUpgrade === true ? { forbidUpgrade: true } : {}),
        ...(m.forceFog === true ? { forceFog: true } : {}),
        ...(Array.isArray(m.banUnits) ? { banUnits: m.banUnits.filter((x): x is string => typeof x === 'string') } : {}),
        ...(typeof m.maxPlayerUnits === 'number' && Number.isFinite(m.maxPlayerUnits)
          ? { maxPlayerUnits: Math.max(1, Math.round(m.maxPlayerUnits)) }
          : {}),
        ...(m.risingCost === true ? { risingCost: true } : {}),
        ...(m.productionOverheat === true ? { productionOverheat: true } : {}),
        ...(m.bridgeToShallow === true ? { bridgeToShallow: true } : {}),
        ...(m.loseOnCityLost === true ? { loseOnCityLost: true } : {}),
        ...(m.forbidSurvive === true ? { forbidSurvive: true } : {}),
        ...(m.forbidSurviveOn === 'takeCity' ? { forbidSurviveOn: 'takeCity' as const } : {}),
        ...(typeof m.extraSurviveRounds === 'number' && Number.isFinite(m.extraSurviveRounds) && m.extraSurviveRounds > 0
          ? { extraSurviveRounds: Math.max(1, Math.round(m.extraSurviveRounds)) }
          : {}),
        ...(Array.isArray(m.terrainBoost)
          ? {
              terrainBoost: (m.terrainBoost as unknown[])
                .filter((r): r is NonNullable<LevelChallengeModifier['terrainBoost']>[number] => {
                  const o = r as { from?: unknown; to?: unknown } | null;
                  return !!o && typeof o.from === 'string' && o.from.length > 0
                    && typeof o.to === 'string' && o.to.length > 0;
                })
                .map((r) => {
                  const o = r as { from: string; to: string; area?: unknown; when?: unknown; ring?: unknown };
                  const area = o.area as { x0?: unknown; y0?: unknown; x1?: unknown; y1?: unknown } | undefined;
                  const when = o.when as { mod?: unknown } | undefined;
                  const mod = Array.isArray(when?.mod) && when.mod.length === 2
                    && Number.isFinite(Number(when.mod[0])) && Number(when.mod[0]) > 0 && Number.isFinite(Number(when.mod[1]))
                    ? ([Math.round(Number(when.mod[0])), Math.round(Number(when.mod[1]))] as [number, number]) : undefined;
                  const rg = o.ring as { at?: unknown; min?: unknown; max?: unknown } | undefined;
                  const ring = rg && Array.isArray(rg.at) && rg.at.length === 2
                    && Number.isFinite(Number(rg.at[0])) && Number.isFinite(Number(rg.at[1]))
                    && Number.isFinite(Number(rg.max)) && Number(rg.max) >= 0
                    ? {
                        at: [Math.round(Number(rg.at[0])), Math.round(Number(rg.at[1]))] as [number, number],
                        ...(Number.isFinite(Number(rg.min)) ? { min: Math.max(0, Math.round(Number(rg.min))) } : {}),
                        max: Math.round(Number(rg.max)),
                      }
                    : undefined;
                  return {
                    from: o.from, to: o.to,
                    ...(area && Number.isFinite(Number(area.x0)) ? {
                      area: { x0: Math.round(Number(area.x0)), y0: Math.round(Number(area.y0 ?? 0)), x1: Math.round(Number(area.x1)), y1: Math.round(Number(area.y1 ?? 0)) },
                    } : {}),
                    ...(ring ? { ring } : {}),
                    ...(mod ? { when: { mod } } : {}),
                  };
                }),
            }
          : {}),
        ...(Array.isArray(m.enemyTypeStats)
          ? {
              enemyTypeStats: (m.enemyTypeStats as unknown[])
                .filter((r): r is { type: string; range?: number; vision?: number } => {
                  const o = r as { type?: unknown } | null;
                  return !!o && typeof o.type === 'string' && o.type.length > 0;
                })
                .map((r) => ({
                  type: r.type,
                  ...(typeof r.range === 'number' && Number.isFinite(r.range) ? { range: Math.round(r.range) } : {}),
                  ...(typeof r.vision === 'number' && Number.isFinite(r.vision) ? { vision: Math.round(r.vision) } : {}),
                }))
                .filter((r) => r.range !== undefined || r.vision !== undefined),
            }
          : {}),
        ...(Array.isArray(m.extraPlayerUnits)
          ? {
              extraPlayerUnits: (m.extraPlayerUnits as unknown[])
                .filter((r): r is {
                  type: string; x: number; y: number; aiProfile?: string; aiAutonomy?: number;
                } => {
                  const o = r as { type?: unknown; x?: unknown; y?: unknown } | null;
                  return !!o && typeof o.type === 'string' && o.type.length > 0
                    && typeof o.x === 'number' && typeof o.y === 'number';
                })
                .map((r) => ({
                  type: r.type,
                  x: Math.round(r.x),
                  y: Math.round(r.y),
                  ...(typeof r.aiProfile === 'string' && r.aiProfile ? { aiProfile: r.aiProfile } : {}),
                  ...(typeof r.aiAutonomy === 'number' ? { aiAutonomy: r.aiAutonomy } : {}),
                })),
            }
          : {}),
        ...(Array.isArray(m.extraEnemyUnits)
          ? {
              extraEnemyUnits: (m.extraEnemyUnits as unknown[])
                .filter((r): r is {
                  type: string; x: number; y: number; aiProfile?: string; aiAutonomy?: number;
                } => {
                  const o = r as { type?: unknown; x?: unknown; y?: unknown } | null;
                  return !!o && typeof o.type === 'string' && o.type.length > 0
                    && typeof o.x === 'number' && typeof o.y === 'number';
                })
                .map((r) => ({
                  type: r.type,
                  x: Math.round(r.x),
                  y: Math.round(r.y),
                  ...(typeof r.aiProfile === 'string' && r.aiProfile ? { aiProfile: r.aiProfile } : {}),
                  ...(typeof r.aiAutonomy === 'number' ? { aiAutonomy: r.aiAutonomy } : {}),
                })),
            }
          : {}),
        ...(Array.isArray(m.shiftEnemyUnits)
          ? {
              shiftEnemyUnits: (m.shiftEnemyUnits as unknown[])
                .filter((r): r is { type: string; dx?: number; dy?: number } => {
                  const o = r as { type?: unknown } | null;
                  return !!o && typeof o.type === 'string' && o.type.length > 0;
                })
                .map((r) => ({
                  type: r.type,
                  ...(typeof r.dx === 'number' ? { dx: Math.round(r.dx) } : {}),
                  ...(typeof r.dy === 'number' ? { dy: Math.round(r.dy) } : {}),
                }))
                .filter((r) => (r.dx ?? 0) !== 0 || (r.dy ?? 0) !== 0),
            }
          : {}),
        ...(Array.isArray(m.removePlayerUnits)
          ? {
              removePlayerUnits: (m.removePlayerUnits as unknown[])
                .filter((r): r is { type: string; count?: number } => {
                  const o = r as { type?: unknown } | null;
                  return !!o && typeof o.type === 'string' && o.type.length > 0;
                })
                .map((r) => ({
                  type: r.type,
                  ...(typeof r.count === 'number' && Number.isFinite(r.count) ? { count: Math.max(1, Math.round(r.count)) } : {}),
                })),
            }
          : {}),
      };
    }
    if (o.check && typeof o.check === 'object') {
      const check = o.check as LevelChallengeCheck;
      if (check.kind === 'requireEvents' &&
        (!Array.isArray(check.ids) || !check.ids.length || new Set(check.ids).size !== check.ids.length ||
         check.ids.some(id => typeof id !== 'string' || !id.trim()))) {
        return { ok: false, error: '必做挑战需要指定事件，且不可重复' };
      }
      if (check.kind === 'sameTurnEvents' &&
        (typeof check.first !== 'string' || !check.first.trim() ||
         typeof check.last !== 'string' || !check.last.trim() || check.first === check.last)) {
        return { ok: false, error: '同步挑战需要两个不同的事件' };
      }
      if (check.kind === 'cityEraCount' &&
        (!(typeof check.count === 'number') || !Number.isFinite(check.count) || check.count <= 0 ||
         !(typeof check.era === 'number') || !Number.isFinite(check.era) || check.era <= 0)) {
        return { ok: false, error: 'cityEraCount 需要正整数 count 和 era' };
      }
      clone.check = structuredClone(check);
    }
    out.push(clone);
  }
  return { ok: true, challenges: out };
}
