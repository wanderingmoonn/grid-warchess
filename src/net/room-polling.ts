import { chatLineOf, fetchChat, type ChatLine } from './chat.ts';
import { clientId } from './client-id.ts';
import { PRESENCE_BEAT_MS, syncRoomPresence } from './presence.ts';
import {
  fetchRoomUpdate, roomGone, type RoomInfo, type RoomPollTicket, type RoomRequestGate,
  type RoomSeat, type RoomSnapshot,
} from './room.ts';
import type { ChatMode } from '../storage/chat-mode.ts';

export function createRoomPolling(deps: {
  getRoom: () => RoomSeat | null;
  getRoomRevision: () => number;
  isRoomWriting: () => boolean;
  roomRequests: RoomRequestGate;
  draftInProgress: () => boolean;
  watching: () => boolean;
  getChatMode: () => ChatMode;
  getChatCursor: () => number | undefined;
  adoptOnlineInfo: (info: RoomInfo) => void;
  adoptOnlineSnapshot: (snapshot: RoomSnapshot) => void;
  acceptOnlineChat: (lines: ChatLine[], error?: string) => void;
  setWatchCount: (watchCount: number) => void;
  onlineComputerReady: () => boolean;
  runAiLoop: () => Promise<void>;
  leaveRoom: () => void;
  toast: (message: string) => void;
}, signal?: AbortSignal) {
  const {
    getRoom, getRoomRevision, isRoomWriting, roomRequests, draftInProgress, watching, getChatMode,
    getChatCursor, adoptOnlineInfo, adoptOnlineSnapshot, acceptOnlineChat, setWatchCount,
    onlineComputerReady, runAiLoop, leaveRoom, toast,
  } = deps;

  let roomTimer = 0;
  let thinking = false;
  let interrupted = false;
  let roomReading: { turnOnly: boolean; seat: RoomSeat; ticket: RoomPollTicket; done: Promise<string | null> } | null = null;
  /** 诊断用：最近一次拉到云端快照的时刻与它的 updated_at */
  let lastSnapAt = 0;
  let lastSnapUpdated = '';
  /** 诊断用：最近一次拉到的云端那一局是什么样 */
  let lastSnapHead = '';
  /** 观战人数随房间同步拉取，观战席只在到期时写心跳。 */
  let lastPresenceAt = 0;
  /** 最近一次拉到的观战人数。顶栏重画之后要靠它把数字补回去 */
  let watchCount = 0;

  function clearRoomPollTimer(): void {
    window.clearTimeout(roomTimer);
    roomTimer = 0;
  }

  function stopRoomPolling(): void {
    clearRoomPollTimer();
    thinking = interrupted = false;
    roomReading = null;
    watchCount = 0;
    setWatchCount(0);
  }

  function startRoomPolling(): void {
    if (signal?.aborted) return;
    thinking = interrupted = false;
    roomReading = null;
    lastPresenceAt = 0;
    watchCount = 0;
    setWatchCount(0);
    scheduleRoomPoll(0);
  }

  function scheduleRoomPoll(delay?: number): void {
    clearRoomPollTimer();
    if (signal?.aborted || !getRoom() || document.visibilityState !== 'visible') return;
    const beat = delay ?? (interrupted ? 3000 : thinking ? 2000 : draftInProgress() ? 1500
      : watching() || getChatMode() === 'open' ? 4000 : getChatMode() === 'muted' ? 12000 : 8000);
    roomTimer = window.setTimeout(() => void pollRoom(), beat);
  }

  async function readOnlineRoom(seat: RoomSeat, ticket: RoomPollTicket, turnOnly: boolean): Promise<string | null> {
    const canApply = () => !signal?.aborted && getRoom() === seat && roomRequests.canApply(ticket);
    try {
      const afterId = getChatCursor();
      const heartbeat = Date.now() - lastPresenceAt >= PRESENCE_BEAT_MS;
      const update = await fetchRoomUpdate(seat, getRoomRevision(), afterId, heartbeat ? clientId() : undefined, turnOnly);
      if (!canApply()) return null;

      // 滚动更新期间，旧服务端会回完整快照，聊天和人数可继续用旧接口。
      const [oldChat, oldWatchers] = await Promise.all([
        afterId !== undefined && update.messages === undefined ? fetchChat(seat, afterId) : undefined,
        heartbeat && update.watchers === undefined ? syncRoomPresence(seat) : undefined,
      ]);
      if (!canApply()) return null;

      thinking = !!update.thinking;
      interrupted = false;
      lastSnapAt = Date.now();
      lastSnapUpdated = update.updatedAt;
      lastSnapHead = `code=${update.code} turn=${update.turn} current=${update.current}`;
      if ('state' in update) adoptOnlineSnapshot(update);
      else adoptOnlineInfo(update);
      const watchers = update.watchers ?? oldWatchers;
      if (watchers !== undefined) {
        lastPresenceAt = Date.now();
        watchCount = watchers;
        setWatchCount(watchCount);
      }
      if (update.messages) acceptOnlineChat(update.messages.map(chatLineOf));
      else if (oldChat) acceptOnlineChat(oldChat.lines, oldChat.reason);
      if (!thinking && onlineComputerReady()) void runAiLoop();
      return '';
    } catch (err) {
      if (!canApply()) return null;
      const message = err instanceof Error ? err.message : '读取房间状态失败';
      if (roomGone(err)) {
        leaveRoom();
        toast(message);
        return null;
      }
      interrupted = true;
      return message;
    }
  }

  async function refreshOnlineRoom(seat: RoomSeat, manual = false): Promise<void> {
    if (signal?.aborted || getRoom() !== seat || isRoomWriting()) return;
    let read = roomReading?.seat === seat && roomRequests.isCurrent(roomReading.ticket)
      ? roomReading
      : null;
    // 手动同步不能被正在路上的等待方轻量轮询吞掉。
    if (read && (!roomRequests.canApply(read.ticket) || (manual && read.turnOnly))) {
      await read.done;
      if (!roomRequests.isCurrent(read.ticket)) return;
      return refreshOnlineRoom(seat, manual);
    }
    if (!read) {
      clearRoomPollTimer();
      const ticket = roomRequests.beginPoll();
      const turnOnly = !manual && !interrupted && !seat.spectator && !draftInProgress() && getRoomRevision() >= 0;
      const done = readOnlineRoom(seat, ticket, turnOnly).finally(() => {
        if (roomReading?.ticket !== ticket) return;
        roomReading = null;
        if (roomRequests.isCurrent(ticket)) scheduleRoomPoll();
      });
      read = roomReading = { seat, ticket, done, turnOnly };
    }
    const message = await read.done;
    if (manual && !signal?.aborted && getRoom() === seat && roomRequests.isCurrent(read.ticket) && message !== null) {
      toast(message || '已同步房间状态');
    }
  }

  async function pollRoom(): Promise<void> {
    const room = getRoom();
    if (!room || document.visibilityState !== 'visible') return;
    if (isRoomWriting()) {
      scheduleRoomPoll();
      return;
    }
    await refreshOnlineRoom(room);
  }

  signal?.addEventListener('abort', stopRoomPolling, { once: true });

  return {
    get thinking() { return thinking; },
    onRoomPending() {
      thinking = true;
      scheduleRoomPoll();
    },
    onRoomInterrupted() {
      interrupted = true;
      scheduleRoomPoll(500);
    },
    get isReading() { return roomReading !== null; },
    get lastSnapAt() { return lastSnapAt; },
    get lastSnapUpdated() { return lastSnapUpdated; },
    get lastSnapHead() { return lastSnapHead; },
    get watchCount() { return watchCount; },
    clearRoomPollTimer,
    pollRoom,
    refreshOnlineRoom,
    scheduleRoomPoll,
    startRoomPolling,
    stopRoomPolling,
  };
}
