/**
 * WSA1 进度码包括章节记录和远征档案（含进行中的出勤），可选附带房间号。
 * 普通对局、教学断点、房间凭据和设置分开保存，不进入进度码。
 */
import {
  PROGRESS_KEY,
  checkedChapterProgress,
  starGradesOf,
  STAR_GRADE_RANK,
  type ChapterProgress,
  type NodeRecord,
  type StarAward,
  type StarGrade,
} from './chapter-progress.ts';
import { ROGUE_PROGRESS_KEY, checkedRogueProgress, rogueForTransfer, type RogueProgress } from './rogue.ts';
import { PROFILE_KEY } from '../core/roguelike/profile.ts';
import { RUN_KEY } from '../core/roguelike/run-state.ts';
import { writeImport } from './import-transaction.ts';
import { addNumberWrites, checkedRoomNumbers, type RoomNumbers } from './room-memory.ts';
import {
  COLLECTION_KEY,
  checkedCollectionRecord,
  discoveredUnitCount,
  mergeCollectionRecords,
  type CollectionRecord,
} from './collection.ts';

/** 整档导出码的前缀与版本（改格式要换这个前缀） */
export const WHOLE_SAVE_PREFIX = 'WSA1:';
/** 导入前的备份键（不改主键，出问题还能找回来） */
export const WHOLE_SAVE_BACKUP_KEY = 'warchess:whole-save:backup:v1';

export type WholeSaveRogue = RogueProgress;

