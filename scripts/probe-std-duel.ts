/**
 * **标准兵种 1v1 对打表**（战力评级 L2 层，2026-12-10）。
 *
 *   node --experimental-strip-types scripts/probe-std-duel.ts [--set all|core|burst|none]
 *
 * ── 一、为什么是 1 对 1，不是 6 对 6 ────────────────────────
 *
 * 用户 2026-12-10 20:16 原话："为什么会有 6 对 6，我们不是一直在讨论 1 对 1 吗，
 * 哪里污染来的 6 对 6。"
 *
 * 那 6 对 6 是本脚本作者（agent）自己把 `--n` 默认成 6 带来的，**不是用户的设定**。
 * 它污染了结论，因为 6 对 6 里混进了**编队效应**，和"一个兵多强"不是一个问题：
 *
 *   · 先手方的兵打死对面一个后，**剩下的攻击次数浪费**（附近没有第二个目标），
 *     然后站在原地等挨打；
 *   · 后手方每个兵都是"满状态"迎战；
 *   · 于是同一个兵对打会出现 `0 / 2` 这种**先手反而输**的结果。
 *
 * 1 对 1 没有这些效应：只有一个兵，打死就是赢，没有"浪费"和"站位"。
 *
 * ── 二、打法：照镜子的最朴素交战 ───────────────────────────
 *
 * ```
 * 能打到就打；打不到就朝对方走一格。
 * ```
 *
 * **故意不带风筝**：风筝是战术，不是兵种属性（`scripts/lib/duel.ts` 那套不要）。
 *
 * ── 三、引擎规则（别把这里的现象误当成引擎的问题）──────────
 *
 * 一个兵一回合内「走 → 打」，攻击置 `moved`（所以不能先打再走）；
 * `attacksLeft` 扣到 0 才 `acted`。**发数打完才结束，不是打一发就结束。**
 *
 * **反击**：被打的一方如果活下来会反击，次数 = 它的 `burst`（`countersLeft`）。
 * 三个条件缺一不可：活下来、攻击方不能免反击、防守方能打到攻击方。
 * 所以 1v1 里先手优势不大——先手打完 4 发，对面没死就回打 4 发。
 *
 * ── 四、表怎么读 ────────────────────────────────────────────
 *
 * 格子是 **`行方剩几个 / 列方剩几个`**，1v1 只有 0 或 1：
 *
 *   · `赢` = 行方赢（1/0）
 *   · `输` = 列方赢（0/1）
 *   · `殉` = 同归于尽（0/0）
 *   · `僵` = 打满上限谁也没死（1/1）
 *   · 数字 = 多场平均（3 种子 × 正反两次 = 6 场，所以可能出现 0.5）
 *
 * ── 五、回合上限与胜负 ──────────────────────────────────────
 *
 * | 项 | 值 |
 * |---|---|
 * | 总回合上限 | **60 手**（1v1 十几手就该分胜负） |
 * | 胜负判据 | 一方兵死光 |
 * | 打到 60 手都没死 | 记 `1/1`，僵局 |
 *
 * ── 六、硬验收：镜像对称 ────────────────────────────────────
 *
 * `X vs X` 时，**正常摆（A 左）和镜像摆（A 右）必须给出完全相同的结果**。
 * 只打一场不平均，两个都打印。
 *
 * 它抓的是"左右位置影响了结果"（地形/摆位/方向判断）——那是 bug，表不能用。
 * 它抓不到"先手优势"，那只能靠正反平均抵消。
 */

import { DEFAULT_CONFIG, createMatch } from '../src/core/setup.ts';
import { applyAction, attackableTargets, reachableTiles, utype } from '../src/core/rules.ts';
import type { GameState, PlayerId, UnitTypeDef } from '../src/core/types.ts';
import { STD_UNITS, type StdUnit } from './lib/std-units.ts';

