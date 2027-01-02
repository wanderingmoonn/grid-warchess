/**
 * 商业级 WebAudio 分层拟音与交互音效引擎（零外部音频依赖、零下载延迟）。
 *
 * 设计要点：
 * 1. 单例共享 AudioContext + 主总线动态压缩器（DynamicsCompressorNode）+ 轻度短厅堂混响总线，
 *    避免高频战斗/AI 回合连发时削波爆音或句柄泄漏；
 * 2. 以「滤波噪声爆发 + 金属/木石模态谐振 + 频率包络下潜 + ±6% 随机微调」模拟实体材质打击感，
 *    区分刀剑、钝击、弓弩、火枪、连发机枪、重炮轰炸、科幻光束、奇幻法术、修真剑气与 5 类受击材质；
 * 3. 与 `CombatMotion.impactMs` 精确对齐：起手音在 0ms 触发，命中材质音与击杀音对齐弹道/挥砍命中帧，
 *    反击音对齐 `counter.atMs`；
 * 4. 后台/首次交互自动解锁恢复；无 AudioContext（jsdom / SSR）环境静默降级，纯分类函数可离线单测。
 */

import type { Action, CombatDefeats, GameState, Terrain, Unit, UnitTypeDef } from '../core/types.ts';
import { isNaval } from '../core/naval.ts';
import { hasHoverModule, LANCE_KIND, MODULES, resolveArmorWeapon } from '../core/armor.ts';
import { baseUnitType } from '../core/unit-variant.ts';
import type { CombatMotion } from './combat-motion.ts';
import type { VolleyMotion } from './combat-volley.ts';

const SFX_VOLUME_KEY = 'warchess:sfx:v1';
const DEFAULT_SFX_VOLUME = 0.7;

export type UiSfxKind =
  | 'ui-click'
  | 'ui-select'
  | 'ui-confirm'
  | 'ui-cancel'
  | 'ui-deny'
  | 'ui-panel'
  | 'ui-gold'
  | 'ui-recruit'
  | 'ui-build'
  | 'ui-undo'
  | 'ui-turn-end'
  | 'city-capture'
  | 'chest-open'
  | 'alert-wave'
  | 'era-up'
  | 'ability-cast'
  | 'heal'
  | 'victory'
  | 'defeat'
  | 'armor-mount'
  | 'armor-unmount'
  | 'armor-recharge'
  | 'device-smoke'
  | 'device-repair'
  | 'device-mine'
  | 'device-grapnel'
  | 'device-phase'
  | 'device-swarm'
  | 'device-shield'
  | 'device-lance-lock'
  | 'device-lance-strike';

export type WeaponSfxFamily =
  | 'blade'
  | 'blunt'
  | 'bow'
  | 'gun'
  | 'burst'
  | 'cannon'
  | 'beam'
  | 'magic'
  | 'qi'
  | 'railgun'
  | 'plasma'
  | 'laser'
  | 'emp'
  | 'flamer'
  | 'chainsaw'
  | 'missile'
  | 'gravity';

export type MoveSfxFamily = 'foot' | 'hoof' | 'mech' | 'walker' | 'hover' | 'water' | 'air' | 'qi';

export type ImpactSurface = 'flesh' | 'armor' | 'timber' | 'earth' | 'water';

/* ── 音量持久化与订阅 ─────────────────────────────────────────── */

let sfxVolume = loadSfxVolume();
const listeners = new Set<() => void>();

export function loadSfxVolume(): number {
  try {
    if (typeof localStorage === 'undefined') return DEFAULT_SFX_VOLUME;
    const raw = localStorage.getItem(SFX_VOLUME_KEY);
    if (raw === null) return DEFAULT_SFX_VOLUME;
    const v = Number(raw);
    return Number.isFinite(v) && v >= 0 && v <= 1 ? v : DEFAULT_SFX_VOLUME;
  } catch {
    return DEFAULT_SFX_VOLUME;
  }
}

export function getSfxVolume(): number {
  return sfxVolume;
}

export function setSfxVolume(volume: number): void {
  const clamped = Number.isFinite(volume) ? Math.min(1, Math.max(0, volume)) : DEFAULT_SFX_VOLUME;
  sfxVolume = Math.round(clamped * 100) / 100;
  try {
    if (typeof localStorage !== 'undefined') localStorage.setItem(SFX_VOLUME_KEY, String(sfxVolume));
  } catch {
    // 隐私模式静默忽略
  }
  if (masterGain && audioCtx) {
    try {
      masterGain.gain.setTargetAtTime(sfxVolume * 0.9, audioCtx.currentTime, 0.015);
    } catch {
      // ignore
    }
  }
  for (const fn of listeners) fn();
}

export function sfxLabel(volume: number): string {
  return volume <= 0.001 ? '音效 关' : `音效 ${Math.round(volume * 100)}%`;
}

export function subscribeSfx(fn: () => void): () => void {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

/* ── 共享 AudioContext 与母线（压缩 + 轻混响 + 预生成噪声表） ─── */

let audioCtx: AudioContext | null = null;
let masterGain: GainNode | null = null;
let dryBus: GainNode | null = null;
let wetSend: GainNode | null = null;
let whiteNoiseBuf: AudioBuffer | null = null;
let pinkNoiseBuf: AudioBuffer | null = null;

const lastPlayedAt = new Map<string, number>();

function ensureAudio(): { ctx: AudioContext; dry: GainNode; wet: GainNode } | null {
  if (sfxVolume <= 0.001 || typeof window === 'undefined') return null;
  const Ctx =
    window.AudioContext ??
    (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!Ctx) return null;

  if (!audioCtx) {
    try {
      audioCtx = new Ctx();
      const comp = audioCtx.createDynamicsCompressor();
      comp.threshold.value = -14;
      comp.knee.value = 18;
      comp.ratio.value = 6;
      comp.attack.value = 0.003;
      comp.release.value = 0.12;

      masterGain = audioCtx.createGain();
      masterGain.gain.value = sfxVolume * 0.9;

      dryBus = audioCtx.createGain();
      dryBus.gain.value = 1;
      dryBus.connect(comp);

      // 轻量短厅堂混响（0.28s 暖色衰减），让炮击、刀鸣、战鼓拥有空间感而不发干
      wetSend = audioCtx.createGain();
      wetSend.gain.value = 0.22;
      const conv = audioCtx.createConvolver();
      conv.buffer = buildRoomImpulse(audioCtx, 0.28);
      const wetFilter = audioCtx.createBiquadFilter();
      wetFilter.type = 'lowpass';
      wetFilter.frequency.value = 2800;
      wetSend.connect(conv);
      conv.connect(wetFilter);
      wetFilter.connect(comp);

      comp.connect(masterGain);
      masterGain.connect(audioCtx.destination);

      whiteNoiseBuf = buildNoiseBuffer(audioCtx, 1.5, false);
      pinkNoiseBuf = buildNoiseBuffer(audioCtx, 1.5, true);
    } catch {
      audioCtx = null;
      return null;
    }
  }
  if (audioCtx.state === 'suspended') {
    void audioCtx.resume().catch(() => {});
  }
  if (!dryBus || !wetSend) return null;
  return { ctx: audioCtx, dry: dryBus, wet: wetSend };
}

/** 在首次用户手势时提前唤醒音频上下文，避免第一击吞音。 */
export function unlockSfx(): void {
  if (typeof window === 'undefined') return;
  if (audioCtx && audioCtx.state === 'suspended') {
    void audioCtx.resume().catch(() => {});
  }
}

function buildNoiseBuffer(ctx: AudioContext, seconds: number, pink: boolean): AudioBuffer {
  const len = Math.max(1, Math.floor(ctx.sampleRate * seconds));
  const buf = ctx.createBuffer(1, len, ctx.sampleRate);
  const data = buf.getChannelData(0);
  let b0 = 0;
  let b1 = 0;
  let b2 = 0;
  let b3 = 0;
  let b4 = 0;
  let b5 = 0;
  let b6 = 0;
  for (let i = 0; i < len; i += 1) {
    const w = Math.random() * 2 - 1;
    if (!pink) {
      data[i] = w;
    } else {
      b0 = 0.99886 * b0 + w * 0.0555179;
      b1 = 0.99332 * b1 + w * 0.0750759;
      b2 = 0.96900 * b2 + w * 0.1538520;
      b3 = 0.86650 * b3 + w * 0.3104856;
      b4 = 0.55000 * b4 + w * 0.5329522;
      b5 = -0.7616 * b5 - w * 0.0168980;
      data[i] = (b0 + b1 + b2 + b3 + b4 + b5 + b6 + w * 0.5362) * 0.11;
      b6 = w * 0.115926;
    }
  }
  return buf;
}

function buildRoomImpulse(ctx: AudioContext, seconds: number): AudioBuffer {
  const len = Math.max(1, Math.floor(ctx.sampleRate * seconds));
  const buf = ctx.createBuffer(2, len, ctx.sampleRate);
  for (let ch = 0; ch < 2; ch += 1) {
    const data = buf.getChannelData(ch);
    for (let i = 0; i < len; i += 1) {
      const t = i / len;
      const env = Math.pow(1 - t, 2.8);
      data[i] = (Math.random() * 2 - 1) * env * 0.65;
    }
  }
  return buf;
}

function allowCue(key: string, cooldownMs: number): boolean {
  const now = typeof performance !== 'undefined' ? performance.now() : Date.now();
  const prev = lastPlayedAt.get(key) ?? -1e9;
  if (now - prev < cooldownMs) return false;
  lastPlayedAt.set(key, now);
  return true;
}

function jitter(base: number, spread = 0.06): number {
  return base * (1 + (Math.random() * 2 - 1) * spread);
}

/* ── 基础合成原语（滤波噪声 / 频率滑落体 / 谐振泛音） ─────────── */

interface Bus {
  ctx: AudioContext;
  dry: GainNode;
  wet: GainNode;
}

function noiseBurst(
  bus: Bus,
  t0: number,
  dur: number,
  opts: {
    pink?: boolean;
    gain: number;
    attack?: number;
    filterType: BiquadFilterType;
    freqStart: number;
    freqEnd?: number;
    q?: number;
    wet?: number;
  },
): void {
  const buf = opts.pink ? pinkNoiseBuf : whiteNoiseBuf;
  if (!buf) return;
  const src = bus.ctx.createBufferSource();
  src.buffer = buf;
  const maxOffset = Math.max(0, buf.duration - dur - 0.02);
  const offset = Math.random() * maxOffset;

  const filter = bus.ctx.createBiquadFilter();
  filter.type = opts.filterType;
  filter.Q.value = opts.q ?? 1;
  filter.frequency.setValueAtTime(Math.max(40, opts.freqStart), t0);
  if (opts.freqEnd !== undefined) {
    filter.frequency.exponentialRampToValueAtTime(Math.max(40, opts.freqEnd), t0 + dur);
  }

  const g = bus.ctx.createGain();
  const atk = Math.min(dur * 0.4, opts.attack ?? 0.005);
  g.gain.setValueAtTime(0.0001, t0);
  g.gain.linearRampToValueAtTime(opts.gain, t0 + atk);
  g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);

  src.connect(filter);
  filter.connect(g);
  g.connect(bus.dry);
  if (opts.wet && opts.wet > 0) {
    const wg = bus.ctx.createGain();
    wg.gain.value = opts.wet;
    g.connect(wg);
    wg.connect(bus.wet);
  }

  src.start(t0, offset, dur + 0.02);
  src.stop(t0 + dur + 0.03);
}

