/**
 * 修真扩展的五个修炼流派 —— 造型层。
 *
 * 五个人共用 `parts.ts` 的同一套骨架（腿 / 袍身 / 广袖 / 头 / 道冠），
 * **只在三处不同**：
 *   ① 手中之物（气团 / 剑 / 拳 / 血光 / 魂珠）—— 这是远看最认得出的东西
 *   ② 袍色与描边
 *   ③ 有没有袍子（体修赤膊）
 *
 * ── 为什么只有五个人 ──────────────────────────────────────────────────
 * 一个单位 = 一个人，**不是两个人**。仓库里"两个人错开站位"那套（`unitPair`）
 * 只用在青铜/铁器的廉价步兵上，靠人数表现"炮灰"。法系与精英全是单人
 * （看 `paintPriest` / `paintWitch` / `paintBard`）。修士属于后者。
 *
 * ── 朝向 ─────────────────────────────────────────────────────────────
 * 一律画成朝右，朝左由 `paintAngledUnit` 的 `scale(facing, 1)` 镜像。
 * 见 `parts.ts` 顶部的"朝向"一节。
 */
import type { AngledUnitPaintOpts } from '../angled-units.ts';
import { getAngledUnitTeamPalette } from '../angled-units.ts';
import {
  BODY, poly, seg, shade, drawLegs, drawDanglingLegs, drawHead, drawRobedBody,
  drawCrown, drawRankAura, drawRankMark, rankOf, lookOf, rankTint,
} from './parts.ts';

/** 上身前倾量：和 parts.ts 保持一致（剑士 0.6 / 牧师 0，取 0.5 站得直） */
const LEAN = 0.5;
/**
 * 御空时整人上浮多少。
 *
 * 引擎在 air 时把**定位环**画在脚下 10.2（那是地面格的位置，告诉玩家在打哪一格）。
 * 这里 5.4 是"人离开地面"的高度。云画在脚底（见下面的 air 分支）。
 */
const LIFT = 5.4;

const SKIN_LIT = '#e6c09a';
const SKIN_SHADE = '#c1946c';
const EDGE = 'rgba(38,32,26,0.75)';

/** 一套袍色 */
interface RobeColors {
  /** 主色 */
  robe: string;
  /** 描边色（魂修用冷灰） */
  edge: string;
}

/**
 * 元神剪影用的金色。
 *
 * 单独列一份而不是复用某个流派的袍色：剪影要在**任何**流派的兵身上都读成
 * "金色元神"，不能因为本人是魔修就变成红剪影。
 */
const GOLD = { robe: '#ffd75e', edge: '#a97d12' } as const;

const ROBES: Record<string, RobeColors> = {
  qi: { robe: '#7fa8c9', edge: EDGE },       // 炼气士：素青
  sword: { robe: '#c2cfdd', edge: EDGE },    // 剑修：银白
  fist: { robe: '#a8865c', edge: EDGE },     // 体修：土黄（只有腰布）
  blood: { robe: '#8e3040', edge: EDGE },    // 魔修：暗红
  soul: { robe: '#9fb8c4', edge: '#7d97a4' }, // 魂修：灰蓝 + 冷描边
};

/**
 * 画一个修士的完整流程。五个流派都走这里，`hand` 是唯一的差异点。
 *
 * @param key    流派 key（ROBES 的键）
 * @param hand   画"手里之物"的回调，拿到几个关键 y 坐标与上浮量
 * @param bare   赤膊（体修）：不画袍身，只画腰布
 */
