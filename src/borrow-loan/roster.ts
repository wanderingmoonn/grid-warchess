/**
 * 「借兵还将」兵种总表、招牌特性目录、开局流派、肉鸽招募池与营火遗物。
 *
 * 所有兵种基础数值均实时读取自引擎 `UNIT_TYPES` + `EXPANSIONS`，不抄静态副本，
 * 避免与本体平衡调整脱节。
 */
import { UNIT_TYPES } from '../core/config.ts';
import { EXPANSIONS } from '../core/expansions.ts';
import type { UnitTypeDef } from '../core/types.ts';
import type {
  BorrowedTraitDef,
  BorrowedTraitId,
  CampRelicDef,
  FactionPreset,
  RelicId,
  StageDef,
  StatKey,
} from './types.ts';

/** 引擎全兵种表（核心 + 全部扩展） */
const ALL_UNIT_MAP = new Map<string, UnitTypeDef>();
for (const u of Object.values(UNIT_TYPES)) ALL_UNIT_MAP.set(u.id, u);
for (const exp of EXPANSIONS) {
  for (const u of exp.units ?? []) {
    if (!ALL_UNIT_MAP.has(u.id)) ALL_UNIT_MAP.set(u.id, u);
  }
}

export function baseUnitDef(typeId: string): UnitTypeDef {
  const def = ALL_UNIT_MAP.get(typeId);
  if (!def) throw new Error(`[借兵还将] 未知兵种 ID: ${typeId}`);
  return def;
}

export function hasBaseUnitDef(typeId: string): boolean {
  return ALL_UNIT_MAP.has(typeId);
}

