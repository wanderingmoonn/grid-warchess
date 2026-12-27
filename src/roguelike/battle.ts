/**
 * 肉鸽与规则层之间的唯一适配层。
 *
 * **一关 = 一份「关卡」（`core/level.ts` 的 LevelDef）**，交给 `createMatch` 建局。
 * 这不是我们自己另起的机制，而是引擎本来就有、剧情关在用的一套：
 * 固定地图 + 席位（谁没城、谁托管）+ 开局部署 + 开局时代。
 *
 * 这么做换来三件事（都是踩过的坑）：
 *   1. **无城关卡天然成立**：`seats.cityless` 就是"兵打光即出局"，
 *      不用再去改 `isEliminated`，也不会出现"第 1 回合玩家被判负"。
 *   2. **地形完全可控**：不再靠 `mapStyle` 抽——抽出来的图有一半是水，
 *      陆地策略全得绕路。现在是"平原为主、少量林丘"，格子是我们自己写的。
 *   3. **开局编队精确**：每个兵站哪一格由我们定，不再"围着城撒一圈"。
 *
 * 我们**不碰规则层任何一行**：`createMatch` / `applyAction` / `ai.ts` 都是现成接口。
 */
import { earthW, earthH, earthTiles } from '../core/query.ts';
import { UNIT_TYPES } from '../core/config.ts';
import { isPassiveSeat, maxHpOf, seatsOf } from '../core/rules.ts';
import { createMatch, DEFAULT_CONFIG } from '../core/setup.ts';
import type { LevelDef } from '../core/level.ts';
import type { GameState, PlayerId, Unit } from '../core/types.ts';
import type { ArmyEntry, BattleInit, BattleResult } from './types.ts';
import {
  expForRank,
  getMaxHp,
  getRank,
  setCultivationExp,
  totalHpBonusForRank,
} from '../core/cultivation/progression.ts';
import { ALL_UNITS, CULTIVATORS, DEFENSE_UNIT_DEFS, growthOf } from './data.ts';
import { makeRng } from './rng.ts';
import { unitStatVariant } from '../core/unit-variant.ts';

const VARIANT = 'rg:';

/** 变体兵种的 id 里带着原始兵种 */
export function baseTypeOf(type: string): string {
  /*
   * 变体可以**套娃**：境界加成先套一层（`rg:qi-cultivator@…`），我方加成
   * 再套一层（`rg:rg:qi-cultivator@…@…`）。所以要一层层剥，不能只剥一次——
   * 只剥一次会得到 `rg:qi-cultivator` 这种"半个 id"，拿去查表永远查不到。
   */
  let t = type;
  while (t.startsWith(VARIANT)) t = t.slice(VARIANT.length).split('@')[0] as string;
  return t;
}

/**
 * 给我军注册"带加成"的兵种变体，返回变体 id。
 *
 * 克隆逻辑在 `core/unit-variant.ts`（2026-12-09 统一）。这里只负责
 * **保留肉鸽自己的 id 格式** `rg:兵种@攻@移@甲@血`——它会被存档和回放引用，
 * 统一实现不该顺手改掉。
 */
function variantOf(
  s: GameState,
  type: string,
  atk: number,
  move: number,
  armor: number,
  hp: number,
): string {
  if (atk === 0 && move === 0 && armor === 0 && hp === 0) return type;
  if (!s.unitTypes[type]) return type;
  return unitStatVariant(
    s.unitTypes,
    type,
    { atk, move, armor, hp },
    { id: `${VARIANT}${type}@${atk}@${move}@${armor}@${hp}` },
  );
}

// ------------------------------------------------------------------ 地图

interface Cell {
  x: number;
  y: number;
}

/**
 * 出一张"平原为主"的小图。
 *
 * 比例是照手感定的：**平原 ≈ 80%，森林 ≈ 14%，丘陵 ≈ 6%，没有水、没有山**。
 * 水只在海军开局才有意义（那时该单独出一张多水的图），而肉鸽 2.0 现在三个方略
 * 都是陆军——为不存在的海军留一条河，代价是所有人都得绕路。
 */
function makeRows(w: number, h: number, seed: number): string[] {
  const rng = makeRng(seed ^ 0x9e3779b1);
  const rows: string[][] = [];
  for (let y = 0; y < h; y += 1) {
    const row: string[] = [];
    for (let x = 0; x < w; x += 1) {
      const r = rng.next();
      // 中间三行强制平原：那是双方接敌的地方，不该被林子卡住
      const mid = Math.abs(y - (h - 1) / 2) <= 1;
      row.push(mid ? '.' : r < 0.8 ? '.' : r < 0.94 ? 'f' : 'h');
    }
    rows.push(row);
  }
  return rows.map((r) => r.join(''));
}

/** 地图上已经占掉的格（城） */
function blockedSet(cities: Cell[], citySize: number): Set<string> {
  const out = new Set<string>();
  for (const c of cities) {
    for (let dy = 0; dy < citySize; dy += 1) {
      for (let dx = 0; dx < citySize; dx += 1) out.add(`${c.x + dx},${c.y + dy}`);
    }
  }
  return out;
}

/**
 * 从锚点往外找 n 个空位（一圈一圈找，圈内按种子打乱）。
 *
 * 锚点是**我们自己定的阵位**，所以同一种编成每局站出来的阵型是稳定的，
 * 玩家能记住"我的弓手在哪一排"。
 */
function pickCells(
  w: number,
  h: number,
  rows: string[][],
  blocked: Set<string>,
  anchor: Cell,
  n: number,
  seed: number,
): Cell[] {
  const rng = makeRng(seed ^ 0x2545f491);
  const out: Cell[] = [];
  for (let r = 0; r <= Math.max(w, h) && out.length < n; r += 1) {
    const ring: Cell[] = [];
    for (let dy = -r; dy <= r; dy += 1) {
      for (let dx = -r; dx <= r; dx += 1) {
        if (Math.max(Math.abs(dx), Math.abs(dy)) !== r) continue;
        const x = anchor.x + dx;
        const y = anchor.y + dy;
        if (x < 0 || y < 0 || x >= w || y >= h) continue;
        if (blocked.has(`${x},${y}`)) continue;
        if (rows[y]?.[x] === '~' || rows[y]?.[x] === '^') continue;
        ring.push({ x, y });
      }
    }
    /*
     * 圈内排序：**先横后竖**（|dy| 小的优先，同排里 |dx| 大的优先），
     * 再拿种子打散同分。
     *
     * 之前是纯随机，围出来的常常是个 3×3 的团——团里没有"最外侧"，
     * 骑兵就只能被裹在中间。先横后竖会让阵型铺成一条宽线，
     * 两翼才有地方站。
     */
    const jitter = new Map<string, number>();
    for (const c of ring) jitter.set(`${c.x},${c.y}`, rng.next());
    ring.sort(
      (a, b) =>
        Math.abs(a.y - anchor.y) - Math.abs(b.y - anchor.y) ||
        Math.abs(b.x - anchor.x) - Math.abs(a.x - anchor.x) ||
        (jitter.get(`${a.x},${a.y}`) ?? 0) - (jitter.get(`${b.x},${b.y}`) ?? 0),
    );
    for (const cell of ring) {
      if (out.length >= n) break;
      blocked.add(`${cell.x},${cell.y}`);
      out.push(cell);
    }
  }
  return out;
}

/** 把一支军队摊成"兵种 ×1"的清单（部署是按个写的） */
function flatten(army: ArmyEntry[]): string[] {
  const out: string[] = [];
  for (const a of army) for (let i = 0; i < a.count; i += 1) out.push(a.type);
  return out;
}

/**
 * 造这一关。
 *
 * 席位与城：
 *   · **A 永远没有城**（前三层玩家没有城，这是设计，不是省事）；
 *   · 遭遇 / 精英：B 也没有城 → 双方都按"兵打光算输"；
 *   · 攻坚 / 层末：B 有 1–2 座城 → 玩家要啃城，B 丢了城才算输。
 */
