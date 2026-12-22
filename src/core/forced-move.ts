/**
 * 「让单位自己走一段路」的通用入口（2026-12-22，用户按 B 方案定的）。
 *
 * 为什么需要它：海鳗「恐惧光环」要让单位**自己逃**、勾魂使「勾魂」要让单位
 * **自己被拉走**——都是「单位自己走了几步」，不是「被瞬间挪走」。
 * 以前两处都是直接 `u.x = ...; u.y = ...`（瞬移）：不经过路、不触发 `onUnitStep`
 * （螺旋路 +1 / 计数、收割者走过留池……）、不看地形与占位，也不走 `askDisplaceGate`。
 *
 * 这个函数只做一件事：**沿调用方给的路，把单位一格一格挪过去**，把引擎里
 * 「真的走了一步」该发生的事都发生掉——
 *   1. 每步检查下一格还站得下（`canStand`，rules 注入 `canStandAt`）；
 *   2. 把 `unit.x/y` 挪到这一格，并调扩展的 `onUnitStep`（和玩家 `MOVE` 同一套）；
 *   3. 每走一格都调 `askDisplaceGate`（`to = 这一格`）——被否决就停在这一格；
 *   4. 走完调 `notifyDisplaced`（给孽蜥「空间适应」这类「被挪过」的对策）。
 *
 * 不做什么：
 *   · 不动 `moved / acted / attacksLeft`——谁调谁自己决定（恐惧光环不影响移动以外的
 *     行动，勾魂使只动「没动过」的单位）；
 *   · 不走 `doMove` 里「进废墟接管 / 踩雷 / 反应射击 / 捡东西」那整套——那是玩家
 *     主动走子的事，不是「被吓跑/被勾走」；
 *   · **没有寻路**——调用方自己算路径（`reachableTilesOf` / `searchMovement`）。
 */
import { boardIdOf } from './board.ts';
import { askDisplaceGate, notifyDisplaced } from './containment/common/displace-hook.ts';
import { askMindGate, notifyMindApplied } from './containment/common/mind-hook.ts';
import { activeExpansions } from './expansions.ts';
import type { AbilityApi } from './ability-hooks.ts';
import type { GameState, Unit } from './types.ts';

export interface ForcedWalkStep {
  x: number;
  y: number;
}

export interface ForcedWalkCtx {
  state: GameState;
  unit: Unit;
  /** 要走的格子，**包含起点**（和 `movePath` 同形状：path[0] 是现在站的格） */
  path: ForcedWalkStep[];
  /** 是哪条能力在让单位走（进 `onUnitStep` / 位移裁决的 `sourceAbility`） */
  sourceAbility?: string;
  /** 谁来驱动（进位移裁决的 `source`） */
  source?: Unit;
  /** 逐格「还站得下吗」（rules 注入 `canStandAt`）；不传就默认放行（调用方应先自己筛过路径） */
  canStand?: (x: number, y: number) => boolean;
  /** `onUnitStep` 钩子用的 api（rules 注入给 `abilityApi`） */
  api?: AbilityApi;
  /** 走完一格之后的通知（rules 注入：动态层刷新等） */
  onMoved?: () => void;
  /**
   * 这是不是「心智扭曲」的一次移动（2026-12-22 用户定）：
   * 恐惧光环 / 勾魂 是（源头不是单位自己）；其它（比如物理推走）不是。
   * 为 true 时：开头过 `askMindGate`（心灵坚壁），并在动作上下文里记下源头。
   */
  mind?: boolean;
}

/**
 * 把 `unit` 沿 `path` 逐格走过去。返回实际走了几格。
 *
 * 每走一格前都会问一遍「位移裁决」：`askDisplaceGate({ target: unit, sourceAbility, to })`
 * 返回 `true` 就停在这一格（前面已走的算走了），不再往前走。
 */
export function forcedWalk(ctx: ForcedWalkCtx): number {
  const { state: s, unit, path, sourceAbility, source } = ctx;
  if (path.length <= 1) return 0;
  // 心智扭曲（2026-12-22）：先问目标的「心灵坚壁」（diffMind）；被否决就不走
  if (ctx.mind === true && askMindGate({ state: s, target: unit, source, sourceAbility }) === true) return 0;
  // 动作上下文：源头不是单位自己 → 记下（供 isMindTwisted 与后续钩子查看）
  if (ctx.mind === true && source && source.id !== unit.id) {
    s.actCtx = { ...(s.actCtx ?? {}), actorUnitId: unit.id, originUnitId: source.id, originAbility: sourceAbility };
  }
  let walked = 0;
  let last = path[0]!;
  for (let i = 0; i + 1 < path.length; i += 1) {
    const from = path[i]!;
    const to = path[i + 1]!;
    if (ctx.canStand && !ctx.canStand(to.x, to.y)) break;
    const toPos = { board: boardIdOf(unit), x: to.x, y: to.y };
    // 强制位移前裁决（每一格问一次）：被否决 → 留在这一格
    if (askDisplaceGate({ state: s, target: unit, source, sourceAbility, to: toPos }) === true) break;
    unit.x = to.x;
    unit.y = to.y;
    for (const e of activeExpansions(s)) {
      e.hooks.onUnitStep?.({
        state: s,
        unit,
        fromX: from.x,
        fromY: from.y,
        toX: to.x,
        toY: to.y,
        api: ctx.api as AbilityApi,
      });
    }
    walked += 1;
    last = to;
    if (ctx.onMoved) ctx.onMoved();
    if (!s.units.includes(unit) || unit.hp <= 0) break; // 被钩子弄死了就停
  }
  if (walked > 0) {
    notifyDisplaced({
      state: s,
      target: unit,
      source,
      sourceAbility,
      to: { board: boardIdOf(unit), x: last.x, y: last.y },
    });
    // 2026-12-22：心智扭曲真的生效了（没被心灵坚壁挡下）→ 通知目标（心灵坚壁翻倍）
    if (ctx.mind === true) notifyMindApplied({ state: s, target: unit, source, sourceAbility });
  }
  return walked;
}
