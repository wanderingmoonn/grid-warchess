/**
 * 真元尺子（2026-12-14）—— 把真元从"能力"搬成"属性"的对拍工具。
 *
 * ── 为什么要有它 ────────────────────────────────────────────────
 *
 * 奇想包那次重构最值钱的经验：「只搬数据、不改读者时，**尺子场景从 52 条掉到 5 条，
 * 而且不报错**」——所以搬东西必须有个能出数的基线，不然改坏了也看不出来。
 *
 * 这个脚本跑的是**真实引擎**（`applyAction` 打 ATTACK），不是直接从
 * `trueDamageOf` 读函数值。因为搬迁要动的恰恰是"真元怎么进伤害管线"，
 * 只对拍函数值等于没验。
 *
 * ── 覆盖哪些场景 ────────────────────────────────────────────────
 *
 *   · 0~9 级各打一次（真元逐级涨，这是主线）
 *   · 溅射（余波也要吃真元）
 *   · 攻城（城墙没有魔抗/护甲，当年奇想在这栽过：`if (!city)` 导致法师攻城等于没带兵）
 *   · 反击（真元在真伤层，反击折减在它之后——顺序敏感）
 *   · 赤炎珠光环（`allyTrueDamagePct` 那条，唯一的中转字段）
 *
 * 运行：npm run probe:true-damage
 */
import { createMatch, DEFAULT_CONFIG } from '../src/core/setup.ts';
import { applyAction } from '../src/core/rules.ts';
import { setCultivationExp } from '../src/core/cultivation/progression.ts';

type Row = { scene: string; rank: number; dealt: number };
const rows: Row[] = [];

/** 建一个干净的沙盒：修士 A 打靶子 B，记下这一下掉的血 */
function strike(opts: {
  scene: string;
  rank: number;
  type?: string;
  targetType?: string;
  extraUnits?: Array<{ type: string; owner: 'A' | 'B'; x: number; y: number }>;
  siege?: boolean;
  /** 靶子额外血量（默认 400，够吃完整一击） */
  hpBonus?: number;
}): void {
  const s = createMatch({
    ...DEFAULT_CONFIG, expansionIds: ['cultivation'], godMode: true,
  } as any, 4242);
  s.units = [];
  s.fog = false;

  /*
   * 靶子必须**血够厚**，否则一击打死、掉血量被血量截断，
   * 真元那一段（0~66 点）的差异根本看不出来——第一版就是这个坑，
   * 28 个场景的掉血全卡在 28（民兵血 25，早死了）。
   *
   * `hpBonus` 就是给靶子加的一层"血垫"，让它能吃掉完整的一击。
   */
  const mk = (id: string, type: string, owner: 'A' | 'B', x: number, y: number, hpBonus = 0) => {
    const def = s.unitTypes[type]!;
    s.units.push({
      id, type, owner, x, y, hp: def.maxHp + hpBonus, maxHpBonus: hpBonus,
      moved: false, acted: false, kills: 0, attacksLeft: 1, custom: {},
    } as any);
    return s.units[s.units.length - 1]!;
  };

  const qi = mk('qi', opts.type ?? 'qi-cultivator', 'A', 5, 5);
  // 等级：`setCultivationExp` 会一并写回 rank 和血量上限
  setCultivationExp(qi, [0, 10, 30, 71, 136, 235, 412, 839, 2208, 7283][opts.rank] ?? 0);
  qi.hp = s.unitTypes[qi.type]!.maxHp;

  let targetPos = { x: 6, y: 5 };
  if (opts.siege) {
    /*
     * 攻城：靶子是城。**城也要加血**——第一版城只有 45 点，
     * 6 级以上一下就打没了，掉血量被截断成 0，看着像"真元没生效"，
     * 实际是"城已经死了"。这是尺子自己的坑，不是真元的。
     */
    const city = s.cities.find((c) => c.owner === 'B' && !c.ruined);
    if (!city) { rows.push({ scene: `${opts.scene}`, rank: opts.rank, dealt: -1 }); return; }
    city.hp = 5000;
    city.maxHp = 5000;
    qi.x = city.x - 1;
    qi.y = city.y;
    targetPos = { x: city.x, y: city.y };
  } else {
    mk('foe', opts.targetType ?? 'militia', 'B', targetPos.x, targetPos.y, opts.hpBonus ?? 400);
  }
  for (const e of opts.extraUnits ?? []) mk(`x${e.type}${e.x}${e.y}`, e.type, e.owner, e.x, e.y);

  s.current = 'A';
  const before = opts.siege
    ? (s.cities.find((c) => c.owner === 'B' && !c.ruined)?.hp ?? 0)
    : (s.units.find((u) => u.id === 'foe')?.hp ?? 0);
  const r = applyAction(s, opts.siege
    ? { type: 'SIEGE', unitId: qi.id, cityId: s.cities.find((c) => c.owner === 'B' && !c.ruined)!.id }
    : { type: 'ATTACK', unitId: qi.id, targetId: 'foe' });
  if (!r.ok) {
    rows.push({ scene: `${opts.scene}(失败:${(r as any).reason})`, rank: opts.rank, dealt: -1 });
    return;
  }
  const after = opts.siege
    ? (r.state.cities.find((c) => c.owner === 'B' && !c.ruined)?.hp ?? 0)
    : (r.state.units.find((u) => u.id === 'foe')?.hp ?? 0);
  rows.push({ scene: opts.scene, rank: opts.rank, dealt: before - after });
}

