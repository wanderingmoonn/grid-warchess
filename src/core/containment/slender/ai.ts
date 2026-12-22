/**
 * 瘦长鬼影 · 单兵 AI（2026-12-19）。
 *
 * 口径（作者）：
 *   · **被看到的单位按顺序记仇**（hooks 里做）；这里按名单**第一个还活着的**目标行动：
 *     走到目标旁边（射程 1）用 4 段高攻打死；离得越远移动力越大（modifyMove 加成）；
 *     地形/敌军都穿得过（terrainPhase + passThrough）；走不动（被墙挡住打不到）时朝它走；
 *   · **连线上挡路的先打**：与目标直线连线上，第一个挡路的单位（建筑/城市/别的单位）→ 走过去打到它 → 打死再继续；
 *   · **没有目标**：在相邻 2 格来回踱步（`custom['slender:pace']`，确定性随机挑方向，不横跳）。
 *
 * 行动纪律同孽蜥：一回合把 4 段打满（`attacksLeft` 还有剩就继续打）。
 */
import type { Action, Unit } from '../../types.ts';
import type { UnitAiCtx, UnitAiProfile, UnitAiResult } from '../../expansions.ts';
import { boardIdOf } from '../../board.ts';
import { reachableTilesOf, sameTeam } from '../../query.ts';
import { SLENDER } from './data.ts';
import { firstAliveTarget, firstWantedTarget, targetsOf, syncRageWithTarget, resetRage, pickLiveState } from './targets.ts';
import { firstBlockerOnLine, lineBetween, type LineBlocker } from './line.ts';

const dist = (a: { x: number; y: number }, b: { x: number; y: number }): number =>
  Math.abs(a.x - b.x) + Math.abs(a.y - b.y);

/** 踱步状态：相邻两格 + 当前在哪一格 */
export const PACE_KEY = 'slender:pace';
type Pace = { ax: number; ay: number; bx: number; by: number; atB: boolean; turn: number };

function paceOf(u: Unit): Pace | null {
  const p = (u.custom as Record<string, unknown> | undefined)?.[PACE_KEY] as Pace | undefined;
  if (p && typeof p === 'object' && typeof p.ax === 'number' && typeof p.bx === 'number') return p;
  return null;
}

function setPace(u: Unit, p: Pace | null): void {
  const c: Record<string, unknown> = { ...(u.custom ?? {}) };
  if (!p) delete c[PACE_KEY];
  else c[PACE_KEY] = p;
  u.custom = c;
}

/**
 * 这一回合能走到的落点（引擎可达集；含步耗，不含原地）。
 *
 * ⚠️ 2026-12-20 修（实机 bug：站在城市废墟上后再也不动）：
 * `reachableTilesOf` 是按**视角里那一份地图**算的（`c.state`），而 `doMove` 是在**真局**上按真地图算。
 * 视角里地图的"城是不是废墟"可能和真局对不上（废墟是随视野刷新的记忆），
 * 算出来的可达集就和 `doMove` 的判定不一致 → 鬼影提出一个真局拒掉的动作（"目标格不可达"），
 * 直接被拒、动作进 `rejected`，下一手还是同一个动作 → 永远卡住。
 * 所以这里在**真局**上直接问引擎拿可达集：用的就是 `doMove` 的那把尺子。
 */
function steps(c: UnitAiCtx): Array<{ x: number; y: number; d: number }> {
  const realState = pickLiveState(c.state, c.unit);
  const realUnit = realState.units.find((x) => x.id === c.unit.id) ?? c.unit;
  const board = boardIdOf(realUnit);
  const reach = reachableTilesOf(realState, realUnit);
  const out: Array<{ x: number; y: number; d: number }> = [];
  if (!reach || reach.size === 0) return out;
  const w = realState.boards?.[board]?.w ?? realState.w;
  for (const [i, cost] of reach) {
    const x = i % w;
    const y = Math.floor(i / w);
    if (x === realUnit.x && y === realUnit.y) continue;
    out.push({ x, y, d: cost });
  }
  return out;
}

function canStand(c: UnitAiCtx, x: number, y: number): boolean {
  /* 同 steps：站在废墟上一类的情形，视角里的城况可能和真局对不上 → 问真局 */
  const realState = pickLiveState(c.state, c.unit);
  return c.api.canStandAt(realState, boardIdOf(c.unit), x, y, c.unit.type);
}

/** 这回合还剩几次攻击（和孽蜥同口径） */
function attacksRemaining(c: UnitAiCtx): number {
  if (c.unit.acted) return 0;
  return Math.max(0, c.unit.attacksLeft ?? c.api.attacksPerTurn(c.state, c.unit));
}

