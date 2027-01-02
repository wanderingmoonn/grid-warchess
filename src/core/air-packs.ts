/**
 * 空军扩展：「空军」（air-corps，第四~第五时代）+「现代空军」（air-modern，第六时代）。
 *
 * ── 放在哪里 ──────────────────────────────────────────────────────────
 *
 *   src/core/air-packs.ts      ← 这个文件：6 条能力 + 18 个兵种 + 两个扩展 + 航母甲板的
 *                                空军侧实现（AirwingOps）
 *   src/core/naval-carrier.ts  ← 海军那边的契约（DECK_SPECS / AirwingOps / 收放容器）
 *   src/core/expansions.ts     ← 只加两行注册
 *
 * 引擎一行不改：空中层（能力「飞行」`fly-over`）、掠水、 
 * "地面打空中 +1 格"（`strikeDistance`）都是既有规则，空军只是**用**它们。
 *
 * ── 三条设计原则 ───────────────────────────────────────────────────────
 *
 * 1. **飞行不是免伤**。地面单位射程 ≥2 就能打到相邻的空中单位
 *    （`strikeDistance` 对"地面打空中" +1），所以一架飞机贴着防空炮站，
 *    等于把肚子亮出来。飞行买的是**机动与视野**，不是无敌。
 * 2. **每种飞机只擅长一件事**。制空的打不动地、对地的打不过制空、
 *    轰炸机只能炸城和堆、支援机不会打架。想全都要，就得多带几种。
 * 3. **便宜的一定脆**。无人机 280 金、视野 10，但它只有 40 血——
 *    它的用法是"去看、去换"，不是"去赢"。
 */

import { earthW, earthH } from './query.ts';
import { isNaval } from './naval.ts';
import { hasAbility } from './abilities.ts';
import type { AbilityDef } from './abilities.ts';
import { attackBonusAgainst } from './ability-hooks.ts';
import type { Expansion } from './expansions.ts';
import type { GameState, PlayerId, Unit, UnitTypeDef } from './types.ts';
import { boardIdOf } from './board.ts';
import { ASCENDED, ASCEND_POWER } from './gods/data.ts';
import type { AirwingOps, LaunchCtx, RecoverCtx } from './naval-carrier.ts';
import {
  CARRIER_LAUNCH_ABILITY_ID,
  CARRIER_SORTIE_STATUS_ID,
  registerAirwingOps,
  deckFree,
  deckOf,
  popPlane,
  stowPlane,
  deckSpecOf,
} from './naval-carrier.ts';
import { putStatusFromExtension } from './statuses.ts';

/* ===========================================================================
 * 一、能力
 * ======================================================================== */

/**
 * 制空：对**空中层**目标多打 12 点。
 *
 * 这条是"战斗机为什么存在"的全部答案。没有它，战斗机就只是"飞得快的高攻单位"，
 * 打轰炸机和打坦克的账一样——那空军就没有制空这个概念了。
 *
 * 判据用 `layer === 'air'`，和海军那条「区域防空」（nv-aa-cover）同一个口径，
 * 所以两条可以叠：防空巡洋舰 + 战斗机一起咬一架轰炸机，是这套规则里最贵的死法。
 */
const AIR_SUPERIORITY: AbilityDef = {
  id: 'af-superiority',
  name: '制空',
  summary: '对空中层目标造成 +12 伤害。战斗机的本职。',
  group: 'attack',
  hooks: {
    damage: [attackBonusAgainst(12, (c, target) => c.api.isAirborne(c.state, target))],
  },
};

/**
 * 对地攻击：打**地面层**目标 +14。
 *
 * 强击机、攻击机、武装直升机、无人机挂这条。它和「制空」互斥地定义了空军的
 * 两条主线：一条抢天空，一条砸地面。挂了对地的飞机去打飞机，收益只有基础值。
 */
const GROUND_STRIKE: AbilityDef = {
  id: 'af-ground-strike',
  name: '对地攻击',
  summary: '对地面层目标造成 +14 伤害。强击机与攻击机的本职。',
  group: 'attack',
  hooks: {
    damage: [attackBonusAgainst(14, (c, target) => c.api.unitLayer(c.state, target) === 'ground')],
  },
};

