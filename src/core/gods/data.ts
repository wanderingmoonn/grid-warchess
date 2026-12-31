/** 《从天而降的诸神之门》。门槛查表，永远不作为 costRes 传给扣费函数。 */
import type { AbilityDef } from '../abilities.ts';
import type { SkillDef, UnitTypeDef } from '../types.ts';

export const GATE = 'gate-of-the-gods';
export const OFFERING = 'gate-offering';
export const DIVINE = 'gate-divine';
export const ASCENDED = 'gate-ascended';
export const CONFUSION = 'gate-confusion';
export const BLESSED = 'gate-shelter-used';
export const SHRINE = 'gate-statue';
export const TEMPLE = 'gate-temple';
export const PRAYER = 'gate-prayer';
export const SUMMON = 'gate-invoke';
export const SEND = 'gate-send';
export const ASCEND = 'gate-ascend';
export const TREASURY = 'gate-treasury';
export const HEAVEN = 'gate-celestial';
export const ASCEND_PRICE = 300;
export const ASCEND_NEED = 16;
export const SEND_RADIUS = 6;
export const SEND_CAP = 200;
export const TREASURY_LIMIT = 4;
export const SOLDIER_NEED = 5;
export const CHIMERA_TURNS = 10;
export const MIRROR_LIMIT = 2;
export const ALTAR_RATE = 2;
export const CONFUSE = 'gate-strife';
export const RAZE = 'gate-reap';
export const RESHAPE = 'gate-shape';

function point(id: string, name: string, summary: string, radius: number): SkillDef {
  return { id, effect: id, name, summary, radius, targeting: 'point', cooldown: 0 };
}

interface Patron {
  key: string;
  sign: string;
  title: string;
  power: string;
  text: string;
  faith: number;
  hp: number;
  atk: number;
  armor: number;
  move: number;
  range: number;
  aura: number;
  burst?: number;
  splash?: number;
  skills?: SkillDef[];
}

