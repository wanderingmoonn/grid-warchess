import type { MatchCamera } from '../storage/save.ts';
import { DEFAULT_ANGLED_CAMERA, TOP_DOWN_CAMERA, clampAngledCamera, type AngledCamera } from './angled-camera.ts';
import {
  angledBoardMarker, cellAtPoint, isDefaultAngledCamera, resetAngledBoardCamera,
  noteBoardScroll, setAngledBoardCamera, setAngledBoardHover,
} from './board.ts';
import { uiIcon } from './icons.ts';

export function boardAngleControlsHtml(): string {
  return `
    <button class="zoom-btn angle-view-toggle" data-act="board-angle" aria-pressed="false" hidden><span class="zoom-ico" data-ref="angle-ico">${uiIcon('flat')}</span><span data-label>正俯视</span></button>
    <button class="zoom-btn zoom-btn-icon angle-rot-btn" data-act="board-angle-left" title="逆时针旋转 30°" aria-label="逆时针旋转 30°" hidden>↺</button>
    <button class="zoom-btn zoom-btn-icon angle-rot-btn" data-act="board-angle-right" title="顺时针旋转 30°" aria-label="顺时针旋转 30°" hidden>↻</button>
    <button class="zoom-btn angle-reset-btn" data-act="board-angle-reset" title="恢复斜俯视默认视角（也可双击鼠标中键）" hidden>${uiIcon('reset')}<span data-label>复位</span></button>
    <span class="zoom-sep" aria-hidden="true" hidden></span>`;
}

