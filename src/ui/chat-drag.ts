/** 每页创建一次，聊天面板首次挂载时绑定拖动事件。 */
export function createChatDrag(deps: { getChatDock: () => HTMLElement | null }) {
  /**
   * 聊天面板被拖到哪了（相对出厂位置的像素偏移）。
   *
   * 出厂位置是"钉在视口右下"，这个偏移只在它上面加一层 transform：
   * 换成 left/top 的话，每换一次窗口大小、每换一档缩放，都得重新算一遍基准。
   */
  let chatShift = { x: 0, y: 0 };
  /** 至少留这么多像素在视口里，拖到边上也还能抓回来 */
  const CHAT_EDGE = 8;

  /**
   * 让聊天面板能被拖着走。
   *
   * 为什么抓手是标题栏而不是整块面板：面板里有滚动的聊天记录和输入框，
   * 整块可拖会把"选中一句话 / 拖滚动条 / 点输入框"统统变成"挪窗口"。
   * 标题栏上没有别的功能（除了那个 ×，它被排除掉了），是唯一不妨碍任何操作的抓手。
   *
   * 位移只写 `transform`，不碰 right/bottom：出厂位置按视口右下钉着，
   * 改定位属性就得跟着视口尺寸重算，而 transform 是个与基准无关的偏移。
   * 拖动范围夹在视口里，最少留 CHAT_EDGE 个像素——不然一拖就再也抓不回来了。
   */
  function bindChatDrag(el: HTMLElement, signal?: AbortSignal): void {
    const panel = el.querySelector<HTMLElement>('.chat-panel');
    const head = el.querySelector<HTMLElement>('.chat-head');
    if (!panel || !head) return;

    /**
     * 拖动开始时的现场：指针位置、面板当时的位置、以及当时的偏移量。
     *
     * `l/t` 是**含当前偏移**的位置。用"没偏移的基准"去加位移是错的：
     * 面板已经被拖过一次之后再拖，它会被拉回基准位置重新起步，看着像"跳了一下"。
     */
    let drag: {
      id: number;
      x: number;
      y: number;
      l: number;
      t: number;
      w: number;
      h: number;
      sx: number;
      sy: number;
    } | null = null;

    const paint = (): void => {
      panel.style.transform =
        chatShift.x || chatShift.y ? `translate(${chatShift.x}px, ${chatShift.y}px)` : '';
    };

    head.addEventListener('pointerdown', (e) => {
      // 点在 × 上是要关面板，不是要拖
      if ((e.target as HTMLElement).closest('button')) return;
      if (e.pointerType === 'mouse' && e.button !== 0) return;
      const box = panel.getBoundingClientRect();
      if (box.width <= 0) return; // 还没显示出来，量不到基准
      drag = {
        id: e.pointerId,
        x: e.clientX,
        y: e.clientY,
        l: box.left,
        t: box.top,
        w: box.width,
        h: box.height,
        sx: chatShift.x,
        sy: chatShift.y,
      };
      try {
        head.setPointerCapture?.(e.pointerId);
      } catch {
        /* 指针已失效：拖不出面板边界时断一下，不影响拖动本身 */
      }
      panel.classList.add('dragging');
      // 不拦这一下，标题文字会被顺手选中，拖起来像在划词
      e.preventDefault();
    }, { signal });

    head.addEventListener('pointermove', (e) => {
      if (!drag || e.pointerId !== drag.id) return;
      const maxL = Math.max(CHAT_EDGE, window.innerWidth - drag.w - CHAT_EDGE);
      const maxT = Math.max(CHAT_EDGE, window.innerHeight - drag.h - CHAT_EDGE);
      const l = Math.min(maxL, Math.max(CHAT_EDGE, drag.l + (e.clientX - drag.x)));
      const t = Math.min(maxT, Math.max(CHAT_EDGE, drag.t + (e.clientY - drag.y)));
      chatShift = {
        x: Math.round(drag.sx + (l - drag.l)),
        y: Math.round(drag.sy + (t - drag.t)),
      };
      paint();
    }, { signal });

    const end = (e: PointerEvent): void => {
      if (!drag || e.pointerId !== drag.id) return;
      drag = null;
      panel.classList.remove('dragging');
      head.releasePointerCapture?.(e.pointerId);
    };
    head.addEventListener('pointerup', end, { signal });
    head.addEventListener('pointercancel', end, { signal });
    signal?.addEventListener('abort', () => {
      const pointer = drag?.id;
      drag = null;
      panel.classList.remove('dragging');
      if (pointer !== undefined && head.hasPointerCapture?.(pointer)) {
        head.releasePointerCapture(pointer);
      }
    }, { once: true });
  }

  /**
   * 把拖过的位置夹回视口。
   *
   * 只在"打开面板"时做一次：窗口可能在上次关掉之后被改小了，
   * 或者手机横竖屏换过，不夹一下面板就有一半在屏幕外，而且抓不回来。
   */
  function clampChatShift(chatDock = deps.getChatDock()): void {
    const panel = chatDock?.querySelector<HTMLElement>('.chat-panel');
    if (!panel || panel.hidden) return;
    if (!chatShift.x && !chatShift.y) return;
    const box = panel.getBoundingClientRect();
    if (box.width <= 0) return;
    const maxL = Math.max(CHAT_EDGE, window.innerWidth - box.width - CHAT_EDGE);
    const maxT = Math.max(CHAT_EDGE, window.innerHeight - box.height - CHAT_EDGE);
    const l = Math.min(maxL, Math.max(CHAT_EDGE, box.left));
    const t = Math.min(maxT, Math.max(CHAT_EDGE, box.top));
    const nx = Math.round(chatShift.x + (l - box.left));
    const ny = Math.round(chatShift.y + (t - box.top));
    if (nx === chatShift.x && ny === chatShift.y) return;
    chatShift = { x: nx, y: ny };
    panel.style.transform = `translate(${nx}px, ${ny}px)`;
  }

  return { bindChatDrag, clampChatShift };
}
