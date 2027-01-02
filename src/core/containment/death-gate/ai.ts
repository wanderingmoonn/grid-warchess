/**
 * 黑色人影的单兵 AI。
 *
 * 行为（按作者口径）：
 *   1. **背包有心脏** → 走回死境中央 3×3（巢穴），走到后就地放下心脏（变成地面掉落物），
 *      不攻击（放下后由「死境之门」席位的 turn 末结算成新黑色人影）；
 *   2. **没有心脏**：
 *      · 在死境里（不在门旁边）→ 走到最近的生门**相邻格**（到了 `onUnitStep` 自动传回地球）；
 *      · 在地球上 → 去捕猎：挑一个**不带「心脏缺失」**的**非本席**敌人，
 *        够得着就打，够不着就朝它走（先走一步再打）。
 *   · **不主动攻击带「心脏缺失」状态的单位**（候选过滤）。
 *   · 隐形：没出手时（`!acted`）看不见——由能力 `hidden` 钩子管。
 *
 * 全程走 `claim` 接管：这个兵的回合由扩展排优先级，总指挥不插手。
 */
import type { Action, Unit } from '../../types.ts';
import type { UnitAiCtx, UnitAiProfile, UnitAiResult } from '../../expansions.ts';
import { boardIdOf } from '../../board.ts';
import { itemsOf } from '../../items.ts';
import {
  DEATH_GATE_SEAT,
  DEATH_REALM_BOARD,
  HEART_ITEM,
  HEART_MISSING_STATUS,
} from './data.ts';
import { inNest, nestCenterOf } from './board.ts';
import { spawnDoorsOf, teleportUnit } from './gate.ts';

/** 这个单位背包里有心脏吗 */
function hasHeart(u: Unit): boolean {
  return itemsOf(u).some((it) => it.id === HEART_ITEM);
}

/** 这个单位带「心脏缺失」吗（带 → 黑色人影不主动打它） */
function hasHeartMissing(u: Unit): boolean {
  return ((u.status?.[HEART_MISSING_STATUS] ?? 0) as number) > 0;
}

/** 走一步能到的落点（按步数，不按步耗） */
function reachableSpots(c: UnitAiCtx): Array<{ x: number; y: number; cost: number }> {
  const s = c.state;
  const me = c.unit;
  const range = c.def.move ?? 0;
  if (range <= 0) return [];
  const board = boardIdOf(me);
  const out: Array<{ x: number; y: number; cost: number }> = [];
  const seen = new Set<string>([`${me.x},${me.y}`]);
  let frontier = [{ x: me.x, y: me.y, cost: 0 }];
  while (frontier.length > 0) {
    const next: typeof frontier = [];
    for (const p of frontier) {
      for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]] as const) {
        const x = p.x + dx;
        const y = p.y + dy;
        const key = `${x},${y}`;
        if (seen.has(key)) continue;
        if (!c.api.canStandAt(s, board, x, y, me.type)) continue;
        seen.add(key);
        const cost = p.cost + 1;
        out.push({ x, y, cost });
        next.push({ x, y, cost });
      }
    }
    if (next.length === 0) break;
    if ((next[0]?.cost ?? 0) > range) break;
    frontier = next;
  }
  return out;
}

function manhattan(ax: number, ay: number, bx: number, by: number): number {
  return Math.abs(ax - bx) + Math.abs(ay - by);
}

/** 走到「离目标最近的一格」的动作列表（只要一步；够得着就 A 一下） */
function moveToward(
  c: UnitAiCtx,
  target: { x: number; y: number },
  opts: { stopAdjacent?: boolean } = {},
): Action[] {
  const me = c.unit;
  const spots = reachableSpots(c);
  const distTo = (x: number, y: number) => manhattan(x, y, target.x, target.y);
  const curD = distTo(me.x, me.y);
  const want = opts.stopAdjacent ? 1 : 0;
  // 已经贴到目标（相邻或同格）→ 不用走
  if (curD <= want) return [];
  const best = spots
    .map((sp) => ({ sp, d: distTo(sp.x, sp.y) }))
    .filter((x) => x.d < curD || x.d <= want)
    .sort((a, b) => a.d - b.d || a.sp.cost - b.sp.cost || a.sp.y - b.sp.y || a.sp.x - b.sp.x)[0];
  if (!best) return [];
  return [{ type: 'MOVE', unitId: me.id, x: best.sp.x, y: best.sp.y } as Action];
}

/** 选一个「视野内最近的、不带心脏缺失的、非本席的」敌人 */
function pickPrey(c: UnitAiCtx): Unit | null {
  const s = c.state;
  const me = c.unit;
  const range = c.def.vision ?? 0;
  const board = boardIdOf(me);
  const prey = s.units.filter(
    (f) =>
      f.id !== me.id &&
      f.hp > 0 &&
      (f.board ?? 'earth') === board &&
      f.owner !== DEATH_GATE_SEAT &&
      !hasHeartMissing(f) &&
      manhattan(f.x, f.y, me.x, me.y) <= range + (c.def.range ?? 1),
  );
  if (prey.length === 0) return null;
  return [...prey].sort(
    (a, b) => manhattan(a.x, a.y, me.x, me.y) - manhattan(b.x, b.y, me.x, me.y) || a.y - b.y || a.x - b.x,
  )[0]!;
}

