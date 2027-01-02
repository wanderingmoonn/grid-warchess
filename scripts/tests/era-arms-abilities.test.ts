/**
 * 时代军备（era-arms）全六代特性重做、战象践踏、伞兵主动空降技能与同步数值平衡专项测试。
 *
 * 单跑：node --experimental-strip-types scripts/tests/era-arms-abilities.test.ts
 */
import { pathToFileURL } from 'node:url';
import { assert, fresh, place, test } from './support.ts';
import {
  activeSkillsOf,
  applyAction,
  computeDamage,
  effectiveStats,
  idx,
  movePower,
} from '../../src/core/rules.ts';
import { skillDeclOf } from '../../src/core/skill-decl.ts';
import { STATUS_REGISTRY } from '../../src/core/statuses.ts';
import { EXPANSIONS } from '../../src/core/expansions.ts';
import { isNaval } from '../../src/core/naval.ts';
import type { GameState, Unit } from '../../src/core/types.ts';

function arena(startEra = 6, fog = false): GameState {
  const s = fresh({
    expansionIds: ['era-arms', 'pack-contemporary'],
    startEra,
    size: 14,
    holdWinner: true,
  });
  s.fog = fog;
  s.current = 'A';
  s.units = [];
  for (const t of s.tiles) if (!t.cityId) t.terrain = 'plain';
  return s;
}

function readyUnit(u: Unit, bornTurn = 0): Unit {
  u.bornTurn = bornTurn;
  u.moved = false;
  u.acted = false;
  delete u.moveSpent;
  return u;
}

