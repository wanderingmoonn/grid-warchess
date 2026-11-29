/**
 * 肉鸽 2.0 的局内存档。
 *
 * 存什么：整个 `RunState`（一局走到哪儿、手里有什么）＋ 随机流的内部状态。
 * 不存什么：战斗中的 `GameState`。战斗是"进房间"才生成的临时局面——存档点
 * 落在**进房间之前**，所以打到一半关网页，续档会回到这间房的门口重打。
 * 这是有意的：战棋中途的局面涉及 AI 队列、迷雾记忆、撤回栈，存那个既大又脆。
 *
 * 三个原则：
 *   1. **坏了就当没有**：读档一律过 `sanitizeRun()`，任何一处不像样就整份丢掉，
 *      绝不让半个残档把游戏带崩（存档是玩家的时间，崩一次比丢一局更糟）。
 *   2. **版本对不上也丢掉**：`SAVE_VERSION` 加一，旧档直接失效并清掉。
 *      现在的数据形状改得勤，做"迁移"多半是在迁移一个已经不存在的形状。
 *   3. **不碰别的 key**：只读写自己的 `SAVE_KEY`，和主对局的存档互不干扰。
 */
import { ALL_UNITS, WORLDS, relicById } from './data.ts';
import { STRATEGIES, STEPS_PER_LAYER } from './run.ts';
import type { ArmyEntry, Buffs, LayerId, RoomKind, RoomNode, RunState, TrialDef } from './types.ts';

/** 存档落在 localStorage 里的键。改版本号不改这个键——旧档靠 `version` 判废 */
export const SAVE_KEY = 'grid-warchess:roguelike2:save';

/** 数据形状一改就要 +1；旧档会被丢掉（见文件头第 2 条） */
export const SAVE_VERSION = 1;

/** localStorage 的最小接口：测试里可以塞一个 Map 实现的假货 */
export interface StorageLike {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
}

export interface SaveFile {
  version: number;
  /** 最后一次写入的时间戳（毫秒） */
  savedAt: number;
  /** 随机流的 32 位内部状态（见 `rng.ts` 的 `state()`） */
  rng: number;
  run: RunState;
}

/** 开局页「继续上一局」卡片要显示的东西 */
export interface SaveSummary {
  strategyId: string;
  strategyName: string;
  layer: LayerId;
  /** 已经走完的步数（0 = 刚开局，还没进门） */
  step: number;
  gold: number;
  units: number;
  relics: number;
  /** 第二层的哪支史；第一层还没定时是空串 */
  world: string;
  savedAt: number;
  /** "3 分钟前"这种，给人看的 */
  ago: string;
}

const ROOM_KINDS: ReadonlySet<string> = new Set<RoomKind>([
  'battle',
  'elite',
  'siege',
  'special',
  'trial',
  'event',
  'shop',
  'rest',
  'boss',
]);

/** 默认存储：浏览器里的 localStorage；不可用（隐私模式 / 无 DOM）时返回 null */
export function defaultStorage(): StorageLike | null {
  try {
    const ls = (globalThis as unknown as { localStorage?: StorageLike }).localStorage;
    return ls ?? null;
  } catch {
    return null;
  }
}

// ---------------------------------------------------------------- 读 / 写

/**
 * 写档。返回是否成功（配额满、隐私模式都会失败，调用方不该因此崩掉）。
 *
 * `run.over` 非空时**不写**：结束的一局没有继续的必要，留着只会让开局页
 * 显示一个点进去就结束的"继续"。
 */
export function saveRun(run: RunState, rngState: number, st: StorageLike | null = defaultStorage()): boolean {
  if (!st || run.over) return false;
  const file: SaveFile = {
    version: SAVE_VERSION,
    savedAt: Date.now(),
    rng: rngState >>> 0,
    run,
  };
  try {
    st.setItem(SAVE_KEY, JSON.stringify(file));
    return true;
  } catch {
    // 超配额 / 被策略拦下：静默失败，游戏继续跑，只是这一局不能续
    return false;
  }
}

/**
 * 读档。**任何异常都返回 null**，并把坏档删掉——留着它只会在每次进开局页时
 * 再报一次同样的错。
 */
export function loadSave(st: StorageLike | null = defaultStorage()): SaveFile | null {
  if (!st) return null;
  let text: string | null = null;
  try {
    text = st.getItem(SAVE_KEY);
  } catch {
    return null;
  }
  if (!text) return null;
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch {
    clearSave(st);
    return null;
  }
  const file = readFile(raw);
  if (!file) {
    clearSave(st);
    return null;
  }
  return file;
}

