/**
 * 「城郭与物料」：一座更大的城，和两种比金币更硬的东西。
 *
 * 这个扩展改的是**骨架**而不是数值：主城从 2×2 长到 3×3、建筑要分回合施工、
 * 兵要吃粮、楼要耗材、箭塔退成"看得远、守得住、但打不疼"。
 * 因为动的是骨架，它单独成文件——塞进 expansions.ts 会把那张钩子表淹掉。
 *
 * 三条设计上的取舍，写在这儿免得以后自己被自己坑：
 *
 *   1. **金币仍然是硬通货**，只是不再是唯一的。建筑升级、城市升级照旧花金币；
 *      兵种造价被拆成"三成金币 + 七成粮/材"，于是"养兵"第一次真的需要经营。
 *   2. **一种兵，多种产出**。经济单位不再各认一种地形，而是按**脚下那块地**出货：
 *      平地出粮、林丘出材。这就是"缩减经济单位种类"的落点——不是删兵，
 *      而是让"造哪种经济兵"这个问题不再有标准答案。
 *   3. **工地是真实存在的**。塔要两回合，第一回合它就是一个能被拆的工地：
 *      看得见、挡路、开不了火。于是"修塔"从瞬间动作变成需要掩护的过程。
 *   4. **经济建筑只做经济**。它的产出必须够狠（否则没人愿意把钱压在不会动的
 *      东西上），但耐久必须够差（否则它会顺手变成一堵墙）。这两件事以前是反的：
 *      产出平庸、耐久 +35%，于是最划算的用法是把它修在隘口上堵路。
 */

import { terrainNavigable } from '../../terrain-defs.ts';
import { energyBreakdown } from '../../armor.ts';
import { isNaval } from '../../naval.ts';
import { campaignEconomyGold, riverEconomy } from '../../campaign-economy.ts';
import { earthW, earthTiles } from '../../query.ts';
import { allOwnedUnits } from '../../stowed-units.ts';

import { increaseCityMaxHp } from '../../city.ts';
import { isProducer } from '../../produce.ts';
import type { Expansion } from '../../expansions.ts';
import type { GameState, PlayerId, Terrain, Unit, UnitTypeDef } from '../../types.ts';
import type { ResourceCost } from '../../resources.ts';
import { resourceName } from '../../resources.ts';
import { seatsOf } from '../../types.ts';
import { applyPackOverride, cultivationSecondaryId, fantasySecondaryId, recipeShares, spaceSecondaryId } from '../era-table.ts';
import { eraResourceOf } from '../resources.ts';
import { ALL_ERA_RESOURCES, INTERMEDIATE_RESOURCES, WOOD, METAL_ORE, OIL, CRUDE_TITANIUM, DARK_IRON, SPIRIT_HERB } from '../resources.ts';
import { activeExpansions, unitSourceIdOf } from '../../expansions.ts';
import {
  CRUCIBLE_DEF,
  CRUCIBLE_ID,
  BLAST_FURNACE_DEF,
  BLAST_FURNACE_ID,
  CUPOLA_DEF,
  HIGH_FURNACE_DEF,
  CHEMISTRY_WORKSHOP_DEF,
  ARC_FURNACE_DEF,
  CHEMICAL_PLANT_DEF,
  OIL_DRILL_DEF,
  SEMICONDUCTOR_FURNACE_DEF,
  ELECTRONIC_PLANT_DEF,
  COAL_MINE_DEF,
  COAL_MINE_ID,
  settleCrucibles,
  setCrucibleRecipe,
  type CrucibleRecipe,
  smeltRecipesForUnit,
  crucibleRecipeOf,
  isSmelter,
  CITY_WORKS_ABILITIES,
  smeltSpeedOf,
  smeltBonusOf,
  smeltTurnOutput,
  VACUUM_FURNACE_DEF,
  ASSEMBLY_PLANT_DEF,
  SUPERCONDUCT_FURNACE_DEF,
  ATOMIC_FORGE_DEF,
  COAL_MINE3_DEF,
  COAL_MINE4_DEF,
  LUMBER_YARD_DEF,
  DEEP_MINE_DEF,
  smeltPowerOf,
  smeltingPower,
} from '../production.ts';

/**
 * 2026-12-31 A 步重置：旧的造价采购系数（RES_SHARE / GOLD_SHARE /
 * ECO_GOLD_SHARE / EARLY_ECO_RES_SHARE…）已随「只折金币」取代——
 * 现在造价由 `../era-table.ts` 的 `recipeShares` 按「时代 → 资源」表算（见 modifyCost）。
 * 只留产出侧的 ECO_OUTPUT_SHARE 和耐久侧的 ECO_HP（未动）。
 *
 * 上一版的教训留在这儿（别重走）：7:3 把粮材当主成本、金币只占零头，
 * 实战里金币短缺只是被挪给了粮材；11-04 把比例对调也一样没用。
 */
const ECO_OUTPUT_SHARE = 0.8;
/**
 * 经济建筑的耐久系数。
 *
 * 普通建筑是 1.35，经济建筑只有 1.1，而且护甲再 −1。
 * 合起来：粮仓从 54 血 4 甲变成 44 血 3 甲——一支二代部队拆它从五下变成四下。
 * 这个幅度是刻意"略微"的：再狠一点，经济建筑就只剩"被人顺手拆掉"这一种命运，
 * 玩家会退回去把钱全砸在兵上，经济这套玩法就白做了。
 */
const ECO_HP = 1.1;

/**
 * 经济建筑（产金币或产粮材的那种）——它们的"反击"最该被削。
 *
 * 导出是因为**选卡也要用它**：这类建筑不进卡池（见 `draftAlwaysAllowed`）。
 * 两处必须共用同一个判据——"哪些算经济建筑"分成两份写，迟早会出现
 * "选卡里还躺着一个磨坊"这种事。
 */
export function isEcoBuilding(def: UnitTypeDef): boolean {
  // 注意 yield：粮仓与采石场的产出不写成 income，只写 yield。
  // 早先漏了这一条，"经济建筑"的整套待遇（不还手、造价减免、削耐久）
  // 全都没落到这两个建筑身上——而它们恰恰是隘口堵路的主角。
  return def.category === 'building' && (!!def.incomeByTerrain || !!def.income || !!def.yield);
}

