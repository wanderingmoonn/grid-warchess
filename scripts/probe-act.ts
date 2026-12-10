/**
 * **最小处置层的验收**（V5-2 第 3 步）。
 *
 * ── 它查什么 ──────────────────────────────────────────────────
 *
 * 处置层只做两件事：走、打。这个脚本要证明：
 *
 *   ① **产出的动作全部合法**——用引擎的 `applyAction` 逐步执行，
 *      任何一步被拒就是这个层的 bug（不是"选择不好"，是"提了不合法动作"）。
 *   ② **一个兵不会走两次**，也不会打两次。
 *   ③ 每一条动作都**能说清是哪条线派的、为什么**（日志不空）。
 *
 * ── 为什么"合法"要单独查 ──────────────────────────────────────
 *
 * 一个不合法动作的后果不是"这一步白走"，而是**整手作废**——
 * 引擎会拒，AI 就卡住了。这类错误在"打得好不好"的指标里看不出来。
 *
 * 用法：
 *   node --experimental-strip-types scripts/probe-act.ts
 *   ... --size 16 --seed 500 --turns 10
 */
import { createMatch, DEFAULT_CONFIG } from '../src/core/setup.ts';
import { applyAction, utype } from '../src/core/rules.ts';
import { buildWorld } from '../src/core/v5/world.ts';
import { makeLines } from '../src/core/v5/tasklines.ts';
import { act } from '../src/core/v5/act.ts';
import type { GameState, PlayerId } from '../src/core/types.ts';

const argOf = (name: string, fallback = ''): string => {
  const i = process.argv.indexOf(`--${name}`);
  return i >= 0 && process.argv[i + 1] ? process.argv[i + 1]! : fallback;
};
const SIZE = Number(argOf('size', '16'));
const SEED = Number(argOf('seed', '500'));
const TURNS = Number(argOf('turns', '10'));
const ME = argOf('me', 'A') as PlayerId;

let s: GameState = createMatch({ ...DEFAULT_CONFIG, width: SIZE, height: SIZE } as never, SEED);

let totalActions = 0;
let illegal = 0;
const bad: string[] = [];
const moveCount = new Map<string, number>();
const attackCount = new Map<string, number>();
let linesSeen = 0;
let actionsSeen = 0;

for (let turn = 0; turn < TURNS; turn++) {
  /* 只演我方这一个回合；对手不动（这一版不测对手） */
  if (s.current !== ME) break;

  const world = buildWorld(s, ME);
  const lines = makeLines({ s, world });
  linesSeen += lines.length;

  const { actions, logs } = act({ s, me: ME, lines });
  /*
   * 日志现在**比动作多**是正常的：每个兵都要有交代（含"不动"）。
   * 真正要对得上的是"每个动作都有一条对应日志"。
   */
  const actedLogs = logs.filter((l) => l.what !== 'idle-scored' && l.what !== 'idle-no-line').length;
  if (actedLogs !== actions.length) {
    bad.push(`第 ${s.turn} 手：${actions.length} 个动作但 ${actedLogs} 条"动过"日志（对不上）`);
  }
  /* 每个战斗兵都该有一条交代 */
  const combatN = s.units.filter((u) => u.owner === ME && utype(s, u.type).category === 'combat' && !u.moved).length;
  if (logs.length !== combatN) {
    bad.push(`第 ${s.turn} 手：${combatN} 个待动兵，但只有 ${logs.length} 条交代`);
  }
  actionsSeen += actions.length;

  for (let i = 0; i < actions.length; i++) {
    const a = actions[i]!;
    totalActions++;

    /* 数"同一个兵做了几次同类动作" */
    const key = 'unitId' in a && typeof a.unitId === 'string' ? a.unitId : '?';
    if (a.type === 'MOVE') moveCount.set(key, (moveCount.get(key) ?? 0) + 1);
    if (a.type === 'ATTACK' || a.type === 'SIEGE') attackCount.set(key, (attackCount.get(key) ?? 0) + 1);

    const r = applyAction(s, a);
    if (!r.ok) {
      illegal++;
      if (bad.length < 10) {
        bad.push(`第 ${s.turn} 手 第 ${i + 1} 个动作被拒：${a.type} ${JSON.stringify(a)} → ${r.reason}`);
      }
      continue; /* 状态没变，继续试下一个（看还有多少不合法） */
    }
    s = r.state;
  }

  /* 推进到下一手（简易：结束这一回合） */
  const end = applyAction(s, { type: 'END_TURN' } as never);
  if (!end.ok) break;
  s = end.state;
}

console.log(`\n=== 最小处置层验收（${SIZE}×${SIZE} seed ${SEED}，${TURNS} 手）===`);
console.log(`看过 ${linesSeen} 条线、提出 ${actionsSeen} 个动作`);
console.log(`不合法动作：${illegal} / ${totalActions}`);

const twiceMove = [...moveCount.entries()].filter(([, n]) => n > 1);
const twiceAtk = [...attackCount.entries()].filter(([, n]) => n > 1);
console.log(`"同一个兵走两次"：${twiceMove.length} 个`);
console.log(`"同一个兵打两次"：${twiceAtk.length} 个`);

if (bad.length > 0) {
  console.log('\n问题：');
  for (const b of bad) console.log('  ✗ ' + b);
}
for (const [k, n] of twiceMove.slice(0, 5)) console.log(`  ✗ ${k} 走了 ${n} 次`);
for (const [k, n] of twiceAtk.slice(0, 5)) console.log(`  ✗ ${k} 打了 ${n} 次`);

console.log('');
const ok = illegal === 0 && twiceMove.length === 0 && twiceAtk.length === 0 && actionsSeen > 0;
if (ok) {
  console.log('✅ 动作全部合法、没人走/打两次、每条动作都有日志');
} else if (actionsSeen === 0) {
  console.log('⚠️ 一个动作都没提——检查是不是线清单是空的');
  process.exit(1);
} else {
  console.log('❌ 有不合法动作或重复动作');
  process.exit(1);
}