/**
 * 反舰：打**水面单位** +12。
 *
 * 这是空军与海军之间的第一座桥：俯冲轰炸机、舰载机、鱼雷机打船特别狠。
 * 它让"没有制空权的舰队"变成一个真实的处境——二战太平洋战场就是这么打的。
 */
const ANTI_SHIP: AbilityDef = {
  id: 'af-anti-ship',
  name: '反舰',
  summary: '对水面单位造成 +12 伤害。',
  group: 'attack',
  hooks: {
    damage: [attackBonusAgainst(12, (c, target) => isNaval(c.api.utype(c.state, target.type)))],
  },
};

/**
 * 隐身：雷达看不见，而且先手不被反击。
 *
 * 复用既有两条机制（`hidden` 走潜行判定、`noCounter` 是先手那个旗标），
 * 所以"迷雾局里贴脸才发现"这条规则对隐身机和潜艇是同一条——一致性白拿。
 *
 * 2026-11-09：`hidden` 改成"出手即现形"。隐身机 86 攻、射程 4、900 金，
 * 原先永久隐身 = 永久免费输出，比潜艇更过分。现在打法是"潜进纵深、
 * 一口吃掉一个目标、然后立刻撤出视野"，而不是飘在对面头顶上刷伤害。
 * `noCounter` 保留：那一发仍然是先手，对方只是**之后**能还手。
 */
const STEALTH: AbilityDef = {
  id: 'af-stealth',
  aiValue: { bonus: 0.08 },
  name: '隐身',
  summary:
    '迷雾局里只有相邻的敌人才发现得了它；攻击不会引来反击。一出手就现形，换回合才重新隐身。',
  group: 'move',
  hooks: { hidden: (c) => !c.self.acted, noCounter: true },
};

/**
 * 空中指挥：半径 3 格内友军攻击 +25%。
 *
 * 预警机自己一发子弹都没有，价值全在"看得远 + 空中火控数据链让整支编队打得更准"。
 * 这条也解释了为什么它该被护航——打掉一架预警机，整支编队的输出都掉一档。
 */
const AIR_COMMAND: AbilityDef = {
  id: 'af-command',
  name: '空中指挥',
  summary: '3 格内的友军攻击 +25%（多道攻击百分比光环取最强）。预警机的价值不在自己开火。',
  group: 'support',
  hooks: { aura: { label: '空中指挥', allyAtkPct: 0.25, radius: 3 } },
};

/**
 * 电子压制：半径 3 格内敌军攻击 −18%（取最强）、护甲 −3（可无限叠加）。
 *
 * 和「空中指挥」正好相反的一侧：一个加自己人，一个压制整片敌军火控与防线。
 * 摆在一起就是"要不要为了两支部队都带一架支援机"这个取舍。
 */
const JAMMING: AbilityDef = {
  id: 'af-jam',
  name: '电子压制',
  summary: '3 格内的敌军攻击 −18%（取最强）、护甲 −3（可无限叠加）。',
  group: 'support',
  hooks: { aura: { label: '电子压制', foeAtkPct: 0.18, foeArmor: -3, radius: 3 } },
};

/**
 * 可上舰：这是一架能停航母甲板的飞机。
 *
 * 判"谁能上舰"的依据是这条能力，不再是写死的兵种 id 名单——
 * 会不会有舰载型、要不要改名单，都只是兵种表上挂不挂这一条的事。
 * 重型轰炸机、运输机这种工程上永远上不去的飞机就不挂。
 */
const CARRIER_CAPABLE: AbilityDef = {
  id: 'carrier-capable',
  name: '可上舰',
  summary: '能停靠航母的甲板（每艘航母的机位有限）。',
  group: 'move',
  hooks: { carrierCapable: true },
};

/**
 * 舰载机位：这条船的甲板能收纳「可上舰」的飞机。
 *
 * 机位的数量和起降半径写在兵种自己的 `carry.deck` 上（它是这条能力的数值参数）。
 * 只有挂了这条能力的单位才收飞机——所以不是"有 carry.deck 就能收"，
 * 而是"说了能收才算能收"。
 */
