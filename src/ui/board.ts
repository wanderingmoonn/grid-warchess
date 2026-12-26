import { boardOf } from '../core/board.ts';
import type { PlayerView } from '../core/fog.ts';
import type { PlayerId } from '../core/types.ts';
import type { ResourceCost } from '../core/resources.ts';
import type { AngledCamera } from './angled-camera.ts';
import type { createAngledBoard } from './angled-board.ts';
import { renderBoardFallback } from './board-fallback.ts';
import { combatCuesHtml } from './combat-feedback.ts';
import type { CombatMotion } from './combat-motion.ts';
import type { CombatCue } from './combat-feedback.ts';
import type { TerrainRelief } from './terrain-relief.ts';

export interface BoardUi {
  /** 适应窗口时为 1，未提供的独立渲染沿用完整画布。 */
  boardZoom?: number;
  selectedId: string | null;
  /** 可达格索引 */
  reach: number[];
  /** 可攻击的敌方单位 id */
  targets: string[];
  /** 可攻城的城市 id */
  siegeTargets: string[];
  /** 正在等待选方向的技能高亮格子 */
  aimTiles?: number[];
  /** 技能的波及范围格子 */
  skillThreatTiles?: number[];
  /** 当前选中的城市 id */
  selectedCityId: string | null;
  /**
   * 新手教程要圈的格子（格索引）与要框的城市 id。
   *
   * 走渲染参数而不是"渲染完再往 DOM 上贴 class"：棋盘是每帧重建的，贴上去的 class
   * 下一帧就没了；而且第一次渲染在 rAF 里，贴的那一下可能贴在还没建出来的节点上。
   */
  tutorialTiles?: number[];
  tutorialCityId?: string | null;
  /** 教程要指出的自家城（琥珀色框）：升级/造兵那两步靠它告诉玩家点哪 */
  tutorialOwnCityId?: string | null;
  /** 处于野外建造模式时，可以放置建筑的空格 */
  placeable: number[];
  /**
   * 上帝模式的框选矩形（格索引）。只在沙盒里有值。
   *
   * 走渲染参数而不是"框完再贴 class"：棋盘每帧重建，贴上去的 class 下一帧
   * 就没了；而且拖动过程中每帧都在重画，贴 class 会闪。
   */
  marqueeTiles?: number[];
  /** 威胁范围：移动之后能打到哪些格 */
  threat: number[];
  /**
   * **调试用：每格的"势头"读数**（格索引 → −1~1）。
   *
   * 只在打开调试开关时才有值。它是战力评价那条线（`docs/DESIGN-COMBAT-MOMENTUM`）
   * 的产物：`> 0` 表示"站在这一格，这一回合我占便宜"。
   *
   * ⚠️ **这不是游戏规则，只是给人看的**。所以：
   *   · 不进存档、不进回放；
   *   · 看不出来的时候宁可不画，也不要画成"看着像规则"的样子。
   */
  momentum?: Map<number, number>;
  /**
   * 战况烈度：上一次敌方回合里，这一格上的我方单位挨了几下（格索引 → 次数）。
   *
   * 和上面的 `threat` 不是一回事：那个是"我打得到哪"（前瞻），这个是"刚才在哪儿挨的打"（复盘）。
   * 次数越多闪得越快。视野外的格子在 main.ts 就算掉了，不会走到这里。
   */
  heat?: Map<number, number>;
  /**
   * 扩展的棋盘视图：格索引 → CSS 颜色。
   *
   * 只有"视图打开"时才有值（悬停或钉住，状态在 main.ts）。这一层铺在
   * **地面之上、棋子之下**——它染的是地，不该盖住人和标记。
   *
   * 核心不知道颜色代表什么：灵气、污染、视野都走同一个口子。
   */
  boardView?: Map<number, string>;
  /**
   * 染色层上再写一个字符（风向箭头）。和 `boardView` 同层同格，
   * 只有扩展给了字才有节点——没字的时候这一层和从前一模一样。
   */
  boardGlyph?: Map<number, string>;
  /**
   * 格子上要画的方向（格索引 → 网格坐标里的方向向量）。
   *
   * 和 `boardGlyph` 的区别只有一条：这个**跟着相机转**。`boardGlyph` 画的
   * 是"屏幕上的字"，字形朝向固定；风向这类"在世界里指向某处"的东西必须走这里，
   * 否则视角一转就和地形对不上（2026-12-14 实机踩到的就是这一条）。
   */
  boardArrow?: Map<number, { x: number; y: number }>;
  /**
   * 这一下**刚刚打出去**的格子（格索引 → 次数），闪一次就散。
   *
   * 和 `heat` 是两个方向：那个是"上回合我在这挨打"（历史、常驻、出手即收），
   * 这个是"我这一手打到了哪"（当下、一次性）。用同一套 `.fx-heat` 色块与分档，
   * 让玩家不必学第二套视觉语言。
   *
   * `flashSeq` 是重播用的序号：同一批格子连着挨两下时，DOM 字串不变，
   * `paintLayer` 会认为"没变"而不重写，动画就不会重播。带上序号，
   * 每次动作的字串都不同，节点重建、动画从头再来。
   */
  heatFlash?: Map<number, number>;
  /** 闪烁批次号（每次动作 +1）；只用来强制重播动画 */
  flashSeq?: number;
  /**
   * 这一步实际走的路线（单位 id → 格子串），只用来画移动动画。
   *
   * 不给也能用：退化成"起点直线滑到终点"。给了就沿路线拐弯，
   * 绕着河走、绕过友军的时候，观众看得出来它是怎么绕的——观战能不能看懂，
   * 差的就是这一口气。
   */
  /** AI 快进时把步态压缩到原有动作间隔，零延迟直接落位。 */
  moveBudgetMs?: number;
  movePath?: Map<string, Array<{ x: number; y: number }>>;
  /**
   * 经济单位的移动产出预览：格索引 → 站上那格后的**完整产出表**。
   *
   * 只在"选中经济单位、且它还能动"时有值。数字印在可达格的角上，
   * 玩家挪农民之前就能看到"去平原收 7、蹲河边多 3"——收入本来就是按格子
   * 算的，不把数字放回格子上，这个机制就只活在说明书里。
   *
   * 存的是整张资源表而不是一个金币数：多资源扩展的单位（灵田、灵矿、粮仓）
   * 金币可能没变、灵石变了很多，只传数字的话这一格和前几格看着一模一样。
   * 徽标上仍只印金币（格子太小），其余资源挂在格子的原生悬停里。
   */
  incomeHints?: Map<number, ResourceCost>;
  /**
   * 这一帧要"抖一下"的单位：id → 强度。
   *
   * 1 = 挨打（左右震），0.5 = 出手（往前一顿）。数值只是动画幅度，
   * 由调用方按"受伤轻重/是不是主动方"给。放在这里而不是让 board 自己判：
   * 只有调用方知道刚刚结算的是哪一下，棋盘看到的永远只是"已经算完的状态"。
   */
  impacts?: ReadonlyMap<string, number>;
  combat?: CombatMotion;
  /**
   * 这一次动作里**真的掉了血**的单位：id → 掉血前的血量比例（0~1）。
   *
   * 以前血条残留是靠"节点上记着的旧比例"自己比对出来的，结果是：
   * 只要渲染被跳过或重放（AI 连走、悔棋、换局），某些早就受过伤的单位
   * 会莫名其妙再演一次掉血动画。现在改成由调用方在**动作前后**对账，
   * 一次动作只给出这一次真的少血的单位——棋盘只画它给的，不再自己猜。
   */
  hpDrops?: ReadonlyMap<string, number>;
  /** 当前视角的席位，用于行动状态和地面标记。 */
  me: PlayerId;
  /**
   * **搜索高亮**（格索引）：上帝模式「兵种货架」「物品增删」的搜索框打中之后，
   * 把匹配到的单位/物品所在的格子框出来（2026-12-24 用户）。
   * 用的是和框选矩形（`marqueeTiles`）同一套画法：同格号、同图（按当前图算）。
   */
  searchTiles?: number[];
}

