import { terrainPassable } from '../terrain-defs.ts';
import { surfaceTerrain } from '../bridges.ts';
/**
 * **决定层**：这一段时间做什么、做到什么时候、为什么。
 *
 * ── 它只准交出 `Decision` ────────────────────────────────────
 *
 * 不许输出"进攻意愿 +40"这种东西。加一项分，等于把"要不要打"这个问题
 * 摊进一张谁也读不懂的表里；而"这三回合先发展，第 20 手之前不开战"是
 * 一句能被人反驳的话——错了能改，含糊的分只能调参。
 *
 * ── 决定有期限 ──────────────────────────────────────────────
 *
 * `untilTurn` 是硬要求。没有期限的决定会悄悄变成常数，然后没人记得它是谁写的。
 */
import type { World } from './world.ts';
import type { City } from '../types.ts';
import type { BandTask, Decision, TakeoverStage, UpgradeCandidate, V4Memory } from './types.ts';
import { econPaybackTurns, pickEraTarget, type EraTarget } from './era-target.ts';
import { incomeNow } from './project.ts';
import { unitWorth, upgradedCity } from './world.ts';
import { unitInLayerOn, cityTiles, effectiveStats, previewAttack, utype } from '../rules.ts';

import { boardOf, EARTH } from '../board.ts';
import { tileAtOn } from '../query.ts';
import { upgradeTargetOf } from '../era-routes.ts';
import type { GameState } from '../types.ts';
import { v4Env, v4Say } from './env.ts';

/**
 * 沿用上一条理由时加一个标记（D6）。
 *
 * 原来是 `${prev.reason}（沿用）` 直接拼——理由每手都被沿用一次，于是字符串长成
 * "先守（沿用）（沿用）（沿用）…"，回放里三十手后就读不出原句了。
 * 现在先把已有的后缀去掉再拼，永远只有一个。
 */
function inherit(reason: string): string {
  return `${reason.replace(/（沿用）$/, '')}（沿用）`;
}

/** 还没挂"钱怎么花"的决定（`withSpend` 的入参形状） */
type BareDecision = Omit<Decision, 'spend'>;

/**
 * 给决定挂上"这一段钱怎么花"（D1，2026-11-25）。
 *
 * ── 它是搬家，不是改判据 ─────────────────────────────────────
 *
 * 下面三条二值判断原来写在入口 `ai-v4.ts` 的造兵那一段，判据一个字没改：
 *
 *   · `saving`     ：接管废墟、且不在清场段 → 一分不花（那笔钱是重建费）；
 *   · `preferEcon` ：在攒钱之外，只要"在发展"或者"看不见敌人" → 先补经济；
 *   · `needArmy`   ：看不见敌人 **并且** 在发展期 → 一个战斗兵都不造。
 *
 * 原样搬过来，所以 **33 道题的读数必须一字不变**。变了就是搬错了，不准顺手"修"。
 *
 * ── 为什么必须在决定层 ──────────────────────────────────────
 *
 * 这是"作战方式"的一部分：在打、在守、在发展，钱的用法不同。放在动作选择器里，
 * "这一手为什么没造兵"就只能翻代码行；放在这里，它和"打谁、管到第几手"是同一句话。
 *
 * ── 为什么 `cap` 要在这里算 ─────────────────────────────────
 *
 * 重建费那份钱是**决定的一部分**（"攒够 248 再进城"），不是采购时临时想起来的数。
 * 约束层只负责把它传给打分层，不再自己算第二遍。
 */
/**
 * **编队还缺几个人**（W3.6 第 5 步）：在编队的编制之和 − 现在还活着的人数。
 *
 * 只数"已出发"的队：收拢中的队本来就按编制在补，不该再喊缺人（否则永远在补兵）。
 */
function bandGap(s: GameState, mem: V4Memory | undefined): number {
  return (mem?.bands ?? [])
    .filter((b) => (b.state ?? 'forming') === 'marching')
    .reduce((n, b) => {
      const alive = b.unitIds.filter((id) => s.units.some((u) => u.id === id)).length;
      return n + Math.max(0, (b.want ?? b.unitIds.length) - alive);
    }, 0);
}

/**
 * **威胁档（带时间回差的锁存）**（阶段 6 §27，2026-11-29 18:10）。
 *
 * ── 三档怎么定义 ─────────────────────────────────────────
 *
 *   档位    | 判据（`eta` = 最近的敌人几手能摸到我的城）        | 效果
 *   --------|--------------------------------------------------|-----
 *   impact  | `eta ≤ 2`                                         | 不许攒，且这一手转守
 *   near    | `eta ≤ left × 0.5`                                | 不许攒
 *   far     | 其余                                              | 可以攒
 *
 * ── 为什么要锁存（用"连续 2 手"当回差）───────────────────
 *
 * `min(foeEta)` 是尖峰信号：一个敌兵走一步掉两格、被打死跳回十几。
 * 实测 919 的 T15/T17/T19 是 **6 / 4 / 12**，而阈值是 10——一手越过一手不越过，
 * 攒钱被切成 3 段（附录二十七）。
 *
 * `foeEta` 没有可比刻度（"6 和 4 差多少"取决于你还剩几手），所以回差不用数值差、用**时间**：
 *
 *   · **升档立刻生效**（危险信号宁可早报）；
 *   · **降档要连续 2 手**（"敌人走远了"经常只是它走了一步，等一手再确认）。
 *
 * 这和 `pickWithHysteresis` 是同一个思想：**同一个信号，噪声跨不过去，真变化跨得过去。**
 */
/**
 * **预测伤害：几手之后，我的城会挨多少刀、撑不撑得住**
 * （用户 2026-11-29 18:17 定的口径，替代此前的 `min(foeEta)` 与"到达敌兵数"）。
 *
 * ── 为什么换 ──────────────────────────────────────────────
 *
 * · `min(foeEta)` 是**尖峰信号**：敌人走一步掉两格、被打死跳回十几（919 实测 4/6/12 反复跳），
 *   加多少回差都会被切碎（附录二十八）。
 * · "到达的敌兵数"仍是**数量**，回答不了"顶不顶得住"——5 个民兵和 5 个坦克是一个计数。
 *
 * 用户原话：**应该估算 xx 回合后我方城市受到的伤害**。
 *
 * ── 用什么算 ──────────────────────────────────────────────
 *
 * `world.cityStand(city).incoming` —— **每一轮砸在城上的伤害，下标 0 = 第 1 轮**。
 * 这是全项目唯一一份"守不守得住"的算术（`CityStand`），已经包含：
 * 谁带枪、走几手到、每次砸多少、打不动的被剔除。这里**只做加法，不重新建模**。
 *
 * ### 三档（量纲全是"血"，没有新系数）
 *
 *   档位   | 判据                                  | 效果
 *   -------|---------------------------------------|-----
 *   impact | 未来半窗口的伤害 ≥ 城血（这几手内会塌）| 不许攒，转守
 *   near   | 剩下的血 ≤ 城血的一半                  | 不许攒
 *   far    | 剩下的血 > 城血的一半                  | 可以攒
 *
 * **为什么这个量不抖**：血是**单调下降**的。敌人走一步，总伤害基本不变（只是提前一两轮），
 * 档位不会像 Eta 那样翻倍；敌人真被打死，`incoming` 才掉——那**本身就是真变化**。
 * 所以**不需要回差锁存**，每手直接算就行。
 */
export interface ThreatView {
  /** 未来半个窗口内砸在城上的总伤害 */
  dmgSoon: number;
  /** 城血 − dmgSoon（可以是负数） */
  dmgLeft: number;
  /** 城现在有多少血 */
  cityHp: number;
  tier: 'far' | 'near' | 'impact';
}

export function threatViewOf(world: World, left: number): ThreatView {
  /*
   * ⚠️ **窗口不能用 `developTurns`**（阶段 7 §5，2026-11-30 00:55）。
   *
   * 试过传 `developTurns()`（城守得住 → 48 手），结果 `48 × 0.5 = 24 手`，
   * 这么长的窗口里**任何一点骚扰都会累加成"城必塌"**——实测 `E-2-01` 从 T5 起就报
   * `impact（预测挨 73 / 城血 63）`，把 `invest` 全天关掉。
   *
   * 威胁要看的是"**接下来这几手会不会被打破**"，那个尺度是**敌人走过来要几手**，
   * 不是"我还能发展几手"。所以这里用它自己的尺度：**最近的敌人几手能到**。
   * 来不了（`Infinity`）→ 用一个小窗口（4 手）看现有火力。
   */
  const eta = world.cities.length > 0 ? Math.min(...world.cities.map((c) => c.foeEta)) : Infinity;
  const horizon = Number.isFinite(eta) ? Math.max(2, Math.ceil(eta)) : 4;
  const half = Math.max(1, Math.min(Math.floor(left * 0.5), horizon));
  let worst: ThreatView | undefined;
  const rank = (t: ThreatView['tier']): number => (t === 'far' ? 0 : t === 'near' ? 1 : 2);
  for (const city of world.myCities) {
    const st = world.cityStand(city);
    let dmgSoon = 0;
    for (let r = 0; r < half && r < st.incoming.length; r++) dmgSoon += st.incoming[r] ?? 0;
    const hp = Math.max(1, city.hp);
    const dmgLeft = hp - dmgSoon;
    const tier: ThreatView['tier'] = dmgSoon >= hp ? 'impact' : dmgLeft <= hp * 0.5 ? 'near' : 'far';
    const v: ThreatView = { dmgSoon, dmgLeft, cityHp: hp, tier };
    /* 取**最危险**的那座城（档位高的优先，同档取剩血少的） */
    if (!worst || rank(tier) > rank(worst.tier) || (rank(tier) === rank(worst.tier) && dmgLeft < worst.dmgLeft)) {
      worst = v;
    }
  }
  return worst ?? { dmgSoon: 0, dmgLeft: 1, cityHp: 1, tier: 'far' };
}

/**
 * **升到某一代要多少金**（累计）。
 *
 * 直接读那座城的阶梯（`world.eraLadder`），**不另外维护一张价目表**——
 * 扩展包改价时这里自动跟着走。
 * 那一代不存在（还没开那个包 / 已封顶）→ `undefined`。
 */
function ladderCostOf(world: World, city: City, era: number): number | undefined {
  const step = world.eraLadder(city).find((x) => x.era === era);
  return step ? step.acc : undefined;
}

/**
 * **双阈值锁存**：在"每手重算"和"锁死不动"之间取一个带滞后的中间态
 * （用户 2026-11-29 17:50 定的形状）。
 *
 * ── 为什么不能只用一个阈值 ────────────────────────────────
 *
 * 单阈值两边都不对：
 *   · **锁死** → 局面变了也不改，攒一半才发现攒不完；
 *   · **每手重算** → 在相邻两代之间抖，**抖的代价是钱**：
 *     实测 919 的 T15 攒到 820、只差 300 就升 4 代，T17 却切去造兵把 645 花光
 *     （阶段 6 附录二十六 §26.4）。
 *
 * ── 锁存器怎么工作 ─────────────────────────────────────
 *
 * 打分用**每金能换多少战力**（比值，刻度无关）：
 *
 *   score(k) = 这一代的总战力 ÷ 这一代要花的升级费
 *
 * 现役目标是记忆里 `eraPlan` 立的那个。三种动作：
 *
 *   · 有候选 `score ≥ 现役 score × (1 + UP)`     → **换上去**（升阈值高，防抖）
 *   · 现役 `score ≤ 最好候选 score × (1 − DOWN)` → **放掉**（降阈值低，防死锁）
 *   · 中间这一带                                 → **保持不动**，继续按现役攒
 *
 * `UP = DOWN = 0.25` 的来历：相邻两代的总战力在临界点上只差约 0.4%（§24.4 实测 23.9 vs 23.5），
 * 25% 的回差远大于这个噪声，**噪声跨不过去；真变化（差一倍以上）跨得过去**。
 * 两个数相等不是巧合——回差是"同一个尺子上的宽度"，不对称反而会让某一侧更容易抖。
 */
