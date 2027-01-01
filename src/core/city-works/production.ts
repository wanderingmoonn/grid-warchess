/**
 * 「城郭与物料」——生产线。
 *
 * 已落地的时代（一个时代一段）：
 *   1 青铜（坩埚炉）/ 2 铁器（土高炉 + 煤矿场）/ 3 火器（化铁炉，era 2 下放）/
 *   4 蒸汽（高炉 era 3 + 化工作坊 era 3）/ 5 机械化（电弧炉 + 化工厂 + 石油钻井，era 4）/
 *   6 信息化（半导体炉 + 电子化工厂，era 5 下放，要开信息化包 pack-contemporary）/
 *   7 装甲（真空熔炼炉 + 化工装配厂，era 6 下放，要开装甲时代包 armor-era7，真空熔炼炉**吃电**）/
 *   8 聚变（超导炉【吃电】+ 原子锻炉【吃电】，era 7 下放，要开聚变包 armor-era8）。
 *
 * 口径：
 *   · **配方是「原始配方」**（每 1 次投料产什么），**不乘速度**。
 *   · **设备有速度 n 与产能 m%**（两条能力：`smelt-speed-n` / `smelt-bonus-m`，参数在 traits 沙盒）：
 *       每回合按速度 n 投料 n 次 → 产出 ⌈n × (1 + m%)⌉ × 原始产出。
 *   · 原料不足（某一种不够）就**不产**（也不扣）。
 *   · 配方选择：**「动作」标签页**（unitActions 钩子）；**默认「停止生产」**（不耗不产）；
 *     按钮上显示设备的速度与产能。**从时代 3 起，设施下放一个时代能造**（era 比配方档早 1）。
 *   · **时代 1 坩埚炉、时代 2 土高炉造价走定制价**（防死锁）；**时代 3 起走默认配比**。
 *   · **高炉及以上**（蒸汽起）的冶炼炉：**用木头作燃料的配方全去掉**（只能煤/碳）；
 *     **电弧炉（时代 5）起燃料只能用碳**。
 *   · 另有一条旁支：**化工**（化工作坊 / 化工厂 / 电子化工厂 / 化工装配厂 / 原子锻炉，机制同样，处理橡胶/塑料/轻质框架/稀土/模块化构件/锂/碳纳米管这类配方）。
 *   · 时代 6 起设施挂 `requiresPack`（没开对应扩展包不出现）；资源侧的开关在 `resources.ts`（E1）。
 *   · 时代 7 起设施**耗电**：走两条扩展钩子接进**装甲时代的电力系统**——`hooks.powerDraw`
 *     （告诉电表这座设备开工会吃多少电）+ `hooks.onPowerSettled`（回合开始电表结完余量后分配电，
 *     分到的写 `u.custom['cw:powered']=true` 才开工）；电不够 → 停工（不产也不扣）。
 *     电不够就不产（也不扣料）。时代 7 的冶炼炉不继承前代配方（装甲时代有电站，直接吃电）。
 *   · 采矿：`quarrier` 采矿工 / `minecrew` 矿队 / `materials` 采矿公司 **只产矿石（cw-metal-ore）、不产金**。
 */

import type { AbilityDef } from '../abilities.ts';
import type { UnitTypeDef } from '../types.ts';
import type { GameState, PlayerId, Unit } from '../types.ts';
import { GOLD, RESOURCES, addRes, resOf } from '../resources.ts';
import { ALUMINUM, ALUMINUM_ALLOY, BAUXITE, CARBON, CARBON_FIBER, CARBON_NANOTUBE, COAL, COPPER, CRUDE_TITANIUM, DARK_IRON, ELEMENT_CRYSTAL, IRON, LEAD, LITHIUM, METAL_ORE, MODULAR_PART, OIL, OPTICAL_DEVICE, PLASTIC, QUARTZ_SAND, RARE_EARTH, RARE_EARTH_ORE, RUBBER, RUNE_STONE, SILICON, SPIRIT_HERB, STEEL, SUPERCONDUCTING_ALLOY, TITANIUM, TITANIUM_ALLOY, TUNGSTEN, TUNGSTEN_STEEL, URANIUM, WOOD } from './resources.ts';

/** 坩埚炉（时代 1 的冶炼设施） */
export const CRUCIBLE_ID = 'crucible';
/** 土高炉（时代 2 的冶炼设施，借用砖窑的美术） */
export const BLAST_FURNACE_ID = 'blast-furnace';
/** 化铁炉（时代 3 的冶炼设施，下放一个时代：era=2 就能造） */
export const CUPOLA_ID = 'cupola';
/** 煤矿场（时代 2：专职产煤，借旧砖窑/煤矿一类的建筑底子） */
export const COAL_MINE_ID = 'coal-mine';
/** 电弧炉（时代 5 的冶炼设施，下放一个时代：era 4） */
export const ARC_FURNACE_ID = 'arc-furnace';
/** 化工厂（时代 5 的化工设施，继承化工作坊配方 + 更多） */
export const CHEMICAL_PLANT_ID = 'chemical-plant';
/** 石油钻井（时代 5，下放一个时代：era 4；产石油） */
export const OIL_DRILL_ID = 'oil-drill';
/** 时代 6 冶炼设施：半导体炉（下放 era 5，要开信息化包） */
export const SEMICONDUCTOR_FURNACE_ID = 'semiconductor-furnace';
/** 时代 6 化工设施：电子化工厂（下放 era 5，要开信息化包） */
export const ELECTRONIC_PLANT_ID = 'electronic-plant';
/** 时代 7 冶炼设施：真空熔炼炉（era 6 下放、要开装甲时代包、吃电） */
export const VACUUM_FURNACE_ID = 'vacuum-furnace';
/** 时代 7 化工设施：化工装配厂（era 6 下放、要开装甲时代包） */
export const ASSEMBLY_PLANT_ID = 'assembly-plant';
/** 采矿场（旧采石场改） */
export const MINING_SITE_ID = 'quarry';

/* ── 能力化（用户 20:55 / 21:08 定）：速度 n / 产能 m 各做一条能力 ──
 *
 * 照黑暗动乱「衰败 N」的做法：**能力名里带数值**——胶囊上直接显示「速度 5」「产能 0」，
 * 不用 hover 才知道数。不同的 (n, m) 是不同的能力 id（`smelt-speed-5` / `smelt-bonus-0`）。
 */

export const SMELT_SPEED_PREFIX = 'smelt-speed-';
export const SMELT_BONUS_PREFIX = 'smelt-bonus-';
/** 数值放在兵种 `traits` 沙盒里（能力化规矩：开关走能力，数值留数据） */
export const SMELT_SPEED_TRAIT = 'city-works:smeltSpeed';
export const SMELT_BONUS_TRAIT = 'city-works:smeltBonusPct';

/** 生成一条「速度 n」能力（名字直接写数值） */
export function smeltSpeedAbility(n: number): AbilityDef {
  return {
    id: `${SMELT_SPEED_PREFIX}${n}`,
    name: `速度 ${n}`,
    summary: '冶炼设施每回合投料次数：速度 n = 每回合投 n 份原始配方（每份配方各自变）。',
    group: 'support',
  };
}

/** 生成一条「产能 m」能力（名字直接写数值） */
export function smeltBonusAbility(m: number): AbilityDef {
  return {
    id: `${SMELT_BONUS_PREFIX}${m}`,
    name: `产能 ${m}`,
    summary: '冶炼设施的产出加成：每回合产出 = ⌈原始产出 × 速度 × (1 + 产能%)⌉。',
    group: 'support',
  };
}

/** 这个兵种是不是冶炼设施（挂了「速度 n」能力） */
export function isSmelter(def: UnitTypeDef | undefined): boolean {
  return !!def?.abilities?.some((id) => id.startsWith(SMELT_SPEED_PREFIX));
}

/** 读设备的冶炼速度 n（traits 沙盒） */
export function smeltSpeedOf(def: UnitTypeDef | undefined): number {
  const n = Number(def?.traits?.[SMELT_SPEED_TRAIT]);
  return Number.isFinite(n) && n > 0 ? Math.floor(n) : 0;
}

/** 读设备的冶炼产能 m%（traits 沙盒） */
export function smeltBonusOf(def: UnitTypeDef | undefined): number {
  const m = Number(def?.traits?.[SMELT_BONUS_TRAIT]);
  return Number.isFinite(m) ? m : 0;
}

/** 设备每回合的耗电（traits 沙盒；只有时代 7 起的设施才写） */
export const SMELT_POWER_TRAIT = 'city-works:smeltPower';

/** 这座设施每回合（开工时）要的电；停产（没选 / 停止生产）返回 0 */
export function smeltingPower(who: string | Unit, def: UnitTypeDef | undefined): number {
  const draw = smeltPowerOf(def);
  if (draw <= 0) return 0;
  const rid = typeof who === 'string' ? undefined : (who.custom?.['cw:recipe'] as string | undefined);
  const r = rid ?? 'stop';
  return r === 'stop' ? 0 : draw;
}

