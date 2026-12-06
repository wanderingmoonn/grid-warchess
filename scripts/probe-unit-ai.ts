/**
 * 单兵 AI 探针（阶段 1：骨架）。
 *
 * ── 它在守什么 ──────────────────────────────────────────────────────
 *
 * 这一层能合进主线的唯一前提是：**默认值不改变任何现有对局**。
 * 所以第一段是"零变化"：同一批种子跑几遍，动作序列必须一模一样。
 *
 * 但它不是"什么都没做也能过"的空测试——中间那两遍会**真的把 profile 挂上去**：
 *   · 自主分 0 → handler 一次都不该被调用；
 *   · 自主分 1 但 handler 返回空 → handler 被调用，但动作序列仍必须相同。
 * 后者才是真正有信息量的那一遍：它证明"接进去了、而且没副作用"。
 *
 * 最后一段是纯函数校验：白名单、unitId 一致、未注册 profile 静默降级。
 *
 * ── 用法 ────────────────────────────────────────────────────────────
 *
 *   npm run probe:unit-ai
 *   npm run probe:unit-ai -- --turns 60 --seed 700000
 *
 * 只读：不改规则、不写存档。
 */

import { DEFAULT_BUDGET, aiNextAction, aiStallGuard, aiProgressFingerprint } from '../src/core/ai.ts';
import { applyAction } from '../src/core/rules.ts';
import { createMatch, DEFAULT_CONFIG } from '../src/core/setup.ts';
import { registerUnitAiProfile, resetUnitAiWarnings, allUnitAiProfiles, unitAiOf, unitAiProfileOf, unitAiActionProblem, unitAiClaimsOf } from '../src/core/unit-ai.ts';
import { nextClaimedAction } from '../src/core/unit-ai-turn.ts';
import { abilityApi } from '../src/core/rules.ts';
import type { UnitAiResult } from '../src/core/expansions.ts';
import type { Action, GameState, Unit } from '../src/core/types.ts';

const argOf = (name: string, dflt: string): string => {
  const i = process.argv.indexOf(`--${name}`);
  return i >= 0 && process.argv[i + 1] ? process.argv[i + 1]! : dflt;
};

const TURNS = Math.max(5, Number(argOf('turns', '40')));
const BASE_SEED = Number(argOf('seed', '700000'));
const GAMES = Math.max(1, Number(argOf('games', '2')));
/** 拿哪个兵种挂 profile。选最普通的那个，它每局都在场 */
const SUBJECT = argOf('unit', 'militia');

interface Arm {
  name: string;
  /** 挂上去的自主分；null = 不挂（基线） */
  autonomy: number | null;
  profile: string;
}

const ARMS: Arm[] = [
  { name: '基线（不挂 profile）', autonomy: null, profile: '' },
  { name: '自主分 0（挂了但不算）', autonomy: 0, profile: 'probe-zero' },
  { name: '自主分 1、handler 返回空', autonomy: 1, profile: 'probe-empty' },
  { name: '自主分 1、profile 未注册', autonomy: 1, profile: 'probe-missing' },
  { name: '自主分 1、提了非法动作', autonomy: 1, profile: 'probe-bad' },
];

/** handler 被调了几次——用来证明"接了没接" */
let handlerCalls = 0;

function registerProbeProfiles(): void {
  registerUnitAiProfile({
    id: 'probe-zero',
    handler: () => {
      handlerCalls += 1;
      return {};
    },
  });
  registerUnitAiProfile({
    id: 'probe-empty',
    handler: () => {
      handlerCalls += 1;
      return {};
    },
  });
  /*
   * 故意提一个"席位级"的动作（结束回合）。核心必须把它丢掉并告警，
   * 否则单兵 AI 就变成了一条绕过整套规划的旁路。
   */
  registerUnitAiProfile({
    id: 'probe-bad',
    handler: () => {
      handlerCalls += 1;
      return { must: { action: { type: 'END_TURN' } as Action, reason: '探针：这是非法的' } };
    },
  });
}

/** djb2：只要稳定，不需要防碰撞 */
function hashOf(items: string[]): string {
  let h = 5381;
  for (const s of items) {
    for (let i = 0; i < s.length; i += 1) h = ((h * 33) ^ s.charCodeAt(i)) >>> 0;
    h = (h * 33) >>> 0;
  }
  return h.toString(16);
}

interface Run {
  actions: string[];
  hash: string;
  calls: number;
  winner: string | null;
  turns: number;
}

