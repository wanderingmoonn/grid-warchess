/**
 * 黑暗动乱扩展 · **公用符文**（飘在单位身边的"字"）。
 *
 * ── 谁在用（2026-12-14）──────────────────────────────────────────
 *
 *   · **子嗣**（裔系）：**黑色**符文，带紫色外发光
 *   · **尸骸仙帝 / 红尘仙**（帝系）：**金色**符文
 *   · 以后任何"知识污染"相关的东西
 *
 * 作者：「（仙帝和红尘仙）衣服都不要写字，看不清的，
 *        直接**空中飘符文**就行，像子嗣那样的**黑色浮动符文，只不过是金色的**。」
 *
 * ── 为什么抽成公用 ────────────────────────────────────────────────
 *
 * 子嗣那版已经在实机上验证过（形状像字、转着飘、外发光抠边），
 * 帝系只需要换颜色。**同一个包里的同一件事，用同一种画法。**
 *
 * ── 画法要点（从子嗣那版继承，别改）────────────────────────────────
 *
 *   · 形状要"**像字**"：几笔折线，**不能是方框/圆圈**（那是几何，不是字）
 *   · 大小不一、朝向不同（转着飘才像"活的经文"）
 *   · **深色会被暗影吞掉** → 先描一圈外发光，把字从背景里"抠"出来
 *   · 离开身体，散布在周围一圈，缓慢浮动（周期互质）
 *   · **必须画在最后**（放在暗影之前会被后画的暗影整条盖住）
 */
import { EDGE } from './palette.ts';

/** 一道符文的三到四笔折线（像"符"字的骨架） */
function runePath(ctx: CanvasRenderingContext2D): void {
  ctx.moveTo(0, -1.7);          /* 竖笔（贯穿） */
  ctx.lineTo(0, 1.6);
  ctx.moveTo(-0.75, -0.85);     /* 横笔一 */
  ctx.lineTo(0.65, -1.02);
  ctx.moveTo(-0.55, 0.28);      /* 横笔二（不等长、不等距 → 像字） */
  ctx.lineTo(0.8, 0.14);
  ctx.moveTo(0.55, 0.9);        /* 一撇（打破"十"字的对称） */
  ctx.lineTo(-0.5, 1.55);
}

export type RuneTone = 'black' | 'gold';

/**
 * 画一组飘着的符文。
 *
 * @param seeds 每道符文的 `[x, y, 大小, 旋转初相, 浮动周期]`
 * @param t     时间（秒）
 * @param tone  `'black'`（子嗣）或 `'gold'`（帝系）
 */
