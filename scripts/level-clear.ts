/**
 * 关卡通关测试台：让某个 AI 从关卡开局打到底，看它能不能赢。
 *
 * ── 为什么需要 ────────────────────────────────────────────────
 *
 * 用户问：「现在的 ai 敌人 v1 和 v3 能打通这些关卡吗？就是从新手关到最后一关，
 * 我想看看他们谁走得远。」
 *
 * 这和 `exam-grade` 不是一回事：那里是"拿一道题、走 N 手、看判据红绿"，
 * 题目有固定的答案区间。这里问的是**这一关到底有没有解**——
 * 一个能赢下全部主线的 AI，至少说明关卡不是靠运气过的。
 *
 * 它也顺便回答另一个问题：关卡里写的 `goals`（斩首 / 守 N 次行动 / 送人到位）
 * 是不是真的能被达成。跑不出来就说明目标写得有问题，或者 AI 看不懂。
 *
 * ── 谁执哪一边 ────────────────────────────────────────────────
 *
 * A 席永远是"闯关的人"（玩家那一侧），B 席是对面的 AI。
 * 两边默认用**同一个 AI 版本**——和 `exam-grade` 那条规矩一样：
 * A 用 v3、B 用空壳，等于打一个不还手的人，赢了也说明不了什么。
 *
 * ── 用法 ──────────────────────────────────────────────────────
 *
 *   node --experimental-strip-types scripts/level-clear.ts --ai v3
 *   node --experimental-strip-types scripts/level-clear.ts --ai v1 --turns 120
 *   node --experimental-strip-types scripts/level-clear.ts --ai v3 --level level:main-ford
 *   node --experimental-strip-types scripts/level-clear.ts --ai v3,v1 --seeds 1,2,3
 *
 * 默认跑**全部主线关卡**（`story: true` 且不是新手教程），每关 1 颗种子。
 * `--level` 只跑某一关；`--seeds` 换种子列表。
 */
import { DEFAULT_CONFIG, createMatch } from '../src/core/setup.ts';
import { applyAction } from '../src/core/rules.ts';
import { aiNextAction as v1Next } from '../src/core/ai.ts';
import { aiNextAction as v3Next } from '../src/core/ai-v3.ts';
import { DEFAULT_BUDGET, aiActionKey } from '../src/core/ai-meta.ts';
import { levelById, validateLevel } from '../src/core/level.ts';
import { CHAPTERS } from '../src/levels/chapters.ts';
import type { Action, GameState, PlayerId } from '../src/core/types.ts';

const argv = process.argv.slice(2);
const argOf = (name: string, dflt = ''): string => {
  const i = argv.indexOf(`--${name}`);
  return i >= 0 && argv[i + 1] ? argv[i + 1]! : dflt;
};

/** 一次对局最多走多少"动作"（不是回合）。超了就判"打不完" */
const MAX_ACTIONS = Number(argOf('turns', '400'));
const SEEDS = argOf('seeds', '1')
  .split(',')
  .map((x) => Number(x.trim()))
  .filter((x) => Number.isFinite(x));

type AiName = 'v1' | 'v3';
const AIS = argOf('ai', 'v3')
  .split(',')
  .map((x) => x.trim())
  .filter((x): x is AiName => x === 'v1' || x === 'v3');

/** 按名字取"下一步做什么" */
function nextOf(name: AiName): (s: GameState, rejected: Set<string>) => Action | null {
  const fn = name === 'v1' ? v1Next : v3Next;
  return (s, rejected) => {
    const a = fn(s, DEFAULT_BUDGET, rejected);
    return (a as Action | null) ?? null;
  };
}

/**
 * 打一局，返回结果。
 *
 * `rejected` 这一套是必须的：AI 偶尔会提出规则不认的动作，
 * 不把被拒的记下来，它会**一直提同一个**，然后这一手就卡死。
 * （`exam-grade` 里也是这么做的。）
 */
function playOne(level: Parameters<typeof createMatch>[0]['level'], ai: AiName, seed: number, aiB: AiName) {
  const nextA = nextOf(ai);
  const nextB = nextOf(aiB);
  let s: GameState = createMatch({ ...DEFAULT_CONFIG, level }, seed);
  let actions = 0;
  for (const side of ['A', 'B']) void side;

  while (!s.winner && actions < MAX_ACTIONS) {
    const me: PlayerId = s.current;
    const next = me === 'A' ? nextA : nextB;
    /* 被拒过的动作要一直记着（同一个回合内）；换手就清空 */
    const rejected = new Set<string>();
    let moved = false;
    for (let guard = 0; guard < 400; guard += 1) {
      const a = next(s, rejected);
      if (!a) break;
      const r = applyAction(s, a);
      if (!r.ok) {
        rejected.add(aiActionKey(a));
        continue;
      }
      s = r.state;
      actions += 1;
      moved = true;
      if (s.winner) break;
      if (actions >= MAX_ACTIONS) break;
    }
    /* 这一手什么都没做成：强制换手，否则会原地打转 */
    if (!moved || s.current === me) {
      const r = applyAction(s, { type: 'END_TURN' } as Action);
      if (!r.ok) break;
      s = r.state;
      actions += 1;
    }
  }
  return { winner: s.winner, turn: s.turn, actions };
}

function main(): void {
  const only = argOf('level');
  /*
   * 关卡列表从**章数据**来，不是 `allLevels()`。
   *
   * 用户要的是"从新手关到最后一关"——那就是路线图上的顺序，
   * 也就是 `CHAPTERS` 里每一章 `nodes` 的顺序。`allLevels()` 是注册表顺序，
   * 里面还混着考题用的示例关、扩展关，跑那些不代表玩家真正会打的关卡。
   *
   * 教程四关的 `story` 是 undefined，用 `story === true` 过滤会把它们全漏掉——
   * 而用户明确说了"从新手关开始"。
   */
  const levels = only
    ? [levelById(only)].filter((l): l is NonNullable<typeof l> => !!l)
    : CHAPTERS.flatMap((c) => c.nodes.filter((n) => n.levelId).map((n) => levelById(n.levelId!)))
        .filter((l): l is NonNullable<typeof l> => !!l);

  console.log(`\n关卡通关测试（每关 ${SEEDS.length} 颗种子，上限 ${MAX_ACTIONS} 个动作）`);
  console.log(`对手：两边都用同一个 AI（A 席 = 闯关方，B 席 = 守方）\n`);

  for (const ai of AIS) {
    console.log(`══ ${ai} ══════════════════════════════════════`);
    let cleared = 0;
    let total = 0;
    for (const raw of levels) {
      const v = validateLevel(raw);
      if (!v.ok) {
        console.log(`  ${raw.id.padEnd(32)} 关卡数据有问题，跳过`);
        continue;
      }
      const results = SEEDS.map((seed) => playOne(v.level, ai, seed, ai));
      const wins = results.filter((r) => r.winner === 'A').length;
      const losses = results.filter((r) => r.winner === 'B').length;
      total += 1;
      if (wins === results.length) cleared += 1;
      const tag = wins === results.length ? '✓ 通关' : wins > 0 ? '△ 部分' : '✗ 没赢';
      const detail = results
        .map((r) => (r.winner === 'A' ? '赢' : r.winner === 'B' ? '输' : '未决') + `(${r.turn}手/${r.actions}步)`)
        .join(' ');
      console.log(`  ${tag.padEnd(7)} ${raw.name.padEnd(12)} ${raw.id.padEnd(30)} ${detail}`);
      if (losses === results.length && results.length > 0) void 0;
    }
    console.log(`\n  ${ai}：${cleared}/${total} 关全胜\n`);
  }
}

main();