/** 跑一局，返回动作序列的指纹 */
function playOne(seed: number, arm: Arm): Run {
  let s: GameState = createMatch(
    { ...DEFAULT_CONFIG, size: 16, startEra: 2, aiLevel: 'advanced', aiAlly: true, aiOpponent: true },
    seed,
  );
  if (arm.autonomy !== null) {
    // 只改这一局的兵种表（它是每局一份的快照），不碰全局
    for (const def of Object.values(s.unitTypes)) {
      if (def.id === SUBJECT) {
        def.aiAutonomy = arm.autonomy;
        def.aiProfile = arm.profile;
      }
    }
  }
  handlerCalls = 0;
  const actions: string[] = [];

  while (!s.winner && s.turn <= TURNS) {
    const budget = { ...DEFAULT_BUDGET };
    const rejected = new Set<string>();
    const guard = aiStallGuard();
    const cap = 8 + 6 * s.units.filter((u) => u.owner === s.current).length + 6 * s.cities.filter((c) => c.owner === s.current).length;
    let rejects = 0;
    for (let steps = 0; steps < cap; steps += 1) {
      const action = aiNextAction(s, budget, rejected);
      if (!action) break;
      const r = applyAction(s, action);
      if (!r.ok) {
        rejected.add(JSON.stringify(action));
        rejects += 1;
        if (rejects > 12) break;
        continue;
      }
      rejects = 0;
      rejected.clear();
      actions.push(JSON.stringify(action));
      s = r.state;
      if (action.type === 'RECRUIT') budget.recruited += 1;
      if (action.type === 'UPGRADE') budget.upgraded += 1;
      if (s.winner) break;
      if (guard.note(JSON.stringify(action), aiProgressFingerprint(s))) break;
    }
    if (s.winner) break;
    const end = applyAction(s, { type: 'END_TURN' });
    if (!end.ok) break;
    s = end.state;
  }
  return { actions, hash: hashOf(actions), calls: handlerCalls, winner: s.winner ?? null, turns: s.turn };
}

let failed = 0;
function check(name: string, ok: boolean, detail = ''): void {
  if (ok) {
    console.log(`  ✓ ${name}`);
  } else {
    failed += 1;
    console.log(`  ✗ ${name}${detail ? ` —— ${detail}` : ''}`);
  }
}

/* ══════════════════════════════════════════════════════════════════
 * 第 0 段：注册探针用的 profile
 * ══════════════════════════════════════════════════════════════════ */
console.log('单兵 AI 探针（阶段 1 骨架）\n');
console.log('[0] 注册探针 profile');
registerProbeProfiles();
check('probe-zero 已注册', unitAiProfileOf('probe-zero') !== null);
check('probe-empty 已注册', unitAiProfileOf('probe-empty') !== null);
let dup = false;
try {
  registerUnitAiProfile({ id: 'probe-zero', handler: () => ({}) });
} catch {
  dup = true;
}
check('重复注册同一个 id 会抛错（不能后来者覆盖）', dup);

/* ══════════════════════════════════════════════════════════════════
 * 第 1 段：零变化
 * ══════════════════════════════════════════════════════════════════ */
console.log('\n[1] 零变化：默认值必须不改变任何动作');
resetUnitAiWarnings();
const runs = new Map<string, Run[]>();
for (const arm of ARMS) {
  const list: Run[] = [];
  for (let i = 0; i < GAMES; i += 1) list.push(playOne(BASE_SEED + i, arm));
  runs.set(arm.name, list);
}
const base = runs.get(ARMS[0]!.name)!;
for (const arm of ARMS.slice(1)) {
  const list = runs.get(arm.name)!;
  for (let i = 0; i < GAMES; i += 1) {
    const a = base[i]!;
    const b = list[i]!;
    check(
      `${arm.name} → 种子 ${BASE_SEED + i} 动作序列一致`,
      a.hash === b.hash,
      `基线 ${a.hash}（${a.actions.length} 步） vs ${b.hash}（${b.actions.length} 步）`,
    );
  }
}
const zeroRun = runs.get(ARMS[1]!.name)!;
check(
  '自主分 0 时 handler 一次都没被调用',
  zeroRun.every((r) => r.calls === 0),
  zeroRun.map((r) => r.calls).join(','),
);
const oneRun = runs.get(ARMS[2]!.name)!;
check(
  '自主分 1 时 handler 确实被调用（证明这条路是通的，不是死代码）',
  oneRun.every((r) => r.calls > 0),
  oneRun.map((r) => r.calls).join(','),
);

/* ══════════════════════════════════════════════════════════════════
 * 第 1.5 段：`claim` 字段的契约（阶段 1：只加字段，不管语义）
 *
 * 这一步**故意只验类型和"没写就等于没这回事"**。真正的接管语义
 * （总指挥闭嘴、白名单、只接管自己）在第 2 段实现，断言也在那时加。
 *
 * 为什么现在就要验：`claim` 是一个"能改变一切的开关"。如果它默认为真、
 * 或者某个 profile 少写一个字段就被当成接管，那全库的对局会一夜之间变样。
 * 这里先把"默认值是 undefined"钉死。
 * ══════════════════════════════════════════════════════════════════ */
