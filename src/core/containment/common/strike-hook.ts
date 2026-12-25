/**
 * 「收容」包 · **零依赖注入口：能不能打到某个目标**（2026-12-25 R4 / E 步加）。
 *
 * 收容包不能 import `rules.ts`（会成环红线），但能力钩子 `canAttackTarget` 需要回答
 * 「这个单位现在打不打得到那个目标」（= 核心 `canStrike`：同图、有武器、射程、层）。
 * 核心 `rules.ts` 加载时把 `canStrike` 注入进来；这里转出去给收容包的规则实现用。
 *
 * 没注入时返回 null（调用方自己决定怎么兜底）。
 */
import type { GameState, Unit } from '../../types.ts';

let reader: ((s: GameState, attacker: Unit, target: Unit, opts?: { ignoreAttackHooks?: boolean }) => boolean) | null = null;

/**
 * 由核心 `rules.ts` 加载时调用一次。
 *
 * `opts.ignoreAttackHooks`：**只看几何**（同图 / 有武器 / 射程 / 层），不跑 `canAttackTarget` 钩子。
 * 为什么需要它：`canStrike` 自己会跑攻击者的 `canAttackTarget` 钩子（「留食」「恐惧」以及
 * 幸运儿自己都挂在这里）——从钩子里再调 `canStrike` 会递归。数「能攻击到的目标」时
 * 必须用几何尺子（和核心 `attackableTargets` 里那句 `canStrike` 的净几何口径一致——
 * 钩子对每个目标的否决由各钩子自己负责）。
 */
export function registerContainmentCanStrike(fn: (s: GameState, attacker: Unit, target: Unit, opts?: { ignoreAttackHooks?: boolean }) => boolean): void {
  reader = fn;
}

/** 这个单位够不够得着那个目标（净几何）；没注入返回 null */
export function containmentCanStrike(s: GameState, attacker: Unit, target: Unit): boolean | null {
  return reader ? reader(s, attacker, target, { ignoreAttackHooks: true }) : null;
}

/**
 * 这个单位从**自己的视野**能看见目标吗（核心 `unitSeesTarget`：无雾恒真；有雾看格子可见 + 是否藏起来）。
 * 和上面的 `canStrike` 同一个来源、同一把尺子。
 */
let seer: ((s: GameState, viewer: Unit, target: Unit) => boolean) | null = null;

export function registerContainmentSeesTarget(fn: (s: GameState, viewer: Unit, target: Unit) => boolean): void {
  seer = fn;
}

export function containmentSeesTarget(s: GameState, viewer: Unit, target: Unit): boolean | null {
  return seer ? seer(s, viewer, target) : null;
}
