import { breathe, type IdlePose } from './idle.ts';
import { hasGroundProjection, paintReaction, reactRank, type Reaction } from './combat-reaction.ts';
/**
 * 斜俯视（侧俯视）3D 微缩沙盘兵种美术绘制模块。
 *
 * 美术定位：参考《陷阵之志》（Into the Breach）与《旗帜的传说》的写实微缩战棋质感：
 * - **去 Q 版、去廉价黑粗描边**：采用真实比例（约 4.8 头身）与克制微细轮廓（0.7px 深褐暗边），
 *   内部结构靠西北受光 / 东南背光的 3~4 阶色相偏移块面塑形，与地形地貌及八时代城池无缝融合；
 * - **严格匹配时代与造价层级**：青铜时代「民兵」（25 金）表现为 2 人错落编组的轻装征召乡勇——
 *   无头盔、无护甲、无盾牌、无披风，仅着粗麻短褐、系阵营布巾与斜肩布带、双手持削尖长木矛（麻绳绑原始小铜镞），
 *   为后续戈兵、重步兵、骑士等装备齐全的精锐兵种留出清晰阶梯与剪影辨识空间。
 */

import { walkingLegs, type MarchFrame, type Step } from './march.ts';
import { hand, hinge, type LimbPose } from './combat-joints.ts';
import { combatModel, paintCombatModel, type CombatFrame, type CombatPose } from './combat-art.ts';
import type { PlayerId } from '../core/types.ts';
import { ERA1_UNIT_SPECS } from './angled-units-era1.ts';
import { ERA1_MOD_UNIT_SPECS } from './angled-units-era1-mod.ts';
import { ERA2_UNIT_SPECS } from './angled-units-era2.ts';
import { ERA2_MOD_UNIT_SPECS } from './angled-units-era2-mod.ts';
import { ERA3_UNIT_SPECS } from './angled-units-era3.ts';
import { ERA3_MOD_UNIT_SPECS } from './angled-units-era3-mod.ts';
import { ERA4_UNIT_SPECS } from './angled-units-era4.ts';
import { ERA4_MOD_UNIT_SPECS } from './angled-units-era4-mod.ts';
import { ERA5_UNIT_SPECS } from './angled-units-era5.ts';
import { ERA5_MOD_UNIT_SPECS } from './angled-units-era5-mod.ts';
import { ERA6_UNIT_SPECS } from './angled-units-era6.ts';
import { ERA6_MOD_UNIT_SPECS } from './angled-units-era6-mod.ts';
import { ERA7_UNIT_SPECS } from './angled-units-era7.ts';
import { SPACE_UNIT_SPECS } from './angled-units-space.ts';
import { FANTASY_UNIT_SPECS } from './angled-units-fantasy.ts';
import { NAVAL_UNIT_SPECS } from './angled-units-naval.ts';
import { AIR_UNIT_SPECS } from './angled-units-air.ts';
import { SDEX_MECHA_FRAME_SPECS } from './angled-units-mecha-frames.ts';

export interface AngledUnitPaintOpts {
  typeId: string;
  owner: PlayerId;
  hp: number;
  maxHp: number;
  extraHp?: number;
  selected: boolean;
  target: boolean;
  dim: boolean;
  isMine: boolean;
  spent: boolean;
  moved: boolean;
  airborne: boolean;
  /** 透视缩放系数（近大远小） */
  scale: number;
  /**
   * 动画时钟（秒）。**不给就是 0**——静态渲染、截图、测试都不需要它。
   *
   * 由渲染层每帧传进来，和水面动画同一个时钟（见 angled-board 的
   * `composeCanvasFrame(seconds)`）。目前只有修士 8 级大乘在用（七彩流光），
   * 核心不认识它的含义，只负责透传——和 `unit` 那个字段是同一个原则。
   */
  time?: number;
  combat?: CombatFrame;
  /** 仅攻击主体绘制期间传递的局部关节姿势。 */
  pose?: CombatPose;
  march?: Pick<MarchFrame, 'front' | 'back' | 'bob' | 'tilt' | 'travel'>;
  reaction?: Reaction;
  idle?: IdlePose;
  /** 正俯视的格子边长，给出时将兵模和血条一起居中到格内。 */
  fitToCell?: number;
  /** 局部锚点（格心脚底坐标，已由调用方完成透视投影） */
  x: number;
  y: number;
  /**
   * 「只画主体」（2026-12-18）：不画阵营环、受击角标、血条、可行动圆点。
   * 属性卡头像（`unit-thumb.ts`）用：贴图直接给到框里，不要棋盘那套状态圈。
   */
  bare?: boolean;
  /** 朝向：1 = 面向右前，-1 = 面向左前 */
  facing: 1 | -1;
  /** 时代 7/8 装甲素体当前装配的模块 id 列表 */
  modules?: readonly string[];
  /** 供电不足或过载停机时处于断电状态的模块 id 集合 */
  offlineModules?: ReadonlySet<string>;
  /** 占格边长（默认 1，「塔」等重型平台为 2） */
  footprint?: number;
  /** 雕像：整只单位变黑白（全灰，2026-12-17）。true → 画完套 grayscale(1)。 */
  mono?: boolean;
  /**
   * 这个单位的原始对象，**核心不读、不解释、只透传**。
   *
   * 用途：扩展自己的画笔要读扩展自己的数据（修真读 `custom.rank` 境界、
   * 黑暗动乱读它的族系标记）。核心不必认识这些字段——所以这里给的是
   * `unknown` 而不是展开成一堆具名字段。
   *
   * 为什么不加 `rank?: number`：`types.ts` 的约定写明「只有一个扩展会填的
   * 字段不该在核心类型里开成具名」。装机甲那次就是反例（`Unit.modules`
   * 现在明晃晃躺在核心类型里）。以后再加扩展也不用改这里。
   *
   * 画笔侧用法：`const u = opts.unit as MyExtensionUnit | undefined`。
   */
  unit?: unknown;
}