console.log('\n[1.5] claim 字段契约（阶段 1）');
{
  const uid0 = 'unit-claim';
  /*
   * 所有已注册的 profile 现在都不该写 claim —— 这是"零变化"的前提。
   *
   * 不能空跑 handler（它们要 def / foes / allies 一整套上下文，缺了就抛）。
   * 用"真实小局面"喂一遍：跑得通的看它的回答，跑不动的（依赖特定局面）跳过
   * ——真要偷写 claim，也会在第 2 段的接管断言里现形。
   */
  const probeState = createMatch(
    { ...DEFAULT_CONFIG, aiAlly: true, expansionIds: ['cultivation', 'dark-turmoil'] },
    BASE_SEED,
  );
  const probeUnit = probeState.units.find((u) => u.owner === 'A')!;
  const claimedIds: string[] = [];
  let ranCount = 0;
  for (const p of allUnitAiProfiles()) {
    const def = Object.values(probeState.unitTypes).find((d) => d.aiProfile === p.id);
    if (!def) continue;
    try {
      const r = p.handler({
        state: probeState,
        visible: new Set<number>(),
        unit: probeUnit,
        def,
        api: {} as never,
        candidates: [],
        rejected: new Set(),
        foes: [],
        allies: [],
      });
      ranCount += 1;
      if (r.claim !== undefined) claimedIds.push(p.id);
    } catch {
      /* 依赖具体局面才能跑——第 2 段的接管断言会兜底 */
    }
  }
  console.log(`  · 试跑了 ${ranCount} 个 profile（其余依赖具体局面，跳过）`);
  /*
   * 这条原来守的是"没有任何 profile 写 claim"——那是阶段 1 还没接线时的状态。
   * 现在黑暗动乱的仙帝已经用上了（`emperor-cycle`），所以改成**白名单**：
   * 只允许已知的那几家写 claim，多冒出谁都要看一眼是不是偷偷接管了。
   */
  const ALLOWED_CLAIMERS = new Set([
    'emperor-cycle',
    /* 骨系（2026-12-01） */
    'bone-seek-flesh',
    'corpse-toward-shade',
    'unnamed-toward-emperor',
    /* 影系 */
    'shadow-beast-edge',
    'shade-spread',
    'shadow-lord-kite',
    /* 血系 */
    'blood-pool-seek',
    'flesh-away-core',
    'blood-core-deep',
    /* 虫 / 诡异（2026-12-01） */
    'locust-swarm',
    'cocoon-nearest',
    'unnamable-stalk',
    /* 红尘仙（2026-12-01） */
    'mortal-immortal-harvest',
    /* 仆系三条（2026-12-01 从 servant-hang-back 拆出来） */
    'puppet-craft-keeper',
    'soul-hooker-lurk',
    'blood-medic-tend',
    /* 傀儡系三条（2026-12-01 从 servant-advance 拆出来） */
    'bronze-guard-hold',
    'shadow-guard-raid',
    'horn-guard-bombard',
  ]);
  const unexpected = claimedIds.filter((id) => !ALLOWED_CLAIMERS.has(id));
  check(
    '只有已知的 profile 写 claim（多出来的要逐个确认）',
    unexpected.length === 0,
    `意外写了 claim 的：${unexpected.join(',') || '无'}；已知：${claimedIds.join(',') || '无'}`,
  );

  /* 三个出口的默认值：一个都不写时全是 undefined */
  const empty: UnitAiResult = {};
  check('空回答里 add / must / claim 都是 undefined',
    empty.add === undefined && empty.must === undefined && empty.claim === undefined);

  /* 空数组 ≠ 没写。这是最容易写错的一处：一个是"接管了但不动"，
     一个是"不干预"。类型上必须能区分 */
  const idle: UnitAiResult = { claim: { actions: [], reason: '待在原地' } };
  check('claim 给空数组 = 接管了自己但这一回合原地不动（和 undefined 不是一回事）',
    idle.claim !== undefined && idle.claim.actions.length === 0);

  /* claim 的动作一样要过白名单——不然"接管"就成了绕过席位级限制的后门 */
  const claimMove: Action = { type: 'MOVE', unitId: uid0, x: 1, y: 1 };
  const claimRecruit = { type: 'RECRUIT', unitType: 'militia' } as Action;
  const claimEnd = { type: 'END_TURN' } as Action;
  check('claim 里放走位：合法', unitAiActionProblem(claimMove, uid0) === null);
  check('claim 里放招募：不许（接管不等于能花整家的钱）',
    unitAiActionProblem(claimRecruit, uid0) !== null);
  check('claim 里放结束回合：不许',
    unitAiActionProblem(claimEnd, uid0) !== null);
  check('claim 里替别的兵做主：不许',
    unitAiActionProblem({ type: 'MOVE', unitId: 'other', x: 1, y: 1 }, uid0) !== null);
}