function makeLevel(init: BattleInit): {
  level: LevelDef;
  cellsA: Cell[];
  /** B 席的格子，按"城"分组（守城战是友军一组） */
  cellsB: Cell[][];
  sizesB: number[];
  /** C 席（守城战的攻方）的格子 */
  cellsC: Cell[];
  /** 中立单位站的格子（不占回合的席位 C，`seats.passive`） */
  neutralCells: Cell[];
} {
  const w = init.size;
  const h = init.size;
  const grid = makeRows(w, h, init.seed).map((r) => [...r]);

  // ---- 城 ----
  /*
   * 守城战是三席：**城在友军 B 手里**（下沿），玩家 A 只作为支援入场。
   * 其余房型仍是两席：B 在上沿，有几座城由 `enemyCityCount` 决定。
   */
  const allyCity = init.allyCity === true;
  const citiesB: Cell[] = [];
  const citiesA: Cell[] = [];
  if (allyCity) {
    citiesB.push({ x: Math.max(0, Math.floor(w / 2) - 1), y: Math.max(0, h - 4) });
  } else if (init.enemyCityCount > 0) {
    citiesB.push({ x: Math.max(0, Math.floor(w / 2) - 1), y: 0 });
    /*
     * 第二座城也放在上边，和第一座并成一道墙。
     *
     * 以前放在右下角，结果它离玩家的出生点只有两三格——玩家一睁眼就站在
     * 敌人一座城旁边，而 AI 眼里只有"第一座城"，会掉头往北走。两座城排成
     * 一条线，才是"你要从下面打上来"的样子。
     */
    if (init.enemyCityCount > 1) citiesB.push({ x: Math.max(0, w - 5), y: 0 });
  }
  if (init.playerCity) citiesA.push({ x: Math.max(0, Math.floor(w / 2) - 1), y: Math.max(0, h - 4) });
  const blocked = blockedSet([...citiesA, ...citiesB], 2);

  /**
   * 摆工事：先按"设计好的位置"放，占住了再往外找。
   *
   * 位置是相对城/阵地算的，所以两座塔一定在城的两翼、墙一定在正面——
   * 玩家看到的是"门"，不是一堆随机摆的建筑。
   *
   * **塔和墙分开排队（2026-11-28 修）**：上一版所有工事共用一条 preferred
   * 队列，于是 `[塔, 墙]` 里的墙拿到的是"第二座塔的位置"（右翼），
   * 正面那排永远是空的——看起来像两座塔歪了一边。现在按 `obstacle` / `atk`
   * 把工事分成"打的"和"堵的"两种，各排各的位。
   */
  /**
   * 工事离城多远（塔那一行）。**守军也用这一条**，两边才站成一条线。
   *
   * 口径：城到对面边缘的 45%，上限 8 格。14 格的图上，城在 y=0 时塔落在 y=6，
   * 城在 y=10 时塔落在 y=5——两边都在中线附近，攻方走到哪里都得先处理工事。
   */
  const fortAhead = (originY: number, dir: 1 | -1): number =>
    Math.max(3, Math.min(8, Math.round((dir > 0 ? h - 1 - originY : originY) * 0.45)));

  const isWallType = (type: string): boolean => {
    const def = ALL_UNITS[type];
    // 墙 = `obstacle` 或打不了人；塔/炮台/bunker 都有 atk
    return def ? def.obstacle === true || !(def.atk > 0) : /wall|palisade|earthwork|formation/.test(type);
  };

  const placeStructures = (
    origin: Cell,
    defs: string[],
    layout: 'fort' | 'field',
    dir: 1 | -1 = 1,
  ): Array<{ type: string; x: number; y: number }> => {
    /*
     * 两种摆法：
     *   fort  —— 有城：塔在城的两翼、墙在正面（你要从正面拆进去）
     *   field —— 没城的精英：塔在正中，墙贴着塔，兵围着这一坨（一个据点）
     *
     * **距离是这次改的重点（2026-11-28）**：上一版把工事钉在离城 2~3 格。
     * 但两支军队是在中线附近打的——15×15 的图，塔在 y=2，打到 y=7 就分胜负了，
     * 塔一次都没开火，玩家看到的是"兵全死完，场上还剩一座塔"。
     *
     * 现在按**城到对面边缘的一半**取：塔站到半路上，墙比塔再往前一格。
     * 攻方先撞墙，守军和塔在后面输出——这才叫"守一座城"。
     * 上限定 8 格：再远就不是城的工事了，是野外堡垒。
     */
    const ahead =
      layout === 'fort' ? fortAhead(origin.y, dir) : Math.max(3, Math.min(7, Math.round(h * 0.28)));
    const slots =
      layout === 'fort'
        ? {
            /*
             * 塔在**城正前方**，墙比它再往前一格——也就是"塔在墙后面"。
             *
             * 一座城通常只分到 1 塔 1 墙（`splitDefense` 按城轮流分），
             * 所以第一个塔位必须是中列：放在左翼的话，右翼永远空着，
             * 看起来像"摆歪了"。多出来的塔再补两翼。
             */
            tower: [
              { x: origin.x, y: origin.y + ahead * dir },
              { x: origin.x - 1, y: origin.y + ahead * dir },
              { x: origin.x + 2, y: origin.y + ahead * dir },
            ],
            // 正面那排：攻方先撞这里
            wall: [
              { x: origin.x, y: origin.y + (ahead + 1) * dir },
              { x: origin.x + 1, y: origin.y + (ahead + 1) * dir },
            ],
          }
        : {
            // 据点：塔摆在守军中间，兵围着它站
            tower: [
              { x: origin.x, y: ahead },
              { x: origin.x - 2, y: ahead },
              { x: origin.x + 2, y: ahead },
            ],
            wall: [
              { x: origin.x - 1, y: ahead },
              { x: origin.x + 1, y: ahead },
              { x: origin.x, y: ahead + 1 },
            ],
          };
    const queue = { tower: [...slots.tower], wall: [...slots.wall] };

    const out: Array<{ type: string; x: number; y: number }> = [];
    const free = (c: Cell): boolean =>
      c.x >= 0 && c.y >= 0 && c.x < w && c.y < h && !blocked.has(`${c.x},${c.y}`);
    const fallback: Cell[] = [];
    for (let r = 0; r <= Math.max(w, h); r += 1) {
      for (let dy = -r; dy <= r; dy += 1) {
        for (let dx = -r; dx <= r; dx += 1) {
          if (Math.max(Math.abs(dx), Math.abs(dy)) !== r) continue;
          const c = { x: origin.x + dx, y: origin.y + dy };
          if (free(c)) fallback.push(c);
        }
      }
    }
    for (const type of defs) {
      const own = queue[isWallType(type) ? 'wall' : 'tower'];
      let cell: Cell | undefined;
      while (own.length > 0 && !cell) {
        const c = own.shift();
        if (c && free(c)) cell = c;
      }
      if (!cell) {
        // 自己的位子用完了（工事比设计位多）→ 退到最近的空格
        while (fallback.length > 0 && !cell) {
          const c = fallback.shift() as Cell;
          if (free(c)) cell = c;
        }
      }
      if (!cell) break;
      blocked.add(`${cell.x},${cell.y}`);
      out.push({ type, x: cell.x, y: cell.y });
    }
    return out;
  };

  /**
   * 工事按城分：两座城就**轮流分**，塔排在前面，所以每座城至少分到一座塔。
   */
  const splitDefense = (entries: ArmyEntry[], groups: number): string[][] => {
    const flat = entries.flatMap((e) => Array<string>(e.count).fill(e.type));
    if (groups <= 1) return [flat];
    const out: string[][] = Array.from({ length: groups }, () => []);
    flat.forEach((type, i) => out[i % groups]!.push(type));
    return out;
  };

  const structuresB: Array<{ type: string; x: number; y: number }> = [];
  if (allyCity) {
    // 友军的城防：塔在两侧、墙在正面，朝**上方**（敌人来的方向）
    if (init.allyDefense.length > 0 && citiesB[0]) {
      structuresB.push(...placeStructures(citiesB[0], flatten(init.allyDefense), 'fort', -1));
    }
  } else {
    const cityGroups = citiesB.length > 1 ? citiesB.length : 1;
    const defenseGroups = splitDefense(init.enemyDefense, cityGroups);
    if (citiesB.length === 0) {
      if (defenseGroups[0]!.length > 0) {
        structuresB.push(...placeStructures({ x: Math.floor(w / 2), y: 0 }, defenseGroups[0]!, 'field'));
      }
    } else {
      citiesB.forEach((city, g) => {
        const defs = defenseGroups[g] ?? [];
        if (defs.length > 0) structuresB.push(...placeStructures(city, defs, 'fort'));
      });
    }
  }
  const structuresA: Array<{ type: string; x: number; y: number }> = init.playerDefense.length
    ? placeStructures(citiesA[0] ?? { x: Math.floor(w / 2), y: h - 3 }, flatten(init.playerDefense), 'fort', -1)
    : [];

  // ---- 阵位 ----
  const playerAnchor: Cell = allyCity
    ? // 支援：站在城前**偏左**，把正面让给友军
      { x: Math.max(1, (citiesB[0] as Cell).x - 2), y: Math.max(1, (citiesB[0] as Cell).y - 2) }
    : citiesA[0]
      ? { x: (citiesA[0] as Cell).x + 1, y: Math.max(1, (citiesA[0] as Cell).y - 2) }
      : { x: Math.floor(w / 2), y: h - 2 };
  const allyAnchor: Cell | null = allyCity
    ? (() => {
        const city = citiesB[0] as Cell;
        /*
         * 友军摆在**城前 4~5 格**（大约全图 55% 高度），不是城门口。
         *
         * 上一版是 `city.y - 2`：15×15 的图上等于贴着城墙站，AI 又只会
         * "有目标才挪"，于是整场都在家门口看戏——守军的塔和墙反倒成了
         * 唯一在打的东西。往前推几格之后，它在中间那条线上接敌：
         * 既不缩在城里，也够不到对面的出兵点。
         */
        const mid = Math.round(h * 0.55);
        return {
          x: Math.min(w - 2, city.x + 3),
          y: Math.max(1, Math.min(city.y - 2, mid)),
        };
      })()
    : null;
  /*
   * 守军的站位：**贴着工事那条线**，不是缩在城墙下。
   *
   * 上一版是 `c.y + 3`：工事在半场（塔在 y≈6），守军却站在 y=3，
   * 于是塔在前面孤零零挨打，兵在后面看着——用户看到的"塔没用"有一半是这个。
   * 现在锚点跟着 `fortAhead` 走，塔在 6 就站 5：墙（再前一格）→ 塔 → 守军，
   * 三层一条线，攻方要一层一层拆。
   */
  const enemyAnchors: Cell[] = allyCity
    ? [{ x: Math.floor(w / 2), y: 1 }]
    : citiesB.length > 0
      ? citiesB.map((c) => ({
          x: c.x + 1,
          y: Math.max(1, Math.min(h - 2, c.y + fortAhead(c.y, 1) - 1)),
        }))
      : [{ x: Math.floor(w / 2), y: init.kind === 'special' ? 1 : 4 }];

  const playerFlat = flatten([...init.playerArmy, ...init.tempUnits]);
  const allyFlat = allyCity ? flatten(init.allyArmy) : [];
  const enemyFlat = init.enemyTypes;
  /*
   * 两座城 → 兵力也对半开（奇偶交替，贵的和便宜的都混在两边）。
   */
  const enemyGroups: string[][] =
    !allyCity && citiesB.length > 1
      ? [enemyFlat.filter((_, i) => i % 2 === 0), enemyFlat.filter((_, i) => i % 2 === 1)]
      : [enemyFlat];
  /*
   * 多要几个格子当"余量"。
   */
  const SLACK = 6;
  /*
   * 中立单位：站在**战场两侧**（左右边缘、半高），不挡中间那条冲线的路。
   *
   * 上一版放在正中：两边都得绕着它走，而且它一被误伤就把仇恨带偏。
   * 挪到两侧之后它才像"路过的人"——你可以专门绕过去搭理它，也可以当没看见。
   * 先占格子再铺地形，和别的单位一个口径。
   */
  const neutralCells: Cell[] = [];
  const neutralCount = init.neutral?.reduce((n, a) => n + a.count, 0) ?? 0;
  if (neutralCount > 0) {
    const mid = Math.floor(h / 2);
    const anchors: Cell[] = [
      { x: 1, y: mid },
      { x: w - 2, y: mid },
      { x: 1, y: mid + 2 },
      { x: w - 2, y: mid - 2 },
    ];
    const free = (c: Cell): boolean =>
      c.x >= 0 && c.y >= 0 && c.x < w && c.y < h && !blocked.has(`${c.x},${c.y}`);
    for (let i = 0; i < neutralCount; i += 1) {
      const a = anchors[i % anchors.length] as Cell;
      let picked: Cell | null = null;
      for (let r = 0; r <= Math.max(w, h) && !picked; r += 1) {
        for (let dy = -r; dy <= r && !picked; dy += 1) {
          for (let dx = -r; dx <= r && !picked; dx += 1) {
            if (Math.max(Math.abs(dx), Math.abs(dy)) !== r) continue;
            const c = { x: a.x + dx, y: a.y + dy };
            if (!free(c)) continue;
            picked = c;
          }
        }
      }
      if (!picked) break;
      blocked.add(`${picked.x},${picked.y}`);
      neutralCells.push(picked);
    }
  }

  const playerCells = pickCells(w, h, grid, blocked, playerAnchor, playerFlat.length + SLACK, init.seed ^ 0x1234);
  const allyCells = allyAnchor
    ? pickCells(w, h, grid, blocked, allyAnchor, allyFlat.length + SLACK, init.seed ^ 0x2468)
    : [];
  const enemyCellGroups = enemyGroups.map((group, g) =>
    pickCells(
      w,
      h,
      grid,
      blocked,
      enemyAnchors[g] ?? (enemyAnchors[0] as Cell),
      group.length + SLACK,
      (init.seed ^ (0x5678 + g * 0x9e3779b1)) >>> 0,
    ),
  );
  const enemyCells = enemyCellGroups.flat();

  // 站人的格子一律铺平：阵型不该被一丛树卡出个缺口
  for (const c of [...playerCells, ...allyCells, ...enemyCells, ...neutralCells]) grid[c.y]![c.x] = '.';

  const deployA = [
    ...playerFlat.map((type, i) => {
      const cell = playerCells[i] ?? playerAnchor;
      return { type, x: cell.x, y: cell.y };
    }),
    ...structuresA,
  ];
  const deployB: Array<{ type: string; x: number; y: number }> = [];
  if (allyCity) {
    allyFlat.forEach((type, i) => {
      const cell = allyCells[i] ?? allyAnchor ?? playerAnchor;
      deployB.push({ type, x: cell.x, y: cell.y });
    });
  } else {
    enemyGroups.forEach((group, g) => {
      group.forEach((type, i) => {
        const cell = enemyCellGroups[g]?.[i] ?? (enemyAnchors[g] ?? (enemyAnchors[0] as Cell));
        deployB.push({ type, x: cell.x, y: cell.y });
      });
    });
  }
  deployB.push(...structuresB);

  const deployC = allyCity
    ? enemyFlat.map((type, i) => {
        const cell = enemyCells[i] ?? (enemyAnchors[0] as Cell);
        return { type, x: cell.x, y: cell.y };
      })
    : [];

  const id = `rogue2:${init.layer}:${init.kind}:${init.seed}`;

  const level: LevelDef = {
    id,
    version: 1,
    name: `${init.label} · ${init.sub}`.slice(0, 24),
    map: {
      id: `${id}:map`,
      name: `肉鸽 2.0 · ${init.size}×${init.size}`,
      w,
      h,
      rows: grid.map((r) => r.join('')),
      citiesA,
      citiesB,
    },
    seats: allyCity
      ? { count: 3, ai: ['B', 'C'], teams: [['A', 'B'], ['C']] }
      : neutralCells.length > 0
        ? /*
           * 中立单位用**不占回合的席位 C**（`seats.state: { C: 'passive' }`，2026-12-19 三态化）：
           * 不占回合、不参与胜负；把它编进 B 的队里，AI 眼里它就是友军，不会去打。
           * 玩家和它不同队，所以可以主动攻击它——它只反击。
           */
          { count: 3, ai: ['B'], state: { C: 'passive' }, teams: [['A'], ['B', 'C']] }
        : { count: 2, ai: ['B'] },
    deploy: allyCity ? { A: deployA, B: deployB, C: deployC } : { A: deployA, B: deployB },
    /*
     * 关卡自己持有"这一关开哪些扩展"。
     *
     * 这和剧情关的写法完全一样（`LevelDef.expansions.require`），
     * 也是"像战役模式那样接 DLC"的关键一步：包不是由战斗屏临时拼的字符串，
     * 而是关卡数据的一部分——`createMatch` 会在归一化之前套上它，
     * 规则书、`activeExpansions`、`eraCeilingFor` 读到的都是同一份。
     */
    expansions: init.expansions.length > 0 ? { require: [...init.expansions] } : undefined,
    /*
     * 关卡自带工事兵种：墙在 era-arms 包里。
     *
     * 军备史线会整包开启它，但另外两支史（正史/奇想/修真）不会——所以工事
     * 永远由关卡自己登记，部署才认得出来；再在 `disabledUnits` 里关掉，
     * 免得 AI 拿一个补员名额去买一道不会走的墙。
     */
    units: DEFENSE_UNIT_DEFS,
    setup: { startEra: init.cityEra, firstSide: 'A' },
    /*
     * AI 的进攻性。
     *
     * 守城/遭遇的**攻方**没有城：核心 AI 在没有城时会退化成"守住出生点"，
     * `pressure` 只对无城席位生效，逼它往前压。守城战的守军（B）有城，
     * 这条对它不起作用——它自然会守。
     */
    ai:
      init.enemyCityCount === 0
        ? { riskAversion: 0.4, cohesion: 0, appetite: 2.5, pressure: 2 }
        : { riskAversion: 0.8, cohesion: 0.5, appetite: 1.5 },
  };
  return {
    level,
    cellsA: playerCells,
    cellsB: allyCity ? [allyCells] : enemyCellGroups,
    sizesB: allyCity ? [allyFlat.length] : enemyGroups.map((g) => g.length),
    cellsC: allyCity ? enemyCells : [],
    neutralCells,
  };
}

