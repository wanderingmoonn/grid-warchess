/**
 * 第 19 只收容物「弹力球」的常量、兵种、物品定义（物品 / 单位双形态）。
 *
 * 规则（用户定的）：
 *   · 物品落在地上 → 变成单位（`UnitTypeDef`），独立阵营 `@bouncy-ball` + 单兵 AI；
 *   · 球每回合朝一个方向直线运动，**「速度」就是它的移动力**（不是另一个属性）：
 *     基础速度 2 格；除高山 / 台地 / 单位 / 城市外所有地形每步消耗 1，**斜向一步消耗 2**（与引擎斜向
 *     2 格口径一致）；
 *   · 撞到高山 / 台地 / 单位 / 城市 → **镜面反射**（真镜面：斜撞斜弹、正撞正回）+ 一点点随机扰动；
 *     每撞一次**速度翻倍**（越跑越快）；撞到单位或城市造成 **速度²** 的物理伤害；
 *   · 每回合最多因为反射导致速度翻倍 3 次；基础速度 2（之后每撞翻倍，长期保留）；
 *   · 每回合走几步 = 当前速度（撞一次变快后，下一回合就能走更多格）；
 *   · 相邻的任何阵营单位都可以执行「拾取」把它收进背包；
 *   · 持有它的单位可以朝某个方向把它扔出去。
 *
 * 机制全部挂在能力上（方便信息深度比较）：
 *   · 坚不可摧（深度 102）：完全不掉血；
 *   · 神速（深度 99）：移动力不消耗完，`moved` 不会变成 true；
 *   · 异常弹性（深度 99）：每撞一次速度翻倍、撞击伤害、镜面反射；
 *   · 可拾取（无深度）：可被拾取。
 */
import type { ItemDef, UnitTypeDef } from '../../types.ts';
import { SLOT_ANOMALY } from '../../items.ts';
import { CONTAINMENT_ID } from '../constants.ts';

/** 物品 id */
export const BOUNCY_BALL = 'bouncy-ball';
/** 物品显示名 */
export const BOUNCY_BALL_NAME = '弹力球';
/** 归并键（物品 / 兵种双形态共用的「收容物」标识） */
export const BOUNCY_BALL_ANOMALY_ID = 'bouncy-ball';

/** 兵种 id（落地上变成的单位） */
export const BOUNCY_BALL_UNIT = 'bouncy-ball';
/** 兵种显示名 */
export const BOUNCY_BALL_UNIT_NAME = '弹力球';

/** 独立席位（单兵 AI 控制） */
export const BOUNCY_BALL_SEAT_KEY = '@bouncy-ball';
export const BOUNCY_BALL_SEAT_NAME = '弹力球';
/** 席位颜色（亮橙 / 塑料球色） */
export const BOUNCY_BALL_SEAT_COLOR = '#e8752a';

/** 单兵 AI profile id */
export const BOUNCY_BALL_AI_PROFILE = 'bouncy-ball';

/** 基础移动力（每回合 2 格；用户定的：移动力基础是 2 不是 10） */
export const BOUNCY_BALL_MOVE = 2;
/** 基础**速度** = 初始移动力（速度就是移动力本身：每回合可走格数 = 速度；撞击伤害 = 速度²） */
export const BOUNCY_BALL_BASE_SPEED = 2;
/** 每回合最多因为反射导致速度翻倍的次数 */
export const BOUNCY_BALL_MAX_BOUNCE_DOUBLE = 3;

/** 能力 id */
export const BOUNCY_THROW_ABILITY = 'bouncy-ball-holder';
export const BOUNCY_INDESTRUCTIBLE_ABILITY = 'bouncy-ball-indestructible';
export const BOUNCY_INDESTRUCTIBLE_DEPTH = 102;
export const BOUNCY_SWIFT_ABILITY = 'bouncy-ball-swift';
export const BOUNCY_SWIFT_DEPTH = 99;
export const BOUNCY_ELASTIC_ABILITY = 'bouncy-ball-elastic';
export const BOUNCY_ELASTIC_DEPTH = 99;
export const BOUNCY_PICKABLE_ABILITY = 'bouncy-ball-pickable';
/** 撞击伤害（信息深度 0：撞击本身不是「异常」，异常只来自反常加速——异常弹性 99） */
export const BOUNCY_IMPACT_ABILITY = 'bouncy-ball-impact';
export const BOUNCY_IMPACT_DEPTH = 0;

