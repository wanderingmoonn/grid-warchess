/** 诸神之门的棋盘原画。身体沿用本体棋子的局部坐标，选择轮廓、缩略图和两种视角共用。 */
import { ASCEND, HEAVEN, PRAYER, SEND, SHRINE, SUMMON, TEMPLE, TREASURY, godType, type PatronKey } from '../core/gods/data.ts';
import type { AngledUnitPaintOpts, TeamClothPalette } from './angled-units.ts';
import { drawGroundShadow, drawHumanLegs, getMat, poly, strokeSeg, type Era1UnitSpec } from './angled-units-era1.ts';
import { breathe } from './idle.ts';

type Canvas = CanvasRenderingContext2D;
type Pigment = [string, string, string];
type Figure = PatronKey | 'prayer' | 'celestial';
const ink = '#382e32';
const gold = '#edba55';
const brass = '#975623';
const gleam = '#fff0af';
const silver = '#d7e8e5';
const jade = '#43b99f';
const black = '#24232d';
const robes: Record<Figure, Pigment> = {
  agni: ['#ffd154', '#df4b1f', '#842529'],
  odin: ['#dfe4dc', '#486081', '#293347'],
  medicine: ['#ffcf5c', '#c5722c', '#813e2a'],
  eris: ['#ec89b2', '#9e3069', '#391d4d'],
  forge: ['#f0ae65', '#a6562f', '#513638'],
  nephthys: ['#eff7db', '#3c998d', '#173452'],
  houtu: ['#cfe687', '#44885d', '#275352'],
  anubis: ['#63c3c1', '#294c68', '#191f34'],
  mirror: ['#e7b755', '#426673', '#201c2f'],
  proserpina: ['#f56577', '#882546', '#422441'],
  yomi: ['#cebded', '#9262aa', '#32264b'],
  vishnu: ['#ffda60', '#de883b', '#88432d'],
  nuada: ['#bde6cf', '#387676', '#244257'],
  prayer: ['#ffffeb', '#d7cfc0', '#a18b75'],
  celestial: ['#eeffff', '#889ea8', '#47576d'],
};

function studio(c: Canvas) {
  const part = (tone: string, ...xy: number[]) => {
    const pts: [number, number][] = [];
    for (let i = 0; i < xy.length; i += 2) pts.push([xy[i], xy[i + 1]]);
    poly(c, pts, tone, ink, 0.53);
  };
  const line = (tone: string, width: number, x: number, y: number, a: number, b: number) =>
    strokeSeg(c, x, y, a, b, tone, width);
  const disk = (x: number, y: number, rx: number, ry: number, fill: string, stroke = ink, width = 0.55) => {
    c.beginPath();
    c.ellipse(x, y, rx, ry, 0, 0, 2 * Math.PI);
    if (fill) { c.fillStyle = fill; c.fill(); }
    if (stroke) { c.strokeStyle = stroke; c.lineWidth = width; c.stroke(); }
  };
  const gem = (x: number, y: number, size: number, fill: string) => {
    part(fill, x, y - size, x + size * .7, y, x, y + size, x - size * .7, y);
    line(gleam, .48, x - size * .4, y, x, y - size * .7);
  };
  const staff = (x: number, y: number, shade = brass) => {
    line(ink, 1.55, 6.4, -.6, x, y);
    line(shade, .8, 6.35, -.7, x - .1, y);
    line(gold, 1.6, x, y + 1.7, x, y + 2.6);
  };
  const flame = (x: number, y: number) => {
    c.save(); c.translate(x, y);
    part('#ea4b1c', -1, 0, -3, -2, -2, -6, -1, -4, .5, -9, 2.1, -4, 3.2, -5, 2.8, -1, 1, 0);
    part('#ffbe30', -1.6, -1, -.4, -5.8, .4, -3.4, 1.4, -4, 1.6, -.8, 0, .1);
    disk(0, -1.2, .9, 1.1, gleam, '');
    c.restore();
  };
  return { part, line, disk, gem, staff, flame };
}
type Studio = ReturnType<typeof studio>;

