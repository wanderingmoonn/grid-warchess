/**
 * 整份存档的导出 / 合并导入（2026-12-16 用户要求）。
 *
 * ── 为什么要有这一份 ──────────────────────────────────────────────
 *
 * 以前只能导出**当前对局**（`exportMatch`），章节进度、远征搜掠（肉鸽）的
 * 元进度都各存在本机 localStorage 里，于是"本地打的进度 → 服务器上那个浏览器"
 * 和"服务器上的进度 → 本地"两边都对不上。这里把**存档里的全部内容**打成一个码：
 * 复制这个码，到另一台设备粘贴导入即可。
 *
 * ── 格式 ──────────────────────────────────────────────────────────
 *
 *   WSA1:<base64url(JSON)>:<crc32 hex 8>
 *
 *   JSON = {
 *     v: 1,
 *     exportedAt: number,
 *     progress: { [nodeId]: NodeRecord },        // 战役章节进度
 *     rogue?: { profile, run }                    // 远征搜掠进度（有才带）
 *   }
 *
 * 和肉鸽的 WRE2 同一个做法：带版本前缀 + 8 位校验和，粘贴被截断/手改时能立刻
 * 判出来（`ok: false` 带原因），绝不默默写坏存档。
 *
 * ── 导入是**合并**，不是覆盖 ─────────────────────────────────────
 *
 * 用户原话：「在导入存档的时候，不是覆盖，而是合并进度。」
 *   · 章节进度按节点合并：同一节点两份都有 → `stars` 取并集（挑战 id），
 *     `awards` 按"每颗星取更高材质"合并（高级替换低级，低级不顶高级），
 *     `turns / myLosses` 取**更小的**（更好的成绩）；只有一边有 → 直接收下。
 *   · 远征搜掠：两边都有的 profile 取合并（金币/最远关取大、解锁取并集）；
 *     本机有正在进行的 run 就不动它，只有本机没有时才收导入的那个。
 *   · 合并前先把当前档原样存一份备份键，合并结果写回；写不进去（隐私模式）静默。
 *
 * 这一份模块只管"码 ↔ 数据"，不碰任何 UI。
 */

import {
  PROGRESS_KEY,
  readProgress,
  writeProgress,
  starGradesOf,
  STAR_GRADE_RANK,
  type ChapterProgress,
  type NodeRecord,
  type StarAward,
  type StarGrade,
} from './chapter-progress.ts';
import { ROGUE_PROGRESS_KEY } from './rogue.ts';

/** 整档导出码的前缀与版本（改格式要换这个前缀） */
export const WHOLE_SAVE_PREFIX = 'WSA1:';
/** 导入前的备份键（不改主键，出问题还能找回来） */
export const WHOLE_SAVE_BACKUP_KEY = 'warchess:whole-save:backup:v1';

export interface WholeSaveRogue {
  /** 远征搜掠的 profile / run 原样 JSON（不在这里重写字段规则，交给 storage/rogue.ts 解析） */
  profile: unknown;
  run: unknown;
}

export interface WholeSaveData {
  v: 1;
  exportedAt: number;
  /** 战役章节进度（nodeId → NodeRecord） */
  progress: ChapterProgress;
  /** 远征搜掠进度，没有就不带 */
  rogue?: WholeSaveRogue;
}

/* ── crc32 / base64url（和 storage/rogue.ts 同一套实现，保证两边算法可比）── */

const CRC_TABLE = (() => {
  const t = new Uint32Array(256);
  for (let i = 0; i < 256; i += 1) {
    let c = i;
    for (let k = 0; k < 8; k += 1) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    t[i] = c >>> 0;
  }
  return t;
})();

function crc32(bytes: Uint8Array): string {
  let c = 0xffffffff;
  for (let i = 0; i < bytes.length; i += 1) c = CRC_TABLE[(c ^ bytes[i]!) & 0xff]! ^ (c >>> 8);
  return ((c ^ 0xffffffff) >>> 0).toString(16).padStart(8, '0');
}

function base64url(bytes: Uint8Array): string {
  let binary = '';
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary).replaceAll('+', '-').replaceAll('/', '_').replace(/=+$/, '');
}

/* ── 导出 ───────────────────────────────────────────────────────── */

/** 从 localStorage 读当前整份存档（章节进度 + 远征搜掠）；读不到的部分当空。 */
export function readWholeSave(storage: Storage, now = Date.now()): WholeSaveData {
  const progress = readProgress(storage);
  let rogue: WholeSaveRogue | undefined;
  try {
    const raw = storage.getItem(ROGUE_PROGRESS_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as { profile?: unknown; run?: unknown };
      if (parsed && typeof parsed === 'object') {
        rogue = { profile: parsed.profile ?? null, run: parsed.run ?? null };
      }
    }
  } catch {
    /* 读不出来就不带，不阻塞导出 */
  }
  return rogue ? { v: 1, exportedAt: now, progress, rogue } : { v: 1, exportedAt: now, progress };
}

