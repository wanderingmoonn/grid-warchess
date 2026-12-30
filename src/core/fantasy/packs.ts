/**
 * 奇想兵种包：五个扩展规则，一套法则。
 *
 * 拆成五个而不是一个大包，理由不是"文件太长"，是**玩家的选择粒度**：
 *   · 法则（fantasy-core）  只有机制，没有兵。它是另外四个的前置。
 *   · 骑士团（knights）     人类阵营：前排、骑兵、圣职、刺客。
 *   · 荒兽（beasts）        兽群、飞行、蛮荒、元素之外的野性。
 *   · 秘法（arcane）        法术、亡者、召唤、属性元素。
 *   · 英雄（heroes）        五个全场唯一、首次招募要解锁的大家伙。
 *
 * 为什么要有前置包：魔法攻击、魔法抗性、属性伤害、负面状态、空中层
 * 这五条是**规则**不是兵种。单开一个兵种包，玩家会以为自己买到的是一堆
 * 数值更高的兵，实际上拿到的是半套规则（有魔攻、没魔抗；能飞、不能叠）。
 * 把法则做成一个显式的、必须勾选的前置，成本几乎为零，语义却干净了。
 *
 * 数值口径（和内置兵种对照，别拿"感觉"当平衡）：
 *   用一个粗糙的价值模型 V = 攻 + 0.45×血 + 5×甲 + 3×射程 + 2.5×移 + 1.5×视野
 *   （多动按 攻×(1+0.5×(次数−1))、溅射 +4 计），再看 V/造价：
 *     青铜民兵 1.86、铁器长枪 0.91、火器戟兵 0.81、火枪 0.58、蒸汽步枪 0.45。
 *   便宜兵天然更"值"，这是被 24 人编制上限压着的设计，不是漏洞。
 *   所以这里每个兵只跟**同代**比：铁器 0.55~0.75、火器 0.45~0.65、
 *   蒸汽 0.40~0.50、现代 0.30~0.40。带强机制的再往下压一档，
 *   因为机制的价值不进这个模型。
 *
 * 换来的机制必须是"有代价的"：
 *   掠空要算落点、飞行会和地面叠在一格（被打时也一样）、
 *   冲锋要先动过、狂暴要掉到半血、撕咬要目标残血、重甲难行怕林子、
 *   召唤物占不了编制却也不能当主力、英雄贵在解锁而不是贵在面板。
 */

import { earthW, earthH, earthTiles } from '../query.ts';
import { isNaval } from '../naval.ts';
import { allOwnedUnits } from '../stowed-units.ts';
import { boardIdOf } from '../board.ts';
import './skills.ts';
import { BURN_MAX_LAYERS, applyFantasySkillBuffHit } from './hit.ts';
import { distBetweenUnits, isActiveCity } from '../query.ts';
import {
  ARMOR_STAGE,
  DAMAGE_STAGE,
  HIT_STAGE,
  STAT_STAGE,
  STRIKE_STAGE,
  TURN_START,
  auraTargets,
} from '../ability-hooks.ts';
import type { AbilityApi } from '../ability-hooks.ts';
import { cycleOfDef, elementOfDef, elementOfUnitIn, setUnitElementNow } from '../magic-fields.ts';
import { numUnitStat, rawUnitStat } from '../unit-stats.ts';
import { amplifyMagic, fantasyExtraTrueDamage, magicAtkOfUnitNow, magicResOfUnitNow } from './magic.ts';
import type { AbilityDef } from '../abilities.ts';
import type { Expansion } from '../expansions.ts';
import { addMark, markCountOf, marksAt } from '../marks.ts';
import type { MarkKindDef } from '../marks.ts';
import { registerStatus, claimStatuses, purgeDebuffs } from '../statuses.ts';
import { addSkillPart } from '../skill-decl.ts';
import type { GameState, Unit, UnitTypeDef } from '../types.ts';
import { transformUnitType } from '../unit-transform.ts';

/* ==========================================================================
 * 一、这个包自己的两条持续状态（中毒 / 灼烧）
 *
 * 2026-11-13 从核心的 `STATUS_REGISTRY` 搬过来的。
 *
 * 为什么搬：这两条只有奇想包会贴（淬毒、燃焰、九头蛇之流），
 * 关掉奇想之后它们在核心里就是两条永远不会出现的定义。而当初没能搬，
 * 是因为 `registerStatus` 长在 `rules.ts` 里，扩展不能 import rules（运行时环）。
 * 现在注册表下沉到 `statuses.ts`，这个包自己注册自己的。
 *
 * 注意 `onTurnStart` 拿到的 `c.hurt` 是**内生损耗**：不吃甲、不被守御阵接、
 * 不触发"挨打"钩子。战报由返回的字符串负责，所以 `c.hurt` 自己不写日志。
 * ======================================================================== */

/**
 * 燃烧：每层每回合多少伤害。
 *
 * 从"按生命上限的百分比"改成固定值，是因为百分比对高血量单位太狠：
 * 九头蛇 115 血，8% 就是 9 点，一个 70 血的恶魔才 5 点——
 * 同一把火在体型大的身上烧得更旺，这件事在直觉上说不通，
 * 而且它让"怕火的巨型单位"直接没法上场。
 *
 * 现在叠层负责强度：挨一次火加一层，每层 4 点，结算完掉一层。
 * 站着挨烤会越烧越旺，走出去两回合就熄了。
 */
export const BURN_PER_LAYER = 4;

registerStatus({
  id: 'poison',
  name: '中毒',
  summary: '每回合掉 6% 生命上限',
  polarity: 'debuff',
  tier: 1,
  from: 'fantasy',
  order: 100,
  onTurnStart: (c) => {
    const def = c.utypeOf(c.unit.type);
    const dmg = Math.ceil(c.maxHpOf(c.unit) * 0.06);
    c.hurt(dmg);
    return `${def.name} 因中毒失去 ${dmg} 点生命`;
  },
});

registerStatus({
  id: 'burn',
  name: '灼烧',
  stackLimit: BURN_MAX_LAYERS,
  summary: `每层每回合掉 ${BURN_PER_LAYER} 点生命（怕火翻倍）`,
  polarity: 'debuff',
  tier: 1,
  from: 'fantasy',
  order: 200,
  /*
   * 灼烧的值是**层数**，不是剩余回合（其余状态都是回合）。
   * 面板必须写成「灼烧 3 层」，写成「3 回合」玩家会以为伤害要乘三。
   *
   * 层数每回合 −1（引擎统一处理，不走这里）。所以「3 层」的真实含义是
   * "这回合烧 3×4 点，下回合烧 2×4 点"——数字递减，伤害跟着递减。
   * 用户 2026-12-04 定：保持现状，显示递减的层数。
   */
  label: (val) => `灼烧 ${val} 层`,
  onTurnStart: (c) => {
    const def = c.utypeOf(c.unit.type);
    const mul = Math.max(1, def.weakOf().fire ?? 1);
    const dmg = c.val * BURN_PER_LAYER * mul;
    c.hurt(dmg);
    return `${def.name} 被灼烧（${c.val} 层）失去 ${dmg} 点生命`;
  },
});

/**
 * 林地之主的护甲加成。
 *
 * 定义成常量是因为它有两个消费者：能力自己（statArmor 算实际护甲）和
 * AI 的地形估价（terrainArmor 声明 → terrainArmorOf）。以前两边各写一个 3，
 * 改一处就会悄悄不一致。
 */
const WOODLAND_ARMOR = 3;

/** 召唤物与临时建筑。它们不进产线、不占编制，所以单独放一个数组。 */
export const SUMMONED_UNITS: UnitTypeDef[] = [
  {
    id: 'skeleton',
    name: '骷髅',
    short: '骷',
    era: 2,
    category: 'combat',
    cost: 45,
    move: 3,
    atk: 9,
    armor: 1,
    maxHp: 14,
    range: 1,
    vision: 3,
    summonedOnly: true,
  },
  {
    id: 'slimelet',
    name: '小史莱姆',
    short: '滴',
    era: 2,
    category: 'combat',
    cost: 20,
    move: 2,
    atk: 6,
    armor: 0,
    maxHp: 12,
    range: 1,
    vision: 2,
    summonedOnly: true,
    traits: {
      'fantasy-core:weak': { fire: 2 }
    },
  },
  {
    id: 'imp',
    name: '小恶魔',
    short: '魔',
    era: 3,
    category: 'combat',
    cost: 55,
    move: 5,
    atk: 12,
    armor: 1,
    maxHp: 16,
    range: 1,
    vision: 4,
    summonedOnly: true,
    flight: true,
    layer: 'air',
  },
  {
    id: 'phantom',
    name: '幻象',
    short: '幻',
    era: 2,
    category: 'combat',
    cost: 40,
    move: 3,
    atk: 14,
    armor: 0,
    maxHp: 18,
    range: 1,
    vision: 3,
    summonedOnly: true,
  },
  // 土墙：土元素每回合立一道。障碍 + 自损，四回合后自己塌，
  // 所以它是"临时封路"而不是"永久改建地图"。
  {
    id: 'earth-wall',
    name: '土墙',
    short: '墙',
    era: 2,
    category: 'building',
    cost: 40,
    move: 0,
    atk: 0,
    armor: 8,
    maxHp: 20,
    range: 1,
    vision: 2,
    summonedOnly: true,
    abilities: ['obstacle', 'decays'],
  },
];

/**
 * 奇想兵种包的**能力表**：这些兵种的特殊能力，连同实现一起放在这里。
 *
 * 为什么能力不放在本体的 abilities.ts：能力是"这个兵种怎么打"，属于兵种设计。
 * 摆在扩展文件里，删掉「奇想」这套包，它带来的一切（兵、机制、能力）就一起没了；
 * 摆在本体里，删的时候要回本体一行行找哪几段是谁的，而本体也会慢慢变成
 * 一张兵种清单——这正是它以前的样子。
 *
 * 挂在哪一册上：`fantasy-core`（法则）。四个兵种包都要先开它，能力又是
 * 五个包共用的词汇（骑士团有冲锋、荒兽也有），挂在这条公共前置上才对得上语义。
 * 合并由 ability-registry.ts 做，不看本局勾了哪些包——自定义兵种勾了「淬毒」，
 * 在没开奇想的局里也该照样生效。
 *
 * 顺序有意义：它同时是规则书、编辑器里的显示顺序，也是同一个 stage 上
 * 几条钩子的执行顺序。要重排就整块重排，然后跑一遍行为快照。
 */
/** 石化随当前生命即时变化，阈值以兵种的基础生命上限计算。 */
function belowHalfBaseHealth(def: UnitTypeDef, unit: Unit): boolean {
  return unit.hp * 2 < def.maxHp;
}

