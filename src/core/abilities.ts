/**
 * 特殊能力。
 *
 * 数值能调的是"多强"，能力决定的是"怎么打"。这两件事分开，
 * 才能让编辑器从"改数字"变成"造兵种"。
 *
 * 每条能力 = 一条元数据 + 一组钩子（见 ability-hooks.ts）。
 * 元数据是给玩家看的（名字、说明、分组），钩子是引擎在正确时机调用的那段代码。
 *
 * ── 这个文件只放"公共词汇" ──────────────────────────────────────────────
 *
 * 判据只有两条，都很好查：
 *   1. 本体兵种表（config.ts）用到的 → 这里；
 *   2. 两个以上扩展都要用的（先手、自爆、指挥光环）→ 这里；
 *   3. 其余：谁家的兵谁家管。「淬毒」「筑墙」「振奋」全在 fantasy-packs.ts
 *      的 FANTASY_ABILITIES 里，一条都不许留在这儿。
 *
 * 为什么要立这条规矩：能力是兵种怎么打，属于兵种设计，不属于引擎。
 * 混在一起写过一次，结果是加一个扩展兵种要改本体、删扩展时要回本体
 * 一行行找哪几段是谁的，而这一层也会慢慢长成一张兵种清单。
 *
 * 例外只有一类：**编辑器词汇**。`heal`（休整）、`fly`（掠空）、`versatile`
 * （长短皆可）、`fly-over`（飞行）现在几乎没有内置兵种在挂，但玩家自己捏兵种时
 * 会勾它们，所以它们留在本体，不跟着哪个包走。
 *
 * ⚠️ 两个 id 和名字是**反的**（2026-11-08 对调过名字，id 没动，理由见下面那段）：
 * `fly` = 掠空（只掠水）、`fly-over` = 飞行（空中层）。
 */

import { ARMOR_STAGE, DAMAGE_STAGE, TURN_START } from './ability-hooks.ts';
import type { AbilityHooks } from './ability-hooks.ts';
import type { TerrainAbilityHooks } from './terrain-ability.ts';
import type { UnitTypeDef, SkillDef } from './types.ts';

export type AbilityGroup = 'attack' | 'defense' | 'move' | 'support';

