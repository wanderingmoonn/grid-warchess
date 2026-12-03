/**
 * 轨道空降 —— 从空间站直接落到下方那颗星球的一格。
 *
 * ── 它是什么 ──────────────────────────────────────────────
 *
 * 一个**选点技能**，但和别的选点技能有两处不同：
 *
 *   1. **落点不在施法者那张图**。人在站上（5×5 的小棋盘），要选的是
 *      "脚下那颗星球表面"。所以 `targetCells` 返回 `{ board, cells }`
 *      指定选点图，界面切过去再让玩家点。
 *   2. **落点是"全队看得见的格"**，不是施法者自己的视野。配合空间站的
 *      「轨道观测」（能在轨道上点亮一片），这条能力才有纵深——想空降得远，
 *      就得先把那里点亮。这是用户 2026-12-03 定的口径。
 *
 * ── 不能落的四种格 ────────────────────────────────────────
 *
 *   · 有雾（看不见）——"看不见的地方不能空降"是这条技能唯一的射程限制
 *   · 城市格——落进城里等于"空降占城"，那是另一种技能
 *   · 站不住的格——按"能站的格子"筛（水面自然排除）
 *   · 已经被占的格——不做"挤到旁边"，挤开等于免费推走敌人
 *
 * ── 落地之后 ──────────────────────────────────────────────
 *
 * 用户明确："落地能打也能移动"。所以**不清 `moved` / `acted`**——注意这和
 * `transit.ts` 里"投送落地当回合罚站"是两条路，别抄错那一边。
 */

import type { BoardId, GameState, PlayerId, SkillDef, Unit } from '../types.ts';
import { boardIdOf, boardOf } from '../board.ts';
import { idxOn, tileAtOn } from '../query.ts';
import type { AbilityApi } from '../ability-hooks.ts';
import { registerSkillEffect, registerSkillTargetCells, type SkillCtx } from '../skill-hooks.ts';
import { stationSurfaceBoard } from './station.ts';

export const ORBITAL_DROP_EFFECT = 'orbital-drop';

/**
 * 玩家能点哪些格。
 *
 * **和效果里的判定必须完全一致**，否则就是那套人见人烦的老毛病：
 * 高亮成能点、点下去回一句"这里不行"。所以两边都走同一个 `dropError`。
 */
function targetCells(
  c: { state: GameState; board: BoardId; self: Unit; skill: unknown },
  api: Pick<AbilityApi, 'canStandAt'>,
) {
  const board = stationSurfaceBoard(c.state, c.self);
  if (!board) return { cells: [] };
  const b = boardOf(c.state, board);
  const seen = visibleSetOn(c.state, c.self.owner, board);
  const cells: Array<{ x: number; y: number }> = [];
  for (let y = 0; y < b.h; y += 1) {
    for (let x = 0; x < b.w; x += 1) {
      if (dropError(c.state, c.self, board, x, y, seen, api) !== null) continue;
      cells.push({ x, y });
    }
  }
  /*
   * 交具体格子而不是留空：留空是"整张图都能点"的口径（轨道观测那种），
   * 而空降的合法格是筛出来的——把列表交出去，界面才能如实高亮。
   */
  return { board, cells };
}

/**
 * 这一格能不能空降（`null` = 能，否则是拒绝的理由）。
 *
 * 界面和效果共用它，所以理由也只写一份——玩家点下去看到的那句话，
 * 和"为什么这一格没高亮"是同一句。
 */
function dropError(
  s: GameState,
  unit: Unit,
  board: BoardId,
  x: number,
  y: number,
  seen: ReadonlySet<number>,
  api: Pick<AbilityApi, 'canStandAt'>,
): string | null {
  const tile = tileAtOn(s, board, x, y);
  if (!tile) return '那一格在这张图外面';
  if (tile.cityId) return '不能空降进城市';
  if (!seen.has(idxOn(s, board, x, y))) return '那一片还看不见，先开视野';
  if (occupiedOn(s, board, x, y)) return '那一格已经有人了';
  if (!api.canStandAt(s, board, x, y, unit.type)) return '那一格站不住（水面或地形不允许）';
  return null;
}

/** 那一格有没有单位站着（按图判：不比的图同坐标是两回事） */
function occupiedOn(s: GameState, board: BoardId, x: number, y: number): boolean {
  return (s.units ?? []).some((u) => boardIdOf(u) === board && u.hp > 0 && u.x === x && u.y === y);
}

