/**
 * 「借兵还将」联机双人协战房间后端。
 *
 * 服务端权威驱动全阶段状态流转：
 *   lobby（双人选流派/就绪） → battle（A/B 轮流出手，服务端自动结算敌军 C 的 AI v3 回合）
 *   → settle（各自拍板自己归队兵的特性抉择） → camp（并行三选一招募/商店/选借兵 + 双人就绪发车）
 *   → victory / defeat（可原房重开）
 *
 * 所有状态经由 `server/store.mjs` 原子落盘至 `data/borrow-rooms/<code>.json`，
 * 支持断线/刷新后凭原 `clientId` + 房码无缝重连。
 */
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { applyAction } from '../src/core/rules.ts';
import * as aiV3 from '../src/core/ai-v3.ts';
import { AI_MAX_STEPS, DEFAULT_BUDGET, aiActionKey, aiProgressFingerprint, aiStallGuard } from '../src/core/ai-meta.ts';
import { aiNextCheckedAction } from '../src/core/ai-action.ts';
import { earthW } from '../src/core/query.ts';
import { eggPlacement } from '../src/ui/egg-placement.ts';
import { FACTION_PRESETS } from '../src/borrow-loan/roster.ts';
import {
  buyShopOffer,
  createBorrowRun,
  departFromCamp,
  finishSettlementToCamp,
  healAllAtCamp,
  pickDraftOption,
  resolveSettlementDecision,
  setCampLoanPick,
  settleBattle,
} from '../src/borrow-loan/engine.ts';
import {
  battleOutcome,
  buildBorrowBattle,
  createBattleTracker,
  deserializeBattleTracker,
  finalizeBattleReport,
  recordBattleStep,
  serializeBattleTracker,
} from '../src/borrow-loan/battle.ts';
import { allKeys, readRow, writeRow } from './store.mjs';

const TABLE = 'warchess_borrow_rooms';
const CODE_CHARS = '23456789ABCDEFGHJKLMNPQRSTUVWXYZ';
const ONLINE_TTL_MS = 25_000;
const UNDO_LIMIT = 12;
const CHAT_LIMIT = 30;
const DATA_DIR = process.env.WARCHESS_DATA || path.join(process.cwd(), 'data');

function httpError(status, message) {
  return Object.assign(new Error(message), { status });
}

function normalizeCode(raw) {
  const code = String(raw ?? '').trim().toUpperCase().replace(/[^A-Z0-9]/g, '');
  if (code.length < 4 || code.length > 12) throw httpError(400, '无效房间码');
  return code;
}

function requireClientId(body) {
  const cid = String(body?.clientId ?? '').trim();
  if (cid.length < 6 || cid.length > 96) throw httpError(400, '缺少客户端标识');
  return cid;
}

function cleanName(raw, fallback) {
  const s = String(raw ?? '').trim().slice(0, 16);
  return s || fallback;
}

function validFaction(raw, fallback) {
  const id = String(raw ?? '').trim();
  if (FACTION_PRESETS.some((f) => f.id === id)) return id;
  return fallback;
}

function genRoomCode() {
  for (let attempt = 0; attempt < 16; attempt += 1) {
    const bytes = crypto.randomBytes(4);
    let suffix = '';
    for (let i = 0; i < 4; i += 1) suffix += CODE_CHARS[bytes[i] % CODE_CHARS.length];
    const code = `BL${suffix}`;
    if (!readRow(TABLE, code)) return code;
  }
  throw httpError(503, '生成房间码失败，请重试');
}

function seatOf(room, clientId) {
  if (room.seats.A.clientId === clientId) return 'A';
  if (room.seats.B.clientId === clientId) return 'B';
  return null;
}

function onlineFlags(room, now = Date.now()) {
  return {
    A: Boolean(room.seats.A.clientId) && now - (room.seats.A.lastSeen || 0) <= ONLINE_TTL_MS,
    B: Boolean(room.seats.B.clientId) && now - (room.seats.B.lastSeen || 0) <= ONLINE_TTL_MS,
  };
}

