/**
 * 温湿度场：「季节与气候」真正在算的东西。
 *
 * ── 为什么不再查那张 120 格表 ──────────────────────────────
 *
 * 那张表是**纸上的东西**：地形 × 海陆距离 × 季节，每格填一个天气。
 * 它好写、好查，但它是为了"让人口算"而设计的——所以它只能有三档海陆、
 * 只能有四个季节、只能一格一个固定答案，天气永远不会自己变。
 *
 * 电脑不用迁就口算。这里换成两个连续的场：
 *
 *   · `temp`（0.1°C 的整数）——季节基准 + 海陆年温差 + 地形海拔，
 *     再按各自的热容**慢慢趋近**目标。相位延迟是这么来的：
 *     夏天到了，海水还是凉的。
 *   · `wet`（0~100 的绝对湿度）——蒸发注入、**随风平流**、向四邻扩散、
 *     超过饱和线就下雨。"海陆距离"不再是查表的一个维度，而是**输运的自然结果**：
 *     靠水的地方潮，往里走越来越干。
 *   · `wind`（`windX` / `windY`，百分之一格每步）——由**温度梯度**推出来：
 *     p ≈ −T，冷处压高、暖处压低，风顺着梯度吹；再叠一层季节主导风。
 *     有了它，湿度才会"挪"而不是只"漫"——雨带跟着风走，云在动。
 *
 * 最后一步把 `(temp, wet, 降水强弱, 风)` 判回那 17 个标签。
 * **这一步是刻意的**：`ClimateEffect` 表、五条规则钩子、侧栏文案、
 * 天气视图全都不用动——换的是数据来源，不是天气系统。
 *
 * ── 确定性 ────────────────────────────────────────────────
 *
 * 全程只用加减乘除和 `Math.round`，**没有 sin / exp / pow**。
 * 超越函数在不同引擎之间有 ULP 级差异，一旦天气卡在阈值边界，
 * 回放两端就会算出不同的天气（"这回合能不能走"会分歧）。
 * 季节基准本来就是 4 个常数，所谓"正弦波"只是给这 4 个数定来源，不必真的算。
 *
 * ── 存哪儿 ────────────────────────────────────────────────
 *
 * `Tile.custom.temp` / `Tile.custom.wet`，和灵气同一个沙盒
 * （见 types.ts 的 `Tile.custom`）。缺省值按地形现算，所以老存档、
 * 新地图都不需要初始化。
 *
 * ── 可调 ──────────────────────────────────────────────────
 *
 * 全部参数集中在 `TUNING` 里，`scripts/tune-climate.ts` 会就地改它扫参。
 * 所以这里的每个数都是**可覆盖的初值**，不是写死的物理常数。
 *
 * ⚠️ 红线：本文件只能 import `climate.ts`（它不反向依赖这里）。
 * `climate.ts` 放类型、季节、海陆距离、效果表；`climateAt` 搬到了这里。
 *
 * 2026-12-14 起多允许问一件事：`terrain-defs.ts` 要"这类地形多高"。
 * 那是核心的地形定义、不反向依赖扩展，也不在 `expansions.ts` 那条环里
 * （见 `tempTargetOf` 里海拔那一段）。
 */
import { earthW, earthH, earthTiles, tileAtOn } from '../query.ts';
import { EARTH } from '../board.ts';
import type { GameState, Terrain } from '../types.ts';
import { setBoardTile } from '../board.ts';
import { terrainHeightOf } from '../terrain-defs.ts';
import {
  coastClassOf,
  seasonOf,
  SEASON_ORDER,
  SEASON_TURNS,
  type Climate,
  type Coast,
  type Season,
} from './climate.ts';

/* ------------------------------------------------------------------ */
/* 1. 参数                                                             */
/* ------------------------------------------------------------------ */

export interface TerrainClimate {
  /**
   * 相对湿润倾向（百分数）。缺省湿度 = `饱和值 × 这个数 / 100`。
   *
   * 超过 100 就是"过饱和"——水面和沼泽天生就在下雨，不用等演化。
   */
  wet: number;
  /** 每步向空气里送多少水 */
  evap: number;
  /** 向目标温度靠拢的比例（千分数）。**小 = 热容大 = 相位延迟** */
  heat: number;
  /**
   * 成雾倾向（加到"起雾线"上，正数更容易起雾）。
   *
   * 这一项是**唯一直读地形**的地方，因为地形抬升/山谷积雾是真实存在的
   * 局地现象：同温同湿的平原和山地，山地先起雾。把它折进温度或湿度
   * 都会牵动整张图（山地会变潮、或者变冷），反而是特判更干净。
   */
  fogBias?: number;
}

