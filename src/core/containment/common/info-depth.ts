/**
 * 「收容」包 · **信息深度**（2026-12-19 用户定的概念）。
 *
 * ── 为什么有这个 ──────────────────────────────────────────────────
 *
 * 收容物都是"强得离谱、只能收容控制不能清理"的东西：它们的某些能力天然
 * **不走普通免疫**（比如蜡像的「熔甲」会把蜡化硬贴上去，哪怕目标写着免疫）。
 * 如果把这个当成"特例"写，后来的人会以为是 bug，也不好处理**两个收容物的
 * 规则直接矛盾**的情况。
 *
 * 所以给"和收容物相关的能力"加一个自定义字段 **信息深度**（`AbilityDef.infoDepth`）：
 * 越深，在世界观里越靠近根源，两条规则打架时深度大的优先。本体和其它扩展的
 * 能力不填这个字段 = 默认 **0**；收容物可以填正数，也可以填负数（比普通能力
 * 还后生效），没有上下限。
 *
 * ── 核心只提供时机，比较全在这里 ─────────────────────────────────
 *
 * 核心引擎（`rules.ts` 的 `putStatusOn`）在「状态施加前」问一遍目标身上挂着
 * `diffStatusEffect` 钩子的能力，拿回结论照办；**它不认识"信息深度"**。
 * 真正的「深度大者胜」逻辑写在这里，由收容物的能力（如雕像的「状态抗性」）挂上。
 *
 * ── 规则 ────────────────────────────────────────────────────────
 *
 *   · 目标有「状态抗性」这类"抵抗一切状态"的能力 → 这次施加原本会被挡掉
 *     （能力自己的信息深度 = 抗性的深度）；
 *   · 施加方那条能力的信息深度 **大于** 抗性的深度 → 压过抗性，放行（返回 false）；
 *   · 否则 → 抗性生效，否决（返回 true）。
 *   · 平手（深度相等）→ **不做特殊规定**："引擎运行成什么样就是什么样"（用户原话）。
 *     这里按"不表态"（返回 undefined）处理，交回核心按它原来的规则走——
 *     既不特意放行也不特意否决，结果由引擎自己给出。
 *   · 施加来源缺失（没有 `sourceAbility`，比如状态自己回合叠的）→ 深度按 0 兜底。
 */
import type { StatusApplyGateCtx, KillGateCtx } from '../../ability-hooks.ts';
import type { AbilityDef } from '../../abilities.ts';
import { lookupAbility } from './ability-lookup-hook.ts';

/** 一条能力的信息深度；没填 = 0（本体 / 别的扩展 / 普通能力）。 */
export function infoDepthOf(def: AbilityDef | undefined): number {
  const d = def?.infoDepth;
  return typeof d === 'number' && Number.isFinite(d) ? d : 0;
}

/** 按能力 id 查它的信息深度（查不到按 0；注入见 `ability-lookup-hook.ts`）。 */
export function abilityInfoDepth(id: string | undefined): number {
  if (!id) return 0;
  return infoDepthOf(lookupAbility(id));
}

/**
 * 能力钩子 `diffStatusEffect` 的通用裁决：让「抗性深度」和「施加方深度」比大小。
 *
 * 由挂了"抵抗一切状态"的能力（雕像的「状态抗性」）调用：
 *   `diffStatusEffect: (c) => depthGate(c, STATUE_STATUS_RESIST)`
 *
 * @param c           核心递过来的状态施加上下文
 * @param resistDepth 这条抗性能力自己的信息深度
 * @returns true = 否决施加；false = 放行；undefined = 不表态（平手 / 没有抗性时）
 */
export function depthGate(c: StatusApplyGateCtx, resistDepth: number): boolean | undefined {
  const attackDepth = c.sourceAbility !== undefined ? abilityInfoDepth(c.sourceAbility) : 0;
  if (attackDepth > resistDepth) return false; // 更深：压过抗性，放行
  if (attackDepth < resistDepth) return true;  // 更浅：抗性生效，否决
  return undefined;                            // 平手：不表态，交回引擎
}

/**
 * 「死亡前」裁决的通用比较（2026-12-22，献祭池的「即死」用）：
 * 把「杀人的那条能力的深度」和「目标身上那条挡死能力的深度」比大小。
 *
 * 由挂了 `diffKill` 钩子的能力调用（瘦长鬼影「不死之身」、蜡像「锁血」）：
 *   `diffKill: (c) => killGate(c, 自己的能力深度)`
 *
 * 规则和 `depthGate` 一致：杀人方更深 → 放行（false），更浅 → 挡下（true），
 * 平手 → 不表态（undefined，照常死）。
 *
 * @param c        核心递过来的死亡裁决上下文
 * @param ownDepth 这条挡死能力自己的信息深度
 */
