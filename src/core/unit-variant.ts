/**
 * 逐单位的**兵种变体**（2026-12-09）。
 *
 * ── 为什么需要它 ────────────────────────────────────────────────
 *
 * 引擎里的攻/甲/血/射程/视野都只读 `state.unitTypes[type]`——**没有实例级字段**
 * （唯一的例外是 `maxHpBonus`）。所以"只给某些兵 +1 射程"这件事，
 * 只有两条路：
 *
 *   ① 改 `unitTypes` 里那份定义 —— 那会连带改到**所有用这个兵种的人**，
 *      包括敌人；如果在关卡里给敌人加射程，玩家同兵种也会挨一刀。
 *   ② **派生一个兵种 id**（本文件），只让指定的兵改成那个 id。
 *
 * 肉鸽那边（`roguelike/battle.ts` 的 `variantOf`）早就用 ② 了，但它只支持
 * 攻/移/甲/血。这里补上**射程与视野**，并且放在核心——关卡、扩展都能用。
 *
 * ── 为什么要登记进本局兵种表 ────────────────────────────────────
 *
 * 规则层是纯函数式的：它不认识"某个兵的临时属性"，只认识 `type → def`。
 * 所以变体必须是 `state.unitTypes` 里**真实存在的一项**，否则寻路、攻击判定、
 * 面板、AI 估值全都会查不到这个兵种。`state.unitTypes` 是每局一份的拷贝
 * （`createMatch` 复制），登记进去不会外泄到别的对局。
 */

import type { GameState, UnitTypeDef } from './types.ts';

/** 变体 id 的命名空间，和肉鸽的 `rg:` 分开，避免两边撞车 */
const VARIANT_PREFIX = 'lv:';

export interface UnitStatPlus {
  range?: number;
  vision?: number;
  atk?: number;
  move?: number;
  armor?: number;
  hp?: number;
}

/**
 * 给 `type` 造一个带增量的变体，返回变体 id；没有增量时原样返回 `type`。
 *
 * 幂等：同一组增量重复调用会拿到同一个 id，不会把表越撑越大。
 * 增量允许为负，但结果会夹到引擎的合理下界（射程/视野 ≥1，血量 ≥1，其余 ≥0）。
 */
export function unitStatVariant(s: GameState, type: string, plus: UnitStatPlus): string {
  const def = s.unitTypes[type];
  if (!def) return type;
  const range = plus.range ?? 0;
  const vision = plus.vision ?? 0;
  const atk = plus.atk ?? 0;
  const move = plus.move ?? 0;
  const armor = plus.armor ?? 0;
  const hp = plus.hp ?? 0;
  if (range === 0 && vision === 0 && atk === 0 && move === 0 && armor === 0 && hp === 0) {
    return type;
  }
  const id = `${VARIANT_PREFIX}${type}@${range}@${vision}@${atk}@${move}@${armor}@${hp}`;
  if (!s.unitTypes[id]) {
    const clone: UnitTypeDef = {
      ...def,
      id,
      /* 面板与棋盘模型沿用原兵种：变体只改数值，不该长得不一样 */
      artId: def.artId ?? type,
      range: Math.max(1, def.range + range),
      vision: Math.max(1, def.vision + vision),
      atk: Math.max(0, def.atk + atk),
      move: Math.max(0, def.move + move),
      armor: Math.max(0, def.armor + armor),
      maxHp: Math.max(1, def.maxHp + hp),
    };
    s.unitTypes[id] = clone;
  }
  return id;
}

/** 把场上**某一方**的这种兵全部换成变体（用于困难要求给敌军加射程/视野） */
export function applyVariantToSeat(
  s: GameState,
  seat: (owner: string) => boolean,
  type: string,
  plus: UnitStatPlus,
): number {
  const id = unitStatVariant(s, type, plus);
  if (id === type) return 0;
  let changed = 0;
  for (const u of s.units) {
    if (u.type !== type || !seat(u.owner)) continue;
    u.type = id;
    /* 变体改了 maxHp：按比例带上当前血量，不然会凭空少血 */
    const before = s.unitTypes[type];
    const after = s.unitTypes[id];
    if (before && after && after.maxHp !== before.maxHp) {
      u.hp = Math.max(1, Math.min(after.maxHp, u.hp + (after.maxHp - before.maxHp)));
    }
    changed += 1;
  }
  return changed;
}
