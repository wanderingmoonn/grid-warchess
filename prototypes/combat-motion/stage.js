'use strict';
// 演武场只读演示脚本。位置和时间不进入对局状态。
const $ = (id) => document.getElementById(id),
  screenCanvas = $('scene'),
  screenCtx = screenCanvas.getContext('2d', { alpha: false });
const units = [
  ['剑士', '踏步斩', '铁器时代', 34, 1.3, 3.68],
  ['骑兵', '长枪冲锋', '铁器时代', 48, 1.04, 2.84],
  ['弓箭手', '抛射', '青铜时代', 26, 1.79, 3.35],
  ['火炮', '曲射轰击', '火器时代', 62, 2.13, 4.42],
  ['坦克', '穿甲直射', '机械化时代', 76, 1.66, 4.04],
  ['导弹发射车', '双弹齐射', '信息化时代', 94, 2.51, 4.9],
];
const { PI, cos, sin, abs, sqrt, min, max, atan2, hypot, round, floor, pow } = Math,
  TAU = PI * 2;
const clamp = (n, a = 0, b = 1) => max(a, min(b, n)),
  mix = (a, b, f) => a + (b - a) * f;
const ramp = (a, b, t) => clamp((t - a) / (b - a)),
  ease = (t) => t * t * (3 - 2 * t),
  s = (a, b, t) => ease(ramp(a, b, t));
const out = (t) => 1 - (1 - t) ** 3,
  bell = (a, b, t) => sin(PI * ramp(a, b, t)),
  fade = (a, b, c, d, t) => s(a, b, t) * (1 - s(c, d, t));
const rnd = (i) => {
  const k = sin(i * 79.18 + 7.77) * 12537.713;
  return k - floor(k);
};
let g = screenCtx,
  W,
  H,
  scale,
  dpr,
  half,
  oy,
  ratio,
  ground,
  flat = false,
  wide = false,
  detail = true,
  idx = 1,
  clock = 0,
  playing = true,
  cycle = true,
  speed = 1,
  sound = false;
const ink = '#21303a',
  steel = '#91a3a6',
  white = '#fff6cd',
  gold = '#e6ad4b',
  dark = '#182735',
  leather = '#82493a';
const red = ['#f28c69', '#be4637', '#832d28', '#501e25'],
  blue = ['#8dd3f4', '#487fac', '#254c7c', '#192d4c'];
function poly(c, p, b, w = 1, close = true) {
  g.beginPath();
  g.moveTo(p[0], p[1]);
  for (let i = 2; i < p.length; i += 2) g.lineTo(p[i], p[i + 1]);
  if (close) g.closePath();
  if (c) {
    g.fillStyle = c;
    g.fill();
  }
  if (b) {
    g.strokeStyle = b;
    g.lineWidth = w;
    g.stroke();
  }
}
function ln(c, w, ...p) {
  poly(null, p, c, w, false);
}
function circ(x, y, r, c, b, w = 1, ry = r) {
  g.beginPath();
  g.ellipse(x, y, abs(r), abs(ry), 0, 0, TAU);
  if (c) {
    g.fillStyle = c;
    g.fill();
  }
  if (b) {
    g.strokeStyle = b;
    g.lineWidth = w;
    g.stroke();
  }
}
function oval(x, y, r, h, c, b, w) {
  circ(x, y, r, c, b, w, h);
}
function box(x, y, w, h, c, r = 0, b, l = 1) {
  g.fillStyle = c;
  if (!r) {
    g.fillRect(x, y, w, h);
    return;
  }
  g.beginPath();
  g.roundRect(x, y, w, h, r);
  g.fill();
  if (b) {
    g.strokeStyle = b;
    g.lineWidth = l;
    g.stroke();
  }
}
function save(x = 0, y = 0, a = 0, z = 1, sy = z) {
  g.save();
  g.translate(x, y);
  if (a) g.rotate(a);
  g.scale(z, sy);
}
function end() {
  g.restore();
}
function grad(x, y, x1, y1, ...colors) {
  const a = g.createLinearGradient(x, y, x1, y1);
  colors.forEach((c, i) => a.addColorStop(i / (colors.length - 1), c));
  return a;
}
function glow(x, y, r, c) {
  const a = g.createRadialGradient(x, y, 0, x, y, r);
  a.addColorStop(0, c);
  a.addColorStop(1, c.slice(0, 7) + '00');
  circ(x, y, r, a);
}
function text(str, x, y, sz, c, align = 'left', weight = 600, b = 0) {
  g.font = weight + ' ' + sz + 'px "Microsoft YaHei UI","PingFang SC",sans-serif';
  g.textAlign = align;
  g.textBaseline = 'middle';
  if (b) {
    g.lineWidth = b;
    g.strokeStyle = '#132638ac';
    g.strokeText(str, x, y);
  }
  g.fillStyle = c;
  g.fillText(str, x, y);
}
function init(ctx) {
  g = ctx;
  g.lineJoin = g.lineCap = 'round';
}
function project(x, y, h = 0) {
  return flat
    ? [W / 2 + x * half * 1.34, oy + (y - 0.4) * half * 1.34 - h]
    : [W / 2 + (x - y) * half, oy + (x + y) * half * ratio - h];
}
function at(x, y) {
  return project(x - 7.5, y - 7.5);
}
function tile(x, y, h) {
  return [project(x - 8, y - 8, h), project(x - 7, y - 8, h), project(x - 7, y - 7, h), project(x - 8, y - 7, h)];
}
const river = [11, 11, 10, 8, 6, 5, 4, 3, 2, 2, 1, 1, 2, 3, 3, 2];
const stream = (i, j) =>
  j >= 0 && j < 16 && (i === river[j] || i === river[j] - 1 || (j < 15 && i === river[j + 1] && i < river[j] - 1));
const crossing = (i, j) => j === 5 && (i === 4 || i === 5);
const road = (i, j) =>
  (j === 5 && i < 8) || (j === 6 && i >= 7 && i <= 9) || (j === 7 && i >= 10) || (i === 10 && j > 7);