const ERA_HYSTERESIS = 0.25;

function pickWithHysteresis(
  targets: EraTarget[],
  mem: V4Memory | undefined,
): EraTarget | undefined {
  if (targets.length === 0) return undefined;
  const score = (t: EraTarget): number => t.worth / Math.max(1, t.cost);
  const rank = [...targets].sort((a, b) => score(b) - score(a));
  const top = rank[0];
  const prev = mem?.eraPlan;
  const incumbent = prev
    ? targets.find((t) => t.cityId === prev.cityId && t.era === prev.targetEra)
    : undefined;
  /* 没有现役目标（或现役已经被筛掉了：城没了 / 升到了）→ 直接用最好的 */
  if (!incumbent || !top || top.cityId === incumbent.cityId && top.era === incumbent.era) return top;
  const up = ERA_HYSTERESIS;
  if (score(top) >= score(incumbent) * (1 + up)) return top; /* 明显更好：换 */
  if (score(incumbent) <= score(top) * (1 - up)) return top; /* 现役明显更差：放 */
  return incumbent; /* 中间带：不动 */
}

function withSpend(s: GameState, world: World, d: BareDecision, mem?: V4Memory): Decision {
  /*
   * **"看不见敌人"要把能开火的建筑算进去**（2026-11-26，P-2-01 逼出来的）。
   *
   * `foeCombat` 只数 `combat` 类；箭塔/炮台是 `building` 类。对手只摆防御建筑时，
   * v4 会认为天下太平 → `econOnly` → **只造经济兵，再也不造军队**（P-2-01 实测：
   * 第一队 10 个人死在炮台下，之后 17 手一个战斗兵都没造）。
   * 会打人的建筑和会打人的兵，在"要不要留钱造兵"这个问题上没有区别。
   */
  const noFoe =
    world.foeCombat.length === 0 &&
    !s.units.some((u) => {
      if (u.owner === world.me) return false;
      const d2 = utype(s, u.type);
      return d2.category === 'building' && (d2.atk ?? 0) > 0;
    });
  const gold = s.players[world.me]?.gold ?? 0;
  const keep = d.untilTurn;

  /*
   * ══════════════════════════════════════════════════════════════════════
   * **守城时，如果有打空的城还差钱重建 → 这一手不采购**
   * （阶段 8 问题 b，2026-12-01）
   *
   * 上面 `decide` 的 1.25 段已经把决定做成 `defend`（守军、走位一律不变），
   * 这一段的**全部职责**是把钱封住：`save` + `cap = 金 − 重建费`。
   *
   * 为什么必须在这里而不是在上游判断"该不该守"：
   * 守城这件事本身**不花钱**（人在动、不造兵），花钱的只有采购。
   * 所以"守"和"攒钱"**不冲突**——冲突的只是"守的时候顺手造兵"。
   * 拆开之后两边都对：城照样守，重建费也攒得住。
   *
   * 判据和 1.25 段是同一份（`world.ruins` + `ruinCost` + 付不起），不另算一遍。
   * ══════════════════════════════════════════════════════════════════════
   */
  if (d.kind === 'defend' && world.ruins.length > 0) {
    /*
     * **付得起的时候也要留**（2026-12-01，实测踩的第二脚）。
     *
     * 第一版写的是"钱够了就不攒（那时应该是 `takeover` 了）"。`R-1-01` 实测不成立：
     * T5 金 640 ≥ 203，于是这一手不封钱 → `army` 模式又买了一个火枪 →
     * T7 只剩 460 → 再买 → 占城时刚好够，**但整个过程的钱一直在往兵上砸**。
     *
     * 真正该做的是：**只要还有一座打空的城没接，这一手就不采购**。
     * "钱够了要不要去接"是 `takeover` 的判断，不是这一段的判断——
     * 这一段只回答"花钱"这一件事。
     */
    let need = 0;
    for (const ruin of world.ruins) {
      /*
       * ⚠️ **不看 `ruinThreats`**（2026-12-01 实测踩的）。
       *
       * `R-1-01` 里 c2 打空时，城下还剩 2 个戟兵（`u10/u11`）——`ruinThreats` 有值，
       * 于是这里跳过、不算攒钱；可那两个守军**前线正在打**，不需要老家这边花钱。
       *
       * 正确的判断只有一件：**这笔重建费迟早要花**。
       * "废墟上有没有敌人"是 `takeover` 的 `clear` 段管的（前线去打），不是"要不要攒钱"管的。
       */
      const cost = world.ruinCost(ruin);
      if (need === 0 || cost < need) need = cost;
    }
    if (need > 0) {
      const cap = Math.max(0, gold - need);
      return {
        ...d,
        spend: {
          mode: 'save',
          cap,
          untilTurn: keep,
          why: `守 ${d.cityId ?? ''} 的同时留 ${need} 金重建打空的城：这一手最多花 ${cap}（现有 ${gold}）`,
        },
      };
    }
  }

  /* ① 攒钱：接管废墟、还在 save 或 enter 段（clear 段要打仗，照花） */
  if (d.kind === 'takeover' && d.stage !== 'clear') {
    const ruin = d.cityId ? s.cities.find((c) => c.id === d.cityId) : undefined;
    const cost = ruin ? world.ruinCost(ruin) : 0;
    const cap = Math.max(0, gold - cost);
    /*
     * `enter` 段也归 `save`：钱虽然够了，但这一手的钱是**留给重建费**的，
     * 花掉就进不了城。所以模式不改（行为一个字不动），只把理由写清楚——
     * 面板上不该出现"钱够了还在攒钱"这种自相矛盾的话。
     */
    return {
      ...d,
      spend: {
        mode: 'save',
        cap,
        untilTurn: keep,
        why:
          d.stage === 'enter'
            ? `钱够了，这一手的 ${cost} 金留给重建费，不采购（现有 ${gold}）`
            : `攒 ${cost} 金重建，这一手最多花 ${cap}（现有 ${gold}）`,
      },
    };
  }

  /*
   * ①.5) **架桥期的钱**（W4-4d-3，2026-11-26）。
   *
   *   · `seize`：先头部队要去占岸 → 钱**只买战斗兵**（不铺经济）；
   *   · `build`：工兵已经上来了 → **把桥钱留住**，其余不花（`save`）。
   *     不这么办的话，钱会在"占岸"那几手全变成兵，工兵到了岸边一分钱都没有
   *     （临时验证：300 金到第 10 手已经 0，桥一格没铺）。
   */
  if (d.kind === 'bridge' && d.bridge) {
    const city = s.cities.find((c) => c.id === d.bridge!.cityId);
    const cost = city ? (world.bridgeOutlook(city).cost?.gold ?? 0) : 0;
    const gold = s.players[world.me]?.gold ?? 0;
    if (d.bridge.stage === 'build' && cost > 0) {
      const cap = Math.max(0, gold - cost);
      return {
        ...d,
        spend: { mode: 'save', cap, untilTurn: keep, why: `留 ${cost} 金架桥，这一手最多花 ${cap}（现有 ${gold}）` },
      };
    }
    return {
      ...d,
      spend: { mode: 'army', untilTurn: keep, why: '架桥：先头部队先去占岸，钱只买战斗兵' },
    };
  }

  /*
   * **② 前面插一条：编队缺员时，先补兵**（W3.6 第 5 步，2026-11-26）。
   *
   * "采购认编队"落在这一句上：编队报的缺口（编制 − 现在几个人）不为零，说明前线有人
   * 在死、后面没人接。这时候还按"先经济、再补兵"排，等于看着它打光。
   *
   * 只改**排序**（经济兵让位给战斗兵），不加任何系数：缺口是数出来的，
   * 有缺口就先兵，没缺口照旧走原来的模式。
   */
  if (d.kind === 'expand' && bandGap(s, mem) > 0) {
    return {
      ...d,
      spend: {
        mode: 'army',
        untilTurn: keep,
        why: `编队还缺 ${bandGap(s, mem)} 个人，先补兵（不先铺经济）`,
      },
    };
  }

  /*
   * **①.5 为升级攒钱**（阶段 6 §22 / 3a''，2026-11-29 16:20）。
   *
   * ── 分工（这里踩过一次，写清楚）──────────────────────────
   *
   * 决定层能算的：**有没有值得攒的目标**（`pickEraTarget` 选代）、**攒不攒得回来**（钱 ÷ 收入）。
   * 决定层**算不了**的：**经济名额是不是铺满了**——那是计划层 `planEconPosts` 的结果
   * （`econPlan.next` 为空才算满）。第一版我在决定层用 `world.econSpots()` 判，
   * 那是**整张图的候选格**（412 格），永远不为空 → 条件永远不成立（实测 16:30）。
   *
   * 所以这里只输出**意愿**：`mode: 'invest'` + 目标代与还差多少。
   * 计划层拿到之后**再判**"这一刻经济岗还空着没有"：
   * 有 → 降级成 `econThenArmy`（先铺经济）；没有 → 真的攒钱。
   * 这是"价格与可行性属于计划层"那条纪律的同一件事。
   */
  if (d.kind !== 'defend') {
    /*
     * **用"还能安稳发展几手"，不是"走到敌城几手"**（阶段 7 §5，2026-11-30 00:40）。
     *
     * 原来读 `world.developLeft().left`——那是"我的兵走到敌城要几手"，
     * 在没敌人的发展局里也被算成 9 手，于是"攒钱 / 升级"全被判成来不及（附录四十三）。
     * 见 `world.developTurns()` 的注释。
     */
    const left = world.developTurns();
    const income = incomeNow(s, world);
    /*
     * **威胁闸**（阶段 6 §25，2026-11-29 17:40）：敌人来来得及，就不攒钱。
     *
     * 只判 `kind !== 'defend'` 是不够的——`S-009` 里 9 个敌兵在 **5 格外**压过来时，
     * `kind` 还是 `expand`/`press`，v4 照样去攒钱，一手兵都不造（`recruited = 0`）。
     *
     * 判据：**敌人最快几手能摸到我这城**（`world.cities[].foeEta`，现成的）≤ `left × 0.5`
     * → 这一期不许攒（落回原来的分支，该造就造）。
     *
     * 0.5 是"还有一半以上时间要打"的意思，和 `EARLY_LEAD = 3`（"提前几手召回"）
     * 同一个道理，不是新系数。**它是比值（手数 ÷ 手数），扩展包不影响。**
     */
    /* 威胁：**预测城伤**（见 `threatViewOf`） */
    const threat = threatViewOf(world, left);
    /*
     * ══════════════════════════════════════════════════════════════
     * **`invest` 的双阈值锁存**（阶段 7 §A.5，2026-11-30 08:50）
     *
     * ── 病：`spend.mode` 每手重算 → 一有风吹草动就切走 ──────
     *
     * 实测（919，附录 A.3）：
     *
     *     T7  spend=invest   为升到第 3 代攒钱：还差 186 金
     *     T10 spend=army     ← 切走，攒的钱花掉
     *     T11 spend=invest   重新开始攒（从 0）
     *     T14 spend=econThenArmy ← 又切走
     *
     * 钱永远攒到 20~50 就被花光，到不了 360。**这和"目标代抖"是同一个病**
     * （附录二十七），只是这次抖的是**花钱模式**。
     *
     * ── 双阈值：宽的那个管正常，窄的那个管生死 ──────────────
     *
     * **继续攒**（不许切走）需要同时满足：
     *   · 没有城 `defensible !== 'hold'`       ← 守得住（用户的定义：骚扰不算结束）
     *   · `threat.tier !== 'impact'`           ← 这几手城不会塌
     *   · 承诺期没到（`turn <= untilTurn`）
     *   · 目标代还没达到
     *
     * **放弃**：上面任一条不成立。
     *
     * **`near` 这一档故意不放弃**——这就是回差。
     * 骚扰级别（near）**不该打断攒钱**，只有 `impact`（会塌）才打断。
     * 这正是用户 2026-11-30 00:01 那句"**判断来的只是骚扰，就造多少兵对策，
     * 剩下的钱继续基建**"落到代码上的样子。
     *
     * ── 为什么要两个判据（`defensible` 和 `threat`）──────
     *
     * 它们回答的问题不一样，**都是现成的、都不引入新系数**：
     *   · `defensible(...).state`：**现有守军 + 产能能不能顶住**（长期）；
     *   · `threat.tier == 'impact'`：**未来半窗口会不会被打塌**（近期）。
     * 只要一个说"撑不住"，就放弃。
     */
    const live = mem?.investPlan ?? null;
    /*
     * 承诺绑在第一座还活着的城上。**不按"最近的城"挑**——
     * 城位置是事实，每手重挑会让承诺来回换城（和 `econHome` 那个坑同构）。
     */
    const liveCity = live ? world.myCities.find((c) => !c.ruined) : undefined;
    const cityEra = liveCity ? (liveCity.era ?? 1) : 99;
    const holdAll = world.myCities.every((c) => !c.ruined && world.defensible(c).state === 'hold');
    /*
     * **放弃 ≠ 清空**（2026-11-30 09:00，这一条是实测逼出来的）。
     *
     * 第一版：任一条件不成立就 `invested = null`，于是 `investPlanMemo` 把记忆清成了 `null`，
     * **下一手要从零重新立承诺**（`since` 重置、承诺期重算）。
     * 实测 `E-2-01`：T2 放弃 → T3 承诺=无 → T6 又立一个 → T7 又没了，一直在原地打转。
     *
     * 现在：**只在承诺期到了、或目标达成了才作废**；
     * 中途被"守不住 / impact"打断时，承诺**留着**（`since` / `untilTurn` 不动），
     * 威胁一过去就自动接着攒——那正是用户说的"顶住骚扰，剩下的钱继续基建"。
     *
     * 作废条件（真该重来的）：
     *   · `s.turn > live.untilTurn`（承诺期到）
     *   · `cityEra >= live.targetEra`（已经升到了）
     *   · 没有活城了
     *
     * 暂停条件（这一手不许攒，但承诺还在）：
     *   · 有城 `state !== 'hold'`
     *   · `threat.tier === 'impact'`
     */
    const expired = !live || !liveCity || s.turn > live.untilTurn || cityEra >= live.targetEra;
    const canSpend = holdAll && threat.tier !== 'impact';
    const invested = !expired && canSpend ? live : null;

    if (invested) {
      /*
       * **沿用承诺**：不再重算"哪一代最优"，直接按上一次立的目标攒。
       * 这正是 `eraPlan` 的做法（附录二十七），只是这次锁的是"花钱模式"。
       */
      const need = Math.max(0, (ladderCostOf(world, liveCity!, invested.targetEra) ?? 0) - gold);
      const turnsNeeded = need / Math.max(1, income);
      return {
        ...d,
        spend: {
          mode: 'invest',
          targetEra: invested.targetEra,
          cap: ladderCostOf(world, liveCity!, invested.targetEra) ?? gold,
          untilTurn: invested.untilTurn,
          saveTurns: turnsNeeded,
          payback: econPaybackTurns(world),
          why: `沿用第 ${invested.since} 手立的承诺：为升到第 ${invested.targetEra} 代攒钱（还差 ${Math.round(need)} 金，约 ${Math.ceil(turnsNeeded)} 手，管到第 ${invested.untilTurn} 手）`,
        },
      };
    }

    if (left > 0 && income > 0 && threat.tier === 'far') {
      const targets = world.myCities
        .filter((c) => !c.ruined)
        .map((c) => pickEraTarget(s, world, c, left, gold, income))
        .filter((t) => t.era > (world.myCities.find((c) => c.id === t.cityId)?.era ?? 1));
      const best = pickWithHysteresis(targets, mem);
      if (best) {
        const need = Math.max(0, best.cost - gold);
        const turnsNeeded = need / income;
        if (need > 0 && turnsNeeded <= left) {
          return {
            ...d,
            spend: {
              mode: 'invest',
              /* 这一期锁在哪个目标代上（记忆层靠它判断"是不是同一个承诺"） */
              targetEra: best.era,
              /* 攒到多少个金币为止：目标代的累计费用 */
              cap: best.cost,
              untilTurn: keep,
              /* 两个手数交给计划层比大小（见 `SpendPlan.saveTurns/payback`） */
              saveTurns: turnsNeeded,
              payback: econPaybackTurns(world),
              why: `为升到第 ${best.era} 代攒钱：还差 ${Math.round(need)} 金，每手 ${Math.round(income)}，约 ${Math.ceil(turnsNeeded)} 手（窗口 ${left} 手）`,
            },
          };
        }
      }
    }
  }

  /* ② 在发展、或者根本看不见敌人 → 先补经济 */
  if (d.kind === 'expand' || noFoe) {
    /*
     * 看不见敌人 + 发展期 → **连一个战斗兵都不造**。
     *
     * 这条是 S-015 逼出来的：不造经济兵就长不大；但"有钱就造兵"更糟
     * （v1 在一条人烟的题上花 367 金造了 5 个战斗兵）。攒下的钱会在
     * 真要打的时候变成兵——那时候 `mode` 就不是这个了。
     */
    if (noFoe && d.kind === 'expand') {
      return {
        ...d,
        spend: {
          mode: 'econOnly',
          untilTurn: keep,
          why: '发展期且看不见敌人：只补经济，一个战斗兵都不造',
        },
      };
    }
    return {
      ...d,
      spend: {
        mode: 'econThenArmy',
        untilTurn: keep,
        why: noFoe
          ? '看不见敌人，但这个决定不是"发展"（正在清场/接管）：先经济，再补战斗兵'
          : '在发展期但看得见敌人：先经济，没有空岗再补战斗兵',
      },
    };
  }

  /* ③ 在打 / 在守：钱只买战斗兵，买不起就攒 */
  return {
    ...d,
    spend: {
      mode: 'army',
      untilTurn: keep,
      why: '在打或在守：钱只买战斗兵，买不起就攒着',
    },
  };
}

