/**
 * 修真扩展的**法术召唤物**：替劫灵身 / 化身 / 众妙之门 / 魂灯。
 *
 * ── 这一批的共同点 ──────────────────────────────────────────────
 * 四个都是 `summonedOnly: true`、`cost: 0`——**不是造出来的，是法术变出来的**。
 * 所以它们在画法上必须有一层"共同语言"，让玩家一眼看出"这不是造物"：
 *
 *   · 都有一点**半透明**（`globalAlpha`），不像实物那么实
 *   · 都有**发光**的部分（灵核 / 门内的光 / 魂火）
 *   · 描边比实物淡一档（**灵体没有硬轮廓**）
 *
 * 这一层共同语言比四个各自的形状更重要——四个形状完全不同
 * （两个人形、一道门、一盏灯），靠"半透明 + 发光 + 淡描边"才成一套。
 *
 * ── 四件的性格（数值给的）──────────────────────────────────────
 *
 * | 单位 | 类别 | 数值 | 画法方向 |
 * |---|---|---|---|
 * | 替劫灵身 | combat | **移 0 / 攻 0** / 甲 3 / 血 50 | 不能动不能打的**肉盾**，是个空壳 |
 * | 化身 | combat | 移 3 / 攻 10 / 甲 3 / 血 30 | 能动能打的**分身**，半透明的修士 |
 * | 众妙之门 | building | 甲 4 / 血 60 / 视野 4 | **一道门**：框 + 框里的光 |
 * | 魂灯 | building | 甲 2 / 血 40 / 视野 4 | **一盏灯**：柱子 + 青白色的魂火 |
 */
import type { AngledUnitPaintOpts } from '../angled-units.ts';
import { cultAnim, drawCultFlash, drawCultWisps } from '../combat-cultivation.ts';
import { BODY, poly, seg, shade, drawLegs, drawHead, drawRobedBody } from './parts.ts';
import { SPIRIT_EDGE } from './buildings.ts';

const EDGE = SPIRIT_EDGE;
const LEAN = 0.5;
const SKIN_LIT = '#e8d3ba';
const SKIN_SHADE = '#cbb195';

/**
 * 灵体的淡描边。
 *
 * 灵体没有硬轮廓——用 `SPIRIT_EDGE` 会画出一个"实体"的边。
 * 这里换成一档更淡的青灰，是四件召唤物"不像造物"的第一条依据。
 */
const GHOST_EDGE = 'rgba(120, 170, 168, 0.55)';

/**
 * ~~阵营环~~ —— **已废弃，保留空壳只为了让调用点不用改**（2026-12-13）。
 *
 * 核心修好了：`paintAngledUnit` 现在对自定义画笔也会画阵营环和血条
 * （见 `angled-units.ts` 里"只替代主体"那段说明）。
 *
 * 再在这里画就是**两个环叠在一起**——一个核心画的、一个这里画的，
 * 选中时颜色深浅还不一样。以后谁想"顺手加个环"，先看核心是不是已经画了。
 */
function teamRing(_ctx: CanvasRenderingContext2D, _opts: AngledUnitPaintOpts): void {
  /* 核心负责。 */
}

/* ═══════════════════════ 1. 替劫灵身 ═══════════════════════ */

/**
 * 替劫灵身：**一个空的道袍**，里面没有人。
 *
 * 它移动 0、攻击 0，是纯粹的肉盾——专门用来"替主人挨那一下"。
 *
 * ⚠️ 最容易犯的错是**画成一个站着发呆的修士**。
 * 那样玩家会以为它只是个不能动的兵，读不出"替身"。
 *
 * 正确的做法是让它**看得出是空的**：
 *   · 袍子是实心的（有褶皱、有厚度）
 *   · **里面没有身体**——不画手、不画腿的轮廓，只有一点灵核的光
 *   · 头是一个**极淡的光团**，不画五官（有脸就成人了）
 *   · 领口里面透出光（从"人应该在的地方"往上照）
 */
