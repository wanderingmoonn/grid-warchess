/**
 * **能不能走：按兵种核对地形通行**（探针，只查不改）。
 *
 * 起因（用户 2026-12-09）："事实层补水有什么用？我觉得问题应该是不同的兵能走的地形不同。"
 *
 * ── 这个探针要分清的两件事（第一版没分清，这里改正）──────────
 *
 * ① **能不能站在这种地形上**（`rules.terrainWalkable`）——"地形能不能进"；
 * ② **要不要算这一层**（`rules.airLayer`）——飞行兵的移动**根本不看地形**，
 *    问它"这一格地形能不能进"本身就没意义。
 *
 * 所以下面的表里，飞行兵的地形列一律标 `空`（不适用），而不是 `●`。
 * 第一版把它们算成"能游泳"，那是错的：**规则层压根不为它判地形**。
 *
 * ── 第三件事：AI 侧实际用的是什么 ────────────────────────────
 *
 * `v4/world.ts` 的 `distanceField` 邻格扩展写的是：
 *
 *     const t = surfaceTerrain(tile); if (!t || !terrainPassable(t)) continue;
 *
 * **只认地形，不看兵种，也不看飞行**。这一行是本探针要量的东西。
 *
 * 用法：
 *   node --experimental-strip-types scripts/probe-walkability.ts
 *   ... --type halberdier     只看一个兵种
 *   ... --terrain marsh       只看一种地形
 *   ... --only-mismatch       只打"规则层与 AI 不一致"的部分
 */
import { terrainPassable } from '../src/core/terrain-defs.ts';
import {UNIT_TYPES} from '../src/core/config.ts';
import { airLayer, terrainWalkable } from '../src/core/rules.ts';
import { EXPANSIONS } from '../src/core/expansions.ts';
import type { Terrain, UnitTypeDef } from '../src/core/types.ts';

const argOf = (name: string, fallback = ''): string => {
  const i = process.argv.indexOf(`--${name}`);
  return i >= 0 && process.argv[i + 1] ? process.argv[i + 1]! : fallback;
};
const ONLY_TYPE = argOf('type');
const ONLY_TERRAIN = argOf('terrain');
const ONLY_MISMATCH = process.argv.includes('--only-mismatch');

/** 全部兵种：核心 + 扩展 */
const ALL = new Map<string, { def: UnitTypeDef; src: string }>();
for (const d of Object.values(UNIT_TYPES)) ALL.set(d.id, { def: d, src: 'core' });
for (const e of EXPANSIONS) {
  for (const d of e.units ?? []) {
    if (!ALL.has(d.id)) ALL.set(d.id, { def: d, src: e.id });
  }
}

const TERRAINS: Terrain[] = ['plain', 'forest', 'hills', 'marsh', 'mountain', 'water', 'deep', 'shallow', 'bridge'];
const nameOf: Record<string, string> = {
  plain: '平原', forest: '森林', hills: '丘陵', marsh: '沼泽', mountain: '山地',
  water: '水域', deep: '深水', shallow: '浅滩', bridge: '桥面',
};

/** AI 侧（`v4/world.ts` 的 `distanceField`）实际用的判据：只认地形 */
const aiAllows = (t: Terrain): boolean => terrainPassable(t as never);

/**
 * 规则层：这个兵种能不能站在这种地形上。
 *
 * 返回 `null` = **不适用**（飞行兵：它走的是空中层，地形对它没有意义）。
 * 这个区分是第一版漏掉的，也是本次查出来的最重要一条。
 */
const ruleAllows = (def: UnitTypeDef, t: Terrain): boolean | null => {
  if (airLayer(def)) return null;
  return terrainWalkable(def, t);
};

const list = ONLY_TYPE ? [...ALL.entries()].filter(([id]) => id.includes(ONLY_TYPE)) : [...ALL.entries()];
const terrains = ONLY_TERRAIN ? TERRAINS.filter((t) => t === ONLY_TERRAIN) : TERRAINS;

if (!ONLY_MISMATCH) {
  console.log('══════════════════════════════════════════════════════════════');
  console.log(' A. 规则层：每个兵种能站哪些地形（唯一真相 = rules.terrainWalkable）');
  console.log('    空 = 不适用（飞行兵走空中层，地形对它没意义）');
  console.log('══════════════════════════════════════════════════════════════');
  console.log(['兵种'.padEnd(18), '来源'.padEnd(12), ...terrains.map((t) => nameOf[t]!.padEnd(4))].join(''));
  console.log('─'.repeat(64));
  for (const [id, { def, src }] of list) {
    const row = terrains.map((t) => {
      const r = ruleAllows(def, t);
      return r === null ? ' 空 ' : r ? ' ● ' : ' · ';
    });
    console.log([id.padEnd(18), src.padEnd(12), ...row].join(''));
  }
}

