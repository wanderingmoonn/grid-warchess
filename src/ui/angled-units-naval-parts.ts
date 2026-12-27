/**
 * 海军扩展（`naval`）斜俯视 3D 微缩美术公共材质与绘图原语。
 *
 * 与本体/时代军备/奇想共用同一套写实微缩战棋规范：
 * - 西北受光 / 东南背光的 3~4 阶色相块面 + 克制细暗边（0.45~0.72px）；
 * - 时代材质演进清晰：E2–E3 暖橡木/帆布/朱漆黄铜 → E4 铆钉黑铁/蒸汽红砖 →
 *   E5 二战海灰钢甲/柚木甲板/暗钢巨炮 → E6 现代冷灰隐身折面/沥青斜角甲板/青蓝宙斯盾阵面；
 * - 全部水上单位统一采用双层水纹涟漪 + 破浪白沫，潜艇采用半潜涌浪轮廓。
 */

import type { AngledUnitPaintOpts, TeamClothPalette } from './angled-units.ts';

export interface NavalMat {
  edge: string;
  edgeSoft: string;
  woodLit: string;
  woodMid: string;
  woodDark: string;
  teakLit: string;
  teakMid: string;
  sailLit: string;
  sailMid: string;
  sailShade: string;
  junkSailLit: string;
  junkSailMid: string;
  junkSailShade: string;
  vermilionLit: string;
  vermilionMid: string;
  vermilionDark: string;
  jadeLit: string;
  jadeMid: string;
  ironLit: string;
  ironMid: string;
  ironDark: string;
  brassLit: string;
  brassMid: string;
  brickLit: string;
  brickMid: string;
  brickDark: string;
  navalLit: string;
  navalMid: string;
  navalShade: string;
  navalDeep: string;
  stealthLit: string;
  stealthMid: string;
  stealthShade: string;
  hullRed: string;
  deckDark: string;
  deckMid: string;
  gunDark: string;
  gunMid: string;
  steelLit: string;
  steelMid: string;
  whiteTop: string;
  whiteLit: string;
  glassLit: string;
  glassMid: string;
  cyanGlow: string;
  amber: string;
  orangeLit: string;
  orangeMid: string;
  flameCore: string;
  flameMid: string;
  flameOuter: string;
  smoke: string;
  foam: string;
  foamSoft: string;
  subHalo: string;
  concLit: string;
  concMid: string;
  concShade: string;
}

