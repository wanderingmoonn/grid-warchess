/**
 * 「借兵还将」模式自动化回归测试：
 *   1. 全量兵池/流派/特性目录完整性校验；
 *   2. 营火借兵预演、借特性 + 高数值借壳、原主换招抉择与肉鸽招募成长闭环；
 *   3. 真实核心战斗引擎验证：裂殖骑士阵亡生 2 名不可再裂殖的小骑士、余烬弩兵留蛋、
 *      连射史莱姆每回合 2 次攻击、高数值变体精确生效、助攻/击杀追踪准确。
 */
import assert from 'node:assert/strict';
import { JSDOM } from 'jsdom';
import { applyAction, attacksPerTurn } from '../../src/core/rules.ts';
import { validateLevel } from '../../src/core/level.ts';
import { baseUnitType } from '../../src/core/unit-variant.ts';
import {
  FACTION_PRESETS,
  RECRUIT_POOLS,
  TRAIT_CATALOG,
  baseUnitDef,
  hasBaseUnitDef,
  signatureTraitOf,
} from '../../src/borrow-loan/roster.ts';
import {
  buyShopOffer,
  createBorrowRun,
  departFromCamp,
  finishSettlementToCamp,
  healAllAtCamp,
  pickDraftOption,
  previewLoanOutcome,
  resolveSettlementDecision,
  setCampLoanPick,
  settleBattle,
  unitDisplayName,
  unitEffectiveStats,
} from '../../src/borrow-loan/engine.ts';
import {
  battleOutcome,
  buildBorrowBattle,
  createBattleTracker,
  finalizeBattleReport,
  recordBattleStep,
} from '../../src/borrow-loan/battle.ts';
import { mountBorrowBattle } from '../../src/borrow-loan/battle-screen.ts';

let passed = 0;
let failed = 0;

function test(name: string, fn: () => void): void {
  try {
    fn();
    console.log(`  ok   ${name}`);
    passed += 1;
  } catch (err) {
    console.error(`  FAIL ${name}`);
    console.error(err);
    failed += 1;
  }
}

console.log('\n借兵还将模式完整回归测试');

test('全部开局流派与三阶段肉鸽招募池兵种均存在于引擎表并具备合法招牌特性', () => {
  for (const preset of FACTION_PRESETS) {
    assert.equal(preset.starterUnits.length, 3, `流派 ${preset.id} 应有 3 名首发`);
    for (const id of preset.starterUnits) {
      assert.ok(hasBaseUnitDef(id), `缺失首发兵种 ${id}`);
      const sig = signatureTraitOf(id);
      assert.ok(sig && TRAIT_CATALOG[sig], `兵种 ${id} 缺少合法招牌特性`);
    }
  }
  for (const tier of [1, 2, 3] as const) {
    assert.ok(RECRUIT_POOLS[tier].length >= 10, `第 ${tier} 阶招募池过小`);
    for (const id of RECRUIT_POOLS[tier]) {
      assert.ok(hasBaseUnitDef(id), `缺失招募池兵种 ${id}`);
      const sig = signatureTraitOf(id);
      assert.ok(sig && TRAIT_CATALOG[sig], `招募池兵种 ${id} 缺少招牌特性`);
    }
  }
});

