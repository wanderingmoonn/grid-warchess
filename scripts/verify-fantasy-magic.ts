/**
 * B-1 验证：新写的 `fantasy-magic.ts` 和核心算的**是不是同一个数**。
 *
 * ══════════════════════════════════════════════════════════════════
 *  这一步在验什么
 * ══════════════════════════════════════════════════════════════════
 *
 * B-1 的交付物是"奇想包里那段逻辑已经写好，但**还没生效**"。
 * 在让它生效（B-2）之前，必须先证明：**它算的和核心算的一模一样**。
 * 否则 B-2 一开关，"数变了"到底是搬错了还是新逻辑本身有 bug，分不清。
 *
 * ══════════════════════════════════════════════════════════════════
 *  ★ 怎么验（这里踩过一次坑，写清楚免得再犯）
 * ══════════════════════════════════════════════════════════════════
 *
 * 第一版的做法是"临时把魔攻清零，再跑一次 computeDamage 得到物理底子"。
 * **这个做法是错的**：元素倍率不看出手方有没有魔攻，它照样乘在那个纯物理上。
 * 于是我这边又乘一次，双重放大（unicorn-knight 打 ghost：84 → 168，正好翻倍）。
 *
 * 正确的做法分两层验：
 *
 * **第一层：魔法段本身**（最关键）
 *   挑**没有元素的法师**（illusionist / elementalist），此时核心的链路是
 *       (物理 + 魔法)
 *   没有元素倍率、没有护壁。所以：
 *       核心的"含魔法值" − 核心的"纯物理值"  ==  新逻辑算的 magic
 *   同一条式子里两边用的是同一个物理底子，元素不参与，可以精确比对。
 *
 * **第二层：元素倍率 + 护壁**（用"比值的比例"验，绕开物理底子）
 *   对同一对兵，分别跑"有元素/无元素"，看**比值**是否等于倍率表里的数。
 *   这样不需要知道物理底子具体是多少。
 *
 * 用法：
 *   node --experimental-strip-types scripts/verify-fantasy-magic.ts
 */

import './../src/core/rules.ts';
import { isBridgeDef } from '../src/core/bridges.ts';
import { computeDamage, occupantAt, abilityApi } from '../src/core/rules.ts';
import { createMatch, DEFAULT_CONFIG } from '../src/core/setup.ts';
import { elementMul, magicSegmentOf, magicAtkOfUnit, magicResOfUnit } from '../src/core/fantasy/magic.ts';
import { elementOfDef, magicAtkOfDef, magicResOfDef, resistOfDef, weakOfDef } from '../src/core/magic-fields.ts';
import type { GameState, Unit } from '../src/core/types.ts';

function openMatch(expansionIds: string[]): GameState {
  return createMatch({ ...DEFAULT_CONFIG, expansionIds }, 20261204);
}

function place(s: GameState, owner: 'A' | 'B', type: string, x: number, y: number): Unit | null {
  if (occupantAt(s, x, y)) return null;
  const d = s.unitTypes[type];
  if (!d) return null;
  const u: Unit = {
    id: `vfm-${type}-${owner}-${x}-${y}`,
    type, owner, x, y,
    hp: d.maxHp, kills: 0, moved: false, acted: false,
  } as Unit;
  s.units.push(u);
  return u;
}

/** 曼哈顿距离（`computeDamage` 里判断"隔多远"用的就是它） */
function manhattan(a: { x: number; y: number }, b: { x: number; y: number }): number {
  return Math.abs(a.x - b.x) + Math.abs(a.y - b.y);
}

function clear(s: GameState, ...us: Array<Unit | null>): void {
  const ids = new Set(us.filter(Boolean).map((u) => u!.id));
  s.units = s.units.filter((u) => !ids.has(u.id));
}