function toneBody(
  bus: Bus,
  t0: number,
  dur: number,
  opts: {
    type: OscillatorType;
    freqStart: number;
    freqEnd?: number;
    gain: number;
    attack?: number;
    lowpass?: number;
    wet?: number;
  },
): void {
  const osc = bus.ctx.createOscillator();
  osc.type = opts.type;
  osc.frequency.setValueAtTime(Math.max(25, opts.freqStart), t0);
  if (opts.freqEnd !== undefined) {
    osc.frequency.exponentialRampToValueAtTime(Math.max(25, opts.freqEnd), t0 + dur);
  }

  const g = bus.ctx.createGain();
  const atk = Math.min(dur * 0.45, opts.attack ?? 0.005);
  g.gain.setValueAtTime(0.0001, t0);
  g.gain.linearRampToValueAtTime(opts.gain, t0 + atk);
  g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);

  if (opts.lowpass) {
    const lp = bus.ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.value = opts.lowpass;
    osc.connect(lp);
    lp.connect(g);
  } else {
    osc.connect(g);
  }

  g.connect(bus.dry);
  if (opts.wet && opts.wet > 0) {
    const wg = bus.ctx.createGain();
    wg.gain.value = opts.wet;
    g.connect(wg);
    wg.connect(bus.wet);
  }

  osc.start(t0);
  osc.stop(t0 + dur + 0.02);
}

function metalPartials(
  bus: Bus,
  t0: number,
  baseFreq: number,
  dur: number,
  gain: number,
  ratios: readonly number[] = [1, 1.54, 2.31, 3.19],
  wet = 0.45,
): void {
  ratios.forEach((r, idx) => {
    const amp = gain / (1 + idx * 0.85);
    const d = dur * Math.pow(0.76, idx);
    toneBody(bus, t0, d, {
      type: idx % 2 === 0 ? 'triangle' : 'sine',
      freqStart: baseFreq * r,
      freqEnd: baseFreq * r * 0.992,
      gain: amp,
      attack: 0.002,
      wet,
    });
  });
}

/* ── 单位兵器 / 移动方式 / 受击材质分类（纯函数，可直接单测） ── */

function tokenizeUnitKey(unitType: string, def?: Partial<UnitTypeDef> | null): {
  id: string;
  art: string;
  tokens: Set<string>;
  has: (...words: string[]) => boolean;
} {
  const id = baseUnitType(unitType).toLowerCase();
  const art = (def?.artId ?? '').toLowerCase();
  const raw = `${id} ${art}`;
  const tokens = new Set(raw.split(/[^a-z0-9]+/).filter(Boolean));
  const has = (...words: string[]): boolean => words.some((w) => tokens.has(w));
  return { id, art, tokens, has };
}

/** 按时代 7/8 装甲模块 ID 映射到专属武器音效族。 */
export function classifyArmorWeaponModuleSfx(weaponId: string | undefined): WeaponSfxFamily | undefined {
  if (!weaponId) return undefined;
  switch (weaponId.toLowerCase()) {
    case 'railgun':
      return 'railgun';
    case 'plasmacannon':
    case 'plasmaedge':
      return 'plasma';
    case 'laserarray':
    case 'ciws':
      return 'laser';
    case 'empcannon':
      return 'emp';
    case 'micromissile':
    case 'pod_missile':
    case 'slowmissile':
      return 'missile';
    case 'gravityhammer':
      return 'gravity';
    case 'flamer':
      return 'flamer';
    case 'chainsaw':
      return 'chainsaw';
    case 'autocannon':
    case 'coax':
    case 'flak':
      return 'burst';
    case 'antitank':
    case 'twin':
    case 'grenade':
      return 'cannon';
    case 'dozer':
    case 'maghammer':
    case 'ram':
      return 'blunt';
    default:
      return undefined;
  }
}

export function classifyWeaponSfx(
  unitType: string,
  def?: Partial<UnitTypeDef> | null,
  motionKind?: number,
  weaponId?: string,
): WeaponSfxFamily {
  const fromModule = classifyArmorWeaponModuleSfx(weaponId);
  if (fromModule) return fromModule;

  const { id, has } = tokenizeUnitKey(unitType, def);
  const range = def?.range ?? 1;
  const era = def?.era ?? 1;

  // 0a. 时代 7 / 时代 8 装甲与聚变时代单位精确分派（彻底避免 armor_tower/armor_hunter 误判弓箭或千篇一律光束）
  if (id.startsWith('armor_')) {
    if (id === 'armor_tower') return 'railgun';
    if (id === 'armor_hunter' || id === 'armor_drone2') return 'laser';
    if (id === 'armor_swarm') return 'missile';
    if (id === 'armor_hawk' || id === 'armor_drone') return 'burst';
    if (id === 'armor_anvil' || id === 'armor_forge') return 'cannon';
    return 'blunt';
  }

  // 0b. 诸神之门（gate-of-the-gods）：神明与天兵专属神术/灵刃音效（不误落为木弓）
  if (id === 'gate-celestial' || id === 'deity-odin' || id === 'deity-nuada' || id === 'deity-houtu' || id === 'deity-vishnu') {
    return 'qi';
  }
  if (id.startsWith('deity-')) {
    return 'magic';
  }

  // 0. 明确排除收容物不串入修真/太空
  if (id === 'immortal-lizard') return 'blunt';
  if (id === 'giant-eel') return 'blunt';
  if (has('statue', 'wax', 'elder', 'containment', 'slender') || id === 'horror-elder' || id === 'wax-effigy') {
    return 'magic';
  }

  // 1. 修真：剑修 / 阵法 / 灵器 / 仙人（词边界精确识别，避免 pillbox 撞 pill、cultivation 撞 ion）
  if (
    id.startsWith('cult_') ||
    id.startsWith('cultivation-') ||
    id.startsWith('cultivator-') ||
    has(
      'cultivator',
      'immortal',
      'taoist',
      'daoist',
      'talisman',
      'xiuxian',
      'jianxiu',
      'fashu',
      'formation',
      'spirit',
    )
  ) {
    return 'qi';
  }

  // 2. 海军舰艇优先于太空（避免 nv_cruiser / nv_battlecruiser 撞太空 cruiser 变激光）
  if (isNaval(def) || id.startsWith('nv_')) {
    if (has('siren', 'fireship')) return 'magic';
    if (has('dromon', 'galley', 'trireme', 'cog', 'kayak') || id === 'tower_ship') return 'bow';
    if (has('boat', 'ferry', 'transport', 'oiler', 'tender', 'repair')) return 'blade';
    return 'cannon';
  }

  // 3. 太空 / 装甲聚变时代 / 激光 / 等离子 / 电磁炮
  if (
    id.startsWith('space_') ||
    id.startsWith('orbital_') ||
    id.startsWith('moon_') ||
    id.startsWith('station-') ||
    id.startsWith('armor_') ||
    id.startsWith('sat_') ||
    has('laser', 'plasma', 'railgun', 'ion', 'orbital', 'starship', 'mecha', 'exo', 'cyber', 'beam', 'photon', 'gauss', 'fusion', 'drone', 'drone2') ||
    era >= 7
  ) {
    if (has('missile', 'torpedo', 'bomb', 'artillery', 'nuke', 'mass', 'driver', 'silo')) return 'cannon';
    return 'beam';
  }

  // 4. 奇幻魔法 / 圣光 / 亡灵 / 火焰 / 寒冰 / 龙息 / 巫术
  if (
    has(
      'mage',
      'wizard',
      'archmage',
      'sorcerer',
      'necromancer',
      'lich',
      'priest',
      'angel',
      'phoenix',
      'dragon',
      'elemental',
      'elementalist',
      'druid',
      'shaman',
      'warlock',
      'healer',
      'rune',
      'arcane',
      'flame',
      'flamethrower',
      'frost',
      'lightning',
      'ghost',
      'wraith',
      'shadow',
      'demon',
      'vampire',
      'void',
      'witch',
      'curser',
      'illusionist',
      'alchemist',
      'bard',
      'harpy',
      'siren',
    ) ||
    id === 'elf-queen' ||
    id === 'slime-boss'
  ) {
    // 奇幻近战骑士/兽人/魔像/龙骑兵等保留冷兵器/钝击
    if (id === 'dragoon-rider') return 'blade';
    if (has('knight', 'paladin', 'orc', 'dwarf', 'goblin', 'troll', 'wolf', 'giant', 'golem', 'treant') && range <= 1) {
      return has('giant', 'golem', 'troll', 'treant', 'orc') ? 'blunt' : 'blade';
    }
    return 'magic';
  }

  // 5. 重炮 / 榴弹 / 坦克 / 轰炸机 / 火箭 / 导弹 / 投石机 / 炮台
  if (
    has(
      'cannon',
      'siegecannon',
      'artillery',
      'howitzer',
      'mortar',
      'trenchmortar',
      'tank',
      'heavytank',
      'landship',
      'mbt',
      'sph',
      'spg',
      'mlrs',
      'atgun',
      'atgm',
      'sam',
      'culverin',
      'railwaygun',
      'bomber',
      'battleship',
      'catapult',
      'trebuchet',
      'ballista',
      'rocket',
      'missile',
      'torpedo',
      'siege',
      'destroyer',
      'frigate',
      'cruiser',
      'ironclad',
      'dreadnought',
      'gunboat',
      'submarine',
      'battery',
      'grenadier',
      'silo',
    ) ||
    id === 'heavy_mortar' ||
    id === 'mod_heavy_mortar' ||
    id === 'dwarf-siegecart'
  ) {
    if (has('ballista')) return 'bow';
    return 'cannon';
  }

  // 6. 连发枪械 / 机枪 / 碉堡 / 装甲车 / 突击队 / 防空 / 武装直升机 / 战斗机
  if (
    has(
      'mg',
      'hmg',
      'mgbunker',
      'pillbox',
      'machine',
      'commando',
      'smg',
      'submachine',
      'aa',
      'flak',
      'fighter',
      'biplane',
      'sturmovik',
      'attack',
      'jet',
      'stealth',
      'helicopter',
      'heli',
      'chopper',
      'gunship',
      'autocannon',
      'gatling',
      'paratrooper',
      'paratroop',
      'assault',
      'marine',
      'specops',
      'armoredcar',
      'mechinf',
      'uav',
      'trenchraider',
    )
  ) {
    return 'burst';
  }

  // 7. 冷兵器长柄与剑士显式拦截（避免长枪兵/戟兵/圣剑勇者因射程>=2 掉进弓箭或火枪）
  if (
    has('spearman', 'halberdier', 'pikeman', 'swordsman', 'axeman', 'hoplite', 'legionary', 'knight', 'lancer', 'hussar', 'cuirassier') ||
    id === 'sword-saint'
  ) {
    return 'blade';
  }

  // 8. 单发火枪 / 步枪 / 狙击 / 燧发枪 / 线列步兵 / 现代防御工事
  if (
    has(
      'musketeer',
      'musket',
      'rifleman',
      'rifle',
      'sniper',
      'sharpshooter',
      'flintlock',
      'lineinfantry',
      'arquebus',
      'dragoon',
      'carbine',
      'pistol',
      'gunner',
      'infantry',
      'bunker',
      'fortress',
      'recon',
    ) ||
    (range >= 2 && era >= 3 && era <= 6 && !has('archer', 'bow', 'crossbow', 'longbow', 'sling', 'slinger', 'javelin', 'javelineer', 'catapult', 'trebuchet', 'mage'))
  ) {
    return 'gun';
  }

  // 9. 弓弩 / 标枪 / 投石 / 箭塔
  if (
    has('archer', 'bow', 'crossbow', 'longbow', 'ranger', 'sling', 'slinger', 'javelin', 'javelineer', 'skirmisher', 'hunter', 'throw', 'spearthrower', 'nubian', 'horsearcher', 'tower', 'watchtower', 'keep', 'donjon') ||
    (range >= 2 && era <= 2)
  ) {
    return 'bow';
  }

  // 10. 钝器 / 冲车 / 锤 / 巨兽
  if (has('ram', 'club', 'mace', 'hammer', 'giant', 'golem', 'troll', 'ogre', 'bear', 'elephant', 'mammoth', 'treant', 'beast', 'hound', 'hellhound', 'wolf', 'werewolf', 'boar', 'monk', 'minotaur')) {
    return 'blunt';
  }

  if (motionKind === 1 && range >= 2) return era >= 3 ? 'gun' : 'bow';
  return 'blade';
}

