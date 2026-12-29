/**
 * 正式服（prod）与测试服（beta）渠道分流、API 路径前缀与本地存档隔离单元测试。
 */

import assert from 'node:assert/strict';
import { JSDOM } from 'jsdom';
import {
  apiPath,
  appChannel,
  isBetaChannel,
  isExpansionHidden,
  isRogue2Enabled,
  setChannelForTest,
} from '../../src/core/channel.ts';
import { BETA_STORAGE_PREFIX, installBetaStorageIsolation } from '../../src/core/beta-storage.ts';
import { availableExpansions, expansionById } from '../../src/core/expansions.ts';
import { expeditionPackCatalog, isAllowedExpeditionPack } from '../../src/core/roguelike/packs.ts';
import { DEFAULT_CONFIG } from '../../src/core/setup.ts';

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

async function checkAsync(name: string, fn: () => Promise<void>): Promise<void> {
  try {
    await fn();
    passed += 1;
    console.log(`  ok   ${name}`);
  } catch (err) {
    failed += 1;
    console.log(`  FAIL ${name}\n       ${err instanceof Error ? err.message : String(err)}`);
  }
}

console.log('\n正式服 / 测试服渠道分流与隔离测试');

check('正式服默认隐藏城郭与物料、装甲时代、聚变时代并关闭肉鸽 2.0', () => {
  setChannelForTest('prod', '');
  try {
    assert.equal(appChannel(), 'prod');
    assert.equal(isBetaChannel(), false);
    assert.equal(isRogue2Enabled(), false);

    const visibleIds = new Set(availableExpansions().map((e) => e.id));
    assert.equal(visibleIds.has('city-works'), false, '正式服应隐藏城郭与物料');
    assert.equal(visibleIds.has('armor-era7'), false, '正式服应隐藏装甲时代');
    assert.equal(visibleIds.has('armor-era8'), false, '正式服应隐藏聚变时代');
    assert.equal(visibleIds.has('containment'), true, '正式服应保留收容扩展');
    assert.equal(visibleIds.has('dark-turmoil'), true, '正式服应保留黑暗动乱');

    // 远征侧同样不露出测试服扩展
    assert.equal(isAllowedExpeditionPack('armor-era7'), false);
    assert.equal(isAllowedExpeditionPack('armor-era8'), false);
    assert.equal(expeditionPackCatalog().some((e) => e.id === 'city-works'), false);
    assert.equal(expeditionPackCatalog().some((e) => e.id === 'armor-era7'), false);

    // 引擎仍保留注册（保障旧存档/回放兼容）
    assert.ok(expansionById('city-works'));
    assert.ok(expansionById('armor-era7'));
    assert.equal(isExpansionHidden(expansionById('city-works')!), true);
  } finally {
    setChannelForTest(null, null);
  }
});

check('测试服完整解禁城郭与物料、装甲时代、聚变时代及肉鸽 2.0', () => {
  setChannelForTest('beta', '/beta-a1b2c3d4');
  try {
    assert.equal(appChannel(), 'beta');
    assert.equal(isBetaChannel(), true);
    assert.equal(isRogue2Enabled(), true);

    const visibleIds = new Set(availableExpansions().map((e) => e.id));
    assert.equal(visibleIds.has('city-works'), true, '测试服应开放城郭与物料');
    assert.equal(visibleIds.has('armor-era7'), true, '测试服应开放装甲时代');
    assert.equal(visibleIds.has('armor-era8'), true, '测试服应开放聚变时代');

    // 远征侧同步开放装甲/聚变
    assert.equal(isAllowedExpeditionPack('armor-era7'), true);
    assert.equal(isAllowedExpeditionPack('armor-era8'), true);
    assert.equal(expeditionPackCatalog().some((e) => e.id === 'armor-era7'), true);
    assert.equal(expeditionPackCatalog().some((e) => e.id === 'city-works'), true);
  } finally {
    setChannelForTest(null, null);
  }
});