const argOf = (name: string, dflt: string): string => {
  const i = process.argv.indexOf(`--${name}`);
  return i >= 0 && process.argv[i + 1] ? (process.argv[i + 1] as string) : dflt;
};
const BOARD = 20;
const MAX_TURNS = 200;

/** 把一个标准兵种翻译成引擎认的 `UnitTypeDef`（能力一个都不挂——这就是"干净"） */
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
    range: 1,
    move: 2,
    vision: 3,
    cost: 1,
  } as unknown as UnitTypeDef;
}

export interface DuelResult {
  aLeft: number;
  bLeft: number;
  turns: number;
}

/**
 * **1 对 1 打一场**。
 *
 * 摆法：**相邻**（曼哈顿距离 1）。用户 2026-12-10："1 对 1 贴脸不需要考虑摆位置，
 * 相邻就行了。"
 *
 * `mirror = true`：A 站右边、B 站左边，**先手仍然 A**。用来验"偏的是先手还是摆位"。
 */
function fight(seed: number, a: StdUnit, b: StdUnit, mirror = false): DuelResult {
  const custom: Record<string, UnitTypeDef> = { [a.id]: toDef(a), [b.id]: toDef(b) };
  const mid = Math.floor(BOARD / 2);
  let s: GameState = createMatch(
    { ...DEFAULT_CONFIG, size: BOARD, startEra: 1, mapStyle: 'open', expansionIds: [] },
    seed,
    custom,
  );
  s = { ...s, units: s.units.filter((u) => s.unitTypes[u.type]?.category === 'building') };

  /*
   * **相邻 = 曼哈顿距离 1**（2026-12-10 修正）。
   *
   * ⚠️ 原来写 `mid-1` 和 `mid+1`，两者相距 **2 格**，不是 1——
   * 于是双方开局都够不着（射程 1），得先走一步，而"谁先走"又混进来了。
   * 正确写法是 `mid` 和 `mid+1`（差 1）。
   */
  const aX = mirror ? mid + 1 : mid;
  const bX = mirror ? mid : mid + 1;
  s.units.push({
    id: 'A-0',
    owner: 'A',
    type: a.id,
    x: aX,
    y: mid,
    hp: utype(s, a.id).maxHp!,
    moved: false,
    acted: false,
  } as never);
  s.units.push({
    id: 'B-0',
    owner: 'B',
    type: b.id,
    x: bX,
    y: mid,
    hp: utype(s, b.id).maxHp!,
    moved: false,
    acted: false,
  } as never);

  /*
   * ⚠️ **必须抹平地形**。`mapStyle:'open'` 不等于全平原：它仍会撒森林/丘陵，
   * 而且 `enrichTerrain` 会加支流和湖。地形是噪音，这一层只测兵种属性。
   * ⚠️ **地形名是 `plain`，不是 `grass`**——写错会静默变成"不可通行"（cost 99），
   * 兵一步都走不了，表里全是"僵"，最容易骗人。
   */
  s = {
    ...s,
    tiles: s.tiles.map((t) => (t.cityId ? t : { ...t, terrain: 'plain' as never })),
    current: 'A' as PlayerId,
  };
  const ter = s.tiles[mid * BOARD + aX]?.terrain;
  if (ter !== 'plain') throw new Error(`摆位踩到非平原：A 在 (${aX},${mid}) = ${ter}`);

  const alive = (o: PlayerId): number =>
    s.units.filter((u) => u.owner === o && s.unitTypes[u.type]?.category === 'combat' && u.hp > 0)
      .length;

  /*
   * 主循环。**严格照引擎**：一个兵把这一回合的发数打完才 `acted`，
   * 双方交替，直到两边都不能动才 `END_TURN`。
   *
   * ⚠️ 不许自己发明"每个动作换边"——那会把多段兵的几发拆散（上一版就是这么错的：
   * 20×4 打一发就被换走，于是表里看起来"多段没用"）。
   */
  let side: PlayerId = 'A';
  for (let turn = 0; turn < MAX_TURNS; turn++) {
    if (alive('A') === 0 || alive('B') === 0) break;
    for (let guard = 0; guard < 400; guard++) {
      const canAct = (o: PlayerId): boolean =>
        s.units.some(
          (u) =>
            u.owner === o &&
            s.unitTypes[u.type]?.category === 'combat' &&
            u.hp > 0 &&
            (!u.acted || (u.attacksLeft ?? 0) > 0),
        );
      if (!canAct('A') && !canAct('B')) break;

      let who: PlayerId = side;
      if (!canAct(who)) who = who === 'A' ? 'B' : 'A';
      if (!canAct(who)) break;
      const other: PlayerId = who === 'A' ? 'B' : 'A';

      const me: (typeof s.units)[number] | undefined = s.units.find(
        (u) =>
          u.owner === who &&
          s.unitTypes[u.type]?.category === 'combat' &&
          u.hp > 0 &&
          (!u.acted || (u.attacksLeft ?? 0) > 0),
      );
      if (!me) {
        side = other;
        continue;
      }

      /* ① 能打到就打 */
      const tg = attackableTargets(s, me).filter((t) => t.owner !== who && t.hp > 0);
      if (tg.length > 0) {
        const t = [...tg].sort((x, y) => x.hp - y.hp)[0]!;
        const r = applyAction(s, { type: 'ATTACK', unitId: me.id, targetId: t.id });
        if (r.ok) {
          s = r.state;
          const after: (typeof s.units)[number] | undefined = s.units.find((u) => u.id === me.id);
          const stillHasShots: boolean = !!after && !after.acted && (after.attacksLeft ?? 0) > 0;
          side = stillHasShots ? who : other;
          continue;
        }
      }

      /* ② 打不到就朝对方走一格 */
      const foe = s.units.find((u) => u.owner === other && u.hp > 0);
      if (!foe) break;
      const reach = reachableTiles(s, me);
      let best: { x: number; y: number } | null = null;
      let bd = Math.abs(me.x - foe.x) + Math.abs(me.y - foe.y);
      for (const k of reach.keys()) {
        const x = k % s.w;
        const y = (k - x) / s.w;
        const d = Math.abs(x - foe.x) + Math.abs(y - foe.y);
        if (d < bd) {
          bd = d;
          best = { x, y };
        }
      }
      if (best) {
        const r = applyAction(s, { type: 'MOVE', unitId: me.id, x: best.x, y: best.y });
        if (r.ok) {
          s = r.state;
          /* 走完还能打（引擎只置 moved）→ 仍然轮到这一方 */
          side = who;
          continue;
        }
      }
      /* 走不动也打不到：这个兵这一手就结束了 */
      const idx = s.units.findIndex((u) => u.id === me.id);
      if (idx >= 0) s.units[idx] = { ...s.units[idx]!, moved: true, acted: true } as never;
      side = other;
    }
    if (alive('A') === 0 || alive('B') === 0) break;
    if (!s.winner) {
      const r = applyAction(s, { type: 'END_TURN' });
      if (r.ok) s = r.state;
    }
    side = 'A';
  }
  return { aLeft: alive('A'), bLeft: alive('B'), turns: s.turn };
}

