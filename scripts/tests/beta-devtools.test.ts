/**
 * 测试服调试台（beta-devtools）渠道隔离、全通关/全解锁数据完整性与四页签交互单元测试。
 */

import assert from 'node:assert/strict';
import { JSDOM } from 'jsdom';
import { setChannelForTest } from '../../src/core/channel.ts';
import { CHAPTERS } from '../../src/levels/chapters.ts';
import { allManualTermGates, manualGateOpen } from '../../src/core/manual-lock.ts';
import { ITEMS } from '../../src/core/roguelike/items.ts';
import { emptyProfile, parseProfile, serializeProfile } from '../../src/core/roguelike/profile.ts';
import { loadRogueProgress } from '../../src/storage/rogue.ts';
import { readProgress } from '../../src/storage/chapter-progress.ts';
import { tutorialSeen } from '../../src/storage/tutorial-seen.ts';
import { jumpRunTo, setRunWorld, startRun, STEPS_PER_LAYER } from '../../src/roguelike/run.ts';
import {
  buildAllClearedProgress,
  buildUnlockedExpeditionProfile,
  mountBetaDevtools,
} from '../../src/ui/beta-devtools.ts';
import {
  registerMainBetaBridge,
  registerRogue2BetaBridge,
  type MainBetaSnapshot,
  type Rogue2BetaSnapshot,
} from '../../src/ui/beta-devtools-bridge.ts';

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

console.log('\n测试服调试台（beta-devtools）隔离与功能测试');

check('正式服渠道调用 mountBetaDevtools 不挂载任何 DOM 节点', () => {
  const dom = new JSDOM('<!doctype html><html><body></body></html>', { url: 'http://43.139.82.34/' });
  const prevDoc = globalThis.document;
  const prevWin = globalThis.window;
  Object.assign(globalThis, { document: dom.window.document, window: dom.window });
  setChannelForTest('prod', '');
  try {
    const unmount = mountBetaDevtools({ container: dom.window.document.body });
    assert.equal(dom.window.document.querySelector('#beta-devtools-root'), null, '正式服不得挂载调试台');
    unmount();
  } finally {
    setChannelForTest(null, null);
    Object.assign(globalThis, { document: prevDoc, window: prevWin });
  }
});

check('buildAllClearedProgress 全通关全部章节并点亮困难三金星，同时解开规则书收容涂黑', () => {
  const progress = buildAllClearedProgress({}, true, 1_700_000_000_000);
  /* 占位节点（还没做的岔路，levelId 空串，如 C-5b）：不点亮 */
  const playableNodes = CHAPTERS.reduce((s, c) => s + c.nodes.filter((n) => n.levelId).length, 0);
  assert.equal(Object.keys(progress).length, playableNodes, '应覆盖全部有卡片的章节节点');

  const clearedIds = new Set<string>();
  for (const ch of CHAPTERS) {
    for (const node of ch.nodes) {
      if (!node.levelId) continue;
      const rec = progress[node.id];
      assert.ok(rec?.cleared, `节点 ${node.id} 应标记已通关`);
      clearedIds.add(node.levelId);
      clearedIds.add(node.id);
      if (ch.kind !== 'tutorial') {
        assert.ok((rec.stars?.length ?? 0) > 0, `非教程节点 ${node.id} 应点亮困难星级`);
        assert.ok(rec.awards?.every((a) => a.grade === 'gold'), `节点 ${node.id} 应为金星材质`);
      }
    }
  }
  const termGates = Object.values(allManualTermGates()).filter((g) => g.length > 0);
  assert.ok(termGates.length > 0, '应存在非空规则书涂黑锁');
  for (const gate of termGates) {
    assert.equal(manualGateOpen(gate, clearedIds), true, `全通关后应解锁涂黑锁 ${gate.join(',')}`);
  }
});

