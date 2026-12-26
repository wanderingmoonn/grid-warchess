/**
 * 时代 7 / 时代 8 装甲模块动态挂件绘制库。
 *
 * 设计口径：
 * - 每台装甲素体提供标准化局部挂点（`ArmorHardpoints`，面向右 `+x` 局部坐标系）；
 * - 按五层遮挡顺序挂载：**底盘改造(Under)** → **素体核心(Frame)** → **外挂装甲(Plates)** →
 *   **武器硬点(Weapons: main + sub)** → **系统与设备(Systems & Devices)**；
 * - 裸素体会在空置的主武器/副武器挂点显露清晰机械导轨接口；
 * - 断电模块（`opts.offlineModules?.has(id)`）保留物理挂件，但能量灯、喷焰、护盾弧自动熄灭。
 */

import { MODULES } from '../core/armor.ts';
import type { AngledUnitPaintOpts, TeamClothPalette } from './angled-units.ts';

export interface Hardpoint2D {
  readonly x: number;
  readonly y: number;
  readonly scale?: number;
}

export interface ArmorHardpoints {
  readonly era: 'e7' | 'e8';
  readonly chassis: 'hover' | 'tracked' | 'walker' | 'quad';
  /** 车体/机身包络中心与半径（用于护盾弧、外挂甲块、反应装甲与裙板适配） */
  readonly hull: { readonly cx: number; readonly cy: number; readonly rx: number; readonly ry: number };
  /** 底盘下方中心点（全地形履带 / 防爆裙板 / 反重力悬浮环） */
  readonly under: Hardpoint2D;
  /** 车首前下颚挂点（破障铲 dozer / 前复合装甲） */
  readonly frontBow: Hardpoint2D;
  /** 主武器硬点（index 0 = 主炮位/右主位，index 1 = 副主炮位/左主位） */
  readonly main: readonly Hardpoint2D[];
  /** 副武器硬点（index 0 = 右/顶副位，index 1 = 左/对侧副位） */
  readonly sub: readonly Hardpoint2D[];
  /** 顶部系统位（雷达 / 电子压制 / 护盾发射器 / 瞄准阵列 / 反导穹顶） */
  readonly sysTop: Hardpoint2D;
  /** 背部/尾舱系统位（突进推进器 / 矢量喷口 / 冲刺包 / 无人机母舱 / 超载核心） */
  readonly sysBack: Hardpoint2D;
  /** 侧舷紧凑设备挂点（最多 3 个：烟幕 / 整备臂 / 布雷器 / 钩索 / 蜂群弹射器等） */
  readonly devices: readonly Hardpoint2D[];
}

export interface ArmorMat {
  edge: string;
  /** 时代 7 军绿复合装甲（与 E7 城池同源） */
  e7Top: string;
  e7Lit: string;
  e7Mid: string;
  e7Shade: string;
  /** 时代 8 珠光瓷白未来甲（与 E8 城池同源） */
  e8Top: string;
  e8Lit: string;
  e8Mid: string;
  e8Shade: string;
  /** 工业钢与武器黑铁 */
  gunDark: string;
  gunMid: string;
  steelLit: string;
  steelMid: string;
  /** 警示黄与能源/光电点睛 */
  amberLit: string;
  amberMid: string;
  amberShade: string;
  cyanGlow: string;
  cyanSoft: string;
  flameLit: string;
  flameMid: string;
  jamViolet: string;
  deadLamp: string;
}

export function getArmorMat(dim: boolean): ArmorMat {
  return {
    edge: dim ? 'rgba(34, 38, 36, 0.62)' : 'rgba(24, 30, 28, 0.78)',
    e7Top: dim ? '#9ea49f' : '#b2c0b3',
    e7Lit: dim ? '#89918b' : '#9aa89c',
    e7Mid: dim ? '#6d7570' : '#748478',
    e7Shade: dim ? '#4b524e' : '#4a574f',
    e8Top: dim ? '#c7cfd5' : '#f2f7fb',
    e8Lit: dim ? '#b1bbc3' : '#d8e4ed',
    e8Mid: dim ? '#929ea8' : '#aec0ce',
    e8Shade: dim ? '#6e7a84' : '#7e93a4',
    gunDark: dim ? '#373b3d' : '#262d31',
    gunMid: dim ? '#565c60' : '#4a545b',
    steelLit: dim ? '#bfc5c9' : '#dae3e8',
    steelMid: dim ? '#8e969b' : '#96a5ae',
    amberLit: dim ? '#cbbd8f' : '#f1c75b',
    amberMid: dim ? '#b39e68' : '#dfa538',
    amberShade: dim ? '#7d6f49' : '#9e6d1c',
    cyanGlow: dim ? '#94b5bc' : '#6ce5fc',
    cyanSoft: dim ? 'rgba(130, 165, 175, 0.25)' : 'rgba(90, 224, 250, 0.36)',
    flameLit: dim ? '#c49d78' : '#ffd262',
    flameMid: dim ? '#a66d50' : '#eb6b2b',
    jamViolet: dim ? '#9a8aa8' : '#b57af2',
    deadLamp: '#454c51',
  };
}

export function armorPoly(
  ctx: CanvasRenderingContext2D,
  pts: ReadonlyArray<readonly [number, number]>,
  fill: string,
  stroke?: string,
  lw = 0.6,
): void {
  ctx.beginPath();
  ctx.moveTo(pts[0]![0], pts[0]![1]);
  for (let i = 1; i < pts.length; i++) ctx.lineTo(pts[i]![0], pts[i]![1]);
  ctx.closePath();
  ctx.fillStyle = fill;
  ctx.fill();
  if (stroke) {
    ctx.strokeStyle = stroke;
    ctx.lineWidth = lw;
    ctx.lineJoin = 'round';
    ctx.stroke();
  }
}

export function armorSeg(
  ctx: CanvasRenderingContext2D,
  x0: number,
  y0: number,
  x1: number,
  y1: number,
  color: string,
  width: number,
): void {
  ctx.beginPath();
  ctx.moveTo(x0, y0);
  ctx.lineTo(x1, y1);
  ctx.strokeStyle = color;
  ctx.lineWidth = width;
  ctx.lineCap = 'round';
  ctx.stroke();
}

