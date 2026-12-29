/**
 * 第 18 只收容物「现实稳定锚」的常量与数据。
 *
 * 三种形态（同一只收容物，`traits['containment:anomaly']` 归并键相同 `'reality-anchor'`）：
 *   · **建筑 `reality-anchor`**「现实稳定锚」：可建造的建筑；被打死后进入**废墟**（中立：`owner=null`，
 *     走上去可重建）；带「现实稳定光环」初始信息深度 90（可提升）、半径 2；
 *   · **可移动形态 `reality-anchor-cart`**「可移动现实稳定锚」：建筑用技能「装车」变过来
 *     （移动力 3、陆地单位、光环半径 1），也有技能变回建筑；
 *   · **物品 `personal-reality-anchor`**「单兵现实稳定锚」：单位携带后获得半径 1 的同款光环。
 *
 * 光环：初始信息深度 90（2026-12-25 由 100 改 90，可花钱提升）；
 * **光环内所有信息深度 >0 且 < 该锚当前深度 的机制被无效化**；深度 0（普通攻击/普通状态……）照常生效。
 */
import type { ItemDef, UnitTypeDef } from '../../types.ts';
import { SLOT_ANOMALY } from '../../items.ts';
import { CONTAINMENT_ID } from '../constants.ts';

/** 归并键（三种形态共用） */
export const REALITY_ANCHOR_ANOMALY_ID = 'reality-anchor';

/** 建筑兵种 id */
export const REALITY_ANCHOR = 'reality-anchor';
/** 可移动形态兵种 id */
export const REALITY_ANCHOR_CART = 'reality-anchor-cart';
/** 物品 id */
export const PERSONAL_ANCHOR = 'personal-reality-anchor';

export const REALITY_ANCHOR_NAME = '现实稳定锚';
export const REALITY_ANCHOR_CART_NAME = '可移动现实稳定锚';
export const PERSONAL_ANCHOR_NAME = '单兵现实稳定锚';

/** 光环能力 id（三条各管一种半径，初始信息深度都是 90） */
export const ANCHOR_AURA_ABILITY = 'reality-anchor-aura';
export const ANCHOR_CART_AURA_ABILITY = 'reality-anchor-cart-aura';
export const PERSONAL_ANCHOR_AURA_ABILITY = 'personal-reality-anchor-aura';

/** 光环信息深度（初始 90；2026-12-25 用户定，原 100 → 90） */
export const ANCHOR_AURA_DEPTH = 90;
/** 光环半径：建筑 2 / 可移动 1 / 单兵物品 1 */
export const ANCHOR_AURA_RADIUS = 2;
export const ANCHOR_CART_AURA_RADIUS = 1;
export const PERSONAL_ANCHOR_AURA_RADIUS = 1;

/** 收容物席位 key（历史上用过的 `@reality-anchor`；2026-12-25 用户定「现实稳定锚不要有自己的阵营」→
 *  现在不再用它来开席，只留作常量/测试引用。） */
export const ANCHOR_SEAT_KEY = '@reality-anchor';
export const ANCHOR_SEAT_NAME = '现实稳定锚';

/** custom 键：废墟状态（`true` = 已成废墟） */
export const ANCHOR_RUINED_KEY = 'reality-anchor:ruined';

/** 建筑 / 可移动形态的单兵 AI profile（不主动攻击：建筑原地守着、车不动） */
export const ANCHOR_AI_PROFILE = 'reality-anchor-hold';

/** 单位动作 id：「装车」与「变成建筑」 */
export const ANCHOR_ACT_PACK = 'anchor:pack';
export const ANCHOR_ACT_UNPACK = 'anchor:unpack';
/** 单位动作 id：提升信息深度（2026-12-25：花 5×n 金币，深度 +5，可一回合多次） */
export const ANCHOR_ACT_UPGRADE = 'anchor:upgrade';
/** 单位动作 id：制造单兵现实稳定锚（建筑形态专用，2026-12-25：花 500 金，
 *  放到相邻格子的单位背包里；相邻格没人就丢到空陆地上） */
