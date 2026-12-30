/**
 * 「黑暗动乱」：依赖修真包的剧情扩展（最小可跑版）。
 *
 * ── 这个包要讲什么 ────────────────────────────────────────────────
 *
 * 尸骸仙帝：实力凌驾于九级修士之上，但**和九级修士不一样，它还会老**。
 * 平时缩在「沉眠地」苟延残喘，寿元将尽时出山发动黑暗动乱，
 * 吃掉一切能吃的生物换寿元，然后回去接着睡。
 *
 * ── 这一版做到哪 ─────────────────────────────────────────────────
 *
 * 只做"最小可跑"的那条循环：**衰老 → 寿元不够 → 吞噬同伴续命 → 还是老死**。
 * 仆从、诡异、攻城、关卡结构都还没做。数值全是占位，先看手感再调。
 *
 * ── 几条实现上的约定（改之前先读）────────────────────────────────
 *
 * 1. **不走修真的境界系统**。尸骸仙帝不是修士兵种，`isCultivatorUnit` 不认识它，
 *    所以修真包的"寿元/化道"逻辑不会碰它——反过来，它的寿元也得我们自己记。
 *    好处是不用动修真包，也不用假装它是十级。
 * 2. **年龄用引擎的 `u.age`**。核心每回合给所有单位 `age += 1`（rules.ts 的回合开始），
 *    我们只在"不在沉眠地"时再补 1——这就是"平时 +2、沉眠地 +1"。
 *    不去改核心的年龄规则，也不去拦它。
 * 3. **寿元存在 `custom.lifespan`**（和修真包同一个字段名，但由我们自己读写）。
 *    修真包的 `isDoomed` 只对修士生效，所以不会替我们判死。
 * 4. **对玩家只说模糊的话**。面板上不印具体年数，只说"将熄 / 将尽 / 尚可 / 绵长"——
 *    寿元是这个 boss 的节奏，不该变成一个玩家能精算的倒计时。
 */

import { earthW, earthH } from './query.ts';
import { recordStowedLoss, stowedEntries } from './stowed-units.ts';
import { magicAtkOfDef } from './magic-fields.ts';
import type { Expansion } from './expansions.ts';
import { DAMAGE_STAGE, HIT_STAGE, STRIKE_STAGE, TURN_START } from './ability-hooks.ts';
import type { AbilityApi } from './ability-hooks.ts';
import { hasAbility } from './abilities.ts';
import type { AbilityDef } from './abilities.ts';
import type { Action, BoardId, GameState, PlayerId, Unit, UnitTypeDef } from './types.ts';
import { transformUnitType } from './unit-transform.ts';
import { addSkillPart } from './skill-decl.ts';
import { boardIdOf } from './board.ts';
import { registerStatus, claimStatuses } from './statuses.ts';
import { sameTeam } from './query.ts';
import type { UnitAiCtx, UnitAiProfile, UnitAiResult } from './expansions.ts';
import { applyMindActionFor } from './containment/common/mind-action-hook.ts';
import { mindPullAllowedFor, registerMindPullSource } from './containment/common/mind-pull.ts';

export const EMPEROR = 'corpse-emperor';
export const SLUMBER = 'slumber-site';
/** 吞噬的寿元 */
/**
 * 吞噬回寿元的**阶梯**（2026-12-01 改，玩家反馈"吃自己人就能永生"）。
 *
 * ── 为什么原来会永生 ──────────────────────────────────────────
 *
 * 原来每次固定 +10 年，而：
 *   · 衰老在家只要 1 年/回合；
 *   · 家里产出 ≈ 2 只兵/回合（衍脉 + 黑暗之源 + 化影）。
 *
 * 投入产出比 **10 : 1，而且资源无限** —— 蹲在家里吃小弟永远吃不完。
 *
 * ── 为什么不能只把 10 改小 ────────────────────────────────────
 *
 * 改成 3 也没用：**3 × 无限 还是无限**。必须让"吃"的边际收益掉下来。
 *
 * ── 现在的阶梯 ────────────────────────────────────────────────
 *
 *   第 1 次 +10 → 第 2 次 +8 → 第 3 次 +6 → 第 4 次 +4 → 第 5 次起 +2（封底）
 *
 * 吃完五只总共 +30 年，之后每只只值 2 年（多活 2 回合），
 * 填不上每回合 2 只产出的窟窿 —— 它最终还是会饿死。
 */
const DEVOUR_LADDER = [10, 8, 6, 4] as const;
/** 阶梯用完之后的保底收益 */
const DEVOUR_FLOOR = 2;

/** 第 `times` 次吞噬能回多少年（`times` 从 1 起） */
function devourGain(times: number): number {
  return DEVOUR_LADDER[times - 1] ?? DEVOUR_FLOOR;
}
/** 出生时的寿元（占位值，调的时候改这里） */
const LIFESPAN = 200;
/*
 * 登场年龄现在写在 `AGING` 那张表里（和寿元放在一起），因为它已经不是"全局一个数"：
 * 仙帝 140 / 200，红尘仙 120 / 160。
 *
 * 2026-11-19 那次调的是仙帝：原来 178（只剩 22 年），玩家连修真的门都没摸到，
 * 他就自己老死了——压迫感变成了"没戏"。现在剩 60 年，在沉眠地里每回合 +1，
 * 出山才 +2。**想让玩家更宽裕就往上调这个数**，它是这一关唯一的"倒计时旋钮"。
 */
/** 在沉眠地几格内算"在休整" */
const SLUMBER_RADIUS = 2;
/** 剩余寿元低于这个数才考虑吃同伴 */
const STARVE_LEFT = 8;
/** 周围（这个格数内）敌人少于这个数，就算"不够吃" */
const STARVE_FOES = 2;
/** 寿元掉到这个数才出山（作者 2026-12-01 定：剩余 40） */
const HARVEST_WAKE_LEFT = 40;
/** 寿元补到这个数，立刻回城（"补够了"） */
const HARVEST_FULL_LEFT = 100;
/** 寿元到这个数以上、且在外面待够了，也可以回城（"没补够但也该回去了"） */
const HARVEST_ENOUGH_LEFT = 75;
/** 出山最多待这么多回合（自己回合数，不是总回合数） */
const HARVEST_MAX_OUT = 20;

/**
 * 「出山」：仙帝的来去循环。
 *
 * 两件事：**记住沉眠地在哪**，以及**什么时候该回去**。
 *
 * 回去的判据（作者 2026-12-01 给，两条任一成立）：
 *   · 寿元补够了（回到 `HARVEST_FULL_LEFT` = 100）；
 *   · 在外待满 `HARVEST_MAX_OUT` = 20 个回合、且寿元还在 `HARVEST_ENOUGH_LEFT` = 75 以上
 *     ——"没吃够也得回去了"。
 *
 * 注意第三条的用意：寿元已经掉到 75 以下时**不算没吃够**，它还得继续找吃的。
 * 所以这个兵不是"出门 20 回合必回家"，而是"20 回合后，只要寿元不低就回家"。
 *
 * 没有这条之前它出山就一路往西，永远不回来——玩家顶不住，剧本也散架了。
 */
const EMPEROR_CYCLE: AbilityDef = {
  id: 'emperor-cycle',
  name: '出山',
  summary: `寿元剩 ${HARVEST_WAKE_LEFT} 才出山；补到 ${HARVEST_FULL_LEFT} 就回沉眠地，或者在外待满 ${HARVEST_MAX_OUT} 个回合且寿元还在 ${HARVEST_ENOUGH_LEFT} 以上也会回去。`,
  group: 'support',
  valueLabel: () => `寿元 ${HARVEST_WAKE_LEFT} 出山 · ${HARVEST_FULL_LEFT} 回巢`,
  hooks: {
    onTurnStart: [
      {
        stage: TURN_START.self,
        apply: (c) => {
          const { state, self } = c;
          const home = state.units.find(
            (u) => u.owner === self.owner && hasAbility(state.unitTypes[u.type], 'slumber-site') && u.hp > 0,
          );
          if (home) self.custom = { ...(self.custom ?? {}), homeX: home.x, homeY: home.y };
          const out = Number(self.custom?.outTurns ?? 0);
          self.custom = { ...(self.custom ?? {}), outTurns: inSlumber(state, self) ? 0 : out + 1 };
        },
      },
    ],
  },
};

const dist = (a: { x: number; y: number }, b: { x: number; y: number }): number =>
  Math.abs(a.x - b.x) + Math.abs(a.y - b.y);

/** 这个单位是不是尸骸仙帝（挂了「尸骸仙帝」能力）。 */
const isEmperor = (state: GameState, u: { type: string }): boolean =>
  hasAbility(state.unitTypes[u.type], 'corpse-emperor');

/** 读我们自己的寿元（没写过就是 undefined） */
function lifespanOf(u: Unit): number | undefined {
  const v = u.custom?.lifespan;
  return typeof v === 'number' && Number.isFinite(v) ? v : undefined;
}

/** 剩几年（可以为负） */
function yearsLeft(u: Unit): number {
  return (lifespanOf(u) ?? LIFESPAN) - (u.age ?? 0);
}

/** 附近有没有沉眠地 */
function inSlumber(state: GameState, u: Unit): boolean {
  for (const s of state.units) {
    if (s.owner !== u.owner || !hasAbility(state.unitTypes[s.type], 'slumber-site') || s.hp <= 0) continue;
    if (dist(s, u) <= SLUMBER_RADIUS) return true;
  }
  return false;
}

/** 模糊的寿元描述：四档，不给数字 */
function lifespanWords(left: number): string {
  if (left <= 0) return '已熄';
  const ratio = left / LIFESPAN;
  if (ratio < 0.05) return '将熄';
  if (ratio < 0.18) return '将尽';
  if (ratio < 0.5) return '尚可';
  return '绵长';
}

/* ══════════════════════════════════════════════════════════════════
 * 一、兵种
 * ══════════════════════════════════════════════════════════════════ */

/**
 * 尸骸仙帝。
 *
 */
const SHADOW_STEP_SKILL = {
  id: 'shadow-step',
  name: '暗影跳跃',
  summary: '瞬间移动到任意一个暗影格子。',
  effect: 'shadow-step',
  targeting: 'point' as const,
  radius: 40,
  multiCast: false,
  cooldown: 1,
};

const EMPEROR_DEF: UnitTypeDef = {
  id: EMPEROR,
  name: '尸骸仙帝',
  short: '帝',
  era: 6,
  category: 'combat',
  cost: 2400,
  move: 3,
  atk: 340,
  armor: 140,
  maxHp: 12000,
  range: 6,
  vision: 9,
  burst: 5,
  splash: 2,
  // 黑暗的源头：它自己就在空中、投下 8 格暗影
  flight: true,
  layer: 'air',
  summonedOnly: true,
  /*
   * 2026-11-19 作者给的全套词条——"作为黑暗的源头，不能只有白板"。
   * 这一串等于把三系的核心机制全挂在一个兵身上：自己繁殖（化影/黑暗之源/衍脉）、
   * 杀什么长什么（暗影侵蚀/侵染/点化）、越打越厚（化血/增生/汲取）、
   * 还能把人往黑暗里拽（勾魂）、破城断传承。
   * 只有走修真路线练到高层，才有和它对线的资格。
   */
  // 他会自己决定什么时候回沉眠地（没有 profile 的话只会一路往西，永不回头）
  aiAutonomy: 0.35,
  aiProfile: 'emperor-cycle',
  abilities: [
    'corpse-emperor',
    'swift-aging',
    'emperor-cycle',
    'blood-clot',
    'soul-hook',
    'shadow-spawn',
    'blood-infect',
    'shadow-possess',
    'break-lineage',
    'blood-siphon',
    'dull-wit',
    'blood-grow',
    'bone-transmute',
    'dark-source',
    'lineage-well',
  ],
  skills: [
    SHADOW_STEP_SKILL,
    {
      id: 'devour',
      name: '吞噬',
      summary:
        '吞下一个己方单位，用它的生机换自己的寿元。',
      effect: 'soul-devour',
      targeting: 'point',
      radius: 2,
      power: 1,
      multiCast: true,
    },
  ],
  traits: { 'dark-turmoil:erosion': 80, 'dark-turmoil:shadow': 8 },
};

/**
 * 沉眠地：一座不会动的建筑。
 *
 * 为什么是建筑而不是"一块地形"：地形改起来要动关卡数据，而建筑可以被刷、
 * 可以被拆、可以进兵种表——也就能被玩家针对（拆了它，仙帝就没地方歇了）。
 * 这一版先只让它"减半衰老"，被拆之后的后果以后再说。
 */
const SLUMBER_DEF: UnitTypeDef = {
  id: SLUMBER,
  name: '沉眠地',
  short: '眠',
  era: 6,
  category: 'building',
  cost: 400,
  move: 0,
  atk: 0,
  armor: 40,
  maxHp: 300,
  range: 0,
  vision: 5,
  summonedOnly: true,
  abilities: ['slumber-site', 'not-devourable'],
};

/* ══════════════════════════════════════════════════════════════════
 * 二、吞噬：技能效果
 * ══════════════════════════════════════════════════════════════════ */

/**
 * 吞噬自己人。
 *
 * 三条规矩：
 *   · **只能吞自己人**（点敌人那格一律拒绝）——这是"应急食品"，不是攻击技能；
 *   · 目标必须是活着的同伴，且不是自己；
 *   · 走 `api.killUnit` 而不是删数组：那样才走完整的死亡流程
 *     （战报、击杀计数、后续钩子），否则"吃掉"在账面上等于没发生。
 *
 * 换到的寿元直接加在 `custom.lifespan` 上。加寿元不会让它变年轻，
 * 只是让它"还能再撑几年"——所以年龄只增不减，杀得再多也只是续命。
 */
/**
 * 「吞噬」的黑名单：这三样是仙帝自己的来历，不是食物。
 *
 *   · 骨灰罐 —— 他最初就是从这里面爬出来的；
 *   · 成帝碑 —— 他成道的地方；
 *   · 沉眠地 —— 他歇脚的地方（吃了它，自己也没地方睡了）。
 *
 * 写在函数里而不是模块顶层常量：这三个 id 定义在本文件靠后的段落，
 * 顶层建 Set 会撞上 TDZ。
 */
function isDevourBanned(state: GameState, type: string): boolean {
  return hasAbility(state.unitTypes[type], 'not-devourable');
}

addSkillPart('soul-devour', 'run', (c) => {
  const t = c.target;
  if (!t) {
    c.result.ok = false;
    c.result.reason = '要先选一个同伴所在的格子';
    return;
  }
  // 目标格里找自己人（不占地建筑也行：它们也是"生机"）
  const victim = c.state.units.find(
    (u) => u.owner === c.self.owner && u.hp > 0 && u.id !== c.self.id && u.x === t.x && u.y === t.y,
  );
  if (!victim) {
    c.result.ok = false;
    c.result.reason = '那一格没有可以吞的同伴';
    return;
  }
  if (isDevourBanned(c.state, victim.type)) {
    c.result.ok = false;
    c.result.reason = '那不是食物——它吞不掉自己的过去。';
    return;
  }
  const name = c.state.unitTypes[victim.type]?.name ?? victim.type;
  c.api.killUnit(c.state, victim, c.self, `${name}被尸骸仙帝吞下`);
  const before = lifespanOf(c.self) ?? LIFESPAN;
  /* 吃了几次：每吃一次收益往下掉一档（见 `DEVOUR_LADDER`） */
  const times = Number(c.self.custom?.devoured ?? 0) + 1;
  const gain = devourGain(times);
  c.self.custom = {
    ...(c.self.custom ?? {}),
    lifespan: before + gain,
    devoured: times,
  };
  c.result.log = `尸骸仙帝吞噬了${name}，寿元 +${gain}`;
});

/* ══════════════════════════════════════════════════════════════════
 * 三、吞噬：AI 提示
 * ══════════════════════════════════════════════════════════════════ */

/**
 * 什么时候该吃自己人。
 *
 * 三个条件缺一不可（少一条就会变成"它没事就在吃小弟"，玩家看着莫名其妙）：
 *   1. 寿元快没了（剩余 ≤ 8 年）；
 *   2. 周围没什么敌人可吃（2 格内？不，是 8 格内的敌人 < 2）；
 *   3. 半径内确实有一个自己能吞的同伴。
 *
 * 挑谁：**境界最低的优先**，境界一样挑最便宜的——和设计里"从低级开始清理"一致。
 * 返回 200 分：这是保命动作，压过普攻（≈89），但不如"必须做"（1000）。
 */
addSkillPart('soul-devour', 'ai', (c) => {
  const left = yearsLeft(c.unit);
  if (left > STARVE_LEFT) return null;
  const nearFoes = c.foes.filter((f) => dist(f, c.unit) <= 8).length;
  if (nearFoes >= STARVE_FOES) return null;

  const reach = c.skill.radius ?? 2;
  const candidates = c.allies
    .filter((a) => a.id !== c.unit.id && a.hp > 0 && dist(a, c.unit) <= reach && !isDevourBanned(c.state, a.type))
    // 境界低的先吃；同境界吃便宜的（省得先吃掉主力）
    .sort((a, b) => {
      const ra = Number(a.custom?.rank ?? 0);
      const rb = Number(b.custom?.rank ?? 0);
      if (ra !== rb) return ra - rb;
      const ca = c.state.unitTypes[a.type]?.cost ?? 0;
      const cb = c.state.unitTypes[b.type]?.cost ?? 0;
      return ca - cb;
    });
  const pick = candidates[0];
  if (!pick) return null;
  return { score: 200, x: pick.x, y: pick.y };
});

/* ══════════════════════════════════════════════════════════════════
 * 四、衰老与老死
 * ══════════════════════════════════════════════════════════════════ */


/* ══════════════════════════════════════════════════════════════════
 * 四·五、「衰败」：召唤物自己烂掉（2026-12-01，玩家反馈）
 *
 * ── 为什么需要它 ──────────────────────────────────────────────
 *
 * 玩家反馈："尸骸仙帝的召唤物活得比仙帝还久。"
 *
 * 这是真的：核心每回合给**所有**单位 `age += 1`，但只有仙帝和红尘仙
 * 有寿元判定（`swift-aging`）。召唤物没有"寿命"这个概念，只要不被杀
 * 就一直活着。
 *
 * ── 怎么做的 ──────────────────────────────────────────────────
 *
 * 按**年龄**扣血：前 n 回合每回合 −1，第 n 回合之后**每回合损失翻倍**。
 *
 *   n=4 时：第1~3回 −1，第4回 −1，第5回 −2，第6回 −4，第7回 −8 …
 *
 * ── 为什么 n 不能大 ───────────────────────────────────────────
 *
 * "翻倍"是**指数**的，反过来也就意味着**前期几乎没有杀伤**。
 * 算过：n=8 时一个 50 血的暗影要 **13 回合**才死，等于没加；
 * n=4 时 9 回合，n=3 时 8 回合。差一个 n 差不多差 3 回合命。
 *
 * 所以按血量分档给 n（血厚的给长一点的 n，否则一出来就死）：
 *
 *   蚀影 40 血 → n=3    暗影/淤血/骸骨 50~60 血 → n=4    血肉 80 血 → n=5
 *
 * ── 为什么只给这几个兵 ────────────────────────────────────────
 *
 * 只给蚀影 / 暗影 / 淤血 / 血肉 / 骸骨这五个"炮灰"。不给的是：
 *   · 黑蝗 / 诡异 —— 作者："其实并不多，多了也好处理"
 *   · 影主 / 血核 / 尸骸 / 不详 —— 进化体，活该活得久
 *   · 所有仆从 —— 有神智的追随者，不该自己烂掉
 *   · 仙帝 / 红尘仙 —— 有自己的寿元机制
 *
 * ── 顺带的好处 ────────────────────────────────────────────────
 *
 * 召唤物会老死 → 玩家打完仙帝之后，那些东西会自己烂掉，
 * 不用一只只清。收尾体验也变好。
 */

/**
 * 造一条「衰败 n」能力。
 *
 * 用工厂而不是写五份：五个兵只有 n 不同，逻辑一模一样。
 * 名字里的 n 会印在规则书上（`valueLabel`），玩家能看到"这东西多久会烂"。
 */
function decayAbility(n: number): AbilityDef {
  return {
    id: `decay-${n}`,
    name: `衰败 ${n}`,
    summary: `回合结束时失去 1 点生命；第 ${n} 回合之后，每回合损失翻倍。`,
    group: 'defense',
    /*
     * 面板上印「衰败：第 N 回合起加速」。
     *
     * 有 `valueLabel` 的面板才会印这行（没变量的能力一律不印，见
     * `getUnitPanelLines` 里那段注释）。衰败的 n 是这个兵唯一的数字，
     * 也是玩家判断"这东西还能撑多久"的依据，必须留着。
     */
    valueLabel: () => `第 ${n} 回合起加速衰老`,
    hooks: {
      /*
       * 放在 `onTurnEnd` 而不是 `onTurnStart`：这样"召唤出来的那一回合"
       * 不会立刻掉血（回合开始时它还不存在），玩家看到的是它活满了一个完整的回合。
       */
      onTurnEnd: [
        {
          stage: 0,
          apply: (c) => {
            const { state, self, api } = c;
            if (self.hp <= 0) return;
            /*
             * 年龄用引擎的 `self.age`——核心每回合自动 +1，正好是"活了几个回合"。
             * 不用自己记 `custom`：多一个计数器就多一处可能忘掉的地方。
             */
            const born = Number(self.custom?.decayBorn ?? self.age ?? 0);
            self.custom = { ...(self.custom ?? {}), decayBorn: born };
            const lived = (self.age ?? 0) - born;
            /* 第 n 回合起翻倍：lived < n 时恒为 1，之后 2^(lived-n+1) */
            const dmg = lived < n ? 1 : 2 ** (lived - n + 1);
            /*
             * 走 `api.hurt(..., { attrition: true })` —— 这是**内生损耗**的
             * 专门入口（施法代价、反噬、老死都用它）。它只跳过"伤害转移"和
             * "受伤钩子"，死亡仍然走统一的 `killUnit`，所以亡语照常触发
             * （骸骨死了散暗影、血肉死了留淤血）。
             *
             * ── 为什么不用 `hurtPhysical`（2026-12-01 踩的坑）─────────
             *
             * 一开始用的 `hurtPhysical(..., { pierce: true })`，想当然地以为
             * "pierce 就是无视护甲"。实际上它的实现是
             * `effective = pierce ? floor(armor/2) : armor` —— **护甲仍然吃一半**。
             *
             * 暗影护甲 16 → 每回合衰减 1 点，`1 - 8 < 0`，**被甲完全吃掉**，
             * 衰败一点效果都没有。而 `attrition` 才是不吃护甲的那条路：
             * 一身装甲挡不住岁数。
             */
            api.hurt(state, self, dmg, {
              attrition: true
            });
          },
        },
      ],
    },
  };
}

/**
 * 五个炮灰各自的口径 —— **数值改这里就行**（作者 2026-12-01：
 * "大不了到时候我自己调这个衰败的 n 参数"）。
 *
 * 用字符串字面量而不是上面那几个常量：那几个常量分散在文件的
 * 影系 / 血系 / 骨系三节里，定义顺序在 `decayAbility` 之后，
 * 引用会撞上"block-scoped variable used before declaration"。
 */
const DECAY_OF: Record<string, number> = {
  'shadow-beast': 3, // 蚀影 40 血
  shade: 4, // 暗影 50 血
  'blood-pool': 4, // 淤血 60 血
  'bone-skeleton': 4, // 骸骨 50 血
  flesh: 5, // 血肉 80 血
};

/* ══════════════════════════════════════════════════════════════════
 * 五、影系（2026-11-18）
 *
 * 诡异的第一支：不听指挥，按自己的本能行动。
 * 三个兵 + 一个通用技能（暗影跳跃）。
 *
 * ── 真伤为什么叫「暗蚀」────────────────────────────────────────────
 *
 * 修真那边叫"真元"——那是修士的东西。诡异用同一个词会很出戏，所以单独起名
 * **暗蚀**：无视护甲、每次攻击额外结算一次。实现上和真元是同一条路
 *
 * ══════════════════════════════════════════════════════════════════ */

/**
 * 化影：几个自己的回合召唤出一个暗影。
 *
 * 2026-11-18 两次调整：4 → 5（跑批发现滚雪球）→ **调回 4**（作者判断：
 * AI 能打赢的局对玩家来说太简单了，以后只要 AI 输得不太难看就没必要削弱）。
 */
export const SUMMON_EVERY = 4;

export const SHADOW_BEAST = 'shadow-beast';
export const SHADE = 'shade';
export const SHADOW_LORD = 'shadow-lord';

/** 暗蚀：每次攻击附带的、无视护甲的伤害。占位值 */
/** 本包注册的能力，按 id 索引（面板印词条时查它，不依赖全局注册表） */
const PACK_ABILITIES = new Map<string, AbilityDef>();

/**
 * 这个单位有多少「暗蚀」（无视护甲的真实伤害）。
 *
 * 数值写在兵种定义的 `traits['dark-turmoil:erosion']` 上
 * （2026-12-01 从一张独立的表搬过来）。
 * **没有这个 trait = 0** —— 大部分兵没有暗蚀，不用逐个写 0。
 */
export function erosionOf(u: Unit, state: GameState): number {
  /*
   * ── 两个来源，按顺序问（2026-12-14）──────────────────────────
   *
   * `state.unitTypes` 是**本局的兵种表**，但它只收"玩家能造的兵 +
   * 关卡摆上去的兵"。召唤出来的影主（`shadow-lord`）不在里面——
   * `api.spawn` 只 push 进 `s.units`，不往兵种表里补。
   *
   * 于是只看 `state.unitTypes` 的话，"召唤出来的影主没有暗蚀"，
   * 而它明明是这张表里暗蚀最高的几个之一。**这是原有 bug**，
   * 不是这次改动引入的（搬过来之前 `erosionOf` 就是同一句）。
   *
   * 兜底用本包的 `units` 定义：这是**静态数据**，不随局变。
   * 先问本局表（尊重关卡/自定义的覆盖），问不到再退回定义表。
   */
  const live = state.unitTypes[u.type]?.traits?.['dark-turmoil:erosion'];
  if (live !== undefined) return Number(live);
  return Number(OWN_UNITS.get(u.type)?.traits?.['dark-turmoil:erosion'] ?? 0);
}

/**
 * 本包的兵种定义索引（id → 定义）。
 *
 * 用途只有一处：`erosionOf` 在"这个兵不在本局 unitTypes 里"时兜底。
 * 建在模块级而不是每次查 `DARK_TURMOIL.units`，是因为那个对象在下面才定义
 * （此处引用会撞 TDZ）。
 */
const OWN_UNITS = new Map<string, UnitTypeDef>();

/*
 * ── 「暗蚀」原来是这里的一条能力（2026-12-14 删掉）──────────────
 *
 * 它以前长这样：`AbilityDef` + `DAMAGE_STAGE.trueDamage` 钩子，
 * 然后 8 个兵种的 `abilities` 里都写一遍 `'shadow-erosion'`。
 *
 * 但数值本来就是 `traits['dark-turmoil:erosion']`（2026-12-01 就搬过去了），
 * 也就是说**它一直是一项属性，只是披着能力的外衣**——和修真真元一模一样的毛病。
 *
 * 现在改成扩展级的 `extraTrueDamage`（见 `DARK_TURMOIL.hooks`）：
 * 不再占能力槽，规则书不再"数值印一列、能力又印一条"，
 * 自定义兵种也不会被问"要不要带暗蚀"。
 *
 * **比真元那次简单得多**：暗蚀是兵种自带的固定值，不随境界涨、
 * 也没有光环加成，所以直接读 traits 就是最终值，不用「基础值 + 修正」两段式。
 */

/**
 * 「暗影侵蚀」：击杀的单位原地变成蚀影。
 *
 * 从"暗影专属的钩子"改成**词条**（2026-11-18）：以前这条挂在扩展的
 * `onUnitKilled` 里、按兵种 id 判断，别的兵想拥有它只能改代码。
 * 现在谁挂这条能力，谁就带这个后果——贴到新单位上不用动一行逻辑。
 */
const SHADOW_POSSESS: AbilityDef = {
  id: 'shadow-possess',
  name: '暗影侵蚀',
  summary: '击杀单位时，在被击杀的位置生成一个蚀影。',
  group: 'attack',
  hooks: {
    onKill: (c) => {
      if (c.victim.owner === c.self.owner) return;
      const spot = c.api.canStandAt(c.state, boardIdOf(c.victim), c.victim.x, c.victim.y, SHADOW_BEAST)
        ? { x: c.victim.x, y: c.victim.y }
        : freeNear(c.state, c.victim, SHADOW_BEAST, c.api);
      if (!spot) return;
      c.api.spawn(c.state, c.self.owner, SHADOW_BEAST, spot.x, spot.y);
      c.state.log.push({ turn: c.state.turn, player: c.self.owner, text: '被暗影吞噬的尸体爬了起来——蚀影。' });
    },
  },
};

/**
 * 「化影」：每若干回合分裂出一个暗影，**这一回合攻击过则更快**。
 *
 * "攻击过"用一个自定义标记 `custom.hit` 记：攻击时由 `onStrike` 置 1，
 * 回合开始时读一次再清零。为什么不看 `unit.acted`——能力钩子跑在回合开始时，
 * 那一刻 `acted` 已经被重置成 false 了，读不到上一回合打没打。
 */
const SHADOW_SPAWN: AbilityDef = {
  id: 'shadow-spawn',
  name: '化影',
  summary: `每 ${SUMMON_EVERY} 个自己的回合分裂出**两团**暗影；这一回合攻击过的话，来得更快。`,
  group: 'support',
  hooks: {
    onStrike: [
      {
        stage: STRIKE_STAGE.afterDamage,
        apply: (c) => {
          c.self.custom = { ...(c.self.custom ?? {}), hit: 1 };
        },
      },
    ],
    onTurnStart: [
      {
        stage: TURN_START.summon,
        apply: (c) => {
          let left = Number(c.self.custom?.summonIn ?? SUMMON_EVERY);
          const fast = Number(c.self.custom?.hit ?? 0) === 1;
          left -= fast ? 2 : 1;
          c.self.custom = { ...(c.self.custom ?? {}), hit: 0 };
          if (left <= 0) {
            /*
             * 一次分裂**两团**（2026-11-18）：暗影太脆，一个一个来根本铺不开。
             * 两团分开找位置，第二团找不到也照样算这一次召唤完成——
             * 不能因为场上挤就永远卡在"差一格"。
             */
            let born = 0;
            for (let i = 0; i < 2; i += 1) {
              const spot = freeNear(c.state, c.self, SHADE, c.api);
              if (!spot) break;
              c.api.spawn(c.state, c.self.owner, SHADE, spot.x, spot.y);
              born += 1;
            }
            if (born > 0) {
              left = SUMMON_EVERY;
              c.state.log.push({
                turn: c.state.turn,
                player: c.self.owner,
                text: born > 1 ? '影主分裂出两团暗影。' : '影主分裂出一团暗影。',
              });
            } else {
              left = 1; // 一格都没有，下回合再试
            }
          }
          c.self.custom = { ...(c.self.custom ?? {}), summonIn: left };
        },
      },
    ],
  },
};

/* ── 通用技能：暗影跳跃 ─────────────────────────────────────────── */

/** 这一格在暗影领域里吗（只认地球） */
function inShadowCell(state: GameState, x: number, y: number, board?: string): boolean {
  if (board && board !== 'earth') return false;
  return shadowSetOf(state)?.has(y * earthW(state) + x) ?? false;
}

/**
 * 暗影跳跃：瞬移到任意一个暗影格子。
 *
 * 四条规矩：
 *   · 落点必须在暗影领域里——这是它唯一的交通方式，也是这个系列的性格；
 *   · 落点站得下（不能叠在别人身上）；
 *   · **攻击过就不能再跳**：跳是"换个位置"，不是"打完再溜"。但**走完可以跳**、
 *     **跳完也能走**——它和普通移动不是同一个额度，所以这里不碰 `moved`；
 *   · 冷却 1 个自己的回合（等于每回合一次），另由 `skillTurn` 兜住"一回合一次"。
 */
addSkillPart('shadow-step', 'run', (c) => {
  const t = c.target;
  if (!t) {
    c.result.ok = false;
    c.result.reason = '要先选一个暗影格子';
    return;
  }
  if (c.self.acted) {
    c.result.ok = false;
    c.result.reason = '攻击之后就不能再跳了';
    return;
  }
  if (!inShadowCell(c.state, t.x, t.y, c.self.board)) {
    c.result.ok = false;
    c.result.reason = '只能跳进暗影领域';
    return;
  }
  if (!c.api.canStandAt(c.state, boardIdOf(c.self), t.x, t.y, c.self.type)) {
    c.result.ok = false;
    c.result.reason = '那一格站不下';
    return;
  }
  const from = `${c.self.x},${c.self.y}`;
  c.self.x = t.x;
  c.self.y = t.y;
  c.result.log = `暗影跳跃：${from} → ${t.x},${t.y}`;
});

/* ── 三个兵 ─────────────────────────────────────────────────────── */

/**
 * 蚀影（被暗影侵蚀的生物）。
 *
 * 名字是补的：原文"被暗影侵蚀的生物"太长，做兵种名牌放不下。
 * 备选：影蚀体 / 侵影。定稿改这里就行。
 */
const SHADOW_BEAST_DEF: UnitTypeDef = {
  id: SHADOW_BEAST,
  name: '蚀影',
  short: '蚀',
  era: 6,
  category: 'combat',
  cost: 90,
  move: 2,
  atk: 22,
  armor: 6,
  maxHp: 55,
  range: 1,
  vision: 5,
  summonedOnly: true,
  aiAutonomy: 1,
  aiProfile: 'shadow-beast-edge',
  /*
   * 2026-11-18 作者调整：蚀影不再有「化影」（那是影主的特权），改挂「暗影侵蚀」。
   * 现在影系三兵人人都有侵蚀，但**只有影主能生出暗影**——
   * 之前"暗影生蚀影、蚀影又生暗影"把血系"自己繁殖"的特点抢走了。
   */
  abilities: ['shadow-possess', 'dull-wit', 'decay-3' ],
  skills: [SHADOW_STEP_SKILL],
  traits: { 'dark-turmoil:erosion': 8, 'dark-turmoil:shadow': 4 },
};

/**
 * 暗影（一团会杀人的影子）。
 *
 * 血薄、甲厚——"打不着实体"这件事用护甲表示，而不是给它闪避率：
 * 这套引擎里没有命中判定，护甲是唯一"看起来打中了，其实没伤到"的表达。
 * 杀死单位后在原地生出蚀影——所以它越打越多，玩家的清场顺序会变得重要。
 */
const SHADE_DEF: UnitTypeDef = {
  id: SHADE,
  name: '暗影',
  short: '影',
  era: 6,
  category: 'combat',
  cost: 120,
  move: 5,
  atk: 10,
  /*
   * 血量 40 → 30、护甲 12 → 16（2026-11-18 作者）。
   * 更薄、更"没有实体"——它是靠数量和不占地面的飞行层活着的，
   * 不该硬到能站住对拼。
   */
  armor: 16,
  maxHp: 30,
  range: 2,
  vision: 6,
  burst: 3,
  flight: true,
  layer: 'air',
  summonedOnly: true,
  aiAutonomy: 1,
  aiProfile: 'shade-spread',
  abilities: ['shadow-possess', 'dull-wit', 'decay-4' ],
  skills: [SHADOW_STEP_SKILL],
  traits: { 'dark-turmoil:erosion': 4, 'dark-turmoil:shadow': 2 },
};

/**
 * 影主（第一任暗影之主是尸骸仙帝的影子）。
 *
 * 远程、厚、甲高、攻击次数多，还会自己召唤暗影——它不走，它让暗影走。
 * 计时器用 `custom.summonIn`，写在钩子里（见 `tickShadowLords`）。
 */
const SHADOW_LORD_DEF: UnitTypeDef = {
  id: SHADOW_LORD,
  name: '影主',
  short: '主',
  era: 6,
  category: 'combat',
  cost: 400,
  move: 2,
  atk: 40,
  // 15 → 10（同上）：两个影主在前线时，15 甲让玩家整局打不掉一只。
  armor: 10,
  maxHp: 220,
  range: 4,
  vision: 8,
  burst: 2,
  flight: true,
  layer: 'air',
  summonedOnly: true,
  aiAutonomy: 1,
  aiProfile: 'shadow-lord-kite',
  // 影主也带「暗影侵蚀」：它自己打死的也要站起来
  abilities: ['shadow-spawn', 'shadow-possess', 'dull-wit'],
  skills: [SHADOW_STEP_SKILL],
  traits: { 'dark-turmoil:erosion': 15, 'dark-turmoil:shadow': 8 },
};

/* ── 行为：三个 profile ─────────────────────────────────────────── */

function standTest(c: UnitAiCtx): (x: number, y: number) => boolean {
  const board = boardIdOf(c.unit);
  return c.api.standTest?.(c.state, board, c.unit.type)
    ?? ((x, y) => c.api.canStandAt(c.state, board, x, y, c.unit.type));
}