function publicRoomView(room, now = Date.now()) {
  const online = onlineFlags(room, now);
  return {
    code: room.code,
    rev: room.rev,
    status: room.status,
    createdAt: room.createdAt,
    updatedAt: room.updatedAt,
    seats: {
      A: {
        joined: Boolean(room.seats.A.clientId),
        name: room.seats.A.name,
        faction: room.seats.A.faction,
        ready: Boolean(room.seats.A.ready),
        online: online.A,
      },
      B: {
        joined: Boolean(room.seats.B.clientId),
        name: room.seats.B.name,
        faction: room.seats.B.faction,
        ready: Boolean(room.seats.B.ready),
        online: online.B,
      },
    },
    run: room.run,
    battle: room.battle
      ? {
          stageIdx: room.battle.stageIdx,
          state: room.battle.state,
          tracker: room.battle.tracker,
          lentUids: room.battle.lentUids,
          loanInfo: room.battle.loanInfo,
          bossUnitId: room.battle.bossUnitId,
          bossUnitIds: room.battle.bossUnitIds,
          canUndo: {
            A: room.battle.state.current === 'A' && room.battle.undoStack.length > 0,
            B: room.battle.state.current === 'B' && room.battle.undoStack.length > 0,
          },
          lastEvent: room.battle.lastEvent ?? null,
        }
      : null,
    campReady: room.campReady,
    chat: room.chat,
  };
}

function initStageBattleOnRoom(room) {
  const bundle = buildBorrowBattle(room.run);
  const tracker = createBattleTracker(bundle, room.run);
  room.battle = {
    stageIdx: room.run.stageIdx,
    state: bundle.state,
    tracker: serializeBattleTracker(tracker),
    lentUids: [...bundle.lentUids],
    loanInfo: [...bundle.loanInfoByUid.entries()],
    bossUnitId: bundle.bossUnitId,
    bossUnitIds: bundle.bossUnitIds,
    undoStack: [],
    eventSeq: 0,
    lastEvent: { seq: 0, seat: 'A', summary: `第 ${room.run.stageIdx + 1} 战开始，甲方先行` },
  };
}

function finishBattleOnRoom(room, won) {
  if (!room.battle || !room.run) return;
  const tracker = deserializeBattleTracker(room.battle.tracker);
  const report = finalizeBattleReport(tracker, room.battle.state, won);
  settleBattle(room.run, report);
  room.battle = null;
  room.campReady = { A: false, B: false };
  if (room.run.phase === 'victory' || room.run.phase === 'defeat') {
    room.status = 'ended';
  }
}

function runEnemyTurnOnRoom(room) {
  if (!room.battle || !room.run) return;
  const tracker = deserializeBattleTracker(room.battle.tracker);
  let state = room.battle.state;
  let moves = 0;
  let attacks = 0;

  while (!battleOutcome(state) && state.current === 'C') {
    const guard = aiStallGuard();
    const rejected = new Set();
    const budget = { ...DEFAULT_BUDGET, maxRecruit: 0, recruited: 0, upgraded: 0 };
    let steps = 0;

    while (!battleOutcome(state) && state.current === 'C' && steps < AI_MAX_STEPS) {
      steps += 1;
      const egg = eggPlacement(state);
      if (egg && egg.cells.length > 0 && state.pendingEgg?.owner === 'C') {
        const idx = egg.cells[0];
        const act = { type: 'PLACE_EGG', x: idx % earthW(state), y: Math.floor(idx / earthW(state)) };
        const res = applyAction(state, act);
        if (!res.ok) break;
        recordBattleStep(tracker, state, res.state, act);
        state = res.state;
        continue;
      }

      const picked = aiNextCheckedAction(state, aiV3, budget, rejected);
      if (!picked || picked.type === 'END_TURN') break;
      const key = aiActionKey(picked);
      const res = applyAction(state, picked);
      if (!res.ok) {
        if (rejected.has(key)) break;
        rejected.add(key);
        continue;
      }
      rejected.clear();
      recordBattleStep(tracker, state, res.state, picked);
      state = res.state;
      if (picked.type === 'MOVE') moves += 1;
      else if (picked.type === 'ATTACK') attacks += 1;
      if (guard.note(key, aiProgressFingerprint(state))) break;
    }

    if (!battleOutcome(state) && state.current === 'C') {
      const endRes = applyAction(state, { type: 'END_TURN' });
      if (!endRes.ok) break;
      recordBattleStep(tracker, state, endRes.state, { type: 'END_TURN' });
      state = endRes.state;
    }
  }

  room.battle.state = state;
  room.battle.tracker = serializeBattleTracker(tracker);
  room.battle.undoStack = [];
  room.battle.eventSeq += 1;
  room.battle.lastEvent = {
    seq: room.battle.eventSeq,
    seat: 'C',
    summary: `敌军行动完毕（移动 ${moves} 次 · 攻击 ${attacks} 次），轮到甲方`,
  };

  const out = battleOutcome(state);
  if (out) finishBattleOnRoom(room, out === 'win');
}