export function createBoardRotation(deps: {
  boardEl: HTMLElement;
  boardWrapEl: HTMLElement;
  boardScrollEl: HTMLElement;
  angleHudEl: HTMLElement;
  getBoardZoom: () => number;
  getBoardSize: () => { w: number; h: number };
  boardCamera: () => Pick<MatchCamera, 'x' | 'y'>;
  centerBoardCamera: (center: Pick<MatchCamera, 'x' | 'y'>) => void;
  fitBoard: () => void;
  markBoardDirty: () => void;
  allowProjection?: () => boolean;
  rightButtonOrbit?: boolean;
  storageSuffix?: string;
  clearCombatPreview: () => void;
  clearActionFeedback: () => void;
  render: () => void;
}) {
  const {
    boardEl, boardWrapEl, boardScrollEl, angleHudEl, getBoardZoom, getBoardSize,
    boardCamera, centerBoardCamera, fitBoard, markBoardDirty, allowProjection, rightButtonOrbit = true, storageSuffix = '',
    clearCombatPreview, clearActionFeedback, render,
  } = deps;

  const ANGLED_BOARD_KEY = 'warchess:board-angle' + storageSuffix;
  const ANGLED_CAM_KEY = 'warchess:board-angle-cam' + storageSuffix;
  const orbitHint = rightButtonOrbit ? '右键或中键' : '中键';
  const isOrbitButton = (button: number) => button === 1 || (rightButtonOrbit && button === 2);
  let preferAngledBoard = (() => {
    const view = storageSuffix ? null : new URLSearchParams(location.search).get('view');
    if (view === 'angled' || view === 'flat') return view === 'angled';
    /*
     * 2026-11-29：**默认斜俯视**（用户点名）。
     *
     * 注意三条：
     *   ① 存过 `0` 的人（自己切回正俯视的）保持正俯视——默认值只影响"从没选过"的；
     *   ② `?view=flat` 仍然能强制正俯视（分享链接、排障、截图用）；
     *   ③ 存不了 localStorage（隐私模式）时也按斜俯视走，别因为一次异常掉回平面。
     */
    try {
      const saved = localStorage.getItem(ANGLED_BOARD_KEY);
      return saved === null ? true : saved === '1';
    } catch { return true; }
  })();
  let angledCam: AngledCamera = (() => {
    try {
      const raw = localStorage.getItem(ANGLED_CAM_KEY);
      if (raw) {
        const parsed = JSON.parse(raw) as Partial<AngledCamera>;
        if (typeof parsed.yaw === 'number') {
          return clampAngledCamera({ yaw: parsed.yaw, tilt: DEFAULT_ANGLED_CAMERA.tilt });
        }
      }
    } catch {}
    return { ...DEFAULT_ANGLED_CAMERA };
  })();
  let angleHudTimer = 0;
  let angleHintShown = false;

  function saveAngledPreference(): void {
    try { localStorage.setItem(ANGLED_BOARD_KEY, preferAngledBoard ? '1' : '0'); } catch {}
    if (storageSuffix) return;
    const url = new URL(location.href);
    if (url.searchParams.has('view')) {
      url.searchParams.set('view', preferAngledBoard ? 'angled' : 'flat');
      history.replaceState(history.state, '', url);
    }
  }

  function saveAngledCam(): void {
    try { localStorage.setItem(ANGLED_CAM_KEY, JSON.stringify(angledCam)); } catch {}
  }

  function showAngleHud(text: string, autoHideMs = 0): void {
    angleHudEl.textContent = text;
    angleHudEl.hidden = false;
    window.clearTimeout(angleHudTimer);
    if (autoHideMs > 0) {
      angleHudTimer = window.setTimeout(() => {
        angleHudEl.hidden = true;
      }, autoHideMs);
    }
  }

  function formatAngleHud(cam: AngledCamera): string {
    const yawDeg = Math.round((cam.yaw * 180) / Math.PI) % 360;
    return `旋转 ${yawDeg}° · ${orbitHint}拖转 360° · 双击中键复位`;
  }

  function usesAngledProjection(): boolean {
    return canUseAngledBoard() && preferAngledBoard;
  }

  function canOrbit(): boolean {
    return usesAngledProjection() && boardEl.classList.contains('has-board-canvas');
  }

  function rotateBoardAngle(deltaRad: number): void {
    if (!canOrbit()) return;
    const center = getBoardZoom() > 1 ? boardCamera() : null;
    const updated = setAngledBoardCamera(boardEl, {
      yaw: angledCam.yaw + deltaRad,
      tilt: DEFAULT_ANGLED_CAMERA.tilt,
    });
    if (updated) {
      angledCam = updated;
      saveAngledCam();
      markBoardDirty();
      fitBoard();
      if (center) centerBoardCamera(center);
      syncAngleControls();
      showAngleHud(formatAngleHud(angledCam), 1100);
    }
  }

  function syncAngleControls(): void {
    const canAngle = canUseAngledBoard();
    const angled = canOrbit();
    const angleToggle = boardWrapEl.querySelector<HTMLButtonElement>('[data-act="board-angle"]');
    const angleReset = boardWrapEl.querySelector<HTMLButtonElement>('[data-act="board-angle-reset"]');
    const angleLeft = boardWrapEl.querySelector<HTMLButtonElement>('[data-act="board-angle-left"]');
    const angleRight = boardWrapEl.querySelector<HTMLButtonElement>('[data-act="board-angle-right"]');
    const sep = boardWrapEl.querySelector<HTMLElement>('.zoom-sep');
    if (angleToggle) {
      angleToggle.hidden = !canAngle;
      const label = angleToggle.querySelector<HTMLElement>('[data-label]');
      const nextText = angled ? '斜俯视' : '正俯视';
      if (label) {
        if (label.textContent !== nextText) label.textContent = nextText;
      } else {
        angleToggle.textContent = nextText;
      }
      const ico = angleToggle.querySelector<HTMLElement>('[data-ref="angle-ico"]');
      if (ico && ico.dataset.mode !== (angled ? 'iso' : 'flat')) {
        ico.dataset.mode = angled ? 'iso' : 'flat';
        ico.innerHTML = uiIcon(angled ? 'iso' : 'flat');
      }
      angleToggle.setAttribute('aria-pressed', String(angled));
      angleToggle.title = angled
        ? `切回正俯视（按住${orbitHint}可 360° 拖转视角，双击中键复位）`
        : '切换至斜俯视（支持 360° 自由旋转视角）';
    }
    if (angleLeft) angleLeft.hidden = !angled;
    if (angleRight) angleRight.hidden = !angled;
    if (angleReset) {
      angleReset.hidden = !angled || isDefaultAngledCamera(boardEl);
    }
    if (sep) {
      sep.hidden = !canAngle;
    }
  }

  /**
   * 能不能用斜俯视。
   *
   * ── 2026-12-02 改 ──────────────────────────────────────────────────
   *
   * 原来这里有个 `getActiveBoardId() === EARTH`：**只有地球允许斜俯视**。
   * 于是切到月球或空间站时，那一整排按钮（正/斜切换、左转、右转、复位）
   * 全部被 `hidden` 掉——玩家看不到任何切换入口，也没法转视角。
   *
   * 去掉之后才和渲染层一致：`angled-board.ts` 已经改成按当前图取格子了，
   * 月球和空间站现在画得出立体感，按钮自然也该跟着出现。
   *
   * ── 又去掉 `godMode`（2026-12-02 晚，用户）────────────────────────
   *
   * 用户："上帝模式没法切视角，只能进战役模式看情况，不够迅速。"
   *
   * 上帝模式本来就是"站在外面看这一局"用的，恰恰最需要转视角——
   * 拦着它没有任何理由。留着 `tutorialOn()`：教学关的步骤是写死的，
   * 斜俯视会挡住它要指的那一格。
   */
  function canUseAngledBoard(): boolean {
    /*
     * "能不能用斜俯视"由调用方给（`allowProjection`）——2026-12-03 合并后：
     * main.ts 里那个回调我们已经改成"只排除教学关"，**不再排除月球/空间站**，
     * 也不再排除上帝模式（2026-12-02 用户实机反馈：上帝模式最需要转视角）。
     */
    return typeof window.CanvasRenderingContext2D === 'function' && (allowProjection?.() ?? true);
  }

  function resetBoardAngle(): void {
    if (!canOrbit()) return;
    const previous = boardCamera();
    angledCam = resetAngledBoardCamera(boardEl) ?? { ...DEFAULT_ANGLED_CAMERA };
    saveAngledCam();
    markBoardDirty();
    fitBoard();
    centerBoardCamera(previous);
    syncAngleControls();
    showAngleHud('已复位默认视角', 1400);
  }

  function toggleBoardAngle(): void {
    if (!canUseAngledBoard()) return;
    const viewport = boardScrollEl.getBoundingClientRect();
    const anchor = cellAtPoint(boardEl, viewport.left + boardScrollEl.clientWidth / 2, viewport.top + boardScrollEl.clientHeight / 2);
    const previous = boardCamera();
    preferAngledBoard = !preferAngledBoard;
    saveAngledPreference();
    clearCombatPreview();
    clearActionFeedback();
    markBoardDirty();
    render();
    const point = anchor && (angledBoardMarker(boardEl, anchor.x, anchor.y) ??
      [(anchor.x + 0.5) / getBoardSize().w, (anchor.y + 0.5) / getBoardSize().h]);
    centerBoardCamera(point ? { x: point[0], y: point[1] } : previous);
    if (canOrbit()) {
      if (!angleHintShown) {
        angleHintShown = true;
        showAngleHud(`斜俯视已开启 · 按住${orbitHint}可 360° 拖转，双击中键复位`, 2600);
      }
    } else {
      angleHudEl.hidden = true;
    }
  }

  function setAngledBoardPreference(next: boolean): void {
    if (preferAngledBoard !== next) {
      preferAngledBoard = next;
      saveAngledPreference();
      clearCombatPreview();
      clearActionFeedback();
      markBoardDirty();
      render();
    }
  }

  // ---------- 斜俯视 360° 水平旋转（鼠标右键或中键拖拽，按 rAF 合并连续输入） ----------
  let angleOrbit: {
    id: number;
    button: number;
    x: number;
    yaw: number;
    moved: boolean;
  } | null = null;
  let lastRightOrbitAt = -Infinity;

  /** 由 main.ts 在页面初始化时绑定一次。 */
  function bindAngleOrbit(signal?: AbortSignal): void {
    boardScrollEl.addEventListener('scroll', () => noteBoardScroll(boardEl), { passive: true, signal });
    let orbitRaf = 0;
    let pendingOrbitYaw: number | null = null;
    let lastMiddleClickAt = 0;

    function flushOrbitFrame(): void {
      orbitRaf = 0;
      if (pendingOrbitYaw === null) return;
      const targetYaw = pendingOrbitYaw;
      pendingOrbitYaw = null;
      const center = getBoardZoom() > 1 ? boardCamera() : null;
      const updated = setAngledBoardCamera(boardEl, {
        yaw: targetYaw,
        tilt: DEFAULT_ANGLED_CAMERA.tilt,
      }, angleOrbit !== null);
      if (updated) {
        angledCam = updated;
        markBoardDirty();
        fitBoard();
        if (center) centerBoardCamera(center);
        syncAngleControls();
        showAngleHud(formatAngleHud(angledCam));
      }
    }

    boardScrollEl.addEventListener('mousedown', (e) => {
      if (isOrbitButton(e.button) && canOrbit()) {
        e.preventDefault();
      }
    }, { signal });

    boardScrollEl.addEventListener('auxclick', (e) => {
      if (e.button === 1 && canOrbit()) {
        e.preventDefault();
      }
    }, { signal });

    boardScrollEl.addEventListener('contextmenu', (e) => {
      if (boardEl.contains(e.target as Node) || boardEl.classList.contains('has-board-canvas')) {
        e.preventDefault();
      }
    }, { signal });
    boardEl.addEventListener('dragstart', (event) => event.preventDefault(), { signal });

    boardScrollEl.addEventListener('pointerdown', (e) => {
      if (!isOrbitButton(e.button) || !canOrbit()) return;
      e.preventDefault();
      angleOrbit = {
        id: e.pointerId,
        button: e.button,
        x: e.clientX,
        yaw: angledCam.yaw,
        moved: false,
      };
      // setPointerCapture 在规范里允许抛 NotFoundError（指针已失效/合成事件/浏览器合成手势），
      // 不包 try 会冒到 window error 兜底 → 弹「运行时出错，页面没能启动」红条（2026-12-19 修）
      try {
        boardScrollEl.setPointerCapture?.(e.pointerId);
      } catch {
        /* 抓不住只影响拖出边界后还能继续转，旋转本身照旧 */
      }
      boardScrollEl.classList.add('orbiting');
      setAngledBoardHover(boardEl, null);
      showAngleHud(formatAngleHud(angledCam));
    }, { signal });

    boardScrollEl.addEventListener('pointermove', (e) => {
      if (!angleOrbit || e.pointerId !== angleOrbit.id) return;
      const dx = e.clientX - angleOrbit.x;
      if (!angleOrbit.moved && Math.abs(dx) < 3) return;
      angleOrbit.moved = true;
      pendingOrbitYaw = angleOrbit.yaw + dx * 0.0075;
      if (!orbitRaf) {
        orbitRaf = window.requestAnimationFrame(flushOrbitFrame);
      }
      e.preventDefault();
    }, { signal });

    const endAngleOrbit = (e: PointerEvent): void => {
      if (!angleOrbit || e.pointerId !== angleOrbit.id) return;
      const wasMoved = angleOrbit.moved;
      const btn = angleOrbit.button;
      angleOrbit = null;
      if (orbitRaf) {
        window.cancelAnimationFrame(orbitRaf);
        orbitRaf = 0;
      }
      if (pendingOrbitYaw !== null) flushOrbitFrame();
      else setAngledBoardCamera(boardEl, angledCam);
      boardScrollEl.classList.remove('orbiting');
      if (boardScrollEl.hasPointerCapture?.(e.pointerId)) {
        boardScrollEl.releasePointerCapture(e.pointerId);
      }
      if (wasMoved) {
        if (btn === 2) lastRightOrbitAt = typeof performance !== 'undefined' ? performance.now() : Date.now();
        saveAngledCam();
        showAngleHud(formatAngleHud(angledCam), 900);
      } else if (btn === 1) {
        const now = typeof performance !== 'undefined' ? performance.now() : Date.now();
        if (now - lastMiddleClickAt < 380) {
          lastMiddleClickAt = 0;
          resetBoardAngle();
        } else {
          lastMiddleClickAt = now;
          showAngleHud(`按住${orbitHint}横向拖转 360° · 双击中键复位`, 1500);
        }
      }
    };
    boardScrollEl.addEventListener('pointerup', endAngleOrbit, { signal });
    boardScrollEl.addEventListener('pointercancel', endAngleOrbit, { signal });
    boardScrollEl.addEventListener('lostpointercapture', endAngleOrbit, { signal });
    signal?.addEventListener('abort', () => {
      window.clearTimeout(angleHudTimer);
      angleHudEl.hidden = true;
      if (orbitRaf) window.cancelAnimationFrame(orbitRaf);
      orbitRaf = 0;
      pendingOrbitYaw = null;
      const pointer = angleOrbit?.id;
      if (angleOrbit) setAngledBoardCamera(boardEl, angledCam);
      angleOrbit = null;
      boardScrollEl.classList.remove('orbiting');
      if (pointer !== undefined && boardScrollEl.hasPointerCapture?.(pointer)) {
        boardScrollEl.releasePointerCapture(pointer);
      }
    }, { once: true });
  }

  return {
    get camera() { return usesAngledProjection() ? angledCam : TOP_DOWN_CAMERA; },
    get prefersAngled() { return preferAngledBoard; },
    get orbiting() { return angleOrbit !== null; },
    get justRightOrbited() {
      const now = typeof performance !== 'undefined' ? performance.now() : Date.now();
      return now - lastRightOrbitAt < 300;
    },
    bindAngleOrbit,
    canUseAngledBoard,
    resetBoardAngle,
    rotateBoardAngle,
    setAngledBoardPreference,
    syncAngleControls,
    toggleBoardAngle,
  };
}
