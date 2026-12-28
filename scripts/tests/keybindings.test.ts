import assert from 'node:assert/strict';
import { JSDOM } from 'jsdom';
import '../../src/core/expansions.ts';

import {
  SHORTCUT_DEFS,
  bindingFromKeyboardEvent,
  customizedKeybindingCount,
  findShortcutConflict,
  formatBindingParts,
  formatShortcut,
  getCameraPanCodes,
  getKeybinding,
  isKeybindingCustomized,
  isRecordingKeybinding,
  matchesShortcut,
  reloadKeybindings,
  resetAllKeybindings,
  resetKeybinding,
  setKeybinding,
  setKeybindingRecording,
  shortcutDefOf,
  swapKeybindings,
} from '../../src/ui/keybindings.ts';
import { openKeybindingsModal } from '../../src/ui/keybindings-modal.ts';
import { openSettingsDialog, settingsHtml } from '../../src/ui/settings.ts';

function setupDom() {
  const dom = new JSDOM('<!doctype html><html><body><div id="root"></div></body></html>', {
    url: 'http://localhost/',
  });
  Object.defineProperty(globalThis, 'window', { value: dom.window, configurable: true });
  Object.defineProperty(globalThis, 'document', { value: dom.window.document, configurable: true });
  Object.defineProperty(globalThis, 'localStorage', { value: dom.window.localStorage, configurable: true });
  Object.defineProperty(globalThis, 'HTMLElement', { value: dom.window.HTMLElement, configurable: true });
  Object.defineProperty(globalThis, 'HTMLButtonElement', { value: dom.window.HTMLButtonElement, configurable: true });
  Object.defineProperty(globalThis, 'HTMLInputElement', { value: dom.window.HTMLInputElement, configurable: true });
  Object.defineProperty(globalThis, 'HTMLTextAreaElement', { value: dom.window.HTMLTextAreaElement, configurable: true });
  Object.defineProperty(globalThis, 'HTMLSelectElement', { value: dom.window.HTMLSelectElement, configurable: true });
  Object.defineProperty(globalThis, 'KeyboardEvent', { value: dom.window.KeyboardEvent, configurable: true });
  return dom;
}

const dom = setupDom();
let passed = 0;

function test(name: string, fn: () => void): void {
  dom.window.localStorage.clear();
  setKeybindingRecording(false);
  reloadKeybindings();
  fn();
  passed += 1;
  console.log(`  ok - ${name}`);
}

console.log('keybindings.test.ts:');

test('默认键位完整、无同作用域冲突，且默认自定义计数为 0', () => {
  assert.equal(SHORTCUT_DEFS.length, 17);
  assert.equal(customizedKeybindingCount(), 0);
  for (const def of SHORTCUT_DEFS) {
    const b = getKeybinding(def.id);
    assert.deepEqual(b, def.defaultBinding, `${def.id} 默认绑定应匹配`);
    assert.equal(isKeybindingCustomized(def.id), false);
    if (b) {
      assert.equal(findShortcutConflict(def.id, b), null, `${def.id} 默认键位不应与同作用域其他动作冲突`);
    }
  }
  assert.deepEqual(getCameraPanCodes(), {
    up: 'KeyW',
    left: 'KeyA',
    down: 'KeyS',
    right: 'KeyD',
  });
});

test('matchesShortcut 兼容真实 code、仅传 key 的合成事件及 macOS Cmd', () => {
  assert.equal(matchesShortcut({ code: 'KeyN', key: 'n', ctrlKey: false, metaKey: false, altKey: true, shiftKey: false }, 'newMatch'), true);
  assert.equal(matchesShortcut({ code: '', key: 'n', ctrlKey: false, metaKey: false, altKey: true, shiftKey: false }, 'newMatch'), true);
  assert.equal(matchesShortcut({ code: '', key: 'Tab', ctrlKey: false, metaKey: false, altKey: false, shiftKey: false }, 'nextIdle'), true);
  assert.equal(matchesShortcut({ code: '', key: 'Tab', ctrlKey: false, metaKey: false, altKey: false, shiftKey: true }, 'prevIdle'), true);
  assert.equal(matchesShortcut({ code: '', key: 'Tab', ctrlKey: false, metaKey: false, altKey: false, shiftKey: true }, 'nextIdle'), false);
  assert.equal(matchesShortcut({ code: 'KeyZ', key: 'z', ctrlKey: false, metaKey: true, altKey: false, shiftKey: false }, 'undo'), true);
  assert.equal(matchesShortcut({ code: 'KeyW', key: '', ctrlKey: false, metaKey: false, altKey: false, shiftKey: false }, 'panUp'), true);

  setKeybindingRecording(true);
  assert.equal(isRecordingKeybinding(), true);
  assert.equal(matchesShortcut({ code: 'KeyC', key: 'c', ctrlKey: false, metaKey: false, altKey: false, shiftKey: false }, 'centerCamera'), false);
  setKeybindingRecording(false);
});

