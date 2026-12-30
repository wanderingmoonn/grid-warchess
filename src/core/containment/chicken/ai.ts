/**
 * 鸡人（否决人类）· 单兵 AI（2026-12-19 作者定）。
 *
 * 总前提（作者原话）：**每只鸡人各自判断自己视野内的情况**——不隔墙透视，只认自己看得见的单位。
 * `c.state` 是雾图投影（`playerView`），`c.foes` 是核心筛好、已经看得见的敌席单位；同类同席
 * （`@chicken-human` 的鸡人和卵）在 `c.allies` 里。
 *
 * 优先级：
 *   1. **被打过就追**（最高）：`custom['chicken:aggro']` 记着攻击者 id → 同一张图就一直追，
 *      够得着就打；目标消失后清掉。
 *   2. **护巢 / 警戒**：敌人进入**卵半径 3**、或进入**自己 3 格内** → 去追、去打。
 *   3. **离巢扩散**：有卵时，自己视野内 **卵 2 格内**的鸡人数（含自己）≥ 3 → **多余的**
 *      （按坐标稳定排序，第 4 只起）**远离卵**去别处的空地。
 *   4. **平时游荡**：在卵附近转，不跑远。
 *   5. **没卵时**：随机游荡（`hashPick` 挑可走落点）。
 *
 * 移动走 `reachableTilesOf`（引擎的寻路，绕障），落点定下来存 `custom['chicken:roam']`
 * 同一回合不重算（照孽蜥，防止来回横跳）。随机一律走 `hashPick`，不许 `Math.random`。
 */
import type { Action, Unit } from '../../types.ts';
import type { UnitAiCtx, UnitAiProfile, UnitAiResult } from '../../expansions.ts';
import { boardIdOf } from '../../board.ts';
import { reachableTilesOf, sameTeam } from '../../query.ts';
import { CHICKEN, CHICKEN_EGG, CHICKEN_HATCH } from './data.ts';

const dist = (a: { x: number; y: number }, b: { x: number; y: number }): number =>
  Math.abs(a.x - b.x) + Math.abs(a.y - b.y);

/** 护巢半径：敌人进卵 3 格内 → 鸡人去打（作者定 3） */
export const ROOST_RADIUS = 3;
/** 警戒半径：敌人进自己 3 格内 → 去打（作者定 3） */
export const ALERT_RADIUS = 3;
/** 卵 2 格内的鸡人数 ≥ 本阈值 → 多出来的扩散（作者定 3 只 / 2 格） */
export const CLUSTER_THRESHOLD = 3;
export const NEST_RADIUS = 2;

/** 被打记录：`{ attacker: 单位 id }` */
export const AGGRO_KEY = 'chicken:aggro';
/** 游荡落点：`{ x, y, turn }` */
export const ROAM_KEY = 'chicken:roam';

export function aggroOf(u: Unit): string | null {
  const a = (u.custom as Record<string, unknown> | undefined)?.[AGGRO_KEY] as { attacker?: unknown } | undefined;
  return a && typeof a.attacker === 'string' && a.attacker ? a.attacker : null;
}

/** 记下「谁打了我」（由 `hooks.ts` 的 onUnitDamaged 调）。 */
export function recordAggro(victim: Unit, attacker: Unit): void {
  if (victim.type !== CHICKEN || !attacker || attacker.id === victim.id) return;
  victim.custom = { ...(victim.custom ?? {}), [AGGRO_KEY]: { attacker: attacker.id } };
}

export function clearAggro(u: Unit): void {
  if ((u.custom as Record<string, unknown> | undefined)?.[AGGRO_KEY] === undefined) return;
  const c = { ...(u.custom ?? {}) };
  delete c[AGGRO_KEY];
  u.custom = c;
}

