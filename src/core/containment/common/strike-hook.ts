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

/**
 * 核心的**溅射覆盖格**（`heat.ts` 的 `strikeCoverCells`）：以 `hit` 为中心、曼哈顿半径 `radius` 的
 * 菱形格（`line` = 直线溅射时只取那条射线）。渡劫者回合结束那一下"以自己为中心、半径 n 的溅射"
 * 直接复用它，和兵种攻击的溅射画同一张图（2026-12-25 R4 E 步 S5）。
 *
 * 参数和核心一模一样：`g` 是某一张图的 `{w,h}`（不是 GameState），`attacker` 只用到它的 x/y。
 */
let cover: ((g: { w: number; h: number }, a: { x: number; y: number }, hit: { x: number; y: number }, radius: number, line: boolean) => number[]) | null = null;

export function registerContainmentStrikeCover(fn: (g: { w: number; h: number }, a: { x: number; y: number }, hit: { x: number; y: number }, radius: number, line: boolean) => number[]): void {
  cover = fn;
}

/** 没有注入时退化成本地算菱形（和 `strikeCoverCells` 的 d<=radius 落点一致；line 时没法算射线 → 按非直线） */
export function containmentStrikeCover(
  g: { w: number; h: number },
  a: { x: number; y: number },
  hit: { x: number; y: number },
  radius: number,
  line: boolean,
): number[] {
  if (cover) return cover(g, a, hit, radius, line);
  const out: number[] = [hit.y * g.w + hit.x];
  if (radius <= 0) return out;
  const seen = new Set<number>(out);
  for (let ty = hit.y - radius; ty <= hit.y + radius; ty++) {
    for (let tx = hit.x - radius; tx <= hit.x + radius; tx++) {
      if (tx < 0 || ty < 0 || tx >= g.w || ty >= g.h) continue;
      if (Math.abs(tx - hit.x) + Math.abs(ty - hit.y) > radius) continue;
      const i = ty * g.w + tx;
      if (seen.has(i)) continue;
      seen.add(i);
      out.push(i);
    }
  }
  void a; void line;
  return out;
}
