import type { ReplaySession } from '../core/replay-file.ts';
import type { GameState } from '../core/types.ts';

export function createReplayPlayback(deps: {
  getReplay: () => ReplaySession | null;
  setFrame: (frame: GameState) => void;
  focusCity?: (id: string) => void;
  render: () => void;
  exitReplay: () => void;
}, signal?: AbortSignal) {
  const { getReplay, setFrame, render, exitReplay } = deps;

  /** 现在停在第几步（0 = 开局） */
  let replayIndex = 0;
  let replayPlaying = false;
  /** 播放倍速：1 / 2 / 4 */
  let replaySpeed = 1;
  /** 播放定时器。用 setTimeout 链而不是 setInterval：每步的重绘时长不一样，定长会越拖越后 */
  let replayTimer: ReturnType<typeof setTimeout> | null = null;
  /** 复盘里每步的重绘最小间隔（毫秒），按倍速折算 */
  const REPLAY_STEP_MS = 260;
  /**
   * 玩家正在拖进度条。
   *
   * 拖动期间**不许写回 slider.value**：手指按住的时候把它改成一个和手指不一样的值，
   * 滑块会当场跳回去。这是浏览器在跟输入打架，不是样式问题。
   */
  let replaySeeking = false;
  let pendingSeek: number | undefined;
  let seekFrame: number | undefined;

  function resetReplayPlayback(resetSpeed: boolean): void {
    takePendingSeek();
    replayPlaying = false;
    replayIndex = 0;
    if (resetSpeed) replaySpeed = 1;
  }

  /** 跳到第 index 步（会被夹到 [0, 真的走到的那一步]） */
  function replayGoto(index: number): void {
    const replay = getReplay();
    if (!replay) return;
    setReplayIndex(replay, index);
    render();
  }

  function setReplayIndex(replay: ReplaySession, index: number): void {
    const target = Math.max(0, Math.min(replay.applied, Math.round(index)));
    if (target === replayIndex) return;
    replayIndex = target;
    setFrame(replay.stateAt(target));
  }

  /** 复盘条上的按钮。和 `handleAction` 分开，是因为它不碰对局规则 */
  function handleReplayAction(act: string, el: HTMLElement): void {
    if (signal?.aborted) return;
    const replay = getReplay();
    if (!replay) return;
    switch (act) {
      case 'rp-marker': {
        const marker = replay.markers?.find(m => m.kind === el.dataset.kind);
        if (!marker) return;
        takePendingSeek();
        replayStopTimer();
        replayPlaying = false;
        replayGoto(marker.step);
        if (marker.cityId) deps.focusCity?.(marker.cityId);
        return;
      }
      case 'rp-first':
        takePendingSeek();
        replayStopTimer();
        replayPlaying = false;
        replayGoto(0);
        return;
      case 'rp-prev':
        replayStepBy(-1);
        return;
      case 'rp-next':
        replayStepBy(1);
        return;
      case 'rp-last':
        takePendingSeek();
        replayStopTimer();
        replayPlaying = false;
        replayGoto(replay.applied);
        return;
      case 'rp-toggle':
        replayTogglePlay();
        return;
      case 'rp-speed': {
        const n = Number(el.dataset.speed);
        replaySpeed = n === 2 || n === 4 ? n : 1;
        // 正在放就按新倍速重排下一帧，别等这一帧睡完
        if (replayPlaying) {
          replayStopTimer();
          replayTimer = setTimeout(replayTick, Math.round(REPLAY_STEP_MS / replaySpeed));
        }
        render();
        return;
      }
      case 'rp-exit':
        exitReplay();
        return;
    }
  }

  function replayStepBy(delta: number): void {
    if (!getReplay()) return;
    replayStopTimer();
    replayPlaying = false;
    replayGoto((takePendingSeek() ?? replayIndex) + delta);
  }

  function replayStopTimer(): void {
    if (replayTimer !== null) {
      clearTimeout(replayTimer);
      replayTimer = null;
    }
  }

  /**
   * 播放。
   *
   * 用 setTimeout 链而不是 setInterval：每步的重绘耗时不一样（残局兵多就慢），
   * 定长间隔会在慢帧上堆积，最后变成"越放越快、还夹着卡顿"。
   */
  function replayTick(): void {
    replayTimer = null;
    const replay = getReplay();
    if (!replay || !replayPlaying) return;
    if (replayIndex >= replay.applied) {
      replayPlaying = false;
      render();
      return;
    }
    replayIndex += 1;
    setFrame(replay.stateAt(replayIndex));
    render();
    replayTimer = setTimeout(replayTick, Math.max(16, Math.round(REPLAY_STEP_MS / replaySpeed)));
  }

  function replayTogglePlay(): void {
    const replay = getReplay();
    if (!replay) return;
    const seek = takePendingSeek();
    if (seek !== undefined) setReplayIndex(replay, seek);
    if (replayPlaying) {
      replayPlaying = false;
      replayStopTimer();
      render();
      return;
    }
    // 已经放到尾巴了：再按一次当"从头放"，不然按钮点了没反应
    if (replayIndex >= replay.applied) {
      replayIndex = 0;
      setFrame(replay.stateAt(0));
    }
    replayPlaying = true;
    render();
    replayTimer = setTimeout(replayTick, Math.round(REPLAY_STEP_MS / replaySpeed));
  }

  function takePendingSeek(): number | undefined {
    if (seekFrame !== undefined) window.cancelAnimationFrame(seekFrame);
    seekFrame = undefined;
    const target = pendingSeek;
    pendingSeek = undefined;
    replaySeeking = false;
    return target;
  }

  /** 由 main.ts 在页面初始化时绑定一次。 */
  function bindReplaySlider(replayEl: HTMLElement): void {
    /*
     * 复盘进度条。
     *
     * `input` 是拖动过程中连续触发的（跟手），`change` 是松手那一下。
     * 拖动期间把 `replaySeeking` 立起来，render 就不再去改 slider.value——
     * 不然每一帧都会把滑块拽回上一格，手感是"拖不动"。
     */
    replayEl.addEventListener('input', (e) => {
      const el = e.target as HTMLInputElement | null;
      if (!getReplay() || !el || el.dataset.act !== 'rp-seek') return;
      replaySeeking = true;
      replayStopTimer();
      replayPlaying = false;
      pendingSeek = Number(el.value);
      seekFrame ??= window.requestAnimationFrame(() => {
        seekFrame = undefined;
        const target = pendingSeek;
        pendingSeek = undefined;
        if (!signal?.aborted && target !== undefined) replayGoto(target);
      });
    }, { signal });
    const endSeek = (): void => {
      replaySeeking = false;
    };
    replayEl.addEventListener('change', endSeek, { signal });
    replayEl.addEventListener('pointerup', endSeek, { signal });
    replayEl.addEventListener('pointercancel', endSeek, { signal });
  }

  signal?.addEventListener('abort', () => {
    replayStopTimer();
    replayPlaying = false;
    takePendingSeek();
  }, { once: true });

  return {
    get index() { return replayIndex; },
    get playing() { return replayPlaying; },
    get speed() { return replaySpeed; },
    get seeking() { return replaySeeking; },
    bindReplaySlider,
    handleReplayAction,
    replayStepBy,
    replayStopTimer,
    replayTogglePlay,
    resetReplayPlayback,
  };
}
