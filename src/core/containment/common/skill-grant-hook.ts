/**
 * 「能力带来的技能」（`AbilityDef.skills`）的查询口子（2026-12-22，甜味空气糖「生物力场」附带「踏空」）。
 *
 * 为什么需要注入：`query.ts` 的 `skillsOf` 是纯查询层（不依赖 `ability-registry.ts`，
 * 那个模块顶层遍历 `EXPANSIONS`，会成环）。所以 `rules.ts` 加载时把「按能力 id 拿它授予的技能」
 * 注入进来；`skillsOf` 在兵种天赋 + `extraSkills` 之后并入它们（按 id 去重）。
 *
 * 注入是幂等的：后一次覆盖前一次（测试里重复 import 同一个模块没问题）。
 */
import type { SkillDef } from '../../types.ts';

type SkillGrantLookup = (abilityId: string) => readonly SkillDef[] | undefined;

let lookup: SkillGrantLookup | null = null;

/** 由 `ability-registry.ts` 在初始化时调用 */
export function injectAbilitySkillLookup(fn: SkillGrantLookup): void {
  lookup = fn;
}

/** 一条能力授予的技能；没注入/没写返回空数组 */
export function abilityGrantedSkills(abilityId: string): readonly SkillDef[] {
  return lookup ? lookup(abilityId) ?? [] : [];
}