export const BOARD_PAD = 12;

export interface BoardBox {
  /** 棋盘外框（含 padding） */
  w: number;
  h: number;
  /** 一格多宽 —— 长宽同值，这就是"格子是正方形"的保证 */
  cell: number;
}

/**
 * 算棋盘该占多大。
 *
 * **不能拿 `min(容器宽, 可用高)` 当棋盘边长**——那只对正方形地图成立。
 * 地图允许 8~40 的长宽各自取值（`12×10` 这种），一旦外框是方的、格子又按
 * `repeat(w,1fr)` 均分，格子就会被拉成长方形：短的那边被抻长。
 * 玩家在 2026-11-16 的实机上就是这么发现的。
 *
 * 正确做法是**先算一格多大，再反推外框**：宽、高各除一次取小的，
 * 这样两轴的格宽必然相同，格子恒为正方形，多出来的屏幕空间留白。
 *
 * 地板沿用原来的语义（整块不小于 160px）：图太大时宁可让格子小于 16px，
 * 也不要让棋盘撑破容器。
 */
export function fitBoardBox(cols: number, rows: number, availW: number, availH: number, pad = BOARD_PAD): BoardBox {
  const c = Number.isFinite(cols) && cols > 0 ? Math.round(cols) : 1;
  const r = Number.isFinite(rows) && rows > 0 ? Math.round(rows) : 1;
  const innerW = Math.max(0, availW - pad);
  const innerH = Math.max(0, availH - pad);
  const fit = Math.min(innerW / c, innerH / r);
  // 地板：整块不小于 160（和旧行为一致），换算成"一格"就是 160 / 长边
  const floor = 160 / Math.max(c, r);
  const cell = Math.max(fit, floor);
  return {
    w: Math.round(cell * c + pad),
    h: Math.round(cell * r + pad),
    cell,
  };
}