function paintCultivator(
  ctx: CanvasRenderingContext2D,
  opts: AngledUnitPaintOpts,
  key: keyof typeof ROBES,
  hand: (c: CanvasRenderingContext2D, y: { chest: number; waist: number; hip: number }) => void,
  /** 画在人**背后**的东西（血雾、光晕），在腿之前调用 */
  back?: (c: CanvasRenderingContext2D, y: { chest: number; waist: number; hip: number }) => void,
  bare = false,
  /**
   * 剪影模式：同一个函数画出来的人，但**所有颜色换成金色**。
   *
   * 用途只有一个——5 级化神的元神：把 paintCultivator 递归调一次，
   * 平移一段距离、调成半透明，就得到一个**和本人完全同形**的金色剪影。
   * 不再自己概括人形（那种画法怎么调都不像人）。
   */
  silhouette = false,
): void {
  const rank = rankOf(opts);
  const look = lookOf(rank);
  const air = opts.airborne;
  const { robe: baseRobe, edge: baseEdge } = ROBES[key]!;
  const ghost = key === 'soul';

  /*
   * ── 元神剪影：**用同一个函数再画一遍**，只把颜色换成金色 ──────────
   *
   * 用户 2026-12-12：「我现在看这个剪影和前面的人形不一样，
   * 我的意思就是完全相同的剪影，然后后面的金色剪影错位一些。」
   *
   * 上一版剪影是"头 + 梯形 + 摆"三段概括——那当然不像人。
   * 现在不另画：**整个 paintCultivator 递归调自己一次**，
   * 所有颜色从金色派生（袍色是唯一的颜色源，见 ROBES 的用法），
   * 于是画出来的形状和前面那个人**一模一样**，只是偏开、只是金色。
   *
   * 递归有终点：`silhouette` 为真时不再往下递归。
   */
  const robe = silhouette ? GOLD.robe : baseRobe;
  const edge = silhouette ? GOLD.edge : baseEdge;

  /*
   * ⚠️ **自定义画笔必须自己做 translate + scale。**
   *
   * `paintAngledUnit` 里 `if (custom) return custom(ctx, opts)` 是在
   * `ctx.translate(x, y)` / `ctx.scale(scale, scale)` **之前**返回的
   * （见 `angled-units.ts:476`），所以核心不会替我们摆好位置。
   * 少了这两句，整个兵会画在画布左上角、而且只有 1 倍大——
   * 2026-12-11 在这上面查了三轮（先怀疑注册、再怀疑存档、最后怀疑坐标），
   * 实际上 `drawUnit` 调了 24 次、坐标全对，就是画在了看不见的地方。
   *
   * 参照 `src/prototypes/militia-styles-art.ts` 的自定义画笔，它们都自己 translate。
   */
  ctx.save();
  ctx.translate(opts.x, opts.y);
  ctx.scale(opts.scale, opts.scale);

  /*
   * ── 先把**元神剪影**画掉（5 级化神起）──────────────────────────
   *
   * 做法：**把 paintCultivator 递归调一次**，`silhouette = true`。
   * 同一个函数、同一套骨架、同一个手里之物 —— 画出来的人和本人**完全同形**，
   * 只是所有颜色换成金色（颜色唯一的源头是 robe，见上面那行）。
   *
   * 上一版剪影是"头 + 梯形 + 摆"自己概括的，怎么调都不像人。
   * 用户原话：「这个剪影和前面的人形不一样，我的意思就是完全相同的剪影」。
   *
   * 偏移量：5 级明显偏开（元神出窍），7 级几乎重合（元神归位）。
   * 递归在 `silhouette` 为真时立刻返回，不会无限套。
   */
  /*
   * ── ⑦ 合体境（7 级）：**金色描边人体轮廓**（2026-12-12 用户）─────────
   *
   * 「元神和肉身合体了，就用金色描边人体轮廓来体现这个效果」
   * 「合体境的元神已经合体了，所以不应该画出那个剪影」
   *
   * ⚠️ 这一层**不能改变坐标系**。
   *
   * 上一版我在这里写了一串 translate(-x,-y) / scale(1/k) / translate(x,y)，
   * 想以脚底为原点放大，但那些变换互相抵消，最后只剩一个 scale(1/k)—— 
   * 于是递归里 paintCultivator 自己再 translate(opts.x, opts.y) 时，
   * 坐标被错误地缩放了，人**跟着地图旋转乱跑**（用户：也随着旋转地图到处跑）。
   *
   * 现在换个写法：**只做一次相对缩放**，不动平移。
   * 递归里 paintCultivator 自己会 translate(opts.x, opts.y)，
   * 我们只把 scale 调大一点点——两个 scale 相乘（k × grow / k = grow），
   * 位置完全不动，只是人变大一圈。
   * 这跟以脚底放大不完全一样，但描边的目的只是让外沿多出一圈金，
   * 上下各长一点反而更像罩住整个人。
   */
  /*
   * ═══ 合体境 / 大乘境的「发光壳」（2026-12-12 第五版，性能与动画的落点）═══
   *
   * 走过三条路，记清楚为什么最后是这一条：
   *
   * ① 整体放大 10% —— 错。放大只能往外长，脚底没边（用户报过）。
   * ② 八向 × 三层（24 遍）—— 对，但每画一个 8 级修士等于画 24 个人。
   *    实测 0.22 ms/次，10 个修士 2.2 ms/帧（60fps 预算 16.7 ms，其实扛得住）。
   *    但 8 级要做**每帧变色**的动画，24 遍 × 60fps 不划算。
   * ③ 发光壳 —— **0.018 ms/次，比 24 遍快 12 倍**。
   *
   * 发光壳怎么画（关键是"人不变色"）：
   *   先用 shadowBlur 把**整个人形**画一遍——阴影会糊成一大团光；
   *   再把正常的人画上去盖住中间。
   *   结果：人保持自己的颜色，光只留在轮廓外面。
   *
   * ⚠️ 变换顺序照抄元神那层（矩阵验证过）：
   *    scale(1/k) → translate(-x,-y) → 递归
   * 顺序写反会让位置翻倍，表现是"随地图旋转到处飘"。
   *
   * @param colors 一到两个颜色。大乘期每帧换一组 → 就是"七彩流动"。
   */
  const tint = rankTint(baseRobe, look.hue);
  /**
   * 发光壳：先用 shadowBlur 把人形糊成一团光，再把正常人盖上去。
   *
   * ⚠️ **强度必须写在 shadowColor 的 alpha 里，不能写在 globalAlpha 里**
   * （2026-12-12 用对比图验证过）。
   *
   * 原因是 shadowBlur 要拿人形当投射源：globalAlpha 降到 0.55 时，
   * 人只上了 55% 的墨，**投出来的阴影也只有 55%**，最后再叠一遍正常人，
   * 那点光几乎被盖没了——这就是发光壳还是很淡，看不出来的真正原因。
   * （前一轮我还在加层数、加 blur，方向就错了。）
   *
   * 现在人始终满不透明，强度全靠 shadowColor 的 rgba。
   *
   * @param layers [模糊半径, shadowColor]，由外到内。半径大的是晕，小的是芯。
   */
  const glowShell = (layers: ReadonlyArray<readonly [number, string]>): void => {
    const k = opts.scale;
    ctx.save();
    ctx.scale(1 / k, 1 / k);
    ctx.translate(-opts.x, -opts.y);
    for (const [blur, color] of layers) {
      ctx.save();
      ctx.shadowColor = color;
      // shadowBlur 不随透视缩放走，所以手动乘 scale——远格子的小人要有小一点的光
      ctx.shadowBlur = blur * k;
      paintCultivator(ctx, opts, key, hand, undefined, bare, true);
      ctx.restore();
    }
    // 正常的人盖住中间：光只留在外面，人本身保持原色
    paintCultivator(ctx, opts, key, hand, undefined, bare, true);
    ctx.restore();
  };

  /** 把一个 16 进制色转成带 alpha 的 rgba 字符串（发光强度用）。 */
  const withAlpha = (hex: string, a: number): string => {
    const n = parseInt(hex.slice(1), 16);
    return `rgba(${(n >> 16) & 255}, ${(n >> 8) & 255}, ${n & 255}, ${a})`;
  };

  if (!silhouette && look.glow) {
    /*
     * 8 级大乘：**七彩流动**。
     *
     * 颜色沿色相环走，每帧取两个相差约 1/3 圈的颜色（一个做外晕、一个做内芯），
     * 时间一跑，两团光就交替着变——读起来是"光在身上流"。
     *
     * `opts.time` 由渲染层每帧传进来（水面动画已经在用同一个时钟）。
     * 速度 0.35 圈/秒：一圈约 3 秒，比"闪"慢、比"呼吸"快，是霓虹的节奏。
     */
    const t = opts.time ?? 0;
    const hue = (t * 0.35) % 1;
    const h1 = Math.round(hue * 360);
    const h2 = Math.round(((hue + 0.36) % 1) * 360);
    /*
     * 三层（外晕 → 中 → 亮芯），和合体那三层同构，只是颜色每帧在变。
     * 强度全写在 hsla 的 alpha 里，人本身始终满不透明——见 glowShell 的说明。
     */
    glowShell([
      [80, `hsla(${h1}, 95%, 62%, 0.6)`],
      [54, `hsla(${h2}, 95%, 62%, 0.85)`],
      [32, `hsla(${h1}, 95%, 66%, 1)`],
      [16, `hsla(${h2}, 100%, 78%, 1)`],
      [8, `hsla(${h1}, 100%, 90%, 1)`],
    ]);
  } else if (!silhouette && look.outline) {
    /*
     * 7 级合体：金色发光壳。
     *
     * 「元神和肉身合体了」——身体外面包一层金光。
     * 用流派调和过的金色（rankTint），不是死金，和袍色搭得上。
     */
    /*
     * 三层，由外到内（用户连报两次「不够明显」，这次按对比图给的量）：
     *   blur 46 / alpha 0.55  大范围晕，把轮廓铺开
     *   blur 22 / alpha 0.9   中圈，光的本体
     *   blur 10 / alpha 1     贴边亮芯，这是发光读出来的关键
     *
     * 强度全写在 shadowColor 的 rgba 里——**不能用 globalAlpha**，
     * 那会同时削弱投射源，光反而更淡（踩过，见 glowShell 注释）。
     */
    /*
     * **四层 + 白芯**（用户 2026-12-12：「再亮一些，现在虽然能看出来但是不够亮不够多」）。
     *
     * 前一轮是三层（46/22/10），边上亮但外面那圈晕不够远、不够厚。
     * 现在按对比图（.tmp/glow-levels.png 第 4 个）加厚：
     *   80 半径 / 0.6   最外的柔晕，把光铺到一格之外
     *   54 / 0.85       外层
     *   32 / 1          中层（从这里开始满强度）
     *   16 / 1          贴着人形的一道亮边
     *   白芯 blur 8     人形轮廓上那圈偏白的芯——这是发光读出来的关键，
     *                   只有金色会像罩了个黄罩子，加一点白才像光
     */
    glowShell([
      [80, withAlpha(tint, 0.6)],
      [54, withAlpha(tint, 0.85)],
      [32, withAlpha(tint, 1)],
      [16, withAlpha(tint, 1)],
      [8, withAlpha('#fff6c8', 1)],
    ]);
  }

  if (!silhouette && look.spirit > 0) {
    /*
     * ── ⑤⑥ 元神剪影（只在 5 级化神、6 级返虚）──────────────────────
     *
     * ⚠️ **坐标只能动一次**（2026-12-12 第三次修这个）。
     *
     * 前几版的问题都一样：我在这一层改了坐标系（translate(-x,-y)、scale(1/k)…），
     * 而递归进去的 paintCultivator 自己又会 translate(opts.x, opts.y) + scale(scale)，
     * 两次叠起来 → 位置随 x/y 变动，**转地图时到处飘**。
     *
     * 现在只做一件最简单的事：**平移一个屏幕上的固定像素距离**。
     *   - 外层已经 translate(opts.x, opts.y) + scale(k)；
     *   - 这里 translate(offX / k, 0)：除以 k 是把它还原成屏幕像素，
     *     所以不管这一格被透视缩了多少，位移都相同；
     *   - 然后递归，它自己那套变换正好接上，位置不重复计算。
     *
     * 偏移方向固定朝左（-x），不跟着相机转——元神是贴在身后的影子，
     * 转到哪个角度都该在同一个相对位置。
     */
    /*
     * 变换顺序是**数学验证过的**，别改（2026-12-12 用矩阵算了一遍）：
     *
     *   scale(1/k)        → 撤掉本层的缩放，回到屏幕像素尺度
     *   translate(-x,-y)  → 撤掉本层的平移，回到单位局部原点
     *   translate(off, 0) → 在屏幕像素上加偏移（-2.6 就是 -2.6 像素）
     *   递归              → 它自己 translate(x,y) + scale(k)，正好补齐
     *
     * 验证：x=100, k=0.9 时最终平移 = 97.4 = 100 - 2.6 ✓
     * 顺序写反（先 translate(-x,-y) 再 scale(1/k)）会得到 187.4，**位置翻倍**，
     * 表现就是转地图时到处飘。
     */
    ctx.save();
    ctx.scale(1 / opts.scale, 1 / opts.scale);
    ctx.translate(-opts.x, -opts.y);
    ctx.translate(-2.6, 0);
    ctx.globalAlpha = 0.62;
    paintCultivator(ctx, opts, key, hand, undefined, bare, true);
    ctx.restore();
  }

  if (silhouette) {
    /* 剪影模式：只画人形本体，不画脚下的阵营环（那是真人的） */
  } else if (!air) {
    /* 阵营/选中/受击的脚底光环。核心只在走内置画笔时画，这里得自己补。 */
    const pal = getAngledUnitTeamPalette(opts.owner, opts.dim);
    const rx = opts.selected || opts.target ? 11.0 : 9.8;
    const ry = opts.selected || opts.target ? 4.6 : 4.2;
    ctx.beginPath();
    ctx.ellipse(0, 0.5, rx, ry, 0, 0, Math.PI * 2);
    ctx.fillStyle = opts.selected
      ? 'rgba(210, 236, 248, 0.58)'
      : opts.target
        ? 'rgba(248, 224, 214, 0.58)'
        : pal.ringFill;
    ctx.fill();
    ctx.strokeStyle = opts.selected ? '#1f6c96' : opts.target ? '#c4322b' : pal.ring;
    ctx.lineWidth = opts.selected || opts.target ? 1.75 : 1.05;
    ctx.stroke();
  } else {
    /*
     * ── 御空：脚下托一团云雾 ────────────────────────────────────────
     *
     * 用户 2026-12-12：「理论上应该是腾云驾雾。」
     *
     * 光把人抬起来、腿垂下来，读出来的是"吊威亚"，不是"腾云"——
     * 因为脚下什么都没有，人像是被一根看不见的线吊在半空。
     * 引擎在脚下 10.2 处只画了一个虚线定位环（那是给玩家看格子的），
     * 它不能被当成云。
     *
     * 所以这里在**脚下（局部原点往下 3~7）**画一组边缘发散的云团：
     *   ① 三团错开的椭圆，最外一层最淡最散——团块而不是一个椭圆（同心圆读成模糊的球）；
     *   ② 云的颜色取这个流派+境界的 tint：白里带一点主题色，看着"仙气属于这个人"；
     *   ③ 云往上翻的几缕薄雾，让"托着"有方向。
     *
     * 云的形状不做动画（这个文件的画笔是静态的）；动的是引擎那边的定位环和静帧。
     * 云画在人物**之前**的这里（局部原点），所以人物压在云上——是"站在云里"。
     */
    /*
     * 云画在哪：**脚底**。
     *
     * 腿用的是站姿那套固定骨架（胯 -7.8 → 脚 0），整个人抬 LIFT，
     * 所以脚在 y = -LIFT = -5.4。云就压在这一带，正好托住脚掌。
     * 改 LIFT 这里自动跟着走（`footY` 是一个式子，不是写死的数）。
     */
    /*
     * 云的颜色。
     *
     * 平时取这个流派+境界的 tint（白里带一点主题色，"仙气属于这个人"）。
     *
     * **9 级渡劫例外：云是七彩流动的**（2026-12-12 用户：
     * 「把 9 级脚下的云颜色都改成 8 级光芒那样的 7 彩动效」）。
     * 色相跟 8 级发光壳用同一个时钟（`opts.time`）和同一个速度（0.35 圈/秒），
     * 所以这两级看起来是同一套"时间"在推——都是"天地异色"，不是两个独立的动画。
     *
     * 注意不能直接用 `look.rainbow`：那个字段是 8 级大乘的（它的七彩在发光壳上），
     * 9 级渡劫的 rainbow 是 false。这里按等级判断。
     */
    const tint = rankTint(baseRobe, look.hue);
    const rainbowCloud = rank >= 9;
    const t = opts.time ?? 0;
    const hueTurn = (t * 0.35) % 1;
    /** 云的一团：七彩时按 (色相偏移, 亮度%) 取色，否则用 tint + 十六进制透明度 */
    const cloudFill = (offset: number, light: number, alphaHex: string): string => {
      if (!rainbowCloud) return tint + alphaHex;
      const h = Math.round(((hueTurn + offset) % 1) * 360);
      const a = parseInt(alphaHex, 16) / 255;
      return `hsla(${h}, 95%, ${light}%, ${a.toFixed(3)})`;
    };
    const footY = -LIFT;
    const cloud: Array<[number, number, number, number, string]> = [
      [0.0, footY + 1.4, 13.0, 4.4, '3d'],
      [-7.6, footY + 0.6, 6.0, 2.7, '36'],
      [7.4, footY + 0.7, 5.8, 2.6, '36'],
      [-1.0, footY + 0.3, 7.6, 2.6, '52'],
      [3.8, footY + 2.2, 4.6, 2.0, '3d'],
      [-4.2, footY + 2.4, 4.4, 1.9, '3d'],
    ];
    /*
     * 每一团给不同的色相偏移（0 / 1/6 / 2/6 …），相邻两团差 60°——
     * 这样整片云本身就是一道展开的彩虹，而不是"整团云一起变色"。
     * 加上时间在走，相邻的颜色还会互相超越，读起来是"光在云里流"。
     */
    cloud.forEach(([cx, cy, rx, ry, a], i) => {
      ctx.beginPath();
      ctx.ellipse(cx, cy, rx, ry, 0, 0, Math.PI * 2);
      ctx.fillStyle = cloudFill(i / 6, 62, a);
      ctx.fill();
    });
    /*
     * 七彩时再刷一层**更高饱和的实色云**（不是描边）。
     *
     * 只靠上面那层半透明的云，缩小到棋盘尺寸后颜色会被背景吃掉，
     * 看起来还是"灰白一团"。这一层不加 alpha，但**比云本身小一圈**，
     * 所以不会盖成一整块色饼——它落在云团内部，读出来是"云里有颜色"。
     * 每条云给不同的色相，整片就是一道展开的彩虹。
     */
    if (rainbowCloud) {
      const inner: Array<[number, number, number, number]> = [
        [0.0, footY + 1.2, 8.4, 2.8],
        [-5.0, footY + 0.5, 3.8, 1.7],
        [4.8, footY + 0.6, 3.6, 1.6],
      ];
      inner.forEach(([cx, cy, rx, ry], i) => {
        ctx.beginPath();
        ctx.ellipse(cx, cy, rx, ry, 0, 0, Math.PI * 2);
        const h = Math.round(((hueTurn + i * 0.33) % 1) * 360);
        ctx.fillStyle = `hsla(${h}, 100%, 64%, 0.42)`;
        ctx.fill();
      });
    }
    // 白芯：脚底一片更亮的白，读成"云是白的、被人的气染了一层色"
    ctx.beginPath();
    ctx.ellipse(0.2, footY + 0.9, 8.6, 2.9, 0, 0, Math.PI * 2);
    ctx.fillStyle = rainbowCloud
      ? `hsla(${Math.round(((hueTurn + 0.18) % 1) * 360)}, 100%, 82%, 0.62)`
      : 'rgba(255, 255, 255, 0.66)';
    ctx.fill();
    ctx.beginPath();
    ctx.ellipse(-0.8, footY - 0.1, 5.0, 1.9, 0, 0, Math.PI * 2);
    ctx.fillStyle = rainbowCloud
      ? `hsla(${Math.round(((hueTurn + 0.52) % 1) * 360)}, 100%, 88%, 0.48)`
      : 'rgba(255, 255, 255, 0.50)';
    ctx.fill();
    // 往上翻的薄雾（托起的方向感）
    ctx.beginPath();
    ctx.ellipse(-5.4, footY - 1.2, 2.4, 3.2, -0.28, 0, Math.PI * 2);
    ctx.fillStyle = cloudFill(0.33, 70, '32');
    ctx.fill();
    ctx.beginPath();
    ctx.ellipse(5.5, footY - 1.0, 2.2, 3.0, 0.26, 0, Math.PI * 2);
    ctx.fillStyle = cloudFill(0.66, 70, '32');
    ctx.fill();
  }

  // 朝右画；朝左由 facing 镜像
  ctx.save();
  ctx.scale(opts.facing, 1);

  const lift = air ? LIFT : 0;
  const top = BODY.chest - lift;
  const waistY = BODY.waist - lift;
  const hipY = BODY.hip - lift;
  const headY = BODY.headY - lift;
  const hemY = BODY.hemBot - lift;   // 下摆下沿（照剑士 -6.2）

  /* ① 投影：御空的影子由引擎在脚下 10.2 处画，这里只管落地时。剪影不投影。 */
  if (!air && !ghost && !silhouette) {
    ctx.fillStyle = 'rgba(26, 22, 16, 0.34)';
    ctx.beginPath();
    ctx.ellipse(1.4, 0.5, 5.2, 2.0, 0.12, 0, Math.PI * 2);
    ctx.fill();
  }

  const mid = shade(robe, -0.10);
  const lite = shade(robe, 0.14);

  /* ①·五 背后的东西（灵环、血雾）。必须画在身体之前，否则会盖住衣服 */
  /*
   * 顺序有讲究：**灵环在最里，血雾在外面**。
   * 灵环比人还大一圈，血雾又比灵环大——先环后雾，雾才是"裹着"的；
   * 反过来雾会被环切出一道整齐的边，像两个图层贴在一起。
   */
  // 剪影只是一层形状，不重复画头顶物、清气、血雾（那是本人的）
  if (!silhouette) {
    drawRankMark(ctx, look, { top, lean: LEAN, robeHue: baseRobe });
    back?.(ctx, { chest: top + 4.2, waist: waistY, hip: hipY });
  }

  /* ② 腿 */
  if (air) {
    // 和站姿完全同一条腿，只是整体跟着人上浮（见 drawDanglingLegs）
    if (!bare) drawDanglingLegs(ctx, mid, lite, edge, hipY);
    else drawDanglingLegs(ctx, SKIN_SHADE, SKIN_LIT, edge, hipY);
  } else if (!ghost) {
    // 体修赤腿、别人穿裤
    drawLegs(ctx, bare ? SKIN_SHADE : shade(robe, -0.34),
              bare ? SKIN_LIT : shade(robe, -0.12), edge, bare ? 1.1 : 0.95);
  }

  /* ③ 身子 */
  if (bare) {
    drawBareBody(ctx, lift, waistY, top, air);
  } else {
    drawRobedBody(ctx, robe, edge, { air, ghost, top, lean: LEAN });
  }

  /* ④ 头 + 道冠 */
  ctx.save();
  ctx.translate(LEAN * 1.1, 0);
  drawHead(ctx, 0, headY, SKIN_LIT, SKIN_SHADE, edge);
  // 道冠：有修为才束髻（凡人披发），这是身体上的标识，和头顶物不冲突
  drawCrown(ctx, 0, headY, robe, edge, look.qi > 0 ? 2 : 0);
  ctx.restore();

  /* ⑤ 手里之物 */
  hand(ctx, { chest: top + 4.2, waist: waistY, hip: hipY });

  /* ⑥ 境界外挂 */
  if (!silhouette) {
    drawRankAura(ctx, look, { top, hemY, robeHue: baseRobe });
    /*
     * 8 级**不再画那个七彩环**（用户 2026-12-12：「大乘期有后面的动态光效了，
     * 就不需要那个七彩环了」）。七彩现在由身后的**发光壳**表现（见上面的 glow 分支），
     * 那是真的在动的；原来那个七彩环是静态的七段弧，留着只会和动态光打架。
     */
  }

  ctx.restore();
  ctx.restore();
}