test('营火借兵预演、高数值借壳、特性领悟抉择与 4 战完整肉鸽闭环', () => {
  const run = createBorrowRun({
    seed: 20270102,
    controlMode: 'dual',
    factionA: 'human-vanguard', // knight, crossbow, paladin
    factionB: 'fantasy-myths', // slime(50hp), elf-archer(5rng), assassin(26atk,4mv)
  });
  assert.equal(run.stages.length, 4);
  assert.equal(run.phase, 'battle');

  // 第 1 战胜利 -> 直接进营火（首战无借兵）
  settleBattle(run, {
    won: true,
    rounds: 5,
    enemiesLeft: 0,
    metrics: {
      [run.squads.A[0]!.uid]: { uid: run.squads.A[0]!.uid, kills: 2, assists: 1, damageDealt: 50, survived: true, endHpRatio: 0.7 },
      [run.squads.B[0]!.uid]: { uid: run.squads.B[0]!.uid, kills: 1, assists: 1, damageDealt: 30, survived: true, endHpRatio: 0.8 },
    },
  });
  assert.equal(run.phase, 'camp');
  assert.ok(run.gold >= 215, '首战胜利后应增加军费');
  assert.equal(run.squads.A[0]!.level, 2, '拿到 2 杀 1 助应晋升为老兵 Lv.2');

  // 肉鸽招募：A / B 各自选一项，营火医疗与商店购买
  assert.ok(pickDraftOption(run, 'A', 0).ok);
  assert.ok(pickDraftOption(run, 'B', 0).ok);
  assert.ok(healAllAtCamp(run).ok);
  assert.ok(run.squads.A.every((u) => u.hpRatio === 1));

  // 挑 A 的骑士 与 B 的史莱姆互借，验证实时借兵预演
  const knight = run.squads.A.find((u) => u.typeId === 'knight')!;
  const slime = run.squads.B.find((u) => u.typeId === 'slime')!;
  setCampLoanPick(run, 'A', knight.uid);
  setCampLoanPick(run, 'B', slime.uid);

  const fcKnight = previewLoanOutcome(run, 'A', knight.uid)!;
  assert.ok(fcKnight.traitCandidates.some((t) => t.traitId === 'split'), '借给奇想队应预告可学「裂殖」');
  assert.ok(fcKnight.statCandidates.length >= 1, '骑士借给含高血/高攻/高移同袍的 B 队应有高数值候选');

  const fcSlime = previewLoanOutcome(run, 'B', slime.uid)!;
  assert.ok(fcSlime.statCandidates.some((s) => s.stat === 'atk'), '低攻史莱姆借给高攻人族队应预告可借攻击');

  const shopUnit = run.shop.find((s) => s.kind === 'forge');
  if (shopUnit && run.gold >= shopUnit.price) {
    assert.ok(buyShopOffer(run, shopUnit.id, 'A', knight.uid).ok);
  }

  // 出发第 2 战
  departFromCamp(run);
  assert.equal(run.phase, 'battle');
  assert.equal(run.stageIdx, 1);
  assert.equal(run.activeLoans.length, 2);

  // 第 2 战胜利，借兵双方均拿到助攻与击杀 -> 触发还将结算
  settleBattle(run, {
    won: true,
    rounds: 6,
    enemiesLeft: 0,
    metrics: {
      [knight.uid]: { uid: knight.uid, kills: 2, assists: 1, damageDealt: 58, survived: true, endHpRatio: 0.6 },
      [slime.uid]: { uid: slime.uid, kills: 1, assists: 2, damageDealt: 34, survived: false, endHpRatio: 0 },
    },
  });
  assert.equal(run.phase, 'settle');
  assert.equal(run.pendingSettlements.length, 2);

  const knightSettle = run.pendingSettlements.find((s) => s.uid === knight.uid)!;
  const slimeSettle = run.pendingSettlements.find((s) => s.uid === slime.uid)!;
  assert.equal(knightSettle.grade, 'great');
  assert.ok(knightSettle.offeredTrait, '骑士应领悟特性');
  assert.ok(slimeSettle.statGains.length >= 1, '低攻史莱姆归队应借回至少一项高数值');
  assert.ok(slime.hpRatio >= 0.55, '借出阵亡后归营应保底 55% 血量归还');
  assert.ok(run.stats.totalStatPointsBorrowed > 0, '累计借壳属性点应 > 0');

  // 原主拍板接受新特性
  resolveSettlementDecision(run, knight.uid, 'take-new');
  resolveSettlementDecision(run, slime.uid, 'take-new');
  assert.ok(knight.borrowedTrait !== null);
  assert.ok(slime.borrowedTrait !== null);
  assert.notEqual(unitDisplayName(knight), baseUnitDef('knight').name, '习得特性后名字应带上前缀称号');
  assert.ok(finishSettlementToCamp(run));
  assert.equal(run.phase, 'camp');

  // 第 3 战 -> 第 4 战终局首领 -> 胜利
  departFromCamp(run);
  settleBattle(run, { won: true, rounds: 7, enemiesLeft: 0, metrics: {} });
  if (run.phase === 'settle') {
    for (const s of run.pendingSettlements) {
      if (s.decision === 'pending') resolveSettlementDecision(run, s.uid, 'keep-old');
    }
    finishSettlementToCamp(run);
  }
  departFromCamp(run);
  assert.equal(run.stageIdx, 3);
  settleBattle(run, { won: true, rounds: 9, enemiesLeft: 0, metrics: {} });
  assert.equal(run.phase, 'victory');
});

