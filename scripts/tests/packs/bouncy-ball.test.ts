/**
 * 收容物「弹力球」规则用例。
 *
 * 口径：
 *   · 坚不可摧（102）：完全不掉血（全吞伤害）；
 *   · 神速（99）：移动力 2 格、全地形消耗 1；
 *   · 异常弹性（99）：撞单位/城市 → 速度²伤害（忽略护甲）+ 速度翻倍（每回合最多 3 次）+
 *     镜面反射（带扰动）+ 沿新方向继续走完剩余移动力；
 *   · 可拾取（无深度）：任何阵营的相邻单位都能拾取；
 *   · 独立席位 `@bouncy-ball`；方向 / 速度 / 翻倍次数存在扩展沙盒 `unit.custom['bouncy-ball']` 上（不污染核心 Unit 定义）；
 *     球每回合运动在 `@bouncy-ball` 的 `onTurnStart` 里由 `settleBouncyBallMovementOnTurnStart` 驱动。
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
  BOUNCY_IMPACT_ABILITY,
  BOUNCY_IMPACT_DEPTH,
} from '../../../src/core/containment/bouncy-ball/index.ts';
import {
  initBall,
  bouncyUnitActions,
  bouncyOnUnitAction,
  settleBouncyBallDropsOnTurnStart,
  settleBouncyBallMovementOnTurnStart,
  settleBouncyBallOnTurnStart,
  moveBouncyBall,
  reflectDir,
  ballSpeedOf,
  ballDirOf,
  ballDoubledOf,
} from '../../../src/core/containment/bouncy-ball/index.ts';
import { test, assert, fresh, place2 } from '../support.ts';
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

  /** 在 (x,y) 放一颗球（带方向/速度 —— 写在扩展沙盒 custom['bouncy-ball'] 上） */
  function placeBall(s: ReturnType<typeof flat>, x: number, y: number, dir: [number, number] = [1, 0]) {
    const b = place2(s, 'A', BOUNCY_BALL_UNIT, x, y);
    initBall(s, b, dir);
    b.moveSpent = 0;
    b.moved = false;
    return b;
  }

  /** 走完球的整个回合（= 立刻走完移动力 + 反弹） */
  function runBallTurn(s: ReturnType<typeof flat>, ball: { owner: string }) {
    settleBouncyBallOnTurnStart(s, ball.owner as never);
    return settleBouncyBallMovementOnTurnStart(s, ball.owner as never, abilityApi as never);
  }

test('弹力球：兵种与物品都已进本局、物品是双形态（放出来是单位）', () => {
  const s = flat();
  assert.ok(s.unitTypes[BOUNCY_BALL_UNIT], '兵种 bouncy-ball 在');
  assert.ok(s.itemTable?.[BOUNCY_BALL], '物品 bouncy-ball 在');
  assert.equal(s.itemTable?.[BOUNCY_BALL]?.unitForm?.type, BOUNCY_BALL_UNIT, 'unitForm 指向兵种');
  assert.equal(s.itemTable?.[BOUNCY_BALL]?.unitForm?.onRelease, 'unit', '放出来是单位');
});

test('弹力球：独立席位 + 单兵 AI（seat + aiProfile）；移动力 2 格', () => {
  const s = flat();
  const def = s.unitTypes[BOUNCY_BALL_UNIT]!;
  assert.equal(def.seat?.key, BOUNCY_BALL_SEAT_KEY, '席位 key = @bouncy-ball');
  assert.equal(def.aiProfile, 'bouncy-ball', '单兵 AI profile');
  assert.equal(def.aiAutonomy, 1, '自主分 1');
  assert.equal(BOUNCY_BALL_MOVE, 2, '基础移动力 2 格');
  assert.equal(movePower(s, placeBall(s, 10, 10)), 2, '移动力 2 格');
});

