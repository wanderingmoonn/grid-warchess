/**
 * P1 扩展美术动效（R4 收容单位专项）+ 建筑受击 + 开局入口收敛/扩展快捷组合测试。
 *
 * 2026-12-29 用户：**不再要求「所有可见兵种都必须有美术/战斗动画/行军步态」**——新单位一直在出，
 * 不可能永远人人都有美术；那三条 100% 覆盖率检查已删（美术由别人负责）。
 */

import assert from 'node:assert/strict';
import { JSDOM } from 'jsdom';
import { availableExpansions } from '../../src/core/expansions.ts';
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

check('城郭/收容/黑暗动乱/诸神之门全部固定建筑均已接入建筑受击判定', () => {
  const buildings = [
    'quarry', // 2027-01-01 F 步：粮仓/砖窑/水泥厂/建材基地已删，城郭只剩采矿场
    'reality-anchor',
    'slumber-site', 'black-cocoon', 'funerary-urn', 'imperial-stele',
    'gate-statue', 'gate-temple', 'gate-invoke', 'gate-send', 'gate-treasury', 'gate-ascend',
  ];
  for (const id of buildings) {
    assert.equal(isEarlyStructure(id), true, `固定建筑未注册受击反馈: ${id}`);
  }
});

check('诸神之门全 21 单位美术、攻击动效与行军步态全量接入', () => {
  const godsCombat = [
    'gate-celestial',
    'deity-agni', 'deity-odin', 'deity-eris', 'deity-forge', 'deity-nephthys',
    'deity-houtu', 'deity-anubis', 'deity-proserpina', 'deity-yomi', 'deity-vishnu', 'deity-nuada',
  ];
  const godsNonCombat = ['gate-prayer', 'deity-medicine', 'deity-mirror'];
  const godsBuildings = ['gate-statue', 'gate-temple', 'gate-invoke', 'gate-send', 'gate-treasury', 'gate-ascend'];
  for (const id of [...godsCombat, ...godsNonCombat, ...godsBuildings]) {
    assert.equal(hasAngledUnitArt(id), true, `诸神之门缺少美术注册: ${id}`);
  }
  for (const id of godsCombat) {
    assert.ok(combatModel(id), `诸神之门缺少战斗动画模型: ${id}`);
  }
  assert.equal(travelKind('gate-prayer'), 'foot');
  assert.equal(travelKind('gate-celestial'), 'foot');
  assert.equal(travelKind('deity-forge'), 'ride');
  for (const id of ['deity-agni', 'deity-odin', 'deity-medicine', 'deity-eris', 'deity-nephthys', 'deity-houtu', 'deity-anubis', 'deity-mirror', 'deity-proserpina', 'deity-yomi', 'deity-vishnu', 'deity-nuada']) {
    assert.equal(travelKind(id), 'cart', `诸神之门浮空神明应走平滑滑翔步态: ${id}`);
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

    // 3. 从战役页首屏（不在折叠的高级设置里）与顶栏快捷入口点开「扩展配置」弹层，验证 5 组快捷组合与品质标签
    doc.querySelector<HTMLElement>('.start-nav [data-tab="battle"]')!.click();
    const battlePackBtn = doc.querySelector<HTMLElement>('[data-act="configure-packs"]');
    assert.ok(battlePackBtn, '战役页应直接渲染扩展配置 Dock');
    assert.equal(battlePackBtn.closest('.start-advanced'), null, '战役页扩展入口不应藏在折叠的高级设置内');
    assert.ok(doc.querySelector('.modal-head .exp-head-btn[data-act="configure-packs-head"]'), '战役页顶栏应有扩展快捷按钮');
    battlePackBtn.click();
    assert.ok(doc.querySelector('[data-picker="packs"]'), '应弹出共用的扩展配置弹层');
    const presets = [...doc.querySelectorAll<HTMLElement>('[data-exp-preset]')].map((el) => el.dataset.expPreset);
    assert.deepEqual(presets, ['classic', 'historical', 'fantasy', 'xianxia', 'scifi']);
    assert.equal(doc.querySelector('[data-exp-preset="classic"]')?.getAttribute('aria-pressed'), 'true');

    // 3b. 分类筛选标签按组显隐，且不破坏 DOM 里的扩展复选框
    const firstCatBtn = doc.querySelector<HTMLElement>('[data-exp-cat]:not([data-exp-cat="all"])');
    assert.ok(firstCatBtn, '扩展弹层应渲染题材分类筛选标签');
    const firstCatKey = firstCatBtn.dataset.expCat!;
    firstCatBtn.click();
    assert.equal(doc.querySelector(`[data-exp-cat="${firstCatKey}"]`)?.getAttribute('aria-pressed'), 'true');
    assert.ok(doc.querySelectorAll('.exp-group.is-cat-hidden').length >= 1, '切换到单个分类应隐藏其它分组');
    doc.querySelector<HTMLElement>('[data-exp-cat="all"]')!.click();
    assert.equal(doc.querySelectorAll('.exp-group.is-cat-hidden').length, 0, '切回全部应显示全部分组');

    // 4. 所有带兵种的可见扩展卡片都带兵种数量标（文案 2026-12-31 起只写「N 兵」，不再钉说法）
    const unitBearing = availableExpansions().filter((e) => (e.units?.length ?? 0) > 0);
    for (const e of unitBearing) {
      const card = doc.querySelector<HTMLElement>(`[data-exp="${e.id}"]`)?.closest('.expansion-item');
      assert.ok(card, `缺少扩展卡: ${e.id}`);
      const chip = card.querySelector('.exp-tier.is-art')?.textContent ?? '';
      assert.ok(chip.includes(String(e.units!.length)), `扩展卡的兵种数量标应写明有几个兵: ${e.id}`);
    }

    // 5. 一键切换「修真黑潮」快捷组合，测试顶部已启用芯片点删 + 一键清空 + 切回「纯净经典」
    doc.querySelector<HTMLElement>('[data-exp-preset="xianxia"]')!.click();
    assert.equal(doc.querySelector<HTMLInputElement>('[data-exp="cultivation"]')?.checked, true);
    assert.equal(doc.querySelector<HTMLInputElement>('[data-exp="dark-turmoil"]')?.checked, true);
    assert.equal(doc.querySelector('[data-exp-preset="xianxia"]')?.getAttribute('aria-pressed'), 'true');
    const darkChip = doc.querySelector<HTMLElement>('[data-exp-remove="dark-turmoil"]');
    assert.ok(darkChip, '已启用的扩展应出现在顶部摘要芯片条中');
    darkChip.click();
    assert.equal(doc.querySelector<HTMLInputElement>('[data-exp="dark-turmoil"]')?.checked, false);
    assert.equal(doc.querySelector<HTMLInputElement>('[data-exp="cultivation"]')?.checked, true);
    doc.querySelector<HTMLElement>('[data-act="clear-extra-packs"]')!.click();
    assert.equal(doc.querySelector<HTMLInputElement>('[data-exp="cultivation"]')?.checked, false);

    doc.querySelector<HTMLElement>('[data-exp-preset="xianxia"]')!.click();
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