test('真实引擎战斗验证：裂殖骑士分身、余烬弩兵留蛋、连射史莱姆双击与借壳高数值精确生效', () => {
  const run = createBorrowRun({
    seed: 998877,
    controlMode: 'dual',
    factionA: 'human-vanguard',
    factionB: 'fantasy-myths',
  });

  const knight = run.squads.A.find((u) => u.typeId === 'knight')!;
  const crossbow = run.squads.A.find((u) => u.typeId === 'crossbow')!;
  const slime = run.squads.B.find((u) => u.typeId === 'slime')!;

  // 分别赋予借来的裂殖、余烬重生、连射 + 高数值借壳
  knight.borrowedTrait = 'split';
  knight.statBonus = { atk: 9, armor: 3, hp: 18, move: 1, range: 1 };
  crossbow.borrowedTrait = 'rebirth';
  slime.borrowedTrait = 'double-shot';
  slime.statBonus.atk = 10;

  // 设定互借：骑士归 B 指挥、史莱姆归 A 指挥
  run.activeLoans = [
    { from: 'A', to: 'B', uid: knight.uid },
    { from: 'B', to: 'A', uid: slime.uid },
  ];

  const bundle = buildBorrowBattle(run);
  const { state, unitIdToUid } = bundle;
  const tracker = createBattleTracker(bundle, run);

  const findEngineUnit = (uid: string) =>
    state.units.find((u) => unitIdToUid.get(u.id) === uid)!;

  const eKnight = findEngineUnit(knight.uid);
  const eCrossbow = findEngineUnit(crossbow.uid);
  const eSlime = findEngineUnit(slime.uid);

  // 1) 验证互借后的战场归属与高数值变体
  assert.equal(eKnight.owner, 'B', '借出的骑士在战场上应由 B 指挥');
  assert.equal(eSlime.owner, 'A', '借出的史莱姆在战场上应由 A 指挥');
  assert.equal(baseUnitType(eKnight.type), 'knight', '变体 ID 必须可被核心 baseUnitType 还原');
  const kDef = state.unitTypes[eKnight.type]!;
  const expectedK = unitEffectiveStats(run, knight, { isLentInBattle: true });
  assert.equal(kDef.atk, expectedK.atk);
  assert.equal(kDef.armor, expectedK.armor);
  assert.equal(kDef.maxHp, expectedK.maxHp);
  assert.equal(kDef.move, expectedK.move);
  assert.equal(kDef.range, expectedK.range);
  assert.equal(kDef.artId, 'knight');

  // 2) 验证「连射史莱姆」原生 attacksPerTurn === 2
  assert.equal(attacksPerTurn(state, eSlime), 2, '借来连射的史莱姆每回合应可攻击 2 次');

  // 3) 验证助攻与击杀追踪：史莱姆先打伤敌人，再由同盟收尾
  const foe = state.units.find((u) => u.owner === 'C' && u.hp > 0)!;
  eSlime.x = 5;
  eSlime.y = 5;
  eCrossbow.x = 5;
  eCrossbow.y = 7;
  foe.x = 5;
  foe.y = 6;
  foe.hp = 24;
  state.current = 'A';

  const beforeHit = state;
  const hitAct = { type: 'ATTACK' as const, unitId: eSlime.id, targetId: foe.id };
  const hitRes = applyAction(beforeHit, hitAct);
  assert.ok(hitRes.ok, `史莱姆攻击应成功: ${hitRes.ok ? '' : hitRes.reason}`);
  recordBattleStep(tracker, beforeHit, hitRes.state, hitAct);

  // 若第一次攻击还没打死，让弩兵补刀，验证史莱姆拿助攻、弩兵拿击杀
  let curState = hitRes.state;
  const foeAfterHit = curState.units.find((u) => u.id === foe.id);
  if (foeAfterHit && foeAfterHit.hp > 0) {
    foeAfterHit.hp = 5;
    const finishAct = { type: 'ATTACK' as const, unitId: eCrossbow.id, targetId: foe.id };
    const finishRes = applyAction(curState, finishAct);
    assert.ok(finishRes.ok, `弩兵补刀应成功: ${finishRes.ok ? '' : finishRes.reason}`);
    recordBattleStep(tracker, curState, finishRes.state, finishAct);
    curState = finishRes.state;
    assert.equal(tracker.metrics.get(slime.uid)!.assists, 1, '先打伤再由队友击杀应记 1 次助攻');
    assert.equal(tracker.metrics.get(crossbow.uid)!.kills, 1, '补刀者应记 1 次击杀');
  } else {
    assert.equal(tracker.metrics.get(slime.uid)!.kills, 1, '一击毙命应记 1 次击杀');
  }

  // 4) 验证「裂殖骑士」阵亡时原生分裂出 2 名不可再裂殖的迷你骑士分身
  const killerFoe = curState.units.find((u) => u.owner === 'C' && u.hp > 0)!;
  const liveKnight = curState.units.find((u) => u.id === eKnight.id)!;
  liveKnight.x = 6;
  liveKnight.y = 4;
  liveKnight.hp = 1;
  killerFoe.x = 6;
  killerFoe.y = 3;
  killerFoe.acted = false;
  killerFoe.attacksLeft = 2;
  curState.current = 'C';

  const killKnightRes = applyAction(curState, { type: 'ATTACK', unitId: killerFoe.id, targetId: liveKnight.id });
  assert.ok(killKnightRes.ok, `敌军击杀残血裂殖骑士应成功: ${killKnightRes.ok ? '' : killKnightRes.reason}`);
  const clones = killKnightRes.state.units.filter((u) => u.type.includes(`@bl_mini_${knight.uid}`));
  assert.equal(clones.length, 2, '裂殖骑士阵亡应原生分裂出 2 名骑士·分身');
  const cloneDef = killKnightRes.state.unitTypes[clones[0]!.type]!;
  assert.equal(cloneDef.artId, 'knight', '骑士分身应沿用骑士立绘');
  assert.ok(!(cloneDef.abilities ?? []).includes('split'), '骑士分身不可继续裂殖');

  // 5) 验证「余烬弩兵」阵亡时原生留下可孵化的蛋
  const s5 = killKnightRes.state;
  const liveCrossbow = s5.units.find((u) => u.id === eCrossbow.id)!;
  const killer2 = s5.units.find((u) => u.owner === 'C' && u.hp > 0 && u.id !== killerFoe.id) ?? killerFoe;
  liveCrossbow.x = 3;
  liveCrossbow.y = 4;
  liveCrossbow.hp = 1;
  killer2.x = 3;
  killer2.y = 3;
  killer2.acted = false;
  killer2.attacksLeft = 2;
  s5.current = 'C';

  const killCrossbowRes = applyAction(s5, { type: 'ATTACK', unitId: killer2.id, targetId: liveCrossbow.id });
  assert.ok(killCrossbowRes.ok, `击杀余烬弩兵应成功: ${killCrossbowRes.ok ? '' : killCrossbowRes.reason}`);
  assert.ok(killCrossbowRes.state.pendingEgg, '余烬弩兵阵亡应留下重生蛋');
  assert.equal(killCrossbowRes.state.pendingEgg?.type, eCrossbow.type, '蛋孵化的应是该余烬弩兵本体变体');

  // 6) 验证胜负与战报汇总
  assert.equal(battleOutcome(killCrossbowRes.state), null);
  const report = finalizeBattleReport(tracker, killCrossbowRes.state, true);
  assert.ok(report.metrics[slime.uid]!.damageDealt > 0);
});