/** 四向可达格（含脚下），和技能/走位同一套判断 */
function steps(c: UnitAiCtx, n: number): Array<{ x: number; y: number; d: number }> {
  const canStand = standTest(c);
  const start = { x: c.unit.x, y: c.unit.y, d: 0 };
  const seen = new Map<string, { x: number; y: number; d: number }>([[`${start.x},${start.y}`, start]]);
  let frontier = [start];
  for (let i = 0; i < n; i += 1) {
    const next: typeof frontier = [];
    for (const p of frontier) {
      for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]] as const) {
        const x = p.x + dx;
        const y = p.y + dy;
        const key = `${x},${y}`;
        if (seen.has(key)) continue;
        if (!canStand(x, y)) continue;
        const node = { x, y, d: p.d + 1 };
        seen.set(key, node);
        next.push(node);
      }
    }
    frontier = next;
  }
  return [...seen.values()];
}

/** 这一格贴着暗影边界吗（自己在暗影里，四邻里至少有一个不在） */
function onShadowEdge(c: UnitAiCtx, x: number, y: number): boolean {
  if (!inShadowCell(c.state, x, y, c.unit.board)) return false;
  return (
    !inShadowCell(c.state, x + 1, y, c.unit.board) ||
    !inShadowCell(c.state, x - 1, y, c.unit.board) ||
    !inShadowCell(c.state, x, y + 1, c.unit.board) ||
    !inShadowCell(c.state, x, y - 1, c.unit.board)
  );
}

/** 能不能跳（冷却/这一回合放没放/攻击过没有）。只看自己身上那几个字段，不查规则层 */
function canStep(c: UnitAiCtx): boolean {
  if (c.unit.acted) return false;
  if (c.unit.skillTurn === c.state.turn) return false;
  return (c.unit.skillCd?.['shadow-step'] ?? 0) <= 0;
}

/**
 * 在暗影领域里挑一个"跳过去"的落点。`score` 越大越好；返回 null 表示没有更好的。
 *
 * 为什么要传打分函数：三个兵对同一个落点的看法完全不同——
 * 蚀影要边界、影主要最深处。挑点的逻辑只有一份，口味由调用方给。
 */
function bestShadowJump(
  c: UnitAiCtx,
  score: (x: number, y: number) => number,
): { x: number; y: number; s: number } | null {
  const cells = c.state.overlays?.[SHADOW_KEY] ?? [];
  if (cells.length === 0) return null;
  const canStand = standTest(c);
  let best: { x: number; y: number; s: number } | null = null;
  for (const i of cells) {
    const x = i % earthW(c.state);
    const y = Math.floor(i / earthW(c.state));
    if (x === c.unit.x && y === c.unit.y) continue;
    if (!canStand(x, y)) continue;
    const s = score(x, y);
    if (!best || s > best.s) best = { x, y, s };
  }
  return best;
}

/**
 * 同类之间"不过分靠近"的打分惩罚。
 *
 * 2026-11-18 作者定的手感：影主之间、血核之间平均保持 **2 格**；
 * 影主和血核之间不限制（各是各的根，凑一起反而更好看）。
 * 所以惩罚只按**同兵种**算：距离 2 及格，1 和 0 才扣分——
 * 这样"往暗影深处走"和"别贴在一起"叠起来，平衡点正好落在 2 格左右。
 */
function kinCrowd(c: UnitAiCtx, at: { x: number; y: number }, type: string): number {
  const kin = c.allies.filter((a) => a.type === type && a.id !== c.unit.id && a.hp > 0);
  if (kin.length === 0) return 0;
  const near = Math.min(...kin.map((k) => dist(k, at)));
  return near >= 2 ? 0 : (2 - near) * 14;
}

/** 离最近敌人有多远（没有敌人时给 Infinity） */
function nearestFoe(c: UnitAiCtx, at: { x: number; y: number }): number {
  return Math.min(...c.foes.map((f) => dist(f, at)), Infinity);
}

/** 这个敌人身边有几个同伴（"落单"的判据：身边没人） */
function escortOf(c: UnitAiCtx, target: Unit): number {
  return c.foes.filter((f) => f.id !== target.id && dist(f, target) <= 2).length;
}

/** 威胁大小：能打出多少伤害（物攻 + 法攻），血越少越"好欺负"只是附加项 */
function threatOf(c: UnitAiCtx, u: Unit): number {
  const d = c.state.unitTypes[u.type];
  return (d?.atk ?? 0) + (d ? magicAtkOfDef(d) : 0);
}

/**
 * 蚀影：**优先扑落单的生物**，站在暗影边界上。
 *
 * "落单"的定义：两格内没有别的敌人。为什么用这个而不是"血最少"——
 * 它是从黑影里伸出来的手，抓的是掉队的人；扑进人堆只会被围死。
 *
 * 顺序：先看有没有落单的能打到 → 站不到边界就找边界（走不到就跳过去）。
 */
/**
 * 蚀影：**优先扑落单的生物**，站在暗影边界上。
 *
 * "落单"的定义：两格内没有别的敌人。为什么用这个而不是"血最少"——
 * 它是从黑影里伸出来的手，抓的是掉队的人；扑进人堆只会被围死。
 *
 * 顺序：先看有没有落单的能打到 → 站不到边界就找边界（走不到就跳过去）。
 *
 * ── 为什么走 `claim`（2026-12-01 作者定）────────────────────────
 *
 * 它是"怪异"，设计上**AI 管不了**。以前靠 `add` 加分（180 / 165 / 120，
 * 自主分 1.0）——分数虽然高，但终究是"参与排序"：总指挥哪天给个更高分的
 * 动作，它就跟着走了。`claim` 才是"它说了算"。
 *
 * ── 三个动作的优先级（和以前一样，只是换成数组顺序）──────────────
 *
 *   ① 够得着的落单目标：直接打；
 *   ② 够不着但看得见的落单目标：从影子里扑过去（暗影跳跃）；
 *   ③ 站在暗影边界上（走不到就跳过去）。
 *
 * `claim.actions` 是**按顺序试**的：第一条做不到会自动跳下一条，
 * 所以不必自己写"万一打不到怎么办"。
 */
const SHADOW_BEAST_AI: UnitAiProfile = {
  id: 'shadow-beast-edge',
  handler: (c: UnitAiCtx): UnitAiResult => {
    const { unit } = c;
    const acts: Action[] = [];
    const range = c.def.range ?? 1;
    const inRange = c.foes.filter((f) => f.hp > 0 && dist(f, unit) <= range);

    /* ① 够得着的落单目标，优先 */
    const lone = inRange
      .filter((f) => escortOf(c, f) === 0)
      .sort((a, b) => a.hp - b.hp)[0];
    if (lone) acts.push({ type: 'ATTACK', unitId: unit.id, targetId: lone.id });

    /*
     * ② 够不着但看得见的落单目标：**从影子里扑过去**。
     * 这是暗影跳跃存在的意义——它是伏击者，不是追人的猎犬。
     */
    let pounced = false;
    if (canStep(c)) {
      const far = c.foes
        .filter((f) => f.hp > 0 && dist(f, unit) > range && escortOf(c, f) === 0)
        .sort((a, b) => a.hp - b.hp)[0];
      if (far) {
        const spot = [[1, 0], [-1, 0], [0, 1], [0, -1]]
          .map(([dx, dy]) => ({ x: far.x + dx!, y: far.y + dy! }))
          .find((p2) => inShadowCell(c.state, p2.x, p2.y, unit.board) && c.api.canStandAt(c.state, boardIdOf(unit), p2.x, p2.y, unit.type));
        if (spot) {
          acts.push({ type: 'HERO_SKILL', unitId: unit.id, skillId: 'shadow-step', targetX: spot.x, targetY: spot.y });
          pounced = true;
        }
      }
    }

    /* ③ 守住边界：不在边界就往边界去（走不到就跳过去） */
    if (!onShadowEdge(c, unit.x, unit.y)) {
      const walk = steps(c, Math.max(1, c.def.move)).filter((p) => p.d > 0 && onShadowEdge(c, p.x, p.y));
      const walkBest = walk.sort((a, b) => nearestFoe(c, a) - nearestFoe(c, b))[0];
      if (walkBest) {
        acts.push({ type: 'MOVE', unitId: unit.id, x: walkBest.x, y: walkBest.y });
      } else if (canStep(c)) {
        const jump = bestShadowJump(c, (x, y) =>
          onShadowEdge(c, x, y) ? -nearestFoe(c, { x, y }) : -9999,
        );
        if (jump && jump.s > -9999) {
          acts.push({ type: 'HERO_SKILL', unitId: unit.id, skillId: 'shadow-step', targetX: jump.x, targetY: jump.y });
        }
      }
    }

    return {
      claim: {
        actions: acts,
        reason: lone ? '扑落单的' : pounced ? '从影子里扑过去' : '守暗影边界',
      },
    };
  },
};

/**
 * 暗影：**优先补刀**，同时跟同类散开。
 *
 * 补刀的定义就是字面意思：射程内挑血最少的打。它一回合 3 段，
 * 常常"第一段砍死、后两段换目标"，所以这里只负责指出"先打谁"。
 *
 * 走 `claim`（2026-12-01 作者定）：它是"怪异"，AI 管不了。
 * 以前靠 `add` 打分（170 / 120，自主分 1.0），终究是"参与排序"。
 * 注意 `claim` 里也只给**一个** ATTACK——多段攻击是引擎按 `burst` 结算的，
 * 不是这里提多次。
 */
const SHADE_AI: UnitAiProfile = {
  id: 'shade-spread',
  handler: (c: UnitAiCtx): UnitAiResult => {
    const { unit } = c;
    const acts: Action[] = [];
    const range = c.def.range ?? 2;

    /* ① 补刀：射程内挑血最少的打 */
    const prey = c.foes
      .filter((f) => f.hp > 0 && dist(f, unit) <= range)
      .sort((a, b) => a.hp - b.hp)[0];
    if (prey) acts.push({ type: 'ATTACK', unitId: unit.id, targetId: prey.id });

    // 接管层会跳过已走过的 MOVE，仍需重算当前能否补刀。
    if (unit.moved) return { claim: { actions: acts, reason: prey ? '补刀' : '散开' } };

    /* ② 同类太近就散开（叠着浪费暗影半径，也浪费输出位） */
    const kin = c.allies.filter((a) => a.type === SHADE && a.id !== unit.id && a.hp > 0);
    if (kin.length > 0 && Math.min(...kin.map((k) => dist(k, unit))) <= 3) {
      const tiles = steps(c, Math.max(1, c.def.move)).filter((p) => p.d > 0);
      let best: { x: number; y: number } | null = null;
      let bestScore = -Infinity;
      for (const p of tiles) {
        /*
         * `away` 要从**有限值**算起。
         *
         * 原来写的是 `Math.min(...kin.map(...), Infinity)`——同伴明明天天都在，
         * 这一句本身没错。真正的坑在下面 `nearestFoe`：**场上没有敌人时它返回
         * `Infinity`**，于是 `near * 0.3` 是 Infinity，`score` 变成 `-Infinity`，
         * 而 `-Infinity > -Infinity` 永远是 false → `best` 一直是 null。
         * 症状：一局里没有敌人时，暗影全都挤在一起散不开。
         *
         * 给 `near` 封一个顶就解决了：超过 12 格之后"离敌人多远"没有区别，
         * 没必要为了它放弃"离同伴远"这一项。
         */
        const away = Math.min(...kin.map((k) => dist(k, p)));
        const near = Math.min(nearestFoe(c, p), 12);
        const score = away * 2 - near * 0.3;
        if (score > bestScore) {
          bestScore = score;
          best = p;
        }
      }
      if (best) acts.push({ type: 'MOVE', unitId: unit.id, x: best.x, y: best.y });
    }

    return {
      claim: {
        actions: acts,
        reason: prey ? '补刀' : '散开',
      },
    };
  },
};

/**
 * 「暗影深处」：暗影领域里离边界最远的那一格。
 *
 * 为什么不用重心：重心可以是**暗影外**的格子（一团环形、或者两块分开的黑雾，
 * 重心正好落在中间那块亮处），也可能被一块又长又细的影子拉到边界上。
 * "离边界最远"这一格**按定义就在暗影里**，而且越深的格子越安全——
 * 影主往里一缩，玩家就得把整片黑雾翻开才找得到它。
 *
 * 代价每次都要 BFS 一遍，所以按 overlay 数组对象缓存（同一回合里数组不变）。
 */
const depthCache = new WeakMap<number[], Map<number, number>>();

function shadowDepth(state: GameState): Map<number, number> {
  const cells = state.overlays?.[SHADOW_KEY] ?? [];
  const hit = depthCache.get(cells);
  if (hit) return hit;
  const set = new Set(cells);
  const depth = new Map<number, number>();
  // 多源 BFS：从"挨着非暗影（或地图外）的暗影格"出发，逐层往里
  const queue: number[] = [];
  for (const i of cells) {
    const x = i % earthW(state);
    const y = Math.floor(i / earthW(state));
    const edge =
      !set.has((y) * earthW(state) + x + 1) || !set.has(y * earthW(state) + x - 1) ||
      !set.has((y + 1) * earthW(state) + x) || !set.has((y - 1) * earthW(state) + x);
    if (edge) {
      depth.set(i, 1);
      queue.push(i);
    }
  }
  for (let qi = 0; qi < queue.length; qi += 1) {
    const i = queue[qi]!;
    const d = depth.get(i)!;
    const x = i % earthW(state);
    const y = Math.floor(i / earthW(state));
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]] as const) {
      const nx = x + dx;
      const ny = y + dy;
      if (nx < 0 || ny < 0 || nx >= earthW(state) || ny >= earthH(state)) continue;
      const j = ny * earthW(state) + nx;
      if (!set.has(j) || depth.has(j)) continue;
      depth.set(j, d + 1);
      queue.push(j);
    }
  }
  depthCache.set(cells, depth);
  return depth;
}

/** 暗影最深的一格（同深度取离自己近的，少走两步） */
function deepestShadow(state: GameState, from: { x: number; y: number }): { x: number; y: number } | null {
  const depth = shadowDepth(state);
  let best: { x: number; y: number } | null = null;
  let bestD = -1;
  let bestDist = Infinity;
  for (const [i, d] of depth) {
    if (d < bestD) continue;
    const x = i % earthW(state);
    const y = Math.floor(i / earthW(state));
    const dd = dist(from, { x, y });
    if (d > bestD || dd < bestDist) {
      bestD = d;
      bestDist = dd;
      best = { x, y };
    }
  }
  return best;
}

/**
 * 影主：**优先打威胁大的**；不贴身；没事的时候往暗影最深处躲。
 *
 * 三条按优先级排：
 *   1. 射程内有敌人 → 打"能打出最多伤害的那个"（影主自己怕的就是它）；
 *   2. 敌人贴到 3 格内 → 退；
 *   3. 一个敌人都看不见 → 回暗影深处（走不到就跳）。
 *
 * 第 3 条是本轮新加的：以前它只会"不退就交给全局"，全局会把它往前线拱。
 * 影主跑到前线等于把召唤器送到刀口上，压力太大。
 *
 * ── 走 `claim`（2026-12-01 作者定）────────────────────────────
 *
 * 它是"怪异"，设计上 AI 管不了。以前三条各自 `add` 打分（190 / 150 / 140 / 120），
 * 最要命的是**"退回暗影深处"只有 140 分**——总指挥一个攻城动作就压过去了，
 * 影主就被拱到前线送死。`claim` 之后这三条是真优先级，不再比分数。
 */
/**
 * 影主的"贴身"阈值：敌人进到这个距离就优先后退。
 *
 * 必须 **小于它的射程（4）**，否则"退"永远来不及——一进这个距离就已经能打了，
 * 逻辑会退回"先打再说"。取 3：留一格缓冲，退完还够得着。
 */
const KITE_RANGE = 3;

const SHADOW_LORD_AI: UnitAiProfile = {
  id: 'shadow-lord-kite',
  handler: (c: UnitAiCtx): UnitAiResult => {
    const { unit } = c;
    const range = c.def.range ?? 4;
    const inRange = c.foes.filter((f) => f.hp > 0 && dist(f, unit) <= range);

    /* 被贴到几格了 */
    const nearest = nearestFoe(c, unit);
    const threatened = nearest <= KITE_RANGE;
    const scary = [...inRange].sort((a, b) => threatOf(c, b) - threatOf(c, a) || a.hp - b.hp)[0];

    /*
     * ── ① 被贴身：**先退再打**（2026-12-01 作者定）───────────────
     *
     * 原来的顺序是"射程内先打 → 贴到 3 格才退"，但射程是 4 ——
     * 敌人一进 3 格内就必然已在射程内，第①条总是先命中，**退这条永远不触发**，
     * 是死代码。影主于是从来不真风筝，被贴住就一直站着换血。
     *
     * 现在反过来：贴身先退，退完再打。
     *
     * **但退的落点必须还在射程内**——否则这一手就只是"退了一下"，
     * 敌人下回合照样贴上来，白输一回合输出。所以落点筛选用
     * `dist(p, scary) <= range`，退了还够得着才退。
     */
    if (threatened && scary) {
      const tiles = steps(c, Math.max(1, c.def.move))
        .filter((p) => p.d > 0)
        /* 退得远一点，但**不能退到打不着** */
        .filter((p) => dist(p, scary) <= range);
      /*
       * 挑落点：**宁可离同伴近一点也不行**。
       *
       * 作者的设计里影主同类间距不小于 2 格（`kinCrowd` 那条）。
       * 但原来只有第③条（回暗影深处）算了间距，**第①条（贴身退+打）完全没算**——
       * 两个影主被同一个敌人贴住时，会往同一侧退，结果挤成一堆。
       *
       * 打分 = 离敌人多远 − 挤同伴的罚。`kinCrowd` 在距离 ≥2 时是 0，
       * 所以"退得远"和"不挤着"两件事都在里面，不用再写一遍优先级。
       */
      let best: { x: number; y: number } | null = null;
      let bestScore = -Infinity;
      for (const p of tiles) {
        /* 离敌人远一点是好，但别和同伴挤（同类间距 ≥2 格） */
        const score = Math.min(nearestFoe(c, p), 99) - kinCrowd(c, p, SHADOW_LORD);
        if (score > bestScore) {
          bestScore = score;
          best = p;
        }
      }
      return {
        claim: {
          actions: best
            ? [
                { type: 'MOVE', unitId: unit.id, x: best.x, y: best.y },
                { type: 'ATTACK', unitId: unit.id, targetId: scary.id },
              ]
            : [
                /* 退不动（或退了就打不着）：那就原地打 */
                { type: 'ATTACK', unitId: unit.id, targetId: scary.id },
              ],
          reason: best ? '被贴身：退一格再打' : '被贴身但退不动，原地打',
        },
      };
    }

    /* ② 没被贴身，但射程内能打：打"威胁最大"的那个 */
    if (scary) {
      return { claim: { actions: [{ type: 'ATTACK', unitId: unit.id, targetId: scary.id }], reason: '打威胁最大的' } };
    }

    /* ③ 没有敌人：回暗影最深处 */
    const deep = deepestShadow(c.state, unit);
    if (!deep) {
      return { claim: { actions: [], reason: '没有暗影可选，停着' } };
    }

    /*
     * 深处还很远（走路一步到不了）就直接跳进去——"化进影子里"，
     * 比一步步往回爬更像影主。近了才走，免得每回合都在天上闪。
     */
    const gap = dist(unit, deep);
    if (canStep(c) && gap > Math.max(1, c.def.move) + 2) {
      return {
        claim: {
          actions: [{ type: 'HERO_SKILL', unitId: unit.id, skillId: 'shadow-step', targetX: deep.x, targetY: deep.y }],
          reason: '化进影子深处',
        },
      };
    }

    /*
     * 走位：离深处多近 − 和同类的挤压。只在"比站着更好"时才挪，
     * 所以两个影主会各自找一个又深、彼此又隔开两格的位置，而不是叠在同一个最深点上。
     */
    const here = -gap - kinCrowd(c, unit, SHADOW_LORD);
    let best: { x: number; y: number; s: number } | null = null;
    for (const p of steps(c, Math.max(1, c.def.move)).filter((p) => p.d > 0)) {
      const s2 = -dist(p, deep) - kinCrowd(c, p, SHADOW_LORD);
      if (s2 > here + 0.5 && (!best || s2 > best.s)) best = { x: p.x, y: p.y, s: s2 };
    }

    return {
      claim: {
        actions: best ? [{ type: 'MOVE', unitId: unit.id, x: best.x, y: best.y }] : [],
        reason: best ? '找更深的影子' : '已经在够深的地方',
      },
    };
  },
};

/* ── 影主的召唤计时器 ───────────────────────────────────────────── */



/** 找到附近一格能站的位置（八邻域，先近后远） */
function freeNear(state: GameState, u: Unit, type: string, api: AbilityApi): { x: number; y: number } | null {
  for (let r = 1; r <= 3; r += 1) {
    for (let dy = -r; dy <= r; dy += 1) {
      for (let dx = -r; dx <= r; dx += 1) {
        if (Math.abs(dx) + Math.abs(dy) !== r) continue;
        const x = u.x + dx;
        const y = u.y + dy;
        if (api.canStandAt(state, boardIdOf(u), x, y, type)) return { x, y };
      }
    }
  }
  return null;
}

/* ══════════════════════════════════════════════════════════════════
 * 六、血系（2026-11-18）
 *
 * 诡异的第二支。三个兵共用四条机制：
 *
 *   化血  造成的伤害累计成"血"，攒够了在旁边长出一滩**淤血**（一回合最多两滩）
 *   侵染  击杀的单位**变成血肉**（不是死，是换了个兵种站起来）
 *   汲取  按造成的伤害等量回血（血肉 / 血核，淤血没有）
 *   增生  血核专属：每回合回一点血；**满血**时攒计数，攒够长出一团血肉
 *
 * 为什么"化血/侵染/增生"都做成副作用而不是技能：它们不需要玩家（或者 AI）
 * 去点按钮——这本来就是它们活着的方式。做成技能只会多出"忘记点"这种失败状态。
 *
 * 数值全是占位：先让"越打越多"这条曲线看得出来。
 * ══════════════════════════════════════════════════════════════════ */

export const BLOOD_POOL = 'blood-pool';
export const FLESH = 'flesh';
export const BLOOD_CORE = 'blood-core';

/**
 * 造成多少伤害攒够一滩淤血。
 *
 * 60 → 100 → **80**（作者定的终值）：淤血一回合 3 段 ×14 攻 ≈ 42 点，
 * 60 时三滩一起打 1.5 回合就长一滩，滚得比玩家清得还快；80 是折中。
 *
 * 导出给探针：断言"攒够阈值就长"，而不是"攒够 60 就长"——数值一调探针就红，
 * 那是探针在替数值背锅（项目自己的规矩）。
 */
export const CLOT_DAMAGE = 80;
/** 一回合最多长几滩（不封顶会雪崩：一次溅射打五个兵就长五滩） */
const CLOT_PER_TURN = 2;
/** 血核满血多少回合长一团血肉（导出给探针） */
export const GROW_TURNS = 3;
/** 血核每回合回多少血（增生） */
const GROW_HEAL = 12;
/**
 * 血系的四条词条（2026-11-18 改成能力）。
 *
 * 改之前它们写死在扩展钩子里、按兵种 id 判断（`isBlood(type)`），
 * 结果是"想给新兵加个化血"必须改代码，而且**面板和规则书各写一份说明**
 * （血肉/血核的暗蚀只出现在面板上，就是这么漏的）。
 * 现在谁挂这条能力，谁就带这个后果，数值由 `valueLabel` 统一给面板和规则书。
 */

/**
 * 「化血」：造成的伤害累计成"血"，攒够就在旁边长出一滩淤血。
 *
 * 两件事合在一条词条里：伤害记账（damage 钩子）+ 结算（回合开始的召唤段）。
 * 上限 `CLOT_PER_TURN` 是防雪崩的——一次溅射打五个兵就长五滩，两回合滚成十几滩。
 */
const BLOOD_CLOT: AbilityDef = {
  id: 'blood-clot',
  name: '化血',
  summary: `造成的伤害累计成「血」：每 ${CLOT_DAMAGE} 点就在旁边长出一滩淤血（一回合最多两滩）。`,
  group: 'attack',
  hooks: {
    damage: [
      {
        stage: DAMAGE_STAGE.trueDamage,
        apply: (c) => {
          if (c.side !== 'attacker') return;
          const dmg = Math.max(0, Math.round(c.damage));
          if (dmg <= 0) return;
          const blood = Number(c.self.custom?.blood ?? 0) + dmg;
          c.self.custom = { ...(c.self.custom ?? {}), blood };
        },
      },
    ],
    onTurnStart: [
      {
        stage: TURN_START.summon,
        apply: (c) => {
          let blood = Number(c.self.custom?.blood ?? 0);
          if (blood < CLOT_DAMAGE) return;
          const rounds = Math.min(CLOT_PER_TURN, Math.floor(blood / CLOT_DAMAGE));
          let born = 0;
          for (let i = 0; i < rounds; i += 1) {
            const spot = freeNear(c.state, c.self, BLOOD_POOL, c.api);
            if (!spot) break;
            c.api.spawn(c.state, c.self.owner, BLOOD_POOL, spot.x, spot.y);
            born += 1;
          }
          if (born > 0) {
            blood -= born * CLOT_DAMAGE;
          }
          c.self.custom = { ...(c.self.custom ?? {}), blood };
        },
      },
    ],
  },
};

/** 「汲取」：按造成的伤害等量回血（上限不超过生命上限）。 */
const BLOOD_SIPHON: AbilityDef = {
  id: 'blood-siphon',
  name: '汲取',
  summary: '按造成的伤害等量回复自己的生命，上限不超过生命上限。',
  group: 'attack',
  hooks: {
    onStrike: [
      {
        stage: STRIKE_STAGE.afterDamage,
        apply: (c) => {
          if (c.damage <= 0 || c.self.hp <= 0) return;
          const max = c.api.maxHpOf(c.state, c.self);
          const healed = Math.min(max - c.self.hp, Math.round(c.damage));
          if (healed > 0) {
            c.self.hp += healed;
            c.result.healed = healed;
          }
        },
      },
    ],
  },
};

/** 「侵染」：击杀的单位变成血肉（和「暗影侵蚀」同一类后果，产物不同）。 */
const BLOOD_INFECT: AbilityDef = {
  id: 'blood-infect',
  name: '侵染',
  summary: '击杀单位时，在被击杀的位置生成一团血肉。',
  group: 'attack',
  hooks: {
    onKill: (c) => {
      if (c.victim.owner === c.self.owner) return;
      const spot = c.api.canStandAt(c.state, boardIdOf(c.victim), c.victim.x, c.victim.y, FLESH)
        ? { x: c.victim.x, y: c.victim.y }
        : freeNear(c.state, c.victim, FLESH, c.api);
      if (!spot) return;
      c.api.spawn(c.state, c.self.owner, FLESH, spot.x, spot.y);
      c.state.log.push({ turn: c.state.turn, player: c.self.owner, text: '尸体鼓胀变形，重新站了起来——血肉。' });
    },
  },
};

/**
 * 「增生」：每回合回一点血；**满血**时攒计数，攒够剥出一团血肉。
 *
 * "满血才攒"是这条的题眼：逼玩家在它满血的时候动手，而不是先削一半再放着。
 */
const BLOOD_GROW: AbilityDef = {
  id: 'blood-grow',
  name: '增生',
  summary: `每回合回复 ${GROW_HEAL} 点生命；生命已满时累计 1 层，攒够 ${GROW_TURNS} 层剥出一团血肉。`,
  group: 'support',
  hooks: {
    onTurnStart: [
      {
        stage: TURN_START.summon,
        apply: (c) => {
          const max = c.api.maxHpOf(c.state, c.self);
          if (c.self.hp < max) c.self.hp = Math.min(max, c.self.hp + GROW_HEAL);
          if (c.self.hp < max) {
            c.self.custom = { ...(c.self.custom ?? {}), grow: 0 };
            return;
          }
          const grow = Number(c.self.custom?.grow ?? 0) + 1;
          if (grow < GROW_TURNS) {
            c.self.custom = { ...(c.self.custom ?? {}), grow };
            return;
          }
          const spot = freeNear(c.state, c.self, FLESH, c.api);
          if (!spot) {
            c.self.custom = { ...(c.self.custom ?? {}), grow: GROW_TURNS - 1 };
            return;
          }
          c.api.spawn(c.state, c.self.owner, FLESH, spot.x, spot.y);
          c.self.custom = { ...(c.self.custom ?? {}), grow: 0 };
          c.state.log.push({ turn: c.state.turn, player: c.self.owner, text: '血核鼓起一块——血肉从它身上剥了下来。' });
        },
      },
    ],
  },
};

/* ── 三个兵 ─────────────────────────────────────────────────────── */

/** 淤血：一滩活着的脓血。中速、中近程、多段、脆但甲高。 */
const BLOOD_POOL_DEF: UnitTypeDef = {
  id: BLOOD_POOL,
  name: '淤血',
  short: '淤',
  era: 6,
  category: 'combat',
  cost: 100,
  move: 3,
  atk: 14,
  armor: 10,
  maxHp: 45,
  range: 2,
  vision: 5,
  burst: 3,
  summonedOnly: true,
  aiAutonomy: 1,
  aiProfile: 'blood-pool-seek',
  abilities: ['blood-clot', 'blood-infect', 'dull-wit', 'decay-4' ],
  traits: { 'dark-turmoil:erosion': 0, 'dark-turmoil:shadow': 1 },
};

/** 血肉：一团活着的死肉。慢、近战、血厚甲高，会吸血。 */
const FLESH_DEF: UnitTypeDef = {
  id: FLESH,
  name: '血肉',
  short: '肉',
  era: 6,
  category: 'combat',
  cost: 150,
  move: 2,
  atk: 26,
  // 12 → 8（2026-11-18 跑批后调）：160 血 + 12 甲 + 每回合吸 31 血，
  // 第 5 代的兵打它净伤害是负的，整局杀不掉一团。
  armor: 8,
  // 160 → 130（2026-11-18 作者：血系太肉，既给影系铺暗影又打不死）
  maxHp: 130,
  range: 1,
  vision: 4,
  summonedOnly: true,
  aiAutonomy: 1,
  aiProfile: 'flesh-away-core',
  abilities: ['blood-clot', 'blood-infect', 'blood-siphon', 'dull-wit', 'decay-5' ],
  traits: { 'dark-turmoil:erosion': 5, 'dark-turmoil:shadow': 1 },
};

/** 血核：血肉结晶。慢、中近程、溅射大、会增生。 */
const BLOOD_CORE_DEF: UnitTypeDef = {
  id: BLOOD_CORE,
  name: '血核',
  short: '核',
  era: 6,
  category: 'combat',
  cost: 380,
  move: 2,
  atk: 45,
  armor: 10,
  maxHp: 200,
  range: 3,
  vision: 6,
  // 溅射：它是"结晶炸开"，不是"精准点射"
  splash: 2,
  summonedOnly: true,
  aiAutonomy: 1,
  aiProfile: 'blood-core-deep',
  abilities: ['blood-clot', 'blood-infect', 'blood-siphon', 'blood-grow', 'dull-wit'],
  traits: { 'dark-turmoil:erosion': 12, 'dark-turmoil:shadow': 4 },
};

/* ── 结算：化血长出淤血、血核增生 ───────────────────────────────── */

/* ── 行为：三个 profile ─────────────────────────────────────────── */

/** 这个单位是不是敌方经济单位（产线的、挖矿的、盖房的） */
const isEconomy = (c: UnitAiCtx, u: Unit): boolean => c.state.unitTypes[u.type]?.category === 'economy';

/**
 * 淤血：**贴着血肉走，去咬敌人的饭碗**。
 *
 * 为什么盯经济单位：它一滩一滩地爬，正面打不过任何正规军；但钻到矿区里，
 * 对面就得回头清场——这正是"血系拖住你发育"的方式。
 * 优先靠近血量：它和血肉是一摊东西，聚在一起才挡得住清场。
 */
const BLOOD_POOL_AI: UnitAiProfile = {
  id: 'blood-pool-seek',
  handler: (c: UnitAiCtx): UnitAiResult => {
    const { unit } = c;
    const acts: Action[] = [];
    const range = c.def.range ?? 2;

    /*
     * ① 够得着的先打，**经济单位优先**。
     *
     * 它是这一族里唯一主动去断产线的：打经济单位和打战斗单位的分不一样
     * （175 vs 120），这个差别现在用"挑哪个目标"表达，不再用分数。
     */
    const eco = c.foes
      .filter((f) => f.hp > 0 && dist(f, unit) <= range && isEconomy(c, f))
      .sort((a, b) => a.hp - b.hp)[0];
    const any = c.foes
      .filter((f) => f.hp > 0 && dist(f, unit) <= range)
      .sort((a, b) => a.hp - b.hp)[0];
    const prey = eco ?? any;
    if (prey) acts.push({ type: 'ATTACK', unitId: unit.id, targetId: prey.id });

    /* ② 往"血肉 / 敌方经济单位"那边凑 */
    const kin = c.allies.filter((a) => a.type === FLESH && a.hp > 0);
    const targets = [...kin, ...c.foes.filter((f) => f.hp > 0 && isEconomy(c, f))];
    if (targets.length > 0) {
      const tiles = steps(c, Math.max(1, c.def.move)).filter((p) => p.d > 0);
      let best: { x: number; y: number } | null = null;
      let bestD = Math.min(...targets.map((t) => dist(t, unit)));
      for (const p of tiles) {
        const d = Math.min(...targets.map((t) => dist(t, p)));
        if (d < bestD) {
          bestD = d;
          best = p;
        }
      }
      if (best) acts.push({ type: 'MOVE', unitId: unit.id, x: best.x, y: best.y });
    }

    return {
      claim: {
        actions: acts,
        reason: eco ? '咬产线' : prey ? '顺手打' : '往血肉/产线那边凑',
      },
    };
  },
};

/**
 * 血肉：**离血核远一点**，优先啃护甲薄的。
 *
 * 为什么要离血核远：血核是这一片的根，血肉挤在根上等于把鸡蛋放在一个篮子里；
 * 散开之后玩家得同时处理好几摊，清场成本翻倍。
 * 打护甲薄的则是它的本能——26 攻打在高甲上几乎是 0。
 */
const FLESH_AI: UnitAiProfile = {
  id: 'flesh-away-core',
  handler: (c: UnitAiCtx): UnitAiResult => {
    const { unit } = c;
    const acts: Action[] = [];
    const range = c.def.range ?? 1;

    /* ① 啃护甲最薄的（26 攻打在高甲上几乎是 0） */
    const soft = c.foes
      .filter((f) => f.hp > 0 && dist(f, unit) <= range)
      .sort((a, b) => (c.state.unitTypes[a.type]?.armor ?? 0) - (c.state.unitTypes[b.type]?.armor ?? 0))[0];
    if (soft) acts.push({ type: 'ATTACK', unitId: unit.id, targetId: soft.id });

    /*
     * ② 散开：离血核远一点，**也离别的血肉远一点**。
     *
     * 2026-11-18 修：原来的写法只挑"离血核最远的那一格"，对每一团血肉都是同一个
     * 全局最优点——于是它们全往同一个角上走，看起来就是"喜欢聚集"。
     * 现在打分同时算"离血核"和"离最近同伴"，两者都远才是好位置。
     *
     * 为什么离血核远：血核是这一片的根，血肉挤在根上等于把鸡蛋放在一个篮子里；
     * 散开之后玩家得同时处理好几摊，清场成本翻倍。
     */
    const core = c.allies.find((a) => a.type === BLOOD_CORE && a.hp > 0);
    const kin = c.allies.filter((a) => a.type === FLESH && a.id !== unit.id && a.hp > 0);
    const tooClose = (core ? dist(core, unit) <= 3 : false) || kin.some((k) => dist(k, unit) <= 2);
    if (tooClose) {
      const tiles = steps(c, Math.max(1, c.def.move)).filter((p) => p.d > 0);
      let best: { x: number; y: number } | null = null;
      let bestScore = -Infinity;
      for (const p of tiles) {
        const awayCore = core ? dist(core, p) : 0;
        /* `kin` 可能为空（只有它一团），那时 `Math.min(...[])` 是 Infinity —— 封顶 6 */
        const awayKin = kin.length > 0 ? Math.min(...kin.map((k) => dist(k, p)), 6) : 6;
        const score = awayCore + awayKin * 1.2;
        if (score > bestScore) {
          bestScore = score;
          best = p;
        }
      }
      if (best) acts.push({ type: 'MOVE', unitId: unit.id, x: best.x, y: best.y });
    }

    return {
      claim: {
        actions: acts,
        reason: soft ? '啃薄的' : tooClose ? '散开' : '位置合适',
      },
    };
  },
};

/**
 * 血核：**待在暗影最深处**，打威胁最大的。
 *
 * 它自己铺的暗影半径 4，躲进去之后玩家的兵要走过来、还要顶着半视野半射程——
 * 和影主是同一条逻辑，只是血核不会跳，只能一步步挪。
 *
 * ── 走 `claim`（2026-12-01 作者定）────────────────────────────
 *
 * 它是"怪异"，AI 管不了，所以从 `add` 改成 `claim`。
 *
 * ── 它**不风筝**（作者 2026-12-01 定）────────────────────────
 *
 * 原设计抄的是影主那套"被贴身就退"。但血核血厚（`maxHp` 250，比影主 220 还高），
 * 再让它跑就太滑了：玩家明明贴住了、砍得动，它却一直退——这一族会变成
 * "打不死"而不是"打得累"。所以它反过来**往前压**：
 * 打威胁最大的那个，然后朝它走过去。
 *
 * 视野里没有敌人时才回暗影最深处，且全程保持同类间距 ≥2 格。
 */