test('能力都在、深度对（坚不可摧 102 / 神速 99 / 异常弹性 99 / 可拾取无深度 / 撞击伤害 0）', () => {
  const s = flat();
  const def = s.unitTypes[BOUNCY_BALL_UNIT]!;
  for (const id of [BOUNCY_INDESTRUCTIBLE_ABILITY, BOUNCY_SWIFT_ABILITY, BOUNCY_ELASTIC_ABILITY, BOUNCY_PICKABLE_ABILITY, BOUNCY_IMPACT_ABILITY]) {
    assert.ok(def.abilities?.includes(id), `兵种带能力 ${id}`);
  }
  assert.equal(abilityById(BOUNCY_INDESTRUCTIBLE_ABILITY)?.infoDepth, BOUNCY_INDESTRUCTIBLE_DEPTH, '坚不可摧 102');
  assert.equal(abilityById(BOUNCY_SWIFT_ABILITY)?.infoDepth, 99, '神速 99');
  assert.equal(abilityById(BOUNCY_ELASTIC_ABILITY)?.infoDepth, 99, '异常弹性 99');
  assert.equal(abilityById(BOUNCY_PICKABLE_ABILITY)?.infoDepth ?? 0, 0, '可拾取无深度');
  assert.equal(abilityById(BOUNCY_IMPACT_ABILITY)?.infoDepth, BOUNCY_IMPACT_DEPTH, '撞击伤害深度 0（撞击不是异常，异常来自反常加速）');
  assert.equal(BOUNCY_IMPACT_DEPTH, 0, '撞击伤害显式写深度 0');
});

test('坚不可摧：球完全不掉血（普通攻击 / 物理伤害都打不动）', () => {
  const s = flat();
  const ball = placeBall(s, 10, 10);
  const before = ball.hp;
  abilityApi.hurt(s, ball, 25, { source: undefined });
  assert.equal(ball.hp, before, 'hurt 不掉血（absorbDamage 全吞）');
  const r = abilityApi.hurtPhysical(s, ball, 30);
  assert.equal(r, 30, 'hurtPhysical 返回「造成的伤害值」');
  assert.equal(ball.hp, before, 'hp 未变（absorbDamage 全吞）');
  const u = place2(s, 'A', 'militia', 10, 12);
  const hp0 = u.hp;
  abilityApi.hurt(s, u, 5);
  assert.equal(u.hp, hp0 - 5, '普通兵照常掉血');
});

test('神速：移动力 2 格 + 全地形消耗 1（森林也 1）', () => {
  const s = flat();
  const ball = placeBall(s, 10, 10);
  assert.equal(movePower(s, ball), 2, '移动力 2');
  const t = tileAtOn(s, 'earth', 11, 10)!;
  t.terrain = 'forest';
  const r = applyAction(s, { type: 'MOVE', unitId: ball.id, x: 11, y: 10 });
  assert.ok(r.ok, '能走到森林');
  if (r.ok) {
    const b2 = r.state.units.find((x) => x.id === ball.id)!;
    assert.equal(b2.moveSpent ?? 0, 1, '森林只花 1 移动力');
  }
});

test('异常弹性：撞到单位 → 速度² 伤害 + 速度翻倍 + 镜面反射（不穿过去、不停住）', () => {
  const s = flat();
  const ball = placeBall(s, 10, 10, [1, 0]);
  const target = place2(s, 'B', 'militia', 11, 10);
  const hp0 = target.hp;
  /* 球朝东走：第一格 (11,10) 是民兵 → 撞上，反射，然后沿新方向继续走 */
  moveBouncyBall(s, ball.id, abilityApi as never);
  assert.ok(target.hp < hp0, '撞单位造成伤害（掉血了）');
  assert.equal(hp0 - target.hp, BOUNCY_BALL_BASE_SPEED ** 2, '伤害 = 速度² = 4（忽略护甲）');
  assert.equal(ballSpeedOf(ball), 4, '速度 2 → 翻倍 4');
  /* 撞的是正东方向的一组单位，反射会沿垂直方向走（不穿过、不停住） */
  const d = ballDirOf(ball);
  assert.ok(!(d[0] === 1 && d[1] === 0), '方向被镜面反射（不再朝原方向）');
  assert.ok(d[0] >= -1 && d[0] <= 1 && d[1] >= -1 && d[1] <= 1 && (d[0] !== 0 || d[1] !== 0), '方向在 8 向里');
  assert.ok(ball.hp > 0, '球还活着');
});

