/**
 * 「城郭与物料」D 步探针 —— 产线回本对照。
 *
 * ── 要回答的问题（用户 2027-01-01 00:27 定）───────────────────────
 *
 * 「简单验证一下：**合适配比的产线**能不能 比**换算成金币的等量成本**造出来的**原版产线**强」
 *
 * 口径（计划 §7.2，已定）：把各种资源按 **1 资源 = 1 金** 折成金币。
 *   · 城郭的产线设施：总价（金 + 其它资源折金）÷ 每回合产出（折金） = 回本回合数；
 *   · 原版对照：**同样这笔钱**能造的原版经济单位（金币价）—— 它的回本回合数。
 *   · 「强」= 城郭的回本回合数 < 原版的回本回合数（回本更快）。
 *
 * 不真打对局（AI 不理解生产线，见计划 §7.7），只做**算术**：
 * 两种情况的产出都按公式算，不经过 AI。
 *
 * ── 怎么算「每回合产出」────────────────────────────────────────────
 *
 * 设施每回合按速度 n 投料 n 次：每次扣 `eat`、产 `make`，产出再乘 (1 + 产能%)、向上取整。
 * 所以「每回合产出」= 那个产出（折金）**减去原料的折金成本**（原料也是钱）。
 *
 * 用法：
 *   node --experimental-strip-types scripts/probe-city-works-payback.ts
 *   node --experimental-strip-types scripts/probe-city-works-payback.ts --era 3
 */

import { createMatch, DEFAULT_CONFIG } from '../src/core/setup.ts';
import { recruitResCost } from '../src/core/rules.ts';
import {
  ARC_FURNACE_ID,
  CHEMICAL_PLANT_ID,
  CHEMISTRY_WORKSHOP_ID,
  CUPOLA_ID,
  HIGH_FURNACE_ID,
  BLAST_FURNACE_ID,
  CRUCIBLE_ID,
  OIL_DRILL_ID,
  smeltBonusOf,
  smeltRecipesForUnit,
  smeltSpeedOf,
  smeltTurnOutput,
} from '../src/core/city-works/production.ts';
import type { GameState } from '../src/core/types.ts';

/** 资源按 1 资源 = 1 金 折算（计划 §7.2） */
const fold = (cost: Record<string, number | undefined>): number => {
  let n = 0;
  for (const v of Object.values(cost)) n += v ?? 0;
  return n;
};

interface Row {
  name: string;
  /** 总价（折金） */
  cost: number;
  /** 每回合净产出（折金）: 产出 − 原料 */
  perTurn: number;
  /** 回本回合数 */
  payback: number;
}

/**
 * 计算一座产线设施在「某条配方」下的总价与**每回合产出**（全折金）。
 *
 * 口径（计划 §7.2）：「回本 = 总价 ÷ 每回合产出」——**产出口径，不减原料**。
 * 原料是另一种口径（净产出），这里按用户定的尺子只用「产出」。
 */
function measure(s: GameState, typeId: string): Row[] {
  const def = s.unitTypes[typeId];
  if (!def) return [];
  const n = smeltSpeedOf(def);
  const m = smeltBonusOf(def);
  const totalCost = fold(recruitResCost(s, 'A', def));
  const rows: Row[] = [];
  for (const r of smeltRecipesForUnit(def)) {
    if (r.eat.length === 0 && r.make.length === 0) continue; // 停止生产
    // 每回合产出（折金）：配方产出 × 速度 n × (1 + 产能%)，向上取整
    let out = 0;
    for (const mk of r.make) out += smeltTurnOutput(mk.n, n, m);
    rows.push({
      name: `${def.name} · ${r.name}`,
      cost: totalCost,
      perTurn: out,
      payback: out > 0 ? totalCost / out : Infinity,
    });
  }
  return rows;
}

/**
 * 原版对照：**同代**的原版经济单位（取该代里回本最快的一个，按「站最好的地形」的
 * 金币产出算）—— 拿「同样一笔钱」造它，它的回本回合数就是对照值。
 *
 * 同代 = 只看 `era === 该代`；没有同代的就退到「<= 该代」里最接近的。
 */