const FANTASY_ABILITIES: AbilityDef[] = [
  {
    id: 'forest-walk',
    aiValue: { bonus: 0.05 },
    name: '穿林',
    summary: '森林和丘陵的移动消耗按 1 算。',
    group: 'move',
    hooks: {
      moveCost: (c) => (c.terrain === 'forest' || c.terrain === 'hill' ? 1 : undefined),
    },
  },
  {
    id: 'aura-armor',
    aiValue: { bonus: 0.1, tempoTilt: -0.3 },
    name: '守护光环',
    summary: '2 格内的友军护甲 +2。',
    group: 'support',
    // 2026-11-03：相邻 → 2 格。国王这类"阵眼"不该为了发光环而挤进一线，
    // 2 格刚好是"后排压阵、前排吃满"的距离。
    hooks: { aura: { allyArmor: 2, radius: 2 } },
  },
  {
    id: 'kill-rush',
    aiValue: { bonus: 0.06, tempoTilt: 0.3 },
    name: '收割',
    summary:
      '亲手击杀目标后立即恢复本回合移动力（不恢复攻击次数）。',
    group: 'move',
    hooks: {
      onKill: (c) => {
        c.result.moveBack = true;
      },
    },
  },
  {
    id: 'element-ward',
    name: '同源护壁',
    summary:
      '受到与自身当前属性相同的伤害减半，不同属性伤害照常结算。',
    group: 'defense',
    /*
     * 2026-12-05：**伤害计算搬走了，能力本身留着**。
     *
     * 以前这条能力挂在 `DAMAGE_STAGE.elementMul` 上乘 0.5。现在整段魔法/元素/护壁
     * 都在 `ExpansionHooks.extraTrueDamage` 里一次算完（见 `fantasyExtraTrueDamage`），
     * 这里再改一次就成"减半两遍"。
     *
     * 但**能力条目必须留着**：
     *   · 兵种的 `abilities` 里有它 → 规则书会印出"同源护壁"这条说明；
     *   · 删了能力 id，规则书就少一条，玩家看不出这个兵为什么打不动。
     *
     * 判"这个兵有没有护壁"由钩子那边用 `hasAbility(state, defender, 'element-ward')` 问。
     */
  },
  {
    id: 'leap',
    aiValue: { bonus: 0.1, tempoTilt: 0.4 },
    name: '跳跃',
    summary: '一跃过水：水面、森林、丘陵都按 1 步算。',
    group: 'move',
    hooks: { crossesWater: true },
  },
  {
    id: 'charge',
    aiValue: { bonus: 0.12, tempoTilt: 0.5 },
    name: '冲锋',
    summary: '本回合移动过时，攻击 +5。',
    group: 'attack',
    hooks: {
      damage: [
        {
          stage: DAMAGE_STAGE.attackFlat,
          apply: (c) => {
            if (c.side !== 'attacker') return;
            if (!c.isCounter && c.self.moved) c.damage += 5;
          },
        },
      ],
    },
  },
  {
    id: 'royal-decree',
    aiValue: { bonus: 0.06 },
    name: '王命',
    summary:
      '回合开始时，半径 2 内所有「精英骑兵」晋升为「皇家骑兵」（按血量比例换装）。',
    group: 'support',
    hooks: {
      onTurnStart: [
        {
          stage: TURN_START.aura,
          apply: (c) => {
            const def = c.api.utype(c.state, c.self.type);
            // 新兵种直接从兵种表里取：把它写死在能力里，等于以后改 id 要改两处
            const upgraded = 'royal-cavalry';
            if (!c.state.unitTypes[upgraded]) return;
            let n = 0;
            for (const t of c.state.units) {
              if (t.owner !== c.self.owner || t.type !== 'elite-cavalry' || t.hp <= 0) continue;
              if (c.api.distance(t, c.self) > 2) continue;
              // 按**比例**换血：一个残血的精英骑兵不该换出一匹满血皇家骑兵，
              // 否则"先打残再晋升"就成了白送的补血手段。实现见 core/unit-transform.ts。
              transformUnitType(c.state, t, upgraded);
              // 不写 moved/acted：晋升发生在自己的回合开始，这两个标记刚被重置过。
              // 在这里把它们置 true，等于"被国王看中的骑兵这一回合原地罚站"。
              n += 1;
            }
            if (n > 0) c.api.pushLog(c.state, c.self.owner, `${def.name}：${n} 名精英骑兵晋升为皇家骑兵`);
          },
        },
      ],
    },
  },
  {
    id: 'lifesteal',
    aiValue: { bonus: 0.08 },
    name: '吸血',
    summary: '造成伤害的 40% 转成自己的生命，上限不超过生命上限。',
    group: 'attack',
    hooks: {
      onStrike: [
        {
          stage: STRIKE_STAGE.afterDamage,
          apply: (c) => {
            if (c.damage <= 0 || c.self.hp <= 0) return;
            const def = c.api.utype(c.state, c.self.type);
            const room = def.maxHp - c.self.hp;
            const healed = Math.min(room, Math.round(c.damage * 0.4));
            if (healed > 0) {
              c.self.hp += healed;
              c.result.healed = healed;
            }
          },
        },
      ],
    },
  },
  {
    id: 'fear',
    aiValue: { bonus: 0.08 },
    name: '威吓',
    summary: '相邻的敌军攻击 −2，最多叠两层。',
    group: 'support',
    hooks: { aura: { foeAtk: -2, maxLayers: 2 } },
  },
  {
    id: 'regenerate',
    aiValue: { bonus: 0.08, tempoTilt: -0.3 },
    name: '再生',
    summary: '每回合开始恢复 10% 生命上限。',
    group: 'defense',
    hooks: {
      onTurnStart: [
        {
          stage: TURN_START.self,
          apply: (c) => {
            const def = c.api.utype(c.state, c.self.type);
            if (!c.healable || c.self.hp >= def.maxHp) return;
            // 「强再生」不是另一条回血，而是把这条翻倍——所以它自己不挂钩子，
            // 由这里读一眼。两条同时挂会变成 10%+20%，那不是设计意图。
            const ratio = c.api.hasAbility(c.state, c.self, 'regenerate-plus') ? 0.2 : 0.1;
            c.self.hp = Math.min(def.maxHp, c.self.hp + Math.ceil(def.maxHp * ratio));
          },
        },
      ],
    },
  },
  // ── 奇想兵种包带来的五条 ───────────────────────────────────────────────
  // 这五条都刻意做成"有代价/有前提"的机制，而不是纯数值加成：
  // 飞行要算落点、冲锋要先动过、吸血要真打疼人、威吓要贴上去、再生换的是慢。
  {
    id: 'stone-skin',
    // 翻倍的护甲高于普通减伤估值，半血门槛与移速损失折进权重。
    aiValue: { bonus: 0.15 },
    name: '石化',
    summary:
      '生命低于一半时护甲翻倍、魔法抗性 +4、移动力减半；回到一半以上立刻恢复。',
    group: 'defense',
    hooks: {
      baseStats: {
        ownArmor: {
          label: '石化 ×2',
          modify: (def, unit, armor) => belowHalfBaseHealth(def, unit) ? armor * 2 : undefined,
        },
        extraResist: {
          label: '石化',
          modify: (def, unit, resistance) => belowHalfBaseHealth(def, unit) ? resistance + 4 : undefined,
        },
        finalMove: {
          label: '石化 ×0.5',
          modify: (def, unit, move) => {
            if (!(move > 0) || !belowHalfBaseHealth(def, unit)) return undefined;
            const reduced = Math.max(1, Math.floor(move / 2));
            return reduced === move ? undefined : reduced;
          },
        },
      },
    },
  },
  {
    id: 'vanish',
    aiValue: { bonus: 0.08 },
    name: '隐匿',
    summary:
      '只要这一回合还没动过、没出过手，敌人就得贴到相邻格才看得见它。一出手就现形。',
    group: 'move',
    hooks: {
      hidden: (c) => !c.self.moved && !c.self.acted,
    },
  },
  {
    id: 'phase',
    aiValue: { bonus: 0.06 },
    name: '穿行',
    summary: '可以穿过敌军。',
    group: 'move',
    hooks: { passThrough: true },
  },
  {
    id: 'slow-offroad',
    aiValue: { bonus: 0.04 },
    name: '重甲难行',
    summary: '森林、丘陵、城市的进入消耗翻倍。',
    group: 'move',
    hooks: {
      moveCostMul: (c) =>
        c.terrain === 'forest' || c.terrain === 'hill' || c.terrain === 'city' ? 2 : 1,
    },
  },
  {
    id: 'woodland',
    aiValue: { bonus: 0.05 },
    name: '林地之主',
    summary: '站在森林或丘陵上时护甲 +3。',
    group: 'defense',
    hooks: {
      // AI 读这一条来给地形估价（terrainArmorOf），statArmor 读同一个常量来算实际护甲。
      // 两处必须同源，否则"AI 以为值 3、结算只给 1"这种事会静悄悄地发生。
      terrainArmor: [{ terrains: ['forest', 'hill'], bonus: WOODLAND_ARMOR }],
      statArmor: [
        {
          stage: STAT_STAGE.base,
          apply: (c) => {
            const tile = c.api.tileOf(c.state, c.self);
            if (!tile || (tile.terrain !== 'forest' && tile.terrain !== 'hill')) return;
            c.armor += WOODLAND_ARMOR;
            c.items.push({ label: '林地之主', delta: WOODLAND_ARMOR });
          },
        },
      ],
      armorPhase: [
        {
          stage: ARMOR_STAGE.woodland,
          apply: (c) => {
            // 只有"我挨打"才给自己加甲。出手时加的是对手的甲，那是反向的
            if (c.side !== 'defender') return;
            const tile = c.api.tileOf(c.state, c.self);
            if (!tile || (tile.terrain !== 'forest' && tile.terrain !== 'hill')) return;
            if (!c.ignoreCover) c.armor += 3;
          },
        },
      ],
    },
  },
  {
    id: 'berserk',
    aiValue: { bonus: 0.15 },
    name: '狂暴',
    summary: '生命降到一半或更低时，攻击 +50%。',
    group: 'attack',
    hooks: {
      statAttack: [
        {
          stage: STAT_STAGE.base,
          apply: (c) => {
            const def = c.api.utype(c.state, c.self.type);
            if (c.self.hp * 2 > def.maxHp) return;
            const after = Math.round(c.atk * 1.5);
            c.items.push({ label: '狂暴 ×1.5', delta: after - c.atk });
            c.atk = after;
          },
        },
      ],
      damage: [
        {
          stage: DAMAGE_STAGE.attackMul,
          apply: (c) => {
            // 狂暴是"我打人更疼"，不是"我挨打更疼"
            if (c.side !== 'attacker') return;
            const def = c.api.utype(c.state, c.self.type);
            if (c.self.hp * 2 <= def.maxHp) c.damage = Math.round(c.damage * 1.5);
          },
        },
      ],
    },
  },
  {
    id: 'bloodlust',
    name: '嗜血',
    summary: '回合开始时如果生命低于一半，恢复 15% 生命上限；否则什么也不发生。',
    group: 'defense',
    hooks: {
      onTurnStart: [
        {
          stage: TURN_START.self,
          apply: (c) => {
            const def = c.api.utype(c.state, c.self.type);
            if (!c.healable || c.self.hp * 2 >= def.maxHp) return;
            c.self.hp = Math.min(def.maxHp, c.self.hp + Math.ceil(def.maxHp * 0.15));
          },
        },
      ],
    },
  },
  {
    id: 'regenerate-plus',
    aiValue: { bonus: 0.1, tempoTilt: -0.3 },
    name: '强再生',
    summary: '再生翻倍：每回合开始恢复 20% 生命上限。',
    group: 'defense',
    // 不挂钩子：它读的是「再生」那条（见上面 regenerate 的注释）。
    // 单独存在时没有效果，和以前的实现一致。
  },
  {
    id: 'tracker',
    aiValue: { bonus: 0.05 },
    name: '追猎',
    summary: '和目标每拉开 1 格攻击 +2（最多 +6）。它擅长的是追杀，不是站桩对捅。',
    group: 'attack',
    // 只对**远程**有意义：射程 1 的兵只有贴身才打得到，"拉开一格"永远不成立，
    // 加成恒为 0（地狱犬挂在它身上好几年，等于白带一个技能——2026-11-04 换掉）。
    // 现在没有兵种挂它了；以后要再给，挂给射程 ≥2 的远程。
    // （规则书里"风帆巡航舰带追猎"那句是旧的，那条船其实没有这个能力。）
    hooks: {
      damage: [
        {
          stage: DAMAGE_STAGE.attackFlat,
          apply: (c) => {
            if (c.side !== 'attacker' || c.isCounter) return;
            c.damage += Math.min(6, Math.max(0, (c.distance - 1) * 2));
          },
        },
      ],
    },
  },
  {
    id: 'maul',
    aiValue: { bonus: 0.06 },
    name: '撕咬',
    summary: '对生命已不足一半的目标攻击 +8。它追的是掉队的残兵，不是排好的方阵。',
    group: 'attack',
    /*
     * 2026-11-04：换掉地狱犬的「追猎」。
     *
     * 追猎按"和目标每拉开一格 +2"结算，而地狱犬射程 1——只有贴脸才打得到，
     * 那个加成在真实对局里**恒为 0**。它能通过用例只是因为用例把两只兵摆在
     * 3 格外强行算了一次伤害，正常走位根本摆不出那个局面。
     *
     * 换成"打残血更疼"，正好接住这只兵本来的定位（7 视野、5 移速、
     * 155 金换 20 攻）：它的活儿是追上去收掉已经掉血的散兵，
     * 而不是跟满编方阵对捅——对捅它 40 血 3 甲顶不住。
     */
    hooks: {
      damage: [
        {
          stage: DAMAGE_STAGE.attackFlat,
          apply: (c) => {
            if (c.side !== 'attacker' || c.isCounter) return;
            if (!c.foe) return;
            const def = c.api.utype(c.state, c.foe.type);
            if (c.foe.hp * 2 < def.maxHp) c.damage += 8;
          },
        },
      ],
    },
  },
  {
    id: 'herd',
    name: '群势',
    summary: '每个相邻友军 +2 攻击（最多 +6）。落单的牛头人只是个大个子。',
    group: 'attack',
    hooks: {
      damage: [
        {
          stage: DAMAGE_STAGE.attackFlat,
          apply: (c) => {
            if (c.side !== 'attacker' || c.isCounter) return;
            let allies = 0;
            for (const a of c.state.units) {
              if (a.id === c.self.id || a.owner !== c.self.owner) continue;
              if (c.api.distance(a, c.self) === 1) allies += 1;
              if (allies >= 3) break;
            }
            c.damage += allies * 2;
          },
        },
      ],
    },
  },
  {
    id: 'kite',
    aiValue: { bonus: 0.08, tempoTilt: 0.4 },
    name: '游骑',
    summary: '远程射击时，身边没有敌人 +3 攻击；被贴住 −3。它要的是距离，不是对捅。',
    group: 'attack',
    hooks: {
      damage: [
        {
          stage: DAMAGE_STAGE.rangeFlat,
          apply: (c) => {
            if (c.side !== 'attacker' || c.distance < 2) return;
            const pinned = c.state.units.some(
              (u) =>
                u.id !== c.self.id &&
                u.owner !== c.self.owner &&
                u.hp > 0 &&
                c.api.distance(u, c.self) === 1,
            );
            c.damage += pinned ? -3 : 3;
          },
        },
      ],
    },
  },
  {
    id: 'elf-shot',
    aiValue: { bonus: 0.06 },
    name: '穿隙',
    summary:
      '攻击无视目标脚下的地形加成（森林、丘陵、城头都不顶用）。它不是破甲，重甲照旧是重甲。',
    group: 'attack',
    hooks: {
      armorPhase: [
        {
          stage: ARMOR_STAGE.ignoreCover,
          apply: (c) => {
            if (c.side !== 'attacker') return;
            c.armor -= c.terrainBonus;
            c.ignoreCover = true;
          },
        },
      ],
    },
  },
  {
    id: 'knockback',
    aiValue: { bonus: 0.05 },
    name: '击退',
    summary: '攻击后把目标推开 1 格（后方可站且没人时）。推不动就只是普通一击。',
    group: 'attack',
    hooks: {
      onStrike: [
        {
          stage: STRIKE_STAGE.afterStatus,
          apply: (c) => {
            if (c.target.hp <= 0) return;
            const dx = Math.sign(c.target.x - c.self.x);
            const dy = Math.sign(c.target.y - c.self.y);
            if (dx === 0 && dy === 0) return;
            const nx = c.target.x + dx;
            const ny = c.target.y + dy;
            // 按目标所在那张图判：月球上被击退，不该去查地球那一格站不站得住
            if (!c.api.canStandAt(c.state, boardIdOf(c.target), nx, ny, c.target.type)) return;
            c.target.x = nx;
            c.target.y = ny;
            c.result.pushed = true;
          },
        },
      ],
    },
  },
  {
    /*
     * 拖入深海（海妖，2026-11-22）。
     *
     * 攻击之后把目标**朝自己方向拉两格**。它是"击退"的反向版本，但多一条判据：
     * 目标格如果是水，地面单位就直接淹死——这正是海妖的用法，"站在岸边的人
     * 被拖下水"。水域单位（船）和飞行单位不受这一条影响，它们本来就站得住。
     */
    id: 'drag-to-sea',
    name: '拖入深海',
    summary: '攻击后把目标朝自己拉两格；地面单位被拉进水里会淹死。',
    group: 'attack',
    hooks: {
      onStrike: [
        {
          stage: STRIKE_STAGE.afterStatus,
          apply: (c) => {
            if (c.target.hp <= 0) return;
            const targetDef = c.api.utype(c.state, c.target.type);
            const canFloat = isNaval(targetDef) || targetDef.layer === 'air';
            let pulled = 0;
            for (let i = 0; i < 2; i += 1) {
              const dx = Math.sign(c.self.x - c.target.x);
              const dy = Math.sign(c.self.y - c.target.y);
              if (dx === 0 && dy === 0) break;
              const nx = c.target.x + dx;
              const ny = c.target.y + dy;
              const tile = c.api.tileAt(c.state, boardIdOf(c.target), nx, ny);
              if (!tile) break;
              const water = tile.terrain === 'water' || tile.terrain === 'deep';
              if (water) {
                // 水里：船和飞行照常站，地面单位拖进去就淹死
                c.target.x = nx;
                c.target.y = ny;
                pulled += 1;
                if (!canFloat) {
                  c.api.drown(c.state, c.target);
                  c.api.pushLog(
                    c.state,
                    c.self.owner,
                    `${c.api.utype(c.state, c.self.type).name}把 ${targetDef.name} 拖进了水里`,
                  );
                }
                break;
              }
              // 陆地：这一格要能站（没被占、地形可站），否则拉不动
              if (!c.api.canStandAt(c.state, boardIdOf(c.target), nx, ny, c.target.type)) break;
              c.target.x = nx;
              c.target.y = ny;
              pulled += 1;
            }
            if (pulled > 0) c.result.pushed = true;
          },
        },
      ],
    },
  },
  {
    id: 'poison-hit',
    aiValue: { bonus: 0.06 },
    name: '淬毒',
    summary: '打中活人就让其中毒 3 回合，每回合掉 6% 生命上限。打不死人，但会让它不敢站着。',
    group: 'attack',
    hooks: {
      onHit: [
        {
          stage: HIT_STAGE.status,
          apply: (c) => {
            if (c.api.putStatus(c.state, c.target, 'poison', 3)) c.touched.push('中毒');
          },
        },
      ],
    },
  },
  {
    id: 'burn-hit',
    aiValue: { bonus: 0.06 },
    name: '燃焰',
    // 文案必须跟着规则走：点燃是**按层**的（每层每回合 4 点，最多 3 层），
    // 不是"8% 生命上限"——那是老版本按百分比结算时留下的说法，早就对不上了。
    summary: '打中就让其点燃 1 层：每层每回合掉 4 点生命（最多 3 层）——怕火的兵翻倍。',
    group: 'attack',
    hooks: {
      onHit: [
        {
          stage: HIT_STAGE.status,
          apply: (c) => {
            const n = c.api.addBurnLayer(c.target);
            if (n > 0) c.touched.push(n === 1 ? '点燃' : `点燃 ${n} 层`);
          },
        },
      ],
    },
  },
  {
    id: 'slow-hit',
    aiValue: { bonus: 0.05, tempoTilt: 0.2 },
    name: '霜缚',
    summary: '打中就让其减速 2 回合，移动力 −1（最少 1）。',
    group: 'attack',
    hooks: {
      onHit: [
        {
          stage: HIT_STAGE.status,
          apply: (c) => {
            if (c.api.putStatus(c.state, c.target, 'slow', 2)) c.touched.push('减速');
          },
        },
      ],
    },
  },
  {
    id: 'curse-hit',
    aiValue: { bonus: 0.05 },
    name: '咒缚',
    summary: '打中就让其被咒缚 3 回合，护甲 −4。和普通诅咒不叠加，取强的那一个。',
    group: 'attack',
    hooks: {
      onHit: [
        {
          stage: HIT_STAGE.status,
          apply: (c) => {
            if (c.api.putStatus(c.state, c.target, 'curse-deep', 3)) c.touched.push('咒缚');
          },
        },
      ],
    },
  },
  {
    /*
     * 虚咒：3 格内敌军攻击力 −25%。
     *
     * 和「咒域」（相邻护甲 −2）、「威吓」（相邻攻击 −2）是同一族，但两点不同：
     *   · 半径 3，不是贴脸——它是"站远了也能用"的光环，配女巫 3 射程刚好；
     *   · 按**比例**而不是按点数。点数对高攻单位近乎无效（−2 打 40 攻等于没削），
     *     而女巫要压的恰恰是"对面那一下最狠的"。
     *
     * 取强不叠乘：两个女巫不会变成 −50%。
     */
    id: 'hex-weak',
    aiValue: { bonus: 0.08, tempoTilt: -0.2 },
    name: '虚咒',
    summary: '3 格内的敌军攻击力 −25%（多道虚咒取最强的一条，不叠乘）。',
    group: 'support',
    hooks: { aura: { foeAtkPct: 0.25, radius: 3 } },
  },
  {
    id: 'aoe-immune',
    aiValue: { bonus: 0.08, tempoTilt: -0.25 },
    name: '阵列',
    summary: '免疫溅射伤害：炮火、法术溅射、亡语爆炸都伤不到它。但主目标那一下照吃。',
    group: 'defense',
    hooks: { immuneSplash: true },
  },
  {
    id: 'debuff-immune-1',
    aiValue: { bonus: 0.08, tempoTilt: -0.2 },
    name: '圣洁免疫',
    summary:
      '免疫一级负面状态（中毒、灼烧、减速、诅咒、沉默）；二级及以上负面、增益与中立状态照常生效。',
    group: 'defense',
    hooks: { immuneDebuffTier: 1 },
  },
  {
    id: 'steal-gold',
    name: '窃掠',
    summary: '攻城时额外偷走"伤害 × 2"的金币（不超过对方金库）。砸墙还能顺手捞一笔。',
    group: 'attack',
    hooks: {
      siegeLoot: (c) => {
        if (c.damage <= 0 || !c.city.owner) return;
        const loot = Math.min(c.state.players[c.city.owner].gold, c.damage * 2);
        if (loot > 0) c.result.loot = loot;
      },
    },
  },
  {
    id: 'machine',
    name: '机械',
    summary: '无法被治疗：休整、再生、治疗光环、净化对它的生命值都不生效。它只能靠修。',
    group: 'defense',
    hooks: { healable: false },
  },
  {
    id: 'rebirth',
    name: '重生',
    summary: '阵亡时不立刻倒下，而是留下一枚蛋，由玩家在自己回合选一格孵化（一半生命）。每局一次。',
    group: 'defense',
    hooks: {
      onDeath: (c) => {
        if (c.victim.reborn) return;
        const def = c.api.utype(c.state, c.victim.type);
        // 同一方本来就只该有一个不死鸟，重复登记没有意义；后到的覆盖先到的
        c.state.pendingEgg = {
          owner: c.victim.owner,
          type: c.victim.type,
          x: c.victim.x,
          y: c.victim.y,
          radius: 2,
          // 重生回一半血：从蛋里爬出来只有三成的话，它只是"再死一次"，
          // 而且还得玩家花一次选位的机会去救。一半才算真的站起来。
          hpRatio: 0.5,
        };
        c.api.pushLog(
          c.state,
          c.victim.owner,
          `${def.name} 倒下了，留下一枚蛋——轮到你时选个地方孵化`,
          true,
        );
      },
    },
  },
  /*
   * 英雄（2026-12-30 兵种机制能力化 · 奇想第 1 项）：
   * 以前是兵种表上的 `hero: true` + `unlockCost: N` 两个字段（12 个奇想英雄，52 处引用）。
   * 「英雄」= 同方场上限 1 个 + 首次招募要付解锁金；解锁金数值仍在
   * `def.unlockCost`（能力参数，每个英雄不同），由 valueLabel 现算。
   * 2026-12-30 复查：hero 只有奇想用 → 挪到奇想能力表（不占核心）。
   */
  {
    id: 'hero',
    name: '英雄',
    summary: '同一方场上只能有一个；首次招募要付一笔解锁金（付过一次后永久开放）。',
    group: 'support',
    valueLabel: (def) => {
      const n = numUnitStat(def, 'unlockCost');
      return n > 0 ? `解锁 ${n} 金` : null;
    },
    hooks: { hero: true },
  },
  /*
   * 自损（2026-12-30 兵种机制能力化 · 奇想 6f）：
   * 以前是兵种表上的 `decays: 5` 字段——**全仓只有土墙 1 个兵、只有 1 个值**。
   * 2026-12-30 复查：按用户规矩（只有一个包、一种参数 → 不占核心、不留字段），
   * 能力挪进奇想能力表，数值 5 写死在能力里、`UnitTypeDef.decays` 字段删掉。
   */
  {
    id: 'decays',
    name: '自损',
    summary: '每回合自己损失 5 点生命。',
    group: 'defense',
    hooks: { decays: 5 },
  },
  /*
   * 弹药（2026-12-30 兵种机制能力化 · 奇想 6g）：
   * 以前是兵种表上的 `ammo: 6` 字段——**全仓只有炼金术士 1 个兵、只有 1 个值**。
   * 能力放奇想能力表（不占核心），数值写进钩子（`hooks.ammo: 6`）、删 `UnitTypeDef.ammo` 字段；
   * 核心用 `ammoOf(def)` 读。
   */
  {
    id: 'ammo',
    name: '弹药',
    summary: '弹药有限，打光之后魔法段归零、射程退到 1。',
    group: 'attack',
    valueLabel: () => '6 发',
    hooks: { ammo: 6 },
  },
  {
    id: 'split',
    aiValue: { bonus: 0.1 },
    name: '分裂',
    summary: '阵亡时分裂成两只小史莱姆（有空地才分裂）。所以"打死它"不等于"解决它"。',
    group: 'defense',
    hooks: {
      onDeath: (c) => {
        const def = c.api.utype(c.state, c.victim.type);
        const kid = (rawUnitStat(def, 'splitInto') as string | undefined) ?? 'slimelet';
        let born = 0;
        for (let k = 0; k < 2; k += 1) {
          // 落点按死者那张图找：月球上死掉的史莱姆，小史莱姆也该在月球上，
          // 不能凭空出现在地球同一坐标（那正是"月面幽灵"）。
          const born2 = c.api.spawnNear(c.state, c.victim.owner, kid, c.victim);
          if (!born2) break;
          born += 1;
        }
        if (born > 0) c.api.pushLog(c.state, c.victim.owner, `${def.name} 分裂出 ${born} 只小史莱姆`, true);
      },
    },
  },
  /*
   * 聚合（2026-12-30 能力化 · 奇想 6d）：以前是兵种表上的 `mergeInto: 'slime-boss'` 字段
   *（大史莱姆 1 个兵用）。「合体」改由这条能力表达；`def.mergeInto` 数值仍是能力参数
   *（合成目标是谁），由 valueLabel 现算、fuse 技能与 AI 共读。
   */
  {
    id: 'fuse',
    name: '聚合',
    summary: '和场上至少 2 只同型大史莱姆合体成更强的形态（生命相加，合体后当回合不能行动）。',
    group: 'support',
    valueLabel: () => '合成 slime-boss',
    hooks: {
      /* 2026-12-30 复查：只有大史莱姆 1 个兵 → 数值写进钩子，不再留 `def.mergeInto` 字段 */
      fuse: { into: 'slime-boss' },
    },
  },
  {
    id: 'aura-speed',
    aiValue: { bonus: 0.08 },
    name: '疾行光环',
    summary: '相邻友军移动力 +1。',
    group: 'support',
    hooks: { aura: { allyMove: 1 } },
  },
  {
    id: 'curse-aura',
    aiValue: { bonus: 0.08 },
    name: '咒域',
    summary: '相邻敌军护甲 −2。和威吓是同一类：贴上去让对面变弱，破解办法都是拉开。',
    group: 'support',
    hooks: { aura: { foeArmor: -2, maxLayers: 2 } },
  },
  {
    id: 'heal-aura',
    aiValue: { bonus: 0.12, tempoTilt: -0.25 },
    name: '治疗光环',
    summary: '回合开始时，自己和相邻友军各恢复 10% 生命上限（机械单位除外）。',
    group: 'support',
    hooks: {
      onTurnStart: [
        {
          stage: TURN_START.aura,
          apply: (c) => {
            const def = c.api.utype(c.state, c.self.type);
            let healed = 0;
            for (const t of auraTargets(c, 1)) {
              const td = c.api.utype(c.state, t.type);
              if (!c.api.canBeHealed(c.state, t) || t.hp >= td.maxHp) continue;
              t.hp = Math.min(td.maxHp, t.hp + Math.ceil(td.maxHp * 0.1));
              healed += 1;
            }
            if (healed > 0) c.api.pushLog(c.state, c.owner, `${def.name} 治愈了 ${healed} 个单位`);
          },
        },
      ],
    },
  },
  {
    id: 'purge',
    aiValue: { bonus: 0.05 },
    name: '净化',
    summary: '回合开始时，清除自身与相邻友军的所有一级负面状态（二级及以上不受影响）。',
    group: 'support',
    hooks: {
      onTurnStart: [
        {
          stage: TURN_START.aura,
          apply: (c) => {
            const def = c.api.utype(c.state, c.self.type);
            let cleansed = 0;
            for (const t of auraTargets(c, 1)) {
              /*
               * 2026-12-04 第 10 步：原来是硬编码 4 条（中毒/点燃/减速/诅咒），
               * 后来加的状态一条都不在表里。现在按 polarity + tier 判，
               * 清"所有一级负面"。
               */
              if (purgeDebuffs(t, 1) > 0) cleansed += 1;
            }
            if (cleansed > 0) c.api.pushLog(c.state, c.owner, `${def.name} 净化了 ${cleansed} 个单位的负面状态`);
          },
        },
      ],
    },
  },
  {
    id: 'purge-greater',
    name: '大净化',
    summary: '回合开始时，清除半径 2 内友军的全部负面状态（含二级），不影响增益。',
    group: 'support',
    hooks: {
      onTurnStart: [
        {
          stage: TURN_START.aura,
          apply: (c) => {
            const def = c.api.utype(c.state, c.self.type);
            let cleansed = 0;
            for (const t of auraTargets(c, 2)) {
              /*
               * 2026-12-04 第 10 步：原来是 `t.status = {}`——清一切。
               * 术法加持、护体灵光、圣旗全被一起抹掉，连回轨充能
               * 那个玩家自己的尚方宝剑都没了。
               * 现在只清负面（全部等级），增益和中立留着。
               */
              if (purgeDebuffs(t, Infinity) > 0) cleansed += 1;
            }
            if (cleansed > 0) c.api.pushLog(c.state, c.owner, `${def.name} 净化了 ${cleansed} 个单位的负面状态`);
          },
        },
      ],
    },
  },
  {
    id: 'repair',
    aiValue: { bonus: 0.05 },
    name: '修缮',
    summary: '回合开始时，修复相邻的己方城市 10 点耐久。城下挨打的时候它是第二根血条。',
    group: 'support',
    hooks: {
      onTurnStart: [
        {
          stage: TURN_START.support,
          apply: (c) => {
            const def = c.api.utype(c.state, c.self.type);
            for (const city of c.api.citiesOf(c.state, c.owner)) {
              if (!isActiveCity(city) || boardIdOf(city) !== boardIdOf(c.self) ||
                  distBetweenUnits(c.state, c.self, city) > 1 || city.hp >= city.maxHp) continue;
              // 2026-11-07：6 → 10。符文守卫 165 金、只能修 6 点，在同样价钱上
              // 不如多买一个兵——修城这条线本来就只有这一个兵在走，修得不够狠
              // 就等于不存在（400 局里符文守卫 0 次建造）。
              city.hp = Math.min(city.maxHp, city.hp + 10);
              c.api.pushLog(c.state, c.owner, `${def.name} 修缮 ${c.api.cityName(city)}，+10 耐久`);
            }
          },
        },
      ],
    },
  },
  {
    id: 'build-wall',
    name: '筑墙',
    summary: '回合开始时，在相邻空格立一道土墙（耐久 20，四回合后自己塌）。用来堵路，或者挡一下冲锋。',
    group: 'support',
    hooks: {
      onTurnStart: [
        {
          stage: TURN_START.support,
          apply: (c) => {
            const def = c.api.utype(c.state, c.self.type);
            const wall = def.builds?.[0] ?? 'earth-wall';
            if (!c.state.unitTypes[wall]) return;
            if (!c.api.spawnNear(c.state, c.owner, wall, c.self)) return;
            c.api.pushLog(c.state, c.owner, `${def.name} 立起一道土墙`);
          },
        },
      ],
    },
  },
  {
    /*
     * 布雷：回合开始时，在自己**相邻的一圈**陆地上埋一枚哥布林陷阱。
     *
     * 2026-11-03 之前它不是"布雷"，是"贴着就每回合扣 6 血"——那和"埋了一枚雷"
     * 是两件事：它跟人走、跟着人一起动、还永远只作用在贴脸的那一个身上。
     * 真正的雷应该是**留在格子上**的：埋完你可以走，敌人自己踩上去。
     *
     * 现在走的是 `core/marks.ts` 那层留痕（水雷已经用同一套，见 naval-packs 的
     * `nv-mine`）：引擎负责"什么时候触发、扣不扣次数"，这里只负责"埋在哪"。
     *
     * 上限 6 枚（按布设者算）：不封顶的话，一个陷阱师蹲在原地二十回合，
     * 半张地图都会变成雷区。
     */
    id: 'trap',
    name: '布雷',
    summary: '自己回合开始时，在相邻一圈的陆地上埋一枚哥布林陷阱（全场最多 6 枚，只炸敌人）。',
    group: 'support',
    hooks: {
      onTurnStart: [
        {
          stage: TURN_START.support,
          apply: (c) => {
            const CAP = 6;
            if (markCountOf(c.state, 'gb-mine', c.owner) >= CAP) return;
            const s = c.state;
            const spots: Array<{ x: number; y: number }> = [];
            for (let dy = -1; dy <= 1; dy += 1) {
              for (let dx = -1; dx <= 1; dx += 1) {
                if (dx === 0 && dy === 0) continue;
                const x = c.self.x + dx;
                const y = c.self.y + dy;
                if (x < 0 || y < 0 || x >= earthW(s) || y >= earthH(s)) continue;
                const tile = earthTiles(s)[y * earthW(s) + x];
                if (!tile || !LAND_MINE.on!.includes(tile.terrain)) continue;
                if (tile.cityId) continue; // 城里不埋：那是别人的地板
                if (marksAt(s, x, y).length > 0) continue; // 一格只放一件
                // 已经站人的格子也能埋（"脚下有雷"是最自然的一种），
                // 但埋伏在友军脚下永远炸不到人，所以跳过自己人站着的那格。
                if (s.units.some((u) => u.x === x && u.y === y && u.owner === c.owner)) continue;
                spots.push({ x, y });
              }
            }
            if (spots.length === 0) return;
            // 轮转着挑：永远挑第一个的话，蹲在原地会把雷全堆在同一格
            const pick = spots[(s.turn + c.self.x + c.self.y) % spots.length]!;
            addMark(s, {
              kind: 'gb-mine',
              owner: c.owner,
              x: pick.x,
              y: pick.y,
              charges: 1,
              hidden: true,
            });
            c.api.pushLog(
              s,
              c.owner,
              `${c.api.utype(s, c.self.type).name} 在 ${String.fromCharCode(65 + pick.x)}${pick.y + 1} 埋下一枚哥布林陷阱`,
            );
          },
        },
      ],
    },
  },
  {
    id: 'summoner',
    aiValue: { bonus: 0.14 },
    name: '召唤',
    summary: '每隔几个自己的回合，在相邻空格召唤一个随从（有数量上限）。',
    group: 'support',
    valueLabel: (def) => {
      const spec = def.summon;
      if (!spec) return null;
      return `每 ${spec.every} 回合 · 上限 ${spec.max} 个`;
    },
    hooks: {
      onTurnStart: [
        {
          stage: TURN_START.summon,
          apply: (c) => {
            const def = c.api.utype(c.state, c.self.type);
            const spec = def.summon;
            if (!spec) return;
            if ((c.self.age ?? 0) % Math.max(1, spec.every) !== 0) return;
            const type =
              spec.random && spec.random.length > 0
                ? spec.random[c.api.hashPick(c.state, c.self.x * 37 + c.self.y * 7, spec.random.length)]
                : spec.type;
            if (!type || !c.state.unitTypes[type]) return;
            /*
             * 上限按"这个召唤者产出的所有类型合起来"算，不是按每一种分开算。
             *
             * 2026-11-02 修：原来只数这一次随机抽中的那种，于是「元素召唤师」
             * （random 四种、max 2）实际能养到 4×2=8 只，而它的说明写的是
             * "同时最多 2"。四元素还都不是 summonedOnly，等于把 24 编制吃掉三分之一。
             */
            const outputs = spec.random && spec.random.length > 0 ? spec.random : [type];
            const alive = allOwnedUnits(c.state, c.owner, { includeTimeGap: true }).filter(
              (u) => outputs.includes(u.type),
            ).length;
            if (alive >= spec.max) return;
            if (!c.api.spawnNear(c.state, c.owner, type, c.self)) return;
            c.api.pushLog(c.state, c.owner, `${def.name} 召唤出 ${c.api.utype(c.state, type).name}`);
          },
        },
      ],
    },
  },
  {
    id: 'hatch',
    name: '孵化',
    summary: '在自己的回合开始倒计时；数满后变成另一个兵种，血量按比例带过去。',
    group: 'support',
    valueLabel: () => '2 回合后变成 magic-dragon',
    hooks: {
      /* 2026-12-30 复查：只有魔龙卵 1 个兵 → 数值写进钩子，不再留 `def.hatch` 字段 */
      hatch: { into: 'magic-dragon', turns: 2 },
      onTurnStart: [
        {
          stage: TURN_START.self,
          apply: (c) => {
            const def = c.api.utype(c.state, c.self.type);
            const h = { into: 'magic-dragon', turns: 2 };
            const left = (c.self.hatchLeft ?? h.turns) - 1;
            if (left > 0) {
              c.self.hatchLeft = left;
              return;
            }
            /* 换兵种 + 按比例带血：统一走 core/unit-transform.ts（和原来 rules 里的写法一致） */
            if (transformUnitType(c.state, c.self, h.into)) {
              delete c.self.hatchLeft;
              c.api.pushLog(c.state, c.owner, `${def.name} 孵化成了 ${c.api.utype(c.state, c.self.type).name}`, true);
            }
          },
        },
      ],
    },
  },
  {
    id: 'element-mastery',
    name: '属性精研',
    summary:
      '攻击按当前属性附带效果：火叠加点燃、水施加霜缚（移动 −1）、自然回血 10%、暗使魔法段 ×1.5。',
    group: 'attack',
    hooks: {
      onHit: [
        {
          stage: HIT_STAGE.element,
          apply: (c) => {
            const def = c.api.utype(c.state, c.self.type);
            const own = elementOfUnitIn(c.self) ?? elementOfDef(def);
            if (own === 'fire') {
              const n = c.api.addBurnLayer(c.target);
              if (n > 0) c.touched.push(n === 1 ? '点燃' : `点燃 ${n} 层`);
            } else if (own === 'water') {
              if (c.api.putStatus(c.state, c.target, 'slow', 2)) c.touched.push('霜缚');
            } else if (own === 'nature') {
              const cap = def.maxHp;
              const heal = Math.min(cap - c.self.hp, Math.max(1, Math.round(cap * 0.1)));
              if (heal > 0) {
                c.self.hp += heal;
                c.touched.push(`自然回血 ${heal}`);
              }
            }
            // 暗的那一条在伤害侧（magicMul），这里只管状态和回血
          },
        },
      ],
    },
  },
];