/** 背景大轮廓优先，翅膀、日轮、炉火与羽冠的外缘比脸更易在缩图里辨认。 */
function mantle(c: Canvas, art: Studio, key: Figure, colors: Pigment, p: TeamClothPalette) {
  const { part, disk, line, flame } = art;
  const [lit, mid, dark] = colors;
  if (key === 'nephthys') {
    for (const dx of [-1, 1]) {
      c.save(); c.scale(dx, 1);
      part('#183f5d', 2, -10, 5, -17, 11, -20, 14, -24, 13, -15, 10, -9, 7, -6);
      for (let i = 0; i < 5; i++) {
        const x = 13.8 - i, y = -23 + 3.25 * i;
        part(i % 2 ? gold : jade, 4, -12, x, y, x - .6, y + 3, 5, -10);
      }
      line(gleam, .7, 5, -15, 11, -19);
      c.restore();
    }
  } else if (key === 'mirror') {
    for (let i = -4; i <= 4; i++) {
      c.save(); c.translate(-.4, -17.4); c.rotate(i * .3);
      part(i % 2 ? jade : '#2f6c7e', -1.4, -4, -1.8, -9.8, 0, -12, 1.7, -10, 1.2, -4);
      line(gold, .6, 0, -6, 0, -10);
      c.restore();
    }
  } else if (key === 'agni') {
    for (const [x, y] of [[-7, -9], [-5, -15], [0, -21], [5, -14]]) flame(x, y);
  } else if (key === 'medicine' || key === 'vishnu' || key === 'houtu') {
    disk(-.8, -17.3, 9.3, 9.4, key === 'houtu' ? '#81ad77' : '#f5c559', brass, .9);
    disk(-.8, -17.3, 8, 8.2, '', gleam, .75);
    disk(-.8, -17.3, 6.4, 6.6, key === 'medicine' ? '#f3e289' : dark, brass);
  } else if (key === 'eris' || key === 'yomi') {
    part(dark, -2, -20, -8, -17, -6, -15, -13, -12, -9, -10, -12, -5, -6, -6, -7, -2, 2, -9);
    line(lit, .7, -5, -14, -10, -12);
    line(mid, 1.1, -4, -11, -8, -7);
  }
  part(p.shade, -3, -15, -7, -13, -10, -4, -5, -1.8, .7, -4, 2, -11);
  part(p.mid, -4.1, -14.8, -7, -12, -9.8, -4.6, -6, -4, -3, -8);
  line(p.lit, 1, -6.7, -12.1, -8.2, -6.4);
  if (key === 'vishnu') {
    line(ink, 3.4, -3, -12, -8, -17); line('#527bc7', 2.2, -3, -12, -8, -17);
    disk(-9, -19, 2.8, 3, '', brass, 1.65);
    disk(-9, -19, 2.8, 3, '', gold, 1);
    line(ink, 3.3, 3, -12, 8, -18); line('#6893dd', 2.1, 3, -12, 8, -18);
    part(silver, 7, -18, 6.2, -22, 8, -23.5, 10, -22.5, 10.2, -20);
  }
}