/**
 * **一对兵打一场，正反各一次取平均**——抵消"谁是先手"。
 *
 * 用户 2026-12-10 20:30 定：**81×80 场就够，对调阵营已经算在里面，不用再乘 2。**
 *
 * 这一版把种子数降到 1（每个方向一场）：1v1 的局面没有随机性
 * （纯平原、相邻、无技能、无雾），换种子结果一模一样，多跑只是浪费时间。
 * 所以每对兵 = 正向 1 场 + 反向 1 场 = **2 场**，81×80/2 对 × 2 场 = **6480 场**。
 *
 * 结果只有三档：
 *   · `a > b` → 行方赢
 *   · `a < b` → 列方赢
 *   · `a === b` → 平（要么都活（僵）、要么都死（殉））
 */
function avg(a: StdUnit, b: StdUnit): { a: number; b: number } {
  const seed = 101;
  const f = fight(seed, a, b);
  const r = fight(seed, b, a);
  return { a: (f.aLeft + r.bLeft) / 2, b: (f.bLeft + r.aLeft) / 2 };
}

/**
 * 一格怎么显示。
 *
 * 1v1 打完只有四种结局，取平均后只有：
 *   · `赢`   行方赢（1/0 或 0.5/0 混不出这种，就是净赢）
 *   · `输`   列方赢
 *   · `平`   两边各赢一半（先手即胜，实力相当）
 *   · `僵`   两边都没死（打不动）
 *   · `殉`   两边都死（同归于尽）
 */