// 神名与传统见 docs/DESIGN-GATE-OF-THE-GODS.md。神职是本作改编。
// 身份和神职分别通过 gate-divine 和 gate-<key> 能力识别，允许关卡派生型号继承。
export const PANTHEON = [
  { key: 'uriel', sign: '火', title: '大天使乌尔列', power: '神之火', faith: 6, hp: 76, atk: 16, armor: 4, move: 4, range: 3, aura: 3, burst: 2,
    text: '3 格内能攻击的友军射程 +1，不能叠加。自身连击两次。' },
  { key: 'odin', sign: '枪', title: '奥丁', power: '贯界之矛', faith: 18, hp: 196, atk: 62, armor: 12, move: 4, range: 5, aura: 0, splash: 1,
    text: '单位溅射无视护甲。主命中追加目标基础生命上限 20% 的真实伤害，最多 60 点。溅射和反击不追加。' },
  { key: 'medicine', sign: '药', title: '药师佛', power: '琉璃净光', faith: 14, hp: 162, atk: 0, armor: 10, move: 3, range: 0, aura: 4,
    text: '己方回合开始时，医治 4 格内的友方部队，每队至多恢复 20 点生命。' },
  { key: 'cthulhu', sign: '乱', title: '克苏鲁', power: '不可名状', faith: 8, hp: 92, atk: 20, armor: 5, move: 4, range: 3, aura: 0,
    text: '以低语笼罩一处可见地格。目标与相邻四格的敌我部队、产兵点同时混乱。神不受影响。',
    skills: [point(CONFUSE, '深渊低语', '选 4 格内一格。十字区内敌我各失去一轮移动、攻击、施技和生产。', 4)] },
  { key: 'chimera', sign: '合', title: '奇美拉', power: '三相共生', faith: 10, hp: 116, atk: 24, armor: 7, move: 3, range: 2, aura: 4,
    text: '在场前 10 轮，4 格内己方产兵点每回合可加开一次产线。可提前出兵或从满员据点外侧增援，照付造价。' },
  { key: 'nephthys', sign: '翼', title: '奈芙蒂斯', power: '覆翼', faith: 14, hp: 151, atk: 26, armor: 8, move: 4, range: 3, aura: 3,
    text: '3 格内普通友军首次阵亡时原地半血复生，不能重复获得。神、建筑和临时召唤物除外。' },
  { key: 'houtu', sign: '土', title: '后土', power: '山川', faith: 8, hp: 106, atk: 20, armor: 6, move: 3, range: 2, aura: 0,
    text: '每回合可重塑一处可见空地。保留城市、设施、桥梁、单位与特殊地貌。',
    skills: [point(RESHAPE+'-plain', '平地', '将 4 格内的空闲丘陵、森林、高山或水域改为平原。', 4),
      point(RESHAPE+'-forest', '植林', '在 4 格内空闲的平原或丘陵造林。', 4),
      point(RESHAPE+'-water', '引水', '将 4 格内的空闲平原、森林或丘陵改为水域。', 4)] },
  { key: 'zonbi', sign: '魂', title: '巫毒僵尸', power: '归魂', faith: 12, hp: 124, atk: 18, armor: 7, move: 4, range: 2, aura: 4, burst: 3,
    text: '4 格内的普通部队死亡时留下魂名。可花其原价，使其在本神身边半血复活，归原主。' },
  { key: 'mirror', sign: '镜', title: '特斯卡特利波卡', power: '烟镜', faith: 13, hp: 146, atk: 0, armor: 11, move: 3, range: 0, aura: 0,
    text: '在场时，敌方每座城市或产兵建筑每回合最多生产 2 队。三相共生可再增加一次。' },
  { key: 'proserpina', sign: '葵', title: '普罗塞庇娜', power: '冥府收割', faith: 16, hp: 158, atk: 48, armor: 10, move: 3, range: 3, aura: 0, splash: 1,
    text: '每轮可按原价拆除 4 格内一座可见的敌方建筑。不能拆城或受神术保护的送神台。',
    skills: [point(RAZE, '收割', '点选敌方建筑，花费该建筑原价将其摧毁。', 4)] },
  { key: 'yomi', sign: '泉', title: '黄泉丑女', power: '黄泉追兵', faith: 12, hp: 128, atk: 38, armor: 6, move: 4, range: 1, aura: 4,
    text: '4 格内的普通敌兵死亡时留下魂名。可花其原价，将其半血招回己方。' },
  { key: 'vishnu', sign: '衡', title: '毗湿奴', power: '均衡', faith: 18, hp: 184, atk: 12, armor: 9, move: 4, range: 4, aura: 3,
    text: '3 格内敌我普通部队的生命上限和攻击压缩为向下取整的二进制对数加一。离开时按比例还原，伤势保留。' },
  { key: 'nuada', sign: '银', title: '努阿达', power: '银手', faith: 11, hp: 126, atk: 34, armor: 8, move: 5, range: 3, aura: 3, burst: 2,
    text: '3 格内友方部队可多攻击一次。已用次数仍然有效，反复进出不会重置。' },
] as const satisfies readonly Patron[];
export type PatronKey = typeof PANTHEON[number]['key'];
/** 首批本地试玩存档已经用这四个编号。名称、图像和神术都按手稿校正，读档时不换编号。 */
const saveKeys: Partial<Record<PatronKey, string>> = {
  uriel: 'agni', cthulhu: 'eris', chimera: 'forge', zonbi: 'anubis',
};
export const signOf = (k: PatronKey) => 'gate-' + (saveKeys[k] ?? k);
export const godType = (k: PatronKey) => 'deity-' + (saveKeys[k] ?? k);
const god = (p: Patron & { key: PatronKey }): UnitTypeDef => ({
  id: godType(p.key), name: p.title, short: p.sign, category: 'combat', era: 2, campOnly: true,
  cost: p.hp * ALTAR_RATE, move: p.move, atk: p.atk, armor: p.armor, maxHp: p.hp, range: p.range,
  vision: Math.max(5, p.range + 1), abilities: ['fly-over', DIVINE, signOf(p.key), OFFERING],
  ...(p.skills ? { skills: p.skills } : {}), ...(p.burst ? { burst: p.burst } : {}),
  ...(p.splash ? { splash: p.splash } : {}),
});
export const GODS = PANTHEON.map(god);
function building(id: string, name: string, short: string, era: number, cost: number, hp: number, buildCost: number, train?: string[]): UnitTypeDef {
  return {
    id, name, short, era, category: 'building', cost, maxHp: hp, move: 0, atk: 0, armor: 2 + era * 2,
    vision: 4 + era, range: 0, buildCost, abilities: [id, OFFERING, ...(train ? ['camp'] : [])],
    ...(train ? { produce: { units: train } } : {}),
  };
}
export const TEMPLES: UnitTypeDef[] = [
  building(SHRINE, '神像', '像', 1, 55, 32, 12),
  building(TEMPLE, '神殿', '殿', 2, 130, 68, 24, [PRAYER, HEAVEN]),
  building(SUMMON, '请神台', '请', 2, 90, 58, 22, GODS.map((p) => p.id)),
  building(SEND, '送神台', '送', 2, 100, 55, 22),
  building(TREASURY, '金银台', '金', 3, 140, 62, 27),
  building(ASCEND, '登神台', '登', 4, 270, 105, 46),
];
export const GATE_UNITS: UnitTypeDef[] = [
  { id: PRAYER, name: '祈祷牧师', short: '祈', category: 'combat', era: 1,
    cost: 52, move: 3, atk: 0, armor: 1, maxHp: 22, range: 0, vision: 4, abilities: [PRAYER, OFFERING] },
  { id: HEAVEN, name: '天兵', short: '天', category: 'combat', era: 2, campOnly: true,
    cost: 125, move: 4, atk: 21, armor: 4, maxHp: 40, range: 2, vision: 4, abilities: [HEAVEN, 'aoe-immune', OFFERING] },
  ...TEMPLES, ...GODS,
];
const passive = (id: string, name: string, summary: string): AbilityDef => ({ id, name, summary, group: 'support' });
export const GATE_ABILITIES: AbilityDef[] = [
  passive(OFFERING, '供奉', '诸神之门开启时才可生产。只需金币，城建规则不将费用折为粮食或材料。'),
  passive(DIVINE, '神位', '可飞行。一方只能同时拥有一位真神或登神者，信仰只用于解锁。'),
  passive(ASCENDED, '登神者', '保留原兵技能，获得飞行和额外生命，原本能攻击的部队再获得 10 点攻击。'),
  passive(PRAYER, '祈祷', '提供 0.5 信仰。己方回合开始时为 2 格内受伤最重的一支友军恢复至多 8 点生命。'),
  passive(SHRINE, '敬奉', '建成提供 2 信仰。'),
  passive(TEMPLE, '香火', '建成提供 5 信仰。可训练祈祷牧师与天兵。'),
  passive(HEAVEN, '天兵', '神殿训练，需 5 信仰，只消耗金币。'),
  passive(SUMMON, '请神', '按神的基础生命上限每点 2 金请神。信仰达到门槛即可，不扣信仰。'),
  passive(SEND, '送神', '免受神的直接伤害。每轮可送走 6 格内一位可见的敌神或己神，按剩余生命每点 1 金，最多 200 金。主动送回下轮才可换神。'),
  passive(TREASURY, '纳贡', '每轮按信仰最高的敌方信仰的三分之一产金，向下取整。每方至多 4 座。'),
  passive(ASCEND, '登神', '需 16 信仰和 300 金。令台上或相邻的一支己方部队飞升，保留原技能与属性，占用神位。'),
  ...PANTHEON.map(p => passive(signOf(p.key), p.power, '需 ' + p.faith + ' 信仰。' + p.text)),
];
