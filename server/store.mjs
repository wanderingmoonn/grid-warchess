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
 *   data/rooms/<code>.json       整局快照，整块覆盖
 *   data/presence/<code>-<cid>.json  一行一个客户端，过了 TTL 就当没这个人
 *   data/chat/<code>.jsonl       追加日志，读的时候按 id 过滤
 *   data/snapshots|maps|levels|reports/<id>.json
 *
 * 所有写操作都是「写临时文件 → rename」，rename 在同一文件系统上是原子的，
 * 断电最坏丢掉这一次写，不会留下半个 JSON。
 */

import fs from 'node:fs';
import path from 'node:path';

const DATA = process.env.WARCHESS_DATA || path.join(process.cwd(), 'data');

/** 表名 → 目录名。表名沿用云端那套，前端不用改 */
const TABLES = {
  warchess_rooms: 'rooms',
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

function atomicWrite(file, text) {
  const tmp = `${file}.${process.pid}.tmp`;
  fs.writeFileSync(tmp, text);
  fs.renameSync(tmp, file);
}

export function allKeys(table) {
  return fs.readdirSync(dirOf(table)).filter((f) => f.endsWith('.json')).map((f) => f.slice(0, -5));
}

export function readRow(table, key) {
  const file = path.join(dirOf(table), `${safeName(key)}.json`);
  try {
    return JSON.parse(fs.readFileSync(file, 'utf8'));
  } catch (err) {
    if (err.code === 'ENOENT') return null;
    // 文件坏了就当没有，别让一条脏数据拖垮整个查询
    return null;
  }
}

export function writeRow(table, row) {
  const key = keyOf(row);
  if (!key) throw new Error('这一行没有主键（code 或 id）');
  atomicWrite(path.join(dirOf(table), `${safeName(key)}.json`), JSON.stringify(row));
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

export function readChat(code) {
  try {
    return fs
      .readFileSync(chatFile(code), 'utf8')
      .split('\n')
      .filter(Boolean)
      .map((line) => {
        try {
          return JSON.parse(line);
        } catch {
          return null;
        }
      })
      .filter(Boolean);
  } catch {
    return [];
  }
}

export function appendChat(code, msg) {
  fs.appendFileSync(chatFile(code), `${JSON.stringify(msg)}\n`);
  return msg;
}

/** 每个房间自己的递增 id，前端用 since 增量取 */
export function nextChatId(code) {
  const rows = readChat(code);
  return rows.length ? Number(rows[rows.length - 1].id) + 1 : 1;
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
  const now = Date.now();
  let removed = 0;
  for (const key of allKeys('warchess_presence')) {
    const row = readRow('warchess_presence', key);
    const seen = row ? Date.parse(row.seen_at || row.updated_at || 0) : 0;
    if (!row || !seen || now - seen > ttlMs) {
      deleteRow('warchess_presence', key);
      removed += 1;
    }
  }
  return removed;
}

/** 房间多久没人动就删掉；也是磁盘的唯一清理者 */
export function sweepRooms(ttlMs) {
  const now = Date.now();
  let removed = 0;
  for (const key of allKeys('warchess_rooms')) {
    const row = readRow('warchess_rooms', key);
    const seen = row ? Date.parse(row.updated_at || 0) : 0;
    if (!row || !seen || now - seen > ttlMs) {
      deleteRow('warchess_rooms', key);
      try {
        fs.unlinkSync(chatFile(key));
      } catch {
        /* 没有聊天文件很正常 */
      }
      removed += 1;
    }
  }
  return removed;
}

export { DATA };