const CORE: Expansion = {
  id: 'fantasy-core',
  scale: 'large',
  name: '奇想·法则',
  // 五个奇想包共用的能力词汇，全在这张表里（实现在上面）
  abilities: FANTASY_ABILITIES,
  summary:
    '奇想兵种的前置基础包：开启「魔法攻击 / 魔法抗性」「属性伤害与弱点」「中毒·点燃·减速·诅咒」四类负面状态，以及「空中层」——飞行单位可以和地面单位站在同一格。',
  hooks: {
    /*
     * 临时魔抗加成（圣旗「魔抗 +4」）。
     *
     * 2026-12-04：魔抗这套东西是奇想包带进来的，不该让状态系统认识它。
     * 状态只负责"还剩几回合"，加多少魔抗由这里自己算。
     * 将来把魔法整段搬进奇想包时，这个钩子一起走。
     */
    modifyExtraResist: ({ unit, extraResist }) => {
      const d = unit.statusData?.['banner'] as { magicRes?: number } | undefined;
      if (!unit.status?.['banner'] || unit.status['banner'] <= 0) return extraResist;
      return extraResist + (d?.magicRes ?? 0);
    },
    onMatchStart: ({ state }) => {
      // 法则包自己不需要改任何数值，它只是"允许这些字段生效"。
      // 留一条开局战报，是为了让玩家在战报里能确认自己确实开了它。
      state.log.push({
        turn: 1,
        player: 'A',
        text: '奇想法则生效：魔法攻击/魔抗、属性伤害、负面状态、空中层',
      });
    },
  },
};

