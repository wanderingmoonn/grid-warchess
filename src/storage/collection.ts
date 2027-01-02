/**
 * 局外收集与成就系统（纯数据与持久化内核，零 DOM 依赖）。
 *
 * 职责：
 * 1. 记录玩家跨局累计战绩（胜场、歼敌、攻城、征兵、建造、施技、最高时代、最快胜局、请神/登神、无双进化、远征撤离）；
 * 2. 记录兵种图鉴点亮（战场目击 `seenUnits` / 亲手统帅 `usedUnits`）、13 位真神请神记录与已体验扩展包；
 * 3. 与既有章节进度（`chapter-progress.ts`）和远征档案（`rogue.ts`）自动对账，老玩家首次打开即可继承对应成就；
 * 4. 实时判定 36 项分阶成就（铜/银/金/秘），返回新解锁清单供界面弹窗与音效即时反馈；
 * 5. 提供 `checkedCollectionRecord` / `mergeCollectionRecords` 接入 WSA1 整档导入导出。
 */

import { baseUnitType } from '../core/unit-variant.ts';
import { isPseudoUnit } from '../core/config.ts';
import { DIVINE, PANTHEON, godType, signOf } from '../core/gods/data.ts';
import type { Action, GameState, PlayerId } from '../core/types.ts';
import { starGradesOf, type ChapterProgress } from './chapter-progress.ts';
import type { RogueProgress } from './rogue.ts';

export const COLLECTION_KEY = 'warchess:collection:v1';

export type AchievementTier = 'bronze' | 'silver' | 'gold' | 'mythic';
export type AchievementCategory =
  | 'campaign'
  | 'combat'
  | 'economy'
  | 'gods'
  | 'modes'
  | 'collection';

export const TIER_LABEL: Record<AchievementTier, string> = {
  bronze: '铜勋',
  silver: '银勋',
  gold: '金勋',
  mythic: '秘勋',
};

export const TIER_POINTS: Record<AchievementTier, number> = {
  bronze: 10,
  silver: 25,
  gold: 50,
  mythic: 100,
};

export const CATEGORY_LABEL: Record<AchievementCategory, string> = {
  campaign: '征程战役',
  combat: '战绩战术',
  economy: '时代建设',
  gods: '诸神奇幻',
  modes: '无双远征',
  collection: '图鉴收容',
};

export interface CareerStats {
  matchesPlayed: number;
  matchesWon: number;
  totalKills: number;
  citiesCaptured: number;
  unitsRecruited: number;
  buildingsBuilt: number;
  skillsCast: number;
  maxEraReached: number;
  fastestWinRounds: number;
  zeroLossWins: number;
  godsSummonedCount: number;
  godsAscendedCount: number;
  musouEvolutions: number;
  expeditionExtracts: number;
  expeditionClears: number;
  expeditionChests: number;
}

export interface AchievementUnlock {
  at: number;
}

export interface CollectionRecord {
  v: 1;
  stats: CareerStats;
  /** 玩家亲手招募/部署/统帅过的兵种基础 ID → 使用次数 */
  usedUnits: Record<string, number>;
  /** 在战场上目击过的兵种基础 ID（含敌我） */
  seenUnits: string[];
  /** 已在诸神之门请出过的真神单位 ID（如 `deity-odin`） */
  summonedGods: string[];
  /** 已体验过的扩展包 ID */
  usedExpansions: string[];
  /** 已解锁成就表（achievementId → 解锁时间戳） */
  achievements: Record<string, AchievementUnlock>;
  /** 尚未在典藏殿堂中查阅的新解锁成就 ID（供标题页小红点提醒） */
  unreadAchievements: string[];
}

export interface DerivedProgressSummary {
  tutorialCleared: number;
  mainCh1Cleared: boolean;
  mainCh3Cleared: boolean;
  mainCh5Cleared: boolean;
  totalStars: number;
  goldFullNodes: number;
  musouCleared: number;
  containmentCleared: number;
  expeditionExtracts: number;
  expeditionClears: number;
}

export interface AchievementDef {
  id: string;
  title: string;
  desc: string;
  category: AchievementCategory;
  tier: AchievementTier;
  target: number;
  secret?: boolean;
  progress: (rec: CollectionRecord, derived: DerivedProgressSummary) => number;
}

export interface AchievementView {
  def: AchievementDef;
  current: number;
  target: number;
  unlocked: boolean;
  unlockedAt: number | null;
  unread: boolean;
}

const TUTORIAL_NODE_IDS = ['tut-1', 'tut-2', 'tut-3', 'tut-4'] as const;
const MUSOU_NODE_IDS = [
  'level:musou-lone-scout',
  'level:musou-twin-crossings',
  'level:musou-desert-command',
  'level:musou-stone-harbor',
  'level:musou-dragon-vale',
  'level:musou-stonefall',
  'level:musou-lantern',
  'level:musou-eclipse',
  'level:musou-drum',
  'level:musou-whale',
  'level:musou-steel',
] as const;
const CONTAINMENT_PREFIX = 'containment-';
const ALL_GOD_IDS = PANTHEON.map((p) => godType(p.key));
const ALL_GOD_ID_SET = new Set<string>(ALL_GOD_IDS);
const GOD_BY_SIGN = new Map<string, string>(PANTHEON.map((p) => [signOf(p.key), godType(p.key)]));

