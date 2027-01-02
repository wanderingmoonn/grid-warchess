/**
 * 逆天者+ 天人五衰 + 万邪不侵。
 *
 * ## 逆天者（`defier-of-heaven`，原「异象」改名）
 *
 * 原「异象」的效果保留：**突破境界时天象外泄**，下一个敌方回合突破时所在格
 * 会被点亮，敌人看得见那一格（`anomalyCellsFor` / `hooks.extraVision`）。
 *
 * 新效果：**「天人五衰」**（状态 `heavenly-decay`，tier3 负面）——修士的寿元
 * 不再是「年龄超过寿元」那套旧机制，而是一个**倒计时状态**：
 *
 *   · 身上没有「天人五衰」时贴上（回合开始 / 突破时检查）：**层数 = 当前境界对应的
 *     基础寿元长度** `baseLifespanOf(rank)`（凡人 10、炼气 19、…、大乘 82；渡劫 ∞ 不贴）；
 *   · 层数就是剩余回合：每回合 −1（引擎 `tickStatuses` 统一处理），到 0 立刻
 *     **寿尽**（`isDoomed` → 走以前的死亡流程，再走 `onUnitKilled` 的免死/灵体道果）；
 *   · **每次晋级**把层数增加「寿元增量」`baseLifespanOf(新) − baseLifespanOf(旧)`
 *     （正常 9 层）——拖延倒计时；
 *   · 燃烧寿元（血祭）就是直接把层数减 1（`burnHeavenlyDecay`）；减到 0 同样寿尽；
 *   · 渡劫期（rank 9，寿元 ∞）：不再有天人之衰。「**万邪不侵**」已在 7 级（合体期）由解锁表发放。
 *
 * ## tier3 的口径（用户 2026-12-22 定）
 *
 * tier3 是常规情况下的「无法处理」——tier1/2 的免疫挡不住它；但留了一线生机
 * （各种重生/免死不做特殊处理，照旧能拦）；收容物本来就是超常规的，不看这个等级
 * （它们走信息深度裁决：药瓶深度 10000 能清掉它、强施加也能贴上）。所以这里
 * **不需要任何额外特判**。
 *
 * ## 万邪不侵（`wan-xie-bu-qin`）
 *
 * 渡劫期获得：**清除并抵抗所有负面状态**（2027-01-02 用户：不再只挡 tier3 及以下）。
 *   · 获得时立刻清掉身上所有负面状态（含天人五衰——寿元 ∞ 不再是限制）；
 *   · 之后免疫所有负面状态：走能力钩子 `diffBlocksDebuff` —— 普通负面一律否决（`true`）。
 *   · **收容物的负面更「高级」，不归它管**（2027-01-02 用户：免疫所有负面不包含收容物的东西）：
 *     施加来源带信息深度、或状态自身带 `containment:infoDepth` → 放行（`undefined`），
 *     交给收容包自己的信息深度裁决（烤面包机 26、蜡像化 99、蜡化 103…）。
 *   · 不走 `immuneDebuffTier: 3`（只挡 1~3 级负面，挡不住 4 级以上的普通负面）。
 *   · 每自己回合开始再清一遍：身上残留的普通负面（等级不限）作废——把「获得前就中了的毒」
 *     这类绕开施加入口留下来的清掉；收容物负面（带信息深度）不动。
 */
import type { AbilityDef } from '../../abilities.ts';
import type { Unit } from '../../types.ts';
import { getRank, onRankUp, baseLifespanOf, MAX_RANK } from '../progression.ts';
import { isCultivatorUnit } from '../identity.ts';
import { registerStatus, STATUS_REGISTRY, statusTraitDepth, type StatusDef } from '../../statuses.ts';
import { TURN_START } from '../../ability-hooks.ts';

/** 「逆天者」能力 id（取代原来的 `anomaly`；老存档里的 `anomaly` 仍按逆天者认） */
export const DEFIER_ABILITY_ID = 'defier-of-heaven';
export const DEFIER_NAME = '逆天者';

/** 旧「异象」能力 id：老存档兼容用（身上还带着它的，也按逆天者算） */
export const LEGACY_ANOMALY_ABILITY_ID = 'anomaly';

/** 「万邪不侵」能力 id（合体期 7 级获得——2027-01-02 用户：从渡劫下放到 7 级） */
export const WAN_XIE_ABILITY_ID = 'wan-xie-bu-qin';
export const WAN_XIE_NAME = '万邪不侵';
/** 「万邪不侵」从几级开始有（2027-01-02：9 级下放到 7 级） */
export const WAN_XIE_MIN_RANK = 7;

/** 「天人五衰」状态 id */
export const HEAVENLY_DECAY_STATUS = 'heavenly-decay';

