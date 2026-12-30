/**
 * 第 25 只收容物「死境之门」—— **异空间类收容物**。
 *
 * 口径（作者定，详见 docs/PLAN-CONTAINMENT-DEATH-GATE-2026-12-26.md）：
 *   · 死境之门 / 生门 / 黑色人影 **三种单位同属一个席位** `@death-gate`（同席 = 同队不互打；
 *     这个席位**占回合**——黑色人影要有自己的回合才能移动、攻击）；
 *   · **死境之门** = 地球上的建筑单位（同时最多 1 扇），每隔随机 30~40 圈生成一扇；
 *     走到它**相邻格**的**任何非 `@death-gate` 席位**单位 → 被传进死境；
 *   · **生门** = 死境里的建筑单位（4~8 个）。走到它相邻格的**本席位**单位 → 直接传回地球
 *     死境之门旁；**非本席位**单位站在相邻格 → 该单位「动作」里多两个动作：**传送** / **关闭生门**；
 *   · **黑色人影** = 衍生物单位。常态隐形（出手后现形）；
 *     攻击**命中** → 自己背包放一颗**心脏** + 被命中者获得负面状态**「心脏缺失」**
 *     （每回合 200 点无视护甲伤害，持续 10 回合）；**不主动攻击**带「心脏缺失」的单位；
 *   · **死境** = 异空间图（`SpaceDef`）：进场时建（建图 = 进场）；平原 + 高山，
 *     **中央 3×3 是一块『巢穴』地形**（黑色、属性同平原）；建图时随机摆 4~8 个生门；
 *   · **心脏** = 物品（不占槽）：被玩家捡走时「使用」= 销毁，无其他效果；
 *     在**「死境之门」席位的 turn 末**，**尽可能消耗所有在死境中央 3×3 地面上的心脏**，
 *     在死境随机空地生成**等量**黑色人影；
 *   · 每个一圈结束（`onRoundEnd`）若死境里完全没有黑色人影 → 随机位置补生 1 只；
 *   · **摧毁联动**：死境之门被摧毁 → 删掉所有生门；生门被摧毁/关闭 → 若生门全没了 → 死境之门也消失。
 *   · 机制全部挂在**能力**上（夺取心脏 / 心脏缺失 / 常态隐形 / 巢穴结算），方便以后设信息深度。
 *
 * 数据存在 `state.custom['death-gate:...']` 与 `board.custom['death-gate:...']`，**不改存档形状**。
 */
import type { UnitTypeDef } from '../../types.ts';
import { CONTAINMENT_ID } from '../constants.ts';

/** 收容物 id（= 图 id = 席位 key 去掉 `@`） */
export const DEATH_GATE = 'death-gate';

/** 席位 key：死境之门 / 生门 / 黑色人影 三种单位同席 */
export const DEATH_GATE_SEAT = '@death-gate';
/** 席位显示名 */
export const DEATH_GATE_SEAT_NAME = '死境之门';

/** 死境这张图的 id（= 收容物 id） */
export const DEATH_REALM_BOARD = DEATH_GATE;

/** 三种兵种的 id */
export const DEATH_GATE_DOOR = 'death-gate-door';
export const DEATH_GATE_SPAWN = 'death-gate-spawn';
export const BLACK_FIGURE = 'black-figure';

/** 巢穴地形 id（死境中央 3×3） */
export const DEATH_NEST = 'death-nest';

/** 心脏物品 id */
export const HEART_ITEM = 'death-heart';

/** 「心脏缺失」状态 id */
export const HEART_MISSING_STATUS = 'heart-missing';

/** 心脏缺失：每回合伤害（无视护甲）、持续回合数 */
export const HEART_MISSING_DAMAGE = 200;
export const HEART_MISSING_TURNS = 10;

/* 能力 id —— 机制挂能力上（做成能力方便以后设信息深度和裁决） */
export const ABILITY_TAKE_HEART = 'death-gate-take-heart';
/** 「死境之门」建筑身份能力 id */
export const ABILITY_DOOR = 'death-gate-door';
/** 「生门」建筑身份能力 id */
export const ABILITY_SPAWN = 'death-gate-spawn';
export const ABILITY_HEART_MISSING = 'death-gate-heart-missing';
export const ABILITY_BLACK_FIGURE_HIDDEN = 'death-gate-black-figure-hidden';
export const ABILITY_NEST_SETTLE = 'death-gate-nest-settle';
/** 在建死境之门/生门时参与「生成单位前」的信息深度裁决（被现实稳定光环覆盖就挡） */
export const ABILITY_MAKE_DOOR = 'death-gate-make-door';
/** 传送时参与「位移前」的信息深度裁决（与空间抗性 / 现实稳定光环冲突） */
export const ABILITY_TELEPORT = 'death-gate-teleport';