function headdress(c: Canvas, art: Studio, key: Figure, colors: Pigment, p: TeamClothPalette) {
  const { part, disk, line, gem } = art;
  const [lit, mid, dark] = colors;
  if (key === 'anubis') {
    part(black, -5, -26.4, -1.6, -22.4, 1.5, -22, 3.6, -28, 4, -21, 4.5, -19, 8, -18,
      7.4, -16.4, 2, -15.9, 1, -13, -4, -15, -4.1, -21);
    line('#b58577', .85, -3.8, -24, -2.4, -21.3);
    line('#49678a', 1, -3.3, -18.3, -2.8, -15.7);
    line(gold, .9, 1, -19.2, 2.6, -19.5);
    line(black, 1.4, 7, -18, 7.8, -18);
    for (let i = 0; i < 3; i++) line(i === 1 ? jade : gold, .85, -3.7, -15 + i, 2, -14 + i);
    return;
  }
  const pale = key === 'yomi' || key === 'eris' || key === 'proserpina';
  const skin = key === 'vishnu' || key === 'medicine' ? '#78a7ce' : key === 'mirror' ? '#98674d'
    : pale ? '#f6d8c1' : key === 'agni' || key === 'forge' ? '#cb7848' : '#e3a976';
  const hair = key === 'odin' ? silver : key === 'agni' ? '#9b2915' : key === 'prayer' ? '#8c7c68' : black;
  const helm = key === 'nuada' || key === 'celestial';
  const beard = key === 'odin' || key === 'forge' || key === 'agni';
  const long = pale || key === 'houtu' || key === 'nephthys';
  disk(-.35, -18.8, 4.6, 4.7, hair);
  if (long) part(hair, -3.8, -20, 3.8, -20, 5, -11, 1.4, -13.8, -5.5, -11.1);
  part(skin, -2.9, -20, 3.5, -20.8, 3.8, -18, 4.5, -17.3, 3.5, -17, 3, -15, .6, -14, -2, -15.1, -3, -18);
  line(hair, .62, .3, -18.3, 1.5, -18.1);
  line(hair, .59, 3.1, -18.35, 3.7, -18.5);
  line('#874732', .48, 1.2, -15.8, 2.4, -15.9);
  disk(-2.55, -16, .7, 1.1, gold, brass, .4);
  if (beard) {
    part(hair, -3.1, -17.5, -.4, -16.2, 1.9, -16.9, 3.9, -15.9, 3.6, -13, 1, key === 'odin' ? -9 : -11,
      -.1, -12.1, -2.2, -12.3);
    line(key === 'odin' ? '#9aadc0' : mid, .62, .3, -15.2, 1.2, -12);
  }
  if (key === 'odin') {
    line(ink, .8, -2.6, -20, 2, -17.8);
    disk(.5, -18.3, 1.1, .92, black);
    part(dark, -5.3, -20.3, -5, -23, -10.3, -24.3, -3, -26.9, 1.1, -26, 4.8, -21);
    part('#435170', -8.1, -20, -2.2, -23.4, 4.3, -22.2, 7.8, -20.4, -.5, -19);
    line(gold, .78, -4, -22.2, 3, -22.7);
    gem(.1, -20.8, 1.3, jade);
  } else if (key === 'medicine') {
    disk(.1, -23.7, 1.95, 2.2, '#283a5d');
    disk(1.5, -19.6, .57, .57, gleam, '');
    for (let i = -2; i <= 1; i++) disk(i * 1.55, -21.2, 1, .95, '#28496d');
  } else if (key === 'nephthys') {
    part(gold, -4.6, -20.2, -5.3, -22.5, 4, -22.5, 4.5, -20.5);
    part(jade, -2.5, -22.5, -2.5, -26, 2.2, -26, 2.2, -22.5);
    part(gold, -2, -26, -4.2, -28.3, 4, -28.3, 2, -26);
    gem(.5, -21.6, 1.6, '#ab3831');
  } else if (key === 'forge') {
    part('#65504b', -4.8, -21, -4.2, -24, 2.8, -24.9, 4.1, -21.1);
    line(brass, 1.75, -4.1, -21, 4, -21.4);
    for (const x of [-.2, 2.8]) disk(x, -20.8, 1.42, 1.2, gold, ink, .6);
  } else if (key === 'yomi') {
    for (const x of [-3, 2]) part('#f4ead9', x - 1, -21.3, x - 2.3, -26, x + 1.6, -21.4);
    part('#f5efe6', -3, -21.6, .6, -24, 3.3, -21.6, .2, -18.9);
    line('#ae3034', .65, -.2, -17.3, 1, -16.8);
  } else if (key === 'prayer') {
    part(lit, -5, -14, -5.2, -21, -1, -24.8, 3, -23.3, 4.8, -20, -.5, -20, -2.4, -17.2, -2, -14.4);
    line(gold, .8, -2.6, -17.3, -.7, -20.4);
  } else if (helm) {
    part(p.lit, -3.3, -21.2, -4, -25.5, -9, -25, -6.9, -27.2, -2.9, -27.7, -.3, -26.1, 1, -21);
    part(silver, -5, -17, -4.6, -22.5, -.8, -24.9, 3.6, -23, 4.8, -20.4, 1.9, -20.3, 1.5, -17, .5, -19.9, -2.3, -19, -3, -15);
    part('#64839a', -4.2, -18.1, -3.4, -22.2, -1.1, -23.8, -.6, -20);
    if (key === 'nuada') part(silver, -2, -19, -7.6, -21.9, -10.3, -26.2, -4.6, -23.9);
    line(gold, .8, -3.3, -20.2, 3.9, -21);
  } else if (key === 'mirror') {
    part(gold, -4.6, -21.7, 4.7, -22.6, 4.4, -19.9, -4.1, -19.2);
    line(black, 1.49, -2.1, -17.9, 3.8, -18.4);
    line(gleam, .61, -1.3, -16.3, 3, -16.6);
    gem(.4, -21, 1.6, jade);
  } else if (key === 'proserpina') {
    for (let i = -2; i <= 2; i++) {
      c.save(); c.translate(i * 1.95, -23.2 + .47 * i * i); c.rotate(.32 * i);
      part('#92bb6c', -1, .9, -1.8, -3.1, .9, -.3);
      disk(.2, -.1, 1.4, 1.4, lit); disk(.6, -.45, .65, .55, '#fcdfa1', '');
      c.restore();
    }
  } else {
    const crown = key === 'eris' ? '#d794be' : gold;
    part(crown, -4.1, -19.8, -6, -25.1, -2, -22.5, .2, -28.6, 2.9, -22.8, 5.5, -25, 4.4, -20.8);
    line(gleam, .7, -3.2, -21.1, 3.7, -21.8);
    gem(.5, -22.6, 2, key === 'houtu' ? jade : mid);
    if (key === 'houtu') line(gold, 1, -6.7, -23, 6.5, -23.9);
  }
}

