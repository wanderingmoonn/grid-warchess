import { combatTargetOf, isCityUnit } from '../src/core/query.ts';
import { bridgeCombatTarget, migrateBridges } from '../src/core/bridges.ts';
import { createHash, randomInt, timingSafeEqual } from 'node:crypto';
import { attachViewBase, dropViewBase } from './room-delta.mjs';
import { Worker } from 'node:worker_threads';
import { isAiSide } from '../src/core/ai-meta.ts';
import { boardIdOf, boardOf } from '../src/core/board.ts';
import { playerView } from '../src/core/fog.ts';
import { draftInProgress, aiDraftBan, aiDraftPick, draftView } from '../src/core/draft.ts';
import { applyAction, cityTiles, footprintOf, visibleTilesOn } from '../src/core/rules.ts';
import { createMatch, DEFAULT_CONFIG } from '../src/core/setup.ts';
import { decodeGameState, encodeGameState } from '../src/core/state-file.ts';
import { PLAYER_ORDER, seatsOf } from '../src/core/types.ts';
import { trimChatBody } from '../src/net/chat.ts';
import { PRESENCE_TTL_MS } from '../src/net/presence.ts';
import {
  allKeys, appendChat, hasArchivedRoom, moveRoomFile, readChatAfter, readRow,
  roomActive, roomCodeInUse, roomFilesIdle, touchRoomFile, withRowHead, writeRow,
} from './store.mjs';
import { roomView } from './room-view.mjs';

const TABLE = 'warchess_rooms';
const ARCHIVE = 'warchess_archive';
const ROOM_CODE = /^[A-Z0-9]{4,12}$/;
// 座位表跟规则层同源：加席位不用记得改第二处
const SEATS = PLAYER_ORDER;
const ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const TOKEN = /^[\da-f]{8}-[\da-f]{4}-[\da-f]{4}-[\da-f]{4}-[\da-f]{12}$/i;
const DRAFT_ACTIONS = new Set(['DRAFT_START', 'DRAFT_SKIP', 'DRAFT_BAN', 'DRAFT_PICK', 'DRAFT_TIMEOUT']);
const ACTION_FIELDS = {
  MOVE: ['unitId','x','y'], REBUILD: ['unitId','cityId'], ATTACK: ['unitId','targetId','x','y','weapon'], SIEGE: ['unitId','cityId','x','y','weapon'],
  RECRUIT: ['unitId','cityId','unitType','x','y'], BUILD: ['unitId','unitType','x','y'],
  MOUNT: ['unitId','moduleId'], UNMOUNT: ['unitId','moduleId'], USE_DEVICE: ['unitId','deviceId','x','y','targetId'],
  RECHARGE: ['unitId'], LAUNCH: ['unitId'], RECOVER: ['unitId','planeId'], LOAD: ['unitId','cargoId'],
  UNLOAD: ['unitId','cargoId','x','y'], UPGRADE: ['cityId'], SET_ORDERS: ['queue','sites'],
  SET_DIRECTIVE: ['directive'], DISBAND: ['unitId'], HERO_SKILL: ['unitId','skillId','targetX','targetY','input'],
  UNIT_ACTION: ['unitId','actionId'], PLACE_EGG: ['x','y'], SURRENDER: [], TOGGLE_RULE: ['ruleId','on'], END_TURN: [],
  DRAFT_START: [], DRAFT_SKIP: [], DRAFT_BAN: ['unitId'], DRAFT_PICK: ['unitId'], DRAFT_TIMEOUT: [],
};

function fail(status, message) {
  throw Object.assign(new Error(message), { status });
}
const hash = (token) => createHash('sha256').update(token).digest('hex');
const object = (value) => !!value && typeof value === 'object' && !Array.isArray(value);

function claimToken(token) {
  if (typeof token !== 'string' || !TOKEN.test(token)) fail(400, '席位凭证格式错误');
  return hash(token);
}

function authorizedSeat(room, token) {
  if (typeof token !== 'string' || !TOKEN.test(token)) return null;
  const digest = Buffer.from(hash(token), 'hex');
  return SEATS.find((id) => {
    const stored = room.credentials[id];
    return typeof stored === 'string' && /^[0-9a-f]{64}$/i.test(stored) && timingSafeEqual(Buffer.from(stored, 'hex'), digest);
  }) ?? null;
}

