/**
 * **S3：棋盘上一堆散兵，怎么记账**（2026-12-11 立，S3 第一步）。
 *
 *   node --experimental-strip-types scripts/lib/field-s3.ts     ← 自检，打一张小棋盘
 *
 * ── 一句话 ────────────────────────────────────────────────────
 *
 * **不求和，只往格子上记账。** 没有"这支队伍多少战力"这个数。
 *
 *   投送[g]  = 我这一回合能打到 g 上的火力        （我压着谁）
 *   承受[g]  = 我站在 g 上这一回合会挨多少         （谁压着我）
 *   势头[g]  = 投送[g] − 承受[g]
 *
 * ── 为什么是两本账、而不是一个"这格多好"的数 ────────────────────
 *
 * 投送是"打别人的血"，承受是"自己流血的量"。**两个不同人的血不能相减**，
 * 所以只有"势头"才做减法，而且它是**每格一个数**，不是全盘一个结论。
 *
 * ── 一个兵的火力怎么铺到格上（射程 / 溅射在这里）────────────────
 *
 * ```
 * 对每一个敌方目标（或空格）：
 *   在射程内  →  这一枪能打过去
 *   一发不只落在目标格，还按溅射半径铺到旁边的格（(2r+1)² 个）
 * ```
 *
 * **射程和溅射都不在 S1 里，就是在这里生效的**——它们是"往哪些格发"，
 * 不是"有多少火力"。
 *
 * ── `n`（攻击次数）怎么花：投送取上限，承受取最坏 ─────────────────
 *
 * 用户 2026-12-11 14:22：`n` 既是输出倍数，也是投送宽度（可以分打多个目标）。
 * 14:24：偏乐观/偏悲观是战斗风格，以后调，现在先按"投送取能花的上限"。
 *
 * | 账本 | `n` 怎么算 | 为什么 |
 * |---|---|---|
 * | **投送** | 能怎么花就怎么花：n 枪可以全打一格，也可以分打 n 格 | 这是"我的选择"，问的是潜力 |
 * | **承受** | 敌人一定**集中打我最薄的那个** | 这是"对方的选择"，问的是最坏 |
 *
 * ⚠️ 两边**不许共用一个函数**——一个是上限、一个是下界，
 * 混用会让"势头"整体偏一侧，而且不会报错。
 *
 * ── ⚠️ 这一版刻意不做的三件事（别以为忘了）──────────────────
 *
 * 1. **不减护甲**。`投送` 记的是"火力本身"，不是"打掉多少血"。
 *    理由：减甲要指定"打谁"，而 S3 现在是"我先给你多少威胁"，
 *    具体打在谁身上、被谁的甲吃掉多少，是**下一步（两个兵相遇）**的事。
 *    这样做的好处是：空格和敌人**用同一套算法**（空格只是"没人接"），
 *    以后接 S2 时只要把"火力"换成"实际掉的血"，不动结构。
 * 2. **不算视野**（默认全看得见）。视野缺口已知，等它接进来再加。
 * 3. **不算移动力**（S4）。
 */

import type { GameState, PlayerId, Unit } from '../../src/core/types.ts';
import { utype } from '../../src/core/rules.ts';
import { powerS1, type PowerS1 } from './power-s1.ts';

/* ──────────────────────────────────────────────────────────────
 * 类型
 * ────────────────────────────────────────────────────────────── */

/** 棋盘上的一块地：坐标 + 这一回合的两本账 */
export interface FieldCell {
  x: number;
  y: number;
  /** 我这一回合能打到这格的火力（敌方站这就吃这么多，空格也算"打得过去"） */
  send: number;
  /** 我（或我的兵）站在这格时，这一回合会挨多少 */
  take: number;
  /** 势头 = send − take（负 = 这格吃亏） */
  momentum: number;
}

/** 一把账：所有我方能打到 / 站着的格 */
export interface FieldResult {
  /** 以 `y * w + x` 为键 */
  cells: Map<number, FieldCell>;
  w: number;
  h: number;
  /** 这一方所有兵的 S1 四元数（调试用） */
  powers: Map<string, PowerS1>;
}

/* ──────────────────────────────────────────────────────────────
 * 几何
 * ────────────────────────────────────────────────────────────── */

/**
 * 一个兵这一回合的"火力"和"能覆盖的格"。
 *
 * 返回的每个 `{x, y, dmg}` 是"这一格会被这一兵打这么疼"。
 *
 * **溅射**：主目标格拿全额，周围半径 `splash` 格内的格拿 `splashRatio`（引擎 50%）。
 * 引擎的溅射是"伤害 × 0.5 再各自减甲"（`src/core/config.ts` 的 `splashRatio`），
 * 这里先只取 0.5，不减甲（理由见文件头）。
 */