/** 手持物。火焰和宝珠都放在棋子轮廓内，避免影响相邻格点选。 */
function symbol(art: Studio, key: Figure, p: TeamClothPalette) {
  const { part, line, disk, gem, staff, flame } = art;
  switch (key) {
    case 'agni':
      flame(8, -13); flame(-6, -11);
      break;
    case 'odin':
    case 'celestial':
      staff(9.2, -23.9);
      part(silver, 8.1, -24.2, 10, -29.7, 10.4, -24, 9, -22.4);
      line('#567481', .55, 9, -22.7, 9.85, -27.5);
      part(p.lit, 9.1, -21.5, 4.8, -22.2, 7, -20.4, 5.4, -19.3, 9, -20);
      if (key === 'odin') {
        part(black, -5, -11, -8.3, -12.7, -11.4, -18.3, -8.5, -17, -7, -18.6, -5.2, -18.4,
          -3.8, -17.1, -5, -16.6);
        disk(-6, -17.4, .5, .5, gleam, '');
      } else {
        part('#607d91', -8.4, -13.6, -3.7, -12.3, -3.4, -6.5, -6.6, -3.8, -9, -6.1);
        gem(-6, -9, 2.8, gold);
      }
      break;
    case 'medicine':
      disk(2, -8.6, 4.2, 2.4, '#28345d');
      disk(2, -9.8, 4.25, 1.3, '#526795', brass, .73);
      line(gold, .8, .3, -8.1, 3.5, -8.1);
      part('#b3d47d', 2, -10, .3, -12.5, 3, -11.7, 5.4, -13.5, 4, -10.5);
      break;
    case 'eris':
      disk(8.2, -16, 3.3, 3.1, brass);
      disk(7.8, -16.6, 2.8, 2.6, '#ffcc3e', '');
      disk(7, -17.5, .8, .7, gleam, '');
      part('#98b86d', 8, -18.9, 8.9, -21.3, 11, -21.4, 10.1, -19.4);
      break;
    case 'forge':
      staff(10.1, -19.8);
      part('#54606c', 6.4, -22.3, 14.4, -20.6, 13.4, -15.3, 5.3, -17.4);
      part(silver, 5.9, -23, 8.9, -22.3, 7.5, -16.3, 4.6, -17);
      line(gold, 1, 10.3, -21.2, 9.5, -16.9);
      line('#ff8434', .8, 11.1, -18.7, 13.2, -18.2);
      break;
    case 'nephthys':
    case 'anubis':
      if (key === 'anubis') {
        staff(9.9, -22.3, gold);
        part(gold, 8.2, -22, 8.5, -24.6, 6.8, -25.3, 10.3, -26.4, 12.3, -23.3, 10.1, -22.2);
      }
      line(ink, 2.1, -6.8, -11.6, -6.4, -4.5);
      line(gold, 1.17, -6.8, -11.6, -6.4, -4.5);
      disk(-6.8, -11.9, 1.6, 2.1, '', brass, 1.5);
      disk(-6.8, -11.9, 1.6, 2.1, '', gleam, .9);
      line(gold, 1.25, -9, -9, -4.4, -9.4);
      break;
    case 'houtu':
      staff(8.9, -17.4, '#695030');
      part('#85b652', 8.3, -16, 4.9, -17, 4.6, -20, 7.1, -19.4);
      part('#53a778', 9, -15.9, 9.1, -19, 12.6, -21, 12, -17.5);
      gem(8.9, -20.6, 2.8, jade);
      break;
    case 'mirror':
      disk(5.7, -11, 5.6, 5.6, gold);
      disk(5.7, -11, 4.4, 4.5, '#1b1f35');
      part('#515475', 2.2, -10.9, 5.1, -14.3, 8.4, -14, 3.5, -9);
      line(silver, .7, 8.3, -9.4, 7.1, -8.2);
      line('#aca6bd', 1.6, 8.4, -15.5, 11.8, -17.4);
      line('#aca6bd', 1.35, 11.8, -17.4, 10.7, -19.4);
      break;
    case 'proserpina':
      staff(9.8, -20.3, '#9f7441');
      part(silver, 10.2, -21.1, 13.5, -19.1, 14, -16.4, 12.7, -14.6, 12, -17.7, 9.2, -19.3);
      disk(-5, -10.5, 2.6, 2.75, '#b1244b');
      gem(-5, -13.2, 1.6, '#d37645');
      line('#ffa29e', .65, -6.5, -11, -6.1, -11.6);
      break;
    case 'yomi':
      for (let i = 0; i < 3; i++) part('#dcd8e6', 6.2 + i, -11, 11.6 + i, -15.6 + i, 9 + i, -10 + i);
      disk(-8.5, -5, 1.7, 2.4, '#9bcfd5', '#7976aa');
      gem(-8.9, -5.5, 1.1, gleam);
      break;
    case 'vishnu':
      staff(8, -10, gold); disk(8, -11.6, 2.6, 3.1, gold);
      line(gleam, 1, 7, -12.7, 7.6, -10.8);
      for (let i = -1; i < 2; i++) gem(-6.5 + 1.6 * i, -11.7 + Math.abs(i), 2, '#ff97b8');
      break;
    case 'nuada':
      part(silver, 6.4, -11, 9.6, -23.6, 12.1, -25.4, 12.1, -22.2, 8.4, -10.7);
      line('#608092', .62, 7.6, -11.5, 11.4, -23.3);
      line(brass, 1.9, 4.6, -12.2, 10.6, -10.4);
      line(gold, 1, 4.5, -12.4, 10.5, -10.6);
      part(silver, 4.5, -7.6, 6, -11.2, 8.2, -10.3, 6.9, -6.9);
      for (let i = 0; i < 3; i++) line('#465a6a', .48, 5.7 + i * .25, -8.3 - i * .72, 7.5 + i * .23, -7.8 - i * .72);
      break;
    case 'prayer':
      staff(7.8, -17.2);
      disk(7.9, -19, 2.7, 3.2, '', brass, 1.5);
      disk(7.9, -19, 2.7, 3.2, '', gold, .9);
      gem(8, -19.4, 1.45, jade);
      part('#67412a', -7.4, -13.1, -.6, -11.8, -1, -6.8, -8.4, -8.3);
      line(gleam, 1.05, -7, -12.1, -1.4, -11);
      break;
  }
}

