/**
 * 极简文件存储。
 *
 * 为什么不是 Postgres / SQLite：
 *   · 这台机器 4G 内存、3M 带宽，跑一个数据库进程纯粹是给自己找运维；
 *   · 数据量根本不到那个量级：一局 state 几十 KB，房间几百个顶天了；
 *   · 零依赖意味着服务器上不用 `npm install`、不用编译原生模块——
 *     3M 的小机器上，`better-sqlite3` 这种要 gcc 的东西最容易装崩。
 *
 * 布局（一个表一个目录）：
 *   data/rooms/<code>.json       第一行房间头，其余是局面
 *   data/room-archive/<code>.json 归档时原子移入，聊天仍以原号保存在 chat
 *   data/presence/<code>-<cid>.json  一行一个客户端，过了 TTL 就当没这个人
 *   data/chat/<code>.jsonl       追加日志，按 id 游标分页
 *   data/snapshots|maps|levels|reports/<id>.json
 *
 * 行记录用「写临时文件 → rename」，rename 在同一文件系统上是原子的，
 * 断电最坏丢掉这一次写，不会留下半个 JSON。
 */

import fs from 'node:fs';
import path from 'node:path';
import { roomCapacity } from './room-capacity.mjs';
import { archiveWindow, startProtection } from './room-retention.mjs';
import { roomRetirement } from './room-retirement.mjs';

const DATA = process.env.WARCHESS_DATA || path.join(process.cwd(), 'data');

/** 表名 → 目录名。表名沿用云端那套，前端不用改 */
const TABLES = {
  warchess_rooms: 'rooms',
  warchess_borrow_rooms: 'borrow-rooms',
  warchess_archive: 'room-archive',
  warchess_chat: 'chat',
  warchess_presence: 'presence',
  warchess_snapshots: 'snapshots',
  warchess_maps: 'maps',
  warchess_levels: 'levels',
  warchess_reports: 'reports',
};

for (const dir of Object.values(TABLES)) fs.mkdirSync(path.join(DATA, dir), { recursive: true });

function dirOf(table) {
  const sub = TABLES[table];
  if (!sub) throw new Error(`未知的表：${table}`);
  return path.join(DATA, sub);
}

/** 一行的主键：房间用 code，其余用 id */
function keyOf(row) {
  if (row && row.code) return String(row.code);
  if (row && row.id !== undefined && row.id !== null) return String(row.id);
  return null;
}

function safeName(key) {
  // 主键会拼进文件名，挡掉 ../ 之类的东西
  return String(key).replace(/[^A-Za-z0-9_-]/g, '_').slice(0, 64);
}

function atomicWrite(file, text, keepTime) {
  const tmp = `${file}.${process.pid}.tmp`;
  try {
    fs.writeFileSync(tmp, text);
    if (keepTime) fs.utimesSync(tmp, keepTime.atime, keepTime.mtime);
    fs.renameSync(tmp, file);
  } catch (err) {
    try { fs.unlinkSync(tmp); } catch { /* 未生成临时文件 */ }
    throw err;
  }
}

export function allKeys(table) {
  return fs.readdirSync(dirOf(table)).filter((f) => f.endsWith('.json')).map((f) => f.slice(0, -5));
}

function rowFile(table, key) {
  return path.join(dirOf(table), safeName(key) + '.json');
}

const HEAD_PREFIX = '{"_head":';
const HEAD_READ_BYTES = 2048;
const legacyHeads = new Map();

function parseRow(file, table) {
  try {
    const row = JSON.parse(fs.readFileSync(file, 'utf8'));
    if ((table === 'warchess_rooms' || table === 'warchess_archive') && row) delete row._head;
    return row;
  } catch (err) {
    if (err.code === 'ENOENT') return null;
    // 文件坏了就当没有，别让一条脏数据拖垮整个查询
    return null;
  }
}

export function readRow(table, key) {
  return parseRow(rowFile(table, key), table);
}