/** 25 条可跨兵种互借、且在核心战斗引擎 100% 原生生效的招牌特性 */
export const TRAIT_CATALOG: Record<BorrowedTraitId, BorrowedTraitDef> = {
  split: {
    id: 'split',
    name: '裂殖',
    prefix: '裂殖',
    desc: '首次阵亡时分裂为 2 名 55% 血 / 60% 攻的迷你分身（战后消散、不可再裂殖）。',
    tone: 'mythic',
    engineAbilityId: 'split',
  },
  rebirth: {
    id: 'rebirth',
    name: '余烬重生',
    prefix: '余烬',
    desc: '首次阵亡时原地留下一枚蛋，下回合选格以 50% 生命重返战场。',
    tone: 'mythic',
    engineAbilityId: 'rebirth',
  },
  charge: {
    id: 'charge',
    name: '冲锋',
    prefix: '冲锋',
    desc: '本回合移动后再攻击，伤害额外 +5。',
    tone: 'offense',
    engineAbilityId: 'charge',
  },
  'double-shot': {
    id: 'double-shot',
    name: '连射',
    prefix: '连射',
    desc: '每回合可攻击 2 次，可集中集火或分别打击两名敌人。',
    tone: 'offense',
    grantBurst: 2,
  },
  'armor-pierce': {
    id: 'armor-pierce',
    name: '破甲',
    prefix: '破甲',
    desc: '攻击时无视目标一半护甲，专克重甲精英。',
    tone: 'offense',
    engineAbilityId: 'armor-pierce',
  },
  'shield-wall': {
    id: 'shield-wall',
    name: '盾墙',
    prefix: '重盾',
    desc: '与友军相邻列阵时防御更稳固，大幅降低战损。',
    tone: 'defense',
    engineAbilityId: 'shield-wall',
  },
  lifesteal: {
    id: 'lifesteal',
    name: '吸血',
    prefix: '嗜血',
    desc: '造成伤害时回复自身生命，越打越能扛。',
    tone: 'defense',
    engineAbilityId: 'lifesteal',
  },
  regenerate: {
    id: 'regenerate',
    name: '再生',
    prefix: '再生',
    desc: '每回合开始自动恢复生命，持续作战能力极强。',
    tone: 'defense',
    engineAbilityId: 'regenerate',
  },
  'kill-rush': {
    id: 'kill-rush',
    name: '收割',
    prefix: '收割',
    desc: '亲手击杀敌人后立即恢复本回合移动力，可追击或撤退。',
    tone: 'mobility',
    engineAbilityId: 'kill-rush',
  },
  'first-strike': {
    id: 'first-strike',
    name: '先手',
    prefix: '先手',
    desc: '交锋时率先出击，抢先压血甚至直接斩杀敌方反击。',
    tone: 'offense',
    engineAbilityId: 'first-strike',
  },
  berserk: {
    id: 'berserk',
    name: '狂暴',
    prefix: '狂怒',
    desc: '生命越低攻击越高，残血反杀爆发惊人。',
    tone: 'offense',
    engineAbilityId: 'berserk',
  },
  'burn-hit': {
    id: 'burn-hit',
    name: '燃焰',
    prefix: '炽焰',
    desc: '命中目标后附加持续灼烧伤害。',
    tone: 'offense',
    engineAbilityId: 'burn-hit',
  },
  'poison-hit': {
    id: 'poison-hit',
    name: '淬毒',
    prefix: '淬毒',
    desc: '命中目标后附加毒素，每回合持续扣血。',
    tone: 'offense',
    engineAbilityId: 'poison-hit',
  },
  'slow-hit': {
    id: 'slow-hit',
    name: '霜缚',
    prefix: '霜缚',
    desc: '命中后冻结削减敌人移动力，风筝控场利器。',
    tone: 'support',
    engineAbilityId: 'slow-hit',
  },
  'aura-armor': {
    id: 'aura-armor',
    name: '守护光环',
    prefix: '圣盾',
    desc: '为半径 2 内友军提供额外护甲光环。',
    tone: 'support',
    engineAbilityId: 'aura-armor',
  },
  'heal-aura': {
    id: 'heal-aura',
    name: '治疗光环',
    prefix: '愈光',
    desc: '每回合自动治疗周围友军，边打边奶。',
    tone: 'support',
    engineAbilityId: 'heal-aura',
  },
  'aura-speed': {
    id: 'aura-speed',
    name: '疾行光环',
    prefix: '疾风',
    desc: '为相邻友军提供 +1 移动力，全队提速。',
    tone: 'support',
    engineAbilityId: 'aura-speed',
  },
  'aura-command': {
    id: 'aura-command',
    name: '指挥光环',
    prefix: '统御',
    desc: '鼓舞周围友军提升攻击力。',
    tone: 'support',
    engineAbilityId: 'aura-command',
  },
  leap: {
    id: 'leap',
    name: '跳跃',
    prefix: '飞跃',
    desc: '无视地形阻滞，水面、森林与丘陵均只耗 1 步。',
    tone: 'mobility',
    engineAbilityId: 'leap',
  },
  'fly-over': {
    id: 'fly-over',
    name: '飞行',
    prefix: '翼行',
    desc: '升入空中层越障突袭，大多数纯近战地面兵无法触及。',
    tone: 'mythic',
    engineAbilityId: 'fly-over',
  },
  vanish: {
    id: 'vanish',
    name: '隐匿',
    prefix: '幽影',
    desc: '攻击或移动后隐匿行迹，不易被敌军远程集火。',
    tone: 'mobility',
    engineAbilityId: 'vanish',
  },
  'elf-shot': {
    id: 'elf-shot',
    name: '穿隙',
    prefix: '穿隙',
    desc: '远程精准穿透掩体与防线，压制后排。',
    tone: 'offense',
    engineAbilityId: 'elf-shot',
  },
  knockback: {
    id: 'knockback',
    name: '击退',
    prefix: '狂风',
    desc: '攻击将目标击退一格，打散敌方阵型与桥头卡位。',
    tone: 'support',
    engineAbilityId: 'knockback',
  },
  kite: {
    id: 'kite',
    name: '游骑',
    prefix: '游射',
    desc: '机动拉扯能力出众，适合边退边打消耗敌军。',
    tone: 'mobility',
    engineAbilityId: 'kite',
  },
  'stone-skin': {
    id: 'stone-skin',
    name: '石化',
    prefix: '岩甲',
    desc: '硬质护肤大幅减免正面爆发伤害。',
    tone: 'defense',
    engineAbilityId: 'stone-skin',
  },
};

export const STAT_LABELS: Record<StatKey, string> = {
  atk: '攻击',
  armor: '护甲',
  hp: '生命',
  move: '移动',
  range: '射程',
};

