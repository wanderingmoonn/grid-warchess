/**
 * **实验：`g` 的形状怎么选**（2026-12-11 16:15，用户："现在 g 全在 0-1 之间，没有区分度"）。
 *
 *   node --experimental-strip-types scripts/probe-g-shape.ts
 *
 * ── 问题 ──────────────────────────────────────────────────────
 *
 * 上一版 `g1 = t2 ÷ (t1 + t2)`，是把"我清它 t1 回合、它清我 t2 回合"折成一个 0~1 的数。
 * 实测：t1=7.7、t2=9.2 时 g1=0.545 —— **只比一半多 0.045**，而玩家看的是
 * "我 8 回合、它 9 回合，险胜"。**悬殊和接近都被压到 0.5 附近，环就挤在那一段被磨掉了。**
 *
 * ── 这次试什么 ────────────────────────────────────────────────
 *
 * 保持外层结构 `势头 = p1 × g1 − p2 × g2` 不动，**只换里面的 `g`**。
 * 每换一种就重跑同一套验收，看哪一组数字最好。
 *
 * ── 验收指标（三个，都是数出来的）──────────────────────────────
 *
 * | 指标 | 怎么算 | 想要 |
 * |---|---|---|
 * | **A 方向硬错** | 原血量 81 表，判反了方向的比例 | 越低越好 |
 * | **B 环（严格）** | 血量 ×10 的 568 个环，留住几个 | 越高越好 |
 * | **C 环（三方打得动）** | 血量 ×10 的 34 个，留住几个 | 越高越好 |
 *
 * ⚠️ **B 和 A 会打架**：把 `g` 做得越陡（越接近"非 0 即 1"），
 * 环越容易留（因为"快要落后"就直接算落后），但**方向硬错会涨**。
 * 所以这一轮不是找一个"最好的"，是**看这条取舍曲线长什么样**。
 */

import * as fs from 'node:fs';
import { STD_UNITS } from './lib/std-units.ts';
import { powerS1, type PowerS1 } from './lib/power-s1.ts';

/* ──────────────────────────────────────────────────────────────
 * 读引擎矩阵
 * ────────────────────────────────────────────────────────────── */

function load(path: string): number[][] {
  if (!fs.existsSync(path)) {
    console.error(`缺 ${path}。见 power-s1.ts 文件头的生成命令。`);
    process.exit(1);
  }
  const lines = fs.readFileSync(path, 'utf8').split('\n').filter((l) => l.trim());
  return lines.slice(1).map((l) =>
    l.trim().split(/\s+/).slice(1).map((c) => (c === '赢' ? 1 : c === '输' ? -1 : 0)),
  );
}

const N = STD_UNITS.length;
const BASE = load('.tmp/std-matrix.txt');
const X10 = load('.tmp/std-matrix-x10.txt');

const PW = STD_UNITS.map((u) => powerS1({ maxHp: u.hp, armor: u.armor, atk: u.atk }));
const PW10 = STD_UNITS.map((u) => powerS1({ maxHp: u.hp * 10, armor: u.armor, atk: u.atk }));
const BN = STD_UNITS.map((u) => Math.max(1, u.burst));

/* ──────────────────────────────────────────────────────────────
 * g 的各种形状
 *
 * 统一输入：t1（我清它几回合）、t2（它清我几回合）。打不穿时是 Infinity。
 * 统一输出：0~1。**Infinity 一律由调用方先处理**（见 `share()`）。
 * ────────────────────────────────────────────────────────────── */

interface GShape {
  name: string;
  /** 一句话说清它和"按回合数比"差在哪 */
  note: string;
  /** 两个都有限时，我这边分多少 */
  share: (t1: number, t2: number) => number;
  /**
   * **回合数怎么取整**（2026-12-11 16:18 用户："毕竟需要 9.1 回合就是需要 10 回合"）。
   *
   * `none` = 不取（原来那样，用小数）
   * `ceil` = 向上取整（"数到几才能结束"）
   * `floor` / `round` = 对照
   */
  round?: 'none' | 'ceil' | 'floor' | 'round';
}

const ROUND = (t: number, mode: GShape['round']): number => {
  if (!Number.isFinite(t)) return t;
  switch (mode) {
    case 'ceil': return Math.ceil(t);
    case 'floor': return Math.floor(t);
    case 'round': return Math.round(t);
    default: return t;
  }
};

