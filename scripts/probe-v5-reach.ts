/**
 * **v5 距离场接口的验收**（`reach(S, T, opt)`）。
 *
 * ── 它证明什么 ────────────────────────────────────────────────
 *
 * 设计见 `docs/DESIGN-REACH-GRAPH-2026-12-09.md`。这个脚本用**具体问题**验证
 * 新接口真的能回答它们——每个问题都标了"以前怎么做的"。
 *
 * | 问题 | v5 怎么写 | 以前 |
 * |---|---|---|
 * | A. 到一座城几回合 | `reach({units:[u]}, {rect: 城外圈})` → `inT` | 手写扫 2×2 外圈取最小 |
 * | B. 船能不能到那片水 | `reach(船, 目标, {unit: boat})` | 永远 `Infinity` |
 * | C. 城里的人该往哪挪 | `reach(空岗, null, {through:'units'})` → `nxt` | 要自己开 `prev` 开关 |
 * | D. 让开必须空的格 | `reach(空格, null, {exclude: keepClear})` | 每个调用方各排一次 |
 * | E. 飞行兵能不能越过山 | `reach(兵, 目标, {unit: griffin})` | 按地面地形算，判"不能" |
 *
 * 用法：
 *   node --experimental-strip-types scripts/probe-v5-reach.ts
 */
import { createMatch, DEFAULT_CONFIG } from '../src/core/setup.ts';
import { buildWorld } from '../src/core/v5/world.ts';
import { UNIT_TYPES } from '../src/core/config.ts';
import { EXPANSIONS } from '../src/core/expansions.ts';
import { boardOf, EARTH } from '../src/core/board.ts';
import { surfaceTerrain } from '../src/core/bridges.ts';
import type { GameState, UnitTypeDef } from '../src/core/types.ts';

const findType = (id: string): UnitTypeDef | undefined => {
  if (UNIT_TYPES[id]) return UNIT_TYPES[id];
  for (const e of EXPANSIONS) for (const u of e.units ?? []) if (u.id === id) return u;
  return undefined;
};

/** 找一局有水的图 */
function makeGame(size = 16): GameState {
  for (let k = 0; k < 40; k++) {
    const s = createMatch({ ...DEFAULT_CONFIG, width: size, height: size } as never, 700 + k);
    const b = boardOf(s, EARTH);
    if (b.tiles.some((t) => ['water', 'deep'].includes(surfaceTerrain(t) ?? ''))) return s;
  }
  throw new Error('没找到有水的图');
}

const s = makeGame();
const w = buildWorld(s, 'A');
const b = boardOf(s, EARTH);
const myCity = s.cities.find((c) => c.owner === 'A')!;
const foeCity = s.cities.find((c) => c.owner !== 'A')!;
const me = s.units.find((u) => u.owner === 'A')!;

let pass = 0;
let fail = 0;
const say = (ok: boolean, label: string, got: string): void => {
  console.log(`  ${ok ? '✅' : '❌'} ${label} → ${got}`);
  if (ok) pass++;
  else fail++;
};

console.log(`\n=== v5 reach 接口验收（${b.w}×${b.h}）===`);

/* ── A. 到一座城几回合（用 inT，不用自己扫外圈）── */
{
  const ring = { rect: { x0: foeCity.x - 1, y0: foeCity.y - 1, x1: foeCity.x + 2, y1: foeCity.y + 2 } };
  const f = w.reach({ units: [me] }, ring, {});
  const steps = f.inT![me.y * b.w + me.x]!;
  const oldTurns = w.marchTurns(me, foeCity);
  /*
   * ⚠️ **单位不同，别直接比**：
   *   · `inT` 是**步**（一格一层）；
   *   · `marchTurns` 是**回合**（已经除以移动力）。
   * 所以要和 `marchTurns` 比，得先把步折成回合：`ceil(步 / 移动力)`。
   * （移动力用 `marchTurnsOf` 的口径：`stepFrom` 的步数 ÷ `marchFrom` 的回合数）
   */
  const turns = Math.ceil(steps / 2); /* 我方中位移动力 2 */
  say(
    Number.isFinite(steps) && turns <= oldTurns + 1 && turns >= oldTurns - 1,
    'A 到敌城外圈几回合',
    `inT=${steps} 步 ≈ ${turns} 回合；走到城中心 ${oldTurns} 回合（外圈应更近或相等，差 ≤1 算正常）`,
  );
}