/**
 * 摆阵：**射程越远越靠后，跑得快的站两翼**。
 *
 * 只在已经分好的站位之间重新分配"谁站哪"——不重新挑格子。
 * 这样不会踩到城/水/山，也不会把谁挤出地图，改变的只是排布。
 *
 * 做法是给每个兵一个"目标位置"（离敌人多近、离中线多远），再按
 * **远程 → 快兵 → 近战** 的顺序抢格子：远程最挑位置（只有后排那几个），
 * 快兵要最外侧，最后剩下的给普通近战。
 *
 * 上一版只按"近战/远程"分两档、同一档里按 y 排，结果骑兵经常被裹在阵中间
 * ——因为它和民兵一样都是近战，只是排得早一点，而"排得早"不等于"站边上"。
 */
function arrangeFormation(s: GameState, owner: PlayerId, toward: -1 | 1, slots: Cell[], subset?: Unit[]): void {
  /*
   * 建筑不参加排阵。
   *
   * 塔和墙是"钉在地上"的：它们的位置本身就是这一关的题面（塔在城侧、墙在正面），
   * 被排到别处就全乱了。而且 move 0 的单位本来也没有"前后排"可言。
   */
  const units = (subset ?? s.units).filter(
    (u) => u.owner === owner && u.hp > 0 && (s.unitTypes[u.type]?.category !== 'building') && (s.unitTypes[u.type]?.move ?? 1) > 0,
  );
  if (units.length < 3) return; // 两三个人怎么站都一样

  // 候选格：部署时多要的那几个也算进来，阵型才铺得开
  const cells = slots.length >= units.length ? slots : units.map((u) => ({ x: u.x, y: u.y }));
  const cx = cells.reduce((n, c) => n + c.x, 0) / cells.length;
  const cy = cells.reduce((n, c) => n + c.y, 0) / cells.length;
  /** 越大越靠后（远离敌人） */
  const backOf = (c: { x: number; y: number }): number => (c.y - cy) * -toward;
  /** 越大越靠边 */
  const wingOf = (c: { x: number; y: number }): number => Math.abs(c.x - cx);

  const minBack = Math.min(...cells.map(backOf));
  const maxBack = Math.max(...cells.map(backOf));
  const maxWing = Math.max(...cells.map(wingOf), 1);
  /** 归一化：0 = 最靠前 / 最靠中路，1 = 最靠后 / 最靠边 */
  const nb = (c: { x: number; y: number }): number => (backOf(c) - minBack) / Math.max(1e-6, maxBack - minBack);
  const nw = (c: { x: number; y: number }): number => wingOf(c) / Math.max(1e-6, maxWing);

  type Role = 'ranged' | 'mobile' | 'melee';
  const roleOf = (u: Unit): Role => {
    const def = s.unitTypes[u.type];
    if ((def?.range ?? 1) >= 3) return 'ranged';
    // 移速 3 就是"能绕侧"的那一档（骑士是 3、骠骑/斥候/装甲车是 4~5），
    // 线列步兵和炮是 2。用 4 当门槛会把骑士漏在阵中间。
    if ((def?.move ?? 3) >= 3) return 'mobile';
    return 'melee';
  };
  /** 目标位置：远程最后排、快兵最外侧、近战最前排；三者都尽量靠中路 */
  const target: Record<Role, { b: number; w: number }> = {
    ranged: { b: 1, w: 0.15 },
    mobile: { b: 0.25, w: 1 },
    melee: { b: 0, w: 0.15 },
  };
  const priority: Record<Role, number> = { ranged: 0, mobile: 1, melee: 2 };

  const taken = new Set<number>();
  const order = [...units].sort((a, b) => priority[roleOf(a)] - priority[roleOf(b)]);
  /** 快兵左右交替：第 1 个去左翼、第 2 个去右翼，不然两个骑兵会挤在同一边 */
  let mobileSeq = 0;
  for (const u of order) {
    const role = roleOf(u);
    const t = target[role];
    const side = role === 'mobile' ? (mobileSeq++ % 2 === 0 ? -1 : 1) : 0;
    let best = -1;
    let bestScore = Infinity;
    cells.forEach((c, i) => {
      if (taken.has(i)) return;
      // 横向（侧翼）权重更高：它是"谁在两翼"这件事的主轴
      const lateral = side === 0 ? nw(c) : ((c.x - cx) * side) / maxWing;
      // 快兵对"前后"最不挑：只要在两翼，站哪一排都行
      const wBack = role === 'mobile' ? 0.35 : 1;
      const score = (nb(c) - t.b) ** 2 * wBack + (lateral - t.w) ** 2 * 1.6;
      if (score < bestScore) {
        bestScore = score;
        best = i;
      }
    });
    if (best < 0) continue;
    taken.add(best);
    const c = cells[best] as { x: number; y: number };
    u.x = c.x;
    u.y = c.y;
  }
}

