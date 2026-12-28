import assert from 'node:assert/strict';
import { JSDOM } from 'jsdom';
import '../../src/core/expansions.ts';

import { canHold } from '../../src/core/carry.ts';
import { setChannelForTest } from '../../src/core/channel.ts';
import { createMatch, DEFAULT_CONFIG } from '../../src/core/setup.ts';
import {
  applyAction,
  armySize,
  convertUnit,
  heroBlocked,
} from '../../src/core/rules.ts';
import { energyBreakdown, energyReport } from '../../src/core/armor.ts';
import { makePod } from '../../src/core/space/station.ts';
import { evacReadiness, initRunner, settleStage } from '../../src/core/roguelike/runner.ts';
import type { Action, GameState, PlayerId, Unit } from '../../src/core/types.ts';
import { renderPanel } from '../../src/ui/panel.ts';
import { playerView } from '../../src/core/fog.ts';

let passed = 0;
function test(name: string, fn: () => void): void {
  fn();
  passed += 1;
  console.log(`  ok - ${name}`);
}

function must(s: GameState, action: Action): GameState {
  const res = applyAction(s, action);
  assert.ok(res.ok, res.ok ? '' : res.reason);
  return res.state;
}

function advanceFullRound(s: GameState): GameState {
  return must(must(s, { type: 'END_TURN' }), { type: 'END_TURN' });
}

function putUnit(
  s: GameState,
  owner: PlayerId,
  type: string,
  x: number,
  y: number,
  extra: Partial<Unit> = {},
): Unit {
  const def = s.unitTypes[type];
  assert.ok(def, `未知兵种 ${type}`);
  const u: Unit = {
    id: `t-${type}-${s.nextUnitSeq++}`,
    type,
    owner,
    x,
    y,
    hp: def.maxHp,
    kills: 0,
    moved: false,
    acted: false,
    ...extra,
  };
  s.units.push(u);
  return u;
}

console.log('stowed-units.test.ts:');

test('修真单位进入运输机后照常增长年龄、寿元警告并坐化移除', () => {
  const s = createMatch({
    ...DEFAULT_CONFIG,
    startEra: 5,
    expansionIds: ['air', 'cultivation'],
    godMode: true,
  }, 101);
  s.units = [];
  const plane = putUnit(s, 'A', 'af_transport', 5, 5);
  const qi = putUnit(s, 'A', 'qi-cultivator', 5, 6, {
    age: 9,
    custom: { exp: 0, rank: 0, lifespan: 10 },
  });
  putUnit(s, 'B', 'militia', 10, 10);

  let cur = must(s, { type: 'LOAD', unitId: plane.id, cargoId: qi.id });
  assert.equal(cur.units.some((u) => u.id === qi.id), false, '装进运输机后不在棋盘上');
  assert.equal(cur.units.find((u) => u.id === plane.id)?.cargo?.length, 1);

  // 第 1 轮：age 9 -> 10（满 10 岁，仍在寿元内）
  cur = advanceFullRound(cur);
  let stowed = cur.units.find((u) => u.id === plane.id)?.cargo?.[0];
  assert.ok(stowed, '第 1 轮后修士仍在货舱');
  assert.equal(stowed.age, 10, '货舱内修士年龄应正常 +1');

  // 钉死寿元为 10，避免测试受低阶突破增量干扰
  stowed.custom = { ...(stowed.custom ?? {}), lifespan: 10 };

  // 第 2 轮：age 10 -> 11（超过寿元 1 年，应写出寿元将尽警告）
  cur = advanceFullRound(cur);
  stowed = cur.units.find((u) => u.id === plane.id)?.cargo?.[0];
  assert.ok(stowed, '超龄 1 年尚未坐化');
  assert.equal(stowed.age, 11);
  assert.ok(cur.log.some((l) => l.text.includes('寿元将尽')), '应有寿元将尽提示');

  // 再过 2 轮（age -> 13 = lifespan + 3，触发坐化）
  stowed.custom = { ...(stowed.custom ?? {}), lifespan: 10 };
  cur = advanceFullRound(cur);
  stowed = cur.units.find((u) => u.id === plane.id)?.cargo?.[0];
  if (stowed) stowed.custom = { ...(stowed.custom ?? {}), lifespan: 10 };
  cur = advanceFullRound(cur);

  const afterCargo = cur.units.find((u) => u.id === plane.id)?.cargo ?? [];
  assert.equal(afterCargo.length, 0, '寿元耗尽后修士应从运输机货舱移除');
  assert.ok(cur.log.some((l) => l.text.includes('在载具中寿元耗尽')), '战报应提示在载具中寿元耗尽');
  assert.ok((cur.lossTally?.A ?? 0) >= 1, '坐化应记入战损统计');
});

