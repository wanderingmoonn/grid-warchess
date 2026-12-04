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

import type { Element, UnitTypeDef } from './types.ts';

/** 扩展沙盒里这几个键的名字。带命名空间，和 `dark-turmoil:erosion` 一个约定 */
export const MAGIC_TRAIT_KEYS = {
  atk: 'fantasy-core:magicAtk',
  res: 'fantasy-core:magicRes',
  element: 'fantasy-core:element',
  weak: 'fantasy-core:weak',
  resist: 'fantasy-core:resist',
} as const;

/**
 * 读一个数值（`traits` 里是 `unknown`，这里负责转成数）。
 *
 * **优先级：`traits` 优先，硬字段兜底。**
 * 这个顺序是过渡用的：搬家之前 `traits` 里没有，读硬字段；
 * 搬家之后 `traits` 里有，读它。**两边都填的时候以 `traits` 为准**——
 * 因为那才是"以后唯一的真相"，硬字段只是老存档带过来的。
 */
function numTrait(def: UnitTypeDef, key: string, fallback: number): number {
  const v = def.traits?.[key];
  if (v === undefined) return fallback;
  const n = Number(v);
  return Number.isFinite(n) ? n : fallback;
}

/** 这个兵的魔法攻击。没有就是 0（大部分兵是 0，不用逐个写） */
export function magicAtkOfDef(def: UnitTypeDef): number {
  return numTrait(def, MAGIC_TRAIT_KEYS.atk, def.magicAtk ?? 0);
}

/** 这个兵的魔法抗性。没有就是 0 */
export function magicResOfDef(def: UnitTypeDef): number {
  return numTrait(def, MAGIC_TRAIT_KEYS.res, def.magicRes ?? 0);
}

/** 这个兵的伤害属性。没有就是 undefined（= 不带属性，不吃弱点/抗性） */
export function elementOfDef(def: UnitTypeDef): Element | undefined {
  const v = def.traits?.[MAGIC_TRAIT_KEYS.element];
  if (typeof v === 'string') return v as Element;
  return def.element;
}

/** 这个兵怕什么（属性 → 倍率，>1 放大）。没有就是空对象 */
export function weakOfDef(def: UnitTypeDef): Partial<Record<Element, number>> {
  const v = def.traits?.[MAGIC_TRAIT_KEYS.weak];
  if (v && typeof v === 'object') return v as Partial<Record<Element, number>>;
  return def.weak ?? {};
}

/** 这个兵抗什么（属性 → 倍率，0~1 打折）。没有就是空对象 */
export function resistOfDef(def: UnitTypeDef): Partial<Record<Element, number>> {
  const v = def.traits?.[MAGIC_TRAIT_KEYS.resist];
  if (v && typeof v === 'object') return v as Partial<Record<Element, number>>;
  return def.resist ?? {};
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
