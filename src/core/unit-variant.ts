/**
 * 逐单位的**兵种变体**（2026-12-09）。
 *
 * ── 为什么需要它 ────────────────────────────────────────────────
 *
 * 引擎里的攻/甲/血/射程/视野都只读 `state.unitTypes[type]`——**没有实例级字段**
 * （唯一的例外是 `maxHpBonus`）。所以"只给某些兵 +1 射程"这件事，只有两条路：
 *
 *   ① 改 `unitTypes` 里那份定义 —— 会连带改到**所有用这个兵种的人**，包括敌人；
 *   ② **派生一个兵种 id**（本文件），只让指定的兵改成那个 id。
 *
 * ② 是这个项目一直在用的做法，之前分散在三个地方各写了一遍：
 *   · `roguelike/battle.ts` 的 `variantOf`（我军攻/移/甲/血，id 前缀 `rg:`）；
 *   · `core/roguelike/items.ts` 的 `registerGearVariant`（装备，id 后缀 `#g:`）；
 *   · 关卡困难要求的 `enemyTypeStats`（敌军射程/视野，id 前缀 `lv:`）。
 *
 * 2026-12-09 统一到这里：**只保留一份克隆逻辑**，各调用方通过 `id` / `name`
 * 保留自己原来的写法——**id 格式一个字都不改**，旧存档和回放还能解析。
 *
 * ── 为什么必须登记进兵种表 ──────────────────────────────────────
 *
 * 规则层不认识"某个兵的临时属性"，只认识 `type → def`。变体必须是
 * `unitTypes` 里真实存在的一项，否则寻路、攻击判定、面板、AI 估值都会查不到它。
 * `state.unitTypes` 是每局一份的拷贝（`createMatch` 复制），登记不会外泄。
 */

import type { GameState, UnitTypeDef } from './types.ts';

/** 默认命名空间；关卡一侧用这个 */
const DEFAULT_PREFIX = 'lv:';

export interface UnitStatPlus {
  range?: number;
  vision?: number;
  atk?: number;
  move?: number;
  armor?: number;
  hp?: number;
}

export interface UnitStatVariantOptions {
  /**
   * 显式指定变体 id。
   *
   * 给调用方保留**自己原来的 id 格式**用的：肉鸽的 `rg:…@…@…@…`、
   * 装备的 `militia#g:mail+sword` 都是会被存档和回放引用的，
   * 统一实现不该顺手把它们改掉。
   */
  id?: string;
  artId?: string;
  /** 显式指定名字（装备变体要在面板上显示"兵·剑甲"这种） */
  name?: string;
}

/**
 * 从一个兵种 id 剥回**原始兵种**（2026-12-11）。
 *
 * 变体 id 有三种来源，全都以原兵种 id 为前缀/主体：
 *   · 关卡困难要求：`lv:archer@1@1@0@0@0@0`
 *   · 肉鸽我军加成：`rg:militia@2@1@0@0`（还会套娃：`rg:rg:…`）
 *   · 装备：`militia#g:sword+mail`
 *
 * **凡是要拿"兵种"和作者写的 id 比对的地方，都必须先过这一层。**
 * 3-3 的斩首目标就栽在这：开启「百步穿杨」之后敌方弓手变成了 `lv:archer@…`，
 * 而目标写的是 `archer`，场上一个也匹配不上 —— 开局直接判"敌方弓手全灭"。
 */
export function baseUnitType(type: string): string {
  let t = type;
  for (;;) {
    if (t.startsWith('lv:')) {
      t = t.slice(3).split('@')[0]!;
      continue;
    }
    if (t.startsWith('rg:')) {
      t = t.slice(3).split('@')[0]!;
      continue;
    }
    const gearAt = t.indexOf('#g:');
    if (gearAt > 0) {
      t = t.slice(0, gearAt);
      continue;
    }
    return t;
  }
}

/**
 * 给 `type` 造一个带增量的变体，返回变体 id；增量全为 0 时原样返回 `type`。
 *
 * 幂等：同一组增量（或同一个显式 id）重复调用拿到同一个 id。
 * 增量允许为负，结果夹到引擎的合理下界（射程/视野 ≥1，血量 ≥1，其余 ≥0）。
 */
export function unitStatVariant(
  types: Record<string, UnitTypeDef>,
  type: string,
  plus: UnitStatPlus,
  opts: UnitStatVariantOptions = {},
): string {
  const def = types[type];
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
  const id = opts.id ?? `${DEFAULT_PREFIX}${type}@${range}@${vision}@${atk}@${move}@${armor}@${hp}`;
  if (!types[id]) {
    types[id] = {
      ...def,
      id,
      /* 面板与棋盘模型沿用原兵种：变体只改数值，不该长得不一样 */
      artId: opts.artId ?? def.artId ?? type,
      ...(opts.name ? { name: opts.name } : {}),
      range: Math.max(1, def.range + range),
      vision: Math.max(1, def.vision + vision),
      atk: Math.max(0, def.atk + atk),
      move: Math.max(0, def.move + move),
      armor: Math.max(0, def.armor + armor),
      maxHp: Math.max(1, def.maxHp + hp),
    };
  }
  return id;
}

/**
 * 把场上**符合条件的那一方**的这种兵全部换成变体（关卡困难要求用）。
 *
 * 只换 `type` 完全等于原型的兵：已经是变体的（比如肉鸽套了两层的）不动，
 * 免得把别的系统派生出来的 id 又套一层。
 */
export function applyVariantToSeat(
  s: GameState,
  seat: (owner: string) => boolean,
  type: string,
  plus: UnitStatPlus,
): number {
  const id = unitStatVariant(s.unitTypes, type, plus);
  if (id === type) return 0;
  const before = s.unitTypes[type];
  const after = s.unitTypes[id];
  let changed = 0;
  for (const u of s.units) {
    if (u.type !== type || !seat(u.owner)) continue;
    u.type = id;
    /* 变体可能改了 maxHp：把差值带到当前血量上，不然会凭空少血 */
    if (before && after && after.maxHp !== before.maxHp) {
      u.hp = Math.max(1, Math.min(after.maxHp, u.hp + (after.maxHp - before.maxHp)));
    }
    changed += 1;
  }
  return changed;
}
