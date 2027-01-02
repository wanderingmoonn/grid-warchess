/**
 * 天人感应（8 级 · 大乘期获得）—— 2027-01-02 用户定。
 *
 * 规则（用户原话）：「任何非状态类来源的伤害有 50% 的概率闪避掉」。
 *
 * 「状态类来源」怎么认（两种都算）：
 *   · 这是内源损耗（`attrition: true`）——中毒、灼烧、腐烂、维护费、自损、溺水……
 *     这些是"血在自己掉"，不是被打；它们全部走 `attrition`（见 rules 的 hurtUnit）；
 *   · 或者来源名是某条**已注册状态的名字**（`STATUS_REGISTRY` 里 `name` 对得上）——
 *     比如「灼烧」「中毒」；这类也归"状态类来源"。
 *
 * 其余（普通攻击、技能、地形、自爆、雷暴……）都是"非状态类"，50% 概率闪避：
 *   · 闪避 = 在 `hurtUnit` 的「即将掉血前」钩子（`onBeforeLoseHp`）里把这一下的伤害**全减掉**
 *     （返回 `amount`）；核心看到 `toHp <= 0` 就直接不扣血。
 *   · 掷骰走核心唯一随机入口 `hashPick`（按 (seed, turn, salt) 散列、不推进种子——
 *     回放/联机一致）。salt 混入单位 id 哈希和这一下的来源名，避免同一回合里所有伤害同一个结果。
 *
 * 只对**身上有「天人感应」能力的单位**生效（目标侧判定）。
 */

import type { AbilityDef } from '../../abilities.ts';
import type { GameState, Unit } from '../../types.ts';
import { STATUS_REGISTRY } from '../../statuses.ts';

export const TIAN_REN_GAN_YING_ID = 'tian-ren-gan-ying';
export const TIAN_REN_GAN_YING_NAME = '天人感应';
export const TIAN_REN_GAN_YING_MIN_RANK = 8;
/** 闪避概率（50%） */
export const TIAN_REN_GAN_YING_DODGE = 0.5;

export const TIAN_REN_GAN_YING: AbilityDef = {
  id: TIAN_REN_GAN_YING_ID,
  name: TIAN_REN_GAN_YING_NAME,
  summary: `任何非状态类来源的伤害有 ${Math.round(TIAN_REN_GAN_YING_DODGE * 100)}% 的概率闪避掉。`,
  group: 'defense',
  // 不带钩子：闪避要挂在 `ExpansionHooks.onBeforeLoseHp`（减伤出口）上，见 hooks.ts 的
  // `onBeforeLoseHp: ({ victim, ... }) => tianRenGanYingCut(...)`。
};

/** 这个来源名是不是某个已注册状态的名字（即"状态类来源"） */
export function isStatusSourceName(name: string | undefined): boolean {
  if (!name) return false;
  for (const def of Object.values(STATUS_REGISTRY)) {
    if (def.name === name) return true;
  }
  return false;
}

/**
 * 「天人感应」这一下伤害该减掉多少（0 = 不闪 / 不是这条能力的单位）。
 * `sourceName` / `attrition` 用来判断"状态类来源"；其余一律 50% 掷骰。
 * `roll` 是 [0,1) 的随机值（由调用方从核心随机入口取好）。
 */
export function tianRenGanYingCut(c: {
  victim: Unit;
  amount: number;
  attrition?: boolean;
  sourceName?: string;
  roll: number;
  probability?: number;
}): number {
  if (c.amount <= 0) return 0;
  if (!(c.victim.extraAbilities ?? []).includes(TIAN_REN_GAN_YING_ID)) return 0;
  // 状态类来源：内源损耗，或来源名就是某条状态的名字 → 不闪
  if (c.attrition === true) return 0;
  if (isStatusSourceName(c.sourceName)) return 0;
  const p = c.probability ?? TIAN_REN_GAN_YING_DODGE;
  if (p <= 0) return 0;
  if (p >= 1) return c.amount;
  return c.roll < p ? c.amount : 0;
}

/** 给 hooks.ts 用的取骰子函数类型（由它把 api.hashPick 传进来） */
export type DodgeRoll = (s: GameState, salt: number) => number;
