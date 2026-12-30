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
import { activeExpansions } from '../expansions.ts';
import type { TrueDamageAddCtx } from '../expansions.ts';
import { elementOfDef, elementOfUnitIn, magicAtkOfDef, magicResOfDef, resistOfDef, weakOfDef } from '../magic-fields.ts';

/** 弹药余量（`Unit.custom.ammoPlus.left`；没写过 = 满的）。从 `Unit.ammoLeft` 搬来 */
function ammoLeftIn(u: { custom?: Record<string, unknown> }, max: number): number {
  const v = (u.custom?.['ammoPlus'] as { left?: number } | undefined)?.left;
  return typeof v === 'number' ? Math.max(0, v) : max;
}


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
  api: Pick<AbilityApi, 'utype' | 'ammoOf'>;
}

/**
 * 单位的魔法攻击 = 兵种魔攻 + 单位身上的临时加成（圣剑觉醒叠的就是后者）。
 *
 * **和核心的 `magicAtkOf` 逐字相同**——搬的是"这套规则归谁"，不是"换个算法"。
 */
export function magicAtkOfUnit(s: GameState, u: Unit, utype: (s: GameState, id: string) => UnitTypeDef): number {
  return magicAtkOfDef(utype(s, u.type)) + numCustom(u, 'magicAtkPlus');
}

/** 单位的魔法抗性 = 兵种魔抗 + 临时加成。和核心 `magicResOf` 逐字相同。 */
export function magicResOfUnit(s: GameState, u: Unit, utype: (s: GameState, id: string) => UnitTypeDef): number {
  const def = utype(s, u.type);
  return magicResOfDef(def) + numCustom(u, 'magicResPlus');
}

/**
 * 这一下能打出多少魔法伤害。
 *
 * **注意它和核心 `magicDamageOf` 的一个差别**：核心那版还会去问
 * `ExpansionHooks.modifyExtraResist`（圣旗的临时魔抗）。
 * 这里暂时没接——B-1 只验"基础算法一致"，等 B-2 一起接。
 * 见本文件末尾 `TODO B-2`。
 */
