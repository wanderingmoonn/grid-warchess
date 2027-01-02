/**
 * 「借兵还将」模式的全屏挂载点。
 *
 * 两个入口共用：
 *   · 标题页底栏的「借兵还将」按钮（`data-title="borrow-loan"`）；
 *   · 地址栏 `?borrow=1` 或 `#borrow`。
 */
import './borrow.css';
import { isRecordingKeybinding, matchesShortcut } from '../ui/keybindings.ts';
import { bootBorrowLoan } from './app.ts';

function backToTitle(): void {
  const url = new URL(window.location.href);
  url.search = '';
  url.hash = '';
  window.location.href = url.toString();
}

function keyGuard(e: KeyboardEvent): void {
  if (isRecordingKeybinding()) return;
  const target = e.target;
  if (e.key === 'Escape') {
    if (document.querySelector('.kb-mask, .mbox-mask')) return;
    if (!(target instanceof Node) || !document.getElementById('borrow-loan-root')?.contains(target)) {
      e.stopPropagation();
    }
  } else if (matchesShortcut(e, 'newMatch')) {
    e.stopPropagation();
  }
}

export function openBorrowLoan(initialRoomCode?: string): void {
  if (document.getElementById('borrow-loan-root')) return;
  const game = document.getElementById('app');
  if (game) game.style.display = 'none';

  const killTitle = (): void => {
    document.querySelectorAll('.title-screen').forEach((el) => el.remove());
  };
  killTitle();
  const watcher = new MutationObserver(killTitle);
  watcher.observe(document.body, { childList: true });

  window.addEventListener('keydown', keyGuard, true);

  const root = document.createElement('div');
  root.id = 'borrow-loan-root';
  const stage = document.createElement('div');
  stage.className = 'bl-stage';
  root.appendChild(stage);
  document.body.appendChild(root);

  const urlCode = (() => {
    if (initialRoomCode) return initialRoomCode.trim().toUpperCase();
    const raw = new URLSearchParams(window.location.search).get('borrow')?.trim().toUpperCase() ?? '';
    return /^[A-Z0-9]{4,12}$/.test(raw) ? raw : undefined;
  })();

  bootBorrowLoan(stage, {
    ...(urlCode ? { initialRoomCode: urlCode } : {}),
    onExit: () => {
      watcher.disconnect();
      window.removeEventListener('keydown', keyGuard, true);
      root.remove();
      const g = document.getElementById('app');
      if (g) g.style.display = '';
      backToTitle();
    },
  });
}