/**
 * 体修的上身：赤膊。
 *
 * 轮廓必须"前胸外凸、后背内收、腰收细"，否则就是一块贴上去的板子
 * （第一版就是这么崩的——四个点几乎构成平行四边形）。
 */
function drawBareBody(
  ctx: CanvasRenderingContext2D,
  lift: number,
  waistY: number,
  top: number,
  air: boolean,
): void {
  const shHalf = 4.15;   // 体修肩最宽（比袍子兵宽一档，练的就是身体）
  void air;
  // 侧身轮廓：后肩低 → 后颈 → 前肩高 → 前胸凸 → 收腹 → 后腰
  poly(ctx, [
    [-shHalf + LEAN * 0.55, top + 1.6],   // 后肩
    [0.2 + LEAN * 0.8, top - 0.8],        // 后颈
    [shHalf + LEAN, top + 0.6],           // 前肩
    [3.0 + LEAN, top + 3.6],              // 前胸（外凸）
    [2.0, waistY - 0.8],                  // 前腰
    [-2.2, waistY - 0.8],                 // 后腰
    [-2.0 + LEAN * 0.55, top + 4.8],      // 后背
  ], SKIN_LIT, EDGE, 0.5);
  // 前胸暗面（背光侧）
  poly(ctx, [
    [shHalf + LEAN, top + 0.6], [3.0 + LEAN, top + 3.6],
    [2.0, waistY - 0.8], [0.8 + LEAN, top + 1.4],
  ], SKIN_SHADE);
  // 胸肌下沿
  seg(ctx, -1.8 + LEAN * 0.5, top + 4.0, 1.9 + LEAN * 0.8, top + 3.4, shade(SKIN_LIT, -0.26), 0.42);
  // 腹肌中线
  seg(ctx, 0.2 + LEAN * 0.6, top + 4.8, 0.0, waistY - 1.0, shade(SKIN_LIT, -0.18), 0.34);

  // 腰布：画在躯干之后（盖住腰以下）
  const midC = shade('#a8865c', -0.10);
  poly(ctx, [
    [-2.3, waistY - 0.9], [2.1, waistY - 0.9],
    [2.9, waistY + 3.4], [-2.9, waistY + 3.4],
  ], midC, EDGE, 0.52);
  poly(ctx, [[-2.1, waistY - 0.7], [0.5, waistY - 0.7], [0.1, waistY + 3.2], [-2.7, waistY + 3.2]], shade('#a8865c', 0.12));
  seg(ctx, -2.9, waistY + 3.1, 2.9, waistY + 3.1, '#d6b45e', 0.55);
  void lift;
}

