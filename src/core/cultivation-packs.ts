/**
 * ── 修真扩展包入口（组装车间） ──────────────────────────────
 * 注意：本文件只负责把各个零件拼装成最终的 Expansion 对象。
 * 业务逻辑已经被拆分到了 cultivation/ 目录下，详见 cultivation/README.md。
 * 
 * 架构核心原则：
 * 1. 升级发技能 -> 走 onRankUp 事件广播，绝不反向 import。
 * 2. 一个技能一个文件，数据 + 数值 + 实现在一起（见 cultivation/skills/）。
 * 3. 如果外部模块 import 本文件报错，请检查底部的 re-export 桥接。
 */

import type { Expansion } from './expansions.ts';
import { claimStatuses } from './statuses.ts';

import { 
  SPIRIT_CULTIVATOR, 
  CULTIVATOR, 
  SWORD_CULTIVATOR,
  BODY_CULTIVATOR,
  BLOOD_CULTIVATOR,
  SOUL_CULTIVATOR,
  SERVANT,
  DEACON,
  STEWARD,
  SPIRIT_FIELD,
  SPIRIT_MINE,
  SPIRIT_TOWER,
  SPIRIT_SPRING,
  SECT,
  SCRIPTURE_PAVILION,
  SILENT_PAVILION,
  ALCHEMY_FURNACE,
  FORGE_1,
  FORGE_2,
  FORGE_3,
  ARTIFACT_WOOD,
  ARTIFACT_STONE,
  ARTIFACT_WATER,
  ARTIFACT_FIRE,
  FORMATION_MASTER,
  FORMATION_MASTER_2,
  FORMATION_MASTER_3,
  KILL_FORMATION,
  SEAL_FORMATION,
  TELEPORT_FORMATION,
  GUARD_FORMATION,
  MINE_MOUNTAIN_STONE_BONUS,
  // 召唤物（只能由法术造出来，建造表里没有）
  LING_SHEN,
  CLONE,
  MIAO_MEN,
  HUN_DENG,
} from './cultivation/units.ts';
import { CULTIVATION_ABILITIES } from './cultivation/abilities/index.ts';
import { cultivationRank, setCultivationExp } from './cultivation/progression.ts';
import { SPIRIT_STONE_DEF } from './cultivation/resources.ts';
import { CULTIVATION_HOOKS } from './cultivation/hooks.ts';
import { PILL_ITEMS, pillCarryCap } from './cultivation/pills.ts';
import { BOOK_ITEMS } from './cultivation/spells.ts';
import { ARTIFACT_ITEMS } from './cultivation/artifacts.ts';
import { isCultivatorDef } from './cultivation/identity.ts';
import { spellSlotsOf } from './cultivation/spells.ts';
import type { UnitTypeDef } from './types.ts';
import { SHADOW_DAMAGE } from './cultivation/shadow-world.ts';
import { CULTIVATION_MARK_KINDS } from './cultivation/spell-marks.ts';
import { TOWER_CHARGE_COST, TOWER_BURST_CHARGES } from './cultivation/skills/index.ts';

// 副作用注册：技能/解锁都是模块加载时自注册，必须 import 一次。
// 技能那一侧由 skills/index.ts 统一拉起（每个技能文件 + unlocks），
// 能力解锁已经在 abilities/index.ts 里带进来了。
import './cultivation/skills/index.ts';
import { CULTIVATION_AI_GOALS } from './cultivation/ai-goals.ts';