/**
 * 造一场战斗。
 *
 * 所有"这一关长什么样"的信息都塞进 LevelDef，交给 `createMatch` 去建；
 * 建完之后只做两件它管不了的事：套我方加成（变体兵种）与盖金币。
 */
export function buildBattle(init: BattleInit): GameState {
  const { level, cellsA, cellsB: cellsBGroups, sizesB, cellsC, neutralCells } = makeLevel(init);
  /*
   * 进场的兵种：地面战斗兵 + **这一关用到的工事**。
   *
   * 只放战斗兵的话，`deploy` 里的塔查不到兵种，会被引擎当成"不存在的兵"跳过——
   * 场上就只剩兵，塔和墙凭空消失。所以工事必须一起登记进本局兵种表。
   */
  /*
   * **友军的工事也要算进来**（2026-11-28 修）。
   *
   * 守城战是"城在 B 手里"，塔和墙都挂在 `allyDefense` 上。上一版只收
   * `enemyDefense` + `playerDefense`，于是 B 席那座塔查不到兵种、当场消失，
   * 玩家看到的是"友军的城光秃秃的，只剩一道墙"。
   */
  const defenseIds = [...init.enemyDefense, ...init.playerDefense, ...init.allyDefense].map((e) => e.type);
  const allUnits = [
    ...Object.values(UNIT_TYPES)
      .filter((d) => d.category === 'combat' && d.domain !== 'water')
      .map((d) => d.id),
    // 不再按 `UNIT_TYPES` 过滤：四支史的外壳（gp_bastion 等）是扩展兵种，
    // 但它们的定义由 `LevelDef.units`（`DEFENSE_UNIT_DEFS`）带进来
    ...new Set(defenseIds),
  ];

  const s = createMatch(
    {
      ...DEFAULT_CONFIG,
      size: init.size,
      startEra: init.era,
      playerCount: 2,
      aiOpponent: true,
      aiLevel: 'advanced',
      expansionIds: init.expansions,
      enabledUnits: allUnits,
      /*
       * 工事兵种能**部署**，但不该进招募池。
       *
       * `LevelDef.units` 会把它们塞进本局兵种表（这是部署能认出来的前提），
       * 而引擎的规则是"关卡自带的兵种默认进场"——不在这里关掉，AI 会拿
       * 一个补员名额去买一道不会走的墙。
       */
      disabledUnits: Object.keys(DEFENSE_UNIT_DEFS),
      level,
      aiDoctrine: init.enemyDoctrine,
      /*
       * 三席守城：B 是友军、C 才是敌人——"抢攻"要下给 C。
       * 两席局仍然是 B。
       */
      aiDoctrineSeat: init.allyCity ? 'C' : 'B',
      /*
       * 守城战自己判胜负（守满 N 轮 / 城破），不走引擎的"一方全灭"——
       * 攻方是分波来的，第一波打光不等于这一仗结束。`holdWinner` 正是
       * 引擎为这种"按目标判"留的闸门。
       */
      holdWinner: init.allyCity,
    },
    init.seed,
    {},
  );

  /*
   * **开迷雾**（2026-11-29 按反馈改回来）。
   *
   * 上一版是关的，理由是"无城关卡 AI 没方向来源，开雾会僵持到第 80 回合"。
   * 那条顾虑是真的：`setup.ts` 里记着实测。所以开雾同时配了两件事：
   *   · 我方推进靠玩家自己（迷雾本来就是给他看的信息差）；
   *   · AI 侧给一个"朝对面出生点推"的兜底方向（见下面 `ai.pressure`），
   *     不至于两只雾里的瞎子对站。
   */
  s.fog = true;

  /*
   * 席位名字：战役模式的面板会把它印在回合徽章、兵种卡和战报里。
   *
   * A/B 在 `setup.ts` 里默认叫"我方/敌方"，三席守城时 B 是**友军**——
   * 不改的话，玩家的援军会被写成"敌方单位"，面板上的敌我判断全部反过来。
   */
  s.players.A.name = '我军';
  s.players.B.name = init.allyCity ? '友军' : '敌军';
  if (s.players.C) s.players.C.name = init.allyCity ? '攻方' : '中立';

  /*
   * 中立单位：主人是不占回合的席位 C（`seats.passive`，2026-12-18 第 4 步）。
   *
   * `moved/acted: true` 让它连"自己回合"都没有（不占回合的席位本来也不轮）；
   * `countersLeft` 给足，是因为它永远等不到"自己回合开始"的重置——
   * 不给的话，反击一次就再也不还手了。
   */
  if (init.neutral && neutralCells.length > 0) {
    const types = init.neutral.flatMap((a) => Array<string>(a.count).fill(a.type));
    types.forEach((type, i) => {
      const cell = neutralCells[i];
      const def = s.unitTypes[type];
      if (!cell || !def) return;
      s.units.push({
        id: `u${s.nextUnitSeq++}`,
        type,
        owner: 'C',
        x: cell.x,
        y: cell.y,
        hp: def.maxHp,
        kills: 0,
        moved: true,
        acted: true,
        bornTurn: s.turn,
        countersLeft: 99,
      });
    });
  }

  /*
   * ---- 修真：境界加成（简化口径） ----
   *
   * 本体里境界管的是真元、法术段数、射程……那套在肉鸽里跑不全，所以这里
   * 折算成"每级 +3 攻 / +8 血"。只加修士，不加法器（法器不是人）。
   *
   * **不再改全图共用的兵种表**：两边境界不一样（敌人按时代钟、玩家按自己
   * 修出来的修为），改表会让同一种修士在两边都变强。改成逐单位套变体。
   */
  /**
   * 把境界真正落到单位上。
   *
   * **不要在变体上自己加攻/血**：DLC 的境界加成不是线性的「每级 +3 / +8」，
   * 而是 `cultivation/stats.ts` 在结算时按境界现算的：
   *   · 攻 = ceil((5r + 2^(r−0.5)) / (r+1)^0.2)（金丹 +16、元婴 +23）
   *   · 甲 = ceil(−1 + r² + 1.5^r)（金丹 +12、元婴 +21）
   *   · 血 = Σ hpGainForRank（金丹 +35、元婴 +78、化神 +202）
   *   · 另有射程 / 移动 / 视野 / 真元 / 攻击次数 / 溅射，各有一条公式。
   * 上一版用 `variantOf(..., rank*3, 0, 0, rank*8)` 又加了一遍，结果是
   * 「DLC 加成 + 自制加成」的双份攻击，生命却只有 rank*8（远低于真实曲线）。
   *
   * 现在只设 exp/rank，其余交给 DLC。生命要手动补 `maxHpBonus`：
   * `setCultivationExp` 是"扮演某个境界"的入口，不像 `addExp` 那样会加生命。
   */
  const applyRank = (u: Unit, rank: number): void => {
    if (rank <= 0) return;
    if (!CULTIVATORS.has(baseTypeOf(u.type))) return;
    setCultivationExp(u, expForRank(Math.max(0, rank - 1)));
    u.maxHpBonus = totalHpBonusForRank(getRank(u));
    u.hp = getMaxHp(s, u);
  };

  for (const u of s.units) {
    if (u.hp <= 0) continue;
    if (u.owner === 'A') {
      /*
       * 玩家修士：**逐个**按自己那一类存下来的修为，与本层钟给的下限取高。
       * 不再用全队最高的 `playerRank` 一把套——那会让炼气士跟着剑修一起
       * 变金丹，"谁的修为高就全员高"，等于没有个体差异。
       */
      const base = baseTypeOf(u.type);
      /*
       * **只有修士吃境界**。
       *
       * 上一版漏了这道判断：修真线的 `init.rank > 0`，于是普通兵（戈兵、弓手……）
       * 也被灌了修为、拿到 `maxHpBonus`，然后下面套加成变体时 `u.hp = v.maxHp`
       * 按兵种基础血算——表现就是"进了修真线以后所有部队开局都掉一截血"。
       * 修士的 `applyRank` 自己会判身份，玩家这一支是手写流程，所以必须单独判。
       */
      if (!CULTIVATORS.has(base)) continue;
      /*
       * 地板用**玩家侧**的境界（`init.playerRank`），不是敌方的 `init.rank`。
       * 两者在 L2+ 通常同值（都跟时代钟），但 L1 有上限（最多筑基），
       * 用敌方的值会把玩家修士直接顶到金丹。
       */
      const playerRank = init.playerRank ?? init.rank;
      const floorExp = playerRank > 0 ? expForRank(playerRank - 1) : 0;
      const saved = init.cultivation?.[base] ?? 0;
      const exp = Math.max(floorExp, saved);
      if (exp > 0) {
        setCultivationExp(u, exp);
        u.maxHpBonus = totalHpBonusForRank(getRank(u));
        u.hp = getMaxHp(s, u);
      }
    } else {
      /*
       * 试炼：普通弟子按 `trialRank`，师兄（最贵那个修士）按 `seniorRank`。
       * 修真线的普通战斗 / 层末没有这两个字段，照旧走 `init.rank`
       * （长老与手下已在上面按 `elderType` 分过）。
       */
      const senior = init.trialSeniorType !== undefined && baseTypeOf(u.type) === init.trialSeniorType;
      const rank =
        init.trialRank !== undefined
          ? senior
            ? (init.trialSeniorRank ?? init.trialRank + 1)
            : init.trialRank
          : init.rank;
      applyRank(u, rank);
    }
  }

  /*
   * ---- 敌方长老：一个强的带几个弱的 ----
   *
   * 一排同境界的修士不像"宗门"，像一个班。让最贵的那个当长老：攻 +25%、
   * 血 +35%、甲 +1（都是增量，移动不动），境界按本层钟；其余修士压到钟下
   * 两级——打掉长老，剩下的就好清。（试过 +50% / 甲 +2 / 高两级，太碾压。）
   */
  if (init.elderType) {
    const foes = s.units.filter((u) => u.owner !== 'A' && u.hp > 0);
    const elder = foes.find((u) => baseTypeOf(u.type) === init.elderType);
    if (elder) {
      const d = s.unitTypes[elder.type];
      if (d) {
        elder.type = variantOf(
          s,
          elder.type,
          Math.round(d.atk * 0.25),
          0,
          1,
          Math.round(d.maxHp * 0.35),
        );
        elder.hp = s.unitTypes[elder.type]?.maxHp ?? elder.hp;
        // 名字上挂个"长老"：不然玩家看不出这一只和旁边三只有什么不一样
        const ed = s.unitTypes[elder.type];
        if (ed) ed.name = `${ed.name}·长老`;
      }
      // 长老：境界＝本层钟（体格另加：攻 +25% / 血 +35% / 甲 +1）
      applyRank(elder, init.rank);
    }
    for (const u of foes) {
      if (u === elder) continue;
      if (!CULTIVATORS.has(baseTypeOf(u.type))) continue;
      // 手下比长老低一级
      applyRank(u, init.rank - 1);
    }
  }

  /*
   * ---- 摆阵 ----
   *
   * 两边的锚点都在 `makeLevel` 里定好了（A 在下、B 在上），所以朝向按
   * 双方的 y 均值判：谁在下面谁朝上打。判出来的方向交给 `arrangeFormation`，
   * 它负责"近战在前、远程在后、快兵在两翼"。
   */
  const aUnits = s.units.filter((u) => u.owner === 'A');
  const bUnits = s.units.filter((u) => u.owner === 'B');
  if (aUnits.length > 0 && bUnits.length > 0) {
    const avgY = (list: Unit[]): number => list.reduce((n, u) => n + u.y, 0) / list.length;
    const aDown = avgY(aUnits) > avgY(bUnits);
    /*
     * 三席守城：A/B 在下、C 在上，朝向是定死的（不靠两家平均 y 猜）。
     * 两席局仍然按"谁在下面谁朝上"。
     */
    const dirA = init.allyCity ? -1 : aDown ? -1 : 1;
    const dirB = init.allyCity ? -1 : aDown ? 1 : -1;
    arrangeFormation(s, 'A', dirA, cellsA);
    /*
     * B 席按组摆：两座城两组守军，或守城战的一支友军。
     * 不能把所有 B 的格子合在一起排——那会把第二座城的兵排到第一座城去。
     */
    const combatB = bUnits.filter((u) => s.unitTypes[u.type]?.category === 'combat');
    let cursor = 0;
    cellsBGroups.forEach((cells, g) => {
      const size = sizesB[g] ?? 0;
      arrangeFormation(s, 'B', dirB, cells, combatB.slice(cursor, cursor + size));
      cursor += size;
    });
    /*
     * C 席（守城战的攻方）：一组，从地图上沿压下来。
     */
    if (cellsC.length > 0) {
      const combatC = s.units.filter(
        (u) => u.owner === 'C' && u.hp > 0 && s.unitTypes[u.type]?.category === 'combat',
      );
      arrangeFormation(s, 'C', 1, cellsC, combatC);
    }
  }

  // ---- 我方加成（变体兵种）----
  /*
   * 我军加成：攻击 / 护甲 / 生命 / 移动。
   *
   * `unitTypes` 是全图共用的一张表，所以不能直接把 +1 写进去（敌人也会变强）；
   * 给每个兵注册一个带后缀的**变体兵种**，只有我军用变体 id。
   *
   * **只给战斗单位**（2026-11-25 修）。上一版把加成套到了所有 `owner === 'A'`
   * 的单位上，于是"骑军"方略的 +1 移动、急行靴的 +1 移动也给了土墙和塔——
   * 工事在本体里 `move: 0`，到了肉鸽却能走一格。建筑不是"兵"，不吃这套加成。
   */
  const moveUp = init.bonusMove;
  for (const u of s.units) {
    if (u.owner !== 'A') continue;
    if (s.unitTypes[u.type]?.category !== 'combat') continue;
    const def = s.unitTypes[u.type];
    /*
     * 攻 / 甲 / 血是**比例**（2026-11-29）：按每个兵自己的基础值折算，所以
     * +10% 对高攻兵是高攻兵的那 10%，不会像"+1 攻"那样越往后越不值钱。
     * 方略/兵法的固定加成（边军 +1 甲、游击 +2 攻）在比例之外另算。
     */
    const baseAtk = def?.atk ?? 0;
    const baseArmor = def?.armor ?? 0;
    const baseHp = def?.maxHp ?? 0;
    /*
     * 比例折算的小数问题：护甲的基础值只有 0~10，`round(2 × 0.1) = 0`，
     * 于是"+10% 护甲"在 e1/e2 的兵身上等于没加——玩家会直接认为这件藏品坏了。
     * 规则：**基础值不为 0 时，比例加成至少 ±1**；基础值是 0 就还是 0
     * （别让"无甲"的兵白捡一件甲）。攻/血同理，只是它们的数值大、很少触发。
     */
    const scaled = (base: number, ratio: number): number => {
      if (!ratio || !base) return 0;
      const raw = base * ratio;
      const n = Math.round(raw);
      if (n !== 0) return n;
      return raw > 0 ? 1 : -1;
    };
    let atk = scaled(baseAtk, init.bonusAtk);
    if (init.strategyId === 'skirmish' && def && def.range >= 3) atk += 2;
    // 瞄准镜：射程 ≥3 的兵再加一档
    if (init.focusAtk > 0 && def && def.range >= 3) atk += scaled(baseAtk, init.focusAtk);
    const armorDelta = scaled(baseArmor, init.bonusArmor) + init.armorFlat;
    const hpDelta = scaled(baseHp, init.bonusHp);
    /*
     * 移动加成分两种：
     *   · 方略 / 临战决议（`bonusMove`）——所有兵都吃（"骑军"本来就是快）；
     *   · 急行靴（`bonusMoveSlow`）——只给基础移速 ≤3 的兵。
     *
     * 为什么后者要设门槛：+1 移动在 12 格小图上是**节奏**收益，2→3 是 +50%
     * 接敌距离，4→5 只是让本来就快的骑兵再早到一回合——后者才是"移速藏品
     * 一家独大"的来源。现在它变成"让步兵和弓手跟得上"，骑兵不吃这份加成。
     */
    const addMove = (def && def.move <= 3 ? init.bonusMoveSlow : 0) + moveUp;
    /*
     * 成长型单位（试验队 / 英雄）：进场的不是完全体，按层折算。
     *
     * 折算写成"系数 − 1"的**差量**，和攻/甲/血的加成走同一套变体机制——
     * 不需要另注册兵种，也不用改 `unitTypes` 这张全图共用的表。
     * 第 3 层（它自己的时代）系数是 1，差量为 0，等于没这条。
     */
    const grow = growthOf(baseTypeOf(u.type), init.layer);
    const growAtk = grow ? Math.round((def?.atk ?? 0) * (grow.atk - 1)) : 0;
    const growHp = grow ? Math.round((def?.maxHp ?? 0) * (grow.hp - 1)) : 0;
    const growArmor = grow ? Math.round((def?.armor ?? 0) * (grow.armor - 1)) : 0;
    const growMove = grow ? Math.round((def?.move ?? 0) * (grow.move - 1)) : 0;
    u.type = variantOf(s, u.type, atk + growAtk, addMove + growMove, armorDelta + growArmor, hpDelta + growHp);
    const v = s.unitTypes[u.type];
    /*
     * 变体把 `u.type` 换成了"基础血 + 加成"的新兵种，但修士还有一份
     * `maxHpBonus`（境界带来的生命）。只写 `v.maxHp` 会把那一段抹掉，
     * 修士每场开局都少一截血——和上面那条是同一个 bug 的两半。
     */
    if (v) u.hp = maxHpOf(s, u);
  }

  /*
   * 武林秘籍：射程 =1 的兵**不再受反击**。
   *
   * 本体里"不被反击"就是能力 `first-strike`，所以这里给这些兵种挂上它就行，
   * 不另造一套判定。改的是本局私有的兵种表（`createMatch` 复制过），不会外泄。
   */
  if (init.noCounterMelee) {
    for (const u of s.units) {
      if (u.owner !== 'A') continue;
      const d = s.unitTypes[u.type];
      if (!d || d.category !== 'combat') continue;
      if ((d.range ?? 1) !== 1) continue;
      if (!(d.abilities ?? []).includes('first-strike')) {
        d.abilities = [...(d.abilities ?? []), 'first-strike'];
      }
    }
  }

  // ---- 火药桶 / 工兵破墙：**敌城**开场就带伤 ----
  /*
   * 三席守城战的城里是**友军 B 的**，不能被"火药桶"误伤；
   * 攻方 C 没有城，所以这一项在守城战里等于没有。
   */
  const foeSeat: PlayerId = init.allyCity ? 'C' : 'B';
  if (init.cityDamage > 0) {
    for (const city of s.cities) {
      if (city.owner !== foeSeat) continue;
      city.hp = Math.max(1, Math.round(city.hp * (1 - Math.min(0.8, init.cityDamage))));
    }
  }

  /*
   * ---- 守城战：把城加固 ----
   *
   * 一座一代城只有 45 点耐久，三波敌人两轮就能啃穿。守城战要守 7–9 轮，
   * 所以给它 +80%——不是让它无敌，是让它值得守。
   */
  if (init.allyCity || init.playerCity) {
    const owner: PlayerId = init.allyCity ? 'B' : 'A';
    for (const city of s.cities) {
      if (city.owner !== owner) continue;
      const add = Math.round(city.maxHp * 0.8);
      city.maxHp += add;
      city.hp += add;
    }
  }

  /*
   * ---- 工事数值缩放（奇想 / 修真的建筑偏弱）----
   *
   * 给它们注册一个带后缀的变体，只改**这一局**的兵种表，不影响别的关。
   */
  if (init.defenseScale) {
    const k = init.defenseScale;
    /*
     * 直接改**本局私有**的兵种表，不套变体。
     *
     * 工事的缩放两边用同一个系数，套变体没有意义，反而会把 `u.type` 改成
     * `rg:cultivation-spirit-tower@…`——而核心认建筑也只认 id（塔的充能、
     * 阵法的判定全按 id 比）。本局兵种表是 `createMatch` 复制的，改了不外泄。
     */
    const ids = new Set(
      s.units.filter((u) => s.unitTypes[u.type]?.category === 'building').map((u) => u.type),
    );
    for (const id of ids) {
      const def = s.unitTypes[id];
      if (!def) continue;
      def.atk = Math.max(0, Math.round(def.atk * k.atk));
      def.maxHp = Math.max(1, Math.round(def.maxHp * k.hp));
    }
    for (const u of s.units) {
      if (s.unitTypes[u.type]?.category !== 'building') continue;
      u.hp = s.unitTypes[u.type]?.maxHp ?? u.hp;
    }
  }

  // ---- 临战决议：敌军 / 工事开场带伤 ----
  if (init.enemyDamage > 0) {
    const k = 1 - Math.min(0.8, init.enemyDamage);
    for (const u of s.units) {
      if (u.owner !== foeSeat) continue;
      if (s.unitTypes[u.type]?.category !== 'combat') continue;
      u.hp = Math.max(1, Math.round(u.hp * k));
    }
  }
  if (init.defenseDamage > 0) {
    const k = 1 - Math.min(0.8, init.defenseDamage);
    for (const u of s.units) {
      if (u.owner !== foeSeat) continue;
      if (s.unitTypes[u.type]?.category !== 'building') continue;
      u.hp = Math.max(1, Math.round(u.hp * k));
    }
  }

  /*
   * ---- 带伤进场 ----
   *
   * 上一战活下来的人不是满血：`init.wounds` 里存的是各类兵战后的平均血量
   * 比例（已经加过 `HEAL_PER_BATTLE` 那一份恢复）。这里必须放在**所有**
   * 改 hp 的步骤之后，否则会被后面的 `u.hp = v.maxHp` 抹平。
   */
  if (init.wounds) {
    for (const u of s.units) {
      if (u.owner !== 'A') continue;
      const ratio = init.wounds[baseTypeOf(u.type)];
      if (ratio === undefined || ratio >= 1) continue;
      const max = s.unitTypes[u.type]?.maxHp ?? u.hp;
      u.hp = Math.max(1, Math.round(max * Math.max(0.05, ratio)));
    }
  }

  /*
   * 守城战的友军（B）：**压到中场去，但不追到对面出兵点**。
   *
   * 默认 `auto` 对"有城的席位"是守家逻辑，友军于是全程贴着城墙看戏——
   * 城最后还是被一波波啃掉。`rush` 让它主动往前顶；真正防止它冲过头的是
   * 关卡的 `cohesion` / `riskAversion`（见 `level.ai`），不是这条指令。
   */
  if (init.allyCity) {
    s.orderDirectives = {
      ...(s.orderDirectives ?? {}),
      // 给个明确方向（朝上 = 朝攻方来的方向）：只说 `rush` 时它只在
      // "眼前有目标"才往前走，攻方还没进射程的那些回合就原地站着。
      B: { strategy: 'rush', target: { dx: 0, dy: -1 } },
    };
  }

  s.players.A.gold = init.playerGold;
  // 三席时 B 是友军、C 是攻方：两边都不带钱（不招募，只打编制）
  s.players.B.gold = init.allyCity ? 0 : init.enemyGold;
  if (s.players.C) s.players.C.gold = 0;
  s.log.push({ turn: 1, player: 'A', text: `肉鸽 2.0：${init.label}（${init.sub}）` });
  return s;
}

