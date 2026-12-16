// @ts-nocheck
/**
 * 三个新困难词条的规则用例（2026-12-15）：
 *   · 产能爬坡：玩家每造一次某兵种乘 1.00+0.01k（1.01、1.02…），累积、向上取整、只压玩家；
 *   · 产能过热：每造一次 +1.5 上不封顶；只在玩家自己的回合开始 -0.5，下限 1；
 *   · 涉水而过：开局把所有地形桥变成浅流；
 *   · 某兵种零阵亡（noLossOfType）附带禁止玩家再造该兵种。
 *
 * 只验规则关系（涨/不涨、谁涨、取整方向），不钉具体关卡数值。
 * 单独跑：`node --experimental-strip-types scripts/tests/challenge-cost.test.ts`
 */
import { pathToFileURL } from 'node:url';
import { test, assert, stats } from './support.ts';
import { createMatch, DEFAULT_CONFIG } from '../../src/core/setup.ts';
import { applyAction, recruitPriceOf } from '../../src/core/rules.ts';
import { evaluateChallenges, challengeCostMultiplier, isChallengeUnitBanned } from '../../src/core/level-challenges.ts';

export function run() {
  const MILITIA = 'militia';

  /** 一张 10×10 的小图：A 城在 (2,4) 2×2，双方各一个兵，A 钱管够 */
  function makeLevel(extraRows = []): any {
    const rows = ['..........', '..........', '..........', '..........', '..cc......', '..cc......', '..........', '..........', '..........', '..........'];
    for (const [x, y] of extraRows) rows[y] = rows[y].slice(0, x) + '=' + rows[y].slice(x + 1);
    return {
      id: 'level:test-chal-cost',
      version: 1,
      name: '测试图',
      brief: '测试',
      map: { id: 'm', name: '测试图', w: 10, h: 10, rows, citiesA: [{ x: 2, y: 4 }], citiesB: [], source: 'builtin' },
      seats: { count: 2, ai: ['B'], cityless: ['B'] },
      setup: { startEra: 1, firstSide: 'A', gold: { A: 9000, B: 0 } },
      deploy: {
        A: [{ type: MILITIA, x: 4, y: 5 }, { type: MILITIA, x: 5, y: 5 }, { type: MILITIA, x: 5, y: 4 }],
        B: [{ type: MILITIA, x: 8, y: 8 }],
      },
      challenges: [
        { id: 'c-rise', title: '产能爬坡', desc: '每造一次，同兵种成本 ×1.1', modifier: { risingCost: true }, check: { kind: 'clearWithModifier' } },
        { id: 'c-hot', title: '产能过热', desc: '造完立即 2 倍，每回合 -0.5', modifier: { productionOverheat: true }, check: { kind: 'clearWithModifier' } },
        { id: 'c-bridge', title: '涉水而过', desc: '桥变浅流', modifier: { bridgeToShallow: true }, check: { kind: 'clearWithModifier' } },
      ],
    };
  }

  function cityA(s: any): any {
    return s.cities.find((c: any) => c.owner === 'A' && !c.ruined)!;
  }

  test('产能爬坡：第 k 次乘 1.00+0.01k（1.01、1.02…），向上取整；别的兵种和敌方不吃', () => {
    const level = makeLevel();
    const plain = createMatch({ ...DEFAULT_CONFIG, level }, 1);
    const base = recruitPriceOf(plain, 'A', plain.unitTypes[MILITIA]).gold;
    assert.ok(base > 0, '基础单价该是正数');

    let s = createMatch({ ...DEFAULT_CONFIG, level, levelChallenges: ['c-rise'] }, 1);
    const def = s.unitTypes[MILITIA];
    // 首次（还没造过）：倍率是 1，和普通局同价
    assert.equal(recruitPriceOf(s, 'A', def).gold, base, '还没造过时和普通局同价');

    const prices: number[] = [base];
    let cur = s;
    for (let i = 0; i < 3; i += 1) {
      const r = applyAction(cur, { type: 'RECRUIT', cityId: cityA(cur).id, unitType: MILITIA } as any);
      assert.ok(r.ok, `第 ${i + 1} 次造兵该成功：${r.reason}`);
      cur = r.state;
      prices.push(recruitPriceOf(cur, 'A', def).gold);
    }
    // 涨价按倍率看，不按取整后的单价：基础价 25 时 1.01 倍 = 25.25 取整还是 26，
    // 前两次取整后的单价可能一样（规则没错，是价格太便宜看不出）。
    assert.ok(prices[1] >= prices[0], '造了一次之后单价不该跌');
    assert.ok(challengeCostMultiplier(s, 'A', MILITIA) === 1, '还没造过时倍率 1');
    // 阶梯倍率：第 1 次 ×1.05、第 2 次再 ×1.06……（越往后越陡、且早期涨得缓）
    const mul1 = 1.01;
    const mul2 = mul1 * 1.02;
    const mul3 = mul2 * 1.03;
    assert.ok(Math.abs(challengeCostMultiplier(cur, 'A', MILITIA) - mul3) < 1e-9, '三次造完的倍率 = 1.01×1.02×1.03');
    assert.equal(prices[1], Math.ceil(base * mul1), '第 1 次乘 1.01 后向上取整');
    assert.equal(prices[2], Math.ceil(base * mul2), '第 2 次乘 1.02 后向上取整');
    // 幅度：早期涨得缓、越往后越陡（按倍率比，不按取整后的绝对差——基础价 25 时
    // 取整会让第一次的绝对差看起来更大）。
    const rel1 = mul1 - 1;           // 0.05
    const rel2 = mul2 - mul1;        // 0.063
    const rel3 = mul3 - mul2;        // 0.07791
    assert.ok(rel2 > rel1 && rel3 > rel2, '每再造一次的涨幅都该比上次大（前缓后陡）');
    assert.ok((prices[1] - base) > 0, '还是会涨');
    // 另一个兵种没造过，不涨
    const other = Object.values(cur.unitTypes).find((d: any) => d.category !== 'building' && !d.summonedOnly && d.cost > 0 && d.id !== MILITIA) as any;
    if (other) {
      const otherPlain = recruitPriceOf(plain, 'A', plain.unitTypes[other.id]).gold;
      assert.equal(recruitPriceOf(cur, 'A', cur.unitTypes[other.id]).gold, otherPlain, '没造过的兵种不该跟着涨');
    }
    // 敌方席位不吃这个倍率
    assert.equal(recruitPriceOf(cur, 'B', def).gold, recruitPriceOf(plain, 'B', plain.unitTypes[MILITIA]).gold, '敌人不涨价');
    // 普通局（没勾词条）不受影响
    assert.equal(challengeCostMultiplier(plain, 'A', MILITIA), 1, '没勾词条时倍率恒为 1');
  });

  test('产能过热：每造一次 +1.5 上不封顶；冷却只在玩家自己的回合减 0.5、下限 1', () => {
    const level = makeLevel();
    const plain = createMatch({ ...DEFAULT_CONFIG, level }, 1);
    const base = recruitPriceOf(plain, 'A', plain.unitTypes[MILITIA]).gold;

    let s = createMatch({ ...DEFAULT_CONFIG, level, levelChallenges: ['c-hot'] }, 1);
    const def = s.unitTypes[MILITIA];
    assert.equal(recruitPriceOf(s, 'A', def).gold, base, '开局没造过，原价');

    // 造一次：倍率 1 + 1.5 = 2.5（向上取整到 2.5 倍）
    const r1 = applyAction(s, { type: 'RECRUIT', cityId: cityA(s).id, unitType: MILITIA } as any);
    assert.ok(r1.ok, '造兵该成功');
    s = r1.state;
    assert.equal(challengeCostMultiplier(s, 'A', MILITIA), 2.5, '造一次后是 2.5 倍');
    assert.equal(recruitPriceOf(s, 'A', def).gold, Math.ceil(base * 2.5), '单价按 2.5 倍向上取整');

    // 顶着倍率再造一次：+1.5 → 4 倍（上不封顶）
    s.players.A.gold = 9000;
    const r2 = applyAction(s, { type: 'RECRUIT', cityId: cityA(s).id, unitType: MILITIA } as any);
    assert.ok(r2.ok, '第二下也该成功');
    s = r2.state;
    assert.equal(challengeCostMultiplier(s, 'A', MILITIA), 4, '顶着倍率再造 → 2.5 + 1.5 = 4');
    assert.ok(recruitPriceOf(s, 'A', def).gold >= Math.ceil(base * 4), '第二下后单价 >= 4 倍');

    // 对手的回合：A 结束回合后轮到 B —— A 的倍率不该变凉
    const afterAEnd = applyAction(s, { type: 'END_TURN' } as any).state;
    assert.equal(afterAEnd.current, 'B', '现在轮到 B');
    assert.equal(challengeCostMultiplier(afterAEnd, 'A', MILITIA), 4, 'B 的回合不该让 A 的倍率变凉');

    // B 结束回合 → A 的新回合开始：这才是 A 自己的回合，降 0.5 → 3.5
    const afterBEnd = applyAction(afterAEnd, { type: 'END_TURN' } as any).state;
    assert.equal(afterBEnd.current, 'A', '又轮到 A 了');
    assert.equal(challengeCostMultiplier(afterBEnd, 'A', MILITIA), 3.5, 'A 自己的回合开始才降 0.5');

    // 接着每过一个 A 自己的回合（要经过 B 的一手）减 0.5，最低 1
    let cur = afterBEnd;
    let mul = challengeCostMultiplier(cur, 'A', MILITIA);
    for (let k = 0; k < 12; k += 1) {
      const e1 = applyAction(cur, { type: 'END_TURN' } as any).state;   // A 结束
      assert.equal(challengeCostMultiplier(e1, 'A', MILITIA), mul, 'A 结束回合到 B 的回合，不该再降');
      cur = applyAction(e1, { type: 'END_TURN' } as any).state;         // B 结束
      const next = challengeCostMultiplier(cur, 'A', MILITIA);
      assert.ok(next <= mul, '只会降');
      assert.ok(next >= 1, '下限 1');
      mul = next;
    }
    assert.equal(mul, 1, '最终回到 1 倍');
    assert.equal(recruitPriceOf(cur, 'A', def).gold, base, '回到 1 倍后是原价');
  });

  test('涉水而过：勾上后开局的桥全变浅流；没勾时桥还在', () => {
    // 在第 3 行第 3 列放一格桥
    const level = makeLevel([[3, 3]]);
    const plain = createMatch({ ...DEFAULT_CONFIG, level }, 1);
    const idx = 3 * 10 + 3;
    const tileOf = (s: any) => s.tiles[idx];
    assert.ok(tileOf(plain).bridge || tileOf(plain).terrain === 'bridge', '普通局这一格该是桥');

    const chal = createMatch({ ...DEFAULT_CONFIG, level, levelChallenges: ['c-bridge'] }, 1);
    const t = tileOf(chal);
    assert.equal(t.terrain, 'shallow', '勾了「涉水而过」桥该变成浅流');
    assert.equal(t.bridge, undefined, '桥面记录也要拆掉');
    assert.ok(chal.log.some((l: any) => /浅流/.test(l.text)), '战报要说一句桥被淹成了浅流');
  });

  test('丢城即败（两城俱全）：勾上后任意一座城塌了立刻判敌方赢；不勾不判', () => {
    const lv: any = {
      id: 'level:test-two-city', version: 1, name: '测试图', brief: 'x',
      map: {
        id: 'm', name: 'm', w: 12, h: 12,
        rows: Array.from({ length: 12 }, () => '............'),
        citiesA: [{ x: 1, y: 1 }, { x: 8, y: 8 }], citiesB: [], source: 'builtin',
      },
      seats: { count: 2, ai: ['B'], cityless: ['B'] },
      setup: { startEra: 4, firstSide: 'A', gold: { A: 100, B: 0 } },
      deploy: { A: [{ type: MILITIA, x: 4, y: 4 }], B: [{ type: MILITIA, x: 9, y: 9 }] },
      onlyGoals: true,
      goals: [{ kind: 'assassinate', winner: 'A', loser: 'B' }],
      events: [],
      challenges: [
        { id: 'c-wall2', title: '两城俱全', desc: '丢任意一座城就判负', modifier: { loseOnCityLost: true }, check: { kind: 'clearWithModifier' } },
      ],
    };
    const mk = (ch?: string[]) => createMatch({ ...DEFAULT_CONFIG, level: lv, ...(ch ? { levelChallenges: ch } : {}) } as any, 7);
    // 城没丢：不判
    let s = mk(['c-wall2']);
    assert.equal(applyAction(s, { type: 'END_TURN' } as any).state.winner, null, '城都没丢不该判');
    // 丢一座城（模拟 cityLostSeats 记了一笔）：勾了 → 判 B；没勾 → 不判
    const lostCity = (st: any) => { st.cities[1].owner = null; st.cities[1].hp = 0; st.cities[1].ruined = true; st.cityLostSeats = ['A']; };
    s = mk(['c-wall2']); lostCity(s);
    assert.equal(applyAction(s, { type: 'END_TURN' } as any).state.winner, 'B', '勾了「两城俱全」丢一座城 → 判 B 赢');
    s = mk(); lostCity(s);
    assert.equal(applyAction(s, { type: 'END_TURN' } as any).state.winner, null, '没勾这条时丢一座城不判（普通玩法两城全毁才输）');
  });

  test('某兵种零阵亡（noLossOfType）附带禁止玩家再造该兵种（4-3 炮艇不再混入新造的船）', () => {
    const level = makeLevel();
    level.challenges = [{ id: 'c-no-loss', title: '舰不沉', desc: '炮艇一条都不能沉', check: { kind: 'noLossOfType', type: 'gunboat' } }];
    const s = createMatch({ ...DEFAULT_CONFIG, level, levelChallenges: ['c-no-loss'] } as any, 7);
    assert.equal(isChallengeUnitBanned(s, 'A', 'gunboat'), true, '勾了「炮艇零阵亡」后 A 不能造炮艇');
    assert.equal(isChallengeUnitBanned(s, 'B', 'gunboat'), false, '敌方不受影响');
    assert.equal(isChallengeUnitBanned(s, 'A', MILITIA), false, '没勾这条的兵种照常能造');
    // 没勾挑战时不禁
    const plain = createMatch({ ...DEFAULT_CONFIG, level } as any, 7);
    assert.equal(isChallengeUnitBanned(plain, 'A', 'gunboat'), false, '没勾这个词条时不禁止');
  });

  test('涉水而过 + 产能爬坡可以同时勾，各管各的', () => {
    const level = makeLevel([[3, 3]]);
    const s = createMatch({ ...DEFAULT_CONFIG, level, levelChallenges: ['c-bridge', 'c-rise'] }, 1);
    assert.equal(s.tiles[3 * 10 + 3].terrain, 'shallow', '桥照样变浅流');
    const base = s.unitTypes[MILITIA].cost;
    assert.equal(challengeCostMultiplier(s, 'A', MILITIA), 1, '还没造过，爬坡倍率是 1');
    assert.equal(recruitPriceOf(s, 'A', s.unitTypes[MILITIA]).gold, base, '没造过时原价');
  });
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  run();
  console.log(`\n通过 ${stats.passed} 项，失败 ${stats.failed} 项\n`);
  if (stats.failed > 0) process.exit(1);
}
