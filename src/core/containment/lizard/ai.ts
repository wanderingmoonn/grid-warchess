/**
 * 不灭孽蜥 · 单兵 AI（2026-12-17；2026-12-17 晚改：随机移动固定落点 + 能攻城）。
 *
 * 口径（作者 15:42 / 15:50 / 23:35）：
 *   1. 视野内**有人可打**：盯住**对自己累计造成伤害最多**的那个（`custom['lizard:dmgTaken']`）；
 *      没有伤害账 → 盯**最近**的（视野内）；够得着就打，够不着就朝它走，走完能打顺手打。
 *   2. 视野内**一个能打的单位都没有**：朝**视野内的城市**走、够得着就砸（`SIEGE`）
 *      —— 以前它只找单位，眼前一座城也不砸（作者：现在甚至不会攻击城市）。
 *   3. 连城都没有：**随机移动**——在可走落点里挑一格走（种子 `hashPick`，回放一致）。
 *      ⚠️ **一次随机移动的落点定下来就不再换**（存 `custom['lizard:roam']`），直到看见人或
 *      走完为止。以前每手重算，结果它在几格之间来回横跳——"移动很迷惑"，作者 23:35 报。
 *   4. 不分敌我（孽蜥占独立席位 @immortal-lizard，别的席位都是敌人；同席同类不互打）；不透视视野外（看不到就不知道人在哪）。
 *   5. **一回合要把攻击次数打满**（作者 2026-12-17：截图上「还剩 108/109 次」却打不出来）。
 *      引擎的 `acted` 只在 `attacksLeft <= 0` 时才为 true（见 rules.ts 的 finishStrike），
 *      所以只要 `attacksLeft` 还有剩，这里就继续给下一个目标/补刀；以前每手只提一条
 *      ATTACK，接管层做完第一条就认为"这个兵做完了"——剩 108 次全作废。
 *   6. 不躲：看到符合条件的就来追、来打（不分敌我），不因为对方强/有队友在就绕开。
 */
import type { Action, Unit } from '../../types.ts';
import type { UnitAiCtx, UnitAiProfile, UnitAiResult } from '../../expansions.ts';
import { boardIdOf, xyOn } from '../../board.ts';
import { reachableTilesOf, sameTeam } from '../../query.ts';
import { adaptOf, flushNextTurnAttacks } from './adapt.ts';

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

/**
 * 视野内可攻击的目标：非自己、活着、同图、距自己 ≤ 视野（**不分敌我**，不含建筑）。
 * 视野 = 实际视野（`base + adapt.visionPlus`，成长后会变大）；「不分敌我」——
 * 孽蜥占独立席位 `@immortal-lizard`，别的席位（A/B 以及其它收容物席位）对它来说都是
 * 敌人；自己的同类同席不互打。这是设计口径（作者 2026-12-17 / 2026-12-19 确认：
 * 不躲敌人、不挑阵营，看到符合条件的就追着打）。
 */
function targetsInVision(c: UnitAiCtx): Unit[] {
  const s = c.state;
  const range = (c.def.vision ?? 0) + adaptOf(c.unit).visionPlus;
  const myBoard = boardIdOf(c.unit);
  return s.units.filter(
    (f) =>
      f.id !== c.unit.id &&
      f.hp > 0 &&
      boardIdOf(f) === myBoard &&
      // 同席同类（另一只不灭孽蜥）不互打（2026-12-19）
      !sameTeam(s, f.owner, c.unit.owner) &&
      s.unitTypes[f.type]?.category !== 'building' &&
      dist(f, c.unit) <= range,
  );
}


/**
 * 视野内、有主的城市——左上角距离 ≤ 视野。不比阵营：孽蜥在独立席位 `@immortal-lizard`，
 * A/B 的城对它都是"别的席位"的城（2026-12-18 用户确认「孽蜥也砸自己的城」——
 * 现在没有"自家城"了，原玩家的城一样砸）。
 */
