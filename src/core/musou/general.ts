/**
 * 通用无双的进化表。每行依次是战术定位和可直接选择的下一阶。
 * 两个独立起点能共用一段路线，同一个起点内部不能合流。
 * `scripts/build-musou-chains.ts` 直接从规则导出总表，说明文字不参与连线。
 */
import { EXPANSIONS } from '../expansions.ts';
import { ORBITAL_TROOPER } from '../space/astronaut.ts';
import type { GameState, UnitTypeDef } from '../types.ts';
import type { EvolutionBranch } from './branches.ts';

const plan: Record<string, [role: string, ...choices: string[]]> = {
  // 本体步战与射击
  militia: ['步兵起点', 'spearman', 'longbow', 'swordsman'],
  ge: ['近战破甲', 'spearman', 'knight', 'med_pikeman'],
  spearman: ['长兵守线', 'halberdier', 'musketeer'],
  halberdier: ['重甲守线', 'rifleman', 'ind_flamethrower'],
  rifleman: ['远射破甲', 'commando', 'ct_infantry'],
  commando: ['潜行突击', 'cnt_mechinf', 'space_trooper'],
  ct_infantry: ['远射步兵'],
  cnt_mechinf: ['装甲步兵'],
  musketeer: ['火力压制', 'mg'],
  mg: ['三连射', 'hmg'],
  hmg: ['四连射'],
  archer: ['远程起点', 'longbow', 'crossbow', 'ranger', 'centaur'],
  longbow: ['远射牵制', 'mortar', 'gp_sharpshooter'],
  crossbow: ['破甲射击', 'musketeer', 'gp_culverin'],
  mortar: ['曲射轰击', 'musou_fieldgun', 'ind_trenchmortar'],
  musou_fieldgun: ['野战炮击', 'artillery', 'ct_howitzer'],
  artillery: ['远程溅射', 'cnt_mlrs'],
  cnt_mlrs: ['大范围轰击'],

  // 骑兵与装甲
  scout: ['机动起点', 'knight', 'crossbow', 'med_horsearcher', 'elite-cavalry', 'thief'],
  knight: ['骑兵突击', 'hussar', 'gp_cuirassier'],
  hussar: ['高速穿插', 'armoredcar'],
  armoredcar: ['机动连射', 'tank', 'ct_recon'],
  tank: ['重甲推进', 'ct_tank'],
  ct_tank: ['中型装甲', 'armor_anvil'],
  ct_recon: ['机动侦察', 'armor_hawk'],
  gp_cuirassier: ['装甲冲锋', 'ind_landship'],
  ind_landship: ['重装攻城', 'mod_heavytank'],
  mod_heavytank: ['重甲攻城', 'cnt_mbt'],
  cnt_mbt: ['穿甲攻城'],

  // 军备步兵
  anc_skirmisher: ['盾牌防御', 'anc_hoplite', 'med_manatarms'],
  anc_bronzesword: ['近战强攻', 'anc_legionary', 'med_doppelsoldner'],
  anc_axeman: ['近战破阵', 'med_doppelsoldner', 'med_manatarms'],
  anc_hoplite: ['盾墙防守', 'halberdier'],
  anc_legionary: ['指挥支援', 'gp_lineinfantry'],
  med_manatarms: ['盾墙推进', 'gp_lineinfantry'],
  med_doppelsoldner: ['近战猛攻', 'gp_grenadier', 'gp_cuirassier'],
  med_pikeman: ['长矛防线', 'gp_lineinfantry'],
  gp_lineinfantry: ['盾墙射击', 'ind_trenchraider'],
  gp_grenadier: ['投掷爆破', 'ind_flamethrower', 'ind_gas'],
  ind_flamethrower: ['近距溅射', 'mod_spg'],
  ind_gas: ['破甲溅射'],
  anc_slinger: ['快速投射', 'longbow', 'crossbow'],
  anc_javelineer: ['标枪近射', 'crossbow', 'med_horsearcher'],
  anc_nubian: ['潜行远射', 'longbow', 'med_horsearcher'],
  gp_sharpshooter: ['潜行射击', 'ind_trenchraider'],
  ind_trenchraider: ['潜行突袭', 'cnt_specops', 'cnt_uav'],
  mod_paratrooper: ['快速穿插', 'af_heli'],
  cnt_specops: ['潜行特战'],
  cnt_uav: ['空中侦察'],
  anc_chariot: ['战车突击', 'med_horsearcher', 'med_wagon'],
  med_horsearcher: ['骑射先攻', 'gp_dragoon', 'gp_rocket'],
  gp_dragoon: ['机动射击', 'mod_paratrooper'],
  med_wagon: ['车堡防御', 'ind_landship'],
  anc_elephant: ['重装冲击', 'gp_cuirassier', 'gp_siegecannon'],

  // 攻城与炮兵
  anc_ballista: ['直射攻坚', 'gp_culverin', 'gp_siegecannon'],
  anc_ram: ['攻城起点', 'med_siegetower', 'med_trebuchet'],
  med_siegetower: ['近距攻城', 'gp_siegecannon', 'mine-sweeper', 'combat-engineer'],
  med_trebuchet: ['远距攻城', 'mortar', 'gp_culverin'],
  gp_siegecannon: ['攻城溅射', 'ind_railwaygun', 'mod_spg'],
  ind_railwaygun: ['远程攻城'],
  ind_howitzer: ['阵地炮击', 'mod_flak', 'mod_atgun'],
  gp_culverin: ['直射破甲', 'ind_howitzer'],
  mod_atgun: ['先攻反甲', 'cnt_atgm'],
  mod_flak: ['连射防空', 'cnt_sam'],
  cnt_atgm: ['先攻破甲'],
  cnt_sam: ['远程防空'],
  mod_spg: ['机动轰击', 'cnt_sph'],
  cnt_sph: ['机动重炮'],
  gp_rocket: ['远程爆破', 'ind_railwaygun'],
  ind_trenchmortar: ['曲射支援', 'mod_heavy_mortar'],
  mod_heavy_mortar: ['重型曲射'],
  ct_howitzer: ['区域轰击', 'armor_forge'],
  'combat-engineer': ['战地布雷', 'minelayer-truck', 'ind_gas'],
  'mine-sweeper': ['排雷支援'],
  'minelayer-truck': ['机动布雷'],

  // 装甲、聚变与太空
  armor_anvil: ['履带主战', 'armor_tower'],
  armor_tower: ['大型重甲'],
  armor_hawk: ['悬浮侦察', 'armor_hunter'],
  armor_hunter: ['高速猎击'],
  armor_forge: ['步行支援', 'armor_swarm'],
  armor_swarm: ['空中支援'],
  armor_drone: ['蜂群侦察', 'armor_drone2', 'armor_hawk', 'armor_forge'],
  armor_drone2: ['重装蜂群'],
  astronaut: ['太空起点', 'space_trooper', 'space_engineer'],
  space_engineer: ['航天维修'],
  space_trooper: ['太空机动', 'orbital_trooper', 'musou_orbit_scout'],
  orbital_trooper: ['轨道连射', 'orbital_guard'],
  orbital_guard: ['空天突击'],
  musou_orbit_scout: ['潜行侦察'],

  // 水军与远洋
  boat: ['近海起点', 'tower_ship', 'gunboat', 'nv_galley', 'nv_dromon'],
  ferry: ['运兵起点', 'tower_ship', 'musou_ferry'],
  musou_ferry: ['护甲运兵', 'nv_carrack', 'nv_treasure_ship'],
  tower_ship: ['装甲水军', 'ironclad'],
  gunboat: ['快速炮击', 'nv_torpedo_boat', 'nv_submarine'],
  ironclad: ['重甲穿透', 'mod_destroyer'],
  anc_trireme: ['近海突击', 'med_cog', 'gunboat'],
  med_cog: ['帆船运兵', 'gp_shipofline', 'nv_carrack'],
  gp_shipofline: ['舷侧重炮', 'ironclad'],
  mod_destroyer: ['高速护航', 'cnt_destroyer'],
  cnt_destroyer: ['远海破甲'],
  nv_dromon: ['近海重炮', 'nv_galleon', 'nv_turtle_ship'],
  nv_galleon: ['远洋火力', 'nv_battlecruiser', 'nv_aviation_battleship'],
  nv_turtle_ship: ['重甲近战', 'nv_monitor'],
  nv_monitor: ['岸轰支援', 'nv_battleship'],
  nv_battleship: ['装甲岸轰'],
  nv_aviation_battleship: ['载机岸轰'],
  nv_battlecruiser: ['高速岸轰', 'nv_large_cruiser'],
  nv_large_cruiser: ['远射岸轰'],
  nv_galley: ['高速护航', 'nv_sailing_frigate'],
  nv_sailing_frigate: ['快速巡航', 'nv_frigate'],
  nv_frigate: ['连射护航', 'nv_cruiser', 'nv_light_cruiser', 'nv_heavy_cruiser'],
  nv_cruiser: ['装甲岸防'],
  nv_light_cruiser: ['高速巡逻', 'nv_lcs'],
  nv_heavy_cruiser: ['重炮护航', 'nv_aegis'],
  nv_lcs: ['高速制海'],
  nv_aegis: ['防空护航'],
  nv_fireship: ['快艇突袭', 'nv_torpedo_boat', 'nv_minelayer'],
  nv_torpedo_boat: ['高速破甲', 'nv_usv', 'nv_missile_boat'],
  nv_missile_boat: ['高速远射'],
  nv_usv: ['超高速突袭'],
  nv_submarine: ['水下伏击', 'nv_fleet_sub', 'nv_sub_tender'],
  nv_fleet_sub: ['远洋伏击', 'nv_ssk', 'nv_attack_sub'],
  nv_sub_tender: ['潜艇支援'],
  nv_ssk: ['低费潜航'],
  nv_attack_sub: ['远程潜袭'],
  nv_carrack: ['运兵投送', 'nv_transport', 'nv_landing_ship'],
  nv_landing_ship: ['登陆投送', 'nv_amphib'],
  nv_transport: ['大型运输', 'nv_light_carrier', 'nv_fleet_carrier'],
  nv_light_carrier: ['快速载机'],
  nv_fleet_carrier: ['重型载机', 'nv_carrier'],
  nv_amphib: ['两栖载机'],
  nv_carrier: ['舰队指挥'],
  nv_treasure_ship: ['船队支援', 'nv_minelayer'],
  nv_minesweeper: ['扫雷反潜', 'nv_frigate', 'nv_repair_ship'],
  nv_minelayer: ['布雷封锁', 'nv_repair_ship', 'nv_oiler'],
  nv_repair_ship: ['舰队维修'],
  nv_oiler: ['舰队补给'],

  // 空军
  af_balloon: ['空中观察', 'af_scout', 'af_biplane', 'af_transport'],
  af_scout: ['空中侦察', 'af_drone', 'af_ew'],
  af_drone: ['无人对地'],
  af_awacs: ['预警指挥'],
  af_ew: ['电子干扰'],
  af_biplane: ['空战起点', 'af_fighter', 'af_naval_plane', 'af_dive_bomber', 'af_sturmovik'],
  af_fighter: ['制空拦截', 'af_jet'],
  af_naval_plane: ['舰载反舰'],
  af_jet: ['高速制空', 'af_stealth'],
  af_stealth: ['隐身制空'],
  af_dive_bomber: ['俯冲反舰', 'af_heavy_bomber'],
  af_heavy_bomber: ['重型轰炸', 'af_strategic', 'af_attack_jet'],
  af_strategic: ['战略轰炸'],
  af_sturmovik: ['近距强击', 'af_heli'],
  af_heli: ['低空支援'],
  af_attack_jet: ['高速对地'],
  af_transport: ['空中投送', 'af_heavy_transport', 'af_awacs'],
  af_heavy_transport: ['重型空运'],

  // 王国、精灵与骑士
  swordsman: ['剑盾防线', 'berserker', 'rune-guardian', 'paladin'],
  berserker: ['狂暴连击', 'sword-saint'],
  'sword-saint': ['圣剑溅射'],
  'rune-guardian': ['修复护卫', 'royal-guard', 'royal-king'],
  'royal-guard': ['抵御溅射'],
  'royal-king': ['王命统御'],
  paladin: ['治疗护甲', 'holy-knight-lord', 'angel'],
  'holy-knight-lord': ['圣盾防线'],
  angel: ['飞行治疗'],
  'elite-cavalry': ['骑兵冲锋', 'cataphract', 'royal-cavalry', 'griffin-rider', 'cursed-knight'],
  cataphract: ['重装冲锋'],
  'royal-cavalry': ['王家突击', 'unicorn-knight'],
  'unicorn-knight': ['抗性冲锋'],
  'griffin-rider': ['空中近战', 'dragoon-rider'],
  'dragoon-rider': ['空中溅射'],
  thief: ['潜行窃金', 'assassin'],
  assassin: ['隐匿刺杀', 'assassin-master'],
  'assassin-master': ['击杀追击'],
  ranger: ['森林游击', 'elf-archer', 'druid'],
  'elf-archer': ['精灵狙击', 'elf-queen'],
  'elf-queen': ['森林远射'],
  centaur: ['机动牵制'],

  // 法师与祭司
  bard: ['团队支援', 'illusionist', 'mage'],
  illusionist: ['幻象干扰'],
  mage: ['法术溅射', 'elementalist', 'alchemist'],
  elementalist: ['元素召唤', 'archmage'],
  archmage: ['元素专精'],
  alchemist: ['灼烧溅射'],
  priest: ['驱散治疗', 'druid', 'paladin'],
  druid: ['森林法术'],
  'orc-shaman': ['部落治疗', 'witch', 'priest'],
  witch: ['削弱诅咒', 'curser', 'witch-doctor', 'necromancer', 'mage'],
  curser: ['恐惧控制'],
  'witch-doctor': ['治疗溅射'],
  necromancer: ['亡灵召唤', 'night-necromancer'],
  'night-necromancer': ['暗夜法术'],

  // 部落、矮人与巨人
  'goblin-grunt': ['部落新兵', 'goblin-trapper', 'orc-grunt', 'wolf-rider'],
  'goblin-spearthrower': ['林地投矛', 'goblin-trapper', 'goblin-kayak', 'spider-rider'],
  'goblin-trapper': ['陷阱封锁'],
  'goblin-kayak': ['水上游击', 'siren'],
  'spider-rider': ['跳跃突袭'],
  'orc-grunt': ['部落步战', 'berserker', 'minotaur', 'ogre', 'orc-chieftain'],
  'orc-chieftain': ['盾墙统领'],
  'wolf-rider': ['林地快攻', 'werewolf', 'troll'],
  werewolf: ['狂暴猎杀'],
  minotaur: ['集群冲锋'],
  troll: ['再生坚守', 'stone-giant'],
  ogre: ['吸血强攻', 'two-head-giant'],
  'two-head-giant': ['双击攻城'],
  'stone-giant': ['重甲巨人'],
  'dwarf-siegecart': ['矮人攻坚', 'dwarf-king', 'clockwork-golem'],
  'dwarf-king': ['护甲统领'],
  'clockwork-golem': ['机械盾墙', 'stone-giant'],

  // 亡灵、异兽与巨龙
  zombie: ['亡灵起点', 'skeleton', 'ghost'],
  skeleton: ['骸骨护卫', 'cursed-knight', 'necromancer'],
  ghost: ['穿行骚扰', 'vampire'],
  'cursed-knight': ['诅咒冲锋', 'bone-dragon'],
  vampire: ['飞行吸血'],
  'bone-dragon': ['空中攻城'],
  'poison-bat': ['夜行突击', 'harpy', 'gargoyle'],
  harpy: ['高速远袭', 'vampire', 'phoenix'],
  gargoyle: ['空中狂暴', 'bone-dragon'],
  slimelet: ['分裂幼体', 'slime'],
  slime: ['分裂成长', 'slime-giant', 'troll'],
  'slime-giant': ['高速膨胀', 'slime-boss'],
  'slime-boss': ['巨型压制'],
  'serpent-man': ['毒性近战', 'siren', 'hydra'],
  siren: ['水上控制'],
  hydra: ['再生攻城'],
  imp: ['幼魔突袭', 'hellhound', 'gargoyle'],
  hellhound: ['追击撕咬', 'werewolf', 'demon'],
  demon: ['飞行召唤', 'evil-dragon-king'],
  phoenix: ['浴火重生', 'angel', 'evil-dragon-king'],
  'dragon-egg': ['巨龙孵化', 'magic-dragon'],
  'magic-dragon': ['空中魔法', 'musou_wind_dragon', 'musou_guard_dragon', 'evil-dragon-king'],
  'evil-dragon-king': ['黑暗龙息'],
  musou_wind_dragon: ['高速连击'],
  musou_guard_dragon: ['重甲溅射'],

  // 修真与法宝
  'qi-cultivator': ['炼气择道', 'sword-cultivator', 'body-cultivator', 'blood-cultivator', 'soul-cultivator'],
  'sword-cultivator': ['剑道突击'],
  'body-cultivator': ['体魄守御'],
  'blood-cultivator': ['魔道修行'],
  'soul-cultivator': ['魂道修行'],
  'cultivation-artifact-wood': ['御剑远攻', 'cultivation-artifact-water', 'cultivation-artifact-fire'],
  'cultivation-artifact-stone': ['法印守护', 'cultivation-artifact-water', 'cultivation-artifact-fire'],
  'cultivation-artifact-water': ['寒冰控制'],
  'cultivation-artifact-fire': ['火焰破甲'],

  // 黑暗动乱
  'bronze-guard': ['古卫起点', 'shadow-guard', 'horn-guard', 'soul-hooker', 'blood-medic'],
  'shadow-guard': ['飞行连击'],
  'horn-guard': ['远程削弱'],
  'soul-hooker': ['潜行牵引'],
  'blood-medic': ['血脉治疗', 'descendant', 'blood-core'],
  kindred: ['眷属转化', 'descendant', 'blood-core'],
  descendant: ['血脉召唤', 'offspring'],
  offspring: ['空中统御'],
  'blood-core': ['血肉生长'],
  'blood-pool': ['淤血侵染', 'flesh', 'bone-skeleton'],
  flesh: ['血肉汲取', 'blood-core'],
  'bone-skeleton': ['骸骨寄生', 'bone-corpse', 'shade'],
  'bone-corpse': ['尸骸复生', 'bone-unnamed'],
  'bone-unnamed': ['骸骨异化'],
  'shadow-beast': ['侵蚀暗影', 'shade', 'unnamable'],
  shade: ['飞行侵蚀', 'shadow-lord'],
  'shadow-lord': ['暗影召唤'],
  unnamable: ['诡异潜行'],
};