export interface ClimateTuning {
  /** 四季基准气温（0.1°C）。秋比春高半度 = 秋老虎 */
  seasonTemp: Record<Season, number>;
  /** 年温差围绕它展开 */
  tempMean: number;
  /**
   * 这张图的**纬度**：由地图种子派生的一个角度，−60 ~ +60（正数 = 北半球）。
   *
   * 2026-12-14 从"±5.5°C 的温度偏移"改成真纬度（用户定的）。整张图同一个纬度。
   * 它管三件事，三张表都在下面：
   *   · `latitudeTemp`  —— 越靠赤道越热；
   *   · `latitudeSwing` —— 越靠极地，冬夏差得越多（赤道几乎没有冬天）；
   *   · 地转偏向力      —— 赤道 0、越往两极越强（用 `latitudeSpin`）。
   *
   * 为什么用**查表**而不是 `sin`：回放两端要算出逐格完全一样的数，
   * 而 `sin` 在不同引擎之间有 ULP 级差异。5° 一个点，中间线性插值。
   */
  latitudeTemp: Array<{ lat: number; offset: number }>;
  /** 纬度 → 年温差的倍数（赤道压扁、极地放大），同上按 5° 一格 */
  latitudeSwing: Array<{ lat: number; mul: number }>;
  /** 纬度 → 地转偏向力的**正弦**（0 = 赤道，1000 = 90°），同上按 5° 一格 */
  latitudeSpin: Array<{ lat: number; sin: number }>;
  /**
   * 海陆**年温差系数**（百分数）。这是"海陆距离"的物理真身：
   * 水比热大，沿海年温差小（冬暖夏凉）；内陆是大陆性气候。
   */
  coastAmp: Record<Coast, number>;
  /**
   * 地形的气象属性。
   *
   * 2026-12-03 步 7：从 `Record<Terrain, …>` 放宽成部分表——月球/空间站那几种
   * 跟着太空包走，核心的气候表不替它们占位。查不到就按平原（见 `profileOf`）。
   *
   * 2026-12-14：**这里不再有 `temp`（海拔温差）这一列了**。气温改由核心的
   * `terrainHeightOf` × `heightTemp` 算（见 `tempTargetOf`）——判据只有一条：
   * 海拔。原来那一列手写数（沙丘 +4°C、森林 −2.5°C）和核心的高度表各说各话，
   * 同高的两块地温度能差七八度，玩家没法理解。
   * 剩下这几列都和高度无关，是地形自己的脾性：湿、蒸发、热容、成雾倾向。
   */
  terrain: Partial<Record<Terrain, TerrainClimate>>;
  /**
   * **海拔每高一层降多少度**（0.1°C，所以 −34 = −3.4°C/层）。
   *
   * 2026-12-14 取代了地形表里原先手写的 `temp` 列。判据只剩一条：核心的
   * `terrainHeightOf`（谷地 −1 / 平原 0 / 丘陵 +1 / 台地 +2 / 高山 3）。
   * 于是"同高就同温"自动成立，核心改高度表，天气跟着变，不用两边对账。
   *
   * 数值是**从旧的手写值反推**的：丘陵 +1 层原来是 −3.0°C、台地 +2 层 −6.0°C、
   * 谷地 −1 层 −1.0°C，取平均约 −3.4。只有森林会跟着动（它高 0 层，
   * 原来却手写 −2.5°C——它是"难走、遮视野"，不是"高"，删掉这个例外是对的）。
   */
  heightTemp: number;
  /** 海陆的**湿度加成**：靠海更潮 */
  coastWet: Record<Coast, number>;
  /** 季节的湿度偏移：春天化雪、秋高气爽 */
  seasonWet: Record<Season, number>;
  /** 湿度的损耗比例（每步）。`蒸发 / 损耗` 就是孤立地皮的平衡湿度 */
  wetDecay: number;
  /**
   * 湿度扩散系数。用**凸组合**写法（`new = old + D×(邻居均值−old)`），
   * 对任意 D ≤ 1 都稳定，不用担心"4 个邻居一乘超过 0.25"。
   * 太大就会把"靠海潮、内陆干"这层梯度抹平。
   */
  wetDiffuse: number;
  /** 饱和线：`sat = satBase + temp × satPerTemp / 1000` */
  satBase: number;
  satPerTemp: number;
  /**
   * 过饱和多少算**大雨**（小于它算小雨 / 阴天）。
   *
   * 这个数和"蒸发"是一对：一块地的过饱和量会稳定在 `蒸发 / rainDrain`，
   * 所以水面（蒸发强）能冲到十几点、平地只有几点——**大雨是水边的特权**。
   */
  /**
   * 起风暴的最低水温（0.1°C），按**离岸格数**分三档。
   *
   * 风暴要开阔水面才刮得起来，但判定不能用 `coastClassOf` 的"深海"档——
   * 它要求方圆 7 格没有陆地，而 16~32 格的小地图上**一格都满足不了**，
   * 整片海都会被判成"沿岸"，于是"只在外海起风暴"就等于"永远不起风暴"。
   * 离岸距离是连续的，大小图都能分出层次。
   */
  stormTemp: { coast: number; near: number; open: number };
  heavyMargin: number;
  /** 过饱和的水汽每步凝结掉多少比例（云、露、雨都算） */
  rainDrain: number;
  /** 每步至少凝掉这么多，否则会卡在饱和线上永远不落下来 */
  rainMinDrain: number;
  /**
   * 判类阈值（0.1°C）。**七个档按温度排开**：
   *
   *   严冬 < −10°C < 寒冷 < 5°C < 凉爽 < 13°C < 温和 < 20°C < 温暖 < 27°C < 炎热 < 32°C < 酷暑
   *
   * 这组数是照"体感"定的，不是照物理定的：20°C 上下才是"温和"，
   * 24°C 该觉得暖和，6°C 该觉得凉——早先 24°C 报"炎热"、6°C 报"温和"，
   * 玩家一眼就看出不对。
   */
  hardWinterAt: number;
  coldAt: number;
  coolAt: number;
  warmAt: number;
  hotAt: number;
  blazingAt: number;
  /** 相对湿度超过它、又没下雨 → 起雾 */
  fogLine: number;
  /** 相对湿度超过它 → 湿冷 / 湿热 */
  dampWet: number;
  /**
   * 主导风向（百分之一格/步）。四季各一个，风往哪儿吹。
   *
   * 这一项是"天气系统整体往哪边漂"的骨架：冬天北风往南吹，夏天南风往北吹，
   * 春天西风往东吹。玩家记住的是"冬天的云往南跑"，不是某个浮点数。
   */
  prevailing: Record<Season, { x: number; y: number }>;
  /**
   * 阵风周期（百分数），每 2 回合换一档。
   *
   * 没有它，主导风是个常数——要么全年天天大风，要么一年到头都没有。
   * 这张表让"这几天风大"成串出现（16 回合一个来回），不用引入压力场演化。
   */
  gust: number[];
  /**
   * 温度梯度换算成风速的系数（千分数）。
   *
   * 物理上气压 ≈ −温度（冷空气重、压得高），风从高压吹向低压，
   * 也就是**顺着温度梯度吹**：海边/山脚这些温差大的地方自带一股风。
   */
  windGrad: number;
  /** 风速上限（百分之一格/步）。同时也是"再大风也不会把云吹过半个地图"的闸 */
  windMax: number;
  /** 判「大风」的风速线（百分之一格/步） */
  galeAt: number;
  /**
   * 地转偏向力的最大偏转（千分数）。600 ≈ 偏转 31°。
   *
   * 真值随纬度变化（赤道 0、两极最大），这里用"种子派生的纬度"当代理：
   * 偏北的图逆时针、偏南的图顺时针，正中间的图不偏转。
   */
  coriolis: number;
  /**
   * 判「风暴」的风速线（百分之一格/步）。
   *
   * 风暴要**雨大风也大**：光有大雨是阴天，光有大风是「大风」。
   * 这条把"外海起风暴"变成一件有时机的事——平时不刮，阵风那几天才刮。
   */
  stormWind: number;
  /** 湿度平流的折扣（百分数）：100 = 完全按风速漂 */
  wetDrift: number;
  /**
   * 辐合抬升的强度（千分数）：风往一处挤 → 空气抬升 → 绝热冷却 → 更容易饱和。
   *
   * 这是"雨带有了结构"的那一步：辐合区的饱和线被压下去，先起雨；
   * 辐散区反过来，天更晴。所以雨天不再是随机斑点，而是沿风场的一条条带子。
   */
  converge: number;
  /** 抬升最多把饱和线压低多少（点）。不封顶的话，强辐合会把饱和线压到 0 */
  convergeMax: number;
  /**
   * 潮湿天气的**固定**维护费（金/单位/回合）。
   *
   * 固定值而不是造价的百分比：45 金的经济单位和 260 金的按同一比例交，
   * 高时代那笔钱相对产出微不足道，低时代却是实打实的负担——而比例制
   * 恰恰让贵的交得更多，方向反了。
   */
  weatherUpkeep: number;
  /**
   * 雷暴落雷概率：一格在雷暴天气下**每个自己的回合**有这一比例被雷劈一次
   * （2027-01-01 用户：原来 100% 必挨 → 太狠，改成 10%）。
   */
  thunderChance: number;
}

/**
 * 全部可调参数。改这里 = 改天气的手感，别处不用动。
 *
 * 数值不是"物理正确"，是"跑出来像那张表"。调参脚本
 * （`scripts/tune-climate.ts`）会拿原来那张 120 格表当期望值扫参。
 */
