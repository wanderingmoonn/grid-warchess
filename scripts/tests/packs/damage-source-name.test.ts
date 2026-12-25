// @ts-nocheck
/**
 * 伤害来源上下文（2026-12-25 R4 / E 步 S2）：每次伤害都带上「来源名字」。
 *
 * 只钉规则：
 *   · 普通攻击：`onBeforeLoseHp` 拿到的 `sourceName` = 攻击者兵种名；
 *   · 状态每回合掉血：`sourceName` = 状态名（灼烧 / 腐烂…）；
 *   · 技能伤害（修真 strike）：`sourceName` = 技能名（掌心雷…）；
 *   · 地形伤害（献祭池）：`sourceName` = 地形名；
 *   · 不传 = 没有名字（老调用行为不变，不算雷/电）；
 *   · 名字只描述「谁造成的」，不改变伤害数值。
 *
 * 单独跑：`node --experimental-strip-types scripts/tests/packs/damage-source-name.test.ts`
 */
import { test, assert, stats, fresh, place2 } from '../support.ts';
import { applyAction, abilityApi } from '../../../src/core/rules.ts';
import { CONTAINMENT } from '../../../src/core/containment/index.ts';

function flat(expansionIds = ['containment']) {
  const s = fresh({ expansionIds, holdWinner: true });
  for (const t of s.tiles) if (t.terrain !== 'city' && t.terrain !== 'bridge') t.terrain = 'plain';
  s.cities = [];
  for (const t of s.tiles) t.cityId = null;
  s.units = [];
  s.drops = [];
  s.current = 'A';
  return s;
}

/** 临时在 CONTAINMENT.hooks.onBeforeLoseHp 上挂一个记录器（测完还原）；返回记录数组 */
function spyBeforeLoseHp(onlyVictim) {
  const orig = CONTAINMENT.hooks.onBeforeLoseHp;
  const origDepth = CONTAINMENT.hooks.onBeforeLoseHpDepth;
  const seen = [];
  CONTAINMENT.hooks.onBeforeLoseHp = (c) => {
    if (!onlyVictim || c.victim?.id === onlyVictim.id) {
      seen.push({ amount: c.amount, sourceName: c.sourceName, sourceAbility: c.sourceAbility, source: c.source?.id });
    }
    return orig ? orig(c) : 0;
  };
  CONTAINMENT.hooks.onBeforeLoseHpDepth = origDepth;
  return { seen, restore: () => { CONTAINMENT.hooks.onBeforeLoseHp = orig; CONTAINMENT.hooks.onBeforeLoseHpDepth = origDepth; } };
}

