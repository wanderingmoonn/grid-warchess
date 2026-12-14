/**
 * 肉鸽一局（run）的状态与存档。
 *
 * 这里只放**数据与纯函数**：不碰 DOM、不碰 localStorage（存成字符串进出），
 * 这样能在 node 里直接单测。真正的落盘在 UI 层。
 */

import { ensureRosterIdentity, natural } from './roster.ts';
import { ESCORT_SEAL, isPermitItem, itemById, padGear } from './items.ts';
import { normalizeExpeditionPacks } from './packs.ts';
import { zoneById } from './zones.ts';
import type { RunnerSnapshot } from './runner.ts';
import type { RaidLootEntry } from './exp.ts';

export interface UnitRecord {
  sorties: number;
  extracts: number;
  kills: number;
  loot: number;
  lastLayer: number;
  wounds: number;
}

export interface ActiveRaid {
  stageNode: number;
  snap: RunnerSnapshot;
  lootLog: RaidLootEntry[];
  stageStartSnapshot?: string;
  /** 与本趟日志同一时刻的棋盘，支持备份及跨设备续盘。 */
  matchSnapshot?: string;
  guardsKilled?: number;
  alertLevel?: number;
  nextWaveTurn?: number;
  unitGear?: Record<string, (string | null)[]>;
  discoveredInRaid?: string[];
  overflowCount?: number;
}

/** 带进下一关的兵。HP 跨关保留（2026-11-19 定），城内回血已取消，靠整备关恢复。 */
export interface RosterUnit {
  /** 兵种 id（对应 UnitTypeDef.id） */
  type: string;
  /** 当前 HP：跨关保留，进战斗时原样写进 state.units */
  hp: number;
  /** 抽到这张卡时的等级（0 = 没升级） */
  cardLv: number;
  /**
   * 3 格装备（2026-11-29，搜打撤改造）。
   *
   * **穿戴与携带是同一批格子**：穿在身上的和要带出去的战利品抢位置。
   * 撤离成功 → 原样带回；死在里头 → 全丢（见 items.ts）。
   */
  gear?: (string | null)[];
  uid?: string;
  exp?: number;
  rank?: number;
  record?: Partial<UnitRecord>;
  serial?: number | string;
}

/** 走过的一个节点。战斗关记关卡 id，整备关记 'rest'。 */
export interface StageRef {
  kind: 'battle' | 'rest';
  /** 战斗是关卡 id；整备关固定 'rest' */
  id: string;
  /** 这一关的种子：同一节点重开时用它，保证"重开的是同一局" */
  seed: number;
}

export interface RunState {
  zoneId?: string;
  expansions?: string[];
  unlockedUnits?: string[];
  activeRaid?: ActiveRaid;
  nextSerial?: number;
  /** 存档版本。结构变了就 +1，并在 parseRun 里写迁移 */
  v: 1;
  seed: number;
  gold: number;
  act: number;
  node: number;
  totalStages: number;
  roster: RosterUnit[];
  relics: string[];
  /** 兵种卡 id → 已抽到张数（3 张 = 1 级，见 cards.ts） */
  cards: Record<string, number>;
  path: StageRef[];
  /** 开局时选"是否允许重开本关"。false = 硬核 */
  allowRestart: boolean;
  restartsUsed: number;
  /** 城墙加固进度：累计 2 次才升一级（兵额 4 → 9） */
  wallProgress: number;
  /**
   * 城市时代（1~8）。**这是玩家花钱买来的成长**：整备关里可以升，
   * 升了之后高阶兵种卡更容易抽到、可上场的兵种更多（2026-11-19 定）。
   * 关卡不再写死时代，一律用这个值开局。
   */
  cityEra: number;
  /** 开局选的主分支（升级路线），决定卡池偏向 */
  branch: string;
  /** 战术卡背包（只放"下一关才生效"的那种，比如空投援军） */
  tactics: string[];
  /**
   * 城的血跨关保留（2026-11-19）。
   *
   * 之前每关 `createMatch` 都造一座满血新城，等于"城每关自动修满"，
   * 修城这个整备项就没有落点。现在把上一关结束时的城血带进下一关；
   * `null` 表示"这一关还没有记录"（第一关按满血开）。
   */
  cityHp: number | null;
  /** 整备里选了"修城"：下一关开局把城修满 */
  repairNext: boolean;
  /**
   * 钥匙（2026-11-29）。**跨关保留、不占 3 格**。
   *
   * 为什么不占格：3 格是"能换钱的东西"的位置，钥匙是通行证。
   * 让它占格，玩家每趟都要做一次"带不带钥匙"的行政计算，
   * 而真正的决策应该是"这趟值不值得去那个锁着的箱子"。
   */
  keys?: number;
  /** 旧存档已写入局外仓库时保留，最终结算时据此跳过重复入库。 */
  archived?: boolean;
  /** 免费建造次数：每抽到一张兵种卡送一次，下一关造兵免单 */
  freeBuilds: number;
}

