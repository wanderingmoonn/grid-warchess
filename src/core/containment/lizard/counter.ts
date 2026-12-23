/**
 * 不灭孽蜥 · 「对策」（2026-12-19 用户定的新功能）。
 *
 * ── 是什么 ────────────────────────────────────────────────────────
 *
 * 无限适应被打得越多，越长出一条**针对那种手段**的专属抗性能力：
 *   · 被施加减面状态（负面状态）→ 长「负面状态抗性」；
 *   · 被强制位移（被拖进口袋 / 被甩回地球…）→ 长「空间抗性」。
 *
 * 每条对策能力都有自己的**信息深度**：第一次触发是 1，之后每次再被同一种手段
 * **打/打下来（这条对策没挡住）**→ 深度 ×2（封顶 10000 = 无限适应自己的深度）。
 *
 * ── 数据放哪 ──────────────────────────────────────────────────────
 *
 *   · `unit.custom['lizard:counter']`：`{ [对策 id]: 当前深度 }`——存档里就这三个数，
 *     不再给单位挂乱七八糟的字段。
 *   · 对策能力 id 同时进 `unit.extraAbilities`（永久附着），这样核心按「能力 id 问
 *     钩子」时能问到它（`statusApplyGate` / `displaceGate` 都是遍历目标身上的能力）。
 *
 * ── 为什么是"查表 + 现场给" ───────────────────────────────────────
 *
 * 你提的"很难现场生成一条对策能力"是对的——新能力的名字、说明、钩子得是静态代码。
 * 所以这里**维护一张对策表**（`LIZARD_COUNTERS`）：每条对策 = 一个静态能力定义
 * （名字/说明/钩子）；「生成」只是「给孽蜥挂上这条静态能力 + 把它的深度设成 1」。
 * 以后加新对策 = 表里加一行。
 *
 * ── 深度比较 ──────────────────────────────────────────────────────
 *
 * 和别的收容物打架时**完全按信息深度比**：
 *   · 孽蜥的对策深度 > 施加方深度 → 挡住；
 *   · 更深/平手 → 放行（见 `../common/info-depth.ts` 的约定）。
 * 每次"被这条对策挡住/失败"（即这次施加没有被挡、作用到了孽蜥身上）→ 翻倍。
 * 换句话说：**翻倍发生在"这条对策没顶住"的时候**——被挡下就不翻倍。
 */
import type { AbilityDef } from '../../abilities.ts';
import type { StatusApplyGateCtx, DisplaceGateCtx, MindGateCtx } from '../../ability-hooks.ts';
import type { Unit } from '../../types.ts';
import { isDebuffStatus } from '../../statuses.ts';
import { lookupAbility } from '../common/ability-lookup-hook.ts';
import { infoDepthOf } from '../common/info-depth.ts';

/** 对策能力 id */
export const LIZARD_COUNTER_DEBUFF = 'lizard-counter-debuff';
export const LIZARD_COUNTER_DISPLACE = 'lizard-counter-displace';
/** 「心灵坚壁」（2026-12-22）：抵抗心智扭曲（恐惧吓跑 / 勾魂拉走 / 记忆修改改阵营） */
export const LIZARD_COUNTER_MIND = 'lizard-counter-mind';

/** 「xx单位抗性」对策：按攻击者兵种一条，深度在 `lizard:counter` 里 */
export const LIZARD_COUNTER_RESIST = 'lizard-resist';
export function lizardResistCounterId(attackerType: string): string {
  return `${LIZARD_COUNTER_RESIST}:${attackerType}`;
}

/** custom 键：`{ [对策 id]: 深度 }` */
export const COUNTER_KEY = 'lizard:counter';

/** 对策深度上限 = 无限适应自己的深度（2026-12-19 用户定） */
export const LIZARD_ADAPT_DEPTH = 10000;

/** 对策初始深度 */
export const COUNTER_START_DEPTH = 1;

/** 当前深度 → 翻倍后（封顶 10000） */
export function doubleDepth(cur: number): number {
  return Math.min(LIZARD_ADAPT_DEPTH, Math.max(COUNTER_START_DEPTH, cur * 2));
}

/** 这个单位身上的对策表（缺省空对象） */
export function countersOf(u: Unit): Record<string, number> {
  const r = (u.custom as Record<string, unknown> | undefined)?.[COUNTER_KEY];
  return (r && typeof r === 'object' ? r : {}) as Record<string, number>;
}

/** 这条对策当前有几层（没长出来是 0） */
export function counterDepthOf(u: Unit, counterId: string): number {
  const n = countersOf(u)[counterId];
  return typeof n === 'number' && n > 0 ? n : 0;
}