let ripples = [];
function tree(x, y, h, k) {
  save(x, y, 0, h * 0.83);
  oval(13, 0, 33, 10, '#162e3845');
  poly('#192d3b29', [-18, 2, 23, -18, 52, -9, 22, 6]);
  box(-4, -31, 8, 34, '#544837');
  box(-3, -24, 3, 24, '#98714b');
  const t =
    rnd(k) > 0.53 ? ['#234b43', '#356350', '#558358', '#85a35f'] : ['#1c4443', '#2f625a', '#418271', '#72a178'];
  for (let n = 0; n < 3; n++) {
    const w = 31 - n * 6,
      base = -12 - n * 18,
      top = -64 - n * 18;
    poly(
      t[0],
      [-w, base - 3, -w * 0.46, base - 29, 0, top, w * 0.68, base - 18, w, base - 3, 7, base + 6, -16, base + 4],
      '#19393944',
      1,
    );
    poly(t[1], [-w, base - 3, -w * 0.46, base - 29, 0, top, 10, base - 9, 6, base + 2, -15, base]);
    poly(t[2], [-w + 2, base - 5, 0, top, -6, base - 11, -15, base - 14]);
    poly(t[3], [-w * 0.74, base - 14, 0, top, -9, base - 23]);
  }
  end();
}
function stone(x, y, z) {
  save(x, y, 0, z);
  oval(3, 1, 16, 5, '#24374142');
  poly('#797964', [-13, -2, -9, -11, 0, -15, 11, -8, 13, 1, 2, 4]);
  poly('#b8b494', [-13, -2, -9, -11, 0, -15, 5, -9, -4, 1]);
  poly('#e3d7ae', [-9, -11, 0, -15, 7, -11, -4, -8]);
  end();
}
function tower(x, y, z, team) {
  save(x, y, 0, z);
  oval(14, 0, 65, 16, '#24364250');
  function masonry(x, y, w, h) {
    box(x, y, w, h, grad(x, 0, x + w, 0, '#f2dfb4', '#c4b08d', '#897a66'), 1, '#5d5e52', 1.2);
    for (let k = 0; k < h; k += 8) {
      ln('#5c4b342e', 1, x, y + k, x + w, y + k);
      for (let j = 0; j < w - 8; j += 16)
        ln('#5c4b3424', 1, x + j + (k % 16 ? 3 : 8), y + k, x + j + (k % 16 ? 3 : 8), y + k + 7);
    }
  }
  masonry(-48, -61, 96, 58);
  box(-9, -38, 18, 35, '#3a3931', 9);
  box(-9, -28, 18, 25, '#3a3931');
  for (const a of [-1, 1]) {
    save(35 * a, -3);
    masonry(-15, -69, 30, 69);
    box(-18, -75, 36, 14, '#8c8171');
    masonry(-18, -79, 36, 14);
    for (let j = -16; j < 15; j += 12) box(j, -86, 8, 9, '#dac69d');
    box(-2, -54, 5, 16, '#443e34', 2);
    box(-2, -28, 5, 14, '#443e34', 2);
    end();
  }
  poly(team[2], [-29, -59, 0, -108, 31, -59], ink, 1);
  poly(team[1], [-29, -59, 0, -108, 9, -59]);
  poly(team[0], [-29, -59, 0, -108, -9, -60]);
  ln('#eac686', 2, -29, -59, 31, -59);
  ln(ink, 3, 0, -103, 0, -141);
  poly(team[1], [1, -140, 30, -136, 22, -129, 31, -120, 0, -124], team[2], 1);
  ln(gold, 2, 1, -140, 27, -136);
  end();
}
function terrain() {
  ground = document.createElement('canvas');
  ground.width = Math.ceil((W + 390) * scale);
  ground.height = Math.ceil((H + 90) * scale);
  init(ground.getContext('2d'));
  g.scale(scale, scale);
  g.translate(40, 45);
  box(-40, -45, W + 390, H + 90, grad(0, 0, 0, H, '#536d74', '#203946', '#172b38'));
  ripples = [];
  const cells = [],
    sprites = [];
  for (let j = 0; j < 16; j++)
    for (let i = 0; i < 16; i++) {
      const k = i + j * 19,
        u = i - j,
        v = i + j - 15,
        riverbed = stream(i, j),
        ford = crossing(i, j);
      const border = max(abs(i - 7.5), abs(j - 7.5)),
        clearing = (abs(v) <= 1 && abs(u) < 9) || (j === 8 && i >= 3 && i < 13);
      const hill =
        !riverbed &&
        !clearing &&
        !road(i, j) &&
        border > 4 &&
        ((i * 3 + j > 37 && j > 6) || i + j < 8 || j < 3 || j > 12);
      const h = flat ? 0 : riverbed && !ford ? -half * 0.105 : hill ? half * (border > 6 ? 0.34 : 0.19) : 0;
      const [x, y] = at(i, j);
      cells.push({ i, j, k, u, v, x, y: y - h, h, hill, ford, riverbed, clearing });
    }
  cells.sort((a, b) => a.y + a.h - b.y - b.h);
  for (const { i, j, k, x, y, h, hill, riverbed, ford, clearing } of cells) {
    const p = tile(i, j, h),
      [a, b, c, d] = p,
      z = half / 78;
    if (!flat)
      for (const [l, r, col] of [
        [d, c, '#806c51'],
        [c, b, '#635b4d'],
      ]) {
        const depth = half * 0.54;
        poly(col, [...l, ...r, r[0], r[1] + depth, l[0], l[1] + depth], '#25352e55', 1);
        poly('#39332340', [l[0], l[1] + 6 * z, r[0], r[1] + 6 * z, r[0], r[1] + 11 * z, l[0], l[1] + 11 * z]);
      }
    const path = road(i, j),
      wet = riverbed && !ford;
    const grass = ['#a0af70', '#a8b671', '#acb979', '#aeb976', '#9daa64', '#adba7b'];
    const colors = wet
      ? ['#4598a0', '#529fa4', '#4998a0']
      : path
        ? ['#cfb17a', '#c7ac76', '#d0b580']
        : hill
          ? ['#879962', '#96a460', '#a3ae72']
          : grass;
    poly(colors[floor(rnd(k) * colors.length)], p.flat(), wet ? '#d1f5ec25' : '#34432843', 1.1 * z);
    g.save();
    g.clip();
    if (ford) {
      save(x, y, flat ? 0 : atan2(ratio, 1));
      for (let m = -9; m < 10; m++)
        box(m * 13 * z, -half * 1.7, 12 * z, half * 3.4, m % 2 ? '#98724e' : '#b78b55');
      end();
      for (const [a1, a2] of [
        [a, b],
        [d, c],
      ]) {
        ln('#664a37', 7 * z, ...a1, ...a2);
        ln('#e5bd79', 2 * z, ...a1, ...a2);
      }
      g.restore();
      continue;
    }
    if (wet) {
      for (const [di, dj, l, r] of [
        [0, -1, a, b],
        [1, 0, b, c],
        [0, 1, c, d],
        [-1, 0, d, a],
      ]) {
        if (!stream(i + di, j + dj)) {
          ln('#82cab5', half * 0.23, ...l, ...r);
          ln('#ddf0cb', half * 0.08, ...l, ...r);
        }
      }
      ripples.push([x, y, k]);
      glow(x - half * 0.32, y, half * 0.76, '#a9f5dd3f');
    }
    for (let n = 0; n < 38; n++) {
      const X = x + (rnd(k * 111 + n) - 0.5) * half * 2,
        Y = y + (rnd(k * 179 + n) - 0.5) * half * 1.5;
      if (wet) ln('#cdffef55', 1.3 * z, X, Y, X + z * (2 + (n % 13)), Y);
      else if (n % 5 === 0 && !path) {
        ln('#43583362', 1.45 * z, X - 3 * z, Y - 5 * z, X, Y, X + 3 * z, Y - 4 * z);
        if (rnd(828 * k + n) > 0.76) circ(X, Y - 5 * z, 1.9 * z, '#ffe8a2');
      } else oval(X, Y, (1 + (n % 5)) * z, z, n % 2 ? '#f7ebb52e' : '#394b3521');
    }
    g.restore();
    if (wet || clearing || path) continue;
    if ((i === 9 && j === 3) || (i === 3 && j === 10)) {
      sprites.push({ x, y, z: z * 0.95, castle: i === 9 ? blue : red });
      continue;
    }
    if ((i === 10 && j === 4) || (i === 5 && j === 10)) continue;
    if ((abs(i + j - 15) < 2 && abs(i - j) < 10) || (flat && j === 9 && abs(i - 7.5) < 4)) continue;
    if (
      ((i + j < 13 || i + j > 17 || abs(i - j) > 8) && rnd(k * 4) > 0.31) ||
      (!flat && abs(i - j) >= 6 && abs(i + j - 15) >= 2)
    ) {
      for (let m = 0; m < 2 + floor(2 * rnd(k)); m++) {
        const dx = (rnd(k * 29 + m) - 0.5) * half * 1.03,
          dy = (rnd(k * 44 + m) - 0.5) * half * 0.43;
        sprites.push({
          x: x + dx,
          y: y + dy,
          z: z * (0.65 + 0.6 * rnd(k * 90 + m)) * (abs(i + j - 15) === 3 ? 0.66 : 1),
          k: k + m,
        });
      }
    } else if (rnd(k) > 0.37) sprites.push({ x, y, z: z * 1.2, rock: true });
  }
  sprites.sort((a, b) => a.y - b.y);
  for (const p of sprites) {
    if (p.castle) tower(p.x, p.y, p.z, p.castle);
    else if (p.rock) {
      stone(p.x, p.y, p.z);
      stone(p.x - 15 * p.z, p.y + 5 * p.z, p.z * 0.6);
    } else tree(p.x, p.y, p.z, p.k);
  }
  // Overhead afternoon light and shadows at the forest edges.
  box(-40, -45, W + 390, H + 90, grad(0, 0, W, H, '#ffe79d40', '#ffffad08', '#142b4836'));
  const vign = g.createRadialGradient(W / 2, H * 0.54, min(W, H) * 0.27, W / 2, H * 0.48, hypot(W, H) * 0.55);
  vign.addColorStop(0, '#0a202700');
  vign.addColorStop(0.68, '#0b252d22');
  vign.addColorStop(1, '#091e2ac9');
  box(-40, -45, W + 390, H + 90, vign);
  init(screenCtx);
}