/** 从几级开始挂「逆天者」（含本级：1 级就挂上——它是**负面**能力，越早越好，正是给对手的劫杀理由） */
export const DEFIER_MIN_RANK = 1;

/**
 * 天人五衰的状态定义（**中性**状态；层数 = 剩余回合；到 0 由 `isDoomed` 判死）
 *
 * 2027-01-02 用户定：从 `debuff`（tier3）改成 `neutral`。
 * 原因：它是寿元倒计时，不是「负面状态」——改成中性后：
 *   · 万邪不侵（清除/抵抗「所有普通负面」）不会把它清掉，寿元机制不被免疫吃掉；
 *   · 净化类（只清 `polarity === 'debuff'`）也不清它；
 *   · 「免疫负面」不挡它；它自己按回合 −1，层数到 0 由 `onExpire` 判寿尽。
 */
export const HEAVENLY_DECAY_STATUS_DEF: StatusDef = {
  id: HEAVENLY_DECAY_STATUS,
  name: '天人五衰',
  summary: '寿元的倒计时：层数即剩余回合，每回合 −1，到 0 立刻寿尽（中性状态，不算负面）。',
  polarity: 'neutral',
  tier: 1,
  from: 'cultivation',
  order: 650,
  label: (val) => `天人五衰 ${val} 层`,
  detail: (val) => `天人五衰：还剩 ${val} 回合，到 0 立刻寿尽`,
  /* 到期前（1 → 0）判死：返回 'doom' → 核心把血置 0、`sweepDead` 走死亡流程。
   * 同时写「已寿尽」标记（isDoomed 的口径），让灵体道果那边仍能按「老死 → 真死」处理。 */
  onExpire: (c) => {
    c.unit.custom = { ...(c.unit.custom ?? {}), [DOOMED_MARK]: true };
    return 'doom';
  },
};

registerStatus(HEAVENLY_DECAY_STATUS_DEF);

/** 「已寿尽」标记（活着的那一拍就写上；死亡后清掉） */
const DOOMED_MARK = 'cultivation:heavenlyDoomed';

/** 这个单位身上有没有「逆天者」能力（含老存档的「异象」） */
export function hasDefier(u: Unit): boolean {
  const list = u.extraAbilities ?? [];
  return list.includes(DEFIER_ABILITY_ID) || list.includes(LEGACY_ANOMALY_ABILITY_ID);
}

/** 这个单位身上有没有「万邪不侵」能力 */
export function hasWanXie(u: Unit): boolean {
  return (u.extraAbilities ?? []).includes(WAN_XIE_ABILITY_ID);
}

/** 天人五衰当前层数（0 = 没有） */
export function heavenlyDecayOf(u: Unit): number {
  const n = (u.status?.[HEAVENLY_DECAY_STATUS] ?? 0) as number;
  return typeof n === 'number' && n > 0 ? n : 0;
}

/** 这个单位的「天人五衰」是不是已经到 0 判过寿尽（`isDoomed` 的新口径，`progression.isDoomed` 读它） */
export function wasHeavenlyDecayDue(u: Unit): boolean {
  return (u.custom as Record<string, unknown> | undefined)?.[DOOMED_MARK] === true;
}

/** 清掉寿尽标记（死亡后 / 重生恢复时用） */
export function clearHeavenlyDoomed(u: Unit): void {
  if (!u.custom || !(DOOMED_MARK in u.custom)) return;
  const rest = { ...u.custom };
  delete rest[DOOMED_MARK];
  u.custom = rest;
}

/**
 * 逆天者 · 贴初值：身上没有「天人五衰」时贴「当前境界的基础寿元」层。
 * 渡劫（寿元 ∞）不贴。返回贴上的层数（0 = 没贴）。
 *
 * `force`：晋级时的「贴初值」用——如果是刚解锁逆天者那一次突破（0→1），
 * 两个 `onRankUp` 监听（解锁 / 本模块）的先后取决于 import 顺序：解锁后跑时
 * 本监听器看到 `hasDefier` 还是 false，但这一次突破理应立刻拿到 39 层，
 * 不能等到回合开始再补（`hooks.onTurnStart` 只兜老存档/新兵）。所以晋级路径传 force。
 */
export function applyHeavenlyDecay(u: Unit, force = false): number {
  if (!force && !hasDefier(u)) return 0;
  if (heavenlyDecayOf(u) > 0) return 0;
  // 已寿尽（待走死亡流程）的不要再贴回去
  if (wasHeavenlyDecayDue(u)) return 0;
  const rank = getRank(u);
  if (rank >= MAX_RANK) return 0;
  const layers = baseLifespanOf(rank);
  if (!Number.isFinite(layers) || layers <= 0) return 0;
  u.status = { ...(u.status ?? {}), [HEAVENLY_DECAY_STATUS]: layers };
  return layers;
}

