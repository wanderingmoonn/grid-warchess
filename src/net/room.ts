import type { createWorkBuddyCloud } from '@tencent-ai/workbuddy-cloud-sdk';

import { restoreView, viewParts, type ViewChanges, type ViewParts } from './room-delta.ts';
import { PLAYER_ORDER } from '../core/types.ts';
import { apiPath, appChannel } from '../core/channel.ts';
import { parseRecoveryCode } from './room-recovery.ts';
import { rememberedRooms, seatStorageKey } from '../storage/room-memory.ts';
export { seatStorageKey };
import type { Action, CombatDefeats, GameState, PlayerId } from '../core/types.ts';
import type { RoomChatRow } from './chat.ts';
import { CLOUD_CONFIG } from './cloud-config.ts';
import { createLocalCloud, useLocalApi } from './local-cloud.ts';

export type Seat = PlayerId;

export interface RoomInfo {
  code: string;
  revision: number;
  turn: number;
  current: PlayerId;
  updatedAt: string;
  seats: Record<Seat, boolean>;
  playerCount: number;
  aiSeats: Seat[];
  watchable: boolean;
  deferred?: boolean;
  thinking?: boolean;
}

export interface RoomSnapshot extends RoomInfo {
  state: GameState;
  viewId?: string;
  /** 还能不能撤回（= 撤回栈非空）。旧服务端只有一个 boolean 的语义，这里保持兼容。 */
  canUndo: boolean;
  /**
   * 还能连撤几步（2027-01-02 联机撤回改成真栈：栈里有几份就是几步）。
   * 旧服务端没这个字段 → undefined，界面按"canUndo ? 1 : 0"兜底。
   */
  canUndoCount?: number;
  movePath?: Array<{ x: number; y: number }>;
  /** 只随本席提交攻击的响应返回。 */
  combatDefeats?: CombatDefeats;
  visibleByBoard?: Record<string, number[]>;
}

export type RoomUpdate = (RoomInfo | RoomSnapshot) & {
  messages?: RoomChatRow[];
  watchers?: number;
};

export interface RoomSeat {
  code: string;
  seat: Seat;
  token: string;
  spectator?: boolean;
}

let client: ReturnType<typeof createWorkBuddyCloud> | null = null;

/**
 * 云数据库句柄（联机房间和「对局报告」共用）。
 *
 * 一个客户端就够：凭据本来就是同一个应用的，多建一个只会多一份会话状态，
 * 真出问题时还更难判断是哪一份在过期。
 *
 * **异步**是因为 SDK 是动态引入的（见文件顶上那段说明）：第一次调用会多花
 * 一次拉 chunk 的时间（本地缓存后为 0），之后都走同一个 client。
 * 所有调用方本来就都在 async 函数里（发消息、拉房间、传战报），改这一处不影响别的。
 */
export async function cloudDatabase(): Promise<ReturnType<typeof createWorkBuddyCloud>['database']> {
  if (!client) {
    /*
     * 两个后端，同一套链式调用。
     *
     * 自建服务器用的是 `local-cloud.ts`（同源 /api，无凭据、无 Origin 校验）；
     * 只有在 WorkBuddy 的发布域名上才回落到云 SDK —— 那边的服务端会拿
     * endpoint 去对 Origin，换了域名就 403，所以不能反过来。
     *
     * 判断逻辑在 useLocalApi() 里，加 `?cloud=1` 可以临时切回云端对比。
     */
    if (useLocalApi()) {
      client = createLocalCloud() as unknown as ReturnType<typeof createWorkBuddyCloud>;
    } else {
      const { createWorkBuddyCloud: create } = await import('@tencent-ai/workbuddy-cloud-sdk');
      client = create({
        endpoint: CLOUD_CONFIG.endpoint,
        oauthRelayBaseUrl: CLOUD_CONFIG.oauthRelayBaseUrl,
        publishableKey: CLOUD_CONFIG.publishableKey,
      });
    }
  }
  return client.database;
}