/** 读设备的耗电（traits 沙盒）；没写 = 0（不耗电） */
export function smeltPowerOf(def: UnitTypeDef | undefined): number {
  const n = Number(def?.traits?.[SMELT_POWER_TRAIT]);
  return Number.isFinite(n) && n > 0 ? Math.floor(n) : 0;
}

/** 青铜冶炼：速度（每回合投料次数） */
export const CRUCIBLE_SPEED = 5;
/** 青铜冶炼：产能（百分比，青铜时代先不管 → 0） */
export const CRUCIBLE_BONUS = 0;

/** 青铜时代冶炼设施：坩埚炉。 */
export const CRUCIBLE_DEF: UnitTypeDef = {
  id: CRUCIBLE_ID,
  name: '坩埚炉',
  short: '炉',
  era: 1,
  category: 'building',
  cost: 10,
  costRes: { [METAL_ORE.id]: 10, [WOOD.id]: 10 },
  move: 0,
  atk: 0,
  armor: 4,
  maxHp: 40,
  range: 0,
  vision: 3,
  abilities: [smeltSpeedAbilityId(CRUCIBLE_SPEED), smeltBonusAbilityId(CRUCIBLE_BONUS)],
  traits: {
    [SMELT_SPEED_TRAIT]: CRUCIBLE_SPEED,
    [SMELT_BONUS_TRAIT]: CRUCIBLE_BONUS,
  },
};

/** 速度 n 的能力 id（照「衰败 N」的做法，名字里带数值） */
export function smeltSpeedAbilityId(n: number): string {
  return `${SMELT_SPEED_PREFIX}${n}`;
}
/** 产能 m 的能力 id */
export function smeltBonusAbilityId(m: number): string {
  return `${SMELT_BONUS_PREFIX}${m}`;
}

/** 铁器时代（时代 2）冶炼设施：土高炉。比坩埚炉快，还有产能加成（用户 2026-12-31 21:19 定）。 */
export const BLAST_FURNACE_SPEED = 8;
export const BLAST_FURNACE_BONUS = 20;

/** 土高炉：时代 2 冶炼设施（借用砖窑的美术）。 */
export const BLAST_FURNACE_DEF: UnitTypeDef = {
  id: BLAST_FURNACE_ID,
  name: '土高炉',
  short: '炉',
  era: 2,
  category: 'building',
  cost: 20,
  costRes: { [METAL_ORE.id]: 20, [WOOD.id]: 10, [COAL.id]: 10 },
  move: 0,
  atk: 0,
  armor: 5,
  maxHp: 48,
  range: 0,
  vision: 3,
  abilities: [smeltSpeedAbilityId(BLAST_FURNACE_SPEED), smeltBonusAbilityId(BLAST_FURNACE_BONUS)],
  traits: {
    [SMELT_SPEED_TRAIT]: BLAST_FURNACE_SPEED,
    [SMELT_BONUS_TRAIT]: BLAST_FURNACE_BONUS,
  },
};

/** 化铁炉（时代 3 冶炼设施）：速度 11、产能 35%（比土高炉更快更会产）。 */
export const CUPOLA_SPEED = 11;
export const CUPOLA_BONUS = 35;

/**
 * 化铁炉：时代 3 冶炼设施。
 *
 * 用户 2026-12-31 21:55 定：**从时代 3 的冶炼设施开始，下放一个时代**（era 写 2，时代 2 就能造），
 * 且**造价走默认配比**（不写 `costRes`，由配方算法按时代折）——不再专门给配方防死锁。
 */
export const CUPOLA_DEF: UnitTypeDef = {
  id: CUPOLA_ID,
  name: '化铁炉',
  short: '炉',
  era: 2,
  category: 'building',
  cost: 60,
  move: 0,
  atk: 0,
  armor: 6,
  maxHp: 56,
  range: 0,
  vision: 3,
  abilities: [smeltSpeedAbilityId(CUPOLA_SPEED), smeltBonusAbilityId(CUPOLA_BONUS)],
  traits: {
    [SMELT_SPEED_TRAIT]: CUPOLA_SPEED,
    [SMELT_BONUS_TRAIT]: CUPOLA_BONUS,
  },
};

/** 高炉（时代 4 冶炼设施，用户 22:46 定名「高炉」）：速度 14、产能 45%。 */
export const HIGH_FURNACE_ID = 'high-furnace';
export const HIGH_FURNACE_SPEED = 14;
export const HIGH_FURNACE_BONUS = 45;

/**
 * 高炉：时代 4（蒸汽时代）冶炼设施。
 * 按 21:55 定的规矩：从时代 3 起**下放一个时代**（era 写 3，火器就能造）；造价走默认配比。
 */
export const HIGH_FURNACE_DEF: UnitTypeDef = {
  id: HIGH_FURNACE_ID,
  name: '高炉',
  short: '炉',
  era: 3,
  category: 'building',
  cost: 80,
  move: 0,
  atk: 0,
  armor: 7,
  maxHp: 64,
  range: 0,
  vision: 3,
  abilities: [smeltSpeedAbilityId(HIGH_FURNACE_SPEED), smeltBonusAbilityId(HIGH_FURNACE_BONUS)],
  traits: {
    [SMELT_SPEED_TRAIT]: HIGH_FURNACE_SPEED,
    [SMELT_BONUS_TRAIT]: HIGH_FURNACE_BONUS,
  },
};

/**
 * 化工作坊（用户 22:46 定）：**不是冶炼配方，而是化工配方**，机制和冶炼设施一样
 * （速度 n / 产能 m% 两个能力 + 每回合扣料结算）。处理「橡胶制造」这类化工配方。
 * 时代 4 的设施 → 同样下放一个时代（era 3）。
 */
export const CHEMISTRY_WORKSHOP_ID = 'chemistry-workshop';
export const CHEMISTRY_SPEED = 10;
export const CHEMISTRY_BONUS = 30;

export const CHEMISTRY_WORKSHOP_DEF: UnitTypeDef = {
  id: CHEMISTRY_WORKSHOP_ID,
  name: '化工作坊',
  short: '工',
  era: 3,
  category: 'building',
  cost: 70,
  move: 0,
  atk: 0,
  armor: 6,
  maxHp: 52,
  range: 0,
  vision: 3,
  abilities: [smeltSpeedAbilityId(CHEMISTRY_SPEED), smeltBonusAbilityId(CHEMISTRY_BONUS)],
  traits: {
    [SMELT_SPEED_TRAIT]: CHEMISTRY_SPEED,
    [SMELT_BONUS_TRAIT]: CHEMISTRY_BONUS,
  },
};

/**
 * 电弧炉（时代 5 冶炼设施，用户 23:37 定）：**燃料只能用碳**。
 * 配方 4 条：冶炼钢 + 电弧铜 / 电弧铁 / 电弧铅；速度 16、产能 50%。
 * 按规矩下放一个时代：era 写 4（蒸汽时代就能造）。
 */
export const ARC_FURNACE_SPEED = 16;
export const ARC_FURNACE_BONUS = 50;

export const ARC_FURNACE_DEF: UnitTypeDef = {
  id: ARC_FURNACE_ID,
  name: '电弧炉',
  short: '炉',
  era: 4,
  category: 'building',
  cost: 90,
  move: 0,
  atk: 0,
  armor: 8,
  maxHp: 70,
  range: 0,
  vision: 3,
  abilities: [smeltSpeedAbilityId(ARC_FURNACE_SPEED), smeltBonusAbilityId(ARC_FURNACE_BONUS)],
  traits: {
    [SMELT_SPEED_TRAIT]: ARC_FURNACE_SPEED,
    [SMELT_BONUS_TRAIT]: ARC_FURNACE_BONUS,
  },
};

/**
 * 化工厂（时代 5 化工设施，用户 23:10 定）：**继承化工作坊配方 + 更多配方**
 * （石油橡胶 / 塑料）。也下放一个时代：era 4。速度 12、产能 40%。
 */
export const CHEMICAL_PLANT_SPEED = 12;
export const CHEMICAL_PLANT_BONUS = 40;

export const CHEMICAL_PLANT_DEF: UnitTypeDef = {
  id: CHEMICAL_PLANT_ID,
  name: '化工厂',
  short: '厂',
  era: 4,
  category: 'building',
  cost: 85,
  move: 0,
  atk: 0,
  armor: 7,
  maxHp: 58,
  range: 0,
  vision: 3,
  abilities: [smeltSpeedAbilityId(CHEMICAL_PLANT_SPEED), smeltBonusAbilityId(CHEMICAL_PLANT_BONUS)],
  traits: {
    [SMELT_SPEED_TRAIT]: CHEMICAL_PLANT_SPEED,
    [SMELT_BONUS_TRAIT]: CHEMICAL_PLANT_BONUS,
  },
};

/**
 * 半导体炉（时代 6 冶炼设施，用户 2027-01-01 定：名字属性我自己定，比上一代强就行）。
 * 下放一个时代：era 5（机械化就能造）——但**必须开信息化包**（requiresPack）才出现。
 * 速度 19、产能 55%（电弧炉是 16 / 50%）。
 */
export const SEMICONDUCTOR_FURNACE_SPEED = 19;
export const SEMICONDUCTOR_FURNACE_BONUS = 55;