/**
 * 经济建筑产的是粮还是材。
 *
 * 写死了 `yield` 的以它为准（粮仓产粮、采石场产材）；靠金币收入折算的按时代分
 * （时代 3 起折成建材，见 modifyYield）。
 * 造价的"吃哪种资源"和产出的"出哪种资源"共用这一个判断：**产什么就吃什么**。
 * 于是建材线是自洽的——想开石场，先得有木头和石头。
 */
function ecoResOf(def: UnitTypeDef): 'food' | 'material' {
  const y = def.yield ?? {};
  if ((y.material ?? 0) > (y.food ?? 0)) return 'material';
  if ((y.food ?? 0) > 0) return 'food';
  return def.era >= 3 ? 'material' : 'food';
}

/** 防御塔一类的工事：要施工、能驻军 */
const FORTS = ['tower', 'keep', 'battery', 'fortress', 'bunker'];

/** 本扩展新建的资源建筑 */
const NEW_BUILDINGS: UnitTypeDef[] = [
  {
    id: 'granary',
    name: '粮仓',
    short: '仓',
    era: 1,
    category: 'building',
    // 造价写的是"原价"，实际收多少由下面的钩子按资源规则折算
    cost: 55,
    costRes: { food: 33 },
    move: 0,
    atk: 0,
    armor: 4,
    maxHp: 40,
    range: 0,
    vision: 3,
    // 产粮：收上来的谷子在这里变成能吃的军粮
    // 8 → 10：产出必须够狠，玩家才愿意在"不会动的东西"上押钱
    yield: { food: 10 },
  },
  {
    // 2026-12-31 C 步：采石场 → **采矿场**（借它的美术），专职产矿石（不产金）。
    id: 'quarry',
    name: '采矿场',
    short: '矿',
    era: 1,
    category: 'building',
    cost: 90,
    costRes: { [METAL_ORE.id]: 54 },
    move: 0,
    atk: 0,
    armor: 5,
    maxHp: 46,
    range: 0,
    vision: 3,
    yield: { [METAL_ORE.id]: 13 },
  },

  // ── 建材产线的后段（时代 3/4/5）──（旧版设计：时代的「建材」已改产矿石/采集，见下）
  //
  // 伐木工（时代 2）之后，建材的"天花板"一直卡在采石场的 13/回合，
  // 而同期一个步枪兵的建材价已经是三位数。于是后期只有一条路：
  // 铺一堆二本采石场，站桩产出永远追不上时代。
  //
  // 这三个建筑的定位完全一致：**不挑地形**（写在 yield 里而不是 yieldByTerrain），
  // 造价全是建材（自己那条产线的产品），产出按 13 → 24 → 40 → 58 往上走。
  //
  // 为什么不是"越贵越划算"：按"总投入 ÷ 每回合产出"算，四者都落在 4.2~4.7 回合，
  // 采石场因为便宜还略占优。差别在**上限**：想要 350 材/回合，采石场要铺二十七座，
  // 建材基地只要六座——格子、工兵的行动、被偷袭时的损失，都不在一个量级。
  // 高级货卖的不是性价比，是"同样几格地里能挤出多少"。
  {
    id: 'brickworks',
    name: '砖窑',
    short: '砖',
    era: 3,
    category: 'building',
    cost: 150,
    costRes: { material: 83 },
    move: 0,
    atk: 0,
    armor: 4,
    maxHp: 38,
    range: 0,
    vision: 3,
    buildCost: 24,
    yield: { material: 24 },
  },
  {
    id: 'cementworks',
    name: '水泥厂',
    short: '泥',
    era: 4,
    category: 'building',
    cost: 240,
    costRes: { material: 132 },
    move: 0,
    atk: 0,
    armor: 5,
    maxHp: 44,
    range: 0,
    vision: 3,
    buildCost: 40,
    yield: { material: 40 },
  },
  {
    id: 'materialbase',
    name: '建材基地',
    short: '基',
    era: 5,
    category: 'building',
    cost: 360,
    costRes: { material: 198 },
    move: 0,
    atk: 0,
    armor: 6,
    maxHp: 52,
    range: 0,
    vision: 3,
    buildCost: 56,
    yield: { material: 58 },
  },
];

/**
 * 建材向的经济单位：把"砍木头"这条线一路接到"建材公司"。
 *
 * 为什么必须有它们：时代 2 之后再没有建材单位，而募兵只认"本代和上一代"
 * （见 rules 的 RECRUIT），所以到了蒸汽时代，伐木工连产都产不出来。
 * 于是后期的建材只能靠建筑硬撑，而建筑的天花板又停在采石场。
 *
 * 数值按"同一块丘陵、每一代大约 ×1.35"排：
 *   伐木工（2）林地 12 → 约 7 材
 *   采石工（3）丘陵 26 → 约 16 材
 *   矿队　（4）丘陵 36 → 约 22 材
 *   建材公司（5）丘陵 48 → 约 29 材
 * 单位之间不靠"更肥的地形表"取胜，靠"同一块地出得更多"——
 * 这样后期不必去抢特定的丘陵，而是"换人"就能扩产。
 */
/* ── 收税（2026-11-10） ──────────────────────────────────────────────────
 *
 * 用户定的规则：
 *   · 牧民：产出对半分成粮食与材料；
 *   · 税官：把全场粮+材的当回合产出按比例折成金币；
 *   · 其余经济单位：按脚下地形定产什么——平原/水域出粮、城市出金、其它出材。
 *
 * 为什么要一个税官：这套扩展把金币折得太狠（原来 0.8 折成粮材、只留 0.2），
 * 而"出兵"仍然要三成金币。结果就是"粮材堆成山、金币见底"——兵摆在城里造不出来。
 * 税官就是把那堆粮材换回金币的出口。
 */

/** 税官这个兵种的 id（定义在下面的 NEW_ECONOMY_UNITS 里） */
const TAX_UNIT = 'tax_collector';

