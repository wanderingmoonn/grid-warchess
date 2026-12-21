/**
 * 全时代同主旋律背景音乐（BGM）播放器（《Crown of Ash》102 BPM · C 小调 · 32 小节无缝循环套曲）。
 *
 * 设计要点：
 * - 六首时代曲目拥有完全一致的拍速（102 BPM）与循环长度（75.294 秒），升级时代时按当前播放进度
 *   同步衔接（1.4 秒等功率交叉淡化），实现《文明 6》式的同拍平滑变奏切歌；
 * - 遵守浏览器自动播放策略：首次被拦截时挂一次性 pointerdown / keydown 解锁监听，玩家任意点击即刻出声；
 * - **后台/失焦续播**（2026-12-19 用户）：切到别的窗口、看规则书、最小化时都接着放，
 *   不再因为 `visibilitychange` 暂停（旧行为：失焦就暂停，玩家一打开规则书音乐就断）；
 * - jsdom/无音频环境下静默跳过，不干扰测试。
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
const MUSOU_FINAL_WAVE_TRACK = '/audio/bgm/musou_final_wave.mp3';
const TITLE_THEME_TRACK = '/audio/bgm/title_theme.mp3';
const HERO_DEBUT_TRACK = '/audio/bgm/hero_debut.mp3';
const CITY_FALL_TRACK = '/audio/bgm/city_fall.mp3';
const EXPEDITION_DORIAN_TRACK = '/audio/bgm/expedition_dorian.mp3';
const CHRONICLE_MEDIEVAL_TRACK = '/audio/bgm/chronicle_medieval.mp3';
const GRAND_STRATEGY_TRACK = '/audio/bgm/grand_strategy.mp3';
const IRON_DAWN_BRONZE_TRACK = '/audio/bgm/iron_dawn_bronze.mp3';
const IRON_DAWN_IRON_TRACK = '/audio/bgm/iron_dawn_iron.mp3';

export type BgmTrackId =
  | `era:${number}`
  | 'musou:final'
  | 'title'
  | 'hero:debut'
  | 'city:fall'
  | 'expedition'
  | 'archive:chronicle'
  | 'archive:grand'
  | 'archive:iron-dawn-bronze'
  | 'archive:iron-dawn-iron';

export type BgmCategory = '序曲' | '远征' | '时代战歌' | '特殊事件' | '典藏';

export interface BgmTrackMeta {
  readonly id: BgmTrackId;
  readonly title: string;
  readonly subtitle: string;
  readonly category: BgmCategory;
  readonly scene: string;
  readonly url: string;
  readonly durationSec: number;
  readonly oneShot?: boolean;
}

export const BGM_CATALOG: readonly BgmTrackMeta[] = [
  {
    id: 'title',
    title: '孤号启征',
    subtitle: 'Horn of the Horizon',
    category: '序曲',
    scene: '首页主题曲 · 圆号独奏序章',
    url: TITLE_THEME_TRACK,
    durationSec: 155,
  },
  {
    id: 'expedition',
    title: '古道多利亚',
    subtitle: 'Ancient Road in D Dorian',
    category: '远征',
    scene: '远征营地与行军整备 · 古调式行旅',
    url: EXPEDITION_DORIAN_TRACK,
    durationSec: 113,
  },
  {
    id: 'era:1',
    title: '余烬之冠 · 青铜纪',
    subtitle: 'Crown of Ash — Bronze',
    category: '时代战歌',
    scene: 'E1 青铜时代 · 沉稳战鼓与古铜号角',
    url: ERA_TRACKS[1]!,
    durationSec: 75,
  },
  {
    id: 'era:2',
    title: '余烬之冠 · 铁器纪',
    subtitle: 'Crown of Ash — Iron',
    category: '时代战歌',
    scene: 'E2 铁器时代 · 铁甲列阵与弦乐推进',
    url: ERA_TRACKS[2]!,
    durationSec: 75,
  },
  {
    id: 'era:3',
    title: '余烬之冠 · 封建纪',
    subtitle: 'Crown of Ash — Medieval',
    category: '时代战歌',
    scene: 'E3 中世纪 · 旗帜与重骑交响',
    url: ERA_TRACKS[3]!,
    durationSec: 75,
  },
  {
    id: 'era:4',
    title: '余烬之冠 · 工业纪',
    subtitle: 'Crown of Ash — Industrial',
    category: '时代战歌',
    scene: 'E4 工业时代 · 齿轮律动与铜管齐鸣',
    url: ERA_TRACKS[4]!,
    durationSec: 75,
  },
  {
    id: 'era:5',
    title: '余烬之冠 · 机械纪',
    subtitle: 'Crown of Ash — Mechanized',
    category: '时代战歌',
    scene: 'E5 机械化时代 · 钢铁洪流与战地脉冲',
    url: ERA_TRACKS[5]!,
    durationSec: 75,
  },
  {
    id: 'era:6',
    title: '余烬之冠 · 现代纪',
    subtitle: 'Crown of Ash — Modern',
    category: '时代战歌',
    scene: 'E6 现代/未来 · 蒸汽波合成器变奏',
    url: ERA_TRACKS[6]!,
    durationSec: 75,
  },
  {
    id: 'hero:debut',
    title: '孤胆破阵',
    subtitle: 'Banner of the First Hero',
    category: '特殊事件',
    scene: '首个英雄单位登场 · 一次性战歌',
    url: HERO_DEBUT_TRACK,
    durationSec: 118,
    oneShot: true,
  },
  {
    id: 'city:fall',
    title: '破城铁律',
    subtitle: 'Iron March of the Breach',
    category: '特殊事件',
    scene: '首次破城 · 一次性战歌',
    url: CITY_FALL_TRACK,
    durationSec: 61,
    oneShot: true,
  },
  {
    id: 'musou:final',
    title: '背水终章',
    subtitle: 'Last Stand of the Horde',
    category: '特殊事件',
    scene: '无双模式末波决战 · 终局死守',
    url: MUSOU_FINAL_WAVE_TRACK,
    durationSec: 120,
  },
  {
    id: 'archive:chronicle',
    title: '铁壁棋局',
    subtitle: 'Chronicle of the Keep',
    category: '典藏',
    scene: '原声集收录 · 中世纪战棋变奏',
    url: CHRONICLE_MEDIEVAL_TRACK,
    durationSec: 116,
  },
  {
    id: 'archive:grand',
    title: '大略经纬',
    subtitle: 'Grand Strategy Horizon',
    category: '典藏',
    scene: '原声集收录 · 宏大战略战棋变奏',
    url: GRAND_STRATEGY_TRACK,
    durationSec: 108,
  },
  {
    id: 'archive:iron-dawn-bronze',
    title: '铁晓 · 青铜初曦',
    subtitle: 'Iron Dawn — Bronze',
    category: '典藏',
    scene: '原声集收录 · 铁晓主题青铜变奏',
    url: IRON_DAWN_BRONZE_TRACK,
    durationSec: 69,
  },
  {
    id: 'archive:iron-dawn-iron',
    title: '铁晓 · 砺刃纪',
    subtitle: 'Iron Dawn — Iron Age',
    category: '典藏',
    scene: '原声集收录 · 铁晓主题铁器变奏',
    url: IRON_DAWN_IRON_TRACK,
    durationSec: 69,
  },
];

const BGM_BY_ID: ReadonlyMap<BgmTrackId, BgmTrackMeta> = new Map(BGM_CATALOG.map((t) => [t.id, t]));

export function getBgmCatalog(): readonly BgmTrackMeta[] {
  return BGM_CATALOG;
}

export function getBgmTrackMeta(id: BgmTrackId | null): BgmTrackMeta | undefined {
  return id ? BGM_BY_ID.get(id) : undefined;
}

function trackUrl(id: BgmTrackId): string | undefined {
  if (id === 'title') return TITLE_THEME_TRACK;
  if (id === 'expedition') return EXPEDITION_DORIAN_TRACK;
  if (id === 'hero:debut') return HERO_DEBUT_TRACK;
  if (id === 'city:fall') return CITY_FALL_TRACK;
  if (id === 'musou:final') return MUSOU_FINAL_WAVE_TRACK;
  if (id === 'archive:chronicle') return CHRONICLE_MEDIEVAL_TRACK;
  if (id === 'archive:grand') return GRAND_STRATEGY_TRACK;
  if (id === 'archive:iron-dawn-bronze') return IRON_DAWN_BRONZE_TRACK;
  if (id === 'archive:iron-dawn-iron') return IRON_DAWN_IRON_TRACK;
  const era = Number(id.slice(4));
  return ERA_TRACKS[clampEra(era)];
}

function isOneShotTrack(id: BgmTrackId): boolean {
  return id === 'hero:debut' || id === 'city:fall';
}

function isEraTrack(id: BgmTrackId | null): boolean {
  return Boolean(id && id.startsWith('era:'));
}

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

/**
 * 判断当前是否处于无双模式的最后一波出怪阶段：
 * 查关卡事件表里最后一个 `musou-wave-*` 刷兵事件（按回合 `when.at` 最大，同回合取靠后者），
 * 一旦该事件写入 `state.levelState.fired`，即视为进入末波决战。
 */