const CARRIER_RECEIVER: AbilityDef = {
  id: 'carrier-receiver',
  name: '舰载机位',
  summary: '甲板能收纳「可上舰」的飞机（数量见机位数据），每回合能起飞、返航、整备。',
  group: 'support',
  valueLabel: (def) => {
    const deck = def.carry?.deck;
    if (!deck || deck.max <= 0) return null;
    return `${deck.max} 个机位 · 起降半径 ${deck.launchRange} 格`;
  },
  hooks: { carrierDeck: true },
};

const AIR_ABILITIES: AbilityDef[] = [
  AIR_SUPERIORITY,
  GROUND_STRIKE,
  ANTI_SHIP,
  STEALTH,
  AIR_COMMAND,
  JAMMING,
  CARRIER_CAPABLE,
  CARRIER_RECEIVER,
];

/* ===========================================================================
 * 二、兵种
 *
 * 数值口径同海军：V = 攻 + 0.45×血 + 5×甲 + 3×射程 + 2.5×移 + 1.5×视野（溅射每级 +4）。
 * 飞机的移/视天生高，所以它们的"贵"是买机动，不是买火力——
 * 同代陆军的 V/价比飞机高得多，这是对的：一架飞机的价值在"它够得着哪儿"。
 * ======================================================================== */

/**
 * 所有飞机共有的能力：`fly-over`「飞行」——空中层（`hooks.airLayer`）+ 掠水（能停在海上，包括深水）。
 * 2026-12-30 能力化：以前是 `{ layer: 'air', flight: true }` 两个字段，现在统一挂能力。
 */
const AIRFRAME = { abilities: ['fly-over'] as string[] };