/**
 * 旧建材产线（2026-12-31 21:31 用户改）：采石工→**采矿工**、矿队不变、
 * 建材公司→**采矿公司**，**全部改成产出矿石**。
 *
 * 注意：**伐木工是原版单位，不动**（用户 21:34 明确）——它不进这张表，也就还走
 * 原来的「incomeByTerrain 金 → 折 60% 成粮/材」口径。这张表只放城郭自己做的单位。
 * 它们的 `incomeByTerrain` 表照旧当"该地形折多少矿"的基准：金币留 40%，
 * 剩下 60% 折成矿石。
 */
const ORE_OUTPUT_UNITS = new Set(['quarrier', 'minecrew', 'materials']);

/**
 * 每名税官每回合从"全场粮+材"里抽多少金币。
 *
 * 0.1 = 抽一成。这个数怎么来的、为什么不能再高，见 `taxableOutputOf` 上面
 * 那段账：它不是拍出来的，是按"三成金币 = 出兵的全部金币开销"反推的。
 */
const TAX_RATE = 0.1;

/**
 * 一个经济单位站在这种地形上，产出该落到哪种资源。
 *
 * 单一出口：`modifyYield`（真正改写产出）和 `taxableOutputOf`（算税基）
 * 都调它，避免"界面上是粮、税按材算"这种两套口径。
 */
function econResAt(def: UnitTypeDef, terrain: Terrain): 'gold' | 'food' | 'material' | 'mixed' {
  // 牧民是特例：牛羊既是口粮也是皮革毛料，对半分
  if (def.id === 'herder') return 'mixed';
  if (terrain === 'city') return 'gold';
  // 水域与平原：种的就是粮。桥面也算水域（桥下还是河）
  if (terrain === 'plain' || terrainNavigable(terrain)) return 'food';
  // 森林、丘陵、高山、沼泽……剩下的都算材料
  return 'material';
}

/**
 * 这名玩家这一回合能产的**粮食与材料合计**（税基）。
 *
 * 为什么不直接调 `rules.unitYield` 累加：那会让 `city-works → rules → expansions
 * → city-works` 成环，模块初始化顺序一旦变了就是 TDZ 崩。这里的口径写死成
 * "兵种表 × 脚下地形"，和 `modifyYield` 用的是同一个 `econResAt`，
 * 差一样东西：**临水贸易加成**（经典的额外金币和战役2.0的翻倍部分均不算进税基）。
 *
 * 税官自己不算进税基——否则"N 个税官互相收税"会越叠越高。
 */
function taxableOutputOf(s: GameState, p: PlayerId): number {
  let total = 0;
  for (const u of s.units) {
    if (u.owner !== p || u.hp <= 0) continue;
    const def = s.unitTypes[u.type];
    if (!def || def.id === TAX_UNIT) continue;
    const tile = earthTiles(s)[u.y * earthW(s) + u.x];
    const terrain = tile?.terrain ?? 'plain';

    // 能直接产粮/材的（扩展自己写的 yieldByTerrain）：原样计入
    const direct = def.yieldByTerrain?.[terrain];
    if (direct) total += (direct.food ?? 0) + (direct.material ?? 0);

    const gold = def.incomeByTerrain ? (def.incomeByTerrain[terrain] ?? 0) : (def.income ?? 0);
    if (gold <= 0) continue;

    if (def.category === 'economy') {
      // 'gold' = 站在城里收钱，那份钱不变成粮材，也就不该计税
      if (econResAt(def, terrain) !== 'gold') {
        total += riverEconomy(s.config) ? campaignEconomyGold(s.config, def, gold) : gold;
      }
    } else if (isEcoBuilding(def)) {
      // 经济建筑：磨坊磨粮、工厂出材，折的是八成（见 ECO_OUTPUT_SHARE）
      total += Math.max(1, Math.round(gold * ECO_OUTPUT_SHARE));
    }
  }
  return total;
}

/**
 * 电力接入（2027-01-01 改为扩展钩子）：
 *   · `powerDraw`：这座设施是不是「耗电设备」、在开工时吃多少电（给装甲的电表算余量用）。
 *     只有装了「耗电」的设施算；停产（选了停止生产 / 没选）的不算；没开对应扩展包时
 *     设施根本不在本局（`state.unitTypes` 里没有）→ 0。
 *   · `onPowerSettled`：回合开始、电表结完余量后，按顺序给本方的耗电设施分配电；
 *     分到电的写 `u.custom['cw:powered'] = true`（`settleCrucibles` 见它才开工），
 *     没分到的写 false（停工）。
 */
function isPowerConsumer(def: UnitTypeDef, u: Unit): boolean {
  return smeltPowerOf(def) > 0 && (u.custom?.['cw:recipe'] as string | undefined) !== undefined && u.custom?.['cw:recipe'] !== 'stop';
}

/** 这名玩家此刻的时代（取自家城的最高一代；没有城就按开局时代） */
function playerEraOf(s: GameState, p: PlayerId): number {
  let era = 0;
  for (const c of s.cities) if (c.owner === p && !c.ruined) era = Math.max(era, c.era);
  return era || s.config.startEra;
}

const NEW_ECONOMY_UNITS: UnitTypeDef[] = [
  // 税官：1 时代就能造，自己一分钱不产，产的是"全场粮+材的一成"。
  //
  // 为什么标准产出全是 0：它的收入必须**看得见地**跟着别的产业走。写成
  // "基础 3 金 + 抽成"会让玩家算不清"再多一个税官到底值多少"，
  // 而沙盒类游戏的乐趣恰好在能算清这笔账。数字全在 `modifyYield` 里算。
  {
    id: TAX_UNIT,
    name: '税官',
    short: '税',
    era: 1,
    category: 'economy',
    // 比农民贵一档：它是"把粮食变成金币"的机器，开局押它意味着先不押产能
    cost: 85,
    move: 2,
    atk: 2,
    armor: 1,
    maxHp: 16,
    range: 1,
    vision: 2,
    abilities: ['terrain-income'],
    incomeByTerrain: { city: 0, plain: 0, hill: 0, forest: 0 },
  },
  {
    id: 'quarrier',
    name: '采矿工',
    short: '凿',
    era: 3,
    category: 'economy',
    cost: 140,
    move: 2,
    atk: 4,
    armor: 2,
    maxHp: 24,
    range: 1,
    vision: 2,
    // 丘陵是他吃饭的地方；林地和城郊只是"不至于白跑"
    abilities: ['terrain-income'],
    incomeByTerrain: { hill: 26, forest: 14, plain: 6, city: 6 },
  },
  {
    id: 'minecrew',
    name: '矿队',
    short: '矿',
    era: 4,
    category: 'economy',
    cost: 200,
    move: 2,
    atk: 4,
    armor: 3,
    maxHp: 26,
    range: 1,
    vision: 2,
    abilities: ['terrain-income'],
    incomeByTerrain: { hill: 40, forest: 22, plain: 9, city: 11 },
  },
  {
    id: 'materials',
    name: '采矿公司',
    short: '材',
    era: 5,
    category: 'economy',
    cost: 290,
    move: 2,
    atk: 4,
    armor: 4,
    maxHp: 30,
    range: 1,
    vision: 2,
    // 现代建材不只从山里来：城郊的拆迁料、预制件也算，所以 city 一档给得不低
    abilities: ['terrain-income'],
    incomeByTerrain: { hill: 58, forest: 31, city: 22, plain: 14 },
  },
];

