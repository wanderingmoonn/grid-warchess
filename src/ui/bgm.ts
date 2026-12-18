/**
 * 全时代同主旋律背景音乐（BGM）播放器（《Crown of Ash》102 BPM · C 小调 · 32 小节无缝循环套曲）。
 *
 * 设计要点：
 * - 六首时代曲目拥有完全一致的拍速（102 BPM）与循环长度（75.294 秒），升级时代时按当前播放进度
 *   同步衔接（1.4 秒等功率交叉淡化），实现《文明 6》式的同拍平滑变奏切歌；
 * - 遵守浏览器自动播放策略：首次被拦截时挂一次性 pointerdown / keydown 解锁监听，玩家任意点击即刻出声；
 * - 切到后台标签页时自动暂停、切回自动续播；jsdom/无音频环境下静默跳过，不干扰测试。
 */

import type { GameState, PlayerId } from '../core/types.ts';

const BGM_VOLUME_KEY = 'warchess:bgm:v1';
const DEFAULT_BGM_VOLUME = 0.45;
const LOOP_DURATION_SEC = (32 * 4 * 60) / 102; // 75.2941s
const CROSSFADE_MS = 1400;

const ERA_TRACKS: Readonly<Record<number, string>> = {
  1: '/audio/bgm/era1_bronze.mp3',
  2: '/audio/bgm/era2_iron.mp3',
  3: '/audio/bgm/era3_medieval.mp3',
  4: '/audio/bgm/era4_industrial.mp3',
  5: '/audio/bgm/era5_mechanized.mp3',
  6: '/audio/bgm/era6_modern.mp3',
};

function clampEra(era: number): number {
  if (!Number.isFinite(era)) return 1;
  return Math.max(1, Math.min(6, Math.round(era)));
}

export function loadBgmVolume(): number {
  try {
    const raw = localStorage.getItem(BGM_VOLUME_KEY);
    if (raw === null) return DEFAULT_BGM_VOLUME;
    const v = Number(raw);
    return Number.isFinite(v) && v >= 0 && v <= 1 ? v : DEFAULT_BGM_VOLUME;
  } catch {
    return DEFAULT_BGM_VOLUME;
  }
}

export function saveBgmVolume(v: number): void {
  try {
    localStorage.setItem(BGM_VOLUME_KEY, String(Math.min(1, Math.max(0, v))));
  } catch {
    // 隐私模式或测试环境忽略
  }
}

export function bgmLabel(volume: number): string {
  return volume <= 0.001 ? '背景音乐 关' : `背景音乐 ${Math.round(volume * 100)}%`;
}

/**
 * 推导当前局面对应的配乐时代（1~6）：
 * 优先取当前玩家存活主城的最高时代；若无城（如无城护送关/刚开局）回退全场最高城时代或 startEra。
 */
export function eraForBgm(state: GameState, owner?: PlayerId | null): number {
  let ownMax = 0;
  let allMax = 0;
  for (const c of state.cities) {
    if (c.ruined) continue;
    if (c.era > allMax) allMax = c.era;
    if (owner && c.owner === owner && c.era > ownMax) ownMax = c.era;
  }
  const era = ownMax || allMax || state.config.startEra || 1;
  return clampEra(era);
}

function canPlayAudio(): boolean {
  if (typeof window === 'undefined' || typeof Audio === 'undefined') return false;
  if (typeof navigator !== 'undefined' && /jsdom/i.test(navigator.userAgent ?? '')) return false;
  return true;
}

let bgmVolume = loadBgmVolume();
let targetEra = 0;
let activeEra = 0;
let activeAudio: HTMLAudioElement | null = null;
let fadingOutAudio: HTMLAudioElement | null = null;
let fadeTimer: number | null = null;
let unlocked = false;
let listenersAttached = false;
let pausedByVisibility = false;

function stopFade(): void {
  if (fadeTimer !== null) {
    window.clearInterval(fadeTimer);
    fadeTimer = null;
  }
  if (fadingOutAudio) {
    try {
      fadingOutAudio.pause();
      fadingOutAudio.src = '';
    } catch {
      // ignore
    }
    fadingOutAudio = null;
  }
}

