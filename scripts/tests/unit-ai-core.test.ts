// @ts-nocheck
/**
 * 核心自带的通用单兵行为（`core:` 前缀）的用例（2026-12-06）。
 *
 * 验的是"四种意图**真的不一样**"。这一层最容易出的错不是崩，是
 * **四种行为算出同一个动作**——那样看起来一切正常，实际关卡里
 * 敌人还是一坨往一个方向走。
 *
 * 所以这里的用例都**拉开距离**：全平原、只有一个贴脸敌人的场景下，
 * 四种行为本来就该都"走过去打它"，那种场景验不出东西。
 *
 * 单独跑：`node --experimental-strip-types scripts/tests/unit-ai-core.test.ts`
 */
import { pathToFileURL } from 'node:url';
import { test, assert, stats } from './support.ts';
import { createMatch, DEFAULT_CONFIG } from '../../src/core/setup.ts';
import { validateLevel } from '../../src/core/level.ts';
import { playerView } from '../../src/core/fog.ts';
import { abilityApi, applyAction } from '../../src/core/rules.ts';
import { nextClaimedAction } from '../../src/core/unit-ai-turn.ts';
import { CORE_UNIT_AI } from '../../src/core/unit-ai-core.ts';

/**
 * 造一局：我方 probe 在 `probePos`，敌方兵在 `foes`，敌城（A 的城）在 `foeCity`。
 *
 * A 的城必须写、而且要离开 probe——第一版把它放在 (1,1)、probe 在 (2,2)，
 * 结果 `siege-runner` 真的能砸到它（距离 1），用例就验不出"朝远处的城推进"。
 */
function scene(opts: {
  probePos: [number, number];
  foes: Array<[string, number, number]>;
  foeCity: [number, number];
  range?: number;
  move?: number;
  /** 默认关雾（`fog: false`），测搜索时传 `fog: true` */
  fog?: boolean;
  /** 这几个兵先用掉移动力（模拟"这一手已经走过"） */
  movedTypes?: string[];
  /**
   * 自定义地形行（2026-12-08 加）。
   *
   * 不传就是全平地。测"绕河""翻山"这类**寻路**行为时必须传——
   * 全平地上"直线距离"和"实际步数"永远一致，测不出两者差别。
   */
  rows?: string[];
}) {
  const raw = {
    id: 'level:core-ai-test',
    version: 1,
    name: 'core ai 测试',
    map: {
      id: 'levelmap:core-ai-test',
      name: 'core ai 测试',
      source: 'builtin',
      w: 16,
      h: 16,
      rows: opts.rows ?? Array(16).fill('................'),
      citiesA: [{ x: opts.foeCity[0], y: opts.foeCity[1] }],
      citiesB: [{ x: 1, y: 1 }],
    },
    seats: { count: 2, ai: ['B'] },
    setup: { startEra: 2, firstSide: 'B', fog: opts.fog === true },
    units: {
      probe: {
        id: 'probe',
        name: '测试兵',
        short: '测',
        era: 2,
        category: 'combat',
        cost: 50,
        move: 3,
        atk: 15,
        armor: 2,
        maxHp: 30,
        range: opts.range ?? 1,
        vision: opts.fog ? 3 : 8,
        move: opts.move ?? 3,
      },
    },
    deploy: {
      B: [{ type: 'probe', x: opts.probePos[0], y: opts.probePos[1] }],
      A: opts.foes.map(([type, x, y]) => ({ type, x, y })),
    },
    events: [],
  };
  const v = validateLevel(raw);
  assert.ok(v.ok, `测试局该过校验：${v.ok ? '' : (v.errors as string[]).join(' / ')}`);
  const s = createMatch({ ...DEFAULT_CONFIG, expansionIds: [], level: (v as { ok: true; level: unknown }).level }, 1);
  if (opts.movedTypes) {
    for (const u of s.units) if (opts.movedTypes.includes(u.type)) u.moved = true;
  }
  const pv = playerView(s, 'B');
  const view = pv.state;
  const probe = view.units.find((u: { type: string }) => u.type === 'probe');
  const foes = view.units.filter((u: { owner: string }) => u.owner === 'A');
  const allies = view.units.filter((u: { owner: string }) => u.owner === 'B');
  return { s, view, probe, foes, allies, def: s.unitTypes.probe!, visible: new Set(pv.visible) };
}

/** 调一个 profile，拿回它的 claim */
function claimOf(name: string, sc: ReturnType<typeof scene>) {
  const fn = CORE_UNIT_AI[name];
  assert.ok(fn, `该有 ${name} 这个行为`);
  const r = fn({
    state: sc.view,
    visible: sc.visible,
    unit: sc.probe,
    def: sc.def,
    api: abilityApi,
    candidates: [],
    rejected: new Set(),
    foes: sc.foes,
    allies: sc.allies,
  });
  assert.ok(r.claim, `${name} 该接管（这一层的意图就是"整回合归我")`);
  return r.claim;
}