/**
 * 逆天者 · 晋级：层数增加「寿元增量」＝ `baseLifespanOf(newRank) − baseLifespanOf(oldRank)`。
 * 只对已有「天人五衰」的加层（还没有的话交给 `applyHeavenlyDecay` 贴初值）。
 * 返回加了几层（0 = 没加）。
 */
export function bumpHeavenlyDecayOnRankUp(u: Unit, oldRank: number, newRank: number): number {
  const cur = heavenlyDecayOf(u);
  if (cur <= 0) return 0;
  const oldLife = baseLifespanOf(oldRank);
  const newLife = baseLifespanOf(newRank);
  if (!Number.isFinite(oldLife) || !Number.isFinite(newLife)) return 0;
  const delta = Math.max(0, Math.round(newLife - oldLife));
  if (delta <= 0) return 0;
  u.status = { ...(u.status ?? {}), [HEAVENLY_DECAY_STATUS]: cur + delta };
  return delta;
}

/**
 * 「燃烧寿元」（血祭那类）：直接把天人五衰层数减 `layers`（默认 1）。
 * 返回减去后的层数（0 = 没有该状态 / 已减光）。
 */
export function burnHeavenlyDecay(u: Unit, layers = 1): number {
  const cur = heavenlyDecayOf(u);
  if (cur <= 0) return cur;
  const next = Math.max(0, cur - Math.max(0, Math.round(layers)));
  if (next <= 0) {
    const rest = { ...(u.status ?? {}) };
    delete rest[HEAVENLY_DECAY_STATUS];
    u.status = rest;
    return 0;
  }
  u.status = { ...u.status, [HEAVENLY_DECAY_STATUS]: next };
  return next;
}

/** 给这个单位挂上万邪不侵（新获得返回 true）；同时清除身上所有负面状态 */
export function grantWanXie(u: Unit): boolean {
  const list = u.extraAbilities ?? [];
  if (list.includes(WAN_XIE_ABILITY_ID)) return false;
  u.extraAbilities = [...list, WAN_XIE_ABILITY_ID];
  /* 「清除所有负面」：直接清（不走 purgeDebuffsWith 的「状态移除前」裁决——那套是给
   * 收容物比信息深度的；万邪不侵是修士自己的清除，不该被天人五衰的深度挡住）。 */
  const st = (u.status ?? {}) as Record<string, number>;
  const rest: Record<string, number> = {};
  for (const [k, v] of Object.entries(st)) {
    const def = STATUS_REGISTRY[k];
    if (def?.polarity === 'debuff') continue;
    rest[k] = v;
  }
  u.status = rest;
  return true;
}

/** 清掉这个单位的「天人五衰」（渡劫获得万邪不侵时 / 寿元 ∞） */
export function clearHeavenlyDecay(u: Unit): void {
  if (!u.status || !(HEAVENLY_DECAY_STATUS in u.status)) return;
  const rest = { ...u.status };
  delete rest[HEAVENLY_DECAY_STATUS];
  u.status = rest;
}

/** 把天人五衰层数重设为 `layers`（重生后按当前境界重算；<=0 则清掉） */
export function resetHeavenlyDecay(u: Unit, layers: number): void {
  if (!hasDefier(u)) return;
  if (layers <= 0) { clearHeavenlyDecay(u); return; }
  u.status = { ...(u.status ?? {}), [HEAVENLY_DECAY_STATUS]: Math.round(layers) };
}

/**
 * 重生（灵体重塑 / 转世等）时重算「天人五衰」：旧状态已经随灵体重置清空，
 * 按重生后的境界重新贴层数（渡劫不贴），并清掉「已寿尽」标记（重生后重新开始）。
 */
export function resetHeavenlyDecayOnRebirth(u: Unit): void {
  if (!hasDefier(u)) { clearHeavenlyDoomed(u); return; }
  clearHeavenlyDoomed(u);
  const rank = getRank(u);
  if (rank >= MAX_RANK) { clearHeavenlyDecay(u); return; }
  resetHeavenlyDecay(u, baseLifespanOf(rank));
}

export const DEFIER: AbilityDef = {
  id: DEFIER_ABILITY_ID,
  name: DEFIER_NAME,
  summary:
    `修士的先天体质：突破时天象外泄（下一个敌方回合点亮突破时所在格），` +
    `并获得「天人五衰」——层数等于当前境界寿元长度，每回合 −1，到 0 寿尽；晋级时层数增加寿元增量。`,
  group: 'support',
  // 不带钩子是有意的：异象效果挂在 hooks.ts 的 extraVision / onTurnEnd（敌方回合点亮），
  // 天人五衰在 hooks.ts 的 onTurnStart 与 onRankUp 里处理。
};