function ensureCombatCues(el: HTMLElement): void {
  if (!el.querySelector('.combat-cues')) {
    el.insertAdjacentHTML('beforeend', '<div class="combat-cues" aria-hidden="true"></div>');
  }
}

const angledBoards = new WeakMap<HTMLElement, NonNullable<ReturnType<typeof createAngledBoard>>>();
const loadingBoards = new WeakSet<HTMLElement>();
const unsupportedBoards = new WeakSet<HTMLElement>();
const pausedBoards = new WeakSet<HTMLElement>();
let angledFactory: typeof createAngledBoard | undefined;
let angledLoad: Promise<void> | undefined;
let canvasUnavailable = false;

/**
 * ── 指北针（2026-12-07，用户提的）──────────────────────────────────
 *
 * 用户原话：「我们来给本体做一个小功能，就是指南针（指北针），刚才讨论的时候
 * 涉及了东南西北，但是这只有在正视图时才能分辨，俯视图可以旋转的时候就乱了，
 * 在地图左边搞个那些地图常见的箭头随着地图旋转指向北方。」
 *
 * ── 北在屏幕上朝哪（推导过，别凭感觉改）───────────────────────────
 *
 * `angled-camera.ts` 的 `projectRaw`：
 *
 *     rx = (dx·cosY − dy·sinY)     // 屏幕 x
 *     ry = (dx·sinY + dy·cosY)     // 影响屏幕纵向
 *
 * 世界"北"是 **−y 方向**（`dx=0, dy=−1`），代进去得屏幕方向 `(sinY, −cosY)`。
 *
 *   | yaw | 北指向 |
 *   |---|---|
 *   | 0° | 屏幕正上 ✅（相机在正南看北，符合直觉）|
 *   | 45° | 右上 |
 *   | 90° | 右 |
 *   | 180° | 下 |
 *
 * 所以**指针的 CSS 旋转角就等于 `camera.yaw`**（`rotate(0)` 时指针朝上）。
 * 正俯视时 `yaw` 固定 0，指针朝上——那时地图本来就不转，是对的。
 *
 * 只在斜视（`topDown === false`）时显示：正视图（斜俯视）才需要它，
 * 2D 平面视图没有旋转，加了反而是噪音。
 */
/**
 * 相机水平角 → 指北针该转多少度（CSS `rotate()` 的角度，0 = 指针朝上）。
 *
 * **抽成导出函数是为了能单测**：jsdom 造不出 canvas，指针画不出来，
 * 但"转多少度"是这个功能里唯一会算错的地方，必须能钉住。
 *
 * 结论就是 `yaw` 本身（弧度转角度）——推导见上面 `updateCompass` 的注释。
 * 写成函数而不是内联，是怕以后有人"顺手"加个负号。
 */
export function compassDeg(yaw: number): number {
  const deg = (yaw * 180) / Math.PI;
  return ((deg % 360) + 360) % 360;
}