check('buildUnlockedExpeditionProfile 全解锁兵种、英雄许可与全图鉴且通过档案反序列化往返', () => {
  setChannelForTest('beta', '/beta-test');
  try {
    const unlocked = buildUnlockedExpeditionProfile(emptyProfile(), { enableAllPacks: true });
    assert.ok(unlocked.unlockedUnits.length >= 40, `全解锁兵种数应充足（当前 ${unlocked.unlockedUnits.length}）`);
    assert.ok(unlocked.permits.length >= 5, `全解锁英雄许可数应充足（当前 ${unlocked.permits.length}）`);
    assert.equal(unlocked.discoveredItems?.length, Object.keys(ITEMS).length, '应点亮全部装备图鉴');
    assert.ok(unlocked.expansions?.includes('armor-era7') && unlocked.expansions?.includes('armor-era8'));

    const roundTrip = parseProfile(serializeProfile(unlocked));
    assert.equal(roundTrip.unlockedUnits.length, unlocked.unlockedUnits.length, '反序列化不应丢失解锁兵种');
    assert.equal(roundTrip.permits.length, unlocked.permits.length, '反序列化不应丢失英雄许可');
    assert.equal(roundTrip.discoveredItems?.length, Object.keys(ITEMS).length, '反序列化不应丢失图鉴');
  } finally {
    setChannelForTest(null, null);
  }
});

check('肉鸽 2.0 jumpRunTo 与 setRunWorld 可自由跨层跳步并切换史线', () => {
  const run = startRun(20261227, 'standard', []);
  assert.equal(run.layer, 1);
  jumpRunTo(run, 2, 7, run.seed);
  assert.equal(run.layer, 2);
  assert.equal(run.step, 7);
  assert.equal(run.clock, 7);
  setRunWorld(run, 'cultivation', run.seed);
  assert.equal(run.world, 'cultivation');
  assert.equal(run.worldLock, 'cultivation');
  jumpRunTo(run, 3, STEPS_PER_LAYER, run.seed);
  assert.equal(run.layer, 3);
  assert.equal(run.step, STEPS_PER_LAYER);
});