/** 一串动作的描述（人话，断言失败时能直接看懂） */
function describe(claim: { actions: Array<{ type: string; x?: number; y?: number }> }) {
  if (claim.actions.length === 0) return '不动';
  return claim.actions
    .map((a) =>
      a.type === 'MOVE' ? `走到(${a.x},${a.y})` : a.type === 'ATTACK' ? '打人' : a.type === 'SIEGE' ? '砸城' : a.type,
    )
    .join('+');
}

export function run() {
  console.log('\n核心单兵行为（core:）');

  test('警戒兵待命后，友军在同一回合探出敌人仍能补射', () => {
    const { s } = scene({ probePos: [5, 8], range: 5, fog: true, foes: [['militia', 10, 8]], foeCity: [13, 13] });
    const guard = s.units.find(u => u.type === 'probe');
    const enemy = s.units.find(u => u.owner === 'A');
    const scout = { ...guard, id: 'scout', x: 5, y: 9 };
    guard.custom = { unitAiProfile: 'core:sentry', unitAiAutonomy: 1 };
    s.units.push(scout);
    assert.equal(nextClaimedAction(s, new Set()), null);
    const step = applyAction(s, { type: 'MOVE', unitId: scout.id, x: 8, y: 9 }, 'B');
    assert.ok(step.ok);
    const shot = nextClaimedAction(step.state, new Set());
    assert.equal(shot?.type, 'ATTACK');
    assert.equal(shot.unitId, guard.id);
    assert.equal(shot.targetId, enemy.id);
    const hit = applyAction(step.state, shot, 'B');
    assert.ok(hit.ok);
    assert.equal(nextClaimedAction(hit.state, new Set()), null);
  });

  test('核心单兵行为均已注册', () => {
    /*
     * 2026-12-06 加的后四种：用户提的「给单兵 ai 设计更丰富的索敌选项」。
     * 走路和 `chaser` 一样，只有开火时"先打谁"不同。
     */
    assert.deepEqual(
      Object.keys(CORE_UNIT_AI).sort(),
      [
        'core:chaser',
        'core:finisher',
        'core:flee',
        'core:flee-east',
        'core:hunter',
        'core:kiter',
        'core:kiter-sniper',
        /* 2026-12-08：用户要的"会主动推进"的版本（字母序在 kiter-sniper 之后） */
        'core:marcher',
        'core:patrol',
        'core:raider',
        'core:sentry',
        /* 2026-12-15：4-4 船督——攻城优先，砸不到城时能打到人就打 */
        'core:siege-chaser',
        'core:siege-runner',
        'core:sniper',
      ],
      '十四种行为都要在表里（含巡逻、守点与 siege-chaser）',
    );
  });

  /*
   * ── 索敌（2026-12-06，用户提的"更丰富的索敌选项"）───────────────
   *
   * 用户原话：「敌方 ai 远程兵不会打后排，我觉得可以给单兵 ai 设计一些
   * 更丰富的索敌选项，比如先打射程远的，先打威胁大的（攻击力强），先打血少的」。
   *
   * **验法**：把两个敌人摆在同一片射程里，只差"打谁"。
   * 如果走得远近不同，验出来的就不是索敌、是走路——那是另一种行为。
   *
   * 默认兵种表里挑三个数值清楚的：
   *   民兵 militia  攻 13 / 血 28 / 射程 1   ← 近战，血多
   *   弓手 archer   攻 12 / 血 20 / 射程 2   ← 远程，血少
   *   骑士 knight   攻 17 / 血 40 / 射程 1   ← 近战，攻最高
   */
  test('sniper：同样够得着时先打远程，不先啃血多的近战', () => {
    /* 弓手在 (9,8) 射程 2 够得着；民兵在 (8,9) 也够得着 */
    const sc = scene({ probePos: [8, 8], foes: [['militia', 8, 9], ['archer', 9, 8]], foeCity: [13, 13] });
    const c = claimOf('core:sniper', sc);
    assert.equal(c.actions[c.actions.length - 1].type, 'ATTACK', '该开火');
    const hit = sc.foes.find((f: { id: string }) => f.id === (c.actions[c.actions.length - 1] as { targetId: string }).targetId);
    assert.equal(hit?.type, 'archer', `该打弓手（远程），实际打了 ${hit?.type}`);
  });

  test('sniper：和 chaser 打的人不一样（证明索敌真的生效）', () => {
    const sc = scene({ probePos: [8, 8], foes: [['militia', 8, 9], ['archer', 9, 8]], foeCity: [13, 13] });
    const pick = (name: string): string | undefined => {
      const c = claimOf(name, sc);
      const last = c.actions[c.actions.length - 1] as { type: string; targetId?: string };
      return sc.foes.find((f: { id: string }) => f.id === last.targetId)?.type;
    };
    /*
     * 默认（`chaser`）打**血最多的**＝民兵 28 血；
     * `sniper` 打**远程**＝弓手。两个打同一个人，就说明索敌没接上。
     */
    assert.equal(pick('core:chaser'), 'militia', 'chaser 按默认规则打血最多的');
    assert.equal(pick('core:sniper'), 'archer', 'sniper 该打远程');
  });

  test('hunter：先打攻击力最高的，**即使它血不是最多的**', () => {
    /*
     * 要验"按攻击排"而不是"按血量排"，两个敌人必须**血量和攻击的排序相反**：
     *   民兵 调成 50 血 / 攻 13   ← 血最多，攻最低
     *   骑士 40 血 / 攻 17        ← 血少，攻最高
     * 这样 `chaser`（打血最多）会打民兵，`hunter`（打攻最高）该打骑士。
     * 两个打同一个人，就说明 hunter 退化成 chaser 了。
     */
    const sc = scene({ probePos: [8, 8], foes: [['militia', 8, 9], ['knight', 9, 8]], foeCity: [13, 13] });
    sc.foes.find((f: { type: string }) => f.type === 'militia')!.hp = 50;
    const pick = (name: string): string | undefined => {
      const c = claimOf(name, sc);
      const last = c.actions[c.actions.length - 1] as { type: string; targetId?: string };
      return sc.foes.find((f: { id: string }) => f.id === last.targetId)?.type;
    };
    assert.equal(pick('core:chaser'), 'militia', '默认打血最多的（民兵 50）');
    assert.equal(pick('core:hunter'), 'knight', 'hunter 该打攻最高的骑士（17 > 13）');
  });

  test('finisher：先打残血的', () => {
    const sc = scene({ probePos: [8, 8], foes: [['militia', 8, 9], ['knight', 9, 8]], foeCity: [13, 13] });
    /* 把民兵打成残血：3 血 */
    const weak = sc.foes.find((f: { type: string }) => f.type === 'militia');
    assert.ok(weak);
    weak.hp = 3;
    const c = claimOf('core:finisher', sc);
    const last = c.actions[c.actions.length - 1] as { type: string; targetId?: string };
    const hit = sc.foes.find((f: { id: string }) => f.id === last.targetId);
    assert.equal(hit?.type, 'militia', `该补掉 3 血的民兵，实际打了 ${hit?.type}`);
  });

  test('finisher 和 chaser 在同一局面下打的人不同', () => {
    /* 血最多的＝骑士 40；残血的＝民兵 3。两个行为该各打各的 */
    const sc = scene({ probePos: [8, 8], foes: [['militia', 8, 9], ['knight', 9, 8]], foeCity: [13, 13] });
    sc.foes.find((f: { type: string }) => f.type === 'militia')!.hp = 3;
    const pick = (name: string): string | undefined => {
      const c = claimOf(name, sc);
      const last = c.actions[c.actions.length - 1] as { type: string; targetId?: string };
      return sc.foes.find((f: { id: string }) => f.id === last.targetId)?.type;
    };
    assert.equal(pick('core:chaser'), 'knight', '默认打血最多的骑士');
    assert.equal(pick('core:finisher'), 'militia', 'finisher 补掉残血民兵');
  });

  test('chaser：朝最近的敌人去，不理会城', () => {
    /* 敌人远在 (11,12)，城在 (13,12)——两个方向差不多，但它只认人 */
    const sc = scene({ probePos: [2, 12], foes: [['militia', 11, 12]], foeCity: [13, 2] });
    const c = claimOf('core:chaser', sc);
    assert.ok(describe(c) !== '不动', '该往前动');
    assert.ok(
      !c.actions.some((a: { type: string }) => a.type === 'SIEGE'),
      'chaser 不该砸城',
    );
  });

  test('chaser：原地能打到就先打，不为走位放过一次白打的伤害', () => {
    const sc = scene({ probePos: [8, 8], foes: [['militia', 9, 8]], foeCity: [13, 13] });
    const c = claimOf('core:chaser', sc);
    assert.equal(describe(c), '打人', '贴脸就该直接打');
  });

  test('siege-runner：朝敌城去，和 chaser 走的方向不一样', () => {
    /*
     * 敌人和城在**两个相反的方向**：
     *   · 敌人在左上 (2,2)、城在右下 (13,13)，单位在正中 (7,7) 附近；
     *   · chaser 该往左上、siege-runner 该往右下。
     * 两个走同一个方向就说明判据用错了。
     */
    const sc = scene({ probePos: [7, 7], foes: [['militia', 1, 1]], foeCity: [13, 13] });
    const chase = claimOf('core:chaser', sc);
    const siege = claimOf('core:siege-runner', sc);
    assert.equal(chase.actions[0].type, 'MOVE');
    assert.equal(siege.actions[0].type, 'MOVE');
    const chaseLeftUp = chase.actions[0].x! < 7 || chase.actions[0].y! < 7;
    const siegeRightDown = siege.actions[0].x! > 7 || siege.actions[0].y! > 7;
    assert.ok(chaseLeftUp, `chaser 该往敌人那边（左上），实际 ${describe(chase)}`);
    assert.ok(siegeRightDown, `siege-runner 该往城那边（右下），实际 ${describe(siege)}`);
  });

  test('siege-runner：够得着城就砸，不被旁边的兵吸住', () => {
    /* 移到城边，旁边放个兵：砸城优先于打人 */
    const sc = scene({ probePos: [11, 12], foes: [['militia', 10, 12]], foeCity: [13, 12] });
    const c = claimOf('core:siege-runner', sc);
    assert.ok(
      c.actions.some((a: { type: string }) => a.type === 'SIEGE'),
      `够得着城就该砸城，实际 ${describe(c)}`,
    );
  });

  test('siege-chaser：够得着城就砸（和 siege-runner 一样，砸城优先）', () => {
    const sc = scene({ probePos: [11, 12], foes: [['militia', 10, 12]], foeCity: [13, 12] });
    const c = claimOf('core:siege-chaser', sc);
    assert.ok(
      c.actions.some((a: { type: string }) => a.type === 'SIEGE'),
      `够得着城就该砸城，实际 ${describe(c)}`,
    );
  });

  test('siege-chaser：砸不到城、旁边有能打的敌人 → 也**先朝城走**（不被原地吸住）', () => {
    /*
     * 2026-12-15 用户改口径：「这个 siege-chaser 改成**不论如何都先往最近城市靠近**，
     * 然后再判断攻击哪个目标。现在这个 ai 会先攻击后导致不往城市走。」
     * 局面：probe 在 (6,10)，旁边 (5,10) 有个民兵（原地够得着），敌城在 (14,14) 远。
     *   · 旧版：原地能打到人 → ATTACK（停在原地，不往城走）；
     *   · 现在：先朝城走（MOVE，x 变大）；走到 (9,10) 后够不着民兵 → 只走不打。
     *   · siege-runner（对照）：也朝城走、不打人——两者这一手一样。
     */
    const sc = scene({ probePos: [6, 10], foes: [['militia', 5, 10]], foeCity: [14, 14] });
    const c = claimOf('core:siege-chaser', sc);
    const move = c.actions.find((a: { type: string }) => a.type === 'MOVE') as { x: number; y: number } | undefined;
    assert.ok(move, `先往城走（不是原地打），实际 ${describe(c)}`);
    assert.ok(move!.x > 6, `该朝城的方向走（x 变大），实际 ${describe(c)}`);
    assert.ok(
      !c.actions.some((a: { type: string }) => a.type === 'ATTACK'),
      `先走位、走完够不着就不打，实际 ${describe(c)}`,
    );
  });

  test('siege-chaser：走到离城更近的落点后，够得着敌人就顺手打（先走后打）', () => {
    /*
     * 同一个「先走位 → 再判断攻击目标」：probe (6,10)、民兵 (8,10)（朝城走一步后够得着）、
     * 城 (14,14)。期望：MOVE（朝城）+ ATTACK（走完打）。
     */
    const sc = scene({ probePos: [6, 10], foes: [['militia', 8, 10]], foeCity: [14, 14] });
    const c = claimOf('core:siege-chaser', sc);
    assert.ok(
      c.actions.some((a: { type: string }) => a.type === 'MOVE') &&
        c.actions.some((a: { type: string }) => a.type === 'ATTACK'),
      `先走位、走完能打到就打，实际 ${describe(c)}`,
    );
  });

  test('★ siege-runner 会**寻路绕河**，不是直线撞墙', () => {
    /*
     * 用户 2026-12-08 报的（原话）：「`core:siege-runner` 不会绕渡口的问题
     * 是这个单兵 ai 行为的问题，应该改成寻路而不是直线。」
     *
     * 原来是 `nearestCityDist`（曼哈顿直线）——兵站在河对岸时，
     * 直线距离在缩短，但它**一步也走不了**（前面全是水）。
     *
     * 局面：一道横河 y=8 把地图切成两半，**只在 x=1 和 x=14 有两个渡口**。
     * 兵在河**南** (8,10)，城在河**北** (8,6)，正对着——直线最近，但过不去。
     * 正确的走法：**往左或往右挪到渡口**。
     *
     * 如果还在用直线距离，它会挑一个"离城更近"的落点（可能原地不动，
     * 因为前面全是水）；用了寻路，它**一定横着走**（x 方向变化）。
     */
    /*
     * 地图 16×16：
     *   · y=7,8,9 三行全是河 `~`；
     *   · 渡口在 **(2,8)** 和 **(13,8)**（各一格浅滩 `s`）；
     *   · 兵在河南 (8,11)，城在河北 (8,5)——**同一列，正对着**。
     */
    /*
     * ⚠️ **渡口要把整条河道打通**（2026-12-08 踩的）。
     *
     * 第一版只在 y=8 那一行放了 `s`，上下两行（y=7、y=9）还是水——
     * 那个渡口**根本不通**，整片南岸连不到北岸，步数场只算出 112/256 格。
     * 兵查不到步数，`here=Infinity`、`forward=none`，于是一步不走。
     *
     * 现在三行都是浅滩，真正从北岸通到南岸。
     */
    const rows: string[] = [];
    for (let y = 0; y < 16; y += 1) {
      if (y === 7 || y === 8 || y === 9) {
        const arr = '~'.repeat(16).split('');
        arr[2] = 's';
        arr[13] = 's';
        rows.push(arr.join(''));
      } else {
        rows.push('................');
      }
    }
    const sc = scene({ probePos: [8, 11], foes: [], foeCity: [8, 5], rows });
    const c = claimOf('core:siege-runner', sc);
    const act = c.actions[0];
    assert.equal(act?.type, 'MOVE', `该走一步（往渡口去），实际 ${describe(c)}`);
    /*
     * **横着走**才是对的。兵在 x=8、城也在 x=8 那一列——
     * 直线想法是"沿这一列往上顶"，但那一列是水；寻路会往渡口那边拐，
     * 所以 x 一定要变。
     */
    assert.notEqual(
      act.x,
      8,
      `该往渡口那边横着走（x≠8），实际走到 x=${act.x}（说明还在按直线距离挑落点）`,
    );
  });

  test('★ marcher：看不见敌人也**主动朝敌方老城推进**', () => {
    /*
     * 用户 2026-12-08 提的（原话）：「`core:chaser` 不会主动推进，
     * 那就选一个或者新建一个可以往迷雾深处搜索前进的版本。」
     *
     * `chaser` 的毛病：附近看不见人就**原地站着**（它只在"走过去能多看到
     * 东西"时才挪）。实测 3-3 里 4 个骠骑摆在中部，50 手一步没动。
     *
     * 局面：开雾、视野 3、**场上一个敌人都没有**，敌城在正北。
     * `marcher` 应该仍然往北走——它不需要看见敌人。
     */
    const sc = scene({ probePos: [8, 13], foes: [], foeCity: [8, 1], fog: true });
    const c = claimOf('core:marcher', sc);
    const act = c.actions[0];
    assert.equal(act.type, 'MOVE', `该朝敌城走，实际 ${describe(c)}`);
    assert.ok(
      act.y! < 13,
      `该往北（朝敌城）走，实际走到 y=${act.y}（和出发的 13 比没前进）`,
    );
  });

  test('★ flee：敌人在射程外时也**往后跑**，不像 kiter 那样往前压', () => {
    /*
     * 2026-12-08 写 3-4「追」时踩的：
     * 给"要逃跑的信使"挂 `core:kiter`，指望他"被贴脸就退"。
     * 实际他**一路往前压**——因为 `kiter` 在"敌人比射程远"时走的是
     * "太远了，往前压到射程内"那条分支，**朝敌人跑**。
     * 实测信使第 6 手自己撞进包围圈被打死。
     *
     * 这条用例把区别钉死：同样一个"敌人很远"的局面，
     * `kiter` 往敌人那边走，`flee` 往反方向走。
     */
    const sc = scene({ probePos: [8, 8], foes: [['militia', 8, 5]], foeCity: [1, 13] });
    const fleeOut = claimOf('core:flee', sc);
    const kiterOut = claimOf('core:kiter', sc);
    assert.equal(fleeOut.actions[0]?.type, 'MOVE', `flee 该跑，实际 ${describe(fleeOut)}`);
    /*
     * 敌人在正北（y=5）、兵在 (8,8)，距离 3。
     * flee 该往**南**（y 变大）；kiter 该往北（y 变小）。
     *
     * ⚠️ **距离要选在"一回合内能拉开"的范围**（移动力 3）：
     * 第一版把敌人放在 (8,3)（距离 5），flee 找不到"比现在更远"的落点，
     * 就原地不动了——那是对的（防止来回横跳），但测不出差别。
     */
    /*
     * **判据用"离敌人的距离变没变大"，不要写死方向**。
     *
     * 敌人正北、兵在正中时，"往南"和"往西/东"都能拉开距离——
     * 具体挑哪个由 `sort` 的坐标兜底决定（这里它挑了往西）。
     * 第一版断言写死 `y > 8`，于是明明行为对了却报红。
     */
    const fleeTo = fleeOut.actions[0]!;
    const distAfter = Math.abs(fleeTo.x! - 8) + Math.abs(fleeTo.y! - 5);
    assert.ok(
      distAfter > 3,
      `flee 该离敌人更远（现在 3，走完应该更大），实际走到 (${fleeTo.x},${fleeTo.y}) 距离 ${distAfter}`,
    );
    assert.ok(
      kiterOut.actions[0]!.y! < 8,
      `kiter 该往敌人那边（北）压，实际走到 y=${kiterOut.actions[0]!.y}` +
      ' —— 两个行为在这一条上必须有差别，否则 flee 没有存在的理由',
    );
  });

  test('★ flee-east：敌人在西边时也**只往东**，不像 flee 那样被敌人牵着走', () => {
    /*
     * 2026-12-08 用户提的（原话）：
     * 「一旦视野里有敌人或者挨打了就往东边跑。」
     *
     * 为什么要单独的 profile：`flee` 是"离最近敌人最远"。
     * 玩家从东边压过去，`flee` 就让头目掉头往西跑——**带着玩家跑圈**，
     * 堵路变成猜谜。固定往东之后玩家能预判，"卡走位"才成立。
     *
     * 局面：兵在正中 (8,8)，敌人在**东边** (11,8)。
     * `flee` 会往西跑（远离敌人），`flee-east` **依然往东**（撞着敌人也往东）。
     */
    const sc = scene({ probePos: [8, 8], foes: [['militia', 11, 8]], foeCity: [1, 13] });
    const east = claimOf('core:flee-east', sc);
    assert.equal(east.actions[0]?.type, 'MOVE', `该往东走，实际 ${describe(east)}`);
    /*
     * **核心断言：敌人在东边，它依然往东**。
     *
     * 这就是和 `flee` 的分界 —— `flee` 会躲，`flee-east` 不会。
     * （`flee` 在这一局面下可能原地不动、可能往西，都算"躲"；
     *  但 `flee-east` **只能往东**，这是它的全部意义。）
     */
    assert.ok(
      east.actions[0]!.x! > 8,
      `flee-east 该往东（x>8），敌人在东边也一样，实际 x=${east.actions[0]!.x}`,
    );
  });

  test('★ flee-east：射程内有人就**先打最东边的**，打完再跑', () => {
    /*
     * 2026-12-08 用户提的：「把头目射程调到2，攻击力增强，攻击次数+1，
     * 优先攻击东边的敌人。」
     *
     * 为什么"优先东边"：头目往东跑，**西边的人是追他的、东边的人才挡路**。
     * 如果挑最近的（通常是屁股后面的追兵），他就会一路回头打、一步也走不了。
     *
     * 局面：兵在 (8,8)，射程 2。
     * 西边 (7,8) 有个民兵（距离 1，更近），东边 (10,8) 有个民兵（距离 2）。
     * `flee-east-sniper` 必须打东边那个。
     */
    const sc = scene({
      probePos: [8, 8],
      range: 2,
      foes: [
        ['militia', 7, 8],
        ['militia', 10, 8],
      ],
      foeCity: [1, 13],
    });
    const c = claimOf('core:flee-east', sc);
    assert.equal(c.actions[0]?.type, 'ATTACK', `该开火，实际 ${describe(c)}`);
    /*
     * 断言打的是**东边**那只。scene 里两只都是 militia，只能靠 id 区分——
     * 拿 id 去对坐标。
     */
    const targetId = (c.actions[0] as { targetId?: string }).targetId;
    const tgt = sc.view.units.find((u: { id: string }) => u.id === targetId) as
      | { x: number; y: number }
      | undefined;
    assert.ok(tgt, `打得着才对，实际 targetId=${String(targetId)}`);
    assert.equal(tgt!.x, 10, `该打东边 (10,8) 那只，实际打到 x=${tgt!.x}`);
  });

  test('flee-east：射程内没人就**往东跑**', () => {
    /*
     * 这一条是"打完继续走"：射程里空着不该原地站着。
     * 场面里放一只**够不着**的敌人（距离 4 > 射程 2）。
     */
    const sc = scene({ probePos: [8, 8], range: 2, foes: [['militia', 12, 8]], foeCity: [1, 13] });
    const c = claimOf('core:flee-east', sc);
    assert.equal(c.actions[0]?.type, 'MOVE', `该往东走，实际 ${describe(c)}`);
    assert.ok(c.actions[0]!.x! > 8, `该往东（x>8），实际 x=${c.actions[0]!.x}`);
  });

  test('flee-east：东边堵死时**原地等**，不往西跑回去', () => {
    /*
     * 走到地图东端（或者被兵堵住）时，**不许掉头**。
     * 掉头会让"堵路"失去意义：玩家辛苦堵住东边，他自己跑回去了。
     * 场景：兵贴在地图最右一列（x=15，scene 是 16 宽）。
     */
    const sc = scene({ probePos: [15, 8], foes: [['militia', 12, 8]], foeCity: [1, 13] });
    const c = claimOf('core:flee-east', sc);
    assert.equal(c.actions.length, 0, `东边到头了就该原地等，实际 ${describe(c)}`);
  });

  test('flee：看不见敌人时**原地不动**，不往雾里瞎逛', () => {
    /*
     * 和 `chaser` / `kiter` 相反：那些是进攻方，该主动搜索；
     * `flee` 是逃跑方，**没威胁就待着**。乱逛只会跑进玩家的包围圈。
     */
    const sc = scene({ probePos: [8, 8], foes: [], foeCity: [1, 13], fog: true });
    const c = claimOf('core:flee', sc);
    assert.equal(c.actions.length, 0, `看不见威胁就不该动，实际 ${describe(c)}`);
  });

  test('marcher：身边有敌人就先打（推进不等于无视）', () => {
    /* 有能打的时候不许当没看见——那会变成"眼瞎往前冲" */
    const sc = scene({ probePos: [8, 8], foes: [['militia', 9, 8]], foeCity: [8, 1] });
    const c = claimOf('core:marcher', sc);
    assert.ok(
      c.actions.some((a: { type: string }) => a.type === 'ATTACK'),
      `身边有人该先打，实际 ${describe(c)}`,
    );
  });

  test('kiter：离得远要往前压，不是往后退', () => {
    /*
     * 这一条钉的是一个真实写错的版本：第一版写成"打不着就往后退"，
     * 于是敌人在 9 格外时它一路退到地图角落。
     */
    const sc = scene({ probePos: [2, 2], foes: [['militia', 11, 2]], foeCity: [13, 13], range: 4 });
    const c = claimOf('core:kiter', sc);
    assert.equal(c.actions[0].type, 'MOVE');
    assert.ok(
      c.actions[0].x! > 2,
      `该往敌人那边（x 增大）压上去，实际 ${describe(c)}（reason: ${c.reason}）`,
    );
  });

  test('kiter：射程内就打，不会为了走位放弃开火', () => {
    const sc = scene({ probePos: [8, 8], foes: [['militia', 10, 8]], foeCity: [13, 13], range: 4 });
    const c = claimOf('core:kiter', sc);
    assert.ok(
      c.actions.some((a: { type: string }) => a.type === 'ATTACK'),
      `射程内就该开火，实际 ${describe(c)}`,
    );
  });

  test('raider：优先打经济单位，不打近处的兵', () => {
    /*
     * 这一条钉的是 `raider` 的核心：**农民比民兵该打**。
     * 把农民放远一点、民兵放近一点，它应该朝农民去。
     *
     * （`core:flanker` 2026-12-06 被这个取代了：用户说"敌方城的背面不好划分"——
     * 确实，背面取决于我从哪边来，判据很别扭；而"偷经济"意图明确得多。）
     */
    const sc = scene({
      probePos: [8, 8],
      foes: [['farmer', 3, 3], ['militia', 10, 8]],
      foeCity: [13, 13],
    });
    const c = claimOf('core:raider', sc);
    assert.equal(c.actions[0].type, 'MOVE');
    /* 农民在左上、民兵在右边：该往左上走 */
    const toFarmer = c.actions[0].x! < 8 || c.actions[0].y! < 8;
    assert.ok(toFarmer, `该朝农民去（左上），实际 ${describe(c)}`);
  });

  test('raider：够得着经济单位就直接打', () => {
    const sc = scene({ probePos: [8, 8], foes: [['farmer', 9, 8]], foeCity: [13, 13] });
    const c = claimOf('core:raider', sc);
    assert.equal(describe(c), '打人', `贴脸的经济单位该直接打，实际 ${describe(c)}`);
  });

  test('raider：一个经济单位都没有时退化成冲锋，不站着发呆', () => {
    /*
     * 没经济单位就站着不动是很糟的手感——玩家会以为 AI 坏了。
     * 这一条钉住"退化成追人"。
     */
    const sc = scene({ probePos: [8, 8], foes: [['militia', 2, 2]], foeCity: [13, 13] });
    const c = claimOf('core:raider', sc);
    assert.ok(c.actions.length > 0, '没有经济单位也该动起来');
  });

  test('移动优先：不为路过民兵停下，但走完够得着就顺手打', () => {
    /*
     * 用户 2026-12-06 的原话：
     * 「不能因为路过民兵就不朝着目标移动了，但是如果已经移动过了，
     *   射程内还有敌兵，那还是要顺手打一下的。」
     *
     * 两个断言，缺一个这条纪律就没立住：
     *   ① **还在走**（位置变了）—— 不被路过的兵按在原地；
     *   ② **走完顺手打**（动作里有 ATTACK）。
     */
    const sc = scene({ probePos: [8, 8], foes: [['militia', 4, 8]], foeCity: [2, 8], move: 3 });
    for (const name of ['core:chaser', 'core:kiter', 'core:raider']) {
      const c = claimOf(name, sc);
      assert.equal(c.actions[0]?.type, 'MOVE', `${name} 该继续朝目标移动，实际 ${describe(c)}`);
      assert.ok(
        c.actions.some((a: { type: string }) => a.type === 'ATTACK'),
        `${name} 走完够得着就该顺手打，实际 ${describe(c)}`,
      );
    }
  });

  test('已经走过了，射程内有人就原地打', () => {
    /*
     * 走不动了还提 MOVE 会被规则拒（"该单位本回合已经移动过"），
     * 白丢一步。这时唯一的正确选择是原地开火。
     */
    const sc = scene({
      probePos: [8, 8],
      foes: [['militia', 9, 8]],
      foeCity: [2, 8],
      movedTypes: ['probe'],
    });
    for (const name of ['core:chaser', 'core:kiter', 'core:raider']) {
      const c = claimOf(name, sc);
      assert.ok(
        c.actions.some((a: { type: string }) => a.type === 'ATTACK'),
        `${name} 走过之后该原地打，实际 ${describe(c)}`,
      );
      assert.ok(
        !c.actions.some((a: { type: string }) => a.type === 'MOVE'),
        `${name} 走过之后不该再提 MOVE，实际 ${describe(c)}`,
      );
    }
  });

  test('开着雾、看不见任何敌人：朝迷雾深处搜，不站着发呆', () => {
    /*
     * 用户 2026-12-06：「视野外的信息应该不知道，然后退化成向着城市走
     * （城市位置不被迷雾挡住）或者向着迷雾深处搜索前进（无城市的时候只能这样了）」
     *
     * 这一条钉的是**没城的情况**（`core:chaser` / `core:kiter` 只认人）：
     * 看不见人时必须动起来。不动的话玩家会以为 AI 坏了。
     *
     * 注意 `c.foes` 本身已经是雾里裁过的那份（`unit-ai-turn.ts` 传的是
     * `playerView(...).state`），所以这里不会"看见雾外的兵"。
     */
    const sc = scene({
      probePos: [2, 2],
      foes: [['militia', 14, 14]],
      foeCity: [14, 1],
      fog: true,
    });
    assert.equal(sc.foes.length, 0, '这个摆法下敌人该在雾外（前提没成立，用例本身失效）');
    for (const name of ['core:chaser', 'core:kiter']) {
      const c = claimOf(name, sc);
      assert.ok(c.actions.length > 0, `${name} 看不见人时该朝雾里走，实际 不动`);
      assert.equal(c.actions[0]?.type, 'MOVE', `${name} 该移动，实际 ${describe(c)}`);
      assert.ok((c.reason ?? '').includes('迷雾') || (c.reason ?? '').includes('看不见'),
        `${name} 的理由该说明是"看不见"，实际：${c.reason}`);
    }
  });

  test('开着雾、看不见敌人但有城：朝城走（城的位置不受雾挡）', () => {
    const sc = scene({
      probePos: [2, 2],
      foes: [['militia', 14, 14]],
      foeCity: [12, 2],
      fog: true,
    });
    for (const name of ['core:siege-runner', 'core:raider']) {
      const c = claimOf(name, sc);
      assert.equal(c.actions[0]?.type, 'MOVE', `${name} 该朝城走，实际 ${describe(c)}`);
      assert.ok(c.actions[0].x! > 2, `${name} 该往城那边（东）走，实际 ${describe(c)}`);
    }
  });

  test('不写 aiProfile 的兵完全不受影响（默认值纪律）', () => {
    /*
     * `unit-ai.ts` 那条硬要求：任何兵默认有自主分都会改变现有对局的行为。
     * 这里验的是"这套东西没漏到普通兵身上"——README 里那条 208 场基线的前提。
     */
    const raw = {
      id: 'level:core-ai-plain',
      version: 1,
      name: 'plain',
      map: {
        id: 'levelmap:core-ai-plain',
        name: 'p',
        source: 'builtin',
        w: 16,
        h: 16,
        rows: Array(16).fill('................'),
        citiesA: [{ x: 13, y: 13 }],
        citiesB: [{ x: 1, y: 1 }],
      },
      seats: { count: 2, ai: ['B'] },
      setup: { startEra: 2, firstSide: 'B', fog: false },
      deploy: {
        B: [{ type: 'militia', x: 7, y: 7 }],
        A: [{ type: 'militia', x: 2, y: 2 }],
      },
      events: [],
    };
    const v = validateLevel(raw);
    assert.ok(v.ok);
    const s = createMatch({ ...DEFAULT_CONFIG, expansionIds: [], level: v.level }, 1);
    const u = s.units.find((x: { owner: string }) => x.owner === 'B')!;
    /* militia 是普通兵种：没写 aiProfile，所以连表都不该查 */
    assert.equal(s.unitTypes.militia?.aiProfile, undefined, '普通兵种不该被写上 aiProfile');
  });
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  run();
  console.log(`\n通过 ${stats.passed} 项，失败 ${stats.failed} 项\n`);
  if (stats.failed > 0) process.exit(1);
}
