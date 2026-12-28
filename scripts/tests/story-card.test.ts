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
import { readFileSync } from 'node:fs';
import { test, assert, stats } from './support.ts';
import { createMatch, DEFAULT_CONFIG } from '../../src/core/setup.ts';
import { validateLevel } from '../../src/core/level.ts';
import { applyAction } from '../../src/core/rules.ts';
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

  test('★ 重打同一关时剧情卡要重新弹（2026-12-06）', () => {
    /*
     * 用户报的：「打已经打过的关卡中的 card 动作又消失了，没有 card 出来。」
     *
     * 原因是"看过就不弹"的记录是**跨局永久**的：它按"关卡+回合+文本"做键，
     * 重打同一关时三样全一样 → 判定看过 → 不弹。
     *
     * 用户的决定：「每次开新局都重弹」。所以 `clearSeenCards()` 的语义
     * 现在是"**这一局内**别重复弹同一张"——只防 render 每帧扫到同一条。
     * `launchMatch()` 里每次开新局都会调它。
     */
    withFakeStorage(() => {
      const build = () =>
        matchOf([{ id: 'c1', when: { kind: 'turn', at: 1 }, do: [{ kind: 'card', text: '城中心站着一个人。' }] }]);

      const first = nextUnseenCard(build());
      assert.ok(first, '第一局该弹');
      markCardSeen(first.key);
      assert.equal(nextUnseenCard(build()), null, '同一局里不该重复弹——它防的是 render 每帧扫到');

      /* 开新局：`launchMatch` 会调这个 */
      clearSeenCards();
      assert.ok(nextUnseenCard(build()), '重打同一关必须重新弹');
    });
  });

  test('只挑带 card 标记的，普通 say 不会弹', () => {
    withFakeStorage(() => {
      const cur = matchOf([{ id: 's1', when: { kind: 'turn', at: 1 }, do: [{ kind: 'log', text: '这只是一行战报' }] }]);
      assert.ok(cur.log.some((e) => e.text === '这只是一行战报'), 'say 应该进战报');
      assert.equal(nextUnseenCard(cur), null, 'say 不该弹卡');
    });
  });

  test('★ 战报被裁（下标全部平移）之后，看过的卡不会再弹', () => {
    /*
     * 2026-12-06，用户报的：「card 动作要么不出现，要么出现在错误的位置」。
     *
     * 根因：卡片 key 的结尾拼了这条战报在 `state.log` 里的**下标**。
     * 而 `rules.ts` 里战报超过 120 条就 `splice(0, len-120)` 切掉最老的，
     * 一切，所有下标整体往前平移 → key 全变 → 看过的重新弹、
     * 没看的可能和旧 key 撞上而永远不弹。
     *
     * 这一条钉住：**同一个关卡、同一回合、同一句话，无论它在数组的哪个位置，
     * key 都必须一样。**
     */
    withFakeStorage(() => {
      const card = (turn: number, text: string) =>
        ({ turn, player: 'A', text, open: true, system: true, card: { title: 'T' } }) as never;
      const filler = (n: number, tag: string) =>
        Array.from({ length: n }, (_, i) => ({ turn: 1, player: 'A', text: `${tag}${i}`, open: true, system: true }) as never);
      const at = (log: unknown[]) => ({ log, config: { level: { id: 'level:x' } } }) as never;

      const cardEntry = card(3, '守住城门');
      /* 同一条卡放在两个差很远的下标上，key 必须一致 */
      const logA = [...filler(5, 'a'), cardEntry];
      const logB = [...filler(80, 'b'), cardEntry];
      const keyA = nextUnseenCard(at(logA))?.key;
      const keyB = nextUnseenCard(at(logB))?.key;
      assert.ok(keyA, '该挑得到');
      assert.equal(keyA, keyB, '同一条卡换个下标必须还是同一个 key（不然裁剪之后会乱弹）');

      /* 看过之后，两个位置都不该再弹 */
      markCardSeen(keyA!);
      assert.equal(nextUnseenCard(at(logA)), null, '看过的卡不该因为下标变了又弹一次');
      assert.equal(nextUnseenCard(at(logB)), null, '同上');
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

  /*
   * ── 接线（2026-12-05 修过的三个 bug）──────────────────────────
   *
   * 这三个都不是"函数写错了"，是**没人调它 / 条件写窄了**。
   * 所以用例盯的不是函数的返回值，是"接线有没有断"。
   * 用源码断言而不是点 DOM：这几条接在 `main.ts` 的主循环里，
   * jsdom 里点棋盘点不出真实路径，而断线这件事一行正则就看得住。
   */
  test('主循环在动作成功后按动作前的地形记教学成绩，失败操作不计入', () => {
    const src = readFileSync('src/main.ts', 'utf8');
    /*
     * 找主循环里那段：`const before = state;` … `applyAction(state, action);`
     * 成功后用 before 记录开火时的地形，不能拿移动后的站位倒推。
     *
     * 断了会怎样：第 2 关结算永远说"弓手一次都没从丘陵上开火"
     * （空日志让"要求型"判定永远失败）；第 4 关反过来——
     * 空日志让"禁止型"判定永远通过，那一课的判据就形同虚设。
     */
    const at = src.indexOf('const before = state;');
    assert.ok(at > 0, '主循环里应该还有 `const before = state;`');
    // 允许结算显式传入操作者及本次表现记录，仍然要求在旧盘面上执行同一条指令。
    const call = src.slice(at).match(/const result = applyAction\(state, action(?:, actor(?:, trace)?)?\);/);
    assert.ok(call?.index, '这之后应该是 applyAction');
    const applyAt = at + call.index;
    const replaceAt = src.indexOf('state = result.state', applyAt);
    const noteAt = src.indexOf('tutorialNote(action, before)', at);
    assert.ok(noteAt > applyAt && noteAt < replaceAt, '成功后应使用旧盘面记录本次动作');
    assert.match(src.slice(applyAt, noteAt), /if\s*\(!result\.ok\)[\s\S]*return false/, '失败操作必须先返回');
  });

  test('带引导的局，赢了之后也要记进度', () => {
    const src = readFileSync('src/main.ts', 'utf8');
    /*
     * 原来条件是 `!tutorial.tutorialOn() && state.winner === me()`，
     * 而新手四关全都带引导 → 2/3/4 关的进度全被跳过 → 打通了也不解锁下一关。
     */
    const at = src.indexOf('function recordChapterClear');
    assert.ok(at > 0, '应该还有 recordChapterClear');
    /*
     * 往回调一段找调用点。
     *
     * 窗口从 4000 放宽到 12000（2026-12-06）：`recordChapterClear` 前面
     * 又插了几个函数（`nextOfNode` 等），4000 字符已经不够。
     * **这类"按字符距离找"的断言本来就脆**，但改成 AST 分析不值当——
     * 放宽窗口 + 断言"找得到"就够拦住"条件被改坏"。
     */
    const callArea = src.slice(Math.max(0, at - 12000), at);
    assert.ok(callArea.includes('recordChapterClear()'), '应该找得到调用');
    assert.ok(!/!tutorial\.tutorialOn\(\)\s*&&\s*state\.winner/.test(callArea),
      '记进度的条件里不该再有 `!tutorial.tutorialOn()`——那会把带引导的关全跳过');
  });

  test('战报卡不再只给第 1 关', () => {
    /*
     * 只扫**代码行**，跳过注释：修这个 bug 的注释里正好引用了那行旧条件，
     * 扫全文会把自己写的说明当成残留（第一次就是这么误报的）。
     */
    const lines = readFileSync('src/main.ts', 'utf8').split('\n')
      .filter((l) => { const t = l.trim(); return !t.startsWith('*') && !t.startsWith('//') && !t.startsWith('/*'); });
    const hit = lines.filter((l) => l.includes('tutorialLesson() ?? 1) === 1'));
    assert.deepEqual(hit, [],
      '战报卡的显示条件里不该再按"第几课"卡——2/3/4 关打通了也该能生成');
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

  // ── 自引用的 fired：写"每个级别只触发一次"用的（2026-12-06） ──────────
  /*
   * 主线的"升一次时代刷一波兵"靠这个写法，所以这里钉住两件事：
   *   ① 校验**不能**把 `fired(自己, times:1)` 当成"永远不触发"拦下来；
   *   ② 它真的只在第一次生效，之后不再重复。
   *
   * 为什么这条要单独钉：校验里那条"引用了它自己"原来是一律禁止的，
   * 2026-12-06 才放宽成"带 times>=1 才放行"。以后有人觉得"自引用很怪"
   * 把它改回去，主线那一套就会集体失效——而且不报错，只是兵不刷了。
   */
  test('自引用 fired(自己, times:1)：过了校验，而且只触发一次', () => {
    const events = [
      { id: 'seen', when: { kind: 'cityEra', seat: 'A', value: 2 }, do: [{ kind: 'log', text: '升了' }] },
      {
        id: 'wave', repeat: true,
        when: {
          all: [
            { kind: 'cityEra', seat: 'A', value: 2 },
            { not: { all: [{ kind: 'fired', id: 'seen' }, { kind: 'fired', id: 'wave', times: 1 }] } },
          ],
        },
        do: [{ kind: 'spawn', owner: 'B', units: [{ type: 'militia', x: 6, y: 5 }] }],
      },
    ];
    const checked = validateLevel(levelWith(events));
    assert.ok(checked.ok, `自引用 times:1 该过校验，实际：${checked.ok ? '' : checked.errors?.join(' / ')}`);
    /*
     * 开局时代是 1，条件还不成立；给钱让 A 升到 2，这一手就该刷。
     * 之后再走几步不该变多——这是这条写法真正的价值：**不会每手都刷**。
     */
    let s = matchOf(events);
    const waves = () => s.levelState?.counts?.wave ?? 0;
    assert.equal(waves(), 0, '还没升级，不该刷');
    s.players.A.gold = 5000;
    const city = s.cities.find((c: { owner: string }) => c.owner === 'A');
    const r = applyAction(s, { type: 'UPGRADE', cityId: city.id } as never);
    assert.ok(r.ok, `升级该成功：${r.ok ? '' : r.reason}`);
    s = r.state;
    assert.equal(waves(), 1, '升到铁器那一手就该刷一波');
    for (let i = 0; i < 4; i += 1) {
      const rr = applyAction(s, { type: 'END_TURN' } as never);
      if (rr.ok) s = rr.state;
    }
    assert.equal(waves(), 1, '之后不该再刷——这就是"每个级别只触发一次"');
  });

  test('不带 times 的自引用仍然被拦（它真的永远不会触发）', () => {
    const checked = validateLevel(
      levelWith([{ id: 'x', when: { kind: 'fired', id: 'x' }, do: [{ kind: 'log', text: '?' }] }]),
    );
    assert.ok(!checked.ok, '不带 times 的自引用该被拦');
    assert.ok(
      checked.ok === false && checked.errors.some((e: string) => e.includes('引用了它自己')),
      '错误信息要点明是自引用',
    );
  });

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  run();
  console.log(`\n通过 ${stats.passed} 项，失败 ${stats.failed} 项\n`);
  if (stats.failed > 0) process.exit(1);
}
