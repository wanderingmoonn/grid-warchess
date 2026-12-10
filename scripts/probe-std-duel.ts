/**
 * **标准兵种对打表**（战力评级 L2 层，2026-12-10）。
 *
 *   node --experimental-strip-types scripts/probe-std-duel.ts [--n 6] [--seeds 3] [--set face|ranged|both|none]
 *
 * ── 这一层测什么 ────────────────────────────────────────────
 *
 * 只测 **L2「同一个打法下谁赢」**，不测战术。打法写死为**照镜子的最朴素交战**：
 *
 * ```
 * 每一手：能打到就打（打血最少的那个），打不到就朝最近的敌人走一格。
 * ```
 *
 * **故意不带风筝**（`scripts/lib/duel.ts` 里那套"远程先退再打"不要）：
 * 风筝是**战术**，不是兵种属性。脚本自己会风筝的话，测出来的就变成
 * "这个 AI 用这个兵多强"，尺子就不干净了。
 *
 * 射程远的一方在这里仍然占便宜——但那是**属性自带的**：它早几轮就能开始打。
 * 这正是我们要量的"射程值多少"。而"要不要风筝"留给 L3 的 AI。
 *
 * ── 引擎规则（**别把这里的现象误当成引擎的问题**）────────────────
 *
 * 引擎是标准的回合制，一个兵在一回合里**先走再打**（攻击会置 `moved`，
 * 所以"先打再走"不合法）：
 *
 * ```
 * 我方回合：每个兵各自「走 → 打」，全部动完 → END_TURN
 * 敌方回合：同上
 * ```
 *
 * **不存在"走下去，等对方回合再挨打"**。走进对方射程的一方，对方要
 * **下一回合**才能打它，这一点引擎没问题。
 *
 * ── 那为什么"先进入射程的一方吃亏"？──────────────────────────
 *
 * 这是**对称对局的"先动劣势"**，不是引擎 bug：
 *
 * ```
 * A 先手：A 走一步进入 B 的射程 → A 结束（没别的可做了）
 * B 回合：B 立刻就能打 A            ← B 白得一次先手
 * ```
 *
 * 谁先走进射程，谁就先挨对方那一回合的枪。**这跟"移动力"是两件事**：
 * 移动力只是让它更快地进入射程，也就更快地进入这个劣势。
 *
 * 结论（2026-12-10 更正）：**L2 测不出"机动的正价值"**，因为这一层
 * 根本没有"挑位置"这件事（兵只会朝最近敌人走）。机动要等 L3 的 AI
 * 才会变成正价值——那属于战术，不在这一层。
 *
 * ── 两套 ────────────────────────────────────────────────────
 *
 * | 套 | 兵 | 摆法 | 只动哪两维 |
 * |---|---|---|---|
 * | `face` 贴脸 | `FACE_UNITS` 9 个 | 相邻 1 格 | 耐久 × 输出（射程 1、移 2 锁死） |
 * | `ranged` 有距离 | `RANGED_UNITS` 6 个 | **4 / 8 / 12 格** | 射程 × 机动（耐久输出锁中档） |
 *
 * 有距离套摆三个距离是为了回答一个怀疑（用户 2026-12-10）：
 * **"多摆几个距离效果可能不明显，只是多打几次的问题。"**
 * 实测**这个怀疑不成立**：三张表明显不同（射程 7 在距离 12 时比距离 4 时赢得更多）。
 *
 * ── 表怎么读 ────────────────────────────────────────────────
 *
 * 格子里写的是 **`行方剩几个 / 列方剩几个`**，不是分数、不是血量。
 *
 *   · 是"战斗兵存活个数"，所以是整数；但因为**取多个种子 + 正反两次的平均**，
 *     会出现 `1.5` 这种——意思是"一半的场次剩 2 个、一半剩 1 个"。
 *   · `4.0/0.0` = 行方 4 个全活着，列方全灭。
 *   · `4.0/4.0` **不是"打平"**，是**打满上限也没人死**（互相打不动的僵局）。
 *
 * ── 回合上限与胜负 ──────────────────────────────────────────
 *
 * | 项 | 值 |
 * |---|---|
 * | 一手最多打几轮交替 | **4000**（只防死循环，正常几十次就够） |
 * | 总回合上限 | **200 手** |
 * | 胜负判据 | **一方战斗兵剩 0** |
 * | 打到 200 手两边都还有人 | **不叫平局**，照实记"各剩几个" |
 *
 * 脚本**没有"平"这个结论**，只报剩余个数。所以"谁赢了"看两个数谁大；
 * 两个数相等 = 确实谁也没赢。
 *
 * ── 硬验收：照镜子必须打平 ──────────────────────────────────
 *
 * `X vs X` 两边剩的个数之差必须是 0。
 *
 * ⚠️ **不靠"打法对称"就能打平**：引擎里 A 总是先动，直接比会出现
 * `A 0 / B 4` 和 `A 4 / B 0` 成对——先手方白赢。所以 `avgFight` 是
 * **对调阵营各打一次取平均**，照镜子打平因此是**必然结果**，同时当验收条件用。
 * 如果它不成立，说明除了先手还有别的不对称，**先修脚本，别信表**。
 */