/* ══════════════════════════════════════════════════════════════════
 * 第 2 段：未注册的 profile 静默降级
 * ══════════════════════════════════════════════════════════════════ */
console.log('\n[2] 兵种写了名字、包里没注册');
{
  const s = createMatch({ ...DEFAULT_CONFIG, aiAlly: true }, BASE_SEED);
  const def = Object.values(s.unitTypes).find((d) => d.id === SUBJECT)!;
  def.aiAutonomy = 1;
  def.aiProfile = 'nobody-registered-this';
  const u = { id: 'x', type: def.id, owner: 'A', x: 0, y: 0, hp: 1, kills: 0, moved: false, acted: false } as Unit;
  check('查不到 profile 时按"没有自主行为"处理（返回 null，不抛错）', unitAiOf(s, u) === null);
}

/* ══════════════════════════════════════════════════════════════════
 * 第 3 段：白名单与 unitId
 * ══════════════════════════════════════════════════════════════════ */
console.log('\n[3] 单兵动作白名单');
const uid = 'unit-1';
const move: Action = { type: 'MOVE', unitId: uid, x: 1, y: 1 };
check('走一步可以用', unitAiActionProblem(move, uid) === null);
check(
  '结束回合不许用（那是席位级）',
  unitAiActionProblem({ type: 'END_TURN' } as Action, uid) !== null,
);
check(
  '招募不许用（会绕过整套招募规划）',
  unitAiActionProblem({ type: 'RECRUIT', unitType: 'militia' } as Action, uid) !== null,
);
check(
  '替别的兵做决定会被拦下',
  unitAiActionProblem({ type: 'MOVE', unitId: 'unit-2', x: 1, y: 1 }, uid) !== null,
);
check(
  '施法可以提（冷却/沉默由规则层管）',
  unitAiActionProblem({ type: 'HERO_SKILL', unitId: uid, skillId: 's1' } as Action, uid) === null,
);

/* ══════════════════════════════════════════════════════════════════
 * 第 4 段：清单。现在有几个兵种开了自主？（阶段 1 的答案必须是 0）
 * ══════════════════════════════════════════════════════════════════ */
console.log('\n[4] 兵种清单');
{
  const s = createMatch({ ...DEFAULT_CONFIG, aiAlly: true }, BASE_SEED);
  const defs = Object.values(s.unitTypes);
  const before = defs.filter((d) => !!d.aiProfile).length;
  console.log(`  · 本局兵种 ${defs.length} 个，改动前写了 aiProfile 的 ${before} 个`);
  check('当前没有任何兵种开自主（阶段 1 的答案必须是 0）', before === 0, `有 ${before} 个`);
  // 注入一个悬空的，验证"检测本身"是有效的——否则上一条只是"No news is good news"
  const probe = defs.find((d) => d.id === SUBJECT)!;
  probe.aiProfile = 'not-registered';
  const dangling = Object.values(s.unitTypes).filter(
    (d) => !!d.aiProfile && unitAiProfileOf(d.aiProfile!) === null,
  );
  check('悬空的 aiProfile 能被查出来（检测本身有效）', dangling.length === 1, `查出 ${dangling.length} 个`);
}

/* ══════════════════════════════════════════════════════════════════
 * 第 5 段：三道门（阶段 2 的核心）
 *
 * 这一段的场地是**手工搭的一个小局面**，不是真对局：
 * 一个自己的兵、一个贴身的敌人、一片平地、没有城。
 * 目的是把"must 会不会被普攻抢走 / 被拒后会不会反复提 / 会不会被随机吃掉"
 * 这三件事分别单独试一次——真对局里它们会缠在一起，分不清是谁的问题。
 * ══════════════════════════════════════════════════════════════════ */
console.log('\n[5] 三道门（手工小局面）');

/** 这一段要喂给 profile 的"剧本"。handler 是纯函数，只能读它 */
let scriptMust: Action | null = null;
let scriptAdds: Array<{ action: Action; score: number }> = [];
/** `claim` 的剧本。null = 不接管；数组（可能是空的）= 接管 */
let scriptClaim: Action[] | null = null;
let scriptCalls = 0;

registerUnitAiProfile({
  id: 'probe-stage2',
  handler: () => {
    scriptCalls += 1;
    return {
      ...(scriptAdds.length > 0 ? { add: scriptAdds } : {}),
      ...(scriptMust ? { must: { action: scriptMust } } : {}),
      ...(scriptClaim !== null ? { claim: { actions: scriptClaim, reason: '探针：接管' } } : {}),
    };
  },
});

interface Arena {
  s: GameState;
  boss: Unit;
  foe: Unit;
}