/* ═══════════════════════════ 五个流派 ═══════════════════════════ */

/** 炼气士：伸出一条手臂，手掌端着一团灵气（球离身体要有一臂的距离） */
export function paintQiCultivator(ctx: CanvasRenderingContext2D, opts: AngledUnitPaintOpts): void {
  paintCultivator(ctx, opts, 'qi', (c, y) => {
    /*
     * 2026-12-12 用户：'光球不要距离身体太近，伸出一只手端着光球就行了'。
     * 原来球在 x=5.2、袖口在 4.3，贴着袖子长在身上；而且只有一块'托掌'，
     * 没有手臂。现在补一条从肩到掌的完整手臂，球推到 x=6.6（离肩接近两个身位）。
     */
    const shoulderX = 2.6;              // 肩关节
    const shoulderY = y.chest - 1.2;
    const elbowX = 4.4;
    const elbowY = y.chest + 2.4;
    const palmX = 5.9;
    const palmY = y.chest + 1.4;
    const ballX = 6.7;                  // 气团中心（掌外侧）
    const ballY = palmY - 0.6;

    /* 大臂：肩 → 肘（上臂往下斜） */
    poly(c, [
      [shoulderX, shoulderY], [shoulderX + 1.3, shoulderY + 0.4],
      [elbowX + 0.5, elbowY - 0.6], [elbowX - 0.75, elbowY - 0.9],
    ], SKIN_LIT, EDGE, 0.44);
    /* 小臂：肘 → 掌（往前伸，抬起） */
    poly(c, [
      [elbowX - 0.6, elbowY - 0.9], [elbowX + 0.55, elbowY - 0.5],
      [palmX + 0.3, palmY + 0.8], [palmX - 0.6, palmY + 1.1],
    ], SKIN_LIT, EDGE, 0.44);
    /* 小臂的背光面（下沿） */
    poly(c, [
      [elbowX - 0.5, elbowY - 0.85], [elbowX + 0.4, elbowY - 0.5],
      [palmX + 0.1, palmY + 0.95], [palmX - 0.5, palmY + 1.0],
    ], SKIN_SHADE);
    /* 手掌：摊开托着球 */
    poly(c, [
      [palmX - 0.7, palmY + 0.6], [palmX + 0.7, palmY + 0.2],
      [palmX + 0.9, palmY - 0.9], [palmX - 0.5, palmY - 0.6],
    ], SKIN_LIT, EDGE, 0.42);

    /* 气团（在掌上方外侧，不碰袖口） */
    c.beginPath();
    c.arc(ballX, ballY, 1.9, 0, Math.PI * 2);
    c.fillStyle = '#7fa8c9';
    c.fill();
    c.strokeStyle = shade('#7fa8c9', -0.34);
    c.lineWidth = 0.55;
    c.stroke();
    /* 高光 */
    c.beginPath();
    c.arc(ballX - 0.4, ballY - 0.5, 0.85, 0, Math.PI * 2);
    c.fillStyle = 'rgba(255,255,255,0.72)';
    c.fill();
    /* 绕着转的灵气颗粒（拉大半径，看得出是'悬在外面'） */
    c.fillStyle = shade('#7fa8c9', 0.22);
    c.beginPath(); c.arc(ballX + 2.1, ballY - 1.9, 0.4, 0, Math.PI * 2); c.fill();
    c.beginPath(); c.arc(ballX - 2.0, ballY - 2.1, 0.34, 0, Math.PI * 2); c.fill();
    c.beginPath(); c.arc(ballX + 1.3, ballY + 1.9, 0.3, 0, Math.PI * 2); c.fill();
  });
}

