// src/cultivation/abilities/index.ts
// 能力总入口：import 每个能力文件，再汇总成 CULTIVATION_ABILITIES 交给扩展包。
// `unlocks.ts` 也在这里 import —— 它靠模块加载时的副作用注册 onRankUp，
// 不 import 就静默失效（和 skills/index.ts 同一个道理）。
import type { AbilityDef } from '../../abilities.ts';

import { ARTIFACT_SPIRIT, WARM_NOURISH } from '../artifacts.ts';
import { FIRE_QI, STONE_WARD, SWORD_QI } from './artifact-auras.ts';
import { CHILL_HIT, SUNDER_HIT } from './artifact-effects.ts';

import { ANOMALY } from './anomaly.ts';
import { DEFIER, WAN_XIE } from './defier.ts';
import { BODY_WARD } from './body-ward.ts';
import { FORMATION_GUARDIAN } from './formation-guardian.ts';
import { FORMATION_KILL } from './formation-kill.ts';
import { FORMATION_SEAL } from './formation-seal.ts';
import { SPIRIT_ASCENSION } from './spirit-ascension.ts';
import { SPIRIT_AURA } from './spirit-aura.ts';
import { WU_LOU_JIN_SHEN } from './wu-lou-jin-shen.ts';
import { ZHOU_TIAN_LIU_ZHUAN } from './zhou-tian-liu-zhuan.ts';
import { TIAN_REN_GAN_YING } from './tian-ren-gan-ying.ts';
import { FAN_PU_GUI_ZHEN } from './fan-pu-gui-zhen.ts';
import { PILL_ABILITIES } from '../pills.ts';
import { IDENTITY_ABILITIES } from './identity-abilities.ts';

export * from './anomaly.ts';
export * from './defier.ts';
export * from './artifact-auras.ts';
export * from './artifact-effects.ts';
export * from './body-ward.ts';
export * from './formation-guardian.ts';
export * from './formation-kill.ts';
export * from './formation-seal.ts';
export * from './spirit-ascension.ts';
export * from './spirit-aura.ts';
export * from './wu-lou-jin-shen.ts';
export * from './zhou-tian-liu-zhuan.ts';
export * from './tian-ren-gan-ying.ts';
export * from './fan-pu-gui-zhen.ts';
export * from './unlocks.ts';
// 法器的两条公共能力：定义在 cultivation/artifacts.ts（那里还有身份判定与查询），
// 这里只把它们汇进能力表，好让面板/词条/悬停都能看到。
export { ARTIFACT_SPIRIT, WARM_NOURISH } from '../artifacts.ts';

export const CULTIVATION_ABILITIES: AbilityDef[] = [
  ANOMALY,
  DEFIER,
  WAN_XIE,
  ARTIFACT_SPIRIT,
  BODY_WARD,
  CHILL_HIT,
  FORMATION_KILL,
  FORMATION_SEAL,
  FORMATION_GUARDIAN,
  SPIRIT_ASCENSION,
  SPIRIT_AURA,
  WU_LOU_JIN_SHEN,
  ZHOU_TIAN_LIU_ZHUAN,
  TIAN_REN_GAN_YING,
  FAN_PU_GUI_ZHEN,
  ...PILL_ABILITIES,
  ...IDENTITY_ABILITIES,
  STONE_WARD,
  SUNDER_HIT,
  SWORD_QI,
  WARM_NOURISH,
  FIRE_QI,
];