interface DbError { code?: string; message?: string }

/**
 * "这一列不存在"。
 *
 * 用在两处：房间表的 seat_c/seat_d、战报表的 player_count——都是**后加的列**，
 * 而线上库可能还没跑迁移。认得出它，才能"少写一列先跑起来"，
 * 而不是让玩家看到一句 `column "seat_c" does not exist`。
 *
 * Postgres 是 42703 + `column "x" does not exist`；PostgREST 有时候把话放在
 * message 里（`Could not find the 'x' column of ... in the schema cache`）。
 */
export function isMissingColumn(err: DbError | null | undefined): boolean {
  const text = `${err?.code ?? ''} ${err?.message ?? ''}`;
  return /42703|column .* does not exist|could not find the '.*' column/i.test(text);
}

export function newToken(): string {
  const bytes = globalThis.crypto.getRandomValues(new Uint8Array(16));
  bytes[6] = (bytes[6]! & 15) | 64;
  bytes[8] = (bytes[8]! & 63) | 128;
  const hex = Array.from(bytes, (byte) => byte.toString(16).padStart(2, '0')).join('');
  return [hex.slice(0, 8), hex.slice(8, 12), hex.slice(12, 16), hex.slice(16, 20), hex.slice(20)].join('-');
}

/** 用户可能带着空格、小写、甚至整条链接黏进来，这里统一收拾干净 */
export function normalizeCode(raw: string): string {
  const fromUrl = raw.match(/[?&]room=([A-Z0-9]+)/i);
  const text = fromUrl?.[1] ?? raw;
  return text.replace(/[^A-Za-z0-9]/g, '').toUpperCase().slice(0, 12);
}

type RoomOperation = 'info' | 'snapshot' | 'claim' | 'action' | 'auto' | 'undo' | 'chat' | 'presence' | 'backup' | 'recover' | RoomManagement;
export type RoomManagement = 'archive' | 'restore' | 'disband';

