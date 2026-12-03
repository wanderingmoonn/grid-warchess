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
import { TURN_START } from '../ability-hooks.ts';
import { boardIdOf } from '../board.ts';
import { distBetweenUnits } from '../query.ts';

import type { AbilityDef } from '../abilities.ts';

export const ASTRONAUT_ID = 'astronaut';
export const SPACE_ENGINEER_ID = 'space_engineer';
export const SPACE_TROOPER_ID = 'space_trooper';
export const ORBITAL_TROOPER_ID = 'orbital_trooper';
export const ORBITAL_GUARD_ID = 'orbital_guard';

/**
 * 「宇航服」能力：免疫恶劣外空环境。
 *
 * 为什么放在这里而不是 `abilities.ts`：只有太空包用得到它。
 * `test-rules` 里那条"能力各归各家"就是守这件事的。
 *
 * **效果在哪里读**：`hazard.ts` 的 `hazardFor` —— 它看的是能力名，
 * 不是兵种 id。所以以后新加一个航天兵种，只要在 `abilities` 里写上
 * `'spacesuit'` 就自动免疫，**不用改任何判定**。
 */
export const SPACESUIT_ABILITY: AbilityDef = {
  id: 'spacesuit',
  name: '宇航服',
  summary: '免疫「恶劣外空环境」：在月球与空间站上，护甲不被除以 5、移动也不减半。',
  group: 'support',
};

/**
 * 「随军技师」能力：站在空间站舱段旁边（上下左右一格），那座舱才算有人管。
 *
 * **效果在哪里读**：`station.ts` 的 `isStaffed`。
 * 无人值守的舱段完全不工作（不产金、不加甲、不放技能）——不是效率降低，
 * 是彻底停摆。所以对空间站来说，这个能力就是"电力的另一半"。
 */
export const CREW_STATION_ABILITY: AbilityDef = {
  id: 'crew-station',
  name: '随军技师',
  summary: '站在空间站舱段旁边（上下左右一格内），那座舱就算有人在管，才会产金、加甲、放技能。',
  group: 'support',
};

/**
 * 「舱段维修」能力：半径 2 内的**建筑**每回合自动回血。
 *
 * ── 三个刻意的取舍 ──────────────────────────────────────────────
 *
 * 1. **不治单位，只治建筑。** 它叫"维修"，治的是舱段和甲板。
 *    连人一起治的话，一个工程师就成了治疗光环，和他"辅助"的定位不符。
 *
 * 2. **不看 `canBeHealed`。** 那套默认排除"机械单位"，而舱段正是机械——
 *    照抄治疗光环的写法，会出现"一个都治不了"这种最难查的空转。
 *    这里自己判：`hp > 0 && hp < maxHp` 就够了。
 *
 * 3. **只在本图内找目标。** 半径按图算（`distance` 在不同图返回无穷），
 *    否则地球上的工程师会给月球的舱段回血。
 */
export const HULL_REPAIR_ABILITY: AbilityDef = {
  id: 'hull-repair',
  name: '舱段维修',
  summary: '每回合开始时，半径 2 内的友方建筑各恢复 10% 生命上限。只修建筑，不治人。',
  group: 'support',
  hooks: {
    onTurnStart: [
      {
        stage: TURN_START.aura,
        apply: (c) => {
          const self = c.self;
          const board = boardIdOf(self);
          let healed = 0;
          for (const t of c.state.units) {
            if (t.owner !== self.owner || t.id === self.id) continue;
            if (boardIdOf(t) !== board) continue;
            const def = c.state.unitTypes[t.type];
            // 只修建筑（舱段都是 `category: 'building'`）
            if (def?.category !== 'building') continue;
            if (t.hp <= 0 || t.hp >= def.maxHp) continue;
            // `distBetweenUnits` 在不同图之间返回无穷，所以不用再判一次图
            if (distBetweenUnits(c.state, self, t) > REPAIR_RADIUS) continue;
            t.hp = Math.min(def.maxHp, t.hp + Math.max(1, Math.ceil(def.maxHp * 0.1)));
            healed += 1;
          }
          if (healed > 0) {
            const name = c.state.unitTypes[self.type]?.name ?? '维修';
            c.api.pushLog(c.state, c.owner, `${name} 修好了 ${healed} 座建筑`);
          }
        },
      },
    ],
  },
};

/** 维修半径（格） */
const REPAIR_RADIUS = 2;

/**
 * 「太空步」能力：能走进**虚空**，一步算一点。
 *
 * 虚空本来是"不可通行"（`config.ts` 的 `terrainCost.void = 99`），
 * 这条能力让那道闸对它放行。**效果在 `rules.ts` 的 `stepCostInto` 里读**：
 * 那里的 `TERRAIN_STEP_ONE` 表把 `void` 映射到 `'void-walk'`。
 *
 * 为什么不做成 `modifyStepCost` 扩展钩子：那个钩子排在 `base >= 99`
 * 之后，拿到手永远是 99，改价救不了"根本不许进"的地形。
 *
 * 注意它只管**走得进**，不管别的：虚空上有没有掩体是地形表的事（`void: 0`）。
 */
export const VOID_WALK_ABILITY: AbilityDef = {
  id: 'void-walk',
  name: '太空步',
  summary: '能走进虚空格，每格消耗 1 点移动力。虚空没有掩体（防御加成 0）。',
  group: 'move',
};

/**
 * 太空突击队：能走进**虚空**的突击兵。
 *
 * 数值位置（见设计文档 `三·五` 的逐项对比）：
 *   · 攻击 34 = 信息化包「察打无人机」的水平，不是「特种部队」（56）的水平
 *   · 射程 3、视野 5 —— 他是**贴身穿插**的兵，不是远程
 *   · 血 52、护甲 6 —— 撑得住一次遭遇，但进不了正面战场
 *
 * 强项就一条：**别人过不去的虚空，他能过去**。所以其他三项都压着。
 */
