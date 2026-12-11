/**
 * **S3：棋盘上一堆散兵，怎么记账**（2026-12-11；S3-b 起记的是"掉的血"）。
 *
 *   node --experimental-strip-types scripts/lib/field-s3.ts     ← 自检，打一张小棋盘
 *
 * ── 一句话 ────────────────────────────────────────────────────
 *
 * **不求和，只往格子上记账。** 没有"这支队伍多少战力"这个数。
 *
 *   send[g] = 我站在 g 上，这一回合能打掉别人多少血   （我压着谁）
 *   take[g] = 我站在 g 上，这一回合会掉多少血         （谁压着我）
 *   势头[g] = send[g] − take[g]
 *
 * 两边**都是血**（S3-b 改的）。S3-a 记的是"火力"，不减甲，那时 65 攻打 13 甲
 * 和打 1 甲在账上一模一样——这是错的。
 *
 * ── 为什么必须两本账 ──────────────────────────────────────────
 *
 * "打别人掉的血"和"自己掉的血"是**两个人的血**，不能合成一个"这格多好"的数。
 * 只有"势头"才做减法，而且它是**每格一个数**，不是全盘一个结论。
 *
 * ── 减甲从哪来（不许自己写 `攻 − 甲`）─────────────────────────
 *
 * 用引擎的 `computeDamage`（纯函数、不改状态），传一个**假防守方**：
 * 坐标就在那一格（决定地形掩护和距离折扣），甲按"这一格站着的东西"给。
 * **减甲、破甲、地形、扩展修正全在里面**，我们一点都不复制规则。
 *
 * ── 空格怎么算：当成"0 攻 / 0 甲 / 1 血"的兵（用户 2026-12-11 14:43 定）──
 *
 * 为什么是这个而不是"标准兵"：**这样空格几乎退化回单兵矢量本身**。
 *
 *   · 甲 0 → 我打到空格的数 = 我的一击伤害 × 次数，**不减任何东西**；
 *   · 1 血 → "这一格上还剩多少条命"是有限的，不会变成无穷；
 *   · 0 攻 → 空格不会反过来打我（`take` 自然为 0）。
 *
 * 上一版用的是"标准兵（甲 3）"，那等于每格都替我扣掉 3 点伤害，
 * 不是退化、是又加了一个外部参照。现在这个常数 `VOID_UNIT` 就是"什么都不挡"。
 *
 * ── `n`（攻击次数）怎么花 ─────────────────────────────────────
 *
 * 用户 14:22：`n` 既是输出倍数，也是投送宽度（可以分打多个目标）。
 * 14:24：偏乐观/偏悲观是战斗风格，以后调，**现在按"投送取上限"**。
 *
 * | 账本 | `n` 怎么算 |
 * |---|---|
 * | **send** | 取上限：n 枪都打在"掉血最多"的那个目标上 |
 * | **take** | 取下界：敌人一定集中打我最薄的那个 |
 *
 * ── 这一版还没做的 ────────────────────────────────────────────
 *
 * 1. **视野**：默认全看得见。
 * 2. **移动力**：S4。
 * 3. **反击**：只算"我主动打别人"，没算"我打它时它反手砍我"——那是两兵相遇（S2）。
 * 4. **溅射的精确口径**：现在按"主目标伤害 × 0.5 再减自己的甲"，
 *    引擎是"再算一遍完整伤害 × 0.5"，能力/真伤部分我们没跟。标准兵（能力全空）
 *    下两者一致，接了能力兵种才会差。
 */

import type { GameState, PlayerId, Unit } from '../../src/core/types.ts';
import { computeDamage, utype } from '../../src/core/rules.ts';
import { powerS1, type PowerS1 } from './power-s1.ts';

/**
 * **空格的样子**：0 攻 / 0 甲 / 1 血（用户 2026-12-11 14:43 定）。
 *
 * 它是"什么都不挡、也不还手"的一格，于是账本能退化回单兵矢量：
 * 打空格的数就等于我自己的伤害，不减任何东西。
 */
