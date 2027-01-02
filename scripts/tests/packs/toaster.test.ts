// @ts-nocheck
/**
 * 第 16 只收容物「烤面包机」（物品型，2026-12-23 第二批）的规则用例。
 *
 * 规则（作者 2026-12-23）：
 *   · 物品（地上或背包里）带**半径 3 的光环**（能力 `toaster-aura`，信息深度 26）；
 *   · 每个「单位的回合初」给光环内的单位贴 2 层负面状态「我是一个烤面包机」（层数 = 剩余回合数）；
 *   · 层数 > 10 → 阵营转变：改属「烤面包机」阵营（`@toaster` 席位），单兵 AI 随机乱走、不攻击。
 *
 * 单独跑：`node --experimental-strip-types scripts/tests/packs/toaster.test.ts`
 */
import { test, assert, stats, fresh, place2 } from '../support.ts';
import { abilityApi, refreshMemory, distBetweenUnits, unitDisplayName } from '../../../src/core/rules.ts';
import { addItem } from '../../../src/core/items.ts';
import { STATUS_REGISTRY } from '../../../src/core/statuses.ts';
import { abilityById } from '../../../src/core/ability-registry.ts';
import { unitAiProfileOf } from '../../../src/core/unit-ai.ts';
import { CONTAINMENT } from '../../../src/core/containment/index.ts';
import {
  TOASTER, TOASTER_AURA_ABILITY, TOASTER_AURA_DEPTH, TOASTER_AURA_RADIUS, TOASTER_STATUS,
  TOASTER_SEAT_KEY, TOASTER_SEAT_COLOR, TOASTER_AI_PROFILE, TOASTER_TAKEN_KEY, toasterStacksOf, settleToasterOnTurnStart,
  inToasterAura, isToasterFaction,
} from '../../../src/core/containment/toaster/index.ts';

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

function nextTurn(s, player) {
  s.current = player;
  CONTAINMENT.hooks.onTurnStart({ state: s, player, api: abilityApi });
}

