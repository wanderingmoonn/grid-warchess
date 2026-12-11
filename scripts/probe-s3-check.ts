/**
 * **S3 验收：账本对不对**（2026-12-11，S3-b 版：记的是"掉的血"）。
 *
 *   node --experimental-strip-types scripts/probe-s3-check.ts
 *
 * ── 验什么 ────────────────────────────────────────────────────
 *
 * | # | 验什么 | 判据 |
 * |---|---|---|
 * | V1 | 只有一个兵时，自身格投送 = 一发打标准甲 | 逐项精确相等 |
 * | V2 | 射程决定压几格 | 射程 1 → 5 格；射程 2 → 13 格；射程 3 → 25 格 |
 * | V3 | 溅射：外圈 = 主目标无甲伤害 × 0.5 再减甲 | 算出来对得上 |
 * | V4 | 承受 = 敌方投送（同一套算法） | 距离 > 射程 → 0；射程内 = 它的实际伤害 |
 * | V5 | **减甲生效**：同样的攻，打厚甲掉得少 | 65 打 1 甲 = 64；打 13 甲 = 52 |
 *
 * **不做**：和引擎对打比胜负（算输赢算不出来）。
 */

import { DEFAULT_CONFIG, createMatch } from '../src/core/setup.ts';
import { utype } from '../src/core/rules.ts';
import type { GameState, PlayerId, Unit, UnitTypeDef } from '../src/core/types.ts';
import { fieldOf } from './lib/field-s3.ts';

const BOARD = 12;

function emptyBoard(defs: Record<string, unknown>): GameState {
  const s = createMatch(
    { ...DEFAULT_CONFIG, size: BOARD, startEra: 1, mapStyle: 'open', expansionIds: [] },
    1,
    defs as never,
  );
  return {
    ...s,
    units: [],
    tiles: s.tiles.map((t) => ({ ...t, terrain: 'plain', cityId: undefined })) as never,
    current: 'A' as PlayerId,
  };
}

function mkDef(
  id: string,
  a: { maxHp: number; armor: number; atk: number; burst?: number; range?: number; splash?: number },
): UnitTypeDef {
  return {
    id,
    name: id,
    era: 1,
    category: 'combat',
    domain: 'land',
    maxHp: a.maxHp,
    armor: a.armor,
    atk: a.atk,
    burst: a.burst ?? 1,
    range: a.range ?? 1,
    splash: a.splash,
    move: 2,
    vision: 5,
    cost: 1,
  } as unknown as UnitTypeDef;
}

function put(s: GameState, id: string, owner: PlayerId, type: string, x: number, y: number): void {
  s.units.push({
    id,
    owner,
    type,
    x,
    y,
    hp: utype(s, type).maxHp ?? 1,
    moved: false,
    acted: false,
  } as unknown as Unit);
}

let pass = 0;
let fail = 0;
const check = (name: string, ok: boolean, detail = ''): void => {
  if (ok) {
    pass++;
    console.log(`  ✓ ${name}`);
  } else {
    fail++;
    console.log(`  ✗ ${name}   ${detail}`);
  }
};

/* ── V1：一个兵，自身格投送 = 一发打标准甲 ─────────────────── */

console.log(`V1 场上只有一个兵时，那格投送 = 自己的伤害 × 攻击次数（空格 0 甲，不减）`);
for (const burst of [1, 2, 4]) {
  const def = mkDef('t1', { maxHp: 40, armor: 3, atk: 25, burst, range: 1 });
  const s = emptyBoard({ t1: def });
  put(s, 'U', 'A', 't1', 5, 5);
  const f = fieldOf(s, 'A');
  const c = f.cells.get(5 * BOARD + 5);
  /*
   * 空格 = 0 甲 → 25 攻打上去**不减**，就是 25，再 **× n**。
   * 这正是"退化回单兵矢量"的样子：账上的数就等于这个兵自己的火力。
   */
  check(`burst=${burst}：自身格投送 = ${25 * burst}`, !!c && c.send === 25 * burst, `实际 ${c?.send}`);
}

/* ── V2：射程决定压几格 ─────────────────────────────────────── */

console.log('\nV2 射程决定压几格（只有一个兵的时候）');
for (const [range, want] of [
  [1, 5],
  [2, 13],
  [3, 25],
] as const) {
  const def = mkDef('t2', { maxHp: 40, armor: 3, atk: 25, range });
  const s = emptyBoard({ t2: def });
  put(s, 'U', 'A', 't2', 6, 6);
  const f = fieldOf(s, 'A');
  const covered = [...f.cells.values()].filter((c) => c.send > 0).length;
  check(`射程 ${range} → 覆盖 ${want} 格`, covered === want, `实际 ${covered}`);
}

/* ── V3：溅射外圈 = 50% 再减甲 ─────────────────────────────── */

