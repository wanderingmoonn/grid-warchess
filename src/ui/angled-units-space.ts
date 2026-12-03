/**
 * 太空扩展包（`space-age`）全 32 个单位的斜俯视微缩沙盘绘制表。
 *
 * 风格锚点：**直接接在 era7（装甲时代）后面**，不另起一套语言——
 * 冷硬军绿复合装甲 + 工业警示黄 + 暗钢骨架 + 战术青蓝光电，
 * 西北受光、东南背光，0.62~0.72px 克制描边，纯色块、无渐变、无发光、无动画。
 *
 * 分五期做（计划见 `docs/SPACE-2.2-HANDOVER.md` 第零节）：
 * - 第 1 期：火箭发射井（试水）—— ✅ 完成
 * - 第 2 期：其余 3 座井 + 导弹井 + 6 种桁架舱格 —— ✅ 完成
 * - 第 3 期：空间站剩余 4 件（核心舱 / 机械臂 / 舱口 / 太空装甲）
 * - 第 4 期：5 个人形宇航兵
 * - 第 5 期：月球 7 件
 *
 * 公用零件在 `angled-units-space-parts.ts`（`poly` / `seg` / `shadow` / `ring` /
 * `getSpaceMat` / `paintDigPlatform` / `paintHatch` / `paintRocket` /
 * `paintHullBox` / `paintSolarWing`）。
 * **那个文件不能 import 兵种定义**，原因见它的文件头。
 *
 * ── 三条尺寸口径（第 1 期返工后定下，别再踩）──
 *
 * 1. **渲染层不会因为 `footprint: 2` 就放大模型**。它只是把锚点挪到两格中心，
 *    画多大由画法自己定。1×1 按半宽 13 画、2×2 按半宽 32 画。
 * 2. **`ringRx` 不要跟着模型给满**。选中圈是菱形，给满会伸到相邻格上。
 *    经验值：`ringRx ≈ 模型半宽 × 0.82`。
 * 3. **`hitTop` 要盖住最高的零件**（天线、桅杆都算），否则点不动。
 */

import type { AngledUnitPaintOpts, TeamClothPalette } from './angled-units.ts';
import type { Era1UnitSpec } from './angled-units-era1.ts';
import {
  paintAstronaut,
  paintCargoPod,
  paintLandingPad,
  paintMissileBallistic,
  paintMissileCluster,
  paintMissileCruise,
  paintMissileIntercept,
  paintMissileSilo,
  paintMoonHelium3,
  paintMoonMassDriver,
  paintMoonMonument,
  paintMoonSettlement,
  paintMoonTitanium,
  paintOrbitalGuard,
  paintOrbitalTrooper,
  paintRocketSilo,
  paintSiloAdvanced,
  paintSiloHeavy,
  paintSiloLight,
  paintSpaceEngineer,
  paintSpaceTrooper,
  paintStationArmor,
  paintStationCannon,
  paintStationComm,
  paintStationCore,
  paintStationHatch,
  paintStationLabGravity,
  paintStationLabMaterial,
  paintStationLife,
  paintStationRemote,
  paintStationSolar,
  paintStationThruster,
} from './angled-units-space-parts.ts';

export type SpacePal = TeamClothPalette;
export type SpacePaint = (ctx: CanvasRenderingContext2D, pal: SpacePal, opts: AngledUnitPaintOpts) => void;

