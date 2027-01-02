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
import { parseRecoveryCode } from '../src/net/room-recovery.ts';
import { appChannel } from '../src/core/channel.ts';
import { trimChatBody } from '../src/net/chat.ts';
import { PRESENCE_TTL_MS } from '../src/net/presence.ts';
import {
  allKeys, appendChat, archiveDeadline, disbandArchive, hasArchivedRoom, hasRoomSpace, moveRoomFile, protectedSince, readChatAfter, readRow,
  requireRoomGrowth, roomActive, roomCodeInUse, roomFilesIdle, touchRoomFile, wasDisbanded, withRowHead, writeRow,
} from './store.mjs';
import { ARCHIVE_IDLE_MS, KEEP_MS } from './room-retention.mjs';
import { roomView } from './room-view.mjs';

const TABLE = 'warchess_rooms';
const ARCHIVE = 'warchess_archive';
const ROOM_CODE = /^[A-Z0-9]{4,12}$/;
// 座位表跟规则层同源：加席位不用记得改第二处
const SEATS = PLAYER_ORDER;
const ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const TOKEN = /^[\da-f]{8}-[\da-f]{4}-[\da-f]{4}-[\da-f]{4}-[\da-f]{12}$/i;
/**
 * 同一回合里最多能连撤几步（2027-01-02 用户：联机撤回只能撤一步 → 改成真栈）。
 *
 * 跟本机对局的 `UNDO_LIMIT = 30` 和借兵房的 `UNDO_LIMIT = 12` 一样，是一个"够用就好"的
 * 上限：真正把栈清掉的是结束回合 / 不可逆动作 / 分出胜负，不是这个数。
 * 每份快照都是一整张 encodeGameState 的棋局，30 份太重（一份几十 KB），取 12。
 */
const UNDO_LIMIT = 12;
const DRAFT_ACTIONS = new Set(['DRAFT_START', 'DRAFT_SKIP', 'DRAFT_BAN', 'DRAFT_PICK', 'DRAFT_TIMEOUT']);
const ACTION_FIELDS = {
  MOVE: ['unitId','x','y'], REBUILD: ['unitId','cityId'], ATTACK: ['unitId','targetId','x','y','weapon'], SIEGE: ['unitId','cityId','x','y','weapon'],
  RECRUIT: ['unitId','cityId','unitType','x','y'], BUILD: ['unitId','unitType','x','y'],
  MOUNT: ['unitId','moduleId'], UNMOUNT: ['unitId','moduleId'], USE_DEVICE: ['unitId','deviceId','x','y','targetId'],
  RECHARGE: ['unitId'], LAUNCH: ['unitId'], RECOVER: ['unitId','planeId'], LOAD: ['unitId','cargoId'],
  UNLOAD: ['unitId','cargoId','x','y'], UPGRADE: ['cityId'], SET_ORDERS: ['queue','sites'],
  SET_DIRECTIVE: ['directive'], DISBAND: ['unitId'], HERO_SKILL: ['unitId','skillId','targetX','targetY','input'],
  UNIT_ACTION: ['unitId','actionId','targetIds'], PLACE_EGG: ['x','y'], SURRENDER: [], TOGGLE_RULE: ['ruleId','on'], END_TURN: [],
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
  if (!room && code && wasDisbanded(code)) fail(410, '房间已解散或到期清理');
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
  /* 撤回栈（2027-01-02）：房间存的是 `undoStack`（旧房间还只有单份 `undo` → 读成只有一层的栈）。
   * 逐份 decode + 过桥迁移；任何一份读不出来，就整栈作废（调用方按 `before` 数量对账，见 below）。 */
  if (needUndo) {
    const stored = Array.isArray(room.undoStack) ? room.undoStack : (room.undo !== undefined ? [room.undo] : []);
    const decoded = stored.map((item) => {
      const one = decodeGameState(item);
      return one ? migrateBridges(one) : null;
    });
    // 读不出来的快照不能混进栈里（会让"还能撤几步"和实际状态对不上）：整栈丢弃，
    // 调用方用 `before.undoStack` 的数量来判断这一次算不算"记录坏了"。
    room.undoStack = decoded.every(Boolean) ? decoded : null;
    delete room.undo;
  } else {
    delete room.undoStack;
    delete room.undo;
  }
  return room;
}

