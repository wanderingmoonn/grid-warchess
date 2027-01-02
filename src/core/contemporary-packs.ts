/**
 * 第六时代的两个包：一个是"这一代的底座"，一个是在它之上加料。
 *
 * ---------------------------------------------------------------
 * 为什么是这么分的
 * ---------------------------------------------------------------
 * 前五个时代的样子是同一套：**原版给那一代几个最基本的兵**（步兵班、坦克、火炮、
 * 经济单位、工兵、碉堡、工业园……），**时代兵种包再往上加十几个专精兵**
 * （伞兵、突击队、喀秋莎、重型坦克……）。见 config.ts 的 UNIT_TYPES 与 era-packs.ts。
 *
 * 第六时代在基础规则里是**空的**（见 config.ts 的 BASE_MAX_ERA）：既没有那一行科技，
 * 也没有那一代的兵。所以照同样的分法补两个包：
 *
 *   「信息化」     `pack-contemporary`     解锁第六时代 + 9 个**最基本的兵**
 *   「现代战争」 `pack-contemporary-war` 在它之上再加 15 个专精兵（requires 前者）
 *
 * 这就是"底座 + 加料"的关系，和"原版 fifth-era 兵 + pack-modern"完全同构：
 * 只勾「信息化」，第六时代是一个能自己打完一整局的完整代际（有步兵、坦克、炮、
 * 经济、工程、工事、军营）；再勾「现代战争」，这一代才多出直升机、无人机、
 * 反坦克导弹、火箭炮、防空导弹这些"专精解法"。
 *
 * 「现代战争」写 `requires: ['pack-contemporary']`：单独勾它整包不进场
 * （开局面板会自动把底座补上）。理由和奇幻系列的「奇想·法则」前置一样——
 * 一个"勾了却造不出来"的兵种包，在玩家眼里就是坏了。
 *
 * ---------------------------------------------------------------
 * 数值口径
 * ---------------------------------------------------------------
 * 沿用 era-packs.ts 那套粗指标（有效耐久 EHP = maxHp + 2 × armor）：
 *
 *   底座的战斗单位 0.17~0.27 —— 和原版机械化（0.16~0.32）同带，
 *              因为底座就是"这一代的常态化配置"，不该比上一代更划算或更亏。
 *   加料的战斗单位 0.12~0.24 —— 压在带的下沿，即"更专不更强"：
 *              反坦克导弹 0.12（挨一下就散）换两发带走一辆坦克；
 *              主战坦克 0.24 换全包最难啃的正面。
 *   经济与工程兵不在这条带里（都在 0.13 上下）：它们卖的是产出和工事，
 *              不是耐久；拿耐久去比，经济建筑永远"不划算"，这是口径问题不是数值问题。
 *   工事也不在这条带里：墙和地堡从来是"每金耐久极高、但一点用都没有"的东西
 *              （机械化第五环 1.21，第六环 1.17），比的是"这条路值不值这些钱"。
 *
 * **射程没有加到 6。** 机械化包的火箭炮与自行火炮都因为射程 5 以上被打回过
 * （era-packs.ts 里留着那几段"病根不是攻击而是射程"），所以第六代陆炮还是 5：
 * 这一代的进步写在溅射、连发、对空和空中层上，不写在"更远"上。
 *
 * 一条硬约束：`era: 6` 的单位**不会**被开局白送（setup.ts 只白送 era 1 的战斗单位），
 * 也不会在第五时代的城市里出现（rules 的招募门槛按城市时代判）。
 *
 * ---------------------------------------------------------------
 * 兵种尽量按现实来
 * ---------------------------------------------------------------
 * 名字全部用编制名/装备类名，不用虚构代号：
 *
 *   底座：步兵班 / 坦克 / 榴弹炮 / 装甲侦察车 / 物流中心 / 工程兵 /
 *         混凝土碉堡 / 产业园 / 联合作战中心
 *   加料：机械化步兵（IFV 搭载的步兵班）/ 主战坦克（125mm 滑膛炮，尾翼稳定脱壳穿甲弹）/
 *         反坦克导弹（ATGM，先手伏击）/ 特种部队（小队渗透）/ 自行榴弹炮（155mm）/
 *         远程火箭炮（300mm 多管）/ 防空导弹营（车载区域防空）/ 武装直升机 /
 *         察打无人机（高空长航时）/ 导弹驱逐舰 / 复合装甲墙（城墙线第六环）/
 *         加固地堡（连发机关炮）/ 前进指挥所 / 物流集团 / 工程兵团
 */