/** 兵种自带的「可借出招牌特性」映射（对应草案：骑士出冲锋、弩兵出连射、史莱姆出裂殖、不死鸟出重生等） */
export const UNIT_SIGNATURE_TRAIT: Record<string, BorrowedTraitId> = {
  // 经典人族与核心兵种
  knight: 'charge',
  'elite-cavalry': 'charge',
  'royal-cavalry': 'charge',
  cataphract: 'charge',
  'unicorn-knight': 'charge',
  minotaur: 'charge',
  crossbow: 'double-shot',
  archer: 'double-shot',
  berserker: 'double-shot',
  swordsman: 'shield-wall',
  tank: 'shield-wall',
  'royal-guard': 'shield-wall',
  'clockwork-golem': 'shield-wall',
  musketeer: 'armor-pierce',
  rifleman: 'armor-pierce',
  ge: 'armor-pierce',
  mod_atgun: 'armor-pierce',
  commando: 'vanish',
  mortar: 'burn-hit',
  artillery: 'burn-hit',
  militia: 'shield-wall',
  // 奇想与神话供体
  slime: 'split',
  phoenix: 'rebirth',
  paladin: 'aura-armor',
  assassin: 'vanish',
  'assassin-master': 'kill-rush',
  'elf-archer': 'elf-shot',
  ranger: 'elf-shot',
  treant: 'regenerate',
  hydra: 'regenerate',
  troll: 'stone-skin',
  vampire: 'lifesteal',
  ogre: 'lifesteal',
  werewolf: 'berserk',
  'spider-rider': 'leap',
  centaur: 'kite',
  priest: 'heal-aura',
  bard: 'aura-speed',
  alchemist: 'burn-hit',
  'fire-elemental': 'burn-hit',
  'water-elemental': 'slow-hit',
  'air-elemental': 'knockback',
  'serpent-man': 'poison-hit',
  'griffin-rider': 'fly-over',
  'dragoon-rider': 'fly-over',
  ghost: 'vanish',
  hellhound: 'first-strike',
  'wolf-rider': 'leap',
  // 时代军备供体
  med_horsearcher: 'first-strike',
  anc_legionary: 'aura-command',
  anc_elephant: 'charge',
  anc_hoplite: 'shield-wall',
  med_doppelsoldner: 'berserk',
  gp_cuirassier: 'charge',
  gp_dragoon: 'kite',
  gp_sharpshooter: 'elf-shot',
  ind_trenchraider: 'first-strike',
  ind_flamethrower: 'burn-hit',
  mod_paratrooper: 'leap',
  mod_heavytank: 'shield-wall',
};

/** 获取某个基础兵种能教给借来单位的招牌特性 */
export function signatureTraitOf(typeId: string): BorrowedTraitId | null {
  const direct = UNIT_SIGNATURE_TRAIT[typeId];
  if (direct) return direct;
  const def = ALL_UNIT_MAP.get(typeId);
  if (!def) return null;
  if ((def.burst ?? 1) >= 2) return 'double-shot';
  for (const ab of def.abilities ?? []) {
    if (ab in TRAIT_CATALOG) return ab as BorrowedTraitId;
  }
  return null;
}

/** 4 套开局初始流派（A/B 两队各自挑选，默选「圣殿人族 × 奇想魔灵」；四家各含 1 名时代 3 供体核心） */
export const FACTION_PRESETS: FactionPreset[] = [
  {
    id: 'human-vanguard',
    name: '圣殿人族',
    tagline: '冲锋骑士 + 连射弩手 + 圣盾圣骑士',
    accent: '#9d4227',
    starterUnits: ['knight', 'crossbow', 'paladin'],
    highlight: '出借强项：冲锋 / 连射 / 守护光环 · 7 甲 58 血圣骑供体',
  },
  {
    id: 'fantasy-myths',
    name: '奇想魔灵',
    tagline: '裂殖史莱姆 + 穿隙精灵弓手 + 幽影刺客',
    accent: '#1f6270',
    starterUnits: ['slime', 'elf-archer', 'assassin'],
    highlight: '出借强项：裂殖 / 穿隙 / 隐匿 · 50 高血、5 长射与 4 高移供体',
  },
  {
    id: 'wild-pack',
    name: '荒野异兽',
    tagline: '再生树人 + 淬毒蛇人 + 游射半人马',
    accent: '#2c6b45',
    starterUnits: ['treant', 'serpent-man', 'centaur'],
    highlight: '出借强项：再生 / 淬毒 / 游骑 · 70 血与 8 甲顶级供体',
  },
  {
    id: 'iron-legion',
    name: '铁血军备',
    tagline: '先手骑射手 + 统御军团兵 + 破甲火枪兵',
    accent: '#5b4b7a',
    starterUnits: ['med_horsearcher', 'anc_legionary', 'musketeer'],
    highlight: '出借强项：先手 / 指挥光环 / 破甲 · 5 移与 4 射程供体',
  },
];

/** 按战局阶段分层的肉鸽招募池（兼具即战力与极端高数值/稀有特性供体） */
export const RECRUIT_POOLS: Record<1 | 2 | 3, string[]> = {
  // 第 1 战后：Era 2~3 核心供体与实用兵种
  1: [
    'slime',
    'knight',
    'crossbow',
    'swordsman',
    'berserker',
    'paladin',
    'elf-archer',
    'treant',
    'assassin',
    'serpent-man',
    'priest',
    'bard',
    'med_horsearcher',
    'anc_legionary',
    'anc_elephant',
    'spider-rider',
    'centaur',
    'fire-elemental',
    'water-elemental',
  ],
  // 第 2~3 战后：Era 3~4 顶级教官与神话强兵
  2: [
    'phoenix',
    'vampire',
    'hydra',
    'werewolf',
    'royal-guard',
    'griffin-rider',
    'dragoon-rider',
    'rifleman',
    'ogre',
    'troll',
    'clockwork-golem',
    'air-elemental',
    'alchemist',
    'gp_cuirassier',
    'gp_dragoon',
    'gp_sharpshooter',
    'med_doppelsoldner',
    'paladin',
    'elf-archer',
    'berserker',
  ],
  // 第 4~5 战后（终局首领前）：Era 4~5 王牌战神与终极供体
  3: [
    'phoenix',
    'assassin-master',
    'tank',
    'commando',
    'unicorn-knight',
    'royal-cavalry',
    'hydra',
    'mod_atgun',
    'mod_paratrooper',
    'mod_heavytank',
    'ind_trenchraider',
    'ind_flamethrower',
    'artillery',
    'vampire',
    'royal-guard',
    'dragoon-rider',
  ],
};