function checkedRoom(room, code) {
  if (!room && code && hasArchivedRoom(code)) fail(410, '房间已归档，房主可在「我的房间」中恢复原局');
  if (!room) fail(404, '房间不存在');
  if (room.protocol !== 2) fail(410, '这个房间使用旧版权限协议，请重新建房');
  return room;
}

function decodeRoom(record, needUndo = true, code) {
  const room = checkedRoom(record, code);
  const state = decodeGameState(room.state);
  if (!state) fail(422, '房间棋局无法读取');
  // 老房间可能带着数万条上一回合的接管查询，同回合记录仍由 AI 使用。
  const table = state.aiUnitClaims;
  if (table && (table.turn !== state.turn || table.current !== state.current)) delete state.aiUnitClaims;
  room.state = migrateBridges(state);
  const undo = needUndo ? decodeGameState(room.undo) : null;
  room.undo = undo ? migrateBridges(undo) : undefined;
  return room;
}

function fromDisk(code) {
  return decodeRoom(readRow(TABLE, code), true, code);
}

function info(room) {
  const { state } = room;
  return {
    code: room.code, revision: room.revision, updatedAt: room.updated_at,
    turn: state.turn, current: state.current,
    playerCount: seatsOf(state).length,
    aiSeats: seatsOf(state).filter((id) => isAiSide(state, id)),
    seats: Object.fromEntries(SEATS.map((id) => [id, Boolean(room.credentials[id])])),
    // 迷雾进行中也允许观战：观众拿的是全知视角（见 roomView），不做棋盘裁剪。
    watchable: true,
  };
}

function roomHead(room) {
  return {
    owner: room.owner, hostHash: room.hostHash,
    protocol: room.protocol, credentials: room.credentials, info: info(room),
    // 仅供服务端比较。旧房间没有边界时先下发完整快照，下一次提交补齐。
    turnStart: room.turnStart ?? room.revision,
    live: !room.state.winner && !draftInProgress(room.state),
  };
}

function persistRoom(room, table = TABLE) {
  writeRow(table, {
    ...room, state: encodeGameState(room.state), undo: room.undo ? encodeGameState(room.undo) : undefined,
  }, roomHead(room));
}

function snapshot(room, seat, head = info(room), base) {
  const { state } = room;
  const view = state.fog && !state.winner && seat ? playerView(state, seat, false, true) : undefined;
  return attachViewBase({
    ...head, state: roomView(state, seat, room.publicSeed, view),
    canUndo: Boolean(seat && room.undo && seat === state.current),
    visibleByBoard: view?.visibleByBoard,
  }, seat, base);
}

function initialState(body) {
  if (body.mode === 'standard') {
    const state = createMatch({
      ...DEFAULT_CONFIG, size: 12, playerCount: 2, aiOpponent: false, aiAlly: false,
      aiSeats: [], level: undefined, godMode: false,
    }, randomInt(0x7fffffff));
    return { ...state, fog: body.fog !== false };
  }
  const state = decodeGameState(body.state);
  if (body.mode !== 'current' || !state || !object(state.config) ||
      state.config.godMode || state.config.holdWinner || !Array.isArray(state.config.expansionIds) ||
      !Number.isInteger(state.w) || !Number.isInteger(state.h) ||
      state.w < 1 || state.h < 1 || state.w > 64 || state.h > 64 ||
      !Array.isArray(state.tiles) || state.tiles.length !== state.w * state.h ||
      state.units.length > state.w * state.h * 4 || !Array.isArray(state.log) ||
      !Number.isSafeInteger(state.turn) || state.turn < 1 || !object(state.unitTypes) ||
      !object(state.players) || !object(state.memory) ||
      !seatsOf(state).includes(state.current) ||
      !seatsOf(state).every((seat) => object(state.players[seat]) && Array.isArray(state.memory[seat]?.known))) {
    fail(400, '当前棋局无法用于联机建房');
  }
  return migrateBridges({ ...state, fog: typeof body.fog === 'boolean' ? body.fog : state.fog !== false, showAll: false, seeAllSeen: false, aiControl: undefined });
}

