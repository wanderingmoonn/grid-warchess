/**
 * 原声音乐盒（Soundtrack / Jukebox）弹窗。
 *
 * 展示游戏当前已接入的全部原声配乐（含曲名、英文副题、分类与适用场景），
 * 支持点击试听、暂停/继续、上下曲切换、进度拖拽、单曲/列表循环，以及一键恢复随场景自动配乐。
 */

import {
  getBgmCatalog,
  getBgmPlaybackState,
  playBgmManual,
  resumeAutoBgm,
  seekBgm,
  setBgmManualMode,
  setBgmVolume,
  subscribeBgm,
  toggleBgmPause,
  type BgmCategory,
  type BgmTrackId,
} from './bgm.ts';
import { uiIcon } from './icons.ts';

type FilterKind = '全部' | BgmCategory;

const FILTERS: readonly FilterKind[] = ['全部', '序曲', '远征', '时代战歌', '扩展变奏', '场景配乐', '特殊事件', '典藏'];

function fmtTime(sec: number): string {
  if (!Number.isFinite(sec) || sec < 0) return '0:00';
  const s = Math.floor(sec);
  const m = Math.floor(s / 60);
  const r = s % 60;
  return `${m}:${r < 10 ? '0' : ''}${r}`;
}

function escapeHtml(text: string): string {
  return text.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c] ?? c);
}

let activeClose: (() => void) | null = null;

