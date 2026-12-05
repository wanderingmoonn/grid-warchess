/**
 * 魔法/元素的统一读取口 —— **"这些数从哪来"的唯一答案**。
 *
 * ══════════════════════════════════════════════════════════════════
 *  这个文件为什么存在（2026-12-04，1-4a 步）
 * ══════════════════════════════════════════════════════════════════
 *
 * 魔法/元素的 5 个字段（`magicAtk` / `magicRes` / `element` / `weak` / `resist`）
 * 现在写死在 `UnitTypeDef` 上，**约 28 个文件直接读**：
 * 结算、AI（两个引擎各 7 处）、估值、规则书、面板、选卡……
 *
 * 要把它们搬进 `traits`（扩展沙盒），**不能一次改 28 个文件**——
 * 改漏一处就是"某个地方法师伤害还是 0"，而且不会报错，只是数不对。
 *
 * 所以先收口子：**所有读魔法的地方都改调这里的函数**。
 * 函数内部先读硬字段（行为完全不变），等搬家时**只改这几个函数**
 * 就把全部读者一起切换了。
 *
 * ══════════════════════════════════════════════════════════════════
 *  ★ 硬规矩：这里**只做取数，不做任何判断**
 * ══════════════════════════════════════════════════════════════════
 *
 * ```
 * ✅ 允许：这段值取回来，没有就是 0
 * ❌ 禁止：法师打重甲加成、属性克制加倍、按境界浮动
 * ```
 *
 * 为什么：一旦这里掺了规则，它就变成"魔法有自己的一套算法"，
 * 和 `def.armor` 那种"就是个数"的东西不再对等。
 * **规则该在结算里（`fantasy-magic.ts`），不在这里。**
 *
 * ══════════════════════════════════════════════════════════════════
 *  为什么不放在 `rules.ts`
 * ══════════════════════════════════════════════════════════════════
 *
 * `unit-value.ts` 只 import `types.ts`（不 import rules），
 * `ai.ts` 同理。放 `rules.ts` 会让它们形成循环依赖。
 * 所以单独一个文件，**只依赖 `types.ts`**。
 */

import type { Element, Unit, UnitTypeDef } from './types.ts';
import { rawUnitStat } from './unit-stats.ts';

/*
 * 2026-12-05（3-1）：**这里不再认识 `fantasy-core:` 这个前缀了。**
 *
 * 以前这个文件直接写 `traits['fantasy-core:magicAtk']`——数据虽然搬进了 traits，
 * 但核心还是在写奇想的键名，污染只是换了个位置。
 *
 * 现在走 `Expansion.unitStats` 这个口子：奇想包声明"我贡献这五个键"，
 * `unit-stats.ts` 合并成表，这里只问"这个兵的 `magicAtk` 是多少"。
 * **`fantasy-core` 这个词现在只出现在奇想包里。**
 *
 * ⚠️ 下面每个函数都保留一个"老字段兜底"（`def.magicAtk` 之类）。
 *    那是给 v10 及以前的存档用的（迁移会上来，但万一有绕过 `decodeGameState`
 *    直接塞状态的路径）。**兜底只在扩展没提供值时生效**，
 *    所以正常游戏里永远走不到那一支。
 */


/**
 * 读一个数值（`traits` 里是 `unknown`，这里负责转成数）。
 *
 * **优先级：`traits` 优先，硬字段兜底。**
 * 这个顺序是过渡用的：搬家之前 `traits` 里没有，读硬字段；
 * 搬家之后 `traits` 里有，读它。**两边都填的时候以 `traits` 为准**——
 * 因为那才是"以后唯一的真相"，硬字段只是老存档带过来的。
 */
/** 读老存档残留字段（类型上已经删了，运行时可能还在） */
function legacy<T>(def: UnitTypeDef, key: string): T | undefined {
  return (def as unknown as Record<string, unknown>)[key] as T | undefined;
}

