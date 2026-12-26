import { pathToFileURL } from 'node:url';
import { assert, test, stats } from './support.ts';
import { EARTH } from '../../src/core/board.ts';
import { battleIntel, battleMoments } from '../../src/core/battle-moments.ts';
import { buildBattleCard } from '../../src/core/battle-card.ts';
import { campaignRuleName } from '../../src/core/campaign-economy.ts';
import { cityChoices, lostCityOf } from '../../src/core/campaign-choices.ts';
import { playerView, type PlayerView } from '../../src/core/fog.ts';
import { applyAction, cityTiles, incomeOf, rebuildCost, rebuildProblem, unitIncome, unitYield } from '../../src/core/rules.ts';
import { createMatch, DEFAULT_CONFIG } from '../../src/core/setup.ts';
import type { GameState, Action } from '../../src/core/types.ts';
import { createBoardTactics } from '../../src/ui/board-tactics.ts';

function field() {
  const s = createMatch({ ...DEFAULT_CONFIG, campaignV2: true, firstSide: 'A', size: 16 }, 121601);
  s.fog = false;
  for (const tile of s.tiles) tile.terrain = 'plain';
  const a = s.units.find(u => u.owner === 'A' && u.type === 'militia')!;
  const b = s.units.find(u => u.owner === 'B' && u.type === 'militia')!;
  s.units = [a, b];
  Object.assign(a, { x: 6, y: 7 });
  Object.assign(b, { x: 15, y: 15 });
  const home = s.cities.find(c => c.owner === 'A')!;
  Object.assign(home, { x: 7, y: 7, size: 2, originOwner: 'A' });
  return { s, a, b, home };
}

function after(s: GameState, action: Action) {
  const out = applyAction(s, action);
  assert.ok(out.ok, out.ok ? '' : out.reason);
  return out.state;
}

function ruins() {
  const ctx = field();
  ctx.s.cityLostSeats = ['A'];
  Object.assign(ctx.home, { owner: null, hp: 0, formerOwner: 'A', ruined: true });
  return ctx;
}