/** 只读摘要（开局页用）：不返回整份 `RunState`，免得调用方误改 */
export function saveSummary(st: StorageLike | null = defaultStorage()): SaveSummary | null {
  const file = loadSave(st);
  if (!file) return null;
  const run = file.run;
  const strategy = STRATEGIES.find((s) => s.id === run.strategyId);
  return {
    strategyId: run.strategyId,
    strategyName: strategy?.name ?? run.strategyId,
    layer: run.layer,
    step: run.step,
    gold: run.gold,
    units: run.army.reduce((n, a) => n + a.count, 0),
    relics: run.relics.length,
    world: run.layer === 1 ? (run.worldLock ? WORLDS[run.worldLock].name : '') : WORLDS[run.world].name,
    savedAt: file.savedAt,
    ago: agoText(file.savedAt),
  };
}

export function clearSave(st: StorageLike | null = defaultStorage()): void {
  if (!st) return;
  try {
    st.removeItem(SAVE_KEY);
  } catch {
    /* 删不掉也没什么可做的 */
  }
}

export function hasSave(st: StorageLike | null = defaultStorage()): boolean {
  return loadSave(st) !== null;
}

// ---------------------------------------------------------------- 校验

function isObj(v: unknown): v is Record<string, unknown> {
  return typeof v === 'object' && v !== null && !Array.isArray(v);
}

function num(v: unknown, fallback = 0): number {
  return typeof v === 'number' && Number.isFinite(v) ? v : fallback;
}

function str(v: unknown, fallback = ''): string {
  return typeof v === 'string' ? v : fallback;
}

function strList(v: unknown): string[] {
  return Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string') : [];
}

function recordOfNum(v: unknown): Record<string, number> {
  const out: Record<string, number> = {};
  if (!isObj(v)) return out;
  for (const [k, n] of Object.entries(v)) if (typeof n === 'number' && Number.isFinite(n)) out[k] = n;
  return out;
}

/** 兵种还在不在（DLC 改名/删兵之后，旧档里的兵会指向不存在的 id） */
function knownUnit(type: string): boolean {
  return !!ALL_UNITS[type];
}

function readFile(raw: unknown): SaveFile | null {
  if (!isObj(raw)) return null;
  if (num(raw.version, -1) !== SAVE_VERSION) return null;
  const run = sanitizeRun(raw.run);
  if (!run) return null;
  return {
    version: SAVE_VERSION,
    savedAt: num(raw.savedAt, Date.now()),
    rng: num(raw.rng, run.seed) >>> 0,
    run,
  };
}

/**
 * 把 JSON 读回来的东西收敛成一个**能直接跑**的 `RunState`。
 *
 * 不是"验一下字段在不在"，而是**重建**：缺的可选字段补默认值，坏的单元
 * （不存在的兵种、不存在的藏品）剔掉，剔完不像样就整份返回 null。
 * 这样即使旧档来自一个旧版本的 DLC 组合，也不会在战斗里炸。
 */
