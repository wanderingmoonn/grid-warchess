/**
 * 核心自带的几种**通用单兵行为**（2026-12-06）。
 *
 * ── 这层是干什么的 ────────────────────────────────────────────────
 *
 * 关卡的敌人经常需要"有点章法"，但调 AI 参数（`riskAversion` / `pressure`）
 * 对 v3 不好使：那两个是给"通用下棋 AI"准备的旋钮，从输入到输出要穿过
 * 计划层、战术层、打分层，中间每一层都可能把它吃掉。
 *
 * 单兵 AI 的接管层（`unit-ai-turn.ts`）走的是另一条路：**被接管的兵根本不进
 * AI 的候选循环**，行为完全由 profile 决定。所以它不受 AI 版本影响。
 *
 * 这里放的是**最常见的几种"进攻意图"**，关卡直接按名字用：
 *
 * ```
 * { id: 'raider', aiProfile: 'core:siege-runner', aiAutonomy: 1, ... }
 * ```
 *
 * ── 为什么放在核心、而不是某个扩展里 ──────────────────────────────
 *
 * 关卡自带的兵种**没法注册 handler**：关卡要能存成 JSON、能导出、能上云，
 * 存不下函数。而"朝敌人走""朝城走"这种意图和任何具体题材都无关——
 * 黑暗动乱的玄幻 boss 用不着，但**任何扩展、任何玩家自制关**都能用。
 *
 * 用 `core:` 前缀和扩展注册的 profile 分开，查的时候先查扩展表、再查这里，
 * 两边同名就报错（不静默覆盖）。
 *
 * ── 默认值纪律（照 `unit-ai.ts` 那条）────────────────────────────
 *
 * 兵种不写 `aiAutonomy`（或不写 `aiProfile`）**就完全不会问到这里**。
 * 所以加了这一层，现有对局和现有扩展的行为一个字节都不变。
 *
 * ── 写行为的三条纪律 ──────────────────────────────────────────────
 *
 * 1. **只看 `c.state`（雾图投影）**，不看真局——和扩展用的是同一份视野，
 *    否则"隔墙开大"这种事一眼就被玩家看出来。
 * 2. **只提单兵动作**（走 / 打 / 攻城）。招募、升级、结束回合在白名单里就被挡了。
 * 3. **提之前自己查合法性**。被规则拒掉不会崩，但会白耗一步；
 *    一回合被拒几次就等于"站着不动"——这正是这一层要避免的。
 */

import { EARTH } from './board.ts';
import type { UnitAiCtx, UnitAiResult } from './expansions.ts';
import type { Action, GameState, Unit } from './types.ts';
import { attackableTargets, canSiegeAt, reachableTiles } from './rules.ts';

/** 一个能走到的落点，以及走过去的步数 */
interface Spot {
  x: number;
  y: number;
  cost: number;
}

/**
 * 现在能走的落点（不含原地）。
 *
 * `reachableTiles` 的 key 是 `y * w + x`，值是走过去的**步数**。
 * 只取地球那张图：关卡的 `spawn` 也只作用于地球，两边口径一致。
 */
function spotsOf(c: UnitAiCtx): Spot[] {
  const s = c.state;
  const out: Spot[] = [];
  for (const [key, cost] of reachableTiles(s, c.unit)) {
    const x = key % s.w;
    const y = Math.floor(key / s.w);
    if (x === c.unit.x && y === c.unit.y) continue;
    out.push({ x, y, cost });
  }
  /* 稳定排序：同代价时按坐标排，保证同一局面每次算出来一样（回放要对得上） */
  out.sort((a, b) => a.cost - b.cost || a.y - b.y || a.x - b.x);
  return out;
}

/** 在某个落点上，这个兵打得着谁 */
function targetsFrom(c: UnitAiCtx, spot: Spot): Unit[] {
  /* 先站过去再问：`attackableTargets` 读的是单位的当前位置 */
  const probe: Unit = { ...c.unit, x: spot.x, y: spot.y };
  return attackableTargets(c.state, probe);
}

/** 打到各个目标里"最值"的那个（血量最高的：先削最硬的，别在残血上来回磨） */
function bestTarget(list: Unit[]): Unit | null {
  if (list.length === 0) return null;
  return [...list].sort((a, b) => b.hp - a.hp || a.y - b.y || a.x - b.x)[0] ?? null;
}

/**
 * 在某个落点上，这个兵能不能打到某座城。
 *
 * 城的边长可能不是 2（「城郭」能抬到 3），所以要用 `canSiegeAt` 逐格问，
 * 不能自己按"左上角 + 2"算——那样开了城郭就少算一行。
 */
