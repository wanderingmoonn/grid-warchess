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
import type { Expansion, RangeCtx, TurnEndCtx, VisionCtx } from '../expansions.ts';
import { activeExpansions } from '../expansions.ts';
import { isNaval, SEASON_TURNS } from './climate.ts';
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
 * 不受天气影响时，这支部队能看多远。
 *
 * 只用来判"浓雾按不按得住它"，所以只求量级对：从**兵种自身的视野**起算，
 * 再把其它扩展给的视野加成叠上来（境界、丹药那一类），跳过天气自己。
 * 不走 `rules.visionOf`——规则层反过来 import 这个文件，成环。
 *
 * 驻军抬视野这类核心细节这里没算：判的是 4 这条线，差一两格不影响结论。
 */
function visionBeforeFog(s: GameState, u: Unit): number {
  let r = defOf(s, u)?.vision ?? 0;
  for (const e of activeExpansions(s)) {
    if (e.id === 'seasons' || !e.hooks.modifyVision) continue;
    r = e.hooks.modifyVision({ state: s, player: u.owner, unit: u, base: r });
  }
  return r;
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
    '极端天气会直接左右战局：严冬/酷暑压低移速，强逆风拖慢空军，浓雾限制中短视距部队的视野与射程，风暴与雷暴造成区域伤害，封冻冻结水面航道。城市不受气候影响。',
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
     * 视野 5 以上的部队（2027-01-01 用户把闸门从 5 改成 4）不受影响：
     * 一律压到 2 等于把"看得远"这个卖点从它们身上没收掉，玩家会觉得
     * "我养到五境还是被雾糊住"。雾只收拾那些本来就靠得近才看得见的部队。
     */
    modifyVision: ({ state, unit, base }: VisionCtx) => {
      if (!unit) return base;
      const eff = effectOfUnit(state, unit);
      if (!eff.visionMax) return base;
      if (eff.fogVisionLine !== undefined && visionBeforeFog(state, unit) > eff.fogVisionLine) {
        return base;
      }
      return Math.min(base, eff.visionMax);
    },

    /** 攻击范围：阴雨 -1、暴雨 -2；浓雾压到 2（和视野同一道闸）。最少留 1 格。 */
    modifyRange: ({ state, unit, range }: RangeCtx) => {
      const eff = effectOfUnit(state, unit);
      let out = range;
      if (eff.rangeAdd) out += eff.rangeAdd;
      if (eff.rangeMax) {
        // 和视野用同一把尺子：雾按不住的部队，射程也不该被按
        const caught =
          eff.fogVisionLine === undefined || visionBeforeFog(state, unit) <= eff.fogVisionLine;
        if (caught) out = Math.min(out, eff.rangeMax);
      }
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
     * 回合末：雷暴 / 风暴的伤害，湿冷 / 湿热的维护费。
     *
     * 战报按"每方一条"汇总，不逐兵写。天气一次性打到全场十几个单位，
     * 逐个写会把战报刷屏，玩家反而看不见真正重要的那几条。
     */
    onTurnEnd: ({ state, hurt, log }: TurnEndCtx) => {
      const hurtTotal: Record<string, number> = { A: 0, B: 0 };
      const hurtCount: Record<string, number> = { A: 0, B: 0 };
      const feeTotal: Record<string, number> = { A: 0, B: 0 };

      for (const u of [...state.units]) {
        const def = state.unitTypes[u.type];
        if (!def) continue;
        const eff = effectOfUnit(state, u);

        // ── 固定伤害 ──
        // 雷暴是雷劈：50 点真伤、不看护甲，周围 1 格再吃一半。
        // 风暴是风刮：5 次 10 点**普通伤害**，每一下都吃护甲。
        const ed = eff.endDamage;
        if (ed) {
          let dmg = 0;
          for (let i = 0; i < ed.hits; i++) {
            // 雷暴（50 点）是真伤，不看护甲；风暴（5 点）吃护甲。
            //
            // **不设保底**：10×5 的意图就是"5 甲以下重伤、5 甲以上免伤"——
            // 护甲在风暴里是一条硬门槛，不是可以慢慢磨穿的减伤。
            dmg += ed.amount >= 50 ? ed.amount : Math.max(0, ed.amount - (def.armor ?? 0));
          }
          if (dmg > 0) {
            hurt(u, dmg);
            hurtTotal[u.owner] = (hurtTotal[u.owner] ?? 0) + dmg;
            hurtCount[u.owner] = (hurtCount[u.owner] ?? 0) + 1;
          }
          const splash = ed.splash ?? 0;
          if (splash > 0) {
            const r = ed.radius ?? 1;
            const extra = Math.max(1, Math.round(ed.amount * splash));
            for (const v of state.units) {
              if (v.id === u.id) continue;
              // 溅射也只在**同一张图**上：雷暴打的是地球上的那一圈，
              // 不该顺着格号劈到空间站/月球上坐标相同的人（跨图之后
              // "隔壁"这件事本身就不成立）
              if (boardIdOf(v) !== boardIdOf(u)) continue;
              if (Math.abs(v.x - u.x) + Math.abs(v.y - u.y) > r) continue;
              hurt(v, extra);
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
            const d = weatherUpkeepHpLoss(def.maxHp ?? 1);
            hurt(u, d);
            hurtTotal[u.owner] = (hurtTotal[u.owner] ?? 0) + d;
            hurtCount[u.owner] = (hurtCount[u.owner] ?? 0) + 1;
          }
        }
      }

      for (const p of seatsOf(state)) {
        const dmg = hurtTotal[p] ?? 0;
        const fee = feeTotal[p] ?? 0;
        if (dmg > 0) log(p, `天气让 ${hurtCount[p]} 个部队共损失 ${dmg} 点生命`);
        if (fee > 0) log(p, `部队维护费支出 ${fee} 金`);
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
