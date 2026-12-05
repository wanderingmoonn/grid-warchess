/**
 * 关卡主线的通关进度（2026-12-05）。
 *
 * ── 为什么单独存，不塞进对局存档 ──────────────────────────────────
 *
 * 进度是**跨局**的东西：一局打完了、存档删了，进度不该跟着没。
 * 塞进 `GameState` 还有个更实际的问题——`GameState` 是"这一局"的快照，
 * 而进度是"一辈子"的累积，两种寿命不同的东西放一起，迟早有一边被另一边覆盖。
 *
 * ── 存的是什么 ───────────────────────────────────────────────────
 *
 * ```
 * {
 *   "t1": { cleared: true, at: 1764..., turns: 12, myLosses: 0 },
 *   "t2": { cleared: true, at: 1764..., turns: 8,  myLosses: 1 }
 * }
 * ```
 *
 * **只有 `cleared: true` 会解锁下一关。** `turns` / `myLosses` 现在只显示，
 * 不做门槛；以后做"完美通关"时不用改这个结构，只是多一个判断。
 *
 * ── 尺寸控制 ─────────────────────────────────────────────────────
 *
 * 一个节点大约 70 字节。就算以后做 500 关也就 35KB，远没到 localStorage
 * 的 5MB 上限。**所以不做清理、不做增量**——那种优化等真撞上再说。
 */

/** 一个节点的通关记录 */
export interface NodeRecord {
  cleared: true;
  /** 什么时候通的（毫秒时间戳）。以后做"最近通关"用 */
  at: number;
  /** 用了几个回合 */
  turns?: number;
  /** 自己死了几个兵 */
  myLosses?: number;
}

/** 全部进度：节点 id → 记录 */
export type ChapterProgress = Record<string, NodeRecord>;

export const PROGRESS_KEY = 'warchess:chapter-progress:v1';

/**
 * 读进度。
 *
 * **读不懂就当空的**，不抛错：这份数据坏了不该让整个游戏打不开，
 * 大不了玩家重打一遍——比"打不开"好得多。
 *
 * 逐个检查的原因是：一个节点的记录坏了，不该连累其他节点的进度。
 */
export function readProgress(storage: Storage, key = PROGRESS_KEY): ChapterProgress {
  const out: ChapterProgress = {};
  let raw: string | null = null;
  try {
    raw = storage.getItem(key);
  } catch {
    // 隐私模式下 `getItem` 也可能抛（Safari 老版本）
    return out;
  }
  if (!raw) return out;
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    return out;
  }
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return out;
  for (const [id, value] of Object.entries(parsed as Record<string, unknown>)) {
    const rec = asRecord(value);
    if (rec) out[id] = rec;
  }
  return out;
}

/** 一条记录的形状对不对。**要求 `cleared` 必须是 `true`**——它是唯一的解锁依据 */
function asRecord(value: unknown): NodeRecord | null {
  if (!value || typeof value !== 'object') return null;
  const v = value as Record<string, unknown>;
  if (v.cleared !== true) return null;
  const at = typeof v.at === 'number' && Number.isFinite(v.at) ? v.at : 0;
  const out: NodeRecord = { cleared: true, at };
  if (typeof v.turns === 'number' && Number.isFinite(v.turns)) out.turns = v.turns;
  if (typeof v.myLosses === 'number' && Number.isFinite(v.myLosses)) out.myLosses = v.myLosses;
  return out;
}

/** 写进度。写不进去（隐私模式 / 超限）就静默失败：这一局的进度丢了，但游戏还能玩 */
export function writeProgress(storage: Storage, progress: ChapterProgress, key = PROGRESS_KEY): void {
  try {
    storage.setItem(key, JSON.stringify(progress));
  } catch {
    /* 存不了：玩家下次进来这一关还是没亮，但至少不会崩 */
  }
}

/**
 * 记一个节点打通了。
 *
 * 返回**新的**进度对象（不就地改传进来的那个）——就地改会让"存之前先比较
 * 有没有变化"这类逻辑失效，而且调用方手里拿着的那份会莫名其妙变成新值。
 *
 * 重打一关会覆盖旧记录：成绩以**最后一次**为准。
 * 为什么不是"取最好的"：现在没有评分，说不清哪次更好；
 * 等真做了评分，把 here 换成"取较好的那次"只是改这一个函数。
 */
export function markCleared(
  progress: ChapterProgress,
  nodeId: string,
  score: { turns?: number; myLosses?: number } = {},
  now = Date.now(),
): ChapterProgress {
  const rec: NodeRecord = { cleared: true, at: now };
  if (typeof score.turns === 'number') rec.turns = score.turns;
  if (typeof score.myLosses === 'number') rec.myLosses = score.myLosses;
  return { ...progress, [nodeId]: rec };
}

/** 已通关的节点 id 集合。`nodeState` 之类吃的是这个，不是整份进度 */
export function clearedSet(progress: ChapterProgress): Set<string> {
  return new Set(Object.keys(progress).filter((id) => progress[id]?.cleared === true));
}

/** 清空进度（"重打主线"按钮）。返回空对象，不改传进来的那个 */
export function clearProgress(): ChapterProgress {
  return {};
}

/** 只给用例用：清掉本机的那份 */
export function clearProgressStorage(storage: Storage, key = PROGRESS_KEY): void {
  try {
    storage.removeItem(key);
  } catch {
    /* 同上：存不了的地方也删不了，无所谓 */
  }
}