const BLOOD_CORE_AI: UnitAiProfile = {
  id: 'blood-core-deep',
  handler: (c: UnitAiCtx): UnitAiResult => {
    const { unit } = c;
    const acts: Action[] = [];
    const range = c.def.range ?? 3;

    /* 视野里有敌人：**打威胁最大的，并且朝它走过去** */
    const scary = [...c.foes.filter((f) => f.hp > 0 && dist(f, unit) <= range)].sort(
      (a, b) => threatOf(c, b) - threatOf(c, a) || a.hp - b.hp,
    )[0];

    if (scary) {
      acts.push({ type: 'ATTACK', unitId: unit.id, targetId: scary.id });

      /*
       * 打完之后再朝它挪——**不风筝**（作者 2026-12-01 定）。
       *
       * 原设计里它学的是影主那套"被贴身就退"，但血核血厚（`maxHp` 比影主还高），
       * 再让它跑就太滑了：玩家明明贴住了、砍得动，它却一直退，这一族就变成
       * "打不死"而不是"打得累"。所以它反而要**往前压**——威胁最大的那个就是它的目标。
       *
       * 落点仍然算同类间距（`kinCrowd`）：两个血核不该挤在同一个点上。
       */
      let step: { x: number; y: number } | null = null;
      let bestScore = -Infinity;
      for (const p of steps(c, Math.max(1, c.def.move)).filter((q) => q.d > 0)) {
        /* 离目标近是好，但别和同类挤（同类间距 ≥2 格） */
        const score = -dist(p, scary) - kinCrowd(c, p, BLOOD_CORE) * 0.5;
        if (score > bestScore) {
          bestScore = score;
          step = p;
        }
      }
      /* 只有真的更近才走（原地已经够近的话不必白费一步） */
      if (step && dist(step, scary) < dist(unit, scary)) {
        acts.push({ type: 'MOVE', unitId: unit.id, x: step.x, y: step.y });
      }
      return { claim: { actions: acts, reason: '打威胁最大的，往前压' } };
    }

    /*
     * 视野里没有敌人：回暗影最深处。
     *
     * 和影主同一条逻辑：往深处走，但也保持同类间距 ≥2 格
     * （站在深处也一样要判，否则两个血核会叠在同一个最深点上）。
     */
    const deep = deepestShadow(c.state, unit);
    if (!deep) return { claim: { actions: [], reason: '没有暗影可选，停着' } };

    const here = -dist(unit, deep) - kinCrowd(c, unit, BLOOD_CORE);
    let best: { x: number; y: number; s: number } | null = null;
    for (const p of steps(c, Math.max(1, c.def.move)).filter((q) => q.d > 0)) {
      const s2 = -dist(p, deep) - kinCrowd(c, p, BLOOD_CORE);
      if (s2 > here + 0.5 && (!best || s2 > best.s)) best = { x: p.x, y: p.y, s: s2 };
    }

    return {
      claim: {
        actions: best ? [{ type: 'MOVE', unitId: unit.id, x: best.x, y: best.y }] : [],
        reason: best ? '找更深的暗影' : '已经在够深的地方',
      },
    };
  },
};

/* ══════════════════════════════════════════════════════════════════
 * 七、骨系（2026-11-18）
 *
 * 三系列里唯一"能造出前两系列"的一支：骸骨吞血肉变尸骸、尸骸吞暗影变不详；
 * 死了还要掉一地零件（淤血、骸骨、暗影）。
 *
 * 所以骨系真正的威胁不是个体强度，是**它会自己长出影系和血系**——
 * 玩家清场顺序不对，一具骸骨能滚成一整支队伍。
 *
 * 六个词条：
 *   寻躯（骸骨）  回合末吞掉相邻的血肉，自己变尸骸
 *   复苏（尸骸）  回合末吞掉相邻的暗影，自己变不详
 *   腾空          本回合攻击过就起飞；没攻击过就降落（地面被占则延后）
 *   拼装（尸骸）  死亡时留一个半血骸骨 + 两滩淤血
 *   点化（不详）  击杀变成骸骨 + 淤血 + 暗影各一个
 *   解离（不详）  被击杀时掉两滩淤血 + 一个骸骨 + 一个暗影
 *
 * 数值全是占位。
 * ══════════════════════════════════════════════════════════════════ */

/**
 * 「凝结」基建：`custom.formTo` 标记的单位，**这个回合不能动**，
 * 下一个回合结束时变成目标兵种（血量按比例换算）。
 *
 * 为什么从词条里提出来：寻躯、复苏、升华都是"吞下/锁定 → 等一回合 → 变形"，
 * 但升华的目标是**别人**（黑茧吞掉自己，让旁边的暗影变影主）——
 * 目标身上并没有那条能力，所以"锁"和"变"只能落在扩展这一层按 `custom.formTo` 认。
 * 词条只负责**触发**（吃掉谁、记什么），怎么变由这里统一做。
 */
function freezeForming(state: GameState, player: PlayerId): void {
  for (const u of state.units) {
    if (u.owner !== player || u.hp <= 0) continue;
    if (typeof u.custom?.formTo === 'string') u.moved = true;
  }
}

function completeForming(state: GameState, player: PlayerId): void {
  for (const u of state.units) {
    if (u.owner !== player || u.hp <= 0) continue;
    const to = u.custom?.formTo;
    if (typeof to !== 'string') continue;
    transform(u, to, state);
    u.custom = { ...(u.custom ?? {}), formTo: undefined };
    state.log.push({
      turn: state.turn,
      player: u.owner,
      text: `${state.unitTypes[to]?.name ?? to}站了起来。`,
    });
  }
}

export const BONE_SKELETON = 'bone-skeleton';
export const BONE_CORPSE = 'bone-corpse';
export const BONE_UNNAMED = 'bone-unnamed';

/** 在指定格生成；站不下返回 null（调用方自己决定要不要找旁边） */
function spawnAt(
  state: GameState,
  api: AbilityApi,
  board: BoardId,
  owner: PlayerId,
  type: string,
  x: number,
  y: number,
): Unit | null {
  if (!api.canStandAt(state, board, x, y, type)) return null;
  // 出生点必须和"判定能不能站"用同一张图，否则会在月球判出空地、在地球生一个人
  api.spawn(state, owner, type, x, y, board);
  return state.units.find((u) => u.type === type && u.x === x && u.y === y) ?? null;
}

/**
 * 单位原地"变形"成另一个兵种。
 *
 * 血量**按比例**换算，不是简单截断（2026-11-18 作者指出）：
 * 一具 70 血的骸骨满血变成 150 血的尸骸，应该是 150；半血（35）变成 75。
 * 简单 `min(hp, newMax)` 会让"半血骸骨"变成"半血尸骸里最亏的那种"——
 * 变形等于白送一堆血，白白让玩家占了便宜、也说不通。
 */
function transform(u: Unit, type: string, state: GameState): void {
  /*
   * 换兵种的实现统一在 `core/unit-transform.ts`（2026-12-11）。
   * 这里保留这个薄壳，是因为本文件里十几处都在叫它，改名没必要。
   */
  transformUnitType(state, u, type);
}

/** 身边（曼哈顿 1 格）某类活着的单位 */
function adjacentOf(state: GameState, u: Unit, type: string): Unit | undefined {
  return state.units.find(
    (o) => o.hp > 0 && o.owner === u.owner && o.type === type && Math.abs(o.x - u.x) + Math.abs(o.y - u.y) <= 1,
  );
}

/* ── 词条 ─────────────────────────────────────────────────────────── */

/**
 * 「吞噬变形」类词条（寻躯 / 复苏共用一个实现）。
 *
 * 两段式：
 *   1. 回合末吞下相邻的目标单位，记下 `custom.formTo`；
 *   2. **下一个自己回合结束时，如果这一回合没动过**，才真正变形。
 *
 * 为什么加这一回合（2026-11-18 作者）：立刻变形等于"打掉一个兵、场上立刻多一个
 * 更强的兵"，玩家没有反应窗口。加一回合之后，玩家能看到"它正在凝聚"并抢在
 * 变形前把它打掉——这才是骨系该有的压力节奏。
 */
function devourFormAbility(o: {
  id: string;
  name: string;
  summary: string;
  eat: string;
  become: string;
  eatText: (name: string) => string;
}): AbilityDef {
  return {
    id: o.id,
    name: o.name,
    summary: o.summary,
    group: 'support',
    hooks: {
      onTurnEnd: [
        {
          stage: 0,
          apply: (c) => {
            if (typeof c.self.custom?.formTo === 'string') return; // 已经在凝结，别重复吃
            const prey = adjacentOf(c.state, c.self, o.eat);
            if (!prey) return;
            const preyName = c.state.unitTypes[prey.type]?.name ?? prey.type;
            c.api.killUnit(c.state, prey, undefined, o.eatText(preyName));
            c.self.custom = { ...(c.self.custom ?? {}), formTo: o.become };
            c.state.log.push({
              turn: c.state.turn,
              player: c.self.owner,
              text: `它吞下了${preyName}，开始凝聚——下一回合原地不动就会变成新的东西。`,
            });
          },
        },
      ],
    },
  };
}

/** 「寻躯」：骸骨吞血肉 → 凝结一回合 → 尸骸 */
const BONE_SEEK = devourFormAbility({
  id: 'bone-seek-body',
  name: '寻躯',
  summary: '回合结束若相邻有血肉，吞掉它；下一个回合原地不动，就会变成尸骸。',
  eat: FLESH,
  become: BONE_CORPSE,
  eatText: () => `血肉被骸骨吞下`,
});

/** 「复苏」：尸骸吞暗影 → 凝结一回合 → 不详 */
const BONE_REVIVE = devourFormAbility({
  id: 'bone-revive',
  name: '复苏',
  summary: '回合结束若相邻有暗影，吞掉它；下一个回合原地不动，就会变成不详。',
  eat: SHADE,
  become: BONE_UNNAMED,
  eatText: () => `暗影被尸骸吞下`,
});

/**
 * 「腾空」：这一回合攻击过就起飞；没攻击过就降落。
 *
 * 降落的判定：**地面那一格有别的单位**就落不下去，延后一回合（留在空中）。
 * 这条让它不能被近战随便贴住——打完了就飞起来，只有远程和飞行够得着。
 */
const BONE_AIRBORNE: AbilityDef = {
  id: 'bone-airborne',
  name: '腾空',
  summary: '本回合攻击过就升到空中层；没攻击过则尝试降落，落点被占则再等一回合。',
  group: 'move',
  hooks: {
    onTurnEnd: [
      {
        stage: 0,
        apply: (c) => {
          if (c.self.acted) {
            if (c.self.layer !== 'air') {
              c.self.layer = 'air';
              c.state.log.push({ turn: c.state.turn, player: c.self.owner, text: '它打了这一下，随即腾空。' });
            }
            return;
          }
          if (c.self.layer !== 'air') return;
          const blocked = c.state.units.some(
            (o) => o.id !== c.self.id && o.hp > 0 && o.x === c.self.x && o.y === c.self.y && c.api.unitLayer(c.state, o) === 'ground',
          );
          if (blocked) return; // 地面被占，继续飘着
          c.self.layer = undefined;
        },
      },
    ],
  },
};

/** 「拼装」：死亡时留下一个半血骸骨，周围再长出两滩淤血。 */
const BONE_ASSEMBLE: AbilityDef = {
  id: 'bone-assemble',
  name: '拼装',
  summary: '死亡时在原地留下一个半血的骸骨，并在周围长出两滩淤血。',
  group: 'defense',
  hooks: {
    onDeath: (c) => {
      /*
       * 死亡钩子里**尸体还占着那一格**（清场在钩子之后），所以"原地生成"必然失败。
       * 先试原地、失败就落相邻格——玩家看到的仍然是"散了架，骨头在旁边站起来"。
       */
      const bone =
        spawnAt(c.state, c.api, boardIdOf(c.victim), c.victim.owner, BONE_SKELETON, c.victim.x, c.victim.y) ??
        c.api.spawnNear(c.state, c.victim.owner, BONE_SKELETON, c.victim);
      if (bone) bone.hp = Math.max(1, Math.floor((c.state.unitTypes[BONE_SKELETON]?.maxHp ?? 70) / 2));
      for (let i = 0; i < 2; i += 1) c.api.spawnNear(c.state, c.victim.owner, BLOOD_POOL, c.victim);
      c.result.blasts += 1; // 让主流程知道"多了东西"，清场时别漏
      c.state.log.push({ turn: c.state.turn, player: c.victim.owner, text: '尸骸散了架——骨头和血又各自站了起来。' });
    },
  },
};

/** 「点化」：击杀的单位被拆成骸骨 + 淤血 + 暗影各一个。 */
const BONE_TRANSMUTE: AbilityDef = {
  id: 'bone-transmute',
  name: '点化',
  summary: '击杀单位时，在被击杀处生成一个骸骨、一滩淤血、一团暗影（放不下就落在相邻格）。',
  group: 'attack',
  hooks: {
    onKill: (c) => {
      if (c.victim.owner === c.self.owner) return;
      // 击杀的瞬间尸体还在那一格，所以先试原地、不行就落旁边
      const bone =
        spawnAt(c.state, c.api, boardIdOf(c.victim), c.self.owner, BONE_SKELETON, c.victim.x, c.victim.y) ??
        c.api.spawnNear(c.state, c.self.owner, BONE_SKELETON, c.victim);
      void bone;
      c.api.spawnNear(c.state, c.self.owner, BLOOD_POOL, c.victim);
      c.api.spawnNear(c.state, c.self.owner, SHADE, c.victim);
      c.state.log.push({ turn: c.state.turn, player: c.self.owner, text: '被"不详"碰过的东西，散成了骨、血、影。' });
    },
  },
};

/** 「解离」：不详自己倒下时也散成零件。 */
const BONE_DISSOLVE: AbilityDef = {
  id: 'bone-dissolve',
  name: '解离',
  summary: '被击杀时散成两滩淤血、一个骸骨、一团暗影。',
  group: 'defense',
  hooks: {
    onDeath: (c) => {
      for (let i = 0; i < 2; i += 1) c.api.spawnNear(c.state, c.victim.owner, BLOOD_POOL, c.victim);
      c.api.spawnNear(c.state, c.victim.owner, BONE_SKELETON, c.victim);
      c.api.spawnNear(c.state, c.victim.owner, SHADE, c.victim);
      c.result.blasts += 1;
      c.state.log.push({ turn: c.state.turn, player: c.victim.owner, text: '不详散了——它本来就不该拼在一起。' });
    },
  },
};

/* ── 三个兵 ─────────────────────────────────────────────────────── */

/** 骸骨：一具被驱动的骨架。慢、近战、会吞血肉长成尸骸。 */
const BONE_SKELETON_DEF: UnitTypeDef = {
  id: BONE_SKELETON,
  name: '骸骨',
  short: '骸',
  era: 6,
  category: 'combat',
  cost: 110,
  move: 3,
  atk: 20,
  armor: 8,
  maxHp: 70,
  range: 1,
  vision: 5,
  summonedOnly: true,
  aiAutonomy: 1,
  aiProfile: 'bone-seek-flesh',
  abilities: ['blood-clot', 'shadow-possess', 'shadow-spawn', 'bone-seek-body', 'dull-wit', 'decay-4' ],
  traits: { 'dark-turmoil:shadow': 1 },
};

/** 尸骸：拼装物。中程、溅射 1、会吞暗影长成不详、死了还掉零件。 */
const BONE_CORPSE_DEF: UnitTypeDef = {
  id: BONE_CORPSE,
  name: '尸骸',
  short: '尸',
  era: 6,
  category: 'combat',
  cost: 260,
  move: 3,
  atk: 32,
  armor: 10,
  maxHp: 150,
  range: 3,
  vision: 6,
  splash: 1,
  summonedOnly: true,
  aiAutonomy: 1,
  aiProfile: 'corpse-toward-shade',
  abilities: ['blood-clot', 'blood-infect', 'blood-siphon', 'shadow-possess', 'bone-airborne', 'bone-assemble', 'bone-revive', 'dull-wit'],
  traits: { 'dark-turmoil:shadow': 3 },
};

/** 不详：残次品。会飞、会跳、杀了东西还要现场拼出一支小队。 */
const BONE_UNNAMED_DEF: UnitTypeDef = {
  id: BONE_UNNAMED,
  name: '不详',
  short: '忌',
  era: 6,
  category: 'combat',
  cost: 420,
  move: 3,
  atk: 38,
  armor: 12,
  // 140 → 160（2026-11-18 作者指出）：它是骨系的头，血不该比尸骸（150）还少
  maxHp: 160,
  range: 3,
  vision: 7,
  burst: 2,
  splash: 1,
  /*
   * 不写 `flight: true`：那条在引擎里等价于"**一直在空中层**"，
   * 而"不详"要的是"平时在地上、打完才飞起来"——那是「腾空」自己把
   * `unit.layer` 改成 'air' 的事。写了 flight 它就永远是空中单位，
   * 近战根本够不着（实测表现为"目标超出射程"）。
   */
  summonedOnly: true,
  aiAutonomy: 1,
  aiProfile: 'unnamed-toward-emperor',
  abilities: ['shadow-spawn', 'blood-infect', 'blood-siphon', 'bone-airborne', 'bone-transmute', 'bone-dissolve', 'dull-wit'],
  skills: [SHADOW_STEP_SKILL],
  traits: { 'dark-turmoil:shadow': 5 },
};

/* ══════════════════════════════════════════════════════════════════
 * 八、三个不成系的（2026-11-18）
 *
 * 黑蝗、黑茧、诡异：它们不属于影/血/骨任何一支，但都是同一个源头漏出来的东西。
 * 三者之间有一条链：**黑蝗聚成团 → 结茧 → 升华成影主或血核**。
 * 也就是说这三只是"给另外三支供料"的。
 * ══════════════════════════════════════════════════════════════════ */

export const BLACK_LOCUST = 'black-locust';
export const BLACK_COCOON = 'black-cocoon';
export const UNNAMABLE = 'unnamable';

/** 一个单位周围（8 邻域）有几只黑蝗 */
function locustsAround(state: GameState, x: number, y: number): number {
  let n = 0;
  for (let dy = -1; dy <= 1; dy += 1) {
    for (let dx = -1; dx <= 1; dx += 1) {
      if (dx === 0 && dy === 0) continue;
      if (state.units.some((o) => o.hp > 0 && o.type === BLACK_LOCUST && o.x === x + dx && o.y === y + dy)) n += 1;
    }
  }
  return n;
}

/**
 * 「繁殖」：相邻的某一格满足条件，就在那一格生出一只黑蝗。
 *
 * 条件（作者原话）：那一格的 8 邻域里黑蝗正好 2 只、它的相邻格**全在暗影里**、
 * 且没有别的飞行单位占着。
 *
 * 为什么这么苛刻：黑蝗自己的暗影半径是 0（只有脚下），所以一条"全在暗影里"的
 * 相邻带意味着**必须是它们自己叠出来的影子**——它只能在同类聚成的黑团里繁殖，
 * 铺到亮处就断了。
 */
const LOCUST_BREED: AbilityDef = {
  id: 'locust-breed',
  name: '繁殖',
  summary: '回合结束时，若相邻某格的周围恰有 2 只黑蝗、且那一带全在暗影里，就在那里再生一只。',
  group: 'support',
  hooks: {
    onTurnEnd: [
      {
        stage: 0,
        apply: (c) => {
          const { state, self, api } = c;
          for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]] as const) {
            const x = self.x + dx;
            const y = self.y + dy;
            if (x < 0 || y < 0 || x >= earthW(state) || y >= earthH(state)) continue;
            if (locustsAround(state, x, y) !== 2) continue;
            // 那一格的周围必须全在暗影里
            let allShadow = true;
            for (let oy = -1; oy <= 1 && allShadow; oy += 1) {
              for (let ox = -1; ox <= 1; ox += 1) {
                if (ox === 0 && oy === 0) continue;
                const nx = x + ox;
                const ny = y + oy;
                if (nx < 0 || ny < 0 || nx >= earthW(state) || ny >= earthH(state)) continue;
                if (!inShadowCell(state, nx, ny, self.board)) {
                  allShadow = false;
                  break;
                }
              }
            }
            if (!allShadow) continue;
            // 那一格不能有别的（飞行）单位
            if (state.units.some((o) => o.hp > 0 && o.x === x && o.y === y)) continue;
            if (!api.canStandAt(state, boardIdOf(self), x, y, BLACK_LOCUST)) continue;
            api.spawn(state, self.owner, BLACK_LOCUST, x, y);
            state.log.push({ turn: state.turn, player: self.owner, text: '黑暗里又爬出一只黑蝗。' });
            return; // 一回合最多一只
          }
        },
      },
    ],
  },
};

/**
 * 「结茧」：四周都是同类、脚下又是空地，就吞掉它们结成黑茧。
 *
 * "脚下是空地"这条是给玩家的破绽：它飞着，只要底下站着人就没法落地结茧。
 */
const LOCUST_COCOON: AbilityDef = {
  id: 'locust-cocoon',
  name: '结茧',
  summary: '回合结束时，若四周都是黑蝗且脚下没有地面单位，吞掉四周的黑蝗，自己结成黑茧。',
  group: 'support',
  hooks: {
    onTurnEnd: [
      {
        stage: 0,
        apply: (c) => {
          const { state, self } = c;
          const around = [[1, 0], [-1, 0], [0, 1], [0, -1]] as const;
          let eaten: Unit[] = [];
          let allLocust = true;
          for (const [dx, dy] of around) {
            const x = self.x + dx;
            const y = self.y + dy;
            if (x < 0 || y < 0 || x >= earthW(state) || y >= earthH(state)) continue; // 地图外不算
            const other = state.units.find((o) => o.hp > 0 && o.x === x && o.y === y && o.type === BLACK_LOCUST);
            if (!other) {
              allLocust = false;
              break;
            }
            eaten.push(other);
          }
          if (!allLocust || eaten.length < 2) return; // 至少两只，不然一只也能结茧
          // 脚下必须没有地面单位
          const grounded = state.units.some(
            (o) => o.id !== self.id && o.hp > 0 && o.x === self.x && o.y === self.y && c.api.unitLayer(c.state, o) === 'ground',
          );
          if (grounded) return;
          for (const o of eaten) c.api.killUnit(state, o, undefined, '黑蝗被同类吞下');
          self.layer = undefined; // 落地成茧，不再飞
          transform(self, BLACK_COCOON, state);
          state.log.push({ turn: state.turn, player: self.owner, text: '黑蝗挤成一团，结成了黑茧。' });
        },
      },
    ],
  },
};

/**
 * 「升华」：黑茧吞掉自己，把附近的一只暗影或血肉催成它们的头。
 *
 * 和寻躯/复苏同一套节奏——目标会被冻住一个回合，再按血量比例变成新兵种。
 * 所以这里只负责"选谁、记什么"，真正的锁与变在 `freezeForming` / `completeForming`。
 */
const COCOON_ASCEND: AbilityDef = {
  id: 'cocoon-ascend',
  name: '升华',
  summary: '回合结束时，若两格内有暗影或血肉，自己消散，把它催成影主或血核（它要原地停一回合）。',
  group: 'support',
  hooks: {
    onTurnEnd: [
      {
        stage: 0,
        apply: (c) => {
          const { state, self, api } = c;
          const pick = state.units
            .filter(
              (o) =>
                o.hp > 0 &&
                o.owner === self.owner &&
                (o.type === SHADE || o.type === FLESH) &&
                Math.abs(o.x - self.x) + Math.abs(o.y - self.y) <= 2 &&
                typeof o.custom?.formTo !== 'string',
            )
            .sort(
              (a, b) => Math.abs(a.x - self.x) + Math.abs(a.y - self.y) - (Math.abs(b.x - self.x) + Math.abs(b.y - self.y)),
            )[0];
          if (!pick) return;
          const to = pick.type === SHADE ? SHADOW_LORD : BLOOD_CORE;
          pick.custom = { ...(pick.custom ?? {}), formTo: to };
          api.killUnit(state, self, undefined, '黑茧化开了');
          state.log.push({
            turn: state.turn,
            player: self.owner,
            text: `黑茧化开，把${state.unitTypes[pick.type]?.name ?? ''}整个吞了进去。`,
          });
        },
      },
    ],
  },
};

/** 「暗影呼吸」每回合回多少血 */
export const BREATH_HEAL = 6;

/**
 * 「暗影呼吸」：每回合开始回一点血。
 *
 * 它自己就在暗影里，回血是"回到自己的介质中去"——不看地形、不要求站住不动，
 * 和核心的「休整」（要求上回合没动没打）区别就在这。
 */
const SHADOW_BREATH: AbilityDef = {
  id: 'shadow-breath',
  name: '暗影呼吸',
  summary: `每回合开始回复 ${BREATH_HEAL} 点生命。`,
  group: 'support',
  hooks: {
    onTurnStart: [
      {
        stage: TURN_START.self,
        apply: (c) => {
          if (!c.healable) return;
          const max = c.api.maxHpOf(c.state, c.self);
          if (c.self.hp >= max) return;
          c.self.hp = Math.min(max, c.self.hp + BREATH_HEAL);
        },
      },
    ],
  },
};

/**
 * 「无形」：不可言说之物，**相邻也看不见**；攻击之后才现形。
 *
 * 后半条（作者 2026-11-18 定的方案）：**被它打过的目标才打得中它**。
 * 引擎没有"谁能打谁"的钩子，所以走用户给的思路——
 *
 *   1. 它打中谁，就给谁贴一层「无形凝视」（自己的回合结束才消，正好撑过那一回合）；
 *   2. 它挨打时，如果打它的人身上没有「无形凝视」，**这一下直接打空**：
 *      伤害归零、战报写"打了个空"，就像那颗棋子本来就是空的。
 *
 * 为什么不真的"把 victim 换成假单位"：换单位要新建、删除、还要处理追击/连带伤害，
 * 一次攻击里能改的东西太多；而"这一下伤害为 0"在表现上完全一样（血没掉、人还在），
 * 却只碰一个数。以后真要做"假目标"（比如诱骗走位），再单独做。
 */
const UNNAMABLE_FORM: AbilityDef = {
  id: 'unnamable-formless',
  name: '无形',
  summary: '看不见，也无法被相邻发现；出手后现形。只有被它打过的敌人才打得中它。',
  group: 'move',
  hooks: {
    hidden: (c) => !c.self.acted,
    // 打中谁，谁就"看见"它一回合
    onHit: [
      {
        stage: HIT_STAGE.status,
        apply: (c) => {
          c.target.status = { ...(c.target.status ?? {}), [FORMLESS_GAZE]: 2 };
          c.touched.push('无形凝视');
        },
      },
    ],
    /*
     * 挨打：打它的人没有「无形凝视」→ 打空。
     * 挂在最前面（attackFlat）是为了让后面的乘法/减法都作用在这个 0 上。
     */
    damage: [
      {
        stage: DAMAGE_STAGE.attackFlat,
        apply: (c) => {
          if (c.side !== 'defender') return;
          const attacker = c.foe;
          if (!attacker) return;
          if ((attacker.status?.[FORMLESS_GAZE] ?? 0) > 0) return;
          c.damage = 0;
          c.items.push({ label: '无形：这一下打空了', delta: 0 });
          c.state.log.push({
            turn: c.state.turn,
            player: attacker.owner,
            text: `${c.state.unitTypes[attacker.type]?.name ?? ''}挥了一记，什么都没碰到。`,
          });
        },
      },
    ],
  },
};

/** 「无形凝视」：被无形之物打过之后，一回合内看得见、也打得中它 */
export const FORMLESS_GAZE = 'formless-gaze';

registerStatus({
  id: FORMLESS_GAZE,
  name: '无形凝视',
  summary: '刚被"无形"之物打过，这一回合看得见它、也打得中它。',
  /*
   * `neutral`：它**帮的是受害者**（挨打之后反而看得见那个隐形的东西）。
   * 归哪一类都不对：说是 debuff 没有减益效果，说是 buff 又是被打了才有。
   * 用户 2026-12-04 定：混合体/归不进一律 `neutral`。
   */
  polarity: 'neutral',
  tier: 1,
  from: 'dark-turmoil',
  order: 800,
});

/* ── 三个兵 ─────────────────────────────────────────────────────── */

/** 黑蝗：黑暗里爬出来的蝗虫。单个几乎打不死人，成团就繁殖。 */
const BLACK_LOCUST_DEF: UnitTypeDef = {
  id: BLACK_LOCUST,
  name: '黑蝗',
  short: '蝗',
  era: 6,
  category: 'combat',
  cost: 60,
  move: 5,
  atk: 1,
  // 4 → 2、20 → 14（2026-11-19 作者：黑蝗太耐打了，它该是"一把就能捏死、但永远捏不完"）
  armor: 2,
  maxHp: 14,
  range: 1,
  vision: 4,
  burst: 3,
  // 飞着：结茧要求"脚下是空地"，所以它必须能在空中层
  flight: true,
  layer: 'air',
  summonedOnly: true,
  // 半径 0 = 只有脚下那一格算暗影领域
  aiAutonomy: 1,
  aiProfile: 'locust-swarm',
  abilities: ['blood-siphon', 'locust-breed', 'locust-cocoon', 'dull-wit'],
  traits: { 'dark-turmoil:erosion': 3, 'dark-turmoil:shadow': 0 },
};

/** 黑茧：黑暗结晶，不会动的炮台。血厚甲高，等着升华。 */
const BLACK_COCOON_DEF: UnitTypeDef = {
  id: BLACK_COCOON,
  name: '黑茧',
  short: '茧',
  era: 6,
  category: 'building',
  cost: 300,
  move: 0,
  atk: 1,
  armor: 14,
  maxHp: 200,
  range: 5,
  vision: 7,
  burst: 3,
  summonedOnly: true,
  aiAutonomy: 1,
  aiProfile: 'cocoon-nearest',
  abilities: ['blood-siphon', 'cocoon-ascend', 'dull-wit'],
  traits: { 'dark-turmoil:erosion': 8, 'dark-turmoil:shadow': 6 },
};

/** 诡异：不可言说之物。看不见、跳得远、打完就跑。 */
const UNNAMABLE_DEF: UnitTypeDef = {
  id: UNNAMABLE,
  name: '诡异',
  short: '诡',
  era: 6,
  category: 'combat',
  cost: 350,
  move: 5,
  atk: 12,
  armor: 6,
  maxHp: 60,
  range: 3,
  vision: 7,
  flight: true,
  layer: 'air',
  summonedOnly: true,
  aiAutonomy: 1,
  aiProfile: 'unnamable-stalk',
  // 2026-11-19：它自己也是"黑暗的产物"，所以自己也带「黑暗之源」
  abilities: ['unnamable-formless', 'shadow-breath', 'dull-wit', 'dark-source'],
  skills: [SHADOW_STEP_SKILL],
  traits: { 'dark-turmoil:erosion': 10, 'dark-turmoil:shadow': 6 },
};

/* ══════════════════════════════════════════════════════════════════
 * 九、仆从（2026-11-19）
 *
 * 剧情上：**诡异**是尸骸仙帝掉下来的污染物，自己会扩散；
 * **仆从**是他的追随者——听总体指挥，也有自己的脑子。
 *
 * 这个包现在只有一个占位单位「青铜卫」，作用是**把城市相关的两条词条跑通**：
 *   · 断传承：占下一座城，那座城的时代降一级；
 *   · 痴愚（挂在所有诡异身上）：不认城市，进不了废墟、占不了城。
 * ══════════════════════════════════════════════════════════════════ */

export const BRONZE_GUARD = 'bronze-guard';

/**
 * 「断传承」：占下一座废墟，那座城的时代降一级。
 *
 * 它不会"接手"一座城，只会把城用回旧样子——所以攻下越高级的地方，
 * 掉得越明显。这条挂 `onCityCaptured`：核心的易手点只有一个，
 * 这里只是"易手之后多做一件事"，不动核心判定。
 */
const BREAK_LINEAGE: AbilityDef = {
  id: 'break-lineage',
  name: '断传承',
  summary: '把一座城的耐久打到 0（它变成废墟）时，那座城的时代等级下降 1 级（最低 1 级）。',
  group: 'support',
  hooks: {
    onCityRazed: ({ state, unit, city }) => {
      if (city.era <= 1) return;
      city.era -= 1;
      state.log.push({
        turn: state.turn,
        player: unit.owner,
        text: `城墙塌下去的时候，这座城的时代也退回了 ${city.era} 级。`,
      });
    },
  },
};

/**
 * 「痴愚」：不认城市。
 *
 * 它不是"攻城弱"，而是**根本不理解城市是什么**：废墟在它眼里就是一堆石头，
 * 走进去也不会接手。所以这条只拦"入驻废墟"这一个动作，别的都不管。
 */
const DULL_WIT: AbilityDef = {
  id: 'dull-wit',
  name: '痴愚',
  summary: '不明白城市是什么：不会进驻废墟、也不会占领城市。',
  group: 'move',
  hooks: {
    canCaptureCity: () => '痴愚：它不明白一座城是什么。',
  },
};

/** 青铜卫：最基础的仆从。占位用，数值没细调。 */
const BRONZE_GUARD_DEF: UnitTypeDef = {
  id: BRONZE_GUARD,
  name: '青铜卫',
  short: '卫',
  era: 2,
  category: 'combat',
  cost: 90,
  // 高血高甲、走得慢、攻中、暗蚀中、**视野很广**（它是钉子，不是猎手）
  move: 2,
  atk: 22,
  armor: 12,
  maxHp: 140,
  range: 1,
  vision: 9,
  // 仆从听总体指挥，但有一点自主性（0.45）：诡异才是"全凭本能"
  summonedOnly: true,
  aiAutonomy: 0.45,
  aiProfile: 'bronze-guard-hold',
  abilities: ['break-lineage', 'leave-food', 'shadow-drive'],
};

/* ── 仆从的公共词条 ─────────────────────────────────────────────── */

/** 「留食」：视野内的敌方经济单位不多时，不许对经济单位下手 */
export const LEAVE_FOOD_LIMIT = 2;

/**
 * 「留食」：仙帝要吃东西。
 *
 * 所以这些仆从不赶尽杀绝——**视野内的敌方经济单位 ≤ 2 时，干脆不打经济单位**。
 * 杀掉最后几片产线等于把仙帝的粮仓烧了，那不是忠诚。
 *
 * 做在 `canAttackTarget` 上而不是 AI 偏好里：偏好只影响 AI 怎么选，
 * 玩家手动操作、或者别的单位被命令去打，都绕不过这条——这是纪律，不是口味。
 */
const LEAVE_FOOD: AbilityDef = {
  id: 'leave-food',
  name: '留食',
  summary: `视野内的敌方经济单位不多于 ${LEAVE_FOOD_LIMIT} 个时，不会攻击经济单位——那是留给仙帝的食物。`,
  group: 'attack',
  hooks: {
    canAttackTarget: ({ state, unit, target }) => {
      if (state.unitTypes[target.type]?.category !== 'economy') return null;
      const sight = state.unitTypes[unit.type]?.vision ?? 4;
      const seen = state.units.filter(
        (o) =>
          o.hp > 0 &&
          o.owner !== unit.owner &&
          state.unitTypes[o.type]?.category === 'economy' &&
          Math.abs(o.x - unit.x) + Math.abs(o.y - unit.y) <= sight,
      ).length;
      if (seen > LEAVE_FOOD_LIMIT) return null;
      return `留食：视野里只剩 ${seen} 个经济单位，这一支不肯下口。`;
    },
  },
};

/* ── 卫系：机关傀儡 ─────────────────────────────────────────────── */

export const PUPPET_WRECK = 'puppet-wreck';

/** 残躯能吸多远的暗影 */
const DRIVE_REACH = 3;

/**
 * 「暗影驱动」：倒下之后留一具**傀儡残躯**。
 *
 * 残躯不是尸体，是"没通电的机关"（见 `WRECK_REVIVE`）：三格内有暗影就吸干它、
 * 原地半血复活。所以卫系真正的杀法是**先清掉周围的暗影，再砸碎残躯**。
 */
const SHADOW_DRIVE: AbilityDef = {
  id: 'shadow-drive',
  name: '暗影驱动',
  summary: `倒下后留下傀儡残躯；残躯 ${DRIVE_REACH} 格内有暗影时，会吸干它并在原地半血复活。`,
  group: 'defense',
  hooks: {
    onDeath: (c) => {
      const wreck =
        spawnAt(c.state, c.api, boardIdOf(c.victim), c.victim.owner, PUPPET_WRECK, c.victim.x, c.victim.y) ??
        c.api.spawnNear(c.state, c.victim.owner, PUPPET_WRECK, c.victim);
      if (!wreck) return;
      // 记下"它原来是谁"——复活时按这个兵种站起来
      wreck.custom = { ...(wreck.custom ?? {}), origin: c.victim.type };
      c.state.log.push({ turn: c.state.turn, player: c.victim.owner, text: '机关散了架，剩下一具残躯。' });
    },
  },
};

