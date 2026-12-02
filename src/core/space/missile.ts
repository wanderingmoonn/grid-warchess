/**
 * 导弹（2026-12-02 第一版：只做集束导弹一种）。
 *
 * ── 三条口径，都是用户当天定的 ──────────────────────────────────
 *
 * 1. **不另做框架**。飞行用现成的 `layer: 'air'` + `flight`，多次攻击用现成的
 *    `burst`，寿命与殉爆都挂在「导弹类」能力里（见 `abilities.ts`）。
 *    这个文件只提供**数值**和那座发射井。
 *
 * 2. **放在「太空时代」包里，靠兵种级 `requiresPack` 门控**。所以：
 *    · 只开太空时代 → 没有导弹（那些格子不进场）；
 *    · 太空时代 + 信息化 → 导弹出现；
 *    · 开局面板上由 `recommends` 提示"推荐同时开信息化"。
 *    这和奇想包把第六代英雄挂在「信息化」上是同一个写法，不新开一个扩展包。
 *
 * 3. **不跨图**。导弹只在一张图上飞；跨图投送还是发射井那条线的事。
 *
 * ── 数值（2026-12-02 第一版，以后调）──────────────────────────
 *
 * 它要跟时代 6 的炮比，而不是跟人比：
 *   自行榴弹炮 ≈ 500 金，每回合 60 伤，能一直打，射程 5~6；
 *   喷气战斗机 700 金，移速 12。
 * 所以集束导弹的定位是**"快、一次性、瞬间火力密度"**：300 金换最多约 87 点伤害
 * （3 发 × 24 + 殉爆 15），代价是打完就没、射程只有 3、寿命只有 3 回合。
 */

import type { UnitTypeDef } from '../types.ts';
import type { AbilityDef } from '../abilities.ts';
import { firedTurnOf } from '../ability-hooks.ts';
import { boardIdOf } from '../board.ts';

/** 集束导弹：一回合打三发，打完这一回合末自毁 */
export const MISSILE_CLUSTER_ID = 'missile-cluster';
/** 巡航导弹：射程 7，专打后排 */
export const MISSILE_CRUISE_ID = 'missile-cruise';
/** 弹道导弹：射程 2、伤害极高，定点爆破 */
export const MISSILE_BALLISTIC_ID = 'missile-ballistic';
/** 拦截弹：射速快、专扑对面的导弹 */
export const MISSILE_INTERCEPT_ID = 'missile-intercept';

/**
 * 遥感模块的制导加成：每座让**所有导弹类**的移动力 +1（2026-12-02，A4）。
 *
 * 上限为什么不设：这东西的成本已经把上限压住了——它要一座站、一格舱位、
 * 8 电、一个航天员，而一枚集束导弹才活 3 回合。"造十座遥感"不是刷分，
 * 是拿十座舱的电去换十枚导弹多走 3 格。真要封顶，`MISSILE_HOMING_CAP`
 * 改成一个数字就行（下面求和处已经在用 `Math.min`）。
 */
export const MISSILE_HOMING_PER = 1;
/** 制导加成上限（按"座"算）。现在是软上限，写成常量只为了让它可以被一键调小 */
export const MISSILE_HOMING_CAP = 10;

/**
 * 导弹寿命的键名（写在兵种的 `traits` 里）。
 *
 * 为什么用 `traits` 而不是单开一张表，也不用核心字段：
 *   · **不能是核心字段**（`missileLife?: number`）——那等于让核心认识"导弹"，
 *     而核心只认识攻击、移动、层；
 *   · **也不该是一张 `Record<兵种 id, 数值>`**——寿命是"这个兵"的属性，
 *     和血量、攻击、射程写在一起最好读；单开一张表意味着改一个兵要跳两个文件，
 *     而且新加一枚导弹时忘了登记不会报错，只会静默用默认值。
 *   `traits` 就是核心给扩展准备的那个透传袋子（见 `types.ts` 的说明）。
 */
export const MISSILE_LIFE_KEY = 'space:missileLife';

/** 没写寿命的导弹能活几回合（加新导弹时忘了填也不会一来就死） */
export const MISSILE_LIFE_DEFAULT = 3;

