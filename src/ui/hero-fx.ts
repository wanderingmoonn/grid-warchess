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
  style: 'smoke' | 'gold' | 'flame' | 'leaf' | 'arcane';
}

type HeroBoardFx = HolyBeamFx | RingWaveFx | MeteorEggFx | ProjectileArcFx | BurstMotesFx;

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
  const pCh = (prev as unknown as { skillCharges?: Record<string, number> }).skillCharges?.[skillId];
  const cCh = (cur as unknown as { skillCharges?: Record<string, number> }).skillCharges?.[skillId];
  if (typeof pCh === 'number' && typeof cCh === 'number' && cCh < pCh) return true;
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
  capture: (prevView: PlayerView | undefined, nextView: PlayerView, nowMs: number) => void;
  isActive: (nowMs: number) => boolean;
  isUnitHighFps: (unitId: string, nowMs: number) => boolean;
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

  function prune(nowMs: number): void {
    if (activeFx.length > 0) {
      activeFx = activeFx.filter((fx) => nowMs < fx.startMs + fx.durationMs);
    }
    if (highFpsUnits.size > 0) {
      for (const [id, until] of highFpsUnits) {
        if (nowMs >= until) highFpsUnits.delete(id);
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
  }

  function capture(prevView: PlayerView | undefined, nextView: PlayerView, nowMs: number): void {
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

      // 2e. 不死鸟「烈焰俯冲」：炽金烈焰新星与螺旋火羽
      if (u.type === 'phoenix' && (skillTriggered(pu, u, 'dive') || (!pu && next.turn > 1))) {
        activeFx.push({
          kind: 'ring-wave',
          x: u.x,
          y: u.y,
          startMs: nowMs,
          durationMs: 960,
          maxRadiusTiles: 1.9,
          color: '#ff7e1a',
          secondary: '#fff08a',
          pillar: !pu,
        });
        activeFx.push({
          kind: 'burst-motes',
          x: u.x,
          y: u.y,
          startMs: nowMs,
          durationMs: 940,
          color: '#ff8a1f',
          accent: '#fff6a6',
          style: 'flame',
        });
      }

      // 2f. 刺客大师「隐匿」：暗紫影烟爆发散逸
      if (u.type === 'assassin-master' && pu && !((pu.status?.['hero-vanish'] ?? 0) > 0) && (u.status?.['hero-vanish'] ?? 0) > 0) {
        activeFx.push({
          kind: 'burst-motes',
          x: u.x,
          y: u.y,
          startMs: nowMs,
          durationMs: 760,
          color: '#6b3fa0',
          accent: '#c49eff',
          style: 'smoke',
        });
      }

      // 2g. 兽人酋长「战吼」：猩红冲击波 + 新召唤兽人步兵落地尘环
      if (u.type === 'orc-chieftain' && skillTriggered(pu, u, 'war-cry')) {
        activeFx.push({
          kind: 'ring-wave',
          x: u.x,
          y: u.y,
          startMs: nowMs,
          durationMs: 960,
          maxRadiusTiles: 2.5,
          color: '#e84838',
          secondary: '#ffb35c',
        });
        for (const spawned of next.units) {
          if (spawned.type === 'orc-grunt' && spawned.owner === u.owner && !prevUnits.has(spawned.id)) {
            activeFx.push({
              kind: 'burst-motes',
              x: spawned.x,
              y: spawned.y,
              startMs: nowMs + 110,
              durationMs: 720,
              color: '#d97634',
              accent: '#ffd89e',
              style: 'flame',
            });
          }
        }
      }

      // 2h. 矮人王「投斧」：旋转黄金战斧弧线飞向目标并迸发火花
      if (u.type === 'dwarf-king' && skillTriggered(pu, u, 'throw-axe')) {
        let target: { x: number; y: number } | undefined;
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
        if (target) {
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
          activeFx.push({
            kind: 'burst-motes',
            x: target.x,
            y: target.y,
            startMs: nowMs + 340,
            durationMs: 520,
            color: '#ffbe3d',
            accent: '#ffffff',
            style: 'gold',
          });
        }
      }

      // 2i. 暗夜死灵法师「招魂」：幽紫冥绿招魂光束 + 复生法阵
      if (u.type === 'night-necromancer' && skillTriggered(pu, u, 'raise-dead')) {
        const revived = next.units.find((a) => a.owner === u.owner && !prevUnits.has(a.id) && a.id !== u.id);
        if (revived) {
          activeFx.push({
            kind: 'projectile-arc',
            fromX: u.x,
            fromY: u.y,
            toX: revived.x,
            toY: revived.y,
            startMs: nowMs,
            durationMs: 680,
            style: 'soul',
            color: '#5cf7ce',
          });
          activeFx.push({
            kind: 'ring-wave',
            x: revived.x,
            y: revived.y,
            startMs: nowMs + 180,
            durationMs: 920,
            maxRadiusTiles: 1.4,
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
  }

  function isActive(nowMs: number): boolean {
    prune(nowMs);
    return activeFx.length > 0 || risingForestActiveFlag || nowMs < spinEndMs;
  }

  function isUnitHighFps(unitId: string, nowMs: number): boolean {
    const until = highFpsUnits.get(unitId);
    if (until === undefined) return false;
    if (nowMs >= until) {
      highFpsUnits.delete(unitId);
      return false;
    }
    return true;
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
          ctx.translate(px, py);
          ctx.rotate(t * Math.PI * 6);
          ctx.strokeStyle = '#5a3a18';
          ctx.lineWidth = 1.8 * s;
          ctx.beginPath();
          ctx.moveTo(-4 * s, 0);
          ctx.lineTo(4 * s, 0);
          ctx.stroke();
          ctx.fillStyle = fx.color;
          ctx.beginPath();
          ctx.arc(3 * s, 0, 3.8 * s, -1.1, 1.1);
          ctx.fill();
          ctx.strokeStyle = '#fff9d6';
          ctx.lineWidth = 0.8 * s;
          ctx.stroke();
        } else if (fx.style === 'soul') {
          ctx.globalAlpha = Math.sin(t * Math.PI);
          ctx.strokeStyle = fx.color;
          ctx.lineWidth = 2.4 * s;
          ctx.beginPath();
          ctx.moveTo(a.x, a.y);
          ctx.quadraticCurveTo((a.x + b.x) * 0.5, Math.min(a.y, b.y) - 20 * s, b.x, b.y);
          ctx.stroke();
          ctx.fillStyle = '#e8fff9';
          ctx.beginPath();
          ctx.arc(px, py, 3.2 * s, 0, Math.PI * 2);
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
      } else if (fx.kind === 'burst-motes') {
        if (!proj.isVisible(fx.x, fx.y)) continue;
        const c = proj.projectCell(fx.x, fx.y, 6);
        const s = c.scale;
        const env = t < 0.2 ? t / 0.2 : 1 - (t - 0.2) / 0.8;
        ctx.save();
        const count = fx.style === 'smoke' ? 8 : 6;
        for (let i = 0; i < count; i++) {
          const ang = (i / count) * Math.PI * 2 + t * (fx.style === 'arcane' ? 3.8 : 1.5);
          const dist = (4 + easeOutCubic(t) * (fx.style === 'smoke' ? 14 : 16)) * s;
          const mx = c.x + Math.cos(ang) * dist;
          const my = c.y + Math.sin(ang) * dist * 0.55 - t * (fx.style === 'smoke' ? 10 : 18) * s;
          ctx.globalAlpha = env * (fx.style === 'smoke' ? 0.65 : 0.88);
          ctx.fillStyle = i % 2 === 0 ? fx.color : fx.accent;
          ctx.beginPath();
          ctx.arc(mx, my, (fx.style === 'smoke' ? 3.4 - t * 1.4 : 1.8) * s, 0, Math.PI * 2);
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
    hasRisingForest,
    isRisingForestCell,
    consumeStaticRefreshNeeded,
    paintUnderUnits,
    paintRisingForest,
    paintOverUnits,
    clear,
  };
}
