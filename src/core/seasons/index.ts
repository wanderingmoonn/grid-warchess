/**
 * 「季节与气候」扩展本体。
 *
 * 表本身在 climate.ts，这里只负责把那张表**接进规则**：
 * 移动、护甲、视野、射程、产出各挂一条钩子；回合结束的伤害与维护费
 * 走不过钩子（那需要记账、写战报、正确地记击杀），所以放在 rules.ts
 * 的回合结算里，靠 `hasSeasons(state)` 判断这个扩展开没开。
 *
 * 一条设计上的取舍：**气候只改"这一格"**，不做全局乘数。
 * 所以每条钩子都先问"这个单位站在哪儿"，再查那张表。
 */

import { earthW, earthTiles } from '../query.ts';
import { boardIdOf, EARTH } from '../board.ts';
import type { Expansion, RangeCtx, TurnStartCtx, VisionCtx } from '../expansions.ts';
import { nextRandomValue } from '../rng.ts';
import type { RandomEventInfo } from '../rng.ts';
import { isNaval, SEASON_TURNS } from './climate.ts';
import { FOG_VISION_LINE as FOG_RANGE_LINE } from './effect.ts';
import { climateAt, coriolisOf, latitudeLabel, latitudeOf, latitudeSwingOf, latitudeTempOf, stepClimateField, windAt } from './field.ts';
import { effectAt, effectOfUnit } from './effect.ts';
import { climateOverlayCells, seasonLabel, weatherBlock, windArrowCells } from './view.ts';
import { seatsOf } from '../types.ts';
import type { GameState, Unit } from '../types.ts';

/** 这个扩展在这个局面里生效吗（被前置/开关过滤掉时不算） */
export function hasSeasons(s: GameState): boolean {
  return s.config.expansionIds.includes('seasons');
}

/** 单位类型（不走 rules.utype，避免规则层与扩展层互相引用） */
function defOf(s: GameState, u: Unit) {
  return s.unitTypes[u.type];
}

/**
 * 这支部队**在天气之外**实际能看多远（含兵种、装备、驻军、境界/丹药等所有
 * 非天气修正）。用来判"浓雾 / 雨天按不按得住它"——闸门比较的是**最终视野**
 * （2027-01-01 用户：不用兵种自身视野算，而是在最后结算）。
 *
 * 怎么算：从 `base`（上游所有非天气修正跑完后的值）折回天气前的值。
 * `modifyVision` 的 `base` 已经含了驻军、装备和其它扩展的加成；
 * 但天气自己（`seasons`）还没跑——它就是第一个拿 `base` 的钩子，
 * 所以这里拿到的就是"不含天气时的最终视野"，不需要另算一遍。
 */
function visionGateBase(base: number): number {
  return base;
}

/**
 * 这一格的雷暴**这一次**有没有劈到 `u` 头上（2027-01-01 用户：10% 概率）。
 *
 * 纯函数、不推进 `state.seed`：按 (seed, round, 单位 id, 格子) 散列出 [0,1)，
 * 同一轮里同一个单位/格子掷出来的结果固定（回放、联机、AI 推演三处一致）；
 * 每轮会重掷（round 变），所以"这次没劈中、下次还有机会"。
 * 走核心唯一的随机入口 `nextRandomValue`（`rng.ts` 的 S1 收口）。
 *
 * 2027-01-02（幸运儿 × 雷暴）：掷骰走核心的随机事件上下文（`tag: 'thunder'` +
 * 落点/伤害/溅射半径 + 可能受影响的单位）。**是否命中**由核心 `roll` 的拦截器定：
 *   1) 先掷骰（`nextRandomValue(seed, ctx)`）；抽出来的数 `>= chance` → 没劈中，不打扰任何人；
 *   2) 抽出来的数 `< chance`（「本次会劈中」）→ 问候选单位的 `beforeRandomEvent` 钩子：
 *      有能力的钩子说「会伤到我」→ 这次命中作废，核心换下一个随机数重抽，直到
 *      「不命中」或「命中的那一发没人受伤」（或重抽到上限放行）。
 * 天气不认识幸运儿：这里的钩子调用走核心的公共口子 `askBeforeRandomEvent`（由能力注册表
 * 注入实现），判断「会不会伤到我」全在各能力自己的钩子里。
 */