function citiesInVision(c: UnitAiCtx): Array<{ city: { id: string; x: number; y: number; size: number }; dist: number }> {
  const s = c.state;
  const range = (c.def.vision ?? 0) + adaptOf(c.unit).visionPlus;
  const myBoard = boardIdOf(c.unit);
  const out: Array<{ city: { id: string; x: number; y: number; size: number }; dist: number }> = [];
  for (const city of s.cities) {
    if (!city.owner || city.ruined) continue;
    if (boardIdOf(city) !== myBoard) continue;
    const d = Math.abs(city.x - c.unit.x) + Math.abs(city.y - c.unit.y);
    if (d > range) continue;
    out.push({ city: city as never, dist: d });
  }
  out.sort((a, b) => a.dist - b.dist || String(a.city.id).localeCompare(String(b.city.id)));
  return out;
}

/** 在 spot 上能不能砸到这座城（逐格问 canSiegeAt）。 */
function canHitCityHere(c: UnitAiCtx, spot: { x: number; y: number }, city: { id: string; x: number; y: number; size: number }): boolean {
  const probe: Unit = { ...c.unit, x: spot.x, y: spot.y };
  for (let dy = 0; dy < city.size; dy += 1) {
    for (let dx = 0; dx < city.size; dx += 1) {
      if (c.api.canSiegeAt(c.state, probe, city as never, city.x + dx, city.y + dy)) return true;
    }
  }
  return false;
}

/**
 * 视野里没人、也没城时：**随机移动**——在可走落点里随机挑一格（用种子的 hashPick，确定性、回放一致）。
 * ⚠️ 不许挑"最近的敌人"：那等于隔墙透视（作者 2026-12-17）。
 */
function randomStep(c: UnitAiCtx): { x: number; y: number } | null {
  const spots = steps(c).filter((p) => p.d > 0);
  if (spots.length === 0) return null;
  // 这一回合上一次挑的落点还站着就继续用（不然每手重算 → 来回横跳；作者 23:35）
  const roam = (c.unit.custom as Record<string, unknown> | undefined)?.['lizard:roam'] as
    { turn?: number; x?: number; y?: number } | undefined;
  if (roam && roam.turn === c.state.turn && typeof roam.x === 'number' && typeof roam.y === 'number'
    && spots.some((p) => p.x === roam.x && p.y === roam.y)) {
    return { x: roam.x, y: roam.y };
  }
  // salt 用单位 id 的字符和 + 位置：同一回合同一只孽蜥结果固定，不同孽蜥/不同回合各不相同
  let idSum = 0;
  for (let i = 0; i < c.unit.id.length; i += 1) idSum += c.unit.id.charCodeAt(i);
  const pick = spots[c.api.hashPick(c.state, c.unit.x * 97 + c.unit.y * 61 + idSum, spots.length)] ?? spots[0]!;
  c.unit.custom = { ...(c.unit.custom ?? {}), 'lizard:roam': { turn: c.state.turn, x: pick.x, y: pick.y } };
  return { x: pick.x, y: pick.y };
}

/**
 * 这一回合能走到的落点（含步数 / 步耗）。
 *
 * 2026-12-18 修（作者：「寻路貌似是直线寻路，不会绕开障碍，会被地形卡住」）：
 *   旧实现是在 `canStandAt` 上做**曼哈顿展开**（只看「这格站不站得住」），
 *   再用 `|dx|+|dy|` 曼哈顿距离贪心挑「离目标最近的一格」——遇上山/河/墙/单位，
 *   直线方向过不去，它就选个别的不省事的格子甚至原地打转，看起来就是被地形卡住。
 *   现在改成走**引擎自己的可达集** `reachableTilesOf`（就是 `searchMovement`：
 *   玩家界面高亮可达格那一把尺子，含地形代价、绕障、扩展改价），返回的是
 *   `格号 → 步耗`。再按「真实步耗最少 → 曼哈顿距离更近 → 坐标」挑落点。
 * 没注入可达集（不该出现，兜底）时退回旧 BFS，保证不至于动不了。
 */