// 坐标以脚底为原点。手脚由两节骨骼连接，武器跟随握点。
function joint(x, y, X, Y, a, b, side) {
  const dx = X - x,
    dy = Y - y,
    d = max(0.001, hypot(dx, dy)),
    m = clamp((d * d + a * a - b * b) / (2 * d), -a, a),
    n = sqrt(max(0, a * a - m * m)) * side;
  return [x + (m * dx - n * dy) / d, y + (m * dy + n * dx) / d];
}
function limb(x, y, X, Y, r, c, h) {
  save(x, y, atan2(Y - y, X - x));
  let l = hypot(X - x, Y - y);
  poly(c, [-2, -r * 0.74, l, -r * 0.6, l + 2, 0, l, r * 0.69, -2, r * 0.82], ink, 1.7);
  poly(h, [0, -r * 0.6, l, -r * 0.46, l, -r * 0.08, 0, r * 0.02]);
  end();
}
function hand(x, y) {
  circ(x, y, 4.2, leather, ink, 1.4);
  ln('#efbd78', 1.6, x - 2, y - 1, x + 1, y - 2);
}
function arm(x, y, hx, hy, team, a = 1) {
  const [ex, ey] = joint(x, y, hx, hy, 13, 13, a);
  limb(x, y, ex, ey, 6.2, team[2], team[1]);
  limb(ex, ey, hx, hy, 5.2, '#65717b', '#c5d0c9');
  hand(hx, hy);
}
function head(team, hood, t, run) {
  save(1, -66, run * 0.1);
  poly('#bf7a51', [-7, -7, 6, -6, 10, 1, 8, 2, 7, 8, -3, 9, -7, 5], ink, 1.4);
  poly('#ffcc8b', [0, -6, 7, -4, 9, 1, 6, 1, 5, 6, 1, 5]);
  ln(ink, 1.6, 3, 0, 6, 0);
  if (hood) {
    poly(team[2], [-13, 6, -11, -9, -3, -14, 7, -10, 10, -5, 1, -4, -4, 6, -1, 11, -13, 9], ink, 1.7);
    poly(team[0], [-12, -7, -4, -13, 7, -9, 9, -6, 0, -8, -8, -2]);
    ln(team[1], 3, -10, 4, -5, -4, 0, -6);
  } else {
    poly(
      team[1],
      [-2, -9, 0, -16, -6, -21, -18, -20, -28, -12 + 2 * sin(t * 6), -16, -12, -9, -15, -6, -10],
      ink,
      1.4,
    );
    ln(team[0], 2, -19, -18, -9, -20, -3, -17, -2, -13);
    poly(
      '#6a7882',
      [-10, 3, -10, -6, -6, -12, 1, -14, 8, -10, 11, -4, 12, -2, 9, -1, 9, 8, 1, 11, -7, 8, -8, 3],
      ink,
      1.7,
    );
    poly('#ccd3cc', [-9, -4, -6, -11, 1, -13, 6, -9, 8, -4]);
    poly('#fffbe5', [-7, -6, -5, -10, -1, -12, -2, -7]);
    poly('#3c4d59', [-9, 0, 1, 1, 9, -1, 8, 7, 0, 10, -6, 6]);
    ln(gold, 2.6, -11, -2, 11, -4);
    ln('#ffdd8b', 1, -10, -3, 10, -5);
    poly('#111d28', [0, -1, 10, -2, 9, 1, 2, 3]);
    poly('#a3b3ba', [0, 3, 9, 2, 8, 7, 2, 9]);
    for (let k = 3; k <= 7; k += 2) ln(ink, 0.9, k, 4, k, 7);
  }
  end();
}
function torso(team, t, run, hood = false) {
  // 披风根部固定，风和惯性只改变下摆。
  const w = sin(t * 6),
    x = -25 - run * 18;
  poly(
    team[2],
    [-5, -54, -15, -51, x + 5, -37 + w * 3, x - 6, -19 - run * 19 + w * 4, -15, -21 - run * 7, -2, -27],
    ink,
    1.6,
  );
  poly(team[1], [-7, -52, -14, -49, x, -31 + w * 3, x - 4, -20 - run * 20 + w * 4, -15, -29 - run * 8]);
  ln(team[0], 1.7, -13, -49, x + 2, -33 + w * 3, x - 3, -23 - run * 20 + w * 4);
  poly(team[1], [-10, -54, 7, -54, 9, -35, 14, -25, 0, -23, -14, -26, -9, -36], ink, 2);
  poly(team[2], [-9, -45, 0, -33, -3, -24, -13, -27]);
  ln(gold, 1.8, -12, -28, 2, -25, 11, -27);
  if (!hood) {
    poly('#6c8089', [-10, -54, 1, -58, 9, -53, 11, -43, 5, -36, -8, -39], ink, 1.6);
    poly('#c3cecb', [-7, -52, 2, -56, 9, -52, 9, -46, 1, -40, -5, -45]);
    poly('#eef1dc', [-3, -51, 4, -55, 8, -51, 4, -50, 1, -46]);
    ln(gold, 1.6, 2, -55, 3, -40);
  } else ln('#533930', 4, -8, -52, 9, -37);
  box(-10, -37, 20, 5, '#50382c', 1, ink);
  box(1, -37, 6, 5, gold, 1, ink);
  head(team, hood, t, run);
  poly(team[1], [-10, -58, 5, -56, 9, -58, 7, -52, -4, -50, -12, -54], ink, 1.4);
  ln(team[0], 1.8, -8, -56, 5, -54);
}
function legs(step, amp, dy, stance) {
  for (let j = 0; j < 2; j++) {
    const d = j ? 1 : -1,
      b = step + j * PI;
    const x = sin(b) * amp * 15 + d * stance,
      y = -3 - max(0, cos(b)) * amp * 10;
    const [kx, ky] = joint(3 * d, -30 + dy, x, y, 15, 14, -1);
    limb(3 * d, -30 + dy, kx, ky, 6.5, '#3e4e56', '#7a8283');
    limb(kx, ky, x, y, 5.7, '#3a3435', '#905b39');
    circ(kx, ky, 4, '#929c99', ink);
    ln('#dce4d8', 1.5, kx - 3, ky - 2, kx + 1, ky - 3);
    poly('#44322b', [x - 4, y - 5, x + 3, y - 5, x + 5, y - 1, x + 9, y, x + 9, y + 3, x - 5, y + 3], ink, 1.6);
  }
}
function sword(x, y, a) {
  save(x, y, a);
  ln(ink, 5, -13, 0, 5, 0);
  ln('#7a422e', 2.5, -13, 0, 5, 0);
  circ(-13, 0, 3, gold, ink);
  poly('#e9eee4', [3, -4, 40, -3, 52, 0, 40, 3, 3, 4], ink, 1.5);
  poly('#879caa', [5, 0, 51, 0, 37, 3, 5, 4]);
  ln('#fffde9', 1.5, 5, -3, 42, -2, 49, 0);
  ln(ink, 5, 2, -9, 5, -6, 5, 6, 2, 9);
  ln(gold, 3, 2, -9, 5, -6, 5, 6, 2, 9);
  end();
}
function shield(x, y, team) {
  save(x, y, -0.09);
  poly(team[2], [-14, -16, 0, -20, 14, -16, 13, 5, 8, 15, 0, 21, -10, 13, -15, 5], ink, 2);
  poly(team[1], [-12, -14, 0, -18, 12, -14, 11, 5, 0, 18, -11, 7], gold, 2.2);
  poly(team[0], [-11, -13, 0, -16, 0, 13, -10, 5]);
  ln(white, 2.1, -8, -5, 0, 2, 8, -5);
  ln(white, 2, -8, 1, 0, 8, 8, 1);
  circ(0, -8, 3, gold, ink);
  end();
}
function bladeAngle(t) {
  return -0.84 - 1.72 * s(0.64, 1.14, t) + 3.04 * s(1.13, 1.365, t) - 1.37 * s(1.56, 2.22, t);
}
function person(team, t, run = 0, step = 0, kind = 'guard', action = 0) {
  const dy = sin(t * 4) * 0.8 - abs(sin(step)) * run * 3 + action * 3,
    tilt = 0.14 * run + 0.24 * action;
  legs(step, run, dy, 10 + action * 5);
  save(0, -30 + dy, tilt);
  g.translate(0, 30);
  if (kind === 'guard') {
    ln(ink, 4, 0, -14, 24, -83);
    ln('#c49968', 2, 0, -14, 24, -83);
    poly('#e1e6d4', [20, -79, 28, -94, 27, -77], ink, 1.3);
  }
  torso(team, t, run);
  if (kind === 'guard') {
    arm(5, -50, 15, -41, team);
    shield(15, -40, team);
  } else {
    const a = bladeAngle(t),
      prep = fade(0.69, 1.1, 1.19, 1.33, t);
    const x = 13 - 14 * prep + action * 5,
      y = -42 - 27 * prep - 6 * action;
    arm(3, -52, x - 9 * cos(a), y - 9 * sin(a), team);
    sword(x, y, a);
    arm(-8, -50, x, y, team);
  }
  poly('#82939c', [-15, -49, -12, -55, -6, -56, 0, -51, -2, -46, -12, -44], ink, 1.4);
  ln('#ecdfbf', 1.5, -14, -51, -8, -55, -3, -53);
  end();
}
// 同一个搭箭点驱动手指、弓弦和箭尾。脱弦后，手指继续后移，弦独立回弹。
const shaftLength = 53;
function bowPose(t) {
  const release = fireTime(2),
    dt = t - release;
  const open = fade(0.22, 0.93, release + 0.29, 2.27, t),
    load = s(0.34, 1.03, t);
  const lift = fade(0.1, 0.71, release + 0.35, 2.42, t);
  const snap = s(release, release + 0.052, t);
  const spring = dt > 0 ? Math.exp(-17 * dt) * sin(86 * dt) : 0;
  const a = 0.57 - 0.95 * lift + 0.12 * bell(release, release + 0.31, t);
  const x = 18 + 8 * lift + 8 * open + 1.6 * bell(release, release + 0.22, t),
    y = -36 - 22 * lift - 16.5 * open;
  const draw = load * (1 - snap),
    pull = 10 + 30 * draw + 3 * spring;
  const nock = [x - pull * cos(a), y - pull * sin(a)];
  const V = fade(release, release + 0.095, release + 0.34, 2.26, t);
  return {
    x,
    y,
    a,
    draw,
    open,
    spring,
    nock,
    fingers: [
      mix(nock[0], -4 - 11 * V, snap * (1 - s(1.7, 2.47, t))),
      mix(nock[1], -60 - 3 * V, snap * (1 - s(1.7, 2.47, t))),
    ],
    tip: [nock[0] + shaftLength * cos(a), nock[1] + shaftLength * sin(a)],
  };
}
function archer(t, run, step) {
  const {
    x,
    y,
    a,
    draw,
    open,
    spring,
    nock,
    tip,
    fingers: [fx, fy],
  } = bowPose(t);
  const settle = bell(fireTime(2), fireTime(2) + 0.3, t);
  const sway = -4 * open - 2 * settle,
    dy = 0.85 * sin(t * 4) + run * 2 - 1.5 * open;
  legs(step, run, dy, 10 + 6 * open);
  save(sway, dy, -0.04 * open);
  box(-17, -67, 9, 34, leather, 2, ink);
  for (let i = 0; i < 3; i++) {
    ln('#453931', 1.4, -15 + i * 3, -55, -21 + i * 3, -75 + i * 2);
    ln(white, 3, -19 + i * 3, -70 + i * 2, -21 + i * 3, -76 + i * 2);
  }
  torso(red, t, run, true);
  end();
  const sx = sway + 7 + open * 2,
    sy = -50 + dy - open * 5;
  const [ex, ey] = joint(sx, sy, x, y, 17.6 - 1.5 * open, 17.6 - 1.5 * open, 1);
  limb(sx, sy, ex, ey, 5.6, red[2], red[1]);
  limb(ex, ey, x, y, 4.7, '#503323', '#c69358');
  ln('#ffe0a4', 1.4, ex + 1, ey - 2, ex + 4, ey - 4);
  save(x, y, a);
  // 满弓时弓梢后掠，上下弓臂受力弯曲，松弦恢复原有弧度。
  const wing = 10 + 9 * draw + 1.3 * spring,
    h = 39 - 5 * draw;
  for (const dir of [-1, 1]) {
    const path = [0, 0, 1, dir * 10, -2 - 3 * draw, dir * 20, -wing - 1, dir * (h - 4), -wing, dir * h];
    ln(ink, 5, ...path);
    ln('#c18442', 3.1, ...path);
    ln('#ffdb82', 1.25, ...path);
    ln(gold, 3.5, -wing - 1, dir * (h - 3), -wing, dir * h);
  }
  ln(ink, 4, 0, -5, 0, 5);
  end();
  for (const dir of [-1, 1]) {
    const X = x - wing * cos(a) - dir * h * sin(a),
      Y = y - wing * sin(a) + dir * h * cos(a);
    ln('#543d2c', 1.9, X, Y, ...nock);
    ln('#fff5ce', 0.9, X, Y, ...nock);
  }
  if (t < fireTime(2) || t > 3.08) arrow(...tip, a, 1);
  hand(x, y);
  const rearX = sway - 7,
    rearY = -50 + dy;
  const elbowX = mix(-7, -27, open) - 4 * settle,
    elbowY = mix(-35, -56, open) - 3 * settle;
  limb(rearX, rearY, elbowX, elbowY, 6.3, red[2], red[1]);
  limb(elbowX, elbowY, fx, fy, 5.4, '#62432e', '#bc804c');
  hand(fx, fy);
  ln('#e5b46a', 1.6, elbowX + 3, elbowY - 3, elbowX + 5, elbowY + 1);
}
// 踏地、腾空、前蹄接地、收腿由同一段冲刺距离驱动，镜头不预先追赶。
// 侧视横向疾驰。落点依次为远后、近后、远前、近前，最后四蹄腾空。
const gallopPath = { range: 3.67, scale: 0.92, reach: 137, cycles: 1.94, start: -0.24 };
const strideLength = ((2 * gallopPath.range * 46) / gallopPath.scale - gallopPath.reach) / gallopPath.cycles;
const horseLegs = [
  { front: -1, side: 0, land: 0, plant: -15, catchAt: 0.095, reset: [0.18, 0.35] },
  { front: -1, side: 1, land: 0.17, plant: -9, catchAt: 0.16, reset: [0.365, 0.58] },
  { front: 1, side: 0, land: 0.4, plant: 44, reset: [0, 0.41] },
  { front: 1, side: 1, land: 0.57, plant: 52, reset: [0.11, 0.65] },
];
function charge(t) {
  const hit = units[1][4],
    u = ramp(0.27, hit, t),
    p = u * u * (1.85 - 0.85 * u);
  const brace = bell(hit, hit + 0.23, t),
    rise = bell(hit + 0.08, hit + 0.58, t);
  return {
    travel: p,
    drift: -7 * bell(0, 0.44, t) + 12 * brace - 34 * s(hit + 0.18, hit + 0.65, t),
    phase: p * gallopPath.cycles + gallopPath.start,
    run: fade(0.23, 0.45, hit, hit + 0.18, t),
    crouch: bell(0.01, 0.42, t),
    brace,
    rise,
    thrust: fade(0.18, 0.77, hit + 0.11, hit + 0.74, t),
  };
}
// 相位随实际位移推进。支撑期抵消马身位移，离地后依次后蹬、折腿、前探。
function hoofPose(leg, t, m) {
  const { front, side, land, plant, reset } = leg;
  const v = m.phase - land,
    u = v - floor(v),
    rest = front * 29 + (side ? 4 : -4);
  const fore = front > 0,
    stance = 0.22;
  let x = plant - strideLength * min(u, stance),
    lift = 0;
  if (u > stance) {
    const swing = ramp(stance, 1, u),
      back = fore ? -3 : -56,
      reach = plant + (fore ? 11 : 8);
    const tuck = fore ? 0.37 : 0.41;
    if (u < tuck) {
      const f = ramp(stance, tuck, u);
      x = mix(x, back, ease(f)) - strideLength * (tuck - stance) * f * (1 - f) ** 2;
    } else if (u < 0.85) {
      x = mix(back, reach, s(tuck, 0.85, u));
    } else {
      const f = ramp(0.85, 1, u);
      x = mix(reach, plant, ease(f)) + strideLength * 0.15 * f * f * (1 - f);
    }
    lift = (fore ? 18 : 15) * sin(PI * swing);
  }
  const age = t - units[1][4];
  if (age <= 0) {
    const blend = fore ? s(0.19 + 0.045 * side, 0.4 + 0.04 * side, t) : s(side ? 0.34 : 0.285, 0.45, t);
    const grounded = rest - m.drift - strideLength * gallopPath.cycles * m.travel;
    return { x: mix(grounded, x, blend), lift: lift * blend };
  }
  // 撞盾后后蹄先接住重量，前蹄依次抬起、退步站定。
  const step = ramp(reset[0], reset[1], age);
  if (!fore) {
    const catchUp = s(0, leg.catchAt, age);
    x = mix(x, rest + 2, catchUp);
    lift *= 1 - catchUp;
  }
  return {
    x: mix(x, rest - 34, ease(step)) - m.drift,
    lift: lift * (1 - step) + (fore ? 17 : 9) * sin(PI * step),
  };
}
// 从同一份落蹄表反算触地时间和位置，供音效和尘土使用。
let strikes;
function hoofContacts() {
  if (strikes) return strikes;
  strikes = [];
  const hit = units[1][4];
  for (let lap = 0; lap < charge(hit).phase; lap++)
    for (const leg of horseLegs) {
      const target = lap + leg.land;
      if (target > charge(hit).phase) break;
      let lo = 0.27,
        hi = hit;
      for (let n = 0; n < 24; n++) {
        const mid = (lo + hi) / 2;
        if (charge(mid).phase < target) lo = mid;
        else hi = mid;
      }
      strikes.push({ time: hi, x: leg.plant });
    }
  return strikes;
}
function horse(t) {
  const motion = charge(t);
  const { phase, run, crouch, brace, rise, thrust } = motion;
  const hit = units[1][4];
  const hair = '#3d2d2b',
    coat = '#a95633',
    lit = '#d48b4e',
    stride = TAU * phase;
  const bob = 5 * crouch + run * (4 * cos(stride - TAU * 0.38) - 2) + 4 * brace - 4 * rise + 0.65 * sin(5 * t);
  const pitch = 0.09 * crouch - run * 0.11 * cos(stride - TAU * 0.06) - 0.195 * rise + 0.095 * brace;
  function mount() {
    save(0, bob - 39, pitch);
    g.translate(0, 39);
  }
  function pair(side) {
    for (const leg of horseLegs) {
      if (leg.side !== side) continue;
      const { front } = leg,
        { x: foot, lift } = hoofPose(leg, t, motion);
      const x = front * 26 * cos(pitch),
        y = -39 + bob + front * 26 * sin(pitch);
      const fy = -5 - lift,
        fold = lift / 18,
        dx = foot - x;
      const c = side ? coat : '#61352a',
        h = side ? lit : '#975236';
      // 肘和膝反向折叠，前腕向前收，后腿跗关节向后打开。
      const ex = x - front * 7 + 0.3 * dx,
        ey = y + 11 - 3 * fold;
      const ankle = foot - front * fold * 4 - 1;
      const jx = mix(ex, ankle, 0.49) + front * (4 + 9 * fold);
      const jy = mix(ey, fy - 6, 0.48) - fold * 5;
      limb(x, y, ex, ey, front > 0 ? 8 : 10, c, h);
      limb(ex, ey, jx, jy, 5.9, c, h);
      limb(jx, jy, ankle, fy - 6, 4.1, hair, c);
      limb(ankle, fy - 6, foot, fy + 1, 3.5, hair, side ? '#e1ad6e' : '#ad7451');
      save(foot, fy, fold * (front > 0 ? 0.48 : 0.74));
      poly(hair, [-3, 0, 2, 0, 6, 5, -3, 5], ink, 1.1);
      end();
    }
  }
  pair(0);
  mount();
  const tail = -13 + 5 * sin(t * 6) + run * (20 + 4 * sin(stride)),
    tr = -44 - run * 23;
  poly(
    hair,
    [-28, -49, -47, -45, tr - 7, -27 - tail, tr + 4, -29 - tail, tr, -23 - tail, -40, -30, -30, -38],
    ink,
  );
  ln('#75422c', 1.7, -34, -46, -45, -40, tr, -29 - tail);
  oval(-3, -39, 39, 17, coat, ink, 1.8);
  circ(-27, -39, 16, coat);
  oval(24, -40, 15, 17, coat);
  poly(lit, [-40, -43, -35, -51, -20, -54, 18, -52, 29, -55, 21, -48, -28, -45]);
  end();
  pair(1);
  mount();
  save(24, -39, -0.08 + 0.265 * run + 0.115 * run * sin(stride - 0.86) - 0.1 * rise);
  poly(
    coat,
    [-11, -5, 5, -29, 16, -39, 30, -38, 31, -27, 43, -14, 40, -7, 33, -7, 17, -17, 13, 1, 4, 12],
    ink,
    1.6,
  );
  poly(hair, [-13, -6, -13, -22, -9, -19, -2, -36, 3, -32, 13, -44, 22, -41, 16, -33, 8, -28, 0, -12]);
  poly(lit, [6, -20, 17, -36, 24, -36, 26, -31, 16, -24, 11, -7]);
  poly(coat, [18, -35, 15, -49, 24, -38], ink, 1.3);
  poly('#f3d1a4', [25, -36, 30, -33, 33, -25, 43, -14, 40, -10, 36, -13], ink);
  circ(26, -28, 2.4, ink);
  circ(27, -29, 0.85, white);
  ln(hair, 3, 22, -39, 21, -20, 38, -9, 42, -16);
  ln(gold, 2, 32, -10, 40, -19);
  ln('#502f23', 1.6, 36, -10, 8, 0, -16, -16);
  end();
  poly(red[2], [-28, -50, 10, -51, 11, -32, -13, -23, -30, -30], ink, 1.8);
  poly(red[1], [-26, -47, 7, -47, 6, -33, -12, -28, -27, -32], gold, 1.4);
  ln(white, 2, -18, -36, -13, -32, -8, -36);

  const lean = 0.06 + 0.36 * thrust + 0.07 * run * sin(stride - 1.3) - 0.33 * brace - 0.22 * rise;
  save(-6, -50 - run * (3 + 2 * cos(stride - 0.8)), lean, 0.88);
  g.translate(0, 31);
  torso(red, t, run);
  limb(-3, -31, 13, -21, 7, steel, '#d6dccc');
  limb(13, -21, 4, -5, 5, '#394451', steel);
  ln(ink, 6, 4, -4, 10, -3);
  // 右手前递，枪杆在落点前压平，收枪过程跟随身体后仰。
  const drive = fade(0.75, 1.025, 1.075, 1.32, t);
  const gripX = 13 + drive * 12 - 5 * brace,
    gripY = -41 + 5 * drive;
  arm(0, -52, gripX, gripY, red);
  const aim = -0.61 + 0.72 * thrust - 0.08 * run * (1 - drive) + 0.04 * sin(stride) * run - 0.1 * rise;
  save(gripX, gripY, aim - lean - pitch);
  ln(ink, 5, -42, 0, 91, 0);
  ln('#d6a258', 3, -42, 0, 91, 0);
  poly('#dadeca', [87, -5, 111, 0, 88, 5, 83, 0], ink, 1.4);
  poly('#758b9e', [86, 0, 109, 0, 88, 4]);
  poly(red[1], [84, -1, 83, 9, 55, 14 + 3 * sin(t * 16), 64, 8, 51, 7, 70, 3], red[3]);
  end();
  shield(-7, -40, red);
  end();
  end();
}
function arrow(x, y, a, sz) {
  save(x, y, a, (sz * shaftLength) / 45, sz);
  ln('#382d23', 2, -45, 0, 0, 0);
  ln('#fbe4aa', 0.7, -43, -1, -3, -1);
  poly('#d4ddda', [-9, -4, 2, 0, -9, 4, -6, 0], ink);
  poly('#f5e7b6', [-44, -4, -34, 0, -44, 4, -47, 0], ink);
  end();
}

