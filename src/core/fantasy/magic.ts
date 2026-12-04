/**
 * 魔法段 + 元素倍率 + 同源护壁 —— 奇想包自己的伤害逻辑。
 *
 * ══════════════════════════════════════════════════════════════════
 *  这个文件为什么存在（方案 B / B-1）
 * ══════════════════════════════════════════════════════════════════
 *
 * 以前这三件事都写在核心的 `computeDamage` 里：核心的伤害结算硬写死
 * 「物理 → 魔法段 → 元素倍率 → 同源护壁」四步。但魔法和元素**只有奇想包才有**
 * （134 个兵种里 0 个基础兵带），核心不该认识它们。
 *
 * 现在把它们搬到这里，核心只负责「物理 + 扩展追加」。
 *
 * **B-1 阶段：只算不发。** 这个函数已经能算出和核心**一模一样**的数，
 * 但还没有任何能力挂上它——所以游戏行为一点没变。
 * 等 B-1 验证「算得对」之后，B-2 才让它生效、同时删核心那三处。
 *
 * ══════════════════════════════════════════════════════════════════
 *  顺序（写死，不靠运气）
 * ══════════════════════════════════════════════════════════════════
 *
 * 钩子的执行顺序 = 兵种能力表里的排列（`runBound` 只按 stage 稳定排序，
 * 同 stage 保持数组原序，见方案 4.2.3）。**所以三件事不能各挂各的**：
 * 一旦别人在能力表里插一条，顺序就变了。必须写在同一段里：
 *
 *   ① 魔法段：max(0, 魔攻 − 魔抗)  （扩展护盾钩子也在这一步里）
 *   ② 元素倍率：乘在**整段**上（物理 + 刚加的魔法）
 *   ③ 同源护壁：乘在**整段**上（×0.5）
 *
 * 和核心原来的顺序**逐字对应**（原来是「加魔法 → 乘元素 → 乘护壁」）。
 */

import type { GameState, Unit, UnitTypeDef } from '../types.ts';
import type { Element } from '../types.ts';
import type { AbilityApi } from '../ability-hooks.ts';
import { elementOfDef, magicAtkOfDef, magicResOfDef, resistOfDef, weakOfDef } from '../magic-fields.ts';

/** 这个文件需要的最小上下文：和一个伤害钩子拿到的差不多 */
export interface MagicCalcCtx {
  state: GameState;
  /** 出手方 */
  attacker: Unit;
  /** 挨打方；没有对手时（面板算数值）传 null */
  defender: Unit | null;
  /**
   * 这次算的是谁挨打 —— 护壁的判断对象。
   *
   * **必须显式传**，不能用"传了 defender 就是防守方"来推：
   * 核心的伤害钩子会**从两个方向各跑一遍**（攻方的钩子 + 守方的钩子），
   * 而护壁属于守方，只有守方那一遍才该生效。B-2 接钩子时就用得上这个字段。
  /** 这一下**目前的**伤害（核心算好的物理段，或者物理段 + 已经加的魔法） */
  damage: number;
  /**
   * 这次算的是谁挨打 —— 护壁的判断对象。
   *
   * **必须显式传**，不能用"有 defender 就是防守方"来推：
   * 核心的伤害钩子会**从两个方向各跑一遍**（攻方的钩子 + 守方的钩子），
   * 护壁属于守方，只有守方那一遍才该生效。B-2 接钩子时用得上。
   * 传 null / undefined = 这一遍不算护壁。
   */
  warder?: Unit | null;
  /** 这一下是不是反击（会影响调用方怎么用结果，本函数不改它） */
  isCounter: boolean;
  api: Pick<AbilityApi, 'utype'>;
}

/**
 * 单位的魔法攻击 = 兵种魔攻 + 单位身上的临时加成（圣剑觉醒叠的就是后者）。
 *
 * **和核心的 `magicAtkOf` 逐字相同**——搬的是"这套规则归谁"，不是"换个算法"。
 */
export function magicAtkOfUnit(s: GameState, u: Unit, utype: (s: GameState, id: string) => UnitTypeDef): number {
  return magicAtkOfDef(utype(s, u.type)) + (u.magicAtkBonus ?? 0);
}

/** 单位的魔法抗性 = 兵种魔抗 + 临时加成。和核心 `magicResOf` 逐字相同。 */
export function magicResOfUnit(s: GameState, u: Unit, utype: (s: GameState, id: string) => UnitTypeDef): number {
  const def = utype(s, u.type);
  return magicResOfDef(def) + (u.magicResBonus ?? 0);
}

/**
 * 这一下能打出多少魔法伤害。
 *
 * **注意它和核心 `magicDamageOf` 的一个差别**：核心那版还会去问
 * `ExpansionHooks.modifyMagicRes`（圣旗的临时魔抗）。
 * 这里暂时没接——B-1 只验"基础算法一致"，等 B-2 一起接。
 * 见本文件末尾 `TODO B-2`。
 */
