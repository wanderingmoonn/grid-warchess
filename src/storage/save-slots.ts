/**
 * 存档槽：0 号自动存档 + 1~6 号手动槽。
 *
 * 为什么要有它：
 *   · 玩家打到一半想放一放、隔天接着打，以前只能「导出对局到剪贴板」——
 *     那串东西又长又怕丢，还要记得明天贴回来。槽位让「明天接着打」变成点一下。
 *   · 联机对局也存槽：槽里自带房间号与席位，第二天点开就用原来的席位回房
 *     （以服务器上的局面为准）。
 *   · 关卡模式 / 战役模式 / 联机 / 远征……都是同一个 GameState，一视同仁。
 *
 * 存哪：
 *   · 每个槽一条独立键 `warchess:slot:N`（0~6），另有清单 `warchess:slots:v1`
 *     记「当前对局在哪个槽」「谁在哪天存的」「这一槽挂在哪个房间」。
 *   · 槽的存档格式与旧单槽（`warchess:match:v1`）**完全一致**（`encodeGameState`
 *     + `saveId`），增量 / 相机键沿用原来的后缀，读档、增量、相机不用改。
 *   · 旧单槽和旧房间草稿（`warchess:match:v1:room:<CODE>`）在第一次读槽时自动
 *     挪进 1 号槽（1 号槽被占时挪进下一个空手工槽），不丢东西。
 *
 * 这个模块只管「槽 ↔ 文本」和本机存储；不碰界面、不碰游戏规则。
 */

import type { GameState, PlayerId } from '../core/types.ts';
import { previousCampaignEvent } from '../core/campaign-briefing.ts';
import { campaignTime } from '../core/campaign-time.ts';
import { campaignRuleName } from '../core/campaign-economy.ts';
import { earthW, earthH } from '../core/query.ts';
import { decodeGameState, encodeGameState } from '../core/state-file.ts';
import { writeImport } from './import-transaction.ts';
import { MATCH_KEY, fullMatchRecord, clearMatchRecord, forgetMatchCheckpoint, readMatchRecord, writeMatchRecord } from './match-record.ts';

export const SLOT_AUTO = 0;
export const SLOT_MANUAL_MAX = 6;
/** 0 号自动存档 + 1~6 号手动槽 */
export const SLOT_INDICES: readonly number[] = [0, 1, 2, 3, 4, 5, 6];

export const SLOTS_META_KEY = 'warchess:slots:v1';
export const LEGACY_ROOM_PREFIX = `${MATCH_KEY}:room:`;

export function slotStorageKey(n: number): string {
  return `${MATCH_KEY}:slot:${n}`;
}

export function slotCameraKey(n: number): string {
  return `${slotStorageKey(n)}:camera`;
}

/** 槽里的联机信息：房间号 + 我在房间里坐哪一席（观战位也算） */
export interface SlotRoomInfo {
  code: string;
  seat: PlayerId;
  spectator?: boolean;
}

/** 槽的摘要：画槽列表用（存档文本本身是完整局面） */
export interface SlotSummary {
  /** 行动序号（`state.turn`，每结束一次回合 +1） */
  turn: number;
  /** 第几轮（`state.round`，走完一圈才 +1）——列表上显示的「第 N 回合」用它 */
  round?: number;
  w: number;
  h: number;
  /** 关卡名（关卡模式）；普通对局 / 战役为 undefined */
  levelName?: string;
  campaignRule?: string;
  campaignTime?: string;
  lastEvent?: string;
  winner: PlayerId | null;
  /** 在场几方 */
  seats: number;
  fog: boolean;
}

export interface SlotRecord {
  n: number;
  /** 这个槽确实装着对局（0 号位也可能空：从没打过、或被新对局清掉后还没写入） */
  present: boolean;
  /** 只读摘要；文本读不出来（版本太旧/损坏）时 present=true 但 summary=null */
  summary: SlotSummary | null;
  /** 保存时间（毫秒时间戳） */
  savedAt: number;
  room: SlotRoomInfo | null;
  /** 玩家给这个槽起的名字 */
  name: string;
}