function wheel(x, y, r, a, wood = false) {
  save(x, y, a);
  circ(0, 0, r, wood ? '#442e25' : '#19262c', ink, 1.5);
  circ(0, 0, r * 0.84, wood ? '#c68544' : '#6a7767');
  circ(0, 0, r * 0.68, wood ? '#503a26' : '#33413f');
  for (let n = 0; n < 8; n++) {
    g.rotate(PI / 4);
    ln(wood ? '#d69c51' : '#8d9889', wood ? 3 : 1.5, 0, 0, r * 0.8, 0);
  }
  circ(0, 0, r * 0.3, wood ? gold : '#718478', ink);
  circ(0, 0, r * 0.12, '#d6cfb7');
  end();
}
function cannon(t, kick, roll) {
  wheel(16, -22, 20, roll, true);
  poly('#7f492d', [-56, -8, -25, -24, 17, -31, 24, -19, -49, -1], ink, 2);
  ln('#e0ae63', 3, -53, -8, -6, -27, 21, -28);
  box(-52, -10, 14, 9, '#536265', 1, ink);
  save(-1, -34, -0.55 - 0.1 * kick);
  g.translate(-kick * 11, 0);
  box(-26, -11, 68, 22, grad(0, -11, 0, 11, '#65717a', '#99aaa8', '#44535c', '#1e2930', '#3c4647'), 8, ink, 1.8);
  circ(-27, 0, 4, gold, ink);
  for (const x of [-20, -11, 15, 32]) {
    box(x, -12, 5, 24, grad(0, -12, 0, 12, '#ffdc81', '#b4863d', '#514126'), 1.5, ink, 1);
  }
  box(38, -12, 10, 24, grad(0, -12, 0, 12, '#d9cca1', '#687575', '#313d45', '#172732'), 2, ink, 1.5);
  oval(47, 0, 3.5, 11, '#141b24', '#c5ae80', 1.4);
  end();
  wheel(-6, -22, 22, roll, true);
  save(-36, -16);
  ln('#442618', 3, 2, 9, 2, -23);
  poly(red[1], [2, -22, -24, -24, -17, -16, -24, -9, 2, -11], ink);
  ln(gold, 2, -18, -22, 2, -20);
  end();
}
const olive = '#596959',
  oliveLt = '#98a17c',
  oliveDk = '#374840';
