import { DEFAULT_PLAYER_NAMES } from '../core/setup.ts';
import type { Action } from '../core/types.ts';
import { setSaveScope } from '../storage/save.ts';
import {
  connectRoom, loadSeat, roomConflict, roomGone, submitRoomAction,
  type RoomRequestGate, type RoomRequestTicket, type RoomSeat, type RoomSnapshot,
} from './room.ts';

export function createRoomSession(deps: {
  getRoom: () => RoomSeat | null;
  getRoomRevision: () => number;
  setRoom: (seat: RoomSeat) => void;
  resetRoomRevision: () => void;
  clearRoom: () => void;
  roomRequests: RoomRequestGate;
  startRoomPolling: () => void;
  stopRoomPolling: () => void;
  refreshOnlineRoom: (seat: RoomSeat) => Promise<void>;
  applyRoom: (seat: RoomSeat, snapshot: RoomSnapshot) => void;
  adoptOnlineSnapshot: (snapshot: RoomSnapshot, action?: Action) => void;
  onlineComputerReady: () => boolean;
  runAiLoop: () => Promise<void>;
  toast: (message: string) => void;
}) {
  const {
    getRoom, getRoomRevision, setRoom, resetRoomRevision, clearRoom, roomRequests,
    startRoomPolling, stopRoomPolling, refreshOnlineRoom, applyRoom, adoptOnlineSnapshot,
    onlineComputerReady, runAiLoop, toast,
  } = deps;

  let roomWriting: RoomRequestTicket | null = null;

  /** 所有房间写入都走这层：让在途旧轮询失效，避免旧响应回滚新回合。 */
  async function withRoomWrite<T>(ticket: RoomRequestTicket, write: () => Promise<T>): Promise<T> {
    try {
      return await write();
    } finally {
      roomRequests.endWrite(ticket);
    }
  }
  /** 诊断用：进房以来成功提交过几次（?debug=1 里看） */
  let pushOkCount = 0;

  /** 记住"我现在在哪一局房间里"，刷新页面能自己回到那一局 */
  const ROOM_KEY = 'warchess:room-current';

  /** 会话级标记：这一趟会话是不是在这个房间里（关标签页即失效） */
  const IN_ROOM_KEY = 'warchess:in-room';

  function rememberRoom(code: string | null): void {
    try {
      if (code) {
        localStorage.setItem(ROOM_KEY, code);
        // 这一趟会话里是在房间中：刷新可以回房，重新打开不会
        sessionStorage.setItem(IN_ROOM_KEY, code);
      } else {
        localStorage.removeItem(ROOM_KEY);
        sessionStorage.removeItem(IN_ROOM_KEY);
      }
    } catch {
      // 隐私模式无所谓，顶多刷新之后要重新输一次代码
    }
  }

  /**
   * 刷新页面时回到上一局房间。
   *
   * 关键点：先把存档作用域切到房间槽，**再**去读草稿——
   * 否则读到的会是本机那局，把没提交的走法弄丢。
   */
  function resumeRoom(): boolean {
    if (new URLSearchParams(location.search).get('home') === '1') return false;
    try {
      const code = localStorage.getItem(ROOM_KEY);
      if (!code) return false;
      /*
       * **只有"同一标签页里刷新"才自动回房**（2026-11-19）。
       *
       * 原来只看 localStorage，于是关掉浏览器、第二天打开，人还被塞回
       * 上次那个房间和那张旧图里，看着像"一进联机就锁死在这张图"。
       * sessionStorage 在关标签页时自动清空，正好表达"这一趟会话"。
       */
      if (sessionStorage.getItem(IN_ROOM_KEY) !== code) return false;
      const seat = loadSeat(code);
      if (!seat) return false;
      setRoom(seat);
      roomRequests.invalidate();
      setSaveScope(code);
      resetRoomRevision();
      startRoomPolling();
      return true;
    } catch {
      return false;
    }
  }

  /** 只断开房间、不载入本机对局：换局或导入存档时用 */
  function detachRoom(): void {
    if (!getRoom()) return;
    roomRequests.invalidate();
    stopRoomPolling();
    clearRoom();
    roomWriting = null;
    rememberRoom(null);
    setSaveScope(null);
  }

  async function writeOnline(
    submit: (seat: RoomSeat, revision: number) => Promise<RoomSnapshot>,
    action?: Action,
  ): Promise<void> {
    const seat = getRoom();
    if (!seat || seat.spectator || getRoomRevision() < 0 || roomWriting) return;
    const ticket = roomRequests.beginWrite();
    roomWriting = ticket;
    const isCurrentRoom = () => getRoom() === seat && roomRequests.isCurrent(ticket);
    let applied = false;
    try {
      const snapshot = await withRoomWrite(ticket, () => submit(seat, getRoomRevision()));
      if (!isCurrentRoom()) return;
      roomWriting = null;
      pushOkCount += 1;
      adoptOnlineSnapshot(snapshot, action);
      applied = true;
    } catch (err) {
      if (!isCurrentRoom()) return;
      roomWriting = null;
      toast(err instanceof Error ? err.message : '这一步未确认，请刷新房间状态');
      if (roomConflict(err) || roomGone(err)) await refreshOnlineRoom(seat);
    } finally {
      if (roomWriting === ticket) roomWriting = null;
    }
    if (applied && onlineComputerReady()) {
      window.setTimeout(() => {
        if (isCurrentRoom()) void runAiLoop();
      }, 0);
    }
  }

  function sendOnlineAction(action: Action): boolean {
    const room = getRoom();
    if (!room || room.spectator || getRoomRevision() < 0 || roomWriting) return false;
    void writeOnline((seat, revision) => submitRoomAction(seat, revision, action), action);
    return true;
  }

  async function enterRoomFromUrl(code: string): Promise<void> {
    try {
      const saved = loadSeat(code);
      const joined = await connectRoom(code, saved?.spectator === true, saved);
      if (!joined) {
        toast(`没有找到房间 ${code}`);
        return;
      }
      applyRoom(joined.seat, joined.snapshot);
      toast(joined.seat.spectator ? `已进入房间 ${code} 观战` : `已进入房间 ${code}，你执${DEFAULT_PLAYER_NAMES[joined.seat.seat]}`);
    } catch (err) {
      toast(err instanceof Error ? err.message : '进入房间失败');
    }
  }

  function resetRoomWriting(): void {
    roomWriting = null;
  }

  return {
    get isWriting() { return roomWriting !== null; },
    get pushOkCount() { return pushOkCount; },
    detachRoom,
    enterRoomFromUrl,
    rememberRoom,
    resetRoomWriting,
    resumeRoom,
    sendOnlineAction,
    writeOnline,
  };
}
