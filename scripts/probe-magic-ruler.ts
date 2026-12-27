/**
 * 伤害尺子 —— 魔法/元素搬出核心（方案 B）的量具。
 *
 * ══════════════════════════════════════════════════════════════════
 *  为什么要有它（B-0）
 * ══════════════════════════════════════════════════════════════════
 *
 * 方案 B 要把魔法段、元素倍率、护壁从核心搬到奇想包。
 * 搬完之后**核心不再算魔法**，如果伤害数变了，你没法分清：
 *   · 是"搬的时候搞错了"？
 *   · 还是"本来就有别的 bug"？
 *
 * **先有尺子才有对比。** 这就是 B-0。
 *
 * ══════════════════════════════════════════════════════════════════
 *  它量三样东西
 * ══════════════════════════════════════════════════════════════════
 *
 * `--record`：把当前的数字存成基准（改动前跑一次）
 * `--diff`  ：再跑一次，和基准比，输出差异分布
 *
 *   ① **伤害场景**：一批典型打法（普攻 / 法师 / 弱点 / 抗性 / 反击 / 过桥 / 攻城……）
 *   ② **兵种估值**：每个兵种的 `unitPower`（AI 和肉鸽奖励都用它）
 *   ③ **差异统计**：平均差 / 最大差 / 偏高偏低各多少次
 *
 * **为什么③不能省**（见方案 3.6.5）：核心在 `computeDamage` 中途 round 了两次，
 * 所以魔法挪到最后**一定会有 ±1 的差**。我们要确认的是"±1 且双向"，
 * 而不是"看起来差不多"——**系统性偏高或偏低仍然是 bug**。
 *
 * ══════════════════════════════════════════════════════════════════
 *  用法
 * ══════════════════════════════════════════════════════════════════
 *
 *   node --experimental-strip-types scripts/probe-magic-ruler.ts --record
 *   node --experimental-strip-types scripts/probe-magic-ruler.ts --diff
 *
 * 基准文件：`replays/magic-ruler/baseline.json`（gitignore，不提交）
 */

import { mkdirSync, writeFileSync, readFileSync, existsSync } from 'node:fs';
import { dirname } from 'node:path';

import './../src/core/rules.ts';
import { computeDamage, damageToCity, occupantAt } from '../src/core/rules.ts';
import { createMatch, DEFAULT_CONFIG } from '../src/core/setup.ts';
import { unitPower } from '../src/core/unit-value.ts';
import { elementOfDef, magicAtkOfDef, magicResOfDef, resistOfDef, weakOfDef } from '../src/core/magic-fields.ts';
import { idx } from '../src/core/query.ts';
import type { GameState, Unit, UnitTypeDef } from '../src/core/types.ts';

const BASELINE = 'replays/magic-ruler/baseline.json';

// ── 开一局：带奇想包（不然魔法/元素根本不存在） ──────────────────

function openMatch(expansionIds: string[]): GameState {
  return createMatch({ ...DEFAULT_CONFIG, expansionIds }, 20261204);
}

/** 在场放一个指定兵种（找不到空位就返回 null） */
function place(s: GameState, owner: 'A' | 'B', type: string, x: number, y: number): Unit | null {
  if (occupantAt(s, x, y)) return null;
  const d = s.unitTypes[type];
  if (!d) return null;
  const u: Unit = {
    id: `ruler-${type}-${owner}-${x}-${y}`,
    type, owner, x, y,
    hp: d.maxHp, kills: 0, moved: false, acted: false,
  } as Unit;
  s.units.push(u);
  return u;
}

// ── 场景表 ────────────────────────────────────────────────────

interface Case {
  /** 场景名（基准文件里靠它配对，**改名等于新增一条**） */
  name: string;
  run(s: GameState): number | null;
}

/**
 * 场景怎么挑（这条比代码本身要紧）：
 *
 * 每一条都对应一个"搬的时候可能出错"的点：
 *   · 纯物理 → 确认搬完之后**物理那一半没被动过**
 *   · 纯魔法 → 确认魔法段还在
 *   · 物理+魔法混合 → 确认两段加起来没错
 *   · 打弱点 / 打抗性 → 确认元素倍率仍作用在**整段**上（不只是魔法）
 *   · 同属性互打 → 护壁（×0.5）
 *   · 反击 / 过桥 → 那两次中途 round（±1 就出在这里）
 *   · 攻城 → 走另一条分支（城市没有魔抗）
 */
