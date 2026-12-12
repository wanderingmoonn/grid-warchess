/**
 * 修真扩展的兵种美术 —— 零件层。
 *
 * ── 体态基准（**照抄铁器时代的 `drawIronLegs`，不要自己拍数字**）──────────
 * 这个仓库所有斜俯视兵都站在同一套坐标骨架上，抄 `src/ui/angled-units-era2-mod.ts`
 * 的 `drawIronLegs` / `drawIronFace`：
 *
 *     脚底   -0.2 ~ 0.0
 *     膝     -3.2
 *     腿根   -9.8
 *     腰     -9.8 ~ -10.4
 *     胸     -16.8
 *     肩线   -16.8 ~ -17.0
 *     头中心 -19.0
 *     头顶   -21.5
 *
 * 胯宽 ±2.6 → 脚 ±3.8（外八跨步）。**别改这套数**：改了就和隔壁的兵不同个子，
 * 排队站一起一眼能看出来。第一版我自己发明了一套（肩 -15.8、头 -18.2），
 * 结果整个人矮了一截、又是正面对着镜头，返工了三轮。
 *
 * ── 朝向 ────────────────────────────────────────────────────────────────
 * `paintAngledUnit` 会先 `ctx.scale(opts.facing, 1)`，所以这里**一律画成朝右**，
 * 朝左由外层镜像。朝右的手段（照斥候 / 盗贼 / 女巫）：
 *   ① 双脚一前一后跨开（前脚往右、后脚往左）；
 *   ② 上身往前错位 `LEAN`，腰留在原位；
 *   ③ 袍子后摆往左后拖，手里的东西往右伸。
 *
 * ── 境界（四段式）─────────────────────────────────────────────────────
 * 境界**改的是人本身**，不是加滤镜：段越高越瘦、越高、袍子越长。
 * `tierIndexOf(rank)` 把 0~9 级压成 4 段。为什么不一段一级：
 * 一格只有 20 像素，10 个细节层次画不出来也看不出来（见 `docs/PLAN-ERA-ARMS-ART.md` 5.5-6）。
 *
 * 境界从哪来：`opts.unit`（核心透传的黑盒子）→ `(unit as Unit).custom.rank`。
 * 核心不认识「境界」这个词，见 `AngledUnitPaintOpts.unit` 的注释。
 */
import type { AngledUnitPaintOpts } from '../angled-units.ts';

/* ───────────────────────────── 基础工具 ───────────────────────────── */