const AIR_CORPS_UNITS: UnitTypeDef[] = [
  {
    id: 'af_balloon',
    name: '侦察气球',
    short: '球',
    era: 4,
    category: 'combat',
    cost: 90,
    move: 2,
    atk: 0,
    armor: 0,
    maxHp: 30,
    range: 0,
    vision: 9,
    ...AIRFRAME,
    // 一战前线的炮兵之眼：不能打、跑得慢、一打就掉。
    // 90 金买 9 格视野，是这个游戏里最便宜的"看见"。
    // V = 0+13.5+0+0+5+13.5 = 32 → 0.36
  },
  {
    id: 'af_scout',
    name: '侦察机',
    short: '侦',
    era: 4,
    category: 'combat',
    cost: 150,
    move: 7,
    atk: 14,
    armor: 1,
    maxHp: 45,
    range: 1,
    vision: 10,
    ...AIRFRAME,
    // 视野 10 是全场最高一档，代价是几乎打不动人。
    // V = 14+20.25+5+3+17.5+15 = 75 → 0.50
  },
  {
    id: 'af_biplane',
    name: '双翼战斗机',
    short: '翼',
    era: 4,
    category: 'combat',
    cost: 210,
    move: 8,
    atk: 26,
    armor: 2,
    maxHp: 60,
    range: 2,
    vision: 6,
    ...AIRFRAME,
    // 第一代制空权：射程 2、移动 8，能咬住对面的侦察机。
    // V = 26+27+10+6+20+9 = 98 → 0.47
  },
  {
    id: 'af_fighter',
    name: '活塞战斗机',
    short: '战',
    era: 5,
    category: 'combat',
    cost: 340,
    move: 9,
    atk: 44,
    armor: 4,
    maxHp: 80,
    range: 3,
    vision: 7,
    ...AIRFRAME,
    abilities: [...AIRFRAME.abilities, 'af-superiority'],
    // 机械化制空主力：射程 3 + 制空 +12，空战里稳吃轰炸机和强击机。
    // V = 44+36+20+9+22.5+10.5 = 142 → 0.42
  },
  {
    id: 'af_dive_bomber',
    name: '俯冲轰炸机',
    short: '俯',
    era: 5,
    category: 'combat',
    cost: 380,
    move: 8,
    atk: 62,
    armor: 3,
    maxHp: 85,
    range: 2,
    vision: 6,
    ...AIRFRAME,
    abilities: [...AIRFRAME.abilities, 'af-anti-ship'],
    // 斯图卡那条线：反舰 +12，是舰队的噩梦。但射程只有 2，
    // 贴着防空巡洋舰（区域防空 +12）就是互相换命。
    // V = 62+38.25+15+6+20+9 = 150 → 0.40
  },
  {
    id: 'af_sturmovik',
    name: '强击机',
    short: '强',
    era: 5,
    category: 'combat',
    cost: 420,
    move: 6,
    atk: 66,
    armor: 7,
    maxHp: 110,
    range: 2,
    vision: 5,
    ...AIRFRAME,
    abilities: [...AIRFRAME.abilities, 'af-ground-strike'],
    // 伊尔-2：装甲 7 是所有飞机里最厚的，对地 +14。
    // 它是"空中坦克歼击车"，不是战斗机——遇到制空机只能挨打。
    // V = 66+49.5+35+6+15+7.5 = 179 → 0.43
  },
  {
    id: 'af_heavy_bomber',
    name: '重型轰炸机',
    short: '轰',
    era: 5,
    category: 'combat',
    cost: 620,
    move: 5,
    atk: 52,
    armor: 4,
    maxHp: 160,
    range: 4,
    vision: 6,
    ...AIRFRAME,
    splash: 1,
    abilities: [...AIRFRAME.abilities, 'siege-master'],
    // B-17：射程 4、溅射 1、破城。它的目标从来不是兵，是城和堆。
    // 打野战部队性价比极低（52 攻打不动重甲），所以它必须有人护航。
    // V = 52+72+20+12+12.5+9+4 = 181 → 0.29
  },
  {
    id: 'af_transport',
    name: '运输机',
    short: '运',
    era: 5,
    category: 'combat',
    cost: 300,
    move: 8,
    atk: 4,
    armor: 3,
    maxHp: 120,
    range: 1,
    vision: 6,
    ...AIRFRAME,
    // 空运的舱位写在身上：改这一行就等于改了运力，不用再动规则。
    abilities: [...AIRFRAME.abilities, 'carry-hold'],
    carry: { hold: { max: 2 } },
    // 空运：两个舱位，能把兵丢到任何一块相邻的陆地上（越过海峡也算）。
    // 卸载的落点判定和运输船是同一条（`blockedFor`），所以不会把坦克丢进海里。
    // V = 4+54+15+3+20+9 = 105 → 0.35
  },
  {
    id: 'af_naval_plane',
    name: '舰载机',
    short: '舰',
    era: 5,
    category: 'combat',
    cost: 330,
    move: 8,
    atk: 38,
    armor: 3,
    maxHp: 70,
    range: 3,
    vision: 7,
    ...AIRFRAME,
    abilities: [...AIRFRAME.abilities, 'af-anti-ship', 'carrier-capable'],
    // **能上舰**（挂「可上舰」能力）。它比同代战斗机便宜、比俯冲轰炸机全能，
    // 但两头都不精——这正是舰载机在历史上的样子：为了能上舰，什么都得让一点。
    // V = 38+31.5+15+9+20+10.5 = 124 → 0.38
  },
];