/* 方向 / 速度 / 本回合翻倍次数 存在**扩展沙盒** `unit.custom['bouncy-ball']` 上
 * （一个对象 `{ dir:[dx,dy], speed, doubled }`）——**不污染核心 Unit 定义**；
 * 同一阵营多颗球各存各的，互不覆盖。读写只走 `motion.ts` 的 ballStateOf 等函数。
 *
 * 「速度」= 移动力本身：`speed` 就是这条球的移动力（`modifyMove` 钩子把兵的 move 覆盖成它）；
 * 每撞一次 `speed *= 2`（越跑越快），所以下一回合就能多走几格；`doubled` 只数「本回合」撞了几次
 * （上限 3），回合开始清零——速度本身不回落。 */
/** 单位沙盒里的键：弹力球自己的属性对象 */
export const BOUNCY_STATE_KEY = 'bouncy-ball';

/** 弹力球兵种定义（落地上变成的单位） */
export const BOUNCY_BALL_UNIT_DEF: UnitTypeDef = {
  id: BOUNCY_BALL_UNIT,
  name: BOUNCY_BALL_UNIT_NAME,
  short: '球',
  era: 1,
  category: 'combat',
  cost: 0,
  move: BOUNCY_BALL_MOVE,
  atk: 0,
  armor: 0,
  maxHp: 40,
  range: 1,
  burst: 1,
  vision: 3,
  summonedOnly: true,
  /* 独立阵营 + 单兵 AI（球横冲直撞时由 `@bouncy-ball` 席位 + 单兵 AI 控制） */
  seat: { key: BOUNCY_BALL_SEAT_KEY, name: BOUNCY_BALL_SEAT_NAME },
  aiAutonomy: 1,
  aiProfile: BOUNCY_BALL_AI_PROFILE,
  traits: { 'containment:anomaly': BOUNCY_BALL_ANOMALY_ID },
  abilities: [
    BOUNCY_INDESTRUCTIBLE_ABILITY,
    BOUNCY_SWIFT_ABILITY,
    BOUNCY_ELASTIC_ABILITY,
    BOUNCY_PICKABLE_ABILITY,
    BOUNCY_IMPACT_ABILITY,
  ],
};

/**
 * 弹力球物品定义（双形态：`unitForm` 指向兵种 `bouncy-ball`，放出来是单位）。
 * 不占槽、被动生效（带上就有「扔」的技能）。
 */
export const BOUNCY_BALL_ITEM: ItemDef = {
  id: BOUNCY_BALL,
  name: BOUNCY_BALL_NAME,
  summary:
    '落在地上会变成一个「弹力球」单位：每回合朝一个方向直线运动（速度就是它的移动力，基础 2 格，' +
    '除高山 / 台地 / 单位 / 城市外所有地形每步消耗 1，斜向一步 2），撞到东西会镜面反射并让速度翻倍' +
    '（每回合最多 3 次，越跑越快），撞击单位或城市造成速度²的物理伤害。' +
    '相邻的任何单位都能把它拾取进背包；持有它的单位可以朝某个方向把它扔出去。',
  owner: CONTAINMENT_ID,
  slot: SLOT_ANOMALY,
  activate: 'passive',
  visible: 'always',
  unitForm: { type: BOUNCY_BALL_UNIT, onRelease: 'unit' },
  traits: { 'containment:anomaly': BOUNCY_BALL_ANOMALY_ID },
  /* 持有者获得「扔」技能（能力带 skills） */
  ability: BOUNCY_THROW_ABILITY,
};