/** 文件头和局面一起 rename。需要局面时从同一个描述符读取，避免读到另一版本。 */
export function withRowHead(table, key, visit) {
  const file = rowFile(table, key);
  let fd;
  try {
    fd = fs.openSync(file, 'r');
  } catch {
    legacyHeads.delete(file);
    return visit(null, () => null, () => {});
  }
  try {
    const buffer = Buffer.allocUnsafe(HEAD_READ_BYTES);
    const bytes = fs.readSync(fd, buffer, 0, buffer.length, 0);
    const count = buffer.subarray(0, bytes).indexOf(10);
    let head = null;
    if (count >= 0) {
      const line = buffer.toString('utf8', 0, count);
      if (line.startsWith(HEAD_PREFIX) && line.endsWith(',')) {
        try {
          head = JSON.parse(line.slice(HEAD_PREFIX.length, -1));
        } catch {
          // 旧文件或头部损坏时仍走整行解析。
        }
      }
    }
    let row;
    const read = () => row ??= parseRow(fd, table);
    if (head) return visit(head, read, () => {});

    // 兼容旧房间。缓存与文件身份绑定，旧局面的下一次写入仍是原子替换。
    const { ino, size, mtimeNs } = fs.fstatSync(fd, { bigint: true });
    const cached = legacyHeads.get(file);
    if (cached?.ino === ino && cached.size === size && cached.mtimeNs === mtimeNs) {
      cached.lastUsed = Date.now();
      return visit(cached.head, read, () => {});
    }
    return visit(null, read, (head) => {
      legacyHeads.delete(file);
      legacyHeads.set(file, { ino, size, mtimeNs, head, lastUsed: Date.now() });
      if (legacyHeads.size > 64) legacyHeads.delete(legacyHeads.keys().next().value);
    });
  } finally {
    fs.closeSync(fd);
  }
}

export function writeRow(table, row, head) {
  const key = keyOf(row);
  if (!key) throw new Error('这一行没有主键（code 或 id）');
  const body = JSON.stringify(row);
  const text = head ? HEAD_PREFIX + JSON.stringify(head) + ',\n' + body.slice(1) : body;
  const file = rowFile(table, key);
  if (table === 'warchess_rooms' || table === 'warchess_archive') {
    const old = fs.lstatSync(file, { throwIfNoEntry: false });
    if (old && !old.isFile()) throw new Error('房间文件异常');
    const keepTime = table === 'warchess_archive' ? old : undefined;
    capacity.write(Buffer.byteLength(text) - (old?.size ?? 0), !old, () => atomicWrite(file, text, keepTime));
  } else atomicWrite(file, text);
  legacyHeads.delete(file);
  return row;
}

export function patchRow(table, key, patch) {
  const cur = readRow(table, key);
  if (!cur) return null;
  const next = { ...cur, ...patch };
  writeRow(table, next);
  return next;
}

export function deleteRow(table, key) {
  try {
    fs.unlinkSync(path.join(dirOf(table), `${safeName(key)}.json`));
    return true;
  } catch {
    return false;
  }
}

/* ---------------- 聊天：一个房间一个 append log ---------------- */

function chatFile(code) {
  return path.join(dirOf('warchess_chat'), `${safeName(code)}.jsonl`);
}

const liveRoomFile = code => rowFile('warchess_rooms', code);
const archiveFile = code => rowFile('warchess_archive', code);
export const protectedSince = startProtection(DATA);
export function archiveDeadline(code, now = Date.now()) {
  const file = fs.lstatSync(archiveFile(code), { throwIfNoEntry: false });
  return file?.isFile() ? archiveWindow(protectedSince, file.mtimeMs, now) : null;
}
const retirement = roomRetirement(dirOf('warchess_archive'), liveRoomFile, archiveFile, chatFile);
const capacity = roomCapacity(DATA, ['warchess_rooms', 'warchess_archive', 'warchess_chat'].map(dirOf));
export const hasRoomSpace = capacity.canCreate;
export const requireRoomGrowth = capacity.requireGrowth;
export const wasDisbanded = retirement.retired;

export function disbandArchive(code) {
  try {
    retirement.disband(code);
    legacyHeads.delete(archiveFile(code));
    chatIndexes.delete(code);
  } finally {
    capacity.reset();
  }
}

export function hasArchivedRoom(code) {
  return fs.existsSync(archiveFile(code));
}

export function roomActive(code) {
  return fs.existsSync(liveRoomFile(code));
}

// 旧号即使只剩聊天、损坏的原件或归档，也不能分给一局新棋。
export function roomCodeInUse(code) {
  return roomActive(code) || hasArchivedRoom(code) || fs.existsSync(chatFile(code)) || retirement.reserved(code);
}