/**
 * 这个兵种的导弹寿命。**不是导弹类返回 0**（0 = 不会因为年龄死）。
 *
 * `def` 缺省时按"是导弹"处理：调用方手里只有 id 的场合（老存档里兵种表可能还没补齐）
 * 也拿得到数字，而不会因为查不到定义就把导弹当成永生的。
 */
export function missileLifeOf(def?: UnitTypeDef, typeId?: string): number {
  if (def && !def.abilities?.includes('missile')) return 0;
  if (!def && !typeId) return 0;
  const raw = def?.traits?.[MISSILE_LIFE_KEY];
  return typeof raw === 'number' ? raw : MISSILE_LIFE_DEFAULT;
}

/** 门控：这些兵要「信息化」在，才进兵种表（见 setup.ts 的 expansionUnitsFor） */
export const MISSILE_REQUIRES_PACK = 'pack-contemporary';

export const MISSILE_CLUSTER: UnitTypeDef = {
  id: MISSILE_CLUSTER_ID,
  name: '集束导弹',
  short: '集',
  era: 6,
  category: 'combat',
  cost: 300,
  move: 7,
  atk: 24,
  armor: 2,
  maxHp: 40,
  range: 3,
  vision: 5,
  burst: 3,
  splash:2,
  layer: 'air',
  flight: true,
  campOnly: true,
  requiresPack: MISSILE_REQUIRES_PACK,
  traits: { [MISSILE_LIFE_KEY]: 4 },
  abilities: ['missile'],
};

export const MISSILE_CRUISE: UnitTypeDef = {
  id: MISSILE_CRUISE_ID,
  name: '巡航导弹',
  short: '巡',
  era: 6,
  category: 'combat',
  cost: 360,
  move: 8,
  atk: 90,
  armor: 2,
  maxHp: 40,
  range: 7,
  vision: 7,
  splash:1,
  layer: 'air',
  flight: true,
  campOnly: true,
  requiresPack: MISSILE_REQUIRES_PACK,
  traits: { [MISSILE_LIFE_KEY]: 6 },
  abilities: ['missile'],
};

export const MISSILE_BALLISTIC: UnitTypeDef = {
  id: MISSILE_BALLISTIC_ID,
  name: '弹道导弹',
  short: '道',
  era: 6,
  category: 'combat',
  cost: 420,
  move: 10,
  atk: 100,
  armor: 3,
  maxHp: 45,
  range: 2,
  vision: 5,
  layer: 'air',
  flight: true,
  bio: false,
  campOnly: true,
  requiresPack: MISSILE_REQUIRES_PACK,
  traits: { [MISSILE_LIFE_KEY]: 3 },
  abilities: ['missile'],
};

export const MISSILE_INTERCEPT: UnitTypeDef = {
  id: MISSILE_INTERCEPT_ID,
  name: '拦截弹',
  short: '截',
  era: 6,
  category: 'combat',
  cost: 320,
  move: 4,
  atk: 25,
  armor: 2,
  maxHp: 35,
  range: 10,
  vision: 4,
  burst: 3,
  layer: 'air',
  flight: true,
  campOnly: true,
  requiresPack: MISSILE_REQUIRES_PACK,
  traits: { [MISSILE_LIFE_KEY]: 3 },
  abilities: ['missile'],
};

/** 所有导弹兵种（发射井的白名单、测试、界面都从这里取，别再手抄一遍） */
export const ALL_MISSILES: UnitTypeDef[] = [
  MISSILE_CLUSTER,
  MISSILE_CRUISE,
  MISSILE_BALLISTIC,
  MISSILE_INTERCEPT,
];

/* ── 发射井 ─────────────────────────────────────────────────────── */

export const MISSILE_SILO_ID = 'missile_silo';

/**
 * 导弹发射井：地面建筑，只产导弹。
 *
 * 白名单只写集束导弹——以后加巡航/弹道弹，往这里加一行就够，不用改建筑。
 * `campOnly` 的兵只有"点名要造它"的产兵点造得了，所以城市那条线不会
 * 长出一枚导弹来（见 produce.ts 的 canProduce）。
 */