export function armorShadow(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  rx: number,
  ry: number,
  airborne = false,
): void {
  ctx.fillStyle = airborne ? 'rgba(20, 26, 30, 0.24)' : 'rgba(18, 24, 22, 0.36)';
  ctx.beginPath();
  ctx.ellipse(cx, cy + (airborne ? 7.5 : 0), airborne ? rx * 0.86 : rx, airborne ? ry * 0.78 : ry, 0.12, 0, Math.PI * 2);
  ctx.fill();
}

export interface MountedModule {
  readonly id: string;
  readonly offline: boolean;
}

export interface SplitModules {
  readonly main: MountedModule[];
  readonly sub: MountedModule[];
  readonly plate: MountedModule[];
  readonly pack: MountedModule[];
  readonly system: MountedModule[];
  readonly device: MountedModule[];
  readonly hasAnyOffline: boolean;
}

export function splitFrameModules(opts: AngledUnitPaintOpts): SplitModules {
  const main: MountedModule[] = [];
  const sub: MountedModule[] = [];
  const plate: MountedModule[] = [];
  const pack: MountedModule[] = [];
  const system: MountedModule[] = [];
  const device: MountedModule[] = [];
  let hasAnyOffline = false;
  const off = opts.offlineModules;
  for (const id of opts.modules ?? []) {
    const def = MODULES[id];
    if (!def) continue;
    const offline = !!off?.has(id);
    if (offline) hasAnyOffline = true;
    const item: MountedModule = { id, offline };
    if (def.slot === 'main') main.push(item);
    else if (def.slot === 'sub') sub.push(item);
    else if (def.slot === 'plate') plate.push(item);
    else if (def.slot === 'pack') pack.push(item);
    else if (def.slot === 'system') system.push(item);
    else if (def.slot === 'device') device.push(item);
  }
  return { main, sub, plate, pack, system, device, hasAnyOffline };
}

/** 空置硬点接口（裸素体一眼可见“待装配导轨与锁销”） */
export function paintEmptyHardpoint(
  ctx: CanvasRenderingContext2D,
  pt: Hardpoint2D,
  m: ArmorMat,
  kind: 'main' | 'sub',
): void {
  const s = pt.scale ?? 1;
  ctx.save();
  ctx.translate(pt.x, pt.y);
  ctx.scale(s, s);
  const w = kind === 'main' ? 3.8 : 2.6;
  const h = kind === 'main' ? 2.1 : 1.5;
  armorPoly(
    ctx,
    [[-w, -h * 0.5], [w, -h * 0.8], [w, h * 0.8], [-w, h * 0.5]],
    m.gunDark,
    m.edge,
    0.5,
  );
  armorSeg(ctx, -w + 0.9, 0, w - 0.9, -0.2, m.steelMid, 0.7);
  // 警示黄锁销小点
  ctx.fillStyle = m.amberMid;
  ctx.fillRect(-w * 0.55, -0.5, 1.0, 1.0);
  ctx.fillRect(w * 0.3, -0.6, 1.0, 1.0);
  ctx.restore();
}

/* =========================================================================
   Layer 0：底盘下层 / 背部下层（全地形重履带、突进推进器喷口、无人机后舱、反重力悬浮环）
   ========================================================================= */