const KNIGHTS: Expansion = {
  id: 'fantasy-knights',
  scale: 'large',
  name: '奇想·骑士团',
  summary:
    '人类王国阵营（18 种兵种）：覆盖剑士、重骑、牧师、法师、刺客与狮鹫/龙骑兵，集物理重甲、治疗净化、隐匿与元素法术于一体；国王可将精英骑兵晋升为皇家骑兵。',
  requires: ['fantasy-core'],
  hooks: {},
  units: [
    // ── 2 级：四种完全不同的"怎么站住" ────────────────────────────────────
    // 同开时代军备时，剑士比重装步兵便宜，保留低价盾墙的用途。
    {
      id: 'swordsman',
      name: '剑士',
      short: '剑',
      era: 2,
      category: 'combat',
      cost: 60,
      move: 2,
      atk: 14,
      armor: 4,
      maxHp: 40,
      range: 1,
      vision: 2,
      abilities: ['shield-wall'],
    },
    // 精英骑兵：原「皇家骑兵」降格而来。4 移动 + 冲锋，价值不在面板，
    // 在"能挑最软的那一格下手"。仍是最便宜的一档骑兵。
    {
      id: 'elite-cavalry',
      name: '精英骑兵',
      short: '精',
      era: 2,
      category: 'combat',
      cost: 125,
      move: 4,
      atk: 16,
      armor: 4,
      maxHp: 40,
      range: 1,
      vision: 3,
      abilities: ['charge'],
    },
    // 皇家骑兵：从 2 代挪到**火器时代**，面板整体抬一档。
    //
    // 挪时代的理由不是"它太强"，而是它原来和精英骑兵挤在同一代同一价位：
    // 两匹马挨着站，贵的那个永远没人买。现在分工清楚了——精英骑兵是
    // 铁器就能买到的机动部队，皇家骑兵是火器时代用钱换的"一锤子"：
    // 38 攻配冲锋，冲开一条线的能力比同价步兵强一截。
    //
    // 数值口径：V = 38 + 0.45×96 + 5×8 + 3 + 2.5×4 + 1.5×4 ≈ 140，V/造价 ≈ 0.60，
    // 落在火器档（0.45~0.65）的上沿——它是这一档最贵的骑兵，值这个位。
    {
      id: 'royal-cavalry',
      name: '皇家骑兵',
      short: '皇',
      era: 3,
      category: 'combat',
      cost: 235,
      move: 4,
      atk: 38,
      armor: 8,
      maxHp: 96,
      range: 1,
      vision: 4,
      abilities: ['charge'],
    },
    // 国王：不靠打，靠"把骑兵变成更好的骑兵"。
    //
    // 王命是**被动**（回合开始自动结算），所以它的价值不取决于玩家点得准不准，
    // 而取决于这一局你带了多少精英骑兵——买它之前先看一眼自己的产线，
    // 这就是它和别的英雄最不一样的地方。
    // 声望光环（守护光环）是配套：国王站的这一片，本来就该比别处难啃。
    {
      id: 'royal-king',
      name: '国王',
      short: '君',
      era: 4,
      category: 'combat',
      cost: 330,
      move: 2,
      atk: 26,
      armor: 10,
      maxHp: 120,
      range: 1,
      vision: 5,
      abilities: ['royal-decree', 'aura-armor'],
    },
    // 游侠：唯一一个"进了林子变强"的远程。走位就是它的护甲。
    {
      id: 'ranger',
      name: '游侠',
      short: '侠',
      era: 2,
      category: 'combat',
      cost: 95,
      move: 3,
      atk: 13,
      armor: 2,
      maxHp: 26,
      range: 3,
      vision: 4,
      abilities: ['forest-walk', 'woodland'],
    },
    // 牧师：不打人，管两件事——回血、洗状态。这两个动作在后期都很贵。
    {
      id: 'priest',
      name: '牧师',
      short: '牧',
      era: 2,
      category: 'combat',
      cost: 105,
      move: 2,
      atk: 9,
      armor: 2,
      maxHp: 30,
      range: 2,
      vision: 4,
      traits: {
        'fantasy-core:magicAtk': 6,
        'fantasy-core:magicRes': 3,
        'fantasy-core:element': 'light'
      },
      abilities: ['heal-aura', 'purge'],
    },
    // 盗贼要打出实际城伤才能窃金。压低与斥候的价差，让早期劫掠有机会回本。
    {
      id: 'thief',
      name: '盗贼',
      short: '贼',
      era: 2,
      category: 'combat',
      cost: 65,
      move: 3,
      atk: 13,
      armor: 2,
      maxHp: 26,
      range: 1,
      vision: 4,
      abilities: ['stealth', 'steal-gold'],
    },
    // ── 3 级 ──────────────────────────────────────────────────────────────
    // 超级重骑：9 甲 67 血，还能冲锋。代价是森林/丘陵/城市的进入消耗翻倍——
    // 平地上它是墙，进了林子它是靶子。这条地形代价比削数值更能定性。
    // 2026-11-07：8 甲 62 血 → 9 甲 67 血。同代的皇家骑兵（235 金）把这一档吃干了，
    // 它 205 金却只多 3 甲、少 34 血——加一档甲不是为了让它变强，是为了让"最硬的一块铁"
    // 这个说法站得住（9 甲是全包最高，和神圣骑士长同档）。
    {
      id: 'cataphract',
      name: '超级重骑',
      short: '重',
      era: 3,
      category: 'combat',
      cost: 205,
      move: 4,
      atk: 24,
      armor: 9,
      maxHp: 67,
      range: 1,
      vision: 3,
      abilities: ['charge', 'slow-offroad'],
    },
    // 法师：魔攻 18 不吃护甲。打重甲是主力，被骑兵贴上是提款机。
    {
      id: 'mage',
      name: '法师',
      short: '法',
      era: 3,
      category: 'combat',
      cost: 150,
      move: 2,
      atk: 7,
      armor: 1,
      maxHp: 24,
      range: 3,
      vision: 4,
      traits: {
        'fantasy-core:magicAtk': 18,
        'fantasy-core:element': 'arcane'
      },
      splash: 1,
    },
    // 刺客：隐匿 + 26 攻。它的强不在换血，在"先手选一个软的打掉"。
    {
      id: 'assassin',
      name: '刺客',
      short: '刺',
      era: 3,
      category: 'combat',
      cost: 135,
      move: 4,
      atk: 26,
      armor: 2,
      maxHp: 28,
      range: 1,
      vision: 3,
      abilities: ['vanish'],
    },
    // 狂战士：半血之后才是它。逼对手在"打死它"和"被它多换一个"之间选。
    {
      id: 'berserker',
      name: '狂战士',
      short: '狂',
      era: 3,
      category: 'combat',
      cost: 120,
      move: 3,
      /*
       * 2026-11-03（三）：改成**连击 2 段、每段 15**（`burst: 2`）。
       *
       * 一次出手打两下，每一下各自减一次护甲——这是连击真正的味道：
       * 对 0~5 甲的兵是加强（两段加起来比一刀多打一截），对重甲反而更钝
       * （15−护甲 再乘 2，护甲越高亏得越多）。半血狂暴对两段各自 ×1.5，
       * 总量仍是一刀时的 1.5 倍，不会因为分段而吃掉加成。
       *
       * 36 血以上的老数据（atk 24 单发）在这里不留兼容：这个兵种只在
       * 「奇想·骑士团」包里，别的单位和扩展一行都没动。
       */
      atk: 15,
      burst: 2,
      armor: 2,
      maxHp: 44,
      range: 1,
      vision: 3,
      abilities: ['berserk'],
    },
    // 圣骑士：全游戏唯一"边挡边奶"的兵。数值不高，但一条线有它就是另一条线。
    {
      id: 'paladin',
      name: '圣骑士',
      short: '圣',
      era: 3,
      category: 'combat',
      cost: 215,
      move: 3,
      atk: 24,
      armor: 7,
      maxHp: 58,
      range: 1,
      vision: 3,
      traits: {
        'fantasy-core:magicAtk': 5,
        'fantasy-core:magicRes': 4,
        'fantasy-core:element': 'light'
      },
      abilities: ['aura-armor', 'heal-aura'],
    },
    // 符文守卫：不打架，修城。城被打到 5 点耐久的时候，它一人顶一次防守。
    {
      id: 'rune-guardian',
      name: '符文守卫',
      short: '符',
      era: 3,
      category: 'combat',
      cost: 165,
      move: 2,
      atk: 18,
      armor: 6,
      maxHp: 50,
      range: 1,
      vision: 3,
      traits: {
        'fantasy-core:magicRes': 5
      },
      abilities: ['repair', 'shield-wall'],
    },
    // ── 4 级 ──────────────────────────────────────────────────────────────
    // 皇家守卫：唯一一个"炮打不动"的兵。它针对的就是溅射体系。
    {
      id: 'royal-guard',
      name: '皇家守卫',
      short: '卫',
      era: 4,
      category: 'combat',
      cost: 255,
      move: 2,
      atk: 26,
      armor: 10,
      maxHp: 66,
      range: 1,
      vision: 2,
      abilities: ['aoe-immune', 'shield-wall'],
    },
    // ── 并入骑士团的三位 ──────────────────────────────────────────────────
    // 这三个原本挂在「荒兽」和「秘法」上，现在收进骑士团：它们的用法
    // 都是"跟着阵线走"，而不是荒兽那种"散开咬人"、秘法那种"站在后面放"。
    // 数值一个没动——这次只换归属，不动平衡，免得以后分不清
    // "是搬家改弱的"还是"本来就弱"。
    //
    // 狮鹫骑士：骑士团唯一的空中单位。五速、六视野，抓后排和探路都靠它。
    {
      id: 'griffin-rider',
      name: '狮鹫骑士',
      short: '鹫',
      era: 3,
      category: 'combat',
      cost: 190,
      move: 5,
      atk: 22,
      armor: 4,
      maxHp: 44,
      range: 1,
      vision: 6,
      flight: true,
      layer: 'air',
    },
    // 龙骑兵：飞行 + 冲锋 + 溅射。三条机制叠在一个兵上，所以面板压得低。
    //
    // 2026-11-07 升到 4 代。原因是它在 3 代的标准池里是首签最强的一张：
    // 时代 3 / 20×20 的 200 局里，"首签摸到龙骑兵"的那一侧胜率 83%（18 局），
    // 和火枪手（92%）、迫击炮（67%）一起构成了 3 代选卡的固定答案。
    // 数值一个不动——升代之后时代谱更硬，等效血被压低，战力自己从 152.7
    // 掉到 132.6，265 金的性价比 6.16 仍在 4 代中位（5.60）之上，
    // 它本来就该是"贵而强"的那张，不需要再补一刀。
    {
      id: 'dragoon-rider',
      name: '龙骑兵',
      short: '龙',
      era: 4,
      category: 'combat',
      cost: 265,
      move: 5,
      atk: 26,
      armor: 6,
      maxHp: 58,
      range: 1,
      vision: 6,
      splash: 1,
      flight: true,
      layer: 'air',
      abilities: ['charge'],
    },
    // 炼金术士：六发。前三发改变战场，后三发是余量，打光就退回近战。
    //
    // 2026-11-07 整体上调一档：代 3 → 4，射程 +1、视野 +1、护甲 +1、血 +10、
    // 魔法 +8（15 → 23），价格 165 → 240。
    //
    // 价格是照"代 4 中位性价比"定的，不是拍脑袋：这套面板把战力从 67.8
    // 推到 114.1（×1.68）。留在 165 金，它的性价比会是 6.88——正好是 4 代
    // 35 个战斗兵里最高的一档（中位 5.60），等于换了个更强的身体还降了价。
    // 240 金把它压回 5.60，即"在 4 代当个标准远程"，这也和它 240 金
    // 落在吸血鬼 / 狼人（235）同一档的事实对得上。
    //
    // 魔攻只给 +8 而不是按血/甲同比例加：它的伤害结构是"六发里前三发改变
    // 战场"，弹药是硬上限，加魔攻的边际收益比加血更陡——+8 已经把一发
    // 对轻甲的期望从 12 抬到 20，再往上就该改弹药数了。
    {
      id: 'alchemist',
      name: '炼金术士',
      short: '炼',
      era: 4,
      category: 'combat',
      cost: 240,
      move: 2,
      atk: 9,
      armor: 3,
      maxHp: 40,
      range: 4,
      vision: 5,
      traits: {
        'fantasy-core:magicAtk': 23,
        'fantasy-core:element': 'fire'
      },
      splash: 1,
      abilities: ['ammo', 'burn-hit'],
    },
    // ── 5 级：圣骑尖刀 ────────────────────────────────────────────────────
    // 独角兽重骑士：骑士团 5 代王牌陆地重骑——高血、高双防、5 速冲锋，且免疫所有一级 debuff
    // （中毒、灼烧、减速、诅咒），专门撕开挂满软控与消耗状态的法术防线；但二级负面（咒缚、
    // 迟缓、熔甲）依然能压住它。
    // 数值对照同代：坦克 400 金（56攻/10甲/88血/3速/射3）、重坦 480 金（60攻/14甲/100血/3速/射3）、
    // 骷髅飞龙 430 金（42攻/8甲/92血/5速空）。它让出射程与飞行，换来 135 血、15 甲 10 魔抗、
    // 6 速近战冲锋（44+5）与一级负面免疫，定价 460 金。
    {
      id: 'unicorn-knight',
      name: '独角兽重骑士',
      short: '独',
      era: 5,
      category: 'combat',
      cost: 460,
      move: 6,
      atk: 44,
      armor: 15,
      maxHp: 135,
      range: 1,
      vision: 6,
      traits: {
        'fantasy-core:magicRes': 10,
        'fantasy-core:element': 'light'
      },
      abilities: ['charge', 'debuff-immune-1'],
    },
  ],
};

/**
 * 哥布林陷阱：哥布林陷阱师埋下的东西（留痕层，不是单位）。
 *
 * 三条刻意的选择：
 *   · **只认陆地**：水面/浅滩/桥都不埋。桥面是最想埋的地方，但那会让
 *     "过桥"变成一个纯掷骰子行为，而且桥本身会被踩塌——两件事叠在一起太吵。
 *   · **只炸敌人**：自己的雷区自己人走过去天经地义，这也是 `trigger: 'enemy'`
 *     存在的原因（水雷同理）。
 *   · **伤害不走进攻公式**：不加护甲、不算地形、不触发反击。雷不跟你讲武德。
 *     10 点：4 代之前一个兵 24~40 血，一枚雷约等于三成血，踩两枚就得回城。
 */
const LAND_MINE: MarkKindDef = {
  // id 仍叫 `gb-mine`：它已经进了存档与战报，改名会让老存档里的陷阱查不到种类。
  // 改的只是显示名——玩家看到的是"哥布林陷阱"。
  id: 'gb-mine',
  name: '哥布林陷阱',
  summary: '敌人踩上来就炸 10 点（按护甲结算）并减速 1 回合，炸完就没。自己人踩不到。',
  tags: ['mine', 'land'],
  hidden: true,
  on: ['plain', 'forest', 'hill', 'mountain', 'plateau', 'valley', 'marsh', 'dune'],
  trigger: 'enemy',
  detect: 1,
  onEnter: (c) => {
    if (!c.unit) return;
    const def = c.api.utype(c.unit.type);
    c.api.hurtPhysical(c.unit, 10, (dealt) => `${def.name} 踩响哥布林陷阱，损失 ${dealt} 点生命`);
    c.api.putStatus(c.unit, 'slow', 1);
    c.api.log(c.mark.owner, `哥布林陷阱命中 ${def.name}`);
  },
};

const BEASTS: Expansion = {
  id: 'fantasy-beasts',
  scale: 'large',
  name: '奇想·荒兽',
  summary:
    '荒野与部族阵营（25 种单位）：包含兽人、哥布林、巨魔、树人、食人魔与多种飞行/水生魔兽，兼顾高机动快攻、召唤战营与重型前排，多数畏惧火系伤害。',
  requires: ['fantasy-core'],
  hooks: {},
  units: [
    // ── 1 级：蛇人当前排、蝙蝠当骚扰（2026-11-07 蝙蝠从二代 90 金压到一代 35 金）
    {
      // 蛇人：2026-11-02 护甲 3→6。它只有一个中毒、没有任何减伤手段，
      // 95 金这个价位上原本被 65 金的长枪兵全面压住。
      // 2026-11-03 平衡调整：护甲 6→8、生命 34→30。往"硬而薄"的方向掰——
      // 同样的有效血量，吃物理更省、吃魔法和穿透更亏，让它和"堆血"的兵分开。
      // 2026-11-04：整兵下放到第 1 代（95 金 / 15 攻 / 34 血 → 72 金 / 12 攻 / 26 血）。
      // 二代那个价位上它是个"贵而慢"的怪，第 1 代拿它当"高甲前排"才有位置——
      // 一级兵全是 2~3 甲的裸身，8 甲在这一档是唯一的卖点。
      id: 'serpent-man',
      name: '蛇人',
      short: '蛇',
      era: 1,
      category: 'combat',
      cost: 72,
      move: 3,
      atk: 12,
      armor: 8,
      // 2026-11-03 数值复核：30 → 34。8 甲挡物理很硬，但 30 血在魔法和
      // 穿透面前一触即溃，100 局零建造。加血是它唯一不会破坏"高甲低血"定位的改法。
      // 2026-11-04 下放到一代后压回 26：一代的对手输出只有 11~13，26 血已经够扛。
      // 2026-11-22：26 → 23（-10%）。8 甲配 26 血在同价位里太耐打，
      // 削血不削甲，保住"高甲低血"的定位，但让它真的怕穿透。
      maxHp: 23,
      range: 1,
      vision: 3,
      abilities: ['poison-hit'],
    },
    // ── 2 级：便宜、快、脆，靠数量和时间差 ────────────────────────────────
    {
      id: 'wolf-rider',
      // 2026-11-22 改名：它是兽人一家的骑兵，名字里得写出来（id 不变）
      name: '兽人狼骑士',
      short: '狼',
      era: 2,
      category: 'combat',
      cost: 55,
      move: 4,
      atk: 11,
      armor: 1,
      // 2026-11-03 数值复核：24 → 30。采用率 66%、交换比 0.21——
      // 造得多、死得也多。加血不加攻：它的问题是"冲过去就没了"，
      // 不是"打不动人"。30 血能让它多扛一次普攻，活着回来才有下一次骚扰。
      maxHp: 30,
      range: 1,
      vision: 4,
      // 便宜、快、不值钱：它不靠打架赢，靠"林子拦不住它"赢。
      abilities: ['forest-walk'],
    },
    // 蜘蛛骑士：无视地形（能掠水、林子丘陵按 1 步）。追不上的侦察。
    // 挂的是「跳跃」不是「飞行」——蜘蛛是跳过去，不是飞过去，名字得跟画面一致。
    {
      id: 'spider-rider',
      name: '蜘蛛骑士',
      short: '蛛',
      era: 2,
      category: 'combat',
      cost: 78,
      move: 4,
      // 2026-11-03 数值复核：13 → 16。每百金输出 6.6、交换比 0.28，
      // 比 55 金的狼骑士还低——同样是"快而脆"，它连骚扰都算不上。
      atk: 16,
      armor: 2,
      maxHp: 28,
      range: 1,
      vision: 6,
      abilities: ['leap'],
    },
    /*
     * 蝙蝠：三段连击，飞着走，脆得像纸。
     *
     * 2026-11-22：名字从「毒蝙蝠」回滚成「蝙蝠」、去掉淬毒、攻击 7 → 9。
     * 三段连击 × 贴毒 = 一只 35 金的兵能把护甲队磨穿，毒在这个价位太赚；
     * 改成纯输出之后它的角色明确成"最便宜的三段连击补刀"。
     * **id 仍是 `poison-bat`**：存档、战报、跑批脚本都认这个 id，改名等于断档。
     *
     * 2026-11-07 整兵重做（原来叫"毒蝙蝠"，90 金 / 22 血 / 带淬毒 / 二代）：
     * 它当时的位置很尴尬——同代有狼骑士（55 金、30 血）、蜘蛛骑士（78 金、4 移 6 视），
     * 90 金买一个 22 血的脆皮，谁都不会买（400 局只出场 14 次）。
     * 现在往下压到**青铜**，35 金 / 10 血，去掉淬毒：它变成"最便宜的三段连击"，
     * 用来补刀和骚扰，而不是站场。id 保持不变（存档、战报、跑批脚本都认它）。
     */
    {
      id: 'poison-bat',
      name: '蝙蝠',
      short: '蝠',
      era: 1,
      category: 'combat',
      cost: 35,
      move: 5,
      atk: 9,
      armor: 1,
      maxHp: 10,
      range: 1,
      vision: 5,
      burst: 3,
      flight: true,
      layer: 'air',
    },
    {
      id: 'centaur',
      name: '半人马',
      short: '人',
      era: 2,
      category: 'combat',
      cost: 105,
      move: 4,
      atk: 13,
      armor: 2,
      maxHp: 30,
      range: 3,
      vision: 4,
      // 机动射手：会跑还要会站。身边干净时那一箭才准。
      abilities: ['kite'],
    },
    // 史莱姆：打死它要花两下，因为第一下只把它变成两只小的。
    {
      // 史莱姆：2026-11-02 生命 36→50。它是"打死要花两下"的单位，
      // 但 36 血连第一下都扛不住——两只小史莱姆还没落地就先没了一个。
      id: 'slime',
      name: '史莱姆',
      short: '史',
      era: 2,
      category: 'combat',
      cost: 60,
      move: 2,
      atk: 9,
      armor: 1,
      maxHp: 50,
      range: 1,
      vision: 2,
      abilities: ['split'],
      traits: {
        'fantasy-core:splitInto': 'slimelet',
        'fantasy-core:weak': { fire: 2 }
      },
    },
    // 哥布林陷阱师：不靠数值，靠"你敢不敢贴上来"。
    {
      id: 'goblin-trapper',
      name: '哥布林陷阱师',
      short: '陷',
      era: 2,
      category: 'combat',
      cost: 80,
      move: 3,
      atk: 12,
      armor: 1,
      maxHp: 24,
      range: 1,
      vision: 4,
      abilities: ['trap'],
    },
    // ── 3 级 ──────────────────────────────────────────────────────────────
    // 树人：林子里是墙，平地上是木头。怕火，被点着要掉双倍。
    {
      id: 'treant',
      name: '树人',
      short: '树',
      era: 3,
      category: 'combat',
      cost: 175,
      move: 2,
      // 2026-11-03 数值复核：23 → 26。
      // 100 局：每百金输出 12.8、每百金承伤 37.6、交换比 0.34——挨得最多、打得最少。
      // 它的定位是"能扛能砸墙的慢树"，那就该在"扛住之后打得出伤害"上补一点。
      atk: 26,
      armor: 6,
      maxHp: 70,
      range: 1,
      vision: 3,
      abilities: ['regenerate', 'woodland', 'siege-master'],
      traits: {
        'fantasy-core:weak': { fire: 1.5 }
      },
    },
    {
      id: 'ogre',
      name: '食人魔',
      short: '魔',
      era: 3,
      category: 'combat',
      cost: 190,
      move: 2,
      atk: 27,
      armor: 5,
      maxHp: 72,
      range: 1,
      vision: 2,
      abilities: ['lifesteal'],
    },
    {
      id: 'minotaur',
      name: '牛头人',
      short: '牛',
      era: 3,
      category: 'combat',
      // 2026-11-07：165 → 155。同代的巨魔 170、食人魔 190 都比它厚，
      // 它唯一的卖点是冲锋 + 群势（身边友军越多越硬），而那要先买得起才行。
      cost: 155,
      move: 3,
      atk: 21,
      armor: 4,
      maxHp: 58,
      range: 1,
      vision: 3,
      abilities: ['charge', 'herd'],
    },
    {
      // 巨魔：怕火（×2）换来的是一身再生 + 石化。
      // 石化让它变成"打不死的两段式"：前半条血是 4 甲 2 移的普通怪，
      // 后半条血变 8 甲 1 移——你越打它越难打，但同时也越追不上你。
      id: 'troll',
      name: '巨魔',
      short: '巨',
      era: 3,
      category: 'combat',
      cost: 170,
      move: 2,
      atk: 24,
      armor: 4,
      maxHp: 68,
      range: 1,
      vision: 3,
      abilities: ['regenerate', 'stone-skin'],
      traits: {
        'fantasy-core:weak': { fire: 2 }
      },
    },
    // 石像鬼：半血从"会飞的石头"变成"会飞的疯子"。
    {
      id: 'gargoyle',
      name: '石像鬼',
      short: '石',
      era: 3,
      category: 'combat',
      cost: 150,
      move: 4,
      // 同上：狂暴变强之后，石像鬼满血时更像个"会飞的石头"，半血才变疯子
      atk: 17,
      armor: 5,
      maxHp: 40,
      range: 1,
      vision: 5,
      traits: {
        'fantasy-core:magicRes': 3
      },
      flight: true,
      layer: 'air',
      abilities: ['berserk'],
    },
    {
      id: 'harpy',
      name: '鹰身女妖',
      short: '鹰',
      era: 3,
      category: 'combat',
      cost: 120,
      move: 6,
      atk: 15,
      armor: 1,
      maxHp: 24,
      range: 2,
      vision: 6,
      flight: true,
      layer: 'air',
    },
    // ── 4 级 ──────────────────────────────────────────────────────────────
    {
      id: 'werewolf',
      name: '狼人',
      short: '狼',
      era: 4,
      category: 'combat',
      cost: 235,
      move: 4,
      // 攻击 25 配 50% 狂暴等于半血 37.5，一台 235 金的绞肉机。压到 22：
      // 满血它只是个厚实的肉盾，掉到一半才变成需要优先处理的麻烦。
      atk: 22,
      armor: 5,
      maxHp: 84,
      range: 1,
      vision: 4,
      abilities: ['berserk', 'bloodlust'],
    },
    // 双头巨人：两段攻击 + 破城。打重甲亏，拆城墙赚。
    {
      id: 'two-head-giant',
      name: '双头巨人',
      short: '双',
      era: 4,
      category: 'combat',
      cost: 300,
      move: 2,
      atk: 27,
      armor: 6,
      maxHp: 88,
      range: 1,
      vision: 3,
      burst: 2,
      abilities: ['siege-master'],
    },
    // ── 5 级：飞行的攻坚 & 移动山岳 ───────────────────────────────────────
    {
      id: 'bone-dragon',
      name: '骷髅飞龙',
      short: '骸',
      era: 5,
      category: 'combat',
      cost: 430,
      move: 5,
      atk: 42,
      armor: 8,
      maxHp: 92,
      range: 1,
      vision: 6,
      flight: true,
      layer: 'air',
      abilities: ['siege-master'],
    },
    // 石巨人：荒兽 5 代超重型陆地肉盾——520 血、13 甲 4 魔抗、2 速、36 中攻近战。
    // 它不靠爆发秒人，也不靠机动绕后，靠的是一座"走得慢但几乎推不倒的活体山岩"死死卡住关键通道：
    // 同代坦克（56攻）或重坦（60攻）都要打十余轮才能掀翻它，但 2 速手短的代价让对手可以选择绕开或远程风筝。
    {
      id: 'stone-giant',
      name: '石巨人',
      short: '岩',
      era: 5,
      category: 'combat',
      cost: 520,
      move: 2,
      atk: 36,
      armor: 13,
      maxHp: 520,
      range: 1,
      vision: 3,
      traits: {
        'fantasy-core:magicRes': 4
      },
    },
    /*
     * ── 2026-11-22 新增八只（用户定）──────────────────────────
     * 哥布林/兽人这一家的低阶兵，加上海里的两只、攻城的一只，
     * 以及一座会自己产兵的营地。
     */
    {
      // 哥布林投矛手：跑得快、射程 3、能钻林子，代价是 16 血一碰就碎。
      id: 'goblin-spearthrower',
      name: '哥布林投矛手',
      short: '矛',
      era: 1,
      category: 'combat',
      cost: 45,
      move: 4,
      atk: 10,
      armor: 1,
      maxHp: 16,
      range: 3,
      vision: 4,
      abilities: ['forest-walk'],
    },
    {
      // 兽人萨满：1 代里最贵的远程，换来 40 血 + 3 甲 + 射程 3。
      id: 'orc-shaman',
      name: '兽人萨满',
      short: '萨',
      era: 1,
      category: 'combat',
      cost: 95,
      move: 2,
      atk: 12,
      armor: 3,
      maxHp: 40,
      range: 3,
      vision: 3,
      // 萨满不是纯数值块：身边友军每回合回一点（heal-aura）
      abilities: ['heal-aura'],
    },
    {
      // 哥布林皮划艇：最便宜的水面火力，4 移 2 射程，血薄。
      id: 'goblin-kayak',
      name: '哥布林皮划艇',
      short: '艇',
      era: 2,
      category: 'combat',
      cost: 60,
      move: 4,
      atk: 10,
      armor: 1,
      maxHp: 22,
      range: 2,
      vision: 3,
      // 打了就跑：水上唯一会风筝的廉价火力
      abilities: ['kite', 'naval-surface'],
    },
    {
      // 海妖：射程 3 的水面炮台，攻击后把目标往自己这边拖两格；
      // 地面单位被拖进水里直接淹死（能力见 drag-to-sea）。
      id: 'siren',
      name: '海妖',
      short: '妖',
      era: 4,
      category: 'combat',
      cost: 200,
      move: 4,
      atk: 20,
      armor: 3,
      maxHp: 45,
      range: 3,
      vision: 4,
      abilities: ['drag-to-sea', 'naval-surface'],
    },
    {
      // 矮人攻城车：4 速重甲铁箍冲车，带破城。2 代重装高速攻城主力，能扛箭塔火力强冲城墙。
      id: 'dwarf-siegecart',
      name: '矮人攻城车',
      short: '攻',
      era: 2,
      category: 'combat',
      cost: 135,
      move: 4,
      atk: 24,
      armor: 7,
      maxHp: 85,
      range: 1,
      vision: 3,
      abilities: ['siege-master'],
    },
    {
      // 哥布林战营：每回合自动产一个小兵（summoner + summon.every = 1），
      // 上限 3 个——它是"免费的产线"，不是第二座城。
      id: 'goblin-warcamp',
      name: '哥布林战营',
      short: '营',
      era: 1,
      category: 'building',
      cost: 160,
      move: 0,
      atk: 4,
      armor: 4,
      maxHp: 45,
      range: 1,
      vision: 3,
      abilities: ['summoner'],
      summon: { type: 'goblin-grunt', every: 1, max: 3 },
    },
    {
      // 哥布林小兵：战营产出来的，不进产兵表（summonedOnly）。
      id: 'goblin-grunt',
      name: '哥布林小兵',
      short: '卒',
      era: 1,
      category: 'combat',
      cost: 20,
      move: 3,
      atk: 7,
      armor: 1,
      maxHp: 14,
      range: 1,
      vision: 2,
      summonedOnly: true,
    },
    {
      // 兽人步兵：酋长战吼召出来的四个，高肉低速。
      id: 'orc-grunt',
      name: '兽人步兵',
      short: '兽',
      era: 2,
      category: 'combat',
      cost: 55,
      move: 2,
      atk: 12,
      armor: 3,
      maxHp: 45,
      range: 1,
      vision: 2,
      summonedOnly: true,
    },
  ],
  // 哥布林陷阱是"荒兽"这一家带来的格子上的东西（陷阱师埋的）
  marks: [LAND_MINE],
};

