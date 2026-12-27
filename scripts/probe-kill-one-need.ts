/**
 * **对拍：v5 的 `killOneNeed` 和 v4 的一致吗？**（V5-2 第 1 步验收）
 *
 * ── 为什么必须对拍 ────────────────────────────────────────────
 *
 * 这一步是**纯搬家**：函数从 `decide.ts` 的 if 堆里挪到事实层。
 * 搬家最容易出错的地方是**签名和口径偷偷变了**：
 *
 *   · v4 用 `world.myCombat`（已按"离敌城远近"排序），v5 用 `s.units.filter`；
 *   · v4 用 `world.me`，v5 用参数 `me`。
 *
 * 这两个看起来等价（`reduce(max)` 和顺序无关），但**必须验，不能推理**。
 *
 * ── 怎么比 ────────────────────────────────────────────────────
 *
 * v4 的 `killOneNeed` 不导出，所以不能直接调。办法：**照抄一份到本脚本里**
 * （就是 v4 的原文），再和 v5 的比。这样比的是"两份代码"，不是"一份代码"。
 *
 * 用法：
 *   node --experimental-strip-types scripts/probe-kill-one-need.ts
 *   ... --games 40
 */
import { createMatch, DEFAULT_CONFIG } from '../src/core/setup.ts';
import { buildWorld as buildV4 } from '../src/core/v4/world.ts';
import { killOneNeed as killV5 } from '../src/core/v5/world.ts';
import { utype, previewAttack } from '../src/core/rules.ts';
import type { GameState, PlayerId, Unit } from '../src/core/types.ts';

const argOf = (name: string, fallback = ''): string => {
  const i = process.argv.indexOf(`--${name}`);
  return i >= 0 && process.argv[i + 1] ? process.argv[i + 1]! : fallback;
};
const GAMES = Number(argOf('games', '40'));

/**
 * **v4 的原文**（`src/core/v4/decide.ts:1231`，一字没改）。
 *
 * 这里 `world` 只用到 `.me` 和 `.myCombat`，所以传一份最小形状就够。
 */
function killV4(s: GameState, world: { me: PlayerId; myCombat: Unit[] }): number {
  const guards = s.units.filter((u) => u.owner !== world.me && utype(s, u.type).category !== 'economy');
  const hardest = guards.reduce<Unit | undefined>((best, u) => (!best || u.hp > best.hp ? u : best), undefined);
  const dmg = hardest
    ? world.myCombat.reduce((n, u) => Math.max(n, previewAttack(s, u, hardest).toDefender), 0)
    : 0;
  return hardest && dmg > 0 ? Math.ceil(hardest.hp / dmg) : 2;
}

let same = 0;
const bad: string[] = [];

for (let i = 0; i < GAMES; i++) {
  const size = [12, 16, 20][i % 3]!;
  const seed = 400 + i;
  const s = createMatch({ ...DEFAULT_CONFIG, width: size, height: size } as never, seed);

  for (const me of ['A', 'B'] as const) {
    const world = buildV4(s, me);
    const a = killV4(s, { me, myCombat: world.myCombat });
    const b = killV5(s, me);
    if (a === b) same++;
    else bad.push(`seed ${seed} ${size}×${size} me=${me}：v4=${a} / v5=${b}`);
  }
}

const total = GAMES * 2;
console.log(`\n=== killOneNeed 对拍：${same} / ${total} 一致 ===`);
if (bad.length > 0) {
  console.log('\n不一致：');
  for (const b of bad.slice(0, 15)) console.log('  ✗ ' + b);
  if (bad.length > 15) console.log(`  …另有 ${bad.length - 15} 条`);
  console.log('\n⚠️ 纯搬家不该有不一致——说明签名或口径偷偷变了。');
  process.exit(1);
} else {
  console.log('和 v4 逐局一致 —— 搬家成功，可以放心在后面改它。');
}