export const TUNING: ClimateTuning = {
  seasonTemp: { spring: 150, summer: 340, autumn: 155, winter: -65 },
  tempMean: 136,
  /*
   * ── 纬度三张表（2026-12-14）────────────────────────────────
   *
   * 三张表都是"每 5° 一个点"，中间线性插值（见 `lerpLat`）。
   * 只列到 60°，因为纬度就开到 ±60 —— 再往上是极地，游戏里没有。
   *
   * 年均温偏移：赤道 +18°C、30° +9°C、60° +1°C。
   *   不是直线：真实地球在 30° 附近掉得最快（副热带高压），往两极反而缓下来；
   *   直线的毛病是 30° 会给到 +9.5°C 左右、60° 给到 +1.5°C 附近——量级差不多，
   *   但直线在赤道到 10° 这一段掉得太快，赤道的"常年热"就保不住了。
   *
   * 年温差倍数：赤道 ×0.3、30° ×0.75、60° ×1.3。
   *   这条比年均温更重要——它决定"这张图有没有冬天"。赤道图的仲冬也能有 10°C 上下，
   *   北纬 60° 的仲冬会从现在的一档掉到更狠的一档。
   *
   * 地转偏向力：真实是 `sin(纬度)`，这里直接查这套正弦值（×1000 取整）。
   *   30° = 0.5、60° = 0.866 —— 和旧代码的线性映射（30° 给 0.545）差一点点，
   *   正好顺手改对。
   */
  latitudeTemp: [
    { lat: 0, offset: 120 },
    { lat: 5, offset: 114 },
    { lat: 10, offset: 106 },
    { lat: 15, offset: 96 },
    { lat: 20, offset: 85 },
    { lat: 25, offset: 72 },
    { lat: 30, offset: 60 },
    { lat: 35, offset: 49 },
    { lat: 40, offset: 38 },
    { lat: 45, offset: 28 },
    { lat: 50, offset: 18 },
    { lat: 55, offset: 8 },
    { lat: 60, offset: 0 },
  ],
  latitudeSwing: [
    { lat: 0, mul: 0.3 },
    { lat: 5, mul: 0.35 },
    { lat: 10, mul: 0.4 },
    { lat: 15, mul: 0.46 },
    { lat: 20, mul: 0.52 },
    { lat: 25, mul: 0.59 },
    { lat: 30, mul: 0.66 },
    { lat: 35, mul: 0.74 },
    { lat: 40, mul: 0.82 },
    { lat: 45, mul: 0.91 },
    { lat: 50, mul: 1.0 },
    { lat: 55, mul: 1.1 },
    { lat: 60, mul: 1.3 },
  ],
  latitudeSpin: [
    { lat: 0, sin: 0 },
    { lat: 5, sin: 87 },
    { lat: 10, sin: 174 },
    { lat: 15, sin: 259 },
    { lat: 20, sin: 342 },
    { lat: 25, sin: 423 },
    { lat: 30, sin: 500 },
    { lat: 35, sin: 574 },
    { lat: 40, sin: 643 },
    { lat: 45, sin: 707 },
    { lat: 50, sin: 766 },
    { lat: 55, sin: 819 },
    { lat: 60, sin: 866 },
  ],
  coastAmp: { coastal: 60, nearshore: 85, inland: 115, shore: 105, shallow: 95, deep: 85 },
  terrain: {
    shadow: { wet: 0, evap: 0, heat: 0 },
    void: { wet: 0, evap: 0, heat: 0 },
    plain: { wet: 62, evap: 2.6, heat: 480 },
    forest: { wet: 78, evap: 3.4, heat: 420 },
    hill: { wet: 72, evap: 3.0, heat: 450 },
    mountain: { wet: 66, evap: 2.2, heat: 460, fogBias: 0.08 },
    plateau: { wet: 60, evap: 2.0, heat: 440 },
    valley: { wet: 70, evap: 2.8, heat: 470 },
    marsh: { wet: 96, evap: 4.6, heat: 430 },
    dune: { wet: 32, evap: 0.6, heat: 550 },
    /*
     * 2026-12-03 步 7：月球/空间站那几种地形**不在这里**了。
     *
     * 气候场只在地球上跑，那几种给这里的值是纯粹的占位（注释原来就写着
     * "给值只为表完整"）。它们现在跟着太空包走；而且 `profileOf` 本来就有
     * "不认识就按平原"的兜底，所以地球上收到一格月壤也不会把天气搞崩。
     */
    city: { wet: 55, evap: 2.0, heat: 480 },
    bridge: { wet: 105, evap: 8.5, heat: 200 },
    water: { wet: 105, evap: 8.5, heat: 100 },
    shallow: { wet: 100, evap: 7.5, heat: 200 },
    deep: { wet: 108, evap: 8.0, heat: 50 },
  },
  coastWet: { coastal: 16, nearshore: 7, inland: 0, shore: 0, shallow: 0, deep: 0 },
  // −3.4°C / 层：从原来手写的丘陵 / 台地 / 谷地三个值反推（见 TerrainClimate 注释）
  heightTemp: -34,
  seasonWet: { spring: 6, summer: 0, autumn: -3, winter: -18 },
  wetDecay: 0.09,
  wetDiffuse: 0.08,
  satBase: 48,
  satPerTemp: 90,
  stormTemp: { coast: 265, near: 195, open: 120 },
  heavyMargin: 5,
  rainDrain: 0.4,
  rainMinDrain: 2,
  hardWinterAt: -100,
  coldAt: 50,
  coolAt: 130,
  warmAt: 200,
  hotAt: 270,
  blazingAt: 320,
  fogLine: 0.76,
  dampWet: 0.86,
  // 风往哪儿吹（1/100 格每步）：春西、夏南、秋东、冬北——四季两两相对
  //
  // 时间对称是刻意的：相邻两季风车转 90°，相对的两季正好反过来。
  // 玩家记住"春秋对刮、冬夏对刮"就够了，不用背四个方向。
  prevailing: {
    spring: { x: 16, y: 0 },
    summer: { x: 0, y: -14 },
    autumn: { x: -16, y: 0 },
    winter: { x: 0, y: 18 },
  },
  gust: [90, 110, 140, 100, 80, 120, 160, 100],
  windGrad: 450,
  windMax: 55,
  galeAt: 31,
  coriolis: 600,
  stormWind: 20,
  wetDrift: 100,
  converge: 700,
  convergeMax: 12,
  weatherUpkeep: 4,
  thunderChance: 0.1,
};

/* -- 只读常量：不参与扫参 -------------------------------------------- */

/** 温度的单位：存整数，1 表示 0.1°C */
export const TEMP_SCALE = 10;
/** 温度的上下界（−40.0°C ~ 50.0°C） */
export const TEMP_MIN = -400;
export const TEMP_MAX = 500;
/** 湿度的域 */
export const WET_MAX = 100;

/* ------------------------------------------------------------------ */
/* 2. 两个场的读写                                                     */
/* ------------------------------------------------------------------ */

export function isWaterTerrain(t: Terrain | undefined): boolean {
  return t === 'water' || t === 'deep' || t === 'shallow' || t === 'bridge';
}

/**
 * 这一格离最近的陆地有几格（曼哈顿距离，只看边圈）。水格用它判"够不够外海"。
 *
 * 为什么不用 `coastClassOf` 的 deep 档：那个要求方圆 7 格没有陆地，
 * 而小地图上整片海都能在 7 格内摸到岸——于是每一格都是"沿岸"，
 * 分级形同虚设。距离是连续的，16 格和 64 格的图上都能分出"贴岸 / 近海 / 外海"。
 */