/**
 * 把"钱怎么花"和"要不要升代"一起挂到决定上（D4a）。
 *
 * 为什么统一成一个出口：这两个字段都**必须每个 `return` 都有**，漏一个就是
 * "沿用了决定、忘了沿用升级"的默认值 bug。让唯一入口来挂，漏不掉。
 */
/**
 * **每队一条任务**（W3.6 第 3c 步，2026-11-26）。
 *
 * 决定层的输出原来只有一个"全局类型"，于是一次类型切换（打 → 发展）就只能把所有人
 * 重建成一支队伍，正在攻城的编队被叫回家（S-001 第 8/10/18 手来回走了 20 手）。
 *
 * 现在对**每一支在编的编队**交一条任务，规则只有四条：
 *   · 守：所有在打敌城的队，任务先标成"守这座城"（走不回去的，计划层会退回进攻）；
 *   · 接管：只有冲着这座废墟去的队改任务（清场段照打、攒钱/入驻段守着）；
 *   · 打 / 发展：目标还是敌城就继续打它自己的城——**发展只管钱和后方，不改前线的任务**；
 *   · 目标已经不是敌城（被打下 / 变废墟 / 丢了）→ 这队没有任务，交给计划层收编。
 *
 * 注意这里只写**意图**：`hold` 不代表它真的走得到，可不可行是计划层的事
 * （`DESIGN-LANES-WAVES` §0 的分工：选择在决定层、可行性在计划层）。
 */
/**
 * **记忆里："这座城附近最近还有敌人吗"**（阶段 5 §2.1b）。
 *
 * 只回答一个布尔，**不回答"敌人在哪一格"**——这是 `V4Memory.unitSeen` 的红线：
 * 记录里的坐标是**旧位置**，拿它算距离、算战力会比"不知道"更错。
 *
 * 只算**敌方的战斗兵**：预警问的是"能打的兵"，一支路过的经济兵不该让守势续期。
 *
 * 「最近」不拍数字：同一条记录，从它**最后被看见的位置走回这座城要几手**
 * （`world.marchTurns`，和 `defensible` 量敌人用的是同一把尺），
 * 在这之内算还有效；走得到的这段时间本来就是它追过来的时间。
 *
 * 再加一道**上限 `DECIDE_HORIZON`**：这条记忆唯一的作用是"这一次决定的守势先别撤"，
 * 而这一次决定最多管一个决定期。敌人一个决定期都走不到城的，留着它只会让守势无限续期
 * （`R-1-01` 实测：远处一个走得慢的敌人，让前线晚掉头一手，8 手就打不下 c2 了）。
 *
 * 它挡的是：敌人只是暂时走出"城还能撑几轮"的窗口，就被判成"没威胁"、全军掉头去打。
 */
function recentFoeNear(
  s: GameState,
  world: World,
  mem: V4Memory | undefined,
  city: City,
  turn: number,
): boolean {
  for (const r of Object.values(mem?.unitSeen ?? {})) {
    if (r.owner === world.me) continue;
    /* 记的是未来的手数（换局面/读档）或老格式（没有手数）→ 不当证据 */
    if (r.turn === undefined) continue;
    const age = turn - r.turn;
    if (age < 0) continue;
    if (utype(s, r.type).category !== 'combat') continue;
    /* 老格式可能没有位置：没有位置就没法量"它离城多远"，不当证据 */
    if (r.x === undefined || r.y === undefined) continue;
    const walk = world.marchTurns({ x: r.x, y: r.y }, city);
    if (!Number.isFinite(walk) || walk > DECIDE_HORIZON) continue;
    if (age <= walk) return true;
  }
  return false;
}

function bandTasksOf(world: World, mem: V4Memory | undefined, d: BareDecision): BandTask[] {
  /* 架桥时所有战斗兵的目标是"渡口的岸"，不是某座城——统一交给计划层的 bridge 分支安排 */
  if (d.kind === 'bridge') return [];
  const out: BandTask[] = [];
  for (const b of mem?.bands ?? []) {
    if (b.unitIds.length === 0) continue;
    const isTarget = !!d.cityId && d.cityId === b.cityId;
    if (d.kind === 'defend' && d.cityId) {
      out.push({ bandId: b.id, order: 'hold', cityId: d.cityId });
      continue;
    }
    if (d.kind === 'takeover' && isTarget) {
      out.push({ bandId: b.id, order: d.stage === 'clear' ? 'march' : 'hold', cityId: b.cityId });
      continue;
    }
    if (!world.foeCities.some((c) => c.id === b.cityId)) continue;
    out.push({
      bandId: b.id,
      order: d.kind === 'press' && isTarget && d.stage === 'siege' ? 'siege' : 'march',
      cityId: b.cityId,
    });
  }
  return out;
}

function complete(s: GameState, world: World, mem: V4Memory | undefined, d: BareDecision): Decision {
  const dec = withSpend(s, world, d, mem);
  return {
    ...dec,
    upgrade: upgradeOf(s, world, mem, dec),
    bandTasks: bandTasksOf(world, mem, dec),
    alert: alertOf(s, world, mem, d),
  };
}