export const WAN_XIE: AbilityDef = {
  id: WAN_XIE_ABILITY_ID,
  name: WAN_XIE_NAME,
  summary: '合体期（7 级）所得：清除并抵抗所有普通负面状态；每回合开始再清一遍身上的普通负面。',
  group: 'defense',
  hooks: {
    /* 免疫所有负面 = 挡负面的钩子（核心只在 debuff 上问它，增益 / 中性到不了这里）。
     * 收容物的负面更「高级」：来源带信息深度（> 0）或状态自身带深度 → 放行，
     * 交给收容包的信息深度裁决；其余普通负面一律挡。 */
    diffBlocksDebuff: (c) => (c.infoDepth > 0 ? undefined : true),
    onTurnStart: [
      {
        /* 每自己回合开始：清掉身上残留的「普通」负面（等级不限，收容物负面不算）。
         * 用途：获得能力之前被贴上的负面（比如渡劫那次突破之前就已经中的毒），
         * 以及任何绕开施加入口留在身上的普通负面。 */
        stage: TURN_START.self,
        apply: (c) => {
          const u = c.self;
          if (!u.status) return;
          let cleared = 0;
          const rest: Record<string, number> = {};
          for (const [k, v] of Object.entries(u.status)) {
            const def = STATUS_REGISTRY[k];
            const isOrdinaryDebuff = def?.polarity === 'debuff' && statusTraitDepth(def) === 0;
            if (isOrdinaryDebuff) { cleared += 1; continue; }
            rest[k] = v as number;
          }
          if (cleared > 0) u.status = rest;
        },
      },
    ],
  },
};

/** 突破（`onRankUp`）时：天人五衰的三种情形都在这处理（`hasDefier` 的判定放下面）。 */
onRankUp((u, s, oldRank) => {
  if (!isCultivatorUnit(s, u)) return;
  const rank = getRank(u);
  /* 渡劫（rank 9 → 寿元 ∞）：不再有天人之衰；渡劫成功的那一刻清掉「天人五衰」。
   * 「万邪不侵」已在 7 级由解锁表发过（2027-01-02 下放）；这里只兜底老存档里还没有它的。
   * 这条对「有逆天者」的修士生效（新修士 1 级拿到逆天者；老存档旧 id 也算）。 */
  if (hasDefier(u) && rank >= MAX_RANK) {
    clearHeavenlyDecay(u);
    if (rank >= WAN_XIE_MIN_RANK) grantWanXie(u);
    clearHeavenlyDoomed(u);
    return;
  }
  /* 7 级（化神）：拿到「万邪不侵」——由 unlocks.ts 的 CULTIVATOR_ABILITY_UNLOCKS 统一发放，
   * 这里不做（否则两个监听各发一次、战报重复）。 */
  /* 逆天者还没挂上（比如 0→1 那次突破：解锁监听可能还没跑）→ 这里不动；
   * 解锁监听那边一挂上逆天者就立刻贴初值（见 unlocks.ts 的 onRankUp 顺序与 defier 的
   * `onAbilityGranted` 出口 —— 实际由 unlocks.ts 在授权后调用 `onDefierGranted`）。 */
  if (!hasDefier(u)) return;
  if (heavenlyDecayOf(u) > 0) {
    // 已有天人五衰 → 晋级加层：寿元增量（正常 +9 层，拖延倒计时）
    if (typeof oldRank === 'number') bumpHeavenlyDecayOnRankUp(u, oldRank, rank);
    return;
  }
  // 还没有天人五衰 → 贴初值（层数 = 新境界寿元）
  applyHeavenlyDecay(u);
});

/**
 * 逆天者刚被授予（解锁监听挂上能力的同一拍）时调用：立刻贴「天人五衰」初值。
 *
 * 为什么不放进上面的 `onRankUp`：0→1 那次突破里「挂逆天者」和「本模块的 onRankUp」
 * 是两个监听，谁先跑取决于 import 顺序；若本模块先跑，`hasDefier` 还是 false。
 * 所以由 unlocks 在 `grantAbility` 成功、写完成「感悟「逆天者」」后调用这里——
 * 与顺序无关，初值一定在 0→1 那一次就贴上（用户：没有状态就给修士附加……）。
 */
export function onDefierGranted(u: Unit): void {
  if (getRank(u) >= MAX_RANK) return;
  if (heavenlyDecayOf(u) > 0) return;
  if (wasHeavenlyDecayDue(u)) return;
  const layers = baseLifespanOf(getRank(u));
  if (!Number.isFinite(layers) || layers <= 0) return;
  u.status = { ...(u.status ?? {}), [HEAVENLY_DECAY_STATUS]: layers };
}