export function distToLandOf(s: GameState, x: number, y: number): number {
  for (let r = 1; r <= 7; r++) {
    for (let dy = -r; dy <= r; dy++) {
      for (let dx = -r; dx <= r; dx++) {
        // 只看这一圈的边：内圈上一轮已经查过了
        if (Math.abs(dx) + Math.abs(dy) !== r) continue;
        const t = tileAtOn(s, EARTH, x + dx, y + dy);
        if (!t) continue;
        if (!isWaterTerrain(t.terrain)) return r;
      }
    }
  }
  return 8;
}

function clampTemp(v: number): number {
  if (!Number.isFinite(v)) return 0;
  return Math.max(TEMP_MIN, Math.min(TEMP_MAX, Math.round(v)));
}

function clampWet(v: number): number {
  if (!Number.isFinite(v)) return 0;
  return Math.max(0, Math.min(WET_MAX, Math.round(v)));
}

/** 地形归到哪一类。未知地形按平原算，别让新地形把天气搞崩 */
function profileOf(t: Terrain | undefined): TerrainClimate {
  return TUNING.terrain[t ?? 'plain'] ?? TUNING.terrain.plain!;
}

/** 饱和线本身（判类和脚本共用） */
export function satOf(temp: number): number {
  return Math.max(10, TUNING.satBase + Math.round((temp * TUNING.satPerTemp) / 1000));
}

/**
 * 这一格**这一季的目标温度**（0.1°C）。
 *
 * 物理上就是"给足时间的话，这块地会被晒到多少度"：
 * 季节基准 → 按海陆振幅拉开年温差 → **按海拔降温**。
 *
 * ── 海拔这一项 2026-12-14 换了来源 ─────────────────────────
 *
 * 以前读的是本文件地形表里手写的 `temp` 列，和核心的高度表各说各话：
 * 沙丘高 1 层却 +4°C、丘陵高 1 层却 −3°C、台地比丘陵高 2 层却只差 3°C。
 * 现在直接问核心要层数，乘一个"每层降几度"。**这是唯一的判据**——
 * 不留例外：同高就同温。
 *
 * 高山现在是 3 层（2026-12-14 从 +∞ 改的）。不封顶：
 * 层数乘下来是多少就是多少，clamp 到 −40°C 就够——反正那里也没人站得住。
 */
export function tempTargetOf(s: GameState, x: number, y: number): number {
  const tile = tileAtOn(s, EARTH, x, y);
  if (!tile) return TUNING.tempMean;
  const coast = coastClassOf(s, x, y);
  const amp = (TUNING.coastAmp[coast] ?? 100) / 100;
  /*
   * 四件事叠在一起：
   *   · `tempMean` —— 全局基准（年温差围绕它展开）；
   *   · `latitudeTempOf` —— 这张图在赤道还是靠极地，整年一起平移
   *     （赤道 +18°C、60° +1°C，见 TUNING.latitudeTemp）；
   *   · 季节异常 —— 相对全局基准算，再乘两个系数：
   *       `amp`          海陆年温差（水比热大，沿海冬暖夏凉）；
   *       `swing`        纬度年温差（赤道几乎没有冬天，60° 冬天更狠）；
   *     **两个都是乘**：一个图里"内陆 + 高纬"确实会 1.15 × 1.3 = 1.5 倍冬夏差，
   *     这是现实里最难受的组合，不该被压平。
   *   · 海拔 —— 见 `heightTemp`。
   */
  const lat = latitudeOf(s.seed);
  const mean = TUNING.tempMean + latitudeTempOf(lat);
  // 2026-12-18 第 8 节：季节基准按「轮」（state.round）算
  const base = seasonBaseOf(s.round ?? 1);
  const swing = latitudeSwingOf(lat);
  const altitude = Math.round(terrainHeightOf(tile.terrain) * TUNING.heightTemp);
  return clampTemp(mean + (base - TUNING.tempMean) * amp * swing + altitude);
}

/** 纬度开到多大（度）。超出这个范围的图不存在——再往上是极地 */
export const LATITUDE_MAX = 60;

/**
 * 在"每 5° 一个点"的表上插值。
 *
 * `lat` 取绝对值（南北对称），超范围的夹到两头。
 * 全程四则运算：回放两端要算出逐格一样的数，不能用 sin/cos。
 *
 * `pick` 取的是表里的哪个字段（三张表字段名不同：offset / mul / sin）。
 */
function lerpLat<T extends { lat: number }>(
  table: readonly T[],
  lat: number,
  pick: (row: T) => number,
): number {
  const a = Math.min(LATITUDE_MAX, Math.abs(lat));
  for (let i = 0; i < table.length - 1; i++) {
    const lo = table[i]!;
    const hi = table[i + 1]!;
    if (a > hi.lat) continue;
    const span = hi.lat - lo.lat;
    const t = span === 0 ? 0 : (a - lo.lat) / span;
    return pick(lo) + (pick(hi) - pick(lo)) * t;
  }
  return pick(table[table.length - 1]!);
}

/** 纬度 → 年均温偏移的**原始小数**（不取整，反查要它） */
function latitudeTempRaw(lat: number): number {
  return lerpLat(TUNING.latitudeTemp, lat, (r) => r.offset);
}

/**
 * 这张图的**纬度**（度，−60 ~ +60，正数 = 北半球）。
 *
 * 2026-12-14 之前这是"±5.5°C 的温度偏移"，被顶栏直接显示成"偏北/偏南"；
 * 现在它是一个真角度，温度、年温差、地转偏向力三件事都从它推出来。
 *
 * 同一张图永远在同一个纬度上——存档、回放、联机快照都靠种子重算，不用落库。
 * 没有种子的局面（调参脚本里那种只跑气候场的最小 state）返回 0：
 * 那套工具比的是"标准气候"，不该被某张图的纬度整体平移。
 */
export function latitudeOf(seed: number | undefined): number {
  if (typeof seed !== 'number' || !Number.isFinite(seed)) return 0;
  // 乘法散列：低位也要参与。直接 `seed % n` 会让相邻种子得到相邻的纬度。
  const h = Math.imul((seed ^ 0x9e3779b9) >>> 0, 2654435761) >>> 0;
  /*
   * **两步生成**（用户 2026-12-14 定的）：
   *   ① 先取绝对值 0~60；② 不为 0 才掷一次南北。
   *
   * 为什么要拆两步：如果直接在 −60~+60 里取，赤道那几度会被抽中两次
   * （正的和负的各算一次），"恰好在赤道"的概率凭空翻倍。
   *
   * 为什么绝对值**不按线性均匀取**（用户："温度随纬度不是线性的，随机也不能线性"）：
   * 纬度均匀 → 玩家会大量落在 20°~50° 那一段（温度在那段掉得慢，看起来都差不多），
   * 赤道和两极都难得见到。改成"**温度档均匀**"：u 直接当"我在温度表上的位置"
   * （0 = 最热那一档，1 = 最冷那一档），再反查它对应几度。
   *
   * 反查是单调的，所以用 1° 一格的线性扫描 + 取最近点就够——60 次循环，
   * 而且只在开局算一次（`latitudeOf` 由种子派生，不进每回合的循环）。
   *
   * 实测 2000 个种子：热 / 中 / 冷 ≈ 25% / 50% / 26%，南北各 49.6%、赤道 0.7%。
   */
  const u = ((h >>> 8) & 0xffff) / 0x10000; // [0,1) 的均匀数
  const hottest = latitudeTempRaw(0);
  const coldest = latitudeTempRaw(LATITUDE_MAX);
  const target = hottest + (coldest - hottest) * u;
  let absLat = 0;
  let bestErr = Infinity;
  for (let deg = 0; deg <= LATITUDE_MAX; deg++) {
    const err = Math.abs(latitudeTempRaw(deg) - target);
    if (err < bestErr) {
      bestErr = err;
      absLat = deg;
    }
  }
  /*
   * ② 第二步：不为 0 才掷南北。0° 就是赤道，没有南北。
   *
   * 为什么拆两步：直接在 −60~+60 里取的话，赤道那几度会被抽中两次
   * （正的和负的各算一次），"恰好在赤道"的概率凭空翻倍。
   */
  if (absLat === 0) return 0;
  return (h & 1) === 0 ? -absLat : absLat;
}