/** 读房间时带出来"这次解码前有几份撤回快照"，给归档/恢复那几处对账用 */
function undoCountOf(stored) {
  if (Array.isArray(stored?.undoStack)) return stored.undoStack.length;
  return stored?.undo !== undefined ? 1 : 0;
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
  const stack = room.undoStack?.length ? room.undoStack.map((one) => encodeGameState(one)) : undefined;
  writeRow(table, {
    ...room, state: encodeGameState(room.state), undo: undefined, undoStack: stack,
  }, roomHead(room));
}

function snapshot(room, seat, head = info(room), base) {
  const { state } = room;
  const view = state.fog && !state.winner && seat ? playerView(state, seat, false, true) : undefined;
  return attachViewBase({
    ...head, state: roomView(state, seat, room.publicSeed, view),
    // 还能撤几层（2027-01-02：原来只有一个 boolean，撤回一步就归零，
    // 于是"撤回只能撤一步"。现在栈里有几份就是几步；旧客户端只认识 canUndo 的
    // 布尔语义——"还有得撤"，所以这里仍是 boolean，另外多给一个 canUndoCount。）
    canUndo: Boolean(seat && room.undoStack?.length && seat === state.current),
    canUndoCount: seat === state.current ? (room.undoStack?.length ?? 0) : 0,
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

// 每服只有一个写进程。首次按房头重建归属索引，之后只查本机自建房和本机记得的旧房。
// 名额归属不授予任何席位权限。索引不保存席位凭证、聊天或棋局。
const HOST_LIMIT = 3;
let hosts;
function rememberHost(index, hostHash, code) {
  if (!hostHash) return;
  if (!index.has(hostHash)) index.set(hostHash, new Set());
  index.get(hostHash).add(code);
}
function forgetHost(hostHash, code) {
  const saved = hosts?.get(hostHash);
  if (saved?.delete(code) && !saved.size) hosts.delete(hostHash);
}
function hostedCodes(hostHash) {
  if (!hosts) {
    const index = new Map();
    for (const table of [TABLE, ARCHIVE]) {
      for (const code of allKeys(table)) {
        if (!ROOM_CODE.test(code)) continue;
        withRowHead(table, code, (head, read) => {
          const room = head ?? read();
          if (room?.protocol === 2) rememberHost(index, room.hostHash, code);
        });
      }
    }
    hosts = index;
  }
  return hosts.get(hostHash) ?? [];
}

function hostedRooms(body, operation, restoring, recoveringArchive = false) {
  if (typeof body.hostKey !== 'string' || !TOKEN.test(body.hostKey)) fail(428, '请刷新网页后再管理自建房间');
  const hostHash = hash('host:' + body.hostKey.toLowerCase());
  const known = new Map();
  if (Array.isArray(body.known)) {
    for (const row of body.known) {
      if (typeof row?.code === 'string' && ROOM_CODE.test(row.code)) known.set(row.code, row.token);
    }
  }
  const rooms = [], disbanded = [];
  const own = new Set();
  for (const code of new Set([...hostedCodes(hostHash), ...known.keys()])) {
    const archived = !roomActive(code);
    if (archived && !hasArchivedRoom(code)) {
      if (known.has(code) && wasDisbanded(code)) disbanded.push(code);
      continue;
    }
    withRowHead(archived ? ARCHIVE : TABLE, code, (head, read) => {
      // 旧版房头没有 owner，按原房主席位认领。仅保存号码、入座和观战均不占名额。
      const source = head?.owner && object(head.info) ? head : read();
      if (source?.protocol !== 2 || !SEATS.includes(source.owner) || !object(source.credentials)) return;
      const match = source.hostHash === hostHash;
      const saved = authorizedSeat(source, known.get(code)) === source.owner;
      const pending = !saved && match && authorizedSeat(source, body.pending) === source.owner;
      const deadline = archived && operation === 'mine' ? archiveDeadline(code) : undefined;
      if (!match && !saved) {
        if (archived && known.has(code)) rooms.push({ code, archived: true, hosted: false, deadline });
        return;
      }
      own.add(code);
      if (operation !== 'mine') {
        if (!archived && code !== restoring?.code && !recoveringArchive) {
          fail(409, '已有自建房间 ' + code + '，请先继续原局或归档');
        }
        return;
      }
      // 未带房号的归档仍占名额。只有在断线找回时，凭原席位才能取回房号。
      if (archived && !known.has(code) && !pending) return;
      const data = source === head ? head.info : source;
      rooms.push({
        code, archived, hosted: true, deadline,
        owner: saved || pending ? source.owner : undefined,
        pending: pending || undefined,
        revision: data.revision, updatedAt: data.updatedAt ?? data.updated_at,
      });
    });
  }
  if (operation === 'mine') {
    // 对仍打开旧页面的玩家保留原数组格式。
    return body.summary === true
      ? { rooms, disbanded, total: own.size, limit: HOST_LIMIT, hasSpace: hasRoomSpace() }
      : rooms;
  }
  // 原浏览器恢复旧局不增加总数。把另一浏览器的房间迁入时，不能借 known 里的凭证绕过总限。
  const included = !!restoring && own.has(restoring.code);
  const original = restoring && (restoring.hostHash === hostHash || (!restoring.hostHash && included));
  if (!original && own.size - Number(included) >= HOST_LIMIT) {
    fail(409, '自建房总数已满，含归档最多 ' + HOST_LIMIT + ' 间。可恢复原房，或由房主解散不再需要的归档。');
  }
  return hostHash;
}

function newRoom(body) {
  const hostHash = hostedRooms(body, 'create');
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
  rememberHost(hosts, hostHash, code);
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
    } else if (field === 'targetIds') {
      if (!Array.isArray(value) || !value.length || value.length > 16384 ||
          !value.every(id => typeof id === 'string' && id.length && id.length <= 128)) fail(400, '单位目标列表无效');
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

/**
 * 推进房间状态（2027-01-02：`undo` 从"单份快照"改成"撤回栈"）。
 *
 * `keepUndo` 省略 / true = 这次推进**不动**撤回栈（撤回本身用它：pop 完再 advance，
 * 栈里留着更早的几步）；传 `false` = 清空栈（结束回合、不可逆动作、AI 回合、
 * 选卡、认输、分出胜负……凡是"账已经结了"的那一类）。
 */
function advance(room, state, keepUndo) {
  // 选卡、胜负、换手或新回合都必须打破等待，同一方连续行动和撤销才可合并。
  const sameTurn = room.state.current === state.current && room.state.turn === state.turn &&
    !state.winner && !draftInProgress(room.state) && !draftInProgress(state);
  room.turnStart = sameTurn ? room.turnStart ?? room.revision : room.revision + 1;
  if (keepUndo === false) room.undoStack = undefined;
  room.state = state;
  room.revision += 1;
  room.updated_at = new Date().toISOString();
}

/**
 * 把一份"这一手之前的局面"压进撤回栈。
 *
 * 只有 reversible 的那一类动作（同一回合同一席位、没胜负、不是不可逆）才进来；
 * 其余 `commitRoomAction` 会把栈清空。栈满按 `UNDO_LIMIT` 从最旧的开始扔。
 */
function pushUndo(room, before) {
  if (room.undoStack === null) room.undoStack = [];
  if (!room.undoStack) room.undoStack = [];
  room.undoStack.push(before);
  if (room.undoStack.length > UNDO_LIMIT) room.undoStack.splice(0, room.undoStack.length - UNDO_LIMIT);
}

function commit(room, seat, state, keepUndo, base) {
  advance(room, state, keepUndo);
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
  /* 2027-01-02：可撤 → 把这一手之前的局面压进撤回栈（栈里留着更早的几步，能连撤）；
   * 不可撤（结束回合 / 不可逆 / 换手 / 胜负）→ 清空整栈（账结了）。 */
  if (reversible) pushUndo(room, state);
  const response = commit(room, seat, result.state, reversible, base);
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
const waitingForSpace = new Map();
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
  // AI 走完一手 = 新的回合，原来的撤回栈作废（2027-01-02：同一个"账结了"口子）
  advance(fresh, migrateBridges(next), false);
  persistRoom(fresh);
  return fresh;
}

function queueTurn(code, revision, commander) {
  // 大局的 AI 可能计算数分钟。上次没地方落盘时，后续轮询先核对余量，再启动工作线程。
  const blocked = waitingForSpace.get(code);
  if (blocked?.revision === revision && blocked.commander === commander) requireRoomGrowth(blocked.bytes);
  waitingForSpace.delete(code);
  const existing = turns.get(code);
  if (existing) {
    if (existing.revision !== revision || existing.commander !== commander) fail(409, '上一次电脑回合正在收尾');
    return existing.done;
  }
  const done = new Promise((resolve, reject) => queue.push({ code, revision, commander, resolve, reject }));
  turns.set(code, { revision, commander, done });
  done.catch(err => {
    if (err.storageGrowth) waitingForSpace.set(code, { revision, commander, bytes: err.storageGrowth });
    else console.error('[room-ai]', err.message);
  });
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
    // 选卡不是"这一回合的操作"：清空撤回栈（2027-01-02）。
    return commit(room, seat, result.state, false);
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
  waitingForSpace.delete(code);
  visitors.delete(code);
  dropViewBase(code);
}

function checkedIdleRoom(table, code, cutoff) {
  const stored = readRow(table, code);
  if (stored?.protocol !== 2 || stored.code !== code || !SEATS.includes(stored.owner) ||
      !/^[0-9a-f]{64}$/i.test(stored.credentials?.[stored.owner] ?? '') ||
      !Number.isSafeInteger(stored.revision) || stored.revision < 0 || typeof stored.updated_at !== 'string' ||
      !(Date.parse(stored.updated_at) <= cutoff)) return null;
  // 旧房间只有单份 `undo`、新房间是 `undoStack`：对账按"这次解码前有几份"来算
  const hadUndo = undoCountOf(stored);
  const room = decodeRoom(stored);
  // 有快照却一份都读不出来（decodeRoom 把整栈置 null）= 记录坏了，当空房处理
  return hadUndo && !room.undoStack ? null : room;
}

function retire(room) {
  disbandArchive(room.code);
  forgetHost(room.hostHash, room.code);
}

// 只处理已经独立存放、完整保留满期的归档。列表查询和导入恢复码都不会触发删除。
export function purgeExpiredArchives() {
  const now = Date.now();
  if (!protectedSince || now - protectedSince < KEEP_MS) return 0;
  let count = 0;
  for (const code of allKeys(ARCHIVE)) {
    if (!ROOM_CODE.test(code) || turns.has(code) || visitors.has(code) || roomActive(code)) continue;
    try {
      const deadline = archiveDeadline(code, now);
      if (!deadline || now < deadline.expiresAt) continue;
      const cutoff = deadline.expiresAt - KEEP_MS;
      if (!roomFilesIdle(code, cutoff, true)) continue;
      const room = checkedIdleRoom(ARCHIVE, code, cutoff);
      if (!room) continue;
      retire(room);
      count++;
    } catch {
      console.warn('[sweep] 无法安全清理到期归档，已跳过');
    }
  }
  return count;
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
  if (!protectedSince || cutoff < protectedSince) return 0;
  for (const code of allKeys(TABLE)) {
    if (!ROOM_CODE.test(code) || visitors.has(code) || turns.has(code)) continue;
    try {
      if (!roomFilesIdle(code, cutoff) || hasArchivedRoom(code)) continue;
      if (!checkedIdleRoom(TABLE, code, cutoff)) continue;
      archiveRoom(code);
      count++;
    } catch {
      console.warn('[sweep] 房间无法安全归档，已跳过');
    }
  }
  return count;
}

// 换浏览器时转移这一个房间的原席。恢复码只保存摘要，使用成功即作废。
// 沿用保存的棋局和撤回原文，不把私密字段放进可见房头。归档保持原期限。
function ownerAccess(code, op, body) {
  const proof = parseRecoveryCode(body.recovery);
  if (!proof || proof.channel !== appChannel() || proof.code !== code) fail(400, '请使用本服完整的房主恢复码');
  const archived = hasArchivedRoom(code);
  if (archived && roomActive(code)) fail(409, '房间状态异常，已保留原件');
  const table = archived ? ARCHIVE : TABLE;
  const record = checkedRoom(readRow(table, code), code);
  if (record.code !== code || !SEATS.includes(record.owner) || !object(record.credentials) ||
      !/^[a-f0-9]{64}$/i.test(record.credentials[record.owner] ?? '')) fail(422, '房主记录异常，无法找回');
  const previousHost = record.hostHash;
  const digest = hash(proof.value);
  if (op === 'backup') {
    if (authorizedSeat(record, body.token) !== record.owner) fail(403, '只有原房主可以备份恢复码');
    if (record.recoveryHash === digest) return { code, archived };
    record.recoveryHash = digest;
  } else {
    const saved = record.recoveryHash;
    if (typeof saved !== 'string' || !/^[a-f0-9]{64}$/i.test(saved) ||
        !timingSafeEqual(Buffer.from(saved, 'hex'), Buffer.from(digest, 'hex'))) {
      fail(403, '恢复码无效、已使用或已被新码替换');
    }
    if (turns.has(code)) fail(409, '电脑仍在行动，请稍后找回');
    const previous = authorizedSeat(record, body.previous);
    if (previous === record.owner) fail(409, '本机已持有房主权限，无需再次找回');
    if (previous) fail(409, '本机已占用这局的其他席位，请换浏览器资料找回');
    const next = claimToken(body.token);
    if (authorizedSeat(record, body.token)) fail(409, '新席位凭证冲突，请重试');
    record.hostHash = hostedRooms(body, 'recover', record, archived);
    record.credentials[record.owner] = next;
    delete record.recoveryHash;
    record.revision++;
    if (!archived) record.updated_at = new Date().toISOString();
  }
  const room = decodeRoom({ ...record });
  if (undoCountOf(record) && !room.undoStack) fail(422, '撤回记录无法读取，已保留原房间');
  writeRow(table, record, roomHead(room));
  if (op === 'recover') {
    if (previousHost !== record.hostHash) forgetHost(previousHost, code);
    rememberHost(hosts, record.hostHash, code);
    dropViewBase(code);
    waitingForSpace.delete(code);
    if (!archived) recordVisit(code, true);
  }
  return { code, archived, owner: record.owner };
}

function manageRoom(code, op, body) {
  const archived = op !== 'archive';
  if (archived && roomActive(code)) fail(409, '此房间正在使用，请刷新房间列表');
  if (turns.has(code)) fail(409, '电脑仍在行动，结束后再管理房间');
  const stored = checkedRoom(readRow(archived ? ARCHIVE : TABLE, code), archived ? undefined : code);
  if (stored.code !== code || !SEATS.includes(stored.owner) || authorizedSeat(stored, body.token) !== stored.owner) {
    fail(403, '只有原房主可以管理房间');
  }
  if (body.revision !== stored.revision || body.updatedAt !== stored.updated_at) fail(409, '房间状态有变化，请核对后重试');
  const hadUndo = undoCountOf(stored);
  const room = decodeRoom(stored);
  if (hadUndo && !room.undoStack) fail(422, '撤回记录无法读取，已保留原房间');
  if (op === 'disband') {
    if (body.confirmCode !== code) fail(400, '请输入完整房间号确认永久解散');
    retire(room);
    return { disbanded: true };
  }
  if (!archived) {
    archiveRoom(code);
    return { archived: true };
  }
  const previous = room.hostHash;
  room.hostHash = hostedRooms(body, 'restore', room);
  // 归档前尚在途的行动不得再落到恢复后的棋局上。
  room.revision++;
  room.updated_at = new Date().toISOString();
  persistRoom(room, ARCHIVE);
  if (previous !== room.hostHash) forgetHost(previous, code);
  rememberHost(hosts, room.hostHash, code);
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
  if (op === 'mine') return hostedRooms(body, op);
  if (op === 'backup' || op === 'recover') return ownerAccess(code, op, body);
  if (op === 'archive' || op === 'restore' || op === 'disband') return manageRoom(code, op, body);
  if (op === 'info' || op === 'snapshot' || op === 'chat' || op === 'presence') {
    return readRequest(code, op, body);
  }
  /* 2027-01-02：撤回栈改成真栈后，action 这条路径也必须把 `undoStack` 解码保留 ——
   * 以前 action 传 `needUndo = false` 会把旧的单份 `undo` 丢掉（那时 action 不需要它），
   * 现在新 action 是往栈里"再压一份"，丢掉旧栈就永远只剩一步。 */
  const room = decodeRoom(readRow(TABLE, code), true, code);
  if (op === 'claim') return claim(room, body);
  const seat = authorizedSeat(room, body.token);
  if (body.token && !seat) fail(403, '席位凭证无效');
  if (!seat) fail(403, '此操作需要有效的席位凭证');
  if (body.revision !== room.revision) fail(409, '棋局已更新，请重试');
  if (op === 'action') return applyRoomAction(room, seat, body.action, body.base);
  if (op === 'undo') {
    // 2027-01-02：真栈 —— 每次弹出最上面那份（那一手之前的局面），栈里还留着更早的，
    // 所以能连撤多步；弹出后 `advance(..., true)` 不动栈。
    if (!room.undoStack?.length || seat !== room.state.current || room.state.winner) {
      fail(409, '当前没有可撤回的联机行动');
    }
    const before = room.undoStack.pop();
    return commit(room, seat, before, true, body.base);
  }
  if (op === 'auto') return autoTurn(room, seat, body.revision, body.commander === true, body.background === true);
  fail(404, '未知房间操作');
}