export const RUN_KEY = 'warchess:run:v1';

export interface NewRunOptions {
  allowRestart: boolean;
  totalStages?: number;
  /** 开局选的升级路线；不传就是步战 */
  branch?: string;
}

export function newRun(seed: number, opts: NewRunOptions): RunState {
  return {
    v: 1,
    seed,
    gold: 0,
    act: 1,
    node: 0,
    totalStages: opts.totalStages ?? 3,
    roster: [],
    relics: [],
    cards: {},
    path: [],
    allowRestart: opts.allowRestart,
    restartsUsed: 0,
    wallProgress: 0,
    cityEra: 1,
    branch: opts.branch ?? 'cold',
    tactics: [],
    cityHp: null,
    repairNext: false,
    freeBuilds: 0,
  };
}

export function serializeRun(run: RunState): string {
  return JSON.stringify(run);
}

/**
 * 读档。只认当前版本；不认识的版本返回 null（宁可让玩家重开，也不要带着
 * 半懂的结构跑下去——那会变成"数据看着在、其实全错"的 bug）。
 */
function cleanRaid(raid: ActiveRaid | undefined): ActiveRaid | undefined {
  if (!raid?.snap || !['battle', 'evac', 'done'].includes(raid.snap.phase) || !Array.isArray(raid.lootLog)) return;
  const { phase, evacLeft, clearedTurn } = raid.snap;
  return {
    stageNode: natural(raid.stageNode),
    ...(raid.alertLevel !== undefined && { alertLevel: natural(raid.alertLevel) }),
    ...(raid.nextWaveTurn && { nextWaveTurn: natural(raid.nextWaveTurn) }),
    ...(raid.overflowCount && { overflowCount: natural(raid.overflowCount) }),
    ...(Array.isArray(raid.discoveredInRaid) && { discoveredInRaid: raid.discoveredInRaid.filter(id => typeof id === 'string' && itemById(id)) }),
    ...(raid.unitGear && { unitGear: Object.fromEntries(Object.entries(raid.unitGear)
      .filter(([, gear]) => Array.isArray(gear))
      .map(([id, gear]) => [id, padGear(gear).map(g => typeof g === 'string' &&
        (itemById(g) || isPermitItem(g) || g === ESCORT_SEAL) ? g : null)])) }),
    snap: { phase, evacLeft: natural(evacLeft), clearedTurn: clearedTurn === null ? null : natural(clearedTurn) },
    lootLog: raid.lootLog.filter(e => typeof e?.unitId === 'string' && [1, 2, 3].includes(e.tier))
      .map(e => ({ unitId: e.unitId, tier: e.tier, deep: e.deep === true })),
    ...(raid.guardsKilled !== undefined ? { guardsKilled: natural(raid.guardsKilled) } : {}),
    ...(typeof raid.matchSnapshot === 'string' ? { matchSnapshot: raid.matchSnapshot } : {}),
    ...(typeof raid.stageStartSnapshot === 'string' ? { stageStartSnapshot: raid.stageStartSnapshot } : {}),
  };
}

