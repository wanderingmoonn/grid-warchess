/**
 * 第 13 只收容物「死亡终结」（R4 / D4，世界规则型）的常量。
 *
 * 作者 2026-12-24 晚拍板的口径（详见 docs/DESIGN-CONTAINMENT-WORLD-RULES-2026-12-24.md §六）：
 *   · 能力「死亡终结」`death-end`，**信息深度 66**：
 *       ① 拦截单位死亡时的清场（不删单位、不跑亡语、**不记击杀**、不掉落；**建筑和城市不拦截**）；
 *       ② 每个 turn 开始给所有「没有身后事状态、hp=0」的单位施加「身后事」状态；
 *       ③ **拦截也参与信息深度裁决**：被现实稳定光环（初始 90）覆盖的地方，66 < 90 → 无效化 → 走正常死亡。
 *   · 状态「身后事」`afterlife`，**信息深度 66**：永恒负面（noDecay）；
 *       每个单位自己的回合开始时：n（死后时间，起始 0）+1、疯癫度 += 10×n²；
 *       视野 + ⌈疯癫度^(1/10)⌉；疯癫度 > 最大生命 → 过心灵坚壁转「死者」阵营；
 *       转换后继续积累。
 *   · 「死者」阵营：独立席位 `@afterlife`，名字「死者」，颜色黑色。
 *
 * 本模块挂在 `CONTAINMENT_SUB_RULES`（子条目，`Expansion` 同形状）——只有世界规则型走子条目。
 */
import { CONTAINMENT_ID } from '../constants.ts';

/** 子条目 id（世界规则名） */
export const DEATH_END = 'death-end';
/** 能力「死亡终结」id（拦截死亡 / 施加身后事的来源能力） */
export const DEATH_END_ABILITY = 'death-end';
/** 能力「死亡终结」的信息深度（作者 2026-12-24 定） */
export const DEATH_END_DEPTH = 66;

/** 状态「身后事」id */
export const AFTERLIFE_STATUS = 'afterlife';
/** 状态「身后事」的信息深度（作者 2026-12-24 定：和「死亡终结」同为 66） */
export const AFTERLIFE_DEPTH = 66;

/** 「死者」阵营的独立席位 */
export const AFTERLIFE_SEAT_KEY = '@afterlife';
export const AFTERLIFE_SEAT_NAME = '死者';
/** 「死者」阵营的颜色：黑色（作者 2026-12-24 晚定） */
export const AFTERLIFE_SEAT_COLOR = '#000000';
/** 「死者」单兵 AI profile id */
export const AFTERLIFE_AI_PROFILE = 'death-end-wander';

/** 疯癫度累加的系数：第 n 回合 += 10 × n²（n 为「死后时间」，起始 0） */
export const AFTERLIFE_MADNESS_BASE = 10;
/** 视野增益：+ ⌈疯癫度^(1/10)⌉（10 次方根向上取整） */
export const AFTERLIFE_VISION_ROOT = 10;

/** 单位 `custom` 上存「身后事」的两个键（不动 types.ts、不改存档版本号） */
export const AFTERLIFE_CUSTOM_N = 'afterlife:n';
export const AFTERLIFE_CUSTOM_MADNESS = 'afterlife:madness';

/** 兼容导出：外来代码可能从这里取包的 id */
export { CONTAINMENT_ID };