export const CULTIVATION_PACK: Expansion = {
  id: 'cultivation',
  /*
   * 这个包的状态清单（2026-12-04 状态并表 第 2 步）。
   *
   * 修真包的状态散在 9 个文件里（`spell-statuses.ts` / `legacy-status.ts` /
   * `transfer.ts` / `skills/*.ts`），都是加载时的副作用注册。
   * 这里把 id 列全，`claimStatuses` 会核对"声明的必须真的注册过"——
   * 哪天删了一个状态没删这行，启动就报错，而不是规则书里悄悄少一条。
   */
  statuses: claimStatuses('cultivation', [
    'spell-stun', 'spell-root', 'chill', 'sunder',
    'spell-silence', 'spell-void', 'spell-dai',
    'spell-white', 'spell-equality', 'spell-seal',
    'spell-dream', 'spell-beetle', 'spell-shield',
    // 每条法术自己的状态（2026-12-04 第 6 步后半）
    'spell-ling-mu', 'spell-ti-shu', 'spell-tian-mo', 'spell-yu-feng',
    'spell-zhu-xie', 'spell-wan-zu', 'spell-po-sui', 'spell-tian-wai',
  ]),
  name: '修真',
  blurb: '灵石经济、九重境界突破、法术阵法与炼丹法器。',
  summary:
    '引入灵石资源与十阶修真体系：修士可积累经验突破境界大幅成长，借宗门大殿研习法术、藏经阁修习功法、丹房炼制丹药、炼器炉锻造法器，并依托聚灵阵与守御阵构建高阶修士战线。',
  scale: 'large',
  hooks: CULTIVATION_HOOKS,
  /*
   * 丹药 = 物品（`Unit.items` 里 `slot:'pill'`）。
   * 定义放 `PILL_ITEMS`（`PillDef` 加 `onUse` 钩子 = 原来的 `apply`），
   * 槽位上限按境界算（`3 + ⌊境界/2⌋`）。
   */
  items: [...PILL_ITEMS, ...BOOK_ITEMS, ...ARTIFACT_ITEMS],
  slots: [
    { slot: 'pill', cap: (u) => pillCarryCap(u) },
    /*
     * 藏书 `book` 槽 = 法术位 `⌊境界 ÷ 2⌋`，只给**修士**
     * （法器和宗门大殿/藏经阁不带这个槽；藏经阁书架写在兵种 `slots` 上，这里只给修士）。
     */
    { slot: 'book', cap: (u) => (isCultivatorDef({ id: u.type } as UnitTypeDef) ? spellSlotsOf(u) : 0) },
    /* 识海 `sea`：修士的背包（放法器），不设上限（给个大数） */
    { slot: 'sea', cap: (u) => (isCultivatorDef({ id: u.type } as UnitTypeDef) ? 99 : 0) },
  ],
  /*
   * 兵种的「扩展属性」声明（2026-12-14）。
   *
   * 真元从"能力"改回了"属性"——它本来就是：境界提升给的全是属性，
   * 真元只是当年没有沙盒才被塞进 abilities 的。
   *
   * 数据存在兵种定义的 `traits['cultivation:trueDamage']`（修士都写 0），
   * 这里声明"trueDamage 这个键归我提供"，核心就能通过
   * `unit-stats.ts` 问出来，而**不需要认识"真元"这个词**。
   *
   * 只有修真用到它，非修士不写这个键（缺省当 0）。
   */
  unitStats: {
    keys: ['trueDamage'],
    get: (def, key) => def.traits?.[`cultivation:${key}`],
  },
  abilities: CULTIVATION_ABILITIES,
  // 产业链目标：灵田 → 宗门 → 藏经阁 → 研发（见 cultivation/ai-goals.ts）
  aiGoals: CULTIVATION_AI_GOALS,
  // 法术留下的场（火海、刀山）。引擎负责可见性与次数，见 cultivation/spell-marks.ts
  marks: CULTIVATION_MARK_KINDS,
  /*
   * 阴影乱流的定义归修真包（2026-12-20，R1 / A 步：以前写死在核心的
   * `FOREIGN_TERRAIN_DEFS`）。`owner` 用扩展 id `'cultivation'`。
   *
   * 字符是 `?`：`s` 已经被浅流占了（2026-12-03 收表时发现的冲突，见
   * 原 `FOREIGN_TERRAIN_DEFS` 注释）。
   */
  terrainDefs: [
    {
      id: 'shadow',
      name: '阴影乱流',
      cost: 2,
      def: 0,
      height: 0,
      vision: 0,
      char: '?',
      note: '世界阴面唯一的地貌：站上去每回合被撕掉一段血。',
      boards: ['shadow'],
      owner: 'cultivation',
      surface: true,
      passage: 'ground',
      /*
       * 阴影乱流的副作用（2026-12-20 R1 / E 步）：站上去的单位，在每个自己的
       * 回合开始被撕掉 SHADOW_DAMAGE 点血（真伤、不吃护甲）——原来写在
       * `cultivation/hooks.ts` 的 onTurnStart 里手扫单位，现在归地形定义自己。
       * 引擎在「当前玩家的回合开始」扫脚下地形有 `hooks.onTurnStart` 的单位，
       * 所以每个单位每轮挨一次（跟 round 走，不是行动序号 turn）。
       */
      hooks: {
        onTurnStart: ({ state, unit, api }) => {
          if (!unit) return;
          const name = api.utype(state, unit.type)?.name ?? unit.type;
          api.hurt(state, unit, SHADOW_DAMAGE, {
            attrition: true,
            logText: `阴影乱流撕扯：${name} 受到 ${SHADOW_DAMAGE} 点伤害`,
          });
        },
      },
    },
  ],
  units: [
    CULTIVATOR, 
    SWORD_CULTIVATOR, 
    // 体修：第二个"能修炼的战斗流派"，靠金刚不坏硬抗（见 abilities/body-ward.ts）
    BODY_CULTIVATOR,
    // 魔修：靠「血祭」炼化生灵升级，打坐只给 1 点、历练转化只有 0.5 倍（见 skills/blood-rite.ts）
    BLOOD_CULTIVATOR,
    // 魂修：化灵之后不吃灵体削弱（判据在 identity.ts 的 SOUL_MASTER_IDS）
    SOUL_CULTIVATOR,
    SPIRIT_CULTIVATOR,
    SERVANT, 
    DEACON,
    // 管事是三代炼器炉的建造者（仆役 → 执事 → 管事）
    STEWARD,
    SPIRIT_FIELD, 
    SPIRIT_MINE,
    SPIRIT_TOWER,
    // 灵泉：四代支援建筑，主动技能「泉涌」；同时是寒水镜在没有水的地图上的备用产地
    SPIRIT_SPRING,
    // 宗门大殿：2×2，靠相邻的修士招募弟子（灵石）并传承（打坐加成）
    SECT,
    // 藏经阁：只能贴着自家宗门，给本阵营 +2 研发额度，修士在这学法术
    SCRIPTURE_PAVILION,
    // 静心阁：和藏经阁对称，贴着宗门建；修士在这忘掉法术、腾出法术位
    SILENT_PAVILION,
    // 炼丹炉：修士站在旁边才能炼丹药（丹药随身带，见 pills.ts）
    ALCHEMY_FURNACE,
    // 炼器：三档炉子 + 四件法器。法器是 campOnly，城市产线不供（见 units.ts）
    FORGE_1,
    FORGE_2,
    FORGE_3,
    ARTIFACT_WOOD,
    ARTIFACT_STONE,
    ARTIFACT_WATER,
    ARTIFACT_FIRE,
    // 阵法：阵师是唯一建造者，三个时代的白名单递增（见 units.ts）
    FORMATION_MASTER,
    FORMATION_MASTER_2,
    FORMATION_MASTER_3,
    KILL_FORMATION,
    SEAL_FORMATION,
    TELEPORT_FORMATION,
    GUARD_FORMATION,
    // 族 8 的召唤物（cost 0，只能由法术造出来）
    LING_SHEN,
    CLONE,
    MIAO_MEN,
    HUN_DENG,
  ],
  resources: [SPIRIT_STONE_DEF],
  // 下面几条都只活在钩子里（配置表没有对应字段），规则书靠这里才能印全。
  manualNotes: [
    `灵矿每相邻一座高山，额外产出 ${MINE_MOUNTAIN_STONE_BONUS} 灵石（四方向，不含斜角）。`,
    `散灵台基础攻击次数为 0：必须先花 ${TOWER_CHARGE_COST} 灵石「释放灵气」，才有 ${TOWER_BURST_CHARGES} 次开火机会，` +
      `而且那几发是在**对手回合开始、建筑反应射击**（清场射击）时打出去的，不是在自己回合里点。`,
  ],
};

export { cultivationRank, setCultivationExp };

export {
  getAgingYears,
} from './cultivation/progression.ts';