function steps(c: UnitAiCtx): Array<{ x: number; y: number; d: number }> {
  const board = boardIdOf(c.unit);
  const reach = reachableTilesOf(c.state, c.unit);
  if (reach && reach.size > 0) {
    const out: Array<{ x: number; y: number; d: number }> = [];
    for (const [idx, cost] of reach) {
      const cell = xyOn(c.state, board, idx);
      if (!cell) continue;
      if (cell.x === c.unit.x && cell.y === c.unit.y) continue; // 原地不算「走」
      out.push({ x: cell.x, y: cell.y, d: cost });
    }
    if (out.length > 0) return out;
  }
  const move = (c.def.move ?? 0) + adaptOf(c.unit).movePlus;
  if (move <= 0) return [];
  const start = { x: c.unit.x, y: c.unit.y, d: 0 };
  const seen = new Map<string, { x: number; y: number; d: number }>([[`${start.x},${start.y}`, start]]);
  let frontier = [{ x: start.x, y: start.y, d: 0 }];
  for (let i = 0; i < move; i += 1) {
    const next: typeof frontier = [];
    for (const p of frontier) {
      for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]] as const) {
        const x = p.x + dx;
        const y = p.y + dy;
        const key = `${x},${y}`;
        if (seen.has(key)) continue;
        if (!c.api.canStandAt(c.state, board, x, y, c.unit.type)) continue;
        const node = { x, y, d: p.d + 1 };
        seen.set(key, node);
        next.push(node);
      }
    }
    frontier = next;
  }
  return [...seen.values()].filter((p) => p.d > 0);
}

/**
 * 从 `from` 走到 `target` 或其相邻格的**最少步耗**（绕障后的最短路，走引擎同一把尺子
 * `searchMovement`：它给的是「从这格出发一回合最远能到哪、各花几步」）。问不到返回 ∞。
 * 用于 `approach` 挑落点：不再按曼哈顿直线贪心，而是问「站到这儿之后离目标还差几步」
 * ——被河/山/墙一挡，曼哈顿更近的格子可能绕不过去，真实步数才会告诉它绕。
 */
function walkDistTo(c: UnitAiCtx, from: { x: number; y: number }, target: { x: number; y: number }): number {
  const probe: Unit = { ...c.unit, x: from.x, y: from.y };
  const reach = reachableTilesOf(c.state, probe);
  if (!reach || reach.size === 0) {
    return Math.abs(from.x - target.x) + Math.abs(from.y - target.y);
  }
  const board = boardIdOf(c.unit);
  let best = Infinity;
  /* 够到 = 曼哈顿 ≤ 射程（孽蜥射程 1；成长后射程会 >1，按实际射程算） */
  const reachRange = Math.max(1, (c.def.range ?? 1) + adaptOf(c.unit).rangePlus);
  for (const [idx, cost] of reach) {
    const cell = xyOn(c.state, board, idx);
    if (!cell) continue;
    const d = Math.abs(cell.x - target.x) + Math.abs(cell.y - target.y);
    if (d <= reachRange) best = Math.min(best, cost);
  }
  return best;
}

/**
 * 这回合**还剩几次攻击**（和引擎同口径：没开打时就是本回合上限）。
 * 为什么需要：AI 每手只返回一条 ATTACK，而接管层 `alreadyDone` 只在 `acted=true`
 * 时才算"这兵做完了"。`acted` 由 `finishStrike` 在 `attacksLeft <= 0` 时才置位——
 * 所以有连续攻击次数的单位（孽蜥成长后 100+ 次）会剩一大堆次数却不再出手。
 */
function attacksRemaining(c: UnitAiCtx): number {
  if (c.unit.acted) return 0;
  return Math.max(0, c.unit.attacksLeft ?? c.api.attacksPerTurn(c.state, c.unit));
}