const SPLASH_RATIO = 0.5;

function footprintOf(s: GameState, u: Unit): Array<{ x: number; y: number; dmg: number }> {
  const def = utype(s, u.type);
  const p = powerS1({ maxHp: def.maxHp ?? 1, armor: def.armor ?? 0, atk: def.atk ?? 0, burst: def.burst });
  const range = Math.max(0, def.range ?? 1);
  const splash = Math.max(0, Math.floor(def.splash ?? 0));
  const out: Array<{ x: number; y: number; dmg: number }> = [];

  /* 主目标：射程内（曼哈顿距离 ≤ range）。同格（距离 0）也算——引擎同格打得着。 */
  for (let dy = -range; dy <= range; dy++) {
    for (let dx = -range; dx <= range; dx++) {
      if (Math.abs(dx) + Math.abs(dy) > range) continue;
      const x = u.x + dx;
      const y = u.y + dy;
      if (x < 0 || y < 0 || x >= s.w || y >= s.h) continue;
      out.push({ x, y, dmg: p.hit });
      /* 溅射：以主目标为中心再铺 splash 格 */
      if (splash > 0) {
        for (let sy = -splash; sy <= splash; sy++) {
          for (let sx = -splash; sx <= splash; sx++) {
            if (sx === 0 && sy === 0) continue;
            if (Math.abs(sx) + Math.abs(sy) > splash) continue;
            const xx = x + sx;
            const yy = y + sy;
            if (xx < 0 || yy < 0 || xx >= s.w || yy >= s.h) continue;
            out.push({ x: xx, y: yy, dmg: p.hit * SPLASH_RATIO });
          }
        }
      }
    }
  }
  return out;
}

/* ──────────────────────────────────────────────────────────────
 * 一本账
 * ────────────────────────────────────────────────────────────── */

/**
 * **算一方的两本账**。
 *
 * `me` 是"谁在记账"。返回里：
 *   · `send`：`me` 的兵往每格投送多少火力；
 *   · `take`：`me` 的兵站在某格时，**对面**能往那格投送多少（= 敌方对那格的 send）。
 *
 * 所以"承受"就是"敌人的投送"——**同一件事，只是换个视角看**。
 * 这让两本账的算法完全一致，只是取哪一方的问题。
 */
export function fieldOf(s: GameState, me: PlayerId): FieldResult {
  const cells = new Map<number, FieldCell>();
  const powers = new Map<string, PowerS1>();
  const cellOf = (x: number, y: number): FieldCell => {
    const k = y * s.w + x;
    let c = cells.get(k);
    if (!c) {
      c = { x, y, send: 0, take: 0, momentum: 0 };
      cells.set(k, c);
    }
    return c;
  };

  const ally = s.units.filter((u) => u.owner === me && u.hp > 0);
  const foe = s.units.filter((u) => u.owner !== me && u.hp > 0);

  /* ① 我方投送 */
  for (const u of ally) {
    const def = utype(s, u.type);
    powers.set(u.id, powerS1({ maxHp: def.maxHp ?? 1, armor: def.armor ?? 0, atk: def.atk ?? 0, burst: def.burst }));
    for (const f of footprintOf(s, u)) cellOf(f.x, f.y).send += f.dmg;
  }

  /* ② 我方承受 = 敌方投送（同一套算法，换个 owner） */
  for (const u of foe) {
    for (const f of footprintOf(s, u)) cellOf(f.x, f.y).take += f.dmg;
  }

  /* ③ 势头 */
  for (const c of cells.values()) c.momentum = c.send - c.take;
  return { cells, w: s.w, h: s.h, powers };
}

/* ──────────────────────────────────────────────────────────────
 * 打印（自检 / 人看）
 * ────────────────────────────────────────────────────────────── */

/** 把一张账打成方阵，`send/take` 两行并排，`momentum` 单独一张 */
export function printField(f: FieldResult, title: string): void {
  const pad = (v: number): string => (v === 0 ? '  ·' : String(Math.round(v)).padStart(3));
  for (const [name, pick] of [
    ['投送（我打到这格的火力）', (c: FieldCell): number => c.send],
    ['承受（站这格会挨多少）', (c: FieldCell): number => c.take],
    ['势头（投送 − 承受）', (c: FieldCell): number => c.momentum],
  ] as const) {
    console.log(`\n${title} · ${name}`);
    for (let y = 0; y < f.h; y++) {
      const row: string[] = [];
      for (let x = 0; x < f.w; x++) {
        const c = f.cells.get(y * f.w + x);
        row.push(pad(c ? pick(c) : 0));
      }
      console.log('  ' + row.join(''));
    }
  }
}