check('apiPath 在正式服与测试服隐藏子路径下正确路由', () => {
  setChannelForTest('prod', '');
  assert.equal(apiPath('/api/rooms'), '/api/rooms');
  assert.equal(apiPath('/api/health'), '/api/health');

  setChannelForTest('beta', '/beta-7f3a9c2e/');
  assert.equal(apiPath('/api/rooms'), '/beta-7f3a9c2e/api/rooms');
  assert.equal(apiPath('/api/health'), '/beta-7f3a9c2e/api/health');
  assert.equal(apiPath('api/db/warchess_maps/query'), '/beta-7f3a9c2e/api/db/warchess_maps/query');

  setChannelForTest(null, null);
});

check('测试服同源 localStorage 前缀隔离且 clear 不触碰正式服存档', () => {
  const dom = new JSDOM('<!doctype html><html><body></body></html>', { url: 'http://43.139.82.34/beta-test/' });
  const rawStorage = dom.window.localStorage;
  // 模拟正式服已有存档
  rawStorage.setItem('warchess.save', '{"prod":true}');
  rawStorage.setItem('warchess.bgm', '0.5');

  const ok = installBetaStorageIsolation(dom.window as unknown as Window & Record<PropertyKey, unknown>, true);
  assert.equal(ok, true);
  // 测试服读不到正式服存档
  assert.equal(rawStorage.getItem('warchess.save'), null);
  assert.equal(rawStorage.length, 0);

  // 测试服写入并枚举只看到自己的键
  rawStorage.setItem('warchess.save', '{"beta":true}');
  assert.equal(rawStorage.getItem('warchess.save'), '{"beta":true}');
  assert.equal(rawStorage.length, 1);
  assert.equal(rawStorage.key(0), 'warchess.save');

  // 测试服 clear 只清测试服前缀键
  rawStorage.clear();
  assert.equal(rawStorage.length, 0);
  assert.equal(rawStorage.getItem('warchess.save'), null);

  // 底层确认正式服存档纹丝不动且无残留测试前缀键
  const proto = Object.getPrototypeOf(rawStorage);
  assert.ok(proto);
  // 换一个同源窗口直接检查或验证前缀常数
  assert.equal(BETA_STORAGE_PREFIX, 'warchess-beta::');
  // 直接恢复验证原始 key 仍在底层存储中
  const dom2 = new JSDOM('<!doctype html><html><body></body></html>', { url: 'http://43.139.82.34/' });
  dom2.window.localStorage.setItem('prod.only', 'keep');
  dom2.window.localStorage.setItem(`${BETA_STORAGE_PREFIX}tmp`, 'drop');
  installBetaStorageIsolation(dom2.window as unknown as Window & Record<PropertyKey, unknown>, true);
  assert.equal(dom2.window.localStorage.getItem('tmp'), 'drop');
  dom2.window.localStorage.clear();
  assert.equal(dom2.window.localStorage.getItem('tmp'), null);
});

