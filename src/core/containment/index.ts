/**
 * 「收容」扩展包 —— 装配车间。
 *
 * 这个文件**不含任何业务逻辑**：只负责把各收容物（`statue/`，以后加 `other/<名字>/`）
 * 和包级工具（`common/`、`constants.ts`）拼成 `CONTAINMENT`（`Expansion` 对象）。
 * 详见 `./README.md`。
 */
import type { Expansion } from '../expansions.ts';
import { CONTAINMENT_ID, PLACEHOLDER_STATUS } from './constants.ts';
import { SUPER_SENSE_ABILITY } from './common/abilities/super-sense.ts';
import { STATUE_MODULE, statueDustTileLines } from './statue/index.ts';
import { STATUE_DUST_RADIUS, STATUE_DUST_DAMAGE, STATUE_DUST_TURNS } from './statue/dust.ts';
import { WAX_MODULE } from './wax/index.ts';
import { WAXING_STATUS_DEF } from './wax/waxing.ts';

export * from './constants.ts';
export * from './statue/index.ts';
export * from './wax/index.ts';
export { SUPER_SENSE, SUPER_SENSE_ABILITY } from './common/abilities/super-sense.ts';

/**
 * 整个「收容」包。
 *
 * `units` / `abilities` / `unitAi` / `marks` 都来自各收容物的 `*_MODULE`；
 * 以后加第二只收容物 = 在这里的数组里加一项。
 */
export const CONTAINMENT: Expansion = {
  id: CONTAINMENT_ID,
  name: '收容',
  // 开局面板那一行（≤30 字，不列名单）
  blurb: '一群可怕的收容物，只在关卡里出现，不能造。',
  // 规则书用的完整说明（面板不印它）
  summary:
    '收容物只能由关卡生成，不进货架、不进选卡池；开在战役模式里没有兵可造。' +
    '它们各有自己的行为（单兵 AI），不能在关卡里被摧毁——要么后果很严重，要么打不死；' +
    '玩家要收容、控制它们，而不是摧毁。',
  scale: 'large',
  statuses: [PLACEHOLDER_STATUS, WAXING_STATUS_DEF],
  /*
   * 各收容物的钩子合在一起（都是纯函数/或钩子：modifyMove / modifyAttacks /
   * onTurnStart / onUnitKilled）。hook 之间按收容物分块检查 type，互不干扰。
   */
  hooks: {
    ...STATUE_MODULE.hooks,
    ...WAX_MODULE.hooks,
    /*
     * ⚠️ 多个收容物都有 `onTurnStart`（雕像：粉末雨结算；蜡像：增殖）——对象展开会把
     * 前一个覆盖掉（踩过：蜡像的 onTurnStart 把粉末雨的顶没了）。这里显式串起来：
     * 每个收容物的 onTurnStart 都跑。
     * 以后哪个钩子被多个收容物共用，也照这个方式串起来（别用 `...A.hooks, ...B.hooks`）。
     */
    onTurnStart: (c) => {
      STATUE_MODULE.hooks.onTurnStart?.(c);
      WAX_MODULE.hooks.onTurnStart?.(c);
    },
    /*
     * 地形卡（点空地看这一格）里补一行「粉末雨」——玩家点格子能知道这格有什么
     *（2026-12-17 用户问的"点格子能不能看到 mark 是什么"）。
     */
    getTilePanelLines: ({ state, x, y }) => statueDustTileLines({ state, x, y }),
  },
  marks: [...STATUE_MODULE.marks, ...WAX_MODULE.marks],
  /*
   * 规则书（`npm run manual`）的补充说明：`## ` 开头是一条小标题，其余是条目
   * （见 build-manual.ts 的 manualNotes 约定）。粉末雨的机制要能在规则书里看到。
   */
  manualNotes: [
    '## 粉末雨（雕像）',
    `雕像被打碎时，会在它倒下的那一格周围 ${STATUE_DUST_RADIUS} 格（曼哈顿距离，菱形）撒下粉末——粉末是**可见**的，双方都看得见。`,
    `**站在**粉末格上的单位（不分敌我，只看它自己所在的那一格）在每个自己方回合开始时受 ${STATUE_DUST_DAMAGE} 点伤害（走护甲）——**雕像不受粉末伤害**。`,
    `粉末留下 ${STATUE_DUST_TURNS} 个粉末主人自己的回合：到期时粉末重新聚合，在**雕像死亡的那一格**（被占则最近的空格）复活一只满血雕像。`,
    '被粉末打死的**普通兵**（非雕像）会原地化作一只**不受玩家控制**的雕像（归原兵的主人）——它只听自己的单兵 AI；被粉末打碎的雕像则不会变出新雕像。',
    '粉末雨只在**粉末主人的回合开始**计时（别的方回合不推进、不复活）。',
    '**粉末不叠加**：后被打碎的雕像产生的粉末会**覆盖**同一格上之前的粉末；被覆盖的前一只雕像的复活流程照常走完。',
  ],
  abilities: [...STATUE_MODULE.abilities, ...WAX_MODULE.abilities, SUPER_SENSE_ABILITY],
  units: [...STATUE_MODULE.units, ...WAX_MODULE.units],
  unitAi: [...STATUE_MODULE.unitAi, ...WAX_MODULE.unitAi],
};