export const MISSILE_SILO: UnitTypeDef = {
  id: MISSILE_SILO_ID,
  name: '导弹发射井',
  short: '弹',
  era: 6,
  category: 'building',
  cost: 380,
  buildCost: 52,
  move: 0,
  atk: 0,
  armor: 10,
  maxHp: 110,
  range: 0,
  // 和发射井一样给 4：这是它唯一的"眼睛"，导弹本身视野 5，飞出去之后就靠自己
  vision: 4,
  /*
   * **1 格**（2026-12-02 实测后从 2×2 改小）。
   *
   * 原文写的是"一座井是个场地"，但真打起来 2×2 太难找地方：
   * 平原本来就有限，还要避开城、避开产兵格。一枚导弹的成本已经在价格里了，
   * 不该再收一道"地皮税"。火箭发射井仍是 2×2——那是发射设施，这个是弹药库。
   */
  footprint: 1,
  buildOn: ['plain'],
  // 四种导弹都从这一座井里出：它们是同一代同一个"弹药库"的产品，
  // 拆成四座井只会让玩家到处找"哪个井能造哪个"
  produce: { units: ALL_MISSILES.map((d) => d.id) },
  requiresPack: MISSILE_REQUIRES_PACK,
};

/**
 * 开局把「导弹发射井」加进工程队的手艺里。
 *
 * 和基础包教发射井、太空战争教接驳站同一处口径（`onMatchStart` 往
 * `builds` 里推），所以写成函数放在这里，由太空时代包调用一次。
 */
export function teachMissileSilo(builds: string[] | undefined, eraOfBuilder: number): void {
  if (!builds) return;
  // 工程队本身还没到第六时代就学不会：一枚时代 6 的井不该由二代工程师拍出来
  if (eraOfBuilder < (MISSILE_SILO.era ?? 0)) return;
  if (!builds.includes(MISSILE_SILO_ID)) builds.push(MISSILE_SILO_ID);
}

/**
 * 这个兵种算不算"导弹类"（挂在能力表上，不是按 id 猜）。
 *
 * 界面和 AI 要问"它会不会打完就没"时走这一条，别去比 id 前缀——
 * 以后加第二种导弹，前缀猜法就会漏。
 */
export function isMissile(def: UnitTypeDef | undefined): boolean {
  return !!def?.abilities?.includes('missile');
}

/** 供规则书/面板引用的说明行（发射井面板上除了产兵没有别的可写） */
export const MISSILE_LINES = [
  '导弹类：一回合里动过手，回合末自毁；打完收场的那一次**不殉爆**。',
  '被击落（不是自己收场）时，对脚下那一格炸一次，不分敌我。',
  `寿命 ${missileLifeOf(MISSILE_CLUSTER)} 个自己的回合，到点自毁并殉爆。`,
  '不跨图：只在本方所在的那张图上飞。',
];

/**
 * 「导弹类」能力（2026-12-02）。
 *
 * 为什么它在这里而不在 `abilities.ts`：只有太空包用得到它。
 * `test-rules` 里那条"能力各归各家"就是守这件事的——只被一个扩展用到、
 * 又不是那种跨代复用的通用词汇，就该跟着那个扩展走。
 * （原话记在这里，免得以后有人图省事把它搬回本体。）
 */
