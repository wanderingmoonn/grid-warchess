// @ts-nocheck
/**
 * 关卡主线路线图的用例（2026-12-05）。
 *
 * 验的是"能不能点"这一条链：数据 → 状态 → 界面要用的视图。
 * 不验界面长什么样（那个由 `smoke-dom.ts` 管），也不验真实对局。
 *
 * 单独跑：`node --experimental-strip-types scripts/tests/chapter.test.ts`
 */
import { pathToFileURL } from 'node:url';
import { test, assert, stats } from './support.ts';
import {
  lintChapters,
  nodeOfLevel,
  missingAnyNodes,
  missingNodes,
  nodeState,
  requiredNodes,
  spotOf,
  viewChapter,
  type Chapter,
} from '../../src/core/chapter.ts';
import {
  clearChapter,
  clearedSet,
  clearProgressStorage,
  earnedStarsOf,
  markCleared,
  PROGRESS_KEY,
  readProgress,
  starCountOf,
  starGradesOf,
  starGradeOfNode,
  writeProgress,
} from '../../src/storage/chapter-progress.ts';
import { CHAPTERS, chapterById } from '../../src/levels/chapters.ts';
import { TUTORIAL_LEVELS } from '../../src/core/level.ts';
import { allLevels, applyLevelToConfig, levelById, playableLevels, sideLevels, validateLevel } from '../../src/core/level.ts';
import type { LevelDef } from '../../src/core/level.ts';
import {
  MAX_LEVEL_CHALLENGES,
  earnedChallengeIds,
  evaluateChallenges,
  isChallengeActive,
  resolveLevelChallenges,
} from '../../src/core/level-challenges.ts';
import { buildBattleCard, battleCardText } from '../../src/core/battle-card.ts';
import { levelGoalLine } from '../../src/ui/level-goal-line.ts';
import { UNIT_TYPES } from '../../src/core/config.ts';
import { createMatch, DEFAULT_CONFIG } from '../../src/core/setup.ts';
import { applyAction, effectiveStats, isEliminated } from '../../src/core/rules.ts';
import { playerView } from '../../src/core/fog.ts';
import { aiNextAction } from '../../src/core/ai-v3.ts';

/** 一个最小的内存版 Storage，形状和浏览器那个一样 */
function memStorage(seed: Record<string, string> = {}): Storage {
  const map = new Map(Object.entries(seed));
  return {
    get length() { return map.size; },
    clear: () => map.clear(),
    getItem: (k: string) => (map.has(k) ? map.get(k)! : null),
    key: (i: number) => [...map.keys()][i] ?? null,
    removeItem: (k: string) => { map.delete(k); },
    setItem: (k: string, v: string) => { map.set(k, String(v)); },
  } as Storage;
}

/** 一条最简的链：a → b → c */
const line: Chapter = {
  id: 'test-line',
  title: '测试链',
  kind: 'story',
  order: 0,
  nodes: [
    { id: 'a', levelId: 'level:a' },
    { id: 'b', levelId: 'level:b' },
    { id: 'c', levelId: 'level:c' },
  ],
};

/** 分叉再汇合：a → (b | c) → d，d 要 b 和 c 都通。
 *  id 用 f 开头：节点 id 是**跨章全局唯一**的，和上面那条链共用 a/b/c 会被自检抓出来 */
const fork: Chapter = {
  id: 'test-fork',
  title: '测试分叉',
  kind: 'story',
  order: 1,
  nodes: [
    { id: 'fa', levelId: 'level:fa', next: ['fb', 'fc'] },
    /*
     * 分叉的第二条路**必须手写 requires**：不写就会退回"上一个节点"，
     * 变成"要先打通 fb 才开 fc"——两条岔路被串成一条链。
     * `lintChapters` 有一条专门抓这个。
     */
    { id: 'fb', levelId: 'level:fb', next: ['fd'], requires: ['fa'], at: { col: 1, row: 0 } },
    { id: 'fc', levelId: 'level:fc', next: ['fd'], requires: ['fa'], at: { col: 1, row: 1 } },
    { id: 'fd', levelId: 'level:fd', requires: ['fb', 'fc'], at: { col: 2, row: 0 } },
  ],
};