export function paintLingShen(ctx: CanvasRenderingContext2D, opts: AngledUnitPaintOpts): void {
  const ca = cultAnim(opts);
  ctx.save();
  ctx.translate(opts.x, opts.y);
  ctx.scale(opts.scale, opts.scale);

  teamRing(ctx, opts);

  ctx.save();
  ctx.scale(opts.facing, 1);

  const bob = ca.active ? -ca.breath * 0.35 : 0;
  const top = BODY.chest + bob;
  const headY = BODY.headY + bob * 1.2;

  ctx.fillStyle = 'rgba(26, 22, 16, 0.18)';
  ctx.beginPath();
  ctx.ellipse(1.0, 0.5, 4.2, 1.6, 0.12, 0, Math.PI * 2);
  ctx.fill();

  const auraPulse = ca.active ? 1 + 0.08 * ca.breath : 1;
  ctx.beginPath();
  ctx.ellipse(0, BODY.waist + 1.0, 7.4 * auraPulse, 9.6 * auraPulse, 0, 0, Math.PI * 2);
  ctx.fillStyle = `rgba(150, 226, 218, ${(0.3 + (ca.active ? 0.07 * ca.breath : 0)).toFixed(3)})`;
  ctx.fill();

  const robe = '#8fb8b6';
  drawLegs(ctx, shade(robe, -0.42), shade(robe, -0.2), GHOST_EDGE, 1.0);
  drawRobedBody(ctx, robe, GHOST_EDGE, { air: false, ghost: true, top, lean: LEAN });

  const coreY = BODY.chest + 3.0 + bob;
  const corePulse = ca.active ? 1 + 0.12 * Math.sin(ca.t * 2.4) : 1;
  ctx.beginPath();
  ctx.ellipse(LEAN, coreY, 4.0 * corePulse, 4.6 * corePulse, 0, 0, Math.PI * 2);
  ctx.fillStyle = 'rgba(178, 240, 232, 0.4)';
  ctx.fill();
  ctx.beginPath();
  ctx.ellipse(LEAN, coreY, 1.9 * corePulse, 2.6 * corePulse, 0, 0, Math.PI * 2);
  ctx.fillStyle = 'rgba(226, 254, 248, 0.95)';
  ctx.fill();
  ctx.beginPath();
  ctx.ellipse(LEAN, coreY, 5.4, 3.0, 0.3 + (ca.active ? ca.t * 0.85 : 0), 0, Math.PI * 2);
  ctx.strokeStyle = 'rgba(196, 250, 242, 0.5)';
  ctx.lineWidth = 0.5;
  ctx.stroke();

  ctx.beginPath();
  ctx.ellipse(LEAN * 1.1, headY, 4.6 * auraPulse, 5.0 * auraPulse, 0, 0, Math.PI * 2);
  ctx.fillStyle = 'rgba(170, 232, 226, 0.42)';
  ctx.fill();
  ctx.beginPath();
  ctx.ellipse(LEAN * 1.1, headY, 3.0, 3.3, 0, 0, Math.PI * 2);
  ctx.fillStyle = 'rgba(214, 250, 244, 0.7)';
  ctx.fill();

  seg(ctx, LEAN, headY + 4.4, LEAN, coreY - 2.6, 'rgba(198, 248, 240, 0.32)', 2.2);
  if (ca.active) drawCultWisps(ctx, LEAN, headY - 2.2, ca, { count: 2, rise: 6.5, spread: 2.0, radius: 1.0, color: '#ccf8f0', alpha: 0.36 });

  ctx.restore();
  ctx.restore();
}

/* ═══════════════════════ 2. 化身 ═══════════════════════ */

