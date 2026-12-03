/**
 * 航天员 —— 唯一能在真空里正常干活的人。
 *
 * 他和其他兵的区别只有一条：**不受「恶劣外空环境」影响**。
 * 别人在月面上护甲 ÷5、移动减半，他按原值算。这一条就够让他成为
 * 登月和守站的必需品——而不是靠"攻击力更高"这种数值差。
 *
 * 未来「有些舱段需要航天员在旁边才能工作」，那套判定等舱段做出来再接；
 * 这一版只做单位本身。
 *
 * 为什么放在基础包：登月本来就要有人去守，只开「太空时代」的局也需要他。
 * 维生仓才是太空战争的东西（那是空间站舱段）。
 */

import type { UnitTypeDef } from '../types.ts';
import { registerHazardExempt } from '../hazard.ts';
import { SPACE_HAZARD } from './space-hazard.ts';

export const ASTRONAUT_ID = 'astronaut';
export const SPACE_ENGINEER_ID = 'space_engineer';

export const ASTRONAUT: UnitTypeDef = {
  id: ASTRONAUT_ID,
  name: '航天员',
  short: '航',
  era: 5,
  category: 'combat',
  cost: 220,
  move: 2,
  atk: 3,
  armor: 2,
  maxHp: 24,
  range: 1,
  vision: 2,
  /*
   * 不写 `campOnly`：军营的白名单是空的（=不设限），所以它会自动出现在
   * 兵营的产品线上，和民兵、建筑队一个路子，不用另外挂产兵点。
   */
  /* 能值班：站在舱段旁边，那座舱才工作（判定见 `station.ts` 的 `isStaffed`） */
  staffs: true,
};

/**
 * 航天工程师：航天员的**加强版值班兵**。
 *
 * 和航天员的关系，一句话：**同样的值班能力，多一圈修复光环，但没有战斗力**。
 *
 * 数值上是照着「工程兵」（信息化包 6 代，5 攻 / 4 甲 / 32 血）做的：
 * 造价一样 300、攻击 6（高 1）、血 36（高 4，因为他要进真空干活）。
 * 那 4 点血就是"外空"的溢价，其余一分不加——他是辅助，不是打手。
 *
 * 修复光环（半径 2，只治建筑）在 `space-age.ts` 的钩子里，见那里的说明。
 */
export const SPACE_ENGINEER: UnitTypeDef = {
  id: SPACE_ENGINEER_ID,
  name: '航天工程师',
  short: '航工',
  era: 6,
  category: 'combat',
  cost: 300,
  move: 2,
  atk: 6,
  armor: 4,
  maxHp: 36,
  range: 2,
  vision: 3,
  /* 能值班：和航天员一样（判定见 `station.ts` 的 `isStaffed`） */
  staffs: true,
};

/*
 * 豁免：只对「恶劣外空环境」这条生效——以后别的环境（辐射、毒雾）不该被宇航服一起免掉。
 *
 * 这一类兵（航天员、工程师，以后还有突击队/空降师/空天军）都该免疫，
 * 所以按名单判，而不是按"是不是航天员"。
 */
const HAZARD_IMMUNE = new Set([ASTRONAUT_ID, SPACE_ENGINEER_ID]);
registerHazardExempt((_s, unit, h) => h.id === SPACE_HAZARD.id && HAZARD_IMMUNE.has(unit.type));