const MODERN_AIR_UNITS: UnitTypeDef[] = [
  {
    id: 'af_jet',
    name: '喷气战斗机',
    short: '喷',
    era: 6,
    category: 'combat',
    cost: 700,
    move: 12,
    atk: 78,
    armor: 5,
    maxHp: 90,
    range: 6,
    vision: 10,
    ...AIRFRAME,
    abilities: [...AIRFRAME.abilities, 'af-superiority', 'carrier-capable'],
    // 移动 12：全游戏最快的单位，一圈能横穿半张 20×20 的图。
    // 制空 +12 + 射程 6，空战无敌——但它对地只有 78 的裸值，砸不动重甲。
  },
  {
    id: 'af_stealth',
    name: '隐身战斗机',
    short: '隐',
    era: 6,
    category: 'combat',
    cost: 900,
    move: 12,
    atk: 86,
    armor: 4,
    maxHp: 85,
    range: 6,
    vision: 10,
    ...AIRFRAME,
    abilities: [...AIRFRAME.abilities, 'af-superiority', 'af-stealth'],
    // 隐身 + 先手：迷雾局里摸到脸上才被发现，而且打你不挨反击。
    // 代价是甲 4、血 85——被护航机咬住就没了。
  },
  {
    id: 'af_attack_jet',
    name: '攻击机',
    short: '攻',
    era: 6,
    category: 'combat',
    cost: 620,
    move: 9,
    atk: 88,
    armor: 8,
    maxHp: 120,
    range: 4,
    vision: 8,
    ...AIRFRAME,
    abilities: [...AIRFRAME.abilities, 'af-ground-strike', 'carrier-capable'],
    // A-10 那一挂：对地 +14、甲 8，专治坦克集群。
  },
  {
    id: 'af_heli',
    name: '武装直升机',
    short: '直',
    era: 6,
    category: 'combat',
    cost: 480,
    move: 7,
    atk: 60,
    armor: 6,
    maxHp: 100,
    range: 5,
    vision: 9,
    ...AIRFRAME,
    abilities: [...AIRFRAME.abilities, 'af-ground-strike'],
    // 第六时代唯一武装直升机：比攻击机便宜、射程更稳，反装甲的性价比之选。
  },
  {
    id: 'af_drone',
    name: '无人机',
    short: '无',
    era: 6,
    category: 'combat',
    cost: 280,
    move: 9,
    atk: 44,
    armor: 1,
    maxHp: 40,
    range: 5,
    vision: 12,
    ...AIRFRAME,
    abilities: [...AIRFRAME.abilities, 'af-ground-strike'],
    // 消耗品：280 金、高视野、对地 +14，40 血。
  },
  {
    id: 'af_strategic',
    name: '战略轰炸机',
    short: '略',
    era: 6,
    category: 'combat',
    cost: 950,
    move: 8,
    atk: 74,
    armor: 6,
    maxHp: 200,
    range: 5,
    vision: 9,
    ...AIRFRAME,
    splash: 2,
    abilities: [...AIRFRAME.abilities, 'siege-master'],
    // 溅射 2 + 破城：一座城在它面前是"一片"而不是"一个点"。
  },
  {
    id: 'af_awacs',
    name: '预警机',
    short: '警',
    era: 6,
    category: 'combat',
    cost: 620,
    move: 8,
    atk: 0,
    armor: 4,
    maxHp: 140,
    range: 0,
    vision: 14,
    ...AIRFRAME,
    abilities: [...AIRFRAME.abilities, 'af-command', 'carrier-capable'],
    // 视野 14 + 3 格内友军攻击 +15%。自己无武器，是全场最该被护航的空中指挥核心。
  },
  {
    id: 'af_ew',
    name: '电子战机',
    short: '电',
    era: 6,
    category: 'combat',
    cost: 660,
    move: 10,
    atk: 20,
    armor: 4,
    maxHp: 110,
    range: 5,
    vision: 11,
    ...AIRFRAME,
    abilities: [...AIRFRAME.abilities, 'af-jam'],
    // 3 格内敌军攻击 −18%、护甲 −3：压制整片敌军火控与防线。
  },
  {
    id: 'af_heavy_transport',
    name: '重型运输机',
    short: '重',
    era: 6,
    category: 'combat',
    cost: 520,
    move: 10,
    atk: 6,
    armor: 4,
    maxHp: 170,
    range: 3,
    vision: 9,
    ...AIRFRAME,
    abilities: [...AIRFRAME.abilities, 'carry-hold'],
    carry: { hold: { max: 4 } },
    // 四个舱位、移动 10：一次能把半个小队丢到地图另一头。
  },
];

/* ===========================================================================
 * 三、航母甲板：空军侧的实现（海军交甲板，空军交实现）
 * ======================================================================== */

/**
 * 哪些飞机能上舰：看兵种表上挂没挂「可上舰」（`carrier-capable`）能力。
 *
 * 能不能上舰是工程问题（起落架、机翼折叠、弹射/拦阻），不是数值问题；
 * 现在是兵种自己挂能力声明，不再写死一份 id 名单。
 * 重型轰炸机、运输机这种在工程上上不去的飞机就不挂。
 */