/**
 * 「重生」：残躯的回合开始，吸掉三格内的暗影，原地半血站起来。
 *
 * 挂在残躯身上而不是"暗影驱动"上：驱动是"怎么死"，这条是"怎么活回来"，
 * 两者能分开挂——以后想要"不死不活"的机关，只挂前一条就行。
 */
const WRECK_REVIVE: AbilityDef = {
  id: 'wreck-revive',
  name: '重启',
  summary: `${DRIVE_REACH} 格内有暗影时，吸干它并原地半血复活成原来的机关。`,
  group: 'support',
  hooks: {
    onTurnStart: [
      {
        stage: TURN_START.summon,
        apply: (c) => {
          const { state, self, api } = c;
          const origin = self.custom?.origin;
          if (typeof origin !== 'string' || !state.unitTypes[origin]) return;
          const shade = state.units
            .filter(
              (o) =>
                o.hp > 0 &&
                o.type === SHADE &&
                Math.abs(o.x - self.x) + Math.abs(o.y - self.y) <= DRIVE_REACH,
            )
            .sort(
              (a, b) => Math.abs(a.x - self.x) + Math.abs(a.y - self.y) - (Math.abs(b.x - self.x) + Math.abs(b.y - self.y)),
            )[0];
          if (!shade) return;
          api.killUnit(state, shade, undefined, '暗影被残躯吸干');
          const at = { x: self.x, y: self.y };
          api.killUnit(state, self, undefined, '残躯重新启动');
          api.spawn(state, self.owner, origin, at.x, at.y);
          const born = state.units.find((o) => o.type === origin && o.x === at.x && o.y === at.y);
          if (born) born.hp = Math.max(1, Math.ceil((state.unitTypes[origin]?.maxHp ?? 1) / 2));
          state.log.push({ turn: state.turn, player: self.owner, text: '残躯吸进一团暗影——机关重新站了起来。' });
        },
      },
    ],
  },
};

/**
 * 「衰鸣」：被打中的敌人陷入「虚弱」。
 *
 * 不是伤害型能力——它的价值在于**让下一次交锋更好打**（移动和攻击各降 30%）。
 */
const WEAKEN_CRY: AbilityDef = {
  id: 'weaken-cry',
  name: '衰鸣',
  summary: '被它打中的敌人陷入「虚弱」：移动与攻击各降 30%，持续到对方下一个回合结束。',
  group: 'attack',
  hooks: {
    onHit: [
      {
        stage: HIT_STAGE.status,
        apply: (c) => {
          c.target.status = { ...(c.target.status ?? {}), [WEAKNESS]: 2 };
          c.touched.push('虚弱');
        },
      },
    ],
  },
};

/** 「虚弱」：移动与攻击各降 30% */
export const WEAKNESS = 'weakness';
registerStatus({
  id: WEAKNESS,
  name: '虚弱',
  summary: '移动与攻击各降 30%。',
  polarity: 'debuff',
  tier: 2,
  from: 'dark-turmoil',
  /* 同时改移动和攻击，排在减速（300）之后，免得和减速叠的时候顺序不定 */
  order: 350,
  modifyMove: (_s, _u, _val, move) => Math.max(1, Math.round(move * 0.7)),
  modifyAtk: (_s, _u, _val, atk) => Math.max(0, Math.round(atk * 0.7)),
});

/* ── 卫系三个兵 ─────────────────────────────────────────────────── */

/** 傀儡残躯：一具没通电的机关。不能动、不能打，等着暗影。 */
const WRECK_DEF: UnitTypeDef = {
  id: PUPPET_WRECK,
  name: '傀儡残躯',
  short: '残',
  era: 2,
  category: 'combat',
  cost: 0,
  move: 0,
  atk: 0,
  armor: 4,
  maxHp: 30,
  range: 0,
  vision: 3,
  summonedOnly: true,
  abilities: ['wreck-revive'],
};

/** 暗影卫：烧暗影的轻甲机关，会跳会飞。 */
export const SHADOW_GUARD = 'shadow-guard';
const SHADOW_GUARD_DEF: UnitTypeDef = {
  id: SHADOW_GUARD,
  name: '暗影卫',
  short: '影卫',
  era: 3,
  category: 'combat',
  cost: 120,
  move: 4,
  atk: 16,
  armor: 14,
  maxHp: 70,
  range: 3,
  vision: 6,
  burst: 2,
  flight: true,
  layer: 'air',
  summonedOnly: true,
  aiAutonomy: 0.45,
  aiProfile: 'shadow-guard-raid',
  abilities: ['break-lineage', 'leave-food', 'shadow-drive'],
  skills: [SHADOW_STEP_SKILL],
  traits: { 'dark-turmoil:shadow': 4 },
};

/** 号卫：射得远、打得广，还让挨打的人虚下去。 */
export const HORN_GUARD = 'horn-guard';
const HORN_GUARD_DEF: UnitTypeDef = {
  id: HORN_GUARD,
  name: '号卫',
  short: '号',
  era: 3,
  category: 'combat',
  cost: 150,
  move: 3,
  atk: 30,
  armor: 8,
  maxHp: 110,
  range: 6,
  vision: 6,
  splash: 2,
  summonedOnly: true,
  aiAutonomy: 0.45,
  aiProfile: 'horn-guard-bombard',
  abilities: ['break-lineage', 'leave-food', 'shadow-drive', 'weaken-cry'],
};

/* ══════════════════════════════════════════════════════════════════
 * 十、仆系（2026-11-19）
 *
 * 和卫系的分工：卫系是"钉在原地的机关"，仆系是"会干活的追随者"。
 * 三只各有各的活，共同点是**听指挥 + 不往人堆里扎**：
 *   敌方成群的时候往后站；但只要有人摸到仙帝（或裔系）旁边，这一条立刻作废。
 * ══════════════════════════════════════════════════════════════════ */

export const PUPPET_MASTER = 'puppet-master';
export const SOUL_HOOKER = 'soul-hooker';
export const BLOOD_MEDIC = 'blood-medic';

/** 「傀儡制造」：每隔几个自己的回合造一个 */
const CRAFT_EVERY = 3;
/** 每种傀儡最多几个 */
const CRAFT_MAX = 2;
/** 傀儡的出场顺序——作者定的 */
const CRAFT_ORDER = [BRONZE_GUARD, SHADOW_GUARD, HORN_GUARD];
/** 「勾魂」的作用半径（"较大"） */
const SOUL_RADIUS = 6;

/** 勾魂的信息深度：能力没写深度 = 0（比所有别的收容物心智动作浅） */
const SOUL_HOOK_DEPTH = 0;

/**
 * 「勾魂」这一拍想抢的单位（供心智竞争裁决用）：
 * 当前行动方、距某个勾魂使 ≤ 半径（`SOUL_RADIUS`）的单位。
 */
export function soulHookTargetsOf(state: GameState, player: PlayerId): Array<{ unitId: string; depth: number }> {
  const out: Array<{ unitId: string; depth: number }> = [];
  const hookers = state.units.filter((h) => h.hp > 0 && apiHasSoulHook(state, h));
  if (hookers.length === 0) return out;
  for (const u of state.units) {
    if (u.owner !== player || u.hp <= 0) continue;
    for (const h of hookers) {
      if (h.id === u.id) continue;
      if (Math.abs(h.x - u.x) + Math.abs(h.y - u.y) <= SOUL_RADIUS) { out.push({ unitId: u.id, depth: SOUL_HOOK_DEPTH }); break; }
    }
  }
  return out;
}
/** 「增生光环」的作用半径 */
const AURA_RADIUS = 3;
/** 一次最多治疗多少（"有数值上限"） */
const AURA_CAP = 12;
/** 影蚀之血超过最大生命的这个比例就死 */
const CORRUPT_RATIO = 0.3;

/** 是不是"该护着的人"：仙帝本人，或者裔系（查能力，不再按 id 前缀） */
const isWard = (state: GameState, u: Unit): boolean =>
  hasAbility(state.unitTypes[u.type], 'corpse-emperor') || hasAbility(state.unitTypes[u.type], 'heir-kin');

/**
 * 血医"看得见的潜力半径"：光环之外再多几格。
 *
 * 光环自己只罩 3 格，但 AI 挑落点时得看得更远——否则它会走到
 * "半径里全空、敌人还在 5 格外"的位置就停下，永远够不着。
 */
const AURA_REACH = 4;

/**
 * 「傀儡制造」：每 3 个自己的回合，按 青铜卫 → 暗影卫 → 号卫 的顺序造一个。
 *
 * 每种最多 2 个；某一种满了就跳过它看下一种；全都满就不造。
 * 记忆点在 `custom` 上（下一个该造谁 + 还有几回合），所以它不需要额外状态。
 */
const PUPPET_CRAFT: AbilityDef = {
  id: 'puppet-craft',
  name: '傀儡制造',
  summary: `每 ${CRAFT_EVERY} 个自己的回合造一个傀儡（青铜卫 → 暗影卫 → 号卫，每种最多 ${CRAFT_MAX} 个）。`,
  group: 'support',
  hooks: {
    onTurnStart: [
      {
        stage: TURN_START.summon,
        apply: (c) => {
          const { state, self, api } = c;
          const left = Number(self.custom?.craftIn ?? CRAFT_EVERY) - 1;
          if (left > 0) {
            self.custom = { ...(self.custom ?? {}), craftIn: left };
            return;
          }
          const start = Number(self.custom?.craftNext ?? 0);
          for (let i = 0; i < CRAFT_ORDER.length; i += 1) {
            const idx = (start + i) % CRAFT_ORDER.length;
            const type = CRAFT_ORDER[idx]!;
            const alive = state.units.filter((u) => u.owner === self.owner && u.hp > 0 && u.type === type).length;
            if (alive >= CRAFT_MAX) continue;
            const spot = freeNear(state, self, type, api);
            if (!spot) break;
            api.spawn(state, self.owner, type, spot.x, spot.y);
            self.custom = {
              ...(self.custom ?? {}),
              craftNext: (idx + 1) % CRAFT_ORDER.length,
              craftIn: CRAFT_EVERY,
            };
            state.log.push({
              turn: state.turn,
              player: self.owner,
              text: `傀儡师拼出一具${state.unitTypes[type]?.name ?? '傀儡'}。`,
            });
            return;
          }
          // 全满了：过一回合再试（别把计数器归零，否则要等很久）
          self.custom = { ...(self.custom ?? {}), craftIn: 1 };
        },
      },
    ],
  },
};

/**
 * 「暗影潜行」：**只在暗影领域里**藏得住。
 *
 * 出了黑雾就现形；出手也现形。相邻会被发现是引擎的通用规矩（`isHiddenFrom`
 * 里"贴脸就能看见"那一段），不用在这里再写一遍。
 */
const SHADOW_STALK: AbilityDef = {
  id: 'shadow-stalk',
  name: '暗影潜行',
  summary: '在暗影领域内藏形：只有在出手之后、或者被贴到相邻时才会暴露。',
  group: 'move',
  hooks: {
    hidden: (c) => !c.self.acted && inShadowCell(c.state, c.self.x, c.self.y, c.self.board),
  },
};

/**
 * 「勾魂」：
 *   · 方向相反：恐惧光环把人**推离**海鳗，勾魂把人**拉向**暗影最深处（勾魂使的暗影领域）；
 *   · 时机同理：**被拉的单位在自己的回合开始时被拉**（不再挂在回合末）；
 *   · 方式同恐惧光环：走 **`applyAction(MOVE)` 的完整流程**（踩雷/反应射击/进废墟/onUnitStep…）；
 *     先过心灵坚壁，空间抗性不挡；不影响攻击和反击（`acted` 不置，`moved` 变真）。
 *
 * 旧口径（回合末、瞬移、只拉「没动过」的单位）已删。
 */
const SOUL_HOOK: AbilityDef = {
  id: 'soul-hook',
  name: '勾魂',
  summary: `${SOUL_RADIUS} 格内，任何单位在它自己的回合开始时会被拉向暗影最深处。`,
  group: 'support',
  /*
   * 效果作用于「在光环内的任何单位」，不是挂这条能力的本体自己：
   * 2026-12-22 起挂在扩展级 `onTurnStart`（`pullOne`，见 DARK_TURMOIL.hooks：
   * 行动方自己的每个单位、在它回合开始时各施一次）。这里只做词条声明。
   */
};

/**
 * 勾魂的「拉」：对**一个单位**施展——若它在勾魂使 `SOUL_RADIUS` 内，就往暗影最深处
 * 走 `applyAction(MOVE)`。2026-12-22 起挂在「这个单位自己的回合开始」（`SOUL_HOOK` 的
 * `onTurnStart`）；每个单位只施一次，所以下面的循环循环里的 `player` 参数现在只是兼容。
 */
function pullOne(state: GameState, u: Unit, _unused?: number): boolean {
  if (u.hp <= 0) return false;
  /* 心智竞争裁决：被多股心智动作抢时，深度最大的生效（平手都照常）。
   * 勾魂能力没写深度 = 0 → 只要有更深的（恐惧 45 / 面具吸引 35）在同一拍抢它，就不动它。 */
  if (!mindPullAllowedFor(state, u.owner, u, SOUL_HOOK_DEPTH)) return false;
  const hookers = state.units.filter((h) => h.hp > 0 && h.id !== u.id && apiHasSoulHook(state, h));
  if (hookers.length === 0) return false;
  const near = hookers.filter((h) => Math.abs(h.x - u.x) + Math.abs(h.y - u.y) <= SOUL_RADIUS);
  if (near.length === 0) return false;
  const deep = deepestShadow(state, u);
  if (!deep || (deep.x === u.x && deep.y === u.y)) return false;
  const hooker = near[0]!;
  /*
   * 心智扭曲：**走 applyAction(MOVE) 的完整流程**（踩雷/反应射击/进废墟/
   * onUnitStep/地形钩子/moved…）——「一次动作，只是源头和执行者不同」。
   * 心灵坚壁由 `applyMindActionFor` 先问；空间抗性不考（心智扭曲只由心灵坚壁挡）。
   */
  const r = applyMindActionFor(state, { type: 'MOVE', unitId: u.id, x: deep.x, y: deep.y }, {
    source: hooker,
    sourceAbility: 'soul-hook',
  });
  if (r && r.ok) {
    state.log.push({ turn: state.turn, player: u.owner, text: `${state.unitTypes[u.type]?.name ?? '它'}被什么牵着，往黑暗里走了几步。` });
    return true;
  }
  return false;
}

/** 这个单位身上有没有「勾魂」能力（查能力表与 extraAbilities；不 import registry） */
function apiHasSoulHook(state: GameState, h: Unit): boolean {
  const def = state.unitTypes[h.type];
  const all = [...(def?.abilities ?? []), ...(h.extraAbilities ?? [])];
  return all.includes('soul-hook');
}

/**
 * 「影蚀之血」的阈值判定：超过上限比例就死，化成一团血肉 + 一团暗影。
 *
 * 抽成函数是因为它有两个调用点（光环治疗后、受伤净化后不会触发，但写在一处更稳）。
 */
function corruptDeath(state: GameState, unit: Unit, api: AbilityApi): boolean {
  const max = state.unitTypes[unit.type]?.maxHp ?? 1;
  const blood = Number(unit.custom?.shadowBlood ?? 0);
  if (blood <= max * CORRUPT_RATIO) return false;
  const at = { x: unit.x, y: unit.y };
  api.killUnit(state, unit, undefined, '受污染的血积满了');
  api.spawnNear(state, unit.owner, FLESH, { ...unit, x: at.x, y: at.y } as Unit);
  api.spawnNear(state, unit.owner, SHADE, { ...unit, x: at.x, y: at.y } as Unit);
  state.log.push({ turn: state.turn, player: unit.owner, text: '影蚀之血漫了出来——那个人化成了血肉和暗影。' });
  return true;
}

/**
 * 「增生光环」：范围内不分敌我，治疗"已失去血量的一半"，但一次有上限。
 *
 * 代价是**用受污染的血在治**：治多少，就在那人身上积多少「影蚀之血」；
 * 积过最大生命的三成，人就没了（化成血肉 + 暗影）。
 * 挨打会把这份污染冲淡（见扩展的 `onUnitDamaged`），所以"先打一顿再治"是能救人的。
 */
const BLOOD_AURA: AbilityDef = {
  id: 'blood-aura',
  name: '增生光环',
  summary: `${AURA_RADIUS} 格内不分敌我治疗"已失去血量的一半"（一次最多 ${AURA_CAP} 点），并在被治疗者身上积累等量「影蚀之血」。`,
  group: 'support',
  /* 面板要印半径和治疗上限——这两个是玩家判断"站多远能被奶"的依据 */
  valueLabel: () => `${AURA_RADIUS} 格内 · 每次最多 +${AURA_CAP}`,
  hooks: {
    onTurnStart: [
      {
        stage: TURN_START.aura,
        apply: (c) => {
          const { state, self, api } = c;
          for (const u of state.units) {
            if (u.hp <= 0) continue;
            if (Math.abs(u.x - self.x) + Math.abs(u.y - self.y) > AURA_RADIUS) continue;
            const max = state.unitTypes[u.type]?.maxHp ?? 0;
            const missing = max - u.hp;
            if (missing <= 0) continue;
            const heal = Math.min(AURA_CAP, Math.floor(missing / 2));
            if (heal <= 0) continue;
            u.hp += heal;
            u.custom = { ...(u.custom ?? {}), shadowBlood: Number(u.custom?.shadowBlood ?? 0) + heal };
            if (corruptDeath(state, u, api)) continue;
          }
        },
      },
    ],
  },
};

/* ── 仆系三个兵 ─────────────────────────────────────────────────── */

/** 傀儡师：自己不弱，但活是傀儡干的。 */
const PUPPET_MASTER_DEF: UnitTypeDef = {
  id: PUPPET_MASTER,
  name: '傀儡师',
  short: '傀',
  era: 3,
  category: 'combat',
  cost: 200,
  move: 2,
  atk: 18,
  armor: 8,
  maxHp: 100,
  range: 2,
  vision: 6,
  summonedOnly: true,
  aiAutonomy: 0.35,
  aiProfile: 'puppet-craft-keeper',
  abilities: ['break-lineage', 'leave-food', 'puppet-craft'],
};

/** 勾魂使：会飞会跳，藏在黑雾里拽人。 */
const SOUL_HOOKER_DEF: UnitTypeDef = {
  id: SOUL_HOOKER,
  name: '勾魂使',
  short: '勾',
  era: 3,
  category: 'combat',
  cost: 220,
  move: 4,
  atk: 20,
  armor: 8,
  maxHp: 80,
  range: 3,
  vision: 7,
  flight: true,
  layer: 'air',
  summonedOnly: true,
  aiAutonomy: 0.35,
  aiProfile: 'soul-hooker-lurk',
  abilities: ['break-lineage', 'leave-food', 'shadow-stalk', 'soul-hook'],
  skills: [SHADOW_STEP_SKILL],
  traits: { 'dark-turmoil:shadow': 5 },
};

/** 血医：用受污染的血救人。 */
const BLOOD_MEDIC_DEF: UnitTypeDef = {
  id: BLOOD_MEDIC,
  name: '血医',
  short: '医',
  era: 3,
  category: 'combat',
  cost: 180,
  move: 3,
  atk: 10,
  armor: 6,
  maxHp: 90,
  range: 2,
  vision: 5,
  summonedOnly: true,
  aiAutonomy: 0.35,
  aiProfile: 'blood-medic-tend',
  abilities: ['break-lineage', 'leave-food', 'blood-aura'],
};

/* ── 仆系行为（2026-12-01 拆成三条）─────────────────────────────────
 *
 * 这三个兵原来共用 `servant-hang-back` 一条 profile，实测**行为完全一样**：
 * 都只是"打最近的敌人"。但它们的角色差得很远：
 *
 *   傀儡师  每 3 回合造一个傀儡（青铜卫→暗影卫→号卫）—— 它是个**兵工厂**
 *   勾魂使  6 格内没动的单位被拽向暗影深处，会飞会跳 —— 它是个**控场者**
 *   血医    3 格内不分敌我治疗 —— 它是个**奶妈**（作者确认"不分敌我"是有意的）
 *
 * 三种角色跑一份代码，改任何一个都会同时影响另外两个。所以拆开。
 *
 * ── 三条共有的纪律 ─────────────────────────────────────────────
 *
 * 都保留原来那条"不往人堆里扎"，但**有人摸到仙帝/裔系旁边时立刻作废**——
 * 那时候它们直接扑上去。所以"逼近仙帝"能解掉这个龟缩。
 */

/** 护的人被贴到几格内算"被威胁" */
const WARD_THREAT_RANGE = 3;

/** 护的人（仙帝、裔系）现在被威胁了吗 */
function wardThreatened(c: UnitAiCtx): boolean {
  const wards = c.allies.filter((a) => a.hp > 0 && isWard(c.state, a));
  return wards.some((w) => c.foes.some((f) => f.hp > 0 && dist(f, w) <= WARD_THREAT_RANGE));
}

/** 射程内最该打的敌人：**非经济**、血最少。经济兵留给仙帝 */
function preyOf(c: UnitAiCtx, range: number): Unit | undefined {
  const eco = (u: Unit): boolean => c.state.unitTypes[u.type]?.category === 'economy';
  return c.foes
    .filter((f) => f.hp > 0 && dist(f, c.unit) <= range && !eco(f))
    .sort((a, b) => a.hp - b.hp)[0];
}

/** 离"最挤的一团敌人"太近就往后退（不往人堆里扎） */
function backOffIfCrowded(c: UnitAiCtx): Action | null {
  let worst: { x: number; y: number; n: number } | null = null;
  for (const f of c.foes) {
    if (f.hp <= 0) continue;
    const n = c.foes.filter((o) => o.hp > 0 && dist(o, f) <= 2).length;
    if (!worst || n > worst.n) worst = { x: f.x, y: f.y, n };
  }
  if (!worst || worst.n < 3 || dist(c.unit, worst) > 3) return null;
  const tiles = steps(c, Math.max(1, c.def.move)).filter((p) => p.d > 0);
  let best: { x: number; y: number } | null = null;
  let bestD = dist(c.unit, worst);
  for (const p of tiles) {
    if (dist(p, worst) > bestD) {
      bestD = dist(p, worst);
      best = p;
    }
  }
  return best ? { type: 'MOVE', unitId: c.unit.id, x: best.x, y: best.y } : null;
}

/**
 * 傀儡师：**兵工厂**。躲在后方别死，造出来的傀儡替它打。
 *
 * 它的全部价值在 `puppet-craft`（每 3 回合造一个傀儡，回合开始自动跑）。
 * 所以 AI 这边只做两件事：**别死**（躲人堆）、**别被人贴**。
 * 打人只是顺手——它 `atk 18` 射程 2，本来也不是主力。
 */
const PUPPET_MASTER_AI: UnitAiProfile = {
  id: 'puppet-craft-keeper',
  handler: (c: UnitAiCtx): UnitAiResult => {
    const { unit } = c;
    const acts: Action[] = [];
    const threatened = wardThreatened(c);

    /* 护的人被贴：放弃龟缩，先打 */
    const prey = preyOf(c, c.def.range ?? 2);
    if (prey) acts.push({ type: 'ATTACK', unitId: unit.id, targetId: prey.id });

    /*
     * 没在护主的时候**优先躲人堆**。
     *
     * 注意顺序：这里是 `if (!threatened)` 才躲，而且躲的动作用
     * `unshift` 放到攻击前面——它是兵工厂，保命比输出重要。
     */
    if (!threatened) {
      const back = backOffIfCrowded(c);
      if (back) acts.unshift(back);
    }

    return {
      claim: {
        actions: acts,
        reason: threatened ? '护主：先打' : backOf(acts) ? '躲人堆，保住兵工厂' : '待在后排造傀儡',
      },
    };
  },
};

/** 这一串动作里第一个是不是走位（只给 reason 用） */
function backOf(acts: Action[]): boolean {
  return acts.length > 0 && acts[0]!.type === 'MOVE';
}

/**
 * 勾魂使：**控场者**。藏在暗影里，把附近的单位往黑雾深处拽。
 *
 * 它的 `soul-hook` 在每个单位**自己回合开始时**结算。
 * 所以 AI 这边要做的不是"拉人"，而是**让自己待在敌人附近、同时活着**：
 *
 *   · 射程 3、`move 4`、飞行、带暗影跳跃 —— 是一套**机动骚扰**的底子；
 *   · 它有「暗影潜行」（在暗影里、没出手就隐形），所以**待在暗影里**最划算；
 *   · 打不打得中不重要，重要的是"站在 6 格内、并且没被打死"。
 *
 * 所以它的走位偏好是：**离最近的敌人尽量近（在 6 格内），但站在暗影格里**。
 */
const SOUL_HOOKER_AI: UnitAiProfile = {
  id: 'soul-hooker-lurk',
  handler: (c: UnitAiCtx): UnitAiResult => {
    const { unit } = c;
    const acts: Action[] = [];
    const threatened = wardThreatened(c);

    /*
     * 走位：**站在暗影里，且离敌人不超过勾魂半径**。
     *
     * 放在攻击**前面**：引擎的规矩是"动过就不能再动、打过就不能再走"，
     * 但"先走再打"是合法的。勾魂使的输出本来就不重要（`atk 20` 也不是主力），
     * 站到能隐身的暗影格里活着、让 `soul-hook` 一直生效，比多打一下值钱得多。
     *
     * 打分为三块：
     *   · 在暗影里 +6（能隐身，玩家看不见它，勾魂才拉得动）
     *   · 离最近敌人越近越好，但**够 6 格就够了**（再近没意义，还容易挨打）
     *   · 别往人堆里扎（`backOffIfCrowded` 那套用不上，这里用团退分）
     */
    const tiles = steps(c, Math.max(1, c.def.move)).filter((p) => p.d > 0);
    let best: { x: number; y: number } | null = null;
    let bestScore = -Infinity;
    for (const p of tiles) {
      const inShadow = inShadowCell(c.state, p.x, p.y, unit.board) ? 6 : 0;
      const nearFoe = Math.min(nearestFoe(c, p), SOUL_RADIUS);
      const crowd = c.foes.filter((f) => f.hp > 0 && dist(f, p) <= 1).length;
      /* 在勾魂半径内是好事（越近越好，封顶 SOUL_RADIUS），扎堆扣分 */
      const reach = SOUL_RADIUS - nearFoe;
      const score = inShadow + reach * 0.6 - crowd * 1.5;
      if (score > bestScore) {
        bestScore = score;
        best = p;
      }
    }
    if (best) acts.push({ type: 'MOVE', unitId: unit.id, x: best.x, y: best.y });

    /* 站好位之后才打 */
    const prey = preyOf(c, c.def.range ?? 3);
    if (prey) acts.push({ type: 'ATTACK', unitId: unit.id, targetId: prey.id });

    return {
      claim: {
        actions: acts,
        reason: threatened ? '护主：站位并打' : '潜进暗影，等勾魂',
      },
    };
  },
};

/**
 * 血医：**双向的血**。对自己人是续航，对敌人是收割（作者 2026-12-01 定）。
 *
 * ── 它的光环到底在干什么 ──────────────────────────────────────
 *
 * 「增生光环」治 3 格内**所有**单位"已失去血量的一半"（一次最多 12），
 * 同时在被治的人身上积等量「影蚀之血」。积到**最大生命的 30%**，
 * 那个人就化成血肉 + 暗影。
 *
 * 所以它不是奶妈，也不是处决者，**是两头都赚的一台机器**：
 *
 * | 对象 | 收益 |
 * |---|---|
 * | **自己人** | 治疗 = 续航；就算治死了，也会变成血肉（骨系/血系的养料）继续输出 |
 * | **敌人** | 治疗 = 慢慢处决，治得越快死得越快 |
 *
 * ── 那 AI 该怎么站 ────────────────────────────────────────────
 *
 * 既然两头都赚，目标就是**站在"收益最大"的位置**：把光环范围内
 * 所有单位的"毒收益"加起来，挑总和最高的那一格。
 *
 * 权重这样定（理由逐条写在 `toxinOf` 里）：
 *   · **敌人**：失血越多、越容易治死，价值越高 —— 满血敌人治不动（`missing` 为 0）
 *   · **自己人**：只有当"治疗救得活"时才是净收益；快被毒死的自己人是负收益
 *
 * ── 原来错在哪（2026-12-01 之前）──────────────────────────────
 *
 * 只写了"往自己人伤兵身边靠"，**只算了续航那一半**，
 * 结果就是：它一边毒自己的兵、一边指望治好他们。
 * 而按机制，一个失血 40 的兵被治 4 次就积满 30% 死了 ——
 * 那时候的 AI 实际上是在**主动处决自己人**。
 */
const BLOOD_MEDIC_AI: UnitAiProfile = {
  id: 'blood-medic-tend',
  handler: (c: UnitAiCtx): UnitAiResult => {
    const { unit } = c;

    /** 这个人会被毒死吗（已经积了多少 + 还能治多少） */
    const toxinOf = (u: Unit): number => {
      const max = c.state.unitTypes[u.type]?.maxHp ?? 1;
      const missing = Math.max(0, max - u.hp);
      if (missing <= 0) return 0; // 满血治不了，也就毒不了
      const heal = Math.min(AURA_CAP, Math.floor(missing / 2));
      if (heal <= 0) return 0;
      const already = Number(u.custom?.shadowBlood ?? 0);
      const willDie = already + heal > max * CORRUPT_RATIO;

      if (u.owner !== unit.owner) {
        /*
         * 敌人：**治死是纯赚**，治不死也是在削弱续航。
         * 打分为"这次治多少"——失血多的一次治得多、离致死也更近。
         */
        return willDie ? heal * 2.5 : heal;
      }
      /*
       * 自己人：治疗 = 续航收益，但**治死就是纯亏**。
       * 所以快被毒死的人要记负分，让 AI 主动避开这种位置。
       */
      return willDie ? -heal * 3 : heal * 0.6;
    };

    /**
     * 站在这一格的价值 = **已罩住的收益 + 够得着的潜力**。
     *
     * ── 为什么必须算"还够不着"的那部分 ────────────────────────
     *
     * 第一版只算了"已经落在半径内"的单位，结果很傻：
     * 它走到 3 格内的第一个空位就停了（那时半径里全是空地，收益 0），
     * 而敌人还在 5 格之外——**光环永远够不着，站着白等**。
     *
     * 所以半径外的目标也要给分，按距离衰减（`AURA_REACH` 格内才开始有分）。
     * 这样它会一路朝敌人密集的方向挪，挪到能罩住为止。
     */
    const valueOf = (p: { x: number; y: number }): number => {
      let sum = 0;
      for (const u of c.state.units) {
        if (u.hp <= 0) continue;
        const d = Math.abs(u.x - p.x) + Math.abs(u.y - p.y);
        const own = toxinOf(u);
        if (own === 0) continue;
        if (d <= AURA_RADIUS) {
          sum += own;
        } else if (d <= AURA_RADIUS + AURA_REACH && own > 0) {
          /* 够不着但是好目标：按距离给潜势分（越近越多），只对"正收益"生效 */
          sum += (own * (AURA_RADIUS + AURA_REACH + 1 - d)) / (AURA_REACH + 1) * 0.5;
        }
      }
      return sum;
    };

    const acts: Action[] = [];

    /* ① 走位：找收益最大的位置（明显更好才挪，+1 防抖） */
    const here = valueOf(unit);
    let best: { x: number; y: number } | null = null;
    let bestValue = here;
    for (const p of steps(c, Math.max(1, c.def.move)).filter((q) => q.d > 0)) {
      const v = valueOf(p);
      if (v > bestValue + 1) {
        bestValue = v;
        best = p;
      }
    }
    if (best) acts.push({ type: 'MOVE', unitId: unit.id, x: best.x, y: best.y });

    /* ② 打人：顺手的事，排在看位后面（它的价值在光环，不在 atk 10） */
    const prey = preyOf(c, c.def.range ?? 2);
    if (prey) acts.push({ type: 'ATTACK', unitId: unit.id, targetId: prey.id });

    return {
      claim: {
        actions: acts,
        reason: best ? `换位：光环收益 ${Math.round(here)} → ${Math.round(bestValue)}` : '位置已是最优',
      },
    };
  },
};

/* ══════════════════════════════════════════════════════════════════
 * 十一、裔系（2026-11-19）
 *
 * 仙帝的直系血脉：眷属 → 后裔 → 子嗣，一层比一层强，也一层比一层"认家"。
 * 共同点：**看到弱小的城就撤**——它们不是来抢地盘的，是来巡视的。
 * ══════════════════════════════════════════════════════════════════ */

export const KINDRED = 'kindred';
export const DESCENDANT = 'descendant';
export const OFFSPRING = 'offspring';

/** 撤离期多长（自己的回合数） */
const WITHDRAW_TURNS = 10;
/** 看到时代 ≤ 这个数的敌城就撤 */
const WITHDRAW_ERA = 3;

/**
 * 眷属「归附」时认的名单：**只有仆系那三种**。
 *
 * 2026-11-19 作者纠正：原来我把卫系三只也算进来了，于是"场上仆从越多等得越久"
 * 会被卫系虚高的数字拖长，而且它会变成青铜卫那种机关——那不是"归附"，是"降级"。
 * 眷属是仆系的候补，只补仆系。
 */
const COURT_TYPES = [PUPPET_MASTER, SOUL_HOOKER, BLOOD_MEDIC];

/**
 * 「避城」：看到弱的城就撤，撤十回合再回来。
 *
 * 为什么这么设计（作者）：裔系不是来抢地盘的，是来**巡视**的。
 * 一座城退到 3 代以下，说明这里已经没什么可收的了——它们会退回沉眠地附近，
 * 或者干脆沉进暗影里等着。十回合后照旧出来走一圈。
 *
 * 这条也给了玩家一个反向的活路：**把城打残、让它掉级，能换来十回合的安宁**。
 */
const HEIR_WITHDRAW: AbilityDef = {
  id: 'heir-withdraw',
  name: '避城',
  summary: `看到时代 ≤ ${WITHDRAW_ERA} 的敌方城市就撤离 ${WITHDRAW_TURNS} 个回合，退回沉眠地附近或暗影深处。`,
  group: 'move',
  hooks: {
    onTurnStart: [
      {
        stage: TURN_START.self,
        apply: (c) => {
          const { state, self } = c;
          // 2026-12-18 第 8 节（C7）：撤离期按「自己的回合数」（seatTurn[owner]）算，
          // 不再用行动序号 state.turn——3 人局下「10 回合」会变成 3.3 轮。
          const myTurn = state.seatTurn?.[self.owner] ?? 0;
          const until = Number(self.custom?.retreatUntil ?? 0);
          if (until > myTurn) return; // 还在撤
          if (until > 0) self.custom = { ...(self.custom ?? {}), retreatUntil: 0 };
          const sight = state.unitTypes[self.type]?.vision ?? 5;
          const weak = state.cities.find(
            (city) =>
              !city.ruined &&
              city.owner !== self.owner &&
              city.era <= WITHDRAW_ERA &&
              Math.abs(city.x - self.x) + Math.abs(city.y - self.y) <= sight,
          );
          if (!weak) return;
          self.custom = { ...(self.custom ?? {}), retreatUntil: myTurn + WITHDRAW_TURNS };
          state.log.push({
            turn: state.turn,
            player: self.owner,
            text: `那一族的天塌了。${state.unitTypes[self.type]?.name ?? '它'}不再往这边来。`,
          });
        },
      },
    ],
  },
};

/** 「不据城」：裔系不占人类的废墟——它们不屑，也不愿意。 */
const SCORN_CITY: AbilityDef = {
  id: 'scorn-city',
  name: '不据城',
  summary: '不屑于占据人类的城市废墟：不会进驻废墟、也不会占领城市。',
  group: 'move',
  hooks: { canCaptureCity: () => '不据城：裔系不屑于占据一堆石头。' },
};

/**
 * 「归附」：眷属在场上待够了，就**变成一名仆从**。
 *
 * 待多久看"家里有多少仆从"：**仆从越多，越慢**（2 + 仆从数）。一个都没有时 2 回合就变——
 * 那时候它得赶紧去补个缺。变谁看"哪种最少"，所以它会自动补齐短板。
 */
const KINDRED_CONVERT: AbilityDef = {
  id: 'kindred-convert',
  name: '归附',
  summary: '在场上待满指定回合后转化为仆系单位（场上仆系越多耗时越长，优先补足数量最少的种类）。',
  group: 'support',
  hooks: {
    onTurnStart: [
      {
        stage: TURN_START.summon,
        apply: (c) => {
          const { state, self } = c;
          const servants = state.units.filter((u) => u.owner === self.owner && u.hp > 0 && COURT_TYPES.includes(u.type));
          const need = 2 + servants.length;
          const waited = Number(self.custom?.waited ?? 0) + 1;
          if (waited < need) {
            self.custom = { ...(self.custom ?? {}), waited };
            return;
          }
          // 挑场上最少的那种仆从；一样多就按名单顺序
          let pick = COURT_TYPES[0]!;
          let fewest = Infinity;
          for (const t of COURT_TYPES) {
            const n = servants.filter((u) => u.type === t).length;
            if (n < fewest) {
              fewest = n;
              pick = t;
            }
          }
          transform(self, pick, state);
          self.custom = { ...(self.custom ?? {}), waited: 0 };
          state.log.push({
            turn: state.turn,
            player: self.owner,
            text: `${state.unitTypes[pick]?.name ?? '仆从'}的队伍里多了一个人——它原来是个眷属。`,
          });
        },
      },
    ],
  },
};