export function killGate(c: KillGateCtx, ownDepth: number): boolean | undefined {
  const killDepth = c.killerAbility !== undefined ? abilityInfoDepth(c.killerAbility) : 0;
  if (killDepth > ownDepth) return false; // 更深：压过挡死，放行
  if (killDepth < ownDepth) return true;  // 更浅：挡死生效，否决
  return undefined;                       // 平手：不表态，交回引擎
}

/**
 * 「状态移除前」裁决的通用比较（2026-12-22 用户定：万能药瓶 10000）。
 *
 * 把「移除方那条能力的深度」和「被移除状态/挡住移除那条能力的深度」比大小。
 * 规则同 `depthGate` / `killGate`：移除方更深 → 放行（false），更浅 → 否决（true），
 * 平手 → 不表态（undefined，照常移除）。
 *
 * @param removerDepth 移除方能力的深度（如万能药瓶 10000）
 * @param stateDepth   被移除那条状态的深度（`StatusDef.traits['containment:infoDepth']`）
 */
export function statusRemoveGate(removerDepth: number, stateDepth: number): boolean | undefined {
  if (removerDepth > stateDepth) return false; // 更深：压过，放行（清掉）
  if (removerDepth < stateDepth) return true;  // 更浅：状态生效，否决（留着）
  return undefined;                            // 平手：不表态，照常清
}

/** 读一条状态自己的信息深度（`StatusDef.traits['containment:infoDepth']`；没写 = 0） */
export function statusInfoDepthOf(def: { traits?: Record<string, unknown> } | undefined): number {
  const v = def?.traits?.['containment:infoDepth'];
  return typeof v === 'number' && Number.isFinite(v) ? v : 0;
}

/**
 * 「攻击不能减小伤害」裁决的通用比较（2026-12-22 用户定：最锋利的法棍 101）。
 *
 * 把「攻方那条能力的深度」（如法棍 101）和「被这一刀打中的人身上那条减伤修正的深度」
 * 比大小。规则同 `depthGate` / `killGate` / `statusRemoveGate`：
 *   · 攻方更深 → 放行（false = 这条减伤不许生效，伤害保持原值）；
 *   · 攻方更浅 → 否决（true = 照常减）；
 *   · 平手 → 不表态（undefined，交回核心照常减）。
 *
 * @param attackerDepth 攻方能力的深度（如法棍 101）
 * @param reduceDepth   那条减伤修正的深度（能力自己的 `infoDepth`；护甲等无来源 = 0）
 */
export function damageReduceGate(attackerDepth: number, reduceDepth: number): boolean | undefined {
  if (attackerDepth > reduceDepth) return false; // 攻方更深：这一刀不许减小 → 减伤被否决
  if (attackerDepth < reduceDepth) return true;  // 攻方更浅：减伤照常生效 → 放行
  return undefined;                              // 平手：不表态，交回核心
}

/**
 * 「攻击不能减小伤害」守则（2026-12-22 用户定）：
 * 这一刀算伤害时，**任何会让伤害变小的修正**（护甲、减伤倍率、扣减……）都会先拿
 * 它的深度和攻方这条能力的深度比一次；攻方更深 → 这一条修正不许生效（伤害保持原值）。
 *
 * 是给挂在能力上的 `diffDamageReduce` 用的工厂：只要读 `c.reduceDepth`、和自己比，
 * 返回 `true`（放行）/ `false`（否决）/ `undefined`（不表态）。
 */
export function makeDamageReduceGate(attackerDepth: number): (c: { reduceDepth?: number }) => boolean | undefined {
  return (c) => damageReduceGate(attackerDepth, c.reduceDepth ?? 0);
}


/**
 * 「方向相反的两股心智拉扯」裁决：
 * 恐惧光环（45，把人往远处赶）vs 面具吸引（35，把人往面具拉）——如果同一个单位
 * 同时被两边拉，就只能有一个起效。
 *
 * 比大小的规则和别处一致：深度大的赢；平手不表态（按「双方各自照常」处理？——
 * 这里定「平手时谁都不让，交给调用方顺序」——目前两股拉力深度不等，不会走到）。
 *
 * @param aDepth 一方能力的深度（如恐惧光环 45）
 * @param bDepth 另一方能力的深度（如面具吸引 35）
 * @returns true = a 方赢（a 该起效、b 该跳过）；false = b 方赢
 */
export function pullConflictWins(aDepth: number, bDepth: number): boolean {
  return aDepth >= bDepth;
}