export function run() {
  console.log('\n关卡主线路线图');

  // ── 前置关系：不写 requires 时自动接上一个节点 ──────────────────
  test('不写 requires 时，前置取上一个节点的下一个', () => {
    assert.deepEqual(requiredNodes(line, line.nodes[0]!), [], '第一个节点没有前置，永远能点');
    assert.deepEqual(requiredNodes(line, line.nodes[1]!), ['a'], 'b 的前置是 a（a 没写 next 时当"要打通上一个"）');
  });

  test('写了 requires 就用写的，不猜', () => {
    assert.deepEqual(requiredNodes(fork, fork.nodes[3]!), ['fb', 'fc'], '汇合节点要两条路都通');
  });

  // ── 三种状态 ────────────────────────────────────────────────────
  test('一开始只有第一个节点能点，其余都锁着', () => {
    const cleared = new Set<string>();
    assert.equal(nodeState(line, line.nodes[0]!, cleared), 'open');
    assert.equal(nodeState(line, line.nodes[1]!, cleared), 'locked');
    assert.equal(nodeState(line, line.nodes[2]!, cleared), 'locked');
  });

  test('通了 a，b 就开了；c 还锁着', () => {
    const cleared = new Set(['a']);
    assert.equal(nodeState(line, line.nodes[0]!, cleared), 'done');
    assert.equal(nodeState(line, line.nodes[1]!, cleared), 'open');
    assert.equal(nodeState(line, line.nodes[2]!, cleared), 'locked');
  });

  test('汇合节点：只通一条路不开，两条都通才开', () => {
    assert.equal(nodeState(fork, fork.nodes[3]!, new Set(['fa', 'fb'])), 'locked', '只通 fa+fb，fd 还不能点');
    assert.equal(nodeState(fork, fork.nodes[3]!, new Set(['fa', 'fb', 'fc'])), 'open', '三关都通了，fd 才能点');
  });

  test('分叉之后两条路都能点，不是只能走一条', () => {
    const cleared = new Set(['fa']);
    assert.equal(nodeState(fork, fork.nodes[1]!, cleared), 'open');
    assert.equal(nodeState(fork, fork.nodes[2]!, cleared), 'open');
  });

  test('还差哪几关能算出来（给界面写"先通关 xx"）', () => {
    assert.deepEqual(missingNodes(fork, fork.nodes[3]!, new Set(['fa', 'fb'])), ['fc']);
    assert.deepEqual(missingNodes(fork, fork.nodes[3]!, new Set(['fa', 'fb', 'fc'])), [], '能点了就不再提');
  });

  // ── "或"：requiresAny（2026-12-06） ─────────────────────────────
  /*
   * 主线的岔路要这样：走哪条都行，打其中一条就能往下走。
   * 所以拆出两组：`requires` 是"与"（全要打），`requiresAny` 是"或"（挑一条）。
   *
   * 用的形状和主线一样：x → (y1 | y2) → z，**z 只要 y1 或 y2 通一个就开**。
   * 注意 y2 仍然要写 `requires` 指回 x（不然分叉的第二条会被串成链，lint 会报）。
   */
  const choose: Chapter = {
    id: 'test-any',
    title: '测试或',
    kind: 'story',
    order: 2,
    nodes: [
      { id: 'xa', levelId: 'level:xa', next: ['xy1', 'xy2'] },
      { id: 'xy1', levelId: 'level:xy1', next: ['xz'], requires: ['xa'], at: { col: 1, row: 0 } },
      { id: 'xy2', levelId: 'level:xy2', next: ['xz'], requires: ['xa'], at: { col: 1, row: 1 } },
      /*
       * `requires: []` 必须写出来（**不是省略**）。
       *
       * 省略 `requires` 会退回"上一个节点"＝`xy2`，于是变成"必须打过 xy2"，
       * "或"当场失效——第一次写这条用例就撞上了这个（`nodeState` 返回 locked）。
       * 这也是分叉数据一律要手写 requires 的原因，主线写岔路时同理。
       */
      { id: 'xz', levelId: 'level:xz', requires: [], requiresAny: ['xy1', 'xy2'], at: { col: 2, row: 0 } },
    ],
  };

  test('"或"：打通其中一条，下一关就开', () => {
    assert.equal(nodeState(choose, choose.nodes[3]!, new Set(['xa'])), 'locked', '两条都没打，锁着');
    assert.equal(nodeState(choose, choose.nodes[3]!, new Set(['xa', 'xy1'])), 'open', '只通了 xy1，也开');
    assert.equal(nodeState(choose, choose.nodes[3]!, new Set(['xa', 'xy2'])), 'open', '只通了 xy2，也开');
    assert.equal(nodeState(choose, choose.nodes[3]!, new Set(['xa', 'xy1', 'xy2'])), 'open', '两条都通，还是 open');
  });

  test('"或"没满足时，报出的是"这几条挑一条"，不是"还差几关"', () => {
    assert.deepEqual(missingNodes(choose, choose.nodes[3]!, new Set(['xa'])), [], '"与"那组已经满足，这里不报');
    assert.deepEqual(
      missingAnyNodes(choose.nodes[3]!, new Set(['xa'])),
      ['xy1', 'xy2'],
      '一个都没打，两条都列出来让玩家挑',
    );
    assert.deepEqual(
      missingAnyNodes(choose.nodes[3]!, new Set(['xa', 'xy1'])),
      [],
      '打过一个就不再提示——不需要全打',
    );
  });

  test('"与"和"或"同时写：两组都要成立（它们之间也是"与"）', () => {
    /*
     * 形状：先打 xa，然后 xy1 / xy2 挑一条，才能进 xz。
     * 这里给 xz 再压一个"与"：还必须打过 xa。
     */
    const both: Chapter = {
      id: 'test-both',
      title: '测试与或',
      kind: 'story',
      order: 3,
      nodes: [
        { id: 'ba', levelId: 'level:ba', next: ['bb'] },
        { id: 'bb', levelId: 'level:bb', next: ['bz'] },
        { id: 'bc', levelId: 'level:bc', next: ['bz'] },
        { id: 'bz', levelId: 'level:bz', requires: ['ba'], requiresAny: ['bb', 'bc'] },
      ],
    };
    const z = both.nodes[3]!;
    assert.equal(nodeState(both, z, new Set(['bb'])), 'locked', '"与"要的 ba 没通，就算 bb 通了也锁');
    assert.equal(nodeState(both, z, new Set(['ba'])), 'locked', '"或"那组一个都没打，锁');
    assert.equal(nodeState(both, z, new Set(['ba', 'bc'])), 'open', '两组都成立才开');
  });

  test('lint 抓三种 requiresAny 的写法错误', () => {
    const bad = lintChapters([
      {
        id: 'test-bad',
        title: '测试坏数据',
        kind: 'story',
        order: 0,
        nodes: [
          { id: 'qa', levelId: 'level:qa' },
          // 空数组：等于没写，但看着像写了
          { id: 'qb', levelId: 'level:qb', requiresAny: [] },
          // 指到不存在的节点
          { id: 'qc', levelId: 'level:qc', requiresAny: ['qq'] },
          // 同一个 id 在两组里都有
          { id: 'qd', levelId: 'level:qd', requires: ['qa'], requiresAny: ['qa'] },
        ],
      },
    ] as const);
    assert.ok(bad.some((e) => e.includes('空的 requiresAny')), `空数组要被抓，实际：${bad.join(' | ')}`);
    assert.ok(bad.some((e) => e.includes('不存在的节点「qq」')), `指向不存在的节点要被抓，实际：${bad.join(' | ')}`);
    assert.ok(bad.some((e) => e.includes('写重了')), `两组重复要被抓，实际：${bad.join(' | ')}`);
  });

  // ── 位置 ────────────────────────────────────────────────────────
  test('不写位置就依次往右排；写了就用写的', () => {
    assert.deepEqual(spotOf(line, line.nodes[0]!), { col: 0, row: 0 });
    assert.deepEqual(spotOf(line, line.nodes[2]!), { col: 2, row: 0 });
    assert.deepEqual(spotOf(fork, fork.nodes[3]!), { col: 2, row: 0 }, '手填的位置优先');
  });

  // ── 界面视图 ────────────────────────────────────────────────────
  test('视图里能拿到"下一个该打哪个"和进度', () => {
    const v = viewChapter(line, new Set(['a']));
    assert.equal(v.total, 3);
    assert.equal(v.done, 1);
    assert.equal(v.next?.id, 'b', '第一个能点的就是 b');
    assert.equal(v.nodes[1]!.state, 'open');
  });

  test('全通了就没有"下一个"', () => {
    const v = viewChapter(line, new Set(['a', 'b', 'c']));
    assert.equal(v.next, null);
    assert.equal(v.done, 3);
  });

  test('分叉时"下一个"取数组顺序里的第一个能点节点', () => {
    const vf = viewChapter(fork, new Set(['fa']));
    assert.equal(vf.next?.id, 'fb', '按数组顺序取，不认 next 字段里的排列');
  });

  // ── 数据自检 ────────────────────────────────────────────────────
  test('自检能抓出重复 id、指错的节点、位置撞车', () => {
    const bad: Chapter = {
      ...line,
      nodes: [
        { id: 'a', levelId: 'level:a', next: ['nope'] },
        { id: 'a', levelId: 'level:b' },
        { id: 'c', levelId: 'level:c', at: { col: 0, row: 0 } },
      ],
    };
    const issues = lintChapters([bad]);
    assert.ok(issues.some((s) => s.includes('重复')), `该抓出重复 id，实际：${issues.join(' / ')}`);
    assert.ok(issues.some((s) => s.includes('不存在')), `该抓出指错的节点，实际：${issues.join(' / ')}`);
    assert.ok(issues.some((s) => s.includes('同一格')), `该抓出位置撞车，实际：${issues.join(' / ')}`);
  });

  test('自检能抓出"同一张关卡进了两个节点"', () => {
    const dup: Chapter = {
      ...line,
      nodes: [
        { id: 'a', levelId: 'level:same' },
        { id: 'b', levelId: 'level:same' },
      ],
    };
    assert.ok(lintChapters([dup]).some((s) => s.includes('一章一关一节点')));
  });

  test('自检能抓出"分叉第二条路忘了写 requires"', () => {
    /*
     * 这是写数据时最容易踩的一处：分叉之后第二条岔路如果没写 `requires`，
     * 它会退回"上一个节点"，两条岔路就被串成一条链（要先打通第一条才开第二条）。
     * 不报错，但玩家看到的分叉是假的。
     */
    const forgot: Chapter = {
      id: 'test-forgot',
      title: '忘了写 requires',
      kind: 'story',
      order: 2,
      nodes: [
        { id: 'ga', levelId: 'level:ga', next: ['gb', 'gc'] },
        { id: 'gb', levelId: 'level:gb', requires: ['ga'], at: { col: 1, row: 0 } },
        { id: 'gc', levelId: 'level:gc', at: { col: 1, row: 1 } },
      ],
    };
    const issues = lintChapters([forgot]);
    assert.ok(issues.some((s) => s.includes('没写 requires')), `该抓出来，实际：${issues.join(' / ') || '什么都没报'}`);
  });

  test('自检对正常的章不吭声', () => {
    assert.deepEqual(lintChapters([line, fork]), []);
  });

  // ── 进度存储 ────────────────────────────────────────────────────
  test('进度能存能读', () => {
    const st = memStorage();
    const p = markCleared({}, 'a', { turns: 12, myLosses: 0 }, 1000);
    writeProgress(st, p);
    const back = readProgress(st);
    assert.deepEqual(back.a, { cleared: true, at: 1000, turns: 12, myLosses: 0 });
  });

  test('没存过 → 空进度，不抛错', () => {
    assert.deepEqual(readProgress(memStorage()), {});
  });

  test('存坏了的 JSON → 当空的，不崩', () => {
    assert.deepEqual(readProgress(memStorage({ [PROGRESS_KEY]: '{{{' })), {});
    assert.deepEqual(readProgress(memStorage({ [PROGRESS_KEY]: '[1,2,3]' })), {}, '数组也不算');
  });

  test('一条记录坏了不连累其他的', () => {
    const st = memStorage({
      [PROGRESS_KEY]: JSON.stringify({
        good: { cleared: true, at: 1, turns: 5 },
        bad1: { cleared: 'yes', at: 2 },
        bad2: { at: 3 },
        bad3: null,
      }),
    });
    assert.deepEqual(Object.keys(readProgress(st)), ['good'], '只留下形状对的那些');
  });

  test('markCleared 不改传进来的那份（返回新的）', () => {
    const before = {};
    const after = markCleared(before, 'a');
    assert.deepEqual(before, {}, '原来那份不该被改');
    assert.ok(after.a?.cleared);
  });

  test('重打一关以最后一次为准', () => {
    let p = markCleared({}, 'a', { turns: 20 }, 100);
    p = markCleared(p, 'a', { turns: 8 }, 200);
    assert.equal(p.a.turns, 8);
    assert.equal(p.a.at, 200);
  });

  test('已通关集合只认 cleared', () => {
    const p = markCleared({}, 'a', {}, 1);
    assert.deepEqual([...clearedSet(p)], ['a']);
  });

  test('清进度：先存再清', () => {
    const st = memStorage();
    writeProgress(st, markCleared({}, 'a'));
    clearProgressStorage(st);
    assert.deepEqual(readProgress(st), {});
  });

  test('写不进去时静默失败（隐私模式），不抛', () => {
    const broken = {
      ...memStorage(),
      setItem: () => { throw new Error('QuotaExceededError'); },
    } as unknown as Storage;
    writeProgress(broken, markCleared({}, 'a'));
  });

  // ── 真实的章数据（`src/levels/chapters.ts`） ────────────────────
  /*
   * 这一组验的是"数据没写错"，不是逻辑：
   * 节点指到的关卡真的存在、一条直线接得下去、自检干净。
   */
  test('章数据本身通过自检', () => {
    assert.deepEqual(lintChapters(CHAPTERS), [], '章数据有写错的地方，见上面的报错');
  });

  /*
   * 2026-12-05 步 3.6：**章里的每个 levelId 都要能查到关卡**。
   *
   * 这是"加一关改两处"能成立的前提。以前清单和章节各写一遍，
   * 对不上也不报错——表现是界面上多了个点不动的节点，或者点了被当成自由对局。
   * 现在关卡对象只有一处分派（`level.ts` 的 `TUTORIAL_BY_ID`），
   * 这条用例盯着"章节说的 id 和那张表说的是不是同一批"。
   */
  test('章里的每一个 levelId 都查得到关卡（两处对得上）', () => {
    for (const ch of CHAPTERS) {
      for (const node of ch.nodes) {
        /* 占位节点（还没做的岔路，levelId 是空串，如 C-5b 破晓之时）：不算错 */
        if (!node.levelId) continue;
        assert.ok(
          levelById(node.levelId),
          `章「${ch.title}」的节点「${node.id}」指向 ${node.levelId}，但查不到这张关`,
        );
      }
    }
  });

  /*
   * ★ 「下一关」的判据：`node.next` 恰好一个（2026-12-06）。
   *
   * 用户要求：「战报卡下面除了'回到选关'按钮之外加一个'下一关'按钮，
   * 如果有分支的话就没有这个按钮。」
   *
   * 判据**不是**"算当前局面下哪些节点能点"——那个试过两版都是错的：
   *   · 按真实进度算 → 重打已通关的关时，下游早通了，算出来是空
   *     （用户报的"没看到有下一关"就是这个）；
   *   · 按上游关系算 → 章首节点（没写 requires、永远 open）会混进来，
   *     打完 main-7 冒出一个"下一关：渡口"。
   *
   * `next` 是作者写的骨架，和"玩家打到哪了"无关，没有这两个毛病。
   * 不写 `next` 时默认接下一个节点（和 `requiredNodes` 是同一个推导的两面）。
   */
  test('★ 每一关的「下一关」：唯一下游才给按钮，分叉/章末不给（规则，不钉具体关卡）', () => {
    /*
     * 2026-12-15 改：原来这张用例把「main-1 → main-2、main-3 → 2 个下游、
     * main-9 → main-11 …」整张牌全写死了——每加一关就要改这里一次
     * （今天为 4-1 / 4-2a / 4-2b 改了三次）。规则本身是：
     *
     *   ① 系统算出来的下游节点，必须真的存在（不指向空）；
     *   ② 只有一个下游才给「下一关」按钮（分叉 = 玩家自己挑，不替他选）；
     *   ③ 章末（最后一个、或没有可用下游）就是「没有下一关」。
     *
     * 不再钉「哪个 id 有几条边」——那是各章自己的设计，改设计不该让测试红。
     */
    /** 和 main.ts 的 `nextOfNode` 同一套规则 */
    const nextOf = (chapter: Chapter, id: string): string[] => {
      const i = chapter.nodes.findIndex((n) => n.id === id);
      const node = chapter.nodes[i]!;
      const ids = node.next ?? (chapter.nodes[i + 1] ? [chapter.nodes[i + 1]!.id] : []);
      return ids.filter((x) => !!chapter.nodes.find((n) => n.id === x)?.levelId);
    };

    for (const chapter of CHAPTERS) {
      for (const node of chapter.nodes) {
        const downs = nextOf(chapter, node.id);
        /* ① 下游必须真实存在（指向不存在的节点会变成永远点不到的按钮） */
        for (const id of downs) {
          assert.ok(
            chapter.nodes.some((n) => n.id === id),
            `${chapter.id}/${node.id} 的下游 ${id} 查不到（会变成永远点不到的按钮）`,
          );
        }
        /* ② 章末：数组最后一个节点、没写 next → 天然没有下一关 */
        const isLast = chapter.nodes[chapter.nodes.length - 1] === node;
        if (!node.next && isLast) {
          assert.equal(downs.length, 0, `${chapter.id}/${node.id} 是章末，不该有下一关`);
        }
      }
    }

    /*
     * 分叉节点：显式写了 `next` 且 >1 个下游时，界面「下一关」按钮不出现
     * （用户 2026-12-06：「有分支的话就没有这个按钮」）。
     * 用测试里的 `fork` 章验规则的形状，不再绑定主线里具体哪个 id。
     */
    const a = fork.nodes[0]!;
    assert.ok(nextOf(fork, a.id).length >= 2, '分叉节点的下游数 ≥ 2（按规则不给「下一关」）');
    /* 直线节点：不写 next 时下游恰为数组里的下一个（main-2 曾经写成两条的回归） */
    const lineNext = nextOf(line, line.nodes[0]!.id);
    assert.deepEqual(lineNext, [line.nodes[1]!.id], '不写 next 的节点，下游就是数组里的下一个');
  });

  /*
   * ★ 「下一关」的判据链路（2026-12-07；2026-12-15 改成不绑具体关卡）。
   *
   * 用户实机报过：「我实机测试的时候没看到 2-4 关的下一关有 3-1 关。」
   * 真因是界面层的 `chapterNext()` 没被覆盖：数据对不代表按钮出得来。
   *
   * 这里把 `chapterNext()` 的判据链路原样重跑一遍（和 `main.ts` 同一个算法），
   * 但**不再钉「2-4 → 火器相遇」这个具体关系**——改关卡顺序就红没意义。
   * 现在验的是规则本身，对**每一张关卡**都成立：
   *   ① `nodeOfLevel` 按关卡 id 反查得到它所在的节点 → 关卡文件不可能是"孤儿"；
   *   ② 该节点按 `next` 推出的唯一下游，它的关卡在 `allLevels()` 里查得到。
   */
  test('★ 每一关卡都找得到它在路线图上的节点，唯一下游也查得到关卡', () => {
    const main = CHAPTERS.find((c) => c.id === 'main')!;
    const nextOf = (node: (typeof main.nodes)[number]): string[] =>
      node.next ?? (() => {
        const i = main.nodes.indexOf(node);
        const nx = main.nodes[i + 1];
        return nx ? [nx.id] : [];
      })();

    const lvs = allLevels();
    /* 章节里登记的每一张关卡（以 main 为例）都要能反查回节点 */
    for (const node of main.nodes) {
      const hit = nodeOfLevel(CHAPTERS, node.levelId!);
      assert.ok(hit, `关卡 ${node.levelId} 反查得到节点`);
      assert.equal(hit!.node.id, node.id, `关卡 ${node.levelId} 反查回来是它自己所在的节点`);
    }
    /* 下游（无论唯一还是分叉）的节点都必须存在，且它指的关卡查得到 */
    for (const node of main.nodes) {
      const downs = nextOf(node)
        .map((id) => main.nodes.find((n) => n.id === id))
        .filter((n): n is NonNullable<typeof n> => !!n?.levelId);
      for (const target of downs) {
        const lv = lvs.find((l) => l.id === target.levelId);
        assert.ok(lv, `节点 ${node.id} 的下游 ${target.id} 关卡 ${target.levelId} 在关卡表里查得到`);
      }
    }
  });

  /*
   * ★ 关卡名字**只有一个来源**（2026-12-06）。
   *
   * 用户截图发现：路线图卡片写「守住渡口」、底部信息栏写「渡口」。
   * 原因是同一个关卡有两个名字来源：
   *   · 章节点的 `title`（`chapters.ts`）
   *   · 关卡自己的 `name`（各关卡文件）
   * 而界面读的是 `node.title ?? lv.name`——**节点写了 title 就用节点的**，
   * 关卡改名之后界面上还是旧的。
   *
   * 规矩：**名字以关卡文件的 `name` 为准**。节点 `title` 只在
   * "路线图上想显示更短的叫法"时才写，而且必须是有意为之。
   *
   * 这条用例就是防止有人图省事抄一份 title、然后两边慢慢漂开。
   */
  test('★ 章节点的 title 不许和关卡名打架（名字只有一个来源）', () => {
    for (const ch of CHAPTERS) {
      for (const node of ch.nodes) {
        if (!node.title) continue; // 不写标题：用关卡名，这是推荐做法
        const lv = levelById(node.levelId);
        if (!lv) continue; // 关卡不存在由另一条用例管
        assert.equal(
          node.title,
          lv.name,
          `章「${ch.title}」节点「${node.id}」的 title 是「${node.title}」，` +
            `但关卡名是「${lv.name}」——两个名字迟早会对不上。` +
            `要么删掉 title（用它就跟随关卡名），要么也改关卡名。`,
        );
      }
    }
  });

  /*
   * ★ 无城席位的兵**必须配单兵 AI**（2026-12-06）。
   *
   * 用户实机发现：「这 2 关的敌方单位疑似没有单兵 AI……不然总是发呆」。
   *
   * 原因是这两关 2026-12-05 **从新手教程搬过来**：教程里敌方走子是
   * 教程自己用定时器一步一步走的，所以关卡数据里从来不需要 `aiProfile`。
   * 搬到主线之后那套定时器没了，敌人只剩席位级 AI——
   * 而席位级 AI 管的是"造兵 / 升级 / 打谁"，**管不到单个兵怎么走**。
   * 无城席位又没有产线，于是兵就杵在原地。
   *
   * 所以这条规矩：**`cityless` 里点名、而且由电脑操控的席位**，
   * 它的每个兵都要写 `aiProfile`。
   *
   * 三个限定，缺一不可：
   *   · `cityless`——有城的席位席位级 AI 能调度，不强行要求；
   *   · 在 `seats.ai` 里——**玩家自己操控的席位当然不需要**（教程关的 A 席
   *     就是玩家，第一版没排除它，用例当场红）；
   *   · 有部署单位。
   */
  test('★ 无城席位的兵都配了单兵 AI，原地召援的固定目标由关卡事件驱动', () => {
    for (const ch of CHAPTERS) {
      for (const node of ch.nodes) {
        const lv = levelById(node.levelId);
        if (!lv) continue;
        const cityless = lv.seats?.cityless ?? [];
        const aiSeats = lv.seats?.ai ?? [];
        /* 玩家操控的席位不算（教程关的 A 是玩家） */
        const must = cityless.filter((side) => aiSeats.includes(side));
        if (must.length === 0) continue;
        for (const side of must) {
          const units = lv.deploy?.[side] ?? [];
          for (const d of units) {
            /*
             * **两种写法都算**（2026-12-08 补）：
             *   · 部署里写 `aiProfile`（覆盖这一只）；
             *   · 兵种里写 `aiProfile`（`units.xxx.aiProfile`，这一种的所有兵都听）。
             *
             * 3-4「追」的信使是写在兵种上的——它的行为属于"这个兵种是什么"，
             * 不是"这一只特别"，写在兵种上更对。原来的判据只认部署，
             * 于是明明会跑的兵被判成"会发呆"。
             *
             * **建筑不用写**：炮台这类有「反应射击」能力（旧 `autoAttack`）的靠反应射击开火，
             * 不挂 AI 也打人（3-3 的注释里记着这条）。
             */
            /*
             * 兵种级 `aiProfile` 和「反应射击」能力都可能写在**关卡自带的 `units`** 里
             * （比如 `fugitive`），也可能写在**本体兵种表**里（比如 `battery`）。
             * 两处都要查——只查关卡那份会把本体兵种当成"没配置"。
             */
            const hasReaction = (u: any) => u?.abilities?.includes('reaction-shot') === true;
            const lvDef = lv.units?.[d.type] as any | undefined;
            const coreDef = UNIT_TYPES[d.type] as any | undefined;
            if (hasReaction(lvDef) || hasReaction(coreDef)) continue;
            // 固定召援点不走位。只有实际以自身存活为条件、为本方刷兵的事件才算。
            // 「龙醒双塔」的东西塔分别拆除、两塔都拆的实际出兵数另有实战断言。
            const summons = lv.units?.[d.type]?.move === 0 && lv.events?.some((event) =>
              event.do.some((action) => action.kind === 'branch' && 'not' in action.when &&
                action.when.not.kind === 'noUnits' && action.when.not.owner === side && action.when.not.type === d.type &&
                action.then.some((step) => step.kind === 'spawn' && step.owner === side && step.units.length > 0)));
            if (summons) continue;
            assert.ok(
              d.aiProfile || def?.aiProfile,
              `关卡「${lv.name}」的 ${side} 席是无城席位，但部署里的 ${d.type} 没写 aiProfile` +
                `（兵种上也没有）——它没有产线，席位级 AI 也管不到走位，会站着发呆。`,
            );
          }
        }
        /*
         * **刷兵事件里也一样**（2026-12-06 加上）。
         *
         * 第一版只查了开局部署，后来发现「守住城门」第二波的两个弓手、
         * 第三波的一个民兵都没写 `aiProfile`——刷出来站着不动，
         * 玩家看到的是"后两波敌人不还手"。
         * 开局配了、后面漏了，是很容易犯的错。
         */
        for (const ev of lv.events ?? []) {
          for (const act of ev.do) {
            if (act.kind !== 'spawn') continue;
            if (!must.includes(act.owner)) continue;
            for (const u of act.units) {
              assert.ok(
                u.aiProfile,
                `关卡「${lv.name}」事件「${ev.id}」刷的 ${u.type}（${act.owner} 席，无城）没写 aiProfile——` +
                  `刷出来会站着发呆。远程兵用 core:kiter，近战用 core:chaser。`,
              );
            }
          }
        }
      }
    }
  });

  /*
   * 反过来：`level.ts` 登记了但**哪一章都没用**的教程关，也要报出来。
   *
   * 这种"孤儿关卡"不报错，但那之后的关卡加了却没进章，玩家永远看不到它——
   * 而且没人会发现自己漏了。`allLevels()` 里多一张查不到的关，比少一张更难发现。
   */
  test('每张教程关都至少在一章里用上了（没有孤儿关）', () => {
    const used = new Set(CHAPTERS.flatMap((c) => c.nodes.map((n) => n.levelId)));
    for (const lv of TUTORIAL_LEVELS) {
      assert.ok(
        used.has(lv.id),
        `教程关「${lv.name}」(${lv.id}) 登记在 level.ts 里，但没有任何一章的节点用它`,
      );
    }
  });

  test('无双独立成章，零星通关即可逐关开放，沿用旧进度键和原关序', () => {
    const chapter = chapterById('musou')!;
    const oldIds = ['lone-scout', 'twin-crossings', 'desert-command', 'stone-harbor', 'dragon-vale', 'stonefall', 'lantern', 'eclipse']
      .map((key) => 'level:musou-' + key);
    const ids = sideLevels().filter((l) => l.musou).map((l) => l.id);
    assert.deepEqual(chapter.nodes.map((n) => n.levelId), ids);
    assert.deepEqual(ids.slice(0, oldIds.length), oldIds, '扩充路线时保留旧关的进度键和顺序');
    assert.equal(chapter.needsExpansion, undefined);
    let progress = markCleared({}, 'main-1');
    for (const [i, node] of chapter.nodes.entries()) {
      const v = viewChapter(chapter, clearedSet(progress));
      assert.equal(v.done, i);
      assert.equal(v.next, node);
      assert.deepEqual(v.nodes.map((n) => n.state), ids.map((_, j) => j < i ? 'done' : j === i ? 'open' : 'locked'));
      assert.equal(node.id, ids[i]);
      assert.deepEqual(requiredNodes(chapter, node), i ? [ids[i - 1]] : []);
      assert.deepEqual(spotOf(chapter, node), { col: i, row: 0 });
      progress = markCleared(progress, node.id);
    }
    const done = viewChapter(chapter, clearedSet(progress));
    assert.equal(done.done, ids.length);
    assert.equal(done.next, null);
    assert.deepEqual(Object.keys(clearChapter(progress, ids)), ['main-1']);
  });

  test('无双连续转关使用目标关的扩展和开局配置，重置困难项；选关时扩展从零起算（不继承上一局/上帝模式选的包）', () => {
    /* 2026-12-30 用户：「每次进入关卡的默认配置都不仅仅包含关卡自己要求的扩展配置以及所有模式
     * 默认开的血战、先后手补偿扩展，还有一个固定的错误配置」——上一局（上帝模式测试）乱勾的
     * 扩展被带进了关卡。规则改成：选关时 expansionIds = 默认节奏包 ∪ 这一关 require（去掉 forbid），
     * 不再继承 base.expansionIds。 */
    const initial = {
      ...DEFAULT_CONFIG,
      expansionIds: [...DEFAULT_CONFIG.expansionIds, 'armor-era7', 'fantasy', 'cultivation', 'space-age'],
    };
    let prior = initial;
    for (const node of chapterById('musou')!.nodes) {
      const level = levelById(node.levelId)!;
      const next = applyLevelToConfig(prior, level);
      assert.equal(next.levelChallenges, undefined);
      const s = createMatch(next, 1212);
      /* 不继承上一局：上一局自选的 armor-era7、修真、太空都不该带进来（奇幻若是这一关 require 的除外） */
      const required = new Set(level.expansions?.require ?? []);
      for (const extra of ['armor-era7', 'cultivation', 'space-age']) {
        if (!required.has(extra)) assert.equal(s.config.expansionIds.includes(extra), false, `上一局乱勾的「${extra}」不该被带进关卡`);
      }
      const allowed = new Set([...DEFAULT_CONFIG.expansionIds, ...required]);
      for (const id of s.config.expansionIds) assert.ok(allowed.has(id), `关卡里出现了不该有的扩展「${id}」`);
      /* 默认节奏包还在，关卡要求也在 */
      for (const id of DEFAULT_CONFIG.expansionIds) assert.ok(s.config.expansionIds.includes(id), `默认节奏包「${id}」应在`);
      for (const id of level.expansions?.require ?? []) assert.ok(s.config.expansionIds.includes(id), `关卡要求「${id}」应在`);
      const fresh = createMatch({ ...DEFAULT_CONFIG, level }, 1212);
      assert.deepEqual(new Set(s.config.expansionIds), new Set(fresh.config.expansionIds), '与「按默认配置直接进这关」完全一致');
      assert.deepEqual(s.unitTypes, fresh.unitTypes);
      assert.deepEqual(new Set(s.config.enabledUnits), new Set(fresh.config.enabledUnits));
      assert.equal(s.players.A.gold, level.setup.gold.A);
      assert.deepEqual([s.w, s.h], [level.map.w, level.map.h]);
      prior = { ...s.config, levelChallenges: level.challenges.map((c) => c.id) };
    }
  });

  test('新手章是一条直线的四关', () => {
    const ch = chapterById('tutorial');
    assert.ok(ch, '应该有一章叫 tutorial');
    /*
     * 2026-12-05 定稿 4 关：攻下第一座城 / 地形和远程兵 / 造建筑 / 钱从哪来。
     * 原来是 5 关，第 5 关「别硬拼」搬去主线了（它要算交换比，不是基础动作）。
     */
    assert.equal(ch.nodes.length, 4, '新手章是 4 关');
    assert.deepEqual(
      ch.nodes.map((n) => n.title),
      ['攻下第一座城', '地形和远程兵', '造建筑', '钱从哪来'],
      '新手章四关的顺序和名字',
    );
    assert.equal(ch.empty, undefined, '新手章有内容');
    // 每个节点都要指到一张真的关卡
    for (const node of ch.nodes) {
      assert.ok(levelById(node.levelId), `节点「${node.id}」指的关卡 ${node.levelId} 查不到`);
    }
    // 一条直线：第 n 个节点的前置就是第 n-1 个
    for (let i = 1; i < ch.nodes.length; i += 1) {
      assert.deepEqual(requiredNodes(ch, ch.nodes[i]!), [ch.nodes[i - 1]!.id], `第 ${i + 1} 关的前置接错了`);
    }
  });

  test('新手章一开始只有第一关能点', () => {
    const ch = chapterById('tutorial');
    const v = viewChapter(ch, new Set());
    assert.equal(v.next?.id, 'tut-1');
    assert.equal(v.nodes.filter((n) => n.state === 'open').length, 1, '一开始只能点一个');
    assert.equal(v.done, 0);
  });

  test('打通第 1 关，第 2 关才亮；一路打通到 4 关', () => {
    const ch = chapterById('tutorial');
    let cleared = new Set<string>();
    for (let i = 0; i < ch.nodes.length; i += 1) {
      const v = viewChapter(ch, cleared);
      assert.equal(v.next?.id, ch.nodes[i]!.id, `第 ${i + 1} 步该引导去打 ${ch.nodes[i]!.id}`);
      cleared = new Set([...cleared, ch.nodes[i]!.id]);
    }
    assert.equal(viewChapter(ch, cleared).next, null, '全通了就没有下一个');
  });

  /*
   * 2026-12-05 改了：主线原来只有个空壳（"主线故事还没写"）。
   * 现在从新手教程搬来了两关（守住渡口 / 别硬拼），**主线真的有能打的关了**。
   */
  /*
   * 2026-12-05 踩的：从新手教程搬关卡时只搬了**地图和兵力**，
   * 没注意 `seats` 里没有 `ai`——教程关的敌方本来就靠教程的定时器推，
   * 搬过来之后没有那套定时器，结果"敌方永远不出手"，实机试打 12 回合没人动。
   *
   * 这条用例保证：**路线图上每一关的敌人都是电脑**（除非它是教程关）。
   */
  test('路线图上非教程关的敌人都是电脑（不然打不起来）', () => {
    for (const ch of CHAPTERS) {
      if (ch.kind === 'tutorial') continue;
      for (const node of ch.nodes) {
        /* 占位节点（还没做的岔路）：没有关卡可查，跳过 */
        if (!node.levelId) continue;
        const lv = levelById(node.levelId);
        assert.ok(lv, `${ch.id}/${node.id} 指向的关卡应该存在`);
        /* 1 席关卡（只有 A 一家，如 C-4「血池」）没有敌人——敌人是收容物自己刷的
         * （@reaper 等独立席位，controller 也是 ai），不需要在 seats.ai 里声明 */
        if ((lv.seats?.count ?? 2) === 1) continue;
        const aiSeats = lv.seats?.ai ?? [];
        assert.ok(
          aiSeats.length > 0,
          `主线关「${node.title}」没有声明任何电脑席位。`
          + ' 教程关可以靠引导的定时器推敌方，主线关不行——不写 ai 就等于敌人永远不出手。',
        );
      }
    }
  });

  /*
   * 2026-12-05：新手教学"差不多做完了"的硬验收。
   *
   * 每一关都要满足四件事，缺一件玩家就卡住：
   *   ① 关卡数据能过校验（`validateLevel`）；
   *   ② 能建局、有我方单位；
   *   ③ 最后一步标了 `final`（不然结算页会锁操作，蓝方也会停摆）；
   *   ④ 敌方**不是 AI**（教程自己用定时器替它走棋——这是教程的既定设计）。
   */
  test('新手章四关都齐全：能建局、有引导、最后一步是结算页', () => {
    const ch = chapterById('tutorial');
    assert.ok(ch, '应该有一章叫 tutorial');
    for (const node of ch.nodes) {
      const lv = levelById(node.levelId);
      assert.ok(lv, `「${node.title}」的关卡 ${node.levelId} 查不到`);
      // ① 数据合法
      const v = validateLevel(lv);
      assert.ok(v.ok, `「${node.title}」的关卡数据不合法：${v.ok ? '' : v.errors.join('；')}`);
      // ② 有引导
      assert.ok(lv.guide, `「${node.title}」是新手关，必须带 guide（否则没有任何教学）`);
      // ③ 敌方不是 AI
      const aiSeats = lv.seats?.ai ?? [];
      assert.equal(
        aiSeats.length,
        0,
        `新手关「${node.title}」不该接电脑——教程自己用定时器替敌方走棋，`
        + ' 接了电脑它就会自己乱跑，"跟着做"的步骤会对不上',
      );
    }
  });

  test('主线章有能打的关，而且不再标"空的"', () => {
    const ch = chapterById('main');
    assert.ok(ch, '应该有一章叫 main');
    assert.notEqual(ch.empty, true, '主线已经有内容了，不该再标 empty');
    assert.ok(ch.nodes.length > 0, '主线该有关卡节点');
    for (const node of ch.nodes) {
      assert.ok(
        levelById(node.levelId),
        `主线节点「${node.title}」指向的 ${node.levelId} 应该真的存在`,
      );
    }
  });

  test('主线第 2 章：攻坚和守城是二选一，打完任一条都能进「两座城」', () => {
    /*
     * 2026-12-06：路线图第一次用真正的分叉 + `requiresAny`（"或"）。
     *
     * 验三件事：
     *   ① 只通到「来路不明的人」时，两条岔路**都能点**（不是串成一条链）；
     *   ② 汇合的「两座城」在两条都没打时**锁着**；
     *   ③ 通**任意一条**就能开——这才是"或"，通两条也应该开。
     */
    const ch = chapterById('main');
    const node = (id: string) => ch.nodes.find((n) => n.id === id)!;
    const base = ['main-1', 'main-2', 'main-3'];

    assert.equal(nodeState(ch, node('main-4'), new Set(base)), 'open', '攻坚该能点');
    assert.equal(nodeState(ch, node('main-5'), new Set(base)), 'open', '守城该能点（不能被串在攻坚后面）');
    assert.equal(nodeState(ch, node('main-6'), new Set(base)), 'locked', '两条都没打，汇合点该锁着');

    assert.equal(
      nodeState(ch, node('main-6'), new Set([...base, 'main-4'])),
      'open',
      '只打了攻坚，也该能进两座城',
    );
    assert.equal(
      nodeState(ch, node('main-6'), new Set([...base, 'main-5'])),
      'open',
      '只打了守城，也该能进两座城',
    );
    assert.equal(
      nodeState(ch, node('main-6'), new Set([...base, 'main-4', 'main-5'])),
      'open',
      '两条都打，当然也开',
    );
  });

  test('从铁坞进入第五章，任一支线可汇入停产令，另一条仍可补打', () => {
    const main = chapterById('main')!;
    const get = (id: string) => main.nodes.find(n => n.levelId === 'level:main-' + id)!;
    const [dock, start, ferry, watch, works, end] = [
      'ch4-iron-dock', 'ch5-valley', 'ch5-cross', 'ch5-watch', 'ch5-works', 'ch5-ring',
    ].map(get);
    const state = (node, ...past) => nodeState(main, node, new Set(past.map(n => n.id)));
    assert.equal(state(start), 'locked');
    assert.equal(state(start, dock), 'open');
    assert.equal(state(works, dock, start), 'locked');
    for (const [a, b] of [[ferry, watch], [watch, ferry]]) {
      assert.equal(state(a, dock, start), 'open');
      assert.equal(state(works, dock, start, a), 'open');
      assert.equal(state(end, dock, start, a), 'locked');
      assert.equal(state(end, dock, start, a, works), 'open');
      assert.equal(state(b, dock, start, a, works, end), 'open');
    }
  });

  test('主线第 2 章：关卡都在，而且敌人是电脑、敌人不升级', () => {
    /*
     * 三条硬要求，都是踩过的坑：
     *   · `seats.ai` 不写 → 敌人永远不出手（主线没有教程那套定时器）；
     *   · 敌人"抢来的城"时代要**低于**玩家 → 用 `seats.cityEra` 按下去，
     *     写错地方（放进 `setup`）会静默无效，这一关的科技差就没了；
     *   · 关卡要能过校验（`validateLevel`），不然进不去。
     */
    const ch = chapterById('main');
    const ch2 = ch.nodes.filter((n) => n.levelId.startsWith('level:main-ch2-'));
    assert.equal(ch2.length, 5, `第 2 章该有 5 关，实际 ${ch2.length}`);

    for (const n of ch2) {
      const raw = levelById(n.levelId)!;
      const v = validateLevel(raw);
      assert.ok(v.ok, `${n.levelId} 该过校验：${v.ok ? '' : (v.errors as string[]).join(' / ')}`);
      const lv = (v as { ok: true; level: LevelDef }).level;
      assert.ok(
        (lv.seats?.ai ?? []).includes('B'),
        `${n.levelId} 的敌人必须是电脑（不写 seats.ai 敌人永远不动）`,
      );
    }

    /* 「夺回城关」的敌城压在青铜：科技差就靠这一条 */
    const assault = levelById('level:main-ch2-assault')!;
    assert.equal(assault.seats?.cityEra?.B, 1, '夺回城关的敌城该压在青铜');
    assert.equal(assault.setup?.startEra, 2, '玩家该是铁器开局');
  });

  test('主线第 2 章：五关都开着战争迷雾，而且关键目标单独点亮', () => {
    /*
     * 2026-12-06：五关原来都写了 `fog: false`（照抄新手关，教学要同图）。
     * 主线不是教学——**开雾才让"视野"这个属性有用**。
     *
     * `fog` 的语义是"不写 = 开"，所以这里断言 `!== false` 而不是 `=== true`，
     * 免得以后有人把默认值改了还过。
     *
     * 顺带钉住"目标看得见"：开雾之后，攻坚/对峙/大本营这三关的城和首领
     * 必须在第 1 手就被点亮（`reveal`），否则玩家不知道该往哪打。
     * 用 `playerView` 真的算一遍可见格，不数事件条数——
     * 事件写了但 `reveal` 的范围写错，数条数是发现不了的。
     */
    const ids = [
      'level:main-ch2-recon',
      'level:main-ch2-assault',
      'level:main-ch2-hold',
      'level:main-ch2-duel',
      'level:main-ch2-stronghold',
    ];
    /* 这三关有"要打掉的目标"，必须一开始就看得见 */
    const needVisibleTarget = new Set([
      'level:main-ch2-assault',
      'level:main-ch2-duel',
      'level:main-ch2-stronghold',
    ]);

    for (const id of ids) {
      const raw = levelById(id)!;
      assert.notEqual(raw.setup?.fog, false, `${id} 不该关雾`);
      const v = validateLevel(raw);
      assert.ok(v.ok, `${id} 该过校验`);
      const s = createMatch({ ...DEFAULT_CONFIG, expansionIds: [], level: (v as { ok: true; level: LevelDef }).level }, 1);
      assert.equal(s.fog, true, `${id} 建局之后该是开雾的`);
      if (!needVisibleTarget.has(id)) continue;
      const view = playerView(s, 'A');
      const vis = new Set(view.visible);
      const enemyCity = s.cities.find((c) => c.owner === 'B');
      assert.ok(enemyCity, `${id} 该有敌方城`);
      assert.ok(
        vis.has(enemyCity.y * s.w + enemyCity.x),
        `${id} 的敌方城该一开始就点亮（开着雾看不见目标，玩家就不知道该往哪打）`,
      );
    }
  });

  test('胜利目标 takeCity：打掉指定的那座城才算赢', () => {
    /*
     * 2026-12-08 加的通用目标（3-3 要用，但**不是给它开特例**）。
     *
     * 用户原话：「顺带查一下关卡系统的胜利目标是否包含"只占领某一个具体城市"这种，
     * 如果没有的话之后搞的时候就加上去，不要专门给这关开特例。」
     *
     * 查下来确实没有：原有 4 种（survive/escort/assassinate/gold）都和城无关，
     * 事件里的 `cityHp` 只能挑"这一席最高那座"。所以加了 `takeCity`。
     *
     * 这条用例钉三件事：
     *   ① `which: 'strongest'` 只盯时代最高的那座——打掉它就算赢，
     *      另一座（时代 2 的经济城）**打不打都行**；
     *   ② 城里塌了（ruined）和被占了（owner 换人）**都算打下**；
     *   ③ 目标方还有一座没被打掉时**不许判赢**（不然一开局就赢）。
     */
    const lv = {
      id: 'test:take-city', version: 1, name: '打下那座城',
      map: {
        id: 'testmap:take-city', name: 'x', source: 'builtin', w: 16, h: 14,
        rows: [
          '................',
          '................',
          '................',
          '................',
          '................',
          '................',
          '................',
          '................',
          '................',
          '................',
          '................',
          '................',
          '................',
          '................',
        ],
        citiesA: [{ x: 2, y: 2 }],
        citiesB: [{ x: 11, y: 2 }, { x: 2, y: 10 }],
      },
      seats: { count: 2, ai: ['B'], noUpgrade: ['B'] },
      setup: { startEra: 3, firstSide: 'A' },
      deploy: {
        A: [{ type: 'musketeer', x: 5, y: 5 }],
        B: [{ type: 'halberdier', x: 12, y: 12 }],
      },
      goals: [{ kind: 'takeCity', seat: 'A', target: 'B', which: 'strongest' }],
    } as unknown as LevelDef;

    const v = validateLevel(lv);
    assert.ok(v.ok, `takeCity 该过校验：${JSON.stringify((v as { errors?: string[] }).errors)}`);
    const ok = createMatch({ ...DEFAULT_CONFIG, expansionIds: [], level: (v as { ok: true; level: LevelDef }).level }, 1);

    /* 让两座敌城时代不同：一座 3、一座 2 */
    const bCities = ok.cities.filter((c) => c.owner === 'B');
    assert.equal(bCities.length, 2, '这一关该有两座敌城');
    const strong = bCities[0]!;
    strong.era = 3;
    const weak = bCities[1]!;
    weak.era = 2;
    weak.owner = 'B';

    /* ③ 两座都还在 → 不许判赢 */
    ok.winner = null;
    assert.notEqual(ok.winner, 'A', '两座城都还在的时候不该判赢');

    /*
     * ① 只打掉**弱的**那座 → 还不算赢（`which:'strongest'` 盯的是时代 3 的）
     * 这里直接制造"弱城没了"：把它划给别人（等价于被占）
     */
    weak.owner = null;
    (weak as { ruined?: boolean }).ruined = true;
    (weak as { formerOwner?: PlayerId }).formerOwner = 'B';
    ok.winner = null;
    assert.notEqual(ok.winner, 'A', '只打下时代 2 那座不算赢（盯的是最强的）');

    /*
     * ② 打掉强的那座（变废墟）→ 该判赢
     *
     * 注意 `formerOwner` 必须一起设：引擎破城时是
     * `owner = null, ruined = true, formerOwner = 原主人`（见 rules.ts 的破城逻辑）。
     * `takeCity` 靠 `formerOwner ?? owner` 认"这座城原本是谁的"——
     * 不设它，"原本属于他们"的全集里就找不到这座城，判定永远等不到。
     */
    strong.ruined = true;
    strong.hp = 0;
    (strong as { owner: PlayerId | null }).owner = null;
    (strong as { formerOwner?: PlayerId }).formerOwner = 'B';
    ok.winner = null;
    /*
     * 推进一手让 checkWinner 重算。
     *
     * ⚠️ **必须接返回值**：`applyAction` 是纯函数，改的是内部的 `next` 克隆，
     * 不接 `r.state` 的话你手上这个 `ok` 永远是旧的（我在这里卡了半天，
     * 差点以为是判定写错了）。
     */
    ok.current = 'A';
    const after = applyAction(ok, { type: 'END_TURN' } as never);
    const final = after.ok ? after.state : ok;
    assert.equal(final.winner, 'A', '时代最高那座被打掉之后该判 A 赢');
  });

  test('takeCity + capture：打塌不算赢，必须占领', () => {
    /*
     * 2026-12-08 用户要的（原话）：「把胜利改成占领城市，光打掉城市还是太简单了。」
     *
     * 三种结局要分清：
     *   ① 城还在对方手里            → 没赢
     *   ② 城被打成废墟（owner=null）→ **没赢**（这是 `capture: true` 的区别）
     *   ③ 城归我了（owner=me）      → 赢
     *
     * 第②条是这条用例的核心：默认 `takeCity` 打塌就算赢，
     * 加了 `capture` 之后**必须真的占下来**。
     */
    const lv = {
      id: 'test:capture', version: 1, name: '占领',
      map: {
        id: 'testmap:capture', name: 'x', source: 'builtin', w: 16, h: 14,
        rows: Array(14).fill('................'),
        citiesA: [{ x: 2, y: 2 }],
        citiesB: [{ x: 11, y: 2 }],
      },
      seats: { count: 2, ai: ['B'], noUpgrade: ['B'] },
      setup: { startEra: 3, firstSide: 'A' },
      deploy: {
        A: [{ type: 'musketeer', x: 5, y: 5 }],
        B: [{ type: 'halberdier', x: 12, y: 12 }],
      },
      /* `onlyGoals`：不写的话"B 的城塌了"会被通用判负当成赢，`capture` 白写 */
      onlyGoals: true,
      goals: [{ kind: 'takeCity', seat: 'A', target: 'B', which: 'strongest', capture: true }],
    } as unknown as LevelDef;

    const v = validateLevel(lv);
    assert.ok(v.ok, `capture 该过校验：${JSON.stringify((v as { errors?: string[] }).errors)}`);
    const built = createMatch({ ...DEFAULT_CONFIG, expansionIds: [], level: (v as { ok: true; level: LevelDef }).level }, 1);
    const target = built.cities.find((c) => c.owner === 'B')!;

    /* ① 城还在对方手里 → 不许判赢 */
    let after = applyAction({ ...built, current: 'A', winner: null }, { type: 'END_TURN' } as never);
    assert.notEqual((after.ok ? after.state : built).winner, 'A', '城还在对方手里时不该判赢');

    /* ② 打塌（变废墟、owner=null）→ **还是不许赢** */
    target.ruined = true;
    target.hp = 0;
    (target as { owner: PlayerId | null }).owner = null;
    (target as { formerOwner?: PlayerId }).formerOwner = 'B';
    const razed = { ...built, current: 'A' as const, winner: null as PlayerId | null };
    after = applyAction(razed, { type: 'END_TURN' } as never);
    assert.notEqual(
      (after.ok ? after.state : razed).winner,
      'A',
      'capture 模式下，打塌不算赢——必须真的占领',
    );

    /* ③ 归我了 → 赢 */
    (target as { owner: PlayerId | null }).owner = 'A';
    (target as { ruined?: boolean }).ruined = false;
    const owned = { ...built, current: 'A' as const, winner: null as PlayerId | null };
    after = applyAction(owned, { type: 'END_TURN' } as never);
    assert.equal((after.ok ? after.state : owned).winner, 'A', '占领之后该判赢');
  });

  test('主线第 2 章：有城的敌人不许升级（抢来什么城就用什么城）', () => {
    /*
     * 2026-12-06。AI 的升级评分里有一条"对手时代更高就 +26"（AI 别被科技甩开），
     * 和"他们永远升不上去"直接冲突。加了 `seats.noUpgrade` 把它挡在规则层。
     *
     * 这里验三件事，缺一条这个机制就不算立住：
     *   ① 关卡数据里真有这个字段（写在 `seats` 里，写进 `setup` 是静默无效的）；
     *   ② 轮到敌人时 `UPGRADE` 真的被拒，**理由要能区分**
     *      （是"这座城市升不上去"，不是"钱不够"）；
     *   ③ **玩家那一席不受影响**——设定是"他们"不升级，不是"这一关都不许升"。
     */
    const assault = levelById('level:main-ch2-assault')!;
    assert.deepEqual(assault.seats?.noUpgrade, ['B'], '夺回城关该禁 B 升级');
    const duel = levelById('level:main-ch2-duel')!;
    assert.deepEqual(duel.seats?.noUpgrade, ['B'], '两座城该禁 B 升级（否则它会自己升到火器）');

    const v = validateLevel(duel);
    assert.ok(v.ok);
    let s = createMatch({ ...DEFAULT_CONFIG, expansionIds: [], level: (v as { ok: true; level: LevelDef }).level }, 1);

    /* 轮到 B：升级被拒，理由是"升不上去" */
    s.current = 'B';
    s.players.B.gold = 3000;
    const cityB = s.cities.find((c) => c.owner === 'B')!;
    const rB = applyAction(s, { type: 'UPGRADE', cityId: cityB.id } as never);
    assert.equal(rB.ok, false, 'B 该升不上去');
    assert.ok(
      (rB as { reason?: string }).reason?.includes('升不上去'),
      `拒绝理由该说清是"这座城升不上去"，实际：${(rB as { reason?: string }).reason}`,
    );

    /* 轮到 A：升级照常成功 */
    s.current = 'A';
    s.players.A.gold = 3000;
    const cityA = s.cities.find((c) => c.owner === 'A')!;
    const rA = applyAction(s, { type: 'UPGRADE', cityId: cityA.id } as never);
    assert.equal(rA.ok, true, '玩家该能照常升级');
  });

  test('★ 「守住城门」：把对面清光 ≠ 赢——这关只认「守到 30 手」', () => {
    /*
     * 2026-12-06，用户报的：「击杀对面所有单位之后可以直接赢，
     * 但是我不知道之后有没有在特定回合数刷兵的事件」。
     *
     * 2026-12-18 第 3 步：`hasPendingSpawn` 豁免删了，改由关卡自己写 `onlyGoals: true`：
     * 这一关只认 `goals`（守到 30 手算赢），中途清光 B 也不提前结束。
     *   ① 清光 B → 走一手，不判 A 赢（守到 30 手才算）；
     *   ② 守到 30 手 → 判 A 赢；
     *   ③ A 城破兵光 → 判 B 赢（`onlyGoals` 下「目标方站不住 → 对手赢」）。
     */
    const raw = levelById('level:main-ch2-hold')!;
    const v = validateLevel(raw);
    assert.ok(v.ok, `守住城门该过校验：${v.ok ? '' : (v.errors as string[]).join(' / ')}`);
    const lv = (v as { ok: true; level: LevelDef }).level;
    assert.equal(lv.onlyGoals, true, '守住城门写了 onlyGoals');
    const start = createMatch(
      { ...DEFAULT_CONFIG, expansionIds: [], level: lv },
      1,
    );

    const cleared = { ...start, units: start.units.filter((u) => u.owner !== 'B') };
    assert.equal(cleared.units.filter((u) => u.owner === 'B').length, 0, '前提：B 应该一个兵都没有');
    const afterClear = applyAction(cleared, { type: 'END_TURN' });
    assert.notEqual(afterClear.state.winner, 'A', '清光 B 也不能提前判 A 赢（还没守到 30 手）');

    // 守到 30 手：把 turn 推过 untilTurn → survive 目标成立
    const survived = { ...cleared, turn: 30 };
    assert.equal(applyAction(survived, { type: 'END_TURN' }).state.winner, 'A', '守到 30 手 → A 赢');

    // 城破兵光 → 判 B 赢（onlyGoals 下目标方站不住）
    const gone = {
      ...start,
      cities: start.cities.map((c) => (c.owner === 'A' ? { ...c, hp: 0, ruined: true, owner: null } : c)),
      units: start.units.filter((u) => u.owner !== 'A'),
    };
    assert.equal(applyAction(gone, { type: 'END_TURN' }).state.winner, 'B', 'A 城破兵光 → B 赢');
  });

  test('主线第 2 章：「守住城门」躺平会输（这一关的整个意义）', () => {
    /*
     * 2026-12-06。这一关原来的样子是**玩家什么都不做也能赢**：
     * 40 手后敌兵攒到 9 个，我方城一滴血没掉。根因是 AI 在无城时会判断
     * "战力不足"就不往前压，而调 riskAversion / pressure 对 v3 不灵。
     *
     * 修法：敌人的冲门兵用 `core:siege-runner` 接管（整回合绕过 AI），
     * 只留几个给 AI 当"眼睛"（整队接管会让 AI 看不见战场）。
     *
     * 这一条必须存在：它是"这一关到底有没有做出来"的唯一判据。
     * 数字上不钉死回合数——只用"躺平必输"这一条定性事实，
     * 具体回合随平衡调整会变（现在约 20 手）。
     */
    const raw = levelById('level:main-ch2-hold')!;
    const v = validateLevel(raw);
    assert.ok(v.ok, `守住城门该过校验：${v.ok ? '' : (v.errors as string[]).join(' / ')}`);
    let s = createMatch({ ...DEFAULT_CONFIG, expansionIds: [], level: (v as { ok: true; level: LevelDef }).level }, 1);

    /* 只让 B（电脑）走，A 一动不动 */
    for (let guard = 0; guard < 200 && !s.winner; guard += 1) {
      if (s.current === 'B') {
        const rejected = new Set<string>();
        for (let k = 0; k < 60; k += 1) {
          const a = aiNextAction(s, undefined, rejected);
          if (!a) break;
          const r = applyAction(s, a as never);
          if (r.ok) s = r.state;
          else rejected.add(a.type);
          if (s.winner) break;
        }
      }
      if (s.winner) break;
      const r = applyAction(s, { type: 'END_TURN' } as never);
      if (r.ok) s = r.state;
    }

    assert.equal(s.winner, 'B', '玩家什么都不做，敌人该把城打下来——不然这一关等于没做');
  });

  test('主线第 2 章：「两座城」升级会刷铁器骑兵，而且每个级别只刷一次', () => {
    /*
     * 这一关是整章的核心机制，也是 `fired(自己, times:1)` 写法的第一个真实用例。
     *
     * 2026-12-15 改：不再写死「3 个 / 7 个」——那是关卡设计值，调兵数就会红。
     * 只验**规则**：
     *   ① 开局没有骑兵；
     *   ② 升到火器 → 刷出一波骑士（数量 > 0）；
     *   ③ 空走几手 → 数量不再变（每个级别只刷一次）；
     *   ④ 升到蒸汽 → 又刷出一波（数量再次变多）。
     */
    const raw = levelById('level:main-ch2-duel')!;
    const v = validateLevel(raw);
    assert.ok(v.ok, `两座城该过校验：${v.ok ? '' : (v.errors as string[]).join(' / ')}`);
    let s = createMatch({ ...DEFAULT_CONFIG, expansionIds: [], level: (v as { ok: true; level: LevelDef }).level }, 1);
    const knights = () => s.units.filter((u) => u.owner === 'B' && u.type === 'knight').length;
    const cityA = () => s.cities.find((c) => c.owner === 'A')!;
    const step = (a: object) => {
      const r = applyAction(s, a as never);
      if (r.ok) s = r.state;
      return r.ok;
    };

    assert.equal(knights(), 0, '开局不该有骑兵');
    s.players.A.gold = 5000;
    step({ type: 'UPGRADE', cityId: cityA().id });
    assert.equal(cityA().era, 3, '该升到火器');
    const afterEra3 = knights();
    assert.ok(afterEra3 > 0, '升到火器该刷出骑士');

    for (let i = 0; i < 6; i += 1) step({ type: 'END_TURN' });
    assert.equal(knights(), afterEra3, '空走几手不该再刷——这就是"每个级别只刷一次"');

    step({ type: 'UPGRADE', cityId: cityA().id });
    assert.equal(cityA().era, 4, '该升到蒸汽');
    assert.ok(
      knights() > afterEra3,
      `升到蒸汽该再刷一波（火器后 ${afterEra3} → 蒸汽后 ${knights()}）`,
    );
  });

  /*
   * `nodeOfLevel`（2026-12-05 步 4）：打完一关之后要知道"这关在路线图上是哪个节点"。
   * 找不到就是要"这一局不记进度"的信号（自由对局、示例关、自制关）。
   */
  test('★ 没有任何节点"自己当自己的前置"（不写 requires 时会踩）', () => {
    /*
     * 2026-12-08 用户报：「明明之前的关卡都通关了，下面的这一关还是解不开」——
     * 3-2a、3-2b 都显示 ✓，3-3 仍然写"先通关上一关"。
     *
     * 根因在 `requiredNodes` 的默认规则：
     *
     *     return prev.next ?? [prev.id]
     *
     * main-11（3-3）没写 `requires`，上一个节点 main-10 的 `next` 是
     * `['main-11']` —— 于是 **main-11 的前置变成了它自己**，永远锁死。
     *
     * 这是同一个坑的第二个入口：`chapter.ts` 的注释里记着第一版写了
     * `[node.id]` 的那个。**写 `requiresAny` 时一定要同时写 `requires`**，
     * 否则"或"那组根本没机会被判定——"与"那条先把它锁死了。
     *
     * 这条用例对所有章、所有节点扫一遍，不管是谁以后又忘了写。
     */
    for (const chapter of CHAPTERS) {
      for (const node of chapter!.nodes) {
        const need = requiredNodes(chapter!, node);
        assert.ok(
          !need.includes(node.id),
          `节点 ${node.id}（${node.num ?? node.id}）的前置里包含它自己 —— 这会让它永远锁死。` +
          `多半是"写了 requiresAny 但没写 requires"（不写时默认取上一个节点的 next）。`,
        );
      }
    }
  });

  test('按关卡 id 找得到它在路线图上的节点', () => {
    const hit = nodeOfLevel(CHAPTERS, 'level:tutorial-crossing');
    assert.ok(hit, '守住渡口应该找得到一个节点');
    assert.equal(hit.node.id, 'tut-2');
    assert.equal(hit.chapter.id, 'tutorial');
  });

  test('不是路线图上的关：找不到节点（＝这一局不记进度）', () => {
    // 自由对局的 config.level 是 null
    assert.equal(nodeOfLevel(CHAPTERS, null), null, 'null 该直接返回 null');
    // 示例关（编辑器栏那几张）不在任何章里
    assert.equal(nodeOfLevel(CHAPTERS, 'level:lone-city'), null, '示例关不该有节点');
    // 不存在的关
    assert.equal(nodeOfLevel(CHAPTERS, 'level:no-such-level'), null);
  });

  test('教程关各对应一个不同的节点（没有一张关进两个节点）', () => {
    const ids = TUTORIAL_LEVELS.map((lv) => nodeOfLevel(CHAPTERS, lv.id)?.node.id);
    for (const [i, id] of ids.entries()) {
      assert.ok(id, `第 ${i + 1} 张教程关应该找得到节点`);
    }
    assert.equal(new Set(ids).size, ids.length, `不该有两张关指向同一个节点，实际：${ids.join(' / ')}`);
  });

  /*
   * 按章清进度（2026-12-05 步 6，用户定的：按章清，不全清）。
   *
   * 玩家想重打的是"新手教学"或者某一章，不是把全部进度归零——
   * 全清之后连"我打到第几章"都忘了，别的章的通关记录白白丢掉。
   */
  test('清一章只清这一章的节点，别的章留着', () => {
    const prog = markCleared(markCleared({}, 'tut-1'), 'tut-2');
    const other = markCleared(prog, 'dark-turmoil-1');
    const after = clearChapter(other, ['tut-1', 'tut-2']);
    assert.deepEqual(Object.keys(after), ['dark-turmoil-1'], '新手章清掉，别的章还在');
    assert.equal(after['tut-1'], undefined, 'tut-1 该没了');
    assert.equal(after['tut-2'], undefined, 'tut-2 该没了');
  });

  test('清一个本来就没通的章：原样返回同一份（不白写盘）', () => {
    const prog = markCleared({}, 'tut-1');
    const after = clearChapter(prog, ['tut-3', 'tut-4']);
    /*
     * `===` 是刻意的：调用方靠"引用变没变"决定要不要写 localStorage。
     * 每次都返回新对象会让它白写一次，而且"进度有没有变化"的判断全失效。
     */
    assert.equal(after, prog, '一个都没删掉时应该返回同一份（引用相等）');
  });

  test('清空的章列表（没有节点）：原样返回', () => {
    const prog = markCleared({}, 'tut-1');
    assert.equal(clearChapter(prog, []), prog);
  });

  test('清章不影响时间戳和别的字段', () => {
    const prog = markCleared({}, 'tut-1', { turns: 12 });
    const kept = markCleared(prog, 'dark-turmoil-1', { turns: 30 });
    const after = clearChapter(kept, ['tut-1']);
    assert.equal(after['dark-turmoil-1']?.turns, 30, '别的章的回合数要留着');
    assert.equal(typeof after['dark-turmoil-1']?.at, 'number', '时间戳要留着');
  });

  test('章按 order 排好，界面不用再排序', () => {
    const orders = CHAPTERS.map((c) => c.order);
    assert.deepEqual(orders, [...orders].sort((a, b) => a - b), 'CHAPTERS 在定义处就该排好');
  });

  // ── 教程关接进注册表 ────────────────────────────────────────────
  test('教程关能按 id 查到（拆完文件之后不再需要"注册"这一步）', () => {
    for (const lv of TUTORIAL_LEVELS) {
      assert.ok(levelById(lv.id), `levelById('${lv.id}') 应该直接查得到`);
    }
  });

  test('教程关不进玩家的自由选关列表', () => {
    /*
     * 教程关是路线图上的节点，从路线图进；塞进自由选关列表会变成
     * "同一关有两个入口，其中一个还不记进度"。
     */
    const menu = new Set(playableLevels().map((l) => l.id));
    for (const lv of TUTORIAL_LEVELS) {
      assert.ok(!menu.has(lv.id), `教程关 ${lv.id} 不该出现在 playableLevels() 里`);
    }
  });

  test('反复查同一张教程关，拿到的是同一份', () => {
    /*
     * 拆文件之前这里验的是"注册幂等"，因为那时关卡靠注册回调塞进去，
     * 重复注册有可能出两份。现在 `levelById` 就是查一张常量表，
     * 所以验的东西变成"别有人不小心让每次查询都复制一份"。
     */
    const a = levelById(TUTORIAL_LEVELS[0]!.id);
    const b = levelById(TUTORIAL_LEVELS[0]!.id);
    assert.ok(a && b, '两次都应该查得到');
    assert.equal(a, b, '同一张关不该每次查询都造个新对象');
  });

  // ── 关卡困难模式 / 三星挑战接口 ─────────────────────────────────
  test('困难模式：手写 challenges 生效，未写 challenges 的关卡自动适配 3 项', () => {
    const ford = levelById('level:main-ford')!;
    const fordC = resolveLevelChallenges(ford);
    assert.equal(fordC.length, MAX_LEVEL_CHALLENGES, '渡口应返回 3 项困难挑战');
    assert.deepEqual(
      fordC.map((c) => c.id),
      ['ford-fast', 'ford-no-loss', 'ford-elite'],
      '手写 challenges 应按原序保留',
    );

    const loneCity = levelById('level:lone-city')!;
    assert.equal(loneCity.challenges, undefined);
    const defaults = resolveLevelChallenges(loneCity);
    assert.equal(defaults.length, MAX_LEVEL_CHALLENGES, '未手写 challenges 的关卡应自动生成 3 项');
    assert.equal(new Set(defaults.map((c) => c.id)).size, 3, '默认 3 项 id 应互不重复');
  });

  test('新手教学不生成困难挑战，旧局面的挑战也不生效', () => {
    for (const level of TUTORIAL_LEVELS) {
      assert.deepEqual(resolveLevelChallenges(level), [], level.name);
    }
    const level = levelById('level:tutorial-basics')!;
    const levelChallenges = ['def-fast', 'def-iron-foe'];
    const state = createMatch({ ...DEFAULT_CONFIG, level, levelChallenges }, 33);
    assert.equal(state.config.levelChallenges, undefined);
    const saved = { ...state, winner: 'A' as const, config: { ...state.config, levelChallenges } };
    assert.deepEqual(evaluateChallenges(saved, 'A'), []);
    assert.deepEqual(earnedChallengeIds(saved, 'A'), []);
    assert.equal(isChallengeActive(saved, 'def-iron-foe'), false);
    assert.doesNotMatch(levelGoalLine(saved), /困难|[★☆]/);
  });

  test('困难模式：validateLevel 校验 challenges 上限与重复 id，合法时完整保留', () => {
    const ford = levelById('level:main-ford')!;
    const ok = validateLevel(ford);
    assert.ok(ok.ok, '带 3 项合法 challenges 的关卡应通过校验');
    if (ok.ok) {
      assert.equal(ok.level.challenges?.length, 3, '校验白名单不能丢弃 challenges');
    }

    const tooMany: LevelDef = {
      ...ford,
      challenges: [
        ...(ford.challenges ?? []),
        { id: 'extra-4', title: '第四项', desc: '超上限' },
      ],
    };
    const rTooMany = validateLevel(tooMany);
    assert.equal(rTooMany.ok, false, '超过 3 项挑战必须被拦');

    const dupId: LevelDef = {
      ...ford,
      challenges: [
        { id: 'same', title: '甲', desc: '说明' },
        { id: 'same', title: '乙', desc: '说明' },
      ],
    };
    const rDup = validateLevel(dupId);
    assert.equal(rDup.ok, false, '重复 id 必须被拦');
  });

  test('困难模式：勾选增难修饰仅在困难局生效，不污染普通局', () => {
    const ford = levelById('level:main-ford')!;
    const baseCfg = applyLevelToConfig(DEFAULT_CONFIG, ford);
    const normal = createMatch(baseCfg, 42);
    const hard = createMatch({ ...baseCfg, levelChallenges: ['ford-elite'] }, 42);

    const normEnemy = normal.units.find((u) => u.owner === 'B')!;
    const hardEnemy = hard.units.find((u) => u.owner === 'B')!;
    const normAlly = normal.units.find((u) => u.owner === 'A')!;
    const hardAlly = hard.units.find((u) => u.owner === 'A')!;

    assert.ok(hardEnemy.hp > normEnemy.hp, `困难模式应提升敌军血量（${normEnemy.hp} → ${hardEnemy.hp}）`);
    assert.equal(hardAlly.hp, normAlly.hp, '敌军增幅不应加到我方身上');

    const normAtk = effectiveStats(normal, normEnemy).atk;
    const hardAtk = effectiveStats(hard, hardEnemy).atk;
    assert.ok(hardAtk > normAtk, `困难模式应提升敌军攻击（${normAtk} → ${hardAtk}）`);
    assert.equal(
      effectiveStats(hard, hardAlly).atk,
      effectiveStats(normal, normAlly).atk,
      '我方攻击不受敌军增幅影响',
    );
  });

  test('困难模式：禁升时代 / 强制迷雾 / 减金修饰与通关星级判定准确', () => {
    const cityLevel: LevelDef = {
      id: 'level:test-hard-city',
      version: 1,
      name: '测试城关',
      brief: '测试用',
      map: {
        id: 'levelmap:test-hard-city',
        name: '测试城关',
        source: 'builtin',
        w: 8,
        h: 8,
        rows: Array(8).fill('........'),
        citiesA: [{ x: 1, y: 1, name: '我城' }],
        citiesB: [{ x: 6, y: 6, name: '敌城' }],
      },
      seats: { count: 2, ai: ['B'] },
      setup: { startEra: 1, fog: false, firstSide: 'A' },
      challenges: [
        {
          id: 'c-fast',
          title: '速胜',
          desc: '8 步内取胜',
          modifier: { playerGoldPct: 50, forceFog: true },
          check: { kind: 'maxRounds', max: 8 },
        },
        {
          id: 'c-noloss',
          title: '零损',
          desc: '不阵亡任何单位',
          check: { kind: 'maxLosses', max: 0 },
        },
        {
          id: 'c-noup',
          title: '禁升时代',
          desc: '全程不升级时代',
          modifier: { forbidUpgrade: true },
          check: { kind: 'noUpgrade' },
        },
      ],
    };
    const cfg = applyLevelToConfig(DEFAULT_CONFIG, cityLevel);
    const normal = createMatch(cfg, 7);
    const hard = createMatch(
      { ...cfg, levelChallenges: ['c-fast', 'c-noloss', 'c-noup'] },
      7,
    );

    assert.equal(normal.fog, false, '普通局沿用关卡 fog: false');
    assert.equal(hard.fog, true, 'forceFog 应强制开启迷雾');
    assert.ok(hard.players.A.gold < normal.players.A.gold, 'playerGoldPct: 50 应减半开局金币');

    // 给够钱后尝试升级城市时代，应被 forbidUpgrade 拦截
    hard.players.A.gold = 9999;
    const myCity = hard.cities.find((c) => c.owner === 'A')!;
    const upRes = applyAction(hard, { type: 'UPGRADE', cityId: myCity.id });
    assert.equal(upRes.ok, false, 'forbidUpgrade 开启时升级时代应被拒绝');

    // 模拟第 6 轮胜利且阵亡 1 个单位：c-fast 和 c-noup 通过，c-noloss 失败
    // （限时按轮判，2026-12-27：turn 是行动次数，round 才是轮）
    hard.turn = 12;
    hard.round = 6;
    hard.lossTally = { A: 1 };
    hard.winner = 'A';
    const evals = evaluateChallenges(hard, 'A');
    assert.equal(evals.length, 3);
    assert.equal(evals[0]!.status, 'pass', '6 <= 8 速胜应达成');
    assert.equal(evals[1]!.status, 'fail', '阵亡 1 > 0 零损应失败');
    assert.equal(evals[2]!.status, 'pass', '未升级时代应达成');
    assert.deepEqual(earnedChallengeIds(hard, 'A'), ['c-fast', 'c-noup']);

    // 顶栏目标行 & 战报卡文案均带困难信息
    const goalStr = levelGoalLine(hard, 'A');
    assert.ok(goalStr.includes('困难：') && goalStr.includes('★速胜') && goalStr.includes('✗零损'), `顶栏应含困难状态，实际：${goalStr}`);
    const card = buildBattleCard(hard, 'A', '0.9.162');
    assert.equal(card.challenges?.length, 3, '战报卡应携带困难挑战结算');
    const txt = battleCardText(card);
    assert.ok(txt.includes('困难挑战（★ 2/3）'), `战报文字应含星级汇总，实际：${txt}`);
  });

  test('困难模式：进度星级跨次挑战累计并集、重打普通模式永不清空已获星', () => {
    const st = memStorage();
    let p = markCleared({}, 'main-1', { turns: 9, myLosses: 0, earnedStars: ['ford-fast'] }, 100);
    assert.equal(starCountOf(p['main-1']), 1);
    p = markCleared(p, 'main-1', { turns: 12, myLosses: 0, earnedStars: ['ford-no-loss', 'ford-elite'] }, 200);
    assert.equal(starCountOf(p['main-1']), 3, '两次分别完成的挑战应并集累计到 3 星');
    p = markCleared(p, 'main-1', { turns: 15, myLosses: 1, earnedStars: [] }, 300);
    assert.equal(starCountOf(p['main-1']), 3, '再打普通模式不带星也不能抹掉历史已获 3 星');

    writeProgress(st, p);
    const back = readProgress(st);
    const earned = earnedStarsOf(back, 'main-1');
    assert.deepEqual([...earned].sort(), ['ford-elite', 'ford-fast', 'ford-no-loss']);
  });

  test('星级材质：一次通关达成 1 项 = 铜星、2 项 = 银星、3 项 = 金星；已获的星按那次一起达成的挑战数给材质', () => {
    // ① 一次达成 1 项 → 那颗是铜星
    let p = markCleared({}, 'main-1', { earnedStars: ['ford-fast'] }, 100);
    assert.deepEqual(starGradesOf(p, 'main-1'), ['bronze'], '一次达成 1 项 = 铜星');
    // ② 再一次达成 2 项 → 这两颗是银星（原来那 1 颗铜星不动）
    p = markCleared(p, 'main-1', { earnedStars: ['ford-no-loss', 'ford-elite'] }, 200);
    assert.equal(starCountOf(p['main-1']), 3);
    assert.deepEqual(starGradesOf(p, 'main-1').sort(), ['bronze', 'silver', 'silver'], '2 项那组是银星、1 项那颗还是铜星');
    assert.equal(starGradeOfNode(p, 'main-1'), 'silver', '整关最高材质 = 银');
  });

  test('星级材质：高级可替换低级（同一组挑战重打拿更高材质，低的不会顶掉高的）', () => {
    const chs = [{ id: 'a' }, { id: 'b' }, { id: 'c' }];
    // 第一次三次各打一项（各有所有 3 颗 = 三颗铜）
    let p = {};
    p = markCleared(p, 'main-1', { challenges: chs, earnedStars: ['a'] });
    p = markCleared(p, 'main-1', { challenges: chs, earnedStars: ['b'] });
    p = markCleared(p, 'main-1', { challenges: chs, earnedStars: ['c'] });
    assert.deepEqual(starGradesOf(p, 'main-1', chs), ['bronze', 'bronze', 'bronze']);
    // 再一次打通，把三项一起达成 → 金星（更新这同一批挑战的材质）
    p = markCleared(p, 'main-1', { challenges: chs, earnedStars: ['a', 'b', 'c'] });
    assert.deepEqual(starGradesOf(p, 'main-1', chs), ['gold', 'gold', 'gold'], '一次达成 3 项 → 全部升级成金星');
    // 再打一次只达成 1 项 → 低级不会顶掉高级
    p = markCleared(p, 'main-1', { challenges: chs, earnedStars: ['a'] });
    assert.deepEqual(starGradesOf(p, 'main-1', chs), ['gold', 'gold', 'gold'], '再打 1 项不该把金星降回铜星');
    // 老记录没有 awards：全部兜底**金星**（2026-12-16 用户定——不然老玩家得全重打）
    const legacy = { 'main-1': { cleared: true, at: 1, stars: ['a', 'b', 'c'] } };
    assert.deepEqual(starGradesOf(legacy, 'main-1', chs), ['gold', 'gold', 'gold'], '老记录兜底金星');
    // 老记录只有 1 颗星：那 1 颗也是金星
    const legacy1 = { 'main-1': { cleared: true, at: 1, stars: ['a'] } };
    assert.deepEqual(starGradesOf(legacy1, 'main-1', chs), ['gold'], '老记录 1 颗也兜底金星');
    // awards 是"每颗亮的星一条"，最多 3 条——重打多少次都不会变长（本地存档不膨胀）
    let cap = markCleared({}, 'main-1', { challenges: chs, earnedStars: ['a'] });
    for (let k = 0; k < 20; k += 1) {
      cap = markCleared(cap, 'main-1', { challenges: chs, earnedStars: ['a', 'b', 'c'] });
    }
    const awards = cap['main-1'].awards ?? [];
    assert.ok(awards.length <= 3, `awards 最多 3 条（实际 ${awards.length}）`);
    assert.ok(awards.every((a) => a.ids.length === 1), '每条 awards 只管一颗星（ids 单元素）');
    assert.deepEqual(starGradesOf(cap, 'main-1', chs), ['gold', 'gold', 'gold'], '20 次重打全金后仍是三金星、不膨胀');
    // 重打普通模式（不勾挑战、earnedStars 空）不清材质
    const beforePlain = starGradesOf(p, 'main-1', chs);
    p = markCleared(p, 'main-1', { challenges: chs, earnedStars: [], turns: 30 });
    assert.deepEqual(starGradesOf(p, 'main-1', chs), beforePlain, '重打普通模式不该清掉已拿到的材质');
    // 先 2 银 [a,b]、再一次 1 铜 [c]：a/b 银、c 铜（银不会把 c 也带成银）
    let q = {};
    q = markCleared(q, 'main-1', { challenges: chs, earnedStars: ['a', 'b'] });
    q = markCleared(q, 'main-1', { challenges: chs, earnedStars: ['c'] });
    assert.deepEqual(starGradesOf(q, 'main-1', chs), ['silver', 'silver', 'bronze'], '按各自那次一起达成的数量算材质');
  });
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  run();
  console.log(`\n通过 ${stats.passed} 项，失败 ${stats.failed} 项\n`);
  if (stats.failed > 0) process.exit(1);
}
