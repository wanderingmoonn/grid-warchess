import { campaignTime } from '../core/campaign-time.ts';

/**
 * 存档槽面板：**直接铺在首页主按钮列下方**（embed），
 * 设置里的「存档槽」是同一张列表的弹窗版。旧的「继续上一局」按钮已撤。
 *
 * 0 号 = 自动存档（新对局会覆盖它，想留就先手动存进 1~6）；1~6 号手动槽。
 * 每一槽能做的事：继续（联机槽会先回房，以服务器为准）、存入当前这一局、
 * 起名/改名、覆盖/删除、导出到剪贴板、从粘贴文本 / .json 文件导入到这一槽。
 *
 * 导出剪贴板**只在这里**：复制走 `copyText`（标准剪贴板 → 兼容拷贝 → 手动复制框），
 * 结束旧的「HTTP 页面点了导出没反应」。
 *
 * 这个文件只管画和派发事件；读写槽、装局面、进房间都在 main.ts。
 */
import { decodeSlotText } from '../storage/save-slots.ts';
import { uiIcon } from './icons.ts';
import { copyText, showManualCopy } from './clipboard.ts';

/** 一槽的数据：全部由 main 从存储里读好传进来 */
export interface SlotView {
  n: number;
  /** 这个槽现在装着对局 */
  present: boolean;
  /** 摘要（null = 读不出来 / 空） */
  line: string;
  /** 小字：回合 / 关卡 / 多人 / 保存时间 */
  meta: string;
  lastEvent?: string;
  /** 这个槽挂着的房间号（有的话显示一个徽章） */
  roomCode: string | null;
  /** 当前对局就在这一槽（0 号自动存档 = 永远是当前这一局；「存入当前」按钮靠它隐藏） */
  current: boolean;
  /** 玩家给这个槽起的名字（空串 = 没起名，读屏与标题退回「槽 N + 自动摘要」） */
  name?: string;
}

export interface SaveSlotsOptions {
  slots: SlotView[];
  /** 当前这一局能不能存进手动槽（复盘时不能） */
  canSaveCurrent: boolean;
  /**
   * 导出：拿到某槽的「导出对局」文本。由 main 负责读局面并编码。
   */
  exportText: (n: number) => string | null;
  /** 把一段文本（粘贴 / 来自文件）导入到某槽 → 返回一句结果说法（'' 表示成功，不需要提示） */
  importText: (n: number, text: string) => { ok: boolean; reason?: string; into?: number };
  /** 存当前这一局进某槽；返回是否成功（覆盖确认也在 main 里处理） */
  saveCurrent: (n: number) => boolean;
  /** 删除某槽 */
  clearSlot: (n: number) => void;
  /** 给某槽起名 / 改名；传空串 = 清掉名字。返回是否成功 */
  renameSlot: (n: number, name: string) => boolean;
  /** 存当前 / 改名 / 清空之后：重算一遍槽列表视图，返回新的列表给面板重绘用 */
  refreshSlots?: () => SlotView[];
  /** 继续某槽（可异步：联机槽要先回房） */
  continueSlot: (n: number) => void | Promise<void>;
  /** 面板关掉之后要不要刷新首页预览（用户改了槽） */
  onChanged?: () => void;
  /** 关掉面板后（用户按了关闭或 Esc） */
  onClose?: () => void;
}

export interface SaveSlotsHandle {
  /** 面板根节点（弹窗模式是遮罩；嵌入式是嵌进首页列的那块） */
  mask: HTMLElement;
  close: () => void;
  update: (slots: SlotView[]) => void;
  /** 直接继续某个槽：内部派发，走同一条路（首页按钮没有点开列表也能连着打） */
  continueSlot: (n: number) => void;
}

export interface SaveSlotsMountOptions {
  /** 以首页内嵌列的形式渲染（存档槽直接放在首页，不再走弹窗/继续上一局按钮） */
  embedded?: boolean;
}