function canHitCityHere(c: UnitAiCtx, spot: Spot, city: { x: number; y: number; size: number }): boolean {
  const probe: Unit = { ...c.unit, x: spot.x, y: spot.y };
  for (let dy = 0; dy < city.size; dy += 1) {
    for (let dx = 0; dx < city.size; dx += 1) {
      if (canSiegeAt(c.state, probe, city as never, city.x + dx, city.y + dy)) return true;
    }
  }
  return false;
}

/**
 * 敌方城，按"离我多远"排好。
 *
 * 只看投影里**看得见**的城：`canSiegeAt` 内部也会查视野，看不见的提了也是白提。
 */
function enemyCitiesByDistance(c: UnitAiCtx): Array<{ city: { x: number; y: number; size: number; id: string }; dist: number }> {
  const s = c.state;
  const out: Array<{ city: { x: number; y: number; size: number; id: string }; dist: number }> = [];
  for (const city of s.cities) {
    if (!city.owner || city.owner === c.unit.owner) continue;
    if (city.ruined) continue;
    out.push({ city: city as never, dist: c.api.distToCity(c.unit, city as never) });
  }
  out.sort((a, b) => a.dist - b.dist || a.city.id.localeCompare(b.city.id));
  return out;
}

/**
 * 通用骨架：**能打就先打，打不着就朝目标走一步**。
 *
 * @param goal 这一格"离目标多近"（越小越好）。用它来挑落点。
 */
function approach(
  c: UnitAiCtx,
  goal: (s: GameState, x: number, y: number) => number,
  reason: string,
): UnitAiResult {
  /* ① 原地就能打：先削掉眼前这个人（别为了走位放过一次白打的伤害） */
  const here = bestTarget(attackableTargets(c.state, c.unit));
  if (here) {
    return {
      claim: {
        actions: [{ type: 'ATTACK', unitId: c.unit.id, targetId: here.id } as Action],
        reason: `${reason}：原地就能打到 ${here.type}`,
      },
    };
  }

  /* ② 走一步能打到：优先挑"走完之后能打到人"的落点 */
  const spots = spotsOf(c);
  for (const spot of spots) {
    const hit = bestTarget(targetsFrom(c, spot));
    if (hit) {
      return {
        claim: {
          actions: [
            { type: 'MOVE', unitId: c.unit.id, x: spot.x, y: spot.y } as Action,
            { type: 'ATTACK', unitId: c.unit.id, targetId: hit.id } as Action,
          ],
          reason: `${reason}：走过去打 ${hit.type}`,
        },
      };
    }
  }

  /* ③ 打不着：朝目标挪一步 */
  const best = spots
    .map((sp) => ({ sp, score: goal(c.state, sp.x, sp.y) }))
    .sort((a, b) => a.score - b.score || a.sp.cost - b.sp.cost || a.sp.y - b.sp.y || a.sp.x - b.sp.x)[0];
  if (best && best.score < goal(c.state, c.unit.x, c.unit.y)) {
    return {
      claim: {
        actions: [{ type: 'MOVE', unitId: c.unit.id, x: best.sp.x, y: best.sp.y } as Action],
        reason: `${reason}：朝目标挪一格`,
      },
    };
  }

  /*
   * ④ 走不动了（被堵住 / 目标就在脚下却没有可打的）。
   *
   * 返回 `{ actions: [] }` 是"**接管了但这一回合原地不动**"，
   * 不是"没接管"——两者在接管层里是两件事（见 `unit-ai-turn.ts` 那段注释）。
   * 这里要的是前者：它归我管，我决定待着。
   */
  return { claim: { actions: [], reason: `${reason}：够不着，原地等` } };
}

/* ── 判据：离最近敌人的距离 ─────────────────────────────────────── */

function nearestFoeDist(c: UnitAiCtx, x: number, y: number): number {
  let best = Infinity;
  for (const foe of c.foes) {
    const d = c.api.distance({ x, y }, foe);
    if (d < best) best = d;
  }
  return best;
}

function nearestCityDist(c: UnitAiCtx, x: number, y: number): number {
  let best = Infinity;
  for (const { city } of enemyCitiesByDistance(c)) {
    const d = c.api.distToCity({ x, y }, city as never);
    if (d < best) best = d;
  }
  return best;
}

/* ══════════════════════════════════════════════════════════════ */
/* 四个行为                                                       */
/* ══════════════════════════════════════════════════════════════ */

