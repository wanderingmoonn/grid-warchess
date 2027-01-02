/**
 * 「借兵还将」双队协作肉鸽模式的核心数据结构。
 *
 * 刻意与 `src/core`、`src/roguelike` 解耦：
 *   · 单位全部个体化（`LoanUnit`，独立 uid / 永久借来特性 / 累积数值借壳 / 跨战经验与血量）；
 *   · 战斗阶段翻译为标准 `LevelDef` + `GameState`（见 `battle.ts`），零核心规则修改；
 *   · 全量可 JSON 序列化，自动本地存档防刷新丢失。
 */

export type TeamId = 'A' | 'B';

/**
 * 操作模式：
 *   · `dual`：一人双控（默认，单人同时统帅甲乙两队，最方便体验与调配互借）
 *   · `hotseat`：双人同屏热座（甲、乙两玩家轮流操作战斗与营火）
 *   · `coop-ai`：人机搭档（玩家指挥甲方，电脑协同指挥乙方）
 *   · `online`：联机双人协战（甲、乙两名玩家分别在线加入房间协同作战与互借）
 */
export type ControlMode = 'dual' | 'hotseat' | 'coop-ai' | 'online';

/** 可跨兵种互借的招牌特性 ID */
export type BorrowedTraitId =
  | 'split'
  | 'rebirth'
  | 'charge'
  | 'double-shot'
  | 'armor-pierce'
  | 'shield-wall'
  | 'lifesteal'
  | 'regenerate'
  | 'kill-rush'
  | 'first-strike'
  | 'berserk'
  | 'burn-hit'
  | 'poison-hit'
  | 'slow-hit'
  | 'aura-armor'
  | 'heal-aura'
  | 'aura-speed'
  | 'aura-command'
  | 'leap'
  | 'fly-over'
  | 'vanish'
  | 'elf-shot'
  | 'knockback'
  | 'kite'
  | 'stone-skin';

export type StatKey = 'atk' | 'armor' | 'hp' | 'move' | 'range';

export interface StatBonus {
  atk: number;
  armor: number;
  hp: number;
  move: number;
  range: number;
}

export interface EffectiveStats {
  atk: number;
  armor: number;
  maxHp: number;
  move: number;
  range: number;
  burst: number;
}

export interface BorrowedTraitDef {
  id: BorrowedTraitId;
  /** 特性中文名（如「裂殖」「连射」） */
  name: string;
  /** 冠在归队单位名前的短称号（如「裂殖骑士」「余烬弩兵」） */
  prefix: string;
  /** 简短机制说明 */
  desc: string;
  /** 徽章主题色分类 */
  tone: 'offense' | 'defense' | 'mobility' | 'support' | 'mythic';
  /** 映射到引擎 `UnitTypeDef.abilities` 的能力 ID（`double-shot` 走 `burst: 2`，无能力 ID） */
  engineAbilityId?: string;
  /** 是否把攻击次数抬升到 2（连射） */
  grantBurst?: number;
}

/** 单个可借出的高数值项 */
export interface BorrowedStatGain {
  stat: StatKey;
  amount: number;
  fromName: string;
  fromTypeId: string;
  grade: 'normal' | 'great';
}

/** 营火选借时的实时预估 */
export interface LoanForecast {
  uid: string;
  fromTeam: TeamId;
  hostTeam: TeamId;
  /** 预计可学到的招牌特性候选（首项最优先） */
  traitCandidates: Array<{
    traitId: BorrowedTraitId;
    fromName: string;
    fromTypeId: string;
    alreadyOwned: boolean;
  }>;
  /** 寄宿方比本单位更高的维度及预期借回区间 */
  statCandidates: Array<{
    stat: StatKey;
    selfVal: number;
    hostVal: number;
    minGain: number;
    maxGain: number;
    fromName: string;
    fromTypeId: string;
  }>;
}

/** 个体化兵种实例 */
export interface LoanUnit {
  uid: string;
  /** 永久原主（借出期间不改原主） */
  owner: TeamId;
  /** 基础引擎兵种 ID（如 `knight` / `slime`） */
  typeId: string;
  /** 永久累积的属性加成（来自「借高数值」+ 营火锻造） */
  statBonus: StatBonus;
  /** 最近一次借壳各属性的供体来源名（用于战场与侧栏可视化展示） */
  statSources?: Partial<Record<StatKey, string>>;
  /** 当前保留的 1 个借来招牌特性（每兵最多 1 招，可替换） */
  borrowedTrait: BorrowedTraitId | null;
  /** 该借来特性的师承来源说明 */
  borrowedTraitFrom?: string;
  /** 老兵阶级（1=新兵, 2=老兵, 3=精锐, 4=传奇, 5=神话） */
  level: number;
  /** 累积经验（击杀 +2 / 助攻 +1 / 参战 +1，每 3 点升 1 阶） */
  exp: number;
  kills: number;
  assists: number;
  /** 跨战斗剩余生命比例（0.25~1） */
  hpRatio: number;
  /** 养成履历，方便玩家回看这名老兵的成长故事 */
  history: string[];
}

