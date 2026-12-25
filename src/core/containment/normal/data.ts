/**
 * 收容物 · 世界规则型 · 「常态」（R4 / D3，2026-12-24 晚）的常量。
 *
 * 规则（作者 2026-12-24 晚拍板，详细方案见 `docs/DESIGN-CONTAINMENT-WORLD-RULES-2026-12-24.md` §五）：
 *   · 连续 `NORMAL_QUIET_ROUNDS`（= 10）圈（`state.round`，每人各走一次算一圈）里既没有
 *     「时代升级」（任何有主、非废墟的城 `city.era` 升高）也没有「单位种类数刷新纪录」
 *     （某方在场单位的种类数——按 `u.type` 去重、建筑也算、物品也算——超过该方历史最高）
 *     → 进入「常态」持续态；
 *   · 持续态里**每个 round 开始时**（一圈走完那一下）随机召唤 1 只未进场的收容物进场
 *     （走螺旋路/资料卷同一条 `releaseUnfieldedContainment` 路，来源能力 = 能力「常态」深度 101）；
 *   · 一旦再出现一次时代升级或种类数新高 → 解除，静默从 0 重新数（下次还要再等 10 圈）。
 *
 * 本模块挂在 `CONTAINMENT_SUB_RULES`（子条目，`Expansion` 同形状）——只有世界规则型走子条目。
 */

/** 子条目 / 收容物 id */
export const NORMAL = 'normal';

/** 「常态」能力 id（也是常态召唤的 `sourceAbility`；名字就叫「常态」） */
export const NORMAL_ABILITY = 'normal';
/** 能力「常态」的信息深度：101（作者 2026-12-24 晚定）——> 现实稳定光环的初始 90，不被光环挡 */
export const NORMAL_DEPTH = 101;

/** 连续多少圈没有事件就进入常态（常量，方便调；作者 2026-12-24 晚定 = 10） */
export const NORMAL_QUIET_ROUNDS = 10;

/**
 * `state.custom` 里的键（带命名空间，不动 `GameState` 的具名字段、不改存档版本号）。
 * 缺省按 0 / 空处理；开局或中途打开时在 `onRuleEnabled` 里初始化。
 */
export const NORMAL_CUSTOM_KEY = 'normal:state';

/** 常态的持久状态（存在 `state.custom['normal:state']` 上） */
export interface NormalState {
  /** 连续静默的圈数（收到事件就清零） */
  quiet: number;
  /** 是否处于持续态（常态生效中：每圈召唤 1 只） */
  active: boolean;
  /** 每方的历史最高「单位种类数」（按 u.type 去重、只数 hp > 0；建筑也算、物品也算） */
  best: Record<string, number>;
  /** 本圈里有没有发生过「时代升级 / 种类数新高」（`doEndTurn` 一圈走完时结算后清零） */
  sawEvent: boolean;
}

/** 一份全新的常态状态（数值全 0） */
export function freshNormalState(): NormalState {
  return { quiet: 0, active: false, best: {}, sawEvent: false };
}
