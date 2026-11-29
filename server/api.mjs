/**
 * HTTP 层：一个极小的「查询 API」，语义只覆盖前端实际用到的那些。
 *
 * 前端（src/net/*.ts）现在说的是 PostgREST 方言：
 *   .from(t).select(cols).eq(k,v).limit(n).maybeSingle() / .insert(row) / .update(patch).eq(...)
 * 这里不假装自己是 PostgREST，而是换成一套干净的 JSON 协议，
 * 由前端那层 shim（src/net/local-cloud.ts）翻译过来。
 * 这样后端不用解析 URL 里的 `?col=eq.value` 这种语法，出错面小一半。
 *
 * 协议：
 *   GET  /api/health                       → { ok, rooms, version }
 *   GET  /api/rooms/:code/head             → { turn, updated_at }（轮询用，不传 state）
 *   POST /api/db/:table/query   {filters,order,limit,single}
 *   POST /api/db/:table/insert  {rows:[]}
 *   POST /api/db/:table/update  {patch,filters}
 *   POST /api/rpc/:name         {args}
 *
 * 返回值一律 { data, error }，和云端 SDK 的形状对齐，前端那边才好照抄。
 */

import fs from 'node:fs';
import path from 'node:path';

import {
  allKeys,
  appendChat,
  deleteRow,
  nextChatId,
  patchRow,
  readChat,
  readRow,
  selectRows,
  sweepPresence,
  sweepRooms,
  writeRow,
} from './store.mjs';

const MAX_BODY = 2 * 1024 * 1024;

/** 房间码：去掉 0/O/1/I 这种一眼分不清的字符 */
const CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

function makeCode() {
  let out = '';
  for (let i = 0; i < 6; i += 1) out += CODE_ALPHABET[Math.floor(Math.random() * CODE_ALPHABET.length)];
  return out;
}

function uniqueCode() {
  for (let attempt = 0; attempt < 20; attempt += 1) {
    const code = makeCode();
    if (!readRow('warchess_rooms', code)) return code;
  }
  // 20 次全撞上（房间上万时才有这个可能）：退化成带时间戳的码
  return `${makeCode()}${Date.now().toString(36).slice(-3).toUpperCase()}`;
}

/**
 * 房间标识的列名不统一，历史原因：房间表用 `code`，聊天和在线用 `room`。
 * 前端就是这么写的（`eq('room', code)`），所以这里两个都认。
 */
function roomKeyOf(row) {
  return String(row?.room ?? row?.code ?? '').toUpperCase();
}

function json(res, status, body) {
  const text = JSON.stringify(body);
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Content-Length': Buffer.byteLength(text),
    'Cache-Control': 'no-store',
  });
  res.end(text);
}