test('保留键与单键限制校验', () => {
  const escRes = bindingFromKeyboardEvent({ code: 'Escape', key: 'Escape', ctrlKey: false, metaKey: false, altKey: false, shiftKey: false });
  assert.equal(escRes.ok, false);

  const enterRes = bindingFromKeyboardEvent({ code: 'Enter', key: 'Enter', ctrlKey: false, metaKey: false, altKey: false, shiftKey: false });
  assert.equal(enterRes.ok, false);

  const ctrlEnterRes = bindingFromKeyboardEvent({ code: 'Enter', key: 'Enter', ctrlKey: true, metaKey: false, altKey: false, shiftKey: false });
  assert.equal(ctrlEnterRes.ok, true);

  const panComboRes = bindingFromKeyboardEvent(
    { code: 'KeyI', key: 'i', ctrlKey: true, metaKey: false, altKey: false, shiftKey: false },
    shortcutDefOf('panUp'),
  );
  assert.equal(panComboRes.ok, false);

  const panSingleRes = bindingFromKeyboardEvent(
    { code: 'KeyI', key: 'i', ctrlKey: false, metaKey: false, altKey: false, shiftKey: false },
    shortcutDefOf('panUp'),
  );
  assert.equal(panSingleRes.ok, true);
});

test('改键持久化、跨作用域不冲突、同作用域冲突清理与一键互换', () => {
  // 复盘作用域与对局作用域互不冲突：把 endTurn 设为 Space 不应清空 replayToggle
  const endRes = setKeybinding('endTurn', { code: 'Space' });
  assert.equal(endRes.clearedConflict, undefined);
  assert.deepEqual(getKeybinding('endTurn'), { code: 'Space' });
  assert.deepEqual(getKeybinding('replayToggle'), { code: 'Space' });
  assert.equal(customizedKeybindingCount(), 1);

  // localStorage 重新加载应保留修改
  reloadKeybindings();
  assert.deepEqual(getKeybinding('endTurn'), { code: 'Space' });
  assert.equal(formatShortcut('endTurn'), 'Space');
  assert.deepEqual(formatBindingParts({ code: 'KeyK', ctrl: true, shift: true }), ['Ctrl', 'Shift', 'K']);

  // 同作用域冲突：把 centerCamera 改为 KeyM（原为 toggleMinimap）
  const confRes = setKeybinding('centerCamera', { code: 'KeyM' });
  assert.equal(confRes.clearedConflict?.id, 'toggleMinimap');
  assert.deepEqual(getKeybinding('centerCamera'), { code: 'KeyM' });
  assert.equal(getKeybinding('toggleMinimap'), null);

  // 一键互换：centerCamera=M, toggleMinimap=C
  swapKeybindings('centerCamera', 'toggleMinimap', confRes.next, confRes.prev);
  assert.deepEqual(getKeybinding('centerCamera'), { code: 'KeyM' });
  assert.deepEqual(getKeybinding('toggleMinimap'), { code: 'KeyC' });

  // 单项重置与全部恢复默认
  resetKeybinding('endTurn');
  assert.equal(getKeybinding('endTurn'), null);
  resetAllKeybindings();
  assert.equal(customizedKeybindingCount(), 0);
  assert.deepEqual(getKeybinding('centerCamera'), { code: 'KeyC' });
  assert.deepEqual(getKeybinding('toggleMinimap'), { code: 'KeyM' });
});

