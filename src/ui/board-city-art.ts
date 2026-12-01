import type { City } from '../core/types.ts';

type Point = readonly [number, number];
export type CityPt = (u: number, v: number, dz?: number) => Point;
type Polygon = (ctx: CanvasRenderingContext2D, points: readonly Point[], fill: string, edge?: string, lineWidth?: number) => void;
type StrokeLine = (ctx: CanvasRenderingContext2D, a: Point, b: Point, color: string, width?: number) => void;

/** 城市受损四档：0=常态(满血) 1=受损(≥50%血) 2=重创(<50%血) 3=废墟(0血) */
type CityDamageStage = 0 | 1 | 2 | 3;

export function cityDamageStage(city: City): CityDamageStage {
  if (city.ruined) return 3;
  if (city.statsKnown === false) return 0;
  if (city.maxHp > 0 && city.hp < city.maxHp) {
    return city.hp >= city.maxHp * 0.5 ? 1 : 2;
  }
  return 0;
}

export function createCityArtwork(polygon: Polygon, strokeLine: StrokeLine) {
  /** 斜俯视 3D 方体建筑块（真 3D 透视 + 360° 旋转，按屏幕绕向精确剔除背面） */
  function isoBox(
    ctx: CanvasRenderingContext2D,
    pt: CityPt,
    u0: number,
    v0: number,
    u1: number,
    v1: number,
    z0: number,
    z1: number,
    topCol: string,
    eastCol: string,
    southCol: string,
    edgeCol?: string,
  ): void {
    const bNW = pt(u0, v0, z0);
    const bNE = pt(u1, v0, z0);
    const bSE = pt(u1, v1, z0);
    const bSW = pt(u0, v1, z0);
    const tNW = pt(u0, v0, z1);
    const tNE = pt(u1, v0, z1);
    const tSE = pt(u1, v1, z1);
    const tSW = pt(u0, v1, z1);
    if (tSE[0] < tNE[0]) polygon(ctx, [tNE, tSE, bSE, bNE], eastCol, edgeCol, 0.7);
    if (tNW[0] < tSW[0]) polygon(ctx, [tNW, tSW, bSW, bNW], eastCol, edgeCol, 0.7);
    if (tSW[0] < tSE[0]) polygon(ctx, [tSW, tSE, bSE, bSW], southCol, edgeCol, 0.7);
    if (tNE[0] < tNW[0]) polygon(ctx, [tNW, tNE, bNE, bNW], southCol, edgeCol, 0.7);
    polygon(ctx, [tNW, tNE, tSE, tSW], topCol, edgeCol, 0.7);
  }

  /** 斜俯视 3D 双坡顶房屋（带山墙面与受光/背光双坡屋面，适配真 3D 透视与 360° 旋转） */
  function isoGable(
    ctx: CanvasRenderingContext2D,
    pt: CityPt,
    u0: number,
    v0: number,
    u1: number,
    v1: number,
    z0: number,
    wallH: number,
    roofH: number,
    ridgeAlongU: boolean,
    wallE: string,
    wallS: string,
    roofLit: string,
    roofShade: string,
    edgeCol = '#3b342848',
  ): void {
    const zW = z0 + wallH;
    const zR = zW + roofH;
    const bNW = pt(u0, v0, z0);
    const bNE = pt(u1, v0, z0);
    const bSE = pt(u1, v1, z0);
    const bSW = pt(u0, v1, z0);
    const tNW = pt(u0, v0, zW);
    const tNE = pt(u1, v0, zW);
    const tSE = pt(u1, v1, zW);
    const tSW = pt(u0, v1, zW);

    const eastVis = tSE[0] < tNE[0];
    const westVis = tNW[0] < tSW[0];
    const southVis = tSW[0] < tSE[0];
    const northVis = tNE[0] < tNW[0];

    if (eastVis) polygon(ctx, [tNE, tSE, bSE, bNE], wallE, edgeCol, 0.65);
    if (westVis) polygon(ctx, [tNW, tSW, bSW, bNW], wallE, edgeCol, 0.65);
    if (southVis) polygon(ctx, [tSW, tSE, bSE, bSW], wallS, edgeCol, 0.65);
    if (northVis) polygon(ctx, [tNW, tNE, bNE, bNW], wallS, edgeCol, 0.65);

    if (ridgeAlongU) {
      const vm = (v0 + v1) * 0.5;
      const rW = pt(u0, vm, zR);
      const rE = pt(u1, vm, zR);
      if (eastVis) polygon(ctx, [tNE, tSE, rE], wallE, edgeCol, 0.6);
      if (westVis) polygon(ctx, [tNW, tSW, rW], wallE, edgeCol, 0.6);
      if (southVis || !northVis) {
        polygon(ctx, [tNW, tNE, rE, rW], roofLit, edgeCol, 0.65);
        polygon(ctx, [rW, rE, tSE, tSW], roofShade, edgeCol, 0.65);
      } else {
        polygon(ctx, [rW, rE, tSE, tSW], roofShade, edgeCol, 0.65);
        polygon(ctx, [tNW, tNE, rE, rW], roofLit, edgeCol, 0.65);
      }
      strokeLine(ctx, rW, rE, '#ffffff55', 0.85);
    } else {
      const um = (u0 + u1) * 0.5;
      const rN = pt(um, v0, zR);
      const rS = pt(um, v1, zR);
      if (southVis) polygon(ctx, [tSW, tSE, rS], wallS, edgeCol, 0.6);
      if (northVis) polygon(ctx, [tNW, tNE, rN], wallS, edgeCol, 0.6);
      if (eastVis || !westVis) {
        polygon(ctx, [tNW, rN, rS, tSW], roofLit, edgeCol, 0.65);
        polygon(ctx, [rN, tNE, tSE, rS], roofShade, edgeCol, 0.65);
      } else {
        polygon(ctx, [rN, tNE, tSE, rS], roofShade, edgeCol, 0.65);
        polygon(ctx, [tNW, rN, rS, tSW], roofLit, edgeCol, 0.65);
      }
      strokeLine(ctx, rN, rS, '#ffffff55', 0.85);
    }
  }

  /** 斜俯视 3D 圆柱/锥台（烟囱、圆塔、水塔、储罐，适配全 360° 旋转） */
  function isoCylinder(
    ctx: CanvasRenderingContext2D,
    pt: CityPt,
    cu: number,
    cv: number,
    rBot: number,
    rTop: number,
    z0: number,
    z1: number,
    litCol: string,
    midCol: string,
    shadeCol: string,
    topCol: string,
    edgeCol = '#3b342844',
  ): void {
    const segs = 6;
    const bot: Point[] = [];
    const top: Point[] = [];
    for (let i = 0; i < segs; i++) {
      const ang = (i / segs) * Math.PI * 2 + Math.PI / 6;
      bot.push(pt(cu + Math.cos(ang) * rBot, cv + Math.sin(ang) * rBot, z0));
      top.push(pt(cu + Math.cos(ang) * rTop, cv + Math.sin(ang) * rTop, z1));
    }
    const center = pt(cu, cv, z0);
    const quads = Array.from({ length: segs }, (_, i) => {
      const next = (i + 1) % segs;
      const mx = (bot[i]![0] + bot[next]![0]) * 0.5;
      const my = (bot[i]![1] + bot[next]![1]) * 0.5;
      return { i, next, mx, my };
    })
      .filter((q) => q.my >= center[1] - 0.5)
      .sort((a, b) => a.my - b.my);
    for (const q of quads) {
      const col = q.mx < center[0] - 1 ? litCol : q.mx > center[0] + 1 ? shadeCol : midCol;
      polygon(ctx, [top[q.i]!, top[q.next]!, bot[q.next]!, bot[q.i]!], col, edgeCol, 0.55);
    }
    polygon(ctx, top, topCol, edgeCol, 0.65);
  }

  /** 斜俯视 3D 圆锥茅草屋/尖顶圆塔 */
  function isoConicalHut(
    ctx: CanvasRenderingContext2D,
    pt: CityPt,
    cu: number,
    cv: number,
    r: number,
    z0: number,
    wallH: number,
    roofH: number,
    wallLit: string,
    wallShade: string,
    roofLit: string,
    roofMid: string,
    roofShade: string,
  ): void {
    const zW = z0 + wallH;
    const apex = pt(cu, cv, zW + roofH);
    const eaveR = r * 1.18;
    const segs = 8;
    const bPts: Point[] = [];
    const wPts: Point[] = [];
    const rPts: Point[] = [];
    for (let i = 0; i < segs; i++) {
      const ang = (i / segs) * Math.PI * 2;
      bPts.push(pt(cu + Math.cos(ang) * r, cv + Math.sin(ang) * r, z0));
      wPts.push(pt(cu + Math.cos(ang) * r, cv + Math.sin(ang) * r, zW));
      rPts.push(pt(cu + Math.cos(ang) * eaveR, cv + Math.sin(ang) * eaveR, zW - 0.3));
    }
    // 矮圆墙（朝前 4 面）
    for (const i of [0, 1, 2, 3]) {
      const n = (i + 1) % segs;
      polygon(ctx, [wPts[i]!, wPts[n]!, bPts[n]!, bPts[i]!], i >= 2 ? wallLit : wallShade, '#4d3b2433', 0.5);
    }
    // 锥形屋顶（由背向前）
    const order = [5, 6, 4, 7, 3, 0, 2, 1];
    for (const i of order) {
      const n = (i + 1) % segs;
      const col = i === 3 || i === 4 || i === 5 ? roofLit : i === 2 || i === 6 ? roofMid : roofShade;
      polygon(ctx, [apex, rPts[i]!, rPts[n]!], col, '#4a3b2226', 0.45);
    }
  }

  /** 阵营旗帜（支持按受损档位倾斜、残破、折断） */
  function isoBanner(
    ctx: CanvasRenderingContext2D,
    pt: CityPt,
    u: number,
    v: number,
    z0: number,
    poleH: number,
    teamCol: string,
    lightCol: string,
    rect = false,
    stage: CityDamageStage = 0,
  ): void {
    if (stage >= 3) return;
    const tiltU = stage === 1 ? 0.032 : stage === 2 ? 0.075 : 0;
    const hScale = stage === 1 ? 0.92 : stage === 2 ? 0.56 : 1;
    const base = pt(u, v, z0);
    const tip = pt(u + tiltU, v + tiltU * 0.4, z0 + poleH * hScale);
    strokeLine(ctx, base, tip, stage === 2 ? '#3b3329' : '#4e4232', 1.15);
    if (stage === 2) {
      // 重创：折断残旗（深暗撕裂布角）
      polygon(ctx, [
        tip,
        [tip[0] + 4.4, tip[1] + 2.2],
        [tip[0] + 2.5, tip[1] + 3.4],
        [tip[0], tip[1] + 3.1],
      ], teamCol, '#2e251c66', 0.55);
      return;
    }
    if (rect) {
      if (stage === 1) {
        polygon(ctx, [
          tip,
          [tip[0] + 6.4, tip[1] + 1.1],
          [tip[0] + 4.8, tip[1] + 2.7],
          [tip[0] + 5.7, tip[1] + 4.2],
          [tip[0], tip[1] + 4.0],
        ], teamCol, '#2e251c55', 0.55);
      } else {
        polygon(ctx, [
          tip,
          [tip[0] + 6.8, tip[1] + 1.0],
          [tip[0] + 5.6, tip[1] + 4.4],
          [tip[0], tip[1] + 4.2],
        ], teamCol, '#2e251c44', 0.55);
      }
      strokeLine(ctx, [tip[0] + 0.6, tip[1] + 1.1], [tip[0] + 5.2, tip[1] + 1.8], lightCol, 0.75);
    } else {
      polygon(ctx, [
        tip,
        [tip[0] + (stage === 1 ? 6.2 : 7.2), tip[1] + 2.0],
        [tip[0], tip[1] + 3.8],
      ], teamCol, '#2e251c44', 0.55);
    }
  }

  /** 地面/屋顶烟熏焦斑 */
  function isoScorch(
    ctx: CanvasRenderingContext2D,
    pt: CityPt,
    u: number,
    v: number,
    z: number,
    rx: number,
    ry: number,
    alpha = 0.45,
  ): void {
    const [sx, sy] = pt(u, v, z);
    ctx.fillStyle = `rgba(38,32,27,${alpha})`;
    ctx.beginPath();
    ctx.ellipse(sx, sy, rx, ry, -0.15, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = `rgba(24,20,17,${alpha * 0.65})`;
    ctx.beginPath();
    ctx.ellipse(sx, sy, rx * 0.55, ry * 0.55, 0.1, 0, Math.PI * 2);
    ctx.fill();
  }

  /** 墙体/地表结构裂纹折线 */
  function isoCrack(ctx: CanvasRenderingContext2D, pt: CityPt, nodes: ReadonlyArray<readonly [number, number, number]>, color = '#2f2923aa', width = 0.95): void {
    if (nodes.length < 2) return;
    ctx.beginPath();
    const first = pt(nodes[0]![0], nodes[0]![1], nodes[0]![2]);
    ctx.moveTo(first[0], first[1]);
    for (let i = 1; i < nodes.length; i++) {
      const p = pt(nodes[i]![0], nodes[i]![1], nodes[i]![2]);
      ctx.lineTo(p[0], p[1]);
    }
    ctx.strokeStyle = color;
    ctx.lineWidth = width;
    ctx.stroke();
  }

  /** 材质化 3D 碎石/残木/碎砖瓦砾堆 */
  function isoRubble(
    ctx: CanvasRenderingContext2D,
    pt: CityPt,
    u: number,
    v: number,
    z: number,
    size: number,
    topCol: string,
    rightCol: string,
    leftCol: string,
  ): void {
    isoBox(ctx, pt, u - size, v - size * 0.85, u + size, v + size * 0.85, z, z + 1.0 + size * 18, topCol, rightCol, leftCol, '#2e261f55');
  }

  /** 重创状态明火与火星（克制的低多边形风格化火焰，一眼区分重创与熄灭废墟） */
  function isoFire(ctx: CanvasRenderingContext2D, pt: CityPt, u: number, v: number, z: number, scale = 1): void {
    const [fx, fy] = pt(u, v, z);
    const s = scale;
    // 暖橙火光晕
    ctx.fillStyle = 'rgba(232,114,42,0.28)';
    ctx.beginPath();
    ctx.ellipse(fx, fy - 1.2 * s, 4.4 * s, 2.8 * s, 0, 0, Math.PI * 2);
    ctx.fill();
    // 外焰（朱橙）
    polygon(ctx, [
      [fx - 2.6 * s, fy + 0.8 * s],
      [fx - 1.4 * s, fy - 2.6 * s],
      [fx - 0.1 * s, fy - 5.2 * s],
      [fx + 1.3 * s, fy - 2.8 * s],
      [fx + 2.5 * s, fy + 0.8 * s],
      [fx, fy + 1.4 * s],
    ], '#dc5c28');
    // 副火舌
    polygon(ctx, [
      [fx + 0.8 * s, fy + 0.5 * s],
      [fx + 2.1 * s, fy - 2.9 * s],
      [fx + 3.0 * s, fy + 0.4 * s],
    ], '#e5782d');
    // 内焰（亮金黄）
    polygon(ctx, [
      [fx - 1.3 * s, fy + 0.5 * s],
      [fx, fy - 3.0 * s],
      [fx + 1.3 * s, fy + 0.5 * s],
    ], '#f8cf68');
  }

  /** 受损/重创风格化上升烟团（与时代四蒸汽团同一椭圆几何语言） */
  function isoSmoke(ctx: CanvasRenderingContext2D, pt: CityPt, u: number, v: number, z: number, scale = 1, heavy = false): void {
    const s = scale;
    const puffs = heavy
      ? [
          [0, 0, 0, 3.3 * s, 2.1 * s, 0.58, '58,54,50'],
          [0.05, -0.04, 3.6 * s, 4.2 * s, 2.5 * s, 0.48, '74,70,66'],
          [0.12, -0.09, 7.2 * s, 4.8 * s, 2.8 * s, 0.34, '96,92,88'],
          [0.19, -0.14, 10.6 * s, 4.0 * s, 2.2 * s, 0.20, '118,114,110'],
        ] as const
      : [
          [0, 0, 0, 2.5 * s, 1.6 * s, 0.42, '130,126,120'],
          [0.05, -0.04, 2.8 * s, 3.2 * s, 1.9 * s, 0.30, '154,150,144'],
          [0.10, -0.08, 5.5 * s, 2.8 * s, 1.6 * s, 0.18, '176,172,166'],
        ] as const;
    for (const [du, dv, dz, rx, ry, a, rgb] of puffs) {
      const [sx, sy] = pt(u + du, v + dv, z + dz);
      ctx.fillStyle = `rgba(${rgb},${a})`;
      ctx.beginPath();
      ctx.ellipse(sx, sy, rx, ry, -0.22, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  /** 通用废墟城池（时代六至八暂用） */
  function paintCityRuined(ctx: CanvasRenderingContext2D, pt: CityPt, outline: string): void {
    isoBox(ctx, pt, 0, 0, 1, 1, 0, 2.5, '#aba18e', '#766d5d', '#8e8473', '#49413588');
    polygon(ctx, [pt(0.12, 0.12, 2.55), pt(0.88, 0.12, 2.55), pt(0.88, 0.88, 2.55), pt(0.12, 0.88, 2.55)], '#7b7468');
    // 残破焦土与三处断墙
    polygon(ctx, [pt(0.28, 0.34, 2.6), pt(0.64, 0.24, 2.6), pt(0.74, 0.66, 2.6), pt(0.32, 0.72, 2.6)], '#534d44');
    isoBox(ctx, pt, 0.12, 0.14, 0.44, 0.26, 2.5, 6.4, '#c0b5a1', '#7d7362', '#9c917e', '#49413577');
    isoBox(ctx, pt, 0.62, 0.18, 0.84, 0.42, 2.5, 5.2, '#b5aa96', '#726959', '#8f8472', '#49413577');
    isoBox(ctx, pt, 0.18, 0.62, 0.46, 0.82, 2.5, 4.8, '#b8ad98', '#756c5c', '#938876', '#49413577');
    // 碎石块
    isoBox(ctx, pt, 0.54, 0.56, 0.68, 0.70, 2.5, 3.8, '#c5bba8', '#837967', '#a09582');
    const baseOutline = [pt(0, 0, 2.6), pt(1, 0, 2.6), pt(1, 1, 2.6), pt(0, 1, 2.6)];
    ctx.beginPath();
    ctx.moveTo(...baseOutline[0]!);
    for (const p of baseOutline.slice(1)) ctx.lineTo(...p);
    ctx.closePath();
    ctx.strokeStyle = outline;
    ctx.lineWidth = 2.0;
    ctx.stroke();
  }

  /**
   * 时代 1 · 青铜时代（Bronze Age）：
   * 暖土夯土矮台基 + 尖头原木木栅栏围墙 + 夯土茅草大屋 + 三座圆锥顶草庐 + 青铜绿祭坛火鼎，
   * 轮廓低矮质朴，暖黄草色与原木色调极具古拙部落感。
   */
  function paintCityBronze(
    ctx: CanvasRenderingContext2D,
    pt: CityPt,
    teamCol: string,
    lightCol: string,
    stage: CityDamageStage = 0,
  ): void {
    // 1. 低矮夯土台基与黄土村道（随受损逐级焦暗）
    const baseTop = stage >= 3 ? '#aa9977' : stage === 2 ? '#c2ae7f' : '#d5c08f';
    const baseRight = stage >= 3 ? '#776647' : stage === 2 ? '#8a7249' : '#9a8052';
    const baseLeft = stage >= 3 ? '#8d7a56' : stage === 2 ? '#a2885b' : '#b59967';
    isoBox(ctx, pt, 0, 0, 1, 1, 0, 3.2, baseTop, baseRight, baseLeft, '#66513177');
    polygon(ctx, [pt(0.06, 0.06, 3.25), pt(0.94, 0.06, 3.25), pt(0.94, 0.94, 3.25), pt(0.06, 0.94, 3.25)], stage >= 3 ? '#9f8f6e' : stage === 2 ? '#b8a374' : '#cbb482');
    // 村内泥土小径
    const roadCol = stage >= 3 ? '#b2a281' : stage === 2 ? '#c9b88e' : '#dfd0a5';
    polygon(ctx, [pt(0.42, 0.12, 3.3), pt(0.56, 0.12, 3.3), pt(0.60, 0.94, 3.3), pt(0.44, 0.94, 3.3)], roadCol);
    polygon(ctx, [pt(0.10, 0.48, 3.3), pt(0.90, 0.44, 3.3), pt(0.90, 0.58, 3.3), pt(0.10, 0.60, 3.3)], roadCol);

    if (stage >= 1) {
      isoScorch(ctx, pt, 0.68, 0.62, 3.32, 6.2, 3.4, stage === 1 ? 0.25 : 0.46);
    }
    if (stage >= 2) {
      isoScorch(ctx, pt, 0.34, 0.34, 3.32, 9.5, 5.2, 0.50);
      isoScorch(ctx, pt, 0.30, 0.70, 3.32, 7.6, 4.2, 0.48);
    }

    // 2. 尖头木栅栏（受损出现缺口，重创残半，废墟仅余焦黑断桩）
    const drawPalisadeRow = (u0: number, v0: number, u1: number, v1: number, count: number, gapMid = false, seed = 0): void => {
      for (let i = 0; i < count; i++) {
        const f = (i + 0.5) / count;
        if (gapMid && f > 0.36 && f < 0.64) continue;
        const hash = (i * 11 + seed * 7) % 13;
        if (stage === 1 && (hash === 2 || hash === 9)) continue;
        if (stage === 2 && hash % 3 !== 0) continue;
        if (stage === 3 && hash % 4 !== 0) continue;
        const u = u0 + (u1 - u0) * f;
        const v = v0 + (v1 - v0) * f;
        const baseH = 4.2 + ((i * 7) % 3) * 0.45;
        const h = stage === 3 ? 1.4 + (i % 2) * 0.9 : stage === 2 ? baseH * (0.45 + (i % 2) * 0.35) : baseH;
        const cTop = stage >= 2 && (i + seed) % 2 === 0 ? '#65513a' : '#a78355';
        const cR = stage >= 2 && (i + seed) % 2 === 0 ? '#3f3224' : '#684c2d';
        const cL = stage >= 2 && (i + seed) % 2 === 0 ? '#50402d' : '#82613b';
        isoBox(ctx, pt, u - 0.032, v - 0.032, u + 0.032, v + 0.032, 3.2, 3.2 + h, cTop, cR, cL, '#49351e55');
      }
    };
    drawPalisadeRow(0.04, 0.04, 0.96, 0.04, 11, false, 1);
    drawPalisadeRow(0.04, 0.06, 0.04, 0.94, 10, false, 2);

    if (stage === 3) {
      // 废墟：在时代一原址基础上保留焦黑大屋夯土残墙、倒伏焦梁、三处草庐灰烬圈与倾倒的青铜绿铜鼎
      isoScorch(ctx, pt, 0.74, 0.28, 3.34, 6.8, 3.8, 0.56);
      isoScorch(ctx, pt, 0.26, 0.68, 3.34, 7.2, 4.0, 0.58);
      isoScorch(ctx, pt, 0.76, 0.72, 3.34, 5.8, 3.2, 0.52);
      // 酋长大屋焦黑矮残墙 + 倒伏炭化屋梁
      isoBox(ctx, pt, 0.14, 0.14, 0.48, 0.22, 3.2, 5.9, '#8b7756', '#5c4d35', '#736145', '#3d311f77');
      isoBox(ctx, pt, 0.14, 0.14, 0.22, 0.40, 3.2, 5.4, '#8b7756', '#5c4d35', '#736145', '#3d311f77');
      strokeLine(ctx, pt(0.20, 0.24, 5.4), pt(0.46, 0.38, 3.5), '#3c2f21', 2.0);
      strokeLine(ctx, pt(0.26, 0.18, 5.1), pt(0.42, 0.34, 3.5), '#4e3d2b', 1.6);
      // 散落木屑与焦草砾
      isoRubble(ctx, pt, 0.72, 0.28, 3.25, 0.055, '#867354', '#554732', '#6b5b41');
      isoRubble(ctx, pt, 0.28, 0.68, 3.25, 0.06, '#7d6b4e', '#4f422f', '#65553c');
      isoRubble(ctx, pt, 0.75, 0.70, 3.25, 0.048, '#8a7757', '#584934', '#705e43');
      // 标志性遗迹：中央祭坛石台 + 熄火倾倒的青铜绿铜鼎
      isoBox(ctx, pt, 0.46, 0.46, 0.62, 0.62, 3.2, 4.2, '#9e8f70', '#6d6048', '#84765a', '#443a2966');
      isoScorch(ctx, pt, 0.54, 0.54, 4.25, 3.8, 2.2, 0.45);
      // 倾倒斜卧的青铜绿鼎身（醒目铜绿特征）
      polygon(ctx, [pt(0.49, 0.50, 4.3), pt(0.60, 0.48, 4.5), pt(0.62, 0.58, 4.3), pt(0.51, 0.59, 4.2)], '#669d90', '#2a4f4788', 0.8);
      polygon(ctx, [pt(0.51, 0.59, 4.2), pt(0.62, 0.58, 4.3), pt(0.61, 0.60, 5.4), pt(0.50, 0.61, 5.2)], '#45766b', '#2a4f4788', 0.75);
      // 寨门仅剩一侧焦黑残柱与倒地横梁
      drawPalisadeRow(0.96, 0.06, 0.96, 0.94, 10, false, 3);
      drawPalisadeRow(0.06, 0.96, 0.94, 0.96, 11, true, 4);
      isoBox(ctx, pt, 0.36, 0.92, 0.43, 0.99, 3.2, 5.8, '#6a5237', '#423220', '#55412b', '#2d211466');
      strokeLine(ctx, pt(0.42, 0.95, 3.6), pt(0.66, 0.91, 3.4), '#533f29', 2.0);
      return;
    }

    // 3. 部落建筑群（严格按 u+v 由后向前）
    // 3a. 酋长夯土茅草大屋（西北主位）
    if (stage <= 1) {
      isoGable(ctx, pt, 0.14, 0.14, 0.52, 0.42, 3.2, 4.4, 5.2, true, '#a68757', '#bf9f6c', '#e6d39a', '#bfa56b', '#5d472766');
      if (stage === 1) {
        // 受损：大屋右侧茅草屋顶破洞与露出暗褐木椽
        polygon(ctx, [pt(0.32, 0.24, 9.8), pt(0.47, 0.22, 9.4), pt(0.49, 0.37, 8.2), pt(0.34, 0.39, 8.5)], '#423426', '#2a2016aa', 0.65);
        strokeLine(ctx, pt(0.35, 0.24, 9.6), pt(0.44, 0.37, 8.4), '#80623f', 1.1);
        strokeLine(ctx, pt(0.41, 0.23, 9.5), pt(0.48, 0.34, 8.4), '#745838', 1.0);
      }
    } else {
      // 重创：大屋半边屋顶坍塌，仅存焦黑土墙与倾斜焦梁、明火浓烟
      isoBox(ctx, pt, 0.14, 0.14, 0.52, 0.42, 3.2, 7.2, '#4a3d2e', '#7e6643', '#967a52', '#43341f77');
      // 左侧残留半片焦暗茅草顶
      isoGable(ctx, pt, 0.14, 0.14, 0.31, 0.42, 3.2, 4.0, 4.5, true, '#856b45', '#9e8155', '#c8b47c', '#98804e', '#4d3b2177');
      // 右侧暴露的炭化木椽与焦黑内腔
      strokeLine(ctx, pt(0.30, 0.20, 10.6), pt(0.49, 0.36, 7.3), '#3d2f21', 1.5);
      strokeLine(ctx, pt(0.30, 0.32, 9.8), pt(0.50, 0.22, 7.4), '#4c3b2a', 1.3);
      isoFire(ctx, pt, 0.40, 0.30, 7.4, 0.95);
    }

    // 3b. 东北圆锥顶茅草庐
    if (stage <= 1) {
      isoConicalHut(ctx, pt, 0.74, 0.28, 0.13, 3.2, 3.2, 5.2, '#c5a874', '#9a7e4f', '#e7d59c', '#d5be82', '#b39a62');
      if (stage === 1) isoScorch(ctx, pt, 0.76, 0.30, 7.2, 3.0, 1.8, 0.38);
    } else {
      // 重创：东北草庐失顶半塌，留暗圆矮墙与碎木
      isoCylinder(ctx, pt, 0.74, 0.28, 0.13, 0.12, 3.2, 6.2, '#9c835a', '#7c6643', '#5c4b30', '#483b2b', '#3c2e1c66');
      isoRubble(ctx, pt, 0.77, 0.33, 3.3, 0.055, '#9d885c', '#695838', '#836f49');
    }

    // 3c. 西南圆锥顶茅草庐
    if (stage <= 1) {
      isoConicalHut(ctx, pt, 0.26, 0.68, 0.135, 3.2, 3.3, 5.4, '#c7aa76', '#9c8051', '#e5d298', '#d2bb7f', '#b09760');
    } else {
      // 重创：西南草庐屋顶焦黑破洞着火
      isoConicalHut(ctx, pt, 0.26, 0.68, 0.135, 3.2, 3.0, 4.0, '#a3895d', '#7b6440', '#b7a370', '#8f7d52', '#645536');
      isoScorch(ctx, pt, 0.27, 0.69, 7.2, 3.6, 2.2, 0.55);
      isoFire(ctx, pt, 0.28, 0.68, 7.4, 0.8);
    }

    // 3d. 中央青铜祭坛与铜鼎火盆（青铜绿特征点睛）
    isoBox(ctx, pt, 0.46, 0.46, 0.62, 0.62, 3.2, 4.4, stage === 2 ? '#a9966f' : '#c7b286', '#8d7851', '#a89267', '#5d4b2f55');
    isoCylinder(ctx, pt, 0.54, 0.54, 0.055, 0.065, 4.4, 6.4, '#73b3a4', '#559486', '#3d7367', '#4b8276', '#2a4f4766');
    const [fx, fy] = pt(0.54, 0.54, 6.8);
    if (stage <= 1) {
      polygon(ctx, [[fx - 1.8, fy + 0.5], [fx, fy - 2.4], [fx + 1.8, fy + 0.5]], '#ea8e3d');
      polygon(ctx, [[fx - 0.9, fy + 0.2], [fx, fy - 1.4], [fx + 0.9, fy + 0.2]], '#f7d678');
    } else {
      polygon(ctx, [[fx - 1.1, fy + 0.3], [fx, fy - 1.2], [fx + 1.1, fy + 0.3]], '#d86e2e');
    }

    // 3e. 东南小茅草屋
    if (stage <= 1) {
      isoConicalHut(ctx, pt, 0.76, 0.72, 0.115, 3.2, 2.8, 4.5, '#c1a36f', '#957a4c', '#e2ce94', '#cfb87c', '#ac945c');
      if (stage === 1) {
        isoRubble(ctx, pt, 0.66, 0.78, 3.25, 0.042, '#b8a06e', '#7b6640', '#998256');
      }
    } else {
      // 重创：东南草庐坍塌成焦黑木堆与草砾
      isoScorch(ctx, pt, 0.76, 0.72, 3.32, 5.6, 3.0, 0.52);
      isoRubble(ctx, pt, 0.76, 0.72, 3.25, 0.062, '#8b7752', '#574830', '#705f41');
      strokeLine(ctx, pt(0.70, 0.75, 4.8), pt(0.83, 0.68, 3.4), '#453524', 1.4);
    }

    // 4. 前排木栅栏（东南与西南两面，正南留寨门与双门柱）
    drawPalisadeRow(0.96, 0.06, 0.96, 0.94, 10, false, 3);
    drawPalisadeRow(0.06, 0.96, 0.94, 0.96, 11, true, 4);
    // 寨门双原木高柱 + 横梁
    if (stage <= 1) {
      isoBox(ctx, pt, 0.36, 0.92, 0.43, 0.99, 3.2, 9.2, '#9c774a', '#634729', '#7d5b36', '#422e1966');
      isoBox(ctx, pt, 0.57, 0.92, 0.64, 0.99, 3.2, stage === 1 ? 8.2 : 9.2, '#9c774a', '#634729', '#7d5b36', '#422e1966');
      isoBox(ctx, pt, 0.35, 0.93, 0.65, 0.98, 8.2, 9.5, '#ae8858', '#6b4d2e', '#88653e', '#422e1966');
    } else {
      // 重创：寨门横梁断裂仅余单柱与断桩
      isoBox(ctx, pt, 0.36, 0.92, 0.43, 0.99, 3.2, 8.0, '#785a38', '#4b3620', '#61472c', '#35261666');
      isoBox(ctx, pt, 0.57, 0.92, 0.64, 0.99, 3.2, 5.2, '#694f32', '#42301d', '#553e26', '#35261666');
      strokeLine(ctx, pt(0.40, 0.95, 7.6), pt(0.56, 0.95, 4.0), '#6d5131', 1.8);
    }

    // 5. 阵营三角木杆旗 + 烟雾
    isoBanner(ctx, pt, 0.34, 0.28, stage === 2 ? 10.2 : 12.6, 5.8, teamCol, lightCol, false, stage);
    if (stage === 1) isoSmoke(ctx, pt, 0.44, 0.30, 10.6, 0.85, false);
    if (stage === 2) {
      isoSmoke(ctx, pt, 0.41, 0.29, 10.4, 1.0, true);
      isoSmoke(ctx, pt, 0.29, 0.68, 9.8, 0.78, true);
    }
  }

  /**
   * 时代 2 · 铁器时代（Iron Age）：
   * 规整黄砂岩垛口城墙 + 四角方形角楼 + 暖赤陶瓦重檐中军主殿 + 规整院落民居，
   * 暖陶橙瓦顶与黄石城郭一眼可与青铜草庐和火器青灰石堡拉开巨大差距。
   */
  function paintCityIron(
    ctx: CanvasRenderingContext2D,
    pt: CityPt,
    teamCol: string,
    lightCol: string,
    stage: CityDamageStage = 0,
  ): void {
    // 1. 夯石城基与石板十字街
    const baseTop = stage >= 3 ? '#aa9b7e' : stage === 2 ? '#bda984' : '#ccb993';
    const baseRight = stage >= 3 ? '#71634a' : stage === 2 ? '#806e4f' : '#8f7c59';
    const baseLeft = stage >= 3 ? '#8c7c5e' : stage === 2 ? '#9c8864' : '#ab9670';
    isoBox(ctx, pt, 0, 0, 1, 1, 0, 4.2, baseTop, baseRight, baseLeft, '#584a3177');
    polygon(ctx, [pt(0.08, 0.08, 4.25), pt(0.92, 0.08, 4.25), pt(0.92, 0.92, 4.25), pt(0.08, 0.92, 4.25)], stage >= 3 ? '#a6987e' : stage === 2 ? '#c2b393' : '#d4c4a2');
    const streetCol = stage >= 3 ? '#b5a992' : stage === 2 ? '#d0c4aa' : '#e2d6bc';
    polygon(ctx, [pt(0.43, 0.10, 4.3), pt(0.57, 0.10, 4.3), pt(0.57, 0.92, 4.3), pt(0.43, 0.92, 4.3)], streetCol);
    polygon(ctx, [pt(0.10, 0.45, 4.3), pt(0.92, 0.45, 4.3), pt(0.92, 0.57, 4.3), pt(0.10, 0.57, 4.3)], streetCol);

    if (stage >= 1) {
      isoScorch(ctx, pt, 0.56, 0.60, 4.33, 5.8, 3.2, stage === 1 ? 0.24 : 0.44);
    }
    if (stage >= 2) {
      isoScorch(ctx, pt, 0.44, 0.34, 4.33, 10.2, 5.4, 0.48);
      isoScorch(ctx, pt, 0.72, 0.72, 4.33, 7.0, 3.8, 0.45);
    }

    if (stage === 3) {
      // 废墟：保留铁器黄砂岩城基、石板十字街、高低断垣、南北残角楼墩、高台主殿残后壁与满地赤陶碎瓦
      isoCrack(ctx, pt, [[0.18, 0.52, 4.34], [0.46, 0.49, 4.34], [0.64, 0.56, 4.34]], '#3d342799', 1.0);
      // 后侧断壁与北角残墩
      isoBox(ctx, pt, 0.02, 0.02, 0.44, 0.11, 4.2, 6.8, '#b8a98a', '#7e6e51', '#998665', '#4c3f2a77');
      isoBox(ctx, pt, 0.62, 0.02, 0.96, 0.11, 4.2, 6.0, '#b2a384', '#79694d', '#938161', '#4c3f2a77');
      isoBox(ctx, pt, 0.02, 0.16, 0.11, 0.68, 4.2, 6.4, '#b5a687', '#7b6b4f', '#958363', '#4c3f2a77');
      isoBox(ctx, pt, 0.00, 0.00, 0.17, 0.17, 4.2, 7.6, '#c2b393', '#7f6f52', '#9d8a68', '#483b2777');
      // 城心高台基座 + 主殿残存后墙 + 标志性暖赤陶碎瓦堆
      isoBox(ctx, pt, 0.24, 0.19, 0.66, 0.50, 4.2, 6.2, '#b6a88e', '#7e6f56', '#98876a', '#4d3f2b66');
      isoScorch(ctx, pt, 0.45, 0.35, 6.25, 8.2, 4.5, 0.52);
      isoBox(ctx, pt, 0.27, 0.22, 0.60, 0.30, 6.2, 9.6, '#c0b193', '#847458', '#9f8d6c', '#4c3e2877');
      isoBox(ctx, pt, 0.27, 0.22, 0.35, 0.45, 6.2, 8.8, '#b8a98b', '#7e6e53', '#988667', '#4c3e2877');
      // 赤陶橙红碎瓦片铺散（一眼锁定时代二陶瓦城废墟）
      isoRubble(ctx, pt, 0.46, 0.38, 6.22, 0.055, '#c27942', '#7e4821', '#a05f30');
      isoRubble(ctx, pt, 0.56, 0.44, 6.22, 0.045, '#b7703c', '#74421e', '#94572c');
      isoRubble(ctx, pt, 0.76, 0.34, 4.25, 0.06, '#be7640', '#7a4520', '#9a5b2d');
      isoRubble(ctx, pt, 0.28, 0.70, 4.25, 0.065, '#c0b090', '#7e6e51', '#9d8a69');
      isoRubble(ctx, pt, 0.34, 0.74, 4.25, 0.045, '#be7640', '#7a4520', '#9a5b2d');
      isoRubble(ctx, pt, 0.72, 0.72, 4.25, 0.055, '#b8a888', '#78684c', '#958262');
      // 前侧崩塌城墙残段与南门废墩
      isoBox(ctx, pt, 0.89, 0.24, 0.98, 0.64, 4.2, 6.1, '#b5a687', '#7b6b4f', '#958363', '#4c3f2a77');
      isoBox(ctx, pt, 0.14, 0.89, 0.38, 0.98, 4.2, 6.0, '#b5a687', '#7b6b4f', '#958363', '#4c3f2a77');
      isoBox(ctx, pt, 0.83, 0.83, 1.00, 1.00, 4.2, 7.2, '#c0b191', '#7d6d50', '#9a8766', '#483b2777');
      return;
    }

    // 2. 后侧城墙与北角楼（NW / NE）
    const wallTop = stage === 2 ? '#c5b491' : '#d8c7a3';
    const wallR = stage === 2 ? '#887656' : '#998562';
    const wallL = stage === 2 ? '#a38f6b' : '#b5a07a';
    if (stage <= 1) {
      isoBox(ctx, pt, 0.02, 0.02, 0.98, 0.11, 4.2, 8.2, wallTop, wallR, wallL, '#5c4d3466');
      isoBox(ctx, pt, 0.02, 0.02, 0.11, 0.98, 4.2, 8.2, wallTop, wallR, wallL, '#5c4d3466');
    } else {
      isoBox(ctx, pt, 0.02, 0.02, 0.56, 0.11, 4.2, 7.8, wallTop, wallR, wallL, '#5c4d3466');
      isoBox(ctx, pt, 0.68, 0.02, 0.98, 0.11, 4.2, 7.0, wallTop, wallR, wallL, '#5c4d3466');
      isoBox(ctx, pt, 0.02, 0.02, 0.11, 0.66, 4.2, 7.8, wallTop, wallR, wallL, '#5c4d3466');
      isoBox(ctx, pt, 0.02, 0.76, 0.11, 0.98, 4.2, 6.4, wallTop, wallR, wallL, '#5c4d3466');
    }
    // 北角方形箭楼
    isoBox(ctx, pt, 0.00, 0.00, 0.17, 0.17, 4.2, 10.6, '#dfd0ae', '#94805d', '#b39e78', '#52432c77');
    isoGable(ctx, pt, -0.01, -0.01, 0.18, 0.18, 10.6, 0.6, 3.6, true, '#94805d', '#b39e78', '#d48a4d', '#9e5e2e', '#52341c55');
    // 东角箭楼（重创时失顶残半）
    isoBox(ctx, pt, 0.83, 0.00, 1.00, 0.17, 4.2, stage === 2 ? 8.4 : 10.4, stage === 2 ? '#c5b595' : '#dfd0ae', '#94805d', '#b39e78', '#52432c77');
    if (stage <= 1) {
      isoGable(ctx, pt, 0.82, -0.01, 1.01, 0.18, 10.4, 0.6, 3.5, false, '#94805d', '#b39e78', '#d48a4d', '#9e5e2e', '#52341c55');
    }

    // 3. 城内赤陶瓦建筑群（由后向前）
    // 3a. 高台主殿/城主府（城心偏北，醒目暖赤陶瓦顶）
    isoBox(ctx, pt, 0.24, 0.19, 0.66, 0.50, 4.2, 6.6, stage === 2 ? '#c5b69a' : '#d9cab0', '#9b8868', '#b8a380', '#5b4b3255');
    if (stage <= 1) {
      isoGable(ctx, pt, 0.27, 0.22, 0.63, 0.47, 6.6, 5.2, 5.4, true, '#a99470', '#c4af89', '#d68c4f', '#9f5d2c', '#57371e66');
      strokeLine(ctx, pt(0.27, 0.345, 17.2), pt(0.63, 0.345, 17.2), lightCol, 1.35);
      if (stage === 1) {
        // 受损：主殿陶瓦右坡破开焦黑洞口 + 墙裂纹
        polygon(ctx, [pt(0.45, 0.31, 15.2), pt(0.59, 0.30, 14.6), pt(0.60, 0.43, 12.6), pt(0.46, 0.44, 13.0)], '#3d3126', '#281e16aa', 0.65);
        strokeLine(ctx, pt(0.48, 0.31, 15.0), pt(0.56, 0.43, 12.8), '#85623d', 1.0);
        isoCrack(ctx, pt, [[0.34, 0.472, 11.4], [0.37, 0.472, 9.2], [0.35, 0.472, 7.0]], '#423526aa', 0.9);
      }
    } else {
      // 重创：主殿陶瓦顶大半塌陷，只留左侧残坡与焦黑内殿、明火浓烟
      isoBox(ctx, pt, 0.27, 0.22, 0.63, 0.47, 6.6, 11.2, '#41352a', '#8c7857', '#a6916d', '#493a2477');
      isoGable(ctx, pt, 0.27, 0.22, 0.43, 0.47, 6.6, 4.6, 4.8, true, '#8e7a5a', '#a99471', '#bd763e', '#864d24', '#4a2e1877');
      strokeLine(ctx, pt(0.42, 0.28, 15.0), pt(0.60, 0.43, 11.4), '#3d2f21', 1.5);
      isoCrack(ctx, pt, [[0.48, 0.472, 11.0], [0.52, 0.472, 8.8], [0.49, 0.472, 6.8]], '#2e241acc', 1.05);
      isoFire(ctx, pt, 0.52, 0.36, 11.4, 1.0);
    }

    // 3b. 东北侧陶瓦厢房
    if (stage <= 1) {
      isoGable(ctx, pt, 0.68, 0.22, 0.87, 0.46, 4.2, 4.0, 3.6, false, '#a5906d', '#c0ab86', '#cf854a', '#99592b', '#57371e55');
    } else {
      isoBox(ctx, pt, 0.68, 0.22, 0.87, 0.46, 4.2, 7.4, '#4b3d30', '#8b7757', '#a48f6c', '#4a3b2566');
      isoRubble(ctx, pt, 0.77, 0.38, 7.4, 0.045, '#be7640', '#7a4520', '#9a5b2d');
    }

    // 3c. 西南侧陶瓦民居院落
    if (stage <= 1) {
      isoGable(ctx, pt, 0.18, 0.60, 0.42, 0.83, 4.2, 4.0, 3.8, true, '#a5906d', '#c0ab86', '#d1884c', '#9b5a2b', '#57371e55');
      if (stage === 1) isoScorch(ctx, pt, 0.34, 0.74, 8.6, 3.2, 2.0, 0.42);
    } else {
      isoGable(ctx, pt, 0.18, 0.60, 0.42, 0.83, 4.2, 3.4, 2.8, true, '#8c7858', '#a6916e', '#b46f39', '#7d461f', '#4a2e1866');
      isoScorch(ctx, pt, 0.31, 0.72, 8.6, 4.0, 2.4, 0.55);
      isoFire(ctx, pt, 0.32, 0.72, 8.8, 0.85);
    }

    // 3d. 东南侧陶瓦坊屋
    if (stage <= 1) {
      isoGable(ctx, pt, 0.62, 0.62, 0.84, 0.84, 4.2, 3.8, 3.5, true, '#a38e6b', '#bea883', '#cc8348', '#965629', '#57371e55');
      if (stage === 1) isoRubble(ctx, pt, 0.56, 0.78, 4.25, 0.04, '#c47b43', '#804922', '#a16031');
    } else {
      isoRubble(ctx, pt, 0.72, 0.72, 4.25, 0.068, '#bd753f', '#7a4520', '#9b5b2d');
      isoRubble(ctx, pt, 0.66, 0.76, 4.25, 0.052, '#c5b594', '#827153', '#a08d6b');
    }

    // 4. 前侧城墙（东南与西南）+ 城门楼 + 西/南角楼
    if (stage === 0) {
      isoBox(ctx, pt, 0.89, 0.15, 0.98, 0.85, 4.2, 8.2, wallTop, wallR, wallL, '#5c4d3466');
      isoBox(ctx, pt, 0.15, 0.89, 0.40, 0.98, 4.2, 8.2, wallTop, wallR, wallL, '#5c4d3466');
      isoBox(ctx, pt, 0.60, 0.89, 0.85, 0.98, 4.2, 8.2, wallTop, wallR, wallL, '#5c4d3466');
    } else if (stage === 1) {
      // 受损：东南墙与西南墙出现局部缺口与裂纹
      isoBox(ctx, pt, 0.89, 0.15, 0.98, 0.48, 4.2, 8.2, wallTop, wallR, wallL, '#5c4d3466');
      isoBox(ctx, pt, 0.89, 0.56, 0.98, 0.85, 4.2, 7.4, wallTop, wallR, wallL, '#5c4d3466');
      isoBox(ctx, pt, 0.15, 0.89, 0.40, 0.98, 4.2, 8.2, wallTop, wallR, wallL, '#5c4d3466');
      isoBox(ctx, pt, 0.60, 0.89, 0.85, 0.98, 4.2, 7.6, wallTop, wallR, wallL, '#5c4d3466');
      isoCrack(ctx, pt, [[0.72, 0.982, 7.5], [0.74, 0.982, 5.8], [0.71, 0.982, 4.4]], '#413424aa', 0.95);
    } else {
      // 重创：前侧城墙多处崩塌，散落石块
      isoBox(ctx, pt, 0.89, 0.15, 0.98, 0.44, 4.2, 7.2, wallTop, wallR, wallL, '#5c4d3466');
      isoBox(ctx, pt, 0.89, 0.64, 0.98, 0.85, 4.2, 6.4, wallTop, wallR, wallL, '#5c4d3466');
      isoBox(ctx, pt, 0.15, 0.89, 0.36, 0.98, 4.2, 6.8, wallTop, wallR, wallL, '#5c4d3466');
      isoRubble(ctx, pt, 0.72, 0.93, 4.25, 0.055, '#c2b290', '#817052', '#9e8b6a');
    }

    // 正南城门楼与暗门洞
    isoBox(ctx, pt, 0.39, 0.86, 0.61, 1.00, 4.2, stage === 2 ? 8.2 : 9.8, stage === 2 ? '#c7b897' : '#dfd0ae', '#94805d', '#b39e78', '#52432c77');
    polygon(ctx, [pt(0.45, 1.005, 4.2), pt(0.55, 1.005, 4.2), pt(0.55, 1.005, 7.4), pt(0.45, 1.005, 7.4)], '#403425');
    if (stage <= 1) {
      isoGable(ctx, pt, 0.38, 0.85, 0.62, 1.01, 9.8, 0.5, 3.2, true, '#94805d', '#b39e78', '#d48a4d', '#9e5e2e', '#52341c55');
    } else {
      isoScorch(ctx, pt, 0.50, 0.93, 8.25, 4.4, 2.2, 0.5);
    }

    // 西角楼与南角楼
    isoBox(ctx, pt, 0.00, 0.83, 0.17, 1.00, 4.2, stage === 2 ? 8.0 : 10.4, stage === 2 ? '#c5b695' : '#dfd0ae', '#94805d', '#b39e78', '#52432c77');
    if (stage <= 1) {
      isoGable(ctx, pt, -0.01, 0.82, 0.18, 1.01, 10.4, 0.5, 3.4, true, '#94805d', '#b39e78', '#d48a4d', '#9e5e2e', '#52341c55');
    }
    isoBox(ctx, pt, 0.83, 0.83, 1.00, 1.00, 4.2, stage === 2 ? 7.6 : 10.6, stage === 2 ? '#c2b392' : '#dfd0ae', '#94805d', '#b39e78', '#52432c77');
    if (stage === 0) {
      isoGable(ctx, pt, 0.82, 0.82, 1.01, 1.01, 10.6, 0.5, 3.5, true, '#94805d', '#b39e78', '#d48a4d', '#9e5e2e', '#52341c55');
    } else if (stage === 1) {
      // 受损：南角楼屋顶剥落一角
      isoGable(ctx, pt, 0.82, 0.82, 1.01, 1.01, 10.6, 0.5, 3.2, true, '#94805d', '#b39e78', '#c67d43', '#8f5226', '#52341c55');
      isoScorch(ctx, pt, 0.92, 0.91, 12.6, 2.6, 1.5, 0.45);
    }

    // 5. 阵营方旗 + 烟雾
    isoBanner(ctx, pt, 0.45, 0.34, stage === 2 ? 13.8 : 17.2, 5.6, teamCol, lightCol, true, stage);
    if (stage === 1) isoSmoke(ctx, pt, 0.56, 0.36, 15.0, 0.85, false);
    if (stage === 2) {
      isoSmoke(ctx, pt, 0.52, 0.36, 14.4, 1.05, true);
      isoSmoke(ctx, pt, 0.32, 0.72, 11.4, 0.8, true);
    }
  }

  /**
   * 时代 3 · 火器时代（Gunpowder Age）：
   * 冷灰厚重花岗岩石城 + 东南角八角形棱堡炮台（配黑铁加农炮）+ 高耸青灰瓦主堡钟楼 + 密集青瓦街区，
   * 整体冷青灰石质色调，与铁器暖陶瓦和蒸汽红砖形成极其鲜明的时代分水岭。
   */
  function paintCityGunpowder(
    ctx: CanvasRenderingContext2D,
    pt: CityPt,
    teamCol: string,
    lightCol: string,
    stage: CityDamageStage = 0,
  ): void {
    // 1. 厚重青灰条石堡垒台基
    const baseTop = stage >= 3 ? '#8e969e' : stage === 2 ? '#9da6af' : '#aeb7bf';
    const baseRight = stage >= 3 ? '#59626b' : stage === 2 ? '#646e78' : '#707b86';
    const baseLeft = stage >= 3 ? '#717b85' : stage === 2 ? '#7f8994' : '#8d98a3';
    isoBox(ctx, pt, 0, 0, 1, 1, 0, 5.4, baseTop, baseRight, baseLeft, '#444d5688');
    polygon(ctx, [pt(0.07, 0.07, 5.45), pt(0.93, 0.07, 5.45), pt(0.93, 0.93, 5.45), pt(0.07, 0.93, 5.45)], stage >= 3 ? '#9ea6ae' : stage === 2 ? '#b3bbc2' : '#c5ccd2');
    strokeLine(ctx, pt(0.50, 0.10, 5.5), pt(0.50, 0.90, 5.5), '#959fa888', 0.85);
    strokeLine(ctx, pt(0.10, 0.50, 5.5), pt(0.90, 0.50, 5.5), '#959fa888', 0.85);

    if (stage >= 1) {
      isoScorch(ctx, pt, 0.56, 0.54, 5.52, 5.6, 3.1, stage === 1 ? 0.26 : 0.48);
    }
    if (stage >= 2) {
      isoScorch(ctx, pt, 0.34, 0.34, 5.52, 9.6, 5.2, 0.52);
      isoScorch(ctx, pt, 0.72, 0.72, 5.52, 8.2, 4.4, 0.50);
    }

    if (stage === 3) {
      // 废墟：保留冷灰花岗岩台基、锯齿状主堡残壁、崩口低矮八角棱堡残基与倒地断炮管
      isoCrack(ctx, pt, [[0.20, 0.54, 5.54], [0.48, 0.50, 5.54], [0.68, 0.58, 5.54]], '#323a42aa', 1.05);
      isoBox(ctx, pt, 0.01, 0.01, 0.50, 0.10, 5.4, 7.8, '#9fa8b0', '#616c76', '#7d8893', '#39424a77');
      isoBox(ctx, pt, 0.01, 0.18, 0.10, 0.64, 5.4, 7.6, '#9ca5ad', '#5e6973', '#7a8590', '#39424a77');
      // 西北主堡轰塌后的冷灰断塔残壁
      isoBox(ctx, pt, 0.16, 0.16, 0.44, 0.25, 5.4, 10.6, '#a9b2ba', '#65707b', '#838f9b', '#38404888');
      isoBox(ctx, pt, 0.16, 0.16, 0.26, 0.44, 5.4, 9.4, '#a2abb3', '#616b76', '#7e8a96', '#38404888');
      isoScorch(ctx, pt, 0.34, 0.32, 5.56, 7.5, 4.2, 0.58);
      // 散落冷灰花岗岩与蓝灰碎瓦
      isoRubble(ctx, pt, 0.40, 0.38, 5.5, 0.06, '#718596', '#445462', '#596b7b');
      isoRubble(ctx, pt, 0.68, 0.28, 5.5, 0.065, '#9ea7af', '#626c76', '#7f8994');
      isoRubble(ctx, pt, 0.30, 0.68, 5.5, 0.062, '#99a2aa', '#5f6973', '#7b8690');
      isoRubble(ctx, pt, 0.37, 0.72, 5.5, 0.045, '#6d8090', '#41505e', '#566776');
      // 标志性遗迹：东南角炸塌残缺的低矮八角棱堡残基 + 坠落断裂黑铁加农炮管
      isoCylinder(ctx, pt, 0.78, 0.78, 0.24, 0.22, 0, 7.6, '#9ba4ad', '#7c8791', '#5a646e', '#a9b2ba', '#39414a88');
      isoScorch(ctx, pt, 0.78, 0.78, 7.65, 6.2, 3.4, 0.56);
      isoRubble(ctx, pt, 0.70, 0.74, 7.6, 0.05, '#a8b1b9', '#67727c', '#86919c');
      // 斜倒在残基上的黑铁加农炮管
      strokeLine(ctx, pt(0.73, 0.76, 8.2), pt(0.95, 0.87, 7.7), '#2a2f35', 2.4);
      strokeLine(ctx, pt(0.71, 0.84, 7.8), pt(0.83, 0.94, 7.6), '#353b42', 1.9);
      return;
    }

    // 2. 后侧厚石护墙（西北与东北）
    const wTop = stage === 2 ? '#adb6be' : '#c2cad1';
    const wR = stage === 2 ? '#68737e' : '#77838e';
    const wL = stage === 2 ? '#84909b' : '#97a3ae';
    if (stage <= 1) {
      isoBox(ctx, pt, 0.01, 0.01, 0.99, 0.10, 5.4, 9.6, wTop, wR, wL, '#454e5777');
      isoBox(ctx, pt, 0.01, 0.01, 0.10, 0.99, 5.4, 9.6, wTop, wR, wL, '#454e5777');
    } else {
      isoBox(ctx, pt, 0.01, 0.01, 0.58, 0.10, 5.4, 8.8, wTop, wR, wL, '#454e5777');
      isoBox(ctx, pt, 0.72, 0.01, 0.99, 0.10, 5.4, 7.8, wTop, wR, wL, '#454e5777');
      isoBox(ctx, pt, 0.01, 0.01, 0.10, 0.62, 5.4, 8.8, wTop, wR, wL, '#454e5777');
      isoBox(ctx, pt, 0.01, 0.75, 0.10, 0.99, 5.4, 7.4, wTop, wR, wL, '#454e5777');
    }

    // 3. 城内青瓦高堡与街区（由后向前）
    // 3a. 西北高耸主堡/要塞指挥塔（冷灰巨石 + 深蓝灰陡坡瓦顶）
    const keepTopH = stage === 2 ? 13.6 : 15.6;
    isoBox(ctx, pt, 0.16, 0.16, 0.48, 0.46, 5.4, keepTopH, stage === 2 ? '#b5bdc4' : '#ccd3d9', stage === 2 ? '#6d7883' : '#7d8995', stage === 2 ? '#8a96a2' : '#9da9b5', '#424b5488');
    strokeLine(ctx, pt(0.16, 0.46, 11.2), pt(0.48, 0.46, 11.2), '#5b667088', 0.9);
    strokeLine(ctx, pt(0.48, 0.16, 11.2), pt(0.48, 0.46, 11.2), '#4e586188', 0.9);
    for (const u of [0.25, 0.39]) {
      const [wx, wy] = pt(u, 0.462, stage === 2 ? 11.8 : 13.0);
      ctx.fillStyle = stage === 2 && u > 0.3 ? '#d8662c' : '#38414a';
      ctx.fillRect(wx - 1.1, wy - 1.4, 2.2, 3.0);
    }
    if (stage <= 1) {
      isoGable(ctx, pt, 0.14, 0.14, 0.50, 0.48, 15.6, 0.8, 5.8, true, '#7d8995', '#9da9b5', '#788e9f', '#526575', '#36434e77');
      if (stage === 1) {
        // 受损：主堡正面弹坑焦痕与石墙裂纹 + 瓦顶缺口
        isoScorch(ctx, pt, 0.35, 0.462, 10.6, 2.8, 2.0, 0.46);
        isoCrack(ctx, pt, [[0.35, 0.463, 14.2], [0.33, 0.463, 11.6], [0.38, 0.463, 8.6]], '#2b323acc', 1.0);
        polygon(ctx, [pt(0.32, 0.28, 19.6), pt(0.46, 0.28, 19.0), pt(0.47, 0.42, 16.8), pt(0.34, 0.42, 17.2)], '#333b42', '#1f252baa', 0.65);
      }
    } else {
      // 重创：主堡陡坡瓦顶轰塌大半，留西侧残顶与锯齿断壁、明火浓烟
      isoGable(ctx, pt, 0.14, 0.14, 0.31, 0.48, 13.6, 0.6, 4.4, true, '#6a7681', '#8894a0', '#637685', '#42525f', '#2d374077');
      isoCrack(ctx, pt, [[0.34, 0.463, 13.4], [0.30, 0.463, 10.6], [0.36, 0.463, 7.6]], '#22282ecc', 1.15);
      isoScorch(ctx, pt, 0.36, 0.34, 13.65, 5.2, 3.0, 0.62);
      isoFire(ctx, pt, 0.38, 0.34, 13.8, 1.05);
    }

    // 3b. 东北青瓦联排楼宇
    if (stage <= 1) {
      isoGable(ctx, pt, 0.54, 0.16, 0.86, 0.44, 5.4, 5.2, 4.2, true, '#85919c', '#a3aeb8', '#7d92a3', '#566979', '#3b485266');
    } else {
      isoBox(ctx, pt, 0.54, 0.16, 0.86, 0.44, 5.4, 9.0, '#3f464d', '#737f8a', '#909ca6', '#353e4666');
      isoRubble(ctx, pt, 0.72, 0.32, 9.0, 0.05, '#6e8191', '#465664', '#5b6d7c');
    }

    // 3c. 西南青瓦联排楼宇
    if (stage <= 1) {
      isoGable(ctx, pt, 0.16, 0.54, 0.48, 0.84, 5.4, 5.0, 4.2, false, '#85919c', '#a3aeb8', '#798ea0', '#546676', '#3b485266');
      if (stage === 1) isoScorch(ctx, pt, 0.34, 0.70, 12.2, 3.4, 2.0, 0.42);
    } else {
      isoGable(ctx, pt, 0.16, 0.54, 0.48, 0.84, 5.4, 4.2, 3.0, false, '#727d87', '#8e99a3', '#647786', '#435360', '#2e384066');
      isoScorch(ctx, pt, 0.33, 0.69, 10.6, 4.4, 2.4, 0.56);
      isoFire(ctx, pt, 0.34, 0.69, 10.8, 0.85);
    }

    // 4. 前侧厚石堡垒墙 + 东南角标志性「八角石砌棱堡炮台」
    if (stage === 0) {
      isoBox(ctx, pt, 0.90, 0.10, 0.99, 0.62, 5.4, 9.6, wTop, wR, wL, '#454e5777');
      isoBox(ctx, pt, 0.10, 0.90, 0.62, 0.99, 5.4, 9.6, wTop, wR, wL, '#454e5777');
    } else if (stage === 1) {
      isoBox(ctx, pt, 0.90, 0.10, 0.99, 0.62, 5.4, 9.2, wTop, wR, wL, '#454e5777');
      isoBox(ctx, pt, 0.10, 0.90, 0.36, 0.99, 5.4, 9.6, wTop, wR, wL, '#454e5777');
      isoBox(ctx, pt, 0.43, 0.90, 0.62, 0.99, 5.4, 8.6, wTop, wR, wL, '#454e5777');
      isoRubble(ctx, pt, 0.40, 0.95, 5.45, 0.045, '#b6bec6', '#727d88', '#909ba6');
    } else {
      isoBox(ctx, pt, 0.90, 0.14, 0.99, 0.46, 5.4, 8.0, wTop, wR, wL, '#454e5777');
      isoBox(ctx, pt, 0.14, 0.90, 0.44, 0.99, 5.4, 7.8, wTop, wR, wL, '#454e5777');
      isoRubble(ctx, pt, 0.54, 0.94, 5.45, 0.055, '#aeb7bf', '#6d7883', '#8b96a1');
    }

    // 八角棱堡炮台
    const bastionH = stage === 2 ? 9.6 : 11.4;
    isoCylinder(ctx, pt, 0.78, 0.78, 0.24, 0.22, 0, bastionH, stage === 2 ? '#a2acb5' : '#b5bfc8', stage === 2 ? '#84909b' : '#96a2ad', stage === 2 ? '#5d6873' : '#6e7a86', stage === 2 ? '#b8c0c7' : '#cfd6dc', '#3f485288');
    if (stage <= 1) {
      isoCylinder(ctx, pt, 0.78, 0.78, 0.15, 0.15, 11.4, 12.1, '#8b96a1', '#79848f', '#66717c', '#9da8b2', '#47515c66');
      strokeLine(ctx, pt(0.79, 0.77, 12.6), pt(0.98, 0.84, 13.0), '#31373d', 2.2);
      strokeLine(ctx, pt(0.75, 0.80, 12.6), pt(0.84, stage === 1 ? 0.97 : 0.99, stage === 1 ? 12.4 : 13.0), '#31373d', 2.2);
      if (stage === 1) isoScorch(ctx, pt, 0.82, 0.86, 12.15, 3.2, 1.8, 0.45);
    } else {
      // 重创：棱堡胸墙炸缺熏黑，一门加农炮管坠歪冒烟
      isoScorch(ctx, pt, 0.78, 0.78, 9.65, 5.4, 3.0, 0.58);
      isoRubble(ctx, pt, 0.74, 0.76, 9.6, 0.048, '#adb6be', '#69747f', '#89949f');
      strokeLine(ctx, pt(0.78, 0.77, 10.4), pt(0.96, 0.86, 9.8), '#2b3036', 2.2);
      strokeLine(ctx, pt(0.74, 0.82, 10.0), pt(0.82, 0.96, 8.9), '#2b3036', 2.0);
    }

    // 阵营旗 + 烟雾
    isoBanner(ctx, pt, 0.32, 0.31, stage === 2 ? 17.6 : 22.2, 6.0, teamCol, lightCol, true, stage);
    if (stage === 1) isoSmoke(ctx, pt, 0.36, 0.68, 12.6, 0.85, false);
    if (stage === 2) {
      isoSmoke(ctx, pt, 0.39, 0.34, 16.8, 1.05, true);
      isoSmoke(ctx, pt, 0.80, 0.78, 11.4, 0.85, true);
    }
  }

  /**
   * 时代 4 · 蒸汽时代（Steam Age）：
   * 标志性红砖双跨工业厂房 + 两根高耸锥形红砖大烟囱（飘出柔和蒸汽团）+ 蒸汽铁轨与煤堆 + 暖黄工业拱窗，
   * 红砖热工业配色与高耸烟囱剪影具备极高辨识度。
   */
  function paintCitySteam(
    ctx: CanvasRenderingContext2D,
    pt: CityPt,
    teamCol: string,
    lightCol: string,
    stage: CityDamageStage = 0,
  ): void {
    // 1. 工业灰石地基 + 蒸汽铁轨与煤炭堆场
    const baseTop = stage >= 3 ? '#847f77' : stage === 2 ? '#918c83' : '#9e9990';
    const baseR = stage >= 3 ? '#595550' : stage === 2 ? '#635f58' : '#6d6962';
    const baseL = stage >= 3 ? '#6f6b63' : stage === 2 ? '#7a766d' : '#858077';
    isoBox(ctx, pt, 0, 0, 1, 1, 0, 4.6, baseTop, baseR, baseL, '#4a464088');
    polygon(ctx, [pt(0.05, 0.05, 4.65), pt(0.95, 0.05, 4.65), pt(0.95, 0.95, 4.65), pt(0.05, 0.95, 4.65)], stage >= 3 ? '#8d877e' : stage === 2 ? '#9c968c' : '#aba59a');

    // 穿过西南前院的双轨铁道（重创/废墟中段扭曲炸断）
    for (let i = 0; i <= 7; i++) {
      if (stage >= 2 && (i === 3 || i === 4)) continue;
      const f = 0.06 + (i / 7) * 0.88;
      strokeLine(ctx, pt(f - 0.02, 0.77, 4.75), pt(f + 0.02, 0.91, 4.75), '#5e4c3c88', 1.2);
    }
    if (stage <= 1) {
      strokeLine(ctx, pt(0.05, 0.80, 4.85), pt(0.95, 0.80, 4.85), '#4a5056', 1.1);
      strokeLine(ctx, pt(0.05, 0.88, 4.85), pt(0.95, 0.88, 4.85), '#4a5056', 1.1);
    } else {
      // 炸断翘起的变形钢轨
      strokeLine(ctx, pt(0.05, 0.80, 4.85), pt(0.38, 0.80, 4.85), '#42474c', 1.1);
      strokeLine(ctx, pt(0.38, 0.80, 4.85), pt(0.47, 0.76, 6.2), '#3c4045', 1.15);
      strokeLine(ctx, pt(0.58, 0.82, 5.5), pt(0.95, 0.80, 4.85), '#42474c', 1.1);
      strokeLine(ctx, pt(0.05, 0.88, 4.85), pt(0.42, 0.88, 4.85), '#42474c', 1.1);
      strokeLine(ctx, pt(0.62, 0.88, 4.85), pt(0.95, 0.88, 4.85), '#42474c', 1.1);
      isoScorch(ctx, pt, 0.50, 0.84, 4.75, 5.5, 3.0, 0.52);
    }

    if (stage === 3) {
      // 废墟：保留工业地基、断轨煤渣、两截断口红砖烟囱残桩与暗红砖厂房残墙、黑铁桁架
      isoScorch(ctx, pt, 0.44, 0.44, 4.7, 11.5, 6.2, 0.56);
      // 标志性遗迹：一高一低两截折断的红砖大烟囱残桩（无白汽）
      isoCylinder(ctx, pt, 0.24, 0.20, 0.085, 0.068, 4.6, 13.8, '#a65742', '#8c4431', '#672f21', '#383431', '#3e1c1477');
      isoCylinder(ctx, pt, 0.41, 0.16, 0.070, 0.060, 4.6, 9.8, '#9e533e', '#84402e', '#612c1f', '#383431', '#3e1c1477');
      // 坍塌的红砖双跨厂房残墙与暗红碎砖瓦砾
      isoBox(ctx, pt, 0.14, 0.26, 0.66, 0.34, 4.6, 8.6, '#aa5b44', '#7a3929', '#944834', '#441f1577');
      isoBox(ctx, pt, 0.14, 0.26, 0.22, 0.64, 4.6, 8.0, '#a35640', '#753626', '#8d4431', '#441f1577');
      isoBox(ctx, pt, 0.56, 0.56, 0.74, 0.66, 4.6, 7.2, '#a1543f', '#723525', '#8b4330', '#441f1577');
      // 折断露出的黑色钢桁架
      strokeLine(ctx, pt(0.22, 0.34, 8.2), pt(0.56, 0.54, 5.2), '#33363a', 1.6);
      strokeLine(ctx, pt(0.36, 0.34, 8.0), pt(0.64, 0.50, 5.0), '#3d4045', 1.4);
      // 红砖碎堆与熄灭散落煤渣
      isoRubble(ctx, pt, 0.44, 0.48, 4.65, 0.068, '#b55e46', '#7b3827', '#984a35');
      isoRubble(ctx, pt, 0.82, 0.38, 4.65, 0.06, '#ac5841', '#743424', '#904531');
      isoScorch(ctx, pt, 0.82, 0.69, 4.72, 6.2, 3.2, 0.55);
      isoRubble(ctx, pt, 0.82, 0.69, 4.65, 0.055, '#4c4e52', '#2c2e31', '#3c3e42');
      return;
    }

    // 2. 高耸锥形红砖大烟囱 × 2（重创时矮烟囱拦腰折断、高烟囱缩短冒黑烟）
    const stack1H = stage === 2 ? 20.5 : 26.5;
    const stack2H = stage === 2 ? 12.2 : stage === 1 ? 19.8 : 21.5;
    isoCylinder(ctx, pt, 0.24, 0.20, 0.085, stage === 2 ? 0.062 : 0.055, 4.6, stack1H, stage === 2 ? '#b8624a' : '#cf7055', stage === 2 ? '#9d4c36' : '#b45840', '#873d2b', '#443f3c', '#4f241977');
    if (stage <= 1) {
      isoCylinder(ctx, pt, 0.24, 0.20, 0.062, 0.062, 24.4, 25.8, '#53585e', '#43484d', '#33373b', '#404449');
    }
    isoCylinder(ctx, pt, 0.41, 0.16, 0.070, stage === 2 ? 0.058 : 0.048, 4.6, stack2H, stage === 2 ? '#b35e47' : '#ca6b51', stage === 2 ? '#994934' : '#ae543c', '#823a29', '#443f3c', '#4f241977');

    // 柔和暖白蒸汽团（常态纯白，受损灰白，重创转为黑灰浓烟）
    const drawSteamPuff = (u: number, v: number, z: number, rx: number, ry: number, alpha: number): void => {
      const [sx, sy] = pt(u, v, z);
      ctx.fillStyle = stage === 0 ? `rgba(241,238,231,${alpha})` : `rgba(195,190,183,${alpha})`;
      ctx.beginPath();
      ctx.ellipse(sx, sy, rx, ry, -0.2, 0, Math.PI * 2);
      ctx.fill();
    };
    if (stage <= 1) {
      drawSteamPuff(0.28, 0.14, 29.0, 4.2, 2.6, 0.65);
      drawSteamPuff(0.36, 0.07, 32.0, 5.4, 3.1, 0.45);
      drawSteamPuff(0.46, 0.01, 34.4, 4.4, 2.5, 0.28);
      if (stage === 0) drawSteamPuff(0.45, 0.11, 24.0, 3.2, 2.0, 0.52);
    } else {
      isoSmoke(ctx, pt, 0.25, 0.19, 21.8, 1.05, true);
    }

    // 3. 主红砖双跨工业大厂房（中北偏西，锯齿双坡屋顶 + 暖黄亮窗）
    if (stage <= 1) {
      isoGable(ctx, pt, 0.14, 0.24, 0.72, 0.46, 4.6, 7.2, 4.8, true, '#9e4b36', '#be6047', '#d17357', '#9c4833', '#54261a66');
      isoGable(ctx, pt, 0.20, 0.46, 0.74, 0.68, 4.6, 6.6, 4.4, true, '#9a4733', '#ba5c43', '#cd6e53', '#964430', '#54261a66');
      if (stage === 1) {
        // 受损：前跨红砖厂房屋面撕开焦黑洞口与墙面裂纹
        polygon(ctx, [pt(0.40, 0.52, 14.0), pt(0.60, 0.52, 13.6), pt(0.62, 0.65, 11.4), pt(0.42, 0.65, 11.7)], '#362e29', '#201a16aa', 0.65);
        strokeLine(ctx, pt(0.46, 0.53, 13.8), pt(0.55, 0.64, 11.5), '#5a5f64', 1.0);
        isoCrack(ctx, pt, [[0.32, 0.684, 10.6], [0.35, 0.684, 8.2], [0.33, 0.684, 5.4]], '#3d2219aa', 0.9);
      }
      // 厂房南墙暖黄工业拱窗阵列（受损熄灭两扇）
      for (const [wi, u] of ([0.28, 0.41, 0.54, 0.66] as const).entries()) {
        const [wx, wy] = pt(u, 0.684, 7.8);
        ctx.fillStyle = stage === 1 && (wi === 1 || wi === 2) ? '#3b332e' : '#efd28a';
        ctx.fillRect(wx - 1.4, wy - 1.8, 2.8, 3.4);
        ctx.strokeStyle = '#5a2d2066';
        ctx.lineWidth = 0.55;
        ctx.strokeRect(wx - 1.4, wy - 1.8, 2.8, 3.4);
      }
    } else {
      // 重创：后跨半塌焦黑，前跨屋顶坍塌露钢桁架、拱窗全黑破碎并喷火冒浓烟
      isoGable(ctx, pt, 0.14, 0.24, 0.46, 0.46, 4.6, 6.4, 4.2, true, '#853f2d', '#a2503b', '#b46047', '#7f3a29', '#451f1566');
      isoBox(ctx, pt, 0.46, 0.24, 0.72, 0.46, 4.6, 10.4, '#3c342f', '#823d2c', '#9c4b37', '#441e1566');
      isoBox(ctx, pt, 0.20, 0.46, 0.74, 0.68, 4.6, 10.2, '#342c28', '#833d2c', '#9e4c38', '#451f1577');
      // 暴露的扭曲黑色屋顶钢桁架
      strokeLine(ctx, pt(0.24, 0.50, 10.2), pt(0.50, 0.64, 12.6), '#2e3136', 1.4);
      strokeLine(ctx, pt(0.50, 0.64, 12.6), pt(0.70, 0.52, 10.2), '#2e3136', 1.4);
      strokeLine(ctx, pt(0.32, 0.48, 10.2), pt(0.60, 0.62, 10.4), '#3b3f45', 1.15);
      for (const u of [0.28, 0.41, 0.54, 0.66]) {
        const [wx, wy] = pt(u, 0.684, 7.6);
        ctx.fillStyle = u === 0.54 ? '#de6a2a' : '#2d2622';
        ctx.fillRect(wx - 1.4, wy - 1.8, 2.8, 3.4);
      }
      isoFire(ctx, pt, 0.52, 0.56, 10.5, 1.05);
    }

    // 4. 东侧红砖小工坊 / 锅炉房
    if (stage <= 1) {
      isoGable(ctx, pt, 0.75, 0.22, 0.93, 0.54, 4.6, 4.6, 3.4, false, '#984632', '#b55a41', '#c96b50', '#92422e', '#54261a55');
      if (stage === 1) isoRubble(ctx, pt, 0.72, 0.58, 4.65, 0.042, '#b96047', '#7b3928', '#9b4d37');
    } else {
      isoBox(ctx, pt, 0.75, 0.22, 0.93, 0.54, 4.6, 8.2, '#3a322d', '#803b2a', '#9b4a36', '#451f1566');
      isoFire(ctx, pt, 0.84, 0.38, 8.4, 0.82);
    }

    // 5. 庭院煤堆（重创时炸散泛红余烬）
    const [cx, cy] = pt(0.82, 0.69, 4.7);
    polygon(ctx, [[cx - 5.2, cy + 1.0], [cx - 0.6, cy - (stage === 2 ? 2.6 : 4.0)], [cx + 0.8, cy + 1.8]], '#525457');
    polygon(ctx, [[cx - 0.6, cy - (stage === 2 ? 2.6 : 4.0)], [cx + 5.0, cy + 0.8], [cx + 0.8, cy + 1.8]], '#343639');
    if (stage === 2) {
      polygon(ctx, [[cx - 1.4, cy + 0.2], [cx, cy - 1.0], [cx + 1.4, cy + 0.3]], '#e66c28');
    }

    // 6. 厂房顶阵营旗 + 烟雾
    isoBanner(ctx, pt, 0.62, 0.35, stage === 2 ? 10.6 : 16.5, 5.5, teamCol, lightCol, true, stage);
    if (stage === 1) isoSmoke(ctx, pt, 0.52, 0.56, 13.6, 0.85, false);
    if (stage === 2) {
      isoSmoke(ctx, pt, 0.53, 0.56, 13.6, 1.05, true);
      isoSmoke(ctx, pt, 0.84, 0.38, 11.2, 0.78, true);
    }
  }

  /**
   * 时代 5 · 机械化时代（WWII / 20世纪中叶重机械工业城）：
   * 粗粝暖灰混凝土基座 + 标志性二战「圆拱顶波纹钢坦克/兵工装配库」+ 粗犷防空指挥堡（顶置高射炮与钢架无线电铁塔）
   * + 双联军用圆柱储油罐 + 战时卡其工业装卸坪，整体敦实厚重，与现代大都会时代六彻底拉开时代鸿沟。
   */
  function paintCityMechanized(
    ctx: CanvasRenderingContext2D,
    pt: CityPt,
    teamCol: string,
    lightCol: string,
    stage: CityDamageStage = 0,
  ): void {
    // 1. 战时重型暖灰混凝土工业底座 + 深灰柏油装卸坪
    const baseTop = stage >= 3 ? '#9a9486' : stage === 2 ? '#a9a293' : '#b8b1a1';
    const baseR = stage >= 3 ? '#625d52' : stage === 2 ? '#6d675b' : '#777164';
    const baseL = stage >= 3 ? '#7c7669' : stage === 2 ? '#8a8374' : '#979080';
    isoBox(ctx, pt, 0, 0, 1, 1, 0, 4.4, baseTop, baseR, baseL, '#48433988');
    polygon(ctx, [pt(0.05, 0.05, 4.45), pt(0.95, 0.05, 4.45), pt(0.95, 0.95, 4.45), pt(0.05, 0.95, 4.45)], stage >= 3 ? '#a49e91' : stage === 2 ? '#b4ada0' : '#c5beb0');
    polygon(ctx, [pt(0.06, 0.56, 4.5), pt(0.94, 0.56, 4.5), pt(0.94, 0.92, 4.5), pt(0.06, 0.92, 4.5)], stage >= 3 ? '#535553' : '#686a68');
    if (stage <= 1) {
      strokeLine(ctx, pt(0.10, 0.74, 4.55), pt(0.90, 0.74, 4.55), '#d4c38577', 0.9);
    } else {
      strokeLine(ctx, pt(0.10, 0.74, 4.55), pt(0.42, 0.74, 4.55), '#c2b27855', 0.85);
      strokeLine(ctx, pt(0.64, 0.74, 4.55), pt(0.90, 0.74, 4.55), '#c2b27855', 0.85);
    }
    if (stage <= 1) {
      isoBox(ctx, pt, 0.02, 0.02, 0.98, 0.07, 4.4, 6.4, '#cec8ba', '#827c6e', '#a39c8d', '#4c473d66');
    } else {
      isoBox(ctx, pt, 0.02, 0.02, 0.56, 0.07, 4.4, 5.8, '#b5afa2', '#706b5f', '#8e887a', '#4c473d66');
    }

    if (stage >= 1) {
      isoScorch(ctx, pt, 0.54, 0.74, 4.56, 5.6, 3.0, stage === 1 ? 0.30 : 0.52);
    }

    const hU0 = 0.47;
    const hU1 = 0.93;
    const hV0 = 0.14;
    const hV1 = 0.56;
    const hBase = 4.4;
    const hWall = 4.6;
    const hArch = 5.4;
    const archAngles = [0, 0.25, 0.5, 0.75, 1];

    if (stage === 3) {
      // 废墟：保留混凝土底座、炸裂柏油坪、防空司令部混凝土断壁与钢筋、折断无线电铁塔、拱形装配库残钢肋与瘪油罐
      isoScorch(ctx, pt, 0.26, 0.28, 4.55, 9.6, 5.2, 0.56);
      isoScorch(ctx, pt, 0.70, 0.36, 4.55, 10.5, 5.6, 0.54);
      isoScorch(ctx, pt, 0.30, 0.76, 4.55, 8.8, 4.8, 0.62);
      // 1) 西北防空司令部炸裂混凝土残墙 + 弯曲外露钢筋
      isoBox(ctx, pt, 0.08, 0.09, 0.39, 0.19, 4.4, 10.6, '#b3ada0', '#726c60', '#90897b', '#413d3588');
      isoBox(ctx, pt, 0.08, 0.09, 0.19, 0.41, 4.4, 9.4, '#aba598', '#6c665b', '#888274', '#413d3588');
      isoCrack(ctx, pt, [[0.19, 0.412, 9.0], [0.15, 0.412, 6.8], [0.18, 0.412, 4.8]], '#2d2a25cc', 1.0);
      // 露出混凝土断面的钢筋毛刺
      strokeLine(ctx, pt(0.24, 0.14, 10.6), pt(0.29, 0.17, 13.0), '#3d4042', 0.95);
      strokeLine(ctx, pt(0.32, 0.14, 10.6), pt(0.38, 0.19, 12.2), '#3d4042', 0.9);
      // 折断斜倒的钢架无线电铁塔
      strokeLine(ctx, pt(0.20, 0.24, 9.2), pt(0.45, 0.44, 5.0), '#3d4240', 1.25);
      strokeLine(ctx, pt(0.26, 0.20, 8.8), pt(0.45, 0.44, 5.0), '#4e5452', 1.05);
      strokeLine(ctx, pt(0.31, 0.31, 7.2), pt(0.36, 0.27, 7.0), '#4a504e', 0.85);
      // 2) 标志性遗迹：圆拱波纹钢坦克装配库仅余混凝土矮墙 + 断裂扭曲的 3 道军绿半弧钢拱骨架
      isoBox(ctx, pt, hU0, hV0, hU1, hV0 + 0.08, hBase, hBase + 3.2, '#827e73', '#676359', '#7d786d', '#3e3a3277');
      isoBox(ctx, pt, hU0, hV0, hU0 + 0.08, hV1, hBase, hBase + 3.0, '#827e73', '#676359', '#7d786d', '#3e3a3277');
      for (const fv of [0.22, 0.36, 0.50]) {
        const stopAt = fv === 0.36 ? 2 : 3;
        for (let i = 0; i < stopAt; i++) {
          const t0 = archAngles[i]!;
          const t1 = archAngles[i + 1]!;
          const p0 = pt(hU0 + (hU1 - hU0) * t0, fv, hBase + 2.8 + Math.sin(Math.PI * (1 - t0)) * (hArch * 0.82));
          const p1 = pt(hU0 + (hU1 - hU0) * t1, fv, hBase + 2.8 + Math.sin(Math.PI * (1 - t1)) * (hArch * 0.82));
          strokeLine(ctx, p0, p1, '#586458', 1.5);
        }
      }
      isoRubble(ctx, pt, 0.72, 0.40, hBase + 0.05, 0.075, '#727e72', '#475147', '#5c675c');
      isoRubble(ctx, pt, 0.58, 0.48, hBase + 0.05, 0.055, '#9d978a', '#656055', '#807a6d');
      // 3) 西南炸瘪破裂的军用钢储油罐残壳 + 东南碉堡碎混凝土
      isoCylinder(ctx, pt, 0.20, 0.72, 0.11, 0.10, 4.5, 7.2, '#7d8280', '#606563', '#444947', '#323534', '#292d2b88');
      isoRubble(ctx, pt, 0.39, 0.79, 4.55, 0.06, '#6d7270', '#424745', '#575c5a');
      isoRubble(ctx, pt, 0.76, 0.82, 4.55, 0.065, '#a8a192', '#6a6559', '#878173');
      return;
    }

    // 2. 西北角：二战粗犷阶梯式混凝土防空司令部（Flak Tower / HQ）+ 顶置高射炮与钢架无线电铁塔
    const hqTop = stage === 2 ? 14.2 : 15.8;
    isoBox(ctx, pt, 0.08, 0.09, 0.41, 0.43, 4.4, hqTop, stage === 2 ? '#b8b1a2' : '#cbc4b4', stage === 2 ? '#757063' : '#868072', stage === 2 ? '#969082' : '#a8a192', '#4c473d88');
    for (const z of [8.2, 12.2]) {
      if (stage === 2 && z > 11.5) continue;
      polygon(ctx, [pt(0.12, 0.434, z), pt(0.37, 0.434, z), pt(0.37, 0.434, z + 1.5), pt(0.12, 0.434, z + 1.5)], '#4b4e4c');
      polygon(ctx, [pt(0.414, 0.13, z), pt(0.414, 0.39, z), pt(0.414, 0.39, z + 1.5), pt(0.414, 0.13, z + 1.5)], '#3a3d3b');
      if (stage <= 1) {
        polygon(ctx, [pt(0.15, 0.436, z + 0.3), pt(0.22, 0.436, z + 0.3), pt(0.22, 0.436, z + 1.2), pt(0.15, 0.436, z + 1.2)], '#e6c678aa');
      }
    }
    if (stage >= 1) {
      isoCrack(ctx, pt, [[0.30, 0.435, hqTop - 0.8], [0.27, 0.435, 10.6], [0.33, 0.435, 7.2]], '#2c2a26cc', stage === 2 ? 1.15 : 0.95);
    }
    // 防空塔顶部炮位胸墙（重创时炸缺一角熏黑）
    if (stage <= 1) {
      isoBox(ctx, pt, 0.12, 0.13, 0.37, 0.39, 15.8, 18.6, '#d3ccbd', '#8b8577', '#aea798', '#4c473d88');
      isoBox(ctx, pt, 0.25, 0.24, 0.34, 0.33, 18.6, 20.5, '#626863', '#3e433f', '#505651', '#292d2a88');
      strokeLine(ctx, pt(0.30, 0.28, 20.0), pt(0.43, 0.22, 24.4), '#303532', 1.65);
    } else {
      isoBox(ctx, pt, 0.12, 0.13, 0.31, 0.33, 14.2, 16.6, '#beb7a9', '#797467', '#9b9587', '#4c473d88');
      isoScorch(ctx, pt, 0.31, 0.31, 14.3, 4.8, 2.6, 0.6);
      // 倾斜冒烟的高射炮残座
      isoBox(ctx, pt, 0.25, 0.25, 0.34, 0.34, 14.2, 15.8, '#555b56', '#353936', '#464b47', '#24272588');
      strokeLine(ctx, pt(0.30, 0.29, 15.4), pt(0.45, 0.36, 17.0), '#2a2e2c', 1.6);
    }
    // 二战钢架无线电发射铁塔（受损微斜，重创拦腰折弯）
    const rBaseZ = stage === 2 ? 16.6 : 18.6;
    const rFL = pt(0.16, 0.26, rBaseZ);
    const rFR = pt(0.24, 0.26, rBaseZ);
    const rBL = pt(0.16, 0.18, rBaseZ);
    if (stage <= 1) {
      const lean = stage === 1 ? 0.035 : 0;
      const rTop = pt(0.20 + lean, 0.22 + lean * 0.5, stage === 1 ? 28.6 : 29.8);
      strokeLine(ctx, rFL, rTop, '#4a4f4d', 1.15);
      strokeLine(ctx, rFR, rTop, '#4a4f4d', 1.15);
      strokeLine(ctx, rBL, rTop, '#646b68', 0.9);
      strokeLine(ctx, pt(0.175 + lean * 0.35, 0.245, 22.4), pt(0.225 + lean * 0.35, 0.245, 22.4), '#555b58', 0.85);
      strokeLine(ctx, pt(0.185 + lean * 0.65, 0.235, 25.8), pt(0.215 + lean * 0.65, 0.235, 25.8), '#555b58', 0.8);
    } else {
      // 重创：折弯半截铁塔
      const rMid = pt(0.21, 0.22, 21.8);
      const rBent = pt(0.33, 0.27, 20.0);
      strokeLine(ctx, rFL, rMid, '#464b49', 1.15);
      strokeLine(ctx, rFR, rMid, '#464b49', 1.15);
      strokeLine(ctx, rBL, rMid, '#5e6562', 0.9);
      strokeLine(ctx, rMid, rBent, '#3c403e', 1.15);
    }

    // 3. 东半部：标志性二战「大跨度圆拱顶波纹钢坦克/兵工装配库」
    isoBox(ctx, pt, hU0, hV0, hU1, hV1, hBase, hBase + hWall, stage === 2 ? '#7b776b' : '#8e8a7d', stage === 2 ? '#686459' : '#7b7669', stage === 2 ? '#8a8578' : '#9c9688', '#48433977');
    polygon(ctx, [pt(0.55, hV1 + 0.004, hBase), pt(0.85, hV1 + 0.004, hBase), pt(0.85, hV1 + 0.004, hBase + 4.0), pt(0.55, hV1 + 0.004, hBase + 4.0)], '#3a3e3d');
    const archPtsS: Point[] = [];
    const archPtsN: Point[] = [];
    for (const t of archAngles) {
      const ang = Math.PI * (1 - t);
      const u = hU0 + (hU1 - hU0) * t;
      const dz = Math.sin(ang) * hArch;
      archPtsN.push(pt(u, hV0, hBase + hWall + dz));
      archPtsS.push(pt(u, hV1, hBase + hWall + dz));
    }
    const archShades = stage === 2
      ? (['#788377', '#6a7569', '#535e53', '#424c42'] as const)
      : (['#8e9a8d', '#818d80', '#677367', '#535e53'] as const);
    for (let i = 0; i < archAngles.length - 1; i++) {
      // 重创时右侧两段波纹钢屋面塌穿，露出焦黑拱肋与烈焰
      if (stage === 2 && i >= 2) continue;
      polygon(ctx, [archPtsN[i]!, archPtsN[i + 1]!, archPtsS[i + 1]!, archPtsS[i]!], archShades[i]!, '#3b423b55', 0.65);
    }
    if (stage <= 1) {
      polygon(ctx, [archPtsS[0]!, archPtsS[1]!, archPtsS[2]!, archPtsS[3]!, archPtsS[4]!], '#888275', '#46423877', 0.75);
      for (const fv of [0.28, 0.42]) {
        for (let i = 0; i < archAngles.length - 1; i++) {
          const t0 = archAngles[i]!;
          const t1 = archAngles[i + 1]!;
          const p0 = pt(hU0 + (hU1 - hU0) * t0, fv, hBase + hWall + Math.sin(Math.PI * (1 - t0)) * hArch);
          const p1 = pt(hU0 + (hU1 - hU0) * t1, fv, hBase + hWall + Math.sin(Math.PI * (1 - t1)) * hArch);
          strokeLine(ctx, p0, p1, '#39403944', 0.7);
        }
      }
      if (stage === 1) {
        // 受损：圆拱波纹钢屋面破开焦黑豁口 + 外露弧形钢肋
        polygon(ctx, [
          pt(0.68, 0.25, hBase + hWall + 4.9),
          pt(0.84, 0.24, hBase + hWall + 3.4),
          pt(0.85, 0.43, hBase + hWall + 3.1),
          pt(0.69, 0.44, hBase + hWall + 4.7),
        ], '#303431', '#1e211faa', 0.65);
        strokeLine(ctx, pt(0.70, 0.34, hBase + hWall + 4.8), pt(0.83, 0.34, hBase + hWall + 3.3), '#697469', 1.0);
      }
    } else {
      // 重创：半边塌陷的正面半圆墙 + 裸露扭曲钢拱肋 + 内部烈焰
      polygon(ctx, [archPtsS[0]!, archPtsS[1]!, archPtsS[2]!, pt(0.70, hV1, hBase + hWall)], '#767166', '#3d393077', 0.75);
      for (const fv of [0.24, 0.40]) {
        for (let i = 2; i < archAngles.length - 1; i++) {
          const t0 = archAngles[i]!;
          const t1 = archAngles[i + 1]!;
          const p0 = pt(hU0 + (hU1 - hU0) * t0, fv, hBase + hWall + Math.sin(Math.PI * (1 - t0)) * hArch);
          const p1 = pt(hU0 + (hU1 - hU0) * t1, fv, hBase + hWall + Math.sin(Math.PI * (1 - t1)) * hArch);
          strokeLine(ctx, p0, p1, '#4c554c', 1.25);
        }
      }
      isoScorch(ctx, pt, 0.76, 0.36, hBase + hWall + 0.4, 5.8, 3.2, 0.62);
      isoFire(ctx, pt, 0.76, 0.36, hBase + hWall + 0.6, 1.05);
    }

    // 4. 西南侧：双联军用铆接钢储油罐（受损熏黑，重创炸裂一只燃起油火黑烟）
    if (stage <= 1) {
      isoCylinder(ctx, pt, 0.20, 0.72, 0.11, 0.11, 4.5, 10.6, '#b0b5b2', '#8f9693', '#666d6a', '#c3c8c4', '#3f454277');
      isoCylinder(ctx, pt, 0.39, 0.79, 0.10, 0.10, 4.5, 9.8, stage === 1 ? '#9ba09d' : '#acb1ae', '#8b928f', '#636a67', stage === 1 ? '#a4a9a6' : '#bfc4c0', '#3f454277');
      if (stage === 1) isoScorch(ctx, pt, 0.39, 0.79, 9.85, 3.4, 2.0, 0.52);
    } else {
      isoCylinder(ctx, pt, 0.20, 0.72, 0.11, 0.11, 4.5, 9.6, '#909593', '#737976', '#515755', '#9ba09d', '#353a3877');
      isoScorch(ctx, pt, 0.20, 0.72, 9.65, 3.6, 2.1, 0.54);
      // 炸裂燃烧的副储油罐
      isoCylinder(ctx, pt, 0.39, 0.79, 0.10, 0.10, 4.5, 7.0, '#6e7371', '#535856', '#3b3f3e', '#2c2f2e', '#26292888');
      isoFire(ctx, pt, 0.39, 0.79, 7.2, 0.95);
    }

    // 东南哨所小碉堡
    if (stage <= 1) {
      isoBox(ctx, pt, 0.66, 0.74, 0.88, 0.90, 4.5, stage === 1 ? 8.0 : 8.6, '#c4bdad', '#7f796c', '#9f9888', '#49443a77');
      polygon(ctx, [pt(0.69, 0.904, 6.2), pt(0.85, 0.904, 6.2), pt(0.85, 0.904, 7.3), pt(0.69, 0.904, 7.3)], '#343735');
      if (stage === 1) isoRubble(ctx, pt, 0.62, 0.86, 4.55, 0.042, '#b6afa0', '#767063', '#968f80');
    } else {
      isoBox(ctx, pt, 0.66, 0.74, 0.84, 0.88, 4.5, 6.8, '#a69f90', '#6c665a', '#898274', '#403c3377');
      isoRubble(ctx, pt, 0.86, 0.88, 4.55, 0.052, '#afa899', '#716b5e', '#8e8879');
    }

    // 阵营标识条与司令部军旗 + 烟雾
    if (stage <= 1) {
      polygon(ctx, [pt(0.11, 0.435, 15.9), pt(0.38, 0.435, 15.9), pt(0.38, 0.435, 17.2), pt(0.11, 0.435, 17.2)], teamCol);
    } else {
      polygon(ctx, [pt(0.11, 0.435, 13.0), pt(0.28, 0.435, 13.0), pt(0.28, 0.435, 14.1), pt(0.11, 0.435, 14.1)], teamCol);
    }
    isoBanner(ctx, pt, 0.13, 0.14, rBaseZ, 5.6, teamCol, lightCol, true, stage);
    if (stage === 1) isoSmoke(ctx, pt, 0.39, 0.79, 10.6, 0.85, false);
    if (stage === 2) {
      isoSmoke(ctx, pt, 0.76, 0.36, 12.6, 1.05, true);
      isoSmoke(ctx, pt, 0.39, 0.79, 10.2, 0.95, true);
    }
  }

  /** 斜俯视 3D 流线未来穹顶（珠光圆顶/椭圆穹顶，用于时代八聚变城） */
  function isoDome(
    ctx: CanvasRenderingContext2D,
    pt: CityPt,
    cu: number,
    cv: number,
    ru: number,
    rv: number,
    z0: number,
    domeH: number,
    litCol: string,
    midCol: string,
    shadeCol: string,
    highlightCol: string,
    edgeCol = '#7c96a855',
  ): void {
    // 分 3 层渐收椭圆环构建圆润流畅的立体穹顶
    const layers: ReadonlyArray<readonly [number, number, number, number]> = [
      [1.0, 0.88, 0, domeH * 0.38],
      [0.88, 0.62, domeH * 0.38, domeH * 0.78],
      [0.62, 0.24, domeH * 0.78, domeH],
    ];
    const segs = 10;
    for (let li = 0; li < layers.length; li++) {
      const [rA, rB, zA, zB] = layers[li]!;
      const pA: Point[] = [];
      const pB: Point[] = [];
      for (let i = 0; i < segs; i++) {
        const ang = (i / segs) * Math.PI * 2;
        pA.push(pt(cu + Math.cos(ang) * ru * rA, cv + Math.sin(ang) * rv * rA, z0 + zA));
        pB.push(pt(cu + Math.cos(ang) * ru * rB, cv + Math.sin(ang) * rv * rB, z0 + zB));
      }
      // 由背向前的可见面顺序
      const order = [6, 7, 5, 8, 4, 9, 3, 0, 2, 1];
      for (const i of order) {
        const n = (i + 1) % segs;
        const col = i === 4 || i === 5 || i === 6 ? litCol : i === 3 || i === 7 || i === 2 ? midCol : shadeCol;
        polygon(ctx, [pB[i]!, pB[n]!, pA[n]!, pA[i]!], col, li === 0 ? edgeCol : undefined, 0.45);
      }
      if (li === layers.length - 1) {
        polygon(ctx, pB, highlightCol);
      }
    }
    // 穹顶西北迎光柔和镜面高光斑
    const [hx, hy] = pt(cu - ru * 0.22, cv - rv * 0.22, z0 + domeH * 0.82);
    ctx.fillStyle = 'rgba(255,255,255,0.55)';
    ctx.beginPath();
    ctx.ellipse(hx, hy, Math.max(2.2, ru * 18), Math.max(1.3, rv * 10), -0.35, 0, Math.PI * 2);
    ctx.fill();
  }

  /**
   * 时代 6 · 信息化时代（21世纪现代国际大都会 CBD）：
   * 彻底打破四宫格排布！采用「斜向现代绿意公园广场 + 标志性都市观光电视塔（圆球观景台）
   * + 拔地而起的斜切全玻璃幕墙摩天大楼 + 阶梯金融中心 H 停机坪 + 太阳能光伏现代展馆」，
   * 轻盈高耸的蔚蓝现代天际线，与二战敦实重工业时代五及军绿装甲时代七形成三足鼎立的视觉差分。
   */
  function paintCityInfo(
    ctx: CanvasRenderingContext2D,
    pt: CityPt,
    teamCol: string,
    lightCol: string,
    stage: CityDamageStage = 0,
  ): void {
    // 1. 现代整洁银灰底座 + 斜向城市绿地广场与深灰环道
    const baseTop = stage >= 3 ? '#b5bec6' : stage === 2 ? '#c8d1d8' : '#dde5eb';
    const baseR = stage >= 3 ? '#6f7d88' : stage === 2 ? '#7d8c98' : '#8c9ca8';
    const baseL = stage >= 3 ? '#8d9ba6' : stage === 2 ? '#9facb7' : '#b1c0cb';
    isoBox(ctx, pt, 0, 0, 1, 1, 0, 4.2, baseTop, baseR, baseL, '#54667477');
    polygon(ctx, [pt(0.04, 0.04, 4.25), pt(0.96, 0.04, 4.25), pt(0.96, 0.96, 4.25), pt(0.04, 0.96, 4.25)], stage >= 3 ? '#bcc5cc' : stage === 2 ? '#d2dbe2' : '#e7eef3');
    // 斜穿广场的现代沥青景观大道
    polygon(ctx, [pt(0.04, 0.68, 4.3), pt(0.68, 0.04, 4.3), pt(0.84, 0.04, 4.3), pt(0.04, 0.84, 4.3)], stage >= 3 ? '#465058' : '#54606b');
    if (stage <= 1) {
      strokeLine(ctx, pt(0.07, 0.75, 4.35), pt(0.75, 0.07, 4.35), '#edf3f799', 0.85);
    } else {
      strokeLine(ctx, pt(0.07, 0.75, 4.35), pt(0.32, 0.50, 4.35), '#cfd8df66', 0.8);
      strokeLine(ctx, pt(0.54, 0.28, 4.35), pt(0.75, 0.07, 4.35), '#cfd8df66', 0.8);
    }
    // 左前开阔市民绿地公园（随受损由翡翠绿转枯褐焦土）
    const parkCol = stage >= 3 ? '#6e6a59' : stage === 2 ? '#8b8a63' : stage === 1 ? '#7ca765' : '#7bb467';
    polygon(ctx, [pt(0.06, 0.84, 4.35), pt(0.54, 0.36, 4.35), pt(0.56, 0.86, 4.35), pt(0.14, 0.92, 4.35)], parkCol);
    const drawUrbanTree = (u: number, v: number, r = 2.9, dead = false): void => {
      const [tx, ty] = pt(u, v, 4.65);
      ctx.fillStyle = '#3c623444';
      ctx.beginPath();
      ctx.ellipse(tx + 0.8, ty + 0.9, r * 1.05, r * 0.6, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = dead ? '#5e5645' : '#4e8045';
      ctx.beginPath();
      ctx.arc(tx, ty - r * 0.45, r, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = dead ? '#82775f' : '#7ec06a';
      ctx.beginPath();
      ctx.arc(tx - r * 0.24, ty - r * 0.65, r * 0.72, 0, Math.PI * 2);
      ctx.fill();
    };
    if (stage === 0) {
      drawUrbanTree(0.16, 0.84, 2.8);
      drawUrbanTree(0.28, 0.76, 2.5);
      drawUrbanTree(0.42, 0.84, 2.7);
    } else if (stage === 1) {
      drawUrbanTree(0.16, 0.84, 2.8);
      drawUrbanTree(0.28, 0.76, 2.3, true);
      drawUrbanTree(0.42, 0.84, 2.7);
      isoScorch(ctx, pt, 0.36, 0.56, 4.38, 4.6, 2.6, 0.32);
    } else if (stage === 2) {
      drawUrbanTree(0.16, 0.84, 2.4, true);
      isoScorch(ctx, pt, 0.34, 0.72, 4.38, 6.2, 3.4, 0.46);
    }

    if (stage === 3) {
      // 废墟：保留现代银灰底座、裂开斜向大道、炸断广播电视塔柱与坠地碎蓝球、低矮玻璃钢骨摩天楼残基、破损 H 停机坪
      isoScorch(ctx, pt, 0.52, 0.28, 4.38, 9.8, 5.4, 0.56);
      isoScorch(ctx, pt, 0.76, 0.60, 4.38, 8.6, 4.6, 0.52);
      isoScorch(ctx, pt, 0.26, 0.76, 4.38, 7.2, 4.0, 0.50);
      isoCrack(ctx, pt, [[0.14, 0.66, 4.38], [0.46, 0.38, 4.38], [0.68, 0.16, 4.38]], '#283038aa', 1.0);
      // 标志性遗迹 1：轰断的银白广播电视塔残柱 + 滚落碎裂的蓝玻璃球观景舱
      isoCylinder(ctx, pt, 0.22, 0.22, 0.12, 0.08, 4.3, 8.4, '#c7d0d8', '#9eaab4', '#75838f', '#d5dee5', '#4c5d6b77');
      isoCylinder(ctx, pt, 0.22, 0.22, 0.055, 0.048, 8.4, 15.2, '#cfd8df', '#a5b2bc', '#7c8a96', '#3c454d', '#4c5d6b77');
      // 倒地碎裂的蓝玻璃球舱与弯折天线
      const [bx, by] = pt(0.32, 0.36, 5.4);
      ctx.fillStyle = '#3c6e8f';
      ctx.beginPath();
      ctx.arc(bx, by, 3.8, 0.15, Math.PI * 1.65);
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = '#74b3d4';
      ctx.beginPath();
      ctx.arc(bx - 0.8, by - 0.7, 2.0, 0.3, Math.PI * 1.4);
      ctx.fill();
      strokeLine(ctx, pt(0.34, 0.38, 5.6), pt(0.46, 0.48, 4.6), '#7b8a96', 1.15);
      // 标志性遗迹 2：玻璃摩天主大厦残基（仅余底层 3 层暗碎幕墙 + 裸露弯曲银灰钢柱）
      isoBox(ctx, pt, 0.40, 0.12, 0.67, 0.39, 4.3, 10.6, '#465562', '#355f7e', '#4f83a8', '#c0d4e2aa');
      strokeLine(ctx, pt(0.40, 0.39, 7.6), pt(0.67, 0.39, 7.6), '#b8d0e088', 0.7);
      strokeLine(ctx, pt(0.42, 0.14, 10.6), pt(0.43, 0.15, 14.4), '#8fa2b0', 1.1);
      strokeLine(ctx, pt(0.65, 0.14, 10.6), pt(0.63, 0.16, 13.4), '#8fa2b0', 1.0);
      strokeLine(ctx, pt(0.42, 0.37, 10.6), pt(0.48, 0.34, 12.8), '#6b7e8c', 0.95);
      // 标志性遗迹 3：东侧金融中心残楼与熏黑裂开的半个 H 停机坪
      isoBox(ctx, pt, 0.65, 0.44, 0.92, 0.71, 4.3, 9.2, '#b4c0ca', '#476e8c', '#6390b2', '#cfdce6aa');
      const [hx, hy] = pt(0.785, 0.57, 9.35);
      ctx.fillStyle = '#3f4a53';
      ctx.beginPath();
      ctx.ellipse(hx, hy, 4.5, 2.5, 0, 0, Math.PI * 2);
      ctx.fill();
      strokeLine(ctx, [hx - 1.5, hy - 0.9], [hx - 1.5, hy + 0.9], '#cfd8dfaa', 0.85);
      strokeLine(ctx, [hx - 1.5, hy], [hx + 1.1, hy], '#cfd8dfaa', 0.75);
      // 碎晶蓝玻璃瓦砾与破碎深蓝光伏板残片
      isoRubble(ctx, pt, 0.54, 0.52, 4.35, 0.055, '#68a2c8', '#38688a', '#4f84a8');
      isoRubble(ctx, pt, 0.70, 0.82, 4.35, 0.068, '#2b4a70', '#1c324d', '#243f60');
      isoRubble(ctx, pt, 0.80, 0.84, 4.35, 0.05, '#b6c1ca', '#75838f', '#95a3ae');
      return;
    }

    // 2. 西北标志性「现代都市广播电视观光塔」（受损微弯裂球，重创断针碎球冒黑烟）
    isoCylinder(ctx, pt, 0.22, 0.22, 0.12, 0.08, 4.3, 8.6, stage === 2 ? '#d6dfe6' : '#eef3f7', stage === 2 ? '#b4c0ca' : '#cad5de', '#9aaab6', '#f4f8fb', '#5b6f7e66');
    isoCylinder(ctx, pt, 0.22, 0.22, 0.055, 0.042, 8.6, stage === 2 ? 24.5 : 27.5, stage === 2 ? '#dce4eb' : '#f2f6f9', '#d2dce4', '#a1b1be', '#ffffff', '#5b6f7e55');
    // 标志性悬浮玻璃观景球舱
    const [px, py] = pt(0.22, 0.22, stage === 2 ? 21.0 : 23.0);
    ctx.fillStyle = stage === 2 ? '#427594' : '#5da9d4';
    ctx.beginPath();
    ctx.arc(px, py, 4.8, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = stage === 2 ? '#6ea6c4' : '#a2e2f8';
    ctx.beginPath();
    ctx.arc(px - 1.0, py - 1.1, stage === 2 ? 2.4 : 3.2, 0, Math.PI * 2);
    ctx.fill();
    if (stage >= 1) {
      // 球舱表面暗裂与熏黑缺口
      polygon(ctx, [[px + 0.4, py - 2.6], [px + 4.0, py - 0.8], [px + 3.2, py + 2.6], [px + 0.2, py + 0.8]], '#28323a');
    }
    ctx.strokeStyle = stage === 2 ? '#b8c6d0' : '#f2f8fb';
    ctx.lineWidth = 1.0;
    ctx.beginPath();
    ctx.ellipse(px, py + 0.4, 5.4, 2.1, 0, 0, Math.PI * 2);
    ctx.stroke();
    // 电视塔发射天线针
    if (stage === 0) {
      const tvTop = pt(0.22, 0.22, 39.2);
      strokeLine(ctx, pt(0.22, 0.22, 27.5), tvTop, '#d7e2ea', 1.4);
      strokeLine(ctx, pt(0.22, 0.22, 27.5), tvTop, '#637a8c88', 0.6);
      ctx.fillStyle = teamCol;
      ctx.beginPath();
      ctx.arc(tvTop[0], tvTop[1], 1.4, 0, Math.PI * 2);
      ctx.fill();
    } else if (stage === 1) {
      // 受损：天线微弯
      const tvTop = pt(0.25, 0.23, 37.8);
      strokeLine(ctx, pt(0.22, 0.22, 27.5), tvTop, '#cad6df', 1.3);
      ctx.fillStyle = teamCol;
      ctx.beginPath();
      ctx.arc(tvTop[0], tvTop[1], 1.2, 0, Math.PI * 2);
      ctx.fill();
    } else {
      // 重创：天线拦腰折断并冒黑烟
      strokeLine(ctx, pt(0.22, 0.22, 24.5), pt(0.27, 0.25, 29.8), '#9fb0bd', 1.2);
      isoSmoke(ctx, pt, 0.24, 0.23, 22.8, 0.82, true);
    }

    // 3. 中央偏北：现代斜切晶蓝摩天主大厦
    const drawSkyscraper = (u0: number, v0: number, u1: number, v1: number, z0: number, z1: number, slant: number): void => {
      const bNE = pt(u1, v0, z0);
      const bSE = pt(u1, v1, z0);
      const bSW = pt(u0, v1, z0);
      const tNW = pt(u0, v0, z1 + slant);
      const tNE = pt(u1, v0, z1 + slant * 0.45);
      const tSE = pt(u1, v1, z1);
      const tSW = pt(u0, v1, z1 + slant * 0.45);
      polygon(ctx, [tNE, tSE, bSE, bNE], stage === 2 ? '#31648a' : '#3d82b3', '#e6f2f8cc', 0.85);
      polygon(ctx, [tSW, tSE, bSE, bSW], stage === 2 ? '#4d8bb5' : '#65b0df', '#eff7fccc', 0.85);
      if (stage <= 1) {
        polygon(ctx, [
          pt(u0 + (u1 - u0) * 0.10, v1, z0 + (z1 - z0) * 0.82),
          pt(u0 + (u1 - u0) * 0.45, v1, z0 + (z1 - z0) * 0.94),
          pt(u0 + (u1 - u0) * 0.84, v1, z0 + (z1 - z0) * 0.28),
          pt(u0 + (u1 - u0) * 0.48, v1, z0 + (z1 - z0) * 0.16),
        ], stage === 1 ? 'rgba(220,246,255,0.22)' : 'rgba(220,246,255,0.34)');
      }
      const floors = Math.max(3, Math.floor((z1 - z0) / 4.4));
      for (let f = 1; f < floors; f++) {
        const zf = z0 + ((z1 - z0) * f) / floors;
        strokeLine(ctx, pt(u0, v1, zf), pt(u1, v1, zf), '#e6f4fcaa', 0.7);
        strokeLine(ctx, pt(u1, v0, zf), pt(u1, v1, zf), '#c4dff088', 0.65);
      }
      polygon(ctx, [tNW, tNE, tSE, tSW], stage === 2 ? '#435361' : '#a8e0f7', '#f5fafe', 1.0);
    };

    const skyH = stage === 2 ? 21.8 : 28.5;
    const skySlant = stage === 2 ? 2.4 : 6.2;
    drawSkyscraper(0.39, 0.11, 0.67, 0.39, 4.3, skyH, skySlant);
    if (stage === 0) {
      strokeLine(ctx, pt(0.39, 0.39, 28.0), pt(0.67, 0.39, 28.0), teamCol, 1.6);
      strokeLine(ctx, pt(0.46, 0.18, 33.4), pt(0.46, 0.18, 38.0), '#7a95aa', 1.0);
    } else if (stage === 1) {
      strokeLine(ctx, pt(0.39, 0.39, 28.0), pt(0.67, 0.39, 28.0), teamCol, 1.5);
      strokeLine(ctx, pt(0.46, 0.18, 33.4), pt(0.46, 0.18, 37.6), '#7a95aa', 0.95);
      // 受损：玻璃幕墙中上部暗碎破口 + 斜裂纹
      polygon(ctx, [pt(0.48, 0.392, 18.2), pt(0.62, 0.392, 18.2), pt(0.62, 0.392, 23.4), pt(0.48, 0.392, 23.4)], '#263038');
      strokeLine(ctx, pt(0.48, 0.393, 20.8), pt(0.62, 0.393, 20.8), '#9fb6c7', 0.75);
      isoCrack(ctx, pt, [[0.52, 0.393, 18.2], [0.49, 0.393, 14.0], [0.55, 0.393, 10.2]], '#1e2830cc', 0.9);
    } else {
      // 重创：楼顶轰塌外露钢骨 + 大面积暗碎玻璃窗 + 燃火浓黑烟
      polygon(ctx, [pt(0.44, 0.392, 11.4), pt(0.63, 0.392, 11.4), pt(0.63, 0.392, 18.6), pt(0.44, 0.392, 18.6)], '#212930');
      polygon(ctx, [pt(0.672, 0.16, 13.0), pt(0.672, 0.34, 13.0), pt(0.672, 0.34, 20.4), pt(0.672, 0.16, 20.4)], '#1d242b');
      strokeLine(ctx, pt(0.44, 0.15, 24.0), pt(0.45, 0.16, 28.6), '#93a6b5', 1.1);
      strokeLine(ctx, pt(0.64, 0.16, 23.0), pt(0.61, 0.22, 27.4), '#8598a8', 1.0);
      isoFire(ctx, pt, 0.55, 0.28, 22.8, 1.05);
      isoFire(ctx, pt, 0.54, 0.39, 15.6, 0.78);
    }

    // 4. 东侧阶梯现代金融中心 + 屋顶白色 H 停机坪
    const finH = stage === 2 ? 13.4 : 17.2;
    isoBox(ctx, pt, 0.64, 0.42, 0.93, 0.72, 4.3, finH, stage === 2 ? '#c4cfd8' : '#e6eef4', stage === 2 ? '#417396' : '#508fb9', stage === 2 ? '#5e96ba' : '#77bbe3', '#eef6facc');
    for (const z of [8.2, 11.8, 15.0]) {
      if (z >= finH - 0.8) continue;
      strokeLine(ctx, pt(0.64, 0.72, z), pt(0.93, 0.72, z), '#eef7fcaa', 0.7);
      strokeLine(ctx, pt(0.93, 0.42, z), pt(0.93, 0.72, z), '#cbe3f288', 0.65);
    }
    const [hx, hy] = pt(0.785, 0.57, finH + 0.15);
    ctx.fillStyle = stage === 2 ? '#3c4750' : '#53626e';
    ctx.beginPath();
    ctx.ellipse(hx, hy, 5.2, 3.0, 0, 0, Math.PI * 2);
    ctx.fill();
    strokeLine(ctx, [hx - 1.7, hy - 1.1], [hx - 1.7, hy + 1.1], '#f4f9fc', 0.95);
    if (stage <= 1) {
      strokeLine(ctx, [hx + 1.7, hy - 1.1], [hx + 1.7, hy + 1.1], '#f4f9fc', 0.95);
      strokeLine(ctx, [hx - 1.7, hy], [hx + 1.7, hy], '#f4f9fc', 0.85);
      if (stage === 1) isoScorch(ctx, pt, 0.83, 0.60, finH + 0.25, 3.2, 1.8, 0.45);
    } else {
      isoScorch(ctx, pt, 0.80, 0.58, finH + 0.25, 4.6, 2.5, 0.58);
      isoFire(ctx, pt, 0.82, 0.58, finH + 0.4, 0.85);
    }

    // 5. 东南现代流线科技会展中心 + 屋顶深蓝太阳能光伏板
    if (stage <= 1) {
      isoBox(ctx, pt, 0.54, 0.74, 0.88, 0.93, 4.3, 10.6, '#eef4f8', '#609dc4', '#86c6e8', '#f4f9fcaa');
      for (const [si, su] of ([0.58, 0.72] as const).entries()) {
        polygon(ctx, [
          pt(su, 0.78, 10.8),
          pt(su + 0.11, 0.78, 10.8),
          pt(su + 0.11, 0.89, 10.8),
          pt(su, 0.89, 10.8),
        ], stage === 1 && si === 1 ? '#2a3440' : '#264b78', '#a3d0f2aa', 0.65);
      }
      if (stage === 1) isoRubble(ctx, pt, 0.50, 0.86, 4.35, 0.04, '#83b4d4', '#4d7a9a', '#6898b8');
    } else {
      isoBox(ctx, pt, 0.54, 0.74, 0.84, 0.92, 4.3, 7.8, '#5a6a76', '#4a7a9c', '#6397bb', '#c8dbe8aa');
      isoRubble(ctx, pt, 0.72, 0.83, 7.8, 0.048, '#284972', '#1b324e', '#223e60');
    }

    // 6. 摩天主楼阵营旗 + 烟雾
    isoBanner(ctx, pt, 0.54, 0.22, stage === 2 ? 23.6 : 31.8, 5.2, teamCol, lightCol, true, stage);
    if (stage === 1) isoSmoke(ctx, pt, 0.56, 0.38, 22.8, 0.85, false);
    if (stage === 2) {
      isoSmoke(ctx, pt, 0.55, 0.28, 26.0, 1.05, true);
      isoSmoke(ctx, pt, 0.82, 0.58, 16.4, 0.85, true);
    }
  }

  /**
   * 时代 7 · 装甲时代（Armor Age）：
   * 军绿钛灰六边形复合装甲甲板 + 重型斜壁八角防爆主堡（顶置双联炮塔）+ 标志性钢铁机甲龙门吊架 + 警示标线地堡，
   * 厚重硬核的军工堡垒剪影，与时代六晶莹玻璃和时代八纯白聚变穹顶彻底拉开视觉跨度。
   */
  function paintCityArmor(
    ctx: CanvasRenderingContext2D,
    pt: CityPt,
    teamCol: string,
    lightCol: string,
    stage: CityDamageStage = 0,
  ): void {
    // 1. 厚重六边形复合装甲底座甲板（标志性六边形装甲板）
    const baseTop = stage >= 3 ? '#7c887e' : stage === 2 ? '#8b988d' : '#9aa89c';
    const baseR = stage >= 3 ? '#465149' : stage === 2 ? '#4f5b53' : '#57645b';
    const baseL = stage >= 3 ? '#606d63' : stage === 2 ? '#6b796e' : '#768579';
    isoBox(ctx, pt, 0, 0, 1, 1, 0, 5.8, baseTop, baseR, baseL, '#323c3699');
    polygon(ctx, [pt(0.05, 0.05, 5.85), pt(0.95, 0.05, 5.85), pt(0.95, 0.95, 5.85), pt(0.05, 0.95, 5.85)], stage >= 3 ? '#727f75' : stage === 2 ? '#808e83' : '#8e9d91');
    const drawHexPlate = (cu: number, cv: number, r: number, charred = false): void => {
      const hex: Point[] = [];
      for (let i = 0; i < 6; i++) {
        const a = (i / 6) * Math.PI * 2 + Math.PI / 6;
        hex.push(pt(cu + Math.cos(a) * r, cv + Math.sin(a) * r, 5.9));
      }
      polygon(ctx, hex, charred ? '#6c776e' : stage === 2 ? '#95a396' : '#a7b5a8', '#46544b88', 0.85);
    };
    drawHexPlate(0.28, 0.28, 0.21, stage >= 3);
    drawHexPlate(0.73, 0.28, 0.21, stage >= 2);
    drawHexPlate(0.28, 0.73, 0.21, stage >= 3);
    drawHexPlate(0.73, 0.73, 0.21, stage >= 3);

    if (stage >= 1) {
      isoScorch(ctx, pt, 0.52, 0.52, 5.94, 5.5, 3.0, stage === 1 ? 0.28 : 0.50);
    }

    if (stage === 3) {
      // 废墟：保留军绿六边形复合装甲底盘、炸塌的八角装甲主堡残壳+坠落双联炮塔、折塌龙门吊主梁与警示黄残块、撕裂装甲板
      isoScorch(ctx, pt, 0.28, 0.28, 5.95, 9.5, 5.2, 0.58);
      isoScorch(ctx, pt, 0.74, 0.28, 5.95, 8.8, 4.8, 0.54);
      isoScorch(ctx, pt, 0.74, 0.74, 5.95, 7.6, 4.2, 0.52);
      isoCrack(ctx, pt, [[0.14, 0.50, 5.96], [0.50, 0.48, 5.96], [0.84, 0.56, 5.96]], '#262e29aa', 1.1);
      // 标志性遗迹 1：西北八角装甲主堡炸塌低矮残壳 + 倾覆的双联炮塔残骸
      isoCylinder(ctx, pt, 0.28, 0.27, 0.24, 0.21, 5.8, 10.6, '#8b988c', '#6a776d', '#49544d', '#3a423d', '#28302b88');
      isoBox(ctx, pt, 0.36, 0.36, 0.48, 0.47, 5.9, 8.0, '#68736d', '#3b4340', '#505a55', '#22282588');
      strokeLine(ctx, pt(0.42, 0.41, 7.6), pt(0.58, 0.50, 6.2), '#262d2b', 1.9);
      strokeLine(ctx, pt(0.39, 0.45, 7.4), pt(0.52, 0.56, 6.2), '#262d2b', 1.8);
      // 标志性遗迹 2：东北起降甲板暗黄标线 + 折断倒伏的钢铁龙门吊主钢梁与警示黄吊车残块
      polygon(ctx, [pt(0.56, 0.12, 6.0), pt(0.90, 0.12, 6.0), pt(0.90, 0.44, 6.0), pt(0.56, 0.44, 6.0)], '#46504a', '#2b322f88', 0.75);
      strokeLine(ctx, pt(0.60, 0.16, 6.1), pt(0.76, 0.16, 6.1), '#b58d3e88', 1.1);
      isoBox(ctx, pt, 0.60, 0.13, 0.67, 0.20, 6.0, 10.4, '#737f78', '#3e4743', '#57635c', '#242b2888');
      // 倒塌的斜跨钢梁
      polygon(ctx, [pt(0.62, 0.16, 9.6), pt(0.67, 0.16, 9.6), pt(0.88, 0.42, 6.4), pt(0.81, 0.42, 6.4)], '#859289', '#2b332f88', 0.8);
      isoRubble(ctx, pt, 0.74, 0.32, 6.05, 0.052, '#c89e48', '#896728', '#a88136');
      // 标志性遗迹 3：西南防爆地堡炸裂残壁 + 东南哨堡撕裂装甲板
      isoBox(ctx, pt, 0.10, 0.58, 0.40, 0.72, 5.8, 9.2, '#8b988c', '#4c5850', '#69776d', '#28302b88');
      isoRubble(ctx, pt, 0.30, 0.78, 5.95, 0.068, '#839085', '#49544c', '#66746a');
      isoCylinder(ctx, pt, 0.74, 0.74, 0.19, 0.17, 5.8, 8.8, '#879488', '#657268', '#455149', '#38403b', '#28302b88');
      isoRubble(ctx, pt, 0.70, 0.78, 5.95, 0.055, '#9ea9a0', '#636e66', '#808c83');
      return;
    }

    // 2. 西北重型八角复合装甲指挥主堡 + 顶置双联装防御炮塔
    const keepH = stage === 2 ? 15.2 : 17.6;
    isoCylinder(ctx, pt, 0.28, 0.27, 0.24, 0.20, 5.8, keepH, stage === 2 ? '#98a69a' : '#b0beb1', stage === 2 ? '#758478' : '#88978b', stage === 2 ? '#4d5a52' : '#5b6960', stage === 2 ? '#a5b2a6' : '#bdcabd', '#343e3899');
    if (stage <= 1) {
      isoCylinder(ctx, pt, 0.28, 0.27, 0.16, 0.13, 17.6, 21.0, '#9eada0', '#79887c', '#505e55', '#b1bfb2', '#343e3888');
      isoBox(ctx, pt, 0.22, 0.21, 0.34, 0.33, 21.0, 23.8, '#7a8780', '#444e4a', '#5d6963', '#272f2c99');
      strokeLine(ctx, pt(0.31, 0.25, 22.8), pt(0.49, 0.32, 24.0), '#2d3533', 1.8);
      strokeLine(ctx, pt(0.29, 0.29, 22.8), pt(0.47, stage === 1 ? 0.38 : 0.36, stage === 1 ? 23.0 : 24.0), '#2d3533', 1.8);
      const [lx, ly] = pt(0.32, 0.45, 13.5);
      ctx.fillStyle = stage === 1 ? '#b88535' : '#e5a944';
      ctx.fillRect(lx - 1.4, ly - 0.9, 2.8, 1.8);
      if (stage === 1) {
        isoCrack(ctx, pt, [[0.34, 0.45, 16.4], [0.31, 0.46, 12.2], [0.36, 0.44, 8.2]], '#242b27cc', 1.0);
        isoScorch(ctx, pt, 0.33, 0.42, 17.7, 3.6, 2.0, 0.46);
      }
    } else {
      // 重创：顶层炮塔被轰掀半毁、一根炮管折断，装甲颈部喷火冒浓烟
      isoCylinder(ctx, pt, 0.28, 0.27, 0.16, 0.14, 15.2, 17.6, '#849286', '#647267', '#434f47', '#353d38', '#28302b88');
      isoBox(ctx, pt, 0.22, 0.22, 0.33, 0.32, 17.6, 19.6, '#646f69', '#38403d', '#4d5752', '#22282599');
      strokeLine(ctx, pt(0.30, 0.27, 18.8), pt(0.46, 0.36, 17.4), '#252b29', 1.8);
      isoScorch(ctx, pt, 0.31, 0.30, 17.7, 5.0, 2.8, 0.60);
      isoFire(ctx, pt, 0.31, 0.30, 17.9, 1.05);
    }

    // 3. 东北重型钢铁机甲装配龙门吊架与起降甲板
    polygon(ctx, [pt(0.56, 0.12, 6.0), pt(0.90, 0.12, 6.0), pt(0.90, 0.44, 6.0), pt(0.56, 0.44, 6.0)], '#58645d', '#353e3a88', 0.75);
    strokeLine(ctx, pt(0.60, 0.16, 6.1), pt(0.86, 0.16, 6.1), '#dfad4d', 1.2);
    strokeLine(ctx, pt(0.60, 0.40, 6.1), pt(0.86, 0.40, 6.1), '#dfad4d', 1.2);
    if (stage <= 1) {
      const topR = stage === 1 ? 16.8 : 17.8;
      isoBox(ctx, pt, 0.60, 0.13, 0.67, 0.20, 6.0, 17.8, '#8a9790', '#4b5651', '#68756e', '#2d363288');
      isoBox(ctx, pt, 0.80, 0.34, 0.87, 0.41, 6.0, topR, '#8a9790', '#4b5651', '#68756e', '#2d363288');
      polygon(ctx, [
        pt(0.59, 0.14, 17.6),
        pt(0.66, 0.14, 17.6),
        pt(0.87, 0.39, topR - 0.2),
        pt(0.80, 0.39, topR - 0.2),
      ], stage === 1 ? '#8c9990' : '#a4b2a8', '#333d3888', 0.8);
      polygon(ctx, [
        pt(0.59, 0.14, 17.6),
        pt(0.80, 0.39, topR - 0.2),
        pt(0.80, 0.39, topR - 2.2),
        pt(0.59, 0.14, 15.6),
      ], '#5c6962', '#2f383488', 0.75);
      isoBox(ctx, pt, 0.70, 0.24, 0.76, 0.30, 14.5, 16.2, '#e2b254', '#a67d30', '#c79940', '#47361577');
    } else {
      // 重创：前钢柱折断，龙门主梁斜塌砸在起降甲板上并起火
      isoBox(ctx, pt, 0.60, 0.13, 0.67, 0.20, 6.0, 15.8, '#78847d', '#414a46', '#5c6761', '#28302c88');
      isoBox(ctx, pt, 0.80, 0.34, 0.87, 0.41, 6.0, 9.2, '#737f78', '#3d4642', '#57625c', '#28302c88');
      polygon(ctx, [pt(0.59, 0.14, 15.4), pt(0.66, 0.14, 15.4), pt(0.87, 0.39, 8.6), pt(0.80, 0.39, 8.6)], '#8d9b92', '#2e373288', 0.8);
      isoBox(ctx, pt, 0.72, 0.26, 0.78, 0.32, 6.1, 8.0, '#cfa048', '#906c28', '#b08638', '#402f1277');
      isoFire(ctx, pt, 0.76, 0.32, 8.0, 0.9);
    }

    // 4. 西南重型斜壁防爆地堡
    if (stage <= 1) {
      isoBox(ctx, pt, 0.10, 0.58, 0.44, 0.88, 5.8, 12.6, '#aebbae', '#5d6b62', '#7e8d82', '#323c3688');
      isoBox(ctx, pt, 0.15, 0.63, 0.39, 0.83, 12.6, 14.2, '#8b998d', '#505d55', '#6c7a70', '#323c3688');
      polygon(ctx, [pt(0.14, 0.885, 8.2), pt(0.40, 0.885, 8.2), pt(0.40, 0.885, 10.2), pt(0.14, 0.885, 10.2)], teamCol);
      if (stage === 1) isoScorch(ctx, pt, 0.27, 0.74, 14.25, 3.6, 2.0, 0.45);
    } else {
      isoBox(ctx, pt, 0.10, 0.58, 0.44, 0.88, 5.8, 11.4, '#444d47', '#4e5a52', '#6a786e', '#28302b88');
      isoScorch(ctx, pt, 0.27, 0.73, 11.45, 5.0, 2.8, 0.62);
      polygon(ctx, [pt(0.14, 0.885, 7.6), pt(0.32, 0.885, 7.6), pt(0.32, 0.885, 9.4), pt(0.14, 0.885, 9.4)], teamCol);
    }

    // 5. 东南加固装甲哨堡与军用雷达圆罩
    if (stage <= 1) {
      isoCylinder(ctx, pt, 0.74, 0.74, 0.19, 0.16, 5.8, 13.6, '#a9b7aa', '#819084', '#55635a', '#b6c4b7', '#323c3688');
      isoCylinder(ctx, pt, 0.74, 0.74, 0.08, 0.06, 13.6, 15.6, stage === 1 ? '#a4b0a6' : '#c8d3ca', '#97a59a', '#6d7b71', stage === 1 ? '#7d8a80' : '#d9e3db');
      if (stage === 1) isoScorch(ctx, pt, 0.76, 0.76, 15.65, 2.6, 1.5, 0.48);
    } else {
      isoCylinder(ctx, pt, 0.74, 0.74, 0.19, 0.16, 5.8, 11.2, '#8f9d90', '#6d7b70', '#4a574f', '#38403b', '#28302b88');
      isoScorch(ctx, pt, 0.74, 0.74, 11.25, 4.4, 2.4, 0.58);
      isoRubble(ctx, pt, 0.64, 0.82, 5.95, 0.048, '#95a397', '#5a665d', '#778579');
    }

    // 6. 战术铁杆阵营军旗 + 烟雾
    isoBanner(ctx, pt, 0.18, 0.18, stage === 2 ? 17.6 : 21.0, 5.8, teamCol, lightCol, true, stage);
    if (stage === 1) isoSmoke(ctx, pt, 0.75, 0.75, 16.0, 0.85, false);
    if (stage === 2) {
      isoSmoke(ctx, pt, 0.31, 0.30, 20.6, 1.05, true);
      isoSmoke(ctx, pt, 0.76, 0.32, 11.0, 0.9, true);
    }
  }

  /**
   * 时代 8 · 聚变时代（Fusion Age）：
   * 珠光纯白未来底座 + 纵横发光青蓝聚变能量导流沟槽 + 巨型光滑椭圆形珠光穹顶 + 中央托卡马克聚变光环与悬浮能量尖塔，
   * 极具未来科幻乌托邦史诗感，与时代七冷硬军绿装甲形成终极文明跃迁对比。
   */
  function paintCityFusion(
    ctx: CanvasRenderingContext2D,
    pt: CityPt,
    teamCol: string,
    lightCol: string,
    stage: CityDamageStage = 0,
  ): void {
    // 1. 珠光洁白未来底座（随受损逐级失光熏灰）
    const baseTop = stage >= 3 ? '#bac6d0' : stage === 2 ? '#d3dee6' : '#eef4f8';
    const baseR = stage >= 3 ? '#768896' : stage === 2 ? '#8a9eab' : '#9eb2c0';
    const baseL = stage >= 3 ? '#96a8b5' : stage === 2 ? '#aebfca' : '#c4d4df';
    isoBox(ctx, pt, 0, 0, 1, 1, 0, 5.0, baseTop, baseR, baseL, '#657f9188');
    polygon(ctx, [pt(0.05, 0.05, 5.05), pt(0.95, 0.05, 5.05), pt(0.95, 0.95, 5.05), pt(0.05, 0.95, 5.05)], stage >= 3 ? '#c2ced7' : stage === 2 ? '#dce5ec' : '#f4f8fb');

    // 2. 纵横交错的聚变能量导流光脉（常态璀璨，受损局部熄灭，重创残弱过载，废墟彻底熄灭成死灰沟槽）
    const drawConduit = (u0: number, v0: number, u1: number, v1: number, dead = false): void => {
      const a = pt(u0, v0, 5.15);
      const b = pt(u1, v1, 5.15);
      if (dead) {
        strokeLine(ctx, a, b, '#566470', 2.0);
        strokeLine(ctx, a, b, '#353e46', 0.9);
        return;
      }
      strokeLine(ctx, a, b, 'rgba(72,218,246,0.34)', 4.2);
      strokeLine(ctx, a, b, '#6be7fc', 1.7);
      strokeLine(ctx, a, b, '#dafaff', 0.75);
    };
    if (stage === 0) {
      drawConduit(0.06, 0.50, 0.94, 0.50);
      drawConduit(0.50, 0.06, 0.50, 0.94);
    } else if (stage === 1) {
      drawConduit(0.06, 0.50, 0.56, 0.50);
      drawConduit(0.56, 0.50, 0.94, 0.50, true);
      drawConduit(0.50, 0.06, 0.50, 0.94);
    } else if (stage === 2) {
      drawConduit(0.06, 0.50, 0.34, 0.50);
      drawConduit(0.34, 0.50, 0.94, 0.50, true);
      drawConduit(0.50, 0.06, 0.50, 0.44, true);
      drawConduit(0.50, 0.44, 0.50, 0.72);
      drawConduit(0.50, 0.72, 0.50, 0.94, true);
    } else {
      drawConduit(0.06, 0.50, 0.94, 0.50, true);
      drawConduit(0.50, 0.06, 0.50, 0.94, true);
    }

    // 外环能量光圈（重创残缺，废墟熄灭成暗灰环）
    const ringPts: Point[] = [];
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2 + Math.PI / 8;
      ringPts.push(pt(0.5 + Math.cos(a) * 0.42, 0.5 + Math.sin(a) * 0.42, 5.15));
    }
    ctx.beginPath();
    ctx.moveTo(...ringPts[0]!);
    for (const p of ringPts.slice(1)) ctx.lineTo(...p);
    ctx.closePath();
    if (stage <= 1) {
      ctx.strokeStyle = stage === 1 ? 'rgba(84,225,250,0.26)' : 'rgba(84,225,250,0.42)';
      ctx.lineWidth = 2.6;
      ctx.stroke();
      ctx.strokeStyle = stage === 1 ? '#7ecfe0' : '#9cf2ff';
      ctx.lineWidth = 1.0;
      ctx.stroke();
    } else if (stage === 2) {
      ctx.strokeStyle = '#607382';
      ctx.lineWidth = 1.4;
      ctx.stroke();
    } else {
      ctx.strokeStyle = '#53626e';
      ctx.lineWidth = 1.4;
      ctx.stroke();
    }

    if (stage === 3) {
      // 废墟：珠光变灰底座 + 熄灭深灰导流槽 + 坍塌洁白椭圆穹顶弧形肋骨残壳 + 熄灭炸裂的托卡马克反应堆残环与断拱臂
      isoScorch(ctx, pt, 0.28, 0.26, 5.18, 11.2, 6.0, 0.56);
      isoScorch(ctx, pt, 0.62, 0.62, 5.18, 12.0, 6.4, 0.60);
      isoCrack(ctx, pt, [[0.14, 0.42, 5.20], [0.48, 0.52, 5.20], [0.78, 0.72, 5.20]], '#333e47aa', 1.05);
      // 标志性遗迹 1：西北巨型椭圆生态穹顶残余低矮白瓷环缘 + 3 道折断纯白弧形穹顶肋骨
      const [d1x, d1y] = pt(0.28, 0.26, 5.3);
      ctx.strokeStyle = '#8fa4b4';
      ctx.lineWidth = 2.2;
      ctx.beginPath();
      ctx.ellipse(d1x, d1y, 13.0, 7.6, 0, Math.PI * 0.15, Math.PI * 1.45);
      ctx.stroke();
      // 裸露折断的白瓷穹顶弧骨
      strokeLine(ctx, pt(0.08, 0.26, 5.3), pt(0.18, 0.24, 11.4), '#dce6ee', 1.7);
      strokeLine(ctx, pt(0.18, 0.24, 11.4), pt(0.26, 0.23, 12.6), '#b8c8d4', 1.3);
      strokeLine(ctx, pt(0.28, 0.10, 5.3), pt(0.30, 0.19, 10.2), '#d5e0e9', 1.5);
      strokeLine(ctx, pt(0.22, 0.42, 5.3), pt(0.26, 0.34, 8.8), '#c7d5e0', 1.3);
      isoRubble(ctx, pt, 0.34, 0.30, 5.15, 0.058, '#dde7ef', '#8ea3b2', '#b3c4d1');
      // 东北/西南副穹顶白瓷碎环
      isoRubble(ctx, pt, 0.78, 0.24, 5.15, 0.062, '#d5e0e9', '#8a9fae', '#aebfcb');
      isoRubble(ctx, pt, 0.24, 0.76, 5.15, 0.065, '#d5e0e9', '#8a9fae', '#aebfcb');
      // 标志性遗迹 2：彻底熄灭炸裂的托卡马克反应堆低矮圆环基座 + 折断核心柱 + 两根折弯纯白磁约束拱臂
      isoCylinder(ctx, pt, 0.62, 0.62, 0.25, 0.22, 5.0, 8.2, '#cfdbe4', '#9fb3c2', '#758a99', '#38434c', '#4c5f6e88');
      const [tx, ty] = pt(0.62, 0.62, 8.4);
      ctx.strokeStyle = '#586976';
      ctx.lineWidth = 2.0;
      ctx.beginPath();
      ctx.ellipse(tx, ty, 10.2, 5.8, 0, 0.2, Math.PI * 1.55);
      ctx.stroke();
      // 折断核心柱与弯折磁约束拱臂
      isoCylinder(ctx, pt, 0.62, 0.62, 0.10, 0.08, 8.2, 13.8, '#d4dfe8', '#a3b6c4', '#7a8f9e', '#323c44', '#4c5f6e77');
      strokeLine(ctx, pt(0.45, 0.62, 8.6), pt(0.55, 0.62, 14.2), '#d6e1ea', 1.55);
      strokeLine(ctx, pt(0.62, 0.45, 8.6), pt(0.64, 0.56, 13.0), '#c5d3de', 1.45);
      strokeLine(ctx, pt(0.79, 0.62, 8.6), pt(0.73, 0.68, 9.6), '#9cb0be', 1.3);
      return;
    }

    // 3. 西北巨型光滑珠光纯白椭圆生态穹顶
    const [d1x, d1y] = pt(0.28, 0.26, 5.2);
    ctx.strokeStyle = stage === 2 ? 'rgba(88,228,252,0.22)' : 'rgba(88,228,252,0.55)';
    ctx.lineWidth = 2.2;
    ctx.beginPath();
    ctx.ellipse(d1x, d1y, 13.5, 8.0, 0, 0, Math.PI * 2);
    ctx.stroke();
    if (stage <= 1) {
      isoDome(ctx, pt, 0.28, 0.26, 0.24, 0.19, 5.1, 13.2, '#f8fbfd', '#dce7ef', '#aebfce', '#ffffff', '#7e9bb055');
      if (stage === 1) {
        // 受损：主生态穹顶右侧壳面破开暗窟窿 + 细裂纹
        const [bx, by] = pt(0.36, 0.30, 12.2);
        polygon(ctx, [[bx - 3.0, by - 2.2], [bx + 3.2, by - 1.0], [bx + 2.6, by + 3.0], [bx - 2.4, by + 2.2]], '#2c3944', '#92a8b8aa', 0.65);
        strokeLine(ctx, [bx - 2.2, by - 0.5], [bx + 2.2, by + 1.4], '#c2d3e0', 0.85);
        isoCrack(ctx, pt, [[0.33, 0.31, 12.4], [0.26, 0.36, 10.0], [0.30, 0.40, 7.2]], '#3a4b58aa', 0.85);
      }
    } else {
      // 重创：主生态穹顶半边塌穿露出漆黑内腔、纯白内肋与失控烈焰浓烟
      isoDome(ctx, pt, 0.24, 0.24, 0.20, 0.16, 5.1, 10.6, '#dde7ef', '#b8c8d5', '#8ca1b2', '#eaf1f6', '#5e778866');
      isoScorch(ctx, pt, 0.35, 0.31, 9.6, 6.2, 3.6, 0.66);
      strokeLine(ctx, pt(0.28, 0.20, 14.8), pt(0.44, 0.32, 7.6), '#dce7f0', 1.35);
      strokeLine(ctx, pt(0.24, 0.30, 13.6), pt(0.42, 0.38, 7.0), '#c4d4e0', 1.2);
      isoFire(ctx, pt, 0.36, 0.31, 9.8, 0.95);
    }

    // 4. 东北与西南对称流线能量副穹顶
    if (stage <= 1) {
      isoDome(ctx, pt, 0.78, 0.24, 0.14, 0.14, 5.1, 9.2, '#f7fafc', '#dae5ee', '#acc0cf', '#ffffff', '#7e9bb055');
      isoDome(ctx, pt, 0.24, 0.76, 0.15, 0.15, 5.1, 9.6, '#f7fafc', '#dae5ee', '#acc0cf', '#ffffff', '#7e9bb055');
      if (stage === 1) isoScorch(ctx, pt, 0.78, 0.24, 13.2, 3.0, 1.8, 0.36);
    } else {
      isoDome(ctx, pt, 0.78, 0.24, 0.14, 0.14, 5.1, 7.8, '#dce6ee', '#b8c8d5', '#8fa3b4', '#eaf0f5', '#5e778866');
      isoScorch(ctx, pt, 0.24, 0.76, 5.25, 6.0, 3.4, 0.56);
      isoRubble(ctx, pt, 0.24, 0.76, 5.15, 0.068, '#d4e0e9', '#889eae', '#aec0ce');
    }

    // 5. 中央偏东南：托卡马克聚变反应堆 + 等离子环 + 悬浮聚变核心尖塔
    isoCylinder(ctx, pt, 0.62, 0.62, 0.25, 0.21, 5.0, stage === 2 ? 9.4 : 10.6, stage === 2 ? '#dce5ed' : '#f4f8fb', stage === 2 ? '#b6c7d4' : '#d6e2eb', '#a6b9c8', stage === 2 ? '#cedae3' : '#eef5f9', '#6e8ba066');
    const [tx, ty] = pt(0.62, 0.62, stage === 2 ? 10.2 : 11.4);
    if (stage === 0) {
      ctx.strokeStyle = 'rgba(72,222,250,0.36)';
      ctx.lineWidth = 5.4;
      ctx.beginPath();
      ctx.ellipse(tx, ty, 10.8, 6.2, 0, 0, Math.PI * 2);
      ctx.stroke();
      ctx.strokeStyle = '#6ce9fd';
      ctx.lineWidth = 2.4;
      ctx.beginPath();
      ctx.ellipse(tx, ty, 10.8, 6.2, 0, 0, Math.PI * 2);
      ctx.stroke();
      ctx.strokeStyle = '#e5fdff';
      ctx.lineWidth = 0.95;
      ctx.beginPath();
      ctx.ellipse(tx, ty, 10.8, 6.2, 0, 0, Math.PI * 2);
      ctx.stroke();
    } else if (stage === 1) {
      // 受损：等离子约束环出现局部断口与不稳青弧
      ctx.strokeStyle = 'rgba(72,222,250,0.30)';
      ctx.lineWidth = 4.6;
      ctx.beginPath();
      ctx.ellipse(tx, ty, 10.8, 6.2, 0, 0.35, Math.PI * 1.78);
      ctx.stroke();
      ctx.strokeStyle = '#6ce9fd';
      ctx.lineWidth = 2.0;
      ctx.beginPath();
      ctx.ellipse(tx, ty, 10.8, 6.2, 0, 0.35, Math.PI * 1.78);
      ctx.stroke();
    } else {
      // 重创：等离子环撕裂成危险的青橙交错过载电弧 + 反应堆失控起火
      ctx.strokeStyle = '#536574';
      ctx.lineWidth = 2.2;
      ctx.beginPath();
      ctx.ellipse(tx, ty, 10.6, 6.0, 0, 0, Math.PI * 2);
      ctx.stroke();
      ctx.strokeStyle = '#67e4fb';
      ctx.lineWidth = 2.0;
      ctx.beginPath();
      ctx.ellipse(tx, ty, 10.6, 6.0, 0, 0.15, 1.35);
      ctx.stroke();
      ctx.strokeStyle = '#f08c3a';
      ctx.lineWidth = 2.0;
      ctx.beginPath();
      ctx.ellipse(tx, ty, 10.6, 6.0, 0, 2.5, 4.1);
      ctx.stroke();
    }

    // 反应堆内核心柱与四根弧形洁白磁约束拱臂
    const spireTop = stage === 2 ? 19.6 : 26.8;
    isoCylinder(ctx, pt, 0.62, 0.62, 0.10, stage === 2 ? 0.075 : 0.06, stage === 2 ? 9.4 : 10.6, spireTop, stage === 2 ? '#d7e2ea' : '#f8fbfd', stage === 2 ? '#b1c2d0' : '#dce7ef', '#aec1d0', stage === 2 ? '#424f5a' : '#ffffff', '#6d8ca155');
    const arms: ReadonlyArray<readonly [number, number]> = [[-0.17, 0], [0.17, 0], [0, -0.17], [0, 0.17]];
    for (let ai = 0; ai < arms.length; ai++) {
      const [du, dv] = arms[ai]!;
      if (stage === 2 && (ai === 1 || ai === 3)) {
        // 重创：两根磁约束拱臂折断
        strokeLine(ctx, pt(0.62 + du, 0.62 + dv, 10.0), pt(0.62 + du * 0.72, 0.62 + dv * 0.72, 14.8), '#c7d5e0', 1.45);
        continue;
      }
      strokeLine(ctx, pt(0.62 + du, 0.62 + dv, stage === 2 ? 10.0 : 11.2), pt(0.62 + du * 0.35, 0.62 + dv * 0.35, stage === 2 ? 18.8 : 25.0), '#edf4f8', 1.6);
      strokeLine(ctx, pt(0.62 + du, 0.62 + dv, stage === 2 ? 10.0 : 11.2), pt(0.62 + du * 0.35, 0.62 + dv * 0.35, stage === 2 ? 18.8 : 25.0), '#7a98ad66', 0.6);
    }

    // 尖塔顶部悬浮聚变光核（受损缩小偏移，重创失控成橙青过载火花+火焰）
    if (stage <= 1) {
      const [ox, oy] = pt(stage === 1 ? 0.64 : 0.62, 0.62, stage === 1 ? 30.8 : 31.6);
      const orbR = stage === 1 ? 6.0 : 8.2;
      const orbGrad = ctx.createRadialGradient(ox, oy, 0.8, ox, oy, orbR);
      orbGrad.addColorStop(0, 'rgba(235,254,255,0.95)');
      orbGrad.addColorStop(0.38, stage === 1 ? 'rgba(92,230,252,0.52)' : 'rgba(92,230,252,0.72)');
      orbGrad.addColorStop(1, 'rgba(92,230,252,0)');
      ctx.fillStyle = orbGrad;
      ctx.beginPath();
      ctx.arc(ox, oy, orbR, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#f2feff';
      ctx.beginPath();
      ctx.arc(ox, oy, stage === 1 ? 1.8 : 2.3, 0, Math.PI * 2);
      ctx.fill();
    } else {
      isoFire(ctx, pt, 0.62, 0.62, 19.8, 1.0);
      // 过载电弧折线
      isoCrack(ctx, pt, [[0.62, 0.62, 20.4], [0.70, 0.56, 22.8], [0.66, 0.68, 16.5]], '#8df2ff', 1.15);
    }

    // 极简科技阵营光带与细流线旗 + 烟雾
    const [fx, fy] = pt(0.62, 0.62, stage === 2 ? 9.6 : 10.7);
    ctx.strokeStyle = teamCol;
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.ellipse(fx, fy, 13.8, 7.9, 0, 0.15, stage === 2 ? Math.PI * 0.65 : Math.PI - 0.15);
    ctx.stroke();
    isoBanner(ctx, pt, 0.28, 0.26, stage === 2 ? 15.2 : 18.0, 5.2, teamCol, lightCol, true, stage);
    if (stage === 1) isoSmoke(ctx, pt, 0.36, 0.30, 14.0, 0.85, false);
    if (stage === 2) {
      isoSmoke(ctx, pt, 0.36, 0.31, 13.0, 0.95, true);
      isoSmoke(ctx, pt, 0.62, 0.62, 22.6, 1.05, true);
    }
  }

  const eraPainters = [
    paintCityBronze, paintCityIron, paintCityGunpowder, paintCitySteam,
    paintCityMechanized, paintCityInfo, paintCityArmor, paintCityFusion,
  ];

  return {
    paintEra(ctx: CanvasRenderingContext2D, pt: CityPt, era: number, team: string, lightTeam: string, stage: CityDamageStage): void {
      const paint = eraPainters[era - 1] ?? paintCityFusion;
      paint(ctx, pt, team, lightTeam, stage);
    },
    paintRuins: paintCityRuined,
  };
}
