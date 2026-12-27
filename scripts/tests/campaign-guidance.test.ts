import { pathToFileURL } from 'node:url';
import { assert, test, stats } from './support.ts';
import { EARTH } from '../../src/core/board.ts';
import { battleIntel, battleMoments } from '../../src/core/battle-moments.ts';
import { buildBattleCard } from '../../src/core/battle-card.ts';
import { cityBudget, rebuildPreview } from '../../src/core/campaign-defense.ts';
import { eraDef } from '../../src/core/config.ts';
import { buildReplay } from '../../src/core/replay-file.ts';
import { encodeGameState } from '../../src/core/state-file.ts';
import { campaignRuleName } from '../../src/core/campaign-economy.ts';
import { cityChoices, lostCityOf } from '../../src/core/campaign-choices.ts';
import { playerView, type PlayerView } from '../../src/core/fog.ts';
import { applyAction, cityDefenseAfterUpgrade, cityTiles, incomeOf, rebuildCost, rebuildProblem, unitIncome, unitYield } from '../../src/core/rules.ts';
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

  test('失守预算与实际少收的金币一致，升级提高的重建费和同一回合的其他支出都会计入', () => {
    const { s, home, b } = field();
    s.players.A.gold = rebuildCost(home);
    home.hp = 1;
    const view = playerView(s, 'A');
    const before = JSON.stringify(view.state);
    const budget = cityBudget(view, 'A', home)!;
    assert.equal(JSON.stringify(view.state), before);
    const lost = structuredClone(view.state);
    Object.assign(lost.cities.find(c => c.id === home.id)!, { hp: 0, owner: null, ruined: true, formerOwner: 'A' });
    assert.equal(budget.income, incomeOf(lost, 'A'));
    assert.equal(budget.loss + budget.income, incomeOf(view.state, 'A'));
    assert.equal(budget.balance, s.players.A.gold + budget.income - rebuildCost(home));
    const up = { ...home, ...cityDefenseAfterUpgrade(home, eraDef(home.era + 1)) };
    const upgraded = cityBudget(view, 'A', home, up)!;
    assert.equal(upgraded.cost, rebuildCost(up));
    assert.equal(upgraded.balance - budget.balance, budget.cost - upgraded.cost);
    const spent = budget.balance + 1;
    view.state.players.A.gold -= spent;
    assert.equal(cityBudget(view, 'A')!.balance, budget.balance - spent);
    assert.equal(cityBudget(view, 'B'), undefined);
    s.fog = true;
    const fog = playerView(s, 'A');
    assert.ok(!fog.state.units.some(u => u.id === b.id));
    const expected = cityBudget(fog, 'A');
    s.units = s.units.filter(u => u.id !== b.id);
    assert.deepEqual(cityBudget(playerView(s, 'A'), 'A'), expected);
    s.config.freeRebuild = true;
    assert.equal(cityBudget(playerView(s, 'A'), 'A'), undefined);
  });

  test('重建预估按实际城墙占地和下一轮单发伤害计算，已出手的敌军仍有威胁，雾外不显示', () => {
    const { s, a, home, b } = ruins();
    Object.assign(a, { x: home.x, y: home.y });
    Object.assign(b, { x: home.x + home.size, y: home.y, acted: true, attacksLeft: 0 });
    home.armor = 0;
    s.players.A.gold = 2 * rebuildCost(home);
    const view = playerView(s, 'A');
    const source = JSON.stringify(view.state);
    const info = rebuildPreview(view, 'A', home)!;
    assert.equal(JSON.stringify(view.state), source);
    assert.equal(info.fire.length, 1);
    assert.equal(info.fire[0]!.x, b.x);
    const rebuilt = after(s, { type: 'REBUILD', unitId: a.id, cityId: home.id });
    assert.equal(rebuilt.players.A.gold, info.balance);
    assert.equal(rebuilt.cities.find(c => c.id === home.id)!.hp, info.hp);
    const enemy = after(rebuilt, { type: 'END_TURN' });
    const hp = enemy.cities.find(c => c.id === home.id)!.hp;
    const hit = after(enemy, { type: 'SIEGE', cityId: home.id, unitId: b.id });
    assert.equal(hp - hit.cities.find(c => c.id === home.id)!.hp, Math.min(hp, info.fire[0]!.damage));
    view.state.fog = true;
    view.visibleByBoard[EARTH] = cityTiles(home).map(t => t.x + t.y * s.w);
    const visible = rebuildPreview(view, 'A', home)!;
    assert.ok(visible.fog && !visible.fire.length);
    view.state.units = view.state.units.filter(u => u.id !== b.id);
    assert.deepEqual(rebuildPreview(view, 'A', home), visible);
    view.visibleByBoard[EARTH]!.pop();
    assert.equal(rebuildPreview(view, 'A', home), undefined);
    assert.equal(cityBudget(view, 'A', home)?.ruined, false);
  });

  test('复盘只标记已执行的攻城、失城和重建，受限回看不能凭标记发现雾外易手', () => {
    const { s, a, b, home } = ruins();
    Object.assign(a, { x: home.x, y: home.y });
    Object.assign(b, { x: home.x + home.size, y: home.y });
    home.maxHp = 1;
    home.armor = 0;
    s.players.A.gold = rebuildCost(home);
    const take: Action = { type: 'REBUILD', unitId: a.id, cityId: home.id };
    const hit: Action = { type: 'SIEGE', unitId: b.id, cityId: home.id };
    const replay = (actions: Action[], viewer?: 'B') => {
      const result = buildReplay({ seed: s.seed, config: s.config, initial: encodeGameState(s), actions }, viewer);
      assert.ok(result.ok);
      return result.session;
    };
    const full = replay([take, { type: 'END_TURN' }, hit]);
    assert.equal(full.applied, full.actions.length);
    for (const kind of ['siege', 'loss', 'rebuild']) {
      const m = full.markers!.find(x => x.kind === kind)!;
      assert.equal(full.actions[m.step - 1]!.type, kind === 'rebuild' ? 'REBUILD' : 'SIEGE');
      const frame = full.stateAt(m.step);
      assert.ok(m.label.includes(frame.players[frame.current].name));
    }
    const stopped = replay([take, take, hit]);
    assert.ok(stopped.stopReason);
    assert.deepEqual(stopped.markers?.map(m => m.kind), ['rebuild']);
    s.fog = true;
    Object.assign(b, { x: s.w - 1, y: s.h - 1 });
    for (const c of s.cities.filter(c => c.owner === 'B')) Object.assign(c, { x: s.w - 2, y: s.h - 2 });
    assert.equal(replay([take], 'B').markers, undefined);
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
