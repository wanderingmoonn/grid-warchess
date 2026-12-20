import { combatTargetOf, isCityUnit } from '../src/core/query.ts';
import { bridgeCombatTarget, migrateBridges } from '../src/core/bridges.ts';
import { createHash, randomInt, timingSafeEqual } from 'node:crypto';
import { isAiSide, aiLevelOf, engineForAi, DEFAULT_BUDGET, aiStepCap } from '../src/core/ai-meta.ts';
import { boardIdOf, boardOf } from '../src/core/board.ts';
import { playerView } from '../src/core/fog.ts';
import { ORDER_IDLE, ORDER_UPGRADE } from '../src/core/config.ts';
import { draftInProgress, aiDraftBan, aiDraftPick, draftView } from '../src/core/draft.ts';
import { applyAction, cityTiles, footprintOf, ordersOf, orderSitesOf, visibleTilesOn } from '../src/core/rules.ts';
import { createMatch, DEFAULT_CONFIG } from '../src/core/setup.ts';
import { decodeGameState, encodeGameState } from '../src/core/state-file.ts';
import { PLAYER_ORDER, seatsOf } from '../src/core/types.ts';
import { trimChatBody } from '../src/net/chat.ts';
import { PRESENCE_TTL_MS } from '../src/net/presence.ts';
import { allKeys, appendChat, readChatAfter, readRow, withRowHead, writeRow } from './store.mjs';
import { roomView } from './room-view.mjs';

const TABLE = 'warchess_rooms';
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
    return typeof stored === 'string' && stored.length === 64 && timingSafeEqual(Buffer.from(stored, 'hex'), digest);
  }) ?? null;
}

function checkedRoom(room) {
  if (!room) fail(404, '房间不存在');
  if (room.protocol !== 2) fail(410, '这个房间使用旧版权限协议，请重新建房');
  return room;
}

function decodeRoom(record) {
  const room = checkedRoom(record);
  const state = decodeGameState(room.state);
  if (!state) fail(422, '房间棋局无法读取');
  room.state = migrateBridges(state);
  const undo = decodeGameState(room.undo);
  room.undo = undo ? migrateBridges(undo) : undefined;
  return room;
}

function fromDisk(code) {
  return decodeRoom(readRow(TABLE, code));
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
  return { protocol: room.protocol, credentials: room.credentials, info: info(room) };
}

function persistRoom(room) {
  writeRow(TABLE, {
    ...room, state: encodeGameState(room.state), undo: room.undo ? encodeGameState(room.undo) : undefined,
  }, roomHead(room));
}