// 浏览器开房名额独立于每局的席位凭证。它不能用于入座、读盘或代房主归档。
// 只在打开联机面板、建房或恢复时查在用房头。房头随棋局原子写入，重启不丢名额。
function hostedRooms(body, list = false) {
  if (typeof body.hostKey !== 'string' || !TOKEN.test(body.hostKey)) fail(428, '请刷新网页后再管理自建房间');
  const hostHash = hash('host:' + body.hostKey.toLowerCase());
  const known = new Map();
  if (Array.isArray(body.known)) {
    for (const row of body.known) {
      if (typeof row?.code === 'string' && ROOM_CODE.test(row.code)) known.set(row.code, row.token);
    }
  }
  const active = new Set(allKeys(TABLE));
  const rooms = [];
  function inspect(code, archived) {
    if (!ROOM_CODE.test(code)) return;
    withRowHead(archived ? ARCHIVE : TABLE, code, (head, read) => {
      // 旧版房头无 owner，凭原房主席位认领，不能把其他人的房当成本机自建。
      if (head && !head.hostHash && !known.has(code)) return;
      const source = head?.owner && object(head.info) ? head : read();
      if (source?.protocol !== 2 || !SEATS.includes(source.owner) || !object(source.credentials)) return;
      const match = source.hostHash === hostHash;
      const saved = authorizedSeat(source, known.get(code)) === source.owner;
      const pending = !saved && match && authorizedSeat(source, body.pending) === source.owner;
      // 未带房号的归档查询仅用于断线找回，须同时匹配开房标识及原房主凭证。
      if (archived && !known.has(code) && !pending) return;
      if (!match && !saved) {
        if (archived) rooms.push({ code, archived: true, hosted: false });
        return;
      }
      if (!list) fail(409, '已有自建房间 ' + code + '，请先继续原局或归档');
      const data = source === head ? head.info : source;
      rooms.push({
        code, archived, hosted: true,
        owner: saved || pending ? source.owner : undefined,
        pending: pending || undefined,
        revision: data.revision, updatedAt: data.updatedAt ?? data.updated_at,
      });
    });
  }
  for (const code of active) inspect(code, false);
  if (!list) return hostHash;
  for (const code of known.keys()) {
    if (!active.has(code) && hasArchivedRoom(code)) inspect(code, true);
  }
  // 刚建完房就断线，等到已自动归档才回来，浏览器还来不及记下房号。
  if (typeof body.pending === 'string' && TOKEN.test(body.pending) &&
      !rooms.some(r => r.pending || (r.hosted && !r.archived))) {
    for (const code of allKeys(ARCHIVE)) {
      if (!known.has(code) && !active.has(code)) inspect(code, true);
      if (rooms.at(-1)?.pending) break;
    }
  }
  return rooms;
}

function newRoom(body) {
  const hostHash = hostedRooms(body);
  const state = initialState(body);
  const seat = seatsOf(state).find((id) => !isAiSide(state, id));
  if (!seat) fail(400, '联机房间至少需要一个真人席位');
  const credential = claimToken(body.token);
  let code;
  do {
    code = Array.from({ length: 6 }, () => ALPHABET[randomInt(ALPHABET.length)]).join('');
  } while (roomCodeInUse(code));
  const room = {
    code, protocol: 2, revision: 0, owner: seat, hostHash, publicSeed: randomInt(0x7fffffff),
    credentials: { [seat]: credential }, state, updated_at: new Date().toISOString(),
  };
  const data = snapshot(room, seat);
  persistRoom(room);
  return { seat, snapshot: data };
}

function claim(room, body) {
  const id = body.seat;
  if (!seatsOf(room.state).includes(id) || isAiSide(room.state, id)) fail(400, '该席位不可入座');
  const already = authorizedSeat(room, body.token);
  if (already === id) {
    recordVisit(room.code, true);
    return { result: 'ok', snapshot: snapshot(room, id) };
  }
  if (already || room.credentials[id]) return { result: 'taken' };
  room.credentials[id] = claimToken(body.token);
  room.updated_at = new Date().toISOString();
  const data = snapshot(room, id);
  persistRoom(room);
  return { result: 'ok', snapshot: data };
}