/** 把对策的深度写回（并确保能力 id 挂在 extraAbilities 上） */
export function setCounterDepth(u: Unit, counterId: string, depth: number): void {
  const cur = countersOf(u);
  u.custom = { ...(u.custom ?? {}), [COUNTER_KEY]: { ...cur, [counterId]: depth } };
  const has = u.extraAbilities ?? [];
  if (!has.includes(counterId)) u.extraAbilities = [...has, counterId];
}

/**
 * 第一次触发：挂上这条对策能力，深度 = 1。
 * 已经长出来了就什么也不做（翻倍走 `bumpCounter`）。
 */
export function grantCounter(u: Unit, counterId: string): boolean {
  if (counterDepthOf(u, counterId) > 0) return false;
  setCounterDepth(u, counterId, COUNTER_START_DEPTH);
  return true;
}

/** 这条对策又被打穿了：深度翻倍（封顶 10000）。返回新深度。 */
export function bumpCounter(u: Unit, counterId: string): number {
  const cur = counterDepthOf(u, counterId);
  const next = cur > 0 ? doubleDepth(cur) : COUNTER_START_DEPTH;
  setCounterDepth(u, counterId, next);
  return next;
}

/**
 * 两条对策能力的静态定义。
 *
 * 钩子本身**不写死深度**：深度来自单位 `custom['lizard:counter'][id]`（每次触发长出来的），
 * 所以这里用 `unit` 的实时值。比较遵循「深度大者胜」：
 *   · 申请方（施加方的能力深度）大于对策深度 → 放行（`false`）
 *   · 否则 → 对策生效，否决（`true`）
 * 平手（相等）按约定不表态（`undefined`）——交回核心默认逻辑。
 */
export const LIZARD_COUNTER_ABILITIES: AbilityDef[] = [
  {
    id: LIZARD_COUNTER_DEBUFF,
    name: '负面状态抗性',
    summary: '被施加负面状态时自身长出的抗性：深度 1 起步，每次没挡住都会翻倍，封顶 10000。',
    group: 'defense',
    hooks: {
      diffStatusEffect: (c: StatusApplyGateCtx) => {
        if (!isDebuffStatus(c.status)) return undefined; // 只管负面状态（增益/中立不归它管）
        const d = counterDepthOf(c.target, LIZARD_COUNTER_DEBUFF);
        if (d <= 0) return undefined; // 还没长出来
        return resistGate(c, d);
      },
    },
  },
  {
    id: LIZARD_COUNTER_DISPLACE,
    name: '空间抗性',
    summary: '被别人强行挪动（拖进口袋 / 甩回地球…）时自身长出的抗性：深度 1 起步，每次没挡住都会翻倍，封顶 10000。',
    group: 'defense',
    hooks: {
      diffDisplace: (c: DisplaceGateCtx) => {
        const d = counterDepthOf(c.target, LIZARD_COUNTER_DISPLACE);
        if (d <= 0) return undefined;
        const attackDepth = c.sourceAbility !== undefined ? infoDepthOf(lookupAbility(c.sourceAbility)) : 0;
        if (attackDepth > d) return false;   // 施加方更深 → 放行（对策没挡住）
        if (attackDepth < d) return true;    // 对策更深 → 挡下
        return undefined;                    // 平手：不表态
      },
    },
  },
  {
    id: LIZARD_COUNTER_RESIST,
    name: '单位抗性',
    summary: '对某个兵种的伤害抗性（每次被该兵种打出伤害长 25%，最多 100%）；每次在信息深度裁决中被无效化，深度翻倍。',
    group: 'defense',
  },
  {
    id: LIZARD_COUNTER_MIND,
    name: '心灵坚壁',
    summary: '被心智扭曲（恐惧吓跑 / 勾魂拉走 / 记忆修改改阵营…）时自身长出的抗性：深度 1 起步，每次没挡住都会翻倍，封顶 10000。',
    group: 'defense',
    hooks: {
      diffMind: (c: MindGateCtx) => {
        const d = counterDepthOf(c.target, LIZARD_COUNTER_MIND);
        if (d <= 0) return undefined;
        const attackDepth = c.sourceAbility !== undefined ? infoDepthOf(lookupAbility(c.sourceAbility)) : 0;
        if (attackDepth > d) return false;   // 源头更深 → 放行（坚壁没挡住）
        if (attackDepth < d) return true;    // 坚壁更深 → 挡下
        return undefined;                    // 平手：不表态
      },
    },
  },
];

/** 状态 / 位移共用的深度比较（和 `info-depth.ts` 的约定一致） */
function resistGate(c: StatusApplyGateCtx, resistDepth: number): boolean | undefined {
  const attackDepth = c.sourceAbility !== undefined ? infoDepthOf(lookupAbility(c.sourceAbility)) : 0;
  if (attackDepth > resistDepth) return false;
  if (attackDepth < resistDepth) return true;
  return undefined;
}

