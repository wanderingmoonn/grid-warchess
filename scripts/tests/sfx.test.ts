/**
 * 战斗与 UI 音效引擎 + 美术桥接单元测试（无浏览器依赖，纯 Node 运行）。
 */

import assert from 'node:assert/strict';
import { UNIT_TYPES } from '../../src/core/config.ts';
import { applyLevelToConfig, levelById } from '../../src/core/level.ts';
import { battleResultTrack, bgmTrackForState, getBgmCatalog, hasVisibleShadow } from '../../src/ui/bgm.ts';
import { createMatch, DEFAULT_CONFIG } from '../../src/core/setup.ts';
import {
  classifyArmorWeaponModuleSfx,
  classifyImpactSurface,
  classifyMoveSfx,
  classifyWeaponSfx,
  getSfxVolume,
  playActionSfx,
  playCombatSfx,
  playMoveSfx,
  playSfx,
  setSfxVolume,
  sfxLabel,
  subscribeSfx,
} from '../../src/ui/sfx.ts';
import { LANCE_KIND, MODULES } from '../../src/core/armor.ts';
import { combatModel } from '../../src/ui/combat-art.ts';
import { armorE7Moves, armorE8Moves, armorWeaponModelId } from '../../src/ui/combat-expansions-extra.ts';
import { unitArtIdOf } from '../../src/ui/unit-art-bridge.ts';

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

console.log('\n战斗与 UI 音效引擎测试');

check('音量读写、边界钳制、文案与订阅回调正常', () => {
  let notified = 0;
  const unsub = subscribeSfx(() => {
    notified += 1;
  });
  setSfxVolume(0.7);
  assert.equal(getSfxVolume(), 0.7);
  assert.equal(sfxLabel(0.7), '音效 70%');
  setSfxVolume(1.8);
  assert.equal(getSfxVolume(), 1);
  setSfxVolume(-0.3);
  assert.equal(getSfxVolume(), 0);
  assert.equal(sfxLabel(0), '音效 关');
  setSfxVolume(0.7);
  unsub();
  assert.ok(notified >= 4);
});

check('九大兵器家族分类覆盖原版与全部主力扩展', () => {
  assert.equal(classifyWeaponSfx('militia', UNIT_TYPES.militia), 'blade');
  assert.equal(classifyWeaponSfx('knight', UNIT_TYPES.knight), 'blade');
  assert.equal(classifyWeaponSfx('archer', UNIT_TYPES.archer), 'bow');
  assert.equal(classifyWeaponSfx('crossbowman', { range: 2, era: 2 }), 'bow');
  assert.equal(classifyWeaponSfx('musketeer', { range: 2, era: 3 }), 'gun');
  assert.equal(classifyWeaponSfx('rifleman', UNIT_TYPES.rifleman), 'gun');
  assert.equal(classifyWeaponSfx('commando', UNIT_TYPES.commando), 'burst');
  assert.equal(classifyWeaponSfx('tank', UNIT_TYPES.tank), 'cannon');
  assert.equal(classifyWeaponSfx('artillery', UNIT_TYPES.artillery), 'cannon');
  assert.equal(classifyWeaponSfx('ram', { range: 1, era: 1 }), 'blunt');
  assert.equal(classifyWeaponSfx('archmage', { range: 2, era: 4 }), 'magic');
  assert.equal(classifyWeaponSfx('sword-cultivator', { range: 1, era: 2 }), 'qi');
  assert.equal(classifyWeaponSfx('orbital_cruiser', { range: 3, era: 7 }), 'beam');
});

check('六类行军机动方式分类准确（步/骑/机/海/空/修真）', () => {
  assert.equal(classifyMoveSfx('militia', UNIT_TYPES.militia), 'foot');
  assert.equal(classifyMoveSfx('knight', UNIT_TYPES.knight), 'hoof');
  assert.equal(classifyMoveSfx('tank', UNIT_TYPES.tank), 'mech');
  assert.equal(classifyMoveSfx('frigate', { abilities: ['naval-surface'] }), 'water');
  assert.equal(classifyMoveSfx('fighter', { layer: 'air', flight: true }), 'air');
  assert.equal(classifyMoveSfx('sword-cultivator', { era: 2 }), 'qi');
});