test('修真化身分神装入运输机仍按回合倒计时消散', () => {
  const s = createMatch({
    ...DEFAULT_CONFIG,
    startEra: 5,
    expansionIds: ['air', 'cultivation'],
    godMode: true,
  }, 102);
  s.units = [];
  const plane = putUnit(s, 'A', 'af_transport', 5, 5);
  const clone = putUnit(s, 'A', 'qi-cultivator', 5, 6, {
    summoned: true,
    custom: { exp: 0, rank: 0, lifespan: 100, cloneTurns: 2 },
  });
  putUnit(s, 'B', 'militia', 10, 10);

  let cur = must(s, { type: 'LOAD', unitId: plane.id, cargoId: clone.id });
  cur = advanceFullRound(cur);
  assert.equal(cur.units.find((u) => u.id === plane.id)?.cargo?.length, 1, '1 轮后剩余 1 回合');
  cur = advanceFullRound(cur);
  assert.equal(cur.units.find((u) => u.id === plane.id)?.cargo?.length ?? 0, 0, '2 轮后化身应在载具中消散');
  assert.ok(cur.log.some((l) => l.text.includes('化身在载具中消散')));
});

test('英雄进入运输机/货箱/在途火箭/烂柯棋局后均禁止重复建造，且面板同步置灰', () => {
  const s = createMatch({
    ...DEFAULT_CONFIG,
    startEra: 5,
    expansionIds: ['air', 'fantasy-core', 'fantasy-heroes'],
  }, 103);
  s.players.A.gold = 99999;
  const cityA = s.cities.find((c) => c.owner === 'A')!;
  const heroDef = Object.values(s.unitTypes).find((d) => d.hero === true && d.category === 'combat' && d.era <= 5)!;
  assert.ok(heroDef, '应存在可招募的奇想英雄');

  s.units = s.units.filter((u) => u.owner !== 'A');
  const plane = putUnit(s, 'A', 'af_transport', cityA.x, cityA.y);
  const hero = putUnit(s, 'A', heroDef.id, cityA.x, Math.min(s.h - 1, cityA.y + 1));

  // 1. 装进运输机
  const loadedState = must(s, { type: 'LOAD', unitId: plane.id, cargoId: hero.id });
  assert.ok(heroBlocked(loadedState, 'A', heroDef), '英雄在运输机内时 heroBlocked 必须拦截');
  const dup = applyAction(loadedState, { type: 'RECRUIT', cityId: cityA.id, unitType: heroDef.id });
  assert.equal(dup.ok, false, '英雄进入运输机后不得再造第二个');

  // 面板产兵按钮也同步判为不可招
  const dom = new JSDOM('<!doctype html><html><body><div id="side"></div></body></html>');
  const host = dom.window.document.getElementById('side')!;
  const view = playerView(loadedState, 'A');
  renderPanel(host, {
    view,
    me: 'A',
    selectedCityId: cityA.id,
    selectedUnit: null,
    selectedTile: null,
    selectedCampId: null,
    unitTab: 'base',
  });
  const btn = host.querySelector<HTMLButtonElement>(`button[data-type="${heroDef.id}"]`);
  assert.ok(btn, '城市招募面板应显示该英雄按钮');
  assert.equal(btn.disabled, true, '城市招募面板应同步禁用已在运输机内的英雄按钮');

  // 2. 放进在途火箭 (s.transit) 也必须拦截
  const inTransit = structuredClone(s);
  inTransit.units = inTransit.units.filter((u) => u.id !== hero.id);
  inTransit.transit = [
    {
      id: 'tr-test',
      owner: 'A',
      lane: 'earth-moon',
      from: 'earth',
      to: 'moon',
      left: 2,
      cargo: [hero],
    },
  ];
  assert.ok(heroBlocked(inTransit, 'A', heroDef), '英雄在在途火箭中也必须拦截');

  // 3. 放进空间站货箱 (custom.cargo) 也必须拦截
  const inPod = structuredClone(s);
  inPod.units = inPod.units.filter((u) => u.id !== hero.id);
  const podHolder = inPod.units.find((u) => u.id === plane.id)!;
  podHolder.custom = { cargo: [makePod('A', [hero], 'earth', 1, 1)] };
  assert.ok(heroBlocked(inPod, 'A', heroDef), '英雄在货箱中也必须拦截');

  // 4. 放进烂柯棋局 (s.timeGap) 也必须拦截
  const inGap = structuredClone(s);
  inGap.units = inGap.units.filter((u) => u.id !== hero.id);
  inGap.timeGap = [{ unit: { ...hero, age: 5 }, x: hero.x, y: hero.y, left: 2 }];
  assert.ok(heroBlocked(inGap, 'A', heroDef), '英雄在烂柯棋局中也必须拦截');
});