/** 正在进行的单向借兵记录 */
export interface ActiveLoan {
  from: TeamId;
  to: TeamId;
  uid: string;
}

/** 单场战斗中某个个体单位的战绩统计 */
export interface UnitBattleMetrics {
  uid: string;
  kills: number;
  assists: number;
  damageDealt: number;
  survived: boolean;
  endHpRatio: number;
}

/** 战斗结束回调给引擎层的完整战报 */
export interface BorrowBattleReport {
  won: boolean;
  rounds: number;
  metrics: Record<string, UnitBattleMetrics>;
  /** 本战敌方剩余数量（战败时用于总结） */
  enemiesLeft: number;
}

export type ContributionGrade = 'none' | 'solid' | 'great';

/** 战后「还将与领悟」结算单 */
export interface LoanSettlement {
  uid: string;
  owner: TeamId;
  hostTeam: TeamId;
  unitNameBefore: string;
  unitTypeId: string;
  battleKills: number;
  battleAssists: number;
  battleDamage: number;
  survived: boolean;
  grade: ContributionGrade;
  mutualBonus: boolean;
  /** 领悟到的候选特性（若本战有贡献且寄宿方有可学特性） */
  offeredTrait: {
    id: BorrowedTraitId;
    fromName: string;
    fromTypeId: string;
  } | null;
  /** 归队前原有的借来特性 */
  previousTrait: BorrowedTraitId | null;
  /** 本次借回的高数值列表（自动生效，展示给玩家） */
  statGains: BorrowedStatGain[];
  /** 原主抉择状态 */
  decision: 'pending' | 'take-new' | 'keep-old' | 'done';
}

export type RelicId =
  | 'bond-resonance'
  | 'forge-multiplier'
  | 'field-medic'
  | 'war-chest'
  | 'banner-slot'
  | 'vanguard-boots'
  | 'twin-echo'
  | 'mentor-seal';

export interface CampRelicDef {
  id: RelicId;
  name: string;
  desc: string;
  tag: string;
}

export interface RecruitOption {
  kind: 'unit' | 'relic' | 'drill';
  /** kind === 'unit' */
  typeId?: string;
  /** kind === 'relic' */
  relicId?: RelicId;
  /** kind === 'drill'：定向全队强化 */
  drill?: {
    title: string;
    desc: string;
    bonus: Partial<StatBonus>;
  };
}

export interface ShopOffer {
  id: string;
  kind: 'unit' | 'relic' | 'forge';
  price: number;
  sold: boolean;
  typeId?: string;
  relicId?: RelicId;
  forgeStat?: 'atk' | 'armor' | 'hp';
  forgeAmount?: number;
}

export type StageKind = 'skirmish' | 'exchange' | 'vanguard' | 'elite' | 'siege' | 'boss';

export interface StageDef {
  index: number; // 1-based
  kind: StageKind;
  title: string;
  subtitle: string;
  mapStyle: 'pass' | 'twin-bridge' | 'canyon' | 'bastion' | 'citadel' | 'throne';
  /** 本关结束后是否有营火（终局关无营火） */
  hasCampAfter: boolean;
}

export interface FactionPreset {
  id: string;
  name: string;
  tagline: string;
  accent: string;
  starterUnits: string[];
  highlight: string;
}

export type RunPhase = 'battle' | 'settle' | 'camp' | 'victory' | 'defeat';

export interface BorrowRun {
  version: 1;
  seed: number;
  rngState: number;
  controlMode: ControlMode;
  factionA: string;
  factionB: string;
  /** 当前所在关卡下标（0-based） */
  stageIdx: number;
  stages: StageDef[];
  phase: RunPhase;
  /** 甲乙两队个体兵池 */
  squads: Record<TeamId, LoanUnit[]>;
  /** 共享军费（也可分队消费，合池更鼓励双人商量花钱） */
  gold: number;
  /** 每队最大编成人数（初始 5，可通过遗物扩到 6） */
  capPerTeam: number;
  /** 共享营火遗物 */
  relics: RelicId[];
  /** 当前已锁定的借兵安排（进入下一战生效） */
  activeLoans: ActiveLoan[];
  /** 刚打完这一战的还将结算单 */
  pendingSettlements: LoanSettlement[];
  /** 本次营火的三选一招募（A/B 各一次） */
  drafts: Record<TeamId, { picked: boolean; options: RecruitOption[] }>;
  /** 本次营火的商店货架 */
  shop: ShopOffer[];
  /** 本次营火是否已使用过医疗 */
  campHealed: boolean;
  /** 营火内草稿选中的借兵 UID（未出发前随时改） */
  campPick: Record<TeamId, string | null>;
  /** 下一个生成单位的序列号 */
  nextUid: number;
  /** 本局累计数据 */
  stats: {
    totalRounds: number;
    totalKills: number;
    totalLoans: number;
    totalTraitsLearned: number;
    totalStatPointsBorrowed: number;
  };
  /** 战史摘要 */
  chronicle: string[];
}