/* ── 差在哪 ─────────────────────────────────────────────────── */
interface Gap {
  id: string;
  src: string;
  /** 规则层能站、AI 认为不能（AI 算窄了）——排除"不适用"的 */
  narrow: Terrain[];
  /** AI 认为能站、规则层拒绝（AI 算宽了） */
  wide: Terrain[];
  /** 飞行兵：AI 把地形当回事，规则层不当 */
  airBlind: boolean;
}
const gaps: Gap[] = [];
for (const [id, { def, src }] of list) {
  const narrow: Terrain[] = [];
  const wide: Terrain[] = [];
  let airBlind = false;
  for (const t of terrains) {
    const r = ruleAllows(def, t);
    const a = aiAllows(t);
    if (r === null) {
      /* 飞行兵：AI 只认"地形可走"，真正的通行规则在 rules 的 reachableTiles 里另算 */
      if (a) airBlind = true;
      continue;
    }
    if (r && !a) narrow.push(t);
    if (!r && a) wide.push(t);
  }
  if (narrow.length || wide.length || airBlind) gaps.push({ id, src, narrow, wide, airBlind });
}

console.log('');
console.log('══════════════════════════════════════════════════════════════');
console.log(' B. 地形分组：谁能走（按规则层，飞行兵不计）');
console.log('══════════════════════════════════════════════════════════════');
for (const t of terrains) {
  let can = 0;
  let na = 0;
  for (const [, { def }] of list) {
    const r = ruleAllows(def, t);
    if (r === null) na += 1;
    else if (r) can += 1;
  }
  console.log(`  ${nameOf[t]!.padEnd(4)} AI 判${aiAllows(t) ? '可走' : '不可'} | 规则层 ${String(can).padStart(3)} 个能站${na ? ` · ${na} 个不适用` : ''}`);
}

console.log('');
console.log('══════════════════════════════════════════════════════════════');
console.log(' C. 差在哪：AI 的事实层 vs 规则层');
console.log('══════════════════════════════════════════════════════════════');
const narrower = gaps.filter((g) => g.narrow.length > 0);
const wider = gaps.filter((g) => g.wide.length > 0);
const airs = gaps.filter((g) => g.airBlind);

console.log(`① AI 算**窄**：${narrower.length} 个（规则能站、AI 认为不能 → 永远绕路或判定"到不了"）`);
for (const g of narrower.slice(0, 15)) {
  console.log(`   ${g.id.padEnd(18)} ${g.src.padEnd(12)} ${g.narrow.map((t) => nameOf[t]).join(' ')}`);
}
if (narrower.length > 15) console.log(`   …另有 ${narrower.length - 15} 个`);

console.log('');
console.log(`② AI 算**宽**：${wider.length} 个（AI 认为能走、规则拒绝 → 会在那里想动却被拒）`);
for (const g of wider.slice(0, 15)) {
  console.log(`   ${g.id.padEnd(18)} ${g.src.padEnd(12)} ${g.wide.map((t) => nameOf[t]).join(' ')}`);
}
if (wider.length > 15) console.log(`   …另有 ${wider.length - 15} 个`);

console.log('');
console.log(`③ 飞行兵：${airs.length} 个（AI 按地形算距离，规则层根本不看地形）`);

console.log('');
console.log('══════════════════════════════════════════════════════════════');
console.log(' D. 结论');
console.log('══════════════════════════════════════════════════════════════');
console.log('  规则层按**兵种**判通行：');
console.log('    rules.terrainWalkable(def, terrain) —— 看 domain（水/陆）、crossesWater（掠水）、airLayer（飞行）');
console.log('    rules.airLayer(def)                  —— 飞行兵完全不判地形');
console.log('  AI 事实层只看**地形**：');
console.log('    v4/world.ts distanceField：`if (!terrainPassable(t)) continue;` —— 同一张场给所有兵用');
console.log('');
console.log('  所以"不同兵走不同地形"这件事，规则层是**做了的**；');
console.log(`  AI 是**没做**的（${gaps.length} / ${list.length} 个兵种上两者不一致）。`);
console.log('');
console.log('  这正是用户 2026-12-09 说的那句话："问题不是缺水，是不同的兵能走的地形不同。"');