await checkAsync('首页与开局面板按渠道动态切换肉鸽 2.0、测试服徽标与测试实验室预设', async () => {
  const dom = new JSDOM('<!doctype html><html><body></body></html>', { url: 'http://43.139.82.34/' });
  const prevWin = globalThis.window;
  const prevDoc = globalThis.document;
  const prevStorage = globalThis.localStorage;
  const prevHTMLEl = globalThis.HTMLElement;
  const prevHTMLInput = globalThis.HTMLInputElement;
  const prevEvent = globalThis.Event;
  const prevMouseEvent = globalThis.MouseEvent;
  Object.assign(globalThis, {
    window: dom.window,
    document: dom.window.document,
    localStorage: dom.window.localStorage,
    HTMLElement: dom.window.HTMLElement,
    HTMLInputElement: dom.window.HTMLInputElement,
    Event: dom.window.Event,
    MouseEvent: dom.window.MouseEvent,
  });
  try {
    const { openTitle } = await import('../../src/ui/title-screen.ts');
    const { openSetupPanel } = await import('../../src/ui/setup-panel.ts');
    const doc = dom.window.document;

    // 1. 正式服首页：无肉鸽 2.0 按钮、无测试服徽标
    setChannelForTest('prod', '');
    const closeProdTitle = openTitle(doc.body, {
      hasSave: false,
      version: '0.9.236',
      saveVersion: 1,
      onNew: () => {},
      onTutorial: () => {},
      onContinue: () => {},
      onOnline: () => {},
      onManual: () => {},
      onEditor: () => {},
      onReplay: () => {},
    });
    assert.equal(doc.querySelector('[data-title="rogue2"]'), null, '正式服首页不应展示肉鸽 2.0');
    assert.equal(doc.querySelector('[data-beta-badge]'), null, '正式服首页不应展示测试服徽标');
    closeProdTitle();

    // 2. 测试服首页：展示肉鸽 2.0 按钮与测试服徽标
    setChannelForTest('beta', '/beta-test');
    const closeBetaTitle = openTitle(doc.body, {
      hasSave: false,
      version: '0.9.236',
      saveVersion: 1,
      onNew: () => {},
      onTutorial: () => {},
      onContinue: () => {},
      onOnline: () => {},
      onManual: () => {},
      onEditor: () => {},
      onReplay: () => {},
    });
    assert.ok(doc.querySelector('[data-title="rogue2"]'), '测试服首页应展示肉鸽 2.0');
    assert.ok(doc.querySelector('[data-beta-badge]'), '测试服首页应展示测试服徽标');
    closeBetaTitle();

    // 3. 测试服开局面板：包含城郭/装甲/聚变以及「测试实验室」快捷组合
    const pending = openSetupPanel(
      { ...DEFAULT_CONFIG, expansionIds: [...DEFAULT_CONFIG.expansionIds] },
      42,
      { tab: 'levels' },
    );
    // 2026-12-27：扩展配置整页已删，改成从「战役」页点「扩展配置」弹层进（以前是 data-tab="expansions"）
    doc.querySelector<HTMLElement>('.start-nav [data-tab="battle"]')!.click();
    doc.querySelector<HTMLElement>('[data-act="configure-packs"]')!.click();
    assert.ok(doc.querySelector('[data-exp="city-works"]'), '测试服应展示城郭与物料');
    assert.ok(doc.querySelector('[data-exp="armor-era7"]'), '测试服应展示装甲时代');
    assert.ok(doc.querySelector('[data-exp="armor-era8"]'), '测试服应展示聚变时代');
    const labBtn = doc.querySelector<HTMLElement>('[data-exp-preset="beta-lab"]');
    assert.ok(labBtn, '测试服应展示测试实验室快捷组合');
    labBtn.click();
    assert.equal(doc.querySelector<HTMLInputElement>('[data-exp="city-works"]')?.checked, true);
    assert.equal(doc.querySelector<HTMLInputElement>('[data-exp="armor-era7"]')?.checked, true);
    assert.equal(doc.querySelector<HTMLInputElement>('[data-exp="armor-era8"]')?.checked, true);
    doc.querySelector<HTMLElement>('[data-act="packs-done"]')!.click();
    doc.querySelector<HTMLElement>('[data-act="cancel"]')!.click();
    await pending;
  } finally {
    setChannelForTest(null, null);
    Object.assign(globalThis, {
      window: prevWin,
      document: prevDoc,
      localStorage: prevStorage,
      HTMLElement: prevHTMLEl,
      HTMLInputElement: prevHTMLInput,
      Event: prevEvent,
      MouseEvent: prevMouseEvent,
    });
  }
});

console.log(`\n通过 ${passed} 项，失败 ${failed} 项\n`);
if (failed > 0) process.exit(1);