function actionFrom(raw) {
  if (!object(raw) || typeof raw.type !== 'string' || !Object.hasOwn(ACTION_FIELDS, raw.type)) {
    fail(400, '动作格式错误');
  }
  const action = { type: raw.type };
  for (const field of ['board', ...ACTION_FIELDS[raw.type]]) {
    const value = raw[field];
    if (value === undefined) continue;
    if (['x','y','targetX','targetY'].includes(field)) {
      if (!Number.isInteger(value) || Math.abs(value) > 128) fail(400, '格子坐标无效');
    } else if (field === 'queue' || field === 'sites') {
      if (!Array.isArray(value) || value.length > 32 || !value.every((part) => typeof part === 'string' && part.length <= 128)) {
        fail(400, '作战计划无效');
      }
    } else if (field === 'directive') {
      if (!object(value) || JSON.stringify(value).length > 1024) fail(400, '作战指令无效');
    } else if (field === 'on') {
      if (typeof value !== 'boolean') fail(400, '开关参数无效');
    } else if (typeof value !== 'string' || value.length > 128) {
      fail(400, '动作参数无效');
    }
    action[field] = value;
  }
  if (DRAFT_ACTIONS.has(action.type)) action.at = Date.now();
  return action;
}

function advance(room, state, undo) {
  // 选卡、胜负、换手或新回合都必须打破等待，同一方连续行动和撤销才可合并。
  const sameTurn = room.state.current === state.current && room.state.turn === state.turn &&
    !state.winner && !draftInProgress(room.state) && !draftInProgress(state);
  room.turnStart = sameTurn ? room.turnStart ?? room.revision : room.revision + 1;
  room.undo = undo;
  room.state = state;
  room.revision += 1;
  room.updated_at = new Date().toISOString();
}

function commit(room, seat, state, undo, base) {
  advance(room, state, undo);
  const data = snapshot(room, seat, undefined, base);
  persistRoom(room);
  return data;
}

function applyRoomAction(room, seat, raw, base) {
  const action = actionFrom(raw);
  const { state } = room;
  const draft = DRAFT_ACTIONS.has(action.type);
  if (!draft && seat !== state.current) fail(403, '还没轮到你行动');
  if (!draft && action.unitId && !state.units.some((unit) => unit.id === action.unitId && unit.owner === seat)) {
    fail(403, '只能操作自己的单位');
  }
  if ((action.type === 'RECRUIT' || action.type === 'UPGRADE') && action.cityId &&
      !state.cities.some((city) => city.id === action.cityId && city.owner === seat)) {
    fail(403, '只能使用自己的城市');
  }
  if ((action.type === 'DRAFT_START' || action.type === 'DRAFT_SKIP') && seat !== room.owner) {
    fail(403, '只有房主可以开始或跳过选卡');
  }
  if (action.type === 'DRAFT_START' && seatsOf(state).some((id) => !isAiSide(state, id) && !room.credentials[id])) {
    fail(409, '等其他玩家入座后再开始选卡');
  }
  if (state.fog && (action.type === 'ATTACK' || action.type === 'SIEGE')) {
    const view = playerView(state, seat, false, true);
    const target = combatTargetOf(state, action);
    if (!target) {
      const attacker = view.state.units.find((unit) => unit.id === action.unitId);
      if (!attacker || !bridgeCombatTarget(view.state, attacker, action)) fail(422, '当前无法选择这个目标');
    } else if (isCityUnit(target)) {
      const id = boardIdOf(target);
      const visible = new Set(view.visibleByBoard[id] ?? []);
      const { w } = boardOf(state, id);
      if (!cityTiles(target).some(({ x, y }) => visible.has(y * w + x))) fail(422, '当前无法选择这个目标');
    } else if (!view.state.units.some((unit) => unit.id === target.id)) {
      fail(422, '当前无法选择这个目标');
    }
  }
  let result;
  try {
    result = applyAction(state, action, seat);
  } catch {
    fail(400, '动作参数无效');
  }
  if (!result.ok) fail(422, state.fog && !draft ? '当前局面不允许执行这一步' : result.reason);
  /*
   * 2026-12-21 用户：**撤回不限制“这一步有没有多看见东西”**。
   *
   * 以前这里还有一条 `!hasNewSight(state, result.state, seat)`：只要这一步让玩家
   * 多看见格子或多看见敌方单位，就不存撤回快照、撤回按钮就变灰。实际效果是
   * 迷雾局（比如帝骸渡联机）几乎每一步都视野在变 → 整个撤回键都点不动。
   * 玩家要求撤掉，并明确：**以后不许再把“视野变化/新看到东西”当成禁止撤回的条件**。
   * 撤回是否可用只看：没被结束回合、没分胜负、不是不可逆动作。
   */
  const reversible = !result.irreversible && !draft && action.type !== 'SURRENDER' &&
    result.state.turn === state.turn && result.state.current === seat && !result.state.winner;
  const response = commit(room, seat, result.state, reversible ? state : undefined, base);
  // 这里只回传本次交锋双方的阵亡标记。目标已按行动席的视野校验。
  if (result.combatDefeats) response.combatDefeats = result.combatDefeats;
  if (action.type === 'MOVE' && result.movePath) {
    const unit = state.units.find((u) => u.id === action.unitId);
    const id = boardIdOf(unit);
    const n = footprintOf(state, unit);
    const { w } = boardOf(state, id);
    const seen = visibleTilesOn(state, seat, id);
    const seenAfter = visibleTilesOn(result.state, seat, id);
    const visible = result.movePath.every(({ x, y }) => {
      for (let dy = 0; dy < n; dy++) {
        for (let dx = 0; dx < n; dx++) {
          const i = (y + dy) * w + x + dx;
          if (!seen.has(i) && !seenAfter.has(i)) return false;
        }
      }
      return true;
    });
    if (!state.fog || visible) response.movePath = result.movePath;
  }
  return response;
}