/** 视野内（`c.foes` 已按可见性筛好）、同图的、非建筑的敌方单位。 */
function enemiesInView(c: UnitAiCtx): Unit[] {
  const s = c.state;
  const myBoard = boardIdOf(c.unit);
  return c.foes.filter(
    (f) =>
      f.id !== c.unit.id &&
      f.hp > 0 &&
      boardIdOf(f) === myBoard &&
      !sameTeam(s, f.owner, c.unit.owner) &&
      s.unitTypes[f.type]?.category !== 'building',
  );
}

/** 同一张图上的活着单位（被打追踪用：不看视野，只看同一张图）。 */
function unitOnBoard(c: UnitAiCtx, id: string): Unit | null {
  const myBoard = boardIdOf(c.unit);
  for (const u of c.state.units) {
    if (u.id === id && u.hp > 0 && boardIdOf(u) === myBoard) return u;
  }
  return null;
}

/** 自己视野内、同席的卵。`c.allies` 已经是可见的友方（含同席），`c.state.units` 里可能还有其它可见单位。 */
function eggsInView(c: UnitAiCtx): Unit[] {
  const myBoard = boardIdOf(c.unit);
  const s = c.state;
  const out: Unit[] = [];
  for (const u of [...c.allies, ...s.units]) {
    if (u.type !== CHICKEN_EGG || u.hp <= 0) continue;
    if (boardIdOf(u) !== myBoard || !sameTeam(s, u.owner, c.unit.owner)) continue;
    if (!out.some((x) => x.id === u.id)) out.push(u);
  }
  return out;
}

/** 自己视野内、同席、活着的鸡人（含自己）。 */
function chickensInView(c: UnitAiCtx): Unit[] {
  const myBoard = boardIdOf(c.unit);
  const s = c.state;
  const list: Unit[] = [c.unit];
  for (const u of [...c.allies, ...s.units]) {
    if (u.id === c.unit.id || u.type !== CHICKEN || u.hp <= 0) continue;
    if (boardIdOf(u) !== myBoard || !sameTeam(s, u.owner, c.unit.owner)) continue;
    if (!list.some((x) => x.id === u.id)) list.push(u);
  }
  return list;
}

/** 这一回合能走到的落点（引擎同款可达集；含步耗），**不含原地**。 */
function steps(c: UnitAiCtx): Array<{ x: number; y: number; d: number }> {
  const board = boardIdOf(c.unit);
  const reach = reachableTilesOf(c.state, c.unit);
  const out: Array<{ x: number; y: number; d: number }> = [];
  if (!reach || reach.size === 0) return out;
  const w = c.state.boards?.[board]?.w ?? c.state.w;
  for (const [i, cost] of reach) {
    const x = i % w;
    const y = Math.floor(i / w);
    if (x === c.unit.x && y === c.unit.y) continue;
    out.push({ x, y, d: cost });
  }
  return out;
}

/** 朝向某个坐标走一步（够得着 → ATTACK 由调用方另判）。 */
function moveToward(c: UnitAiCtx, target: { x: number; y: number }, label: string): UnitAiResult {
  const me = c.unit;
  const d = dist(target, me);
  const spots = steps(c);
  if (spots.length === 0) return { claim: { actions: [], reason: `${label}：走不到` } };
  const best = spots
    .map((sp) => ({ sp, d: dist(target, sp) }))
    .sort((a, b) => a.d - b.d || a.sp.d - b.sp.d || a.sp.y - b.sp.y || a.sp.x - b.sp.x)[0]!;
  if (best.d >= d) return { claim: { actions: [], reason: `${label}：走不到` } };
  return { claim: { actions: [{ type: 'MOVE', unitId: me.id, x: best.sp.x, y: best.sp.y } as Action], reason: label } };
}