function figure(key: Figure): Era1UnitSpec {
  const foot = key === 'prayer' || key === 'celestial';
  return {
    ringRx: 11.5, ringRy: 4.4, hitTop: foot ? 27 : 31,
    paint(c: Canvas, p: TeamClothPalette, opts: AngledUnitPaintOpts) {
      const art = studio(c);
      const { part, disk, line, gem } = art;
      const colors = robes[key];
      const [lit, mid, dark] = colors;
      const mail = key === 'nuada' || key === 'celestial' || key === 'forge';
      const seated = key === 'medicine';
      c.save();
      c.scale(opts.facing, 1);
      if (foot) {
        drawGroundShadow(c, 0, .2, 7.6, 2.3);
        c.scale(.89, .89);
        drawHumanLegs(c, getMat(opts.dim), 1, false, opts.march?.front);
      } else {
        disk(0, -.6, 8.7, 1.9, '', brass, .78);
        disk(0, -.6, 8.4, 1.65, '', gleam, .48);
        c.translate(0, -.52 * (opts.idle?.breath ?? 0));
      }
      breathe(c, opts.idle, false);
      mantle(c, art, key, colors, p);
      if (seated) {
        for (let i = -3; i <= 3; i++) {
          const x = 2.6 * i;
          part('#e98488', x - 2.25, -4.8, x, -7.2, x + 2.25, -4.8, x * .65, -.9);
        }
      }
      const hem = foot ? -4 : -1.4;
      part(dark, -4.3, -14, 3.1, -14.5, 5.6, -8, 7, hem - 1.5, 2, hem, -7.5, hem - 1.4, -4.2, -8);
      part(mid, -3, -14.6, 3.2, -14.2, 4.4, -8.8, 6.1, hem - 1.6, -1, hem - .7, -1.8, -7);
      part(lit, .1, -13.1, 3.3, -13.1, 3.2, -7, 4.7, hem - 1.5, 1.6, hem - 1.9);
      if (seated) {
        disk(-.2, -5.8, 8, 2.65, mid); line(gold, .83, -5.1, -5.4, 4.3, -6.9);
      }
      if (mail) {
        part('#718795', -4.1, -13.7, 3.4, -14, 3.8, -9.3, .6, -7.6, -3.5, -9.4);
        line(silver, 1.1, -2.8, -12.6, .7, -10.2);
        line(gold, 1.2, -2.8, -7.7, 3.5, -8.5);
      }
      if (key === 'forge') {
        part('#774534', -4.5, -14, 4.2, -13.4, 5, -7, 5.3, -3.6, -5, -3.2, -4.2, -9);
        line(brass, 1.8, -4.3, -7.7, 4.5, -8.1);
        gem(.4, -8.1, 1.45, gold);
      }
      const grip = key === 'vishnu' ? '#78a7ce' : key === 'anubis' ? black : '#e6b286';
      for (const dx of [-1, 1]) {
        c.save(); c.scale(dx, 1);
        part(mail ? silver : mid, 2.6, -14.3, 5, -14.7, 7.6, -10.3, 5.3, -6.9, 3.4, -9);
        line(mail ? gold : lit, .8, 4.4, -13.8, 6.4, -10.6);
        if (seated) line(grip, 2.1, 5.7, -8, 2, -8.6);
        else if (key === 'eris' && dx === 1) {
          line(ink, 3.3, 5.8, -8.6, 7.8, -12.5);
          line(lit, 2.2, 5.8, -8.6, 7.8, -12.5);
          disk(8, -12.2, 2, .8, grip);
        } else disk(key === 'forge' ? 7.7 : 6.9, -10, 1.42, 1.48, grip);
        c.restore();
      }
      // 与本体一致，披风及绶带同时使用阵营色。正俯视时仍能看见。
      part(p.mid, -5, -13.9, -2.8, -15.1, 3.9, -8.5, 2.2, -7.2);
      line(p.lit, 1.1, -4.3, -13.6, 1.9, -8);
      gem(-2.9, -12.3, 1.6, gold);
      headdress(c, art, key, colors, p);
      symbol(art, key, p);
      c.restore();
    },
  };
}

