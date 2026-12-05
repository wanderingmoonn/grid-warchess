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
  missingNodes,
  nodeState,
  requiredNodes,
  spotOf,
  viewChapter,
  type Chapter,
} from '../../src/core/chapter.ts';
import {
  clearedSet,
  clearProgressStorage,
  markCleared,
  PROGRESS_KEY,
  readProgress,
  writeProgress,
} from '../../src/storage/chapter-progress.ts';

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
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  run();
  console.log(`\n通过 ${stats.passed} 项，失败 ${stats.failed} 项\n`);
  if (stats.failed > 0) process.exit(1);
}
