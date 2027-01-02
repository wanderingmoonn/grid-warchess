/**
 * 全时代同主旋律背景音乐（BGM）播放器（《Crown of Ash》102 BPM · 32 小节循环套曲）。
 *
 * 设计要点：
 * - 地面六首时代曲、扩展变奏和太空战场的循环版同速等长（102 BPM，75.294 秒），按当前播放进度
 *   同拍衔接。地面变奏间交叉淡化 1.4 秒，太空变调时只重叠一拍半；
 * - 遵守浏览器自动播放策略：首次被拦截时挂一次性 pointerdown / keydown 解锁监听，玩家任意点击即刻出声；
 * - **后台/失焦续播**（2026-12-19 用户）：切到别的窗口、看规则书、最小化时都接着放，
 *   不再因为 `visibilitychange` 暂停（旧行为：失焦就暂停，玩家一打开规则书音乐就断）；
 * - jsdom/无音频环境下静默跳过，不干扰测试。
 */

import type { GameState, PlayerId } from '../core/types.ts';
import { hasFlag } from '../core/ability-registry.ts';
import { sameTeam } from '../core/query.ts';
import { getRank } from '../core/cultivation/progression.ts';

const BGM_VOLUME_KEY = 'warchess:bgm:v1';
const DEFAULT_BGM_VOLUME = 0.45;
const CROWN_BEAT_SEC = 60 / 102;
const LOOP_DURATION_SEC = 32 * 4 * CROWN_BEAT_SEC; // 75.2941s（《余烬之冠》102 BPM · 32 小节）
const ORBIT_FADE_MS = 1.5 * CROWN_BEAT_SEC * 1000;
const IRON_DAWN_LOOP_SEC = (28 * 4 * 60) / 98; // 68.5714s（《铁晓》98 BPM · 28 小节）
const CROSSFADE_MS = 1400;

const ERA_TRACKS: Readonly<Record<number, string>> = {
  1: '/audio/bgm/era1_bronze.mp3',
  2: '/audio/bgm/era2_iron.mp3',
  3: '/audio/bgm/era3_medieval.mp3',
  4: '/audio/bgm/era4_industrial.mp3',
  5: '/audio/bgm/era5_mechanized.mp3',
  6: '/audio/bgm/era6_modern.mp3',
};
const IRON_DAWN_TRACKS: Readonly<Record<number, string>> = {
  1: '/audio/bgm/iron_dawn_bronze.mp3',
  2: '/audio/bgm/iron_dawn_iron.mp3',
  3: '/audio/bgm/iron_dawn_medieval.mp3',
  4: '/audio/bgm/iron_dawn_industrial.mp3',
  5: '/audio/bgm/iron_dawn_mechanized.mp3',
  6: '/audio/bgm/iron_dawn_modern.mp3',
};
const MUSOU_FINAL_WAVE_TRACK = '/audio/bgm/musou_final_wave.mp3';
const TITLE_THEME_TRACK = '/audio/bgm/title_theme.mp3';
const HERO_DEBUT_TRACK = '/audio/bgm/hero_debut.mp3';
const CITY_FALL_TRACK = '/audio/bgm/city_fall.mp3';
const EXPEDITION_DORIAN_TRACK = '/audio/bgm/expedition_dorian.mp3';
const CHRONICLE_MEDIEVAL_TRACK = '/audio/bgm/chronicle_medieval.mp3';
const GRAND_STRATEGY_TRACK = '/audio/bgm/grand_strategy.mp3';
const CULTIVATION_MORTAL_TRACK = '/audio/bgm/cultivation_mortal.mp3';
const CULTIVATION_ASCEND_TRACK = '/audio/bgm/cultivation_ascend.mp3';
const FANTASY_ARCANE_TRACK = '/audio/bgm/fantasy_arcane.mp3';

export type BgmTrackId =
  | `era:${number}`
  | `iron-dawn:${number}`
  | 'cultivation:1'
  | 'cultivation:2'
  | 'fantasy:1'
  | 'musou:final'
  | 'title'
  | 'hero:debut'
  | 'city:fall'
  | 'victory'
  | 'defeat'
  | 'briefing'
  | 'rogue:map'
  | 'rogue:boss'
  | 'containment'
  | 'dark:crossing'
  | 'space:orbit'
  | 'expedition'
  | 'archive:tranquility'
  | 'archive:chronicle';

export type BgmCategory = '序曲' | '远征' | '时代战歌' | '扩展变奏' | '场景配乐' | '特殊事件' | '典藏';