/**
 * `core:chaser` —— 朝最近的敌人走，进射程就打。
 *
 * 用途：冲锋兵、野怪。**不挑目标**，谁近打谁。
 *
 * 注意它是"看见谁打谁"，所以**不要给远程兵用**——远程兵需要保持距离，
 * 用 `core:kiter`。
 */
export function chaser(c: UnitAiCtx): UnitAiResult {
  return approach(c, (_s, x, y) => nearestFoeDist(c, x, y), '追最近的敌人');
}

/**
 * `core:siege-runner` —— 朝最近的敌方城走，能砸就砸。
 *
 * 用途：砸门的、拆墙的。和 `chaser` 的区别是**目标是一座城**，
 * 路上遇到挡道的兵才打。
 *
 * 砸城优先于打人：这一层的意图就是"我是来拆城的"，
 * 被守军吸住就永远拆不掉（那正是需要"先清外围"的地方，交给玩家/AI 判断）。
 */
export function siegeRunner(c: UnitAiCtx): UnitAiResult {
  /*
   * ① 站在这里就能砸城 → 砸。
   *
   * 排在"打人"前面：砸门兵不该因为旁边有个人就放下锤子。
   */
  for (const { city } of enemyCitiesByDistance(c)) {
    const here: Spot = { x: c.unit.x, y: c.unit.y, cost: 0 };
    if (canHitCityHere(c, here, city)) {
      return {
        claim: {
          actions: [{ type: 'SIEGE', unitId: c.unit.id, cityId: city.id } as Action],
          reason: '原地就能砸城',
        },
      };
    }
  }

  /* ② 走一步能砸 → 走过去砸 */
  for (const spot of spotsOf(c)) {
    for (const { city } of enemyCitiesByDistance(c)) {
      if (!canHitCityHere(c, spot, city)) continue;
      return {
        claim: {
          actions: [
            { type: 'MOVE', unitId: c.unit.id, x: spot.x, y: spot.y } as Action,
            { type: 'SIEGE', unitId: c.unit.id, cityId: city.id } as Action,
          ],
          reason: '走过去砸城',
        },
      };
    }
  }

  /*
   * ③ 砸不着 → **只朝城走，路上不打人**。
   *
   * 这一条 2026-12-06 改过，第一版是走 `approach`（能打人就打人），
   * 实战立刻出问题：守军站在城前，冲门的兵被**吸在半路**——
   * 一整局只有两个兵真的走到城下，城血只掉了一半。
   *
   * 现在的纪律：它是**来拆城的**，不是来打架的。路上有人挡着就绕，
   * 绕不过去就顶着走（推进一格只值几分，被挡就多走两步）。
   *
   * 需要"先清外围再打城"的关卡，**别用这个行为**——那正是要玩家/
   * 全局 AI 判断的事（`siege-runner` 是"一根筋往前冲"）。
   */
  const moves = spotsOf(c);
  const forward = moves
    .map((sp) => ({ sp, score: nearestCityDist(c, sp.x, sp.y) }))
    .sort((a, b) => a.score - b.score || a.sp.cost - b.sp.cost || a.sp.y - b.sp.y || a.sp.x - b.sp.x)[0];
  if (forward && forward.score < nearestCityDist(c, c.unit.x, c.unit.y)) {
    return {
      claim: {
        actions: [{ type: 'MOVE', unitId: c.unit.id, x: forward.sp.x, y: forward.sp.y } as Action],
        reason: '朝敌城推进（路上不管人）',
      },
    };
  }
  return { claim: { actions: [], reason: '城就在脸上却走不动，原地等' } };
}

/**
 * `core:kiter` —— 保持射程的最远边缘，被贴脸就退。
 *
 * 用途：弓手、火炮。和 `chaser` 是镜像：
 *
 *   · 能打到人时，**挑一个"离最近的敌人最近"的格子**（也就是刚好在射程边缘），
 *     不打就不会掉血，打了也不会被反击；
 *   · 打不到人时，**往回退**（远离最近的敌人），不退到打不着就不停。
 *
 * 为什么"挑离敌人最近的可打格"而不是"随便一个可打格"：射程 4 的弓手
 * 站在射程 4 的位置，下一步如果要追，也只差一步；站得太远会一直追不上。
 */