/** 这一格的年均温偏移（0.1°C）：越靠赤道越热 */
export function latitudeTempOf(lat: number): number {
  return Math.round(latitudeTempRaw(lat));
}

/** 这一格的年温差倍数：越靠极地冬夏差得越多 */
export function latitudeSwingOf(lat: number): number {
  return lerpLat(TUNING.latitudeSwing, lat, (r) => r.mul);
}

/**
 * 地转偏向力：北半球为正、南半球为负，大小按 `sin(纬度)`。
 *
 * 真实值是 `2Ω·sin(纬度)`：赤道 0（那里没有气旋，风直着吹向低压）、
 * 越往两极越大。以前这里是**线性**映射（纬度 ÷ 55 × 600），
 * 2026-12-14 换成查表正弦——30° 从 0.545 变成 0.5，更接近真值。
 */
export function coriolisOf(seed: number | undefined): number {
  const lat = latitudeOf(seed);
  if (!lat) return 0;
  // `latitudeSpinOf` 自己带符号（北正南负），别再取一次反
  return latitudeSpinOf(lat);
}

/**
 * 某个纬度上地转偏向力的大小（带符号：北正南负）。
 *
 * 从 `coriolisOf` 里拆出来，是为了能被直接测——纬度和种子不是一回事，
 * 用种子去测"纬度 30° 该多大"会绕一大圈。
 */
export function latitudeSpinOf(lat: number): number {
  const s = lerpLat(TUNING.latitudeSpin, lat, (r) => r.sin);
  // 查表给的是大小，方向由纬度符号定。
  const signed = lat < 0 ? -s : s;
  return Math.round((signed / 1000) * TUNING.coriolis);
}

/**
 * 顶栏上的纬度写法：`N34°` / `S18°` / `0°`。
 *
 * 用户 2026-12-14 定的格式：带度号，零度也带。
 */
export function latitudeLabel(lat: number): string {
  const a = Math.round(Math.abs(lat));
  if (a === 0) return '0°';
  return `${lat > 0 ? 'N' : 'S'}${a}°`;
}

/**
 * 这一季的基准温度：**按季节中点插值**，所以换季不是跳变。
 *
 * 一年是一条三角波：仲春 15°C → 仲夏 31.5°C → 仲秋 15.5°C → 仲冬 −7.5°C
 * → 回到仲春。换季那一回合正好落在两季的正中间（"入夏"那天 23°C），
 * 之后匀速升到仲夏。
 *
 * 阶跃版本的问题：换季那一回合目标温度直接换成下一季的，陆地热容 48%
 * 一步就吃掉二十多度差额的一半——玩家看到的是"上一回合 15°C，下一回合 23°C"。
 * 现在同样的温差摊在十回合里，一回合两度多，走的是**过程**不是**瞬间**。
 */
function seasonBaseOf(turn: number): number {
  const n = Math.max(1, Math.floor(turn));
  // 相位：0 = 仲春，1 = 仲夏，2 = 仲秋，3 = 仲冬；换季落在 .5 上
  const raw = (n - 1) / SEASON_TURNS - 0.5;
  const phase = ((raw % 4) + 4) % 4;
  const i = Math.floor(phase);
  const frac = phase - i;
  const a = TUNING.seasonTemp[SEASON_ORDER[i]!] ?? TUNING.tempMean;
  const b = TUNING.seasonTemp[SEASON_ORDER[(i + 1) % 4]!] ?? TUNING.tempMean;
  return a + (b - a) * frac;
}

export function tempAt(s: GameState, x: number, y: number): number {
  const tile = tileAtOn(s, EARTH, x, y);
  if (!tile) return TUNING.tempMean;
  const stored = tile.custom?.temp;
  if (typeof stored === 'number' && Number.isFinite(stored)) return clampTemp(stored);
  return tempTargetOf(s, x, y);
}

/**
 * 缺省湿度：`饱和值 × 相对湿润倾向`。
 *
 * 用**相对**而不是绝对值，是为了让"冬天的空气本来就装不住那么多水"自动成立——
 * 用绝对值的话，秋天攒下的湿气一入冬就全部变成雪，天天下雪。
 */
function wetBaselineOf(s: GameState, x: number, y: number): number {
  const tile = tileAtOn(s, EARTH, x, y);
  if (!tile) return 0;
  const prof = profileOf(tile.terrain);
  const coast = coastClassOf(s, x, y);
  const season = seasonOf(s.round ?? 1);
  // 季节湿度偏移只对陆地生效：水的比热大，一年到头都潮，不会"秋高气爽"
  const seasonal = isWaterTerrain(tile.terrain) ? 0 : (TUNING.seasonWet[season] ?? 0);
  const ratio = (prof.wet + (TUNING.coastWet[coast] ?? 0) + seasonal) / 100;
  return clampWet(satOf(tempAt(s, x, y)) * ratio);
}

/** 这一格现在的湿度。没有落库字段时按地形 + 温度现算 */
export function wetAt(s: GameState, x: number, y: number): number {
  const tile = tileAtOn(s, EARTH, x, y);
  if (!tile) return 0;
  const stored = tile.custom?.wet;
  if (typeof stored === 'number' && Number.isFinite(stored)) return clampWet(stored);
  return wetBaselineOf(s, x, y);
}

/** 这一格的饱和湿度 */
export function satAt(s: GameState, x: number, y: number): number {
  return satOf(tempAt(s, x, y));
}

/**
 * 这一格的风场抬升量（正 = 空气被挤上来，负 = 空气下沉）。
 *
 * 用中心差分算辐合：`div = (wx[x+1] − wx[x−1] + wy[y+1] − wy[y−1]) / 2`，
 * 取负号 —— 风往一处挤（div<0）就是抬升。
 *
 * 边界用"贴边那一格的自己"补齐，不然图边上会凭空多出一条强辐散，
 * 整圈海岸线都会变成晴天。
 */
