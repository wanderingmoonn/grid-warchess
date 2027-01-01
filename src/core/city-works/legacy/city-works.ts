/**
 * 「城郭与物料」：一座更大的城，和一套按时代走的多资源经济。
 *
 * 这个扩展改的是**骨架**而不是数值：主城从 2×2 长到 3×3、建筑要分回合施工、
 * 兵吃时代资源、箭塔退成"看得远、守得住、但打不疼"。
 * 因为动的是骨架，它单独成文件——塞进 expansions.ts 会把那张钩子表淹掉。
 *
 * 设计上的取舍，写在这儿免得以后自己被自己坑：
 *
 *   1. **金币仍然是硬通货**，只是不再是唯一的。建筑升级、城市升级照旧花金币；
 *      普通单位造价被拆成「两成金币 + 两成当代次要资源 + 六成主资源」（见 ../era-table.ts），
 *      于是"养兵"第一次真的需要经营。供奉单位例外（核心统一挡：只花金币）。
 *   2. **一种兵，多种产出**。经济单位不再各认一种地形，而是按**脚下那块地**出货：
 *      平原折木头、森林折得更多、丘陵折矿石；城市里收金。这就是"缩减经济单位种类"的落点——
 *      不是删兵，而是让"造哪种经济兵"这个问题不再有标准答案。
 *   3. **工地是真实存在的**。塔要两回合，第一回合它就是一个能被拆的工地：
 *      看得见、挡路、开不了火。于是"修塔"从瞬间动作变成需要掩护的过程。
 *   4. **经济建筑只做经济**。它的耐久必须够差（否则它会顺手变成一堵墙）——能挣钱的就不耐打。
 *
 * 2027-01-01 F 步：旧粮/材两种资源 + 粮仓/砖窑/水泥厂/建材基地 4 座建筑已删；
 * 税官暂留（用户有新想法，之后再处理）；C 步的生产线、电力、配料表照旧。
 */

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
 * 经济建筑的耐久系数（产出侧的旧 `ECO_OUTPUT_SHARE` 折八成粮材已随 2027-01-01 F 步删掉）。
 */
/**
 * 经济建筑的耐久系数。
 *
 * 普通建筑是 1.35，经济建筑只有 1.1，而且护甲再 −1。
 * 合起来：一座 54 血 4 甲的仓库会变成 44 血 3 甲——一支二代部队拆它从五下变成四下。
 * 这个幅度是刻意"略微"的：再狠一点，经济建筑就只剩"被人顺手拆掉"这一种命运，
 * 玩家会退回去把钱全砸在兵上，经济这套玩法就白做了。
 */
const ECO_HP = 1.1;

/**
 * 经济建筑（产金币或产资源的那种）——它们的"反击"最该被削。
 *
 * 导出是因为**选卡也要用它**：这类建筑不进卡池（见 `draftAlwaysAllowed`）。
 * 两处必须共用同一个判据——"哪些算经济建筑"分成两份写，迟早会出现
 * "选卡里还躺着一个磨坊"这种事。
 */
export function isEcoBuilding(def: UnitTypeDef): boolean {
  // 注意 yield：采矿场这类建筑的产出不写成 income，只写 yield。
  // 早先漏了这一条，"经济建筑"的整套待遇（不还手、造价减免、削耐久）
  // 全都没落到这些建筑身上——而它们恰恰是隘口堵路的主角。
  return def.category === 'building' && (!!def.incomeByTerrain || !!def.income || !!def.yield);
}

/** 防御塔一类的工事：要施工、能驻军 */
const FORTS = ['tower', 'keep', 'battery', 'fortress', 'bunker'];

/** 本扩展新建的资源建筑 */
const NEW_BUILDINGS: UnitTypeDef[] = [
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

];

