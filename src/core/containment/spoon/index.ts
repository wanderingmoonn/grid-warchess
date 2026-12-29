/**
 * 第 22 只收容物「勺子」的总出口 —— **能力型收容物**（`units: []`）。
 *
 * 能力型：进场（第一次被从外部带进这一局）时把能力挂到场上某个单位身上；
 * 挂给谁由能力自己定 → 勺子**纯随机**挑一个非建筑单位（不排除已带能力的）。
 * 走 `onAbilityEnteredFromOutside`（核心 `fireExternalEnter('ability', SPOON_ABILITY)` 调）。
 */
import type { ContainmentModule } from '../index.ts';
import type { AbilityDef } from '../../abilities.ts';
import type { ExpansionHooks, KillCtx } from '../../expansions.ts';
import type { GameState, Unit } from '../../types.ts';
import { SPOON_ABILITY, SPOON_OWNER_KEY } from './data.ts';
import { SPOON_ABILITY_DEF, grantSpoon, hasSpoon } from './abilities.ts';

export * from './data.ts';
export { SPOON_ABILITY_DEF, hasSpoon, grantSpoon } from './abilities.ts';

/** 从这具身体上摘下勺子能力（死了的人不需要再带它） */
function stripSpoon(u: Unit): void {
  if (!u.extraAbilities) return;
  u.extraAbilities = u.extraAbilities.filter((id) => id !== SPOON_ABILITY);
  if (u.custom) delete u.custom[SPOON_OWNER_KEY];
}

/**
 * 进场落点：纯随机挑一个**非建筑**单位（不排除已带能力的；`hashPick` 确定性随机）。
 * 找不到可挂的单位 → 返回 null。
 */
export function placeSpoon(
  s: GameState,
  hashPick: (s: GameState, salt: number, n: number) => number,
): boolean {
  const cand = s.units.filter((u) => u.hp > 0 && s.unitTypes[u.type]?.category !== 'building');
  if (cand.length === 0) return false;
  const idx = Math.min(cand.length - 1, Math.max(0, hashPick(s, 0x5b00, cand.length)));
  const target = cand[Math.abs(idx) % cand.length]!;
  grantSpoon(target);
  (target.custom ??= {})[SPOON_OWNER_KEY] = target.id;
  return true;
}

/**
 * 死亡那一刻：死者带着勺子 → 按「同图曼哈顿最近 → 同图没有其他单位就跨图随机 → 都没有就消失」转移。
 *
 * 用 `KillCtx.state` / `ctx.victim` / `ctx.api`（`hashPick` 在 api 上）。
 * 注意：`victim` 此刻还在 `s.units` 里（还没被清掉），所以「其他人」自己排除。
 */
export function transferSpoonOnDeath(c: KillCtx): void {
  const v = c.victim;
  if (!v || !hasSpoon(v)) return;
  const s = c.state;
  const others = s.units.filter((u) => u.id !== v.id && u.hp > 0 && s.unitTypes[u.type]?.category !== 'building');
  if (others.length > 0) {
    const vb = v.board ?? 'earth';
    const sameBoard = others.filter((u) => (u.board ?? 'earth') === vb);
    if (sameBoard.length > 0) {
      let best = Infinity;
      for (const u of sameBoard) {
        const d = Math.abs(u.x - v.x) + Math.abs(u.y - v.y);
        if (d < best) best = d;
      }
      const near = sameBoard.filter((u) => Math.abs(u.x - v.x) + Math.abs(u.y - v.y) === best);
      const pick = near[Math.min(near.length - 1, Math.abs(c.api.hashPick(s, 0x5b01, near.length)) % near.length)]!;
      stripSpoon(v);
      grantSpoon(pick);
      (pick.custom ??= {})[SPOON_OWNER_KEY] = pick.id;
      return;
    }
    // 同图没有其他单位 → 随机跨图单位
    const pick = others[Math.min(others.length - 1, Math.abs(c.api.hashPick(s, 0x5b02, others.length)) % others.length)]!;
    stripSpoon(v);
    grantSpoon(pick);
    (pick.custom ??= {})[SPOON_OWNER_KEY] = pick.id;
    return;
  }
  // 场上没有别的单位 → 能力消失
  stripSpoon(v);
}

export const SPOON_HOOKS: ExpansionHooks = {
  onAbilityEnteredFromOutside: (c) => {
    if (c.kind !== 'ability') return false;
    if (c.id !== SPOON_ABILITY) return false;
    placeSpoon(c.state, c.api.hashPick);
    return true; // 认领了这次纳入
  },
  onUnitKilled: (c) => {
    transferSpoonOnDeath(c);
  },
};

export const SPOON_MODULE: ContainmentModule = {
  units: [],
  abilities: [SPOON_ABILITY_DEF] as AbilityDef[],
  hooks: SPOON_HOOKS,
};