export function emptyCareerStats(): CareerStats {
  return {
    matchesPlayed: 0,
    matchesWon: 0,
    totalKills: 0,
    citiesCaptured: 0,
    unitsRecruited: 0,
    buildingsBuilt: 0,
    skillsCast: 0,
    maxEraReached: 1,
    fastestWinRounds: 0,
    zeroLossWins: 0,
    godsSummonedCount: 0,
    godsAscendedCount: 0,
    musouEvolutions: 0,
    expeditionExtracts: 0,
    expeditionClears: 0,
    expeditionChests: 0,
  };
}

export function emptyCollectionRecord(): CollectionRecord {
  return {
    v: 1,
    stats: emptyCareerStats(),
    usedUnits: {},
    seenUnits: [],
    summonedGods: [],
    usedExpansions: [],
    achievements: {},
    unreadAchievements: [],
  };
}

/** 汇总来自章节进度与远征档案的外部进度，保证老存档无痛继承成就 */
export function deriveProgressSummary(
  progress?: ChapterProgress | null,
  rogue?: RogueProgress | null,
): DerivedProgressSummary {
  const cp = progress ?? {};
  let tutorialCleared = 0;
  for (const id of TUTORIAL_NODE_IDS) {
    if (cp[id]?.cleared) tutorialCleared += 1;
  }
  const mainCh1Cleared = Boolean(cp['main-2']?.cleared);
  const mainCh3Cleared = Boolean(cp['main-12']?.cleared);
  const mainCh5Cleared = Boolean(cp['main-22']?.cleared);

  let totalStars = 0;
  let goldFullNodes = 0;
  let containmentCleared = 0;
  for (const [id, rec] of Object.entries(cp)) {
    if (!rec?.cleared) continue;
    const stars = Math.min(3, rec.stars?.length ?? 0);
    totalStars += stars;
    const grades = starGradesOf(cp, id);
    if (grades.length >= 3 && grades.every((g) => g === 'gold')) {
      goldFullNodes += 1;
    }
    if (id.startsWith(CONTAINMENT_PREFIX)) containmentCleared += 1;
  }
  let musouCleared = 0;
  for (const id of MUSOU_NODE_IDS) {
    if (cp[id]?.cleared) musouCleared += 1;
  }

  return {
    tutorialCleared,
    mainCh1Cleared,
    mainCh3Cleared,
    mainCh5Cleared,
    totalStars,
    goldFullNodes,
    musouCleared,
    containmentCleared,
    expeditionExtracts: rogue?.profile?.extracts ?? 0,
    expeditionClears: rogue?.profile?.clears ?? 0,
  };
}

/** 统计图鉴已发现兵种总数（目击 ∪ 统帅，排除虚拟单位） */
export function discoveredUnitCount(rec: CollectionRecord): number {
  const set = new Set<string>();
  for (const id of rec.seenUnits) if (!isPseudoUnit(id)) set.add(id);
  for (const id of Object.keys(rec.usedUnits)) if (!isPseudoUnit(id)) set.add(id);
  return set.size;
}