// 两个目录在同一数据根下。只移动准入所需的房间原件，聊天无需跟着搬第二次。
// 所有变更均在唯一的服务进程内同步完成。跨文件系统或文件异常时保留原件。
export function moveRoomFile(code, archive) {
  const from = archive ? liveRoomFile(code) : archiveFile(code);
  const to = archive ? archiveFile(code) : liveRoomFile(code);
  if (!fs.lstatSync(from).isFile() || fs.lstatSync(to, { throwIfNoEntry: false })) {
    throw new Error('房间文件冲突');
  }
  // 先标记再改名，中途失败至多延后下一次归档。恢复后亦从现在重新计算闲置。
  const stamp = new Date(Date.now());
  fs.utimesSync(from, stamp, stamp);
  fs.renameSync(from, to);
  legacyHeads.delete(from);
  legacyHeads.delete(to);
  chatIndexes.delete(code);
}

/** 有效席位读盘也算活动。只更新文件时间，不重写棋局，不影响行动时间和版本。 */
export function touchRoomFile(code, now) {
  const path = liveRoomFile(code);
  const stat = fs.lstatSync(path);
  if (stat.isFile() && stat.mtimeMs < now) fs.utimesSync(path, stat.atime, new Date(now));
}

/** 只有房间和聊天均已闲置的正常文件才可进入归档检查。 */
export function roomFilesIdle(code, cutoff, archived = false) {
  const room = fs.lstatSync(archived ? archiveFile(code) : liveRoomFile(code));
  if (!room.isFile() || !(room.mtimeMs > 0 && room.mtimeMs <= cutoff)) return false;
  const chat = fs.lstatSync(chatFile(code), { throwIfNoEntry: false });
  if (!chat) return true;
  if (!chat.isFile() || !(chat.mtimeMs > 0 && chat.mtimeMs <= cutoff)) return false;
  if (!chat.size) return true;
  return withChatIndex(code, (fd, index, size) => {
    if (!index?.count || index.offset !== size) return false;
    if (archived) {
      // 删除前逐行核实，遇到残缺、串房、时间异常的聊天保留整个归档。
      let prior = 0;
      for (const { row } of chatLines(fd, 0, size)) {
        if (row?.room !== code || !Number.isSafeInteger(row.id) || row.id <= prior ||
            typeof row.body !== 'string' || typeof row.created_at !== 'string' ||
            !(Date.parse(row.created_at) <= cutoff)) return false;
        prior = row.id;
      }
      return prior === index.lastId;
    }
    let last;
    for (const { row } of chatLines(fd, index.pages.at(-1).start, size)) last = row;
    return last?.room === code && typeof last.created_at === 'string' && Date.parse(last.created_at) <= cutoff;
  });
}

const CHAT_CHUNK = 8192;
const CHAT_INDEX_STRIDE = 64;
const chatIndexes = new Map();

function* chatLines(fd, start, end) {
  const chunk = Buffer.allocUnsafe(CHAT_CHUNK);
  let tail = Buffer.alloc(0);
  for (let pos = start; pos < end;) {
    const size = fs.readSync(fd, chunk, 0, Math.min(chunk.length, end - pos), pos);
    if (size === 0) break;
    const data = Buffer.concat([tail, chunk.subarray(0, size)]);
    const offset = pos - tail.length;
    let lineStart = 0;
    for (let i = data.indexOf(10); i >= 0; i = data.indexOf(10, lineStart)) {
      let row = null;
      try {
        row = JSON.parse(data.toString('utf8', lineStart, i));
      } catch {
        // 跳过损坏的一行。
      }
      yield { row, start: offset + lineStart, end: offset + i + 1 };
      lineStart = i + 1;
    }
    tail = data.subarray(lineStart);
    pos += size;
  }
}