class RoomError extends Error {
  readonly status: number;

  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

export const roomConflict = (err: unknown): boolean => err instanceof RoomError && err.status === 409;
export const roomGone = (err: unknown): boolean =>
  err instanceof RoomError && (err.status === 404 || err.status === 410 || err.status === 403);

export const roomInterrupted = (err: unknown): boolean =>
  err instanceof RoomError && (err.status === 0 || err.status >= 500);

async function request<T>(path: string, body: unknown): Promise<T> {
  if (!useLocalApi()) throw new Error('此站点未连接新版联机服务');
  try {
    const res = await fetch(apiPath(path), {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
      cache: 'no-store',
      signal: AbortSignal.timeout(25_000),
    });
    if (res.status >= 500) throw new RoomError(res.status, '联机服务暂时未响应（HTTP ' + res.status + '），请稍后重试');
    const payload = await res.json() as { data?: T; error?: string } | null;
    if (!res.ok || !payload || payload.data === undefined) {
      throw new RoomError(res.status, payload?.error ?? '无法连接新版联机服务');
    }
    return payload.data;
  } catch (err) {
    if (err instanceof RoomError) throw err;
    throw new RoomError(0, '联机请求超时或连接中断，请稍后重试');
  }
}

export function roomApi<T>(code: string, operation: RoomOperation, body: unknown = {}): Promise<T> {
  return request<T>(`/api/rooms/${encodeURIComponent(code)}/${operation}`, body);
}

export interface HostedRoom {
  code: string;
  hosted: boolean;
  archived: boolean;
  /** 服务器核实了本机的原房主凭证后才会返回。 */
  owner?: Seat;
  revision?: number;
  updatedAt?: string;
  pending?: boolean;
  deadline?: { expiresAt: number; warningAt: number; serverNow: number } | null;
}

const hostKeyName = () => 'warchess:host-key:' + appChannel();
const pendingName = () => hostKeyName() + ':pending';
const handoffName = () => hostKeyName() + ':handoff';

// 同一浏览器的多个标签页共享开房名额。锁只串行化管理操作，不挡入座、轮询或聊天。
async function withHostLock<T>(fn: () => Promise<T>): Promise<T> {
  if (globalThis.navigator?.locks) return await navigator.locks.request(hostKeyName(), fn);
  return fn();
}

function hostProfile() {
  try {
    const key = hostKeyName();
    if (!localStorage.getItem(key)) localStorage.setItem(key, newToken());
    const hostKey = localStorage.getItem(key);
    if (!hostKey) throw new Error();
    // 旧房间没有浏览器标识，用原席凭证单独核实。号码书签不会取得任何权限。
    const known = rememberedRooms(localStorage).map(({ code, token, spectator }) => ({
      code, token: spectator ? undefined : token,
    }));
    return { hostKey, known, pending: localStorage.getItem(pendingName()) ?? undefined };
  } catch {
    throw new Error('无法保存开房信息，请允许浏览器使用本地存储。仍可加入和观战。');
  }
}

function saveHostSeat(seat: RoomSeat): void {
  saveSeat(seat);
  try {
    if (loadSeat(seat.code)?.token === seat.token && localStorage.getItem(pendingName()) === seat.token) {
      localStorage.removeItem(pendingName());
    }
  } catch { /* 保留待确认记录，稍后可重试 */ }
}

export interface RoomSummary {
  rooms: HostedRoom[];
  disbanded: string[];
  total: number;
  limit: number;
  hasSpace: boolean;
}

async function roomSummary(profile: ReturnType<typeof hostProfile>): Promise<RoomSummary> {
  const result = await request<RoomSummary>('/api/rooms/mine', { ...profile, summary: true });
  if (!Array.isArray(result?.rooms) || !Array.isArray(result.disbanded)) {
    throw new Error('联机服务版本已变更，请刷新网页后再试。');
  }
  return result;
}

function recoveryInput(input: string) {
  const parsed = parseRecoveryCode(input);
  if (!parsed) throw new Error('请粘贴完整的房主恢复码，房间号和邀请链接不能用来找回。');
  if (parsed.channel !== appChannel()) throw new Error('恢复码属于另一服务器，请回到原服找回。');
  if (typeof window !== 'undefined' && window.isSecureContext === false) {
    throw new Error('备份和使用房主恢复码请打开 HTTPS 安全站点。');
  }
  return parsed;
}

export function backUpOwner(input: string): Promise<void> {
  return withHostLock(async () => {
    const { code, value } = recoveryInput(input);
    const seat = loadSeat(code);
    if (!seat?.token || seat.spectator) throw new Error('本机没有这间房的房主凭证。');
    await roomApi(code, 'backup', { token: seat.token, recovery: value });
  });
}

type Handoff = { code: string; token: string };
type FoundOwner = { code: string; owner: Seat; archived: boolean };

function finishHandoff(pending: Handoff, found: FoundOwner) {
  if (found.code !== pending.code || !PLAYER_ORDER.includes(found.owner)) throw new Error('找回结果待核对，请重新打开联机。');
  saveSeat({ code: found.code, seat: found.owner, token: pending.token });
  if (loadSeat(found.code)?.token !== pending.token) {
    throw new Error('房主权限已找回，请释放浏览器存储后再打开联机，勿清除本站数据。');
  }
  if (localStorage.getItem(handoffName()) === JSON.stringify(pending)) localStorage.removeItem(handoffName());
  return found;
}

// 恢复码只用一次。服务端已完成转移而响应丢失时，用发出前写好的本机新凭证核实结果。
async function resumeHandoff(profile: ReturnType<typeof hostProfile>): Promise<FoundOwner | null> {
  const raw = localStorage.getItem(handoffName());
  if (!raw) return null;
  let pending: Handoff;
  try { pending = JSON.parse(raw) as Handoff; } catch { return null; }
  if (typeof pending?.token !== 'string' || typeof pending.code !== 'string' || !/^[A-Z0-9]{4,12}$/.test(pending.code)) return null;
  const result = await roomSummary({ ...profile, pending: undefined, known: [{ code: pending.code, token: pending.token }] });
  const item = result.rooms.find(r => r.code === pending.code);
  return item?.owner ? finishHandoff(pending, { code: item.code, owner: item.owner, archived: item.archived }) : null;
}

export function recoverOwner(input: string): Promise<FoundOwner> {
  return withHostLock(async () => {
    const { code, value } = recoveryInput(input);
    const previous = await resumeHandoff(hostProfile());
    if (previous?.code === code) return previous;
    const profile = hostProfile();
    const saved = loadSeat(code);
    const pending = { code, token: newToken() };
    const raw = JSON.stringify(pending);
    try {
      localStorage.setItem(handoffName(), raw);
      if (localStorage.getItem(handoffName()) !== raw) throw new Error();
    } catch { throw new Error('无法保存新席位，请先允许本站使用浏览器存储。'); }
    let found: FoundOwner;
    try {
      found = await roomApi<FoundOwner>(code, 'recover', {
        hostKey: profile.hostKey, known: profile.known, previous: saved?.token, token: pending.token, recovery: value,
      });
    } catch (err) {
      if (roomInterrupted(err)) {
        const verified = await resumeHandoff(profile);
        if (verified) return verified;
        throw new Error('尚未核实找回结果，请恢复网络后重新打开联机。');
      }
      if (localStorage.getItem(handoffName()) === raw) localStorage.removeItem(handoffName());
      throw err;
    }
    return finishHandoff(pending, found);
  });
}

export function fetchHostedRooms(): Promise<RoomSummary> {
  return withHostLock(async () => {
    const original = hostProfile();
    const profile = await resumeHandoff(original) ? hostProfile() : original;
    const result = await roomSummary(profile);
    // 创建回包丢失时，用请求前保留的这一次席位凭证接回原房。
    const found = result.rooms.find(r => r.pending && r.owner);
    if (profile.pending && found?.owner) saveHostSeat({ code: found.code, seat: found.owner, token: profile.pending });
    return result;
  });
}

export function manageHostedRoom(room: HostedRoom, op: RoomManagement, confirmCode?: string): Promise<void> {
  return withHostLock(async () => {
    const seat = loadSeat(room.code);
    if (!room.owner || !seat?.token || seat.spectator || seat.seat !== room.owner) {
      throw new Error('缺少房主凭证，请在原浏览器中管理房间。');
    }
    if (room.archived === (op === 'archive')) throw new Error('房间状态有变化，请刷新后重试。');
    if (op === 'disband' && confirmCode !== room.code) throw new Error('请输入完整房间号确认永久解散。');
    try {
      await roomApi(room.code, op, {
        ...(op === 'restore' ? hostProfile() : {}),
        ...(op === 'disband' ? { confirmCode } : {}),
        token: seat.token, revision: room.revision, updatedAt: room.updatedAt,
      });
    } catch (err) {
      // 请求到达后才断线时，核实结果即可，不重发可能已经生效的操作。
      if (!roomInterrupted(err)) throw err;
      const result = await roomSummary(hostProfile()).catch(() => null);
      const confirmed = op === 'disband'
        ? result?.disbanded.includes(room.code)
        : result?.rooms.some(r => r.code === room.code && r.owner === room.owner && r.archived !== room.archived);
      if (!confirmed) throw err;
    }
    if (op === 'disband') {
      // 只忘记已经确认解散的原席位。存档槽里的本地棋局照常保留。
      try {
        if (loadSeat(room.code)?.token === seat.token) localStorage.removeItem(seatStorageKey(room.code));
      } catch { /* 服务端的作废房号仍会从列表隐藏 */ }
    }
  });
}

export async function createRoom(mode: 'standard' | 'current', state?: GameState, fog = true): Promise<{
  seat: RoomSeat;
  snapshot: RoomSnapshot;
}> {
  return withHostLock(async () => {
    const { hostKey, known, pending } = hostProfile();
    const token = pending ?? newToken();
    try {
      localStorage.setItem(pendingName(), token);
      if (localStorage.getItem(pendingName()) !== token) throw new Error();
    } catch {
      throw new Error('无法保存房主凭证，请检查本地存储或关闭其他开房页面。');
    }
    const data = await request<{ seat: Seat; snapshot: RoomSnapshot }>('/api/rooms', { hostKey, known, mode, state, token, fog });
    const seat = { code: data.snapshot.code, seat: data.seat, token };
    saveHostSeat(seat);
    return { seat, snapshot: data.snapshot };
  });
}

export async function fetchRoom(code: string, seat?: RoomSeat): Promise<RoomSnapshot | null> {
  try {
    return await roomApi<RoomSnapshot>(code, 'snapshot', { token: seat?.spectator ? undefined : seat?.token });
  } catch (err) {
    if (err instanceof RoomError && err.status === 404) return null;
    throw err;
  }
}

export function fetchRoomUpdate(
  seat: RoomSeat,
  sinceRevision: number,
  chatAfter?: number,
  presenceId?: string,
  turnOnly = false,
): Promise<RoomUpdate> {
  return roomApi(seat.code, 'snapshot', {
    token: seat.spectator ? undefined : seat.token, sinceRevision, chatAfter, presenceId,
    ...(turnOnly && !seat.spectator && sinceRevision >= 0 ? { turnOnly: true } : {}),
  });
}

export function fetchRoomInfo(code: string): Promise<RoomInfo> {
  return roomApi<RoomInfo>(code, 'info');
}

export async function connectRoom(code: string, watchOnly = false, saved?: RoomSeat | null): Promise<{
  seat: RoomSeat;
  snapshot: RoomSnapshot;
} | null> {
  let room: RoomInfo;
  try {
    room = await fetchRoomInfo(code);
  } catch (err) {
    if (err instanceof RoomError && err.status === 404) return null;
    throw err;
  }
  if (!watchOnly) {
    const remembered = saved && !saved.spectator ? saved : null;
    // 回原席只核实旧凭据。不抢空位，也不在凭据失效时悄悄降为观战。
    const token = remembered?.token ?? newToken();
    const available = remembered ? [remembered.seat] : PLAYER_ORDER.slice(0, room.playerCount);
    for (const id of available) {
      if (remembered) {
        if (remembered.code !== code || !token || !room.seats[id]) continue;
      } else if (room.seats[id] || room.aiSeats.includes(id)) continue;
      const result = await roomApi<{ result: 'ok' | 'taken'; snapshot?: RoomSnapshot }>(code, 'claim', { seat: id, token });
      if (result.result === 'ok' && result.snapshot) return { seat: { code, seat: id, token }, snapshot: result.snapshot };
    }
    if (remembered) throw new Error('无法确认原席位，已保留本机记录。请核对原浏览器，或选择「只看」。');
  }
  const snapshot = await fetchRoom(code);
  return snapshot ? { seat: { code, seat: 'A', token: rememberedWatchToken(saved), spectator: true }, snapshot } : null;
}

function rememberedWatchToken(saved?: RoomSeat | null): string {
  return saved?.spectator ? saved.token : '';
}

// 入房或换盘时在本地迁移、补全和界面改动之前记下服务端原始投影。
const bases = new WeakMap<RoomSeat, { revision: number; id: string; parts: ViewParts }>();

export function rememberRoomView(seat: RoomSeat, snapshot: RoomSnapshot): void {
  if (snapshot.viewId && !seat.spectator) {
    bases.set(seat, { revision: snapshot.revision, id: snapshot.viewId, parts: viewParts(snapshot.state) });
  } else bases.delete(seat);
}

type RoomDelta = Omit<RoomSnapshot, 'state'> & { base: string; changes: ViewChanges };

async function submitStep(seat: RoomSeat, revision: number, op: 'action' | 'undo', action?: Action): Promise<RoomSnapshot> {
  const saved = bases.get(seat);
  const base = saved?.revision === revision ? saved : undefined;
  const data = await roomApi<RoomSnapshot | RoomDelta>(seat.code, op, { token: seat.token, revision, action, base: base?.id });
  if ('state' in data) return data;
  // 写入可能已成功。增量无法应用时让原有中断恢复流程读回完整快照，不重放指令。
  try {
    const { base: from, changes, ...head } = data;
    if (base && from === base.id && head.code === seat.code && head.revision === revision + 1) {
      return { ...head, state: restoreView(base.parts, changes) };
    }
  } catch { /* 重新同步 */ }
  throw new RoomError(0, '正在同步房间视野');
}

export function submitRoomAction(seat: RoomSeat, revision: number, action: Action): Promise<RoomSnapshot> {
  return submitStep(seat, revision, 'action', action);
}

export function autoRoomTurn(seat: RoomSeat, revision: number, commander: boolean): Promise<RoomSnapshot | { pending: true }> {
  return roomApi(seat.code, 'auto', { token: seat.token, revision, commander, background: true });
}

export function undoRoomAction(seat: RoomSeat, revision: number): Promise<RoomSnapshot> {
  return submitStep(seat, revision, 'undo');
}

export interface RoomRequestTicket {
  readonly generation: symbol;
}

export interface RoomPollTicket extends RoomRequestTicket {
  poll: number;
  write: number;
}

export class RoomRequestGate {
  private generation = Symbol();
  private pollSeq = 0;
  private writeSeq = 0;
  private readonly activeWrites = new Set<RoomRequestTicket>();

