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

/**
 * 一次通关的"星级材质"（2026-12-16）：
 * 一次只达成 1 项挑战 → 铜星；一次达成 2 项 → 银星；一次达成 3 项 → 金星。
 * 存的是**一次通关的记录**；查等级按"已点亮的挑战数"反推（数字大 = 材质高）。
 */
export type StarGrade = 'bronze' | 'silver' | 'gold';

export const STAR_GRADE_RANK: Record<StarGrade, number> = { bronze: 1, silver: 2, gold: 3 };

/** 按一次通关达成的挑战数给材质：1→铜、2→银、3→金；0 项 = 没有星 */
export function starGradeOf(count: number): StarGrade | null {
  if (count >= 3) return 'gold';
  if (count === 2) return 'silver';
  if (count === 1) return 'bronze';
  return null;
}

/** **一次通关**的成绩：哪几项挑战是这次一起达成的（同一次的挑战数决定材质）。 */
export interface StarAward {
  /** 这次一起达成的挑战 id（1~3 个） */
  ids: string[];
  /** 这次拿到的材质：1 铜 / 2 银 / 3 金 */
  grade: StarGrade;
}

/** 一个节点的通关记录 */
export interface NodeRecord {
  cleared: true;
  /** 什么时候通的（毫秒时间戳）。以后做"最近通关"用 */
  at: number;
  /** 用了几个回合 */
  turns?: number;
  /** 自己死了几个兵 */
  myLosses?: number;
  /** 困难模式已达成的挑战 id 列表（每项 1 颗星，跨多次挑战累计取并集，最多 3 颗） */
  stars?: string[];
  /**
   * 每次通关留下的星级材质记录（2026-12-16，与 `stars` 并列）。
   * 老记录没有这一项 = 按 `stars` 里的挑战数兜底成一颗铜星（见 `starGradesOf`）。
   */
  awards?: StarAward[];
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
  if (Array.isArray(v.stars)) {
    const clean = [...new Set(v.stars.filter((s): s is string => typeof s === 'string' && s.trim().length > 0))].slice(0, 3);
    if (clean.length > 0) out.stars = clean;
  }
  if (Array.isArray(v.awards)) {
    const clean = v.awards
      .map((a) => asAward(a))
      .filter((a): a is StarAward => !!a)
      .slice(0, 3);
    if (clean.length > 0) out.awards = clean;
  }
  return out;
}

function asAward(value: unknown): StarAward | null {
  if (!value || typeof value !== 'object') return null;
  const a = value as Record<string, unknown>;
  if (!Array.isArray(a.ids)) return null;
  const ids = [...new Set(a.ids.filter((x): x is string => typeof x === 'string' && x.trim().length > 0))];
  if (ids.length === 0) return null;
  const grade = a.grade === 'gold' || a.grade === 'silver' || a.grade === 'bronze'
    ? a.grade
    : starGradeOf(ids.length);
  return grade ? { ids: ids.slice(0, 3), grade } : null;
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
  score: { turns?: number; myLosses?: number; earnedStars?: readonly string[]; challenges?: readonly { id: string }[] } = {},
  now = Date.now(),
): ChapterProgress {
  const prev = progress[nodeId];
  const rec: NodeRecord = { cleared: true, at: now };
  if (typeof score.turns === 'number') rec.turns = score.turns;
  if (typeof score.myLosses === 'number') rec.myLosses = score.myLosses;
  // 困难模式星级累计取并集：普通模式重打不会清掉已点亮的星
  // 作者换过挑战时，先筛掉旧编号再截取三颗星。旧存档也不能反过来挤掉新版挑战。
  const mergedStars = [...currentStars([...(prev?.stars ?? []), ...(score.earnedStars ?? [])], score.challenges)].slice(0, 3);
  if (mergedStars.length > 0) rec.stars = mergedStars;
  /*
   * 星级材质（2026-12-16）：**这次一起达成了几项**决定这次留下什么材质。
   * 这一次达成的挑战要筛到「现在关卡里还存在的」——作者删掉的旧挑战不该算材质。
   * 已留下的 awards 取并集保留（一次 1 项留下铜，下次 2 项留下银；高的不会被低的顶掉）。
   */
  const thisRun = [...new Set(score.earnedStars ?? [])].filter((id) =>
    !score.challenges || score.challenges.some((c) => c.id === id),
  );
  const grade = starGradeOf(thisRun.length);
  const kept = (prev?.awards ?? []).map((a) => ({ ids: [...a.ids], grade: a.grade }));
  if (grade) kept.push({ ids: thisRun.slice(0, 3), grade });
  /*
   * 同一组挑战（同一串 ids）只留材质最高的那条；不同组都留着——
   * 查询时每颗星取"包含它的所有记录里最高的材质"，所以这里不用扔低档。
   * （2026-12-16：先 3 次各 1 铜、再 1 次 3 金 → 金那条留下、三条铜可以扔。
   * 反过来：先 2 银 [a,b]、再 1 铜 [c] → 两条都留，查询得 a=银 b=银 c=铜。）
   */
  const byKey = new Map<string, StarAward>();
  for (const a of kept) {
    const key = [...a.ids].sort().join('\u0000');
    const prevA = byKey.get(key);
    if (!prevA || STAR_GRADE_RANK[a.grade] > STAR_GRADE_RANK[prevA.grade]) byKey.set(key, a);
  }
  if (byKey.size > 0) rec.awards = [...byKey.values()];
  return { ...progress, [nodeId]: rec };
}