test('全部 4 张关卡地图与配置均严格通过 validateLevel 校验', () => {
  const run = createBorrowRun({ seed: 4246 });
  for (let i = 0; i < run.stages.length; i += 1) {
    run.stageIdx = i;
    const bundle = buildBorrowBattle(run);
    const lvl = bundle.state.config.level;
    assert.ok(lvl, `第 ${i + 1} 关应保留关卡快照`);
    const v = validateLevel(lvl!);
    assert.ok(v.ok, `第 ${i + 1} 关校验失败: ${v.ok ? '' : v.errors.join('; ')}`);
  }
});

test('战斗屏复用主战斗 UI 壳，选中我方单位显示红格可攻击范围且右侧栏按钮可用', () => {
  const dom = new JSDOM('<!doctype html><html><body><div id="borrow-loan-root"><div class="bl-stage"></div></div></body></html>', {
    url: 'http://localhost/',
  });
  const prevWin = (globalThis as Record<string, unknown>).window;
  const prevDoc = (globalThis as Record<string, unknown>).document;
  const prevStorage = (globalThis as Record<string, unknown>).localStorage;
  const prevNode = (globalThis as Record<string, unknown>).Node;
  const prevEl = (globalThis as Record<string, unknown>).HTMLElement;
  const prevMouse = (globalThis as Record<string, unknown>).MouseEvent;
  const prevAbort = (globalThis as Record<string, unknown>).AbortController;
  Object.assign(globalThis, {
    window: dom.window,
    document: dom.window.document,
    localStorage: dom.window.localStorage,
    Node: dom.window.Node,
    HTMLElement: dom.window.HTMLElement,
    MouseEvent: dom.window.MouseEvent,
    AbortController: dom.window.AbortController,
  });
  try {
    const run = createBorrowRun({ seed: 20270102, controlMode: 'dual' });
    const host = dom.window.document.querySelector<HTMLElement>('.bl-stage')!;
    const unmount = mountBorrowBattle(host, run, { onDone: () => {}, onExit: () => {} });

    // 1) 必须挂载主战斗 UI 壳，而非自建绿底外壳
    assert.ok(host.querySelector('.app.bl-battle-app > .battle-header > .topbar'), '应复用 .app > .battle-header > .topbar');
    assert.ok(host.querySelector('.app.bl-battle-app > .battle-header > .battle-status'), '应复用 .battle-status');
    assert.ok(host.querySelector('.app.bl-battle-app > .main > .board-wrap .board'), '应复用 .main > .board-wrap .board');
    assert.ok(host.querySelector('.app.bl-battle-app > .main > .side-drawer > .side'), '应复用 .side-drawer > .side');
    assert.equal(host.querySelector('.bl-battle-shell'), null, '不得残存另起炉灶的 .bl-battle-shell');

    // 2) 点击甲方单位徽章后，棋盘应同时渲染蓝格可达 (.reach) 与红格可攻击范围 (.threat)
    const firstTeamAChip = host.querySelector<HTMLButtonElement>('.bl-armychip.team-a');
    assert.ok(firstTeamAChip, '侧栏顶部应有甲方单位快选徽章');
    firstTeamAChip.click();
    assert.ok(host.querySelectorAll('.board .tile.reach').length > 0, '选中待命我方单位应显示蓝色可达格');
    assert.ok(host.querySelectorAll('.board .tile.threat').length > 0, '选中待命我方单位应显示红色可攻击范围格');

    // 3) 右侧栏标准 data-act="unit-tab" 与 data-act="end-turn" 应真实响应
    const actionTab = host.querySelector<HTMLButtonElement>('.side [data-act="unit-tab"][data-tab="action"]');
    assert.ok(actionTab, '选中单位后右侧栏应渲染 renderPanel 的单位页签');
    actionTab.click();
    assert.equal(
      host.querySelector('.side [data-act="unit-tab"][data-tab="action"]')?.getAttribute('aria-selected'),
      'true',
      '点击单位动作页签应切换选中态',
    );
    const endTurnBtn = host.querySelector<HTMLButtonElement>('.side [data-act="end-turn"]');
    assert.ok(endTurnBtn && !endTurnBtn.disabled, '右侧栏应有可用的结束回合按钮');
    endTurnBtn.click();
    assert.ok(
      host.querySelector('[data-ref="who"]')?.textContent?.includes('乙'),
      '点击结束回合后行动方应交接给乙方',
    );

    unmount();
    assert.ok(!dom.window.document.getElementById('borrow-loan-root')?.classList.contains('bl-in-battle'));
  } finally {
    Object.assign(globalThis, {
      window: prevWin,
      document: prevDoc,
      localStorage: prevStorage,
      Node: prevNode,
      HTMLElement: prevEl,
      MouseEvent: prevMouse,
      AbortController: prevAbort,
    });
    dom.window.close();
  }
});

console.log(`\n通过 ${passed} 项，失败 ${failed} 项`);
if (failed > 0) process.exit(1);