export function updateCompass(board: HTMLElement, camera: AngledCamera): void {
  let el = board.querySelector<HTMLElement>('.board-compass');
  if (camera.topDown) {
    el?.remove();
    return;
  }
  if (!el) {
    el = board.ownerDocument.createElement('div');
    el.className = 'board-compass';
    el.setAttribute('aria-hidden', 'true');
    /*
     * 结构：外圈 + 指针 + 字母 N。
     * 指针和字母**一起转**——只转指针的话，"N"会留在原地，
     * 指针转到哪都看不出哪边是北。
     */
    el.innerHTML = '<div class="board-compass-rose"><span class="board-compass-n">N</span><i class="board-compass-needle"></i></div>';
    board.append(el);
  }
  const rose = el.querySelector<HTMLElement>('.board-compass-rose');
  if (rose) rose.style.transform = `rotate(${compassDeg(camera.yaw).toFixed(2)}deg)`;
}

const loadedExpansionArt = new Set<string>();
const loadingExpansionArt = new Map<string, Promise<void>>();

/**
 * 按需加载重型扩展美术包（修真 / 黑暗动乱 / 收容）：
 * 首页立体沙盘与常规对局不再白白下载这三套扩展的数百 KB 绘制代码；
 * 当当前局面启用了对应扩展、含对应兵种或处于上帝模式时再懒加载并触发重绘。
 */
function ensureExpansionArtForState(
  state: PlayerView['state'],
  board: HTMLElement,
  onReady?: () => void,
): void {
  const ids = new Set(state.config.expansionIds ?? []);
  const god = state.config.godMode === true;
  const needCult = god || ids.has('cultivation') || 'sword-cultivator' in state.unitTypes;
  const needDark = god || ids.has('dark-turmoil') || 'dt_blood_ghoul' in state.unitTypes;
  const needCont =
    god ||
    ids.has('containment') ||
    'horror-elder' in state.unitTypes ||
    'statue' in state.unitTypes ||
    'gel-lump' in state.unitTypes ||
    'reaper' in state.unitTypes ||
    'reality-anchor' in state.unitTypes ||
    'bouncy-ball' in state.unitTypes;

  const schedule = (key: string, loader: () => Promise<void>) => {
    if (loadedExpansionArt.has(key)) return;
    let p = loadingExpansionArt.get(key);
    if (!p) {
      p = loader()
        .then(() => {
          loadedExpansionArt.add(key);
          loadingExpansionArt.delete(key);
        })
        .catch((err) => {
          loadingExpansionArt.delete(key);
          console.warn(`[棋盘] 扩展美术 ${key} 加载失败`, err);
        });
      loadingExpansionArt.set(key, p);
    }
    void p.then(() => {
      if (board.isConnected) onReady?.();
    });
  };

  if (needCult) {
    schedule('cultivation', async () => {
      const { registerCultivationArt } = await import('./cultivation/index.ts');
      registerCultivationArt();
    });
  }
  if (needDark) {
    schedule('dark-turmoil', async () => {
      const { registerDarkTurmoilArt } = await import('./dark-turmoil/index.ts');
      registerDarkTurmoilArt();
    });
  }
  if (needCont) {
    schedule('containment', async () => {
      const { registerContainmentArt } = await import('./containment/index.ts');
      registerContainmentArt();
      const { registerStatueArtPool, registerHasUnitArt } = await import('../core/containment/statue/art.ts');
      const { listAngledUnitArtIds, hasAnimatedArt, hasAngledUnitArt } = await import('./angled-units.ts');
      registerHasUnitArt((artId) => hasAngledUnitArt(artId));
      const { activeExpansions } = await import('../core/expansions.ts');
      registerStatueArtPool((s) => {
        const openUnitIds = new Set<string>();
        for (const e of activeExpansions(s)) for (const u of e.units ?? []) openUnitIds.add(u.id);
        const out: string[] = [];
        for (const id of listAngledUnitArtIds()) {
          if (hasAnimatedArt(id)) continue;
          const def = s.unitTypes[id];
          if (!def || !openUnitIds.has(id) || def.category === 'building') continue;
          out.push(id);
        }
        return out;
      });
      const { registerWaxArtPool, registerHasWaxUnitArt } = await import('../core/containment/wax/art.ts');
      registerHasWaxUnitArt((artId) => hasAngledUnitArt(artId));
      registerWaxArtPool((s) => {
        const openUnitIds = new Set<string>();
        for (const e of activeExpansions(s)) for (const u of e.units ?? []) openUnitIds.add(u.id);
        const out: string[] = [];
        for (const id of listAngledUnitArtIds()) {
          const def = s.unitTypes[id];
          if (!def || !openUnitIds.has(id) || def.category === 'building') continue;
          out.push(id);
        }
        return out;
      });
    });
  }
}