function snapshot(room, seat, head = info(room)) {
  const { state } = room;
  const view = state.fog && !state.winner && seat ? playerView(state, seat, false, true) : undefined;
  return {
    ...head, state: roomView(state, seat, room.publicSeed, view),
    canUndo: Boolean(seat && room.undo && seat === state.current),
    visibleByBoard: view?.visibleByBoard,
  };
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

function newRoom(body) {
  const state = initialState(body);
  const seat = seatsOf(state).find((id) => !isAiSide(state, id));
  if (!seat) fail(400, '联机房间至少需要一个真人席位');
  const credential = claimToken(body.token);
  let code;
  do {
    code = Array.from({ length: 6 }, () => ALPHABET[randomInt(ALPHABET.length)]).join('');
  } while (readRow(TABLE, code));
  const room = {
    code, protocol: 2, revision: 0, owner: seat, publicSeed: randomInt(0x7fffffff),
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
  if (already === id) return { result: 'ok', snapshot: snapshot(room, id) };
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

function commit(room, seat, state, undo) {
  room.undo = undo;
  room.state = state;
  room.revision += 1;
  room.updated_at = new Date().toISOString();
  const data = snapshot(room, seat);
  persistRoom(room);
  return data;
}

function applyRoomAction(room, seat, raw) {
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
  const reversible = !result.irreversible && !draft && action.type !== 'SURRENDER' &&
    result.state.turn === state.turn && result.state.current === seat && !result.state.winner &&
    !hasNewSight(state, result.state, seat);
  const response = commit(room, seat, result.state, reversible ? state : undefined);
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

function hasNewSight(before, after, seat) {
  if (!before.fog) return false;
  const previous = playerView(before, seat, false, true);
  const next = playerView(after, seat, false, true);
  for (const [id, cells] of Object.entries(next.visibleByBoard)) {
    const earlier = new Set(previous.visibleByBoard[id] ?? []);
    if (cells.some((cell) => !earlier.has(cell))) return true;
  }
  const earlierUnits = new Set(previous.state.units.map((unit) => unit.id));
  return next.state.units.some((unit) => unit.owner !== seat && !earlierUnits.has(unit.id));
}

async function autoTurn(room, seat, expected, commander) {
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
  const engine = engineForAi({ level: aiLevelOf(state), brain: state.config.aiBrain }) === 'v3'
    ? await import('../src/core/ai-v3.ts') : await import('../src/core/ai.ts');
  const fresh = fromDisk(room.code);
  if (fresh.revision !== expected) fail(409, '棋局已更新，请重试');
  const budget = { ...DEFAULT_BUDGET };
  if (commander) {
    const head = ordersOf(state, actor)[0];
    const site = orderSitesOf(state, actor)[0] || null;
    Object.assign(budget, {
      maxRecruit: head && head !== ORDER_IDLE && head !== ORDER_UPGRADE ? 1 : 0,
      maxUpgrade: head === ORDER_UPGRADE ? 1 : 0,
      order: head !== ORDER_IDLE && head !== ORDER_UPGRADE ? head : null, orderSite: site,
    });
  }
  const rejected = new Set();
  const stall = engine.aiStallGuard();
  const cap = Math.min(240, aiStepCap(state));
  let next = state;
  for (let n = 0; n < cap && !next.winner && next.current === actor; n += 1) {
    const action = engine.aiNextAction(next, budget, rejected);
    if (!action || action.type === 'END_TURN') break;
    const result = applyAction(next, action, actor);
    const key = engine.aiActionKey(action);
    if (!result.ok) {
      rejected.add(key);
      continue;
    }
    next = result.state;
    if (action.type === 'RECRUIT') budget.recruited += 1;
    if (action.type === 'UPGRADE') budget.upgraded += 1;
    if (stall.note(key, engine.aiProgressFingerprint(next))) break;
  }
  if (!next.winner && next.current === actor) {
    const end = applyAction(next, { type: 'END_TURN' }, actor);
    if (!end.ok) fail(422, '电脑回合暂时无法结束');
    next = end.state;
  }
  return commit(fresh, seat, next);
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

function readRequest(code, op, body) {
  return withRowHead(TABLE, code, (header, read, remember) => {
    const room = () => decodeRoom(read());
    const validHead = object(header?.info) && object(header.credentials);
    // 头里没有棋局，只够校验协议版本；解码/migrate 留给真正读到局面的路径。
    if (validHead && header.protocol !== 2) fail(410, '这个房间使用旧版权限协议，请重新建房');
    const access = validHead ? header : roomHead(room());
    if (!validHead) remember(access);
    const head = access.info;
    if (op === 'info') return head;
    const seat = authorizedSeat(access, body.token);
    if (body.token && !seat) fail(403, '席位凭证无效');
    // 观战放行：无席位也能取盘，服务端给全知视角。
    if (op === 'chat') {
      if (body.message === undefined) return chatAfter(head.code, body.afterId);
      return chat(room(), seat, body);
    }
    if (op === 'presence') return { watchers: countPresence(head.code, seat, body.clientId) };

    const result = body.sinceRevision === head.revision ? { ...head } : snapshot(room(), seat, head);
    if (body.chatAfter !== undefined) result.messages = chatAfter(head.code, body.chatAfter);
    if (body.presenceId !== undefined) result.watchers = countPresence(head.code, seat, body.presenceId);
    return result;
  });
}

export async function roomRequest(code, op, body) {
  if (!object(body)) fail(400, '房间请求格式错误');
  if (op === 'create') return newRoom(body);
  if (op === 'info' || op === 'snapshot' || op === 'chat' || op === 'presence') {
    return readRequest(code, op, body);
  }
  const room = fromDisk(code);
  if (op === 'claim') return claim(room, body);
  const seat = authorizedSeat(room, body.token);
  if (body.token && !seat) fail(403, '席位凭证无效');
  if (!seat) fail(403, '此操作需要有效的席位凭证');
  if (body.revision !== room.revision) fail(409, '棋局已更新，请重试');
  if (op === 'action') return applyRoomAction(room, seat, body.action);
  if (op === 'undo') {
    if (!room.undo || seat !== room.state.current || room.state.winner) fail(409, '当前没有可撤回的联机行动');
    return commit(room, seat, room.undo);
  }
  if (op === 'auto') return autoTurn(room, seat, body.revision, body.commander === true);
  fail(404, '未知房间操作');
}