function canBoardPlane(state: GameState, planeTypeId: string): boolean {
  return hasAbility(state.unitTypes[planeTypeId], 'carrier-capable');
}

/**
 * 这一局有没有空军（合并后只有一个包，见文件末尾的 AIR）。
 *
 * 为什么这里只认一个 id、不再列 ['air-corps','air-modern']：旧存档里的两个旧 id
 * 会在读档/建局时被迁移成 'air'（见 expansions.ts 的 normalizeExpansionIds），
 * 所以运行期只需要认合并后的那一个。本文件因此不需要反过来 import expansions.ts，
 * 那条运行时回指会把模块初始化顺序变成一个坑。
 */
function airEnabled(state: GameState): boolean {
  return (state.config.expansionIds ?? []).includes('air');
}

/** 在母舰周围找一个能停飞机的空格（空中层不占地面格，但一格只能有一架飞机） */
function findAirspace(state: GameState, carrier: Unit, radius: number): { x: number; y: number } | null {
  for (let r = 1; r <= Math.max(1, radius); r++) {
    for (let dy = -r; dy <= r; dy++) {
      for (let dx = -r; dx <= r; dx++) {
        if (Math.abs(dx) + Math.abs(dy) !== r) continue;
        const x = carrier.x + dx;
        const y = carrier.y + dy;
        if (x < 0 || y < 0 || x >= earthW(state) || y >= earthH(state)) continue;
        // 已经有飞机停在那一格就不行（同层互斥）；地面单位不影响
        const busy = state.units.some(
          (u) => u.x === x && u.y === y && (u.layer ?? state.unitTypes[u.type]?.layer) === 'air',
        );
        if (busy) continue;
        return { x, y };
      }
    }
  }
  return null;
}

/**
 * 空军交付给海军的那份实现。
 *
 * 职责边界（和 naval-carrier.ts 里那份契约逐条对应）：
 *   · 上舰资格：看飞机挂没挂「可上舰」能力（`canBoard`）；
 *   · 起飞：落点、编队、这一回合还能不能动，全归这里（`launch`）；
 *   · 回收：能不能收、收进来之后存什么（`recover`）；
 *   · 整备：每回合轮到航母时干什么（`onDeckTurnStart`）。
 * 海军那边一行都不解读这些数据，它只负责"甲板还剩几个位置"和"轮到你整备了"。
 */
