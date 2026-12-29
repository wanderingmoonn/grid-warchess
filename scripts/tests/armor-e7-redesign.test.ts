/**
 * 时代 7 装甲时代（E7）先满甲再减法（HWS 套壳）× 6 槽位重构回归测试。
 */

import assert from 'node:assert/strict';
import { DEFAULT_CONFIG, createMatch } from '../../src/core/setup.ts';
import { effectiveStats, unitLayer } from '../../src/core/rules.ts';
import {
  ARMOR_SLOT_NAMES,
  MODULES,
  devicesOf,
  doMount,
  doUnmount,
  extraHpCap,
  isArmorSlot,
  moduleSpecText,
  modulesOf,
  weaponsOf,
} from '../../src/core/armor.ts';
import { SLOT_NAMES } from '../../src/core/items.ts';
import { refundArmorInRoomState } from '../../src/core/armor-refund.ts';
import type { GameState, Unit } from '../../src/core/types.ts';
import { E7_MECHA_UNIT_SPECS } from '../../src/ui/angled-units-e7-mecha.ts';
import { hasAngledUnitArt } from '../../src/ui/angled-units.ts';
import { combatModel } from '../../src/ui/combat-art.ts';
import { travelKind } from '../../src/ui/march.ts';

let passed = 0;
let failed = 0;

function check(name: string, fn: () => void): void {
  try {
    fn();
    passed += 1;
    console.log(`  ok   ${name}`);
  } catch (err) {
    failed += 1;
    console.log(`  FAIL ${name}\n       ${err instanceof Error ? err.message : String(err)}`);
  }
}

function setupE7Sandbox(): { s: GameState; place: (type: string, x: number, y: number) => Unit } {
  const s = createMatch(
    {
      ...DEFAULT_CONFIG,
      size: 14,
      expansionIds: ['armor-era7', 'pack-contemporary'],
      godMode: true,
    },
    202607,
  );
  s.units = [];
  s.players.A.gold = 9999;
  let seq = 1;
  const place = (type: string, x: number, y: number): Unit => {
    const def = s.unitTypes[type]!;
    const u: Unit = {
      id: `e7_${seq++}`,
      type,
      owner: 'A',
      x,
      y,
      hp: def.maxHp,
      moved: false,
      acted: false,
      attacksLeft: 1,
      kills: 0,
    };
    s.units.push(u);
    return u;
  };
  place('armor_dock', 6, 6);
  place('armor_coal', 4, 6);
  place('armor_coal', 4, 7);
  place('armor_coal', 4, 8);
  return { s, place };
}

console.log('\n时代 7 装甲时代（E7）6 槽位与 HWS 分层美术回归测试');

check('6 大模块化槽位定义与中文名口径统一', () => {
  assert.deepEqual([...ARMOR_SLOT_NAMES], ['main', 'sub', 'plate', 'pack', 'system', 'device']);
  for (const slot of ARMOR_SLOT_NAMES) {
    assert.equal(isArmorSlot(slot), true, `应识别装甲槽位: ${slot}`);
  }
  assert.equal(SLOT_NAMES.main, '主武器');
  assert.equal(SLOT_NAMES.sub, '副武器 / 盾');
  assert.equal(SLOT_NAMES.plate, '外甲');
  assert.equal(SLOT_NAMES.pack, '推进背包');
  assert.equal(SLOT_NAMES.system, '内置系统');
  assert.equal(SLOT_NAMES.device, '外加装备');
});

check('「隼」默认地面 5 移速，装喷射飞翼背包后升空至空中层并 +2 移速，卸下后恢复地面', () => {
  const { s, place } = setupE7Sandbox();
  const hawk = place('armor_hawk', 6, 5);
  assert.equal(unitLayer(s, hawk), 'ground', '裸机隼应在地面层');
  assert.equal(effectiveStats(s, hawk).move, 5, '裸机隼基础移速 5');

  const m1 = doMount(s, hawk.id, 'wingpack');
  assert.equal(m1.ok, true, m1.ok ? '' : m1.reason);
  assert.equal(unitLayer(s, hawk), 'air', '装喷射飞翼后应升空至空中层');
  assert.equal(effectiveStats(s, hawk).move, 7, '装喷射飞翼后移速应为 7');

  const u1 = doUnmount(s, hawk.id, 'wingpack');
  assert.equal(u1.ok, true, u1.ok ? '' : u1.reason);
  assert.equal(unitLayer(s, hawk), 'ground', '卸下喷射飞翼后应回落地面层');
  assert.equal(effectiveStats(s, hawk).move, 5);
});

check('「隼」6 槽满配：机炮 + 轻盾 + 流线外甲 + 飞翼背包 + 火控芯片 + 蜂群无人机舱', () => {
  const { s, place } = setupE7Sandbox();
  const hawk = place('armor_hawk', 6, 5);
  for (const id of ['autocannon', 'lightshield', 'lightframe', 'wingpack', 'radar', 'dronebay']) {
    const res = doMount(s, hawk.id, id);
    assert.equal(res.ok, true, `隼应可装配 ${id}: ${res.ok ? '' : res.reason}`);
  }
  assert.equal(modulesOf(hawk).length, 6);
  assert.equal(
    extraHpCap(s, hawk),
    (MODULES.lightshield.extraHp ?? 0) + (MODULES.lightframe.extraHp ?? 0) + (MODULES.radar.extraHp ?? 0),
    '轻盾 + 流线外甲 + 火控芯片额外生命合计',
  );
  assert.equal(
    effectiveStats(s, hawk).armor,
    s.unitTypes.armor_hawk!.armor +
      (MODULES.lightshield.armor ?? 0) +
      (MODULES.lightframe.armor ?? 0) +
      (MODULES.wingpack.armor ?? 0),
    '基础护甲 + 轻盾 + 流线外甲 + 飞翼背包',
  );
  assert.equal(devicesOf(hawk).length, 0, '被动召唤舱不应误入主动设备按钮列表');
});

