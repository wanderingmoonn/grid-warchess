import {
  getCameraPanCodes,
  isRecordingKeybinding,
  normalizeEventCode,
  subscribeKeybindings,
} from './keybindings.ts';

/**
 * 按键该不该由棋盘接管。
 *
 * 输入框、搜索框、输入法组字、弹窗打开或正在录制快捷键时一律还回去：
 * 那里按字母是输入或改键，不是移动镜头。切出窗口（blur）也要停，否则切回来地图还在自己走。
 */
function panKeysAllowed(e: KeyboardEvent): boolean {
  if (isRecordingKeybinding()) return false;
  if (e.isComposing || e.keyCode === 229) return false;
  if (e.ctrlKey || e.metaKey || e.altKey || e.shiftKey) return false;
  const t = e.target as HTMLElement | null;
  if (
    t &&
    (t instanceof HTMLInputElement ||
      t instanceof HTMLTextAreaElement ||
      t instanceof HTMLSelectElement ||
      t.isContentEditable)
  ) {
    return false;
  }
  if (document.querySelector('.modal-mask')) return false;
  return true;
}

interface BoardScrollDeps {
  boardEl: HTMLElement;
  boardScrollEl: HTMLElement;
  getBoardZoom: () => number;
  nextWheelZoom: (dir: 1 | -1) => number;
  setZoom: (zoom: number) => void;
}