export function paintArmorLayerUnder(
  ctx: CanvasRenderingContext2D,
  hp: ArmorHardpoints,
  pal: TeamClothPalette,
  opts: AngledUnitPaintOpts,
  mods: SplitModules,
): void {
  const m = getArmorMat(opts.dim);

  // 反重力悬浮（跨代兼容：地面素体装 8 代反重力时，底部出现青蓝反重力推进光环）
  const antigrav = mods.system.find((x) => x.id === 'antigrav');
  if (antigrav) {
    ctx.save();
    ctx.translate(hp.under.x, hp.under.y + 1.8);
    ctx.beginPath();
    ctx.ellipse(0, 0, hp.hull.rx * 1.05, hp.hull.ry * 0.58, 0, 0, Math.PI * 2);
    ctx.strokeStyle = antigrav.offline ? m.deadLamp : m.cyanSoft;
    ctx.lineWidth = 3.2;
    ctx.stroke();
    ctx.strokeStyle = antigrav.offline ? m.gunMid : m.cyanGlow;
    ctx.lineWidth = 1.1;
    ctx.stroke();
    ctx.restore();
  }

  // 全地形履带（plates: tracks —— 加宽粗齿重履带向前后探出，1× 明显更粗犷！）
  if (mods.plate.some((x) => x.id === 'tracks')) {
    const ux = hp.under.x;
    const uy = hp.under.y;
    const rx = hp.hull.rx + 2.4;
    ctx.save();
    ctx.translate(ux, uy);
    armorPoly(
      ctx,
      [
        [-rx, -3.4], [rx - 1.2, -5.2], [rx + 1.6, -2.2],
        [rx + 0.4, 1.2], [-rx + 1.2, 3.0], [-rx - 1.6, 0.2],
      ],
      m.gunDark,
      m.edge,
      0.72,
    );
    // 重型宽齿纹 + 警示黄加强前导轮
    for (let i = -3; i <= 3; i++) {
      const tx = i * (rx * 0.28);
      const ty = -i * 0.35;
      armorSeg(ctx, tx - 0.5, ty - 1.6, tx + 0.5, ty + 1.4, m.steelMid, 0.9);
    }
    ctx.beginPath();
    ctx.arc(rx - 0.8, -1.8, 1.7, 0, Math.PI * 2);
    ctx.fillStyle = m.amberMid;
    ctx.fill();
    ctx.beginPath();
    ctx.arc(-rx + 1.0, 0.6, 1.5, 0, Math.PI * 2);
    ctx.fillStyle = m.amberShade;
    ctx.fill();
    ctx.restore();
  }

  // 突进推进器（system: booster —— 背部双角喷射推进筒 + 橘黄尾焰）
  const booster = mods.system.find((x) => x.id === 'booster');
  if (booster) {
    const s = hp.sysBack.scale ?? 1;
    ctx.save();
    ctx.translate(hp.sysBack.x, hp.sysBack.y);
    ctx.scale(s, s);
    for (const dy of [-2.8, 1.2]) {
      // 助推器外壳
      armorPoly(
        ctx,
        [[-5.8, dy - 1.6], [1.4, dy - 2.2], [2.2, dy + 0.8], [-5.2, dy + 1.6]],
        m.e7Shade,
        m.edge,
        0.58,
      );
      armorPoly(ctx, [[-4.8, dy - 1.5], [1.2, dy - 2.0], [1.4, dy - 0.6], [-4.6, dy - 0.1]], pal.mid);
      // 喷口与橘黄推力焰（断电熄火！）
      armorPoly(ctx, [[-7.0, dy - 1.3], [-5.4, dy - 1.5], [-5.0, dy + 1.4], [-6.8, dy + 1.3]], m.gunDark, m.edge, 0.5);
      if (!booster.offline) {
        armorPoly(ctx, [[-12.2, dy + 0.2], [-6.8, dy - 1.2], [-6.6, dy + 1.2]], m.flameMid);
        armorPoly(ctx, [[-9.8, dy + 0.1], [-6.8, dy - 0.6], [-6.7, dy + 0.6]], m.flameLit);
      }
    }
    ctx.restore();
  }

  // 无人机母舱（system: dronebay —— 尾部军绿小停机舱 + 待飞迷你四旋翼小无人机）
  const dronebay = mods.system.find((x) => x.id === 'dronebay');
  if (dronebay) {
    const s = hp.sysBack.scale ?? 1;
    ctx.save();
    ctx.translate(hp.sysBack.x - 1.0, hp.sysBack.y - 1.8);
    ctx.scale(s, s);
    // 装甲停机舱箱体
    armorPoly(ctx, [[-6.8, -1.6], [-6.8, -6.2], [1.2, -6.8], [1.4, -1.4]], m.e7Mid, m.edge, 0.6);
    armorPoly(ctx, [[-6.8, -6.2], [-3.2, -8.0], [3.6, -7.6], [1.2, -6.8]], m.e7Top, m.edge, 0.55);
    armorPoly(ctx, [[-6.4, -4.4], [1.0, -4.8], [1.0, -3.4], [-6.4, -3.0]], m.amberMid);
    // 舱顶待飞微缩无人机（一眼认出母舱！）
    armorSeg(ctx, -4.6, -7.8, 0.6, -6.8, m.gunDark, 0.9);
    armorSeg(ctx, -3.6, -6.4, -0.4, -8.2, m.gunDark, 0.9);
    armorPoly(ctx, [[-3.2, -7.8], [-1.0, -7.8], [-1.0, -6.7], [-3.2, -6.7]], pal.lit, m.edge, 0.45);
    // 起降指示灯
    ctx.beginPath();
    ctx.arc(-5.2, -6.6, 0.75, 0, Math.PI * 2);
    ctx.fillStyle = dronebay.offline ? m.deadLamp : m.cyanGlow;
    ctx.fill();
    ctx.restore();
  }
}

/* =========================================================================
   Layer 2：外挂装甲层（复合装甲板 / 反应装甲 ERA / 防爆裙板 / 轻量化骨架）
   ========================================================================= */
