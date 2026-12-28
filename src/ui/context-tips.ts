/**
 * 首次遭遇机制轻量上下文微提示（P2 产品化体验）。
 *
 * 原则：
 * - 每条提示按 `warchess:seen-tips:v1` 持久化，玩家一生只弹一次，不重复打扰；
 * - 悬浮在棋盘右上角、不锁死棋盘操作，点「知道了」关闭，点「查百科」直达对应百科词条；
 * - jsdom / 首页遮挡 / 复盘模式下静默跳过，零干扰测试。
 */
import type { GameState, PlayerId } from '../core/types.ts';
import { formatShortcut, getKeybinding } from './keybindings.ts';

const SEEN_KEY = 'warchess:seen-tips:v1';

export interface ContextTipDef {
  id: string;
  title: string;
  body: string;
  wikiTab?: 'units' | 'abilities' | 'terrain';
  wikiQuery?: string;
}

const CONTAINMENT_TYPES = new Set([
  'statue',
  'wax-effigy',
  'horror-elder',
  'immortal-lizard',
  'chicken-human',
  'chicken-egg',
  'slender-man',
  'giant-eel',
]);

function loadSeen(): Set<string> {
  try {
    const raw = localStorage.getItem(SEEN_KEY);
    if (!raw) return new Set();
    const arr: unknown = JSON.parse(raw);
    return Array.isArray(arr) ? new Set(arr.filter((x): x is string => typeof x === 'string')) : new Set();
  } catch {
    return new Set();
  }
}

function markSeen(id: string): void {
  try {
    const set = loadSeen();
    set.add(id);
    localStorage.setItem(SEEN_KEY, JSON.stringify([...set]));
  } catch {
    // 隐私模式忽略
  }
}

function pickTipForState(state: GameState, me: PlayerId | null, idleCount: number, seen: Set<string>): ContextTipDef | null {
  // 1. 首次遭遇收容物
  if (!seen.has('containment') && state.units.some((u) => u.hp > 0 && CONTAINMENT_TYPES.has(u.type))) {
    const manualKey = getKeybinding('openManual') ? `或按 ${formatShortcut('openManual')} ` : '';
    return {
      id: 'containment',
      title: '遭遇异常收容物',
      body: `收容物拥有独立行动逻辑与特殊机制，点右侧单位卡词条${manualKey}可随时查百科对策。`,
      wikiTab: 'abilities',
      wikiQuery: '收容',
    };
  }
  // 2. 首次遇到多星图（太空时代）
  if (!seen.has('space') && state.boards && Object.keys(state.boards).length > 1) {
    return {
      id: 'space',
      title: '多星图战场已开启',
      body: '左上角星图可查看各星球与空间站航道，顶栏筹码可一键切换当前查看的战场。',
      wikiTab: 'terrain',
      wikiQuery: '太空',
    };
  }
  // 3. 首次进入战争迷雾局
  if (!seen.has('fog') && state.fog && me) {
    return {
      id: 'fog',
      title: '战争迷雾已启用',
      body: '仅己方单位与城市视野内的敌情实时可见，走过的区域会保留地形记忆。',
      wikiTab: 'terrain',
    };
  }
  // 4. 己方待命单位较多时提示切待命快捷键
  if (!seen.has('idle-tab') && idleCount >= 4) {
    const nextKey = getKeybinding('nextIdle') ? formatShortcut('nextIdle') : null;
    const prevKey = getKeybinding('prevIdle') ? formatShortcut('prevIdle') : null;
    const title = nextKey ? `小技巧：按 ${nextKey} 快速轮切待命兵` : '小技巧：使用轮巡快速切换待命兵';
    const body = nextKey && prevKey
      ? `点「待命」或按 ${nextKey} 切到下一名，${prevKey} 可往回切。点旁边的筛选可找救城部队，也能让本轮留守的兵跳过轮巡。`
      : nextKey
        ? `点「待命」或按 ${nextKey} 切到下一名。点旁边的筛选可找救城部队，也能让本轮留守的兵跳过轮巡。`
        : '点「待命」可依次切换待命部队。点旁边的筛选可找救城部队，也能让本轮留守的兵跳过轮巡。';
    return {
      id: 'idle-tab',
      title,
      body,
    };
  }
  return null;
}

let activeTipId: string | null = null;
let activeEl: HTMLElement | null = null;

export function hideContextTip(): void {
  activeEl?.remove();
  activeEl = null;
}

export function maybeShowContextTip(opts: {
  state: GameState;
  me: PlayerId | null;
  idleCount: number;
  host: HTMLElement;
  onOpenWiki: (tab: 'units' | 'abilities' | 'terrain', query?: string) => void;
}): void {
  if (typeof window === 'undefined' || typeof navigator === 'undefined') return;
  if (/jsdom/i.test(navigator.userAgent ?? '')) return;
  if (document.querySelector('.title-screen, .modal-mask')) return;
  if (activeEl && activeEl.isConnected) return;

  const seen = loadSeen();
  const tip = pickTipForState(opts.state, opts.me, opts.idleCount, seen);
  if (!tip || tip.id === activeTipId) return;

  activeTipId = tip.id;
  markSeen(tip.id);

  const el = document.createElement('aside');
  el.className = 'context-tip';
  el.setAttribute('role', 'status');
  el.innerHTML = `
    <div class="context-tip-head">
      <b>${tip.title}</b>
      <button type="button" class="context-tip-close" data-tip-close aria-label="关闭提示">×</button>
    </div>
    <p>${tip.body}</p>
    <div class="context-tip-actions">
      ${tip.wikiTab ? '<button type="button" class="context-tip-wiki" data-tip-wiki>查百科 →</button>' : ''}
      <button type="button" class="context-tip-ok" data-tip-close>知道了</button>
    </div>
  `;

  const close = () => {
    el.remove();
    if (activeEl === el) activeEl = null;
  };
  el.addEventListener('click', (e) => {
    const btn = (e.target as HTMLElement).closest<HTMLElement>('button');
    if (!btn) return;
    if (btn.hasAttribute('data-tip-wiki') && tip.wikiTab) {
      close();
      opts.onOpenWiki(tip.wikiTab, tip.wikiQuery);
      return;
    }
    if (btn.hasAttribute('data-tip-close')) {
      close();
    }
  });

  opts.host.appendChild(el);
  activeEl = el;
}