export interface TeamClothPalette {
  lit: string;
  mid: string;
  shade: string;
  ring: string;
  ringFill: string;
}

export type AngledUnitHitQuad = readonly [
  readonly [number, number],
  readonly [number, number],
  readonly [number, number],
  readonly [number, number],
];

export type AngledUnitPainter = (
  ctx: CanvasRenderingContext2D,
  opts: AngledUnitPaintOpts,
) => AngledUnitHitQuad;

const TEAM_PALETTES: Record<PlayerId, TeamClothPalette> = {
  A: {
    lit: '#c95c4e',
    mid: '#9f3d33',
    shade: '#68231c',
    ring: 'rgba(176, 66, 56, 0.78)',
    ringFill: 'rgba(176, 66, 56, 0.14)',
  },
  B: {
    lit: '#568ec2',
    mid: '#31628f',
    shade: '#1c3c5c',
    ring: 'rgba(49, 98, 143, 0.80)',
    ringFill: 'rgba(49, 98, 143, 0.15)',
  },
  C: {
    lit: '#679c5f',
    mid: '#43733e',
    shade: '#274724',
    ring: 'rgba(67, 115, 62, 0.78)',
    ringFill: 'rgba(67, 115, 62, 0.14)',
  },
  D: {
    lit: '#cfa444',
    mid: '#a17722',
    shade: '#664810',
    ring: 'rgba(161, 119, 34, 0.80)',
    ringFill: 'rgba(161, 119, 34, 0.15)',
  },
  /*
   * 第 5/6 席（2026-12-01）：紫、青。
   *
   * 前四个颜色是红蓝绿黄——6 席时最容易撞的是"红 vs 橙"和"绿 vs 青"，
   * 所以第五个取紫（色相离红蓝都远），第六个取青（明度压得比绿低一档，
   * 缩到一格大小时靠明度也能分开）。
   */
  E: {
    lit: '#927dd0',
    mid: '#6f5aa8',
    shade: '#463569',
    ring: 'rgba(111, 90, 168, 0.80)',
    ringFill: 'rgba(111, 90, 168, 0.15)',
  },
  F: {
    lit: '#4fa8a9',
    mid: '#2f7f80',
    shade: '#1c4d4e',
    ring: 'rgba(47, 127, 128, 0.80)',
    ringFill: 'rgba(47, 127, 128, 0.15)',
  },
};

const DIM_PALETTE: TeamClothPalette = {
  lit: '#9a958b',
  mid: '#78736a',
  shade: '#504c45',
  ring: 'rgba(116, 110, 100, 0.62)',
  ringFill: 'rgba(106, 100, 90, 0.10)',
};

const SUPPORTED_UNIT_ART = new Set<string>(['militia']);
const BUILTIN_UNIT_SPECS = {
  ...ERA1_UNIT_SPECS,
  ...ERA1_MOD_UNIT_SPECS,
  ...ERA2_UNIT_SPECS,
  ...ERA2_MOD_UNIT_SPECS,
  ...ERA3_UNIT_SPECS,
  ...ERA3_MOD_UNIT_SPECS,
  ...ERA4_UNIT_SPECS,
  ...ERA4_MOD_UNIT_SPECS,
  ...ERA5_UNIT_SPECS,
  ...ERA5_MOD_UNIT_SPECS,
  ...ERA6_UNIT_SPECS,
  ...ERA6_MOD_UNIT_SPECS,
  ...ERA7_UNIT_SPECS,
  ...SPACE_UNIT_SPECS,
  ...SDEX_MECHA_FRAME_SPECS,
  ...FANTASY_UNIT_SPECS,
  ...NAVAL_UNIT_SPECS,
  ...AIR_UNIT_SPECS,
};
const customPainters = new Map<string, AngledUnitPainter>();

const customSpecs = new Map<string, AngledUnitArtSpec>();

/**
 * 扩展兵种的尺寸（`ringRx` / `hitTop` 等）。
 *
 * 为什么需要：血条、环、命中框都要这些数，而它们在 `BUILTIN_UNIT_SPECS` 里——
 * 扩展兵种不在那张表，于是只能取默认值（环 9.8、血条 4.4）。
 */
export interface AngledUnitArtSpec {
  ringRx?: number;
  ringRy?: number;
  hitTop?: number;
}

export function getAngledUnitTeamPalette(owner: PlayerId, dim: boolean): TeamClothPalette {
  return dim ? DIM_PALETTE : (TEAM_PALETTES[owner] ?? TEAM_PALETTES.A);
}

export function registerAngledUnitArt(
  typeId: string,
  painter: AngledUnitPainter,
  spec?: AngledUnitArtSpec,
): void {
  customPainters.set(typeId, painter);
  if (spec) customSpecs.set(typeId, spec);
}

/**
 * 全部已注册的美术 id（内置 + 自定义 + 动画），2026-12-17：给「雕像随机美术」的池子用。
 * 过滤（按包/排动画/排建筑）由调用方做。
 */
export function listAngledUnitArtIds(): string[] {
  return [...Object.keys(BUILTIN_UNIT_SPECS), ...customPainters.keys(), ...SUPPORTED_UNIT_ART];
}