export function paintArmorLayerPlates(
  ctx: CanvasRenderingContext2D,
  hp: ArmorHardpoints,
  pal: TeamClothPalette,
  opts: AngledUnitPaintOpts,
  mods: SplitModules,
): void {
  const m = getArmorMat(opts.dim);
  const { cx, cy, rx, ry } = hp.hull;

  // 1. 轻量化骨架（plate: lightframe —— 镂空减重金属桁架与削尖翼肋）
  if (mods.plate.some((x) => x.id === 'lightframe')) {
    ctx.save();
    ctx.translate(cx, cy);
    armorPoly(
      ctx,
      [[-rx * 0.95, -ry * 0.3], [-rx * 1.25, -ry * 0.9], [-rx * 0.35, -ry * 0.85], [-rx * 0.2, -ry * 0.2]],
      m.steelLit,
      m.edge,
      0.55,
    );
    armorSeg(ctx, -rx * 0.9, -ry * 0.4, -rx * 0.45, -ry * 0.75, m.gunDark, 0.85);
    armorSeg(ctx, -rx * 0.65, -ry * 0.35, -rx * 0.95, -ry * 0.75, m.gunDark, 0.75);
    // 机腹减重金属斜撑
    armorSeg(ctx, -rx * 0.5, ry * 0.3, rx * 0.6, -ry * 0.1, m.steelLit, 1.0);
    ctx.restore();
  }

  // 2. 复合装甲板（plate: composite —— 车首与侧壁加厚斜切重甲模块 + 铆钉角甲）
  const compositeCount = mods.plate.filter((x) => x.id === 'composite').length;
  if (compositeCount > 0) {
    ctx.save();
    ctx.translate(cx, cy);
    // 前首加厚楔形复合重甲板
    armorPoly(
      ctx,
      [
        [rx * 0.25, -ry * 0.72], [rx * 1.12, -ry * 0.52],
        [rx * 1.24, ry * 0.25], [rx * 0.32, ry * 0.52],
      ],
      m.e7Top,
      m.edge,
      0.68,
    );
    armorPoly(
      ctx,
      [
        [rx * 0.38, -ry * 0.55], [rx * 1.02, -ry * 0.4],
        [rx * 1.08, ry * 0.05], [rx * 0.44, ry * 0.2],
      ],
      m.e7Lit,
    );
    // 侧壁加厚装甲护颊（如果叠装 2 块复合甲则双层更厚！）
    const extra = compositeCount >= 2 ? 1.5 : 0;
    armorPoly(
      ctx,
      [
        [-rx * 0.88, -ry * 0.18 - extra * 0.4], [rx * 0.42, -ry * 0.34 - extra * 0.4],
        [rx * 0.52, ry * 0.45 + extra * 0.5], [-rx * 0.78, ry * 0.62 + extra * 0.5],
      ],
      m.e7Mid,
      m.edge,
      0.65,
    );
    armorSeg(ctx, -rx * 0.72, ry * 0.08, rx * 0.32, -ry * 0.08, m.e7Top, 0.9);
    // 阵营装甲徽带
    armorPoly(
      ctx,
      [[-rx * 0.25, -ry * 0.05], [rx * 0.22, -ry * 0.14], [rx * 0.24, ry * 0.18], [-rx * 0.23, ry * 0.26]],
      pal.lit,
    );
    ctx.restore();
  }

  // 3. 反应装甲（plate: reactive —— 标志性棋盘格阵列爆炸反应砖 ERA，1× 一眼认出！）
  if (mods.plate.some((x) => x.id === 'reactive')) {
    ctx.save();
    ctx.translate(cx, cy);
    const cols = 4;
    const x0 = -rx * 0.78;
    const x1 = rx * 0.92;
    const stepX = (x1 - x0) / cols;
    for (let i = 0; i < cols; i++) {
      const bx = x0 + i * stepX;
      const by = (0.35 - (i / cols) * 0.42) * ry;
      // 倾斜 ERA 反应砖块（两排交错）
      armorPoly(
        ctx,
        [
          [bx, by - 2.3], [bx + stepX * 0.82, by - 2.6],
          [bx + stepX * 0.86, by - 0.1], [bx + 0.1, by + 0.2],
        ],
        i % 2 === 0 ? m.e7Top : m.e7Lit,
        m.edge,
        0.52,
      );
      armorPoly(
        ctx,
        [
          [bx + 0.3, by + 0.4], [bx + stepX * 0.85, by + 0.1],
          [bx + stepX * 0.9, by + 2.4], [bx + 0.4, by + 2.7],
        ],
        i % 2 === 0 ? m.e7Mid : m.e7Lit,
        m.edge,
        0.52,
      );
    }
    ctx.restore();
  }

  // 4. 防爆裙板（plate: skirts —— 车侧整排垂挂防爆护裙 + 工业警示斜杠）
  if (mods.plate.some((x) => x.id === 'skirts')) {
    ctx.save();
    ctx.translate(hp.under.x, hp.under.y);
    const rxS = hp.hull.rx + 0.8;
    armorPoly(
      ctx,
      [
        [-rxS, -2.0], [rxS, -4.0], [rxS + 0.4, 0.2], [-rxS + 0.4, 2.2],
      ],
      m.e7Mid,
      m.edge,
      0.66,
    );
    // 分段防爆护板缝线
    for (let i = -2; i <= 2; i++) {
      const sx = i * (rxS * 0.38);
      const sy = -1.0 - (sx / rxS) * 1.0;
      armorSeg(ctx, sx, sy - 1.8, sx + 0.2, sy + 1.8, m.edge, 0.55);
    }
    // 底部醒目防爆警示黄边条
    armorPoly(
      ctx,
      [[-rxS + 0.5, 1.0], [rxS + 0.1, -1.0], [rxS + 0.3, 0.1], [-rxS + 0.4, 2.1]],
      m.amberMid,
    );
    ctx.restore();
  }
}

/* =========================================================================
   Layer 3：武器硬点层（时代 7 全部 5 主武器 + 5 副武器，每件独立强剪影！）
   ========================================================================= */