/**
 * **这一手要不要派哨兵、派到哪一格**（阶段 5 §2.2b，2026-11-28）。
 *
 * 决定层只回答"去哪看"，不选人、不定路线（那是计划层的）。
 *
 * ── 三条判据，都读服务层算好的数 ──────────────────────────
 *   1. 这座城"组织守军"还要几手（`alertNeed`）—— `0` 说明现在就能守住，不用看；
 *   2. 预警点现在还**没人看着**（`alertCover`）—— 已经看见了就不用再派人；
 *   3. **先信承诺**：上一次立的点还在有效期内就接着用（`V4Memory.alert`）。
 *      不这么做的话，`T_def` 一跳预警点就挪，哨兵会来回走、永远站不住。
 */
function alertOf(
  s: GameState,
  world: World,
  mem: V4Memory | undefined,
  d: BareDecision,
): Decision['alert'] {
  /*
   * **进攻时不派眼睛**（2026-11-28）。
   *
   * 不是"怕分心"，是账：进攻期每一个兵都在兑现（推进/清场/攻城），
   * 抽一个去站岗，前线就慢一手。实测 `S-017` 是"零余量"题（清场线刚好等于三家水平），
   * 抽走一个 → 4 杀变 3 杀 → 当场翻红。
   *
   * 而且进攻时敌人本来就在眼前（正在接火），预警没有信息价值。
   * "不拆进攻队"这条规矩，落到代码上就是这一句。
   */
  if (d.kind === 'press' || d.kind === 'takeover' || d.kind === 'bridge') return null;
  /* 承诺期内、而且那个点还没被盖住 → 接着用，不重算 */
  const prev = mem?.alert ?? null;
  if (prev && s.turn - prev.since <= DECIDE_HORIZON && world.alertCover(prev.edge) === false) {
    return { cityId: prev.cityId, at: prev.at, edge: prev.edge, why: '沿用上一次立的预警点' };
  }
  /* 按"最缺预警的城"排序：缺口大的先看 */
  const ranked = world.myCities
    .map((c) => ({ c, need: world.alertNeed(c) }))
    .filter((x) => Number.isFinite(x.need) && x.need > 0)
    .sort((a, b) => b.need - a.need);
  const pick = ranked[0];
  if (!pick) return null;
  const foeCity = [...world.foeCities].sort(
    (a, b) => world.marchTurns(a, pick.c) - world.marchTurns(b, pick.c),
  )[0];
  if (!foeCity) return null;
  /*
   * 视野取"我现有战斗兵里最小的那个"——派出去的会是便宜的那个，
   * 拿最远的视野去算会高估预警半径（站得比该站的更远，白跑路）。
   */
  const vision = world.myCombat.length
    ? Math.min(...world.myCombat.map((u) => utype(s, u.type).vision ?? 1))
    : 0;
  if (vision <= 0) return null;
  const spot = world.watchSpot(pick.c, foeCity, vision);
  if (!spot.feasible || !spot.at || !spot.edge) return null;
  if (world.alertCover(spot.edge)) return null; /* 已经有人看着了 */
  return {
    cityId: pick.c.id,
    at: spot.at,
    edge: spot.edge,
    why: `${pick.c.id} 组织守军还差 ${pick.need} 手（${spot.why}）`,
  };
}

/**
 * **闸 A：救不救这座城**（D4b：输入换成 `world.cityStand`）。
 *
 * 判据的两句话没变：城 ≤2 轮就塌、升完能多撑至少一轮。
 * 变的是**数的来源**——原来用一份"半径硬切 + 曼哈顿距离 + 一律从第 1 轮开火"的算术，
 * 现在读服务层的逐轮推进（`world.cityStand`）：
 *
 *   · 隔水/隔山"看着近"的敌人不再被算成当回合就砸（Y-001：曼哈顿 4 格、实际 9 步）；
 *   · 半径外正在赶来的敌人开始被计入（S-005：曼哈顿 9 格、实际 18 步）；
 *   · `burst`（一回合多段）已经在 `cityStand` 里乘过，这里不用再管。
 *
 * 排序不变：撑得最少的在前，同轮数取 id 小的；**多城从第一天就按每座城算**。
 * 升完还剩不剩一个打得穿的兵（原来的条件③）不在这里——那是可行性，留在计划层。
 */
function rescueCandidates(s: GameState, world: World, gold: number): UpgradeCandidate[] {
  const out: UpgradeCandidate[] = [];
  for (const info of world.cities) {
    const city = info.city;
    const stand = world.cityStand(city);
    if (!Number.isFinite(stand.rounds) || stand.rounds > 2) continue; /* 撑得过两轮 → 不叫应急 */
    const tgt = upgradeTargetOf(s, city);
    if (!tgt || tgt.cost === null || tgt.blocked) continue;
    if (gold < tgt.cost) continue;
    const after = stand.roundsAfterUpgrade;
    if (after === undefined) continue;
    if (!(after > stand.rounds)) continue; /* 升了不多撑一轮 → 白升 */
    out.push({
      cityId: city.id,
      targetEra: tgt.edge.to,
      cost: tgt.cost,
      label: tgt.label,
      rounds: { now: stand.rounds, after },
      why: `城 ${stand.rounds} 轮内会塌（威胁 ${stand.threats} 个，第 ${stand.firstAt} 回合开始挨打），升到${tgt.label}后能${roundsText(after)}`,
    });
  }
  return out.sort((a, b) => a.rounds.now - b.rounds.now || (a.cityId < b.cityId ? -1 : 1));
}

/** `Infinity` 不是给人看的：塌不了就说"塌不了" */
function roundsText(n: number): string {
  return Number.isFinite(n) ? `撑 ${n} 轮` : '撑到打不塌';
}

/**
 * **闸 B：钱多到产兵格成了瓶颈 → 升代**（D4a 从 `planUpgradeEcon` 搬来）。
 *
 * 判据（用户 2026-11-25 逐条纠过的三个坑，一个都没改）：
 *   ① 产兵格现算（城格减掉站着人的），不写死 4；
 *   ② "剩余手数" = `world.developLeft()`（行军时间，不是题目窗口）；
 *   ③ "花不完"按**每格战力**判：`金 > 格数 × 剩余手数 × 当前代最强兵价`。
 *
 * 枚举（每一代的累计价、每格最强的兵）在服务层 `world.eraLadder`；这里只做**选择**：
 * 对每一代算 `n = min(格数×剩余手数, 钱÷单价)`，取 `n × 每格战力` 最大的那一代。
 *
 * ⚠️ **规划一次，然后记住**（D5，2026-11-26）：升级费是沉没成本，每手重算会漂
 * （E-2-03 从 3 代漂到 5 代）。D5 之前靠"场上有兵就不规划"挡着，副作用是
 * "先造一个兵再暴富就永远升不了"；现在靠记忆里的 `eraPlan` 承诺挡住，**与有没有兵无关**。
 */