/**
 * 这一方在某张图上看得见的格号集合。
 *
 * 用 `visibleTilesOn`（规则层那个"算视野"的入口）——界面高亮和 AI 走的
 * 是同一份口径，自己另算一套迟早对不上。
 *
 * **不 import `fog.ts`**：那个文件依赖 `expansions.ts`，而扩展表又要 import
 * 本模块所属的太空包，会绕成循环（2026-12-03 踩过，报
 * `Cannot access 'EXPANSIONS' before initialization`）。
 */
function visibleSetOn(s: GameState, owner: PlayerId, board: BoardId): ReadonlySet<number> {
  if (!visibleQuery) throw new Error('轨道空降: 可见性查询还没注入（见 installOrbitalDrop）');
  return visibleQuery(s, owner, board);
}

/** 由 `rules.ts` 注入，见 `installOrbitalDrop` 的说明 */
let visibleQuery: ((s: GameState, owner: PlayerId, board: BoardId) => Set<number>) | null = null;

function effect(c: SkillCtx): void {
  const self = c.self;
  const fail = (reason: string): void => {
    c.result.ok = false;
    c.result.reason = reason;
  };
  const t = c.target;
  if (!t) return fail('要选一格');

  const board = c.targetBoard ?? stationSurfaceBoard(c.state, self);
  if (!board) return fail('这座站不在任何星球的轨道上');
  // 选到站自己那张图上：那不是"空降"，是把人挪一格
  if (board === boardIdOf(self)) return fail('要选下方那颗星球，不是站自己');

  const reason = dropError(
    c.state,
    self,
    board,
    t.x,
    t.y,
    visibleSetOn(c.state, self.owner, board),
    c.api as Pick<AbilityApi, 'canStandAt'>,
  );
  if (reason) return fail(reason);

  /*
   * 落地：改 `board` / `x` / `y` 三个字段就够了——跨图"挪人"就是这么做的
   * （见 `transit.ts` 的 `landCargoOn`）。**不碰 `moved` / `acted`**，
   * 因为用户定的是"落地能打也能移动"。
   */
  self.board = board;
  self.x = t.x;
  self.y = t.y;

  c.result.log =
    `「${c.state.unitTypes[self.type]?.name ?? self.type}」轨道空降到 ` +
    `${c.state.boards?.[board]?.name ?? '下方星球'}（${t.x},${t.y}）`;
}

/**
 * 轨道空降技能定义。
 *
 * `cooldown: 2` = 用完之后要等**两个自己的回合**（用户定的）。
 * "当回合不能再放"由技能引擎的"这回合已经放过"挡着，不用在这里重复。
 */
export const ORBITAL_DROP_SKILL: SkillDef = {
  id: ORBITAL_DROP_EFFECT,
  name: '轨道空降',
  summary:
    '从空间站直接落到下方星球的一格：<b>只能落在全队看得见、站得住、没有人的空地</b>，' +
    '不能落城市。落地后当回合就能打、能走。用完之后要等两个自己的回合。',
  effect: ORBITAL_DROP_EFFECT,
  cooldown: 2,
  targeting: 'point',
};

/**
 * 把空降的"选点"和"效果"注册进技能表。
 *
 * **为什么不在模块顶层注册**：本文件 import 了 `rules.ts`（要 `visibleTilesOn`），
 * 而 `rules.ts` 间接依赖 `expansions.ts`，`expansions.ts` 又 import 太空包——
 * 形成了一个环。模块顶层的 `registerXxx` 会在环还没走完时执行，
 * 于是报 `Cannot access 'EXPANSIONS' before initialization`（2026-12-03 踩过）。
 *
 * 把这个调用挪到 `space-age.ts` 组装扩展的地方（那时环已经走完），就绕开了。
 * 它是幂等的：重复调用只会覆盖同 key 的注册。
 */
export function installOrbitalDrop(deps: {
  visibleTilesOn: (s: GameState, owner: PlayerId, board: BoardId) => Set<number>;
}): void {
  visibleQuery = deps.visibleTilesOn;
  registerSkillTargetCells(ORBITAL_DROP_EFFECT, targetCells);
  registerSkillEffect(ORBITAL_DROP_EFFECT, effect);
}