export const SEMICONDUCTOR_FURNACE_DEF: UnitTypeDef = {
  id: SEMICONDUCTOR_FURNACE_ID,
  name: '半导体炉',
  short: '炉',
  era: 5,
  category: 'building',
  cost: 100,
  move: 0,
  atk: 0,
  armor: 9,
  maxHp: 76,
  range: 0,
  vision: 3,
  requiresPack: 'pack-contemporary',
  abilities: [smeltSpeedAbilityId(SEMICONDUCTOR_FURNACE_SPEED), smeltBonusAbilityId(SEMICONDUCTOR_FURNACE_BONUS)],
  traits: {
    [SMELT_SPEED_TRAIT]: SEMICONDUCTOR_FURNACE_SPEED,
    [SMELT_BONUS_TRAIT]: SEMICONDUCTOR_FURNACE_BONUS,
  },
};

/**
 * 电子化工厂（时代 6 化工设施）：继承化工厂配方 + 时代 6 的新化工（矿石分选/稀土精炼/生物塑料）。
 * 下放 era 5、requiresPack 信息化；速度 15、产能 48%（化工厂 12 / 40%）。
 */
export const ELECTRONIC_PLANT_SPEED = 15;
export const ELECTRONIC_PLANT_BONUS = 48;

export const ELECTRONIC_PLANT_DEF: UnitTypeDef = {
  id: ELECTRONIC_PLANT_ID,
  name: '电子化工厂',
  short: '厂',
  era: 5,
  category: 'building',
  cost: 95,
  move: 0,
  atk: 0,
  armor: 8,
  maxHp: 62,
  range: 0,
  vision: 3,
  requiresPack: 'pack-contemporary',
  abilities: [smeltSpeedAbilityId(ELECTRONIC_PLANT_SPEED), smeltBonusAbilityId(ELECTRONIC_PLANT_BONUS)],
  traits: {
    [SMELT_SPEED_TRAIT]: ELECTRONIC_PLANT_SPEED,
    [SMELT_BONUS_TRAIT]: ELECTRONIC_PLANT_BONUS,
  },
};

/**
 * 真空熔炼炉（时代 7 冶炼设施，用户 2027-01-01 定）：**装甲时代的炉子不继承前代配方**，
 * 直接吃**电**来炼——每回合要耗电（`SMELT_POWER_TRAIT`）。
 * 下放一个时代：era 6（信息化就能造），但**必须开装甲时代包**（requiresPack: armor-era7）才出现。
 * 速度 22、产能 60%（半导体炉 19 / 55%）。
 */
export const VACUUM_FURNACE_SPEED = 22;
export const VACUUM_FURNACE_BONUS = 60;
/** 真空熔炼炉每回合耗电（装甲时代电力系统的额度） */
export const VACUUM_FURNACE_POWER = 30;

export const VACUUM_FURNACE_DEF: UnitTypeDef = {
  id: VACUUM_FURNACE_ID,
  name: '真空熔炼炉',
  short: '炉',
  era: 6,
  category: 'building',
  cost: 110,
  move: 0,
  atk: 0,
  armor: 10,
  maxHp: 84,
  range: 0,
  vision: 3,
  requiresPack: 'armor-era7',
  abilities: [smeltSpeedAbilityId(VACUUM_FURNACE_SPEED), smeltBonusAbilityId(VACUUM_FURNACE_BONUS)],
  traits: {
    [SMELT_SPEED_TRAIT]: VACUUM_FURNACE_SPEED,
    [SMELT_BONUS_TRAIT]: VACUUM_FURNACE_BONUS,
    [SMELT_POWER_TRAIT]: VACUUM_FURNACE_POWER,
  },
};

/**
 * 化工装配厂（时代 7 化工设施，用户 2027-01-01 定）：继承电子化工厂全部配方 + 装甲时代的新化工
 * （碳纤维固化 / 烧制石油焦 / 组装模块化构件）。
 * 下放 era 6、requiresPack 装甲时代包；速度 18、产能 52%（电子化工厂 15 / 48%）。
 */
export const ASSEMBLY_PLANT_SPEED = 18;
export const ASSEMBLY_PLANT_BONUS = 52;

export const ASSEMBLY_PLANT_DEF: UnitTypeDef = {
  id: ASSEMBLY_PLANT_ID,
  name: '化工装配厂',
  short: '装',
  era: 6,
  category: 'building',
  cost: 105,
  move: 0,
  atk: 0,
  armor: 9,
  maxHp: 68,
  range: 0,
  vision: 3,
  requiresPack: 'armor-era7',
  abilities: [smeltSpeedAbilityId(ASSEMBLY_PLANT_SPEED), smeltBonusAbilityId(ASSEMBLY_PLANT_BONUS)],
  traits: {
    [SMELT_SPEED_TRAIT]: ASSEMBLY_PLANT_SPEED,
    [SMELT_BONUS_TRAIT]: ASSEMBLY_PLANT_BONUS,
  },
};

/**
 * 超导炉（时代 8 冶炼设施，用户 2027-01-01 定）：**继承真空熔炼炉全部配方** + 超导合金 / 超导催化。
 * 下放一个时代：era 7、requiresPack 聚变包；速度 25、产能 65%；**耗电 40**。
 */
export const SUPERCONDUCT_FURNACE_SPEED = 25;
export const SUPERCONDUCT_FURNACE_BONUS = 65;
export const SUPERCONDUCT_FURNACE_POWER = 40;

export const SUPERCONDUCT_FURNACE_DEF: UnitTypeDef = {
  id: 'superconduct-furnace',
  name: '超导炉',
  short: '炉',
  era: 7,
  category: 'building',
  cost: 130,
  move: 0,
  atk: 0,
  armor: 11,
  maxHp: 92,
  range: 0,
  vision: 3,
  requiresPack: 'armor-era8',
  abilities: [smeltSpeedAbilityId(SUPERCONDUCT_FURNACE_SPEED), smeltBonusAbilityId(SUPERCONDUCT_FURNACE_BONUS)],
  traits: {
    [SMELT_SPEED_TRAIT]: SUPERCONDUCT_FURNACE_SPEED,
    [SMELT_BONUS_TRAIT]: SUPERCONDUCT_FURNACE_BONUS,
    [SMELT_POWER_TRAIT]: SUPERCONDUCT_FURNACE_POWER,
  },
};

/**
 * 原子锻炉（时代 8 化工设施，用户 2027-01-01 定）：**继承化工装配厂全部配方** +
 * 锂提取 / 碳纳米管 / 纳米增殖。**耗电 25**。
 * 下放一个时代：era 7、requiresPack 聚变包；速度 21、产能 56%。
 */
export const ATOMIC_FORGE_SPEED = 21;
export const ATOMIC_FORGE_BONUS = 56;
/** 原子锻炉每回合耗电 */
export const ATOMIC_FORGE_POWER = 25;

export const ATOMIC_FORGE_DEF: UnitTypeDef = {
  id: 'atomic-forge',
  name: '原子锻炉',
  short: '炉',
  era: 7,
  category: 'building',
  cost: 120,
  move: 0,
  atk: 0,
  armor: 10,
  maxHp: 76,
  range: 0,
  vision: 3,
  requiresPack: 'armor-era8',
  abilities: [smeltSpeedAbilityId(ATOMIC_FORGE_SPEED), smeltBonusAbilityId(ATOMIC_FORGE_BONUS)],
  traits: {
    [SMELT_SPEED_TRAIT]: ATOMIC_FORGE_SPEED,
    [SMELT_BONUS_TRAIT]: ATOMIC_FORGE_BONUS,
    [SMELT_POWER_TRAIT]: ATOMIC_FORGE_POWER,
  },
};

/** 石油钻井（时代 5，下放一个时代：era 4）：专职产石油。 */
export const OIL_DRILL_DEF: UnitTypeDef = {
  id: OIL_DRILL_ID,
  name: '石油钻井',
  short: '油',
  era: 4,
  category: 'building',
  cost: 130,
  costRes: { [METAL_ORE.id]: 40, [COPPER.id]: 10 },
  move: 0,
  atk: 0,
  armor: 5,
  maxHp: 48,
  range: 0,
  vision: 3,
  yield: { [OIL.id]: 6 },
};

/** 洞穴煤矿场（时代 3 建筑，用户 2027-01-01 定）：每回合固定产煤 20，不产金。 */
export const COAL_MINE3_DEF: UnitTypeDef = {
  id: 'coal-mine3',
  name: '洞穴煤矿场',
  short: '煤',
  era: 3,
  category: 'building',
  cost: 200,
  costRes: { [METAL_ORE.id]: 50, [LEAD.id]: 40 },
  move: 0,
  atk: 0,
  armor: 6,
  maxHp: 60,
  range: 0,
  vision: 3,
  yield: { [COAL.id]: 20 },
};

/** 深层煤矿场（时代 4 建筑，用户 2027-01-01 定）：每回合固定产煤 50，不产金。 */
export const COAL_MINE4_DEF: UnitTypeDef = {
  id: 'coal-mine4',
  name: '深层煤矿场',
  short: '煤',
  era: 4,
  category: 'building',
  cost: 340,
  costRes: { [METAL_ORE.id]: 80, [STEEL.id]: 30 },
  move: 0,
  atk: 0,
  armor: 7,
  maxHp: 72,
  range: 0,
  vision: 3,
  yield: { [COAL.id]: 50 },
};