// 一房一任务，最多两局并行。排队只记房号和版本，不持有整张大地图。
const turns = new Map();
const queue = [];
let running = 0;
function runNext() {
  if (running >= 2 || !queue.length) return;
  running++;
  const { code, revision, commander, resolve, reject } = queue.shift();
  computeTurn(code, revision, commander).then(resolve, reject).finally(() => {
    running--;
    turns.delete(code);
    runNext();
  });
}

async function computeTurn(code, revision, commander) {
  const current = checkedRoom(readRow(TABLE, code));
  if (current.revision !== revision) fail(409, '棋局已更新，请同步');
  // 传磁盘格式，交给工作线程还原扩展。已还原的技能包含函数，无法跨线程复制。
  const encoded = await new Promise((resolve, reject) => {
    const worker = new Worker(new URL('./room-ai.mjs', import.meta.url), { workerData: { stored: current.state, commander } });
    worker.once('message', resolve);
    worker.once('error', reject);
    worker.once('exit', () => reject(new Error('电脑回合未返回结果')));
  });
  // 思考期间其他席位可以进房。用最新凭证落盘，只允许同一局面提交一次。
  const fresh = fromDisk(code);
  if (fresh.revision !== revision || fresh.publicSeed !== current.publicSeed) fail(409, '棋局已更新，请同步');
  const next = decodeGameState(JSON.parse(encoded) /* 与房间存档共用还原入口 */);
  if (!next) fail(422, '电脑回合结果无法读取');
  advance(fresh, migrateBridges(next));
  persistRoom(fresh);
  return fresh;
}

function queueTurn(code, revision, commander) {
  const existing = turns.get(code);
  if (existing) {
    if (existing.revision !== revision || existing.commander !== commander) fail(409, '上一次电脑回合正在收尾');
    return existing.done;
  }
  const done = new Promise((resolve, reject) => queue.push({ code, revision, commander, resolve, reject }));
  turns.set(code, { revision, commander, done });
  done.catch(err => console.error('[room-ai]', err.message));
  runNext();
  return done;
}

async function autoTurn(room, seat, expected, commander, background) {
  const { state } = room;
  const actor = state.current;
  if (state.winner) fail(409, '对局已结束');
  if (draftInProgress(state)) {
    if (commander) fail(409, '请先完成选卡');
    const view = draftView(state);
    const nextSeat = view?.phase === 'ban' ? view.banTurn : view?.phase === 'pick' ? view.toAct : null;
    if (!nextSeat || !isAiSide(state, nextSeat)) fail(403, '当前没有可执行的电脑选卡');
    const choice = view.phase === 'ban' ? aiDraftBan(state, nextSeat) : aiDraftPick(state, nextSeat);
    if (!choice) fail(409, '当前没有可执行的电脑选卡');
    const result = applyAction(state, { type: view.phase === 'ban' ? 'DRAFT_BAN' : 'DRAFT_PICK', unitId: choice, at: Date.now() }, nextSeat);
    if (!result.ok) fail(409, '电脑选卡等待中');
    return commit(room, seat, result.state);
  }

  if (commander ? !(state.config.commanderMode && actor === seat) : !isAiSide(state, actor)) {
    fail(403, '当前没有可执行的电脑回合');
  }
  const done = queueTurn(room.code, expected, commander);
  // 新客户端经原有轮询取结果。旧客户端等同一个任务，每个响应按自己的视野裁剪。
  if (background) return { pending: true };
  return snapshot(await done, seat);
}

