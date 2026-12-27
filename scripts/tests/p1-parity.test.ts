/**
 * P1 全可见扩展美术/战斗/行军/建筑受击 100% 覆盖率 + 开局入口收敛/扩展快捷组合测试。
 */

import assert from 'node:assert/strict';
import { JSDOM } from 'jsdom';
import { UNIT_TYPES } from '../../src/core/config.ts';
import { EXPANSIONS, availableExpansions } from '../../src/core/expansions.ts';
import { DEFAULT_CONFIG } from '../../src/core/setup.ts';
import { hasAngledUnitArt } from '../../src/ui/angled-units.ts';
import { registerContainmentArt } from '../../src/ui/containment/index.ts';
import { registerDarkTurmoilArt } from '../../src/ui/dark-turmoil/index.ts';
import { registerCultivationArt } from '../../src/ui/cultivation/index.ts';
import { combatModel } from '../../src/ui/combat-art.ts';
import { travelKind } from '../../src/ui/march.ts';
import { isEarlyStructure } from '../../src/ui/combat-reaction.ts';

registerContainmentArt();
registerDarkTurmoilArt();
registerCultivationArt();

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

console.log('\nP1 全扩展美术动效覆盖率与开局体验测试');

// 雕像沿用原版贴图且无步态；蜡像运行时动态复用宿主单位贴图加蜡质滤镜
const LEGACY_OR_COPY_ART = new Set(['__city__', 'statue', 'wax-effigy']);

check('本体与全部可见扩展 100% 具备斜俯视 3D 兵种美术', () => {
  const missing: string[] = [];
  for (const u of Object.values(UNIT_TYPES)) {
    if (LEGACY_OR_COPY_ART.has(u.id)) continue;
    if (!hasAngledUnitArt(u.id)) missing.push(`core:${u.id}`);
  }
  for (const e of EXPANSIONS) {
    if (e.hidden || !e.units?.length) continue;
    for (const u of e.units) {
      if (LEGACY_OR_COPY_ART.has(u.id)) continue;
      if (!hasAngledUnitArt(u.id)) missing.push(`${e.id}:${u.id}`);
    }
  }
  assert.deepEqual(missing, [], `存在缺少斜俯视美术的可见兵种: ${missing.join(', ')}`);
});

check('收容 R4 新增 5 个单位全部完成美术注册与动效接入', () => {
  for (const id of ['bouncy-ball', 'gel-lump', 'reality-anchor', 'reality-anchor-cart', 'reaper']) {
    assert.equal(hasAngledUnitArt(id), true, `缺少收容 R4 美术: ${id}`);
  }
  for (const id of ['bouncy-ball', 'gel-lump', 'reaper']) {
    assert.ok(combatModel(id), `缺少收容 R4 战斗动画: ${id}`);
  }
  assert.equal(travelKind('bouncy-ball'), 'cart');
  assert.equal(travelKind('gel-lump'), 'foot');
  assert.equal(travelKind('reality-anchor-cart'), 'cart');
  assert.equal(travelKind('reaper'), 'cart');
  assert.equal(isEarlyStructure('reality-anchor'), true);
});

check('本体与全部可见扩展的攻击单位 100% 具备战斗动画模型', () => {
  const missing: string[] = [];
  for (const u of Object.values(UNIT_TYPES)) {
    if (u.id === '__city__' || (u.atk ?? 0) <= 0) continue;
    if (!combatModel(u.id)) missing.push(`core:${u.id}`);
  }
  for (const e of EXPANSIONS) {
    if (e.hidden || !e.units?.length) continue;
    for (const u of e.units) {
      if ((u.atk ?? 0) <= 0) continue;
      if (!combatModel(u.id)) missing.push(`${e.id}:${u.id}`);
    }
  }
  assert.deepEqual(missing, [], `存在缺少战斗动画的可见兵种: ${missing.join(', ')}`);
});

check('本体与全部可见扩展的可移动单位（雕像除外）100% 具备行军步态', () => {
  const missing: string[] = [];
  for (const u of Object.values(UNIT_TYPES)) {
    if (u.id === '__city__' || (u.move ?? 0) <= 0) continue;
    if (!travelKind(u.id)) missing.push(`core:${u.id}`);
  }
  for (const e of EXPANSIONS) {
    if (e.hidden || !e.units?.length) continue;
    for (const u of e.units) {
      if (u.id === 'statue' || (u.move ?? 0) <= 0) continue;
      if (!travelKind(u.id)) missing.push(`${e.id}:${u.id}`);
    }
  }
  assert.deepEqual(missing, [], `存在缺少行军步态的可见兵种: ${missing.join(', ')}`);
});