/**
 * 「下回合攻击次数 +1」的回合边界：上回合记的待生效次数，到这一回合开始才转进
 * `attacksPlus`（作者 2026-12-17 再次确认口径：「有一次没打死 → 下回合次数+1」，
 * 不是当场加）。`onTurnStart` 只对 `u.owner === player` 的兵生效；孽蜥占独立席位（@immortal-lizard）由 AI 行动、
 * 可能不在"当前行动方"那一席（比如它属于 B、这回合轮到 A）；所以这里按回合序号兜底：
 * 只要 `state.turn > 记下时的回合`，就把它转过去（幂等：转完把待生效清零）。
 */
function settlePendingAttacks(c: UnitAiCtx): void {
  if (c.unit.type !== 'immortal-lizard') return;
  const pending = (c.unit.custom as Record<string, unknown> | undefined)?.['lizard:nextTurnAttacks'] as
    { turn?: number; n?: number } | undefined;
  if (!pending || !pending.n || typeof pending.turn !== 'number') return;
  // 2026-12-18 第 8 节（C9）：按「自己的回合数」（seatTurn[owner]）判，不再是行动序号
  if ((c.state.seatTurn?.[c.unit.owner] ?? 0) <= pending.turn) return;
  /*
   * ⚠️ 必须在**回合开始之前**、由 `onTurnStart` 的 `flushNextTurnAttacks` 转正；
   * 这里只是"没赶上 onTurnStart"的兜底（比如孽蜥不在当前行动方、或者旧存档）。
   * 兜底时用 `flushNextTurnAttacks` 同一份逻辑，别自己再加一遍——否则会和
   * onTurnStart 抢着加（2026-12-17 实测多加了 1）。
   */
  flushNextTurnAttacks(c.unit, c.state.seatTurn?.[c.unit.owner] ?? 0);
}