const nodes = new Map<string, EvolutionBranch>();
for (const [type, [role]] of Object.entries(plan)) nodes.set(type, { type, role, children: [] });
const starts = new Set(nodes.keys());
for (const [type, [, ...choices]] of Object.entries(plan)) {
  for (const to of choices) {
    const child = nodes.get(to);
    if (!child) throw new Error(`通用进化树缺少兵种 ${to}`);
    nodes.get(type)!.children.push(child);
    starts.delete(to);
  }
}

/** 全部扩展可用时的完整起点。关卡也可以直接从任意中间节点开局。 */
export const GENERAL_STARTS = [...starts];

export function generalBranch(type: string): EvolutionBranch | undefined {
  return nodes.get(type);
}

/**
 * 区分「本局没开后续扩展」与「作者禁用了中间一阶」。
 * 前者在当前包自然封顶，后者整支隐藏，不能靠禁兵提前刷出满级增援。
 * 建局已经剔除了前置不全、互斥的包。关卡自带的同名兵种按实际表优先。
 */
const packs = new Map<string, string[]>();
for (const pack of EXPANSIONS) {
  for (const unit of pack.units ?? []) {
    if (nodes.has(unit.id)) packs.set(unit.id, unit.requiresPack ? [pack.id, unit.requiresPack] : [pack.id]);
  }
}

