/**
 * **对拍：v5 的 `world` 和 v4 的 `world` 读数一致吗？**
 *
 * ── 为什么需要它 ──────────────────────────────────────────────
 *
 * 用户 2026-12-09 11:03 定了：**v5 独立目录，v4 一行不改**。
 * 代价是两边会漂——v5 改着改着可能就和 v4 不一致了。
 *
 * 而"不一致"有两种：**故意的**（修 bug、加能力）和**意外的**（搬代码搬错了）。
 * 这个脚本只干一件事：**在 v5 还没开始改行为之前，证明它和 v4 逐项等价**。
 * 一旦它对不上，就说明搬家出错了，不是"发现了一个改进"。
 *
 * ── ⚠️ 哪些项**故意不同**（2026-12-09 V5-1 第 8 步之后）───────
 *
 * `marchTurns` / `turnsFrom` **现在是故意和 v4 不一样的**：
 * 按每个兵自己的移动力、走一回合图（不是 `ceil(步/移动力)`）。
 * 那不是"搬家搬错了"，是"修了一个错"。
 *
 * 所以下面这些项**不再比较**：
 *   · `marchTurns→<城>`  · `turnsFrom 全表`
 *
 * 仍然比较的（这些必须一致，不一致就是搬错了）：
 *   · 人数（`myCombat` / `myEcon` / `foeCombat`）
 *   · `roleOf`（城的角色）
 *   · `stepsFrom` 全表（这是"这一手能挪到哪"，没有变）
 *
 * ── 比什么 ────────────────────────────────────────────────────
 *
 * 比的是 `World` 的输出（都是**数**，不是选择）：
 *   · `myCombat` / `myEcon` / `foeCombat` 的人数
 *   · 每座城的 `roleOf`（前线/后方/受威胁…）
 *   · 到每座城的 `marchTurns`（回合数）
 *   · `stepsFrom` 的**全表**（逐格比，这是距离场的核心输出）
 *
 * ── 用法 ──────────────────────────────────────────────────────
 *
 *   node --experimental-strip-types scripts/probe-v4-v5-parity.ts
 *   ... --games 12     多跑几局
 *   ... --seed 100     换起点种子
 */
import { createMatch, DEFAULT_CONFIG } from '../src/core/setup.ts';
import { buildWorld as buildV4 } from '../src/core/v4/world.ts';
import { buildWorld as buildV5 } from '../src/core/v5/world.ts';
import type { GameState } from '../src/core/types.ts';
import { boardOf, EARTH } from '../src/core/board.ts';

const argOf = (name: string, fallback = ''): string => {
  const i = process.argv.indexOf(`--${name}`);
  return i >= 0 && process.argv[i + 1] ? process.argv[i + 1]! : fallback;
};
const GAMES = Number(argOf('games', '12'));
const SEED0 = Number(argOf('seed', '100'));

let total = 0;
const bad: string[] = [];

/** 比一项；不相等就记下来 */
function cmp(label: string, a: unknown, b: unknown, extra = ''): void {
  total++;
  const same =
    typeof a === 'number' && typeof b === 'number'
      ? a === b || (Number.isNaN(a) && Number.isNaN(b))
      : JSON.stringify(a) === JSON.stringify(b);
  if (!same) bad.push(`${label}${extra ? ` ${extra}` : ''}：v4=${String(a)} / v5=${String(b)}`);
}

/** 比一整张距离场，只报第一个不同的格 */
function cmpField(label: string, a: Float64Array, b: Float64Array, state: GameState): void {
  total++;
  let k = -1;
  for (let i = 0; i < a.length; i++) {
    if (a[i] !== b[i] && !(Number.isNaN(a[i]!) && Number.isNaN(b[i]!))) {
      k = i;
      break;
    }
  }
  if (k >= 0) {
    const w = boardOf(state, EARTH).w;
    const x = k % w;
    const y = (k - x) / w;
    bad.push(`${label}：第 (${x},${y}) 格不同 v4=${a[k]} / v5=${b[k]}`);
  }
}

for (let i = 0; i < GAMES; i++) {
  const size = [12, 16, 20][i % 3]!;
  const seed = SEED0 + i;
  const s = createMatch({ ...DEFAULT_CONFIG, width: size, height: size } as never, seed);
  const v4 = buildV4(s, 'A');
  const v5 = buildV5(s, 'A');

  cmp('myCombat 人数', v4.myCombat.length, v5.myCombat.length, `seed ${seed}`);
  cmp('myEcon 人数', v4.myEcon.length, v5.myEcon.length, `seed ${seed}`);
  cmp('foeCombat 人数', v4.foeCombat.length, v5.foeCombat.length, `seed ${seed}`);

  for (const c of s.cities) {
    cmp(`roleOf ${c.id}`, v4.roleOf(c), v5.roleOf(c), `seed ${seed}`);
    /* `marchTurns` 故意不同（第 8 步），不比 */
  }

  const p = s.units[0];
  if (p) {
    const at = { x: p.x, y: p.y };
    cmpField('stepsFrom 全表', v4.stepsFrom(at), v5.stepsFrom(at), s);
    /* `turnsFrom` 故意不同（第 8 步），不比 */
  }
}

console.log(`\n=== v4 / v5 world 对拍：${total - bad.length} 一致 / ${bad.length} 不一致（共 ${total} 项）===`);
if (bad.length > 0) {
  console.log('\n不一致明细：');
  for (const b of bad.slice(0, 20)) console.log('  ✗ ' + b);
  if (bad.length > 20) console.log(`  …另有 ${bad.length - 20} 条`);
  console.log('\n⚠️ 在 v5 还没开始改行为之前，任何不一致都说明搬家搬错了。');
  process.exit(1);
} else {
  console.log('v5 的 world 和 v4 逐项一致 —— 现在改 v5 的行为，红了能直接归因。');
}