/** 打一个目标（够得着就打，不够就朝它走）。 */
function chase(c: UnitAiCtx, target: Unit, label: string): UnitAiResult {
  const me = c.unit;
  const range = c.def.range ?? 1;
  /*
   * 「确保这些收容物除了收割者都是先移动再攻击，其他都不要站着不动攻击」
   * —— 能原地打也**先挪一步**到「走一步能打到且比现在更靠前（不会横跳）」的落点再打；
   * 没有这样的落点才原地打。
   */
  const d = dist(target, me);
  if (d <= range) {
    const spots = steps(c);
    // 离目标更近的能打落点（朝目标方向）→ 先挪一步再打
    const nearer = spots
      .filter((sp) => dist(target, sp) < d && dist(target, sp) <= range)
      .sort((a, b) => dist(target, a) - dist(target, b) || a.d - b.d || a.y - b.y || a.x - b.x)[0];
    if (nearer) {
      return {
        claim: {
          actions: [
            { type: 'MOVE', unitId: me.id, x: nearer.x, y: nearer.y } as Action,
            { type: 'ATTACK', unitId: me.id, targetId: target.id } as Action,
          ],
          reason: `${label}（先挪一步再打）`,
        },
      };
    }
    return { claim: { actions: [{ type: 'ATTACK', unitId: me.id, targetId: target.id } as Action], reason: label } };
  }
  return moveToward(c, target, label);
}

/** 确定性随机：挑一个可走落点。落点定下来存 `ROAM_KEY`，同一回合不重算（防止横跳）。 */
function randomRoam(c: UnitAiCtx, why: string): UnitAiResult {
  const me = c.unit;
  if (me.moved) return { claim: { actions: [], reason: `${why}：这一回合已经走过了` } };
  const spots = steps(c);
  if (spots.length === 0) return { claim: { actions: [], reason: `${why}：没地方走` } };
  const roam = (me.custom as Record<string, unknown> | undefined)?.[ROAM_KEY] as
    | { turn?: number; x?: number; y?: number }
    | undefined;
  if (
    roam &&
    roam.turn === c.state.turn &&
    typeof roam.x === 'number' &&
    typeof roam.y === 'number' &&
    spots.some((p) => p.x === roam.x && p.y === roam.y)
  ) {
    return { claim: { actions: [{ type: 'MOVE', unitId: me.id, x: roam.x, y: roam.y } as Action], reason: why } };
  }
  let idSum = 0;
  for (let i = 0; i < me.id.length; i += 1) idSum += me.id.charCodeAt(i);
  const salt = me.x * 97 + me.y * 61 + idSum + (c.state.turn ?? 0) * 13;
  const pick = spots[c.api.hashPick(c.state, salt, spots.length)] ?? spots[0]!;
  me.custom = { ...(me.custom ?? {}), [ROAM_KEY]: { turn: c.state.turn, x: pick.x, y: pick.y } };
  return { claim: { actions: [{ type: 'MOVE', unitId: me.id, x: pick.x, y: pick.y } as Action], reason: why } };
}

/**
 * 自己是不是某枚卵 2 格内“多余的那几只”。
 *
 * 口径（2026-12-19 作者：「卵附近就是 2 格内」「阈值定为 3」）：
 *   · 数自己**视野内**、同席、活着的鸡人（含自己）；
 *   · 其中离卵 ≤ 2 格的 ≥ 3 只 → 多出来的那几只（第 4 只起）是"多余"的，远离卵；
 *   · 排序（决定谁是"第 4 只"）：**离卵近的排在前面**（距离升序），同距离按 y、x、id。
 *     → 最靠外的那只先留着，挤在卵边上最里面的先动身走开。
 * 这里只回答"我是不是多余的"；走不了/已走过由 handler 处理。
 */
function isSurplus(c: UnitAiCtx, egg: Unit): boolean {
  const near = chickensInView(c)
    .filter((u) => dist(u, egg) <= NEST_RADIUS)
    .sort((a, b) => dist(a, egg) - dist(b, egg) || a.y - b.y || a.x - b.x || a.id.localeCompare(b.id));
  if (near.length < CLUSTER_THRESHOLD) return false;
  const rank = near.findIndex((u) => u.id === c.unit.id);
  return rank >= CLUSTER_THRESHOLD - 1;
}