function drawMainWeapon(
  ctx: CanvasRenderingContext2D,
  id: string,
  offline: boolean,
  pal: TeamClothPalette,
  m: ArmorMat,
): void {
  switch (id) {
    case 'autocannon': {
      // 速射炮：厚实炮箱 + 侧置圆形弹鼓 + 双管平行多孔速射机炮
      armorPoly(ctx, [[-4.2, -2.6], [2.4, -3.2], [2.8, 1.0], [-4.0, 1.6]], m.e7Mid, m.edge, 0.58);
      armorPoly(ctx, [[-3.8, -2.5], [2.2, -3.0], [2.4, -1.2], [-3.6, -0.7]], pal.mid);
      // 侧置弹鼓
      ctx.beginPath();
      ctx.arc(-1.8, 0.8, 2.0, 0, Math.PI * 2);
      ctx.fillStyle = m.gunMid;
      ctx.fill();
      ctx.strokeStyle = m.edge;
      ctx.lineWidth = 0.55;
      ctx.stroke();
      // 双管平行速射炮管 + 制退器
      armorSeg(ctx, 1.8, -2.2, 12.6, -4.4, m.edge, 2.2);
      armorSeg(ctx, 1.8, -2.2, 12.6, -4.4, m.steelLit, 1.15);
      armorSeg(ctx, 2.2, -0.6, 11.8, -2.6, m.edge, 2.1);
      armorSeg(ctx, 2.2, -0.6, 11.8, -2.6, m.steelMid, 1.1);
      armorSeg(ctx, 11.8, -4.2, 13.4, -4.6, m.gunDark, 1.8);
      armorSeg(ctx, 11.0, -2.4, 12.5, -2.8, m.gunDark, 1.7);
      break;
    }
    case 'antitank': {
      // 反装甲炮：重型斜角炮盾 + 粗壮后坐力复进筒 + 超长重炮管 + 标志性 T 型大制退器
      armorPoly(ctx, [[-5.0, -3.4], [3.2, -4.0], [3.8, 1.2], [-4.6, 1.8]], m.e7Shade, m.edge, 0.65);
      armorPoly(ctx, [[-4.4, -3.3], [2.8, -3.8], [3.0, -1.4], [-4.2, -0.9]], m.e7Top);
      armorPoly(ctx, [[-3.6, -2.2], [1.4, -2.6], [1.6, -1.0], [-3.4, -0.6]], pal.lit);
      // 超长厚重滑膛炮管 + 中置抽烟筒
      armorSeg(ctx, 2.8, -1.6, 16.8, -5.0, m.edge, 3.1);
      armorSeg(ctx, 2.8, -1.6, 16.8, -5.0, m.gunMid, 1.9);
      armorSeg(ctx, 3.2, -2.1, 16.4, -5.3, m.steelLit, 0.7);
      // 中部抽烟膨胀筒
      armorSeg(ctx, 8.0, -2.9, 11.2, -3.7, m.gunDark, 2.9);
      // 醒目重型 T 型制退器（1× 一眼认出反装甲重炮！）
      armorPoly(
        ctx,
        [[15.8, -6.2], [18.2, -6.8], [18.8, -4.0], [16.4, -3.4]],
        m.gunDark,
        m.edge,
        0.55,
      );
      armorSeg(ctx, 16.8, -5.8, 17.6, -4.1, m.amberMid, 0.75);
      break;
    }
    case 'flamer': {
      // 火焰喷射器：双红橙高压燃料罐 + 粗短防热罩喷火口 + 橙黄引燃火苗（断电熄灭！）
      // 双高压燃料罐（横挂后侧）
      armorPoly(ctx, [[-5.8, -3.6], [0.4, -4.2], [0.8, -1.4], [-5.4, -0.8]], m.amberMid, m.edge, 0.58);
      armorPoly(ctx, [[-5.2, -0.8], [0.8, -1.4], [1.2, 1.4], [-4.8, 2.0]], m.amberShade, m.edge, 0.58);
      armorSeg(ctx, -3.4, -3.7, -3.0, 1.7, m.gunDark, 0.85);
      armorSeg(ctx, -1.0, -3.9, -0.6, 1.5, m.gunDark, 0.85);
      // 粗短穿孔散热喷管
      armorSeg(ctx, 0.6, -1.4, 9.6, -3.0, m.edge, 3.6);
      armorSeg(ctx, 0.6, -1.4, 9.6, -3.0, m.gunMid, 2.3);
      armorPoly(ctx, [[7.8, -4.2], [10.6, -4.6], [11.0, -1.6], [8.2, -1.2]], m.gunDark, m.edge, 0.55);
      // 喷口引燃蓝/橙火舌（断电熄灭）
      if (!offline) {
        armorPoly(ctx, [[10.6, -3.4], [14.4, -4.6], [13.2, -2.6], [14.8, -1.8], [10.8, -2.0]], m.flameMid);
        armorPoly(ctx, [[10.8, -3.1], [13.0, -3.6], [12.8, -2.4], [10.8, -2.3]], m.flameLit);
      }
      break;
    }
    case 'twin': {
      // 双联装炮塔：宽大厚重双炮塔箱体 + 两根并排重型大口径加农炮管（比速射炮更粗壮霸气！）
      armorPoly(ctx, [[-6.0, -4.0], [3.6, -4.8], [4.6, 1.4], [-5.4, 2.2]], m.e7Mid, m.edge, 0.68);
      armorPoly(ctx, [[-6.0, -4.0], [-1.2, -6.2], [5.8, -5.6], [3.6, -4.8]], m.e7Top, m.edge, 0.6);
      armorPoly(ctx, [[-5.2, -2.0], [3.4, -2.8], [3.6, -0.8], [-5.0, 0.0]], pal.mid);
      // 上排粗炮管
      armorSeg(ctx, 3.2, -3.2, 14.8, -6.2, m.edge, 3.0);
      armorSeg(ctx, 3.2, -3.2, 14.8, -6.2, m.steelLit, 1.7);
      // 下排粗炮管
      armorSeg(ctx, 3.8, -0.6, 15.2, -3.6, m.edge, 3.0);
      armorSeg(ctx, 3.8, -0.6, 15.2, -3.6, m.steelMid, 1.7);
      // 双重制退炮口
      armorSeg(ctx, 13.8, -5.9, 15.6, -6.4, m.gunDark, 2.6);
      armorSeg(ctx, 14.2, -3.3, 16.0, -3.8, m.gunDark, 2.6);
      break;
    }
    case 'chainsaw': {
      // 链锯臂：工业警示黄黑液压重机械臂 + 巨型锯齿钢链锯刃（1× 一眼认出近战猛兽！）
      // 重型机械肩关节 + 液压臂
      armorPoly(ctx, [[-3.8, -2.6], [1.6, -3.2], [2.4, 1.2], [-3.2, 1.8]], m.amberMid, m.edge, 0.6);
      armorSeg(ctx, -2.2, -2.2, 0.6, 1.4, m.gunDark, 1.1);
      armorSeg(ctx, 1.2, -0.8, 5.4, 0.8, m.edge, 3.2);
      armorSeg(ctx, 1.2, -0.8, 5.4, 0.8, m.amberLit, 1.9);
      // 巨型长锯板（前斜下砍架势）
      armorPoly(
        ctx,
        [[4.4, -1.6], [15.4, 1.4], [16.2, 3.6], [14.0, 5.0], [3.6, 2.0]],
        m.gunDark,
        m.edge,
        0.65,
      );
      armorPoly(
        ctx,
        [[5.0, -0.8], [14.4, 1.8], [13.8, 3.6], [4.6, 1.1]],
        m.amberMid,
      );
      // 亮钢锯齿刃口（上下缘交错齿）
      for (let i = 0; i < 5; i++) {
        const t = i / 4;
        const sx = 5.4 + t * 9.0;
        const sy = -1.3 + t * 2.5;
        armorPoly(ctx, [[sx, sy], [sx + 1.4, sy - 1.2], [sx + 1.9, sy + 0.4]], m.steelLit, m.edge, 0.35);
        armorPoly(ctx, [[sx - 0.5, sy + 3.0], [sx + 0.8, sy + 4.4], [sx + 1.5, sy + 3.4]], m.steelLit, m.edge, 0.35);
      }
      break;
    }
    default: {
      // 兜底（供时代 8 扩展接入）
      armorSeg(ctx, 0, -1, 11, -3, m.steelLit, 2.0);
      break;
    }
  }
}

