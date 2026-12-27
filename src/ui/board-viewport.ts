import { boardIdOf, boardOf, EARTH, hasBoard } from '../core/board.ts';
import type { BoardId, GameState, PlayerId, Unit } from '../core/types.ts';
import { shouldShowMinimap } from './minimap.ts';
import type { MatchCamera } from '../storage/save.ts';
import { angledCenterCellWidth, computePerspectiveMetrics, type AngledCamera } from './angled-camera.ts';
import { angledBoardMarker, BOARD_PAD, fitBoardBox } from './board.ts';

/**
 * 屏幕上**单格最大宽度**（CSS 像素）。放大上限就是拿它除以"1× 时的格子宽度"。
 *
 * 112 → **224**（2026-12-13 用户：「实机中缩放的大小上限有些不够，
 * 我有时候想要看细节但是放大到最大也不行」）。
 *
 * 这个数直接决定"能不能看清一个兵的骨头缝"。原来 112 时，
 * 一格里的单位美术大约 40~50 像素高，再小的细节（影主的竖瞳、骸骨的骨缝）
 * 就糊在一起了——排查美术问题时特别难受。
 *
 * 224 是翻倍：单格 224 px 时，一个单位大约 90~100 像素高，
 * 已经足够看清单个部件。
 *
 * ⚠️ 不要无脑往上加：这个值是**上限**，只有在玩家手动放大时才会用到，
 * 平时（1×）完全是原来的尺寸，所以不影响性能。但如果加到 400+，
 * 单个兵会撑满半个屏幕，反而看不出"它在棋盘上的位置"。
 */
const MAX_CELL_WIDTH = 224;
const WHEEL_ZOOM_FACTOR = 1.12;
const STANDARD_ZOOM_STEPS = [1, 1.5, 2, 3, 4, 5];

function zoomStepsFor(limit: number): number[] {
  const steps = STANDARD_ZOOM_STEPS.filter((step) => step < limit);
  for (let step = 7.5; step < limit; step *= 1.5) steps.push(step);
  steps.push(limit);
  return steps;
}

