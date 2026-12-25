/**
 * 战斗与 UI 音效引擎 + 美术桥接单元测试（无浏览器依赖，纯 Node 运行）。
 */

import assert from 'node:assert/strict';
import { UNIT_TYPES } from '../../src/core/config.ts';
import { createMatch, DEFAULT_CONFIG } from '../../src/core/setup.ts';
import {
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
  assert.equal(classifyMoveSfx('frigate', { domain: 'water' }), 'water');
  assert.equal(classifyMoveSfx('fighter', { layer: 'air', flight: true }), 'air');
  assert.equal(classifyMoveSfx('sword-cultivator', { era: 2 }), 'qi');
});

check('五类受击材质判定准确（肉体/护甲/木质/土石/水面）', () => {
  assert.equal(classifyImpactSurface({ armor: 0, bio: true }), 'flesh');
  assert.equal(classifyImpactSurface({ armor: 4 }), 'armor');
  assert.equal(classifyImpactSurface({ armor: 1, bio: false }), 'armor');
  assert.equal(classifyImpactSurface({ category: 'building' }), 'earth');
  assert.equal(classifyImpactSurface({ domain: 'water' }), 'water');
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

check('轻量美术桥接 unitArtIdOf 正确处理单位覆盖与变体前缀', () => {
  assert.equal(unitArtIdOf('militia'), 'militia');
  assert.equal(unitArtIdOf('rg:archer@123', undefined), 'archer');
  assert.equal(unitArtIdOf('lv:musou_wind_dragon@1', 'dragon'), 'dragon');
  assert.equal(unitArtIdOf('knight~R3'), 'knight');
  assert.equal(unitArtIdOf('scp_statue', 'scp_statue', { 'statue:artId': 'knight' }), 'knight');
});

console.log(`\n通过 ${passed} 项，失败 ${failed} 项\n`);
if (failed > 0) process.exit(1);