export function upliftAt(s: GameState, x: number, y: number): number {
  const wl = windAt(s, Math.max(0, x - 1), y);
  const wr = windAt(s, Math.min(earthW(s) - 1, x + 1), y);
  const wu = windAt(s, x, Math.max(0, y - 1));
  const wd = windAt(s, x, Math.min(earthH(s) - 1, y + 1));
  const div = (wr.x - wl.x + (wd.y - wu.y)) / 2;
  const lift = Math.round((-div * TUNING.converge) / 1000);
  // `+ 0` 把 -0 归一成 0：`Math.round(-0.2)` 是 -0，而 `Object.is(-0, 0)` 是假，
  // 断言之类的地方会莫名其妙地不相等。
  return Math.max(-TUNING.convergeMax, Math.min(TUNING.convergeMax, lift)) + 0;
}

/**
 * 这一格**实际**的饱和线（把辐合抬升算进去）。
 *
 * 判降水、下雨、面板读数都用这一个：抬升中的空气更容易饱和，
 * 所以它会比"温度对应的饱和值"更低。用真实饱和值判类的话，
 * 会出现"刚刚在辐合区下完雨、面板却说天晴"的割裂。
 */
export function satEffAt(s: GameState, x: number, y: number): number {
  return Math.max(10, satOf(tempAt(s, x, y)) - upliftAt(s, x, y));
}

export type Precip = 'none' | 'light' | 'heavy';

/** 这一格现在下不下雨、下多大 */
export function precipAt(s: GameState, x: number, y: number): Precip {
  return precipOf(wetAt(s, x, y), satEffAt(s, x, y));
}

function precipOf(wet: number, sat: number): Precip {
  if (wet <= sat) return 'none';
  return wet >= sat + TUNING.heavyMargin ? 'heavy' : 'light';
}

/* ------------------------------------------------------------------ */
/* 2.5 风场                                                            */
/* ------------------------------------------------------------------ */

/** 风：单位和 `Tile.custom.windX/windY` 同一个刻度（百分之一格/步） */
export interface Wind {
  x: number;
  y: number;
}

/**
 * 这一刻的**主导风**：季节定方向，阵风表定强弱。
 *
 * 没有落库的风时也用它兜底（老存档、地图刚生成），所以"第一回合就有风"。
 */
export function prevailingOf(s: GameState): Wind {
  // 2026-12-18 第 8 节：季节 / 阵风都按**轮**算（`state.round`，走完一圈才 +1）。
  // 原来 `(turn - 1) / 2` 是两人局「2 手 = 1 轮」的凑法，3 人局节拍对不上。
  const round = Math.max(1, Math.floor(s.round ?? 1));
  const base = TUNING.prevailing[seasonOf(round)] ?? { x: 0, y: 0 };
  const g = (TUNING.gust[Math.floor(round - 1) % TUNING.gust.length] ?? 100) / 100;
  return { x: Math.round(base.x * g), y: Math.round(base.y * g) };
}

/**
 * 这一格的风。
 *
 * 没落库（老存档 / 刚生成的地图）时返回主导风：风场是"算出来的"，不是"攒出来的"，
 * 缺省值给一个有方向的常规风，比给 0 更接近它该有的样子。
 */
export function windAt(s: GameState, x: number, y: number): Wind {
  const tile = tileAtOn(s, EARTH, x, y);
  if (!tile) return { x: 0, y: 0 };
  const wx = tile.custom?.windX;
  const wy = tile.custom?.windY;
  if (typeof wx === 'number' && typeof wy === 'number' && Number.isFinite(wx) && Number.isFinite(wy)) {
    return { x: wx, y: wy };
  }
  return prevailingOf(s);
}

/** 风速（百分之一格/步）。判「大风」、面板读数都用它 */
export function windSpeedAt(s: GameState, x: number, y: number): number {
  const w = windAt(s, x, y);
  return Math.round(Math.sqrt(w.x * w.x + w.y * w.y));
}

/**
 * 风速 → 风力等级（0~12）。
 *
 * 用的是蒲福风的档数，不是我们的内部刻度：玩家看得懂"7 级风"，
 * 看不懂"风速 36"。一档 = 5 个内部刻度，正好让「大风」落在 7 级上。
 */
export function windLevelOf(speed: number): number {
  return Math.max(0, Math.min(12, Math.round(speed / 5)));
}

/** 这一格此刻刮不刮「大风」（判类用） */
export function isGaleAt(s: GameState, x: number, y: number): boolean {
  return windSpeedAt(s, x, y) >= TUNING.galeAt;
}

/**
 * 风场走一步：**从温度场推出来**，不是自己演化。
 *
 * 三步：
 *   1. 压力代理 `p ≈ −T`：冷空气重 → 高压，暖处低压。
 *   2. 温度先做一次 3×3 盒平滑。不做的话，山地与平原交界那一格的温差
 *      会变成一条一格宽的锯齿状"风口"，风场看着像噪点。
 *   3. 风 = 主导风 + k × ∇T（从高压吹向低压，也就是顺着温度梯度）。
 *
 * 全部整数与四则运算：不用 sin/cos，回放两端算出来的风一模一样。
 */
export function stepWind(s: GameState): void {
  const n = earthW(s) * earthH(s);
  const p = new Array<number>(n);

  for (let y = 0; y < earthH(s); y++) {
    for (let x = 0; x < earthW(s); x++) {
      let sum = 0;
      let cnt = 0;
      for (let dy = -1; dy <= 1; dy++) {
        for (let dx = -1; dx <= 1; dx++) {
          if (!tileAtOn(s, EARTH, x + dx, y + dy)) continue;
          sum += tempAt(s, x + dx, y + dy);
          cnt++;
        }
      }
      p[y * earthW(s) + x] = cnt === 0 ? 0 : Math.round(sum / cnt);
    }
  }

  const prev = prevailingOf(s);
  const cross = coriolisOf(s.seed);
  for (let y = 0; y < earthH(s); y++) {
    for (let x = 0; x < earthW(s); x++) {
      const i = y * earthW(s) + x;
      const tile = earthTiles(s)[i];
      if (!tile) continue;
      // 边界没有"外面那格"，梯度按 0 算：风在图的边上不会凭空拐弯
      const gx = x > 0 && x < earthW(s) - 1 ? p[i + 1]! - p[i - 1]! : 0;
      const gy = y > 0 && y < earthH(s) - 1 ? p[i + earthW(s)]! - p[i - earthW(s)]! : 0;
      /*
       * 梯度 → 风之前先**按地转偏向力拧一个角度**：北半球逆时针、南半球顺时针，
       * 偏转量随纬度增大（赤道 0、两极约 31°）。这就是"风不直着往低压走，
       * 而是绕着它转"的来历——不需要记住上一步的风，也不需要风暴中心的位置。
       *
       * 写成一阶形式（cos≈1，sin=cross/1000）而不是真算三角函数：
       * 角度本来就只有三十度上下，而且四则运算才保证回放逐格一致。
       */
      const rx = gx - (gy * cross) / 1000;
      const ry = gy + (gx * cross) / 1000;
      const wx = prev.x + Math.round((rx * TUNING.windGrad) / 1000);
      const wy = prev.y + Math.round((ry * TUNING.windGrad) / 1000);
      const windX = Math.max(-TUNING.windMax, Math.min(TUNING.windMax, wx));
      const windY = Math.max(-TUNING.windMax, Math.min(TUNING.windMax, wy));
      if (tile.custom?.windX !== windX || tile.custom?.windY !== windY) {
        setBoardTile(s, i, { ...tile, custom: { ...tile.custom, windX, windY } });
      }
    }
  }
}

