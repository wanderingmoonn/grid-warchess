// @ts-nocheck
/**
 * 剧情卡片的用例（2026-12-05 步 3.8）。
 *
 * 分两半：
 *   · **引擎侧**：事件里写 `card` 会被记进战报并带上 `card` 标记；
 *   · **界面侧**：`story-card.ts` 的"哪张还没看过"和"圈谁换算成哪几格"。
 *
 * 单独跑：`node --experimental-strip-types scripts/tests/story-card.test.ts`
 */
import { pathToFileURL } from 'node:url';
import { test, assert, stats } from './support.ts';
import { createMatch, DEFAULT_CONFIG } from '../../src/core/setup.ts';
import { validateLevel } from '../../src/core/level.ts';
import { highlightTiles, markCardSeen, clearSeenCards, nextUnseenCard } from '../../src/ui/story-card.ts';

/** 内存版 localStorage（`story-card.ts` 是直接读全局的，所以得挂一个上去） */
function withFakeStorage(fn: () => void): void {
  const map = new Map();
  const prev = (globalThis as any).localStorage;
  (globalThis as any).localStorage = {
    getItem: (k) => (map.has(k) ? map.get(k) : null),
    setItem: (k, v) => map.set(k, String(v)),
    removeItem: (k) => map.delete(k),
    clear: () => map.clear(),
    get length() { return map.size; },
    key: (i) => [...map.keys()][i] ?? null,
  };
  try {
    fn();
  } finally {
    if (prev === undefined) delete (globalThis as any).localStorage;
    else (globalThis as any).localStorage = prev;
  }
}

/**
 * 建一局。
 *
 * **注意：事件在 `createMatch` 里就跑了**（开局那一手算一次动作）。
 * 所以下面几处不再"建局 + 手动 runLevelEvents"——那样 `fired` 已经记上，
 * `runLevelEvents` 会早退（`events.every(e => fired.has(e.id))`），一条都不执行。
 * 第一版就是这么写的，表现为"战报里没有这条"，查了很久。
 */
function matchOf(events: any[], levelId = 'level:story-card-test') {
  const checked = validateLevel(levelWith(events));
  assert.ok(checked.ok, `这一关该过校验：${checked.ok ? '' : checked.errors?.join(' / ')}`);
  return createMatch({ ...DEFAULT_CONFIG, expansionIds: [], level: { ...checked.level, id: levelId } }, 1);
}

/** 一张最小关卡，只带事件 */
function levelWith(events) {
  return {
    id: 'level:story-card-test',
    version: 1,
    name: '剧情卡测试',
    map: {
      id: 'levelmap:story-card-test', name: '剧情卡测试', source: 'builtin',
      w: 8, h: 8,
      rows: ['........', '........', '........', '........', '........', '........', '........', '........'],
      citiesA: [{ x: 1, y: 1 }], citiesB: [{ x: 6, y: 6 }],
    },
    seats: { count: 2 },
    setup: { startEra: 1, firstSide: 'A', fog: false },
    events,
  };
}