const ARCANE: Expansion = {
  id: 'fantasy-arcane',
  scale: 'large',
  name: '奇想·秘法',
  summary:
    '法术与亡者：德鲁伊、死灵法师、吟游诗人、巫医、女巫、诅咒骑士、诅咒师、幻术师、元素召唤师、四种元素、幽灵、吸血鬼、僵尸、恶魔、地狱犬、机关傀儡、精灵弓手，以及被召唤的骷髅、小恶魔、幻象、土墙。',
  requires: ['fantasy-core'],
  hooks: {},
  units: [
    // ── 1 级：一具会走路的掩体。全包唯一的一级兵 ──────────────────────────
    {
      // 僵尸：一回合只能走一格。它存在的意义是挡在门口，不是输出。
      // 2026-11-04：下放到第 1 代，跟着把价和数值一起压下来
      // （70 金 / 13 攻 / 52 血 → 45 金 / 9 攻 / 42 血）。
      // 一代的兵都在 25~50 金、11~14 攻这个区间，52 血 70 金的僵尸
      // 在这一档是"谁也打不死、谁也追不上"，放在一代只能当纯沙包，
      // 所以血量必须跟着降——不然它会变成一道 45 金的门。
      id: 'zombie',
      name: '僵尸',
      short: '僵',
      era: 1,
      category: 'combat',
      cost: 45,
      move: 1,
      atk: 9,
      armor: 3,
      maxHp: 42,
      range: 1,
      vision: 2,
      // 它一回合只能走一格，所以"没挪窝就减伤"对它来说几乎是常驻的——
      // 这不是白送：想吃到它就得放弃推进，一座会走路的掩体换不来一座城。
      abilities: ['shield-wall'],
      traits: {
        'fantasy-core:weak': { fire: 2 }
      },
    },
    // ── 2 级 ──────────────────────────────────────────────────────────────
    // 吟游诗人：两个光环。它自己不打，但它让三条线同时变快、变狠。
    {
      id: 'bard',
      name: '吟游诗人',
      short: '吟',
      era: 2,
      category: 'combat',
      cost: 115,
      move: 3,
      atk: 10,
      armor: 2,
      maxHp: 28,
      range: 2,
      vision: 4,
      abilities: ['aura-command', 'aura-speed'],
    },
    // ── 3 级：法术一档，全部脆、全部靠射程活 ───────────────────────────────
    {
      id: 'druid',
      name: '德鲁伊',
      short: '德',
      era: 3,
      category: 'combat',
      cost: 155,
      move: 2,
      atk: 8,
      armor: 2,
      maxHp: 30,
      range: 3,
      vision: 4,
      traits: {
        'fantasy-core:magicAtk': 15,
        'fantasy-core:element': 'nature'
      },
      abilities: ['woodland', 'forest-walk'],
    },
    // 死灵法师：每 2 回合一个骷髅，最多 4 个。它转变的是"时间"，不是伤害。
    {
      id: 'necromancer',
      name: '死灵法师',
      short: '灵',
      era: 3,
      category: 'combat',
      cost: 175,
      move: 2,
      atk: 8,
      armor: 1,
      maxHp: 28,
      range: 3,
      vision: 4,
      traits: {
        'fantasy-core:magicAtk': 12,
        'fantasy-core:element': 'dark'
      },
      abilities: ['summoner'],
      summon: { type: 'skeleton', every: 2, max: 4 },
    },
    {
      id: 'witch-doctor',
      name: '巫医',
      short: '巫',
      era: 3,
      category: 'combat',
      cost: 185,
      move: 2,
      atk: 10,
      armor: 2,
      maxHp: 32,
      range: 3,
      vision: 4,
      traits: {
        'fantasy-core:magicAtk': 10,
        'fantasy-core:element': 'nature'
      },
      splash: 1,
      abilities: ['heal-aura'],
    },
    // 女巫：一片伤害 + 诅咒 + 一点魔攻。三种频率压在同一格上。
    {
      // 女巫：2026-11-02 护甲 1→2、生命 26→30（之前是所有法师里最脆的一个，
      // 而她的价值要靠"贴上去打三格"才能兑现，站不住就什么都做不了）。
      //
      // 2026-11-07 整兵下放到第 2 代，数值与造价一起降：
      //   160 金 / 攻 7 魔 13 / 血 30  →  120 金 / 攻 5 魔 9 / 血 24
      // 依据不是"看着贵"，是同一把尺子量出来的：改之前她新尺子 4.76、旧尺子 4.06，
      // 是三代远程里最划算的一档；而三代真正的毛病是**九个远程挤在 120~175 金**
      // （见 docs/FANTASY-OVERLAP.md 的 G10）。把她挪到二代，那个坑位少一个，
      // 二代多一个"带溅射的法师"——二代原来只有游侠和半人马两个远程，
      // 都是单体。
      // 降完之后：新 3.87 / 旧 3.19，落在这代的 2.34~4.66 / 1.72~3.30 区间里偏上，
      // 位置在游侠（4.10 / 3.30）之下——她多出溅射、掠空、虚咒三样，值这个差。
      //
      // 2026-11-07 三次调整（当天，推翻上面那次）：删掉「掠空」、血 19 → 25。
      //
      // 选卡体检 100 局（docs/DRAFT-STATS-2026-11-07.md）量出来的：她在时代 1
      // 胜率 87.2%（n=86，z=+10.3），进池 87%、被选率 100%，抢不到就输。
      // 查下来跟血量无关——「掠空」带 airLayer，她在**空中层**，而时代 1 的
      // 地面近战射程全是 1，canStrike 对空中单位要求射程 ≥ 2，根本打不到她；
      // 唯一能对空的弓手每局都被 AI 禁掉。于是 115 金的 3 射程法师在青铜局无解，
      // 19 血一点不重要——上一刀砍在了不需要砍的地方。
      //
      // 现在：删掉掠空，她重新变成"能被近战围死的远程"，血回调到 25
      // （比原来的 30 少一点、比 19 像个活人）；115 金的价位不动。
      // 代价要认：她不能再掠水，森林丘陵也不再按 1 步算，移速仍是 2。
      id: 'witch',
      name: '女巫',
      short: '女',
      era: 2,
      category: 'combat',
      cost: 115,
      move: 2,
      atk: 5,
      armor: 2,
      maxHp: 25,
      range: 3,
      vision: 5,
      traits: {
        'fantasy-core:magicAtk': 9,
        'fantasy-core:element': 'dark'
      },
      splash: 1,
      // 「咒缚」换成「虚咒」（3 格内敌军攻击力 −25%）：原来那套"打中才贴护甲 −4"
      // 要靠她站到射程里才有用，而她是全场最脆的法师——换成常驻光环之后，
      // 她的价值从"敢不敢贴"变成"站在哪"，这才是这个兵种该有的问题。
      // 「掠空」见上面那段：它是"打不到"的根源，不是"站得住"的补丁。
      abilities: ['hex-weak'],
    },
    {
      id: 'cursed-knight',
      name: '诅咒骑士',
      short: '咒',
      era: 3,
      category: 'combat',
      cost: 195,
      move: 4,
      atk: 22,
      armor: 6,
      maxHp: 54,
      range: 1,
      vision: 3,
      abilities: ['charge', 'curse-aura'],
    },
    {
      id: 'curser',
      name: '诅咒师',
      short: '诅',
      era: 3,
      category: 'combat',
      cost: 145,
      move: 2,
      atk: 8,
      armor: 1,
      maxHp: 28,
      range: 3,
      vision: 4,
      traits: {
        'fantasy-core:magicAtk': 12,
        'fantasy-core:element': 'dark'
      },
      abilities: ['curse-hit', 'fear'],
    },
    // 幻术师：召唤"幻象"——攻击力是真的，血是假的。诱它来打你。
    {
      id: 'illusionist',
      name: '幻术师',
      short: '幻',
      era: 3,
      category: 'combat',
      cost: 160,
      move: 2,
      atk: 8,
      armor: 1,
      maxHp: 26,
      range: 3,
      vision: 5,
      traits: {
        'fantasy-core:magicAtk': 10
      },
      abilities: ['summoner'],
      summon: { type: 'phantom', every: 3, max: 2 },
    },
    {
      id: 'fire-elemental',
      name: '火元素',
      short: '火',
      era: 3,
      category: 'combat',
      cost: 170,
      move: 3,
      atk: 21,
      armor: 4,
      maxHp: 48,
      range: 1,
      vision: 4,
      traits: {
        'fantasy-core:magicAtk': 8,
        'fantasy-core:element': 'fire',
        'fantasy-core:weak': { water: 2 }
      },
      abilities: ['burn-hit'],
    },
    {
      id: 'water-elemental',
      name: '水元素',
      short: '水',
      era: 3,
      category: 'combat',
      cost: 160,
      move: 3,
      atk: 17,
      armor: 4,
      maxHp: 52,
      range: 1,
      vision: 4,
      traits: {
        'fantasy-core:magicAtk': 6,
        'fantasy-core:element': 'water',
        'fantasy-core:weak': { fire: 1.5 },
        'fantasy-core:resist': { water: 0.7 }
      },
      abilities: ['slow-hit'],
      // 抗性按倍率算：这里是"水伤打七折"，不是"少挨 4 点"
    },
    // 土元素：10 甲 + 每回合立一道墙。它的作用是"把路堵住"，不是"打死谁"。
    {
      id: 'earth-elemental',
      name: '土元素',
      short: '土',
      era: 3,
      category: 'combat',
      cost: 190,
      move: 2,
      atk: 20,
      armor: 9,
      maxHp: 66,
      range: 1,
      vision: 2,
      traits: {
        'fantasy-core:magicRes': 4
      },
      abilities: ['build-wall'],
      builds: ['earth-wall'],
    },
    {
      id: 'air-elemental',
      name: '风元素',
      short: '风',
      era: 3,
      category: 'combat',
      cost: 165,
      move: 5,
      atk: 19,
      armor: 3,
      maxHp: 42,
      range: 1,
      vision: 5,
      flight: true,
      layer: 'air',
      abilities: ['knockback'],
    },
    // 幽灵：穿行 + 5 魔抗。堵枪眼对它无效；怕光，天使和圣骑士能治它。
    {
      id: 'ghost',
      name: '幽灵',
      short: '魂',
      era: 3,
      category: 'combat',
      cost: 130,
      move: 4,
      atk: 18,
      armor: 2,
      maxHp: 30,
      range: 1,
      vision: 4,
      traits: {
        'fantasy-core:magicRes': 5,
        'fantasy-core:weak': { light: 2 }
      },
      abilities: ['phase'],
    },
    // 地狱犬：7 视野 + 撕咬。它专杀撤退的残兵，正面顶不住。
    {
      id: 'hellhound',
      name: '地狱犬',
      short: '犬',
      era: 3,
      category: 'combat',
      cost: 155,
      move: 5,
      atk: 20,
      armor: 3,
      maxHp: 40,
      range: 1,
      vision: 7,
      // 2026-11-04：追猎 → 撕咬。射程 1 的兵吃不到"拉开距离"的加成，
      // 见 maul 那段注释。
      abilities: ['maul'],
    },
    // 精灵弓手：射程 5、视野 7。它的工作是在对面还没看清它的时候先开火。
    {
      id: 'elf-archer',
      name: '精灵弓手',
      short: '精',
      era: 3,
      category: 'combat',
      cost: 175,
      move: 3,
      atk: 22,
      armor: 2,
      maxHp: 30,
      range: 5,
      vision: 7,
      // 5 格射程 + 7 格视野 + 无视掩护：它是全场唯一"先看见、先开枪"的兵。
      // 代价是 30 血 2 甲，被任何骑兵摸到就没了。
      abilities: ['elf-shot'],
    },
    // ── 4 级 ──────────────────────────────────────────────────────────────
    {
      id: 'elementalist',
      name: '元素召唤师',
      short: '召',
      era: 4,
      category: 'combat',
      cost: 280,
      move: 2,
      atk: 10,
      armor: 3,
      maxHp: 34,
      range: 3,
      vision: 5,
      traits: {
        'fantasy-core:magicAtk': 14
      },
      abilities: ['summoner'],
      // 随机召唤：种子决定，回放对得上
      summon: {
        random: ['fire-elemental', 'water-elemental', 'earth-elemental', 'air-elemental'],
        every: 3,
        max: 2,
      },
    },
    {
      id: 'vampire',
      name: '吸血鬼',
      short: '血',
      era: 4,
      category: 'combat',
      cost: 235,
      move: 5,
      atk: 28,
      armor: 5,
      maxHp: 56,
      range: 1,
      vision: 5,
      flight: true,
      layer: 'air',
      abilities: ['lifesteal'],
      traits: {
        'fantasy-core:weak': { fire: 2, light: 2 }
      },
    },
    // 机关傀儡：不会好起来的兵。能一直打，但不能一直撑。
    {
      id: 'clockwork-golem',
      name: '机关傀儡',
      short: '械',
      era: 4,
      category: 'combat',
      cost: 245,
      move: 2,
      atk: 30,
      armor: 9,
      maxHp: 72,
      range: 1,
      vision: 3,
      abilities: ['machine', 'shield-wall'],
    },
    // ── 5 级 ──────────────────────────────────────────────────────────────
    // 恶魔：飞行 + 亡语爆炸 + 每 3 回合一个小恶魔。三条都是"死了也不亏"。
    {
      id: 'demon',
      name: '恶魔',
      short: '恶',
      era: 5,
      category: 'combat',
      cost: 400,
      move: 5,
      atk: 42,
      armor: 7,
      maxHp: 78,
      range: 2,
      vision: 6,
      traits: {
        'fantasy-core:magicAtk': 10,
        'fantasy-core:element': 'fire'
      },
      flight: true,
      layer: 'air',
      abilities: ['kamikaze', 'summoner'],
      summon: { type: 'imp', every: 3, max: 2 },
    },
    // ── 被召唤的（不进产线、不占编制） ────────────────────────────────────
    ...SUMMONED_UNITS,
  ],
};

/**
 * 英雄包：五个全场唯一、首次招募要付解锁费的大家伙。
 *
 * 为什么单独成包而不是混进上面三个：有人就是想打一场没有 560 金大件的仗。
 * 英雄对局节奏的影响是质变级的（一个九头蛇能顶半支部队），所以它必须
 * 是一个可以被整体关掉的选择，而不是藏在兽群里的一行数据。
 */
// 九个英雄的 id。原先只列了最早那五个，后来加的刺客大师、史莱姆牢大
// 和这次的两个都没跟上——这张表是"英雄包里有谁"的唯一清单，
// 漏一个，界面按它筛兵就会少一个能买的英雄。
const HERO_IDS = [
  'dwarf-king',
  'phoenix',
  'archmage',
  'angel',
  'assassin-master',
  'slime-boss',
  'night-necromancer',
  'holy-knight-lord',
  'sword-saint',
  'evil-dragon-king',
];