export function hasAngledUnitArt(typeId: string): boolean {
  return SUPPORTED_UNIT_ART.has(typeId) || Object.hasOwn(BUILTIN_UNIT_SPECS, typeId) || customPainters.has(typeId);
}

/**
 * 这个具体单位的美术 id（2026-12-18）。
 *
 * 同一个兵种，具体单位可能长得不一样：雕像（`custom['statue:artId']` 随机/沿用死者）、
 * 增殖蜡像（`custom['wax:artId']`）、以及以后任何写 `*:artId` 单位级键的扩展。
 * 规则：
 *   ① 单位级 `*:artId` 键优先（同 `unitArtOf` 的口径）；
 *   ② 否则兵种 `def.artId`（变体/别名复用别的兵种美术）；
 *   ③ 否则变体 id 剥掉壳：`resolveAngledUnitArt(type, def.artId)`——
 *      `rg:militia@…` / `lv:archer@…` 都能剥回 `militia`（老存档的 `#g:` 也兼容）。
 *
 * 渲染层（angled-board）和 ② 的解析要同一份，别各写各的（以前面板只认 `def.short`
 * 兜底汉字卡片，同兵种不同单位在面板上就显示成一模一样的字）。
 */
export function unitArtIdOf(type: string, defArtId?: string, custom?: Record<string, unknown> | null): string {
  if (custom) {
    for (const k of Object.keys(custom)) {
      if (k.endsWith(':artId')) {
        const v = custom[k];
        if (typeof v === 'string' && v.length > 0) return v;
      }
    }
  }
  /*
   * 变体 id（`rg:militia@…` / `lv:archer@…`）剥回原兵种后，再看原兵种
   * 自己的 `artId`（有些兵种的 id 和美术 id 不一样，如 `musou_wind_dragon` → `dragon`）。
   * 没剥出原兵种的（普通 id）才直接走 resolve。
   */
  const stripped = stripVariantPrefix(type);
  if (stripped !== type) {
    const base = stripped;
    if (defArtId) return resolveAngledUnitArt(base, defArtId);
    return base;
  }
  return resolveAngledUnitArt(type, defArtId);
}

/**
 * 剥掉变体前缀（与 `unit-variant.ts` 的 `baseUnitType` 同口径；UI 侧不能 import core 的那个）。
 * `#g:` 是旧写法（装备曾派生兵种），保留兼容老存档/旧回放。
 */
function stripVariantPrefix(type: string): string {
  let t = type;
  for (;;) {
    if (t.startsWith('lv:')) { t = t.slice(3).split('@')[0]!; continue; }
    if (t.startsWith('rg:')) { t = t.slice(3).split('@')[0]!; continue; }
    const g = t.indexOf('#g:');
    if (g > 0) { t = t.slice(0, g); continue; }
    return t;
  }
}

// 旧档可能没有 artId，也可能继承了中间等级 id。优先保留专属画师。
export function resolveAngledUnitArt(type: string, artId?: string): string {
  const id = artId ?? type;
  if (hasAngledUnitArt(id)) return id;
  return id.split('#g:', 1)[0]!.replace(/(?:~[LR]\d+)+$/, '');
}

/**
 * 会自己动的兵种。**由扩展自己声明**，棋盘不认识"谁在动"。
 *
 * 用一个独立的集合而不是给 painter 加返回值：画笔的返回值已经是命中框
 * （`AngledUnitPainter` 返回 Point[]），再塞一个布尔进去会让所有现有画笔都要改。
 * 集合只多一次 `add`，注册时顺手写一行就行。
 *
 * 谁需要它：`angled-board` 的 `hasAnimatedUnits()` —— 场上有会动的兵时，
 * 棋盘不能画完一帧就停，得继续请求下一帧（否则彩虹只闪一下）。
 */
const ANIMATED_ART = new Set<string>();
/**
 * 兵种 → 这个单位此刻在不在动。
 *
 * 为什么要到单位这一级：修士整个兵种都注册成"会动"，但**只有 8 级**才真的
 * 在流七彩，0~7 级完全静止。不细分的话，棋盘会为了一个凡人每帧重画整屏。
 */
const ANIMATED_CHECK = new Map<string, (unit: unknown) => boolean>();

/**
 * 注册一个**会动**的兵种画笔。
 *
 * @param isAnimating 可选：给一个单位，回答它此刻在不在动。
 *                    不给就按这个兵种的所有单位都在动处理（保守，多画几帧）。
 */
export function registerAnimatedUnitArt(
  typeId: string,
  painter: AngledUnitPainter,
  isAnimating?: (unit: unknown) => boolean,
  spec?: AngledUnitArtSpec,
): void {
  customPainters.set(typeId, painter);
  ANIMATED_ART.add(typeId);
  if (isAnimating) ANIMATED_CHECK.set(typeId, isAnimating);
  /* 尺寸也要能带进来——不然会动的兵种环和血条全是默认值（环 9.8 / 血条贴地）。 */
  if (spec) customSpecs.set(typeId, spec);
}

/**
 * 这个兵种的美术会不会动（需要每帧重画）。
 *
 * 注意：**会动的画笔也可能此刻是静止的**（修士只有 8 级才流动，
 * 0~7 级完全静止）。所以这个判断是"保守的一侧"——它回答的是
 * "值不值得每帧画"，不是"这一帧真的变了没有"。
 * 宁可多画几帧，也不要在该动的时候停住。
 */
export function hasAnimatedArt(typeId: string): boolean {
  return ANIMATED_ART.has(typeId);
}

