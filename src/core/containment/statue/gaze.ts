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
 * 实现：`ExpansionHooks.modifyMove` 里把雕像的移动力改成 0（真走不动，
 * `searchMovement` 预算 0 直接空集）；`modifyAttacks` 也把它降为 0（被盯着时不还手）。
 * 单兵 AI 也走同一个 `statueIsWatched`。
 */
import type { GameState, Unit } from '../../types.ts';
import { boardIdOf } from '../../board.ts';
import { sameTeam, visionRadiusOf } from '../../query.ts';
import { terrainBlocksSight } from '../../sight.ts';
import { STATUE } from './data.ts';
import { hasSuperSense } from '../common/abilities/super-sense.ts';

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
    //    镜头里看得见雕像，它就该被注视（2026-12-17 用户）。
    const range = actualVisionOf(s, o);
    if (range <= 0) continue;
    if (Math.abs(unit.x - o.x) + Math.abs(unit.y - o.y) > range) continue;
    // 视线被挡就看不见（除非观察者有「超感知」）
    if (!unitHasSuperSense(s, o) && terrainBlocksSight(s, myBoard, o.x, o.y, unit.x, unit.y)) continue;
    return true;
  }
  return false;
}