/** 12×12 全平地、无城、轮到 B。B 方那个兵就是探针 boss */
function arena(seed = 4242, autonomy = 1): Arena {
  const s = createMatch({ ...DEFAULT_CONFIG, size: 12, startEra: 3, aiLevel: 'tactic' }, seed);
  s.fog = false;
  s.units = [];
  s.cities = [];
  s.marks = [];
  s.current = 'B';
  s.turn = 7;
  s.players.A.gold = 0;
  s.players.B.gold = 0;
  for (let y = 0; y < s.h; y += 1) {
    for (let x = 0; x < s.w; x += 1) s.tiles[y * s.w + x] = { terrain: 'plain', cityId: null };
  }
  const base = s.unitTypes['militia']!;
  s.unitTypes['probe-boss'] = {
    ...base,
    id: 'probe-boss',
    name: '探针 boss',
    move: 3,
    range: 1,
    atk: 24,
    armor: 4,
    maxHp: 200,
    vision: 6,
    aiAutonomy: autonomy,
    aiProfile: 'probe-stage2',
  };
  const mk = (type: string, owner: 'A' | 'B', x: number, y: number): Unit => {
    const u: Unit = {
      id: `${type}-${s.units.length}`,
      type,
      owner,
      x,
      y,
      hp: s.unitTypes[type]!.maxHp,
      kills: 0,
      moved: false,
      acted: false,
    };
    s.units.push(u);
    return u;
  };
  const boss = mk('probe-boss', 'B', 5, 5);
  const foe = mk('militia', 'A', 6, 5); // 贴身，保证"普攻"这条候选真的存在
  return { s, boss, foe };
}

const keyOf = (a: Action): string => JSON.stringify(a);

/**
 * 第一道门：**must 会不会被一次普攻抢走**。
 *
 * 贴身的敌人随时可以打，那一手的分是实打实的战果；must 只是"往下面走两格"，
 * 本身没有任何收益。如果 must 输了，说明 1000 这个量级不够，或者它被别的
 * 机制（推演削分 / 随机带宽）吃掉了。
 */
{
  const { s, boss } = arena();
  scriptMust = { type: 'MOVE', unitId: boss.id, x: 5, y: 7 };
  scriptAdds = [];
  const picked = aiNextAction(s, { ...DEFAULT_BUDGET }, new Set());
  check(
    'must 压得住贴脸普攻（不会被"这一刀更划算"抢走）',
    picked !== null && keyOf(picked) === keyOf(scriptMust),
    picked ? keyOf(picked) : 'null',
  );
}

/**
 * 第二道门：**非法动作会不会白耗一步**。
 *
 * 原本以为要测"被规则拒了会不会反复提"，搭出来发现引擎比这更严：
 * 候选在**进入挑选之前**就被筛掉了（`applyAction(view, …)` 不通过的直接跳过），
 * 所以一个走不到的目的地根本不会变成动作，也就没有"白耗一步"这回事。
 *
 * 这条值得测，因为它是个**好消息但要钉住**的性质：如果哪天有人把这一步优化掉
 * （"反正调用方会拒"），扩展写错坐标就会变成每回合空转。
 *
 * 另外补一条契约：已经进了 `rejected` 的动作，扩展再提也必须被丢掉。
 */
{
  const { s, boss } = arena();
  scriptMust = { type: 'MOVE', unitId: boss.id, x: 5, y: 11 };
  scriptAdds = [];
  const first = aiNextAction(s, { ...DEFAULT_BUDGET }, new Set());
  check(
    '走不到的动作不会被提出来（候选阶段就筛掉了，不白耗一步）',
    first !== null && keyOf(first) !== keyOf(scriptMust),
    first ? keyOf(first) : 'null',
  );
  check('它转而去做别的（贴脸普攻），不是干脆不动', first?.type === 'ATTACK', first ? keyOf(first) : 'null');

  // 契约：rejected 里的动作，扩展提了也不会进候选表
  const again = arena();
  scriptMust = { type: 'MOVE', unitId: again.boss.id, x: 5, y: 7 };
  const rejected = new Set([keyOf(scriptMust)]);
  const picked = aiNextAction(again.s, { ...DEFAULT_BUDGET }, rejected);
  check(
    '已进 rejected 的动作不会再被提（我们的候选也认这张表）',
    picked === null || keyOf(picked) !== keyOf(scriptMust),
    picked ? keyOf(picked) : 'null',
  );
}

/**
 * 第三道门：**会不会被"分差 1.5% 内随机挑"吃掉**。
 *
 * 随机值来自 (种子, 回合, 已走步数)。换 8 个种子各挑一次，
 * 如果 must 有两次以上没选中，就说明它的分不够高——那种"时灵时不灵"
 * 在实机里会被当成"AI 抽风"，很难查。
 */
{
  const outcomes: string[] = [];
  for (let i = 0; i < 8; i += 1) {
    const { s, boss } = arena(4242 + i * 137);
    scriptMust = { type: 'MOVE', unitId: boss.id, x: 5, y: 7 };
    scriptAdds = [];
    const picked = aiNextAction(s, { ...DEFAULT_BUDGET }, new Set());
    outcomes.push(picked && keyOf(picked) === keyOf(scriptMust) ? 'ok' : 'lost');
  }
  const lost = outcomes.filter((x) => x === 'lost').length;
  check('换 8 个种子，must 每次都选中（不被随机吃掉）', lost === 0, `${lost} 次没选中`);
}