const SHAPES: GShape[] = [
  {
    name: 'ratio',
    note: '上一版：t2/(t1+t2)，纯比值',
    share: (t1, t2) => t2 / (t1 + t2),
  },
  {
    name: 'speed',
    note: '我快几倍：t2/(t1+t2) 换成 (t2/t1)/(1+t2/t1) —— 等价，仅作对照',
    share: (t1, t2) => {
      const r = t2 / t1;
      return r / (1 + r);
    },
  },
  {
    name: 'pow-p0.15',
    note: 'd^(1/3) 式：σ(5 × sign(d) × |d|^0.15)（往"更平"的方向再试一档）',
    share: (t1, t2) => {
      const d = (t2 - t1) / (t1 + t2);
      return 1 / (1 + Math.exp(-5 * Math.pow(Math.abs(d), 0.15) * Math.sign(d)));
    },
  },
  {
    name: 'gap-square',
    note: '回合差的平方映射：g = 0.5 + (t2−t1)/(t1+t2) × 0.5，再按平方拉开',
    share: (t1, t2) => {
      const d = (t2 - t1) / (t1 + t2); /* −1~1，正 = 我快 */
      const g = 0.5 + d * 0.5; /* 0~1 */
      /* 平方型 S 曲线：0.5 附近平、两头陡 */
      return g < 0.5 ? 0.5 - 2 * (0.5 - g) ** 2 : 0.5 + 2 * (g - 0.5) ** 2;
    },
  },
  {
    name: 'sigmoid-k4',
    note: '逻辑函数 k=4：以"回合比"为输入，中间陡一点',
    share: (t1, t2) => 1 / (1 + Math.exp(4 * (t1 - t2) / Math.max(1e-9, t1 + t2))),
  },
  {
    name: 'sigmoid-k8',
    note: '逻辑函数 k=8：更陡',
    share: (t1, t2) => 1 / (1 + Math.exp(8 * (t1 - t2) / Math.max(1e-9, t1 + t2))),
  },
  {
    name: 'log-ratio',
    note: '回合比取对数再映射：衡量"快几倍"而不是"快几回合"',
    share: (t1, t2) => {
      const r = Math.log(Math.max(1e-9, t2) / Math.max(1e-9, t1)); /* >0 = 我快 */
      return 1 / (1 + Math.exp(-2 * r));
    },
  },
  {
    name: 'log-ratio-k4',
    note: '同上，更陡（k=4）',
    share: (t1, t2) => {
      const r = Math.log(Math.max(1e-9, t2) / Math.max(1e-9, t1));
      return 1 / (1 + Math.exp(-4 * r));
    },
  },
  /* ── 上面那批是"扫陡度"。下一批换**输入**：不看回合数，看别的量 ── */
  {
    name: 'sqrt-k',
    note: '比值的平方根再陡：k=8 的 sqrt 版',
    share: (t1, t2) => {
      const d = (t2 - t1) / (t1 + t2);
      return 1 / (1 + Math.exp(-8 * Math.sqrt(Math.abs(d)) * Math.sign(d)));
    },
  },
  {
    name: 'log-k8',
    note: 'log-ratio 再陡（k=8）',
    share: (t1, t2) => {
      const r = Math.log(Math.max(1e-9, t2) / Math.max(1e-9, t1));
      return 1 / (1 + Math.exp(-8 * r));
    },
  },
  {
    name: 'log-k16',
    note: 'log-ratio k=16（接近"谁快谁全拿"）',
    share: (t1, t2) => {
      const r = Math.log(Math.max(1e-9, t2) / Math.max(1e-9, t1));
      return 1 / (1 + Math.exp(-16 * r));
    },
  },
  {
    name: 'gauss-k2',
    note: '高斯式：|d| 平方后进指数，中间最陡、两头很平（另一种压缩）',
    share: (t1, t2) => {
      const d = (t2 - t1) / (t1 + t2);
      return 1 / (1 + Math.exp(-2 * d * 3));
    },
  },
  {
    name: 'cube-k1',
    note: '把 d 立方：接近的几乎不动、悬殊的放大（和开方相反的家庭）',
    share: (t1, t2) => {
      const d = (t2 - t1) / (t1 + t2);
      return 1 / (1 + Math.exp(-1 * Math.cbrt(d) ));
    },
  },
  {
    name: 'rel-k0.5',
    note: '开路最平的一档：σ(0.5 × √|d|)',
    share: (t1, t2) => {
      const d = (t2 - t1) / (t1 + t2);
      return 1 / (1 + Math.exp(-0.5 * Math.sqrt(Math.abs(d)) * Math.sign(d)));
    },
  },
  {
    name: 'rel-k2',
    note: '先开方再乘 k=2：g = σ(2 × sign(d) × √|d|)，比纯 sqrt 陡',
    share: (t1, t2) => {
      const d = (t2 - t1) / (t1 + t2);
      return 1 / (1 + Math.exp(-2 * Math.sqrt(Math.abs(d)) * Math.sign(d)));
    },
  },
  {
    name: 'rel-k3',
    note: '同上 k=3',
    share: (t1, t2) => {
      const d = (t2 - t1) / (t1 + t2);
      return 1 / (1 + Math.exp(-3 * Math.sqrt(Math.abs(d)) * Math.sign(d)));
    },
  },
  {
    name: 'rel-k4',
    note: '同上 k=4（原来那个 sqrt 其实是 k≈5.6）',
    share: (t1, t2) => {
      const d = (t2 - t1) / (t1 + t2);
      return 1 / (1 + Math.exp(-4 * Math.sqrt(Math.abs(d)) * Math.sign(d)));
    },
  },
  {
    name: 'tmin-k2',
    note: '用"结束回合"（min(t1,t2)）当尺子：g = σ(2(t2−t1)/min)',
    share: (t1, t2) => 1 / (1 + Math.exp((-2 * (t2 - t1)) / Math.max(1e-9, Math.min(t1, t2)))),
  },
  {
    name: 'tmin-k1',
    note: '同上 k=1',
    share: (t1, t2) => 1 / (1 + Math.exp((-1 * (t2 - t1)) / Math.max(1e-9, Math.min(t1, t2)))),
  },
  {
    name: 'tmin-k4',
    note: '同上 k=4',
    share: (t1, t2) => 1 / (1 + Math.exp((-4 * (t2 - t1)) / Math.max(1e-9, Math.min(t1, t2)))),
  },
  {
    name: 'tmax-k2',
    note: '用 max(t1,t2) 当尺子（另一种分摊；接近1时更敏感）',
    share: (t1, t2) => 1 / (1 + Math.exp((-2 * (t2 - t1)) / Math.max(1e-9, Math.max(t1, t2)))),
  },
  {
    name: 'tdiff-k2',
    note: '回合差除以 √(t1·t2)（几何平均当尺子）',
    share: (t1, t2) =>
      1 / (1 + Math.exp((-2 * (t2 - t1)) / Math.max(1e-9, Math.sqrt(t1 * t2)))),
  },
  /* ── 取整系列（用户 16:18）：把"9.1 回合"变成"10 回合" ── */
  {
    name: 'ceil-ratio',
    note: '向上取整 + 原来的比值 g',
    round: 'ceil',
    share: (t1, t2) => t2 / (t1 + t2),
  },
  {
    name: 'ceil-rel-k2',
    note: '向上取整 + rel-k2（上一轮最好的那个形状）',
    round: 'ceil',
    share: (t1, t2) => {
      const d = (t2 - t1) / (t1 + t2);
      return 1 / (1 + Math.exp(-2 * Math.sqrt(Math.abs(d)) * Math.sign(d)));
    },
  },
  {
    name: 'ceil-ratio-k8',
    note: '向上取整 + 陡一点的比值（k=8 的 log 版）',
    round: 'ceil',
    share: (t1, t2) => {
      const r = Math.log(Math.max(1e-9, t2) / Math.max(1e-9, t1));
      return 1 / (1 + Math.exp(-8 * r));
    },
  },
  {
    name: 'ceil-hard',
    note: '向上取整 + 硬判（数完回合谁小谁全拿）',
    round: 'ceil',
    share: (t1, t2) => (t2 > t1 ? 1 : t2 < t1 ? 0 : 0.5),
  },
  {
    name: 'floor-ratio',
    note: '向下取整（对照，多数情况会错）',
    round: 'floor',
    share: (t1, t2) => t2 / (t1 + t2),
  },
  {
    name: 'round-ratio',
    note: '四舍五入（对照）',
    round: 'round',
    share: (t1, t2) => t2 / (t1 + t2),
  },
  {
    name: 'ceil-floor-k8',
    note: '向下取整 + 较陡（log k=8）',
    round: 'floor',
    share: (t1, t2) => {
      const r = Math.log(Math.max(1e-9, t2) / Math.max(1e-9, t1));
      return 1 / (1 + Math.exp(-8 * r));
    },
  },
  {
    name: 'ceil-floor-rel-k2',
    note: '向下取整 + rel-k2',
    round: 'floor',
    share: (t1, t2) => {
      const d = (t2 - t1) / (t1 + t2);
      return 1 / (1 + Math.exp(-2 * Math.sqrt(Math.abs(d)) * Math.sign(d)));
    },
  },
  {
    name: 'ceil-floor-k16',
    note: '向下取整 + 很陡（log k=16）',
    round: 'floor',
    share: (t1, t2) => {
      const r = Math.log(Math.max(1e-9, t2) / Math.max(1e-9, t1));
      return 1 / (1 + Math.exp(-16 * r));
    },
  },
  {
    name: 'floor-max1',
    note: '向下取整但最少 1（避免 0.x 回合被取成 0）',
    round: 'floor',
    share: (t1, t2) => {
      const a = Math.max(1, t1);
      const b = Math.max(1, t2);
      return b / (a + b);
    },
  },
  {
    name: 'ceil-max1',
    note: '向上取整但最少 1',
    round: 'ceil',
    share: (t1, t2) => {
      const a = Math.max(1, t1);
      const b = Math.max(1, t2);
      return b / (a + b);
    },
  },
  /* ⚠️ 下面几条「floor 类」的 88% 一致率是假象，见文件末尾的诊断 ── */
  {
    name: 'hard',
    note: '硬判：t2 > t1 就是 1，否则 0（极端对照，看上限在哪）',
    share: (t1, t2) => (t2 > t1 ? 1 : 0),
  },
];