/**
 * 「衍嗣」/「传裔」/「黑暗之源」共用的召唤：每 N 个自己的回合召一个，封顶 M。
 *
 * `key` 是计时器存在 `custom` 里的字段名。**必须能分开**：同一个兵身上挂两条召唤时
 * （仙帝既有「黑暗之源」又有「衍脉」），共用一个键会让两条互相偷计时器。
 */
function heirSummon(o: {
  id: string;
  name: string;
  summary: string;
  every: number;
  type: string;
  max: number;
  key?: string;
}): AbilityDef {
  const key = o.key ?? 'spawnIn';
  return {
    id: o.id,
    name: o.name,
    summary: o.summary,
    group: 'support',
    hooks: {
      onTurnStart: [
        {
          stage: TURN_START.summon,
          apply: (c) => {
            const { state, self, api } = c;
            const alive = state.units.filter((u) => u.owner === self.owner && u.hp > 0 && u.type === o.type).length;
            if (alive >= o.max) return;
            const left = Number(self.custom?.[key] ?? o.every) - 1;
            if (left > 0) {
              self.custom = { ...(self.custom ?? {}), [key]: left };
              return;
            }
            const spot = freeNear(state, self, o.type, api);
            if (!spot) {
              self.custom = { ...(self.custom ?? {}), [key]: 1 };
              return;
            }
            api.spawn(state, self.owner, o.type, spot.x, spot.y);
            self.custom = { ...(self.custom ?? {}), [key]: o.every };
          },
        },
      ],
    },
  };
}

/* ── 裔系三个兵 ─────────────────────────────────────────────────── */

/** 眷属：比后裔弱一层，和仆系基础数值相当。 */
const KINDRED_DEF: UnitTypeDef = {
  id: KINDRED,
  name: '眷属',
  short: '眷',
  era: 4,
  category: 'combat',
  cost: 120,
  move: 3,
  atk: 18,
  armor: 8,
  maxHp: 100,
  range: 2,
  vision: 6,
  summonedOnly: true,
  aiAutonomy: 0.25,
  aiProfile: 'heir-order',
  abilities: ['break-lineage', 'leave-food', 'heir-withdraw', 'scorn-city', 'kindred-convert', 'heir-kin'],
  skills: [SHADOW_STEP_SKILL],
  traits: { 'dark-turmoil:shadow': 1 },
};

/** 后裔：比子嗣弱一层，会生出眷属。 */
const DESCENDANT_DEF: UnitTypeDef = {
  id: DESCENDANT,
  name: '后裔',
  short: '裔',
  era: 4,
  category: 'combat',
  cost: 200,
  move: 3,
  atk: 26,
  armor: 10,
  maxHp: 130,
  range: 3,
  vision: 7,
  summonedOnly: true,
  aiAutonomy: 0.25,
  aiProfile: 'heir-order',
  abilities: [
    'break-lineage',
    'leave-food',
    'heir-withdraw',
    'scorn-city',
    'heir-summon-descendant',
    'heir-kin',
  ],
  skills: [SHADOW_STEP_SKILL],
  traits: { 'dark-turmoil:shadow': 1 },
};

/** 子嗣：全方位的强，会飞，会生后裔。 */
const OFFSPRING_DEF: UnitTypeDef = {
  id: OFFSPRING,
  name: '子嗣',
  short: '嗣',
  era: 4,
  category: 'combat',
  cost: 320,
  move: 3,
  atk: 40,
  armor: 14,
  maxHp: 180,
  range: 4,
  vision: 8,
  flight: true,
  layer: 'air',
  summonedOnly: true,
  aiAutonomy: 0.25,
  aiProfile: 'heir-order',
  abilities: [
    'break-lineage',
    'leave-food',
    'heir-withdraw',
    'scorn-city',
    'heir-summon-offspring',
    'heir-kin',
  ],
  skills: [SHADOW_STEP_SKILL],
  traits: { 'dark-turmoil:erosion': 20, 'dark-turmoil:shadow': 1 },
};

/** 「传裔」：后裔每 3 回合生一个眷属（上限 2） */
const DESCEND_KINDLE = heirSummon({
  id: 'heir-summon-descendant',
  name: '传裔',
  summary: '每 3 个自己的回合生出一个眷属（上限 2 个）。',
  every: 3,
  type: KINDRED,
  max: 2,
});

/**
 * 「黑暗之源」：每 3 回合爬出**一只黑蝗 + 一个诡异**（每种上限 3）。
 *
 * 2026-11-19 改：原来只出黑蝗，而且"诡异"（`unnamable`）在场上根本没有来源——
 * 那只怪是玩家只能从关卡里遇到的孤儿。现在它是这条词条的产物之一：
 * **黑暗在哪儿都能长出这两样东西**，仙帝、骨灰罐、以及诡异自己都带着它。
 *
 * 两种单位各自封顶（按**这一方场上**该类活着的数量算），所以一个源头最多养出
 * 3 只黑蝗 + 3 个诡异；三个源头共享这几个名额，不会叠加到 9 只。
 */
const DARK_SOURCE: AbilityDef = {
  id: 'dark-source',
  name: '黑暗之源',
  summary: '每 3 个自己的回合爬出一只黑蝗和一个诡异（每种上限 3）。',
  group: 'support',
  hooks: {
    onTurnStart: [
      {
        stage: TURN_START.summon,
        apply: (c) => {
          const { state, self, api } = c;
          const left = Number(self.custom?.locustIn ?? 3) - 1;
          if (left > 0) {
            self.custom = { ...(self.custom ?? {}), locustIn: left };
            return;
          }
          let born = 0;
          for (const [type, max] of [
            [BLACK_LOCUST, 3],
            [UNNAMABLE, 3],
          ] as const) {
            const alive = state.units.filter((u) => u.owner === self.owner && u.hp > 0 && u.type === type).length;
            if (alive >= max) continue;
            const spot = freeNear(state, self, type, api);
            if (!spot) continue;
            api.spawn(state, self.owner, type, spot.x, spot.y);
            born += 1;
          }
          if (born > 0) {
            self.custom = { ...(self.custom ?? {}), locustIn: 3 };
            state.log.push({ turn: state.turn, player: self.owner, text: '黑暗里又爬出了东西。' });
          } else {
            // 两边都满了（或者没地方站）：过一回合再看
            self.custom = { ...(self.custom ?? {}), locustIn: 1 };
          }
        },
      },
    ],
  },
};

/** 「衍脉」：每回合生一个子嗣（上限 2）。仙帝与骨灰罐共有——这条是它们"最贵"的地方。 */
const LINEAGE_WELL = heirSummon({
  id: 'lineage-well',
  name: '衍脉',
  summary: '每个自己的回合生出一个子嗣（上限 2 个）。',
  every: 1,
  type: OFFSPRING,
  max: 2,
  key: 'heirIn',
});

/** 「衍嗣」：子嗣每 2 回合生一个后裔（上限 2） */
const OFFSPRING_BEAR = heirSummon({
  id: 'heir-summon-offspring',
  name: '衍嗣',
  summary: '每 2 个自己的回合生出一个后裔（上限 2 个）。',
  every: 2,
  type: DESCENDANT,
  max: 2,
});

/* ══════════════════════════════════════════════════════════════════
 * 十二、"不好分类"的三件（2026-11-19）
 *
 * 两座建筑 + 一个强者。它们在剧情上是仙帝这条线的前因与后果：
 *   骨灰罐 → 仙帝（腐化的来源，也是他一次次回来的地方）
 *   成帝碑 → 知识污染（谁靠近都会变成诡异，只有修士能"读"它）
 *   红尘仙 → 读过碑、或者熬到寿元将尽的那一类存在
 * ══════════════════════════════════════════════════════════════════ */

export const FUNERARY_URN = 'funerary-urn';
export const IMPERIAL_STELE = 'imperial-stele';
export const MORTAL_IMMORTAL = 'mortal-immortal';

/** 复活后生命上限低于这个数就再也回不来了 */
const TRANSCEND_FLOOR = 200;
/** 碑文的影响半径 = 该单位视野 × 这个比例（向上取整） */
/**
 * 碑文的影响半径 = **受害者自己的**视野 × 这个比例（向上取整）。
 *
 * 注意不是"碑的视野"——碑没有视野。用受害者的视野表达的是
 * "他看得清碑上的字，所以疯了"：看得越远，越容易先读到。
 */
const STELE_VISION_RATIO = 0.5;
/** 读过碑之后几回合死 */
const STELE_DOOM_TURNS = 3;
/** 「仙帝凝视」持续几回合 */
const STELE_BUFF_TURNS = 2;
/**
 * 抗「知识污染」的四条线（2026-12-01 改：不再看修真境界）。
 *
 * ── 为什么换掉「6 级修士」────────────────────────────────────
 *
 * 原来判 `custom.rank >= 6`，可是 `rank` 只有**修真单位的成长流程**会写
 * （`cultivation/progression.ts`）。任何非修士兵种的 `rank` 都是 `undefined`，
 * `?? 0` 之后永远过不了门 —— 等于"只有修士能抗"，别的扩展出了数值怪也白搭。
 *
 * 现在改成看**核心自己的四个基础属性**：血量 / 攻击 / 射程 / 视野。
 * 四条都达标就免疫。好处是判定和修真解耦：以后哪个包出了个
 * "血厚、攻高、看得远"的兵，它自然能扛住碑文，不需要改一行代码。
 *
 * ── 这四条线是怎么定的 ───────────────────────────────────────
 *
 * 取**5 级和 6 级修士之间**（数值来自规则书里 `realm*Base` 算好的结果）：
 *
 * | 属性 | 5 级 | 6 级 | 线 |
 * |---|---|---|---|
 * | 血量 | 222 | 571 | **400** |
 * | 攻击 | 34 | 51 | **42** |
 * | 射程 | 2 | 3 | **2** |
 * | 视野 | 5 | 6 | **5** |
 *
 * **不设护甲线**（作者 2026-12-01 定）：护甲的境界公式是 `rank² + 1.5^rank`，
 * 6 级就 47、9 级 119，和普通兵种（中位 4）根本不在一个量纲上，
 * 加进去就只剩 BOSS 能过。
 *
 * ── 实际通过的是谁 ───────────────────────────────────────────
 *
 * 全兵种 222 个里，四条都达标的只有 **尸骸仙帝和红尘仙**。
 * 作者明确接受这个结果：
 *   "人少也没关系，相当于退化成了以前只有 6 级以上修士才能接近的状态，
 *    只是现在理论上别的扩展包里的数值怪也能靠近了。"
 */
const STELE_GATE = { hp: 400, atk: 42, range: 2, vision: 5 } as const;

/**
 * 这个兵种扛不扛得住碑文（扛得住 = 免疫污染、也有资格主动去读）。
 *
 * 注意判的是 **`state.unitTypes[type]` 的定义值**，不是单位当前的 `hp` ——
 * 一个残血的坦克该免疫还是免疫，伤得重不等于疯了。
 */
function isSteleReader(state: GameState, type: string): boolean {
  const d = state.unitTypes[type];
  if (!d) return false;
  return (
    d.maxHp >= STELE_GATE.hp &&
    d.atk >= STELE_GATE.atk &&
    d.range >= STELE_GATE.range &&
    d.vision >= STELE_GATE.vision
  );
}
/** 「仙帝凝视」 */
export const IMPERIAL_GAZE = 'imperial-gaze';

registerStatus({
  id: IMPERIAL_GAZE,
  name: '仙帝凝视',
  summary: '读过碑文的人：境界 +1，但三回合后必死。',
  /*
   * **这是最典型的"混合体"**：境界 +1 是增益，三回合后必死是代价。
   * 用户 2026-12-04 定混合体一律 `neutral`。
   *
   * 后果（要写进规则书）：「免疫三级负面」**挡不住它**——
   * `neutral` 不参与等级免疫比较。这不是漏判，是它本来就"好坏各一半"，
   * 用免疫挡掉等于把"拿命换境界"变成了"白拿境界"。
   */
  polarity: 'neutral',
  tier: 3,
  from: 'dark-turmoil',
  order: 900,
});

/**
 * 「超脱」：仙帝倒下时，骨灰罐把他再拉回来一次——**代价是一次比一次弱**。
 *
 * 年龄清零、寿元减半、生命上限减半；下一次再死，就在这个基础上再减半。
 * 生命上限跌到 200 以下时，罐子也就空了（`TRANSCEND_FLOOR`）。
 *
 * 记在骨灰罐的 `custom.revives` 上：一次超脱 +1，所以第 n 次复活的
 * 生命上限是 `基础 / 2^n`。
 */
const TRANSCEND: AbilityDef = {
  id: 'transcend',
  name: '超脱',
  summary: '尸骸仙帝倒下时，在罐边以 0 岁、寿元减半、生命上限减半的状态复活；上限跌破底线后不再复活。',
  group: 'support',
};

/**
 * 「知识污染」：靠近碑的东西会**直接变成诡异**。
 *
 * 半径按"看的那个人"算：`ceil(视野 / 2)`。所以眼睛越尖的越早中招——
 * 这是一条反直觉但说得通的规则：你看得越远，越先读懂它。
 *
 * 6 级以上的修士免疫（他们能"读"，而不是被读）。
 */
const KNOWLEDGE_POLLUTION: AbilityDef = {
  id: 'knowledge-pollution',
  name: '知识污染',
  summary: '走入自身视野一半距离内且无法承受碑文的敌人，将异化为 1 不详 + 2 黑蝗；视野越远越早触发。',
  group: 'attack',
  hooks: {
    onTurnStart: [
      {
        stage: TURN_START.support,
        apply: (c) => {
          const { state, self, api } = c;
          for (const u of [...state.units]) {
            if (u.hp <= 0 || u.owner === self.owner) continue;
            if (isSteleReader(state, u.type)) continue;
            const sight = state.unitTypes[u.type]?.vision ?? 4;
            const reach = Math.ceil(sight * STELE_VISION_RATIO);
            if (Math.abs(u.x - self.x) + Math.abs(u.y - self.y) > reach) continue;
            const at = { x: u.x, y: u.y };
            api.killUnit(state, u, undefined, '读了不该读的东西');
            api.spawnNear(state, self.owner, BONE_UNNAMED, { ...u, x: at.x, y: at.y } as Unit);
            for (let i = 0; i < 2; i += 1) {
              api.spawnNear(state, self.owner, BLACK_LOCUST, { ...u, x: at.x, y: at.y } as Unit);
            }
            state.log.push({ turn: state.turn, player: u.owner, text: '它读懂了碑上的字——然后就不成形状了。' });
          }
        },
      },
    ],
  },
};

/** 尘封的岁数：仙帝/红尘仙都会老，红尘仙没资格吃同伴，所以只能更频繁地出山 */
const MORTAL_LIFESPAN = 160;

/* ── 三件东西本体 ───────────────────────────────────────────────── */

/** 骨灰罐：两万血、两千甲，不会动也不会打。它只是在那里。 */
const URN_DEF: UnitTypeDef = {
  id: FUNERARY_URN,
  name: '骨灰罐',
  short: '罐',
  era: 1,
  category: 'building',
  cost: 0,
  move: 0,
  atk: 0,
  armor: 2000,
  maxHp: 20000,
  range: 0,
  vision: 4,
  summonedOnly: true,
  // 罐子不只是遗物：它自己也在往黑暗里吐东西（黑暗之源 + 衍脉）
  abilities: ['transcend', 'dark-source', 'lineage-well', 'not-devourable'],
  traits: { 'dark-turmoil:shadow': 10 },
};

/** 成帝碑：碑文本身就是武器。 */
const STELE_DEF: UnitTypeDef = {
  id: IMPERIAL_STELE,
  name: '成帝碑',
  short: '碑',
  era: 1,
  category: 'building',
  cost: 0,
  move: 0,
  atk: 0,
  armor: 200,
  maxHp: 5000,
  range: 0,
  vision: 5,
  summonedOnly: true,
  abilities: ['knowledge-pollution', 'not-devourable'],
  traits: { 'dark-turmoil:shadow': 3 },
};

/**
 * 红尘仙：**对标八级修士**（2026-11-19 重调）。
 *
 * 八级炼气士 = 基础 + 境界加成 攻 143 / 甲 89 / 血 3928 / 真元 50 / 射 +4 / 移 +2 / 4 段 / 溅射 2
 * → **攻 153 · 甲 89 · 血 3948 · 真伤 50 · 4 段**。
 * 这里逐项照抄那组数，所以它和"练到八级的修士"是同一把尺子量出来的。
 */
const MORTAL_IMMORTAL_DEF: UnitTypeDef = {
  id: MORTAL_IMMORTAL,
  name: '红尘仙',
  short: '尘',
  era: 4,
  category: 'combat',
  cost: 0,
  move: 4,
  atk: 153,
  armor: 89,
  maxHp: 3948,
  range: 5,
  vision: 9,
  burst: 4,
  splash: 2,
  flight: true,
  layer: 'air',
  summonedOnly: true,
  aiAutonomy: 0.6,
  aiProfile: 'mortal-immortal-harvest',
  // 2026-11-19 作者给的一套：飞、跳、化血、暗影侵蚀、断传承、痴愚
  abilities: ['swift-aging', 'blood-clot', 'shadow-possess', 'break-lineage', 'dull-wit'],
  skills: [SHADOW_STEP_SKILL],
  traits: { 'dark-turmoil:erosion': 50, 'dark-turmoil:shadow': 3 },
};

/** 每个兵种的老化参数：寿元上限、登场年龄 */
const AGING: Record<string, { lifespan: number; startAge: number }> = {
  [EMPEROR]: { lifespan: 200, startAge: 140 },
  [MORTAL_IMMORTAL]: { lifespan: 160, startAge: 120 },
};

/**
 * 「加速衰老」：仙帝与红尘仙都有，也是它们**为什么会死**的全部答案。
 *
 * 以前这件事写在扩展的回合钩子里（`tickEmperor` / `tickMortals`），
 * 玩家在面板上完全看不到——只看到"它好像越来越弱"，甚至以为是被谁打了。
 * 现在做成词条：面板会印出"年龄 / 寿元"，规则书里也查得到。
 *
 * 规则：
 *   · 在沉眠地附近（2 格）每回合 +1 岁，在外面 +2 岁——**出去是会折寿的**；
 *   · 年龄超过寿元就死（仙帝靠骨灰罐回来，红尘仙没有）。
 */
const SWIFT_AGING: AbilityDef = {
  id: 'swift-aging',
  name: '加速衰老',
  summary: '在沉眠地附近每回合老 1 岁，离开沉眠地加倍。年龄超过寿元就会死。',
  group: 'defense',
  hooks: {
    onTurnStart: [
      {
        stage: TURN_START.self,
        apply: (c) => {
          const { state, self, api } = c;
          const spec = AGING[self.type];
          if (!spec) return;
          // 第一回合落库：把寿元和登场年龄写进 custom（超脱/读碑造的会自己带上）
          if (self.custom?.dtInit !== 1) {
            self.custom = {
              ...(self.custom ?? {}),
              lifespan: lifespanOf(self) ?? spec.lifespan,
              dtInit: 1,
            };
            if ((self.age ?? 0) <= 1) self.age = spec.startAge;
          }
          if (!inSlumber(state, self)) self.age = (self.age ?? 0) + 1;
          if ((self.age ?? 0) > (lifespanOf(self) ?? spec.lifespan)) {
            api.killUnit(
              state,
              self,
              undefined,
              isEmperor(state, self) ? '尸骸仙帝寿元耗尽，化作一地白骨' : '红尘仙寿元耗尽，散作尘埃',
            );
          }
        },
      },
    ],
  },
};

/** 红尘仙的暗蚀 */
// （加进 EROSION_BY_TYPE 的见下面那张表）

/* ── 红尘仙的老死与出山 ─────────────────────────────────────────── */


/**
 * 在 `u` 周围找一个能站人的格子，**由近到远**，找不到返回 null。
 *
 * 为什么不用 `api.spawnNear`：那个只找紧邻四格。读碑的人身上通常挂着
 * 一堆自己召唤出来的东西，四格是满的，于是"原地站起红尘仙"就静默失败了。
 * 往外扩到半径 3，既保住"原地"的语义，又不会被一堆小弟挤掉。
 */
function findOpenNear(
  state: GameState,
  api: AbilityApi,
  u: Unit,
  type: string,
  maxRadius: number,
): { x: number; y: number } | null {
  /*
   * 用 `api.canStandAt` 而不是自己查 `state.units`：它把地形、占位、
   * "桥不占位"这些规则都算进去了，自己写一份早晚会和规则对不上。
   *
   * 但有一件事它不知道：**`u` 自己还站在那儿**。所以先把 `u` 当成"已经不在"，
   * 从它脚下的格子开始找——`canStandAt` 会因为 `u` 存在而判 false，
   * 所以起点从 r=1 开始（脚下那个位置等 `killUnit` 之后自然就空了）。
   */
  for (let r = 1; r <= maxRadius; r += 1) {
    for (let dy = -r; dy <= r; dy += 1) {
      const span = r - Math.abs(dy);
      for (let dx = -span; dx <= span; dx += 1) {
        const x = u.x + dx;
        const y = u.y + dy;
        if (x < 0 || y < 0 || x >= earthW(state) || y >= earthH(state)) continue;
        if (api.canStandAt(state, boardIdOf(u), x, y, type)) return { x, y };
      }
    }
  }
  return null;
}

/** 读过碑的人：三回合到了就死，尸体会站起一名红尘仙（含载具/转运内单位，不可藏进运输机续命） */
function tickDoomed(state: GameState, api: AbilityApi): void {
  for (const u of [...state.units]) {
    if (u.hp <= 0) continue;
    const at = Number(u.custom?.doomAt ?? 0);
    // 2026-12-18 第 8 节（C7）：读碑倒计时按「自己的回合数」（seatTurn[owner]）算
    if (!at || at > (state.seatTurn?.[u.owner] ?? 0)) continue;
    const owner = (u.custom?.steleOwner ?? u.owner) as PlayerId;
    /*
     * 先把位置定下来，再杀人——顺序反过来会踩一个坑：
     * 人死了之后它自己召唤的那些东西还在原地，紧邻四格常常是满的，
     * `spawnNear` 返回 null，红尘仙就这么"丢"了（2026-12-01 实测）。
     *
     * 所以自己往外扩圈找空位，**半径 3**。再远就"原地站起"不成立了。
     */
    const spot = findOpenNear(state, api, u, MORTAL_IMMORTAL, 3);
    api.killUnit(state, u, undefined, '读碑的人走了');
    let born: Unit | null = null;
    if (spot) {
      api.spawn(state, owner, MORTAL_IMMORTAL, spot.x, spot.y);
      born = state.units.find((o) => o.type === MORTAL_IMMORTAL && o.x === spot.x && o.y === spot.y) ?? null;
    }
    if (born) born.custom = { ...(born.custom ?? {}), lifespan: MORTAL_LIFESPAN, dtInit: 1, rank: 8 };
    state.log.push({ turn: state.turn, player: owner, text: '他倒下的地方站起来一个人——红尘里又多了一位。' });
  }
  for (const entry of stowedEntries(state)) {
    const u = entry.unit;
    if (u.hp <= 0) continue;
    const at = Number(u.custom?.doomAt ?? 0);
    if (!at || at > (state.seatTurn?.[u.owner] ?? 0)) continue;
    const owner = (u.custom?.steleOwner ?? u.owner) as PlayerId;
    u.hp = 0;
    entry.remove();
    recordStowedLoss(state, u);
    state.log.push({ turn: state.turn, player: u.owner, text: '读碑的人在载具中走了', open: true });
    const host = entry.carrier;
    if (host) {
      const spot = findOpenNear(state, api, host, MORTAL_IMMORTAL, 3);
      if (spot) {
        api.spawn(state, owner, MORTAL_IMMORTAL, spot.x, spot.y);
        const born = state.units.find((o) => o.type === MORTAL_IMMORTAL && o.x === spot.x && o.y === spot.y) ?? null;
        if (born) born.custom = { ...(born.custom ?? {}), lifespan: MORTAL_LIFESPAN, dtInit: 1, rank: 8 };
        state.log.push({ turn: state.turn, player: owner, text: '载具旁站起来一个人——红尘里又多了一位。' });
      }
    }
  }
}

/** 载具/转运内的尸骸仙帝与红尘仙同样加速衰老，不会靠躲进运输机停表 */
function tickStowedSwiftAging(state: GameState, player: PlayerId): void {
  for (const entry of stowedEntries(state)) {
    const self = entry.unit;
    if (self.owner !== player || self.hp <= 0) continue;
    const spec = AGING[self.type];
    if (!spec) continue;
    if (self.custom?.dtInit !== 1) {
      self.custom = {
        ...(self.custom ?? {}),
        lifespan: lifespanOf(self) ?? spec.lifespan,
        dtInit: 1,
      };
      if ((self.age ?? 0) <= 1) self.age = spec.startAge;
    }
    const nearSlumber = Boolean(entry.carrier && inSlumber(state, entry.carrier));
    if (!nearSlumber) self.age = (self.age ?? 0) + 1;
    if ((self.age ?? 0) > (lifespanOf(self) ?? spec.lifespan)) {
      self.hp = 0;
      entry.remove();
      recordStowedLoss(state, self);
      state.log.push({
        turn: state.turn,
        player,
        text: isEmperor(state, self) ? '尸骸仙帝在载具中寿元耗尽，化作一地白骨' : '红尘仙在载具中寿元耗尽，散作尘埃',
        open: true,
      });
    }
  }
}

/**
 * 仙帝的来去：**该回家就回家，在家就待着**。
 *
 * 这条 profile 只做两件事：
 *   · 判"该不该回"（见「出山」那两条判据），该回就给一个 240 分的走位候选——
 *     压得住总指挥给的任何进攻动作；
 *   · 在外的时候补一手"往敌人身上靠"，让它的出山不像乱走。
 *
 * 分数为什么要这么高：它的自主分只有 0.35，`240 × 0.35 = 84`，
 * 还得高过普通进攻（≈6~20），所以给足。
 */
/**
 * 仙帝的行为逻辑：**四段循环**。
 *
 * ── 作者定的规则（2026-12-01）────────────────────────────────────
 *
 *   · 寿元 ≤ 40        → **出山**：朝最近的敌方单位移动，**不攻击城市**，
 *                        攻击视野内生命值最高的单位；
 *   · 寿元 ≤ 10        → 出山途中的特例：**吞噬最近的己方单位**紧急补寿元；
 *   · 寿元 ≥ 100       → **回城**：暗影跳跃最快速度回沉眠地；
 *   · 寿元 ≥ 75 且出山 ≥ 20 回合 → **回城**（打够了就回来，别死在外面）。
 *
 * 于是它有了一个真正的循环：
 *
 * ```
 *   沉眠地内 寿元 −1/回合  → 掉到 40 → 出山（−2/回合，吃人 +10/个）
 *      ↑                                        ↓
 *      └──── 回到沉眠地 ← 涨到 100（或打够 20 回合且 ≥75）
 * ```
 *
 * ── 为什么必须用 `claim`，不能再用 `add` ────────────────────────
 *
 * 以前这套逻辑走的是 `add`：往候选表里塞动作、乘自主分（0.35）、
 * 然后和总指挥的候选一起排序。结果是"回家"240×0.35=84 分，
 * 说不过总指挥的拆迁分——实机里它从开局就直奔各城、一次没回过家。
 *
 * `claim` 是"整回合归我"，总指挥闭嘴。所以"不打城"这条才真的生效：
 * **不是分数压得住，是压根没给它提攻城的机会。**
 *
 * ── 几个刻意的选择 ──────────────────────────────────────────────
 *
 * · **不打城**：视野里只剩城也不砸。玩家因此能看着它逼近并做应对，
 *   这一关的节奏才立得住。
 * · **吃自己人**：帝骸渡里 C 席无城，口粮就是它自己分裂出来的暗影。
 *   吃不吃由 `left <= STARVE_LEFT(10)` 卡住，平时不碰。
 * · **不接管时返回 null**：沉眠地里寿元还够、既不必出山也不必回城时，
 *   它什么都不做——但不返回 `claim: []`，因为那时交给总指挥也合理
 *   （万一有敌人摸到沉眠地门口，它该还手）。
 */
/**
 * 仙帝的行为逻辑：**四段循环**（作者 2026-12-01 定）。
 *
 * ── 规则（照抄作者原话）────────────────────────────────────────
 *
 *   · 寿元稀少时（剩余 40）进入**出山模式**，朝最近的敌方单位移动，
 *     **不攻击城市**，攻击视野内生命值最高的单位；
 *   · 寿元快耗尽时（剩余 10）开始**吞噬最近的己方单位**紧急补充寿元；
 *   · 寿元补充足够（剩余 100）时进入**回城模式**，通过暗影跳跃最快回沉眠地休息；
 *   · 寿元补充得不够（剩余 75）但出山时间太久（20 回合）时也进入回城模式。
 *
 * ── 为什么要一个模式标记 ────────────────────────────────────────
 *
 * 光看"寿元多少 / 在外面多久"分不清两件事：
 *
 *   寿元 75、在外 19 回合 → 要继续打（还没打够 20 回合）
 *   寿元 58、在外 3 回合  → 该回家（它压根没出过山）
 *
 * 两条都是"寿元 > 40 且在外面"，**判据完全一样**。差别只在于
 * "它这会儿是不是处于出山状态"。所以必须先记住自己在哪个模式。
 *
 * 存 `custom.phase`，四个值：
 *   · `rest` —— 在沉眠地里歇着（寿元自己往回长）；
 *   · `out`  —— 出山中（打人、吃人）；
 *   · `back` —— 回城中（往沉眠地赶）。
 *
 * ── 转换（只有这四条，不多不少）────────────────────────────────
 *
 * ```
 *   rest --寿元 ≤ 40--> out
 *   out  --寿元 ≥ 100--> back
 *   out  --寿元 ≥ 75 且在外 ≥ 20 回合--> back
 *   back --到沉眠地--> rest
 * ```
 *
 * ── 为什么必须用 `claim`，不能再用 `add` ────────────────────────
 *
 * 以前这套走 `add`：往候选表里塞动作、乘自主分（0.35）、再和总指挥一起排序。
 * 结果是"回家"240×0.35=84 分说不过总指挥的拆迁分——实机里它从开局就
 * 直奔各城、一次没回过家。`claim` 是"整回合归我"，总指挥闭嘴。
 * **"不打城"才因此真的生效：不是分数压得住，是压根没给它提的机会。**
 */
const EMPEROR_CYCLE_AI: UnitAiProfile = {
  id: 'emperor-cycle',
  handler: (c: UnitAiCtx): UnitAiResult => {
    const { state, unit } = c;
    const homeX = Number(unit.custom?.homeX ?? NaN);
    const homeY = Number(unit.custom?.homeY ?? NaN);
    const home = Number.isFinite(homeX) && Number.isFinite(homeY) ? { x: homeX, y: homeY } : null;
    const left = yearsLeft(unit);
    const outTurns = Number(unit.custom?.outTurns ?? 0);
    const atHome = inSlumber(state, unit);

    /* ── 状态机：先算这一回合该在哪个模式 ─────────────────────── */
    const raw = unit.custom?.phase;
    let phase: 'rest' | 'out' | 'back' =
      raw === 'out' || raw === 'back' || raw === 'rest' ? raw : atHome ? 'rest' : 'rest';

    if (phase === 'rest') {
      /* 寿元低到 40 才出山 */
      if (left <= HARVEST_WAKE_LEFT) phase = 'out';
    }
    if (phase === 'out') {
      const full = left >= HARVEST_FULL_LEFT;
      const longEnough = left >= HARVEST_ENOUGH_LEFT && outTurns >= HARVEST_MAX_OUT;
      if (full || longEnough) phase = 'back';
    }
    if (phase === 'back' && atHome) phase = 'rest';

    /* 写回：`custom` 是不可变对象，每次换新的一份 */
    if (unit.custom?.phase !== phase) {
      unit.custom = { ...(unit.custom ?? {}), phase };
    }

    /* ──rest：回巢待着，**也接管**（作者 2026-12-01 定）───────────
     *
     * 一开始这一支是"返回 null 交给总指挥"，理由是"真有敌人摸到门口它该还手"。
     * 实测不行：总指挥会让它从沉眠地一路往西走 26 格，只是不砸城而已——
     * 那不是"缩在沉眠地里"，只是"安静地满地图跑"。
     *
     * 所以休息阶段也接管：
     *   · 不在沉眠地 → 往回走（开局它生在沉眠地外 3 格，这一支会把它带回去）；
     *   · 已经在沉眠地 → claim 空动作，原地不动。
     *
     * "敌人摸到门口怎么办"交给关卡设计：真要它守卫沉眠地，
     * 那是"寿元低到 40 就该出山"的活，不该让它在休息期自己去打。
     */

    /**
     * 往沉眠地方向挪：跳一段，跳不到就老实走。
     *
     * **进到沉眠地半径内就停**，不是"走到沉眠地那一格才算到"。
     * 判"在不在沉眠地"用的就是这个半径（`SLUMBER_RADIUS`），
     * 走到边上就算到家了——再往里挪一格是白走的，而且会看起来像没停稳。
     */
    const marchHome = (): Action[] => {
      if (!home) return [];
      const gap = dist(unit, home);
      if (gap <= SLUMBER_RADIUS) return [];
      const acts: Action[] = [];
      if (canStep(c) && gap > 4) {
        const jump = bestShadowJump(c, (x, y) => -dist({ x, y }, home));
        if (jump && dist({ x: jump.x, y: jump.y }, home) <= gap - 3) {
          acts.push({ type: 'HERO_SKILL', unitId: unit.id, skillId: 'shadow-step', targetX: jump.x, targetY: jump.y });
        }
      }
      const walk = steps(c, Math.max(1, c.def.move))
        .filter((p) => p.d > 0)
        .sort((a, b) => dist(a, home) - dist(b, home))[0];
      if (walk && dist(walk, home) < gap) {
        acts.push({ type: 'MOVE', unitId: unit.id, x: walk.x, y: walk.y });
      }
      return acts;
    };

    /* ── rest / back：都是"往沉眠地走"，只是理由不同 ───────────── */
    if (phase === 'rest' || phase === 'back') {
      const why =
        phase === 'rest'
          ? `休息：寿元 ${left}，回巢待着`
          : `回城：寿元 ${left}，在外 ${outTurns} 回合`;
      return { claim: { actions: marchHome(), reason: why } };
    }

    /* ── out：出山 ─────────────────────────────────────────────── */
    const acts: Action[] = [];

    /* 寿元见底（≤10）：先吃身边最近的自己人续命 */
    if (left <= STARVE_LEFT) {
      const bite = c.allies
        .filter((a) => a.id !== unit.id && a.hp > 0 && dist(a, unit) <= 2 && !isDevourBanned(c.state, a.type))
        .sort((a, b) => dist(a, unit) - dist(b, unit))[0];
      if (bite) {
        acts.push({ type: 'HERO_SKILL', unitId: unit.id, skillId: 'devour', targetX: bite.x, targetY: bite.y });
      }
    }

    /* 打得到的：**挑血最高的那个**（作者定：视野内生命值最高的单位） */
    const range = c.def.range ?? 1;
    const prey = c.foes
      .filter((f) => f.hp > 0 && dist(f, unit) <= range)
      .sort((a, b) => b.hp - a.hp)[0];
    if (prey) acts.push({ type: 'ATTACK', unitId: unit.id, targetId: prey.id });

    /* 打不到的：朝最近的敌方单位靠 */
    const goal = c.foes.filter((f) => f.hp > 0).sort((a, b) => dist(a, unit) - dist(b, unit))[0];
    if (goal) {
      const gap = dist(unit, goal);
      if (canStep(c) && gap > range + 4) {
        const jump = bestShadowJump(c, (x, y) => -dist({ x, y }, goal));
        if (jump && dist({ x: jump.x, y: jump.y }, goal) <= gap - 3) {
          acts.push({ type: 'HERO_SKILL', unitId: unit.id, skillId: 'shadow-step', targetX: jump.x, targetY: jump.y });
        }
      }
      const walk = steps(c, Math.max(1, c.def.move))
        .filter((p) => p.d > 0)
        .sort((a, b) => dist(a, goal) - dist(b, goal))[0];
      if (walk && dist(walk, goal) < gap) {
        acts.push({ type: 'MOVE', unitId: unit.id, x: walk.x, y: walk.y });
      }
    } else if (canStep(c)) {
      /*
       * ── 视野空了：**朝敌方重心挪一格**（2026-12-01 作者定）──────────
       *
       * 作者原话："改成往敌方人单位分布的重心移动，一次移动一格，
       * 意思是『凭借本能缓慢沿着气息寻找活人』。"
       *
       * ── 不这么做会出事 ──────────────────────────────────────────
       *
       * `out` 阶段是 `claim`（总指挥闭嘴），这里原本一条动作都不给。
       * 于是"视野里没有敌人" = **原地罚站且永不恢复**——总指挥连
       * "去别处看看"都做不到。实测：仙帝走到 (16,25)，最近的敌人在
       * 18 格外、视野只有 9，连站 4 个回合一条动作都不发。
       *
       * ── 为什么用"全图真实位置" ──────────────────────────────────
       *
       * 作者明确要求（2026-12-01）。语义上这**不是"看见"**，是
       * **闻得到活人的气息**——所以每回合只挪一格，慢慢摸过去，
       * 而不是像雷达锁定了一样冲过去。
       *
       * ── 为什么是"重心"而不是"最近的那个" ────────────────────────
       *
       * 最近的那个可能是一支落单的侦察兵，追过去白跑一趟。
       * 重心 = 敌人大部队大概在哪边，那是"气息最浓"的方向。
       * 而且重心每回合都在动，它不会死盯着一个点。
       *
       * ── 一格一格挪，撞墙换一格 ──────────────────────────────────
       *
       * 一次走满移动力的话，它会朝重心一路冲过去、撞墙又站住。
       * 一格一格挪，那格走不了就挑次好的，永远有得走。
       */
      const enemies = state.units.filter((u) => u.hp > 0 && !sameTeam(state, u.owner, unit.owner));
      if (enemies.length === 0) {
        /*
         * 一个敌人都没有（都死光了）：**没气息可闻**。
         *
         * 这时候不接管，交回总指挥——它会去拆城收尾，总比在这儿站着强。
         *
         * 返回 `{}`（不带 `claim`）就是"没接管"，总指挥照常管。
         */
        return {};
      }
      /*
       * 重心按"每个单位等权"算。不按血量加权：那是"打谁更划算"的算法，
       * "闻气息"只关心人多在哪。
       */
      const gx = Math.round(enemies.reduce((acc, e) => acc + e.x, 0) / enemies.length);
      const gy = Math.round(enemies.reduce((acc, e) => acc + e.y, 0) / enemies.length);
      const best = steps(c, 1)
        .filter((p) => p.d === 1)
        .sort((a, b) => dist(a, { x: gx, y: gy }) - dist(b, { x: gx, y: gy }))[0];
      if (best) acts.push({ type: 'MOVE', unitId: unit.id, x: best.x, y: best.y });
    }

    /*
     * 出山期间**接管**：动作由我们自己排好，总指挥不许插手。
     * 这样"不攻城"才是真的——不是分不够，是压根没给它提。
     *
     * 一个目标都没有时 `acts` 为空 = 接管了但原地不动。
     * 这是对的：视野里什么都没有，走也没用（往哪走都是猜）。
     */
    return { claim: { actions: acts, reason: `出山：寿元 ${left}，在外 ${outTurns} 回合` } };
  },
};