function buildCases(s: GameState): Case[] {
  const cases: Case[] = [];

  /** 造一对"攻击者打靶子"，返回伤害 */
  const duel = (
    atkType: string,
    defType: string,
    opts: { isCounter?: boolean; distance?: number; terrain?: string } = {},
  ): number | null => {
    const a = place(s, 'A', atkType, 10, 10);
    const b = place(s, 'B', defType, 12, 10);
    if (!a || !b) {
      if (a) s.units = s.units.filter((u) => u.id !== a.id);
      if (b) s.units = s.units.filter((u) => u.id !== b.id);
      return null;
    }
    if (opts.terrain) s.tiles[idx(s, b.x, b.y)].terrain = opts.terrain as never;
    const dmg = computeDamage(s, a, b, opts.isCounter ?? false);
    // 收拾干净
    s.units = s.units.filter((u) => u.id !== a.id && u.id !== b.id);
    if (opts.terrain) s.tiles[idx(s, b.x, b.y)].terrain = 'plain' as never;
    return dmg;
  };

  // ① 纯物理：民兵互打（核心基础兵，跟魔法无关，搬完之后**必须一字不变**）
  cases.push({ name: '纯物理：民兵打民兵', run: () => duel('militia', 'militia') });
  cases.push({ name: '纯物理：民兵打民兵（反击）', run: () => duel('militia', 'militia', { isCounter: true }) });
  cases.push({ name: '纯物理：民兵打山地上的民兵', run: () => duel('militia', 'militia', { terrain: 'hill' }) });

  // ② 魔法：把所有"有魔攻的兵"逐个打一个有魔抗的靶子
  const magicUnits = Object.values(s.unitTypes).filter((d) => magicAtkOfDef(d) > 0);
  const magicTarget = Object.values(s.unitTypes).find((d) => magicResOfDef(d) > 0);
  if (magicTarget) {
    for (const m of magicUnits.slice(0, 12)) {
      cases.push({
        name: `魔法：${m.id} 打 ${magicTarget.id}`,
        run: () => duel(m.id, magicTarget.id),
      });
    }
    // 反击版（那两次 round 就在这里发挥作用）
    for (const m of magicUnits.slice(0, 4)) {
      cases.push({
        name: `魔法（反击）：${m.id} 打 ${magicTarget.id}`,
        run: () => duel(m.id, magicTarget.id, { isCounter: true }),
      });
    }
  }

  // ③ 元素：有元素的兵，打"怕它"的和"抗它"的
  const elemental = Object.values(s.unitTypes).filter((d) => elementOfDef(d));
  for (const e of elemental.slice(0, 8)) {
    // 找这个元素的弱点/抗性靶子
    for (const target of Object.values(s.unitTypes)) {
      const weak = weakOfDef(target)[elementOfDef(e)!];
      const resist = resistOfDef(target)[elementOfDef(e)!];
      if (weak || resist) {
        cases.push({
          name: `元素：${e.id}(${elementOfDef(e)}) 打 ${target.id}${weak ? '(弱点)' : '(抗性)'}`,
          run: () => duel(e.id, target.id),
        });
      }
    }
  }

  // ④ 护壁：同属性互打（×0.5）
  for (const e of elemental.slice(0, 6)) {
    const same = elemental.find((x) => elementOfDef(x) === elementOfDef(e) && x.id !== e.id);
    if (same) {
      cases.push({
        name: `护壁：${e.id}(${elementOfDef(e)}) 打同属性的 ${same.id}`,
        run: () => duel(e.id, same.id),
      });
    }
  }

  /*
   * ⑤ ★ 带元素但**零魔攻**的兵打弱点/抗性靶子。
   *
   * 这条专门验"元素倍率作用在**整段**上，不只是魔法"。
   * 如果搬的时候把元素倍率做成"只乘魔法段"，这些场景会**立刻掉下来**——
   * 而那正是最危险的一种搬法（看起来实现了，其实只覆盖了一半）。
   */
  const physOnlyElemental = elemental.filter((d) => magicAtkOfDef(d) === 0);
  for (const e of physOnlyElemental.slice(0, 6)) {
    for (const target of Object.values(s.unitTypes)) {
      const weak = weakOfDef(target)[elementOfDef(e)!];
      const resist = resistOfDef(target)[elementOfDef(e)!];
      if (weak || resist) {
        cases.push({
          name: `元素只乘物理：${e.id}(${elementOfDef(e)}, 零魔攻) 打 ${target.id}${weak ? '(弱点)' : '(抗性)'}`,
          run: () => duel(e.id, target.id),
        });
      }
    }
  }

  // ⑥ 过桥折减（0.5）：那两次中途 round 的另一个来源
  cases.push({
    name: '过桥折减：民兵远距离打民兵',
    run: () => {
      const a = place(s, 'A', 'militia', 6, 10);
      const b = place(s, 'B', 'militia', 14, 10);
      if (!a || !b) {
        s.units = s.units.filter((u) => u.id !== a?.id && u.id !== b?.id);
        return null;
      }
      // 在两格之间铺一段水（远距离跨水 = 走 bridgeRangedDamageRatio）
      for (let x = 8; x <= 12; x += 1) s.tiles[idx(s, x, 10)].terrain = 'water' as never;
      const dmg = computeDamage(s, a, b);
      for (let x = 8; x <= 12; x += 1) s.tiles[idx(s, x, 10)].terrain = 'plain' as never;
      s.units = s.units.filter((u) => u.id !== a.id && u.id !== b.id);
      return dmg;
    },
  });

  // ⑦ 攻城：物理兵打城（城市没有魔抗，走另一条分支）
  cases.push({
    name: '攻城：民兵打城墙',
    run: () => {
      const a = place(s, 'A', 'militia', 10, 10);
      const city = s.cities.find((c) => c.owner === 'B');
      if (!a || !city) {
        if (a) s.units = s.units.filter((u) => u.id !== a.id);
        return null;
      }
      const dmg = damageToCity(a, city, s);
      s.units = s.units.filter((u) => u.id !== a.id);
      return dmg;
    },
  });

  return cases;
}