/** 同一个画布支持正俯视和斜俯视投影。 */
export function renderActiveBoard(
  board: HTMLElement,
  view: PlayerView,
  ui: BoardUi,
  camera: AngledCamera,
  onAngledReady?: () => void,
  terrainRelief?: TerrainRelief,
): void {
  ensureCombatCues(board);
  if (!canvasUnavailable && !unsupportedBoards.has(board) &&
      typeof board.ownerDocument.defaultView?.CanvasRenderingContext2D === 'function') {
    if (!angledFactory) {
      angledLoad ??= import('./angled-board.ts').then((mod) => {
        angledFactory = mod.createAngledBoard;
      }).catch((error) => {
        canvasUnavailable = true;
        console.warn('[棋盘] 画布加载失败', error);
      });
      if (!loadingBoards.has(board)) {
        loadingBoards.add(board);
        void angledLoad.then(() => {
          loadingBoards.delete(board);
          ensureExpansionArtForState(view.state, board, onAngledReady);
          if (board.isConnected) onAngledReady?.();
        });
      }
      return;
    }
    ensureExpansionArtForState(view.state, board, onAngledReady);
    let renderer = angledBoards.get(board);
    if (!renderer) {
      const canvas = board.ownerDocument.createElement('canvas');
      canvas.className = 'angled-board';
      canvas.setAttribute('aria-hidden', 'true');
      const created = angledFactory(canvas, { progressive: true });
      if (created) {
        renderer = created;
        angledBoards.set(board, created);
        if (pausedBoards.has(board)) created.setPaused(true);
        board.append(canvas);
        board.classList.add('has-board-canvas');
      } else {
        unsupportedBoards.add(board);
      }
    }
    if (renderer) {
      const s = view.state;
      board.classList.toggle('fog', s.fog);
      // 这里 `s` 是 `view.state`（已经是当前那张图）；写 `boardOf` 让护栏也看得懂
      const grid = boardOf(s, view.board);
      board.classList.toggle('big', grid.w * grid.h >= 1024);
      board.classList.toggle('blackout', view.terrainHidden);
      renderer.draw(view, ui, camera, terrainRelief ?? null);
      updateCompass(board, camera);
      return;
    }
  }
  renderBoardFallback(board, view, ui);
}

export function setBoardCanvasPaused(board: HTMLElement, paused: boolean): void {
  if (paused) pausedBoards.add(board);
  else pausedBoards.delete(board);
  angledBoards.get(board)?.setPaused(paused);
}

export function refreshAngledBoardMotion(board: HTMLElement): void {
  angledBoards.get(board)?.refreshMotion();
}

export function angledBoardCamera(board: HTMLElement): AngledCamera | null {
  return angledBoards.get(board)?.getCamera() ?? null;
}

export function noteBoardScroll(board: HTMLElement): void {
  angledBoards.get(board)?.noteScroll();
}

export function setAngledBoardCamera(
  board: HTMLElement,
  camera: Partial<AngledCamera>,
  preview = false,
): AngledCamera | null {
  const next = angledBoards.get(board)?.setCamera(camera, preview) ?? null;
  /*
   * ⚠️ **旋转视角不走 `renderActiveBoard`**（2026-12-07 用户报的）。
   *
   * 用户原话：「指北针不会跟着旋转，旋转结束后只有在点击地图的时候才更新方向，
   * 应该是更新时间有误。」
   *
   * 完全正确。`setCamera` 是**单独一条路**：它改相机、让画布重绘，
   * 但**不经过 `renderActiveBoard`**。而指南针原来只在那边更新，
   * 于是"转完不跟手，点了地图（那才走完整渲染）才跳一下"。
   *
   * 所以凡是"能改相机"的入口，都得顺手刷新一次指南针。
   * 现在有三处：`renderActiveBoard`、这里、`resetAngledBoardCamera`。
   * 新增入口时别忘了——漏掉的表现就是"某个操作之后方向不对"。
   */
  if (next) updateCompass(board, next);
  return next;
}

export function resetAngledBoardCamera(board: HTMLElement): AngledCamera | null {
  const next = angledBoards.get(board)?.resetCamera() ?? null;
  /* 复位也会改相机——同 `setAngledBoardCamera` 的理由，必须一起刷 */
  if (next) updateCompass(board, next);
  return next;
}

export function isDefaultAngledCamera(board: HTMLElement): boolean {
  return angledBoards.get(board)?.isDefaultCamera() ?? true;
}