function cell(v: { a: number; b: number }): string {
  const a = Math.round(v.a * 100) / 100;
  const b = Math.round(v.b * 100) / 100;
  if (a === b) {
    if (a === 1) return '僵';
    if (a === 0) return '殉';
    return '平';
  }
  return a > b ? '赢' : '输';
}

/**
 * **镜像对称检查**：同一个兵打自己，正常摆 vs 镜像摆必须完全一样。
 *
 * 抓的是"左右位置影响结果"（地形/摆位/方向判断）——那是 bug。
 * 抓不到"先手优势"，那靠正反平均抵消。
 */
function mirrorCheck(): boolean {
  console.log('\n══ 镜像对称检查（X vs X，只打一场不平均）══');
  const sample = STD_UNITS.filter((_, i) => i % 4 === 0);
  let ok = true;
  for (const u of sample) {
    const rows: string[] = [];
    for (let i = 0; i < 2; i++) {
      const seed = 101 + i * 37;
      const n = fight(seed, u, u);
      const m = fight(seed, u, u, true);
      rows.push(`s${i} 正${n.aLeft}/${n.bLeft} 镜${m.aLeft}/${m.bLeft}`);
      if (n.aLeft !== m.aLeft || n.bLeft !== m.bLeft) ok = false;
    }
    console.log(`  ${ok ? ' ' : '✗'} ${u.id.padEnd(30)} ${rows.join('   ')}`);
  }
  console.log(ok ? '  正常摆与镜像摆完全一致 ✓' : '  ⚠️ 左右互换后结果变了 → 摆位或地形有偏，先修脚本');
  return ok;
}

/** 打一张表 */
function table(title: string, rows: readonly StdUnit[], cols: readonly StdUnit[]): void {
  console.log(`\n══ ${title} ══`);
  const short = (u: StdUnit): string => `hp${u.hp}/ar${u.armor}/at${u.atk}/b${u.burst}`;
  console.log([''.padEnd(22), ...cols.map((c) => short(c).padStart(10))].join(''));
  for (const r of rows) {
    const cells = cols.map((c) => cell(avg(r, c)).padStart(10));
    console.log([short(r).padEnd(22), ...cells].join(''));
  }
}

const set = argOf('set', 'full');

console.log(`标准兵种 1v1：共 ${STD_UNITS.length} 个兵，地图 ${BOARD}×${BOARD}，上限 ${MAX_TURNS} 手`);

const mirrorOk = mirrorCheck();

if (set === 'all' || set === 'burst') {
  /*
   * **同总伤、不同段数**专项对照——直接回答"护甲 × 多段"的交互。
   * 三组总伤都接近 100，但每段粗细不同：25×4 / 50×2 / 100×1。
   * 这一组**不在 81 个标准兵种里**（50 和 100 不是档位值），是单独加的对照组。
   */
  const mk = (atk: number, burst: number, ar: number): StdUnit => ({
    id: `x-at${atk}-b${burst}-ar${ar}`,
    hpT: 'hi',
    arT: 'md',
    atT: 'hi',
    bT: 'lo',
    hp: 102,
    armor: ar,
    atk,
    burst,
  });
  for (const ar of [1, 3, 13]) {
    const group = [mk(25, 4, ar), mk(50, 2, ar), mk(100, 1, ar)];
    table(`同总伤≈100 vs 对方护甲 ${ar}（行 vs 列，双方都 102 血 ${ar} 甲）`, group, group);
  }
}