/** 朝一个坐标走一步（够得着 → ATTACK 由调用方另判） */
function moveToward(c: UnitAiCtx, target: { x: number; y: number }, label: string): UnitAiResult {
  const me = c.unit;
  const d = dist(target, me);
  const spots = steps(c);
  if (spots.length === 0) return { claim: { actions: [], reason: `${label}：走不动` } };
  const best = spots
    .map((sp) => ({ sp, d: dist(target, sp) }))
    .sort((a, b) => a.d - b.d || a.sp.d - b.sp.d || a.sp.y - b.sp.y || a.sp.x - b.sp.x)[0]!;
  if (best.d >= d && !(best.sp.x === target.x && best.sp.y === target.y)) {
    // 走不到更近的地方；看能不能走到贴脸的格子（打得到）
    return { claim: { actions: [], reason: `${label}：走不到` } };
  }
  return { claim: { actions: [{ type: 'MOVE', unitId: me.id, x: best.sp.x, y: best.sp.y } as Action], reason: label } };
}

/** 打一个目标（同图、活着、能用 ATTACK 选它） */
function attackTarget(c: UnitAiCtx, target: Unit, label: string): UnitAiResult {
  const me = c.unit;
  const range = c.def.range ?? 1;
  /*
   * 2026-12-22 用户：「确保这些收容物除了收割者都是先移动再攻击，其他都不要站着不动攻击」
   * —— 能原地打也**先挪一步**到「走一步能打得到」的落点再打；没落点才原地打。
   */
  const spots = steps(c);
  const cur = dist(target, me);
  // 只挑「离目标更近、且走一步能打到」的落点（朝目标方向，不往后退）
  const hit = spots
    .map((sp) => ({ sp, d: dist(target, sp) }))
    .filter((x) => x.d < cur && x.d <= range)
    .sort((a, b) => a.d - b.d || a.sp.d - b.sp.d || a.sp.y - b.sp.y || a.sp.x - b.sp.x)[0];
  if (hit) {
    return {
      claim: {
        actions: [
          { type: 'MOVE', unitId: me.id, x: hit.sp.x, y: hit.sp.y } as Action,
          { type: 'ATTACK', unitId: me.id, targetId: target.id } as Action,
        ],
        reason: `${label}（挪一步再打）`,
      },
    };
  }
  if (dist(target, me) <= range) {
    return { claim: { actions: [{ type: 'ATTACK', unitId: me.id, targetId: target.id } as Action], reason: label } };
  }
  return moveToward(c, target, label);
}

/** 在当前位置能否砸到这座城（逐格问 canSiegeAt：城的 2×2 里总有一格贴着） */
function canSiegeCityNow(c: UnitAiCtx, city: { id: string; x: number; y: number; size: number }): boolean {
  const me = c.unit;
  for (let dy = 0; dy < city.size; dy += 1) {
    for (let dx = 0; dx < city.size; dx += 1) {
      if (c.api.canSiegeAt(c.state, me, city as never, city.x + dx, city.y + dy)) return true;
    }
  }
  return false;
}

/** 站在 spot 上能否砸到这座城 */
function canSiegeCityAt(c: UnitAiCtx, spot: { x: number; y: number }, city: { id: string; x: number; y: number; size: number }): boolean {
  const probe: Unit = { ...c.unit, x: spot.x, y: spot.y };
  for (let dy = 0; dy < city.size; dy += 1) {
    for (let dx = 0; dx < city.size; dx += 1) {
      if (c.api.canSiegeAt(c.state, probe, city as never, city.x + dx, city.y + dy)) return true;
    }
  }
  return false;
}

/**
 * 挡路者：城市走 SIEGE；建筑/单位走 ATTACK。
 * 2026-12-19 修（用户报 bug）：之前用「距城市左上角 ≤ 射程+size−1」的近似判够不够得着，
 * 但真正能不能砸由 `canSiegeAt`（含视线/地形）说了算，近似判会在某些方位判真、
 * 规则层却拒掉 → 瘦长鬼影站在城边一直提 SIEGE、玩家看它没拆城。
 * 现在改成：先问 `canSiegeAt`；否的话，走到一个「站上去就能砸」的可走格（走得到就过去），
 * 走不到就继续朝城走。
 */
function attackBlocker(c: UnitAiCtx, b: LineBlocker, label: string): UnitAiResult {
  const me = c.unit;
  if (b.kind === 'city') {
    const city = b.city;
    // 2026-12-22：先移动再攻击——原地能砸也先找「走一步能砸」的落点，走过去再砸
    if (!me.moved) {
      const spots = steps(c);
      const best = spots
        .filter((sp) => canSiegeCityAt(c, sp, city))
        .sort((a, b2) => a.d - b2.d || a.y - b2.y || a.x - b2.x)[0];
      if (best) {
        const acts: Action[] = [{ type: 'MOVE', unitId: me.id, x: best.x, y: best.y } as Action];
        if (canSiegeCityAt(c, best, city)) acts.push({ type: 'SIEGE', unitId: me.id, cityId: city.id } as Action);
        return { claim: { actions: acts, reason: `${label}（走到能砸城的位置再砸）` } };
      }
    }
    if (canSiegeCityNow(c, city)) {
      return { claim: { actions: [{ type: 'SIEGE', unitId: me.id, cityId: city.id } as Action], reason: label } };
    }
    // 走不到能砸的位置：朝城的中心走
    return moveToward(c, { x: city.x + (city.size - 1) / 2, y: city.y + (city.size - 1) / 2 }, label);
  }
  // 建筑/单位
  return attackTarget(c, b.unit, label);
}