/** 剑修：长剑斜背在身后，柄从后肩探出，剑尖高过头顶（不拿手上） */
export function paintSwordCultivator(ctx: CanvasRenderingContext2D, opts: AngledUnitPaintOpts): void {
  /*
   * 剑背在**身体后侧**，不跨过身体。
   *
   * 2026-12-12 用户：'剑从头上斜着穿出去，看上去不像在背上的'。
   * 原因：上一版让剑从左后腰(x=-3)斜穿到右肩头(x=+3.5)，**横跨整个身体**，
   * 所以看着像穿过去。真正背剑是：
   *   鞘贴着后背左侧竖直略斜（x 全程在 -1.5 ~ -3.5 之间，不越过身体中线），
   *   只有剑柄从肩头(左上方)露出来，刃口在鞘里、不单独露一截。
   * 因为人朝右，被背在背上 = 在我们看到的这一侧是'身体之后'，
   * 所以剑全部画在 x<=0 的那半边（左半边＝身体后方）。
   */
  paintCultivator(ctx, opts, 'sword', (c, y) => {
    /* 前手：从袖口伸出来扶着肩带（不抓剑，剑在背后） */
    poly(c, [
      [1.5, y.chest + 0.6], [2.7, y.chest + 1.1],
      [2.4, y.chest + 2.6], [1.3, y.chest + 2.2],
    ], SKIN_LIT, EDGE, 0.42);
  }, (c, y) => {
    const sh = y.chest - 4.2;          // 肩线 -15.4
    /*
     * 背剑的几何（用户 2026-12-12 最终定的，三句话合起来就是一把斜跨背剑）：
     *   · 柄在肩头
     *   · 剑尖**从身体另一侧朝斜下方穿出去**
     *   · 柄不能在头上
     *
     * 所以整把剑是**斜跨后背的一条对角线**：
     *   **右上(柄，肩头)  →  左下(尖，腰后外侧)**
     *
     * 之前几次都画成"柄在左下、尖在右上"，方向反了——那样尖会从头顶上方
     * 伸出去，看着像举着剑。真正的背剑，尖是往**下**的，从腰后穿出来。
     */
    // 柄：右肩头（人朝右，所以右肩在画面右侧、肩线稍上）
    // 剑要够长：从肩头一路斜到膝下，短了就像匕首（用户 2026-12-12：'太短了'）
    const pommelY = sh - 1.6;          // = -17.0，肩头高度，远低于头顶(-21.5)
    const pommelX = 4.6;
    // 剑格：柄与鞘的交界，在右肩靠内一点
    const guardY = sh + 1.6;           // = -13.8
    const guardX = 2.4;
    // 剑尖：从左下腰后一路穿到膝下外侧（比下摆还低，才够长剑的气派）
    const tipY = sh + 12.4;            // = -3.0，接近脚踝
    const tipX = -7.0;

    /*
     * 剑鞘：斜跨后背，从右上(鞘口，接剑格)到左下(鞘尾，腰后)。
     * 它整根在身体**背后**，所以由袍子盖住中段，只露两头。
     */
    const sheath: Array<[number, number]> = [
      [guardX + 0.15, guardY - 0.6], [guardX - 0.75, guardY + 0.1],
      [-3.6, sh + 6.4], [-2.7, sh + 7.0],
    ];
    poly(c, sheath, '#6d7a87', '#414c57', 0.5);
    /* 鞘的受光面（朝上那一条亮边） */
    poly(c, [
      [guardX + 0.1, guardY - 0.5], [guardX - 0.2, guardY - 0.15],
      [-3.0, sh + 6.7], [-3.5, sh + 6.5],
    ], '#8b98a5');
    /* 鞘箍两道 */
    seg(c, 0.6, sh + 2.2, 1.4, sh + 2.6, '#a98536', 0.72);
    seg(c, -2.2, sh + 5.4, -1.5, sh + 5.8, '#a98536', 0.68);
    /* 鞘尾金属包头（左下，腰后） */
    poly(c, [
      [-2.7, sh + 6.9], [-3.6, sh + 6.3],
      [-3.95, sh + 7.1], [-3.0, sh + 7.6],
    ], '#8b6f3c', '#5e4a26', 0.4);

    /* 露出的剑尖：从鞘尾继续往左下延伸出去（这是"背在背后"最认得出的地方） */
    poly(c, [
      [-2.95, sh + 7.3], [-3.7, sh + 6.95],
      [tipX, tipY], [-3.9, sh + 7.9],
    ], '#e4edf5', '#8fa0b2', 0.44);
    /* 剑脊 */
    seg(c, -3.2, sh + 7.1, tipX + 0.35, tipY - 0.25, '#aabccd', 0.3);

    /* 剑格：横在柄与鞘之间（右肩靠内） */
    poly(c, [
      [guardX + 0.55, guardY - 0.75], [guardX - 0.55, guardY + 0.25],
      [guardX + 0.05, guardY + 1.0], [guardX + 1.05, guardY - 0.15],
    ], '#c9a35a', '#8b6f3c', 0.4);

    /* 剑柄：从剑格往**右上**伸到剑首（落在右肩头，绝不是头顶） */
    poly(c, [
      [guardX + 0.35, guardY + 0.5], [guardX + 0.9, guardY - 0.4],
      [pommelX + 0.35, pommelY - 0.1], [pommelX - 0.15, pommelY + 0.75],
    ], '#8b6f3c', '#5e4a26', 0.44);
    /* 缠绳 */
    seg(c, guardX + 0.55, guardY + 0.25, guardX + 0.95, guardY - 0.25, '#e0c274', 0.32);
    seg(c, guardX + 1.15, guardY - 0.35, guardX + 1.55, guardY - 0.85, '#e0c274', 0.32);
    /* 剑首 */
    c.beginPath();
    c.arc(pommelX + 0.3, pommelY - 0.35, 0.76, 0, Math.PI * 2);
    c.fillStyle = '#c9a35a';
    c.fill();
    c.strokeStyle = '#5e4a26';
    c.lineWidth = 0.42;
    c.stroke();
    /* 剑穗：从剑首往右垂（实机看是抹红） */
    seg(c, pommelX + 0.85, pommelY - 0.2, pommelX + 1.5, pommelY + 1.6, '#b8362f', 0.6);
  });
}

