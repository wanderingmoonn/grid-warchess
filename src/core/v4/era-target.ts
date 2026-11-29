/**
 * **目标代 `eraTarget`**（阶段 6 §22，2026-11-29 15:45）——决定层"该升到第几代"的选择器。
 *
 * ── 它回答什么 ────────────────────────────────────────────
 *
 * 用户 2026-11-29 15:28 定的口径：
 *
 * > 造经济单位不一定能加快升到**下一个**时代，但一定能加快升到**下 2 个乃至更高**时代，
 * > 以及增加每回合能造的军事单位数量。所以"为了升级攒钱"不是随时都要攒，
 * > **得看你要升到哪一个时代**。
 *
 * 所以"目标代"不是一个常数，是**这一局、这座城、还剩这么多手**的条件下，
 * "升到第几代再用新兵填满格子"总战力最高的那个。
 *
 * ── 枚举在服务层、选择在决定层（三层分工）───────────────────
 *
 *   服务层（`world`）只给"这一代要花多少、填满之后一格多强"——`eraLadder` 已经有；
 *   这里（`v4/era-target.ts`）只做**枚举 + 算总战力**，不读金币够不够之外的任何状态；
 *   真正"要不要按这个目标走"由 `decide` 决定。
 *
 * ── 怎么算 ────────────────────────────────────────────────
 *
 * 对阶梯上每一级 `k`：
 *
 *   兵数   = min(剩余手数 × 产兵格, 金 ÷ 单价)        ← 钱和格子双限（和 E-2-03 同一口径）
 *   总战力 = 兵数 × 这一代每格身价
 *
 * 取总战力最大的 `k`。**"升过头也亏"自动被表达出来**：
 * 代越高单价越贵，`金 ÷ 单价` 变小，兵数不够就会被比下去
 * （`DESIGN-UPGRADE-PER-CELL-2026-11-25.md` §3 那张表就是这个现象）。
 *
 * ── 为什么不用 `solveEconToEra` 来选目标 ──────────────────
 *
 * `project.ts` 里已经有 v3 的求解器（"以升到第 N 级为目标，先投经济再攒"），
 * 它回答的是**"每个目标代能做到什么"**（收入 / 经济兵数 / 实际到达代）。
 * 这里要回答的是**"哪个目标代最划算"**——两者的输入可以拼在一起，但**判断不同**：
 *
 *   · 求解器：给定目标，能不能到、路上要不要先投经济；
 *   · 这里：**该选哪个目标**。
 *
 * 所以这个文件**不重写求解器**。它只在"要不要攒钱"那一层（下一步 3a''）调用
 * `solveEconAll` —— 选了目标之后再问"路上要不要投经济"。
 */
import type { City, GameState } from '../types.ts';
import { cityTiles } from '../rules.ts';
import type { World } from './world.ts';

export interface EraTarget {
  /** 城 id（每一座城可以有不同的目标代） */
  cityId: string;
  /** 目标代（1 = 不升，留在当前代） */
  era: number;
  /** 从当前代升到目标代**累计**要多少金 */
  cost: number;
  /** 按这个目标，这几手能造出来的兵数 */
  troops: number;
  /** 这一层的"每格身价"（新一代最好兵的身价） */
  perCell: number;
  /** 总战力 = troops × perCell（三项里最大的那个） */
  worth: number;
  /** 所有候选（打点用，按 worth 从高到低） */
  options: Array<{
    era: number;
    cost: number;
    saveTurns: number;
    troops: number;
    perCell: number;
    worth: number;
    /** 累计升级费 ÷ 每手多赚的金 = 几手回本 */
    payback: number;
    /** 回本手数 ≤ 窗口手数（不成立就不是候选） */
    paysBack: boolean;
  }>;
}

/**
 * 选这座城的目标代。
 *
 * `left` 是"这一仗还剩几手"（`world.developLeft().left`）。
 * `perTurnIncome` 是"每手能收多少金"——**攒钱要花手数**，这一项不能省（见下面的注释）。
 * `slots` 是产兵格数（城格去掉站着人的）。
 */