function drawSubWeapon(
  ctx: CanvasRenderingContext2D,
  id: string,
  offline: boolean,
  pal: TeamClothPalette,
  m: ArmorMat,
): void {
  switch (id) {
    case 'coax': {
      // 同轴机枪：紧凑暗钢机枪荚舱 + 细长多孔枪管
      armorPoly(ctx, [[-2.6, -1.6], [2.0, -2.0], [2.2, 0.8], [-2.4, 1.2]], m.gunMid, m.edge, 0.52);
      armorSeg(ctx, 1.8, -0.8, 9.2, -2.2, m.edge, 1.8);
      armorSeg(ctx, 1.8, -0.8, 9.2, -2.2, m.steelLit, 0.9);
      armorSeg(ctx, 5.2, -1.5, 7.6, -1.9, m.gunDark, 1.2);
      break;
    }
    case 'grenade': {
      // 榴弹发射器：六管蜂窝榴弹发射箱 + 警示黄弹药带
      armorPoly(ctx, [[-3.4, -2.8], [3.0, -3.4], [3.6, 1.2], [-2.8, 1.8]], m.e7Shade, m.edge, 0.58);
      armorPoly(ctx, [[-3.0, -2.6], [2.6, -3.1], [2.8, -1.6], [-2.8, -1.1]], m.amberMid);
      // 发射口蜂窝黑孔
      for (const [gx, gy] of [[3.0, -2.2], [3.2, -0.6], [3.4, 0.6]] as const) {
        ctx.beginPath();
        ctx.arc(gx, gy, 0.85, 0, Math.PI * 2);
        ctx.fillStyle = m.gunDark;
        ctx.fill();
      }
      armorSeg(ctx, 3.2, -1.4, 6.8, -2.8, m.edge, 2.6);
      armorSeg(ctx, 3.2, -1.4, 6.8, -2.8, m.gunMid, 1.5);
      break;
    }
    case 'flak': {
      // 防空炮：高仰角 45° 双联长细高射炮管 + 旋转炮架（剪影斜指天空，1× 秒认！）
      armorPoly(ctx, [[-2.8, -1.4], [2.4, -2.0], [2.8, 1.2], [-2.4, 1.6]], m.e7Mid, m.edge, 0.55);
      armorPoly(ctx, [[-2.2, -1.2], [1.8, -1.7], [2.0, -0.3], [-2.0, 0.1]], pal.mid);
      // 双联高仰角防空炮管
      armorSeg(ctx, -0.2, -1.6, 8.2, -10.8, m.edge, 2.0);
      armorSeg(ctx, -0.2, -1.6, 8.2, -10.8, m.steelLit, 1.0);
      armorSeg(ctx, 1.6, -0.8, 9.8, -9.6, m.edge, 2.0);
      armorSeg(ctx, 1.6, -0.8, 9.8, -9.6, m.steelMid, 1.0);
      // 喇叭防空消焰口
      armorSeg(ctx, 7.6, -10.2, 8.8, -11.4, m.gunDark, 1.6);
      armorSeg(ctx, 9.2, -9.0, 10.4, -10.2, m.gunDark, 1.6);
      break;
    }
    case 'dozer': {
      // 破障铲（挂在车首 frontBow！）：厚重弧面锯齿工业推土破障铲 + 警示黄黑斜纹 + 双液压推杆
      armorSeg(ctx, -4.6, -1.6, 0.2, -0.6, m.steelMid, 1.5);
      armorSeg(ctx, -4.0, 1.4, 0.6, 2.2, m.steelMid, 1.5);
      // 宽弧形重钢破障铲体
      armorPoly(
        ctx,
        [[-0.8, -4.6], [3.0, -3.6], [4.2, 1.8], [0.8, 4.8], [-1.8, 3.6], [-0.4, -0.4]],
        m.amberMid,
        m.edge,
        0.68,
      );
      armorPoly(ctx, [[-0.2, -3.8], [2.4, -3.0], [3.2, 1.2], [0.8, 3.6], [-0.8, 2.8]], m.amberLit);
      // 工业黑斜警示条 + 钢齿下刃
      armorSeg(ctx, 0.4, -2.4, 2.4, -1.4, m.gunDark, 1.2);
      armorSeg(ctx, 0.6, 0.0, 2.8, 1.0, m.gunDark, 1.2);
      for (let i = 0; i < 4; i++) {
        const tx = 1.0 + i * 0.85;
        const ty = 4.2 - i * 0.7;
        armorPoly(ctx, [[tx, ty], [tx + 1.8, ty + 0.8], [tx + 0.5, ty + 1.4]], m.steelLit, m.edge, 0.4);
      }
      break;
    }
    case 'maghammer': {
      // 磁力锤：重型液压冲压臂 + 硕大八角电磁锤头 + 青蓝感应线圈（断电熄光）
      armorSeg(ctx, -2.8, -0.6, 6.2, 1.2, m.edge, 2.8);
      armorSeg(ctx, -2.8, -0.6, 6.2, 1.2, m.steelMid, 1.6);
      // 硕大重型磁力锤头
      armorPoly(
        ctx,
        [[5.2, -4.2], [10.4, -3.0], [11.4, 3.2], [6.4, 4.4], [4.6, 1.6]],
        m.gunMid,
        m.edge,
        0.68,
      );
      armorPoly(ctx, [[5.8, -3.5], [9.6, -2.5], [10.0, 0.2], [6.2, -0.6]], m.steelLit);
      // 电磁感应线圈（通电发光青蓝，断电暗灰）
      const coilCol = offline ? m.deadLamp : m.cyanGlow;
      armorSeg(ctx, 6.4, -2.6, 5.8, 3.0, coilCol, 1.3);
      armorSeg(ctx, 8.6, -2.0, 8.2, 3.2, coilCol, 1.3);
      break;
    }
    default: {
      armorSeg(ctx, 0, 0, 7, -1.5, m.steelMid, 1.4);
      break;
    }
  }
}

