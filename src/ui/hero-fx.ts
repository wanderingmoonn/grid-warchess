/**
 * 英雄级高规格技能与形态演出系统（纯渲染层，零规则侵入）。
 *
 * 通过比对前后两帧可见局面（`prevView → nextView`）自动识别 12 位奇想英雄的
 * 招牌技能与形态变化，单人、AI 回合、联机房间与战报回放全部自动生效：
 *   1. 天使「降临」：天降金色圣光柱 + 半径 3 圣环扩散 + 每位回血/净化角色全身圣光沐浴与金羽上升
 *   2. 精灵女王「林海」：翠绿波纹自脚下荡开 + 新生森林按距离一格格弹性拔地而起 + 落叶微尘爆发
 *   3. 至尊法师「转属性」：四系晶球沿 3D 椭圆轨道平滑换位，激活属性旋至正前主位放大辉映 + 四色汇聚环
 *   4. 圣剑勇者「圣剑觉醒」/ 邪龙王「陨卵」/ 神圣骑士长「圣旗」/ 不死鸟「烈焰俯冲」/
 *      兽人酋长「战吼」/ 史莱姆牢大「裂殖·聚合」/ 暗夜死灵法师「招魂」/ 刺客大师「隐匿」/ 矮人王「投斧」
 */

import type { Element, GameState, Unit } from '../core/types.ts';
import type { PlayerView } from '../core/fog.ts';
import { elementOfUnitIn } from '../core/magic-fields.ts';
import {
  chargesLeft,
  extraHpOf,
  LANCE_KIND,
  MINE_KIND,
  modulesOf,
  SMOKE_KIND,
} from '../core/armor.ts';

export type HeroElement = 'fire' | 'water' | 'nature' | 'dark';

export const ARCHMAGE_CYCLE: readonly HeroElement[] = ['fire', 'water', 'nature', 'dark'];

export const ELEMENT_VISUALS: Record<
  HeroElement,
  { core: string; glow: string; rim: string; ring: string }
> = {
  fire: { core: '#ff8a2b', glow: '#ffd26b', rim: '#fff2c2', ring: 'rgba(255, 138, 43, 0.78)' },
  water: { core: '#58d9ff', glow: '#9ef2ff', rim: '#eefcff', ring: 'rgba(88, 217, 255, 0.78)' },
  nature: { core: '#4de88c', glow: '#a8ffbf', rim: '#f0fff4', ring: 'rgba(77, 232, 140, 0.78)' },
  dark: { core: '#b85cff', glow: '#e0a6ff', rim: '#f8ebff', ring: 'rgba(184, 92, 255, 0.8)' },
};

/* =========================================================================
 * 至尊法师四系晶球 3D 轨道平滑换位状态（供 paintArchmage 直接读取）
 * ========================================================================= */
interface ArchmageOrbitTrack {
  fromIndex: number;
  toIndex: number;
  startMs: number;
  durationMs: number;
}

const archmageTracks = new Map<string, ArchmageOrbitTrack>();
const ARCHMAGE_SPIN_MS = 680;

function elementIndex(el: Element | undefined): number {
  const idx = el ? ARCHMAGE_CYCLE.indexOf(el as HeroElement) : -1;
  return idx >= 0 ? idx : 0;
}

/**
 * 读取至尊法师当前的 4 球轨道旋转插值与激活元素：
 * - `orbitIndex` 为连续浮点索引（例如从 0.0 平滑旋转到 1.0），带弹性过冲回弹
 * - `switching` ∈ [0, 1] 表示正在切换瞬间的能量脉冲强度
 */
export function archmageOrbitState(
  unit: Unit | undefined,
  nowMs: number,
): { active: HeroElement; orbitIndex: number; switching: number } {
  const rawEl = unit ? elementOfUnitIn(unit) : undefined;
  const targetIdx = elementIndex(rawEl);
  const active = ARCHMAGE_CYCLE[targetIdx]!;
  if (!unit?.id) return { active, orbitIndex: targetIdx, switching: 0 };

  let track = archmageTracks.get(unit.id);
  if (!track) {
    track = { fromIndex: targetIdx, toIndex: targetIdx, startMs: nowMs - ARCHMAGE_SPIN_MS, durationMs: ARCHMAGE_SPIN_MS };
    archmageTracks.set(unit.id, track);
  } else if (track.toIndex !== targetIdx) {
    const cur = evalOrbitIndex(track, nowMs);
    // 始终沿正循环方向（火→水→自然→暗→火）顺畅旋转四分之一圈
    let nextTarget = targetIdx;
    while (nextTarget < cur - 0.1) nextTarget += 4;
    if (nextTarget - cur > 3.5) nextTarget -= 4;
    track.fromIndex = cur;
    track.toIndex = nextTarget;
    track.startMs = nowMs;
    track.durationMs = ARCHMAGE_SPIN_MS;
  }

  const u = Math.max(0, Math.min(1, (nowMs - track.startMs) / track.durationMs));
  const orbitIndex = evalOrbitIndex(track, nowMs);
  const switching = u < 1 ? Math.sin(u * Math.PI) : 0;
  return { active, orbitIndex, switching };
}

function evalOrbitIndex(t: ArchmageOrbitTrack, nowMs: number): number {
  const u = Math.max(0, Math.min(1, (nowMs - t.startMs) / t.durationMs));
  if (u >= 1) return ((t.toIndex % 4) + 4) % 4;
  // 弹性缓出（easeOutBack）：换位利落且末尾带轻微法力磁吸回弹
  const s = 1.45;
  const inv = u - 1;
  const eased = 1 + (s + 1) * inv * inv * inv + s * inv * inv;
  return t.fromIndex + (t.toIndex - t.fromIndex) * eased;
}

/* =========================================================================
 * 英雄技能棋盘特效模型
 * ========================================================================= */
export interface RisingForestTile {
  x: number;
  y: number;
  startMs: number;
  riseMs: number;
}

interface HolyBeamFx {
  kind: 'holy-beam';
  x: number;
  y: number;
  startMs: number;
  durationMs: number;
  grand: boolean;
  healAmount?: number;
}

interface RingWaveFx {
  kind: 'ring-wave';
  x: number;
  y: number;
  startMs: number;
  durationMs: number;
  maxRadiusTiles: number;
  color: string;
  secondary?: string;
  pillar?: boolean;
}

interface MeteorEggFx {
  kind: 'meteor-egg';
  x: number;
  y: number;
  startMs: number;
  fallMs: number;
  durationMs: number;
}

interface ProjectileArcFx {
  kind: 'projectile-arc';
  fromX: number;
  fromY: number;
  toX: number;
  toY: number;
  startMs: number;
  durationMs: number;
  style: 'axe' | 'soul' | 'slime';
  color: string;
}

interface BurstMotesFx {
  kind: 'burst-motes';
  x: number;
  y: number;
  startMs: number;
  durationMs: number;
  color: string;
  accent: string;
  style: 'smoke' | 'gold' | 'flame' | 'leaf' | 'arcane' | 'dust';
}

interface WarRoarFx {
  kind: 'war-roar';
  x: number;
  y: number;
  startMs: number;
  durationMs: number;
}

interface PhoenixRebirthFx {
  kind: 'phoenix-rebirth';
  x: number;
  y: number;
  startMs: number;
  durationMs: number;
}

interface FlameDiveTrailFx {
  kind: 'flame-dive-trail';
  fromX: number;
  fromY: number;
  toX: number;
  toY: number;
  startMs: number;
  durationMs: number;
}

interface TetherZipFx {
  kind: 'tether-zip';
  fromX: number;
  fromY: number;
  toX: number;
  toY: number;
  startMs: number;
  durationMs: number;
  style: 'grapnel' | 'phase' | 'drone-launch';
  color: string;
  accent: string;
}

interface ShieldDomeFx {
  kind: 'shield-dome';
  x: number;
  y: number;
  startMs: number;
  durationMs: number;
  color: string;
  accent: string;
}

interface OrbitalLanceFx {
  kind: 'orbital-lance';
  x: number;
  y: number;
  startMs: number;
  durationMs: number;
  mode: 'lock' | 'strike';
}

interface AbyssWhisperFx {
  kind: 'abyss-whisper';
  x: number;
  y: number;
  fromX?: number;
  fromY?: number;
  cells: Array<{ x: number; y: number }>;
  afflicted: Array<{ x: number; y: number }>;
  startMs: number;
  durationMs: number;
}

type HeroBoardFx =
  | HolyBeamFx
  | RingWaveFx
  | MeteorEggFx
  | ProjectileArcFx
  | BurstMotesFx
  | WarRoarFx
  | PhoenixRebirthFx
  | FlameDiveTrailFx
  | TetherZipFx
  | ShieldDomeFx
  | OrbitalLanceFx
  | AbyssWhisperFx;

export interface HeroCombatHint {
  attackerId: string;
  x: number;
  y: number;
  impactMs?: number;
  skill?: { board: string; unitId: string; skillId: string; x?: number; y?: number };
}

export interface UnitSpawnPose {
  alpha: number;
  scaleX: number;
  scaleY: number;
  offsetY: number;
}

interface UnitSpawnAnim {
  startMs: number;
  durationMs: number;
  style: 'leap' | 'rebirth' | 'revive' | 'phase' | 'drone';
}

export interface TileProjector {
  /** 返回格心投影坐标 `(px, py)` 与透视缩放 `scale` */
  projectCell: (x: number, y: number, lift?: number) => { x: number; y: number; scale: number };
  /** 棋盘单格基准像素尺度（用于把格半径换算成屏幕半径） */
  tilePx: number;
  /** 可见性判定（迷雾外不泄露特效） */
  isVisible: (x: number, y: number) => boolean;
}

function tileHash(x: number, y: number): number {
  return ((x * 73856093) ^ (y * 19349663)) >>> 0;
}

function easeOutBack(t: number): number {
  const c = Math.max(0, Math.min(1, t));
  const s = 1.55;
  const inv = c - 1;
  return 1 + (s + 1) * inv * inv * inv + s * inv * inv;
}

function easeOutCubic(t: number): number {
  const c = Math.max(0, Math.min(1, t));
  return 1 - (1 - c) ** 3;
}

function skillTriggered(prev: Unit | undefined, cur: Unit, skillId: string): boolean {
  if (!prev) return false;
  const pCd = prev.skillCd?.[skillId] ?? 0;
  const cCd = cur.skillCd?.[skillId] ?? 0;
  if (cCd > pCd) return true;
  // 充能型技能存放在 `skillCharge[id].n`：首次施放前 `prev.skillCharge?.[id]` 可能为 undefined，
  // 施放后变为 `{ n: charge - 1, t: ... }`，故 `pCh === undefined || cCh < pCh` 均可准确命中！
  const pCh = prev.skillCharge?.[skillId]?.n;
  const cCh = cur.skillCharge?.[skillId]?.n;
  if (typeof cCh === 'number' && (pCh === undefined || cCh < pCh)) return true;
  return false;
}

function debuffCount(u: Unit): number {
  if (!u.status) return 0;
  let n = 0;
  for (const [k, v] of Object.entries(u.status)) {
    if (typeof v === 'number' && v > 0 && (k === 'burn' || k === 'poison' || k === 'slow' || k === 'curse' || k === 'curse-deep' || k === 'stun')) {
      n += v;
    }
  }
  return n;
}

function hasTempAbility(u: Unit, id: string): boolean {
  const ta = (u as unknown as { tempAbilities?: Array<{ id?: string; abilities?: string[] }> }).tempAbilities;
  if (!Array.isArray(ta)) return false;
  return ta.some((entry) => entry.id === id || entry.abilities?.includes(id));
}

export interface HeroFxController {
  capture: (prevView: PlayerView | undefined, nextView: PlayerView, nowMs: number, combatHint?: HeroCombatHint) => void;
  isActive: (nowMs: number) => boolean;
  isUnitHighFps: (unitId: string, nowMs: number) => boolean;
  unitSpawnPose: (unitId: string, nowMs: number) => UnitSpawnPose | undefined;
  hasRisingForest: (nowMs: number) => boolean;
  isRisingForestCell: (x: number, y: number, nowMs: number) => boolean;
  consumeStaticRefreshNeeded: (nowMs: number) => boolean;
  paintUnderUnits: (ctx: CanvasRenderingContext2D, nowMs: number, proj: TileProjector) => void;
  paintRisingForest: (
    ctx: CanvasRenderingContext2D,
    nowMs: number,
    proj: TileProjector,
    paintTileTrees: (x: number, y: number, growth: number) => void,
  ) => void;
  paintOverUnits: (ctx: CanvasRenderingContext2D, nowMs: number, proj: TileProjector) => void;
  clear: () => void;
}

