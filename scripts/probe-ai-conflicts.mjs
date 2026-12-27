/**
 * node --experimental-strip-types scripts/probe-ai-conflicts.mjs
 * 默认复跑 H11 和 F13。加 --all 复跑 24 个种子 × 两套规则 × 两种先手。
 * --new-maps 单独检查另 12 个种子。--recovery 只跑第三阶段的四个重建案例。
 * --garrison 复跑第四阶段调防样例，--field 复跑 12 个排查种子，--holdout 单独复跑 16 个留出种子。
 * 首座原城被原主收复后，等原主再次行动才计是否守住。终局或达到上限时单列。
 * 每个样本双方都用中级脚本。异常计数用于定位，不把战术性断桥、撤退自动判为错误。
 */
import assert from 'node:assert/strict';
import { aiNextAction } from '../src/core/ai.ts';
import { createMatch, DEFAULT_CONFIG } from '../src/core/setup.ts';
import { applyAction, distToCity } from '../src/core/rules.ts';
import { finishGame } from './lib/campaign-run.mjs';

function inspect(seed, firstSide, river) {
  const config = {
    ...DEFAULT_CONFIG, size: 16, startEra: 2, playerCount: 2, aiOpponent: true, aiLevel: 'tactic',
    aiBrain: 'script', aiSeats: ['A', 'B'], firstSide, ...(river ? { campaignV2: true } : {}),
  };
  const actions = [];
  // 重放动作不会重建 AI 内部记忆。决策时标记侦察，在重放中只统计真正执行的动作。
  const surveys = new Set(), posts = new Map();
  finishGame(createMatch(config, seed), actions, 120, (state, budget, rejected) => {
    const me = state.current;
    const last = state.aiFocus?.[me]?.surveyed;
    const count = last?.turn === state.turn ? last.sites.length : 0;
    const before = state.aiFocus?.[me]?.rebuilds;
    const action = aiNextAction(state, budget, rejected);
    const now = state.aiFocus?.[me]?.surveyed;
    // 上一次动作被拒时，下一个候选仍然占同一个序号。
    surveys.delete(actions.length);
    posts.delete(actions.length);
    for (const [id, last] of Object.entries(state.aiFocus?.[me]?.rebuilds ?? {})) {
      if (last.post?.turn !== state.turn || before?.[id]?.post?.turn === state.turn) continue;
      assert.equal(action?.type, 'MOVE');
      assert.equal(action.unitId, last.post.unitId);
      assert.ok(!posts.has(actions.length));
      assert.ok(state.round - last.round >= 0 && state.round - last.round < 3);
      posts.set(actions.length, { id, capturedTurn: last.turn });
    }
    if (now?.turn === state.turn && now.sites.length > count) {
      assert.equal(action?.type, 'MOVE');
      assert.equal(new Set(now.sites).size, now.sites.length);
      surveys.add(actions.length);
    }
    return action;
  });
  // 只按规则重放实际行动，避免读取后续决策改变过的记忆或依赖本地推演缓存。
  let s = createMatch(config, seed);
  const result = {
    seed, firstSide, river, orders: 0, builds: 0, destroy: 0, noMove: 0, deck: 0,
    back: 0, ping: 0, repeatedRebuild: 0, reversals: [],
    fallen: 0, reclaimed: 0, held: 0, heldThree: 0, lostAgain: 0, unobserved: 0, rebuilds: 0, surveys: 0, deployments: 0, entered: 0, outside: 0, shifted: 0,
  };
  let home;
  const bridges = new Map(), lastMove = new Map(), repairs = new Map();
  let moves = 0;
  for (const [index, { by, ...a }] of actions.entries()) {
    assert.equal(s.current, by);
    const step = applyAction(s, a);
    assert.ok(step.ok, step.reason);
    const next = step.state;
    // 在下一次行动开始时读城防。先记录再操作，避免把第二次抢回误当成一直守住。
    if (home && by === home.owner && s.round === home.watch) {
      const held = s.cities.some(c => c.id === home.id && c.owner === home.owner && !c.ruined);
      if (result.unobserved) {
        result[held ? 'held' : 'lostAgain']++;
        result.unobserved = 0;
      }
      // 中途再次失守即停止计数，不能把重新夺回的城算成连续持有。
      if (held && s.round === home.rebuilt + 3) result.heldThree++;
      home.watch = held && !result.heldThree ? s.round + 1 : undefined;
    }
    if (!home) {
      const lost = s.cities.find(c => c.owner && c.owner === c.originOwner && !c.ruined &&
        next.cities.some(n => n.id === c.id && n.ruined));
      if (lost) {
        home = { id: lost.id, owner: lost.owner };
        result.fallen++;
      }
    }
    if (a.type !== 'END_TURN') result.orders++;
    if (a.type === 'BUILD' && s.unitTypes[a.unitType].bridges) {
      result.builds++;
      const bridge = next.tiles[a.y * s.w + a.x].bridge;
      if (bridge?.id) bridges.set(bridge.id, { by, turn: s.turn, moves });
    }
    // 途中开过火、盖过建筑或执行过其他任务的单位不算连续折返。
    if (a.type !== 'MOVE' && a.unitId) lastMove.delete(a.unitId);
    if (a.type === 'ATTACK') {
      const made = bridges.get(a.targetId);
      if (made && a.x !== undefined && a.y !== undefined) {
        const at = a.y * s.w + a.x;
        assert.equal(s.tiles[at].bridge?.id, a.targetId);
        if (s.units.some((u) => u.owner === by && u.x === a.x && u.y === a.y)) result.deck++;
        if (made.by === by && made.turn === s.turn && !next.tiles[at].bridge?.hp) {
          result.destroy++;
          if (made.moves === moves) result.noMove++;
        }
      }
    }
    if (a.type === 'REBUILD') {
      result.rebuilds++;
      if (!result.reclaimed && home?.id === a.cityId && home.owner === by) {
        home.rebuilt = s.round;
        home.watch = s.round + 1;
        result.reclaimed++;
        result.unobserved++;
      }
      const city = by + '/' + a.cityId;
      if (repairs.has(city) && s.round - repairs.get(city) <= 2) result.repeatedRebuild++;
      repairs.set(city, s.round);
    }
    if (a.type === 'MOVE') {
      if (surveys.has(index)) result.surveys++;
      moves++;
      const u = s.units.find((x) => x.id === a.unitId);
      const v = next.units.find((x) => x.id === a.unitId);
      const post = posts.get(index);
      if (post) {
        const site = s.cities.find(c => c.id === post.id);
        assert.ok(site && !site.ruined && site.owner === by && site.capturedTurn === post.capturedTurn);
        result.deployments++;
        if (distToCity(a, site) > 0) result.outside++;
        else if (distToCity(u, site) > 0) result.entered++;
        else result.shifted++;
      }
      if (v) {
        const from = u.y * s.w + u.x, to = v.y * s.w + v.x;
        const last = lastMove.get(a.unitId);
        const reversed = last?.round === s.round - 1 && last.to === from && last.from === to;
        // 甲→乙→甲→乙计一次，继续走回甲再计一次。
        if (reversed) result.back++;
        if (reversed && last.reversed) {
          result.ping++;
          result.reversals.push({ round: s.round, by, id: u.id, type: u.type });
        }
        lastMove.set(a.unitId, { from, to, round: s.round, reversed });
      }
    }
    s = next;
  }
  assert.equal(result.held + result.lostAgain + result.unobserved, result.reclaimed);
  assert.ok(result.heldThree <= result.held);
  return result;
}

function series(start, length) {
  return Array.from({ length }, (_, i) => start + i).flatMap((seed) =>
    ['A', 'B'].flatMap((side) => [false, true].map((river) => [seed, side, river])));
}
const cases = process.argv.includes('--all') ? series(122701, 24)
  : process.argv.includes('--new-maps') ? series(123101, 12)
  : process.argv.includes('--field') ? series(123201, 12)
  : process.argv.includes('--holdout') ? series(123301, 16)
  : process.argv.includes('--garrison') ? [[122710, 'B', false], [122721, 'A', true], [123103, 'B', true], [123111, 'B', false], [123204, 'A', true]]
  : process.argv.includes('--recovery') ? [[122716, 'A', false], [122721, 'A', true], [122723, 'B', true], [122701, 'A', true]]
  : [[122710, 'B', true], [122720, 'B', false]];
const totals = {};
for (const args of cases) {
  const row = inspect(...args);
  console.log(JSON.stringify(row));
  for (const [key, value] of Object.entries(row)) {
    if (key !== 'seed' && typeof value === 'number') totals[key] = (totals[key] ?? 0) + value;
  }
}
console.log(JSON.stringify({ games: cases.length, ...totals }));
