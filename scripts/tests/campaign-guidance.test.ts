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
import { createUnitOrders } from '../../src/ui/unit-orders.ts';
import { previousCampaignEvent } from '../../src/core/campaign-briefing.ts';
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
  test('首次升级标记落在升级成功后的一手，视野外的敌城和失败指令不产生标记', () => {
    const { s, b, home } = field();
    s.fog = true;
    s.players.A.gold = 9999;
    Object.assign(b, { x: 15, y: 15 });
    for (const city of s.cities.filter(c => c.owner === 'B')) Object.assign(city, { x: 14, y: 14 });
    const up: Action = { type: 'UPGRADE', cityId: home.id };
    const replay = (viewer: 'A' | 'B') => {
      const res = buildReplay({ seed: s.seed, config: s.config, initial: encodeGameState(s), actions: [up, up] }, viewer);
      assert.ok(res.ok);
      return res.session;
    };
    const local = replay('A');
    assert.equal(local.markers?.length, 1);
    const mark = local.markers![0]!;
    assert.equal(mark.kind, 'upgrade');
    assert.equal(mark.step, 1);
    assert.equal(mark.cityId, home.id);
    assert.equal(local.stateAt(mark.step).cities.find(c => c.id === home.id)?.era, home.era + 1);
    assert.equal(replay('B').markers, undefined);
    s.players.A.gold = 0;
    assert.equal(replay('A').markers, undefined);
  });

  test('存档预览只取刚过去的整轮，按本机席位过滤私有消息，共用设备仅展示公开战况', () => {
    const { s, home } = field();
    s.players.A.gold = 9999;
    const upgraded = after(s, { type: 'UPGRADE', cityId: home.id });
    const end: Action = { type: 'END_TURN' };
    assert.equal(previousCampaignEvent(upgraded), undefined);
    // 2027-01-02：时代升级不写战报，所以"刚升了级"不再是首页摘要来源。
    const next = after(after(upgraded, end), end);
    assert.equal(previousCampaignEvent(next, { seat: 'A' }), undefined);
    assert.equal(previousCampaignEvent(next, { seat: 'B' }), undefined);
    assert.equal(previousCampaignEvent(next, { seat: 'A', spectator: true }), undefined);
    next.aiControl = { A: false, B: false };
    assert.equal(previousCampaignEvent(next), undefined);
    next.log.push({ turn: 2, round: 1, player: 'B', text: 'H8 被攻破——派兵入驻后可重建', open: true });
    assert.match(previousCampaignEvent(next) ?? '', /H8 城被攻破/);
    next.log.push({ turn: 2, round: 1, player: 'B', text: '支付 50 金重建，H8 归你', open: true });
    assert.equal(previousCampaignEvent(next), '上轮 · ' + next.players.B.name + '重建 H8');
    next.log.push({ turn: 3, round: 2, player: 'A', text: 'A1 被攻破', open: true });
    assert.doesNotMatch(previousCampaignEvent(next) ?? '', /A1/);
    for (const e of next.log) delete e.round;
    assert.match(previousCampaignEvent(next) ?? '', /重建 H8/);
    next.turn++;
    assert.equal(previousCampaignEvent(next), undefined);
  });


  test('留守只跳过轮巡，不消耗行动。已经看见的敌人不会反复提醒，受击、新接敌与换回合会解除', () => {
    const { s, a, b } = field();
    Object.assign(b, { x: 5, y: 7 });
    const controls = createUnitOrders();
    const view = () => playerView(s, 'A');
    const original = JSON.stringify(s);
    assert.equal(controls.toggle(view(), 'A', b.id), false);
    assert.equal(controls.toggle(view(), 'A', a.id), true);
    const marked = controls.read(view(), 'A');
    assert.equal(marked.all.length, 0);
    assert.equal(marked.held[0]?.id, a.id);
    assert.equal(marked.list('targets').length, 0);
    assert.equal(controls.takeWake(), 0);
    assert.equal(JSON.stringify(s), original);
    a.hp--;
    const hit = controls.read(view(), 'A');
    assert.equal(hit.list('targets')[0]?.id, a.id);
    assert.equal(controls.takeWake(), 1);
    assert.equal(controls.takeWake(), 0);
    controls.toggle(view(), 'A', a.id);
    controls.choose('held');
    s.units.push({ ...b, id: 'new-contact', x: 6, y: 6 });
    assert.equal(controls.read(view(), 'A').held.length, 0);
    assert.equal(controls.filter, 'all');
    assert.equal(controls.takeWake(), 1);
    controls.toggle(view(), 'A', a.id);
    s.turn += 2;
    assert.equal(controls.read(view(), 'A').held.length, 0);
    assert.equal(controls.takeWake(), 0);
  });

  test('留守、寻敌与救城只用当前地图的可见敌军，空白迷雾和盟军不会触发', () => {
    const { s, a, b } = field();
    s.fog = true;
    const orders = createUnitOrders();
    const clipped = () => playerView(s, 'A', false, true, { [EARTH]: [a.y * s.w + a.x] });
    orders.toggle(clipped(), 'A', a.id);
    Object.assign(b, { x: 5, y: 7 });
    const v = clipped();
    assert.equal(v.state.units.some(u => u.id === b.id), false);
    assert.equal(orders.read(v, 'A').held.length, 1);
    assert.equal(orders.takeWake(), 0);
    const red = s.seats!.find(x => x.id === 'A')!;
    s.seats!.find(x => x.id === 'B')!.team = red.team;
    const ally = playerView(s, 'A', true);
    assert.equal(orders.read(ally, 'A').held.length, 1);
    orders.release();
    const all = orders.read(ally, 'A');
    assert.equal(all.list('targets').length, 0);
    assert.equal(all.list('relief').length, 0);
    assert.equal(all.counts.get(EARTH), 1);
    assert.equal(all, orders.read(ally, 'A'));
  });

  test('待命保留走完、打完但仍能付款的驻军。救城排除缺钱、敌占和看不清的废墟', () => {
    const { s, a, b, home } = ruins();
    Object.assign(a, { x: home.x, y: home.y, moved: true, acted: true, attacksLeft: 0 });
    const orders = createUnitOrders();
    const list = () => orders.read(playerView(s, 'A'), 'A');
    s.players.A.gold = rebuildCost(home);
    assert.equal(list().all[0]?.id, a.id);
    assert.equal(list().list('relief')[0]?.id, a.id);
    assert.match(list().detail(a), /重建/);
    assert.equal(list().list('targets').length, 0);
    s.players.A.gold--;
    assert.equal(list().all.length, 0);
    s.players.A.gold++;
    Object.assign(b, { x: home.x + 1, y: home.y });
    assert.equal(list().all.length, 0);
    Object.assign(b, { x: 15, y: 15 });
    s.fog = true;
    const partial = playerView(s, 'A', false, true, { [EARTH]: [a.x + a.y * s.w] });
    assert.equal(orders.read(partial, 'A').list('relief').length, 0);
  });

  test('救城路线区分当场开火、移步还击和进城驻防，筛选本身不走子', () => {
    const { s, a, b, home } = field();
    Object.assign(b, { x: 6, y: 6, type: 'archer', acted: true, moved: true, moveSpent: 8, attacksLeft: 0 });
    home.hp--;
    const rear = { ...a, id: 'reserve', x: 4, y: 6 };
    const guard = { ...a, id: 'guard', x: 9, y: 8 };
    s.units.push(rear, guard);
    const before = JSON.stringify(s);
    const roster = createUnitOrders().read(playerView(s, 'A'), 'A');
    assert.equal(roster.list('targets')[0]?.id, a.id);
    assert.equal(roster.list('relief')[0]?.id, a.id);
    assert.equal(roster.route(a)?.step, undefined);
    assert.equal(roster.route(a)?.target?.id, b.id);
    const move = roster.route(rear)?.step!;
    assert.equal(roster.route(rear)?.target?.id, b.id);
    assert.ok(move);
    assert.ok(roster.route(guard)?.step);
    assert.equal(roster.route(guard)?.target, undefined);
    assert.equal(JSON.stringify(s), before);
    const placed = after(s, { type: 'MOVE', unitId: rear.id, x: move.x, y: move.y });
    after(placed, { type: 'ATTACK', unitId: rear.id, targetId: b.id });
  });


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
