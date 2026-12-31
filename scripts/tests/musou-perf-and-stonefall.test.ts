// @ts-nocheck
/**
 * 无双模式批量刷兵性能优化 + 第六关「一线天」机制回归用例。
 *
 * 单独跑：`node --experimental-strip-types scripts/tests/musou-perf-and-stonefall.test.ts`
 */
import { test, assert, stats } from './support.ts';
import { createMatch, DEFAULT_CONFIG } from '../../src/core/setup.ts';
import { applyAction } from '../../src/core/rules.ts';
import { levelById, applyLevelToConfig } from '../../src/core/level.ts';
import { musouKillReward } from '../../src/core/musou/rules.ts';
import { evaluateChallenges } from '../../src/core/level-challenges.ts';
import { aiNextAction } from '../../src/core/ai-v3.ts';
import { nextClaimedAction, primeUnitClaims } from '../../src/core/unit-ai-turn.ts';
import { objectiveZones } from '../../src/ui/level-zones.ts';
import { idleCycle, idlePainter } from '../../src/ui/idle.ts';

function makeStonefall(challenges: string[] = ['stone-both', 'stone-sweep', 'stone-rear']) {
  const lv = levelById('level:musou-stonefall')!;
  const cfg = applyLevelToConfig({ ...DEFAULT_CONFIG }, lv);
  cfg.levelChallenges = challenges;
  return createMatch(cfg);
}

test('一线天：踩石台落石击杀敌军应正常发放无双赏金并计入单回合连杀', () => {
  let s = makeStonefall();
  // 第 1 轮先把战车移到 (6,3)，让敌军在第 1 轮推进进北峡道
  let r = applyAction(s, { type: 'MOVE', unitId: s.units.find(u => u.type === 'anc_chariot')!.id, x: 6, y: 3 });
  assert.ok(r.ok, '战车移动到北石台旁');
  s = r.state;
  r = applyAction(s, { type: 'END_TURN' });
  assert.ok(r.ok);
  s = r.state;
  for (let i = 0; i < 40 && s.current === 'B'; i++) {
    const a = aiNextAction(s) ?? { type: 'END_TURN' as const };
    const rr = applyAction(s, a);
    assert.ok(rr.ok);
    s = rr.state;
    if (a.type === 'END_TURN') break;
  }
  const inNorth = s.units.filter(u => u.owner === 'B' && u.x >= 7 && u.x <= 14 && u.y >= 4 && u.y <= 5);
  assert.ok(inNorth.length >= 2, '北峡道内至少应有 2 名敌军');
  for (const u of inNorth) u.hp = 15;
  const expectedGold = inNorth.reduce((sum, u) => sum + musouKillReward(s, u), 0);
  const goldBefore = s.players.A.gold;

  const ch = s.units.find(u => u.type === 'anc_chariot')!;
  r = applyAction(s, { type: 'MOVE', unitId: ch.id, x: 7, y: 3 });
  assert.ok(r.ok, '战车登上北石台');
  s = r.state;

  assert.ok(s.levelState?.fired.includes('stone-north'), '北石台事件已触发');
  assert.equal(s.players.A.gold - goldBefore, expectedGold, '落石击杀应发全额无双赏金');
  assert.equal((s.killTurns?.A ?? []).length, inNorth.length, '落石击杀应计入本回合连杀');
  const sweep = evaluateChallenges(s, 'A').find(c => c.id === 'stone-sweep');
  assert.ok(sweep?.progressText?.includes(`${inNorth.length}/5`), `挤作一团进度应更新，实际 ${sweep?.progressText}`);
});

test('一线天：两人堵住北峡口时，前排攻城兵应主动攻击而非原地罚站', () => {
  let s = makeStonefall([]);
  const ch = s.units.find(u => u.type === 'anc_chariot')!;
  const sl = s.units.find(u => u.type === 'anc_slinger')!;
  ch.x = 6; ch.y = 4; ch.hp = 500;
  sl.x = 6; sl.y = 5; sl.hp = 500;

  let attacked = false;
  for (let round = 1; round <= 4 && !attacked; round++) {
    s = applyAction(s, { type: 'END_TURN' }).state;
    for (let i = 0; i < 40 && s.current === 'B'; i++) {
      const a = aiNextAction(s) ?? { type: 'END_TURN' as const };
      if (a.type === 'ATTACK') {
        const attacker = s.units.find(u => u.id === a.unitId);
        if (attacker && attacker.type === 'militia' && attacker.y <= 5) attacked = true;
      }
      s = applyAction(s, a).state;
      if (a.type === 'END_TURN') break;
    }
  }
  assert.ok(attacked, '被堵在北峡口的攻城民兵应主动攻击挡路守军');
});

