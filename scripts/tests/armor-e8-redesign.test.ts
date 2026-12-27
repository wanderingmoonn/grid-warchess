/**
 * 时代 8 聚变时代（E8）先满甲再减法（HWS 套壳）× 6 槽位与全 9 单位动效回归测试。
 */

import assert from 'node:assert/strict';
import { DEFAULT_CONFIG, createMatch } from '../../src/core/setup.ts';
import { applyAction, effectiveStats, unitLayer } from '../../src/core/rules.ts';
import { playerView } from '../../src/core/fog.ts';
import {
  MODULES,
  devicesOf,
  doMount,
  doUnmount,
  extraHpCap,
  modulesOf,
  weaponsOf,
} from '../../src/core/armor.ts';
import { ARMOR_UNITS, ARMOR8_UNITS } from '../../src/core/armor-expansion.ts';
import type { GameState, Unit } from '../../src/core/types.ts';
import { E8_MECHA_UNIT_SPECS } from '../../src/ui/angled-units-e8-mecha.ts';
import { E8_SUPPORT_UNIT_SPECS } from '../../src/ui/angled-units-e8-support.ts';
import { hasAngledUnitArt } from '../../src/ui/angled-units.ts';
import { combatModel } from '../../src/ui/combat-art.ts';
import { travelKind } from '../../src/ui/march.ts';
import { isEarlyStructure } from '../../src/ui/combat-reaction.ts';
import { detailCardHtml } from '../../src/ui/panel.ts';
import { godItemsHtml } from '../../src/ui/god-panel.ts';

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