/** 伐木场（时代 3 建筑，用户 2027-01-01 定）：每回合固定产木头 20。 */
export const LUMBER_YARD_DEF: UnitTypeDef = {
  id: 'lumber-yard',
  name: '伐木场',
  short: '木',
  era: 3,
  category: 'building',
  cost: 180,
  costRes: { [METAL_ORE.id]: 40, [LEAD.id]: 30 },
  move: 0,
  atk: 0,
  armor: 5,
  maxHp: 56,
  range: 0,
  vision: 3,
  yield: { [WOOD.id]: 20 },
};

/**
 * 深层矿井（时代 6 建筑，用户 2027-01-01 定）：**占地 2×2**，每回合固定产矿石 400。
 */
export const DEEP_MINE_DEF: UnitTypeDef = {
  id: 'deep-mine',
  name: '深层矿井',
  short: '井',
  era: 6,
  category: 'building',
  cost: 500,
  costRes: { [METAL_ORE.id]: 150, [STEEL.id]: 60, [CARBON.id]: 40 },
  footprint: 2,
  move: 0,
  atk: 0,
  armor: 8,
  maxHp: 120,
  range: 0,
  vision: 3,
  yield: { [METAL_ORE.id]: 400 },
};

/** 露天煤矿场（2027-01-01 用户改名）：时代 2 的专职产煤建筑（不产金，每回合固定出煤 8）。 */
export const COAL_MINE_DEF: UnitTypeDef = {
  id: COAL_MINE_ID,
  name: '露天煤矿场',
  short: '煤',
  era: 2,
  category: 'building',
  cost: 120,
  costRes: { [METAL_ORE.id]: 40, [COPPER.id]: 10 },
  move: 0,
  atk: 0,
  armor: 5,
  maxHp: 46,
  range: 0,
  vision: 3,
  yield: { [COAL.id]: 8 },
};

/** 税官的光环能力：名字就叫「收税」（2027-01-01 18:12 用户定）。
 * 效果在 `legacy/city-works.ts` 的税官光环（半径 3、非金币资源折半→金币）里；这里是面板/规则书的说明。 */
export const TAX_COLLECT_ABILITY: AbilityDef = {
  id: 'tax-collect',
  name: '收税',
  summary: '半径 3 格内所有非金币资源产出减半（向下取整），减少量的一半（向上取整）变成金币。',
  group: 'support',
};

/** 本包注册的能力清单：青铜 5/0 + 铁器 8/20 + 火器 11/35 + 蒸汽 14/45 + 化工 10/30 + 电弧 16/50 + 化工厂 12/40 + 半导体炉 19/55 + 电子化工厂 15/48 + 真空熔炼炉 22/60 + 化工装配厂 18/52 + 超导炉 25/65 + 原子锻炉 21/56 */
export const CITY_WORKS_ABILITIES: AbilityDef[] = [
  TAX_COLLECT_ABILITY,
  smeltSpeedAbility(CRUCIBLE_SPEED),
  smeltBonusAbility(CRUCIBLE_BONUS),
  smeltSpeedAbility(BLAST_FURNACE_SPEED),
  smeltBonusAbility(BLAST_FURNACE_BONUS),
  smeltSpeedAbility(CUPOLA_SPEED),
  smeltBonusAbility(CUPOLA_BONUS),
  smeltSpeedAbility(HIGH_FURNACE_SPEED),
  smeltBonusAbility(HIGH_FURNACE_BONUS),
  smeltSpeedAbility(CHEMISTRY_SPEED),
  smeltBonusAbility(CHEMISTRY_BONUS),
  smeltSpeedAbility(ARC_FURNACE_SPEED),
  smeltBonusAbility(ARC_FURNACE_BONUS),
  smeltSpeedAbility(CHEMICAL_PLANT_SPEED),
  smeltBonusAbility(CHEMICAL_PLANT_BONUS),
  smeltSpeedAbility(SEMICONDUCTOR_FURNACE_SPEED),
  smeltBonusAbility(SEMICONDUCTOR_FURNACE_BONUS),
  smeltSpeedAbility(ELECTRONIC_PLANT_SPEED),
  smeltBonusAbility(ELECTRONIC_PLANT_BONUS),
  smeltSpeedAbility(VACUUM_FURNACE_SPEED),
  smeltBonusAbility(VACUUM_FURNACE_BONUS),
  smeltSpeedAbility(ASSEMBLY_PLANT_SPEED),
  smeltBonusAbility(ASSEMBLY_PLANT_BONUS),
  smeltSpeedAbility(SUPERCONDUCT_FURNACE_SPEED),
  smeltBonusAbility(SUPERCONDUCT_FURNACE_BONUS),
  smeltSpeedAbility(ATOMIC_FORGE_SPEED),
  smeltBonusAbility(ATOMIC_FORGE_BONUS),
];

/** 一次投料要的原料（可多种）与产出 */
export interface CrucibleRecipe {
  id: string;
  name: string;
  /** 一次投料的消耗；空数组 = 不消耗（如「停止生产」） */
  eat: { resource: string; n: number }[];
  /** 一次投料的产出；空数组 = 不产出 */
  make: { resource: string; n: number }[];
  /**
   * 联动配方（2027-01-01 15:02 用户定）：**要开着这个扩展包，这条配方才出现在按钮上**。
   * 只拦按钮（`unitActions` 过滤 + `onUnitAction` 拒选），不拦结算。
   */
  requiresPack?: string;
}

/**
 * 冶炼铜（原始配方，不乘速度）：2 矿石 + 1 木头 → 2 铜。
 *
 * 木头作燃料的配方在**高炉及以上**会被滤掉（只能煤/碳）；青铜/铁器/火器时代仍可用它。
 */
export const RECIPE_COPPER: CrucibleRecipe = {
  id: 'copper',
  name: '冶炼铜',
  eat: [
    { resource: METAL_ORE.id, n: 2 },
    { resource: WOOD.id, n: 1 },
  ],
  make: [{ resource: COPPER.id, n: 2 }],
};

/**
 * 木冶炼铁（时代 2 配方）：3 矿石 + 2 木头 → 2 铁。
 * 木头燃料的配方在**高炉及以上**被滤掉；铁器/火器时代（土高炉、化铁炉）仍可用。
 */
export const RECIPE_IRON_WOOD: CrucibleRecipe = {
  id: 'iron-wood',
  name: '木冶炼铁',
  eat: [
    { resource: METAL_ORE.id, n: 3 },
    { resource: WOOD.id, n: 2 },
  ],
  make: [{ resource: IRON.id, n: 2 }],
};

/**
 * 煤冶炼铜（时代 2 新配方，用户 21:19 定）：3 矿石 + 1 煤 → 4 铜。
 * 烧煤比烧木头更省矿（同投料次数下产更多的铜）。
 */
export const RECIPE_COPPER_COAL: CrucibleRecipe = {
  id: 'copper-coal',
  name: '煤冶炼铜',
  eat: [
    { resource: METAL_ORE.id, n: 3 },
    { resource: COAL.id, n: 1 },
  ],
  make: [{ resource: COPPER.id, n: 4 }],
};

/** 冶炼铁（时代 2 新配方）：2 矿石 + 1 煤 → 2 铁。 */
export const RECIPE_IRON: CrucibleRecipe = {
  id: 'iron',
  name: '冶炼铁',
  eat: [
    { resource: METAL_ORE.id, n: 2 },
    { resource: COAL.id, n: 1 },
  ],
  make: [{ resource: IRON.id, n: 2 }],
};

/** 停止生产：什么都不消耗、什么都不产出 */
export const RECIPE_STOP: CrucibleRecipe = {
  id: 'stop',
  name: '停止生产',
  eat: [],
  make: [],
};

/** 冶炼铅（时代 3 新配方，用户 21:51 定）：3 矿石 + 2 煤 → 3 铅。 */
export const RECIPE_LEAD: CrucibleRecipe = {
  id: 'lead',
  name: '冶炼铅',
  eat: [
    { resource: METAL_ORE.id, n: 3 },
    { resource: COAL.id, n: 2 },
  ],
  make: [{ resource: LEAD.id, n: 3 }],
};

/** 烧炭（时代 3 新配方）：3 煤 → 2 碳。 */
export const RECIPE_CHARCOAL: CrucibleRecipe = {
  id: 'carbon-coal',
  name: '烧炭',
  eat: [{ resource: COAL.id, n: 3 }],
  make: [{ resource: CARBON.id, n: 2 }],
};

/** 烧木炭（时代 3 新配方）：5 木头 → 2 碳。 */
export const RECIPE_WOOD_CHARCOAL: CrucibleRecipe = {
  id: 'carbon-wood',
  name: '烧木炭',
  eat: [{ resource: WOOD.id, n: 5 }],
  make: [{ resource: CARBON.id, n: 2 }],
};

/** 青铜时代坩埚炉能选的配方：冶炼铜 + 停止生产 */
export const BRONZE_RECIPES: readonly CrucibleRecipe[] = [RECIPE_COPPER, RECIPE_STOP];