/* ── 收税（2026-11-10 定；2027-01-01 旧粮/材删掉后税基改成资源合计） ──────────
 *
 * 税官：把全场资源（木头/矿石…）的当回合产出按比例折成金币。
 *
 * 为什么要一个税官：这套扩展把金币折得太狠，出兵却还要金币——金币见底兵就造不出来。
 * 税官就是把那堆资源换回金币的出口。
 * （旧版按「粮 / 材 / 牧民对半」的口径已随旧粮/材一起删；税官本身**先留着**，用户有新想法。）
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
 * 这名玩家这一回合能产的**资源合计**（税基，用作税官的收入来源）。
 *
 * 为什么不直接调 `rules.unitYield` 累加：那会让 `city-works → rules → expansions
 * → city-works` 成环，模块初始化顺序一旦变了就是 TDZ 崩。这里的口径写死成
 * "兵种表 × 脚下地形"，差一样东西：**临水贸易加成**（经典的额外金币和战役2.0的翻倍部分均不算进税基）。
 *
 * 税官自己不算进税基——否则"N 个税官互相收税"会越叠越高。
 * （2027-01-01：旧粮/材口径已删；税官本身**先留着**——用户有新想法，之后再处理。）
 */
function taxableOutputOf(s: GameState, p: PlayerId): number {
  let total = 0;
  for (const u of s.units) {
    if (u.owner !== p || u.hp <= 0) continue;
    const def = s.unitTypes[u.type];
    if (!def || def.id === TAX_UNIT) continue;
    const tile = earthTiles(s)[u.y * earthW(s) + u.x];
    const terrain = tile?.terrain ?? 'plain';

    // 能直接产资源的（扩展自己写的 yieldByTerrain）：原样计入
    const direct = def.yieldByTerrain?.[terrain];
    if (direct) {
      for (const [id, n] of Object.entries(direct)) {
        if (id !== 'gold') total += n ?? 0;
      }
    }

    const gold = def.incomeByTerrain ? (def.incomeByTerrain[terrain] ?? 0) : (def.income ?? 0);
    if (gold <= 0) continue;

    if (def.category === 'economy') {
      total += riverEconomy(s.config) ? campaignEconomyGold(s.config, def, gold) : gold;
    } else if (isEcoBuilding(def)) {
      // 经济建筑折成资源（新口径：木头/矿石）——旧折八成粮材已废
      total += gold;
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
    // 比农民贵一档：它是"把资源变成金币"的机器，开局押它意味着先不押产能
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
 * 所以时代 5 的建筑队手上会有全部几种，而时代 3 的工程师只有采矿场 + 洞穴煤矿场。
 * 2027-01-01 F 步：粮仓 / 砖窑 / 水泥厂 / 建材基地已删，白名单只剩采矿场 + 煤矿/伐木场地。
 */
const EXTRA_BUILDS: Record<string, string[]> = {
  // 2027-01-01 F 步：粮仓 / 砖窑 / 水泥厂 / 建材基地已删，白名单只剩采矿场 + 煤矿/伐木场地
  laborer: ['quarry'],
  miller: ['quarry'],
  // 时代 3 起：洞穴煤矿场 / 伐木场（2027-01-01 新增）
  engineer: ['quarry', 'coal-mine3', 'lumber-yard'],
  // 时代 4 起：深层煤矿场
  foreman: ['quarry', 'coal-mine3', 'coal-mine4', 'lumber-yard'],
  crew: ['quarry', 'coal-mine3', 'coal-mine4', 'lumber-yard'],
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
  // 2027-01-01：读的资源从旧粮/材改成新资源（木头/矿石）。门槛照旧按「不够用」的量级给。
  const res = s.players[player].res;
  return (res?.[WOOD.id] ?? 0) < 120 || (res?.[METAL_ORE.id] ?? 0) < 100 ? 30 : 0;
}

export const CITY_WORKS: Expansion = {
  id: 'city-works',
  name: '城郭与物料',
  blurb: '3×3 大主城与按时代走的多资源经济体系。',
  summary:
    '主城扩大为 3×3，单位造价按时代拆成金币与资源（每代一主一次，配方写进兵种表）。' +
    '经济单位按脚下地形把一部分金币折成木头或矿石（平原折木头、森林折得更多、丘陵折矿石，城内收金），' +
    '并可训练「税官」把全场资源按比例折成金币。' +
    '同步引入全时代生产线、电力设施与可驻军的施工箭塔。',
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

    // ── 产出：经济单位按地形折木头/矿石，税官把资源换回金币 ──
    //
    // 2027-01-01 F 步（旧粮/材清理）后的口径：
    //   · 采矿三兄弟：只出矿石、不产金（城里收金）；
    //   · 其它经济单位（含原版伐木工/农民/牧民）：按地形把一部分金币折成木头或矿石
    //     （平原木头 50% / 森林木头 100% / 丘陵台地盆地矿石 50%），留剩下金币；城里收金；
    //   · 经济建筑：不折（旧「折八成粮材」已删），金币原样；
    //   · 税官：全场资源合计的一成折成金币（见 TAX_RATE）。
    //
    // 旧口径的教训留在这儿，别重走：
    //   · 11-04 曾把比例对调成"六成留金"（怕升级城市没钱），结果资源掉三分之一，
    //     金币并没有因此宽裕——支出结构没变，只是把短缺挪了个地方；
    //   · 11-08 反向提到 0.8（折得更狠），金币随即变紧，这才有了 11-10 的税官。
    modifyYield: ({ state, unit, yields }) => {
      const def = state.unitTypes[unit.type];
      if (!def) return yields;

      /*
       * 税官：先算它的收入，再谈别的。
       *
       * 它不吃地形——靠的是"这一方这一回合产了多少资源"。所以必须在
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
       * 「城郭」说的是城市补给链：把金币换成资源，喂给城里的人和工事。
       * 船跑的是贸易、钻井平台卖的是原油——它们离这条链子很远，
       * 而且都是海战包的经济核心（按金/回合定的价），折成资源等于把它推倒重来。
       * 所以水域经济单位直接放行，保持原样。
       */
      if (isNaval(def)) return yields;

      // 2027-01-01 F 步（旧粮/材清理）：
      //   经济建筑保留旧待遇（不还手、耐久只加一成、收益 +20% 在 onMatchStart），但**不再折粮材**；
      //   只有太空包的月球建筑不折（它们靠「月球定居点 + 月面地形」产金，折进来等于把它们从月球经济里推出去）。
      if (ecoBuilding) {
        if (unitSourceIdOf(def.id) === 'space-age') return yields;
        return yields;
      }

      // ── 采矿三兄弟（采矿工/矿队/采矿公司）：只出矿石、不产金；城里收金 ──
      if (ORE_OUTPUT_UNITS.has(def.id)) {
        if (terrain === 'city') return yields;
        const out: ResourceCost = { ...yields, gold: 0 };
        out[METAL_ORE.id] = (out[METAL_ORE.id] ?? 0) + Math.max(1, Math.round(gold));
        return out;
      }

      // ── 其余经济单位（含原版的伐木工/牧民）：按地形**把一部分金币折成木头或矿石**
      //    （2027-01-01 用户定：不需要特殊待遇，和其他原版单位一样）。
      //    平原 → 木头（50%）、森林 → 木头（100%）、丘陵/台地/盆地 → 矿石（50%）；城里收金不折。
      //    折的那部分从金币里扣掉，留剩下的金币。见 `addTerrainProduction`。
      if (terrain === 'city') return yields;
      const out: ResourceCost = { ...yields, gold: Math.max(0, gold) };
      addTerrainProduction(def, terrain, gold, out);
      const used = (out[WOOD.id] ?? 0) + (out[METAL_ORE.id] ?? 0) - ((yields[WOOD.id] ?? 0) + (yields[METAL_ORE.id] ?? 0));
      if (used > 0) out.gold = Math.max(0, gold - used);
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
        // 以前它跟着一起 +35%，于是"仓库修在隘口"变成了一个既挡路又挣钱的买卖——
        // 挡五六下才倒、四五个回合回本，防守方几乎不用为堵路付代价。
        // 现在的分工很干脆：能挣钱的，就不耐打。
        const eco = isEcoBuilding(def);
        def.maxHp = Math.round(def.maxHp * (eco ? ECO_HP : 1.35));
        if (eco) {
          // 经济建筑不还手：它的工作是产出，不是打架
          def.atk = 0;
          // 护甲 −1：单看数字是"略微"，但配上"耐久只加一成"之后，
          // 一支二代部队拆仓库从五下变成四下——够它多撑一回合，不够它当墙。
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

      // 6) 2027-01-01 F 步：旧粮/材已删，开局不再送粮材（新资源按时代配方由建造/生产设施产）。
      state.log.push({
        turn: state.turn,
        player: 'A',
        text: '城郭与物料：主城扩为 3×3，经济按地形折木头/矿石，箭塔改为两回合施工且可驻军；生产线按时代排到现代',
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
