/**
 * **实验：血量整体放大之后，环还剩下几个**（2026-12-11，用户 15:57 要求跑）。
 *
 *   node --experimental-strip-types scripts/probe-hp-scale.ts
 *
 * ── 为什么跑这个 ──────────────────────────────────────────────
 *
 * 用户 2026-12-11 15:53 的反例：
 *
 * > "显然只要把文档里面那个环里面的 3 个兵的血量都翻倍，那就不是一回合斩杀
 * >  而是 2 回合斩杀了，但是战果不变。"
 *
 * 这句话否掉了"一回合斩"这种**硬阈值**——时间是尺度，胜负不是。
 * 但它留下一个更要紧的问题：
 *
 * > **那些环，是靠"刚好一刀"的巧合撑出来的，还是真的？**
 *
 * 如果是巧合 → 血量一放大就该散光 → **单兵这一层出不来环，环只能在位置层（S3）**。
 * 如果是真的 → 放大之后环还在 → 那"比回合数"这条路必须换（比值有传递性，和环矛盾）。
 *
 * ── 怎么测 ────────────────────────────────────────────────────
 *
 * 不能改引擎（血量是兵种表里的数，改了要重跑 6480 场，7 秒）。
 * 所以**直接对引擎矩阵做变换不靠谱**——血量变了，对打结果会变，没法从旧表推。
 *
 * 这里**重新打**：把 81 个兵的血量乘 k，用同一个对打探针重跑，
 * 再数环。跑三次：k = 1（对照，应该和旧表一致）、2、4。
 *
 * ── 输出 ──────────────────────────────────────────────────────
 *
 * | k | 严格胜负三点环 | 其中"三方都打得动" | 和 k=1 的环重合多少 |
 */

import { DEFAULT_CONFIG, createMatch } from '../src/core/setup.ts';
import { applyAction, attackableTargets, reachableTiles, utype } from '../src/core/rules.ts';
import type { GameState, PlayerId, UnitTypeDef } from '../src/core/types.ts';
import { STD_UNITS, type StdUnit } from './lib/std-units.ts';

const BOARD = 20;
const MAX_TURNS = 200;
const SEED = 101;

/* ──────────────────────────────────────────────────────────────
 * 1 对 1 打一场（抄 `probe-std-duel.ts` 那套，只改血量）
 * ────────────────────────────────────────────────────────────── */

function toDef(u: StdUnit, hpScale: number): UnitTypeDef {
  return {
    id: u.id,
    name: u.id,
    era: 1,
    category: 'combat',
    domain: 'land',
    maxHp: Math.round(u.hp * hpScale),
    armor: u.armor,
    atk: u.atk,
    burst: u.burst,
    range: 1,
    move: 2,
    vision: 3,
    cost: 1,
  } as unknown as UnitTypeDef;
}