function withChatIndex(code, visit) {
  let fd;
  try {
    fd = fs.openSync(chatFile(code), 'r');
  } catch {
    chatIndexes.delete(code);
    return visit(null, null, 0);
  }
  try {
    const { ino, size, mtimeMs } = fs.fstatSync(fd);
    let index = chatIndexes.get(code);
    chatIndexes.delete(code);
    if (!index || index.ino !== ino || size < index.size || (size === index.size && mtimeMs !== index.mtimeMs)) {
      index = { ino, size: 0, mtimeMs: 0, offset: 0, count: 0, lastId: 0, pages: [] };
    }
    if (size !== index.size) {
      for (const line of chatLines(fd, index.offset, size)) {
        index.offset = line.end;
        const id = line.row?.id;
        if (!Number.isSafeInteger(id)) continue;
        if (index.count % CHAT_INDEX_STRIDE === 0) index.pages.push({ id, start: line.start });
        index.lastId = id;
        index.count += 1;
      }
    }
    index.size = size;
    index.mtimeMs = mtimeMs;
    index.lastUsed = Date.now();
    chatIndexes.set(code, index);
    if (chatIndexes.size > 64) chatIndexes.delete(chatIndexes.keys().next().value);
    return visit(fd, index, size);
  } finally {
    fs.closeSync(fd);
  }
}

export function readChatAfter(code, afterId, limit) {
  return withChatIndex(code, (fd, index) => {
    if (!index || afterId >= index.lastId) return [];
    const { pages, offset } = index;
    let left = 0;
    let right = pages.length;
    while (left < right) {
      const mid = (left + right) >>> 1;
      if (pages[mid].id <= afterId) left = mid + 1;
      else right = mid;
    }
    const messages = [];
    for (const { row } of chatLines(fd, pages[left - 1]?.start ?? 0, offset)) {
      if (row?.id > afterId) messages.push(row);
      if (messages.length >= limit) break;
    }
    return messages;
  });
}

export function appendChat(code, msg) {
  return withChatIndex(code, (_fd, index, size) => {
    const row = { ...msg, id: (index?.lastId ?? 0) + 1 };
    const prefix = index && index.offset < size ? '\n' : '';
    const line = prefix + JSON.stringify(row) + '\n';
    capacity.write(Buffer.byteLength(line), false, () => fs.appendFileSync(chatFile(code), line));
    return row;
  });
}

/* ---------------- 通用查询 ---------------- */

const OPS = {
  // null 要当"空"来比：老房间根本没有 seat_c 这个键（undefined），
  // 而 claimSeat 靠 `is(seat_c, null)` 抢座，少这一条就永远抢不上
  eq: (v, target) => (v == null && target == null) || String(v) === String(target),
  neq: (v, target) => !((v == null && target == null) || String(v) === String(target)),
  gt: (v, target) => Number(v) > Number(target),
  lt: (v, target) => Number(v) < Number(target),
};

export function selectRows(table, { filters = [], order, limit } = {}) {
  let rows = allKeys(table)
    .map((key) => readRow(table, key))
    .filter(Boolean);

  for (const [col, op, value] of filters) {
    const test = OPS[op];
    if (!test) continue;
    rows = rows.filter((row) => test(row[col], value));
  }

  if (order && order.col) {
    const dir = order.ascending === false ? -1 : 1;
    rows.sort((a, b) => (a[order.col] > b[order.col] ? dir : a[order.col] < b[order.col] ? -dir : 0));
  }
  if (limit && limit > 0) rows = rows.slice(0, limit);
  return rows;
}

/** 过期的在线状态直接清掉，别让它无限长 */
export function sweepPresence(ttlMs) {
  if (!Number.isFinite(ttlMs) || ttlMs <= 0) return 0;
  const now = Date.now();
  let removed = 0;
  for (const key of allKeys('warchess_presence')) {
    const row = readRow('warchess_presence', key);
    const stamp = row?.seen_at ?? row?.updated_at;
    const seen = row?.seen_at_ms ?? (typeof stamp === 'string' ? Date.parse(stamp) : NaN);
    if (Number.isFinite(seen) && now - seen > ttlMs && deleteRow('warchess_presence', key)) removed++;
  }
  return removed;
}

// 棋局的 updated_at 不包含观战、读盘和聊天，不能据此判定一局可删。
// 只淘汰闲置的内存索引，后续访问可从原文件重建。不扫描、改写或删除棋局及聊天。
export function sweepRooms(ttlMs) {
  if (!Number.isFinite(ttlMs) || ttlMs <= 0) return 0;
  const cutoff = Date.now() - ttlMs;
  let removed = 0;
  for (const cache of [legacyHeads, chatIndexes]) {
    for (const [key, entry] of cache) {
      if (entry.lastUsed < cutoff && cache.delete(key)) removed++;
    }
  }
  return removed;
}

export { DATA };