export interface BgmTrackMeta {
  readonly id: BgmTrackId;
  readonly title: string;
  readonly subtitle: string;
  readonly category: BgmCategory;
  readonly scene: string;
  readonly url: string;
  readonly durationSec: number;
  readonly oneShot?: boolean;
  /** 自动配乐用对齐小节的循环版，点播保留完整前奏、收尾。 */
  readonly loopUrl?: string;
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
    id: 'iron-dawn:1',
    title: '铁晓 · 青铜初曦',
    subtitle: 'Iron Dawn — Bronze',
    category: '远征',
    scene: '远征 E1 战区 · 青铜时代战场',
    url: IRON_DAWN_TRACKS[1]!,
    durationSec: 69,
  },
  {
    id: 'iron-dawn:2',
    title: '铁晓 · 砺刃纪',
    subtitle: 'Iron Dawn — Iron Age',
    category: '远征',
    scene: '远征 E2 战区 · 铁器时代战场',
    url: IRON_DAWN_TRACKS[2]!,
    durationSec: 69,
  },
  {
    id: 'iron-dawn:3',
    title: '铁晓 · 烽烟纪',
    subtitle: 'Iron Dawn — Medieval',
    category: '远征',
    scene: '远征 E3 战区 · 封建时代战场',
    url: IRON_DAWN_TRACKS[3]!,
    durationSec: 69,
  },
  {
    id: 'iron-dawn:4',
    title: '铁晓 · 蒸汽纪',
    subtitle: 'Iron Dawn — Industrial',
    category: '远征',
    scene: '远征 E4 战区 · 工业时代战场',
    url: IRON_DAWN_TRACKS[4]!,
    durationSec: 69,
  },
  {
    id: 'iron-dawn:5',
    title: '铁晓 · 装甲纪',
    subtitle: 'Iron Dawn — Mechanized',
    category: '远征',
    scene: '远征 E5 战区 · 机械化时代战场',
    url: IRON_DAWN_TRACKS[5]!,
    durationSec: 69,
  },
  {
    id: 'iron-dawn:6',
    title: '铁晓 · 霓虹纪',
    subtitle: 'Iron Dawn — Modern',
    category: '远征',
    scene: '远征 E6+ 战区 · 现代/终局战场',
    url: IRON_DAWN_TRACKS[6]!,
    durationSec: 69,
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
    id: 'cultivation:1',
    title: '余烬之冠 · 问仙篇',
    subtitle: 'Crown of Ash — Path of Qi',
    category: '扩展变奏',
    scene: '修真扩展 · 筑基至元婴低中阶轮换变奏',
    url: CULTIVATION_MORTAL_TRACK,
    durationSec: 75,
  },
  {
    id: 'cultivation:2',
    title: '余烬之冠 · 登仙篇',
    subtitle: 'Crown of Ash — Heavenly Bianzhong',
    category: '扩展变奏',
    scene: '修真扩展 · 化神至大乘五音编钟变奏',
    url: CULTIVATION_ASCEND_TRACK,
    durationSec: 75,
  },
  {
    id: 'fantasy:1',
    title: '余烬之冠 · 秘境篇',
    subtitle: 'Crown of Ash — Arcane Fable',
    category: '扩展变奏',
    scene: '奇想扩展 · 奇幻秘境轮换变奏',
    url: FANTASY_ARCANE_TRACK,
    durationSec: 75,
  },
  {
    id: 'space:orbit',
    title: '余烬之冠 · 天外回声',
    subtitle: 'Crown of Ash — Echoes Beyond Earth',
    category: '扩展变奏',
    scene: '太空时代 · 月面与轨道站',
    url: '/audio/bgm/space_echoes.mp3',
    loopUrl: '/audio/bgm/space_echoes_loop.mp3',
    durationSec: 88.2,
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
    id: 'victory',
    title: '大略经纬',
    subtitle: 'Grand Strategy Horizon',
    category: '特殊事件',
    scene: '对局胜利 · 一次性凯旋曲',
    url: GRAND_STRATEGY_TRACK,
    durationSec: 108,
    oneShot: true,
  },
  {
    id: 'defeat',
    title: '余烬未寒',
    subtitle: 'After the Rout',
    category: '场景配乐',
    scene: '失败结算',
    url: '/audio/bgm/bt_embers.mp3',
    oneShot: true,
    durationSec: 52.2,
  },
  {
    id: 'briefing',
    title: '灯下行军图',
    subtitle: 'The Campaign Table',
    category: '场景配乐',
    scene: '主线选关与战前简报',
    url: '/audio/bgm/bt_orders.mp3',
    loopUrl: '/audio/bgm/bt_orders_loop.mp3',
    durationSec: 112,
  },
  {
    id: 'rogue:map',
    title: '岔路小集',
    subtitle: 'Market at the Fork',
    category: '场景配乐',
    scene: '肉鸽选路与商店',
    url: '/audio/bgm/bt_forks.mp3',
    loopUrl: '/audio/bgm/bt_forks_loop.mp3',
    durationSec: 100.8,
  },
  {
    id: 'rogue:boss',
    title: '城门之下',
    subtitle: 'Under the Portcullis',
    category: '场景配乐',
    scene: '主线大本营 · 肉鸽首领与层末会战',
    url: '/audio/bgm/bt_gate.mp3',
    loopUrl: '/audio/bgm/bt_gate_loop.mp3',
    durationSec: 123,
  },
  {
    id: 'containment',
    title: '多出的脚步',
    subtitle: 'An Extra Footfall',
    category: '场景配乐',
    scene: '收容 · 撤离与蜡',
    url: '/audio/bgm/bt_wax.mp3',
    loopUrl: '/audio/bgm/bt_wax_loop.mp3',
    durationSec: 110,
  },
  {
    id: 'dark:crossing',
    title: '帝骸渡',
    subtitle: 'Crossing the Ash Sea',
    category: '场景配乐',
    scene: '黑暗动乱 · 帝骸渡与暗影现身',
    url: '/audio/bgm/bt_crossing.mp3',
    loopUrl: '/audio/bgm/bt_crossing_loop.mp3',
    durationSec: 125.65,
  },
  {
    id: 'archive:tranquility',
    title: '静海以北',
    subtitle: 'North of Tranquility',
    category: '典藏',
    scene: '回合之间 · 太空时代初版配乐',
    url: '/audio/bgm/bt_orbit.mp3',
    durationSec: 125,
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
];

