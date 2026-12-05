/**
 * 兵种「额外数值」的注册表 —— **核心问"这个兵某个数是多少"的唯一出口**。
 *
 * ══════════════════════════════════════════════════════════════
 *  这个文件为什么存在（2026-12-05）
 * ══════════════════════════════════════════════════════════════
 *
 * 以前魔攻/魔抗/属性/弱点/抗性是 `UnitTypeDef` 上的**具名字段**，
 * 因为设计的时候没给扩展留口子，只能直接塞进核心类型。后果：
 *
 *   · 核心 AI、估值、规则书、面板**到处都是** `def.magicAtk`；
 *   · 删掉奇想包，这些字段还在类型上，没人敢删；
 *   · 再来一个扩展要加"每个兵一个数"，只能继续往 `types.ts` 塞。
 *
 * 第二步把数据搬进 `traits` 之后，核心变成了从 `traits['fantasy-core:magicAtk']`
 * 读——**那还是在核心里写奇想的键名**，污染只是换了个位置。
 *
 * 所以真正的解法是**开口子**：扩展用 `Expansion.unitStats` 声明"我贡献哪些键"，
 * 这里合并成一张表，核心只问"这个兵这个键是多少"。
 *
 * ══════════════════════════════════════════════════════════════
 *  规矩
 * ══════════════════════════════════════════════════════════════
 *
 * 1. **这个文件不认识任何具体键的含义。** 它只说"去问问提供者"。
 *    谁提供 `magicAtk` 是奇想包的事；以后谁提供 `agro` 是别的包的事。
 * 2. **只取数，不做判断。** 和老的 `magic-fields.ts` 一条规矩：
 *    "法师打重甲加成"那种规则属于结算，不属于取数。
 * 3. **注册是全量的**（不看这一局勾了哪些扩展）——数值是兵种的一部分，
 *    自定义兵种勾了某个键，在没开那个包的局里也该照样生效。
 *    理由同 `ability-registry.ts` 文件头。
 *
 * ══════════════════════════════════════════════════════════════
 *  依赖（改了会成环，先想清楚）
 * ══════════════════════════════════════════════════════════════
 *
 *   `unit-value.ts` / `ai.ts` → 本文件 → `expansions.ts`
 *
 * `expansions.ts` 不 import 上面那两个，所以没环。
 * **别让这里 import `rules.ts`**——那条链会绕回来。
 */
import { EXPANSIONS } from './expansions.ts';
import type { UnitTypeDef } from './types.ts';

/** 所有扩展贡献过的键（合并去重）。核心用它回答"这个兵有哪些额外数" */
const keys = new Set<string>();

/**
 * 键 → 提供者列表。一个键可能被多个扩展提供（比如两个包都想给"仇恨"），
 * 但**先注册的赢**——和 `ability-registry` 的"核心优先、扩展按顺序"一致。
 */
const providers = new Map<string, Array<(def: UnitTypeDef) => unknown>>();
/** 键 → 能写它的提供者（不是每个扩展都允许写） */
const writers = new Map<string, (def: UnitTypeDef, value: unknown) => UnitTypeDef>();

/**
 * ★ **必须懒初始化**（2026-12-05 踩过）。
 *
 * 模块顶层直接 `for (const e of EXPANSIONS)` 会炸
 * `Cannot access 'EXPANSIONS' before initialization`——
 * 因为 `magic-fields.ts` 在 `expansions.ts` **加载到一半**时就被引用了，
 * 那时 `EXPANSIONS` 的 `const` 还没赋值（TDZ）。
 *
 * 改成"第一次查询时才建表"：那一定发生在所有模块加载完之后。
 * `ability-registry.ts` 能用顶层 for，是因为它在依赖链的**下游**；
 * 这里在上游，所以不行。
 */
let built = false;
function ensureBuilt(): void {
  if (built) return;
  built = true;
  for (const e of EXPANSIONS) {
    const p = e.unitStats;
    if (!p) continue;
    for (const k of p.keys) {
      keys.add(k);
      if (!providers.has(k)) providers.set(k, []);
      providers.get(k)!.push((def) => p.get(def, k));
      if (p.set && !writers.has(k)) {
        writers.set(k, (def, value) => p.set!(def, k, value));
      }
    }
  }
}

/** 这个键有没有任何扩展提供（用来区分"没人管"和"管了但是 0"） */
export function hasUnitStat(key: string): boolean {
  ensureBuilt();
  return keys.has(key);
}

/** 全部额外键（规则书、面板要遍历时用） */
export function unitStatKeys(): string[] {
  ensureBuilt();
  return [...keys];
}

/**
 * 取一个兵某个键的原始值。**没人提供 → `undefined`**。
 *
 * 注意返回 `unknown`：核心不知道这个键是什么类型，交给调用方转。
 * 比如 `magicAtk` 要转成数，`element` 要转成字符串。
 */
export function rawUnitStat(def: UnitTypeDef, key: string): unknown {
  ensureBuilt();
  const list = providers.get(key);
  if (!list) return undefined;
  for (const get of list) {
    const v = get(def);
    if (v !== undefined) return v;
  }
  return undefined;
}

/**
 * 写回一个兵某个键的值。**没人能写 → 原样返回**（不报错）。
 *
 * 给 `customUnits.ts` 那种"修正老数据"的场景用：核心说"把这个兵的 `resist`
 * 改成这个"，至于存到 `traits` 的哪个键，是扩展的事。
 */
export function withUnitStat(def: UnitTypeDef, key: string, value: unknown): UnitTypeDef {
  ensureBuilt();
  const write = writers.get(key);
  return write ? write(def, value) : def;
}

/**
 * 取一个兵某个键的**数值**。没人提供 / 不是数 → `fallback`。
 *
 * 这是核心最常用的那一个：AI 说"这个兵魔攻多少"，它不关心魔攻是什么，
 * 只知道"要一个数，没有就当 0"。
 */
export function numUnitStat(def: UnitTypeDef, key: string, fallback = 0): number {
  const v = rawUnitStat(def, key);
  if (v === undefined) return fallback;
  const n = Number(v);
  return Number.isFinite(n) ? n : fallback;
}