import { WATER_TERRAINS } from './config.ts';
import { DAMAGE_STAGE } from './ability-hooks.ts';
import type { AbilityDef } from './abilities.ts';
import type { Expansion } from './expansions.ts';
import type { UnitTypeDef } from './types.ts';

/* ================================================================== */
/* 能力：对空                                                          */
/* ================================================================== */

/**
 * 「对空」——只在对飞行单位开火时加成（属于「现代战争」，底座不带这条）。
 *
 * 为什么这条能力一定要有：`layer: 'air'` 的单位会绕开一切地形（河、山、林），
 * 而地面近战**够不着它**（`strikeDistance` 给"地面打空中"多算一格，
 * 射程 1 的单位因此打不到头顶的直升机）。这是空中单位的卖点，
 * 但没有专门的解法，它就变成"谁有飞行谁赢"。
 *
 * 现实的解法就是防空导弹：所以这里让它**只**对飞行目标 ×1.6，对地面照旧。
 * 加成放在 postRange 段（射程折扣已经算完、减护甲还没开始），
 * 这样它和「长短皆可」那种"距离折扣"不会互相吃掉。
 *
 * 注意它乘的是**攻击力**，不是最终伤害：46 × 1.6 ＝ 74，再减目标的护甲。
 * 所以一架装甲 6 的直升机吃 68，而装甲 17 的坦克吃 29（没有加成）。
 * 这是刻意的——对空是"打得更准"，不是"无视装甲"。
 */
const ANTI_AIR = 1.6;

export const MODERN_ABILITIES: AbilityDef[] = [
  {
    id: 'anti-air',
    name: '对空',
    summary: '打飞行单位（直升机、无人机、飞行兵种）时攻击 ×1.6（护甲照常扣）；打地面目标没有加成。',
    group: 'attack',
    hooks: {
      damage: [
        {
          stage: DAMAGE_STAGE.postRange,
          apply: (c) => {
            if (c.side !== 'attacker' || !c.foe) return;
            const flying = c.api.isAirborne(c.state, c.foe) || c.api.hasAbility(c.state, c.foe, 'fly');
            if (flying) c.damage = Math.round(c.damage * ANTI_AIR);
          },
        },
      ],
    },
  },
];

/* ================================================================== */
/* 时代 6 · 现代 · 底座（9 个最基本的兵）                              */
/* ================================================================== */

/**
 * 这一组就是"原版第六代"该有的样子。
 *
 * 对着机械化（原版 era 5）那七个一条一条往上加一格：步兵班 47→50 攻、坦克 56→60、
 * 火炮 47→50、农业公司 → 物流中心、建筑队 → 工程兵、碉堡 → 混凝土碉堡、
 * 工业园 → 产业园；另外补两样这一代少不了的东西——装甲侦察车（原版侦察停在机械化
 * 之前的视野 3）和联合作战中心（军营链条的第六档，不然前线基地升不了级）。
 *
 * 它们比「现代战争」里那些专精兵**便宜、平庸、但没有短板**：
 * 一个只开「信息化」的玩家，用这一组能打完一整局，只是没有"解法"。
 */