function hull(x, y, w, h, c = olive, light = oliveLt) {
  poly(light, [x, y, x + 9, y - 7, x + w + 9, y - 7, x + w, y], ink, 1.5);
  poly(oliveDk, [x + w, y, x + w + 9, y - 7, x + w + 9, y + h - 6, x + w, y + h], ink, 1.5);
  box(x, y, w, h, c, 1, ink, 1.5);
  ln('#ced096', 1, x + 2, y + 1, x + w - 1, y + 1);
}
function stripe(x, y, w, h) {
  box(x, y, w, h, red[1]);
  box(x, y + 1, w, 1.5, red[0]);
  box(x + w * 0.4, y, 2.6, h, white);
}
// 在炮座上建立刚体坐标系。炮管、炮盾、舱盖和天线共用同一转角。
function bearing(t) {
  const slew = s(0.24, 1.14, t),
    settle = 0.034 * bell(1.04, 1.25, t);
  return -1.18 + 1.14 * slew + settle - 0.2 * s(2.56, 3.48, t);
}
function turret(t, kick) {
  const yaw = bearing(t);
  const xy = (x, y, h = 0) => [x * cos(yaw) - y * sin(yaw), x * sin(yaw) + y * cos(yaw) - h];
  const p = (pairs, h) => pairs.map(([x, y]) => xy(x, y, h));
  const rim = [
    [-27, -10],
    [-21, -15],
    [14, -15],
    [24, -9],
    [24, 9],
    [12, 15],
    [-21, 15],
    [-27, 10],
  ];
  const lid = rim.map(([x, y]) => [x * 0.9, y * 0.84]);
  const low = p(rim, -6),
    high = p(lid, 9);
  save(-4, -49);
  oval(0, 9, 25, 9, '#253637', ink, 1.7);
  oval(0, 6, 23, 8, '#7d8664', ink, 1.3);
  const [rx, ry] = xy(-19, -6, 7);
  ln(ink, 1.6, rx, ry, rx - 4 - 3 * kick, ry - 27);
  circ(rx - 4 - 3 * kick, ry - 27, 1.75, red[0]);
  // 炮轴长度固定；只在发射后沿滑轨退入炮盾。
  save(0, 0, yaw);
  g.translate(-kick * 8, 0);
  box(12, -4, 69, 8, grad(0, -4, 0, 4, '#bcc4aa', '#60725e', '#304441'), 1, ink, 1.7);
  box(69, -6, 13, 12, oliveDk, 2, ink, 1.5);
  ln(oliveLt, 2, 71, -4, 80, -4);
  box(78, -3, 3, 6, ink);
  for (const x of [34, 38, 63]) ln(ink, 1.2, x, -4, x, 4);
  end();
  for (let i = 0; i < rim.length; i++) {
    const j = (i + 1) % rim.length;
    if (low[i][0] <= low[j][0]) continue;
    poly(
      i === 5 ? '#4f6452' : i === 3 ? '#394735' : '#384d45',
      [...low[i], ...low[j], ...high[j], ...high[i]],
      ink,
      1.5,
    );
  }
  poly(oliveLt, high.flat(), ink, 1.65);
  save(0, -9, yaw);
  poly('#738568', [-23, -7, -17, -11, 10, -11, 18, -6, 16, 7, 10, 11, -17, 11, -23, 7]);
  ln('#c6c999', 1.2, -23, -7, -17, -11, 11, -11, 18, -6);
  box(-21, -10, 11, 20, red[1], 1);
  box(-17, -10, 3, 20, white);
  box(-8, -9, 16, 16, oliveDk, 3, ink, 1.2);
  circ(0, -2, 6.6, '#8a9675', ink, 1);
  ln('#d2cd98', 1.2, -4, -5, 1, -7);
  ln(ink, 1.5, -2, 0, 2, 0);
  box(10, -7, 4, 11, ink, 1);
  box(11, -5, 2, 6, '#98dfd8');
  for (let i = 0; i < 4; i++) ln('#354740', 1.5, -8 + i * 4, 8, -9 + i * 4, 10);
  end();
  save(0, 0, yaw);
  poly('#506454', [16, -11, 24, -9, 31, -6, 31, 6, 22, 9, 16, 7], ink, 1.5);
  poly('#a7af85', [17, -10, 23, -8, 30, -5, 23, -3, 16, -5]);
  ln(ink, 1.25, 24, -8, 24, 7);
  end();
  end();
}
function tank(t, kick, roll) {
  box(-52, -25, 107, 24, '#212e30', 12, ink, 2);
  for (let j = -4; j <= 4; j++) wheel(j * 10.6, -11, 8.5, roll);
  for (let j = 0; j < 19; j++) {
    let x = -46 + ((j * 5 + roll * 5) % 94);
    ln('#8f947f', 2.4, x, -2, x + 2, -2);
  }
  save(-kick * 6, kick * 3);
  hull(-51, -32, 92, 13);
  poly('#83916e', [41, -32, 49, -39, 61, -28, 50, -19], ink, 1.7);
  for (let k = 0; k < 5; k++) box(-50 + 18 * k, -28, 17, 12, k % 2 ? olive : '#74805f', 1, ink, 1);
  for (let k = 0; k < 4; k++) ln(ink, 1.4, -43 + k * 4, -29, -42 + k * 4, -23);
  stripe(7, -27, 8, 10);
  circ(51, -30, 3.4, '#ffe7a1', ink);
  turret(t, kick);
  end();
}
function missile(x, y, a, z = 1) {
  save(x, y, a, z);
  poly(steel, [-35, 0, -40, -9, -24, -4, -24, 4, -40, 9], ink);
  box(-36, -4, 27, 8, '#f9f1cd', 1, ink, 1.4);
  box(-24, -4, 5, 8, red[1]);
  poly('#dd5540', [-10, -4, 2, 0, -10, 4], ink);
  ln(white, 1, -8, -3, -3, -1);
  end();
}
function rack(t) {
  return -0.14 - 0.83 * s(0.32, 1.12, t) + 0.77 * s(2.94, 4.1, t);
}
function launcher(t, kick, roll) {
  hull(-66, -24, 120, 13, oliveDk);
  for (const x of [-52, -29, -5, 37]) wheel(x, -11, 11, roll);
  save(0, kick * 2);
  hull(18, -49, 34, 24);
  poly('#293e49', [23, -46, 50, -46, 50, -34, 23, -34], ink);
  ln('#91b9b2', 2, 25, -44, 45, -44);
  ln('#647d7f', 3, 32, -43, 27, -36);
  ln(oliveLt, 3, 36, -47, 36, -34);
  hull(42, -32, 17, 14);
  stripe(22, -31, 15, 6);
  box(55, -27, 7, 4, '#ffe590');
  box(-43, -35, 37, 13, olive, 2, ink);
  ln(ink, 6, -5, -31, -15, -54 + 19 * cos(rack(t)));
  save(-33, -32, rack(t));
  for (let j = 0; j < 2; j++) {
    save(j ? -4 : 3, j ? 1 : -14);
    if (t < 1.18 + j * 0.32) missile(66, 0, 0, 1.3);
    box(-16, -7, 65, 14, grad(0, -7, 0, 7, '#acb891', '#657863', '#3d5148'), 2, ink, 1.7);
    for (const x of [-12, 4, 26, 41]) box(x, -7, 3, 14, '#283938');
    stripe(13, -6, 9, 12);
    oval(49, 0, 2.7, 6, '#152d32', steel);
    end();
  }
  end();
  end();
}
function actor(id, t, walk, step, kick) {
  const wind = fade(0.75, 1.24, 1.5, 1.94, t);
  if (id === 0) person(red, t, walk, step, 'sword', wind);
  if (id === 1) horse(t);
  if (id === 2) archer(t, walk, step);
  if (id === 3) cannon(t, kick, step);
  if (id === 4) tank(t, kick, step);
  if (id === 5) launcher(t, kick, step);
}

