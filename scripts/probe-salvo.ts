/**
 * **一轮齐射打死几个**（阶段 6 B1 第四层，2026-11-29；只读）。
 *
 *   node --experimental-strip-types scripts/probe-salvo.ts [--n 6]
 *
 * 为什么要有它：跨代判断真正的分水岭不是"谁伤害高"，而是**一轮能不能清掉对面一个兵**。
 * 例：重机枪组 56 点打在装甲车 54 血上 → 一轮死一个；装甲车 30 点打在 37 血上 → 一轮打不死。
 * 结果是人按 1:1 掉、但对方永远多一发，差距被**人数平方**放大。
 *
 * 探针只回答一个问题：**A 方一轮全部开火之后，B 方少了几个**（B 不还手）。
 * 这跟在引擎里打真仗的区别：**关掉反击、关掉走位**，只量"一轮的杀伤力"。
 *
 * 口径（写死）：
 *   · 双方各 n 个、贴在一起（曼哈顿距离 1 格），谁也不动；
 *   · A 方每个人各打一次 B 方**血最多的那个**（集火，引擎的常规打法）；
 *   · 每次用引擎自己的 `applyAction(ATTACK)` 结算，不自己算伤害——
 *     护甲、破甲、连发、溅射、反击都在引擎里，别在探针里重写一遍。
 *   · 打完马上 `END_TURN` 之前把 `counter` 关掉？——**做不到**，
 *     引擎的反击写在 `doAttack` 里。所以这里**接受反击**，但要单独报"反击造成的损失"，
 *     这样"净杀伤"和"被反击的代价"两个数都能读。
 */
import { DEFAULT_CONFIG, createMatch } from '../src/core/setup.ts';
import { applyAction, utype } from '../src/core/rules.ts';
import { combatOfEra } from './lib/duel.ts';
import type { GameState, PlayerId, Unit } from '../src/core/types.ts';

const argOf = (name: string, dflt: string): string => {
  const i = process.argv.indexOf(`--${name}`);
  return i >= 0 && process.argv[i + 1] ? (process.argv[i + 1] as string) : dflt;
};
const N = Number(argOf('n', '6'));

/** 摆一局：A 方 typeA × n 对 B 方 typeB × n，面对面贴住 */
function setUp(typeA: string, typeB: string, n: number): GameState {
  let s: GameState = createMatch({ ...DEFAULT_CONFIG, size: 14, startEra: 1, mapStyle: 'open' }, 7);
  s = { ...s, units: s.units.filter((u) => s.unitTypes[u.type]?.category === 'building') };
  for (const [owner, type] of [['A', typeA], ['B', typeB]] as Array<[PlayerId, string]>) {
    for (let i = 0; i < n; i++) {
      s.units.push({
        id: `${owner}-${i}`,
        owner,
        type,
        x: owner === 'A' ? 4 : 6,
        y: 3 + i,
        hp: utype(s, type).maxHp!,
        moved: false,
        acted: false,
      } as never);
    }
  }
  return { ...s, current: 'A' as PlayerId };
}

const alive = (s: GameState, o: PlayerId): Unit[] =>
  s.units.filter((u) => u.owner === o && s.unitTypes[u.type]?.category === 'combat');

/** A 方每个还没动过的人各打一次（打 B 方血最多的），返回 A 打完后 B 少了几个人 */
function oneSalvo(typeA: string, typeB: string, n: number): {
  /** A 打完 B 掉的人数 */
  killed: number;
  /** 这一轮 A 自己因为反击掉了多少人 */
  counterKilled: number;
  /** A 自己掉的血（总量，含没死的） */
  counterHp: number;
} {
  let s = setUp(typeA, typeB, n);
  const foeBefore = alive(s, 'B').length;
  const mineHpBefore = alive(s, 'A').reduce((a: number, u) => a + u.hp, 0);
  for (let step = 0; step < n * 2; step++) {
    const me = alive(s, 'A').find((u) => !u.acted);
    if (!me) break;
    const foes = alive(s, 'B');
    if (foes.length === 0) break;
    const target = [...foes].sort((a, b) => b.hp - a.hp)[0]!;
    const r = applyAction(s, { type: 'ATTACK', unitId: me.id, targetId: target.id });
    if (r.ok) s = r.state;
    else {
      /* 打不着（射程不够 / 已死）：标记已动，免得死循环 */
      const idx = s.units.findIndex((x) => x.id === me.id);
      if (idx >= 0) s.units[idx] = { ...s.units[idx]!, acted: true, moved: true } as never;
    }
  }
  const foeAfter = alive(s, 'B').length;
  const mineAfter = alive(s, 'A').length;
  const mineHpAfter = alive(s, 'A').reduce((a: number, u) => a + u.hp, 0);
  return {
    killed: foeBefore - foeAfter,
    counterKilled: n - mineAfter,
    counterHp: mineHpBefore - mineHpAfter,
  };
}

const s0: GameState = createMatch({ ...DEFAULT_CONFIG, size: 14, startEra: 1 }, 7);
const name = (t: string): string => s0.unitTypes[t]?.name ?? t;

console.log(`# 一轮齐射打死几个（每边 ${N} 个，贴脸、面对面，A 先手打一轮）\n`);
console.log(`## 同代：每代的兵互打一轮\n`);
for (const era of [1, 2, 3, 4, 5]) {
  const ids = combatOfEra(s0, era).sort();
  if (ids.length < 2) continue;
  console.log(`| A（打的人） | ${ids.map((b) => name(b)).join(' | ')} |`);
  console.log(`|---|${ids.map(() => '---').join('|')}|`);
  for (const a of ids) {
    const cells = ids.map((b) => (a === b ? '同' : String(oneSalvo(a, b, N).killed)));
    console.log(`| ${name(a)} | ${cells.join(' | ')} |`);
  }
  console.log('');
}

console.log(`## 跨代：4 代打 5 代（重点）\n`);
{
  const lo = combatOfEra(s0, 4).sort();
  const hi = combatOfEra(s0, 5).sort();
  console.log(`| A（4 代） | ${hi.map((b) => name(b)).join(' | ')} |`);
  console.log(`|---|${hi.map(() => '---').join('|')}|`);
  for (const a of lo) {
    const cells = hi.map((b) => String(oneSalvo(a, b, N).killed));
    console.log(`| ${name(a)} | ${cells.join(' | ')} |`);
  }
  console.log('');
  console.log(`| A（5 代） | ${lo.map((b) => name(b)).join(' | ')} |`);
  console.log(`|---|${lo.map(() => '---').join('|')}|`);
  for (const a of hi) {
    const cells = lo.map((b) => String(oneSalvo(a, b, N).killed));
    console.log(`| ${name(a)} | ${cells.join(' | ')} |`);
  }
  console.log('');
}
