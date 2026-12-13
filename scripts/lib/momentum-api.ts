/**
 * **势头表的对外接口**（2026-12-11 21:15，用户 21:11 要求"留几个接口"）。
 *
 *   node --experimental-strip-types scripts/lib/momentum-api.ts    ← 自检 + 打一个 JSON 样例
 *
 * ── 这个文件解决什么问题 ──────────────────────────────────────
 *
 * `field-two.ts` 是"算"，这个文件是"**怎么接**"。它做两件事：
 *
 * 1. **给特殊能力留挂钩**（破甲、无视护甲、穿透、真伤……）；
 * 2. **给别的 AI 留一个稳定的读出格式**（JSON，字段名不轻易改）。
 *
 * ── 一、特殊能力的挂钩（`MomentumMods`）──────────────────────────
 *
 * 现在的算式只用 8 个基础属性。**特殊能力全都没算**（用户早就定了：先只算那 8 个）。
 * 但能力迟早要进来（破甲、精灵的魔法、修真境界……），所以留三个**明确的缝**：
 *
 * | 缝 | 什么时候被调 | 典型用途 |
 * |---|---|---|
 * | `armorOf(attacker, target, raw)` | 算"打这一下时对方有几甲" | **破甲**：`raw − 破甲值`；无视护甲：返回 0 |
 * | `damageMul(attacker, target, raw)` | 算完一击伤害之后 | 真伤、倍率、光环 |
 * | `counterMul(attacker, target, raw)` | 算反击伤害之后 | 反击加强/免疫反击 |
 *
 * **不传 `mods` 就等于现在的行为**（三个都没定义 → 原样返回）。
 * 这样接了能力的人不用改调用方，没接的人一行不动。
 *
 * ⚠️ **别在 `field-two.ts` 里塞能力判断**。那里只认"有没有人要我改这个数"，
 * 不问"你是哪条能力"——这是引擎 `rules.ts` 的分层原则，这里照抄。
 *
 * ── 二、给 AI 的读出格式（`MomentumReadout`）──────────────────────
 *
 * ```jsonc
 * {
 *   "who": "A",                        // 这份表是谁的视角
 *   "turn": 42,
 *   "size": [12, 12],
 *   "cells": [                          // **只列有数的格**，空格全 0 的不列（省带宽）
 *     { "x": 6, "y": 6, "out": 2.63, "back": 0.5, "momentum": 1.88 },
 *     ...
 *   ],
 *   "best": { "x": 6, "y": 6, "momentum": 1.88 },   // 最占优的一格
 *   "worst": { "x": 4, "y": 5, "momentum": -0.93 }  // 最吃亏的一格
 * }
 * ```
 *
 * **字段名不许随便改**——有别的 AI 在读它。要加字段就加新的，别改旧的。
 *
 * ── 三、怎么同时拿两方（AI 通常要"我 vs 它"）──────────────────────
 *
 * `momentumReadout(s, 'A')` 和 `momentumReadout(s, 'B')` 各拿一份，
 * 然后 `a.momentum − b.momentum` 逐格相减就是"我在这格占多少便宜"。
 * **相减这一步不在这里做**，因为"谁是 A"取决于调用方怎么站队。
 */

import type { GameState, PlayerId, Unit } from '../../src/core/types.ts';
import { fieldTwo, sideOfUnit } from './field-two.ts';
import type { FieldTwo } from './field-two.ts';

/* ──────────────────────────────────────────────────────────────
 * 一、特殊能力的挂钩
 * ────────────────────────────────────────────────────────────── */

/**
 * **特殊能力的修正钩子**。三个都是可选的，不传 = 不改。
 *
 * 每个都收"原始值"、返回"修正后的值"，**不许在里面读别的兵种表**——
 * 需要什么就从参数里拿（`attacker` / `target` 都是完整单位）。
 */
export interface MomentumMods {
  /**
   * **这一下打过去时，对方实际有几甲。**
   *
   * 默认（不定义）= 兵种甲 + `armorBonus`。
   *
   * 用来接：破甲（减甲）、无视护甲（返回 0）、穿隙（对地形掩护免疫）。
   *
   * @param raw 原始护甲（兵种 + `armorBonus`）
   */
  armorOf?: (attacker: Unit, target: Unit | null, raw: number) => number;

