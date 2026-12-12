/**
 * 关卡编辑器的地图画布（E2）。
 *
 * 为什么值得单独写一块，而不是"接着用上帝模式刷"：
 *   1. 上帝模式是**对局内**的界面——要先开一局、刷完、打开地图面板、复制文本、
 *      再粘进关卡对象。四步里任何一步错，作者都会以为是刷子坏了；
 *   2. 上帝模式刷的是"这一局的地形"，关卡要的是"这张图的地形 + 城位"，
 *      后者是地图数据的一部分，得一起编辑；
 *   3. 画布要能**撤销**。刷子刷错一格就回不了头，是新手最先撞上的墙。
 *
 * 两条设计约束：
 *   · **格子恒为正方形**：容器 `aspect-ratio: w / h`，格子按 `1fr` 均分。
 *     这和对局棋盘是同一条道理（`fitBoardBox`），别再拿一个边长当尺寸。
 *   · **不自己画外观**：格子直接套 `.tile.t-<地形>`，和棋盘用的是同一份样式。
 *     自己配一套颜色，迟早会出现"画布上是沼泽、进局变沙漠"。
 */


import { terrainNameOf } from '../core/terrain-defs.ts';
import { MAP_MIN_SIZE as MIN_SIZE, MAP_MAX_SIZE as MAX_SIZE, TERRAIN_CHARS } from '../core/fixed-maps.ts';
import { levelCityPoints, levelSeats } from '../core/level-deployment.ts';
import { LEVEL_TERRAINS, validateLevel, type LevelDef, type LevelZone } from '../core/level.ts';
import { terrainFromChar } from '../core/mapgen.ts';
import { DEFAULT_PLAYER_NAMES as SEAT_NAME } from '../core/setup.ts';
import type { PlayerId } from '../core/types.ts';
import {
  EDITOR_CITY_SIZE as CITY_SIZE, bindGridCoords, bindGridStroke, bindZoneDrag, cellTone,
  cityLookup, cityPlacementIssue, cloneCities, gridFromRows, renderLevelGrid, withLevelCities,
  type CityPoints,
} from './level-grid.ts';
import { toast } from './toast.ts';

/**
 * 调色板顺序按"画一张地表图最常用的"排，不是按字符表顺序。
 * 空间站那三个字符（虚空 / 甲板 / 破口）不放进调色板：地表图用不上，
 * 放进来只会让人手滑画出一格虚空，然后整张图的通行判定变得莫名其妙。
 */
const PALETTE_CHARS: string[] = ['.', 'f', 'h', '~', 's', 'D', '^', '=', 'P', 'v', 'w', 'd', 'r', 'c'];

type Brush = { kind: 'terrain'; ch: string } | { kind: 'city'; seat: PlayerId };

interface Snapshot {
  grid: string[][];
  cities: CityPoints;
}

export interface LevelCanvasOptions {
  level: LevelDef;
  /** 点「保存」时回传一份新的 LevelDef，原始关卡保持不变。 */
  onApply: (level: LevelDef) => void;
  onClose?: () => void;
}