export function paintRunes(
  ctx: CanvasRenderingContext2D,
  seeds: ReadonlyArray<readonly [number, number, number, number, number]>,
  t: number,
  tone: RuneTone,
): void {
  /*
   * 两套配色。**金色配暖光、黑色配紫光**——
   * 外发光的作用是"把字从背景里抠出来"，所以它必须和背景反着来：
   * 黑字在黑底上要紫光，金字在黑红底上要橙红光。
   */
  /*
   * ⚠️ **金色要"亮"**（2026-12-14 作者：「金色还不够亮」）。
   *
   * 原来 `rgba(236,190,88)` 是中黄，压在金袍上**读不出来**（同色系、同明度）。
   * 现在提到 **`#ffe9a8` 那种偏白的金**，外发光也加亮加宽——
   * 让符文"浮"在袍子之上，而不是和袍子混在一起。
   */
  const glowColor = tone === 'gold'
    ? 'rgba(255,224,150,VAR)'   /* 金色的外发光：暖白 */
    : 'rgba(178,132,232,VAR)';  /* 黑色的外发光：紫 */
  const haloColor = tone === 'gold'
    ? 'rgba(255,206,110,VAR)'
    : 'rgba(126,86,180,VAR)';
  const bodyColor = tone === 'gold'
    ? 'rgba(255,236,168,VAR)'   /* 符文本体：亮金（接近白） */
    : 'rgba(8,3,18,VAR)';       /* 符文本体：黑 */

  const fill = (tpl: string, a: number): string => tpl.replace('VAR', a.toFixed(3));

  /* 金色要更"硬"一点：线粗一档、发光范围大一点（黑字反而要细，才像墨） */
  const bodyW = tone === 'gold' ? 0.56 : 0.44;
  const blur = tone === 'gold' ? 5.6 : 4.0;

  for (const [bx, by, sz, rot0, period] of seeds) {
    const float = Math.sin((t / period) * Math.PI * 2) * 1.2;
    const spin = rot0 + Math.sin((t / (period * 1.31)) * Math.PI * 2) * 0.24;
    const alpha = 0.62 + Math.sin((t / (period * 0.83)) * Math.PI * 2) * 0.24;
    ctx.save();
    ctx.translate(bx, by + float);
    ctx.rotate(spin);
    ctx.scale(sz, sz);
    /* ① 外发光（粗一圈，把字从背景里抠出来） */
    ctx.save();
    ctx.shadowColor = fill(glowColor, alpha * 0.95);
    ctx.shadowBlur = blur;
    ctx.beginPath();
    runePath(ctx);
    ctx.strokeStyle = fill(haloColor, alpha * 0.45);
    ctx.lineWidth = 0.7;
    ctx.lineCap = 'round';
    ctx.stroke();
    ctx.restore();
    /* ② 符文本体 */
    ctx.beginPath();
    runePath(ctx);
    ctx.strokeStyle = fill(bodyColor, Math.min(1, alpha + 0.2));
    ctx.lineWidth = bodyW;
    ctx.lineCap = 'round';
    ctx.stroke();
    ctx.restore();
  }
  void EDGE;
}

/* ── 两组常用的位置（子嗣 / 帝系）──────────────────────────────── */

/** 子嗣的位置：6 道，绕身体一圈 */
export const HEIR_RUNE_SEEDS: ReadonlyArray<readonly [number, number, number, number, number]> = [
  [-6.8, -16.0, 1.05, 0.3, 5.7],
  [6.6, -13.2, 0.9, -0.5, 7.3],
  [-5.4, -6.2, 0.85, 1.1, 6.1],
  [7.8, -4.4, 0.8, 0.8, 8.9],
  [-2.4, -20.0, 0.75, -0.9, 6.7],
  [3.8, -18.6, 0.95, 1.6, 9.7],
];

/** 帝系的位置：**更多、更外、更高**（它是"写满了字"的东西） */
export const IMPERIAL_RUNE_SEEDS: ReadonlyArray<readonly [number, number, number, number, number]> = [
  /* ⚠️ **8 道 → 14 道，并且整体放大 1.25 倍**（2026-12-14）。
   *
   * 只加数量、只提颜色都不够——**符文太小就"碎"了**，
   * 一片碎金点读成"噪点"，不是"经文"。
   *
   * 14 道 + 放大，才读成"一圈围着它的字"。 */
  [-9.2, -17.4, 1.45, 0.3, 6.1],
  [9.0, -15.8, 1.32, -0.6, 7.7],
  [-7.8, -10.2, 1.20, 1.2, 5.9],
  [8.2, -8.0, 1.14, 0.9, 8.3],
  [-4.8, -22.2, 1.08, -1.1, 6.9],
  [5.4, -20.8, 1.26, 1.5, 9.1],
  [-9.8, -3.6, 1.02, 0.5, 7.1],
  [10.0, -2.8, 0.96, -0.4, 6.5],
  [-1.9, -24.2, 0.99, 0.8, 8.7],
  [2.1, -23.4, 1.04, -1.5, 7.3],
  [-10.4, -12.6, 0.92, 1.9, 6.7],
  [10.6, -9.8, 0.90, 0.2, 9.3],
  [-6.4, -24.8, 0.84, -0.7, 8.1],
  [7.4, -22.6, 0.94, 1.1, 7.9],
];