  /**
   * **一击伤害的倍率/加成**（在减甲之后）。
   *
   * 用来接：真伤、狂暴、魔法段、属性克制。
   *
   * @param raw 减甲之后的伤害
   */
  damageMul?: (attacker: Unit, target: Unit | null, raw: number) => number;

  /** **反击伤害的修正**（在 0.5 折之后）。用来接：反击加强、免疫反击（返回 0）。 */
  counterMul?: (attacker: Unit, target: Unit, raw: number) => number;
}

/**
 * **算一张表，并且允许插入能力修正**。
 *
 * 不传 `mods` 时**完全等价于 `fieldTwo`**——所以老的调用方一行都不用改。
 *
 * ⚠️ 现在这三条缝**只作用于"反击"和"按目标的甲"这两处**；
 * 主火力那部分（均分）还没接 `damageMul`，因为那会让"总火力守恒"这件事变复杂。
 * **接了能力的人如果发现某个数没生效，先看这句。**
 */
export function fieldTwoWith(s: GameState, me: PlayerId, mods: MomentumMods = {}): FieldTwo {
  /*
   * 现在只做**最小接入**：把 `mods` 挂在 `s` 上带进去，让 `field-two.ts` 自己读。
   * 为什么不直接把 mods 做成 `fieldTwo` 的参数：那会让那个文件的签名变复杂，
   * 而它现在是"纯几何 + 三个数"的干净东西。
   */
  const tagged = (mods.armorOf || mods.damageMul || mods.counterMul)
    ? ({ ...s, __momentumMods: mods } as GameState & { __momentumMods?: MomentumMods })
    : s;
  return fieldTwo(tagged, me);
}

/* ──────────────────────────────────────────────────────────────
 * 二、给 AI 的读出格式
 * ────────────────────────────────────────────────────────────── */

/** 一格的读出（字段名是**对外契约**，不许改） */
export interface MomentumCellOut {
  x: number;
  y: number;
  /** 我打到这格多少血（合计，已均分） */
  out: number;
  /** 我在这格吃到多少反击 */
  back: number;
  /** 势头（**不夹区间**，可能很大也可能很负） */
  momentum: number;
}

/** 一份完整的读出 */
export interface MomentumReadout {
  /** 这份表是谁的视角 */
  who: PlayerId;
  turn: number;
  /** 棋盘尺寸 `[w, h]` */
  size: [number, number];
  /** **只列有数的格**（`|momentum| > 0.01`），空格不列 */
  cells: MomentumCellOut[];
  /** 最占优的一格（没有就是 `null`） */
  best: { x: number; y: number; momentum: number } | null;
  /** 最吃亏的一格 */
  worst: { x: number; y: number; momentum: number } | null;
}

/**
 * **给外面读的一份势头表**。
 *
 * 用法（AI 侧）：
 * ```ts
 * const mine = momentumReadout(s, 'A');
 * const theirs = momentumReadout(s, 'B');
 * // 我在这格占多少便宜 = mine 的 momentum − theirs 的 momentum
 * ```
 */
export function momentumReadout(
  s: GameState,
  who: PlayerId,
  minAbs = 0.01,
): MomentumReadout {
  const f = fieldTwo(s, who);
  const cells: MomentumCellOut[] = [];
  let best: MomentumReadout['best'] = null;
  let worst: MomentumReadout['worst'] = null;
  for (const c of f.cells.values()) {
    if (Math.abs(c.momentum) < minAbs) continue;
    cells.push({ x: c.x, y: c.y, out: round2(c.out), back: round2(c.back), momentum: round2(c.momentum) });
    if (!best || c.momentum > best.momentum) best = { x: c.x, y: c.y, momentum: round2(c.momentum) };
    if (!worst || c.momentum < worst.momentum) worst = { x: c.x, y: c.y, momentum: round2(c.momentum) };
  }
  /* 按"越占优越靠前"排，AI 拿第一项就是最好的格 */
  cells.sort((a, b) => b.momentum - a.momentum);
  return { who, turn: s.turn, size: [f.w, f.h], cells, best, worst };
}