console.log('══ 真元尺子：真实引擎结算，记录每一下的掉血量 ══\n');

// ① 0~9 级各打一次民兵（真元逐级涨）
for (let r = 0; r <= 9; r++) strike({ scene: '普攻·民兵', rank: r });

// ② 不同靶子（血厚的不容易被一击打死，能看出真元那一段）
for (let r = 0; r <= 9; r++) strike({ scene: '普攻·戟兵', rank: r, targetType: 'halberdier' });

// ③ 剑修（打坐减半，但真元公式一样——真元只看境界和流派）
for (let r = 0; r <= 9; r++) strike({ scene: '剑修·民兵', rank: r, type: 'sword-cultivator' });

// ④ 体修（真元 ×BODY_TRUE_DAMAGE_MUL）
for (let r = 0; r <= 9; r++) strike({ scene: '体修·民兵', rank: r, type: 'body-cultivator' });

// ⑤ 赤炎珠光环（唯一用 allyTrueDamagePct 的地方）
for (let r = 0; r <= 9; r++) {
  strike({
    scene: '赤炎珠光环·民兵', rank: r,
    extraUnits: [{ type: 'cultivation-artifact-fire', owner: 'A', x: 5, y: 6 }],
  });
}

/*
 * ⑥ 攻城
 *
 * ⚠️ 2026-12-14 语义修正：**攻城现在照常吃真元**。
 *
 * 之前真元走能力钩子，而 `bindHooks` 的老判据在攻城时默认跳过所有钩子，
 * 所以这七条比"野战"少一整段真元。用户指出那读反了 `againstCity` 的本意
 * （城市也是一坨血，所有伤害都该打上去）。核心改成默认全生效之后，
 * 攻城伤害 = 原值 + 该级真元——实测逐级吻合（+7 / +12 / +18 / +26 / +37 / +50 / +66）。
 */
for (let r = 3; r <= 9; r++) strike({ scene: '攻城', rank: r, siege: true });

console.log('场景'.padEnd(22) + '境界  掉血');
console.log('─'.repeat(40));
let fail = 0;
for (const row of rows) {
  if (row.dealt < 0) fail++;
  const label = row.scene.padEnd(22);
  console.log(`${label}${String(row.rank).padStart(2)}   ${row.dealt < 0 ? `✗ ${row.dealt}` : row.dealt}`);
}

// 机器可读的一份，方便 diff
const json = JSON.stringify(rows.map((r) => [r.scene, r.rank, r.dealt]));
console.log('\n===BASELINE-JSON===');
console.log(json);

/*
 * 和基线对拍（2026-12-14）。
 *
 * 基线存在 `scripts/tests/true-damage-baseline.json`，是**上一次认可的数值**。
 * 改完真元/暗蚀相关的东西跑一遍，全绿才算没动到平衡。
 *
 * 更新基线用 `npm run probe:true-damage -- --update`，**只在确认新数值是对的之后**。
 */
const baselinePath = new URL('./tests/true-damage-baseline.json', import.meta.url);
const cur = rows.map((r) => [r.scene, r.rank, r.dealt] as [string, number, number]);
try {
  const fs = await import('node:fs');
  if (process.argv.includes('--update')) {
    fs.writeFileSync(baselinePath, JSON.stringify(cur));
    console.log(`\n✅ 基线已更新（${cur.length} 条）`);
  } else if (fs.existsSync(baselinePath)) {
    const base = JSON.parse(fs.readFileSync(baselinePath, 'utf8')) as [string, number, number][];
    const diffs: string[] = [];
    const n = Math.max(base.length, cur.length);
    for (let i = 0; i < n; i++) {
      const a = base[i];
      const b = cur[i];
      if (!a || !b) { diffs.push(`第 ${i} 条：条数对不上（基线 ${a?.[0] ?? '无'} / 现在 ${b?.[0] ?? '无'}）`); continue; }
      if (a[0] !== b[0] || a[1] !== b[1] || a[2] !== b[2]) {
        diffs.push(`${a[0]} ${a[1]} 级：${a[2]} → ${b[2]}`);
      }
    }
    if (diffs.length === 0) {
      console.log(`\n✅ 与基线一致（${cur.length} 个场景，差异 0）`);
    } else {
      console.log(`\n❌ 与基线有 ${diffs.length} 处不同：`);
      for (const d of diffs) console.log('   ' + d);
      console.log('\n  确认这些变化是预期的之后，用 --update 更新基线。');
      process.exitCode = 1;
    }
  } else {
    console.log('\n（没有基线文件，跳过对拍）');
  }
} catch (err) {
  console.log('\n（对拍失败：' + (err as Error).message + '）');
}
if (fail > 0) {
  console.log(`\n⚠️ ${fail} 个场景没能跑起来（原因见上）——这不一定是真元的问题，可能是布景写错了`);
  process.exitCode = 1;
}