/* ------------------------------------------------------------------ */
/* 3. 判类                                                             */
/* ------------------------------------------------------------------ */

/**
 * `(温度, 湿度, 降水) → 那 14 个标签`。
 *
 * 分水陆两条线：水温的曲线和气温完全不同（水几乎不结冰、也不酷暑），
 * 硬套一套阈值会得到"外海酷暑"这种结论。
 *
 * 判序从"最极端"往"最普通"走，第一个命中的就是答案。
 */
export function classifyClimate(
  temp: number,
  wet: number,
  precip: Precip,
  water: boolean,
  terrain?: Terrain,
  /** 离岸格数：水面用它决定"刮不刮得起风暴"；陆地不传 */
  distToLand?: number,
  /**
   * 这一格的风速（百分之一格/步）。判「大风」和「风暴」都要它。
   *
   * 传风速而不是布尔：阈值是**气象参数**、就住在本文件的 TUNING 里，
   * 判类函数只管"这个速度该落成哪个标签"。
   */
  windSpeed = 0,
): Climate {
  const sat = satOf(temp);
  const r = sat > 0 ? wet / sat : 0;
  // 地形自己也会让雾更早出现（山地抬升、山谷积水）
  const fogLine = TUNING.fogLine + (profileOf(terrain).fogBias ?? 0);

  if (water) {
    // 水面：先看冻不冻，再看风暴，最后才是雾和温和。
    //
    // 「风暴」要暖水才刮得起来：2°C 的外海下大雨只是阴天，不是台风。
    // 少了这道温度闸，冬天整片海都在刮风暴（实测踩到过）。
    if (temp <= 0) return 'frozen';
    if (temp <= 45) return 'driftIce';
    if (precip === 'heavy') {
      if (temp >= TUNING.hotAt) return 'thunder';
      // 越往外海越容易起风暴：贴岸（1 格）要很暖才刮，外海（4 格以上）暖一点就刮。
      // 沿岸是玩家发育的地方，不该常年被风暴堵着（实机反馈）。
      const d = distToLand ?? 1;
      const floor =
        d <= 1 ? TUNING.stormTemp.coast : d <= 3 ? TUNING.stormTemp.near : TUNING.stormTemp.open;
      /*
       * 风暴 = 雨够大 + 风够大 + 水够暖，三个条件缺一不可。
       *
       * 只看雨的话，外海的大雨一口气就是"风暴"，常年刮个不停；加上风这一条，
       * 风暴变成**有时机**的事：平时不刮，阵风那几天外海才起。这也顺带解释了
       * 为什么风季（秋）的海上更凶——不是随机，是那几天的风真的够大。
       */
      return temp >= floor && windSpeed >= TUNING.stormWind ? 'storm' : 'overcast';
    }
    if (precip === 'light') return 'overcast';
    if (r > fogLine) return 'fog';
    return 'mild';
  }

  // ── 降水：先定"下不下"，再定"下什么" ──
  if (precip !== 'none') {
    // 0°C 以下下的是雪。雪天在规则上就是严冬
    if (temp < TUNING.coldAt) return 'hardWinter';
    if (precip === 'heavy') return temp >= TUNING.hotAt ? 'thunder' : 'downpour';
    return 'overcast';
  }

  // ── 不下雨 ──
  //
  // 顺序：最极端的两头 → 雾 → 风 → 温度档。
  //
  // 「大风」原来只肯在"温和"那一段出现，因为那时候**效果来自标签**，
  // 抢了凉爽/温暖的档就等于没收掉它们的好处。现在效果由驱动直接算，
  // 标签只剩"挑一个最显眼的来讲"，所以风够大就该说大风——
  // 只是不抢零下的档（那时候"寒冷"更该被看见，而空军照样飞得慢）。
  if (temp < TUNING.hardWinterAt) return 'hardWinter';
  if (temp >= TUNING.blazingAt) return 'blazing';
  // 雾只肯在**偏凉**的时候起：雾是夜里地面辐射冷却的产物，
  // 28°C 加 85% 湿度是闷热，不是雾。少了这道温度闸，整个夏天都是雾天。
  if (temp < TUNING.warmAt && r > fogLine) return 'fog';
  // 大风只在"不冷不热也不酷热"的中段抢标签：严冬/酷暑更该被看见，
  // 而空军在那些地方照样飞得慢（效果不看标签）。
  if (temp >= TUNING.coldAt && temp < TUNING.hotAt && windSpeed >= TUNING.galeAt) return 'gale';
  if (temp < TUNING.coldAt) return r > TUNING.dampWet ? 'dampCold' : 'cold';
  if (temp < TUNING.coolAt) return r > TUNING.dampWet ? 'dampCold' : 'cool';
  if (temp < TUNING.warmAt) return 'mild';
  if (temp < TUNING.hotAt) return r > TUNING.dampWet ? 'dampHeat' : 'warm';
  return r > TUNING.dampWet ? 'dampHeat' : 'hot';
}

/**
 * 这一格现在是什么气候。
 *
 * 不算扩展有没有开——开不开由调用方决定（没开时根本不会调进来）。
 * 城市恒为温和：城市是"人住的地方"，自带供暖排水，让它也吃气候
 * 等于把一个全局乘数压到产能上，玩家除了骂人没事可做。
 */
export function climateAt(s: GameState, x: number, y: number): Climate {
  const tile = tileAtOn(s, EARTH, x, y);
  if (!tile) return 'mild';
  if (tile.terrain === 'city') return 'mild';
  const temp = tempAt(s, x, y);
  const wet = wetAt(s, x, y);
  const water = isWaterTerrain(tile.terrain);
  return classifyClimate(
    temp,
    wet,
    precipOf(wet, satEffAt(s, x, y)),
    water,
    tile.terrain,
    water ? distToLandOf(s, x, y) : undefined,
    // 风速同时决定「大风」（陆地、没雨）和「风暴」（水面、大雨）：
    // 前者是"风大得飞不动"，后者是"风大得船扛不住"。
    windSpeedAt(s, x, y),
  );
}

/** 某个单位脚下是什么气候 */
export function climateOfUnit(s: GameState, u: { x: number; y: number }): Climate {
  return climateAt(s, u.x, u.y);
}

/* ------------------------------------------------------------------ */
/* 4. 演化                                                             */
/* ------------------------------------------------------------------ */

/**
 * 温度走一步：向这一季的目标温度靠拢。
 *
 * `temp += (target − temp) × heat` **一个式子同时给出相位延迟和振幅衰减**：
 * 热容大的地方（水）走得慢，所以夏天最热时水还没热透、秋天转凉时水还暖着。
 * 不需要另写一条"延迟"规则。
 */