export function paintClone(ctx: CanvasRenderingContext2D, opts: AngledUnitPaintOpts): void {
  const ca = cultAnim(opts);
  ctx.save();
  ctx.translate(opts.x, opts.y);
  ctx.scale(opts.scale, opts.scale);

  teamRing(ctx, opts);

  ctx.save();
  ctx.scale(opts.facing, 1);

  const breathY = ca.active ? -ca.breath * 0.34 : 0;
  const bodyLean = LEAN + (ca.active ? ca.sway * 0.14 + ca.moveW * 0.42 + (ca.strike * 0.9 - ca.aim * 0.5) : 0);
  const top = BODY.chest + breathY;
  const headY = BODY.headY + breathY;

  ctx.fillStyle = 'rgba(26, 22, 16, 0.16)';
  ctx.beginPath();
  ctx.ellipse(1.0, 0.5, 4.4, 1.7, 0.12, 0, Math.PI * 2);
  ctx.fill();

  // 重影随行军/呼吸与出招轻微滞后震荡，呈现半凝实的分身感
  const trailX = -1.6 - (ca.active ? Math.sin(ca.t * 2.5) * 0.65 + ca.moveW * 1.3 + ca.strike * 1.4 : 0);
  const trailY = 0.5 + (ca.active ? Math.cos(ca.t * 2.1) * 0.3 : 0);
  ctx.save();
  ctx.globalAlpha = 0.34;
  ctx.translate(trailX, trailY);
  const ghostRobe = '#a9c8c6';
  drawRobedBody(ctx, ghostRobe, 'rgba(150, 200, 196, 0.4)', {
    air: false, ghost: true, top, lean: bodyLean,
  });
  drawHead(ctx, bodyLean * 1.1, headY, '#d8e8e4', '#bcd2ce', 'rgba(150, 200, 196, 0.4)');
  ctx.restore();

  ctx.save();
  ctx.globalAlpha = 0.72;
  const robe = '#9dc2be';
  drawLegs(ctx, shade(robe, -0.4), shade(robe, -0.18), GHOST_EDGE, 1.05, ca.step);
  drawRobedBody(ctx, robe, GHOST_EDGE, { air: false, ghost: true, top, lean: bodyLean });
  ctx.save();
  ctx.translate(bodyLean * 1.1, 0);
  drawHead(ctx, 0, headY, SKIN_LIT, SKIN_SHADE, GHOST_EDGE);
  poly(ctx, [
    [-1.7, headY - 1.4], [-1.5, headY - 2.5], [0.2, headY - 2.8],
    [1.5, headY - 1.8], [1.35, headY - 1.0], [-1.7, headY - 0.9],
  ], 'rgba(70, 82, 80, 0.75)', GHOST_EDGE, 0.35);
  ctx.restore();
  ctx.restore();

  ctx.save();
  ctx.globalAlpha = 0.72;
  const thrust = ca.active ? ca.strike * 2.8 - ca.aim * 0.95 : 0;
  const hx = 4.2 + thrust, hy = top + 2.4 - (ca.active ? ca.strike * 0.8 : 0);
  seg(ctx, 2.6 + bodyLean, top - 1.0, hx, hy, shade('#9dc2be', -0.3), 1.5);
  poly(ctx, [
    [hx - 0.6, hy - 0.5], [hx + 0.75, hy - 0.3],
    [hx + 0.7, hy + 0.85], [hx - 0.55, hy + 0.75],
  ], SKIN_LIT, GHOST_EDGE, 0.4);
  ctx.restore();
  if (ca.flash > 0.1) drawCultFlash(ctx, hx + 0.8, hy, ca, 4.2, 'rgba(166, 238, 230, 0.8)', '#f0fffc');

  const ringPulse = ca.active ? 1 + 0.08 * ca.breath : 1;
  ctx.beginPath();
  ctx.ellipse(0, 0.8, 8.0 * ringPulse, 3.2 * ringPulse, 0, 0, Math.PI * 2);
  ctx.strokeStyle = `rgba(186, 244, 236, ${(0.5 + (ca.active ? 0.16 * ca.breath : 0)).toFixed(3)})`;
  ctx.lineWidth = 0.6;
  ctx.stroke();

  ctx.restore();
  ctx.restore();
}

/* ═══════════════════════ 3. 众妙之门 ═══════════════════════ */

