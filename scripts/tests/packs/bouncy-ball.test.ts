/**
 * 收容物「弹力球」规则用例。
 *
 * 口径：
 *   · 坚不可摧（102）：完全不掉血（全吞伤害）；法棍 101 也压不过；
 *   · 神速（99）：移动力 10 格、全地形消耗 1；
 *   · 异常弹性（99）：撞单位/城市 → 速度²物理伤害 + 速度翻倍（每回合最多 3 次）+ 镜面反射；
 *   · 可拾取（无深度）：任何阵营的相邻单位都能拾取。
 *   · 独立席位 `@bouncy-ball` + 单兵 AI。
 */
import { applyAction, abilityApi, refreshMemory, movePower } from '../../../src/core/rules.ts';
import { tileAtOn } from '../../../src/core/query.ts';
import { unitAiProfileOf } from '../../../src/core/unit-ai.ts';
import {
  BOUNCY_BALL,
  BOUNCY_BALL_UNIT,
  BOUNCY_BALL_SEAT_KEY,
  BOUNCY_BALL_BASE_SPEED,
  BOUNCY_BALL_MOVE,
  BOUNCY_BALL_MAX_BOUNCE_DOUBLE,
  BOUNCY_INDESTRUCTIBLE_ABILITY,
  BOUNCY_INDESTRUCTIBLE_DEPTH,
  BOUNCY_SWIFT_ABILITY,
  BOUNCY_ELASTIC_ABILITY,
  BOUNCY_PICKABLE_ABILITY,
  BOUNCY_SPEED_KEY,
  BOUNCY_DIR_KEY,
  BOUNCY_DOUBLED_KEY,
} from '../../../src/core/containment/bouncy-ball/index.ts';
import {
  onBouncyBallStep,
  bouncyUnitActions,
  bouncyOnUnitAction,
  settleBouncyBallDropsOnTurnStart,
  ballSpeedOf,
  ballDirOf,
} from '../../../src/core/containment/bouncy-ball/index.ts';
import { test, assert, stats, fresh, place2 } from '../support.ts';
import { abilityById } from '../../../src/core/ability-registry.ts';
import { addItem } from '../../../src/core/items.ts';

/** 平坦地球：没有城/桥/单位，便于放东西 */
function flat() {
  const s = fresh({ expansionIds: ['containment'], holdWinner: true });
  for (const t of s.tiles) if (t.terrain !== 'city' && t.terrain !== 'bridge') t.terrain = 'plain';
  s.cities = [];
  for (const t of s.tiles) t.cityId = null;
  s.units = [];
  s.drops = [];
  s.current = 'A';
  refreshMemory(s);
  return s;
}

