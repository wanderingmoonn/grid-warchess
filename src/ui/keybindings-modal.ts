/**
 * 快捷键自定义编辑器弹窗。
 *
 * 交互设计：
 * 1. 顶部实时汇总已修改数量，分类页签（全部 / 战场指挥 / 镜头平移 / 键盘选格 / 对局与复盘）附带已改红点提示；
 * 2. 点击任意实体键帽即可原位录入，按住 Ctrl / Alt / Shift 时实时预览修饰键；
 * 3. 录制期间自动屏蔽底层所有游戏快捷键；Esc 取消录制，Backspace / Delete 清空绑定；
 * 4. 发生同作用域冲突时自动清空旧项，并在顶部状态栏提供一键「互换键位」与「撤销」；
 * 5. 支持单项恢复默认、单项清空与底部一键恢复全部默认，列表重绘保持滚动位置不跳动。
 */

import { uiIcon } from './icons.ts';
import {
  SHORTCUT_CATEGORIES,
  SHORTCUT_DEFS,
  bindingFromKeyboardEvent,
  bindingsEqual,
  customizedKeybindingCount,
  formatBindingParts,
  formatBindingText,
  getKeybinding,
  isKeybindingCustomized,
  isModifierOnlyEvent,
  normalizeEventCode,
  resetAllKeybindings,
  resetKeybinding,
  setKeybinding,
  setKeybindingRecording,
  shortcutDefOf,
  subscribeKeybindings,
  swapKeybindings,
  type KeyBinding,
  type ShortcutActionId,
  type ShortcutCategory,
  type ShortcutDef,
} from './keybindings.ts';
import { playSfx } from './sfx.ts';
import { uiMotionAllowed } from './theme.ts';

type FilterTab = 'all' | ShortcutCategory;

interface ConflictOffer {
  targetId: ShortcutActionId;
  targetPrev: KeyBinding | null;
  targetNext: KeyBinding | null;
  conflictId: ShortcutActionId;
  conflictPrev: KeyBinding | null;
  canSwap: boolean;
}

type BannerState =
  | { kind: 'idle' }
  | { kind: 'recording'; id: ShortcutActionId; mods: string[] }
  | { kind: 'conflict'; text: string; offer: ConflictOffer }
  | { kind: 'warn'; text: string }
  | { kind: 'ok'; text: string };

const CATEGORY_NOTES: Record<ShortcutCategory, string> = {
  combat: '对局与全局生效',
  camera: '单键按住平移（不支持组合键）',
  board: '配合方向键与回车选格',
  system: '复盘键仅在复盘模式生效',
};

function esc(text: string): string {
  return text.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c] ?? c);
}

/** 渲染一组实体雕刻键帽（如 `<kbd>Ctrl</kbd>+<kbd>Z</kbd>`） */
function keycapsHtml(binding: KeyBinding | null): string {
  const parts = formatBindingParts(binding);
  if (parts.length === 0) {
    return '<span class="kb-empty-label">未绑定</span>';
  }
  return parts
    .map((part) => `<kbd class="kb-cap">${esc(part)}</kbd>`)
    .join('<span class="kb-plus" aria-hidden="true">+</span>');
}

function activeModifierLabels(e: Pick<KeyboardEvent, 'ctrlKey' | 'metaKey' | 'altKey' | 'shiftKey'>): string[] {
  const out: string[] = [];
  if (e.ctrlKey || e.metaKey) out.push('Ctrl');
  if (e.altKey) out.push('Alt');
  if (e.shiftKey) out.push('Shift');
  return out;
}

function canSwapBindings(conflictId: ShortcutActionId, incoming: KeyBinding | null): boolean {
  if (!incoming) return false;
  const def = shortcutDefOf(conflictId);
  if (def.singleKeyOnly && (incoming.ctrl || incoming.alt || incoming.shift)) return false;
  return true;
}

let activeClose: (() => void) | null = null;

export interface OpenKeybindingsOptions {
  host?: HTMLElement;
  focusAction?: ShortcutActionId;
}