function structure(id: string): Era1UnitSpec {
  return {
    ringRx: 12.4, ringRy: 5.2, hitTop: id === TREASURY ? 22 : 29,
    paint(c, p) {
      const { part, line, disk, gem, flame } = studio(c);
      const stone = '#b4a895', face = '#e2d2b1', shadow = '#847664', marble = '#fff0ce';
      function base(y: number, w: number, h: number, a = face, b = shadow, top = stone) {
        const d = w * .34;
        part(b, -w, y, 0, y + d, w, y, w, y - h, -w, y - h);
        part(a, -w, y, 0, y + d, 0, y + d - h, -w, y - h);
        part(top, -w, y - h, 0, y - h - d, w, y - h, 0, y - h + d);
        line(marble, .56, -w + .3, y - h, .1, y - h + d);
      }
      function pillar(x: number, y: number, h: number) {
        part(face, x - 1.5, y, x + 1.5, y, x + 1.5, y - h, x - 1.5, y - h);
        line(shadow, 1.1, x + .8, y - .4, x + .8, y - h + .2);
        line(marble, .6, x - .85, y - 1, x - .85, y - h + .3);
        for (const yy of [y - .6, y - h]) {
          line(ink, 2.2, x - 1.65, yy, x + 1.65, yy);
          line(gold, 1.2, x - 1.65, yy, x + 1.65, yy);
        }
      }
      c.save();
      drawGroundShadow(c, 0, -.3, 12, 4.6);
      base(-1, 12.2, 2.5);
      base(-3.5, 10.4, 1.8, p.lit, p.shade);
      if (id === SUMMON || id === SEND) {
        const summon = id === SUMMON;
        const color = summon ? jade : '#eb815c';
        disk(0, -15.2, 8.55, 10, summon ? '#174a4e' : '#582b41', brass, 2);
        disk(0, -15.2, 8.55, 10, '', gold, 1.2);
        disk(0, -15.2, 6.7, 8, '', color, 1.1);
        for (const side of [-1, 1]) {
          pillar(9.3 * side, -4, 10);
          flame(9.3 * side, -15.2);
        }
        c.save(); c.translate(0, -15); c.scale(1, summon ? 1 : -1);
        part(color, -2, -5.6, 2, -5.6, 2, .1, 5.2, .1, 0, 6.1, -5.2, .1, -2, .1);
        line(gleam, .87, -.6, -4.5, -.6, 3.3);
        c.restore();
        gem(0, -25.1, 2.25, color);
      } else if (id === ASCEND) {
        for (let i = 0; i < 4; i++) base(-5.3 - i * 3.1, 9.2 - i * 1.55, 3.15);
        for (let i = 0; i < 7; i++) {
          const x = .8 * i, y = -2.7 - i * 2.1;
          part(p.mid, x - 3, y, x + 1, y - 1.5, x - .2, y - 3.7, x - 4.2, y - 2.25);
          line(gold, .62, x - 3, y, x + 1, y - 1.5);
        }
        disk(0, -21.1, 7.2, 2.3, '', brass, 1.8);
        disk(0, -21.1, 7.2, 2.3, '', gleam, .92);
        gem(0, -22.7, 5.6, '#ad7ec7');
      } else if (id === TEMPLE) {
        base(-5.5, 9.6, 10.7, '#998872', '#5d5151', face);
        part(black, -5.5, -3.7, -1.6, -2.6, -1.6, -11.6, -5.5, -12.9);
        for (const x of [-9.3, -4.9, .1, 5, 9.4]) pillar(x, -2.4 - Math.abs(x) * .32, 10.8);
        base(-16.15, 12.45, 1.7, brass, shadow);
        part(p.mid, -12.7, -17.7, -4.9, -25, 7, -25.2, 12.9, -17.7, -.2, -13.2);
        part(p.shade, -4.9, -25, 7, -25.2, 13, -17.7, 0, -13.4);
        part(p.lit, -12.9, -17.6, -4.9, -25, 0, -13.35);
        line(gold, 1.3, -4.9, -25, 6.9, -25);
        line(gold, .98, -12.5, -17.4, .2, -13.2);
        gem(-5.4, -19.1, 2.37, gleam);
      } else if (id === TREASURY) {
        base(-5.3, 10.4, 5.5, p.mid, p.shade, brass);
        base(-10.6, 11, 1.9, gold, brass, '#6a4a30');
        for (const [x, y, n] of [[0, -14, 4], [-6, -12.6, 4], [6, -12.6, 3], [0, -10.8, 3]]) {
          for (let i = 0; i < n; i++) {
            const a = x === 6 ? silver : gold;
            disk(x, y - i * 1.58, 3.38, 1.46, a, brass, .7);
            line(gleam, .75, x - 1.7, y - i * 1.58 - .45, x, y - i * 1.58 - .65);
          }
        }
        gem(0, -6.8, 2.55, gleam);
      } else {
        base(-5.3, 6, 4.2);
        part(stone, -5.3, -8.9, -3.8, -17.6, -5.6, -19.1, -1.6, -21.2, 3, -20, 5.3, -9.1, 0, -7.5);
        part(marble, -4.2, -9.8, -3, -16.8, 0, -18.3, -.6, -8.4);
        disk(-.7, -21.7, 3.5, 4.1, face);
        part(stone, -4.2, -22.1, -3.6, -25.5, -.7, -27, 3.5, -24.8, 3.5, -22.8);
        line(shadow, .8, .1, -21.5, 1.6, -21.7);
        part(face, -5.6, -18.4, -3.3, -18, -.5, -14.6, 3.9, -16, 4.7, -14, -.3, -12.1, -5.4, -15.3);
        line(brass, 1.5, 6.6, -8, 6.6, -22);
        gem(6.6, -22.3, 3, gold);
      }
      c.restore();
    },
  };
}

export const GATE_UNIT_SPECS: Readonly<Record<string, Era1UnitSpec>> = {
  ...Object.fromEntries((Object.keys(robes) as Figure[]).map(key => [
    key === 'prayer' ? PRAYER : key === 'celestial' ? HEAVEN : godType(key), figure(key),
  ])),
  ...Object.fromEntries([SHRINE, TEMPLE, SUMMON, SEND, TREASURY, ASCEND].map(id => [id, structure(id)])),
};

/** 登神保留原兵棋子。光环高度随原画变化，无需替换贴图和战斗动画。 */
export function paintAscension(c: Canvas, top: number) {
  const { disk, gem } = studio(c);
  const y = -Math.min(27, top - 3.6);
  disk(0, y, 8.5, 2.2, '', brass, 1.75);
  disk(0, y, 8.5, 2.2, '', gleam, .91);
  gem(-7.5, y - .4, 1.8, gold);
  gem(7.5, y - .4, 1.8, gold);
}