const AIRWING_OPS: AirwingOps = {
  id: 'air-core',
  name: '舰载航空兵',

  canBoard: ({ state, planeTypeId }) => canBoardPlane(state, planeTypeId),

  launch: ({ state, carrier, plane }: LaunchCtx) => {
    if (!airEnabled(state)) return { ok: false as const, reason: '这一局没有开启空军扩展' };
    if (carrier.owner !== state.current) return { ok: false as const, reason: '只能放飞己方的飞机' };
    const spec = deckSpecOf(state.unitTypes[carrier.type]);
    if (!spec) return { ok: false as const, reason: '这艘船没有甲板' };
    const spot = findAirspace(state, carrier, spec.launchRange);
    if (!spot) return { ok: false as const, reason: '甲板周围没有空域了' };
    const def = state.unitTypes[plane.type];
    if (!def) return { ok: false as const, reason: '兵种表里没有这种飞机' };

    const id = `air${state.nextUnitSeq++}`;
    const launched: Unit = {
      id,
      type: plane.type,
      owner: carrier.owner,
      x: spot.x,
      y: spot.y,
      hp: Math.min(def.maxHp + (plane.ascension?.maxHpBonus ?? 0), Math.max(1, plane.hp)),
      ...(plane.ascension ? {
        layer: 'air' as const, extraAbilities: [ASCENDED, 'fly-over'],
        atkBonus: plane.ascension.atkBonus, maxHpBonus: plane.ascension.maxHpBonus,
        ...(plane.ascension.faith ? { custom: { [ASCEND_POWER]: plane.ascension.faith } } : {}),
      } : {}),
      kills: plane.kills ?? 0,
      moved: true, // 起飞始终占用移动。回收再放飞不返还已用的攻击与反击。
      acted: plane.sortie?.acted ?? false,
      ...(plane.sortie?.attacksLeft !== undefined ? { attacksLeft: plane.sortie.attacksLeft } : {}),
      ...(plane.sortie?.countersLeft !== undefined ? { countersLeft: plane.sortie.countersLeft } : {}),
    };
    // 从带「旗舰」能力的航母（如航空母舰）起飞，获得常驻全图出击增益，不依赖半径
    if ((state.unitTypes[carrier.type]?.abilities ?? []).includes(CARRIER_LAUNCH_ABILITY_ID)) {
      putStatusFromExtension(state, launched, CARRIER_SORTIE_STATUS_ID, 1, carrier, CARRIER_LAUNCH_ABILITY_ID);
    }
    state.units.push(launched);
    // 起飞成功才从甲板上取走
    popPlane(carrier, 0);
    return { ok: true as const };
  },

  recover: ({ state, carrier, plane }: RecoverCtx) => {
    if (!airEnabled(state)) return { ok: false as const, reason: '这一局没有开启空军扩展' };
    if (carrier.owner !== state.current || plane.owner !== carrier.owner) {
      return { ok: false as const, reason: '只能用己方母舰回收自己的飞机' };
    }
    if (boardIdOf(plane) !== boardIdOf(carrier)) return { ok: false as const, reason: '飞机和母舰不在同一张图上' };
    if (!AIRWING_OPS.canBoard({ state, carrier, planeTypeId: plane.type })) {
      return { ok: false as const, reason: '这种飞机上不了舰' };
    }
    if (deckFree(state.unitTypes[carrier.type], carrier) <= 0) {
      return { ok: false as const, reason: '甲板满了' };
    }
    if (Math.abs(plane.x - carrier.x) + Math.abs(plane.y - carrier.y) > 2) {
      return { ok: false as const, reason: '离母舰太远，回不来' };
    }
    stowPlane(state.unitTypes[carrier.type], carrier, plane);
    state.units = state.units.filter((u) => u.id !== plane.id);
    return { ok: true as const };
  },

  /**
   * 每回合轮到航母时：**只整备，收和放都是玩家动作**。
   *
   * 到这里为止踩过一个完整的坑，两边都得写下来，不然还会复现。
   *
   * 一开始是"先收、再修、后放"，收和放都是自动的，其中"收"还无条件：
   * 任何曼哈顿距离 ≤1 的己方舰载机，回合一开始就被塞进甲板，玩家没得选。
   * 三条撞在一起就成了死循环——
   *   ① 收进甲板；
   *   ② 同一回合"后放"又把它扔出去，落点 `findAirspace` 从 r=1 起找，
   *      正好落在①要吞掉的那一圈；
   *   ③ `launch` 把它设成 `moved: true`，当回合动不了。
   * 于是飞机每回合被收一次、扔一次，永远出不了母舰旁边那一格（实测三轮，
   * 飞机 id 每轮都换、`moved` 恒为 true、MOVE 一直被拒）。
   *
   * 删掉自动回收之后还剩半个问题：**自动放**还在，而它的触发条件只是
   * "甲板不空"。于是玩家点完「回收」，下一回合开头飞机立刻又被扔出去，
   * 回收实际等于"顺手修 8 点"，甲板永远存不下第二架，机库这个概念是空的。
   *
   * 所以两边都改成手动（`LAUNCH` / `RECOVER` 两个 Action，面板上有按钮）。
   * 甲板现在的语义是**机库**：停多久修多久，什么时候放飞由玩家决定。
   * 代价也是清楚的——停在甲板上的飞机完全不参战，放飞那回合还占掉移动。
   */
  onDeckTurnStart: ({ state, carrier }) => {
    if (!airEnabled(state)) return;
    // 没有甲板的船不用整备（顺便挡掉非航母单位）
    if (!deckSpecOf(state.unitTypes[carrier.type])) return;

    // 整备：甲板上的飞机每回合回**一半上限血量**（向上取整，不会超过满血）。
    // 原来是固定 +8，对 70 血的舰载机要九回合才修满，等于没有整备——
    // 现在残血机进甲板两回合就能再战，甲板才真的能当机库用。
    for (const p of deckOf(carrier)) {
      delete p.sortie;
      const max = (state.unitTypes[p.type]?.maxHp ?? p.hp) + (p.ascension?.maxHpBonus ?? 0);
      p.hp = Math.min(max, p.hp + Math.ceil(max / 2));
    }
  },
};