function currentStars(stars: readonly string[], challenges?: readonly { id: string }[]): Set<string> {
  return new Set(challenges ? stars.filter((id) => challenges.some((c) => c.id === id)) : stars);
}

/** 查某节点已点亮的困难挑战 id 集合 */
export function earnedStarsOf(progress: ChapterProgress, nodeId: string, challenges?: readonly { id: string }[]): Set<string> {
  return currentStars(progress[nodeId]?.stars ?? [], challenges);
}

/**
 * 某节点每颗亮星各自是什么材质（2026-12-16）。
 *
 * 怎么算：同一次的挑战在 `awards` 里是一组（1 项 = 铜，2 项 = 银，3 项 = 金）；
 * 返回**每颗亮星**对应的材质（按 `stars` 的顺序取每颗星所在那组的材质）。
 * 老记录没有 `awards`：按 `stars` 里的挑战数兜底成一颗铜星（3 项也给一颗铜——
 * 当年是"三项各 1 颗星"，材质这个概念还没有，不追认成金）。
 */
export function starGradesOf(
  progress: ChapterProgress,
  nodeId: string,
  challenges?: readonly { id: string }[],
): StarGrade[] {
  const rec = progress[nodeId];
  const lit = currentStars(rec?.stars ?? [], challenges);
  const stars = [...lit];
  if (stars.length === 0) return [];
  const awards = (rec?.awards ?? []).filter((a) => a.ids.some((id) => lit.has(id)));
  if (awards.length === 0) return stars.map(() => 'bronze' as StarGrade);
  /*
   * 每颗星取**所有包含它的记录里最高的材质**（2026-12-16：高级可替换低级）。
   * 不能按"第一条包含它的记录"找：先拿铜、再一次性拿三金时，`awards` 里
   * 铜那条在前、金那条在后，取第一条会把金盖回铜。
   */
  return stars.map((id) => {
    let best: StarGrade | null = null;
    for (const a of awards) {
      if (!a.ids.includes(id)) continue;
      if (!best || STAR_GRADE_RANK[a.grade] > STAR_GRADE_RANK[best]) best = a.grade;
    }
    return best ?? 'bronze';
  });
}

/**
 * 某节点的**最高材质**（没有星 = null）。用于选关徽章：一次打通 2 项 = 银星，
 * 不代表 3 颗都是银——徽章只按"已点亮了几颗星、最高是什么材质"显示。
 */
export function starGradeOfNode(
  progress: ChapterProgress,
  nodeId: string,
  challenges?: readonly { id: string }[],
): StarGrade | null {
  const grades = starGradesOf(progress, nodeId, challenges);
  if (grades.length === 0) return null;
  return grades.reduce<StarGrade>((best, g) => (STAR_GRADE_RANK[g] > STAR_GRADE_RANK[best] ? g : best), 'bronze');
}

/** 查某节点记录的星数（0~3） */
export function starCountOf(record: NodeRecord | null | undefined, challenges?: readonly { id: string }[]): number {
  return Math.min(3, currentStars(record?.stars ?? [], challenges).size);
}

/** 已通关的节点 id 集合。`nodeState` 之类吃的是这个，不是整份进度 */
export function clearedSet(progress: ChapterProgress): Set<string> {
  return new Set(Object.keys(progress).filter((id) => progress[id]?.cleared === true));
}

/** 清空**全部**进度。返回空对象，不改传进来的那个 */
export function clearProgress(): ChapterProgress {
  return {};
}

/**
 * 只清**一章**的进度（2026-12-05 用户定：按章清，全清清太多了）。
 *
 * ── 为什么要按章清 ──────────────────────────────────────────────
 *
 * 玩家想重打的是"新手教学"或者某一章，不是把全部进度归零——
 * 全清之后连"我打到第几章"都忘了，而且别的章的通关记录白白丢掉。
 *
 * ── 传进来的是节点 id 列表，不是一个"章"对象 ────────────────────
 *
 * 这个文件**不认识 `Chapter`**（它只存"哪个节点通了"，不知道章是什么）。
 * 让它去 import 章数据会把存储层和内容绑死——以后章改成从服务器读，
 * 这里就得跟着改。所以由调用方把"这一章有哪些节点"算好传进来。
 */
export function clearChapter(progress: ChapterProgress, nodeIds: readonly string[]): ChapterProgress {
  if (nodeIds.length === 0) return progress;
  const drop = new Set(nodeIds);
  const out: ChapterProgress = {};
  for (const [id, rec] of Object.entries(progress)) {
    if (!drop.has(id)) out[id] = rec;
  }
  /*
   * 一个都没删掉就**原样返回传进来那份**（引用不变）：
   * 调用方靠 `after === before` 判断"有没有变化、要不要写盘"，
   * 每次都返回新对象会让它白写一次。
   */
  return Object.keys(out).length === Object.keys(progress).length ? progress : out;
}

/** 只给用例用：清掉本机的那份 */
export function clearProgressStorage(storage: Storage, key = PROGRESS_KEY): void {
  try {
    storage.removeItem(key);
  } catch {
    /* 同上：存不了的地方也删不了，无所谓 */
  }
}
