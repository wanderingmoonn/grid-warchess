/**
 * 聊天框的三种状态。
 *
 *   open   —— 开着，正常收发；
 *   folded —— 折叠：只留右下角那颗按钮，**对方一说话就自动展开**；
 *             这是"暂时收起来，但别错过他这句话"。
 *   muted  —— 屏蔽发言：不自动展开、不计数、不再提示；
 *             这是"这一局我不想听对面说话"，是社交选择，不是界面状态。
 *
 * 以前只有一个 `chatOpen` 布尔：关掉之后既不会自动弹，也不再有未读提示，
 * 两件不同的事被压成了同一件。
 */
export type ChatMode = 'open' | 'folded' | 'muted';
const CHAT_MODE_KEY = 'warchess:chat-mode';

export function loadChatMode(): ChatMode {
  try {
    const raw = localStorage.getItem(CHAT_MODE_KEY);
    if (raw === 'open' || raw === 'muted' || raw === 'folded') return raw;
  } catch {
    // 隐私模式读不到就用默认值
  }
  // 默认折叠：收着，但对方开口时会自己弹出来——比"默认关死"更像有人在家
  return 'folded';
}

export function saveChatMode(mode: ChatMode): void {
  try {
    localStorage.setItem(CHAT_MODE_KEY, mode);
  } catch {
    // 写不进去就只在本次会话内生效
  }
}