function saveRoom(room, bumpRev = true) {
  const now = Date.now();
  room.updatedAt = now;
  if (bumpRev) room.rev += 1;
  writeRow(TABLE, room);
  return room;
}

function loadRoomOrThrow(rawCode) {
  const code = normalizeCode(rawCode);
  const room = readRow(TABLE, code);
  if (!room) throw httpError(404, `找不到联机房间 ${code}`);
  return room;
}

/** 清理超期未活跃的借兵还将联机房 */
export function sweepBorrowRooms(ttlMs) {
  const cutoff = Date.now() - ttlMs;
  let removed = 0;
  for (const code of allKeys(TABLE)) {
    const room = readRow(TABLE, code);
    const updated = Number(room?.updatedAt || room?.createdAt || 0);
    if (!room || updated < cutoff) {
      try {
        fs.unlinkSync(path.join(DATA_DIR, 'borrow-rooms', `${code}.json`));
        removed += 1;
      } catch {
        // ignore
      }
    }
  }
  return removed;
}

/** 主请求分派器 */
export async function borrowRoomRequest(rawCode, op, body = {}) {
  const now = Date.now();

  if (op === 'create') {
    const clientId = requireClientId(body);
    const code = genRoomCode();
    const factionA = validFaction(body.faction, FACTION_PRESETS[0].id);
    const altFaction = FACTION_PRESETS.find((f) => f.id !== factionA)?.id ?? FACTION_PRESETS[1].id;
    const room = {
      code,
      rev: 1,
      createdAt: now,
      updatedAt: now,
      status: 'lobby',
      seats: {
        A: {
          clientId,
          name: cleanName(body.name, '甲方指挥官'),
          faction: factionA,
          ready: true,
          lastSeen: now,
        },
        B: {
          clientId: null,
          name: '等待乙方加入',
          faction: altFaction,
          ready: false,
          lastSeen: 0,
        },
      },
      run: null,
      battle: null,
      campReady: { A: false, B: false },
      chat: [],
      nextChatId: 1,
    };
    writeRow(TABLE, room);
    return { seat: 'A', room: publicRoomView(room, now) };
  }

  const room = loadRoomOrThrow(rawCode);
  const clientId = requireClientId(body);

  if (op === 'join') {
    const existing = seatOf(room, clientId);
    if (existing) {
      room.seats[existing].lastSeen = now;
      if (body.name) room.seats[existing].name = cleanName(body.name, room.seats[existing].name);
      saveRoom(room, false);
      return { seat: existing, reconnected: true, room: publicRoomView(room, now) };
    }
    if (room.seats.B.clientId) {
      throw httpError(409, '该联机房间甲乙两席均已满员');
    }
    const factionB = validFaction(
      body.faction,
      FACTION_PRESETS.find((f) => f.id !== room.seats.A.faction)?.id ?? FACTION_PRESETS[1].id,
    );
    room.seats.B = {
      clientId,
      name: cleanName(body.name, '乙方指挥官'),
      faction: factionB,
      ready: true,
      lastSeen: now,
    };
    saveRoom(room, true);
    return { seat: 'B', reconnected: false, room: publicRoomView(room, now) };
  }

  const mySeat = seatOf(room, clientId);
  if (!mySeat) throw httpError(403, '你不在该联机房间内，请先加入房间');
  room.seats[mySeat].lastSeen = now;

  if (op === 'sync') {
    const clientRev = Number(body.rev ?? -1);
    saveRoom(room, false);
    if (clientRev === room.rev) {
      return { changed: false, rev: room.rev, seat: mySeat, online: onlineFlags(room, now) };
    }
    return { changed: true, rev: room.rev, seat: mySeat, online: onlineFlags(room, now), room: publicRoomView(room, now) };
  }

  if (op === 'chat') {
    const text = String(body.text ?? '').trim().slice(0, 120);
    if (!text) throw httpError(400, '消息不能为空');
    room.chat.push({
      id: room.nextChatId++,
      seat: mySeat,
      name: room.seats[mySeat].name,
      text,
      at: now,
    });
    if (room.chat.length > CHAT_LIMIT) room.chat.splice(0, room.chat.length - CHAT_LIMIT);
    saveRoom(room, true);
    return { seat: mySeat, room: publicRoomView(room, now) };
  }

  if (op === 'lobby') {
    if (room.status !== 'lobby') throw httpError(409, '房间已开战，无法修改开局大厅设置');
    if (body.faction !== undefined) {
      room.seats[mySeat].faction = validFaction(body.faction, room.seats[mySeat].faction);
    }
    if (body.name !== undefined) {
      room.seats[mySeat].name = cleanName(body.name, room.seats[mySeat].name);
    }
    if (body.ready !== undefined) {
      room.seats[mySeat].ready = Boolean(body.ready);
    }
    if (body.start === true) {
      if (mySeat !== 'A') throw httpError(403, '仅房主（甲方）可以点击出征开局');
      if (!room.seats.B.clientId) throw httpError(409, '等待乙方搭档加入房间后即可出征');
      room.run = createBorrowRun({
        controlMode: 'online',
        factionA: room.seats.A.faction,
        factionB: room.seats.B.faction,
      });
      room.status = 'playing';
      room.campReady = { A: false, B: false };
      initStageBattleOnRoom(room);
    }
    saveRoom(room, true);
    return { seat: mySeat, room: publicRoomView(room, now) };
  }

  if (op === 'action') {
    if (room.status !== 'playing' || !room.run || room.run.phase !== 'battle' || !room.battle) {
      throw httpError(409, '当前不在战斗阶段');
    }
    if (room.battle.state.current !== mySeat) {
      throw httpError(409, `现在是${room.battle.state.current === 'A' ? '甲方' : room.battle.state.current === 'B' ? '乙方' : '敌军'}回合`);
    }
    const action = body.action;
    if (!action || typeof action !== 'object' || typeof action.type !== 'string') {
      throw httpError(400, '无效的战斗动作');
    }
    const prev = room.battle.state;
    const prevTracker = room.battle.tracker;
    const res = applyAction(prev, action);
    if (!res.ok) throw httpError(400, res.reason || '动作不合法');

    const tracker = deserializeBattleTracker(prevTracker);
    recordBattleStep(tracker, prev, res.state, action);
    room.battle.state = res.state;
    room.battle.tracker = serializeBattleTracker(tracker);

    if (action.type === 'END_TURN') {
      room.battle.undoStack = [];
    } else {
      room.battle.undoStack.push({ state: prev, tracker: prevTracker });
      if (room.battle.undoStack.length > UNDO_LIMIT) room.battle.undoStack.shift();
    }

    room.battle.eventSeq += 1;
    room.battle.lastEvent = {
      seq: room.battle.eventSeq,
      seat: mySeat,
      summary:
        action.type === 'END_TURN'
          ? `${mySeat === 'A' ? '甲方' : '乙方'}结束回合`
          : action.type === 'ATTACK'
            ? `${mySeat === 'A' ? '甲方' : '乙方'}发起攻击`
            : `${mySeat === 'A' ? '甲方' : '乙方'}执行行动`,
    };

    const out = battleOutcome(room.battle.state);
    if (out) {
      finishBattleOnRoom(room, out === 'win');
    } else if (room.battle.state.current === 'C') {
      runEnemyTurnOnRoom(room);
    }

    saveRoom(room, true);
    return { seat: mySeat, room: publicRoomView(room, now) };
  }

  if (op === 'undo') {
    if (room.status !== 'playing' || !room.battle) throw httpError(409, '当前不在战斗阶段');
    if (room.battle.state.current !== mySeat) throw httpError(409, '只能在自己回合撤回');
    if (room.battle.undoStack.length === 0) throw httpError(409, '本回合没有可撤回的步骤');
    const popped = room.battle.undoStack.pop();
    room.battle.state = popped.state ?? popped;
    if (popped.tracker) room.battle.tracker = popped.tracker;
    room.battle.eventSeq += 1;
    room.battle.lastEvent = { seq: room.battle.eventSeq, seat: mySeat, summary: `${mySeat === 'A' ? '甲方' : '乙方'}撤回了一步` };
    saveRoom(room, true);
    return { seat: mySeat, room: publicRoomView(room, now) };
  }

  if (op === 'surrender') {
    if (room.status !== 'playing' || !room.battle) throw httpError(409, '当前不在战斗阶段');
    finishBattleOnRoom(room, false);
    saveRoom(room, true);
    return { seat: mySeat, room: publicRoomView(room, now) };
  }

  if (op === 'settle') {
    if (!room.run || room.run.phase !== 'settle') throw httpError(409, '当前不在还将结算阶段');
    if (body.finish === true) {
      if (!finishSettlementToCamp(room.run)) throw httpError(409, '还有归队单位未完成特性抉择');
      room.campReady = { A: false, B: false };
      saveRoom(room, true);
      return { seat: mySeat, room: publicRoomView(room, now) };
    }
    const uid = String(body.uid ?? '');
    const choice = body.choice === 'take-new' ? 'take-new' : body.choice === 'keep-old' ? 'keep-old' : null;
    if (!uid || !choice) throw httpError(400, '缺少归队单位或选择');
    const item = room.run.pendingSettlements.find((s) => s.uid === uid);
    if (!item) throw httpError(404, '找不到该归队结算项');
    if (item.owner !== mySeat) throw httpError(403, '只能由该单位的原主拍板特性抉择');
    resolveSettlementDecision(room.run, uid, choice);
    saveRoom(room, true);
    return { seat: mySeat, room: publicRoomView(room, now) };
  }

  if (op === 'camp') {
    if (!room.run || room.run.phase !== 'camp') throw httpError(409, '当前不在营火整备阶段');
    const sub = String(body.op ?? '');
    if (sub === 'draft') {
      const res = pickDraftOption(room.run, mySeat, Number(body.optionIdx));
      if (!res.ok) throw httpError(400, res.reason || '招募失败');
    } else if (sub === 'loan') {
      const uid = body.uid ? String(body.uid) : null;
      setCampLoanPick(room.run, mySeat, uid);
      room.campReady[mySeat] = false;
    } else if (sub === 'buy') {
      const res = buyShopOffer(room.run, String(body.offerId ?? ''), mySeat, body.targetUid ? String(body.targetUid) : undefined);
      if (!res.ok) throw httpError(400, res.reason || '购买失败');
    } else if (sub === 'heal') {
      const res = healAllAtCamp(room.run);
      if (!res.ok) throw httpError(400, res.reason || '医疗失败');
    } else if (sub === 'ready') {
      const wantReady = Boolean(body.ready);
      if (wantReady && !room.run.drafts[mySeat].picked) {
        throw httpError(400, '请先完成本队的战后三选一招募再锁定出发');
      }
      room.campReady[mySeat] = wantReady;
      if (room.campReady.A && room.campReady.B) {
        departFromCamp(room.run);
        room.campReady = { A: false, B: false };
        initStageBattleOnRoom(room);
      }
    } else {
      throw httpError(400, `未知营火操作：${sub}`);
    }
    saveRoom(room, true);
    return { seat: mySeat, room: publicRoomView(room, now) };
  }

  if (op === 'restart') {
    if (mySeat !== 'A') throw httpError(403, '仅房主（甲方）可以重开新局');
    room.status = 'lobby';
    room.run = null;
    room.battle = null;
    room.campReady = { A: false, B: false };
    room.seats.A.ready = true;
    room.seats.B.ready = Boolean(room.seats.B.clientId);
    saveRoom(room, true);
    return { seat: mySeat, room: publicRoomView(room, now) };
  }

  throw httpError(404, `未知操作：${op}`);
}