export function kiter(c: UnitAiCtx): UnitAiResult {
  /* ① 能打：挑"打完之后离敌人最近"的位置——这样既打了又尽量贴近战线 */
  const spots = [{ x: c.unit.x, y: c.unit.y, cost: 0 }, ...spotsOf(c)];
  let best: { spot: Spot; target: Unit; foeDist: number } | null = null;
  for (const spot of spots) {
    const hit = bestTarget(targetsFrom(c, spot));
    if (!hit) continue;
    const foeDist = nearestFoeDist(c, spot.x, spot.y);
    if (
      !best ||
      foeDist < best.foeDist ||
      (foeDist === best.foeDist && spot.cost < best.spot.cost) ||
      (foeDist === best.foeDist && spot.cost === best.spot.cost && spot.y < best.spot.y) ||
      (foeDist === best.foeDist && spot.cost === best.spot.cost && spot.y === best.spot.y && spot.x < best.spot.x)
    ) {
      best = { spot, target: hit, foeDist };
    }
  }
  if (best) {
    const actions: Action[] = [];
    if (best.spot.x !== c.unit.x || best.spot.y !== c.unit.y) {
      actions.push({ type: 'MOVE', unitId: c.unit.id, x: best.spot.x, y: best.spot.y } as Action);
    }
    actions.push({ type: 'ATTACK', unitId: c.unit.id, targetId: best.target.id } as Action);
    return { claim: { actions, reason: '在射程边缘开火' } };
  }

  /*
   * ② 打不到：**看距离决定往前还是往后**。
   *
   * 这里容易写错，第一版就是错的：写成"打不到就往后退"，
   * 于是敌人在 10 格外时它一路退到地图角落——而它应该往前靠。
   *
   * 正确的判据是"**够不着是因为太远还是太近**"：
   *   · 最近的敌人比射程远  → 往前压（走到刚好能打的位置）；
   *   · 不比射程远          → 按下不来算，此时才考虑后退。
   */
  const curDist = nearestFoeDist(c, c.unit.x, c.unit.y);
  const moves = spotsOf(c);
  if (curDist > Math.max(1, c.def.range)) {
    const forward = moves
      .map((sp) => ({ sp, score: nearestFoeDist(c, sp.x, sp.y) }))
      .sort((a, b) => a.score - b.score || a.sp.cost - b.sp.cost || a.sp.y - b.sp.y || a.sp.x - b.sp.x)[0];
    if (forward && forward.score < curDist) {
      return {
        claim: {
          actions: [{ type: 'MOVE', unitId: c.unit.id, x: forward.sp.x, y: forward.sp.y } as Action],
          reason: '太远了，往前压到射程内',
        },
      };
    }
  }
  /* 不是"太远"，那就是被挡住或被贴脸：往远离最近敌人的方向退 */
  const back = moves
    .map((sp) => ({ sp, score: nearestFoeDist(c, sp.x, sp.y) }))
    .sort((a, b) => b.score - a.score || a.sp.cost - b.sp.cost || a.sp.y - b.sp.y || a.sp.x - b.sp.x)[0];
  if (back && back.score > curDist) {
    return {
      claim: {
        actions: [{ type: 'MOVE', unitId: c.unit.id, x: back.sp.x, y: back.sp.y } as Action],
        reason: '够不着，往后退',
      },
    };
  }

  /* ③ 退无可退（被围住）：原地不动，别送 */
  return { claim: { actions: [], reason: '被围住了，原地等' } };
}

/**
 * `core:raider` —— **优先打经济单位**（农民、牧民、伐木工这类）。
 *
 * 原来的 `core:flanker`（绕到城的背面）2026-12-06 被这个取代了：
 * 用户的原话是"敌方城的背面不好划分"。确实——"背面"取决于我从哪边来，
 * 同一支兵从东边来和从西边来，背面是两个方向；写成判据之后行为很别扭，
 * 而且绕过去到底有什么收益也说不清。
 *
 * 换成"优先打经济单位"之后意图明确得多：**你是来断他们财路的**，
 * 不是来拆城的。抢经济在规则上有直接收益（他们少一个农民的收入），
 * 所以这个行为对任何题材都讲得通。
 *
 * ── 判据 ────────────────────────────────────────────────────────
 *
 * "经济单位" = 兵种表里 `category === 'economy'` 的。核心本来就认识这个分类
 * （农民、牧民、伐木工都挂在上面），不用另立一套标记。
 *
 * ── 行为 ────────────────────────────────────────────────────────
 *
 * 1. 打得着经济单位 → 打（**优先于普通兵**：这个行为就是来偷家的）；
 * 2. 打不着 → 朝**最近的经济单位**走；
 * 3. 一个经济单位都看不见 → 退化成普通冲锋（朝最近的敌人走），
 *    免得站在地图角落发呆。
 *
 * 第 3 条是有意的：偷家的兵找不到经济单位时，总得干点什么；
 * 而且"看不见"很多时候只是雾还没散，往有人的方向走自然会撞见。
 */