/**
 * 第四道（顺带验的）：**自主分是真在打折**。
 *
 * 同一个 `add`（分 200）：自主分 1 时压得过普攻，自主分 0.01 时只剩 2 分，
 * 就该输给普攻。这条不测"能不能用"，测的是"权重到底有没有生效"——
 * 没有它，自主分就只是个摆设字段。
 */
{
  const hi = arena();
  scriptMust = null;
  scriptAdds = [{ action: { type: 'MOVE', unitId: hi.boss.id, x: 5, y: 7 }, score: 200 }];
  const pickedHi = aiNextAction(hi.s, { ...DEFAULT_BUDGET }, new Set());
  check(
    '自主分 1：add 分 200 压得过普攻',
    pickedHi !== null && pickedHi.type === 'MOVE',
    pickedHi ? keyOf(pickedHi) : 'null',
  );

  const lo = arena(4242, 0.01);
  scriptMust = null;
  scriptAdds = [{ action: { type: 'MOVE', unitId: lo.boss.id, x: 5, y: 7 }, score: 200 }];
  const pickedLo = aiNextAction(lo.s, { ...DEFAULT_BUDGET }, new Set());
  check(
    '自主分 0.01：同一个 add 只剩 2 分，就该输给普攻（权重真在起作用）',
    pickedLo === null || pickedLo.type !== 'MOVE' || keyOf(pickedLo) !== keyOf(scriptAdds[0]!.action),
    pickedLo ? keyOf(pickedLo) : 'null',
  );
}

console.log(`  · 这一段 handler 被调用 ${scriptCalls} 次`);

/*
 * 顺带量一个数：**这个场地里"贴脸普攻"到底值多少分**。
 *
 * 为什么要量：DESIGN 第 5 节那张换算表是拍的（走一步 3~6、打一下 10~40……），
 * 以后写 boss 招式的人要靠它给分。二分找出"add 的分数高到多少才抢得过普攻"，
 * 就等于量出了那一刀的分。
 *
 * 只打印不断言：这是个**诊断值**，场地一变它就变（换兵种、换甲、换地形都影响），
 * 钉死它会变成一条"改数值就红"的测试。
 */
{
  let lo = 2;
  let hi = 200;
  while (lo < hi) {
    // 必须向下取整：`Math.round` 在 lo=2/hi=3 时会给出 mid=3，
    // 而"赢了"的分支是 hi=mid，减不下去就死循环（真踩过一次，进程被系统杀掉）
    const mid = Math.floor((lo + hi) / 2);
    const a = arena();
    scriptMust = null;
    scriptAdds = [{ action: { type: 'MOVE', unitId: a.boss.id, x: 5, y: 7 }, score: mid }];
    const picked = aiNextAction(a.s, { ...DEFAULT_BUDGET }, new Set());
    const won = picked !== null && keyOf(picked) === keyOf(scriptAdds[0]!.action);
    if (won) hi = mid;
    else lo = mid + 1;
  }
  console.log(
    `  · 参考值：这个场地（24 攻 / 射程 1 打 100 血 2 甲）里，贴脸普攻约值 ${hi} 分` +
      `——扩展给"替代普攻"的招式定分时可以拿它当 1 倍基准。`,
  );
}
scriptMust = null;
scriptAdds = [];

/* ══════════════════════════════════════════════════════════════════
 * 第 6 段：接管（`claim`）
 *
 * 这一段的判据全是**能数的**："选中的是不是这一条""总指挥的候选还在不在"，
 * 不打分、不估计。
 *
 * 第 5 段证明了 `must` 能压住普攻；这一段要证明的是**更强的一档**：
 * 接管了之后，总指挥的候选根本不存在了——不是"分不够"，是"没上场"。
 * ══════════════════════════════════════════════════════════════════ */
console.log('\n[6] 接管（claim）');

/* 6.1 接管后走位生效：给一个"往下走两格"，贴身普攻在旁边 */
{
  const { s, boss } = arena();
  scriptClaim = [{ type: 'MOVE', unitId: boss.id, x: 5, y: 7 }];
  const picked = aiNextAction(s, { ...DEFAULT_BUDGET }, new Set());
  check(
    '接管后，它自己排的动作被执行（不是总指挥的普攻）',
    picked !== null && keyOf(picked) === keyOf({ type: 'MOVE', unitId: boss.id, x: 5, y: 7 }),
    picked ? keyOf(picked) : 'null',
  );
}