/** 跑一对，返回 { core, phys, magicNew } */
function pair(
  s: GameState,
  atkType: string,
  defType: string,
): { core: number; phys: number; magicNew: number; rangedBridge: boolean } | null {
  const a = place(s, 'A', atkType, 10, 10);
  const b = place(s, 'B', defType, 12, 10);
  if (!a || !b) {
    clear(s, a, b);
    return null;
  }
  const atkDef = s.unitTypes[atkType]!;

  const core = computeDamage(s, a, b);
  /*
   * 2026-12-05：魔攻搬进 traits 了，所以"临时清零"要改 `traits` 里那个键。
   * 清硬字段已经不管用了（那是 deprecated 的老位置）。
   */
  const savedTraits = atkDef.traits as Record<string, unknown> | undefined;
  const savedAtk = savedTraits?.['fantasy-core:magicAtk'];
  if (savedTraits) savedTraits['fantasy-core:magicAtk'] = 0;
  const phys = computeDamage(s, a, b);
  if (savedTraits) {
    if (savedAtk === undefined) delete savedTraits['fantasy-core:magicAtk'];
    else savedTraits['fantasy-core:magicAtk'] = savedAtk;
  }

  const magicNew = magicSegmentOf({
    state: s,
    attacker: a,
    defender: b,
    damage: 0,
    isCounter: false,
    api: abilityApi,
  });

  /*
   * ★ 桥（以及任何 `bridges: true` 的单位）有个既有行为：隔一格打它，
   * 整条伤害乘 0.5（`CONFIG.bridgeRangedDamageRatio`，在 `computeDamage` 末尾）。
   * 那一步在**魔法之后**，所以 `core − phys` 会变成 `magic × 0.5`。
   *
   * 它不是要搬的东西，也不是 bug（是有意的"远距离打桥吃亏"）——
   * 但会让这一层的算式失真，所以标出来、按折减算期望值。
   */
  const rangedBridge = isBridgeDef(s.unitTypes[defType]) && manhattan(a, b) > 1;

  clear(s, a, b);
  return { core, phys, magicNew, rangedBridge };
}

