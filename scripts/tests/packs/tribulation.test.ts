// @ts-nocheck
/**
 * 收容物 · 能力型 · 「渡劫者」（R4 / E 步 S5，2026-12-25）的规则用例。
 *
 * 只钉规则、不钉数值和文案：
 *   · 开了收容包：能力「渡劫者」在表里，信息深度 201；「引雷」状态在表里（noDecay，深度 201）；
 *   · 受名字含「雷」/「电」的来源伤害：护盾之后剩下的**降到 1**，并回 10 血、清空引雷；
 *     不是雷/电的来源照常掉血、也不清引雷；
 *   · 回合开始叠 1 层引雷；自己回合结束按层数 n 结算：自己吃主伤害（物理吃甲）、
 *     半径 n 内**所有单位不分阵营**各吃一份，半径外的人不挨；被雷/电伤了就清空引雷；
 *   · 进场纯随机挑非建筑单位；从外部纳入（螺旋路/资料卷同一条路）能把它带进场。
 *
 * 单独跑：`node --experimental-strip-types scripts/tests/packs/tribulation.test.ts`
 */
import { test, assert, stats, fresh, place2 } from '../support.ts';
import { applyAction, abilityApi } from '../../../src/core/rules.ts';
import { abilityById } from '../../../src/core/ability-registry.ts';
import { STATUS_REGISTRY } from '../../../src/core/statuses.ts';
import { unfieldedContainmentOf } from '../../../src/core/containment/spiral-road/index.ts';
import {
  TRIBULATION_ABILITY,
  TRIBULATION_ABILITY_DEF,
  TRIBULATION_DEPTH,
  TRIBULATION_STATUS,
  TRIBULATION_STATUS_DEF,
  grantTribulation,
  hasTribulation,
  placeTribulation,
  isThunderSource,
  thunderStacksOf,
  clearThunderStacks,
} from '../../../src/core/containment/tribulation/index.ts';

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

const hashPick = (s, salt, n) => Math.abs(Math.imul((s.seed ^ salt) | 0, 2654435761)) % Math.max(1, n);

