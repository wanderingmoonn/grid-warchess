/** 战役矿区走位。沿用双方视野内的单位，不查询迷雾背后的守军。 */
import { canWorkMine, coversTile, mineOccupant, sameTeam } from './rules.ts';
import { mineGold } from './campaign-mines.ts';
import type { GameState, Unit } from './types.ts';

/** 给能直接进矿的走法加分。远处每矿只引导一名就近的战斗单位，避免全军挤向同一翼。 */
export function mineMoveScore(s: GameState, u: Unit, x: number, y: number): number {
  if (!s.mineSites || !canWorkMine(s, u)) return 0;
  const moved = { ...u, x, y };
  const reward = mineGold(s.config);
  let approach = 0, leave = 0;
  for (const site of s.mineSites) {
    const here = coversTile(s, u, site.x, site.y);
    if (coversTile(s, moved, site.x, site.y)) return here ? 0 : reward * 4;
    if (here) {
      leave = reward * 3;
      continue;
    }
    if (s.unitTypes[u.type]?.category !== 'combat' || sameTeam(s, mineOccupant(s, site)?.owner ?? null, u.owner)) continue;
    const distance = (p: {x:number; y:number}) => Math.abs(p.x - site.x) + Math.abs(p.y - site.y);
    const from = distance(u), gain = from - distance(moved);
    if (gain <= 0 || from > 7) continue;
    const nearer = s.units.some(v => v.owner === u.owner && v.id !== u.id &&
      s.unitTypes[v.type]?.category === 'combat' && canWorkMine(s, v) &&
      (distance(v) < from || (distance(v) === from && v.id < u.id)));
    if (!nearer) approach = Math.max(approach, gain * 10);
  }
  return approach - leave;
}