function thunderStrikes(
  s: GameState,
  u: Unit,
  chance: number,
  ed: { amount: number; splash?: number; radius?: number },
  api: import('../ability-hooks.ts').AbilityApi,
): boolean {
  if (chance <= 0) return false;
  if (chance >= 1) return true;
  const salt = (u.id.length * 131 + (u.x & 0xff) * 17 + (u.y & 0xff) + (s.round ?? 1) * 977) >>> 0;

  /* 这次随机事件的描述（和 RollVetoCtx.event 同一份）：掷骰方只负责把「这次落雷会打到谁、
   * 打多少」说清；「这次命中会不会伤到某单位、要不要重抽」由核心的随机拦截器（RollVeto）
   * 拿这个事件去问各单位能力的 `beforeRandomEvent` 钩子决定。 */
  const splash = ed.splash ?? 0;
  const splashRadius = splash > 0 ? (ed.radius ?? 1) : 0;
  const event: RandomEventInfo = {
    tag: 'thunder',
    hit: { x: u.x, y: u.y },
    board: boardIdOf(u),
    damage: ed.amount,
    chance,
    splashRadius,
    splashDamage: splash > 0 ? Math.max(1, Math.round(ed.amount * splash)) : 0,
    units: [u, ...s.units.filter((v) => {
      if (v.id === u.id || v.hp <= 0) return false;
      if (boardIdOf(v) !== boardIdOf(u)) return false;
      if (splashRadius <= 0) return false;
      return Math.abs(v.x - u.x) + Math.abs(v.y - u.y) <= splashRadius;
    })],
    state: s,
    api,
  };

  /* 一次掷骰：抽到的随机数 < chance = 命中。命中时若「会伤到」某单位（钩子说会），
   * 核心的 RollVeto 会换种子重抽（`roll` 里的循环），直到不命中或命中但没人受伤。 */
  return nextRandomValue((s.seed ^ salt) >>> 0, { tag: 'thunder', event }) < chance;
}

/**
 * 维护费交不出来时掉多少血：**生命上限的 10%，但封顶 `WEATHER_UPKEEP_HP_CAP` 点**。
 *
 * 2026-11-19 修的一个真 bug：这条原来没有封顶，于是"交不出 4 金"对一个大单位来说
 * 就是每回合掉 10% 血上限——尸骸仙帝 12000 血，潮湿天每回合掉 1200，
 * 玩家看到的战报是"天气让 1 个部队共损失 1200 点生命"。一场雨把黑暗的源头淋死了。
 *
 * 这条的定位是**一笔小磨损**，不是一次打击：普通兵（20~100 血）本来就只掉 2~10 点，
 * 封顶之后它们一点变化都没有，变的是那些"血条特别长"的东西。
 */
export const WEATHER_UPKEEP_HP_CAP = 10;
export function weatherUpkeepHpLoss(maxHp: number, ratio = 0.1): number {
  return Math.max(1, Math.min(WEATHER_UPKEEP_HP_CAP, Math.round(maxHp * ratio)));
}

/** 把 0.1°C 的整数写成 `+18.0°C` / `−4.5°C`。只给顶栏提示用。 */
function fmtSigned(tenths: number): string {
  const sign = tenths < 0 ? '−' : '+';
  const abs = Math.abs(tenths);
  return `${sign}${Math.floor(abs / 10)}.${abs % 10}°C`;
}

