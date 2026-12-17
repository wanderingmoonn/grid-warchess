/**
 * 不灭孽蜥 · 单兵 AI（L4，2026-12-17；2026-12-17 晚补"没看见人也要去找人"）。
 *
 * 口径（作者 15:42 / 15:50）：
 *   1. 攻击**视野内对自己累计造成伤害最多**的单位（累计账，存 `custom['lizard:dmgTaken']`）；
 *   2. 视野内没有这种单位 → 攻击**最近**的（视野内）；
 *   3. 视野内**一个能打的单位都没有** → **随机移动**（在可走落点里随机挑一格走一步）。
 *      为什么补这条：孽蜥的视野只有 2 格、移动 2，开局时常常视野里一个人都没有——
 *      只按前两条，它就永远站在原地挨打（玩家实测：生成后不动，被围殴到死）。
 *      ⚠️ 作者 2026-12-17 明确：**不许"透视"视野外的东西**（不能挑最近的敌人追）——
 *      看不到就不知道人在哪，随机晃；随机数**从种子取**（`c.api.hashPick`，
 *      不推进 seed、回放一致），不能 Math.random。
 *   4. 不分敌我（有友伤）；有移动力就"走 + 够得着就顺手打"。
 */
import type { Action, Unit } from '../../types.ts';
import type { UnitAiCtx, UnitAiProfile, UnitAiResult } from '../../expansions.ts';
import { boardIdOf } from '../../board.ts';
import { adaptOf } from './adapt.ts';

const dist = (a: { x: number; y: number }, b: { x: number; y: number }): number =>
  Math.abs(a.x - b.x) + Math.abs(a.y - b.y);

/** 累计伤害账 */
export const DMG_TAKEN_KEY = 'lizard:dmgTaken';
export function dmgTakenOf(u: Unit): Record<string, number> {
  const r = (u.custom as Record<string, unknown> | undefined)?.[DMG_TAKEN_KEY];
  return (r && typeof r === 'object' ? r : {}) as Record<string, number>;
}
export function addDmgTaken(u: Unit, attackerId: string, n: number): void {
  if (n <= 0) return;
  const cur = dmgTakenOf(u);
  u.custom = { ...(u.custom ?? {}), [DMG_TAKEN_KEY]: { ...cur, [attackerId]: (cur[attackerId] ?? 0) + n } };
}

/** 视野内可攻击的目标：非自己、活着、同图、距自己 ≤ 视野（不分敌我，不含建筑）。 */
function targetsInVision(c: UnitAiCtx): Unit[] {
  const s = c.state;
  const range = c.def.vision ?? 0;
  const myBoard = boardIdOf(c.unit);
  return s.units.filter(
    (f) =>
      f.id !== c.unit.id &&
      f.hp > 0 &&
      boardIdOf(f) === myBoard &&
      s.unitTypes[f.type]?.category !== 'building' &&
      dist(f, c.unit) <= range,
  );
}

/**
 * 视野里没人时：**随机移动**——在可走落点里随机挑一格（用种子的 hashPick，确定性、回放一致）。
 * ⚠️ 不许挑"最近的敌人"：那等于隔墙透视（作者 2026-12-17）。
 */
function randomStep(c: UnitAiCtx): { x: number; y: number } | null {
  const spots = steps(c).filter((p) => p.d > 0);
  if (spots.length === 0) return null;
  // salt 用单位 id 的字符和 + 回合：同一回合同一只孽蜥结果固定，不同孽蜥/不同回合各不相同
  let idSum = 0;
  for (let i = 0; i < c.unit.id.length; i += 1) idSum += c.unit.id.charCodeAt(i);
  const pick = spots[c.api.hashPick(c.state, c.unit.x * 97 + c.unit.y * 61 + idSum, spots.length)] ?? spots[0]!;
  return { x: pick.x, y: pick.y };
}

