// @ts-nocheck
/**
 * 三个新困难词条的规则用例（2026-12-15）：
 *   · 产能爬坡：玩家每造一次某兵种，该兵种成本 ×1.1（叠乘、向上取整、只压玩家）；
 *   · 产能过热：造出后该兵种成本 2 倍，之后每过一回合（行动序号 +2）-0.5，回到 1 倍；
 *   · 涉水而过：开局把所有地形桥变成浅流。
 *
 * 只验规则关系（涨/不涨、谁涨、取整方向），不钉具体关卡数值。
 * 单独跑：`node --experimental-strip-types scripts/tests/challenge-cost.test.ts`
 */
import { pathToFileURL } from 'node:url';
import { test, assert, stats } from './support.ts';
import { createMatch, DEFAULT_CONFIG } from '../../src/core/setup.ts';
import { applyAction, recruitPriceOf } from '../../src/core/rules.ts';
import { evaluateChallenges, challengeCostMultiplier } from '../../src/core/level-challenges.ts';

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

  test('产能爬坡：每造一次同兵种，单价 ×1.1 叠乘、向上取整；别的兵种和敌方不吃', () => {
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
    assert.ok(prices[1] > prices[0], '造了一次之后单价该涨');
    assert.ok(prices[2] > prices[1], '再造一次继续涨（叠乘）');
    assert.ok(prices[3] > prices[2], '第三次造完继续涨');
    // 向上取整：第 2 次价格不能低于 1.1 倍基础价
    assert.ok(prices[1] >= Math.ceil(base * 1.1), '涨价要向上取整，不能少收');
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

  test('产能过热：造出后该兵种 2 倍，之后每过一回合（行动序号 +1）减 0.5、最低回到 1 倍', () => {
    const level = makeLevel();
    const plain = createMatch({ ...DEFAULT_CONFIG, level }, 1);
    const base = recruitPriceOf(plain, 'A', plain.unitTypes[MILITIA]).gold;

    let s = createMatch({ ...DEFAULT_CONFIG, level, levelChallenges: ['c-hot'] }, 1);
    const def = s.unitTypes[MILITIA];
    assert.equal(recruitPriceOf(s, 'A', def).gold, base, '开局没造过，原价');

    const r = applyAction(s, { type: 'RECRUIT', cityId: cityA(s).id, unitType: MILITIA } as any);
    assert.ok(r.ok, '造兵该成功');
    s = r.state;
    const hot = recruitPriceOf(s, 'A', def).gold;
    assert.ok(hot >= Math.ceil(base * 2), '刚造完该兵种抬到 2 倍（向上取整）');

    // 每过一个行动序号（谁结束回合都算）倍率降 0.5
    const seen = [challengeCostMultiplier(s, 'A', MILITIA)];
    let walk = s;
    for (let k = 0; k < 4; k += 1) {
      walk = applyAction(walk, { type: 'END_TURN' } as any).state;
      seen.push(challengeCostMultiplier(walk, 'A', MILITIA));
    }
    // 造完当下是 2 倍；每过 1 个行动序号降 0.5，最低 1（不会低于 1）
    assert.equal(seen[0], 2, '刚造完是 2 倍');
    assert.ok(seen.includes(1.5), '中间要经过 1.5 倍');
    assert.equal(Math.min(...seen), 1, '最终回到 1 倍，且不低于 1');
    for (let i = 1; i < seen.length; i += 1) {
      assert.ok(seen[i] <= seen[i - 1], '倍率只能降不能升');
    }
    // 回到 1 倍后，价格等于原价
    const calm = walk;
    assert.equal(challengeCostMultiplier(calm, 'A', MILITIA), 1, '回到 1 倍');
    assert.equal(recruitPriceOf(calm, 'A', def).gold, base, '回到 1 倍后是原价');

    // 1.5 倍那一下的单价：向上取整
    let atHalf: any = s;
    while (challengeCostMultiplier(atHalf, 'A', MILITIA) !== 1.5) atHalf = applyAction(atHalf, { type: 'END_TURN' } as any).state;
    assert.equal(recruitPriceOf(atHalf, 'A', def).gold, Math.ceil(base * 1.5), '1.5 倍要向上取整');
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