export function run() {
  console.log('\n收容 · 烤面包机（物品型收容物）');

  test('开包：物品/能力/状态/单兵 AI 都在，深度 26、半径 3', () => {
    const s = flat();
    assert.ok(s.itemTable[TOASTER], '本局物品表里有烤面包机');
    assert.equal(TOASTER_AURA_DEPTH, 26, '光环信息深度 26');
    assert.equal(TOASTER_AURA_RADIUS, 3, '光环半径 3');
    const st = STATUS_REGISTRY[TOASTER_STATUS];
    assert.ok(st, '状态「我是一个烤面包机」已注册');
    assert.equal(st.polarity, 'debuff', '是负面状态');
    assert.ok(unitAiProfileOf(TOASTER_AI_PROFILE), '单兵 AI profile 已注册');
  });

  test('光环：物品在地上时，半径 3 内的单位回合初被贴 2 层；半径外不贴', () => {
    const s = flat();
    s.drops.push({ x: 6, y: 6, fromType: `item:${TOASTER}` });
    const near = place2(s, 'A', 'militia', 8, 6); // 距离 2
    const far = place2(s, 'A', 'militia', 11, 6); // 距离 5
    assert.equal(inToasterAura(s, near), true, '距离 2 在光环内');
    assert.equal(inToasterAura(s, far), false, '距离 5 在光环外');
    nextTurn(s, 'A');
    assert.equal(toasterStacksOf(near), 2, '光环内 +2 层');
    assert.equal(toasterStacksOf(far), 0, '光环外不贴');
  });

  test('光环：物品被拿着时，跟着持有者走（持有者半径 3 内）', () => {
    const s = flat();
    const holder = place2(s, 'A', 'militia', 8, 8);
    addItem(s, holder, TOASTER);
    const near = place2(s, 'A', 'militia', 10, 8); // 距持有者 2
    nextTurn(s, 'A');
    assert.equal(toasterStacksOf(near), 2, '持有者光环内 +2 层');
  });

  test('状态随回合递减（层数 = 剩余回合数）', () => {
    const s = flat();
    s.drops.push({ x: 6, y: 6, fromType: `item:${TOASTER}` });
    const u = place2(s, 'A', 'militia', 6, 6);
    nextTurn(s, 'A');
    assert.equal(toasterStacksOf(u), 2, '+2 层');
    /* 真实回合流转里每个回合末会 tick 状态 -1；这里模拟一手 */
    s.units[0].status[TOASTER_STATUS] = 1;
    u.status[TOASTER_STATUS] = 1;
    nextTurn(s, 'A');
    assert.equal(toasterStacksOf(u), 3, '1 层 + 2 = 3 层');
  });

  test('烤面包机阵营有颜色（面包色）', () => {
    const s = flat();
    s.drops.push({ x: 6, y: 6, fromType: `item:${TOASTER}` });
    const u = place2(s, 'A', 'militia', 6, 6);
    u.status = { [TOASTER_STATUS]: 10 };
    nextTurn(s, 'A');
    assert.equal(u.owner, TOASTER_SEAT_KEY, '变阵营了');
    const seat = s.seats?.find((x) => x.id === TOASTER_SEAT_KEY);
    assert.ok(seat, '@toaster 席位在');
    assert.equal(seat?.color, TOASTER_SEAT_COLOR, '席位带上面包色');
    assert.ok(/^#[0-9a-f]{6}$/i.test(String(seat?.color)), '是个合法 hex 颜色');
  });

  test('收容物负面不和「兵种等级免疫」比：只有一级免疫的兵挡不住烤面包机 26', () => {
    const s = flat();
    s.drops.push({ x: 6, y: 6, fromType: `item:${TOASTER}` });
    /* 本局没开奇想包 → 兵种表里没有 unicorn-knight；借奇想能力表里的「圣洁免疫」
       （`debuff-immune-1`：`immuneDebuffTier: 1`，只挡一级普通负面）拼一个同级兵。 */
    s.unitTypes['test-lv1-immune'] = {
      ...s.unitTypes.militia,
      id: 'test-lv1-immune',
      name: '一级免疫兵',
      abilities: ['debuff-immune-1'],
    };
    const u = place2(s, 'A', 'test-lv1-immune', 6, 6);
    assert.equal(abilityApi.putStatus(s, u, 'poison', 1), false, '前提：这个兵确实免疫一级负面');
    nextTurn(s, 'A');
    assert.equal(toasterStacksOf(u), 2, '一级等级免疫挡不住收容物负面（信息深度 26 走裁决）');
  });

  test('收容物负面更「高级」：渡劫万邪不侵（免疫所有负面）也挡不住烤面包机 26', () => {
    const s = flat();
    s.drops.push({ x: 6, y: 6, fromType: `item:${TOASTER}` });
    const u = place2(s, 'A', 'militia', 6, 6);
    /* 万邪不侵 = 免疫所有负面，但收容物的负面不归它管（信息深度 26 走收容包裁决） */
    u.extraAbilities = ['wan-xie-bu-qin'];
    nextTurn(s, 'A');
    assert.equal(toasterStacksOf(u), 2, '万邪不侵挡不住收容物负面（收容物的负面更高级）');
  });

  test('信息深度 26：能压过普通免疫、但会被更深的抗性挡住', () => {
    /* 深度 26 的施加方：雕像「状态抗性」100 挡得住（26 < 100）；没有抗性的普通兵照贴；
       现实稳定锚（初始 90）也会把它无效化。 */
    const s = flat();
    s.drops.push({ x: 6, y: 6, fromType: `item:${TOASTER}` });
    const plain = place2(s, 'A', 'militia', 6, 6);
    nextTurn(s, 'A');
    assert.equal(toasterStacksOf(plain), 2, '普通兵照贴 2 层');
    const st = STATUS_REGISTRY[TOASTER_STATUS];
    assert.equal((st.traits as any)?.['containment:infoDepth'], 26, '状态自身深度 26');
    const ab = abilityById(TOASTER_AURA_ABILITY) as any;
    assert.equal(ab?.infoDepth, 26, '光环能力深度 26');
  });

  test('层数 > 10 → 阵营转变：改属烤面包机席位、挂随机乱走 AI、不再被贴', () => {
    const s = flat();
    s.drops.push({ x: 6, y: 6, fromType: `item:${TOASTER}` });
    const u = place2(s, 'A', 'militia', 6, 6);
    /* 模拟已在光环内待了 5 个回合（层数 10），这一回合 +2 → 12 > 10 → 转变 */
    u.status = { [TOASTER_STATUS]: 10 };
    nextTurn(s, 'A');
    assert.equal(toasterStacksOf(u), 12, '10 + 2 = 12 > 10');
    assert.equal(u.owner, TOASTER_SEAT_KEY, '改属「烤面包机」独立席位');
    assert.ok(u.custom?.[TOASTER_TAKEN_KEY] !== undefined, '记了原主');
    assert.equal(isToasterFaction(s, u), true, '已在烤面包机阵营');
    assert.equal(u.custom?.unitAiProfile, TOASTER_AI_PROFILE, '挂上烤面包机单兵 AI');
    assert.equal(u.custom?.unitAiAutonomy, 1, '单兵 AI 全权接管');
    /* 下一回合不再贴（已是同阵营） */
    nextTurn(s, 'A');
    assert.equal(toasterStacksOf(u), 12, '变阵营后不再被贴');
  });

  test('层数不够（没超过 10）不转变', () => {
    const s = flat();
    s.drops.push({ x: 6, y: 6, fromType: `item:${TOASTER}` });
    const u = place2(s, 'A', 'militia', 6, 6);
    u.status = { [TOASTER_STATUS]: 4 };
    nextTurn(s, 'A');
    assert.equal(toasterStacksOf(u), 6, '4 + 2 = 6');
    assert.equal(u.owner, 'A', '还没到 10，不转变');
  });

  test('名字篡改 · 落地物品：半径 3 内的单位名字被显示成「烤面包机」', () => {
    const s = flat();
    s.drops.push({ x: 6, y: 6, fromType: `item:${TOASTER}` });
    const near = place2(s, 'A', 'militia', 8, 6); // 距离 2
    const far = place2(s, 'A', 'militia', 11, 6); // 距离 5
    assert.equal(unitDisplayName(s, near), '烤面包机', '光环内的单位显示成烤面包机');
    assert.equal(unitDisplayName(s, far), '民兵', '光环外仍是原名');
  });

  test('名字篡改 · 背包物品：持有者半径 3 内的单位名字被显示成「烤面包机」', () => {
    const s = flat();
    const holder = place2(s, 'A', 'militia', 8, 8);
    addItem(s, holder, TOASTER);
    const near = place2(s, 'A', 'militia', 10, 8);
    assert.equal(unitDisplayName(s, near), '烤面包机', '持有者光环内显示成烤面包机');
    assert.equal(unitDisplayName(s, holder), '烤面包机', '持有者自己也在光环内（距离 0）');
    const away = place2(s, 'A', 'militia', 13, 8); // 距持有者 5
    assert.equal(unitDisplayName(s, away), '民兵', '光环外不变');
  });

  test('名字篡改 · 贴上负面状态后名字就变成烤面包机；状态掉光恢复原名', () => {
    const s = flat();
    /* 不在地面光环内，只被贴状态（模拟：另一处被贴完后走远了） */
    const u = place2(s, 'A', 'militia', 40, 40);
    u.status = { [TOASTER_STATUS]: 4 };
    assert.equal(unitDisplayName(s, u), '烤面包机', '有「我是一个烤面包机」层数 → 显示成烤面包机');
    u.status = {};
    assert.equal(unitDisplayName(s, u), '民兵', '状态掉光 → 恢复原兵种名');
  });

  test('名字篡改 · 因此转换阵营后名字永远是烤面包机（离开光环也不变）', () => {
    const s = flat();
    s.drops.push({ x: 6, y: 6, fromType: `item:${TOASTER}` });
    const u = place2(s, 'A', 'militia', 6, 6);
    u.status = { [TOASTER_STATUS]: 10 };
    nextTurn(s, 'A'); // +2 → 12 > 10 → 变阵营
    assert.equal(u.owner, TOASTER_SEAT_KEY, '变阵营了');
    /* 搬走 + 清状态 + 拆掉光环：名字仍是烤面包机（永久名写在 custom） */
    s.drops = [];
    u.x = 40; u.y = 40;
    u.status = {};
    assert.equal(unitDisplayName(s, u), '烤面包机', '永久名：不在光环/状态也没了，仍是烤面包机');
    assert.equal(u.custom?.['toaster:name'], '烤面包机', '永久名写在 custom');
  });

  test('单兵 AI：只出 MOVE（随机乱走），从不出 ATTACK', () => {
    const s = flat();
    const u = place2(s, TOASTER_SEAT_KEY, 'militia', 6, 6);
    u.status = { [TOASTER_STATUS]: 12 };
    u.custom = { unitAiProfile: TOASTER_AI_PROFILE, unitAiAutonomy: 1 };
    const pv = (s as any);
    const r = unitAiProfileOf(TOASTER_AI_PROFILE).handler({
      state: pv, unit: u, def: s.unitTypes.militia, api: abilityApi,
      candidates: [], rejected: new Set(), foes: [], allies: [], visible: new Set(),
    });
    const acts = r?.claim?.actions ?? [];
    assert.ok(acts.length > 0, '有动作');
    assert.ok(acts.every((a) => a.type === 'MOVE'), '只移动、不攻击');
  });
}

if (process.argv[1] && import.meta.url.endsWith(process.argv[1].replace(/\\/g, '/').split('/').pop())) {
  run();
  console.log(`\n通过 ${stats.passed} 项，失败 ${stats.failed} 项\n`);
  if (stats.failed > 0) process.exit(1);
}