/** 36 项全玩法局外成就清单 */
export const ACHIEVEMENTS: readonly AchievementDef[] = [
  // ── 征程战役（8） ──
  {
    id: 'first-blood',
    title: '初露锋芒',
    desc: '赢得任意一场对局胜利',
    category: 'campaign',
    tier: 'bronze',
    target: 1,
    progress: (r, d) => Math.max(r.stats.matchesWon, d.tutorialCleared + (d.mainCh1Cleared ? 1 : 0) + d.musouCleared),
  },
  {
    id: 'tutorial-grad',
    title: '新兵毕业',
    desc: '通关全部 4 关新手教学',
    category: 'campaign',
    tier: 'bronze',
    target: 4,
    progress: (_r, d) => d.tutorialCleared,
  },
  {
    id: 'main-ch1',
    title: '渡口扬帆',
    desc: '通关主线第一章（完成 1-2）',
    category: 'campaign',
    tier: 'bronze',
    target: 1,
    progress: (_r, d) => (d.mainCh1Cleared ? 1 : 0),
  },
  {
    id: 'main-ch3',
    title: '硝烟跨越',
    desc: '通关主线第三章（完成 3-4）',
    category: 'campaign',
    tier: 'silver',
    target: 1,
    progress: (_r, d) => (d.mainCh3Cleared ? 1 : 0),
  },
  {
    id: 'main-ch5',
    title: '第二声汽笛',
    desc: '推进至主线第五章终关并通关 5-4',
    category: 'campaign',
    tier: 'gold',
    target: 1,
    progress: (_r, d) => (d.mainCh5Cleared ? 1 : 0),
  },
  {
    id: 'star-collector-15',
    title: '星辰初聚',
    desc: '累计获得 15 颗困难挑战星',
    category: 'campaign',
    tier: 'silver',
    target: 15,
    progress: (_r, d) => d.totalStars,
  },
  {
    id: 'star-collector-40',
    title: '星图璀璨',
    desc: '累计获得 40 颗困难挑战星',
    category: 'campaign',
    tier: 'gold',
    target: 40,
    progress: (_r, d) => d.totalStars,
  },
  {
    id: 'gold-perfectionist',
    title: '黄金勋章',
    desc: '在任意 5 个关卡达成单局全三星金星',
    category: 'campaign',
    tier: 'mythic',
    target: 5,
    progress: (_r, d) => d.goldFullNodes,
  },

  // ── 战绩战术（8） ──
  {
    id: 'slayer-50',
    title: '百战老兵',
    desc: '累计歼灭 50 支敌方部队',
    category: 'combat',
    tier: 'bronze',
    target: 50,
    progress: (r) => r.stats.totalKills,
  },
  {
    id: 'slayer-300',
    title: '铁血统帅',
    desc: '累计歼灭 300 支敌方部队',
    category: 'combat',
    tier: 'silver',
    target: 300,
    progress: (r) => r.stats.totalKills,
  },
  {
    id: 'slayer-1000',
    title: '千军破阵',
    desc: '累计歼灭 1000 支敌方部队',
    category: 'combat',
    tier: 'gold',
    target: 1000,
    progress: (r) => r.stats.totalKills,
  },
  {
    id: 'city-conqueror-10',
    title: '攻城略地',
    desc: '累计占领或重建 10 座城池',
    category: 'combat',
    tier: 'bronze',
    target: 10,
    progress: (r) => r.stats.citiesCaptured,
  },
  {
    id: 'city-conqueror-50',
    title: '江山如画',
    desc: '累计占领或重建 50 座城池',
    category: 'combat',
    tier: 'silver',
    target: 50,
    progress: (r) => r.stats.citiesCaptured,
  },
  {
    id: 'blitz-victory',
    title: '闪电奇袭',
    desc: '在 10 轮以内赢得一场对局胜利',
    category: 'combat',
    tier: 'silver',
    target: 1,
    progress: (r) => (r.stats.fastestWinRounds > 0 && r.stats.fastestWinRounds <= 10 ? 1 : 0),
  },
  {
    id: 'zero-loss-win',
    title: '零损完胜',
    desc: '以我方零阵亡赢得一场至少持续 5 轮的对局',
    category: 'combat',
    tier: 'gold',
    target: 1,
    progress: (r) => r.stats.zeroLossWins,
  },
  {
    id: 'skill-virtuoso',
    title: '奇谋百出',
    desc: '累计释放 30 次单位主动技能或神术',
    category: 'combat',
    tier: 'silver',
    target: 30,
    progress: (r) => r.stats.skillsCast,
  },

  // ── 时代建设（5） ──
  {
    id: 'era-modern',
    title: '钢铁洪流',
    desc: '在对局中将城市或部队推进至时代 5（机械化）',
    category: 'economy',
    tier: 'bronze',
    target: 5,
    progress: (r) => r.stats.maxEraReached,
  },
  {
    id: 'era-info',
    title: '信息决胜',
    desc: '在对局中推进至时代 6（信息化）',
    category: 'economy',
    tier: 'silver',
    target: 6,
    progress: (r) => r.stats.maxEraReached,
  },
  {
    id: 'era-future',
    title: '机甲纪元',
    desc: '在对局中推进至时代 7 或时代 8（装甲/聚变时代）',
    category: 'economy',
    tier: 'gold',
    target: 7,
    progress: (r) => r.stats.maxEraReached,
  },
  {
    id: 'grand-builder',
    title: '土木大师',
    desc: '累计修建 30 座各类建筑与防御工事',
    category: 'economy',
    tier: 'bronze',
    target: 30,
    progress: (r) => r.stats.buildingsBuilt,
  },
  {
    id: 'grand-recruiter',
    title: '兵源滚滚',
    desc: '累计征召 200 支己方部队',
    category: 'economy',
    tier: 'silver',
    target: 200,
    progress: (r) => r.stats.unitsRecruited,
  },

  // ── 诸神奇幻（6） ──
  {
    id: 'god-first-summon',
    title: '神明降临',
    desc: '在诸神之门中请出首位真神',
    category: 'gods',
    tier: 'bronze',
    target: 1,
    progress: (r) => Math.max(r.summonedGods.length, r.stats.godsSummonedCount),
  },
  {
    id: 'god-pantheon-5',
    title: '万神殿堂',
    desc: '累计请出 5 位不同的真神',
    category: 'gods',
    tier: 'silver',
    target: 5,
    progress: (r) => r.summonedGods.length,
  },
  {
    id: 'god-pantheon-all',
    title: '诸神黄昏',
    desc: '集齐并请出诸神之门全部 13 位真神',
    category: 'gods',
    tier: 'mythic',
    target: ALL_GOD_IDS.length,
    progress: (r) => r.summonedGods.length,
  },
  {
    id: 'god-ascension',
    title: '凡躯登神',
    desc: '在登神台献祭信仰完成一次凡兵登神',
    category: 'gods',
    tier: 'gold',
    target: 1,
    progress: (r) => r.stats.godsAscendedCount,
  },
  {
    id: 'expansion-explorer',
    title: '万象拓界',
    desc: '累计在实战中体验 5 个不同的扩展包',
    category: 'gods',
    tier: 'silver',
    target: 5,
    progress: (r) => r.usedExpansions.length,
  },
  {
    id: 'expansion-master',
    title: '全境制霸',
    desc: '累计在实战中体验 10 个不同的扩展包',
    category: 'gods',
    tier: 'gold',
    target: 10,
    progress: (r) => r.usedExpansions.length,
  },

  // ── 无双远征（5） ──
  {
    id: 'musou-first',
    title: '一骑当千',
    desc: '通关任意一关无双模式',
    category: 'modes',
    tier: 'bronze',
    target: 1,
    progress: (_r, d) => d.musouCleared,
  },
  {
    id: 'musou-evolve-10',
    title: '百炼成神',
    desc: '在无双模式累计完成 10 次兵种进化',
    category: 'modes',
    tier: 'silver',
    target: 10,
    progress: (r) => r.stats.musouEvolutions,
  },
  {
    id: 'musou-all',
    title: '无双天下',
    desc: '通关无双模式全部 11 关',
    category: 'modes',
    tier: 'gold',
    target: MUSOU_NODE_IDS.length,
    progress: (_r, d) => d.musouCleared,
  },
  {
    id: 'expedition-extract',
    title: '满载而归',
    desc: '在远征搜掠中成功撤离一次',
    category: 'modes',
    tier: 'bronze',
    target: 1,
    progress: (r, d) => Math.max(r.stats.expeditionExtracts, d.expeditionExtracts),
  },
  {
    id: 'expedition-clear',
    title: '远征功成',
    desc: '完整通关一轮远征搜掠',
    category: 'modes',
    tier: 'gold',
    target: 1,
    progress: (r, d) => Math.max(r.stats.expeditionClears, d.expeditionClears),
  },

  // ── 图鉴收容（4） ──
  {
    id: 'codex-30',
    title: '博物志 · 初卷',
    desc: '在兵种图鉴中点亮 30 种不同单位',
    category: 'collection',
    tier: 'bronze',
    target: 30,
    progress: (r) => discoveredUnitCount(r),
  },
  {
    id: 'codex-100',
    title: '博物志 · 中卷',
    desc: '在兵种图鉴中点亮 100 种不同单位',
    category: 'collection',
    tier: 'silver',
    target: 100,
    progress: (r) => discoveredUnitCount(r),
  },
  {
    id: 'codex-220',
    title: '博物志 · 全览',
    desc: '在兵种图鉴中点亮 220 种不同单位',
    category: 'collection',
    tier: 'gold',
    target: 220,
    progress: (r) => discoveredUnitCount(r),
  },
  {
    id: 'containment-survivor',
    title: '收容协议',
    desc: '通关至少 3 关收容章节关卡',
    category: 'collection',
    tier: 'silver',
    target: 3,
    progress: (_r, d) => d.containmentCleared,
  },
] as const;