function setupE8Sandbox(): { s: GameState; place: (type: string, x: number, y: number) => Unit } {
  const s = createMatch(
    {
      ...DEFAULT_CONFIG,
      size: 16,
      expansionIds: ['pack-contemporary', 'armor-era7', 'armor-era8'],
      godMode: true,
    },
    202608,
  );
  s.units = [];
  s.players.A.gold = 99999;
  let seq = 1;
  const place = (type: string, x: number, y: number): Unit => {
    const def = s.unitTypes[type]!;
    const u: Unit = {
      id: `e8_${seq++}`,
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
  place('armor_yard', 6, 6);
  place('armor_fusion', 3, 6);
  place('armor_fusion', 3, 7);
  place('armor_fusion', 3, 8);
  return { s, place };
}

console.log('\n时代 8 聚变时代（E8）6 槽位、HWS 分层美术与全 9 单位覆盖率回归测试');

check('「塔」支持 2主+1副+2甲+1背+2统+1外共 9 格满配，装反重力悬浮后 2×2 泰坦升空且卸下回落', () => {
  const { s, place } = setupE8Sandbox();
  const tower = place('armor_tower', 7, 6);
  assert.equal(unitLayer(s, tower), 'ground', '裸机塔应在地面层');

  for (const id of ['railgun', 'plasmacannon', 'towershield', 'structlayer', 'phasearmor', 'antigrav', 'aegisdome', 'overload', 'lance']) {
    const res = doMount(s, tower.id, id);
    assert.equal(res.ok, true, `塔应可装配 ${id}: ${res.ok ? '' : res.reason}`);
  }
  assert.equal(modulesOf(tower).length, 9);
  assert.equal(unitLayer(s, tower), 'air', '装反重力悬浮后塔应升空至空中层');
  assert.equal(weaponsOf(tower).length, 2, '双主炮均应接入武器表');
  assert.equal(
    extraHpCap(s, tower),
    (MODULES.towershield.extraHp ?? 0) + (MODULES.structlayer.extraHp ?? 0) + (MODULES.phasearmor.extraHp ?? 0),
    '塔盾 + 结构强化层 + 相位装甲额外生命合计',
  );
  assert.deepEqual(devicesOf(tower).map((d) => d.id), ['lance']);

  const u = doUnmount(s, tower.id, 'antigrav');
  assert.equal(u.ok, true, u.ok ? '' : u.reason);
  assert.equal(unitLayer(s, tower), 'ground', '卸下反重力悬浮后塔应回落地面层');

  // 校验反导穹顶（半径 5、敌攻 −28%、友甲 +10）在远距 E8 战场真实生效
  assert.equal(MODULES.aegisdome.aura?.radius, 5);
  assert.equal(MODULES.aegisdome.aura?.foeAtkPct, 0.28);
  assert.equal(MODULES.aegisdome.aura?.allyArmor, 10);
  const allyAt5 = place('armor_hunter', 13, 6); // 距 2×2 塔右缘 (8,6) 曼哈顿 5 格
  assert.equal(
    effectiveStats(s, allyAt5).armor,
    s.unitTypes['armor_hunter']!.armor + 10,
    '反导穹顶半径 5 处友军应获 +10 护甲',
  );
  const foeAt5 = place('armor_hunter', 13, 7);
  foeAt5.owner = 'B';
  assert.equal(
    effectiveStats(s, foeAt5).atk,
    Math.round(s.unitTypes['armor_hunter']!.atk * (1 - 0.28)),
    '反导穹顶半径 5 处敌军应受 −28% 攻击削弱',
  );
});

check('「蜂群母体」支持 0主+1副+1甲+1背+1统+3外共 7 格满配，被动重装母舱与主动轨道/护盾设备精确分流', () => {
  const { s, place } = setupE8Sandbox();
  const swarm = place('armor_swarm', 6, 5);
  assert.equal(unitLayer(s, swarm), 'air', '蜂群母体默认为空中单位');

  for (const id of ['micromissile', 'reactorveil', 'vector', 'aegisdome', 'heavybay', 'lance', 'shieldproj']) {
    const res = doMount(s, swarm.id, id);
    assert.equal(res.ok, true, `蜂群母体应可装配 ${id}: ${res.ok ? '' : res.reason}`);
  }
  assert.equal(modulesOf(swarm).length, 7);
  assert.deepEqual(
    devicesOf(swarm).map((d) => d.id),
    ['lance', 'shieldproj'],
    '仅主动设备进 devicesOf，被动召唤舱不占主动按钮',
  );
});

check('「猎手」支持 1主+2副+1甲+1背+1统+2外共 8 格满配，高机动悬浮与双副武/双外挂协同正常', () => {
  const { s, place } = setupE8Sandbox();
  const hunter = place('armor_hunter', 6, 5);
  assert.equal(unitLayer(s, hunter), 'air');
  assert.equal(effectiveStats(s, hunter).move, 7);

  for (const id of ['plasmaedge', 'lightshield', 'micromissile', 'structlayer', 'sprint', 'targeting', 'phasestep', 'heavybay']) {
    const res = doMount(s, hunter.id, id);
    assert.equal(res.ok, true, `猎手应可装配 ${id}: ${res.ok ? '' : res.reason}`);
  }
  assert.equal(modulesOf(hunter).length, 8);
  assert.equal(
    extraHpCap(s, hunter),
    (MODULES.lightshield.extraHp ?? 0) + (MODULES.structlayer.extraHp ?? 0),
    '轻盾 + 结构强化层额外生命合计',
  );
  assert.equal(weaponsOf(hunter).length, 2, '等离子刃 + 微型导弹巢双武器就绪');
  assert.deepEqual(devicesOf(hunter).map((d) => d.id), ['phasestep']);
});

check('时代 7 与时代 8 全 18 个单位 100% 具备斜俯视美术、战斗/行军动效及建筑受击判定', () => {
  for (const id of ['armor_tower', 'armor_swarm', 'armor_hunter']) {
    assert.ok(E8_MECHA_UNIT_SPECS[id], `缺少 E8_MECHA_UNIT_SPECS: ${id}`);
  }
  for (const id of ['armor_fusion', 'armor_yard', 'armor_cmd', 'armor_forge8', 'armor_food8', 'armor_drone2']) {
    assert.ok(E8_SUPPORT_UNIT_SPECS[id], `缺少 E8_SUPPORT_UNIT_SPECS: ${id}`);
  }
  for (const def of [...ARMOR_UNITS, ...ARMOR8_UNITS]) {
    assert.equal(hasAngledUnitArt(def.id), true, `缺少斜俯视美术: ${def.id}`);
    if (def.category === 'building') {
      assert.equal(isEarlyStructure(def.id), true, `建筑未接入建筑受击判定: ${def.id}`);
    } else {
      assert.ok(combatModel(def.id), `缺少战斗动画注册: ${def.id}`);
      assert.ok(travelKind(def.id), `缺少行军步态注册: ${def.id}`);
    }
  }
});

check('上帝模式：选中装甲素体时「基础信息」直达装配、「背包 / 装备」完整展示 6 槽免费直装且支持蓝方素体', () => {
  const s = createMatch(
    {
      ...DEFAULT_CONFIG,
      size: 16,
      expansionIds: ['pack-contemporary', 'armor-era7', 'armor-era8'],
      godMode: true,
    },
    202609,
  );
  // 故意不放装配坞、不放电厂、清零金币，且在 A 回合选中 B 方素体
  s.units = [];
  s.current = 'A';
  s.players.A.gold = 0;
  s.players.B.gold = 0;
  const def = s.unitTypes.armor_tower!;
  const blueTower: Unit = {
    id: 'god_b_tower',
    type: 'armor_tower',
    owner: 'B',
    x: 6,
    y: 6,
    hp: def.maxHp,
    moved: false,
    acted: false,
    attacksLeft: 1,
    kills: 0,
  };
  s.units.push(blueTower);

  // 1) 基础信息页：插槽行自带「装配 →」跳转按钮
  const baseHtml = detailCardHtml(
    {
      view: playerView(s, 'A'),
      me: null,
      selectedUnit: blueTower,
      selectedCityId: null,
      selectedCampId: null,
      selectedTile: null,
      unitTab: 'base',
    },
    true,
  );
  assert.match(baseHtml, /data-act="unit-tab" data-tab="pack"[^>]*>装配 →<\/button>/, '基础信息插槽行应有直达装配按钮');

  // 2) 背包 / 装备页：上帝模式不再隐藏 armorBlock，按钮为免费且不 disabled，且按 6 槽顺序排列
  const packHtml = detailCardHtml(
    {
      view: playerView(s, 'A'),
      me: null,
      selectedUnit: blueTower,
      selectedCityId: null,
      selectedCampId: null,
      selectedTile: null,
      unitTab: 'pack',
    },
    true,
  );
  assert.ok(packHtml.includes('上帝模式直装'), '上帝模式装配块应标明免费直装');
  const mountBtns = [...packHtml.matchAll(/<button[^>]*data-act="mount" data-mod="([^"]+)"[^>]*>/g)];
  assert.ok(mountBtns.length > 0, '上帝模式应列出可装模块按钮');
  assert.equal(
    mountBtns.some((m) => /\bdisabled\b/.test(m[0])),
    false,
    '上帝模式无坞无电无金且跨阵营时可装按钮不应被禁用',
  );
  const slotOrder = ['main', 'sub', 'plate', 'pack', 'system', 'device'];
  const ranks = mountBtns.map((m) => slotOrder.indexOf(MODULES[m[1]!]!.slot));
  for (let i = 1; i < ranks.length; i += 1) {
    assert.ok(ranks[i]! >= ranks[i - 1]!, '候选模块应按 主→副→甲→背→统→外 顺序排列');
  }

  // 3) 实际走 applyAction MOUNT / UNMOUNT：B 方素体在 A 回合免费装拆成功、不锁行动、不扣金币
  const mounted = applyAction(s, { type: 'MOUNT', unitId: blueTower.id, moduleId: 'railgun' });
  assert.equal(mounted.ok, true, mounted.ok ? '' : mounted.reason);
  const afterMount = mounted.state.units.find((u) => u.id === blueTower.id)!;
  assert.deepEqual(modulesOf(afterMount), ['railgun']);
  assert.equal(afterMount.acted, false, '上帝模式装配不消耗本回合');
  assert.equal(mounted.state.players.B.gold, 0, '上帝模式装配不扣金币');

  const packAfterMount = detailCardHtml(
    {
      view: playerView(mounted.state, 'A'),
      me: null,
      selectedUnit: afterMount,
      selectedCityId: null,
      selectedCampId: null,
      selectedTile: null,
      unitTab: 'pack',
    },
    true,
  );
  const unmountBtn = packAfterMount.match(/<button[^>]*data-act="unmount" data-mod="railgun"[^>]*>/);
  assert.ok(unmountBtn, '已装模块应出现拆卸按钮');
  assert.equal(/\bdisabled\b/.test(unmountBtn[0]), false, '上帝模式拆卸按钮不应被禁用');

  const unmounted = applyAction(mounted.state, { type: 'UNMOUNT', unitId: blueTower.id, moduleId: 'railgun' });
  assert.equal(unmounted.ok, true, unmounted.ok ? '' : unmounted.reason);
  assert.deepEqual(modulesOf(unmounted.state.units.find((u) => u.id === blueTower.id)!), []);

  // 4) 上帝面板「物品增删」页：选中装甲素体时应展示「打开插槽装配 →」入口与槽位前缀
  const itemsHtml = godItemsHtml({
    state: s,
    side: 'A',
    brush: { kind: 'none' },
    pack: '',
    era: 0,
    cityEra: 1,
    pickedRank: null,
    pickedUnit: { id: blueTower.id, name: def.name },
    pickedItems: [],
    selection: null,
    running: false,
    round: 1,
    result: '',
    speed: 0,
    speedNames: ['慢', '快'],
    log: [],
    play: null,
    myTurn: true,
    passing: false,
    fogView: 'off',
    query: '',
    latitude: 0,
  });
  assert.ok(itemsHtml.includes('data-act="god-open-armor"'), '物品增删页选中装甲素体时应提供直达插槽装配按钮');
  assert.match(itemsHtml, /＋\[主\] /, '物品增删页的装甲模块芯片应标注槽位前缀');
});

check('装甲装配 UI：顶部先选插槽卡格、下方聚焦当前槽位装备与拆卸，且按素体动态隐藏无用槽位', () => {
  const s = createMatch(
    {
      ...DEFAULT_CONFIG,
      size: 16,
      expansionIds: ['pack-contemporary', 'armor-era7', 'armor-era8'],
      godMode: true,
    },
    202610,
  );
  s.units = [];
  const towerDef = s.unitTypes.armor_tower!;
  const tower: Unit = {
    id: 'ui_tower',
    type: 'armor_tower',
    owner: 'A',
    x: 5,
    y: 5,
    hp: towerDef.maxHp,
    moved: false,
    acted: false,
    attacksLeft: 1,
    kills: 0,
  };
  const swarmDef = s.unitTypes.armor_swarm!;
  const swarm: Unit = {
    id: 'ui_swarm',
    type: 'armor_swarm',
    owner: 'A',
    x: 8,
    y: 5,
    hp: swarmDef.maxHp,
    moved: false,
    acted: false,
    attacksLeft: 1,
    kills: 0,
  };
  s.units.push(tower, swarm);

  // 1) 重塔选「外甲」槽：顶部 6 张插槽卡，外甲卡高亮；下方候选只出现 plate 槽模块
  const plateHtml = detailCardHtml(
    {
      view: playerView(s, 'A'),
      me: null,
      selectedUnit: tower,
      selectedCityId: null,
      selectedCampId: null,
      selectedTile: null,
      unitTab: 'pack',
      armorSlot: 'plate',
    },
    true,
  );
  const slotCards = [...plateHtml.matchAll(/class="armor-slot-card[^"]*" data-act="armor-slot" data-slot="([^"]+)"/g)];
  assert.deepEqual(
    slotCards.map((m) => m[1]),
    ['main', 'sub', 'plate', 'pack', 'system', 'device'],
    '重塔应渲染全部 6 个插槽卡',
  );
  assert.match(
    plateHtml,
    /class="armor-slot-card active" data-act="armor-slot" data-slot="plate"/,
    '选中外甲时外甲插槽卡应高亮',
  );
  const plateCandidates = [...plateHtml.matchAll(/data-act="mount" data-mod="([^"]+)"/g)].map((m) => m[1]!);
  assert.ok(plateCandidates.length > 0, '外甲槽应列出可选外甲模块');
  assert.equal(
    plateCandidates.every((id) => MODULES[id]?.slot === 'plate'),
    true,
    `选中外甲槽时下方只应出现外甲模块，实际：${plateCandidates.join(',')}`,
  );

  // 2) 装上一件外甲后，外甲插槽卡预览应显示模块名且状态变为 1/2
  const m1 = applyAction(s, { type: 'MOUNT', unitId: tower.id, moduleId: 'structlayer' });
  assert.equal(m1.ok, true);
  const towerAfter = m1.state.units.find((u) => u.id === tower.id)!;
  const plateAfterHtml = detailCardHtml(
    {
      view: playerView(m1.state, 'A'),
      me: null,
      selectedUnit: towerAfter,
      selectedCityId: null,
      selectedCampId: null,
      selectedTile: null,
      unitTab: 'pack',
      armorSlot: 'plate',
    },
    true,
  );
  assert.ok(plateAfterHtml.includes('1/2'), '外甲卡应更新为 1/2');
  assert.ok(plateAfterHtml.includes('结构强化层'), '外甲卡应直接预览已装模块名');
  assert.ok(plateAfterHtml.includes('data-act="unmount" data-mod="structlayer"'), '聚焦外甲槽时可直接拆卸当前槽模块');

  // 3) 蜂群母体（无主武器槽）：不画无用的 main 卡，传入 main 时自动回退到首个可用槽 sub
  const swarmHtml = detailCardHtml(
    {
      view: playerView(s, 'A'),
      me: null,
      selectedUnit: swarm,
      selectedCityId: null,
      selectedCampId: null,
      selectedTile: null,
      unitTab: 'pack',
      armorSlot: 'main',
    },
    true,
  );
  const swarmCards = [...swarmHtml.matchAll(/class="armor-slot-card[^"]*" data-act="armor-slot" data-slot="([^"]+)"/g)].map(
    (m) => m[1]!,
  );
  assert.deepEqual(swarmCards, ['sub', 'plate', 'pack', 'system', 'device'], '蜂群母体不显示空的主武器槽');
  assert.match(
    swarmHtml,
    /class="armor-slot-card active" data-act="armor-slot" data-slot="sub"/,
    '蜂群母体自动聚焦首个可用槽位（副武/盾）',
  );
});

console.log(`\n通过 ${passed} 项，失败 ${failed} 项\n`);
if (failed > 0) process.exit(1);