check('城郭/收容/黑暗动乱全部固定建筑均已接入建筑受击判定', () => {
  const buildings = [
    'granary', 'quarry', 'brickworks', 'cementworks', 'materialbase',
    'reality-anchor',
    'slumber-site', 'black-cocoon', 'funerary-urn', 'imperial-stele',
  ];
  for (const id of buildings) {
    assert.equal(isEarlyStructure(id), true, `固定建筑未注册受击反馈: ${id}`);
  }
});

await checkAsync('开局面板展示新手路线条、入口主推角标、扩展品质标签与快捷组合一键切换', async () => {
  const dom = new JSDOM('<!doctype html><html><body></body></html>', { url: 'http://localhost/' });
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
    const { openSetupPanel } = await import('../../src/ui/setup-panel.ts');
    const pending = openSetupPanel(
      { ...DEFAULT_CONFIG, expansionIds: [...DEFAULT_CONFIG.expansionIds] },
      12345,
      { tab: 'levels' },
    );
    const doc = dom.window.document;
    // 1. 新手零通关记录时展示新手路线条
    assert.ok(doc.querySelector('[data-onboard-strip]'), '新玩家关卡页应展示新手路线条');
    // 2. 左侧 4 个页签顺序（2026-12-27：扩展配置整页已删，改为共用弹层）且包含主推/搜掠角标
    const navTabs = [...doc.querySelectorAll<HTMLElement>('.start-nav [data-tab]')].map((el) => el.dataset.tab);
    assert.deepEqual(navTabs, ['levels', 'battle', 'expedition', 'editor']);
    assert.ok(doc.querySelector('.start-nav [data-tab="levels"] .start-nav-pill'), '关卡入口应有主推角标');
    assert.ok(doc.querySelector('.start-nav [data-tab="expedition"] .start-nav-pill'), '远征入口应有搜掠角标');

    // 3. 从战役页点「扩展配置」弹层，验证 5 组快捷组合与品质标签
    doc.querySelector<HTMLElement>('.start-nav [data-tab="battle"]')!.click();
    doc.querySelector<HTMLElement>('[data-act="configure-packs"]')!.click();
    assert.ok(doc.querySelector('[data-picker="packs"]'), '应弹出共用的扩展配置弹层');
    const presets = [...doc.querySelectorAll<HTMLElement>('[data-exp-preset]')].map((el) => el.dataset.expPreset);
    assert.deepEqual(presets, ['classic', 'historical', 'fantasy', 'xianxia', 'scifi']);
    assert.equal(doc.querySelector('[data-exp-preset="classic"]')?.getAttribute('aria-pressed'), 'true');

    // 4. 所有带兵种的可见扩展卡片均展示「全动效」品质标
    const unitBearing = availableExpansions().filter((e) => (e.units?.length ?? 0) > 0);
    for (const e of unitBearing) {
      const card = doc.querySelector<HTMLElement>(`[data-exp="${e.id}"]`)?.closest('.expansion-item');
      assert.ok(card, `缺少扩展卡: ${e.id}`);
      assert.ok(card.querySelector('.exp-tier.is-art')?.textContent?.includes('全动效'), `扩展卡缺少全动效标: ${e.id}`);
    }

    // 5. 一键切换「修真黑潮」快捷组合并再一键切回「纯净经典」
    doc.querySelector<HTMLElement>('[data-exp-preset="xianxia"]')!.click();
    assert.equal(doc.querySelector<HTMLInputElement>('[data-exp="cultivation"]')?.checked, true);
    assert.equal(doc.querySelector<HTMLInputElement>('[data-exp="dark-turmoil"]')?.checked, true);
    assert.equal(doc.querySelector('[data-exp-preset="xianxia"]')?.getAttribute('aria-pressed'), 'true');

    doc.querySelector<HTMLElement>('[data-exp-preset="classic"]')!.click();
    assert.equal(doc.querySelector<HTMLInputElement>('[data-exp="cultivation"]')?.checked, false);
    assert.equal(doc.querySelector<HTMLInputElement>('[data-exp="dark-turmoil"]')?.checked, false);
    assert.equal(doc.querySelector('[data-exp-preset="classic"]')?.getAttribute('aria-pressed'), 'true');

    // 关闭弹窗避免悬空 Promise
    doc.querySelector<HTMLElement>('[data-act="packs-done"]')!.click();
    doc.querySelector<HTMLElement>('[data-act="cancel"]')!.click();
    await pending;
  } finally {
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