export const ACHIEVEMENT_BY_ID: ReadonlyMap<string, AchievementDef> = new Map(
  ACHIEVEMENTS.map((a) => [a.id, a]),
);

const listeners = new Set<() => void>();

export function subscribeCollection(fn: () => void): () => void {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

function emitChange(): void {
  for (const fn of listeners) {
    try { fn(); } catch { /* 单个订阅者异常不影响其他视图 */ }
  }
}

/* ── 校验与读写 ───────────────────────────────────────────────────── */

function safeNonNegInt(v: unknown, fallback = 0): number {
  return typeof v === 'number' && Number.isFinite(v) && v >= 0 ? Math.floor(v) : fallback;
}

function safeStringList(v: unknown, limit = 2000): string[] {
  if (!Array.isArray(v)) return [];
  const out = new Set<string>();
  for (const item of v) {
    if (typeof item === 'string' && item.trim() !== '') {
      out.add(item);
      if (out.size >= limit) break;
    }
  }
  return [...out];
}

/** 校验整份典藏数据（供 WSA1 导入与本机读取共用）。坏数据返回 null。 */
export function checkedCollectionRecord(raw: unknown): CollectionRecord | null {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const obj = raw as Record<string, unknown>;
  if (obj.v !== 1) return null;
  const stRaw = (obj.stats && typeof obj.stats === 'object' && !Array.isArray(obj.stats))
    ? obj.stats as Record<string, unknown>
    : null;
  if (!stRaw) return null;
  const stats: CareerStats = {
    matchesPlayed: safeNonNegInt(stRaw.matchesPlayed),
    matchesWon: safeNonNegInt(stRaw.matchesWon),
    totalKills: safeNonNegInt(stRaw.totalKills),
    citiesCaptured: safeNonNegInt(stRaw.citiesCaptured),
    unitsRecruited: safeNonNegInt(stRaw.unitsRecruited),
    buildingsBuilt: safeNonNegInt(stRaw.buildingsBuilt),
    skillsCast: safeNonNegInt(stRaw.skillsCast),
    maxEraReached: Math.max(1, Math.min(12, safeNonNegInt(stRaw.maxEraReached, 1))),
    fastestWinRounds: safeNonNegInt(stRaw.fastestWinRounds),
    zeroLossWins: safeNonNegInt(stRaw.zeroLossWins),
    godsSummonedCount: safeNonNegInt(stRaw.godsSummonedCount),
    godsAscendedCount: safeNonNegInt(stRaw.godsAscendedCount),
    musouEvolutions: safeNonNegInt(stRaw.musouEvolutions),
    expeditionExtracts: safeNonNegInt(stRaw.expeditionExtracts),
    expeditionClears: safeNonNegInt(stRaw.expeditionClears),
    expeditionChests: safeNonNegInt(stRaw.expeditionChests),
  };

  const usedUnits: Record<string, number> = {};
  if (obj.usedUnits && typeof obj.usedUnits === 'object' && !Array.isArray(obj.usedUnits)) {
    for (const [k, v] of Object.entries(obj.usedUnits as Record<string, unknown>)) {
      if (!k.trim() || Object.hasOwn(Object.prototype, k)) continue;
      const n = safeNonNegInt(v);
      if (n > 0) usedUnits[k] = n;
    }
  }

  const seenUnits = safeStringList(obj.seenUnits);
  const summonedGods = safeStringList(obj.summonedGods, 64).filter((id) => ALL_GOD_ID_SET.has(id));
  const usedExpansions = safeStringList(obj.usedExpansions, 128);

  const achievements: Record<string, AchievementUnlock> = {};
  if (obj.achievements && typeof obj.achievements === 'object' && !Array.isArray(obj.achievements)) {
    for (const [id, v] of Object.entries(obj.achievements as Record<string, unknown>)) {
      if (!ACHIEVEMENT_BY_ID.has(id) || !v || typeof v !== 'object') continue;
      const at = safeNonNegInt((v as Record<string, unknown>).at, 0);
      achievements[id] = { at };
    }
  }

  const unreadAchievements = safeStringList(obj.unreadAchievements, 128).filter(
    (id) => Boolean(achievements[id]),
  );

  return {
    v: 1,
    stats,
    usedUnits,
    seenUnits,
    summonedGods,
    usedExpansions,
    achievements,
    unreadAchievements,
  };
}

export function readCollection(storage?: Storage | null, key = COLLECTION_KEY): CollectionRecord {
  const st = storage ?? (typeof localStorage !== 'undefined' ? localStorage : null);
  if (!st) return emptyCollectionRecord();
  try {
    const raw = st.getItem(key);
    if (!raw) return emptyCollectionRecord();
    return checkedCollectionRecord(JSON.parse(raw)) ?? emptyCollectionRecord();
  } catch {
    return emptyCollectionRecord();
  }
}

export function writeCollection(rec: CollectionRecord, storage?: Storage | null, key = COLLECTION_KEY): boolean {
  const st = storage ?? (typeof localStorage !== 'undefined' ? localStorage : null);
  if (!st) return false;
  try {
    st.setItem(key, JSON.stringify(rec));
    emitChange();
    return true;
  } catch {
    return false;
  }
}

/** 合并两份典藏进度（WSA1 导入用：计数器取大值、最快胜局取正小值、图鉴与成就取并集） */
export function mergeCollectionRecords(
  local: CollectionRecord | undefined,
  incoming: CollectionRecord | undefined,
): CollectionRecord | undefined {
  if (!incoming) return local;
  if (!local) return incoming;
  const ls = local.stats;
  const is = incoming.stats;
  const fastCandidates = [ls.fastestWinRounds, is.fastestWinRounds].filter((n) => n > 0);
  const stats: CareerStats = {
    matchesPlayed: Math.max(ls.matchesPlayed, is.matchesPlayed),
    matchesWon: Math.max(ls.matchesWon, is.matchesWon),
    totalKills: Math.max(ls.totalKills, is.totalKills),
    citiesCaptured: Math.max(ls.citiesCaptured, is.citiesCaptured),
    unitsRecruited: Math.max(ls.unitsRecruited, is.unitsRecruited),
    buildingsBuilt: Math.max(ls.buildingsBuilt, is.buildingsBuilt),
    skillsCast: Math.max(ls.skillsCast, is.skillsCast),
    maxEraReached: Math.max(ls.maxEraReached, is.maxEraReached),
    fastestWinRounds: fastCandidates.length ? Math.min(...fastCandidates) : 0,
    zeroLossWins: Math.max(ls.zeroLossWins, is.zeroLossWins),
    godsSummonedCount: Math.max(ls.godsSummonedCount, is.godsSummonedCount),
    godsAscendedCount: Math.max(ls.godsAscendedCount, is.godsAscendedCount),
    musouEvolutions: Math.max(ls.musouEvolutions, is.musouEvolutions),
    expeditionExtracts: Math.max(ls.expeditionExtracts, is.expeditionExtracts),
    expeditionClears: Math.max(ls.expeditionClears, is.expeditionClears),
    expeditionChests: Math.max(ls.expeditionChests, is.expeditionChests),
  };

  const usedUnits: Record<string, number> = { ...local.usedUnits };
  for (const [id, n] of Object.entries(incoming.usedUnits)) {
    usedUnits[id] = Math.max(usedUnits[id] ?? 0, n);
  }
  const seenUnits = [...new Set([...local.seenUnits, ...incoming.seenUnits])];
  const summonedGods = [...new Set([...local.summonedGods, ...incoming.summonedGods])];
  const usedExpansions = [...new Set([...local.usedExpansions, ...incoming.usedExpansions])];

  const achievements: Record<string, AchievementUnlock> = { ...local.achievements };
  for (const [id, u] of Object.entries(incoming.achievements)) {
    const prev = achievements[id];
    if (!prev) achievements[id] = { at: u.at };
    else if (u.at > 0 && (prev.at === 0 || u.at < prev.at)) achievements[id] = { at: u.at };
  }
  const unreadAchievements = [...new Set([...local.unreadAchievements, ...incoming.unreadAchievements])]
    .filter((id) => Boolean(achievements[id]));

  return {
    v: 1,
    stats,
    usedUnits,
    seenUnits,
    summonedGods,
    usedExpansions,
    achievements,
    unreadAchievements,
  };
}

/* ── 成就评估与汇总 ────────────────────────────────────────────────── */

/** 判定并写入所有满足条件但尚未解锁的成就，返回本次新解锁的清单 */
export function evaluateAchievements(
  rec: CollectionRecord,
  derived: DerivedProgressSummary,
  now = Date.now(),
  markUnread = true,
): AchievementDef[] {
  const newlyUnlocked: AchievementDef[] = [];
  for (const def of ACHIEVEMENTS) {
    if (rec.achievements[def.id]) continue;
    const cur = def.progress(rec, derived);
    if (cur >= def.target) {
      rec.achievements[def.id] = { at: now };
      if (markUnread && !rec.unreadAchievements.includes(def.id)) {
        rec.unreadAchievements.push(def.id);
      }
      newlyUnlocked.push(def);
    }
  }
  return newlyUnlocked;
}

/** 构造界面展示用的完整成就视图列表 */
export function listAchievementViews(
  rec: CollectionRecord,
  progress?: ChapterProgress | null,
  rogue?: RogueProgress | null,
): AchievementView[] {
  const derived = deriveProgressSummary(progress, rogue);
  const unreadSet = new Set(rec.unreadAchievements);
  return ACHIEVEMENTS.map((def) => {
    const unlock = rec.achievements[def.id];
    const rawCur = def.progress(rec, derived);
    const unlocked = Boolean(unlock) || rawCur >= def.target;
    return {
      def,
      current: Math.min(def.target, Math.max(0, rawCur)),
      target: def.target,
      unlocked,
      unlockedAt: unlock?.at ?? null,
      unread: unreadSet.has(def.id),
    };
  });
}

export interface CollectionOverview {
  unlockedCount: number;
  totalAchievements: number;
  points: number;
  maxPoints: number;
  unreadCount: number;
  discoveredUnits: number;
  commandedUnits: number;
  summonedGods: number;
  totalGods: number;
}

export function collectionOverview(
  rec: CollectionRecord,
  progress?: ChapterProgress | null,
  rogue?: RogueProgress | null,
): CollectionOverview {
  const views = listAchievementViews(rec, progress, rogue);
  let unlockedCount = 0;
  let points = 0;
  let maxPoints = 0;
  for (const v of views) {
    const pts = TIER_POINTS[v.def.tier];
    maxPoints += pts;
    if (v.unlocked) {
      unlockedCount += 1;
      points += pts;
    }
  }
  return {
    unlockedCount,
    totalAchievements: ACHIEVEMENTS.length,
    points,
    maxPoints,
    unreadCount: rec.unreadAchievements.length,
    discoveredUnits: discoveredUnitCount(rec),
    commandedUnits: Object.keys(rec.usedUnits).filter((id) => !isPseudoUnit(id)).length,
    summonedGods: rec.summonedGods.length,
    totalGods: ALL_GOD_IDS.length,
  };
}

/* ── 对局与外部进度实时采集钩子 ────────────────────────────────────── */

function addSeen(rec: CollectionRecord, typeId: string): boolean {
  const base = baseUnitType(typeId);
  if (!base || isPseudoUnit(base)) return false;
  if (rec.seenUnits.includes(base)) return false;
  rec.seenUnits.push(base);
  return true;
}

function addUsed(rec: CollectionRecord, typeId: string, delta = 1): boolean {
  const base = baseUnitType(typeId);
  if (!base || isPseudoUnit(base)) return false;
  addSeen(rec, base);
  rec.usedUnits[base] = (rec.usedUnits[base] ?? 0) + delta;
  return true;
}

function addSummonedGod(rec: CollectionRecord, typeId: string, abilities?: readonly string[]): boolean {
  const base = baseUnitType(typeId);
  let godId: string | undefined;
  if (ALL_GOD_ID_SET.has(base)) godId = base;
  else if (abilities) {
    for (const ab of abilities) {
      const mapped = GOD_BY_SIGN.get(ab);
      if (mapped) { godId = mapped; break; }
    }
  }
  if (!godId) return false;
  if (!rec.summonedGods.includes(godId)) rec.summonedGods.push(godId);
  return true;
}

/** 同步历史章节/远征进度到典藏档案（老玩家无痛继承已有成就；首次静默同步不标未读爆屏） */
export function syncCollectionFromProgress(
  progress?: ChapterProgress | null,
  rogue?: RogueProgress | null,
  storage?: Storage | null,
  silent = true,
  now = Date.now(),
): AchievementDef[] {
  const rec = readCollection(storage);
  const derived = deriveProgressSummary(progress, rogue);
  let dirty = false;

  if (rogue?.profile?.unlockedUnits) {
    for (const id of rogue.profile.unlockedUnits) {
      if (addSeen(rec, id)) dirty = true;
    }
  }
  if (rogue?.profile?.barracks) {
    for (const u of rogue.profile.barracks) {
      if (!rec.usedUnits[baseUnitType(u.type)]) {
        addUsed(rec, u.type, 1);
        dirty = true;
      }
    }
  }
  if (derived.expeditionExtracts > rec.stats.expeditionExtracts) {
    rec.stats.expeditionExtracts = derived.expeditionExtracts;
    dirty = true;
  }
  if (derived.expeditionClears > rec.stats.expeditionClears) {
    rec.stats.expeditionClears = derived.expeditionClears;
    dirty = true;
  }

  const unlocked = evaluateAchievements(rec, derived, now, !silent);
  if (dirty || unlocked.length > 0) writeCollection(rec, storage);
  return unlocked;
}

/** 开局或进入战局时登记扩展包、当前可见单位与己方初始部队 */
export function noteMatchStart(
  state: GameState,
  playerSeat: PlayerId | null,
  progress?: ChapterProgress | null,
  rogue?: RogueProgress | null,
  storage?: Storage | null,
  now = Date.now(),
): AchievementDef[] {
  if (!playerSeat || state.config.godMode) return [];
  const rec = readCollection(storage);
  let dirty = false;

  for (const expId of state.config.expansionIds ?? []) {
    if (expId && !rec.usedExpansions.includes(expId)) {
      rec.usedExpansions.push(expId);
      dirty = true;
    }
  }
  for (const city of state.cities) {
    if (city.owner === playerSeat && city.era > rec.stats.maxEraReached) {
      rec.stats.maxEraReached = city.era;
      dirty = true;
    }
  }
  for (const u of state.units) {
    if (u.hp <= 0) continue;
    if (u.owner === playerSeat) {
      if (!rec.usedUnits[baseUnitType(u.type)]) {
        addUsed(rec, u.type, 1);
        dirty = true;
      } else if (addSeen(rec, u.type)) {
        dirty = true;
      }
      const def = state.unitTypes[u.type];
      if (def && def.era > rec.stats.maxEraReached) {
        rec.stats.maxEraReached = def.era;
        dirty = true;
      }
    } else if (!state.fog) {
      if (addSeen(rec, u.type)) dirty = true;
    }
  }

  const unlocked = evaluateAchievements(rec, deriveProgressSummary(progress, rogue), now, true);
  if (dirty || unlocked.length > 0) writeCollection(rec, storage);
  return unlocked;
}

/** 玩家单步行动成功结算后增量更新战绩、图鉴与成就 */
export function notePlayerAction(
  before: GameState,
  after: GameState,
  action: Action,
  actor: PlayerId,
  playerSeat: PlayerId | null,
  progress?: ChapterProgress | null,
  rogue?: RogueProgress | null,
  storage?: Storage | null,
  now = Date.now(),
): AchievementDef[] {
  if (!playerSeat || actor !== playerSeat || after.config.godMode) return [];
  const rec = readCollection(storage);
  let dirty = false;

  // 1. 招募部队 / 请神
  if (action.type === 'RECRUIT') {
    rec.stats.unitsRecruited += 1;
    addUsed(rec, action.unitType, 1);
    const def = after.unitTypes[action.unitType];
    if (def && def.era > rec.stats.maxEraReached) rec.stats.maxEraReached = def.era;
    if (def?.abilities?.includes(DIVINE)) {
      rec.stats.godsSummonedCount += 1;
      addSummonedGod(rec, action.unitType, def.abilities);
    }
    dirty = true;
  }

  // 2. 建造建筑
  if (action.type === 'BUILD') {
    rec.stats.buildingsBuilt += 1;
    addUsed(rec, action.unitType, 1);
    dirty = true;
  }

  // 3. 主动技能 / 神术
  if (action.type === 'HERO_SKILL') {
    rec.stats.skillsCast += 1;
    dirty = true;
  }

  // 4. 登神（gate:ascend:*）
  if (action.type === 'UNIT_ACTION' && action.actionId.startsWith('gate:ascend:')) {
    rec.stats.godsAscendedCount += 1;
    dirty = true;
  }

  // 5. 无双进化
  if (action.type === 'EVOLVE') {
    rec.stats.musouEvolutions += 1;
    const evolved = after.units.find((u) => u.id === action.unitId);
    if (evolved) addUsed(rec, evolved.type, 1);
    dirty = true;
  }

  // 6. 升级时代
  if (action.type === 'UPGRADE') {
    const city = after.cities.find((c) => c.id === action.cityId);
    if (city && city.era > rec.stats.maxEraReached) {
      rec.stats.maxEraReached = city.era;
      dirty = true;
    }
  }

  // 7. 占领 / 重建城池（统计归属变为己方的城池增量）
  let gainedCities = 0;
  for (const cAfter of after.cities) {
    if (cAfter.owner !== playerSeat) continue;
    const cBefore = before.cities.find((c) => c.id === cAfter.id);
    if (!cBefore || cBefore.owner !== playerSeat) gainedCities += 1;
  }
  if (gainedCities > 0) {
    rec.stats.citiesCaptured += gainedCities;
    dirty = true;
  }

  // 8. 歼敌统计（直接对比行动前后敌方存活单位，统一覆盖普攻、溅射、主动技能与神术击杀）
  let kills = 0;
  if (action.type === 'ATTACK' || action.type === 'HERO_SKILL' || action.type === 'UNIT_ACTION' || action.type === 'USE_DEVICE') {
    const afterAlive = new Set(after.units.filter((u) => u.hp > 0).map((u) => u.id));
    for (const u of before.units) {
      if (u.owner !== playerSeat && u.hp > 0 && !afterAlive.has(u.id)) {
        kills += 1;
        addSeen(rec, u.type);
      }
    }
  }
  if (kills > 0) {
    rec.stats.totalKills += kills;
    dirty = true;
  }

  // 9. 扫描己方最新在场单位（覆盖召唤物/进化体/登神体等）
  const beforeIds = new Set(before.units.map((u) => u.id));
  for (const u of after.units) {
    if (u.hp <= 0) continue;
    if (u.owner === playerSeat && !beforeIds.has(u.id)) {
      if (addUsed(rec, u.type, 1)) dirty = true;
    } else if (!after.fog && !beforeIds.has(u.id)) {
      if (addSeen(rec, u.type)) dirty = true;
    }
  }

  const unlocked = evaluateAchievements(rec, deriveProgressSummary(progress, rogue), now, true);
  if (dirty || unlocked.length > 0) writeCollection(rec, storage);
  return unlocked;
}

/** 战局胜负结算时登记胜场、最快胜局、零损完胜并与章节进度同步 */
export function noteMatchSettled(
  state: GameState,
  playerSeat: PlayerId | null,
  myLosses: number,
  progress?: ChapterProgress | null,
  rogue?: RogueProgress | null,
  storage?: Storage | null,
  now = Date.now(),
): AchievementDef[] {
  if (!playerSeat || state.config.godMode || !state.winner) return [];
  const rec = readCollection(storage);
  rec.stats.matchesPlayed += 1;

  for (const u of state.units) {
    if (u.hp > 0) addSeen(rec, u.type);
  }
  for (const city of state.cities) {
    if (city.owner === playerSeat && city.era > rec.stats.maxEraReached) {
      rec.stats.maxEraReached = city.era;
    }
  }

  const won = state.winner === playerSeat;
  if (won) {
    rec.stats.matchesWon += 1;
    const rounds = Math.max(1, state.round ?? Math.ceil(state.turn / 2));
    // 排除纯新手 0-1 之类 1~2 轮脚本关？不限制也可，或要求至少 3 轮以上避免极短教学误触发闪电奇袭
    if (rounds >= 3 && (rec.stats.fastestWinRounds === 0 || rounds < rec.stats.fastestWinRounds)) {
      rec.stats.fastestWinRounds = rounds;
    }
    if (rounds >= 5 && myLosses === 0) {
      rec.stats.zeroLossWins += 1;
    }
  }

  const unlocked = evaluateAchievements(rec, deriveProgressSummary(progress, rogue), now, true);
  writeCollection(rec, storage);
  return unlocked;
}

/** 远征搜掠事件（开箱 / 撤离 / 通关） */
export function noteExpeditionEvent(
  kind: 'chest' | 'extract' | 'clear',
  amount = 1,
  progress?: ChapterProgress | null,
  rogue?: RogueProgress | null,
  storage?: Storage | null,
  now = Date.now(),
): AchievementDef[] {
  const rec = readCollection(storage);
  if (kind === 'chest') rec.stats.expeditionChests += amount;
  else if (kind === 'extract') rec.stats.expeditionExtracts += amount;
  else if (kind === 'clear') {
    rec.stats.expeditionClears += amount;
    rec.stats.expeditionExtracts += amount;
  }
  const unlocked = evaluateAchievements(rec, deriveProgressSummary(progress, rogue), now, true);
  writeCollection(rec, storage);
  return unlocked;
}

/** 打开典藏殿堂时清空未读红点 */
export function markAchievementsRead(storage?: Storage | null): void {
  const rec = readCollection(storage);
  if (!rec.unreadAchievements.length) return;
  rec.unreadAchievements = [];
  writeCollection(rec, storage);
}