const CONTEMPORARY_BASE: UnitTypeDef[] = [
  // ---- 战斗 ----
  {
    // 摩托化步兵：这一代的"民兵位置"。什么都行、什么都不突出。
    //
    // 2026-11-02 改名（原「步兵班」）：和机械化的 `squad` 撞名，招募面板和任何
    // 报表里都分不出是哪一代。这里按"摩托化 → 机械化（现代战争包）"的台阶命名。
    // 同一天集体上调：攻 50→55、射程 3→4、视野 4→5。
    // 射程原本压到 3 是为了给「现代战争」留升级空间，现在底座整体抬一档，
    // 那一档改为由 `cnt_mechinf` 的射程 4 + 攻坚能力来体现。
    id: 'ct_infantry',
    name: '摩托化步兵',
    short: '班',
    era: 6,
    category: 'combat',
    cost: 340,
    move: 2,
    atk: 68,
    armor: 7,
    maxHp: 72,
    range: 6,
    vision: 7,
  },
  {
    // 中型坦克：这一代的主力装甲。护甲 16、血量 130、攻击 82，稳压 5 代坦克，
    // 但破甲与攻坚仍在「现代战争」的主战坦克那里——底座只保证"能顶正面"。
    id: 'ct_tank',
    name: '中型坦克',
    short: '坦',
    era: 6,
    category: 'combat',
    cost: 450,
    move: 3,
    atk: 82,
    armor: 16,
    maxHp: 130,
    range: 6,
    vision: 6,
    abilities: ['shield-wall', 'siege-master', 'crush'],
    bio: false,
  },
  {
    // 榴弹炮：射程 8 + 溅射 2，严格压过 5 代火箭炮（射程 7）。
    id: 'ct_howitzer',
    name: '榴弹炮',
    short: '炮',
    era: 6,
    category: 'combat',
    cost: 360,
    move: 2,
    atk: 68,
    armor: 7,
    maxHp: 74,
    range: 8,
    vision: 6,
    splash: 2,
    abilities: ['siege-master'],
    bio: false,
  },
  {
    // 装甲侦察车：视野 8 是这个底座的远程"眼睛"。
    id: 'ct_recon',
    name: '装甲侦察车',
    short: '侦',
    era: 6,
    category: 'combat',
    cost: 320,
    move: 4,
    atk: 50,
    armor: 8,
    maxHp: 64,
    range: 5,
    vision: 8,
    bio: false,
  },

  // ---- 经济与工程 ----
  {
    // 物流中心：底座的赚钱单位。平原最赚（62），和农业公司同一个位置。
    id: 'ct_logistics',
    name: '物流中心',
    short: '物',
    era: 6,
    category: 'economy',
    cost: 300,
    move: 2,
    atk: 8,
    armor: 6,
    maxHp: 46,
    range: 2,
    vision: 4,
    abilities: ['terrain-income'],
    incomeByTerrain: { plain: 62, city: 42, forest: 24, hill: 21 },
  },
  {
    // 工程兵：盖底座的三种建筑 + 全部桥 + 第六代军营。
    // buildPower 36（机械化建筑队 32），一座碉堡两回合起。
    id: 'ct_sapper',
    name: '工程兵',
    short: '工',
    era: 6,
    category: 'builder',
    cost: 300,
    move: 2,
    atk: 8,
    armor: 6,
    maxHp: 46,
    range: 2,
    vision: 3,
    abilities: ['builder'],
    builderPower: { power: 36, sitesPerTurn: 1, radius: 2 },
    // 海上钻井平台也归它：那是第六时代唯一一座"盖在海面上"的经济建筑。
    // 挂在这一位（底座工程兵）而不是「工程兵团」，是因为「现代海军」只要求
    // 「信息化」——挂到需要「现代战争」的那一位身上，会有整整一档玩家修不了自己的平台。
    builds: ['tower', 'mill', 'bridge', 'camp', 'anc_palisade', 'anc_rammed_wall', 'anc_watchtower', 'keep', 'watermill', 'camp2', 'med_wall', 'med_donjon', 'battery', 'factory', 'bridge2', 'camp3', 'gp_bastion', 'gp_chevaux', 'gp_earthwork', 'fortress', 'arsenal', 'camp4', 'ind_wire', 'ind_concrete', 'ind_pillbox', 'ind_steelworks', 'bunker', 'industrialpark', 'bridge3', 'camp5', 'mod_concretewall', 'mod_dragonsteeth', 'mod_mgbunker', 'ct_pillbox', 'ct_industrial', 'camp6', 'cnt_armorwall', 'cnt_bunker', 'cnt_hq', 'nv_oil_platform'],
  },

  // ---- 建筑 ----
  {
    // 混凝土碉堡：底座的固定火力。反应射击、射程 6、视野 7，对齐第六代前线火力。
    id: 'ct_pillbox',
    name: '混凝土碉堡',
    short: '碉',
    era: 6,
    category: 'building',
    cost: 370,
    buildCost: 64,
    move: 0,
    atk: 50,
    armor: 16,
    maxHp: 120,
    range: 6,
    // 视野 ≥ 射程：反应射击也要求看得见（见 config.ts bunker 的注释）
    vision: 7,
    abilities: ['reaction-shot'],
  },
  {
    // 产业园：第六代固定经济建筑。城内 72 / 平原 68（约 5.8~6.2 回合回本），
    // 在城内产出反超物流中心，换取工程施工与固定不可移动的代价。
    id: 'ct_industrial',
    name: '产业园',
    short: '园',
    era: 6,
    category: 'building',
    cost: 420,
    buildCost: 48,
    move: 0,
    atk: 10,
    armor: 12,
    maxHp: 90,
    range: 2,
    vision: 4,
    abilities: ['terrain-income'],
    incomeByTerrain: { city: 72, plain: 68, valley: 50, plateau: 34, forest: 32, hill: 32 },
  },
  {
    // 联合作战中心：兵营链条的第六档（军营→寨垒→堡寨→兵站→前进基地→这里）。
    // 和前面五档一样取"落成时最近城市的时代"，所以想要第六代兵，
    // 就得把城升到第六时代之后再造它。
    id: 'camp6',
    name: '联合作战中心',
    short: '联',
    era: 6,
    category: 'building',
    cost: 380,
    buildCost: 40,
    move: 0,
    atk: 36,
    armor: 13,
    maxHp: 130,
    range: 2,
    vision: 8,
    abilities: ['reaction-shot', 'camp', 'placement'],
    // 现代的前线基地：沿用产兵点默认值（不设白名单、当回合成型、原价）
    produce: {},
    buildOn: ['plain', 'hill'],
    adjacent: { terrain: WATER_TERRAINS },
  },
];