export function createHeroFxController(): HeroFxController {
  let activeFx: HeroBoardFx[] = [];
  let risingForest: RisingForestTile[] = [];
  let risingForestMap = new Map<string, RisingForestTile>();
  let risingForestEndMs = 0;
  let risingForestActiveFlag = false;
  let staticRefreshPending = false;
  let spinEndMs = 0;
  const highFpsUnits = new Map<string, number>();
  const spawnAnims = new Map<string, UnitSpawnAnim>();

  function prune(nowMs: number): void {
    if (activeFx.length > 0) {
      activeFx = activeFx.filter((fx) => nowMs < fx.startMs + fx.durationMs);
    }
    if (highFpsUnits.size > 0) {
      for (const [id, until] of highFpsUnits) {
        if (nowMs >= until) highFpsUnits.delete(id);
      }
    }
    if (spawnAnims.size > 0) {
      for (const [id, anim] of spawnAnims) {
        if (nowMs >= anim.startMs + anim.durationMs) spawnAnims.delete(id);
      }
    }
    if (risingForestActiveFlag && nowMs >= risingForestEndMs) {
      risingForest = [];
      risingForestMap.clear();
      risingForestActiveFlag = false;
      staticRefreshPending = true;
    }
  }

  function clear(): void {
    activeFx = [];
    risingForest = [];
    risingForestMap.clear();
    risingForestEndMs = 0;
    risingForestActiveFlag = false;
    staticRefreshPending = false;
    spinEndMs = 0;
    highFpsUnits.clear();
    spawnAnims.clear();
  }

  function capture(prevView: PlayerView | undefined, nextView: PlayerView, nowMs: number, combatHint?: HeroCombatHint): void {
    prune(nowMs);
    if (!prevView || prevView.board !== nextView.board) return;
    const prev: GameState = prevView.state;
    const next: GameState = nextView.state;
    if (prev.w !== next.w || prev.h !== next.h) return;
    // 换局或回退历史不播技能演出
    if (next.turn < prev.turn) return;

    const prevUnits = new Map<string, Unit>(prev.units.map((u) => [u.id, u]));
    const nextUnits = new Map<string, Unit>(next.units.map((u) => [u.id, u]));

    // 1. 精灵女王「林海」：检测所有新变成 forest 的格子，按离女王的距离一格格拔地而起！
    const newForests: Array<{ x: number; y: number }> = [];
    const totalTiles = Math.min(prev.tiles.length, next.tiles.length);
    for (let i = 0; i < totalTiles; i++) {
      if (prev.tiles[i]?.terrain !== 'forest' && next.tiles[i]?.terrain === 'forest') {
        newForests.push({ x: i % next.w, y: Math.floor(i / next.w) });
      }
    }
    if (newForests.length >= 2) {
      const queen = next.units.find(
        (u) => u.type === 'elf-queen' && (skillTriggered(prevUnits.get(u.id), u, 'forest-tide') || u.owner === prev.current),
      ) ?? next.units.find((u) => u.type === 'elf-queen');
      const ox = queen ? queen.x : newForests.reduce((s, c) => s + c.x, 0) / newForests.length;
      const oy = queen ? queen.y : newForests.reduce((s, c) => s + c.y, 0) / newForests.length;

      const riseMs = 460;
      let maxEnd = nowMs + riseMs;
      const items: RisingForestTile[] = newForests.map((cell) => {
        const d = Math.hypot(cell.x - ox, cell.y - oy);
        const jitter = tileHash(cell.x, cell.y) % 55;
        const startMs = nowMs + Math.round(d * 95) + jitter;
        if (startMs + riseMs > maxEnd) maxEnd = startMs + riseMs;
        return { x: cell.x, y: cell.y, startMs, riseMs };
      });
      // 按屏幕从后到前（x + y）排序绘制，树冠遮挡关系自然正确
      items.sort((a, b) => a.x + a.y - (b.x + b.y));
      risingForest = items;
      risingForestMap = new Map(items.map((it) => [`${it.x},${it.y}`, it]));
      risingForestEndMs = maxEnd + 80;
      risingForestActiveFlag = true;
      staticRefreshPending = true;

      activeFx.push({
        kind: 'ring-wave',
        x: ox,
        y: oy,
        startMs: nowMs,
        durationMs: Math.max(950, maxEnd - nowMs),
        maxRadiusTiles: 5.4,
        color: '#52f096',
        secondary: '#d8ff9e',
        pillar: true,
      });
      // 范围内获得林地之力的友军也亮起翠绿叶片光环
      for (const u of next.units) {
        const pu = prevUnits.get(u.id);
        if (!pu || u.owner !== (queen?.owner ?? prev.current)) continue;
        if (!hasTempAbility(pu, 'forest-walk') && hasTempAbility(u, 'forest-walk')) {
          const d = Math.hypot(u.x - ox, u.y - oy);
          activeFx.push({
            kind: 'burst-motes',
            x: u.x,
            y: u.y,
            startMs: nowMs + Math.round(d * 80),
            durationMs: 780,
            color: '#6af5a0',
            accent: '#e8ffbe',
            style: 'leaf',
          });
        }
      }
    }

    // 2. 遍历场上所有存活单位，识别 11 位其余奇想英雄的招牌技能与形态变化
    const handledHealIds = new Set<string>();
    for (const u of next.units) {
      if (u.hp <= 0) continue;
      const pu = prevUnits.get(u.id);

      // 2a. 天使「降临」：天降圣光柱 + 范围圣环 + 每位回血/净化友军全身圣光沐浴！
      if (u.type === 'angel' && skillTriggered(pu, u, 'descend')) {
        activeFx.push({
          kind: 'ring-wave',
          x: u.x,
          y: u.y,
          startMs: nowMs,
          durationMs: 1180,
          maxRadiusTiles: 3.4,
          color: '#ffe678',
          secondary: '#fffbe0',
          pillar: true,
        });
        activeFx.push({
          kind: 'holy-beam',
          x: u.x,
          y: u.y,
          startMs: nowMs,
          durationMs: 1150,
          grand: true,
        });
        for (const ally of next.units) {
          if (ally.owner !== u.owner || ally.hp <= 0) continue;
          const pa = prevUnits.get(ally.id);
          if (!pa) continue;
          const dist = Math.abs(ally.x - u.x) + Math.abs(ally.y - u.y);
          if (dist > 3) continue;
          const gained = ally.hp - pa.hp;
          const cleansed = debuffCount(pa) > debuffCount(ally);
          if (gained > 0 || cleansed) {
            handledHealIds.add(ally.id);
            activeFx.push({
              kind: 'holy-beam',
              x: ally.x,
              y: ally.y,
              startMs: nowMs + Math.round(dist * 75),
              durationMs: 1020,
              grand: true,
              healAmount: gained > 0 ? gained : undefined,
            });
          }
        }
      }

      // 2b. 至尊法师「转属性」：启动四球 3D 换位旋转 + 元素汇聚冲击环！
      if (u.type === 'archmage' && pu) {
        const prevEl = elementOfUnitIn(pu) ?? 'fire';
        const nextEl = elementOfUnitIn(u) ?? 'fire';
        if (prevEl !== nextEl || skillTriggered(pu, u, 'shift')) {
          // 同步推进轨道状态，确保 60fps 平滑旋转完整播放
          archmageOrbitState(u, nowMs);
          spinEndMs = Math.max(spinEndMs, nowMs + ARCHMAGE_SPIN_MS + 120);
          highFpsUnits.set(u.id, nowMs + ARCHMAGE_SPIN_MS + 140);
          const vis = ELEMENT_VISUALS[(nextEl as HeroElement) in ELEMENT_VISUALS ? (nextEl as HeroElement) : 'fire'];
          activeFx.push({
            kind: 'ring-wave',
            x: u.x,
            y: u.y,
            startMs: nowMs,
            durationMs: 740,
            maxRadiusTiles: 1.65,
            color: vis.core,
            secondary: vis.rim,
          });
          activeFx.push({
            kind: 'burst-motes',
            x: u.x,
            y: u.y,
            startMs: nowMs,
            durationMs: 760,
            color: vis.core,
            accent: vis.glow,
            style: 'arcane',
          });
        }
      }

      // 2c. 圣剑勇者「圣剑觉醒」：金色圣日天柱 + 双星耀爆发！
      if (u.type === 'sword-saint' && skillTriggered(pu, u, 'ascend')) {
        handledHealIds.add(u.id);
        activeFx.push({
          kind: 'ring-wave',
          x: u.x,
          y: u.y,
          startMs: nowMs,
          durationMs: 1200,
          maxRadiusTiles: 2.3,
          color: '#ffd84d',
          secondary: '#fff9cf',
          pillar: true,
        });
        activeFx.push({
          kind: 'holy-beam',
          x: u.x,
          y: u.y,
          startMs: nowMs,
          durationMs: 1180,
          grand: true,
        });
        activeFx.push({
          kind: 'burst-motes',
          x: u.x,
          y: u.y,
          startMs: nowMs + 60,
          durationMs: 1050,
          color: '#ffcf48',
          accent: '#ffffff',
          style: 'gold',
        });
      }

      // 2d. 神圣骑士长「圣旗」：圣旗光柱 + 范围护盾波纹 + 每位受护友军金盾微光
      if (u.type === 'holy-knight-lord' && skillTriggered(pu, u, 'holy-banner')) {
        activeFx.push({
          kind: 'ring-wave',
          x: u.x,
          y: u.y,
          startMs: nowMs,
          durationMs: 1080,
          maxRadiusTiles: 2.4,
          color: '#ffd45c',
          secondary: '#9ce0ff',
          pillar: true,
        });
        for (const ally of next.units) {
          if (ally.owner !== u.owner || ally.hp <= 0) continue;
          const dist = Math.abs(ally.x - u.x) + Math.abs(ally.y - u.y);
          if (dist <= 2) {
            activeFx.push({
              kind: 'burst-motes',
              x: ally.x,
              y: ally.y,
              startMs: nowMs + dist * 70,
              durationMs: 850,
              color: '#ffe078',
              accent: '#ffffff',
              style: 'gold',
            });
          }
        }
      }

      // 2e. 不死鸟「烈焰俯冲」与「浴火重生」
      if (u.type === 'phoenix') {
        const prevDive = (pu?.status?.['hero-dive'] ?? 0) > 0;
        const curDive = (u.status?.['hero-dive'] ?? 0) > 0;
        // (1) 发动「烈焰俯冲」：全身爆燃纯粹烈焰 + 炽金火柱 + 烈焰冲击环
        if (pu && ((!prevDive && curDive) || skillTriggered(pu, u, 'dive'))) {
          highFpsUnits.set(u.id, nowMs + 1200);
          activeFx.push({
            kind: 'ring-wave',
            x: u.x,
            y: u.y,
            startMs: nowMs,
            durationMs: 1050,
            maxRadiusTiles: 2.35,
            color: '#ff6a08',
            secondary: '#fff59c',
            pillar: true,
          });
          activeFx.push({
            kind: 'ring-wave',
            x: u.x,
            y: u.y,
            startMs: nowMs + 130,
            durationMs: 920,
            maxRadiusTiles: 1.75,
            color: '#ffcf38',
            secondary: '#ffffff',
          });
          activeFx.push({
            kind: 'burst-motes',
            x: u.x,
            y: u.y,
            startMs: nowMs,
            durationMs: 1020,
            color: '#ff7a14',
            accent: '#fff9c4',
            style: 'flame',
          });
        }
        // (2) 俯冲态位移：拖曳整道炽烈烈焰彗星轨迹 + 落地灼焰冲击环
        if (pu && (pu.x !== u.x || pu.y !== u.y) && (prevDive || curDive)) {
          highFpsUnits.set(u.id, nowMs + 950);
          activeFx.push({
            kind: 'flame-dive-trail',
            fromX: pu.x,
            fromY: pu.y,
            toX: u.x,
            toY: u.y,
            startMs: nowMs,
            durationMs: 780,
          });
          activeFx.push({
            kind: 'ring-wave',
            x: u.x,
            y: u.y,
            startMs: nowMs + 120,
            durationMs: 760,
            maxRadiusTiles: 1.65,
            color: '#ff7812',
            secondary: '#fff49c',
          });
          activeFx.push({
            kind: 'burst-motes',
            x: u.x,
            y: u.y,
            startMs: nowMs + 80,
            durationMs: 780,
            color: '#ff6808',
            accent: '#fff8c2',
            style: 'flame',
          });
        }
        // (3) 俯冲态攻击：目标格爆裂烈焰新星
        if (pu && (prevDive || curDive) && combatHint && combatHint.attackerId === u.id) {
          activeFx.push({
            kind: 'ring-wave',
            x: combatHint.x,
            y: combatHint.y,
            startMs: nowMs + 140,
            durationMs: 820,
            maxRadiusTiles: 1.55,
            color: '#ff5c0a',
            secondary: '#fff08a',
          });
          activeFx.push({
            kind: 'burst-motes',
            x: combatHint.x,
            y: combatHint.y,
            startMs: nowMs + 140,
            durationMs: 800,
            color: '#ff7e1a',
            accent: '#ffffff',
            style: 'flame',
          });
        }
        // (4) 「浴火重生」：仅在真正从灰烬之蛋孵化复活（`u.reborn === true`）时播放！
        if (!pu && u.reborn === true) {
          highFpsUnits.set(u.id, nowMs + 1500);
          spawnAnims.set(u.id, { startMs: nowMs + 120, durationMs: 620, style: 'rebirth' });
          activeFx.push({
            kind: 'phoenix-rebirth',
            x: u.x,
            y: u.y,
            startMs: nowMs,
            durationMs: 1480,
          });
          activeFx.push({
            kind: 'ring-wave',
            x: u.x,
            y: u.y,
            startMs: nowMs,
            durationMs: 1350,
            maxRadiusTiles: 3.1,
            color: '#ff4e0e',
            secondary: '#ffdf5e',
          });
          activeFx.push({
            kind: 'ring-wave',
            x: u.x,
            y: u.y,
            startMs: nowMs + 180,
            durationMs: 1120,
            maxRadiusTiles: 2.2,
            color: '#ffcb38',
            secondary: '#ffffff',
          });
          activeFx.push({
            kind: 'burst-motes',
            x: u.x,
            y: u.y,
            startMs: nowMs + 80,
            durationMs: 1260,
            color: '#ff6c12',
            accent: '#fffbe0',
            style: 'flame',
          });
        }
      }

      // 2f. 刺客大师「隐匿」：暗紫影烟爆发散逸 + 影蚀收缩环（隐匿期间由本体画笔持续渲染影雾）
      if (u.type === 'assassin-master' && pu && !((pu.status?.['hero-vanish'] ?? 0) > 0) && (u.status?.['hero-vanish'] ?? 0) > 0) {
        highFpsUnits.set(u.id, nowMs + 950);
        activeFx.push({
          kind: 'ring-wave',
          x: u.x,
          y: u.y,
          startMs: nowMs,
          durationMs: 780,
          maxRadiusTiles: 1.5,
          color: '#7c3fd4',
          secondary: '#d8b4ff',
        });
        activeFx.push({
          kind: 'burst-motes',
          x: u.x,
          y: u.y,
          startMs: nowMs,
          durationMs: 900,
          color: '#5a2b96',
          accent: '#d6b0ff',
          style: 'smoke',
        });
      }

      // 2g. 兽人酋长「战吼」：猩红战波轰鸣（地面+空中双层声浪）+ 4 名兽人步兵跃阵重踏登场！
      if (u.type === 'orc-chieftain' && pu) {
        const spawnedGrunts = next.units.filter(
          (sp) =>
            sp.type === 'orc-grunt' &&
            sp.owner === u.owner &&
            !prevUnits.has(sp.id) &&
            Math.abs(sp.x - u.x) + Math.abs(sp.y - u.y) <= 3,
        );
        if (skillTriggered(pu, u, 'war-cry') || (next.turn === prev.turn && spawnedGrunts.length >= 2)) {
          highFpsUnits.set(u.id, nowMs + 1200);
          // 空中+前景多层猩红怒吼声浪波纹
          activeFx.push({
            kind: 'war-roar',
            x: u.x,
            y: u.y,
            startMs: nowMs,
            durationMs: 1240,
          });
          activeFx.push({
            kind: 'ring-wave',
            x: u.x,
            y: u.y,
            startMs: nowMs,
            durationMs: 1120,
            maxRadiusTiles: 3.0,
            color: '#ff3b28',
            secondary: '#ffc25c',
          });
          activeFx.push({
            kind: 'ring-wave',
            x: u.x,
            y: u.y,
            startMs: nowMs + 160,
            durationMs: 960,
            maxRadiusTiles: 2.2,
            color: '#ff8a2b',
            secondary: '#ffe699',
          });
          // 4 名兽人步兵错峰凌空跃入并重踏砸地激起尘烟与猩红冲击圈，告别突兀瞬现！
          const sortedGrunts = [...spawnedGrunts].sort(
            (a, b) => Math.hypot(a.x - u.x, a.y - u.y) - Math.hypot(b.x - u.x, b.y - u.y) || a.x - b.x || a.y - b.y,
          );
          sortedGrunts.forEach((spawned, idx) => {
            const leapStart = nowMs + 130 + idx * 90;
            const leapDur = 420;
            spawnAnims.set(spawned.id, { startMs: leapStart, durationMs: leapDur, style: 'leap' });
            highFpsUnits.set(spawned.id, leapStart + leapDur + 120);
            // 落点预警红尘圈
            activeFx.push({
              kind: 'ring-wave',
              x: spawned.x,
              y: spawned.y,
              startMs: leapStart + 260,
              durationMs: 620,
              maxRadiusTiles: 1.05,
              color: '#ff6633',
              secondary: '#f5d296',
            });
            // 落地重踏尘土与战火火星爆发
            activeFx.push({
              kind: 'burst-motes',
              x: spawned.x,
              y: spawned.y,
              startMs: leapStart + 280,
              durationMs: 680,
              color: '#c9884a',
              accent: '#ffbe66',
              style: 'dust',
            });
          });
        }
      }

      // 2h. 矮人王「投斧」：
      //   · 按钮开启瞬间（挂上 hero-throw-axe 状态）：蓄斧金光符文充能
      //   · 随后发起远程攻击（消耗 hero-throw-axe 状态）：巨型回旋黄金符文战斧呼啸飞向目标并迸发火花冲击！
      if (u.type === 'dwarf-king' && pu) {
        const prevAxe = (pu.status?.['hero-throw-axe'] ?? 0) > 0;
        const curAxe = (u.status?.['hero-throw-axe'] ?? 0) > 0;
        if ((!prevAxe && curAxe) || skillTriggered(pu, u, 'throw-axe')) {
          highFpsUnits.set(u.id, nowMs + 900);
          activeFx.push({
            kind: 'ring-wave',
            x: u.x,
            y: u.y,
            startMs: nowMs,
            durationMs: 780,
            maxRadiusTiles: 1.5,
            color: '#ffd042',
            secondary: '#fff5b8',
          });
          activeFx.push({
            kind: 'burst-motes',
            x: u.x,
            y: u.y,
            startMs: nowMs,
            durationMs: 760,
            color: '#ffbe33',
            accent: '#ffffff',
            style: 'gold',
          });
        }
        // 真正掷出战斧的一击：hero-throw-axe 被免费攻击消耗
        if (prevAxe && !curAxe) {
          let target: { x: number; y: number } | undefined;
          if (combatHint && combatHint.attackerId === u.id) {
            target = { x: combatHint.x, y: combatHint.y };
          } else {
            for (const foe of prev.units) {
              if (foe.owner === u.owner) continue;
              const dist = Math.abs(foe.x - u.x) + Math.abs(foe.y - u.y);
              if (dist > 3) continue;
              const after = nextUnits.get(foe.id);
              if (!after || after.hp < foe.hp) {
                target = { x: foe.x, y: foe.y };
                break;
              }
            }
          }
          if (target) {
            const hasNativeThrow = combatHint?.attackerId === u.id;
            const impactDelay = hasNativeThrow && typeof combatHint.impactMs === 'number' ? Math.round(combatHint.impactMs) : 380;
            // 原生 combat-art 已由 dwarf-king-throw 原地掷出同步旋转大斧；无 combatHint（如极速跳过）时由 heroFx 兜底画飞斧
            if (!hasNativeThrow) {
              activeFx.push({
                kind: 'projectile-arc',
                fromX: u.x,
                fromY: u.y,
                toX: target.x,
                toY: target.y,
                startMs: nowMs,
                durationMs: 560,
                style: 'axe',
                color: '#ffd452',
              });
            }
            activeFx.push({
              kind: 'ring-wave',
              x: target.x,
              y: target.y,
              startMs: nowMs + impactDelay,
              durationMs: 620,
              maxRadiusTiles: 1.4,
              color: '#ffae24',
              secondary: '#fff7c2',
            });
            activeFx.push({
              kind: 'burst-motes',
              x: target.x,
              y: target.y,
              startMs: nowMs + impactDelay,
              durationMs: 620,
              color: '#ffbe3d',
              accent: '#ffffff',
              style: 'gold',
            });
          }
        }
      }

      // 2i. 暗夜死灵法师「招魂」：严格在同回合招魂冷却触发且 2 格内确实出现复生单位（并核验 fallen.revived）时才播放；
      //     魂链抵达后复生单位再从幽冥法阵中缓缓升起！
      if (
        u.type === 'night-necromancer' &&
        pu &&
        next.turn === prev.turn &&
        u.owner === prev.current &&
        skillTriggered(pu, u, 'raise-dead')
      ) {
        const prevRevivedCount = (prev.fallen ?? []).filter((f) => f.revived).length;
        const nextRevivedCount = (next.fallen ?? []).filter((f) => f.revived).length;
        const fallenConfirmed = !next.fallen || nextRevivedCount > prevRevivedCount;
        const revived = fallenConfirmed
          ? next.units.find(
              (a) =>
                a.owner === u.owner &&
                !prevUnits.has(a.id) &&
                a.id !== u.id &&
                Math.abs(a.x - u.x) + Math.abs(a.y - u.y) <= 2,
            )
          : undefined;
        if (revived) {
          spawnAnims.set(revived.id, { startMs: nowMs + 220, durationMs: 480, style: 'revive' });
          highFpsUnits.set(revived.id, nowMs + 820);
          activeFx.push({
            kind: 'projectile-arc',
            fromX: u.x,
            fromY: u.y,
            toX: revived.x,
            toY: revived.y,
            startMs: nowMs,
            durationMs: 620,
            style: 'soul',
            color: '#5cf7ce',
          });
          activeFx.push({
            kind: 'ring-wave',
            x: revived.x,
            y: revived.y,
            startMs: nowMs + 160,
            durationMs: 960,
            maxRadiusTiles: 1.5,
            color: '#5cf7ce',
            secondary: '#c87cff',
            pillar: true,
          });
        }
      }

      // 2j. 邪龙王「陨卵」：天外黑紫陨星砸落 + 撞击暗焰冲击波！
      if (u.type === 'dragon-egg' && !prevUnits.has(u.id)) {
        activeFx.push({
          kind: 'meteor-egg',
          x: u.x,
          y: u.y,
          startMs: nowMs,
          fallMs: 420,
          durationMs: 1180,
        });
        activeFx.push({
          kind: 'ring-wave',
          x: u.x,
          y: u.y,
          startMs: nowMs + 400,
          durationMs: 820,
          maxRadiusTiles: 2.2,
          color: '#de6eff',
          secondary: '#ffd2ff',
        });
      }
    }

    // 2k. 史莱姆牢大「裂殖 / 聚合」：碧绿凝胶飞溅弧线
    for (const oldBoss of prev.units) {
      if (oldBoss.type === 'slime-boss' && !nextUnits.has(oldBoss.id)) {
        const splits = next.units.filter((s) => s.type === 'slime-giant' && s.owner === oldBoss.owner && !prevUnits.has(s.id));
        if (splits.length >= 2) {
          for (const sp of splits) {
            activeFx.push({
              kind: 'projectile-arc',
              fromX: oldBoss.x,
              fromY: oldBoss.y,
              toX: sp.x,
              toY: sp.y,
              startMs: nowMs,
              durationMs: 560,
              style: 'slime',
              color: '#5ce888',
            });
          }
        }
      }
    }
    for (const newBoss of next.units) {
      if (newBoss.type === 'slime-boss' && !prevUnits.has(newBoss.id)) {
        const merged = prev.units.filter((s) => s.type === 'slime-giant' && s.owner === newBoss.owner && !nextUnits.has(s.id));
        if (merged.length >= 2) {
          for (const old of merged) {
            activeFx.push({
              kind: 'projectile-arc',
              fromX: old.x,
              fromY: old.y,
              toX: newBoss.x,
              toY: newBoss.y,
              startMs: nowMs,
              durationMs: 560,
              style: 'slime',
              color: '#5ce888',
            });
          }
        }
      }
    }

    // 2l. 不死鸟阵亡化蛋（pendingEgg 初现）：原地化作炽红余烬灰旋
    if (!prev.pendingEgg && next.pendingEgg?.type === 'phoenix') {
      activeFx.push({
        kind: 'ring-wave',
        x: next.pendingEgg.x,
        y: next.pendingEgg.y,
        startMs: nowMs,
        durationMs: 1050,
        maxRadiusTiles: 2.0,
        color: '#ff5212',
        secondary: '#ffd966',
      });
      activeFx.push({
        kind: 'burst-motes',
        x: next.pendingEgg.x,
        y: next.pendingEgg.y,
        startMs: nowMs,
        durationMs: 1050,
        color: '#ff6a14',
        accent: '#fff5b8',
        style: 'flame',
      });
    }

    // 3. 英雄被动治疗光环（如天使的群体治愈光环）：温和圣光沐浴
    const angels = next.units.filter((u) => u.type === 'angel' && u.hp > 0);
    if (angels.length > 0) {
      for (const ally of next.units) {
        if (handledHealIds.has(ally.id) || ally.hp <= 0) continue;
        const pa = prevUnits.get(ally.id);
        if (!pa || ally.hp <= pa.hp) continue;
        const nearAngel = angels.some(
          (ag) => ag.owner === ally.owner && Math.abs(ag.x - ally.x) + Math.abs(ag.y - ally.y) <= 3,
        );
        if (nearAngel) {
          activeFx.push({
            kind: 'holy-beam',
            x: ally.x,
            y: ally.y,
            startMs: nowMs,
            durationMs: 860,
            grand: false,
            healAmount: ally.hp - pa.hp,
          });
        }
      }
    }

    // 4. 时代 7 / 时代 8 装甲与聚变时代战术设备、轨道打击、无人机弹射与装配扫描演出
    const prevMarks = prev.marks ?? [];
    const nextMarks = next.marks ?? [];
    const prevMarkKeys = new Set(prevMarks.map((m) => `${m.kind}:${m.owner}:${m.x},${m.y}`));
    const nextMarkKeys = new Set(nextMarks.map((m) => `${m.kind}:${m.owner}:${m.x},${m.y}`));

    // 4a. 轨道引导「锁定」与次回合「天基聚变光矛轰击」
    for (const mk of nextMarks) {
      if (mk.kind === LANCE_KIND && !prevMarkKeys.has(`${mk.kind}:${mk.owner}:${mk.x},${mk.y}`)) {
        activeFx.push({
          kind: 'orbital-lance',
          x: mk.x,
          y: mk.y,
          startMs: nowMs,
          durationMs: 1180,
          mode: 'lock',
        });
        activeFx.push({
          kind: 'ring-wave',
          x: mk.x,
          y: mk.y,
          startMs: nowMs,
          durationMs: 1050,
          maxRadiusTiles: 2.0,
          color: '#ff4f42',
          secondary: '#ffd25a',
        });
      }
    }
    for (const mk of prevMarks) {
      if (mk.kind === LANCE_KIND && !nextMarkKeys.has(`${mk.kind}:${mk.owner}:${mk.x},${mk.y}`)) {
        // 轨道打击落地轰击：通天聚变光矛 + 三重 3×3 震荡环 + 炽白等离子余烬！
        activeFx.push({
          kind: 'orbital-lance',
          x: mk.x,
          y: mk.y,
          startMs: nowMs,
          durationMs: 1450,
          mode: 'strike',
        });
        activeFx.push({
          kind: 'ring-wave',
          x: mk.x,
          y: mk.y,
          startMs: nowMs + 80,
          durationMs: 1220,
          maxRadiusTiles: 2.8,
          color: '#3bf0ff',
          secondary: '#ffd45a',
        });
        activeFx.push({
          kind: 'ring-wave',
          x: mk.x,
          y: mk.y,
          startMs: nowMs + 220,
          durationMs: 960,
          maxRadiusTiles: 2.1,
          color: '#ffffff',
          secondary: '#52f2ff',
        });
        activeFx.push({
          kind: 'burst-motes',
          x: mk.x,
          y: mk.y,
          startMs: nowMs + 90,
          durationMs: 1100,
          color: '#3bf0ff',
          accent: '#fff9cc',
          style: 'flame',
        });
      }
    }

    // 4b. 烟幕投射筒（新增或续满烟幕留痕 / 充能下降）
    const newSmokeMarks = nextMarks.filter(
      (mk) => mk.kind === SMOKE_KIND && !prevMarkKeys.has(`${mk.kind}:${mk.owner}:${mk.x},${mk.y}`),
    );
    const smokeCasters = next.units.filter((u) => {
      const pu = prevUnits.get(u.id);
      return pu && modulesOf(pu).includes('smoke') && chargesLeft(u, 'smoke') < chargesLeft(pu, 'smoke');
    });
    if (smokeCasters.length > 0 || newSmokeMarks.length >= 2) {
      const centers =
        smokeCasters.length > 0
          ? smokeCasters.map((u) => ({ x: u.x, y: u.y }))
          : [
              {
                x: Math.round(newSmokeMarks.reduce((s, m) => s + m.x, 0) / newSmokeMarks.length),
                y: Math.round(newSmokeMarks.reduce((s, m) => s + m.y, 0) / newSmokeMarks.length),
              },
            ];
      for (const c of centers) {
        activeFx.push({
          kind: 'ring-wave',
          x: c.x,
          y: c.y,
          startMs: nowMs,
          durationMs: 980,
          maxRadiusTiles: 2.0,
          color: '#9fb8c9',
          secondary: '#d8ebf7',
        });
        activeFx.push({
          kind: 'burst-motes',
          x: c.x,
          y: c.y,
          startMs: nowMs,
          durationMs: 1120,
          color: '#88a1b2',
          accent: '#d8eaf5',
          style: 'smoke',
        });
      }
      for (const sm of newSmokeMarks.slice(0, 9)) {
        activeFx.push({
          kind: 'burst-motes',
          x: sm.x,
          y: sm.y,
          startMs: nowMs + 60,
          durationMs: 950,
          color: '#7c94a5',
          accent: '#cfe2ee',
          style: 'smoke',
        });
      }
    }

    // 4c. 战术布雷筒（新增地雷留痕）
    const newMines = nextMarks.filter(
      (mk) => mk.kind === MINE_KIND && !prevMarkKeys.has(`${mk.kind}:${mk.owner}:${mk.x},${mk.y}`),
    );
    for (const mine of newMines) {
      const caster = next.units.find(
        (u) => u.owner === mine.owner && Math.abs(u.x - mine.x) <= 1 && Math.abs(u.y - mine.y) <= 1 && modulesOf(u).includes('miner'),
      );
      if (caster) {
        activeFx.push({
          kind: 'tether-zip',
          fromX: caster.x,
          fromY: caster.y,
          toX: mine.x,
          toY: mine.y,
          startMs: nowMs,
          durationMs: 420,
          style: 'drone-launch',
          color: '#f1c75b',
          accent: '#fff5c2',
        });
      }
      activeFx.push({
        kind: 'ring-wave',
        x: mine.x,
        y: mine.y,
        startMs: nowMs + 160,
        durationMs: 680,
        maxRadiusTiles: 0.9,
        color: '#f1c75b',
        secondary: '#ff7048',
      });
    }

    // 4d. 装甲素体逐台检测：钩索位移 / 相位穿越 / 整备臂 & 护盾投影 / 装配扫描
    const shieldAwardedIds = new Set<string>();
    for (const u of next.units) {
      if (u.hp <= 0) continue;
      const pu = prevUnits.get(u.id);

      // 无人机新召唤（蜂群弹射 / 无人机蜂群 / 母舱被动）：从最近友军素体弹射飞出！
      if (!pu && (u.type === 'armor_drone' || u.type === 'armor_drone2')) {
        const carrier = next.units.find(
          (c) =>
            c.id !== u.id &&
            c.owner === u.owner &&
            c.hp > 0 &&
            next.unitTypes[c.type]?.armorFrame &&
            Math.abs(c.x - u.x) <= 2 &&
            Math.abs(c.y - u.y) <= 2,
        );
        spawnAnims.set(u.id, { startMs: nowMs + 80, durationMs: 440, style: 'drone' });
        highFpsUnits.set(u.id, nowMs + 600);
        if (carrier) {
          activeFx.push({
            kind: 'tether-zip',
            fromX: carrier.x,
            fromY: carrier.y,
            toX: u.x,
            toY: u.y,
            startMs: nowMs,
            durationMs: 460,
            style: 'drone-launch',
            color: u.type === 'armor_drone2' ? '#3bf0ff' : '#f1c75b',
            accent: '#ffffff',
          });
        }
        activeFx.push({
          kind: 'ring-wave',
          x: u.x,
          y: u.y,
          startMs: nowMs + 100,
          durationMs: 560,
          maxRadiusTiles: 0.95,
          color: u.type === 'armor_drone2' ? '#3bf0ff' : '#f1c75b',
          secondary: '#e8ffff',
        });
        continue;
      }

      if (!pu) continue;
      const prevMods = modulesOf(pu);
      const nextMods = modulesOf(u);

      // 钩索瞬移（grapnel 充能减少 + 坐标跃迁）
      if (prevMods.includes('grapnel') && chargesLeft(u, 'grapnel') < chargesLeft(pu, 'grapnel') && (u.x !== pu.x || u.y !== pu.y)) {
        highFpsUnits.set(u.id, nowMs + 720);
        activeFx.push({
          kind: 'tether-zip',
          fromX: pu.x,
          fromY: pu.y,
          toX: u.x,
          toY: u.y,
          startMs: nowMs,
          durationMs: 540,
          style: 'grapnel',
          color: '#f1c75b',
          accent: '#e2ecf2',
        });
        activeFx.push({
          kind: 'ring-wave',
          x: u.x,
          y: u.y,
          startMs: nowMs + 140,
          durationMs: 620,
          maxRadiusTiles: 1.2,
          color: '#f1c75b',
          secondary: '#ffffff',
        });
        activeFx.push({
          kind: 'burst-motes',
          x: u.x,
          y: u.y,
          startMs: nowMs + 140,
          durationMs: 620,
          color: '#c9a66b',
          accent: '#ffe8a8',
          style: 'dust',
        });
      }

      // 相位穿越（phasestep 充能减少 + 空间跃迁）
      if (prevMods.includes('phasestep') && chargesLeft(u, 'phasestep') < chargesLeft(pu, 'phasestep') && (u.x !== pu.x || u.y !== pu.y)) {
        highFpsUnits.set(u.id, nowMs + 820);
        spawnAnims.set(u.id, { startMs: nowMs + 60, durationMs: 380, style: 'phase' });
        activeFx.push({
          kind: 'ring-wave',
          x: pu.x,
          y: pu.y,
          startMs: nowMs,
          durationMs: 640,
          maxRadiusTiles: 1.35,
          color: '#b47aff',
          secondary: '#52f2ff',
        });
        activeFx.push({
          kind: 'tether-zip',
          fromX: pu.x,
          fromY: pu.y,
          toX: u.x,
          toY: u.y,
          startMs: nowMs,
          durationMs: 520,
          style: 'phase',
          color: '#b47aff',
          accent: '#64f4ff',
        });
        activeFx.push({
          kind: 'ring-wave',
          x: u.x,
          y: u.y,
          startMs: nowMs + 80,
          durationMs: 740,
          maxRadiusTiles: 1.5,
          color: '#52f2ff',
          secondary: '#d8b4ff',
          pillar: true,
        });
      }

      // 护盾投影器释放范围波纹
      if (prevMods.includes('shieldproj') && chargesLeft(u, 'shieldproj') < chargesLeft(pu, 'shieldproj')) {
        activeFx.push({
          kind: 'ring-wave',
          x: u.x,
          y: u.y,
          startMs: nowMs,
          durationMs: 920,
          maxRadiusTiles: 1.85,
          color: '#3bf0ff',
          secondary: '#ffffff',
        });
      }

      // 侧挂整备臂 / 护盾投影器 / 装配坞整备导致的额外护盾值跃升 → 六边形科幻护盾穹顶！
      const gainedShield = extraHpOf(u) - extraHpOf(pu);
      if (gainedShield >= 15 && !shieldAwardedIds.has(u.id)) {
        shieldAwardedIds.add(u.id);
        const isE8 = (next.unitTypes[u.type]?.era ?? 7) >= 8 || nextMods.includes('shieldproj');
        activeFx.push({
          kind: 'shield-dome',
          x: u.x,
          y: u.y,
          startMs: nowMs,
          durationMs: 920,
          color: isE8 ? '#3bf0ff' : '#64e6ff',
          accent: isE8 ? '#e6ffff' : '#ffd86b',
        });
      }

      // 模块装配/拆卸（模块列表变动）→ 科幻装配扫描环
      if (
        next.unitTypes[u.type]?.armorFrame &&
        (prevMods.length !== nextMods.length || prevMods.some((id, idx) => nextMods[idx] !== id))
      ) {
        if (!shieldAwardedIds.has(u.id)) {
          activeFx.push({
            kind: 'shield-dome',
            x: u.x,
            y: u.y,
            startMs: nowMs,
            durationMs: 760,
            color: '#f1c75b',
            accent: '#5cecff',
          });
        }
      }
    }

    // 5. 诸神之门主动神术演出（克苏鲁「深渊低语」、普罗塞庇娜「冥府收割」、后土「山川」）
    const skill = combatHint?.skill;
    // 5a. 克苏鲁「深渊低语」（gate-strife）：优先取精确施法落点，联机/回放无 skillHint 时按新增混乱单位与城市反推十字中心
    const newlyConfusedUnits = next.units.filter((u) => {
      if (u.hp <= 0 || (u.status?.['gate-confusion'] ?? 0) <= 0) return false;
      const pu = prevUnits.get(u.id);
      return !pu || (pu.status?.['gate-confusion'] ?? 0) <= 0;
    });
    const prevFogCities = (prev.custom?.['gate-of-the-gods:confused-cities'] as Record<string, string> | undefined) ?? {};
    const nextFogCities = (next.custom?.['gate-of-the-gods:confused-cities'] as Record<string, string> | undefined) ?? {};
    const newlyConfusedCities = next.cities.filter((c) => nextFogCities[c.id] && !prevFogCities[c.id]);
    const cthulhuCaster =
      (skill?.skillId === 'gate-strife' ? nextUnits.get(skill.unitId) ?? prevUnits.get(skill.unitId) : undefined) ??
      next.units.find(
        (u) =>
          u.hp > 0 &&
          (u.type === 'deity-eris' || u.extraAbilities?.includes('gate-eris')) &&
          prevUnits.get(u.id)?.skillTurn !== u.skillTurn,
      );

    if (skill?.skillId === 'gate-strife' || cthulhuCaster || newlyConfusedUnits.length > 0 || newlyConfusedCities.length > 0) {
      let cx = skill?.skillId === 'gate-strife' ? skill.x : undefined;
      let cy = skill?.skillId === 'gate-strife' ? skill.y : undefined;
      const pts: Array<{ x: number; y: number }> = [
        ...newlyConfusedUnits.map((u) => ({ x: u.x, y: u.y })),
        ...newlyConfusedCities.map((c) => ({ x: c.x, y: c.y })),
      ];
      if ((cx === undefined || cy === undefined) && pts.length > 0) {
        const avgX = pts.reduce((a, b) => a + b.x, 0) / pts.length;
        const avgY = pts.reduce((a, b) => a + b.y, 0) / pts.length;
        let best: { x: number; y: number; d: number } | undefined;
        for (const p of pts) {
          for (const [dx, dy] of [[0, 0], [1, 0], [-1, 0], [0, 1], [0, -1]] as const) {
            const tx = p.x + dx;
            const ty = p.y + dy;
            if (tx < 0 || ty < 0 || tx >= next.w || ty >= next.h) continue;
            if (pts.every((q) => Math.abs(q.x - tx) + Math.abs(q.y - ty) <= 1)) {
              const d = Math.hypot(tx - avgX, ty - avgY);
              if (!best || d < best.d) best = { x: tx, y: ty, d };
            }
          }
        }
        cx = best ? best.x : Math.round(avgX);
        cy = best ? best.y : Math.round(avgY);
      } else if ((cx === undefined || cy === undefined) && cthulhuCaster) {
        cx = cthulhuCaster.x;
        cy = cthulhuCaster.y;
      }

      if (cx !== undefined && cy !== undefined) {
        if (cthulhuCaster) highFpsUnits.set(cthulhuCaster.id, nowMs + 1250);
        const cells: Array<{ x: number; y: number }> = [];
        for (const [dx, dy] of [[0, 0], [1, 0], [-1, 0], [0, 1], [0, -1]] as const) {
          const tx = cx + dx;
          const ty = cy + dy;
          if (tx >= 0 && ty >= 0 && tx < next.w && ty < next.h) cells.push({ x: tx, y: ty });
        }
        activeFx.push({
          kind: 'abyss-whisper',
          x: cx,
          y: cy,
          fromX: cthulhuCaster?.x,
          fromY: cthulhuCaster?.y,
          cells,
          afflicted: pts.length > 0 ? pts : [{ x: cx, y: cy }],
          startMs: nowMs,
          durationMs: 1480,
        });
        activeFx.push({
          kind: 'ring-wave',
          x: cx,
          y: cy,
          startMs: nowMs + 60,
          durationMs: 1180,
          maxRadiusTiles: 2.35,
          color: '#3ae8b2',
          secondary: '#a464ff',
          pillar: true,
        });
        for (const p of pts) {
          activeFx.push({
            kind: 'burst-motes',
            x: p.x,
            y: p.y,
            startMs: nowMs + 180,
            durationMs: 920,
            color: '#4ef2be',
            accent: '#c288ff',
            style: 'arcane',
          });
        }
      }
    }

    // 5b. 普罗塞庇娜「冥府收割」（gate-reap）：绯红暗紫收割波纹 + 冥界花瓣爆发
    if (skill?.skillId === 'gate-reap' && skill.x !== undefined && skill.y !== undefined) {
      activeFx.push({
        kind: 'ring-wave',
        x: skill.x,
        y: skill.y,
        startMs: nowMs,
        durationMs: 1050,
        maxRadiusTiles: 1.9,
        color: '#eb4b78',
        secondary: '#b872ff',
        pillar: true,
      });
      activeFx.push({
        kind: 'burst-motes',
        x: skill.x,
        y: skill.y,
        startMs: nowMs + 50,
        durationMs: 980,
        color: '#ff668e',
        accent: '#e2b4ff',
        style: 'arcane',
      });
    }

    // 5c. 后土「山川」（gate-shape-*）：重塑地形的翠玉/碧水/鎏金地脉波纹
    if (skill?.skillId.startsWith('gate-shape-') && skill.x !== undefined && skill.y !== undefined) {
      const isWater = skill.skillId.endsWith('-water');
      const isForest = skill.skillId.endsWith('-forest');
      const col = isWater ? '#4fd4ff' : isForest ? '#52e88a' : '#e8c468';
      const sec = isWater ? '#d4f6ff' : isForest ? '#d6ffa8' : '#8ce098';
      activeFx.push({
        kind: 'ring-wave',
        x: skill.x,
        y: skill.y,
        startMs: nowMs,
        durationMs: 960,
        maxRadiusTiles: 1.75,
        color: col,
        secondary: sec,
      });
      activeFx.push({
        kind: 'burst-motes',
        x: skill.x,
        y: skill.y,
        startMs: nowMs + 40,
        durationMs: 880,
        color: col,
        accent: sec,
        style: isForest ? 'leaf' : 'dust',
      });
    }
  }

  function isActive(nowMs: number): boolean {
    prune(nowMs);
    return activeFx.length > 0 || risingForestActiveFlag || spawnAnims.size > 0 || nowMs < spinEndMs;
  }

  function isUnitHighFps(unitId: string, nowMs: number): boolean {
    if (spawnAnims.has(unitId)) return true;
    const until = highFpsUnits.get(unitId);
    if (until === undefined) return false;
    if (nowMs >= until) {
      highFpsUnits.delete(unitId);
      return false;
    }
    return true;
  }

  function unitSpawnPose(unitId: string, nowMs: number): UnitSpawnPose | undefined {
    const anim = spawnAnims.get(unitId);
    if (!anim) return undefined;
    if (nowMs >= anim.startMs + anim.durationMs) {
      spawnAnims.delete(unitId);
      return undefined;
    }
    if (nowMs < anim.startMs) {
      return { alpha: 0, scaleX: 0.4, scaleY: 0.4, offsetY: 0 };
    }
    const u = Math.max(0, Math.min(1, (nowMs - anim.startMs) / anim.durationMs));
    if (anim.style === 'leap') {
      // 兽人步兵凌空跃入并重踏砸地：先高跃下落再压缩回弹！
      if (u < 0.72) {
        const k = u / 0.72;
        const arc = Math.sin(k * Math.PI);
        return {
          alpha: Math.min(1, k * 2.2),
          scaleX: 0.62 + 0.36 * k - arc * 0.08,
          scaleY: 0.62 + 0.36 * k + arc * 0.16,
          offsetY: -22 * arc - (1 - k) * 8,
        };
      }
      const b = (u - 0.72) / 0.28;
      const squash = Math.sin(b * Math.PI);
      return {
        alpha: 1,
        scaleX: 1 + squash * 0.16,
        scaleY: 1 - squash * 0.14,
        offsetY: 0,
      };
    }
    if (anim.style === 'rebirth') {
      // 不死鸟浴火重生：从烈焰火柱中振翅腾空升起！
      const e = easeOutBack(u);
      return {
        alpha: Math.min(1, u * 1.8),
        scaleX: 0.45 + 0.55 * e,
        scaleY: 0.45 + 0.55 * e,
        offsetY: (1 - easeOutCubic(u)) * 12,
      };
    }
    if (anim.style === 'phase') {
      // 相位穿越量子闪现凝实：水平压缩瞬展 + 高频相位闪烁
      const e = easeOutCubic(u);
      return {
        alpha: Math.min(1, 0.25 + u * 1.1),
        scaleX: 0.45 + 0.55 * easeOutBack(u),
        scaleY: 1.24 - 0.24 * e,
        offsetY: (1 - e) * -4,
      };
    }
    if (anim.style === 'drone') {
      // 蜂群无人机高速弹射展开
      const e = easeOutBack(u);
      return {
        alpha: Math.min(1, u * 2.2),
        scaleX: 0.35 + 0.65 * e,
        scaleY: 0.35 + 0.65 * e,
        offsetY: (1 - easeOutCubic(u)) * 9,
      };
    }
    // 暗夜死灵法师招魂复生：由幽冥召唤阵中缓缓凝实升起
    const e = easeOutCubic(u);
    return {
      alpha: Math.min(1, u * 1.45),
      scaleX: 0.68 + 0.32 * e,
      scaleY: 0.28 + 0.72 * easeOutBack(u),
      offsetY: (1 - e) * 10,
    };
  }

  function hasRisingForest(nowMs: number): boolean {
    prune(nowMs);
    return risingForestActiveFlag;
  }

  function isRisingForestCell(x: number, y: number, nowMs: number): boolean {
    prune(nowMs);
    return risingForestActiveFlag && risingForestMap.has(`${x},${y}`);
  }

  function consumeStaticRefreshNeeded(nowMs: number): boolean {
    prune(nowMs);
    if (!staticRefreshPending) return false;
    staticRefreshPending = false;
    return true;
  }

  function paintUnderUnits(ctx: CanvasRenderingContext2D, nowMs: number, proj: TileProjector): void {
    prune(nowMs);
    for (const fx of activeFx) {
      if (fx.kind === 'abyss-whisper') {
        if (nowMs < fx.startMs) continue;
        const t = (nowMs - fx.startMs) / fx.durationMs;
        if (t >= 1) continue;
        const env = t < 0.14 ? t / 0.14 : t > 0.72 ? (1 - t) / 0.28 : 1;
        const grow = easeOutCubic(Math.min(1, t * 2.2));
        // 十字 5 格深渊墨裂池与中心旋转旧印星芒阵（位于单位脚下层）
        for (const cell of fx.cells) {
          if (!proj.isVisible(cell.x, cell.y)) continue;
          const isCenter = cell.x === fx.x && cell.y === fx.y;
          const c = proj.projectCell(cell.x, cell.y, 0.35);
          const s = c.scale;
          const rx = proj.tilePx * (isCenter ? 0.54 : 0.44) * (0.45 + 0.55 * grow) * s;
          const ry = rx * 0.52;
          ctx.save();
          // 暗绿深渊墨池
          const pool = ctx.createRadialGradient(c.x, c.y, rx * 0.1, c.x, c.y, rx);
          pool.addColorStop(0, 'rgba(8, 22, 30, 0.88)');
          pool.addColorStop(0.55, 'rgba(24, 96, 86, 0.62)');
          pool.addColorStop(0.84, 'rgba(112, 56, 186, 0.42)');
          pool.addColorStop(1, 'rgba(16, 36, 48, 0)');
          ctx.globalAlpha = env * 0.92;
          ctx.fillStyle = pool;
          ctx.beginPath();
          ctx.ellipse(c.x, c.y, rx, ry, 0, 0, Math.PI * 2);
          ctx.fill();

          // 裂隙边缘碧绿-紫罗兰邪光环
          ctx.globalCompositeOperation = 'lighter';
          ctx.strokeStyle = isCenter ? '#4effc4' : '#9c68ff';
          ctx.lineWidth = (isCenter ? 1.8 : 1.2) * s;
          ctx.globalAlpha = env * 0.72;
          ctx.beginPath();
          ctx.ellipse(c.x, c.y, rx * 0.86, ry * 0.86, 0, 0, Math.PI * 2);
          ctx.stroke();

          // 中心格绘制旋转旧印星芒阵
          if (isCenter) {
            const spin = t * 2.4;
            ctx.strokeStyle = '#ffd86b';
            ctx.lineWidth = 1.25 * s;
            ctx.globalAlpha = env * 0.82;
            ctx.beginPath();
            for (let i = 0; i <= 5; i++) {
              const ang = spin + ((i * 2) % 5) * ((Math.PI * 2) / 5);
              const px = c.x + Math.cos(ang) * rx * 0.72;
              const py = c.y + Math.sin(ang) * ry * 0.72;
              if (i === 0) ctx.moveTo(px, py);
              else ctx.lineTo(px, py);
            }
            ctx.stroke();
          }
          ctx.restore();
        }
        continue;
      }
      if (fx.kind !== 'ring-wave') continue;
      if (nowMs < fx.startMs || !proj.isVisible(fx.x, fx.y)) continue;
      const t = (nowMs - fx.startMs) / fx.durationMs;
      if (t >= 1) continue;
      const e = easeOutCubic(t);
      const fade = t < 0.15 ? t / 0.15 : 1 - (t - 0.15) / 0.85;
      const c = proj.projectCell(fx.x, fx.y, 0.5);
      const r = (0.35 + e * fx.maxRadiusTiles) * proj.tilePx * c.scale;

      ctx.save();
      ctx.globalAlpha = fade * 0.78;
      // 外圈主波纹
      ctx.beginPath();
      ctx.ellipse(c.x, c.y, r, r * 0.52, 0, 0, Math.PI * 2);
      ctx.strokeStyle = fx.color;
      ctx.lineWidth = (2.6 - e * 1.4) * c.scale;
      ctx.stroke();

      // 内圈柔光波纹
      if (fx.secondary) {
        ctx.globalAlpha = fade * 0.46;
        ctx.beginPath();
        ctx.ellipse(c.x, c.y, r * 0.74, r * 0.38, 0, 0, Math.PI * 2);
        ctx.strokeStyle = fx.secondary;
        ctx.lineWidth = 1.4 * c.scale;
        ctx.stroke();
      }
      ctx.restore();
    }
  }

  function paintRisingForest(
    ctx: CanvasRenderingContext2D,
    nowMs: number,
    proj: TileProjector,
    paintTileTrees: (x: number, y: number, growth: number) => void,
  ): void {
    prune(nowMs);
    if (!risingForestActiveFlag || risingForest.length === 0) return;

    // 严格按屏幕投影 Y 从远到近绘制破土松林，任意 360° 视角无前后穿插
    const ordered = risingForest
      .filter((tile) => proj.isVisible(tile.x, tile.y))
      .map((tile) => ({ tile, projY: proj.projectCell(tile.x, tile.y, 0).y }))
      .sort((a, b) => a.projY - b.projY);

    for (const { tile } of ordered) {
      const elapsed = nowMs - tile.startMs;
      if (elapsed < 0) {
        // 即将破土前的一瞬间：泥土微亮翡翠脉动
        const pre = 1 + elapsed / 140;
        if (pre > 0) {
          const c = proj.projectCell(tile.x, tile.y, 0.4);
          ctx.save();
          ctx.globalAlpha = pre * 0.52;
          ctx.beginPath();
          ctx.ellipse(c.x, c.y, proj.tilePx * 0.38 * pre * c.scale, proj.tilePx * 0.2 * pre * c.scale, 0, 0, Math.PI * 2);
          ctx.strokeStyle = '#6cf2a2';
          ctx.lineWidth = 1.4 * c.scale;
          ctx.stroke();
          ctx.restore();
        }
        continue;
      }

      const u = Math.min(1, elapsed / tile.riseMs);
      const growth = u >= 1 ? 1 : easeOutBack(u);
      // 1. 真实 3D 松林/灌木从地面拔地而起！
      paintTileTrees(tile.x, tile.y, growth);

      // 2. 破土瞬间的翠绿光环与飞扬叶屑
      if (u < 0.85) {
        const fade = 1 - u / 0.85;
        const c = proj.projectCell(tile.x, tile.y, 0.6);
        const s = c.scale;
        ctx.save();
        ctx.globalAlpha = fade * 0.7;
        ctx.beginPath();
        ctx.ellipse(c.x, c.y, (5 + u * 11) * s, (2.6 + u * 5.6) * s, 0, 0, Math.PI * 2);
        ctx.strokeStyle = '#82ffb2';
        ctx.lineWidth = 1.2 * s;
        ctx.stroke();

        const seed = tileHash(tile.x, tile.y);
        for (let k = 0; k < 4; k++) {
          const ang = ((seed + k * 97) % 360) * (Math.PI / 180) + u * 1.4;
          const rx = Math.cos(ang) * (4 + u * 9) * s;
          const ry = -u * (12 + (k % 2) * 6) * s + Math.sin(ang) * 2.4 * s;
          ctx.fillStyle = k % 2 === 0 ? '#8cffad' : '#e4ffaa';
          ctx.beginPath();
          ctx.ellipse(c.x + rx, c.y + ry, 1.6 * s, 0.9 * s, ang, 0, Math.PI * 2);
          ctx.fill();
        }
        ctx.restore();
      }
    }
  }

  function paintOverUnits(ctx: CanvasRenderingContext2D, nowMs: number, proj: TileProjector): void {
    prune(nowMs);
    for (const fx of activeFx) {
      if (nowMs < fx.startMs) continue;
      const t = (nowMs - fx.startMs) / fx.durationMs;
      if (t >= 1) continue;

      if (fx.kind === 'holy-beam') {
        if (!proj.isVisible(fx.x, fx.y)) continue;
        const c = proj.projectCell(fx.x, fx.y, 0.5);
        const s = c.scale;
        const env = t < 0.16 ? t / 0.16 : 1 - (t - 0.16) / 0.84;
        const beamW = (fx.grand ? 13.5 : 9.2) * (0.85 + 0.25 * Math.sin(t * Math.PI)) * s;
        const beamH = (fx.grand ? 64 : 42) * s;

        ctx.save();
        // 1. 自天而降的温暖圣光光柱
        const grad = ctx.createLinearGradient(c.x, c.y - beamH, c.x, c.y + 4 * s);
        grad.addColorStop(0, 'rgba(255, 250, 210, 0)');
        grad.addColorStop(0.45, fx.grand ? 'rgba(255, 236, 138, 0.52)' : 'rgba(255, 240, 168, 0.34)');
        grad.addColorStop(0.88, fx.grand ? 'rgba(255, 248, 200, 0.72)' : 'rgba(255, 248, 212, 0.48)');
        grad.addColorStop(1, 'rgba(255, 244, 180, 0)');
        ctx.globalAlpha = env;
        ctx.fillStyle = grad;
        ctx.beginPath();
        ctx.moveTo(c.x - beamW * 0.62, c.y - beamH);
        ctx.lineTo(c.x + beamW * 0.62, c.y - beamH);
        ctx.lineTo(c.x + beamW, c.y + 2 * s);
        ctx.lineTo(c.x - beamW, c.y + 2 * s);
        ctx.closePath();
        ctx.fill();

        // 2. 中央细亮圣光核心线
        ctx.globalAlpha = env * (fx.grand ? 0.8 : 0.5);
        ctx.fillStyle = '#fffbe0';
        ctx.fillRect(c.x - beamW * 0.18, c.y - beamH * 0.88, beamW * 0.36, beamH * 0.88);

        // 3. 脚下金色圣域光圈
        ctx.globalAlpha = env * 0.85;
        ctx.beginPath();
        ctx.ellipse(c.x, c.y, (8.5 + t * 5.5) * s, (4.2 + t * 2.8) * s, 0, 0, Math.PI * 2);
        ctx.strokeStyle = '#ffea80';
        ctx.lineWidth = (fx.grand ? 1.8 : 1.2) * s;
        ctx.stroke();

        // 4. 环绕角色缓缓升起的圣光微粒与金色十字星芒
        const count = fx.grand ? 7 : 4;
        for (let i = 0; i < count; i++) {
          const local = (t * 1.25 + i / count) % 1;
          const ang = i * 1.7 + t * 2.6;
          const mx = c.x + Math.cos(ang) * (5.5 + (i % 3) * 2.4) * s;
          const my = c.y - (2 + local * (fx.grand ? 32 : 22)) * s;
          const alpha = Math.sin(local * Math.PI) * env;
          ctx.globalAlpha = alpha;
          ctx.fillStyle = i % 2 === 0 ? '#fffbe6' : '#ffe066';
          if (i % 3 === 0) {
            // 迷你圣光十字星
            const sz = 2.2 * s;
            ctx.fillRect(mx - sz * 0.25, my - sz, sz * 0.5, sz * 2);
            ctx.fillRect(mx - sz, my - sz * 0.25, sz * 2, sz * 0.5);
          } else {
            ctx.beginPath();
            ctx.arc(mx, my, 1.3 * s, 0, Math.PI * 2);
            ctx.fill();
          }
        }
        ctx.restore();
      } else if (fx.kind === 'ring-wave' && fx.pillar) {
        if (!proj.isVisible(fx.x, fx.y)) continue;
        const c = proj.projectCell(fx.x, fx.y, 0.5);
        const s = c.scale;
        const env = t < 0.14 ? t / 0.14 : Math.max(0, 1 - (t - 0.14) / 0.65);
        if (env <= 0) continue;
        const h = 56 * s;
        const w = 11 * (1.15 - t * 0.4) * s;
        ctx.save();
        ctx.globalAlpha = env * 0.55;
        const grad = ctx.createLinearGradient(c.x, c.y - h, c.x, c.y);
        grad.addColorStop(0, 'rgba(255,255,255,0)');
        grad.addColorStop(0.55, fx.color);
        grad.addColorStop(1, fx.secondary ?? fx.color);
        ctx.fillStyle = grad;
        ctx.fillRect(c.x - w * 0.5, c.y - h, w, h);
        ctx.restore();
      } else if (fx.kind === 'meteor-egg') {
        if (!proj.isVisible(fx.x, fx.y)) continue;
        const c = proj.projectCell(fx.x, fx.y, 0.5);
        const s = c.scale;
        const elapsed = nowMs - fx.startMs;
        if (elapsed < fx.fallMs) {
          // 陨星从斜上方天际拖尾砸下！
          const u = elapsed / fx.fallMs;
          const ease = u * u;
          const sx = c.x - 42 * s * (1 - ease);
          const sy = c.y - 98 * s * (1 - ease);
          ctx.save();
          // 炽烈暗紫尾焰
          const tail = ctx.createLinearGradient(sx, sy, sx - 20 * s, sy - 46 * s);
          tail.addColorStop(0, 'rgba(232, 132, 255, 0.92)');
          tail.addColorStop(0.5, 'rgba(130, 42, 180, 0.55)');
          tail.addColorStop(1, 'rgba(50, 12, 82, 0)');
          ctx.strokeStyle = tail;
          ctx.lineWidth = 7.5 * s;
          ctx.lineCap = 'round';
          ctx.beginPath();
          ctx.moveTo(sx, sy);
          ctx.lineTo(sx - 20 * s, sy - 46 * s);
          ctx.stroke();

          ctx.fillStyle = '#fae6ff';
          ctx.beginPath();
          ctx.arc(sx, sy, 5.2 * s, 0, Math.PI * 2);
          ctx.fill();
          ctx.strokeStyle = '#d45eff';
          ctx.lineWidth = 2.0 * s;
          ctx.stroke();
          ctx.restore();
        } else {
          // 砸地暗焰冲击闪爆
          const u = (elapsed - fx.fallMs) / (fx.durationMs - fx.fallMs);
          const fade = 1 - u;
          ctx.save();
          ctx.globalAlpha = fade * 0.85;
          const r = (8 + easeOutCubic(u) * 26) * s;
          const boom = ctx.createRadialGradient(c.x, c.y - 4 * s, 1, c.x, c.y - 4 * s, r);
          boom.addColorStop(0, 'rgba(255, 232, 255, 0.95)');
          boom.addColorStop(0.4, 'rgba(210, 92, 255, 0.65)');
          boom.addColorStop(1, 'rgba(72, 18, 110, 0)');
          ctx.fillStyle = boom;
          ctx.beginPath();
          ctx.arc(c.x, c.y - 4 * s, r, 0, Math.PI * 2);
          ctx.fill();
          ctx.restore();
        }
      } else if (fx.kind === 'projectile-arc') {
        if (!proj.isVisible(fx.fromX, fx.fromY) && !proj.isVisible(fx.toX, fx.toY)) continue;
        const a = proj.projectCell(fx.fromX, fx.fromY, 12);
        const b = proj.projectCell(fx.toX, fx.toY, 10);
        const s = (a.scale + b.scale) * 0.5;
        const px = a.x + (b.x - a.x) * t;
        const py = a.y + (b.y - a.y) * t - Math.sin(t * Math.PI) * 22 * s;
        ctx.save();
        if (fx.style === 'axe') {
          // 矮人王巨型回旋符文黄金战斧：先画弧形金焰拖尾轨迹，再画高速双刃大斧！
          ctx.save();
          ctx.globalAlpha = Math.sin(t * Math.PI) * 0.72;
          const trailGrad = ctx.createLinearGradient(a.x, a.y, px, py);
          trailGrad.addColorStop(0, 'rgba(255, 168, 36, 0)');
          trailGrad.addColorStop(0.6, 'rgba(255, 206, 72, 0.55)');
          trailGrad.addColorStop(1, 'rgba(255, 248, 186, 0.92)');
          ctx.strokeStyle = trailGrad;
          ctx.lineWidth = 4.2 * s;
          ctx.lineCap = 'round';
          ctx.beginPath();
          ctx.moveTo(a.x, a.y);
          ctx.quadraticCurveTo((a.x + px) * 0.5, (a.y + py) * 0.5 - 14 * s * t, px, py);
          ctx.stroke();
          ctx.restore();

          ctx.translate(px, py);
          ctx.rotate(t * Math.PI * 7.5);
          // 旋转金芒外晕
          const glow = ctx.createRadialGradient(0, 0, 1, 0, 0, 11 * s);
          glow.addColorStop(0, 'rgba(255, 250, 204, 0.85)');
          glow.addColorStop(0.55, 'rgba(255, 190, 48, 0.42)');
          glow.addColorStop(1, 'rgba(255, 140, 20, 0)');
          ctx.fillStyle = glow;
          ctx.beginPath();
          ctx.arc(0, 0, 11 * s, 0, Math.PI * 2);
          ctx.fill();
          // 粗壮矮人战斧木铁长柄
          ctx.strokeStyle = '#3d2410';
          ctx.lineWidth = 2.6 * s;
          ctx.beginPath();
          ctx.moveTo(-6.2 * s, 0);
          ctx.lineTo(6.2 * s, 0);
          ctx.stroke();
          // 双面月牙鎏金符文巨斧刃
          ctx.fillStyle = fx.color;
          ctx.strokeStyle = '#fff9d6';
          ctx.lineWidth = 1.0 * s;
          ctx.beginPath();
          ctx.arc(3.8 * s, 0, 5.4 * s, -1.18, 1.18);
          ctx.lineTo(2.4 * s, 0);
          ctx.closePath();
          ctx.fill();
          ctx.stroke();
          ctx.beginPath();
          ctx.arc(-3.8 * s, 0, 4.6 * s, Math.PI - 1.1, Math.PI + 1.1);
          ctx.lineTo(-2.2 * s, 0);
          ctx.closePath();
          ctx.fill();
          ctx.stroke();
        } else if (fx.style === 'soul') {
          ctx.globalAlpha = Math.sin(t * Math.PI);
          ctx.strokeStyle = fx.color;
          ctx.lineWidth = 2.6 * s;
          ctx.beginPath();
          ctx.moveTo(a.x, a.y);
          ctx.quadraticCurveTo((a.x + b.x) * 0.5, Math.min(a.y, b.y) - 20 * s, b.x, b.y);
          ctx.stroke();
          ctx.fillStyle = '#e8fff9';
          ctx.beginPath();
          ctx.arc(px, py, 3.6 * s, 0, Math.PI * 2);
          ctx.fill();
        } else {
          // 史莱姆裂殖/聚合弹跳凝胶球
          ctx.globalAlpha = 0.9;
          ctx.fillStyle = fx.color;
          ctx.beginPath();
          ctx.ellipse(px, py, 4.4 * s, 3.2 * s, 0, 0, Math.PI * 2);
          ctx.fill();
          ctx.fillStyle = '#d4ffe0';
          ctx.beginPath();
          ctx.arc(px - 1.2 * s, py - 1 * s, 1.3 * s, 0, Math.PI * 2);
          ctx.fill();
        }
        ctx.restore();
      } else if (fx.kind === 'war-roar') {
        // 兽人酋长「战吼」：前景多层轰鸣猩红战波声浪 + 战意冲霄光柱 + 狂怒火星！
        if (!proj.isVisible(fx.x, fx.y)) continue;
        const c = proj.projectCell(fx.x, fx.y, 8);
        const s = c.scale;
        ctx.save();
        // 1. 酋长上方冲霄猩红战意光柱（前 60% 剧烈爆发）
        if (t < 0.65) {
          const pu = t / 0.65;
          const pEnv = pu < 0.2 ? pu / 0.2 : 1 - (pu - 0.2) / 0.8;
          const pw = (16 + pu * 12) * s;
          const ph = 52 * s;
          const grad = ctx.createLinearGradient(c.x, c.y - ph, c.x, c.y + 6 * s);
          grad.addColorStop(0, 'rgba(255, 88, 36, 0)');
          grad.addColorStop(0.55, 'rgba(255, 66, 32, 0.52)');
          grad.addColorStop(1, 'rgba(255, 196, 82, 0.72)');
          ctx.globalAlpha = pEnv;
          ctx.fillStyle = grad;
          ctx.fillRect(c.x - pw * 0.5, c.y - ph, pw, ph);
        }
        // 2. 三重错峰扩散的强辨识度猩红战吼声浪环（直接画在兵模前景，绝不被遮挡！）
        for (let k = 0; k < 3; k++) {
          const lt = (t - k * 0.14) / 0.72;
          if (lt <= 0 || lt >= 1) continue;
          const e = easeOutCubic(lt);
          const fade = lt < 0.14 ? lt / 0.14 : 1 - (lt - 0.14) / 0.86;
          const rx = (0.45 + e * 2.85) * proj.tilePx * s;
          const ry = rx * 0.52;
          ctx.globalAlpha = fade * (0.9 - k * 0.14);
          ctx.strokeStyle = k === 0 ? '#ff3824' : k === 1 ? '#ff8b28' : '#ffe378';
          ctx.lineWidth = (3.8 - e * 2.0) * s;
          ctx.beginPath();
          ctx.ellipse(c.x, c.y, rx, ry, 0, 0, Math.PI * 2);
          ctx.stroke();

          // 外缘尖锐声波冲击齿（突出野蛮轰鸣的战吼质感）
          ctx.globalAlpha = fade * 0.75;
          ctx.strokeStyle = '#ffdf78';
          ctx.lineWidth = 1.6 * s;
          for (let j = 0; j < 8; j++) {
            const ang = (j / 8) * Math.PI * 2 + k * 0.4;
            const x0 = c.x + Math.cos(ang) * rx * 0.92;
            const y0 = c.y + Math.sin(ang) * ry * 0.92;
            const x1 = c.x + Math.cos(ang) * (rx + 7.5 * s);
            const y1 = c.y + Math.sin(ang) * (ry + 4.0 * s);
            ctx.beginPath();
            ctx.moveTo(x0, y0);
            ctx.lineTo(x1, y1);
            ctx.stroke();
          }
        }
        ctx.restore();
      } else if (fx.kind === 'phoenix-rebirth') {
        // 不死鸟「浴火重生」：通天炽金烈焰柱 + 遮天蔽日巨型火焰凤翼虚影舒展 + 螺旋金焰余烬！
        if (!proj.isVisible(fx.x, fx.y)) continue;
        const c = proj.projectCell(fx.x, fx.y, 4);
        const s = c.scale;
        const env = t < 0.14 ? t / 0.14 : 1 - (t - 0.14) / 0.86;
        ctx.save();
        // 1. 通天炽白-金红烈焰柱
        const beamW = (18 + Math.sin(t * Math.PI) * 10) * s;
        const beamH = 82 * s;
        const grad = ctx.createLinearGradient(c.x, c.y - beamH, c.x, c.y + 6 * s);
        grad.addColorStop(0, 'rgba(255, 120, 20, 0)');
        grad.addColorStop(0.35, 'rgba(255, 86, 18, 0.58)');
        grad.addColorStop(0.78, 'rgba(255, 210, 64, 0.84)');
        grad.addColorStop(1, 'rgba(255, 252, 212, 0.92)');
        ctx.globalAlpha = env * 0.92;
        ctx.fillStyle = grad;
        ctx.beginPath();
        ctx.moveTo(c.x - beamW * 0.52, c.y - beamH);
        ctx.lineTo(c.x + beamW * 0.52, c.y - beamH);
        ctx.lineTo(c.x + beamW * 0.92, c.y + 4 * s);
        ctx.lineTo(c.x - beamW * 0.92, c.y + 4 * s);
        ctx.closePath();
        ctx.fill();

        // 中央纯白金太阳核心柱
        ctx.globalAlpha = env * 0.88;
        ctx.fillStyle = '#fffce0';
        ctx.fillRect(c.x - beamW * 0.2, c.y - beamH * 0.88, beamW * 0.4, beamH * 0.88);

        // 2. 巨型圣焰凤凰双翼虚影从中心轰然向两侧展翅冲天！
        const spread = easeOutBack(Math.min(1, t / 0.48));
        const wingFade = t < 0.12 ? t / 0.12 : Math.max(0, 1 - (t - 0.28) / 0.72);
        if (wingFade > 0.01) {
          const cy = c.y - (16 + easeOutCubic(t) * 14) * s;
          for (const side of [-1, 1] as const) {
            ctx.save();
            ctx.globalAlpha = wingFade * 0.86;
            const span = 38 * spread * s;
            const lift = 28 * spread * s;
            const wg = ctx.createLinearGradient(c.x, cy, c.x + side * span, cy - lift);
            wg.addColorStop(0, '#fffce0');
            wg.addColorStop(0.45, '#ffbe2e');
            wg.addColorStop(0.85, '#ff4810');
            wg.addColorStop(1, 'rgba(220, 20, 0, 0.15)');
            ctx.fillStyle = wg;
            ctx.beginPath();
            ctx.moveTo(c.x + side * 2 * s, cy + 2 * s);
            ctx.quadraticCurveTo(c.x + side * span * 0.45, cy - lift * 0.95, c.x + side * span, cy - lift);
            ctx.lineTo(c.x + side * span * 0.82, cy - lift * 0.42);
            ctx.lineTo(c.x + side * span * 0.92, cy - lift * 0.3);
            ctx.lineTo(c.x + side * span * 0.62, cy - lift * 0.05);
            ctx.lineTo(c.x + side * span * 0.72, cy + 2 * s);
            ctx.quadraticCurveTo(c.x + side * span * 0.32, cy + 7 * s, c.x + side * 2 * s, cy + 5 * s);
            ctx.closePath();
            ctx.fill();
            ctx.strokeStyle = '#fff9c4';
            ctx.lineWidth = 1.1 * s;
            ctx.stroke();
            ctx.restore();
          }
        }

        // 3. 螺旋盘升的浴火金焰余烬
        for (let i = 0; i < 12; i++) {
          const local = (t * 1.4 + i / 12) % 1;
          const ang = i * 1.15 + t * 6.5;
          const rad = (7 + (1 - local * 0.4) * 14) * s;
          const ex = c.x + Math.cos(ang) * rad;
          const ey = c.y - local * 54 * s;
          ctx.globalAlpha = Math.sin(local * Math.PI) * env;
          ctx.fillStyle = i % 3 === 0 ? '#ffffff' : i % 2 === 0 ? '#ffdf5e' : '#ff6812';
          ctx.beginPath();
          ctx.arc(ex, ey, (1.9 - local * 0.7) * s, 0, Math.PI * 2);
          ctx.fill();
        }
        ctx.restore();
      } else if (fx.kind === 'flame-dive-trail') {
        // 不死鸟「烈焰俯冲」飞行轨迹上的炽烈火焰彗星尾焰！
        if (!proj.isVisible(fx.fromX, fx.fromY) && !proj.isVisible(fx.toX, fx.toY)) continue;
        const a = proj.projectCell(fx.fromX, fx.fromY, 12);
        const b = proj.projectCell(fx.toX, fx.toY, 12);
        const s = (a.scale + b.scale) * 0.5;
        const fade = t < 0.15 ? t / 0.15 : 1 - (t - 0.15) / 0.85;
        ctx.save();
        const grad = ctx.createLinearGradient(a.x, a.y, b.x, b.y);
        grad.addColorStop(0, 'rgba(255, 62, 12, 0)');
        grad.addColorStop(0.5, 'rgba(255, 118, 18, 0.78)');
        grad.addColorStop(1, 'rgba(255, 250, 190, 0.96)');
        ctx.globalAlpha = fade * 0.9;
        ctx.strokeStyle = grad;
        ctx.lineWidth = (12 - t * 6) * s;
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.moveTo(a.x, a.y);
        ctx.lineTo(b.x, b.y);
        ctx.stroke();

        // 炽白中心核心焰线
        ctx.globalAlpha = fade * 0.82;
        ctx.strokeStyle = '#fff9cc';
        ctx.lineWidth = (4.2 - t * 2.2) * s;
        ctx.beginPath();
        ctx.moveTo(a.x + (b.x - a.x) * 0.2, a.y + (b.y - a.y) * 0.2);
        ctx.lineTo(b.x, b.y);
        ctx.stroke();

        // 沿途散落的灼热火星
        for (let i = 0; i < 8; i++) {
          const frac = i / 7;
          const jitter = Math.sin(i * 2.7 + t * 5.0) * 6.5 * s;
          const ex = a.x + (b.x - a.x) * frac + jitter * 0.5;
          const ey = a.y + (b.y - a.y) * frac - t * 14 * s + jitter * 0.4;
          ctx.globalAlpha = fade * 0.9;
          ctx.fillStyle = i % 2 === 0 ? '#fff6a6' : '#ff6c12';
          ctx.beginPath();
          ctx.arc(ex, ey, (2.2 - t * 1.1) * s, 0, Math.PI * 2);
          ctx.fill();
        }
        ctx.restore();
      } else if (fx.kind === 'tether-zip') {
        if (!proj.isVisible(fx.fromX, fx.fromY) && !proj.isVisible(fx.toX, fx.toY)) continue;
        const a = proj.projectCell(fx.fromX, fx.fromY, fx.style === 'drone-launch' ? 14 : 10);
        const b = proj.projectCell(fx.toX, fx.toY, fx.style === 'drone-launch' ? 12 : 10);
        const s = (a.scale + b.scale) * 0.5;
        const fade = t < 0.15 ? t / 0.15 : 1 - (t - 0.15) / 0.85;
        ctx.save();
        if (fx.style === 'grapnel') {
          // 弹射钩索：高速伸出的绷紧钢缆 + 警示黄锚钩闪光
          const head = Math.min(1, t * 2.6);
          const ex = a.x + (b.x - a.x) * head;
          const ey = a.y + (b.y - a.y) * head;
          ctx.globalAlpha = fade * 0.92;
          ctx.strokeStyle = fx.accent;
          ctx.lineWidth = 2.6 * s;
          ctx.lineCap = 'round';
          ctx.beginPath();
          ctx.moveTo(a.x, a.y);
          ctx.lineTo(ex, ey);
          ctx.stroke();
          ctx.strokeStyle = fx.color;
          ctx.lineWidth = 1.2 * s;
          ctx.stroke();
          ctx.fillStyle = fx.color;
          ctx.beginPath();
          ctx.arc(ex, ey, 3.0 * s, 0, Math.PI * 2);
          ctx.fill();
        } else if (fx.style === 'phase') {
          // 相位穿越：三道交错紫青量子跃迁流光束！
          ctx.globalCompositeOperation = 'lighter';
          for (const offset of [-4, 0, 4]) {
            ctx.globalAlpha = fade * (offset === 0 ? 0.95 : 0.58);
            ctx.strokeStyle = offset === 0 ? fx.accent : fx.color;
            ctx.lineWidth = (offset === 0 ? 3.8 : 1.9) * (1 - t * 0.45) * s;
            ctx.lineCap = 'round';
            ctx.beginPath();
            ctx.moveTo(a.x, a.y + offset * s);
            ctx.lineTo(b.x, b.y + offset * s);
            ctx.stroke();
          }
        } else {
          // 无人机弹射 / 布雷发射抛物光弧
          const px = a.x + (b.x - a.x) * t;
          const py = a.y + (b.y - a.y) * t - Math.sin(t * Math.PI) * 18 * s;
          ctx.globalAlpha = fade * 0.88;
          ctx.strokeStyle = fx.color;
          ctx.lineWidth = 2.4 * s;
          ctx.lineCap = 'round';
          ctx.beginPath();
          ctx.moveTo(a.x, a.y);
          ctx.quadraticCurveTo((a.x + b.x) * 0.5, Math.min(a.y, b.y) - 18 * s, px, py);
          ctx.stroke();
          ctx.fillStyle = fx.accent;
          ctx.beginPath();
          ctx.arc(px, py, 2.8 * s, 0, Math.PI * 2);
          ctx.fill();
        }
        ctx.restore();
      } else if (fx.kind === 'shield-dome') {
        // 整备臂 / 护盾投影器 / 模块装配：六边形科幻能量穹顶 + 垂直扫描光环
        if (!proj.isVisible(fx.x, fx.y)) continue;
        const c = proj.projectCell(fx.x, fx.y, 6);
        const s = c.scale;
        const env = t < 0.16 ? t / 0.16 : 1 - (t - 0.16) / 0.84;
        const r = (10 + easeOutCubic(Math.min(1, t * 1.6)) * 6.5) * s;
        ctx.save();
        ctx.globalCompositeOperation = 'lighter';
        // 半透明穹顶辉光
        const domeG = ctx.createRadialGradient(c.x, c.y - 4 * s, r * 0.15, c.x, c.y - 2 * s, r);
        domeG.addColorStop(0, 'rgba(255,255,255,0)');
        domeG.addColorStop(0.68, fx.color + '44');
        domeG.addColorStop(1, fx.color + '00');
        ctx.globalAlpha = env * 0.9;
        ctx.fillStyle = domeG;
        ctx.beginPath();
        ctx.arc(c.x, c.y - 3 * s, r, 0, Math.PI * 2);
        ctx.fill();
        // 六边形科技力场框
        ctx.strokeStyle = fx.color;
        ctx.lineWidth = 1.6 * s;
        ctx.beginPath();
        for (let i = 0; i < 6; i++) {
          const ang = (i * Math.PI) / 3 - Math.PI / 6 + t * 0.45;
          const hx = c.x + Math.cos(ang) * r * 0.86;
          const hy = c.y - 3 * s + Math.sin(ang) * r * 0.72;
          if (i === 0) ctx.moveTo(hx, hy);
          else ctx.lineTo(hx, hy);
        }
        ctx.closePath();
        ctx.stroke();
        // 自下而上的扫描光环
        const scanY = c.y + 4 * s - easeOutCubic(t) * 26 * s;
        ctx.globalAlpha = env * 0.85;
        ctx.strokeStyle = fx.accent;
        ctx.lineWidth = 1.8 * s;
        ctx.beginPath();
        ctx.ellipse(c.x, scanY, r * 0.82, r * 0.32, 0, 0, Math.PI * 2);
        ctx.stroke();
        ctx.restore();
      } else if (fx.kind === 'orbital-lance') {
        if (!proj.isVisible(fx.x, fx.y)) continue;
        const c = proj.projectCell(fx.x, fx.y, 1);
        const s = c.scale;
        ctx.save();
        ctx.globalCompositeOperation = 'lighter';
        if (fx.mode === 'lock') {
          // 轨道打击锁定标定：高空细锐红色激光标定线 + 旋转 3×3 轨道十字瞄准框
          const env = t < 0.14 ? t / 0.14 : 1 - (t - 0.14) / 0.86;
          const beamH = 120 * s;
          ctx.globalAlpha = env * 0.88;
          ctx.strokeStyle = '#ff4d42';
          ctx.lineWidth = 2.4 * s;
          ctx.beginPath();
          ctx.moveTo(c.x, c.y - beamH);
          ctx.lineTo(c.x, c.y);
          ctx.stroke();
          ctx.strokeStyle = '#ffe588';
          ctx.lineWidth = 0.9 * s;
          ctx.stroke();
          const rad = (0.55 + (1 - easeOutCubic(Math.min(1, t * 1.4))) * 1.35) * proj.tilePx * s;
          ctx.strokeStyle = '#ff5c48';
          ctx.lineWidth = 1.9 * s;
          ctx.beginPath();
          ctx.ellipse(c.x, c.y, rad, rad * 0.52, 0, 0, Math.PI * 2);
          ctx.stroke();
          for (let i = 0; i < 4; i++) {
            const ang = (i * Math.PI) / 2 + t * 2.2;
            ctx.beginPath();
            ctx.moveTo(c.x + Math.cos(ang) * rad * 0.65, c.y + Math.sin(ang) * rad * 0.34);
            ctx.lineTo(c.x + Math.cos(ang) * rad * 1.15, c.y + Math.sin(ang) * rad * 0.6);
            ctx.stroke();
          }
        } else {
          // 天基聚变轨道光矛落地轰击：通天炽白-青蓝巨型激光天柱 + 焦灼地爆耀斑！
          const impactU = Math.min(1, t / 0.12);
          const env = t < 0.12 ? impactU : Math.max(0, 1 - (t - 0.12) / 0.88);
          const beamH = 165 * s;
          const beamW = (24 + Math.sin(Math.min(1, t * 2.2) * Math.PI) * 14) * s * (0.45 + 0.55 * env);
          const topY = c.y - beamH;
          const botY = c.y - (1 - impactU) * beamH;
          const grad = ctx.createLinearGradient(c.x - beamW, c.y, c.x + beamW, c.y);
          grad.addColorStop(0, 'rgba(59, 240, 255, 0)');
          grad.addColorStop(0.28, 'rgba(59, 240, 255, 0.72)');
          grad.addColorStop(0.5, 'rgba(255, 255, 255, 0.98)');
          grad.addColorStop(0.72, 'rgba(59, 240, 255, 0.72)');
          grad.addColorStop(1, 'rgba(59, 240, 255, 0)');
          ctx.globalAlpha = env * 0.96;
          ctx.fillStyle = grad;
          ctx.fillRect(c.x - beamW, topY, beamW * 2, botY - topY + 4 * s);
          if (impactU >= 0.95) {
            const flashR = (16 + easeOutCubic(t) * 44) * s;
            const fg = ctx.createRadialGradient(c.x, c.y, 2, c.x, c.y, flashR);
            fg.addColorStop(0, 'rgba(255, 255, 240, 0.98)');
            fg.addColorStop(0.35, 'rgba(82, 244, 255, 0.72)');
            fg.addColorStop(0.7, 'rgba(255, 206, 86, 0.34)');
            fg.addColorStop(1, 'rgba(59, 240, 255, 0)');
            ctx.fillStyle = fg;
            ctx.beginPath();
            ctx.ellipse(c.x, c.y, flashR, flashR * 0.56, 0, 0, Math.PI * 2);
            ctx.fill();
          }
        }
        ctx.restore();
      } else if (fx.kind === 'abyss-whisper') {
        // 克苏鲁「深渊低语」上层演出：精神畸变声波弧 + 5 格破土扭曲深渊触手 + 受混乱单位邪瞳低语闪光！
        const env = t < 0.14 ? t / 0.14 : t > 0.74 ? (1 - t) / 0.26 : 1;

        // 1. 从克苏鲁头颅旧印向目标十字中心涌出的 4 道扭曲精神低语波纹
        if (
          fx.fromX !== undefined &&
          fx.fromY !== undefined &&
          (fx.fromX !== fx.x || fx.fromY !== fx.y) &&
          t < 0.62 &&
          proj.isVisible(fx.x, fx.y)
        ) {
          const a = proj.projectCell(fx.fromX, fx.fromY, 18);
          const b = proj.projectCell(fx.x, fx.y, 10);
          const dx = b.x - a.x;
          const dy = b.y - a.y;
          const ang = Math.atan2(dy, dx);
          const s = (a.scale + b.scale) * 0.5;
          ctx.save();
          ctx.globalCompositeOperation = 'lighter';
          for (let i = 0; i < 4; i++) {
            const u = (t / 0.56) * 1.15 - i * 0.15;
            if (u <= 0 || u >= 1) continue;
            const px = a.x + dx * u;
            const py = a.y + dy * u - Math.sin(u * Math.PI) * 12 * s;
            const rad = (7 + u * 16) * s;
            ctx.globalAlpha = Math.sin(u * Math.PI) * 0.85;
            ctx.strokeStyle = i % 2 === 0 ? '#4effc4' : '#b478ff';
            ctx.lineWidth = (2.6 - u * 1.2) * s;
            ctx.lineCap = 'round';
            ctx.beginPath();
            ctx.arc(px, py, rad, ang - 0.82, ang + 0.82);
            ctx.stroke();
          }
          ctx.restore();
        }

        // 2. 十字 5 格破土而出的深渊扭动触手（每格 3 条带荧光吸盘的卷曲触须！）
        for (const cell of fx.cells) {
          if (!proj.isVisible(cell.x, cell.y)) continue;
          const isCenter = cell.x === fx.x && cell.y === fx.y;
          const c = proj.projectCell(cell.x, cell.y, 0.8);
          const s = c.scale;
          const delay = isCenter ? 0.04 : 0.11;
          const lt = (t - delay) / (1 - delay);
          if (lt <= 0 || lt >= 1) continue;
          const rise = lt < 0.24 ? easeOutBack(lt / 0.24) : lt > 0.72 ? Math.max(0, 1 - (lt - 0.72) / 0.28) : 1;
          const seed = tileHash(cell.x, cell.y);

          ctx.save();
          const tentacleCount = isCenter ? 4 : 3;
          for (let i = 0; i < tentacleCount; i++) {
            const baseAng = (i / tentacleCount) * Math.PI * 2 + (seed % 7) * 0.45;
            const ox = c.x + Math.cos(baseAng) * (isCenter ? 9 : 7) * s;
            const oy = c.y + Math.sin(baseAng) * (isCenter ? 4.8 : 3.8) * s;
            const h = (isCenter ? 26 : 19) * rise * s;
            const sway1 = Math.sin(lt * 10.5 + i * 2.1 + seed) * 6.5 * s;
            const sway2 = Math.cos(lt * 8.2 + i * 1.7 + seed) * 8.5 * s;
            const tipX = ox + Math.cos(baseAng) * 5 * s + sway2;
            const tipY = oy - h;

            ctx.globalAlpha = Math.min(1, rise * 1.2) * 0.92;
            ctx.lineCap = 'round';
            // 墨黑外边
            ctx.strokeStyle = '#0c1c24';
            ctx.lineWidth = (isCenter ? 4.2 : 3.3) * s;
            ctx.beginPath();
            ctx.moveTo(ox, oy);
            ctx.bezierCurveTo(ox + sway1 * 0.5, oy - h * 0.35, ox + sway1, oy - h * 0.75, tipX, tipY);
            ctx.stroke();
            // 深渊青绿躯体
            ctx.strokeStyle = i % 2 === 0 ? '#247a6e' : '#4a3578';
            ctx.lineWidth = (isCenter ? 2.6 : 2.0) * s;
            ctx.stroke();
            // 萤光碧绿脊纹
            ctx.strokeStyle = i % 2 === 0 ? '#6effcf' : '#c796ff';
            ctx.lineWidth = 0.85 * s;
            ctx.stroke();
          }

          // 中心格腾起的深渊低语虚空瞳孔与光柱
          if (isCenter) {
            const eyeY = c.y - (18 + Math.sin(lt * Math.PI) * 8) * s;
            const open = Math.sin(Math.min(1, lt * 1.25) * Math.PI);
            if (open > 0.05) {
              ctx.globalCompositeOperation = 'lighter';
              ctx.globalAlpha = open * 0.9;
              const eg = ctx.createRadialGradient(c.x, eyeY, 1, c.x, eyeY, 18 * s);
              eg.addColorStop(0, 'rgba(134, 255, 198, 0.85)');
              eg.addColorStop(0.45, 'rgba(148, 92, 255, 0.45)');
              eg.addColorStop(1, 'rgba(30, 120, 110, 0)');
              ctx.fillStyle = eg;
              ctx.beginPath();
              ctx.arc(c.x, eyeY, 18 * s, 0, Math.PI * 2);
              ctx.fill();

              // 不可名状巨瞳剪影
              const ew = 10.5 * s;
              const eh = 4.6 * open * s;
              ctx.globalCompositeOperation = 'source-over';
              ctx.fillStyle = '#0e1922';
              ctx.strokeStyle = '#6effcc';
              ctx.lineWidth = 1.35 * s;
              ctx.beginPath();
              ctx.moveTo(c.x - ew, eyeY);
              ctx.quadraticCurveTo(c.x, eyeY - eh * 1.5, c.x + ew, eyeY);
              ctx.quadraticCurveTo(c.x, eyeY + eh * 1.5, c.x - ew, eyeY);
              ctx.closePath();
              ctx.fill();
              ctx.stroke();
              // 竖直金绿蛇瞳
              ctx.fillStyle = '#d4ff68';
              ctx.beginPath();
              ctx.ellipse(c.x, eyeY, 1.35 * s, Math.max(1.2, eh * 0.92), 0, 0, Math.PI * 2);
              ctx.fill();
            }
          }
          ctx.restore();
        }

        // 3. 每个陷入混乱的目标头顶旋转暗紫螺旋晕环
        for (const p of fx.afflicted) {
          if (!proj.isVisible(p.x, p.y)) continue;
          const c = proj.projectCell(p.x, p.y, 20);
          const s = c.scale;
          ctx.save();
          ctx.globalCompositeOperation = 'lighter';
          ctx.globalAlpha = env * 0.85;
          ctx.strokeStyle = '#c48eff';
          ctx.lineWidth = 1.6 * s;
          ctx.beginPath();
          ctx.ellipse(c.x, c.y, 9.5 * s, 3.6 * s, Math.sin(t * 8) * 0.25, 0, Math.PI * 2);
          ctx.stroke();
          ctx.strokeStyle = '#5effc8';
          ctx.lineWidth = 1.0 * s;
          ctx.beginPath();
          ctx.ellipse(c.x, c.y - 3.2 * s, 6.2 * s, 2.3 * s, -Math.sin(t * 9) * 0.3, 0, Math.PI * 2);
          ctx.stroke();
          ctx.restore();
        }
      } else if (fx.kind === 'burst-motes') {
        if (!proj.isVisible(fx.x, fx.y)) continue;
        const c = proj.projectCell(fx.x, fx.y, fx.style === 'dust' ? 1 : 6);
        const s = c.scale;
        const env = t < 0.2 ? t / 0.2 : 1 - (t - 0.2) / 0.8;
        ctx.save();
        const count = fx.style === 'smoke' || fx.style === 'dust' ? 8 : 6;
        for (let i = 0; i < count; i++) {
          const ang = (i / count) * Math.PI * 2 + t * (fx.style === 'arcane' ? 3.8 : fx.style === 'dust' ? 0.6 : 1.5);
          const dist = (4 + easeOutCubic(t) * (fx.style === 'smoke' ? 14 : fx.style === 'dust' ? 15 : 16)) * s;
          const mx = c.x + Math.cos(ang) * dist;
          const my = c.y + Math.sin(ang) * dist * 0.55 - t * (fx.style === 'smoke' ? 10 : fx.style === 'dust' ? 7 : 18) * s;
          ctx.globalAlpha = env * (fx.style === 'smoke' || fx.style === 'dust' ? 0.72 : 0.88);
          ctx.fillStyle = i % 2 === 0 ? fx.color : fx.accent;
          ctx.beginPath();
          ctx.arc(mx, my, (fx.style === 'smoke' || fx.style === 'dust' ? 3.6 - t * 1.4 : 1.8) * s, 0, Math.PI * 2);
          ctx.fill();
        }
        ctx.restore();
      }
    }
  }

  return {
    capture,
    isActive,
    isUnitHighFps,
    unitSpawnPose,
    hasRisingForest,
    isRisingForestCell,
    consumeStaticRefreshNeeded,
    paintUnderUnits,
    paintRisingForest,
    paintOverUnits,
    clear,
  };
}