test('禁止运输机套娃装载另一架运输机', () => {
  const s = createMatch({
    ...DEFAULT_CONFIG,
    startEra: 5,
    expansionIds: ['air'],
    godMode: true,
  }, 104);
  s.units = [];
  const t1 = putUnit(s, 'A', 'af_transport', 5, 5);
  const t2 = putUnit(s, 'A', 'af_transport', 5, 6);
  assert.equal(canHold(s.unitTypes.af_transport!, s.unitTypes.af_transport!).ok, false, 'canHold 应拒绝载具装载载具');
  const res = applyAction(s, { type: 'LOAD', unitId: t1.id, cargoId: t2.id });
  assert.equal(res.ok, false, 'LOAD 应拒绝运输机装运输机');
});

test('装甲素体进入运输机后仍计入供电需求与编制', () => {
  setChannelForTest('beta');
  try {
    const s = createMatch({
      ...DEFAULT_CONFIG,
      startEra: 7,
      expansionIds: ['air', 'armor-era7', 'pack-contemporary'],
      godMode: true,
    }, 105);
    s.units = [];
    const plane = putUnit(s, 'A', 'af_transport', 5, 5);
    const hawk = putUnit(s, 'A', 'armor_hawk', 5, 6);
    putUnit(s, 'B', 'militia', 10, 10);

    const beforeRep = energyReport(s, 'A');
    const beforeBreak = energyBreakdown(s, 'A');
    const beforeArmy = armySize(s, 'A');
    assert.ok(beforeRep.demand > 0, '装甲素体应消耗供电');

    const loadedState = must(s, { type: 'LOAD', unitId: plane.id, cargoId: hawk.id });
    assert.equal(energyReport(loadedState, 'A').demand, beforeRep.demand, '装进运输机后供电需求不可归零');
    assert.equal(energyBreakdown(loadedState, 'A').frames, beforeBreak.frames, '装进运输机后装甲台数不变');
    assert.equal(armySize(loadedState, 'A'), beforeArmy, '装进运输机后编制计数不变');
  } finally {
    setChannelForTest(null);
  }
});

test('城郭税官装入运输机后仍受时代上限约束', () => {
  setChannelForTest('beta');
  try {
    const s = createMatch({
      ...DEFAULT_CONFIG,
      startEra: 5,
      expansionIds: ['air', 'city-works'],
    }, 106);
    s.players.A.gold = 99999;
    s.players.A.res = { food: 9999, material: 9999 };
    const cityA = s.cities.find((c) => c.owner === 'A')!;
    for (const c of s.cities) if (c.owner === 'A') c.era = 1;
    s.units = s.units.filter((u) => u.owner !== 'A');

    const plane = putUnit(s, 'A', 'af_transport', cityA.x, cityA.y);
    const tax = putUnit(s, 'A', 'tax_collector', cityA.x, cityA.y + 1);
    const loadedState = must(s, { type: 'LOAD', unitId: plane.id, cargoId: tax.id });

    const second = applyAction(loadedState, { type: 'RECRUIT', cityId: cityA.id, unitType: 'tax_collector' });
    assert.equal(second.ok, false, '税官进入运输机后不得绕过上限再造第二个');
  } finally {
    setChannelForTest(null);
  }
});

