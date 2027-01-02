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
 *   POST /api/rooms 与 /api/rooms/:code/:op → 见 rooms.mjs 和 README
 *   POST /api/db/:table/query   {filters,order,limit,single}
 *   POST /api/db/:table/insert  {rows:[]}
 *   POST /api/db/:table/update  {patch,filters}
 *   POST /api/rpc/:name         {args}
 *
 * 返回值一律 { data, error }，和云端 SDK 的形状对齐，前端那边才好照抄。
 */

import { randomUUID } from 'node:crypto';
import fs from 'node:fs';
import { PRESENCE_TTL_MS } from '../src/net/presence.ts';
import { archiveIdleRooms, purgeExpiredArchives, roomRequest } from './rooms.mjs';
import { borrowRoomRequest, sweepBorrowRooms } from './borrow-rooms.mjs';
import { sweepViewBases } from './room-delta.mjs';

import {
  allKeys,
  patchRow,
  readRow,
  selectRows,
  sweepPresence,
  sweepRooms,
  writeRow,
} from './store.mjs';

const MAX_BODY = 2 * 1024 * 1024;
const SERVER_CHANNEL = process.env.WARCHESS_CHANNEL === 'beta' ? 'beta' : 'prod';
const SERVER_VERSION = (() => {
  try {
    const raw = fs.readFileSync(new URL('../package.json', import.meta.url), 'utf8');
    return JSON.parse(raw).version || process.env.npm_package_version || 'dev';
  } catch {
    return process.env.npm_package_version || 'dev';
  }
})();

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

    if (row.id === undefined || row.id === null) {
      row.id = randomUUID();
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
    const out = patchRow(table, row.id, patch);
    if (out) saved.push(out);
  }
  // 受影响行数就是乐观锁的判据：turn 对不上时这里是 0
  return { data: saved };
}

/* ---------------- 3 个 rpc ---------------- */

const RPCS = {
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
      return json(res, 200, {
        ok: true,
        rooms: allKeys('warchess_rooms').length,
        version: SERVER_VERSION,
        channel: SERVER_CHANNEL,
      });
    }

    const borrowLobby = pathname === '/api/borrow-rooms' ? 'create' : null;
    const borrowRoom = pathname.match(/^\/api\/borrow-rooms\/([A-Z0-9]{4,12})\/(join|sync|lobby|action|undo|surrender|settle|camp|chat|restart)$/i);
    if (borrowLobby || borrowRoom) {
      if (req.method !== 'POST') return json(res, 405, { data: null, error: '只接受 POST' });
      const body = await readBody(req);
      const data = await borrowRoomRequest(borrowRoom?.[1]?.toUpperCase(), borrowLobby ?? borrowRoom[2], body);
      return json(res, 200, { data });
    }

    const lobby = pathname === '/api/rooms' ? 'create' : pathname === '/api/rooms/mine' ? 'mine' : null;
    const room = pathname.match(/^\/api\/rooms\/([A-Z0-9]{4,12})\/(info|snapshot|claim|action|auto|undo|chat|presence|archive|restore|disband|backup|recover)$/i);
    if (lobby || room) {
      if (req.method !== 'POST') return json(res, 405, { data: null, error: '只接受 POST' });
      const body = await readBody(req);
      const data = await roomRequest(room?.[1]?.toUpperCase(), lobby ?? room[2], body);
      return json(res, 200, { data });
    }

    const db = pathname.match(/^\/api\/db\/([a-z_]+)\/(query|insert|update)$/);
    if (db) {
      const table = db[1];
      if (['warchess_rooms', 'warchess_chat', 'warchess_presence'].includes(table)) return json(res, 410, { data: null, error: '请使用新版联机房间接口' });
      if (!['warchess_snapshots', 'warchess_maps', 'warchess_levels', 'warchess_reports'].includes(table)) {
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
      if (rpc[1] === 'warchess_room_get') return json(res, 410, { data: null, error: '请使用新版联机房间接口' });
      const fn = Object.hasOwn(RPCS, rpc[1]) ? RPCS[rpc[1]] : null;
      if (!fn) return json(res, 404, { data: null, error: `未知的 rpc：${rpc[1]}` });
      const body = await readBody(req);
      const args = body.args && typeof body.args === 'object' ? body.args : body;
      return json(res, 200, { data: fn(args) ?? null });
    }

    return json(res, 404, { data: null, error: 'not found' });
  } catch (err) {
    const status = err?.status || 500;
    if (status >= 500) console.error('[api]', err);
    return json(res, status, { data: null, error: status >= 500 ? '服务器错误' : err?.message || '请求失败' });
  }
}

/* ---------------- 清理 ---------------- */

export function startSweeper() {
  const roomTtl = Number(process.env.WARCHESS_ROOM_TTL_DAYS || 7) * 24 * 3600 * 1000;
  const tick = (startup = false) => {
    try {
      const people = sweepPresence(PRESENCE_TTL_MS);
      const indices = sweepRooms(roomTtl) + sweepViewBases(roomTtl) + sweepBorrowRooms(roomTtl);
      if (indices || people) console.log(`[sweep] 释放房间缓存 ${indices} 项、过期在线状态 ${people} 条`);
      // 重启先留时间给客户端重连，旧缓存 TTL 不参与归档判定。
      const archived = startup ? 0 : archiveIdleRooms();
      if (archived) console.log(`[sweep] 已归档闲置房间 ${archived} 间`);
      const expired = startup ? 0 : purgeExpiredArchives();
      if (expired) console.log(`[sweep] 已清理到期归档 ${expired} 间`);
    } catch (err) {
      console.error('[sweep]', err);
    }
  };
  tick(true);
  return setInterval(tick, 10 * 60 * 1000);
}

export { MAX_BODY };
