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
import { ELDER_MODULE } from './elder/index.ts';
import { LIZARD_MODULE } from './lizard/index.ts';
import { DECAY_STATUS_DEF } from './elder/decay.ts';
import { settlePocketDecay, POCKET_BOARD, pocketPulseOf } from './elder/pocket.ts';
import { WAX_PROLIFERATE_TURNS } from './wax/proliferate.ts';
import { mergeHooks } from './common/merge-hooks.ts';
import { assignStatueArt } from './statue/art.ts';
import { assignWaxArt } from './wax/art.ts';
import { CONTAINMENT_MANUAL_UNLOCKS } from './manual-unlocks.ts';

export * from './constants.ts';
export * from './statue/index.ts';
export * from './wax/index.ts';
export * from './elder/index.ts';
export * from './lizard/index.ts';
export { SUPER_SENSE, SUPER_SENSE_ABILITY } from './common/abilities/super-sense.ts';
export {
  CONTAINMENT_MANUAL_UNLOCKS,
  CONTAINMENT_NOTE_GATES,
  CONTAINMENT_TERM_GATES,
  CONTAINMENT_UNIT_GATES,
} from './manual-unlocks.ts';

/**
 * 整个「收容」包。
 *
 * `units` / `abilities` / `unitAi` / `marks` 都来自各收容物的 `*_MODULE`；
 * 以后加第二只收容物 = 在这里的数组里加一项。
 */
/** 收容物兵种集合（生成时给它们各开一个独立席位，2026-12-18 第 3 步） */
const CONTAINMENT_TEAMS = new Set(['statue', 'wax-effigy', 'horror-elder', 'immortal-lizard']);

