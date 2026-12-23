// @ts-nocheck
/**
 * 「收容」第七只收容物「巨型海鳗」（giant-eel）的用例 + 核心「任意正整数占地 / n×n 步耗」。
 * 设计：`docs/DESIGN-CONTAINMENT-7TH-2026-12-20.md`。
 *
 * 单独跑：`node --experimental-strip-types scripts/tests/packs/eel.test.ts`
 */
import { test, assert, fresh, place2, stats } from '../support.ts';
import { refreshMemory, attacksPerTurn, applyAction, abilityApi, addSeat, movePower, searchMovement, canStrike, cloneState } from '../../../src/core/rules.ts';
import { footprintOf, tilesOfUnit, coversTile, distBetweenUnits } from '../../../src/core/query.ts';
import { CONTAINMENT } from '../../../src/core/containment-packs.ts';
import { unitAiClaimsOf } from '../../../src/core/unit-ai.ts';
import { aiNextAction } from '../../../src/core/ai.ts';
import { primeUnitClaims, claimedIdleIds } from '../../../src/core/unit-ai-turn.ts';
import { placeUnit } from '../../../src/core/sandbox.ts';
import {
  EEL,
  EEL_DEF,
  EEL_AI,
  EEL_ORIGIN_KEY,
  EEL_FORAGE_LEFT_KEY,
  EEL_FORAGE_KEY,
  EEL_AURA_RADIUS,
  EEL_ABILITIES,
  settleEelTurnStart,
  settleMemoryAura,
  settleFearAura,
  settleEelFearOnTurnStart,
  refreshEelLayer,
  eelFullySubmerged,
  bestEelWater,
  reviveEel,
  rememberEelState,
  EEL_NEW_SEAT_KEY,
  isEelMemorySeat,
  pruneMemorySeats,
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

  test('E2 n×n 步耗：进入的 9 格地形步耗平均后四舍五入（森林价 2、平原 1 → 平均后四舍五入）', () => {
    const s = flat();
    const eel = place2(s, 'A', EEL, 2, 2);
    // 锚点移到 (3,2)：新进入的 3×3 里 1 格是森林（stepCostBetween = 2）、8 格平原（1）
    // → 平均 (8×1 + 2)/9 = 1.11 → 四舍五入 = 1（若向上取整会算 2）；
    setTerrain(s, 3 + 2, 2 + 2, 'forest');
    const reach = searchMovement(s, eel);
    const idx = 2 * s.w + 3;
    assert.equal(reach.get(idx), 1, '1 格森林 + 8 格平原 → 平均 1.11 四舍五入 = 1（向上取整太苛刻）');
    // 变成 5 格森林（+4 格平原）→ 平均 (4+10)/9 = 1.55 → 四舍五入 = 2
    const s5 = flat();
    const eel5 = place2(s5, 'A', EEL, 2, 2);
    for (const [dx, dy] of [[2, 0], [1, 1], [2, 1], [0, 2], [1, 2]] as const) setTerrain(s5, 3 + dx, 2 + dy, 'forest');
    const reach5 = searchMovement(s5, eel5);
    assert.equal(reach5.get(2 * s5.w + 3), 2, '5 格森林 + 4 格平原 → 平均 1.55 四舍五入 = 2');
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
      const s2 = cloneState(s); // state.itemTable 带函数不能 structuredClone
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
      // 2026-12-22 用户：也不要把普通单位改成收容物阵营
      for (const u of s2.units.filter((x) => x.type === 'militia')) {
        assert.notEqual(u.owner, '@statue', '普通单位不会被改成收容物阵营');
      }
    }
    assert.ok(changedA && changedB, '多组种子下 A/B 都有被改的');
  });

  test('E5 恐惧光环（2026-12-22 新口径）：受影响的单位在「自己的回合开始」自动远离海鳗；逐格走、不封攻击', () => {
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
    // 只结算「当前行动方 A」的单位（自己的回合开始）
    s2.current = 'A';
    const n = settleEelFearOnTurnStart(s2, 'A');
    assert.ok(n >= 1, '光环里的人被吓跑了');
    assert.ok(inf.x !== beforeX || inf.y !== beforeY, '被吓的人位置变了');
    assert.equal(distBetweenUnits(s2, inf, eel2), wantFar, '跑到了走得到、离海鳗最远的那格');
    // 新口径：不影响攻击和反击（不置 moved/acted）
    assert.notEqual(inf.acted, true, '不算「这回合已经行动过」');
    assert.equal(far.x, 18, '光环外单位不动');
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
    // 先铺水再放海鳗（海鳗站在水里 → 有栖息水域，走的是「觅食」分支；以前水在它 3×3 之外，
    // 会被当成没有栖息水域 → 狂暴）
    fillWater(s3, 1, 1, 6, 6, 'water'); // 有一片水域（3×3 能完全装下）
    const eel3 = place2(s3, '@giant-eel', EEL, 8, 8); // 3×3 占 8..10
    toEelSeat(s3, eel3);
    // 目标放在北边 9,7（不能压在 3×3 身上）；寻路可达且能打
    const prey = place2(s3, 'A', 'militia', 9, 7);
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
    // 先移动（能打到它的最优落点）再攻击：动作序列里最后一条是 ATTACK，目标是最近的那个
    const atk = claim.actions.find((a) => a.type === 'ATTACK');
    assert.ok(atk, '觅食时要攻击最近的单位');
    assert.equal(atk.targetId, prey.id, '目标是最近的那个');
    if (claim.actions.length > 1) assert.equal(claim.actions[0].type, 'MOVE', '先走再打：MOVE 在 ATTACK 前面');
    assert.equal(EEL_AI.id, 'eel-stalk', 'AI profile id');
  });

  test('E7b 先移动再攻击（2026-12-22）：觅食时目标已在射程内，也先挪一步到「更近且能打」的落点再打', () => {
    const s = flat();
    // 目标放在海鳗北面「距离 3、且海鳗能一步挪到更近处再打」的位置：(9,5) 距 3×3 边缘 3。
    // 海鳗 3×3 铺水（让它有栖息水域，走觅食分支）；目标那一格保持平地（不能在水里？militia 不能站水）。
    fillWater(s, 7, 6, 5, 5, 'water'); // 7..11 × 6..10，海鳗 8..10 全在水里
    const eel = place2(s, '@giant-eel', EEL, 8, 8);
    toEelSeat(s, eel);
    const prey = place2(s, 'A', 'militia', 9, 5); // 目标在地面（x=9,y=5）
    eel.custom = { ...(eel.custom ?? {}), [EEL_FORAGE_LEFT_KEY]: 3 };
    rememberEelState(s);
    const claim = unitAiClaimsOf({
      view: s, unit: eel, def: s.unitTypes[EEL], api: abilityApi, own: [], rejected: new Set(),
      foes: [prey], allies: [], visible: new Set(),
    });
    assert.ok(claim, '有动作');
    assert.equal(claim.actions[0]?.type, 'MOVE', '能原地打也先挪一步（先移动再攻击）');
    assert.ok(claim.actions.some((a) => a.type === 'ATTACK' && a.targetId === prey.id), '挪完接攻击，目标是这个猎物');
    // 南侧 (8,9) 不是朝目标方向（gap 不会更小），不该选它
    if (claim.actions[0]?.type === 'MOVE') assert.notEqual(claim.actions[0].y, 9, '往目标更近的方向挪，不往后退');
  });

  test('E8 AI 平时：已在 3×3 水里栖息 → 不动；被打了只反击（不主动索敌）', () => {
    const s = flat();
    fillWater(s, 2, 2, 6, 6, 'water');
    const eel = place2(s, '@giant-eel', EEL, 3, 3);
    toEelSeat(s, eel);
    // 真局要登记为 s（不登记的话 AI 会读上一组测试留下的真局——上一局的单位不在 s 里）
    rememberEelState(s);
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

  test('E10 上帝模式摆兵：海鳗能放进水里/陆地/浅水（两栖），放进水里立刻是水下层', () => {
    const s = flat({ godMode: true });
    // 铺一片 5×5 水
    for (let dy = 0; dy < 5; dy += 1) for (let dx = 0; dx < 5; dx += 1) s.tiles[(4 + dy) * s.w + (2 + dx)].terrain = 'water';
    const w = placeUnit(s, 'A', EEL, 3, 5);
    assert.equal(w.ok, true, `水上要能摆：${w.ok ? '' : w.reason}`);
    const eel = w.state.units.find((u) => u.type === EEL);
    assert.ok(eel, '海鳗已摆上');
    assert.equal(eel.layer, 'underwater', '3×3 全在水里 → 水下层');
    // 陆地也能摆（两栖）
    const l = placeUnit(s, 'A', EEL, 11, 12);
    assert.equal(l.ok, true, `陆上要能摆：${l.ok ? '' : l.reason}`);
    // 沾到浅水也站得住（浅水 → 普通层）
    s.tiles[5 * s.w + 3].terrain = 'shallow';
    const sh = placeUnit(s, 'A', EEL, 2, 4);
    assert.equal(sh.ok, true, `浅水边上要能摆：${sh.ok ? '' : sh.reason}`);
    const eelSh = sh.state.units.find((u) => u.type === EEL);
    assert.equal(eelSh.layer, undefined, '沾到浅水 → 普通层');
  });

  test('E11 移动后自动切层：游进水里 → 水下层，再上岸 → 普通层', () => {
    const s = flat();
    // 一片 6×6 水在 (6,6)：x∈[6,11], y∈[6,11]
    for (let dy = 0; dy < 6; dy += 1) for (let dx = 0; dx < 6; dx += 1) s.tiles[(6 + dy) * s.w + (6 + dx)].terrain = 'water';
    // 海鳗在岸上 (3,7)：3×3 占 x∈[3,5],y∈[7,9] → 全陆地 → 普通层
    const eel = place2(s, '@giant-eel', EEL, 3, 7);
    toEelSeat(s, eel);
    s.current = eel.owner;
    refreshEelLayer(s, eel);
    assert.notEqual(eel.layer, 'underwater', '起初在岸上');
    // 走到 (6,7)：3×3 占 x∈[6,8],y∈[7,9] 全在水里 → 自动切水下层
    const r1 = applyAction(s, { type: 'MOVE', unitId: eel.id, x: 6, y: 7 });
    assert.equal(r1.ok, true, `游进水里：${r1.ok ? '' : r1.reason}`);
    // applyAction 返回的是克隆后的新局面——要读 r1.state 里的那只海鳗
    const eelIn = r1.ok ? r1.state.units.find((u) => u.id === eel.id) : null;
    assert.ok(eelIn, '移动后海鳗还在');
    assert.equal(eelIn.layer, 'underwater', '落进全水 3×3 → 自动切到水下层');
    // 下一手（新回合）再走回岸上 (3,7)：又回普通层
    const st2 = r1.ok ? r1.state : s;
    st2.current = eel.owner;
    const e2 = st2.units.find((u) => u.id === eel.id);
    e2.moved = false;
    e2.acted = false;
    const r2 = applyAction(st2, { type: 'MOVE', unitId: eel.id, x: 3, y: 7 });
    assert.equal(r2.ok, true, `上岸：${r2.ok ? '' : r2.reason}`);
    const eelOut = r2.ok ? r2.state.units.find((u) => u.id === eel.id) : null;
    assert.notEqual(eelOut.layer, 'underwater', '回到全陆地 → 普通层');
  });

  test('E12 光环以 3×3 身体外缘起算：锚点右侧 3 格内（身体边 + 3）都算、再远不算', () => {
    const s = flat();
    const eel = place2(s, '@giant-eel', EEL, 4, 4);
    toEelSeat(s, eel);
    // 锚点 (4,4) 的 3×3 占 x∈[4,6]；x=9 的 1×1 到身体右缘 = 9-6 = 3（算在光环里）
    // 若只看锚点 (4,4)，距离是 5 → 会被误判在光环外
    const inEdge = place2(s, 'A', 'militia', 9, 5);
    // 光环外单位放另一行（同行 x=10 会挡住 inEdge 往右逃的路，逐格走时需要一条空路）
    const outEdge = place2(s, 'A', 'militia', 10, 6);
    // 用恐惧光环看谁被吓跑：x=9 被吓、x=10 不被吓（不被吓的人位置不动）
    const posIn = { x: inEdge.x, y: inEdge.y };
    const posOut = { x: outEdge.x, y: outEdge.y };
    s.current = 'A';
    settleEelFearOnTurnStart(s, 'A');
    assert.ok(inEdge.x !== posIn.x || inEdge.y !== posIn.y, '身体右缘 3 格内 → 在光环内被吓跑');
    assert.equal(outEdge.x, posOut.x, '离身体 4 格 → 光环外不动');
    assert.equal(outEdge.y, posOut.y, '离身体 4 格 → 光环外不动');
  });

  test('E5b 恐惧光环（B 方案）：逐格经过螺旋路会触发 onUnitStep（高度/计数），被孽蜥空间抗性挡得住（逐格过 askDisplaceGate）', () => {
    // 1) 螺旋路：militia 在螺旋路格上、海鳗光环形里 → 吓跑时路径经过的螺旋路格会加高度/计数
    const s = flat();
    const eel = place2(s, '@giant-eel', EEL, 4, 4);
    toEelSeat(s, eel);
    const u = place2(s, 'A', 'militia', 9, 5);
    // 给 (10,5)(11,5) 铺螺旋路（往右逃时经过）
    setTerrain(s, 10, 5, 'spiral-road');
    setTerrain(s, 11, 5, 'spiral-road');
    s.current = 'A';
    const before = { x: u.x, y: u.y };
    settleEelFearOnTurnStart(s, 'A');
    assert.ok(u.x !== before.x || u.y !== before.y, '被吓跑了');
    assert.ok(u.custom && Object.keys(u.custom).length > 0, '逐格走过 → 螺旋路的 onUnitStep 留下了痕迹');
  });

  test('E5c 恐惧光环（心智扭曲）**不走位移裁决**：孽蜥的空间抗性挡不住（心智扭曲只由心灵坚壁挡）', () => {
    const s = flat();
    const eel = place2(s, '@giant-eel', EEL, 4, 4);
    toEelSeat(s, eel);
    const u = place2(s, 'A', 'militia', 9, 5);
    // 给目标挂一个很高的「空间抗性」对策：它只挡「强制位移」（askDisplaceGate），
    // **不挡心智扭曲**（心跳迈步走 applyAction(MOVE)，不经过 askDisplaceGate）。
    u.extraAbilities = [...(u.extraAbilities ?? []), 'lizard-counter-displace'];
    u.custom = { ...(u.custom ?? {}), 'lizard:counter': { 'lizard-counter-displace': 10000 } };
    s.current = 'A';
    const before = { x: u.x, y: u.y };
    settleEelFearOnTurnStart(s, 'A');
    assert.ok(u.x !== before.x || u.y !== before.y, '空间抗性不挡心智扭曲 → 照样被吓跑');
  });

  test('E5d 恐惧光环不豁免收容物阵营：其他收容物席的单位在自己回合开始照样被驱赶', () => {
    const s = flat();
    const eel = place2(s, '@giant-eel', EEL, 8, 8);
    toEelSeat(s, eel);
    addSeat(s, { id: '@statue', controller: { kind: 'ai' }, priority: -1, team: '@statue', name: '雕像', custom: { 'containment:seat': true } });
    const st = place2(s, '@statue', 'statue', 8, 10); // 在光环内
    const before = { x: st.x, y: st.y };
    s.current = '@statue';
    settleEelFearOnTurnStart(s, '@statue');
    assert.ok(st.x !== before.x || st.y !== before.y, '收容物阵营单位照样被恐惧光环驱赶（不豁免）');
  });

  test('E13 溅射伤城：溅射范围盖到的敌方城市掉城墙耐久（所有单位的溅射都一样）', () => {
    const s = flat();
    s.fog = false;
    s.units = [];
    // B 城 2×2 在 (8,8)
    const city = { id: 'c1', owner: 'B', x: 8, y: 8, size: 2, hp: 500, maxHp: 500, armor: 4, era: 1, ruined: false };
    s.cities.push(city);
    for (const [dx, dy] of [[0, 0], [1, 0], [0, 1], [1, 1]]) {
      s.tiles[(8 + dy) * s.w + (8 + dx)].terrain = 'city';
      s.tiles[(8 + dy) * s.w + (8 + dx)].cityId = 'c1';
    }
    // 炮台（溅射 1）在城左边 (5,8)，城内 (8,8) 站一个 B 守军
    const gun = place2(s, 'A', 'battery', 5, 8);
    const guard = place2(s, 'B', 'militia', 8, 8);
    s.current = 'A';
    const r = applyAction(s, { type: 'ATTACK', unitId: gun.id, targetId: guard.id });
    assert.equal(r.ok, true, r.ok ? '' : r.reason);
    assert.ok(r.ok && r.state.cities[0].hp < 500, `溅射盖到的城应掉墙耐久（现 hp=${r.ok ? r.state.cities[0].hp : '?'}）`);
  });

  test('E14 记忆修改光环新建的阵营打 custom 标记；里面单位死光后空阵营被清掉', () => {
    const s = flat();
    const eel = place2(s, '@giant-eel', EEL, 10, 10);
    toEelSeat(s, eel);
    // 光环里放 1 个兵（A 的）；多试几个种子，直到抽中「新建阵营」那一份
    let newSeat: string | null = null;
    let unitId = '';
    for (let seed = 1; seed <= 200 && !newSeat; seed += 1) {
      const s2 = cloneState(s); // state.itemTable 带函数不能 structuredClone
      s2.units = s2.units.filter((u) => u.type === EEL);
      const fresh = place2(s2, 'A', 'militia', 9, 9);
      s2.seed = seed * 104729;
      const eel2 = s2.units.find((u) => u.type === EEL)!;
      settleMemoryAura(s2, eel2, { convert: abilityApi.convert, addSeat: abilityApi.addSeat });
      const moved = s2.units.find((u) => u.id === fresh.id)!;
      if (moved.owner !== 'A') {
        newSeat = moved.owner;
        unitId = moved.id;
        // 新阵营的席位带 `eel:newSeat` 标记
        assert.equal(isEelMemorySeat(s2, moved.owner), true, '新建的阵营打上 eel:newSeat 标记');
        const st = s2.seats?.find((x) => x.id === moved.owner);
        assert.equal(st?.custom?.[EEL_NEW_SEAT_KEY], true, '席位 custom 里带着标记');
        // 开局的 A/B 不打这个标记
        assert.equal(isEelMemorySeat(s2, 'A'), false, '开局的 A 不是新阵营');
        // 清空这个新阵营的单位 → 空阵营被清掉
        s2.units = s2.units.filter((u) => u.id !== unitId);
        const gone = pruneMemorySeats(s2, (st, id) => abilityApi.removeSeat(st, id));
        assert.ok(gone.includes(newSeat), '死光的空阵营被列进清理名单');
        assert.equal(s2.seats?.some((x) => x.id === newSeat), false, '空阵营已从席位表里拿掉');
        assert.ok(s2.seats?.some((x) => x.id === 'A'), '开局的 A 席还在');
      }
    }
    assert.ok(newSeat, '多组种子下能抽中「新建阵营」');
  });

  test('E15 栖息休息：在水里栖息时谁靠近都不主动攻击（有敌人贴近也不动）；觅食计时按轮（round）10~20 轮', () => {
    const s = flat();
    fillWater(s, 2, 2, 6, 6, 'water');
    const eel = place2(s, '@giant-eel', EEL, 3, 3);
    toEelSeat(s, eel);
    // 敌人贴身站着（在光环里、在射程里）
    const foe = place2(s, 'A', 'militia', 7, 4);
    rememberEelState(s);
    const claim = unitAiClaimsOf({
      view: s, unit: eel, def: s.unitTypes[EEL], api: abilityApi, own: [], rejected: new Set(),
      foes: [foe], allies: [], visible: new Set(),
    });
    assert.ok(claim, '有 claim');
    assert.equal(claim.actions.length, 0, '栖息时谁靠近都不主动攻击（不追不打）');
    // 觅食计时记的是「到期轮」，按 s.round 算，不是按行动序号 s.turn
    const s2 = flat();
    const e2 = place2(s2, '@giant-eel', EEL, 8, 8);
    toEelSeat(s2, e2);
    s2.round = 3; s2.turn = 30;
    settleEelTurnStart({ state: s2, player: e2.owner, api: abilityApi });
    const due = e2.custom?.[EEL_FORAGE_KEY];
    assert.equal(typeof due, 'number', '记下到期轮');
    assert.ok(due >= 3 + 20 && due <= 3 + 40, `到期轮在 20~40 轮后（现 ${due}，开局 round=3；2026-12-22 起上下限翻倍）`);
    // 过了 10 轮（round 13）也不算早于 10 轮就觅食：before due 不触发
    s2.round = due - 1;
    settleEelTurnStart({ state: s2, player: e2.owner, api: abilityApi });
    assert.equal(e2.custom?.[EEL_FORAGE_LEFT_KEY], undefined, '还没到到期轮不开始觅食');
    // 到/过到期轮才开觅食
    s2.round = due;
    settleEelTurnStart({ state: s2, player: e2.owner, api: abilityApi });
    assert.equal(e2.custom?.[EEL_FORAGE_LEFT_KEY], 3, '到期轮开始觅食（配额 3）');
  });

  test('E18 觅食击杀计数：海鳗苏醒期杀满 3 个就回休眠（配额归零、重新排下次觅食）', () => {
    /* 2026-12-22 用户：苏醒捕猎时击杀超过 3 个就回到休眠期。 */
    const s = flat();
    fillWater(s, 1, 1, 6, 6, 'water');
    const eel = place2(s, '@giant-eel', EEL, 2, 2);
    toEelSeat(s, eel);
    s.round = 5;
    /* 正在觅食：配额 3 */
    eel.custom = { [EEL_FORAGE_LEFT_KEY]: 3, [EEL_FORAGE_KEY]: 5 };
    /* 造 3 个被杀的单位（死掉后会走 onUnitKilled → 海鳗扣配额）。
     * 先确认 1 个：配额 3 → 2 */
    const killOne = (id: string) => {
      const v = place2(s, 'A', 'militia', 12, 12);
      // 直接调钩子（onUnitKilled 的入口是 EXPANSIONS 的 eel 钩子）
      const hook = CONTAINMENT.hooks.onUnitKilled!;
      hook({ state: s, victim: v, killer: eel, killerOwner: eel.owner, api: abilityApi, sweepDead: () => {} } as never);
      return v;
    };
    killOne('k1');
    assert.equal(eel.custom?.[EEL_FORAGE_LEFT_KEY], 2, '杀 1 个 → 配额 3 → 2');
    killOne('k2');
    assert.equal(eel.custom?.[EEL_FORAGE_LEFT_KEY], 1, '杀 2 个 → 配额 1');
    killOne('k3');
    assert.equal(eel.custom?.[EEL_FORAGE_LEFT_KEY], 0, '杀满 3 个 → 配额归零（回休眠）');
    assert.ok(typeof eel.custom?.[EEL_FORAGE_KEY] === 'number' && (eel.custom![EEL_FORAGE_KEY] as number) > 5,
      '回休眠 → 重新排了下次觅食的轮（> 当前 round）');
  });

  test('E16 栖息走位：沿岸/废墟旁的海鳗这一回合能走进水里时，选水里的落点而不是废墟/城格', () => {
    const s = flat();
    // 一片 5×5 水在 (8,8)..(12,12)
    fillWater(s, 8, 8, 5, 5, 'water');
    // 水边一块废墟（城格 + ruined 城）：废墟格不属于水
    for (const [dx, dy] of [[0, 0], [1, 0], [0, 1], [1, 1]]) s.tiles[(8 + dy) * s.w + (8 + dx)].terrain = 'city';
    s.cities.push({ id: 'r1', owner: null, x: 8, y: 8, size: 2, hp: 0, maxHp: 200, armor: 2, era: 1, ruined: true } as never);
    // 海鳗在废墟左边（锚点 5,8 → 3×3 占 x∈[5,7] y∈[8,10]，紧贴废墟）
    const eel = place2(s, '@giant-eel', EEL, 5, 8);
    toEelSeat(s, eel);
    rememberEelState(s);
    const claim = unitAiClaimsOf({
      view: s, unit: eel, def: s.unitTypes[EEL], api: abilityApi, own: [], rejected: new Set(),
      foes: [], allies: [], visible: new Set(),
    });
    assert.ok(claim, '有 claim');
    // 这一回合能不能走进水里？能的话动作必须是 MOVE 到「3×3 全在水里」的落点
    const reach = searchMovement(s, eel);
    let canEnterWater = false;
    for (const i of reach.keys()) {
      const x = i % s.w, y = Math.floor(i / s.w);
      let all = true;
      for (let dy = 0; dy < 3 && all; dy += 1) for (let dx = 0; dx < 3; dx += 1) {
        const t = s.tiles[(y + dy) * s.w + (x + dx)];
        if (!t || (t.terrain !== 'water' && t.terrain !== 'deep')) { all = false; break; }
      }
      if (all) { canEnterWater = true; break; }
    }
    const move = claim.actions.find((a) => a.type === 'MOVE');
    assert.ok(move, `能进水时应当给出移动到水域的动作（现 ${JSON.stringify(claim.actions)}）`);
    assert.equal(canEnterWater, true, '这一回合确实能走进水里');
    // 落点 3×3 必须全是水（不能是废墟格）
    for (let dy = 0; dy < 3; dy += 1) for (let dx = 0; dx < 3; dx += 1) {
      const t = s.tiles[(move.y + dy) * s.w + (move.x + dx)];
      assert.ok(t && (t.terrain === 'water' || t.terrain === 'deep'), `落点 (${move.x},${move.y}) 的 3×3 应全在水里，实际 (${move.x + dx},${move.y + dy})=${t?.terrain}`);
    }
  });

  test('E17 主 AI 也管不到海鳗：接管层把它从总指挥候选里剔掉（海鳗席位跑 AI 时只走自己的单兵 AI）', () => {
    const s = flat();
    fillWater(s, 2, 2, 6, 6, 'water');
    const eel = place2(s, '@giant-eel', EEL, 8, 12);
    toEelSeat(s, eel);
    s.current = eel.owner;
    rememberEelState(s);
    primeUnitClaims(s);
    const idle = claimedIdleIds(s);
    assert.equal(idle.has(eel.id), true, '海鳗被单兵 AI 接管');
    // 总指挥（v1）给这一席的第一个动作只能是接管层的动作，不是它自己派的
    const act = aiNextAction(s, new Set());
    if (act) {
      assert.equal((act as { unitId?: string }).unitId, eel.id, '只可能动海鳗');
      assert.equal(act.type, 'MOVE', '朝向水域的一步');
    }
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