export const BLACK_FIGURE_AI: UnitAiProfile = {
  id: 'death-gate-black-figure',
  handler: (c: UnitAiCtx): UnitAiResult => {
    const s = c.state;
    const me = c.unit;
    const board = boardIdOf(me);
    const range = c.def.range ?? 1;

    /* ① 背包有心脏 → 回死境中央（巢穴）放下 */
    if (hasHeart(me)) {
      if (board !== DEATH_REALM_BOARD) {
        // 不在死境里（理论上不该发生）→ 先想办法回去：去生门旁（不在死境就没有生门）
        return { claim: { actions: [], reason: '黑色人影：带着心脏却不在死境' } };
      }
      // 已在巢穴 3×3 里 → 放下心脏（变成地面掉落物）
      if (inNest(s, me.x, me.y)) {
        const heart = itemsOf(me).find((it) => it.id === HEART_ITEM);
        if (heart) {
          // 把心脏从背包里移除，掉在脚下 → 交给巢穴结算（onTurnEnd 消耗地面心脏）
          const rests = itemsOf(me).filter((it) => it.uid !== heart.uid);
          if (rests.length === 0) delete me.items;
          else me.items = rests;
          s.drops = s.drops ?? [];
          s.drops.push({ x: me.x, y: me.y, board: DEATH_REALM_BOARD, fromType: `item:${HEART_ITEM}`, left: 1 } as never);
          c.state.log.push({
            turn: s.turn,
            player: DEATH_GATE_SEAT,
            text: '黑色人影把心脏放在了巢穴里。',
            gmOnly: true, // 2027-01-02：死境事件链只给上帝/观战看
          });
        }
        return { claim: { actions: [], reason: '黑色人影：把心脏放在巢穴里' } };
      }
      // 还没到巢穴 → 朝巢穴中心走
      const center = nestCenterOf(s) ?? { x: Math.floor((s.boards?.[DEATH_REALM_BOARD]?.w ?? 24) / 2), y: Math.floor((s.boards?.[DEATH_REALM_BOARD]?.h ?? 24) / 2) };
      const acts = moveToward(c, center);
      if (acts.length > 0) return { claim: { actions: acts, reason: '黑色人影：带着心脏回巢穴' } };
      return { claim: { actions: [], reason: '黑色人影：走不到巢穴' } };
    }

    /* ② 没有心脏、在死境里 → 走到生门相邻格（到了自动传回地球） */
    if (board === DEATH_REALM_BOARD) {
      const spawns = spawnDoorsOf(s);
      if (spawns.length === 0) return { claim: { actions: [], reason: '黑色人影：死境里没有生门' } };
      const near = spawns.find((d) => manhattan(d.x, d.y, me.x, me.y) <= 1);
      if (near) {
        // 已经站在生门相邻格：直接传回地球（不等 onUnitStep）
        const gate = s.units.find((u) => u.hp > 0 && s.unitTypes[u.type]?.abilities?.includes('death-gate-door'));
        if (gate) {
          teleportUnit(s, me, { board: 'earth', x: gate.x, y: gate.y }, me, 'death-gate');
          return { claim: { actions: [], reason: '黑色人影：从生门传回地球' } };
        }
        return { claim: { actions: [], reason: '黑色人影：生门旁却找不到死境之门' } };
      }
      const nearest = [...spawns].sort(
        (a, b) => manhattan(a.x, a.y, me.x, me.y) - manhattan(b.x, b.y, me.x, me.y) || a.y - b.y || a.x - b.x,
      )[0]!;
      const acts = moveToward(c, nearest, { stopAdjacent: true });
      if (acts.length > 0) return { claim: { actions: acts, reason: '黑色人影：朝生门走' } };
      return { claim: { actions: [], reason: '黑色人影：走不到生门' } };
    }

    /* ③ 在地球上 → 捕猎（不主动攻击带「心脏缺失」的单位） */
    const prey = pickPrey(c);
    if (!prey) return { claim: { actions: [], reason: '黑色人影：附近没有可捕猎的目标' } };
    const dist = manhattan(prey.x, prey.y, me.x, me.y);
    if (dist <= range) {
      return {
        claim: {
          actions: [{ type: 'ATTACK', unitId: me.id, targetId: prey.id } as Action],
          reason: '黑色人影：扑上去夺心脏',
        },
      };
    }
    // 够不着 → 贴近
    const moveActs = moveToward(c, prey, { stopAdjacent: true });
    return { claim: { actions: moveActs, reason: '黑色人影：朝猎物逼近' } };
  },
};