export function run() {
  test('临水经济格子的棋盘预览与移入后的资源、过回合的结算一致', () => {
    const { s, a, home } = field();
    Object.assign(home, { x: 0, y: 0 });
    a.type = 'lumberjack';
    const next = a.y * s.w + a.x + 1;
    s.tiles[next]!.terrain = 'forest';
    s.tiles[next + 1]!.terrain = 'water';
    const source = JSON.stringify(s);
    const preview = createBoardTactics()(s, a, EARTH)!.incomeHints().get(next);
    assert.ok(preview?.gold && preview.gold > unitIncome(s, a));
    assert.equal(JSON.stringify(s), source);
    const moved = after(s, { type: 'MOVE', unitId: a.id, x: a.x + 1, y: a.y });
    assert.deepEqual(unitYield(moved, moved.units.find(u => u.id === a.id)!), preview);
    const gold = moved.players.A.gold;
    const paid = after(after(moved, { type: 'END_TURN' }), { type: 'END_TURN' });
    assert.equal(paid.players.A.gold - gold, incomeOf(moved, 'A'));
    const old = { ...s.config, campaignEconomy: 'mines' as const };
    assert.notEqual(campaignRuleName(old), campaignRuleName(s.config));
    assert.equal(buildBattleCard(s, 'A', 'test').campaignRule, campaignRuleName(s.config));
    assert.notEqual(campaignRuleName(s.config), campaignRuleName(DEFAULT_CONFIG));
  });

  test('失城提示不修改存档，路线能合法走入城，补足差额后可重建，敌方驻军阻止入驻', () => {
    const { s, a, b, home } = ruins();
    s.players.A.gold = 0;
    const before = JSON.stringify(s);
    const view = playerView(s, 'A');
    const lost = lostCityOf(view, 'A')!;
    const info = cityChoices(view, 'A', lost);
    assert.equal(info.status, 'short');
    assert.equal(info.short, rebuildCost(home));
    assert.equal(JSON.stringify(s), before);
    const to = info.routes[0]!;
    const moved = after(s, { type: 'MOVE', unitId: a.id, x: to.x, y: to.y });
    moved.players.A.gold = info.short!;
    assert.equal(cityChoices(playerView(moved, 'A'), 'A', lost).status, 'ready');
    const winner = after(moved, { type: 'REBUILD', unitId: a.id, cityId: home.id });
    assert.equal(winner.cities.find(c => c.id === home.id)!.hp, info.hp);
    assert.equal(lostCityOf(playerView(winner, 'A'), 'A', lost), undefined);
    Object.assign(b, { x: home.x, y: home.y });
    const occupied = cityChoices(playerView(s, 'A'), 'A', lost);
    assert.equal(occupied.status, 'occupied');
    assert.equal(occupied.routes.length, 0);
    Object.assign(b, { x: 15, y: 15 });
    a.custom = { footprint: 2 };
    s.players.A.gold = info.short!;
    assert.equal(rebuildProblem(s, a, home), null);
    assert.equal(cityChoices(playerView(s, 'A'), 'A', lost).status, 'ready');
  });

  test('视野缺失时未知城址的归属、价格、驻军变化不改变提示或战报', () => {
    const { s, home } = ruins();
    const view = playerView(s, 'A');
    view.state.fog = true;
    const tiles = cityTiles(home);
    const hidden: PlayerView = { ...view, visibleByBoard: { [EARTH]: [] } };
    const lost = lostCityOf(hidden, 'A')!;
    const info = cityChoices(hidden, 'A', lost);
    assert.equal(info.status, 'scout');
    assert.equal(info.cost, undefined);
    assert.deepEqual(info.enemies, []);
    const hiddenHome = hidden.state.cities.find(c => c.id === home.id)!;
    Object.assign(hiddenHome, { owner: 'B', ruined: false, maxHp: home.maxHp * 2 });
    assert.deepEqual(cityChoices(hidden, 'A', lost), info);
    assert.ok(!battleIntel(hidden, 'A').cities.some(c => c.id === home.id));
    Object.assign(hiddenHome, { owner: null, ruined: true });
    hidden.visibleByBoard[EARTH] = tiles.slice(1).map(t => t.y * s.w + t.x);
    assert.equal(cityChoices(hidden, 'A', lost).status, 'scout');
  });

  test('同轮的接管与失城均记入战报，隐藏攻击者不留下类型或位置', () => {
    const { s, a, b, home } = ruins();
    s.players.A.gold = rebuildCost(home);
    Object.assign(a, { x: home.x, y: home.y });
    const take: Action = { type: 'REBUILD', cityId: home.id, unitId: a.id };
    const own = after(s, take);
    const hit: Action = { type: 'SIEGE', cityId: home.id, unitId: b.id };
    const first = battleMoments(s, own, take, 'A', 1);
    const lost = battleMoments(own, s, hit, 'A', 2);
    assert.deepEqual([...first, ...lost].map(e => e.kind), ['capture', 'loss']);
    assert.equal(first[0]!.round, lost[0]!.round);
    assert.equal(battleMoments(own, s, hit, 'B', 2)[0]!.kind, 'breach');
    own.fog = s.fog = true;
    assert.ok(!playerView(own, 'A').state.units.some(u => u.id === b.id));
    const masked = battleMoments(own, s, hit, 'A', 2);
    assert.notEqual(masked[0]!.detail, lost[0]!.detail);
    const noActor = battleMoments(own, s, { ...hit, unitId: 'unknown' }, 'A', 2);
    assert.deepEqual(masked, noActor);
    const summary = buildBattleCard({ ...s, winner: 'B' }, 'A', 'test');
    assert.equal(summary.moments, undefined);
  });
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  run();
  if (stats.failed) process.exitCode = 1;
}