export const SPACE_TROOPER: UnitTypeDef = {
  id: SPACE_TROOPER_ID,
  name: '太空突击队',
  short: '突',
  era: 6,
  category: 'combat',
  cost: 380,
  move: 4,
  atk: 34,
  armor: 6,
  maxHp: 52,
  range: 3,
  vision: 5,
  /*
   * 突击队不值班（他不是技师），也不修舱段——带这两条等于白送辅助能力。
   * 宇航服是必须的：他干的就是"钻进外空打一架"。
   */
  abilities: [SPACESUIT_ABILITY.id, VOID_WALK_ABILITY.id],
};

/**
 * 轨道空降师：能把自己从空间站空投到下方星球的一格。
 *
 * ── 数值怎么来的 ─────────────────────────────────────────
 *
 * 对标 7 代**装甲满配**（「砧」主战型：314 攻 / 30 甲 / 228 血 / 射程 8 / 移动 6）。
 * 给的是 **50 攻 × 3 次 = 150 总输出**（对方的 48%）。
 *
 * **为什么是 3 次而不是 1 次 150**：设定上他用高斯步枪，连发点射。
 * 总输出不变，但伤害公式是"攻击 − 护甲"、护甲每打一次扣一次——所以
 * **打高甲目标会明显贬值**（打满配「砧」只剩 60，打「塔」是 0）。
 * 这是刻意的克制关系，用户 2026-12-03 明确认可："打不动满配装甲就是设计上的克制。"
 *
 * 其余三项都压着：**移动 4**（靠空降到场，不靠走）、**射程 6**（比 5 代火箭炮低 1）、
 * **视野 5**。
 */
export const ORBITAL_TROOPER: UnitTypeDef = {
  id: ORBITAL_TROOPER_ID,
  name: '轨道空降师',
  short: '空降',
  era: 7,
  category: 'combat',
  cost: 480,
  move: 4,
  atk: 50,
  burst: 3,
  armor: 14,
  maxHp: 140,
  range: 6,
  vision: 5,
  /*
   * 能空降的人当然穿宇航服。
   * 不带「随军技师」——他不是技师；不带「太空步」——走虚空那是 8 代空天军的活。
   */
  abilities: [SPACESUIT_ABILITY.id],
  /*
   * 技能**不在这里挂**（`skills` 空着）。空降技能定义在 `orbital-drop.ts`，
   * 那个文件要 import `rules.ts` / `station.ts`；从兵种表 import 它，会形成
   * `astronaut → orbital-drop → station → expansions → space-age → astronaut`
   * 的循环（2026-12-03 踩过，报 `Cannot access 'EXPANSIONS' before initialization`）。
   * 所以技能在 `space-age.ts` 组装兵种表时补上，见那里的 `withSkills`。
   */
};

/**
 * 轨道空天军：8 代，四件事都能做的那一个。
 *
 * 数值对标 8 代**装甲满配**（「塔」炮击型：744 攻 / 55 甲 / 520 血）；
 * 给的是 **140 攻 × 3 次 = 420 总输出**（对方的 56%）。
 * 每击 140 够高，扣掉「塔」的 55 甲还剩 85 —— 三发共 255，
 * 打不动但打得疼，这就是用户认可的克制关系。
 *
 * 他独占两条别人没有的能力：
 *   · `void-walk`  走虚空（只有他和太空突击队有）
 *   · `orbital-return` 回轨道（只有他）
 * 加上宇航服、轨道空降，一共四个技能/能力叠在一个人身上。
 */
export const ORBITAL_GUARD: UnitTypeDef = {
  id: ORBITAL_GUARD_ID,
  name: '轨道空天军',
  short: '空天',
  era: 8,
  category: 'combat',
  cost: 760,
  move: 4,
  atk: 140,
  burst: 3,
  armor: 24,
  maxHp: 340,
  range: 6,
  vision: 6,
  /*
   * 宇航服（免疫外空）+ 太空步（走虚空）。
   * 不带「随军技师」——他是战斗单位，不是技师。
   */
  abilities: [SPACESUIT_ABILITY.id, VOID_WALK_ABILITY.id],
  /*
   * 技能在 `space-age.ts` 组装时补上（见那个文件的 `withSkills`），
   * 这里不能 import 技能定义——会绕成循环依赖。
   */
};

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
  /*
   * 两条"身份"能力，不是数值：
   *   · 宇航服：免疫恶劣外空环境（判在 `hazard.ts` 的 `hazardFor`）
   *   · 随军技师：站舱段旁边，那座舱才工作（判在 `station.ts` 的 `isStaffed`）
   *
   * 写成能力而不是兵种字段，规则书会自动印出来，新兵种贴名字就能复用。
   */
  abilities: [SPACESUIT_ABILITY.id, CREW_STATION_ABILITY.id],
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
  /*
   * 和航天员一样的"身份"（宇航服 + 随军技师），外加**舱段维修**：
   * 半径 2 内建筑每回合回 10% 血。这是他比航天员贵的那部分价值。
   */
  abilities: [SPACESUIT_ABILITY.id, CREW_STATION_ABILITY.id, HULL_REPAIR_ABILITY.id],
};

/*
 * 豁免不在这里注册。
 *
 * 2026-12-03 起"免疫外空"由**能力** `spacesuit` 驱动（判在 `hazard.ts`），
 * 所以这里只负责把能力贴到兵种身上。以前是按 id 名单注册，加一个航天兵种
 * 就得改一次名单——现在不用了。
 */