export const VOID_UNIT = { atk: 0, armor: 0, hp: 1 } as const;

/** 引擎里溅射的折扣（`src/core/config.ts` 的 `splashRatio`） */
const SPLASH_RATIO = 0.5;

/* ──────────────────────────────────────────────────────────────
 * 类型
 * ────────────────────────────────────────────────────────────── */

export interface FieldCell {
  x: number;
  y: number;
  /** 我站在这格，打到别人能掉多少血（取最划算的那个目标；没人可打就看标准兵） */
  send: number;
  /** 我站在这格，会被打掉多少血 */
  take: number;
  /** 势头 = send − take */
  momentum: number;
}

export interface FieldResult {
  cells: Map<number, FieldCell>;
  w: number;
  h: number;
  powers: Map<string, PowerS1>;
}

/* ──────────────────────────────────────────────────────────────
 * 引擎外套：让 computeDamage 能算
 * ────────────────────────────────────────────────────────────── */

/**
 * **假防守方**：只提供三件事——**位置**（地形掩护、距离折扣）、**护甲**、**所属方**。
 * 不给血量（掉多少血由 `computeDamage` 返回）。
 */
function dummyAt(owner: PlayerId, x: number, y: number, armor: number): Unit {
  return {
    id: `__dummy-${x}-${y}`,
    owner,
    type: '__dummy',
    x,
    y,
    hp: 9999,
    armorBonus: armor,
    moved: false,
    acted: false,
  } as unknown as Unit;
}

/**
 * 把 `__dummy` 兵种定义塞进局面（甲设 0，实际护甲全走 `armorBonus`，
 * 这样同一份定义能当任意甲用）。
 *
 * 缓存按原局面对象记，**不改原局面**。
 */
const dummyCache = new WeakMap<GameState, GameState>();
function withDummyType(s: GameState): GameState {
  const hit = dummyCache.get(s);
  if (hit) return hit;
  const out: GameState = {
    ...s,
    unitTypes: {
      ...s.unitTypes,
      __dummy: {
        id: '__dummy',
        name: '__dummy',
        era: 1,
        category: 'combat',
        domain: 'land',
        maxHp: 9999,
        armor: 0,
        atk: 0,
        burst: 1,
        range: 1,
        move: 0,
        vision: 0,
        cost: 0,
      } as never,
    },
  };
  dummyCache.set(s, out);
  return out;
}

/* ──────────────────────────────────────────────────────────────
 * 一个人打到哪些格、每格掉多少血
 * ────────────────────────────────────────────────────────────── */

/**
 * @param armorAt 每格站着的东西的甲（空格给 `VOID_UNIT.armor` = 0）
 */