export const LIZARD_AI: UnitAiProfile = {
  id: 'lizard-stalk',
  handler: (c: UnitAiCtx): UnitAiResult => {
    settlePendingAttacks(c);
    const me = c.unit;
    const range = (c.def.range ?? 1) + adaptOf(me).rangePlus;
    const targets = targetsInVision(c);
    const left = attacksRemaining(c);
    /*
     * 一回合只能走一次（引擎 `moved` 标记：攻击也会把 moved 置 true）。还有移动力时
     * 先「向目标移动」再打（2026-12-18 作者：「还是不会先向目标移动再攻击，往往有目标
     * 就站着不动攻击」）。2026-12-22 用户再定：能原地打也先挪一步到「离目标更近、
     * 走一步能打到」的落点再打（approach 里处理）；没有这种落点才原地打。
     */

    /**
     * 一回合内连续攻击（2026-12-17 作者）：`attacksLeft` 还有剩就不停——每次只提一条
     * ATTACK（引擎每手执行一条），接管层做完一条还会再问，问到 `left <= 0` 或目标没了为止。
     * 顺序：① 射程内能**这一刀杀死**的（补刀，不浪费次数）；② 射程内别的（不分敌我）；
     * ③ 射程内没有 → 朝目标走一步（过去后顺手打）。
     * 「伤害最多」只影响"打谁"的排序（在同类里优先），不影响"打不打"。
     */
    /**
     * 全局优先级：伤害账多者优先 → 近者优先 → 坐标稳定排序。
     * 「先走再打」（2026-12-18）：只要**最高优先级的目标不在射程内**、而还有移动力，
     * 就先 `approach` 过去（走到位后接管层下一手会再问、这次就在射程内开打）。
     * 若最高优先级的目标已在射程内 → 直接打它（不再为别人绕路）。
     * 这样「站在路边打贴脸的小兵、不去理远处打自己最多的元凶」的旧毛病就没了。
     */
    const pickTarget = (): Unit | null => {
      if (targets.length === 0) return null;
      const dmg = dmgTakenOf(me);
      const rank = (a: Unit, b: Unit): number => {
        const da = dmg[a.id] ?? 0;
        const db = dmg[b.id] ?? 0;
        return db - da || dist(a, me) - dist(b, me) || a.y - b.y || a.x - b.x;
      };
      return [...targets].sort(rank)[0]!;
    };

    /**
     * 朝某个目标走一步（够不着）；走到后本手顺手补一刀。
     * 2026-12-18 绕障：以前挑落点用曼哈顿距离 `|dx|+|dy|` 贪心——**直线方向被河/山/墙/单位
     * 挡住**时，它仍会按直线找「离目标近的格」，要么挑不动（原地站着），要么来回打转
     * （作者：「直线寻路，不会绕开障碍，会被地形卡住」）。
     * 现在给每个可走落点打分：**从落点走到目标的真实最短路（`walkDistTo`，引擎同款 Dijkstra）
     * 优先**；同样近再比步耗小 / 曼哈顿近 / 坐标稳定。这样挡路的格子会被绕过去，只要
     * 「绕过去比现在更近」就动——不再要求落点在直线上更近（绕路时曼哈顿可能先远后近）。
     */
    const approach = (target: Unit, label: string): UnitAiResult => {
      const d = dist(target, me);
      /*
       * 原地已在射程内：2026-12-22 用户「除了收割者都是先移动再攻击」——先挪一步到
       * 「走一步能打到」的落点再打（返回 MOVE 在前、ATTACK 在后，同一手完成）；
       * 真没有能挪的落点，才原地打。
       */
      if (d <= range) {
        /*
         * 2026-12-22 用户「除了收割者都是先移动再攻击」：已能原地打也先挪一步到
         * 「离目标更近、走一步能打到」的落点再打（朝目标方向，不往后退——否则会在两点
         * 之间横跳）；没有这样的落点才原地打。动作序列 MOVE 在前、ATTACK 在后。
         */
        const nearer = steps(c)
          .filter((p) => p.d > 0 && !(p.x === me.x && p.y === me.y) && dist(p, target) < d && dist(p, target) <= range)
          .sort((a, b) => dist(a, target) - dist(b, target) || a.d - b.d || a.y - b.y || a.x - b.x)[0];
        if (nearer) {
          return {
            claim: {
              actions: [
                { type: 'MOVE', unitId: me.id, x: nearer.x, y: nearer.y } as Action,
                { type: 'ATTACK', unitId: me.id, targetId: target.id } as Action,
              ],
              reason: `${label}：先挪一步再打 ${target.type}`,
            },
          };
        }
        return { claim: { actions: [{ type: 'ATTACK', unitId: me.id, targetId: target.id } as Action], reason: label } };
      }
      const spots = steps(c).filter((p) => p.d > 0 && !(p.x === me.x && p.y === me.y));
      const scored = spots
        .map((sp) => ({ sp, real: walkDistTo(c, sp, target), man: dist(target, sp), hit: dist(target, sp) <= range }))
        .filter((x) => x.real !== Infinity);
      if (scored.length > 0) {
        scored.sort((a, b) =>
          (Number(b.hit) - Number(a.hit)) ||
          a.real - b.real ||
          a.sp.d - b.sp.d ||
          a.man - b.man ||
          a.sp.y - b.sp.y ||
          a.sp.x - b.sp.x);
        const best = scored[0]!;
        const nowReal = walkDistTo(c, { x: me.x, y: me.y }, target);
        /*
         * 2026-12-22 用户：「确保这些收容物除了收割者都是先移动再攻击，其他都不要站着不动攻击」
         * —— 最高优先级的目标已在射程内也要**先挪一步**到「走一步能打到」的落点再打
         * （best.hit 就说明这一步能到能打的落点，不管离目标是否更近）。
         * 没有这种落点且原地就能打 → 原地打（下面 approach 里已经没有 d<=range 分支）。
         */
        const closer = best.hit || best.real <= nowReal || best.man < d;
        if (closer) {
          return { claim: { actions: [{ type: 'MOVE', unitId: me.id, x: best.sp.x, y: best.sp.y } as Action], reason: `${label}：朝 ${target.type} 走` } };
        }
      }
      return { claim: { actions: [], reason: `${label}：走不到` } };
    };

    if (targets.length > 0) {
      const target = pickTarget()!;
      const d = dist(target, me);
      /*
       * 2026-12-22：先移动再攻击——还走得动（!moved）时**一律先 approach**：
       *   · 目标在射程内也会先挪一格能打的落点（approach 里处理），没有能挪的落点才原地打；
       *   · 目标在射程外照旧走过去。
       * 已经走过（moved）→ 才原地打。
       */
      if (!me.moved) return approach(target, '不灭孽蜥');
      if (d <= range) {
        const why = (dmgTakenOf(me)[target.id] ?? 0) > 0 ? '伤害最多' : '最近';
        return { claim: { actions: [{ type: 'ATTACK', unitId: me.id, targetId: target.id } as Action], reason: `不灭孽蜥：打 ${target.type}（${why}）` } };
      }
      // 已经走过/没次数了：退而求其次，打射程内现成的（不再站着浪费）
      const inRange = targets.filter((t) => dist(t, me) <= range);
      if (inRange.length > 0 && left > 0) {
        const dmg = dmgTakenOf(me);
        const near = [...inRange].sort((a, b) => (dmg[b.id] ?? 0) - (dmg[a.id] ?? 0) || dist(a, me) - dist(b, me) || a.y - b.y || a.x - b.x)[0]!;
        return { claim: { actions: [{ type: 'ATTACK', unitId: me.id, targetId: near.id } as Action], reason: `不灭孽蜥：打 ${near.type}` } };
      }
      return { claim: { actions: [], reason: '不灭孽蜥：走不到' } };
    }

    // ③ 视野里没人但有城市 → 砸城：先走一步能砸就过去砸（先移动再攻击）；走不到能砸的落点才原地砸
    const cities = citiesInVision(c);
    if (cities.length > 0) {
      const allSpots = steps(c).filter((p) => p.d > 0);
      if (!me.moved) {
        for (const sp of allSpots) {
          for (const { city } of cities) {
            if (!canHitCityHere(c, sp, city)) continue;
            return {
              claim: {
                actions: [
                  { type: 'MOVE', unitId: me.id, x: sp.x, y: sp.y } as Action,
                  { type: 'SIEGE', unitId: me.id, cityId: city.id } as Action,
                ],
                reason: '不灭孽蜥：走到能砸城的位置再砸',
              },
            };
          }
        }
      }
      for (const { city } of cities) {
        if (canHitCityHere(c, { x: me.x, y: me.y }, city)) {
          return { claim: { actions: [{ type: 'SIEGE', unitId: me.id, cityId: city.id } as Action], reason: '不灭孽蜥：视野里没单位，砸城' } };
        }
      }
      for (const sp of allSpots) {
        for (const { city } of cities) {
          if (!canHitCityHere(c, sp, city)) continue;
          return {
            claim: {
              actions: [
                { type: 'MOVE', unitId: me.id, x: sp.x, y: sp.y } as Action,
                ...(left > 0 ? [{ type: 'SIEGE', unitId: me.id, cityId: city.id } as Action] : []),
              ],
              reason: '不灭孽蜥：走过去砸城',
            },
          };
        }
      }
      const near = cities[0]!;
      const cityBest = allSpots
        .map((sp) => ({ sp, d: Math.abs(near.city.x - sp.x) + Math.abs(near.city.y - sp.y) }))
        .sort((a, b) => a.d - b.d || a.sp.d - b.sp.d || a.sp.y - b.sp.y || a.sp.x - b.sp.x)[0];
      if (cityBest && cityBest.d < near.dist) {
        return {
          claim: {
            actions: [{ type: 'MOVE', unitId: me.id, x: cityBest.sp.x, y: cityBest.sp.y } as Action],
            reason: '不灭孽蜥：朝城走',
          },
        };
      }
    }

    // ④ 视野里人也无、城也无 → 随机移动（从种子的 hashPick 取随机；不透视视野外）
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