/** main.ts 在棋盘 DOM 创建后调用一次。 */
export function bindBoardScrollControls(deps: BoardScrollDeps, signal?: AbortSignal): void {
  const { boardEl, boardScrollEl, getBoardZoom, nextWheelZoom, setZoom } = deps;

  /*
   * 滚轮缩放（2026-11-30）。
   *
   * 只绑在 `#board-scroll` 上。右侧卡片有独立的滚动区，事件根本不会冒到这里——
   * 这就是"滚轮在卡片上翻卡片、在棋盘上缩放"的边界，不需要额外判断位置。
   *
   * 滚轮以较小的倍率变化微调，并以**指针所指的位置**为缩放中心：
   * 放大的应该是正在看的那一格，而不是把视口从地图中心推开。
   */
  const WHEEL_STEP_PX = 50;     // 一格鼠标滚轮约 100~120；触控板要累积到这么多
  const WHEEL_IDLE_MS = 220;    // 隔这么久算新手势，别把上一次剩下的累积带过来
  let wheelAccum = 0;
  let wheelLastAt = 0;

  function wheelZoom(e: WheelEvent, boardZoom = getBoardZoom()): void {
    // 弹窗里滚轮归弹窗（面板列表、设置页的滚动）
    if (document.querySelector('.modal-mask')) return;
    // deltaMode：0=像素、1=行、2=页。触控板给像素，老式滚轮有的按行。
    const unit = e.deltaMode === 1 ? 16 : e.deltaMode === 2 ? boardScrollEl.clientHeight : 1;
    const delta = e.deltaY * unit;
    if (!delta) return;
    e.preventDefault();

    const now = e.timeStamp || performance.now();
    if (now - wheelLastAt > WHEEL_IDLE_MS) wheelAccum = 0;
    wheelLastAt = now;
    wheelAccum += delta;
    if (Math.abs(wheelAccum) < WHEEL_STEP_PX) return;
    const dir = wheelAccum < 0 ? 1 : -1; // 向上滚 = 放大
    wheelAccum = 0;

    const target = nextWheelZoom(dir);
    if (target === boardZoom) return;

    // 先记下"指针下面那一格"在内容里的比例位置，缩完再把它挪回指针下。
    const rect = boardScrollEl.getBoundingClientRect();
    const localX = e.clientX - rect.left;
    const localY = e.clientY - rect.top;
    const contentX = boardScrollEl.scrollLeft + localX - boardEl.offsetLeft;
    const contentY = boardScrollEl.scrollTop + localY - boardEl.offsetTop;
    const ratioX = contentX / Math.max(1, boardEl.offsetWidth);
    const ratioY = contentY / Math.max(1, boardEl.offsetHeight);

    setZoom(target);

    // setZoom 会把视口搬到相机中心；这里覆盖回去，保证指针下那一点不动。
    const maxLeft = Math.max(0, boardScrollEl.scrollWidth - boardScrollEl.clientWidth);
    const maxTop = Math.max(0, boardScrollEl.scrollHeight - boardScrollEl.clientHeight);
    boardScrollEl.scrollLeft = Math.min(
      maxLeft,
      Math.max(0, ratioX * boardEl.offsetWidth + boardEl.offsetLeft - localX),
    );
    boardScrollEl.scrollTop = Math.min(
      maxTop,
      Math.max(0, ratioY * boardEl.offsetHeight + boardEl.offsetTop - localY),
    );
  }

  boardScrollEl.addEventListener('wheel', wheelZoom, { passive: false, signal });

  /*
   * 镜头方向平移（默认 WASD，可在快捷键设置中自定义）。
   *
   * 走的是拖地图那套 `scrollLeft/scrollTop`：到边缘浏览器自己会夹住，
   * 整张图已经适配屏幕时滚动量本来就是 0，按了也不会动。
   * 斜俯视旋转之后仍然是屏幕方向——因为滚动条本来就是屏幕轴。
   */
  type PanDir = 'up' | 'left' | 'down' | 'right';
  const PAN_SPEED = 0.9; // px / ms ≈ 900px/s
  const panHeld = new Map<string, PanDir>();
  let panFrame = 0;
  let panLastAt = 0;

  function resolvePanDir(code: string | null): PanDir | null {
    if (!code) return null;
    const codes = getCameraPanCodes();
    if (code === codes.up) return 'up';
    if (code === codes.left) return 'left';
    if (code === codes.down) return 'down';
    if (code === codes.right) return 'right';
    return null;
  }

  /** 棋盘上是否真有可移动的余量。1× 且整图适配时没有，就别抢这四个键。 */
  function boardCanPan(): boolean {
    return (
      boardScrollEl.scrollWidth > boardScrollEl.clientWidth + 1 ||
      boardScrollEl.scrollHeight > boardScrollEl.clientHeight + 1
    );
  }

  function panTick(now: number): void {
    if (panHeld.size === 0) {
      panFrame = 0;
      panLastAt = 0;
      return;
    }
    // 标签页切回来时 now 会跳一大截，夹住避免一帧冲出半张地图
    const dt = panLastAt ? Math.min(48, now - panLastAt) : 16;
    panLastAt = now;
    const step = PAN_SPEED * dt;
    let dx = 0;
    let dy = 0;
    for (const dir of panHeld.values()) {
      if (dir === 'left') dx -= step;
      else if (dir === 'right') dx += step;
      else if (dir === 'up') dy -= step;
      else if (dir === 'down') dy += step;
    }
    if (dx) boardScrollEl.scrollLeft += dx;
    if (dy) boardScrollEl.scrollTop += dy;
    panFrame = requestAnimationFrame(panTick);
  }

  function stopPan(): void {
    panHeld.clear();
    if (panFrame) cancelAnimationFrame(panFrame);
    panFrame = 0;
    panLastAt = 0;
  }

  window.addEventListener('keydown', (e) => {
    const code = normalizeEventCode(e);
    const dir = resolvePanDir(code);
    if (!code || !dir) return;
    if (!panKeysAllowed(e)) return;
    if (!boardCanPan()) return;
    // 滚到头还在按着也要吃掉这个键：否则页面会开始滚动，镜头和页面抢着动
    e.preventDefault();
    if (panHeld.has(code)) return;
    panHeld.set(code, dir);
    if (!panFrame) {
      panLastAt = 0;
      panFrame = requestAnimationFrame(panTick);
    }
  }, { signal });

  window.addEventListener('keyup', (e) => {
    const code = normalizeEventCode(e);
    if (code) panHeld.delete(code);
    if (e.code) panHeld.delete(e.code);
  }, { signal });

  // 切出窗口、切标签页、改键：按住状态全部作废，回来不会继续跑
  const unsubKeys = subscribeKeybindings(stopPan);
  window.addEventListener('blur', stopPan, { signal });
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) stopPan();
  }, { signal });
  signal?.addEventListener('abort', () => {
    unsubKeys();
    stopPan();
  }, { once: true });
}
