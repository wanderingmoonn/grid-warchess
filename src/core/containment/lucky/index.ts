/**
 * 第 21 只收容物「幸运儿」的总出口 —— **能力型收容物**（`units: []`）。
 *
 * 能力型：进场（第一次被从外部带进这一局）时把能力挂到场上某个单位身上；
 * 挂给谁由能力自己定 → 幸运儿挂给**当前血量最低的单位**（血量并列 → 随机挑一个）。
 * 走 `onAbilityEnteredFromOutside`（核心 `fireExternalEnter('ability', LUCKY_ABILITY)` 调）。
 */
import type { ContainmentModule } from '../index.ts';
import type { AbilityDef } from '../../abilities.ts';
import type { ExpansionHooks } from '../../expansions.ts';
import type { GameState, Unit } from '../../types.ts';
import { LUCKY_ABILITY, LUCKY_ABILITY as ABILITY_ID, LUCKY_OWNER_KEY } from './data.ts';
import { LUCKY_ABILITY_DEF } from './abilities.ts';

export * from './data.ts';
export { LUCKY_ABILITY_DEF, attackableEnemyCount } from './abilities.ts';

/** 给单位挂上幸运儿能力（永久；已在身上就不重复加） */
export function grantLucky(_s: GameState, u: Unit): boolean {
  const list = u.extraAbilities ?? [];
  if (list.includes(LUCKY_ABILITY)) return false;
  u.extraAbilities = [...list, LUCKY_ABILITY];
  const c = (u.custom ??= {});
  c[LUCKY_OWNER_KEY] = u.id;
  return true;
}

/** 这个单位现在带着幸运儿能力吗 */
export function hasLucky(u: Unit): boolean {
  return (u.extraAbilities ?? []).includes(LUCKY_ABILITY);
}

/**
 * 进场落点：挑当前**血量最低**的单位（`hp` 最小，只看活着的、非建筑），并列随机挑一个
 * （用 `hashPick` 确定性随机，和螺旋路/资料卷召唤同一把尺子）。
 * 找不到任何可挂的单位 → 返回 null（此时算没放成，候选下次还能被召唤）。
 */
export function placeLucky(
  s: GameState,
  hashPick: (s: GameState, salt: number, n: number) => number,
): boolean {
  const cand = s.units.filter((u) => u.hp > 0 && s.unitTypes[u.type]?.category !== 'building');
  if (cand.length === 0) return false;
  let minHp = Infinity;
  for (const u of cand) if (u.hp < minHp) minHp = u.hp;
  const tied = cand.filter((u) => u.hp === minHp);
  const idx = Math.min(tied.length - 1, Math.max(0, hashPick(s, 0x1ac4, tied.length)));
  const target = tied[idx]!;
  return grantLucky(s, target);
}

/** 外部纳入钩子：幸运儿被从外部带进这一局 → 挂给当前血量最低的单位 */
export const LUCKY_HOOKS: ExpansionHooks = {
  onAbilityEnteredFromOutside: (c) => {
    if (c.kind !== 'ability') return false;
    if (c.id !== ABILITY_ID) return false;
    placeLucky(c.state, c.api.hashPick);
    return true; // 认领了这次纳入（挂没挂上单位由 placeLucky 决定；true 才会进 pushLog/算放出去了）
  },
};

export const LUCKY_MODULE: ContainmentModule = {
  units: [],
  abilities: [LUCKY_ABILITY_DEF] as AbilityDef[],
  hooks: LUCKY_HOOKS,
};