function stepTemperature(s: GameState): void {
  const n = earthW(s) * earthH(s);
  const next = new Array<number>(n);
  for (let y = 0; y < earthH(s); y++) {
    for (let x = 0; x < earthW(s); x++) {
      const i = y * earthW(s) + x;
      const heat = profileOf(earthTiles(s)[i]?.terrain).heat / 1000;
      const cur = tempAt(s, x, y);
      const target = tempTargetOf(s, x, y);
      next[i] = clampTemp(cur + Math.round((target - cur) * heat));
    }
  }
  for (let i = 0; i < n; i++) {
    const tile = earthTiles(s)[i];
    if (!tile) continue;
    if (tile.custom?.temp !== next[i]) setBoardTile(s, i, { ...tile, custom: { ...tile.custom, temp: next[i] } });
  }
}

/**
 * 湿度走一步：蒸发 → 平流 → 扩散 → 降水 → 截断。
 *
 * 平流是这一版新加的：**云会跟着风走**。用半拉格朗日写法——按风反推
 * "这团水汽上一步在哪"，再在四个角上双线性插值。任意风速都稳定
 * （显式对流要卡 CFL，风速一大就炸），代价是会有一点点数值抹平，
 * 正好顶替了一部分原本靠扩散做的平滑。
 *
 * 剩下的扩散仍然保留一小份：纯平流会让湿度场沿风向拉成丝，看着脏。
 */
function stepHumidity(s: GameState): void {
  const n = earthW(s) * earthH(s);
  const a = new Array<number>(n);
  const b = new Array<number>(n);

  // 1) 蒸发与损耗：`wet ← wet × (1 − 损耗) + 蒸发`
  //
  // 损耗这一步是**全图干湿的总闸门**：平衡湿度就是 `蒸发 / 损耗`。
  // 漏掉它的话湿度只增不减（降水只在超过饱和时扣一点），跑一年全图饱和、
  // 处处是雾——这条是实测踩出来的。
  for (let y = 0; y < earthH(s); y++) {
    for (let x = 0; x < earthW(s); x++) {
      const i = y * earthW(s) + x;
      const prof = profileOf(earthTiles(s)[i]?.terrain);
      const temp = tempAt(s, x, y);
      // 温度因子：−10°C 时 0.225，15°C 时 0.875，30°C 时 1.25
      const factor = Math.max(0.1, Math.min(2.0, 0.5 + (temp + 100) / 400));
      const decayed = wetAt(s, x, y) * (1 - TUNING.wetDecay);
      a[i] = clampWet(decayed + prof.evap * factor);
    }
  }

  // 2) 平流：半拉格朗日采样。
  //
  // 位移 = 风(百分之一格/步) × `wetDrift`。风 30 → 一步挪 0.3 格，
  // 32 格的图上一场雨跨图要 100 多步——正好是"云在慢慢走"的节奏。
  for (let y = 0; y < earthH(s); y++) {
    for (let x = 0; x < earthW(s); x++) {
      const i = y * earthW(s) + x;
      const w = windAt(s, x, y);
      const fx = x - (w.x * TUNING.wetDrift) / 10000;
      const fy = y - (w.y * TUNING.wetDrift) / 10000;
      // 采样点钳在图内：边界按"贴边那格的湿度"算，不让水汽漏出地图
      const cx = Math.max(0, Math.min(earthW(s) - 1, fx));
      const cy = Math.max(0, Math.min(earthH(s) - 1, fy));
      const x0 = Math.floor(cx);
      const y0 = Math.floor(cy);
      const x1 = Math.min(earthW(s) - 1, x0 + 1);
      const y1 = Math.min(earthH(s) - 1, y0 + 1);
      const tx = cx - x0;
      const ty = cy - y0;
      const top = a[y0 * earthW(s) + x0]! * (1 - tx) + a[y0 * earthW(s) + x1]! * tx;
      const bot = a[y1 * earthW(s) + x0]! * (1 - tx) + a[y1 * earthW(s) + x1]! * tx;
      b[i] = clampWet(top * (1 - ty) + bot * ty);
    }
  }

  // 3) 扩散：向四邻的**均值**靠拢（凸组合，任意 D 都稳定）
  for (let y = 0; y < earthH(s); y++) {
    for (let x = 0; x < earthW(s); x++) {
      const i = y * earthW(s) + x;
      let sum = 0;
      let cnt = 0;
      if (x > 0) { sum += b[i - 1]!; cnt++; }
      if (x < earthW(s) - 1) { sum += b[i + 1]!; cnt++; }
      if (y > 0) { sum += b[i - earthW(s)]!; cnt++; }
      if (y < earthH(s) - 1) { sum += b[i + earthW(s)]!; cnt++; }
      // 没有邻居（1×1 的图）：原地不动，绝不除以 0
      a[i] = cnt === 0 ? b[i]! : b[i]! + TUNING.wetDiffuse * (sum / cnt - b[i]!);
    }
  }

  // 4) 降水：过饱和的部分凝结掉——按**比例**而不是固定值。
  //
  // 固定扣量做过一版，问题是要么"永远差一点点到不了大雨"、要么"一次倒空
  // 之后连旱十回合"。按比例凝结让过饱和量稳定在 `蒸发 / rainDrain`：
  // 水面（蒸發 8.5）能到 +21、平地（2.6）只有 +6，大雨自然只落在大片水上。
  for (let y = 0; y < earthH(s); y++) {
    for (let x = 0; x < earthW(s); x++) {
      const i = y * earthW(s) + x;
      const sat = satEffAt(s, x, y);
      let v = a[i]!;
      const over = v - sat;
      if (over > 0) {
        v -= Math.max(TUNING.rainMinDrain, Math.round(over * TUNING.rainDrain));
      }
      b[i] = clampWet(v);
    }
  }

  // 5) 写回
  for (let i = 0; i < n; i++) {
    const tile = earthTiles(s)[i];
    if (!tile) continue;
    if (tile.custom?.wet !== b[i]) setBoardTile(s, i, { ...tile, custom: { ...tile.custom, wet: b[i] } });
  }
}

/**
 * 整张场走一步。每轮走完调一次（`onRoundEnd`，和季节同一个节拍）。
 *
 * 2027-01-01 用户反馈「天气变化太快」：原来挂在每方回合开始，两人局一轮走两步、
 * 三人局一轮走三步，现在改成**每轮一步**。
 *
 * 一年 40 轮 = 40 步：陆地热容 260‰ 在 20 步里走完 99%，
 * 水面 40‰ 只走完 28%（原来 80 步走 56%）——**这就是相位延迟**。玩家看到的是
 * "夏天到了，但海还是凉的，雾要到秋天才散"。
 */
export function stepClimateField(s: GameState): void {
  stepTemperature(s);
  // 风是从温度场推出来的，所以必须排在温度之后、湿度之前：
  // 先有这一季的温差，才有这一季的风；湿度再按这股风走。
  stepWind(s);
  stepHumidity(s);
}

/* ------------------------------------------------------------------ */
/* 5. 给面板用的文案                                                   */
/* ------------------------------------------------------------------ */

/** 温度显示：整数 0.1°C → `23.4°C` */
export function formatTemp(temp: number): string {
  const sign = temp < 0 ? '−' : '';
  const abs = Math.abs(temp);
  return `${sign}${Math.floor(abs / 10)}.${abs % 10}°C`;
}

/** 降水显示 */
export function precipLabel(p: Precip): string {
  return p === 'heavy' ? '大雨' : p === 'light' ? '小雨' : '无';
}
