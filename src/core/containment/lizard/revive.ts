/**
 * 不灭孽蜥 · 第 1 条：死亡后血量翻倍、立刻原地复活（无限次、成长保留）。
 *
 * `onUnitKilled`（死亡钩子里）：victim 已摘掉 → 在原格（被占则最近空格）`api.spawn`
 * 一只新的不灭孽蜥：**成长（adapt）抄过去** + **hp = maxHp × adapt.hpMul**（血量翻倍）。
 */
import type { KillCtx } from '../../expansions.ts';
import { LIZARD, LIZARD_ADAPT } from './data.ts';
import { adaptOf } from './adapt.ts';
import { ADAPT_KEY } from './adapt.ts';

export function reviveLizard(c: Pick<KillCtx, 'state' | 'victim' | 'api'>): boolean {
  const { state, victim, api } = c;
  /* 挂了「无限适应」能力的才会复活（按能力判） */
  if (!state.unitTypes[victim.type]?.abilities?.includes(LIZARD_ADAPT)) return false;
  const a = adaptOf(victim);
  a.hpMul *= 2;
  // 找原地（被占则四邻空格）
  const myBoard = victim.board ?? 'earth';
  let spot: { x: number; y: number } | null = null;
  if (api.canStandAt(state, myBoard, victim.x, victim.y, LIZARD)) spot = { x: victim.x, y: victim.y };
  if (!spot) {
    for (const [dx, dy] of [[0, -1], [0, 1], [-1, 0], [1, 0]] as const) {
      const x = victim.x + dx;
      const y = victim.y + dy;
      if (api.canStandAt(state, myBoard, x, y, LIZARD)) { spot = { x, y }; break; }
    }
  }
  if (!spot) return false;
  const before = state.units.length;
  api.spawn(state, victim.owner, LIZARD, spot.x, spot.y, victim.board);
  const born = state.units[state.units.length - 1];
  if (!born || state.units.length === before) return false;
  born.custom = { ...(born.custom ?? {}), [ADAPT_KEY]: a };
  /*
   * 2026-12-17 用户：右侧属性卡血量显示 “157 / 20”——复活只把 hp 设大了，最大生命没跟着翻倍。
   * 修真包加最大生命靠 `unit.maxHpBonus`（`maxHpOf = 基础 + maxHpBonus`），照它来：
   * 复活后 maxHpBonus = 上一次的 maxHpBonus + 基础最大生命（即最大生命翻倍）；hp 满血 = 新的最大生命。
   */
  const baseMax = state.unitTypes[LIZARD]?.maxHp ?? 20;
  // 新最大生命 = 旧最大生命 × 2 → maxHpBonus = (base + prevBonus)*2 − base
  const prevBonus = victim.maxHpBonus ?? 0;
  born.maxHpBonus = baseMax + 2 * prevBonus;
  born.hp = baseMax + born.maxHpBonus;
  api.pushLog(state, victim.owner, '不灭孽蜥的躯体翻涌着再次立起——血量翻倍，复活了。', true);
  return true;
}