interface SlotsMeta {
  v: 1;
  /** 当前对局在哪个槽：自动存档写进这个槽 */
  current: number;
  savedAt: Record<string, number>;
  room: Record<string, SlotRoomInfo>;
  /** 槽号 → 玩家起的名字 */
  names: Record<string, string>;
}

function emptyMeta(): SlotsMeta {
  return { v: 1, current: SLOT_AUTO, savedAt: {}, room: {}, names: {} };
}

/** 名字最多这么长（界面输入框 maxlength 也按它来） */
export const SLOT_NAME_MAX = 20;

/** 收拾玩家输入的名字：去首尾空白、压掉换行，超长截断；返回空串表示没起名 */
export function cleanSlotName(raw: string): string {
  return raw.replace(/[\u0000-\u001f\u007f]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, SLOT_NAME_MAX);
}

function normalSlot(n: number): number | null {
  return Number.isInteger(n) && n >= SLOT_AUTO && n <= SLOT_MANUAL_MAX ? n : null;
}

function readRaw(storage: Storage, key: string): string | null {
  try {
    return storage.getItem(key);
  } catch {
    return null;
  }
}

function readMeta(storage: Storage): SlotsMeta {
  const raw = readRaw(storage, SLOTS_META_KEY);
  if (!raw) return emptyMeta();
  try {
    const parsed = JSON.parse(raw) as Partial<SlotsMeta> | null;
    const current = typeof parsed?.current === 'number' && normalSlot(parsed.current) !== null
      ? parsed.current
      : SLOT_AUTO;
    const object = (v: unknown): Record<string, never> =>
      (v && typeof v === 'object' ? v : {}) as Record<string, never>;
    return { v: 1, current, savedAt: object(parsed?.savedAt), room: object(parsed?.room), names: object(parsed?.names) };
  } catch {
    return emptyMeta();
  }
}

function writeMeta(storage: Storage, meta: SlotsMeta): void {
  try {
    storage.setItem(SLOTS_META_KEY, JSON.stringify({ ...meta, v: 1 }));
  } catch {
    // 隐私模式写不进去：不影响当前这一局，最多下次打开槽列表的数字对不上
  }
}

/** 槽文本里带的房间信息：优先看清单里记的；没有再读文本里内嵌的（导入来的文本可能自带） */
function roomFromText(text: string): SlotRoomInfo | null {
  try {
    const parsed = JSON.parse(text) as { room?: unknown };
    const r = parsed.room as Partial<SlotRoomInfo> | undefined;
    if (r && typeof r.code === 'string' && r.code.length > 0) {
      return { code: r.code, seat: r.seat ?? 'A', ...(r.spectator ? { spectator: true } : {}) };
    }
  } catch {
    // 不是 JSON：交给读档那边报错
  }
  return null;
}

function sanitizeRoom(room: SlotRoomInfo | null | undefined): SlotRoomInfo | null {
  if (!room || typeof room.code !== 'string' || room.code.length === 0) return null;
  return { code: room.code, seat: room.seat ?? 'A', ...(room.spectator ? { spectator: true } : {}) };
}

function summarize(state: GameState, room: SlotRoomInfo | null): SlotSummary {
  const seats = new Set<PlayerId>();
  for (const u of state.units ?? []) if (u.owner) seats.add(u.owner);
  for (const c of state.cities ?? []) if (c.owner) seats.add(c.owner);
  return {
    turn: state.turn,
    round: state.round ?? state.turn,
    w: earthW(state),
    h: earthH(state),
    ...(state.config?.level?.name ? { levelName: state.config.level.name } : {}),
    campaignRule: state.config && campaignRuleName(state.config),
    campaignTime: state.config && campaignTime(state),
    lastEvent: previousCampaignEvent(state, room),
    winner: state.winner ?? null,
    seats: seats.size || 2,
    fog: state.fog !== false,
  };
}

/**
 * 把一局文本（「导出对局」那一种 JSON）原样存进槽。
 * 存原文而不是重新编码：玩家粘来的文本自带版本号，读档时统一走迁移链。
 */