export function classifyMoveSfx(
  unitType: string,
  def?: Partial<UnitTypeDef> | null,
  airborne?: boolean,
): MoveSfxFamily {
  const { id, has } = tokenizeUnitKey(unitType, def);

  // 0. 时代 7 / 时代 8 装甲与聚变时代精确机动音（悬浮反重力 / 液压双足步行 / 重装履带 / 轻型无人机）
  if (id.startsWith('armor_')) {
    if (def?.category === 'building') return 'mech';
    if (id === 'armor_swarm' || id === 'armor_hunter' || id === 'armor_drone2' || airborne) {
      return 'hover';
    }
    if (id === 'armor_drone') return 'air';
    if (id === 'armor_hawk' || id === 'armor_anvil' || id === 'armor_forge') return 'walker';
    return 'mech';
  }

  // 1. 建筑/墙体/固定工事（如反坦克拒马、炮台、夯土城墙）默认不走飞行/水军
  if (def?.category === 'building' && !isNaval(def) && def?.layer !== 'air' && !def?.abilities?.includes('fly-over')) {
    return (def?.era ?? 1) >= 7 ? 'mech' : 'foot';
  }

  // 1b. 诸神之门（gate-of-the-gods）：奇美拉走奔袭蹄步，其余浮空真神走空灵御风音效（避免误判螺旋桨/直升机）
  if (id === 'deity-forge') return 'hoof';
  if (id.startsWith('deity-')) return 'qi';
  if (id === 'gate-prayer' || id === 'gate-celestial') return 'foot';

  // 2. 水军（排除陆地坦克 ind_landship）
  if (
    isNaval(def) ||
    id.startsWith('nv_') ||
    has('ship', 'boat', 'galley', 'frigate', 'destroyer', 'cruiser', 'battlecruiser', 'battleship', 'submarine', 'carrier', 'trireme', 'ironclad', 'dromon', 'carrack', 'galleon', 'gunboat', 'kayak', 'ferry', 'cog', 'shipofline', 'siren')
  ) {
    return 'water';
  }

  // 3. 空中/飞行单位（词边界匹配，避免 combat-engineer / battery 撞 bat、dragonsteeth 撞 dragon）
  if (
    def?.layer === 'air' ||
    (def?.abilities ?? []).includes('fly-over') ||
    id.startsWith('af_') ||
    id.startsWith('missile-') ||
    has(
      'plane',
      'biplane',
      'fighter',
      'bomber',
      'sturmovik',
      'chopper',
      'helicopter',
      'heli',
      'gunship',
      'airship',
      'zeppelin',
      'balloon',
      'awacs',
      'dragon',
      'phoenix',
      'angel',
      'griffin',
      'pegasus',
      'wyvern',
      'drone',
      'drone2',
      'uav',
      'starship',
      'corvette',
      'shuttle',
      'ufo',
      'bird',
      'eagle',
      'bat',
      'gargoyle',
      'harpy',
      'vampire',
      'demon',
      'imp',
    ) ||
    id === 'air-elemental' ||
    id === 'cultivator-spirit'
  ) {
    return 'air';
  }

  // 4. 修真与灵体/幽灵（排除不灭孽蜥）
  if (
    id !== 'immortal-lizard' &&
    (id.startsWith('cult_') ||
      id.startsWith('cultivation-') ||
      has('cultivator', 'immortal', 'taoist', 'daoist', 'ghost', 'wraith', 'spirit', 'shadow', 'void', 'phantom'))
  ) {
    return 'qi';
  }

  // 5. 机械/装甲/火炮/战车（词边界匹配，避免 engineer 撞 engine、rammed 撞 ram）
  if (
    id.startsWith('armor_') ||
    has(
      'tank',
      'heavytank',
      'landship',
      'mbt',
      'artillery',
      'armored',
      'armoredcar',
      'mechinf',
      'truck',
      'car',
      'jeep',
      'halftrack',
      'mech',
      'mecha',
      'walker',
      'rover',
      'apc',
      'ifv',
      'spg',
      'sph',
      'mlrs',
      'atgun',
      'sam',
      'howitzer',
      'culverin',
      'railwaygun',
      'siegecannon',
      'siegecart',
      'catapult',
      'trebuchet',
      'ballista',
      'chariot',
      'ram',
      'cannon',
      'train',
      'tractor',
      'recon',
      'mortar',
    ) ||
    (def?.era ?? 1) >= 7
  ) {
    return 'mech';
  }

  // 6. 骑兵与四足兽类
  if (
    has(
      'cavalry',
      'cataphract',
      'knight',
      'rider',
      'horse',
      'horsearcher',
      'lancer',
      'hussar',
      'cuirassier',
      'dragoon',
      'wolf',
      'werewolf',
      'hound',
      'hellhound',
      'boar',
      'elephant',
      'camel',
      'centaur',
      'stag',
      'unicorn',
      'mounted',
    )
  ) {
    return 'hoof';
  }

  return 'foot';
}

export function classifyImpactSurface(
  target?: Partial<UnitTypeDef> | null,
  motionSurface?: CombatMotion['surface'],
): ImpactSurface {
  if (motionSurface === 'water') return 'water';
  if (motionSurface === 'timber') return 'timber';
  if (motionSurface === 'earth') return 'earth';
  if (isNaval(target)) return 'water';
  if (target?.category === 'building') return 'earth';
  if ((target?.armor ?? 0) >= 3 || target?.bio === false) return 'armor';
  return 'flesh';
}

/* ── 具体音效合成实现 ─────────────────────────────────────────── */

