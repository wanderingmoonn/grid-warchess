/**
 * 「凝视」——雕像被别人的视野罩住时，移动力归 0（有人盯着它就不能动）。
 *
 * 判定口径（作者 2026-12-16 定了两次，第二次为准）：
 *   · 是**别人的视野罩住它**，不是它自己看不看得见别人；
 *   · 「非城市」：城市 / 建筑单位不算盯它的眼睛；
 *   · 「非雕像」：雕像之间不互相盯；
 *   · 只看**敌方**（`!sameTeam`）：自己人盯着不算；
 *   · 视野的「罩得住」= 距离 ≤ 那个单位的视野（`visionOf`）；
 *   · 视线遮挡：那个单位到雕像的视线被地形/挡视线单位挡住 → 它看不见雕像、
 *     就不算被注视（除非那个单位有「超感知」——那它无视遮挡）。
 *
 * 实现：`ExpansionHooks.modifyMove` 里把雕像的移动力改成 0（真走不动，
 * `searchMovement` 预算 0 直接空集）；`modifyAttacks` 也把它降为 0（被盯着时不还手）。
 * 单兵 AI 也走同一个 `statueIsWatched`。
 */
import type { GameState, Unit } from '../../types.ts';
import { boardIdOf } from '../../board.ts';
import { distBetweenUnits, sameTeam } from '../../query.ts';
import { terrainBlocksSight } from '../../sight.ts';
import { STATUE } from './data.ts';
import { hasSuperSense } from '../common/abilities/super-sense.ts';

/** 这个单位有没有「超感知」：视野不被遮挡（不看地形高度、不看挡视线的单位） */
function unitHasSuperSense(s: GameState, u: Unit): boolean {
  return hasSuperSense(s, u);
}

/**
 * 雕像是否「被注视」：有没有一个**敌方**的、非城市 / 非雕像的单位，
 * 视野罩得住它（`visionOf(o)` ≥ 距离），并且视线没被挡住。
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
    const range = def.vision ?? 0;
    if (range <= 0) continue;
    if (distBetweenUnits(s, o, unit) > range) continue;
    // 视线被挡就看不见（除非观察者有「超感知」）
    if (!unitHasSuperSense(s, o) && terrainBlocksSight(s, myBoard, o.x, o.y, unit.x, unit.y)) continue;
    return true;
  }
  return false;
}