export function run() {
  console.log('\n收容 · 弹力球（物品/单位双形态）');

/** 在 (x,y) 放一颗球（带方向/速度） */
function placeBall(s: ReturnType<typeof flat>, x: number, y: number, dir: [number, number] = [1, 0]) {
  const b = place2(s, 'A', BOUNCY_BALL_UNIT, x, y);
  b.custom = { ...(b.custom ?? {}), [BOUNCY_SPEED_KEY]: BOUNCY_BALL_BASE_SPEED, [BOUNCY_DIR_KEY]: dir, [BOUNCY_DOUBLED_KEY]: 0 };
  return b;
}

test('弹力球：兵种与物品都已进本局、物品是双形态（放出来是单位）', () => {
  const s = flat();
  assert.ok(s.unitTypes[BOUNCY_BALL_UNIT], '兵种 bouncy-ball 在');
  assert.ok(s.itemTable?.[BOUNCY_BALL], '物品 bouncy-ball 在');
  assert.equal(s.itemTable?.[BOUNCY_BALL]?.unitForm?.type, BOUNCY_BALL_UNIT, 'unitForm 指向兵种');
  assert.equal(s.itemTable?.[BOUNCY_BALL]?.unitForm?.onRelease, 'unit', '放出来是单位');
});

test('弹力球：独立席位 + 单兵 AI（seat + aiProfile）', () => {
  const s = flat();
  const def = s.unitTypes[BOUNCY_BALL_UNIT]!;
  assert.equal(def.seat?.key, BOUNCY_BALL_SEAT_KEY, '席位 key = @bouncy-ball');
  assert.equal(def.aiProfile, 'bouncy-ball', '单兵 AI profile');
  assert.equal(def.aiAutonomy, 1, '自主分 1');
  assert.equal(movePower(s, placeBall(s, 10, 10)), BOUNCY_BALL_MOVE, '移动力 10 格');
});

test('四条能力都在、深度对（坚不可摧 102 / 神速 99 / 异常弹性 99 / 可拾取无深度）', () => {
  const s = flat();
  const def = s.unitTypes[BOUNCY_BALL_UNIT]!;
  for (const id of [BOUNCY_INDESTRUCTIBLE_ABILITY, BOUNCY_SWIFT_ABILITY, BOUNCY_ELASTIC_ABILITY, BOUNCY_PICKABLE_ABILITY]) {
    assert.ok(def.abilities?.includes(id), `兵种带能力 ${id}`);
  }
  assert.equal(abilityById(BOUNCY_INDESTRUCTIBLE_ABILITY)?.infoDepth, BOUNCY_INDESTRUCTIBLE_DEPTH, '坚不可摧 102');
  assert.equal(abilityById(BOUNCY_SWIFT_ABILITY)?.infoDepth, 99, '神速 99');
  assert.equal(abilityById(BOUNCY_ELASTIC_ABILITY)?.infoDepth, 99, '异常弹性 99');
  assert.equal(abilityById(BOUNCY_PICKABLE_ABILITY)?.infoDepth ?? 0, 0, '可拾取无深度');
});

test('坚不可摧：球完全不掉血（普通攻击 / 物理伤害都打不动）', () => {
  const s = flat();
  const ball = placeBall(s, 10, 10);
  const before = ball.hp;
  abilityApi.hurt(s, ball, 25, { source: undefined });
  assert.equal(ball.hp, before, 'hurt 不掉血（absorbDamage 全吞）');
  const r = abilityApi.hurtPhysical(s, ball, 30);
  assert.equal(r, 30, 'hurtPhysical 返回「造成的伤害值」（30−0 甲），但...');
  assert.equal(ball.hp, before, 'hp 未变（absorbDamage 全吞）');
  /* 普通兵照常掉血（没坚不可摧） */
  const u = place2(s, 'A', 'militia', 10, 12);
  const hp0 = u.hp;
  abilityApi.hurt(s, u, 5);
  assert.equal(u.hp, hp0 - 5, '普通兵照常掉血');
});

test('神速：移动力 10 格 + 全地形消耗 1（森林也 1）', () => {
  const s = flat();
  const ball = placeBall(s, 10, 10);
  assert.equal(movePower(s, ball), 10, '移动力 10');
  /* 把前面一格改成森林，走一步只花 1 移动力（原地 moveSpent 0） */
  const t = tileAtOn(s, 'earth', 11, 10)!;
  t.terrain = 'forest';
  const r = applyAction(s, { type: 'MOVE', unitId: ball.id, x: 11, y: 10 });
  assert.ok(r.ok, '能走到森林');
  if (r.ok) {
    const b2 = r.state.units.find((x) => x.id === ball.id)!;
    assert.equal(b2.moveSpent ?? 0, 1, '森林只花 1 移动力');
  }
});

test('异常弹性：撞到单位 → 速度² 物理伤害 + 速度翻倍 + 镜面反射', () => {
  const s = flat();
  const ball = placeBall(s, 10, 10, [1, 0]);
  const target = place2(s, 'B', 'militia', 11, 10);
  const hp0 = target.hp;
  onBouncyBallStep({ state: s, unit: ball, toX: 11, toY: 10, fromX: 10, fromY: 10, api: abilityApi });
  /* 速度 2 → 伤害 4（走护甲：民兵护甲 2 → 至少掉血；够不到 0） */
  assert.ok(target.hp < hp0, '撞单位造成伤害（掉血了）');
  assert.equal(ballSpeedOf(ball), 4, '速度 2 → 翻倍 4');
  /* 球停在撞击前那一格（10,10） */
  assert.equal(ball.x, 10, '球停在撞击前（x）');
  assert.equal(ball.y, 10, '球停在撞击前（y）');
  /* 反射方向不是原方向 */
  const d = ballDirOf(ball);
  assert.ok(!(d[0] === 1 && d[1] === 0), '方向被反射（不再是原方向）');
});

test('异常弹性：每回合最多翻倍 3 次；4 次以后不再翻倍', () => {
  const s = flat();
  const ball = placeBall(s, 10, 10, [1, 0]);
  /* 连撞 4 次（每次把速度翻倍计数当作 0/1/2/3） */
  for (let i = 0; i < 4; i += 1) {
    const tgt = place2(s, 'B', 'militia', 11, 10);
    tgt.hp = 99999;
    onBouncyBallStep({ state: s, unit: ball, toX: 11, toY: 10, fromX: 10, fromY: 10, api: abilityApi });
  }
  assert.equal(ballSpeedOf(ball), 2 * (2 ** BOUNCY_BALL_MAX_BOUNCE_DOUBLE), '最多翻倍 3 次：2→4→8→16，第 4 次不翻');
});

test('异常弹性：撞到城市 → 速度² 伤害城市 + 速度翻倍 + 反射', () => {
  const s = flat();
  const city = { id: 'c1', owner: 'B', x: 8, y: 8, size: 2, hp: 50, era: 1, name: '测试城' } as never;
  s.cities.push(city);
  for (const [dx, dy] of [[0, 0], [1, 0], [0, 1], [1, 1]]) {
    const t = tileAtOn(s, 'earth', 8 + dx, 8 + dy)!;
    t.terrain = 'city';
    t.cityId = 'c1';
  }
  const ball = placeBall(s, 6, 8, [1, 0]);
  onBouncyBallStep({ state: s, unit: ball, toX: 8, toY: 8, fromX: 6, fromY: 8, api: abilityApi });
  assert.equal((s.cities[0] as { hp: number }).hp, 46, '城市 50 → 46（速度² = 4）');
  assert.equal(ballSpeedOf(ball), 4, '速度翻倍 4');
  assert.ok(!(ballDirOf(ball)[0] === 1 && ballDirOf(ball)[1] === 0), '反射（不再朝原方向）');
});

test('水不挡弹力球：能走过水格（不撞、不反弹）', () => {
  const s = flat();
  const t = tileAtOn(s, 'earth', 11, 10)!;
  t.terrain = 'water';
  const ball = placeBall(s, 10, 10);
  const r = applyAction(s, { type: 'MOVE', unitId: ball.id, x: 11, y: 10 });
  assert.ok(r.ok, '能走进水格（不被挡）');
  if (r.ok) {
    const b2 = r.state.units.find((x) => x.id === ball.id)!;
    assert.equal(b2.x, 11, '走到了水格');
  }
});

test('可拾取：相邻的任何阵营单位都可以拾取（不同阵营也行）', () => {
  const s = flat();
  const ball = placeBall(s, 10, 10);
  const enemy = place2(s, 'B', 'militia', 10, 11);
  assert.equal(enemy.owner, 'B', '另一个阵营');
  const actions = bouncyUnitActions({ state: s, unit: enemy, viewer: 'B' });
  assert.ok(actions.some((a) => a.id === `bouncy:pickup:${ball.id}`), '相邻的敌方单位也看到「拾取」按钮');
  const r = bouncyOnUnitAction({ state: s, unit: enemy, actionId: `bouncy:pickup:${ball.id}`, api: { addItem: (ss, u, id) => addItem(ss, u, id) } });
  assert.equal(r, null, '拾取成功');
  assert.equal(s.units.some((u) => u.id === ball.id), false, '球单位没了');
  assert.ok((enemy.items ?? []).some((it) => it.id === BOUNCY_BALL), '物品进了拾取者背包');
});

test('神速：移动力没消耗完 moved 不置 true（核心 afterMove 钩子）', () => {
  const s = flat();
  const ball = placeBall(s, 10, 10);
  const r = applyAction(s, { type: 'MOVE', unitId: ball.id, x: 11, y: 10 });
  assert.ok(r.ok, '走了一步');
  if (r.ok) {
    const b2 = r.state.units.find((x) => x.id === ball.id)!;
    assert.equal(b2.moved, false, '还剩移动力 → moved 被改回 false');
    assert.equal(b2.moveSpent ?? 0, 1, '只花了 1 点移动力');
  }
});

test('落地 / 放出来：没指定方向就随机一个（onUnitSpawned 初始化方向）', () => {
  const s = flat();
  const ball = place2(s, 'A', BOUNCY_BALL_UNIT, 10, 10);
  /* 触发一次出场钩子（走一步就会 fireUnitSpawnedForNew） */
  const r = applyAction(s, { type: 'MOVE', unitId: ball.id, x: 11, y: 10 });
  assert.ok(r.ok, '走一步');
  if (r.ok) {
    const b2 = r.state.units.find((x) => x.id === ball.id)!;
    const d = b2.custom?.[BOUNCY_DIR_KEY];
    assert.ok(Array.isArray(d) && (d[0] !== 0 || d[1] !== 0), '随机出了方向');
  }
});

test('物品落在地上 → 变成弹力球单位（独立席位 + 随机方向），drop 被消费掉', () => {
  const s = flat();
  s.drops = s.drops ?? [];
  s.drops.push({ x: 8, y: 8, fromType: `item:${BOUNCY_BALL}` });
  assert.equal(s.units.length, 0, '开始没有单位');
  const made = settleBouncyBallDropsOnTurnStart(s, abilityApi as never);
  assert.equal(made, 1, '生成了一颗球单位');
  assert.equal(s.units.length, 1, '场上多了一颗球');
  assert.equal(s.units[0]!.type, BOUNCY_BALL_UNIT, '兵种是 bouncy-ball');
  assert.equal(s.units[0]!.owner, BOUNCY_BALL_SEAT_KEY, '独立席位 @bouncy-ball');
  assert.equal((s.drops ?? []).length, 0, 'drop 被消费掉');
  const d = s.units[0]!.custom?.[BOUNCY_DIR_KEY];
  assert.ok(Array.isArray(d) && (d[0] !== 0 || d[1] !== 0), '随机方向');
});

test('单兵 AI：只出 MOVE（朝方向走一步），不出 ATTACK', () => {
  const s = flat();
  const ball = placeBall(s, 10, 10, [1, 0]);
  assert.ok(unitAiProfileOf('bouncy-ball'), 'AI profile 注册了');
  const r = unitAiProfileOf('bouncy-ball')!.handler({
    state: s, unit: ball, def: s.unitTypes[BOUNCY_BALL_UNIT]!, api: abilityApi as never,
    candidates: [], rejected: new Set(), foes: [], allies: [], visible: new Set(),
  });
  const acts = r.claim?.actions ?? [];
  assert.ok(acts.length > 0, '有动作');
  for (const a of acts) assert.equal(a.type, 'MOVE', '只出 MOVE');
});
}

if (process.argv[1] && import.meta.url.endsWith((process.argv[1].replace(/\\/g, '/').split('/').pop() ?? ''))) {
  run();
  console.log(`\n通过 ${stats.passed} 项，失败 ${stats.failed} 项\n`);
  if (stats.failed > 0) process.exit(1);
}
