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

import { boardOf, EARTH } from './board.ts';
import { earthH, earthW, tileAtOn } from './query.ts';
import type { UnitAiCtx, UnitAiResult } from './expansions.ts';
import type { Action, GameState, Unit } from './types.ts';
import { attackableTargets, canMove, canSeeTile, canSiegeAt, effectiveRange, footprintOf, isArmed, reachableTiles, terrainWalkableOn, underConstruction } from './rules.ts';

/** 同一步内共享「到敌城步数场」，避免 30~50 名同兵种敌军各自重跑全图 BFS。每次 applyAction 会克隆 tiles，零跨步污染。 */
const CITY_FIELD_CACHE = new WeakMap<object, Map<string, Map<number, number>>>();
function cityFieldCacheOf(s: GameState): Map<string, Map<number, number>> {
  const tiles = boardOf(s, EARTH).tiles;
  let map = CITY_FIELD_CACHE.get(tiles);
  if (!map) {
    map = new Map();
    CITY_FIELD_CACHE.set(tiles, map);
  }
  return map;
}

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
  /*
   * 宽度显式取地球那张图（`earthW`），不写 `s.w`。
   *
   * `reachableTiles` 是"默认地球"的旧原语，多图之下写 `s.w` 会在月球上静默算错；
   * 这里既然约定只作用于地球，就把这句话写出来，让 `lint:boards` 能看懂。
   */
  const width = earthW(s);
  for (const [key, cost] of reachableTiles(s, c.unit)) {
    const x = key % width;
    const y = Math.floor(key / width);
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

/**
 * 「这几个能打的目标里先打谁」的排序规则（2026-12-06）。
 *
 * 返回负数 = a 更该先打。
 *
 * **必须自带一条坐标兜底**（`a.y - b.y || a.x - b.x`）：
 * 两个目标分一样时，没有稳定的第二排序键，`Array.sort` 的行为就不保证一致——
 * 同一局面两次算出不同的目标，回放就对不上了。
 */
type TargetRank = (a: Unit, b: Unit, s: GameState) => number;

/**
 * 默认：**打血最多的**。
 *
 * 为什么是"最硬的"而不是"最软的"：打残血看起来很爽，但残兵的攻击力一点没少，
 * 放着它不打、跑去补刀，等于让它的输出白打一轮。先削硬目标才是通解。
 *
 * 想要"先打威胁大的 / 先打后排"的，用下面那几个专门的排序（`core:hunter` 等）。
 */
const rankToughest: TargetRank = (a, b) => b.hp - a.hp || a.y - b.y || a.x - b.x;

/**
 * 打到各个目标里最该先打的那个。
 *
 * @param rank 按什么排。不传＝{@link rankToughest}（和这个文件以前的行为一模一样）。
 */
function bestTarget(list: Unit[], s: GameState, rank: TargetRank = rankToughest): Unit | null {
  if (list.length === 0) return null;
  return [...list].sort((a, b) => rank(a, b, s) || a.y - b.y || a.x - b.x)[0] ?? null;
}

/** 查兵种数值。查不到时给一份"什么都没有"的兜底，别让 profile 因为查不到就抛错 */
function defOf(s: GameState, u: Unit): { atk: number; range: number; hp: number; armor: number; name: string } {
  const d = s.unitTypes[u.type];
  return {
    atk: d?.atk ?? 0,
    range: d?.range ?? 1,
    hp: d?.maxHp ?? 1,
    armor: d?.armor ?? 0,
    name: d?.name ?? u.type,
  };
}

/**
 * **先打远程**（射程 > 1 的优先），其次打残血的。
 *
 * 用户提的第一种：*"先打射程远的"*。
 *
 * 为什么这件事值得单独一条：远程兵是**输出最大、最脆**的那类。近战冲上去砍一刀
 * 能带走它，但默认排序（打血最多的）会先去啃对面的重甲，远程兵站在后面
 * 白白输出一整局。
 *
 * 同是远程时**先打血少的**：能一击带走就别打两下。
 * 这一条不是拍脑袋——远程兵的血普遍比近战少，血量在远程之间就能当"脆不脆"用。
 */
const rankBackline: TargetRank = (a, b, s) => {
  const da = defOf(s, a);
  const db = defOf(s, b);
  const ra = da.range > 1 ? 0 : 1;
  const rb = db.range > 1 ? 0 : 1;
  return ra - rb || a.hp - b.hp || a.y - b.y || a.x - b.x;
};

/**
 * **先打威胁最大的**（攻击力最高的）。
 *
 * 用户提的第二种：*"先打威胁大的（攻击力强）"*。
 *
 * 和"打远程"的区别：远程兵可能是个射程 2、攻击 5 的弱弓手，
 * 而对面站在面前的攻城锤攻击 40。`hunter` 打后者，`sniper` 打前者。
 *
 * 攻击力相同时打血少的（能带走就别留着）。
 */
const rankThreat: TargetRank = (a, b, s) => {
  const da = defOf(s, a);
  const db = defOf(s, b);
  return db.atk - da.atk || a.hp - b.hp || a.y - b.y || a.x - b.x;
};

/**
 * **先打残血的**（能一击带走的最好）。
 *
 * 用户提的第三种：*"先打血少的"*。
 *
 * ⚠️ **这一条单独用要小心**：它不看对方输出，见谁血少就追谁，
 * 容易把兵变成"捡漏队"——对面主力打到你脸上了，它还在追一个残血小兵。
 * 适合给**专门补刀**的单位（比如带穿甲/先攻的）。
 *
 * 血一样时打攻击高的（总得有个理由）。
 */
const rankWeakest: TargetRank = (a, b, s) => {
  const da = defOf(s, a);
  const db = defOf(s, b);
  return a.hp - b.hp || db.atk - da.atk || a.y - b.y || a.x - b.x;
};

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
 * 敌方城，按"离我多远"排好。**只算自己看得见的**（2026-12-06 修）。
 *
 * ── 为什么要这一条 ──────────────────────────────────────────────
 *
 * 基础规则的雾**只遮兵、不遮城**：`playerView().state.cities` 里连
 * 从没见过的敌城都在（实测：城在 (17,17)、玩家视野边界在 (4,4) 附近，
 * 它照样出现在 view 里）。所以第一版 `siege-runner` 是**隔雾奔城**——
 * 它表现得很准，其实在作弊，玩家一眼能看出来。
 *
 * 改成按格子问 `canSeeTile`：看不见就当它不存在。
 *
 * ── 城"应该"不该被雾遮，是另一件事 ────────────────────────────────
 *
 * 用户说"城市位置不被迷雾挡住"——那是说**地形和城的位置该是已知信息**
 * （不然玩家也没法做战略）。但我们的行为层不能假设这个，
 * 所以两边分开处理：
 *   · 看得见 → 直接奔城；
 *   · 看不见 → 朝**迷雾深处**走（见 `unexploredStep`）。城主线关卡会用
 *     `reveal` 把城点亮，于是"看不见"只在自由对局里出现。
 */
function enemyCitiesByDistance(c: UnitAiCtx): Array<{ city: { x: number; y: number; size: number; id: string }; dist: number }> {
  const s = c.state;
  const out: Array<{ city: { x: number; y: number; size: number; id: string }; dist: number }> = [];
  for (const city of s.cities) {
    if (!city.owner || city.owner === c.unit.owner) continue;
    if (city.ruined) continue;
    /* 只认看得见的那一格（城的左上角）。看不见的城当作不存在 */
    if (!visibleAt(c, city.x, city.y)) continue;
    out.push({ city: city as never, dist: c.api.distToCity(c.unit, city as never) });
  }
  out.sort((a, b) => a.dist - b.dist || a.city.id.localeCompare(b.city.id));
  return out;
}

/**
 * 这一格**现在看得见吗**。
 *
 * 用 `c.state`（雾图投影）问：投影已经把看不见的兵裁掉了，城的可见性
 * 还得单独查一次格子。`canSeeTile` 是规则层唯一的口径，别自己算半径——
 * 它有视野、地形、扩展加成三样东西在里面。
 */
function visibleAt(c: UnitAiCtx, x: number, y: number): boolean {
  return canSeeTile(c.state, c.unit.owner, x, y);
}

/**
 * **朝着迷雾深处走一步**：没有可见目标时的兜底。
 *
 * 用户的原话：「退化成向着城市走（城市位置不被迷雾挡住）或者向着迷雾深处
 * 搜索前进（无城市的时候只能这样了）」。
 *
 * 这里做的是后者：挑一个"附近没探开的格子最多"的落点走过去。
 * 直接读取调用方已算好的 `c.visible`（O(1)），不再对每个候选格 × 25 邻格重扫全军视野。
 *
 * 走不动就原地等（被围住时这是对的）。
 */
function unexploredStep(c: UnitAiCtx, reason: string): UnitAiResult {
  if (c.unit.moved) {
    return { claim: { actions: [], reason: `${reason}：本回合已移动，原地等` } };
  }
  const target = c.unit.custom?.raidTarget as { x: number; y: number } | undefined;
  if (target && c.state.config.extractZoneId) {
    return approach(c, (_, x, y) => Math.abs(x - target.x) + Math.abs(y - target.y), '向撤离点推进');
  }
  const s = c.state;
  const w = earthW(s);
  const h = earthH(s);
  // 全图已可见时，所有格子 darkness 都为 0，直接原地等，不必算可达格
  if (c.visible && c.visible.size >= w * h) {
    return { claim: { actions: [], reason: `${reason}：视野内无暗区，原地等` } };
  }
  const moves = spotsOf(c);
  if (moves.length === 0) {
    return { claim: { actions: [], reason: `${reason}：无路可走，原地等` } };
  }
  /** 这一格附近有几格是黑的（越多越值得去）——半径 2 的一圈 */
  const darkness = (x: number, y: number): number => {
    let dark = 0;
    for (let dy = -2; dy <= 2; dy += 1) {
      const ny = y + dy;
      if (ny < 0 || ny >= h) continue;
      for (let dx = -2; dx <= 2; dx += 1) {
        const nx = x + dx;
        if (nx < 0 || nx >= w) continue;
        const seen = c.visible ? c.visible.has(ny * w + nx) : canSeeTile(s, c.unit.owner, nx, ny);
        if (!seen) dark += 1;
      }
    }
    return dark;
  };
  const here = darkness(c.unit.x, c.unit.y);
  /* 只有"走过去能多看到东西"才值得走；否则会在两个同分格之间来回横跳 */
  const best = moves
    .map((sp) => ({ sp, dark: darkness(sp.x, sp.y) }))
    .sort((a, b) => b.dark - a.dark || a.sp.cost - b.sp.cost || a.sp.y - b.sp.y || a.sp.x - b.sp.x)[0];
  if (best && best.dark > here) {
    return {
      claim: {
        actions: [{ type: 'MOVE', unitId: c.unit.id, x: best.sp.x, y: best.sp.y } as Action],
        reason: `${reason}：这里看不到更多了，朝迷雾深处走`,
      },
    };
  }
  return { claim: { actions: [], reason: `${reason}：四顾都是黑的，原地等` } };
}

/**
 * 通用骨架：**先朝目标移动，移动完还够得着就顺手打一下**。
 *
 * ── 这个顺序是 2026-12-06 改过的（用户提的）──────────────────────
 *
 * 第一版是"能打就先打"：站在原地能打就绝不移动。那样有个毛病——
 * **路过的民兵会把它按在原地**，一整支兵永远到不了目标。
 * 用户的原话："不能因为路过民兵就不朝着目标移动了，但是如果已经移动过了，
 * 射程内还有敌兵，那还是要顺手打一下的。"
 *
 * 现在的纪律：
 *
 *   1. **先挪**：挑一个最靠目标的落点（走得到的范围内，不是一格一格挪）；
 *   2. **挪完还够得着 → 顺手打**：那一手白打，不打白不打；
 *   3. **已经挪不动了（本回合走过的）→ 原地打**：这是第 2 条的另一种情形，
 *      也是"被围住时至少还在还手"。
 *
 * 也就是说：**移动是主，打人是附带的**。想让某个兵"能打就不走"，
 * 别用这个骨架，自己写。
 *
 * @param goal 这一格"离目标多远"（越小越好）。用它挑落点。
 */
function approach(
  c: UnitAiCtx,
  goal: (s: GameState, x: number, y: number) => number,
  reason: string,
  rank: TargetRank = rankToughest,
): UnitAiResult {
  /*
   * ① 本回合已经挪过了（被前一手挪的 / 上一轮打完的）：原地能打就打。
   *
   * 这时它没得选——已经走不动了，不打就是白站着。
   */
  if (c.unit.moved) {
    const here = bestTarget(attackableTargets(c.state, c.unit), c.state, rank);
    if (here) {
      return {
        claim: {
          actions: [{ type: 'ATTACK', unitId: c.unit.id, targetId: here.id } as Action],
          reason: `${reason}：已经走过了，原地打 ${here.type}`,
        },
      };
    }
    return { claim: { actions: [], reason: `${reason}：走过了也打不着，这一手到头` } };
  }

  const curScore = goal(c.state, c.unit.x, c.unit.y);

  /*
   * ② 挑最靠目标的落点。
   *
   * 排序：离目标近的优先；一样近时走几步少一点（省下来不亏）。
   * **不比原地近就不挪**（防止来回横跳）。
   */
  const spots = spotsOf(c);
  const best = spots
    .map((sp) => ({ sp, score: goal(c.state, sp.x, sp.y) }))
    .sort((a, b) => a.score - b.score || a.sp.cost - b.sp.cost || a.sp.y - b.sp.y || a.sp.x - b.sp.x)[0];

  /* 没得挪，或者挪了没更近：原地看能不能打，打不着就站着 */
  if (!best || best.score >= curScore) {
    const here = bestTarget(attackableTargets(c.state, c.unit), c.state, rank);
    if (here) {
      return {
        claim: {
          actions: [{ type: 'ATTACK', unitId: c.unit.id, targetId: here.id } as Action],
          reason: `${reason}：到地方了，打 ${here.type}`,
        },
      };
    }
    return { claim: { actions: [], reason: `${reason}：已经没有更靠前的格子了` } };
  }

  /*
   * ③ 挪过去，**挪完还够得着就顺手打**。
   *
   * 注意这里的顺序：MOVE 在前、ATTACK 在后。引擎的规矩是"先走再打"合法、
   * "先打再走"不合法（攻击会置 `moved`）——所以必须这个顺序。
   */
  const after = bestTarget(targetsFrom(c, best.sp), c.state, rank);
  const actions: Action[] = [{ type: 'MOVE', unitId: c.unit.id, x: best.sp.x, y: best.sp.y } as Action];
  if (after) actions.push({ type: 'ATTACK', unitId: c.unit.id, targetId: after.id } as Action);
  return {
    claim: {
      actions,
      reason: after ? `${reason}：挪过去顺手打 ${after.type}` : `${reason}：朝目标挪`,
    },
  };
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

/**
 * ── 「走几步能到城」的步数场（2026-12-08 加）────────────────────────
 *
 * 用户报的问题（原话）：「`core:siege-runner` 不会绕渡口的问题是这个单兵 ai
 * 行为的问题，应该改成寻路而不是直线。」
 *
 * 完全正确。原来 `siegeRunner` 的"朝城推进"用的是 `nearestCityDist` ——
 * 那就是**曼哈顿直线距离**，它不知道河、山、湖的存在。于是：
 *
 *   · 兵站在河对岸，直线距离在缩短，但它**一步也走不了**（前面全是水）；
 *   · 实测摆在中部的骠骑/臼炮，50 手一步没挪。
 *
 * 现在改成真正的寻路：**从城往外做 BFS**，按"这个兵种能不能站上去"筛格子，
 * 得到「每一格走几步能到城」。推进时选步数最小的那格——**它自然会走渡口**。
 *
 * ── 为什么从城出发，而不是从兵出发 ──────────────────────────────
 *
 * 兵只走 `move` 步，从兵出发只能看到一小圈，看不到"过了河之后怎么走"。
 * 从城出发一次算出全图，多个兵可以共用（按兵种缓存）。
 *
 * ── 代价 ────────────────────────────────────────────────────────
 *
 * 一格一次，O(格子数)，一个兵种算一次。单兵 AI 每回合最多问几个兵，
 * 地图最大 64×64 = 4096 格，可以接受。**缓存**在同一回合内复用。
 *
 * `cache` 按 `兵种 id` 存；传一个 Map 进来就能跨兵复用。
 */
function stepsToCityField(
  c: UnitAiCtx,
  city: { id: string; x: number; y: number; size?: number },
  cache: Map<string, Map<number, number>> = cityFieldCacheOf(c.state),
): Map<number, number> {
  const fp = footprintOf(c.state, c.unit);
  const key = `${city.id}:${city.x},${city.y},${city.size ?? 2}:${c.unit.type}:${fp}`;
  const hit = cache.get(key);
  if (hit) return hit;
  const s = c.state;
  const width = earthW(s);
  const def = c.def;
  /*
   * 起点是城的**外围一圈**（城是 2×2，本身不能站人）。
   * 从城的每个格子出发，但只有当那格"兵能站上去"时才当起点——
   * 城格本身 `terrainWalkableOn` 会返回 false（city 地形不可走），
   * 所以起点要取城的**相邻格**。
   */
  const out = new Map<number, number>();
  const queue: Array<[number, number, number]> = [];
  const size = city.size ?? 2;
  for (let dy = 0; dy < size; dy += 1) {
    for (let dx = 0; dx < size; dx += 1) {
      /* 城里格 + 四周一格都当"能到"——站到城边就能砸 */
      const ring: Array<[number, number]> = [
        [city.x + dx, city.y + dy],
        [city.x + dx - 1, city.y + dy],
        [city.x + dx + 1, city.y + dy],
        [city.x + dx, city.y + dy - 1],
        [city.x + dx, city.y + dy + 1],
      ];
      for (const [x, y] of ring) {
        if (x < 0 || y < 0 || x >= width || y >= earthH(s)) continue;
        const k = y * width + x;
        if (out.has(k)) continue;
        /*
         * ⚠️ **起点也要过可通行检查**（2026-12-08 踩的）。
         *
         * 城的外围一圈里可能有水/山（城贴着河、或者城角上有山）。
         * 第一版没筛，把 (8,7)（河格）也当成"步数 0"的起点，
         * 于是河对岸被整片"免费"连通——兵在 (8,11) 直接查到"到城 0 步"，
         * 判 `forward.score < here` 永远不成立，**一步都不走**。
         *
         * 城格本身（`city` 地形）也不可通行，所以这里只把**能站上去**的
         * 格子当真实起点；站不上去的靠 BFS 从别的起点绕过来。
         */
        const tile = tileAtOn(s, EARTH, x, y);
        if (!tile) continue;
        if (!terrainWalkableOn(def, tile, footprintOf(s, c.unit))) continue;
        out.set(k, 0);
        queue.push([x, y, 0]);
      }
    }
  }
  fillWalkSteps(c, out, queue);
  cache?.set(key, out);
  return out;
}

/** 从可站立的目标格反向扩展，供攻城和据点增援共用。 */
function fillWalkSteps(c: UnitAiCtx, out: Map<number, number>, queue: Array<[number, number, number]>): void {
  const { state: s, def } = c;
  const width = earthW(s);
  const footprint = footprintOf(s, c.unit);
  /*
   * 4 邻 BFS。**每格代价都按 1 算**（不看地形减速）——
   * 这里只回答"走得过去吗"，不是精确步数。地形减速由 `reachableTiles`
   * 在实际移动时算，两边职责不同。
   */
  for (let head = 0; head < queue.length; head += 1) {
    const [x, y, d] = queue[head]!;
    for (const [nx, ny] of [[x + 1, y], [x - 1, y], [x, y + 1], [x, y - 1]] as const) {
      if (nx < 0 || ny < 0 || nx >= width || ny >= earthH(s)) continue;
      const k = ny * width + nx;
      if (out.has(k)) continue;
      const tile = tileAtOn(s, EARTH, nx, ny);
      if (!tile) continue;
      if (!terrainWalkableOn(def, tile, footprint)) continue;
      out.set(k, d + 1);
      queue.push([nx, ny, d + 1]);
    }
  }
}

/** 查某格到目标的步数，走不过去时返回 Infinity。 */
function walkStepsAt(
  c: UnitAiCtx,
  field: Map<number, number>,
  x: number,
  y: number,
): number {
  const k = y * earthW(c.state) + x;
  return field.get(k) ?? Infinity;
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
  /*
   * **一个敌人都看不见时，朝迷雾深处搜**（2026-12-06，用户提的）。
   *
   * 不接这一条的话它会原地站着：`nearestFoeDist` 在没敌人时返回 `Infinity`，
   * 所有格子分一样，`approach` 判定"挪了没更近"，于是不动。
   * 玩家看到的是"这队兵傻了"。
   *
   * 顺带说清一件事：`c.foes` **已经是雾里裁过的那份**（`unit-ai-turn.ts` 传给
   * `sidesOf` 的是 `playerView(...).state`），所以这里判断"看不见"是干净的，
   * 不是"看得见但不算"。
   */
  if (c.foes.length === 0) return unexploredStep(c, '看不见任何敌人');
  return approach(c, (_s, x, y) => nearestFoeDist(c, x, y), '追最近的敌人');
}

/**
 * `core:marcher` —— **朝敌方老家推进的行军兵**（2026-12-08 加）。
 *
 * 用户原话：「`core:chaser` 不会主动推进，那就选一个或者新建一个
 * 可以往迷雾深处搜索前进的版本。」
 *
 * ── 和另外两个的区别 ────────────────────────────────────────────
 *
 * | profile | 看得见敌人时 | 看不见敌人时 |
 * |---|---|---|
 * | `chaser` | 追最近的敌人 | **只在"走过去能看到新东西"时才动** |
 * | `siege-runner` | 不管人，直奔城 | 同上 |
 * | **`marcher`（新）** | **先打，再继续走** | **朝敌方最近的城走**（用寻路） |
 *
 * ── 为什么需要它 ────────────────────────────────────────────────
 *
 * `chaser` 在迷雾里经常一步不动：`unexploredStep` 判的是"走过去附近黑格
 * 会不会变多"，而一队兵走过的区域已经亮了，于是它们**停在原地**。
 * 实测：3-3 里 4 个骠骑摆在中部，50 手一步没挪——
 * 因为视野里没有我方单位，而它们又不会主动朝我们这边来。
 *
 * `marcher` 的规则很直接：**有能打的就打，没有就朝敌方城走一步**。
 * 城的位置不受迷雾影响（`citiesB` 一直可见），所以"朝哪走"永远有答案。
 * 走法用 `stepsToCityField` 的**寻路步数**，会自己绕渡口、绕山。
 *
 * 一句话：**它是一条会自己走过来的敌人**，而不是一根钉在原地的木桩。
 */
export function marcher(c: UnitAiCtx): UnitAiResult {
  /* ① 身边有能打的 → 打（和 chaser 同样的选择逻辑） */
  const attackable = attackableTargets(c.state, c.unit);
  if (attackable.length > 0) {
    return {
      claim: {
        actions: [{ type: 'ATTACK', unitId: c.unit.id, targetId: attackable[0]!.id } as Action],
        reason: '推进途中遇到能打的',
      },
    };
  }
  if (c.unit.moved) {
    return { claim: { actions: [], reason: '本回合已移动且打不到目标，原地等' } };
  }
  const moves = spotsOf(c);
  if (moves.length === 0) {
    return { claim: { actions: [], reason: '没有可打的，也走不动' } };
  }
  /* ② 走得过去就能打 → 走过去打 */
  for (const sp of moves) {
    const probe: Unit = { ...c.unit, x: sp.x, y: sp.y };
    const ts = attackableTargets(c.state, probe);
    if (ts.length > 0) {
      return {
        claim: {
          actions: [
            { type: 'MOVE', unitId: c.unit.id, x: sp.x, y: sp.y } as Action,
            { type: 'ATTACK', unitId: c.unit.id, targetId: ts[0]!.id } as Action,
          ],
          reason: '走过去打',
        },
      };
    }
  }
  /* ③ 没得打 → 朝敌方最近的城走（寻路，会绕渡口）*/
  const cities = enemyCitiesByDistance(c);
  if (cities.length > 0) {
    const cache = cityFieldCacheOf(c.state);
    const fields = cities.map(({ city }) => ({ city, field: stepsToCityField(c, city, cache) }));
    const bestSteps = (x: number, y: number): number => {
      let best = Infinity;
      for (const { field } of fields) best = Math.min(best, walkStepsAt(c, field, x, y));
      return best;
    };
    const here = bestSteps(c.unit.x, c.unit.y);
    const forward = moves
      .map((sp) => ({ sp, score: bestSteps(sp.x, sp.y) }))
      .filter((v) => Number.isFinite(v.score))
      .sort((a, b) => a.score - b.score || a.sp.cost - b.sp.cost || a.sp.y - b.sp.y || a.sp.x - b.sp.x)[0];
    if (forward && forward.score < here) {
      return {
        claim: {
          actions: [{ type: 'MOVE', unitId: c.unit.id, x: forward.sp.x, y: forward.sp.y } as Action],
          reason: '朝敌方老家推进',
        },
      };
    }
  }
  /* ④ 实在走不动 → 退回"朝迷雾深处搜" */
  return unexploredStep(c, '没有可打的，也走不动');
}

/**
 * `core:sniper` —— 朝敌人走，**开火时优先打远程兵**（其次打残血的）。
 *
 * 用户提的：「敌方 ai 远程兵不会打后排，我觉得可以给单兵 ai 设计一些更丰富的
 * 索敌选项，比如先打射程远的」。
 *
 * ── 和 `chaser` 的唯一区别是"打谁" ──────────────────────────────
 *
 * 走路逻辑完全一样（追最近的敌人），只有开火那一刻换排序：
 * 射程 > 1 的优先，互相都是远程时打血少的（能一击带走就别打两下）。
 *
 * 为什么远程兵该这么打：它是**输出最大、最脆**的那类。默认排序（打血最多的）
 * 会先啃对面的重甲，而对面弓手站在后面白白输出一整局。
 *
 * ── 注意它不是"远程兵专用" ──────────────────────────────────────
 *
 * 名字叫 sniper，但近战兵挂上它也成立（"优先砍掉对面弓手"是近战的常识）。
 * 真正决定能不能挂的是**关卡想让敌人聪明到什么程度**，不是兵种类型。
 */
export function sniper(c: UnitAiCtx): UnitAiResult {
  if (c.foes.length === 0) return unexploredStep(c, '看不见任何敌人');
  return approach(c, (_s, x, y) => nearestFoeDist(c, x, y), '追最近的敌人（优先打远程）', rankBackline);
}

/**
 * `core:hunter` —— 朝敌人走，**开火时优先打攻击力最高的**。
 *
 * 用户提的：「先打威胁大的（攻击力强）」。
 *
 * 和 `sniper` 的分工：
 *   · `sniper` 认**射程**——专门去掐对面后排；
 *   · `hunter` 认**攻击力**——不管远近，先干掉输出最狠的那个
 *     （攻城锤、重骑兵、怪物 boss 的随从）。
 *
 * 什么时候用 `hunter` 而不是 `chaser`：对面阵容里有一个"不打掉就输"的
 * 高攻击单位时。`chaser` 会追最近的那个小兵，放着它不管。
 */
export function hunter(c: UnitAiCtx): UnitAiResult {
  if (c.foes.length === 0) return unexploredStep(c, '看不见任何敌人');
  return approach(c, (_s, x, y) => nearestFoeDist(c, x, y), '追最近的敌人（优先打高攻）', rankThreat);
}

/**
 * `core:finisher` —— 朝敌人走，**开火时优先打残血的**。
 *
 * 用户提的：「先打血少的」。
 *
 * ⚠️ 这一条**独用要小心**：它不看对方输出，见谁血少追谁，
 * 容易把兵变成"捡漏队"——对面主力打到脸上了，它还在追一个残血小兵。
 *
 * 适合给**专门补刀**的单位：行动力高、先攻、穿甲的刺客类。
 * 或者给"清残局"的追兵（如关卡末尾的收尾部队），那时对面已经没有主力。
 */
export function finisher(c: UnitAiCtx): UnitAiResult {
  if (c.foes.length === 0) return unexploredStep(c, '看不见任何敌人');
  return approach(c, (_s, x, y) => nearestFoeDist(c, x, y), '追最近的敌人（优先打残血）', rankWeakest);
}

/**
 * `core:kiter-sniper` —— 保持射程的开火兵，**优先打远程**。
 *
 * 把 `kiter`（射程边缘开火、被贴近就退）和 `sniper`（先打后排）合起来。
 * 这是**远程兵最该有的样子**：自己站在后面，专掐对面躲在后面的。
 *
 * 用户反馈的场景正是这个：「敌方 ai 远程兵不会打后排」——
 * 敌人自己的弓手也该优先射玩家的弓手。
 */
export function kiterSniper(c: UnitAiCtx): UnitAiResult {
  return kiterWith(c, rankBackline);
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
   * **一座敌城都看不见时**（2026-12-06）：说明这一家已经没有城了，
   * 或者城全在雾里。按用户定的顺序退化——先朝迷雾深处搜，
   * 撞见城自然就会去砸。
   *
   * 注意城的位置**不受迷雾遮挡**（`citiesB` 一直可见），所以正常情况下
   * 这里不会触发；只有"敌人城全打光了"才会走到这。
   */
  if (enemyCitiesByDistance(c).length === 0) {
    if (c.foes.length > 0) return approach(c, (_s, x, y) => nearestFoeDist(c, x, y), '没有敌城了，转去追人');
    return unexploredStep(c, '没有敌城，也看不见人');
  }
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

  /*
   * ② 走一步能砸 → 走过去砸。
   *
   * **已经走过这一回合的跳过**（2026-12-06）：`reachableTiles` 在
   * `moved` 之后仍然会给出"身前一圈"，所以不做这个判断它会去提一个
   * 必然被拒的 MOVE（`该单位本回合已经移动过`），白丢一步。
   * 走不动了就该接着往下试"③ 朝城推进"，或者干脆原地等。
   */
  if (!c.unit.moved) {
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
  /*
   * 已经走过这一回合就**不再挪**（同②：`reachableTiles` 会给出身前一圈，
   * 提了也必被拒）。这时只剩"原地等"——它是来拆城的，拆不着就没别的事可做。
   */
  const moves = c.unit.moved ? [] : spotsOf(c);
  if (moves.length === 0) {
    return { claim: { actions: [], reason: '城就在脸上却走不动，原地等' } };
  }
  const cache = cityFieldCacheOf(c.state);
  const fields = enemyCitiesByDistance(c).map(({ city }) => ({
    city,
    field: stepsToCityField(c, city, cache),
  }));
  const bestSteps = (x: number, y: number): number => {
    let best = Infinity;
    for (const { field } of fields) best = Math.min(best, walkStepsAt(c, field, x, y));
    return best;
  };
  const here = bestSteps(c.unit.x, c.unit.y);
  const forward = moves
    .map((sp) => ({ sp, score: bestSteps(sp.x, sp.y) }))
    .filter((v) => Number.isFinite(v.score))
    .sort((a, b) => a.score - b.score || a.sp.cost - b.sp.cost || a.sp.y - b.sp.y || a.sp.x - b.sp.x)[0];
  /*
   * `here` 可能是 Infinity（自己站在一个和城不连通的区块里，比如渡口被堵死）。
   * 那种情况下任何能走的格子都比"这里"好，但**不要去追 Infinity**——
   * 挑一个有限步数最小的就是最有希望的。所以判据写 `score < here` 只在
   * `here` 有限时生效；`here` 是 Infinity 时直接取最优有限落点。
   */
  if (forward && forward.score < here) {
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
 * `core:siege-chaser` —— **先朝最近的城市走，到了再判断打谁**（2026-12-15 加/改）。
 *
 * 用户原话（4-4 头目「船督」）：「看上去是攻城，但是在路上如果没有城市却有其他可攻击
 * 目标的话，也应该攻击。」→ 第一版在「砸不到城」时先打人（原地 ATTACK），结果被路上
 * 的兵吸在原地不往城走。用户再改（2026-12-15）：
 *   「这个 siege-chaser 改成**不论如何都先往最近城市靠近，然后再判断攻击哪个目标**。
 *    现在这个 ai 会先攻击后导致不往城市走。」
 *
 * 所以这一版每一步的决策顺序是**先走位、后选目标**：
 *   ① 原地就能砸城 → 直接 `SIEGE`（不挪）；
 *   ② 还没到城下：**先走位**——
 *        · 走一步能砸城 → 走到那个落点（+ `SIEGE`）；
 *        · 否则按寻路步数挑**最靠近城**的落点走过去（绕渡口、绕山，同 `siege-runner`）；
 *        这一刻**不**因为原地能打到人就停下来打；
 *   ③ 落点定了（或者这一手已经走过）之后，**再判断攻击哪个目标**：
 *        能砸城 → `SIEGE`；否则射程内有敌兵 → `ATTACK`；都没有就不打。
 *
 * 和 `core:siege-runner` 的区别：`siege-runner` 到了城下之后**路上什么都不打**；
 * `siege-chaser` 走完位之后，如果够不着城但够得着人，顺手打一下。
 * 砸城仍然优先于打人。
 */
export function siegeChaser(c: UnitAiCtx): UnitAiResult {
  const cities = enemyCitiesByDistance(c);
  if (cities.length === 0) {
    if (c.foes.length > 0) return approach(c, (_s, x, y) => nearestFoeDist(c, x, y), '没有敌城了，转去追人');
    return unexploredStep(c, '没有敌城，也看不见人');
  }
  const hereSpot: Spot = { x: c.unit.x, y: c.unit.y, cost: 0 };
  /* ① 原地就能砸城 → SIEGE（砸城优先，不挪） */
  for (const { city } of cities) {
    if (canHitCityHere(c, hereSpot, city)) {
      return {
        claim: {
          actions: [{ type: 'SIEGE', unitId: c.unit.id, cityId: city.id } as Action],
          reason: '原地就能砸城',
        },
      };
    }
  }
  /*
   * ② 先走位：朝最近的城市靠近（**不论如何都先走**）。
   *    优先挑「走完能砸城」的落点；没有就按寻路步数挑最靠近城的落点（`forward.score < here` 才走）。
   */
  const moves = c.unit.moved ? [] : spotsOf(c);
  let moveTo: Spot | null = null;
  if (moves.length > 0) {
    outer: for (const sp of moves) {
      for (const { city } of cities) {
        if (canHitCityHere(c, sp, city)) {
          moveTo = sp;
          break outer;
        }
      }
    }
    if (!moveTo) {
      const cache = cityFieldCacheOf(c.state);
      const fields = cities.map(({ city }) => ({ city, field: stepsToCityField(c, city, cache) }));
      const bestSteps = (x: number, y: number): number => {
        let best = Infinity;
        for (const { field } of fields) best = Math.min(best, walkStepsAt(c, field, x, y));
        return best;
      };
      const here = bestSteps(c.unit.x, c.unit.y);
      const forward = moves
        .map((sp) => ({ sp, score: bestSteps(sp.x, sp.y) }))
        .filter((v) => Number.isFinite(v.score))
        .sort((a, b) => a.score - b.score || a.sp.cost - b.sp.cost || a.sp.y - b.sp.y || a.sp.x - b.sp.x)[0];
      if (forward && forward.score < here) moveTo = forward.sp;
    }
  }
  /*
   * ③ 落点定了（或这一手已经走过）→ 再判断攻击哪个目标：
   *    能砸城 → SIEGE；否则射程内有敌兵 → ATTACK；都没有就不打。
   */
  const at: Unit = moveTo ? { ...c.unit, x: moveTo.x, y: moveTo.y } : c.unit;
  for (const { city } of cities) {
    if (canHitCityHere(c, { x: at.x, y: at.y, cost: 0 }, city)) {
      return {
        claim: {
          actions: [
            ...(moveTo ? [{ type: 'MOVE', unitId: c.unit.id, x: moveTo.x, y: moveTo.y } as Action] : []),
            { type: 'SIEGE', unitId: c.unit.id, cityId: city.id } as Action,
          ],
          reason: moveTo ? '走过去砸城' : '原地就能砸城',
        },
      };
    }
  }
  const attacks = attackableTargets(c.state, at);
  if (attacks.length > 0) {
    return {
      claim: {
        actions: [
          ...(moveTo ? [{ type: 'MOVE', unitId: c.unit.id, x: moveTo.x, y: moveTo.y } as Action] : []),
          { type: 'ATTACK', unitId: c.unit.id, targetId: attacks[0]!.id } as Action,
        ],
        reason: moveTo ? '走过去后打能打的' : '砸不到城，打能打的',
      },
    };
  }
  if (moveTo) {
    return {
      claim: {
        actions: [{ type: 'MOVE', unitId: c.unit.id, x: moveTo.x, y: moveTo.y } as Action],
        reason: '朝敌城推进',
      },
    };
  }
  return { claim: { actions: [], reason: '城就在脸上却走不动，原地等' } };
}

/**
 * `core:flee` —— **一直往外逃，不主动接战**（2026-12-08 加）。
 *
 * 用途：护送关里的目标、一定要跑掉的传令兵、惊弓之鸟。
 *
 * ── 和 `kiter` 的区别（这条区别就是加它的理由）──────────────
 *
 * | | 敌人比射程远时 | 敌人在射程内时 |
 * |---|---|---|
 * | `kiter` | **往前压到射程内**（它是要打架的） | 退到射程边缘 |
 * | **`flee`** | **往反方向跑** | **往反方向跑** |
 *
 * 2026-12-08 写 3-4「追」时踩的：给信使挂 `kiter`，指望他"被贴脸就退"。
 * 实际他**一路往前压**——因为我们的兵在 12 格外，"太远了，往前压到射程内"
 * 那条分支先命中，他就朝我们家跑，**第 6 手自己送到包围圈里**。
 * 那不是逃跑，是自杀式冲锋。
 *
 * ── 怎么算"往外逃"──────────────────────────────────────────────
 *
 * 每一步都挑**离最近敌人最远**的落点，并且**必须比现在更远**才动。
 * 这样他会在两个同分的格子之间停住，而不是来回横跳。
 *
 * 逃到地图角上、四面都是敌人时，他会原地等——那是"被围住了"，
 * 不是 bug。围住他就该打得死。
 */
export function flee(c: UnitAiCtx): UnitAiResult {
  /*
   * 看不见敌人时**不要乱跑**：原地等。
   *
   * 这条和 `chaser` / `kiter` 的"往迷雾里搜"相反——那些是进攻方，
   * 该主动找目标；`flee` 是逃跑方，**没威胁就待着**才对。
   * 而且原地等能避免他在雾里乱逛，跑进玩家的包围圈。
   */
  if (c.foes.length === 0) {
    return { claim: { actions: [], reason: '看不见威胁，先不动' } };
  }
  const here = nearestFoeDist(c, c.unit.x, c.unit.y);
  /*
   * 被完全围住时（`here` 很小）也照样挑最远的落点——能退一步是一步。
   * 但不主动开火：逃跑的人不该停下来打。
   */
  const best = spotsOf(c)
    .map((sp) => ({ sp, score: nearestFoeDist(c, sp.x, sp.y) }))
    .sort((a, b) => b.score - a.score || a.sp.cost - b.sp.cost || a.sp.y - b.sp.y || a.sp.x - b.sp.x)[0];
  if (best && best.score > here) {
    return {
      claim: {
        actions: [{ type: 'MOVE', unitId: c.unit.id, x: best.sp.x, y: best.sp.y } as Action],
        reason: '离最近的人太近，往远处退',
      },
    };
  }
  return { claim: { actions: [], reason: '退无可退，原地等' } };
}

/**
 * `core:flee-east` —— **只往东边跑，不看敌人在哪**（2026-12-08 加）。
 *
 * 用途：3-4「追」的头目。用户原话：
 * 「一旦视野里有敌人或者挨打了就往东边跑。」
 *
 * ── 和 `flee` 的区别（这就是加它的理由）────────────────────────
 *
 * | | 往哪跑 |
 * |---|---|
 * | `flee` | **离最近敌人最远**的方向 —— 敌人在哪决定了他往哪 |
 * | **`flee-east`** | **东边**。你从南边压、从北边堵、从东边截，他都往东 |
 *
 * 用 `flee` 的问题：玩家只要"从东边压过去"，他就掉头往西跑，
 * **追的人反而被他带着跑圈**。3-4 就吃过这个亏。
 *
 * 换成固定方向之后，**玩家能预判了** —— 这才是"追"：
 * 你知道他要往哪去，所以你能**跑到他前面堵**，而不是跟在屁股后面。
 *
 * ── "什么时候开始跑" 不归它管 ──────────────────────────────────
 *
 * 这个 profile 只回答**"跑的时候往哪跑"**，不回答"什么时候开始跑"。
 * 后者交给关卡（开局就挂着它，等于"一直在跑"）——
 * 两件事混在一起写，以后想调"什么时候开始"就得改 AI。
 *
 * ── 怎么走 ────────────────────────────────────────────────────
 *
 * 每一步挑 **x 最大**（最靠东）的落点；同 x 时挑离现在最近、y 最接近的
 * （避免南北乱蹦）。**必须比现在更靠东才动**，否则原地等——那说明被堵死了。
 */
export function fleeEast(c: UnitAiCtx): UnitAiResult {
  /*
   * ① **射程内有人先开枪，打完再跑**（2026-12-08 并进来的）。
   *
   * 原本这是个单独的 profile（`core:flee-east-sniper`），
   * 用户看过之后说：「不要写成新AI，本来一直往东跑就只有这里能用上，
   * 就不要增加负担了，往东跑的单兵ai逻辑只需要一个。」
   *
   * 说得对 —— "往东跑"这个语义只服务这一关，拆成两个 profile 只是
   * 多一个要注册、要写用例、要记名字的东西，没有任何额外能力。
   * 现在合成一个：**能打就打，打不着就往东跑**。
   *
   * ── 为什么优先打"最东边"的 ────────────────────────────────────
   *
   * 他往东跑：**西边是追兵，东边才是挡路的**。
   * 如果挑最近的打（通常是屁股后面追上来的人），就会一路回头、
   * 一步也走不了 —— 那不是"跑"，是"原地挨打"。
   *
   * 打完这一发，下面接着走位 —— 所以"边打边跑"是同一次调用里完成的，
   * 不是"这一手只顾打、下一手才走"。
   */
  const inRange = attackableTargets(c.state, c.unit);
  if (inRange.length > 0) {
    const eastmost = inRange.reduce((a, b) => (b.x > a.x ? b : a));
    return {
      claim: {
        actions: [{ type: 'ATTACK', unitId: c.unit.id, targetId: eastmost.id } as Action],
        reason: `先打东边的 ${eastmost.type}`,
      },
    };
  }
  /*
   * ② **优先沿当前 y 一直往东**，不做无谓的横移。
   *
   * ── 为什么要加这一条（2026-12-08 实测）─────────────────────────
   *
   * 原来只挑"x 最大"的落点，看起来没问题，实际**堵不住**：
   * 兵挡在他正东边时，他会横移一格再往东，**照样绕过去**。
   * 玩家把 4 个骑兵铺满一列（走廊 4 行宽）也拦不住。
   *
   * 现在改成两段：
   *   ① 先看**同一条 y** 上有没有能往东走的格子 —— 有就走，**绝不横移**；
   *   ② 同一行彻底堵死了，才退而求其次挑"x 最大"的格子（绕路）。
   *
   * 效果：**铺满一列就能真的卡住他** —— 这正是"卡走位"的前提。
   * 如果 ② 也走不动，就原地等（让玩家打完）。
   */
  const spots = spotsOf(c);
  /* ① 同一行优先 */
  const sameRow = spots
    .filter((sp) => sp.y === c.unit.y && sp.x > c.unit.x)
    .sort((a, b) => b.x - a.x || a.cost - b.cost)[0];
  if (sameRow) {
    return {
      claim: {
        actions: [{ type: 'MOVE', unitId: c.unit.id, x: sameRow.x, y: sameRow.y } as Action],
        reason: '沿这一行往东',
      },
    };
  }
  /* ② 这一行堵死了，才考虑横移绕路 */
  const best = spots
    .map((sp) => ({ sp, score: sp.x }))
    .sort((a, b) => b.score - a.score || a.sp.cost - b.sp.cost || a.sp.y - b.sp.y)[0];
  if (best && best.sp.x > c.unit.x) {
    return {
      claim: {
        actions: [{ type: 'MOVE', unitId: c.unit.id, x: best.sp.x, y: best.sp.y } as Action],
        reason: '这一行走不通，绕一下',
      },
    };
  }
  /*
   * 东边彻底堵死了（走到头，或者整片都满了）。
   * **原地等，不往西跑** —— 那会让"堵路"失去意义。
   */
  return { claim: { actions: [], reason: '东边堵死了' } };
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
  return kiterWith(c, rankToughest);
}

/** `kiter` 的本体。`rank` 决定"射程边缘开火时先打谁" */
function kiterWith(c: UnitAiCtx, rank: TargetRank): UnitAiResult {
  /*
   * **看不见任何敌人时朝迷雾深处搜**（2026-12-06）。
   *
   * 不加这一条它会往地图角落里退：没敌人时 `nearestFoeDist` 是 `Infinity`，
   * 下面"往后撤"那段会把所有格子都比一遍，最后挑一个最远的角落。
   * 那是"后退"逻辑在空局面下的错误延伸——它本来该前进搜索。
   */
  if (c.foes.length === 0) return unexploredStep(c, '看不见任何敌人');
  /* ① 能打：挑"打完之后离敌人最近"的位置——这样既打了又尽量贴近战线 */
  const spots = [{ x: c.unit.x, y: c.unit.y, cost: 0 }, ...spotsOf(c)];
  let best: { spot: Spot; target: Unit; foeDist: number } | null = null;
  for (const spot of spots) {
    const hit = bestTarget(targetsFrom(c, spot), c.state, rank);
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
    const t = bestTarget(hereEco, c.state)!;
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
    const t = bestTarget(eco, c.state)!;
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
   * ④ 一个经济单位都没有：**按用户定的顺序退化**（2026-12-06）——
   *    「向着城市走（城市位置不被迷雾挡住）或向着迷雾深处搜索前进
   *     （无城市的时候只能这样了）」。
   *
   * 三级退化，缺一级它就会在某处站住不动：
   *   1. 有敌城 → 朝城走（城的位置不受雾挡，这条永远成立）；
   *   2. 没敌城、但看得见敌兵 → 追人；
   *   3. 什么都看不见 → 朝迷雾深处搜。
   *
   * 不这么做的话，经济单位一被清光这队兵就站着——玩家会以为 AI 坏了。
   */
  if (enemyCitiesByDistance(c).length > 0) {
    return approach(c, (_s, x, y) => nearestCityDist(c, x, y), '没有经济单位，朝敌城去');
  }
  if (c.foes.length > 0) {
    return approach(c, (_s, x, y) => nearestFoeDist(c, x, y), '没有经济单位也没城，转去追人');
  }
  return unexploredStep(c, '什么都没看见');
}

type Anchor = Pick<Spot, 'x' | 'y'>;

function anchorOf(value: unknown, fallback: Anchor, s: GameState): Anchor {
  const p = value as Anchor | undefined;
  return p && Number.isInteger(p.x) && Number.isInteger(p.y) &&
    p.x >= 0 && p.x < earthW(s) && p.y >= 0 && p.y < earthH(s) ? p : fallback;
}

function separation(a: Anchor, b: Anchor): number {
  return Math.abs(a.x - b.x) + Math.abs(a.y - b.y);
}

/** 两种警戒共用落点约束，只有巡逻兵还要限制射击目标所在区域。 */
function guardRoute(c: UnitAiCtx, patrol: boolean): UnitAiResult {
  const { state: s, unit: u, def } = c;
  if (underConstruction(u)) return { claim: { actions: [], reason: '施工中' } };
  const home = anchorOf(u.custom?.aiHome, u, s);
  const raw = u.custom?.aiLeash;
  const leash = typeof raw === 'number' && Number.isFinite(raw) && raw >= 0
    ? raw : Math.max(3, def.move + 1) + Number(patrol);
  const anchors = [home];
  let goal = home;
  if (patrol) {
    // 缺省沿离中线较远的轴向中场走。限制长度，让三个警戒圈在大图上仍相连。
    const dx = Math.floor(earthW(s) / 2) - home.x;
    const dy = Math.floor(earthH(s) / 2) - home.y;
    const stride = (delta: number) => Math.sign(delta) * Math.min(Math.abs(delta), 4 * Math.floor(leash));
    const fallback = Math.abs(dx) >= Math.abs(dy)
      ? { x: home.x + stride(dx || -home.x), y: home.y }
      : { x: home.x, y: home.y + stride(dy) };
    const end = anchorOf(u.custom?.aiPatrolTo, fallback, s);
    anchors.push(end, { x: Math.floor((home.x + end.x) / 2), y: Math.floor((home.y + end.y) / 2) });
    // 2026-12-18 第 8 节：巡逻往返按**自己的回合数**算（`seatTurn`）。
    // 以前是 `Math.floor((s.turn - 1) / span) % 2`，`span` 写死 ×2（两人局每交棒一次
    // turn+1 的假设）——3 人局里 turn 走得比自己的回合快，节拍对不上。
    const span = 1 + Math.ceil(separation(home, end) / Math.max(1, def.move));
    if (Math.floor(Math.max(0, (s.seatTurn?.[u.owner] ?? 1) - 1) / span) % 2 === 0) goal = end;
  }
  // 只读己方固定目标的状态。受损时回援，失守后按预设路线反扑。
  // 同格步兵不会冒充被毁的设施。是否能开火仍由当前视野和射程决定。
  let response: string | undefined;
  if (u.custom?.aiPost) {
    const post = anchorOf(u.custom.aiPost, home, s);
    const asset = c.allies.find(a => a.owner === u.owner && a.hp > 0 &&
      a.x === post.x && a.y === post.y && s.unitTypes[a.type]?.move === 0);
    if (!asset || asset.hp < s.unitTypes[asset.type]!.maxHp) {
      goal = asset ? post : anchorOf(u.custom.aiCounterTo, post, s);
      response = asset ? '回援据点' : '反扑缺口';
      anchors.push(goal, { x: Math.floor((home.x + goal.x) / 2), y: Math.floor((home.y + goal.y) / 2) });
    }
  }
  const distance = (p: Anchor) => Math.min(...anchors.map(a => separation(a, p)));
  const alarm = leash + effectiveRange(s, u) + (patrol ? 2 : 1);
  const nearby = c.foes.filter(f => distance(f) <= alarm);
  const ids = new Set((patrol ? nearby : c.foes).map(f => f.id));
  const spots = canMove(u) ? spotsOf(c).filter(p => distance(p) <= leash) : [];
  const move = (p: Anchor): Action => ({ type: 'MOVE', unitId: u.id, x: p.x, y: p.y });
  // 原地、低移动代价、坐标依次优先。走后接管层会按新视野重问。
  if (ids.size && !u.acted && isArmed(s, u)) {
    for (const p of [{ x: u.x, y: u.y, cost: 0 }, ...spots]) {
      const target = bestTarget(targetsFrom(c, p).filter(t => ids.has(t.id)), s);
      if (!target) continue;
      const actions: Action[] = separation(p, u) ? [move(p)] : [];
      actions.push({ type: 'ATTACK', unitId: u.id, targetId: target.id });
      return { claim: { actions, reason: '警戒射击' } };
    }
  }
  // 回援时可能要绕河，直线距离会让兵停在对岸。实际落点仍须可达且在警戒区内。
  let steps: Map<number, number> | undefined;
  if (response && !nearby.length && spots.length && separation(u, goal) > 1) {
    const tile = tileAtOn(s, EARTH, goal.x, goal.y);
    if (tile && terrainWalkableOn(def, tile, footprintOf(s, u))) {
      steps = new Map([[goal.y * earthW(s) + goal.x, 0]]);
      fillWalkSteps(c, steps, [[goal.x, goal.y, 0]]);
    }
  }
  const score = (p: Anchor) => nearby.length
    ? Math.min(...nearby.map(f => separation(p, f)))
    : steps ? walkStepsAt(c, steps, p.x, p.y) : separation(p, goal);
  const best = spots.sort((a, b) => score(a) - score(b))[0];
  if (best && score(best) < score(u)) {
    return { claim: { actions: [move(best)], reason: nearby.length ? '拦截' : response ?? (patrol ? '巡逻' : '归位') } };
  }
  return { claim: { actions: [], reason: '原地警戒' } };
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
  /* 通用（不看对方是什么兵，只认最近的/最近的城） */
  'core:sentry': c => guardRoute(c, false),
  'core:patrol': c => guardRoute(c, true),
  'core:chaser': chaser,
  'core:flee': flee,
  'core:marcher': marcher,
  'core:siege-runner': siegeRunner,
  'core:siege-chaser': siegeChaser,
  'core:kiter': kiter,
  'core:raider': raider,
  /*
   * 按价值索敌（2026-12-06，用户提的"更丰富的索敌选项"）。
   * 走路和 `chaser` 一样，只有"开火时先打谁"不同。
   */
  'core:sniper': sniper,
  'core:hunter': hunter,
  'core:finisher': finisher,
  'core:flee-east': fleeEast,
  /** `kiter` 的射程意识 + `sniper` 的索敌：远程兵最该有的样子 */
  'core:kiter-sniper': kiterSniper,
};

/** 地球这张图上的单位才会被这里的行为接管；其它图（太空/月球）暂不支持 */
export function coreUnitAiApplies(c: UnitAiCtx): boolean {
  return (c.unit.board ?? EARTH) === EARTH;
}