const esc = (t: string) =>
  t.replace(/[&<>"]/g, (c) => (c === '&' ? '&amp;' : c === '<' ? '&lt;' : c === '>' ? '&gt;' : '&quot;'));

export function openLevelCanvas(opts: LevelCanvasOptions): void {
  const level = opts.level;
  const seats = levelSeats(level);
  /** 标了"没有城"的席位：画布不给它摆城（去「席位」面板改） */
  const citylessSeats = new Set(level.seats?.cityless ?? []);

  let w = level.map.w;
  let h = level.map.h;
  let grid = gridFromRows(level.map.rows, w, h);
  let cities = cloneCities(levelCityPoints(level));

  let brush: Brush = { kind: 'terrain', ch: '.' };
  let rectMode = false;
  let strokeDirty = false;
  const undoStack: Snapshot[] = [];
  const redoStack: Snapshot[] = [];

  const mask = document.createElement('div');
  mask.className = 'modal-mask';
  mask.innerHTML = `
    <div class="modal wide level-map-editor">
      <div class="modal-head">
        <h2>画地图</h2>
        <p>选地形后拖动涂格子。选城位后，点空地摆城，点已有的城撤掉。</p>
      </div>
      <div class="modal-body">
        <div class="level-canvas-wrap">
          <div class="level-palette">
            <div class="editor-group-title">地形</div>
            <div class="level-brushes" data-brushes></div>
            <div class="editor-group-title">城位</div>
            <div class="level-brushes" data-city-brushes></div>
            <label class="editor-check"><input type="checkbox" data-rect> 矩形框选填充地形</label>
          </div>
          <div class="level-canvas-box">
            <div class="level-size-row">
              <span class="level-size-label">地图尺寸</span>
              <input type="number" data-w min="${MIN_SIZE}" max="${MAX_SIZE}" aria-label="宽">
              <span class="level-size-x">×</span>
              <input type="number" data-h min="${MIN_SIZE}" max="${MAX_SIZE}" aria-label="高">
              <button class="btn btn-sm" data-act="resize">改尺寸</button>
              <span class="field-hint">${MIN_SIZE}~${MAX_SIZE}；缩小会裁掉边缘</span>
            </div>
            <div class="level-canvas" data-canvas></div>
            <div class="level-canvas-foot">
              <span data-coord>第 -, - 格</span>
              <span data-size-line></span>
            </div>
          </div>
        </div>
        <div class="level-issues" data-issues></div>
        <div class="field-hint" data-foot>改完点「保存」。</div>
      </div>
      <div class="modal-foot">
        <button class="btn btn-sm" data-act="undo">撤销</button>
        <button class="btn btn-sm" data-act="redo">重做</button>
        <button class="btn btn-primary" data-act="apply">保存</button>
        <button class="btn" data-act="cancel">取消</button>
      </div>
    </div>`;

  const q = <T extends Element>(sel: string): T => mask.querySelector(sel) as T;
  const canvasEl = q<HTMLDivElement>('[data-canvas]');
  const brushesEl = q<HTMLDivElement>('[data-brushes]');
  const cityBrushesEl = q<HTMLDivElement>('[data-city-brushes]');
  const issuesEl = q<HTMLDivElement>('[data-issues]');
  const footEl = q<HTMLDivElement>('[data-foot]');
  const coordEl = q<HTMLSpanElement>('[data-coord]');
  const sizeLineEl = q<HTMLSpanElement>('[data-size-line]');
  const wInput = q<HTMLInputElement>('[data-w]');
  const hInput = q<HTMLInputElement>('[data-h]');

  /* ---------- 状态与快照 ---------- */

  const snapshot = (): Snapshot => ({ grid: grid.map((r) => [...r]), cities: cloneCities(cities) });

  const pushUndo = (): void => {
    if (issuesEl.childElementCount) {
      issuesEl.replaceChildren();
      footEl.textContent = '已修改地图，保存时会重新检查。';
    }
    undoStack.push(snapshot());
    if (undoStack.length > 40) undoStack.shift();
    redoStack.length = 0;
  };

  const restore = (snap: Snapshot): void => {
    issuesEl.replaceChildren();
    grid = snap.grid;
    cities = snap.cities;
    reindexCities();
    h = grid.length;
    w = grid[0]?.length ?? w;
  };

  /* ---------- 查询 ---------- */

  /*
   * 城市占格：交给共用底座算（画布 / 摆兵 / 事件选区用的是同一份规则）。
   * 索引是**快照**，所以 cities 一变就要重建——`reindexCities()` 到处都是，
   * 少了哪一处就会出现"城挪了、旧的占格还在"。
   */
  let cityAt = cityLookup(cities);
  const reindexCities = (): void => {
    cityAt = cityLookup(cities);
  };

  const citylessHint = (seat: PlayerId): string =>
    `${SEAT_NAME[seat]}标了「没有城」。要摆城，先去「席位」里取消勾选。`;

  const canPlaceCity = (seat: PlayerId, x: number, y: number): string | null => {
    const issue = cityPlacementIssue(grid, cityAt, x, y);
    if (!issue) return null;
    if (issue === 'bounds') return '放不下：城的 2×2 会伸出边界';
    if ('terrain' in issue) return `城的范围里有一格是${terrainNameOf(issue.terrain)}，城不能压在上面`;
    return issue.seat === seat ? '这一格已经有你的城了' : `这一格已经有${SEAT_NAME[issue.seat] ?? issue.seat}的城了`;
  };

  /* ---------- 涂 ---------- */

  // 第一格真正变动时才入栈。空点、刷同色或整框都被城挡住，不消耗撤销和重做。
  const paintTerrain = (x: number, y: number, ch: string): boolean => {
    const row = grid[y];
    if (!row || row[x] === ch) return false;
    if (!strokeDirty) pushUndo();
    strokeDirty = true;
    row[x] = ch;
    return true;
  };

  const paintCell = (x: number, y: number): void => {
    if (x < 0 || y < 0 || x >= w || y >= h) return;
    const hit = cityAt(x, y);
    if (brush.kind === 'terrain') {
      if (hit) {
        footEl.textContent = '城占着这一格，地形改不了。先把城撤掉再刷。';
      } else if (paintTerrain(x, y, brush.ch)) {
        paintCellDom(x, y);
      }
      return;
    }
    // 无城席的笔刷也不能撤掉别家的城。
    if (citylessSeats.has(brush.seat)) {
      footEl.textContent = citylessHint(brush.seat);
      return;
    }
    if (hit) {
      pushUndo();
      cities[hit.seat] = (cities[hit.seat] ?? []).filter((c) => c !== hit.origin);
    } else {
      const why = canPlaceCity(brush.seat, x, y);
      if (why) {
        footEl.textContent = why;
        return;
      }
      pushUndo();
      cities[brush.seat] = [...(cities[brush.seat] ?? []), { x, y }];
    }
    reindexCities();
    renderGrid();
  };

  const paintRect = ({ x0, y0, x1, y1 }: LevelZone): void => {
    if (brush.kind !== 'terrain') return;
    strokeDirty = false;
    let blocked = 0;
    for (let y = y0; y <= y1; y += 1) {
      for (let x = x0; x <= x1; x += 1) {
        if (cityAt(x, y)) blocked += 1;
        else paintTerrain(x, y, brush.ch);
      }
    }
    if (strokeDirty) renderGrid();
    if (blocked > 0) footEl.textContent = `${blocked} 格是城，跳过了。`;
  };

  /* ---------- 渲染 ---------- */

  function cellClass(x: number, y: number): string {
    return `tile t-${cellTone(grid, cityAt(x, y), x, y)}`;
  }

  function paintCellDom(x: number, y: number): void {
    const el = canvasEl.querySelector<HTMLElement>(`[data-x="${x}"][data-y="${y}"]`);
    if (!el) return;
    // 只有城外的地形会单格重绘，城位变更统一由 renderGrid 重绘。
    el.className = cellClass(x, y);
  }

  function renderGrid(): void {
    renderLevelGrid(canvasEl, { w, h, grid, cityAt });
    wInput.value = String(w);
    hInput.value = String(h);
    const counts = seats.map((s) => citylessSeats.has(s)
      ? `${SEAT_NAME[s]}无城`
      : `${SEAT_NAME[s]} ${cities[s]?.length ?? 0} 城`);
    sizeLineEl.textContent = `${w}×${h} · ${counts.join(' / ')}`;
  }

  function renderBrushes(): void {
    brushesEl.innerHTML = PALETTE_CHARS.filter((ch) => TERRAIN_CHARS.includes(ch))
      .map((ch) => {
        const t = terrainFromChar(ch);
        const on = brush.kind === 'terrain' && brush.ch === ch;
        return `<button type="button" class="level-brush ${on ? 'active' : ''}" data-ch="${ch}" title="字符 ${esc(
          ch,
        )}">
            <span class="level-swatch tile t-${t}"></span>
            <span>${esc(terrainNameOf(t))}<i class="level-brush-char">${esc(ch)}</i></span>
          </button>`;
      })
      .join('');

    cityBrushesEl.innerHTML = seats
      .map((seat) => {
        const on = brush.kind === 'city' && brush.seat === seat;
        return `<button type="button" class="level-brush ${on ? 'active' : ''}" data-seat="${seat}">
            <span class="level-swatch tile t-city own-${seat}"></span>
            <span>${SEAT_NAME[seat]}${citylessSeats.has(seat) ? '无城' : '城'}</span>
          </button>`;
      })
      .join('');
  }

  /* ---------- 交互 ---------- */
  bindGridCoords(canvasEl, coordEl);
  const useRect = (): boolean => rectMode && brush.kind === 'terrain';
  bindZoneDrag(canvasEl, { enabled: useRect, onCommit: paintRect });
  bindGridStroke(canvasEl, {
    enabled: () => !useRect(),
    onStart: ({ x, y }) => {
      strokeDirty = false;
      paintCell(x, y);
    },
    onMove: ({ x, y }) => {
      // 摆城是单击操作。同一次按下后的轻微移动不能再把城撤掉。
      if (brush.kind === 'terrain') paintCell(x, y);
    },
  });

  mask.addEventListener('input', (ev) => {
    const el = ev.target as HTMLElement;
    if (el.hasAttribute('data-rect')) {
      rectMode = (el as HTMLInputElement).checked;
      return;
    }
    // 尺寸输入只在失焦/回车时应用，边输边改会把 8 打成 80 再打回来
  });

  /*
   * 尺寸**不跟着输入改**，要按「改尺寸」或回车。
   *
   * 改小是破坏性的（裁掉边缘），跟着每次按键改就成了定时炸弹：
   * 想把 12 改成 21，敲到"2"的那一瞬间就缩到 8 了，而且已经裁掉了。
   */
  mask.addEventListener('keydown', (ev) => {
    const el = ev.target as HTMLElement;
    if (ev.key !== 'Enter') return;
    if (!el.hasAttribute('data-w') && !el.hasAttribute('data-h')) return;
    applySize(Number(wInput.value), Number(hInput.value));
  });

  const applySize = (nw: number, nh: number): void => {
    const cw = Math.max(MIN_SIZE, Math.min(MAX_SIZE, Math.round(nw) || w));
    const chh = Math.max(MIN_SIZE, Math.min(MAX_SIZE, Math.round(nh) || h));
    if (cw === w && chh === h) {
      renderGrid();
      return;
    }
    pushUndo();
    // 缩小时会裁掉边缘：数一下裁掉了几格"不是平原"的地形，得说一声
    let cut = 0;
    for (let y = chh; y < h; y += 1) {
      for (let x = 0; x < w; x += 1) if ((grid[y]?.[x] ?? '.') !== '.') cut += 1;
    }
    for (let y = 0; y < Math.min(h, chh); y += 1) {
      for (let x = cw; x < w; x += 1) if ((grid[y]?.[x] ?? '.') !== '.') cut += 1;
    }
    const next = Array.from({ length: chh }, (_, y) => Array.from({ length: cw }, (_, x) => grid[y]?.[x] ?? '.'));
    grid = next;
    w = cw;
    h = chh;
    let dropped = 0;
    for (const seat of seats) {
      const keep = (cities[seat] ?? []).filter((c) => c.x + CITY_SIZE <= w && c.y + CITY_SIZE <= h);
      dropped += (cities[seat] ?? []).length - keep.length;
      cities[seat] = keep;
    }
    reindexCities();
    renderGrid();
    const notes: string[] = [];
    if (cut > 0) notes.push(`边缘裁掉了 ${cut} 格地形`);
    if (dropped > 0) notes.push(`挤掉 ${dropped} 座城（超出边界）`);
    footEl.textContent = notes.length > 0 ? `改尺寸：${notes.join('、')}。` : '尺寸改好了。';
  };

  mask.addEventListener('click', (ev) => {
    const t = ev.target as HTMLElement;

    const brushBtn = t.closest<HTMLElement>('[data-ch]');
    if (brushBtn) {
      brush = { kind: 'terrain', ch: brushBtn.dataset.ch ?? '.' };
      renderBrushes();
      footEl.textContent = `现在是「${terrainNameOf(terrainFromChar(brush.ch))}」笔刷。`;
      return;
    }
    const seatBtn = t.closest<HTMLElement>('[data-seat]');
    if (seatBtn) {
      brush = { kind: 'city', seat: seatBtn.dataset.seat as PlayerId };
      renderBrushes();
      footEl.textContent = citylessSeats.has(brush.seat)
        ? citylessHint(brush.seat)
        : '点一下摆城（占 2×2），再点同一座城就撤掉。';
      return;
    }

    const act = t.closest<HTMLElement>('[data-act]')?.dataset.act;
    if (act === 'resize') {
      applySize(Number(wInput.value), Number(hInput.value));
      return;
    }

    if (act === 'undo' || act === 'redo') {
      const undo = act === 'undo';
      const label = undo ? '撤销' : '重做';
      const snap = (undo ? undoStack : redoStack).pop();
      if (!snap) {
        footEl.textContent = `没有可${label}的了。`;
        return;
      }
      (undo ? redoStack : undoStack).push(snapshot());
      restore(snap);
      renderGrid();
      footEl.textContent = `已${label}上一步。`;
      return;
    }
    if (act === 'cancel') {
      mask.remove();
      opts.onClose?.();
      return;
    }
    if (act === 'apply') {
      const built = buildLevel(buildMap());
      // 外层编辑器只会重新打开合法关卡。让无城、额外席位、缩图后的落点一起接受原校验。
      const checked = validateLevel(built);
      if (!checked.ok) {
        issuesEl.innerHTML = checked.errors
          .map((e) => `<div class="level-issue is-error"><b>这张图还不能用</b>${esc(e)}</div>`)
          .join('');
        footEl.textContent = '先改完上面这些再点「保存」。';
        return;
      }
      opts.onApply(built);
      mask.remove();
      toast('地图已更新，别忘了点「保存到我的关卡」');
    }
  });

  /* ---------- 出图 ---------- */

  function buildMap(): LevelDef['map'] {
    return { ...level.map, w, h, rows: grid.map((r) => r.join('')) };
  }

  function buildLevel(map: LevelDef['map']): LevelDef {
    return withLevelCities({ ...level, map }, cities);
  }

  renderBrushes();
  renderGrid();
  document.body.appendChild(mask);

  // 调色板里的浅流('s')和阴影乱流共用同一个字符，提示一句免得作者困惑
  if (TERRAIN_CHARS.includes('s') && LEVEL_TERRAINS.includes('shallow')) {
    footEl.textContent = '提示：字符 s 在关卡里按「浅流」解释（陆军的涉水口）。';
  }
}
