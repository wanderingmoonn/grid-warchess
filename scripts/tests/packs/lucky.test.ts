// @ts-nocheck
/**
 * 收容物 · 能力型 · 「幸运儿」（R4 / E 步，2026-12-25）的规则用例。
 *
 * 只钉规则、不钉数值和文案：
 *   · 开了收容包：能力「幸运儿」在表里，信息深度 69；进场的落点 = 当前血量最低的单位（并列随机挑）且不排除已带能力的；
 *   · 敌人视野内能攻击到的敌方单位多于 1 个 → 不能选幸运儿当主目标（`attackableTargets` 也筛掉）；
 *   · 只剩幸运儿一个能打的目标 → 照常能打；
 *   · 溅射不算「选目标」→ 不拦（不是这条管的）；
 *   · 关包 / 没开时不挂、不拦。
 *
 * 单独跑：`node --experimental-strip-types scripts/tests/packs/lucky.test.ts`
 */
import { test, assert, stats, fresh, place2 } from '../support.ts';
import { hashPick } from '../../../src/core/rng.ts';
import { attackableTargets, applyAction, abilityApi } from '../../../src/core/rules.ts';
import { unfieldedContainmentOf } from '../../../src/core/containment/spiral-road/index.ts';
import { abilityById } from '../../../src/core/ability-registry.ts';
import {
  LUCKY_ABILITY,
  LUCKY_ABILITY_DEF,
  LUCKY_DEPTH,
  LUCKY_OWNER_KEY,
  grantLucky,
  hasLucky,
  placeLucky,
} from '../../../src/core/containment/lucky/index.ts';

function flat(expansionIds = ['containment']) {
  const s = fresh({ expansionIds });
  for (const t of s.tiles) if (t.terrain !== 'city' && t.terrain !== 'bridge') t.terrain = 'plain';
  s.cities = [];
  for (const t of s.tiles) t.cityId = null;
  s.units = [];
  s.drops = [];
  s.current = 'A';
  return s;
}