/** 冶炼钢（时代 4 新配方，用户 22:45 定）：10 铁 + 1 碳 → 8 钢。 */
export const RECIPE_STEEL: CrucibleRecipe = {
  id: 'steel',
  name: '冶炼钢',
  eat: [
    { resource: IRON.id, n: 10 },
    { resource: CARBON.id, n: 1 },
  ],
  make: [{ resource: STEEL.id, n: 8 }],
};

/** 煤冶炼钢（时代 4 新配方）：10 铁 + 1 煤 → 6 钢。 */
export const RECIPE_STEEL_COAL: CrucibleRecipe = {
  id: 'steel-coal',
  name: '煤冶炼钢',
  eat: [
    { resource: IRON.id, n: 10 },
    { resource: COAL.id, n: 1 },
  ],
  make: [{ resource: STEEL.id, n: 6 }],
};

/** 铁器时代土高炉能选的配方：冶炼铜 / 煤冶炼铜 / 木冶炼铁 / 冶炼铁 + 停止生产 */
export const IRON_RECIPES: readonly CrucibleRecipe[] = [
  RECIPE_COPPER,
  RECIPE_COPPER_COAL,
  RECIPE_IRON_WOOD,
  RECIPE_IRON,
  RECIPE_STOP,
];

/** 火器时代化铁炉能选的配方：铁器那 4 条 + 冶炼铅 / 烧炭 / 烧木炭 + 停止生产 */
export const GUNPOWDER_RECIPES: readonly CrucibleRecipe[] = [
  ...IRON_RECIPES.slice(0, -1),
  RECIPE_LEAD,
  RECIPE_CHARCOAL,
  RECIPE_WOOD_CHARCOAL,
  RECIPE_STOP,
];

/**
 * 蒸汽时代高炉能选的配方：火器配方里**去掉用木头当燃料的** + 冶炼钢 / 煤冶炼钢 + 停止生产。
 *
 * 用户 2026-12-31 22:45 定：**高炉以及以上时代的冶炼炉，把用木头作燃料的配方全部去掉，
 * 只能用煤或者碳**。所以这里滤掉「冶炼铜」（2 矿 + 1 木头）和「烧木炭」（5 木头）。
 */
/* ── 奇想配方（2027-01-01 16:03 用户定；按包拦按钮：requiresPack: 'fantasy'；era 3 高炉起往后继承） ── */

/** 自然元素锻造（冶炼）：10 木头 = 10 元素水晶 */
export const RECIPE_ELEMENT_NATURE: CrucibleRecipe = {
  id: 'element-nature',
  name: '自然元素锻造',
  requiresPack: 'fantasy',
  eat: [{ resource: WOOD.id, n: 10 }],
  make: [{ resource: ELEMENT_CRYSTAL.id, n: 10 }],
};

/** 水元素锻造（冶炼）：5 木头 + 5 石油 = 30 元素水晶 */
export const RECIPE_ELEMENT_WATER: CrucibleRecipe = {
  id: 'element-water',
  name: '水元素锻造',
  requiresPack: 'fantasy',
  eat: [
    { resource: WOOD.id, n: 5 },
    { resource: OIL.id, n: 5 },
  ],
  make: [{ resource: ELEMENT_CRYSTAL.id, n: 30 }],
};

/** 火元素锻造（冶炼）：10 煤 = 12 元素水晶 */
export const RECIPE_ELEMENT_FIRE: CrucibleRecipe = {
  id: 'element-fire',
  name: '火元素锻造',
  requiresPack: 'fantasy',
  eat: [{ resource: COAL.id, n: 10 }],
  make: [{ resource: ELEMENT_CRYSTAL.id, n: 12 }],
};

/** 地元素锻造（冶炼）：10 矿石 = 5 元素水晶 */
export const RECIPE_ELEMENT_EARTH: CrucibleRecipe = {
  id: 'element-earth',
  name: '地元素锻造',
  requiresPack: 'fantasy',
  eat: [{ resource: METAL_ORE.id, n: 10 }],
  make: [{ resource: ELEMENT_CRYSTAL.id, n: 5 }],
};

/** 元素催化（冶炼）：5 木头 + 5 石油 + 5 煤 + 5 矿石 + 5 元素水晶 = 50 元素水晶 */
export const RECIPE_ELEMENT_CATALYST: CrucibleRecipe = {
  id: 'element-catalyst',
  name: '元素催化',
  requiresPack: 'fantasy',
  eat: [
    { resource: WOOD.id, n: 5 },
    { resource: OIL.id, n: 5 },
    { resource: COAL.id, n: 5 },
    { resource: METAL_ORE.id, n: 5 },
    { resource: ELEMENT_CRYSTAL.id, n: 5 },
  ],
  make: [{ resource: ELEMENT_CRYSTAL.id, n: 50 }],
};

/** 符文石锻造（冶炼）：20 元素水晶 + 10 矿石 = 5 符文石 */
export const RECIPE_RUNE_STONE: CrucibleRecipe = {
  id: 'rune-stone',
  name: '符文石锻造',
  requiresPack: 'fantasy',
  eat: [
    { resource: ELEMENT_CRYSTAL.id, n: 20 },
    { resource: METAL_ORE.id, n: 10 },
  ],
  make: [{ resource: RUNE_STONE.id, n: 5 }],
};

/** 奇想「冶炼」六条（高炉 era 3 起往后继承）：五种元素锻造 + 符文石锻造 */
export const FANTASY_SMELT_RECIPES: readonly CrucibleRecipe[] = [
  RECIPE_ELEMENT_NATURE,
  RECIPE_ELEMENT_WATER,
  RECIPE_ELEMENT_FIRE,
  RECIPE_ELEMENT_EARTH,
  RECIPE_ELEMENT_CATALYST,
  RECIPE_RUNE_STONE,
];

/* ── 修真配方（2027-01-01 16:28 用户定；按包拦按钮：requiresPack: 'cultivation'；era 3 高炉起往后继承） ── */

/** 玄铁冶炼（冶炼）：10 铁 + 3 灵石 = 10 玄铁 */
export const RECIPE_DARK_IRON_IRON: CrucibleRecipe = {
  id: 'dark-iron-iron',
  name: '玄铁（铁）',
  requiresPack: 'cultivation',
  eat: [
    { resource: IRON.id, n: 10 },
    { resource: 'spirit-stone', n: 3 },
  ],
  make: [{ resource: DARK_IRON.id, n: 10 }],
};

/** 玄铁精炼（冶炼）：10 钢 + 5 灵石 = 20 玄铁 */
export const RECIPE_DARK_IRON_STEEL: CrucibleRecipe = {
  id: 'dark-iron-steel',
  name: '玄铁（钢）',
  requiresPack: 'cultivation',
  eat: [
    { resource: STEEL.id, n: 10 },
    { resource: 'spirit-stone', n: 5 },
  ],
  make: [{ resource: DARK_IRON.id, n: 20 }],
};

/** 灵草培育（化工）：10 木头 + 3 灵石 = 15 灵草 */
export const RECIPE_SPIRIT_HERB: CrucibleRecipe = {
  id: 'spirit-herb',
  name: '灵草培育',
  requiresPack: 'cultivation',
  eat: [
    { resource: WOOD.id, n: 10 },
    { resource: 'spirit-stone', n: 3 },
  ],
  make: [{ resource: SPIRIT_HERB.id, n: 15 }],
};

/** 修真「冶炼」两条（高炉 era 3 起往后继承）：玄铁（铁）/ 玄铁（钢） */
export const CULTIVATION_SMELT_RECIPES: readonly CrucibleRecipe[] = [
  RECIPE_DARK_IRON_IRON,
  RECIPE_DARK_IRON_STEEL,
];

/** 修真「化工」一条（化工作坊 era 3 起往后继承）：灵草培育 */
export const CULTIVATION_CHEM_RECIPES: readonly CrucibleRecipe[] = [RECIPE_SPIRIT_HERB];

export const STEAM_RECIPES: readonly CrucibleRecipe[] = [
  ...GUNPOWDER_RECIPES.filter((r) => r.id !== RECIPE_STOP.id && !r.eat.some((e) => e.resource === WOOD.id)),
  RECIPE_STEEL,
  RECIPE_STEEL_COAL,
  ...FANTASY_SMELT_RECIPES,
  ...CULTIVATION_SMELT_RECIPES,
  RECIPE_STOP,
];

/** 橡胶制造（时代 4 化工作坊配方）：10 木头 → 3 橡胶 */
export const RECIPE_RUBBER: CrucibleRecipe = {
  id: 'rubber',
  name: '橡胶制造',
  eat: [{ resource: WOOD.id, n: 10 }],
  make: [{ resource: RUBBER.id, n: 3 }],
};

/** 化工作坊能选的配方：橡胶制造 + 停止生产 */
export const CHEMISTRY_RECIPES: readonly CrucibleRecipe[] = [RECIPE_RUBBER, ...CULTIVATION_CHEM_RECIPES, RECIPE_STOP];

/* ── 时代 5（机械化）配方（用户 23:10 / 23:37 定） ── */