/** 导出成存档码：`WSA1:<base64url>：<crc32>`（中间是英文冒号） */
export function exportWholeSaveCode(data: WholeSaveData): string {
  const bytes = new TextEncoder().encode(JSON.stringify(data));
  return `${WHOLE_SAVE_PREFIX}${base64url(bytes)}:${crc32(bytes)}`;
}

/** 解析存档码；格式坏 / 校验和不对 / 字段缺 → 返回原因（不抛错）。 */
export function parseWholeSaveCode(
  text: string,
): { ok: true; data: WholeSaveData } | { ok: false; reason: string } {
  try {
    const trimmed = text.trim();
    if (!trimmed.startsWith(WHOLE_SAVE_PREFIX)) {
      return { ok: false, reason: '这不是整份存档码（应以 WSA1: 开头）' };
    }
    const rest = trimmed.slice(WHOLE_SAVE_PREFIX.length);
    const match = /^([\w-]+):([\da-fA-F]{8})$/.exec(rest);
    if (!match) return { ok: false, reason: '存档码格式不对：应为 WSA1:数据:校验和' };
    const binary = atob(match[1]!.replaceAll('-', '+').replaceAll('_', '/'));
    const bytes = Uint8Array.from(binary, (c) => c.charCodeAt(0));
    if (base64url(bytes) !== match[1] || crc32(bytes) !== match[2]!.toLowerCase()) {
      return { ok: false, reason: '存档校验失败，请检查复制是否完整（可能被截断）' };
    }
    const parsed = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(bytes)) as Partial<WholeSaveData>;
    if (!parsed || parsed.v !== 1 || typeof parsed.progress !== 'object' || parsed.progress === null) {
      return { ok: false, reason: '存档字段不完整或版本不支持' };
    }
    const data: WholeSaveData = {
      v: 1,
      exportedAt: typeof parsed.exportedAt === 'number' ? parsed.exportedAt : 0,
      progress: parsed.progress as ChapterProgress,
    };
    if (parsed.rogue && typeof parsed.rogue === 'object') {
      data.rogue = { profile: (parsed.rogue as WholeSaveRogue).profile ?? null, run: (parsed.rogue as WholeSaveRogue).run ?? null };
    }
    return { ok: true, data };
  } catch {
    return { ok: false, reason: '存档内容损坏（不是合法的存档码）' };
  }
}

/* ── 合并 ───────────────────────────────────────────────────────── */

/** 两份 `NodeRecord` 合并：挑战并集、材质取高、回合与损兵取更小 */
export function mergeNodeRecords(local: NodeRecord | undefined, incoming: NodeRecord | undefined): NodeRecord {
  if (!local) return incoming!;
  if (!incoming) return local;
  const rec: NodeRecord = { cleared: true, at: Math.max(local.at, incoming.at) };
  const turns = [local.turns, incoming.turns].filter((x): x is number => typeof x === 'number');
  if (turns.length > 0) rec.turns = Math.min(...turns);
  const losses = [local.myLosses, incoming.myLosses].filter((x): x is number => typeof x === 'number');
  if (losses.length > 0) rec.myLosses = Math.min(...losses);
  // 星：并集（同一 nodeId）
  const stars = [...new Set([...(local.stars ?? []), ...(incoming.stars ?? [])])].slice(0, 3);
  if (stars.length > 0) rec.stars = stars;
  /*
   * 材质：按"每颗星取更高"合并。
   * 先摊平出一张 star -> 最高材质 的表（老记录没有 awards 时：按 starGradesOf
   * 的同一口径兜底——有 stars 却没 awards 的星算金星），再按 stars 顺序写回去。
   */
  const perStar = new Map<string, StarGrade>();
  const raise = (id: string, g: StarGrade) => {
    const old = perStar.get(id);
    if (!old || STAR_GRADE_RANK[g] > STAR_GRADE_RANK[old]) perStar.set(id, g);
  };
  for (const side of [local, incoming]) {
    const awards = side.awards ?? [];
    const listed = new Set<string>();
    for (const a of awards) {
      for (const id of a.ids) {
        listed.add(id);
        raise(id, a.grade);
      }
    }
    for (const id of side.stars ?? []) {
      // 这颗星在这份记录里没有 awards：读出来的口径 = 金星（见 chapter-progress 的兜底）
      if (!listed.has(id)) raise(id, 'gold');
    }
  }
  const awards: StarAward[] = [];
  for (const id of stars) {
    const g = perStar.get(id);
    if (g) awards.push({ ids: [id], grade: g });
  }
  if (awards.length > 0) rec.awards = awards;
  return rec;
}

/** 合并两份章节进度（不修改入参） */
export function mergeChapterProgress(local: ChapterProgress, incoming: ChapterProgress): ChapterProgress {
  const out: ChapterProgress = { ...local };
  for (const [id, rec] of Object.entries(incoming)) {
    if (!rec || rec.cleared !== true) continue;
    out[id] = mergeNodeRecords(out[id], rec);
  }
  return out;
}

