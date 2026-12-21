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
import { CHICKEN_MODULE } from './chicken/index.ts';
import { SLENDER_MODULE } from './slender/index.ts';
import { EEL_MODULE } from './eel/index.ts';
import { DECAY_STATUS_DEF } from './elder/decay.ts';
import { settlePocketDecay, POCKET_BOARD, pocketPulseOf } from './elder/pocket.ts';
import { WAX_PROLIFERATE_TURNS } from './wax/proliferate.ts';
import { mergeHooks } from './common/merge-hooks.ts';
import { assignStatueArt } from './statue/art.ts';
import { assignWaxArt } from './wax/art.ts';
import { CONTAINMENT_MANUAL_UNLOCKS } from './manual-unlocks.ts';
import { CONTAINMENT_PROVING_TERRAIN } from './proving-terrain.ts';
import { CONTAINMENT_SUB_RULES } from './proving-rule.ts';
import { CONTAINMENT_PROVING_ITEMS } from './proving-item.ts';

export * from './constants.ts';
export * from './statue/index.ts';
export * from './wax/index.ts';
export * from './elder/index.ts';
export * from './lizard/index.ts';
export * from './chicken/index.ts';
export * from './slender/index.ts';
export * from './eel/index.ts';
export { SUPER_SENSE, SUPER_SENSE_ABILITY } from './common/abilities/super-sense.ts';
export {
  CONTAINMENT_MANUAL_UNLOCKS,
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
const CONTAINMENT_TEAMS = new Set(['statue', 'wax-effigy', 'horror-elder', 'immortal-lizard', 'chicken-human', 'slender-man', 'giant-eel']);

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
    ...mergeHooks([STATUE_MODULE.hooks, WAX_MODULE.hooks, ELDER_MODULE.hooks, LIZARD_MODULE.hooks, CHICKEN_MODULE.hooks, SLENDER_MODULE.hooks, EEL_MODULE.hooks]),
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
      CHICKEN_MODULE.hooks.onTurnStart?.(c);
      SLENDER_MODULE.hooks.onTurnStart?.(c);
      EEL_MODULE.hooks.onTurnStart?.(c);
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
      CHICKEN_MODULE.hooks.onUnitKilled?.(c);
      EEL_MODULE.hooks.onUnitKilled?.(c);
    },
    /*
     * ⚠️ onUnitDamaged：蜡像（同化）与不灭孽蜥（无限适应触发）共用 → 串起来。
     */
    onUnitDamaged: (c) => {
      WAX_MODULE.hooks.onUnitDamaged?.(c);
      LIZARD_MODULE.hooks.onUnitDamaged?.(c);
      CHICKEN_MODULE.hooks.onUnitDamaged?.(c);
      SLENDER_MODULE.hooks.onUnitDamaged?.(c);
      EEL_MODULE.hooks.onUnitDamaged?.(c);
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
        if (u.type === 'giant-eel') EEL_MODULE.hooks.onUnitSpawned?.(c);
      } else if (u.type === 'chicken-egg') {
        /*
         * 卵和鸡人是**同一席**（`@chicken-human`，2026-12-19）：卵不另开一席，而是并进
         * 鸡人那一席（同席 = 同队、不互打）。默认按兵种 id 开会变成 `@chicken-egg`，
         * 把卵和鸡人拆成两席 → 自家互打，所以这里指定席位 key。
         */
        // 席位名用正式名「否决人类」：席位的名字只在第一次开席时定，卵可能比鸡人先生出来
        c.api.adoptContainmentSeat(c.state, u, '否决人类', '@chicken-human');
      }
    },
  },
  marks: [...STATUE_MODULE.marks, ...WAX_MODULE.marks, ...ELDER_MODULE.marks, ...LIZARD_MODULE.marks, ...CHICKEN_MODULE.marks, ...SLENDER_MODULE.marks, ...EEL_MODULE.marks],
  /*
   * 规则书（`npm run manual`）的补充说明：`## ` 开头是一条小标题，其余是条目
   * （见 build-manual.ts 的 manualNotes 约定）。粉末雨的机制要能在规则书里看到。
   */
  /*
   * 涂黑标记 `<!-- unlock: 关卡id|关卡id -->` 直接写在这里（2026-12-19 用户）：
   * 标记前面的文字按标记锁；没写标记 = 永远显示；`<!-- unlock: -->` = 永远锁着。
   * 改文案只改这一处，不用再去解锁表里同步。
   */
  manualNotes: [
    '## 雕像',
    `**凝视**：雕像在被注视时无法行动。 <!-- unlock: level:containment-01-evac -->`,
    `**亡语**：雕像在被打碎时，会化作粉末撒在周围半径 ${STATUE_DUST_RADIUS} 格。**站在**粉末格上的非雕像单位会因为无法看到雕像的全貌而被雕像攻击，在每个自己方回合开始时受 ${STATUE_DUST_DAMAGE} 点物理伤害。后被打碎的雕像产生的粉末会**覆盖**同一格上之前的粉末。 <!-- unlock: -->`,
    `**复活**：粉末留下 ${STATUE_DUST_TURNS} 个回合，到期时粉末重新聚合复活成一个满血雕像。 <!-- unlock: -->`,
    '**转化**：被粉末打死的单位会原地化作一只雕像（它加入 `@statue` 席、只听自己的单兵 AI，与别的席位互为敌人）；被粉末打碎的雕像则不会变出新雕像。 <!-- unlock: -->',
    '## 增殖蜡像 <!-- unlock: level:containment-02-wax -->',
    `**增殖**：每只蜡像每 ${WAX_PROLIFERATE_TURNS} 个自己方回合，在相邻的空格里复制一只满血的自己。 <!-- unlock: level:containment-02-wax -->`,
    '**同化**：被蜡像破防的非建筑单位，会立刻原地变成一只新的增殖蜡像。 <!-- unlock: level:containment-02-wax -->',
    '**熔甲**：被蜡像攻击到的单位不论是否破防获得 1 层「蜡化」——护甲减半，持续 3 回合；再次命中叠层数并重置时长，n 层护甲 × 0.5^n。 <!-- unlock: level:containment-02-wax -->',
    '**锁血**：全场同类蜡像只剩 1 只时，它进入无敌状态。 <!-- unlock: level:containment-02-wax -->',
    '## 恐怖老人 <!-- unlock: -->',
    '**穿墙**：可以穿过敌军，也能通过所有陆地地形。 <!-- unlock: -->',
    '**衰朽**：被恐怖老人攻击到的目标获得「衰朽」——持续 10 回合，每回合受到等于最大生命 10% 的物理伤害（走护甲，向上取整）；被命中再加 10 回合。 <!-- unlock: -->',
    '**捕猎**：把半径2范围内血量低于50%的单位拖进口袋次元。冷却 3 回合。 <!-- unlock: -->',
    '**口袋次元**：用平原 / 丘陵 / 高原组成的迷宫；里面的所有单位每回合 +2 层衰朽；随机若干回合会把口袋次元内的单位全部随机扔回地球上；**恐怖老人对口袋次元拥有完全视野**。 <!-- unlock: -->',
    '**复苏**：被杀死时在口袋次元里满血复活。 <!-- unlock: -->',
    '**回归**：在口袋次元里没有敌人的时候，回归地球任意一个陆地格子。 <!-- unlock: -->',
    '## 不灭孽蜥 <!-- unlock: -->',
    '**适应**：死亡后**血量翻倍**原地复活，并变得更加强大。 <!-- unlock: -->',
    '## 巨型海鳗 <!-- unlock: -->',
    '**记忆修改光环**：半径 3 格。巨型海鳗每个回合开始时，光环内非收容物单位的阵营随机变成现存的另一个非收容物阵营、或者一个新阵营；改完永久有效，并留下「原本来自哪个阵营」的标记。新建的阵营会留下自己的标记：里面的单位死光后，这个空阵营就自动清掉。 <!-- unlock: -->',
    '**恐惧光环**：半径 3 格。巨型海鳗每个回合开始时，光环内除它自己以外的单位都会逃到这个单位走得到、离海鳗最远的格子；逃走后这回合不能再移动、也不能攻击。 <!-- unlock: -->',
    '**超速恢复**：每个自己方回合开始时回满血；死亡时原地满血复活。 <!-- unlock: -->',
  ],
  abilities: [...STATUE_MODULE.abilities, ...WAX_MODULE.abilities, ...ELDER_MODULE.abilities, ...LIZARD_MODULE.abilities, ...CHICKEN_MODULE.abilities, ...SLENDER_MODULE.abilities, ...EEL_MODULE.abilities, SUPER_SENSE_ABILITY],
  units: [...STATUE_MODULE.units, ...WAX_MODULE.units, ...ELDER_MODULE.units, ...LIZARD_MODULE.units, ...CHICKEN_MODULE.units, ...SLENDER_MODULE.units, ...EEL_MODULE.units],
  unitAi: [...STATUE_MODULE.unitAi, ...WAX_MODULE.unitAi, ...ELDER_MODULE.unitAi, ...LIZARD_MODULE.unitAi, ...CHICKEN_MODULE.unitAi, ...SLENDER_MODULE.unitAi, ...EEL_MODULE.unitAi],
  /*
   * 规则书「涂黑」的解锁表（2026-12-19）：哪条规则、哪个词条要通关哪一关才显示。
   * 全写在 `./manual-unlocks.ts` 里——核心规则只认识"条件不满足就涂黑"。
   */
  manualUnlocks: CONTAINMENT_MANUAL_UNLOCKS,
  /*
   * 验收地形（2026-12-20 R1 / F 步）：`silt-probe`「淤泥探针（测试地形）」。
   * 只为验证「扩展包带自己的地形、核心不动」整条链路（A~E）—— 不是真内容。
   * 把它挂进 `terrainDefs` 之后：收容包一开它就在地形表里（能走/能站/能画/规则书能列），
   * 关包读档就读成 void + 警告。
   */
  terrainDefs: [CONTAINMENT_PROVING_TERRAIN],
  /*
   * 验收子条目（2026-12-20 R2 / F 步）：`subRules` 里挂了一条 `probe-rule`
   * 「验收探针（测试规则）」——不为真内容，只为验证「只开这一条子条目能进对局、
   * 不带动 7 只收容物」。见 `./proving-rule.ts`。
   */
  subRules: CONTAINMENT_SUB_RULES,
  /*
   * 验收物品（2026-12-21 R3 物品层 K 步）：`probe-item`「验收探针（测试物品）」——
   * 只为验证「扩展包能带自己的物品、核心不动」整条链路（放进单位 → 生效判定 →
   * 对手视图可见性 → 用一次 → 移除）。见 `./proving-item.ts`。
   */
  items: [...CONTAINMENT_PROVING_ITEMS],
};