export const ANCHOR_ACT_CRAFT = 'anchor:craft';
/** 制造一件单兵现实稳定锚的固定花费 */
export const ANCHOR_CRAFT_COST = 500;

/** 锚自己的深度记在 `custom[ANCHOR_DEPTH_KEY]`（不写 = 默认 ANCHOR_AURA_DEPTH）：
 *  · 建筑 / 可移动形态：`Unit.custom['reality-anchor:depth']`（装车 / 变回建筑保留；
 *    两者共用同一个 custom，所以「装车后的可移动状态深度和母体相同」天然成立）；
 *  · 单兵物品：`ItemInstance.custom['reality-anchor:depth']`（制造时写入母体深度；
 *    此前生产出来的物品不变 —— 旧实例上没有这个键就按默认初始深度算）。
 *  深度 0 或没写 = 初始深度 ANCHOR_AURA_DEPTH（向后兼容）。 */
export const ANCHOR_DEPTH_KEY = 'reality-anchor:depth';
/** 每次提升增加多少深度 */
export const ANCHOR_DEPTH_STEP = 5;
/** 提升花费 = ANCHOR_DEPTH_COST_PER × 提高前的深度 */
export const ANCHOR_DEPTH_COST_PER = 5;

/** 建筑兵种定义：可建造（`builds` 里由工程队学会它）；不会动；光环半径 2 */
export const REALITY_ANCHOR_DEF: UnitTypeDef = {
  id: REALITY_ANCHOR,
  name: REALITY_ANCHOR_NAME,
  short: '锚',
  era: 1,
  category: 'building',
  cost: 150,
  move: 0,
  atk: 0,
  armor: 6,
  maxHp: 120,
  range: 0,
  burst: 1,
  vision: 6,
  /* 可建造：只要造它的工程队学会了它（`builds` 里出现 id）；收容包不负责「谁学」这个细节，
   * 先用 `summonedOnly: false` + `cost`。具体能不能在常规对局里造由作者的关卡/规则定。 */
  summonedOnly: false,
  /* **不写 `seat`**（2026-12-25 用户定：**不要有自己的阵营**）——现实稳定锚进场时**不是独立阵营**，
   * 而是**归「离它最近的非收容物阵营的单位或城市」那一方**（见 `reality-anchor/placement.ts` 的
   * `anchorOwnerNearest`，在 `onUnitSpawned` 里定）；没有一个非收容物阵营可归时退回当前方/放它的那一方。 */
  abilities: [ANCHOR_AURA_ABILITY],
  traits: { 'containment:anomaly': REALITY_ANCHOR_ANOMALY_ID },
};

/** 可移动形态：移动力 3、陆地单位、光环半径 1（「装车」变来、可「变回建筑」） */
export const REALITY_ANCHOR_CART_DEF: UnitTypeDef = {
  id: REALITY_ANCHOR_CART,
  name: REALITY_ANCHOR_CART_NAME,
  short: '车',
  era: 1,
  category: 'combat',
  cost: 0,
  move: 3,
  atk: 0,
  armor: 4,
  maxHp: 60,
  range: 0,
  burst: 1,
  vision: 6,
  summonedOnly: true,
  /* 不写 seat（同建筑：不有自己的阵营；进场归最近的非收容物阵营） */
  abilities: [ANCHOR_CART_AURA_ABILITY],
  traits: { 'containment:anomaly': REALITY_ANCHOR_ANOMALY_ID },
};

/** 单兵现实稳定锚：不占槽、被动；携带者获得半径 1 的同款光环 */
export const PERSONAL_ANCHOR_ITEM: ItemDef = {
  id: PERSONAL_ANCHOR,
  name: PERSONAL_ANCHOR_NAME,
  summary: `携带后获得一个半径 1 格的光环：光环内所有信息深度大于 0 且小于光环深度（初始 ${ANCHOR_AURA_DEPTH}，可提升）的机制被无效化。`,
  owner: CONTAINMENT_ID,
  slot: SLOT_ANOMALY,
  activate: 'passive',
  visible: 'always',
  ability: PERSONAL_ANCHOR_AURA_ABILITY,
  traits: { 'containment:anomaly': REALITY_ANCHOR_ANOMALY_ID },
};