export function generalPeak(state: GameState, node: EvolutionBranch): boolean {
  return node.children.every(({ type }) => {
    if (state.unitTypes[type]) return false;
    return packs.get(type)?.some((id) => !state.config.expansionIds.includes(id)) ?? false;
  });
}

/** 只登记到通用无双本局的兵种表，不进入生产池，也不覆盖作者自定义兵种。 */
export function addGeneralSpecialists(units: Record<string, UnitTypeDef>): void {
  if (units.mortar) {
    units.musou_fieldgun ??= {
      id: 'musou_fieldgun', name: '野战炮', artId: 'mortar', short: '野', category: 'combat', era: 4,
      summonedOnly: true, cost: 230, move: 2, atk: 39, armor: 4, maxHp: 42, range: 5, vision: 4,
      splash: 1, abilities: ['siege-master'],
    };
  }
  if (units.ferry) {
    units.musou_ferry ??= {
      id: 'musou_ferry', name: '护航渡船', artId: 'ferry', short: '渡', category: 'combat', era: 2,
      summonedOnly: true, domain: 'water', carry: { hold: { max: 3 } },
      abilities: ['carry-hold'],
      cost: 105, move: 4, atk: 9, armor: 5, maxHp: 47, range: 2, vision: 4,
    };
  }
  // 侦察与空降是兄弟分支。禁掉空降师不能顺带禁掉侦察队。
  if (units.space_trooper) {
    units.musou_orbit_scout ??= {
      ...ORBITAL_TROOPER, id: 'musou_orbit_scout', name: '轨道侦察队', short: '轨侦', artId: ORBITAL_TROOPER.id,
      summonedOnly: true, cost: 510, move: 7, atk: 55, burst: 2, armor: 8, maxHp: 115, range: 5, vision: 9,
      abilities: ['spacesuit', 'void-walk', 'stealth'],
    };
  }
  const dragon = units['magic-dragon'];
  if (dragon) {
    // 奇想单开也有两条同代路线。信息化开启后再加能孵卵的邪龙王。
    units.musou_wind_dragon ??= {
      ...dragon, id: 'musou_wind_dragon', name: '疾风魔龙', short: '风', artId: dragon.id,
      summonedOnly: true, cost: 550, move: 7, atk: 26, armor: 8, maxHp: 152, range: 3, burst: 2,
    };
    units.musou_guard_dragon ??= {
      ...dragon, id: 'musou_guard_dragon', name: '岩甲魔龙', short: '岩', artId: dragon.id,
      summonedOnly: true, cost: 610, move: 3, atk: 42, armor: 17, maxHp: 215, range: 3, splash: 1,
    };
  }
}