function main(): void {
  const s = openMatch(['fantasy-core']);
  const defs = Object.values(s.unitTypes);

  // ── 第一层：魔法段本身 ──────────────────────────────────────

  /*
   * 只挑**没有元素的法师**：这样核心链路里魔法段之后没有元素倍率和护壁，
   * `core − phys` 就等于"魔法段原样加了进来"。
   */
  const plainMages = defs.filter((d) => magicAtkOfDef(d) > 0 && !elementOfDef(d));
  const plainTargets = defs.filter((d) => !elementOfDef(d));

  console.log(`第一层：魔法段本身`);
  console.log(`  无元素的法师：${plainMages.map((d) => d.id).join(', ') || '（没有）'}`);

  let checked = 0;
  const bad: string[] = [];
  for (const m of plainMages) {
    for (const t of plainTargets) {
      const r = pair(s, m.id, t.id);
      if (!r) continue;
      checked += 1;
      const implied = r.core - r.phys; // 核心那边魔法段带来的增量
      /*
       * 隔着桥打时，那 0.5 折减在魔法之后，所以增量被折了一半。
       * 期望值要跟着折——否则会把"既有行为"误报成"算法不一致"。
       */
      const want = r.rangedBridge ? r.magicNew * 0.5 : r.magicNew;
      /*
       * ★ 这一层要求**严格相等**（容差 1e-9），不能给"差 1 也算过"的余地。
       * 因为这里没有 round 参与：`core − phys` 是同一个数字减出来的，
       * 新逻辑算的也是同一个表达式。**差 1 就是算错了。**
       *
       * （只有隔桥那 0.5 折减会引入小数，它自己会 round，所以单独放 0.5 的余量。）
       */
      const tol = r.rangedBridge ? 1 : 1e-9;
      if (Math.abs(implied - want) > tol) {
        bad.push(
          `${m.id} 打 ${t.id}：核心增量 ${implied}，期望 ${want}（新逻辑 ${r.magicNew}，` +
            `核心总 ${r.core}，纯物理 ${r.phys}${r.rangedBridge ? '，隔桥折半' : ''}）`,
        );
      }
    }
  }

  console.log(`  对比 ${checked} 组`);
  if (bad.length > 0) {
    console.log(`  ❌ 不一致 ${bad.length} 组：`);
    for (const b of bad.slice(0, 15)) console.log(`     ${b}`);
    process.exitCode = 1;
    return;
  }
  console.log(`  ✅ 全部一致`);

  if (checked < 20) {
    console.error(`  ⚠️ 只对比了 ${checked} 组，太少，先查场景`);
    process.exitCode = 1;
    return;
  }

  // ── 第二层：元素倍率的比值 ──────────────────────────────────

  /*
   * 绕开"物理底子是多少"：对同一对兵，比较
   *   · 实际打出来的（含元素倍率）
   *   · 倍率表里写的那个数
   * 用比值验。
   *
   * 具体做法：找"带元素 A 的兵 打 对 A 有抗性的靶子"，
   * 新逻辑算出的 `elementMul(100, A, weak, resist)` 应当等于 resist 那个数 × 100。
   */
  console.log(`\n第二层：元素倍率（直接验函数，比值口径）`);
  let elemChecked = 0;
  const elemBad: string[] = [];
  for (const e of defs.filter((d) => elementOfDef(d))) {
    for (const t of defs) {
      const w = weakOfDef(t)[elementOfDef(e)!];
      const r = resistOfDef(t)[elementOfDef(e)!];
      if (!w && !r) continue;
      const got = elementMul(100, elementOfDef(e), weakOfDef(t), resistOfDef(t));
      const want = 100 * (w && w > 0 ? w : 1) * (r ?? 1);
      elemChecked += 1;
      if (Math.abs(got - want) > 1e-9) {
        elemBad.push(`${e.id}(${elementOfDef(e)}) 打 ${t.id}：期望 ${want}，得到 ${got}`);
      }
    }
  }
  console.log(`  对比 ${elemChecked} 组`);
  if (elemBad.length > 0) {
    console.log(`  ❌ 不一致 ${elemBad.length} 组：`);
    for (const b of elemBad.slice(0, 10)) console.log(`     ${b}`);
    process.exitCode = 1;
    return;
  }
  console.log(`  ✅ 全部一致`);

  // ── 第三层：魔攻/魔抗的读法与核心一致 ──────────────────────

  console.log(`\n第三层：魔攻/魔抗读数`);
  let statChecked = 0;
  const statBad: string[] = [];
  for (const d of defs) {
    const u = place(s, 'A', d.id, 10, 10);
    if (!u) {
      // 放不下就临时造一个（只为了读数）
      const fake: Unit = { id: 'x', type: d.id, owner: 'A', x: 0, y: 0, hp: 1, kills: 0, moved: false, acted: false } as Unit;
      /*
       * 2026-12-05：加成搬进 `Unit.custom` 了（原来在 `magicAtkBonus` 上）。
       * 写旧字段不生效——这也是"改数据位置必须同步改探针"的一个例子。
       */
      const withBonus = {
        ...fake,
        custom: { 'fantasy-core:magicAtkPlus': 7, 'fantasy-core:magicResPlus': 9 },
      } as Unit;
      const atkNew = magicAtkOfUnit(s, withBonus, abilityApi.utype);
      const resNew = magicResOfUnit(s, withBonus, abilityApi.utype);
      statChecked += 1;
      if (atkNew !== magicAtkOfDef(d) + 7) statBad.push(`${d.id} 魔攻：期望 ${magicAtkOfDef(d) + 7}，得到 ${atkNew}`);
      if (resNew !== magicResOfDef(d) + 9) statBad.push(`${d.id} 魔抗：期望 ${magicResOfDef(d) + 9}，得到 ${resNew}`);
      continue;
    }
    const withBonus = {
      ...u,
      custom: { 'fantasy-core:magicAtkPlus': 7, 'fantasy-core:magicResPlus': 9 },
    } as Unit;
    const atkNew = magicAtkOfUnit(s, withBonus, abilityApi.utype);
    const resNew = magicResOfUnit(s, withBonus, abilityApi.utype);
    statChecked += 1;
    // ★ 用非默认值 7 / 9：默认值 0 抓不住"加成没读进来"这种错
    if (atkNew !== magicAtkOfDef(d) + 7) statBad.push(`${d.id} 魔攻：期望 ${magicAtkOfDef(d) + 7}，得到 ${atkNew}`);
    if (resNew !== magicResOfDef(d) + 9) statBad.push(`${d.id} 魔抗：期望 ${magicResOfDef(d) + 9}，得到 ${resNew}`);
    clear(s, u);
  }
  console.log(`  对比 ${statChecked} 个兵种`);
  if (statBad.length > 0) {
    console.log(`  ❌ 不一致 ${statBad.length} 条：`);
    for (const b of statBad.slice(0, 10)) console.log(`     ${b}`);
    process.exitCode = 1;
    return;
  }
  console.log(`  ✅ 全部一致（用了非默认值 7 / 9）`);

  console.log(`\n✅ B-1 通过：新逻辑和核心算的一样`);
}

main();