/** 页面启动时仅调用一次返回的 watchBoardResize。 */
export function createBoardViewport(deps: {
  appEl: HTMLElement;
  boardEl: HTMLElement;
  boardLayoutEl: HTMLElement;
  boardWrapEl: HTMLElement;
  boardScrollEl: HTMLElement;
  topbarEl: HTMLElement;
  commanderEl: HTMLElement;
  getState: () => GameState;
  getActiveBoardId: () => BoardId;
  getAngledCamera: () => AngledCamera;
  setActiveBoardId: (id: BoardId) => void;
  /**
   * 把某张图建出来（2026-12-04 步 3b）。
   *
   * 读档恢复相机时会直接 `setActiveBoardId(camera.board)`——那张图可能还没建
   * （懒创建）。不先建的话，渲染会拿到地球的格子表，玩家看到"标题是月球、
   * 画的是地球"。
   */
  ensureBoard: (id: BoardId) => void;
  resetBoardView: () => void;
  syncTopbarScroll: () => void;
  spectating: () => boolean;
  me: () => PlayerId | null;
  render: () => void;
}) {
  const {
    appEl, boardEl, boardLayoutEl, boardWrapEl, boardScrollEl, topbarEl, commanderEl,
    getState, getActiveBoardId, getAngledCamera, setActiveBoardId, ensureBoard, resetBoardView,
    syncTopbarScroll, spectating, me, render,
  } = deps;

  // 视口完成布局后，按当前格宽确定最大档位。
  let maxZoom = 1;
  let zoomSteps = zoomStepsFor(maxZoom);
  let boardZoom = 1;

  /**
   * 每张图各自的相机（缩放档 + 视口中心）。
   *
   * 切图要还原相机：32×32 的地球放大到中间看战场，切到 7×7 的空间站再切回来，
   * 如果回到左上角，玩家得重新拖一遍——多图玩法里这个动作一天要做几十次。
   */
  const boardCameras = new Map<BoardId, MatchCamera>();
  /**
   * 上一次 `fitBoard()` 用的是哪一档。
   *
   * 这是"我想要的档位"和"屏幕上真的写进去的档位"之间的对账单。
   * 两者对不上就说明 DOM 落后了——不管 `boardDirty` 是谁忘了打上，
   * 下一帧都会重新量一次。玩家报的"放大之后缩不回去、而且一直缩不回去"，
   * 本质上就是这两个值悄悄分家了，却没人负责把它们捏回去。
   */
  let lastFitZoom = 0;
  /**
   * 1× 时棋盘外框的尺寸（CSS 像素），包含固定边距。
   *
   * 是**两个**数而不是一个边长：地图允许长宽不等（12×10 / 8×40），
   * 写成一个边长就等于宣布"棋盘必须是正方形"，那会把格子压成长方形。
   * 见 `ui/board.ts` 的 `fitBoardBox()`。
   */
  let baseBoardW = 0;
  let baseBoardH = 0;

  /**
   * 棋盘尺寸还有效吗。
   *
   * `fitBoard()` 要读 `offsetWidth` / `offsetHeight` / 计算样式，再写 `style`。
   * 读-写这一对放在渲染流水线的末尾，在真机上就是一次**强制同步布局**：
   * 刚写完一千个格子的样式，浏览器为了回答"容器多宽"必须先把这一切算完。
   * 而棋盘尺寸一年也变不了几次——窗口改大小、缩放换档、参谋部栏展开/收起，
   * 就这三件事。所以默认不量：由 ResizeObserver 在真变了的时候把它标脏。
   *
   * 没有 ResizeObserver 的宿主（jsdom、很老的浏览器）量不到这些变化，
   * 就老老实实每帧都量——那是从前的行为，慢一点，但不会算错。
   */
  let boardDirty = true;
  const canWatchResize = typeof ResizeObserver === 'function';

  /**
   * 把棋盘压进容器。
   *
   * 为什么要用 JS 量而不是交给 CSS：
   *   · calc(100dvh - 108px) 把"顶栏多高"写死了，后来加参谋部栏就顶穿容器；
   *   · 容器查询（100cqh）在不支持的客户端上整条声明失效，棋盘退回 100% 宽，
   *     容器比它矮时就裁掉最后一两行——就是"只能看到 11 行"那个现象。
   * 量一次写像素，就不存在"支持不支持"的问题了。
   *
   * 量的是"容器宽"和"视口高减去实际工具栏高度"：
   * 容器高度在窄屏下是由内容撑出来的，直接量它自己会绕成环
   * （棋盘变高 → 容器变高 → 棋盘更高）。
   *
   * 宽度用 offsetWidth 而不是 clientWidth：放大之后容器会长出滚动条，
   * clientWidth 会跟着少掉一条滚动条的宽度，于是"放大→基准变小→格子变小"，
   * 每帧都在抖。offsetWidth 含滚动条，数字是稳的。
   */
  function fitBoard(): void {
    const zoomedLayout = boardZoom > 1;
    const board = boardOf(getState(), getActiveBoardId());
    // 正俯视没有透视留白。大图还要容纳战术图，适应档和放大档都把常驻工具放在可点击区之外。
    const dockAtFit = getAngledCamera().topDown || shouldShowMinimap(board.w, board.h);
    boardLayoutEl.classList.toggle('board-docked', !!dockAtFit || zoomedLayout);
    boardLayoutEl.classList.toggle('board-zoomed', zoomedLayout);
    const width = boardWrapEl.offsetWidth;
    if (width <= 0) return;

    const headerH = topbarEl.parentElement?.offsetHeight || topbarEl.offsetHeight;
    const chrome = headerH + (commanderEl.hidden ? 0 : commanderEl.offsetHeight);
    /*
     * 把"顶部占了多少"写给 CSS：左上角的地图列表是 `position: fixed`，
     * 它不知道指挥官条（上帝模式 / AI 观战时会多出一条）有多高，
     * 写死 54px 就会压在条上。变量名一次说清，别的地方也能用。
     */
    document.documentElement.style.setProperty('--chrome', `${chrome}px`);
    const box = boardWrapEl.parentElement;
    const cs = box ? window.getComputedStyle(box) : null;
    const padY = cs
      ? parseFloat(cs.paddingTop || '0') + parseFloat(cs.paddingBottom || '0')
      : 36;

    // 用 #app 的实际高度而不是 window.innerHeight：有的客户端里两者会差一个滚动条
    const viewportH = appEl.clientHeight || window.innerHeight;
    const maxHeight = viewportH - chrome - padY;
    const availH = boardWrapEl.clientHeight > 0
      ? Math.min(maxHeight, boardWrapEl.clientHeight)
      : maxHeight;
    // 仅在放大时才移入独立列的小图，保留原本全宽的适应基准。
    const fitWidth = zoomedLayout && !dockAtFit && window.innerWidth > 920 ? Math.max(width, boardLayoutEl.clientWidth) : width;
    /*
     * 先算一格多大，再反推外框——不能直接把 `min(宽, 可用高)` 当边长。
     * 那个写法只在正方形地图上成立；12×10 的图会被拉成长方格（玩家实机发现过）。
     */
    const angled = boardEl.classList.contains('has-board-canvas');
    const pad = angled ? 0 : BOARD_PAD;
    let contentW: number;
    let contentH: number;
    let cellWidth: number;
    if (angled) {
      const scene = computePerspectiveMetrics(board.w, board.h, getAngledCamera());
      const scale = Math.min(fitWidth / scene.w, Math.max(1, availH) / scene.h);
      contentW = scene.w * scale;
      contentH = scene.h * scale;
      cellWidth = angledCenterCellWidth(scene) * scale;
    } else {
      cellWidth = fitBoardBox(board.w, board.h, fitWidth, availH).cell;
      contentW = cellWidth * board.w;
      contentH = cellWidth * board.h;
    }
    const cap = Math.max(1, Math.floor((MAX_CELL_WIDTH / cellWidth) * 100) / 100);
    if (cap !== maxZoom) {
      maxZoom = cap;
      zoomSteps = zoomStepsFor(maxZoom);
    }
    const previousCenter = boardZoom > maxZoom ? boardCamera() : null;
    boardZoom = Math.min(boardZoom, maxZoom);
    const zoomed = boardZoom > 1;
    // 上限回到 1× 时用整宽布局重新量一次。
    if (zoomedLayout && !zoomed) {
      fitBoard();
      return;
    }
    baseBoardW = Math.max(1, Math.round(contentW + pad));
    baseBoardH = Math.max(1, Math.round(contentH + pad));

    // 固定边距不参与缩放，让长方形地图上的格子也保持正方。
    const pxW = Math.max(1, Math.round(contentW * boardZoom + pad));
    const pxH = Math.max(1, Math.round(contentH * boardZoom + pad));
    boardEl.style.width = `${pxW}px`;
    boardEl.style.height = `${pxH}px`;
    boardEl.classList.toggle('zoomed', zoomed);
    boardScrollEl.classList.toggle('zoomed', zoomed);

    // 放大后的滚动视口铺满棋盘区，棋盘的实际尺寸由缩放档位决定。
    if (zoomed) {
      boardScrollEl.style.width = `${width}px`;
      boardScrollEl.style.height = `${Math.max(1, Math.round(availH))}px`;
    } else {
      boardScrollEl.style.width = '';
      boardScrollEl.style.height = '';
    }

    const fitBtn = boardWrapEl.querySelector<HTMLElement>('[data-ref="zoom-fit"]');
    const label = fitBtn?.querySelector<HTMLElement>('[data-label]') ?? fitBtn;
    if (label) label.textContent = boardZoom > 1 ? Number(boardZoom.toFixed(2)) + '×' : '适应';
    if (previousCenter) centerBoardCamera(previousCenter);

    // 这一量是有效的，下一帧不必再来一遍（除非谁把 boardDirty 重新打上）
    boardDirty = false;
    lastFitZoom = boardZoom;
  }

  /**
   * 盯着会改变棋盘可用空间的三个东西。
   *
   * 回调里只标脏、并顺手排一次 fitBoard，不调整个 render()：
   * 尺寸变了不需要重画棋盘内容，格子是按百分比排的，跟着走就行。
   * 排一次而不是就地做，是因为回调本身就在布局之后，就地写样式会让
   * 观察者再触发一轮；隔一帧再写，同一轮里的多次变化能合并成一次。
   */
  function watchBoardResize(signal?: AbortSignal): void {
    if (!canWatchResize || signal?.aborted) return;
    let cancelQueuedFit: (() => void) | undefined;
    const ro = new ResizeObserver(() => {
      if (signal?.aborted) return;
      boardDirty = true;
      if (cancelQueuedFit) return;
      const next = (): void => {
        cancelQueuedFit = undefined;
        if (!boardDirty) return;
        fitBoard();
        // 顶栏换了宽度，"还能不能往两边滚"也跟着变——这一步读 scrollWidth，
        // 放在这里正好，反正刚量完布局，读一次是顺手的
        syncTopbarScroll();
      };
      if (typeof requestAnimationFrame === 'function') {
        const frame = requestAnimationFrame(next);
        cancelQueuedFit = () => cancelAnimationFrame(frame);
      } else {
        const timer = window.setTimeout(next, 16);
        cancelQueuedFit = () => window.clearTimeout(timer);
      }
    });
    // 容器宽、顶栏高（会换行）、参谋部栏高（会展开）—— 这三项决定可用空间
    for (const el of [boardWrapEl, topbarEl.parentElement ?? topbarEl, commanderEl]) ro.observe(el);
    signal?.addEventListener('abort', () => {
      ro.disconnect();
      cancelQueuedFit?.();
      cancelQueuedFit = undefined;
    }, { once: true });
  }

  function clampZoom(zoom: number): number {
    return Math.min(maxZoom, Math.max(1, zoom));
  }

  /**
   * 换一档缩放。
   *
   * 放大之后把视口挪回中间：32×32 上放大的目的通常是"看中间那片战场"，
   * 停在左上角等于放大了一个空的角落。
   *
   * **不能用"数字没变就直接 return"**。`boardZoom` 只是"我想要的档位"，
   * 屏幕上真实的大小由 `fitBoard()` 写进 `style` 和 `zoomed` 类——这两者会脱钩
   * （换局、导入存档、窗口从隐藏变可见都会改 DOM 而不改这个变量）。
   * 一旦脱钩，早退就变成了"数字是 1、画面是 3×，点缩小永远没反应"，
   * 也就是玩家报的那个"放大之后缩不回去、开新局也缩不回去"。所以每次调用都
   * 重绘一次、重新量一次，让 DOM 跟着这个数字走。
   */
  function setZoom(next: number): void {
    const clamped = clampZoom(next);
    const same = clamped === boardZoom;
    const camera = boardCamera();
    boardZoom = clamped;
    // 缩放直接改的是"棋盘该多大"，尺寸缓存必须作废
    boardDirty = true;
    // 先重绘再量：格子大小是从元素宽度推出来的，宽度变了必须重算一次
    render();
    if (same) return;
    if (boardZoom > 1) {
      centerBoardCamera(camera);
    } else {
      boardScrollEl.scrollLeft = 0;
      boardScrollEl.scrollTop = 0;
    }
  }

  function nextZoom(dir: 1 | -1): number {
    if (dir === 1) return zoomSteps.find((step) => step > boardZoom) ?? boardZoom;
    for (let i = zoomSteps.length - 1; i >= 0; i--) {
      if (zoomSteps[i]! < boardZoom) return zoomSteps[i]!;
    }
    return boardZoom;
  }

  function nextWheelZoom(dir: 1 | -1): number {
    const next = dir === 1 ? boardZoom * WHEEL_ZOOM_FACTOR : boardZoom / WHEEL_ZOOM_FACTOR;
    return clampZoom(Number(next.toFixed(2)));
  }

  function zoomStep(dir: 1 | -1): void {
    setZoom(nextZoom(dir));
  }

  /**
   * 缩放退回"适应屏幕"。
   *
   * 换局、导入存档、进房间都必须走这里，而不是写一句 `boardZoom = 1`：
   * 只改数字不把 `boardDirty` 打上，`render()` 里那句
   * `const remeasure = boardDirty || !canWatchResize;` 就不成立，`fitBoard()` 根本不跑，
   * 棋盘尺寸、滚动窗口、右下角那个档位标签全部停在上一局的放大状态。
   * 于是变量是 1、画面是 3×，点"缩小"被 `setZoom` 的早退挡掉——怎么点都没反应，
   * 而且再开一局还是这样（新局同样只改了数字）。
   */
  function resetZoom(): void {
    resetBoardView();
    boardCameras.clear();
    boardZoom = 1;
    // 尺寸缓存必须作废，否则下一帧不会重新量
    boardDirty = true;
    // 视口也回去：换局之后还停在上一局拖到的位置，会看着像"棋盘缺了一块"
    boardScrollEl.scrollLeft = 0;
    boardScrollEl.scrollTop = 0;
    boardScrollEl.classList.remove('dragging', 'zoomed');
    boardEl.classList.remove('zoomed');
    boardLayoutEl.classList.remove('board-zoomed', 'board-docked');
  }

  function boardCamera(): MatchCamera {
    const { clientWidth, clientHeight, scrollLeft, scrollTop } = boardScrollEl;
    const { offsetLeft, offsetTop, offsetWidth, offsetHeight } = boardEl;
    return {
      board: getActiveBoardId(),
      zoom: boardZoom,
      x: boardZoom > 1 && offsetWidth > 0 ? Math.min(1, Math.max(0, (scrollLeft + clientWidth / 2 - offsetLeft) / offsetWidth)) : 0.5,
      y: boardZoom > 1 && offsetHeight > 0 ? Math.min(1, Math.max(0, (scrollTop + clientHeight / 2 - offsetTop) / offsetHeight)) : 0.5,
    };
  }

  function centerBoardCamera({ x, y }: Pick<MatchCamera, 'x' | 'y'>, smooth = false): void {
    if (boardZoom <= 1) return;
    const left = Math.max(0, boardEl.offsetLeft + boardEl.offsetWidth * x - boardScrollEl.clientWidth / 2);
    const top = Math.max(0, boardEl.offsetTop + boardEl.offsetHeight * y - boardScrollEl.clientHeight / 2);
    if (smooth && typeof boardScrollEl.scrollTo === 'function') {
      try {
        boardScrollEl.scrollTo({ left, top, behavior: 'smooth' });
        return;
      } catch {
        // jsdom / old browsers fallback
      }
    }
    boardScrollEl.scrollLeft = left;
    boardScrollEl.scrollTop = top;
  }

  /** 获取当前视口在棋盘坐标系中的可见比例矩形 [0..1]，供小地图绘制视口框。 */
  function viewportRect(): { x0: number; y0: number; x1: number; y1: number; zoomed: boolean } {
    const { clientWidth, clientHeight, scrollLeft, scrollTop } = boardScrollEl;
    const { offsetLeft, offsetTop, offsetWidth, offsetHeight } = boardEl;
    if (boardZoom <= 1 || offsetWidth <= 0 || offsetHeight <= 0) {
      return { x0: 0, y0: 0, x1: 1, y1: 1, zoomed: false };
    }
    const clamp = (v: number) => Math.min(1, Math.max(0, v));
    return {
      x0: clamp((scrollLeft - offsetLeft) / offsetWidth),
      y0: clamp((scrollTop - offsetTop) / offsetHeight),
      x1: clamp((scrollLeft + clientWidth - offsetLeft) / offsetWidth),
      y1: clamp((scrollTop + clientHeight - offsetTop) / offsetHeight),
      zoomed: true,
    };
  }

  /**
   * 将镜头聚焦到指定格子 `(tx, ty)`。
   * - `onlyIfOutside`: 仅当目标格落在当前视口边缘外时才平滑跟拍（用于 AI 交火追踪，避免镜头乱晃）；
   * - `ensureZoom`: 若当前是 1× 缩放且地图较大，则自动放大至 2× 再居中（用于小地图点击定位）。
   */
  function focusTile(
    tx: number,
    ty: number,
    opts?: { smooth?: boolean; onlyIfOutside?: boolean; ensureZoom?: boolean },
  ): void {
    const state = getState();
    const grid = boardOf(state, getActiveBoardId());
    if (grid.w <= 0 || grid.h <= 0) return;
    if (opts?.ensureZoom && boardZoom <= 1 && maxZoom > 1) {
      boardZoom = Math.min(2, maxZoom);
      boardDirty = true;
      fitBoard();
    }
    if (boardZoom <= 1) return;
    const marker = angledBoardMarker(boardEl, tx, ty);
    const nx = marker ? marker[0] : (tx + 0.5) / grid.w;
    const ny = marker ? marker[1] : (ty + 0.5) / grid.h;
    if (opts?.onlyIfOutside) {
      const rect = viewportRect();
      const padX = (rect.x1 - rect.x0) * 0.16;
      const padY = (rect.y1 - rect.y0) * 0.16;
      if (nx >= rect.x0 + padX && nx <= rect.x1 - padX && ny >= rect.y0 + padY && ny <= rect.y1 - padY) {
        return;
      }
    }
    centerBoardCamera({ x: nx, y: ny }, opts?.smooth === true);
  }

  function renderWithCamera(camera: MatchCamera | null): void {
    if (camera && Number.isFinite(camera.zoom) && camera.zoom >= 1) ensureBoard(camera.board);
    if (camera && (!hasBoard(getState(), camera.board) || !Number.isFinite(camera.zoom) || camera.zoom < 1)) camera = null;
    if (camera) {
      setActiveBoardId(camera.board);
      boardZoom = camera.zoom;
      boardDirty = true;
    }
    render();
    if (camera) centerBoardCamera(camera);
  }

  /** 新局先尝试显示全图，格子过小时放大到己方起点。 */
  function focusOpeningCamera(): void {
    if (spectating() || baseBoardW <= BOARD_PAD || baseBoardH <= BOARD_PAD) return;
    const state = getState();
    const { w, h } = state;
    const fitCell = boardEl.classList.contains('has-board-canvas') && !getAngledCamera().topDown
      ? 2 * baseBoardH / (w + h)
      : Math.min((baseBoardW - BOARD_PAD) / w, (baseBoardH - BOARD_PAD) / h);
    // 开局仍最多自动放大到 3×，更高档由玩家手动选择。
    const zoom = Math.min(3, zoomSteps.find((step) => step * fitCell >= 26) ?? maxZoom);
    if (zoom === 1) return;

    const viewer = me();
    const city = state.cities.find((c) => c.owner === viewer && !c.ruined && boardIdOf(c) === EARTH);
    const units = state.units.filter((u) => u.owner === viewer && boardIdOf(u) === EARTH);
    const anchor = city ?? units[0];
    if (!anchor) return;
    const halfSize = city ? city.size / 2 : 0.5;
    const origin = { x: anchor.x + halfSize, y: anchor.y + halfSize };

    let nearest: Unit | undefined;
    let distance = 5;
    for (const unit of units) {
      if (state.unitTypes[unit.type]?.category !== 'combat') continue;
      const gap = Math.hypot(unit.x + 0.5 - origin.x, unit.y + 0.5 - origin.y);
      if (gap >= distance) continue;
      nearest = unit;
      distance = gap;
    }
    const x = nearest ? (origin.x + nearest.x + 0.5) / 2 : origin.x;
    const y = nearest ? (origin.y + nearest.y + 0.5) / 2 : origin.y;
    boardZoom = zoom;
    fitBoard();
    const marker = angledBoardMarker(boardEl, x - 0.5, y - 0.5);
    centerBoardCamera(marker ? { x: marker[0], y: marker[1] } : { x: x / w, y: y / h });
  }

  function markBoardDirty(): void {
    boardDirty = true;
  }

  function rememberBoardCamera(): void {
    boardCameras.set(getActiveBoardId(), boardCamera());
  }

  function restoreBoardCamera(id: BoardId): void {
    renderWithCamera(boardCameras.get(id) ?? { board: id, zoom: 1, x: 0.5, y: 0.5 });
  }

  return {
    get zoom() { return boardZoom; },
    get needsFit() { return boardDirty || lastFitZoom !== boardZoom || !canWatchResize; },
    boardCamera,
    centerBoardCamera,
    fitBoard,
    focusOpeningCamera,
    focusTile,
    markBoardDirty,
    rememberBoardCamera,
    renderWithCamera,
    resetZoom,
    restoreBoardCamera,
    setZoom,
    viewportRect,
    watchBoardResize,
    nextZoom,
    nextWheelZoom,
    zoomStep,
  };
}