export function run() {
  console.log('\n剧情卡片');

  // ── 引擎侧：card 动作 ────────────────────────────────────────────
  test('事件里写 card，战报里多一条带 card 标记的旁白', () => {
    const cur = matchOf([{ id: 'c1', when: { kind: 'turn', at: 1 }, do: [{ kind: 'card', text: '援军到了', title: '增援' }] }]);
    const hit = cur.log.find((e) => e.text === '援军到了');
    assert.ok(hit, `战报里应该有这条，实际：${cur.log.map((e) => e.text).join(' / ') || '空'}`);
    assert.equal(hit.open, true, '剧情卡是双方都该看到的');
    assert.equal(hit.system, true, '它是这一关自己发生的事，不是谁的动作');
    assert.ok(hit.card, '要带 card 标记，界面才知道该弹');
    assert.equal(hit.card.title, '增援');
  });

  test('card 不带 title / highlight 也能过校验', () => {
    const level = levelWith([{ id: 'c1', when: { kind: 'turn', at: 1 }, do: [{ kind: 'card', text: '只有正文' }] }]);
    const checked = validateLevel(level);
    assert.ok(checked.ok, checked.ok ? '' : checked.errors?.join(' / '));
  });

  test('card 正文为空 / 太长 / 标题太长 都被拦下', () => {
    const bad = (doAct) => validateLevel(levelWith([{ id: 'c1', when: { kind: 'turn', at: 1 }, do: [doAct] }]));
    assert.equal(bad({ kind: 'card', text: '' }).ok, false, '空正文该拦');
    assert.equal(bad({ kind: 'card', text: 'x'.repeat(121) }).ok, false, '超过 120 字该拦');
    assert.equal(bad({ kind: 'card', text: '正文', title: 'x'.repeat(25) }).ok, false, '标题超过 24 字该拦');
  });

  test('card 的 highlight 写错要报错，不能静默丢掉', () => {
    const bad = (highlight) => validateLevel(levelWith([{ id: 'c1', when: { kind: 'turn', at: 1 }, do: [{ kind: 'card', text: 'x', highlight }] }]));
    const unknownType = bad({ kind: 'unitType', type: 'no-such-unit' });
    assert.equal(unknownType.ok, false, '不认得的兵种该拦');
    const unknownKind = bad({ kind: 'nope' });
    assert.equal(unknownKind.ok, false, '认不出的 highlight 类型该拦');
    const ok = bad({ kind: 'unitType', type: 'militia' });
    assert.ok(ok.ok, `写得对的该过：${ok.ok ? '' : ok.errors?.join(' / ')}`);
  });

  // ── 界面侧：哪张还没看过 ────────────────────────────────────────
  test('没看过的卡会被挑出来；看过之后不再挑', () => {
    withFakeStorage(() => {
      /*
       * 两条都用第 1 回合：`turn` 是"到了就算"，所以建局时两条都会触发。
       * 想验"按战报顺序弹"，用同回合两条最直接。
       */
      const cur = matchOf([
        { id: 'c1', when: { kind: 'turn', at: 1 }, do: [{ kind: 'card', text: '第一张' }] },
        { id: 'c2', when: { kind: 'turn', at: 1 }, do: [{ kind: 'card', text: '第二张' }] },
      ]);

      const first = nextUnseenCard(cur);
      assert.ok(first, '该挑出一张');
      assert.equal(first.text, '第一张', '按战报顺序，先弹早的');
      markCardSeen(first.key);
      const second = nextUnseenCard(cur);
      assert.equal(second?.text, '第二张', '第一张看过之后轮到第二张');
      markCardSeen(second.key);
      assert.equal(nextUnseenCard(cur), null, '都看过就没得弹了');
    });
  });

  test('只挑带 card 标记的，普通 say 不会弹', () => {
    withFakeStorage(() => {
      const cur = matchOf([{ id: 's1', when: { kind: 'turn', at: 1 }, do: [{ kind: 'say', text: '这只是一行战报' }] }]);
      assert.ok(cur.log.some((e) => e.text === '这只是一行战报'), 'say 应该进战报');
      assert.equal(nextUnseenCard(cur), null, 'say 不该弹卡');
    });
  });

  test('同一张卡在两张关里算两张', () => {
    withFakeStorage(() => {
      const mk = (id) => matchOf([{ id: 'c1', when: { kind: 'turn', at: 1 }, do: [{ kind: 'card', text: '援军到了' }] }], id);
      const a = nextUnseenCard(mk('level:a'));
      markCardSeen(a.key);
      const b = nextUnseenCard(mk('level:b'));
      assert.ok(b, '换一张关，同一句话该重新弹');
    });
  });

  // ── 界面侧：圈哪几格 ────────────────────────────────────────────
  test('highlight 圈兵种：按当前局面找，不在数据里写坐标', () => {
    const level = levelWith([]);
    const checked = validateLevel(level);
    const s = createMatch({ ...DEFAULT_CONFIG, expansionIds: [], level: checked.level }, 1);
    s.units = [
      { id: 'u1', type: 'militia', owner: 'A', x: 2, y: 3, hp: 10, moved: false, acted: false, kills: 0 },
      { id: 'u2', type: 'militia', owner: 'B', x: 5, y: 5, hp: 10, moved: false, acted: false, kills: 0 },
    ];
    const tiles = highlightTiles(s, { kind: 'unitType', type: 'militia', owner: 'B' });
    assert.deepEqual(tiles, [{ x: 5, y: 5 }], '只圈 B 家的那个');
    const all = highlightTiles(s, { kind: 'unitType', type: 'militia' });
    assert.equal(all.length, 2, '不写 owner 就都圈');
  });

  test('highlight 圈城：按席位找', () => {
    const level = levelWith([]);
    const checked = validateLevel(level);
    const s = createMatch({ ...DEFAULT_CONFIG, expansionIds: [], level: checked.level }, 1);
    const tiles = highlightTiles(s, { kind: 'city', seat: 'B' });
    /*
     * 圈的是**整座城**（2×2 四格），不是左上角一格。
     * 只给一格的话，城建筑画在 2×2 中下部，高亮被挡掉大半，看起来像没圈
     * （2026-12-05 截图实测踩到的）。
     */
    assert.equal(tiles.length, 4, `B 家有一座 2×2 的城，该圈 4 格，实际 ${tiles.length}`);
    assert.deepEqual(
      tiles.slice().sort((a, b) => a.y - b.y || a.x - b.x),
      [{ x: 6, y: 6 }, { x: 7, y: 6 }, { x: 6, y: 7 }, { x: 7, y: 7 }],
      '应该是左上角起的 2×2',
    );
  });

  test('圈不到东西时不报错，只是空数组（剧情不该因为兵死了就不演）', () => {
    const level = levelWith([]);
    const checked = validateLevel(level);
    const s = createMatch({ ...DEFAULT_CONFIG, expansionIds: [], level: checked.level }, 1);
    s.units = [];
    assert.deepEqual(highlightTiles(s, { kind: 'unitType', type: 'hussar' }), []);
    assert.deepEqual(highlightTiles(s, undefined), []);
  });

  test('清掉"看过了"之后会重新弹', () => {
    withFakeStorage(() => {
      const cur = matchOf([{ id: 'c1', when: { kind: 'turn', at: 1 }, do: [{ kind: 'card', text: '重看' }] }]);
      markCardSeen(nextUnseenCard(cur).key);
      assert.equal(nextUnseenCard(cur), null);
      clearSeenCards();
      assert.ok(nextUnseenCard(cur), '清完之后该重新弹');
    });
  });

  test('存不进去时（隐私模式）不抛，只是会重复弹', () => {
    const prev = (globalThis as any).localStorage;
    (globalThis as any).localStorage = {
      getItem: () => { throw new Error('nope'); },
      setItem: () => { throw new Error('nope'); },
      removeItem: () => { throw new Error('nope'); },
    };
    try {
      const s = { log: [], config: { level: { id: 'x' } } };
      assert.equal(nextUnseenCard(s), null, '读不到就当没有');
      markCardSeen('x');
      clearSeenCards();
    } finally {
      if (prev === undefined) delete (globalThis as any).localStorage;
      else (globalThis as any).localStorage = prev;
    }
  });
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  run();
  console.log(`\n通过 ${stats.passed} 项，失败 ${stats.failed} 项\n`);
  if (stats.failed > 0) process.exit(1);
}