/** 打开原声音乐盒弹窗（若已打开则直接复用并置顶） */
export function openMusicBox(): () => void {
  if (activeClose) {
    activeClose();
    activeClose = null;
  }

  const catalog = getBgmCatalog();
  let filter: FilterKind = '全部';
  let seeking = false;

  const mask = document.createElement('div');
  mask.className = 'modal-mask mbox-mask';
  mask.innerHTML = `
    <div class="modal mbox-modal" role="dialog" aria-modal="true" aria-label="原声音乐盒">
      <div class="modal-head mbox-head">
        <div>
          <h2 class="mbox-title">原声音乐盒</h2>
          <p class="mbox-sub">《时代与回旋镖》收录原声 · 共 ${catalog.length} 首</p>
        </div>
        <button type="button" class="wiki-close mbox-close" data-act="cancel" aria-label="关闭">${uiIcon('close')}</button>
      </div>

      <div class="mbox-now">
        <div class="mbox-now-top">
          <div class="mbox-now-meta">
            <div class="mbox-now-title-row">
              <span class="mbox-now-title" data-mbox-title>—</span>
              <span class="mbox-mode-badge" data-mbox-badge>随场景自动</span>
            </div>
            <div class="mbox-now-sub" data-mbox-sub>点击下方任意曲目开始试听</div>
          </div>
          <button type="button" class="btn btn-sm mbox-auto-btn" data-mbox-act="auto" hidden>恢复自动配乐</button>
        </div>

        <div class="mbox-progress-row">
          <span class="mbox-time" data-mbox-cur>0:00</span>
          <input type="range" class="mbox-seek" min="0" max="100" step="0.5" value="0" data-mbox-seek aria-label="播放进度" />
          <span class="mbox-time" data-mbox-dur>0:00</span>
        </div>

        <div class="mbox-controls">
          <div class="mbox-transport">
            <button type="button" class="btn btn-sm mbox-ctrl-btn" data-mbox-act="prev" title="上一首" aria-label="上一首">⏮</button>
            <button type="button" class="btn btn-sm primary mbox-play-btn" data-mbox-act="toggle" aria-label="播放或暂停">▶ 播放</button>
            <button type="button" class="btn btn-sm mbox-ctrl-btn" data-mbox-act="next" title="下一首" aria-label="下一首">⏭</button>
            <button type="button" class="btn btn-sm mbox-loop-btn" data-mbox-act="loop-mode" title="切换循环方式">单曲循环</button>
          </div>
          <div class="mbox-vol">
            <span class="mbox-vol-ico" aria-hidden="true">♪</span>
            <input type="range" class="set-range mbox-vol-range" min="0" max="100" step="5" value="45" data-mbox-vol aria-label="背景音乐音量" />
            <span class="mbox-vol-pct" data-mbox-vol-pct>45%</span>
          </div>
        </div>
      </div>

      <div class="mbox-filters" role="tablist" aria-label="曲目分类">
        ${FILTERS.map((f) => `<button type="button" class="mbox-filter${f === filter ? ' active' : ''}" data-mbox-filter="${f}" role="tab" aria-selected="${f === filter}">${f}</button>`).join('')}
      </div>

      <div class="mbox-list" data-mbox-list></div>
    </div>
  `;

  const titleEl = mask.querySelector<HTMLElement>('[data-mbox-title]')!;
  const subEl = mask.querySelector<HTMLElement>('[data-mbox-sub]')!;
  const badgeEl = mask.querySelector<HTMLElement>('[data-mbox-badge]')!;
  const autoBtn = mask.querySelector<HTMLButtonElement>('[data-mbox-act="auto"]')!;
  const curEl = mask.querySelector<HTMLElement>('[data-mbox-cur]')!;
  const durEl = mask.querySelector<HTMLElement>('[data-mbox-dur]')!;
  const seekEl = mask.querySelector<HTMLInputElement>('[data-mbox-seek]')!;
  const playBtn = mask.querySelector<HTMLButtonElement>('[data-mbox-act="toggle"]')!;
  const loopBtn = mask.querySelector<HTMLButtonElement>('[data-mbox-act="loop-mode"]')!;
  const volEl = mask.querySelector<HTMLInputElement>('[data-mbox-vol]')!;
  const volPctEl = mask.querySelector<HTMLElement>('[data-mbox-vol-pct]')!;
  const listEl = mask.querySelector<HTMLElement>('[data-mbox-list]')!;

  function renderList(): void {
    const snap = getBgmPlaybackState();
    const visible = filter === '全部' ? catalog : catalog.filter((t) => t.category === filter);
    listEl.innerHTML = visible
      .map((t) => {
        const idx = catalog.indexOf(t) + 1;
        const active = snap.trackId === t.id;
        const playing = active && snap.playing;
        return `
          <button type="button" class="mbox-item${active ? ' active' : ''}${playing ? ' playing' : ''}" data-mbox-track="${t.id}">
            <span class="mbox-idx">
              ${playing ? '<span class="mbox-eq" aria-hidden="true"><i></i><i></i><i></i></span>' : `${idx < 10 ? '0' : ''}${idx}`}
            </span>
            <span class="mbox-item-main">
              <span class="mbox-item-name">
                <strong>${escapeHtml(t.title)}</strong>
                <em>${escapeHtml(t.subtitle)}</em>
              </span>
              <span class="mbox-item-scene">${escapeHtml(t.scene)}</span>
            </span>
            <span class="mbox-item-right">
              <span class="mbox-cat">${t.category}${t.oneShot ? ' · 单次' : ''}</span>
              <span class="mbox-dur">${fmtTime(t.durationSec)}</span>
            </span>
          </button>
        `;
      })
      .join('');
  }

  function syncNowPlaying(): void {
    const snap = getBgmPlaybackState();
    if (snap.meta) {
      titleEl.textContent = snap.meta.title;
      subEl.textContent = `${snap.meta.subtitle} · ${snap.meta.scene}`;
    } else {
      titleEl.textContent = '未在播放';
      subEl.textContent = '点击下方任意曲目开始试听';
    }
    badgeEl.textContent = snap.isManual ? '手动点播' : '随场景自动';
    badgeEl.classList.toggle('manual', snap.isManual);
    autoBtn.hidden = !snap.isManual;

    playBtn.textContent = snap.playing ? '⏸ 暂停' : '▶ 播放';
    loopBtn.textContent = snap.manualMode === 'loop' ? '单曲循环' : '列表顺序';
    loopBtn.classList.toggle('active', snap.manualMode === 'list');

    const pct = Math.round(snap.volume * 100);
    volEl.value = String(pct);
    volPctEl.textContent = pct <= 0 ? '静音' : `${pct}%`;

    if (!seeking) {
      const dur = snap.duration > 0 ? snap.duration : 100;
      seekEl.max = String(dur);
      seekEl.value = String(Math.min(dur, snap.currentTime));
      curEl.textContent = fmtTime(snap.currentTime);
      durEl.textContent = fmtTime(snap.duration);
    }

    // 原位同步列表激活态与播放动画，不重置滚动条
    listEl.querySelectorAll<HTMLButtonElement>('[data-mbox-track]').forEach((btn) => {
      const id = btn.dataset.mboxTrack as BgmTrackId;
      const active = snap.trackId === id;
      const playing = active && snap.playing;
      btn.classList.toggle('active', active);
      btn.classList.toggle('playing', playing);
      const idxEl = btn.querySelector<HTMLElement>('.mbox-idx');
      if (idxEl) {
        const idx = catalog.findIndex((t) => t.id === id) + 1;
        idxEl.innerHTML = playing
          ? '<span class="mbox-eq" aria-hidden="true"><i></i><i></i><i></i></span>'
          : `${idx < 10 ? '0' : ''}${idx}`;
      }
    });
  }

  function stepTrack(delta: number): void {
    const snap = getBgmPlaybackState();
    const curIdx = catalog.findIndex((t) => t.id === snap.trackId);
    const nextIdx = curIdx < 0 ? 0 : (curIdx + delta + catalog.length) % catalog.length;
    playBgmManual(catalog[nextIdx]!.id);
  }

  const close = (): void => {
    window.clearInterval(timer);
    unsub();
    window.removeEventListener('keydown', onKey);
    mask.remove();
    if (activeClose === close) activeClose = null;
  };
  activeClose = close;

  const onKey = (e: KeyboardEvent): void => {
    if (e.key === 'Escape') close();
  };
  window.addEventListener('keydown', onKey);

  mask.addEventListener('click', (e) => {
    const target = e.target as HTMLElement;
    if (target === mask || target.closest('[data-act="cancel"]')) {
      close();
      return;
    }

    const filterBtn = target.closest<HTMLButtonElement>('[data-mbox-filter]');
    if (filterBtn) {
      filter = filterBtn.dataset.mboxFilter as FilterKind;
      mask.querySelectorAll<HTMLButtonElement>('[data-mbox-filter]').forEach((b) => {
        const on = b === filterBtn;
        b.classList.toggle('active', on);
        b.setAttribute('aria-selected', String(on));
      });
      renderList();
      return;
    }

    const trackBtn = target.closest<HTMLButtonElement>('[data-mbox-track]');
    if (trackBtn) {
      const id = trackBtn.dataset.mboxTrack as BgmTrackId;
      const snap = getBgmPlaybackState();
      if (snap.isManual && snap.trackId === id) {
        toggleBgmPause();
      } else {
        playBgmManual(id);
      }
      syncNowPlaying();
      return;
    }

    const act = target.closest<HTMLElement>('[data-mbox-act]')?.dataset.mboxAct;
    if (act === 'toggle') {
      toggleBgmPause();
      syncNowPlaying();
    } else if (act === 'prev') {
      stepTrack(-1);
      syncNowPlaying();
    } else if (act === 'next') {
      stepTrack(1);
      syncNowPlaying();
    } else if (act === 'auto') {
      resumeAutoBgm();
      syncNowPlaying();
    } else if (act === 'loop-mode') {
      const snap = getBgmPlaybackState();
      setBgmManualMode(snap.manualMode === 'loop' ? 'list' : 'loop');
      syncNowPlaying();
    }
  });

  seekEl.addEventListener('pointerdown', () => {
    seeking = true;
  });
  seekEl.addEventListener('input', () => {
    curEl.textContent = fmtTime(Number(seekEl.value));
  });
  const commitSeek = (): void => {
    seeking = false;
    seekBgm(Number(seekEl.value));
    syncNowPlaying();
  };
  seekEl.addEventListener('change', commitSeek);
  seekEl.addEventListener('pointerup', commitSeek);

  volEl.addEventListener('input', () => {
    setBgmVolume(Number(volEl.value) / 100);
    syncNowPlaying();
  });

  renderList();
  syncNowPlaying();

  const unsub = subscribeBgm(() => syncNowPlaying());
  const timer = window.setInterval(() => syncNowPlaying(), 250);

  document.body.appendChild(mask);
  return close;
}