/** 电弧铜：5 矿石 + 1 碳 → 8 铜 */
export const RECIPE_ARC_COPPER: CrucibleRecipe = {
  id: 'arc-copper',
  name: '电弧铜',
  eat: [
    { resource: METAL_ORE.id, n: 5 },
    { resource: CARBON.id, n: 1 },
  ],
  make: [{ resource: COPPER.id, n: 8 }],
};

/** 电弧铁：4 矿石 + 1 碳 → 5 铁 */
export const RECIPE_ARC_IRON: CrucibleRecipe = {
  id: 'arc-iron',
  name: '电弧铁',
  eat: [
    { resource: METAL_ORE.id, n: 4 },
    { resource: CARBON.id, n: 1 },
  ],
  make: [{ resource: IRON.id, n: 5 }],
};

/** 电弧铅：5 矿石 + 1 碳 → 8 铅 */
export const RECIPE_ARC_LEAD: CrucibleRecipe = {
  id: 'arc-lead',
  name: '电弧铅',
  eat: [
    { resource: METAL_ORE.id, n: 5 },
    { resource: CARBON.id, n: 1 },
  ],
  make: [{ resource: LEAD.id, n: 8 }],
};

/** 铝土离心（时代 5 化工作坊配方）：10 矿石 → 5 铝土矿 */
export const RECIPE_BAUXITE: CrucibleRecipe = {
  id: 'bauxite',
  name: '铝土离心',
  eat: [{ resource: METAL_ORE.id, n: 10 }],
  make: [{ resource: BAUXITE.id, n: 5 }],
};

/** 电解铝（时代 5 配方）：10 铝土矿 → 9 铝 + 1 粗稀土 */
export const RECIPE_ALUMINUM: CrucibleRecipe = {
  id: 'aluminum',
  name: '电解铝',
  eat: [{ resource: BAUXITE.id, n: 10 }],
  make: [
    { resource: ALUMINUM.id, n: 9 },
    { resource: RARE_EARTH_ORE.id, n: 1 },
  ],
};

/**
 * 轻质框架（时代 5 化工厂配方，用户 2026-12-31 23:44 定；原「铝合金」改名）：
 * **3 钢 + 10 铜 + 2 铝 + 5 塑料 → 30 轻质框架**。
 */
export const RECIPE_ALUMINUM_ALLOY: CrucibleRecipe = {
  id: 'aluminum-alloy',
  name: '轻质框架',
  eat: [
    { resource: STEEL.id, n: 3 },
    { resource: COPPER.id, n: 10 },
    { resource: ALUMINUM.id, n: 2 },
    { resource: PLASTIC.id, n: 5 },
  ],
  make: [{ resource: ALUMINUM_ALLOY.id, n: 30 }],
};

/** 石油橡胶（时代 5 化工厂配方）：5 石油 → 10 橡胶 */
export const RECIPE_OIL_RUBBER: CrucibleRecipe = {
  id: 'oil-rubber',
  name: '石油橡胶',
  eat: [{ resource: OIL.id, n: 5 }],
  make: [{ resource: RUBBER.id, n: 10 }],
};

/** 塑料（时代 5 化工厂配方）：5 石油 + 5 碳 → 5 塑料 */
export const RECIPE_PLASTIC: CrucibleRecipe = {
  id: 'plastic',
  name: '塑料',
  eat: [
    { resource: OIL.id, n: 5 },
    { resource: CARBON.id, n: 5 },
  ],
  make: [{ resource: PLASTIC.id, n: 5 }],
};

/* ── 太空时代配方（2027-01-01 15:02 用户定；按包拦按钮：requiresPack: 'space-age'） ── */

/** 粗钛提取（化工）：10 矿石 + 3 石油 = 5 粗钛 + 1 粗稀土（粗稀土本局没注册就产 0） */
export const RECIPE_CRUDE_TITANIUM: CrucibleRecipe = {
  id: 'crude-titanium',
  name: '粗钛提取',
  requiresPack: 'space-age',
  eat: [
    { resource: METAL_ORE.id, n: 10 },
    { resource: OIL.id, n: 3 },
  ],
  make: [
    { resource: CRUDE_TITANIUM.id, n: 5 },
    { resource: RARE_EARTH_ORE.id, n: 1 },
  ],
};

/** 冶炼钛（冶炼）：5 粗钛 = 4 钛 + 1 粗稀土（粗稀土本局没注册就产 0） */
export const RECIPE_TITANIUM: CrucibleRecipe = {
  id: 'titanium',
  name: '冶炼钛',
  requiresPack: 'space-age',
  eat: [{ resource: CRUDE_TITANIUM.id, n: 5 }],
  make: [
    { resource: TITANIUM.id, n: 4 },
    { resource: RARE_EARTH_ORE.id, n: 1 },
  ],
};

/** 钛合金（冶炼）：3 钛 + 1 钢 = 5 钛合金 */
export const RECIPE_TITANIUM_ALLOY: CrucibleRecipe = {
  id: 'titanium-alloy',
  name: '钛合金',
  requiresPack: 'space-age',
  eat: [
    { resource: TITANIUM.id, n: 3 },
    { resource: STEEL.id, n: 1 },
  ],
  make: [{ resource: TITANIUM_ALLOY.id, n: 5 }],
};

/** 矿石煅烧（冶炼，不挂门）：20 矿石 + 1 碳 = 20 石英砂（石英砂：信息化或太空任一开就启用） */
export const RECIPE_QUARTZ_BURN: CrucibleRecipe = {
  id: 'quartz-burn',
  name: '矿石煅烧',
  eat: [
    { resource: METAL_ORE.id, n: 20 },
    { resource: CARBON.id, n: 1 },
  ],
  make: [{ resource: QUARTZ_SAND.id, n: 20 }],
};

/** 光学器件（化工）：10 石英砂 + 1 石油 + 5 铜 = 5 光学器件 */
export const RECIPE_OPTICAL_DEVICE: CrucibleRecipe = {
  id: 'optical-device',
  name: '光学器件',
  requiresPack: 'space-age',
  eat: [
    { resource: QUARTZ_SAND.id, n: 10 },
    { resource: OIL.id, n: 1 },
    { resource: COPPER.id, n: 5 },
  ],
  make: [{ resource: OPTICAL_DEVICE.id, n: 5 }],
};

/** 太空时代「冶炼」三条（电弧炉及以后的冶炼设施都带）：冶炼钛 / 钛合金 / 矿石煅烧 */
export const SPACE_SMELT_RECIPES: readonly CrucibleRecipe[] = [
  RECIPE_TITANIUM,
  RECIPE_TITANIUM_ALLOY,
  RECIPE_QUARTZ_BURN,
];

/** 太空时代「化工」两条（化工厂及以后的化工设施都带）：粗钛提取 / 光学器件 */
export const SPACE_CHEM_RECIPES: readonly CrucibleRecipe[] = [RECIPE_CRUDE_TITANIUM, RECIPE_OPTICAL_DEVICE];


/**
 * 电弧炉的配方（用户 23:37 定）：**冶炼钢 + 电弧铜 / 电弧铁 / 电弧铅 = 4 条**。
 * 电弧炉燃料**只能用碳**（电弧配方都吃碳；冶炼钢也是铁 + 碳）。
 */
export const ARC_FURNACE_RECIPES: readonly CrucibleRecipe[] = [
  RECIPE_STEEL,
  RECIPE_ARC_COPPER,
  RECIPE_ARC_IRON,
  RECIPE_ARC_LEAD,
  ...FANTASY_SMELT_RECIPES,
  ...CULTIVATION_SMELT_RECIPES,
  ...SPACE_SMELT_RECIPES,
  RECIPE_STOP,
];

/**
 * 化工厂的配方（用户 23:10 定）：**继承化工作坊配方 + 更多**
 * （化工作坊：橡胶制造 / 铝土离心；化工厂再加：石油橡胶 / 塑料 + 停止生产）。
 */
export const CHEMICAL_PLANT_RECIPES: readonly CrucibleRecipe[] = [
  RECIPE_RUBBER,
  RECIPE_BAUXITE,
  RECIPE_OIL_RUBBER,
  RECIPE_PLASTIC,
  RECIPE_ALUMINUM,
  RECIPE_ALUMINUM_ALLOY,
  ...SPACE_CHEM_RECIPES,
  RECIPE_STOP,
];


/* ── 时代 6（信息化）配方（2027-01-01 用户定） ── */

/** 炼硅：1 石英砂 + 1 碳 → 1 硅 */
export const RECIPE_SILICON: CrucibleRecipe = {
  id: 'silicon',
  name: '炼硅',
  eat: [
    { resource: QUARTZ_SAND.id, n: 1 },
    { resource: CARBON.id, n: 1 },
  ],
  make: [{ resource: SILICON.id, n: 1 }],
};

/** 矿石分选：5 石油 + 20 矿石 → 10 石英砂 + 1 粗稀土 */
export const RECIPE_ORE_SORTING: CrucibleRecipe = {
  id: 'ore-sorting',
  name: '矿石分选',
  eat: [
    { resource: OIL.id, n: 5 },
    { resource: METAL_ORE.id, n: 20 },
  ],
  make: [
    { resource: QUARTZ_SAND.id, n: 10 },
    { resource: RARE_EARTH_ORE.id, n: 1 },
  ],
};

