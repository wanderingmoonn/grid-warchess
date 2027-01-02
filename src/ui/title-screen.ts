/**
 * 开始页面（全屏立体沙盘 + 极简古典羊皮纸排版）。
 *
 * 设计原则：
 * - 让游戏本身最强的视觉资产（3D 斜俯视跨时代立体沙盘）铺满全屏，不再套白底圆角卡片；
 * - 极简克制的文字层级：只有古典衬线大标题、干净利落的主操作列与低打扰底栏，去掉一切多余介绍与标签堆砌；
 * - 保留全部既有 DOM 契约（`data-title`、`title-resume`、`title-sandtable`、`details.title-tools`），兼容 jsdom 回归测试。
 */

import { cycleDialogTab } from './dialog-keys.ts';
import { unitInsignia, type UnitRole } from './unit-insignia.ts';
import type { TitleMatchPreview } from './title-match-preview.ts';
import { createMatch, DEFAULT_CONFIG } from '../core/setup.ts';
import { EARTH } from '../core/board.ts';
import { playerView, viewOnBoard } from '../core/fog.ts';
import { earthTiles } from '../core/query.ts';
import { uiIcon } from './icons.ts';
import type { GameState, Terrain } from '../core/types.ts';
import { loadTerrainRelief } from './terrain-relief.ts';
import { getBgmVolume, setBgmVolume, subscribeBgm, syncBgmTitle } from './bgm.ts';
import { openMusicBox } from './music-box.ts';
import { openCollectionModal } from './collection-modal.ts';
import { collectionOverview, readCollection, subscribeCollection } from '../storage/collection.ts';
import { readProgress } from '../storage/chapter-progress.ts';
import { loadRogueProgress } from '../storage/rogue.ts';
import { isBetaChannel, isRogue2Enabled } from '../core/channel.ts';

export interface TitleOptions {
  /** 本机有没有可以接着打的对局 */
  hasSave: boolean;
  /**
   * 存档槽：首页主菜单里是一颗「存档槽」按钮，点它打开存档槽弹窗
   * （0 号自动存档 + 1~6 号手动槽）。不再直接占用首页区域。
   */
  saveSlots?: () => void;
  preview?: TitleMatchPreview;
  /** 构建版本，底部署名 */
  version: string;
  /** 存档形状版本（`GameState.version`）。和 `version` 不是一回事，见 `build-info.ts` */
  saveVersion: number;
  /** 最近一版的一句话（可省） */
  latest?: string;
  onNew: () => void;
  /** 打开新手教程选关 */
  onTutorial: () => void;
  onPickLesson?: () => void;
  continueLesson?: boolean;
  continueLabel?: string;
  lastEvent?: string;
  expeditionInProgress?: boolean;
  /** 远征搜掠入口（点它 = 打开「开始对局」并把左侧页签切到「远征」，不是旧的独立面板） */
  onRogue?: () => void;
  /** 第一次来（没打过一局、也没看过教程） */
  firstVisit?: boolean;
  onContinue: () => void;
  onClose?: () => void;
  onOnline: () => void;
  onManual: () => void;
  onEditor: () => void;
  onReplay: () => void;
  onExportSave?: () => void;
  onImportSave?: () => void;
  onRestoreProgress?: () => void;
}

/**
 * 14×14 跨时代全屏立体战场：
 * 左岸青铜/铁器古军（城池、民兵、弓手、骑士）沿石桥与林地推进；
 * 右岸现代/机械化劲旅（现代城池、坦克、步枪兵、火炮、突击队）据高地与河岸列阵。
 */