function chat(room, seat, body) {
  if (typeof body.message !== 'string') fail(400, '聊天内容格式错误');
  const message = trimChatBody(body.message);
  if (!message) fail(400, '说点什么再发');
  return appendChat(room.code, {
    room: room.code, seat: seat ?? 'watch',
    name: seat ? String(room.state.players[seat].name).slice(0, 24) : '观众',
    body: message, created_at: new Date().toISOString(),
  });
}

function chatAfter(code, afterId) {
  const from = Number.isSafeInteger(afterId) ? afterId : 0;
  return readChatAfter(code, from, 50);
}

function countPresence(code, seat, clientId) {
  if (typeof clientId !== 'string' || !/^[a-z0-9_-]{6,40}$/i.test(clientId)) {
    fail(400, '在线标识格式错误');
  }
  const now = new Date();
  const table = 'warchess_presence';
  const prefix = code + '-';
  if (!seat) writeRow(table, {
    id: prefix + clientId, room: code, seen_at: now.toISOString(), seen_at_ms: now.getTime(),
  });
  const cutoff = now.getTime() - PRESENCE_TTL_MS;
  let watchers = 0;
  for (const key of allKeys(table)) {
    if (!key.startsWith(prefix)) continue;
    const row = readRow(table, key);
    if (row?.room === code && row.seen_at_ms > cutoff) watchers += 1;
  }
  return watchers;
}

// 普通轮询只动内存。真实席位回房时至多每小时刷新一次磁盘时间，跨重启保留活动。
const visitors = new Map();
const HOUR = 3600_000;
const ARCHIVE_IDLE_MS = 30 * 24 * HOUR;
function recordVisit(code, seated) {
  const now = Date.now();
  const entry = visitors.get(code) ?? { seen: 0, seated: 0, touched: 0 };
  entry.seen = now;
  visitors.set(code, entry);
  if (!seated) return;
  entry.seated = now;
  if (now - entry.touched >= HOUR) {
    entry.touched = now;
    try { touchRoomFile(code, now); }
    catch { console.warn('[rooms] 未能保存最近回房时间，保留本次在线记录'); }
  }
}

function archiveRoom(code) {
  if (turns.has(code)) fail(409, '电脑仍在行动，结束后再归档');
  moveRoomFile(code, true);
  visitors.delete(code);
  dropViewBase(code);
}

/** 归档不删除。未知协议、坏档、不完整的时间信息或已有同名归档均原样保留。 */
export function archiveIdleRooms() {
  const now = Date.now();
  const cutoff = now - ARCHIVE_IDLE_MS;
  const online = now - PRESENCE_TTL_MS;
  let count = 0;
  for (const [code, v] of visitors) {
    if (v.seen <= online && v.seated <= cutoff) visitors.delete(code);
  }
  for (const code of allKeys(TABLE)) {
    if (!ROOM_CODE.test(code) || visitors.has(code) || turns.has(code)) continue;
    try {
      if (!roomFilesIdle(code, cutoff) || hasArchivedRoom(code)) continue;
      const stored = readRow(TABLE, code);
      if (stored?.protocol !== 2 || stored.code !== code || !SEATS.includes(stored.owner) ||
          !/^[0-9a-f]{64}$/i.test(stored.credentials?.[stored.owner] ?? '') ||
          !Number.isSafeInteger(stored.revision) || stored.revision < 0 || typeof stored.updated_at !== 'string' ||
          !(Date.parse(stored.updated_at) <= cutoff)) continue;
      const hadUndo = !!stored.undo;
      const room = decodeRoom(stored);
      if (hadUndo && !room.undo) continue;
      archiveRoom(code);
      count++;
    } catch {
      console.warn('[sweep] 房间无法安全归档，已跳过');
    }
  }
  return count;
}