/* ──────────────────────────────────────────────────────────────
 * 用某个 g 算势头 / 判赢
 * ────────────────────────────────────────────────────────────── */

function momentum(shape: GShape, me: PowerS1, myN: number, foe: PowerS1, foeN: number): number {
  const myPierce = me.A > 0 ? Math.max(0, me.A - foe.D) / me.A : 0;
  const itsPierce = foe.A > 0 ? Math.max(0, foe.A - me.D) / foe.A : 0;
  const myFlow = Math.max(0, me.A - foe.D) * Math.max(1, myN);
  const itsFlow = Math.max(0, foe.A - me.D) * Math.max(1, foeN);
  const t1 = myFlow > 0 ? foe.H / myFlow : Infinity;
  const t2 = itsFlow > 0 ? me.H / itsFlow : Infinity;

  const i1 = !Number.isFinite(t1);
  const i2 = !Number.isFinite(t2);
  /* 取整发生在"进 g 之前"——引擎里是先数到第几回合才结束，再比谁小 */
  const r1 = ROUND(t1, shape.round);
  const r2 = ROUND(t2, shape.round);
  const g = i1 && i2 ? 0.5 : i1 ? 0 : i2 ? 1 : shape.share(r1, r2);
  return myPierce * g - itsPierce * (1 - g);
}

