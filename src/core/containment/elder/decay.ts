/**
 * 恐怖老人 · 「衰朽」状态 + 攻击附带（T2，2026-12-17）。
 *
 * 口径（作者 13:42 / 13:46 定）：
 *   · 被恐怖老人**攻击到**的目标获得「衰朽」：持续 **10 回合**、每回合受**最大生命 10% 的物理伤害**；
 *   · **向上取整**；**走护甲**（`hurtPhysical`）；
 *   · **被命中 → +10 回合**（那一下之后剩余回合 += 10）；
 *   · **层数＝回合数**：状态值就是剩余回合（引擎每回合 -1、到 1 删）；口袋次元里每回合 +2（见 pocket.ts）。
 *
 * 实现：
 *   · 状态 `decay`：`onTurnStart` 每回合对携带者造成 `ceil(maxHp * 0.1)` 的物理伤害
 *     （`c.hurtPhysical` 走护甲；`StatusTickCtx` 里有 hurtPhysical 吗—— 见下，没有就用 api）。
 *   · 攻击附带：能力 `elder-decay` 的 `onStrike` → 给目标 `decay` 的回合数 +10（`applyDecay`）。
 */
import type { GameState, Unit } from '../../types.ts';
import { registerStatus, type StatusDef, type StatusTickCtx } from '../../statuses.ts';

/** 衰朽状态 id */
export const DECAY_STATUS = 'decay';

/** 每回合伤害：最大生命的 10%，向上取整（maxHp 由调用方给 c.maxHpOf(u)） */
export function decayDamageOf(maxHp: number): number {
  return Math.max(1, Math.ceil(maxHp * 0.1));
}

/** 被命中加 10 回合 */
export const DECAY_HIT_TURNS = 10;

/** 衰朽状态定义 */
export const DECAY_STATUS_DEF: StatusDef = {
  id: DECAY_STATUS,
  name: '衰朽',
  summary: '每回合受到等于最大生命 10% 的物理伤害（走护甲）；被命中再加 10 回合',
  polarity: 'debuff',
  tier: 2,
  from: 'containment',
  order: 600,
  onTurnStart: (c: StatusTickCtx) => {
    const u = c.unit;
    if (u.hp <= 0) return null;
    const dmg = decayDamageOf(c.maxHpOf(u));
    const name = c.utypeOf?.(u.type)?.name ?? u.type;
    // 物理伤害、走护甲（作者 13:42）：走 c.hurtPhysical（新增的 StatusTickCtx 入口）
    const dealt = c.hurtPhysical(dmg);
    return `${name} 受衰朽侵蚀，损失 ${dealt} 点生命（护甲抵消了 ${Math.max(0, dmg - dealt)}）`;
  },
  detail: (val) => `衰朽：还剩 ${val} 回合（每回合受 10% 最大生命物理伤）`,
};

registerStatus(DECAY_STATUS_DEF);

/** 给目标叠「衰朽」：剩余回合 += 10（第一次就是 10）。返回当前回合数。 */
export function applyDecay(_s: GameState, target: Unit): number {
  const cur = (target.status?.[DECAY_STATUS] ?? 0) as number;
  const next = cur + DECAY_HIT_TURNS;
  target.status = { ...(target.status ?? {}), [DECAY_STATUS]: next };
  return next;
}

/** 给目标加「衰朽」回合数（口袋次元里每回合 +2 等）。 */
export function addDecayTurns(target: Unit, n: number): number {
  const cur = (target.status?.[DECAY_STATUS] ?? 0) as number;
  const next = Math.max(0, cur + n);
  target.status = { ...(target.status ?? {}), [DECAY_STATUS]: next };
  return next;
}

/** 这个单位身上衰朽的剩余回合（0 = 没有）。 */
export function decayTurnsOf(u: Unit): number {
  const n = (u.status?.[DECAY_STATUS] ?? 0) as number;
  return typeof n === 'number' && n > 0 ? n : 0;
}