/**
 * 几条能力的信息深度（作者定）：
 *   · 夺取心脏 / 心脏缺失 / 巢穴结算 / 隐形 / 建门 / 传送 = 77；
 *   · 「使用心脏」（销毁心脏）深度 0（就是销毁，不参与裁决）。
 * 只改这里。
 */
export const DEATH_GATE_DEPTH = 77;
/** 「使用心脏」的深度（作者定 0：就是销毁心脏） */
export const HEART_USE_DEPTH = 0;

/** 死境图的边长（跟地球一样大，留个常量方便调） */
export const DEATH_REALM_SIZE = 24;
/** 巢穴 3×3 的边长 */
export const NEST_SIZE = 3;
/** 生门个数范围（随机 4~8） */
export const SPAWN_MIN = 4;
export const SPAWN_MAX = 8;

/** 死境之门生成的圈数范围（随机 30~40 圈） */
export const DOOR_MIN_ROUNDS = 30;
export const DOOR_MAX_ROUNDS = 40;

/** 黑色人影数值（生命 30、护甲 30、移动力 8、视野 9、攻击次数 2、射程 1；攻击力 66） */
export const BLACK_FIGURE_ATK = 66;
export const BLACK_FIGURE_HP = 30;
export const BLACK_FIGURE_ARMOR = 30;
export const BLACK_FIGURE_MOVE = 8;
export const BLACK_FIGURE_VISION = 9;
export const BLACK_FIGURE_BURST = 2;
export const BLACK_FIGURE_RANGE = 1;

/** `state.custom` 键：下一扇死境之门在第几圈出现 */
export const DOOR_NEXT_KEY = 'death-gate:doorNext';
/** `state.custom` 键：死境之门最近一次生成的圈数 */
export const DOOR_LAST_KEY = 'death-gate:doorLast';
/** `board.custom` 键：死境图（巢穴中心 {x,y}） */
export const NEST_CENTER_KEY = 'death-gate:nestCenter';
/** `unit.custom` 键：这扇门是不是死境之门 / 生门（方便判断） */
export const DOOR_KIND_KEY = 'death-gate:doorKind';

/** 死境之门兵种定义：建筑（不会动），能被打碎 */
export const DEATH_GATE_DOOR_DEF: UnitTypeDef = {
  id: DEATH_GATE_DOOR,
  name: '死境之门',
  short: '门',
  era: 1,
  category: 'building',
  cost: 0,
  move: 0,
  atk: 0,
  armor: 10,
  maxHp: 80,
  range: 0,
  burst: 1,
  vision: 5,
  summonedOnly: true,
  seat: { key: DEATH_GATE_SEAT, name: DEATH_GATE_SEAT_NAME },
  traits: { 'containment:anomaly': DEATH_GATE },
  abilities: [ABILITY_DOOR],
};

/** 生门兵种定义：建筑（不会动），能被打碎 / 被关闭 */
export const DEATH_GATE_SPAWN_DEF: UnitTypeDef = {
  id: DEATH_GATE_SPAWN,
  name: '生门',
  short: '生',
  era: 1,
  category: 'building',
  cost: 0,
  move: 0,
  atk: 0,
  armor: 10,
  maxHp: 80,
  range: 0,
  burst: 1,
  vision: 5,
  summonedOnly: true,
  seat: { key: DEATH_GATE_SEAT, name: DEATH_GATE_SEAT_NAME },
  traits: { 'containment:anomaly': DEATH_GATE },
  abilities: [ABILITY_SPAWN],
};

/** 黑色人影兵种定义：衍生物单位（同席位），常态隐形、出手后现形 */
export const BLACK_FIGURE_DEF: UnitTypeDef = {
  id: BLACK_FIGURE,
  name: '黑色人影',
  short: '影',
  era: 1,
  category: 'combat',
  cost: 0,
  move: BLACK_FIGURE_MOVE,
  atk: BLACK_FIGURE_ATK,
  armor: BLACK_FIGURE_ARMOR,
  maxHp: BLACK_FIGURE_HP,
  range: BLACK_FIGURE_RANGE,
  burst: BLACK_FIGURE_BURST,
  vision: BLACK_FIGURE_VISION,
  summonedOnly: true,
  aiAutonomy: 1,
  aiProfile: 'death-gate-black-figure',
  seat: { key: DEATH_GATE_SEAT, name: DEATH_GATE_SEAT_NAME },
  abilities: [ABILITY_TAKE_HEART, ABILITY_BLACK_FIGURE_HIDDEN],
  traits: { 'containment:anomaly': DEATH_GATE },
};

/** 收容物标识：这只收容物全部形态共用 */
export const DEATH_GATE_ANOMALY = DEATH_GATE;

/** 供别处（排版 / 规则书）用：收容包 id */
export const DEATH_GATE_OWNER = CONTAINMENT_ID;
