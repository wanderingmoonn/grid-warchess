/**
 * **"当轮有几个人能开火"**（阶段 6 B1 第三层的尺子，2026-11-29；只读）。
 *
 *   node --experimental-strip-types scripts/probe-fire.ts [--n 6]
 *
 * 问题：6 个同兵种的一队人，摆成"每排 5 个"的方阵朝敌人推进，
 * 每一轮里**到底有几个人真的开得了火**？这个数决定了"几轮打死对面"，
 * 而"几轮"决定了身价里 `life`（能扛几轮）那一段。
 *
 * ── 为什么不能拍脑袋 ──────────────────────────────────────
 *
 * 射程 3、6 个人的队，理论上"能打到同一个目标的格子有 5 个"——
 * 但那是**敌人贴到脸上**的时候。敌人还在 10 格外走过来的路上，
 * 这 5 个位置里可能只有 1~2 个人站得到（其余人还在赶路）。
 *
 * 所以这个脚本量的是**沿整条推进线**：敌人从 12 格外一格一格逼近，
 * 每一格问一次"这一轮 6 个人里有几个能打到它"。
 *
 * ── 摆法（口径写死，不许事后改）──────────────────────────
 *
 *   · 我方站成一族方阵：**每排 5 个、从第 1 排往后数**（和 §2.10 的 `FIT_W` 一致）；
 *   · 敌人只有 1 个（一个目标，问"谁能打到它"），不影响走位；
 *   · 不模拟"谁先动"，只问几何：**静态摆好之后，谁的射程够得着**。
 *     这是"上限"——真打起来只会更少（有人要补位、有人被挡）。所以这个数是**天花板**。
 */
import { DEFAULT_CONFIG, createMatch } from '../src/core/setup.ts';
import { isNaval } from '../src/core/naval.ts';
import { utype } from '../src/core/rules.ts';
import type { GameState } from '../src/core/types.ts';

const argOf = (name: string, dflt: string): string => {
  const i = process.argv.indexOf(`--${name}`);
  return i >= 0 && process.argv[i + 1] ? (process.argv[i + 1] as string) : dflt;
};
const N = Number(argOf('n', '6'));

const s: GameState = createMatch({ ...DEFAULT_CONFIG, size: 24, startEra: 1, mapStyle: 'open' }, 7);

/**
 * 我方 6 人方阵的坐标（相对"阵心"）：从第 1 排开始，每排 3/2 交替？不——
 * 按 §2.10：**每一排最多 5 个，从近到远填**。6 个 → 第 1 排 5 个、第 2 排 1 个。
 */
function formation(n: number): Array<{ x: number; y: number }> {
  const out: Array<{ x: number; y: number }> = [];
  let row = 0;
  while (out.length < n) {
    const slots = Math.min(5, n - out.length);
    const y = row + 1; /* 第 1 排就是离敌人最近的那排 */
    for (let i = 0; i < slots; i++) {
      /* 居中：slots 个排在 x = 0 两侧 */
      const x = i - Math.floor((slots - 1) / 2);
      out.push({ x, y });
    }
    row += 1;
  }
  return out;
}

/** 敌人离我方第 1 排 d 格时，6 个人里有几个能打到它 */
function firing(types: string[], d: number): number {
  const pos = formation(types.length);
  let n = 0;
  for (let i = 0; i < types.length; i++) {
    const range = utype(s, types[i]!).range ?? 1;
    /* 敌人在 (0, 0)，我方第 1 排在 y = d，第 k 排在 y = d + k − 1 */
    const dist = Math.abs(pos[i]!.x) + pos[i]!.y + d - 1;
    if (dist <= range) n += 1;
  }
  return n;
}

const rows: string[] = [];
const shooters = new Map<number, string>(); /* 射程 → 兵名 */
for (const def of Object.values(s.unitTypes)) {
    if (def.category !== 'combat' || isNaval(def)) continue;
  const r = def.range ?? 1;
  if (!shooters.has(r)) shooters.set(r, def.name);
}
const ranges = [...shooters.keys()].sort((a, b) => a - b);
rows.push(`# 当轮能开火的人数（${N} 人方阵：第 1 排 5 个、第 2 排 1 个）`);
rows.push('');
rows.push(`| 敌人离我方最前排 | ${ranges.map((r) => `射程 ${r}`).join(' | ')} |`);
rows.push(`|---|${ranges.map(() => '---').join('|')}|`);
for (const d of [1, 2, 3, 4, 5, 6, 8, 10, 12]) {
  const cells = ranges.map((r) => `${firing(Array(N).fill(pickType(r)), d)}`);
  rows.push(`| ${d} 格 | ${cells.join(' | ')} |`);
}
function pickType(range: number): string {
  for (const def of Object.values(s.unitTypes)) {
    if (def.category === 'combat' && !isNaval(def) && (def.range ?? 1) === range) return def.id;
  }
  return 'militia';
}
console.log(rows.join('\n'));
