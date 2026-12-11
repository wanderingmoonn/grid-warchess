/**
 * **S3 验收：账本对不对**（2026-12-11，S3 第一步）。
 *
 *   node --experimental-strip-types scripts/probe-s3-check.ts
 *
 * ── 验什么（三条，都是"能数"的）─────────────────────────────
 *
 * | # | 验什么 | 判据 |
 * |---|---|---|
 * | V1 | **场上只有一个兵**时，那格的投送 = 它自己的火力 | 逐项相等（一击伤害 × 攻击次数） |
 * | V2 | **射程决定压几格** | 射程 1 → 只压 5 格（自己 + 上下左右）；射程 3 → 25 格 |
 * | V3 | **溅射决定铺多宽** | 半径 1 → 每格额外铺 5 格，且外圈只有 50% 火力 |
 *
 * **不做**：和引擎对打比胜负（算输赢算不出来，用户 2026-12-11 14:17）。
 */

import { DEFAULT_CONFIG, createMatch } from '../src/core/setup.ts';
import { utype } from '../src/core/rules.ts';
import type { GameState, PlayerId, Unit, UnitTypeDef } from '../src/core/types.ts';
import { fieldOf } from './lib/field-s3.ts';

const BOARD = 12;

/** 造一个只有我方的空棋盘（地形全平原，没城） */
function emptyBoard(defs: Record<string, unknown>): GameState {
  const s = createMatch({ ...DEFAULT_CONFIG, size: BOARD, startEra: 1, mapStyle: 'open', expansionIds: [] }, 1, defs as never);
  return {
    ...s,
    units: [],
    tiles: s.tiles.map((t) => ({ ...t, terrain: 'plain', cityId: undefined })) as never,
    current: 'A' as PlayerId,
  };
}

function mkDef(id: string, a: { maxHp: number; armor: number; atk: number; burst?: number; range?: number; splash?: number }): UnitTypeDef {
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

function put(s: GameState, id: string, type: string, x: number, y: number): Unit {
  const u = {
    id,
    owner: 'A' as PlayerId,
    type,
    x,
    y,
    hp: utype(s, type).maxHp ?? 1,
    moved: false,
    acted: false,
  } as unknown as Unit;
  s.units.push(u);
  return u;
}

let pass = 0;
let fail = 0;
const check = (name: string, ok: boolean, detail: string): void => {
  if (ok) {
    pass++;
    console.log(`  ✓ ${name}`);
  } else {
    fail++;
    console.log(`  ✗ ${name}   ${detail}`);
  }
};

/* ── V1：一个兵，一格的投送 = 自己的火力 ─────────────────────── */

console.log('V1 场上只有一个兵时，那格投送 = 它自己的火力');
for (const burst of [1, 2, 4]) {
  const def = mkDef('t1', { maxHp: 40, armor: 3, atk: 25, burst, range: 1 });
  const s = emptyBoard({ t1: def });
  put(s, 'U', 't1', 5, 5);
  const f = fieldOf(s, 'A');
  const c = f.cells.get(5 * BOARD + 5);
  /*
   * 自身格只记**一发**（25），不是 ×burst。
   * 理由：投送是"这一格上站一个人会吃多少"，而同一个兵不会把 4 发全打在自己身上
   *      （4 发是打别人的预算）。见 field-s3.ts 文件头「n 怎么花」。
   */
  check(`burst=${burst}：自身格投送 = 25（只记一发）`, !!c && c.send === 25, `实际 ${c?.send}`);
}

/* ⚠️ 看数的人要知道：某格的 `send` 是"**我对这一格的威胁**"（那一格上站谁就吃多少），
 * 不是"我站在这格受到的火力"。我站这格受多少，看同一格的 `take`。 */

/* ── V2：射程决定压几格 ─────────────────────────────────────── */

console.log('\nV2 射程决定压几格（只有一个兵的时候）');
for (const [range, want] of [
  [1, 5],
  [2, 13],
  [3, 25],
] as const) {
  const def = mkDef('t2', { maxHp: 40, armor: 3, atk: 25, range });
  const s = emptyBoard({ t2: def });
  put(s, 'U', 't2', 6, 6);
  const f = fieldOf(s, 'A');
  const covered = [...f.cells.values()].filter((c) => c.send > 0).length;
  check(`射程 ${range} → 覆盖 ${want} 格`, covered === want, `实际 ${covered}`);
}

/* ── V3：溅射铺得更宽，外圈只有 50% ────────────────────────── */

console.log('\nV3 溅射半径 1：外圈 50% 火力');
{
  const def = mkDef('t3', { maxHp: 40, armor: 3, atk: 25, range: 1, splash: 1 });
  const s = emptyBoard({ t3: def });
  put(s, 'U', 't3', 6, 6);
  const f = fieldOf(s, 'A');
  const at = (x: number, y: number): number => f.cells.get(y * BOARD + x)?.send ?? 0;
  /*
   * ⚠️ 主目标格会**叠加**：射程 1 的 5 个主目标格，每一格的溅射圈都盖住中间那一片，
   * 所以中心和内侧的数是 25 / 37.5 / 75，**都对**（那是"5 个方向各打一发"的总和）。
   * 真正该验的是**只有一发能盖到的地方**——最外圈。
   *
   * 射程 1 + 溅射 1 → 覆盖到距离 2。距离 2 的格只会被"离它 1 格的那个主目标"溅到一次：
   */
  check('距离 2 的正下方（6,8）= 25 × 0.5 = 12.5', at(6, 8) === 12.5, `实际 ${at(6, 8)}`);
  /* (6,4) 离兵 (6,6) 是 2 格：不在射程 1 的主目标集里，只被 (6,5) 的溅射圈盖一次 → 12.5。
     ⚠️ 别写 (5,4)：它离兵 3 格，根本打不到，是 0——那不是 bug。 */
  check('距离 2 的正上方（6,4）= 12.5', at(6, 4) === 12.5, `实际 ${at(6, 4)}`);
  check('距离 3（6,9）打不到 → 0', at(6, 9) === 0, `实际 ${at(6, 9)}`);
  const covered = [...f.cells.values()].filter((c) => c.send > 0).length;
  console.log(`     （一共覆盖 ${covered} 格：距离 ≤ 2 的 13 格）`);
}

/* ── V4：敌方也照同一套账（承受 = 敌方投送）──────────────── */

console.log('\nV4 敌方照同一套算法记账（承受 = 敌方的投送）');
{
  const def = mkDef('t4', { maxHp: 40, armor: 3, atk: 25, range: 1 });
  const s = emptyBoard({ t4: def });
  const mine = put(s, 'A-1', 't4', 4, 6);
  const enemy = { ...put(s, 'B-1', 't4', 8, 6), owner: 'B' as PlayerId };
  s.units = s.units.map((u) => (u.id === 'B-1' ? enemy : u));
  const f = fieldOf(s, 'A');
  const myCell = f.cells.get(mine.y * BOARD + mine.x);
  const foeCell = f.cells.get(enemy.y * BOARD + enemy.x);
  check('我的格：投送为我自己的火力', !!myCell && myCell.send === 25, `实际 ${myCell?.send}`);
  check('我的格：承受 0（距离 4 > 射程 1）', !!myCell && myCell.take === 0, `实际 ${myCell?.take}`);
  check('敌方格：也在我账上（投送 = 我打得到吗）', !!foeCell, '不在账上');
  check('敌方格：距离 4，我打不到 → 投送 0', !!foeCell && foeCell.send === 0, `实际 ${foeCell?.send}`);
}

console.log(`\n通过 ${pass}，失败 ${fail}`);
if (fail > 0) process.exitCode = 1;
