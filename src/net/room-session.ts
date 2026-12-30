import { DEFAULT_PLAYER_NAMES } from '../core/setup.ts';
import type { Action } from '../core/types.ts';
import {
  connectRoom, loadSeat, roomConflict, roomGone, roomInterrupted, submitRoomAction,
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
  onRoomPending?: () => void;
  onRoomInterrupted?: () => void;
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

  /**
   * 2026-12-21 存档槽之后：进房间不再单独记「当前房间」——
   * 房间号与席位挂在**当前存档槽**上，刷新/重开浏览器都由 `resumeRoom()` 从槽里读到，
   * 关标签页也能第二天接着打（以前只看 sessionStorage，关掉标签页就找不回去了）。
   * 这两个旧键还偶尔会被测试或老页面写入，这里只负责照旧清掉，避免与新机制打架。
   */
  function rememberRoom(code: string | null): void {
    try {
      void code;
      localStorage.removeItem(ROOM_KEY);
      sessionStorage.removeItem(IN_ROOM_KEY);
    } catch {
      // 隐私模式无所谓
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
      // 2026-12-21 存档槽：当前槽挂着的房间（清单 warchess:slots:v1 的 current → room）优先；
      // 旧键 warchess:room-current 作为「同一标签页刷新」的老语义仍然认
      let code = '';
      let watching = false;
      try {
        const meta = JSON.parse(localStorage.getItem('warchess:slots:v1') ?? 'null') as
          { current?: number; room?: Record<string, { code?: string; spectator?: boolean }> } | null;
        const cur = typeof meta?.current === 'number' ? meta.current : 0;
        const active = meta?.room?.[String(cur)];
        code = active?.code ?? '';
        watching = active?.spectator === true;
      } catch {
        code = '';
      }
      if (!code) code = localStorage.getItem(ROOM_KEY) ?? '';
      if (!code) return false;
      const saved = loadSeat(code);
      const seat = watching && !saved?.spectator ? { code, seat: 'A', token: '', spectator: true } : saved;
      if (!seat) return false;
      setRoom(seat);
      roomRequests.invalidate();
      // 启动时槽位由 main 在调这里之前切好（见 main 的启动流程）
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
    // 槽不变：只断开房间。槽里的房间信息由调用方按需清掉。
  }

  async function writeOnline(
    submit: (seat: RoomSeat, revision: number) => Promise<RoomSnapshot | { pending: true }>,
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
      if ('pending' in snapshot) {
        deps.onRoomPending?.();
        return;
      }
      pushOkCount += 1;
      adoptOnlineSnapshot(snapshot, action);
      applied = true;
    } catch (err) {
      if (!isCurrentRoom()) return;
      roomWriting = null;
      if (roomInterrupted(err)) {
        // 连接中断不能证明提交失败。先读回权威版本，绝不重放未知结果的动作。
        toast('暂未收到确认，正在自动同步原房间，请勿重复操作。');
        deps.onRoomInterrupted?.();
        return;
      }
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