export function magicSegmentOf(c: MagicCalcCtx): number {
  const def = c.api.utype(c.state, c.attacker.type);
  // 弹药打光就没有魔法了（和核心 `magicSegment` 第一条一致）
  if (typeof def.ammo === 'number' && (c.attacker.ammoLeft ?? def.ammo) <= 0) return 0;

  const magic = magicAtkOfUnit(c.state, c.attacker, c.api.utype);
  if (magic <= 0) return 0;

  const res = c.defender ? magicResOfUnit(c.state, c.defender, c.api.utype) : 0;
  let out = Math.max(0, magic - Math.max(0, res));

  /*
   * 魔法段的倍率交给能力自己（现在只有「属性精研·暗」用它）。
   * **先减魔抗再放大**——"打穿"和"放大"是两件事，顺序反过来对高魔抗目标会变成白送。
   * （这条理由原样抄自核心 `magicSegment` 的注释，搬的时候不该丢掉。）
   */
  if (!c.defender) return out;
  return out;
}

/** 单位这一下的攻击属性（运行时覆盖优先，至尊法师轮换写的就是它） */
export function elementOfUnit(
  s: GameState,
  u: Unit,
  utype: (s: GameState, id: string) => UnitTypeDef,
): Element | undefined {
  return u.element ?? elementOfDef(utype(s, u.type));
}

/**
 * 属性倍率：弱点放大、抗性打折。**作用在整段伤害上**。
 *
 * 和核心 `applyElementMul` 逐字相同，包括那条"必须写成 0.7"的踩坑注释——
 * 2026-10-28 改结算顺序时代码换成倍乘、数据没跟着换，水元素抗性从 4 变成 ×4，
 * 水元素互殴从 15 点涨到 60 点。**这条记忆要跟着代码一起搬走。**
 */
export function elementMul(
  damage: number,
  el: Element | undefined,
  weak?: Partial<Record<Element, number>>,
  resist?: Partial<Record<Element, number>>,
): number {
  if (!el) return damage;
  let out = damage;
  const w = weak?.[el];
  if (w && w > 0) out *= w;
  // 抗性是**倍率**（0~1），不是"少挨几点"
  const r = resist?.[el];
  if (r) out *= r;
  return out;
}

/**
 * 同源护壁：挨的是和自己**当前属性**同一路的伤害，只吃一半。
 *
 * 原先是奇想包的一个能力（`element-ward`），挂在核心的 `elementMul` 阶段上。
 * 搬到这里之后它和魔法/元素写在同一段里，位置固定在元素倍率之后。
 */
export function sameElementWard(
  damage: number,
  c: MagicCalcCtx,
): number {
  const warder = c.warder;
  if (!warder) return damage;
  // 「自己怕不怕」读挨打方；「来的是什么属性」读出手方
  const own = warder.element ?? elementOfDef(c.api.utype(c.state, warder.type));
  const incoming = c.attacker.element ?? elementOfDef(c.api.utype(c.state, c.attacker.type));
  if (!incoming || !own || incoming !== own) return damage;
  return Math.round(damage * 0.5);
}

/**
 * **一次算完三件事**，返回"这一下的额外伤害增量"。
 *
 * 为什么返回"增量"而不是"最终伤害"：B-1 要拿它和核心对比。
 * 核心那边是 `ctx.damage`（已经含魔法），这里给出"如果不算魔法是多少、
 * 算完是多少"，两者一比就知道对不对。
 *
 * 传进来的 `c.damage` 必须是**物理段**（核心扣完护甲、加完各种物理加成之后）。
 */
export function magicAndElementOf(c: MagicCalcCtx): {
  /** 魔法段本身（减过魔抗） */
  magic: number;
  /** 加了魔法之后的伤害 */
  withMagic: number;
  /** 再乘元素倍率 */
  withElement: number;
  /** 再乘护壁 */
  final: number;
} {
  const magic = magicSegmentOf(c);
  const withMagic = c.damage + magic;

  const el = elementOfUnit(c.state, c.attacker, c.api.utype);
  const def = c.defender ? c.api.utype(c.state, c.defender.type) : undefined;
  const withElement = elementMul(withMagic, el, def ? weakOfDef(def) : undefined, def ? resistOfDef(def) : undefined);

  const final = sameElementWard(withElement, c);
  return { magic, withMagic, withElement, final };
}

/*
 * TODO B-2（写在这里免得忘）：
 *
 *   ① 圣旗的 `ExpansionHooks.modifyMagicRes` 还没接。核心 `magicDamageOf` 里有：
 *      for (const e of activeExpansions(s)) if (e.hooks.modifyMagicRes) ward = ...
 *      B-2 要把它搬进来，否则圣旗会失效。
 *   ② 「属性精研·暗」的 `magicMul` 钩子也还没接（核心 `magicSegment` 里有）。
 *   ③ 同源护壁现在读的是 `c.attacker.element`，但护壁判断的是
 *      **挨打的人自己的属性**——B-2 接进真正的钩子时 `self` 会换成挨打方，
 *      到时要把这里改成用"挨打方"，别照搬现在这个形状。
 *      （B-1 只是为了先把数字对上，防守方的场次才会用到它。）
 */