/**
 * 每个建造单位该多会盖什么。
 *
 * 为什么要在这里打补丁而不是直接改 config.ts：`builds` 挂在**建造兵自己**身上，
 * 而本扩展不该改变"没开这个扩展时的劳工会什么"。开局时改本局的兵种表副本，
 * 效果只作用于这一局，原版数据一个字没动。
 *
 * 建材建筑按"谁能盖"分代，就是它的时代门槛：募兵只放本代和上一代，
 * 所以时代 5 的建筑队手上会有全部三种，而时代 3 的劳工只有砖窑。
 */
const EXTRA_BUILDS: Record<string, string[]> = {
  laborer: ['granary'],
  miller: ['quarry', 'granary'],
  // 时代 3 起：洞穴煤矿场 / 伐木场（2027-01-01 新增）
  engineer: ['quarry', 'granary', 'brickworks', 'coal-mine3', 'lumber-yard'],
  // 时代 4 起：深层煤矿场
  foreman: ['quarry', 'granary', 'brickworks', 'cementworks', 'coal-mine3', 'coal-mine4', 'lumber-yard'],
  crew: ['quarry', 'granary', 'brickworks', 'cementworks', 'materialbase', 'coal-mine3', 'coal-mine4', 'lumber-yard'],
};

/**
 * 城郭包给**别的扩展包**单位（无人矿队 / 海上钻井平台）追加的产出（2027-01-01 用户定）。
 *
 * 用户的边界：采矿工/矿队/采矿公司是城郭包自己的单位；无人矿队（装甲包）、海上钻井平台（海军包）
 * 是别人包的单位——**它们的定义与产出一个字段都不许动**。城郭包只额外给一份：
 *   · 无人矿队（`armor_minecrew`）：等量金币的矿石；
 *   · 海上钻井平台（`nv_oil_platform`）：等量金币的石油。
 * 由装甲/海军那边（或任何调用的扩展）在 `modifyYield` 末尾调它、把它加进产出即可；本函数自身也
 * 只在城郭包开着时才有意义（被调就说明调用方已经确认）。
 */
export function cityWorksExternalBonus(def: UnitTypeDef, gold: number, out: ResourceCost): void {
  if (def.id === 'armor_minecrew') {
    const n = Math.max(0, Math.round(gold));
    if (n > 0) out[METAL_ORE.id] = (out[METAL_ORE.id] ?? 0) + n;
  } else if (def.id === 'nv_oil_platform') {
    const n = Math.max(0, Math.round(gold));
    if (n > 0) out[OIL.id] = (out[OIL.id] ?? 0) + n;
  } else if (def.id === 'moon_titanium') {
    // 2027-01-01 15:02：太空包的钛采矿站顺便产粗钛（照无人矿队 / 海上钻井平台的先例）；
    // 15:29 起它的金币走 incomeByTerrain（有定居点才有），所以这里直接收 `gold` 原样折。
    const n = Math.max(0, Math.round(gold));
    if (n > 0) out[CRUDE_TITANIUM.id] = (out[CRUDE_TITANIUM.id] ?? 0) + n;
  } else if (def.id === 'cultivation-spirit-field' || def.id === 'cultivation-spirit-mine') {
    // 2027-01-01 16:28：修真灵田 → 灵草、灵矿 → 玄铁（照无人矿队 / 钛采矿站先例；**只加不减**，灵石照旧）。
    // 它们的金币是 yieldByTerrain 给的（不挂 terrain-income 能力），这里按 `gold` 折一份联动资源。
    const n = Math.max(0, Math.round(gold));
    if (n > 0) {
      const res = def.id === 'cultivation-spirit-field' ? SPIRIT_HERB.id : DARK_IRON.id;
      out[res] = (out[res] ?? 0) + n;
    }
  }
}

export function cityWorksRecruitBonus(s: GameState, player: PlayerId, earners: number, targetEarners: number): number {
  if (!s.config.expansionIds.includes('city-works') || !(earners < targetEarners)) return 0;
  const res = s.players[player].res;
  return (res?.food ?? 0) < 120 || (res?.material ?? 0) < 100 ? 30 : 0;
}