function winner(shape: GShape, me: PowerS1, myN: number, foe: PowerS1, foeN: number): -1 | 0 | 1 {
  const mp = me.A > 0 ? Math.max(0, me.A - foe.D) / me.A : 0;
  const fp = foe.A > 0 ? Math.max(0, foe.A - me.D) / foe.A : 0;
  if (mp === 0 && fp === 0) return 0;
  if (mp === 0) return -1;
  if (fp === 0) return 1;
  const m = momentum(shape, me, myN, foe, foeN);
  return m > 0 ? 1 : m < 0 ? -1 : 0;
}

/* ──────────────────────────────────────────────────────────────
 * 三点环（去重）
 * ────────────────────────────────────────────────────────────── */

function ringsOf(M: number[][], onlyHurt: boolean): Array<[number, number, number]> {
  const hurt = (a: number, b: number): boolean =>
    STD_UNITS[a]!.atk - STD_UNITS[b]!.armor > 0 && STD_UNITS[b]!.atk - STD_UNITS[a]!.armor > 0;
  const seen = new Set<string>();
  const out: Array<[number, number, number]> = [];
  for (let i = 0; i < N; i++) {
    for (let j = 0; j < N; j++) {
      if (M[i]![j] !== 1) continue;
      for (let k = 0; k < N; k++) {
        if (M[j]![k] !== 1 || M[k]![i] !== 1) continue;
        if (onlyHurt && !(hurt(i, j) && hurt(j, k) && hurt(k, i))) continue;
        const key = [i, j, k].sort((x, y) => x - y).join(',');
        if (seen.has(key)) continue;
        seen.add(key);
        out.push([i, j, k]);
      }
    }
  }
  return out;
}

const ALL_X10 = ringsOf(X10, false);
const HURT_X10 = ringsOf(X10, true);

/* ──────────────────────────────────────────────────────────────
 * 跑
 * ────────────────────────────────────────────────────────────── */

console.log(`环：×10 严格胜负 ${ALL_X10.length} 个，其中三方都打得动 ${HURT_X10.length} 个\n`);
console.log('形状           | 方向硬错 | 一致率 | 环(严格) | 环(三方都打)');
console.log('---------------|----------|--------|----------|-------------');