check('「砧」6 槽满配：反甲炮 + 防爆塔盾 + 反应甲 + 矢量背包 + 护盾核 + 肩挂微导弹巢', () => {
  const { s, place } = setupE7Sandbox();
  const anvil = place('armor_anvil', 6, 5);
  for (const id of ['antitank', 'towershield', 'reactive', 'booster', 'shieldgen', 'pod_missile']) {
    const res = doMount(s, anvil.id, id);
    assert.equal(res.ok, true, `砧应可装配 ${id}: ${res.ok ? '' : res.reason}`);
  }
  assert.equal(modulesOf(anvil).length, 6);
  assert.equal(
    extraHpCap(s, anvil),
    (MODULES.towershield.extraHp ?? 0) + (MODULES.reactive.extraHp ?? 0) + (MODULES.shieldgen.extraHp ?? 0),
    '塔盾 + 反应甲 + 护盾核额外生命合计',
  );
  const wIds = weaponsOf(anvil).map((w) => w.id);
  assert.equal(wIds.includes('antitank'), true);
  assert.equal(wIds.includes('pod_missile'), true, '肩挂微导弹巢应作为武器接入开火系统');
  assert.equal(devicesOf(anvil).length, 0, '武器型外加装备不应误入主动设备列表');
});

check('「炉」支持 1/1/1/1/2/2 共 8 格装配，主动整备臂与被动蜂群舱共存且精确分流', () => {
  const { s, place } = setupE7Sandbox();
  const forge = place('armor_forge', 6, 5);
  for (const id of ['flamer', 'maghammer', 'composite', 'radarpack', 'shieldgen', 'jammer', 'servicerig', 'dronebay']) {
    const res = doMount(s, forge.id, id);
    assert.equal(res.ok, true, `炉应可装配 ${id}: ${res.ok ? '' : res.reason}`);
  }
  assert.equal(modulesOf(forge).length, 8);
  assert.equal(
    extraHpCap(s, forge),
    (MODULES.composite.extraHp ?? 0) + (MODULES.radarpack.extraHp ?? 0) + (MODULES.shieldgen.extraHp ?? 0),
    '复合重甲 + 雷达背箱 + 护盾核额外生命合计',
  );
  assert.equal(MODULES.reactive.ciws, 18, '爆炸反应装甲应实际接入远程减伤 ciws');
  assert.equal(MODULES.skirts.splashCut, 1, '防爆裙板应实际接入 100% 溅射免疫');
  assert.ok(MODULES.jammer.aura && MODULES.jammer.aura.foeAtkPct! > 0, '电子压制核应实际接入削弱敌军光环');
  assert.equal(MODULES.jammer.aura!.foeArmor, -4, '电子压制核减甲必须为负数以通过 auras.ts 校验');
  assert.ok(moduleSpecText(MODULES.jammer).includes('敌军护甲 −4'), '电子压制核面板文本应展示 敌军护甲 −4 而非双重负号');
  const foeTank = place('armor_anvil', 8, 5);
  foeTank.owner = 'B';
  assert.equal(
    effectiveStats(s, foeTank).armor,
    s.unitTypes['armor_anvil']!.armor - 4,
    '电子压制核减甲在半径 3 内应真实扣减敌军 4 点护甲',
  );
  assert.deepEqual(
    devicesOf(forge).map((d) => d.id),
    ['servicerig'],
    '仅主动整备臂进入 devicesOf',
  );
});

check('旧房间装甲回收逻辑完整退还新增 5 件 E7 模块及 pack 槽位金币', () => {
  const { s, place } = setupE7Sandbox();
  const hawk = place('armor_hawk', 6, 5);
  const anvil = place('armor_anvil', 7, 6);
  const forge = place('armor_forge', 6, 7);
  for (const [u, mods] of [
    [hawk, ['lightshield', 'wingpack']],
    [anvil, ['towershield', 'pod_missile']],
    [forge, ['radarpack']],
  ] as const) {
    for (const id of mods) {
      const r = doMount(s, u.id, id);
      assert.equal(r.ok, true, r.ok ? '' : r.reason);
    }
  }
  const expectedModGold =
    MODULES.lightshield.cost +
    MODULES.wingpack.cost +
    MODULES.towershield.cost +
    MODULES.pod_missile.cost +
    MODULES.radarpack.cost;
  const refunded = refundArmorInRoomState(s);
  assert.equal(refunded.changed, true);
  assert.equal(refunded.byPlayer.A?.modules, 5);
  assert.equal(refunded.byPlayer.A?.moduleGold, expectedModGold);
});

check('E7 三台主力机甲均完成 HWS 分层美术、战斗动画与步行步态注册', () => {
  for (const id of ['armor_hawk', 'armor_anvil', 'armor_forge']) {
    assert.ok(E7_MECHA_UNIT_SPECS[id], `缺少 E7_MECHA_UNIT_SPECS: ${id}`);
    assert.equal(hasAngledUnitArt(id), true, `缺少斜俯视美术注册: ${id}`);
    assert.ok(combatModel(id), `缺少战斗动画注册: ${id}`);
    assert.equal(travelKind(id), 'foot', `行军步态应为双足机甲步行: ${id}`);
  }
  assert.ok(combatModel('armor_drone'), '缺少装甲无人机战斗动画注册');
});

console.log(`\n通过 ${passed} 项，失败 ${failed} 项\n`);
if (failed > 0) process.exit(1);
