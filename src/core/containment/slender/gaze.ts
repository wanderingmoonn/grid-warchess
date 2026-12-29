/**
 * 瘦长鬼影 · 「被谁看到」（2026-12-19）。
 *
 * 口径（作者口径）：**任何敌对单位的视野罩住这只瘦长鬼影** → 鬼影就记住那个单位。
 * 判定完全照雕像的「凝视」（`statue/gaze.ts` 的 `statueIsWatched`）反过来用——
 * 看**别人**能不能罩住它：
 *   · 只看**敌方**（`!sameTeam`）；
 *   · 非建筑（`category === 'building'` 不算「一双眼睛」）；
 *   · 用那个单位**此刻的实际视野**（`visionRadiusOf`：地形/状态/加成全算）；
 *   · 视线没被挡（`terrainBlocksSight`；观察者有「超感知」则无视遮挡）；
 *   · 只同一个图。
 */
import type { GameState, Unit } from '../../types.ts';
import { boardIdOf } from '../../board.ts';
import { sameTeam, visionRadiusOf } from '../../query.ts';
import { terrainBlocksSight } from '../../sight.ts';
import { SLENDER } from './data.ts';
import { hasSuperSense } from '../common/abilities/super-sense.ts';

function actualVisionOf(s: GameState, o: Unit): number {
  const r = visionRadiusOf(s, o);
  return r >= 0 ? r : (s.unitTypes[o.type]?.vision ?? 0);
}

/**
 * 此刻「看到」这只瘦长鬼影的敌对单位列表（按被判定的顺序）。
 * 返回的每个单位满足：敌方、非建筑、同图、实际视野罩得住它、视线没被挡。
 */
export function slenderWatchersOf(s: GameState, unit: Unit): Unit[] {
  const out: Unit[] = [];
  const myBoard = boardIdOf(unit);
  for (const o of s.units) {
    if (o.hp <= 0) continue;
    if (o.id === unit.id) continue;
    if (sameTeam(s, o.owner, unit.owner)) continue;
    if (boardIdOf(o) !== myBoard) continue;
    const def = s.unitTypes[o.type];
    if (!def) continue;
    if (def.category === 'building') continue; // 建筑不算眼睛
    const range = actualVisionOf(s, o);
    if (range <= 0) continue;
    if (Math.abs(unit.x - o.x) + Math.abs(unit.y - o.y) > range) continue;
    if (!hasSuperSense(s, o) && terrainBlocksSight(s, myBoard, o.x, o.y, unit.x, unit.y)) continue;
    out.push(o);
  }
  return out;
}

/** 这只瘦长鬼影此刻有没有被任何敌对单位看到。 */
export function slenderIsSeen(s: GameState, unit: Unit): boolean {
  return slenderWatchersOf(s, unit).length > 0;
}

/** 同图、活着的瘦长鬼影（用来在 hooks 里找） */
export function isSlender(u: Pick<Unit, 'type'> | undefined): boolean {
  return u?.type === SLENDER;
}