export const CHICKEN_AI: UnitAiProfile = {
  id: 'chicken-stalk',
  handler: (c: UnitAiCtx): UnitAiResult => {
    const me = c.unit;
    if (me.type !== CHICKEN) return { claim: { actions: [], reason: '鸡人：不是鸡人' } };

    // 1) 被打过就追（最高优先；不看视野，同一张图就追）
    const aggroId = aggroOf(me);
    if (aggroId) {
      const attacker = unitOnBoard(c, aggroId);
      if (!attacker) clearAggro(me);
      else return chase(c, attacker, `鸡人：追打攻击者 ${attacker.type}`);
    }

    const foes = enemiesInView(c);
    const eggs = eggsInView(c);

    // 2) 护巢 / 警戒
    const guards: Unit[] = [];
    for (const f of foes) {
      if (dist(f, me) <= ALERT_RADIUS) guards.push(f);
      else if (eggs.some((egg) => dist(f, egg) <= ROOST_RADIUS)) guards.push(f);
    }
    if (guards.length > 0) {
      const target = [...guards].sort((a, b) => dist(a, me) - dist(b, me) || a.y - b.y || a.x - b.x)[0]!;
      const reason = dist(target, me) <= ALERT_RADIUS ? '鸡人：警戒，去打' : '鸡人：护巢，去打';
      return chase(c, target, reason);
    }

    // 3) 离巢扩散：自己视野内卵 2 格内鸡人数 ≥ 3 → 多余的那几只远离卵
    //    "多余" = 这枚卵周围**离着不动的**那几只里排名靠后的；自己已经在路上（离任何卵 > 2 格，
    //    或在向更远处走）就不算多余了——不然第 4 只刚迈出一步又会被拉回"多余"里反复横跳。
    if (eggs.length > 0) {
      const surplus = eggs.some((egg) => isSurplus(c, egg) && dist(egg, me) <= NEST_RADIUS);
      if (surplus) {
        if (me.moved) return { claim: { actions: [], reason: '鸡人：离巢扩散（本回合已走）' } };
        const spots = steps(c);
        if (spots.length === 0) return { claim: { actions: [], reason: '鸡人：离巢扩散，但走不了' } };
        const allEggs = [...eggs, ...c.state.units.filter((u) => c.state.unitTypes[u.type]?.abilities?.includes(CHICKEN_HATCH) && u.hp > 0)];
        const score = (p: { x: number; y: number }): number =>
          allEggs.length > 0 ? Math.min(...allEggs.map((e) => dist(p, e))) : 99;
        const cur = score({ x: me.x, y: me.y });
        const best = [...spots]
          .map((p) => ({ p, s: score(p) }))
          .sort((a, b) => b.s - a.s || a.p.d - b.p.d || a.p.y - b.p.y || a.p.x - b.p.x)[0]!;
        if (best.s > cur) {
          return {
            claim: { actions: [{ type: 'MOVE', unitId: me.id, x: best.p.x, y: best.p.y } as Action], reason: '鸡人：离巢扩散，远离卵' },
          };
        }
        return { claim: { actions: [], reason: '鸡人：离巢扩散，但已没更远的空格' } };
      }

      // 4) 平时游荡：在卵附近转
      //    算过「这枚卵附近已经 ≥ 3 只」的，离得远的就算"扩散出来的"，别往回走
      //    （不然第 4 只刚迈出一步又回卵旁边 → 来回横跳）。只有卵附近还不到 3 只才往回走。
      if (!me.moved) {
        const home = [...eggs]
          .map((e) => ({
            e,
            d: dist(e, me),
            crowded: chickensInView(c).filter((u) => dist(u, e) <= NEST_RADIUS).length >= CLUSTER_THRESHOLD,
          }))
          .sort((a, b) => a.d - b.d || a.e.y - b.e.y || a.e.x - b.e.x)[0]!;
        if (dist(home.e, me) > NEST_RADIUS && !home.crowded) return moveToward(c, home.e, '鸡人：回卵附近');
      }
      return { claim: { actions: [], reason: '鸡人：在卵附近游荡' } };
    }

    // 5) 没卵时：随机游荡
    return randomRoam(c, '鸡人：没卵，随机游荡');
  },
};