/**
 * 取一个数值：先问扩展，没人提供 / 提供的不是数 → 老字段兜底。
 *
 * ⚠️ **"提供了但是垃圾"也要兜底**，不能直接给 0：
 * 存档是玩家能改的文件，`traits` 里写成 `'abc'` 时，
 * 给 0 会让那个兵**悄悄变成没法系**——退回老字段至少还是原来的数。
 * （2026-12-05 改成走注册表时丢过这一条，被旧用例抓到了。）
 */
function numStat(def: UnitTypeDef, key: string, legacy: number | undefined): number {
  const v = rawUnitStat(def, key);
  if (v !== undefined) {
    const n = Number(v);
    if (Number.isFinite(n)) return n;
  }
  return legacy ?? 0;
}

/** 这个兵的魔法攻击。没有就是 0（大部分兵是 0，不用逐个写） */
export function magicAtkOfDef(def: UnitTypeDef): number {
  return numStat(def, 'magicAtk', legacy<number>(def, 'magicAtk'));
}

/** 这个兵的魔法抗性。没有就是 0 */
export function magicResOfDef(def: UnitTypeDef): number {
  return numStat(def, 'magicRes', legacy<number>(def, 'magicRes'));
}

/** 这个兵的伤害属性。没有就是 undefined（= 不带属性，不吃弱点/抗性） */
export function elementOfDef(def: UnitTypeDef): Element | undefined {
  const v = rawUnitStat(def, 'element');
  if (typeof v === 'string') return v as Element;
  return legacy<Element>(def, 'element');
}

/** 这个兵怕什么（属性 → 倍率，>1 放大）。没有就是空对象 */
export function weakOfDef(def: UnitTypeDef): Partial<Record<Element, number>> {
  const v = rawUnitStat(def, 'weak');
  if (v && typeof v === 'object') return v as Partial<Record<Element, number>>;
  return legacy<Partial<Record<Element, number>>>(def, 'weak') ?? {};
}

/** 这个兵抗什么（属性 → 倍率，0~1 打折）。没有就是空对象 */
export function resistOfDef(def: UnitTypeDef): Partial<Record<Element, number>> {
  const v = rawUnitStat(def, 'resist');
  if (v && typeof v === 'object') return v as Partial<Record<Element, number>>;
  return legacy<Partial<Record<Element, number>>>(def, 'resist') ?? {};
}

/** 这个兵有没有任何魔法痕迹（魔攻 / 魔抗 / 属性 / 弱点 / 抗性之一）。
 *  给"这一格要不要印出来"这类判断用。 */
export function hasMagicOfDef(def: UnitTypeDef): boolean {
  return (
    magicAtkOfDef(def) > 0 ||
    magicResOfDef(def) !== 0 ||
    elementOfDef(def) !== undefined ||
    Object.keys(weakOfDef(def)).length > 0 ||
    Object.keys(resistOfDef(def)).length > 0
  );
}

/** 这个兵能切哪几种属性（至尊法师的转属性）。没有就是空数组 */
export function cycleOfDef(def: UnitTypeDef): Element[] {
  const v = rawUnitStat(def, 'cycle');
  if (Array.isArray(v)) return v as Element[];
  return legacy<Element[]>(def, 'cycle') ?? [];
}

/**
 * 单位**当前**的攻击属性：运行时覆盖优先，没有就用兵种自带的。
 *
 * 运行时覆盖存在 `Unit.custom['fantasy-core:elementNow']`（2026-12-05 从
 * `Unit.element` 搬过来，和 `magicAtkPlus` 同一个理由）。
 *
 * `setUnitElementNow` 是写入口——**核心不拼这个键名，由奇想包负责**。
 */
export function elementOfUnitIn(u: Unit): Element | undefined {
  const v = u.custom?.['fantasy-core:elementNow'];
  if (typeof v === 'string') return v as Element;
  return (u as unknown as { element?: Element }).element;
}

/** 写"当前的攻击属性"（至尊法师转属性用） */
export function setUnitElementNow(u: Unit, el: Element): void {
  u.custom = { ...(u.custom ?? {}), 'fantasy-core:elementNow': el };
}