function readBody(req) {
  return new Promise((resolve, reject) => {
    let size = 0;
    const chunks = [];
    req.on('data', (chunk) => {
      size += chunk.length;
      if (size > MAX_BODY) {
        reject(Object.assign(new Error('请求体太大'), { status: 413 }));
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });
    req.on('end', () => {
      if (!chunks.length) return resolve({});
      try {
        resolve(JSON.parse(Buffer.concat(chunks).toString('utf8')));
      } catch {
        reject(Object.assign(new Error('请求体不是合法 JSON'), { status: 400 }));
      }
    });
    req.on('error', reject);
  });
}

/* ---------------- 表操作 ---------------- */

function queryTable(table, body) {
  const filters = Array.isArray(body.filters) ? body.filters : [];
  if (table === 'warchess_chat') {
    const keyFilter = filters.find((f) => f[0] === 'code' || f[0] === 'room');
    if (!keyFilter) return { data: [], error: '聊天查询必须带 code 或 room' };
    let rows = readChat(String(keyFilter[2]).toUpperCase());
    for (const [col, op, value] of filters) {
      if (col === 'code' || col === 'room') continue;
      if (op === 'gt') rows = rows.filter((r) => Number(r[col]) > Number(value));
      else if (op === 'eq') rows = rows.filter((r) => String(r[col]) === String(value));
    }
    if (body.order?.col) {
      const dir = body.order.ascending === false ? -1 : 1;
      rows.sort((a, b) => (a[body.order.col] > b[body.order.col] ? dir : -dir));
    }
    if (body.limit > 0) rows = rows.slice(-body.limit);
    return { data: body.single ? (rows[rows.length - 1] ?? null) : rows };
  }

  const rows = selectRows(table, { filters, order: body.order, limit: body.single ? 1 : body.limit });
  if (body.single) return { data: rows[0] ?? null };
  return { data: rows };
}

function insertRows(table, body) {
  const rows = Array.isArray(body.rows) ? body.rows : [body.rows];
  const saved = [];
  for (const raw of rows) {
    if (!raw) continue;
    const row = { ...raw };
    row.updated_at = row.updated_at || new Date().toISOString();

    if (table === 'warchess_rooms') {
      const code = String(row.code || uniqueCode()).toUpperCase();
      // 撞码必须报错，不能静默覆盖别人的房间：前端靠 23505 换一个码重试
      if (row.code && readRow('warchess_rooms', code)) {
        return { data: null, error: { code: '23505', message: `房间码 ${code} 已被占用` } };
      }
      row.code = code;
      row.turn = row.turn ?? 1;
    }
    if (table === 'warchess_chat') {
      const key = roomKeyOf(row);
      if (!key) continue;
      row.code = row.code || key;
      row.id = nextChatId(key);
      row.created_at = row.created_at || row.updated_at;
      appendChat(key, row);
      saved.push(row);
      continue;
    }
    if (row.id === undefined || row.id === null) {
      const key = roomKeyOf(row);
      row.id =
        table === 'warchess_presence' && row.client_id && key
          ? `${key}-${row.client_id}`
          : `${table}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`;
    }
    writeRow(table, row);
    saved.push(row);
  }
  return { data: saved };
}

function updateRows(table, body) {
  const patch = body.patch && typeof body.patch === 'object' ? body.patch : {};
  const filters = Array.isArray(body.filters) ? body.filters : [];
  const rows = selectRows(table, { filters });
  const saved = [];
  for (const row of rows) {
    const key = table === 'warchess_rooms' ? row.code : row.id;
    const next = { ...patch };
    if (table === 'warchess_rooms') next.updated_at = new Date().toISOString();
    const out = patchRow(table, key, next);
    if (out) saved.push(out);
  }
  // 受影响行数就是乐观锁的判据：turn 对不上时这里是 0
  return { data: saved };
}

/* ---------------- 3 个 rpc ---------------- */

const RPCS = {
  warchess_room_get: (args) => {
    const row = readRow('warchess_rooms', String(args.code || '').toUpperCase());
    return row;
  },
  warchess_snapshot_get: (args) => readRow('warchess_snapshots', String(args.sid ?? '')),
  warchess_snapshot_list: (args) => {
    const lim = Number(args.lim) > 0 ? Number(args.lim) : 20;
    const rows = selectRows('warchess_snapshots', { limit: lim * 4 });
    const out = rows
      .map((r) => ({ id: r.id, note: r.note ?? '', build: r.build ?? '', created_at: r.created_at ?? r.updated_at, headline: r.payload?.headline ?? '' }))
      .slice(0, lim);
    return out;
  },
};

/* ---------------- 路由 ---------------- */

export async function handle(req, res) {
  const url = new URL(req.url, 'http://localhost');
  const pathname = url.pathname.replace(/\/+$/, '') || '/';

  // 开发期前后端不同端口，放行跨域；生产同域，这段不会有 Origin
  const origin = req.headers.origin;
  if (origin) {
    res.setHeader('Access-Control-Allow-Origin', process.env.WARCHESS_ORIGIN || origin);
    res.setHeader('Access-Control-Allow-Headers', 'content-type');
    res.setHeader('Access-Control-Allow-Methods', 'GET,POST,OPTIONS');
    res.setHeader('Vary', 'Origin');
  }
  if (req.method === 'OPTIONS') {
    res.writeHead(204);
    return res.end();
  }

  try {
    if (pathname === '/api/health') {
      return json(res, 200, { ok: true, rooms: allKeys('warchess_rooms').length, version: process.env.npm_package_version || 'dev' });
    }

    const head = pathname.match(/^\/api\/rooms\/([A-Za-z0-9]+)\/head$/);
    if (head && req.method === 'GET') {
      const row = readRow('warchess_rooms', head[1].toUpperCase());
      if (!row) return json(res, 404, { data: null, error: '房间不存在' });
      return json(res, 200, { data: { turn: row.turn, updated_at: row.updated_at } });
    }

    const db = pathname.match(/^\/api\/db\/([a-z_]+)\/(query|insert|update)$/);
    if (db) {
      const table = db[1];
      if (!['warchess_rooms', 'warchess_chat', 'warchess_presence', 'warchess_snapshots', 'warchess_maps', 'warchess_levels', 'warchess_reports'].includes(table)) {
        return json(res, 400, { data: null, error: `未知的表：${table}` });
      }
      const body = await readBody(req);
      const op = db[2];
      const out = op === 'query' ? queryTable(table, body) : op === 'insert' ? insertRows(table, body) : updateRows(table, body);
      // 业务级错误（撞码、缺房间键）也回非 2xx：客户端只要看到错误就该走重试/提示分支
      return json(res, out.error ? 409 : 200, out);
    }

    const rpc = pathname.match(/^\/api\/rpc\/([a-z_]+)$/);
    if (rpc) {
      const fn = RPCS[rpc[1]];
      if (!fn) return json(res, 404, { data: null, error: `未知的 rpc：${rpc[1]}` });
      const body = await readBody(req);
      const args = body.args && typeof body.args === 'object' ? body.args : body;
      return json(res, 200, { data: fn(args) ?? null });
    }

    return json(res, 404, { data: null, error: 'not found' });
  } catch (err) {
    const status = err?.status || 500;
    if (status >= 500) console.error('[api]', err);
    return json(res, status, { data: null, error: err?.message || '服务器错误' });
  }
}

/* ---------------- 清理 ---------------- */

export function startSweeper() {
  const roomTtl = Number(process.env.WARCHESS_ROOM_TTL_DAYS || 7) * 24 * 3600 * 1000;
  const presenceTtl = 45_000;
  const tick = () => {
    try {
      const rooms = sweepRooms(roomTtl);
      const people = sweepPresence(presenceTtl);
      if (rooms || people) console.log(`[sweep] 清掉房间 ${rooms} 个、在线状态 ${people} 条`);
    } catch (err) {
      console.error('[sweep]', err);
    }
  };
  tick();
  return setInterval(tick, 10 * 60 * 1000);
}

export { MAX_BODY };