/** 返回 [a 剩几个, b 剩几个]，1v1 只有 0/1 */
function fight(a: StdUnit, b: StdUnit, hpScale: number, mirror = false): [number, number] {
  const custom: Record<string, UnitTypeDef> = { [a.id]: toDef(a, hpScale), [b.id]: toDef(b, hpScale) };
  const mid = Math.floor(BOARD / 2);
  let s: GameState = createMatch(
    { ...DEFAULT_CONFIG, size: BOARD, startEra: 1, mapStyle: 'open', expansionIds: [] },
    SEED,
    custom,
  );
  s = { ...s, units: s.units.filter((u) => s.unitTypes[u.type]?.category === 'building') };
  const aX = mirror ? mid + 1 : mid;
  const bX = mirror ? mid : mid + 1;
  s.units.push({
    id: 'A-0', owner: 'A', type: a.id, x: aX, y: mid, hp: utype(s, a.id).maxHp!,
    moved: false, acted: false,
  } as never);
  s.units.push({
    id: 'B-0', owner: 'B', type: b.id, x: bX, y: mid, hp: utype(s, b.id).maxHp!,
    moved: false, acted: false,
  } as never);
  /* 抹平地形（`open` 不是全平原；地形名是 `plain`，写 `grass` 会变成不可通行） */
  s = {
    ...s,
    tiles: s.tiles.map((t) => (t.cityId ? t : { ...t, terrain: 'plain' as never })),
    current: 'A' as PlayerId,
  };

  const alive = (o: PlayerId): number =>
    s.units.filter((u) => u.owner === o && s.unitTypes[u.type]?.category === 'combat' && u.hp > 0).length;

  let side: PlayerId = 'A';
  for (let turn = 0; turn < MAX_TURNS; turn++) {
    if (alive('A') === 0 || alive('B') === 0) break;
    for (let guard = 0; guard < 400; guard++) {
      const canAct = (o: PlayerId): boolean =>
        s.units.some(
          (u) => u.owner === o && s.unitTypes[u.type]?.category === 'combat' && u.hp > 0 &&
            (!u.acted || (u.attacksLeft ?? 0) > 0),
        );
      if (!canAct('A') && !canAct('B')) break;
      let who: PlayerId = side;
      if (!canAct(who)) who = who === 'A' ? 'B' : 'A';
      if (!canAct(who)) break;
      const other: PlayerId = who === 'A' ? 'B' : 'A';
      const me: (typeof s.units)[number] | undefined = s.units.find(
        (u) => u.owner === who && s.unitTypes[u.type]?.category === 'combat' && u.hp > 0 &&
          (!u.acted || (u.attacksLeft ?? 0) > 0),
      );
      if (!me) {
        side = other;
        continue;
      }
      const tg = attackableTargets(s, me).filter((t) => t.owner !== who && t.hp > 0);
      if (tg.length > 0) {
        const t = [...tg].sort((x, y) => x.hp - y.hp)[0]!;
        const r = applyAction(s, { type: 'ATTACK', unitId: me.id, targetId: t.id });
        if (r.ok) {
          s = r.state;
          const after: (typeof s.units)[number] | undefined = s.units.find((u) => u.id === me.id);
          side = after && !after.acted && (after.attacksLeft ?? 0) > 0 ? who : other;
          continue;
        }
      }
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
          side = who;
          continue;
        }
      }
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
  return [alive('A'), alive('B')];
}

/** 正反各一场取平均，返回 1（行赢）/ -1（列赢）/ 0（平、僵、殉） */
function cell(a: StdUnit, b: StdUnit, hpScale: number): number {
  const f = fight(a, b, hpScale);
  const r = fight(b, a, hpScale);
  const av = (f[0] + r[1]) / 2;
  const bv = (f[1] + r[0]) / 2;
  if (av === bv) return 0;
  return av > bv ? 1 : -1;
}

/* ──────────────────────────────────────────────────────────────
 * 扫环
 * ────────────────────────────────────────────────────────────── */

type Mat = number[][];

function matrix(hpScale: number): Mat {
  const n = STD_UNITS.length;
  const M: Mat = Array.from({ length: n }, () => new Array<number>(n).fill(0));
  for (let i = 0; i < n; i++) {
    for (let j = i + 1; j < n; j++) {
      const c = cell(STD_UNITS[i]!, STD_UNITS[j]!, hpScale);
      M[i]![j] = c;
      M[j]![i] = -c;
    }
  }
  return M;
}

/** 三点环：i→j→k→i，三条边都是严格胜负。返回规格化字符串集合（去重，好跨 k 比） */
function rings(M: Mat, onlyAllHurt: boolean, hpScale: number, wantRaw = false): Set<string> | number {
  const n = STD_UNITS.length;
  const hurt = (a: number, b: number): boolean => {
    const ua = STD_UNITS[a]!;
    const ub = STD_UNITS[b]!;
    return ua.atk - ub.armor > 0 && ub.atk - ua.armor > 0;
  };
  const set = new Set<string>();
  let count = 0;
  for (let i = 0; i < n; i++) {
    for (let j = 0; j < n; j++) {
      if (M[i]![j] !== 1) continue;
      for (let k = 0; k < n; k++) {
        if (M[j]![k] !== 1 || M[k]![i] !== 1) continue;
        if (onlyAllHurt && !(hurt(i, j) && hurt(j, k) && hurt(k, i))) continue;
        count++;
        /* 三个 id 排序后当键 → 同一个环只算一次，跨 k 才能比 */
        const key = [i, j, k].sort((x, y) => x - y).join(',');
        set.add(key);
      }
    }
  }
  void hpScale;
  return wantRaw ? count : set;
}

