/**
 * 兵种定义上的四个老字段：**翻译成新写法，然后把老字段删掉**。
 *
 * ── 为什么单独一个文件 ────────────────────────────────────────────────
 *
 * 这段逻辑有两个主人：
 *   · 读档（`save-migrate.ts` 的迁移链）；
 *   · 自定义兵种库（`customUnits.ts` 的 `loadCustomUnits`）——它不走读档，
 *     是**第二个存档**（`warchess:units`）。
 *
 * 而 `save-migrate.ts` 已经 import 了 `customUnits.ts`（为了 `normalizeUnitTypes`），
 * 如果反过来再 import 就成环——Node 的 ESM 环是**运行时才炸**，编译期看不出来。
 * 所以把"谁都不依赖"的这段拆出来，两边都指向它，环就破了。
 *
 * 这个文件**只允许依赖 `types.ts`**。加任何别的 import 之前先想清楚会不会成环。
 *
 * ── 翻译对照 ──────────────────────────────────────────────────────────
 *
 * | 老字段 | 新写法 | 语义 |
 * |---|---|---|
 * | `barracks: true` | `produce: {}` | 能产兵，产能全用默认值 |
 * | `transport: true` + `capacity: N` | `carry: { hold: { max: N } }` | 货舱装 N 个陆军 |
 * | `requiresWater: true` | `adjacent: { terrain: WATER_TERRAINS }` | 必须紧邻水域 |
 *
 * 判据全部照抄当年 `produceOf` / `carryOf` / `adjacentRequirementOf` 的原意：
 *   · **新写法优先**：两边都写时以新的为准，老字段只删不翻；
 *   · `transport: true` 但没有正的 `capacity` → 本来就不是载具，不造 `carry`；
 *   · `requiresWater` 只在没有 `adjacent` 时才翻（不取并集）。
 *
 * ── 删字段为什么是安全的 ──────────────────────────────────────────────
 *
 * 核心已经**不再读**这四个字段了（三处读取点都改成只看新写法）。
 * 留着一个没人读的字段，下一个人看到就会以为它还有用——那正是这批要清掉的东西。
 * `test:rules` 有一条用例盯着"核心不许再读它们"。
 */
import { WATER_TERRAINS } from './config.ts';
import { rawUnitStat, withUnitStat } from './unit-stats.ts';
import type { UnitTypeDef } from './types.ts';

/** 清掉的那四个老字段。清单只写一次，判断和删除都用它，改名时不会漏。 */
export const LEGACY_UNIT_FIELDS = ['barracks', 'transport', 'capacity', 'requiresWater'] as const;

/**
 * 批量改写一张兵种表，返回**有没有真的改过**（调用方据此决定要不要写回）。
 *
 * 幂等：已经迁移过的表再跑一遍返回 `false`，也不会产生新对象。
 */
export function rewriteLegacyUnitMap(types: Record<string, UnitTypeDef> | undefined): boolean {
  if (!types) return false;
  let touched = false;
  for (const [id, def] of Object.entries(types)) {
    const fixed = rewriteOneUnitType(def);
    if (fixed) {
      types[id] = fixed;
      touched = true;
    }
  }
  return touched;
}

/**
 * 单个兵种定义的改写。**不需要动就返回 null**（省得整张表重新分配对象）。
 *
 * 先翻译、最后统一删键：这样"新写法优先"那条判断只写一次，
 * 不用在三个分支里各写一遍"要不要删"。
 */