/* ================================================================== */
/* 时代 6 · 现代 · 加料（14 个专精兵，含 1 个退役）                    */
/* ================================================================== */

export const CONTEMPORARY_WAR: UnitTypeDef[] = [
  // ---- 陆军：步兵与装甲 ----
  {
    // 机械化步兵：步坦协同——与坦克/机械化友军并肩时攻甲双升，且林丘高速穿行
    id: 'cnt_mechinf',
    name: '机械化步兵',
    short: '机',
    era: 6,
    category: 'combat',
    cost: 390,
    move: 3,
    atk: 65,
    armor: 9,
    maxHp: 80,
    range: 6,
    vision: 7,
    abilities: ['era-combined-arms'],
  },
  {
    // 主战坦克：反应装甲免疫溅射并有效抵御破甲打击，正面重装王牌
    id: 'cnt_mbt',
    name: '主战坦克',
    short: '主',
    era: 6,
    category: 'combat',
    cost: 655,
    move: 3,
    atk: 94,
    armor: 21,
    maxHp: 158,
    range: 6,
    vision: 6,
    abilities: ['armor-pierce', 'siege-master', 'era-reactive-armor', 'crush'],
    bio: false,
  },
  {
    // 反坦克导弹分队：先手伏击＋破甲＋精准制导，配合标定一发穿心
    id: 'cnt_atgm',
    name: '反坦克导弹',
    short: '反',
    era: 6,
    category: 'combat',
    cost: 410,
    move: 2,
    atk: 82,
    armor: 5,
    maxHp: 56,
    range: 7,
    vision: 6,
    abilities: ['armor-pierce', 'first-strike', 'era-guided-strike'],
  },
  {
    // 特种部队：潜行渗透、激光标定引导后方精确打击，斩杀后收割脱战
    id: 'cnt_specops',
    name: '特种部队',
    short: '特',
    era: 6,
    category: 'combat',
    cost: 475,
    move: 4,
    atk: 70,
    armor: 8,
    maxHp: 70,
    range: 6,
    vision: 8,
    abilities: ['stealth', 'era-laser-designate', 'kill-rush'],
  },

  // ---- 陆军：炮兵与防空 ----
  {
    // 自行榴弹炮：155mm 机动曲射火炮，打完即撤＋精准制导协同标定火力网
    id: 'cnt_sph',
    name: '自行榴弹炮',
    short: '榴',
    era: 6,
    category: 'combat',
    cost: 515,
    move: 2,
    atk: 72,
    armor: 10,
    maxHp: 84,
    range: 8,
    vision: 5,
    splash: 2,
    abilities: ['siege-master', 'era-shoot-scoot', 'era-guided-strike'],
    bio: false,
  },
  {
    // 远程火箭炮：300mm 多管大范围覆盖，3 格溅射配合全范围火力压制
    id: 'cnt_mlrs',
    name: '远程火箭炮',
    short: '箭',
    era: 6,
    category: 'combat',
    cost: 535,
    move: 2,
    atk: 51,
    armor: 7,
    maxHp: 72,
    range: 8,
    vision: 5,
    splash: 3,
    abilities: ['siege-master', 'era-suppress'],
    bio: false,
  },
  {
    // 防空导弹营：对空打击＋半径 2 区域防空伞（友方机动单位受空袭实际伤害 −20%）
    id: 'cnt_sam',
    name: '防空导弹营',
    short: '防',
    era: 6,
    category: 'combat',
    cost: 455,
    move: 2,
    atk: 59,
    armor: 7,
    maxHp: 76,
    range: 7,
    vision: 7,
    abilities: ['anti-air', 'era-sam-umbrella'],
    bio: false,
  },

  // ---- 空中 ----
  // （原时代军备武装直升机 `cnt_heli` 已移除，与空军扩展 `af_heli` 去重）
  {
    // 察打无人机：高空长航时侦察反隐，激光标定为全军远程炮火与导弹引路
    id: 'cnt_uav',
    name: '察打无人机',
    short: '无',
    era: 6,
    category: 'combat',
    cost: 315,
    move: 4,
    atk: 39,
    armor: 3,
    maxHp: 40,
    range: 7,
    vision: 9,
    bio: false,
    abilities: ['fly-over', 'era-laser-designate'],
  },

  // ---- 海军 ----
  {
    // 导弹驱逐舰：反舰破甲＋舰队防空反潜护航＋精准制导协同
    id: 'cnt_destroyer',
    name: '导弹驱逐舰',
    short: '驱',
    era: 6,
    category: 'combat',
    cost: 635,
    move: 5,
    atk: 84,
    armor: 15,
    maxHp: 158,
    range: 8,
    vision: 9,
    abilities: ['armor-pierce', 'naval-surface', 'era-escort-screen', 'era-guided-strike'],
    bio: false,
  },

  // ---- 工事 ----
  {
    // 复合装甲墙：城墙线第六环（夯土 → 石墙 → 棱堡 → 混凝土胸墙 → 混凝土掩体墙 → 这里）。
    // 240 金换 310 血 + 24 护甲，比同价战斗单位耐得多，但一步都走不了。
    id: 'cnt_armorwall',
    name: '复合装甲墙',
    short: '壁',
    era: 6,
    category: 'building',
    cost: 240,
    move: 0,
    atk: 0,
    armor: 24,
    maxHp: 310,
    range: 1,
    vision: 2,
    abilities: ['obstacle'],
  },
  {
    // 加固地堡：底座混凝土碉堡的"上一档"——连发机关炮（burst 4）＋ 更厚的墙，射程 6 / 视野 7 与前线对齐。
    id: 'cnt_bunker',
    name: '加固地堡',
    short: '堡',
    era: 6,
    category: 'building',
    cost: 420,
    buildCost: 66,
    move: 0,
    atk: 46,
    armor: 20,
    maxHp: 140,
    range: 6,
    // 视野 ≥ 射程：反应射击也要求看得见（见 config.ts bunker 的注释）
    vision: 7,
    burst: 4,
    abilities: ['reaction-shot'],
  },
  {
    // 前进指挥所：不还手，但给友军提供指挥光环、可驻军 +3 护甲，视野 8。
    id: 'cnt_hq',
    name: '前进指挥所',
    short: '所',
    era: 6,
    category: 'building',
    cost: 400,
    buildCost: 50,
    move: 0,
    atk: 0,
    armor: 14,
    maxHp: 130,
    range: 1,
    vision: 8,
    garrison: true,
    abilities: ['aura-command'],
  },

  // ---- 经济与工程 ----
  {
    // 物流集团：底座物流中心的"上一档"——平原 68、城里 44，
    // 换的是更高机动与生存，多出来的这点值不值全看你要不要在前线养人。
    id: 'cnt_logistics',
    name: '物流集团',
    short: '集',
    era: 6,
    category: 'economy',
    cost: 330,
    move: 3,
    atk: 8,
    armor: 7,
    maxHp: 50,
    range: 1,
    vision: 3,
    abilities: ['terrain-income'],
    incomeByTerrain: { plain: 68, city: 44, forest: 27, hill: 24 },
  },
  {
    // 工程兵团：盖"加料"的三种工事 + 钢桥，不碰底座的建筑（那是工程兵的活）。
    // buildPower 40 —— 比底座工程兵的 36 高一头，一座复合装甲墙一回合起。
    id: 'cnt_engineer',
    name: '工程兵团',
    short: '团',
    era: 6,
    category: 'builder',
    legacy: true,
    cost: 320,
    move: 2,
    atk: 10,
    armor: 7,
    maxHp: 50,
    range: 1,
    vision: 2,
    builds: [],
    builderPower: { power: 40, sitesPerTurn: 1, radius: 2 },
  },
];