export function run() {
  test('状态注册与开局硬约束：3 条战术状态注册完整，时代 1 陆军造价均 <= 60', () => {
    for (const id of ['era-suppressed', 'era-sundered', 'era-designated']) {
      const def = STATUS_REGISTRY[id];
      assert.ok(def, `缺少状态 ${id}`);
      assert.equal(def.from, 'era-arms');
      assert.equal(def.polarity, 'debuff');
    }
    const pack = EXPANSIONS.find((e) => e.id === 'era-arms')!;
    for (const u of pack.units ?? []) {
      if (u.era === 1 && u.category === 'combat' && !isNaval(u)) {
        assert.ok(u.cost <= 60, `${u.id} 造价 ${u.cost} 超过 60`);
      }
    }
  });

  test('战象重做：移除自爆（阵亡不误伤友军），改为战象践踏（击退＋威压＋半血增伤）', () => {
    const s = arena(2);
    const eleDef = s.unitTypes['anc_elephant']!;
    assert.ok(!eleDef.abilities?.includes('kamikaze'), '战象不应再携带 kamikaze');
    assert.ok(eleDef.abilities?.includes('era-trample'), '战象应携带 era-trample');

    // 1) 周围 1 格敌军攻击 -3 威压 + 攻击击退 1 格
    const ele = readyUnit(place(s, 'A', 'anc_elephant', 5, 5));
    const foe = readyUnit(place(s, 'B', 'spearman', 6, 5));
    foe.hp = 100;
    const foeStatsNear = effectiveStats(s, foe);
    const farFoe = readyUnit(place(s, 'B', 'spearman', 10, 5));
    const foeStatsFar = effectiveStats(s, farFoe);
    assert.equal(foeStatsFar.atk - foeStatsNear.atk, 3, '战象周围敌军应受 -3 攻击威压');

    const atkRes = applyAction(s, { type: 'ATTACK', unitId: ele.id, targetId: foe.id });
    assert.ok(atkRes.ok, atkRes.ok ? '' : atkRes.reason);
    const pushedFoe = atkRes.state.units.find((u) => u.id === foe.id)!;
    assert.equal(pushedFoe.x, 7, '战象攻击应将目标击退 1 格');

    // 2) 半血以下惊怒践踏 +25%
    const s2 = arena(2);
    const eleFull = readyUnit(place(s2, 'A', 'anc_elephant', 5, 5));
    const dummy = readyUnit(place(s2, 'B', 'med_manatarms', 6, 5));
    const dmgFull = computeDamage(s2, eleFull, dummy, false);
    eleFull.hp = Math.floor(eleDef.maxHp / 2);
    const dmgEnraged = computeDamage(s2, eleFull, dummy, false);
    assert.ok(dmgEnraged > dmgFull, `半血惊怒伤害 (${dmgEnraged}) 应高于满血 (${dmgFull})`);

    // 3) 阵亡绝不自爆误伤相邻友军
    const s3 = arena(2);
    const dyingEle = readyUnit(place(s3, 'A', 'anc_elephant', 5, 5));
    dyingEle.hp = 1;
    const ally = readyUnit(place(s3, 'A', 'militia', 5, 6));
    const allyHpBefore = ally.hp;
    const killer = readyUnit(place(s3, 'B', 'spearman', 6, 5));
    s3.current = 'B';
    const killRes = applyAction(s3, { type: 'ATTACK', unitId: killer.id, targetId: dyingEle.id });
    assert.ok(killRes.ok, killRes.ok ? '' : killRes.reason);
    const allyAfter = killRes.state.units.find((u) => u.id === ally.id)!;
    assert.equal(allyAfter.hp, allyHpBefore, '战象阵亡不应再自爆误伤友军');
  });

  test('伞兵主动技能「空降突袭」：视野格选点、落地消耗移动但可立即开火、冷却与移动后禁用', () => {
    const s = arena(5, false);
    const para = readyUnit(place(s, 'A', 'mod_paratrooper', 2, 5));
    const enemy = readyUnit(place(s, 'B', 'mod_heavy_mortar', 9, 5));
    enemy.hp = 100;

    // 技能面板就绪
    const skills = activeSkillsOf(s, para);
    const drop = skills.find((k) => k.def.id === 'era-airdrop');
    assert.ok(drop, '伞兵应具备 era-airdrop 主动技能');
    assert.equal(drop.ready, true, '未移动且非出生回合时应就绪');

    // 瞄准预览与合法落点
    const decl = skillDeclOf('era-airdrop');
    assert.ok(decl?.preview && decl?.targets && decl?.ai);
    const preview = decl.preview!({ state: s, board: 'earth', self: para, target: { x: 7, y: 5 } });
    assert.deepEqual(preview, [idx(s, 7, 5)]);

    // 空降至 (7, 5)（距离 5 <= 6）
    const cast = applyAction(s, {
      type: 'HERO_SKILL',
      unitId: para.id,
      skillId: 'era-airdrop',
      targetX: 7,
      targetY: 5,
    });
    assert.ok(cast.ok, cast.ok ? '' : cast.reason);
    const landed = cast.state.units.find((u) => u.id === para.id)!;
    assert.equal(landed.x, 7);
    assert.equal(landed.y, 5);
    assert.equal(landed.moved, true, '落地后本回合移动已消耗');
    assert.equal(landed.acted, false, '落地后仍可立即开火');
    assert.equal(landed.skillCd?.['era-airdrop'], 4, '冷却应设为 4 回合');

    // 落地后立即攻击 (9, 5) 敌军迫击炮（距离 2 <= 射程 4）
    const strike = applyAction(cast.state, { type: 'ATTACK', unitId: landed.id, targetId: enemy.id });
    assert.ok(strike.ok, strike.ok ? '' : strike.reason);
    assert.ok(strike.state.units.find((u) => u.id === enemy.id)!.hp < 100, '空降落地应能立即开火');

    // 移动后不可再空降
    const s2 = arena(5, false);
    const movedPara = readyUnit(place(s2, 'A', 'mod_paratrooper', 2, 5));
    movedPara.moved = true;
    const sk2 = activeSkillsOf(s2, movedPara).find((k) => k.def.id === 'era-airdrop')!;
    assert.equal(sk2.ready, false, '移动后空降技能不可用');
    const badCast = applyAction(s2, {
      type: 'HERO_SKILL',
      unitId: movedPara.id,
      skillId: 'era-airdrop',
      targetX: 6,
      targetY: 5,
    });
    assert.equal(badCast.ok, false, '移动后施放空降应被拒绝');

    // 迷雾下不能空降到被山脉遮挡的未侦察黑格（距离 5 <= 6，但视线被高山阻断）
    const sFog = arena(5, true);
    sFog.cities = [];
    const fogPara = readyUnit(place(sFog, 'A', 'mod_paratrooper', 1, 1));
    sFog.tiles[idx(sFog, 1, 3)]!.terrain = 'mountain';
    const blindCast = applyAction(sFog, {
      type: 'HERO_SKILL',
      unitId: fogPara.id,
      skillId: 'era-airdrop',
      targetX: 1,
      targetY: 6,
    });
    assert.equal(blindCast.ok, false, '迷雾下不应允许空降到被遮挡的未侦察黑格');
  });

  test('阵型与克制：反骑方阵、破盾裂甲、散阵抗射、排枪齐射、车堡坚守、连战鼓舞', () => {
    const s = arena(3);
    // 反骑方阵：瑞士长矛兵打高移速胸甲骑兵伤害更高，且受其攻击时反击有加成
    const pike = readyUnit(place(s, 'A', 'med_pikeman', 5, 5));
    const cav = readyUnit(place(s, 'B', 'gp_cuirassier', 6, 5));
    const foot = readyUnit(place(s, 'B', 'med_manatarms', 5, 6));
    const defCav = s.unitTypes['gp_cuirassier']!;
    const defFoot = s.unitTypes['med_manatarms']!;
    // 胸甲骑兵与重装军士护甲同为 6，便于直接对比反骑增伤
    assert.equal(defCav.armor, defFoot.armor);
    cav.moved = true;
    foot.moved = true;
    assert.ok(
      computeDamage(s, pike, cav, false) > computeDamage(s, pike, foot, false),
      '反骑方阵对移速 >= 3 单位应有显著增伤',
    );
    assert.ok(
      computeDamage(s, pike, cav, true) > computeDamage(s, pike, foot, true),
      '反骑方阵反击骑兵应比反击步兵更高',
    );

    // 排枪齐射：相邻己方机动战斗单位越多伤害越高（最多 3 层）
    const s2 = arena(3);
    const line = readyUnit(place(s2, 'A', 'gp_lineinfantry', 5, 5));
    const target = readyUnit(place(s2, 'B', 'militia', 8, 5));
    const dmgSolo = computeDamage(s2, line, target, false);
    readyUnit(place(s2, 'A', 'gp_lineinfantry', 5, 4));
    readyUnit(place(s2, 'A', 'gp_lineinfantry', 5, 6));
    const dmgFormed = computeDamage(s2, line, target, false);
    assert.ok(dmgFormed > dmgSolo, `排枪齐射列阵伤害 (${dmgFormed}) 应高于单兵 (${dmgSolo})`);

    // 散阵抗射：轻盾兵对远程减伤 25%，近战不减
    const s3 = arena(1);
    const skir = readyUnit(place(s3, 'B', 'anc_skirmisher', 7, 5));
    skir.moved = true; // 关掉盾墙，单测散阵抗射
    const bow = readyUnit(place(s3, 'A', 'archer', 5, 5));
    const dmgRanged = computeDamage(s3, bow, skir, false);
    const rawRanged = Math.max(0, s3.unitTypes['archer']!.atk - s3.unitTypes['anc_skirmisher']!.armor);
    assert.equal(dmgRanged, Math.round(rawRanged * 0.75), '散阵抗射应对远程攻击减伤 25%');

    // 破盾裂甲：战斧手命中后施加裂甲 (-2 甲)
    const s4 = arena(1);
    const axe = readyUnit(place(s4, 'A', 'anc_axeman', 5, 5));
    const shielder = readyUnit(place(s4, 'B', 'anc_skirmisher', 6, 5));
    shielder.hp = 100;
    const armorBefore = effectiveStats(s4, shielder).armor;
    const r4 = applyAction(s4, { type: 'ATTACK', unitId: axe.id, targetId: shielder.id });
    assert.ok(r4.ok, r4.ok ? '' : r4.reason);
    const sundered = r4.state.units.find((u) => u.id === shielder.id)!;
    assert.equal(sundered.status?.['era-sundered'], 2);
    assert.equal(effectiveStats(r4.state, sundered).armor, Math.max(0, armorBefore - 2));

    // 车堡坚守：未移动 +3 甲，移动后失去加成
    const s5 = arena(2);
    const wagon = readyUnit(place(s5, 'A', 'med_wagon', 5, 5));
    const armorStill = effectiveStats(s5, wagon).armor;
    wagon.moved = true;
    const armorMoved = effectiveStats(s5, wagon).armor;
    assert.equal(armorStill - armorMoved, 3, '车堡未移动时应获得 +3 护甲');

    // 连战鼓舞：青铜剑士击杀后回血并恢复移动力
    const s6 = arena(1);
    const sword = readyUnit(place(s6, 'A', 'anc_bronzesword', 5, 5));
    sword.hp = 15;
    sword.moved = true;
    sword.moveSpent = 2;
    const weakFoe = readyUnit(place(s6, 'B', 'militia', 6, 5));
    weakFoe.hp = 1;
    const r6 = applyAction(s6, { type: 'ATTACK', unitId: sword.id, targetId: weakFoe.id });
    assert.ok(r6.ok, r6.ok ? '' : r6.reason);
    const afterSword = r6.state.units.find((u) => u.id === sword.id)!;
    assert.ok(afterSword.hp > 15, '连战鼓舞击杀后应回血');
    assert.equal(afterSword.moved, false, '连战鼓舞击杀后应恢复移动状态');
    assert.ok(movePower(r6.state, afterSword) > 0, '连战鼓舞击杀后应有剩余移动步数');
  });

  test('火力压制 × 清障破掩、毒雾弥散（免疫机械）与自行火炮打完即撤', () => {
    // 1) 战壕迫击炮溅射压制 + 堑壕突击队清障破掩收割
    const s = arena(4);
    const mortar = readyUnit(place(s, 'A', 'ind_trenchmortar', 2, 5));
    const mainFoe = readyUnit(place(s, 'B', 'rifleman', 6, 5));
    const sideFoe = readyUnit(place(s, 'B', 'rifleman', 6, 6));
    mainFoe.hp = 100;
    sideFoe.hp = 100;
    const atkBefore = effectiveStats(s, mainFoe).atk;
    const moveBefore = movePower(s, mainFoe);

    const shot = applyAction(s, { type: 'ATTACK', unitId: mortar.id, targetId: mainFoe.id });
    assert.ok(shot.ok, shot.ok ? '' : shot.reason);
    const mainAfter = shot.state.units.find((u) => u.id === mainFoe.id)!;
    const sideAfter = shot.state.units.find((u) => u.id === sideFoe.id)!;
    assert.equal(mainAfter.status?.['era-suppressed'], 2, '主目标应被压制 2 回合');
    assert.equal(sideAfter.status?.['era-suppressed'], 2, '溅射目标也应被压制 2 回合');
    assert.ok(effectiveStats(shot.state, mainAfter).atk < atkBefore, '压制应降低攻击');
    assert.equal(movePower(shot.state, mainAfter), Math.max(1, moveBefore - 1), '压制应降低移动力 1 点');

    // 堑壕突击队打被压制敌人 +30%，且无视森林地形护甲
    const raider = readyUnit(place(shot.state, 'A', 'ind_trenchraider', 5, 5));
    const cleanFoe = readyUnit(place(shot.state, 'B', 'rifleman', 5, 6));
    shot.state.tiles[idx(shot.state, mainAfter.x, mainAfter.y)]!.terrain = 'forest';
    const dmgVsSuppressed = computeDamage(shot.state, raider, mainAfter, false);
    const dmgVsClean = computeDamage(shot.state, raider, cleanFoe, false);
    assert.ok(dmgVsSuppressed > dmgVsClean, '清障破掩无视地形且对被压制目标应有 +30% 增伤');

    // 2) 毒气兵只毒生物单位，不毒机械单位
    const s2 = arena(6);
    const gas = readyUnit(place(s2, 'A', 'ind_gas', 3, 5));
    const bioFoe = readyUnit(place(s2, 'B', 'rifleman', 6, 5));
    const mechFoe = readyUnit(place(s2, 'B', 'cnt_mbt', 6, 6));
    bioFoe.hp = 100;
    mechFoe.hp = 200;
    const gRes = applyAction(s2, { type: 'ATTACK', unitId: gas.id, targetId: bioFoe.id });
    assert.ok(gRes.ok, gRes.ok ? '' : gRes.reason);
    assert.equal(gRes.state.units.find((u) => u.id === bioFoe.id)!.status?.['poison'], 2, '毒雾应对生物单位施加中毒');
    assert.equal(gRes.state.units.find((u) => u.id === mechFoe.id)!.status?.['poison'], undefined, '机械单位应免疫毒雾');

    // 3) 自行火炮打完即撤：移动后开火解锁 1 步转移
    const s3 = arena(5);
    const spg = readyUnit(place(s3, 'A', 'mod_spg', 3, 5));
    const foe3 = readyUnit(place(s3, 'B', 'tank', 8, 5));
    foe3.hp = 200;
    const mv = applyAction(s3, { type: 'MOVE', unitId: spg.id, x: 4, y: 5 });
    assert.ok(mv.ok, mv.ok ? '' : mv.reason);
    const fire = applyAction(mv.state, { type: 'ATTACK', unitId: spg.id, targetId: foe3.id });
    assert.ok(fire.ok, fire.ok ? '' : fire.reason);
    const spgAfter = fire.state.units.find((u) => u.id === spg.id)!;
    assert.equal(spgAfter.moved, false, '打完即撤应解除 moved 锁定');
    assert.equal(movePower(fire.state, spgAfter), 1, '打完即撤应恰好恢复 1 步转移移动力');
    const retreat = applyAction(fire.state, { type: 'MOVE', unitId: spg.id, x: 3, y: 5 });
    assert.ok(retreat.ok, '自行火炮应能立即后撤 1 格');
  });

  test('信息化合成协同：激光标定 × 精准制导、步坦协同、反应装甲与区域防空伞', () => {
    const s = arena(6);
    const uav = readyUnit(place(s, 'A', 'cnt_uav', 2, 5));
    const sph = readyUnit(place(s, 'A', 'cnt_sph', 1, 6));
    const mbt = readyUnit(place(s, 'B', 'cnt_mbt', 7, 5));
    mbt.hp = 300;

    // 1) 未标定 vs 标定后：精准制导自行榴弹炮伤害显著飙升
    const dmgBefore = computeDamage(s, sph, mbt, false);
    const tagRes = applyAction(s, { type: 'ATTACK', unitId: uav.id, targetId: mbt.id });
    assert.ok(tagRes.ok, tagRes.ok ? '' : tagRes.reason);
    const taggedMbt = tagRes.state.units.find((u) => u.id === mbt.id)!;
    assert.equal(taggedMbt.status?.['era-designated'], 2, '无人机应为目标贴上 2 回合标定');
    const dmgAfter = computeDamage(tagRes.state, sph, taggedMbt, false);
    assert.ok(
      dmgAfter > dmgBefore * 1.3,
      `标定后精准制导炮击 (${dmgAfter}) 应远高于未标定 (${dmgBefore})`,
    );

    // 2) 步坦协同：机械化步兵紧邻主战坦克时攻 +15%、甲 +2
    const s2 = arena(6);
    const mechInf = readyUnit(place(s2, 'A', 'cnt_mechinf', 5, 5));
    const soloStats = effectiveStats(s2, mechInf);
    readyUnit(place(s2, 'A', 'cnt_mbt', 5, 6));
    const pairedStats = effectiveStats(s2, mechInf);
    assert.ok(pairedStats.atk > soloStats.atk, '步坦协同应提升攻击');
    assert.equal(pairedStats.armor, soloStats.armor + 2, '步坦协同应提升 2 点护甲');

    // 3) 反应装甲：主战坦克面对破甲单位（ATGM）减伤 25%，面对非破甲单位（SAM）不减伤
    const s3 = arena(6);
    const atgm = readyUnit(place(s3, 'A', 'cnt_atgm', 3, 5));
    const sam = readyUnit(place(s3, 'A', 'cnt_sam', 3, 6));
    const targetMbt = readyUnit(place(s3, 'B', 'cnt_mbt', 6, 5));
    const mbtDef = s3.unitTypes['cnt_mbt']!;
    const samDmg = computeDamage(s3, sam, targetMbt, false);
    assert.equal(samDmg, s3.unitTypes['cnt_sam']!.atk - mbtDef.armor, '非破甲攻击不触发反应装甲减伤');
    const atgmDmg = computeDamage(s3, atgm, targetMbt, false);
    const expectedAtgmRaw = s3.unitTypes['cnt_atgm']!.atk - Math.floor(mbtDef.armor / 2);
    assert.equal(atgmDmg, Math.round(expectedAtgmRaw * 0.75), '破甲攻击应触发反应装甲 -25% 减伤');

    // 4) 区域防空伞：防空导弹营半径 2 内其他友方机动单位受无人机空袭减伤 20%
    const s4 = arena(6);
    const airAttacker = readyUnit(place(s4, 'A', 'cnt_uav', 3, 5));
    const allyInf = readyUnit(place(s4, 'B', 'ct_infantry', 6, 5));
    const dmgUnsheltered = computeDamage(s4, airAttacker, allyInf, false);
    readyUnit(place(s4, 'B', 'cnt_sam', 7, 5));
    const dmgSheltered = computeDamage(s4, airAttacker, allyInf, false);
    assert.equal(
      dmgSheltered,
      dmgUnsheltered - Math.round(dmgUnsheltered * 0.2),
      '区域防空伞应使 2 格内其他友方机动单位受空中单位伤害 -20%',
    );
  });

  test('方向性校验：时代军备新增攻防特性不颠倒攻守方向', () => {
    const s = arena(6);
    // 反骑方阵不能在自己挨骑兵打时帮骑兵加伤；散阵抗射不能在自己远程射人时给自己减伤
    const pike = readyUnit(place(s, 'A', 'med_pikeman', 5, 5));
    const cav = readyUnit(place(s, 'B', 'gp_cuirassier', 6, 5));
    pike.moved = true;
    cav.moved = false;
    const defPike = s.unitTypes['med_pikeman']!;
    const plainPikeState = {
      ...s,
      unitTypes: {
        ...s.unitTypes,
        med_pikeman: { ...defPike, abilities: ['shield-wall'] },
      },
    };
    assert.equal(
      computeDamage(s, cav, pike, false),
      computeDamage(plainPikeState, cav, pike, false),
      '反骑方阵在挨打时绝不能帮骑兵加伤',
    );

    const slinger = readyUnit(place(s, 'A', 'anc_slinger', 2, 5));
    const dummy = readyUnit(place(s, 'B', 'militia', 5, 5));
    const defSlinger = s.unitTypes['anc_slinger']!;
    const plainSlingerState = {
      ...s,
      unitTypes: {
        ...s.unitTypes,
        anc_slinger: { ...defSlinger, abilities: [] },
      },
    };
    assert.equal(
      computeDamage(s, slinger, dummy, false),
      computeDamage(plainSlingerState, slinger, dummy, false),
      '散阵抗射在自己出手时绝不能削弱自己的攻击伤害',
    );
  });
}

if (import.meta.url === pathToFileURL(process.argv[1]!).href) {
  run();
}