console.log('\nV3 溅射半径 1：外圈 = 伤害 × 0.5（空格 0 甲，不减）');
{
  const def = mkDef('t3', { maxHp: 40, armor: 3, atk: 25, range: 1, splash: 1 });
  const s = emptyBoard({ t3: def });
  put(s, 'U', 'A', 't3', 6, 6);
  const f = fieldOf(s, 'A');
  const at = (x: number, y: number): number => f.cells.get(y * BOARD + x)?.send ?? 0;
  /* 主目标（空格）= 25；溅射外圈 = round(25 × 0.5) = 13，0 甲不减 */
  check('距离 2 的正下方（6,8）= 13', at(6, 8) === 13, `实际 ${at(6, 8)}`);
  check('距离 2 的正上方（6,4）= 13', at(6, 4) === 13, `实际 ${at(6, 4)}`);
  check('距离 3（6,9）打不到 → 0', at(6, 9) === 0, `实际 ${at(6, 9)}`);
}

/* ── V4：承受 = 敌方投送 ────────────────────────────────────── */

console.log('\nV4 敌方照同一套算法记账（承受 = 敌方的投送）');
{
  const def = mkDef('t4', { maxHp: 40, armor: 3, atk: 25, range: 1 });
  const s = emptyBoard({ t4: def });
  put(s, 'A-1', 'A', 't4', 4, 6);
  put(s, 'B-1', 'B', 't4', 5, 6); /* 贴脸 */
  const f = fieldOf(s, 'A');
  const myCell = f.cells.get(6 * BOARD + 4);
  check('我的格：承受 = 22（25 攻 − 我 3 甲）', !!myCell && myCell.take === 22, `实际 ${myCell?.take}`);
  /*
   * ⚠️ 这里有个必须接受的**偏高**：`send` 是"站这格能打到多少"，
   * 而这一条我按"空格（0 甲）"记——所以即使那格上真站着一个 3 甲的兵，
   * `send` 也是 25（他自己的甲 3 不是我要打的目标）。
   * 要说"我打它掉多少"，看**它那格**的 `send`（V5 验的就是那个）。
   */
  check('我的格：投送 = 25（空格口径，不减甲）', !!myCell && myCell.send === 25, `实际 ${myCell?.send}`);
}

{
  const def = mkDef('t4b', { maxHp: 40, armor: 3, atk: 25, range: 1 });
  const s = emptyBoard({ t4b: def });
  put(s, 'A-1', 'A', 't4b', 4, 6);
  put(s, 'B-1', 'B', 't4b', 8, 6); /* 距离 4，射程 1 够不着 */
  const f = fieldOf(s, 'A');
  const myCell = f.cells.get(6 * BOARD + 4);
  check('距离 4：承受 0', !!myCell && myCell.take === 0, `实际 ${myCell?.take}`);
}

/* ── V5：减甲生效 ───────────────────────────────────────────── */

console.log('\nV5 减甲生效：同样的攻，打厚甲掉得少');
{
  const attacker = mkDef('hit65', { maxHp: 40, armor: 3, atk: 65, range: 1 });
  const thin = mkDef('thin', { maxHp: 40, armor: 1, atk: 13 });
  const thick = mkDef('thick', { maxHp: 40, armor: 13, atk: 13 });

  const s1 = emptyBoard({ hit65: attacker, thin });
  put(s1, 'M', 'A', 'hit65', 5, 5);
  put(s1, 'T', 'B', 'thin', 5, 6);
  const f1 = fieldOf(s1, 'A');

  const s2 = emptyBoard({ hit65: attacker, thick });
  put(s2, 'M', 'A', 'hit65', 5, 5);
  put(s2, 'T', 'B', 'thick', 5, 6);
  const f2 = fieldOf(s2, 'A');

  const v1 = f1.cells.get(6 * BOARD + 5)?.send ?? 0;
  const v2 = f2.cells.get(6 * BOARD + 5)?.send ?? 0;
  check('打 1 甲 = 64', v1 === 64, `实际 ${v1}`);
  check('打 13 甲 = 52', v2 === 52, `实际 ${v2}`);
  check('打薄甲 > 打厚甲（减甲真的生效了）', v1 > v2, `${v1} vs ${v2}`);
}

/* ── V6：空格不还手（承受 = 0），且帐上就是"我自己" ────────── */

console.log('\nV6 空格：承受 0（0 攻不还手），投送 = 自己的伤害（退化回单矢量）');
{
  const def = mkDef('t6', { maxHp: 40, armor: 3, atk: 25, burst: 3, range: 1 });
  const s = emptyBoard({ t6: def });
  put(s, 'A-1', 'A', 't6', 5, 5);
  const f = fieldOf(s, 'A');
  const mine = f.cells.get(5 * BOARD + 5);
  check('我方兵那格：承受 = 0（没人打得到）', !!mine && mine.take === 0, `实际 ${mine?.take}`);
  check('我方兵那格：投送 = 25 × 3 = 75（空格 0 甲）', !!mine && mine.send === 75, `实际 ${mine?.send}`);
}

console.log(`\n通过 ${pass}，失败 ${fail}`);
if (fail > 0) process.exitCode = 1;