function econCandidates(
  s: GameState,
  world: World,
  mem: V4Memory | undefined,
  gold: number,
): Decision['upgrade'] {
  /** 承诺有效期：和编队的 12 手同一个尺度，够长到让"边升边攒"跑完，够短到不会变成常数 */
  const VALID = 12;
  const prev = mem?.eraPlan ?? null;
  /* ⚠️ `ruined` 是可选字段（正常城是 `undefined` 不是 `false`），不能写成 `?.ruined ?? true` */
  const prevCity = prev ? s.cities.find((c) => c.id === prev.cityId) : undefined;
  const live = prev && s.turn - prev.since <= VALID && !!prevCity && prevCity.ruined !== true ? prev : null;

  /*
   * **有承诺就照承诺走**（D5）：不再重算"哪一代最优"。
   *
   * 这就是拆掉"有兵就不规划"那道门之后的安全带——那门治的是漂移（沉没成本 + 窗口每手在变，
   * 最优代会越来越高），代价是"先造了一个兵再暴富就永远升不了"（E-2-05 正是这个形状）。
   * 承诺只治漂移，不管场上有没有兵：**这正是两条不同的判断**。
   *
   * 已经升到目标代 → 这一期不再规划（承诺到期才重来），否则到顶之后会立刻找下一样更贵的。
   */
  if (live) {
    const city = world.myCities.find((c) => c.id === live.cityId);
    if (!city || (city.era ?? 1) >= live.targetEra) return undefined;
    const ladder = world.eraLadder(city);
    const step = ladder.find((x) => x.era === live.targetEra);
    const next = ladder[1];
    if (!step || !next) return undefined;
    return {
      kind: 'econ',
      candidates: [
        {
          cityId: city.id,
          targetEra: step.era,
          /* 这一手付的是"下一级"的价 */
          cost: next.cost,
          label: `第${step.era}代`,
          rounds: { now: 0, after: 0 },
          why: `沿用第 ${live.since} 手立的承诺：升到第 ${step.era} 代（每格 ${Math.round(step.worth)}）`,
        },
      ],
    };
  }

  /*
   * **升级看的是"还能安稳发展几手"，不是"走到敌城几手"**（阶段 7 §5）。
   *
   * 这一处是 `left = 9` 造成"v4 永远不升级"的直接现场（附录四十二、四十三）：
   * 发展局里没敌人，`developLeft` 却按路程报出 9 手，于是"9 手里升级不划算"。
   */
  const left = world.developTurns();
  const dbgLeft = v4Env('V4_UPGRADE_LOG') === '1';
  if (dbgLeft) v4Say(`[up] 发展手数 left=${left}（城守得住→上限 ${Math.max(10, boardOf(s, EARTH).w * 2)}）\n`);
  if (left <= 0) {
    if (dbgLeft) v4Say(`[up] 跳过原因：窗口太短（left=${left}）\n`);
    return undefined;
  }

  let best: UpgradeCandidate | undefined;
  for (const city of world.myCities) {
    if (city.ruined) continue;
    /* ① 产能现算：城格去掉站着人的（占满就造不了，别把它算成产能） */
    const cap = Math.max(
      1,
      cityTiles(city).filter((p) => !unitInLayerOn(s, EARTH, p.x, p.y)).length,
    );
    const ladder = world.eraLadder(city);
    const now = ladder[0];
    if (!now) continue;
    /*
     * ③ **"值不值"换成战力比价**（S3，2026-11-27）。
     *
     * 原来这条是 `gold <= cap × left × 当代最强兵价 → 不升`，意思是"钱花得完就不叫钱多"。
     * 实测根本不触发：实战里钱每手都被造兵吃掉（12×12 上金常年 0~500），
     * 那个门槛要 4 格 × 8 手 × 100 金 = 3200，永远够不着 → **一辈子不升代**，
     * 于是"4 代打 5 代"（用户 2026-11-26 的观察）。
     *
     * 现在改成"这笔升级费值不值"：
     *   · 升级后，接下来 `left` 手造出来的每个兵都换成新一代的兵，
     *     多出来的战力 = `n × (新一代每格战力 − 现在每格战力)`；
     *   · 升级费如果拿去造兵，能换的战力 = `升级费 × 现在每格战力 ÷ 现在单价`；
     *   · **多出来的 > 花掉的** 才升。两边都是"战力"，没有新系数（换算是采购本身的比价）。
     */
    const up1 = ladder[1];
    if (!up1) continue;
    /*
     * **升级是三笔收益，一起折成战力**（S3b，2026-11-27；用户：升级是多功能的）。
     *
     *   ① 军事（延迟）：升完之后这 `left` 手造出来的兵都更强
     *        = n × (新一代每格战力 − 现在每格战力)
     *   ② 经济（延迟）：城每轮多产的金 × 剩余手数（金币 → 战力按现在的比价换算）
     *   ③ 存活（立刻）：挨打时城多撑的轮数 × 每轮收入（多活的轮数就是多出来的经济时间）
     *
     * 三笔加起来和"这笔钱拿去造兵能换的战力"比，**大的才升**。没有新系数：
     * 金币↔战力的换算用的就是这城现在"一金买多少战力"（`now.worth / now.gold`）。
     */
    /*
     * ── **单位换成"几个兵"**（阶段 6 §20，2026-11-29 15:10）────────────
     *
     * 原来：`perPower = 这城最好的兵的身价 ÷ 它的单价`，拿它把金币折成战力。
     * 新身价的刻度比以前小一两个数量级（1 代兵 0.01~0.17），于是
     * `220 金 × 0.005 = 1 战力`——**升级费被折成 1 点**，永远比不过"造 6 个兵"。
     * 实测：919 前 8 手一代都没升（附录十九）。
     *
     * 现在**两边都用同一个分母**，单位是"**几个同代兵**"：
     *
     *   军事项 = (这几手能造的兵数) × (新一代每格 ÷ 现一代每格 − 1)   ← 单位：兵
     *   经济项 = 多产的金 ÷ 现单价                                    ← 单位：兵
     *   存活项 = 多撑的轮数 × 每轮收入 ÷ 现单价                        ← 单位：兵
     *   费用项 = 升级费 ÷ 现单价                                      ← 单位：兵
     *
     * **全部是"兵数"，刻度自动消失。** 加扩展包只要 `now.worth` / `now.gold` 跟着走，
     * 判据一个字都不用改（这正是用户 15:05 要的"扩展性"）。
     */
    const unitWorth = Math.max(1e-9, now.worth);
    const unitGold = Math.max(1, now.gold);
    /*
     * `left` 不是"考题窗口"，是**这一仗大概还要几手**：从最近的城走到对面城要几步（地形算的）。
     * 实战里也有这个数（双方的城就在图上），所以它可以用；但**不能把它当期限**——
     * 它的用途只有一个：把"每手多出来的收益"摊成总量。用户 2026-11-27 提醒过这点。
     */
    /*
     * **这几手能造几个兵 = 产兵格 × 手数**，不该被"手上现有的钱"卡死
     * （阶段 7 §5，2026-11-30 00:45）。
     *
     * 原来写的是 `Math.min(cap * left, Math.floor(gold / unitGold))`，
     * 第二项 = "手上这些钱能买几个兵"。实测后果（`E-2-01`，金 200 / 兵单价 35）：
     *
     *     nHorizon = min(4 × 48, 200 ÷ 35) = min(192, **5**) = 5
     *
     * 于是"升级后这几手能造 192 个更强的兵"被压成"只有 5 个"，
     * 收益 3.51 兵 ≤ 费用 4.39 兵 → **永远不升级**。
     *
     * 这正是用户 2026-11-30 00:03 指出的漏项："**钱会滚雪球**"——
     * 同一局 T1 收入 36、T18 收入 257（7 倍）。这几手不是用手上 200 金过完的，
     * 是一边赚一边花的。
     *
     * 所以第二项改成"**这几手能赚到的钱** ÷ 兵单价"：`(gold + income × left) / unitGold`。
     * 仍然是个保守估计（假设一分不花全留着），但它至少把"赚的钱"算进去了。
     */
    const nHorizon = Math.min(cap * left, Math.floor((gold + now.income * left) / unitGold));
    /* 每个兵换成新一代之后值原来的几倍（比值，刻度无关） */
    const ratio = up1.worth / unitWorth;
    const gainArmy = nHorizon * Math.max(0, ratio - 1);
    const gainEcon = ((up1.income - now.income) * left) / unitGold;
    /* 立刻那笔：城挨打才有意义 */
    const upCity = upgradedCity(s, city);
    const roundsNow = world.defensible(city).rounds;
    const roundsUp = upCity ? world.defensible(upCity).rounds : roundsNow;
    const extraRounds =
      Number.isFinite(roundsNow) && Number.isFinite(roundsUp) ? Math.max(0, roundsUp - roundsNow) : 0;
    const gainHold = (extraRounds * up1.income) / unitGold;
    const gain = gainArmy + gainEcon + gainHold;
    /** 升级费折成"几个兵" */
    const costInTroops = up1.cost / unitGold;
    if (!(gain > costInTroops)) {
      if (dbgLeft)
        process.stderr.write(
          `[up] 跳过原因：收益不够（${city.id} 升${up1.era}代 收益 ${gain.toFixed(2)} 兵 ≤ 费用 ${costInTroops.toFixed(2)} 兵）\n`,
        );
      continue;
    }

    let curTotal = Math.min(cap * left, Math.floor(gold / now.gold)) * now.worth;
    for (const step of ladder.slice(1)) {
      if (gold < step.acc) break;
      const n = Math.min(cap * left, Math.floor((gold - step.acc) / step.gold));
      const total = n * step.worth;
      if (total <= curTotal) continue;
      curTotal = total;
      best = {
        cityId: city.id,
        targetEra: step.era,
        /* 这一手要付的是"下一级"的价，不是整条路径的累计价 */
        cost: ladder[1]!.cost,
        label: `第${step.era}代`,
        rounds: { now: 0, after: 0 },
        why: `升到第${step.era}代：多造 ${gainArmy.toFixed(1)} 个（上一代兵换新一代 ×${ratio.toFixed(2)}）、经济多 ${gainEcon.toFixed(1)} 个、多撑 ${extraRounds} 轮 → 合计 ${gain.toFixed(1)} 个兵 vs 升级费 ${costInTroops.toFixed(1)} 个兵（金 ${gold}）`,
      };
    }
  }
  return best ? { kind: 'econ', candidates: [best] } : undefined;
}

/**
 * **这一手手上的敌人离我多近 → 该按"几手后打"来算战果**
 * （阶段 8 第 2 件，2026-11-30 22:25）。
 *
 * 用户 20:25 第 3 条："先造到打得平"；第 2 条："升级和造兵在同一回合被钱牵制"。
 * 但"造几个"取决于**还剩几手**：
 *
 *   · 敌人下一手就到 → 1 手（只有现在手上的兵 + 这一手造出来的算数）；
 *   · 敌人 2 手后到     → 2 手；
 *   · 再远 / 走不到     → 不超过 3 手（再往后钱和局面都变了，算不准也不该算）。
 *
 * 直接读 `world.cities[].foeEta`（服务层算好的"敌人最快几手摸到城"），**不新造量**。
 */
function battleTurnsOf(world: World): number {
  const etas = world.cities.map((c) => c.foeEta).filter((t) => Number.isFinite(t));
  if (etas.length === 0) return 3;
  return Math.max(1, Math.min(3, Math.min(...etas)));
}

/** 升到某一代的累计花费（找不到就是 0） */
function eraStepCost(world: World, era: number): number {
  const city = world.myCities.find((c) => !c.ruined);
  if (!city) return 0;
  return world.eraLadder(city).find((x) => x.era === era)?.acc ?? 0;
}

/**
 * **有敌情时，"升到几代 + 买什么兵"交给 `world.battlePlan()`**
 * （阶段 8 第 2 件，2026-11-30 22:25）。
 *
 * 返回 `undefined` = 这条路不接管（没有敌情，或者局面算不出）。返回对象 = 接管。
 */
function battleUpgradeOf(
  s: GameState,
  world: World,
  d: Decision,
): { era: number; left: number; foesLeft: number; rounds: number; buys: string[] } | undefined {
  const foes = world.foeCombat.map((u) => u.type);
  if (foes.length === 0) return undefined;
  const gold = s.players[world.me]?.gold ?? 0;
  const turns = battleTurnsOf(world);
  const plan = world.battlePlan({ turns, gold, foes, income: incomeNow(s, world) });
  const best = plan.best;
  if (!best) return undefined;
  /*
   * **打不过（剩 0 个）→ 不升级，钱全给兵。**
   *
   * 理由：打不过是"兵不够"，不是"代不够"。升级要吃掉几百金 + 一手，
   * 而 `battlePlan` 已经把"升级吃掉的钱"算进战果里了——剩 0 就说明升级不划算。
   * 用户 15:44 的说法：`S-012` 考察的是"把钱换成正确的兵"，此时**造经济兵都是亏的**。
   */
  if (best.left <= 0) {
    return { era: best.era, left: 0, foesLeft: best.foesLeft, rounds: best.rounds, buys: best.buys };
  }
  /*
   * ⚠️ **只在"真的需要"时接管**：现在的决定不是 `defend` 且没有敌人贴脸时，
   * 走原来的发展期判断——否则 `E-2-01`（24×24、20 手窗口、远处一个伐木工）
   * 会被这个函数接管，把发展期当成打仗，产出会掉。
   *
   * 判据用 `world.raid()` 的同一批数：敌人逼到城边 / 已经在咬经济兵。
   */
  const raid = world.raid();
  const nearCity = world.cities.some((c) => c.foeEta <= turns + 1);
  if (d.kind !== 'defend' && !raid && !nearCity) return undefined;
  return { era: best.era, left: best.left, foesLeft: best.foesLeft, rounds: best.rounds, buys: best.buys };
}

