/**
 * 修真身份 / 流派能力（2026-12-30 能力化）。
 *
 * 以前「谁是修士」「谁是剑修/体修/魔修/魂修」「谁是法器」全写在
 * `identity.ts` 的一份 id 名单里（按兵种 id 判）。现在改成能力：
 * 兵种自己挂一条能力来声明身份，判定一律查 `def.abilities`。
 *
 *   · `cultivator`「修炼者」——修士身份（6 支修士都挂，灵体也挂）
 *   · `artifact`「法器」——法器身份（4 件法器挂）
 *   · `sword-cultivator` / `body-cultivator` / `blood-cultivator` / `soul-cultivator`
 *     ——流派能力，带着自己的系数（`hooks` 里是系数，读的是常量）
 *   · `mine-mountain-bonus`「高山灵矿」——灵矿每相邻一座高山 +2 灵石
 *
 * 放这个文件而不是 `identity.ts`：能力定义要引 `AbilityDef`（在 abilities.ts），
 * 而 identity.ts 被 stats/progression 这些底层文件引用——identity.ts 保持纯函数，
 * 只做「查不查得到」的判定。
 *
 * ⚠️ 循环依赖：本文件的 hooks 里**不能** import ability-registry / rules。
 * 判定函数一律用 `hasAbility(def, id)`（abilities.ts 的纯函数），它是纯数据。
 */
import type { AbilityDef } from '../../abilities.ts';

export const CULTIVATOR_ABILITY_ID = 'cultivator';
export const ARTIFACT_ABILITY_ID = 'artifact';
export const SWORD_CULTIVATOR_ABILITY_ID = 'cultivator-sword';
export const BODY_CULTIVATOR_ABILITY_ID = 'cultivator-body';
export const BLOOD_CULTIVATOR_ABILITY_ID = 'cultivator-blood';
export const SOUL_CULTIVATOR_ABILITY_ID = 'cultivator-soul';
export const MINE_MOUNTAIN_ABILITY_ID = 'mine-mountain-bonus';
export const PRODUCE_NEAR_ABILITY_ID = 'produce-near';

/** 修炼者：修士身份。谁挂它，谁就吃修炼规则（打坐、境界、法术、丹药…）。 */
export const CULTIVATOR_ABILITY: AbilityDef = {
  id: CULTIVATOR_ABILITY_ID,
  name: '修炼者',
  summary: '修士：可以积累修为突破境界，用法术、丹药和炼器。',
  group: 'support',
};

/** 法器：修士炼出来的器物，不是活人。 */
export const ARTIFACT_ABILITY: AbilityDef = {
  id: ARTIFACT_ABILITY_ID,
  name: '法器',
  summary: '法器：不修炼、没有境界，靠修士的神识御使。',
  group: 'support',
};

/** 剑修：打坐经验减半、击杀转化翻倍、普攻伤害 ×0.8（剑气纵横期间 ×1.2）。 */
export const SWORD_CULTIVATOR_ABILITY: AbilityDef = {
  id: SWORD_CULTIVATOR_ABILITY_ID,
  name: '剑修',
  summary: '剑修：普攻伤害 ×0.8（剑气纵横期间 ×1.2）；打坐经验减半，但击杀转化历练翻倍。',
  group: 'attack',
  hooks: { swordCultivator: true },
};

/** 体修：境界加成偏攻击（×1.1），真元、移动、射程各 ×0.5。 */
export const BODY_CULTIVATOR_ABILITY: AbilityDef = {
  id: BODY_CULTIVATOR_ABILITY_ID,
  name: '体修',
  summary: '体修：境界加成的攻击 ×1.1，真元、移动、射程各 ×0.5。',
  group: 'defense',
  hooks: { bodyCultivator: true },
};

/** 魔修：打坐只给 1 点修为；修为靠血祭。 */
export const BLOOD_CULTIVATOR_ABILITY: AbilityDef = {
  id: BLOOD_CULTIVATOR_ABILITY_ID,
  name: '魔修',
  summary: '魔修：打坐每回合只涨 1 点修为，修为主要靠「血祭」；击杀转化历练减半。',
  group: 'attack',
  hooks: { bloodCultivator: true },
};

/** 魂修：化灵之后不吃灵体削弱。 */
export const SOUL_CULTIVATOR_ABILITY: AbilityDef = {
  id: SOUL_CULTIVATOR_ABILITY_ID,
  name: '魂修',
  summary: '魂修：化灵之后不吃灵体削弱（攻击、护甲、移动照活着时的境界算）。',
  group: 'defense',
  hooks: { soulCultivator: true },
};

/** 高山灵矿：灵矿每相邻一座高山，额外产出 2 灵石。 */
export const MINE_MOUNTAIN_ABILITY: AbilityDef = {
  id: MINE_MOUNTAIN_ABILITY_ID,
  name: '高山灵矿',
  summary: '每相邻一座高山，额外产出 2 灵石（四方向，不含斜角）。',
  group: 'support',
  hooks: { mineMountainBonus: true },
};

/** 产地要求：造它的时候，产兵点边上要挨着指定地形/单位（数值在 `def.produceNear`）。 */
export const PRODUCE_NEAR_ABILITY: AbilityDef = {
  id: PRODUCE_NEAR_ABILITY_ID,
  name: '产地要求',
  summary: '造它的时候，产它的产兵点必须挨着指定地形或单位（见该项的产地要求）。',
  group: 'support',
  hooks: { produceNear: true },
};

export const IDENTITY_ABILITIES: AbilityDef[] = [
  CULTIVATOR_ABILITY,
  ARTIFACT_ABILITY,
  SWORD_CULTIVATOR_ABILITY,
  BODY_CULTIVATOR_ABILITY,
  BLOOD_CULTIVATOR_ABILITY,
  SOUL_CULTIVATOR_ABILITY,
  MINE_MOUNTAIN_ABILITY,
  PRODUCE_NEAR_ABILITY,
];
