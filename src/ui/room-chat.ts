import {
  CHAT_MAX_LEN,
  ChatFeed,
  chatBodyLength,
  chatBodyOverflows,
  chatLinesHtml,
  shouldAutoExpand,
  sendChat,
  trimChatBody,
  type ChatLine,
  type ChatSeat,
} from '../net/chat.ts';
import type { RoomSeat } from '../net/room.ts';
import { loadChatMode, saveChatMode, type ChatMode } from '../storage/chat-mode.ts';
import { createChatDrag } from './chat-drag.ts';
import { bindChatComposer } from './chat-input.ts';

/** 由 main.ts 在页面初始化时创建一次，面板节点及监听随页面保留。 */
export function createRoomChat(deps: {
  getRoom: () => RoomSeat | null;
  getSpeakerName: () => string;
  watching: () => boolean;
  isReadingRoom: () => boolean;
  pollRoom: () => Promise<void>;
  scheduleRoomPoll: () => void;
}, signal?: AbortSignal) {
  const { getRoom, getSpeakerName, watching, isReadingRoom, pollRoom, scheduleRoomPoll } = deps;

  /**
   * 聊天只开在房间里。
   *
   * 本机对局没有"别人"可说话：双人热座是把设备递过去，AI 局是对着电脑；
   * 在这两种局里放一个永远没回应的输入框，比没有更让人困惑。
   * 观战位**有**（这正是它存在的意义之一）：看局的人也能说话，两边都看得见。
   */
  let chatMode: ChatMode = loadChatMode();
  const chatIsOpen = (): boolean => chatMode === 'open';
  /**
   * 已经收到的消息 + "拉到哪儿了"。
   *
   * 水位（`lastId`）只能由服务器返回的数据推，见 net/chat.ts 里 `ChatFeed` 的注释：
   * 以前自己发一条就把水位推到自己那条的 id，两个人几乎同时说话时，
   * 夹在中间的那条会被永久跳过——"对方说的我这边缺一句"就是这么来的。
   */
  const chatFeed = new ChatFeed();
  let chatDock: HTMLElement | null = null;
  let chatRoom: RoomSeat | null = null;
  let chatNotice = '';
  /** 收起面板时来了新消息，就在按钮上点一下——不然说完话没人知道 */
  let chatUnread = 0;
  const { bindChatDrag, clampChatShift } = createChatDrag({ getChatDock: () => chatDock });

  const chatSeat = (): ChatSeat => (watching() ? 'watch' : (getRoom()?.seat ?? 'A'));

  /** 我在这条聊天里的名字：玩家用他那一方的名字，观战就叫"观众" */

  /**
   * 聊天面板（一次建好，之后只更新里面的日志）。
   *
   * 为什么不像交接遮罩那样每次重建：里面有一个正在输入的 `<input>`。
   * 重建＝把节点换掉＝焦点丢失、光标回到开头，一边打字一边被"新消息"打断。
   * 所以壳子只建一次，`paintChat` 只改 `.chat-log` 那一块。
   */
  function ensureChatDock(): HTMLElement {
    if (chatDock) return chatDock;
    const el = document.createElement('div');
    el.className = 'chat-dock';
    el.innerHTML = `
    <button class="chat-fab" data-chat="toggle" hidden>聊天</button>
    <section class="chat-panel" hidden aria-label="房间聊天">
      <header class="chat-head" title="按住这里可以拖动面板">
        <b>房间聊天</b>
        <span class="chat-who"></span>
        <button class="chat-x chat-fold" data-chat="fold" title="折叠：收起来，对方说话时自动展开" aria-label="折叠">–</button>
        <button class="chat-x chat-mute" data-chat="mute" title="屏蔽发言：不再提示，也不自动展开" aria-label="屏蔽发言">屏蔽</button>
      </header>
      <div class="chat-banner" hidden>
        已屏蔽对方的发言 —— 新消息不会自动弹出，也不会计数。
        <button class="link-btn" data-chat="unmute" type="button">恢复</button>
      </div>
      <div class="chat-log"></div>
      <form class="chat-send">
        <input class="chat-input" type="text" maxlength="${CHAT_MAX_LEN}"
               placeholder="说点什么…（Enter 发送）" autocomplete="off" />
        <button class="btn btn-sm" type="submit">发送</button>
      </form>
      <div class="chat-note"></div>
    </section>`;
    document.body.append(el);

    el.addEventListener('click', (e) => {
      const act = (e.target as HTMLElement).closest<HTMLElement>('[data-chat]')?.dataset.chat;
      if (act === 'toggle') openChat();
      if (act === 'fold') foldChat();
      if (act === 'mute') muteChat();
      if (act === 'unmute') openChat();
    }, { signal });

    // 输入法组字的时候按 Enter 是"选词"，不是"发送"（见 ui/chat-input.ts）
    const input = el.querySelector<HTMLInputElement>('.chat-input');
    if (input) bindChatComposer(input, () => void sendChatNow(), signal);

    bindChatDrag(el, signal);

    chatDock = el;
    return el;
  }

  /** 显示 / 隐藏聊天入口。跟着 `room` 走——没房间就没有聊天这回事 */
  function renderChatDock(): void {
    if (signal?.aborted) return;
    const el = ensureChatDock();
    const fab = el.querySelector<HTMLElement>('.chat-fab')!;
    const panel = el.querySelector<HTMLElement>('.chat-panel')!;
    const room = getRoom();
    if (chatRoom !== room) {
      chatRoom = room;
      resetRoomChat();
    }
    if (!room) {
      // 退出房间：把面板收掉，记录清空——换到另一局时不该看见上一局的对话
      if (chatIsOpen()) foldChat();
    }
    fab.hidden = !room;
    panel.hidden = !(room && chatIsOpen());
    panel.classList.toggle('chat-muted', chatMode === 'muted');
    const muted = chatMode === 'muted';
    fab.classList.toggle('is-muted', muted);
    fab.classList.toggle('has-new', !muted && chatUnread > 0);
    fab.textContent = muted
      ? '聊天 · 已屏蔽'
      : chatUnread > 0
        ? `聊天 · ${chatUnread}`
        : '聊天';
    // 被屏蔽时面板里要有一句话和一个开关：否则玩家只能靠"再点一次那颗按钮"
    // 去猜自己是不是屏蔽了对方
    const banner = el.querySelector<HTMLElement>('.chat-banner');
    if (banner) banner.hidden = !muted;
  }

  /** 只重画日志那一块（壳子里的输入框不动） */
  function paintChat(): void {
    const el = ensureChatDock();
    const log = el.querySelector<HTMLElement>('.chat-log')!;
    log.innerHTML = chatLinesHtml(chatFeed.lines, chatSeat());
    // 贴在底部：新消息进来时不往上翻就等于没看见
    log.scrollTop = log.scrollHeight;
    const who = el.querySelector<HTMLElement>('.chat-who');
    if (who) {
      const room = getRoom();
      who.textContent = room
        ? `${(watching() ? '观众' : getSpeakerName())} · 房间 ${room.code}${watching() ? '（观战）' : ''}`
        : '';
    }
    const note = el.querySelector<HTMLElement>('.chat-note');
    if (note) note.textContent = chatNotice;
  }

  function openChat(): void {
    if (!getRoom()) return;
    chatMode = 'open';
    saveChatMode(chatMode);
    chatUnread = 0;
    renderChatDock();
    paintChat();
    // 上次拖到的位置可能已经不在视口里（换过窗口、转过屏幕），先夹回来
    clampChatShift();
    chatDock?.querySelector<HTMLInputElement>('.chat-input')?.focus({ preventScroll: true });
    void pollRoom();
  }

  /**
   * 折叠：面板收起来，但**继续拉消息**。
   *
   * 和"屏蔽"的关键差别就在这里——折叠期间必须还在轮询，否则对面说了话，
   * 我们根本不会知道，也就不可能"自动展开"。轮询停不停是这两种模式的分水岭。
   */
  function foldChat(): void {
    chatMode = 'folded';
    saveChatMode(chatMode);
    chatUnread = 0;
    renderChatDock();
    if (getRoom() && !isReadingRoom()) scheduleRoomPoll();
  }

  /** 屏蔽发言：停掉轮询、清掉未读，面板也不弹 */
  function muteChat(): void {
    chatMode = 'muted';
    saveChatMode(chatMode);
    chatUnread = 0;
    if (getRoom() && !isReadingRoom()) scheduleRoomPoll();
    renderChatDock();
  }

  function acceptOnlineChat(lines: ChatLine[], error?: string): void {
    if (signal?.aborted || !getRoom() || chatMode === 'muted') return;
    if (error) {
      if (error !== chatNotice) {
        chatNotice = error;
        paintChat();
      }
      return;
    }
    if (lines.length === 0) {
      if (chatNotice) {
        chatNotice = '';
        paintChat();
      }
      return;
    }
    // 水位由这一页推（见 ChatFeed.accept）；这里是唯一推进它的地方
    const fresh = chatFeed.accept(lines);
    if (!chatIsOpen()) {
      // 折叠时：只有**对方**开口才自动展开。自己刚发出去那条（乐观显示）
      // 也会从服务器拉回来，拿它触发展开就等于"我说话把我自己的面板弹开"。
      const mine = chatSeat();
      const foeSpoke = shouldAutoExpand(chatMode, fresh, mine);
      chatUnread += fresh.length;
      renderChatDock();
      if (foeSpoke) {
        openChat();
        // 自动展开时给一句话，解释"它为什么自己弹开了"
        chatNotice = '对方刚发来一条消息，已为你展开';
        paintChat();
        return;
      }
    }
    paintChat();
  }

  async function sendChatNow(): Promise<void> {
    const seat = getRoom();
    if (!seat) return;
    const input = chatDock?.querySelector<HTMLInputElement>('.chat-input');
    const raw = input?.value ?? '';
    // 先问一句"会不会被截"：`maxlength` 是输入框自己在拦，输入法和某些粘贴
    // 并不总是听话。真超了就不发、把字留在框里——让对面收到半句比拒发更糟。
    if (chatBodyOverflows(raw)) {
      chatNotice = `太长了，最多 ${CHAT_MAX_LEN} 字（现在 ${chatBodyLength(raw)} 字）。拆成两条发吧，字还留在框里。`;
      paintChat();
      input?.focus();
      return;
    }
    const body = trimChatBody(raw);
    if (!body) {
      input?.focus();
      return;
    }
    if (input) input.value = '';
    const res = await sendChat(seat, body);
    if (signal?.aborted || getRoom() !== seat) return;
    if (!res.ok) {
      // 发失败就把字还回去：重打一遍是最气人的一种失败
      if (input && !input.value) input.value = body;
      chatNotice = res.reason ?? '没发出去';
      paintChat();
      return;
    }
    chatNotice = '';
    if (res.line) {
      // 自己这条先显示出来。注意 `adopt` **不推水位**：见 ChatFeed 的注释，
      // 推了就会跳过别人夹在中间发的那条。
      chatFeed.adopt(res.line);
      chatUnread = 0;
      paintChat();
      // 顺手补一次增量：自己这条的 id 之前可能还有别人刚发的消息
      void pollRoom();
    } else {
      // 云端没回那一行：立刻增量取一次，别让人对着空白等
      await pollRoom();
      if (!signal?.aborted && getRoom() === seat) paintChat();
    }
  }

  function resetRoomChat(): void {
    chatFeed.reset();
    chatNotice = '';
    chatUnread = 0;
    const input = chatDock?.querySelector<HTMLInputElement>('.chat-input');
    if (input) input.value = '';
    if (chatDock && !signal?.aborted) paintChat();
  }

  return {
    get mode() { return chatMode; },
    get cursor() { return chatMode === 'muted' ? undefined : chatFeed.lastId; },
    acceptOnlineChat,
    renderChatDock,
  };
}