test('一线天：棋盘公开区域同时标出石台与落石范围，触发后成对消失', () => {
  let s = makeStonefall([]);
  const z0 = objectiveZones(s, 'A');
  assert.equal(z0.filter(z => z.kind === 'switch').length, 2, '开局有南北两座石台');
  assert.equal(z0.filter(z => z.kind === 'blast').length, 2, '开局标出南北两片落石区');

  s.levelState = { ...(s.levelState ?? { fired: [] }), fired: ['stone-north'] };
  const z1 = objectiveZones(s, 'A');
  assert.equal(z1.filter(z => z.kind === 'switch').length, 1, '北台触发后剩南石台');
  assert.equal(z1.filter(z => z.kind === 'blast').length, 1, '北台触发后北落石区同步消失');
});

test('单兵接管层：已移动待命的单位不会在同回合后续步骤重复重算，且全员接管后快速收手', () => {
  let s = makeStonefall([]);
  s = applyAction(s, { type: 'END_TURN' }).state;
  const rej = new Set<string>();
  let steps = 0;
  while (s.current === 'B' && steps < 40) {
    const a = nextClaimedAction(s, rej);
    if (!a) break;
    const res = applyAction(s, a);
    assert.ok(res.ok);
    s = res.state;
    steps++;
  }
  assert.ok(steps > 0, 'B 方首回合应正常执行单兵动作');
  // 所有单位均已登记在 aiUnitClaims 中，primeUnitClaims 应直接早退
  const beforeAsked = [...(s.aiUnitClaims?.asked ?? [])];
  primeUnitClaims(s);
  assert.deepEqual(s.aiUnitClaims?.asked, beforeAsked, 'primeUnitClaims 不应重复改写已问过的单位');
  // 全员接管且无城时，aiNextAction 应直接返回 null 收手
  assert.equal(aiNextAction(s), null, '无城且全员接管完毕应直接收手');
});

test('待机画笔：跨帧传入 reuse 时复用既有离屏画布，不重复创建 canvas', () => {
  let created = 0;
  let painted = 0;
  const makeFakeCtx = () => {
    const canvas: any = {
      width: 0,
      height: 0,
      ownerDocument: {
        createElement: () => {
          created++;
          return makeFakeCtx().canvas;
        },
      },
      getContext: () => fakeCtx,
    };
    const fakeCtx: any = {
      canvas,
      getTransform: () => ({ a: 1, d: 1 }),
      setTransform: () => {},
      clearRect: () => {},
      drawImage: () => {},
    };
    return fakeCtx;
  };
  const mainCtx = makeFakeCtx();
  const unit: any = { id: 'u-test', type: 'militia', owner: 'B', x: 10, y: 4, hp: 28, moved: false, acted: false };
  const cycle = idleCycle(unit, 'militia', false)!;
  const box = { l: 0, t: 0, r: 20, b: 20 };

  // 第 1 帧：首次绘制分配 1 张离屏 canvas
  const p1 = idlePainter(cycle, () => { painted++; }, box, 1);
  p1.draw(mainCtx, false, false, 1.0, 25);
  assert.equal(created, 1, '首次创建 1 张离屏 canvas');
  assert.equal(painted, 1, '首次绘制 1 次');

  // 第 2 帧（局面变化、该单位未变）：复用 p1.reuse，零新建、零重绘
  const p2 = idlePainter(cycle, () => { painted++; }, box, 1, undefined, undefined, undefined, p1.reuse);
  p2.draw(mainCtx, false, false, 1.0, 25);
  assert.equal(created, 1, '复用贴图时不再新建 canvas');
  assert.equal(painted, 1, '同一节拍下直接贴图不重走矢量绘制');

  // 第 3 帧（该单位移动了，仅复用 layer 画布）：重绘 1 次但不新建 canvas
  const p3 = idlePainter(cycle, () => { painted++; }, box, 1, undefined, undefined, undefined, { layer: p2.reuse?.layer });
  p3.draw(mainCtx, false, false, 1.0, 25);
  assert.equal(created, 1, '移动后仅复用既有 layer 画布，不重新 createElement');
  assert.equal(painted, 2, '移动后刷新一次新姿态');
});

console.log(`\n通过 ${stats.passed} 项，失败 ${stats.failed} 项`);
if (stats.failed > 0) process.exit(1);