function attachGlobalListeners(): void {
  if (listenersAttached || !canPlayAudio()) return;
  listenersAttached = true;

  const onUserGesture = (): void => {
    if (unlocked) return;
    unlocked = true;
    window.removeEventListener('pointerdown', onUserGesture, true);
    window.removeEventListener('keydown', onUserGesture, true);
    if (bgmVolume > 0 && targetEra > 0) {
      if (activeAudio && activeEra === targetEra) {
        activeAudio.volume = bgmVolume;
        void activeAudio.play().catch(() => {});
      } else {
        startEraTrack(targetEra);
      }
    }
  };
  window.addEventListener('pointerdown', onUserGesture, true);
  window.addEventListener('keydown', onUserGesture, true);

  document.addEventListener('visibilitychange', () => {
    if (!activeAudio) return;
    if (document.hidden) {
      if (!activeAudio.paused) {
        pausedByVisibility = true;
        activeAudio.pause();
      }
    } else if (pausedByVisibility) {
      pausedByVisibility = false;
      if (bgmVolume > 0) void activeAudio.play().catch(() => {});
    }
  });
}

function startEraTrack(era: number): void {
  if (!canPlayAudio()) return;
  const clamped = clampEra(era);
  const url = ERA_TRACKS[clamped];
  if (!url) return;

  if (activeEra === clamped && activeAudio) {
    activeAudio.volume = bgmVolume;
    if (bgmVolume > 0 && activeAudio.paused && !document.hidden) {
      void activeAudio.play().catch(() => {
        unlocked = false;
      });
    }
    return;
  }

  stopFade();
  const prev = activeAudio;
  const prevTime = prev && Number.isFinite(prev.currentTime) ? prev.currentTime : 0;

  const next = new Audio(url);
  next.loop = true;
  next.preload = 'auto';
  next.volume = prev ? 0 : bgmVolume;

  const syncPhase = (): void => {
    if (prev && prevTime > 0.05) {
      try {
        const dur = Number.isFinite(next.duration) && next.duration > 1 ? next.duration : LOOP_DURATION_SEC;
        next.currentTime = prevTime % dur;
      } catch {
        // ignore seek before ready
      }
    }
  };
  next.addEventListener('loadedmetadata', syncPhase, { once: true });

  activeAudio = next;
  activeEra = clamped;

  if (bgmVolume <= 0 || document.hidden) {
    if (prev) {
      try {
        prev.pause();
        prev.src = '';
      } catch {
        // ignore
      }
    }
    return;
  }

  const playPromise = next.play();
  if (playPromise && typeof playPromise.then === 'function') {
    playPromise
      .then(() => {
        unlocked = true;
        if (!prev) {
          next.volume = bgmVolume;
          return;
        }
        // 1.4 秒等功率交叉淡化，实现同拍平滑跨时代切歌
        fadingOutAudio = prev;
        const startVolume = prev.volume;
        const t0 = performance.now();
        fadeTimer = window.setInterval(() => {
          const p = Math.min(1, (performance.now() - t0) / CROSSFADE_MS);
          const fadeIn = Math.sin(p * Math.PI * 0.5);
          const fadeOut = Math.cos(p * Math.PI * 0.5);
          if (activeAudio === next) next.volume = Math.min(1, Math.max(0, bgmVolume * fadeIn));
          if (fadingOutAudio === prev) prev.volume = Math.min(1, Math.max(0, startVolume * fadeOut));
          if (p >= 1) stopFade();
        }, 40);
      })
      .catch(() => {
        // 浏览器自动播放限制：等待首次点击/按键后由 onUserGesture 续播
        unlocked = false;
        if (prev) {
          try {
            prev.pause();
            prev.src = '';
          } catch {
            // ignore
          }
        }
      });
  }
}

/** 同步当前对局时代对应的背景音乐（若时代未变则零开销直接返回） */
export function syncBgmEra(era: number): void {
  if (!canPlayAudio()) return;
  attachGlobalListeners();
  const clamped = clampEra(era);
  targetEra = clamped;
  if (bgmVolume <= 0) return;
  if (activeEra === clamped && activeAudio) return;
  startEraTrack(clamped);
}

/** 实时调整背景音乐音量（0 = 静音暂停，>0 = 立即恢复并生效） */
export function setBgmVolume(volume: number): void {
  bgmVolume = Math.min(1, Math.max(0, volume));
  saveBgmVolume(bgmVolume);
  if (!canPlayAudio()) return;
  attachGlobalListeners();
  if (bgmVolume <= 0.001) {
    stopFade();
    if (activeAudio) activeAudio.pause();
    return;
  }
  if (activeAudio && activeEra === (targetEra || activeEra)) {
    activeAudio.volume = bgmVolume;
    if (activeAudio.paused && !document.hidden) {
      void activeAudio.play().catch(() => {});
    }
  } else if (targetEra > 0) {
    startEraTrack(targetEra);
  }
}

export function getBgmVolume(): number {
  return bgmVolume;
}