check('测试服调试台 DOM 交互：F9 开关、四页签操作、联机锁与本地同步事件正常', () => {
  const dom = new JSDOM('<!doctype html><html><body></body></html>', { url: 'http://43.139.82.34/beta-test/' });
  const prev = {
    window: globalThis.window,
    document: globalThis.document,
    localStorage: globalThis.localStorage,
    HTMLElement: globalThis.HTMLElement,
    HTMLInputElement: globalThis.HTMLInputElement,
    HTMLSelectElement: globalThis.HTMLSelectElement,
    HTMLTextAreaElement: globalThis.HTMLTextAreaElement,
    Event: globalThis.Event,
    CustomEvent: globalThis.CustomEvent,
    KeyboardEvent: globalThis.KeyboardEvent,
    MouseEvent: globalThis.MouseEvent,
  };
  Object.assign(globalThis, {
    window: dom.window,
    document: dom.window.document,
    localStorage: dom.window.localStorage,
    HTMLElement: dom.window.HTMLElement,
    HTMLInputElement: dom.window.HTMLInputElement,
    HTMLSelectElement: dom.window.HTMLSelectElement,
    HTMLTextAreaElement: dom.window.HTMLTextAreaElement,
    Event: dom.window.Event,
    CustomEvent: dom.window.CustomEvent,
    KeyboardEvent: dom.window.KeyboardEvent,
    MouseEvent: dom.window.MouseEvent,
  });

  setChannelForTest('beta', '/beta-test');
  const calls: string[] = [];
  const mainSnap: MainBetaSnapshot = {
    turn: 3,
    round: 2,
    current: 'A',
    me: 'A',
    winner: null,
    fog: true,
    gold: 200,
    resources: [{ id: 'food', name: '粮食', value: 100 }],
    selectedUnit: {
      id: 'u1',
      name: '剑修',
      owner: 'A',
      hp: 40,
      maxHp: 60,
      underConstruction: false,
      isCultivator: true,
      rank: 1,
      isArmor: false,
    },
    ownCityMaxEra: 2,
    eraCeiling: 8,
    onlineRoom: false,
    replay: false,
    aiFrozen: false,
    expeditionStage: true,
    chestsLeft: 4,
    evacReady: false,
    evacReason: '第 5 回合起才能撤',
    titleVisible: false,
    expeditionBaseOpen: false,
  };
  const r2Snap: Rogue2BetaSnapshot = {
    inRun: true,
    inBattle: true,
    layer: 2,
    step: 4,
    stepsPerLayer: 10,
    gold: 300,
    clock: 4,
    world: 'base',
    worldLocked: null,
    autoWin: false,
    aiFrozen: false,
    armyCount: 5,
    relicCount: 2,
    battleTurn: 3,
    battleCurrent: 'A',
  };

  let progressEvents = 0;
  let expEvents = 0;
  dom.window.addEventListener('warchess:beta-progress-changed', () => { progressEvents += 1; });
  dom.window.addEventListener('warchess:beta-expedition-sync', () => { expEvents += 1; });

  registerMainBetaBridge({
    snapshot: () => mainSnap,
    addGold: (d) => { mainSnap.gold += d; calls.push(`gold:+${d}`); return 'ok'; },
    setGold: (v) => { mainSnap.gold = v; calls.push(`gold:=${v}`); return 'ok'; },
    addAllResources: (d) => { calls.push(`res:+${d}`); return 'ok'; },
    skipEnemyTurn: () => { calls.push('skip-enemy'); return 'ok'; },
    setAiFrozen: (on) => { mainSnap.aiFrozen = on; calls.push(`freeze:${on}`); return 'ok'; },
    refreshAllOwnUnits: () => { calls.push('refresh'); return 'ok'; },
    toggleFog: () => { mainSnap.fog = !mainSnap.fog; calls.push(`fog:${mainSnap.fog}`); return 'ok'; },
    setOwnCitiesEra: (e) => { mainSnap.ownCityMaxEra = e; calls.push(`era:${e}`); return 'ok'; },
    modifySelectedUnit: (a, r) => { calls.push(`unit:${a}:${r ?? ''}`); return 'ok'; },
    forceOutcome: (o) => { calls.push(`outcome:${o}`); return 'ok'; },
    expeditionUnlockEvac: () => { calls.push('exp-unlock-evac'); return 'ok'; },
    expeditionCollectAllChests: () => { calls.push('exp-chests'); return 'ok'; },
    expeditionEvacNow: () => { calls.push('exp-evac-now'); return 'ok'; },
    openRogue2: () => { calls.push('open-r2'); },
    refreshAfterProgressChange: () => { calls.push('refresh-title'); },
  });

  const unmount = mountBetaDevtools({ container: dom.window.document.body });
  const doc = dom.window.document;
  try {
    // 初始仅显示悬浮按钮
    assert.ok(doc.querySelector('.bdt-fab'), '测试服应显示悬浮工具按钮');
    assert.equal(doc.querySelector('.bdt-panel'), null, '初始状态面板应折叠');

    // 按 F9 展开，默认落到局内调试页
    dom.window.dispatchEvent(new dom.window.KeyboardEvent('keydown', { key: 'F9', bubbles: true }));
    assert.ok(doc.querySelector('.bdt-panel'), '按 F9 应展开调试面板');

    doc.querySelector<HTMLElement>('[data-bdt="gold-add"][data-val="500"]')!.click();
    doc.querySelector<HTMLElement>('[data-bdt="skip-enemy"]')!.click();
    doc.querySelector<HTMLElement>('[data-bdt="toggle-freeze-ai"]')!.click();
    doc.querySelector<HTMLElement>('[data-bdt="set-era"][data-era="6"]')!.click();
    doc.querySelector<HTMLElement>('[data-bdt="exp-evac-now"]')!.click();
    assert.deepEqual(calls.slice(0, 5), ['gold:+500', 'skip-enemy', 'freeze:true', 'era:6', 'exp-evac-now']);

    // 联机房间锁：onlineRoom=true 时局内按钮禁用
    mainSnap.onlineRoom = true;
    doc.querySelector<HTMLElement>('[data-bdt="tab"][data-tab="match"]')!.click();
    assert.equal(doc.querySelector<HTMLButtonElement>('[data-bdt="gold-add"]')?.disabled, true, '联机房间内应禁用改金');
    assert.ok(doc.querySelector('.bdt-banner')?.textContent?.includes('联机房间'));
    mainSnap.onlineRoom = false;

    // 全局进度页：一键全通关
    doc.querySelector<HTMLElement>('[data-bdt="tab"][data-tab="progress"]')!.click();
    doc.querySelector<HTMLElement>('[data-bdt="unlock-all-chapters"]')!.click();
    assert.equal(tutorialSeen(), true, '一键全通关后应标记新手教程已看过');
    assert.ok(Object.keys(readProgress(dom.window.localStorage)).length >= 10, '应写入章节通关记录');
    assert.ok(progressEvents >= 1, '应广播进度变更事件');

    // 远征营地页：加金 + 全解锁
    doc.querySelector<HTMLElement>('[data-bdt="tab"][data-tab="expedition"]')!.click();
    doc.querySelector<HTMLElement>('[data-bdt="exp-gold"][data-val="5000"]')!.click();
    doc.querySelector<HTMLElement>('[data-bdt="exp-unlock-all"]')!.click();
    const savedRogue = loadRogueProgress(dom.window.localStorage);
    assert.equal(savedRogue.profile.gold, 5000, '远征营地应入账 5000 金');
    assert.equal(savedRogue.profile.discoveredItems?.length, Object.keys(ITEMS).length, '远征图鉴应全解锁');
    assert.ok(expEvents >= 2, '远征变更应广播营地同步事件');

    // 肉鸽 2.0 页：挂接桥后执行战内外调试
    registerRogue2BetaBridge({
      snapshot: () => r2Snap,
      addGold: (d) => { r2Snap.gold += d; calls.push(`r2-gold:+${d}`); return 'ok'; },
      setGold: (v) => { r2Snap.gold = v; return 'ok'; },
      setAutoWin: (on) => { r2Snap.autoWin = on; calls.push(`r2-auto:${on}`); return 'ok'; },
      jumpTo: (l, st) => { calls.push(`r2-jump:${l}:${st}`); return 'ok'; },
      setWorld: (w) => { r2Snap.world = w; calls.push(`r2-world:${w}`); return 'ok'; },
      addRelic: (id) => { calls.push(`r2-relic:${id}`); return 'ok'; },
      addUnit: (id) => { calls.push(`r2-unit:${id}`); return 'ok'; },
      promoteArmy: () => { calls.push('r2-promote'); return 'ok'; },
      battleSkipEnemyTurn: () => { calls.push('r2-skip'); return 'ok'; },
      battleSetAiFrozen: (on) => { r2Snap.aiFrozen = on; calls.push(`r2-freeze:${on}`); return 'ok'; },
      battleRefreshOwnUnits: () => { calls.push('r2-refresh'); return 'ok'; },
      battleHealOwnUnits: () => { calls.push('r2-heal'); return 'ok'; },
      battleWeakenEnemies: () => { calls.push('r2-weaken'); return 'ok'; },
      battleInstantWin: () => { calls.push('r2-win'); return 'ok'; },
    });
    doc.querySelector<HTMLElement>('[data-bdt="tab"][data-tab="rogue2"]')!.click();
    doc.querySelector<HTMLElement>('[data-bdt="r2-gold"][data-val="500"]')!.click();
    doc.querySelector<HTMLElement>('[data-bdt="r2-toggle-autowin"]')!.click();
    doc.querySelector<HTMLElement>('[data-bdt="r2-instant-win"]')!.click();
    assert.ok(calls.includes('r2-gold:+500'));
    assert.ok(calls.includes('r2-auto:true'));
    assert.ok(calls.includes('r2-win'));

    // F9 再次收起
    dom.window.dispatchEvent(new dom.window.KeyboardEvent('keydown', { key: 'F9', bubbles: true }));
    assert.equal(doc.querySelector('.bdt-panel'), null, '再次按 F9 应收起面板');
  } finally {
    unmount();
    registerMainBetaBridge(null);
    registerRogue2BetaBridge(null);
    setChannelForTest(null, null);
    Object.assign(globalThis, prev);
  }
});

console.log(`\n通过 ${passed} 项，失败 ${failed} 项\n`);
if (failed > 0) process.exit(1);