function marks(id) {
  const hit = units[id][4];
  return id === 5 ? [hit, hit + 0.32] : [hit];
}
function fireTime(id) {
  return [1.16, 0.93, 1.28, 1.13, 1.43, 1.18][id];
}
function shadow(x, y, width) {
  oval(x + width * 0.25, y, width * 1.26, width * 0.28, '#0d222735');
  oval(x, y, width, width * 0.22, '#192c3555');
  oval(x, y, width * 0.79, width * 0.135, '#12212666');
}
function dust(x, y, t, n = 14, size = 1, k = 11) {
  if (t < 0 || t > 1) return;
  save(x, y, 0, size);
  for (let i = 0; i < n; i++) {
    const p = t - rnd(k + i) * 0.22;
    if (p <= 0) continue;
    const v = 0.8 + rnd(i * 7 + k),
      f = 1 - p;
    g.globalAlpha = clamp(0.58 * f * f * min(1, p * 19));
    const X = (rnd(i * 55 + k) - 0.5) * 118 * (1 - f * f),
      Y = -p * 42 * v;
    circ(X, Y, 4 + 15 * p * v, i % 2 ? '#eed5a4' : '#bba37e');
  }
  end();
}
function flare(x, y, a, t, z) {
  if (t < 0 || t > 0.25) return;
  save(x, y, a, z);
  g.globalAlpha = (1 - t / 0.25) ** 2;
  g.globalCompositeOperation = 'lighter';
  glow(8, 0, 45, '#ffad3888');
  for (let i = 0; i < 2; i++) {
    save(0, 0, 0, i ? 0.58 : 1);
    poly(
      i ? '#fffce0' : '#ffa526',
      [0, -5, 19, -8, 38, -23, 30, -6, 78, 0, 28, 8, 45, 21, 17, 11, 0, 6, -8, 14, -3, 0, -6, -15],
    );
    end();
  }
  end();
}
function burst(x, y, p, k, big) {
  if (p < 0 || p > 1.68) return;
  const radius = big ? [0, 0, 0, 1.02, 0.92, 1.23][idx] : 0.62;
  save(x, y, 0, radius);
  if (big) {
    // 地表冲击波、翻滚的烟球、短寿命火核。
    g.globalAlpha = (1 - s(0.02, 0.5, p)) * 0.83;
    oval(
      0,
      23,
      122 * out(ramp(0, 0.52, p)),
      43 * out(ramp(0, 0.52, p)),
      null,
      '#ffecc4',
      4 * (1 - s(0.04, 0.5, p)),
    );
    g.globalAlpha = 1;
    for (let j = 0; j < 21; j++) {
      const a = TAU * rnd(j + k),
        d = 14 + 44 * rnd(j * 7 + 4),
        u = p - 0.06 * rnd(j + 3);
      if (u <= 0) continue;
      const f = out(min(1, u * 2)),
        X = cos(a) * d * f + u * 16,
        Y = sin(a) * d * 0.7 * f - u * (36 + 35 * rnd(k + j * 6));
      const r = (9 + 17 * rnd(j * 88 + k)) * (f + u * 0.5);
      g.globalAlpha = fade(0, 0.07, 0.36, 1.48, u) * 0.86;
      circ(X, Y, r, j % 3 === 0 ? '#423e3b' : j % 3 === 1 ? '#716251' : '#a8977c');
      circ(X - r * 0.2, Y - r * 0.29, r * 0.72, j % 2 ? '#b7ae9e60' : '#e6d2ad51');
    }
    g.globalAlpha = 1 - s(0.13, 0.72, p);
    glow(0, 0, 96, '#ff8c14ce');
    for (let j = 0; j < 14; j++) {
      const a = TAU * rnd(k + j),
        f = out(min(1, p * 3)),
        d = 43 * f * rnd(j * 8);
      const X = cos(a) * d,
        Y = sin(a) * d - p * 50;
      const r = (10 + 15 * rnd(14 + j)) * (1 + 0.23 * f) * (1 - s(0.12, 0.6, p));
      circ(X, Y, r, '#ef5b1b');
      circ(X, Y + 3, r * 0.84, '#ffb41e');
      circ(X, Y + 5, r * 0.58, '#ffef88');
    }
  }
  g.globalAlpha = 1 - s(0, 0.23, p);
  g.globalCompositeOperation = 'lighter';
  glow(0, 0, 85, '#ffdd75');
  for (let i = 0; i < 11; i++) {
    save(0, 0, i * 2.4);
    poly(i % 3 ? '#ffd04a' : '#fff0ce', [3, -6, 33 + rnd(i + k) * 64, 0, 4, 6]);
    end();
  }
  g.globalCompositeOperation = 'source-over';
  for (let i = 0; i < (big ? 58 : 26); i++) {
    const a = rnd(i * 37 + k) * TAU,
      vel = 84 + rnd(i + 81) * 224,
      u = p - rnd(i * 11 + k) * 0.066;
    if (u < 0 || u > 0.8) continue;
    const vx = cos(a) * vel,
      vy = sin(a) * vel - 86;
    const X = vx * u,
      Y = vy * u + 369 * u * u;
    if (Y > 43) continue;
    g.globalAlpha = 1 - s(0.26, 0.81, u);
    if (big && i % 4 === 0) {
      save(X, Y, u * 11 + i);
      poly('#3d413b', [-4, -3, 4, -1, 4, 2, -5, 4]);
      end();
    } else {
      ln('#e57a26', 3, X, Y, X - vx * 0.062, Y - (vy + 738 * u) * 0.062);
      ln('#fff6b1', 1.7, X, Y, X - vx * 0.039, Y - (vy + 738 * u) * 0.039);
    }
  }
  end();
}
function arc(x, y, t) {
  if (t < 1.12 || t > 1.57) return;
  save(x, y);
  g.globalAlpha = 1 - s(1.31, 1.57, t);
  const f = s(1.12, 1.4, t),
    a = -2.42 + 3.36 * f;
  for (let k = 0; k < 3; k++) {
    const p = [],
      r = [89, 85, 70][k];
    for (let i = 0; i <= 30; i++) {
      let q = i / 30,
        b = a - q * min(2.8, 3.4 * f);
      p.push(cos(b) * r, sin(b) * r);
    }
    for (let i = 30; i >= 0; i--) {
      const q = i / 30,
        b = a - q * min(2.8, 3.4 * f),
        v = r - (1 - q) * (k === 0 ? 3 : 18);
      p.push(cos(b) * v, sin(b) * v);
    }
    poly(['#fff9bb', '#fff6c7e0', '#ffab414f'][k], p);
  }
  end();
}
function shot(id, a, b, u, z, j) {
  const rise = [0, 0, 38, 91, 4, 92][id] * z;
  const dx = b.x - a.x,
    dy = b.y - a.y;
  const Y = (v) => a.y + dy * v - 4 * rise * v * (1 - v);
  const pos = (v) => [a.x + dx * v, Y(v)],
    ang = atan2(dy + 4 * rise * (2 * u - 1), dx);
  // 轨迹结束后尾迹还会向前推进，不再与武器相连。
  const len = id === 5 ? 0.48 : id === 4 ? 0.76 : 0.34;
  if (detail) {
    for (let i = 0; i < 32; i++) {
      const v = u - (i * len) / 32;
      if (v < 0 || v > 1) continue;
      const q = 1 - i / 32;
      const [x, y] = pos(v);
      save();
      g.globalAlpha = q * (id === 5 ? 0.5 : 0.76);
      if (id === 5 || id === 3) {
        circ(x, y - 2 * rnd(i + 26), z * (3 + (1 - q) * 9), id === 5 ? '#f4f0de' : '#63564884');
        if (id === 5 && i < 9) glow(x, y, 12 * z, '#ff902b');
      }
      ln(
        id === 2 ? '#fff7d0' : id === 3 ? '#ffbe52' : i < 7 ? '#fff9cf' : '#ffbf58',
        q * z * (id === 4 ? 6 : 2.5),
        x,
        y,
        ...pos(max(0, v - len / 31)),
      );
      end();
    }
  }
  if (u < 0 || u >= 1) return;
  const [x, y] = pos(u);
  save(x, y, ang, z);
  if (id === 2) arrow(0, 0, 0, 1);
  if (id === 3) {
    circ(0, 0, 6, '#363538', '#edaa4e', 1.5);
    circ(-2, -2, 1.8, '#f3c385');
  }
  if (id === 4) {
    glow(0, 0, 14, '#ffb429');
    ln('#fffddd', 3, -22, 0, 0, 0);
  }
  if (id === 5) {
    if (detail) {
      poly('#ff9d28', [-31, -5, -66 - 10 * sin(u * 150), 0, -30, 5]);
      poly('#ffffca', [-31, -3, -57, 0, -30, 3]);
    }
    missile(0, 0, 0, 1);
  }
  end();
}
function flag(x, y, z, team, t) {
  save(x, y, 0, z);
  oval(2, 1, 12, 4, '#27353077');
  ln('#47352a', 3, 0, 0, 0, -73);
  circ(0, -74, 3, gold, ink);
  const wave = sin(t * 4) * 3;
  poly(team[1], [0, -70, 18, -66 + wave, 35, -70, 30, -58, 36, -47, 17, -44 + wave, 0, -48], team[3]);
  ln(team[0], 1.5, 1, -69, 19, -65 + wave, 34, -69);
  poly('#ffeda4', [8, -59, 14, -64, 20, -58, 14, -52]);
  end();
}
function hp(x, y, z, team, h) {
  if (h <= 0.01) return;
  save(x, y, 0, z);
  box(-32, -4, 64, 8, '#162731', 4, '#ebdfb992', 0.8);
  box(-30, -2.1, 60 * h, 4.2, team === red ? '#ff7860' : '#69c9f5', 2);
  for (let i = 1; i <= 3; i++) ln('#162731a8', 0.9, -30 + i * 15, -2, -30 + i * 15, 2);
  end();
}
function scene(id, t) {
  const hit = units[id][4],
    fire = fireTime(id),
    age = t - hit,
    blast = t - fire,
    duration = units[id][5],
    last = hit + (id === 5 ? 0.32 : 0);
  const z = half / 46,
    melee = id < 2,
    big = id >= 3;
  const X = W * 0.5,
    Y = oy,
    range = half * (id === 0 ? 2.52 : id === 1 ? gallopPath.range : 4.12);
  const tx = X + range,
    ty = Y;

  const gallop = id === 1 ? charge(t) : null;
  const approach = id === 0 ? s(0.48, 1.24, t) : s(0.04, 0.77, t);
  const back = s(hit + 0.2, hit + 1.04, t);
  const A = X - range,
    z1 = z * (id === 1 ? gallopPath.scale : 1);
  const advance = melee ? range * 2 - z1 * (id === 1 ? gallopPath.reach : 75) : half * 1.08;
  const riderX = (when) => {
    const m = charge(when);
    return A + advance * m.travel + z1 * m.drift;
  };
  const ax = gallop ? riderX(t) : A + advance * approach * (1 - back * (id === 0 ? 0.62 : 0)),
    ay = Y;
  const walk = gallop
    ? gallop.run
    : melee
      ? fade(0.21, 0.53, hit - 0.09, hit + 0.14, t) + 0.62 * bell(hit + 0.2, hit + 0.97, t)
      : id === 2
        ? 0.7 * bell(0, 0.53, t)
        : 0.65 * bell(0, 0.78, t);
  const step = melee ? t * 19 : (ax - A) / z / 11;
  let kick = 0;
  for (const m of marks(id)) {
    const q = t - fire - (m - hit);
    kick += fade(0, 0.046, 0.064, 0.38, q);
  }
  let shake = 0;
  if (detail) {
    for (const m of marks(id)) {
      const q = t - m;
      if (q >= 0) shake += Math.exp(-9 * q) * (big ? 12 : 6);
    }
    if (big && blast > 0) shake += Math.exp(-10 * blast) * 5;
  }
  const focus =
    detail && !wide ? fade(gallop ? 0.71 : 0.25, gallop ? 1.27 : hit - 0.04, last + 0.3, duration - 0.12, t) : 0;
  const zoom = 1 + focus * (melee ? 0.18 : 0.098);
  save(X + sin(t * 177) * shake, Y + cos(t * 109) * shake * 0.8, 0, zoom);
  g.translate(-X - focus * range * (gallop ? 0.56 : melee ? 0.71 : 0.11), -Y + focus * half * 0.36);
  g.drawImage(ground, -40, -45, W + 390, H + 90);
  for (const [x, y, k] of ripples) {
    const q = 0.5 + 0.5 * sin(t * 2 + k);
    ln('#c5f6e490', 1.4 * z, x - 14 * z + q * 12 * z, y, x + 3 * z + q * 11 * z, y);
  }
  for (const d of [-1, 1]) flag(X + d * half * 6.24, Y - half * 0.41, z * 0.74, d === 1 ? blue : red, t);
  for (const [x, team] of [
    [ax, red],
    [tx, blue],
  ]) {
    if (team === blue && age > 0.32 && id >= 3) continue;
    const rx = (id === 1 && team === red ? 57 : team === red && big ? 60 : 36) * z;
    oval(x, Y, rx, rx * 0.31, team[2] + '31', team[1] + 'cf', 1.6 * z);
    if (team === red) oval(x, Y, rx + 4 * z, rx * 0.31 + 3 * z, null, '#ffe8aa9e', 1.1 * z);
  }
  if (id === 5 && t < last + 0.2 && detail) {
    save(tx, ty, 0, z, z * 0.43);
    g.globalAlpha = fade(0.35, 1.21, last, last + 0.2, t);
    for (const r of [48, 60]) circ(0, 0, r, null, '#ffdf8b', 2.5);
    for (let i = 0; i < 4; i++) {
      g.rotate(PI / 2);
      ln('#fb7d44', 4, 0, 39, 0, 73);
    }
    end();
  }
  if (detail && gallop) {
    for (const { time: tt, x } of hoofContacts()) {
      const q = t - tt;
      if (q >= 0 && q < 0.68) dust(riderX(tt) + x * z1, ay, q * 1.42, 6, 0.6 * z, round(tt * 100));
    }
  }
  if (detail && !gallop)
    for (let j = 0; j < 11; j++) {
      let q = t - (0.23 + j * (melee ? 0.093 : 0.042));
      if (q > 0 && q < 0.85) dust(ax - 23 * z - q * 78 * z, ay, q, 5, z * (id === 1 ? 0.84 : 0.46), j * 33);
    }
  const recoil = marks(id).reduce((v, m) => v + bell(m, m + 0.37, t), 0);
  const dead = big ? s(last + 0.03, last + 0.48, t) : 0;
  const hurtX = tx + z * (recoil * 10 + dead * 33),
    hurtY = ty - z * recoil * (big ? 11 : 3);
  if (dead < 1) {
    save(hurtX, hurtY, 0.22 * recoil + dead * 1.52, -z, z);
    g.globalAlpha = 1 - dead;
    shadow(0, 0, 26);
    person(blue, t, 0, 0, 'guard', recoil * 0.4);
    end();
  } else {
    save(tx, ty, 0, z);
    g.globalAlpha = 1 - s(last + 1.34, duration, t);
    oval(0, 0, 50, 14, '#362e2563');
    for (let i = 0; i < 14; i++) stone((rnd(i) - 0.5) * 92, (rnd(i + 33) - 0.5) * 21, 0.2 + rnd(99 + i) * 0.26);
    save(16, 0, 1.3, 0.6, 0.35);
    shield(0, 0, blue);
    end();
    end();
  }
  save(ax, ay, 0, z1);
  shadow(0, 0, id === 1 ? 50 : id === 3 ? 40 : big ? 61 : 25);
  actor(id, t, walk, step, kick);
  if (id === 0 && detail) arc(7, -43, t);
  end();
  if (id === 1 && detail && walk > 0.2) {
    save(ax, ay, 0, z1);
    g.globalAlpha = walk * ramp(0.31, 0.88, t);
    for (let i = 0; i < 8; i++) {
      const L = 28 + rnd(i) * 43;
      ln('#fff0b89c', 1.25, -44, -20 - i * 7, -44 - L, -17 - i * 7);
    }
    end();
  }
  if (id >= 2)
    for (let j = 0; j < marks(id).length; j++) {
      const dt = blast - j * 0.32,
        u = dt / (hit - fire);
      const f = rack(fire + j * 0.32),
        offset = j ? 1 : -14;
      const tip = id === 2 ? bowPose(fire).tip : null;
      const a = tip
        ? { x: ax + tip[0] * z, y: ay + tip[1] * z }
        : id === 3
          ? { x: ax + 40 * z, y: ay - 59 * z }
          : id === 4
            ? { x: ax + (82 * cos(bearing(fire)) - 4) * z, y: ay + (82 * sin(bearing(fire)) - 49) * z }
            : {
                x: ax + (-33 + (j ? 62 : 69) * cos(f) - offset * sin(f)) * z,
                y: ay + (-32 + (j ? 62 : 69) * sin(f) + offset * cos(f)) * z,
              };
      const b = { x: tx + (j ? 20 : 0) * z, y: ty - (big ? 29 : 41) * z };
      if (u >= 0 && u <= 1.8) shot(id, a, b, u, z, j);
      if (detail && big) {
        flare(a.x, a.y, id === 5 ? f + PI : id === 4 ? bearing(fire) : -0.55, dt, z * (id === 5 ? 0.55 : 1));
        dust(a.x, a.y, dt, 17, 0.66 * z);
        dust(ax, ay, dt, 15, z);
      }
    }
  if (id === 2 && age >= 0 && age < 1.5) arrow(hurtX - 13 * z, hurtY - 38 * z, 0.5, z * 0.9);
  for (let j = 0; j < marks(id).length; j++) {
    const q = t - marks(id)[j];
    if (q < 0) continue;
    if (detail) {
      burst(tx + (j ? 20 : -5) * z, ty - (big ? 29 : 40) * z, q, j * 31 + 8, big);
      dust(tx, ty, q, 22, z * (big ? 1.42 : 0.74));
    } else
      glow(
        tx,
        ty - 39 * z,
        40 * z,
        '#ffe27f' +
          floor(255 * (1 - s(0, 0.23, q)))
            .toString(16)
            .padStart(2, '0'),
      );
  }
  const conceal = detail && id === 0 ? fade(0.85, 1.1, 1.5, 1.77, t) : 0;
  save();
  g.globalAlpha = 1 - conceal;
  hp(
    ax,
    ay - z * (id === 1 ? 132 : id === 5 ? 112 : id === 4 ? 146 : id === 2 ? 129 : id === 3 ? 85 : 100),
    z,
    red,
    1,
  );
  end();
  // 各片段使用独立靶兵，重武器片段的示例伤害等于剩余耐久。
  let health = 1;
  for (const m of marks(id)) {
    health -= s(m, m + 0.37, t) * (id === 5 ? 0.5 : big ? 1 : units[id][3] / 100);
  }
  save();
  g.globalAlpha = 1 - conceal;
  hp(tx, ty - z * 111, z, blue, health);
  end();
  for (const [j, m] of marks(id).entries()) {
    const q = t - m;
    if (q < 0 || q > 1.25) continue;
    save(
      tx + (id === 5 ? (j ? 39 : -39) : 0) * z,
      ty - z * (136 + out(clamp(q * 2)) * 21 + j * 4),
      0,
      z * (1 + 0.3 * bell(0, 0.21, q)),
    );
    g.globalAlpha = 1 - s(0.75, 1.24, q);
    text('−' + (id === 5 ? 47 : units[id][3]), 0, 0, 26, '#fff2ba', 'center', 900, 4);
    end();
  }
  end();
}

