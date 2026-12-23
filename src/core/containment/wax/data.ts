/**
 * 第二只收容物「增殖蜡像」的兵种数据与 id 常量（2026-12-17）。
 *
 * 数值（作者 2026-12-17 10:58 定）：生命 30 / 护甲 5 / 移动 3 / 射程 1 / 视野 4 / 攻击 10，
 * 攻击次数 1，无溅射。
 * `summonedOnly: true`：只能由关卡生成，不进货架、不进选卡池、AI 不采购。
 * 蜡像生成时认领自己的独立席位 `@wax-effigy`：同类同席永不互打，别的席位都是敌人；
 * 按自己的单兵 AI 行动。不用「友伤 / 不受玩家控制」补丁（2026-12-19 清掉）。
 */
import type { UnitTypeDef } from '../../types.ts';

/** 增殖蜡像的兵种 id（作者 11:02 定：就用这个） */
export const WAX = 'wax-effigy';

/** 增殖蜡像的能力 id */
export const WAX_PROLIFERATE = 'wax-proliferate';
export const WAX_ASSIMILATE = 'wax-assimilate';
export const WAX_MELT_ARMOR = 'wax-melt-armor';
/** 「锁血」能力 id（2026-12-22：之前只是 `absorbDamage` 钩子 + 规则书条目，没有能力定义） */
export const WAX_WARD = 'wax-ward';
/** 「锁血」的信息深度（比献祭池即死 1 深，所以挡得住；和熔甲 200 同级） */
export const WAX_WARD_DEPTH = 200;

/** 「同化」的信息深度（99——比普通强，但弱于所有其他收容物） */
export const WAX_ASSIMILATE_DEPTH = 99;

/** 「蜡像化」状态 id（同化贴的负面状态：1 回合后造成最大生命 101% 无视护甲伤害） */
export const WAX_PETRIFY_STATUS = 'wax-petrify';

/** 增殖蜡像的兵种定义 */
export const WAX_DEF: UnitTypeDef = {
  id: WAX,
  name: '增殖蜡像',
  short: '蜡',
  era: 1,
  category: 'combat',
  cost: 0,
  move: 3,
  atk: 10,
  armor: 5,
  maxHp: 30,
  range: 1,
  burst: 1,
  vision: 4,
  summonedOnly: true,
  aiAutonomy: 1,
  aiProfile: 'wax-spread',
  seat: {},
  /* 收容物标识（2026-12-22 R4 / B 步）：同一只收容物的不同形态写同一个 id（扫描/放出处认这个） */
  traits: { 'containment:anomaly': 'wax-effigy' },
  abilities: [WAX_PROLIFERATE, WAX_ASSIMILATE, WAX_MELT_ARMOR, WAX_WARD],
};