export function parseRun(raw: string | null, start?: number, reserved: RosterUnit[] = []): RunState | null {
  if (!raw) return null;
  try {
    const obj = JSON.parse(raw) as Partial<RunState>;
    if (!obj || obj.v !== 1) return null;
    if (typeof obj.seed !== 'number' || !Number.isSafeInteger(obj.seed) || !Array.isArray(obj.roster)) return null;
    const { roster, nextSerial } = ensureRosterIdentity(obj.roster, Math.max(start ?? 1, natural(obj.nextSerial)), reserved);
    const activeRaid = cleanRaid(obj.activeRaid);
    const ids = (v: unknown) => Array.isArray(v) ? v.filter(x => typeof x === 'string') : [];
    return {
      ...newRun(obj.seed, { allowRestart: obj.allowRestart === true, totalStages: natural(obj.totalStages) || 3 }),
      // 单独的 v1 run 编解码保持原花名册形状，联合档案加载时才分配全局编号。
      roster: start === undefined && !obj.zoneId ? obj.roster : roster,
      gold: natural(obj.gold), node: natural(obj.node), act: natural(obj.act) || 1,
      cards: Object.fromEntries(Object.entries(obj.cards ?? {}).filter(([k]) => !Object.hasOwn(Object.prototype, k))
        .map(([k, v]) => [k, natural(v)])),
      path: Array.isArray(obj.path) ? obj.path.filter(p => typeof p?.id === 'string' &&
        (p.kind === 'rest' || p.kind === 'battle') && Number.isSafeInteger(p.seed))
        .map(({ kind, id, seed }) => ({ kind, id, seed })) : [],
      restartsUsed: natural(obj.restartsUsed), wallProgress: natural(obj.wallProgress),
      cityEra: Math.min(8, natural(obj.cityEra) || 1),
      branch: typeof obj.branch === 'string' ? obj.branch : 'cold',
      relics: ids(obj.relics).filter(id => id !== 'packhorse'), tactics: ids(obj.tactics),
      cityHp: typeof obj.cityHp === 'number' && obj.cityHp > 0 && obj.cityHp < 10000 ? obj.cityHp : null,
      repairNext: obj.repairNext === true, freeBuilds: natural(obj.freeBuilds),
      ...(obj.keys !== undefined ? { keys: natural(obj.keys) } : {}),
      ...(obj.archived !== undefined ? { archived: obj.archived === true } : {}),
      ...(zoneById(obj.zoneId) ? { zoneId: obj.zoneId } : {}),
      ...(Array.isArray(obj.expansions) ? { expansions: normalizeExpeditionPacks(ids(obj.expansions)) } : {}),
      ...(Array.isArray(obj.unlockedUnits) ? { unlockedUnits: ids(obj.unlockedUnits) } : {}),
      ...(activeRaid ? { activeRaid } : {}),
      ...((start !== undefined && roster.length) || obj.nextSerial !== undefined ? { nextSerial } : {}),
    };
  } catch {
    return null;
  }
}

/** 这一局还能不能再开本关（重开次数由开局的 allowRestart 决定，次数不限） */
export function canRestart(run: RunState): boolean {
  return run.allowRestart;
}

/**
 * 重开本关：回到**进关前**的那一份 run（2026-11-21）。
 *
 * 契约只有一句：**本关的成果一律作废**——这一关挣的金币、掉的遗物、抽的卡、
 * 花掉的免费建造次数，全部还原成进关那一刻的样子。所以不能"在场上改一改"，
 * 必须拿进关前的快照覆盖（快照由 UI 层在 `startRogueStage` 里拍）。
 *
 * 唯一保留的是 `restartsUsed`：它记的是"往这条命上又赌了一次"，
 * 不属于本关成果，谁也不能把它还原。
 */
export function restartRun(stageStart: RunState, current: RunState): RunState {
  const next = structuredClone(stageStart);
  next.restartsUsed = current.restartsUsed + 1;
  // 开局选项是这一整局的性质，不跟着快照走神
  next.allowRestart = current.allowRestart;
  return next;
}
