/**
 * 「城郭与物料」——新资源表（2026-12-31 立；2027-01-01 E5 联动资源并表）。
 *
 * 四类资源：
 *   1. **每代主/次资源**（8 代 × 2 = 16 个）：写进配方，会被直接消耗（`Expansion.resources` 注册）；
 *   2. **中间产物**（不直接消耗，只在线里流转）：矿石、铝、钨、钨钢、碳纤维、石英砂、铀矿、碳纳米管……C 步（生产线）用；
 *   3. **联动资源**（挂在 ERA_RESOURCES 之外，靠 `requiresPack` 启用）：
 *      · 太空时代（space-age）：钛合金（主）/ 光学器件（次）+ 中间产物粗钛、钛（2027-01-01 15:02）；
 *      · 奇想（fantasy）：元素水晶（主）/ 符文石（次）（2027-01-01 16:03，era 3 起换）；
 *      · 修真（cultivation）：玄铁（主）/ 灵草（次）（2027-01-01 16:28，era 3 起换）。
 *
 * 资源 id 用 `cw-` 前缀，避免和别的扩展（灵石）撞。
 * （2027-01-01 F 步：旧粮/材「food / material」已从核心资源表删掉。）
 */

import type { ResourceDef } from '../resources.ts';

/** 每个时代的两个新资源：主 + 次 */
export interface EraResources {
  /** 主要资源（本代 + 往前累加的那一份） */
  primary: ResourceDef;
  /** 次要资源（只看当代） */
  secondary: ResourceDef;
}

const def = (
  id: string,
  name: string,
  short: string,
  color: string,
  summary: string,
  requiresPack?: string,
): ResourceDef => ({
  id,
  name,
  short,
  color,
  summary,
  ...(requiresPack ? { requiresPack } : {}),
});

/** 任一包开就启用（情报化 / 太空任一，2027-01-01 15:06 用户定） */
const anyDef = (
  id: string,
  name: string,
  short: string,
  color: string,
  summary: string,
  requiresAny: string[],
): ResourceDef => ({ id, name, short, color, summary, requiresAny });

/* ── 8 个时代（2026-12-31 19:54 用户改过一版；名字仍可再改） ── */

export const COPPER = def('cw-copper', '铜', '铜', '#b87333', '青铜时代的主要资源：铜矿炼出的铜，是所有铜器的底料。');
export const WOOD = def('cw-wood', '木头', '木', '#8b6f47', '青铜时代的次要资源：砍伐来的木料。');

export const IRON = def('cw-iron', '铁', '铁', '#6b7280', '铁器时代的主要资源：铁矿石炼出的铁。');
export const COAL = def('cw-coal', '煤', '煤', '#3f3f46', '铁器时代的次要资源：炼铁烧的煤。');

export const LEAD = def('cw-lead', '铅', '铅', '#8a8f98', '火器时代的主要资源：弹丸与枪管的料。');
export const CARBON = def('cw-carbon', '碳', '炭', '#2c2c30', '火器时代的次要资源：把煤或木头烧成的碳。');

export const STEEL = def('cw-steel', '钢', '钢', '#9aa4b0', '蒸汽时代的主要资源：铁进一步炼成的钢。');
export const RUBBER = def('cw-rubber', '橡胶', '胶', '#3b4a3a', '蒸汽时代的次要资源：密封与轮胎用的橡胶。');

export const ALUMINUM_ALLOY = def('cw-aluminum-alloy', '轻质框架', '架', '#c6cdd4', '机械化时代的主要资源：用钢、铜、铝和塑料拼成的轻质框架（原「铝合金」改名，2026-12-31 用户定）。');
export const URANIUM_ORE = def('cw-uranium-ore', '铀矿', '铀矿', '#5d8a52', '中间产物：矿石经选矿浓集得到的铀矿，进一步提纯成铀。', 'armor-era7');
export const PLASTIC = def('cw-plastic', '塑料', '塑', '#7a6b9e', '机械化时代的次要资源：注塑与绝缘用的塑料。');