export const CITY_WORKS: Expansion = {
  id: 'city-works',
  name: '城郭与物料',
  blurb: '3×3 大主城与粮食、建材三资源经济体系。',
  summary:
    '主城扩大为 3×3，招募部队消耗粮食、修建工事消耗建材，金币退居辅助。' +
    '经济单位按脚下地形产出对应资源（平原/水域产粮、城内产金、林丘产材），并可训练「税官」将富余粮材按比例折算为金币。' +
    '同步引入全时代建材产线与可驻军的施工箭塔。',
  scale: 'large',
  /*
   * 2026-12-31 重置（A 步）：**不再和修真互斥**。
   *
   * 旧版用 `modifyResourceCost` 把原配方表整个换掉（返回全新表），和修真那套
   * 「金币折灵石」一起开会互相拆台。新规矩：**只把金币折算成资源、原配方表原样保留**
   * （见 `modifyResourceCost` 的「叠加不覆盖」），两个包可以一起开、互不覆盖。
   */
  // 主城 3×3：地图生成时就要知道，所以写在扩展上而不是开局钩子里
  citySize: 3,
  // 新资源表（2026-12-31）：8 个时代各 2 个（主/次），本局开了包才注册进本局。
  // 中间产物（矿石等）也要注册——C 步的扣料（坩埚炉）要用。
  resources: [...ALL_ERA_RESOURCES, ...INTERMEDIATE_RESOURCES],
  // 冶炼设备的两条能力（2026-12-31 20:55 / 21:08 改：名字里带数值「速度 5」「产能 0」）
  abilities: CITY_WORKS_ABILITIES,
  units: [...NEW_BUILDINGS, ...NEW_ECONOMY_UNITS, CRUCIBLE_DEF, BLAST_FURNACE_DEF, COAL_MINE_DEF, CUPOLA_DEF, HIGH_FURNACE_DEF, CHEMISTRY_WORKSHOP_DEF, ARC_FURNACE_DEF, CHEMICAL_PLANT_DEF, OIL_DRILL_DEF, SEMICONDUCTOR_FURNACE_DEF, ELECTRONIC_PLANT_DEF, VACUUM_FURNACE_DEF, ASSEMBLY_PLANT_DEF, SUPERCONDUCT_FURNACE_DEF, ATOMIC_FORGE_DEF, COAL_MINE3_DEF, COAL_MINE4_DEF, LUMBER_YARD_DEF, DEEP_MINE_DEF],
  hooks: {
    /*
     * ── 造价（2026-12-31 A 步重置 / B 步改：配料表落进 costRes）──
     *
     * 新规矩（计划 §二·二）：**只把金币折算成资源**，原配方表原样保留——
     *   总价 100% = 20% 金币 + 20% 当代次要资源 + 60% 主资源（从 n 代往前按 2/3 递减、<10 截断）。
     * `modifyCost` 只压金币那一份（20%）；**资源那一份不在这里现算了**——
     * 它在 `onMatchStart` 里写进每个兵种的 `costRes`（B 步：单位自带配料表）。
     * `recipeShares` 在 `../era-table.ts`（C 方案：按「时代 → 资源」表算）。
     */
    modifyCost: ({ unitType, cost }) => {
      // 供奉（gate-offering）单位「造价不被修正、只花金币」——由核心 recruitCost 统一挡掉，
      // 这里不再特判（以前有 `if (unitType.abilities?.includes('gate-offering')) return cost;` 的城郭专用判断，已删）。
      // 坩埚炉 / 土高炉 / 煤矿场走**定制价**（金 + 料整价，用户 20:43 / 21:19 定）——
      // 不压 20%，否则坩埚炉会变成 2 金、土高炉会变成 4 金。
      if (unitType.id === CRUCIBLE_ID || unitType.id === BLAST_FURNACE_ID || unitType.id === COAL_MINE_ID) {
        return cost;
      }
      // 金币那一份：原价 × 20%（和 `recipeShares` 的 gold 份额同一口径）。
      return Math.max(0, Math.round(Math.max(0, Math.round(cost)) * 0.2));
    },

    // ── 产出：经济单位按地形定产什么，税官把粮材换回金币 ──
    //
    // 2026-11-10 用户定口径（旧口径是"金 8 折成粮材，森林丘陵出材、其它出粮"）：
    //   · 牧民：粮食与材料各一半；
    //   · 税官：全场粮+材的一成，折成金币（见 TAX_RATE）；
    //   · 其它经济单位：**全折**，平原/水域出粮、城市出金、剩余地形出材。
    //
    // 旧口径的两条教训留在这儿，别重走：
    //   · 11-04 曾把比例对调成"六成留金"（怕升级城市没钱），结果建材掉三分之一，
    //     金币并没有因此宽裕——支出结构没变，只是把短缺挪了个地方；
    //   · 11-08 反向提到 0.8（折得更狠），金币随即变紧，这才有了 11-10 的税官。
    modifyYield: ({ state, unit, yields }) => {
      const def = state.unitTypes[unit.type];
      if (!def) return yields;

      /*
       * 税官：先算它的收入，再谈别的。
       *
       * 它不吃地形——靠的是"这一方这一回合产了多少粮材"。所以必须在
       * `gold <= 0` 的早退之前处理：它的标准产出表全是 0。
       *
       * 每名税官各抽一份（不是"总数由几个税官平分"）：上限由时代数卡着
       * （见 produceBlocked），"再补一个税官能多收多少"由此变成一个可算的问题。
       */
      if (def.id === TAX_UNIT) {
        const base = taxableOutputOf(state, unit.owner);
        const tax = Math.round(base * TAX_RATE);
        return tax > 0 ? { ...yields, gold: tax } : yields;
      }

      const gold = yields.gold ?? 0;
      if (gold <= 0) return yields;

      const ecoUnit = def.category === 'economy';
      const ecoBuilding = isEcoBuilding(def);
      if (!ecoUnit && !ecoBuilding) return yields;

      const tile = earthTiles(state)[unit.y * earthW(state) + unit.x];
      const terrain = tile?.terrain ?? 'plain';

      /*
       * 水上的东西不参与这套折算。
       *
       * 「城郭」说的是城市补给链：把金币换成粮材，喂给城里的人和工事。
       * 船跑的是贸易、钻井平台卖的是原油——它们离这条链子很远，
       * 而且都是海战包的经济核心（按金/回合定的价），折成粮食等于把它推倒重来。
       * 所以水域经济单位直接放行，保持原样。
       */
      if (isNaval(def)) return yields;

      // 经济建筑维持原口径：磨坊磨粮、工厂出材，折八成
      if (ecoBuilding) {
        // 2027-01-01：太空包的月球建筑（氦-3 采集站 / 钛采矿站）**不折**——它们靠「月球定居点 + 月面地形」
        // 才产出金币，折成粮材等于把它们从月球经济里推出去；城郭开着时保持原样，钛站额外那份粗钛由
        // 太空包自己的 modifyYield 加（cityWorksExternalBonus）。
        if (unitSourceIdOf(def.id) === 'space-age') return yields;
        const res = ecoResOf(def);
        const converted = Math.max(1, Math.round(gold * ECO_OUTPUT_SHARE));
        const out = { ...yields };
        out.gold = Math.max(0, gold - converted);
        out[res] = (out[res] ?? 0) + converted;
        return out;
      }

      // ── 旧建材产线改产矿（2026-12-31 21:31；21:40 用户改：**完全只出矿石，不产金**）。
      //   金币那部分也折成矿石——`gold` 全数变成矿石（一分金币都不留）。
      //   城里不产（那是"城里做买卖"）→ 先看地形，city 直接原样收金。
      if (ORE_OUTPUT_UNITS.has(def.id)) {
        if (terrain === 'city') return yields;
        // 这些单位只出矿石、不出金（矿区：丘陵/森林/平原/台地/盆地）；城里原样收金
        const out: ResourceCost = { ...yields, gold: 0 };
        out[METAL_ORE.id] = (out[METAL_ORE.id] ?? 0) + Math.max(1, Math.round(gold));
        return out;
      }

      // 经济单位：**折一部分、留一部分金**（2026-12-31 21:08 用户：以前也没有完全折掉，
      // 现在一点金币都没有根本没法玩）。照旧版 60/40：折 60% 成粮/材，留 40% 金币。
      const res = econResAt(def, terrain);
      // 城市里的经济单位原样收金币：那是"城里做买卖"，不是种地
      if (res === 'gold') return yields;

      const converted = Math.max(1, Math.round(gold * 0.6));
      const out: ResourceCost = { ...yields, gold: gold - converted };
      if (res === 'mixed') {
        // 牧民：一半口粮、一半皮毛细料；奇数时多出的那一点给材料（牲畜身上能用的更多）
        const food = Math.floor(converted / 2);
        out.food = (out.food ?? 0) + food;
        out.material = (out.material ?? 0) + (converted - food);
      } else {
        out[res] = (out[res] ?? 0) + converted;
      }
      // ── 经济单位按地形额外出货（2026-12-31 C 步起）：按 **gold 的比例** 加出 木头 / 矿石
      //    （平原→木头、森林→木头翻倍、丘陵/台地/坡地→矿石；见 addTerrainProduction）
      addTerrainProduction(def, terrain, gold, out);
      return out;
    },

    // ── 生产上限 / 电力 ──
    //
    // 走 `produceBlocked` 而不是在别处拦：这个钩子规则层、面板、AI 三处都认，
    // 面板上直接就是"造不了 + 一句理由"，不会出现"按钮亮着点下去被拒"。
    produceBlocked: ({ state, source, target }) => {
      if (target.id !== TAX_UNIT) return null;
      const owner = source.kind === 'city' ? source.city.owner : source.camp.owner;
      if (!owner) return null;
      const era = playerEraOf(state, owner);
      const cap = Math.max(1, era);
      const have = allOwnedUnits(state, owner, { includeTimeGap: true }).filter(
        (u) => u.type === TAX_UNIT,
      ).length;
      if (have < cap) return null;
      return `税官最多 ${cap} 个（等于当前时代），已经有 ${have} 个`;
    },

    // ── 电力：接入装甲时代的电力系统（2027-01-01 装甲包开放 `powerDraw` / `onPowerSettled`） ──
    powerDraw: ({ state, player, unit }) => {
      if (unit.owner !== player || unit.hp <= 0) return null;
      const def = state.unitTypes[unit.type];
      if (!def) return null;
      // 电表口径：**上一回合真的开着**的设备才算进需求（`cw:powered` 为 true）；
      // 新造的/停产的先按 0 算余量，等回合开始结电时再分配。
      return unit.custom?.['cw:powered'] === true ? smeltingPower(unit, def) : null;
    },
    onPowerSettled: ({ state, player }) => {
      // 电表余量（电站 + 模块 − 装甲与模块 − 上一轮开着的外部设备）：按 `s.units` 的顺序
      // 逐座分电；分到 → 本回合开工（cw:powered = true），分不到 → 停工（false）。
      // 先清掉本轮标记，让电表只按「上一轮」的设备算需求，否则停工的设备会把需求钉住。
      for (const u of state.units) {
        if (u.owner === player && u.custom && 'cw:powered' in u.custom) {
          const next = { ...u.custom };
          delete next['cw:powered'];
          u.custom = next;
        }
      }
      let left = energyBreakdown(state, player).headroom;
      for (const u of state.units) {
        if (u.owner !== player || u.hp <= 0) continue;
        const def = state.unitTypes[u.type];
        if (!def || !isPowerConsumer(def, u)) continue;
        const draw = smeltPowerOf(def);
        const ok = left >= draw;
        u.custom = { ...(u.custom ?? {}), 'cw:powered': ok };
        if (ok) left -= draw;
      }
    },

    // ── 开局：改本局的兵种表与城市 ──
    onMatchStart: ({ state }) => {
      // 1) 建造单位多会盖几样东西
      for (const [id, extra] of Object.entries(EXTRA_BUILDS)) {
        const def = state.unitTypes[id];
        if (!def) continue;
        const builds = new Set([...(def.builds ?? []), ...extra]);
        def.builds = Array.from(builds);
      }
      // 1b) 装甲时代的工程机组：建筑 era 是 6（下放一代），它是 era 7 本来盖得起来；
      //     但它的 `builds` 白名单里没写这两台——把「本局有 armor-era7」的工程机组补上
      if (Object.keys(state.unitTypes).some((id) => id.startsWith('vacuum-furnace'))) {
        const eng = state.unitTypes['armor_engineer'];
        if (eng) {
          const builds = new Set([...(eng.builds ?? []), VACUUM_FURNACE_DEF.id, ASSEMBLY_PLANT_DEF.id, SUPERCONDUCT_FURNACE_DEF.id, ATOMIC_FORGE_DEF.id]);
          eng.builds = Array.from(builds);
        }
      }
      // 1c) 时代 7/8 的工程类单位：深层矿井（era 6 建筑）它们本来盖得起来，但白名单没写
      for (const bid of Object.keys(state.unitTypes)) {
        const bdef = state.unitTypes[bid];
        if (bdef?.category !== 'builder' || bdef.era < 6) continue;
        if (!state.unitTypes['deep-mine']) continue;
        const builds = new Set([...(bdef.builds ?? []), 'deep-mine']);
        bdef.builds = Array.from(builds);
      }

      // 2) 建筑数值：更耐打、更会挣、更不还手；防御塔退成"看得远、守得住"
      for (const def of Object.values(state.unitTypes)) {
        if (def.category !== 'building') continue;

        if (FORTS.includes(def.id)) {
          // 削弱进攻、加强防御：射程不动（用户的第二种方案），视野 +2、可驻军、要施工
          def.atk = Math.max(1, Math.round(def.atk * 0.7));
          def.maxHp = Math.round(def.maxHp * 1.4);
          def.armor += 2;
          def.vision += 2;
          def.garrison = true;
          // 城郭包把墙修得更厚，塔也就更难立：点数 ×1.4（本代工兵仍是两回合，
          // 差一点的工兵会明显拖到三回合）。这是"点数"比"回合数"好用的地方——
          // 换工兵有用，而不用给每种塔各写一个回合数。
          def.buildCost = Math.round((def.buildCost ?? Math.max(6, (def.cost ?? 0) / 6)) * 1.4);
          continue;
        }

        // 兵营类：营地画成 2×2 的营垒——原版的营只有一间房，一顶帐篷。
        // 占地是原版接口（UnitTypeDef.footprint），这里只是把它用起来。
        if (isProducer(def)) {
          def.footprint = 2;
          continue;
        }

        // 普通建筑：血更厚一档
        //
        // 经济建筑是**唯一**的例外：它的耐久只加一成（普通建筑是三成半），护甲还要再减一。
        // 以前它跟着一起 +35%，于是"粮仓修在隘口"变成了一个既挡路又挣钱的买卖——
        // 挡五六下才倒、四五个回合回本，防守方几乎不用为堵路付代价。
        // 现在的分工很干脆：能挣钱的，就不耐打。
        const eco = isEcoBuilding(def);
        def.maxHp = Math.round(def.maxHp * (eco ? ECO_HP : 1.35));
        if (eco) {
          // 经济建筑不还手：它的工作是产出，不是打架
          def.atk = 0;
          // 护甲 −1：单看数字是"略微"，但配上"耐久只加一成"之后，
          // 一支二代部队拆粮仓从五下变成四下——够它多撑一回合，不够它当墙。
          def.armor = Math.max(1, def.armor - 1);
          // 收益 +20%
          if (def.income) def.income = Math.round(def.income * 1.2);
          if (def.incomeByTerrain) {
            const next: Record<string, number> = {};
            for (const [k, v] of Object.entries(def.incomeByTerrain)) {
              next[k] = Math.round((v ?? 0) * 1.2);
            }
            def.incomeByTerrain = next as typeof def.incomeByTerrain;
          }
        }
      }

      // 3) 后期经济/工程兵种：略微加强战斗力。
      //    它们本来是"花钱买的产能"，到了后期却连自保都做不到——
      //    给一点攻击和血量，让"带两把工兵铲上前线"这件事不再等于送人头。
      for (const def of Object.values(state.unitTypes)) {
        if (def.era < 3) continue;
        if (def.category !== 'economy' && def.category !== 'builder') continue;
        def.atk += 3;
        def.maxHp += 6;
        if (def.era >= 4) def.armor += 1;
      }

      // 4) 主城：血更厚（城市是这一局的核心，3×3 的城不该比 2×2 的还脆）
      for (const city of state.cities) {
        increaseCityMaxHp(city, Math.round(city.maxHp * 1.5) - city.maxHp);
      }

      // 5) 场上已有的建筑按新上限补血（开局就有城郊设施的场景、读档后的沙盒）
      for (const u of state.units) {
        const def = state.unitTypes[u.type];
        if (!def) continue;
        if (def.category === 'building' && u.hp > def.maxHp) u.hp = def.maxHp;
      }

      // 6) 起步的一点粮和材：不然第一个兵都造不出来（造价已经不是纯金币了）。
      //    按时代给，是因为高时代开局的兵更贵、吃粮更多：
      //    固定 60 粮在青铜够用五六个民兵，在蒸汽连一个步枪兵都不够。
      for (const p of seatsOf(state)) {
        const player = state.players[p];
        player.res = { ...(player.res ?? {}) };
        player.res.food = (player.res.food ?? 0) + 80 + state.config.startEra * 60;
        player.res.material = (player.res.material ?? 0) + 50 + state.config.startEra * 40;
      }
      state.log.push({
        turn: state.turn,
        player: 'A',
        text: '城郭与物料：主城扩为 3×3，兵吃粮、楼耗材，箭塔改为两回合施工且可驻军；建材产线排到现代',
      });

      // 7) 配料表：把「时代 → 资源」折算出来的配方**写进每个兵种的 `costRes`**（B 步，2026-12-31）。
      writeCostRecipes(state);
    },
    // 中途 `TOGGLE_RULE` 开城郭（不补跑 onMatchStart）——补写配料表（幂等，已写的兵种跳过）
    onRuleEnabled: ({ state }) => writeCostRecipes(state),

    /*
     * ── 生产线：冶炼 / 化工设施每回合扣料结算（2026-12-31 C 步起）──
     * 挂在 `onIncomeSettled`（收入结算之后）：每个冶炼/化工设施按所选**原始配方**投「速度 n」次，
     * 喂缺料就**不产**（也不扣）；**默认「停止生产」**。见 `../production.ts`（settleCrucibles）。
     */
    onIncomeSettled: ({ state, player }) => {
      settleCrucibles(state, player);
    },

    /*
     * ── 配方选择：冶炼 / 化工设施的「动作」页按钮（2026-12-31 C 步起；21:31 改）──
     *
     * 玩家看到的：
     *   · 按钮的 detail 写**原始配方**（配方本身，不乘速度）；
     *   · 分组标题「（速度 n · 产能 +m%）」那一行**换行**显示**当前这条配方
     *     经过速度与产能算完的实际产出**（免得来回翻设备信息）。
     * 换配方没有代价；**默认「停止生产」**。
     */
    unitActions: ({ state, unit }) => {
      const def = state.unitTypes[unit.type];
      if (!isSmelter(def)) return [];
      const n = smeltSpeedOf(def);
      const m = smeltBonusOf(def);
      const cur = crucibleRecipeOf(unit, def);
      // 先算当前配方的实际产出（放分组标题那一行，换行显示）
      const curNow = smeltNowText(cur, n, m);
      // 时代 7 起的设施耗电：分组标题里带上耗电；电不够时末尾标一句
      const power = smeltPowerOf(def);
      let powerNote = '';
      if (power > 0) {
        const powered = unit.custom?.['cw:powered'];
        powerNote = ` · 耗电 ${power}` + (powered === false ? '（电不够，本回合停工）' : '');
      }
      // 按**炉子类型**取能选的配方（不是按时代：下放一个时代后 era 和配方档对不上）
      // 2027-01-01 15:02：带 requiresPack 的联动配方只在对应扩展包开着时显示（只拦按钮）
      const livePacks = new Set(activeExpansions(state).map((e) => e.id));
      return smeltRecipesForUnit(def).filter((r) => !r.requiresPack || livePacks.has(r.requiresPack)).map((r) => {
        const stopped = r.eat.length === 0 && r.make.length === 0;
        // detail = 原始配方（不乘速度）：`每次投料扣 2 矿石 + 1 木头 → 产 2 铜`
        let detail: string;
        if (stopped) {
          detail = '什么都不消耗、什么都不产出';
        } else {
          const eat = r.eat.map((e) => `${e.n} ${resourceName(e.resource)}`).join(' + ');
          const make = r.make.map((mm) => `${mm.n} ${resourceName(mm.resource)}`).join(' + ');
          detail = `${eat} → ${make}`;
        }
        return {
          id: `cw-recipe:${r.id}`,
          label: r.name,
          group: `生产配方（速度 ${n} · 产能 +${m}%${powerNote}）\n当前配方：${curNow}`,
          detail: cur.id === r.id ? `[当前] ${detail}` : detail,
        };
      });
    },
    onUnitAction: ({ state, unit, actionId }) => {
      if (!actionId.startsWith('cw-recipe:')) return null;
      const rid = actionId.slice('cw-recipe:'.length);
      const def = state.unitTypes[unit.type];
      const found = smeltRecipesForUnit(def).find((r) => r.id === rid);
      if (!found) return `没有这条配方：${rid}`;
      if (found.requiresPack && !activeExpansions(state).some((e) => e.id === found.requiresPack)) return `这条配方要开着对应的扩展包：${found.requiresPack}`;
      setCrucibleRecipe(unit, rid);
      return null;
    },
  },
};