export function getNavalMat(dim: boolean): NavalMat {
  return {
    edge: dim ? 'rgba(34, 35, 36, 0.64)' : 'rgba(22, 24, 28, 0.80)',
    edgeSoft: dim ? 'rgba(38, 39, 40, 0.44)' : 'rgba(26, 28, 32, 0.52)',
    woodLit: dim ? '#9e9588' : '#b8864e',
    woodMid: dim ? '#7c7469' : '#865b30',
    woodDark: dim ? '#524c44' : '#51341a',
    teakLit: dim ? '#a8a092' : '#cfa872',
    teakMid: dim ? '#888074' : '#a67f4c',
    sailLit: dim ? '#d4d2cc' : '#f7f3e8',
    sailMid: dim ? '#b5b2aa' : '#dcd3be',
    sailShade: dim ? '#8d8a82' : '#ada28d',
    junkSailLit: dim ? '#b8b09e' : '#dfb678',
    junkSailMid: dim ? '#968f80' : '#b88b4e',
    junkSailShade: dim ? '#6e685d' : '#7f5b2d',
    vermilionLit: dim ? '#9f7872' : '#d24d39',
    vermilionMid: dim ? '#7c5c57' : '#a23224',
    vermilionDark: dim ? '#543e3b' : '#6c1e16',
    jadeLit: dim ? '#7d928c' : '#58a88f',
    jadeMid: dim ? '#5a6e69' : '#337562',
    ironLit: dim ? '#888d92' : '#77828e',
    ironMid: dim ? '#61666b' : '#4a535e',
    ironDark: dim ? '#3a3d40' : '#262c33',
    brassLit: dim ? '#c7bfaa' : '#edd078',
    brassMid: dim ? '#9b9481' : '#ba943d',
    brickLit: dim ? '#967b74' : '#b66754',
    brickMid: dim ? '#765e58' : '#8b4738',
    brickDark: dim ? '#503f3b' : '#5e2c22',
    navalLit: dim ? '#adb3b8' : '#becad4',
    navalMid: dim ? '#848a90' : '#8999a8',
    navalShade: dim ? '#5d6368' : '#586878',
    navalDeep: dim ? '#404448' : '#374452',
    stealthLit: dim ? '#bec3c8' : '#d4dde5',
    stealthMid: dim ? '#92989e' : '#9aa8b6',
    stealthShade: dim ? '#666c72' : '#647382',
    hullRed: dim ? '#6e5452' : '#8f3932',
    deckDark: dim ? '#4e5154' : '#3e464e',
    deckMid: dim ? '#676b70' : '#59636e',
    gunDark: dim ? '#36393c' : '#24292f',
    gunMid: dim ? '#54585c' : '#48505a',
    steelLit: dim ? '#c2c7cc' : '#dce4ec',
    steelMid: dim ? '#92989e' : '#9ca7b2',
    whiteTop: dim ? '#d4d6d8' : '#f4f7fa',
    whiteLit: dim ? '#bcc0c4' : '#dfe6ed',
    glassLit: dim ? '#8ea0ab' : '#6ec2e6',
    glassMid: dim ? '#677882' : '#3b7fa4',
    cyanGlow: dim ? '#8ca8b0' : '#5be0f5',
    amber: dim ? '#c2b488' : '#f2c14e',
    orangeLit: dim ? '#b88f74' : '#f28735',
    orangeMid: dim ? '#906e58' : '#cc5c1e',
    flameCore: dim ? '#dcd5be' : '#fff4b8',
    flameMid: dim ? '#c49d74' : '#ff9a2e',
    flameOuter: dim ? '#9c6c5a' : '#df441f',
    smoke: dim ? 'rgba(92, 94, 96, 0.56)' : 'rgba(64, 68, 74, 0.62)',
    foam: dim ? 'rgba(206, 212, 218, 0.52)' : 'rgba(238, 250, 255, 0.82)',
    foamSoft: dim ? 'rgba(196, 204, 212, 0.34)' : 'rgba(220, 242, 252, 0.52)',
    subHalo: dim ? 'rgba(24, 34, 42, 0.42)' : 'rgba(12, 34, 52, 0.52)',
    concLit: dim ? '#b2afa8' : '#c6c0b4',
    concMid: dim ? '#918e88' : '#9f998d',
    concShade: dim ? '#6f6d68' : '#746f65',
  };
}