/* 6.2 接管优先于 must：两个都给，接管赢 */
{
  const { s, boss } = arena();
  scriptMust = { type: 'MOVE', unitId: boss.id, x: 5, y: 3 };
  scriptClaim = [{ type: 'MOVE', unitId: boss.id, x: 5, y: 7 }];
  const picked = aiNextAction(s, { ...DEFAULT_BUDGET }, new Set());
  check(
    'claim 压得住 must（整回合归我 > 这一手必须做）',
    picked !== null && keyOf(picked) === keyOf({ type: 'MOVE', unitId: boss.id, x: 5, y: 7 }),
    picked ? keyOf(picked) : 'null',
  );
  scriptMust = null;
}

/* 6.3 空数组 = 接管了但不动：这个兵不许动，哪怕贴脸有个敌人 */
{
  const { s, boss } = arena();
  scriptClaim = [];
  const picked = aiNextAction(s, { ...DEFAULT_BUDGET }, new Set());
  check(
    'claim 给空数组 = 原地不动（贴脸的敌人也不打）',
    picked === null || (picked as { unitId?: string }).unitId !== boss.id,
    picked ? keyOf(picked) : 'null（它不动，正确）',
  );
}

/* 6.4 换 8 个种子，接管每次都生效（不被随机带宽吃掉） */
{
  let all = true;
  let detail = '';
  for (let i = 0; i < 8; i += 1) {
    const { s, boss } = arena(4242 + i * 137);
    const want = { type: 'MOVE' as const, unitId: boss.id, x: 5, y: 7 };
    scriptClaim = [want];
    const picked = aiNextAction(s, { ...DEFAULT_BUDGET }, new Set());
    if (!picked || keyOf(picked) !== keyOf(want)) {
      all = false;
      detail = `种子 ${4242 + i * 137}: ${picked ? keyOf(picked) : 'null'}`;
      break;
    }
  }
  check('换 8 个种子，接管每次都生效（不被随机带宽吃掉）', all, detail);
}

/* 6.5 接管里夹一条非法的（招募）：丢掉它，好的那条照常执行 */
{
  const { s, boss } = arena();
  scriptClaim = [
    { type: 'RECRUIT', unitType: 'militia' } as Action,
    { type: 'MOVE', unitId: boss.id, x: 5, y: 7 },
  ];
  const picked = aiNextAction(s, { ...DEFAULT_BUDGET }, new Set());
  check(
    'claim 里混进招募：招募被丢掉，合法的走位照常执行',
    picked !== null && keyOf(picked) === keyOf({ type: 'MOVE', unitId: boss.id, x: 5, y: 7 }),
    picked ? keyOf(picked) : 'null',
  );
}

/* 6.6 接管只影响自己：另一个兵照常听总指挥 */
{
  const { s, boss } = arena();
  /*
   * 再造一个同兵种的自己人。两个兵都挂着 probe-stage2，所以两个都会返回
   * "接管，去做 boss 那条动作"——而 mate 的这条会被 `unitAiActionProblem`
   * 挡下（`unitId` 不是它自己）。这正是"只准接管自己"那道闸。
   */
  const mate: Unit = {
    id: 'mate-1',
    type: 'probe-boss',
    owner: 'B',
    x: 5,
    y: 6,
    hp: 200,
    kills: 0,
    moved: false,
    acted: false,
  };
  s.units.push(mate);
  scriptClaim = [{ type: 'MOVE', unitId: boss.id, x: 5, y: 9 }];

  /* 直接问一次闸门：mate 的 claim 必须被清空（它想替 boss 做主） */
  const mateClaim = unitAiClaimsOf({
    view: s,
    unit: mate,
    def: s.unitTypes['probe-boss']!,
    api: abilityApi,
    own: [],
    rejected: new Set(),
    foes: s.units.filter((u) => u.owner !== 'B'),
    allies: s.units.filter((u) => u.owner === 'B'),
  });
  check(
    'mate 想替 boss 做主 → 它那条 claim 被清空（只准接管自己）',
    mateClaim !== null && mateClaim.actions.length === 0,
    mateClaim === null ? '返回了 null（应该返回接管但清空）' : `剩 ${mateClaim.actions.length} 条`,
  );

  /* 而 boss 自己的那条照常通过 */
  const bossClaim = unitAiClaimsOf({
    view: s,
    unit: boss,
    def: s.unitTypes['probe-boss']!,
    api: abilityApi,
    own: [],
    rejected: new Set(),
    foes: s.units.filter((u) => u.owner !== 'B'),
    allies: s.units.filter((u) => u.owner === 'B'),
  });
  check(
    'boss 自己的 claim 照常通过',
    bossClaim !== null && bossClaim.actions.length === 1,
    bossClaim === null ? 'null' : `${bossClaim.actions.length} 条`,
  );
}