/** 稀土精炼：5 石油 + 10 粗稀土 → 5 稀土 */
export const RECIPE_RARE_EARTH: CrucibleRecipe = {
  id: 'rare-earth',
  name: '稀土精炼',
  eat: [
    { resource: OIL.id, n: 5 },
    { resource: RARE_EARTH_ORE.id, n: 10 },
  ],
  make: [{ resource: RARE_EARTH.id, n: 5 }],
};

/** 生物塑料：5 石油 + 10 木头 → 6 塑料 */
export const RECIPE_BIO_PLASTIC: CrucibleRecipe = {
  id: 'bio-plastic',
  name: '生物塑料',
  eat: [
    { resource: OIL.id, n: 5 },
    { resource: WOOD.id, n: 10 },
  ],
  make: [{ resource: PLASTIC.id, n: 6 }],
};

/**
 * 半导体炉（时代 6 冶炼设施）的配方：炼硅 + 继承电弧炉那 4 条（冶炼钢 / 电弧铜 / 电弧铁 / 电弧铅）
 * + 停止生产。**燃料只能用碳**（电弧炉起就是这个规矩）。
 */
export const SEMICONDUCTOR_FURNACE_RECIPES: readonly CrucibleRecipe[] = [
  RECIPE_STEEL,
  RECIPE_ARC_COPPER,
  RECIPE_ARC_IRON,
  RECIPE_ARC_LEAD,
  RECIPE_SILICON,
  ...FANTASY_SMELT_RECIPES,
  ...CULTIVATION_SMELT_RECIPES,
  ...SPACE_SMELT_RECIPES,
  RECIPE_STOP,
];

/**
 * 电子化工厂（时代 6 化工设施）的配方：**继承化工厂配方** + 矿石分选 / 稀土精炼 / 生物塑料。
 */
export const ELECTRONIC_PLANT_RECIPES: readonly CrucibleRecipe[] = [
  ...CHEMICAL_PLANT_RECIPES.slice(0, -1),
  RECIPE_ORE_SORTING,
  RECIPE_RARE_EARTH,
  RECIPE_BIO_PLASTIC,
  RECIPE_STOP,
];

/* ── 时代 7（装甲时代）配方（2027-01-01 用户定） ── */

/** 复合冶炼（真空熔炼炉）：50 矿石 = 30 铜 + 30 铁 + 30 铅（一炉同时出三种） */
export const RECIPE_COMPOSITE_SMELT: CrucibleRecipe = {
  id: 'composite-smelt',
  name: '复合冶炼',
  eat: [{ resource: METAL_ORE.id, n: 50 }],
  make: [
    { resource: COPPER.id, n: 30 },
    { resource: IRON.id, n: 30 },
    { resource: LEAD.id, n: 30 },
  ],
};

/** 电离炼钢（真空熔炼炉）：15 铁 + 3 碳 = 30 钢 */
export const RECIPE_ION_STEEL: CrucibleRecipe = {
  id: 'ion-steel',
  name: '电离炼钢',
  eat: [
    { resource: IRON.id, n: 15 },
    { resource: CARBON.id, n: 3 },
  ],
  make: [{ resource: STEEL.id, n: 30 }],
};

/** 钨冶炼（真空熔炼炉）：10 矿石 = 5 钨 */
export const RECIPE_TUNGSTEN: CrucibleRecipe = {
  id: 'tungsten',
  name: '钨冶炼',
  eat: [{ resource: METAL_ORE.id, n: 10 }],
  make: [{ resource: TUNGSTEN.id, n: 5 }],
};

/** 钨钢冶炼（真空熔炼炉）：6 钨 + 4 钢 = 10 钨钢 */
export const RECIPE_TUNGSTEN_STEEL: CrucibleRecipe = {
  id: 'tungsten-steel',
  name: '钨钢冶炼',
  eat: [
    { resource: TUNGSTEN.id, n: 6 },
    { resource: STEEL.id, n: 4 },
  ],
  make: [{ resource: TUNGSTEN_STEEL.id, n: 10 }],
};

/** 碳纤维固化（化工装配厂）：20 碳 + 1 稀土 = 15 碳纤维 */
export const RECIPE_CARBON_FIBER: CrucibleRecipe = {
  id: 'carbon-fiber',
  name: '碳纤维固化',
  eat: [
    { resource: CARBON.id, n: 20 },
    { resource: RARE_EARTH.id, n: 1 },
  ],
  make: [{ resource: CARBON_FIBER.id, n: 15 }],
};

/** 烧制石油焦（化工装配厂）：10 石油 = 20 碳 */
export const RECIPE_PETROLEUM_COKE: CrucibleRecipe = {
  id: 'petroleum-coke',
  name: '烧制石油焦',
  eat: [{ resource: OIL.id, n: 10 }],
  make: [{ resource: CARBON.id, n: 20 }],
};

/** 组装模块化构件（化工装配厂）：10 轻质框架 + 10 碳纤维 + 10 钨钢 + 3 铅 = 50 模块化构件 */
export const RECIPE_MODULAR_PART: CrucibleRecipe = {
  id: 'modular-part',
  name: '组装模块化构件',
  eat: [
    { resource: ALUMINUM_ALLOY.id, n: 10 },
    { resource: CARBON_FIBER.id, n: 10 },
    { resource: TUNGSTEN_STEEL.id, n: 10 },
    { resource: LEAD.id, n: 3 },
  ],
  make: [{ resource: MODULAR_PART.id, n: 50 }],
};

/** 真空熔炼炉的配方：4 条冶炼（复合冶炼 / 电离炼钢 / 钨冶炼 / 钨钢冶炼）+ 停止生产。**不继承前代配方**。 */
export const VACUUM_FURNACE_RECIPES: readonly CrucibleRecipe[] = [
  RECIPE_COMPOSITE_SMELT,
  RECIPE_ION_STEEL,
  RECIPE_TUNGSTEN,
  RECIPE_TUNGSTEN_STEEL,
  ...FANTASY_SMELT_RECIPES,
  ...CULTIVATION_SMELT_RECIPES,
  ...SPACE_SMELT_RECIPES,
  RECIPE_STOP,
];

/**
 * 化工装配厂的配方（2027-01-01 用户定）：**继承电子化工厂全部配方** + 3 条新的
 * （碳纤维固化 / 烧制石油焦 / 组装模块化构件）+ 停止生产。
 * 「信息化」是装甲时代的前置包，必然同时开着；所以化工厂 → 电子化工厂那一路
 * （化工厂全部 + 矿石分选/稀土精炼/生物塑料）必须一并继承，不然产线就断了。
 */
export const ASSEMBLY_PLANT_RECIPES: readonly CrucibleRecipe[] = [
  ...ELECTRONIC_PLANT_RECIPES.slice(0, -1),
  RECIPE_CARBON_FIBER,
  RECIPE_PETROLEUM_COKE,
  RECIPE_MODULAR_PART,
  RECIPE_STOP,
];

/* ── 时代 8（聚变时代）配方（2027-01-01 用户定） ── */

/** 超导合金（超导炉）：50 稀土 + 10 铀 + 10 铅 + 10 铜 + 10 碳纳米管 = 5 超导合金 */
export const RECIPE_SUPERCONDUCT: CrucibleRecipe = {
  id: 'superconduct',
  name: '超导合金',
  eat: [
    { resource: RARE_EARTH.id, n: 50 },
    { resource: URANIUM.id, n: 10 },
    { resource: LEAD.id, n: 10 },
    { resource: COPPER.id, n: 10 },
    { resource: CARBON_NANOTUBE.id, n: 10 },
  ],
  make: [{ resource: SUPERCONDUCTING_ALLOY.id, n: 5 }],
};

/** 超导催化（超导炉）：5 超导合金 + 5 碳纳米管 + 10 铀 + 10 铅 = 20 超导合金 */
export const RECIPE_SUPERCONDUCT_CAT: CrucibleRecipe = {
  id: 'superconduct-cat',
  name: '超导催化',
  eat: [
    { resource: SUPERCONDUCTING_ALLOY.id, n: 5 },
    { resource: CARBON_NANOTUBE.id, n: 5 },
    { resource: URANIUM.id, n: 10 },
    { resource: LEAD.id, n: 10 },
  ],
  make: [{ resource: SUPERCONDUCTING_ALLOY.id, n: 20 }],
};

/** 锂提取（原子锻炉）：8 石油 + 5 矿石 + 4 碳 = 6 锂 */
export const RECIPE_LITHIUM: CrucibleRecipe = {
  id: 'lithium',
  name: '锂提取',
  eat: [
    { resource: OIL.id, n: 8 },
    { resource: METAL_ORE.id, n: 5 },
    { resource: CARBON.id, n: 4 },
  ],
  make: [{ resource: LITHIUM.id, n: 6 }],
};

