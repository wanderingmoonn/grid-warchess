/**
 * 1-0 验证：青铜共用部件自检。
 *
 * 用**假 canvas**（只记录"被调用了几次"，不真的画）跑一遍每个零件，
 * 回答三个问题：
 *   ① 零件真的画画了吗（不是空函数）；
 *   ② 有没有 NaN / undefined 混进坐标；
 *   ③ 改体型（stocky/lithe/burly）之后还画得出来吗。
 *
 * 跑法：node --experimental-strip-types scripts/check-bronze-parts.ts
 */
// @ts-nocheck

import { bronzeMat, bronzeParts, withBody, bodyPlan } from '../src/ui/angled-units-era1-parts.ts';

const pal = { lit: '#c95c4e', mid: '#9f3d33', shade: '#68231c', ring: 'rgba(0,0,0,.8)', ringFill: 'rgba(0,0,0,.1)' };

function makeCtx() {
  const bad: string[] = [];
  const count = { ops: 0 };
  const check = (name: string, ...nums: unknown[]) => {
    for (const n of nums) {
      if (typeof n === 'number' && !Number.isFinite(n)) bad.push(`${name}: ${String(n)}`);
      if (n === undefined) bad.push(`${name}: undefined`);
    }
  };
  const noop = (name: string) => (...a: unknown[]) => {
    count.ops++;
    check(name, ...a.filter((v) => typeof v === 'number'));
  };
  const ctx = {
    canvas: { width: 64, height: 64 },
    save: noop('save'), restore: noop('restore'), translate: noop('translate'), scale: noop('scale'),
    beginPath: noop('beginPath'), closePath: noop('closePath'),
    moveTo: noop('moveTo'), lineTo: noop('lineTo'), quadraticCurveTo: noop('quadraticCurveTo'),
    arc: noop('arc'), ellipse: noop('ellipse'), roundRect: noop('roundRect'),
    fill: noop('fill'), stroke: noop('stroke'), fillRect: noop('fillRect'),
    setLineDash: noop('setLineDash'), clip: noop('clip'),
    set fillStyle(_v: unknown) {}, set strokeStyle(_v: unknown) {}, set lineWidth(_v: unknown) {},
    set lineJoin(_v: unknown) {}, set lineCap(_v: unknown) {}, set globalAlpha(_v: unknown) {},
    set font(_v: unknown) {}, set textAlign(_v: unknown) {}, set textBaseline(_v: unknown) {},
    fillText: noop('fillText'),
  };
  return { ctx, bad, count };
}

let fail = 0;
const ok = (cond: boolean, msg: string) => {
  console.log(`${cond ? '✅' : '❌'} ${msg}`);
  if (!cond) fail++;
};

// ---- 1. 色板 ----
const m = bronzeMat(false);
ok(typeof m.bronzeLit === 'string' && m.bronzeLit.startsWith('#'), `色板能取到（bronzeLit = ${m.bronzeLit}）`);
const md = bronzeMat(true);
ok(md.bronzeLit !== m.bronzeLit, `灰化色板和正常色板不同（${md.bronzeLit} vs ${m.bronzeLit}）`);

