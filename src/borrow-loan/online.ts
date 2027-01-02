/**
 * 「借兵还将」联机双人协战前端网络客户端。
 *
 * 通过 `apiPath('/api/borrow-rooms...')` 统一走正式服 `/` 或测试服 `/beta-xxxx`，
 * 自动附带本地 `clientId()` 实现刷新/断线后按原席位无缝重连。
 */
import { apiPath } from '../core/channel.ts';
import type { Action, GameState, PlayerId } from '../core/types.ts';
import { clientId } from '../net/client-id.ts';
import type { SerializedBattleTracker } from './battle.ts';
import type { BorrowRun, TeamId } from './types.ts';

const LAST_ROOM_KEY = 'warchess:borrow-loan:online-room:v1';

export interface BorrowSeatSnapshot {
  joined: boolean;
  name: string;
  faction: string;
  ready: boolean;
  online: boolean;
}

export interface BorrowOnlineBattleState {
  stageIdx: number;
  state: GameState;
  tracker: SerializedBattleTracker;
  lentUids: string[];
  loanInfo: Array<[string, { from: TeamId; to: TeamId }]>;
  bossUnitId: string | null;
  bossUnitIds: string[];
  canUndo: { A: boolean; B: boolean };
  lastEvent: { seq: number; seat: PlayerId; summary: string } | null;
}

export interface BorrowChatMsg {
  id: number;
  seat: TeamId;
  name: string;
  text: string;
  at: number;
}

export interface BorrowOnlineRoom {
  code: string;
  rev: number;
  status: 'lobby' | 'playing' | 'ended';
  createdAt: number;
  updatedAt: number;
  seats: { A: BorrowSeatSnapshot; B: BorrowSeatSnapshot };
  run: BorrowRun | null;
  battle: BorrowOnlineBattleState | null;
  campReady: { A: boolean; B: boolean };
  chat: BorrowChatMsg[];
}

export interface BorrowRoomReply {
  seat: TeamId;
  reconnected?: boolean;
  room: BorrowOnlineRoom;
}

export interface BorrowSyncReply {
  changed: boolean;
  rev: number;
  seat: TeamId;
  online: { A: boolean; B: boolean };
  room?: BorrowOnlineRoom;
}

async function postJson<T>(path: string, body: Record<string, unknown>): Promise<T> {
  const res = await fetch(apiPath(path), {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ clientId: clientId(), ...body }),
  });
  let payload: { data?: T; error?: string } | null = null;
  try {
    payload = (await res.json()) as { data?: T; error?: string };
  } catch {
    // non-json fallback
  }
  if (!res.ok || payload?.error) {
    throw new Error(payload?.error || `网络请求失败（HTTP ${res.status}）`);
  }
  if (payload?.data === undefined) throw new Error('服务器未返回有效数据');
  return payload.data;
}

export function rememberOnlineRoom(code: string | null): void {
  try {
    if (code) window.localStorage.setItem(LAST_ROOM_KEY, code.toUpperCase());
    else window.localStorage.removeItem(LAST_ROOM_KEY);
  } catch {
    // ignore
  }
}

export function lastOnlineRoomCode(): string | null {
  try {
    const raw = window.localStorage.getItem(LAST_ROOM_KEY)?.trim().toUpperCase();
    return raw && /^[A-Z0-9]{4,12}$/.test(raw) ? raw : null;
  } catch {
    return null;
  }
}

export function borrowInviteUrl(code: string): string {
  const url = new URL(window.location.href);
  url.search = `?borrow=${encodeURIComponent(code.toUpperCase())}`;
  url.hash = '';
  return url.toString();
}

export async function createBorrowRoom(opts: { name?: string; faction?: string } = {}): Promise<BorrowRoomReply> {
  const reply = await postJson<BorrowRoomReply>('/api/borrow-rooms', opts);
  rememberOnlineRoom(reply.room.code);
  return reply;
}

export async function joinBorrowRoom(
  code: string,
  opts: { name?: string; faction?: string } = {},
): Promise<BorrowRoomReply> {
  const clean = code.trim().toUpperCase();
  const reply = await postJson<BorrowRoomReply>(`/api/borrow-rooms/${encodeURIComponent(clean)}/join`, opts);
  rememberOnlineRoom(reply.room.code);
  return reply;
}

export async function syncBorrowRoom(code: string, rev: number): Promise<BorrowSyncReply> {
  return postJson<BorrowSyncReply>(`/api/borrow-rooms/${encodeURIComponent(code)}/sync`, { rev });
}

export async function updateBorrowLobby(
  code: string,
  patch: { faction?: string; name?: string; ready?: boolean; start?: boolean },
): Promise<BorrowRoomReply> {
  return postJson<BorrowRoomReply>(`/api/borrow-rooms/${encodeURIComponent(code)}/lobby`, patch);
}

export async function sendBorrowBattleAction(code: string, action: Action): Promise<BorrowRoomReply> {
  return postJson<BorrowRoomReply>(`/api/borrow-rooms/${encodeURIComponent(code)}/action`, { action });
}

export async function sendBorrowBattleUndo(code: string): Promise<BorrowRoomReply> {
  return postJson<BorrowRoomReply>(`/api/borrow-rooms/${encodeURIComponent(code)}/undo`, {});
}

export async function sendBorrowBattleSurrender(code: string): Promise<BorrowRoomReply> {
  return postJson<BorrowRoomReply>(`/api/borrow-rooms/${encodeURIComponent(code)}/surrender`, {});
}

export async function sendBorrowSettle(
  code: string,
  payload: { uid?: string; choice?: 'take-new' | 'keep-old'; finish?: boolean },
): Promise<BorrowRoomReply> {
  return postJson<BorrowRoomReply>(`/api/borrow-rooms/${encodeURIComponent(code)}/settle`, payload);
}

export async function sendBorrowCamp(
  code: string,
  payload:
    | { op: 'draft'; optionIdx: number }
    | { op: 'loan'; uid: string | null }
    | { op: 'buy'; offerId: string; targetUid?: string }
    | { op: 'heal' }
    | { op: 'ready'; ready: boolean },
): Promise<BorrowRoomReply> {
  return postJson<BorrowRoomReply>(`/api/borrow-rooms/${encodeURIComponent(code)}/camp`, payload);
}

export async function sendBorrowChat(code: string, text: string): Promise<BorrowRoomReply> {
  return postJson<BorrowRoomReply>(`/api/borrow-rooms/${encodeURIComponent(code)}/chat`, { text });
}

export async function restartBorrowRoom(code: string): Promise<BorrowRoomReply> {
  return postJson<BorrowRoomReply>(`/api/borrow-rooms/${encodeURIComponent(code)}/restart`, {});
}