// 英雄数值在技能化之后整体上调过一档（攻/血各 +5% 上下）。
//
// 原因不是"英雄不够强"，是"英雄不够值"：技能化之后每回合多了一次要做的决定，
// 但面板没动，等于同样的钱买到了更多操作负担。护甲/魔抗/射程/移动一律不动——
// 那几项每加一档就是换一个量级（护甲尤其非线性），跟"略微提升"不是一回事。
//
// 第二次上调：血量整体 ×1.2，造价跟着涨半成（+20~30 金）。
//
// 只动血，不动攻。英雄的问题从来不是"打不死人"，是"太容易先死"：
// 一个 520 金的单位被对面两轮集火就没了，玩家下次就不敢买了，买了也只敢
// 缩在城后——英雄一旦不能上前线，技能里那些"贴上去才值"的效果（投斧、
// 烈焰俯冲、降临）就全废了。血量是唯一能把"敢不敢上"改过来的那一项。
//
// 加血必然要抬价，否则英雄在性价比上直接压死同费普通兵；但**只能略微涨**：
// 涨到 600 以上，五个英雄就变成"解锁费之后再交一道钱墙"，节奏被拖垮的是
// 玩家自己。所以按 +半成 走，谁的血涨得多谁多掏一点，最终都还落在原档位里。
const HERO_UNITS: UnitTypeDef[] = [
  /*
   * 精灵女王（2026-11-22 新增）：五代英雄，六边形远程（射程 6）。
   *
   * 技能「林海」整局一次：五格内**非水域**地形改成森林、维持五回合；
   * 范围内的友军同时获得「穿林」与「林地之主」。它不是伤害技，是**改地形**的技——
   * 把一片开阔地变成自家的林子：穿林让友军在林子里只花 1 点移动，林地之主给
   * +3 护甲。打完之后这片地会变回原样，所以选在哪一格放，是这一局要算的事。
   */
  {
    id: 'elf-queen',
    name: '精灵女王',
    short: '灵',
    era: 5,
    category: 'combat',
    cost: 560,
    move: 4,
    atk: 36,
    armor: 5,
    maxHp: 105,
    range: 6,
    vision: 6,

    traits: { 'fantasy-core:unlockCost': 180 },
    abilities: ['hero', 'forest-walk', 'woodland', 'elf-shot'],
    skills: [
      {
        id: 'forest-tide',
        name: '林海',
        summary: '五格内非水域地形化为森林，持续 5 回合；范围内友军获得穿林与林地之主。整局一次。',
        effect: 'forest-tide',
        charges: 1,
        regen: 999,
        radius: 5,
        power: 5,
      },
    ],
  },
  /*
   * 兽人酋长（2026-11-22 新增）：**第二代的英雄**。
   *
   * 之前英雄全在 3~8 代，二代局一个可买的英雄都没有——早期局只能拼普通兵。
   * 它的定位是"扛线 + 一次翻盘"：6 甲 120 血，但 2 移以外只有 3 移，
   * 追不上轻骑；战吼整局一次，召出来的四个兽人步兵是"顶住这一波"用的，
   * 不是第二支军队（2 移、45 血、12 攻）。
   */
  {
    id: 'orc-chieftain',
    name: '兽人酋长',
    short: '酋',
    era: 2,
    category: 'combat',
    // 300：这条线要求"血厚了价也得跟着走"，260 会被按三代写的下限卡住
    cost: 300,
    move: 3,
    atk: 22,
    armor: 6,
    maxHp: 120,
    range: 1,
    vision: 3,

    traits: { 'fantasy-core:unlockCost': 80 },
    abilities: ['hero', 'shield-wall'],
    skills: [
      {
        id: 'war-cry',
        name: '战吼',
        summary: '整局只能喊一次：在身边召出 4 个兽人步兵。',
        effect: 'summon-squad',
        // 充能 1 发、999 回合回一发 = 整局只此一次（见 SkillDef.charges 的注释：
        // 冷却和充能二选一，这里要的是"总量 1"，不是"隔多少回合能再放"）
        charges: 1,
        regen: 999,
        power: 4,
      },
    ],
  },
  // 矮人王：近战是本职（atk 32，射程 1），投斧是**技能**（开一回合，射程 3 但只有六成）。
  //
  // 改动前它是"射程 3 的兵，贴身打不打折"，等于永远在远程位。现在默认只能近身，
  // 想投斧得自己开——这样"贴上去还是站远点"才是每回合真要做的一个决定。
  // 造价 300 → 340：多了一个可选技能，价格得跟着走一点。
  {
    id: 'dwarf-king',
    name: '矮人王',
    short: '王',
    era: 3,
    category: 'combat',
    cost: 360,
    move: 2,
    atk: 34,
    armor: 8,
    maxHp: 101,
    range: 1,
    vision: 4,

    traits: { 'fantasy-core:unlockCost': 150 },
    abilities: ['hero', 'aura-armor', 'shield-wall'],
    skills: [
      {
        id: 'throw-axe',
        name: '投斧',
        summary:
          '投出一斧：射程 3、隔着一格以上只有六成伤害。',
        effect: 'throw-axe',
        cooldown: 1,
        power: 0.6,
      },
    ],
  },
  /*
   * 九头蛇：**不再是英雄**（2026-11-22 用户定）。
   *
   * 以前它是第十一个英雄——自带「再生」主动技、每局只能招一只、还要付解锁费。
   * 但它的"强再生"本来就是被动（见 regenerate-plus：把每回合 10% 翻成 20%），
   * 主动那一下只是把同一件事又做了一遍。把英雄身份摘掉之后它变成一只**普通的高价
   * 肉盾**：谁都能买、想买几只买几只，代价是数值和价格都跟着下调。
   */
  {
    id: 'hydra',
    name: '九头蛇',
    short: '九',
    era: 4,
    category: 'combat',
    cost: 360,
    move: 3,
    atk: 30,
    armor: 6,
    maxHp: 115,
    range: 1,
    vision: 4,
    abilities: ['regenerate-plus', 'siege-master'],
    traits: {
      'fantasy-core:weak': { fire: 2 }
    },
  },
  // 不死鸟：每局从灰烬里站起来一次。它不硬，但它死不完。
  {
    id: 'phoenix',
    name: '不死鸟',
    short: '凤',
    era: 4,
    category: 'combat',
    cost: 480,
    move: 6,
    atk: 38,
    armor: 4,
    maxHp: 89,
    range: 2,
    vision: 7,
    traits: {
      'fantasy-core:unlockCost': 220,
      'fantasy-core:magicAtk': 10,
      'fantasy-core:element': 'fire'
    },

    flight: true,
    layer: 'air',
    abilities: ['hero', 'rebirth'],
    skills: [
      {
        id: 'dive',
        name: '烈焰俯冲',
        summary: '本回合移动 +2，攻击额外点燃两层。',
        effect: 'dive',
        cooldown: 2,
        power: 2,
      },
    ],
  },
  // 至尊法师：溅射 2 格加 36 点魔攻。打的是"一片阵型"，不是一个兵。
  // 属性不再自动轮换，改成每回合自己切一次（见 skills）：自动轮换等于
  // "你只有四分之一的回合是火属性"，而火要烧谁是你自己该判断的事。
  {
    id: 'archmage',
    name: '至尊法师',
    short: '尊',
    era: 5,
    category: 'combat',
    cost: 640,
    move: 2,
    // 攻 0：它的伤害**全部**来自魔法段（36 点，只被魔抗挡）。
    // 以前给 10 点物理是为了"至少能敲一下"，代价是每一下都要先减对方护甲，
    // 打重甲兵时这 10 点永远是 0——留着只会让人以为它能肉搏。
    // 现在的分工很清楚：物理归零、魔法拉满，护甲再高也躲不掉那 36 点。
    atk: 0,
    // 护甲 6 → 10、魔抗 10 → 14、射程 5 → 6、视野 8 → 9：
    // 这一档换的是"站得住、看得远、够得着"。它不是靠血厚活下来的兵，
    // 而是靠"对面还没走到就已经挨了两轮"。
    armor: 10,
    maxHp: 72,
    range: 6,
    vision: 9,
    traits: {
      'fantasy-core:unlockCost': 350,
      'fantasy-core:magicAtk': 36,
      'fantasy-core:magicRes': 14,
      'fantasy-core:element': 'fire',
      /* 能切哪四种属性：走 unitStats 口子的 `cycle` 键（读 `cycleOfDef`） */
      'fantasy-core:cycle': ['fire', 'water', 'nature', 'dark'],
    },
    // 法抗 14 让它不至于被对面一发法师打回原形：至尊法师该是"法师里的法师"，
    // 对轰的时候不能比对面脆。
    splash: 2,

    // 属性不再只是"这一回合上什么状态"，而是四种形态：
    // 火/水继续压状态，自然变成自愈，暗变成纯粹的伤害放大（见 element-mastery）。
    // 「同源护壁」是这次加的：火属性的至尊法师被火打只吃一半——
    // 它自己的属性就是它的护甲，切属性同时在换"怕什么、不怕什么"。
    abilities: ['hero', 'element-mastery', 'element-ward'],
    skills: [
      {
        id: 'shift',
        name: '转属性',
        summary: '切到下一种属性（火→水→自然→暗）。火=点燃、水=霜缚、自然=攻击时自愈、暗=魔法段 ×1.5。',
        effect: 'cycle',
        cooldown: 1,
      },
    ],
  },
  // 天使：高甲 + 6 魔抗 + 群体治愈 + 一次大范围「降临」。
  //
  // 大净化从被动改成技能，并且半径从 1 拉到 3：被动版只够得着贴身的三个兵，
  // 而"清掉一条线上的中毒和诅咒"本来就该是一个主动决定——净化什么时候放，
  // 取决于对面法师什么时候出手，而不是取决于天使站在哪。
  {
    id: 'angel',
    name: '天使',
    short: '使',
    era: 5,
    category: 'combat',
    cost: 600,
    move: 5,
    atk: 42,
    armor: 10,
    maxHp: 151,
    range: 1,
    vision: 7,
    traits: {
      'fantasy-core:unlockCost': 250,
      'fantasy-core:magicAtk': 12,
      'fantasy-core:magicRes': 6,
      'fantasy-core:element': 'light'
    },

    flight: true,
    layer: 'air',
    abilities: ['hero', 'heal-aura'],
    skills: [
      {
        id: 'descend',
        name: '降临',
        summary: '半径 3 内友军回复 20% 生命，并清空全部负面状态。',
        effect: 'descend',
        cooldown: 2,
        radius: 3,
        power: 0.2,
      },
    ],
  },
  // 刺客大师：全场最会挑时机的一个。
  //
  // 它面板不吓人（30 攻、78 血），但两条机制叠起来是另一种强度：
  //   · 收割——亲手斩掉一个，脚下又有路了。杀完能换个位置躲开围上来的援兵，
  //     但攻击次数不还，所以它永远做不到"一回合砍两个"。
  //   · 隐匿——主动藏起来，藏到你的下个回合开始。对面要么放弃追击，
  //     要么把兵铺开、贴到相邻格才抓得住它。
  // 这两条合起来，让它成为"补刀 + 脱战"的兵，而不是一个能正面站住的英雄。
  {
    id: 'assassin-master',
    name: '刺客大师',
    short: '刺',
    era: 4,
    category: 'combat',
    cost: 430,
    move: 5,
    atk: 50,
    armor: 5,
    maxHp: 105,
    range: 1,
    // 视野 5 → 7：刺客要挑"从哪边绕过去"，看不清两格外的援兵就挑不了
    vision: 7,

    traits: { 'fantasy-core:unlockCost': 180 },
    abilities: ['hero', 'kill-rush', 'armor-pierce', 'first-strike'],
    skills: [
      {
        id: 'vanish',
        name: '隐匿',
        summary:
          '隐去身形：直到你下个回合开始，敌人只有贴到相邻格才发现它。出手或挨打会立刻暴露。最多攒 3 发，每 2 回合回一发。',
        effect: 'vanish',
        // 从"冷却 2"改成"一池 3 发、每 2 回合回 1 发"：
        // 冷却逼你按节拍用（能放就放，放着就是浪费），而刺客要的是
        // "攒着，等一个值得用的时机"——连开两回合是它唯一能主动制造的机会窗口。
        charges: 3,
        regen: 2,
      },
    ],
  },
  // 史莱姆牢大：血厚甲低的近战肉块，真正的价值在"打不死"。
  //
  // 200 血配 2 甲，看着像一堵墙，其实是四团血：一刀砍下去裂成四只，
  // 每只跑得都比它快。对面要么把四只全清掉（清的时候还要吃四次攻击），
  // 要么被它们跑回去重新合体——这一来一回，才是它值 200 解锁费的地方。
  {
    id: 'slime-boss',
    name: '史莱姆牢大',
    short: '牢',
    era: 3,
    category: 'combat',
    cost: 520,
    move: 3,
    atk: 32,
    // 甲 2 → 3、射程 1 → 2、视野 3 → 4：血厚甲薄的肉块太容易被"隔着打"白嫖，
    // 射程 2 让它能回手（也意味着它能打到飞行单位了，见 rules 的 strikeDistance）
    armor: 3,
    // 200 → 222（2026-10-31）：它是"靠血换时间"的兵，而现在的集火能力比它上线时更强，
    // 200 血在蒸汽时代经常撑不过两轮。加两成半的一档，仍是全场最厚的肉。
    maxHp: 222,
    range: 2,
    vision: 4,

    abilities: ['hero'],
    traits: {
      'fantasy-core:splitInto': 'slime-giant',
      'fantasy-core:unlockCost': 200,
      'fantasy-core:weak': { fire: 1.5 }
    },
    // 和「分裂」能力共用这一个字段：牢大没有 split 能力，所以阵亡时不会自动裂；
    // 「裂殖」技能读它来决定裂成什么（见 rules 的 castSkill）。
    skills: [
      {
        id: 'mitosis',
        name: '裂殖',
        summary:
          '裂成四只大史莱姆：每只生命为牢大当前生命的四分之一。分裂体当回合不能行动。',
        effect: 'mitosis',
        cooldown: 3,
      },
    ],
  },
  // 大史莱姆：牢大的碎片，也带着合体的钥匙。
  //
  // 单独给它一条产线会让"牢大"变成一个可以刷的兵，所以它是 summonedOnly：
  // 只能从裂殖里出来。血刚好是牢大的四分之一（50），移速反而更快——
  // 碎开之后它们该做的事是跑，不是站。
  {
    id: 'slime-giant',
    name: '大史莱姆',
    short: '巨',
    era: 3,
    category: 'combat',
    // 造价不会出现在产线上（summonedOnly），只影响"满血解散能退多少"——
    // 按牢大的四分之一写，退了也不至于变成"裂开再解散"的刷钱路子。
    cost: 130,
    move: 5,
    atk: 14,
    // 甲 1 → 2：碎片本来靠数量活着，但 1 甲连民兵都能两下清掉，
    // 裂开等于把血直接送出去
    armor: 2,
    maxHp: 50,
    range: 1,
    vision: 3,
    summonedOnly: true,
    traits: {
      'fantasy-core:weak': { fire: 1.5 }
    },
    abilities: ['fuse'],
    skills: [
      {
        id: 'fuse',
        name: '聚合',
        summary:
          '和场上至少2只其它大史莱姆合体成史莱姆牢大：生命相加，上限按牢大算。合体后当回合不能行动。',
        effect: 'fuse',
        cooldown: 1,
      },
    ],
  },
  // 暗夜死灵法师：全场唯一一个"把队友拉回来"的英雄。
  //
  // 它的面板刻意压得低（22 攻、88 血、3 速），因为技能的价值不在这一回合，
  // 而在"对面刚用一次漂亮的交换打掉你一个主力，你把它原价买回来"。
  // 三速是"中速"：跑不过骑兵，但跟得上步兵线，能站在后排够得着的地方。
  //
  // 为什么复活要按生产价格收钱：白拉等于让对面所有击杀都失去意义。
  // 收原价则是"用钱把时间买回来"——它救的是节奏，不是金币。
  {
    id: 'night-necromancer',
    name: '暗夜死灵法师',
    short: '冥',
    // 4 代 → 3 代（火器）：招魂的价值随"兵的造价"走，而火器时代正好是
    // 第一个"每个兵都值一笔钱"的时代。放在蒸汽它永远晚一步，放在铁器又太早。
    era: 3,
    category: 'combat',
    // 420 → 320，各项面板同步下调：换时代就得换价位，否则火器时代没人买得起它，
    // 而它又不是那种"贵一点也值得攒"的兵——它的强度来自把队友买回来，不是自己打。
    cost: 320,
    move: 3,
    atk: 18,
    armor: 3,
    maxHp: 76,
    range: 3,
    vision: 4,
    traits: {
      'fantasy-core:unlockCost': 160,
      'fantasy-core:magicAtk': 14,
      'fantasy-core:magicRes': 3,
      'fantasy-core:element': 'dark'
    },

    abilities: ['hero', 'element-ward'],
    skills: [
      {
        id: 'raise-dead',
        name: '招魂',
        summary:
          '支付原造价，在身旁复活本轮阵亡的一名非英雄友军（优先造价最高者）；复活当回合不可行动，同一遗体限招一次。',
        effect: 'raise-dead',
        cooldown: 2,
        // 只认**本轮**倒下的遗体，过时就没了——漏一回合是永久损失，所以顶到"待放"
        mustCast: true,
      },
    ],
  },
  // 神圣骑士长：慢、厚、硬，本团唯一"站在最前面却不靠输出说话"的英雄。
  //
  // 2 速让它天然落在阵线中间，而圣旗要的就是"身边有人"——这不是巧合，
  // 是它和刺客大师（3 速、要绕后）的对照：一个往前挤，一个往外绕。
  // 护甲 12 配盾墙，让对面必须用破甲或魔法来解它，而它恰好把魔抗发给全队。
  {
    id: 'holy-knight-lord',
    name: '神圣骑士长',
    short: '骑',
    era: 4,
    category: 'combat',
    cost: 470,
    move: 2,
    atk: 36,
    // 12 → 14（2026-10-31）：它是"站在最前面替全队吃伤害"的定位，
    // 而 12 甲在蒸汽时代挡不住主流破甲；多这两点，才配得上它 2 速的代价。
    armor: 14,
    // 150 → 170（2026-11-07）：它的血量是"替别人挨打"的额度，不是自己的生存力。
    // 470 金 + 2 速 + 圣旗要贴到半径 2，实战里它几乎每回合都在吃两份伤害；
    // 150 血撑不到第二次开旗，这条英雄就退化成"开一次旗然后死"。
    // 拉高的是**耐久上限**，攻防一条没动——它更耐打，但仍然不靠输出说话。
    maxHp: 170,
    range: 1,
    vision: 4,
    traits: {
      'fantasy-core:unlockCost': 220,
      'fantasy-core:magicRes': 5,
      'fantasy-core:element': 'light'
    },

    abilities: ['hero', 'shield-wall'],
    skills: [
      {
        id: 'holy-banner',
        name: '圣旗',
        summary:
          '半径 2 内所有友军（含自身）护甲 +3、魔抗 +4 并获得「阵列」（免疫溅射），持续至下回合开始。',
        effect: 'holy-banner',
        cooldown: 2,
        // 两回合的持续时间 + 两回合的冷却：空着不点就是全队白亏 3 甲 4 魔抗
        mustCast: true,
        radius: 2,
        /*
         * 2026-12-04：加成从 `armorUp` / `magicResUp` 这些"某条技能专用"的
         * `SkillDef` 顶层字段搬进 `custom`（和魂法、寿元那些约定同一个沙盒）。
         * 理由：核心只需要认识 `effect / cooldown / charges / radius / power`
         * 这一小撮通用参数，其余是**扩展自己**的约定。
         */
        custom: { fx: { armorUp: 3, magicResUp: 4 } },
      },
    ],
  },
  // 圣剑勇者：信息化时代的光属性大剑。直线溅射 + 越打越强。
  //
  // 为什么挂在「信息化」上（requiresPack）：它的整套数值是按第六时代定的——
  // 46 攻、11 甲、140 血在火器时代是碾压，在蒸汽时代也无对手。
  // 没有现代那一套兵种做参照，它只会变成一个"开了就能赢"的单件。
  //
  // 直线溅射（splash + splashLine）：剑气只扫"从它指向目标"的那一条线，
  // 所以站位从"贴着一堆人"变成"对准一列人"——这是它和炮的差别，
  // 也是它值得 620 金的理由之一（一列三个重甲，比一圈杂兵更值）。
  //
  // 觉醒是**永久**加成：它没有位移、没有控场，全部价值压在"给它两三个回合"。
  {
    id: 'sword-saint',
    name: '圣剑勇者',
    short: '圣',
    era: 6,
    category: 'combat',
    cost: 620,
    move: 4,
    atk: 46,
    armor: 11,
    maxHp: 140,
    range: 4,
    vision: 8,
    traits: {
      'fantasy-core:unlockCost': 260,
      'fantasy-core:magicAtk': 12,
      'fantasy-core:magicRes': 6,
      'fantasy-core:element': 'light'
    },
    splash: 1,
    splashLine: true,

    requiresPack: 'pack-contemporary',
    abilities: ['hero', 'shield-wall'],
    skills: [
      {
        id: 'ascend',
        name: '圣剑觉醒',
        summary:
          '永久强化自身：攻击 +8、护甲 +2、魔法攻击 +8、魔法抗性 +2、生命上限 +30，并按新上限回复 30% 生命。可反复叠加，越打越硬。',
        effect: 'ascend',
        cooldown: 3,
        // 永久叠加：早一回合觉醒，后面每一刀都多 8 攻。漏掉是永久亏
        mustCast: true,
        power: 0.3,
        // 永久成长那一串数值，同样搬进 `custom.fx`（见上面「圣旗」的说明）
        custom: { fx: { atkUp: 8, armorUp: 2, magicAtkUp: 8, magicResUp: 2, hpUp: 30 } },
      },
    ],
  },
  // 邪龙王：慢、厚、魔抗极高，怕光。技能是"隔空落一颗会孵化的卵"。
  //
  // 属性表就是它的性格：风火水土四系各减半（龙鳞），光系翻倍（它的逆鳞）。
  // 这两条走的都是既有的 weak/resist 倍率，没有为它新开一条结算。
  {
    id: 'evil-dragon-king',
    name: '邪龙王',
    short: '邪',
    era: 6,
    category: 'combat',
    // 700：2026-11-09 由 640 上调。它是全场最贵的英雄，且刚吃到"信息化射程 +1"
    // （4 → 5）与陨卵的选点自由——两条叠起来，640 那个价已经压不住它。
    cost: 700,
    // 2 速：它是阵地单位，不是追人的龙。想让它上场，阵线得围着它摆。
    move: 2,
    atk: 40,
    armor: 8,
    maxHp: 190,
    range: 5,
    // 视野 12：它落在哪儿，方圆十二格就该是它的疆域——陨卵的射程同步对齐为 12。
    vision: 12,
    traits: {
      'fantasy-core:unlockCost': 350,
      'fantasy-core:magicAtk': 30,
      'fantasy-core:magicRes': 12,
      'fantasy-core:element': 'dark',
      'fantasy-core:weak': { light: 2 },
      'fantasy-core:resist': { fire: 0.5, water: 0.5, earth: 0.5, wind: 0.5 }
    },
    // 飞行：它飞在王座之上，不和地面单位抢格子（见 layer 的说明）。
    // 代价是地形护甲对它不再生效——这是空中层本来就有的交易。
    flight: true,
    layer: 'air',

    // 300 → 350（2026-11-10）：上一轮刚给它加过射程和陨卵的选点自由，
    // 解锁门槛跟着挪一档，免得它成为"最便宜的大杀器"。
    abilities: ['hero'],
    requiresPack: 'pack-contemporary',
    skills: [
      {
        id: 'dragon-egg',
        name: '陨卵',
        summary:
          '在 12 格内指定一格落下魔龙卵，对周围 1 格敌人造成暗属性魔法伤害；魔龙卵 2 回合后孵化为魔龙。',
        effect: 'dragon-egg',
        // 落点由玩家点，不再由引擎替他想。高亮的格子＝射程内放得下蛋的格子；
        // 2026-11-10 起**点空地也算合法**——卵本身是两回合后的一条龙，
        // 不只是"砸人那一下"，所以不再要求落点周围有敌人。
        targeting: 'point',
        cooldown: 3,
        // 卵要两回合才孵：早放早出兵，空着三回合等于白白少一条龙
        mustCast: true,
        // 和视野同步，砸得到的地方＝看得见的地方
        radius: 12,
        power: 1,
      },
    ],
  },
  // 魔龙卵：邪龙王的技能产物。不产线、不占编制，只负责"倒计时"。
  //
  // 它**现在是个硬目标**（护甲 25 / 魔抗 12 / 生命 140），而不是一枚随手能戳破的蛋。
  // 原来那是 1 甲 30 血：对面一个民兵走过去一刀就清掉了，"先清卵还是先打龙"
  // 这个问题根本轮不到他思考——清卵不花任何代价。现在清一枚卵要真的调人过来：
  // 物理要 25 甲以上的破甲量，法术要 12 魔抗以上的穿透，两边都得付出一整个回合。
  // 它仍然不动、不还手、两回合后自己变成魔龙，所以这不是"加强邪龙王"，
  // 是把一次空投变成一道真的选择题。
  {
    id: 'dragon-egg',
    name: '魔龙卵',
    short: '卵',
    era: 6,
    category: 'combat',
    cost: 60,
    move: 0,
    atk: 0,
    armor: 25,
    maxHp: 140,
    range: 0,
    vision: 2,
    traits: {
      'fantasy-core:magicRes': 12,
      'fantasy-core:element': 'dark'
    },
    summonedOnly: true,
    abilities: ['hatch'],
  },
  // 魔龙：卵孵出来的东西。面板比邪龙王低一档，但会飞、跑得快。
  {
    id: 'magic-dragon',
    name: '魔龙',
    short: '魔',
    era: 6,
    category: 'combat',
    cost: 300,
    move: 5,
    // 44 → 34（2026-11-10）：它 move 5 + 飞行 + 射程 3，物攻再压邪龙王一头
    // 就变成"孵出来就是第二个英雄"。给它留魔法段（22）和机动，砍物理这 10 点。
    atk: 34,
    armor: 10,
    maxHp: 150,
    range: 4,
    vision: 8,
    traits: {
      'fantasy-core:magicAtk': 22,
      'fantasy-core:magicRes': 8,
      'fantasy-core:element': 'dark',
      'fantasy-core:weak': { light: 2 },
      'fantasy-core:resist': { fire: 0.5, water: 0.5, earth: 0.5, wind: 0.5 }
    },
    flight: true,
    layer: 'air',
    summonedOnly: true,
  },
];

