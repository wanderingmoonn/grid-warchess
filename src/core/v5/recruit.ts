/**
 * **造兵**（2026-12-10 接上，**第一版是占位，不求正确**）。
 *
 * 用户原话：
 *
 * > 先把"造兵动作"接上，**随便接一个**，这些如何花钱、如何评价战力的问题
 * > 久久困扰设计各种 ai 的过程中，**或许要成为永恒的难题**，
 * > 列入项目待办里面，以后我会专门开一批窗口单独总结研究这 2 个问题。
 *
 * 所以这一版的目标只有一个：**让它能造出兵来**。
 * "该造几个、造什么、什么时候造"这三个问题**都没解决**，见下面每处的 ⚠️。
 *
 * ── 这一版采用的最笨规则 ─────────────────────────────────
 *
 * ```
 * 每座城：钱够 → 造「当前能造的最强战斗兵」→ 一直造到钱不够或格子满
 * ```
 *
 * **为什么"最强"而不是"最便宜"**：按 `unitWorthOfType`（身价）排，
 * 它已经有了，而且比"最便宜"更像人的选择。
 *
 * ── ⚠️ 三个已知的错（都是待办里那两个"永恒难题"）─────────
 *
 * | 错 | 说明 |
 * |---|---|
 * | **不看缺口** | 不管敌人来不来、兵够不够，只要有钱就造 |
 * | **不留钱** | 会把钱花光，造不起经济兵（`develop` 线排不上） |
 * | **战力结论不可靠** | 用 `unitWorthOfType` 选兵，而它是"单兵不可加"的 |
 *
 * 这三条**不是 bug，是"还没设计"**。修它们要先解决"如何花钱 / 如何评价战力"。
 */
import type { Action, City, GameState, PlayerId } from '../types.ts';
import type { World } from './world.ts';
import { utype, recruitSpawnCells } from '../rules.ts';
import { boardOf, EARTH } from '../board.ts';
import { unitWorthOfType } from './world.ts';

export interface RecruitPlan {
  actions: Action[];
  /** 每一笔造兵的理由（进日志） */
  logs: Array<{ cityId: string; unitType: string; gold: number; why: string }>;
}

export interface RecruitInput {
  s: GameState;
  me: PlayerId;
  world: World;
  /**
   * **这一手最多花多少金**。
   *
   * 传 `Infinity` = 有多少花多少（这一版就是这样）。
   * 以后要做"留钱发展"，就是把这个数调小——
   * 但**留多少、给谁留**是那三个待办问题之一，先不做。
   */
  budget?: number;
}

/**
 * **这一手造什么兵**。
 *
 * 按城循环：每座城独立判断"还能造几个"，因为**产兵格是每座城自己的**
 * （2×2 的城 = 4 格，被占住了就造不出来）。
 */
export function planRecruit({ s, me, world, budget = Infinity }: RecruitInput): RecruitPlan {
  const actions: Action[] = [];
  const logs: RecruitPlan['logs'] = [];
  /*
   * **还剩多少钱可花**。
   *
   * ⚠️ 不能用"初始金币 − 已花"：那是我们记账，和引擎的真实余额会差。
   * 直接用 `s.players[me].gold` 减掉"这一手已经提了的"，就够了。
   *
   * 为什么要减：`actions` 还没被执行，引擎的余额还没变，
   * 所以光读 `s.players[me].gold` 会让两座城都以为"钱全归我"。
   */
  const startGold = (s.players as Record<string, { gold?: number } | undefined> | undefined)?.[me]?.gold ?? 0;
  let left = Math.min(budget, startGold);

  /* 只考虑自己的、没变成废墟的城 */
  const cities = world.myCities.filter((c) => !c.ruined);

  /*
   * **这一手已经占掉的产兵格**（按格号）。
   *
   * ⚠️ 为什么必须有它：`affordableCombat` 查的是**此刻**的空位。
   * 同一手连造 4 个时，前 3 个已经把格子站了，第 4 个引擎会拒
   * "城市里已经站满了，先挪出位置"（实测抓到）。
   *
   * 所以每造一个，就把它将要站的格子记下来，后面的候选要把这些格让开。
   */
  const takenCells = new Set<number>();

  for (const city of cities) {
    if (left <= 0) break;

    /*
     * **循环造，直到造不动**。
     *
     * 为什么要循环：2×2 的城一回合能造 3~4 个（`S-012` 实测 3），
     * 一次只造一个会浪费产兵格——而 `PLAN-V4-PHASE6` 附录四十二实测
     * **v4 每手平均 2.8 个、用户 1.6 个**，都不是"每手 1 个"。
     */
    for (let guard = 0; guard < 8; guard++) {
      if (left <= 0) break;

      /*
       * **当前能造的最强战斗兵**。
       *
       * `affordableCombat(城, 钱)` 返回"钱够、且城里有空产兵格"的战斗兵，
       * 按价格升序。这里按身价重新排，取最高的。
       *
       * ⚠️ **必须排除水兵**：`affordableCombat` 会返回楼船/炮艇
       * （城边有点水就能造），它们身价高但只能在水上走。
       * v4 在这里翻过车（"2 代 + 24 个楼船"被算成最强）。
       */
      const w0 = boardOf(s, EARTH).w;
      const cands = world
        .affordableCombat(city, left)
        .filter((c) => {
          const d = utype(s, c.type);
          if ((d.domain ?? 'land') === 'water') return false; /* 陆军 AI 先不造船 */
          /* 扣掉这一手已经占掉的格之后，还有没有地方出兵 */
          return spawnCellsFree(s, city, c.type, takenCells, w0);
        })
        .map((c) => ({ ...c, worth: unitWorthOfType(s, c.type) }))
        .sort((a, b) => b.worth - a.worth || a.gold - b.gold);

      const pick = cands[0];
      if (!pick) break; /* 钱不够 / 格子满了 / 没兵种可造 */

      actions.push({ type: 'RECRUIT', cityId: city.id, unitType: pick.type });
      left -= pick.gold;
      /* 把它要站的那一格记下来，后面的造兵要让开 */
      const spawn = recruitSpawnCells(s, city.id, undefined, pick.type).find(
        (c) => !takenCells.has(c.y * w0 + c.x),
      );
      if (spawn) takenCells.add(spawn.y * w0 + spawn.x);
      logs.push({
        cityId: city.id,
        unitType: pick.type,
        gold: pick.gold,
        why: `钱够、有产兵格 → 造能造的最强的（身价 ${pick.worth.toFixed(3)}，${pick.gold} 金）`,
      });
    }
  }

  return { actions, logs };
}

/**
 * **每座城现在还能造几个**（只算"钱 × 格子"，不看缺口）。
 *
 * 留这个函数是给"以后要留钱"用的口子：调小返回值 = 少造几个。
 */
export function roomToRecruit(s: GameState, city: City, gold: number, type: string): number {
  if ((utype(s, type).domain ?? 'land') === 'water') return 0;
  return recruitSpawnCells(s, city.id, undefined, type).length === 0 ? 0 : Math.floor(gold / Math.max(1, utype(s, type).cost ?? 1));
}

/** 扣掉"这一手已占的格"之后，这个兵种还有没有地方出兵 */
function spawnCellsFree(
  s: GameState,
  city: City,
  type: string,
  taken: ReadonlySet<number>,
  w: number,
): boolean {
  return recruitSpawnCells(s, city.id, undefined, type).some((c) => !taken.has(c.y * w + c.x));
}