/** 这一期要不要升代（D4a）：先问"救不救得了"，再问"钱是不是多到花不完" */
function upgradeOf(s: GameState, world: World, mem: V4Memory | undefined, d: Decision): Decision['upgrade'] {
  const dbg = v4Env('V4_UPGRADE_LOG') === '1';
  /* 攒钱期不升级：那笔钱是重建费，动了就前功尽弃 */
  if (d.spend.mode === 'save') {
    if (dbg) v4Say(`[up] T=${s.turn} 挡住：spend=save\n`);
    return undefined;
  }
  const gold = s.players[world.me]?.gold ?? 0;
  /*
   * ⚠️ **顺序改了**（阶段 8 第 2 件，2026-11-30 23:00）：
   *
   * 原来 `rescue`（"城撑不过 2 轮就升一级"）**抢在**所有判断之前。
   * 实测 `S-012` 因此第一手就 `UPGRADE` 到 4 代：城确实撑不过两轮（3 个装甲车撕 2×2 的城），
   * 但那笔钱拿去升代，**这一手就没有兵了**——而"多撑一轮"根本救不了这局。
   *
   * 用户 16:00 的口径是"**升级和造兵是同一笔钱，应该是个最大值问题**"。
   * 所以现在：**先让 `battlePlan` 算一遍**（它已经把"升级吃掉的钱"折进战果了），
   * 只有当它认为"升完代的战况更好"时才升级；它说打不过（`left = 0`）就**不升**。
   *
   * `rescue` 保留给"**battlePlan 管不着的局面**"（没有敌兵、但城在挨打时的应急）。
   */
  const rescue = rescueCandidates(s, world, gold);
  const econ = econCandidates(s, world, mem, gold);
  if (dbg) v4Say(`[up] T=${s.turn} gold=${gold} econ=${econ ? '有' : '无'} live=${mem?.eraPlan ? `${mem.eraPlan.cityId}->${mem.eraPlan.targetEra}@T${mem.eraPlan.since}` : '-'}\n`);
  /*
   * ══════════════════════════════════════════════════════════════════════
   * **战斗计划优先：有敌情时，"升到几代"由打完剩几个决定**
   * （阶段 8 第 2 件，2026-11-30 22:20；用户 16:00 + 20:25 第 1/2/3 条）
   *
   * ── 病 ──────────────────────────────────────────────────────
   *
   * 上面那两条（`econCandidates` → `雷`、`pickEraTarget`）算"升到第几代"用的是
   * `总战力 = 兵数 × 每格身价`——**身价不能相加**，而且它不看眼前这群敌人。
   * 实测 `S-012`：850 金、3 个装甲车压过来，v4 的 T1 是
   * `UPGRADE(4 代) + rifleman + farmer + farmer`，**850 花光**，之后买不起兵。
   *
   * ── 改法 ────────────────────────────────────────────────────
   *
   * `world.battlePlan()` 已经把"每一代 × 贪心买兵 × 打完剩几个"算好了，
   * 这里只做一件事：**如果它的结论比"按旧法子升级"更值得，就用它**。
   *
   * 判据是"打完剩几个"，不是"身价多少"：
   *   · `best.left > 0`（打得赢）：按它说的代去升，清单交给采购；
   *   · 最好也赢不了（`left == 0`）：**不升级**，钱全给兵（打不过是兵不够，不是代不够）。
   *
   * ⚠️ 只在"有敌情"（`world.foeCombat` 非空）时生效。没有敌人时返回空数组，
   * 这条路自动让开，发展期一个字的判断都不变（用户 20:25 第 4 条）。
   * ══════════════════════════════════════════════════════════════════════
   */
  const battle = battleUpgradeOf(s, world, d);
  /** 清单要交给采购：挂在 `spend` 上，**同一手就生效**（用户第 2 条：升级和造兵同一回合互相牵制） */
  const battleBuys = battle?.buys.length ? battle.buys : null;
  if (battle) {
    if (dbg)
      v4Say(
        `[up] T=${s.turn} 战斗计划接管：升到第 ${battle.era} 代，打完剩 ${battle.left.toFixed(1)} 个（敌剩 ${battle.foesLeft.toFixed(1)}，${battle.rounds} 轮）[${battle.buys.join(',')}]\n`,
      );
    const liveCity = world.myCities.find((c) => !c.ruined);
    return {
      kind: 'econ',
      battleBuys,
      /*
       * **清单挂在 `upgrade` 外面够不着**，所以这里用 `kind: 'econ'` 的空候选 + 上面的 `spend.battleBuys`。
       * 需要升级时给一条候选；不需要升级时给空数组（计划层自然跳过）。
       */
      candidates:
        liveCity && battle.era > (liveCity.era ?? 1)
          ? [
              {
                cityId: liveCity.id,
                targetEra: battle.era,
                cost: eraStepCost(world, battle.era),
                label: `第${battle.era}代`,
                rounds: { now: 0, after: 0 },
                why: `打完还剩 ${battle.left.toFixed(1)} 个（敌剩 ${battle.foesLeft.toFixed(1)}，${battle.rounds} 轮）——战果说第 ${battle.era} 代最好`,
              },
            ]
          : [],
    };
  }
  /*
   * 走到这里 = `battlePlan` 管不着（没敌情 / 不贴脸）。**按原来的优先级**：
   * 先应急救城（`rescue`），再发展期攒钱升代（`econ`）。
   * 清单置空——这条路是"没有敌情"的世界，采购应该走原来那套排序（用户 20:25 第 4 条）。
   */
  if (rescue.length > 0) {
    if (dbg) v4Say(`[up] T=${s.turn} rescue 接管（${rescue.length} 个候选）\n`);
    return { kind: 'rescue', candidates: rescue, battleBuys: null };
  }
  return econ ? { ...econ, battleBuys: null } : undefined;
}

/**
 * **一条线的账：这一路到底换到东西没有**（W2，2026-11-26）。
 *
 * 口径（`DESIGN-LANES-WAVES` §4）：
 *   · 窗口 = 最近 6 手（和 `DECIDE_HORIZON` 同尺度），**按窗口看，不按累计看**；
 *   · 有交换：`Σ敌方被击杀造价 ≥ Σ我方被击杀造价` → 赚，否则亏；
 *   · 没交换：看城血，掉了 ≥1 点算赚（砸墙也是收益），一点没掉 → **卡住**；
 *   · 窗口里连记录都没有、也从没接火 → `unknown`（还没得判，不能当亏损）。
 *
 * 为什么"没接火"必须单独一种：把 `0 ≥ 0` 判成亏，它会永远不敢开第一枪——
 * 那不是判据严，是死锁。
 */
export type LineVerdict = 'earn' | 'lose' | 'stalled' | 'unknown';

export interface LineLedger {
  verdict: LineVerdict;
  gain: number;
  loss: number;
  /** 窗口内城血掉了多少（>0 = 砸到了墙） */
  hpDrop: number;
}

function lineLedger(s: GameState, mem: V4Memory | undefined, city: City): LineLedger {
  const rows = (mem?.exchangeByCity?.[city.id] ?? []).filter((r) => r.turn > s.turn - DECIDE_HORIZON);
  const gain = rows.reduce((n, r) => n + r.gain, 0);
  const loss = rows.reduce((n, r) => n + r.loss, 0);
  const hpStart = rows.find((r) => r.hp !== undefined)?.hp;
  const hpDrop = hpStart === undefined ? 0 : Math.max(0, hpStart - city.hp);
  if (gain + loss > 0) return { verdict: gain >= loss ? 'earn' : 'lose', gain, loss, hpDrop };
  if (hpDrop > 0) return { verdict: 'earn', gain, loss, hpDrop };
  /*
   * **接过火、还什么都没换到 → 卡住；还没接火 / 刚接火 → 还没得判。**
   *
   * ⚠️ 两道门都是为了不让"还没发生的事"被判成"卡住"：
   *
   *   ① "接火"不能拿"出发"（`startTurn`）代替——走在路上当然既没交换也没掉血。
   *      S-016 实测：按出发判，T1 出发、T3 判卡住、T5 全军撤回。
   *   ② 刚接火的那一两手也不能判——走到城下的第一手还没来得及打。要求**接触满半个期限**
   *      （`DECIDE_HORIZON / 2` = 3 手）。E-2-03 实测：T9 刚贴到城、T11 就被判卡住，
   *      部队掉头回去造农民，一道"钱变成什么"的题因此翻红。
   */
  const firstArrival = (mem?.waves ?? [])
    .filter((w) => w.cityId === city.id)
    .map((w) => {
      const k = w.arrivals.findIndex((n) => n > 0);
      return k < 0 ? Infinity : w.bornTurn + k;
    });
  const contactTurns = firstArrival.length > 0 ? s.turn - Math.min(...firstArrival) : 0;
  /*
   * ③ **人得还在城下**。人都打光了 / 退回来了，那不是"卡住"，是"该送新的一批"——
   * 按前者判，一条线停过一次就永远卡住，再也起不来（S-001 实测：T5 亏一次，40 手不进攻）。
   */
  const atCity = (mem?.lineFront?.[city.id] ?? 0) > 0;
  /*
   * 门槛用**整个期限**（6 个"手"，= 双方各 3 回），不是半个。
   * `s.turn` 是玩家手数（我、敌各走一次算两手），按半个算只有 1.5 个自己的回合——
   * S-000 实测：T3 刚接火，T5 就判卡住，全军掉头去发展。
   */
  if (atCity && contactTurns >= DECIDE_HORIZON) {
    return { verdict: 'stalled', gain, loss, hpDrop };
  }
  return { verdict: 'unknown', gain, loss, hpDrop };
}

/**
 * **一批送几个人**（W3，2026-11-26）。
 *
 * 口径：一批 = **6 手内能走到城下的人数** = 这条线实测的到货率 × 期限。
 * 实测下来三条长局都是 1.2~1.4 人/手（`DESIGN-LANES-WAVES` §1），所以还没有数据时
 * 用 8（= 1.33 × 6）。
 *
 * 为什么不用"守军身价 ÷ 我方身价 × 1.5"：那个公式的输入是**敌人有多强**，
 * 输出是"该派几个"；可真正的限制是"一批能送到几个"——送 25 个只有 6 个能展开
 * （S-002 实测）。多送的人只是在路上排队，不如留在后面当预备队。
 *
 * `min(standing, …)` 是硬上限：手上没有那么多兵就是没有。
 * `max(2, …)` 是下限：一个兵不叫一批。
 */
/**
 * **一批至少要几个人**：凑得够打死一个守军（最厚守军的血 ÷ 我方单发）。
 *
 * 这是"不要一个一个送"的下限。少于它，一批连一个守军都打不掉，分批没有意义。
 */
function killOneNeed(s: GameState, world: World): number {
  const guards = s.units.filter((u) => u.owner !== world.me && utype(s, u.type).category !== 'economy');
  const hardest = guards.reduce<((typeof guards)[number] | undefined)>(
    (best, u) => (!best || u.hp > best.hp ? u : best),
    undefined,
  );
  const dmg = hardest
    ? world.myCombat.reduce((n, u) => Math.max(n, previewAttack(s, u, hardest).toDefender), 0)
    : 0;
  return hardest && dmg > 0 ? Math.ceil(hardest.hp / dmg) : 2;
}

function batchMen(s: GameState, world: World, standing: number): number {
  /*
   * **一批几个人：学 v3 的两条口径**（用户 2026-11-26："看看 v3 怎么处理编队上限"）。
   *
   * v3 的做法是两层，都是量出来的：
   *   ① **总配额** `6 + 8 × clamp((兵力比 − 0.7) / 0.9)` → 6~14 人。
   *      下限 6 是"4 人的编队打不动有守军的城"（Q4 从 5-1-0 掉到 2-3-1）；
   *      上限 14 是"再多也展不开"。
   *   ② **每队规模看目标城的守军**（`planNeed`：空城 6 / 突破 9 / 屯兵 8 / 过河 6）。
   *      12 人那版实测要"攒满才出发"，Q4 反而更差，改成 9。
   *
   * v4 原来的 `men` 是"手上剩多少就编多少"，长局里会涨到 27~29，收拢 10 多手。
   * 这里换成上面两条，**下限仍然是"打死一个守军"**（够打是硬要求）。
   */
  const need = killOneNeed(s, world);

  /*
   * 守军 = **看得见的全部敌战斗兵**，不是"6 手内走得到城的那些"。
   *
   * 按距离筛会漏掉隔河/隔远的守军（S-001 的 8 个守军在对岸，`marchTurns > 6`
   * 全被筛掉 → 判成空城 → 只派 6 人 → 打不动）。v3 用的是"这座城的守军价值"，
   * 也不看距离。
   */
  const guardWorth = world.foeCombat.reduce((n, u) => n + unitWorth(s, u), 0);
  const mine = world.myCombat;
  const perUnit = mine.length > 0 ? mine.reduce((n, u) => n + unitWorth(s, u), 0) / mine.length : 0;
  /* 势均力敌要几个人；空城按 v3 的下限 6 */
  const parity = guardWorth > 0 && perUnit > 0 ? Math.ceil(guardWorth / perUnit) : 0;
  /* v3 的总配额：6~14，按兵力比（人数） */
  const ratio = mine.length / Math.max(1, world.foeCombat.length);
  const x = Math.min(1, Math.max(0, (ratio - 0.7) / 0.9));
  const cap = Math.round(6 + 8 * x);
  const mission = Math.min(cap, Math.max(6, parity));
  return Math.min(standing, Math.max(need, mission));
}

/** 账本的一句话（进决定理由，回放里能直接读出来） */
function ledgerText(city: City, l: LineLedger): string {
  if (l.verdict === 'earn') {
    return l.gain + l.loss > 0
      ? `6 手账 赚 ${l.gain} / 亏 ${l.loss}（赚）`
      : `6 手没死人，${city.id} 掉了 ${l.hpDrop} 点血（算赚）`;
  }
  if (l.verdict === 'lose') return `6 手账 赚 ${l.gain} / 亏 ${l.loss}（亏）`;
  if (l.verdict === 'stalled') return `6 手没交换、${city.id} 一点血没掉（卡住）`;
  return '还没接火，没有账可看';
}

