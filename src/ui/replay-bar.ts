import { campaignTime } from '../core/campaign-time.ts';
import type { ReplaySession } from '../core/replay-file.ts';
import { earthH, earthW } from '../core/query.ts';
import { teamNameOf } from '../core/rules.ts';
import type { GameState } from '../core/types.ts';
import {
  formatShortcut,
  getKeybinding,
  isRecordingKeybinding,
  matchesShortcut,
  type ShortcutActionId,
} from './keybindings.ts';

/**
 * 复盘控制条。
 *
 * 位置和指挥官栏同一个槽（顶栏下面、棋盘上面），因为它要回答的是同一类问题：
 * "现在这一帧是什么，我能往前挪多少"。放在底栏的话，小屏上会和缩放条打架。
 *
 * ── 四个刻意的决定 ──────────────────────────────────────────────────────
 *
 * 1. **滑块按"步"而不是按"回合"**。复盘要看的是"第 37 步它把三个兵送进了射程"，
 *    按回合滑只能停在"第 12 回合"，中间那七步还得再点七下。
 *
 * 2. **能拖到的上限是"真的走通了的那一步"，不是"报告里写了多少步"**。
 *    两者不一样就说明中途对不上了（版本差异、老报告、日志截断），
 *    这时滑块上限跟着缩短，并在下面明说——让玩家一眼看出"复盘到这里为止"，
 *    而不是拖到头发现后面的帧全是重复的。
 *
 * 3. **提示行常驻**，不做 toast。复盘最要紧的信息是"这份数据准不准"，
 *    toast 三秒就没了，而玩家要边看边判断。
 *
 * 4. **结构只建一次，之后只改数字**（`replayBarHtml` + `syncReplayBar` 两段）。
 *    每帧整段重建 innerHTML 会把滑块节点换掉——玩家正拖着进度条，手指下面那块
 *    DOM 突然消失，拖拽就断了。这不是"优化"，是"拖动要能用"。
 */

export interface ReplayUi {
  /** 文件名，只用来认"我看的是哪一份" */
  name: string;
  /** 当前停在第几步（0 = 开局） */
  index: number;
  /** 真的能走到的最后一步（可能小于报告里声明的步数） */
  total: number;
  /** 累计席位行动序号与整轮分开。 */
  turn: number;
  time?: string;
  markers?: ReplaySession['markers'];
  /** 轮到谁（名字） */
  current: string;
  /** 已经分出胜负的话是谁 */
  winner: string | null;
  playing: boolean;
  /** 播放倍速：1 / 2 / 4 */
  speed: number;
  /** 一行环境描述：尺寸 · 人数 · 扩展 · 种子 */
  metaLine: string;
  /** 是不是"按参数原样还原"（false 就是按种子重建，可能不完全一致） */
  exact: boolean;
  warnings: string[];
}

/** 复盘条要的全部数据。每次重绘现算：都是标量，比维护一份副本便宜 */
export function replayUiOf({
  replay,
  state,
  replayName,
  replayIndex,
  replayPlaying,
  replaySpeed,
}: {
  replay: ReplaySession;
  state: GameState;
  replayName: string;
  replayIndex: number;
  replayPlaying: boolean;
  replaySpeed: number;
}): ReplayUi {
  const s = replay!;
  const m = s.meta;
  const count = state.config.expansionIds?.length ?? 0;
  const parts = [`${earthW(state)}×${earthH(state)}`, `${m.players} 人`, count ? count + ' 个扩展' : '基础规则', `种子 ${m.seed}`];
  if (m.build) parts.push(`v${m.build}`);
  // 同盟局要写队名：`winner` 只是队里第一个活着的席位
  const winner = state.winner ? teamNameOf(state, state.winner) : null;
  return {
    name: replayName,
    index: replayIndex,
    total: s.applied,
    turn: state.turn,
    time: campaignTime(state),
    markers: s.markers,
    current: state.players[state.current].name,
    winner,
    playing: replayPlaying,
    speed: replaySpeed,
    metaLine: parts.join(' · '),
    exact: m.exact,
    warnings: s.warnings,
  };
}