/**
 * 这个**具体的单位**此刻在不在动。
 *
 * 兵种级只是值不值得问，单位级才是答案——修士 0 级是静止的，
 * 不该为了他每帧重画整屏。
 */
export function isUnitAnimating(typeId: string, unit: unknown): boolean {
  const check = ANIMATED_CHECK.get(typeId);
  if (!check) return ANIMATED_ART.has(typeId);
  return check(unit);
}

/*
 * 调试钩子：地址栏加 `?artdebug=1`，然后控制台 `__artProbe()`
 * 会列出「已注册但没画出来的兵种」和「棋盘上有、却没有美术的兵种」。
 *
 * 存在的理由：2026-12-11 接修真美术时，兵在存档里、画布也正常，
 * 但一个都画不出来——分辨不出是"没注册"还是"注册了但渲染跳过"。
 * 这个钩子把那种情况一眼分开。
 */
/*
 * ⚠️ 用 `window.location` 而不是裸 `location`。
 *
 * 裸 `location` 依赖 globalThis 上有一份——浏览器里有，但 **jsdom 里没有**
 * （`typeof window !== 'undefined'` 为 true，`location` 却是 undefined）。
 * 于是 `test:rogue` 一加载这个模块就抛 `ReferenceError: location is not defined`。
 *
 * 这个 bug 藏了很久：CI 的链条是 `&&`，`test:ui` 一直红着，
 * `test:rogue` 排在它后面**从来没跑到过**——直到 2026-12-13 把 test:ui 修绿。
 * 教训：**链条前面有一项红，后面的检查等于没做。**
 */
if (typeof window !== 'undefined' && new URLSearchParams(window.location.search).has('artdebug')) {
  (window as unknown as { __artProbe: () => unknown }).__artProbe = () => ({
    builtin: Object.keys(BUILTIN_UNIT_SPECS).length,
    custom: [...customPainters.keys()],
    has: (id: string) => hasAngledUnitArt(id),
  });
}