/** 兵力对比（按"身价"不按个数：一个四代兵不等于一个民兵） */
function strength(s: GameState, sideUnits: GameState['units']): number {
  let n = 0;
  for (const u of sideUnits) {
    const d = utype(s, u.type);
    n += ((d.atk ?? 0) + (d.maxHp ?? 0) + (d.range ?? 1) * 4) * (u.hp / Math.max(1, d.maxHp));
  }
  return n;
}

/**
 * 一个决定**名义上管几手**。
 *
 * 导出来给经济岗表用：它需要一个"还剩几手"的尺度来判断"这个岗值不值得占"
 * （走 5 手才到的岗，在 6 手的盘子里就只剩 1 手产出）。
 *
 * 为什么不用 `untilTurn - s.turn`：那个数在每个周期的最后几手会塌到 1，
 * 于是岗表突然全空、经济兵集体停手、钱堆着不花（实测 S-015 第 7 手）。
 * 战略上"决定快到期了"不等于"这块地不值得占"——下个决定大概率还是同一件事。
 */
export const DECIDE_HORIZON = 6;

/**
 * 做决定。
 *
 * 第一版只有三条规则，都很粗——这是**故意的**：先把"决定有期限、有理由、只有一个"
 * 这件事立住，细则靠题库一题一题长。v3 那六千行系数不抄。
 */
/**
 * **接管一座废墟**：先清场、再攒钱、最后入驻（见 `TakeoverStage`）。
 *
 * 为什么这件事要一个独立的决定：它的成功条件不是"把城打空"（那是 `press`），
 * 而是"钱够了、并且有一个兵站进去"。挤进 `press` 会让"城血 0"被当成"打完了"——
 * S-001 就是这么卡的：城打空后还在 press，继续造兵，把 248 金 rebuilding 费花光，
 * 40 手都接管不了。
 *
 * 阶段是**每回合重算**的（不沿用）：它只依赖两件每回合都在变的事（敌人还在不在、
 * 钱够不够），而且只会往一个方向走（clear → save → enter），不会抖。
 */
function takeoverDecision(s: GameState, world: World, mem: V4Memory | undefined, ruin: City): Decision {
  const threats = world.ruinThreats(ruin);
  const cost = world.ruinCost(ruin);
  const gold = s.players[world.me]?.gold ?? 0;
  const stage: TakeoverStage = threats.length > 0 ? 'clear' : gold < cost ? 'save' : 'enter';
  const why =
    stage === 'clear'
      ? `废墟还有 ${threats.length} 个单位能打到它，先清场`
      : stage === 'save'
        ? `城下清干净了，攒 ${cost} 金重建（现有 ${gold}）`
        : `钱够了（${gold} ≥ ${cost}），派兵入驻`;
  return complete(s, world, mem, {
    kind: 'takeover',
    stage,
    untilTurn: s.turn + DECIDE_HORIZON,
    cityId: ruin.id,
    reason: why,
  });
}

