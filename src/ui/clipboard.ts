/**
 * 复制到剪贴板：**等到浏览器真的写进去**才算成功。
 *
 * 为什么不能写 `void navigator.clipboard?.writeText(text)`：
 *
 *   1. `writeText` 是异步的 Promise。不等它，界面只能"猜"成功——
 *      自建服跑在 HTTP 上时 `navigator.clipboard` 根本是 undefined，
 *      按钮却照样写「已复制」，玩家粘出来是空的（2026-11-30 用 Edge 复现）。
 *   2. 浏览器还会因为权限、页面不在前台、非安全上下文拒绝写入，
 *      拒绝是 reject 而不是抛错，同样只有 await 才看得见。
 *
 * 所以：标准接口可用就 await 它；不可用或拒绝就退到 `execCommand('copy')`
 * （HTTP 页面唯一能用的那条路）；这条也不行就返回 'manual'，由界面给出
 * 一个可以选中复制的只读框——**宁可能用，也不要假装成功**。
 *
 * 自建服接上 HTTPS 之后，标准接口自然就能用，不需要再改这里。
 */

export type CopyResult = 'ok' | 'manual';

export interface CopyEnv {
  /** 浏览器的剪贴板接口；HTTP 页面传 null 就等价于"不存在" */
  clipboard?: { writeText(text: string): Promise<void> } | null;
  /** 兼容复制要用的文档；不传就用全局 document */
  document?: Document;
}

export function downloadText(content: string, name: string) {
  const link = document.createElement('a');
  const url = URL.createObjectURL(new Blob([content], { type: 'text/plain;charset=utf-8' }));
  link.href = url;
  link.download = name;
  document.body.append(link);
  try { link.click(); }
  finally {
    link.remove();
    window.setTimeout(() => URL.revokeObjectURL(url), 30000);
  }
}

/** 标准 Clipboard API 是否可用（非安全上下文下为 false）。 */
function clipboardApi(): CopyEnv['clipboard'] {
  try {
    if (typeof navigator === 'undefined') return null;
    // 类型声明里 clipboard 总是存在，但 HTTP 页面上它是 undefined——只能按运行期判断
    const api = (navigator as Navigator & { clipboard?: Clipboard }).clipboard;
    if (!api) return null;
    return typeof (api as { writeText?: unknown }).writeText === 'function' ? api : null;
  } catch {
    // 某些内嵌浏览器读 navigator.clipboard 会抛
    return null;
  }
}

/**
 * 兼容复制：临时 textarea + execCommand。
 *
 * HTTP 页面上 `navigator.clipboard` 不存在，但 `execCommand('copy')` 仍然能用。
 * 它要求**真的有选区**，所以 insert → select → copy → remove 一步不能省。
 */
function legacyCopy(text: string, doc: Document | undefined): boolean {
  if (!doc?.body) return false;
  const area = doc.createElement('textarea');
  area.value = text;
  area.setAttribute('readonly', '');
  // 放在视口内但不可见：position:fixed + opacity:0 比 display:none 稳
  // （display:none 的元素无法获得选区，复制会失败）
  area.style.position = 'fixed';
  area.style.top = '0';
  area.style.left = '0';
  area.style.width = '1px';
  area.style.height = '1px';
  area.style.opacity = '0';
  area.style.pointerEvents = 'none';
  doc.body.appendChild(area);
  try {
    area.focus();
    area.select();
    area.setSelectionRange(0, text.length);
    return doc.execCommand?.('copy') === true;
  } catch {
    return false;
  } finally {
    area.remove();
  }
}

/**
 * `env` 只给界面用例注入用：测试跑在 Node 里，模块读不到 jsdom 的 document，
 * 不注入的话"复制成功"和"手动兜底"两条路都永远落到 manual。
 */
export async function copyText(text: string, env: CopyEnv = {}): Promise<CopyResult> {
  const doc = env.document ?? (typeof document === 'undefined' ? undefined : document);
  const api = env.clipboard !== undefined ? env.clipboard : clipboardApi();
  if (api) {
    try {
      await api.writeText(text);
      return 'ok';
    } catch {
      // 权限被拒 / 文档不在前台：继续试兼容路径
    }
  }
  return legacyCopy(text, doc) ? 'ok' : 'manual';
}

/**
 * 手动复制入口：浏览器两条路都拒绝时亮出来。
 *
 * 不复用各个面板自己的渲染：联机面板和选卡大厅的 DOM 结构差得远，
 * 而"给你一个能选中的框"这件事跟它们都没有关系。
 */
export function showManualCopy(text: string, label = '内容', target?: Document): void {
  const doc = target ?? (typeof document === 'undefined' ? null : document);
  if (!doc?.body) return;
  doc.querySelector('.manual-copy-mask')?.remove();

  const mask = doc.createElement('div');
  mask.className = 'modal-mask manual-copy-mask';
  mask.innerHTML = `
    <div class="modal modal-narrow" role="dialog" aria-label="手动复制">
      <div class="modal-head">
        <h2>浏览器不让我们写剪贴板</h2>
        <p>HTTPS 下可以直接复制；现在请手动选中。</p>
      </div>
      <div class="modal-body">
        <label class="set-label">${label}
          <span class="set-hint">按 Ctrl+C（Mac 上 ⌘+C）复制</span>
        </label>
        <input class="manual-copy-field" readonly aria-label="${label}" />
      </div>
      <div class="modal-foot">
        <button class="btn btn-sm btn-primary" data-manual-copy-close>完成</button>
      </div>
    </div>`;

  const field = mask.querySelector<HTMLInputElement>('.manual-copy-field');
  if (field) field.value = text;
  mask.addEventListener('click', (e) => {
    const t = e.target as HTMLElement;
    if (t === mask || t.closest('[data-manual-copy-close]')) mask.remove();
  });
  doc.body.appendChild(mask);
  // 打开就全选：玩家只需要按一次 Ctrl+C
  field?.focus();
  field?.select();
}
