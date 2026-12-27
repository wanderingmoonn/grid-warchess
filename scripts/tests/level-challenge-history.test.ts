import { pathToFileURL } from 'node:url';
import { assert, stats, test } from './support.ts';
import { applyLevelToConfig, levelById, type LevelDef } from '../../src/core/level.ts';
import {
  activeChallengesOf, earnedChallengeIds, evaluateChallenges, primaryPlayerSeatOfLevel, resolveLevelChallenges,
} from '../../src/core/level-challenges.ts';
import { applyAction, refreshMemory } from '../../src/core/rules.ts';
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

  test('aiControl 临时托管只扣实际走完的本方回合，到 0 自动收回', () => {
    /* 2026-12-27：容-2 改版后不再用 aiControl；机制本身还在（通用事件动作），这里用一份自造关卡测它 */
    const level: LevelDef = {
      ...levelById('level:containment-02-wax')!,
      goals: [{ kind: 'survive', seat: 'A', untilTurn: 99 }],
      events: [{ id: 'h', when: { kind: 'turn', at: 2 }, do: [{ kind: 'aiControl', seat: 'A', turns: 2 }] }],
    };
    const config = applyLevelToConfig(DEFAULT_CONFIG, level);
    config.levelChallenges = [];
    let s = createMatch(config, 42);
    s.turn = 1;
    s.current = 'A';
    s = endTurn(s);
    assert.equal(s.aiAutoTurns?.A, 2);
    let own = 0;
    while (s.aiControl?.A && !s.winner && s.turn < 12) {
      if (s.current === 'A') own++;
      s = endTurn(s);
    }
    assert.equal(own, 2);
    assert.ok(!s.aiControl?.A);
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