/* ──────────────────────────────────────────────────────────────
 * 主流程
 * ────────────────────────────────────────────────────────────── */

const SCALES = (process.argv.includes('--scales') ? (process.argv[process.argv.indexOf('--scales') + 1] ?? '1,2,4').split(',').map(Number) : [1, 2, 4]);
const base: Record<number, Mat> = {};
console.log(`血量倍数取值：${SCALES.join(', ')}`);
console.log('血量倍数 | 严格胜负三点环(去重) | 三方都打得动 | 撞回合上限(僵)');
console.log('---------|----------------------|--------------|---------------');

const DUMP = process.argv.includes('--dump');
const aliveSets: Record<number, Set<string>> = {};
for (const k of SCALES) {
  const M = matrix(k);
  base[k] = M;
  const all = rings(M, false, k) as Set<string>;
  const alive = rings(M, true, k) as Set<string>;
  aliveSets[k] = alive;
  if (DUMP) {
    /* 写成 `probe-std-duel` 同款矩阵，给 `probe-s1-check` 读 */
    const lines: string[] = [];
    lines.push([''.padEnd(16), ...STD_UNITS.map((u) => `${u.hp}-${u.armor}-${u.atk}-${u.burst}`.padStart(13))].join(''));
    for (let i = 0; i < STD_UNITS.length; i++) {
      const u = STD_UNITS[i]!;
      lines.push([
        `${u.hp}-${u.armor}-${u.atk}-${u.burst}`.padEnd(16),
        ...STD_UNITS.map((_, j) => (i === j ? '·' : M[i]![j]! === 1 ? '赢' : M[i]![j]! === -1 ? '输' : '平').padStart(13)),
      ].join(''));
    }
    const out = `.tmp/std-matrix-x${k}.txt`;
    (await import('node:fs')).writeFileSync(out, lines.join('\n'), 'utf8');
    console.log(`  （矩阵已写入 ${out}）`);
  }

  /* 平局数：`cell()` 返回 0 的格有多少 —— 其中大部分是"打满上限没死"（僵） */
  let draws = 0;
  for (let i = 0; i < STD_UNITS.length; i++) {
    for (let j = i + 1; j < STD_UNITS.length; j++) if (M[i]![j] === 0) draws++;
  }
  void aliveSets;
  console.log(
    `   ×${k}    |        ${String(all.size).padStart(4)}         |     ${String(alive.size).padStart(3)}      |  ${draws} 格 / 3240`,
  );
}

/* 举一个例子看：文档里那个环在大血量下还成不成立 */
const idx = (id: string): number => STD_UNITS.findIndex((u) => `${u.hp}-${u.armor}-${u.atk}-${u.burst}` === id);
const A = idx('22-3-65-1');
const B = idx('40-13-13-2');
const C = idx('102-3-13-4');
console.log('\n文档里那个环 A(22/3/65/1) → B(40/13/13/2) → C(102/3/13/4) → A：');
for (const k of SCALES) {
  const M = base[k]!;
  const ab = M[A]![B]! === 1;
  const bc = M[B]![C]! === 1;
  const ca = M[C]![A]! === 1;
  console.log(`  ×${k}: A>B ${ab ? '✓' : '✗'}  B>C ${bc ? '✓' : '✗'}  C>A ${ca ? '✓' : '✗'}  ${ab && bc && ca ? '→ 环成立' : '→ 散了'}`);
}