export const SILICON = def('cw-silicon', '硅', '硅', '#7c8a99', '信息化时代的主要资源：芯片的底料。', 'pack-contemporary');
export const RARE_EARTH = def('cw-rare-earth', '稀土', '稀', '#8c6f3f', '信息化时代的次要资源：磁材与荧光粉用的稀土。', 'pack-contemporary');

export const MODULAR_PART = def('cw-modular-part', '模块化构件', '构', '#8b9bb0', '装甲时代的主要资源：轻质框架、碳纤维、钨钢和铅拼成的标准模块（2027-01-01 用户定，原「钨钢」改为主材料）。', 'armor-era7');
export const URANIUM = def('cw-uranium', '铀', '铀', '#8bd17c', '装甲时代的次要资源：核能用的铀。', 'armor-era7');

export const SUPERCONDUCTING_ALLOY = def('cw-superconducting-alloy', '超导合金', '超', '#7fd0e8', '聚变时代的主要资源：超导材料做的合金。', 'armor-era8');
export const LITHIUM = def('cw-lithium', '锂', '锂', '#9fd7e8', '聚变时代的次要资源：电池与储能用的锂。', 'armor-era8');

/** 时代 1..8 的两个资源（下标 0 = 时代 1） */
export const ERA_RESOURCES: readonly EraResources[] = [
  { primary: COPPER, secondary: WOOD },
  { primary: IRON, secondary: COAL },
  { primary: LEAD, secondary: CARBON },
  { primary: STEEL, secondary: RUBBER },
  { primary: ALUMINUM_ALLOY, secondary: PLASTIC },
  { primary: SILICON, secondary: RARE_EARTH },
  { primary: MODULAR_PART, secondary: URANIUM },
  { primary: SUPERCONDUCTING_ALLOY, secondary: LITHIUM },
];

/* ── 中间产物（2026-12-31 19:54）：**不写进配方、不会被直接消耗**，只在线里流转（C 步用） ── */

export const METAL_ORE = def('cw-metal-ore', '矿石', '矿', '#7d6b5a', '中间产物：从矿脉挖出的矿石，炼成各种金属。');
export const CARBON_NANOTUBE = def('cw-carbon-nanotube', '碳纳米管', '碳管', '#3d4a57', '中间产物：碳和石油炼成的碳纳米管，用来做超导合金。', 'armor-era8');
export const RARE_EARTH_ORE = anyDef('cw-rare-earth-ore', '粗稀土', '粗稀', '#9c8358', '中间产物：含稀土的矿石（粗稀土），进一步提炼成稀土。', ['pack-contemporary', 'space-age']);
export const OIL = def('cw-oil', '石油', '油', '#14181c', '中间产物：原油，可炼成燃料与塑料。');
export const ALUMINUM = def('cw-aluminum', '铝', '铝', '#c6cdd4', '中间产物：从矿石里炼出的铝，进一步做成铝合金。');
export const TUNGSTEN = def('cw-tungsten', '钨', '钨', '#5f6b75', '中间产物：矿石炼出的钨，进一步做成钨钢。', 'armor-era7');
export const TUNGSTEN_STEEL = def('cw-tungsten-steel', '钨钢', '钨钢', '#6e7b86', '中间产物：钨和钢炼成的硬钢，用来拼模块化构件（2027-01-01 起不再是装甲时代主资源）。', 'armor-era7');
export const CARBON_FIBER = def('cw-carbon-fiber', '碳纤维', '碳纤', '#4a5560', '中间产物：碳和稀土做成的碳纤维，用来拼模块化构件。', 'armor-era7');
export const BAUXITE = def('cw-bauxite', '铝土矿', '铝土', '#b0836a', '中间产物：铝土离心得到的铝土矿，电解成铝。');
export const QUARTZ_SAND = anyDef('cw-quartz-sand', '石英砂', '石砂', '#d8cfa8', '中间产物：矿石分选得到的石英砂，炼成硅。', ['pack-contemporary', 'space-age']);

/* ── 太空时代（2027-01-01 15:02 / 15:06）：主材料钛合金、次材料光学器件 ── */