/** 碳纳米管（原子锻炉）：100 碳 + 20 石油 + 1 锂 + 10 碳纤维 = 10 碳纳米管 */
export const RECIPE_CARBON_NANOTUBE: CrucibleRecipe = {
  id: 'carbon-nanotube',
  name: '碳纳米管',
  eat: [
    { resource: CARBON.id, n: 100 },
    { resource: OIL.id, n: 20 },
    { resource: LITHIUM.id, n: 1 },
    { resource: CARBON_FIBER.id, n: 10 },
  ],
  make: [{ resource: CARBON_NANOTUBE.id, n: 10 }],
};

/** 纳米增殖（原子锻炉）：10 石油 + 10 碳纳米管 = 20 碳纳米管 */
export const RECIPE_NANO_BREED: CrucibleRecipe = {
  id: 'nano-breed',
  name: '纳米增殖',
  eat: [
    { resource: OIL.id, n: 10 },
    { resource: CARBON_NANOTUBE.id, n: 10 },
  ],
  make: [{ resource: CARBON_NANOTUBE.id, n: 20 }],
};

/** 超导炉的配方：继承真空熔炼炉全部（复合冶炼 / 电离炼钢 / 钨冶炼 / 钨钢冶炼）+ 超导合金 / 超导催化 + 停止生产。 */
export const SUPERCONDUCT_FURNACE_RECIPES: readonly CrucibleRecipe[] = [
  ...VACUUM_FURNACE_RECIPES.slice(0, -1),
  RECIPE_SUPERCONDUCT,
  RECIPE_SUPERCONDUCT_CAT,
  RECIPE_STOP,
];

/**
 * 原子锻炉的配方：继承化工装配厂（→电子化工厂→化工厂）全部 + 锂提取 / 碳纳米管 / 纳米增殖 + 停止生产。
 */
export const ATOMIC_FORGE_RECIPES: readonly CrucibleRecipe[] = [
  ...ASSEMBLY_PLANT_RECIPES.slice(0, -1),
  RECIPE_LITHIUM,
  RECIPE_CARBON_NANOTUBE,
  RECIPE_NANO_BREED,
  RECIPE_STOP,
];

/** 按时代取能选的配方（时代 1=青铜 / 2=铁器 / 3=火器 / 4=蒸汽 / 5=机械化 / 6=信息化 …） */
export const SUITABLE_RECIPES_BY_ERA: Record<number, readonly CrucibleRecipe[]> = {
  1: BRONZE_RECIPES,
  2: IRON_RECIPES,
  3: GUNPOWDER_RECIPES,
  4: STEAM_RECIPES,
  // 时代 5 的炉子是电弧炉（4 条电弧配方）
  5: ARC_FURNACE_RECIPES,
  6: SEMICONDUCTOR_FURNACE_RECIPES,
  7: VACUUM_FURNACE_RECIPES,
  8: SUPERCONDUCT_FURNACE_RECIPES,
};

/** 按时代取这座炉能选的配方 */
export function smeltRecipesForEra(era: number): readonly CrucibleRecipe[] {
  return SUITABLE_RECIPES_BY_ERA[era] ?? BRONZE_RECIPES;
}

/**
 * 按**炉子类型**取能选的配方。
 *
 * 化铁炉 / 高炉 / 电弧炉都是「下放一个时代造」的（era 比配方那一档早 1）——不能按
 * `def.era` 找配方表。这里按 id 认：坩埚炉=青铜、土高炉=铁器、化铁炉=火器、
 * 高炉=蒸汽、电弧炉=机械化、化工作坊=化工、化工厂=化工+、半导体炉=信息化、
 * 电子化工厂=信息化化工、真空熔炼炉=装甲冶炼、化工装配厂=装甲化工。
 */
export function smeltRecipesForUnit(def: UnitTypeDef | undefined): readonly CrucibleRecipe[] {
  if (!def) return BRONZE_RECIPES;
  if (def.id === 'superconduct-furnace') return SUPERCONDUCT_FURNACE_RECIPES;
  if (def.id === 'atomic-forge') return ATOMIC_FORGE_RECIPES;
  if (def.id === VACUUM_FURNACE_ID) return VACUUM_FURNACE_RECIPES;
  if (def.id === ASSEMBLY_PLANT_ID) return ASSEMBLY_PLANT_RECIPES;
  if (def.id === SEMICONDUCTOR_FURNACE_ID) return SEMICONDUCTOR_FURNACE_RECIPES;
  if (def.id === ELECTRONIC_PLANT_ID) return ELECTRONIC_PLANT_RECIPES;
  if (def.id === ARC_FURNACE_ID) return ARC_FURNACE_RECIPES;
  if (def.id === CHEMICAL_PLANT_ID) return CHEMICAL_PLANT_RECIPES;
  if (def.id === CHEMISTRY_WORKSHOP_ID) return CHEMISTRY_RECIPES;
  if (def.id === HIGH_FURNACE_ID) return STEAM_RECIPES;
  if (def.id === CUPOLA_ID) return GUNPOWDER_RECIPES;
  if (def.id === BLAST_FURNACE_ID) return IRON_RECIPES;
  return BRONZE_RECIPES;
}

/** 坩埚炉 / 土高炉 / 化铁炉 当前选的配方 id（存在 unit.custom 里；没选就是默认的第一条） */
export function crucibleRecipeOf(u: Unit, def?: UnitTypeDef): CrucibleRecipe {
  const eras = smeltRecipesForUnit(def);
  // 默认配方 = **停止生产**（用户 2026-12-31 22:32 定）：刚造出来 / 没选过配方时停产，
  // 免得一放下去就莫名其妙把玩家的矿木头吞掉。
  const stop = eras.find((r) => r.id === RECIPE_STOP.id);
  const fallback = stop ?? eras[0]!;
  const chosen = (u.custom?.['cw:recipe'] as string | undefined) ?? RECIPE_STOP.id;
  return eras.find((r) => r.id === chosen) ?? fallback;
}

/** 给坩埚炉 / 土高炉选配方 */
export function setCrucibleRecipe(u: Unit, recipeId: string): void {
  u.custom = { ...(u.custom ?? {}), 'cw:recipe': recipeId };
}

/**
 * 每回合某项产物的总量：配方单次产出 × 投料次数（速度 n）× (1 + 产能 m%)，向上取整。
 *
 * settle（真正扣料）和「动作」页按钮上的说明共用这一个公式，免得两处漂移。
 */
export function smeltTurnOutput(perCraft: number, n: number, bonusPct: number): number {
  return Math.ceil(perCraft * n * (1 + bonusPct / 100));
}

/**
 * 每回合的扣料结算：对某位玩家的每个冶炼设施（坩埚炉 / 土高炉 / … / 真空熔炼炉），按所选配方的
 * **原始配方**投 `速度 n` 次：每次扣 `eat` 的全部原料、产 `make` 的全部产物；
 * 产出再乘 ⌈n × (1+m%)⌉。**原料不足就不产**（也不扣）。
 *
 * **电**：时代 7 起设施耗电，但「电够不够」由**装甲时代的电力系统**（`armor.energyReport` 的余量）
 * 在回合开始时判定，结果由本扩展的 `onPowerSettled` 钩子存进 `u.custom['cw:powered']`
 * （true = 本回合开工）；这里只读这个标记：没电 → 直接跳过（不产、不扣料）。
 * 纯数据结算（不读电力系统），所以测试里可以直接调 `settleCrucibles` 验配料。
 *
 * 挂在 `onIncomeSettled`（收入结算之后、回合开始之前）。
 */
export function settleCrucibles(s: GameState, player: PlayerId): number {
  const p = s.players[player];
  if (!p) return 0;
  let total = 0;
  for (const u of s.units) {
    if (u.owner !== player || u.hp <= 0) continue;
    const def = s.unitTypes[u.type];
    if (!isSmelter(def)) continue;
    const n = smeltSpeedOf(def);
    if (n <= 0) continue;
    // 时代 7 起设施吃电：电力系统本回合没给到电 → 停工
    if (smeltPowerOf(def) > 0 && (u.custom?.['cw:powered'] as boolean | undefined) !== true) continue;
    const recipe = crucibleRecipeOf(u, def);
    if (recipe.eat.length === 0 && recipe.make.length === 0) continue; // 停止生产
    // 2027-01-01 15:06：本局没注册的资源（没开对应扩展包）当它不存在——吃它就当不够、产它就产 0
    const exists = (id: string): boolean => id === GOLD || RESOURCES.some((r) => r.id === id);
    // 一次投料乘 n 次：看原料够不够
    const need = recipe.eat.map((e) => ({ id: e.resource, n: e.n * n }));
    if (need.some((e) => !exists(e.id) || resOf(p, e.id) < e.n)) continue; // 原料不足 → 不产、不扣
    for (const e of need) addRes(p, e.id, -e.n);
    // 每回合产出 = 配方产出 × 投料次数 n × (1 + m%)，向上取整
    const bonusPct = smeltBonusOf(def);
    for (const m of recipe.make) {
      if (!exists(m.resource)) continue; // 资源本局不存在 → 产 0
      const amt = smeltTurnOutput(m.n, n, bonusPct);
      if (amt <= 0) continue;
      addRes(p, m.resource, amt);
      if (m.resource === COPPER.id) total += amt;
    }
  }
  return total;
}