export function raider(c: UnitAiCtx): UnitAiResult {
  const isEco = (u: { type: string }): boolean => {
    const d = c.api.utype(c.state, u.type);
    return d?.category === 'economy';
  };

  /* ① 原地就能打到经济单位：先打它 */
  const hereAll = attackableTargets(c.state, c.unit);
  const hereEco = hereAll.filter(isEco);
  if (hereEco.length > 0) {
    const t = bestTarget(hereEco)!;
    return {
      claim: {
        actions: [{ type: 'ATTACK', unitId: c.unit.id, targetId: t.id } as Action],
        reason: `原地就够到经济单位 ${t.type}`,
      },
    };
  }

  /* ② 走一步能打到经济单位：挑"走完能打死最多经济单位"的落点 */
  const moves = spotsOf(c);
  let bestSpot: { spot: Spot; target: Unit } | null = null;
  for (const spot of moves) {
    const eco = targetsFrom(c, spot).filter(isEco);
    if (eco.length === 0) continue;
    const t = bestTarget(eco)!;
    if (!bestSpot || spot.cost < bestSpot.spot.cost) bestSpot = { spot, target: t };
  }
  if (bestSpot) {
    return {
      claim: {
        actions: [
          { type: 'MOVE', unitId: c.unit.id, x: bestSpot.spot.x, y: bestSpot.spot.y } as Action,
          { type: 'ATTACK', unitId: c.unit.id, targetId: bestSpot.target.id } as Action,
        ],
        reason: `过去打经济单位 ${bestSpot.target.type}`,
      },
    };
  }

  /* ③ 打不着经济单位：朝最近的经济单位走（它可能只是还没进射程） */
  const ecoFoes = c.foes.filter(isEco);
  if (ecoFoes.length > 0) {
    const nearestEco = (x: number, y: number): number => {
      let best = Infinity;
      for (const f of ecoFoes) best = Math.min(best, c.api.distance({ x, y }, f));
      return best;
    };
    /*
     * **这里不能用 `approach`**（2026-12-06 踩过）。
     *
     * `approach` 的纪律是"能打就先打"，于是旁边站个民兵它就去打民兵了——
     * 那就变成"普通冲锋"，`raider` 的意义（偷家）当场没了。
     * 用例里就是被这一条抓住的：农民在左上、民兵在右边，它去打了民兵。
     *
     * 所以这里手写：**只朝经济单位走，路上谁都不理**。
     */
    const moves = spotsOf(c);
    const curDist = nearestEco(c.unit.x, c.unit.y);
    const forward = moves
      .map((sp) => ({ sp, score: nearestEco(sp.x, sp.y) }))
      .sort((a, b) => a.score - b.score || a.sp.cost - b.sp.cost || a.sp.y - b.sp.y || a.sp.x - b.sp.x)[0];
    if (forward && forward.score < curDist) {
      return {
        claim: {
          actions: [{ type: 'MOVE', unitId: c.unit.id, x: forward.sp.x, y: forward.sp.y } as Action],
          reason: '朝经济单位去（路上不管别的兵）',
        },
      };
    }
  }

  /*
   * ④ 一个经济单位都没有：退化成普通冲锋。
   *
   * 不这么做的话，经济单位一被清光，这队兵就站在那儿不动了——
   * 玩家会以为 AI 坏了。往最近的敌人压上去至少还是在打。
   */
  return approach(c, (_s, x, y) => nearestFoeDist(c, x, y), '找不到经济单位，转去追人');
}

/* ── 注册表 ─────────────────────────────────────────────────────── */

/**
 * 核心自带的 profile。**key 就是 `aiProfile` 里要写的那串**（带 `core:` 前缀）。
 *
 * 加新的一条之前先问：它是不是"任何题材都用得上"？
 * 如果是主线专属的玩法（比如"护送信使""守着某个东西"），那属于关卡自己的事，
 * 不该进这里——这层的标准是"和题材无关的通用意图"。
 */
export const CORE_UNIT_AI: Readonly<Record<string, (c: UnitAiCtx) => UnitAiResult>> = {
  'core:chaser': chaser,
  'core:siege-runner': siegeRunner,
  'core:kiter': kiter,
  'core:raider': raider,
};

/** 地球这张图上的单位才会被这里的行为接管；其它图（太空/月球）暂不支持 */
export function coreUnitAiApplies(c: UnitAiCtx): boolean {
  return (c.unit.board ?? EARTH) === EARTH;
}