export const SEASONS: Expansion = {
  id: 'seasons',
  name: '季节与气候',
  blurb: '四季轮换与实时温湿风场，动态影响经济、机动与视野。',
  summary:
    '每 10 轮交替四季，每张地图按随机纬度拥有独立气候带，逐格演化气温、湿度、降水与风向。' +
    '常规冷暖与雨湿按加法修正经济产出（合计 −60%~+90%）及潮湿维护费（每单位 4 金）；' +
    '极端天气会直接左右战局：严冬/酷暑压低移速，强逆风拖慢空军，浓雾限制中短视距部队的视野与射程，降雨使射程≤4的部队射程−1/−2，风暴与雷暴造成区域伤害（吃护甲；雷暴每回合10%概率落雷），封冻冻结水面航道。城市不受气候影响。',
  scale: 'large',
  hooks: {
    /**
     * 一圈走完（`onRoundEnd`，`state.round` 刚 +1 的那一下）：温湿度场走一步。
     *
     * 2027-01-01 用户反馈「天气变化太快」：以前挂在每方回合开始（`onTurnStart`），
     * 两人局一轮走两步、三人局一轮走三步，天气场跟着走得比季节快好几倍。
     * 现在和季节同一个节拍——**每轮一步**（一轮 = 各席位各走一次）。
     *
     * 一年 40 轮 = 40 步：陆地热容 260‰ 走完 99%，水面 40‰ 只走 28%
     * （原来是 80 步走 56%）——**夏天到了海水还是凉的**，这就是相位延迟，
     * 只是比原来慢了一半。这是节奏改动，参数不跟着调。
     *
     * 它不产出任何规则效果，只更新状态。走完一圈的那一刻调，
     * 下一轮开始读到的都是新一轮的天气。
     */
    onRoundEnd: ({ state }) => {
      stepClimateField(state);
    },

    /**
     * 移动力。
     *
     * 寒冷 -25%、炎热 -25%、严冬 / 酷暑 -50%；封冻把海军按在原地，
     * 浮冰让海军慢四分之一。返回 0 表示"这一回合动不了"——
     * `movePower` 会把这个 0 原样放出去（见那边的注释）。
     */
    modifyMove: ({ state, unit, move }) => {
      const eff = effectOfUnit(state, unit);
      const def = defOf(state, unit);
      let out = move;
      if (def && isNaval(def)) {
        if (eff.navyMoveZero) return 0;
        if (eff.navyMoveMul) out *= eff.navyMoveMul;
      }
      if (eff.moveMul) out *= eff.moveMul;
      // **加法放在乘法之后**：凉爽的 +1 不该被某天的 -50% 先吃掉再说。
      // 实际只有严冬 / 酷暑会走到乘法那一步，两者不会同时出现，
      // 但顺序写死在这儿，以后加新天气时不用再想一遍。
      if (eff.moveAdd) out += eff.moveAdd;
      // 向下取整：2 点移动力在 -50% 之后是 1，不是 1.0 和 1.5 之间的某个数。
      // 少半格移动力没法表示，宁可让玩家吃亏一点也别给出错觉。
      return Math.max(0, Math.floor(out));
    },

    /**
     * 空中的步耗：**逆风每格 +1**。
     *
     * 问的是"飞进这一格"的价：拿目标格的风和这一步的方向比，
     * 逆风才收钱，顺风原价（也不打折——见 ClimateEffect.airUpwindCostAdd 的注释）。
     *
     * 只在**风够大**时收：不这样的话，全图常年有风，
     * 等于给所有空军加了一条永久减速，玩家还会觉得"凭什么"。
     * 阈值和「大风」标签共用一条（TUNING.galeAt），所以"棋盘上说大风"
     * 和"这里要多花钱"永远是同一批格子。
     */
    airStepCost: ({ state, fromIdx, toIdx, cost }) => {
      // 没有来处（部署、AI 只评估落点）：没有方向，也就谈不上逆风
      if (fromIdx < 0 || toIdx < 0) return undefined;
      const tx = toIdx % earthW(state);
      const ty = Math.floor(toIdx / earthW(state));
      const eff = effectAt(state, tx, ty);
      if (!eff.airUpwindCostAdd) return undefined;
      const w = windAt(state, tx, ty);
      const fx = fromIdx % earthW(state);
      const fy = Math.floor(fromIdx / earthW(state));
      const dot = (tx - fx) * w.x + (ty - fy) * w.y;
      if (dot >= 0) return undefined; // 顺风或侧风：不加价
      return cost + eff.airUpwindCostAdd;
    },

    /**
     * 视野。浓雾把**本来就看不太远**的部队压到 2。
     *
     * 只在有 unit 的调用里生效：那才是"这一格的雾有多大"；
     * 没有 unit 的是"这一方的整体视野"，雾属于格子不属于阵营。
     *
     * **闸门看最终视野**（2027-01-01 用户）：`base` 是上游所有非天气修正
     * （兵种、装备、驻军、境界、丹药……）跑完之后的值，不再从兵种自身视野
     * 另算一遍——天气是第一个拿 `base` 的钩子，拿到的就是不含天气时的最终值。
     * 最终视野 ≤4 才被压（用户把闸门从 5 改成 4）。
     */
    modifyVision: ({ state, unit, base }: VisionCtx) => {
      if (!unit) return base;
      const eff = effectOfUnit(state, unit);
      if (!eff.visionMax) return base;
      if (eff.fogVisionLine !== undefined && visionGateBase(base) > eff.fogVisionLine) {
        return base;
      }
      return Math.min(base, eff.visionMax);
    },

    /**
     * 攻击范围：阴雨 -1、暴雨 -2；浓雾压到 2。最少留 1 格。
     *
     * 2027-01-01 用户：雨天减射程和浓雾**走同一道闸门**——最终射程 ≤4
     * 才会被减/压，超过 4 的部队不吃雨天减射程（浓雾那边同样）。
     */
    modifyRange: ({ state, unit, range }: RangeCtx) => {
      const eff = effectOfUnit(state, unit);
      const gate = eff.fogVisionLine ?? FOG_RANGE_LINE;
      let out = range;
      if (out > gate) return Math.max(1, out);
      if (eff.rangeAdd) out += eff.rangeAdd;
      if (eff.rangeMax) out = Math.min(out, eff.rangeMax);
      return Math.max(1, out);
    },

    /**
     * 护甲：酷暑 -2（所有军队），严冬 -3（只算没驻在城里的）。
     *
     * 严冬那条要排除城里：城市自带供暖，而且"躲进城"本来就是它该有的用处，
     * 否则冬天一到，守城反而成了劣势。
     */
    modifyArmor: ({ state, defender, armor }) => {
      const eff = effectOfUnit(state, defender);
      if (!eff.armorPenalty) return armor;
      if (eff.armorPenaltyOnlyField) {
        const tile = earthTiles(state)[defender.y * earthW(state) + defender.x];
        if (tile?.cityId) return armor;
      }
      return armor - eff.armorPenalty;
    },

    /**
     * 经济产出：按**脚下那一格**的气候结算。
     *
     * 湿润气候（湿冷 / 湿热）给的是翻倍甚至 2.5 倍，代价是回合末的维护费；
     * 寒冷砍半，炎热加成，雷暴三倍。倍率作用在整张产出表上，
     * 所以"沿海平原的春天"和"内陆平原的夏天"收入会真的不一样。
     */
    modifyYield: ({ state, unit, yields }) => {
      const eff = effectOfUnit(state, unit);
      // 加成是**相加的百分点**（见 ClimateEffect.incomeBonus），这里只做一次 1+x
      const mul = 1 + (eff.incomeBonus ?? 0);
      if (mul === 1) return yields;
      const out: typeof yields = {};
      for (const [k, v] of Object.entries(yields)) {
        if (typeof v !== 'number') continue;
        out[k as keyof typeof out] = Math.round(v * mul);
      }
      return out;
    },

    /**
     * 阵营回合开始（`onTurnStart`）：雷暴 / 风暴的伤害、湿冷 / 湿热的维护费。
     *
     * 2027-01-01 用户：以前挂在**回合末**、且扫全场单位——三人局里一艘船
     * 在海上会挨 3 次雷暴（每个阵营结束都扫一遍全场）。现在改成**只在
     * 当前行动方自己的回合开始**，只结算**这个阵营自己的单位**。
     *
     * 雷暴也改了：吃护甲（走 `hurtPhysical`）、每个被雷暴覆盖的格子有
     * 10%（`thunderChance`）概率被劈——不再是必中 50 真伤。
     * 风暴（10×5 吃甲）和潮湿维护费照旧。
     */
    onTurnStart: ({ state, player, api }: TurnStartCtx) => {
      const hurtTotal: Record<string, number> = {};
      const hurtCount: Record<string, number> = {};
      const feeTotal: Record<string, number> = {};

      for (const u of [...state.units]) {
        if (u.hp <= 0) continue;
        if (u.owner !== player) continue; // 只结算当前行动方（三人局不再重复挨劈）
        const def = state.unitTypes[u.type];
        if (!def) continue;
        const eff = effectOfUnit(state, u);

        // ── 固定伤害（雷暴 / 风暴）──
        // 两种都吃护甲（走 api.hurtPhysical：先减 ownArmorOf，再扣血）。
        // 雷暴另有 10% 概率闸门（thunderChance）：每个自己的回合掷一次。
        //
        // 2027-01-01 用户：每种伤害要传**自己的名字**当来源（`sourceName`），
        // 别再一律写成「天气」——渡劫者那类"名字里含雷/电"的规则要靠它认。
        // 雷暴是 `eff.combo === 'thunder'`（它一定带 thunderChance）；其余
        // endDamage 只剩风暴（hits 10 × 5），名字按 combo 取。
        const ed = eff.endDamage;
        if (ed) {
          const hit = eff.thunderChance === undefined || thunderStrikes(state, u, eff.thunderChance, ed, api);
          if (hit) {
            const srcName =
              eff.combo === 'thunder' ? '雷暴' : eff.combo === 'storm' ? '风暴' : '天气';
            let dealtTotal = 0;
            for (let i = 0; i < ed.hits; i++) {
              dealtTotal += api.hurtPhysical(state, u, ed.amount, { sourceName: srcName });
            }
            if (dealtTotal > 0) {
              hurtTotal[u.owner] = (hurtTotal[u.owner] ?? 0) + dealtTotal;
              hurtCount[u.owner] = (hurtCount[u.owner] ?? 0) + 1;
            }
            const splash = ed.splash ?? 0;
            if (splash > 0) {
              const r = ed.radius ?? 1;
              const extra = Math.max(1, Math.round(ed.amount * splash));
              for (const v of state.units) {
                if (v.id === u.id || v.hp <= 0) continue;
                // 溅射只在**同一张图**上：雷暴打的是地球上的那一圈，
                // 不该顺着格号劈到空间站/月球上坐标相同的人
                if (boardIdOf(v) !== boardIdOf(u)) continue;
                if (Math.abs(v.x - u.x) + Math.abs(v.y - u.y) > r) continue;
                api.hurtPhysical(state, v, extra, { sourceName: srcName });
              }
            }
          }
        }

        // ── 维护费 ──
        if (eff.upkeepGold) {
          const fee = eff.upkeepGold;
          if (fee <= 0) continue;
          const p = state.players[u.owner];
          if (p.gold >= fee) {
            p.gold -= fee;
            feeTotal[u.owner] = (feeTotal[u.owner] ?? 0) + fee;
          } else if (eff.upkeepHpRatio) {
            // 潮湿维护费交不出 → 掉血。来源名写「维护费」（2027-01-01 用户），
            // 让它和雷暴/风暴一样有能认出来的名字。
            const d = weatherUpkeepHpLoss(def.maxHp ?? 1);
            api.hurt(state, u, d, { sourceName: '维护费' });
            hurtTotal[u.owner] = (hurtTotal[u.owner] ?? 0) + d;
            hurtCount[u.owner] = (hurtCount[u.owner] ?? 0) + 1;
          }
        }
      }

      // 回合开始钩子里造成的死亡不一定会被核心的 sweepDead 扫到（见破晓之时），
      // 这里对归零的单位主动走死亡流程。
      for (const u of [...state.units]) {
        if (u.hp <= 0) api.killUnit(state, u, undefined, `${state.unitTypes[u.type]?.name ?? u.type} 在天气中倒下`);
      }

      for (const p of seatsOf(state)) {
        const dmg = hurtTotal[p] ?? 0;
        const fee = feeTotal[p] ?? 0;
        if (dmg > 0) api.pushLog(state, p, `天气让 ${hurtCount[p]} 个部队共损失 ${dmg} 点生命`);
        if (fee > 0) api.pushLog(state, p, `部队维护费支出 ${fee} 金`);
      }
    },

    // ── 展示：侧栏天气块 / 顶栏季节 / 天气视图 ──────────
    //
    // 这三条以前是核心里的具名口子：`TopbarState.season` 一个字段、
    // `ui/panel.ts` 直接 import 气候表拼天气块。现在核心只认
    // 「一段 HTML」「一枚徽章」「一层染色」，不认识"季节""天气"。
    getTilePanelHtml: ({ state, x, y, unit, board }) => {
      /*
       * 只在地球上算天气。
       *
       * 气候是按"地形 + 海陆 + 纬度"推的，那套数据只对**地球那张图**成立。
       * 空间站的格子在站内是 (3,2)、在地球上也是 (3,2)，不判图就会给一座
       * 封闭的空间站报出"晴，23°C"——玩家一眼看出这是串台。
       * 月球同理（那边是月壤，也没有大气）。
       */
      if ((board ?? EARTH) !== EARTH) return null;
      const c = climateAt(state, x, y);
      // 标题分两种：点空格子看到的是"这里的天气"，点单位看到的是"脚下的天气"。
      // 文案差别很小，但玩家会因此知道"这是按格算的，不是我身上的状态"。
      const title = unit ? '脚下的天气' : '这里的天气';
      return `<div class="card-title" style="margin-top:12px">${title}</div>${weatherBlock(state, x, y, c)}`;
    },
    topbarBadges: ({ state }) => {
      const out = [
        {
          id: 'seasons-season',
          text: seasonLabel(state.round ?? 1),
          hint: `季节：每 ${SEASON_TURNS} 轮换一季`,
        },
      ];
      /*
       * 纬度：地图种子决定这张图在赤道附近还是靠极地（−60°~+60°）。
       *
       * 2026-12-14 从"偏南/偏北"改成真度数（用户定的），因为纬度现在不只影响
       * 冷热——年温差和地转偏向力也按它算，玩家该知道自己在哪一条带上。
       * 显示成 `N34°` / `S18°` / `0°`（零度也带度号）。
       *
       * 提示里把"它到底改变了什么"写全：只有年均温的话，玩家会以为
       * 北纬 60° 只是"冷 10 度"，其实那里冬天长得吓人。
       */
      const lat = latitudeOf(state.seed);
      const north = lat > 0;
      out.push({
        id: 'seasons-latitude',
        text: latitudeLabel(lat),
        hint:
          `${north ? '北纬' : lat < 0 ? '南纬' : '赤道'} ${Math.abs(Math.round(lat))}°：`
          + `全年基准 ${fmtSigned(latitudeTempOf(lat))}，`
          + `冬夏温差 ×${latitudeSwingOf(lat).toFixed(2)}`
          + (Math.abs(lat) >= 30 ? `，风每步偏转 ${Math.abs(coriolisOf(state.seed))}‰` : ''),
      });
      return out;
    },
    boardViews: () => [
      {
        id: 'seasons-weather',
        label: '天气',
        hint: '看视野内的天气分布；点一下钉住，再点取消',
        /*
         * 只在地球上画。天气是按"地形 + 海陆 + 纬度"推的，那套数据只对地球成立；
         * 空间站和月球上打开「天气」应该是**一片空白**，而不是把地球那张图的
         * 气候按同一组坐标糊上去（玩家一眼就知道串台了，还会以为站上在下雨）。
         */
        cells: ({ state, board }) => ((board ?? EARTH) === EARTH ? climateOverlayCells(state) : []),
        /*
         * 风向只画大风区（见 windArrowCells），而且走 `arrows` 不给字符：
         * 方向是数据，界面按相机旋转去画——走 `glyph` 的话箭头朝向是死的，
         * 视角一转就和地形对不上。
         */
        arrows: ({ state, board }) => ((board ?? EARTH) === EARTH ? windArrowCells(state) : []),
      },
    ],
  },
};