test('快捷键编辑器弹窗交互：分类筛选、录制改键、冲突互换、重置与 Esc 分层关闭', () => {
  const host = dom.window.document.getElementById('root')!;
  host.innerHTML = '';

  const html = settingsHtml({
    theme: 'modern',
    motionPreference: 'system',
    chime: 0.5,
    chimeText: '铃声 50%',
  });
  assert.ok(html.includes('data-act="open-keybindings"'), '设置页应包含修改快捷键入口');
  assert.ok(html.includes('data-kb-preview'), '设置页应包含实时快捷键预览卡');

  const settingsDlg = openSettingsDialog(
    host,
    { theme: 'modern', motionPreference: 'system', chime: 0.5, chimeText: '铃声 50%' },
    { setAngle() {}, setRelief() {}, setVolume() {}, onAction() {} },
  );

  // 点「修改快捷键」打开弹窗，设置弹窗保留在底层
  host.querySelector<HTMLElement>('[data-act="open-keybindings"]')!.click();
  const kbMask = host.querySelector<HTMLElement>('.kb-mask');
  assert.ok(kbMask, '应打开快捷键弹窗');
  assert.ok(settingsDlg.mask.isConnected, '打开快捷键弹窗时设置弹窗不应被关闭');

  // 切到「镜头平移」分类只显示 4 项
  kbMask.querySelector<HTMLElement>('[data-kb-tab="camera"]')!.click();
  assert.equal(kbMask.querySelectorAll('[data-kb-row]').length, 4);

  // 切回「全部」显示全部 17 项
  kbMask.querySelector<HTMLElement>('[data-kb-tab="all"]')!.click();
  assert.equal(kbMask.querySelectorAll('[data-kb-row]').length, 17);

  // 开始录制「镜头居中」，按下 Esc 应仅取消录制而不关闭弹窗
  kbMask.querySelector<HTMLElement>('[data-kb-act="record"][data-kb-id="centerCamera"]')!.click();
  assert.equal(isRecordingKeybinding(), true);
  dom.window.dispatchEvent(new dom.window.KeyboardEvent('keydown', { key: 'Escape', code: 'Escape', bubbles: true }));
  assert.equal(isRecordingKeybinding(), false);
  assert.ok(kbMask.isConnected, '录制中按 Esc 仅取消录制，不关闭弹窗');

  // 重新录制「镜头居中」并按下 M（与战术小地图冲突）
  kbMask.querySelector<HTMLElement>('[data-kb-act="record"][data-kb-id="centerCamera"]')!.click();
  dom.window.dispatchEvent(new dom.window.KeyboardEvent('keydown', { key: 'm', code: 'KeyM', bubbles: true }));
  assert.equal(isRecordingKeybinding(), false);
  assert.deepEqual(getKeybinding('centerCamera'), { code: 'KeyM' });
  assert.equal(getKeybinding('toggleMinimap'), null);

  // 冲突栏出现「互换键位」按钮，点击后两者互换
  const swapBtn = kbMask.querySelector<HTMLElement>('[data-kb-act="swap-conflict"]');
  assert.ok(swapBtn, '冲突时应显示一键互换按钮');
  swapBtn.click();
  assert.deepEqual(getKeybinding('centerCamera'), { code: 'KeyM' });
  assert.deepEqual(getKeybinding('toggleMinimap'), { code: 'KeyC' });

  // 设置页底层预览卡与徽标应实时同步
  const badge = settingsDlg.mask.querySelector<HTMLElement>('[data-kb-badge]')!;
  assert.equal(badge.hidden, false);
  assert.ok(badge.textContent?.includes('2'), `应显示已自定义 2 项，实际：${badge.textContent}`);

  // 点底部「恢复全部默认」
  kbMask.querySelector<HTMLElement>('[data-kb-act="reset-all"]')!.click();
  assert.equal(customizedKeybindingCount(), 0);
  assert.equal(badge.hidden, true);

  // 非录制状态下按 Esc 关闭快捷键弹窗，但保留底层设置弹窗
  dom.window.dispatchEvent(new dom.window.KeyboardEvent('keydown', { key: 'Escape', code: 'Escape', bubbles: true }));
  assert.equal(kbMask.isConnected, false, '非录制状态下按 Esc 应关闭快捷键弹窗');
  assert.ok(settingsDlg.mask.isConnected, '关闭快捷键弹窗后设置弹窗仍应打开');

  // 再按一次 Esc 才关闭设置弹窗
  dom.window.document.dispatchEvent(new dom.window.KeyboardEvent('keydown', { key: 'Escape', code: 'Escape', bubbles: true }));
  assert.equal(settingsDlg.mask.isConnected, false);

  // 直接调用 openKeybindingsModal 支持 focusAction 参数并能正常关闭
  const closeFn = openKeybindingsModal({ host, focusAction: 'endTurn' });
  assert.ok(host.querySelector('.kb-mask'));
  closeFn();
  assert.equal(host.querySelector('.kb-mask'), null);
});

console.log(`All ${passed} keybinding tests passed!`);