check('词边界防串音：军团/碉堡/巡洋舰/工兵/陆舰/修真法器不误判', () => {
  // 移动防串音：engineer 不撞 engine，combat-engineer/battery 不撞 bat，ind_landship 不撞 ship
  assert.equal(classifyMoveSfx('engineer', UNIT_TYPES.engineer), 'foot');
  assert.equal(classifyMoveSfx('combat-engineer', { era: 3 }), 'foot');
  assert.equal(classifyMoveSfx('battery', { era: 3, category: 'building' }), 'foot');
  assert.equal(classifyMoveSfx('ind_landship', { era: 4 }), 'mech');
  assert.equal(classifyMoveSfx('mod_dragonsteeth', { era: 5, category: 'building' }), 'foot');
  // 武器防串音：ion / pill / cruiser / 长柄冷兵器
  assert.equal(classifyWeaponSfx('anc_legionary', { era: 1, range: 1 }), 'blade');
  assert.equal(classifyWeaponSfx('gp_bastion', { era: 3, range: 3 }), 'gun');
  assert.equal(classifyWeaponSfx('illusionist', { era: 3, range: 3 }), 'magic');
  assert.equal(classifyWeaponSfx('ct_pillbox', { era: 6, range: 4 }), 'burst');
  assert.equal(classifyWeaponSfx('ind_pillbox', { era: 4, range: 3 }), 'burst');
  assert.equal(classifyWeaponSfx('nv_cruiser', { era: 5, abilities: ['naval-surface'], range: 4 }), 'cannon');
  assert.equal(classifyWeaponSfx('nv_battlecruiser', { era: 5, abilities: ['naval-surface'], range: 5 }), 'cannon');
  assert.equal(classifyWeaponSfx('cnt_mbt', { era: 6, range: 3 }), 'cannon');
  assert.equal(classifyWeaponSfx('cnt_sph', { era: 6, range: 6 }), 'cannon');
  assert.equal(classifyWeaponSfx('spearman', UNIT_TYPES.spearman), 'blade');
  assert.equal(classifyWeaponSfx('halberdier', UNIT_TYPES.halberdier), 'blade');
  assert.equal(classifyWeaponSfx('cultivation-artifact-wood', { era: 3, range: 3 }), 'qi');
  assert.equal(classifyWeaponSfx('immortal-lizard', { era: 4, range: 1 }), 'blunt');
});

check('五类受击材质判定准确（肉体/护甲/木质/土石/水面）', () => {
  assert.equal(classifyImpactSurface({ armor: 0, bio: true }), 'flesh');
  assert.equal(classifyImpactSurface({ armor: 4 }), 'armor');
  assert.equal(classifyImpactSurface({ armor: 1, bio: false }), 'armor');
  assert.equal(classifyImpactSurface({ category: 'building' }), 'earth');
  assert.equal(classifyImpactSurface({ abilities: ['naval-surface'] }), 'water');
  assert.equal(classifyImpactSurface({ armor: 0 }, 'timber'), 'timber');
});

check('无 AudioContext 环境调用播放与动作分发静默降级不抛错', () => {
  const s = createMatch(DEFAULT_CONFIG, 42);
  playSfx('ui-click');
  playSfx('city-capture');
  playSfx('chest-open');
  playSfx('alert-wave');
  playSfx('victory');
  playMoveSfx('knight', UNIT_TYPES.knight, 3, 'bridge');
  playCombatSfx({ attackerType: 'artillery', attackerDef: UNIT_TYPES.artillery, targetDef: UNIT_TYPES.tank, fatal: true, impactMs: 180 });
  playActionSfx(s, s, { type: 'END_TURN' });
  playActionSfx(s, s, { type: 'UPGRADE', cityId: s.cities[0]!.id });
});

check('同盟共享胜利，敌对方听败局，观战没有个人结算，结算优先于战场', () => {
  const lv = levelById('level:bone-sea');
  assert.ok(lv);
  const s = createMatch(applyLevelToConfig(DEFAULT_CONFIG, lv), 42);
  s.winner = 'B';
  assert.equal(battleResultTrack(s, 'A'), 'victory');
  assert.equal(battleResultTrack(s, 'C'), 'defeat');
  assert.equal(battleResultTrack(s, null), null);
  assert.equal(bgmTrackForState(s, 'C', { boss: true }), 'defeat');
  assert.equal(bgmTrackForState(s, 'A', { space: true }), 'victory');
  assert.notEqual(bgmTrackForState(s, 'A', { customResult: true }), 'victory');
});