export function isMusouFinalWave(state: GameState): boolean {
  const level = state.config.level;
  if (!level?.musou || !level.events?.length) return false;
  let lastWaveId: string | null = null;
  let lastWaveTurn = -Infinity;
  for (const ev of level.events) {
    if (!ev.id.startsWith('musou-wave-')) continue;
    const at = 'kind' in ev.when && ev.when.kind === 'turn' ? ev.when.at : -Infinity;
    if (at >= lastWaveTurn) {
      lastWaveTurn = at;
      lastWaveId = ev.id;
    }
  }
  if (!lastWaveId) return false;
  return Boolean(state.levelState?.fired?.includes(lastWaveId));
}

/** 判断当前场上是否存在存活的英雄单位 */
export function hasHeroUnit(state: GameState): boolean {
  for (const u of state.units) {
    if (u.hp > 0 && state.unitTypes[u.type]?.hero) return true;
  }
  return false;
}

/** 统计当前局面已陷落的城池数量（废墟、曾被攻占，或归属偏离建局原主） */
export function fallenCityCount(state: GameState): number {
  let n = 0;
  for (const c of state.cities) {
    if (c.ruined || c.capturedTurn !== undefined || (c.originOwner !== undefined && c.owner !== c.originOwner)) {
      n += 1;
    }
  }
  return n;
}