export function pickEraTarget(
  s: GameState,
  world: World,
  city: City,
  left: number,
  gold: number,
  /** 每回合能收多少金（攒钱手数要用它；传 0 表示"完全攒不动"） */
  perTurnIncome = 0,
): EraTarget {
  const ladder = world.eraLadder(city);
  if (ladder.length === 0) {
    return { cityId: city.id, era: city.era ?? 1, cost: 0, troops: 0, perCell: 0, worth: 0, options: [] };
  }
  const slots = Math.max(
    1,
    /* 产兵格 = 城格，去掉站了人的（和 `decide.econCandidates` 同一个口径） */
    cityTiles(city).filter((p) => !s.units.some((u) => u.x === p.x && u.y === p.y)).length,
  );
  const nowWorth = ladder[0]!.worth;
  const nowGold = ladder[0]!.gold;
  const options = ladder.map((step) => {
    /*
     * **两种世界分开算，不能混**（2026-11-29 16:45 修）：
     *
     *   · 金已经够（`gold >= step.acc`）→ 这是"**现在就升**"的世界：
     *     兵数受"剩下的钱 ÷ 单价"和"格子 × 手数"双限；
     *   · 金还不够（`gold < step.acc`）→ 这是"**要先去攒**"的世界：
     *     攒钱要花掉 `(acc − gold) ÷ 每手收入` 手，**这几手不能造兵**，
     *     攒完剩下的手数才是能造兵的时间。所以：
     *
     *         可造手数 = left − 攒钱手数
     *         兵数     = min(可造手数 × 格子, 金能买几个)
     *
     * 第一版把"钱不够"直接算成 0 个兵，于是**穷的时候永远选"不升"**——
     * 而"不升"恰恰是"一辈子攒不起来"的原因（v4 手里有钱就造兵）。
     * 用户 15:28 要的正是把这条路径算进账里：**攒钱是要花手数的，花完还值不值**。
     */
    const affordable = gold >= step.acc;
    const saveTurns = affordable ? 0 : Math.ceil((step.acc - gold) / Math.max(1, perTurnIncome));
    const buildTurns = Math.max(0, left - saveTurns);
    const troops = affordable
      ? Math.min(Math.floor(left * slots), Math.floor((gold - step.acc) / Math.max(1, step.gold)))
      : Math.min(Math.floor(buildTurns * slots), Math.floor(gold / Math.max(1, step.gold)));
    /*
     * **回本闸**（阶段 6 §25，2026-11-29 17:40）：目标代得**在窗口内把自己赚回来**。
     *
     * 判据用的是比值，不用绝对刻度：
     *
     *     每格增量（金） = (这一代每格身价 − 现在每格身价) ÷ 现一代"一金换多少身价"
     *     回本手数       = 累计升级费 ÷ (每格增量 × 产兵格)
     *     不成立        = 回本手数 > 剩余手数（`left`）
     *
     * 这正是 v3 求解器里那条 `payback ≤ turnsLeft`（`project.ts` 的 `solveEconToEra`），
     * 当年就有，只是从来没被"选目标代"这一步用过。
     *
     * 实测来源（`E-2-01`）：2→3 代 360 金、一格只多 13 金/手、20 手窗口要 28 手才回本——
     * 没有这条闸，`eraTarget` 会把这笔**回不了本**的钱算进总战力。
     */
    const perGold = Math.max(1e-9, nowWorth / Math.max(1, nowGold));
    const gainPerCellGold = (step.worth - nowWorth) / perGold;
    const payback = gainPerCellGold > 0 ? step.acc / (gainPerCellGold * slots) : Infinity;
    return {
      era: step.era,
      cost: step.acc,
      saveTurns,
      troops,
      perCell: step.worth,
      worth: troops * step.worth,
      payback,
      /** 回本手数超过了窗口 → 这一代**不算候选**（不是"战力低"，是"回不了本"） */
      paysBack: step.acc === 0 || payback <= left,
    };
  });
  /* 当前代也要算进去（不升 = 第 0 个候选，`acc = 0`） */
  /* 只在"回得了本"的候选里选；全都不回本就退到"不升"（第 0 个） */
  const paying = options.filter((o) => o.paysBack);
  const best = [...(paying.length > 0 ? paying : [options[0]!])].sort((a, b) => b.worth - a.worth || a.cost - b.cost)[0]!;
  return {
    cityId: city.id,
    era: best.era,
    cost: best.cost,
    troops: best.troops,
    perCell: best.perCell,
    worth: best.worth,
    options: [...options].sort((a, b) => b.worth - a.worth || a.cost - b.cost),
  };
}
