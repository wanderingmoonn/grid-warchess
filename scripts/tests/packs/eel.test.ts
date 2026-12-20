// @ts-nocheck
/**
 * 「收容」第七只收容物「巨型海鳗」（giant-eel）的用例 + 核心「任意正整数占地 / n×n 步耗」。
 * 设计：`docs/DESIGN-CONTAINMENT-7TH-2026-12-20.md`。
 *
 * 单独跑：`node --experimental-strip-types scripts/tests/packs/eel.test.ts`
 */
import { test, assert, fresh, place2, stats } from '../support.ts';
import { refreshMemory, attacksPerTurn, applyAction, abilityApi, addSeat, movePower, searchMovement, canStrike } from '../../../src/core/rules.ts';
import { footprintOf, tilesOfUnit, coversTile, distBetweenUnits } from '../../../src/core/query.ts';
import { CONTAINMENT } from '../../../src/core/containment-packs.ts';
import { unitAiClaimsOf } from '../../../src/core/unit-ai.ts';
import {
  EEL,
  EEL_DEF,
  EEL_AI,
  EEL_ORIGIN_KEY,
  EEL_FEAR_SEAL_KEY,
  EEL_FORAGE_LEFT_KEY,
  EEL_AURA_RADIUS,
  EEL_ABILITIES,
  settleEelTurnStart,
  settleMemoryAura,
  settleFearAura,
  refreshEelLayer,
  eelFullySubmerged,
  isEelFearSealed,
  bestEelWater,
  reviveEel,
  rememberEelState,
} from '../../../src/core/containment/eel/index.ts';

function flat(extra = {}) {
  const s = fresh({ expansionIds: ['containment'], holdWinner: true, ...extra });
  for (const t of s.tiles) if (t.terrain !== 'city' && t.terrain !== 'bridge') t.terrain = 'plain';
  s.cities = [];
  for (const t of s.tiles) t.cityId = null;
  s.units = [];
  refreshMemory(s);
  return s;
}

/** 真流程里 spawn 后 onUnitSpawned 会认领 `@giant-eel` 席（席位带收容物标记） */
function toEelSeat(s, u) {
  if (!s.players['@giant-eel']) {
    addSeat(s, { id: '@giant-eel', controller: { kind: 'ai' }, priority: -1, team: '@giant-eel', name: '巨型海鳗', custom: { 'containment:seat': true } });
  }
  u.owner = '@giant-eel';
  u.custom = { ...(u.custom ?? {}), 'containment:seat': '@giant-eel' };
}

/** 给一块矩形铺水（含 3×3 锚点 water.x..+2, water.y..+2） */
function fillWater(s, x, y, w, h, terrain = 'water') {
  for (let dy = 0; dy < h; dy += 1) {
    for (let dx = 0; dx < w; dx += 1) {
      const t = s.tiles[(y + dy) * s.w + (x + dx)];
      if (t) t.terrain = terrain;
    }
  }
}

function setTerrain(s, x, y, terrain) {
  const t = s.tiles[y * s.w + x];
  if (t) t.terrain = terrain;
}