/** 体修：赤膊宽肩，一手在前握拳、一手在后（拳就是它的"武器"） */
export function paintFistCultivator(ctx: CanvasRenderingContext2D, opts: AngledUnitPaintOpts): void {
  paintCultivator(ctx, opts, 'fist', (c, y) => {
    // 前臂往外下方伸，拳头伸出轮廓
    poly(c, [
      [1.5 + LEAN, y.chest - 0.6], [2.9 + LEAN, y.chest + 0.2],
      [4.3, y.chest + 2.6], [3.1, y.chest + 2.9],
    ], SKIN_SHADE, EDGE, 0.46);
    c.beginPath();
    c.arc(4.1, y.chest + 2.8, 1.35, 0, Math.PI * 2);
    c.fillStyle = SKIN_SHADE;
    c.fill();
    c.strokeStyle = EDGE;
    c.lineWidth = 0.44;
    c.stroke();
    // 后臂往后收
    poly(c, [
      [-2.0 + LEAN * 0.5, y.chest - 0.4], [-3.0 + LEAN * 0.5, y.chest + 0.6],
      [-3.4, y.chest + 2.8], [-2.5, y.chest + 2.4],
    ], shade(SKIN_SHADE, -0.1), EDGE, 0.44);
    c.beginPath();
    c.arc(-3.2, y.chest + 2.6, 1.15, 0, Math.PI * 2);
    c.fillStyle = shade(SKIN_SHADE, -0.08);
    c.fill();
    c.strokeStyle = EDGE;
    c.lineWidth = 0.42;
    c.stroke();
  }, undefined, true);
}

