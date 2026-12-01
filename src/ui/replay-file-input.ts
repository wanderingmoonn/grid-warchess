import { toast } from './toast.ts';

/** 由 main.ts 在页面初始化时调用一次。 */
export function bindReplayFileInput(deps: {
  appEl: HTMLElement;
  enterReplay: (text: string, name: string) => boolean;
  inRoom: () => boolean;
}, signal?: AbortSignal): () => void {
  const { appEl, enterReplay, inRoom } = deps;

  /** 读文件 → 复盘。文件读失败和"不是对局报告"要分开说 */
  async function importReplayFile(file: File): Promise<void> {
    if (signal?.aborted) return;
    let text = '';
    try {
      text = typeof file.text === 'function' ? await file.text() : await readAsText(file);
    } catch {
      if (!signal?.aborted) toast('这个文件读不出来（不是文本，或者被占用）');
      return;
    }
    if (!signal?.aborted) enterReplay(text, file.name || '未命名.json');
  }

  function readAsText(file: File): Promise<string> {
    return new Promise((resolve, reject) => {
      const fr = new FileReader();
      fr.onload = () => resolve(String(fr.result ?? ''));
      fr.onerror = () => reject(new Error('read failed'));
      fr.readAsText(file);
    });
  }

  /** 选文件。首页的「复盘」和拖放走同一条路 */
  function pickReplayFile(): void {
    if (signal?.aborted) return;
    const input = document.createElement('input');
    input.type = 'file';
    input.accept = '.json,application/json';
    input.addEventListener('change', () => {
      const file = input.files?.[0];
      if (file) void importReplayFile(file);
    });
    input.click();
  }

  /*
   * 复盘：拖文件进来。
   *
   * 挂在 window 上而不是棋盘上，因为玩家的第一反应是"把文件拖到窗口里"，
   * 不会先去找一块指定区域。代价是要自己判断"现在该不该接"：
   *   · 进房间了就不接（复盘会和对端提交抢 state）；
   *   · 拖的不是文件（拖的是选中的文字、图片）就放行，别抢浏览器的默认行为。
   */
  let dragDepth = 0;
  const hasFiles = (e: DragEvent): boolean => !!e.dataTransfer && Array.from(e.dataTransfer.types ?? []).includes('Files');

  window.addEventListener('dragenter', (e, room = inRoom()) => {
    if (!hasFiles(e) || room) return;
    dragDepth += 1;
    appEl.classList.add('dropping');
  }, { signal });
  window.addEventListener('dragover', (e, room = inRoom()) => {
    if (!hasFiles(e)) return;
    // 不 preventDefault 的话浏览器会拿文件当导航（直接打开那个 json），页面就没了
    e.preventDefault();
    if (e.dataTransfer) e.dataTransfer.dropEffect = room ? 'none' : 'copy';
  }, { signal });
  window.addEventListener('dragleave', () => {
    dragDepth = Math.max(0, dragDepth - 1);
    if (dragDepth === 0) appEl.classList.remove('dropping');
  }, { signal });
  window.addEventListener('drop', (e, room = inRoom()) => {
    dragDepth = 0;
    appEl.classList.remove('dropping');
    if (!hasFiles(e)) return;
    e.preventDefault();
    if (room) return;
    const file = e.dataTransfer?.files?.[0];
    if (file) void importReplayFile(file);
  }, { signal });
  signal?.addEventListener('abort', () => {
    dragDepth = 0;
    appEl.classList.remove('dropping');
  }, { once: true });

  return pickReplayFile;
}