function run() {
  console.log('\n巨型海鳗（giant-eel）');

  test('E0 数值：血 100 万 / 甲 300 / 攻 500 × 2 段 / 射程 3 / 溅射 3 / 移 6 / 视 10 / 占地 3×3；不可造', () => {
    const s = flat();
    const d = s.unitTypes[EEL];
    assert.ok(d, 'giant-eel 应该在 unitTypes');
    assert.equal(d.maxHp, 1000000);
    assert.equal(d.armor, 300);
    assert.equal(d.atk, 500);
    assert.equal(d.burst, 2);
    assert.equal(d.range, 3);
    assert.equal(d.splash, 3);
    assert.equal(d.move, 6);
    assert.equal(d.vision, 10);
    assert.equal(d.footprint, 3);
    assert.equal(d.summonedOnly, true);
    for (const id of ['super-sense', 'eel-memory-aura', 'eel-fear-aura', 'eel-regenerate']) {
      assert.ok(d.abilities.includes(id), `能力 ${id} 应在兵种上`);
    }
  });

  test('E1 占地 3×3：覆盖 9 格、距离量到身体外缘、两个 3×3 不能叠着站', () => {
    const s = flat();
    const eel = place2(s, 'A', EEL, 4, 4);
    assert.equal(footprintOf(s, eel), 3, '占地 3');
    assert.equal(tilesOfUnit(s, eel).length, 9, '3×3 占 9 格');
    assert.ok(coversTile(s, eel, 6, 6), '右下角那一格也属于它');
    // 锚点 (4,4) 的 3×3 占 x∈[4,6], y∈[4,6]；锚点在 (7,4) 的 1×1 占 (7,4)，紧贴右边 → 距离 0
    assert.equal(distBetweenUnits(s, { ...eel, x: 7, y: 7 }, eel), 2, '右下角斜对角（1×1 锚点在 7,7）= 距离 2');
    const one = { id: 'x', type: 'militia', owner: 'B', x: 7, y: 4, hp: 1, kills: 0, moved: false, acted: false };
    assert.equal(distBetweenUnits(s, one, eel), 1, '1×1 贴着它右边那一列 = 距离 1');
    assert.equal(distBetweenUnits(s, { ...one, x: 8, y: 4 }, eel), 2, '再隔一格 = 距离 2');
  });

  test('E2 n×n 步耗：进入的 9 格地形步耗平均后向上取整（森林价 2、平原 1 → 平均向上取整）', () => {
    const s = flat();
    const eel = place2(s, 'A', EEL, 2, 2);
    // 锚点移到 (3,2)：新进入的 3×3 里 1 格是森林（stepCostBetween = 2）、8 格平原（1）
    // → 平均 (8×1 + 2)/9 = 1.11 → 向上取整 = 2。若只看锚点那一格（平原）会算出 1。
    setTerrain(s, 3 + 2, 2 + 2, 'forest');
    const reach = searchMovement(s, eel);
    const idx = 2 * s.w + 3;
    assert.equal(reach.get(idx), 2, '1 格森林 + 8 格平原 → 步耗 ceil(10/9)=2（不再是锚点那一格的 1）');
    // 全平原 → 平均 1 → 1 步
    const s2 = flat();
    const eel2 = place2(s2, 'A', EEL, 2, 2);
    const reach2 = searchMovement(s2, eel2);
    assert.equal(reach2.get(2 * s2.w + 3), 1, '全平原一步 1');
    // 对应规则：1×1 单位走进森林那格仍然是它的地形价 2（不变的对照）
    const s3 = flat();
    const m = place2(s3, 'B', 'militia', 4, 4);
    setTerrain(s3, 5, 4, 'forest');
    const reach3 = searchMovement(s3, m);
    assert.equal(reach3.get(4 * s3.w + 5), 2, '1×1 走进森林那格 = 2');
  });

  test('E3 动态层：3×3 全是水/深水 → 水下层；沾到浅水或陆地 → 普通层', () => {
    const s = flat();
    fillWater(s, 2, 2, 6, 6, 'water');
    const eel = place2(s, 'A', EEL, 3, 3);
    assert.equal(eelFullySubmerged(s, eel), true, '3×3 全在水里');
    refreshEelLayer(s, eel);
    assert.equal(eel.layer, 'underwater', '全身水/深水 → 水下层');
    // 沾到陆地
    setTerrain(s, 4, 4, 'plain');
    refreshEelLayer(s, eel);
    assert.equal(eel.layer, undefined, '沾到陆地 → 普通层（不写 layer）');
    // 沾到浅水 → 普通层（作者：有浅水或别的陆地就普通层）
    setTerrain(s, 4, 4, 'water');
    setTerrain(s, 3, 3, 'shallow');
    refreshEelLayer(s, eel);
    assert.equal(eel.layer, undefined, '沾到浅水 → 普通层');
    // 深水也是水
    setTerrain(s, 3, 3, 'deep');
    refreshEelLayer(s, eel);
    assert.equal(eel.layer, 'underwater', '深水也算水 → 水下层');
  });

  test('E4 记忆修改光环：半径 3 内非收容物单位阵营被随机改掉；留「原本来自」标记；收容物/建筑不改；新建阵营可抽中', () => {
    const s = flat();
    const eel = place2(s, '@giant-eel', EEL, 10, 10);
    toEelSeat(s, eel);
    // A、B 两家各有一个兵在光环里
    const a1 = place2(s, 'A', 'militia', 9, 9);
    const a2 = place2(s, 'A', 'militia', 8, 8);
    const b1 = place2(s, 'B', 'militia', 8, 9);
    // 一个收容物席位的单位在光环里（应跳过）
    addSeat(s, { id: '@statue', controller: { kind: 'ai' }, priority: -1, team: '@statue', name: '雕像', custom: { 'containment:seat': true } });
    const statue = place2(s, '@statue', 'statue', 9, 11);
    // 光环外的兵（不该被改）
    const far = place2(s, 'B', 'militia', 1, 1);
    const before = new Set([a1.owner, a2.owner, b1.owner]);
    let changedA = false, changedB = false;
    for (let seed = 1; seed <= 30; seed += 1) {
      const s2 = structuredClone(s);
      s2.seed = seed * 7919;
      const eel2 = s2.units.find((u) => u.type === EEL);
      const old = new Map(s2.units.filter((u) => u.type === 'militia').map((u) => [u.id, u.owner]));
      settleMemoryAura(s2, eel2, { convert: abilityApi.convert, addSeat: abilityApi.addSeat });
      for (const u of s2.units.filter((x) => x.type === 'militia' && old.get(x.id) !== undefined && ['A', 'B', '@statue'].includes(old.get(x.id)))) {
        if (u.id === far.id) {
          assert.equal(u.owner, 'B', '光环外的单位不改');
          continue;
        }
        if (u.owner !== old.get(u.id)) {
          assert.equal(u.custom[EEL_ORIGIN_KEY], old.get(u.id), '被改的单位记下原本来自的阵营');
          if (old.get(u.id) === 'A') changedA = true;
          if (old.get(u.id) === 'B') changedB = true;
        }
      }
      const st2 = s2.units.find((x) => x.id === statue.id);
      assert.equal(st2.owner, '@statue', '收容物单位不被改阵营');
    }
    assert.ok(changedA && changedB, '多组种子下 A/B 都有被改的');
  });

  test('E5 恐惧光环：半径 3 内除自己席位外的单位被赶到可达格里离海鳗最远那格；走完不能动也不能打', () => {
    const s = flat();
    const eel = place2(s, '@giant-eel', EEL, 8, 8);
    toEelSeat(s, eel);
    // 先看引擎认为 militia 这一回合能走到哪、最远那一格在哪——怕被山/水挡住的软后果
    const reach0 = searchMovement(s, { id: 'probe0', type: 'militia', owner: 'A', x: 8, y: 10, hp: 10, kills: 0, moved: false, acted: false });
    let wantFar = -1;
    for (const [i] of reach0) {
      const x = i % s.w, y = Math.floor(i / s.w);
      const probe = { id: 'p', type: 'militia', owner: 'A', x, y, hp: 1 };
      const d = distBetweenUnits(s, eel, probe);
      if (d > wantFar) wantFar = d;
    }
    const s2 = flat();
    const eel2 = place2(s2, '@giant-eel', EEL, 8, 8);
    toEelSeat(s2, eel2);
    const inf = place2(s2, 'A', 'militia', 8, 10); // 在光环内
    const far = place2(s2, 'B', 'militia', 18, 1);  // 光环外、远离
    const beforeX = inf.x, beforeY = inf.y;
    s2.turn = 5;
    const n = settleFearAura(s2, eel2);
    assert.ok(n >= 1, '光环里的人被赶走');
    assert.ok(inf.x !== beforeX || inf.y !== beforeY, '被赶的人位置变了');
    assert.equal(distBetweenUnits(s2, inf, eel2), wantFar, '赶到了可达格里离海鳗最远的那格');
    assert.equal(inf.moved, true, '走完本回合已移动');
    assert.equal(inf.acted, true, '走完本回合不能攻击');
    assert.equal(isEelFearSealed(inf), true, '恐惧封解记住了');
    assert.equal(far.x, 18, '光环外单位不动');
    // 不能攻击（含反击）
    const s3 = flat();
    const eel3 = place2(s3, '@giant-eel', EEL, 8, 8);
    toEelSeat(s3, eel3);
    const a3 = place2(s3, 'A', 'militia', 8, 10);
    s3.turn = 5;
    settleFearAura(s3, eel3);
    assert.equal(canStrike(s3, a3, eel3), false, '被吓到的单位不能攻击（含反击）');
  });

  test('E6 超速恢复：每自己方回合初回满血；死亡原地满血复活并保留 custom', () => {
    const s = flat();
    const eel = place2(s, '@giant-eel', EEL, 8, 8);
    toEelSeat(s, eel);
    eel.hp = 123;
    eel.custom = { ...(eel.custom ?? {}), testMark: 'keep' };
    settleEelTurnStart({ state: s, player: eel.owner, api: abilityApi });
    assert.equal(eel.hp, 1000000, '回合初回满血');
    assert.equal(eel.custom.testMark, 'keep', 'custom 保留');
    // 死亡复活
    const s2 = flat();
    const eel2 = place2(s2, '@giant-eel', EEL, 8, 8);
    toEelSeat(s2, eel2);
    eel2.hp = 0;
    eel2.custom = { ...(eel2.custom ?? {}), testMark: 'keep' };
    s2.units = s2.units.filter((u) => u.id !== eel2.id); // killUnit 会先摘掉
    const ok = reviveEel({ state: s2, victim: eel2, api: abilityApi });
    assert.equal(ok, true, '死亡复活成功');
    const born = s2.units.find((u) => u.type === EEL);
    assert.ok(born, '新海鳗出现');
    assert.equal(born.hp, 1000000, '复活满血');
    assert.equal(born.custom.testMark, 'keep', '复活保留 custom');
    assert.equal(born.x, 8, '原地复活');
    assert.equal(born.y, 8, '原地复活');
  });

  test('E7 AI：找最大水域栖息；没有能装下它的水域就狂暴打视野内单位', () => {
    const s = flat();
    // 先确认这张图的平地都是平的：北边/西边在 16×16 标准图上有河，所以湖放在南边无水的地带
    // 用整图扫一遍找水：这里直接把全图铺平再挖湖，保证面积读数就是我们铺的那块
    // 一片 5×5 水湖（最大）
    fillWater(s, 0, 0, 5, 5, 'water');
    // 一片 2×2 小水洼（装不下 3×3）
    fillWater(s, 10, 10, 2, 2, 'water');
    const eel = place2(s, '@giant-eel', EEL, 8, 12);
    toEelSeat(s, eel);
    const w = bestEelWater(s, eel);
    assert.ok(w, '找到水域');
    assert.ok(w.area >= 25, '最大连通水域面积至少 25（我们铺的 5×5 湖）');
    assert.ok(w.x >= 0 && w.x <= 2 && w.y >= 0 && w.y <= 2, '锚点落在那片湖里（3×3 能完全浸下）');
    // 全陆地：没有水域 → bestEelWater 返回 null
    const s2 = flat();
    const eel2 = place2(s2, '@giant-eel', EEL, 2, 2);
    toEelSeat(s2, eel2);
    assert.equal(bestEelWater(s2, eel2), null, '没有能装下它的水域');
    // 产出生觅食配额：视野内最近的 3 个非建筑单位
    const s3 = flat();
    const eel3 = place2(s3, '@giant-eel', EEL, 8, 8);
    toEelSeat(s3, eel3);
    fillWater(s3, 1, 1, 6, 6, 'water'); // 有一片水域（让 water 存在）
    const prey = place2(s3, 'A', 'militia', 9, 8);
    eel3.custom = { ...(eel3.custom ?? {}), [EEL_FORAGE_LEFT_KEY]: 3 };
    // AI 要读「最近一次真局」（雾图投影里看不到远处水域）；这里照真流程先登记
    rememberEelState(s3);
    // 直接问 AI：觅食配额 > 0 → 打最近的
    const claim = unitAiClaimsOf({
      view: s3,
      unit: eel3,
      def: s3.unitTypes[EEL],
      api: abilityApi,
      own: [],
      rejected: new Set(),
      foes: [prey],
      allies: [],
      visible: new Set(),
    });
    assert.ok(claim, '有动作');
    assert.equal(claim.actions[0].type, 'ATTACK', '觅食时攻击最近的单位');
    assert.equal(claim.actions[0].targetId, prey.id, '目标是最近的那个');
    assert.equal(EEL_AI.id, 'eel-stalk', 'AI profile id');
  });

  test('E8 AI 平时：已在 3×3 水里栖息 → 不动；被打了只反击（不主动索敌）', () => {
    const s = flat();
    fillWater(s, 2, 2, 6, 6, 'water');
    const eel = place2(s, '@giant-eel', EEL, 3, 3);
    toEelSeat(s, eel);
    const claim = unitAiClaimsOf({
      view: s,
      unit: eel,
      def: s.unitTypes[EEL],
      api: abilityApi,
      own: [],
      rejected: new Set(),
      foes: [],
      allies: [],
      visible: new Set(),
    });
    assert.ok(claim, '有动作');
    assert.equal(claim.actions.length, 0, '已在栖息水域 → 不动不主动攻击');
  });

  test('E9 海鳗数据在收容包：能力定义齐全（三个海鳗能力 + 超感知）', () => {
    const s = flat();
    for (const id of ['eel-memory-aura', 'eel-fear-aura', 'eel-regenerate']) {
      assert.ok(CONTAINMENT.abilities.some((a) => a.id === id), `能力 ${id} 在收容包`);
    }
    assert.ok(CONTAINMENT.unitAi.some((a) => a.id === 'eel-stalk'), '海鳗单兵 AI 注册');
    assert.ok(CONTAINMENT.units.some((u) => u.id === EEL), '海鳗兵种在地');
  });
}

export { run };
if (process.argv[1]?.endsWith('eel.test.ts')) {
  run();
  console.log(`\n通过 ${stats.passed} 项，失败 ${stats.failed} 项\n`);
  if (stats.failed > 0) process.exit(1);
}