/** 魔修：暗红袍，周身血雾从背后涌出，掌心一点血光 */
export function paintBloodCultivator(ctx: CanvasRenderingContext2D, opts: AngledUnitPaintOpts): void {
  paintCultivator(ctx, opts, 'blood', (c, y) => {
    /* 掌心血光：往前伸，和炼气士同一个手法（有手臂才有'施法'感） */
    const palmX = 5.4;
    const palmY = y.chest + 2.0;
    poly(c, [
      [2.4, y.chest - 1.0], [3.6, y.chest - 0.4],
      [palmX + 0.3, palmY + 0.6], [palmX - 0.5, palmY + 1.0],
    ], SKIN_LIT, EDGE, 0.44);
    poly(c, [
      [2.6, y.chest - 0.85], [3.55, y.chest - 0.35],
      [palmX + 0.1, palmY + 0.75], [palmX - 0.35, palmY + 0.95],
    ], SKIN_SHADE);
    /* 血光团 */
    c.beginPath();
    c.arc(palmX + 0.5, palmY, 1.15, 0, Math.PI * 2);
    c.fillStyle = 'rgba(232, 74, 86, 0.92)';
    c.fill();
    c.strokeStyle = 'rgba(120, 24, 36, 0.95)';
    c.lineWidth = 0.45;
    c.stroke();
    c.beginPath();
    c.arc(palmX + 0.3, palmY - 0.25, 0.45, 0, Math.PI * 2);
    c.fillStyle = 'rgba(255, 190, 190, 0.75)';
    c.fill();
  }, (c, y) => {
    /*
     * 血雾：画在**人背后**。
     *
     * 2026-12-12 用户：'魔修的血雾我现在看不出来'。
     * 原因有两个，都在这段里修掉了：
     *   ① 原来画在最后（盖在袍子上），alpha 只有 0.15，等于给袍子蒙一层灰；
     *   ② 颜色和袍色（#8e3040）几乎一样，同色叠加看不见。
     * 现在放到背后层、换亮一档的红（#d4535f），从袍子边缘透出来才像'雾包着人'。
     */
    /*
     * 2026-12-12 用户：'血雾看着不像血雾，只像一个椭圆形'。
     * 上一版是三个同心椭圆叠出来的——同心椭圆读出来就是一个模糊的圆。
     * 雾的特征是**边缘不规则、有团块**，所以改成：
     *   ① 一圈位置高低不一的团块（每个自己是个小椭圆）拼出雾的轮廓
     *   ② 上面飘几缕细长的雾丝（往上散）
     *   ③ 靠近身体的地方浓、外面淡
     */
    /*
     * 2026-12-12 第二版修：「血雾现在依旧不明显」。
     *
     * 上一版有两个错，都是"参数保守"造成的：
     *   ① 团块半径只有 1.5~3，而身体宽就有 ±3 —— **雾全被身体盖住了**，
     *      背后层画的东西只有当它超出身体轮廓时才看得见；
     *   ② alpha 0.13~0.20 太淡，在浅色地面上几乎和底色一样。
     *
     * 现在：团块**往外扩到 ±6.5**（明显超出身体 ±3），alpha 提到 0.30~0.42，
     * 颜色换成更亮的 #e05c68。雾要"包着人"，就得比人大一圈。
     */
    const puffs: Array<[number, number, number, number, number]> = [
      // [x, y偏移, 半径x, 半径y, alpha]
      [-5.4, 1.2, 2.6, 2.1, 0.34],
      [-4.6, 4.0, 2.4, 1.8, 0.30],
      [ 5.0, 0.8, 2.7, 2.2, 0.34],
      [ 5.8, 3.4, 2.2, 1.7, 0.28],
      [-0.6, 5.4, 3.4, 1.9, 0.30],
      [ 2.4, -3.2, 2.4, 1.8, 0.28],
      [-3.4, -3.6, 2.2, 1.7, 0.30],
      [ 3.6, 5.6, 2.0, 1.5, 0.26],
      [-6.2, 3.0, 1.6, 1.3, 0.24],
      [ 1.2, 0.2, 3.0, 2.4, 0.22],   // 身体正中，补一层底雾
    ];
    for (const [px, py, rx, ry, a] of puffs) {
      c.fillStyle = `rgba(224, 92, 104, ${a})`;
      c.beginPath();
      c.ellipse(px, y.chest + py, rx, ry, 0, 0, Math.PI * 2);
      c.fill();
    }
    /* 雾丝：往上、往两侧散开的几缕，拉长拉明显 */
    const wisps: Array<[number, number, number, number, number]> = [
      [-4.2, -6.4, 1.1, 3.4, 0.26],
      [ 4.6, -6.0, 1.0, 3.0, 0.24],
      [-1.2, -7.4, 1.2, 2.8, 0.20],
      [ 2.0, -6.8, 0.9, 2.6, 0.19],
      [-6.8, -2.0, 1.4, 2.2, 0.18],
      [ 7.0, -1.4, 1.3, 2.0, 0.17],
    ];
    for (const [px, py, rx, ry, a] of wisps) {
      c.fillStyle = `rgba(224, 92, 104, ${a})`;
      c.beginPath();
      c.ellipse(px, y.chest + py, rx, ry, 0, 0, Math.PI * 2);
      c.fill();
    }
  });
}