function manageRoom(code, op, body) {
  const restore = op === 'restore';
  if (restore && roomActive(code)) fail(409, '房间已恢复，请刷新房间列表');
  const stored = readRow(restore ? ARCHIVE : TABLE, code);
  const hadUndo = !!stored?.undo;
  const room = decodeRoom(stored, true, restore ? undefined : code);
  if (room.code !== code || !room.owner || authorizedSeat(room, body.token) !== room.owner) {
    fail(403, '只有原房主可以归档或恢复房间');
  }
  if (hadUndo && !room.undo) fail(422, '撤回记录无法读取，已保留原房间');
  if (body.revision !== room.revision || body.updatedAt !== room.updated_at) fail(409, '房间状态有变化，请核对后重试');
  if (!restore) {
    archiveRoom(code);
    return { archived: true };
  }
  room.hostHash = hostedRooms(body);
  // 归档前尚在途的行动不得再落到恢复后的棋局上。
  room.revision++;
  room.updated_at = new Date().toISOString();
  persistRoom(room, ARCHIVE);
  moveRoomFile(code, false);
  return { archived: false };
}

function readRequest(code, op, body) {
  return withRowHead(TABLE, code, (header, read, remember) => {
    const room = () => decodeRoom(read(), true, code);
    const validHead = object(header?.info) && object(header.credentials);
    // 头里没有棋局，只够校验协议版本；解码/migrate 留给真正读到局面的路径。
    if (validHead && header.protocol !== 2) fail(410, '这个房间使用旧版权限协议，请重新建房');
    const access = validHead ? header : roomHead(room());
    if (!validHead) remember(access);
    const head = turns.get(code)?.revision === access.info.revision
      ? { ...access.info, thinking: true } : access.info;
    if (op === 'info') return head;
    const seat = authorizedSeat(access, body.token);
    if (body.token && !seat) fail(403, '席位凭证无效');
    // 观战放行：无席位也能取盘，服务端给全知视角。
    if (op === 'chat') {
      if (body.message === undefined) return chatAfter(head.code, body.afterId);
      return chat(room(), seat, body);
    }
    if (op === 'presence') {
      const watchers = countPresence(head.code, seat, body.clientId);
      recordVisit(code, !!seat);
      return { watchers };
    }

    const waiting = body.turnOnly === true && seat && seat !== head.current && access.live &&
      Number.isSafeInteger(body.sinceRevision) && body.sinceRevision >= access.turnStart &&
      body.sinceRevision < head.revision;
    const result = body.sinceRevision === head.revision || waiting ? { ...head } : snapshot(room(), seat, head);
    // 只更新席位、聊天和观战人数，客户端不能用这个版本号冒充已收到的棋盘。
    if (waiting) result.deferred = true;
    if (body.chatAfter !== undefined) result.messages = chatAfter(head.code, body.chatAfter);
    if (body.presenceId !== undefined) result.watchers = countPresence(head.code, seat, body.presenceId);
    recordVisit(code, !!seat);
    return result;
  });
}

export async function roomRequest(code, op, body) {
  if (!object(body)) fail(400, '房间请求格式错误');
  if (op === 'create') return newRoom(body);
  if (op === 'mine') return hostedRooms(body, true);
  if (op === 'archive' || op === 'restore') return manageRoom(code, op, body);
  if (op === 'info' || op === 'snapshot' || op === 'chat' || op === 'presence') {
    return readRequest(code, op, body);
  }
  const room = decodeRoom(readRow(TABLE, code), op !== 'action', code);
  if (op === 'claim') return claim(room, body);
  const seat = authorizedSeat(room, body.token);
  if (body.token && !seat) fail(403, '席位凭证无效');
  if (!seat) fail(403, '此操作需要有效的席位凭证');
  if (body.revision !== room.revision) fail(409, '棋局已更新，请重试');
  if (op === 'action') return applyRoomAction(room, seat, body.action, body.base);
  if (op === 'undo') {
    if (!room.undo || seat !== room.state.current || room.state.winner) fail(409, '当前没有可撤回的联机行动');
    return commit(room, seat, room.undo, undefined, body.base);
  }
  if (op === 'auto') return autoTurn(room, seat, body.revision, body.commander === true, body.background === true);
  fail(404, '未知房间操作');
}