/** 合并远征搜掠（最粗粒度：金币/最远关取大、兵营和解锁取并集；本机有进行中的 run 优先） */
export function mergeRogueProgress(local: WholeSaveRogue | undefined, incoming: WholeSaveRogue | undefined): WholeSaveRogue | undefined {
  if (!incoming) return local;
  if (!local) return incoming;
  const lp = (local.profile ?? {}) as Record<string, unknown>;
  const ip = (incoming.profile ?? {}) as Record<string, unknown>;
  const merged: Record<string, unknown> = { ...lp };
  const numMax = (k: string) => {
    const a = typeof lp[k] === 'number' ? (lp[k] as number) : 0;
    const b = typeof ip[k] === 'number' ? (ip[k] as number) : 0;
    merged[k] = Math.max(a, b);
  };
  for (const k of ['gold', 'bestStage', 'runs', 'clears', 'keys']) numMax(k);
  for (const k of ['barracks', 'fallen', 'unlocked', 'discoveredItems', 'expansions', 'raidOrder', 'contractRefreshes']) {
    const a = Array.isArray(lp[k]) ? (lp[k] as unknown[]) : [];
    const b = Array.isArray(ip[k]) ? (ip[k] as unknown[]) : [];
    merged[k] = [...new Set([...a, ...b])];
  }
  const run = local.run !== null && local.run !== undefined ? local.run : incoming.run;
  return { profile: merged, run };
}

/**
 * 把一份导入的整档**合并**进本机存档（不覆盖）。
 *
 * 返回合并后的数据（调用方拿去写盘 / 刷新界面）。本机没有的键直接用导入的。
 * 写盘用 `writeWholeSaveMerged`。
 */
export function mergeWholeSave(
  local: WholeSaveData,
  incoming: WholeSaveData,
): WholeSaveData {
  return {
    v: 1,
    exportedAt: Math.max(local.exportedAt, incoming.exportedAt),
    progress: mergeChapterProgress(local.progress, incoming.progress),
    ...(mergeRogueProgress(local.rogue, incoming.rogue) ? { rogue: mergeRogueProgress(local.rogue, incoming.rogue) } : {}),
  };
}

/**
 * 合并并写回 localStorage：
 *   · 先备份当前档（`WHOLE_SAVE_BACKUP_KEY`）；
 *   · 章节进度写回 `PROGRESS_KEY`；远征搜掠写回 `ROGUE_PROGRESS_KEY`（如果有导入的 rogue）；
 *   · 返回合并之后的整份数据，内存里的进度由调用方再读一次（`readProgress`）。
 * 写不进去（隐私模式/超限）静默，返回 ok=false（不抛错）。
 */
export function mergeWholeSaveIntoStorage(
  storage: Storage,
  incoming: WholeSaveData,
  now = Date.now(),
): { ok: boolean; data: WholeSaveData } {
  const local = readWholeSave(storage, now);
  const merged = mergeWholeSave(local, incoming);
  try {
    storage.setItem(WHOLE_SAVE_BACKUP_KEY, JSON.stringify(local));
    writeProgress(storage, merged.progress, PROGRESS_KEY);
    if (merged.rogue) storage.setItem(ROGUE_PROGRESS_KEY, JSON.stringify(merged.rogue));
    return { ok: true, data: merged };
  } catch {
    return { ok: false, data: merged };
  }
}

/** 给"合并后要重新显示的界面"用：从合并后的 progress 里数一共多少星 */
export function totalStarsOf(progress: ChapterProgress): number {
  let n = 0;
  for (const rec of Object.values(progress)) n += Math.min(3, rec?.cleared ? (rec.stars?.length ?? 0) : 0);
  return n;
}

/** 供测试 / 调用方转换：某节点合并后每颗星的材质（内部用，暴露出来校验合并结果） */
export function mergedStarGrades(rec: NodeRecord): StarGrade[] {
  return starGradesOf({ x: rec } as ChapterProgress, 'x');
}

/** 某节点当前在进度表里的最高材质（无星返回 null）——合并结果展示用 */
export function recordTopGrade(rec: NodeRecord | undefined): StarGrade | null {
  if (!rec?.cleared) return null;
  const grades = mergedStarGrades(rec);
  if (grades.length === 0) return null;
  return grades.reduce<StarGrade>((best, g) => (STAR_GRADE_RANK[g] > STAR_GRADE_RANK[best] ? g : best), 'bronze');
}

/** 测试用别名：合并两份节点记录 */
export const mergeNodeRecordsForTest = mergeNodeRecords;

/** 给"合并摘要"用：一条记录从导入的挑战数反推它这次带来几颗星（打印用） */
export function describeIncoming(data: WholeSaveData): string {
  const nodes = Object.values(data.progress).filter((r) => r?.cleared === true).length;
  const stars = totalStarsOf(data.progress);
  return `${nodes} 关 · ${stars} 星${data.rogue ? ' · 含远征搜掠' : ''}`;
}