/** 页面启动时绑定一次。 */
export function bindReplayShortcuts(deps: {
  getReplay: () => Pick<ReplaySession, 'applied'> | null;
  replayStepBy: (delta: number) => void;
  replayTogglePlay: () => void;
  exitReplay: () => void;
}, signal?: AbortSignal): void {
  const { getReplay, replayStepBy, replayTogglePlay, exitReplay } = deps;

  /*
   * 复盘快捷键。
   *
   * 单独一个监听、而且在**复盘时才接管**：左/右/空格/Home/End 在别的地方
   * 各有各的用处（比如空格是上帝模式的"结束回合"），不能全局抢。
   */
  window.addEventListener('keydown', (e, replay = getReplay()) => {
    if (!replay || isRecordingKeybinding()) return;
    if (document.querySelector('.modal-mask')) return;
    const t = e.target as HTMLElement | null;
    if (t && (t instanceof HTMLInputElement || t instanceof HTMLTextAreaElement || t.isContentEditable)) return;
    if (matchesShortcut(e, 'replayPrev')) {
      e.preventDefault();
      replayStepBy(-1);
      return;
    }
    if (matchesShortcut(e, 'replayNext')) {
      e.preventDefault();
      replayStepBy(1);
      return;
    }
    if (matchesShortcut(e, 'replayToggle')) {
      const b = getKeybinding('replayToggle');
      const isPlainSpace = b?.code === 'Space' && !b.ctrl && !b.alt && !b.shift;
      // 焦点在按钮上时单独空格是"按这个按钮"，不是"播放"——那条规矩和上帝模式一致
      if (isPlainSpace && t instanceof HTMLButtonElement) return;
      e.preventDefault();
      replayTogglePlay();
      return;
    }
    if (e.ctrlKey || e.metaKey || e.altKey || e.shiftKey) return;
    switch (e.key) {
      case 'Home':
        e.preventDefault();
        replayStepBy(-replay.applied);
        return;
      case 'End':
        e.preventDefault();
        replayStepBy(replay.applied);
        return;
      case 'Escape':
        e.preventDefault();
        exitReplay();
        return;
    }
  }, { signal });
}

const esc = (s: string): string =>
  s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

function replayTitleWithKey(label: string, id: ShortcutActionId): string {
  const b = getKeybinding(id);
  if (!b) return label;
  const key = b.code === 'Space' && !b.ctrl && !b.alt && !b.shift ? '空格' : formatShortcut(id);
  return `${label}（${key}）`;
}

/** 建外壳。只在进入复盘 / 换一份文件时调一次 */
export function replayBarHtml(ui: ReplayUi): string {
  const names = { upgrade: '升级', siege: '攻城', loss: '失城', rebuild: '重建' };
  const markers = ui.markers ?? [];
  const warn =
    ui.warnings.length === 0
      ? ''
      : `<div class="rp-warn" role="status"><b>注意</b><span>${ui.warnings.map(esc).join(' · ')}</span></div>`;

  return `
    <div class="rp-row">
      <span class="rp-badge">复盘</span>
      <span class="rp-name" title="${esc(ui.name)}">${esc(ui.name)}</span>
      <span class="rp-meta">${esc(ui.metaLine)}${ui.exact ? '' : ' · 按种子重建'}</span>
      <span class="rp-pos" data-ref="rp-pos"></span>
      <span class="rp-spacer"></span>
      <div class="rp-controls">
        <button class="btn btn-sm" data-act="rp-first" title="回到开局（Home）" data-ref="rp-first">⏮</button>
        <button class="btn btn-sm" data-act="rp-prev" title="${esc(replayTitleWithKey('上一步', 'replayPrev'))}" data-ref="rp-prev">◀</button>
        <button class="btn btn-sm btn-primary" data-act="rp-toggle" data-ref="rp-toggle" title="${esc(replayTitleWithKey('播放 / 暂停', 'replayToggle'))}">播放</button>
        <button class="btn btn-sm" data-act="rp-next" title="${esc(replayTitleWithKey('下一步', 'replayNext'))}" data-ref="rp-next">▶</button>
        <button class="btn btn-sm" data-act="rp-last" title="跳到终局（End）" data-ref="rp-last">⏭</button>
        ${[1, 2, 4]
          .map(
            (n) =>
              `<button class="rp-chip" data-act="rp-speed" data-speed="${n}" data-ref="rp-speed-${n}" title="${n} 倍速">${n}×</button>`,
          )
          .join('')}
      </div>
      <button class="btn btn-sm" data-act="rp-exit" title="退出复盘，回到你那局（Esc）">退出复盘</button>
    </div>
    <div class="rp-seek">
      <input
        type="range"
        data-act="rp-seek"
        data-ref="rp-seek"
        min="0"
        max="${Math.max(0, ui.total)}"
        step="1"
        value="0"
        aria-label="复盘进度"
      />
      ${markers.length ? `<div class="rp-ticks" aria-hidden="true">${markers.map(m => `<i class="mark-${m.kind}" style="left:${100 * m.step / Math.max(1, ui.total)}%;bottom:${markers.filter(o => o.step === m.step).indexOf(m) * 6}px"></i>`).join('')}</div>` : ''}
    </div>
    ${ui.time ? `<div class="rp-events">
      ${markers.map(m => `<button type="button" class="rp-mark mark-${m.kind}" data-act="rp-marker" data-kind="${m.kind}" title="首次${names[m.kind]} · ${esc(m.label)}" aria-label="首次${names[m.kind]}，第 ${m.step} 步，${esc(m.label)}"><span>首次</span>${names[m.kind]} <b>${m.step}</b></button>`).join('')}
      <details class="rp-detail"><summary>详情</summary><span data-ref="rp-stats"></span></details>
    </div>` : ''}
    ${warn}
  `;
}