test('运输机内单位照常结算中毒、技能冷却，载具移动/易主同步更新乘员，且禁止拆空含舰载机的航母', () => {
  const s = createMatch({
    ...DEFAULT_CONFIG,
    startEra: 5,
    expansionIds: ['air', 'naval'],
    godMode: true,
  }, 107);
  s.units = [];
  const plane = putUnit(s, 'A', 'af_transport', 4, 4);
  const rider = putUnit(s, 'A', 'militia', 4, 5, {
    hp: 3,
    status: { poison: 2 },
    skillCd: { testSkill: 2 },
  });
  putUnit(s, 'B', 'militia', 10, 10);

  let cur = must(s, { type: 'LOAD', unitId: plane.id, cargoId: rider.id });

  // 移动运输机：乘员坐标同步
  cur = must(cur, { type: 'MOVE', unitId: plane.id, x: 6, y: 4 });
  const movedPax = cur.units.find((u) => u.id === plane.id)?.cargo?.[0]!;
  assert.equal(movedPax.x, 6);
  assert.equal(movedPax.y, 4);

  // 过一轮：中毒扣血、技能冷却递减
  cur = advanceFullRound(cur);
  const tickedPax = cur.units.find((u) => u.id === plane.id)?.cargo?.[0];
  if (tickedPax) {
    assert.ok(tickedPax.hp < 3, '运输机内中毒应照常扣血');
    assert.equal(tickedPax.skillCd?.testSkill, 1, '运输机内技能冷却应照常 -1');
  } else {
    assert.ok((cur.lossTally?.A ?? 0) >= 1, '毒死后应清理货舱并记战损');
  }

  // convertUnit 同步转交货舱乘员阵营
  const s2 = createMatch({ ...DEFAULT_CONFIG, startEra: 5, expansionIds: ['air', 'naval'], godMode: true }, 108);
  s2.units = [];
  const p2 = putUnit(s2, 'A', 'af_transport', 4, 4);
  const r2 = putUnit(s2, 'A', 'militia', 4, 5);
  const ld = must(s2, { type: 'LOAD', unitId: p2.id, cargoId: r2.id });
  const liveP2 = ld.units.find((u) => u.id === p2.id)!;
  convertUnit(ld, liveP2, 'B');
  assert.equal(liveP2.owner, 'B');
  assert.equal(liveP2.cargo?.[0]?.owner, 'B', '载具易主后货舱乘员阵营应一并切换');

  // 含舰载机的航母禁止遣散
  const carrier = putUnit(ld, 'A', 'nv_fleet_carrier', 1, 1, {
    custom: { airwing: [{ type: 'af_naval_plane', hp: 70 }] },
  });
  ld.current = 'A';
  const disband = applyAction(ld, { type: 'DISBAND', unitId: carrier.id });
  assert.equal(disband.ok, false, '甲板上停有舰载机时禁止遣散航母');
});

test('保护目标 (keepTarget) 上运输机不误判战败，击杀目标 (killTarget) 上运输机不误判胜利', () => {
  const s = createMatch({
    ...DEFAULT_CONFIG,
    startEra: 5,
    expansionIds: ['air'],
  }, 109);
  s.config = {
    ...s.config,
    level: {
      id: 'stowed-goal-test',
      name: '运输目标测试',
      goals: [
        { kind: 'keepTarget', seat: 'A', unitType: 'archer' },
        { kind: 'killTarget', seat: 'A', unitType: 'knight' },
      ],
    } as never,
  };
  s.outcome = 'goals';
  s.units = [];
  const planeA = putUnit(s, 'A', 'af_transport', 3, 3);
  const vipA = putUnit(s, 'A', 'archer', 3, 4);
  const planeB = putUnit(s, 'B', 'af_transport', 8, 8);
  const bossB = putUnit(s, 'B', 'knight', 8, 9);

  // 己方保护目标上己方运输机：不能判 A 战败
  const s1 = must(s, { type: 'LOAD', unitId: planeA.id, cargoId: vipA.id });
  assert.equal(s1.winner, null, '保护目标进入运输机后不可判败');

  // 敌方击杀目标上敌方运输机：不能判 A 提前胜利
  const s2 = must(s1, { type: 'END_TURN' });
  const s3 = must(s2, { type: 'LOAD', unitId: planeB.id, cargoId: bossB.id });
  assert.equal(s3.winner, null, '击杀目标进入运输机后不可误判胜利');

  // 对照验证：目标确实从货舱移除（真正消失）后，keepTarget 立刻生效判 B 赢
  const s4 = structuredClone(s3);
  s4.units.find((u) => u.id === planeA.id)!.cargo = [];
  const s5 = must(s4, { type: 'END_TURN' });
  assert.equal(s5.winner, 'B', '保护目标真正灭失后应判对手胜');
});