export function setAngledBoardHover(
  board: HTMLElement,
  cell: { x: number; y: number } | null,
): void {
  if (!board.classList.contains('has-board-canvas')) return;
  angledBoards.get(board)?.setHover(cell);
}

export function angledBoardMarker(board: HTMLElement, x: number, y: number, span = 1, lift = 0) {
  if (board.classList.contains('has-board-canvas')) return angledBoards.get(board)?.marker(x, y, span, lift);
}

export function paintCombatCues(board: HTMLElement, cues: readonly CombatCue[], phase?: 'preview' | 'result'): void {
  const layer = board.querySelector<HTMLElement>('.combat-cues');
  if (!layer) return;
  layer.innerHTML = combatCuesHtml(cues);
  if (board.classList.contains('has-board-canvas')) {
    for (const [index, node] of layer.querySelectorAll<HTMLElement>('.combat-cue').entries()) {
      const cue = cues[index]!;
      const marker = angledBoardMarker(board, cue.x, cue.y, cue.size, cue.below ? -2 : 31);
      if (!marker) continue;
      node.style.left = `${marker[0] * 100}%`;
      node.style.top = `${marker[1] * 100}%`;
    }
  }
  if (phase) layer.dataset.phase = phase;
  else delete layer.dataset.phase;
}

export interface BoardHit {
  x: number;
  y: number;
  cityId?: string;
  /** 城市 4 格全被占（驻军/建筑）时同样保留 cityId——循环点同一格要能点到城市（2026-12-16） */
  cityOccupied?: boolean;
  /** 本次优先命中的单位，供同格叠放时确认攻击对象。 */
  targetUnitId?: string;
}

/** 从事件目标反推棋盘坐标 */
export function coordsFromEvent(e: Event, preferredUnitIds?: readonly string[]): BoardHit | null {
  const target = e.target as HTMLElement | null;
  if (!target) return null;
  const node = target.closest<HTMLElement>('[data-x]');
  if (node) {
    const x = Number(node.dataset.x);
    const y = Number(node.dataset.y);
    if (Number.isNaN(x) || Number.isNaN(y)) return null;
    if (node.dataset.cityId) return { x, y, cityId: node.dataset.cityId };
    return { x, y };
  }

  const board = target.closest<HTMLElement>('.board');
  if (!board) return null;

  // 只认鼠标/触摸那类带坐标的事件：键盘触发的 click 坐标是 0,0，换算出来是假命中
  const ev = e as MouseEvent;
  if (typeof ev.clientX !== 'number' || typeof ev.clientY !== 'number') return null;
  if (ev.clientX === 0 && ev.clientY === 0) return null;

  return cellAtPoint(board, ev.clientX, ev.clientY, preferredUnitIds);
}

/**
 * 按屏幕坐标算落在哪一格（纯几何，**不看事件目标**）。
 *
 * 拖动绘制只能用这一条。指针被 `setPointerCapture` 抓到棋盘上之后，
 * `pointermove` 的 target 就是 `.board` 本身了，`closest('[data-x]')` 永远查不到
 * 格子——按老路径算，整根拖动画出来会是空的。合并采样（getCoalescedEvents）
 * 拿到的那些中间点也一样没有格子节点可查。
 *
 * 顺带把上面那段兜底的几何换算收成一份：两处各写一遍，迟早会改歪一处。
 */
export function cellAtPoint(
  board: HTMLElement,
  clientX: number,
  clientY: number,
  preferredUnitIds?: readonly string[],
): BoardHit | null {
  if (board.classList.contains('has-board-canvas')) {
    return angledBoards.get(board)?.pick(clientX, clientY, preferredUnitIds) ?? null;
  }
  const tiles = board.querySelector<HTMLElement>('.tiles');
  if (!tiles) return null;

  const cols = Number(board.style.getPropertyValue('--cols')) || 0;
  const rows = Number(board.style.getPropertyValue('--rows')) || 0;
  const box = tiles.getBoundingClientRect();
  if (cols <= 0 || rows <= 0 || box.width <= 0 || box.height <= 0) return null;

  const clamp = (v: number, hi: number): number => Math.min(hi, Math.max(0, v));
  const x = clamp(Math.floor(((clientX - box.left) / box.width) * cols), cols - 1);
  const y = clamp(Math.floor(((clientY - box.top) / box.height) * rows), rows - 1);
  return { x, y };
}
