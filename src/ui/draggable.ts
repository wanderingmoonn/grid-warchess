/**
 * 「可以拖到旁边的卡片」（2026-12-05 步 8）。
 *
 * ── 为什么要有这个 ──────────────────────────────────────────────
 *
 * 引导卡浮在棋盘底部中间，剧情卡直接挡在画面正中间——两者都会压住要看的格子和兵。
 * 玩家能拖走它，才知道下面是什么；不拖走就一直是块膏药。
 *
 * ── 三条约束（写在 `docs/DESIGN-CHAPTER-MAP-2026-12-05.md` 里，这里落实）──
 *
 * 1. **只拖卡片本体，不拖遮罩**。剧情卡外面那层 `mask` 是"挡画面"的本体，
 *    让它跟着走就等于没挡——剧情的前提是"不点不走"。
 * 2. **位置要记住**（本机 localStorage）。每一关都重新拖一次是折磨。
 * 3. **手机也能拖**：用 Pointer Events 一套代码同时覆盖鼠标 / 触摸 / 触控笔，
 *    不用再分 mouse/touch 两套。
 *
 * ── 位置怎么存 ──────────────────────────────────────────────────
 *
 * 存**相对视口右边的距离**和**相对顶部的距离**，不是绝对 `left/top`：
 * 玩家换个窗口大小、手机横竖屏转一下，按绝对坐标放回去可能就跑屏幕外了。
 * 存"离右边多远"能跟着贴边的意图走。
 */

/** 一份拖动状态：把它挂到一张卡片上 */
export interface DraggableHandle {
  /** 把最近一次位置应用到卡片上（新建卡片、切换关卡时调一次） */
  apply(): void;
  /** 卡片要被移走时解绑（避免监听器泄漏） */
  destroy(): void;
}

/**
 * 让一个元素可以被拖着走。
 *
 * @param el      要拖的元素
 * @param storageKey 位置存哪个键。同一个键的卡片共享位置（引导卡四关共用一个键，
 *                   因为它本来就是同一块地方的东西）
 * @param opts.dragFrom 只允许从这个选择器命中的子元素上开始拖。不传＝整张卡都能拖。
 *                   **默认允许整张卡拖**，但按在按钮上不算（见下）。
 */