export function playSfx(kind: UiSfxKind, gainScale = 1): void {
  const cooldown =
    kind === 'ui-click' || kind === 'ui-select' ? 35 :
    kind === 'ui-panel' ? 60 :
    kind === 'ui-gold' ? 45 : 70;
  if (!allowCue(`sfx:${kind}`, cooldown)) return;
  const bus = ensureAudio();
  if (!bus) return;
  const t = bus.ctx.currentTime + 0.004;
  const g = Math.max(0.15, Math.min(1.4, gainScale));

  switch (kind) {
    case 'ui-click': {
      // 温润木石棋子轻点：短木质共鸣体 + 轻微指尖瞬态
      toneBody(bus, t, 0.042, {
        type: 'triangle',
        freqStart: jitter(680, 0.05),
        freqEnd: jitter(260, 0.05),
        gain: 0.16 * g,
        attack: 0.002,
      });
      noiseBurst(bus, t, 0.018, {
        pink: true,
        gain: 0.08 * g,
        attack: 0.001,
        filterType: 'bandpass',
        freqStart: jitter(1800, 0.08),
        q: 2.2,
      });
      break;
    }
    case 'ui-select': {
      // 选中棋子：清脆木棋轻敲 + 极轻清亮泛音
      toneBody(bus, t, 0.055, {
        type: 'triangle',
        freqStart: jitter(540, 0.04),
        freqEnd: jitter(230, 0.04),
        gain: 0.2 * g,
        attack: 0.002,
        wet: 0.15,
      });
      toneBody(bus, t + 0.008, 0.065, {
        type: 'sine',
        freqStart: jitter(1040, 0.03),
        freqEnd: jitter(1120, 0.03),
        gain: 0.07 * g,
        attack: 0.003,
        wet: 0.2,
      });
      break;
    }
    case 'ui-confirm': {
      // 确认/出征印章：低沉厚实落印 + 铜质微鸣
      toneBody(bus, t, 0.07, {
        type: 'triangle',
        freqStart: jitter(420, 0.04),
        freqEnd: 170,
        gain: 0.22 * g,
        attack: 0.002,
        wet: 0.2,
      });
      toneBody(bus, t + 0.03, 0.11, {
        type: 'sine',
        freqStart: jitter(660, 0.02),
        freqEnd: jitter(880, 0.02),
        gain: 0.11 * g,
        attack: 0.004,
        wet: 0.3,
      });
      break;
    }
    case 'ui-cancel': {
      toneBody(bus, t, 0.06, {
        type: 'triangle',
        freqStart: jitter(360, 0.04),
        freqEnd: 175,
        gain: 0.14 * g,
        attack: 0.002,
      });
      break;
    }
    case 'ui-deny': {
      // 温和低沉双木叩，不做刺耳蜂鸣
      toneBody(bus, t, 0.075, { type: 'triangle', freqStart: 225, freqEnd: 165, gain: 0.18 * g, attack: 0.003 });
      toneBody(bus, t + 0.08, 0.095, { type: 'triangle', freqStart: 185, freqEnd: 130, gain: 0.16 * g, attack: 0.003 });
      break;
    }
    case 'ui-panel': {
      // 羊皮纸轻翻声
      noiseBurst(bus, t, 0.075, {
        pink: true,
        gain: 0.11 * g,
        attack: 0.012,
        filterType: 'bandpass',
        freqStart: jitter(900, 0.08),
        freqEnd: jitter(2100, 0.08),
        q: 1.4,
      });
      break;
    }
    case 'ui-gold': {
      metalPartials(bus, t, jitter(2580, 0.04), 0.16, 0.11 * g, [1, 1.48, 2.18], 0.35);
      metalPartials(bus, t + 0.055, jitter(3120, 0.04), 0.19, 0.1 * g, [1, 1.52, 2.27], 0.4);
      break;
    }
    case 'ui-recruit': {
      // 兵营集结：低鼓点 + 铁器脆响
      toneBody(bus, t, 0.16, { type: 'sine', freqStart: 145, freqEnd: 58, gain: 0.3 * g, attack: 0.004, wet: 0.3 });
      noiseBurst(bus, t, 0.045, { pink: true, gain: 0.14 * g, filterType: 'bandpass', freqStart: 620, q: 1.5 });
      metalPartials(bus, t + 0.025, jitter(1420, 0.05), 0.2, 0.08 * g, [1, 1.62, 2.41], 0.35);
      break;
    }
    case 'ui-build': {
      // 营造敲击：两声错落木石夯筑
      for (const offset of [0, 0.095]) {
        toneBody(bus, t + offset, 0.085, { type: 'triangle', freqStart: jitter(240, 0.06), freqEnd: 82, gain: 0.24 * g, attack: 0.002, wet: 0.25 });
        noiseBurst(bus, t + offset, 0.045, { pink: true, gain: 0.16 * g, filterType: 'lowpass', freqStart: 1200, freqEnd: 340 });
      }
      break;
    }
    case 'ui-undo': {
      toneBody(bus, t, 0.085, { type: 'sine', freqStart: 320, freqEnd: 480, gain: 0.12 * g, attack: 0.005 });
      noiseBurst(bus, t, 0.06, { pink: true, gain: 0.07 * g, filterType: 'bandpass', freqStart: 1400, freqEnd: 700, q: 1.6 });
      break;
    }
    case 'ui-turn-end': {
      toneBody(bus, t, 0.05, { type: 'triangle', freqStart: 460, freqEnd: 220, gain: 0.17 * g, attack: 0.002, wet: 0.2 });
      toneBody(bus, t + 0.048, 0.07, { type: 'triangle', freqStart: 340, freqEnd: 160, gain: 0.14 * g, attack: 0.002, wet: 0.2 });
      break;
    }
    case 'city-capture': {
      // 破城：低沉战鼓双击 + 铜管五度庄严上扬
      toneBody(bus, t, 0.28, { type: 'sine', freqStart: 125, freqEnd: 44, gain: 0.38 * g, attack: 0.004, wet: 0.5 });
      toneBody(bus, t + 0.16, 0.36, { type: 'sine', freqStart: 138, freqEnd: 48, gain: 0.42 * g, attack: 0.004, wet: 0.55 });
      noiseBurst(bus, t, 0.18, { pink: true, gain: 0.18 * g, filterType: 'lowpass', freqStart: 600, freqEnd: 180, wet: 0.4 });
      for (const [dt, f] of [[0.14, 293.66], [0.24, 440], [0.34, 587.33]] as const) {
        toneBody(bus, t + dt, 0.48, { type: 'sawtooth', freqStart: f, freqEnd: f * 1.003, gain: 0.075 * g, attack: 0.04, lowpass: 1450, wet: 0.6 });
      }
      break;
    }
    case 'chest-open': {
      // 锁扣轻弹 + 明亮五声宝箱华彩
      toneBody(bus, t, 0.045, { type: 'triangle', freqStart: 520, freqEnd: 220, gain: 0.18 * g, attack: 0.002 });
      const notes = [587.33, 739.99, 880, 1174.66];
      notes.forEach((f, idx) => {
        metalPartials(bus, t + 0.045 + idx * 0.055, f, 0.28, 0.095 * g, [1, 2.01], 0.55);
      });
      break;
    }
    case 'alert-wave': {
      // 远征增援预警号角（紧张低铜管三全音/小二度告警）
      for (const [dt, f] of [[0, 220], [0.22, 233.08]] as const) {
        toneBody(bus, t + dt, 0.32, { type: 'sawtooth', freqStart: f * 0.98, freqEnd: f, gain: 0.11 * g, attack: 0.04, lowpass: 980, wet: 0.55 });
        toneBody(bus, t + dt, 0.32, { type: 'triangle', freqStart: f * 0.5, freqEnd: f * 0.5, gain: 0.14 * g, attack: 0.03, wet: 0.45 });
      }
      break;
    }
    case 'era-up': {
      // 时代跃迁/进化：深厚青铜钟鸣 + 暖和弦舒展
      metalPartials(bus, t, 293.66, 0.72, 0.16 * g, [1, 1.5, 2.02, 2.98], 0.65);
      toneBody(bus, t + 0.12, 0.55, { type: 'triangle', freqStart: 440, freqEnd: 442, gain: 0.1 * g, attack: 0.05, wet: 0.5 });
      toneBody(bus, t + 0.22, 0.6, { type: 'sine', freqStart: 587.33, freqEnd: 589, gain: 0.09 * g, attack: 0.05, wet: 0.55 });
      break;
    }
    case 'ability-cast': {
      noiseBurst(bus, t, 0.22, { pink: true, gain: 0.12 * g, attack: 0.03, filterType: 'bandpass', freqStart: 600, freqEnd: 2400, q: 2.4, wet: 0.5 });
      toneBody(bus, t + 0.02, 0.28, { type: 'sine', freqStart: 523.25, freqEnd: 783.99, gain: 0.1 * g, attack: 0.03, wet: 0.5 });
      break;
    }
    case 'heal': {
      for (const [dt, f] of [[0, 523.25], [0.07, 659.25], [0.14, 783.99]] as const) {
        toneBody(bus, t + dt, 0.28, { type: 'sine', freqStart: f, freqEnd: f * 1.01, gain: 0.095 * g, attack: 0.02, wet: 0.55 });
      }
      break;
    }
    case 'victory': {
      // 凯旋和弦（D 大调温暖号角分解）
      toneBody(bus, t, 0.3, { type: 'sine', freqStart: 146.83, freqEnd: 73.42, gain: 0.28 * g, attack: 0.01, wet: 0.5 });
      const chord = [[0.04, 293.66], [0.16, 369.99], [0.28, 440], [0.42, 587.33]] as const;
      for (const [dt, f] of chord) {
        toneBody(bus, t + dt, 0.65, { type: 'sawtooth', freqStart: f, freqEnd: f * 1.002, gain: 0.068 * g, attack: 0.04, lowpass: 1500, wet: 0.6 });
        toneBody(bus, t + dt, 0.65, { type: 'triangle', freqStart: f, freqEnd: f, gain: 0.08 * g, attack: 0.03, wet: 0.5 });
      }
      break;
    }
    case 'defeat': {
      // 战败低沉下行
      const notes = [[0, 293.66], [0.22, 261.63], [0.46, 220]] as const;
      for (const [dt, f] of notes) {
        toneBody(bus, t + dt, 0.45, { type: 'triangle', freqStart: f, freqEnd: f * 0.985, gain: 0.14 * g, attack: 0.03, lowpass: 850, wet: 0.55 });
      }
      break;
    }
    case 'armor-mount': {
      // 装甲装配：气动液压合锁 + 沉稳金属咔嗒 + 双音通电自检
      noiseBurst(bus, t, 0.075, { pink: true, gain: 0.12 * g, attack: 0.008, filterType: 'bandpass', freqStart: 1600, freqEnd: 680, q: 1.8 });
      toneBody(bus, t + 0.04, 0.085, { type: 'triangle', freqStart: jitter(220, 0.05), freqEnd: 88, gain: 0.24 * g, attack: 0.002, wet: 0.22 });
      metalPartials(bus, t + 0.045, jitter(1480, 0.05), 0.12, 0.085 * g, [1, 1.56, 2.28], 0.3);
      toneBody(bus, t + 0.11, 0.09, { type: 'sine', freqStart: 660, freqEnd: 880, gain: 0.09 * g, attack: 0.006, wet: 0.32 });
      break;
    }
    case 'armor-unmount': {
      // 装甲拆卸：棘轮松锁 + 气压泄放
      metalPartials(bus, t, jitter(1160, 0.06), 0.09, 0.08 * g, [1, 1.48], 0.25);
      toneBody(bus, t + 0.03, 0.08, { type: 'triangle', freqStart: 320, freqEnd: 150, gain: 0.16 * g, attack: 0.002 });
      noiseBurst(bus, t + 0.05, 0.11, { pink: false, gain: 0.1 * g, attack: 0.01, filterType: 'bandpass', freqStart: 2400, freqEnd: 920, q: 1.6 });
      break;
    }
    case 'armor-recharge': {
      // 装配坞整备补能：聚变电容上行充能 + 满电确认泛音
      toneBody(bus, t, 0.26, { type: 'sawtooth', freqStart: 240, freqEnd: 740, gain: 0.085 * g, attack: 0.025, lowpass: 1450, wet: 0.4 });
      for (const [dt, f] of [[0.14, 587.33], [0.22, 880]] as const) {
        toneBody(bus, t + dt, 0.22, { type: 'sine', freqStart: f, freqEnd: f * 1.01, gain: 0.1 * g, attack: 0.01, wet: 0.45 });
      }
      break;
    }
    case 'device-smoke': {
      // 烟幕投射筒：发射闷响 + 持续高压烟雾泄放嘶声
      toneBody(bus, t, 0.09, { type: 'sine', freqStart: 165, freqEnd: 58, gain: 0.26 * g, attack: 0.002, wet: 0.25 });
      noiseBurst(bus, t + 0.04, 0.38, { pink: true, gain: 0.22 * g, attack: 0.035, filterType: 'bandpass', freqStart: 1850, freqEnd: 620, q: 1.1, wet: 0.4 });
      break;
    }
    case 'device-repair': {
      // 整备机械臂：高频电弧焊花短促爆裂 + 液压回位 + 护盾稳态提示
      for (const dt of [0, 0.055, 0.11]) {
        noiseBurst(bus, t + dt, 0.045, { pink: false, gain: 0.15 * g, attack: 0.002, filterType: 'bandpass', freqStart: jitter(3400, 0.12), freqEnd: 1500, q: 2.2 });
      }
      toneBody(bus, t + 0.13, 0.22, { type: 'sine', freqStart: 523.25, freqEnd: 783.99, gain: 0.1 * g, attack: 0.015, wet: 0.45 });
      break;
    }
    case 'device-mine': {
      // 战术布雷筒：两枚机械投雷咔嗒 + 双声武装提示音
      for (const [idx, dt] of ([0, 0.095] as const).entries()) {
        toneBody(bus, t + dt, 0.055, { type: 'triangle', freqStart: jitter(260, 0.06), freqEnd: 92, gain: 0.2 * g, attack: 0.002 });
        toneBody(bus, t + dt + 0.04, 0.065, { type: 'sine', freqStart: idx === 0 ? 960 : 1280, freqEnd: idx === 0 ? 960 : 1280, gain: 0.08 * g, attack: 0.003, wet: 0.25 });
      }
      break;
    }
    case 'device-grapnel': {
      // 弹射钩索吊舱：金属绞盘高速牵引拉升 + 铁锚锁紧重响
      toneBody(bus, t, 0.18, { type: 'sawtooth', freqStart: 320, freqEnd: 1380, gain: 0.09 * g, attack: 0.012, lowpass: 2100, wet: 0.3 });
      noiseBurst(bus, t, 0.16, { pink: false, gain: 0.14 * g, attack: 0.01, filterType: 'bandpass', freqStart: 1200, freqEnd: 3200, q: 2.0 });
      metalPartials(bus, t + 0.16, jitter(1340, 0.06), 0.11, 0.1 * g, [1, 1.54, 2.2], 0.3);
      toneBody(bus, t + 0.16, 0.08, { type: 'sine', freqStart: 155, freqEnd: 52, gain: 0.24 * g, attack: 0.002 });
      break;
    }
    case 'device-phase': {
      // 相位穿越：未来感量子折叠高频闪烁 + 空间瞬移收束
      toneBody(bus, t, 0.22, { type: 'sine', freqStart: 620, freqEnd: 2240, gain: 0.11 * g, attack: 0.01, wet: 0.55 });
      toneBody(bus, t + 0.04, 0.24, { type: 'triangle', freqStart: 1580, freqEnd: 380, gain: 0.1 * g, attack: 0.008, wet: 0.55 });
      noiseBurst(bus, t + 0.02, 0.18, { pink: false, gain: 0.14 * g, attack: 0.015, filterType: 'bandpass', freqStart: 2800, freqEnd: 900, q: 2.6, wet: 0.5 });
      break;
    }
    case 'device-swarm': {
      // 蜂群弹射 / 无人机蜂群：气动弹射舱门 + 两架无人机相继升空疾驰
      noiseBurst(bus, t, 0.08, { pink: true, gain: 0.13 * g, attack: 0.006, filterType: 'bandpass', freqStart: 1400, freqEnd: 650, q: 1.5 });
      for (const dt of [0.05, 0.145]) {
        toneBody(bus, t + dt, 0.16, { type: 'triangle', freqStart: jitter(340, 0.05), freqEnd: jitter(960, 0.05), gain: 0.095 * g, attack: 0.015, lowpass: 2200, wet: 0.35 });
        noiseBurst(bus, t + dt, 0.15, { pink: true, gain: 0.1 * g, attack: 0.02, filterType: 'bandpass', freqStart: 680, freqEnd: 2100, q: 1.8, wet: 0.3 });
      }
      break;
    }
    case 'device-shield': {
      // 护盾投影器：六边形全息能量穹顶展开谐波和弦
      noiseBurst(bus, t, 0.22, { pink: true, gain: 0.12 * g, attack: 0.03, filterType: 'bandpass', freqStart: 820, freqEnd: 2600, q: 2.4, wet: 0.5 });
      for (const [dt, f] of [[0, 440], [0.04, 659.25], [0.08, 880]] as const) {
        toneBody(bus, t + dt, 0.34, { type: 'sine', freqStart: f * 0.98, freqEnd: f * 1.01, gain: 0.09 * g, attack: 0.02, wet: 0.55 });
      }
      break;
    }
    case 'device-lance-lock': {
      // 轨道引导锁定：卫星标定三连高能锁频音 + 低频轨道上行载波
      toneBody(bus, t, 0.38, { type: 'triangle', freqStart: 110, freqEnd: 165, gain: 0.13 * g, attack: 0.03, lowpass: 420, wet: 0.45 });
      for (const [dt, f] of [[0, 1046.5], [0.09, 1318.5], [0.18, 1568]] as const) {
        toneBody(bus, t + dt, 0.11, { type: 'sine', freqStart: f, freqEnd: f, gain: 0.095 * g, attack: 0.004, wet: 0.45 });
      }
      break;
    }
    case 'device-lance-strike': {
      // 天基聚变轨道光矛落地轰击：裂空降频啸叫 + 巨型聚变地震爆鸣！
      toneBody(bus, t, 0.26, { type: 'sawtooth', freqStart: 1680, freqEnd: 92, gain: 0.18 * g, attack: 0.008, lowpass: 2800, wet: 0.55 });
      toneBody(bus, t + 0.07, 0.56, { type: 'sine', freqStart: 122, freqEnd: 26, gain: 0.48 * g, attack: 0.005, wet: 0.65 });
      noiseBurst(bus, t + 0.06, 0.52, { pink: true, gain: 0.42 * g, attack: 0.008, filterType: 'lowpass', freqStart: 2200, freqEnd: 140, wet: 0.65 });
      noiseBurst(bus, t + 0.06, 0.14, { pink: false, gain: 0.28 * g, attack: 0.002, filterType: 'bandpass', freqStart: 2800, freqEnd: 900, q: 1.2, wet: 0.45 });
      break;
    }
  }
}