export function writeSlotText(storage: Storage, n: number, text: string, room: SlotRoomInfo | null = null): boolean {
  const slot = normalSlot(n);
  if (slot === null) return false;
  const state = decodeSlotText(text);
  if (!state) return false;
  const key = slotStorageKey(slot);
  const meta = readMeta(storage);
  meta.savedAt[String(slot)] = Date.now();
  const r = sanitizeRoom(room) ?? roomFromText(text);
  if (r) meta.room[String(slot)] = r;
  else delete meta.room[String(slot)];
  try {
    // 完整局面、索引和旧增量一起提交。新存档写不下时不能先删旧局最后几步。
    const ok = writeImport(storage, new Map<string, string | null>([
      [key, fullMatchRecord(state).text],
      [SLOTS_META_KEY, JSON.stringify(meta)],
      [`${key}:delta`, null],
      [slotCameraKey(slot), null],
    ]));
    if (ok) forgetMatchCheckpoint(key);
    return ok;
  } catch { return false; }
}

/** 从「导出对局」文本里读局面（warchess-match 或快照都认，与 importMatch 同一口径） */
export function decodeSlotText(text: string): GameState | null {
  try {
    const parsed = JSON.parse(text) as { kind?: string; state?: unknown };
    if (parsed.kind !== 'warchess-match' && parsed.kind !== 'snapshot') return null;
    return decodeGameState(parsed.state);
  } catch {
    return null;
  }
}

/** 槽里的 GameState（读不出来返回 null） */
export function readSlot(storage: Storage, n: number): GameState | null {
  const slot = normalSlot(n);
  if (slot === null) return null;
  try {
    return readMatchRecord(storage, slotStorageKey(slot));
  } catch {
    return null;
  }
}

export function slotInfo(storage: Storage, n: number): SlotRecord {
  const slot = normalSlot(n) ?? SLOT_AUTO;
  const meta = readMeta(storage);
  const name = typeof meta.names[String(slot)] === 'string' ? meta.names[String(slot)] : '';
  const raw = readRaw(storage, slotStorageKey(slot));
  if (raw === null) return { n: slot, present: false, summary: null, savedAt: 0, room: null, name };
  const state = readSlot(storage, slot);
  const room = sanitizeRoom(meta.room[String(slot)]) ?? roomFromText(raw);
  return {
    n: slot,
    present: true,
    summary: state ? summarize(state, room) : null,
    savedAt: typeof meta.savedAt[String(slot)] === 'number' ? meta.savedAt[String(slot)]! : 0,
    room,
    name,
  };
}

/** 给某槽起名 / 改名；传空串等于清掉名字（回到自动摘要） */
export function setSlotName(storage: Storage, n: number, raw: string): boolean {
  const slot = normalSlot(n);
  if (slot === null) return false;
  const name = cleanSlotName(raw);
  const meta = readMeta(storage);
  if (name) meta.names[String(slot)] = name;
  else delete meta.names[String(slot)];
  writeMeta(storage, meta);
  return true;
}

export function slotNameOf(storage: Storage, n: number): string {
  const meta = readMeta(storage);
  return typeof meta.names[String(n)] === 'string' ? meta.names[String(n)] : '';
}

export function listSlots(storage: Storage): SlotRecord[] {
  return SLOT_INDICES.map((n) => slotInfo(storage, n));
}

/**
 * 只提供能够直接恢复的本机局。房间依赖服务器，远征依赖对应的出勤记录。
 *
 * 2026-12-29：**当前槽（`warchess:slots:v1` 的 `current`，即自动存档 0 号）优先**。
 * 用户报「关卡中途退出后首页『继续』显示关卡第 x 回合，点了却跑到别的存档、自动存档也消失」：
 * 首页「继续」以前取的是「`savedAt` 最新的那一槽」，而自动存档的 `savedAt` 只在
 * 真正落盘（`noteSlotSaved`）时更新——如果手动槽 1~6 里有更晚保存的一局（或两边
 * 时间戳正好相同、槽号比较靠前），首页「继续」就会拿错槽（不是关卡那局），
 * 点继续还会把 `current` 改写成那一槽（`switchSaveSlot`），从此自动存档不再写 0 号
 * ——表现正是「跑到别的存档 + 关卡自动存档消失」。
 * 现在先看当前槽（`current`）：它是一局没打完的本机局就直接用它；没有/不合条件
 * 才退回按时间找。
 */