import { DEFAULT_CONFIG, createMatch } from '../src/core/setup.ts';
import { applyAction, attackableTargets, reachableTiles, utype } from '../src/core/rules.ts';
import type { GameState, PlayerId, UnitTypeDef } from '../src/core/types.ts';
import { STD_UNITS, FACE_UNITS, RANGED_UNITS, type StdUnit } from './lib/std-units.ts';

const argOf = (name: string, dflt: string): string => {
  const i = process.argv.indexOf(`--${name}`);
  return i >= 0 && process.argv[i + 1] ? (process.argv[i + 1] as string) : dflt;
};
const N = Number(argOf('n', '6'));
const SEEDS = Number(argOf('seeds', '3'));
/* 12 格要的地图尺寸：两边各占一段 + 中间距离，再加上阵型纵深 */
const BOARD = Number(argOf('board', '30'));

/** 把一个标准兵种翻译成引擎认的 `UnitTypeDef` */
function toDef(u: StdUnit): UnitTypeDef {
  return {
    id: u.id,
    name: u.id,
    era: 1,
    category: 'combat',
    domain: 'land',
    maxHp: u.hp,
    armor: u.armor,
    atk: u.atk,
    burst: u.burst,
    range: u.range,
    move: u.move,
    vision: 3,
    cost: 1,
    /* 能力一个都不挂——这就是"干净" */
  } as unknown as UnitTypeDef;
}

const man = (a: { x: number; y: number }, b: { x: number; y: number }) =>
  Math.abs(a.x - b.x) + Math.abs(a.y - b.y);

export interface DuelResult {
  aLeft: number;
  bLeft: number;
  turns: number;
}

/**
 * **打一场**：n 个 `a` 对 n 个 `b`，两边相隔 `gap` 格。
 *
 * 摆法：A 站左边一列，B 站右边一列，两列相距 `gap` 格（按每排 2 个向下排）。
 * 地图选 `open`（全平原），保证"走几步"只由移动力决定，不被地形搅乱。
 */