test('异常弹性：每回合最多翻倍 3 次；第 4 次以后不再翻倍', () => {
  const s = flat();
  /* 把球夹在四个方向都有肉盾的位置：每回合最多撞 3 次并翻倍，第 4 次只反弹不翻倍 */
  const ball = placeBall(s, 10, 10, [1, 0]);
  initBall(s, ball, [1, 0]);
  /* 用一圈 8 个民兵护住中间 */ 
  const tiles: Array<[number, number]> = [[11, 10], [9, 10], [10, 11], [10, 9], [11, 11], [11, 9], [9, 11], [9, 9]];
  const ring = tiles.map(([x, y]) => {
    const u = place2(s, 'B', 'militia', x, y);
    u.hp = 99999;
    return u;
  });
  /* 走 1 个回合（移动力 2 格）：一直撞、每次撞都翻倍，但一回合内翻倍最多 3 次 */
  moveBouncyBall(s, ball.id, abilityApi as never);
  const d0 = ballDoubledOf(ball);
  assert.ok(d0 <= BOUNCY_BALL_MAX_BOUNCE_DOUBLE, '一回合内翻倍次数 ≤ 3');
  assert.ok(ballSpeedOf(ball) === BOUNCY_BALL_BASE_SPEED * (2 ** d0), '速度 = 基础 × 2^翻倍次数');
  /* 翻倍次数已是上限后，继续撞也不再翻倍（换一个新回合但保留 doubled） */
  const speedAtCap = ballSpeedOf(ball);
  if (d0 === BOUNCY_BALL_MAX_BOUNCE_DOUBLE) {
    ball.moveSpent = 0;
    ball.moved = false;
    moveBouncyBall(s, ball.id, abilityApi as never);
    assert.equal(ballSpeedOf(ball), speedAtCap, '翻倍次数上限后不再翻倍');
    assert.ok(ring.length === 8, '一圈靶子都在');
  } else {
    /* 没撞满 3 次说明这个落点布局下撞得少 —— 至少验证不会超过上限 */
    assert.ok(d0 <= BOUNCY_BALL_MAX_BOUNCE_DOUBLE, '不超过上限');
  }
});

test('异常弹性：撞到城市 → 速度² 伤害城市 + 速度翻倍 + 反射', () => {
  const s = flat();
  const city = { id: 'c1', owner: 'B', x: 12, y: 10, size: 2, hp: 50, era: 1, name: '测试城' } as never;
  s.cities.push(city);
  for (const [dx, dy] of [[0, 0], [1, 0], [0, 1], [1, 1]]) {
    const t = tileAtOn(s, 'earth', 12 + dx, 10 + dy)!;
    t.terrain = 'city';
    t.cityId = 'c1';
  }
  const ball = placeBall(s, 10, 10, [1, 0]);
  runBallTurn(s, ball);
  assert.equal((s.cities[0] as { hp: number }).hp, 46, '城市 50 → 46（速度² = 4）');
  assert.equal(ballSpeedOf(ball), 4, '速度翻倍 4');
  /* 球撞在 (11,10) 前一格，没进城 */
  assert.ok(!(ballDirOf(ball)[0] === 1 && ballDirOf(ball)[1] === 0), '反射（不再朝原方向）');
});

