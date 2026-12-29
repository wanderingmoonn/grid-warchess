import { pathToFileURL } from 'node:url';
import { assert, stats, test } from './support.ts';
import { applyLevelToConfig, levelById, validateLevel, type LevelDef } from '../../src/core/level.ts';
import {
  activeChallengesOf, earnedChallengeIds, evaluateChallenges, primaryPlayerSeatOfLevel, resolveLevelChallenges,
} from '../../src/core/level-challenges.ts';
import { canUseType } from '../../src/core/draft.ts';
import { applyAction, buildSiteIndices, refreshMemory } from '../../src/core/rules.ts';
import { createMatch, DEFAULT_CONFIG } from '../../src/core/setup.ts';
import { decodeGameState, encodeGameState } from '../../src/core/state-file.ts';
import type { GameState } from '../../src/core/types.ts';
import { CHAPTERS } from '../../src/levels/chapters.ts';
import { markCleared, starGradesOf, type ChapterProgress } from '../../src/storage/chapter-progress.ts';

function match(id: string, enable = true) {
  const level = levelById(id);
  assert.ok(level);
  const config = applyLevelToConfig(DEFAULT_CONFIG, level);
  config.levelChallenges = enable ? resolveLevelChallenges(level).map(c => c.id) : [];
  return createMatch(config, 42);
}

function endTurn(state: GameState) {
  const result = applyAction(state, { type: 'END_TURN' });
  assert.ok(result.ok);
  return result.state;
}

function roundTrip(state: GameState) {
  const result = decodeGameState(JSON.parse(JSON.stringify(encodeGameState(state))));
  assert.ok(result);
  return result;
}

/** 只推导必须等到的下限。组内同时成立，组间任选。保人目标是败北约束。 */
function earliestVictory(level: LevelDef) {
  if (!level.onlyGoals) return 1;
  const me = primaryPlayerSeatOfLevel(level);
  const groups = new Map<number, number>();
  for (const g of level.goals ?? []) {
    if (g.seat !== me || g.kind === 'keepTarget') continue;
    const bound = g.kind === 'survive' ? g.untilTurn : g.kind === 'waxBelow' ? g.afterTurn : 1;
    const group = g.group ?? 1;
    groups.set(group, Math.max(bound, groups.get(group) ?? 1));
  }
  return groups.size ? Math.min(...groups.values()) : 1;
}