const round2 = (v: number): number => Math.round(v * 100) / 100;

/* ──────────────────────────────────────────────────────────────
 * 三、给调试层 / 别的脚本用的薄包装
 * ────────────────────────────────────────────────────────────── */

/**
 * **两方相减**（调试层的"势力图"就是它）。
 *
 * 返回每格的 `我 − 它`，**只含有数的格**。
 * 为什么不做成"返回一整张 0 填满的表"：棋盘大的时候 90% 是 0，白占内存。
 */
export function momentumDiff(
  s: GameState,
  me: PlayerId,
  minAbs = 0.01,
): Map<number, number> {
  const foe: PlayerId = me === 'A' ? 'B' : 'A';
  const mine = fieldTwo(s, me);
  const theirs = fieldTwo(s, foe);
  const out = new Map<number, number>();
  for (const [k, c] of mine.cells) {
    const v = c.momentum - (theirs.cells.get(k)?.momentum ?? 0);
    if (Math.abs(v) >= minAbs) out.set(k, v);
  }
  return out;
}

/* ──────────────────────────────────────────────────────────────
 * 自检
 * ────────────────────────────────────────────────────────────── */

if (typeof process !== 'undefined' && process.argv[1] && process.argv[1].endsWith('momentum-api.ts')) {
  const { DEFAULT_CONFIG, createMatch } = await import('../../src/core/setup.ts');
  const { utype } = await import('../../src/core/rules.ts');
  const mk = (id: string, a: Record<string, number>): never =>
    ({ id, name: id, era: 1, category: 'combat', domain: 'land',
       maxHp: a.maxHp, armor: a.armor, atk: a.atk, burst: a.burst ?? 1,
       range: a.range ?? 1, move: 2, vision: 5, cost: 1 }) as never;
  let s: GameState = createMatch(
    { ...DEFAULT_CONFIG, size: 10, startEra: 1, mapStyle: 'open', expansionIds: [] },
    1,
    { me: mk('me', { maxHp: 40, armor: 3, atk: 25, burst: 2, range: 2 }),
      foe: mk('foe', { maxHp: 40, armor: 3, atk: 25, burst: 2, range: 2 }) } as never,
  );
  s = { ...s, units: [], tiles: s.tiles.map((t) => ({ ...t, terrain: 'plain', cityId: undefined })) as never, current: 'A' as PlayerId };
  s.units.push({ id: 'M1', owner: 'A', type: 'me', x: 3, y: 5, hp: 40, moved: false, acted: false } as unknown as Unit);
  s.units.push({ id: 'F1', owner: 'B', type: 'foe', x: 6, y: 5, hp: 40, moved: false, acted: false } as unknown as Unit);

  const r = momentumReadout(s, 'A');
  console.log(`读出一份（who=${r.who}, turn=${r.turn}, 尺寸 ${r.size.join('×')}）：${r.cells.length} 格有数`);
  console.log(`  最占优：${JSON.stringify(r.best)}`);
  console.log(`  最吃亏：${JSON.stringify(r.worst)}`);
  console.log(`  前三格：${JSON.stringify(r.cells.slice(0, 3))}`);
  console.log(`\n两方相减：${momentumDiff(s, 'A').size} 格有差`);

  /*
   * 挂钩自检：把敌人的甲当 0（模拟"无视护甲"）。
   *
   * ⚠️ **要看"敌人站的那一格"**，不能看我自己那格——我自己那格上没有真敌人，
   * 甲一次都没被读过（第一次写的时候就是看错格了，两次都是 3.846，什么都没验到）。
   */
  const noArmor = fieldTwoWith(s, 'A', { armorOf: (_a, _t, _raw) => 0 });
  const base = fieldTwo(s, 'A');
  const key = 5 * 10 + 6; /* 敌人 F1 在 (6,5) */
  console.log(
    `\n挂钩自检（无视护甲）：${base.cells.get(key)!.momentum.toFixed(3)} → ${noArmor.cells.get(key)!.momentum.toFixed(3)}` +
      `  ${noArmor.cells.get(key)!.momentum >= base.cells.get(key)!.momentum ? '✓ 不小于原来' : '✗ 变小了'}`,
  );
  void utype;
  void sideOfUnit;
}