/** 播放行军/移动音效，按机动类型与地形微调。 */
export function playMoveSfx(
  unitType: string,
  def?: Partial<UnitTypeDef> | null,
  steps = 1,
  terrain?: Terrain,
  airborne?: boolean,
): void {
  if (!allowCue('sfx:move', 75)) return;
  const bus = ensureAudio();
  if (!bus) return;
  const family = classifyMoveSfx(unitType, def, airborne);
  const t0 = bus.ctx.currentTime + 0.005;

  if (family === 'hover') {
    // 聚变反重力/飞翼悬浮：顺滑高能离子涡轮嗡鸣 + 柔和气垫滑流（0 旋翼拍打）
    toneBody(bus, t0, 0.28, { type: 'sine', freqStart: jitter(118, 0.05), freqEnd: jitter(156, 0.05), gain: 0.12, attack: 0.045, wet: 0.35 });
    toneBody(bus, t0, 0.26, { type: 'triangle', freqStart: jitter(236, 0.05), freqEnd: jitter(312, 0.05), gain: 0.06, attack: 0.04, lowpass: 720, wet: 0.35 });
    noiseBurst(bus, t0, 0.27, {
      pink: true,
      gain: 0.12,
      attack: 0.055,
      filterType: 'bandpass',
      freqStart: jitter(380, 0.08),
      freqEnd: jitter(1180, 0.08),
      q: 1.5,
      wet: 0.35,
    });
    return;
  }

  if (family === 'walker') {
    // 装甲双足步行机甲：厚重液压伺服推杆 + 两步错拍沉稳金属足踏（拉开 182ms，绝无直升机感）
    const count = steps >= 3 ? 3 : 2;
    for (let i = 0; i < count; i += 1) {
      const dt = i * 0.182;
      const accent = i === 0 ? 1 : 0.88;
      // 迈步液压气动短嘶
      noiseBurst(bus, t0 + dt, 0.055, {
        pink: true,
        gain: 0.075 * accent,
        attack: 0.008,
        filterType: 'bandpass',
        freqStart: jitter(1350, 0.08),
        freqEnd: 620,
        q: 1.8,
      });
      // 落足重金属沉闷震踏
      toneBody(bus, t0 + dt + 0.032, 0.095, {
        type: 'sine',
        freqStart: jitter(112, 0.06),
        freqEnd: 42,
        gain: 0.22 * accent,
        attack: 0.003,
        wet: 0.25,
      });
      metalPartials(bus, t0 + dt + 0.034, jitter(880, 0.06), 0.05, 0.038 * accent, [1, 1.52], 0.18);
    }
    return;
  }

  if (family === 'water') {
    noiseBurst(bus, t0, 0.26, {
      pink: true,
      gain: 0.16,
      attack: 0.04,
      filterType: 'bandpass',
      freqStart: jitter(360, 0.08),
      freqEnd: jitter(820, 0.08),
      q: 1.1,
      wet: 0.35,
    });
    return;
  }

  if (family === 'air') {
    const { has } = tokenizeUnitKey(unitType, def);
    if (has('heli', 'helicopter', 'chopper', 'gunship')) {
      // 仅真正的武装直升机保留轻柔旋翼气动声
      for (let i = 0; i < 3; i += 1) {
        const dt = i * 0.088;
        noiseBurst(bus, t0 + dt, 0.055, {
          pink: true,
          gain: 0.11,
          attack: 0.012,
          filterType: 'bandpass',
          freqStart: jitter(480, 0.06),
          freqEnd: 290,
          q: 1.5,
          wet: 0.25,
        });
      }
      toneBody(bus, t0, 0.26, { type: 'triangle', freqStart: 92, freqEnd: 78, gain: 0.07, attack: 0.025, lowpass: 220, wet: 0.2 });
      return;
    }
    // 其余飞行单位（战机 / 飞龙 / 天使 / 无人机）：平滑气流掠风，绝无旋翼拍打
    noiseBurst(bus, t0, 0.28, {
      pink: true,
      gain: 0.14,
      attack: 0.065,
      filterType: 'bandpass',
      freqStart: jitter(360, 0.08),
      freqEnd: jitter(1280, 0.08),
      q: 1.35,
      wet: 0.35,
    });
    return;
  }

  if (family === 'qi') {
    noiseBurst(bus, t0, 0.22, {
      pink: true,
      gain: 0.12,
      attack: 0.025,
      filterType: 'bandpass',
      freqStart: 1200,
      freqEnd: 2800,
      q: 2.8,
      wet: 0.45,
    });
    toneBody(bus, t0, 0.19, { type: 'sine', freqStart: jitter(880, 0.05), freqEnd: jitter(1320, 0.05), gain: 0.055, attack: 0.02, wet: 0.45 });
    return;
  }

  if (family === 'mech') {
    // 厚重履带滚碾 + 两声错拍金属链节，不用 75ms 等距切片，彻底杜绝直升机听感
    toneBody(bus, t0, 0.28, { type: 'triangle', freqStart: jitter(56, 0.05), freqEnd: jitter(64, 0.05), gain: 0.13, attack: 0.035, lowpass: 170, wet: 0.15 });
    noiseBurst(bus, t0, 0.26, {
      pink: true,
      gain: 0.1,
      attack: 0.035,
      filterType: 'bandpass',
      freqStart: jitter(280, 0.08),
      freqEnd: jitter(420, 0.08),
      q: 0.9,
      wet: 0.18,
    });
    for (const dt of [0.045, 0.195]) {
      metalPartials(bus, t0 + dt, jitter(1120, 0.07), 0.038, 0.036, [1, 1.47], 0.15);
    }
    return;
  }

  if (family === 'hoof') {
    // 真实马蹄「哒-哒，哒-哒」成对错拍节奏（不再 72ms 机械连发）
    const pattern = steps >= 3 ? [0, 0.095, 0.245, 0.335] : [0, 0.098, 0.24];
    for (let i = 0; i < pattern.length; i += 1) {
      const dt = pattern[i]!;
      const accent = i % 2 === 0 ? 1 : 0.78;
      toneBody(bus, t0 + dt, 0.024, { type: 'triangle', freqStart: jitter(520, 0.08), freqEnd: 210, gain: 0.11 * accent, attack: 0.002 });
      noiseBurst(bus, t0 + dt, 0.02, { pink: true, gain: 0.09 * accent, attack: 0.002, filterType: 'bandpass', freqStart: jitter(1650, 0.1), q: 2.1 });
    }
    return;
  }

  // 步兵/常规脚步：拉开至自然快步行军节奏（148ms 步距 + 左右脚微差），以干脆砂土/木板/草叶瞬态为主
  const stepCount = Math.max(2, Math.min(3, steps >= 2 ? 3 : 2));
  const freq =
    terrain === 'shallow' ? 1250 :
    terrain === 'bridge' ? 760 :
    terrain === 'forest' ? 2150 : 1550;
  for (let i = 0; i < stepCount; i += 1) {
    const dt = i * 0.148 + (i % 2 === 1 ? 0.012 : 0);
    const accent = i === 0 ? 1 : 0.85;
    noiseBurst(bus, t0 + dt, terrain === 'shallow' ? 0.036 : 0.024, {
      pink: true,
      gain: (terrain === 'shallow' ? 0.11 : 0.085) * accent,
      attack: 0.002,
      filterType: 'bandpass',
      freqStart: jitter(freq, 0.1),
      freqEnd: freq * 0.72,
      q: terrain === 'bridge' ? 2.6 : 1.5,
    });
    toneBody(bus, t0 + dt, 0.02, {
      type: 'triangle',
      freqStart: jitter(terrain === 'bridge' ? 240 : 190, 0.08),
      freqEnd: 92,
      gain: 0.048 * accent,
      attack: 0.002,
    });
  }
}