test('黑暗动乱：读碑者与红尘仙躲进运输机后仍照常到点身死或加速衰老', () => {
  const s = createMatch({
    ...DEFAULT_CONFIG,
    startEra: 5,
    expansionIds: ['air', 'cultivation', 'dark-turmoil'],
    godMode: true,
  }, 111);
  s.units = [];
  const plane = putUnit(s, 'A', 'af_transport', 5, 5);
  const doomedReader = putUnit(s, 'A', 'qi-cultivator', 5, 6, {
    custom: { exp: 0, rank: 6, lifespan: 100, doomAt: (s.seatTurn?.A ?? 1) + 1, steleOwner: 'A' },
  });
  const mortal = putUnit(s, 'A', 'mortal-immortal', 6, 5, {
    age: 159,
    custom: { lifespan: 160, dtInit: 1, rank: 8 },
  });
  putUnit(s, 'B', 'militia', 10, 10);

  let cur = must(s, { type: 'LOAD', unitId: plane.id, cargoId: doomedReader.id });
  // 再装红尘仙（需等下回合运输机恢复装卸）
  cur = advanceFullRound(cur);
  // 此时 doomedReader 已到期，应从货舱清除并触发日志
  assert.equal(
    cur.units.find((u) => u.id === plane.id)?.cargo?.some((u) => u.id === doomedReader.id),
    false,
    '读碑者躲进运输机到点后应身死并移出货舱',
  );
  assert.ok(cur.log.some((l) => l.text.includes('读碑的人在载具中走了')));

  // 重新验证红尘仙在运输机中加速衰老死亡
  const s2 = createMatch({
    ...DEFAULT_CONFIG,
    startEra: 5,
    expansionIds: ['air', 'cultivation', 'dark-turmoil'],
    godMode: true,
  }, 112);
  s2.units = [];
  const plane2 = putUnit(s2, 'A', 'af_transport', 5, 5);
  const mortal2 = putUnit(s2, 'A', 'mortal-immortal', 5, 6, {
    age: 159,
    custom: { lifespan: 160, dtInit: 1, rank: 8 },
  });
  putUnit(s2, 'B', 'militia', 10, 10);
  void mortal;

  let cur2 = must(s2, { type: 'LOAD', unitId: plane2.id, cargoId: mortal2.id });
  cur2 = advanceFullRound(cur2);
  // 核心 +1 + 加速衰老（不在沉眠地）+1 => age 161 > 160，坐化移除
  assert.equal(cur2.units.find((u) => u.id === plane2.id)?.cargo?.length ?? 0, 0, '红尘仙在运输机中应加速衰老并死亡');
  assert.ok(cur2.log.some((l) => l.text.includes('红尘仙在载具中寿元耗尽')));
});

test('远征搜掠撤离：运输机在城内时乘员正常带出，不误判阵亡', () => {
  const s = createMatch({
    ...DEFAULT_CONFIG,
    startEra: 5,
    expansionIds: ['air'],
  }, 110);
  const cityA = s.cities.find((c) => c.owner === 'A')!;
  s.units = [];
  s.turn = 8;
  const plane = putUnit(s, 'A', 'af_transport', cityA.x, cityA.y, { rosterUid: 'u-plane' });
  const vet = putUnit(s, 'A', 'militia', cityA.x, cityA.y + 1, { rosterUid: 'u-vet' });
  putUnit(s, 'B', 'militia', 10, 10);

  const loaded = must(s, { type: 'LOAD', unitId: plane.id, cargoId: vet.id });
  const ready = evacReadiness(loaded, 'A');
  assert.equal(ready.ok, true);
  assert.equal(ready.carried, 2, '城内运输机及其乘员均计入带走人数');
  assert.equal(ready.lost, 0, '城内运输机里的老兵不计为丢下');

  const res = settleStage(loaded, initRunner(), {
    run: {
      seed: 110,
      node: 0,
      cityEra: 5,
      roster: [
        { uid: 'u-plane', serial: 1, type: 'af_transport', hp: 120, gear: [null, null, null], cardLv: 0, record: { kills: 0, sorties: 0, extracts: 0, wounds: 0, loot: 0, lastLayer: 5 } },
        { uid: 'u-vet', serial: 2, type: 'militia', hp: 20, gear: [null, null, null], cardLv: 0, record: { kills: 0, sorties: 0, extracts: 0, wounds: 0, loot: 0, lastLayer: 5 } },
      ],
      nextSerial: 3,
      gold: 0,
      expansions: ['air'],
    } as never,
    stageIndex: 0,
    playerSeat: 'A',
    expectedTurns: 10,
    evacTurns: 2,
    healIntake: false,
  });
  assert.equal(res.taken.length, 2, '运输机与乘员应一同安全带出');
  assert.equal(res.fallen.length, 0, '乘员绝不能被误判为阵亡');
});

console.log(`All ${passed} stowed-unit tests passed!`);
