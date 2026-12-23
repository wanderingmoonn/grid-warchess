/**
 * 「凝视」——雕像被别人的视野罩住时，移动力归 0（有人盯着它就不能动）。
 *
 * 判定口径（作者 2026-12-16 定了两次，第二次为准；2026-12-17 修正为"实际视野"）：
 *   · 是**别人的视野罩住它**，不是它自己看不看得见别人；
 *   · 「非城市」：城市 / 建筑单位不算盯它的眼睛；
 *   · 「非雕像」：雕像之间不互相盯；
 *   · 只看**敌方**（`!sameTeam`）：自己人盯着不算；
 *   · 视野的「罩得住」= 那个单位**此刻的实际视野**（`visionOf`）罩得住它——
 *     不是兵种表上的原始数字。地形（站高地看得远）、驻军（塔上哨位）、
 *     状态/丹药（明目）、扩展加成（修正视野的钩子）都算进去，和玩家镜头里
 *     真正能看到的范围是**同一个口径**；
 *   · 视线遮挡：那个单位到雕像的视线被地形/挡视线单位挡住 → 它看不见雕像、
 *     就不算被注视（除非那个单位有「超感知」——那它无视遮挡）。
 *
 * 实现：能力 `statue-gaze` 的 `onTurnStart` 在雕像自己回合开始时调本函数——
 * 被看着就把 `moved` / `acted` 直接置真（这回合已经动过、已经打过），
 * 不再把移动力、攻击次数归零。单兵 AI 也走同一个 `statueIsWatched`。
 */
import type { GameState, Unit } from '../../types.ts';
import { boardIdOf } from '../../board.ts';
import { sameTeam, visionRadiusOf } from '../../query.ts';
import { terrainBlocksSight } from '../../sight.ts';
import { STATUE } from './data.ts';
import { hasSuperSense } from '../common/abilities/super-sense.ts';
import { mindPullAllowedFor } from '../common/mind-pull.ts';
import type { PlayerId } from '../../types.ts';

/**
 * 观察者此刻的**实际视野**：优先用 `rules.visionOf` 注入的那份（地形/驻军/状态/扩展
 * 钩子全算，和玩家镜头同一口径）；万一还没注入（独立脚本早期）就退回兵种表原值。
 * 不直接 import `rules.ts`——收容包不许 import 上层（见 `src/core/containment/README.md`）。
 */
function actualVisionOf(s: GameState, o: Unit): number {
  const r = visionRadiusOf(s, o);
  return r >= 0 ? r : (s.unitTypes[o.type]?.vision ?? 0);
}

/** 这个单位有没有「超感知」：视野不被遮挡（不看地形高度、不看挡视线的单位） */
function unitHasSuperSense(s: GameState, u: Unit): boolean {
  return hasSuperSense(s, u);
}

/**
 * 雕像是否「被注视」：有没有一个**敌方**的、非城市 / 非雕像的单位，
 * 此刻的**实际视野**罩得住它（`visionOf(o)` ≥ 距离），并且视线没被挡住。
 */
export function statueIsWatched(s: GameState, unit: Unit): boolean {
  return statueWatcherOf(s, unit) !== undefined;
}

/**
 * 看着这尊雕像的那个**观察者单位**（没有就返回 undefined）。
 *
 * 「被凝视」是心智扭曲，源头 = 这个观察者（`statue-gaze` 能力 30）。
 * 如果同时有更深的扭曲（恐惧 45 等）想操纵雕像，那「被凝视」就失效。
 */
export function statueWatcherOf(s: GameState, unit: Unit): Unit | undefined {
  const myBoard = boardIdOf(unit);
  for (const o of s.units) {
    if (o.hp <= 0) continue;
    if (o.id === unit.id) continue;
    if (sameTeam(s, o.owner, unit.owner)) continue;
    if (boardIdOf(o) !== myBoard) continue;
    if (o.type === STATUE) continue; // 同类不算
    const def = s.unitTypes[o.type];
    if (!def) continue;
    if (def.category === 'building') continue; // 城市/建筑不算
    // ⚠️ 用**实际视野**（visionRadiusOf → rules.visionOf：地形/驻军/状态/扩展钩子全算），
    //    不是 def.vision：高地上的兵、塔上的哨位、吃了明目丹的兵视野都比兵种表大，
    //    镜头里看得见雕像，它就该被凝视。
    const range = actualVisionOf(s, o);
    if (range <= 0) continue;
    if (Math.abs(unit.x - o.x) + Math.abs(unit.y - o.y) > range) continue;
    // 视线被挡就看不见（除非观察者有「超感知」）
    if (!unitHasSuperSense(s, o) && terrainBlocksSight(s, myBoard, o.x, o.y, unit.x, unit.y)) continue;
    return o;
  }
  return undefined;
}

/** 「被凝视」的信息深度（定：30） */
export const STATUE_GAZE_DEPTH = 30;

/**
 * 「被凝视」这一拍想操纵的单位（供心智竞争裁决用）：
 * 当前行动方里、被敌方单位看着的雕像（深度 30）。
 */
export function statueGazeTargetsOf(s: GameState, player: PlayerId): Array<{ unitId: string; depth: number }> {
  const out: Array<{ unitId: string; depth: number }> = [];
  for (const u of s.units) {
    if (u.hp <= 0 || u.owner !== player) continue;
    if (u.type !== STATUE) continue;
    if (statueWatcherOf(s, u) === undefined) continue;
    out.push({ unitId: u.id, depth: STATUE_GAZE_DEPTH });
  }
  return out;
}

/**
 * 「被凝视」的回合一拍结算（挂 `CONTAINMENT.hooks.onTurnStart`，**与恐惧/勾魂/面具竞争同一拍**）：
 * 对当前行动方里每一尊**被敌方看着**的雕像：
 *   · 我（被凝视，深度 30）是这一拍该单位被争抢的最大深度之一 → 生效：
 *     `moved/acted = true`，`countersLeft = 0`（这回合不能动、不能攻击、不能反击）；
 *   · 有更深的扭曲（如恐惧光环 45）在抢它 → 被凝视失效（不动它，让更深的去操作）。
 *
 * 为什么不在能力 `onTurnStart`（TURN_START.self）里做：那里比 `e.hooks.onTurnStart`
 * （恐惧光环等）更早跑——得一起进「心智竞争」那一拍才比得了深度。
 */
export function settleStatueGazeOnTurnStart(s: GameState, player: PlayerId): number {
  let watched = 0;
  for (const u of s.units) {
    if (u.hp <= 0 || u.owner !== player) continue;
    if (u.type !== STATUE) continue;
    if (statueWatcherOf(s, u) === undefined) continue;
    /* 心智竞争裁决：被凝视（30）若输给更深的扭曲（恐惧 45 等）就失效 */
    if (!mindPullAllowedFor(s, player, u, STATUE_GAZE_DEPTH)) continue;
    u.moved = true;
    u.acted = true;
    u.countersLeft = 0;
    watched += 1;
  }
  return watched;
}