/**
 * 守城战的波次：在敌方回合开始前，把新一波摆到地图上沿。
 *
 * 为什么由界面层调、而不是关卡事件：引擎的关卡事件里确实有 `deploy`，
 * 但它只能让**未登场的席位**上场（一次性的），做不出"同一席位连着来三波"。
 * 我们只在战斗屏这一侧往 `state.units` 里追加单位，规则层照常推进——
 * 不碰引擎，也不影响别的玩法。
 */
export function spawnWave(s: GameState, types: string[], seed: number, owner: PlayerId = 'B'): Unit[] {
  const blocked = new Set<string>();
  for (const u of s.units) if (u.hp > 0) blocked.add(`${u.x},${u.y}`);
  for (const c of s.cities) {
    for (let dy = 0; dy < c.size; dy += 1) {
      for (let dx = 0; dx < c.size; dx += 1) blocked.add(`${c.x + dx},${c.y + dy}`);
    }
  }
  const rows: string[][] = [];
  for (let y = 0; y < earthH(s); y += 1) {
    const row: string[] = [];
    for (let x = 0; x < earthW(s); x += 1) {
      const t = earthTiles(s)[y * earthW(s) + x]?.terrain;
      row.push(t === 'water' || t === 'deep' ? '~' : t === 'mountain' ? '^' : '.');
    }
    rows.push(row);
  }
  const cells = pickCells(earthW(s), earthH(s), rows, blocked, { x: Math.floor(earthW(s) / 2), y: 0 }, types.length, seed ^ 0x3c6ef372);
  const out: Unit[] = [];
  for (let i = 0; i < types.length; i += 1) {
    const cell = cells[i];
    const def = s.unitTypes[types[i] as string];
    if (!cell || !def) continue;
    /*
     * id 必须走**引擎的序号**（`nextUnitSeq`），不能自己按"当前最大 id + 1"算。
     *
     * 这是"国王闪现"那条 bug 的根：波次先来了 u10，但 `nextUnitSeq` 还是 10；
     * 下一回合哥布林战营召唤的小兵也拿到 u10——场上两个 u10。渲染层按 id 认节点，
     * 于是两张牌共用一个 DOM，国王的图标被挪到哥布林的位置、随后消失。
     * 按引擎的序号发号，永远不会撞车；顺手也补上出生回合与弹药字段。
     */
    const u: Unit = {
      id: `u${s.nextUnitSeq++}`,
      type: def.id,
      owner,
      x: cell.x,
      y: cell.y,
      hp: def.maxHp,
      kills: 0,
      moved: false,
      acted: false,
      bornTurn: s.turn,
      ...(typeof def.ammo === 'number' ? { custom: { ammoPlus: { left: def.ammo } } } : {}),
      ...(def.hatch ? { hatchLeft: def.hatch.turns } : {}),
    };
    s.units.push(u);
    out.push(u);
  }
  return out;
}