// ---- 2. 每个零件单独跑 ----
const parts: Array<[string, (ctx: any) => void]> = [];
const p = bronzeParts(m);
parts.push(['shadow', (c) => p.shadow(c)]);
parts.push(['legs(站立)', (c) => p.legs(c, 0.9)]);
parts.push(['legs(半跪)', (c) => p.legs(c, 1.0, true)]);
parts.push(['torso(短褐)', (c) => p.torso(c, pal)]);
parts.push(['torso(长战裙)', (c) => p.torso(c, pal, { hem: 'long', lean: 0.6 })]);
for (const w of ['bare', 'headband', 'topknot', 'cap', 'straw', 'none']) {
  parts.push([`head(${w})`, (c) => p.head(c, pal, { wear: w })]);
}
parts.push(['armTo(前臂)', (c) => p.armTo(c, 2.4, -14.2, 6.2, -13.6)]);
parts.push(['armTo(后臂)', (c) => p.armTo(c, -2.4, -14.6, -3.4, -11.0, true)]);
parts.push(['grip', (c) => p.grip(c, 5.0, -10.0)]);
parts.push(['shaft', (c) => p.shaft(c, 0, -3, 6, -22)]);
parts.push(['spear(长)', (c) => p.spear(c, -6, -6, 9, -24)]);
parts.push(['spear(短)', (c) => p.spear(c, -2, -8, 8, -18, 1.0, 3.2)]);
parts.push(['sword', (c) => p.sword(c, 4, -12)]);
parts.push(['axe', (c) => p.axe(c, 4, -12)]);
parts.push(['bow(大弓)', (c) => p.bow(c, 6.2, -13.6, 1.8, -13.8)]);
parts.push(['bow(短弓)', (c) => p.bow(c, 6.2, -13.6, 1.8, -13.8, 0.62)]);
parts.push(['quiver', (c) => p.quiver(c, 0.4)]);
for (const s of ['round', 'oval', 'rect']) {
  for (const cr of ['bar', 'patch', 'chevron']) {
    parts.push([`shield(${s},${cr})`, (c) => p.shield(c, pal, 4, -12, 4.2, s, cr)]);
  }
}
for (const k of ['greaves', 'bracer', 'pauldron']) {
  parts.push([`armor(${k})`, (c) => p.armor(c, k, 1.0, -3.0)]);
}
parts.push(['poly(兜底)', (c) => p.poly(c, [[-2, -2], [2, -2], [0, 2]], '#888')]);

for (const [name, fn] of parts) {
  const { ctx, bad, count } = makeCtx();
  try {
    fn(ctx);
  } catch (e) {
    ok(false, `${name} 抛异常：${(e as Error).message}`);
    continue;
  }
  ok(count.ops > 1 && bad.length === 0, `${name} 画出 ${count.ops} 笔${bad.length ? `，坐标异常：${bad[0]}` : ''}`);
}

// ---- 3. 体型 ----
for (const t of ['regular', 'stocky', 'lithe', 'burly']) {
  const plan = bodyPlan(t);
  const { ctx, bad, count } = makeCtx();
  withBody(ctx, t, (pl) => {
    p.shadow(ctx);
    p.legs(ctx, 0.95);
    p.torso(ctx, pal, { lean: 0.4, shoulder: pl.shoulder });
    p.head(ctx, pal, { lean: 0.4, drop: pl.headDrop });
  });
  ok(count.ops > 5 && bad.length === 0, `体型 ${t}（scale ${plan.scale} / 肩 ${plan.shoulder}）画出 ${count.ops} 笔`);
}

// ---- 4. 一个"假兵种"走完整流程（模拟以后新兵种怎么写） ----
{
  const { ctx, bad, count } = makeCtx();
  withBody(ctx, 'stocky', (pl) => {
    const mm = bronzeMat(false);
    const q = bronzeParts(mm);
    q.shadow(ctx, 2.0, 0.6, 4.6, 1.95);
    q.legs(ctx, 0.9);
    q.torso(ctx, pal, { lean: 0.5, shoulder: pl.shoulder, cloth: mm.hempMid, clothLit: mm.hempLit, clothShade: mm.hempShade });
    q.head(ctx, pal, { lean: 0.5, wear: 'headband', drop: pl.headDrop });
    q.armTo(ctx, 2.6, -14.0, 6.0, -15.0);
    q.grip(ctx, 6.0, -15.0);
    q.quiver(ctx, 0.5, 0.85);
  });
  ok(count.ops > 20 && bad.length === 0, `假兵种「投石兵草稿」走完整流程：${count.ops} 笔`);
}

console.log('---');
if (fail === 0) console.log('全部通过');
else console.log(`${fail} 项失败`);
process.exit(fail === 0 ? 0 : 1);