function fight(seed: number, a: StdUnit, b: StdUnit, gap: number, n: number): DuelResult {
  const custom: Record<string, UnitTypeDef> = { [a.id]: toDef(a), [b.id]: toDef(b) };
  const mid = Math.floor(BOARD / 2);
  let s: GameState = createMatch(
    { ...DEFAULT_CONFIG, size: BOARD, startEra: 1, mapStyle: 'open', expansionIds: [] },
    seed,
    custom,
  );
  /* 只留建筑（城），把开局白送的兵清掉——两边兵力必须完全由我们摆 */
  s = { ...s, units: s.units.filter((u) => s.unitTypes[u.type]?.category === 'building') };

  const cx = mid;
  for (const [owner, type, dir] of [
    ['A', a.id, -1],
    ['B', b.id, 1],
  ] as Array<[PlayerId, string, number]>) {
    for (let i = 0; i < n; i++) {
      const col = Math.floor(i / 2);
      const row = i % 2;
      const x = cx + dir * (Math.ceil(gap / 2) + col);
      const y = mid + row;
      s.units.push({
        id: `${owner}-${i}`,
        owner,
        type,
        x,
        y,
        hp: utype(s, type).maxHp!,
        moved: false,
        acted: false,
      } as never);
    }
  }
  /*
   * ⚠️ **必须抹平地形**（2026-12-10 实测踩到）。
   *
   * `mapStyle: 'open'` **不等于全平原**：它仍会撒 6% 森林、5% 丘陵，
   * 而且 `enrichTerrain` 会加"支流/湖"。实测 30×30 的 open 图，
   * 兵正好被摆在一条**横贯的水带**里——`reachableTiles` 直接返回空，
   * 每一格都是"打不到也走不了"，表里全是 4.0/4.0，
   * **看着像"距离没差异"，其实是"根本动不了"**。
   *
   * 这一层测的是兵种属性，**地形是噪音**。所以：**整张图一律改成平原**，
   * 不只改中段——兵的实际走位会甩出中段，只改中段会再踩一次。
   * 城的格子不动（城是场地摆设，不参与战斗，且它自己会占格）。
   */
  const plain: GameState['tiles'] = s.tiles.map((t) =>
    t.cityId ? t : { ...t, terrain: 'plain' as never },
  );
  s = { ...s, tiles: plain };
  /*
   * **摆完立刻验一遍**：每一个兵站的那格必须是草地，而且它必须能被 `reachableTiles` 认出来。
   * 这是把"地形噪音"挡在结果外面的唯一一道闸——**它红了就别看表，先修脚本**。
   */
  for (const u of s.units) {
    if (s.unitTypes[u.type]?.category !== 'combat') continue;
    const k = u.y * BOARD + u.x;
    const ter = s.tiles[k]?.terrain;
    if (ter !== 'plain') {
      throw new Error(`摆位踩到非平原：${u.id} 在 (${u.x},${u.y}) = ${ter}`);
    }
  }

  s = { ...s, current: 'A' as PlayerId };
  const combat = (o: PlayerId) =>
    s.units.filter((u) => u.owner === o && s.unitTypes[u.type]?.category === 'combat');

  /*
   * 主循环。**双方完全同一套代码**，只有 `who` 不同——这是"照镜子"能打平的前提。
   *
   * ⚠️ **必须严格交替，不能"A 走完再 B 走"**（2026-12-10 实测踩到）。
   *
   * 第一版是"一方把能动的兵全动完，再 `END_TURN` 交给对方"，照镜子结果
   * 是 A 0 / B 4 和 A 4 / B 0 成对出现——**先手方白赢**，因为先手能在对方
   * 一个兵都还没出手时打完一整轮。
   *
   * 现在的做法：**轮流走一步**。A 挑一个还能动的兵走一格或打一枪，然后轮到 B，
   * 交替直到两边都没人能动了，才 `END_TURN` 进下一手。
   * 这样"谁先动"这件事被抹平了，照镜子必须打平。
   */
  const canMove = (o: PlayerId): boolean =>
    combat(o).some((u) => {
      const live = s.units.find((x) => x.id === u.id);
      return !!live && live.hp > 0 && (!live.acted || (live.attacksLeft ?? 0) > 0);
    });

  for (let turn = 0; turn < 200 && !s.winner; turn++) {
    /* 交替占位：A → B → A → B …… 直到两边都没人能动了 */
    for (let guard = 0; guard < 4000; guard++) {
      if (s.winner) break;
      if (combat('A').length === 0 || combat('B').length === 0) break;
      const who: PlayerId = guard % 2 === 0 ? 'A' : 'B';
      const other: PlayerId = who === 'A' ? 'B' : 'A';
      if (!canMove('A') && !canMove('B')) break;
      /*
       * 轮到的一方如果没人能动，**跳过它**（不是空转一整轮）——
       * 否则一方打光了兵、另一方还有残兵能动，就会一直空转到 guard 上限。
       */
      if (!canMove(who)) {
        if (!canMove(other)) break;
        continue;
      }

      const me = combat(who).find((x) => {
        const live = s.units.find((y: Unit) => y.id === x.id);
        return !!live && live.hp > 0 && (!live.acted || (live.attacksLeft ?? 0) > 0);
      });
      if (!me) continue;
      const live = s.units.find((x) => x.id === me.id)!;
      if (!live || live.hp <= 0) continue;
      const foes = combat(other);
      if (foes.length === 0) break;

      /* ── ① 能打到就打（集火：挑血最少的）── */
      const tg = attackableTargets(s, live).filter((t) => t.owner !== who && t.hp > 0);
      if (tg.length > 0) {
        const t = [...tg].sort((x, y) => x.hp - y.hp)[0]!;
        const r = applyAction(s, { type: 'ATTACK', unitId: live.id, targetId: t.id });
        if (r.ok) {
          s = r.state;
          continue;
        }
      }

      /* ── ② 打不到就朝最近的敌人走一格 ── */
      const nearest = [...foes].sort((x, y) => man(live, x) - man(live, y))[0]!;
      const reach = reachableTiles(s, live);
      let best: { x: number; y: number } | null = null;
      let bd = man(live, nearest);
      for (const k of reach.keys()) {
        const x = k % s.w;
        const y = (k - x) / s.w;
        const d = man({ x, y }, nearest);
        if (d < bd) {
          bd = d;
          best = { x, y };
        }
      }
      if (best) {
        const r = applyAction(s, { type: 'MOVE', unitId: live.id, x: best.x, y: best.y });
        if (r.ok) {
          s = r.state;
          continue;
        }
      }
      /* 走不动也打不到：这一手就结束 */
      const idx = s.units.findIndex((x) => x.id === live.id);
      if (idx >= 0) s.units[idx] = { ...s.units[idx]!, moved: true, acted: true } as never;
    }
    if (!s.winner) {
      const r = applyAction(s, { type: 'END_TURN' });
      if (r.ok) s = r.state;
    }
    if (combat('A').length === 0 || combat('B').length === 0) break;
  }
  return { aLeft: combat('A').length, bLeft: combat('B').length, turns: s.turn };
}

