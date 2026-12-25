/**
 * 战斗打击感微反馈（Game Juice）：微顿帧（Hit-Stop）+ 轻镜头震动 + 冲击边缘微闪。
 *
 * 设计约束：
 * - 严格尊重 `uiMotionAllowed`（用户选「减少动效」或系统 prefers-reduced-motion 时完全静默）；
 * - 严格按 `impactMs` 对齐战斗动画命中帧触发；
 * - 仅操作轻量 transform 动画与 CSS class，绝不触碰布局尺寸或阻塞交互；
 * - jsdom / 无 WAAPI 环境安全降级。
 */

export type JuiceSeverity = 'light' | 'heavy' | 'kill' | 'siege';

export interface CombatJuiceOpts {
  impactMs?: number;
  severity: JuiceSeverity;
  motionAllowed: boolean;
  aiFast?: boolean;
}

const activeTimers = new WeakMap<HTMLElement, number[]>();

function clearTimers(el: HTMLElement): void {
  const list = activeTimers.get(el);
  if (!list) return;
  for (const id of list) window.clearTimeout(id);
  activeTimers.delete(el);
}

function trackTimer(el: HTMLElement, id: number): void {
  const list = activeTimers.get(el) ?? [];
  list.push(id);
  activeTimers.set(el, list);
}

/** 根据战斗结果判定打击烈度档位（纯函数，可直接单测）。 */
export function classifyJuiceSeverity(opts: {
  damage: number;
  targetBeforeHp: number;
  fatal: boolean;
  cityHit: boolean;
  cityBroken: boolean;
}): JuiceSeverity {
  if (opts.cityBroken) return 'siege';
  if (opts.fatal) return 'kill';
  const ratio = opts.targetBeforeHp > 0 ? opts.damage / opts.targetBeforeHp : 0;
  if (opts.damage >= 12 || ratio >= 0.45 || (opts.cityHit && opts.damage >= 8)) return 'heavy';
  return 'light';
}

/**
 * 在命中帧触发轻量微顿帧与镜头震动。
 * - `light`: 无震动（保持高频小规模交火清爽不晕）；
 * - `heavy`: 2.5px / 145ms 轻震 + 40ms 微顿；
 * - `kill`:  4.2px / 195ms 震动 + 55ms 微顿 + 边缘绯红微闪；
 * - `siege`: 6.2px / 260ms 破城重震 + 65ms 微顿 + 破城金红微闪。
 */
export function triggerCombatJuice(
  boardEl: HTMLElement | null,
  wrapEl: HTMLElement | null,
  opts: CombatJuiceOpts,
): void {
  if (!boardEl || !opts.motionAllowed || opts.severity === 'light') return;
  if (typeof window === 'undefined' || !boardEl.isConnected) return;

  const scale = opts.aiFast ? 0.6 : 1;
  const amp =
    (opts.severity === 'siege' ? 6.2 : opts.severity === 'kill' ? 4.2 : 2.5) * scale;
  const dur =
    opts.severity === 'siege' ? 260 : opts.severity === 'kill' ? 195 : 145;
  const hitstopMs =
    opts.aiFast ? 0 : opts.severity === 'siege' ? 65 : opts.severity === 'kill' ? 52 : 38;
  const delayMs = Math.max(0, Math.min(900, Math.round(opts.impactMs ?? 90)));

  clearTimers(boardEl);

  const fire = () => {
    if (!boardEl.isConnected) return;

    // 1. 轻镜头震动（用 Web Animations API 避免覆盖静态 transform）
    if (typeof boardEl.animate === 'function') {
      const a1 = amp;
      const a2 = amp * 0.68;
      const a3 = amp * 0.32;
      try {
        boardEl.animate(
          [
            { transform: 'translate3d(0, 0, 0)' },
            { transform: `translate3d(${(-a1).toFixed(1)}px, ${(a1 * 0.55).toFixed(1)}px, 0)` },
            { transform: `translate3d(${(a2).toFixed(1)}px, ${(-a2 * 0.6).toFixed(1)}px, 0)` },
            { transform: `translate3d(${(-a3).toFixed(1)}px, ${(a3 * 0.45).toFixed(1)}px, 0)` },
            { transform: 'translate3d(0, 0, 0)' },
          ],
          { duration: dur, easing: 'cubic-bezier(0.22, 1, 0.36, 1)' },
        );
      } catch {
        // ignore in restricted environments
      }
    }

    // 2. 微顿帧 + 冲击微闪（仅击杀/破城/重击）
    if (wrapEl && wrapEl.isConnected) {
      const cls =
        opts.severity === 'siege'
          ? 'juice-flash-siege'
          : opts.severity === 'kill'
            ? 'juice-flash-kill'
            : 'juice-flash-heavy';
      wrapEl.classList.remove('juice-flash-heavy', 'juice-flash-kill', 'juice-flash-siege');
      wrapEl.classList.add(cls);
      const tClearFlash = window.setTimeout(() => {
        wrapEl.classList.remove(cls);
      }, dur + 40);
      trackTimer(boardEl, tClearFlash);
    }

    if (hitstopMs > 0) {
      boardEl.classList.add('is-hitstop');
      const tResume = window.setTimeout(() => {
        boardEl.classList.remove('is-hitstop');
      }, hitstopMs);
      trackTimer(boardEl, tResume);
    }
  };

  if (delayMs <= 10) {
    fire();
  } else {
    const id = window.setTimeout(fire, delayMs);
    trackTimer(boardEl, id);
  }
}