/** 播放完整战斗起手 + 命中材质 + 击杀 + 反击音效，与动画 `impactMs` 精确对齐。 */
export function playCombatSfx(opts: {
  attackerType: string;
  attackerDef?: Partial<UnitTypeDef> | null;
  targetDef?: Partial<UnitTypeDef> | null;
  motionKind?: number;
  weaponId?: string;
  surface?: CombatMotion['surface'];
  impactMs?: number;
  fatal?: boolean;
  counterMs?: number;
  counterFatal?: boolean;
  reply?: CombatMotion['reply'];
  startMs?: number;
  aiFast?: boolean;
}): void {
  const family = classifyWeaponSfx(opts.attackerType, opts.attackerDef, opts.motionKind, opts.weaponId);
  if (!allowCue(`combat:${family}`, opts.aiFast ? 85 : 45)) return;
  const bus = ensureAudio();
  if (!bus) return;

  const t0 = bus.ctx.currentTime + 0.006 + (opts.startMs ?? 0) / 1000;
  const g = opts.aiFast ? 0.72 : 1;
  const impactSec = Math.max(0.03, Math.min(0.95, (opts.impactMs ?? defaultImpactMs(family)) / 1000));
  const tHit = t0 + impactSec;

  // 1. 起手/发射音效
  synthWeaponLaunch(bus, t0, family, g);

  // 2. 命中武器材质 + 目标材质
  const impactSurface = classifyImpactSurface(opts.targetDef, opts.surface);
  synthWeaponImpact(bus, tHit, family, impactSurface, g);

  // 3. 击杀收尾音
  if (opts.fatal) {
    synthDefeatDrop(bus, tHit + 0.055, g);
  }

  // 还击跟随防守方自己的武器与命中帧。单纯反伤只响受击音。
  if (opts.reply) {
    const { motion, startMs } = opts.reply;
    const tLaunch = t0 + startMs / 1000;
    const tCounter = tLaunch + motion.impactMs / 1000;
    const reply = classifyWeaponSfx(motion.attacker.type, opts.targetDef, motion.kind, motion.weapon);
    synthWeaponLaunch(bus, tLaunch, reply, g * 0.75);
    synthWeaponImpact(bus, tCounter, reply, classifyImpactSurface(opts.attackerDef), g * 0.8);
    if (opts.counterFatal) synthDefeatDrop(bus, tCounter + 0.05, 0.8 * g);
  } else if (opts.counterMs && opts.counterMs > 0) {
    const tCounter = t0 + Math.min(1.5, opts.counterMs / 1000);
    synthSurfaceHit(bus, tCounter, 'armor', 0.68 * g);
    if (opts.counterFatal) synthDefeatDrop(bus, tCounter + 0.05, 0.8 * g);
  }
}

function defaultImpactMs(family: WeaponSfxFamily): number {
  switch (family) {
    case 'blade': return 120;
    case 'blunt': return 145;
    case 'bow': return 190;
    case 'gun': return 75;
    case 'burst': return 110;
    case 'cannon': return 220;
    case 'beam': return 110;
    case 'magic': return 170;
    case 'qi': return 150;
    case 'railgun': return 130;
    case 'plasma': return 190;
    case 'laser': return 95;
    case 'emp': return 175;
    case 'flamer': return 165;
    case 'chainsaw': return 125;
    case 'missile': return 245;
    case 'gravity': return 180;
  }
}

function synthWeaponLaunch(bus: Bus, t0: number, family: WeaponSfxFamily, g: number): void {
  switch (family) {
    case 'blade': {
      // 利刃破风挥砍
      noiseBurst(bus, t0, 0.12, {
        pink: true,
        gain: 0.18 * g,
        attack: 0.015,
        filterType: 'bandpass',
        freqStart: jitter(780, 0.08),
        freqEnd: jitter(2600, 0.08),
        q: 1.9,
        wet: 0.25,
      });
      break;
    }
    case 'blunt': {
      // 重物呼啸下砸
      noiseBurst(bus, t0, 0.16, {
        pink: true,
        gain: 0.22 * g,
        attack: 0.025,
        filterType: 'lowpass',
        freqStart: jitter(580, 0.08),
        freqEnd: 180,
        wet: 0.2,
      });
      break;
    }
    case 'bow': {
      // 弓弦回弹 + 箭矢掠空
      toneBody(bus, t0, 0.095, {
        type: 'triangle',
        freqStart: jitter(250, 0.06),
        freqEnd: jitter(135, 0.06),
        gain: 0.2 * g,
        attack: 0.002,
      });
      noiseBurst(bus, t0 + 0.015, 0.14, {
        pink: false,
        gain: 0.11 * g,
        attack: 0.01,
        filterType: 'bandpass',
        freqStart: jitter(2600, 0.08),
        freqEnd: jitter(1500, 0.08),
        q: 3.2,
        wet: 0.2,
      });
      break;
    }
    case 'gun': {
      // 干脆火枪/步枪爆裂瞬态
      noiseBurst(bus, t0, 0.14, {
        pink: false,
        gain: 0.34 * g,
        attack: 0.002,
        filterType: 'bandpass',
        freqStart: jitter(2100, 0.08),
        freqEnd: 460,
        q: 0.9,
        wet: 0.45,
      });
      toneBody(bus, t0, 0.085, { type: 'sine', freqStart: jitter(210, 0.06), freqEnd: 56, gain: 0.32 * g, attack: 0.001, wet: 0.3 });
      break;
    }
    case 'burst': {
      // 三连发短点射
      for (let i = 0; i < 3; i += 1) {
        const dt = i * 0.062;
        noiseBurst(bus, t0 + dt, 0.085, {
          pink: false,
          gain: 0.26 * g,
          attack: 0.001,
          filterType: 'bandpass',
          freqStart: jitter(2350, 0.09),
          freqEnd: 540,
          q: 1.0,
          wet: 0.35,
        });
        toneBody(bus, t0 + dt, 0.055, { type: 'sine', freqStart: jitter(230, 0.07), freqEnd: 68, gain: 0.24 * g, attack: 0.001 });
      }
      break;
    }
    case 'cannon': {
      // 厚重火炮开膛轰鸣（低频下潜 + 宽带火药震爆）
      toneBody(bus, t0, 0.34, { type: 'sine', freqStart: jitter(125, 0.06), freqEnd: 32, gain: 0.46 * g, attack: 0.003, wet: 0.5 });
      noiseBurst(bus, t0, 0.32, {
        pink: true,
        gain: 0.38 * g,
        attack: 0.004,
        filterType: 'lowpass',
        freqStart: jitter(1450, 0.08),
        freqEnd: 160,
        wet: 0.55,
      });
      noiseBurst(bus, t0, 0.07, {
        pink: false,
        gain: 0.24 * g,
        attack: 0.001,
        filterType: 'highpass',
        freqStart: 1200,
      });
      break;
    }
    case 'beam': {
      // 现代/科幻高能射线（克制不浮夸的能量扫频 + 瞬态电弧）
      toneBody(bus, t0, 0.16, { type: 'sawtooth', freqStart: jitter(1120, 0.06), freqEnd: jitter(290, 0.06), gain: 0.15 * g, attack: 0.004, lowpass: 2400, wet: 0.4 });
      toneBody(bus, t0, 0.12, { type: 'sine', freqStart: jitter(1680, 0.05), freqEnd: 520, gain: 0.11 * g, attack: 0.003, wet: 0.45 });
      noiseBurst(bus, t0, 0.11, { pink: false, gain: 0.14 * g, filterType: 'bandpass', freqStart: 3200, freqEnd: 900, q: 2.2, wet: 0.35 });
      break;
    }
    case 'magic': {
      // 奇幻奥术/元素施法：谐波微升 + 气流聚集
      noiseBurst(bus, t0, 0.2, { pink: true, gain: 0.15 * g, attack: 0.03, filterType: 'bandpass', freqStart: 620, freqEnd: 2200, q: 2.0, wet: 0.5 });
      toneBody(bus, t0, 0.18, { type: 'triangle', freqStart: jitter(392, 0.04), freqEnd: jitter(659.25, 0.04), gain: 0.1 * g, attack: 0.025, wet: 0.55 });
      break;
    }
    case 'qi': {
      // 修真剑吟/灵气斩：清越玉磬泛音 + 锐利剑风
      metalPartials(bus, t0, jitter(1180, 0.04), 0.26, 0.11 * g, [1, 1.5, 2.25], 0.55);
      noiseBurst(bus, t0 + 0.015, 0.15, {
        pink: false,
        gain: 0.14 * g,
        attack: 0.01,
        filterType: 'bandpass',
        freqStart: 1800,
        freqEnd: 4200,
        q: 2.6,
        wet: 0.45,
      });
      break;
    }
    case 'railgun': {
      // 电磁轨道炮：极短电容蓄能啸叫 + 超音速音爆鞭响 + 深潜磁暴轰鸣
      toneBody(bus, t0, 0.06, { type: 'sawtooth', freqStart: 420, freqEnd: 1920, gain: 0.12 * g, attack: 0.005, lowpass: 2600, wet: 0.35 });
      noiseBurst(bus, t0 + 0.045, 0.14, { pink: false, gain: 0.36 * g, attack: 0.001, filterType: 'highpass', freqStart: 1650, wet: 0.45 });
      toneBody(bus, t0 + 0.045, 0.32, { type: 'sine', freqStart: jitter(135, 0.05), freqEnd: 28, gain: 0.45 * g, attack: 0.002, wet: 0.55 });
      break;
    }
    case 'plasma': {
      // 等离子加农/等离子刃：炙热磁约束嘶鸣 + 宽频高能热浪释放
      toneBody(bus, t0, 0.2, { type: 'sawtooth', freqStart: jitter(680, 0.06), freqEnd: jitter(185, 0.06), gain: 0.16 * g, attack: 0.006, lowpass: 1950, wet: 0.45 });
      toneBody(bus, t0, 0.16, { type: 'sine', freqStart: jitter(1280, 0.05), freqEnd: 360, gain: 0.11 * g, attack: 0.004, wet: 0.45 });
      noiseBurst(bus, t0, 0.18, { pink: true, gain: 0.22 * g, attack: 0.008, filterType: 'bandpass', freqStart: 1600, freqEnd: 420, q: 1.2, wet: 0.45 });
      break;
    }
    case 'laser': {
      // 聚变激光阵列/近防激光：双脉高能聚焦激光速射
      for (const dt of [0, 0.07]) {
        toneBody(bus, t0 + dt, 0.11, { type: 'triangle', freqStart: jitter(2240, 0.05), freqEnd: jitter(620, 0.05), gain: 0.14 * g, attack: 0.002, wet: 0.4 });
        toneBody(bus, t0 + dt, 0.09, { type: 'sine', freqStart: jitter(3120, 0.05), freqEnd: 980, gain: 0.08 * g, attack: 0.002, wet: 0.4 });
      }
      break;
    }
    case 'emp': {
      // 电磁脉冲炮：下行高频电弧震颤 + 静电噼啪干扰
      toneBody(bus, t0, 0.22, { type: 'sawtooth', freqStart: jitter(1580, 0.06), freqEnd: jitter(210, 0.06), gain: 0.14 * g, attack: 0.004, lowpass: 2400, wet: 0.5 });
      noiseBurst(bus, t0, 0.19, { pink: false, gain: 0.18 * g, attack: 0.004, filterType: 'bandpass', freqStart: 3600, freqEnd: 980, q: 2.8, wet: 0.45 });
      break;
    }
    case 'flamer': {
      // 火焰喷射器：点火器短嘶 + 熊熊持续喷射烈焰涛声
      noiseBurst(bus, t0, 0.04, { pink: false, gain: 0.18 * g, attack: 0.002, filterType: 'highpass', freqStart: 2200 });
      noiseBurst(bus, t0 + 0.015, 0.34, { pink: true, gain: 0.32 * g, attack: 0.035, filterType: 'bandpass', freqStart: jitter(420, 0.08), freqEnd: jitter(1120, 0.08), q: 0.9, wet: 0.45 });
      toneBody(bus, t0 + 0.02, 0.28, { type: 'triangle', freqStart: 135, freqEnd: 82, gain: 0.12 * g, attack: 0.03, lowpass: 340 });
      break;
    }
    case 'chainsaw': {
      // 链锯臂：高速锯齿电锯拉转轰鸣
      toneBody(bus, t0, 0.22, { type: 'sawtooth', freqStart: jitter(175, 0.05), freqEnd: jitter(295, 0.05), gain: 0.17 * g, attack: 0.015, lowpass: 1400, wet: 0.25 });
      noiseBurst(bus, t0 + 0.015, 0.2, { pink: false, gain: 0.18 * g, attack: 0.015, filterType: 'bandpass', freqStart: 1900, freqEnd: 3100, q: 1.8, wet: 0.25 });
      break;
    }
    case 'missile': {
      // 微导弹巢 / 缓速弹：三连发错峰气动发射噗响 + 尖锐火箭尾流呼啸
      for (let i = 0; i < 3; i += 1) {
        const dt = i * 0.072;
        toneBody(bus, t0 + dt, 0.06, { type: 'sine', freqStart: jitter(190, 0.07), freqEnd: 68, gain: 0.2 * g, attack: 0.002 });
        noiseBurst(bus, t0 + dt + 0.01, 0.15, { pink: true, gain: 0.18 * g, attack: 0.01, filterType: 'bandpass', freqStart: jitter(1150, 0.09), freqEnd: jitter(2600, 0.08), q: 1.7, wet: 0.4 });
      }
      break;
    }
    case 'gravity': {
      // 重力锤：深沉重力场抽吸蓄势嗡鸣
      toneBody(bus, t0, 0.2, { type: 'sine', freqStart: 175, freqEnd: 46, gain: 0.34 * g, attack: 0.02, wet: 0.5 });
      noiseBurst(bus, t0, 0.16, { pink: true, gain: 0.16 * g, attack: 0.03, filterType: 'lowpass', freqStart: 920, freqEnd: 220, wet: 0.45 });
      break;
    }
  }
}