export function magicSegmentOf(c: MagicCalcCtx): number {
  // 弹药打光就没有魔法了（和核心 `magicSegment` 第一条一致）
  const maxAmmo = c.api.ammoOf(c.state, c.attacker);
  if (maxAmmo > 0 && ammoLeftIn(c.attacker, maxAmmo) <= 0) return 0;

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
  return elementOfUnitIn(u) ?? elementOfDef(utype(s, u.type));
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
  const own = elementOfUnitIn(warder) ?? elementOfDef(c.api.utype(c.state, warder.type));
  const incoming = elementOfUnitIn(c.attacker) ?? elementOfDef(c.api.utype(c.state, c.attacker.type));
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

/**
 * 单位身上"永久加成"的键（存在 `Unit.custom` 里，带命名空间）。
 *
 * 为什么不放在 `Unit` 的具名字段上：那是核心的类型，只有奇想包会写，
 * 和 `UnitTypeDef.magicAtk` 是同一个毛病。2026-12-05 搬进 `custom`。
 */
const PLUS_KEYS = {
  atk: 'fantasy-core:magicAtkPlus',
  res: 'fantasy-core:magicResPlus',
} as const;

/** 读一个"永久加成"（没有就是 0） */
function numCustom(u: Unit, which: 'magicAtkPlus' | 'magicResPlus'): number {
  const key = which === 'magicAtkPlus' ? PLUS_KEYS.atk : PLUS_KEYS.res;
  const v = u.custom?.[key];
  const n = Number(v);
  return Number.isFinite(n) ? n : 0;
}

/** 在单位身上累加一个"永久加成"。 */
export function addCustomPlus(u: Unit, which: 'magicAtkPlus' | 'magicResPlus', delta: number): void {
  const key = which === 'magicAtkPlus' ? PLUS_KEYS.atk : PLUS_KEYS.res;
  u.custom = { ...(u.custom ?? {}), [key]: numCustom(u, which) + delta };
}


/**
 * 「属性精研·暗」：暗属性的魔法段 ×1.5。
 *
 * **先减魔抗再放大**——"打穿"和"放大"是两件事，顺序反过来对高魔抗目标会变成白送。
 *
 * 两个地方都要用它，所以抽成一个函数：
 *   · 实际结算（`fantasyExtraTrueDamage`）
 *   · 预览/技能评分（核心 `magicSegment` → `ExpansionHooks.modifyExtraSegment`）
 *
 * 以前这逻辑写在能力钩子 `AbilityHooks.magicMul` 上，两份各写一遍，
 * 很容易"预览说 54、实际打 36"。
 */
export function amplifyMagic(c: {
  state: GameState;
  attacker: Unit;
  defender: Unit;
  magic: number;
  utype: (s: GameState, id: string) => UnitTypeDef;
  hasAbility: (s: GameState, u: Unit, id: string) => boolean;
}): number {
  if (c.magic <= 0) return c.magic;
  if (!c.hasAbility(c.state, c.attacker, 'element-mastery')) return c.magic;
  const def = c.utype(c.state, c.attacker.type);
  const own = elementOfUnitIn(c.attacker) ?? elementOfDef(def);
  return own === 'dark' ? Math.round(c.magic * 1.5) : c.magic;
}

/**
 * ★ 奇想包接进伤害管线的那个钩子（`ExpansionHooks.extraTrueDamage`）。
 *
 * 干三件事，顺序固定：
 *
 *     ① 魔法段：max(0, 魔攻 − 魔抗) × 属性精研倍率
 *     ② 元素倍率：乘在**整段**上（物理 + 刚加的魔法）
 *     ③ 同源护壁：乘在**整段**上（×0.5）
 *
 * ── 和核心原来那段的关系 ─────────────────────────────────────
 *
 * 逐字对应核心原来的「加魔法 → 乘元素 → 乘护壁」三步，只是换了执行位置。
 * 核心现在只做「物理 + 扣甲」，然后在 `trueDamage` 之后把这个钩子跑一遍。
 *
 * ── 三个曾经写在 TODO 里的细节，这里都接上了 ─────────────────
 *
 * ① 圣旗的 `modifyExtraResist`：守方的临时魔抗，会先加进魔抗再算。
 * ② 属性精研·暗的 `magicMul`：暗属性把魔法段 ×1.5。
 *    **先减魔抗再放大**——顺序反过来对高魔抗目标会变成白送。
 * ③ 同源护壁只看**守方自己**有没有这条能力（不是攻方），
 *    所以这里用 `hasAbility(c.defender, 'element-ward')` 判断，
 *    不靠"钩子跑了几遍"。
 */
export function fantasyExtraTrueDamage(c: TrueDamageAddCtx): number {
  /*
   * ⚠️ 攻城时 `c.defender` 是**城市的壳**（`cityHookView`，`type: '__city__'`），
   * 它不在这局的兵种表里——也不该在（城市不是能造能上场的兵种）。
   *
   * 所以查不到定义时按「城墙没有魔抗、没有属性」处理：
   * 魔法段原样打上去，元素倍率不参与。**绝不能因为查不到 id 就把整条结算打断。**
   */
  const atkDef = c.utype(c.state, c.attacker.type);
  /*
   * ⚠️ 不能直接 `c.utype(...)`：它对未知 id **抛错**（`rules.ts` 的 `utype` 明写着
   * `throw new Error('本局没有兵种')`），而城市的壳正是查不到的那种。
   * 所以先查表、查不到就当没有属性表。
   */
  const defDef: UnitTypeDef | undefined = c.state.unitTypes[c.defender.type];
  const defenderIsCity = defDef === undefined;

  // ── ① 魔法段 ──────────────────────────────────────────────
  let magic = magicSegmentOf({
    state: c.state,
    attacker: c.attacker,
    /* 城市的壳没有魔抗：传 null 就是"魔抗 0" */
    defender: defenderIsCity ? null : c.defender,
    damage: 0,
    isCounter: c.isCounter,
    /* 魔法段内部只用 `api.utype`，这里给一个只有 utype 的最小对象 */
    api: { utype: c.utype, ammoOf: c.ammoOf },
  });

  /* 属性精研·暗的放大：**和 `modifyExtraSegment` 共用同一个函数**，只有一份实现 */
  magic = amplifyMagic({
    state: c.state,
    attacker: c.attacker,
    defender: c.defender,
    magic,
    utype: c.utype,
    hasAbility: c.hasAbility,
  });

  let out = c.damage + magic;

  // ── ② 元素倍率（作用在整段上） ────────────────────────────
  const el = elementOfUnitIn(c.attacker) ?? elementOfDef(atkDef);
  /* 城墙没有弱点/抗性表：`defDef` 查不到时就不乘 */
  if (defDef) out = elementMul(out, el, weakOfDef(defDef), resistOfDef(defDef));

  // ── ③ 同源护壁（作用在整段上） ────────────────────────────
  if (!defenderIsCity && defDef && c.hasAbility(c.state, c.defender, 'element-ward')) {
    const own = elementOfUnitIn(c.defender) ?? elementOfDef(defDef);
    if (el && own && el === own) out = Math.round(out * 0.5);
  }

  return out;
}

/*
 * ★ 上面三个 TODO 已在 `fantasyExtraTrueDamage` 里全部接上（2026-12-05）。
 * `magicAndElementOf` 只留给 B-1 的验证脚本用，**游戏里不走它**。
 */


/* ══════════════════════════════════════════════════════════════════════
 *  「这一下能打多少魔法」—— 从核心搬来的（2026-12-05，3-1 收尾）
 * ══════════════════════════════════════════════════════════════════════
 *
 * 核心原来有三个函数：`magicSegment` / `magicDamageOf` / `applyElementMul`。
 * 归位检查发现**只有奇想包在用**（`skills.ts` 走 `c.api` 调的），
 * 核心自己一次都不调——那就该跟着魔法一起搬过来。
 *
 * 这里比 `magicSegmentOf` 完整：它还带上「圣旗的临时魔抗」和「属性精研·暗的放大」，
 * 那两步在核心是分开放的（一个钩子 + 一个能力）。
 */

/** 这一下能打出多少魔法伤害：只被目标的魔法抗性挡，不吃护甲/地形/破甲 */
export function magicOf(
  s: GameState,
  attacker: Unit,
  defender: Unit,
  api: {
    utype: (s: GameState, id: string) => UnitTypeDef;
    hasAbility: (s: GameState, u: Unit, id: string) => boolean;
    ammoOf: (s: GameState, u: Unit) => number;
  },
): number {
  /*
   * 攻城时传进来的是一条"伪单位"壳（把 City 包成 Unit 的形状喂给结算）。
   * 城市没有魔法抗性可言，按 0 算；**绝不能因为"查不到这个 id"把结算打断**
   * （`utype` 对未知 id 是 `throw`）。
   */
  const defDef: UnitTypeDef | undefined = s.unitTypes[defender.type];
  const base = defDef ? magicResOfUnit(s, defender, api.utype) : 0;

  /* 临时魔抗加成（圣旗）：走扩展钩子，不是状态 */
  let ward = base;
  for (const e of activeExpansions(s)) {
    if (e.hooks.modifyExtraResist) {
      ward = e.hooks.modifyExtraResist({ state: s, unit: defender, extraResist: ward });
    }
  }

  /* 弹药打光就没有魔法了 */
  const maxAmmo2 = api.ammoOf(s, attacker);
  if (maxAmmo2 > 0 && ammoLeftIn(attacker, maxAmmo2) <= 0) return 0;

  const magicAtk = magicAtkOfUnit(s, attacker, api.utype);
  if (magicAtk <= 0) return 0;

  /* 先减魔抗再放大（`amplifyMagic` 里那条"顺序反过来会白送"的理由） */
  let out = Math.max(0, magicAtk - Math.max(0, ward));
  out = amplifyMagic({
    state: s,
    attacker,
    defender,
    magic: out,
    utype: api.utype,
    hasAbility: api.hasAbility,
  });
  return out;
}

/** 这个单位现在的魔法攻击（兵种基础值 + 圣剑觉醒那类单位加成） */
export function magicAtkOfUnitNow(
  s: GameState,
  u: Unit,
  utype: (s: GameState, id: string) => UnitTypeDef,
): number {
  return magicAtkOfDef(utype(s, u.type)) + numCustom(u, 'magicAtkPlus');
}

/**
 * 这个单位现在的魔法抗性（兵种基础值 + 单位加成 + 能力修正）。
 *
 * `applyBaseStat` 是"跑一遍 `extraResist` 那类能力修正"的口子——
 * 核心的 `applyBaseStatModifiers` 在 `ability-registry.ts` 里，传进来即可
 * （`magic.ts` 不直接 import 它，那是 `unit-value`/AI 的依赖链上游，
 * 弄不好会成环）。
 *
 * 不传就只算"兵种值 + 单位加成"——面板显示够用，结算要传。
 */
export function magicResOfUnitNow(
  s: GameState,
  u: Unit,
  utype: (s: GameState, id: string) => UnitTypeDef,
  applyBaseStat?: (def: UnitTypeDef, unit: Unit, key: 'extraResist', value: number) => number,
): number {
  const def = utype(s, u.type);
  const base = magicResOfDef(def) + numCustom(u, 'magicResPlus');
  return applyBaseStat ? applyBaseStat(def, u, 'extraResist', base) : base;
}