function buildTitleDioramaState(): GameState {
  const s = createMatch({ ...DEFAULT_CONFIG, size: 14, startEra: 1 }, 20261220, {});
  const rows = [
    'mmffppwppphhcc',
    'mffpppwppphhcc',
    'ffppphwppppphh',
    'fppphwwpppfppp',
    'ppppwwppffpppp',
    'pppfwbpppppppp',
    'pppwwbppppfhmp',
    'pphwwppppffhmm',
    'phwwppppppfhmm',
    'pwwfpppppffppm',
    'ccwffppppppppp',
    'ccwwfphhpppppp',
    'ppwwwphhppffpp',
    'pppwwppppfffpp',
  ];
  const mapChar: Record<string, Terrain> = {
    p: 'plain',
    f: 'forest',
    h: 'hill',
    m: 'mountain',
    w: 'water',
    b: 'bridge',
    c: 'city',
  };
  const tiles = earthTiles(s);
  let i = 0;
  for (const row of rows) {
    for (const ch of row) {
      if (tiles[i]) tiles[i]!.terrain = mapChar[ch] ?? 'plain';
      i += 1;
    }
  }
  s.fog = false;
  s.cities = [
    { kind: 'city', id: 'cA', owner: 'A', x: 0, y: 10, size: 2, hp: 30, maxHp: 30, armor: 1, era: 1 },
    { kind: 'city', id: 'cB', owner: 'B', x: 10, y: 1, size: 2, hp: 80, maxHp: 80, armor: 5, era: 6 },
  ];
  const candidates = [
    { id: 'u1', type: 'militia', owner: 'A' as const, x: 3, y: 9, hp: 28, moved: false, acted: false, kills: 0 },
    { id: 'u2', type: 'archer', owner: 'A' as const, x: 2, y: 7, hp: 22, moved: false, acted: false, kills: 0 },
    { id: 'u3', type: 'knight', owner: 'A' as const, x: 4, y: 6, hp: 36, moved: false, acted: false, kills: 0 },
    { id: 'u4', type: 'militia', owner: 'A' as const, x: 5, y: 5, hp: 28, moved: false, acted: false, kills: 0 },
    { id: 'u5', type: 'archer', owner: 'A' as const, x: 4, y: 8, hp: 22, moved: false, acted: false, kills: 0 },
    { id: 'u6', type: 'tank', owner: 'B' as const, x: 8, y: 4, hp: 58, moved: false, acted: false, kills: 0 },
    { id: 'u7', type: 'tank', owner: 'B' as const, x: 9, y: 6, hp: 58, moved: false, acted: false, kills: 0 },
    { id: 'u8', type: 'rifleman', owner: 'B' as const, x: 7, y: 5, hp: 34, moved: false, acted: false, kills: 0 },
    { id: 'u9', type: 'commando', owner: 'B' as const, x: 10, y: 3, hp: 40, moved: false, acted: false, kills: 0 },
    { id: 'u10', type: 'artillery', owner: 'B' as const, x: 11, y: 2, hp: 32, moved: false, acted: false, kills: 0 },
  ];
  s.units = candidates.filter((u) => Boolean(s.unitTypes[u.type]));
  return s;
}

/** jsdom / 无 Canvas 环境下的静态沙盘兜底 */
function titleSandtable(): string {
  const terrain = ['pppppwpp', 'ppppwwhh', 'pffpwphh', 'pffwwppp', 'pppwpppp', 'pppwwppp', 'phppwppp', 'ppppwwpp'].join('');
  const pieces: Array<{ x: number; y: number; team: string; glyph: string; role: UnitRole }> = [
    { x: 1, y: 5, team: 'a', glyph: '戈', role: 'melee' },
    { x: 2, y: 4, team: 'a', glyph: '弓', role: 'ranged' },
    { x: 5, y: 2, team: 'b', glyph: '骑', role: 'melee' },
    { x: 6, y: 3, team: 'b', glyph: '坦', role: 'ranged' },
  ];
  return `<div class="title-sandtable" aria-hidden="true">
    ${Array.from(terrain, (kind) => `<i class="hero-tile hero-${kind}"></i>`).join('')}
    <span class="hero-city a" style="--x:0;--y:6">${unitInsignia('building')}</span>
    <span class="hero-city b" style="--x:6;--y:0">${unitInsignia('building')}</span>
    ${pieces.map((piece) => `<span class="hero-piece ${piece.team}" style="--x:${piece.x};--y:${piece.y}"><b>${piece.glyph}</b><i>${unitInsignia(piece.role)}</i></span>`).join('')}
  </div>`;
}