function synthWeaponImpact(
  bus: Bus,
  tHit: number,
  family: WeaponSfxFamily,
  surface: ImpactSurface,
  g: number,
): void {
  // 武器特有命中色
  if (family === 'blade') {
    metalPartials(bus, tHit, jitter(1650, 0.08), 0.14, 0.12 * g, [1, 1.58, 2.42], 0.35);
  } else if (family === 'cannon') {
    // 弹着爆炸
    toneBody(bus, tHit, 0.36, { type: 'sine', freqStart: jitter(96, 0.06), freqEnd: 28, gain: 0.42 * g, attack: 0.004, wet: 0.55 });
    noiseBurst(bus, tHit, 0.34, { pink: true, gain: 0.36 * g, attack: 0.005, filterType: 'lowpass', freqStart: 1100, freqEnd: 140, wet: 0.55 });
    return;
  } else if (family === 'railgun') {
    // 轨道炮穿甲磁暴激波爆裂
    toneBody(bus, tHit, 0.38, { type: 'sine', freqStart: jitter(115, 0.05), freqEnd: 26, gain: 0.46 * g, attack: 0.002, wet: 0.6 });
    metalPartials(bus, tHit, jitter(1920, 0.06), 0.2, 0.15 * g, [1, 1.62, 2.48], 0.45);
    noiseBurst(bus, tHit, 0.26, { pink: false, gain: 0.28 * g, attack: 0.002, filterType: 'bandpass', freqStart: 2800, freqEnd: 520, q: 1.1, wet: 0.5 });
    return;
  } else if (family === 'plasma') {
    // 等离子高温灼爆
    toneBody(bus, tHit, 0.28, { type: 'sine', freqStart: jitter(145, 0.06), freqEnd: 38, gain: 0.36 * g, attack: 0.004, wet: 0.55 });
    noiseBurst(bus, tHit, 0.28, { pink: true, gain: 0.3 * g, attack: 0.006, filterType: 'bandpass', freqStart: 1850, freqEnd: 280, q: 1.0, wet: 0.55 });
    return;
  } else if (family === 'laser') {
    // 激光烧蚀装甲脆响
    noiseBurst(bus, tHit, 0.14, { pink: false, gain: 0.2 * g, attack: 0.002, filterType: 'bandpass', freqStart: 3200, freqEnd: 1100, q: 1.8, wet: 0.35 });
    metalPartials(bus, tHit, jitter(1520, 0.07), 0.11, 0.09 * g, [1, 1.5], 0.3);
    return;
  } else if (family === 'emp') {
    // EMP 电磁脉冲震荡爆裂 + 持续干扰嗡鸣
    toneBody(bus, tHit, 0.3, { type: 'sawtooth', freqStart: 420, freqEnd: 78, gain: 0.16 * g, attack: 0.004, lowpass: 1350, wet: 0.55 });
    noiseBurst(bus, tHit, 0.26, { pink: false, gain: 0.22 * g, attack: 0.004, filterType: 'bandpass', freqStart: 3400, freqEnd: 720, q: 2.4, wet: 0.5 });
    return;
  } else if (family === 'flamer') {
    // 烈焰覆盖燃烧涛声
    noiseBurst(bus, tHit, 0.26, { pink: true, gain: 0.26 * g, attack: 0.012, filterType: 'lowpass', freqStart: 1350, freqEnd: 240, wet: 0.45 });
    return;
  } else if (family === 'chainsaw') {
    // 链锯切开装甲金属撕裂火花声
    metalPartials(bus, tHit, jitter(1840, 0.08), 0.18, 0.15 * g, [1, 1.44, 2.36], 0.35);
    toneBody(bus, tHit, 0.16, { type: 'sawtooth', freqStart: 260, freqEnd: 135, gain: 0.14 * g, attack: 0.004, lowpass: 1200 });
    return;
  } else if (family === 'missile') {
    // 微导弹多发错峰连环引爆
    for (const dt of [0, 0.075, 0.15]) {
      toneBody(bus, tHit + dt, 0.2, { type: 'sine', freqStart: jitter(112, 0.08), freqEnd: 34, gain: 0.28 * g, attack: 0.003, wet: 0.48 });
      noiseBurst(bus, tHit + dt, 0.2, { pink: true, gain: 0.24 * g, attack: 0.004, filterType: 'lowpass', freqStart: 1250, freqEnd: 180, wet: 0.48 });
    }
    return;
  } else if (family === 'gravity') {
    // 重力锤塌缩碾压震荡
    toneBody(bus, tHit, 0.42, { type: 'sine', freqStart: 92, freqEnd: 24, gain: 0.48 * g, attack: 0.004, wet: 0.62 });
    metalPartials(bus, tHit, jitter(520, 0.05), 0.26, 0.14 * g, [1, 1.38, 2.04], 0.55);
    noiseBurst(bus, tHit, 0.28, { pink: true, gain: 0.28 * g, attack: 0.006, filterType: 'lowpass', freqStart: 880, freqEnd: 130, wet: 0.55 });
    return;
  } else if (family === 'magic') {
    noiseBurst(bus, tHit, 0.22, { pink: true, gain: 0.24 * g, attack: 0.008, filterType: 'bandpass', freqStart: 1400, freqEnd: 320, q: 1.1, wet: 0.55 });
    toneBody(bus, tHit, 0.24, { type: 'sine', freqStart: 320, freqEnd: 88, gain: 0.2 * g, attack: 0.005, wet: 0.5 });
    return;
  } else if (family === 'qi') {
    metalPartials(bus, tHit, jitter(1760, 0.05), 0.2, 0.12 * g, [1, 1.49, 2.01], 0.5);
    toneBody(bus, tHit, 0.14, { type: 'sine', freqStart: 220, freqEnd: 68, gain: 0.22 * g, attack: 0.003, wet: 0.35 });
    return;
  } else if (family === 'beam') {
    noiseBurst(bus, tHit, 0.15, { pink: false, gain: 0.22 * g, attack: 0.003, filterType: 'bandpass', freqStart: 2400, freqEnd: 600, q: 1.4, wet: 0.4 });
    toneBody(bus, tHit, 0.14, { type: 'triangle', freqStart: 260, freqEnd: 64, gain: 0.22 * g, attack: 0.003, wet: 0.35 });
    return;
  }

  // 常规冷兵器 / 弓箭 / 枪械叠加目标材质受击音
  synthSurfaceHit(bus, tHit, surface, family === 'blunt' ? 1.15 * g : g);
}

function synthSurfaceHit(bus: Bus, tHit: number, surface: ImpactSurface, g: number): void {
  switch (surface) {
    case 'water': {
      noiseBurst(bus, tHit, 0.24, { pink: true, gain: 0.28 * g, attack: 0.008, filterType: 'bandpass', freqStart: 780, freqEnd: 320, q: 1.0, wet: 0.45 });
      toneBody(bus, tHit, 0.14, { type: 'sine', freqStart: 165, freqEnd: 60, gain: 0.18 * g, attack: 0.004 });
      break;
    }
    case 'timber': {
      toneBody(bus, tHit, 0.09, { type: 'triangle', freqStart: jitter(310, 0.08), freqEnd: 95, gain: 0.26 * g, attack: 0.002, wet: 0.3 });
      noiseBurst(bus, tHit, 0.12, { pink: false, gain: 0.22 * g, attack: 0.002, filterType: 'bandpass', freqStart: 1450, freqEnd: 460, q: 1.5, wet: 0.3 });
      break;
    }
    case 'earth': {
      toneBody(bus, tHit, 0.18, { type: 'sine', freqStart: jitter(130, 0.07), freqEnd: 42, gain: 0.32 * g, attack: 0.003, wet: 0.4 });
      noiseBurst(bus, tHit, 0.2, { pink: true, gain: 0.26 * g, attack: 0.004, filterType: 'lowpass', freqStart: 920, freqEnd: 190, wet: 0.4 });
      break;
    }
    case 'armor': {
      metalPartials(bus, tHit, jitter(1280, 0.08), 0.15, 0.14 * g, [1, 1.67, 2.53], 0.38);
      toneBody(bus, tHit, 0.1, { type: 'sine', freqStart: jitter(175, 0.06), freqEnd: 62, gain: 0.26 * g, attack: 0.002, wet: 0.25 });
      break;
    }
    case 'flesh': {
      toneBody(bus, tHit, 0.095, { type: 'sine', freqStart: jitter(165, 0.07), freqEnd: 52, gain: 0.28 * g, attack: 0.002, wet: 0.2 });
      noiseBurst(bus, tHit, 0.065, { pink: true, gain: 0.2 * g, attack: 0.002, filterType: 'lowpass', freqStart: 1150, freqEnd: 260 });
      break;
    }
  }
}