export function resumableLocalSlot(storage: Storage): { n: number; state: GameState } | null {
  /*
   * 2026-12-29 用户定：
   *   · 默认只读 **0 号自动存档**（首页「继续」= 自动存档，没有别的入口）；
   *   · 手动槽 1~6 **只能从存档槽里读**（点「继续」）——别的入口一律不许读它们。
   * 所以这里永远只检查 0 号，不再按 savedAt 去扫 1~6（那个做法让首页「继续」会变成
   * 手动槽里的某一局，点进去还把 current 改掉——就是「关卡读档跑错存档」）。
   */
  const ok = (state: GameState | null): state is GameState =>
    !!state && !state.winner && !state.config.extractZoneId && !state.lootOwner && !state.config.level?.guide;
  const info = slotInfo(storage, SLOT_AUTO);
  if (!info.present || info.room || !info.summary || info.summary.winner) return null;
  const state = readSlot(storage, SLOT_AUTO);
  return ok(state) ? { n: SLOT_AUTO, state } : null;
}

export function currentSlot(storage: Storage): number {
  return readMeta(storage).current;
}

/** 换「当前对局写进哪个槽」；不改任何已存的局面 */
export function setCurrentSlot(storage: Storage, n: number): boolean {
  const slot = normalSlot(n);
  if (slot === null) return false;
  const meta = readMeta(storage);
  meta.current = slot;
  writeMeta(storage, meta);
  return true;
}

/** 槽里的完整 GameState（给「导出到剪贴板」用：总是读得出来的版本，不带多余包装） */
export function exportTextOfSlot(storage: Storage, n: number): string | null {
  const state = readSlot(storage, n);
  return state ? slotAsExportText(state) : null;
}

export function clearSlot(storage: Storage, n: number): boolean {
  const slot = normalSlot(n);
  if (slot === null) return false;
  clearMatchRecord(storage, slotStorageKey(slot));
  try {
    storage.removeItem(slotCameraKey(slot));
  } catch {
    // 忽略
  }
  const meta = readMeta(storage);
  delete meta.savedAt[String(slot)];
  delete meta.room[String(slot)];
  delete meta.names[String(slot)];
  writeMeta(storage, meta);
  return true;
}

export function rememberSlotRoom(storage: Storage, n: number, room: SlotRoomInfo | null): void {
  const slot = normalSlot(n);
  if (slot === null) return;
  const meta = readMeta(storage);
  const r = sanitizeRoom(room);
  if (r) meta.room[String(slot)] = r;
  else delete meta.room[String(slot)];
  writeMeta(storage, meta);
}

/**
 * 自动存档写入（即时或排队）时记的保存时间 —— 只写 「哪个槽、几点、挂在哪个房间」，
 * 局面文本由 `match-record.ts` 负责写。
 */
export function noteSlotSaved(storage: Storage, n: number, savedAt: number, room: SlotRoomInfo | null): void {
  const slot = normalSlot(n);
  if (slot === null) return;
  const meta = readMeta(storage);
  meta.savedAt[String(slot)] = savedAt;
  const r = sanitizeRoom(room);
  if (r) meta.room[String(slot)] = r;
  else delete meta.room[String(slot)];
  writeMeta(storage, meta);
}

/* ---------- 旧单槽 / 旧房间草稿 → 槽 1 ---------- */

/**
 * 启动时跑一次：把老版本的单个本机槽和房间草稿搬进手工槽。
 *
 * 规则（用户 2026-12-21）：**旧存档挪到槽 1**。
 *   · `warchess:match:v1` → 槽 1（连它的增量、相机一起搬）；槽 1 已有东西
 *     （理论上不会）就找后面第一个空的手工槽。
 *   · 旧房间草稿 `warchess:match:v1:room:<CODE>`：旧版一次只记一个当前房间，
 *     把找得到的那份放进下一个空手工槽，并带上房间号。
 *   · 搬完之后删掉旧键（否则每次启动都要搬一遍）。
 * 返回是否搬过。
 */