const BGM_BY_ID: ReadonlyMap<BgmTrackId, BgmTrackMeta> = new Map(BGM_CATALOG.map((t) => [t.id, t]));

export function getBgmCatalog(): readonly BgmTrackMeta[] {
  return BGM_CATALOG;
}

export function getBgmTrackMeta(id: BgmTrackId | null): BgmTrackMeta | undefined {
  return id ? BGM_BY_ID.get(id) : undefined;
}

function trackUrl(id: BgmTrackId): string | undefined {
  const meta = getBgmTrackMeta(id);
  return manualTrack ? meta?.url : meta?.loopUrl ?? meta?.url;
}

function isOneShotTrack(id: BgmTrackId): boolean {
  return getBgmTrackMeta(id)?.oneShot === true;
}

function isResultTrack(id: BgmTrackId | null): boolean {
  return id === 'victory' || id === 'defeat';
}

function isCrownOfAshTrack(id: BgmTrackId | null): boolean {
  return Boolean(
    id && (id === 'space:orbit' || id.startsWith('era:') || id.startsWith('cultivation:') || id.startsWith('fantasy:')),
  );
}

function isIronDawnTrack(id: BgmTrackId | null): boolean {
  return Boolean(id && id.startsWith('iron-dawn:'));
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
  return volume <= 0.001 ? '关' : `${Math.round(volume * 100)}%`;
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
    if (u.hp > 0 && hasFlag(state.unitTypes[u.type], 'hero')) return true;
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

/** 判断当前对局是否属于远征模式战场（搜打撤战区或远征掉落局） */
export function isExpeditionBattle(state: GameState): boolean {
  return Boolean(state.config.extractZoneId || state.lootOwner);
}

/** 推导远征战场的配乐时代（1~6）：优先取战区编号（zone-e1~e8），其次 startEra，再回退城池时代 */
export function expeditionEraForBgm(state: GameState, owner?: PlayerId | null): number {
  const zid = state.config.extractZoneId;
  if (zid) {
    const m = /^zone-e(\d+)$/i.exec(zid);
    if (m) return clampEra(Number(m[1]));
  }
  if (state.config.startEra) return clampEra(state.config.startEra);
  return eraForBgm(state, owner);
}

/** 判断当前对局是否启用了修真扩展，并按场上最高修士境界或时代决定问仙（1）/登仙（2） */
function cultivationTierForState(state: GameState, era: number): 1 | 2 | 0 {
  const exps = state.config.expansionIds ?? [];
  if (!exps.some((id) => id === 'cultivation' || id.startsWith('cultivation-'))) return 0;
  let maxRank = 0;
  for (const u of state.units) {
    if (u.hp <= 0) continue;
    const r = getRank(u);
    if (r > maxRank) maxRank = r;
  }
  return maxRank >= 5 || era >= 5 ? 2 : 1;
}

function hasFantasyExpansion(state: GameState): boolean {
  const exps = state.config.expansionIds ?? [];
  return exps.some((id) => id === 'fantasy' || id.startsWith('fantasy-'));
}

/** 场景切换只读本机已知的信息。轨道视角须停留一段时间，快速查看不切歌。 */
type SceneId = 'title' | 'expedition' | 'briefing' | 'rogue:map' | 'victory' | 'defeat';

export interface BgmContext {
  expedition?: boolean;
  boss?: boolean;
  space?: boolean;
  /** 来自 playerView 的可见兵种，绝不使用未裁剪的暗影覆盖层。 */
  shadowVisible?: boolean;
  /** 搜打撤、肉鸽自行结算，不把清场、主动撤离当成普通胜负。 */
  customResult?: boolean;
}

export function battleResultTrack(state: GameState, owner?: PlayerId | null): 'victory' | 'defeat' | null {
  if (!state.winner || !owner || state.config.godMode) return null;
  return sameTeam(state, state.winner, owner) ? 'victory' : 'defeat';
}

export function hasVisibleShadow(viewState: GameState): boolean {
  if (!viewState.config.expansionIds?.includes('dark-turmoil')) return false;
  return viewState.units.some(u => u.hp > 0 && viewState.unitTypes[u.type]?.traits?.['dark-turmoil:shadow'] !== undefined);
}

function dedicatedBattleTrack(state: GameState, opts?: BgmContext): BgmTrackId | null {
  const level = state.config.level?.id;
  if (isMusouFinalWave(state)) return 'musou:final';
  if (level === 'level:containment-01-evac' || level === 'level:containment-02-wax' || level === 'level:containment-03-aircandy' || level === 'level:containment-04-pool' || level === 'level:containment-05a-halving' || level === 'level:containment-05b-dawntime' || level === 'level:containment-06-chicken' || level === 'level:containment-07-eel' || level === 'level:containment-08-lizard') return 'containment';
  if (opts?.boss || level === 'level:main-ch2-stronghold') return 'rogue:boss';
  // 帝骸渡在公开剧情揭幕后切歌。其他战役只依据已看到的暗影兵。
  const dark = level === 'level:bone-sea'
    ? state.levelState?.fired?.includes('dark-closing')
    : opts?.shadowVisible;
  if (dark) return 'dark:crossing';
  if (opts?.space) return 'space:orbit';
  return null;
}

/** 构造当前对局的水平轮换曲池（未开修真/奇想时为单曲循环；开启扩展时按 32 小节周期平滑轮换变奏） */
export function bgmRotationForState(
  state: GameState,
  owner?: PlayerId | null,
  opts?: BgmContext,
): BgmTrackId[] {
  const special = dedicatedBattleTrack(state, opts);
  if (special) return [special];
  if (opts?.expedition || isExpeditionBattle(state)) {
    return [`iron-dawn:${expeditionEraForBgm(state, owner)}`];
  }
  const era = eraForBgm(state, owner);
  const pool: BgmTrackId[] = [`era:${era}`];
  const cultTier = cultivationTierForState(state, era);
  if (cultTier === 1) pool.push('cultivation:1');
  else if (cultTier === 2) pool.push('cultivation:2');
  if (hasFantasyExpansion(state)) pool.push('fantasy:1');
  return pool;
}

/** 根据当前对局状态选择应播放的 BGM 曲目 ID（无双末波优先，远征战场播《铁晓》，其余按时代播《余烬之冠》）。 */
export function bgmTrackForState(
  state: GameState,
  owner?: PlayerId | null,
  opts?: BgmContext,
): BgmTrackId {
  const result = opts?.customResult ? null : battleResultTrack(state, owner);
  return result ?? bgmRotationForState(state, owner, opts)[0]!;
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
let pendingTrack: BgmTrackId | null = null;
let pendingAudio: HTMLAudioElement | null = null;
let fadingOutAudio: HTMLAudioElement | null = null;
let fadeTimer: number | null = null;
let switchSeq = 0;
let gestureListening = false;
let userPaused = false;
let oneShotActive = false;
let returnTrack: BgmTrackId | null = null;
let heroMatchKey: string | null = null;
let heroHadBefore = false;
let heroDebutPlayed = false;
let prevFallenCities = 0;
let cityFallPlayed = false;
let inOrbit = false;
let orbitTimer: number | null = null;
let darkRevealed = false;
let activeManual = false;
let heroLastTurn = -1;
let manualTrack: BgmTrackId | null = null;
let manualMode: 'loop' | 'list' = 'loop';
let lastAutoTrack: BgmTrackId | null = null;
let autoRotation: BgmTrackId[] = [];
let autoRotationIdx = 0;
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
  if (audio && (activeAudio !== audio || pendingAudio)) return;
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
  if (!manualTrack || manualMode !== 'list' || pendingAudio) return;
  if (audio && activeAudio !== audio) return;
  const idx = BGM_CATALOG.findIndex((t) => t.id === manualTrack);
  const next = BGM_CATALOG[(idx + 1) % BGM_CATALOG.length]!;
  manualTrack = next.id;
  targetTrack = next.id;
  startTrack(next.id, { forceRestart: true });
  notifyBgm();
}

function advanceAutoRotation(audio?: HTMLAudioElement): void {
  if (manualTrack || oneShotActive || inOrbit || pendingAudio || autoRotation.length <= 1) return;
  if (audio && activeAudio !== audio) return;
  autoRotationIdx = (autoRotationIdx + 1) % autoRotation.length;
  const next = autoRotation[autoRotationIdx]!;
  groundTrack = next;
  lastAutoTrack = next;
  targetTrack = next;
  if (bgmVolume > 0.001 && !userPaused) {
    startTrack(next, { forceRestart: true, syncPhase: false });
  }
  notifyBgm();
}

function disposeAudio(el: HTMLAudioElement | null): void {
  if (!el) return;
  try {
    el.pause();
    // 移除旧音源后释放缓冲。直接赋空字符串会让浏览器尝试加载空地址。
    el.removeAttribute('src');
    el.load();
  } catch {
    // ignore
  }
}

function clearPending(): void {
  if (pendingAudio) {
    ++switchSeq;
    disposeAudio(pendingAudio);
    pendingAudio = null;
  }
  pendingTrack = null;
}

function stopFade(): void {
  if (fadeTimer !== null) {
    window.clearInterval(fadeTimer);
    fadeTimer = null;
  }
  if (fadingOutAudio) {
    disposeAudio(fadingOutAudio);
    fadingOutAudio = null;
  }
}

function removeGestureUnlock(): void {
  if (!gestureListening || typeof window === 'undefined') return;
  gestureListening = false;
  window.removeEventListener('pointerdown', onUserGesture, true);
  window.removeEventListener('keydown', onUserGesture, true);
}

function ensureGestureUnlock(): void {
  if (gestureListening || !canPlayAudio()) return;
  gestureListening = true;
  window.addEventListener('pointerdown', onUserGesture, true);
  window.addEventListener('keydown', onUserGesture, true);
}

function onUserGesture(): void {
  removeGestureUnlock();
  if (bgmVolume <= 0.001 || userPaused || !targetTrack) return;
  if (activeAudio && activeManual === Boolean(manualTrack) && activeTrack === targetTrack && !activeAudio.error) {
    if (activeAudio.paused || activeAudio.volume <= 0.001) {
      activeAudio.volume = bgmVolume;
      void activeAudio.play()
        .then(() => notifyBgm())
        .catch(() => ensureGestureUnlock());
    }
  } else {
    startTrack(targetTrack);
  }
}

function startTrack(trackId: BgmTrackId, opts?: { forceRestart?: boolean; syncPhase?: boolean }): void {
  if (!canPlayAudio()) return;
  const url = trackUrl(trackId);
  if (!url) return;

  const isRotating = !manualTrack && !isOneShotTrack(trackId) && autoRotation.length > 1 && autoRotation.includes(trackId);

  if (!opts?.forceRestart && activeManual === Boolean(manualTrack) && activeTrack === trackId && activeAudio && !activeAudio.error) {
    clearPending();
    activeAudio.loop = manualTrack ? manualMode === 'loop' : !isOneShotTrack(trackId) && !isRotating;
    if (bgmVolume > 0.001 && !userPaused) {
      if (fadeTimer === null) activeAudio.volume = bgmVolume;
      if (activeAudio.paused) {
        void activeAudio.play()
          .then(() => {
            if (activeAudio && fadeTimer === null) activeAudio.volume = bgmVolume;
            notifyBgm();
          })
          .catch(() => ensureGestureUnlock());
      }
    }
    notifyBgm();
    return;
  }

  if (!opts?.forceRestart && pendingTrack === trackId && pendingAudio) {
    return;
  }

  clearPending();
  const seq = ++switchSeq;

  if (bgmVolume <= 0.001 || userPaused) {
    return;
  }

  const next = new Audio(url);
  const oneShot = !manualTrack && isOneShotTrack(trackId);
  next.loop = manualTrack ? manualMode === 'loop' : !oneShot && !isRotating;
  next.preload = 'auto';
  next.volume = activeAudio && !activeAudio.paused ? 0 : bgmVolume;

  if (oneShot && !isResultTrack(trackId)) {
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
  } else if (isRotating) {
    const onRotateTimeUpdate = (): void => {
      if (activeAudio !== next || manualTrack || oneShotActive || autoRotation.length <= 1) return;
      if (
        Number.isFinite(next.duration) &&
        next.duration > 3 &&
        next.currentTime >= next.duration - CROSSFADE_MS / 1000
      ) {
        next.removeEventListener('timeupdate', onRotateTimeUpdate);
        advanceAutoRotation(next);
      }
    };
    next.addEventListener('timeupdate', onRotateTimeUpdate);
    next.addEventListener('ended', () => advanceAutoRotation(next), { once: true });
  } else {
    next.addEventListener('ended', () => advanceManualList(next));
  }

  const sameEraSuite = isCrownOfAshTrack(activeTrack) && isCrownOfAshTrack(trackId);
  const sameIronDawnSuite = isIronDawnTrack(activeTrack) && isIronDawnTrack(trackId);
  // 太空点播版另有前奏与尾奏，不能把它的进度直接当成循环版的小节位置。
  const fromFullVersion = activeManual && Boolean(getBgmTrackMeta(activeTrack)?.loopUrl);
  const shouldSyncPhase = opts?.syncPhase !== false && !manualTrack && !fromFullVersion &&
    (sameEraSuite || sameIronDawnSuite);
  const orbitChange = shouldSyncPhase && !activeManual && activeTrack !== trackId &&
    (activeTrack === 'space:orbit' || trackId === 'space:orbit');
  const defaultLoopDur = sameIronDawnSuite ? IRON_DAWN_LOOP_SEC : LOOP_DURATION_SEC;
  const syncFromAudio = activeAudio;
  const syncFromTime =
    syncFromAudio && Number.isFinite(syncFromAudio.currentTime) ? syncFromAudio.currentTime : 0;
  if (shouldSyncPhase && syncFromTime > 0.05) {
    const syncPhase = (): void => {
      if (seq !== switchSeq) return;
      try {
        const dur = Number.isFinite(next.duration) && next.duration > 1 ? next.duration : defaultLoopDur;
        next.currentTime = syncFromTime % dur;
      } catch {
        // ignore seek before ready
      }
    };
    next.addEventListener('loadedmetadata', syncPhase, { once: true });
  }

  pendingAudio = next;
  pendingTrack = trackId;

  const playPromise = next.play();
  if (playPromise && typeof playPromise.then === 'function') {
    playPromise
      .then(() => {
        // 若缓冲期间已经切到更新的曲目或已静音/暂停，直接丢弃过期音轨
        if (seq !== switchSeq || pendingAudio !== next || bgmVolume <= 0.001 || userPaused) {
          disposeAudio(next);
          if (pendingAudio === next) {
            pendingAudio = null;
            pendingTrack = null;
          }
          return;
        }
        pendingAudio = null;
        pendingTrack = null;
        removeGestureUnlock();
        stopFade();

        const prev = activeAudio;
        activeAudio = next;
        activeTrack = trackId;
        activeManual = Boolean(manualTrack);

        if (!prev || prev === next || prev.paused || prev.volume <= 0.001) {
          if (prev && prev !== next) disposeAudio(prev);
          next.volume = bgmVolume;
          notifyBgm();
          return;
        }

        // 地面 C 小调与太空 D 小调只短暂重叠，结算仍然优先。
        const fadeMs = isResultTrack(trackId) ? 620 : orbitChange ? ORBIT_FADE_MS : CROSSFADE_MS;
        fadingOutAudio = prev;
        const startVolume = prev.volume;
        const t0 = performance.now();
        fadeTimer = window.setInterval(() => {
          const p = Math.min(1, (performance.now() - t0) / fadeMs);
          const fadeIn = Math.sin(p * Math.PI * 0.5);
          const fadeOut = Math.cos(p * Math.PI * 0.5);
          if (activeAudio === next) next.volume = Math.min(1, Math.max(0, bgmVolume * fadeIn));
          if (fadingOutAudio === prev) prev.volume = Math.min(1, Math.max(0, startVolume * fadeOut));
          if (p >= 1) stopFade();
        }, 40);
        notifyBgm();
      })
      .catch(() => {
        // 自动播放策略拦截或加载瞬断：丢弃失败的新音轨但保留正在响的旧音轨，并重挂手势解锁监听
        if (pendingAudio === next) {
          pendingAudio = null;
          pendingTrack = null;
        }
        disposeAudio(next);
        if (seq === switchSeq && bgmVolume > 0.001 && !userPaused) {
          ensureGestureUnlock();
        }
      });
  }
}

function syncBgmTrack(trackId: BgmTrackId): void {
  if (!canPlayAudio()) return;
  if (targetTrack === trackId && (userPaused || bgmVolume <= 0.001)) return;
  targetTrack = trackId;
  if (bgmVolume <= 0.001 || userPaused) {
    notifyBgm();
    return;
  }
  if (activeTrack === trackId && activeAudio && !activeAudio.error && !activeManual) {
    // 快速切回旧场景时，废弃仍在加载的新歌，防止它迟到后抢播。
    if (pendingAudio) clearPending();
    if (activeAudio.paused && !(activeAudio.ended && isResultTrack(trackId))) {
      activeAudio.volume = bgmVolume;
      void activeAudio.play()
        .then(() => notifyBgm())
        .catch(() => ensureGestureUnlock());
    }
    return;
  }
  if (pendingTrack === trackId && pendingAudio) return;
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

function cancelOrbit(): void {
  if (orbitTimer !== null) window.clearTimeout(orbitTimer);
  orbitTimer = null;
  inOrbit = false;
}

function clearEvent(): void {
  returnTrack = null;
  oneShotActive = false;
}

/** 换局时即使沿用相同种子也要重置一次性事件。 */
export function resetMatchBgm(): void {
  cancelOrbit();
  heroMatchKey = null;
  darkRevealed = false;
  clearEvent();
  autoRotation = [];
  autoRotationIdx = 0;
}

export function syncBgmScene(id: SceneId): void {
  cancelOrbit();
  autoRotation = [];
  autoRotationIdx = 0;
  clearEvent();
  lastAutoTrack = id;
  if (!manualTrack) syncBgmTrack(id);
}

export function syncBgmTitle(): void {
  syncBgmScene('title');
}

export function syncBgmExpedition(): void {
  syncBgmScene('expedition');
}

/** 延迟切歌时总是取最新地面曲目。计时器不持有地图，也不依赖下一次棋盘重绘。 */
let groundTrack: BgmTrackId = 'era:1';
function updateOrbit(space: boolean): void {
  if (!canPlayAudio()) return;
  if (space === inOrbit) {
    if (orbitTimer !== null) window.clearTimeout(orbitTimer);
    orbitTimer = null;
    return;
  }
  if (orbitTimer !== null) return;
  orbitTimer = window.setTimeout(() => {
    orbitTimer = null;
    inOrbit = space;
    clearEvent();
    lastAutoTrack = inOrbit ? 'space:orbit' : groundTrack;
    if (!manualTrack) syncBgmTrack(lastAutoTrack);
  }, 3000);
}

/** 优先级为结算、专属战场、一次性事件、时代轮换。手动点播只更新后备曲。 */
export function syncBgmForState(
  state: GameState,
  owner?: PlayerId | null,
  opts?: BgmContext,
): void {
  const matchKey = `${state.seed}:${state.config.level?.id ?? ''}:${state.config.startEra ?? 1}`;
  const hasHero = hasHeroUnit(state);
  const fallenNow = fallenCityCount(state);
  if (heroMatchKey !== matchKey || (state.turn < heroLastTurn && !hasHero && fallenNow === 0)) {
    resetMatchBgm();
    heroMatchKey = matchKey;
    heroHadBefore = hasHero;
    heroDebutPlayed = hasHero;
    prevFallenCities = fallenNow;
    cityFallPlayed = state.turn > 1 && fallenNow > 0;
  }
  heroLastTurn = state.turn;
  const result = opts?.customResult ? null : battleResultTrack(state, owner);
  if (result) {
    syncBgmScene(result);
    return;
  }

  // 看见过的威胁不随视野来回揭开或敌人短暂消失而反复奏响。
  darkRevealed ||= !!opts?.shadowVisible;
  const ground = { ...opts, shadowVisible: darkRevealed, space: false };
  const pool = bgmRotationForState(state, owner, ground);
  autoRotation = pool.length > 1 ? pool : [];
  autoRotationIdx %= pool.length;
  groundTrack = pool[autoRotationIdx]!;
  const dedicated = groundTrack === 'musou:final' || groundTrack === 'rogue:boss' ||
    groundTrack === 'containment' || groundTrack === 'dark:crossing';
  if (dedicated) cancelOrbit();
  else updateOrbit(Boolean(opts?.space));
  const baseTrack = inOrbit ? 'space:orbit' : groundTrack;
  lastAutoTrack = baseTrack;

  let event: BgmTrackId | null = null;
  if (!cityFallPlayed && fallenNow > prevFallenCities) {
    cityFallPlayed = true;
    event = 'city:fall';
  }
  prevFallenCities = Math.max(prevFallenCities, fallenNow);
  if (!heroDebutPlayed && !heroHadBefore && hasHero) {
    heroDebutPlayed = true;
    event ??= 'hero:debut';
  }
  heroHadBefore ||= hasHero;

  if (manualTrack) return;
  if (dedicated || inOrbit || state.winner) {
    clearEvent();
  } else {
    if (event) {
      oneShotActive = true;
      returnTrack = baseTrack;
      syncBgmTrack(event);
      return;
    }
    if (oneShotActive) {
      returnTrack = baseTrack;
      return;
    }
  }
  syncBgmTrack(baseTrack);
}

/** 手动点播指定原声曲目（进入音乐盒点播模式，不再被场景自动切歌打断） */
export function playBgmManual(trackId: BgmTrackId): void {
  oneShotActive = false;
  returnTrack = null;
  userPaused = false;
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
  startTrack(trackId, { forceRestart: activeTrack !== trackId || !activeManual });
  notifyBgm();
}

/** 退出手动点播，恢复随页面/时代自动切歌 */
export function resumeAutoBgm(): void {
  if (!manualTrack) return;
  manualTrack = null;
  userPaused = false;
  const fallback = lastAutoTrack ?? 'title';
  targetTrack = fallback;
  if (canPlayAudio() && bgmVolume > 0.001) {
    startTrack(fallback, { forceRestart: true });
  }
  notifyBgm();
}

/** 暂停/继续当前背景音乐，返回切换后是否处于播放状态 */
export function toggleBgmPause(): boolean {
  if (!canPlayAudio()) return false;
  if (bgmVolume <= 0.001) {
    userPaused = false;
    setBgmVolume(DEFAULT_BGM_VOLUME);
    return true;
  }
  if (!activeAudio || (userPaused && (activeTrack !== targetTrack || activeManual !== Boolean(manualTrack)))) {
    userPaused = false;
    const id = manualTrack ?? targetTrack ?? lastAutoTrack ?? 'title';
    targetTrack = id;
    startTrack(id);
    notifyBgm();
    return true;
  }
  if (activeAudio.paused) {
    userPaused = false;
    activeAudio.volume = bgmVolume;
    void activeAudio.play()
      .then(() => notifyBgm())
      .catch(() => ensureGestureUnlock());
    notifyBgm();
    return true;
  }
  userPaused = true;
  clearPending();
  stopFade();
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
  if (bgmVolume <= 0.001) {
    clearPending();
    stopFade();
    if (activeAudio) activeAudio.pause();
    notifyBgm();
    return;
  }
  userPaused = false;
  if (activeAudio && oneShotActive && activeAudio.ended) {
    finishOneShot(activeAudio);
    return;
  }
  if (activeAudio && activeManual === Boolean(manualTrack) && activeTrack === (targetTrack ?? activeTrack) && !activeAudio.error) {
    if (activeAudio.ended && !manualTrack && isResultTrack(activeTrack)) {
      notifyBgm();
      return;
    }
    activeAudio.volume = bgmVolume;
    if (activeAudio.paused) {
      void activeAudio.play()
        .then(() => notifyBgm())
        .catch(() => ensureGestureUnlock());
    }
  } else if (targetTrack) {
    startTrack(targetTrack);
  }
  notifyBgm();
}

export function getBgmVolume(): number {
  return bgmVolume;
}