// ── 量：伤害场景 + 兵种估值 ─────────────────────────────────────

interface Ruler {
  /** 场景名 → 伤害数字 */
  damage: Record<string, number | null>;
  /** 兵种 id → unitPower（保留 6 位小数，避免浮点误差搅局） */
  power: Record<string, number>;
  /** 量的时候开了哪些包（比对时不一致要提醒） */
  expansions: string[];
}

function measure(): Ruler {
  const expansionIds = ['fantasy-core', 'cultivation'];
  const s = openMatch(expansionIds);

  const damage: Record<string, number | null> = {};
  for (const c of buildCases(s)) {
    let v: number | null = null;
    try {
      v = c.run(s);
    } catch (e) {
      damage[c.name] = null;
      damage[`${c.name}（抛错）`] = null;
      console.error(`  场景「${c.name}」抛错：`, (e as Error).message);
      continue;
    }
    damage[c.name] = v;
  }

  const power: Record<string, number> = {};
  for (const d of Object.values(s.unitTypes) as UnitTypeDef[]) {
    power[d.id] = Math.round(unitPower(d) * 1e6) / 1e6;
  }

  return { damage, power, expansions: expansionIds };
}

// ── 比：差异统计 ────────────────────────────────────────────────

interface DiffStat {
  key: string;
  from: number | null;
  to: number | null;
  delta: number | null;
}