export function migrateLegacySlots(storage: Storage, now = Date.now()): boolean {
  const legacyKeys = (): string[] => {
    const out: string[] = [];
    try {
      for (let i = 0; i < storage.length; i++) {
        const k = storage.key(i);
        if (!k) continue;
        if (k === MATCH_KEY || k.startsWith(`${MATCH_KEY}:delta`) || k.startsWith(`${MATCH_KEY}:camera`) || k.startsWith(LEGACY_ROOM_PREFIX)) {
          out.push(k);
        }
      }
    } catch {
      return [];
    }
    return out;
  };
  const keys = legacyKeys();
  if (keys.length === 0) return false;

  const freeManualSlot = (): number | null => {
    for (const n of [1, 2, 3, 4, 5, 6]) {
      if (readRaw(storage, slotStorageKey(n)) === null) return n;
    }
    return null;
  };

  let moved = false;
  const moveMain = (from: string, room: SlotRoomInfo | null, savedAt: number): boolean => {
    const target = freeManualSlot();
    if (target === null) return false;
    const raw = readRaw(storage, from);
    if (raw === null) return false;
    try {
      storage.removeItem(`${slotStorageKey(target)}:delta`);
      forgetMatchCheckpoint(slotStorageKey(target));
      storage.setItem(slotStorageKey(target), raw);
      const delta = readRaw(storage, `${from}:delta`);
      if (delta !== null) storage.setItem(`${slotStorageKey(target)}:delta`, delta);
      const camera = readRaw(storage, `${from}:camera`);
      if (camera !== null) storage.setItem(slotCameraKey(target), camera);
      const meta = readMeta(storage);
      meta.savedAt[String(target)] = savedAt;
      if (room) meta.room[String(target)] = room;
      if (from === MATCH_KEY && meta.current === SLOT_AUTO) meta.current = target;
      writeMeta(storage, meta);
      return true;
    } catch {
      return false;
    }
  };

  // ① 旧本机单槽
  if (keys.includes(MATCH_KEY)) {
    try {
      if (readMatchRecord(storage, MATCH_KEY) && moveMain(MATCH_KEY, null, now)) moved = true;
    } catch {
      // 读不出来（损坏/太老）：不搬，留着旧键
    }
  }

  // ② 旧房间草稿：只找一份（按房间号取最大无实际意义，取最近写过的那个键）
  let roomKey: string | null = null;
  let roomCode: string | null = null;
  for (const k of keys) {
    if (!k.startsWith(LEGACY_ROOM_PREFIX)) continue;
    const rest = k.slice(LEGACY_ROOM_PREFIX.length);
    if (!rest || rest.includes(':')) continue;
    roomKey = k;
    roomCode = rest;
  }
  if (roomKey && roomCode) {
    try {
      if (readMatchRecord(storage, roomKey) && moveMain(roomKey, { code: roomCode, seat: 'A' }, now)) moved = true;
    } catch {
      // 读不出来就不搬
    }
  }

  if (moved) {
    try {
      // 主键搬完后再统一清旧键；搬不走的（手工槽全满）保持原样
      for (const k of legacyKeys()) storage.removeItem(k);
      // 旧单槽搬进槽 1 之后，当前对局就是槽 1 那一局（下次「继续」直接接它）
      const meta = readMeta(storage);
      if (meta.current === SLOT_AUTO && readRaw(storage, slotStorageKey(1)) !== null) {
        meta.current = 1;
        writeMeta(storage, meta);
      }
    } catch {
      // 忽略：旧键留着也无害，下次启动发现目标槽已占就不会再搬
    }
  }
  return moved;
}

/** 打包成一条「导出对局」文本（给槽面板「导出到剪贴板」用） */
export function slotAsExportText(state: GameState): string {
  return JSON.stringify({ kind: 'warchess-match', version: 2, state: encodeGameState(state) });
}

/** 直接把一个 GameState 写进槽（存当前这局到手动槽时用） */
export function writeSlotState(
  storage: Storage,
  n: number,
  state: GameState,
  room: SlotRoomInfo | null,
  savedAt = Date.now(),
): void {
  const slot = normalSlot(n);
  if (slot === null) return;
  writeMatchRecord(storage, slotStorageKey(slot), state, { roomSnapshot: room !== null });
  const meta = readMeta(storage);
  meta.savedAt[String(slot)] = savedAt;
  const r = sanitizeRoom(room);
  if (r) meta.room[String(slot)] = r;
  else delete meta.room[String(slot)];
  writeMeta(storage, meta);
}