function poly(
  ctx: CanvasRenderingContext2D,
  pts: ReadonlyArray<readonly [number, number]>,
  fill: string,
  stroke?: string,
  lw = 0.65,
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

/**
 * 绘制单个写实比例（约 4.8 头身）青铜时代征召民兵：
 * - 锚点 (0, 0) 为双脚站立中心，总高约 21px（无头盔、无盾、无甲、无披风）
 * - variant = 0：前排警戒斜持长木矛（微前倾突刺架势）
 * - variant = 1：后排稳步竖斜持矛（高举略后仰，与前排形成自然兵阵层次）
 */
function drawLevySoldier(
  ctx: CanvasRenderingContext2D,
  pal: TeamClothPalette,
  dim: boolean,
  variant: 0 | 1,
  j?: LimbPose,
  step?: Step,
): void {
  // 低饱和写实粗麻、暖肤、深棕发、原木、暗铜色板（与沙盘地形同源）
  const edge = dim ? 'rgba(42, 39, 35, 0.65)' : 'rgba(38, 32, 24, 0.72)';
  const hempLit = dim ? '#c7c2b7' : '#ddd3bc';
  const hempMid = dim ? '#aba599' : '#bfb297';
  const hempShade = dim ? '#837e74' : '#8f8168';
  const pantsMid = dim ? '#7c776e' : '#7b6c55';
  const pantsShade = dim ? '#5e5a53' : '#584b39';
  const wrapCol = dim ? '#969086' : '#a89a7e';
  const skinLit = dim ? '#c9bfb2' : '#e6be96';
  const skinShade = dim ? '#a3998d' : '#bc8f66';
  const hairDark = dim ? '#4d4a45' : '#3a2d22';
  const hairLit = dim ? '#69655e' : '#594534';
  const woodDark = dim ? '#5e584e' : '#5c4126';
  const woodMid = dim ? '#7d7569' : '#856039';
  const woodLit = dim ? '#9c9487' : '#a87f50';
  const tipLit = dim ? '#bdb5a4' : '#d6bc7c';
  const tipShade = dim ? '#7e786c' : '#8c723a';

  // 1. 东南向微缩长投影（与松树、城池严格一致的西北受光投影方向）
  if (!hasGroundProjection(ctx)) {
    ctx.fillStyle = 'rgba(28, 23, 17, 0.34)';
    ctx.beginPath();
    ctx.ellipse(2.0, 0.6, 4.6, 2.0, 0.14, 0, Math.PI * 2);
    ctx.fill();
  }

  if (step) walkingLegs(ctx, step, edge, pantsMid, pantsShade, woodDark);
  else {
    // 2. 双腿与麻布绑腿、草鞋（细长写实比例，稳健前后跨步）
    const stride = (variant === 0 ? 1.0 : 0.75) + (j?.strike ?? 0) * 0.36;
    // 后腿（深影侧）
    poly(ctx, [
      [-2.1, -7.8], [-0.4, -7.8], [-1.3 * stride - 1.1, -2.5], [-2.7 * stride - 0.9, -2.7],
    ], pantsShade, edge, 0.55);
    // 后小腿绑腿与脚
    poly(ctx, [
      [-2.7 * stride - 0.9, -2.9], [-1.3 * stride - 1.1, -2.7], [-1.5 * stride - 1.2, -0.2], [-2.9 * stride - 1.1, -0.4],
    ], wrapCol, edge, 0.55);
    poly(ctx, [
      [-3.1 * stride - 1.1, -0.6], [-1.0 * stride - 0.9, -0.5], [-0.8 * stride - 0.8, 0.4], [-3.2 * stride - 1.1, 0.3],
    ], woodDark);

    // 前腿（受光微亮）
    poly(ctx, [
      [0.0, -7.6], [1.9, -7.6], [2.2 * stride + 0.5, -2.2], [0.5 * stride + 0.4, -2.4],
    ], pantsMid, edge, 0.55);
    // 前小腿绑腿与草鞋
    poly(ctx, [
      [0.5 * stride + 0.4, -2.5], [2.1 * stride + 0.5, -2.3], [2.4 * stride + 0.4, 0.2], [0.7 * stride + 0.4, 0.2],
    ], hempMid, edge, 0.55);
    poly(ctx, [
      [0.6 * stride + 0.4, -0.2], [3.0 * stride + 0.6, -0.1], [3.2 * stride + 0.6, 0.8], [0.6 * stride + 0.4, 0.8],
    ], woodDark);
  }

  if (j) hinge(ctx, 0, -7, j.lean, 0, 0);
  // 3. 粗麻短褐躯干（微前倾，自然窄肩收腰，绝非胖方盒）
  const lean = variant === 0 ? 0.6 : 0.1;
  // 下摆开叉布裾
  poly(ctx, [
    [-2.6, -9.8], [2.4, -9.8], [3.0, -6.5], [-2.9, -6.8],
  ], hempMid, edge, 0.65);
  poly(ctx, [
    [-2.5, -9.6], [0.3, -9.6], [0.1, -6.7], [-2.7, -6.9],
  ], hempLit);
  poly(ctx, [
    [0.9, -9.6], [2.3, -9.6], [2.8, -6.6], [1.1, -6.7],
  ], hempShade);

  // 上身无袖粗麻短褐
  poly(ctx, [
    [-2.7 + lean, -15.4], [2.3 + lean, -15.2], [2.5, -9.6], [-2.5, -9.6],
  ], hempMid, edge, 0.7);
  // 西北受光左胸与肩
  poly(ctx, [
    [-2.5 + lean, -15.2], [0.3 + lean, -15.1], [0.0, -9.8], [-2.3, -9.8],
  ], hempLit);
  // 东南背光右肋
  poly(ctx, [
    [0.9 + lean, -15.0], [2.1 + lean, -15.0], [2.3, -9.8], [1.0, -9.8],
  ], hempShade);

  // 4. 阵营辨识核心：斜跨肩部的粗布阵营带 + 麻绳腰带（朴素却一眼分敌我）
  poly(ctx, [
    [-2.4 + lean, -15.3], [-0.4 + lean, -15.3], [2.4, -10.0], [0.8, -9.8],
  ], pal.mid);
  poly(ctx, [
    [-2.3 + lean, -15.2], [-1.1 + lean, -15.2], [0.9, -11.4], [0.0, -11.4],
  ], pal.lit);
  poly(ctx, [
    [0.8, -11.4], [1.7, -11.4], [2.3, -10.1], [1.2, -10.0],
  ], pal.shade);
  // 朴素麻绳腰带
  poly(ctx, [
    [-2.6, -10.2], [2.5, -10.0], [2.5, -9.2], [-2.6, -9.4],
  ], woodDark);

  // 5. 后臂（持矛后手，自然肤色无护臂）
  poly(ctx, [
    [-2.6 + lean, -14.8], [-1.3 + lean, -14.6], [-2.2, -10.8], [-3.6, -11.2],
  ], skinLit, edge, 0.55);

  // 6. 写实比例小头颅 + 束发粗布阵营抹额（无头盔！彻底区别于后续铁甲正规军）
  const hx = lean * 1.15;
  const hy = -18.0;
  // 颈部暗影
  poly(ctx, [[hx - 0.8, -16.0], [hx + 0.9, -16.0], [hx + 0.9, -14.9], [hx - 0.8, -14.9]], skinShade);
  // 脸部轮廓（紧凑写实鹅蛋形）
  poly(ctx, [
    [hx - 1.7, hy - 1.3],
    [hx + 1.5, hy - 1.3],
    [hx + 1.8, hy + 0.5],
    [hx + 0.9, hy + 2.1],
    [hx - 1.1, hy + 2.1],
    [hx - 1.8, hy + 0.6],
  ], skinLit, edge, 0.65);
  // 右半脸东南暗影面
  poly(ctx, [
    [hx + 0.2, hy - 1.1],
    [hx + 1.4, hy - 1.1],
    [hx + 1.6, hy + 0.5],
    [hx + 0.8, hy + 1.9],
    [hx + 0.1, hy + 1.9],
  ], skinShade);
  // 蓬松深棕束发（头顶与后脑发髻）
  poly(ctx, [
    [hx - 2.2, hy - 0.8],
    [hx - 1.9, hy - 2.6],
    [hx + 0.4, hy - 3.1],
    [hx + 1.9, hy - 2.1],
    [hx + 1.7, hy - 0.9],
    [hx - 0.6, hy - 1.1],
  ], hairDark, edge, 0.6);
  // 发顶受光微亮
  poly(ctx, [
    [hx - 1.7, hy - 2.3], [hx + 0.2, hy - 2.8], [hx + 0.4, hy - 1.8], [hx - 1.6, hy - 1.5],
  ], hairLit);
  // 脑后小发髻
  poly(ctx, [
    [hx - 2.9, hy - 1.8], [hx - 1.8, hy - 2.4], [hx - 1.6, hy - 0.9], [hx - 2.7, hy - 0.7],
  ], hairDark, edge, 0.5);
  // 阵营额带（窄布巾 + 脑后飘带尾端，轻灵利落）
  poly(ctx, [
    [hx - 2.0, hy - 1.4], [hx + 1.8, hy - 1.4], [hx + 1.8, hy - 0.4], [hx - 2.0, hy - 0.4],
  ], pal.mid);
  poly(ctx, [
    [hx - 1.9, hy - 1.3], [hx + 0.2, hy - 1.3], [hx + 0.2, hy - 0.5], [hx - 1.9, hy - 0.5],
  ], pal.lit);
  // 飘带小尾
  poly(ctx, [
    [hx - 2.1, hy - 1.1], [hx - 3.7, hy - 0.1], [hx - 3.3, hy + 0.6], [hx - 1.9, hy - 0.4],
  ], pal.shade);

  // 7. 朴素长木矛（削尖原木长杆 + 麻绳扎原始小铜镞，无旗穗、无华饰）
  const sx0 = variant === 0 ? -7.2 : -5.6;
  const sy0 = variant === 0 ? -8.6 : -7.2;
  const sx1 = variant === 0 ? 9.8 : 7.6;
  const sy1 = variant === 0 ? -18.8 : -23.8;
  const gripX = sx0 + (sx1 - sx0) * 0.55;
  const gripY = sy0 + (sy1 - sy0) * 0.55;
  if (j) hand(ctx, j, gripX, gripY, Math.atan2(sy0 - sy1, sx1 - sx0), 0.18, 3.3, (x, y) => {
    poly(ctx, [[1.2 + lean, -14.6], [2.4 + lean, -14.2], [x + 0.8, y + 0.6], [x - 0.7, y - 0.5]], skinShade, edge, 0.55);
  });

  ctx.lineCap = 'round';
  // 微细暗边 + 原木杆身 + 上缘受光线
  ctx.beginPath();
  ctx.moveTo(sx0, sy0);
  ctx.lineTo(sx1, sy1);
  ctx.strokeStyle = edge;
  ctx.lineWidth = 2.0;
  ctx.stroke();

  ctx.beginPath();
  ctx.moveTo(sx0, sy0);
  ctx.lineTo(sx1, sy1);
  ctx.strokeStyle = woodMid;
  ctx.lineWidth = 1.15;
  ctx.stroke();

  ctx.beginPath();
  ctx.moveTo(sx0 + 0.3, sy0 - 0.35);
  ctx.lineTo(sx1 - 0.4, sy1 - 0.35);
  ctx.strokeStyle = woodLit;
  ctx.lineWidth = 0.45;
  ctx.stroke();

  // 麻绳扎结 + 原始小青铜/燧石矛尖（沿矛杆方向精确延展）
  const dx = sx1 - sx0;
  const dy = sy1 - sy0;
  const len = Math.hypot(dx, dy) || 1;
  const ux = dx / len;
  const uy = dy / len;
  const px = -uy;
  const py = ux;
  const tipEnd: readonly [number, number] = [sx1 + ux * 4.2, sy1 + uy * 4.2];
  const tipL: readonly [number, number] = [sx1 + ux * 0.9 + px * 1.15, sy1 + uy * 0.9 + py * 1.15];
  const tipR: readonly [number, number] = [sx1 + ux * 0.9 - px * 1.15, sy1 + uy * 0.9 - py * 1.15];
  const tipBase: readonly [number, number] = [sx1 - ux * 0.4, sy1 - uy * 0.4];

  poly(ctx, [tipBase, tipL, tipEnd, tipR], tipShade, edge, 0.55);
  poly(ctx, [tipBase, tipL, tipEnd], tipLit);
  // 麻绳缠绕结
  ctx.beginPath();
  ctx.moveTo(sx1 - ux * 0.9 + px * 0.9, sy1 - uy * 0.9 + py * 0.9);
  ctx.lineTo(sx1 - ux * 0.9 - px * 0.9, sy1 - uy * 0.9 - py * 0.9);
  ctx.strokeStyle = hempMid;
  ctx.lineWidth = 1.25;
  ctx.stroke();

  // 8. 前臂与前手（双手稳握木矛）
  if (!j) poly(ctx, [
    [1.2 + lean, -14.6], [2.4 + lean, -14.2], [gripX + 0.8, gripY + 0.6], [gripX - 0.7, gripY - 0.5],
  ], skinShade, edge, 0.55);
  if (!j) poly(ctx, [
    [1.2 + lean, -14.5], [1.9 + lean, -14.3], [gripX + 0.1, gripY + 0.1], [gripX - 0.5, gripY - 0.4],
  ], skinLit);
  // 前后握矛手掌
  ctx.fillStyle = skinLit;
  ctx.beginPath();
  ctx.arc(gripX, gripY, 1.05, 0, Math.PI * 2);
  ctx.fill();
  const rearGripX = sx0 + dx * 0.25;
  const rearGripY = sy0 + dy * 0.25;
  ctx.fillStyle = skinShade;
  ctx.beginPath();
  ctx.arc(rearGripX, rearGripY, 1.0, 0, Math.PI * 2);
  ctx.fill();
  if (j) ctx.restore();
  if (j) ctx.restore();
}

function paintLevy(ctx: CanvasRenderingContext2D, pal: TeamClothPalette, opts: AngledUnitPaintOpts) {
  const { facing, dim } = opts;
  ctx.save();
  ctx.scale(facing, 1);

  // 后排民兵（略靠后上方，高斜持矛）
  ctx.save();
  ctx.translate(-3.6, -2.8);
  ctx.scale(0.95, 0.95);
  reactRank(ctx, opts, true);
  breathe(ctx, opts.idle, true);
  drawLevySoldier(ctx, pal, dim, 1, opts.pose?.joints?.back, opts.march?.back);
  ctx.restore();

  // 前排民兵（略靠前下方，前倾平举短矛护阵）
  ctx.save();
  ctx.translate(3.4, 1.5);
  ctx.scale(1.02, 1.02);
  reactRank(ctx, opts, false);
  breathe(ctx, opts.idle, false);
  drawLevySoldier(ctx, pal, dim, 0, opts.pose?.joints?.front, opts.march?.front);
  ctx.restore();
  ctx.restore();
}

/**
 * 绘制指定兵种的斜俯视微缩模型 + 底座战术标识 + 血条/行动点/选中与目标准星。
 * 返回估算的屏幕包围框，供正俯视命中和斜俯视轮廓采样使用。
 */
/**
 * 血条相对单位**脚下**的固定偏移。
 *
 * 全场统一一个数：所有单位到血条的距离一样，玩家不用重新找。
 * **飞行单位不特殊处理**——它的 `opts.y` 本身已经抬高了（`lift` 里加了 10），
 * 血条自然跟着抬起来，于是同格有飞行+地面单位时两条血条一高一低，不会重合。
 */
const BAR_OFFSET = 4.6;

function unitLayout(opts: AngledUnitPaintOpts) {
  const spec = BUILTIN_UNIT_SPECS[opts.typeId] ?? customSpecs.get(opts.typeId);
  const hitTop = spec?.hitTop ?? 27;
  /*
   * ── 血条：**相对主体固定，跟着主体一起抬高**（用户 2026-12-13 第二版）──
   *
   * 第一版我理解成"血条钉在地面上"，错了。用户修正：
   * 「血条还是要上下移动，但是要在单位下面，因为有时候会有飞行单位和地面单位
   *   位置重合的情况，这时候血条就会重合。所以单位因为飞行抬高了多少，
   *   血条就要跟着同步抬高。」
   *
   * 所以：
   *   · `BAR_OFFSET` 是血条**相对单位脚下**的固定偏移——它永远在脚下；
   *   · 飞行单位的 `opts.y` 本身已经含了 `+10` 的抬升（见 `angled-board.ts`
   *     的 `lift = heightAt + (airborne ? 10 : 0)`），所以血条**自动跟随抬高**；
   *   · 同一格同时有飞行单位和地面单位时，两个血条自然一高一低，不再重合。
   *
   * 为什么地面单位用 4.6、飞行单位也用 4.6：两者都相对自己脚下算，
   * 差值全部来自 `opts.y`。**不要在这里再区分空中/地面**——那会双重计算。
   *
   * `BAR_OFFSET` 仍然不给扩展调（没有 `barY` 旋钮）：偏移是核心定的，
   * 这样全场血条到脚底的距离完全一致。
   */
  const barY = BAR_OFFSET;
  const hitBottom = barY + 2.8;
  if (opts.fitToCell !== undefined) {
    const width = Math.max(29, ((spec?.ringRx ?? 9.8) + 2.5) * 2);
    const height = hitTop + hitBottom + 1;
    const scale = Math.min(opts.scale, (opts.fitToCell - 2) / Math.max(width, height));
    opts = { ...opts, scale, y: opts.y + (hitTop - hitBottom) * scale / 2 };
  }
  return { opts, spec, barY, hitTop, hitBottom };
}

function hitQuad({ opts: { x, y, scale }, spec, hitTop, hitBottom }: ReturnType<typeof unitLayout>): AngledUnitHitQuad {
  const hw = Math.max(13, spec?.ringRx ?? 13) * scale;
  return [
    [x - hw, y - hitTop * scale],
    [x + hw, y - hitTop * scale],
    [x + hw, y + hitBottom * scale],
    [x - hw, y + hitBottom * scale],
  ];
}

// 待机与行军的占位只需几何信息，不再对空裁剪区执行整套画笔。
export function angledUnitHitQuad(opts: AngledUnitPaintOpts): AngledUnitHitQuad {
  return hitQuad(unitLayout(opts));
}

export function paintAngledUnit(
  ctx: CanvasRenderingContext2D,
  input: AngledUnitPaintOpts,
): AngledUnitHitQuad {
  const layout = unitLayout(input);
  const { opts, spec, barY, hitTop } = layout;
  const model = opts.combat && combatModel(opts.typeId);
  /*
   * ⚠️ **自定义画笔只替代"主体"，不替代整条流水线**（2026-12-13 修）。
   *
   * 原来这里写的是 `if (custom) return custom(ctx, opts);`，于是阵营环、
   * 受击角标、血条、己方行动点**全都不画**——它们都在下面。
   * 后果是每个扩展都得自己补一遍：修真包漏了血条，黑暗动乱画出两条。
   *
   * 现在只是"主体那一段换成扩展的画笔"，环和血条仍然由核心统一画，
   * 这样风格才能一致（用户：「应该让核心引擎画来风格一致」）。
   *
   * 坐标系：画笔自己负责 translate(x,y) + scale（修真包就这么写），
   * 所以它自己 save/restore，核心这段不用管它。
   */
  const custom = customPainters.get(opts.typeId);

  const { x, y, scale, owner, dim, selected, target, isMine, spent, moved, hp, maxHp, extraHp } = opts;
  const pal = getAngledUnitTeamPalette(owner, dim);

  ctx.save();
  ctx.translate(x, y);
  ctx.scale(scale, scale);

  // 1. 克制的桌面战棋脚底阵营/选中/受击光环（水上单位由自身水纹承载；空中单位将定位环投落至正下方地格）
  if (!opts.bare && !spec?.waterUnit) {
    const baseRx = spec?.ringRx ?? 9.8;
    const baseRy = spec?.ringRy ?? 4.2;
    /*
     * ⚠️ **环和血条不是一回事**（2026-12-13）：
     *   · 环 = "这个单位占哪一格"，所以飞行单位的环**钉在正下方地面**（10.2）；
     *   · 血条 = "这个单位还剩多少血"，跟着**主体**一起抬高（见上面 BAR_OFFSET）。
     * 第一版把两者合成一个 `ringY`，结果飞行单位的血条也钉到了地面，
     * 和同一格的地面单位血条重合。
     */
    const ringY = opts.airborne ? 10.2 : 0.6;
    ctx.save();
    if (opts.airborne && !selected && !target) {
      ctx.setLineDash([3.2, 2.2]);
    }
    ctx.beginPath();
    ctx.ellipse(0, ringY, selected || target ? baseRx + 1.6 : baseRx, selected || target ? baseRy + 0.8 : baseRy, 0, 0, Math.PI * 2);
    ctx.fillStyle = selected
      ? 'rgba(210, 236, 248, 0.58)'
      : target
        ? 'rgba(248, 224, 214, 0.58)'
        : pal.ringFill;
    ctx.fill();
    ctx.strokeStyle = selected ? '#1f6c96' : target ? '#c4322b' : pal.ring;
    ctx.lineWidth = selected || target ? 1.85 : opts.airborne ? 1.0 : 1.05;
    ctx.stroke();
    ctx.restore();
  }

  // 2. 单位主体（民兵保持已定稿 v2 双人征召兵，时代 1/2 其余兵种与建筑走 BUILTIN_UNIT_SPECS）
  if (custom) {
    /*
     * 扩展的画笔：**它自己负责 translate(x,y) + scale**（修真包就是这么写的），
     * 所以先撤到外层坐标系再交给它，画完再把外层坐标系接回来。
     *
     * 注意这里**不 return**——下面的受击角标和血条还等着用。
     */
    ctx.restore();
    ctx.save();
    if (dim) ctx.globalAlpha = 0.72;
    custom(ctx, opts);
    ctx.restore();
    ctx.save();
    ctx.translate(x, y);
    ctx.scale(scale, scale);
  } else {
  ctx.save();
  if (dim) ctx.globalAlpha = 0.72;
  const paint = spec?.paint ?? paintLevy;
  const drawBody: typeof paint = opts.reaction ? (c, p, o) => paintReaction(c, p, o, paint) : paint;
  if (model) paintCombatModel(ctx, opts, pal, model.kind, drawBody);
  else {
    if (opts.idle?.afloat) {
      ctx.translate(0, .62 * opts.idle.breath);
      ctx.rotate(.033 * opts.idle.sway);
    }
    if (opts.march) {
      ctx.translate(0, opts.march.bob);
      ctx.rotate(opts.facing * opts.march.tilt);
    }
    drawBody(ctx, pal, opts);
  }
  ctx.restore();
  }

  if (opts.bare) {
    ctx.restore();
    return hitQuad(layout);
  }

  // 3. 受击目标红色角标准星
  const topEdge = -hitTop + 0.5;
  const bracketHalfW = Math.max(13.2, (spec?.ringRx ?? 13) + 0.5);
  if (target) {
    ctx.strokeStyle = '#c4322b';
    ctx.lineWidth = 1.5;
    ctx.lineCap = 'round';
    const drawCorner = (cx: number, cy: number, sx: number, sy: number) => {
      ctx.beginPath();
      ctx.moveTo(cx, cy + sy * 4.8);
      ctx.lineTo(cx, cy);
      ctx.lineTo(cx + sx * 4.8, cy);
      ctx.stroke();
    };
    drawCorner(-bracketHalfW, topEdge, 1, 1);
    drawCorner(bracketHalfW, topEdge, -1, 1);
    drawCorner(-bracketHalfW, 3.2, 1, -1);
    drawCorner(bracketHalfW, 3.2, -1, -1);
  }

  // 4. 纤细战术血条 + 额外护盾条 + 己方可行动状态点（始终正立）
  const barW = (opts.footprint ?? 1) > 1 ? 30 : 19;
  const barH = 2.6;
  const barX = -barW / 2;
  ctx.fillStyle = 'rgba(28, 25, 20, 0.88)';
  ctx.beginPath();
  ctx.roundRect(barX - 0.8, barY - 0.8, barW + 1.6, barH + 1.6, 1.2);
  ctx.fill();

  const ratio = Math.max(0, Math.min(1, maxHp > 0 ? hp / maxHp : 1));
  ctx.fillStyle = '#524b42';
  ctx.fillRect(barX, barY, barW, barH);
  ctx.fillStyle = ratio > 0.5 ? '#58a86b' : ratio > 0.25 ? '#d99838' : '#cf4c42';
  ctx.fillRect(barX, barY, barW * ratio, barH);

  if (extraHp && extraHp > 0) {
    ctx.fillStyle = '#47b4e6';
    ctx.fillRect(barX, barY - 2.1, Math.min(barW, barW * (extraHp / Math.max(1, maxHp))), 1.5);
  }

  // 己方可行动小圆点（绿 = 可走可打，橙 = 已走仍可打）
  if (isMine && !spent) {
    ctx.beginPath();
    ctx.arc(barX - 3.3, barY + barH / 2, 2.2, 0, Math.PI * 2);
    ctx.fillStyle = moved ? '#de922c' : '#46a85d';
    ctx.fill();
    ctx.strokeStyle = '#fdfaf2';
    ctx.lineWidth = 0.85;
    ctx.stroke();
  }

  ctx.restore();

  return hitQuad(layout);
}