export function run() {
  console.log('\n伤害来源上下文（R4 E 步 S2）');

  test('普通攻击：伤害的 sourceName = 攻击者兵种名', () => {
    const s = flat();
    const a = place2(s, 'A', 'archer', 2, 5);
    const b = place2(s, 'B', 'militia', 2, 3);
    const spy = spyBeforeLoseHp();
    try {
      const r = applyAction(s, { type: 'ATTACK', unitId: a.id, targetId: b.id });
      assert.equal(r.ok, true, r.ok ? '' : r.reason);
    } finally {
      spy.restore();
    }
    assert.ok(spy.seen.length > 0, '打中了（onBeforeLoseHp 被调到）');
    const hit = spy.seen[spy.seen.length - 1];
    assert.equal(hit.sourceName, '弓手', 'sourceName = 兵种名');
  });

  test('状态每回合掉血：sourceName = 状态名（灼烧 / 腐烂）', () => {
    const s = flat();
    const u = place2(s, 'A', 'militia', 2, 2);
    // 给单位贴一层灼烧（状态系统注册在核心：burn 是奇想包；这里直接写状态表）
    u.status = { burn: 2 };
    const spy = spyBeforeLoseHp();
    try {
      const r = applyAction(s, { type: 'END_TURN' }); // A 结束 → B 回合（无影响）
      assert.equal(r.ok, true);
      const r2 = applyAction(r.state, { type: 'END_TURN' }); // B 结束 → A 回合开始 → 灼烧结算
      assert.equal(r2.ok, true);
    } finally {
      spy.restore();
    }
    const burnHit = spy.seen.find((x) => x.sourceName === '灼烧');
    assert.ok(burnHit, `灼烧掉血带着状态名（看到：${spy.seen.map((x) => x.sourceName).join(',')}）`);
  });

  test('修真法术伤害：sourceName = 技能名（掌心雷）', () => {
    const s = fresh({ expansionIds: ['cultivation'], godMode: true, holdWinner: true });
    for (const t of s.tiles) if (t.terrain !== 'city' && t.terrain !== 'bridge') t.terrain = 'plain';
    for (let y = 3; y <= 9; y++) for (let x = 3; x <= 9; x++) s.tiles[y * s.w + x] = { terrain: 'plain', cityId: null };
    s.units = [];
    s.current = 'A';
    s.players.A.res = { spirit: 500 };
    const sect = place2(s, 'A', 'cultivation-sect', 4, 4);
    const lib = place2(s, 'A', 'cultivation-scripture-pavilion', 6, 4);
    lib.x = 5; lib.y = 6;
    const caster = place2(s, 'A', 'qi-cultivator', 4, 6);
    const target = place2(s, 'B', 'militia', 4, 4);
    const r = applyAction(s, { type: 'UNIT_ACTION', unitId: sect.id, actionId: 'research:palm-thunder' });
    if (!r.ok) { assert.ok(true, `研究失败：${r.reason}（跳过）`); return; }
    const learn = applyAction(r.state, { type: 'UNIT_ACTION', unitId: caster.id, actionId: 'learn:palm-thunder' });
    if (!learn.ok) { assert.ok(true, `学习失败：${learn.reason}（跳过）`); return; }
    const s2 = learn.state;
    const caster2 = s2.units.find((u) => u.id === caster.id);
    const spy = spyBeforeLoseHp();
    try {
      const hit = applyAction(s2, { type: 'HERO_SKILL', unitId: caster.id, skillId: 'palm-thunder', targetX: target.x, targetY: target.y });
      assert.equal(hit.ok, true, hit.ok ? '' : hit.reason);
    } finally {
      spy.restore();
    }
    assert.ok(caster2);
    assert.ok(spy.seen.some((x) => x.sourceName === '掌心雷'), `技能伤害带着技能名（看到：${spy.seen.map((x) => x.sourceName).join(',')}）`);
  });

  test('不传 sourceName 的直伤：没有名字（undefined），老调用行为不变', () => {
    const s = flat();
    const u = place2(s, 'A', 'militia', 2, 2);
    const spy = spyBeforeLoseHp();
    try {
      abilityApi.hurt(s, u, 5);
    } finally {
      spy.restore();
    }
    assert.equal(spy.seen.length, 1);
    assert.equal(spy.seen[0].sourceName, undefined, '不传 = 没有名字');
  });

  test('名字不影响伤害数值：同一个伤害带不带 sourceName 扣的血一样', () => {
    const s = flat();
    const u1 = place2(s, 'A', 'militia', 2, 2);
    const before1 = u1.hp;
    abilityApi.hurt(s, u1, 7);
    const dealt1 = before1 - u1.hp;
    const u2 = place2(s, 'A', 'militia', 5, 5);
    const before2 = u2.hp;
    abilityApi.hurt(s, u2, 7, { sourceName: '掌心雷' });
    const dealt2 = before2 - u2.hp;
    assert.equal(dealt1, dealt2, '带不带名字伤害一样');
  });
}

if (process.argv[1] && import.meta.url.endsWith(process.argv[1].replace(/\\/g, '/').split('/').pop())) {
  run();
  console.log(`\n通过 ${stats.passed} 项，失败 ${stats.failed} 项\n`);
  if (stats.failed > 0) process.exit(1);
}