/** 魂修：半透明广袖，魂珠悬在袖外（要有手臂，不然看着少一只胳膊） */
export function paintSoulCultivator(ctx: CanvasRenderingContext2D, opts: AngledUnitPaintOpts): void {
  paintCultivator(ctx, opts, 'soul', (c, y) => {
    /*
     * 2026-12-12 用户：'魂修看上去好像少了一只手'。
     * 原来只画了一颗珠子 + 两个小点，没有任何手臂；加上广袖本身是半透明的，
     * 袖子下面就是空的，读起来就是缺胳膊。现在补一条完整手臂托着魂珠。
     */
    const shoulderX = 2.4;
    const shoulderY = y.chest - 1.0;
    const palmX = 5.2;
    const palmY = y.chest + 1.8;

    /* 手臂：肩 → 掌（半透明，因为魂修整个人是虚的） */
    c.globalAlpha *= 0.88;
    poly(c, [
      [shoulderX, shoulderY], [shoulderX + 1.1, shoulderY + 0.6],
      [palmX + 0.2, palmY + 0.8], [palmX - 0.7, palmY + 1.1],
    ], '#b9cfdb', '#8fb3c4', 0.42);
    /* 手臂下沿的阴影 */
    poly(c, [
      [shoulderX + 0.2, shoulderY + 0.4], [shoulderX + 1.0, shoulderY + 0.7],
      [palmX + 0.0, palmY + 0.9], [palmX - 0.55, palmY + 1.05],
    ], '#8fb3c4');
    /* 手掌：托着珠 */
    poly(c, [
      [palmX - 0.6, palmY + 0.7], [palmX + 0.5, palmY + 0.3],
      [palmX + 0.7, palmY - 0.7], [palmX - 0.45, palmY - 0.5],
    ], '#c8dde6', '#8fb3c4', 0.4);
    c.globalAlpha /= 0.88;

    /* 魂珠：悬在掌上方 */
    c.beginPath();
    c.arc(palmX + 0.2, palmY - 1.3, 1.05, 0, Math.PI * 2);
    c.fillStyle = '#d4e8f0';
    c.fill();
    c.strokeStyle = '#8fb3c4';
    c.lineWidth = 0.45;
    c.stroke();
    /* 珠子里的光核 */
    c.beginPath();
    c.arc(palmX + 0.05, palmY - 1.5, 0.42, 0, Math.PI * 2);
    c.fillStyle = 'rgba(255,255,255,0.8)';
    c.fill();
    /* 散开的魂气（几粒小光点，围着珠子） */
    c.fillStyle = 'rgba(200,221,230,0.55)';
    c.beginPath(); c.arc(3.4, palmY - 2.4, 0.42, 0, Math.PI * 2); c.fill();
    c.beginPath(); c.arc(palmX + 2.0, palmY - 2.6, 0.34, 0, Math.PI * 2); c.fill();
    c.beginPath(); c.arc(palmX + 2.3, palmY + 0.6, 0.3, 0, Math.PI * 2); c.fill();
  });
}