/**
 * 把「时代 → 资源」折算出来的配方写进每个兵种的 `costRes`（B 步：单位自带配料表）。
 *
 * 之前由 `modifyResourceCost` 每次现算；现在落到单位数据里（数据能直接列出来），
 * 别的扩展的配方（如修真的灵石）仍在钩子里叠加、不受影响。
 *
 * **幂等**：某个兵种已经带 `cw-` 资源就跳过——`onMatchStart` 与 `onRuleEnabled`
 * 开局时都会调，重跑不能重复叠加数量。
 */
function writeCostRecipes(state: GameState): void {
  for (const def of Object.values(state.unitTypes)) {
    // 坩埚炉走定制价（10 金 + 10 矿 + 10 木，用户 2026-12-31 20:43 定）——不走默认配比，否则会死锁
    if (def.id === CRUCIBLE_ID) continue;
    // 2027-01-01 15:02：太空包（space-age）的单位/设施——当代主 / 次换成钛合金 / 光学器件，往前累加照旧
    const srcPack = unitSourceIdOf(def.id);
    if (Object.keys(def.costRes ?? {}).some((id) => id.startsWith('cw-'))) continue;
    const folded = applyPackOverride(recipeShares(def.era, def.cost), def.era, def.cost, srcPack);
    const extra: ResourceCost = { ...(def.costRes ?? {}) };
    if (folded.secondary > 0) {
      const secId = srcPack === 'space-age' ? spaceSecondaryId()
        : srcPack === 'fantasy' && def.era >= 3 ? fantasySecondaryId()
        : srcPack === 'cultivation' && def.era >= 3 ? cultivationSecondaryId()
        : eraResourceOf(def.era).secondary.id;
      extra[secId] = (extra[secId] ?? 0) + folded.secondary;
    }
    for (const p of folded.primaries) {
      if (p.amount > 0) extra[p.resourceId] = (extra[p.resourceId] ?? 0) + p.amount;
    }
    if (Object.keys(extra).length > 0) def.costRes = extra;
  }
}