/**
 * 只改数字。每次重绘都会调它，所以这里不许重建节点。
 *
 * 滑块单独处理：**正在拖的时候不写 value**。手指按住的时候把 value 改成
 * 和手指不一样的值，会让滑块"跳回去"——那是浏览器在跟你的输入打架。
 */
export function syncReplayBar(root: HTMLElement, ui: ReplayUi, seeking: boolean): void {
  const q = <T extends Element>(sel: string): T | null => root.querySelector<T>(sel);

  const pos = q<HTMLElement>('[data-ref="rp-pos"]');
  if (pos) {
    const who = ui.winner ? `${ui.winner}已获胜` : `轮到${ui.current}`;
    const marker = ui.markers?.find(m => m.step === ui.index);
    const point = ui.time && marker?.label.startsWith(ui.time + ' · ') ? marker.label : ui.time;
    pos.innerHTML = point
      ? `${esc(point)} · 第 <b>${ui.index}</b> 步<i> / ${ui.total}</i>${ui.winner ? ' · ' + esc(who) : ''}`
      : `<b>${ui.index}</b><i>/${ui.total}</i> 步 · 第 ${ui.turn} 回合 · ${esc(who)}`;
  }

  const stats = q<HTMLElement>('[data-ref="rp-stats"]');
  if (stats) stats.textContent = '各方累计行动 ' + ui.turn + ' 次（含当前方）';
  for (const m of ui.markers ?? []) {
    const btn = q<HTMLElement>('[data-kind="' + m.kind + '"]');
    if (btn) btn.setAttribute('aria-current', m.step === ui.index ? 'step' : 'false');
  }
  const slider = q<HTMLInputElement>('[data-ref="rp-seek"]');
  if (slider) {
    if (!seeking) slider.value = String(ui.index);
    if (slider.max !== String(ui.total)) slider.max = String(ui.total);
  }

  const atStart = ui.index <= 0;
  const atEnd = ui.index >= ui.total;
  const setDisabled = (ref: string, off: boolean): void => {
    const el = q<HTMLButtonElement>(`[data-ref="${ref}"]`);
    if (el) el.disabled = off;
  };
  setDisabled('rp-first', atStart);
  setDisabled('rp-prev', atStart);
  setDisabled('rp-next', atEnd);
  setDisabled('rp-last', atEnd);

  const prevBtn = q<HTMLButtonElement>('[data-ref="rp-prev"]');
  if (prevBtn) prevBtn.title = replayTitleWithKey('上一步', 'replayPrev');
  const nextBtn = q<HTMLButtonElement>('[data-ref="rp-next"]');
  if (nextBtn) nextBtn.title = replayTitleWithKey('下一步', 'replayNext');
  const toggle = q<HTMLButtonElement>('[data-ref="rp-toggle"]');
  if (toggle) {
    const label = ui.playing ? '暂停' : '播放';
    if (toggle.textContent !== label) toggle.textContent = label;
    toggle.title = replayTitleWithKey('播放 / 暂停', 'replayToggle');
  }
  for (const n of [1, 2, 4]) {
    const chip = q<HTMLElement>(`[data-ref="rp-speed-${n}"]`);
    if (chip) chip.classList.toggle('active', ui.speed === n);
  }
}