export function run() {
  test('章节里的限时挑战不早于必经的胜利回合，规则挑战有修正或对应的关卡事件', () => {
    for (const chapter of CHAPTERS) for (const node of chapter.nodes) {
      const level = levelById(node.levelId);
      assert.ok(level, node.levelId);
      const all = resolveLevelChallenges(level);
      const enabled = match(node.levelId);
      assert.deepEqual(activeChallengesOf(enabled).map(c => c.id), all.map(c => c.id));
      for (const c of all) {
        const context = level.name + ' / ' + c.id;
        if (c.check?.kind === 'maxTurns') assert.ok(c.check.max >= earliestVictory(level), context);
        if (!c.check || c.check.kind === 'clearWithModifier') {
          assert.ok(Object.keys(c.modifier ?? {}).length ||
            level.events?.some(e => JSON.stringify(e).includes(JSON.stringify(c.id))), context);
        }
        if (c.check?.kind === 'holdHalfWall') assert.ok(enabled.levelState?.historic?.defendedCity, context);
      }
    }
  });

  test('同回合目标只认同一己方行动，第一击读档可接续，跨轮仍能通关但不能补星', () => {
    const s = match('level:main-ch5-ring');
    const towers = s.units.filter(u => u.type === 'command_tower');
    const tanks = s.units.filter(u => u.owner === 'A' && u.type === 'tank');
    const check = activeChallengesOf(s).find(c => c.check?.kind === 'sameTurnEvents')!;
    // 只隔离击毁时机，不要求玩家用特定路线、火力或回合数。
    const shots = towers.map((tower, i) => {
      const tank = tanks[i]!;
      tower.hp = 1;
      tank.x = tower.x + (tower.x < s.w / 2 ? 1 : -1);
      tank.y = tower.y;
      return { type: 'ATTACK' as const, unitId: tank.id, targetId: tower.id };
    });
    const hit = (st: GameState, i: number) => {
      const result = applyAction(st, shots[i]!);
      assert.ok(result.ok);
      return result.state;
    };
    const first = hit(s, 0);
    assert.equal(first.winner, null);
    assert.equal(s.levelState?.historic?.challengeEvents, undefined);
    const same = hit(roundTrip(first), 1);
    assert.equal(same.winner, 'A');
    assert.ok(earnedChallengeIds(same, 'A').includes(check.id));
    const later = endTurn(endTurn(roundTrip(first)));
    assert.equal(evaluateChallenges(later, 'A').find(c => c.id === check.id)?.status, 'fail');
    const split = hit(later, 1);
    assert.equal(split.winner, 'A');
    assert.ok(!earnedChallengeIds(split, 'A').includes(check.id));
    assert.ok(earnedChallengeIds(hit(first, 1), 'A').includes(check.id), '分支操作不能污染撤销快照');
  });

  test('同步挑战拒绝重复或不在关卡内的事件引用', () => {
    const lv = structuredClone(levelById('level:main-ch5-ring')!);
    const pair = lv.challenges!.find(c => c.check?.kind === 'sameTurnEvents')!.check!;
    assert.ok(pair.kind === 'sameTurnEvents');
    assert.ok(validateLevel(lv).ok);
    pair.last = pair.first;
    assert.ok(!validateLevel(lv).ok);
    pair.last = 'missing-event';
    assert.ok(!validateLevel(lv).ok);
  });

  test('困难禁造同时约束选单和现场施工，退回普通规则仍可在同一格建桥', () => {
    const normal = match('level:main-ch5-cross', false);
    const flood = match('level:main-ch5-cross');
    const crew = normal.units.find(u => u.owner === 'A' && u.type === 'foreman')!;
    const bridge = normal.unitTypes.bridge!;
    const cell = buildSiteIndices(normal, bridge, crew)[0]!;
    const build = { type: 'BUILD' as const, unitId: crew.id, unitType: bridge.id,
      x: cell % normal.w, y: Math.floor(cell / normal.w) };
    normal.players.A.gold = flood.players.A.gold = bridge.cost * 10;
    assert.ok(canUseType(normal, 'A', bridge.id));
    assert.ok(applyAction(normal, build).ok);
    assert.ok(!canUseType(flood, 'A', bridge.id));
    assert.ok(!applyAction(flood, build).ok);
    assert.ok(canUseType(flood, 'B', bridge.id), '我方挑战不应限制敌方');
  });

  test('原城耐久以开局为基准，压线仍达标，跌破后修复和读档不能补回这颗星', () => {
    const id = 'level:main-ch2-hold';
    assert.equal(match(id, false).levelState?.historic?.defendedCity, undefined);
    const s = match(id);
    const challenge = activeChallengesOf(s).find(c => c.check?.kind === 'holdHalfWall');
    const wall = s.levelState?.historic?.defendedCity;
    assert.ok(challenge && wall);
    const city = s.cities.find(c => c.id === wall.id)!;
    const enemy = s.units.find(u => u.owner === 'B')!;
    const floor = Math.ceil(city.hp / 2);
    assert.equal(wall.initial, city.hp);
    s.current = enemy.owner;
    enemy.x = city.x;
    enemy.y = city.y - 1;
    s.units = s.units.filter(u => u === enemy || u.x !== enemy.x || u.y !== enemy.y);
    city.hp = floor;
    refreshMemory(s);
    const granted = (x: GameState) => earnedChallengeIds({ ...x, winner: 'A' }, 'A').includes(challenge.id);
    assert.ok(granted(s));
    const hit = applyAction(s, { type: 'SIEGE', unitId: enemy.id, cityId: city.id });
    assert.ok(hit.ok);
    const damaged = hit.state.cities.find(c => c.id === city.id)!;
    assert.ok(damaged.hp > 0 && damaged.hp < floor);
    assert.equal(hit.state.levelState?.historic?.defendedCity?.lowest, damaged.hp);
    assert.equal(s.levelState?.historic?.defendedCity?.lowest, wall.initial, '不能改写可撤回的旧状态');
    damaged.hp = damaged.maxHp;
    const restored = roundTrip(hit.state);
    assert.equal(evaluateChallenges(restored, 'A').find(c => c.id === challenge.id)?.status, 'fail');
    assert.ok(!granted(restored));
  });

  test('蜡像只在交接时计数，之后变化不改历史，普通胜利不保证拿到交接星', () => {
    for (const excess of [false, true]) {
      const s = match('level:containment-02-wax');
      const challenge = activeChallengesOf(s).find(c => c.check?.kind === 'waxHandover');
      const event = s.config.level?.events?.find(e => e.do.some(a => a.kind === 'aiControl' && a.seat === 'A'));
      assert.ok(challenge?.check?.kind === 'waxHandover' && event && 'kind' in event.when && event.when.kind === 'turn');
      const origin = s.units.find(u => u.type === 'wax-effigy')!;
      const count = challenge.check.max + Number(excess);
      s.units = s.units.filter(u => u.type !== origin.type);
      for (let i = 0; i < count; i++) s.units.push({ ...origin, x: s.w - 1 - i, id: 'wax-test-' + i });
      s.turn = event.when.at - 1;
      s.current = 'A';
      refreshMemory(s);
      const end = applyAction(s, { type: 'END_TURN' });
      assert.ok(end.ok);
      const after = roundTrip(end.state);
      assert.equal(after.levelState?.historic?.waxAtHandover, count);
      assert.equal(s.levelState?.historic?.waxAtHandover, undefined);
      after.units = after.units.filter(u => u.type !== origin.type);
      if (!excess) for (let i = 0; i <= challenge.check.max; i++)
        after.units.push({ ...origin, x: s.w - 1 - i, id: 'wax-later-' + i });
      assert.equal(earnedChallengeIds({ ...after, winner: 'A' }, 'A').includes(challenge.id), !excess);
      assert.equal(earnedChallengeIds({ ...after, winner: 'B' }, 'A').includes(challenge.id), false);
    }
  });

  test('临时托管只扣实际走完的本方回合，不能在第一次接手时提前扣掉一轮', () => {
    let s = match('level:containment-02-wax', false);
    const event = s.config.level?.events?.find(e => e.do.some(a => a.kind === 'aiControl' && a.seat === 'A'));
    assert.ok(event && 'kind' in event.when && event.when.kind === 'turn');
    const action = event.do.find(a => a.kind === 'aiControl');
    assert.ok(action && action.kind === 'aiControl');
    s.turn = event.when.at - 1;
    s.current = 'A';
    s = endTurn(s);
    assert.equal(s.aiAutoTurns?.A, action.turns);
    let own = 0;
    while (s.aiControl?.A && !s.winner && s.turn < event.when.at + action.turns * 3) {
      assert.equal(s.aiAutoTurns?.A, action.turns - own);
      if (s.current === 'A') own++;
      s = endTurn(s);
    }
    assert.equal(own, action.turns);
    assert.ok(!s.aiControl?.A);
    assert.equal(s.levelState?.historic?.waxAtHandover, undefined);
  });

  test('旧存档的交接星和城防星保持原 ID，单星重打不降低已有的材质', () => {
    const legacy = [
      ['level:containment-02-wax', 'def-fast'],
      ['level:main-ch2-hold', 'hold-wall'],
      ['level:main-ch3-hold-bridge', 'hold-wall'],
      ['level:main-ch4-hold-iron', 'holdiron-wall'],
    ] as const;
    for (const [id, key] of legacy) {
      const challenges = resolveLevelChallenges(levelById(id));
      const old: ChapterProgress = { node: { cleared: true, at: 1, stars: [key] } };
      const grades = starGradesOf(old, 'node', challenges);
      assert.ok(grades.length, id);
      const replayed = markCleared(old, 'node', { earnedStars: [key], challenges });
      assert.deepEqual(starGradesOf(replayed, 'node', challenges), grades);
    }
  });
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  run();
  if (stats.failed) process.exitCode = 1;
}