/** 根据当前对局状态选择应播放的 BGM 曲目 ID（无双末波优先，其余按时代选曲）。 */
export function bgmTrackForState(state: GameState, owner?: PlayerId | null): BgmTrackId {
  if (isMusouFinalWave(state)) return 'musou:final';
  return `era:${eraForBgm(state, owner)}`;
}

function canPlayAudio(): boolean {
  if (typeof window === 'undefined' || typeof Audio === 'undefined') return false;
  if (typeof navigator !== 'undefined' && /jsdom/i.test(navigator.userAgent ?? '')) return false;
  return true;
}

let bgmVolume = loadBgmVolume();
let targetTrack: BgmTrackId | null = null;
let activeTrack: BgmTrackId | null = null;
let activeAudio: HTMLAudioElement | null = null;
let fadingOutAudio: HTMLAudioElement | null = null;
let fadeTimer: number | null = null;
let unlocked = false;
let listenersAttached = false;
let oneShotActive = false;
let returnTrack: BgmTrackId | null = null;
let heroMatchKey: string | null = null;
let heroHadBefore = false;
let heroDebutPlayed = false;
let prevFallenCities = 0;
let cityFallPlayed = false;
let heroLastTurn = -1;
let manualTrack: BgmTrackId | null = null;
let manualMode: 'loop' | 'list' = 'loop';
let lastAutoTrack: BgmTrackId | null = null;
const bgmSubscribers = new Set<() => void>();

function notifyBgm(): void {
  for (const fn of bgmSubscribers) {
    try {
      fn();
    } catch {
      // ignore subscriber error
    }
  }
}

export function subscribeBgm(fn: () => void): () => void {
  bgmSubscribers.add(fn);
  return () => {
    bgmSubscribers.delete(fn);
  };
}