for (const shape of SHAPES) {
  /* A：原血量判赢 */
  let cells = 0;
  let wrong = 0;
  let agree = 0;
  for (let i = 0; i < N; i++) {
    for (let j = i + 1; j < N; j++) {
      const e = BASE[i]![j]!;
      cells++;
      const f = winner(shape, PW[i]!, BN[i]!, PW[j]!, BN[j]!);
      if (f === e) agree++;
      else if (e !== 0 && f !== 0) wrong++;
    }
  }

  const keeps = (list: Array<[number, number, number]>): number =>
    list.filter(
      (r) =>
        winner(shape, PW10[r[0]]!, BN[r[0]]!, PW10[r[1]]!, BN[r[1]]!) === 1 &&
        winner(shape, PW10[r[1]]!, BN[r[1]]!, PW10[r[2]]!, BN[r[2]]!) === 1 &&
        winner(shape, PW10[r[2]]!, BN[r[2]]!, PW10[r[0]]!, BN[r[0]]!) === 1,
    ).length;

  const kAll = keeps(ALL_X10);
  const kHurt = keeps(HURT_X10);
  console.log(
    `${shape.name.padEnd(14)} | ${((100 * wrong) / cells).toFixed(2).padStart(6)}%  | ` +
      `${((100 * agree) / cells).toFixed(1).padStart(5)}% | ` +
      `${String(kAll).padStart(3)}/${ALL_X10.length}  | ${String(kHurt).padStart(3)}/${HURT_X10.length}`,
  );
}

console.log('\n每个形状一句话：');
for (const s of SHAPES) console.log(`  ${s.name.padEnd(14)} ${s.note}`);

/* ──────────────────────────────────────────────────────────────
 * 诊断：`rel-k2` 下的 10 个失败环，到底断在哪一类
 * ────────────────────────────────────────────────────────────── */

/*
 * ⚠️ **先看这条**：`floor-*` 的"一致率 88%"是假象。
 *
 * 引擎判平 779 格，其中大量是"双方都 ≤1 回合，谁先手谁赢"。
 * 向下取整把它们全压成 1 回合（判平），**正好和引擎的"平"对上**，
 * 所以一致率虚高。但代价是**换 20 个环**（21/34 vs 24/34）——
 * 这是典型的"指标好看、实际更差"。
 *
 * 结论：**取整方向不该由一致率定**，要看"引擎说平的那批"到底该不该判平。
 * 那需要"谁先手"的信息，而那是 S3 的事（位置），不是 S1。
 */

const diagName = process.argv.includes('--diag') ? process.argv[process.argv.indexOf('--diag') + 1] ?? 'rel-k2' : 'rel-k2';
const diag = SHAPES.find((s) => s.name === diagName)!;
const failHurt = HURT_X10.filter(
  (r) =>
    !(
      winner(diag, PW10[r[0]]!, BN[r[0]]!, PW10[r[1]]!, BN[r[1]]!) === 1 &&
      winner(diag, PW10[r[1]]!, BN[r[1]]!, PW10[r[2]]!, BN[r[2]]!) === 1 &&
      winner(diag, PW10[r[2]]!, BN[r[2]]!, PW10[r[0]]!, BN[r[0]]!) === 1
    ),
);
console.log(`\n${diagName} 下失败的 ${failHurt.length} 个环（每条边都"三方都打得动"）：`);
const kinds = new Map<string, number>();
for (const r of failHurt) {
  const sh = (x: number): string => `${STD_UNITS[x]!.hp}-${STD_UNITS[x]!.armor}-${STD_UNITS[x]!.atk}-${STD_UNITS[x]!.burst}`;
  const edges: string[] = [];
  for (let e = 0; e < 3; e++) {
    const a = r[e]!;
    const b = r[(e + 1) % 3]!;
    const w = winner(diag, PW10[a]!, BN[a]!, PW10[b]!, BN[b]!);
    const m = momentum(diag, PW10[a]!, BN[a]!, PW10[b]!, BN[b]!);
    if (w !== 1) {
      /* 断的这条边：往哪边偏向 */
      const bias = m > 0.02 ? '势头对但判平?' : m < -0.02 ? '势头判反' : '势头≈0';
      edges.push(`${sh(a)}→${sh(b)} 断(${m.toFixed(3)}, ${bias})`);
      kinds.set(bias, (kinds.get(bias) ?? 0) + 1);
    }
  }
  console.log(`  ${sh(r[0]!)} → ${sh(r[1]!)} → ${sh(r[2]!)}`);
  for (const e of edges) console.log(`      ${e}`);
}
console.log('\n断边归类：', [...kinds].map(([k, v]) => `${k} ${v}`).join('，'));