export function decide(s: GameState, world: World, mem?: V4Memory): Decision {
  const horizon = DECIDE_HORIZON;

  const myStr = strength(s, world.myCombat);
  const foeStr = strength(s, world.foeCombat);

  /*
   * ① 先看**有没有还没到期的承诺**（迟滞）。
   *
   * 为什么必须有：判决每回合重算会在阈值附近来回翻。v3 的注释里有一句实测——
   * "4 局翻 128 次"。这里抄它的做法：进入难、退出也难，两头都留余量。
   *
   * 但沿用不是无条件的：每条承诺都写清楚"什么情况下可以提前作废"。
   */
  const prev = mem?.decision;
  if (prev && s.turn <= prev.untilTurn) {
    if (prev.kind === 'press') {
      const cityAlive = !!prev.cityId && world.foeCities.some((c) => c.id === prev.cityId);
      /*
       * **目标城已经成废墟 → 这不是"还在打"，是"该去接管了"。**
       * 不转的话会一直按 press 造兵，把钱花光（S-001：城血 0 之后 40 手都没钱重建）。
       */
      const ruin = prev.cityId ? s.cities.find((c) => c.id === prev.cityId && c.ruined) : undefined;
      if (ruin) return takeoverDecision(s, world, mem, ruin);
      /*
       * **还能不能接着推：看账，不看兵力比**（W2，2026-11-26）。
       *
       * 旧的是"跌破 1.0 就退"，于是兵越打越少、越少越不敢推，永远攒不回 1.25。
       * 现在：这条线还在赚（或还没接火）就继续；亏了 / 卡住了才收手。
       */
      const line = prev.cityId ? s.cities.find((c) => c.id === prev.cityId) : undefined;
      const ledger = line ? lineLedger(s, mem, line) : undefined;
      /*
       * **只有"卡住"才停**，亏不停。
       *
       * 为什么：用户 2026-11-26 的口径是"**允许短期小亏**"——6 手窗口里一次净亏
       * 不该让全军掉头。实测代价：改成"亏就停"之后，S-001 每 6 手打一次、亏一次、
       * 回去造 6 手，40 手打不完；S-005 更直接——T9 净亏 125 就撤，桥头一丢再也上不去。
       *
       * "亏"在这一层只影响**换不换线**（见下面挑目标的循环：不往亏的城开新线），
       * "降预算"要等 W3 的"每批多少人"才有落点（现在没有预算这个旋钮）。
       */
      if (cityAlive && ledger && ledger.verdict !== 'stalled' && line) {
        return complete(s, world, mem, {
          kind: 'press',
          untilTurn: prev.untilTurn,
          cityId: prev.cityId,
          /*
           * **规模在一次决定期内不变**。每手重算会越算越小：第一队走了以后
           * 到货率掉到 0，下一队就变成 1 个人（W3 实测的死循环）。
           * 要调整规模，等下一次决定（开战之后有了烈度数据）再调。
           */
          men: prev.men ?? batchMen(s, world, world.myCombat.length),
          menMin: prev.menMin ?? killOneNeed(s, world),
          reason: inherit(prev.reason),
        });
      }
    } else if (prev.kind === 'defend') {
      /*
       * **威胁没解除就不转攻。**（W3.6 第 4 步）
       *
       * 旧判据是"对面身价掉到我方 0.6 以下就转攻"——那是全局比较，而且**抖**：
       * 兵一回到家，守军就"够了" → 立刻转攻 → 兵一走，城又没人 → 再转守。
       * 撤掉"每城留两个守军"之后这个抖动直接让两道题丢城（D-2-02 / P-1-03）：
       * 守了一手、第二手就全军出城，老家空着被拆。
       *
       * 现在只看一件事：**敌人还在不在门口**（`foeEta` ≤ 2 手能摸到城）。
       * 在，就继续守；走了，才回到"该打还是该发展"的正常判断。
       */
      const home = prev.cityId ? s.cities.find((c) => c.id === prev.cityId) : undefined;
      const atGate = home ? world.foeEta({ x: home.x, y: home.y }) <= 2 : false;
      /*
       * 这里仍然用**旧口径的等价物**（`state === 'lose'` = 连"在场 + 能回来的"都不够）。
       * 不能换成 `state !== 'hold'`：那会让"需要增援"也把守势无限续期，
       * 而"要不要继续守"是另一件事（下一步再单独改，一次只动一处）。
       */
      /* 服务层这只算一次，下面判断和理由都读它 */
      const outlook = home ? world.defensible(home) : undefined;
      /*
       * **第三个理由：记忆里这块地方最近还有敌人**（阶段 5 §2.1b，`S-004`）。
       *
       * 前两条都在回答"现在这一刻算不算威胁"，而 `defensible` 只数**窗口内**能到的人
       * （窗口 = 城还能撑几轮）。于是敌人退到窗口外一手，判据就说"稳" → 全军掉头去打，
       * 在开阔地上撞上那支本来只是走开了一点的部队（`S-004` 实测：12 个兵换 0 个）。
       *
       * 记忆补的正是这一格窟窿：**"看不见 / 不算威胁"不等于"没这回事"**。
       * 它只输出一个布尔，位置一律不读（旧坐标算距离会比不知道更错）。
       */
      const remembered = home ? recentFoeNear(s, world, mem, home, s.turn) : false;
      /* 只因为记忆才续期的那一种，理由要单独写：面板上不能出现"稳"却还在守 */
      const onlyMemory = !!outlook && outlook.state === 'hold' && !atGate && remembered;
      if (home && (atGate || remembered || outlook!.state === 'lose')) {
        return complete(s, world, mem, {
          kind: 'defend',
          untilTurn: prev.untilTurn,
          cityId: prev.cityId,
          /* 分兵名单跟着这一手一起续期，否则"守 A 时看不见 B"的老毛病又回来了 */
          ...(prev.holdAlso && prev.holdAlso.length > 0 ? { holdAlso: prev.holdAlso } : {}),
          reason: inherit(
            onlyMemory
              ? `${home.id} 现在看不见敌人，但记忆里这块地方最近还有敌人：先不转攻`
              : prev.reason,
          ),
        });
      }
    } else if (prev.kind === 'takeover' && myStr / Math.max(1, foeStr) < 1.25) {
      /*
       * 接管废墟的**旧判据原样保留**：打不过就先别进去。
       *
       * W2 只换"推 / 不推"，接管不属于投送。这条原来是靠兜底的 `ratio < 1.25`
       * 顺手实现的；把兜底收窄之后它跟着丢了，S-015（经济选型）实测：每手都说
       * "钱够了，派兵入驻"，但派出去的人一直走不到，`save` 模式把经济全停了。
       * 注意 `Math.max(1, foeStr)` 不能省：看不见敌人时 foeStr = 0，写成
       * `myStr < foeStr × 1.25` 永远不成立，就和旧行为分叉了（S-015 实测）。
       */
      return complete(s, world, mem, {
        kind: 'expand',
        untilTurn: prev.untilTurn,
        reason: inherit(prev.reason),
      });
    } else if (
      prev.kind === 'expand' &&
      !world.foeCities.some((c) => lineLedger(s, mem, c).verdict === 'earn')
    ) {
      /*
       * 发展期照旧走完自己的期限：只有"某条线真的在赚"才提前结束发展去加码。
       * （旧的提前退出条件是"兵力比 < 1.25"，那等于用总量比较替代"这仗值不值得打"。）
       *
       * ⚠️ 这条**只对 `expand` 生效**。原来写成"不是 press 也不是 defend"的兜底，
       * 于是接管废墟（`takeover`）也被它接过去换成"发展"——T-2-01 的入驻就是这么没的。
       */
      return complete(s, world, mem, {
        kind: 'expand',
        untilTurn: prev.untilTurn,
        reason: inherit(prev.reason),
      });
    }
  }

  /*
   * 1) **有城挡不住 → 守**（W3.6 第 3b 步，2026-11-26）。
   *
   * 旧判据是"对面总身价 > 我 ×0.9 就守"——那是**全军比较**，回答不了"这一座城要不要救"：
   * 兵都在对面城下时总身价可能还占优，可老家已经要塌了。
   * 现在读服务层算好的那一份（`world.defensible`）：守军 + 这座城的产能，挡不挡得住来犯；
   * 时间窗就是"城还能撑几轮"，所以赶不到的人不算守军、也不用来犯。
   * 最急的排前面（`rounds` 小的先救）。
   */
  /*
   * **角色门保留，另外放行"提前判出来的"那些城**（2026-11-27）。
   *
   * 角色门（`threatened` / `home`）只在敌人下一手能摸到时才认威胁，于是敌人在 2~3 手外
   * 走过来时它一直在打别的城（`D-3-01`：T1~T7 全在打那座不会动的敌城）。
   * 提前量由服务层的 `defensible` 给（`early`：城里没人 + 回不赢），这里只负责"多认这一种"，
   * **不留第二道判断**——什么时候算危险，仍然只有 `defensible` 一处回答。
   */
  const threatened = world.cities.filter(
    (c) => c.role === 'threatened' || c.role === 'home' || world.defensible(c.city).early,
  );
  /*
   * **守军里不算"已经被派去别处进攻的人"。**
   *
   * 它们在别人的城下，既不在家、也不会回来（回不回得来由计划层按距离判）。
   * 不算进来之前，D-1-01 开局会把 2 个正在攻城的兵算成守军（身价 236 = 来犯 236），
   * 判成"挡得住"→ 不守 → 6 手丢城。
   */
  const committedTo = (cityId: string): Set<string> =>
    new Set(
      (mem?.bands ?? [])
        .filter((b) => b.cityId !== cityId && world.foeCities.some((f) => f.id === b.cityId))
        .flatMap((b) => b.unitIds),
    );
  const losing = threatened
    .map((c) => ({ info: c, out: world.defensible(c.city, committedTo(c.city.id)) }))
    /*
     * **"挡得住"不够用了，要有"需要增援"这一档**（2026-11-26 22:00，用户定）。
     *
     * 原来这里写的是 `!out.hold`，而 `hold` 数的是**窗口内能赶回来的所有人**——
     * 于是"外面推得顺"反而让守军身价虚高，判据永远说"挡得住"，一次都不派人回。
     * 现在 `state` 把"在场"和"能回来"分开：只有**在场就够**才叫 hold；
     * "在场不够、加上能回来的够"是 `reinforce`——这一档必须整队召回。
     */
    .filter((x) => x.out.state !== 'hold')
    /*
     * 先救最快塌的；同样急的时候，"回去也守不住"的排在"需要增援"前面
     * （前者更危急，而且需要更果断的动作）。
     */
    .sort(
      (a, b) =>
        a.out.rounds - b.out.rounds ||
        (a.out.state === b.out.state ? 0 : a.out.state === 'lose' ? -1 : 1) ||
        a.info.foeEta - b.info.foeEta,
    );
  if (losing.length > 0) {
    const { info, out } = losing[0]!;
    /*
     * **同时需要增援的城不止一座 → 一起交给计划层分兵**（2026-11-26 23:00）。
     *
     * 一手只能点一座城，于是两路同时压过来时它只救一边（`D-3-01`：两城全丢）。
     * 最急的那座进 `cityId`，其余按急迫排进 `holdAlso`；
     * **只有一座需要增援时这里必须是空**，单城局面一个字都不该变。
     */
    const also = losing.slice(1).map((x) => x.info.city.id);
    return complete(s, world, mem, {
      kind: 'defend',
      untilTurn: s.turn + horizon,
      cityId: info.city.id,
      ...(also.length > 0 ? { holdAlso: also } : {}),
      reason: `${info.city.id} ${
        Number.isFinite(out.rounds) ? `${out.rounds} 轮内会塌` : '正在被压'
      }（${out.state === 'reinforce' ? '需要增援' : '回去也守不住'}）：${out.why}，先守${
        also.length > 0 ? `（另有 ${also.join('/')} 也要人）` : ''
      }`,
    });
  }

  /* 1.5) **有打空的城 → 接管它**（在"再打下一座"之前） */
  if (world.ruins.length > 0) {
    /*
     * 只接管"手上这座"：要么是上一段 press 的目标，要么是身边最近的那座
     * （部队已经推到城下，下一手就能进去）。远处的废墟先不碰——跑过去再被抢，
     * 不如先把眼前的事办完。
     */
    const near = [...world.ruins].sort((a, b) => {
      const da = Math.min(
        ...world.myCombat.map((u) => world.marchTurns({ x: a.x, y: a.y }, { x: u.x, y: u.y })),
        Infinity,
      );
      const db = Math.min(
        ...world.myCombat.map((u) => world.marchTurns({ x: b.x, y: b.y }, { x: u.x, y: u.y })),
        Infinity,
      );
      return da - db;
    })[0];
    if (near) return takeoverDecision(s, world, mem, near);
  }

  /*
   * 1.5) **走不到那座城 → 先架桥**（W4-4d-2，2026-11-26）。
   *
   * 判据只有一条（学 v3）：**地形连通性走不到**。桥一通这里自然不成立，立刻回到"打"。
   * 分两个阶段，顺序是用户定的——**工兵不许跑在部队前面**，否则它在河边会被守军打死：
   *
   *   · `seize`：先头部队去渡口的岸上占位（这一步只有战斗兵动）；
   *   · `build`：岸上已经有自己人、且敌人**两回合内摸不到**渡口，才让工兵上来。
   *
   * 只挑**没变废墟**的敌城：废墟走得到（地形可通行），不需要桥；而且废墟要办的是接管。
   */
  const bridgeTargets = world.foeCities
    .filter((c) => !c.ruined)
    .map((c) => ({ c, o: world.bridgeOutlook(c) }))
    .filter((x) => !x.o.reach && !!x.o.crossing);
  if (bridgeTargets.length > 0) {
    const { c, o } = bridgeTargets[0]!;
    const dir = o.crossing!.dir;
    const at = { x: o.crossing!.x, y: o.crossing!.y };
    const stand = { x: at.x - dir[0], y: at.y - dir[1] };
    /*
     * **战斗兵待的岸**：从 `at` 沿反方向退到第一块"不是桥"的陆地。
     * 桥铺到第二格之后 `stand` 已经是桥面，战斗兵再往那儿挤就会把工兵顶开
     * （4d-3 实测：桥停在第二格、工兵在桥头抖了 10 手）。
     */
    let bank = { ...stand };
    for (let i = 0; i < 6; i += 1) {
      const t = surfaceTerrain(tileAtOn(s, EARTH, bank.x, bank.y));
      if (!t || !terrainPassable(t)) break;
      if (t !== 'bridge') break;
      bank = { x: bank.x - dir[0], y: bank.y - dir[1] };
    }
    /*
     * 再退两格：战斗兵聚在桥头会把工兵挤在外面（4d-3 实测，退了 20 手都没进 buildRange）。
     * 它们只是"占岸接应"，站远两格一样接应，桥头反而能空出来给工兵。
     */
    for (let i = 0; i < 2; i += 1) {
      const nb = { x: bank.x - dir[0], y: bank.y - dir[1] };
      const t = surfaceTerrain(tileAtOn(s, EARTH, nb.x, nb.y));
      if (!t || !terrainPassable(t) || t === 'bridge' || t === 'city') break;
      bank = nb;
    }
    /*
     * "岸上有没有自己人"要按**战斗兵站的那个岸**（`bank`）算，不是按桥头。
     * 按桥头算的话，战斗兵一退到岸上（stand 已经变成桥面），就判成"岸上没人"、
     * 工兵被撤编，桥停在第二格（4d-3 实测）。
     */
    const onBank = world.myCombat.filter(
      (u) => Math.abs(u.x - bank.x) + Math.abs(u.y - bank.y) <= 3,
    ).length;
    /*
     * **只守一条门槛：岸上已有自己人。**
     *
     * 试过再加两条（敌人两回合内摸不到、没有敌人能打到岸边），用户 2026-11-26 否掉：
     * 太苛刻，实战里"顶着火力强行架桥"是常事。所以这里只问"岸上有没有人接应"，
     * 有就上工兵——打不打得过是前线的事，不是架桥这件事的判据。
     */
    const eta = world.foeEta(stand);
    const stage: 'seize' | 'build' = onBank > 0 ? 'build' : 'seize';
    return complete(s, world, mem, {
      kind: 'bridge',
      untilTurn: s.turn + horizon,
      cityId: c.id,
      bridge: { cityId: c.id, stage, at, stand, bank },
      reason:
        stage === 'seize'
          ? `到 ${c.id} 走不通（${o.why}）；先头部队先去渡口岸边 (${stand.x},${stand.y}) 占位，工兵随后`
          : `渡口 (${stand.x},${stand.y}) 已有 ${onBank} 个自己人（敌人 ${Number.isFinite(eta) ? `${eta} 回合能到` : '一时来不了'}），工兵上来铺 ${o.cost?.cells ?? '?'} 格`,
    });
  }

  /*
   * 2) **能打就打：判据是"这条路换到钱没有"，不是"我比敌人多 25%"**（W2，2026-11-26）。
   *
   * 旧判据的毛病：兵少了就不打。可打消耗战恰恰是"兵少了也该上"——用一队人的命
   * 换城血是划算的。门槛在，它就永远攒不回 1.25 倍，永远不打。
   *
   * 现在按顺序试最近的敌城：
   *   · 这条线在赚 / 还没接火 → 打它；
   *   · 亏了 / 卡住 → **换一条**（两座敌城时试下一座）；都亏就不打，回去攒。
   *
   * ⚠️ 唯一的门槛是**编队下限：至少 1 个战斗兵**。这不是"兵力比"，是"没有兵就没法开线"。
   * （原来想写 2，E-2-03 实测不行：那道题场上只有 1 个兵、敌人看不见，
   *   旧判据 `1 > 0×1.25` 会开打，下限写 2 就永远不打、发展期被经济兵吃满。）
   * W3 会用"每波成本 × 产能"把它换掉（`DESIGN-LANES-WAVES` §5）。
   */
  if (world.foeCities.length > 0 && world.myCombat.length >= 1) {
    const from = { x: world.myCombat[0]?.x ?? 0, y: world.myCombat[0]?.y ?? 0 };
    const targets = [...world.foeCities].sort(
      (a, b) => world.marchTurns(from, { x: a.x, y: a.y }) - world.marchTurns(from, { x: b.x, y: b.y }),
    );
    for (const target of targets) {
      const ledger = lineLedger(s, mem, target);
      if (ledger.verdict === 'lose' || ledger.verdict === 'stalled') continue;
      /*
       * **先清场、再砸城。**
       *
       * 判据：目标城周围还有没有"够得着这座城"的守军（它自己的移动力 + 射程）。
       * 有 → `clear`（全队打人，不砸城）；清干净 → `siege`（全队攻城）。
       *
       * 这是从 S-002 的人手答案量出来的：人类前四波（3/5/7/9 手）25 次攻击全是打人、
       * 0 次攻城，第 11 手才开始砸。
       */
      const guards = world.foeCombat.filter((f) => {
        const st = effectiveStats(s, f);
        return (
          Math.abs(f.x - target.x) + Math.abs(f.y - target.y) <=
          (st.range ?? 1) + (st.move ?? 2)
        );
      });
      return complete(s, world, mem, {
        kind: 'press',
        stage: guards.length > 0 ? 'clear' : 'siege',
        untilTurn: s.turn + horizon,
        cityId: target.id,
        men: batchMen(s, world, world.myCombat.length),
        menMin: killOneNeed(s, world),
        reason: `${ledgerText(target, ledger)}；${
          guards.length > 0 ? `${target.id} 周围还有 ${guards.length} 个守军，先清场` : `${target.id} 城下已清空，开始攻城`
        }`,
      });
    }
  }

  /* 3) 其它情况：发展（没有能打的线：兵不够，或每条线都亏/卡住） */
  return complete(s, world, mem, {
    kind: 'expand',
    untilTurn: s.turn + horizon,
    reason:
      world.myCombat.length === 0
        ? '手上一个战斗兵都没有，先发展'
        : `能打的线都亏或卡住了（${world.foeCities
            .map((c) => {
              const l = lineLedger(s, mem, c);
              return `${c.id} ${l.verdict === 'lose' ? `亏 ${l.gain}/${l.loss}` : `卡住 ${l.gain}/${l.loss}`}`;
            })
            .join('；')}），先攒兵攒钱`,
  });
}