// 模块加载即注册：空军这套实现是"唯一的一份"，谁开航母都走它。
// 具体行为还会再查一次 airEnabled(state)，所以关掉扩展的对局里它什么都不做。
registerAirwingOps(AIRWING_OPS);

/** 给界面/未来动作留的显式入口：把甲板上第 index 架放飞出去 */
export function launchFromCarrier(state: GameState, carrier: Unit): { ok: boolean; reason?: string } {
  const planes = deckOf(carrier);
  const first = planes[0];
  if (!first) return { ok: false, reason: '甲板是空的' };
  const r = AIRWING_OPS.launch({ state, carrier, plane: first });
  return r.ok ? { ok: true } : { ok: false, reason: r.reason };
}

/** 给界面/未来动作留的显式入口：把贴着母舰的这架飞机收进甲板 */
export function recoverToCarrier(state: GameState, carrier: Unit, plane: Unit): { ok: boolean; reason?: string } {
  const r = AIRWING_OPS.recover({ state, carrier, plane });
  return r.ok ? { ok: true } : { ok: false, reason: r.reason };
}

/* ===========================================================================
 * 四、两个扩展
 * ======================================================================== */

/**
 * 「空军」：第四到第六时代的空中力量，一个包。
 *
 * ---------------------------------------------------------------
 * 为什么从一个包变一个包（2026-11-04）
 * ---------------------------------------------------------------
 * 以前是「空军」（第四、第五代，9 个）和「现代空军」（第六代，9 个，
 * `requires: ['pack-contemporary', 'air-corps']`）。两个包拆开的唯一理由是
 * "现代机要等第六时代"，而那件事 `requiresPack` 一个字段就能表达——
 * 现代包当年必须依赖基础包，还有个更具体的原因：它引用了基础包声明的
 * `af-superiority` / `af-ground-strike` 等能力，能力表是全局合并的，
 * 同一条不许在两处各写一份。合成一个包之后这个约束自然消失。
 *
 * 现在：勾一个「空军」，第四、第五代的飞机全部到场；第六代那 9 个
 * 挂 `requiresPack: 'pack-contemporary'`——开了「信息化」自动出现。
 *
 * 为什么从第四时代开始：第三时代（火器）之前没有"飞机"这种东西，
 * 硬塞进来就得编；而气球、双翼机、二战机群正好填第四、第五两代。
 */
export const AIR: Expansion = {
  id: 'air',
  draftGroup: 'air',
  name: '空军',
  blurb: '第四至第六时代空中力量，可搭载于航母甲板。',
  scale: 'large',
  // 喷气机那几架同样要「信息化」解锁第六代
  recommends: ['pack-contemporary'],
  summary:
    '第四至第六时代空中力量（第六代喷气机、无人机与预警机需同时开启「信息化」）。' +
    '飞行单位无视水域与部分地形损耗、提供高机动与视野，地面射程 ≥2 的单位仍可防空拦截；' +
    '舰载机可进驻海军航母甲板。',
  abilities: AIR_ABILITIES,
  units: [
    ...AIR_CORPS_UNITS,
    // 第六代：靠 requiresPack 门控，不开「信息化」就不进本局兵种表
    ...MODERN_AIR_UNITS.map((u) => ({ ...u, requiresPack: 'pack-contemporary' })),
  ],
  hooks: {},
};

/** 让规则层拿到"这一局有没有空军"的判据（也给测试用） */
export function airPackEnabled(state: GameState, player?: PlayerId): boolean {
  void player;
  return airEnabled(state);
}