export function paintArmorLayerWeapons(
  ctx: CanvasRenderingContext2D,
  hp: ArmorHardpoints,
  pal: TeamClothPalette,
  opts: AngledUnitPaintOpts,
  mods: SplitModules,
): void {
  const m = getArmorMat(opts.dim);

  // 1. 先画副武器（若是 dozer 破障铲则优先挂到 frontBow 车首下颚；其余分配到 sub[]）
  let subIdx = 0;
  for (const w of mods.sub) {
    if (w.id === 'dozer') {
      const pt = hp.frontBow;
      const s = pt.scale ?? 1;
      ctx.save();
      ctx.translate(pt.x, pt.y);
      ctx.scale(s, s);
      drawSubWeapon(ctx, w.id, w.offline, pal, m);
      ctx.restore();
      continue;
    }
    const pt = hp.sub[subIdx] ?? hp.sub[hp.sub.length - 1] ?? hp.main[0];
    subIdx++;
    if (!pt) continue;
    const s = pt.scale ?? 1;
    ctx.save();
    ctx.translate(pt.x, pt.y);
    ctx.scale(s, s);
    drawSubWeapon(ctx, w.id, w.offline, pal, m);
    ctx.restore();
  }
  // 裸素体未装满的副武器位：画简洁空置接口
  for (let i = subIdx; i < hp.sub.length; i++) {
    // 如果已装了 dozer 且只剩 1 副槽，不再重复画空接口
    if (mods.sub.length >= hp.sub.length) break;
    paintEmptyHardpoint(ctx, hp.sub[i]!, m, 'sub');
  }

  // 2. 再画主武器（最高视觉权重，分配到 main[0], main[1]...）
  for (let i = 0; i < hp.main.length; i++) {
    const pt = hp.main[i]!;
    const w = mods.main[i];
    if (!w) {
      paintEmptyHardpoint(ctx, pt, m, 'main');
      continue;
    }
    const s = pt.scale ?? 1;
    ctx.save();
    ctx.translate(pt.x, pt.y);
    ctx.scale(s, s);
    drawMainWeapon(ctx, w.id, w.offline, pal, m);
    ctx.restore();
  }
}

/* =========================================================================
   Layer 4：系统与设备层（顶部雷达/压制/护盾、中轴陀螺、侧舷紧凑设备、断电标识）
   ========================================================================= */

function drawDevicePod(
  ctx: CanvasRenderingContext2D,
  id: string,
  offline: boolean,
  m: ArmorMat,
): void {
  switch (id) {
    case 'smoke': {
      // 烟幕发生器：三联斜向上烟幕抛射筒
      armorPoly(ctx, [[-2.0, -0.8], [1.8, -1.2], [2.0, 1.0], [-1.8, 1.4]], m.e7Shade, m.edge, 0.5);
      armorSeg(ctx, -1.0, -0.6, -2.4, -3.4, m.gunDark, 1.3);
      armorSeg(ctx, 0.2, -0.8, -0.6, -3.8, m.gunDark, 1.3);
      armorSeg(ctx, 1.3, -1.0, 1.2, -3.8, m.gunDark, 1.3);
      break;
    }
    case 'servicerig': {
      // 整备臂：折叠工业警示黄双节机械手 + 蓝光焊枪头（断电熄光）
      armorPoly(ctx, [[-1.8, -1.0], [1.6, -1.2], [1.8, 1.2], [-1.6, 1.4]], m.e7Mid, m.edge, 0.48);
      armorSeg(ctx, 0.4, -0.6, 3.4, -3.4, m.edge, 2.0);
      armorSeg(ctx, 0.4, -0.6, 3.4, -3.4, m.amberLit, 1.15);
      armorSeg(ctx, 3.4, -3.4, 5.6, -1.4, m.edge, 1.8);
      armorSeg(ctx, 3.4, -3.4, 5.6, -1.4, m.amberMid, 1.0);
      ctx.beginPath();
      ctx.arc(5.8, -1.2, 0.85, 0, Math.PI * 2);
      ctx.fillStyle = offline ? m.deadLamp : m.cyanGlow;
      ctx.fill();
      break;
    }
    case 'miner': {
      // 布雷器：车尾布雷滑槽箱 + 露出一截黄黑圆盘地雷
      armorPoly(ctx, [[-2.6, -1.6], [2.0, -2.0], [2.2, 1.2], [-2.4, 1.6]], m.gunMid, m.edge, 0.52);
      ctx.beginPath();
      ctx.ellipse(-1.4, 1.4, 1.8, 0.95, 0, 0, Math.PI * 2);
      ctx.fillStyle = m.amberMid;
      ctx.fill();
      ctx.strokeStyle = m.gunDark;
      ctx.lineWidth = 0.6;
      ctx.stroke();
      break;
    }
    case 'grapnel': {
      // 弹射钩索：前置卷扬绞盘 + 亮钢双爪锚钩
      armorPoly(ctx, [[-2.0, -1.2], [1.6, -1.4], [1.8, 1.0], [-1.8, 1.2]], m.gunDark, m.edge, 0.5);
      armorSeg(ctx, 1.4, -0.4, 5.2, -1.6, m.steelLit, 1.25);
      armorSeg(ctx, 3.6, -2.6, 5.4, -1.6, m.steelLit, 0.95);
      armorSeg(ctx, 4.2, -0.2, 5.4, -1.6, m.steelLit, 0.95);
      break;
    }
    case 'swarmpod': {
      // 蜂群弹射器：三管紧凑蜂群发射圆筒 + 青光就绪灯
      armorPoly(ctx, [[-2.2, -2.2], [2.4, -2.6], [2.8, 1.0], [-1.8, 1.4]], m.e7Lit, m.edge, 0.52);
      for (const dy of [-1.4, -0.2, 0.8]) {
        armorSeg(ctx, -1.4, dy, 2.2, dy - 0.3, m.gunDark, 0.85);
      }
      ctx.beginPath();
      ctx.arc(2.4, -1.8, 0.75, 0, Math.PI * 2);
      ctx.fillStyle = offline ? m.deadLamp : m.cyanGlow;
      ctx.fill();
      break;
    }
    default: {
      armorPoly(ctx, [[-1.6, -1.2], [1.6, -1.2], [1.6, 1.2], [-1.6, 1.2]], m.steelMid, m.edge, 0.45);
      break;
    }
  }
}