  beginPoll(): RoomPollTicket {
    return { generation: this.generation, poll: ++this.pollSeq, write: this.writeSeq };
  }

  beginWrite(): RoomRequestTicket {
    const ticket = { generation: this.generation };
    this.writeSeq += 1;
    this.activeWrites.add(ticket);
    return ticket;
  }

  endWrite(ticket: RoomRequestTicket): void {
    this.activeWrites.delete(ticket);
  }

  /** 进房、退房或换房时，丢弃旧响应和旧会话的写入锁。 */
  invalidate(): void {
    this.generation = Symbol();
    this.activeWrites.clear();
  }

  isCurrent(ticket: RoomRequestTicket): boolean {
    return ticket.generation === this.generation;
  }

  canApply(ticket: RoomPollTicket): boolean {
    return (
      this.isCurrent(ticket) &&
      this.activeWrites.size === 0 &&
      ticket.poll === this.pollSeq &&
      ticket.write === this.writeSeq
    );
  }
}

export type AdoptDecision =
  | { take: false; why: 'same' | 'draft' }
  | { take: true; why: 'finished' | 'turn' };

export interface RemoteHead {
  turn: number;
  current: PlayerId;
  winner: PlayerId | null;
  /** 棋盘种子：同房换了一局但 turn/current 恰好相同时，仍能识别出来 */
  seed?: number;
}

export function adoptDecision(
  remote: RemoteHead,
  local: RemoteHead,
  seat: { seat: Seat; spectator?: boolean; draft?: boolean },
): AdoptDecision {
  if (remote.winner && !local.winner) return { take: true, why: 'finished' };
  // 房主换局可能仍然是 turn=1/current=A；seed 不同就不能再当"没变化"。
  // 这条放在 draft 前面：房间已经换局，本机旧棋盘上没提交的走法也不再有效。
  if (remote.seed !== undefined && local.seed !== undefined && remote.seed !== local.seed) {
    return { take: true, why: 'turn' };
  }
  if (seat.spectator) {
    const changed =
      remote.turn !== local.turn ||
      remote.current !== local.current ||
      !!remote.winner !== !!local.winner;
    return changed ? { take: true, why: 'turn' } : { take: false, why: 'same' };
  }
  if (seat.draft) return { take: false, why: 'draft' };
  // 回合或行动方变了就装：认输不推进回合，只换人
  if (remote.turn !== local.turn || remote.current !== local.current) {
    return { take: true, why: 'turn' };
  }
  return { take: false, why: 'same' };
}

/* ---------- 本机的席位记忆 ---------- */
/** 邀请链接和房间号都不能证明身份，原席凭据只在本机保存。 */
export function loadSeat(code: string): RoomSeat | null {
  try {
    const raw = localStorage.getItem(seatStorageKey(code));
    if (!raw) return null;
    const seat = JSON.parse(raw) as RoomSeat;
    return seat && seat.code === code && typeof seat.token === 'string' ? seat : null;
  } catch {
    return null;
  }
}

export function saveSeat(seat: RoomSeat): void {
  try {
    if (seat.spectator) {
      const previous = loadSeat(seat.code);
      if (previous && !previous.spectator && previous.token) return;
    }
    localStorage.setItem(seatStorageKey(seat.code), JSON.stringify(seat));
  } catch {
    // 隐私模式下写不进去，不影响这局本身
  }
}


/* ---------- 云端自检 ---------- */

/**
 * 自建后端的自检：只问 /api/health，不碰数据库。
 *
 * 三种失败要分开说，否则又回到"网络不通"那句废话：
 *   · 502/504 —— 网关没有及时拿到有效响应，不能据此断言进程已退出
 *   · 其它非 2xx —— 服务在，但路由/配置不对
 *   · fetch 抛错 —— 整条链路不通（DNS、防火墙、代理）
 */
async function probeLocalApi(): Promise<CloudProbe> {
  try {
    const res = await fetch(apiPath('/api/health'), { cache: 'no-store', signal: AbortSignal.timeout(8000) });
    if (res.status === 502 || res.status === 504) {
      return {
        ok: false,
        kind: 'network',
        message: '云端网关未及时收到有效响应（HTTP ' + res.status + '）。请稍后重试，无需新建房间。',
      };
    }
    if (!res.ok) {
      return { ok: false, kind: 'unknown', message: `自建后端返回 HTTP ${res.status}，路由或配置不对。` };
    }
    const body = (await res.json().catch(() => null)) as { ok?: boolean; rooms?: number } | null;
    if (!body?.ok) {
      return { ok: false, kind: 'unknown', message: '后端有响应，但不是预期的健康检查结果（可能被别的服务占了 /api）。' };
    }
    return { ok: true };
  } catch {
    return { ok: false, kind: 'network', message: '暂时连不上云端健康检查接口（/api/health），请检查网络或稍后重新自检。' };
  }
}

/**
 * 自检结果：只回答"联机这条路现在是通的吗，不通断在哪一步"。
 */
export type CloudProbe =
  | { ok: true }
  | { ok: false; kind: 'origin' | 'key' | 'table' | 'network' | 'unknown'; message: string };

export async function probeCloud(): Promise<CloudProbe> {
  if (useLocalApi()) return probeLocalApi();
  return { ok: false, kind: 'origin', message: '此站点未连接新版联机服务' };
}

/**
 * 当前页面域名和配置里的 endpoint 是否对不上。
 *
 * 对不上就是"联机必然失败"，而且报错会伪装成网络问题。所以启动时先看一眼，
 * 在控制台留一条明确的线索——不弹窗打扰，因为本机对局完全用不到云端。
 *
 * 只在**发布域名**上核对：localhost、局域网预览、jsdom 测试里的 origin
 * 本来就该和 endpoint 不同，那些环境下报这一条纯属噪音。
 */
export function originMismatch(): { actual: string; configured: string } | null {
  if (typeof location === 'undefined') return null;
  const actual = location.origin;
  // 只看云托管发出去的域名；本机跑 dev / 预览时不用管
  if (!location.hostname.endsWith('.workbuddy.host')) return null;
  const configured = new URL(CLOUD_CONFIG.endpoint).origin;
  return actual === configured ? null : { actual, configured };
}