const HEROES: Expansion = {
  id: 'fantasy-heroes',
  scale: 'large',
  name: '奇想·英雄',
  summary:
    '12 位同方场上限 1 个的独特英雄，各自拥有专属主动技能（投斧、战吼、涅槃、属性切换、圣光降临、隐匿、裂殖、招魂、圣旗、觉醒、陨卵等）。首次招募需支付解锁费，此后永久开放；圣剑勇者与邪龙王需同时开启「信息化」。',
  requires: ['fantasy-core'],
  hooks: {},
  units: HERO_UNITS,
};

/* ==========================================================================
 * 三、四个简单的英雄技能实现（2026-11-18 从 rules.ts 搬过来）
 *
 * 为什么搬：技能是**内容**，不是规则。它们原来写在核心的 `rules.ts` 里，
 * 等于"引擎认识矮人王的投斧"——和先前把中毒/灼烧状态搬出核心是同一件事
 * （见上面第二节）。`registerSkillEffect` 和核心自己用的是同一张表，
 * 搬运不改变任何行为：`test:rules` 的 956 项就是证人。
 *
 * 只搬了"不需要规则层内部函数"的这四个。剩下的（降临、圣旗、飞升、陨卵、
 * 裂殖、聚合、招魂）要用 `hurtUnit` / `sweepDead` / `armySize` 那些，
 * 得先给技能上下文补口子——清单见 `docs/PLAN-UNIT-AI-2026-11-17.md` 的
 * 「核心污染清单」一节。
 * ========================================================================== */

/** 投斧：这一回合把自己改成"射程 3、六成伤、附带一次免费射击" */
addSkillPart('throw-axe', 'run', (c) => {
  /*
   * 射程/倍率进状态 `hero-throw-axe`（2026-12-04 第 7 步）。
   *
   * "这一下不占攻击次数"进 `freeShotNextAttack`（2026-12-04 删 heroBuff 时定的）。
   * 它不是"还剩几回合的加成"，而是"下一次开火怎么记账"——
   * 状态表表达不了这种东西，所以单独一个字段，名字直接写清是一次性的。
   */
  c.self.status = { ...(c.self.status ?? {}), [HERO_THROW_AXE]: 1 };
  c.self.statusData = {
    ...(c.self.statusData ?? {}),
    [HERO_THROW_AXE]: { range: 3, rangeMul: 0.6 },
  };
  c.self.freeShotNextAttack = true;
});

/** 再生：按技能强度回一段血；满血时拒掉（不然按钮白按） */
addSkillPart('regenerate', 'run', (c) => {
  const power = c.skill.power ?? 0;
  const max = c.api.maxHpOf(c.state, c.self);
  const before = c.self.hp;
  c.self.hp = Math.min(max, c.self.hp + Math.max(1, Math.round(max * power)));
  if (c.self.hp === before) {
    c.result.ok = false;
    c.result.reason = '已经是满血了';
  }
});

/**
 * 战吼（兽人酋长）：在身边召出 N 个兽人步兵，整局只有一次（充能 1、不回充能）。
 *
 * 为什么写死兵种：`SkillDef` 的公开字段只有 power/radius 这几个通用参数，
 * 为了一条技能往类型里加 `summonType` 会让"技能数据"变成"每个扩展自己的结构"。
 * 效果名本身已经和内容绑定了（`summon-squad` 就是"召一队兽人步兵"），
 * 真要第二家再用，到时候再加参数不迟。
 */
addSkillPart('summon-squad', 'run', (c) => {
  const n = Math.max(1, Math.round(c.skill.power ?? 4));
  const type = 'orc-grunt';
  if (!c.state.unitTypes[type]) {
    c.result.ok = false;
    c.result.reason = '本局没有兽人步兵这个兵种';
    return;
  }
  let spawned = 0;
  for (let i = 0; i < n; i += 1) {
    if (!c.api.spawnNear(c.state, c.self.owner, type, c.self)) break;
    spawned += 1;
  }
  if (spawned === 0) {
    c.result.ok = false;
    c.result.reason = '周围没有空地放得下兽人步兵';
    return;
  }
  c.api.pushLog(
    c.state,
    c.self.owner,
    `${c.api.utype(c.state, c.self.type).name} 战吼召出 ${spawned} 个兽人步兵`,
  );
});

/**
 * 林海（精灵女王）：五格内非水域地形变成森林，持续 5 回合；范围内友军获得
 * 「穿林」+「林地之主」。
 *
 * 两个都走引擎的新接口：`patchTerrain`（改完会记原样、到期还原）和
 * `grantTempAbility`（限时能力，到期自动摘）。扩展不自己碰 `tiles` 和
 * `extraAbilities`——那样要么改不回来，要么永久多一条能力。
 */
addSkillPart('forest-tide', 'run', (c) => {
  const radius = Math.max(1, Math.round(c.skill.radius ?? 5));
  const turns = Math.max(1, Math.round(c.skill.power ?? 5));
  const cells: Array<{ x: number; y: number }> = [];
  for (let dy = -radius; dy <= radius; dy += 1) {
    for (let dx = -radius; dx <= radius; dx += 1) {
      const x = c.self.x + dx;
      const y = c.self.y + dy;
      const tile = c.api.tileAt(c.state, boardIdOf(c.self), x, y);
      if (!tile) continue;
      if (c.api.distance(c.self, { x, y }) > radius) continue;
      // 水域不动：水不会变成森林。城格与桥面也不动——那两个是"这里有一座城/
      // 一座桥"，不是地表材质；判据在 `patchTerrain` 里统一挡（别处改造地形同样受益）
      if (tile.terrain === 'water' || tile.terrain === 'deep') continue;
      cells.push({ x, y });
    }
  }
  // 2026-12-18 第 8 节（C2）：传施法者席位 → 「持续 N 回合」按它自己的回合数算
  const changed = c.api.patchTerrain(c.state, boardIdOf(c.self), cells, 'forest', turns, c.self.owner);

  let buffed = 0;
  for (const u of c.state.units) {
    if (u.owner !== c.self.owner || u.hp <= 0) continue;
    if (c.api.distance(c.self, u) > radius) continue;
    c.api.grantTempAbility(c.state, u, ['forest-walk', 'woodland'], turns);
    buffed += 1;
  }

  if (changed === 0 && buffed === 0) {
    c.result.ok = false;
    c.result.reason = '周围已经是森林了，喊这一嗓子没用';
    return;
  }
  c.api.pushLog(
    c.state,
    c.self.owner,
    `${c.api.utype(c.state, c.self.type).name} 唤来林海：${changed} 格化为森林，${buffed} 名友军获得林地之力（${turns} 回合）`,
  );
});

/** 烈焰俯冲：本回合移动力加成 + 攻击带灼烧层数 */
addSkillPart('dive', 'run', (c) => {
  const power = c.skill.power ?? 0;
  // 2026-12-04 第 7 步：改成状态 `hero-dive`（移动加成由 StatusDef 钩子算）
  c.self.status = { ...(c.self.status ?? {}), [HERO_DIVE]: 1 };
  c.self.statusData = {
    ...(c.self.statusData ?? {}),
    [HERO_DIVE]: { moveBonus: power, burnLayers: Math.max(1, Math.round(power)) },
  };
});

/** 属性循环：切到下一系，并给这一击附上对应的属性 */
addSkillPart('cycle', 'run', (c) => {
  const cyc = cycleOfDef(c.state.unitTypes[c.self.type]!);
  if (cyc.length === 0) {
    c.result.ok = false;
    c.result.reason = '这个单位没有可切的属性';
    return;
  }
  const cur = elementOfUnitIn(c.self) ?? cyc[0]!;
  const i = cyc.indexOf(cur);
  const next = cyc[(i + 1) % cyc.length]!;
  setUnitElementNow(c.self, next);
  // 2026-12-04 第 7 步：改成状态 `hero-element`（属性名存在 statusData 里）
  c.self.status = { ...(c.self.status ?? {}), [HERO_ELEMENT]: 1 };
  c.self.statusData = { ...(c.self.statusData ?? {}), [HERO_ELEMENT]: { element: next } };
});

/**
 * 降临（天使）：半径内的友军回血 + 清状态；一个人都没救到就拒掉。
 *
 * 用 `c.api.maxHpOf` / `c.api.canBeHealed` 而不是规则层的同名函数——
 * 这两个本来就是给扩展准备的（"生命上限算没算境界加成"不该让每个技能自己猜）。
 */
addSkillPart('descend', 'run', (c) => {
  const power = c.skill.power ?? 0;
  const radius = c.skill.radius ?? 1;
  let healed = 0;
  let cleansed = 0;
  for (const t of c.state.units) {
    if (t.owner !== c.self.owner || t.hp <= 0) continue;
    if (c.api.distance(t, c.self) > radius) continue;
    const td = c.state.unitTypes[t.type];
    const max = c.api.maxHpOf(c.state, t);
    if (t.hp < max && td && c.api.canBeHealed(c.state, t)) {
      t.hp = Math.min(max, t.hp + Math.max(1, Math.round(max * power)));
      healed += 1;
    }
    // 2026-12-04 第 10 步：原来清一切（`t.status = {}`），现在只清负面
    if (purgeDebuffs(t, Infinity) > 0) cleansed += 1;
  }
  if (healed === 0 && cleansed === 0) {
    c.result.ok = false;
    c.result.reason = '附近没有人需要救治';
  }
});

/** 隐匿（刺客）：藏起来；已经藏好了就拒掉（不然按钮白按） */
addSkillPart('vanish', 'run', (c) => {
  // 2026-12-04 删 heroBuff：改成挂状态 `hero-vanish`
  if ((c.self.status?.[HERO_VANISH] ?? 0) > 0) {
    c.result.ok = false;
    c.result.reason = '已经藏好了';
    return;
  }
  c.self.status = { ...(c.self.status ?? {}), [HERO_VANISH]: 1 };
});

/* ==========================================================================
 * 四、技能自带的 AI 提示（2026-11-18）
 *
 * 以前"AI 该不该放这个技能"是写死在 `ai.ts` 的一串 `case '效果名'` 里的。
 * 那是**引擎认识具体内容**：每加一个英雄技能就要回核心改一处，而扩展的技能
 * （比如修真的法术）AI 根本不认识，配上去等于没配。
 *
 * 现在反过来：技能在哪个包里，就由这个包顺手声明"什么条件下值得放、值多少分"。
 * 核心只负责问，然后照常比分数。
 *
 * 返回值：`null` = 现在不放；数字 = 值几分（落点交给规则层自动挑）；
 * `{score,x,y}` = 值几分并指定落点。**不要在这里改局面**，它只是"建议"。
 * ========================================================================== */

/**
 * 射程内最近的一格"放得下卵的空地"。
 *
 * 判定用 `api.canStandAt(…, 'dragon-egg')`——和规则层挑落点用的是同一个判断
 * （`eggDropCells` 里也是它），所以这里挑出的格子点下去一定成立，
 * 不会出现"AI 提了个必被拒的落点"。
 *
 * 同距离时取扫描顺序靠前的那个（dy 外层、dx 内层），保证同一局面每次都选同一格。
 */
function nearestEggSpot(
  c: { state: GameState; unit: Unit; api: Pick<AbilityApi, 'canStandAt'> },
  reach: number,
): { x: number; y: number } | null {
  let best: { x: number; y: number } | null = null;
  let bestD = Infinity;
  for (let dy = -reach; dy <= reach; dy += 1) {
    for (let dx = -reach; dx <= reach; dx += 1) {
      const cheb = Math.abs(dx) + Math.abs(dy);
      if (cheb > reach) continue;
      /*
       * 不在自己脚下放。
       *
       * 规则层是允许的（飞行单位和地面单位可以叠在同一格），但"最近的空地"
       * 不该是"我自己站的那一格"——王是飞行的，卵会直接落在它肚皮底下，
       * 玩家看到的是一枚凭空出现在龙身上的蛋。
       */
      if (cheb === 0) continue;
      const x = c.unit.x + dx;
      const y = c.unit.y + dy;
      if (!c.api.canStandAt(c.state, boardIdOf(c.unit), x, y, 'dragon-egg')) continue;
      if (cheb < bestD) {
        bestD = cheb;
        best = { x, y };
      }
    }
  }
  return best;
}

/**
 * 陨卵：一枚卵既是伤害，也是两回合后的一条龙。
 *
 * 两种用法：
 *   · **射程内有敌人**：照常放（30 分），落点交给规则层自动挑"砸到人最多"的那格；
 *   · **射程内没有敌人**：往最近的空地放一枚（15 分），等它两回合后孵成魔龙。
 *
 * 第二条是 2026-11-18 补的：规则从 11-10 起就允许落在空地上了（卵本身就是
 * 两回合后的一条龙，不只是砸那一下），但 AI 的判断一直没跟上——没有敌人时
 * 它一次都不放，于是"隔空往阵线里插钉子"这个用法对电脑等于不存在。
 *
 * 分都不高是有原因的：技能候选在核心那边还有 +300 的加成，所以只要给正分，
 * 冷却好了就会放；这两个数字只决定"和别的技能比，先放哪个"。
 */