export function paintArmorLayerSystemsAndDevices(
  ctx: CanvasRenderingContext2D,
  hp: ArmorHardpoints,
  _pal: TeamClothPalette,
  opts: AngledUnitPaintOpts,
  mods: SplitModules,
): void {
  const m = getArmorMat(opts.dim);

  // 1. 顶部系统位（如果装了多个顶部系统如 radar + jammer，自动微错开避免重叠）
  const topSystems = mods.system.filter((x) =>
    x.id === 'radar' || x.id === 'jammer' || x.id === 'shieldgen',
  );
  topSystems.forEach((sys, idx) => {
    const ox = topSystems.length > 1 ? (idx === 0 ? -2.8 : 2.8) : 0;
    const s = hp.sysTop.scale ?? 1;
    ctx.save();
    ctx.translate(hp.sysTop.x + ox, hp.sysTop.y);
    ctx.scale(s, s);
    if (sys.id === 'radar') {
      // 战场雷达：细支柱 + 横向条形相控阵旋转雷达 + 青蓝扫描灯
      armorSeg(ctx, 0, 0, 0, -4.6, m.steelMid, 1.2);
      armorPoly(ctx, [[-4.4, -5.8], [4.4, -6.6], [4.6, -4.2], [-4.2, -3.4]], m.e7Top, m.edge, 0.55);
      armorSeg(ctx, -3.2, -4.6, 3.2, -5.2, m.gunMid, 0.8);
      ctx.beginPath();
      ctx.arc(0, -6.6, 0.9, 0, Math.PI * 2);
      ctx.fillStyle = sys.offline ? m.deadLamp : m.cyanGlow;
      ctx.fill();
    } else if (sys.id === 'jammer') {
      // 电子压制：暗钢尖塔天线 + 紫/青双干扰线圈环 + 细波纹
      armorSeg(ctx, 0, 0, 0, -7.2, m.gunDark, 1.3);
      const jCol = sys.offline ? m.deadLamp : m.jamViolet;
      for (const ry of [-3.2, -5.4]) {
        ctx.beginPath();
        ctx.ellipse(0, ry, 2.6, 1.0, 0, 0, Math.PI * 2);
        ctx.strokeStyle = jCol;
        ctx.lineWidth = 1.1;
        ctx.stroke();
      }
      if (!sys.offline) {
        ctx.beginPath();
        ctx.arc(0, -7.6, 1.0, 0, Math.PI * 2);
        ctx.fillStyle = m.jamViolet;
        ctx.fill();
      }
    } else if (sys.id === 'shieldgen') {
      // 护盾发生器：顶部棱镜投射器（通电亮青）
      armorPoly(ctx, [[-2.4, 0], [0, -3.4], [2.4, 0], [0, 1.0]], m.steelLit, m.edge, 0.52);
      ctx.beginPath();
      ctx.arc(0, -1.6, 1.15, 0, Math.PI * 2);
      ctx.fillStyle = sys.offline ? m.deadLamp : m.cyanGlow;
      ctx.fill();
    }
    ctx.restore();
  });

  // 2. 陀螺稳定器（system: gyro —— 机身中轴精密黄铜/钢制陀螺稳定环）
  const gyro = mods.system.find((x) => x.id === 'gyro');
  if (gyro) {
    ctx.save();
    ctx.translate(hp.hull.cx, hp.hull.cy);
    ctx.beginPath();
    ctx.ellipse(0, 0, hp.hull.rx * 0.56, hp.hull.ry * 0.42, -0.12, 0, Math.PI * 2);
    ctx.strokeStyle = gyro.offline ? m.gunMid : m.amberLit;
    ctx.lineWidth = 1.35;
    ctx.stroke();
    ctx.beginPath();
    ctx.ellipse(0, 0, hp.hull.rx * 0.32, hp.hull.ry * 0.24, -0.12, 0, Math.PI * 2);
    ctx.strokeStyle = m.steelLit;
    ctx.lineWidth = 0.8;
    ctx.stroke();
    ctx.restore();
  }

  // 3. 侧舷紧凑设备挂舱（最多 3 个挂点）
  mods.device.forEach((dev, i) => {
    const pt = hp.devices[i] ?? hp.devices[hp.devices.length - 1];
    if (!pt) return;
    const s = pt.scale ?? 1;
    ctx.save();
    ctx.translate(pt.x, pt.y);
    ctx.scale(s, s);
    drawDevicePod(ctx, dev.id, dev.offline, m);
    ctx.restore();
  });

  // 4. 护盾发生器通电时的标志性「前方青蓝六角力场弧」（1× 一眼看穿有盾！断电自动消失！）
  const shield = mods.system.find((x) => x.id === 'shieldgen');
  if (shield && !shield.offline) {
    ctx.save();
    ctx.translate(hp.hull.cx, hp.hull.cy - 2.0);
    ctx.beginPath();
    ctx.ellipse(1.2, 0, hp.hull.rx + 4.2, hp.hull.ry + 4.8, 0, -Math.PI * 0.85, Math.PI * 0.35);
    ctx.strokeStyle = m.cyanSoft;
    ctx.lineWidth = 3.2;
    ctx.stroke();
    ctx.strokeStyle = m.cyanGlow;
    ctx.lineWidth = 1.05;
    ctx.stroke();
    ctx.restore();
  }

  // 5. 若本台有任意模块处于断电状态：在右上角画一枚克制的暗红/橙断电小警示点
  if (mods.hasAnyOffline) {
    ctx.save();
    ctx.translate(hp.hull.cx + hp.hull.rx + 1.5, hp.hull.cy - hp.hull.ry - 4.0);
    ctx.beginPath();
    ctx.arc(0, 0, 2.3, 0, Math.PI * 2);
    ctx.fillStyle = '#c84238';
    ctx.fill();
    ctx.strokeStyle = '#fff3d6';
    ctx.lineWidth = 0.6;
    ctx.stroke();
    // 迷你白色闪电符号
    armorSeg(ctx, 0.4, -1.2, -0.5, 0.1, '#fff3d6', 0.8);
    armorSeg(ctx, -0.5, 0.1, 0.5, 0.1, '#fff3d6', 0.8);
    armorSeg(ctx, 0.5, 0.1, -0.4, 1.3, '#fff3d6', 0.8);
    ctx.restore();
  }
}