export interface WholeSaveData {
  v: 1;
  exportedAt: number;
  /** 战役章节进度（nodeId → NodeRecord） */
  progress: ChapterProgress;
  /** 远征搜掠进度，没有就不带 */
  rogue?: WholeSaveRogue;
  /** 局外典藏与成就档案（可选，兼容旧版 WSA1 码） */
  collection?: CollectionRecord;
  /** 主动勾选后才写入。不得使用 RoomSeat 等带凭据的对象。 */
  roomNumbers?: RoomNumbers;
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

/** 只取进度键，绝不遍历整个站点。新远征档存在时旧键已经过期。 */
function progressSource(storage: Storage) {
  const values = new Map<string, string>();
  function capture(key: string) {
    const value = storage.getItem(key);
    if (value !== null) values.set(key, value);
  }
  capture(PROGRESS_KEY);
  capture(ROGUE_PROGRESS_KEY);
  capture(COLLECTION_KEY);
  if (!values.has(ROGUE_PROGRESS_KEY)) {
    capture(PROFILE_KEY);
    capture(RUN_KEY);
  }
  return values;
}

/** 导出可以单独救出校验通过的部分。导入和恢复仍要求本机原件完整可读。 */
export function inspectProgressExport(storage: Storage, now = Date.now()) {
  const source = progressSource(storage);
  const warnings: string[] = [];
  const data: WholeSaveData = { v: 1, exportedAt: now, progress: {} };
  const raw = source.get(PROGRESS_KEY);
  if (raw !== undefined) {
    try {
      const records = JSON.parse(raw);
      if (!records || typeof records !== 'object' || Array.isArray(records)) throw new Error();
      let skipped = 0;
      for (const [id, rec] of Object.entries(records)) {
        const valid = checkedChapterProgress({ [id]: rec });
        if (valid) Object.assign(data.progress, valid);
        else skipped++;
      }
      if (skipped) warnings.push(`有 ${skipped} 关记录未通过校验，未计入进度码。`);
    } catch {
      warnings.push('章节记录无法读取，未计入进度码。');
    }
  }
  try {
    const rogue = rogueForTransfer({ getItem: key => source.get(key) ?? null });
    if (rogue) data.rogue = rogue;
  } catch {
    warnings.push('远征档案未通过校验，未计入进度码。');
  }
  const rawCol = source.get(COLLECTION_KEY);
  if (rawCol !== undefined) {
    try {
      const col = checkedCollectionRecord(JSON.parse(rawCol));
      if (col) data.collection = col;
      else warnings.push('典藏成就档案未通过校验，未计入进度码。');
    } catch {
      warnings.push('典藏成就档案无法读取，未计入进度码。');
    }
  }
  const original = warnings.length ? JSON.stringify(Object.fromEntries(source)) : undefined;
  return { data, warnings, original };
}

export function readWholeSave(storage: Storage, now = Date.now()): WholeSaveData {
  const { data, warnings } = inspectProgressExport(storage, now);
  if (warnings.length) throw new Error('本机进度无法完整读取，已保留原档');
  return data;
}

/** 导出成存档码：`WSA1:<base64url>：<crc32>`（中间是英文冒号） */
export function exportWholeSaveCode(data: WholeSaveData): string {
  const { v, exportedAt, progress, rogue, collection } = data;
  const roomNumbers = checkedRoomNumbers(data.roomNumbers);
  const payload = {
    v,
    exportedAt,
    progress,
    rogue,
    ...(collection ? { collection } : {}),
    roomNumbers,
  };
  const bytes = new TextEncoder().encode(JSON.stringify(payload));
  return `${WHOLE_SAVE_PREFIX}${base64url(bytes)}:${crc32(bytes)}`;
}

/** 解析存档码；格式坏 / 校验和不对 / 字段缺 → 返回原因（不抛错）。 */
export function parseWholeSaveCode(
  text: string,
): { ok: true; data: WholeSaveData } | { ok: false; reason: string } {
  try {
    // 邮件、聊天和手工复制可能给长码加换行。数据本身依然需要通过完整校验。
    const trimmed = text.replace(/\s+/g, '');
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
    const data = checkedProgressBundle(parsed);
    if (!data) return { ok: false, reason: '章节或远征进度不完整，或来自不支持的版本' };
    return { ok: true, data };
  } catch {
    return { ok: false, reason: '存档内容损坏（不是合法的存档码）' };
  }
}

/* ── 合并 ───────────────────────────────────────────────────────── */

/** 两份 `NodeRecord` 合并：挑战并集、材质取高、回合与损兵取更小 */
function checkedProgressBundle(raw: Partial<WholeSaveData> | null): WholeSaveData | null {
  if (!raw || raw.v !== 1) return null;
  const progress = checkedChapterProgress(raw.progress);
  if (!progress) return null;
  const rogue = raw.rogue === undefined ? undefined : checkedRogueProgress(JSON.stringify(raw.rogue));
  if (rogue === null) return null;
  const collection = raw.collection === undefined ? undefined : checkedCollectionRecord(raw.collection);
  if (collection === null) return null;
  const roomNumbers = checkedRoomNumbers(raw.roomNumbers);
  if (raw.roomNumbers !== undefined && !roomNumbers) return null;
  return { v: 1, exportedAt: typeof raw.exportedAt === 'number' ? raw.exportedAt : 0, progress,
    ...(rogue ? { rogue } : {}), ...(collection ? { collection } : {}), ...(roomNumbers ? { roomNumbers } : {}) };
}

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
  const lp = local.profile, ip = incoming.profile;
  const union = (a: string[] = [], b: string[] = []) => [...new Set([...a, ...b])];
  // 兵员编号跨出勤、阵亡和兵营共用，不能按对象引用去重，重复导入也不能复制兵。
  const run = local.run ?? incoming.run;
  const used = new Set(run?.roster.map(u => u.uid) ?? []);
  const unique = (units: typeof lp.barracks) => units.filter(u => {
    if (u.uid && used.has(u.uid)) return false;
    used.add(u.uid);
    return true;
  });
  const localLiving = unique(lp.barracks), localFallen = unique(lp.fallen);
  const barracks = [...localLiving, ...unique(ip.barracks)];
  const fallen = [...localFallen, ...unique(ip.fallen)].slice(0, 10);
  const profile = { ...lp, barracks, fallen,
    unlockedUnits: union(lp.unlockedUnits, ip.unlockedUnits),
    discoveredItems: union(lp.discoveredItems, ip.discoveredItems),
    nextSerial: Math.max(lp.nextSerial, ip.nextSerial),
  };
  for (const key of ['gold', 'keys', 'runs', 'bestStage', 'clears', 'contractRefreshes', 'extracts'] as const) {
    if (lp[key] !== undefined || ip[key] !== undefined) profile[key] = Math.max(lp[key] ?? 0, ip[key] ?? 0);
  }
  // 已有基地的装备、委托和扩展设置按本机保留。出勤、编队顺序一并选取。
  if (!local.run && incoming.run) {
    profile.raidOrder = ip.raidOrder;
    profile.expansions = ip.expansions;
    profile.selectedZoneId = ip.selectedZoneId;
  }
  return { profile, run };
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
  const rogue = mergeRogueProgress(local.rogue, incoming.rogue);
  const collection = mergeCollectionRecords(local.collection, incoming.collection);
  return {
    v: 1,
    exportedAt: Math.max(local.exportedAt, incoming.exportedAt),
    progress: mergeChapterProgress(local.progress, incoming.progress),
    ...(rogue ? { rogue } : {}),
    ...(collection ? { collection } : {}),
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
  restore = false,
): { ok: boolean; data: WholeSaveData; reason?: string } {
  let local: WholeSaveData = { v: 1, exportedAt: now, progress: {} };
  try {
    local = readWholeSave(storage, now);
    const validated = checkedProgressBundle(incoming);
    if (!validated) return { ok: false, data: local, reason: '导入内容损坏或版本不支持' };
    const data = restore ? validated : mergeWholeSave(local, validated);
    const writes = new Map<string, string | null>();
    if (restore || validated.rogue || validated.collection || Object.keys(validated.progress).length) {
      writes.set(WHOLE_SAVE_BACKUP_KEY, JSON.stringify(local));
      writes.set(PROGRESS_KEY, JSON.stringify(data.progress));
    }
    if (restore || validated.rogue) {
      if (data.rogue && !checkedRogueProgress(JSON.stringify(data.rogue)))
        return { ok: false, data: local, reason: '两份远征档案存在冲突，已保留原档' };
      writes.set(ROGUE_PROGRESS_KEY, data.rogue ? JSON.stringify(data.rogue) : null);
    }
    if (restore || validated.collection) {
      writes.set(COLLECTION_KEY, data.collection ? JSON.stringify(data.collection) : null);
    }
    if (!restore && validated.roomNumbers) addNumberWrites(storage, validated.roomNumbers, writes);
    if (!writeImport(storage, writes)) return { ok: false, data: local, reason: '无法保存，请检查本机存储空间' };
    return { ok: true, data };
  } catch {
    return { ok: false, data: local, reason: '无法完整读取进度，原档已保留' };
  }
}

export function loadProgressBackup(storage: Storage): WholeSaveData | null {
  try { return checkedProgressBundle(JSON.parse(storage.getItem(WHOLE_SAVE_BACKUP_KEY) ?? 'null')); }
  catch { return null; }
}

/** 预览和写入共用合并函数。列出进度和进行中的出勤将如何变化。 */
export function describeProgressChange(before: WholeSaveData, after: WholeSaveData): string {
  const lines = [`章节和星级　${describeChapters(before.progress)} → ${describeChapters(after.progress)}`];
  const changed = Object.entries(after.progress).filter(([id, rec]) => {
    const prev = before.progress[id];
    return prev && (prev.turns !== rec.turns || prev.myLosses !== rec.myLosses ||
      JSON.stringify(mergedStarGrades(prev)) !== JSON.stringify(mergedStarGrades(rec)) ||
      JSON.stringify(prev.stars) !== JSON.stringify(rec.stars));
  });
  if (changed.length) lines.push(`已有 ${changed.length} 关的星级、回合或战损记录有变化`);
  if (after.rogue || before.rogue) {
    const show = (r?: WholeSaveRogue) => r
      ? `${r.profile.gold} 金 · 兵营 ${r.profile.barracks.length} 人 · ${r.run ? '出勤中' : '在基地'}` : '无档案';
    lines.push(`远征　${show(before.rogue)} → ${show(after.rogue)}`);
  }
  if (after.collection || before.collection) {
    const showCol = (c?: CollectionRecord) => c
      ? `${Object.keys(c.achievements).length} 成就 · 图鉴 ${discoveredUnitCount(c)} 种` : '无档案';
    lines.push(`典藏　${showCol(before.collection)} → ${showCol(after.collection)}`);
  }
  return lines.join('\n');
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
function describeChapters(progress: ChapterProgress): string {
  const nodes = Object.values(progress).filter((r) => r?.cleared === true).length;
  return `${nodes} 关 · ${totalStarsOf(progress)} 星`;
}

export function describeIncoming(data: WholeSaveData): string {
  return describeChapters(data.progress)
    + (data.rogue ? ' · 含远征搜掠' : '')
    + (data.collection ? ' · 含典藏成就' : '');
}