function finishOneShot(audio?: HTMLAudioElement): void {
  if (!oneShotActive) return;
  if (audio && activeAudio !== audio) return;
  oneShotActive = false;
  const resume = returnTrack;
  returnTrack = null;
  if (resume && !manualTrack) {
    targetTrack = resume;
    if (bgmVolume > 0) startTrack(resume);
  }
  notifyBgm();
}

function advanceManualList(audio?: HTMLAudioElement): void {
  if (!manualTrack || manualMode !== 'list') return;
  if (audio && activeAudio !== audio) return;
  const idx = BGM_CATALOG.findIndex((t) => t.id === manualTrack);
  const next = BGM_CATALOG[(idx + 1) % BGM_CATALOG.length]!;
  manualTrack = next.id;
  targetTrack = next.id;
  startTrack(next.id, { forceRestart: true });
  notifyBgm();
}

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
    if (bgmVolume > 0 && targetTrack) {
      if (activeAudio && activeTrack === targetTrack) {
        activeAudio.volume = bgmVolume;
        void activeAudio.play().catch(() => {});
      } else {
        startTrack(targetTrack);
      }
    }
  };
  window.addEventListener('pointerdown', onUserGesture, true);
  window.addEventListener('keydown', onUserGesture, true);

  /*
   * 2026-12-19 用户：以前这里监听 visibilitychange、切后台就 pause，玩家去看规则书
   * 音乐戛然而止。现在**不再因失焦/隐藏而暂停**——浏览器本身不会因为切窗口停 mp3
   * （只有自动播放策略会影响首次出声），这里什么都不做就行。
   * 音量设为 0 时仍由 setBgmVolume 暂停（那是玩家自己的选择）。
   */
}

