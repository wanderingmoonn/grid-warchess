/**
 * 「勺子」的能力定义（信息深度 777）。
 *
 * 回合开始（`TURN_START.self` 段，每个单位自己那一方的回合开始）：
 *   最大生命上限 −1（`maxHpBonus` 减 1；永久）→ 失去 1 点生命（走 `api.hurt` 统一出口）→
 *   若上限被减到 0 或以下 → 这个单位直接死（走 `api.hurt` 打满一次当前生命？不，直接
 *   把「上限为 0」当作即死：用 `api.hurt` 的 `attrition` 走统一出口让 `sweepDead` 收场）。
 *
 * 「敲死」的判定：**死亡那一刻**还带着勺子能力（也就是死因里含勺子这一下）。
 * 用模块级 `onUnitKilled`（`CONTAINMENT.hooks.onUnitKilled` 串接）做【传递】——
 * 那时候 `victim` 还在（`onUnitKilled` 在清理前被调），能读它身上有没有勺子。
 */
import type { AbilityDef } from '../../abilities.ts';
import type { AbilityApi, TurnStartCtx } from '../../ability-hooks.ts';
import { TURN_START } from '../../ability-hooks.ts';
import type { GameState, Unit } from '../../types.ts';
import { SPOON_ABILITY, SPOON_DEPTH } from './data.ts';

/** 给单位挂上勺子能力（去重） */
function grant(u: Unit): void {
  const list = u.extraAbilities ?? [];
  if (list.includes(SPOON_ABILITY)) return;
  u.extraAbilities = [...list, SPOON_ABILITY];
}

/** 这个单位带着勺子能力吗 */
export function hasSpoon(u: Unit): boolean {
  return (u.extraAbilities ?? []).includes(SPOON_ABILITY);
}

/**
 * 回合开始这一下：上限 −1、失 1 血；上限被减到 0（或以下）→ 直接死。
 * 返回给战报用的那行字（没有事情发生返回 null）。
 */
export function applySpoonTurnStart(s: GameState, u: Unit, api: AbilityApi): string | null {
  if (u.hp <= 0) return null;
  if (!hasSpoon(u)) return null;
  // ① 最大生命上限 −1（永久；`maxHpBonus` 可能被别的东西（圣剑觉醒 / 孽蜥复活）加过，照减）
  u.maxHpBonus = (u.maxHpBonus ?? 0) - 1;
  // ② 上限被敲到 0 或以下 → 这个单位直接死（走统一伤害出口，让 sweepDead 收场）
  const cap = api.maxHpOf(s, u);
  if (cap <= 0) {
    const before = u.hp;
    api.hurt(s, u, Math.max(1, before), { sourceAbility: SPOON_ABILITY });
    return `勺子敲走了 ${s.unitTypes[u.type]?.name ?? u.type} 的最后一点身量。`;
  }
  // ③ 失 1 点生命（走统一出口：护盾/受伤钩子/死亡流程照常）
  api.hurt(s, u, 1, { attrition: true, sourceAbility: SPOON_ABILITY });
  return null;
}

export const SPOON_ABILITY_DEF: AbilityDef = {
  id: SPOON_ABILITY,
  name: '勺子',
  summary:
    '拥有者每个自己方回合开始：最大生命上限 −1，并失去 1 点生命（上限减到 0 即死）。被敲死的单位会把这条能力交给同图最近的其他单位。',
  group: 'defense',
  infoDepth: SPOON_DEPTH,
  hooks: {
    onTurnStart: [
      {
        stage: TURN_START.self + 30,
        apply: (c: TurnStartCtx) => {
          const line = applySpoonTurnStart(c.state, c.self, c.api);
          if (line) c.api.pushLog(c.state, c.owner, line, true);
        },
      },
    ],
  },
};

export { grant as grantSpoon };