export interface AbilityDef {
  id: string;
  name: string;
  summary: string;
  group: AbilityGroup;
  /** 估值比例及进攻／防守倾向，由兵种估值模型读取。 */
  aiValue?: { bonus: number; tempoTilt?: number };
  /** 引擎在哪些时机问它。没有钩子的能力只是个标签（留给将来的机制用） */
  hooks?: AbilityHooks;
  /**
   * **地形钩子**。
   *
   * `hooks` 是单位向的（入参 `HookCtx{self, foe…}`）——地形的效果不是"某个单位的技能"，
   * 所以另起一个字段，由地形调用器（`terrain-ability.ts`）在地形时机调：
   * `onEnter` / `onRoundStart` / `onUnitKilled`（入参是 `TerrainHookCtx` / `KillCtx`）。
   *
   * 只有 `mount: 'terrain' | 'both'` 的能力才会被地形调用器调；缺省 `'unit'` 的不调。
   * 旧能力一个不写，行为不变。
   */
  terrainHooks?: TerrainAbilityHooks;
  /**
   * 这条能力挂在**谁**身上。
   *
   *   · `'unit'`（缺省，不写就是它）—— 走兵种的 `abilities` 数组，钩子入参是单位；
   *   · `'terrain'` —— 不走兵种，走 `TerrainDef.abilities`；由地形调用器
   *     （`terrain-ability.ts`）把「地形上下文」喂给能力，只认地形能理解的钩子子集
   *     （`onEnter` / `onRoundStart` / `onUnitKilled`）——别的单位向钩子不会对它调；
   *   · `'both'` —— 两边都能挂。
   *
   * 旧能力全都不写这个字段，语义 = `'unit'`，行为一个字节不变。
   */
  mount?: 'unit' | 'terrain' | 'both';
  /**
   * 「信息深度」（2026-12-19 用户定的概念）：越深，在世界观里越靠近根源——两条能力
   * 对同一件事给出相反结论时，深度大的那条优先。**本体和其它扩展不填 = 默认 0**；
   * 收容物扩展给自己的能力强到「只能收容控制不能清理」的程度填正数，甚至负数
   * （比普通能力还后生效），没有上下限。
   *
   * 核心只存这个数，不自己拿它裁决：真正的比较在收容物扩展内部（见
   * `AbilityHooks.diffStatusEffect` 的说明）。目前只有状态施加这一处冲突在用它。
   */
  infoDepth?: number;
  /**
   * 这条能力在某个兵种身上的**具体数值**，例如「暗蚀 12 点」「每 5 回合召唤一个」。
   *
   * 为什么放在能力上：同一个能力挂在不同的兵身上数值不同（影主 15 点、暗影 4 点），
   * 而说明文字必须只有一份。以前的做法是——规则书印通用说明、面板另外手写一行带数字的，
   * 于是"改了两边不同步"成了必然（2026-11-18 就是这么发现血肉的暗蚀只写在面板上的）。
   *
   * 现在：数字由这条函数现算，**面板和规则书都问它**，改一处两边一起变。
   * 返回 `null` = 这个兵身上没有可展示的数值，只印通用说明。
   */
  /*
   * 名字里不能带 `valueOf`：那是 `Object.prototype` 上的方法，写在接口里会和
   * 所有对象字面量的继承成员打架（TS 会报"返回值 Object 不能赋给 string"）。
   */
  valueLabel?: (def: UnitTypeDef) => string | null;
  /**
   * 这条能力**带来的技能**。
   *
   * `skillsOf`（`query.ts`）在兵种天赋 + `extraSkills` 之后并入这些技能（按 id 去重）。
   * 只写 `SkillDef` 数据；结算实现由 `registerSkill` 注册（见 candy/sky-step.ts）。
   * 别把修士专属技能放这里——能力授予的技能不要求修士身份。
   */
  skills?: SkillDef[];
}

export const ABILITY_GROUP_NAME: Record<AbilityGroup, string> = {
  attack: '进攻',
  defense: '防御',
  move: '机动',
  support: '支援',
};

/**
 * 公共能力表（10 条）。
 *
 * 只有本体兵种在用的四条（潜行、盾墙、破甲、破城）、两个包都要用的三条
 * （先手、自爆、指挥光环），加上留给编辑器的三个词汇（休整、飞行、长短皆可）。
 * 奇想包那 40 条不在这里，在 fantasy-packs.ts 的 FANTASY_ABILITIES 里。
 *
 * 顺序 = 规则书和编辑器里的显示顺序，也是同 stage 钩子的执行顺序，
 * 所以别为了"好看"随便重排（要排就重排分组内的，且跑一遍快照）。
 */