/**
 * 肉鸽守城的胜负判定（**走 `outcomeOf` 这一套，不走 `checkWinner`**）。
 *
 * 2026-12-18 胜负条件重构第 5 步的登记：`config.holdWinner`（守城）/ `extractZoneId`（远征）
 * / `examId`（考试）在 `outcomeOf(s)` 里都归为 `manual` —— 规则层的 `checkWinner` 直接返回
 * `null`（不判胜负），这些模式自己算。这里就是肉鸽守城那一套：玩家兵打光 = 输、
 * 守满 N 轮且城还站着 = 赢（规则层看不见「守几轮」这种关卡私事）。
 * 三套 `manual` 入口**不合并**（判定标准本来就不同），但都在这里登记，改的时候知道
 * 「胜负有四个入口，别只改 checkWinner」。
 */
export function outcomeOf(s: GameState, init?: BattleInit): 'win' | 'lose' | null {
  /*
   * 玩家这一侧的"人"打光了就算输——**建筑不算人**。
   *
   * 三席守城战里 A 是支援：支援打光了，这一仗对玩家就是输了（哪怕友军
   * 还在城上撑着）——你是来补位的，补位的人没了就是没守住。
   */
  const people = (p: PlayerId): number =>
    s.units.filter((u) => u.owner === p && u.hp > 0 && s.unitTypes[u.type]?.category === 'combat').length;
  if (people('A') === 0) return 'lose';
  if (s.winner) return s.winner === 'A' ? 'win' : 'lose';

  /*
   * 守城战的目标：**守满 N 轮，而且城还得站着**。
   *
   * 城现在是**友军 B 的**（三席）。攻方 C 分波来，所以不能用引擎的
   * "一方全灭"判——第一波打光不等于结束，`holdWinner` 已经在建局时关掉了。
   */
  if (init && init.holdRounds > 0) {
    const ally = init.allyCity === true;
    const cityOwner: PlayerId = ally ? 'B' : 'A';
    const foe: PlayerId = ally ? 'C' : 'B';
    if (!s.cities.some((c) => c.owner === cityOwner && !c.ruined)) return 'lose';
    /* 第 4 步：hidden 删了——「轮转的席位」= 全部席位里去掉 passive（不占回合）的 */
    const seats = Math.max(1, seatsOf(s).filter((p) => !isPassiveSeat(s, p)).length);
    const rounds = Math.ceil(s.turn / seats);
    /*
     * 提前赢：**所有波次都到齐了，而且都打光了**。
     *
     * 不给这一条的话，玩家把攻城的兵全歼之后还得空按四五轮"结束回合"
     * 等计时器走完——那不是"守住了"，是罚站。
     */
    const lastWave = init.waves.reduce((n, w) => Math.max(n, w.atRound), 0);
    if (people(foe) === 0 && rounds >= lastWave) return 'win';
    if (Math.floor(s.turn / seats) >= init.holdRounds) return 'win';
  }
  return null;
}