function startTrack(trackId: BgmTrackId, opts?: { forceRestart?: boolean }): void {
  if (!canPlayAudio()) return;
  const url = trackUrl(trackId);
  if (!url) return;

  if (!opts?.forceRestart && activeTrack === trackId && activeAudio) {
    activeAudio.loop = manualTrack ? manualMode === 'loop' : !isOneShotTrack(trackId);
    activeAudio.volume = bgmVolume;
    if (bgmVolume > 0 && activeAudio.paused) {
      void activeAudio.play().catch(() => {
        unlocked = false;
      });
    }
    notifyBgm();
    return;
  }

  stopFade();
  const prev = activeAudio;
  const prevTrack = activeTrack;
  const prevTime = prev && Number.isFinite(prev.currentTime) ? prev.currentTime : 0;
  const shouldSyncPhase = !manualTrack && isEraTrack(prevTrack) && isEraTrack(trackId);

  const next = new Audio(url);
  const oneShot = !manualTrack && isOneShotTrack(trackId);
  next.loop = manualTrack ? manualMode === 'loop' : !oneShot;
  next.preload = 'auto';
  next.volume = prev ? 0 : bgmVolume;

  if (oneShot) {
    const onTimeUpdate = (): void => {
      if (activeAudio !== next || !oneShotActive) return;
      if (
        Number.isFinite(next.duration) &&
        next.duration > 3 &&
        next.currentTime >= next.duration - CROSSFADE_MS / 1000
      ) {
        next.removeEventListener('timeupdate', onTimeUpdate);
        finishOneShot(next);
      }
    };
    next.addEventListener('timeupdate', onTimeUpdate);
    next.addEventListener('ended', () => finishOneShot(next), { once: true });
    next.addEventListener('error', () => finishOneShot(next), { once: true });
  } else {
    next.addEventListener('ended', () => advanceManualList(next));
  }

  if (shouldSyncPhase) {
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
  }

  activeAudio = next;
  activeTrack = trackId;

  if (bgmVolume <= 0) {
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
        // 1.4 秒等功率交叉淡化，实现平滑切歌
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

function syncBgmTrack(trackId: BgmTrackId): void {
  if (!canPlayAudio()) return;
  attachGlobalListeners();
  targetTrack = trackId;
  if (bgmVolume <= 0) {
    notifyBgm();
    return;
  }
  if (activeTrack === trackId && activeAudio) return;
  startTrack(trackId);
  notifyBgm();
}

/** 同步当前对局时代对应的背景音乐（若时代未变则零开销直接返回） */
export function syncBgmEra(era: number): void {
  const id: BgmTrackId = `era:${clampEra(era)}`;
  lastAutoTrack = id;
  if (manualTrack) return;
  syncBgmTrack(id);
}

/** 切换为首页主题配乐（圆号独奏主题曲，进入对局后由 syncBgmForState 平滑交叉淡化切走） */
export function syncBgmTitle(): void {
  lastAutoTrack = 'title';
  oneShotActive = false;
  returnTrack = null;
  if (manualTrack) return;
  syncBgmTrack('title');
}

/** 切换为远征营地与行军整备配乐（D 多利亚古调式无缝循环） */
export function syncBgmExpedition(): void {
  lastAutoTrack = 'expedition';
  oneShotActive = false;
  returnTrack = null;
  if (manualTrack) return;
  syncBgmTrack('expedition');
}

/**
 * 同步当前对局状态对应的背景音乐：
 * - 无双模式最后一波自动切为决战曲（最高优先级）；
 * - 本局首次破城或首个英雄单位首次登场时，一次性播放对应事件战歌，播完后平滑交叉淡化切回当前时代配乐；
 * - 其余按时代同拍变奏切曲。
 */
export function syncBgmForState(state: GameState, owner?: PlayerId | null): void {
  const baseTrack = bgmTrackForState(state, owner);
  lastAutoTrack = baseTrack;
  const matchKey = `${state.seed}:${state.config.level?.id ?? ''}:${state.config.startEra ?? 1}`;
  const hasHero = hasHeroUnit(state);
  const fallenNow = fallenCityCount(state);
  const isNewMatch = heroMatchKey !== matchKey || (state.turn < heroLastTurn && !hasHero && fallenNow === 0);
  if (isNewMatch) {
    heroMatchKey = matchKey;
    heroHadBefore = hasHero;
    heroDebutPlayed = hasHero;
    prevFallenCities = fallenNow;
    cityFallPlayed = state.turn > 1 && fallenNow > 0;
    if (oneShotActive) {
      oneShotActive = false;
      returnTrack = null;
    }
  }
  heroLastTurn = state.turn;

  let triggeredOneShot: BgmTrackId | null = null;

  if (!cityFallPlayed && fallenNow > prevFallenCities) {
    cityFallPlayed = true;
    prevFallenCities = fallenNow;
    triggeredOneShot = 'city:fall';
  } else if (fallenNow > prevFallenCities) {
    prevFallenCities = fallenNow;
  }

  if (!heroDebutPlayed && !heroHadBefore && hasHero) {
    heroDebutPlayed = true;
    heroHadBefore = true;
    if (!triggeredOneShot) triggeredOneShot = 'hero:debut';
  } else if (hasHero) {
    heroHadBefore = true;
  }

  if (triggeredOneShot && baseTrack !== 'musou:final' && !manualTrack) {
    oneShotActive = true;
    returnTrack = baseTrack;
    syncBgmTrack(triggeredOneShot);
    return;
  }

  if (manualTrack) return;

  if (oneShotActive) {
    if (baseTrack === 'musou:final') {
      oneShotActive = false;
      returnTrack = null;
      syncBgmTrack(baseTrack);
    } else {
      returnTrack = baseTrack;
    }
    return;
  }

  syncBgmTrack(baseTrack);
}

/** 手动点播指定原声曲目（进入音乐盒点播模式，不再被场景自动切歌打断） */
export function playBgmManual(trackId: BgmTrackId): void {
  oneShotActive = false;
  returnTrack = null;
  manualTrack = trackId;
  targetTrack = trackId;
  if (bgmVolume <= 0.001) {
    bgmVolume = DEFAULT_BGM_VOLUME;
    saveBgmVolume(bgmVolume);
  }
  if (!canPlayAudio()) {
    notifyBgm();
    return;
  }
  attachGlobalListeners();
  startTrack(trackId, { forceRestart: activeTrack !== trackId });
  notifyBgm();
}

/** 退出手动点播，恢复随页面/时代自动切歌 */
export function resumeAutoBgm(): void {
  if (!manualTrack) return;
  manualTrack = null;
  const fallback = lastAutoTrack ?? 'title';
  targetTrack = fallback;
  if (canPlayAudio() && bgmVolume > 0.001) {
    startTrack(fallback);
  }
  notifyBgm();
}

/** 暂停/继续当前背景音乐，返回切换后是否处于播放状态 */
export function toggleBgmPause(): boolean {
  if (!canPlayAudio()) return false;
  if (bgmVolume <= 0.001) {
    setBgmVolume(DEFAULT_BGM_VOLUME);
    return true;
  }
  if (!activeAudio) {
    const id = manualTrack ?? targetTrack ?? lastAutoTrack ?? 'title';
    targetTrack = id;
    startTrack(id);
    notifyBgm();
    return true;
  }
  if (activeAudio.paused) {
    activeAudio.volume = bgmVolume;
    void activeAudio.play().catch(() => {
      unlocked = false;
    });
    notifyBgm();
    return true;
  }
  activeAudio.pause();
  notifyBgm();
  return false;
}

/** 拖拽/跳转当前播放进度（秒） */
export function seekBgm(sec: number): void {
  if (!activeAudio || !Number.isFinite(sec)) return;
  const dur = Number.isFinite(activeAudio.duration) && activeAudio.duration > 0 ? activeAudio.duration : 0;
  if (dur <= 0) return;
  try {
    activeAudio.currentTime = Math.max(0, Math.min(dur - 0.1, sec));
  } catch {
    // ignore seek before metadata ready
  }
}

/** 切换音乐盒手动播放模式：单曲循环（loop）或列表顺序循环（list） */
export function setBgmManualMode(mode: 'loop' | 'list'): void {
  manualMode = mode;
  if (activeAudio && manualTrack) {
    activeAudio.loop = mode === 'loop';
  }
  notifyBgm();
}

export interface BgmPlaybackSnapshot {
  trackId: BgmTrackId | null;
  meta: BgmTrackMeta | undefined;
  playing: boolean;
  paused: boolean;
  currentTime: number;
  duration: number;
  volume: number;
  isManual: boolean;
  manualMode: 'loop' | 'list';
  autoTrackId: BgmTrackId | null;
}

export function getBgmPlaybackState(): BgmPlaybackSnapshot {
  const id = activeTrack ?? targetTrack ?? lastAutoTrack;
  const meta = getBgmTrackMeta(id);
  const rawDur = activeAudio && Number.isFinite(activeAudio.duration) && activeAudio.duration > 0
    ? activeAudio.duration
    : (meta?.durationSec ?? 0);
  const rawCur = activeAudio && Number.isFinite(activeAudio.currentTime) ? activeAudio.currentTime : 0;
  const paused = !activeAudio || activeAudio.paused || bgmVolume <= 0.001;
  return {
    trackId: id,
    meta,
    playing: !paused,
    paused,
    currentTime: rawCur,
    duration: rawDur,
    volume: bgmVolume,
    isManual: manualTrack !== null,
    manualMode,
    autoTrackId: lastAutoTrack,
  };
}

/** 实时调整背景音乐音量（0 = 静音暂停，>0 = 立即恢复并生效） */
export function setBgmVolume(volume: number): void {
  bgmVolume = Math.min(1, Math.max(0, volume));
  saveBgmVolume(bgmVolume);
  if (!canPlayAudio()) {
    notifyBgm();
    return;
  }
  attachGlobalListeners();
  if (bgmVolume <= 0.001) {
    stopFade();
    if (activeAudio) activeAudio.pause();
    notifyBgm();
    return;
  }
  if (activeAudio && oneShotActive && activeAudio.ended) {
    finishOneShot(activeAudio);
    return;
  }
  if (activeAudio && activeTrack === (targetTrack ?? activeTrack)) {
    activeAudio.volume = bgmVolume;
    if (activeAudio.paused) {
      void activeAudio.play().catch(() => {});
    }
  } else if (targetTrack) {
    startTrack(targetTrack);
  }
  notifyBgm();
}

export function getBgmVolume(): number {
  return bgmVolume;
}