export function paintMiaoMen(ctx: CanvasRenderingContext2D, opts: AngledUnitPaintOpts): void {
  const ca = cultAnim(opts);
  ctx.save();
  ctx.translate(opts.x, opts.y);
  ctx.scale(opts.scale, opts.scale);

  teamRing(ctx, opts);

  ctx.save();
  ctx.scale(opts.facing, 1);

  ctx.fillStyle = 'rgba(26, 22, 16, 0.24)';
  ctx.beginPath();
  ctx.ellipse(1.0, 0.5, 8.2, 3.0, 0.1, 0, Math.PI * 2);
  ctx.fill();

  const gW = 7.6;
  const colW = 2.2;
  const gTop = -21.0;
  const gBot = -1.0;

  poly(ctx, [
    [-gW, gBot], [gW, gBot],
    [gW * 0.95, gTop], [-gW * 0.95, gTop],
  ], '#1b2830', 'none');
  poly(ctx, [
    [-gW, gBot], [gW, gBot],
    [gW * 0.9, gBot - 5.0], [-gW * 0.9, gBot - 5.0],
  ], 'rgba(120, 170, 178, 0.22)', 'none');
  const mistPulse = ca.active ? 1 + 0.14 * ca.breath : 1;
  poly(ctx, [
    [-gW * 0.34 * mistPulse, gBot], [gW * 0.34 * mistPulse, gBot],
    [gW * 0.2 * mistPulse, gTop + 3.0], [-gW * 0.2 * mistPulse, gTop + 3.0],
  ], `rgba(170, 226, 226, ${(0.16 + (ca.active ? 0.06 * (0.5 + 0.5 * ca.breath) : 0)).toFixed(3)})`, 'none');
  // 门内星海呼吸闪烁
  ([
    [-3.2, -5.5, 0.55], [2.6, -9.0, 0.7], [-1.4, -13.5, 0.5],
    [3.4, -16.5, 0.45], [-4.0, -10.5, 0.4], [0.8, -18.5, 0.38],
    [1.6, -6.8, 0.32], [-2.6, -17.2, 0.3],
  ] as const).forEach(([sx, sy, sr], i) => {
    const tw = ca.active ? 0.65 + 0.35 * Math.sin(ca.t * 2.5 + i * 1.9) : 1;
    ctx.beginPath();
    ctx.ellipse(sx, sy + (ca.active ? Math.sin(ca.t * 1.1 + i) * 0.28 : 0), sr * (0.85 + 0.2 * tw), sr * (0.85 + 0.2 * tw), 0, 0, Math.PI * 2);
    ctx.fillStyle = `rgba(226, 250, 248, ${(0.9 * tw).toFixed(3)})`;
    ctx.fill();
    if (sr > 0.45) {
      ctx.beginPath();
      ctx.ellipse(sx, sy, sr * 2.4 * tw, sr * 2.4 * tw, 0, 0, Math.PI * 2);
      ctx.fillStyle = `rgba(190, 240, 236, ${(0.16 * tw).toFixed(3)})`;
      ctx.fill();
    }
  });

  const botHalf = colW * 0.62;
  const topHalf = colW * 0.44;
  for (const sgn of [-1, 1] as const) {
    const cx = sgn * (gW + botHalf);
    const lit = sgn < 0;
    poly(ctx, [
      [cx - botHalf, gBot], [cx + botHalf, gBot],
      [cx + topHalf, gTop], [cx - topHalf, gTop],
    ], lit ? '#c4c0b2' : '#9a9588', 'none');
    seg(ctx, cx + sgn * botHalf, gBot, cx + sgn * topHalf, gTop,
      'rgba(52, 48, 40, 0.7)', 0.6);
    poly(ctx, [
      [cx - botHalf, gBot], [cx - botHalf * 0.35, gBot],
      [cx - topHalf * 0.35, gTop], [cx - topHalf, gTop],
    ], lit ? '#d8d4c6' : '#aeaa9c');
    poly(ctx, [
      [cx - botHalf, gBot + 0.6], [cx + botHalf, gBot + 0.6],
      [cx + botHalf, gBot - 1.8], [cx - botHalf, gBot - 1.8],
    ], lit ? '#bab5a8' : '#8e8a7e', 'none');
    seg(ctx, cx + sgn * botHalf, gBot + 0.6, cx + sgn * botHalf, gBot - 1.8,
      'rgba(52, 48, 40, 0.6)', 0.5);
    seg(ctx, cx - botHalf, gBot - 1.8, cx + botHalf, gBot - 1.8,
      'rgba(52, 48, 40, 0.6)', 0.5);

    poly(ctx, [
      [cx + sgn * topHalf, gTop], [cx + sgn * (topHalf + 3.0), gTop],
      [cx + sgn * (topHalf + 0.2), gTop + 3.2],
    ], lit ? '#d2ccbc' : '#a8a294', EDGE, 0.4);
  }

  const beamY = gTop;
  poly(ctx, [
    [-gW - colW - 1.4, beamY], [gW + colW + 1.4, beamY],
    [gW + colW + 1.4, beamY - 2.4], [-gW - colW - 1.4, beamY - 2.4],
  ], '#b6b2a4', EDGE, 0.55);
  poly(ctx, [
    [-gW - colW - 1.4, beamY], [gW + colW + 1.4, beamY],
    [gW + colW + 1.4, beamY - 0.9], [-gW - colW - 1.4, beamY - 0.9],
  ], '#cac6b8');

  for (let i = -2; i <= 2; i++) {
    const bx = i * (gW * 0.62);
    poly(ctx, [
      [bx - 1.1, beamY + 0.1], [bx + 1.1, beamY + 0.1],
      [bx + 0.7, beamY + 1.7], [bx - 0.7, beamY + 1.7],
    ], '#a8a294', EDGE, 0.3);
    seg(ctx, bx - 1.3, beamY + 0.2, bx + 1.3, beamY + 0.2, '#8e8a7c', 0.5);
  }

  poly(ctx, [
    [-3.4, beamY - 0.5], [3.4, beamY - 0.5],
    [3.4, beamY - 2.2], [-3.4, beamY - 2.2],
  ], '#6f7f80', EDGE, 0.45);
  seg(ctx, -2.4, beamY - 1.35, 2.4, beamY - 1.35,
    `rgba(196, 240, 232, ${(0.85 + (ca.active ? 0.15 * ca.breath : 0)).toFixed(3)})`, 0.55);

  const roofHalf = 11.6;
  const ridgeHalf = roofHalf * 0.7;
  const eaveY = beamY - 3.0;
  const ridgeY = beamY - 8.6;
  const tipUp = 1.7;

  poly(ctx, [
    [-ridgeHalf, ridgeY], [ridgeHalf, ridgeY],
    [roofHalf, eaveY - tipUp * 0.5], [roofHalf * 0.97, eaveY],
    [-roofHalf * 0.97, eaveY], [-roofHalf, eaveY - tipUp * 0.5],
  ], '#8b97a0', EDGE, 0.6);
  poly(ctx, [
    [-ridgeHalf, ridgeY], [0, ridgeY],
    [0, eaveY], [-roofHalf * 0.97, eaveY], [-roofHalf, eaveY - tipUp * 0.5],
  ], '#9aa6ae');

  for (let i = -3; i <= 3; i++) {
    const t = i / 3.4;
    seg(ctx, t * ridgeHalf, ridgeY + 0.4, t * roofHalf * 0.94, eaveY - 0.2,
      'rgba(58, 72, 82, 0.45)', 0.32);
  }

  seg(ctx, -ridgeHalf - 0.4, ridgeY, ridgeHalf + 0.4, ridgeY, '#4e5a64', 1.7);
  for (const sgn of [-1, 1] as const) {
    poly(ctx, [
      [sgn * (ridgeHalf + 0.4), ridgeY], [sgn * (ridgeHalf + 0.4), ridgeY - 2.4],
      [sgn * (ridgeHalf - 0.6), ridgeY - 2.0], [sgn * (ridgeHalf - 0.2), ridgeY],
    ], '#4e5a64', EDGE, 0.35);
  }

  seg(ctx, -roofHalf * 0.97, eaveY, roofHalf * 0.97, eaveY, '#4e5a64', 1.3);
  for (const sgn of [-1, 1] as const) {
    poly(ctx, [
      [sgn * roofHalf * 0.97, eaveY], [sgn * roofHalf, eaveY - tipUp * 0.5],
      [sgn * roofHalf * 0.9, eaveY + 0.4],
    ], '#5a6670', EDGE, 0.35);
  }
  poly(ctx, [
    [-roofHalf * 0.97, eaveY], [roofHalf * 0.97, eaveY],
    [roofHalf * 0.97, eaveY + 1.1], [-roofHalf * 0.97, eaveY + 1.1],
  ], 'rgba(48, 58, 66, 0.55)', 'none');

  const thY = gBot + 1.4;
  poly(ctx, [
    [-gW - 0.2, thY + 2.6], [gW + 0.2, thY + 2.6],
    [gW + 0.2, thY - 1.6], [-gW - 0.2, thY - 1.6],
  ], '#a8a294', EDGE, 0.5);
  poly(ctx, [
    [-gW - 0.2, thY + 2.6], [gW + 0.2, thY + 2.6],
    [gW + 0.2, thY + 1.5], [-gW - 0.2, thY + 1.5],
  ], '#c2bcae');

  ctx.beginPath();
  ctx.ellipse(0, -0.6, gW * 1.1 * mistPulse, 1.9 * mistPulse, 0, 0, Math.PI * 2);
  ctx.fillStyle = `rgba(176, 236, 232, ${(0.16 + (ca.active ? 0.06 * (0.5 + 0.5 * ca.breath) : 0)).toFixed(3)})`;
  ctx.fill();

  ctx.restore();
  ctx.restore();
}