export function openTitle(host: HTMLElement, opts: TitleOptions): () => void {
  const doc = host.ownerDocument;
  const layer = doc.createElement('div');
  layer.className = 'title-screen';
  layer.addEventListener('keydown', e => cycleDialogTab(layer, e));
  const bgmOn = getBgmVolume() > 0.001;
  const betaSite = isBetaChannel();
  const rogue2On = isRogue2Enabled();
  layer.innerHTML = `
    <div class="title-world" aria-hidden="true">
      ${titleSandtable()}
    </div>
    <div class="title-scrim" aria-hidden="true"></div>

    <div class="title-corner-top">
      <button type="button" class="title-bgm-toggle" data-title-collection title="查看典藏图鉴与成就">
        ${uiIcon('trophy')}
        <span>典藏成就</span>
        <span class="title-col-badge" data-title-col-badge></span>
        <span class="title-col-dot" data-title-col-dot hidden></span>
      </button>
      <button type="button" class="title-bgm-toggle" data-title-jukebox title="打开原声音乐盒">
        <span aria-hidden="true">♪</span>
        <span>原声集</span>
      </button>
      <button type="button" class="title-bgm-toggle" data-title-bgm title="切换背景音乐">
        <span class="title-bgm-dot ${bgmOn ? 'on' : ''}" aria-hidden="true"></span>
        <span data-title-bgm-label>${bgmOn ? '配乐' : '静音'}</span>
      </button>
    </div>

    <div class="title-inner">
      <div class="title-copy">
        <div class="title-logo">
          <h1 class="title-name"><span>时代与</span><span>回旋镖</span></h1>
          <span class="title-seal" aria-hidden="true">战</span>
          ${betaSite ? '<span class="title-beta-pill" data-beta-badge>测试服 · 内部预览</span>' : ''}
        </div>
        <div class="title-rule" aria-hidden="true"></div>

        <nav class="title-actions" aria-label="主菜单">
          ${(() => {
            const lesson = `<button class="title-btn" data-title="tutorial"><span>${opts.continueLesson ? '继续教学' : '新手教程'}</span>${uiIcon('chevron')}</button>`;
            const tut = opts.onPickLesson && !opts.firstVisit
              ? `<div class="title-lessons">${lesson}<button class="title-btn" data-title="lessons">选课</button></div>`
              : lesson;
            const resume = opts.continueLabel
              ? `<button class="title-btn primary" data-title="continue"><span>继续</span><small></small>${uiIcon('chevron')}</button>`
              : '';
            const neu = `<button class="title-btn" data-title="new"><span>开始对局</span>${uiIcon('chevron')}</button>`;
            const slotsBtn = `<button class="title-btn title-slots-btn" data-title="slots"><span>存档槽</span>${uiIcon('chevron')}</button>`;
            const mainPair = opts.firstVisit
              ? tut.replace('class="title-btn"', 'class="title-btn primary"') + neu
              : neu.replace('class="title-btn"', 'class="title-btn primary"') + tut;
            return (resume ? resume + neu + tut : mainPair) + slotsBtn;
          })()}
          <button class="title-btn title-expedition" data-title="rogue">
            <i class="title-exp-ico" aria-hidden="true">${uiIcon('flag')}</i><span>${opts.expeditionInProgress ? '继续远征' : '远征搜掠'}</span>${uiIcon('chevron')}
          </button>
        </nav>

        <div class="title-links">
          <button data-title="borrow-loan" title="双队协作肉鸽：互借大将、继承招牌特性与高数值成长">借兵还将</button>
          <span class="title-sep" aria-hidden="true">·</span>
          ${rogue2On ? `<button data-title="rogue2" title="if 线：房间图 / 事件 / 商店">肉鸽 2.0</button>
          <span class="title-sep" aria-hidden="true">·</span>` : ''}
          <button data-title="online">联机对战</button>
          <span class="title-sep" aria-hidden="true">·</span>
          <button data-title="manual">规则手册</button>
          <span class="title-sep" aria-hidden="true">·</span>
          <details class="title-tools">
            <summary>更多</summary>
            <div class="title-tools-menu">
              <button data-title="editor">兵种编辑器</button>
              <button data-title="replay" title="选一份对局数据（.json）逐帧回看">复盘</button>
              <button data-title="export-save" title="章节和远征进度，不含普通棋局">导出进度</button>
              <button data-title="import-save" title="先预览，再合并章节与远征">导入进度</button>
              ${opts.onRestoreProgress ? '<button data-title="restore-progress">恢复上次导入前进度</button>' : ''}
            </div>
          </details>
        </div>
      </div>
    </div>

    <footer class="title-foot">
      <span class="title-ver">v${opts.version}${betaSite ? ' · 测试服' : ''}</span>
      ${opts.latest ? '<span class="title-latest"></span>' : ''}
    </footer>
  `;

  const latest = layer.querySelector('.title-latest');
  if (latest) latest.textContent = opts.latest ?? '';


  // 典藏与成就入口 + 实时计数/未读红点
  const colBtn = layer.querySelector<HTMLButtonElement>('[data-title-collection]');
  const colBadgeEl = layer.querySelector<HTMLElement>('[data-title-col-badge]');
  const colDotEl = layer.querySelector<HTMLElement>('[data-title-col-dot]');
  const syncTitleCollectionBtn = (): void => {
    try {
      const storage = win.localStorage;
      const ov = collectionOverview(
        readCollection(storage),
        readProgress(storage),
        loadRogueProgress(storage),
      );
      if (colBadgeEl) colBadgeEl.textContent = `${ov.unlockedCount}/${ov.totalAchievements}`;
      if (colDotEl) colDotEl.hidden = ov.unreadCount <= 0;
    } catch {
      if (colBadgeEl) colBadgeEl.textContent = '';
      if (colDotEl) colDotEl.hidden = true;
    }
  };
  syncTitleCollectionBtn();
  const unsubCol = subscribeCollection(syncTitleCollectionBtn);
  colBtn?.addEventListener('click', () => {
    openCollectionModal({ host: doc.body });
  });

  // 原声音乐盒入口 + 配乐一键开关
  const jukeboxBtn = layer.querySelector<HTMLButtonElement>('[data-title-jukebox]');
  jukeboxBtn?.addEventListener('click', () => {
    openMusicBox();
  });

  const bgmBtn = layer.querySelector<HTMLButtonElement>('[data-title-bgm]');
  const bgmLabelEl = layer.querySelector<HTMLElement>('[data-title-bgm-label]');
  const bgmDot = layer.querySelector<HTMLElement>('.title-bgm-dot');
  let lastNonZeroBgm = getBgmVolume() > 0.001 ? getBgmVolume() : 0.45;
  const syncTitleBgmBtn = (): void => {
    const nowOn = getBgmVolume() > 0.001;
    if (bgmLabelEl) bgmLabelEl.textContent = nowOn ? '配乐' : '静音';
    bgmDot?.classList.toggle('on', nowOn);
  };
  const unsubBgm = subscribeBgm(syncTitleBgmBtn);
  bgmBtn?.addEventListener('click', () => {
    const cur = getBgmVolume();
    if (cur > 0.001) {
      lastNonZeroBgm = cur;
      setBgmVolume(0);
    } else {
      setBgmVolume(lastNonZeroBgm);
    }
    syncTitleBgmBtn();
  });

  const win = doc.defaultView ?? window;

  // 真机浏览器：渲染全屏 3D 斜俯视实时沙盘背景（有存档则实景呈现当前战局，无存档则展示 14×14 跨时代大战场）
  let dioramaCanvas: HTMLCanvasElement | null = null;
  const worldEl = layer.querySelector<HTMLElement>('.title-world');
  const prior = opts.preview;
  if (worldEl && typeof win.CanvasRenderingContext2D === 'function') {
    win.requestAnimationFrame(() => win.setTimeout(() => {
      if (!worldEl.isConnected) return;
      void import('./angled-board.ts').then(({ createAngledBoard }) => {
        if (!worldEl.isConnected) return;
        const canvas = doc.createElement('canvas');
        canvas.className = 'title-world-canvas';
        const angled = createAngledBoard(canvas, { cacheGround: false });
        if (!angled) return;

        const saveView = prior ? viewOnBoard(prior.view, EARTH) : null;
        const canShowSaveIso = !!saveView && saveView.state.w <= 24 && saveView.state.h <= 24;
        if (canShowSaveIso && saveView) {
          angled.draw(saveView, undefined, undefined, loadTerrainRelief(win));
        } else {
          const diorama = buildTitleDioramaState();
          angled.draw(playerView(diorama, 'A'));
        }
        worldEl.innerHTML = '';
        worldEl.appendChild(canvas);
        dioramaCanvas = canvas;
      }).catch((error) => console.warn('[首页] 全屏立体沙盘加载失败', error));
    }, 0));
  }

  let closed = false;
  const close = (): void => {
    if (closed) return;
    closed = true;
    unsubBgm();
    unsubCol();
    if (dioramaCanvas) dioramaCanvas.hidden = true;
    layer.remove();
    win.removeEventListener('keydown', onKey);
    opts.onClose?.();
  };
  const onKey = (e: KeyboardEvent): void => {
    if (e.key !== 'Escape' || !opts.hasSave || doc.querySelector('.mbox-mask, .modal-mask, .slots-mask')) return;
    if (opts.continueLabel) opts.onContinue();
    else close();
  };
  win.addEventListener('keydown', onKey);

  layer.addEventListener('click', (e) => {
    const btn = (e.target as HTMLElement).closest<HTMLElement>('[data-title]');
    if (!btn || (btn as HTMLButtonElement).disabled) return;
    switch (btn.dataset.title) {
      case 'new':
        close();
        opts.onNew();
        break;
      case 'tutorial':
        close();
        opts.onTutorial();
        break;
      case 'lessons':
        close();
        opts.onPickLesson?.();
        break;
      case 'continue':
        opts.onContinue();
        break;
      case 'slots':
        opts.saveSlots?.();
        break;
      case 'rogue':
        close();
        opts.onRogue?.();
        break;
      case 'borrow-loan':
        close();
        void import('../borrow-loan/mount.ts').then((m) => m.openBorrowLoan());
        break;
      case 'rogue2':
        if (!isRogue2Enabled()) break;
        close();
        void import('../roguelike/mount.ts').then((m) => m.openRogue2());
        break;
      case 'online':
        close();
        opts.onOnline();
        break;
      case 'manual':
        opts.onManual();
        break;
      case 'editor':
        opts.onEditor();
        break;
      case 'replay':
        close();
        opts.onReplay();
        break;
      case 'export-save':
        opts.onExportSave?.();
        break;
      case 'restore-progress':
        opts.onRestoreProgress?.();
        break;
      case 'import-save':
        opts.onImportSave?.();
        break;
    }
  });

  const resumeLabel = layer.querySelector('[data-title="continue"] small');
  if (resumeLabel) {
    const now = doc.createElement('span');
    now.textContent = opts.continueLabel ?? '';
    resumeLabel.appendChild(now);
    if (opts.lastEvent) {
      const line = doc.createElement('span');
      line.className = 'title-last-event';
      line.textContent = opts.lastEvent;
      line.title = opts.lastEvent;
      resumeLabel.appendChild(line);
    }
  }
  host.appendChild(layer);
  syncBgmTitle();
  layer.querySelector<HTMLButtonElement>('.title-btn.primary')?.focus();
  return close;
}