export function openSaveSlotsPanel(
  host: HTMLElement,
  opts: SaveSlotsOptions,
  mount: SaveSlotsMountOptions = {},
): SaveSlotsHandle {
  const doc = host.ownerDocument;
  const embedded = mount.embedded === true;
  let slotViews = opts.slots;
  const mask = doc.createElement('div');
  mask.className = embedded ? 'slots-embed' : 'modal-mask slots-mask';
  const modal = doc.createElement('div');
  modal.className = embedded ? 'slots-inline' : 'modal slots-modal';
  if (!embedded) {
    modal.setAttribute('role', 'dialog');
    modal.setAttribute('aria-modal', 'true');
    modal.setAttribute('aria-label', '存档槽');
  }
  mask.appendChild(modal);

  /** 正在粘贴/导入的槽（null = 没有） */
  let importing: number | null = null;
  let importText = '';
  /** 正在改名的槽（null = 没有） */
  let renaming: number | null = null;
  /** 刚导出成功的槽（在按钮上写一句「已复制」，2 秒后恢复） */
  let copiedSlot: number | null = null;
  let copiedTimer: ReturnType<typeof setTimeout> | undefined;
  let message = '';
  let busy = false;
  let closed = false;
  let changed = false;

  const escapeHtml = (text: string): string =>
    text.replace(/[&<>"']/g, (ch) =>
      ch === '&' ? '&amp;' : ch === '<' ? '&lt;' : ch === '>' ? '&gt;' : ch === '"' ? '&quot;' : '&#39;',
    );

  const close = (): void => {
    if (closed) return;
    closed = true;
    if (copiedTimer !== undefined) clearTimeout(copiedTimer);
    doc.removeEventListener('keydown', onKey);
    // 先通知宿主（onClose）再摘掉遮罩：宿主里那句「是否还在首页」的判断要看遮罩已不在
    mask.remove();
    if (changed) opts.onChanged?.();
    opts.onClose?.();
  };

  const onKey = (event: KeyboardEvent): void => {
    if (event.key === 'Escape' && !embedded) close();
  };

  const paint = (): void => {
    const slots = slotViews;
    const rows = slots
      .map((s) => {
        const label = s.n === 0 ? '自动存档' : `槽 ${s.n}`;
        const num = s.n === 0 ? '自动' : String(s.n);
        const isImporting = importing === s.n;
        const isRenaming = renaming === s.n;
        const shown = s.name && s.name.trim() ? `<span class="slot-name">${escapeHtml(s.name)}</span>` : '';
        const title = s.present
          ? `${label}${shown}<span class="slot-line">${escapeHtml(s.line)}</span>`
          : `${label}${shown}<span class="slot-line slot-empty">空</span>`;
        const isCopied = copiedSlot === s.n && !isImporting;
        /* 2026-12-29 用户：不要「正在打」这类标识——这里只留房间徽章。 */
        const badges = [
          s.roomCode ? `<span class="slot-badge slot-badge-room">房间 ${escapeHtml(s.roomCode)}</span>` : '',
        ].join('');
        return `
          <section class="slot-row${s.present ? '' : ' is-empty'}" data-slot="${s.n}">
            <div class="slot-num" aria-hidden="true">${num}</div>
            <div class="slot-main">
              <div class="slot-title">${title}${badges}</div>
              ${s.present ? `<div class="slot-meta">${escapeHtml(s.meta)}</div>` : ''}
              ${s.present && s.lastEvent ? `<div class="slot-event">${escapeHtml(s.lastEvent)}</div>` : ''}
              ${
                isRenaming
                  ? `<div class="slot-rename">
                      <input class="slot-rename-input" data-slot-rename-input="${s.n}" maxlength="20"
                        value="${escapeHtml(s.name ?? '')}" placeholder="给这一槽起个名（留空 = 用自动摘要）" aria-label="槽 ${s.n} 的名字" spellcheck="false"/>
                      <div class="slot-actions">
                        <button class="btn btn-sm btn-primary" data-act="slot-rename-ok" data-slot="${s.n}">保存名字</button>
                        <button class="btn btn-sm" data-act="slot-rename-cancel">取消</button>
                      </div>
                    </div>`
                  : ''
              }
              ${
                isImporting
                  ? `<div class="slot-import">
                      <textarea class="slot-import-box" data-slot-import-text="${s.n}" placeholder="粘到这里：导出对局那串文本（也可以点「选文件」）" rows="3" spellcheck="false"></textarea>
                      <div class="field-hint" data-slot-preview role="status">粘贴或选择文件后预览棋局</div>
                      <div class="slot-actions">
                        <button class="btn btn-sm btn-primary" data-act="slot-import-ok" data-slot="${s.n}">导入这一槽</button>
                        <button class="btn btn-sm" data-act="slot-pick-file" data-slot="${s.n}">选文件…</button>
                        <input type="file" accept=".json,application/json,text/plain" hidden data-slot-file="${s.n}"/>
                        <button class="btn btn-sm" data-act="slot-import-cancel">取消</button>
                      </div>
                    </div>`
                  : ''
              }
              ${!isImporting && !isRenaming ? `<div class="slot-actions">
                ${s.present ? `<button class="btn btn-sm btn-primary" data-act="slot-continue" data-slot="${s.n}" ${busy ? 'disabled' : ''}>继续</button>` : ''}
                ${opts.canSaveCurrent && !s.current ? `<button class="btn btn-sm" data-act="slot-save-current" data-slot="${s.n}" title="${s.present ? '把现在正在打的这一局存到这个槽（覆盖这个槽，之后新对局不会动它）' : '把现在正在打的这一局存到这个空槽（之后新对局不会覆盖它）'}">${s.present ? '存入当前' : '存到这里'}</button>` : ''}
                ${s.present ? `<button class="btn btn-sm" data-act="slot-export" data-slot="${s.n}" title="把这一槽的对局导出成文本，复制给对方">${isCopied ? '已复制 ✓' : '导出到剪贴板'}</button>` : ''}
                <button class="btn btn-sm" data-act="slot-import-open" data-slot="${s.n}">导入…</button>
                ${s.present || s.name ? `<button class="btn btn-sm" data-act="slot-rename-open" data-slot="${s.n}">${s.name ? '改名' : '起名'}</button>` : ''}
                ${s.present ? `<button class="btn btn-sm btn-danger" data-act="slot-clear" data-slot="${s.n}">删除</button>` : ''}
              </div>` : ''}
            </div>
          </section>`;
      })
      .join('');

    modal.innerHTML = embedded
      ? `<div class="slots-body slots-body-inline">
          ${message ? `<div class="slot-message" role="status">${escapeHtml(message)}</div>` : ''}
          ${rows}
        </div>`
      : `
      <div class="modal-head">
        <h2 class="modal-title-ico">${uiIcon('flag')}<span>存档槽</span></h2>
      </div>
      <div class="modal-body slots-body">
        <p class="field-hint">每槽只导出一局棋盘与行动状态。星级和远征请用「导出进度」。回到原席位或找回旧站房间，请进「联机对战 → 我的房间」。</p>
        ${message ? `<div class="slot-message" role="status">${escapeHtml(message)}</div>` : ''}
        ${rows}
      </div>
      <div class="modal-foot">
        <button class="btn btn-sm" data-act="slot-close">关闭</button>
      </div>`;
    // 最近一条「空」也可能在前头（0 号空着）；把用户正在粘贴的框自动聚焦
    if (importing !== null) {
      const box = modal.querySelector<HTMLTextAreaElement>(`[data-slot-import-text="${importing}"]`);
      if (box) {
        box.value = importText;
        updateImportPreview();
        box.focus();
      }
    }
    if (renaming !== null) {
      const box = modal.querySelector<HTMLInputElement>(`[data-slot-rename-input="${renaming}"]`);
      box?.focus();
      box?.select();
    }
  };

  const doExport = (n: number): void => {
    const text = opts.exportText(n);
    if (!text) {
      message = `槽 ${n} 读不出对局，导不了`;
      paint();
      return;
    }
    void copyText(text).then((result) => {
      if (closed) return;
      if (result === 'ok') {
        copiedSlot = n;
        message = `槽 ${n} 的对局已复制到剪贴板，可以发给对方`;
        paint();
        if (copiedTimer !== undefined) clearTimeout(copiedTimer);
        copiedTimer = setTimeout(() => {
          copiedSlot = null;
          if (!closed) paint();
        }, 1800);
        return;
      }
      // 两条路都被拒：给一个能全选的手动复制框，不假装成功
      showManualCopy(text, `槽 ${n} 的对局`, doc);
    });
  };

  const doImport = (n: number, text: string): void => {
    const res = opts.importText(n, text);
    if (!res.ok) {
      message = res.reason ?? '这不是有效的对局文本';
      paint();
      return;
    }
    changed = true;
    importing = null;
    importText = '';
    message = `已导入到槽 ${res.into ?? n}`;
    /* 导入成功后要重读槽列表（刚写进的槽现在有对局、会出现「继续」按钮） */
    if (opts.refreshSlots) slotViews = opts.refreshSlots();
    paint();
  };

  let pendingContinue: (() => void) | null = null;
  const doContinue = (n: number): Promise<void> => {
    busy = true;
    paint();
    return Promise.resolve(opts.continueSlot(n)).then(() => {
      busy = false;
      if (!closed) close();
      pendingContinue?.();
      pendingContinue = null;
    });
  };

  mask.addEventListener('click', (event) => {
    const target = event.target as HTMLElement;
    if (target === mask) {
      if (!embedded) close();
      return;
    }
    const btn = target.closest<HTMLElement>('[data-act]');
    const act = btn?.dataset.act;
    if (!act) return;
    const slot = Number(btn?.dataset.slot ?? NaN);
    switch (act) {
      case 'slot-close':
        close();
        return;
      case 'slot-continue':
        if (!Number.isFinite(slot)) return;
        void doContinue(slot);
        return;
      case 'slot-save-current': {
        if (!Number.isFinite(slot)) return;
        if (opts.saveCurrent(slot)) {
          changed = true;
          message = `已存进槽 ${slot}`;
          // 存档成功：让面板自己重读一遍槽列表（不依赖宿主在回调里同步重绘）
          if (opts.refreshSlots) slotViews = opts.refreshSlots();
          copiedSlot = null;
        }
        paint();
        return;
      }
      case 'slot-export':
        if (!Number.isFinite(slot)) return;
        doExport(slot);
        return;
      case 'slot-clear': {
        if (!Number.isFinite(slot)) return;
        if (!window.confirm(`删掉槽 ${slot}？删了就找不回来了。`)) return;
        opts.clearSlot(slot);
        changed = true;
        message = `已删掉槽 ${slot}`;
        paint();
        return;
      }
      case 'slot-rename-open':
        if (!Number.isFinite(slot)) return;
        renaming = slot;
        importing = null;
        paint();
        return;
      case 'slot-rename-cancel':
        renaming = null;
        paint();
        return;
      case 'slot-rename-ok': {
        if (!Number.isFinite(slot)) return;
        const input = modal.querySelector<HTMLInputElement>(`[data-slot-rename-input="${slot}"]`);
        const typed = input?.value ?? '';
        const ok = opts.renameSlot(slot, typed);
        renaming = null;
        if (ok) {
          changed = true;
          message = typed.trim() ? `槽 ${slot} 改名为「${typed.trim().slice(0, 20)}」` : `槽 ${slot} 的名字已清掉`;
          if (opts.refreshSlots) slotViews = opts.refreshSlots();
        }
        paint();
        return;
      }
      case 'slot-import-open':
        if (!Number.isFinite(slot)) return;
        importing = slot;
        importText = '';
        paint();
        const ta = modal.querySelector<HTMLTextAreaElement>(`[data-slot-import-text="${slot}"]`);
        if (ta) ta.value = '';
        return;
      case 'slot-import-cancel':
        importing = null;
        importText = '';
        paint();
        return;
      case 'slot-import-ok': {
        if (!Number.isFinite(slot)) return;
        const ta2 = modal.querySelector<HTMLTextAreaElement>(`[data-slot-import-text="${slot}"]`);
        doImport(slot, ta2?.value ?? importText);
        return;
      }
      case 'slot-pick-file': {
        if (!Number.isFinite(slot)) return;
        modal.querySelector<HTMLInputElement>(`[data-slot-file="${slot}"]`)?.click();
        return;
      }
      default:
        return;
    }
  });

  mask.addEventListener('input', (event) => {
    const el = event.target as HTMLTextAreaElement | null;
    if (!el || !el.dataset.slotImportText) return;
    importText = el.value;
    updateImportPreview();
  });

  function updateImportPreview(): void {
    const preview = modal.querySelector<HTMLElement>('[data-slot-preview]');
    if (!preview) return;
    const candidate = importText.trim() ? decodeSlotText(importText) : null;
    const target = slotViews.find(s => s.n === importing);
    const submit = modal.querySelector<HTMLButtonElement>('[data-act="slot-import-ok"]');
    if (submit) {
      submit.disabled = !candidate;
      submit.textContent = target?.present ? '另存到空槽' : '导入这一槽';
    }
    preview.textContent = candidate
      ? `${candidate.config.level?.name ?? '普通对局'} · ${candidate.w}×${candidate.h} · ${campaignTime(candidate) ?? `第 ${candidate.turn} 回合`}，${target?.present ? '已有棋局将保留，另存到空槽' : '将存入空槽 ' + importing}`
      : importText.trim() ? '无法读取棋局，请检查文本或文件。' : '粘贴或选择文件后预览棋局';
  }

  mask.addEventListener('keydown', (event) => {
    if (event.key !== 'Enter' || event.isComposing) return;
    const el = event.target as HTMLElement | null;
    if (!el || el.dataset.slotRenameInput === undefined) return;
    if (!(el instanceof HTMLInputElement)) return;
    event.preventDefault();
    modal.querySelector<HTMLButtonElement>(`[data-act="slot-rename-ok"][data-slot="${el.dataset.slotRenameInput}"]`)?.click();
  });

  mask.addEventListener('change', (event) => {
    const el = event.target as HTMLInputElement | null;
    if (!el || !el.dataset.slotFile) return;
    const slot = Number(el.dataset.slotFile);
    const file = el.files?.[0];
    if (!file || !Number.isFinite(slot)) return;
    const read = typeof file.text === 'function'
      ? file.text()
      : new Promise<string>((resolve, reject) => {
          const fr = new FileReader();
          fr.onload = () => resolve(String(fr.result ?? ''));
          fr.onerror = () => reject(new Error('read failed'));
          fr.readAsText(file);
        });
    void read.then((text) => {
      if (closed || importing !== slot) return;
      const box = modal.querySelector<HTMLTextAreaElement>(`[data-slot-import-text="${slot}"]`);
      if (!box) return;
      box.value = text;
      box.dispatchEvent(new Event('input', { bubbles: true }));
    }).catch(() => {
      message = '这个文件读不出来（不是文本，或者被占用）';
      paint();
    });
  });

  if (!embedded) doc.addEventListener('keydown', onKey);
  paint();
  host.appendChild(mask);
  if (!embedded) modal.querySelector<HTMLElement>('[data-act="slot-close"]')?.focus({ preventScroll: true });
  return {
    mask,
    close,
    update: (slots) => {
      slotViews = slots;
      if (!closed) paint();
    },
    continueSlot: (n) => new Promise<void>((resolve) => {
      pendingContinue = resolve;
      doContinue(n);
    }),
  };
}