export const TITANIUM_ALLOY = def('cw-titanium-alloy', '钛合金', '钛合', '#8fb6c9', '太空时代的主要资源：钛和钢炼成的合金，太空时代的单位与设施都吃它。', 'space-age');
export const OPTICAL_DEVICE = def('cw-optical-device', '光学器件', '光', '#7ec8a0', '太空时代的次要资源：石英砂、石油和铜制成的光学器件。', 'space-age');
/** 中间产物：粗钛（粗钛提取）→ 钛（冶炼钛）→ 钛合金 */
export const CRUDE_TITANIUM = def('cw-crude-titanium', '粗钛', '粗钛', '#9aa8b4', '中间产物：矿石和石油提得出的粗钛，冶炼成钛；钛采矿站也直接产它。', 'space-age');
export const TITANIUM = def('cw-titanium', '钛', '钛', '#b9c6d2', '中间产物：粗钛炼成的钛，再和钢炼成钛合金。', 'space-age');

/** 太空时代的两个资源（主 / 次，挂在 ERA_RESOURCES 之外——靠「太空包开了」启用） */
export const SPACE_ERA_RESOURCES: readonly ResourceDef[] = [TITANIUM_ALLOY, OPTICAL_DEVICE];

/* ── 奇想（2027-01-01 16:03）：主材料元素水晶、次材料符文石（era 3 起换） ── */

export const ELEMENT_CRYSTAL = def('cw-element-crystal', '元素水晶', '素晶', '#7f7fd0', '奇想的主要资源：木头、煤、矿石等自然元素炼成的元素水晶，奇想时代 3 起的单位都吃它。', 'fantasy');
export const RUNE_STONE = def('cw-rune-stone', '符文石', '符', '#c98f3f', '奇想的次要资源：元素水晶和矿石刻成的符文石。', 'fantasy');

/** 奇想的两个资源（主 / 次，挂在 ERA_RESOURCES 之外——靠「奇想包开了」启用） */
export const FANTASY_ERA_RESOURCES: readonly ResourceDef[] = [ELEMENT_CRYSTAL, RUNE_STONE];

/* ── 修真（2027-01-01 16:28）：主材料玄铁、次材料灵草（era 3 起换） ── */

export const DARK_IRON = def('cw-dark-iron', '玄铁', '玄铁', '#4a4f63', '修真联动的主资源：铁或钢掺灵石炼成的玄铁，修真时代 3 起的单位都吃它。', 'cultivation');
export const SPIRIT_HERB = def('cw-spirit-herb', '灵草', '灵草', '#5fa97a', '修真联动的次要资源：木头掺灵石种出的灵草。', 'cultivation');

/** 修真的两个资源（主 / 次，挂在 ERA_RESOURCES 之外——靠「修真包开了」启用） */
export const CULTIVATION_ERA_RESOURCES: readonly ResourceDef[] = [DARK_IRON, SPIRIT_HERB];

/** 全部主/次资源（注册用）——含太空时代那两个 */
export const ALL_ERA_RESOURCES: readonly ResourceDef[] = [
  ...ERA_RESOURCES.flatMap((e) => [e.primary, e.secondary]),
  ...SPACE_ERA_RESOURCES,
  ...FANTASY_ERA_RESOURCES,
  ...CULTIVATION_ERA_RESOURCES,
];

/** 中间产物清单（不进配方、不注册成消耗资源——等 C 步生产线接上） */
export const INTERMEDIATE_RESOURCES: readonly ResourceDef[] = [
  METAL_ORE,
  RARE_EARTH_ORE,
  OIL,
  ALUMINUM,
  TUNGSTEN,
  TUNGSTEN_STEEL,
  CARBON_FIBER,
  CARBON_NANOTUBE,
  URANIUM_ORE,
  BAUXITE,
  QUARTZ_SAND,
  CRUDE_TITANIUM,
  TITANIUM,
];

/** 某个时代（1..8，越界取边缘）的主资源 / 次资源 */
export function eraResourceOf(era: number): EraResources {
  const i = Math.max(0, Math.min(ERA_RESOURCES.length - 1, Math.round(era) - 1));
  return ERA_RESOURCES[i]!;
}