/**
 * 红尘仙：出山就收割，没出山就缩在沉眠地附近。
 *
 * 不打同族（这是仙帝的特权），所以它的目标永远是敌人。
 */
/**
 * 红尘仙：**和仙帝基本同一套循环**，只是多一条"跟着出门"。
 *
 * ── 作者定的关系（2026-12-01）────────────────────────────────────
 *
 * > 不该完全依赖仙帝。总体上行为应该和仙帝基本相同，只是多了一个
 * > 会在仙帝出门的时候同时出门；仙帝不出门的时候就按自己的来。
 *
 * 所以它的"出山"有**两个触发源**，任一成立就出：
 *
 *   ① **自己的寿元**：掉到自己那条线以下（下面解释为什么不能直接抄仙帝的数）；
 *   ② **仙帝出门了**：仙帝那一边在 `out`/`back`（不在沉眠地），它就跟上。
 *
 * 仙帝在家的时候，它回到"只看自己寿元"的节奏——那正是"按自己的来"。
 *
 * ── 为什么用自己的比例，不抄仙帝的绝对值 ────────────────────────
 *
 * 仙帝寿元 200、登场 140（剩 60）；红尘仙寿元 160、登场 120（剩 40）。
 * 两个 LIFESPAN 不一样，绝对值不能通用：
 *
 * | 仙帝（200） | 比例 | 红尘仙（160） |
 * |---|---|---|
 * | 出山 ≤ 40  | 20%   | **≤ 32** |
 * | 回城 ≥ 100 | 50%   | **≥ 80** |
 * | 没补够 ≥ 75| 37.5% | **≥ 60** |
 *
 * 如果直接抄 40，它一登场（剩 40）就永远在出山状态，等于没有"缩着"这一段。
 *
 * ── 它和仙帝的两处不同 ────────────────────────────────────────
 *
 * · **不打同族**（仙帝的特权）：目标永远是敌人；
 * · **不吞同伴补寿**：它的回血靠 8 级境界自己的回复，不靠吃人。
 */
const MORTAL_IMMORTAL_AI: UnitAiProfile = {
  id: 'mortal-immortal-harvest',
  handler: (c: UnitAiCtx): UnitAiResult => {
    const { unit } = c;

    const maxLife = lifespanOf(unit) ?? MORTAL_LIFESPAN;
    const left = maxLife - (unit.age ?? 0);
    const outTurns = Number(unit.custom?.outTurns ?? 0);

    /* 仙帝在这一局里忙不忙 */
    const emperor = c.allies.find((a) => isEmperor(c.state, a) && a.hp > 0);
    const emperorOut = !!emperor && !inSlumber(c.state, emperor);

    /*
     * ── 状态机：`custom.phase`（rest / out / back），和仙帝同一套 ──
     *
     * 阈值按自己的寿命比例算（见上面那张表）。`emperorOut` 是额外的出山触发：
     * 仙帝出门了，它也不该在家里蹲着。
     */
    const raw = unit.custom?.phase;
    let phase: 'rest' | 'out' | 'back' = raw === 'out' || raw === 'back' || raw === 'rest' ? raw : 'rest';
    const atHome = inSlumber(c.state, unit);

    if (phase === 'rest') {
      /* 自己的寿元见底，或者仙帝出门了 → 出山 */
      if (left <= MORTAL_WAKE_LEFT || emperorOut) phase = 'out';
    }
    if (phase === 'out') {
      const full = left >= MORTAL_FULL_LEFT;
      const longEnough = left >= MORTAL_ENOUGH_LEFT && outTurns >= HARVEST_MAX_OUT;
      /* 仙帝回巢了而自己还够用 → 也跟着回来 */
      const emperorHome = !emperorOut && left > MORTAL_WAKE_LEFT;
      if (full || longEnough || emperorHome) phase = 'back';
    }
    if (phase === 'back' && atHome) phase = 'rest';

    if (unit.custom?.phase !== phase) {
      unit.custom = { ...(unit.custom ?? {}), phase };
    }

    const acts: Action[] = [];
    const range = c.def.range ?? 4;

    /* ── rest / back：回沉眠地附近待着 ─────────────────────────── */
    if (phase === 'rest' || phase === 'back') {
      const slumber = c.allies.find((a) => hasAbility(c.state.unitTypes[a.type], 'slumber-site') && a.hp > 0);
      if (!slumber) {
        return { claim: { actions: [], reason: `休息：没有沉眠地（寿元 ${left}）` } };
      }
      if (dist(unit, slumber) > SLUMBER_RADIUS) {
        const walk = steps(c, Math.max(1, c.def.move))
          .filter((p) => p.d > 0)
          .sort((a, b) => dist(a, slumber) - dist(b, slumber))[0];
        if (walk && dist(walk, slumber) < dist(unit, slumber)) {
          acts.push({ type: 'MOVE', unitId: unit.id, x: walk.x, y: walk.y });
        }
      }
      return {
        claim: {
          actions: acts,
          reason: phase === 'back' ? `回巢：寿元 ${left}` : `休息：寿元 ${left}`,
        },
      };
    }

    /* ── out：收割。目标永远是敌人（不打同族）──────────────────── */
    const prey = c.foes
      .filter((f) => f.hp > 0 && dist(f, unit) <= range)
      .sort((a, b) => a.hp - b.hp)[0];
    if (prey) acts.push({ type: 'ATTACK', unitId: unit.id, targetId: prey.id });

    const goal = c.foes.filter((f) => f.hp > 0).sort((a, b) => dist(a, unit) - dist(b, unit))[0];
    if (goal) {
      const gap = dist(unit, goal);
      const walk = steps(c, Math.max(1, c.def.move))
        .filter((p) => p.d > 0)
        .sort((a, b) => dist(a, goal) - dist(b, goal))[0];
      if (walk && dist(walk, goal) < gap) {
        acts.push({ type: 'MOVE', unitId: unit.id, x: walk.x, y: walk.y });
      }
    }

    return {
      claim: {
        actions: acts,
        reason: `收割：寿元 ${left}${emperorOut ? '，随仙帝出山' : ''}`,
      },
    };
  },
};

/*
 * 红尘仙自己的阈值：按比例从仙帝那套换算过来（寿元 160 / 仙帝 200）。
 *
 * 为什么不共用 `HARVEST_*`：那是**绝对值**，两个 LIFESPAN 不同就不能通用。
 * 直接抄 40 的话，红尘仙开局剩 40，一登场就永远在出山状态。
 */
/** 出山：寿元 ≤ 32（仙帝 40 / 200 = 20%，红尘仙 160 × 20% = 32） */
const MORTAL_WAKE_LEFT = 32;
/** 补够了回巢：寿元 ≥ 80（仙帝 100 / 200 = 50%） */
const MORTAL_FULL_LEFT = 80;
/** 没补够但打够了也回巢：寿元 ≥ 60（仙帝 75 / 200 = 37.5%） */
const MORTAL_ENOUGH_LEFT = 60;

/* ── 裔系行为 ───────────────────────────────────────────────────── */

/**
 * 裔系：**平时听指挥往前走，撤离期往家里退**。
 *
 * 两种时期用两种完全不同的表达方式（2026-12-01）：
 *
 * | 时期 | 返回 | 含义 |
 * |---|---|---|
 * | 平时 | `{}` | "我没意见"，攻击/走位全交给总指挥（`aiAutonomy` 0.25） |
 * | 撤离期 | `claim` | "这一回合归我"——总分不参与比较，一定要退 |
 *
 * 为什么撤离期必须 `claim`：以前用 `add` 打分 220，乘自主分 0.25 只剩 **55**，
 * 而总指挥的攻城动作 75~100——一压就过去了。**"撤离"一直是纸面上的**。
 */
const HEIR_ORDER: UnitAiProfile = {
  id: 'heir-order',
  handler: (c: UnitAiCtx): UnitAiResult => {
    const { state } = c;
    const until = Number(c.unit.custom?.retreatUntil ?? 0);

    /*
     * ── 非撤离期：**不接管**，交给总指挥 ───────────────────────
     *
     * 这是裔系的定位："听指挥往前走"。它的 `aiAutonomy` 只有 0.25，
     * 平时本来就该让总指挥带着打仗。返回 `{}`（而不是 `claim: []`）
     * 才是"我没意见"——`claim: []` 是"这一手归我、我什么都不做"，
     * 那会让裔系在非撤离期集体站着不动。
     */
    // 2026-12-18 第 8 节（C7）：撤离期按「自己的回合数」（seatTurn）算
    if (until <= (state.seatTurn?.[c.unit.owner] ?? 0)) return {};

    /*
     * ── 撤离期：**接管**，往家里退 ─────────────────────────────
     *
     * 以前这一支是 `add` 打分（220 分），但自主分 0.25 打完折只有 **55**——
     * 总指挥的攻城动作 75~100，一压就过去了。所以"撤离"从来只是纸面上的：
     * 实机里裔系看到弱城也不会真的退。
     *
     * `claim` 是"整回合归我"，总分不再参与比较，"退"才真的会退。
     *
     * 撤离目标按优先级挑：
     *   1. 沉眠地（"回到仙帝身边待命"——最符合剧情）；
     *   2. 暗影最深处（没有沉眠地就沉进黑暗）；
     *   3. 前两个都够不着时退而求其次——**离那座弱城远一点**。
     *
     * 第三条是必要的兜底：裔系自己只投下 1 格暗影，站在空地上时"最深处"就是脚下，
     * 不给兜底的话它会站在原地"撤离"，看起来像卡住了。
     */
    const slumber = c.allies.find((a) => hasAbility(c.state.unitTypes[a.type], 'slumber-site') && a.hp > 0);
    const deep = deepestShadow(state, c.unit);
    const weakCity = state.cities.find(
      (city) => !city.ruined && city.owner !== c.unit.owner && city.era <= WITHDRAW_ERA,
    );
    let goal: { x: number; y: number } | null = slumber ?? null;
    let why = '撤离：回沉眠地';
    if (!goal && deep && (deep.x !== c.unit.x || deep.y !== c.unit.y)) {
      goal = deep;
      why = '撤离：沉进暗影';
    }

    const tiles = steps(c, Math.max(1, c.def.move)).filter((p) => p.d > 0);

    if (goal) {
      const gap = dist(c.unit, goal);
      const walk = tiles.sort((a, b) => dist(a, goal!) - dist(b, goal!))[0];
      if (walk && dist(walk, goal) < gap) {
        return {
          claim: {
            actions: [{ type: 'MOVE', unitId: c.unit.id, x: walk.x, y: walk.y }],
            reason: why,
          },
        };
      }
      /* 已经到地方了（或者走不动）——接管但不添动作 */
      return { claim: { actions: [], reason: '撤离：已经在位' } };
    }

    if (weakCity) {
      let best: { x: number; y: number } | null = null;
      let bestD = dist(c.unit, weakCity);
      for (const p of tiles) {
        if (dist(p, weakCity) > bestD) {
          bestD = dist(p, weakCity);
          best = p;
        }
      }
      if (best) {
        return {
          claim: {
            actions: [{ type: 'MOVE', unitId: c.unit.id, x: best.x, y: best.y }],
            reason: '撤离：离弱城远一点',
          },
        };
      }
    }

    /*
     * 三个目标都没有可走的方向：接管但不动。
     *
     * 为什么不用 `{}`：撤离期一旦放手，总指挥会把它推回那座城——
     * 那正是要躲的东西。宁可站着也不回去。
     */
    return { claim: { actions: [], reason: '撤离：无处可退' } };
  },
};

/* ── 仆从行为 ───────────────────────────────────────────────────── */

/**
 * 仆从的"自主性"：**推着走，但不乱吃**。
 *
 * 他们的主要行动仍然归总指挥（自主分只有 0.45），这条 profile 只做三件小事：
 *   · 优先打射程内**非经济**的血少目标（留着产线给仙帝）；
 *   · 朝最近的**非经济**敌人挪；
 *   · 不和同类挤在同一格（机关是组装出来的，挤在一起吃一发溅射就全废）。
 */
/* ══════════════════════════════════════════════════════════════════
 * 傀儡系三条 profile（2026-12-01 从 `servant-advance` 拆出来）
 *
 * 原来四个兵里三个共用 `servant-advance`（傀儡残躯是死物，没挂）。
 * 但三个人的定位差得很远：
 *
 *   青铜卫  甲 12 / 血 140 / 视野 9 / move 2   —— **肉盾**（"钉子不是猎手"）
 *   暗影卫  甲 14 / 血 70  / move 4 / 飞行     —— **空袭**（绕后、打完就跑）
 *   号卫    射程 6 / 溅射 2 / 衰鸣 / move 3    —— **炮台**（远远地轰一群）
 *
 * 三种跑一份代码，改任何一个都会同时影响另外两个。所以拆开。
 *
 * ── 三条共有的纪律 ─────────────────────────────────────────────
 *
 * 都保留"不往人堆里扎"以外的共同点：**不给经济兵下死手**（`leave-food`
 * 那条词条在管，AI 这边也不主动挑经济兵打），以及"护主"——
 * 有人摸到仙帝/裔系 3 格内就放弃自己的立场直接扑上去。
 * ══════════════════════════════════════════════════════════════════ */

/**
 * 青铜卫：**肉盾**。顶在最前面，别躲，把路堵住。
 *
 * 它是"钉子不是猎手"：甲 12、血 140、视野 9，但 `move 2`、`range 1`。
 * 所以它**不该追人**——追不上。它该做的是：
 *
 *   · 站在"我方最靠前的那个敌人"和"我方后排"之间；
 *   · 谁贴上来就打谁；
 *   · **不因为"人堆"而后退**（肉盾退什么退）。
 *
 * 原来那份 `servant-advance` 里有"不和同类挤"——那是给脆皮防溅射的。
 * 套在血 140 的肉盾身上等于让它主动让位，前面就空了。
 */
const BRONZE_GUARD_AI: UnitAiProfile = {
  id: 'bronze-guard-hold',
  handler: (c: UnitAiCtx): UnitAiResult => {
    const { unit } = c;
    const acts: Action[] = [];
    const range = c.def.range ?? 1;

    /* ① 贴到身上就打（护主时更是如此） */
    const prey = preyOf(c, range);
    if (prey) acts.push({ type: 'ATTACK', unitId: unit.id, targetId: prey.id });

    /*
     * ② 走位：往"最近的敌人"那边压——**但别压过头**。
     *
     * 目标是"站在敌人和我方后院之间"，所以打分是：
     *   离最近的敌人近一点是好（挡住）
     *   但不要贴太近（`move 1` 挨打不值）——用 `-|dist - 2|` 表达"站在 2 格"
     */
    const goal = c.foes.filter((f) => f.hp > 0).sort((a, b) => dist(a, unit) - dist(b, unit))[0];
    if (!goal) {
      return { claim: { actions: acts, reason: '钉子：附近没有敌人' } };
    }

    /*
     * **只能往前，不能往后**（2026-12-01）。
     *
     * "站在离敌人 2 格"这个理想位有两个方向：前进到 2 格、或者后退到 2 格。
     * 第一版两个都选，于是敌人贴到 1 格时它真的会**退一步**——
     * 那不是肉盾，那是逃跑。
     *
     * 加一条硬约束：候选落点**离目标不能比现在更远**。
     * 这样"退到 2 格"被排除，只剩"顶到 2 格"和"原地不动"。
     */
    const nowGap = dist(unit, goal);
    let best: { x: number; y: number } | null = null;
    let bestScore = -Math.abs(nowGap - 2);
    for (const p of steps(c, Math.max(1, c.def.move)).filter((q) => q.d > 0)) {
      const gap = dist(p, goal);
      if (gap > nowGap) continue; // 不后退
      /* 离敌人 2 格是理想站位：够得着（下一步）又不会立刻被围 */
      const score = -Math.abs(gap - 2);
      if (score > bestScore + 0.5) {
        bestScore = score;
        best = p;
      }
    }
    if (best) acts.push({ type: 'MOVE', unitId: unit.id, x: best.x, y: best.y });

    return {
      claim: {
        actions: acts,
        reason: prey ? '钉子：贴上来就打' : '钉子：顶上去挡',
      },
    };
  },
};

/**
 * 暗影卫：**空袭**。绕后，专挑后排和经济兵，打完就跑。
 *
 * `move 4 + 飞行 + burst 2 + 暗影跳跃` —— 这一整套都是"偷袭"的底子。
 * 它血只有 70、甲 14，**正面硬碰是亏的**。
 *
 * 所以它的目标顺序和别的兵**反着来**：
 *   ① 打得到的里面挑**血最少的**（burst 2 收人头）；
 *   ② 走位**优先找经济兵 / 远离前排的敌人**（`leave-food` 会拦住"经济兵不够多"的情况，
 *      所以这一条只在"经济兵够多"时真的会选它们——正好）。
 *
 * 为什么不像别的兵那样"挑最近的非经济敌人"：那样它会被前排吸住，
 * 变成一个更贵、更脆的青铜卫。
 */
const SHADOW_GUARD_AI: UnitAiProfile = {
  id: 'shadow-guard-raid',
  handler: (c: UnitAiCtx): UnitAiResult => {
    const { unit } = c;
    const acts: Action[] = [];
    const range = c.def.range ?? 3;
    const eco = (u: Unit): boolean => c.state.unitTypes[u.type]?.category === 'economy';

    /* ① 打得到的先打：挑血最少的（burst 2，收人头最划算） */
    const prey = c.foes
      .filter((f) => f.hp > 0 && dist(f, unit) <= range)
      .sort((a, b) => a.hp - b.hp)[0];
    if (prey) acts.push({ type: 'ATTACK', unitId: unit.id, targetId: prey.id });

    /*
     * ② 走位：**优先经济兵，其次"离前排最远的那个敌人"**。
     *
     * 经济兵交给 `leave-food` 把关（视野里经济兵不够多时词条会拦下攻击），
     * AI 这边只管"往那边靠"——靠过去也不算犯规，是"侦察"。
     */
    /*
     * 目标：**有经济兵就先抄产线，没有就去最近的敌人**。
     *
     * 原来"没有经济兵就选**最远**的敌人"，理由是"绕到后排"。但那是错的：
     * "最远"不等于"后排"，它只会让暗影卫往地图另一端飞——
     * 实测里它朝 20 格外的木桩飞过去，把眼前的敌人都放过了。
     */
    const ecos = c.foes.filter((f) => f.hp > 0 && eco(f));
    const goal = ecos.length > 0
      ? ecos.sort((a, b) => dist(a, unit) - dist(b, unit))[0]
      : c.foes.filter((f) => f.hp > 0).sort((a, b) => dist(a, unit) - dist(b, unit))[0];
    if (!goal) {
      return { claim: { actions: acts, reason: '空袭：没有目标' } };
    }

    const gap = dist(unit, goal);
    /* 远了就跳（暗影跳跃是它绕后的手段） */
    if (canStep(c) && gap > range + 4) {
      const jump = bestShadowJump(c, (x, y) => -dist({ x, y }, goal));
      if (jump && dist({ x: jump.x, y: jump.y }, goal) <= gap - 3) {
        acts.push({ type: 'HERO_SKILL', unitId: unit.id, skillId: 'shadow-step', targetX: jump.x, targetY: jump.y });
        return { claim: { actions: acts, reason: '空袭：跳到后排' } };
      }
    }

    const walk = steps(c, Math.max(1, c.def.move))
      .filter((p) => p.d > 0)
      .sort((a, b) => dist(a, goal) - dist(b, goal))[0];
    if (walk && dist(walk, goal) < gap) {
      acts.push({ type: 'MOVE', unitId: unit.id, x: walk.x, y: walk.y });
    }

    return {
      claim: {
        actions: acts,
        reason: ecos.length > 0 ? '空袭：抄产线' : '空袭：绕后',
      },
    };
  },
};

/** 号卫挨了打之后，最近的敌人进到这个距离内才考虑后撤 */
const HORN_RETREAT_RANGE = 3;

/**
 * 号卫：**炮台**。站远了轰，**越不往前凑越好**。
 *
 * `range 6 + splash 2 + move 3`：它的杀伤半径覆盖一大片，
 * 而 `splash 2` 意味着**打得越远、越能罩住多个**。
 *
 * 所以它的走位和别的兵**完全反过来**：**尽量不靠近**。
 *   · 射程内有目标 → **打**（就算敌人贴到脸上也先打——它射程 6，够得着）；
 *   · **挨了打**（血少了）且敌人贴近 → 往后撤一格再继续轰；
 *   · 打不着 → **往前挪到刚好够得着**（不是"越近越好"）。
 */
const HORN_GUARD_AI: UnitAiProfile = {
  id: 'horn-guard-bombard',
  handler: (c: UnitAiCtx): UnitAiResult => {
    const { unit } = c;
    const acts: Action[] = [];
    const range = c.def.range ?? 6;

    /*
     * ── 挨过打才撤（作者 2026-12-01 定）──────────────────────────
     *
     * 一开始写的是"被贴到 3 格内就先撤"，但射程是 6 —— 敌人在 2 格时
     * 明明打得到，它却先跑了，白白少打一轮。号卫的价值就是"能打的时候一直打"。
     *
     * 改成：**只要射程内有目标就先轰；只有真的挨过打（血少了）才考虑后撤**。
     * 这样它能在满血的时候安心输出，被反击了才挪窝。
     */
    const hpNow = unit.hp;
    const maxHp = c.def.maxHp || 1;
    const hurt = hpNow < maxHp;

    /* ① 射程内有目标：挑"周围敌人最多"的那一个打（溅射 2 才不浪费） */
    const inRange = c.foes.filter((f) => f.hp > 0 && dist(f, unit) <= range);
    if (inRange.length > 0) {
      const best = inRange
        .map((f) => ({ f, n: c.foes.filter((o) => o.hp > 0 && dist(o, f) <= 2).length }))
        .sort((a, b) => b.n - a.n || a.f.hp - b.f.hp)[0]!;
      acts.push({ type: 'ATTACK', unitId: unit.id, targetId: best.f.id });
    }

    /*
     * ② **挨过打**、并且身边确实有敌人：后撤一格再轰。
     *
     * 撤的落点要求"离最近的敌人更远"，撤不动就原地接着轰。
     */
    const nearest = nearestFoe(c, unit);
    if (hurt && inRange.length > 0 && nearest <= HORN_RETREAT_RANGE) {
      const tiles = steps(c, Math.max(1, c.def.move)).filter((p) => p.d > 0);
      let best: { x: number; y: number } | null = null;
      let bestNear = nearest;
      for (const p of tiles) {
        const near = Math.min(nearestFoe(c, p), 99);
        if (near > bestNear) {
          bestNear = near;
          best = p;
        }
      }
      if (best) acts.unshift({ type: 'MOVE', unitId: unit.id, x: best.x, y: best.y });
      return { claim: { actions: acts, reason: best ? '挨了打：后撤再轰' : '挨了打但退不动' } };
    }

    /* ③ 打不着：**挪到刚好够得着**，不要凑太近 */
    const goal = c.foes.filter((f) => f.hp > 0).sort((a, b) => dist(a, unit) - dist(b, unit))[0];
    if (goal && dist(unit, goal) > range) {
      const gap = dist(unit, goal);
      const walk = steps(c, Math.max(1, c.def.move))
        .filter((p) => p.d > 0)
        .sort((a, b) => dist(a, goal) - dist(b, goal))[0];
      if (walk && dist(walk, goal) < gap) {
        acts.push({ type: 'MOVE', unitId: unit.id, x: walk.x, y: walk.y });
      }
    }

    return {
      claim: {
        actions: acts,
        reason: inRange.length > 0 ? '炮台：轰一群' : '炮台：找射程',
      },
    };
  },
};

/* ── 三个 profile ───────────────────────────────────────────────── */

/**
 * 黑蝗：**往暗影里钻、离硬手远一点**，专咬甲厚的。
 *
 * 甲厚的单位通常慢、近战——对一只 5 速的飞虫来说是最安全的猎物；
 * 反过来"离攻击力强的远一点"是它唯一的保命本能。
 */
const LOCUST_AI: UnitAiProfile = {
  id: 'locust-swarm',
  handler: (c: UnitAiCtx): UnitAiResult => {
    const { unit } = c;
    const acts: Action[] = [];
    const range = c.def.range ?? 1;

    /*
     * ① 咬近处**甲最厚**的。
     *
     * 它的 `atk` 只有 1、`burst` 3 —— 看上去"打不动甲 14 的黑茧"。
     * 但它是靠「暗蚀」的**真实伤害**打人的（`DAMAGE_STAGE.trueDamage`，
     * 护甲结算之后再扣），所以甲越厚对它越没意义 —— 咬甲厚的不是矛盾，
     * 反而是"专挑别人啃不动的"（作者 2026-12-01 确认）。
     */
    const hard = c.foes
      .filter((f) => f.hp > 0 && dist(f, unit) <= range)
      .sort((a, b) => (c.state.unitTypes[b.type]?.armor ?? 0) - (c.state.unitTypes[a.type]?.armor ?? 0))[0];
    if (hard) acts.push({ type: 'ATTACK', unitId: unit.id, targetId: hard.id });
    // 多次攻击照常重新找目标。已经移动的黑蝗不再搜索必被接管层过滤的落点。
    if (unit.moved) return { claim: { actions: acts, reason: hard ? '咬甲厚的' : '往暗影里钻' } };

    /*
     * ② 走位偏好：**暗影格 + 离打人疼的远 + 离黑茧远**。
     *
     * "离黑茧远一点"是 2026-11-19 作者加的：黑茧旁边是"该结茧的地方"，
     * 一群黑蝗围着一颗茧只会被玩家一发溅射一起清掉——散开才铺得开。
     */
    const tiles = steps(c, Math.max(1, c.def.move)).filter((p) => p.d > 0);
    const cocoons = c.allies.filter((a) => a.type === BLACK_COCOON && a.hp > 0);
    const strong = c.foes.filter((f) => (c.state.unitTypes[f.type]?.atk ?? 0) >= 30);
    let best: { x: number; y: number } | null = null;
    let bestScore = -Infinity;
    for (const p of tiles) {
      const inShadow = inShadowCell(c.state, p.x, p.y, unit.board) ? 6 : 0;
      /*
       * `Math.min(...[])` 是 Infinity —— 没有强敌时 `safe` 会变成 Infinity，
       * 整个打分塌成 Infinity，`best` 挑不出来。封顶 8（超过 8 格"够安全"没区别）。
       */
      const safe = strong.length > 0 ? Math.min(...strong.map((f) => dist(f, p)), 8) : 8;
      const awayCocoon = cocoons.length > 0 ? Math.min(...cocoons.map((k) => dist(k, p)), 6) : 6;
      const score = inShadow + safe * 0.8 + awayCocoon * 0.9;
      if (score > bestScore) {
        bestScore = score;
        best = p;
      }
    }
    if (best) acts.push({ type: 'MOVE', unitId: unit.id, x: best.x, y: best.y });

    return { claim: { actions: acts, reason: hard ? '咬甲厚的' : '往暗影里钻' } };
  },
};

/** 黑茧：不会动，打射程内**最近**的。 */
const COCOON_AI: UnitAiProfile = {
  id: 'cocoon-nearest',
  handler: (c: UnitAiCtx): UnitAiResult => {
    const { unit } = c;
    const range = c.def.range ?? 5;
    const near = c.foes
      .filter((f) => f.hp > 0 && dist(f, unit) <= range)
      .sort((a, b) => dist(a, unit) - dist(b, unit))[0];

    /*
     * 没目标就 `claim` 空动作。
     *
     * 黑茧是**建筑**（`move: 0`），它本来就没法走——但"没法走"不等于
     * "不用管"。返回 `{}` 会让总指挥去处理一个不会动的建筑，
     * 白白占掉一次决策（而且它没有可移动的落点，只会空转）。
     * 用 `claim` 空动作明确表示"这一手我没什么要做的"。
     */
    if (!near) return { claim: { actions: [], reason: '射程内没有目标' } };
    return { claim: { actions: [{ type: 'ATTACK', unitId: unit.id, targetId: near.id }], reason: '打最近的' } };
  },
};

/**
 * 诡异：**双模式状态机**（作者 2026-12-01 定）。
 *
 * ── 两个模式 ────────────────────────────────────────────────────
 *
 * ```
 *   攻击模式 --血 ≤ 50%--> 躲藏模式
 *   躲藏模式 --血 ≥ 90%--> 攻击模式
 * ```
 *
 * | 模式 | 做什么 |
 * |---|---|
 * | **攻击** | 补刀：射程内挑血最少的打 |
 * | **躲藏** | **一次都不出手**，往暗影最深处钻 |
 *
 * ── 为什么躲藏时"绝不能出手"──────────────────────────────────
 *
 * 它带「无形」：`hidden: (c) => !c.self.acted` —— **只要这一回合没出手就是隐形的**，
 * 出手就现形，而且被它打过的敌人会获得「无形凝视」，反过来就打得中它了。
 *
 * 所以"躲藏模式还顺手打一下"是**自毁**：一打就现形、还被人盯上，
 * 那时候它的血已经在 50% 以下，正是最怕被发现的时候。
 * 这也是 `claim` 在这里的真正价值——`add` 打分做不到"这一手绝对不许攻击"。
 *
 * ── 为什么用 90% 而不是 50% 当出战线 ──────────────────────────
 *
 * 两个阈值分开，不会在两线之间来回抖：
 * 掉到 50% 躲进去之后，要回满到 90% 才出来。
 * 靠「暗影呼吸」+ 时间慢慢回复，玩家有几回合窗口去追它——
 * 追进去能杀，追不动就让它在黑雾里养回来。
 */

/** 躲进暗影的阈值：血量掉到这个比例就切躲藏模式 */
const HIDE_ENTER_HP = 0.5;
/** 出战的阈值：躲藏中血量回到这个比例才出来（和上面拉开距离，避免来回抖） */
const HUNT_ENTER_HP = 0.9;

const UNNAMABLE_AI: UnitAiProfile = {
  id: 'unnamable-stalk',
  handler: (c: UnitAiCtx): UnitAiResult => {
    const { unit } = c;

    const maxHp = c.def.maxHp || 1;
    const ratio = Math.max(0, Math.min(1, unit.hp / maxHp));

    /*
     * ── 状态机：存档在 `custom.phase` ───────────────────────────
     *
     * 为什么不从血量推：两个阈值（50 / 90）之间有 50%~90% 这一大段重叠区，
     * 光看血量分不清"刚躲进去还没回上来"和"已经回够了该出来了"。
     * 必须记住它当前在哪个模式（和仙帝、骨系是同一套做法）。
     */
    const raw = unit.custom?.phase;
    let phase: 'hunt' | 'hide' = raw === 'hide' || raw === 'hunt' ? raw : 'hunt';

    if (phase === 'hunt' && ratio <= HIDE_ENTER_HP) phase = 'hide';
    if (phase === 'hide' && ratio >= HUNT_ENTER_HP) phase = 'hunt';

    /* 写回（`custom` 不可变，换新的一份） */
    if (unit.custom?.phase !== phase) {
      unit.custom = { ...(unit.custom ?? {}), phase };
    }

    /* ── 躲藏模式：只做一件事——钻暗影最深处。**绝不出手** ──────── */
    if (phase === 'hide') {
      const deep = deepestShadow(c.state, unit);
      const acts: Action[] = [];
      if (deep && (deep.x !== unit.x || deep.y !== unit.y)) {
        const gap = dist(unit, deep);
        /* 远了就跳（它带暗影跳跃），近了就走——"打完就消失"的观感 */
        if (canStep(c) && gap > Math.max(1, c.def.move) + 2) {
          acts.push({ type: 'HERO_SKILL', unitId: unit.id, skillId: 'shadow-step', targetX: deep.x, targetY: deep.y });
        } else {
          const walk = steps(c, Math.max(1, c.def.move))
            .filter((p) => p.d > 0)
            .sort((a, b) => dist(a, deep) - dist(b, deep))[0];
          if (walk && dist(walk, deep) < gap) {
            acts.push({ type: 'MOVE', unitId: unit.id, x: walk.x, y: walk.y });
          }
        }
      }
      /*
       * 已经在最深处、或者没有暗影可选 → 空动作，原地待着。
       *
       * 这一步**必须返回 `claim` 而不是 `{}`**：`{}` 等于"我没意见"，
       * 总指挥会接手让它去打人——一打就现形，而且它这会儿正是残血。
       */
      return { claim: { actions: acts, reason: `躲藏：血 ${Math.round(ratio * 100)}%` } };
    }

    /* ── 攻击模式：补刀，没有目标就沉回暗影里 ──────────────────── */
    const acts: Action[] = [];
    const range = c.def.range ?? 3;

    const prey = c.foes
      .filter((f) => f.hp > 0 && dist(f, unit) <= range)
      .sort((a, b) => a.hp - b.hp)[0];
    if (prey) acts.push({ type: 'ATTACK', unitId: unit.id, targetId: prey.id });

    const deep = deepestShadow(c.state, unit);
    if (deep && (deep.x !== unit.x || deep.y !== unit.y)) {
      const gap = dist(unit, deep);
      if (canStep(c) && gap > Math.max(1, c.def.move) + 2) {
        acts.push({ type: 'HERO_SKILL', unitId: unit.id, skillId: 'shadow-step', targetX: deep.x, targetY: deep.y });
      } else {
        const walk = steps(c, Math.max(1, c.def.move))
          .filter((p) => p.d > 0)
          .sort((a, b) => dist(a, deep) - dist(b, deep))[0];
        if (walk && dist(walk, deep) < gap) {
          acts.push({ type: 'MOVE', unitId: unit.id, x: walk.x, y: walk.y });
        }
      }
    }

    return { claim: { actions: acts, reason: `游猎：血 ${Math.round(ratio * 100)}%` } };
  },
};

/* ── 骨系行为 ───────────────────────────────────────────────────── */

/**
 * 骸骨：**去找血肉**，找不到就去找最虚的敌人。
 *
 * 它自己不会变强——它只是在找一副能装下自己的躯壳。所以"吞血肉变尸骸"
 * 是它的全部目标，打人只是顺手。
 */
/**
 * 骸骨：**去找血肉**，找不到就去找最虚的敌人。
 *
 * 它自己不会变强——它只是在找一副能装下自己的躯壳。所以"吞血肉变尸骸"
 * 是它的全部目标，打人只是顺手。
 *
 * ── 为什么用 `claim`（2026-12-01 作者定）────────────────────────
 *
 * 因为它有一个 `add` 表达不了的硬要求：**凝结期必须站着不动**。
 *
 * 吞下血肉之后它进入"凝结"，下一个回合结束时如果**没动过**才变成尸骸。
 * 以前这里只写 `return {}`（不主动提动作），看起来像"不动"，其实只是
 * "我没意见"——总指挥照样可以把它派走，**一被派走变形链就断了**。
 * 玩家看到的是"它正在凝聚"，下一秒它却跑了，观感很怪，而且从此再也变不成。
 *
 * `claim` 的含义是"这个兵归我"，AI 一个字都不许提。这才是"锁死"。
 *
 * ── 三个模式 ────────────────────────────────────────────────────
 *
 *   · `forming`（`custom.formTo` 已写）→ 接管 + 空动作，一步都不许走；
 *   · 其余 → 接管 + 自己排好的动作（打人、朝血肉走）。
 *
 * 也就是说骸骨**永远接管**：它的行为从头到尾都只由这一份逻辑决定。
 */
