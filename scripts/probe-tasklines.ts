/**
 * **线清单探针**：给定局面，打印任务线层产出了什么（V5-2 第 2 步验收）。
 *
 * ── 它要回答三个问题 ────────────────────────────────────────
 *
 *   ① 能开出几条线？是不是"按目标开"（每座城/每座敌城一条）？
 *   ② 每条线的 `want` 是不是个合理的数（不是 0、不是天文数字）？
 *   ③ 优先级是不是"守 > 攻 > 发展"（固定顺序，见 `priorityOf`）？
 *
 * ── 为什么先打印而不是先接 AI ────────────────────────────────
 *
 * 这一层如果写错了（比如开了 20 条线、或者 want 全是 0），
 * 接进 AI 之后很难看出来——它只会表现为"表现变差"。
 * **先让它能打印，一眼能看完，再接。**
 *
 * 用法：
 *   node --experimental-strip-types scripts/probe-tasklines.ts
 *   ... --size 16 --seed 500 --me A
 */
import { createMatch, DEFAULT_CONFIG } from '../src/core/setup.ts';
import { buildWorld } from '../src/core/v5/world.ts';
import { makeLines } from '../src/core/v5/tasklines.ts';
import type { PlayerId } from '../src/core/types.ts';

const argOf = (name: string, fallback = ''): string => {
  const i = process.argv.indexOf(`--${name}`);
  return i >= 0 && process.argv[i + 1] ? process.argv[i + 1]! : fallback;
};
const SIZE = Number(argOf('size', '16'));
const SEED = Number(argOf('seed', '500'));
const ME = argOf('me', 'A') as PlayerId;

const s = createMatch({ ...DEFAULT_CONFIG, width: SIZE, height: SIZE } as never, SEED);
const world = buildWorld(s, ME);
const lines = makeLines({ s, world, me: ME });

console.log(`\n=== 线清单（${SIZE}×${SIZE} seed ${SEED}，我方 ${ME}）===`);
console.log(`第 ${s.turn} 手 · 我方城 ${world.myCities.length} 座 · 敌城 ${world.foeCities.length} 座 · 我方战斗兵 ${world.myCombat.length} 个\n`);

if (lines.length === 0) {
  console.log('⚠️ 一条线都没有——检查是不是局面太早期（没有经济岗、没有敌人）');
}

const kindCount = { defend: 0, push: 0, develop: 0 };
for (const l of lines) {
  kindCount[l.kind]++;
  console.log(
    `  [${String(l.priority)}] ${l.kind.padEnd(8)} → ${l.target.id.padEnd(4)}  want=${String(l.want).padStart(2)}  ` +
      `管到第 ${l.untilTurn} 手`,
  );
}

console.log('');
console.log(`合计 ${lines.length} 条：守 ${kindCount.defend} / 攻 ${kindCount.push} / 发展 ${kindCount.develop}`);

/* ── 三个检查 ── */
const problems: string[] = [];

/* ① id 必须唯一 */
const ids = new Set(lines.map((l) => l.id));
if (ids.size !== lines.length) problems.push(`id 有重复（${lines.length} 条线只有 ${ids.size} 个 id）`);

/* ② want 必须 > 0 */
const zeroWant = lines.filter((l) => !(l.want > 0));
if (zeroWant.length > 0) problems.push(`有 ${zeroWant.length} 条线 want ≤ 0`);

/* ③ 优先级必须是守 > 攻 > 发展（固定顺序） */
for (const l of lines) {
  const expect = { defend: 0, push: 1, develop: 2 }[l.kind];
  if (l.priority !== expect) problems.push(`${l.id} 的 priority=${l.priority}，按固定顺序应为 ${expect}`);
}

console.log('');
if (problems.length > 0) {
  console.log(`❌ ${problems.length} 个问题：`);
  for (const p of problems) console.log('  · ' + p);
  process.exit(1);
} else {
  console.log('✅ 三个检查都过：id 唯一、want > 0、优先级是守 > 攻 > 发展');
}