export const CORE_ABILITIES: AbilityDef[] = [
  {
    id: 'first-strike',
    name: '先手',
    summary: '攻击后不会被反击。',
    group: 'attack',
    hooks: { noCounter: true },
  },
  {
    id: 'armor-pierce',
    name: '破甲',
    summary: '无视目标一半护甲。',
    group: 'attack',
    // 破甲排在护甲阶段的最后：先让穿隙、林地之主、扩展改甲把护甲累出来，
    // 再一刀砍半——反过来的话，"多 3 点甲"和"少一半甲"会互相吃掉。
    hooks: {
      armorPhase: [
        {
          stage: ARMOR_STAGE.pierce,
          apply: (c) => {
            // 只有"我打你"才削甲。挨打时不能把自己的甲砍一半
            if (c.side !== 'attacker') return;
            c.armor = Math.floor(c.armor / 2);
          },
        },
      ],
    },
  },
  {
    id: 'siege-master',
    name: '破城',
    summary: '攻城伤害 ×2。',
    group: 'attack',
    hooks: {
      siegeDamage: [
        {
          stage: 1,
          apply: (c) => {
            // 2026-11-22：×1.5 → ×2。同批城血整体 ×1.5，攻城器械要保住
            // "比普通兵快"的优势，倍率就得压在 1.5 之上（2 / 1.5 ≈ 1.33 倍效率）。
            c.damage = Math.round(c.damage * 2);
          },
        },
      ],
    },
  },
  {
    id: 'kamikaze',
    name: '自爆',
    summary: '阵亡时对四周相邻的地面单位各造成自身攻击一半的伤害——打不到空中的东西。',
    group: 'attack',
    hooks: {
      onDeath: (c) => {
        const def = c.api.utype(c.state, c.victim.type);
        const blast = Math.max(1, Math.round(def.atk / 2));
        let hit = 0;
        for (const [dx, dy] of [
          [1, 0],
          [-1, 0],
          [0, 1],
          [0, -1],
        ] as const) {
          // 一格可以同时站着地面和空中各一个，所以这里要找"邻近的所有单位"，
          // 只取四邻那一格的 find 会漏掉叠在上面的那个。
          for (const near of c.state.units) {
            if (near.x !== c.victim.x + dx || near.y !== c.victim.y + dy) continue;
            // 自爆是贴地的冲击波：飞在天上的东西，扫不到。
            // 判据用 layer === 'air'，和「区域防空」同一个口径（见 air-packs）。
            if (c.api.isAirborne(c.state, near)) continue;
            // 自爆也是直接伤害，走唯一出口：转移、受伤钩子、致死清场一个不少。
            // 清场本身仍由主流程按 result.blasts 统一 sweepDead。
            //
            // 但它同时是**物理**伤害：`blast` 是"攻击力的一半"，不是算好的伤害。
            // 走 hurt 会让自爆白嫖无视护甲，重甲兵被炸得和民兵一样疼。
            c.api.hurtPhysical(c.state, near, blast, { source: c.victim });
            hit += 1;
          }
        }
        if (hit > 0) {
          c.api.pushLog(c.state, c.victim.owner, `${def.name} 自爆，波及 ${hit} 个单位`);
          c.result.blasts = hit;
        }
      },
    },
  },
  {
    id: 'shield-wall',
    name: '盾墙',
    summary: '本回合没有移动过时，受到的伤害 −2。站住才硬。',
    group: 'defense',
    hooks: {
      damage: [
        {
          stage: DAMAGE_STAGE.defenderFlat,
          apply: (c) => {
            if (c.side !== 'defender') return;
            if (!c.self.moved) c.damage -= 2;
          },
        },
      ],
    },
  },
  {
    /**
     * 潜行：蹲林子/丘陵里藏着，**一出手就现形**。
     *
     * ------------------------------------------------------------------
     * 为什么必须带 `!acted`
     * ------------------------------------------------------------------
     * 原先这条只看地形。近战兵没问题——要打就得贴脸，贴脸早就暴露了；
     * 但射程 4 的兵蹲在林子里可以**每回合白打**，而且距离 4 本身就不吃反击：
     * 「潜行 + 超出反击距离的射程」= 无风险打靶，等于白嫖。
     *
     * 加上 `!acted` 之后，近战几乎零成本（贴脸已经暴露），远程变成
     * "一回合只能偷一发，打完整个敌方回合都露在外面"——这正是狙击手该有的代价。
     *
     * 判定顺序上，`doAttack` 先在结算伤害前算 `isHiddenFrom`（战报写"视野外的一击"），
     * 之后才置 `acted`，所以偷袭那一发仍然匿名，只是发射位暴露。
     */
    id: 'stealth',
    name: '潜行',
    summary:
      '站在森林或丘陵上、且这回合还没出过手时，敌人要贴到相邻格才发现它。一出手就现形，开阔地上无效。',
    group: 'move',
    hooks: {
      hidden: (c) => {
        if (c.self.acted) return false;
        const tile = c.api.tileOf(c.state, c.self);
        return !!tile && (tile.terrain === 'forest' || tile.terrain === 'hill');
      },
    },
  },
  {
    id: 'heal',
    name: '休整',
    summary: '上回合没有移动也没有攻击时，回合开始恢复 15% 生命上限。想回血就得让出这一拍。',
    group: 'support',
    hooks: {
      onTurnStart: [
        {
          stage: TURN_START.self,
          apply: (c) => {
            const def = c.api.utype(c.state, c.self.type);
            if (!c.rested || !c.healable || c.self.hp >= def.maxHp) return;
            c.self.hp = Math.min(def.maxHp, c.self.hp + Math.ceil(def.maxHp * 0.15));
          },
        },
      ],
    },
  },
  {
    id: 'aura-command',
    name: '指挥光环',
    summary: '2 格内的友军攻击 +4。',
    group: 'support',
    // 2026-11-03：相邻 +2 → 2 格 +4。原来必须贴着才吃得到，等于逼着"光环兵"
    // 站到最前面去送；而 +2 在 3 代之后连"隔一层护甲的差别"都补不回来。
    hooks: { aura: { allyAtk: 4, radius: 2 } },
  },
  /*
   * 两条"会飞"的能力，2026-11-08 对调了**名字**（id 没动）。
   *
   * 为什么只换名字不换 id：id 会写进存档里的兵种表（`unitTypes[].abilities`），
   * 换 id 等于让老存档里的"飞行兵"在版本更新后突然变成另一种东西。
   * 所以现在这两个 id 的字面意思和它的名字**对不上**：
   *   · `fly`      = 掠空（掠水，仍在地面层）
   *   · `fly-over` = 飞行（真正在空中层）
   * 读代码时以 `name` 为准，别看 id 猜。判层永远走 `rules.airLayer`，别在这里认 id。
   *
   * 为什么当初的名字反了：「飞行」先做，那时只有"能过水"这一条，名字取得糙；
   * 后来加了空中层，叫它「掠空」是因为"从人头顶掠过"，结果两条名字的语义整个拧了——
   * 真正悬在天上、和地面共格的那条反倒叫"掠空"。玩家看着图标缩小、能停在桅杆上，
   * 文字却写着"掠空"，怎么都对不上。
   */
  {
    id: 'fly',
    name: '掠空',
    summary:
      '掠过水面：可以飞越水面并停在水上，森林和丘陵按 1 步算，河防对它不成立；但爬不了高山。',
    group: 'move',
    hooks: { crossesWater: true },
  },
  // 跳跃：机制上和掠空同一套（掠水、林丘按 1 步），区别只在**是谁在动**。
  // 蜘蛛骑士原来挂着「飞行」，玩家第一反应是"蜘蛛怎么会飞"——
  // 名字和画面打架比数值不准更伤。给它单独一条，规则一条没改。
  {
    id: 'fly-over',
    name: '飞行',
    summary:
      '真正飞在天上：可以和地面单位站在同一格（它在你头顶，不在你身边），' +
      '地形一概不挡，只被敌方城市拦住——水面、深水、高山都能停。',
    group: 'move',
    hooks: { crossesWater: true, airLayer: true },
  },
  {
    id: 'versatile',
    name: '长短皆可',
    summary: '射程 3，但隔着一格以上打时伤害只有六成。近身是本职，远程是技能。',
    group: 'attack',
    hooks: {
      damage: [
        {
          stage: DAMAGE_STAGE.rangeMul,
          apply: (c) => {
            if (c.side !== 'attacker') return;
            if (c.distance >= 2) c.damage = Math.round(c.damage * 0.6);
          },
        },
      ],
    },
  },
  /*
   * 挡视线（2026-12-29 兵种机制能力化 · 试点 A）：
   * 以前是兵种表上的 `blocksVision: true` 字段，5 个炮塔类建筑（箭塔/石堡/炮台/要塞/碉堡）
   * 各写一次，规则在 sight.ts / rules.ts / AI 三处读字段，**玩家在说明区一个字都看不到**。
   * 迁成能力后：规则查询走 hasAbility(def, 'blocks-vision')，能力词条在面板上可见。
   */
  {
    id: 'blocks-vision',
    name: '视野遮挡',
    summary: '站在它身后的敌人看不见它后面的格子；站高处或空中看不受影响。',
    group: 'defense',
    hooks: { blocksVision: true },
  },
  /*
   * 反应射击（2026-12-29 兵种机制能力化 · 试点 B）：
   * 以前是兵种表上的 `autoAttack: true` 字段，10 个兵种（箭塔/石堡/炮台/要塞/碉堡 + 5 军营）
   * 和 9 个扩展兵在用，规则/AI/面板/编辑器/关卡数据 35 处引用；
   * 说明区现在手写一句「反应射击与手动攻击共用目标规则和次数。基础射程 N 格…」。
   * 迁成能力后：规则查询走 hasFlagOn(s, u, 'reactionShot')，说明区那句删掉、改由能力 summary 出。
   */
  {
    id: 'reaction-shot',
    name: '反应射击',
    summary: '敌人踏进射程的那一刻立刻开火，用的是本回合的攻击次数；轮到自己回合开始时再对射程内已站着的敌人清一轮。',
    group: 'attack',
    hooks: { reactionShot: true },
  },
  /*
   * 货舱 / 甲板（2026-12-29 兵种机制能力化 · 剩余字段第 1 项）：
   * 以前是兵种表上的 `carry: { hold: {...}, deck: {...} }` 字段，原版 1 个（渡船）+ 扩展 19 个在用。
   * 现在「有没有货舱 / 甲板」这个开关由能力表达；**数值参数**（容量、准入、起飞半径）还留在
   * 兵种表的 `carry` 数据里（它是能力的参数，不是机制开关）——`carry.ts` 的入口函数
   * （`carryOf` / `holdOf` / `deckCarryOf` / `isCarrier`）内部改成检查能力标志。
   */
  {
    id: 'carry-hold',
    name: '货舱',
    summary: '能装载相邻的友军；登船消耗该单位本回合行动。舱内单位不占格、不受伤且无法作战，载具被毁时一并损失。',
    group: 'support',
    valueLabel: (def) => {
      const hold = def.carry?.hold;
      if (!hold || hold.max <= 0) return null;
      return `上限 ${hold.max}`;
    },
    hooks: { carryHold: true },
  },
  {
    id: 'carry-deck',
    name: '甲板',
    summary: '可停放舰载机，每回合能起飞、返航、整备。',
    group: 'support',
    valueLabel: (def) => {
      const deck = def.carry?.deck;
      if (!deck || deck.max <= 0) return null;
      return `${deck.max} 个机位 · 起降半径 ${deck.launchRange} 格`;
    },
    hooks: { carryDeck: true },
  },
  /*
   * 地形产金（2026-12-29 兵种机制能力化 · 剩余字段第 2 项）：
   * 以前是兵种表上的 `incomeByTerrain: {...}` 字段，原版 10 个（5 经济 + 5 建筑）+ 扩展 15 个在用。
   * 「有这条能力」= 这个兵按所站地形产金（`hooks.terrainIncome`）；数值表仍留在
   * `def.incomeByTerrain`（能力参数）——`info.ts` 的说明句改由能力 summary 出。
   */
  {
    id: 'terrain-income',
    name: '地形产金',
    summary: '按所站地形产出金币；站在相邻水域时额外加金（战役2.0 临水翻倍）。',
    group: 'support',
    hooks: { terrainIncome: true },
  },
  /*
   * 军营 / 选址要求（2026-12-29 兵种机制能力化 · 剩余字段第 3 项）：
   * 以前是兵种表上的 `produce`（产兵能力）与 `adjacent` + `buildOn`（选址要求）。
   * 现在「是产兵点」「有选址要求」这两个开关由能力表达；数值/清单仍留在
   * `def.produce` / `def.adjacent` / `def.buildOn`（能力参数）。
   */
  {
    id: 'camp',
    name: '军营',
    summary: '每回合从营门四邻的空地出兵，按自己的时代等级出兵。',
    group: 'support',
    hooks: { camp: true },
  },
  {
    id: 'placement',
    name: '选址要求',
    summary: '只能建在指定地形上，或必须紧邻指定地形/单位（见该建筑的建造说明）。',
    group: 'support',
    hooks: { placement: true },
  },
  /*
   * 架桥（2026-12-29 兵种机制能力化 · 剩余字段第 4 项）：
   * 以前是兵种表上的 `bridges: true` 字段（3 种桥：木桥/石桥/钢桥），规则/AI/界面 66 处引用。
   * 现在「能不能架桥」由能力 `bridge` 表达；桥面地形清单仍留在 `def.buildOn`。
   */
  {
    id: 'bridge',
    name: '架桥',
    summary: '架在水域或沼泽上：敌我均可通行与停留，可从桥下通过；被毁后复原为水域或沼泽。',
    group: 'support',
    hooks: { bridge: true },
  },
  /*
   * 水面单位 / 水下单位（2026-12-29 兵种机制能力化 · 剩余字段第 5 项）：
   * 以前是兵种表上的 `domain: 'water'`（水域行动域）—— 一个词管所有水军。
   * 其实有 2 种：水面单位（46 个，原版 5 + 海军 41）和水下单位（4 个潜艇，另带 layer:'underwater'）。
   * 现在拆成两条能力：`naval-surface` = 水域行动（能走水面/浅滩/深水/桥面），
   * `naval-underwater` = 占格在水下层。潜艇两条都挂（走水面 + 占水下，和原来
   * `domain:'water' + layer:'underwater'` 一一对应）。
   */
  {
    id: 'naval-surface',
    name: '水面单位',
    summary: '只能在水面、浅滩、深水与桥面上行动；只能由临水的城市出产；可与岸上单位互攻。',
    group: 'move',
    hooks: { navalSurface: true },
  },
  {
    id: 'naval-underwater',
    name: '水下单位',
    summary: '在水下层活动：可与水面、空中单位同格互不占格；从水下打击水面目标不受对方拦截。',
    group: 'move',
    hooks: { navalUnderwater: true },
  },
  /*
   * 英雄（2026-12-30 兵种机制能力化 · 奇想第 1 项）：
   * 以前是兵种表上的 `hero: true` + `unlockCost: N` 两个字段（12 个奇想英雄，52 处引用）。
   * 「英雄」= 同方场上限 1 个 + 首次招募要付解锁金；解锁金数值仍留在
   * `def.unlockCost`（能力参数），由 valueLabel 现算、面板与规则书共用。
   */
  {
    id: 'hero',
    name: '英雄',
    summary: '同一方场上只能有一个；首次招募要付一笔解锁金（付过一次后永久开放）。',
    group: 'support',
    valueLabel: (def) => {
      const n = def.unlockCost ?? 0;
      return n > 0 ? `解锁 ${n} 金` : null;
    },
    hooks: { hero: true },
  },
  /*
   * 阻挡（2026-12-30 兵种机制能力化 · 奇想 6e）：
   * 以前是兵种表上的 `obstacle: true` 字段（12 个兵：土墙 + era-arms 10 + 空间站货舱 1）。
   * 「自己人也过不去」的墙改由这条能力表达——`hooks.obstacle: true`。
   */
  {
    id: 'obstacle',
    name: '阻挡',
    summary: '自己人也无法通过这一格。',
    group: 'support',
    hooks: { obstacle: true },
  },
  /*
   * 自损（2026-12-30 兵种机制能力化 · 奇想 6f）：
   * 以前是兵种表上的 `decays: 5` 字段（只有土墙 1 个兵用）。
   * 每回合损血改由这条能力表达；`def.decays` 数值仍是能力参数。
   */
  {
    id: 'decays',
    name: '自损',
    summary: '每回合自己损失生命。',
    group: 'defense',
    valueLabel: (def) => {
      const n = def.decays ?? 0;
      return n > 0 ? `每回合 ${n} 点` : null;
    },
    hooks: { decays: true },
  },
];

/** 这个兵种有没有某个能力 */
export function hasAbility(def: UnitTypeDef | undefined, id: string): boolean {
  return !!def?.abilities?.includes(id);
}

// 能力的查询（abilityById / abilityNames / hooksFor）在 ability-registry.ts：
// 那里要把核心表和各扩展贡献的条目合并起来，而这份文件是纯数据、不引任何人。