const BONE_SKELETON_AI: UnitAiProfile = {
  id: 'bone-seek-flesh',
  handler: (c: UnitAiCtx): UnitAiResult => {
    const { unit } = c;

    /* ── 凝结中：锁死，一步都不许走 ──────────────────────────────
     *
     * 这是"变形链不断"的唯一保证。返回空数组 = 接管了但原地不动，
     * 和"没接管"（`undefined`）是两件事——后者会让 AI 接手。
     */
    if (typeof unit.custom?.formTo === 'string') {
      return { claim: { actions: [], reason: '凝结中：原地不动，等变形' } };
    }

    const acts: Action[] = [];
    const range = c.def.range ?? 1;

    /* 打得到的先打（顺手的事） */
    const prey = c.foes.filter((f) => f.hp > 0 && dist(f, unit) <= range).sort((a, b) => a.hp - b.hp)[0];
    if (prey) acts.push({ type: 'ATTACK', unitId: unit.id, targetId: prey.id });

    /* 目标：血肉优先；没有血肉就找血最少的敌人 */
    const flesh = c.allies.filter((a) => a.type === FLESH && a.hp > 0);
    const targets = flesh.length > 0 ? flesh : c.foes.filter((f) => f.hp > 0);
    const goal = targets.sort((a, b) => dist(a, unit) - dist(b, unit) || a.hp - b.hp)[0];

    if (goal) {
      const walk = steps(c, Math.max(1, c.def.move))
        .filter((p) => p.d > 0)
        .sort((a, b) => dist(a, goal) - dist(b, goal))[0];
      if (walk && dist(walk, goal) < dist(unit, goal)) {
        acts.push({ type: 'MOVE', unitId: unit.id, x: walk.x, y: walk.y });
      }
    }

    return {
      claim: {
        actions: acts,
        reason: goal ? `寻躯：朝${goal.type === FLESH ? '血肉' : '敌人'}去` : '寻躯：没有目标',
      },
    };
  },
};

/**
 * 尸骸：**朝暗影去**，够不着就不动。
 *
 * 它只在有暗影可吞的时候才有目标（吞了变不详）；没有暗影就原地待着——
 * 一具拼起来的东西没有"巡逻"这种想法。
 */
/**
 * 尸骸：**朝暗影去**，够不着就不动。
 *
 * 它只在有暗影可吞的时候才有目标（吞了变不详）；没有暗影就原地待着——
 * 一具拼起来的东西没有"巡逻"这种想法。
 *
 * 和骸骨一样走 `claim`：**凝结期必须锁死**（理由见骸骨那段）。
 * 区别是它平时本来就不爱动，所以"没暗影"时返回空动作也是常态，不是异常。
 */
const BONE_CORPSE_AI: UnitAiProfile = {
  id: 'corpse-toward-shade',
  handler: (c: UnitAiCtx): UnitAiResult => {
    const { unit } = c;

    /* 凝结中（吞了暗影、等变形）：锁死 */
    if (typeof unit.custom?.formTo === 'string') {
      return { claim: { actions: [], reason: '凝结中：原地不动，等变形' } };
    }

    const acts: Action[] = [];
    const range = c.def.range ?? 3;

    /* 打得到的先打：挑攻击力最高的（"威胁最大"） */
    const scary = c.foes
      .filter((f) => f.hp > 0 && dist(f, unit) <= range)
      .sort((a, b) => (c.state.unitTypes[b.type]?.atk ?? 0) - (c.state.unitTypes[a.type]?.atk ?? 0))[0];
    if (scary) acts.push({ type: 'ATTACK', unitId: unit.id, targetId: scary.id });

    /* 目标：暗影。没有就停手（一具拼装物不会自己去找人） */
    const shades = c.allies.filter((a) => a.type === SHADE && a.hp > 0);
    const goal = shades.sort((a, b) => dist(a, unit) - dist(b, unit))[0];

    if (goal) {
      const walk = steps(c, Math.max(1, c.def.move))
        .filter((p) => p.d > 0)
        .sort((a, b) => dist(a, goal) - dist(b, goal))[0];
      if (walk && dist(walk, goal) < dist(unit, goal)) {
        acts.push({ type: 'MOVE', unitId: unit.id, x: walk.x, y: walk.y });
      }
    }

    return {
      claim: {
        actions: acts,
        reason: goal ? '复苏：朝暗影去' : '复苏：没有暗影，停手',
      },
    };
  },
};

/**
 * 不详：**朝尸骸仙帝去，但不贴上去**；看不见仙帝就沉进暗影最深处。
 *
 * "不贴上去"是它的性格：那些碎块想合回仙帝身上，又不敢真的回去。
 * 所以到 4 格就停手，只在射程里挑护甲最厚的打——它想找一副最硬的壳。
 */
/**
 * 不详：**朝尸骸仙帝去，但不贴上去**；看不见仙帝就沉进暗影最深处。
 *
 * "不贴上去"是它的性格：那些碎块想合回仙帝身上，又不敢真的回去。
 * 所以到 4 格就停手，只在射程里挑护甲最厚的打——它想找一副最硬的壳。
 *
 * ── 为什么走 `claim`（2026-12-01 作者定）────────────────────────
 *
 * 它是"怪异"，设计上**AI 管不了**。以前靠 `add` 加分（190 × 自主分 1.0），
 * 分数虽然高，但终究是"参与排序"——总指挥哪天给个更高分的动作，它就走了。
 * `claim` 才是"它说了算"。
 *
 * ── "站着不动"是设计如此（作者 2026-12-01 确认）─────────────────
 *
 * 没有仙帝、也没有暗影时它**一步不动**，哪怕敌人就在射程外。
 * 那些碎块没有"巡逻"这种念头——找不到自己要找的东西，它就停在那儿。
 * 这不是兜底漏了，是本来的意思。
 */
const BONE_UNNAMED_AI: UnitAiProfile = {
  id: 'unnamed-toward-emperor',
  handler: (c: UnitAiCtx): UnitAiResult => {
    const { unit } = c;
    const acts: Action[] = [];
    const range = c.def.range ?? 3;

    /* 打得到的先打：挑护甲最厚的（想找一副最硬的壳） */
    const hard = c.foes
      .filter((f) => f.hp > 0 && dist(f, unit) <= range)
      .sort(
        (a, b) =>
          (c.state.unitTypes[b.type]?.armor ?? 0) - (c.state.unitTypes[a.type]?.armor ?? 0) || a.hp - b.hp,
      )[0];
    if (hard) acts.push({ type: 'ATTACK', unitId: unit.id, targetId: hard.id });

    /* 目标：仙帝（>4 格才靠近）；没有仙帝就沉进暗影最深处 */
    const emperor = c.allies.find((a) => isEmperor(c.state, a) && a.hp > 0);
    let goal: { x: number; y: number } | null = null;
    if (emperor) {
      if (dist(emperor, unit) > 4) goal = emperor;
    } else {
      goal = deepestShadow(c.state, unit);
    }
    if (goal && !(goal.x === unit.x && goal.y === unit.y)) {
      const walk = steps(c, Math.max(1, c.def.move))
        .filter((p) => p.d > 0)
        .sort((a, b) => dist(a, goal!) - dist(b, goal!))[0];
      if (walk && dist(walk, goal) < dist(unit, goal)) {
        acts.push({ type: 'MOVE', unitId: unit.id, x: walk.x, y: walk.y });
      }
    }

    return {
      claim: {
        actions: acts,
        reason: goal ? (emperor ? '朝仙帝去' : '沉进暗影') : emperor ? '已到仙帝 4 格内，停手' : '无目标，停着',
      },
    };
  },
};

/* ══════════════════════════════════════════════════════════════════
 * 五、扩展本体
 * ══════════════════════════════════════════════════════════════════ */

/*
 * 把本包的词条登记进本地表。
 *
 * 为什么不查全局注册表（`abilityById`）：那是 `ability-registry.ts`，它在初始化时
 * 要遍历 EXPANSIONS，而 EXPANSIONS 正在导入这个文件——同一个循环依赖坑（见 unit-ai）。
 * 本包的面板只印自己的词条，本地表够用。
 */

/* ══════════════════════════════════════════════════════════════════
 * 身份能力：这个包里的兵**是什么**，用能力声明，判定查能力（不按兵种 id）
 * ══════════════════════════════════════════════════════════════════ */

/** 「尸骸仙帝」：本包的 boss。出山/回巢、寿元耗尽的遗言、面板状态都靠它认。 */
const CORPSE_EMPEROR: AbilityDef = {
  id: 'corpse-emperor',
  name: '尸骸仙帝',
  summary: '黑暗动乱的源头：寿元将尽时出山，缺食物时连自己人一起吃。',
  group: 'support',
};

/** 「沉眠地」：仙帝歇脚的地方。判「在不在沉眠地附近」、以及吞噬的黑名单都靠它认。 */
const SLUMBER_SITE: AbilityDef = {
  id: 'slumber-site',
  name: '沉眠地',
  summary: '仙帝歇脚的建筑：在它附近衰老减半；它不能被吞噬。',
  group: 'support',
};

/** 「不可吞噬」：骨灰罐 / 成帝碑 / 沉眠地——仙帝自己的来历，不能当食物。 */
const NOT_DEVOURABLE: AbilityDef = {
  id: 'not-devourable',
  name: '不可吞噬',
  summary: '仙帝自己的来历（骨灰罐 / 成帝碑 / 沉眠地），吞噬不能拿它当食物。',
  group: 'support',
};

/** 「裔系」：仙帝的子嗣一脉（眷属 / 后裔 / 子嗣）。血医护着它们。 */
const HEIR_KIN: AbilityDef = {
  id: 'heir-kin',
  name: '裔系',
  summary: '仙帝的子嗣一脉：血医会把它们和仙帝一起当作该护着的人。',
  group: 'support',
};


for (const a of [
  SHADOW_POSSESS,
  SHADOW_SPAWN,
  BLOOD_CLOT,
  BLOOD_SIPHON,
  BLOOD_INFECT,
  BLOOD_GROW,
  BONE_SEEK,
  BONE_REVIVE,
  BONE_AIRBORNE,
  BONE_ASSEMBLE,
  BONE_TRANSMUTE,
  BONE_DISSOLVE,
  LOCUST_BREED,
  LOCUST_COCOON,
  COCOON_ASCEND,
  UNNAMABLE_FORM,
  SHADOW_BREATH,
  BREAK_LINEAGE,
  DULL_WIT,
  LEAVE_FOOD,
  SHADOW_DRIVE,
  WRECK_REVIVE,
  WEAKEN_CRY,
  PUPPET_CRAFT,
  SHADOW_STALK,
  SOUL_HOOK,
  BLOOD_AURA,
  HEIR_WITHDRAW,
  SCORN_CITY,
  KINDRED_CONVERT,
  DESCEND_KINDLE,
  OFFSPRING_BEAR,
  TRANSCEND,
  KNOWLEDGE_POLLUTION,
  DARK_SOURCE,
  LINEAGE_WELL,
  SWIFT_AGING,
  EMPEROR_CYCLE,
  CORPSE_EMPEROR,
  SLUMBER_SITE,
  NOT_DEVOURABLE,
  HEIR_KIN,
  /*
   * 「衰败」那条也必须进这张表，否则**面板上什么都不显示**（它是新加的能力，
   * 忘了登记，2026-12-01 实测发现的）。
   *
   * 用 `DECAY_OF` 展开而不是手写 `decay-3 / decay-4 / decay-5`：
   * 以后调 n 只改那张口径表，这里自动跟上。
   *
   * 注：这张表本质上是"本包能力 id → 定义"的索引，和扩展注册的
   * `abilities` 数组是两份要同步的清单。现在靠这行展开保证衰败不会漏。
   */
  ...[...new Set(Object.values(DECAY_OF))].map(decayAbility),
]) {
  PACK_ABILITIES.set(a.id, a);
}

/**
 * 规则书里那张关系图（2026-12-01 换成作者自己画的）。
 *
 * ── 为什么放弃手画 SVG ────────────────────────────────────────
 *
 * 前后画了四版，每一版都有"方向反了 / 线穿框 / 漏了召唤关系"的毛病。
 * 根因是**这张图有跨层回连**（成帝碑 → 不详、黑茧 → 影主/血核），
 * 自动排布会把线横穿好几列，手工算坐标永远调不干净。
 *
 * 所以改成：**作者在 XMind 里摆好，导出 PNG，这里内联 base64。**
 * 源文件在 `docs/dark-turmoil-call-tree.xmind`（改关系改那个）。
 *
 * ── 为什么内联 base64 而不是引一张图片文件 ────────────────────
 *
 * 规则书要**单文件分发、能打印、能离线打开**（见 `Expansion.manualDiagram`
 * 的约定）。外部 `<img src="...">` 一拷走就裂了。
 *
 * 图片本身：1000px 宽 PNG（原图 1966px 缩到一半，文字仍清晰），
 * 裁掉了 XMind 免费版底部的 "Presented with xmind" 水印。
 */
/** 上面那张图的 base64。单独一个常量，免得把一大坨字串塞进上面的注释中间 */
const TURMOIL_DIAGRAM_B64 =
  'iVBORw0KGgoAAAANSUhEUgAAA+gAAAOPCAYAAABYUusGAAAABGdBTUEAALGPC/xhBQAAACBjSFJNAAB6JgAAgIQAAPoAAACA6AAA' +
  'dTAAAOpgAAA6mAAAF3CculE8AAAAeGVYSWZNTQAqAAAACAAEARoABQAAAAEAAAA+ARsABQAAAAEAAABGASgAAwAAAAEAAgAAh2kA' +
  'BAAAAAEAAABOAAAAAAAAAJAAAAABAAAAkAAAAAEAA6ABAAMAAAABAAEAAKACAAQAAAABAAAD6KADAAQAAAABAAADjwAAAADhtJxb' +
  'AAAACXBIWXMAABYlAAAWJQFJUiTwAAACnWlUWHRYTUw6Y29tLmFkb2JlLnhtcAAAAAAAPHg6eG1wbWV0YSB4bWxuczp4PSJhZG9i' +
  'ZTpuczptZXRhLyIgeDp4bXB0az0iWE1QIENvcmUgNi4wLjAiPgogICA8cmRmOlJERiB4bWxuczpyZGY9Imh0dHA6Ly93d3cudzMu' +
  'b3JnLzE5OTkvMDIvMjItcmRmLXN5bnRheC1ucyMiPgogICAgICA8cmRmOkRlc2NyaXB0aW9uIHJkZjphYm91dD0iIgogICAgICAg' +
  'ICAgICB4bWxuczp0aWZmPSJodHRwOi8vbnMuYWRvYmUuY29tL3RpZmYvMS4wLyIKICAgICAgICAgICAgeG1sbnM6ZXhpZj0iaHR0' +
  'cDovL25zLmFkb2JlLmNvbS9leGlmLzEuMC8iPgogICAgICAgICA8dGlmZjpYUmVzb2x1dGlvbj4xNDQ8L3RpZmY6WFJlc29sdXRp' +
  'b24+CiAgICAgICAgIDx0aWZmOllSZXNvbHV0aW9uPjE0NDwvdGlmZjpZUmVzb2x1dGlvbj4KICAgICAgICAgPHRpZmY6UmVzb2x1' +
  'dGlvblVuaXQ+MjwvdGlmZjpSZXNvbHV0aW9uVW5pdD4KICAgICAgICAgPGV4aWY6UGl4ZWxZRGltZW5zaW9uPjk1MTwvZXhpZjpQ' +
  'aXhlbFlEaW1lbnNpb24+CiAgICAgICAgIDxleGlmOlBpeGVsWERpbWVuc2lvbj4xMDAwPC9leGlmOlBpeGVsWERpbWVuc2lvbj4K' +
  'ICAgICAgICAgPGV4aWY6Q29sb3JTcGFjZT4xPC9leGlmOkNvbG9yU3BhY2U+CiAgICAgIDwvcmRmOkRlc2NyaXB0aW9uPgogICA8' +
  'L3JkZjpSREY+CjwveDp4bXBtZXRhPgrBk18+AABAAElEQVR4AeydB3xUVdrGn/SQXkhISEgIvddQQpOmIogo2Huv4NrQtXyr636r' +
  'a0PXsq7ls3dRRAFBQKX33nsqSUhI7/V73wMTAgRIQsok8xx/Q2bu3HLO/17n3ue8za5cGthIgARIgARIgARIgARIgARIgARIgAQa' +
  'lYB9ox6dBycBEiABEiABEiABEiABEiABEiABEjAEKNB5IZAACZAACZAACZAACZAACZAACZCAFRCgQLeCk8AukAAJkAAJkAAJkAAJ' +
  'kAAJkAAJkAAFOq8BEiABEiABEiABEiABEiABEiABErACAhToVnAS2AUSIAESIAESIAESIAESIAESIAESoEDnNUACJEACJEACJEAC' +
  'JEACJEACJEACVkCAAt0KTgK7QAIkQAIkQAIkQAIkQAIkQAIkQAIU6LwGSIAESIAESIAESIAESIAESIAESMAKCFCgW8FJYBdIgARI' +
  'gARIgARIgARIgARIgARIgAKd1wAJkAAJkAAJkAAJkAAJkAAJkAAJWAEBCnQrOAnsAgmQAAmQAAmQAAmQAAmQAAmQAAlQoPMaIAES' +
  'IAESIAESIAESIAESIAESIAErIECBbgUngV0gARIgARIgARIgARIgARIgARIgAQp0XgMkQAIkQAIkQAIkQAIkQAIkQAIkYAUEKNCt' +
  '4CSwCyRAAiRAAiRAAiRAAiRAAiRAAiRAgc5rgARIgARIgARIgARIgARIgARIgASsgAAFuhWcBHaBBEiABEiABEiABEiABEiABEiA' +
  'BCjQeQ2QAAmQAAmQAAmQAAmQAAmQAAmQgBUQoEC3gpPALpAACZAACZAACZAACZAACZAACZAABTqvARIgARIgARIgARIgARIgARIg' +
  'ARKwAgIU6FZwEtgFEiABEiABEiABEiABEiABEiABEqBA5zVAAiRAAiRAAiRAAiRAAiRAAiRAAlZAgALdCk4Cu0ACJEACJEACJEAC' +
  'JEACJEACJEACFOi8BkiABEiABEiABEiABEiABEiABEjACghQoFvBSWAXSIAESIAESIAESIAESIAESIAESIACndcACZAACZAACZAA' +
  'CZAACZAACZAACVgBAQp0KzgJ7AIJkAAJkAAJkAAJkAAJkAAJkAAJUKDzGiABEiABEiABEiABEiABEiABEiABKyBAgW4FJ4FdIAES' +
  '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' +
  '4CwR+O/WTUhnFmFabDyuTuyv0fMWuB3/S93iC32pCCgCioAi0DYI7Kuuwsp9OdhdcQA3D0iFNxlKh4VH4Q9jJqFPYBAGBIVpxLxt' +
  'oNZWToFAaW2NcdB9XN1+sIUbpW2cKfekKe4/gEY/6AIInE39dxeAoUsMUefaeqZZoudvbko3HCg3DxyOaJ/u1tM5K+iJOuhWMAna' +
  'BUVAEbBPBIQAbs3+PLy3PQOLd+9EGZm0x1E6LZX65T500q/tO/C4emD7REFHZQ0IeDq7ol9IOOKod36ihfbuC1dqI3cPiTjxK32v' +
  'CNg1AkKOJpJj4rgpQZr9TrXI18kcu0iJj9SUqXUqAsKJ8nrmOuwsKsDYngmYHNezU/tjjQdXB90aZ0X7pAgoAjaNgKSvZxYXGmb2' +
  'L7K2GiK4JL8AzOyVBC+XFhJXeqNg0/NsS52fGBOHMHcP9A4M/kG3g3slIohlFg50VNQUga6EgOh/BwYGoqqqCqWlpUYD/GRa5F0J' +
  'E3sbq0jMFRQUoKGhAeHh4UYL3t7GaGvjqacaQUZxEUJ9fHB7ygj4niSzy9bG1Nb91V/jtkZU21MEFIEui4AI5Uja1pzdWZi9cxtW' +
  '789Ft8Pd8KM+/XB5YjKGM609xMOry+KjA+88BBL9gyCPk1k3B0c08ea1rrIarl7ecGyhk36y7fUzRcBeEPBm5ojofy9ZsgQ7d+5E' +
  'XFycvQxNx9ECgczMTNTW1hpNeouWfIuv9WUHI+BBctLrkwdhZEQUJsX06uCj28bh1EG3jXnSXioCioANIFB8sAazVizEt4yaVzOK' +
  'nhYRjYmMTM6IT0BPRtDVFIHOQEAWjnaWl6KM52e8fyACGUk/zpqbkLdpLQ7k56D3mAvhGXByR/64ffSNImAHCEjKc3JyMubOnYv5' +
  '8+dj/PjxJgVaa5XtYHI5BAcHB5SXl2Pp0qUmcp6WlmYfA7PhURzivZEbyUmn90xEdX39cVmFNjysNu+6Q5u3qA0qAoqAItCFEKij' +
  'dFUDHRyx5sPNWFuQjzAvL9wzYiweIQncLYOGqnPehc4HaxyqVFy+vy0Djyycg3UF+37YxW4OKKQO7e61y3GgIO+H3+snioAdIzBt' +
  '2jSEhITg22+/RXp6unHktE7Z9idc5tCZkdo5c+Zg+fLlSElJwdixY21/YDY8gi2lRXhp7UqsL9xv5D69uUCmdnIE1EE/OS76qSKg' +
  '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' +
  '/vzzz5sJJ3l9662MGabgPp4FXUJDpG3YsAHr1q0zgl0EvhxDEizKd0MmwMQzRUT+vHnzaIntbrbR/1qOwLp1G3Dr7Xdh+PBhuPWm' +
  '6/Dzz3Oxas0aPPPUzKM6lZaeYcbdYl5Yt24jEjkR40brdjmt7SLA8/Jyee3k4euvZmELr08R599+9wMnaBLh7EILOVt2dg5mPPQY' +
  'PSwyEd6uHcRt/plnX6QlvhQREeH87d1vvC9+mjMHaWnpe4ySTgAAQABJREFUyC8oxLw53x/VF32jBGojoAK9Njr6mRJQAkpACSgB' +
  'GyMgFj4ph/bJJ58Y119L9x944AFTIu3MM8801kYRKPKwWB7F6iiWzMzMTLOsU6dOxp1dsriLcBHXebFg/vTTT6irS7Ll2PqsBKoT' +
  'kBALKeMnE0ljxowxFm6xjLej2BHR27NnTyOq5XoTrw65pqWJiJdJpbfffttco3LNyjIR77Jcmqzr5eVVde2L5Vsmmj7//HNjWd+6' +
  'dauZtJJrv3qyRLG8S0JEsZiLYPvzzz8hkwOSx0GufxH3YsmXyYHzzjvPrCdeJ1IRQdztNWmiwd8i/+2M343evXriWQpyGbv3PvoE' +
  'gwf2N+MrYjqEMefSHGkRl0Ryltw5i+hpNG/+AsTvjEdY2zCu1wYdo6M4UdSe1+eDuH/Gw+jatTNuuvE63PGPuw+7wnM/z7/4KiTe' +
  'PTQ42EwKybWTQbH+jztvwbixo3HzrXchmPt65IH7eQ2txT33P8yttCmBuhNQgV53VrqmElACSkAJKAGrJzBkyBDj2itWR4nNlbZy' +
  '5UojrEW4S5MbymObuBZL9vfw8HBTN13qn3/xxRd45ZVXsJcJl8R6LtngRVhJRveuXbseuwt9rwTqREBK/InHxkMPPWRK/Um8uIRa' +
  'iNiW3AkisoIpfkSgi6eHLJdtnnrqKVNBQEoBSoUCEcfSRGyLp4g0Ee3Vm4h5EeVSKlAs9uL6LkJcvEhkEsryXZBnEfaSj6FLly7G' +
  'sv/OO+/gyiuvNN8D2YfErkssu1jRpU+y/jPPPGP6Lt8NbS1D4IypkzFh3BiTOX358lXYsX0nXn7xGaxYuQovvPQaPvnwHeMBZLQ5' +
  'x9nZ+XA4xFVXXIaJp47HmdMuxD33/gP9+/bB1thtmPX9bMx44FGsXrsBKUz0lpy8Dxs3bcaI4YdDe+jsjofuvwevvP6WCY2Qs64s' +
  'r8CePUmMRd9tLPByPe6i50XCnkS6yZdyC21KoO4E/qoVUPdtdE0loASamYDcOFhuIpr50DZ/OOVm80OoJ1BPAiJu3JnsSJpYx8Wi' +
  'KKJ64sSJVe64sk71JpZEcQmWJFliCRQBI27Cso1YDQ+XIyo2Al0mAMRNWASONiVwMgQCAwNZumqwmTSSpINiURcxLJNKch2K4JZm' +
  'mWCS1xKLLiUA5VqdQ9dhyzrymcULRF5XXy7v//Wvf9HtOMJ4lcgxX331VUTRHX748OF48803TUy6uNTLQ8S2iG/Z3x9//GHWletd' +
  'KhuI5VxyOoilXuLVpR8fffSRiYeXbbS1HAGJJQ8ObmOul1defxPjJ4xG547R6M8wCXEx//iTL0znyllmVkrDWkqlBQYGGHf1dmFt' +
  'kZqSii+//M4kfZs5k5bzmC6MKT+IPr17Mo9HN5w2YTwmTzzV7Oeu22/G5Kmn8To4nJxQ9tezV3cm41yCZ5lMbtu27dj851Y8/8Jr' +
  'dLefhx7duh91jbYcKT2yrRBQC7qtjJT2064JyM20i1gHypiBVKaAtdVOgDd3Tlm5qOQNlNyIWSwrtW+knyqB1kVALIly7UvmaSm9' +
  'JgnepEkCObFGijVQLIDSJAGcCKPQ0FATZyviW1yPRYiLJX0N4zllskssnTNmzMBvv/2m3ytDTv87GQLiGi5J2OQhruTiIr506VLj' +
  'pXE8sSuCWDw4Lr30UvMsVnFpIqQlLENK/snn0uS6l+vbItTFI+Tpp58213VISIhZJ5Fx5ZKXYfv27VWT33JtS84GsYxLrLlUO5DS' +
  'hBKv/o9//ANnnHGGmcCSz2Wy4I477jAu8BIyIttpa3kC37PE2nrGlb/3Dr0l4rbz+kqGp5c3XnrtDVzIMmfi3s7AHv52uVZ1dtGS' +
  'ZYiJ6cqwih6465/3MJngJTj7zNPxxFPPGcF/8OAhdOveFbHb4pDF30xpcq2VUbyLJV2uM7me3egRcslFF3JCcwTOm/5/OOuMqbjs' +
  '/y7mGhVwdXHlw6XqmPpCCZyIgAr0ExHSz5WAFRCQmwpPH9bhLCwA/xJIIJ74qFpBz6y0C/QNcuBNmyR3EYtgdeuKlfZYu6UEGpWA' +
  '3DT27du3yhV35syZxm1XRPa3336L3bt34+KLL+aNaYw5riwXa7nEn4tF86abbjKiRISTuPzGxcWZLNiycvv27c224nqsTQmcDAER' +
  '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' +
  'G3qemARIgARIgARIgARIgARIgAROj4AKXIvI1fhzW7KO12Zk1gsKtdnP0balQHe0GeV4SIAESIAESIAESIAESIAEGiwBCl37nvrD' +
  'gQn2PQ72ngRIgARIgARIgARIgARIgARIgATsmgAFul1PHztPAiRAAiRAAiRAAiRAAiRAAiTgKAQo0B1lJjkOEiABEiABEiABEiAB' +
  'EiABEiABuyZAgW7X08fOkwAJkAAJkAAJkAAJkAAJkAAJOAoBCnRHmUmOgwRIgARIgARIgARIgARIgARIwK4JUKDb9fSx8yRAAiRA' +
  'AiRAAiRAAiRAAiRAAo5CgALdUWaS4yABEiABEiABEiABEiABEiABErBrAhTodj197DwJkAAJkAAJkAAJkAAJkAAJkICjEKBAd5SZ' +
  '5DhIgARIgARIgARIgARIgARIgATsmgAFul1PHztPAiRAAiRAAiRAAiRAAiRAAiTgKAQo0B1lJjkOEiABEiABEiABEiABEiABEiAB' +
  'uyZAgW7X08fOkwAJkAAJkAAJkAAJkAAJkAAJOAoBCnRHmUmOgwRIgARIgARIgARIgARIgARIwK4JUKDb9fSx8yRAAiRAAiRAAiRA' +
  'AiRAAiRAAo5CgALdUWaS4yABEiABEiABEiABEiABEkBubi6ysrNJggTskoCrXfaanSYBEiABEiABEiABEiABEiCBYxC4694HEBkR' +
  'gWeeeuwYn1a+VVpaildeexObNm85tI0TXF2dUVZajgr5z7qVlpRgzOhRuPyyS6zf5nMSqBMCFOh1gpUHJQESIAESIAESIAESIAES' +
  'OBsESkRAq+DWlpp6ALNnz8djjz6IwsJCVBitXSm4XV3d4OZWKX9KS8vwy+Tf0DI2Bu3atUV5eTl27EhA8+bN4OnpUa3bJSWlCAsP' +
  'rfYeX5BAXRGgQK8rsjwuCZAACZAACZAACZAACZBAnRN49/0P8cOkyUZY5+bk4WB6Gt7/8BN8890Pcm4V504i1ovEAn4xbv/XzVX9' +
  'cXFxxhVXXIZh5wzGpk1bMP66m3DfPXegZcuYqm0sT1xdKZssLPhYtwQYg163fHl0EiABEiABEiABEiABEiCBOiSwect2ODs74bpr' +
  'roKnlyf69+2Nu+64BWr5rqjQ96+GfIyNm7Ye0Qt5U0zsbm5uePU/b2PHzgRMeOARXHLpVfJzNcZdfg0uvPgKTPrxF7i4uByxL1+S' +
  'QN0Q4FJQ3XDlUUmABEiABEiABEiABEiABM4CAXVPb9smHpeOuwjzFyyEh6cXxl1yMebMWwh3cWm/7NKLME/eLyurdIO37pKTszNe' +
  'ff0tLFi4EP97+z8ICg7E08+9iE4dOmDsmJFG5LeRY7ORwNkiQIF+tkjzPCRAAiRAAiRAAiRAAiRAAnVCQC3lagnXRydxa9dY8wqx' +
  'jsv/5n3zxEks5tWaE8rLyowV/YnHHjUu8E6yzSuvvoEunTvg3HOGmK31OGWyHa3o1eDxRR0RoECvI7A8LAmQAAmQAAmQAAmQAAmQ' +
  'wNkiUJkITmPOLc9OdmbV60XFxVi4aAmS9u7Fu+99CBXoW7duQ3JyCj7/4huUV5QbK/qLE5/G8HOHnuyQ/JwETpsABfppI+QBSIAE' +
  'SIAESIAESIAESIAE7I2AWtddJVHcQw/eC00up/Hrv0yeiv0pKfi/m65He8nu7uHhgaKiQnTp1NHehsf+2ikBJomz04ljt0mABEiA' +
  'BEiABEiABEiABE6HQAWcJPlbzx49MHToIHh5eWH6jBm4eOxoiUlfhI8++hQ+Pl44Z+hgBAcHnc6JuC8J1JgABXqNUXFDEiABEiAB' +
  'EiABEiABEiABRyKgEetbxKVdE8NdctnV6NO7N57490N44bmnERoWIu+Nx3MTX0Z2drYjDZtjsWECdHG34clh10iABEiABEiABEiA' +
  'BEiABE5MQOPGK+udS8VzeV75+vjPDx/NWcqvOeF/736AjRs34flnHxPr+YXGkt64cWO89MJzJlHca/95CxdfdCH0PTYSqGsCFOh1' +
  'TZjHJwESIAESIAESIAESIAESqBMCb7/zHqb9/oeUU/PAdTfcioXimu7q5o7rMm/FIkn+5ixl1K67/hYsWboMxSUleO/9j3Hz/10v' +
  'Ih4olNjyjz/7HIEBgWjVOg6bNm3DMxtfMtnftbNqXXeSAuqxsS0x+dcpiGoaSZFeJ7PIg1oToEC3psHnJEACJEACJEACJEACJEAC' +
  'dkMgLDQU1187XkqpuUjGdaBVq1g4SfY3fR7fKsYY1iufx0o29jKEh4eZsbm6ukqt9DFISNgNV1eJ+pXybGnpaccct7u7K/Ly84/5' +
  'Gd8kgTNNQK5fzV/IRgIkQAIkQAIkQAIkQAIkQAJnnkBaWhoGDx6M3NxczJ07F9HR0WfsJCUlpSgvl1rmYu2udHPXR20qcY58XmFq' +
  'mas411ZUVGy1r75zfFmkbvOa0d3iPq9bs5FAXRCgBb0uqPKYJEACJEACJEACJEACJEACdU7AzU3lzKlJGg8P9zrvH09AArUlwCzu' +
  'tSXG7UmABEiABEiABEiABEiABGpMQC3PAQEBKCwsRFZWVo3344Yk0BAJUKA3xFnnmEmABEiABEiABEiABEjgLBHw9vZGSEiIEed7' +
  '9uw5S2flaUjAPglQoNvnvLHXJEACJEACJEACJEACJGAXBDSTert27STmuwhLliyxiz6zkyRQXwQo0OuLPM9LAiRAAiRAAiRAAiRA' +
  'Ag2EwNChQ42b+2+//UY39wYy5xzmqRGgQD81btyLBEiABEiABEiABEiABEighgR69+6NPn36YNu2bfjggw9quBc3I4GGR4ACveHN' +
  'OUdMAiRAAiRAAiRAAiRAAmeVgKenJ+699174+fnh3Xffxe+//35Wz8+TkYC9EHB5Upq9dJb9JAESIAESIAESIAESIAESsE8CzZo1' +
  'g8ajz5gxA+rqnpmZidjYWCPa9X02EiABwKlCGkGQAAmQAAmQAAmQAAmQAAmQQF0TKC4uxieffAK1EWZnZ6N58+bo0KEDevXqZTK9' +
  'h4aGwsXFpVo3dLvg4GC4urrC1qSL9kez1Hfq1MksPlTrOF+QwCkQoEA/BWjchQRIgARIgARIgARIgARI4NQIlJSUYPHixXjjjTew' +
  'evVq7N+/34hvFeBubm5HHVRFsFrYnZycjvqsvt/QBYf4+HjMnDkTPj4+9d0dnt8BCLg6wBg4BBIgARIgARIgARIgARIgATshoCK8' +
  'f//+6NGjBxISErBgwQIkJiaa7O4pKSkoLS2tJsZzc3OhMewq0FUQ20rTRQNdVGjSpImtdIn9cAACtKA7wCRyCCRAAiRAAiRAAiRA' +
  'AiRgjwTUOq6CvLy83Pwcy4Xd8p4KdMtzWxmr9kl/vLy8bKVL7IedE6BAt/MJZPdJgARIgARIgARIgARIgARIgAQcgwDTJTrGPHIU' +
  'JEACJEACJEACJEACJEACJEACdk6AAt3OJ5DdJwESIAESIAESIAESIAESIAEScAwCFOiOMY8cBQmQAAmQAAmQAAmQAAmQAAmQgJ0T' +
  'oEC38wlk90mABEiABEiABEiABEiABEiABByDAAW6Y8wjR0ECJEACJEACJEACJEACJEACJGDnBCjQ7XwC2X0SIAESIAESIAESIAES' +
  'IAESIAHHIECB7hjzyFGQAAmQAAmQAAmQAAmQAAmQAAnYOQEKdDufQHafBEiABEiABEiABEiABEiABEjAMQhQoDvGPHIUJEACJEAC' +
  'JEACJEACJEACJEACdk6AAt3OJ5DdJwESIAESIAESIAESIAESIAEScAwCFOiOMY8cBQmQAAmQAAmQAAmQAAmQAAmQgJ0ToEC38wlk' +
  '90mABEiABEiABEiABEiABEiABByDAAW6Y8wjR0ECJEACJEACJEACJEACJEACJGDnBCjQ7XwC2X0SIAESIAESIAESIAESIAESIAHH' +
  'IECB7hjzyFGQAAmQAAmQAAmQAAmQAAmQAAnYOQEKdDufQHafBEiABEiABEiABEiABEiABEjAMQhQoDvGPHIUJEACJEACJEACJEAC' +
  'JEACJEACdk6AAt3OJ5DdJwESIAESIAESIAESIAESIAEScAwCFOiOMY8cBQmQAAmQAAmQAAmQAAmQAAmQgJ0ToEC38wlk90mABEiA' +
  'BEiABEiABEiABEiABByDAAW6Y8wjR0ECJEACJEACJEACJEACJEACJGDnBCjQ7XwC2X0SIAESIAESIAESIAESIAESIAHHIECB7hjz' +
  'yFGQAAmQAAmQAAmQAAmQAAmQAAnYOQEKdDufQHafBEiABEiABEiABEiABEiABEjAMQhQoDvGPHIUJEACJEACJGDTBMrKymy6f+wc' +
  'CZAACZAACdgCAQp0W5gF9oEESIAESOCsECgtLUVRUZH50ef21ioqKlBcXHxK3c7JycGInOLMAAACWklEQVSxRLJyONb7p3SS4+yU' +
  'nZ2NzZs3IzU19ThbHP12eXk5CgoKYI/zdPRo+A4JkAAJkAAJ1IwABXrNOHErEiABEiABByCQlJSEvXv3Ijk5Gbt374a+ViFYHy0z' +
  'M7PWYlvFamJi4in1OSMjo0rsHjx4ECUlJWbYKpr1s7psurCg56vtQoCOVeeJjQRIgARIgAQaCgHXhjJQjpMESIAESIAE1PrctGlT' +
  'eP5/u3ayokoQRGE4nRscWnFEEXXT7/8+ogiuxK2Iy/YLyOYu7hsYCVqVmccYjqu/Kr++AlbBH0BdLpcxb7Vace12u2EWqATw5o1G' +
  'I9bqW2zXXq/3tw4+6dvtdnyIAbXf2ROn6q3Lu1gsQttsNkuNS1/zR8L3l7rt0/3vgYL9TqcTucTWR6237q1Wq9DYB+hy0IlrVIDm' +
  'zb+j1iW3HPLTmuu13nvbbQwGg9A8Ho/Y7/f7ZTQalf1+X9zLL4b6ns9nxBkOh38pralZfXxznyMdSAfSgXQgHfgUBxLQP+Wfzj7T' +
  'gXQgHUgHwgFQCi4B4GQyKUASNJ5OpwBo6+v1utzv9+JYOD1QBPb2rtdrQCnIHI/HZT6fh+52u4VWkul0GlBqzZF6YOsq1m63Cz2g' +
  'lQPkgmJxDeBq7qGBezDtbXuF+wrUIX5/mTsVUHPSizmbzaLOy+VS9m84Fn+73RbHzdXiAYF65LAGjPWpx81mU8NHfA8yXq9X+fn5' +
  'Cd35fA6N/o/HY/gJ1NVijVZ/fJZb/+rgIV3tW061Hg6H8v39HSca1M9bvxUP1OdIB9KBdCAdSAc+xYFfHXe5Go0tOuAAAAAASUVO' +
  'RK5CYII=';