/** 这一回合能走到的落点（含步数，走 adapt 后的移动力） */
function steps(c: UnitAiCtx): Array<{ x: number; y: number; d: number }> {
  const move = (c.def.move ?? 0) + adaptOf(c.unit).movePlus;
  if (move <= 0) return [];
  const start = { x: c.unit.x, y: c.unit.y, d: 0 };
  const seen = new Map<string, { x: number; y: number; d: number }>([[`${start.x},${start.y}`, start]]);
  let frontier = [start];
  for (let i = 0; i < move; i += 1) {
    const next: typeof frontier = [];
    for (const p of frontier) {
      for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]] as const) {
        const x = p.x + dx;
        const y = p.y + dy;
        const key = `${x},${y}`;
        if (seen.has(key)) continue;
        if (!c.api.canStandAt(c.state, boardIdOf(c.unit), x, y, c.unit.type)) continue;
        const node = { x, y, d: p.d + 1 };
        seen.set(key, node);
        next.push(node);
      }
    }
    frontier = next;
  }
  return [...seen.values()];
}

export const LIZARD_AI: UnitAiProfile = {
  id: 'lizard-stalk',
  handler: (c: UnitAiCtx): UnitAiResult => {
    const me = c.unit;
    const range = (c.def.range ?? 1) + adaptOf(me).rangePlus;
    const targets = targetsInVision(c);

    /** 朝某个目标走一步（够不着）/ 贴脸就打 */
    const approach = (target: Unit, label: string): UnitAiResult => {
      const d = dist(target, me);
      if (d <= range) {
        return { claim: { actions: [{ type: 'ATTACK', unitId: me.id, targetId: target.id } as Action], reason: label } };
      }
      const spots = steps(c).filter((p) => p.d > 0);
      if (spots.length > 0) {
        const best = spots
          .map((sp) => ({ sp, d: dist(target, sp) }))
          .sort((a, b) => a.d - b.d || a.sp.d - b.sp.d || a.sp.y - b.sp.y || a.sp.x - b.sp.x)[0]!;
        if (best.d < d) {
          const acts: Action[] = [{ type: 'MOVE', unitId: me.id, x: best.sp.x, y: best.sp.y } as Action];
          if (best.d <= range) acts.push({ type: 'ATTACK', unitId: me.id, targetId: target.id } as Action);
          return { claim: { actions: acts, reason: `${label}：朝 ${target.type} 走` } };
        }
      }
      return { claim: { actions: [], reason: `${label}：走不到` } };
    };

    if (targets.length > 0) {
      // ① 视野内对自己累计造成伤害最多的
      const dmg = dmgTakenOf(me);
      const withDmg = targets.filter((t) => (dmg[t.id] ?? 0) > 0);
      let target: Unit;
      if (withDmg.length > 0) {
        target = [...withDmg].sort((a, b) => (dmg[b.id] ?? 0) - (dmg[a.id] ?? 0) || dist(a, me) - dist(b, me) || a.y - b.y || a.x - b.x)[0]!;
      } else {
        // ② 没有 → 最近的
        target = [...targets].sort((a, b) => dist(a, me) - dist(b, me) || a.y - b.y || a.x - b.x)[0]!;
      }
      const d = dist(target, me);
      if (d <= range) {
        return { claim: { actions: [{ type: 'ATTACK', unitId: me.id, targetId: target.id } as Action], reason: `不灭孽蜥：打 ${target.type}${withDmg.length ? '（伤害最多）' : '（最近）'}` } };
      }
      return approach(target, '不灭孽蜥');
    }

    // ③ 视野里一个人都没有 → 随机移动（从种子的 hashPick 取随机；不透视视野外）
    const spot = randomStep(c);
    if (!spot) return { claim: { actions: [], reason: '不灭孽蜥：视野里没有目标' } };
    return {
      claim: {
        actions: [{ type: 'MOVE', unitId: me.id, x: spot.x, y: spot.y } as Action],
        reason: '不灭孽蜥：视野里没有目标，随机移动',
      },
    };
  },
};