/** 打开快捷键自定义弹窗（若已打开则先关闭旧实例再创建）。 */
export function openKeybindingsModal(options: OpenKeybindingsOptions = {}): () => void {
  if (activeClose) {
    activeClose();
    activeClose = null;
  }

  const host = options.host ?? document.body;
  const doc = host.ownerDocument;
  const win = doc.defaultView ?? window;
  const opener = doc.activeElement;

  let activeTab: FilterTab = 'all';
  let recordingId: ShortcutActionId | null = null;
  let heldMods: string[] = [];
  let flashId: ShortcutActionId | null = options.focusAction ?? null;
  let banner: BannerState = { kind: 'idle' };

  const mask = doc.createElement('div');
  mask.className = 'modal-mask kb-mask';
  mask.innerHTML = `
    <div class="modal kb-modal" role="dialog" aria-modal="true" aria-label="快捷键设置">
      <div class="kb-head">
        <div class="kb-head-main">
          <div class="kb-title-row">
            <h2 class="modal-title-ico kb-title">${uiIcon('keyboard')}<span>快捷键设置</span></h2>
            <span class="kb-count-pill" data-kb-count></span>
          </div>
          <p class="kb-sub">点击右侧键帽录入新按键，支持组合键 · 本机自动保存</p>
        </div>
        <button type="button" class="wiki-close kb-close" data-kb-act="close" aria-label="关闭">${uiIcon('close')}</button>
      </div>

      <div class="kb-tabs" role="tablist" aria-label="快捷键分类" data-kb-tabs></div>

      <div class="kb-banner" role="status" aria-live="polite" data-kb-banner></div>

      <div class="kb-body" data-kb-body></div>

      <div class="modal-foot kb-foot">
        <button type="button" class="btn btn-sm" data-kb-act="reset-all">恢复全部默认</button>
        <div class="kb-foot-right">
          <span class="kb-foot-hint">Esc 关闭</span>
          <button type="button" class="btn btn-sm btn-primary" data-kb-act="close">完成</button>
        </div>
      </div>
    </div>
  `;

  if (!uiMotionAllowed(mask)) {
    mask.querySelector('.modal')?.classList.add('no-enter');
  }

  const countEl = mask.querySelector<HTMLElement>('[data-kb-count]')!;
  const tabsEl = mask.querySelector<HTMLElement>('[data-kb-tabs]')!;
  const bannerEl = mask.querySelector<HTMLElement>('[data-kb-banner]')!;
  const bodyEl = mask.querySelector<HTMLElement>('[data-kb-body]')!;
  const resetAllBtn = mask.querySelector<HTMLButtonElement>('[data-kb-act="reset-all"]')!;

  function renderCountAndFooter(): void {
    const n = customizedKeybindingCount();
    countEl.textContent = n > 0 ? `已自定义 ${n} 项` : `全部默认 · ${SHORTCUT_DEFS.length} 项`;
    countEl.classList.toggle('is-custom', n > 0);
    resetAllBtn.disabled = n === 0;
    resetAllBtn.textContent = n > 0 ? `恢复全部默认 (${n})` : '恢复全部默认';
  }

  function renderTabs(): void {
    const allCustom = customizedKeybindingCount() > 0;
    const items: Array<{ id: FilterTab; label: string; count: number; hasCustom: boolean }> = [
      { id: 'all', label: '全部', count: SHORTCUT_DEFS.length, hasCustom: allCustom },
      ...SHORTCUT_CATEGORIES.map((cat) => {
        const defs = SHORTCUT_DEFS.filter((d) => d.category === cat.id);
        return {
          id: cat.id,
          label: cat.label,
          count: defs.length,
          hasCustom: defs.some((d) => isKeybindingCustomized(d.id)),
        };
      }),
    ];

    tabsEl.innerHTML = items
      .map(
        (item) => `
          <button
            type="button"
            role="tab"
            class="kb-tab${activeTab === item.id ? ' active' : ''}"
            aria-selected="${activeTab === item.id}"
            data-kb-tab="${item.id}"
          >
            <span>${esc(item.label)}</span>
            <span class="kb-tab-count">${item.count}</span>
            ${item.hasCustom ? '<span class="kb-tab-dot" aria-hidden="true"></span>' : ''}
          </button>
        `,
      )
      .join('');
  }

  function renderBanner(): void {
    bannerEl.className = 'kb-banner';
    if (banner.kind === 'recording') {
      bannerEl.classList.add('is-recording');
      const def = shortcutDefOf(banner.id);
      const preview = banner.mods.length ? `（已按住 ${banner.mods.join(' + ')} + …）` : '';
      const scopeHint = def.singleKeyOnly ? '请按下不带修饰键的单键' : '请按下目标按键或组合键';
      bannerEl.innerHTML = `
        <div class="kb-banner-text">
          <span class="kb-banner-dot" aria-hidden="true"></span>
          <span>正在录入<b>「${esc(def.label)}」</b>— ${esc(scopeHint)}${esc(preview)}</span>
        </div>
        <div class="kb-banner-actions">
          <button type="button" class="btn kb-banner-btn" data-kb-act="clear-recording">清空</button>
          <button type="button" class="btn kb-banner-btn" data-kb-act="cancel-recording">取消 (Esc)</button>
        </div>
      `;
      return;
    }

    if (banner.kind === 'conflict') {
      bannerEl.classList.add('is-conflict');
      bannerEl.innerHTML = `
        <div class="kb-banner-text">
          <span class="kb-banner-dot" aria-hidden="true"></span>
          <span>${esc(banner.text)}</span>
        </div>
        <div class="kb-banner-actions">
          ${banner.offer.canSwap ? '<button type="button" class="btn btn-primary kb-banner-btn" data-kb-act="swap-conflict">互换键位</button>' : ''}
          <button type="button" class="btn kb-banner-btn" data-kb-act="undo-conflict">撤销</button>
        </div>
      `;
      return;
    }

    if (banner.kind === 'warn') {
      bannerEl.classList.add('is-warn');
      bannerEl.innerHTML = `
        <div class="kb-banner-text">
          <span class="kb-banner-dot" aria-hidden="true"></span>
          <span>${esc(banner.text)}</span>
        </div>
        ${recordingId ? '<div class="kb-banner-actions"><button type="button" class="btn kb-banner-btn" data-kb-act="cancel-recording">取消</button></div>' : ''}
      `;
      return;
    }

    if (banner.kind === 'ok') {
      bannerEl.classList.add('is-ok');
      bannerEl.innerHTML = `
        <div class="kb-banner-text">
          <span class="kb-banner-dot" aria-hidden="true"></span>
          <span>${esc(banner.text)}</span>
        </div>
      `;
      return;
    }

    bannerEl.innerHTML = `
      <div class="kb-banner-text">
        <span class="kb-banner-dot" aria-hidden="true"></span>
        <span>点击右侧键帽录入新键位；录入中按 <b>Backspace / Del</b> 可清空，按 <b>Esc</b> 取消。</span>
      </div>
    `;
  }

  function rowHtml(def: ShortcutDef): string {
    const binding = getKeybinding(def.id);
    const customized = isKeybindingCustomized(def.id);
    const isRec = recordingId === def.id;
    const isFlash = flashId === def.id && !isRec;

    let bindContent: string;
    if (isRec) {
      const modPreview = heldMods.length ? `${heldMods.join(' + ')} + ` : '';
      bindContent = `<span class="kb-rec-label"><span>${esc(modPreview || '请按键…')}</span><span class="kb-rec-caret" aria-hidden="true"></span></span>`;
    } else {
      bindContent = keycapsHtml(binding);
    }

    const defaultLabel = formatBindingText(def.defaultBinding);
    const resetTitle = customized ? `恢复默认（${defaultLabel}）` : '已是默认键位';
    const scopeTag =
      def.scope === 'replay'
        ? '<span class="kb-tag kb-tag-scope">仅复盘</span>'
        : def.singleKeyOnly
          ? '<span class="kb-tag kb-tag-scope">单键按住</span>'
          : '';

    return `
      <div class="kb-row${isRec ? ' is-recording' : ''}${isFlash ? ' is-flash' : ''}" data-kb-row="${def.id}">
        <div class="kb-info">
          <div class="kb-name-row">
            <span class="kb-name">${esc(def.label)}</span>
            ${customized ? '<span class="kb-tag kb-tag-mod">已修改</span>' : ''}
            ${scopeTag}
          </div>
          <div class="kb-desc">${esc(def.desc)}</div>
        </div>
        <div class="kb-controls">
          <button
            type="button"
            class="kb-bind-btn${!binding && !isRec ? ' is-empty' : ''}${isRec ? ' is-recording' : ''}"
            data-kb-act="record"
            data-kb-id="${def.id}"
            aria-label="${esc(`${def.label}：当前 ${formatBindingText(binding)}，点击修改`)}"
            aria-pressed="${isRec}"
            title="${isRec ? '按下目标键完成绑定，Esc 取消' : '点击录入新快捷键'}"
          >${bindContent}</button>
          <button
            type="button"
            class="kb-icon-btn"
            data-kb-act="reset-one"
            data-kb-id="${def.id}"
            title="${esc(resetTitle)}"
            aria-label="${esc(`恢复「${def.label}」为默认`)}"
            ${customized ? '' : 'disabled'}
          >${uiIcon('undo')}</button>
          <button
            type="button"
            class="kb-icon-btn"
            data-kb-act="clear-one"
            data-kb-id="${def.id}"
            title="${binding ? '清空此项快捷键' : '当前未绑定'}"
            aria-label="${esc(`清空「${def.label}」快捷键`)}"
            ${binding ? '' : 'disabled'}
          >${uiIcon('close')}</button>
        </div>
      </div>
    `;
  }

  function renderBody(): void {
    const prevScroll = bodyEl.scrollTop;
    const categories = activeTab === 'all'
      ? SHORTCUT_CATEGORIES
      : SHORTCUT_CATEGORIES.filter((c) => c.id === activeTab);

    bodyEl.innerHTML = categories
      .map((cat) => {
        const defs = SHORTCUT_DEFS.filter((d) => d.category === cat.id);
        return `
          <section class="kb-section" data-kb-cat="${cat.id}">
            <div class="kb-section-head">
              <span class="kb-section-title">${esc(cat.label)}</span>
              <span class="kb-section-note">${esc(CATEGORY_NOTES[cat.id])}</span>
            </div>
            <div class="kb-list">
              ${defs.map(rowHtml).join('')}
            </div>
          </section>
        `;
      })
      .join('');

    bodyEl.scrollTop = prevScroll;
  }

  function renderAll(): void {
    renderCountAndFooter();
    renderTabs();
    renderBanner();
    renderBody();
  }

  function stopRecording(nextBanner?: BannerState): void {
    recordingId = null;
    heldMods = [];
    setKeybindingRecording(false);
    if (nextBanner) banner = nextBanner;
  }

  function startRecording(id: ShortcutActionId): void {
    if (recordingId === id) {
      stopRecording({ kind: 'idle' });
      playSfx('ui-click');
      renderAll();
      return;
    }
    recordingId = id;
    heldMods = [];
    flashId = null;
    setKeybindingRecording(true);
    banner = { kind: 'recording', id, mods: [] };
    playSfx('ui-click');
    renderAll();
  }

  function applyBindingResult(id: ShortcutActionId, binding: KeyBinding | null, verb: 'set' | 'reset'): void {
    const def = shortcutDefOf(id);
    const res = verb === 'reset' ? resetKeybinding(id) : setKeybinding(id, binding);
    flashId = id;
    if (res.clearedConflict) {
      const conflictDef = shortcutDefOf(res.clearedConflict.id);
      const nextText = formatBindingText(res.next);
      const actionDesc = verb === 'reset'
        ? `已恢复「${def.label}」为默认 ${nextText}，原冲突项「${conflictDef.label}」已清空`
        : `已将「${def.label}」设为 ${nextText}，原冲突项「${conflictDef.label}」已清空`;
      banner = {
        kind: 'conflict',
        text: actionDesc,
        offer: {
          targetId: id,
          targetPrev: res.prev,
          targetNext: res.next,
          conflictId: res.clearedConflict.id,
          conflictPrev: res.clearedConflict.prev,
          canSwap: canSwapBindings(res.clearedConflict.id, res.prev),
        },
      };
    } else if (!res.next) {
      banner = { kind: 'ok', text: `已清空「${def.label}」的快捷键` };
    } else if (verb === 'reset') {
      banner = { kind: 'ok', text: `已恢复「${def.label}」为默认 ${formatBindingText(res.next)}` };
    } else {
      banner = { kind: 'ok', text: `已将「${def.label}」设为 ${formatBindingText(res.next)}` };
    }
  }

  function onKeyDown(e: KeyboardEvent): void {
    if (!mask.isConnected) return;

    if (!recordingId) {
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        e.stopImmediatePropagation();
        close();
      }
      return;
    }

    // 录制期间完全接管按键，不让游戏底层监听器收到任何事件
    e.preventDefault();
    e.stopPropagation();
    e.stopImmediatePropagation();
    if (e.repeat) return;

    const targetId = recordingId;
    const def = shortcutDefOf(targetId);

    if (isModifierOnlyEvent(e)) {
      heldMods = activeModifierLabels(e);
      banner = { kind: 'recording', id: targetId, mods: heldMods };
      renderBanner();
      renderBody();
      return;
    }

    const code = normalizeEventCode(e);
    const noMods = !e.ctrlKey && !e.metaKey && !e.altKey && !e.shiftKey;

    if (code === 'Escape' && noMods) {
      stopRecording({ kind: 'idle' });
      playSfx('ui-click');
      renderAll();
      return;
    }

    if ((code === 'Backspace' || code === 'Delete') && noMods) {
      stopRecording();
      applyBindingResult(targetId, null, 'set');
      playSfx('ui-confirm');
      renderAll();
      return;
    }

    const parsed = bindingFromKeyboardEvent(e, def);
    if (!parsed.ok) {
      heldMods = [];
      banner = { kind: 'warn', text: parsed.reason };
      playSfx('ui-deny');
      renderBanner();
      renderBody();
      return;
    }

    if (bindingsEqual(parsed.binding, getKeybinding(targetId))) {
      stopRecording({ kind: 'ok', text: `「${def.label}」保持为 ${formatBindingText(parsed.binding)}` });
      playSfx('ui-click');
      renderAll();
      return;
    }

    stopRecording();
    applyBindingResult(targetId, parsed.binding, 'set');
    playSfx('ui-confirm');
    renderAll();
  }

  function onKeyUp(e: KeyboardEvent): void {
    if (!recordingId) return;
    if (isModifierOnlyEvent(e)) {
      heldMods = activeModifierLabels(e);
      if (banner.kind === 'recording') {
        banner = { kind: 'recording', id: recordingId, mods: heldMods };
        renderBanner();
        renderBody();
      }
    }
  }

  function onBlur(): void {
    if (!recordingId) return;
    heldMods = [];
    if (banner.kind === 'recording') {
      banner = { kind: 'recording', id: recordingId, mods: [] };
      renderBanner();
      renderBody();
    }
  }

  mask.addEventListener('click', (e) => {
    const target = e.target as HTMLElement;
    if (target === mask) {
      if (recordingId) {
        stopRecording({ kind: 'idle' });
        playSfx('ui-click');
        renderAll();
      } else {
        close();
      }
      return;
    }

    const tabBtn = target.closest<HTMLElement>('[data-kb-tab]');
    if (tabBtn?.dataset.kbTab) {
      const next = tabBtn.dataset.kbTab as FilterTab;
      if (next !== activeTab) {
        activeTab = next;
        bodyEl.scrollTop = 0;
        renderTabs();
        renderBody();
      }
      return;
    }

    const actBtn = target.closest<HTMLElement>('[data-kb-act]');
    if (!actBtn) return;
    const act = actBtn.dataset.kbAct;

    if (act === 'close') {
      close();
      return;
    }
    if (act === 'cancel-recording') {
      stopRecording({ kind: 'idle' });
      playSfx('ui-click');
      renderAll();
      return;
    }
    if (act === 'clear-recording' && recordingId) {
      const id = recordingId;
      stopRecording();
      applyBindingResult(id, null, 'set');
      playSfx('ui-confirm');
      renderAll();
      return;
    }
    if (act === 'record') {
      const id = actBtn.dataset.kbId as ShortcutActionId | undefined;
      if (id) startRecording(id);
      return;
    }
    if (act === 'reset-one') {
      const id = actBtn.dataset.kbId as ShortcutActionId | undefined;
      if (!id) return;
      if (recordingId) stopRecording();
      applyBindingResult(id, shortcutDefOf(id).defaultBinding, 'reset');
      playSfx('ui-click');
      renderAll();
      return;
    }
    if (act === 'clear-one') {
      const id = actBtn.dataset.kbId as ShortcutActionId | undefined;
      if (!id) return;
      if (recordingId) stopRecording();
      applyBindingResult(id, null, 'set');
      playSfx('ui-click');
      renderAll();
      return;
    }
    if (act === 'swap-conflict' && banner.kind === 'conflict') {
      const { targetId, targetPrev, targetNext, conflictId } = banner.offer;
      swapKeybindings(targetId, conflictId, targetNext, targetPrev);
      flashId = conflictId;
      banner = {
        kind: 'ok',
        text: `已互换「${shortcutDefOf(targetId).label}」与「${shortcutDefOf(conflictId).label}」的键位`,
      };
      playSfx('ui-confirm');
      renderAll();
      return;
    }
    if (act === 'undo-conflict' && banner.kind === 'conflict') {
      const { targetId, targetPrev, conflictId, conflictPrev } = banner.offer;
      swapKeybindings(targetId, conflictId, targetPrev, conflictPrev);
      flashId = targetId;
      banner = { kind: 'ok', text: '已撤销刚才的键位更改' };
      playSfx('ui-click');
      renderAll();
      return;
    }
    if (act === 'reset-all') {
      if (customizedKeybindingCount() === 0) return;
      stopRecording();
      flashId = null;
      resetAllKeybindings();
      banner = { kind: 'ok', text: '已恢复全部默认快捷键' };
      playSfx('ui-click');
      renderAll();
      return;
    }
  });

  const unsub = subscribeKeybindings(() => {
    if (mask.isConnected && !recordingId) {
      renderCountAndFooter();
      renderTabs();
      renderBody();
    }
  });

  function close(): void {
    if (!mask.isConnected) return;
    stopRecording();
    unsub();
    win.removeEventListener('keydown', onKeyDown, true);
    win.removeEventListener('keyup', onKeyUp, true);
    win.removeEventListener('blur', onBlur);
    mask.remove();
    if (activeClose === close) activeClose = null;
    if (opener instanceof HTMLElement && opener.isConnected) {
      opener.focus({ preventScroll: true });
    }
  }

  activeClose = close;
  win.addEventListener('keydown', onKeyDown, true);
  win.addEventListener('keyup', onKeyUp, true);
  win.addEventListener('blur', onBlur);

  renderAll();
  host.appendChild(mask);

  if (options.focusAction) {
    const row = mask.querySelector<HTMLElement>(`[data-kb-row="${options.focusAction}"]`);
    row?.scrollIntoView?.({ block: 'center' });
    const btn = row?.querySelector<HTMLElement>('[data-kb-act="record"]');
    btn?.focus({ preventScroll: true });
  } else {
    mask.querySelector<HTMLElement>('[data-kb-act="close"]')?.focus({ preventScroll: true });
  }

  return close;
}