const TURMOIL_DIAGRAM = '<img class="call-tree" alt="黑暗动乱的召唤关系图" ' +
  'src="data:image/png;base64,' + TURMOIL_DIAGRAM_B64 + '">';











export const DARK_TURMOIL: Expansion = {
  id: 'dark-turmoil',
  /* 这个包的状态清单（2026-12-04 状态并表 第 2 步）：定义在上面原处，这里只声明归属 */
  statuses: claimStatuses('dark-turmoil', ['weakness', 'formless-gaze', 'imperial-gaze']),
  name: '黑暗动乱',
  // 规则书归册：进「修真」那本合册，不塞进"小型扩展合订本"
  // （它一个兵种表 + 一个暗影领域 + 吞噬/召唤/衰老，塞合订本里会被淹掉）
  scale: 'large',
  /*
   * 规则书「特殊规则」里的补充条目。
   *
   * 为什么需要它：诡异**不听指挥**（自主分 1），它们的走位和选目标是各自的 profile
   * 决定的。玩家在战场上只能看到"它往那边走了"，看不到"它为什么往那边走"——
   * 不给一份书面说明，这套东西就是不可学习的。
   */

  manualNotes: [
    /*
     * 以 `## ` 开关的一条是**小节标题**（规则书会拿它做锚点和导航），
     * 其余是这一节下面的条目。这么写是因为它有一二十条，
     * 一坨列表摊在页面上没法查"不详到底往哪走"。
     *
     * ── 结构（2026-12-01 作者定：按"怪异 / 仆从"排）─────────────
     *
     * 这个包的兵分两类，**区别只有一条：听不听指挥**。
     *
     *   怪异  没有神智，完全自主行动，AI 管不了（想让它撤都撤不掉）
     *   仆从  有神智，平时听总体指挥打仗，满足条件会撤离回仙帝身边
     *
     * 所以下面的小节按这两类分，而不是按"影血骨"那种族谱。
     */

    '## 总则',
    '这个包里的东西**分两类**，区别只有一条：**听不听指挥**。',
    '**怪异**（蚀影、暗影、影主、淤血、血肉、血核、骸骨、尸骸、不详、黑蝗、黑茧、诡异）：' +
      '没有神智，完全自主行动——**无法直接下令或撤回**，走位与索敌规则见下文各节。',
    '**仆从**（傀儡系、仆系、裔系）：有神智，**平时听总体指挥**打仗、会占城；' +
      '但满足条件时会**撤离回仙帝身边**（见「裔系·避城」）。',
    '两类共同点：**仅由关卡生成**，不进入常规产线；**均不占领城市**（仆从触发「断传承」时除外）。',

    '## 尸骸仙帝',
    '**加速衰老**（他和红尘仙都有）：在**沉眠地附近每回合老 1 岁，离开则老 2 岁**；' +
      '年龄超过寿元就会死。所以"他为什么突然倒下了"的答案是——他老了。面板上有年龄和寿元。',
    '**登场**：140 / 200 岁，只剩六十来年。寿元快耗尽时先吞自己人续命' +
      '（吞不得骨灰罐、成帝碑、沉眠地——那是他的来历）。',
    '**四段循环**：他有一个完整的来去节奏，不是"一直往前推"的东西。',
    '· **休息**：寿元够用就缩在沉眠地里（每回合只老 1 岁），一步不动。',
    '· **出山**：寿元掉到 **40** 才出山收割。',
    '· **回城**：寿元补到 **100** 立刻回去；或者虽然只补到 **75**、但在外已经待满 **20 个回合**，也会回去。',
    '· **饿极**：出山途中寿元掉到 **10** 以下，会吞掉身边的自己人续命。',
    '**他不攻城。**仙帝只为收割生灵续命，不会争夺城池；即使逼近城下，城墙本身也处于安全状态。',
    '他倒下之后，**骨灰罐**会把他拉回来：0 岁、寿元减半、生命上限减半，一次比一次薄。',

    '## 怪异之一：影系',
    '**蚀影**：扑向**落单**的敌人（两格内没有同伴的），平时守在暗影领域的边界上；够不到就跳进影子扑过去。',
    '**暗影**：射程内**补刀血最少**的目标；和同类会自动散开，不挤在一格。',
    '**影主**：打射程内**威胁最大**（攻击力最高）的目标；**会与敌人保持3格距离**；没有敌人时躲进**暗影最深处**，同伴之间保持约 2 格。',

    '## 怪异之二：血系',
    '**淤血**：优先咬**经济单位**，没得咬就靠近血肉。',
    '**血肉**：挑**护甲最薄**的打；会主动离血核远一点，也和同类散开。',
    '**血核**：打**威胁最大**的目标；**边打边往前压**；视野里没有敌人时待在暗影最深处，同伴之间保持约 2 格。',

    '## 怪异之三：骨系',
    '**骸骨**：一心找**血肉**；没有血肉就朝血最少的敌人爬。',
    '**尸骸**：朝**暗影**走；周围没有暗影就原地不动。',
    '**不详**：朝**尸骸仙帝**走，但到 4 格就停下不再靠近；看不见仙帝时沉进暗影最深处；两者都没有的时候，它会**站着不动**。',

    '## 怪异之四：虫与诡异',
    '**黑蝗**：往**暗影里钻**、躲开攻击力高的敌人、也**离黑茧远一点**；咬**护甲最厚**的。',
    '**黑茧**：不会动，打**射程内最近**的。两格内出现暗影或血肉，它会化开把自己烧掉，把那只催成影主或血核。',
    '**诡异**：看不见、也发现不了，只在出手之后现形；射程内**补刀血最少**的；血掉到一半以下开始避战躲藏，等生命值回到 **90%** 才重新出来。',

    '## 仆从之一：傀儡系',
    '**青铜卫**：会主动顶到敌人两格外，战斗期间**不会后退**；' +
      '打的是射程内**血最少的非经济单位**。',
    '**暗影卫**：优先攻击经济单位，没目标就攻击最近的人，远了直接跳过去。',
    '**号卫**：站在远处挑**人聚得最密**的地方攻击；挨了打会往后撤',

    '## 仆从之二：仆系',
    '三只都**不往人堆里扎**：敌人成群时会往后站。但只要有人摸到仙帝（或裔系）**三格内**，' +
      '这条纪律立刻作废——它们会直接扑上来。',
    '**傀儡师**：每 3 个自己的回合造一具傀儡（青铜卫 → 暗影卫 → 号卫，每种最多 2 具，满了跳过）。' +
      '**遇到人堆会先躲**，不太会主动拼命；打的是射程内**血最少的非经济单位**。',
    '**勾魂使**：**优先找能藏身的暗影格**，位置站好了才出手；' +
      '打的是射程内**血最少的非经济单位**。',
    '**血医**：「**增生光环**」治疗 3 格内不分敌我的单位（已失去血量的一半，一次最多 12 点），' +
      '但治多少就在那人身上积多少「**影蚀之血**」；积过最大生命的三成，人就化成血肉与暗影。' +
      '挨打会把这份污染冲淡。',
    '它会**走到光环总收益最高的位置**：敌人在光环里是慢慢处决，自己人在光环里是续航，' +
      '而快被毒死的自己人会记成负分、主动躲开。走好位之后才顺手打一枪。',

    '## 仆从之三：裔系',
    '**平时听总体指挥**（三只都是）：它们没有自己的目标——打谁、往哪走都由总指挥决定，' +
      '和普通兵种没有区别。下面写的"撤离"是它们唯一会脱离指挥的时候。',
    '**避城**（三只都有）：看到**时代 ≤ 3 的敌方城市**就撤离 10 个回合——' +
      '退回沉眠地附近、沉进暗影最深处，或者离那座城远一点。十回合后照旧出来巡视。',
    '**眷属**：**没有自己的行动逻辑**——打谁、往哪走全由总指挥决定。' +
      '「**归附**」：在场上待够就变成一名仆从。仆从越多等得越久（2 + 仆从数），' +
      '一个都没有时两回合就变；变成场上**最少**的那一种。',
    '**后裔**：**没有自己的行动逻辑**，打法完全跟随总指挥。' +
      '「**传裔**」：每 3 回合生一个眷属（上限 2）。',
    '**子嗣**：**没有自己的行动逻辑**，打法完全跟随总指挥。' +
      '「**衍嗣**」：每 2 回合生一个后裔（上限 2）。它会飞，暗蚀极重（全包最高）。',

    '## 遗物与例外',
    '**骨灰罐**：两万血、两千甲的罐子，不会动也不会打。它只有一个作用——「**超脱**」：' +
      '尸骸仙帝倒下时，在罐边以 0 岁、寿元减半、生命上限减半的状态复活。' +
      '每死一次就更薄一层，生命上限跌到 200 以下就再也回不来了。',
    '**成帝碑**：碑上的字会传染。「**知识污染**」：' +
      '**按受害者自己的视野算**——他站得离碑不到"自己视野的一半"，就读到了；' +
      '读到就会变成 1 个不详 + 2 只黑蝗。' +
      '所以**看得越远的人越先中招**，视野短的反而不受影响（够不着）。' +
      '扛得住的（血量 / 攻击 / 射程 / 视野四项都达到 5 级与 6 级修士之间）免疫。',
    '6 级以上的修士可以**主动**贴着碑「**阅读碑文**」：境界 +1、获得两回合「仙帝凝视」，' +
      '但三回合后必死，尸体会原地站起一名**红尘仙**。所以这是一条用命换时间的路。',
    '**红尘仙**：八级修士的水准，和仙帝一样会老，但**不吃同伴**。' +
      '它的来去和仙帝同一套：寿元掉到 **32**（他寿元是 160，按仙帝的比例折算）才出山，' +
      '补到 **80** 就回去；另外**仙帝出山时它也跟着出来**。平时缩在沉眠地附近。' +
      '出山之后打**射程内血最少**的敌人，并朝最近的敌人走过去。',
  ],
  manualDiagram: TURMOIL_DIAGRAM,
  blurb: '寿元将尽的尸骸仙帝与周期性席卷战场的黑暗动乱。',
  summary:
    '剧情向高难扩展：尸骸仙帝实力远超九阶修士但受寿元限制，会周期性出山吞噬生灵续命（无敌可食时连仆从一并吞噬）。' +
    '全包单位仅由专属关卡生成，不进入常规产兵列表。',
  // 它借的是修真那套"境界 / 寿元"的语义，单独开没有意义
  requires: ['cultivation'],
  units: [
    EMPEROR_DEF,
    SLUMBER_DEF,
    SHADOW_BEAST_DEF,
    SHADE_DEF,
    SHADOW_LORD_DEF,
    BLOOD_POOL_DEF,
    FLESH_DEF,
    BLOOD_CORE_DEF,
    BONE_SKELETON_DEF,
    BONE_CORPSE_DEF,
    BONE_UNNAMED_DEF,
    BLACK_LOCUST_DEF,
    BLACK_COCOON_DEF,
    UNNAMABLE_DEF,
    BRONZE_GUARD_DEF,
    SHADOW_GUARD_DEF,
    HORN_GUARD_DEF,
    WRECK_DEF,
    PUPPET_MASTER_DEF,
    SOUL_HOOKER_DEF,
    BLOOD_MEDIC_DEF,
    KINDRED_DEF,
    DESCENDANT_DEF,
    OFFSPRING_DEF,
    URN_DEF,
    STELE_DEF,
    MORTAL_IMMORTAL_DEF,
  ],
  abilities: [
    SHADOW_POSSESS,
    SHADOW_SPAWN,
    BLOOD_CLOT,
    BLOOD_SIPHON,
    BLOOD_INFECT,
    BLOOD_GROW,
    BONE_SEEK,
    BONE_REVIVE,
    BONE_AIRBORNE,
    BONE_ASSEMBLE,
    BONE_TRANSMUTE,
    BONE_DISSOLVE,
    LOCUST_BREED,
    LOCUST_COCOON,
    COCOON_ASCEND,
    UNNAMABLE_FORM,
    SHADOW_BREATH,
    BREAK_LINEAGE,
    DULL_WIT,
    LEAVE_FOOD,
    SHADOW_DRIVE,
    /*
     * 「衰败」五条：按 `DECAY_OF` 的口径生成。
     * 用展开而不是手写五遍——数值在 `DECAY_OF` 里改一处，这里自动跟上。
     * 去重是因为暗影/淤血/骸骨都是 n=4，`Set` 保证只造一条。
     */
    ...[...new Set(Object.values(DECAY_OF))].map(decayAbility),
    WRECK_REVIVE,
    WEAKEN_CRY,
    PUPPET_CRAFT,
    SHADOW_STALK,
    SOUL_HOOK,
    BLOOD_AURA,
    HEIR_WITHDRAW,
    SCORN_CITY,
    KINDRED_CONVERT,
    DESCEND_KINDLE,
    OFFSPRING_BEAR,
    TRANSCEND,
    KNOWLEDGE_POLLUTION,
    DARK_SOURCE,
    LINEAGE_WELL,
    SWIFT_AGING,
    EMPEROR_CYCLE,
    CORPSE_EMPEROR,
    SLUMBER_SITE,
    NOT_DEVOURABLE,
    HEIR_KIN,
  ],
  // 三个兵的"本能"。走 Expansion.unitAi 而不是在包里自己注册：
  // unit-ai.ts 在模块初始化时要读 EXPANSIONS，包再去 import 它就是循环。
  unitAi: [
    SHADOW_BEAST_AI,
    SHADE_AI,
    SHADOW_LORD_AI,
    BLOOD_POOL_AI,
    FLESH_AI,
    BLOOD_CORE_AI,
    BONE_SKELETON_AI,
    BONE_CORPSE_AI,
    BONE_UNNAMED_AI,
    LOCUST_AI,
    COCOON_AI,
    UNNAMABLE_AI,
    BRONZE_GUARD_AI,
    SHADOW_GUARD_AI,
    HORN_GUARD_AI,
    PUPPET_MASTER_AI,
    SOUL_HOOKER_AI,
    BLOOD_MEDIC_AI,
    HEIR_ORDER,
    MORTAL_IMMORTAL_AI,
    EMPEROR_CYCLE_AI,
  ],
  hooks: {
    /**
     * 暗蚀：在真实伤害层加一段（2026-12-14 从能力改成扩展钩子）。
     *
     * ── 为什么搬 ────────────────────────────────────────────────
     *
     * 数值早就在 `traits['dark-turmoil:erosion']` 上了，但挂载方式是
     * `AbilityDef` + 9 个兵种的 `abilities` 里各写一遍 `'shadow-erosion'`。
     * 结果是：规则书里"暗蚀"数值印一列、能力又印一条；
     * 自定义兵种会被问"要不要带暗蚀"——而它本来就是兵种自带的属性。
     *
     * 修真真元那次（2026-12-14）刚把同一个毛病改掉，这里跟着改。
     *
     * ── 比真元简单在哪 ──────────────────────────────────────────
     *
     * 真元要「基础值 + 境界修正 + 光环」三段，因为它随境界涨、还有法器加成。
     * 暗蚀是**兵种自带的固定值**，没有增减，所以直接读 traits 就是最终值。
     * 一条 `Number(traits[...] ?? 0)` 就够了，不需要中间那层。
     *
     * ── 攻城照常吃（2026-12-14 用户定）──────────────────────────
     *
     * 原来是"攻城不加"，因为 `bindHooks` 老判据在攻城时默认跳过没写
     * `againstCity` 的钩子。用户指出那读反了字段的本意：
     * **城市也是一坨血，所有伤害都该打上去**。
     * 核心已经改成默认全生效，所以这里什么都不用判断。
     */
    extraTrueDamage: (c) => {
      const amt = erosionOf(c.attacker, c.state);
      return amt > 0 ? c.damage + amt : c.damage;
    },
    onTurnStart: ({ state, player, api }) => {
      // 寿元那一套已经搬进「加速衰老」词条（面板上看得见）；载具内单位在此补算衰老与读碑清算
      tickStowedSwiftAging(state, player);
      tickDoomed(state, api);
      freezeForming(state, player);
      // 勾魂：行动方每个单位在自己回合开始时，若在勾魂使 6 格内就被拉向暗影最深处
      for (const u of [...state.units]) {
        if (u.owner !== player || u.hp <= 0) continue;
        pullOne(state, u);
      }
    },
    /*
     * 暗影：站在里面视野和射程减半。
     *
     * **这里绝对不能回头调 `visionOf` / `playerView`**：`playerView` 算迷雾时
     * 正在逐个单位调 `visionOf`，回头一查就是死循环。只能用钩子给的 `base`。
     */
    /*
     * `unit` 可能为空（那次问的是"这一方的整体视野"，没有具体单位），
     * 没有具体位置就没有"站在暗影里"这回事，原样返回。
     *
     * **投下暗影的单位自己不受影响**（`shadowRadius > 0` 就跳过）：
     * 否则影主站在自己那片半径 7 的黑雾正中间，视野 8 → 4、射程 4 → 2，
     * 等于自己把自己废了。语义上也说得通：影子是它们的介质，不是它们的雾。
     */
    modifyVision: ({ state, unit, base }) =>
      unit && shadowRadiusOf(state, unit.type) === undefined && inShadow(state, unit, base)
        ? Math.max(1, Math.ceil(base / 2))
        : base,
    modifyRange: ({ state, unit, range }) =>
      shadowRadiusOf(state, unit.type) === undefined && inShadow(state, unit, range)
        ? Math.max(1, Math.ceil(range / 2))
        : range,
    // 开局铺一次，之后每回合末重铺（诡异是这回合才走过去的，下一回合才生效）
    onMatchStart: ({ state }) => refreshShadow(state),
    /**
     * 「超脱」：仙帝倒下时，骨灰罐把他再拉回来一次——一次比一次弱。
     *
     * 写在扩展的 onUnitKilled 里而不是能力上：能力钩子只会在"挂载者"身上跑，
     * 而这里要等的是**另一个单位**（仙帝）的死讯。
     */
    onUnitKilled: ({ state, api, victim }) => {
      if (victim.type !== EMPEROR) return;
      const urn = state.units.find(
        (u) => u.owner === victim.owner && hasAbility(state.unitTypes[u.type], 'not-devourable') && hasAbility(state.unitTypes[u.type], 'transcend') && u.hp > 0,
      );
      if (!urn) return;
      const revives = Number(urn.custom?.revives ?? 0);
      const baseMax = state.unitTypes[EMPEROR]?.maxHp ?? 1;
      const newMax = Math.floor(baseMax / 2 ** (revives + 1));
      if (newMax < TRANSCEND_FLOOR) return;
      const born = api.spawnNear(state, victim.owner, EMPEROR, urn);
      if (!born) return;
      const life = Math.max(1, Math.floor((lifespanOf(victim) ?? LIFESPAN) / 2));
      born.age = 0;
      born.custom = { ...(born.custom ?? {}), lifespan: life, dtInit: 1 };
      born.maxHpBonus = newMax - baseMax;
      born.hp = newMax;
      urn.custom = { ...(urn.custom ?? {}), revives: revives + 1 };
      state.log.push({
        turn: state.turn,
        player: victim.owner,
        text: '罐子里有什么东西动了一下——他又站起来了，比上一次更薄。',
      });
    },
    onTurnEnd: ({ state, player }) => {
      /*
       * 先完成上一回合的凝结，再重铺暗影。
       *
       * 顺序有讲究：这一步跑在**能力**的 onTurnEnd 之前（见 doEndTurn），
       * 所以"这一回合刚标记的 formTo"不会被当场完成——它得等下一回合。
       * 勾魂（pullOne）2026-12-22 起改到「自己回合开始」，不在这里。
       */
      completeForming(state, player);
      refreshShadow(state);
    },
    /**
     * 「阅读碑文」：**只有 6 级以上的修士**才会看到这个按钮。
     *
     * 这不是"看一眼就变强"的免费午餐：境界 +1、拿两回合「仙帝凝视」，
     * 代价是三回合后必死，而且尸体会站起一名红尘仙。所以它是一条"用命换时间"的路。
     */
    unitActions: ({ state, unit }) => {
      if (!isSteleReader(state, unit.type)) return [];
      if (unit.custom?.doomAt) return [];
      const stele = state.units.find(
        (u) => hasAbility(state.unitTypes[u.type], 'knowledge-pollution') && u.hp > 0 && Math.abs(u.x - unit.x) + Math.abs(u.y - unit.y) <= 1,
      );
      if (!stele) return [];
      return [
        {
          id: 'read-stele',
          label: '阅读碑文',
          group: '碑文',
          detail: '境界 +1、获得「仙帝凝视」；三回合后必死，尸体会站起一名红尘仙。',
        },
      ];
    },
    onUnitAction: ({ state, unit, actionId }) => {
      if (actionId !== 'read-stele') return null;
      const stele = state.units.find(
        (u) => hasAbility(state.unitTypes[u.type], 'knowledge-pollution') && u.hp > 0 && Math.abs(u.x - unit.x) + Math.abs(u.y - unit.y) <= 1,
      );
      if (!stele) return '碑不在旁边了';
      if (!isSteleReader(state, unit.type)) return '还扛不住碑文，现在去读只会变成那些东西';
      unit.custom = {
        ...(unit.custom ?? {}),
        rank: Number(unit.custom?.rank ?? 0) + 1,
        doomAt: (state.seatTurn?.[unit.owner] ?? 0) + STELE_DOOM_TURNS,
        steleOwner: stele.owner,
      };
      unit.status = { ...(unit.status ?? {}), [IMPERIAL_GAZE]: STELE_BUFF_TURNS };
      state.log.push({ turn: state.turn, player: unit.owner, text: '它读完了碑上的最后一行。' });
      return null;
    },
    /**
     * 棋盘上的「暗影」视图。
     *
     * 核心会按迷雾过滤（`onlyVisibleCells`），所以雾里的黑斑画不出来——
     * 玩家只能看见自己视野内那片黑，不会借此反推出雾里站着几个诡异。
     */
    boardViews: () => [
      {
        id: SHADOW_KEY,
        label: '暗影',
        hint: '诡异笼罩的格子。站在里面的单位视野与射程减半。',
        cells: ({ state, board }) => {
          if (board && board !== 'earth') return [];
          const cells = state.overlays?.[SHADOW_KEY] ?? [];
          return cells.map((i) => ({
            x: i % earthW(state),
            y: Math.floor(i / earthW(state)),
            color: 'rgba(78, 26, 96, 0.38)',
          }));
        },
      },
    ],
    /**
     * 面板：只说模糊的话。
     *
     * 不给数字是刻意的——寿元是这一关的节奏，玩家该靠"它越来越虚弱/越来越急"
     * 感觉出来，而不是盯着一个倒计时算回合数。
     */
    /**
     * 面板：玩家必须能看见"这东西为什么打我这么疼""它为什么会变多"。
     *
     * 仿修真那册写「真元 ×1.5（33 点）」的口径：**数字写出来，别只写能力名**。
     * 暗蚀是这里的"真元"，只写"有暗蚀"玩家根本算不出伤害。
     */
    /**
     * 属性网格里的「暗蚀」格（2026-12-14）。
     *
     * 和修真真元同一个位置、同一个理由：它是一项**属性**（兵种自带、有数值、
     * 直接决定这一下多打多少），就该和生命、攻击/护甲排在一起，
     * 而不是埋在下面十几行说明里。
     *
     * 原来这个数是由「暗蚀」那条能力的 `valueLabel` 印在说明区的。
     * 能力删掉之后必须在这里补上——**不然玩家算不出伤害**，
     * 这个包的面板注释自己就写着"只写'有暗蚀'玩家根本算不出伤害"。
     *
     * 没有暗蚀的兵（traits 里没这个键）不印：这个包几十个兵里只有 15 个有，
     * 给其余每个都印一格 0 会把有用的那格淹掉。
     */
    getUnitStatCells: ({ state, unit }) => {
      const amt = erosionOf(unit, state);
      return amt > 0 ? [{ label: '暗蚀', value: `${amt} 点` }] : [];
    },
    getUnitPanelLines: ({ state, unit }) => {
      const def = state.unitTypes[unit.type];
      const lines: string[] = [];

      const radius = shadowRadiusOf(state, def.id) ?? 0;
      if (radius > 0) lines.push(`暗影领域：半径 ${radius} 格（里面的单位视野与射程减半）`);

      /*
       * 会老的单位：**只给一句模糊的**（"将熄 / 将尽 / 尚可 / 绵长"），
       * 具体年数由下面的 `isEmperor` 那段印。
       *
       * 2026-12-01 删掉了这里原本的 `寿元：140 / 200（每回合 +1…）`：
       *   · 它和下面那行的"尚可"**重复**，同一个面板上两个"寿元"；
       *   · 更要紧的是它**违背了文件头第 4 条**——"面板上不印具体年数，
       *     只说模糊的话"。寿元是这个 boss 的节奏，不该变成玩家能精算的倒计时。
       *
       * 衰老速度（沉眠地 +1 / 在外 +2）已经由「加速衰老」词条自己说明，
       * 不需要在这里再抄一遍。
       */

      /*
       * 能力行：**遍历这个兵挂的词条**，数值问词条自己（`valueLabel`）。
       *
       * 以前这里是按兵种手写的一串 if：加一个能力要改两处（面板 + 规则书），
       * 改漏一处就是血肉/血核的暗蚀"只在面板上有"。现在只有一个来源——
       * 能力挂在谁身上，面板和规则书就都印谁，数值也从同一个函数来。
       */
      for (const id of [...(def?.abilities ?? []), ...(unit.extraAbilities ?? [])]) {
        const a = PACK_ABILITIES.get(id);
        if (!a) continue; // 不是本包的能力，交给别人印
        const value = def ? a.valueLabel?.(def) : null;
        /*
         * **只印"这个兵身上有具体数值"的那几条**（作者 2026-12-01）。
         *
         * 能力名和通用说明由核心的 `unitPanelLines` 统一印一次（那一段所有
         * 兵种都有），这里再列一遍就是重复——而且十几条纯名字铺满一屏，
         * 把真正该看的那两三个数字埋掉了。
         *
         * 所以：`valueLabel` 返回 null / 没定义 = 这条对这个兵没有可说的数字
         * → **不印**。有数值才印成「暗蚀：80 点」这样一行。
         */
        if (!value) continue;
        lines.push(`${a.name}：${value}`);
      }

      // 化血当前攒了多少（只在真的攒过时印，免得每行都挂个 0/80）
      const blood = Number(unit.custom?.blood ?? 0);
      if (blood > 0) lines.push(`已累计的血：${Math.round(blood)} / ${CLOT_DAMAGE}`);

      // 影蚀之血：任何单位都可能被血医治出这个计数，所以不看兵种
      const corrupt = Number(unit.custom?.shadowBlood ?? 0);
      if (corrupt > 0) {
        const max = def?.maxHp ?? 1;
        lines.push(`影蚀之血：${Math.round(corrupt)} / ${Math.round(max * CORRUPT_RATIO)}（满了就死）`);
      }

      if (isEmperor(state, unit)) {
        lines.push(`寿元：${lifespanWords(yearsLeft(unit))}`);
        lines.push(inSlumber(state, unit) ? '正在沉眠地休整（衰老减半）' : '在外行走（衰老加快）');
      }
      return lines;
    },
  },
};

/*
 * 填 `OWN_UNITS`（`erosionOf` 的兜底表）。
 *
 * 放在 `DARK_TURMOIL` 定义**之后**：上面那个 `const OWN_UNITS` 必须先存在
 * （`erosionOf` 引用它时要已初始化），而这里要读 `DARK_TURMOIL.units`，
 * 只能等它建完。两边的顺序由这两条依赖决定，别调换。
 */
for (const def of DARK_TURMOIL.units ?? []) OWN_UNITS.set(def.id, def);

/* ══════════════════════════════════════════════════════════════════
 * 六、暗影领域（2026-11-18）
 *
 * 诡异投下的黑雾。规则只有两条，但两条都得说清楚：
 *
 *   1. **每回合末重铺一次**，不跟着走。
 *      为什么：诡异一边动一边刷，一次移动就要重铺整片菱形；而 `visionOf` /
 *      `effectiveRange` 是每个兵、每个候选、每一帧都要问的热路径。
 *      代价是"当回合它走了，黑雾还留在原地"——这是**故意的**，玩家因此能
 *      看见"它挪开之后哪里露出来了"，比实时跟着走更好读。
 *
 *   2. **按客观存在算**，不看谁看得见谁。
 *      三方（规则、AI、界面）读的是局面里同一份 `overlays.shadow`，所以不会出现
 *      "高亮显示能打、点下去说射程不够"。界面上那层染色由 `boardViews` 提供，
 *      核心会按迷雾过滤，雾里的黑斑画不出来，也不泄露位置。
 *
 * 判定口径（写死在这里，别改着玩）：
 *   · 范围是**曼哈顿距离**的菱形（和视野、射程同一套度量）；
 *   · 分母只数**地图内**的格子（贴着地图边缘时不把界外算成"没被覆盖"）；
 *   · 严格**超过一半**才触发（正好一半不触发）；
 *   · 视野 / 射程减半后**向上取整**，且不低于 1；
 *   · 多个诡异不叠乘——只判"是/否"一次。
 * ══════════════════════════════════════════════════════════════════ */

/**
 * **暗影领域半径表**（2026-12-01 从 `UnitTypeDef.shadowRadius` 挪出来）。
 *
 * ── 为什么要挪 ────────────────────────────────────────────────
 *
 * 「暗影领域」是**黑暗动乱专属**的概念，可它原来占着核心 `UnitTypeDef`
 * 一个字段（`shadowRadius`）。核心不该认识某个扩展的内容——以后每加一个
 * "站在它附近就怎样"的扩展，`UnitTypeDef` 就要再长一个字段。
 *
 * 现在它只是这个扩展自己的一张表：
 *   · 核心的 `types.ts` 不再有 `shadowRadius`；
 *   · 21 个兵的数值集中在一处，调平衡看这一屏就够；
 *   · 别的扩展想加类似的东西，各写各的表，不互相挤。
 *
 * ── 三种状态必须分开（这是这表最关键的一点）──────────────────
 *
 *   **不在表里** = 不投下暗影（绝大多数兵）
 *   **0**        = 只投脚下那一格（黑蝗——它自己那点暗影是它唯一的地盘）
 *   **n**        = 半径 n 的菱形
 *
 * 以前一律 `?? 0` 再 `<= 0 continue`，于是"半径 0"和"没有暗影"变成同一件事，
 * 黑蝗那格暗影就没了。现在用 `in` 判断有没有这个键，两者分得开。
 */
/**
 * 这个兵种投不投暗影、投多大（`undefined` = 不投）。
 *
 * 数值写在兵种定义的 `traits['dark-turmoil:shadow']` 上
 * （2026-12-01 从一张独立的表搬过来）。
 *
 * ── 三种状态必须分开 ──────────────────────────────────────────
 *
 *   **没有这个 trait** = 不投下暗影（绝大多数兵）
 *   **0**              = **只投脚下那一格**（黑蝗——它自己那点暗影是唯一的地盘）
 *   **n**              = 半径 n 的菱形
 *
 * 以前一律 `?? 0` 再 `<= 0 continue`，于是"半径 0"和"没有暗影"变成同一件事，
 * 黑蝗那格暗影就没了。所以这里返回 `undefined` 而不是 `0`，
 * 让调用方用 `=== undefined` 判断"到底投不投"。
 */
function shadowRadiusOf(state: GameState, type: string): number | undefined {
  const v = state.unitTypes[type]?.traits?.['dark-turmoil:shadow'];
  return v === undefined ? undefined : Number(v);
}

export const SHADOW_KEY = 'shadow';

/** 把数组转成集合，按数组对象缓存（同一回合里数组不会变） */
const shadowSetCache = new WeakMap<number[], Set<number>>();

function shadowSetOf(state: GameState): Set<number> | null {
  const cells = state.overlays?.[SHADOW_KEY];
  if (!cells || cells.length === 0) return null;
  let set = shadowSetCache.get(cells);
  if (!set) {
    set = new Set(cells);
    shadowSetCache.set(cells, set);
  }
  return set;
}

/**
 * 这个单位脚下这一圈里，暗影占了多大比例。
 *
 * 返回 `{ covered, total }`，`total` 只数地图内的格子。没开这个包、
 * 场上没有诡异时 `overlays.shadow` 是空的，这里直接返回 null——
 * **没人用的局一次乘法都不做**。
 */
export function shadowCoverage(
  state: GameState,
  u: { x: number; y: number; board?: string },
  radius: number,
): { covered: number; total: number } | null {
  const set = shadowSetOf(state);
  if (!set) return null;
  if (u.board && u.board !== 'earth') return null; // 最小版只处理地球
  let covered = 0;
  let total = 0;
  for (let dy = -radius; dy <= radius; dy += 1) {
    const span = radius - Math.abs(dy);
    for (let dx = -span; dx <= span; dx += 1) {
      const x = u.x + dx;
      const y = u.y + dy;
      if (x < 0 || y < 0 || x >= earthW(state) || y >= earthH(state)) continue;
      total += 1;
      if (set.has(y * earthW(state) + x)) covered += 1;
    }
  }
  return { covered, total };
}

/** 站在暗影里吗（覆盖超过一半） */
export function inShadow(state: GameState, u: Unit, radius: number): boolean {
  const cov = shadowCoverage(state, u, radius);
  return !!cov && cov.total > 0 && cov.covered * 2 > cov.total;
}

/** 重铺暗影：场上所有带 `shadowRadius` 的单位，各铺一片菱形 */
export function refreshShadow(state: GameState): void {
  const cells = new Set<number>();
  for (const u of state.units) {
    if (u.hp <= 0) continue;
    /*
     * `undefined` = 不投下暗影；**0 = 只有脚下那一格**（黑蝗）。
     * 这两种必须分开：以前一律 `?? 0` 然后 `<= 0 continue`，
     * 于是"半径 0"和"没有暗影"变成了同一件事。
     */
    const r = shadowRadiusOf(state, u.type);
    if (r === undefined) continue;
    if (u.board && u.board !== 'earth') continue;
    for (let dy = -r; dy <= r; dy += 1) {
      const span = r - Math.abs(dy);
      for (let dx = -span; dx <= span; dx += 1) {
        const x = u.x + dx;
        const y = u.y + dy;
        if (x < 0 || y < 0 || x >= earthW(state) || y >= earthH(state)) continue;
        cells.add(y * earthW(state) + x);
      }
    }
  }
  state.overlays = { ...(state.overlays ?? {}), [SHADOW_KEY]: [...cells].sort((a, b) => a - b) };
}

/* 心智竞争裁决：勾魂也是一股「心智动作」——把它登记给仲裁模块。
 * 深度 0（`soul-hook` 能力没写深度），比恐惧光环 45、面具吸引 35 都浅。 */
registerMindPullSource({ id: 'soul-hook', targets: (s, player) => soulHookTargetsOf(s, player) });