function rewriteOneUnitType(def: UnitTypeDef): UnitTypeDef | null {
  /*
   * 老字段已经从 `UnitTypeDef` 类型里删掉了，所以这里只能按原始字典读。
   * 这不是偷懒：**能在类型上读到它们，就说明还有人在用**，那正是要清的东西。
   */
  const raw = def as unknown as Record<string, unknown>;
  if (!LEGACY_UNIT_FIELDS.some((k) => raw[k] !== undefined)) return null;
  const barracks = raw.barracks === true;
  const transport = raw.transport === true;
  const capacity = typeof raw.capacity === 'number' ? raw.capacity : 0;
  const requiresWater = raw.requiresWater === true;

  const out: UnitTypeDef = { ...def };

  // ① 产兵：`barracks: true` → `produce: {}`（空对象 = 是产兵点，产能全默认）
  if (!out.produce && barracks) out.produce = {};

  // ② 载具：`transport + capacity` → `carry.hold`
  const hasCarry = !!out.carry && (!!out.carry.hold || !!out.carry.deck);
  if (!hasCarry && transport && capacity > 0) {
    out.carry = { ...(out.carry ?? {}), hold: { max: capacity } };
  }

  // ③ 靠水：`requiresWater` → `adjacent.terrain`
  if (!out.adjacent && requiresWater) {
    out.adjacent = { terrain: [...WATER_TERRAINS] };
  }

  // 2026-12-29 能力化：翻译完的字段要挂上对应能力（老存档迁移链到 v20 时也会走这里）
  const ab = new Set(out.abilities ?? []);
  if (out.produce !== undefined) ab.add('camp');
  if (out.adjacent || out.buildOn) ab.add('placement');
  if (out.carry?.hold) ab.add('carry-hold');
  if (out.carry?.deck) ab.add('carry-deck');
  if (out.incomeByTerrain) ab.add('terrain-income');
  if (ab.size > (out.abilities?.length ?? 0)) out.abilities = [...ab];

  // 四个老键一律删掉：已经翻成新写法了，留着只会让人以为还有用
  for (const k of LEGACY_UNIT_FIELDS) delete (out as unknown as Record<string, unknown>)[k];
  return out;
}

/* ══════════════════════════════════════════════════════════════════════
 *  魔法 / 元素：硬字段 → `traits['fantasy-core:xxx']`
 * ══════════════════════════════════════════════════════════════════════
 *
 * 2026-12-05 加。理由和上面那四个字段一样：**只有奇想包会填的字段，
 * 不该在核心的兵种类型上开成具名字段**。按 `UnitTypeDef.traits` 的注释，
 * 它们该进扩展沙盒。
 *
 * 和上面四个字段的区别：**这次数据在正常游戏里已经搬完了**（v10 的存档
 * 是新程序写的，`traits` 里已经有了）。所以这段迁移实际要处理的是：
 *
 *   ① **老存档**（v10 及以前写的）：兵种表里只有硬字段
 *   ② 玩家自己改过的兵种文件（存档是文本，有人手改过）
 *   ③ 老存档里的**单位实例**：`magicAtkBonus` / `magicResBonus` / `element`
 *
 * ③ 最容易漏，而且它不在兵种表里——`magicAtkBonus` 是圣剑觉醒叠上去的
 * 运行时值，挂在每个 `Unit` 上。
 */

/**
 * 要搬的五个字段。
 *
 * **这一层只写"短名"，不知道它们最终存到哪。**
 * 真正存哪儿由提供它的扩展决定（`Expansion.unitStats.set`）——
 * 迁移器自己拼 `traits['fantasy-core:xxx']` 的话，核心又在写奇想的键名了。
 */
export const LEGACY_MAGIC_FIELDS = ['magicAtk', 'magicRes', 'element', 'weak', 'resist', 'cycle'] as const;

/** 单个兵种：把魔法字段搬进 traits。不动就返回 null（省得重新分配对象） */
function migrateOneMagicType(def: UnitTypeDef): UnitTypeDef | null {
  const raw = def as unknown as Record<string, unknown>;
  const has = LEGACY_MAGIC_FIELDS.some((k) => raw[k] !== undefined);
  if (!has) return null;

  let out: UnitTypeDef = { ...def };

  for (const k of LEGACY_MAGIC_FIELDS) {
    const v = raw[k];
    if (v === undefined) continue;
    /*
     * **新写法优先**：新位置已经有值就以它为准，老字段只删不翻。
     * 和上面四个字段同一个规矩——两边都写的时候，新的是"这份存档的作者
     * 真正想表达的意思"，老字段只是没删干净的残留。
     *
     * 判"新位置有没有值"用 `rawUnitStat`（读口子），写回用 `withUnitStat`（写口子）。
     * 核心全程不知道这些键存在 `traits['fantasy-core:xxx']`。
     */
    if (rawUnitStat(out, k) === undefined) out = withUnitStat(out, k, v);
    delete (out as unknown as Record<string, unknown>)[k];
  }
  return out;
}

/** 批量：一张兵种表 */
export function migrateMagicUnitTypes(types: Record<string, UnitTypeDef> | undefined): boolean {
  if (!types) return false;
  let touched = false;
  for (const [id, def] of Object.entries(types)) {
    const fixed = migrateOneMagicType(def);
    if (fixed) {
      types[id] = fixed;
      touched = true;
    }
  }
  return touched;
}