/**
 * 青铜时代：经济单位按脚下地形**按比例**产出 木头 / 矿石（2026-12-31 C 步；
 * 20:55 用户改：**不按固定值，按比例**）。
 *
 * 比例 = 该单位本来的**金币产出**（`gold`，被折掉那份）：
 *   · 平原 → 木头 = gold × 0.5；森林 → 木头 = gold × 1（翻倍）；
 *   · 丘陵 / 台地 / 盆地 → 矿石 = gold × 0.5；
 *   · 城市不产。
 * 有小数向上取整（至少 1）。
 */
function addTerrainProduction(def: UnitTypeDef, terrain: Terrain, gold: number, out: ResourceCost): void {
  if (def.category !== 'economy' || gold <= 0) return;
  const add = (id: string, v: number) => {
    if (v > 0) out[id] = (out[id] ?? 0) + v;
  };
  if (terrain === 'plain') add(WOOD.id, Math.ceil(gold * 0.5));
  else if (terrain === 'forest') add(WOOD.id, Math.ceil(gold * 1));
  else if (terrain === 'hill' || terrain === 'plateau' || terrain === 'valley') {
    add(METAL_ORE.id, Math.ceil(gold * 0.5));
  }
}

/**
 * 当前配方经过速度与产能算完的实际产出（给动作页分组标题那一行用）。
 * 与 `settleCrucibles` 同一公式：每次投料 × n 次 × (1+m%)，向上取整。
 */
function smeltNowText(r: CrucibleRecipe, n: number, m: number): string {
  if (r.eat.length === 0 && r.make.length === 0) return '停止生产（不消耗、不产出）';
  // 和按钮上那种写法一样：扣多少 → 产多少；两边都按「每次投料 × n 次」算，
  // 产出那边再乘 (1+m%)、向上取整。
  const eat = r.eat.map((e) => `${e.n * n} ${resourceName(e.resource)}`).join(' + ');
  const make = r.make.map((mm) => `${smeltTurnOutput(mm.n, n, m)} ${resourceName(mm.resource)}`).join(' + ');
  return `${eat} → ${make}`;
}