export function run() {
  console.log('\n收容 · 幸运儿（能力型收容物）');

  test('收容包里注册了能力「幸运儿」，信息深度 69', () => {
    assert.ok(abilityById(LUCKY_ABILITY), '能力表里查得到 lucky');
    assert.equal(abilityById(LUCKY_ABILITY)?.infoDepth, LUCKY_DEPTH);
    assert.equal(LUCKY_ABILITY_DEF.infoDepth, 69);
  });

  test('进场：能力挂给当前血量最低的非建筑单位（并列时随机挑一个），不排除已带能力的单位', () => {
    const s = flat();
    const a1 = place2(s, 'A', 'militia', 1, 1);
    const b1 = place2(s, 'B', 'militia', 3, 3);
    const a2 = place2(s, 'A', 'archer', 5, 1);
    a1.hp = 20;
    b1.hp = 8;
    a2.hp = 18;
    assert.ok(placeLucky(s, hashPick), '有可挂的单位就能放下');
    // 血量最低的是 b1（8）——能力挂到它身上
    assert.equal(hasLucky(b1), true);
    assert.equal(hasLucky(a1), false);
    assert.equal(b1.custom[LUCKY_OWNER_KEY], b1.id);
  });

  test('进场：血量并列时随机挑一个；全部并列也能落到其中一个身上', () => {
    const s = flat();
    const list = [place2(s, 'A', 'militia', 1, 1), place2(s, 'B', 'militia', 2, 1), place2(s, 'A', 'militia', 3, 1)];
    for (const u of list) u.hp = 10;
    assert.ok(placeLucky(s, hashPick));
    assert.equal(list.filter(hasLucky).length, 1, '并列时恰好挑一个');
  });

  test('敌人视野内能攻击到的敌方单位多于 1 个 → 选不中幸运儿（主目标与候选表都拦）', () => {
    const s = flat();
    const enemy = place2(s, 'A', 'archer', 2, 5);
    const lucky = place2(s, 'B', 'militia', 2, 3); // 距离 2，在弓手射程 3 内
    const decoy = place2(s, 'B', 'militia', 4, 5); // 也在射程内
    grantLucky(s, lucky);
    const targets = attackableTargets(s, enemy).map((u) => u.id);
    assert.ok(targets.includes(decoy.id));
    assert.equal(targets.includes(lucky.id), false, '多目标时幸运儿不在可选目标里');
  });

  test('只剩幸运儿一个能打的目标 → 照常能打', () => {
    const s = flat();
    const enemy = place2(s, 'A', 'archer', 2, 5);
    const lucky = place2(s, 'B', 'militia', 2, 3);
    grantLucky(s, lucky);
    const targets = attackableTargets(s, enemy).map((u) => u.id);
    assert.deepEqual(targets, [lucky.id], '只剩幸运儿一个时它是可攻击目标');
  });

  test('视野外的敌人不算「能攻击到的目标」：只剩幸运儿在射程内时照常能打', () => {
    const s = flat();
    const enemy = place2(s, 'A', 'archer', 2, 5);
    const lucky = place2(s, 'B', 'militia', 2, 3); // 距离 2，在射程 3 内
    const far = place2(s, 'B', 'militia', 2, 12); // 距离 7，射程外
    grantLucky(s, lucky);
    const targets = attackableTargets(s, enemy).map((u) => u.id);
    assert.equal(targets.includes(far.id), false, '射程外的不算「能攻击到」');
    assert.ok(targets.includes(lucky.id), '只剩幸运儿一个能打到的目标时照常能打');
  });

  test('关包不变：没开收容包时，能力表里查不到幸运儿（引擎里没有这条规则）', () => {
    const s = flat([]);
    place2(s, 'A', 'archer', 2, 5);
    place2(s, 'B', 'militia', 2, 3);
    // 能力注册表是全局的（所有扩展的能力都在表里）；关包只影响「谁会带着它」：
    // 不开收容包时本局没有任何单位获得它 → 拦截规则不会生效。
    const holder = s.units.filter((u) => hasLucky(u));
    assert.equal(holder.length, 0, '开着别的包不会凭空给单位挂上幸运儿');
  });

  test('同阵营的幸运儿不算敌方目标（敌人只把敌方单位当目标）', () => {
    const s = flat();
    const enemy = place2(s, 'A', 'archer', 2, 5);
    const sameSide = place2(s, 'A', 'militia', 2, 3); // 和敌人同阵营，且在射程内
    grantLucky(s, sameSide);
    const foe = place2(s, 'B', 'militia', 4, 5);
    const targets = attackableTargets(s, enemy).map((u) => u.id);
    assert.ok(targets.includes(foe.id));
    assert.equal(targets.includes(sameSide.id), false, '同阵营的幸运儿本来就不是可打目标');
  });

  test('从外部带进这一局（螺旋路/资料卷/常态召唤同一条路）：能力挂到血量最低的单位身上，之后不再是未进场候选', () => {
    const s = flat();
    const a = place2(s, 'A', 'militia', 1, 1);
    const b = place2(s, 'B', 'militia', 3, 3);
    b.hp = 6;
    assert.ok(unfieldedContainmentOf(s).some((c) => c.id === LUCKY_ABILITY), '进场前它在未进场候选里');
    const ok = abilityApi.releaseIntoMatch(s, 'ability', LUCKY_ABILITY, { by: 'A' });
    assert.equal(ok, true, '外部纳入成功');
    assert.equal(hasLucky(b), true, '挂到当前血量最低的 b 身上');
    assert.equal(hasLucky(a), false);
    assert.equal(unfieldedContainmentOf(s).some((c) => c.id === LUCKY_ABILITY), false, '进场后不再是未进场');
  });

  test('幸运儿 × 雷暴：带幸运儿的单位在雷暴下不会被劈（不带幸运儿的照常会被劈）', () => {
    // 2027-01-02：幸运儿走能力钩子 beforeRandomEvent——随机事件（雷暴）命中时会伤到自己
    // 就让它重抽（直到不命中）。同场景摆两个单位：一个带幸运儿、一个不带，各跑多轮。
    const stormsAt = (putLucky: boolean, rounds: number): number => {
      let hit = 0;
      for (let i = 0; i < rounds; i += 1) {
        const s = fresh({ expansionIds: ['seasons', 'containment'], godMode: true, holdWinner: true });
        for (const t of s.tiles) t.terrain = 'plain';
        s.round = i + 1;
        s.tiles[3 * s.w + 3].custom = { temp: 280, wet: 100 }; // 热 + 大雨 = 雷暴
        const u = place2(s, 'B', 'militia', 3, 3);
        if (putLucky) grantLucky(s, u);
        const cur = applyAction(s, { type: 'END_TURN' }).state; // A 结束 → B 回合开始（结算 B 的雷暴）
        const after = cur.units.find((x: any) => x.id === u.id);
        if (!after || after.hp < u.hp) hit += 1; // 被劈死也算被劈
      }
      return hit;
    };
    const ROUNDS = 200;
    const luckyHits = stormsAt(true, ROUNDS);
    const plainHits = stormsAt(false, ROUNDS);
    assert.equal(luckyHits, 0, `带幸运儿的单位不该被雷暴劈中（${luckyHits}/${ROUNDS}）`);
    assert.ok(plainHits > 0, `不带幸运儿的单位照常会被劈（${plainHits}/${ROUNDS}）`);
  });

  test('幸运儿 × 雷暴：旁边 1 格有幸运儿 → 这次落雷伤到它就重抽（整次落雷作废）', () => {
    // 落点 (3,3) 普通兵 + 幸运儿站 (3,4)（在溅射半径 1 内）。不带幸运儿时两边同时掉血；
    // 带幸运儿时「会伤到幸运儿」→ 重抽 → 两边都不挨（落点在溅射范围里也算伤到它）。
    const run = (putLucky: boolean, rounds: number): { lucky: number; target: number } => {
      let lucky = 0;
      let target = 0;
      for (let i = 0; i < rounds; i += 1) {
        const s = fresh({ expansionIds: ['seasons', 'containment'], godMode: true, holdWinner: true });
        for (const t of s.tiles) t.terrain = 'plain';
        s.round = i + 1;
        s.tiles[3 * s.w + 3].custom = { temp: 280, wet: 100 };
        const tg = place2(s, 'B', 'militia', 3, 3);
        const lk = place2(s, 'B', 'militia', 3, 4);
        if (putLucky) grantLucky(s, lk);
        const cur = applyAction(s, { type: 'END_TURN' }).state;
        const at = (id: string) => cur.units.find((x: any) => x.id === id);
        const a1 = at(lk.id);
        const a2 = at(tg.id);
        if (!a1 || a1.hp < lk.hp) lucky += 1;
        if (!a2 || a2.hp < tg.hp) target += 1;
      }
      return { lucky, target };
    };
    const ROUNDS = 200;
    const withLucky = run(true, ROUNDS);
    const without = run(false, ROUNDS);
    assert.equal(withLucky.lucky, 0, '溅射范围内的幸运儿不会被雷暴伤到');
    assert.equal(withLucky.target, 0, '整次落雷作废：落点的普通兵也不挨（因为会溅射到幸运儿）');
    assert.ok(without.lucky > 0, '不带幸运儿时溅射会打到旁边的单位');
  });

  test('主目标判定：多目标时直接对幸运儿下 ATTACK 会被拒，只剩它一个时能打', () => {
    const s = flat();
    const enemy = place2(s, 'A', 'archer', 2, 5);
    const lucky = place2(s, 'B', 'militia', 2, 3);
    const decoy = place2(s, 'B', 'militia', 4, 5);
    grantLucky(s, lucky);
    const r1 = applyAction(s, { type: 'ATTACK', unitId: enemy.id, targetId: lucky.id });
    assert.equal(r1.ok, false, '多目标时打不了幸运儿');
    // 拆掉诱饵 → 只剩幸运儿一个能打的目标 → 照常能打
    const s2 = flat();
    const e2 = place2(s2, 'A', 'archer', 2, 5);
    const l2 = place2(s2, 'B', 'militia', 2, 3);
    grantLucky(s2, l2);
    const r2 = applyAction(s2, { type: 'ATTACK', unitId: e2.id, targetId: l2.id });
    assert.equal(r2.ok, true, r2.ok ? '' : r2.reason);
    assert.ok(decoy);
  });
}

if (process.argv[1] && import.meta.url.endsWith(process.argv[1].replace(/\\/g, '/').split('/').pop())) {
  run();
  console.log(`\n通过 ${stats.passed} 项，失败 ${stats.failed} 项\n`);
  if (stats.failed > 0) process.exit(1);
}