if (set === 'full' || set === 'all') {
  /*
   * **全表：81 × 81，跳过主对角线**（用户 2026-12-10 20:30 定）。
   *
   * 每对兵只打一次（正反已平均在里面），所以是 81×80/2 = 3240 对，
   * 每对 2 场 = 6480 场。跳过对角线 = 不打"自己打自己"。
   *
   * 输出成三块，避免 81 列挤在一行看不清：
   *
   *   1. **每行汇总**：这个兵赢几场 / 输几场 / 平几场 —— 一眼看出谁是强者
   *   2. **赢的对手清单**（只列赢的那几个 id 缩写）—— 看出它赢在哪
   *   3. **完整 81×81 矩阵**（写到 `.tmp/std-matrix.txt`，终端只打汇总）
   *
   * 缩写：`hp22/ar1/at13/b1` → `22-1-13-1`，四段分别是 生命-护甲-攻击-次数。
   */
  const G = STD_UNITS;
  const short = (u: StdUnit): string => `${u.hp}-${u.armor}-${u.atk}-${u.burst}`;

  /* 先算一遍矩阵（每对只算一次，上三角；下三角取反） */
  const M: string[][] = G.map(() => new Array(G.length).fill(''));
  const W = new Array(G.length).fill(0);
  const L = new Array(G.length).fill(0);
  const P = new Array(G.length).fill(0);
  for (let i = 0; i < G.length; i++) {
    M[i]![i] = '·';
    for (let j = i + 1; j < G.length; j++) {
      const c = cell(avg(G[i]!, G[j]!));
      M[i]![j] = c;
      /* 反向格：赢变输、输变赢，平/僵/殉不变 */
      M[j]![i] = c === '赢' ? '输' : c === '输' ? '赢' : c;
      if (c === '赢') {
        W[i]!++;
        L[j]!++;
      } else if (c === '输') {
        L[i]!++;
        W[j]!++;
      } else {
        P[i]!++;
        P[j]!++;
      }
    }
  }

  console.log('\n══ 每行汇总（按赢的场数排序，共 80 场）══');
  console.log(['兵（生命-护甲-攻击-次数）'.padEnd(24), '赢'.padStart(4), '输'.padStart(4), '平'.padStart(4)].join(''));
  const order = G.map((u, i) => ({ u, i })).sort((a, b) => W[b.i]! - W[a.i]!);
  for (const { u, i } of order) {
    console.log([short(u).padEnd(24), String(W[i]).padStart(4), String(L[i]).padStart(4), String(P[i]).padStart(4)].join(''));
  }

  /* 完整矩阵写到文件，终端只打前 9 个兵做样张 */
  const lines: string[] = [];
  lines.push([''.padEnd(16), ...G.map((c) => short(c).padStart(13))].join(''));
  for (let i = 0; i < G.length; i++) {
    lines.push([short(G[i]!).padEnd(16), ...M[i]!.map((c) => c.padStart(13))].join(''));
  }
  const fs = await import('node:fs');
  fs.writeFileSync('.tmp/std-matrix.txt', lines.join('\n'), 'utf8');
  console.log('\n（完整 81×81 矩阵已写入 .tmp/std-matrix.txt）');

  /* 终端给一张"厚血 102"的 27×27 样张，够看规律 */
  console.log('\n══ 样张：生命=102 那 27 个（行赢列输，· 是同一个）══');
  const idx = G.map((u, i) => ({ u, i })).filter((x) => x.u.hpT === 'hi');
  console.log([''.padEnd(16), ...idx.map((x) => short(x.u).padStart(9))].join(''));
  for (const r of idx) {
    console.log([short(r.u).padEnd(16), ...idx.map((c) => M[r.i]![c.i]!.padStart(9))].join(''));
  }
}

console.log(`\n镜像对称：${mirrorOk ? '通过 ✓' : '未通过 ✗'}`);