/* ═══════════════════════ 4. 魂灯 ═══════════════════════ */

export function paintHunDeng(ctx: CanvasRenderingContext2D, opts: AngledUnitPaintOpts): void {
  const ca = cultAnim(opts);
  ctx.save();
  ctx.translate(opts.x, opts.y);
  ctx.scale(opts.scale, opts.scale);

  teamRing(ctx, opts);

  ctx.save();
  ctx.scale(opts.facing, 1);

  ctx.fillStyle = 'rgba(26, 22, 16, 0.26)';
  ctx.beginPath();
  ctx.ellipse(1.0, 0.5, 4.4, 1.8, 0.1, 0, Math.PI * 2);
  ctx.fill();

  poly(ctx, [
    [-3.2, 0], [0, 1.6], [3.2, 0], [1.6, -2.2], [-1.6, -2.2],
  ], '#8e8a7e', EDGE, 0.5);
  poly(ctx, [
    [-3.2, 0], [0, 1.6], [0, -0.5], [-1.6, -2.2],
  ], '#a4a094');
  seg(ctx, -1.8, -1.0, 1.8, -1.0, 'rgba(80, 96, 96, 0.6)', 0.45);

  const poleTop = -13.5;
  poly(ctx, [
    [-0.85, -2.0], [0.85, -2.0],
    [0.6, poleTop], [-0.6, poleTop],
  ], '#7f7a6e', EDGE, 0.45);
  poly(ctx, [
    [-0.85, -2.0], [-0.25, -2.0],
    [-0.2, poleTop], [-0.6, poleTop],
  ], '#948f82');
  poly(ctx, [
    [-1.5, -8.0], [1.5, -8.6], [1.5, -9.4], [-1.5, -8.8],
  ], '#9c978a', EDGE, 0.35);

  poly(ctx, [
    [-3.0, poleTop + 0.4], [3.0, poleTop - 0.4],
    [2.2, poleTop - 1.8], [-2.2, poleTop - 1.0],
  ], '#8a8578', EDGE, 0.5);
  poly(ctx, [
    [-3.0, poleTop + 0.4], [3.0, poleTop - 0.4],
    [2.8, poleTop + 0.1], [-2.8, poleTop + 0.9],
  ], '#a8a396');

  const fy = poleTop - 2.0;
  const fSway = ca.active ? ca.sway * 0.65 + ca.flicker * 0.26 : 0;
  const fStretch = ca.active ? 1 + 0.09 * ca.flicker + 0.06 * ca.breath : 1;
  const flame = (h: number, w: number, col: string, sway: number): void => {
    const hh = h * fStretch;
    const sw = sway + fSway;
    poly(ctx, [
      [-w, fy + 1.6],
      [-w * 0.78, fy - hh * 0.34],
      [-w * 0.3 + sw, fy - hh * 0.8],
      [sw, fy - hh],
      [w * 0.34 + sw * 0.6, fy - hh * 0.76],
      [w * 0.8, fy - hh * 0.3],
      [w, fy + 1.6],
    ], col, 'none');
  };
  flame(6.2, 3.2, 'rgba(110, 196, 196, 0.42)', 0.5);
  flame(4.7, 2.2, 'rgba(160, 232, 228, 0.72)', 0.35);
  flame(2.9, 1.2, 'rgba(232, 254, 250, 0.95)', 0.2);
  ctx.beginPath();
  ctx.ellipse(0, fy + 1.4, 2.4, 0.8, 0, 0, Math.PI * 2);
  ctx.fillStyle = 'rgba(206, 250, 246, 0.55)';
  ctx.fill();

  const auraPulse = ca.active ? 1 + 0.08 * ca.breath : 1;
  ctx.beginPath();
  ctx.ellipse(0, fy - 1.2, 7.2 * auraPulse, 3.4 * auraPulse, 0, 0, Math.PI * 2);
  ctx.fillStyle = 'rgba(150, 226, 222, 0.16)';
  ctx.fill();

  for (const [dx, len] of [[-1.1, 5.5], [0.9, 7.5]] as const) {
    seg(ctx, dx * 0.6, fy - 4.4, dx + fSway * 0.9, fy - 4.4 - len * fStretch, 'rgba(180, 238, 232, 0.35)', 0.55);
  }
  if (ca.active) drawCultWisps(ctx, 0, fy - 5.5, ca, { count: 2, rise: 7.5, spread: 1.8, radius: 0.9, color: '#ccf8f2', alpha: 0.42 });

  ctx.restore();
  ctx.restore();
}