check('帝骸渡等公开剧情揭幕，暗影覆盖层本身不能泄露视野外的敌情', () => {
  const lv = levelById('level:bone-sea');
  assert.ok(lv);
  const s = createMatch(applyLevelToConfig(DEFAULT_CONFIG, lv), 42);
  assert.ok(s.levelState);
  assert.notEqual(bgmTrackForState(s, 'A', { shadowVisible: true }), 'dark:crossing');
  s.levelState.fired.push('dark-closing');
  assert.equal(bgmTrackForState(s, 'A'), 'dark:crossing');
  assert.equal(hasVisibleShadow({ ...s, units: [], overlays: { shadow: [0] } }), false);
});

check('月面使用独立的战场循环，地面和太空都不会自动选到典藏曲', () => {
  const s = createMatch(DEFAULT_CONFIG, 42);
  const catalog = getBgmCatalog();
  const ground = bgmTrackForState(s, 'A');
  const orbit = bgmTrackForState(s, 'A', { space: true });
  assert.notEqual(orbit, ground);
  const spaceTrack = catalog.find(t => t.id === orbit);
  assert.ok(spaceTrack?.loopUrl);
  assert.notEqual(spaceTrack.loopUrl, spaceTrack.url);
  const archived = catalog.filter(t => t.category === '典藏');
  for (const id of [ground, orbit]) {
    const track = catalog.find(t => t.id === id);
    assert.ok(track);
    assert.ok(!archived.some(t => t.id === id || t.url === (track.loopUrl ?? track.url)));
  }
});

check('肉鸽首领战优先于远征时代轮换，收容与无双末波不被切图打断', () => {
  const s = createMatch(DEFAULT_CONFIG, 42);
  assert.equal(bgmTrackForState(s, 'A', { boss: true, expedition: true }), 'rogue:boss');
  for (const id of ['level:containment-01-evac', 'level:containment-02-wax', 'level:musou-lone-scout']) {
    const lv = levelById(id);
    assert.ok(lv);
    const board = createMatch(applyLevelToConfig(DEFAULT_CONFIG, lv), 42);
    if (lv.musou) {
      assert.ok(board.levelState);
      board.levelState.fired.push(...(lv.events ?? []).map(e => e.id));
    }
    assert.equal(bgmTrackForState(board, 'A', { space: true }), lv.musou ? 'musou:final' : 'containment');
  }
  for (const track of getBgmCatalog()) {
    if (track.loopUrl) {
      assert.notEqual(track.url, track.loopUrl);
      assert.ok(!track.oneShot);
    }
  }
});

check('轻量美术桥接 unitArtIdOf 正确处理单位覆盖与变体前缀', () => {
  assert.equal(unitArtIdOf('militia'), 'militia');
  assert.equal(unitArtIdOf('rg:archer@123', undefined), 'archer');
  assert.equal(unitArtIdOf('lv:musou_wind_dragon@1', 'dragon'), 'dragon');
  assert.equal(unitArtIdOf('knight~R3'), 'knight');
  assert.equal(unitArtIdOf('scp_statue', 'scp_statue', { 'statue:artId': 'knight' }), 'knight');
});