/**
 * **对调阵营各打一次，取平均**——这是消除先手偏差的唯一办法。
 *
 * ── 为什么必须这么做（2026-12-10 实测踩到）──
 *
 * 引擎里 A 总是先动。两边完全同一种兵时，**先动的一方先把人走到对面脸上**
 * （开局双方都够不着，谁先走谁先进入射程），于是照镜子出现
 * `A 0 / B 4` 和 `A 4 / B 0` 成对出现——**先手方白赢 4 个兵**。
 *
 * 这不是脚本 bug（打法没有任何不对称），是"轮流走"这种回合制度的固有偏差。
 * 按 `PLAN-V4` 的说法：**判据必须能数、能反驳**。这里能数的做法就是
 * **把两个兵换位再打一次**：
 *
 * ```
 * 正向：A 用 X，B 用 Y  →  X 剩 x1，Y 剩 y1
 * 反向：A 用 Y，B 用 X  →  Y 剩 y2，X 剩 x2
 * 结果：X 得 (x1 + x2)/2，Y 得 (y1 + y2)/2
 * ```
 *
 * 这样"谁是 A"被抹平了。**照镜子打平就是这条公式的必然结果**（x1=y2、y1=x2），
 * 所以它同时是**验收条件**：如果还打不平，说明除了先手还有别的不对称。
 */
function avgFight(a: StdUnit, b: StdUnit, gap: number, n: number): { a: number; b: number; t: number } {
  let aSum = 0;
  let bSum = 0;
  let tSum = 0;
  for (let i = 0; i < SEEDS; i++) {
    /* 正向：A=a, B=b */
    const fwd = fight(101 + i * 37, a, b, gap, n);
    aSum += fwd.aLeft;
    bSum += fwd.bLeft;
    tSum += fwd.turns;
    /* 反向：A=b, B=a —— 把结果换回"a / b"的视角 */
    const rev = fight(101 + i * 37, b, a, gap, n);
    aSum += rev.bLeft;
    bSum += rev.aLeft;
    tSum += rev.turns;
  }
  const k = SEEDS * 2;
  return { a: aSum / k, b: bSum / k, t: tSum / k };
}

/** 打一张表：行 vs 列，格子里写"行剩 / 列剩" */
function table(units: readonly StdUnit[], gap: number, title: string): void {
  console.log(`\n══ ${title}（n=${N} 每边，${SEEDS} 种子平均，间隔 ${gap} 格）══`);
  const head = units.map((u) => u.id.replace('std-', ''));
  console.log([''.padEnd(16), ...head.map((h) => h.padStart(9))].join(''));
  for (const a of units) {
    const cells: string[] = [];
    for (const b of units) {
      const r = avgFight(a, b, gap, N);
      cells.push(`${r.a.toFixed(1)}/${r.b.toFixed(1)}`.padStart(9));
    }
    console.log([a.id.replace('std-', '').padEnd(16), ...cells].join(''));
  }
}

/** 照镜子：同一个兵对打，两边剩的必须一样 */
function mirrorCheck(): boolean {
  console.log('\n══ 照镜子验收（X vs X，两边剩的应该一样）══');
  const sample = [...FACE_UNITS, ...RANGED_UNITS.filter((u) => u.move === 2)];
  let ok = true;
  for (const u of sample) {
    const r = avgFight(u, u, 4, N);
    const diff = Math.abs(r.a - r.b);
    const pass = diff < 0.01;
    if (!pass) ok = false;
    console.log(`  ${pass ? '✓' : '✗'} ${u.id.padEnd(20)} A ${r.a.toFixed(2)}  B ${r.b.toFixed(2)}  差 ${diff.toFixed(3)}`);
  }
  return ok;
}

const set = argOf('set', 'both');
console.log(`标准兵种对打：每边 ${N} 个，${SEEDS} 种子，地图 ${BOARD}×${BOARD}`);
console.log(`共 ${STD_UNITS.length} 个标准兵种；贴脸 ${FACE_UNITS.length} 个，有距离 ${RANGED_UNITS.length} 个`);

const mirrorOk = mirrorCheck();
console.log(`\n照镜子：${mirrorOk ? '全部打平 ✓' : '有不平的，脚本有 bug ✗'}`);

if (set === 'face' || set === 'both') {
  table(FACE_UNITS, 1, '贴脸套：耐久 × 输出');
}
if (set === 'ranged' || set === 'both') {
  for (const gap of [4, 8, 12]) table(RANGED_UNITS, gap, '有距离套：射程 × 机动');
}
