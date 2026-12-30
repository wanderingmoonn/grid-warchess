/**
 * 肉鸽兵池的**平衡巡检**（2026-11-28）。
 *
 * 用法：
 *   node --experimental-strip-types scripts/rogue-balance.ts
 *
 * 为什么需要它：肉鸽的兵种数据全部来自本体（`EXPANSIONS` / `UNIT_TYPES`），
 * 本体的战役模式一调整数值，肉鸽的"强兵/弱兵"排序就会变。代码已经改成
 * 按 `unit-value.ts` 的 `unitPower` 现算奖励档位，但**人**仍需要在每次大范围
 * 平衡调整后看一眼：哪些兵是"贵但弱"（可能是被削过、造价没跟）、哪些是
 * "便宜但强"（可能变成必拿）。这个脚本只打印，不改数据。
 */
import { WORLDS, unitName } from '../src/roguelike/data.ts';
import { hasFlag } from '../src/core/ability-registry.ts';
import { themeFor } from '../src/roguelike/run.ts';
import { ALL_UNITS } from '../src/roguelike/data.ts';
import { unitPower } from '../src/core/unit-value.ts';

const worlds = ['base', 'arms', 'fantasy', 'cultivation'] as const;
const f = (n: number): string => (n >= 100 ? String(Math.round(n)) : n.toFixed(1));

function poolStats(label: string, ids: readonly string[]): void {
  if (ids.length === 0) {
    console.log(`  ${label}: （空）`);
    return;
  }
  const rows = [...new Set(ids)]
    .map((id) => {
      const def = ALL_UNITS[id];
      return { id, name: def ? unitName(id) : id, cost: def?.cost ?? 0, power: def ? unitPower(def) : 0, hero: hasFlag(def, 'hero') };
    })
    .sort((a, b) => b.power - a.power);
  const total = rows.reduce((n, r) => n + r.power, 0);
  const median = rows[Math.floor(rows.length / 2)]?.power ?? 0;
  console.log(`  ${label}: ${rows.length} 个 · 中位战力 ${f(median)} · 合计 ${f(total)}`);
  console.log(`    战力前 5: ${rows.slice(0, 5).map((r) => `${r.name}(${f(r.power)}/${r.cost}${r.hero ? '★' : ''})`).join('、')}`);
  console.log(`    造价前 5: ${[...rows].sort((a, b) => b.cost - a.cost).slice(0, 5).map((r) => `${r.name}(${r.cost})`).join('、')}`);

  /*
   * 造价排名与战力排名差得大的，标出来：
   *   · 贵但弱（造价前 25%、战力后 50%）→ 可能被削过/造价过时；
   *   · 便宜但强（造价后 25%、战力前 20%）→ 可能成为必拿。
   * 只看非英雄；英雄的价值本来就不该用普通兵尺子量。
   */
  const byCost = [...rows].sort((a, b) => b.cost - a.cost);
  const costRank = new Map(byCost.map((r, i) => [r.id, i]));
  const powerRank = new Map(rows.map((r, i) => [r.id, i]));
  const odd: string[] = [];
  for (const r of rows) {
    if (r.hero || r.cost <= 0) continue;
    const c = costRank.get(r.id) ?? 0;
    const p = powerRank.get(r.id) ?? 0;
    if (c < rows.length * 0.25 && p > rows.length * 0.5) odd.push(`${r.name} 贵但弱(造价#${c + 1}/战力#${p + 1})`);
    if (c > rows.length * 0.75 && p < rows.length * 0.2) odd.push(`${r.name} 便宜但强(造价#${c + 1}/战力#${p + 1})`);
  }
  if (odd.length > 0) console.log(`    ⚠ ${odd.join('；')}`);
}

console.log('肉鸽兵池平衡巡检（本体数值一改，这里重跑）\n');
for (const w of worlds) {
  const def = WORLDS[w];
  console.log(`\n## ${w} ${def.name}  power=${def.power ?? 1}  l3Packs=${def.l3Packs.join(',') || '-'}`);
  for (const layer of [1, 2, 3] as const) {
    const t = layer === 1 || layer === 3 ? themeFor(w, layer, []) : def.theme;
    console.log(`\nL${layer} ${t.name}  packs=${t.packs.join(',')}`);
    poolStats('低代', t.pool);
    poolStats('高代', t.poolHigh);
    if (t.utility.length > 0) {
      console.log(`    功能兵（不进常规池，商店可买）：${t.utility.map((id) => unitName(id)).join('、')}`);
    }
  }
}

console.log('\n提示：');
console.log('- 贵但弱/便宜但强 只是提示，不是错误；先看本体 `scripts/audit-stats.ts` 是否也这么认为。');
console.log('- 奖励的"本层高级兵"已改为按 `unitPower` 在高代池里取，不再按造价。');
console.log('- L3 奇想只出 e5、不出 e6 英雄（PACK_PLANS.fantasy.windows），这是防邪龙王必死的硬约束。');