/* 6.7 没写 claim 的 profile 完全不受影响（老路径照旧） */
{
  const { s, boss } = arena();
  scriptClaim = null;
  scriptMust = { type: 'MOVE', unitId: boss.id, x: 5, y: 7 };
  const picked = aiNextAction(s, { ...DEFAULT_BUDGET }, new Set());
  check(
    '不写 claim 时走老路径（must 照常生效，行为没变）',
    picked !== null && keyOf(picked) === keyOf({ type: 'MOVE', unitId: boss.id, x: 5, y: 7 }),
    picked ? keyOf(picked) : 'null',
  );
  scriptMust = null;
}

/* 6.8 接管不打折：自主分 0.01 的兵，接管照样生效 */
{
  const { s, boss } = arena(4242, 0.01);
  scriptClaim = [{ type: 'MOVE', unitId: boss.id, x: 5, y: 7 }];
  const picked = aiNextAction(s, { ...DEFAULT_BUDGET }, new Set());
  check(
    '自主分 0.01 时接管照样生效（接管不乘自主分，和 add 不同）',
    picked !== null && keyOf(picked) === keyOf({ type: 'MOVE', unitId: boss.id, x: 5, y: 7 }),
    picked ? keyOf(picked) : 'null',
  );
}
scriptClaim = null;

/* ══════════════════════════════════════════════════════════════════
 * 第 7 段：接管结果按回合缓存
 *
 * 帝骸渡里仙帝会召唤，而黑暗动乱里 `shadow-beast-edge` / `shade-spread` /
 * `shadow-lord-kite` / `blood-pool-serve` 等一长串召唤物**都带自己的 aiProfile**。
 * 一回合内会冒出一批，而主循环是"每拿一个动作就进一次"——
 * 不缓存就是「兵数 × 步数」次重复追问。
 *
 * 这一段要钉住三件事：**同一回合只问一次**、**换回合会重问**、**新生兵补问**。
 * ══════════════════════════════════════════════════════════════════ */
console.log('\n[7] 接管结果按回合缓存');
{
  /* 7.1 同一回合里反复调，handler 只被问一次 */
  const { s } = arena();
  let calls = 0;
  registerUnitAiProfile({
    id: 'probe-count',
    handler: () => {
      calls += 1;
      return { claim: { actions: [] } };
    },
  });
  const probe = Object.values(s.unitTypes).find((d) => d.id === 'probe-boss')!;
  probe.aiProfile = 'probe-count';
  const before = calls;
  for (let i = 0; i < 5; i += 1) nextClaimedAction(s, new Set());
  check(
    '同一回合连问 5 次，handler 只被调用 1 次（缓存生效）',
    calls - before === 1,
    `实际调用 ${calls - before} 次`,
  );

  /* 7.2 换回合（turn 变）会重新问 */
  const callsBeforeTurn = calls;
  s.turn += 1;
  nextClaimedAction(s, new Set());
  check('换回合后重新问一次（缓存按回合作废）', calls - callsBeforeTurn === 1,
    `实际调用 ${calls - callsBeforeTurn} 次`);

  /* 7.3 换席（current 变）也会重新问——三人局同一 turn 内换人 */
  const { s: s2 } = arena();
  const probe2 = Object.values(s2.unitTypes).find((d) => d.id === 'probe-boss')!;
  probe2.aiProfile = 'probe-count';
  const c0 = calls;
  nextClaimedAction(s2, new Set());
  const afterSeat1 = calls - c0;
  s2.current = 'A';
  nextClaimedAction(s2, new Set());
  check(
    '同一个 turn 内换席，也要重新问（只看 turn 会把上一席的表带过来）',
    afterSeat1 === 1 && calls - c0 - afterSeat1 === 0,
    `换席后又调了 ${calls - c0 - afterSeat1} 次（A 席没有 probe-boss，应当是 0）`,
  );

  /* 7.4 新生的兵不在表里，要补问（仙帝召唤物第一回合不能集体不动） */
  const { s: s3, boss: b3 } = arena();
  const probe3 = Object.values(s3.unitTypes).find((d) => d.id === 'probe-boss')!;
  probe3.aiProfile = 'probe-count';
  const c1 = calls;
  nextClaimedAction(s3, new Set());
  const firstRound = calls - c1;
  /* 新造一个同兵种的兵（模拟召唤） */
  const born: Unit = {
    id: 'born-1', type: 'probe-boss', owner: 'B', x: 3, y: 3,
    hp: 200, kills: 0, moved: false, acted: false,
  };
  s3.units.push(born);
  scriptClaim = null;
  nextClaimedAction(s3, new Set());
  check(
    '召唤出来的新兵要补问一次（不在表里 ≠ 不接管）',
    firstRound === 1 && calls - c1 > 1,
    `首轮 ${firstRound} 次，加新兵后共 ${calls - c1} 次`,
  );
  void b3;
}

console.log(failed === 0 ? '\n全部通过' : `\n${failed} 项失败`);
if (failed > 0) process.exit(1);