function strikeGrid(
  s: GameState,
  attacker: Unit,
  armorAt: (x: number, y: number) => number,
): Map<number, number> {
  const def = utype(s, attacker.type);
  const range = Math.max(0, def.range ?? 1);
  const splash = Math.max(0, Math.floor(def.splash ?? 0));
  const out = new Map<number, number>();
  const add = (x: number, y: number, v: number): void => {
    if (v <= 0) return;
    const k = y * s.w + x;
    out.set(k, (out.get(k) ?? 0) + v);
  };

  for (let dy = -range; dy <= range; dy++) {
    for (let dx = -range; dx <= range; dx++) {
      if (Math.abs(dx) + Math.abs(dy) > range) continue;
      const x = attacker.x + dx;
      const y = attacker.y + dy;
      if (x < 0 || y < 0 || x >= s.w || y >= s.h) continue;

      /* 主目标：全额，减它自己的甲 */
      add(x, y, computeDamage(s, attacker, dummyAt('B', x, y, armorAt(x, y))));

      /* 溅射：以主目标为中心铺 splash 格，吃 50%，**各自减自己的甲** */
      if (splash > 0) {
        for (let sy = -splash; sy <= splash; sy++) {
          for (let sx = -splash; sx <= splash; sx++) {
            if (sx === 0 && sy === 0) continue;
            if (Math.abs(sx) + Math.abs(sy) > splash) continue;
            const xx = x + sx;
            const yy = y + sy;
            if (xx < 0 || yy < 0 || xx >= s.w || yy >= s.h) continue;
            const raw = computeDamage(s, attacker, dummyAt('B', xx, yy, 0));
            add(xx, yy, Math.max(0, Math.round(raw * SPLASH_RATIO) - armorAt(xx, yy)));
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

/** 一个"目标"：可能是具体的兵，也可能是"空格上的标准兵" */
interface Target {
  key: string;
  x: number;
  y: number;
  armor: number;
}

export function fieldOf(s: GameState, me: PlayerId): FieldResult {
  const sd = withDummyType(s);
  const cells = new Map<number, FieldCell>();
  const powers = new Map<string, PowerS1>();
  const cellOf = (x: number, y: number): FieldCell => {
    const k = y * sd.w + x;
    let c = cells.get(k);
    if (!c) {
      c = { x, y, send: 0, take: 0, momentum: 0 };
      cells.set(k, c);
    }
    return c;
  };

  const ally = sd.units.filter((u) => u.owner === me && u.hp > 0);
  const foe = sd.units.filter((u) => u.owner !== me && u.hp > 0);
  const occupantAt = new Map<number, Unit>();
  for (const u of sd.units) if (u.hp > 0) occupantAt.set(u.y * sd.w + u.x, u);

  /**
   * **一方打到哪些格、每格打掉多少血**，按"目标"分开记。
   *
   * 返回：格 index → （目标 key → 掉血）
   */
  const fireOf = (side: PlayerId): Map<number, Map<string, number>> => {
    const out = new Map<number, Map<string, number>>();
    const mine = side === me ? ally : foe;
    const theirs = side === me ? foe : ally;

    /* 目标表：对手的具体兵 + "空格上的标准兵"（key 用坐标，保证唯一） */
    /*
     * ⚠️ **`std` 档必须放在最前面**，而且后面同坐标的具体兵要"顶替"它。
     *
     * 原因：`send` 是"取最划算的目标"，`Math.max` 天然偏向**甲更薄**的那个。
     * 若 `std`（甲 3）和"13 甲的厚兵"同格并存，`max` 永远选 `std`——
     * 于是打厚甲的价值被抹平（实测：65 打 13 甲在账上是 62 而不是 52）。
     * 所以：**一格上站着具体的兵，就用它的甲，`std` 只在真空格上说话。**
     */
    const targets: Target[] = [
      { key: 'void', x: -1, y: -1, armor: VOID_UNIT.armor }, /* 最先算，后面可被顶替 */
      ...theirs.map((t) => ({
        key: `u:${t.id}`,
        x: t.x,
        y: t.y,
        armor: (utype(sd, t.type).armor ?? 0) + (t.armorBonus ?? 0),
      })),
    ];

    for (const shooter of mine) {
      const def = utype(sd, shooter.type);
      /* ⚠️ S1 第 3 版起 `burst` 不在矢量里了（用户 15:44），它在外面单独乘 */
      powers.set(shooter.id, powerS1({
        maxHp: def.maxHp ?? 1,
        armor: def.armor ?? 0,
        atk: def.atk ?? 0,
      }));
      const n = Math.max(1, def.burst ?? 1);

      for (const tg of targets) {
        /*
         * `armorAt` 决定"这一格站着的东西有几甲"。
         *   · 具体兵那一档：只有它自己那格用它自己的甲，其余格一律标准甲
         *     （其余格只是"溅射余波飞过去"，不该掺它的甲）；
         *   · `void` 那一档：全用 0 甲（它的用途就是"什么都不挡"），
         *     和站在那儿的是谁无关）。
         * ⚠️ 别在这里做"按 occupant 覆盖"——那样 `void` 档会被兵自己的甲污染，
         *    而 `void` 档正是"空格值多少"的唯一来源。
         */
        const armorAt = (x: number, y: number): number =>
          tg.key !== 'void' && x === tg.x && y === tg.y ? tg.armor : VOID_UNIT.armor;
        const grid = strikeGrid(sd, shooter, armorAt);
        if (tg.key === 'void') {
          /*
           * `void` 档要**覆盖每一格**，包括站着兵的格——它回答的是
           * "这一格要是空的，我会打多少"，和"现在站着谁"无关。
           * ⚠️ 别在这里 `if (occupantAt.get(k)) continue`：
           * 那样这档会被"兵站的格"挖出洞（V1/V2 就是这么红的）。
           */
          for (const [k, v] of grid) {
            /*
             * 这一格站着对手的兵？→ 它的 `std` 值不要了，稍后具体兵那档会顶替它。
             * （`std` 只回答"真空格值多少"。）
             */
            const occ = occupantAt.get(k);
            if (occ && occ.owner !== side) continue;
            const m = out.get(k) ?? new Map<string, number>();
            m.set('void', (m.get('void') ?? 0) + v * n);
            out.set(k, m);
          }
          continue;
        }
        /* 具体兵：只记它站的那一格 */
        const k = tg.y * sd.w + tg.x;
        const v = grid.get(k) ?? 0;
        if (v <= 0) continue;
        const m = out.get(k) ?? new Map<string, number>();
        m.set(tg.key, (m.get(tg.key) ?? 0) + v * n); /* n 枪都打同一目标 = 上限 */
        out.set(k, m);
      }
    }
    return out;
  };

  const myFire = fireOf(me);
  const foeFire = fireOf(me === 'A' ? 'B' : 'A');

  /* 所有出现过的格都建出来 */
  for (const k of myFire.keys()) cellOf(k % sd.w, Math.floor(k / sd.w));
  for (const k of foeFire.keys()) cellOf(k % sd.w, Math.floor(k / sd.w));

  /* send：我站这格，能打到的最划算那一下（没敌人可打就按空格算 = 我的伤害本身） */
  for (const [k, m] of myFire) {
    const c = cellOf(k % sd.w, Math.floor(k / sd.w));
    let best = 0;
    for (const v of m.values()) best = Math.max(best, v);
    c.send = best;
  }

  /* take：敌方对"站在这格的东西"能打掉多少 */
  for (const [k, m] of foeFire) {
    const x = k % sd.w;
    const y = (k - x) / sd.w;
    const c = cellOf(x, y);
    const occ = occupantAt.get(k);
    if (occ && occ.owner === me) {
      /* 我的兵站这：敌方对它最狠的那一下 */
      c.take = Math.max(0, m.get(`u:${occ.id}`) ?? 0);
    } else if (!occ) {
      /* 空格：按"站着一个 0 攻的兵"——它不还手，所以是 0 */
      c.take = m.get('void') ?? 0;
    } else {
      /*
       * 站着敌人（或盟友）自己人：那一格我现在站不进去，
       * 但"我要是在那儿"的承受还是该有数——按标准兵算。
       * 这样打印出来的账本没有莫名其妙的 0 洞。
       */
      c.take = m.get('void') ?? 0;
    }
  }

  for (const c of cells.values()) c.momentum = c.send - c.take;
  return { cells, w: sd.w, h: sd.h, powers };
}

/* ──────────────────────────────────────────────────────────────
 * 打印
 * ────────────────────────────────────────────────────────────── */

export function printField(f: FieldResult, title: string): void {
  const pad = (v: number): string => (v === 0 ? '  ·' : String(Math.round(v)).padStart(3));
  for (const [name, pick] of [
    ['投送（站这格，我打到别人掉多少血）', (c: FieldCell): number => c.send],
    ['承受（站这格，我自己会掉多少血）', (c: FieldCell): number => c.take],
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