/** 8 件共享营火遗物：放大「借特性」「借高数值」「肉鸽成长」三条主轴 */
export const RELIC_CATALOG: Record<RelicId, CampRelicDef> = {
  'bond-resonance': {
    id: 'bond-resonance',
    name: '同袍虎符',
    desc: '本战处于「借兵」状态的单位，战中额外获得 +4 攻击、+1 移动与 +10 生命。',
    tag: '借兵增幅',
  },
  'forge-multiplier': {
    id: 'forge-multiplier',
    name: '百炼淬魂炉',
    desc: '还将结算时，「高数值借壳」继承比例额外 +25%，且必多检定 1 条候选属性。',
    tag: '高值借壳',
  },
  'twin-echo': {
    id: 'twin-echo',
    name: '双剑合璧印',
    desc: '当甲、乙双方同时互借出兵时，双方还兵直接按「大成功」结算（无视击杀门槛）。',
    tag: '互借保底',
  },
  'mentor-seal': {
    id: 'mentor-seal',
    name: '教官授业印',
    desc: '每场胜利后全员额外获得 +2 经验，加速晋升老兵与传奇阶级。',
    tag: '老兵成长',
  },
  'field-medic': {
    id: 'field-medic',
    name: '战地医官帐',
    desc: '每次回营全员额外回复 +30% 生命，且营火医疗免费。',
    tag: '续航保障',
  },
  'war-chest': {
    id: 'war-chest',
    name: '行军辎重箱',
    desc: '每场战斗胜利后额外获得 +90 共享军费，方便招募与营火锻造。',
    tag: '经济引擎',
  },
  'banner-slot': {
    id: 'banner-slot',
    name: '扩编帅旗',
    desc: '甲、乙两队出战上限立即各 +1（5 → 6 人），可容纳更多供体教官。',
    tag: '编制扩容',
  },
  'vanguard-boots': {
    id: 'vanguard-boots',
    name: '疾行战靴',
    desc: '全军基础移动力 <= 2 的单位获得 +1 移动，重装与树人不再掉队。',
    tag: '全军机动',
  },
};

export const ALL_RELIC_IDS = Object.keys(RELIC_CATALOG) as RelicId[];

export function buildStagePlan(): StageDef[] {
  return [
    {
      index: 1,
      kind: 'skirmish',
      title: '第一战 · 林间破冰',
      subtitle: '两队初阵配合，战后三选一扩军并在营火开启首次借兵',
      mapStyle: 'pass',
      hasCampAfter: true,
    },
    {
      index: 2,
      kind: 'exchange',
      title: '第二战 · 双桥易帅',
      subtitle: '带着首次借来的兵争夺渡口，拿到助攻或击杀即可带走招牌特性与高维数值',
      mapStyle: 'twin-bridge',
      hasCampAfter: true,
    },
    {
      index: 3,
      kind: 'vanguard',
      title: '第三战 · 峡谷伏兵',
      subtitle: '首批杂交兵正式登场！穿插密林与高地歼灭游击伏兵，解锁中阶教官池',
      mapStyle: 'canyon',
      hasCampAfter: true,
    },
    {
      index: 4,
      kind: 'elite',
      title: '第四战 · 黑曜要塞',
      subtitle: '迎战黑曜铁卫统领与重装守军，战后开启高阶王牌招募与深度二次借壳',
      mapStyle: 'bastion',
      hasCampAfter: true,
    },
    {
      index: 5,
      kind: 'siege',
      title: '第五战 · 断崖铁幕',
      subtitle: '强渡断崖前线突破现代化精锐防线，完成决战前最后一轮终极借兵与锻造',
      mapStyle: 'citadel',
      hasCampAfter: true,
    },
    {
      index: 6,
      kind: 'boss',
      title: '终局战 · 双王王座',
      subtitle: '五轮营火养成与多轮杂交借壳集大成！全员王牌同屏会战，正面击溃双王铁幕军团',
      mapStyle: 'throne',
      hasCampAfter: false,
    },
  ];
}