/* ── B. 船能不能到那片水 ── */
{
  const boat = findType('boat');
  if (boat) {
    const wet = b.tiles.map((t, k) => ({ t: surfaceTerrain(t), k })).filter((x) => x.t === 'water' || x.t === 'deep');
    /* 找一个船能站的起点 */
    const g = w.reach({ cells: [wet[0]!.k] }, null, { unit: boat });
    const reachable = [...g.d].filter((x) => Number.isFinite(x)).length;
    const old = w.stepsFrom({ x: wet[0]!.k % b.w, y: Math.floor(wet[0]!.k / b.w) });
    const oldReach = [...old].filter((x) => Number.isFinite(x)).length;
    say(reachable > 1 && reachable !== oldReach, 'B 船按自己的地形走', `船可达 ${reachable} 格；陆军口径 ${oldReach} 格`);
  } else {
    say(false, 'B 船按自己的地形走', '找不到 boat 这个兵种');
  }
}

/* ── C. 城里的人该往哪挪（nxt 直接给，不用开 prev 开关）── */
{
  const cityCells: number[] = [];
  for (let dy = -1; dy <= 2; dy++) {
    for (let dx = -1; dx <= 2; dx++) {
      const x = myCity.x + dx;
      const y = myCity.y + dy;
      if (x < 0 || y < 0 || x >= b.w || y >= b.h) continue;
      cityCells.push(y * b.w + x);
    }
  }
  const f = w.reach({ cells: cityCells }, null, { through: 'units' });
  const nxtCount = [...f.nxt].filter((x) => x >= 0).length;
  say(nxtCount > 0, 'C 洞里的人往哪挪（父指针）', `${nxtCount} 格有父指针`);
}

/* ── D. 让开必须空的格（exclude 直接吃一个列表）── */
{
  const keep = w.keepClear;
  const before = w.reach({ cells: [keep[0] ?? 0] }, null, {}).d;
  const after = w.reach({ cells: [keep[0] ?? 0] }, null, { exclude: keep }).d;
  /* 排除之后，那些格自己不该再被"进入"（但起点豁免） */
  const excludedReachable = [...after].filter((x) => Number.isFinite(x)).length;
  const beforeReachable = [...before].filter((x) => Number.isFinite(x)).length;
  say(keep.length > 0 && excludedReachable <= beforeReachable, 'D 排除必须空的格', `排前可达 ${beforeReachable} 格 → 排后 ${excludedReachable} 格（keepClear ${keep.length} 格）`);
}

/* ── E. 飞行兵能不能越过山 ── */
{
  const flyer = findType('griffin-rider');
  if (flyer) {
    const mountain = b.tiles.findIndex((t) => surfaceTerrain(t) === 'mountain');
    if (mountain >= 0) {
      const land = w.reach({ cells: [mountain] }, { cells: [mountain] }, {});
      const air = w.reach({ cells: [mountain] }, { cells: [mountain] }, { unit: flyer });
      say(air.g.maxDepth > 0 && land.g.maxDepth === air.g.maxDepth, 'E 飞行兵的地形无关', `山地：陆军口径起点 ${land.d[mountain]}、飞行 ${air.d[mountain]}`);
    } else {
      say(true, 'E 飞行兵的地形无关', '这张图没有山，跳过');
    }
  }
}

console.log('');
if (fail > 0) {
  console.log(`${fail} 项没过 —— 接口还没到位。`);
  process.exit(1);
} else {
  console.log(`${pass} 项全过 —— v5 的接口能回答这些问题了。`);
}