export function npoly(
  ctx: CanvasRenderingContext2D,
  pts: ReadonlyArray<readonly [number, number]>,
  fill: string,
  stroke?: string,
  lw = 0.58,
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

export function nseg(
  ctx: CanvasRenderingContext2D,
  x0: number,
  y0: number,
  x1: number,
  y1: number,
  stroke: string,
  lw: number,
): void {
  ctx.beginPath();
  ctx.moveTo(x0, y0);
  ctx.lineTo(x1, y1);
  ctx.strokeStyle = stroke;
  ctx.lineWidth = lw;
  ctx.lineCap = 'round';
  ctx.stroke();
}

export function ncircle(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  r: number,
  fill: string,
  stroke?: string,
  lw = 0.55,
): void {
  ctx.beginPath();
  ctx.arc(cx, cy, r, 0, Math.PI * 2);
  ctx.fillStyle = fill;
  ctx.fill();
  if (stroke) {
    ctx.strokeStyle = stroke;
    ctx.lineWidth = lw;
    ctx.stroke();
  }
}

export function nshadow(ctx: CanvasRenderingContext2D, cx: number, cy: number, rx: number, ry: number): void {
  ctx.fillStyle = 'rgba(20, 22, 24, 0.34)';
  ctx.beginPath();
  ctx.ellipse(cx, cy, rx, ry, 0, 0, Math.PI * 2);
  ctx.fill();
}

/** 通用水面单位双层涟漪 + 吃水投影 + 阵营/选中高亮（支持待机水波呼吸与航行扩浪） */
export function nwaterWake(
  ctx: CanvasRenderingContext2D,
  rx: number,
  ry: number,
  pal: TeamClothPalette,
  selected: boolean,
  target: boolean,
  cy = 2.0,
  opts?: AngledUnitPaintOpts,
): void {
  const idle = opts?.idle;
  const marchW = opts?.march ? Math.min(1, opts.march.front.weight) : 0;
  const wave = idle ? Math.sin(idle.wheel * 2.2) : marchW ? Math.sin(opts!.march!.front.phase * 1.4) : 0;
  const pulse = opts && (idle || marchW > 0.02) ? 1 + 0.032 * wave + marchW * 0.06 : 1;

  ctx.beginPath();
  ctx.ellipse(0, cy, rx * pulse, ry * pulse, 0, 0, Math.PI * 2);
  ctx.strokeStyle = selected ? '#1f6c96' : target ? '#c4322b' : 'rgba(238, 250, 255, 0.64)';
  ctx.lineWidth = selected || target ? 1.8 : 0.95;
  ctx.stroke();

  // 航行时追加一道向外扩散的淡白涌浪环
  if (marchW > 0.05) {
    const exp = (opts!.march!.travel * 0.04) % 1;
    ctx.save();
    ctx.globalAlpha *= (1 - exp) * 0.45 * marchW;
    ctx.beginPath();
    ctx.ellipse(-exp * 3.5, cy + 0.2, rx * (1.02 + exp * 0.2), ry * (1.02 + exp * 0.22), 0, 0, Math.PI * 2);
    ctx.strokeStyle = 'rgba(232, 250, 255, 0.85)';
    ctx.lineWidth = 0.85;
    ctx.stroke();
    ctx.restore();
  }

  ctx.beginPath();
  ctx.ellipse(0, cy - 0.3, rx * 0.84, ry * 0.82, 0, 0, Math.PI * 2);
  ctx.fillStyle = 'rgba(14, 38, 56, 0.36)';
  ctx.fill();
  ctx.strokeStyle = pal.ring;
  ctx.lineWidth = 0.9;
  ctx.stroke();
}

/** 潜艇专用水下深海暗影水圈（低对比半透明潜行底环 + 声纳扫描脉动） */
export function nsubWake(
  ctx: CanvasRenderingContext2D,
  rx: number,
  ry: number,
  pal: TeamClothPalette,
  selected: boolean,
  target: boolean,
  m: NavalMat,
  opts?: AngledUnitPaintOpts,
): void {
  const phase = opts?.idle ? opts.idle.wheel * 1.9 : opts?.march ? opts.march.front.phase : 0;
  const active = !!(opts?.idle || opts?.march);

  // 深层水下暗影轮廓晕
  ctx.beginPath();
  ctx.ellipse(0, 1.4, rx + 1.8, ry + 1.2, 0, 0, Math.PI * 2);
  ctx.fillStyle = m.subHalo;
  ctx.fill();

  // 主动声纳扩散细环
  if (active) {
    const p = (phase * 0.22) % 1;
    ctx.save();
    ctx.globalAlpha *= (1 - p) * 0.38;
    ctx.beginPath();
    ctx.ellipse(0, 1.5, rx * (0.65 + p * 0.52), ry * (0.65 + p * 0.52), 0, 0, Math.PI * 2);
    ctx.strokeStyle = m.cyanGlow;
    ctx.lineWidth = 0.85;
    ctx.stroke();
    ctx.restore();
  }

  // 细虚线声纳/潜航阵营环（与水面实线涟漪区分）
  ctx.save();
  ctx.setLineDash([3.2, 2.4]);
  if (active) ctx.lineDashOffset = -phase * 2.2;
  ctx.beginPath();
  ctx.ellipse(0, 1.5, rx, ry, 0, 0, Math.PI * 2);
  ctx.strokeStyle = selected ? '#5be0f5' : target ? '#e0483e' : pal.ring;
  ctx.lineWidth = selected || target ? 1.65 : 1.05;
  ctx.stroke();
  ctx.restore();
}

/** 覆盖在潜艇水下剪影之上的半透明海面水幕、流动折射光带与连续上升气泡 */
export function nsubWaterVeil(
  ctx: CanvasRenderingContext2D,
  rx: number,
  ry: number,
  cy: number,
  _m: NavalMat,
  dim: boolean,
  opts?: AngledUnitPaintOpts,
): void {
  const phase = opts?.idle ? opts.idle.wheel * 2.1 : opts?.march ? opts.march.front.phase * 1.5 : 0;
  const marchW = opts?.march ? Math.min(1, opts.march.front.weight) : 0;
  const active = !!(opts?.idle || opts?.march);
  const drift = active ? Math.sin(phase) * 1.35 : 0;

  // 1. 盖在艇体之上的半透明海蓝水膜，把艇身视觉压进水下
  ctx.save();
  ctx.beginPath();
  ctx.ellipse(0, cy, rx, ry, 0, 0, Math.PI * 2);
  ctx.fillStyle = dim ? 'rgba(62, 82, 96, 0.34)' : 'rgba(38, 114, 154, 0.34)';
  ctx.fill();

  // 2. 穿过艇体上方的海面波纹折光线（随海浪缓慢流淌）
  ctx.strokeStyle = dim ? 'rgba(182, 196, 206, 0.30)' : 'rgba(166, 228, 252, 0.44)';
  ctx.lineWidth = 0.85;
  ctx.lineCap = 'round';
  for (const [x0, y0, cx, cy2, x1, y1] of [
    [-rx * 0.72 + drift, cy - ry * 0.38, -rx * 0.12 + drift * 0.7, cy - ry * 0.72, rx * 0.48 + drift * 0.5, cy - ry * 0.28],
    [-rx * 0.56 - drift * 0.7, cy + ry * 0.14, rx * 0.08 - drift * 0.5, cy - ry * 0.18, rx * 0.72 - drift * 0.4, cy + ry * 0.22],
    [-rx * 0.35 + drift * 0.5, cy + ry * 0.52, rx * 0.22 + drift * 0.4, cy + ry * 0.28, rx * 0.62 + drift * 0.3, cy + ry * 0.58],
  ] as const) {
    ctx.beginPath();
    ctx.moveTo(x0, y0);
    ctx.quadraticCurveTo(cx, cy2, x1, y1);
    ctx.stroke();
  }

  // 3. 尾桨与压载水舱冒出的连续上升气泡（航行时向艇尾斜飘）
  const bubbleColor = dim ? 'rgba(200, 212, 220, 0.42)' : 'rgba(216, 246, 255, 0.66)';
  const seeds: readonly [number, number, number, number][] = [
    [-rx * 0.78, cy - 0.6, 0.82, 0.0],
    [-rx * 0.64, cy - 1.2, 0.58, 0.27],
    [-rx * 0.88, cy - 1.0, 0.48, 0.55],
    [rx * 0.32, cy - 1.4, 0.52, 0.78],
  ];
  for (const [bx, by, br, off] of seeds) {
    const p = active ? (phase * 0.32 + off) % 1 : 0.35;
    const x = bx - (active ? p * (1.2 + marchW * 4.5) : 0);
    const y = by - (active ? p * 3.8 : 1.2);
    ctx.save();
    if (active) ctx.globalAlpha *= Math.sin(Math.PI * p);
    ncircle(ctx, x, y, br * (0.75 + p * 0.35), bubbleColor);
    ctx.restore();
  }
  ctx.restore();
}

/** 潜望镜破水处的水面同心涟漪与细长羽状尾迹（航行时尾流动态拉长闪烁） */
export function nsubPeriscopeBreak(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  m: NavalMat,
  wakeLen = 11.5,
  opts?: AngledUnitPaintOpts,
): void {
  const marchW = opts?.march ? Math.min(1, opts.march.front.weight) : 0;
  const phase = opts?.idle ? opts.idle.wheel * 2.4 : opts?.march ? opts.march.front.phase * 1.8 : 0;
  const dynLen = wakeLen * (1 + marchW * 0.55 + (opts?.idle ? Math.sin(phase) * 0.08 : 0));

  // 破水点细长 V 字羽状尾流（向舰尾左延伸）
  nseg(ctx, x + 0.8, y, x - dynLen, y - 1.5 - marchW * 0.5, m.foamSoft, 0.95);
  nseg(ctx, x + 0.8, y, x - dynLen * 0.92, y + 1.8 + marchW * 0.5, m.foamSoft, 0.95);
  nseg(ctx, x + 0.6, y, x - dynLen * 0.48, y - 0.4, m.foam, 1.15);
  // 破水同心椭圆涟漪
  const rp = opts?.idle || marchW > 0.02 ? 1 + 0.14 * Math.sin(phase * 1.2) : 1;
  ctx.beginPath();
  ctx.ellipse(x, y, 3.6 * rp, 1.35 * rp, 0, 0, Math.PI * 2);
  ctx.strokeStyle = m.foam;
  ctx.lineWidth = 0.85;
  ctx.stroke();
}

/** 船艏破浪与船尾白沫（航行时激起翻涌浪花与长尾流，待机时柔和拍岸呼吸） */
export function nbowFoam(
  ctx: CanvasRenderingContext2D,
  bowX: number,
  sternX: number,
  y: number,
  m: NavalMat,
  opts?: AngledUnitPaintOpts,
): void {
  const marchW = opts?.march ? Math.min(1, opts.march.front.weight) : 0;
  const phase = opts?.idle ? opts.idle.wheel * 2.5 : opts?.march ? opts.march.front.phase * 2.0 : 0;
  const lap = opts?.idle || marchW > 0.02 ? Math.sin(phase) * 0.45 : 0;
  const spray = 1 + marchW * 0.85;

  nseg(ctx, bowX - 2.6, y, bowX + (2.6 + lap) * spray, y - 2.2 * spray, m.foam, 1.25 + marchW * 0.45);
  nseg(ctx, bowX - 2.6, y, bowX + (1.8 - lap * 0.6) * spray, y + 1.8 * spray, m.foam, 1.15 + marchW * 0.4);
  nseg(ctx, sternX + 1.0, y + 0.8, sternX - (3.6 + marchW * 5.2 + lap * 0.8), y + 1.8, m.foamSoft, 1.1 + marchW * 0.5);

  // 航行破浪飞沫水珠
  if (marchW > 0.08) {
    ctx.save();
    for (let i = 0; i < 3; i++) {
      const p = (phase * 0.35 + i * 0.33) % 1;
      ctx.globalAlpha = (1 - p) * 0.82 * marchW;
      ncircle(ctx, bowX + 1.4 - p * 5.8, y - 0.6 - Math.sin(Math.PI * p) * (2.2 + i * 0.6), 0.72 + (1 - p) * 0.45, m.foam);
    }
    ctx.restore();
  }
}

/** 舰船阵营海军旗（迎风猎猎翻卷，航行时向舰尾强劲飘扬） */
export function ndrawFlag(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  pal: TeamClothPalette,
  edge: string,
  dir: -1 | 1 = -1,
  opts?: AngledUnitPaintOpts,
): void {
  const wind = (opts?.idle?.wind ?? 0) + (opts?.march ? opts.march.front.weight * 1.1 : 0);
  const wave = opts?.idle ? Math.sin(opts.idle.wheel * 4.4 + x * 0.4) : opts?.march ? Math.sin(opts.march.front.phase * 2.2) : 0;
  const tipDy = opts?.idle || opts?.march ? wind * 0.55 + wave * 0.68 : 0;
  const midDy = tipDy * 0.45;

  const x1 = x + dir * w;
  const xMid = x + dir * w * 0.52;
  const notch = x + dir * w * 0.82;
  npoly(ctx, [
    [x, y],
    [xMid, y + h * 0.08 + midDy],
    [x1, y + h * 0.16 + tipDy],
    [notch, y + h * 0.52 + tipDy * 0.8],
    [x1, y + h * 0.88 + tipDy],
    [xMid, y + h * 0.92 + midDy],
    [x, y + h],
  ], pal.mid, edge, 0.4);
  npoly(ctx, [
    [x, y + 0.15],
    [xMid, y + h * 0.14 + midDy],
    [xMid, y + h * 0.86 + midDy],
    [x, y + h - 0.15],
  ], pal.lit);
}

/** 通用双联/三联海军炮塔（支持开火炮管轴向后坐、炮口炽焰与待机微幅警戒扫瞄） */
export function ndrawTurret(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  barrels: 1 | 2 | 3,
  barrelLen: number,
  dir: 1 | -1,
  m: NavalMat,
  hullLit = m.navalLit,
  hullShade = m.navalShade,
  opts?: AngledUnitPaintOpts,
  turretIdx = 0,
): void {
  const j = opts?.pose?.joints;
  const limb = j ? (turretIdx % 2 === 0 ? j.front : j.back) : undefined;
  const kick = Math.min(1, (limb?.kick ?? 0) + (opts?.pose?.kick ?? 0) * 0.65);
  const recoil = kick * Math.min(3.4, barrelLen * 0.34);
  const elev = opts?.idle ? Math.sin(opts.idle.wheel * 0.9 + turretIdx * 1.4) * 0.035 : 0;

  const hw = w * 0.5;
  npoly(ctx, [
    [x - hw, y],
    [x - hw * 0.85, y - h],
    [x + hw * 0.85, y - h],
    [x + hw, y],
  ], hullLit, m.edge, 0.55);
  npoly(ctx, [
    [x + (dir > 0 ? hw * 0.1 : -hw * 0.85), y - h],
    [x + (dir > 0 ? hw * 0.85 : -hw * 0.1), y - h],
    [x + (dir > 0 ? hw : -hw * 0.1), y],
    [x + (dir > 0 ? hw * 0.1 : -hw), y],
  ], hullShade);

  const offsets = barrels === 1 ? [0] : barrels === 2 ? [-0.65, 0.65] : [-1.05, 0, 1.05];
  const bx0 = x + dir * (hw * 0.72);
  for (const off of offsets) {
    const by0 = y - h * 0.58 + off * 0.72;
    const len = Math.max(2.2, barrelLen - recoil);
    const bx1 = bx0 + dir * len;
    const by1 = by0 - len * (0.34 + elev);
    nseg(ctx, bx0, by0, bx1, by1, m.edge, barrels === 3 ? 1.55 : 1.75);
    nseg(ctx, bx0, by0, bx1, by1, m.gunMid, barrels === 3 ? 0.85 : 1.0);

    // 齐射瞬间炮口炽亮闪光
    if (kick > 0.18 && dir > 0) {
      ctx.save();
      ctx.globalAlpha *= kick * 0.92;
      ncircle(ctx, bx1 + dir * 1.2, by1 - 0.4, 1.65 * kick, '#ffbf46');
      ncircle(ctx, bx1 + dir * 0.8, by1 - 0.3, 0.9 * kick, '#fff7c4');
      ctx.restore();
    }
  }
}

/** 航母/两栖攻击舰甲板停放微型舰载机（支持螺旋桨转动、尾喷微光与开火弹射滑跑） */
export function ndrawDeckPlane(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  s: number,
  swept: boolean,
  m: NavalMat,
  pal: TeamClothPalette,
  opts?: AngledUnitPaintOpts,
  launchIdx = 0,
): void {
  const j = opts?.pose?.joints;
  const strike = j ? Math.max(j.front.kick, j.front.release, j.back.kick) : 0;
  const slide = launchIdx === 0 && strike > 0.05 ? strike * 4.5 : 0;
  const lift = launchIdx === 0 && strike > 0.35 ? -(strike - 0.35) * 3.8 : 0;

  ctx.save();
  ctx.translate(x + slide, y + lift);
  ctx.scale(s, s);
  if (swept) {
    // 喷气机甲板热机/弹射尾焰微光
    if (opts?.idle || opts?.march || strike > 0.05) {
      const glowA = strike > 0.05 ? 0.85 : 0.25 + 0.2 * Math.sin((opts?.idle?.wheel ?? 0) * 6 + launchIdx * 2);
      ctx.save();
      ctx.globalAlpha *= glowA;
      ctx.fillStyle = strike > 0.05 ? '#ffbe42' : '#5be0f5';
      ctx.beginPath();
      ctx.ellipse(-4.6 - strike * 2.2, 0.55, 1.8 + strike * 2.4, 0.55, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }
    npoly(ctx, [[-3.6, 0.2], [3.6, -0.6], [2.6, 0.4], [-3.2, 0.9]], m.stealthLit, m.edge, 0.42);
    npoly(ctx, [[-1.6, -2.5], [1.0, -0.2], [-0.4, 2.2], [-2.2, 1.8], [-0.8, 0.2], [-2.5, -2.0]], m.stealthMid, m.edge, 0.4);
    npoly(ctx, [[0.8, -0.5], [2.4, -0.5], [2.0, 0.1], [0.6, 0.1]], m.glassLit);
    nseg(ctx, -3.2, 0.2, -3.6, -1.3, pal.lit, 0.9);
  } else {
    npoly(ctx, [[-3.2, 0.1], [3.2, -0.4], [2.6, 0.5], [-3.0, 0.8]], m.navalLit, m.edge, 0.42);
    npoly(ctx, [[-0.4, -2.6], [1.2, -2.4], [0.4, 2.5], [-1.2, 2.3]], m.navalMid, m.edge, 0.4);
    npoly(ctx, [[-0.4, -0.3], [1.2, -0.4], [1.0, 0.2], [-0.4, 0.2]], pal.lit);
    nseg(ctx, -2.8, 0.2, -3.1, -1.1, pal.mid, 0.85);
    // 螺旋桨待机慢转/起飞快转残影
    if (opts?.idle || opts?.march || strike > 0.05) {
      const spin = (opts?.idle?.wheel ?? 0) * 14 + launchIdx * 2.1 + strike * 16;
      const pr = 1.25 * (0.65 + 0.35 * Math.abs(Math.sin(spin)));
      nseg(ctx, 3.4, -0.2 - pr, 3.4, -0.2 + pr, 'rgba(230, 240, 245, 0.72)', 0.65);
    }
  }
  ctx.restore();
}