function originalEra(s: GameState, era: number): { unitId: string; cost: number; perTurn: number; payback: number } {
  const all = Object.values(s.unitTypes).filter(
    (d) => d.category === 'economy' && !d.id.startsWith('cw-') && d.id !== 'tax_collector',
  );
  const sameEra = all.filter((d) => d.era === era);
  const pool = sameEra.length > 0 ? sameEra : all.filter((d) => d.era <= era);
  const metric = (d: { cost?: number; incomeByTerrain?: Partial<Record<string, number>>; income?: number }) => {
    const vals = Object.values(d.incomeByTerrain ?? {}).filter((v): v is number => typeof v === 'number');
    const best = Math.max(0, ...vals, d.income ?? 0);
    const cost = d.cost ?? 0;
    return { cost, perTurn: best, payback: best > 0 ? cost / best : Infinity };
  };
  // 取该代里「回本最快」的那个作对照（对原版最有利的比法）
  const sorted = pool.map((d) => ({ d, ...metric(d) })).sort((a, b) => a.payback - b.payback);
  const best = sorted[0]!;
  return { unitId: best.d.id, cost: best.cost, perTurn: best.perTurn, payback: best.payback };
}

function main(): void {
  const eraArg = process.argv.includes('--era')
    ? Number(process.argv[process.argv.indexOf('--era') + 1] ?? 0)
    : 0;

  const s = createMatch({ ...DEFAULT_CONFIG, size: 16, expansionIds: ['city-works'] }, 4242);

  // 一代一代量：每代挑那一代的冶炼设施
  const byEra: Record<number, string> = {
    1: CRUCIBLE_ID,
    2: BLAST_FURNACE_ID,
    3: CUPOLA_ID,
    4: HIGH_FURNACE_ID,
    5: ARC_FURNACE_ID,
  };

  for (const [eraStr, typeId] of Object.entries(byEra)) {
    const era = Number(eraStr);
    if (eraArg && era !== eraArg) continue;
    const orig = originalEra(s, era);
    const rows = measure(s, typeId);
    console.log(`\n=== 时代 ${era} ===`);
    console.log(
      `原版对照（${orig.unitId}）：${orig.cost} 金 → ${orig.perTurn}/回合 → 回本 ${orig.payback.toFixed(1)} 回合`,
    );
    for (const r of rows) {
      const ratio = r.payback / orig.payback;
      console.log(
        `  ${r.name}: 总价 ${r.cost} 金 · 净产 ${r.perTurn}/回合 · 回本 ${r.payback === Infinity ? '∞' : r.payback.toFixed(1)} 回合` +
        `（相对原版 ${(1 / ratio).toFixed(2)}× 强）`,
      );
    }
    // 化工作坊（时代 4）和化工厂（时代 5）单独量
  }

  // 化工：化工作坊（4）与化工厂（5）
  for (const [name, id] of [['化工作坊', CHEMISTRY_WORKSHOP_ID], ['化工厂', CHEMICAL_PLANT_ID]] as const) {
    if (eraArg) continue;
    const rows = measure(s, id);
    if (rows.length === 0) continue;
    console.log(`\n=== ${name} ===`);
    for (const r of rows) {
      console.log(`  ${r.name}: 总价 ${r.cost} 金 · 净产 ${r.perTurn}/回合 · 回本 ${r.payback === Infinity ? '∞' : r.payback.toFixed(1)} 回合`);
    }
  }

  // 石油钻井（时代5，产石油）
  if (!eraArg) {
    const drill = s.unitTypes[OIL_DRILL_ID];
    if (drill) {
      const cost = fold(recruitResCost(s, 'A', drill));
      const out = (drill.yield?.['cw-oil'] ?? 0);
      console.log(`\n=== 石油钻井 ===`);
      console.log(`  总价 ${cost} 金 · 净产 ${out}/回合 · 回本 ${(cost / out).toFixed(1)} 回合`);
    }
  }
}

main();
