/** 《从天而降的诸神之门》。门槛查表，永远不作为 costRes 传给扣费函数。 */
import type { AbilityDef } from '../abilities.ts';
import type { SkillDef, Unit, UnitTypeDef } from '../types.ts';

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
export const CHIMERA_TURNS = 15;
export const MIRROR_LIMIT = 1;
export const PRAYER_RADIUS = 3;
export const PRAYER_HEAL = 18;
export const MEDICINE_HEAL = 60;
export const URIEL_RANGE_BONUS = 2;
export const ODIN_TRUE_PERCENT = 35;
export const ODIN_TRUE_CAP = 240;
export const ASCEND_PREFIX = 'gate:ascend:';
export const ASCEND_POWER = GATE + ':ascension';
const LIFE_PER_POINT = 120;
const ATTACK_PER_POINT = 40;
const MOVE_STEP = 2;
const RANGE_STEP = 4;
export const ASCEND_RULE = `信仰每下降 1 点，永久增加 ${LIFE_PER_POINT} 生命和 ${ATTACK_PER_POINT} 攻击，半点折半。每满 ${MOVE_STEP} 点加 1 移动，每满 ${RANGE_STEP} 点加 1 射程。`;
export function ascensionGain(points: number) {
  return { hp: points * LIFE_PER_POINT, atk: points * ATTACK_PER_POINT,
    move: Math.floor(points / MOVE_STEP), range: Math.floor(points / RANGE_STEP) };
}
/** 旧存档已把固定加成记入生命和攻击，不能追溯或重复换算。 */
export function ascensionPoints(u: Unit): number {
  const n = u.custom?.[ASCEND_POWER];
  return typeof n === 'number' && Number.isFinite(n) && n > 0 && u.extraAbilities?.includes(ASCENDED) ? n : 0;
}
const WHISPER_RANGE = 7;
const SHAPE_RANGE = 8;
const REAP_RANGE = 7;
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
  { key: 'uriel', sign: '火', title: '大天使乌尔列', power: '神之火', faith: 6, hp: 260, atk: 53, armor: 13, move: 8, range: 6, aura: 5, burst: 2,
    text: `5 格内能攻击的普通友军射程 +${URIEL_RANGE_BONUS}，不能叠加。自身连击两次。` },
  { key: 'odin', sign: '枪', title: '奥丁', power: '贯界之矛', faith: 18, hp: 600, atk: 185, armor: 22, move: 7, range: 9, aura: 0, splash: 1,
    text: `单位溅射无视护甲。主命中追加目标基础生命上限 ${ODIN_TRUE_PERCENT}% 的真实伤害，最多 ${ODIN_TRUE_CAP} 点。溅射和反击不追加。` },
  { key: 'medicine', sign: '药', title: '药师佛', power: '琉璃净光', faith: 14, hp: 490, atk: 0, armor: 20, move: 6, range: 0, aura: 6,
    text: `己方回合开始时，医治 6 格内的普通友军，每队至多恢复 ${MEDICINE_HEAL} 点生命。` },
  { key: 'cthulhu', sign: '乱', title: '克苏鲁', power: '不可名状', faith: 8, hp: 310, atk: 73, armor: 14, move: 6, range: 5, aura: 0,
    text: `选 ${WHISPER_RANGE} 格内可见地格，使目标与相邻四格的敌我部队、产兵点混乱一轮，神与送神台除外。`,
    skills: [point(CONFUSE, '深渊低语', `选 ${WHISPER_RANGE} 格内一格。十字区内敌我各失去一轮移动、攻击、施技和生产。`, WHISPER_RANGE)] },
  { key: 'chimera', sign: '合', title: '奇美拉', power: '三相共生', faith: 10, hp: 380, atk: 90, armor: 17, move: 7, range: 5, aura: 6,
    text: `在场前 ${CHIMERA_TURNS} 轮，6 格内己方产兵点每回合可加开一次产线。可提前出兵或从满员据点外侧增援，照付造价。` },
  { key: 'nephthys', sign: '翼', title: '奈芙蒂斯', power: '覆翼', faith: 14, hp: 440, atk: 81, armor: 17, move: 7, range: 5, aura: 5,
    text: '5 格内普通友军首次阵亡时原地满血复生，不能重复获得。神、建筑和临时召唤物除外。' },
  { key: 'houtu', sign: '土', title: '后土', power: '山川', faith: 8, hp: 340, atk: 69, armor: 16, move: 6, range: 4, aura: 0,
    text: `每回合可重塑 ${SHAPE_RANGE} 格内一处可见空地。保留城市、设施、桥梁、单位与特殊地貌。`,
    skills: [point(RESHAPE+'-plain', '平地', `将 ${SHAPE_RANGE} 格内的空闲丘陵、森林、高山或水域改为平原。`, SHAPE_RANGE),
      point(RESHAPE+'-forest', '植林', `在 ${SHAPE_RANGE} 格内空闲的平原或丘陵造林。`, SHAPE_RANGE),
      point(RESHAPE+'-water', '引水', `将 ${SHAPE_RANGE} 格内的空闲平原、森林或丘陵改为水域。`, SHAPE_RANGE)] },
  { key: 'zonbi', sign: '魂', title: '巫毒僵尸', power: '归魂', faith: 12, hp: 400, atk: 58, armor: 17, move: 7, range: 4, aura: 6, burst: 3,
    text: '6 格内的普通部队死亡时留下魂名。可花其原价，使其在本神身边满血复活，归原主。' },
  { key: 'mirror', sign: '镜', title: '特斯卡特利波卡', power: '烟镜', faith: 13, hp: 430, atk: 0, armor: 20, move: 6, range: 0, aura: 0,
    text: `在场时，敌方每座城市或产兵建筑每回合最多生产 ${MIRROR_LIMIT} 队。三相共生可再增加一次。` },
  { key: 'proserpina', sign: '葵', title: '普罗塞庇娜', power: '冥府收割', faith: 16, hp: 480, atk: 135, armor: 19, move: 6, range: 6, aura: 0, splash: 1,
    text: `每轮可按原价拆除 ${REAP_RANGE} 格内一座可见的敌方建筑。不能拆城或受神术保护的送神台。`,
    skills: [point(RAZE, '收割', `点选 ${REAP_RANGE} 格内的敌方建筑，花费该建筑原价将其摧毁。`, REAP_RANGE)] },
  { key: 'yomi', sign: '泉', title: '黄泉丑女', power: '黄泉追兵', faith: 12, hp: 400, atk: 148, armor: 14, move: 7, range: 2, aura: 6,
    text: '6 格内的普通敌兵死亡时留下魂名。可花其原价，将其满血招回己方。' },
  { key: 'vishnu', sign: '衡', title: '毗湿奴', power: '均衡', faith: 18, hp: 540, atk: 56, armor: 19, move: 7, range: 6, aura: 5,
    text: '5 格内敌我普通部队的生命上限和攻击压缩为向下取整的二进制对数加一。离开时按比例还原，伤势保留。' },
  { key: 'nuada', sign: '银', title: '努阿达', power: '银手', faith: 11, hp: 360, atk: 95, armor: 16, move: 8, range: 5, aura: 5, burst: 2,
    text: '5 格内普通友军可多攻击一次。已用次数仍然有效，反复进出不会重置。' },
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
  vision: Math.max(5, p.range + 1, p.aura, ...(p.skills ?? []).map((s) => s.radius ?? 0)),
  abilities: ['fly-over', DIVINE, signOf(p.key), OFFERING],
  ...(p.skills ? { skills: p.skills } : {}), ...(p.burst ? { burst: p.burst } : {}),
  ...(p.splash ? { splash: p.splash } : {}),
});
export const GODS = PANTHEON.map(god);
function building(id: string, name: string, short: string, era: number, cost: number, hp: number, armor: number, buildCost: number, train?: string[]): UnitTypeDef {
  return {
    id, name, short, era, category: 'building', cost, maxHp: hp, move: 0, atk: 0, armor,
    vision: 4 + era, range: 0, buildCost, abilities: [id, OFFERING, ...(train ? ['camp'] : [])],
    ...(train ? { produce: { units: train } } : {}),
  };
}
export const TEMPLES: UnitTypeDef[] = [
  building(SHRINE, '神像', '像', 1, 55, 70, 7, 12),
  building(TEMPLE, '神殿', '殿', 2, 130, 145, 11, 24, [PRAYER, HEAVEN]),
  building(SUMMON, '请神台', '请', 2, 90, 130, 10, 22, GODS.map((p) => p.id)),
  building(SEND, '送神台', '送', 2, 100, 110, 9, 22),
  building(TREASURY, '金银台', '金', 3, 140, 135, 12, 27),
  building(ASCEND, '登神台', '登', 4, 270, 240, 16, 46),
];
export const GATE_UNITS: UnitTypeDef[] = [
  { id: PRAYER, name: '祈祷牧师', short: '祈', category: 'combat', era: 1,
    cost: 52, move: 4, atk: 0, armor: 2, maxHp: 52, range: 0, vision: 4, abilities: [PRAYER, OFFERING] },
  { id: HEAVEN, name: '天兵', short: '天', category: 'combat', era: 2, campOnly: true,
    cost: 125, move: 5, atk: 39, armor: 7, maxHp: 80, range: 4, vision: 4, abilities: [HEAVEN, 'aoe-immune', OFFERING] },
  ...TEMPLES, ...GODS,
];
const passive = (id: string, name: string, summary: string): AbilityDef => ({ id, name, summary, group: 'support' });
export const GATE_ABILITIES: AbilityDef[] = [
  passive(OFFERING, '供奉', '诸神之门开启时才可生产。造价不被任何机制修正——只花金币（不折成粮食、材料或别的资源）。'),
  passive(DIVINE, '神位', '可飞行。一方只能同时拥有一位真神或登神者，信仰只用于解锁。'),
  passive(ASCENDED, '登神者', '保留原技能并飞行。按登神时献祭的供奉结算一次。' + ASCEND_RULE),
  passive(PRAYER, '祈祷', `提供 0.5 信仰。己方回合开始时为 ${PRAYER_RADIUS} 格内受伤最重的一支普通友军恢复至多 ${PRAYER_HEAL} 点生命。`),
  passive(SHRINE, '敬奉', '建成提供 2 信仰。'),
  passive(TEMPLE, '香火', '建成提供 5 信仰。可训练祈祷牧师与天兵。'),
  passive(HEAVEN, '天兵', '神殿训练，需 5 信仰，只消耗金币。'),
  passive(SUMMON, '请神', `按神的基础生命上限每点 ${ALTAR_RATE} 金请神。信仰达到门槛即可，不扣信仰。`),
  passive(SEND, '送神', `免受神的直接伤害。每轮可送走 ${SEND_RADIUS} 格内一位可见的敌神或己神，按剩余生命每点 1 金，最多 ${SEND_CAP} 金。主动送回下轮才可换神。`),
  passive(TREASURY, '纳贡', `每座每轮产金等于敌方最高信仰，向下取整。每方至多 ${TREASURY_LIMIT} 座。`),
  passive(ASCEND, '登神', `献祭前需 ${ASCEND_NEED} 信仰，支付 ${ASCEND_PRICE} 金。选台上或相邻己方部队，再任选至少一个己方信仰来源摧毁。原兵保留技能并飞行。${ASCEND_RULE}`),
  ...PANTHEON.map(p => passive(signOf(p.key), p.power, '需 ' + p.faith + ' 信仰。' + p.text)),
];