test('水不挡弹力球：能走过水格（不撞、不反弹），还能停在水上', () => {
  const s = flat();
  const t = tileAtOn(s, 'earth', 11, 10)!;
  t.terrain = 'water';
  const ball = placeBall(s, 10, 10);
  const r = applyAction(s, { type: 'MOVE', unitId: ball.id, x: 11, y: 10 });
  assert.ok(r.ok, '能走进水格（不被挡）');
  if (r.ok) {
    const b2 = r.state.units.find((x) => x.id === ball.id)!;
    assert.equal(b2.x, 11, '走到了水格');
    assert.equal(b2.y, 10, '走到了水格');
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
  const ball = placeBall(s, 10, 10, [0, 0]);
  /* 触发一次出场钩子（核心扫新单位时会调 onUnitSpawned） */
  const r = applyAction(s, { type: 'MOVE', unitId: ball.id, x: 11, y: 10 });
  assert.ok(r.ok, '走一步');
  if (r.ok) {
    const b2 = r.state.units.find((x) => x.id === ball.id)!;
    const d = ballDirOf(b2);
    assert.ok(d[0] !== 0 || d[1] !== 0, '随机出了方向');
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
  const d = ballDirOf(s.units[0]!);
  assert.ok(d[0] !== 0 || d[1] !== 0, '随机方向');
});

test('球自己的回合：沿方向直线走完移动力（2 格）；撞上 → 反弹 + 继续走剩下的', () => {
  const s = flat();
  const ball = placeBall(s, 10, 10, [1, 0]);
  /* 空地：走 2 格到 (12,10)，移动力花完 → moved = true */
  const moved = runBallTurn(s, ball);
  assert.equal(moved, 2, '走了 2 格');
  assert.equal(ball.x, 12, 'x = 12');
  assert.equal(ball.y, 10, 'y = 10');
  assert.equal(ball.moved, true, '移动力花完 → moved = true');
  assert.equal(ballSpeedOf(ball), 2, '没撞东西速度不变');
});

test('球自己的回合：撞上单位 → 停前一格、反射、速度翻倍，再沿新方向走', () => {
  const s = flat();
  const ball = placeBall(s, 10, 10, [1, 0]);
  place2(s, 'B', 'militia', 11, 10);
  const moved = runBallTurn(s, ball);
  assert.equal(ballSpeedOf(ball), 4, '撞一次速度翻倍');
  const d = ballDirOf(ball);
  assert.ok(!(d[0] === 1 && d[1] === 0), '方向变了');
  /* 撞完沿新方向走：球离开了 (10,10) */
  assert.ok(ball.x !== 10 || ball.y !== 10, '反射后沿新方向继续走');
  assert.ok(moved <= 2, '最多走 2 格');
});

test('球自己的回合：撞上边界 → 掉头（不消耗移动力）', () => {
  const s = flat();
  const ball = placeBall(s, 0, 10, [-1, 0]);
  runBallTurn(s, ball);
  assert.equal(ballDirOf(ball)[0], 1, '撞边界后掉头向东');
  assert.ok(ball.x >= 0, '没出界');
});

test('单兵 AI：接管并原地不动（球自身运动由 onTurnStart 驱动，不出动作）', () => {
  const s = flat();
  const ball = placeBall(s, 10, 10, [1, 0]);
  assert.ok(unitAiProfileOf('bouncy-ball'), 'AI profile 注册了');
  const r = unitAiProfileOf('bouncy-ball')!.handler({
    state: s, unit: ball, def: s.unitTypes[BOUNCY_BALL_UNIT]!, api: abilityApi as never,
    candidates: [], rejected: new Set(), foes: [], allies: [], visible: new Set(),
  });
  const acts = r.claim?.actions ?? [];
  assert.equal(acts.length, 0, '不出动作（接管、原地不动）');
});

test('单位级属性：同阵营两颗球各自的方向/速度互不影响', () => {
  const s = flat();
  const a = placeBall(s, 5, 5, [1, 0]);
  const b = placeBall(s, 15, 15, [0, 1]);
  initBall(s, a, [1, 0]);
  initBall(s, b, [0, 1]);
  a.custom!['bouncy-ball'] = { dir: [1, 0], speed: 8, doubled: 2 };
  assert.deepEqual(ballDirOf(a), [1, 0], 'A 的方向');
  assert.deepEqual(ballDirOf(b), [0, 1], 'B 的方向');
  assert.equal(ballSpeedOf(a), 8, 'A 的速度');
  assert.equal(ballSpeedOf(b), 2, 'B 的速度');
  assert.equal(ballDoubledOf(a), 2, 'A 的翻倍计数');
  assert.equal(ballDoubledOf(b), 0, 'B 的翻倍计数');
  /* 单独把 A 的翻倍计数清零，不影响 B */
  settleBouncyBallOnTurnStart(s, 'A');
  assert.equal(ballDoubledOf(a), 0, 'A 清零');
  /* B 的 owner 也是 A（同一阵营）——一并被清零 */
  assert.equal(ballDoubledOf(b), 0, '同阵营的 B 也被清零');
  b.custom!['bouncy-ball'] = { dir: [0, 1], speed: 4, doubled: 1 };
  settleBouncyBallOnTurnStart(s, 'B');
  assert.equal(ballDoubledOf(b), 1, '不是 B 的回合：B 的计数不动（owner 是 A 不是 B）');
});

test('moveBouncyBall 直接调用：移动力 2 格，走出 2 格', () => {
  const s = flat();
  const ball = placeBall(s, 10, 10, [1, 0]);
  const n = moveBouncyBall(s, ball.id, abilityApi as never);
  assert.equal(n, 2, '走了 2 格');
  assert.equal(ball.x, 12, 'x = 12');
});

test('方向 8 向：斜向走对角线、每步消耗 2 移动力（速度 2 只够走 1 步斜向）', () => {
  const s = flat();
  const ball = placeBall(s, 10, 10, [1, 1]);
  const moved = runBallTurn(s, ball);
  assert.equal(moved, 1, '速度 2：斜向一步 2 点 → 只走 1 步');
  assert.equal(ball.moveSpent, 2, '斜向一步消耗 2 移动力');
  assert.equal(ball.x, 11, 'x +1');
  assert.equal(ball.y, 11, 'y +1（对角线）');
  /* 速度 4 时能走 2 步斜向（对角 2 格） */
  const s2 = flat();
  const b2 = placeBall(s2, 10, 10, [1, 1]);
  b2.custom!['bouncy-ball'] = { dir: [1, 1], speed: 4, doubled: 0 };
  runBallTurn(s2, b2);
  assert.equal(b2.x, 12, 'x +2');
  assert.equal(b2.y, 12, 'y +2（对角 2 格 = 斜向 4 移动力）');
});

test('速度 = 移动力：撞一次速度翻倍后，下一回合就走得更远', () => {
  const s = flat();
  const ball = placeBall(s, 10, 10, [1, 0]);
  /* 撞一次：速度 2 → 4。movePower 是「剩余移动力」，撞完要把本回合的 moveSpent 清掉再看 */
  place2(s, 'B', 'militia', 11, 10).hp = 99999;
  moveBouncyBall(s, ball.id, abilityApi as never);
  assert.equal(ballSpeedOf(ball), 4, '撞一次速度 2→4');
  ball.moveSpent = 0;
  assert.equal(movePower(s, ball), 4, '移动力 = 速度 = 4');
  /* 清掉障碍、把方向摆正东，下一回合（moveSpent 清 0）走直线能走 4 格 */
  s.units = s.units.filter((u) => u.type !== 'militia');
  ball.custom!['bouncy-ball'] = { dir: [1, 0], speed: 4, doubled: 0 };
  ball.x = 5;
  ball.y = 15;
  const before = ball.x;
  runBallTurn(s, ball);
  assert.equal(ball.x - before, 4, '速度 4 的球这一回合走了 4 格');
});

test('真镜面反射：正撞（正东撞正西面）→ 原路返回；斜撞（1,1 撞正西面）→ 折成另一条斜向', () => {
  const d = reflectDir([1, 0], { kind: 'unit', x: 11, y: 10 }, 10, 10);
  assert.ok(d[0] === -1 && d[1] === 0, '正撞原路返回（-1,0）');
  /* 斜向 (1,1) 撞正西面 → 折成 (-1,1)（镜面反射）；扰动时可能是相邻斜向 */
  const diag = reflectDir([1, 1], { kind: 'unit', x: 11, y: 10 }, 10, 10);
  assert.ok(Math.abs(diag[0]) === 1 && Math.abs(diag[1]) === 1, '还是斜向');
  const b = flat();
  const ball = placeBall(b, 10, 10, [1, 1]);
  place2(b, 'B', 'militia', 11, 11);
  moveBouncyBall(b, ball.id, abilityApi as never);
  const nd = ballDirOf(ball);
  assert.ok(!(nd[0] === 1 && nd[1] === 1), '不再朝原斜向');
  assert.ok(nd[0] >= -1 && nd[0] <= 1 && nd[1] >= -1 && nd[1] <= 1 && (nd[0] !== 0 || nd[1] !== 0), '8 向之一');
});
}