export const CONTAINMENT: Expansion = {
  id: CONTAINMENT_ID,
  name: '收容',
  // 开局面板那一行（≤30 字，不列名单）
  blurb: '一群可怕的收容物，只在关卡里出现，不能造。',
  // 规则书用的完整说明（面板不印它）
  summary:
    '收容物只能由关卡生成，不进选卡池。' +
    '它们各有自己的行为，玩家要收容、控制它们。',
  scale: 'large',
  statuses: [PLACEHOLDER_STATUS, WAXING_STATUS_DEF, DECAY_STATUS_DEF],
  /*
   * 各收容物的钩子合在一起（都是纯函数/或钩子：modifyMove / modifyAttacks /
   * onTurnStart / onUnitKilled）。hook 之间按收容物分块检查 type，互不干扰。
   */
  hooks: {
    /*
     * 各收容物的钩子**按钩子名合并**（2026-12-17 重构）：同名的**值钩子**（modifyArmor /
     * modifyMove / … 返回新值的）按顺序串——前一个的输出当后一个的输入；同名的**无值钩子**
     * （onTurnStart / onUnitKilled / onUnitDamaged / onStrike…）逐个调用。
     *
     * 以前用对象展开 `{...A, ...B}`：同名会被后一个覆盖（雕像的凝视 modifyMove 被
     * 不灭孽蜥的 modifyMove 顶掉过）。mergeHooks() 之后加新收容物不用再管冲突。
     */
    ...mergeHooks([STATUE_MODULE.hooks, WAX_MODULE.hooks, ELDER_MODULE.hooks, LIZARD_MODULE.hooks]),
    /*
     * ⚠️ 多个收容物都有 `onTurnStart`（雕像：粉末雨结算；蜡像：增殖）——对象展开会把
     * 前一个覆盖掉（踩过：蜡像的 onTurnStart 把粉末雨的顶没了）。这里显式串起来：
     * 每个收容物的 onTurnStart 都跑。
     * 以后哪个钩子被多个收容物共用，也照这个方式串起来（别用 `...A.hooks, ...B.hooks`）。
     */
    onTurnStart: (c) => {
      STATUE_MODULE.hooks.onTurnStart?.(c);
      WAX_MODULE.hooks.onTurnStart?.(c);
      ELDER_MODULE.hooks.onTurnStart?.(c);
      LIZARD_MODULE.hooks.onTurnStart?.(c);
      settlePocketDecay(c.state, c.player);
      // 口袋次元每 10~20 回合把里面非恐怖老人单位随机传回地球（2026-12-17）
      pocketPulseOf(c.state);
    },
    /*
     * 地形卡（点空地看这一格）里补一行「粉末雨」——玩家点格子能知道这格有什么
     *（2026-12-17 用户问的"点格子能不能看到 mark 是什么"）。
     */
    getTilePanelLines: statueDustTileLines,
    /*
     * 恐怖老人在口袋里 → 该玩家看得见口袋次元每一个格子（2026-12-17 用户：给它加个效果）。
     * 按图的额外视野；别的图返回空。
     */
    extraVisionBoard: ({ state, player, board }) => {
      if (board !== POCKET_BOARD) return [];
      const inside = state.units.some(
        (u) => u.type === 'horror-elder' && u.hp > 0 && u.owner === player && (u.board ?? 'earth') === POCKET_BOARD,
      );
      const pb = state.boards?.[POCKET_BOARD];
      if (!inside || !pb) return [];
      const out: number[] = [];
      for (let i = 0; i < pb.w * pb.h; i++) out.push(i);
      return out;
    },
    /*
     * ⚠️ onUnitKilled 雕像（粉末雨铺粉）与恐怖老人（复苏）共用 —— 必须串起来（对象展开会覆盖）。
     */
    onUnitKilled: (c) => {
      STATUE_MODULE.hooks.onUnitKilled?.(c);
      ELDER_MODULE.hooks.onUnitKilled?.(c);
      LIZARD_MODULE.hooks.onUnitKilled?.(c);
    },
    /*
     * ⚠️ onUnitDamaged：蜡像（同化）与不灭孽蜥（无限适应触发）共用 → 串起来。
     */
    onUnitDamaged: (c) => {
      WAX_MODULE.hooks.onUnitDamaged?.(c);
      LIZARD_MODULE.hooks.onUnitDamaged?.(c);
    },
    /*
     * 单位出场（2026-12-17）：上帝模式摆兵 / 关卡摆的雕像、蜡像没有经过 P5/增殖/同化 ——
     * 在这里补美术（没设过才补）。雕像默认随机；蜡像默认随机。
     */
    onUnitSpawned: (c) => {
      const u = c.unit;
      const custom = (u.custom ?? {}) as Record<string, unknown>;
      if (u.type === 'statue') {
        if (custom['statue:artId'] === undefined) assignStatueArt(c.state, u);
      } else if (u.type === 'wax-effigy') {
        if (custom['wax:artId'] === undefined) assignWaxArt(c.state, u, { mode: 'other' });
      }
      /*
       * 收容物独立席位（2026-12-18 第 3.3 步）：
       * 生成时找有没有自己的席位（id = `@<兵种>`），没有就 `addSeat` 开一个，
       * 然后把 owner 改成这个席位——同种收容物在同一席位 = 同队（不互打），
       * 别的席位（玩家、别的收容物）= 不同队（互打）。
       * 席位 id 已开放（第 3.2 步），这里才做得成。
       */
      if (CONTAINMENT_TEAMS.has(u.type)) {
        c.api.adoptContainmentSeat(c.state, u, u.type === 'statue' ? '雕像' : undefined);
      }
    },
  },
  marks: [...STATUE_MODULE.marks, ...WAX_MODULE.marks, ...ELDER_MODULE.marks, ...LIZARD_MODULE.marks],
  /*
   * 规则书（`npm run manual`）的补充说明：`## ` 开头是一条小标题，其余是条目
   * （见 build-manual.ts 的 manualNotes 约定）。粉末雨的机制要能在规则书里看到。
   */
  manualNotes: [
    '## 粉末雨（雕像）',
    `雕像被打碎时，会在它倒下的那一格周围 ${STATUE_DUST_RADIUS} 格（曼哈顿距离，菱形）撒下粉末——粉末是**可见**的，双方都看得见。`,
    `**站在**粉末格上的单位（不分敌我，只看它自己所在的那一格）在每个自己方回合开始时受 ${STATUE_DUST_DAMAGE} 点伤害（走护甲）——**雕像不受粉末伤害**。`,
    `粉末留下 ${STATUE_DUST_TURNS} 个粉末主人自己的回合：到期时粉末重新聚合，在**雕像死亡的那一格**（被占则最近的空格）复活一只满血雕像。`,
    '被粉末打死的**普通兵**（非雕像）会原地化作一只雕像（它加入 `@statue` 席、只听自己的单兵 AI，与别的席位互为敌人）；被粉末打碎的雕像则不会变出新雕像。',
    '粉末雨只在**粉末主人的回合开始**计时（别的方回合不推进、不复活）。',
    '**粉末不叠加**：后被打碎的雕像产生的粉末会**覆盖**同一格上之前的粉末；被覆盖的前一只雕像的复活流程照常走完。',
    '## 增殖蜡像',
    `**增殖**：每只蜡像每 ${WAX_PROLIFERATE_TURNS} 个自己方回合，在相邻的空格里复制一只满血的自己（各自的计数，新蜡像从 0 开始计，没有复制上限）。`,
    '**同化**：被蜡像打出实际伤害（破防）的非建筑单位，会立刻原地变成一只新的增殖蜡像。',
    '**熔甲**：被蜡像攻击到的单位（不论是否破防）获得 1 层「蜡化」——护甲减半，持续 3 回合；再次命中叠层并重置时长（n 层护甲 × 0.5^n）。',
    '**锁血**：全场同类蜡像只剩 1 只时，它挨打**血量不变**（不是锁在 1）；出现第 2 只就恢复正常掉血，再回到 1 只又锁上。',
    '增殖蜡像自己有独立席位（**按自己的单兵 AI 行动**，与别的席位互为敌人）：朝视野内最近的非蜡像单位移动并攻击；视野里没有单位时攻击城市，并和同类散开。',
    '## 恐怖老人',
    '「**穿墙**」：可以穿过敌军，也能通过所有陆地地形（山、河照走，移动消耗都是 1）。',
    '「**衰朽**」：被恐怖老人攻击到的目标获得「衰朽」——持续 10 回合，每回合受到等于最大生命 10% 的物理伤害（走护甲，向上取整）；被命中再加 10 回合。',
    '「**捕猎**」（主动技能）：半径 2、残血阈值 50%（当前血量 / 最大血量 < 50%）、不分敌我、冷却 3 回合——把附近达标的单位拖进口袋次元。AI 在冷却完毕且半径内有达标猎物时释放。',
    '「**口袋次元**」：一张新棋盘（懒创建），边长 = 地球边长的一半（下限 4），用平原 / 丘陵 / 高原组成随机迷宫；里面的所有单位每回合 +2 层衰朽（层数=回合数）；**恐怖老人在里面时、该玩家能看见口袋次元的每一个格子**。',
    '「**复苏**」：被杀死时在口袋次元里满血复活。',
    '「**回归**」：在口袋次元里没有敌人的时候，回归地球任意一个陆地格子。',
    '恐怖老人自己有独立席位（**按自己的单兵 AI 行动**，与别的席位互为敌人）：向视野内最残（现有血量 / 满血血量 最小）的单位移动和攻击；拥有「超感知」。',
    '## 不灭孽蜥',
    '「**无限适应**」：死亡后**血量翻倍**原地复活（无限次、成长保留）——九条成长**永久且无上限**：',
    '1）单次受伤损失血量 > 自己当前护甲 → 护甲翻倍；2）自己单次攻击不造成伤害 → 攻击翻倍；3）被移动力 ≥ 自己的单位攻击 → 移动力 +1；4）被射程 ≥ 自己的单位攻击 → 射程 +1；5）受到视野外的攻击 → 视野 +1；6）单次攻击没杀死单位 → 下回合攻击次数 +1；7）射程内可攻击单位数 ≥ 射程面积（射程覆盖的格子数）的四分之一（向上取整）→ 溅射半径 +1；8）每次被攻击导致掉血 → 对该来源兵种的伤害抗性 +25%，4 次后完全免疫。',
    '此外，**每回合开始时若射程大于视野，视野会提升到比射程大 1**（只涨不降）；不灭孽蜥把别的席位都当敌人，**谁的城都砸**。',
    '不灭孽蜥自己有独立席位（**按自己的单兵 AI 行动**，与别的席位互为敌人）：单兵 AI 攻击视野内**对自己累计伤害最多**的单位，没有就攻击最近的。',
  ],
  abilities: [...STATUE_MODULE.abilities, ...WAX_MODULE.abilities, ...ELDER_MODULE.abilities, ...LIZARD_MODULE.abilities, SUPER_SENSE_ABILITY],
  units: [...STATUE_MODULE.units, ...WAX_MODULE.units, ...ELDER_MODULE.units, ...LIZARD_MODULE.units],
  unitAi: [...STATUE_MODULE.unitAi, ...WAX_MODULE.unitAi, ...ELDER_MODULE.unitAi, ...LIZARD_MODULE.unitAi],
  /*
   * 规则书「涂黑」的解锁表（2026-12-19）：哪条规则、哪个词条要通关哪一关才显示。
   * 全写在 `./manual-unlocks.ts` 里——核心规则只认识"条件不满足就涂黑"。
   */
  manualUnlocks: CONTAINMENT_MANUAL_UNLOCKS,
};