export function poly(
  ctx: CanvasRenderingContext2D,
  pts: ReadonlyArray<readonly [number, number]>,
  fill: string,
  stroke?: string,
  lw = 0.55,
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

export function seg(
  ctx: CanvasRenderingContext2D,
  x0: number, y0: number, x1: number, y1: number,
  color: string, width: number,
): void {
  ctx.beginPath();
  ctx.moveTo(x0, y0);
  ctx.lineTo(x1, y1);
  ctx.strokeStyle = color;
  ctx.lineWidth = width;
  ctx.lineCap = 'round';
  ctx.stroke();
}

/** 把颜色调亮（k>0）或压暗（k<0）。色板只有三档时用它派生。 */
export function shade(hex: string, k: number): string {
  const n = parseInt(hex.slice(1), 16);
  const r = (n >> 16) & 255, g = (n >> 8) & 255, b = n & 255;
  const f = (v: number) => Math.max(0, Math.min(255, Math.round(v * (1 + k))));
  return '#' + [f(r), f(g), f(b)].map((v) => v.toString(16).padStart(2, '0')).join('');
}

/**
 * 把两个颜色按比例混起来（`t` = 0 全取 a，1 全取 b）。
 *
 * 为什么要它：境界的表现色不能是固定的（原来元婴三角写死紫色、
 * 符文写死境界色），因为**五个流派的袍色差很远**——
 * 魔修的暗红袍旁边挂一个紫三角、魂修的灰蓝袍旁边一串青符，
 * 都读成"粘上去的装饰"而不是这个人的境界（用户 2026-12-12）。
 *
 * 现在做法：境界色 = `mix(流派袍色, 境界色, 0.55)` ——
 * 以流派色为底、掺进境界色，既有流派的底色，又能看出境界的色相。
 */
export function mix(a: string, b: string, t: number): string {
  const pa = parseInt(a.slice(1), 16);
  const pb = parseInt(b.slice(1), 16);
  const ar = (pa >> 16) & 255, ag = (pa >> 8) & 255, ab = pa & 255;
  const br = (pb >> 16) & 255, bg = (pb >> 8) & 255, bb = pb & 255;
  const c = (x: number, y: number) => Math.round(x + (y - x) * t);
  return '#' + [c(ar, br), c(ag, bg), c(ab, bb)].map((v) => v.toString(16).padStart(2, '0')).join('');
}

/**
 * 某个境界**在这个流派身上**该用什么表现色。
 *
 * @param robeHue 流派袍色（ROBES 里那个）
 * @param rankHue 境界自身的色相（RANKS 里那个）
 *
 * 比例 0.55 是试出来的：
 *   太小（0.3）= 还是袍色，几个境界看着一样；
 *   太大（0.8）= 变成纯境界色，又跟流派脱节。
 * 另外做一点提亮（shade +0.16）：境界物是"发光的东西"，
 * 压在袍色上不提亮会显得脏。
 */
export function rankTint(robeHue: string, rankHue: string): string {
  return shade(mix(robeHue, rankHue, 0.55), 0.16);
}

/* ───────────────────────────── 尺寸常数 ───────────────────────────── */
/*
 * 全部照 drawIronLegs 的读数。名字用中文注释，方便下一个人搜。
 */
export const BODY = {
  foot: 0.0,            // 脚底
  knee: -2.6,           // 膝
  hip: -7.8,            // 腿根（胯）
  waist: -9.4,          // 腰
  hemTop: -9.8,         // 下摆上沿
  hemBot: -6.2,         // 下摆下沿
  chest: -15.4,         // 肩线 / 胸
  shoulderEdge: -15.5,  // 肩衬上沿
  shoulderBottom: -14.0,// 肩衬下沿
  headY: -17.9,         // 头中心
  hipHalf: 2.2,         // 胯半宽
  footHalf: 3.2,        // 脚半宽
  headHalf: 1.6,        // 头半宽
} as const;


/* ───────────────────────────── 境界 ───────────────────────────── */

/**
 * 一个境界的**外观配方**（0~9 级，每级都不同）。
 *
 * ── 2026-12-12 用户定的方向 ────────────────────────────────────────────
 * 「不需要有体型差，搞体型差容易崩滑骨架。」
 *
 * 所以这里**没有** h / padX / hemX 这类改身材的字段。骨骼保持全世界统一
 * （脚 -0.2 / 腰 -9.4 / 肩 -15.4 / 头 -17.9），境界只往**人物之外**加东西。
 * 这条很重要：身材一变，斜俯视的投影、遮挡、脚下的格子关系全要跟着重算，
 * 稍微动一点就"人飘起来了"。
 *
 * 十级的设计（用户原话，逐条对应）：
 *   0 凡人  什么都不加
 *   1       身侧有类似魔修血雾的清气
 *   2       头顶 3 个光点
 *   3       头顶一颗金丹
 *   4       头顶盘坐的元婴
 *   5       身后有个自己的发光错位剪影（元神）
 *   6       身侧有一些符文
 *   7       剪影和自己几乎重合，变成描边的光效
 *   8       这些光效全部在动，变成七彩光效
 *   9       和凡人一样（返璞归真——这是刻意的反差）
 */
export interface RankLook {
  /** 境界名，只给调试和规则书用 */
  name: string;
  /** 主色。头饰、光效都从它派生 */
  hue: string;

  /** ① 身周清气（气团）：0 没有 / 1 淡 / 2 浓 */
  qi: 0 | 1 | 2;

  /** ② 头顶物：none / dots(3 点) / core(金丹) / baby(元婴) / rune(符文不上头顶) */
  crown: 'none' | 'dots' | 'core' | 'baby';

  /** ③ 身后的元神剪影：0 无 / 1 错位（明显偏开）/ 2 几乎重合（描边光） */
  spirit: 0 | 1;

  /** ④ 身侧符文：0 无 / 1 三道静符 */
  runes: 0 | 1;

  /** ⑤ 七彩流动光效（8 级专属） */
  rainbow: boolean;

  /**
   * ⑥ 金色描边人体轮廓（7 级合体专属）。
   *
   * 「元神和肉身合体了」——元神不再站在旁边，而是收回肉身，
   * 表现成人体外面包一层金边。实现见 cultivators.ts 的 outline 分支。
   */
  outline: boolean;

  /**
   * ⑦ 七彩流动光效（8 级大乘专属）。
   *
   * 和 outline 一样是「发光壳」，但颜色每帧跟着时间走（见 cultivators.ts
   * 的 glowShell）。分两个字段而不是一个：7 级是静态金色，
   * 8 级才需要每帧重画——渲染层要靠这个决定要不要继续请求下一帧。
   */
  glow: boolean;
}

/**
 * 十级配方。**一级一条，不分组。**
 *
 * 分组（0-1 / 2-3 / 4-6 / 7-9）在第一版试过，问题是段内完全一样，
 * 玩家看不出"刚升了一级"。现在每级都有变化，代价是要画十种——
 * 但用户要的就是这个（2026-12-12）。
 */
const RANKS: readonly RankLook[] = [
  /* 0 凡人：什么都不加 */
  { name: '凡人', hue: '#9a948a', qi: 0, crown: 'none', spirit: 0, runes: 0, rainbow: false, outline: false, glow: false },
  /* 1 炼气：身侧清气（像血雾，但是青白） */
  { name: '炼气', hue: '#7fb3c4', qi: 1, crown: 'none', spirit: 0, runes: 0, rainbow: false, outline: false, glow: false },
  /* 2 筑基：头顶 3 个光点 */
  { name: '筑基', hue: '#5fa8a0', qi: 1, crown: 'dots', spirit: 0, runes: 0, rainbow: false, outline: false, glow: false },
  /* 3 金丹：头顶一颗金丹 */
  { name: '金丹', hue: '#d6a83c', qi: 1, crown: 'core', spirit: 0, runes: 0, rainbow: false, outline: false, glow: false },
  /* 4 元婴：头顶盘坐的元婴 */
  { name: '元婴', hue: '#c98bb0', qi: 2, crown: 'baby', spirit: 0, runes: 0, rainbow: false, outline: false, glow: false },
  /* 5 化神：身后一个错位的元神剪影 */
  { name: '化神', hue: '#8f7fd0', qi: 2, crown: 'none', spirit: 1, runes: 0, rainbow: false, outline: false, glow: false },
  /* 6 返虚：身侧有符文 */
  { name: '返虚', hue: '#7f9fd8', qi: 2, crown: 'none', spirit: 1, runes: 1, rainbow: false, outline: false, glow: false },
  /* 7 合体：剪影几乎重合，变成描边光效 */
  { name: '合体', hue: '#e8c25a', qi: 2, crown: 'none', spirit: 0, runes: 0, rainbow: false, outline: true, glow: false },
  /* 8 大乘：全部在动，七彩光效 */
  { name: '大乘', hue: '#e0c060', qi: 2, crown: 'none', spirit: 0, runes: 0, rainbow: true, outline: false, glow: true },
  /* 9 渡劫：和凡人一样（返璞归真） */
  { name: '渡劫', hue: '#9a948a', qi: 0, crown: 'none', spirit: 0, runes: 0, rainbow: false, outline: false, glow: false },
];

/** 读某一级的外观配方。越界钳到 0~9。 */
export function lookOf(rank: number): RankLook {
  const r = Number.isFinite(rank) ? Math.max(0, Math.min(9, Math.floor(rank))) : 0;
  return RANKS[r]!;
}

/**
 * 从 `opts.unit` 读境界。
 *
 * 读不到就是 0 级（凡人）——召唤物、刚造出来的兵都是这样，
 * 这正好是对的：它们本来就是凡人。
 */
export function rankOf(opts: AngledUnitPaintOpts): number {
  const u = opts.unit as { custom?: { rank?: unknown } } | undefined;
  const r = u?.custom?.rank;
  return typeof r === 'number' && Number.isFinite(r) ? Math.max(0, Math.min(9, Math.floor(r))) : 0;
}

/* ───────────────────────────── 腿 ───────────────────────────── */

/**
 * 双腿：照抄 `drawIronLegs`，只是换成道袍下的裤/靴色。
 *
 * @param stride 跨步量。0.9 是铁器的常规值；跑动可以给 1.15。
 */
export function drawLegs(
  ctx: CanvasRenderingContext2D,
  back: string,
  front: string,
  edge: string,
  stride = 0.9,
): void {
  // 后腿（左后，暗）
  poly(ctx, [
    [-BODY.hipHalf, BODY.hip], [-0.4, BODY.hip],
    [-1.8 - stride, BODY.foot - 0.2], [-3.8 - stride, BODY.foot - 0.4],
  ], back, edge, 0.5);
  // 前腿（右前，亮）
  poly(ctx, [
    [0.4, BODY.hip], [BODY.hipHalf, BODY.hip],
    [3.6 + stride, BODY.foot], [1.4 + stride, BODY.foot],
  ], front, edge, 0.5);
}

/**
 * 御空：双腿并拢垂下、脚尖绷直，**略微向后摆**（腾云时脚是往后拖的）。
 *
 * @param y 胯部 y（已经含上浮量）。**传胯，不要传腰**——传腰会让大腿整段
 *          缩在袍子里，屏幕上只剩两截孤零零的小腿（2026-12-12 的「没腿」）。
 *
 * ── 2026-12-12 重写 ────────────────────────────────────────────────────
 * 站姿的腿是从胯 -7.8 到脚 0，全长 7.8。御空时膝盖微屈、整个人在飘，
 * 所以画到胯下 6.9 就够（脚尖也就比站姿高一点点，但人本身已经抬起来了，
 * 地面照样在脚下很远）。多加的 0.8 是往后拖的那一段。
 */
export function drawDanglingLegs(
  ctx: CanvasRenderingContext2D,
  back: string,
  front: string,
  edge: string,
  y: number,
): void {
  const len = 6.0;
  /* 两条腿不是并成一根柱子：后腿略靠左、略暗，前腿略靠右、略亮，
     中间留 0.3 的缝，缩小到 8px 还能读出"两条腿"。
     ⚠️ 宽度要照着站姿的腿来（那条腿最粗处 1.8~2.2），第一版画成 1.0 宽，
     缩小之后就是两根竹签。这里上段 2.0、小腿收 1.5。 */
  // 后腿
  poly(ctx, [
    [-2.0, y], [-0.3, y],
    [-0.95, y + len * 0.78], [-1.85, y + len * 0.84],
    [-2.0, y + len], [-1.25, y + len * 0.95],
  ], back, edge, 0.4);
  // 前腿
  poly(ctx, [
    [0.2, y], [1.9, y],
    [1.0, y + len * 0.9], [0.15, y + len * 0.84],
    [0.3, y + len], [1.05, y + len],
  ], front, edge, 0.4);
  // 膝盖一道横线（腿是弯的，不是一根棍）
  seg(ctx, -1.45, y + len * 0.46, 1.4, y + len * 0.42, shade(back, -0.22), 0.35);
  // 靴尖：绷直向下（踮脚），往后撇一点
  poly(ctx, [
    [-2.0, y + len], [-1.25, y + len * 0.95],
    [-1.4, y + len + 0.7], [-2.25, y + len + 0.9],
  ], '#3d332a', edge, 0.35);
  poly(ctx, [
    [0.3, y + len], [1.05, y + len],
    [1.2, y + len + 0.78], [0.4, y + len + 0.6],
  ], '#4a3d2f', edge, 0.35);
}

/* ───────────────────────────── 头 ───────────────────────────── */

/**
 * 头：照抄 `drawHumanHead`（fantasy-era2a.ts）。实心脖子 + 六边形脸 + 右侧暗面。
 * @param hx 头中心 x（前倾时由调用方平移）
 * @param hy 头中心 y
 */
export function drawHead(
  ctx: CanvasRenderingContext2D,
  hx: number,
  hy: number,
  skinLit: string,
  skinShade: string,
  edge: string,
): void {
  /*
   * 脸：比例照 `drawHumanHead`（fantasy-era2a.ts）
   *   脸  hy-1.3（额头）→ hy+2.0（下巴），高 3.3，宽 -1.7 ~ 1.6
   *   脖 hy+1.2 → hy+2.8
   * **脸的上下轮廓不要改**——改了就和旁边所有兵的脸不在一个水平线上。
   */
  // 脖子
  poly(ctx, [
    [hx - 0.9, hy + 1.2], [hx + 0.9, hy + 1.2],
    [hx + 1.0, hy + 2.8], [hx - 1.0, hy + 2.8],
  ], skinShade);
  // 六边形脸
  poly(ctx, [
    [hx - 1.6, hy - 1.3], [hx + 1.5, hy - 1.3], [hx + 1.8, hy + 0.5],
    [hx + 0.9, hy + 2.0], [hx - 1.1, hy + 2.0], [hx - 1.7, hy + 0.5],
  ], skinLit, edge, 0.54);
  // 右侧暗面
  poly(ctx, [
    [hx + 0.2, hy - 1.1], [hx + 1.4, hy - 1.1],
    [hx + 1.6, hy + 0.5], [hx + 0.8, hy + 1.8], [hx + 0.1, hy + 1.8],
  ], skinShade);
  // 眼（一小道，实机上才读得出"有脸"）
  ctx.fillStyle = edge;
  ctx.fillRect(hx + 0.55, hy + 0.05, 0.6, 0.5);
}

/* ───────────────────────────── 一层工具 ───────────────────────────── */

/**
 * 画一个修士的身子（不含头、不含手、不含境界光环）。
 *
 * 顺序很重要（踩过）：
 *   ① 腿 → ② 后摆 → ③ 袍身 → ④ 广袖 → ⑤ 头
 * 袍子必须在腿之后画（盖住腿根），广袖必须在袍身之后（压在袍子上）。
 *
 * @param robe   袍子主色
 * @param ghost  魂修：半透明 + 冷色描边
 */
export function drawRobedBody(
  ctx: CanvasRenderingContext2D,
  robe: string,
  edge: string,
  opts: { air: boolean; ghost: boolean; top: number; lean: number },
): void {
  const { air, ghost, top, lean } = opts;
  const mid = shade(robe, -0.10);
  const lit = shade(robe, 0.14);
  const dark = shade(robe, -0.30);
  const stroke = ghost ? '#7d97a4' : edge;

  /*
   * ⚠️ 这个 5.4 必须和 cultivators.ts 的 LIFT 一致，但两边不能互相 import
   * （parts 是被 cultivators 引用的底层）。改一边记得改另一边，否则袍子
   * 和身体会错开——表现就是"衣服飘在人前面"。
   * 2026-12-12 起两边都是 7.0。
   */
  const lift = air ? 7.0 : 0;
  const waistY = BODY.waist - lift;
  const hemTop = BODY.hemTop - lift;
  const hemBot = BODY.hemBot - lift;

  /*
   * ═══ 两段式：这套袍子是全仓库所有带身体的衣服的共同结构 ═══
   *
   * 参照（都在 src/ui/）：
   *   · era2.ts 的 drawLongbowSoldier —— 长摆纹章战袍
   *   · era2.ts 的札甲兵          —— 下裙 + 胸甲
   *   · era2-mod.ts 的剑士        —— 链甲下摆 + 战袍罩衣
   *
   *     ① 下摆  -9.8 → -6.2   短，只到胯下（**腿必须露出来**）
   *     ② 上身  -15.4 → -9.6   独立的衣服块
   *     ③ 腰带  -10.2 → -9.2   横条，压在两段接缝上
   *
   * 2026-12-12 之前我画的是一整块从肩拖到 -6.2 的梯形——**没有分段就没有体态**，
   * 袍子把腿和腰全糊住了，用户说袍子遮住了体态。分段之后，腰线自然出现。
   *
   * 每段都画两块：底块 + 受光块（左上一道斜边）。这是布料而不是色块的最小配方。
   */
  /*
   * 尺寸**不随境界变**（2026-12-12 用户：「不需要有体型差，搞体型差容易崩滑骨架」）。
   *
   * 这一条要守住：斜俯视的投影、遮挡关系、脚下格子全是按固定骨架算的，
   * 身材一变就得整套跟着重算，稍微偏一点人就"飘起来"或者踩进地里。
   * 境界的表现全部放到人物**之外**（清气、头顶物、元神剪影、符文）。
   */
  const shHalf = 3.35;
  const waistHalf = 2.35;
  const hemHalf = 2.85;
  const padHalf = shHalf + 0.8;

  if (ghost) ctx.globalAlpha *= 0.80;

  /* ─── ① 下摆（胯下那一段）─── */
  /*
   * ── 御空时下摆要"飞起来"，不能和站姿一样 ──────────────────────────
   *
   * 2026-12-12 用户：「这个御空技能，我使用后发现'没腿'了，感觉怪怪的，
   * 理论上应该是腾云驾雾。」
   *
   * 原因不只是腿画短了（见 drawDanglingLegs 的说明）——**下摆和站姿一模一样，
   * 那就是一块贴着的布**，人抬起来之后它也跟着抬起来，把腿整段盖住。
   *
   * 腾云驾雾的布料是往后下飞的：所以 air 时
   *   ① 前沿往上收（前短）——腿从前面露出来；
   *   ② 后沿往下拖（后长）——往脑后方向甩，就是"风从前面吹过来"的样子。
   * 站姿仍然用原来的直筒（这一改只影响 air）。
   */
  if (air) {
    /*
     * 御空的下摆：**前（右）沿收短到胯下一点，后（左）沿往后下甩**。
     *
     * 2026-12-12 第三版。节奏是：
     *   第一版：和站姿一样 → 腿全被盖住（"没腿了"）
     *   第二版：收到 hemTop + 0.8，几乎把下摆收没了 → 腰以下是光腿，也怪
     *   现在：前沿到 hemBot + 0.6（胯下一点，露出大腿以下），
     *         后沿拖到 hemBot + 2.4。这样**能看到袍子**、也**能看到腿**，
     *         而且前后不对称，读得出"衣袂往后飞"。
     */
    const frontHem = hemBot + 0.7;
    const backHem = hemBot + 2.5;
    poly(ctx, [
      [-waistHalf, hemTop], [waistHalf * 0.95, hemTop],
      [hemHalf + 0.3, frontHem], [-waistHalf - 0.6, backHem],
    ], mid, stroke, 0.6);
    // 受光块（左上）
    poly(ctx, [
      [-waistHalf + 0.15, hemTop - 0.15], [-0.2, hemTop - 0.15],
      [-0.4, frontHem - 0.3], [-waistHalf - 0.4, backHem - 0.5],
    ], lit);
    // 背光块（右下）
    poly(ctx, [
      [0.9, hemTop - 0.1], [waistHalf * 0.9, hemTop - 0.1],
      [hemHalf, frontHem], [0.6, frontHem - 0.5],
    ], dark);
    // 后摆两缕"被风掀起来的布角"（比主体更长、更暗，读成飘带）
    poly(ctx, [
      [-1.6, backHem - 0.8], [-3.0, backHem - 0.4],
      [-2.4, backHem + 1.6], [-1.3, backHem + 0.8],
    ], shade(robe, -0.24), stroke, 0.36);
    poly(ctx, [
      [-0.8, backHem - 0.4], [-2.0, backHem - 0.2],
      [-1.4, backHem + 1.2], [-0.4, backHem + 0.7],
    ], shade(robe, -0.34), stroke, 0.3);
    // 后摆一道褶皱（布是软的）
    seg(ctx, -waistHalf - 0.2, hemTop + 0.5, -1.2, backHem - 0.4, shade(robe, -0.4), 0.4);
  } else {
    poly(ctx, [
      [-waistHalf, hemTop], [waistHalf * 0.95, hemTop],
      [hemHalf, hemBot], [-hemHalf, hemBot - 0.2],
    ], mid, stroke, 0.6);
    // 受光块（左上）
    poly(ctx, [
      [-waistHalf + 0.15, hemTop - 0.15], [-0.2, hemTop - 0.15],
      [-0.3, hemBot - 0.2], [-hemHalf + 0.45, hemBot - 0.35],
    ], lit);
    // 背光块（右下）
    poly(ctx, [
      [0.9, hemTop - 0.1], [waistHalf * 0.9, hemTop - 0.1],
      [hemHalf - 0.15, hemBot - 0.2], [0.6, hemBot - 0.25],
    ], dark);
    // 下摆开衩：中间一道竖缝（长袍走路时的开衩，是布的标志）
    seg(ctx, 0.1, hemTop + 0.4, 0.25, hemBot - 0.1, shade(robe, -0.42), 0.5);
  }

  /* ─── ② 上身（腰以上）─── */
  poly(ctx, [
    [-shHalf + lean * 0.5, top + 0.2],       // 后肩
    [shHalf + lean, top - 0.4],              // 前肩（略高）
    [waistHalf * 0.92 + lean * 0.35, waistY - 0.2],
    [-waistHalf * 0.92 + lean * 0.35, waistY - 0.2],
  ], mid, stroke, 0.62);
  // 受光块：**边界是斜的**（从肩斜到腰），这条斜线就是衣褶
  poly(ctx, [
    [-shHalf + lean * 0.5, top + 0.1], [-0.3 + lean * 0.8, top - 0.3],
    [-0.15 + lean * 0.4, waistY - 0.35], [-waistHalf * 0.9 + lean * 0.35, waistY - 0.35],
  ], lit);
  // 背光块（右肋）
  poly(ctx, [
    [0.9 + lean, top - 0.15], [shHalf + lean, top - 0.35],
    [waistHalf * 0.9 + lean * 0.35, waistY - 0.3], [1.3 + lean * 0.5, waistY - 0.3],
  ], dark);

  /* ─── ②·五 肩：一片压在肩上的斜块（倒三角的来源）─── */
  poly(ctx, [
    [-padHalf + lean * 0.5, top + 0.3], [-shHalf * 0.3 + lean * 0.5, top + 0.1],
    [-shHalf * 0.35, top + 2.4], [-padHalf + lean * 0.5 + 0.15, top + 2.8],
  ], dark, stroke, 0.44);
  poly(ctx, [
    [shHalf * 0.3 + lean, top - 0.5], [padHalf + lean, top - 0.1],
    [padHalf + lean - 0.1, top + 2.2], [shHalf * 0.35 + lean, top + 2.4],
  ], mid, stroke, 0.46);
  poly(ctx, [
    [shHalf * 0.35 + lean, top - 0.35], [padHalf + lean - 0.15, top + 0.05],
    [padHalf + lean - 0.3, top + 1.0], [shHalf * 0.4 + lean, top + 1.1],
  ], lit);

  /* ─── ③ 交领右衽：从后颈斜下到前腰 ─── */
  poly(ctx, [
    [-1.2 + lean * 0.5, top + 0.4], [0.7 + lean, top - 0.1],
    [1.3, waistY - 0.5], [-0.1, waistY - 0.45],
  ], lit, stroke, 0.38);
  seg(ctx, -1.2 + lean * 0.5, top + 0.55, 1.15, waistY - 0.5, shade(robe, -0.45), 0.85);

  /* ─── ④ 腰带：压在两段接缝上 ─── */
  poly(ctx, [
    [-waistHalf - 0.2, hemTop + 0.15], [waistHalf + 0.05, hemTop + 0.15],
    [waistHalf + 0.05, hemTop + 1.15], [-waistHalf - 0.2, hemTop + 1.15],
  ], shade(robe, -0.40), stroke, 0.44);
  // 带结 + 一条垂下的带子
  poly(ctx, [
    [-0.7, hemTop + 1.0], [0.4, hemTop + 1.0],
    [0.1, hemTop + 2.3], [-0.5, hemTop + 2.2],
  ], '#d6b45e', stroke, 0.38);
  poly(ctx, [[-0.45, hemTop + 2.2], [-0.1, hemTop + 2.2], [-0.7, hemBot + 0.3], [-1.2, hemBot + 0.6]], shade(robe, -0.18));

  /* ─── ⑤ 广袖：上缘受光 / 下缘背光 / 袖口翻边 ─── */
  // 后袖（左，露出一角）
  poly(ctx, [
    [-padHalf + lean * 0.5, top + 0.4], [-shHalf * 0.35 + lean * 0.5, top + 0.6],
    [-2.1, waistY + 0.6], [-2.9, waistY + 1.4], [-2.7, waistY - 0.3],
  ], dark, stroke, 0.48);
  // 前袖
  const sleeveX = padHalf + lean + 0.9;
  const sleeveY = waistY + 0.6;
  poly(ctx, [
    [padHalf + lean, top - 0.1], [shHalf * 0.45 + lean, top + 0.1],
    [2.0, waistY - 0.6], [sleeveX, sleeveY], [sleeveX + 0.2, sleeveY - 2.1],
  ], mid, stroke, 0.5);
  poly(ctx, [
    [padHalf + lean - 0.15, top + 0.1], [shHalf * 0.5 + lean, top + 0.3],
    [2.2, waistY - 0.7], [sleeveX - 0.1, sleeveY - 0.3],
  ], lit);
  poly(ctx, [
    [2.1, waistY - 0.4], [sleeveX - 0.05, sleeveY + 0.1],
    [sleeveX + 0.1, sleeveY - 1.0], [2.2, waistY - 1.1],
  ], shade(robe, -0.36));
  // 袖口翻边（画了这个就不像纸片）
  poly(ctx, [
    [sleeveX - 0.1, sleeveY + 0.15], [sleeveX + 0.22, sleeveY - 2.05],
    [sleeveX - 0.05, sleeveY - 2.5], [sleeveX - 0.38, sleeveY - 0.3],
  ], shade(robe, -0.48), stroke, 0.4);

  if (ghost) ctx.globalAlpha /= 0.80;
}


/* ───────────────────────────── 道冠 ───────────────────────────── */

/**
 * 头发 + 道髻。**不戴帽**——这是和牧师（软帽）、女巫（尖帽）最大的区别。
 *
 * ⚠️ `crown === 0` **不是光头**。凡人也是束发的，只是没有发髻和簪子。
 * 第一版这里直接 `return`，结果 0 级修士一个个像和尚（2026-12-11 用户指出）。
 * 现在三档都画完整头发，区别只在"有没有髻、有没有飘带"：
 *   0 凡人  → 头发披到肩（还没束起来）
 *   1 入门起 → 束成髻 + 金簪
 *   2 超凡起 → 髻 + 两条飘带
 *
 * @param crown 0 / 1 / 2，见上
 */
export function drawCrown(
  ctx: CanvasRenderingContext2D,
  hx: number,
  hy: number,
  robe: string,
  edge: string,
  crown: 0 | 1 | 2,
): void {
  const hair = shade(robe, -0.52);
  const hairLit = shade(robe, -0.40);

  /*
   * ① 头顶的头发：**只盖额头以上**（`hy-1.3` 是发际线）。
   *
   * 用户 2026-12-12：「头发太多面部太少」。当时头发从 hy-2.2 一路压到 hy+0.6，
   * 脸只剩一条缝。参照剑士的头盔——它只盖到 hy-0.8，脸的下半部整个露出来。
   * 这里发际线定在 hy-1.3（正好是脸的额头线），脸 3.3 的高度全部保留。
   */
  poly(ctx, [
    [hx - 1.85, hy - 1.15],      // 左鬓角（贴着脸的侧沿）
    [hx - 1.55, hy - 2.55],      // 左额角往上
    [hx - 0.1, hy - 3.15],       // 头顶
    [hx + 1.4, hy - 2.6],        // 右额角
    [hx + 1.75, hy - 1.15],      // 右鬓角
  ], hair, edge, 0.46);
  /* 头顶受光的一小块（有高光才看得出是头发，不是一顶黑帽） */
  poly(ctx, [
    [hx - 1.1, hy - 2.3], [hx - 0.1, hy - 2.85], [hx + 0.8, hy - 2.35], [hx - 0.75, hy - 1.95],
  ], hairLit);

  if (crown === 0) {
    /* 凡人：头发还没束，从脑后披到肩上（这样 0 级也有"头发"的轮廓） */
    poly(ctx, [
      [hx - 2.1, hy - 1.0], [hx - 1.4, hy - 1.0],
      [hx - 2.4, hy + 3.6], [hx - 3.2, hy + 3.0],
    ], hair, edge, 0.4);
    poly(ctx, [
      [hx - 2.0, hy - 0.6], [hx - 1.5, hy - 0.6],
      [hx - 2.9, hy + 2.4], [hx - 3.5, hy + 1.9],
    ], hairLit);
    return;
  }

  /* ② 发髻：束到头顶（入门起） */
  const bunY = hy - 3.0;
  const bunR = crown === 2 ? 1.05 : 0.88;
  ctx.beginPath();
  ctx.arc(hx - 0.35, bunY, bunR, 0, Math.PI * 2);
  ctx.fillStyle = hair;
  ctx.fill();
  ctx.strokeStyle = edge;
  ctx.lineWidth = 0.4;
  ctx.stroke();
  /* 束发的带子 */
  poly(ctx, [
    [hx - 1.3, hy - 2.2], [hx + 0.6, hy - 2.2],
    [hx + 0.5, hy - 1.7], [hx - 1.2, hy - 1.7],
  ], shade(robe, -0.2));
  /* 金簪横插 */
  seg(ctx, hx - 1.9, bunY + 0.3, hx + 1.0, bunY - 0.3, '#d6b45e', 0.5);

  /* ③ 垂到肩的散发（两档都有，让侧面轮廓不像光溜溜的球） */
  poly(ctx, [
    [hx - 1.9, hy - 1.2], [hx - 1.35, hy - 1.2],
    [hx - 2.3, hy + 2.6], [hx - 2.9, hy + 2.1],
  ], hair);

  if (crown === 2) {
    /* ④ 飘带：往脑后拖（仙侠的辨识符号）。别挂在脸两侧——会看成两个头。 */
    poly(ctx, [
      [hx - 1.75, hy - 1.4], [hx - 1.25, hy - 1.2],
      [hx - 2.7, hy + 3.2], [hx - 3.4, hy + 2.8],
    ], shade(robe, -0.24));
    poly(ctx, [
      [hx - 1.85, hy - 1.0], [hx - 1.35, hy - 0.8],
      [hx - 3.2, hy + 2.4], [hx - 3.8, hy + 2.0],
    ], shade(robe, -0.36));
  }
}

/* ───────────────────────────── 境界外挂 ───────────────────────────── */

/**
 * 脚下光环 + 身周灵光 + 肩后飘带。
 *
 * ⚠️ 光环**不能**画在御空时——那时引擎已经在脚下 10.2 处画了虚线定位环，
 * 再叠一层会糊成一坨。
 */
/* ───────────────────────── 境界表现（十级） ───────────────────────── */

/**
 * ① 身周清气 + 元神剪影 + 符文。**画在人后面**（back 层）。
 *
 * 为什么都在 back 层：这些都是"比人还大一圈"的东西，画在前面会盖住脸和衣服。
 * 放在背后，人被挡住中段、只露四周——这才像"气包着人"。
 *
 * 三个部件的层级（只在这一个函数里排，别拆到别处）：
 *   元神剪影（最大、最淡） → 清气（中） → 符文（最小、最实）
 */
export function drawRankAura(
  ctx: CanvasRenderingContext2D,
  look: RankLook,
  opts: { top: number; hemY: number; robeHue: string },
): void {
  const { top, hemY } = opts;
  // 这一级在**这个流派**身上该用的表现色（见 rankTint 的说明）
  const tint = rankTint(opts.robeHue, look.hue);
  const midY = (top + hemY) / 2;

  /* ── 身周清气（1 级起，2 级更浓）──────────────────────────────
   *
   * 照着魔修血雾的做法，但**用青白**：魔修是红的（血），炼气是青的（气）。
   * 团块状、不规则、扩出身体——同心椭圆读出来就是一个模糊的圆（血雾那轮踩过）。
   */
  if (look.qi > 0) {
    // 原来 0.17/0.26 太淡，实机上只剩一层灰（用户："清气太淡"）。提到 0.34/0.46。
    const a = look.qi === 2 ? 0.46 : 0.34;
    const puffs: Array<[number, number, number, number]> = [
      [-4.6, 1.4, 2.2, 1.7], [-4.0, 3.8, 1.9, 1.4],
      [4.4, 0.9, 2.3, 1.8], [4.9, 3.2, 1.8, 1.3],
      [-0.6, 4.8, 2.8, 1.5], [2.2, -2.6, 2.0, 1.4],
      [-3.0, -3.0, 1.7, 1.2], [3.0, 4.8, 1.7, 1.2],
    ];
    for (const [px, py, rx, ry] of puffs) {
      ctx.fillStyle = tint + Math.round(a * 255).toString(16).padStart(2, '0');
      ctx.beginPath();
      ctx.ellipse(px, midY + py, rx, ry, 0, 0, Math.PI * 2);
      ctx.fill();
    }
    // 往上飘的两缕（气是往上走的，和血雾往下沉不同）
    for (const [px, rx, ry] of [[-3.4, 0.9, 2.6], [3.6, 0.8, 2.2]] as const) {
      ctx.fillStyle = tint + '30';
      ctx.beginPath();
      ctx.ellipse(px, top - 2.4, rx, ry, 0, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  /* ── 身侧符文（6 级起）────────────────────────────────────────
   *
   * 四道短竖 + 一两个折角，**不对称地飘在左右两侧**。
   * 不做成"整齐一圈"：整齐就成了法阵，而这里要的是"身上带着咒"。
   *
   * 2026-12-12 用户「6 级的那些符文也看不到」——原因是**被清气盖住了**：
   * 清气那 8 个团块正好铺在 ±4.6 的范围，alpha 又有 0.34~0.46，
   * 细线画在它里面等于画在雾里。现在：
   *   ① 符文往外挪到 ±6.2（清气团块的外沿之外）；
   *   ② 线加粗到 0.9，颜色改成不透明；
   *   ③ 每道符加一个亮点当"起笔"，远看是几个金点，看得见。
   */
  if (look.runes > 0) {
    ctx.strokeStyle = tint;
    ctx.lineWidth = 0.9;
    const dot = (x: number, y: number): void => {
      ctx.fillStyle = tint;
      ctx.beginPath();
      ctx.arc(x, y, 0.55, 0, Math.PI * 2);
      ctx.fill();
    };
    const rune = (x: number, y: number, h: number, flip: number): void => {
      ctx.beginPath();
      ctx.moveTo(x, y);
      ctx.lineTo(x + flip * 0.6, y + h * 0.5);
      ctx.lineTo(x - flip * 0.3, y + h);
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(x + flip * 1.3, y + h * 0.12);
      ctx.lineTo(x + flip * 0.15, y + h * 0.38);
      ctx.stroke();
      dot(x, y);
    };
    /*
     * 十道符，分两层（用户 2026-12-12：「感觉有些少，可以多画一些」）。
     *
     * 内层 5 道贴着 ±5.4，外层 5 道在 ±7.2 —— 两层错开高度，
     * 读起来是"一圈环绕的咒文"，而不是左右各挂两张纸。
     * 高度也不对齐：人的高度在 -15.4 ~ -6.2，符在 -13.4 ~ -1.6 这一段，
     * 从肩一直散到脚下。
     */
    // 内层（左）
    rune(-5.4, top + 1.4, 2.8, -1);
    rune(-5.8, top + 4.6, 2.4, -1);
    rune(-5.2, top + 7.8, 2.6, -1);
    // 内层（右）
    rune(5.5, top + 0.8, 2.6, 1);
    rune(5.9, top + 4.0, 2.4, 1);
    // 外层（左）
    rune(-7.2, top + 3.0, 2.6, -1);
    rune(-7.6, top + 6.4, 2.2, -1);
    // 外层（右）
    rune(7.3, top + 2.2, 2.8, 1);
    rune(7.7, top + 5.6, 2.2, 1);
    rune(6.9, top + 8.6, 2.0, 1);
  }
}

/**
 * ② 头顶物：3 个光点（2 级）/ 金丹（3 级）/ 元婴（4 级起）。
 *
 * 位置在**头顶之上**——全格唯一没人占的地方（没地形、没阵营色、没血条）。
 *
 * ⚠️ 高度是量出来的，别凭感觉调：
 *     top（肩线）= -15.4，头中心 = -17.9，头顶含发髻 = -21.5 ~ -21.9。
 *   第一版写 `top - 4.6` = -20，正好落在头发里，整个标识被盖住，
 *   截图上完全看不见（2026-12-12 踩过一次）。
 *   现在给 `top - 7.6` = -23.0，再往上会顶到 hitTop（28）的框。
 */
export function drawRankMark(
  ctx: CanvasRenderingContext2D,
  look: RankLook,
  opts: { top: number; lean: number; robeHue: string },
): void {
  if (look.crown === 'none') return;
  const { top, lean } = opts;
  const tint = rankTint(opts.robeHue, look.hue);
  const cx = lean * 0.9;
  const cy = top - 7.6;
  const col = tint;

  if (look.crown === 'dots') {
    /*
     * 2 级筑基：三个光点，排成一道浅弧。
     *
     * **固定用金色**（用户 2026-12-12：「2 级光点颜色改成金色」）。
     * 不跟 tint 走：2 级的青色光点在青草地上几乎看不见，
     * 而金色在什么地形上都跳出来。从筑基开始"有丹"，用金色也说得通。
     */
    const g = '#f0c64a';
    for (const dx of [-1.7, 0, 1.7]) {
      // 外圈光晕：小点在深色地形上会糊掉，先垫一层淡的
      ctx.fillStyle = g + '45';
      ctx.beginPath();
      ctx.arc(cx + dx, cy + Math.abs(dx) * 0.5, 1.15, 0, Math.PI * 2);
      ctx.fill();
      // 实心点
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(cx + dx, cy + Math.abs(dx) * 0.5, 0.72, 0, Math.PI * 2);
      ctx.fill();
    }
    return;
  }

  if (look.crown === 'core') {
    /* 3 级金丹：一颗实心金珠 + 外圈一点光晕 */
    ctx.fillStyle = col + '38';
    ctx.beginPath();
    ctx.arc(cx, cy + 0.2, 2.4, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = col;
    ctx.beginPath();
    ctx.arc(cx, cy + 0.2, 1.35, 0, Math.PI * 2);
    ctx.fill();
    // 珠上的一点高光，让它像颗珠子而不是圆点
    ctx.fillStyle = 'rgba(255,255,255,0.85)';
    ctx.beginPath();
    ctx.arc(cx - 0.4, cy - 0.2, 0.45, 0, Math.PI * 2);
    ctx.fill();
    return;
  }

  /*
   * 4 级元婴：**一个紫色三角形**。
   *
   * 用户 2026-12-12：「这个元婴看着还是不对，不如直接画成紫色三角形」。
   *
   * 之前是「光晕 + 盘腿梯形 + 身子 + 头」拼出来的小人——四个部件在 1.7 倍上
   * 越拼越糊，远看就是一团金块。三角形反而更好：
   *   · 一个形状、一个颜色，缩到 5 像素也还是一个明确的三角形；
   *   · 三角形 + 紫，和 3 级那颗金珠在**形状和颜色上同时**区分开；
   *   · 5 级起元婴化元神（变成身后的金色剪影），所以这里只服务 4 级一级。
   *
   * 尖朝上：盘坐的人本来就是「上尖下宽」，这个方向也顺眼。
   */
  const tri = 3.0;          // 半宽
  const triH = 4.6;         // 高
  /*
   * 颜色跟**流派**走（用户 2026-12-12：「代表元婴的那个三角形…
   * 应该和流派主题色相配，现在看上去不搭配」）。
   *
   * 原来写死紫色：魔修的暗红袍旁边站一个紫三角、体修的土黄腰布顶上
   * 也顶个紫三角，读起来都像"贴上去的装饰"。
   * 现在用 rankTint(袍色, 境界色)——以流派色为底掺进境界色，两边都认得出。
   */
  const purple = tint;
  // 外圈光晕（先垫，让三角在浅色地面上有轮廓）
  ctx.fillStyle = purple + '30';
  ctx.beginPath();
  ctx.ellipse(cx, cy + triH * 0.45, tri * 1.5, tri * 1.15, 0, 0, Math.PI * 2);
  ctx.fill();
  // 三角本体：尖朝上，底边略圆（不是死直的等腰三角）
  poly(ctx, [
    [cx, cy - triH * 0.55],
    [cx + tri, cy + triH * 0.45],
    [cx + tri * 0.55, cy + triH * 0.56],
    [cx - tri * 0.55, cy + triH * 0.56],
    [cx - tri, cy + triH * 0.45],
  ], purple, shade(purple, -0.42), 0.55);
  // 左上受光的一条边：让平面三角看着有厚度，不是纸片
  poly(ctx, [
    [cx, cy - triH * 0.5],
    [cx - tri * 0.85, cy + triH * 0.4],
    [cx - tri * 0.2, cy + triH * 0.05],
  ], shade(purple, 0.34));
}

/**
 * ③ 七彩流光（8 级大乘专属）。
 *
 * 「这些光效全部在动，变成了七彩光效」——**动**是关键，
 * 但这里的画笔是**静态的**（同一帧画一次，没有时间参数可用）。
 *
 * 所以"动"用**静态画法暗示**：沿着一圈画出渐变的七色弧段，
 * 并且弧段**疏密不均、长短不一** —— 看起来像正在转。
 * 真要在棋盘上转起来，得靠 `index.ts` 每帧重绘（那是后面的事，
 * 现在先把形状定下来）。
 */
export function drawRainbow(ctx: CanvasRenderingContext2D, opts: { top: number; hemY: number }): void {
  const { top, hemY } = opts;
  const cy = (top + hemY) / 2;
  const rx = 6.6;
  const ry = (hemY - top) * 0.55;
  const hues = ['#ff6b6b', '#ffa94d', '#ffe066', '#69db7c', '#4dabf7', '#9775fa', '#f783ac'];
  // 不等分：起点和每段的跨度都不是同一把尺子，读起来才有"在转"的感觉
  const starts = [0.0, 0.62, 1.35, 2.0, 2.55, 3.3, 4.1];
  const spans = [0.52, 0.42, 0.6, 0.38, 0.5, 0.45, 0.55];
  for (let i = 0; i < hues.length; i++) {
    ctx.strokeStyle = hues[i] + 'a0';
    ctx.lineWidth = 0.85;
    ctx.beginPath();
    ctx.ellipse(0, cy, rx, ry, 0, starts[i]!, starts[i]! + spans[i]!);
    ctx.stroke();
  }
}