/** 幸存的我军（变体 id 还原成原始兵种，跨层只带兵种和数量） */
export function survivorsOf(s: GameState): ArmyEntry[] {
  const map = new Map<string, number>();
  for (const u of s.units) {
    if (u.owner !== 'A' || u.hp <= 0) continue;
    // 工事与召唤物不跟着队伍跨层；下一关要用会重新发/重新召
    if (s.unitTypes[u.type]?.category === 'building' || u.summoned || s.unitTypes[u.type]?.summonedOnly) continue;
    const base = baseTypeOf(u.type);
    map.set(base, (map.get(base) ?? 0) + 1);
  }
  return [...map.entries()].map(([type, count]) => ({ type, count }));
}

/**
 * 一场战斗的结算数据。
 *
 * 除了"谁活下来"，还捞两样**要跨战斗带走**的东西：
 *   · `wounds`      —— 每类兵战后的平均血量比例（下一场带伤开打）；
 *   · `cultivation` —— 每类修士的最高修为（下一场灌回境界）。
 * 这两样都在这里算，因为这里才拿得到逐单位的 hp / exp。
 */
export function resultOf(s: GameState, win: boolean): BattleResult {
  const mine = s.units.filter((u) => u.owner === 'A' && u.hp > 0 && !u.summoned && !s.unitTypes[u.type]?.summonedOnly);
  const wounds: Record<string, number> = {};
  const cultivation: Record<string, number> = {};
  const agg = new Map<string, { hp: number; max: number }>();
  for (const u of mine) {
    const type = baseTypeOf(u.type);
    // 用 `maxHpOf`（含境界/突破带来的临时上限），别用兵种表里的静态值
    const max = Math.max(1, maxHpOf(s, u));
    const g = agg.get(type) ?? { hp: 0, max: 0 };
    g.hp += u.hp;
    g.max += Math.max(1, max);
    agg.set(type, g);
    if (CULTIVATORS.has(type)) {
      const exp = (u.custom?.exp as number | undefined) ?? 0;
      cultivation[type] = Math.max(cultivation[type] ?? 0, exp);
    }
  }
  for (const [type, g] of agg) wounds[type] = Math.min(1, g.hp / Math.max(1, g.max));
  return {
    win,
    survivors: survivorsOf(s),
    gold: s.players.A.gold,
    turns: s.turn,
    wounds,
    cultivation,
  };
}