export function run() {
  console.log('\n收容 · 渡劫者（能力型收容物）');

  test('收容包里注册了能力「渡劫者」（深度 201）与状态「引雷」（不衰减、深度 201）', () => {
    assert.ok(abilityById(TRIBULATION_ABILITY), '能力表里查得到 tribulation');
    assert.equal(abilityById(TRIBULATION_ABILITY)?.infoDepth, TRIBULATION_DEPTH);
    assert.equal(TRIBULATION_ABILITY_DEF.infoDepth, 201);
    assert.ok(STATUS_REGISTRY[TRIBULATION_STATUS], '状态表里查得到引雷');
    assert.equal(TRIBULATION_STATUS_DEF.noDecay, true, '引雷不随回合递减');
    assert.equal(STATUS_REGISTRY[TRIBULATION_STATUS].traits?.['containment:infoDepth'], TRIBULATION_DEPTH);
  });

  test('雷/电来源判定：名字里含「雷」或「电」就算；没有名字不算', () => {
    assert.equal(isThunderSource('掌心雷'), true);
    assert.equal(isThunderSource('五雷正法'), true);
    assert.equal(isThunderSource('电磁脉冲炮'), true);
    assert.equal(isThunderSource('普通攻击'), false);
    assert.equal(isThunderSource(undefined), false);
    assert.equal(isThunderSource(''), false);
  });

  test('受雷/电来源伤害：护盾之后剩下的降到 1 点，并回复 10 点生命', () => {
    const s = flat();
    const a = place2(s, 'A', 'militia', 5, 5);
    a.extraAbilities = [TRIBULATION_ABILITY];
    a.hp = 10;
    abilityApi.hurt(s, a, 20, { sourceName: '掌心雷' });
    // 降到 1 点伤害 → 10-1=9，再回 10 → 封顶 19
    assert.equal(a.hp, 19, '降到 1 后回 10（10-1+10=19）');
  });

  test('回血不看兵种能不能被治疗：机械兵种吃雷也会回 10 点', () => {
    const s = flat();
    // 找一个不可治疗的兵（很多机械是 healable:false；这里直接把民兵标成不可治疗）
    s.unitTypes = { ...s.unitTypes, militia: { ...s.unitTypes.militia, healable: false } };
    const a = place2(s, 'A', 'militia', 5, 5);
    a.extraAbilities = [TRIBULATION_ABILITY];
    a.hp = 10;
    abilityApi.hurt(s, a, 20, { sourceName: '掌心雷' });
    assert.equal(a.hp, 19, '不可治疗的兵也照回 10（降到 1 后 10-1+10=19）');
  });

  test('不是雷/电的来源：照常掉血，也不会清掉引雷', () => {
    const s = flat();
    const a = place2(s, 'A', 'militia', 5, 5);
    a.extraAbilities = [TRIBULATION_ABILITY];
    a.hp = 28;
    a.status = { [TRIBULATION_STATUS]: 3 };
    abilityApi.hurt(s, a, 20, { sourceName: '普通攻击' });
    assert.equal(a.hp, 8, '非雷/电来源照常掉 20 点');
    assert.equal(thunderStacksOf(a), 3, '引雷没被清');
  });

  test('被雷/电来源实际造成伤害后：清空引雷（清光层数）', () => {
    const s = flat();
    const a = place2(s, 'A', 'militia', 5, 5);
    a.extraAbilities = [TRIBULATION_ABILITY];
    a.hp = 10;
    a.status = { [TRIBULATION_STATUS]: 3 };
    abilityApi.hurt(s, a, 20, { sourceName: '五雷正法' });
    assert.equal(thunderStacksOf(a), 0, '引雷被清空');
    assert.equal(a.status?.[TRIBULATION_STATUS], undefined);
  });

  test('回合开始叠 1 层引雷；自己回合结束时按层数结算：自己吃主伤害、半径内所有单位（不分阵营）各吃一份', () => {
    const s = flat();
    // 血拉厚一点：引雷爆发自己那一份会被渡劫者「降到 1 + 回 10」（它就含「雷」），
    // 所以自己那份净变化反而是回血；旁边的人吃全额 10×n²。
    const a = place2(s, 'A', 'militia', 5, 5); a.maxHpBonus = 60; a.hp = 88;
    const foe = place2(s, 'B', 'militia', 6, 5); foe.maxHpBonus = 60; foe.hp = 88; // 距离 1（敌方）
    const ally = place2(s, 'A', 'militia', 6, 6); ally.maxHpBonus = 60; ally.hp = 88; // 距离 2（友方）
    const far = place2(s, 'B', 'militia', 12, 12); far.maxHpBonus = 60; far.hp = 88;
    a.extraAbilities = [TRIBULATION_ABILITY];
    a.status = { [TRIBULATION_STATUS]: 1 };
    // A（先手）回合 → A 结束：a 的回合末结算（层数 1）→ 自己那份降到 1 点，再回 10；同时引雷被清空
    let cur = applyAction(s, { type: 'END_TURN' }).state;
    assert.equal(thunderStacksOf(cur.units.find((u) => u.id === a.id)), 0, '引雷爆发伤到自己也清空引雷（不是特例）');
    // B 结束 → A 开始：a 的回合开始 +1 层（0 → 1）
    cur = applyAction(cur, { type: 'END_TURN' }).state;
    const aAfterStart = cur.units.find((u) => u.id === a.id);
    assert.equal(thunderStacksOf(aAfterStart), 1, '回合开始叠 1 层（0→1）');
    const before = {
      foe: cur.units.find((u) => u.id === foe.id).hp,
      ally: cur.units.find((u) => u.id === ally.id).hp,
      far: cur.units.find((u) => u.id === far.id).hp,
    };
    // A 结束 → a 的回合末结算（n=1 → 半径 1：自己 + foe）
    cur = applyAction(cur, { type: 'END_TURN' }).state;
    assert.ok(cur.units.find((u) => u.id === foe.id).hp < before.foe, '半径内的敌人挨溅射（满额 10×n²）');
    assert.equal(cur.units.find((u) => u.id === ally.id).hp, before.ally, '半径 1 够不着距离 2 的友军');
    assert.equal(cur.units.find((u) => u.id === far.id).hp, before.far, '半径外的单位不挨');
  });

  test('回合结束结算：半径 1 只够得着紧邻的，够不着斜对角（距离 2）', () => {
    const s = flat();
    const a = place2(s, 'A', 'militia', 5, 5); a.maxHpBonus = 60; a.hp = 88;
    const near = place2(s, 'B', 'militia', 6, 5); near.maxHpBonus = 60; near.hp = 88;
    const diag = place2(s, 'B', 'militia', 6, 6); diag.maxHpBonus = 60; diag.hp = 88;
    a.extraAbilities = [TRIBULATION_ABILITY];
    a.status = { [TRIBULATION_STATUS]: 1 };
    const nearBefore = near.hp;
    const diagBefore = diag.hp;
    // A 先手：A 结束 → a 自己的回合末结算（层数 1 → 半径 1）
    const cur = applyAction(s, { type: 'END_TURN' }).state;
    assert.ok(cur.units.find((u) => u.id === near.id).hp < nearBefore, '紧邻的（距离 1）挨打');
    assert.equal(cur.units.find((u) => u.id === diag.id).hp, diagBefore, '斜对角（距离 2）够不着');
  });

  test('引雷爆发就是「引雷」这个来源：伤到渡劫者自己 → 降到 1 点并回 10 点血（不需要排除自己）', () => {
    const s = flat();
    const a = place2(s, 'A', 'militia', 5, 5);
    a.extraAbilities = [TRIBULATION_ABILITY];
    a.hp = 20;
    a.status = { [TRIBULATION_STATUS]: 3 }; // 3 层 → 90 点（吃甲后 83）：若照原样会直接打死
    const cur = applyAction(s, { type: 'END_TURN' }).state; // A 先手 → A 结束 → a 的回合末结算
    const after = cur.units.find((u) => u.id === a.id);
    assert.ok(after, 'a 还活着（90 点的伤害被降到 1 点，没被打死）');
    // 20 - 1（剩 1 点伤害）+ 10（回血）= 29，再封顶到 28
    assert.equal(after.hp, 28, '降到 1 点后回 10，血回到上限');
    // 伤到自己后引雷被清空（这一轮结束时的层数归零 → 下一个回合开始叠的 1 层是新的）
    // 这里场上只剩 a 一家：A 回合结束连着 A 的下个回合开始，所以看到的是「又叠上的 1 层」而不是旧层数
    assert.equal(thunderStacksOf(after), 1, '旧层数被清空，只剩下一回合新叠的 1 层（不是原来的 3）');
  });

  test('回合结束结算：半径 n 内**不分阵营**的所有单位各吃一份（2 层 → 距离 2 的友军也挨）', () => {
    const s = flat();
    const a = place2(s, 'A', 'militia', 5, 5); a.maxHpBonus = 60; a.hp = 88;
    const ally = place2(s, 'A', 'militia', 6, 6); ally.maxHpBonus = 60; ally.hp = 88; // 距离 2 的友军
    const far = place2(s, 'B', 'militia', 12, 12); far.maxHpBonus = 60; far.hp = 88;
    a.extraAbilities = [TRIBULATION_ABILITY];
    a.status = { [TRIBULATION_STATUS]: 2 }; // 2 层 → 半径 2
    const allyBefore = ally.hp;
    const farBefore = far.hp;
    const cur = applyAction(s, { type: 'END_TURN' }).state; // A 先手 → A 结束 → 结算（n=2）
    assert.ok(cur.units.find((u) => u.id === ally.id).hp < allyBefore, '半径 2 够得着友军 → 友军也挨');
    assert.equal(cur.units.find((u) => u.id === far.id).hp, farBefore, '半径外的单位不挨');
  });

  test('进场：纯随机挑一个非建筑单位（不排除已带能力的）', () => {
    const s = flat();
    s.unitTypes = { ...s.unitTypes, city: { ...s.unitTypes.city } };
    const a = place2(s, 'A', 'militia', 1, 1);
    const b = place2(s, 'B', 'militia', 3, 3);
    const c = place2(s, 'A', 'militia', 5, 1);
    assert.ok(placeTribulation(s, hashPick), '有可挂的单位就能放下');
    const holders = s.units.filter(hasTribulation);
    assert.equal(holders.length, 1, '恰好挂给一个单位');
    assert.ok(a && b && c);
  });

  test('从外部带进这一局（螺旋路/资料卷/常态召唤同一条路）：能力挂到某个单位身上，之后不再是未进场候选', () => {
    const s = flat();
    const a = place2(s, 'A', 'militia', 1, 1);
    const b = place2(s, 'B', 'militia', 3, 3);
    assert.ok(unfieldedContainmentOf(s).some((c) => c.id === TRIBULATION_ABILITY), '进场前它在未进场候选里');
    const ok = abilityApi.releaseIntoMatch(s, 'ability', TRIBULATION_ABILITY, { by: 'A' });
    assert.equal(ok, true, '外部纳入成功');
    assert.equal(s.units.filter(hasTribulation).length, 1, '挂到了一个单位身上');
    assert.equal(unfieldedContainmentOf(s).some((c) => c.id === TRIBULATION_ABILITY), false, '进场后不再是未进场');
    assert.ok(a && b);
  });

  test('关包不变：没开收容包时没有单位会带渡劫者（规则不生效）', () => {
    const s = flat([]);
    place2(s, 'A', 'militia', 1, 1);
    place2(s, 'B', 'militia', 3, 3);
    assert.equal(s.units.filter(hasTribulation).length, 0);
  });

  test('清引雷：清空后层数为 0；渡劫者能力在身份上认 extraAbilities', () => {
    const s = flat();
    const a = place2(s, 'A', 'militia', 2, 2);
    assert.equal(hasTribulation(a), false);
    grantTribulation(s, a);
    assert.equal(hasTribulation(a), true);
    a.status = { [TRIBULATION_STATUS]: 2 };
    assert.equal(thunderStacksOf(a), 2);
    clearThunderStacks(a);
    assert.equal(thunderStacksOf(a), 0);
  });
}

if (process.argv[1] && import.meta.url.endsWith(process.argv[1].replace(/\\/g, '/').split('/').pop())) {
  run();
  console.log(`\n通过 ${stats.passed} 项，失败 ${stats.failed} 项\n`);
  if (stats.failed > 0) process.exit(1);
}