export const SPACE_UNIT_SPECS: Readonly<Record<string, Era1UnitSpec>> = {
  /* ── 第 1~2 期：五座井 ───────────────────────────────────────────── */

  /*
   * 火箭发射井 · 420 金 · 2×2 · 时代 5 · 视野 4
   *
   * 实测模型宽 64 局部单位 = 45px，占两格斜宽（53.8px）的 84%，
   * 和 era6/era7 的 1×1 建筑（占 76%）同档。
   */
  rocket_silo: { paint: paintRocketSilo, ringRx: 26, ringRy: 9.2, barY: 10.4, hitTop: 42 },

  /*
   * 小型火箭发射井 · 340 金 · 1×1 · 时代 6
   * 小圆基坑 + 最矮的箭。
   */
  rocket_silo_light: { paint: paintSiloLight, ringRx: 13.0, ringRy: 5.6, barY: 6.0, hitTop: 26 },

  /*
   * 重型火箭发射井 · 760 金 · 2×2 · 时代 6 · 装 5
   * 最高的一座（箭顶 -43 + 桁架到 -21），`hitTop` 要给到 46。
   */
  rocket_silo_heavy: { paint: paintSiloHeavy, ringRx: 26, ringRy: 9.4, barY: 10.8, hitTop: 52 },

  /*
   * 高级火箭发射井 · 1150 金 · 1×1 · 时代 7 · 发 3 装 6
   * 一格塞满：箭顶到 -41，右侧还有数据塔。
   */
  rocket_silo_advanced: { paint: paintSiloAdvanced, ringRx: 13.0, ringRy: 5.6, barY: 6.0, hitTop: 50 },

  /* 导弹发射井 · 380 金 · 1×1 · 时代 6 —— 冷发射井口 + 黄条纹，和火箭井区分 */
  missile_silo: { paint: paintMissileSilo, ringRx: 13.4, ringRy: 5.8, barY: 6.2, hitTop: 24 },

  /* ── 第 2 期：六种桁架舱格（都 1×1，长在甲板上）──────────────────── */

  /*
   * 太阳能舱 · 240 金 · +12 电
   * 两侧电池板伸到 ±19.8，但那是"竖着的薄片"，不吃格子；
   * 选中圈仍按一格给（11），不然会圈到隔壁模块上。
   */
  'station-solar': { paint: paintStationSolar, ringRx: 13.6, ringRy: 6.4, barY: 5.4, hitTop: 12 },

  /* 维生仓 · 360 金 · 圆罐，顶到 -18（含风扇） */
  'station-life-support': { paint: paintStationLife, ringRx: 11.4, ringRy: 5.6, barY: 5.6, hitTop: 24 },

  /* 推进器舱 · 420 金 · 喷口朝东南，底部多占一点纵向 */
  'station-thruster': { paint: paintStationThruster, ringRx: 12.4, ringRy: 6.0, barY: 6.2, hitTop: 22 },

  /* 遥感模块 · 380 金 · 大碟偏向东南，横向给宽一点 */
  'station-remote': { paint: paintStationRemote, ringRx: 12.6, ringRy: 5.6, barY: 5.6, hitTop: 32 },

  /* 微重力研究室 · 450 金 · 顶面离心机 */
  'station-lab-gravity': { paint: paintStationLabGravity, ringRx: 12.4, ringRy: 5.6, barY: 5.6, hitTop: 22 },

  /* 材料研究室 · 450 金 · 顶面试片 + 熔炉口 */
  'station-lab-material': { paint: paintStationLabMaterial, ringRx: 12.4, ringRy: 5.6, barY: 5.6, hitTop: 22 },

  /* 通讯模块 · 340 金 · 高桅杆到 -18.4，`hitTop` 给到 30 */
  'station-comm': { paint: paintStationComm, ringRx: 12.0, ringRy: 5.6, barY: 5.6, hitTop: 26 },

  /* ── 第 3 期：空间站剩余 4 件 ───────────────────────────────────── */

  /*
   * 空间站核心舱 · 造价 0 · 只能由发射井送上去 · 1×1
   *
   * **整座站的主体**，所以画得比普通舱格大一圈、高一截（lift 15 对 10）。
   * 顶端对接口 + 侧面一整条青色观察带，在一堆均匀白箱子里最扎眼。
   */
  'station-core': { paint: paintStationCore, ringRx: 15.2, ringRy: 6.6, barY: 6.6, hitTop: 24 },

  /*
   * 攻击型机械臂 · 620 金 · 30 伤害 / 回合
   * 名字 2026-12-02 从「轨道炮舱」改成机械臂，画法跟着改名走：
   * 折叠臂 + 液压剪，不画炮管。臂往东南伸到 +22，横向要留够。
   */
  'station-cannon': { paint: paintStationCannon, ringRx: 12.6, ringRy: 6.0, barY: 5.6, hitTop: 26 },

  /*
   * 舱口 · 350 金 · 进也走它、出也走它（2026-12-02 两个口合并）
   * 顶上一个贯通圆筒 + 两条方向相反的导轨，别画成单向门。
   */
  'station-hatch': { paint: paintStationHatch, ringRx: 12.4, ringRy: 5.8, barY: 5.4, hitTop: 22 },

  /*
   * 太空装甲 · 300 金 · 生命 180 / 护甲 14 / 不发电
   * 全家最矮（lift 5.4）——"矮而厚"就是它的视觉定义。
   * 顶上还有一条黄警示带，`hitTop` 只给 16 就够。
   */
  'station-armor': { paint: paintStationArmor, ringRx: 12.8, ringRy: 6.2, barY: 6.0, hitTop: 16 },

  /* ── 第 4 期：五个宇航兵（人形，组件 H 换参数）────────────────── */

  /*
   * 航天员 · 220 金 · 血 24 / 甲 2 / 攻 3 · 时代 5
   * 最朴素的一个：圆头盔 + 小背包 + 空手。高约 22（和 era6 步兵同档）。
   */
  astronaut: { paint: paintAstronaut, ringRx: 9.8, ringRy: 4.4, barY: 4.6, hitTop: 26 },

  /* 航天工程师 · 300 金 · 血 36 / 甲 4 / 攻 6 · 手持电钻 + 工具腰带 */
  space_engineer: { paint: paintSpaceEngineer, ringRx: 10.4, ringRy: 4.4, barY: 4.6, hitTop: 26 },

  /* 太空突击队 · 380 金 · 血 52 / 甲 6 / 攻 34 · 加护甲板 + 步枪，身高 1.1 */
  space_trooper: { paint: paintSpaceTrooper, ringRx: 10.8, ringRy: 4.6, barY: 4.8, hitTop: 28 },

  /* 轨道空降师 · 480 金 · 血 140 / 甲 14 / 攻 50 · 短翼盔 + 大背包 + 长枪，身高 1.18 */
  orbital_trooper: { paint: paintOrbitalTrooper, ringRx: 12.0, ringRy: 4.8, barY: 5.0, hitTop: 32 },

  /* 轨道空天军 · 760 金 · 血 340 / 甲 24 / 攻 140 · 双筒目镜 + 肩发 + 金边，身高 1.32 */
  orbital_guard: { paint: paintOrbitalGuard, ringRx: 12.4, ringRy: 5.0, barY: 5.2, hitTop: 40 },

  /* ── 第 5 期：月球七件 ─────────────────────────────────────────── */

  /* 月球定居点 · 380 金 · 2×2 · 血 160 —— 一圈圆筒舱 + 穹顶骨架（落成后就是一座城） */
  moon_settlement: { paint: paintMoonSettlement, ringRx: 26, ringRy: 9.8, barY: 10.8, hitTop: 24 },

  /* 氦-3 采集站 · 380 金 · 每回合 +127 金 —— 斜插进地里的采样管 + 储罐 */
  moon_helium3: { paint: paintMoonHelium3, ringRx: 12.8, ringRy: 6.0, barY: 5.8, hitTop: 18 },

  /* 钛采矿站 · 520 金 · 只能建在环形山 —— 挖坑 + 矿斗（和氦站靠"插 vs 挖"区分） */
  moon_titanium: { paint: paintMoonTitanium, ringRx: 12.8, ringRy: 6.2, barY: 6.0, hitTop: 18 },

  /* 纪念碑 · 400 金 · 每方 1 座 · 全军伤害 +10% —— 高方尖碑，全场最高 */
  moon_monument: { paint: paintMoonMonument, ringRx: 11.6, ringRy: 5.6, barY: 5.8, hitTop: 32 },

  /* 质量投射器 · 900 金 · 攻 320 打地球 —— 电磁加速导轨斜指天空 */
  moon_mass_driver: { paint: paintMoonMassDriver, ringRx: 12.6, ringRy: 6.4, barY: 6.2, hitTop: 34 },

  /* 接驳站 · 224 金 · 2×2 —— 一块停机坪（H 标线 + 导航灯），不是建筑 */
  'landing-pad': { paint: paintLandingPad, ringRx: 23.0, ringRy: 8.8, barY: 9.6, hitTop: 16 },

  /* 货箱 · 造价 0 · 空投落地的运输箱 —— 绿箱 + 投放挂钩 + 黄黑警示带 */
  'cargo-pod': { paint: paintCargoPod, ringRx: 11.6, ringRy: 5.6, barY: 5.8, hitTop: 24 },

  /* ── 第 5 期：四种导弹（组件 B 换参数）────────────────────────── */

  /* 集束导弹 · 300 金 · 攻 24 · 射程 3 —— 短粗 + 侧挂一束小弹 */
  'missile-cluster': { paint: paintMissileCluster, ringRx: 10.0, ringRy: 4.6, barY: 4.8, hitTop: 20 },

  /* 巡航导弹 · 360 金 · 攻 90 · 射程 7 —— 细长 + 一对长平翼（像飞机） */
  'missile-cruise': { paint: paintMissileCruise, ringRx: 11.0, ringRy: 4.8, barY: 5.0, hitTop: 20 },

  /* 弹道导弹 · 420 金 · 攻 100 · 射程 2 —— 最粗的蘑菇头锥 + 助推 */
  'missile-ballistic': { paint: paintMissileBallistic, ringRx: 10.6, ringRy: 5.0, barY: 5.2, hitTop: 22 },

  /* 拦截弹 · 320 金 · 攻 25 · 射程 10 —— 最细最长 + 尖头锥 */
  'missile-intercept': { paint: paintMissileIntercept, ringRx: 10.6, ringRy: 4.6, barY: 4.8, hitTop: 20 },
};