addSkillPart('dragon-egg', 'ai', (c) => {
  const reach = c.skill.radius ?? 6;
  if (c.foes.some((f) => c.api.distance(f, c.unit) <= reach)) return 30;
  const spot = nearestEggSpot(c, reach);
  if (!spot) return null;
  return { score: 15, x: spot.x, y: spot.y };
});

/**
 * 「奇想」：把原来五个包并成一个（2026-11-04）。
 *
 * 以前是「法则 / 骑士团 / 荒兽 / 秘法 / 英雄」五包，靠 `requires: ['fantasy-core']`
 * 串成一串——勾一个兵种包，开局面板会自动把法则包补上。那套机制本身没问题，
 * 问题是**它把这个体系切成了五道选择题**：玩家想玩奇想，得先看懂"法则"是什么、
 * 再决定要不要骑士团/荒兽/秘法/英雄，而其中四个都依赖第一个。
 * 结果就是"我勾了奇想啊，怎么没有龙？"——这种问题在群里出现过不止一次。
 *
 * 现在一个包、一个勾，四个兵种组按 骑士团 → 荒兽 → 秘法 → 英雄 的顺序并进兵种表
 * （和原来的注册顺序一致，所以面板里的排列、选卡池的分层都没变）。
 *
 * 下面这五个对象现在只是**内容切片**，不再各自注册成扩展：
 * 法则包贡献能力表与那条开局战报，其余四个只贡献 units。
 */
// ── 从核心搬来的两条 ────────────────────────────────
//
// 2026-12-04 从 `rules.ts` 的 `CORE_STATUS_DEFS` 搬过来。搬的理由：
// **核心没有任何单位会施加它们**，实际上只有奇想包在用
// （诅咒来自「属性精研」的暗属性命中，咒缚来自「咒缚」能力）。
//
// 注意：核心的 `rules.ts` 里 `curse` 的 `modifyArmor` 有一句"有咒缚时让位"，
// 引用的是字符串 `'curse-deep'`。两条一起搬过来，这段逻辑不受影响。

registerStatus({
  id: 'curse',
  name: '诅咒',
  summary: '护甲 −2',
  polarity: 'debuff',
  tier: 1,
  from: 'fantasy',
  order: 500,
  /*
   * 只要 curse > 0 就扣 2 点护甲（不看剩余回合——它是"诅咒还在"的二值判断）。
   *
   * 身上同时有「咒缚」时这里让位：两个减甲状态叠着算会变成 −6，
   * 而咒缚本来就是"更强的诅咒"，不是"再叠一层"。取强不取叠，
   * 玩家也不会因为被同一套技能打两下就突然多掉 4 点甲。
   */
  modifyArmor: (_s, u, val, armor) =>
    val > 0 && !(u.status?.['curse-deep'] ? u.status['curse-deep'] > 0 : false) ? armor - 2 : armor,
});

/*
 * 咒缚：2026-11-02 从"护甲 −2"上调为"护甲 −4"，单独成一个状态。
 *
 * 为什么不直接把 curse 改成 −4：curse 还被暗属性命中用着，
 * 改它等于给所有暗属性攻击白送一倍。这里只让「咒缚」这条能力变强。
 */
registerStatus({
  id: 'curse-deep',
  name: '咒缚',
  summary: '护甲 −4',
  polarity: 'debuff',
  tier: 2,
  from: 'fantasy',
  order: 620,
  modifyArmor: (_s, _u, val, armor) => (val > 0 ? armor - 4 : armor),
});

/* ==========================================================================
 * 从 `Unit.buff` 搬过来的两条（2026-12-04 状态并表 第 5 步）
 *
 * 以前 `Unit.buff` 是一个"只能挂一条"的槽：圣旗写进去、护体丹也写进去，
 * 后写的覆盖前面的。搬到状态表之后它们各是各的状态，互不覆盖。
 *
 * 数值放在 `Unit.statusData[状态id]` 里（见 types.ts 那段说明）：
 * 圣旗的加值由技能参数决定（不一定是 3 点），必须把当时的数值记下来。
 * ======================================================================== */

/** 圣旗：护甲 +N、魔抗 +M、免疫溅射。N/M 由技能参数决定，存在 statusData 里 */
registerStatus({
  id: 'banner',
  name: '圣旗',
  summary: '护甲、魔抗提升，且免疫溅射（当主目标时照吃）',
  polarity: 'buff',
  tier: 1,
  from: 'fantasy',
  /* 护甲加成和护体丹同一段；它同时改魔抗，排在护体丹之后无妨 */
  order: 730,
  /*
   * 数值从 `statusData.banner` 读。读不到（比如存档里只有 status 没有 data）
   * 就当加成是 0——宁可少加，也不要按一个猜的数字算。
   *
   * `magicRes` 走的是 `modifyExtraResist`，不是 `modifyArmor`：
   * 魔法段只看魔抗，挂在护甲那一段等于没加。
   */
  /*
   * 只改护甲。**魔抗不在这里**（2026-12-04 修正）：
   * 魔抗是奇想包给核心带来的东西，不该让状态系统认识它。
   * 圣旗的「魔抗 +4」由 `FANTASY.hooks.modifyExtraResist` 实现（见下面）。
   */
  /* 悬停能看到具体加了几点（加值由技能参数决定，每条都不一样） */
  detail: (_val, data) => {
    const d = data as BannerData | undefined;
    if (!d) return '护甲、魔抗提升，且免疫溅射';
    return `护甲 +${d.armor}、魔抗 +${d.magicRes}、免疫溅射`;
  },
  modifyArmor: (_s, u, _val, armor) => armor + bannerDataOf(u).armor,
  /* 免疫溅射：走"状态贡献标记"这条路，不给 StatusDef 单开字段 */
  grantsFlags: ['immuneSplash'],
});

export interface BannerData {
  armor: number;
  magicRes: number;
}

function bannerDataOf(u: Unit): BannerData {
  const d = u.statusData?.['banner'] as BannerData | undefined;
  return { armor: d?.armor ?? 0, magicRes: d?.magicRes ?? 0 };
}

/** 护体丹：护甲 +N%（按比例加，低境界高境界都吃得出效果） */
registerStatus({
  id: 'ward-pill',
  name: '护体丹',
  summary: '护甲按比例提升',
  polarity: 'buff',
  tier: 1,
  from: 'fantasy',
  order: 720,
  /*
   * 百分比加成必须**在固定加值之后**算，否则修士 0 期护甲是 0，
   * "+25%" 会变成 "+0"。`order` 比 `banner`(730) 小，正好先算。
   *
   * 取整用 `Math.round`，和原来 `buffArmorPctGain` 一致——
   * 面板和结算读同一个函数，才不会出现"面板写 149、打出来按 142 算"。
   */
  detail: (_val, data) => {
    const pct = (data as { armorPct?: number } | undefined)?.armorPct;
    return pct === undefined ? '护甲按比例提升' : `护甲 +${Math.round(pct * 100)}%`;
  },
  modifyArmor: (_s, u, _val, armor) => {
    const pct = (u.statusData?.['ward-pill'] as { armorPct?: number } | undefined)?.armorPct ?? 0;
    return armor + buffArmorPctGainLocal(armor, pct);
  },
});

/** 和 rules.ts 的 `buffArmorPctGain` 同一个式子（那边是私有的，这里复制一份算式） */
function buffArmorPctGainLocal(armor: number, pct: number): number {
  return Math.max(1, Math.round(Math.max(0, armor) * pct));
}

/* ==========================================================================
 * 从 `Unit.heroBuff` 搬过来的三条（2026-12-04 状态并表 第 7 步）
 *
 * 只搬"有回合含义"的那几个字段：
 *   range / rangeMul（投斧）→ `hero-throw-axe`
 *   moveBonus / burnLayers（俯冲）→ `hero-dive`
 *   elementHit（属性循环）→ `hero-element`
 *
 * **`freeShot` / `hidden` 不搬**：它们不是"我还剩几回合"的加成，而是
 * "这一下攻击算不算数"的一次性标记。用户 2026-12-04 明确：
 * 「不要继续用 buff 来造成误导，我们重构完处理」——它们留给 T1 单独清。
 *
 * 为什么这几条要搬：它们挂在 `heroBuff` 上、由"回合开始统一清空"来到期，
 * 而这正是状态系统本来就擅长的。搬过来之后面板能显示「投斧 1 回合」，
 * 玩家才知道自己这回合还带着什么。
 * ======================================================================== */

/**
 * 读某个技能状态的附属数值（`statusData[状态id]`）。
 *
 * 2026-12-04 前叫 `heroBuffDataOf`——那时这些值还在 `Unit.heroBuff` 里。
 * 搬走之后名字不改就会误导下一个人去 `heroBuff` 里找。
 */
function skillStateDataOf(u: Unit, id: string): Record<string, number> | undefined {
  return u.statusData?.[id] as Record<string, number> | undefined;
}

/** 投斧：射程拉到 3，隔一格以上只有六成伤害 */
export const HERO_THROW_AXE = 'hero-throw-axe';

registerStatus({
  id: HERO_THROW_AXE,
  name: '投斧',
  summary: '射程拉长，但隔远只有六成伤害',
  polarity: 'buff',
  tier: 1,
  from: 'fantasy',
  order: 749,
  /*
   * 射程走**覆盖**而不是相加：投斧是"这一下改成射程 3"，
   * 不是"在原来的射程上加 3"。所以这里直接返回记录值。
   */
  detail: (_val, data) => {
    const d = data as { range?: number; rangeMul?: number } | undefined;
    if (!d?.range) return '射程拉长，隔远伤害降低';
    const pct = Math.round((d.rangeMul ?? 1) * 100);
    return `射程 ${d.range}，隔 2 格以上只有 ${pct}% 伤害`;
  },
  modifyRange: (_s, u, _v, range) => skillStateDataOf(u, HERO_THROW_AXE)?.range ?? range,
  /*
   * 隔着一格以上只有六成伤害。
   *
   * "隔 2 格才打折"是**投斧自己的规则**，所以判断写在这里——
   * 核心只提供"能不能改伤害"这个钩子，不知道六成是什么意思。
   */
  modifyDamage: (_s, u, _v, damage, distance) => {
    const mul = skillStateDataOf(u, HERO_THROW_AXE)?.rangeMul;
    return mul !== undefined && distance >= 2 ? Math.round(damage * mul) : damage;
  },
  /*
   * 扔出去就没了：这一斧是"免费的那一下"，打完射程回到 1。
   * 以前这件事写在核心 `finishStrike` 里（硬删 `heroBuff.range`），
   * 现在由状态自己声明，核心只做通用摘除。
   */
  consumedByFreeShot: true,
});

/** 烈焰俯冲：本回合移动力提高，攻击带灼烧层数 */
export const HERO_DIVE = 'hero-dive';

registerStatus({
  id: HERO_DIVE,
  name: '烈焰俯冲',
  summary: '移动力提高，攻击附带灼烧',
  polarity: 'buff',
  tier: 1,
  from: 'fantasy',
  order: 750,
  detail: (_val, data) => {
    const d = data as { moveBonus?: number; burnLayers?: number } | undefined;
    if (!d) return '移动力提高，攻击附带灼烧';
    const parts: string[] = [];
    if (d.moveBonus) parts.push(`移动 +${d.moveBonus}`);
    if (d.burnLayers) parts.push(`攻击附带 ${d.burnLayers} 层灼烧`);
    return parts.join('、') || '移动力提高，攻击附带灼烧';
  },
  modifyMove: (_s, u, _v, move) => move + (skillStateDataOf(u, HERO_DIVE)?.moveBonus ?? 0),
});

/** 属性循环：这一击附上一个属性 */
export const HERO_ELEMENT = 'hero-element';

registerStatus({
  id: HERO_ELEMENT,
  name: '属性附魔',
  summary: '这一击附带所选属性',
  polarity: 'buff',
  tier: 1,
  from: 'fantasy',
  order: 751,
  detail: (_val, data) => {
    const el = (data as { element?: string } | undefined)?.element;
    const names: Record<string, string> = {
      fire: '火', water: '水', nature: '自然', dark: '暗',
    };
    return el ? `这一击附带「${names[el] ?? el}」属性` : '这一击附带所选属性';
  },
  /* 没有数值钩子：属性名是字符串，由 `fantasy-hit.ts` 读 `statusData` 判断 */
});

/**
 * 隐匿（刺客）：藏起来，藏到自己的下个回合开始。
 *
 * 2026-12-04 从 `Unit.heroBuff.hidden` 搬过来（删 heroBuff 的收官一步）。
 * 用户定：**算增益**（`polarity: 'buff'`）——它是自己想要的，
 * 所以净化/降临不会清它（净化只清负面，见第 10 步）。
 *
 * 回合数写 1 就够了：状态在自己的回合开始减 1，写 1 正好等于
 * "藏过对面这一整轮"。差一回合是这套系统里最容易出错的地方
 * （麻痹第一版踩过），所以有专门的用例钉住它。
 */
export const HERO_VANISH = 'hero-vanish';

registerStatus({
  id: HERO_VANISH,
  name: '隐匿',
  summary: '藏起来了，敌方看不见；出手或挨打会立刻现形',
  polarity: 'buff',
  tier: 1,
  from: 'fantasy',
  order: 752,
  grantsHidden: true,
  detail: () => '敌方看不见；贴到相邻格、出手或挨打会立刻现形',
});

export const FANTASY: Expansion = {
  id: 'fantasy',
  /*
   * 兵种「额外数值」：魔攻 / 魔抗 / 属性 / 弱点 / 抗性。
   *
   * 2026-12-05 之前这五个是 `UnitTypeDef` 上的具名字段（设计时没有扩展口子，
   * 只能往核心塞）。现在反过来：**奇想包声明"我贡献这五个键"，核心只负责问**。
   *
   * 存的物理位置是 `traits['fantasy-core:xxx']`——**这个前缀只有这里认识**，
   * 核心用的是短名（`magicAtk`），永远看不到命名空间。
   */
  unitStats: {
    /*
     * `cycle` = "这个兵能切哪几种属性"（至尊法师的转属性）。
     * 它也是魔法概念，同样不该是 `UnitTypeDef` 的具名字段。
     */
    keys: ['magicAtk', 'magicRes', 'element', 'weak', 'resist', 'cycle', 'unlockCost', 'splitInto'],
    get: (def, key) => def.traits?.[`fantasy-core:${key}`],
    /* 写回：`customUnits` 的老数据修正要用（核心不自己拼键名） */
    set: (def, key, value) => ({
      ...def,
      traits: { ...(def.traits ?? {}), [`fantasy-core:${key}`]: value },
    }),
  },

  /*
   * 这个包的状态清单（2026-12-04 状态并表 第 2 步）。
   *
   * 定义还在上面原处（各状态夹在自己那段说明旁边），这里只声明**归属**：
   * 这四条属于奇想包。注册依然是"加载时发生"，`claimStatuses` 顺手补 `from`。
   *
   * 为什么要这么绕：状态定义散在文件各处、中间还夹着别的常量，
   * 硬搬进一个数组会让 diff 巨大且看不出改了什么。
   * 声明式的好处照样有——规则书、面板可以直接遍历这张清单按包分组。
   */
  statuses: claimStatuses('fantasy', [
    'poison', 'burn', 'curse', 'curse-deep', 'banner', 'ward-pill',
    HERO_THROW_AXE, HERO_DIVE, HERO_ELEMENT, HERO_VANISH,
  ]),
  // 王命能反复把精英骑兵晋升为皇家骑兵，配套牌比普通单卡多 45 分。
  draftSynergies: [{ units: ['elite-cavalry', 'royal-king'], score: 45 }],
  onSkillBuffHit: applyFantasySkillBuffHit,
  scale: 'large',
  name: '奇想',
  blurb: '魔法伤害、元素克制、荒兽与 12 位唯一英雄。',
  // 圣剑勇者与邪龙王是第六代英雄（兵种级 requiresPack），要「信息化」才招得到
  recommends: ['pack-contemporary'],
  summary:
    '引入魔法伤害与魔抗、元素克制、异常状态与空中层，含骑士团、荒兽、秘法及 12 位全场唯一的英雄（共 72 个兵种）。' +
    '英雄首次招募需付解锁费，解锁后永久开放；第六时代英雄（圣剑勇者、邪龙王）需同时启用「信息化」。',
  // 只有法则包有钩子（开局写一条战报，让玩家确认法则生效）。
  // 合并之后它就是整包的钩子——四组兵种本来就没有钩子。
  /*
   * 2026-12-05：魔法/元素/护壁的**结算**也归奇想包了。
   *
   * 以前这三步写死在核心 `computeDamage` 里（`magicDamageOf` + `applyElementMul`
   * + 护壁能力）。现在核心只做「物理 + 扣甲」，然后调这个钩子。
   *
   * 为什么走扩展钩子而不是做成能力：做成能力会让**兵种的 `abilities` 多一条**
   * ——规则书里数值印一列、能力又印一条，自定义兵种时还多看到一个能力。
   * 用户 2026-12-04 明确要"不走能力"的办法，`extraTrueDamage` 就是那个办法。
   */
  hooks: {
    ...CORE.hooks,
    /**
     * 属性网格里的「魔法攻击 / 魔抗」格（2026-12-14 从核心搬来）。
     *
     * ── 为什么搬 ────────────────────────────────────────────────
     *
     * 这一格原来是**核心硬编码**的：`ui/panel.ts` 直接
     * `import { magicAtkOfUnitNow } from '../core/fantasy/magic.ts'`，
     * 也就是说核心认识"魔法"这个词。真正的扩展不该是那样的形状。
     *
     * 修真把真元改回属性时，核心开了 `Expansion.getUnitStatCells`
     * 这个通用口子——奇想顺手把这一格也搬过来，核心就彻底不认识魔法了。
     *
     * ── 印的是"单位现值"，不是兵种表值 ──────────────────────────
     *
     * 圣剑觉醒会往上叠 +8 魔攻 / +2 魔抗（存在 `unit.custom`），
     * 只读 `def` 的话玩家会看到"技能说加了、数字没动"。
     * 魔抗还要再跑一遍 `extraResist` 那类能力修正（`baseStat` 口子）。
     *
     * ── 0 的时候不印 ────────────────────────────────────────────
     *
     * 只有法师有魔法，普通兵印一格 `0 / 0` 纯占地方。
     */
    getUnitStatCells: ({ state, unit, auraPct, baseStat }) => {
      const utypeOf = (st: typeof state, id: string) => st.unitTypes[id]!;
      const atk = magicAtkOfUnitNow(state, unit, utypeOf);
      if (atk <= 0) return [];
      const res = magicResOfUnitNow(state, unit, utypeOf, baseStat);
      void auraPct; // 魔法暂时不吃光环；参数留着，以后有魔法光环时不用改口子
      return [{ label: '魔法攻击 / 魔抗', value: `${atk} / ${res}` }];
    },
    extraTrueDamage: (c) => fantasyExtraTrueDamage(c),
    /*
     * 属性精研·暗的放大：预览和技能评分走这条（实际结算在 `extraTrueDamage` 里）。
     *
     * 两处共用 `amplifyMagic`，**只有一份 ×1.5 的写法**。
     */
    modifyExtraSegment: ({ state, attacker, defender, extra, hasAbility }) =>
      amplifyMagic({
        state,
        attacker,
        defender,
        magic: extra,
        utype: (st, id) => st.unitTypes[id]!,
        hasAbility,
      }),
  },
  abilities: CORE.abilities,
  // 留痕种类也必须一起并进来：哥布林陷阱（gb-mine）原来挂在荒兽包上。
  // 漏了它不会报错，只会"陷阱师埋了雷、敌人踩上去什么也不发生"——
  // 因为 mark-registry 是从各扩展的 marks 里合并的，没登记就等于这个 kind 不存在。
  marks: BEASTS.marks,
  units: [...(KNIGHTS.units ?? []), ...(BEASTS.units ?? []), ...(ARCANE.units ?? []), ...(HEROES.units ?? [])],
};

/** 英雄 id 列表，给"英雄包只装英雄"这条测试用 */
export const FANTASY_HERO_IDS: readonly string[] = HERO_IDS;