// 同一串音效事件同时供浏览器与离线视频使用。无外部采样。
const sampleRate = 24000;
function soundtrack(id, full = true) {
  const F = fireTime(id),
    M = units[id][4],
    audio = new Float32Array(Math.ceil(sampleRate * units[id][5]));
  let seed = 1891 + id;
  function synth(time, dur, f0, f1, amp, noise = 0, cut = 0.36, decay = 4, rise = 0.007) {
    let v = 0,
      phase = 0;
    for (let k = 0; k < dur * sampleRate; k++) {
      const p = k / (dur * sampleRate),
        a = clamp(k / (sampleRate * rise)) * Math.exp(-decay * p) * min(1, (1 - p) * 10);
      seed = (seed * 16807) % 2147483647;
      v += cut * ((2 * seed) / 2147483647 - 1 - v);
      phase += (TAU * mix(f0, f1, 1 - (1 - p) ** 3)) / sampleRate;
      const i = k + round(time * sampleRate);
      if (i < audio.length) audio[i] += a * amp * (sin(phase) * (1 - noise) + v * noise * 2);
    }
  }
  function thud(t, h = 1) {
    synth(t, 0.2, 157, 56, 0.28 * h, 0.31, 0.21);
    synth(t, 0.078, 740, 308, 0.105 * h, 0.8, 0.68);
  }
  function ring(t, level) {
    for (const f of [704, 1059, 2093, 3113]) synth(t, 0.53, f * 1.02, f, 0.093 * level, 0.08, 0.45, 5, 0.001);
  }
  function boom(t, vol) {
    synth(t, 0.85, 112, 29, 0.78 * vol, 0.25, 0.16, 4, 0.003);
    synth(t, 0.47, 240, 58, vol * 0.9, 0.89, 0.67, 6, 0.001);
    synth(t + 0.038, 1.36, 97, 31, vol * 1.17, 0.94, 0.06, 3, 0.04);
    for (let j = 0; j < 11; j++)
      synth(t + 0.1 + rnd(j) * 0.68, 0.12, 700 + rnd(j) * 1051, 210, 0.079 * vol, 0.58, 0.7);
  }
  if (full) {
    if (id === 0) for (let i = 0; i < 4; i++) thud(0.23 + i * 0.23, 0.57 + i * 0.046);
    if (id === 1) {
      hoofContacts().forEach(({ time }, i) => thud(time, 0.6 + i * 0.06));
      synth(0.41, 0.65, 270, 71, 0.32, 0.93, 0.23, 1.4, 0.49);
      for (const leg of horseLegs) {
        if (leg.catchAt) thud(M + leg.catchAt, 0.34);
        thud(M + leg.reset[1], leg.front > 0 ? 0.48 : 0.29);
      }
    }
    if (id === 2) {
      synth(0.3, 0.97, 124, 380, 0.14, 0.6, 0.08, 0.83, 0.48);
      synth(F, 0.27, 610, 99, 0.41, 0.19, 0.73);
      synth(F, 0.08, 1700, 420, 0.17, 0.78, 0.77);
    }
    if (id >= 3) {
      synth(0.05, 0.87, 62, 85, 0.22, 0.48, 0.053, 1, 0.16);
      for (let i = 0; i < 6; i++) thud(0.12 + i * 0.089, 0.27);
      if (id === 4) {
        synth(0.24, 0.95, 110, 253, 0.083, 0.31, 0.13, 0.47, 0.16);
        thud(1.17, 0.68);
      } else if (id === 5) synth(0.52, 0.64, 154, 310, 0.064, 0.2, 0.15, 0.4, 0.14);
    }
    for (const m of marks(id)) {
      let t = F + m - M;
      if (id < 3) synth(t - 0.097, id === 2 ? 0.48 : 0.264, 640, 180, 0.33, 0.92, 0.4, 1.2, 0.105);
      else if (id === 5) synth(t - 0.08, 0.93, 298, 71, 1.02, 0.9, 0.14, 2.8, 0.09);
      else boom(t, 0.69);
      if (id === 3 || id === 5) synth(m - 0.45, 0.45, 920, 285, 0.15, 0.26, 0.1, 0.14, 0.39);
      if (id < 3) {
        thud(m, 1.52);
        ring(m, id === 0 ? 1 : id === 1 ? 0.63 : 0.32);
      } else boom(m, id === 5 ? 0.86 : 1);
    }
  } else thud(M);
  for (let i = 0; i < audio.length; i++) audio[i] = Math.tanh(audio[i] * 1.2) * 0.71;
  return audio;
}