/* ================================================================== */
/* 注册                                                                */
/* ================================================================== */

/**
 * 「信息化」——这一代的原版底座：解锁时代 + 9 个最基本的兵。
 *
 * 它自己就是一道完整的代际（步兵、坦克、炮、侦察、经济、工程、工事、军营），
 * 只开它也能打完一整局，只是没有"解法"——解在「现代战争」里。
 */
export const CONTEMPORARY_BASE_PACK: Expansion = {
  id: 'pack-contemporary',
  draftGroup: 'era',
  name: '信息化',
  blurb: '解锁第六时代与现代基础兵种。',
  scale: 'large',
  summary:
    '解锁第六时代「信息化」（升级费 1080，城市耐久 144、护甲 14、收入 82），' +
    '提供 9 种基础兵种与建筑：步兵班、坦克、榴弹炮、装甲侦察车、物流中心、工程兵、' +
    '混凝土碉堡、产业园与联合作战中心。需要特种与电子战等专精兵种，可搭配「时代军备」。',
  /**
   * 这一条就是"第六时代"的开关。
   * 不写它，ERAS 里那一行只是数值（见 config.ts 的 BASE_MAX_ERA）。
   */
  unlockEra: 6,
  hooks: {},
  units: CONTEMPORARY_BASE,
};

/**
 * 「现代战争」——在底座之上再加 15 个专精兵。
 *
 * `requires` 硬挂在底座上：单独勾它整包不进场，开局面板会自动把「信息化」补上。
 * 时代开关只在底座那一处，这里不重复写（一格里两扇门，改起来迟早漏一个）。
 */
export const MODERN_WARFARE: Expansion = {
  id: 'pack-contemporary-war',
  name: '现代战争',
  scale: 'large',
  summary:
    '第六代的专精兵：机械化步兵、主战坦克、反坦克导弹、特种部队、自行榴弹炮、远程火箭炮、' +
    '防空导弹营、察打无人机、导弹驱逐舰，外加复合装甲墙、加固地堡、前进指挥所、' +
    '与物流集团。需要先开「信息化」。',
  requires: ['pack-contemporary'],
  hooks: {},
  abilities: MODERN_ABILITIES,
  units: CONTEMPORARY_WAR,
};