/* ═══════════════════════ 5. 灵体 ═══════════════════════ */

export function paintSpirit(ctx: CanvasRenderingContext2D, opts: AngledUnitPaintOpts): void {
  const ca = cultAnim(opts);
  ctx.save();
  ctx.translate(opts.x, opts.y);
  ctx.scale(opts.scale, opts.scale);

  const ringY = opts.airborne ? 10.2 : 0.6;
  const bob = ca.active ? Math.sin(ca.t * 2.15) * 1.35 : 0;
  const driftX = ca.active ? ca.sway * 0.5 : 0;
  const cy = (opts.airborne ? -13.0 : -9.0) + bob;
  const cx = 0.6 + driftX;
  const r = 4.6 * (ca.active ? 1 + 0.055 * ca.breath : 1);

  ctx.beginPath();
  ctx.moveTo(cx, cy + r * 0.8);
  ctx.lineTo(0.6 * 0.4, ringY);
  ctx.lineTo(0.6 * 0.4 + 1.4, ringY);
  ctx.lineTo(cx + 1.6, cy + r * 0.8);
  ctx.closePath();
  ctx.fillStyle = `rgba(196, 244, 240, ${(0.26 + (ca.active ? 0.06 * ca.breath : 0)).toFixed(3)})`;
  ctx.fill();

  for (const [sc, col] of [
    [2.5, 'rgba(150, 218, 214, 0.13)'],
    [1.7, 'rgba(178, 236, 230, 0.24)'],
    [1.15, 'rgba(212, 250, 244, 0.42)'],
  ] as const) {
    ctx.beginPath();
    ctx.arc(cx, cy, r * sc * (ca.active ? 1 + 0.05 * ca.breath : 1), 0, Math.PI * 2);
    ctx.fillStyle = col;
    ctx.fill();
  }
  ctx.beginPath();
  ctx.arc(cx, cy, r, 0, Math.PI * 2);
  ctx.fillStyle = 'rgba(226, 252, 248, 0.86)';
  ctx.fill();
  ctx.beginPath();
  ctx.arc(cx - r * 0.22, cy - r * 0.24, r * 0.52, 0, Math.PI * 2);
  ctx.fillStyle = 'rgba(250, 255, 254, 0.95)';
  ctx.fill();

  ([
    [-0.55, 8.0, 0.95, 0.36],
    [-2.35, 6.0, 0.7, 0.26],
    [0.55, 5.0, 0.6, 0.2],
  ] as const).forEach(([ang0, len, w, a], i) => {
    const ang = ang0 + (ca.active ? Math.sin(ca.t * 2.0 + i * 2.1) * 0.22 : 0);
    const l2 = len * (ca.active ? 1 + 0.12 * Math.sin(ca.t * 2.6 + i) + ca.moveW * 0.3 : 1);
    const x0 = cx + Math.cos(ang) * r * 0.9;
    const y0 = cy + Math.sin(ang) * r * 0.9;
    const ex = cx + Math.cos(ang) * (r + l2);
    const ey = cy + Math.sin(ang) * (r + l2) * 0.85;
    seg(ctx, x0, y0, ex, ey, `rgba(214, 250, 244, ${a})`, w);
    ctx.beginPath();
    ctx.arc(ex, ey, 0.55, 0, Math.PI * 2);
    ctx.fillStyle = `rgba(238, 254, 250, ${a + 0.2})`;
    ctx.fill();
  });

  ctx.beginPath();
  ctx.arc(cx, cy, r * 0.3, 0, Math.PI * 2);
  ctx.fillStyle = 'rgba(255, 255, 255, 0.75)';
  ctx.fill();
  ctx.beginPath();
  ctx.arc(cx, cy, r * 0.16, 0, Math.PI * 2);
  ctx.fillStyle = '#ffffff';
  ctx.fill();

  ctx.restore();
}