export function sanitizeRun(raw: unknown): RunState | null {
  if (!isObj(raw)) return null;

  const seed = num(raw.seed, NaN);
  if (!Number.isFinite(seed)) return null;
  const strategyId = str(raw.strategyId);
  if (!STRATEGIES.some((s) => s.id === strategyId)) return null;

  const layerRaw = num(raw.layer, 0);
  if (layerRaw !== 1 && layerRaw !== 2 && layerRaw !== 3) return null;
  const layer = layerRaw as LayerId;

  const step = Math.max(0, Math.min(STEPS_PER_LAYER, Math.round(num(raw.step, 0))));
  const clock = Math.max(0, Math.min(STEPS_PER_LAYER, Math.round(num(raw.clock, 0))));

  const army: ArmyEntry[] = [];
  if (!Array.isArray(raw.army)) return null;
  for (const entry of raw.army) {
    if (!isObj(entry)) continue;
    const type = str(entry.type);
    const count = Math.round(num(entry.count, 0));
    if (!type || count <= 0 || !knownUnit(type)) continue;
    const exist = army.find((a) => a.type === type);
    if (exist) exist.count += count;
    else army.push({ type, count });
  }
  // 一个兵都没有的一局是没法继续的（战斗开局就判输）
  if (army.length === 0) return null;

  const plan = readPlan(raw.plan);
  if (!plan) return null;

  const world = str(raw.world);
  if (!(world in WORLDS)) return null;
  const lockRaw = raw.worldLock;
  const worldLock = typeof lockRaw === 'string' && lockRaw in WORLDS ? (lockRaw as RunState['worldLock']) : null;

  const buffsRaw = isObj(raw.buffs) ? raw.buffs : {};
  const buffs: Buffs = {
    atk: num(buffsRaw.atk),
    armor: num(buffsRaw.armor),
    hp: num(buffsRaw.hp),
    move: num(buffsRaw.move),
    enemyCut: num(buffsRaw.enemyCut),
    cityDamage: num(buffsRaw.cityDamage),
    defenseDamage: num(buffsRaw.defenseDamage),
    enemyHp: num(buffsRaw.enemyHp),
    tempUnits: num(buffsRaw.tempUnits),
  };

  return {
    seed,
    strategyId,
    packs: strList(raw.packs),
    world: world as RunState['world'],
    worldLock,
    worldBan: strList(raw.worldBan).filter((w) => w in WORLDS) as RunState['worldBan'],
    layer,
    step,
    gold: Math.max(0, Math.round(num(raw.gold, 0))),
    army,
    // 藏品 id 一定要在表里，否则 UI 的 relicDesc 会拿到 undefined
    relics: strList(raw.relics).filter((id) => !!relicById(id)),
    plan,
    clock,
    buffs,
    lastLoot: strList(raw.lastLoot).filter(knownUnit).slice(-3),
    extraPassives: strList(raw.extraPassives),
    bossDone: raw.bossDone === true,
    cultivation: recordOfNum(raw.cultivation),
    wounds: recordOfNum(raw.wounds),
    log: strList(raw.log).slice(-60),
    // 结束的一局不给续
    over: null,
  };
}

function readPlan(raw: unknown): RunState['plan'] | null {
  if (!isObj(raw) || !Array.isArray(raw.steps)) return null;
  if (raw.steps.length !== STEPS_PER_LAYER) return null;
  const steps: RoomNode[][] = [];
  for (const doorsRaw of raw.steps) {
    if (!Array.isArray(doorsRaw) || doorsRaw.length !== 2) return null;
    const doors: RoomNode[] = [];
    for (const doorRaw of doorsRaw) {
      const node = readNode(doorRaw);
      if (!node) return null;
      doors.push(node);
    }
    steps.push(doors);
  }
  return { steps };
}

function readNode(raw: unknown): RoomNode | null {
  if (!isObj(raw)) return null;
  const kind = str(raw.kind);
  if (!ROOM_KINDS.has(kind)) return null;
  const node: RoomNode = { kind: kind as RoomKind, title: str(raw.title), sub: str(raw.sub) };
  if (typeof raw.eventId === 'string') node.eventId = raw.eventId;
  if (isObj(raw.special)) {
    node.special = {
      faction: Math.round(num(raw.special.faction, 0)),
      name: str(raw.special.name),
      unit: str(raw.special.unit),
    };
  }
  if (isObj(raw.trial)) {
    const trial = readTrial(raw.trial);
    // 试炼的兵种没了就当它没写过：门还开着，进房间会退回普通战斗
    if (trial) node.trial = trial;
    else node.kind = 'battle';
  }
  return node;
}

function readTrial(raw: Record<string, unknown>): TrialDef | null {
  const world = str(raw.world);
  if (!(world in WORLDS)) return null;
  const enemy = strList(raw.enemy).filter(knownUnit);
  const reward = strList(raw.reward).filter(knownUnit);
  if (enemy.length === 0) return null;
  const trial: TrialDef = {
    id: str(raw.id, 'trial'),
    world: world as TrialDef['world'],
    title: str(raw.title, '试炼'),
    sub: str(raw.sub),
    enemy,
    reward,
  };
  if (typeof raw.rank === 'number') trial.rank = Math.round(raw.rank);
  if (typeof raw.seniorRank === 'number') trial.seniorRank = Math.round(raw.seniorRank);
  if (typeof raw.seniorType === 'string' && knownUnit(raw.seniorType)) trial.seniorType = raw.seniorType;
  return trial;
}

// ---------------------------------------------------------------- 文案

/** "刚刚 / 12 分钟前 / 3 小时前 / 2 天前" */
export function agoText(savedAt: number, now = Date.now()): string {
  const diff = Math.max(0, now - savedAt);
  const min = Math.floor(diff / 60000);
  if (min < 1) return '刚刚';
  if (min < 60) return `${min} 分钟前`;
  const hour = Math.floor(min / 60);
  if (hour < 24) return `${hour} 小时前`;
  return `${Math.floor(hour / 24)} 天前`;
}