function synthDefeatDrop(bus: Bus, t0: number, g: number): void {
  toneBody(bus, t0, 0.24, { type: 'sine', freqStart: 112, freqEnd: 38, gain: 0.3 * g, attack: 0.004, wet: 0.4 });
  noiseBurst(bus, t0 + 0.02, 0.14, { pink: true, gain: 0.14 * g, attack: 0.01, filterType: 'bandpass', freqStart: 980, freqEnd: 380, q: 1.5, wet: 0.3 });
}

/* ── 统一对局动作音效分发（接在 recordActionOutcome 一处即覆盖全模式） ── */

export function playActionSfx(
  before: GameState,
  after: GameState,
  action: Action,
  opts?: {
    motion?: CombatMotion;
    volley?: VolleyMotion;
    defeats?: CombatDefeats;
    aiDelay?: number;
    moveSteps?: number;
  },
): void {
  if (sfxVolume <= 0.001) return;
  const aiFast = opts?.aiDelay !== undefined && opts.aiDelay < 150;

  // 齐射只取一条可见火线，避免大地图几十座塔同时叠音。
  const shot = opts?.volley?.shots[0];
  if (shot) {
    const { motion, startMs } = shot;
    playCombatSfx({
      attackerType: motion.attacker.type,
      attackerDef: before.unitTypes[motion.attacker.type],
      targetDef: motion.target ? before.unitTypes[motion.target.type] : undefined,
      motionKind: motion.kind,
      startMs, impactMs: motion.impactMs, aiFast,
      fatal: motion.target && opts?.volley?.victims.get(motion.target.id)?.injury.fatal,
    });
  }

  // 1. 破城/占城检测（优先级高，与战斗叠加营造厚重感）
  const capturedCity = after.cities.some((c) => {
    const prev = before.cities.find((p) => p.id === c.id);
    return prev && (prev.owner !== c.owner || (!prev.ruined && c.ruined));
  });
  if (capturedCity) {
    playSfx('city-capture', aiFast ? 0.85 : 1);
  }

  // 1b. 时代 8 轨道引导落地轰击检测（回合切换导致 armor-lance 留痕引爆消失）
  const prevLances = (before.marks ?? []).filter((m) => m.kind === LANCE_KIND);
  if (prevLances.length > 0) {
    const nextLanceKeys = new Set(
      (after.marks ?? []).filter((m) => m.kind === LANCE_KIND).map((m) => `${m.owner}:${m.x},${m.y}`),
    );
    if (prevLances.some((m) => !nextLanceKeys.has(`${m.owner}:${m.x},${m.y}`))) {
      playSfx('device-lance-strike', aiFast ? 0.85 : 1.05);
    }
  }

  // 2. 城市时代升级 / 无双进化
  if (action.type === 'EVOLVE' || action.type === 'UPGRADE') {
    playSfx('era-up', aiFast ? 0.75 : 1);
    return;
  }

  // 3. 战斗类动作（野战 ATTACK / 攻城 SIEGE）
  if (action.type === 'ATTACK' || action.type === 'SIEGE') {
    const motion = opts?.motion;
    const attacker: Unit | undefined =
      motion?.attacker ?? before.units.find((u) => u.id === action.unitId);
    const attackerType = attacker?.type ?? 'militia';
    const attackerDef = attacker ? before.unitTypes[attacker.type] : undefined;
    let weaponId = motion?.weapon ?? action.weapon;
    if (!weaponId && attacker && attackerDef?.armorFrame) {
      const pick = resolveArmorWeapon(before, attacker, action.weapon, before.turn);
      if (pick.kind === 'weapon') weaponId = pick.moduleId;
      else if (pick.kind === 'ram') weaponId = 'ram';
    }
    const targetDef = motion?.target
      ? before.unitTypes[motion.target.type]
      : action.type === 'ATTACK'
        ? before.unitTypes[before.units.find((u) => u.id === action.targetId)?.type ?? '']
        : undefined;
    const surface: CombatMotion['surface'] =
      motion?.surface ?? (action.type === 'SIEGE' ? 'earth' : undefined);
    const fatal = Boolean(opts?.defeats?.target || motion?.wound?.fatal);
    playCombatSfx({
      attackerType,
      attackerDef,
      targetDef,
      motionKind: motion?.kind,
      weaponId,
      surface,
      impactMs: motion?.impactMs,
      fatal,
      reply: motion?.reply,
      counterMs: motion?.counter?.start,
      counterFatal: Boolean(opts?.defeats?.attacker || motion?.counter?.fatal),
      aiFast,
    });
    return;
  }

  // 4. 移动 / 登船 / 舰载起降
  if (action.type === 'MOVE' || action.type === 'LAUNCH' || action.type === 'RECOVER' || action.type === 'UNLOAD') {
    const unitId = action.type === 'UNLOAD' ? action.cargoId : action.unitId;
    const u = before.units.find((v) => v.id === unitId);
    if (!u) return;
    const afterUnit = after.units.find((v) => v.id === unitId);
    const tx = afterUnit?.x ?? ('x' in action ? action.x : u.x);
    const ty = afterUnit?.y ?? ('y' in action ? action.y : u.y);
    const tile = after.tiles[ty * after.w + tx];
    const airborne = hasHoverModule(before, u);
    playMoveSfx(u.type, before.unitTypes[u.type], opts?.moveSteps ?? 1, tile?.terrain, airborne);
    return;
  }

  // 5. 产兵 / 建造 / 装甲装配 / 设备 / 技能 / 整备 / 结束回合
  switch (action.type) {
    case 'RECRUIT':
      playSfx('ui-recruit', aiFast ? 0.65 : 1);
      if (!aiFast) playSfx('ui-gold', 0.65);
      break;
    case 'BUILD':
    case 'REBUILD':
      playSfx('ui-build', aiFast ? 0.65 : 1);
      break;
    case 'MOUNT':
      playSfx('armor-mount', aiFast ? 0.7 : 1);
      break;
    case 'UNMOUNT':
      playSfx('armor-unmount', aiFast ? 0.7 : 1);
      break;
    case 'DISBAND':
      playSfx('ui-gold', aiFast ? 0.6 : 0.9);
      break;
    case 'RECHARGE':
      playSfx('armor-recharge', aiFast ? 0.7 : 1);
      break;
    case 'USE_DEVICE': {
      const devKind = MODULES[action.deviceId]?.device;
      const cue: UiSfxKind =
        devKind === 'smoke'
          ? 'device-smoke'
          : devKind === 'repair'
            ? 'device-repair'
            : devKind === 'mine'
              ? 'device-mine'
              : devKind === 'grapnel'
                ? 'device-grapnel'
                : devKind === 'phase'
                  ? 'device-phase'
                  : devKind === 'swarm' || devKind === 'swarm2'
                    ? 'device-swarm'
                    : devKind === 'shield'
                      ? 'device-shield'
                      : devKind === 'lance'
                        ? 'device-lance-lock'
                        : 'ability-cast';
      playSfx(cue, aiFast ? 0.75 : 1);
      break;
    }
    case 'UNIT_ACTION':
      if (action.actionId.startsWith('mount:')) {
        playSfx('armor-mount', aiFast ? 0.7 : 1);
      } else if (action.actionId.startsWith('unmount:')) {
        playSfx('armor-unmount', aiFast ? 0.7 : 1);
      } else {
        playSfx('ability-cast', aiFast ? 0.7 : 1);
      }
      break;
    case 'HERO_SKILL':
    case 'PLACE_EGG':
      playSfx('ability-cast', aiFast ? 0.7 : 1);
      break;
    case 'LOAD':
      playSfx('ui-click', 0.85);
      break;
    case 'END_TURN':
      if (!aiFast) playSfx('ui-turn-end', 0.85);
      break;
    default:
      break;
  }
}

/* ── 全局委托 UI 交互音效（一次挂载覆盖全界面按钮/页签/选项） ── */

let uiClickInstalled = false;

export function installUiClickSfx(doc: Document): void {
  if (uiClickInstalled || typeof window === 'undefined') return;
  uiClickInstalled = true;

  doc.addEventListener(
    'pointerdown',
    () => {
      unlockSfx();
    },
    { capture: true, passive: true },
  );

  doc.addEventListener(
    'click',
    (ev) => {
      const target = ev.target as HTMLElement | null;
      if (!target || typeof target.closest !== 'function') return;
      const el = target.closest<HTMLElement>(
        'button, [role="button"], [role="tab"], [data-act], [data-tab], [data-rogue-tab], [data-title], [data-zone-id], .chip',
      );
      if (!el || (el as HTMLButtonElement).disabled || el.getAttribute('aria-disabled') === 'true') return;
      if (el.dataset.sfx === 'none') return;

      const act = el.dataset.act ?? '';
      // 自带试听/专门对局动作的按钮不重复叠一层普通 click
      if (
        act === 'chime-test' ||
        act === 'sfx-test' ||
        act === 'bgm-range' ||
        act === 'sfx-range' ||
        act === 'chime-range'
      ) {
        return;
      }

      if (el.dataset.sfx) {
        playSfx(el.dataset.sfx as UiSfxKind);
        return;
      }

      if (
        act.includes('close') ||
        act.includes('cancel') ||
        act.includes('back') ||
        el.classList.contains('modal-close') ||
        el.dataset.dismiss !== undefined
      ) {
        playSfx('ui-cancel');
      } else if (
        el.hasAttribute('data-tab') ||
        el.hasAttribute('data-rogue-tab') ||
        el.getAttribute('role') === 'tab' ||
        el.hasAttribute('data-zone-id')
      ) {
        playSfx('ui-panel');
      } else if (
        act === 'zone-start' ||
        act === 'start' ||
        act === 'confirm' ||
        el.classList.contains('btn-primary') ||
        el.dataset.title === 'new' ||
        el.dataset.title === 'continue' ||
        el.dataset.title === 'rogue'
      ) {
        playSfx('ui-confirm');
      } else if (act === 'sell' || act === 'buy' || act === 'heal' || act === 'refresh-contract') {
        playSfx('ui-gold');
      } else if (act === 'recruit' || act === 'unlock') {
        playSfx('ui-recruit');
      } else {
        playSfx('ui-click');
      }
    },
    { capture: true },
  );
}