check('时代 7/8 装甲与聚变时代全部 21 件武器与 18 个单位音效分类准确（杜绝弓箭/直升机串音）', () => {
  // 1. E7/E8 主力与勤务单位默认武器音效（armor_tower/armor_hunter 绝不掉进 bow）
  assert.equal(classifyWeaponSfx('armor_tower', { era: 8, range: 12 }), 'railgun');
  assert.equal(classifyWeaponSfx('armor_hunter', { era: 8, range: 10 }), 'laser');
  assert.equal(classifyWeaponSfx('armor_swarm', { era: 8, range: 9 }), 'missile');
  assert.equal(classifyWeaponSfx('armor_drone2', { era: 8, range: 4 }), 'laser');
  assert.equal(classifyWeaponSfx('armor_drone', { era: 7, range: 3 }), 'burst');
  assert.equal(classifyWeaponSfx('armor_hawk', { era: 7, range: 7 }), 'burst');
  assert.equal(classifyWeaponSfx('armor_anvil', { era: 7, range: 8 }), 'cannon');
  assert.equal(classifyWeaponSfx('armor_forge', { era: 7, range: 7 }), 'cannon');
  assert.equal(classifyWeaponSfx('armor_minecrew', { era: 7, range: 1 }), 'blunt');

  // 2. 全部 20 件模块武器 + 裸机冲撞（共 21 项）均有专属音效族且与战斗模型一一对齐
  const weaponIds = [
    ...Object.values(MODULES).filter((m) => m.weapon).map((m) => m.id),
    'ram',
  ];
  assert.equal(weaponIds.length, 21);
  for (const wid of weaponIds) {
    const fam = classifyArmorWeaponModuleSfx(wid);
    assert.ok(fam, `模块武器 ${wid} 应有专属音效族`);
    assert.equal(classifyWeaponSfx('armor_anvil', { era: 7 }, undefined, wid), fam);
    const modelId = armorWeaponModelId(wid);
    assert.ok(modelId, `模块武器 ${wid} 应注册战斗动作模型`);
    assert.ok(combatModel(modelId), `combatModel 应能查到 ${modelId}`);
  }
  assert.equal(classifyWeaponSfx('armor_tower', { era: 8 }, undefined, 'railgun'), 'railgun');
  assert.equal(classifyWeaponSfx('armor_anvil', { era: 7 }, undefined, 'flamer'), 'flamer');
  assert.equal(classifyWeaponSfx('armor_hawk', { era: 7 }, undefined, 'chainsaw'), 'chainsaw');
  assert.equal(classifyWeaponSfx('armor_hunter', { era: 8 }, undefined, 'plasmaedge'), 'plasma');
  assert.equal(classifyWeaponSfx('armor_forge', { era: 8 }, undefined, 'gravityhammer'), 'gravity');
  assert.equal(classifyWeaponSfx('armor_tower', { era: 8 }, undefined, 'empcannon'), 'emp');
  assert.equal(classifyWeaponSfx('armor_swarm', { era: 8 }, undefined, 'micromissile'), 'missile');

  // 3. E8 战斗动作表不再错用修真绿灵球 'qi'
  for (const mv of [...armorE7Moves, ...armorE8Moves]) {
    assert.notEqual(mv.missile, 'qi', `装甲单位 ${mv.id} 不应再使用修真 qi 弹道`);
  }

  // 4. 悬浮 / 双足步行 / 重装履带机动分类（含 wingpack / antigrav 动态切悬浮！）
  assert.equal(classifyMoveSfx('armor_hawk', { era: 7 }, false), 'walker');
  assert.equal(classifyMoveSfx('armor_hawk', { era: 7 }, true), 'hover');
  assert.equal(classifyMoveSfx('armor_anvil', { era: 7 }, false), 'walker');
  assert.equal(classifyMoveSfx('armor_forge', { era: 7 }, false), 'walker');
  assert.equal(classifyMoveSfx('armor_tower', { era: 8 }, false), 'mech');
  assert.equal(classifyMoveSfx('armor_tower', { era: 8 }, true), 'hover');
  assert.equal(classifyMoveSfx('armor_swarm', { era: 8 }, false), 'hover');
  assert.equal(classifyMoveSfx('armor_hunter', { era: 8 }, false), 'hover');
  assert.equal(classifyMoveSfx('armor_drone2', { era: 8 }, false), 'hover');
  assert.equal(classifyMoveSfx('armor_drone', { era: 7 }, false), 'air');
  assert.equal(classifyMoveSfx('armor_minecrew', { era: 7 }, false), 'mech');
  assert.equal(classifyMoveSfx('armor_dock', { era: 7, category: 'building' }, false), 'mech');

  // 5. E7/E8 装配、整备、9 件主动设备与天基轨道打击动作分发无异常
  const s = createMatch(DEFAULT_CONFIG, 42);
  playActionSfx(s, s, { type: 'MOUNT', unitId: 'u1', moduleId: 'railgun' });
  playActionSfx(s, s, { type: 'UNMOUNT', unitId: 'u1', moduleId: 'railgun' });
  playActionSfx(s, s, { type: 'UNIT_ACTION', unitId: 'u1', actionId: 'mount:flamer' });
  playActionSfx(s, s, { type: 'UNIT_ACTION', unitId: 'u1', actionId: 'unmount:flamer' });
  playActionSfx(s, s, { type: 'RECHARGE', unitId: 'u1' });
  for (const devId of ['smoke', 'servicerig', 'miner', 'grapnel', 'swarmpod', 'lance', 'phasestep', 'swarmheavy', 'shieldproj']) {
    playActionSfx(s, s, { type: 'USE_DEVICE', unitId: 'u1', deviceId: devId });
  }
  const withLance = { ...s, marks: [{ id: 'mk-lance-1', kind: LANCE_KIND, owner: 'A', x: 3, y: 3, charges: 1 }] };
  playActionSfx(withLance, s, { type: 'END_TURN' });
});

console.log(`\n通过 ${passed} 项，失败 ${failed} 项\n`);
if (failed > 0) process.exit(1);