export function makeDraggable(
  el: HTMLElement,
  storageKey: string,
  opts: { dragFrom?: string } = {},
): DraggableHandle {
  const doc = el.ownerDocument;
  const win = doc.defaultView;

  /*
   * 拖动中的状态。`null` ＝ 没在拖。
   * 记的是"按下那一刻，指针相对卡片左上角的偏移"——松手时用它换算新位置，
   * 这样拖哪里都不会让卡片跳一下（按在右下角拖，卡片就跟着右下角走）。
   */
  let drag: { pointerId: number; grabX: number; grabY: number; moved: boolean } | null = null;

  /** 把卡片摆到 (left, top)，并夹在视口内 */
  const place = (left: number, top: number): void => {
    const box = el.getBoundingClientRect();
    const margin = 8;
    const vw = win?.innerWidth ?? 0;
    const vh = win?.innerHeight ?? 0;
    /*
     * **不能拖出屏幕**：拖出去就再也点不到它了（尤其是手机，没有"把窗口拉回来"这一说）。
     * 宽高按当前盒子算；卡片比视口还宽时（手机上常见）贴住左边即可。
     */
    const maxLeft = Math.max(margin, vw - box.width - margin);
    const maxTop = Math.max(margin, vh - box.height - margin);
    const x = Math.min(Math.max(margin, left), maxLeft);
    const y = Math.min(Math.max(margin, top), maxTop);
    el.style.left = `${Math.round(x)}px`;
    el.style.top = `${Math.round(y)}px`;
    /*
     * 一旦由脚本接管位置，就必须清掉 CSS 里的居中变换和 `bottom`。
     * `transform: translateX(-50%)` 会让 left 变成"卡片中心"，
     * 算出来的位置会偏半个卡片宽——这是拖动最经典的一处错位。
     */
    el.style.transform = 'none';
    el.style.bottom = 'auto';
    el.style.right = 'auto';
  };

  /** 记下位置：存"离右边多远"和"离顶部多远" */
  const remember = (): void => {
    try {
      const box = el.getBoundingClientRect();
      const vw = win?.innerWidth ?? 0;
      const vh = win?.innerHeight ?? 0;
      win?.localStorage.setItem(
        storageKey,
        JSON.stringify({ fromRight: Math.max(0, Math.round(vw - box.right)), fromTop: Math.round(box.top), vh }),
      );
    } catch {
      /* 隐私模式存不了：这次拖了有效，刷新之后回原位。不算错 */
    }
  };

  const apply = (): void => {
    let saved: { fromRight: number; fromTop: number; vh: number } | null = null;
    try {
      const raw = win?.localStorage.getItem(storageKey);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (typeof parsed?.fromRight === 'number' && typeof parsed?.fromTop === 'number') saved = parsed;
      }
    } catch {
      saved = null;
    }
    if (!saved) return;
    const vw = win?.innerWidth ?? 0;
    const vh = win?.innerHeight ?? 0;
    /*
     * 记下的 `vh` 和现在差很多（换设备、转屏）：**直接放弃记住的位置**。
     * 硬按老坐标放，在小屏上可能整张卡都在视口外——玩家看到的是"卡片不见了"。
     */
    if (saved.vh && Math.abs(saved.vh - vh) > 120) return;
    const box = el.getBoundingClientRect();
    place(vw - saved.fromRight - box.width, saved.fromTop);
  };

  const onPointerDown = (e: PointerEvent): void => {
    if (e.button !== undefined && e.button !== 0) return; // 只认左键 / 单指
    const target = e.target as HTMLElement | null;
    /*
     * 按在**按钮或输入框**上不算拖动：按钮点击本来就该是点击。
     * 不排除的话，手指按下按钮时的轻微位移会被当成拖动，按钮就点不动了。
     */
    if (target?.closest('button, a, input, select, textarea')) return;
    if (opts.dragFrom && !target?.closest(opts.dragFrom)) return;

    const box = el.getBoundingClientRect();
    drag = { pointerId: e.pointerId, grabX: e.clientX - box.left, grabY: e.clientY - box.top, moved: false };
    /*
     * 抓住指针：手指划出卡片范围（手机上很容易）也还能继续拖。
     * 不抓的话，一移出边界拖动就断了，手感像"卡住了"。
     */
    try {
      el.setPointerCapture(e.pointerId);
    } catch {
      /* 老浏览器不支持就算了，不影响基本功能 */
    }
    el.classList.add('is-dragging');
  };

  const onPointerMove = (e: PointerEvent): void => {
    if (!drag || e.pointerId !== drag.pointerId) return;
    /*
     * 位移小于 3px 不算"开始拖"：手指按下去总会抖一下，
     * 一抖就当成拖动的话，"点一下卡片"会变得很难（尤其手机）。
     */
    if (!drag.moved) {
      const dx = Math.abs(e.clientX - (el.getBoundingClientRect().left + drag.grabX));
      const dy = Math.abs(e.clientY - (el.getBoundingClientRect().top + drag.grabY));
      if (dx < 3 && dy < 3) return;
      drag.moved = true;
    }
    place(e.clientX - drag.grabX, e.clientY - drag.grabY);
  };

  const onPointerUp = (e: PointerEvent): void => {
    if (!drag || e.pointerId !== drag.pointerId) return;
    const moved = drag.moved;
    drag = null;
    el.classList.remove('is-dragging');
    try {
      el.releasePointerCapture(e.pointerId);
    } catch {
      /* 同上 */
    }
    if (moved) {
      remember();
      onPointerUpSwallow();
    }
  };

  /*
   * 拖完之后浏览器还会派发一次 `click`。
   *
   * 引导卡不在乎（它上面没有"点空白就关"的逻辑），但**剧情卡在乎**：
   * 它外面那层遮罩有"点遮罩＝我知道了"，拖动松手正好落在遮罩上，
   * 于是"我只是想把它挪开"变成了"我确认了剧情"——卡片直接没了。
   *
   * 所以在 `click` 的捕获阶段拦一次，拦完立刻解开：
   * 只吃掉紧跟着拖动的那一下，正常的点击照样能到按钮上。
   */
  const swallowClick = (e: MouseEvent): void => {
    e.stopPropagation();
    e.preventDefault();
  };
  const onPointerUpSwallow = (): void => {
    el.addEventListener('click', swallowClick, true);
    // 0ms 之后解开：这次点击事件派发完就没用了
    win?.setTimeout(() => el.removeEventListener('click', swallowClick, true), 0);
  };

  el.style.touchAction = 'none';
  el.style.cursor = 'grab';
  el.addEventListener('pointerdown', onPointerDown);
  el.addEventListener('pointermove', onPointerMove);
  el.addEventListener('pointerup', onPointerUp);
  el.addEventListener('pointercancel', onPointerUp);

  return {
    apply,
    destroy(): void {
      el.removeEventListener('pointerdown', onPointerDown);
      el.removeEventListener('pointermove', onPointerMove);
      el.removeEventListener('pointerup', onPointerUp);
      el.removeEventListener('pointercancel', onPointerUp);
    },
  };
}

/** 清掉记住的位置（调试 / "复位"用） */
export function clearDragPosition(storageKey: string): void {
  try {
    window.localStorage.removeItem(storageKey);
  } catch {
    /* 同上 */
  }
}