export const MISSILE_ABILITY: AbilityDef = {
  /*
     * 导弹类（2026-12-02）。
     *
     * 这一条描述的不是"它是导弹"，而是**一件一次性的东西怎么死**：
     * 只要它这一回合动过手，回合末就自毁，**而且炸**（脚下那一格，
     * 不分敌我）。所以它同时是"攻击后即死"和"殉爆"两条规则的入口——
     * 分两条写的话，"什么时候炸"要在两处各判一遍，迟早分叉。
     *
     * ── 为什么殉爆不能挂在 `kamikaze` 上 ─────────────────────────
     *
     * 那颗自爆手雷的规则是"谁打死它，它炸谁"，所以被防空打下来也该炸；
     * 导弹反过来：**主动打完那一下之后不该再炸一次**，否则同一枚弹在一回合里
     * 打三次、再炸一次，等于四次攻击。所以判定写在这里，用 `firedTurn`
     * 区分"我自己收的场"和"别人把我打下来"：
     *
     *   · `firedTurn === s.turn` → 是我自己打完自毁的 → **不炸**
     *   · 否则（被击落、挨了毒）→ 炸
     *
     * 代价是"同一回合开了火又被别人打掉"也不炸。这种情形只发生在集束弹
     * 还有剩余发数时被反击打死，按同一回合算一次，规则能一句话讲完：
     * **"这一回合开过火的，不炸。"**
     */
    id: 'missile',
    name: '导弹类',
    summary:
      '一回合里动过手，回合末自毁；或者活过它的寿命也自毁。' +
      '自毁时对脚下那一格造成攻击力一半的伤害，不分敌我。' +
      '**但开过火那一回合自毁的不炸**——那是它收场，不是被击落。',
    group: 'attack',
    hooks: {
      onDeath: (c) => {
        /*
         * 这一回合开过火 = 自己打完收的场：**不炸**。
         *
         * 比较的是 `s.turn - 1`，不是 `s.turn`：回合末钩子跑的时候回合号已经 +1
         * （`firedTurn` 是开火那一刻的号，也就是上一号）。第一步写成了 `=== s.turn`，
         * 结果"自己收场"那一下被当成"被击落"，照样炸了——测试里同格友军掉了血，
         * 才把这个差一回合抓出来。
         */
        const fired = firedTurnOf(c.victim);
        const fireTurn = c.state.turn - 1;
        if (fired !== undefined && (fired === fireTurn || fired === c.state.turn)) return;
        const def = c.api.utype(c.state, c.victim.type);
        const blast = Math.max(1, Math.round(def.atk / 2));
        let hit = 0;
        /*
         * 只炸**脚下那一格**（和 `kamikaze` 炸四邻不同）：导弹是砸在一点上的，
         * 不是一圈冲击波。空中层和地面层互不占格，所以这一格可能有两个人，
         * 两个都要挨——这是"不分敌我"最直白的样子。
         */
        for (const near of c.state.units) {
          if (near.id === c.victim.id) continue;
          if (boardIdOf(near) !== boardIdOf(c.victim)) continue;
          if (near.x !== c.victim.x || near.y !== c.victim.y) continue;
          // 爆炸是"攻击力的一半"，不是算好的伤害：走物理通道，该吃护甲
          c.api.hurtPhysical(c.state, near, blast, { source: c.victim });
          hit += 1;
        }
        if (hit > 0) {
          c.api.pushLog(c.state, c.victim.owner, `${def.name} 在落点炸开，波及 ${hit} 个单位`);
          c.result.blasts = hit;
        }
      },
      /*
       * 回合末自毁：这是"攻击后不立刻死"的原因。
       *
       * 如果打完就死，`burst: 3` 的集束弹只能打出第一发——那它和普通导弹没区别，
       * 而"集束"这个东西就不存在了。所以死放在**回合末**：一回合里爱打几下打几下，
       * 收场时一起消失。
       *
       * 扣血走 `hurt`（扣到 0），死亡交给规则层的 `sweepDead`——
       * 扩展不自己 `splice`，这条纪律在 `TurnEndCtx` 那里写着。
       */
      onTurnEnd: [
        {
          stage: 100,
          apply: (c) => {
            const def = c.api.utype(c.state, c.self.type);
            const age = c.state.turn - (c.self.bornTurn ?? c.state.turn);
            if (c.self.hp <= 0) return;
            if (firedTurnOf(c.self) === c.state.turn) {
              c.api.pushLog(c.state, c.self.owner, `${def.name} 打完这一轮，自毁`);
              c.hurt(c.self, c.self.hp);
              return;
            }
            const life = missileLifeOf(def, c.self.type);
            if (life > 0 && age >= life) {
              c.api.pushLog(c.state, c.self.owner, `${def.name} 燃料耗尽，自毁`);
              c.hurt(c.self, c.self.hp);
            }
          },
        },
      ],
    },
};