function diff(before: Ruler, after: Ruler): { rows: DiffStat[]; summary: string[] } {
  const rows: DiffStat[] = [];

  const keys = new Set([...Object.keys(before.damage), ...Object.keys(after.damage)]);
  for (const k of keys) {
    const a = before.damage[k] ?? null;
    const b = after.damage[k] ?? null;
    if (a === b) continue;
    rows.push({ key: k, from: a, to: b, delta: a !== null && b !== null ? b - a : null });
  }

  const pkeys = new Set([...Object.keys(before.power), ...Object.keys(after.power)]);
  for (const k of pkeys) {
    const a = before.power[k];
    const b = after.power[k];
    if (a === b) continue;
    rows.push({ key: `unitPower:${k}`, from: a ?? null, to: b ?? null, delta: a !== undefined && b !== undefined ? b - a : null });
  }

  const numeric = rows.filter((r) => r.delta !== null) as Array<DiffStat & { delta: number }>;
  const summary: string[] = [];
  summary.push(`差异条目：${rows.length}（其中可比数值 ${numeric.length}）`);

  if (numeric.length > 0) {
    const deltas = numeric.map((r) => r.delta);
    const up = deltas.filter((d) => d > 0).length;
    const down = deltas.filter((d) => d < 0).length;
    const flat = deltas.filter((d) => d === 0).length;
    const mean = deltas.reduce((a, b) => a + b, 0) / deltas.length;
    const maxAbs = Math.max(...deltas.map((d) => Math.abs(d)));
    summary.push(`偏高 ${up} 条 / 偏低 ${down} 条 / 持平 ${flat} 条`);
    summary.push(`平均差 ${mean.toFixed(4)}　最大绝对差 ${maxAbs}`);
    /*
     * 判定（方案 B 判据 6）：差必须 ≤1 且**双向**。
     * 单向偏移 = 搬错了，不是"正常波动"——这条是用户 22:55 拍板时定的硬约束。
     */
    if (maxAbs === 0) {
      summary.push('判定：✅ 完全一致（一条都没变）');
    } else if (maxAbs <= 1 && up > 0 && down > 0 && Math.abs(mean) < 0.5) {
      summary.push('判定：✅ 符合预期（≤1、双向、均值接近 0）');
    } else if (maxAbs <= 1 && (up === 0 || down === 0)) {
      summary.push('判定：⚠️ 差异都在 1 点以内，但**只往一个方向**——要查清原因，不能当"正常波动"');
    } else {
      summary.push(`判定：❌ 超出预期（最大差 ${maxAbs}）——先别往下走，查清哪一条不一致`);
    }
  }

  const nullRows = rows.filter((r) => r.delta === null);
  if (nullRows.length > 0) {
    summary.push(`另有 ${nullRows.length} 条一边有值一边没有（多半是场景取不到：兵种没了/放不下位置）`);
  }
  return { rows, summary };
}

// ── 主流程 ─────────────────────────────────────────────────────

function main(): void {
  const mode = process.argv.includes('--diff') ? 'diff' : process.argv.includes('--record') ? 'record' : null;
  if (!mode) {
    console.error('用法：--record 存基准 / --diff 和基准比');
    process.exitCode = 1;
    return;
  }

  const now = measure();
  console.log(`开了扩展：${now.expansions.join(', ')}`);
  console.log(`伤害场景 ${Object.keys(now.damage).length} 条，兵种估值 ${Object.keys(now.power).length} 条`);

  if (mode === 'record') {
    mkdirSync(dirname(BASELINE), { recursive: true });
    writeFileSync(BASELINE, JSON.stringify(now, null, 2));
    console.log(`\n基准已存：${BASELINE}`);
    const withValue = Object.values(now.damage).filter((v) => v !== null).length;
    console.log(`其中拿到数字的场景：${withValue} / ${Object.keys(now.damage).length}`);
    if (withValue === 0) {
      console.error('⚠️ 一条数字都没拿到——场景全都取不到，这把尺子等于没用，先查场景。');
      process.exitCode = 1;
    }
    return;
  }

  if (!existsSync(BASELINE)) {
    console.error(`没有基准文件（${BASELINE}）。先跑一次 --record。`);
    process.exitCode = 1;
    return;
  }

  const before = JSON.parse(readFileSync(BASELINE, 'utf8')) as Ruler;
  if (before.expansions.join(',') !== now.expansions.join(',')) {
    console.error(`⚠️ 开的扩展和基准不一致：基准 [${before.expansions}]，现在 [${now.expansions}]`);
  }

  const { rows, summary } = diff(before, now);
  for (const line of summary) console.log(line);

  if (rows.length > 0) {
    console.log('\n前 40 条差异：');
    for (const r of rows.slice(0, 40)) {
      const d = r.delta === null ? '?' : r.delta > 0 ? `+${r.delta}` : String(r.delta);
      console.log(`  ${d.padStart(5)}  ${r.key}   ${r.from} → ${r.to}`);
    }
    if (rows.length > 40) console.log(`  …… 还有 ${rows.length - 40} 条`);
  }
}

main();