/** 相邻 2 格来回挪（确定性随机挑方向） */
function pace(c: UnitAiCtx): UnitAiResult {
  const me = c.unit;
  if (me.moved) return { claim: { actions: [], reason: '瘦长鬼影：踱步（这回合已挪）' } };
  let p = paceOf(me);
  const here = { x: me.x, y: me.y };
  // 当前不在两格里的任何一格 → 重新挑一对相邻格
  if (!p || !((p.ax === here.x && p.ay === here.y) || (p.bx === here.x && p.by === here.y))) {
    const dirs: Array<[number, number]> = [[0, -1], [0, 1], [-1, 0], [1, 0]];
    let idSum = 0;
    for (let i = 0; i < me.id.length; i += 1) idSum += me.id.charCodeAt(i);
    const salt = me.x * 97 + me.y * 61 + idSum;
    const start = c.api.hashPick(c.state, salt, dirs.length) % dirs.length;
    let chosen: [number, number] | null = null;
    for (let k = 0; k < dirs.length; k += 1) {
      const [dx, dy] = dirs[(start + k) % dirs.length]!;
      if (canStand(c, me.x + dx, me.y + dy)) { chosen = [dx, dy]; break; }
    }
    if (!chosen) return { claim: { actions: [], reason: '瘦长鬼影：踱步，四周没地方挪' } };
    const bx = me.x + chosen[0];
    const by = me.y + chosen[1];
    p = { ax: me.x, ay: me.y, bx, by, atB: false, turn: c.state.turn ?? 0 };
    setPace(me, p);
  }
  // 走到另一格去
  const to = p.atB ? { x: p.ax, y: p.ay } : { x: p.bx, y: p.by };
  const np: Pace = { ...p, atB: !p.atB, turn: c.state.turn ?? 0 };
  setPace(me, np);
  return { claim: { actions: [{ type: 'MOVE', unitId: me.id, x: to.x, y: to.y } as Action], reason: '瘦长鬼影：踱步' } };
}

export const SLENDER_AI: UnitAiProfile = {
  id: 'slender-stalk',
  handler: (c: UnitAiCtx): UnitAiResult => {
    const me = c.unit;
    if (me.type !== SLENDER) return { claim: { actions: [], reason: '瘦长鬼影：不是瘦长鬼影' } };

    // 跳过「无视」名单里还活着但不再追的目标（2026-12-20）
    const target = firstWantedTarget(c.state, me);
    if (!target) {
      // 没目标（或全被无视/死了）→ 踱步；旧名单里只剩死的就清掉
      if (targetsOf(me).length > 0 && !firstAliveTarget(c.state, me)) {
        me.custom = { ...(me.custom ?? {}) };
        delete me.custom['slender:targets'];
      }
      resetRage(me);
      return pace(c);
    }
    // 换了目标 → 攻击力翻倍记录清零（回到基础）
    syncRageWithTarget(me, target.id);

    /*
     * 2026-12-20 跨图（步影随形）：目标在另一张图（地球/口袋次元）→ 移动力加了也没用，
     * 由 hooks.onTurnStart 直接传送到目标附近。这里若还没传（理论上不会到这）→ 不动，
     * 别在本图上朝它的坐标乱走。
     */
    if (boardIdOf(target) !== boardIdOf(me)) {
      return { claim: { actions: [], reason: '瘦长鬼影：目标在另一张图（等传送）' } };
    }

    const left = attacksRemaining(c);

    // 1) 直线连线上第一个挡路的 → 先打掉它
    const blocker = firstBlockerOnLine(c.state, me, { x: target.x, y: target.y }, target.id);
    if (blocker) {
      if (left <= 0) return { claim: { actions: [], reason: '瘦长鬼影：挡路的还没清完（次数用光）' } };
      return attackBlocker(c, blocker, `瘦长鬼影：打掉连线上挡路的 ${blocker.kind === 'city' ? '城市' : blocker.unit.type}`);
    }

    // 2) 没挡路的 → 走到目标旁边打
    if (dist(target, me) <= (c.def.range ?? 1)) {
      if (left > 0) return attackTarget(c, target, `瘦长鬼影：杀了 ${target.type}`);
      return { claim: { actions: [], reason: '瘦长鬼影：打完了' } };
    }
    return moveToward(c, target, `瘦长鬼影：朝 ${target.type} 走`);
  },
};

void sameTeam;
void lineBetween;