const svg = (path) =>
  '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="' +
  path +
  '"/></svg>';
const revised = [1, 2, 4];
let trio = true;
const sounds = new Map();
let audioCtx, source;
function stopSound() {
  if (source) {
    source.stop();
    source = null;
  }
}
function syncSound() {
  stopSound();
  if (!sound || !playing || !audioCtx || document.hidden) return;
  const key = idx + ':' + detail;
  if (!sounds.has(key)) {
    const samples = soundtrack(idx, detail),
      b = audioCtx.createBuffer(1, samples.length, sampleRate);
    b.copyToChannel(samples, 0);
    sounds.set(key, b);
  }
  source = audioCtx.createBufferSource();
  source.buffer = sounds.get(key);
  source.playbackRate.value = speed;
  source.connect(audioCtx.destination);
  source.start(0, clock);
}
function resize() {
  const rect = screenCanvas.getBoundingClientRect();
  W = rect.width < 700 ? 920 : 1440;
  H = round((W * rect.height) / max(1, rect.width));
  dpr = min(2, devicePixelRatio, 2020 / max(rect.width, rect.height));
  scale = (dpr * rect.width) / W;
  screenCanvas.width = round(W * scale);
  screenCanvas.height = round(H * scale);
  ratio = 0.53;
  oy = H * (W < 1000 ? 0.536 : 0.6);
  half = wide ? min(W / (flat ? 22 : 33), H / (flat ? 23 : 19)) : min(W / (W < 1000 ? 13.65 : 16), H / 6.85);
  if (wide) oy = H * 0.53;
  terrain();
  draw();
}
function draw() {
  init(screenCtx);
  g.setTransform(scale, 0, 0, scale, 0, 0);
  g.fillStyle = '#243a3e';
  g.fillRect(0, 0, W, H);
  scene(idx, clock);
  const [name, move, era, , , duration] = units[idx];
  const labelZ = min(1.03, H / 370) * (W < 1000 ? 1.26 : 1);
  save(0, 0, 0, labelZ);
  const tint = g.createRadialGradient(20, 25, 6, 20, 25, 452);
  tint.addColorStop(0, '#0e1e2adc');
  tint.addColorStop(0.65, '#10212a6e');
  tint.addColorStop(1, '#08172100');
  box(0, 0, 490, 500, tint);
  box(29, 33, 4, 75, '#ffd994', 1);
  text('0' + (idx + 1) + '   /   06     ' + era, 53, 44, 17, '#ffe1a5');
  text(name, 51, 86, 38, '#fffaec', 'left', 800, 2);
  text(move, 68 + name.length * 38, 89, 23, '#fff0c7', 'left', 500, 2);
  end();
  if (!playing) {
    save(W / 2, H * 0.88, 0, labelZ);
    box(-75, -21, 150, 42, '#0c1e27c9', 22);
    text('已暂停', 0, 0, 18, white, 'center');
    end();
  }
  $('seek').value = round((clock / duration) * 1000);
  $('seek').style.setProperty('--pos', (clock / duration) * 100 + '%');
  $('timer').textContent = clock.toFixed(1) + ' / ' + duration.toFixed(1) + ' s';
}
function press(id, on) {
  $(id).setAttribute('aria-pressed', String(on));
}
function ui() {
  for (let i = 0; i < 6; i++) press('u' + i, i === idx);
  press('iso', !flat);
  press('flat', flat);
  press('full', detail);
  press('simple', !detail);
  $('play').innerHTML = svg(playing ? 'M8 5h2v14H8z M14 5h2v14h-2z' : 'M7 4l12 8-12 8z');
  $('play').setAttribute('aria-label', playing ? '暂停' : '播放');
  $('replay').innerHTML = svg('M4 4v6h6 M4 10a8 8 0 1 1 1 7') + '<span>重播</span>';
  $('mode').innerHTML =
    svg('M16 3l4 4-4 4M20 7H7a4 4 0 0 0-4 4 M8 21l-4-4 4-4M4 17h13a4 4 0 0 0 4-4') +
    (trio ? '三兵轮播' : cycle ? '六兵轮播' : '单兵循环');
  $('speed').textContent = speed + '×';
  $('zoom').innerHTML =
    svg(wide ? 'M8 4v4H4m16 0h-4V4m0 16v-4h4M4 16h4v4' : 'M4 9V4h5M15 4h5v5m0 6v5h-5M9 20H4v-5') +
    '<span>' +
    (wide ? '特写' : '全图') +
    '</span>';
  $('sound').innerHTML = svg(
    'M3 9h4l5-5v16l-5-5H3z ' + (sound ? 'M16 8q4 4 0 8m3-11q7 7 0 14' : 'M16 9l6 6m0-6-6 6'),
  );
  $('sound').title = (sound ? '关闭' : '开启') + '音效 (M)';
  press('sound', sound);
  press('zoom', wide);
}
function choose(i) {
  then = performance.now();
  idx = (i + 6) % 6;
  if (!revised.includes(idx)) trio = false;
  clock = 0;
  playing = true;
  ui();
  syncSound();
  draw();
}
function pause() {
  then = performance.now();
  playing = !playing;
  if (clock >= units[idx][5]) clock = 0;
  ui();
  syncSound();
  draw();
}
function view(f, w) {
  flat = f;
  wide = w;
  ui();
  resize();
}
function quality(full) {
  detail = full;
  ui();
  syncSound();
  draw();
}
for (let i = 0; i < 6; i++) {
  const b = document.createElement('button');
  b.id = 'u' + i;
  b.title = units[i][0] + ' (' + (i + 1) + ')';
  b.innerHTML =
    '<canvas width="220" height="164"></canvas><div><b>' +
    units[i][0] +
    '</b><small>' +
    units[i][1] +
    '</small></div><i>' +
    (i + 1) +
    '</i>';
  $('units').appendChild(b);
  b.onclick = () => choose(i);
  init(b.firstChild.getContext('2d'));
  let n = [1.61, 1.13, 1.37, 1.69, 1.39, 1.29][i];
  save([105, 82, 92, 116, 103, 114][i], 151, 0, n);
  actor(i, [0.26, 1.01, 1.1, 0.2, 1.28, 0.68][i], 0, 0, 0);
  end();
}
$('play').onclick = pause;
$('scene').onclick = pause;
$('replay').onclick = () => choose(idx);
$('sound').onclick = () => {
  audioCtx ??= new AudioContext();
  audioCtx.resume();
  sound = !sound;
  ui();
  syncSound();
};
$('mode').onclick = () => {
  if (trio) {
    trio = false;
    cycle = false;
  } else if (!cycle) cycle = true;
  else {
    trio = true;
    if (!revised.includes(idx)) choose(revised[0]);
  }
  ui();
};
$('iso').onclick = () => view(false, wide);
$('flat').onclick = () => view(true, wide);
$('zoom').onclick = () => view(flat, !wide);
$('full').onclick = () => quality(true);
$('simple').onclick = () => quality(false);
$('speed').onclick = () => {
  const a = [1, 1.5, 2, 0.25, 0.5];
  speed = a[(a.indexOf(speed) + 1) % a.length];
  ui();
  syncSound();
};
let dragging = false;
$('seek').onpointerdown = () => {
  dragging = playing;
};
$('seek').oninput = (e) => {
  playing = false;
  stopSound();
  clock = (units[idx][5] * Number(e.target.value)) / 1000;
  ui();
  draw();
};
$('seek').onchange = () => {
  if (dragging) {
    playing = true;
    syncSound();
  }
  dragging = false;
  ui();
  draw();
};
document.addEventListener('keydown', (e) => {
  if (e.altKey || e.ctrlKey || e.metaKey) return;
  if (e.target === $('seek') && e.key.startsWith('Arrow')) return;
  const k = e.key.toLowerCase();
  if (k === ' ' && e.target.tagName === 'BUTTON' && e.target.matches(':focus-visible')) return;
  if (k === ' ') {
    e.preventDefault();
    pause();
  } else if ('123456'.includes(k) && k.length === 1) choose(Number(k) - 1);
  else if (k === 'arrowright' || k === 'arrowleft') choose(idx + (k === 'arrowright' ? 1 : -1));
  else if (k === 'r') choose(idx);
  else if (k === 'm') $('sound').click();
  else if (k === 'f') $('zoom').click();
});
let then = performance.now();
document.addEventListener('visibilitychange', () => {
  then = performance.now();
  syncSound();
});
function animate(now) {
  const dt = clamp((now - then) / 1000, 0, 0.25);
  then = now;
  if (playing && !document.hidden) {
    clock += dt * speed;
    if (clock >= units[idx][5])
      choose(trio ? revised[(revised.indexOf(idx) + 1) % revised.length] : idx + (cycle ? 1 : 0));
    else draw();
  }
  requestAnimationFrame(animate);
}
window.addEventListener('resize', resize);
ui();
resize();
requestAnimationFrame(animate);
