/** Runs against a loopback HTTP server with a fresh data directory. */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import fs, { mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { createServer, type IncomingMessage, type ServerResponse } from 'node:http';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { eggSpots, reachableTiles } from '../src/core/rules.ts';
import { playerView } from '../src/core/fog.ts';
import { adoptRemoteState } from '../src/core/save-migrate.ts';
import { eggPlacement } from '../src/ui/egg-placement.ts';
import { createUnitOrders } from '../src/ui/unit-orders.ts';
import { createMatch, DEFAULT_CONFIG } from '../src/core/setup.ts';
import { modulesOf, setModulesOf } from '../src/core/armor.ts';
import type { StoredGameState } from '../src/core/state-file.ts';
import { restoreView, viewParts, type ViewChanges } from '../src/net/room-delta.ts';
import { newRecoveryCode } from '../src/net/room-recovery.ts';
import type { RoomInfo, RoomSnapshot, RoomSummary, RoomUpdate } from '../src/net/room.ts';

const parent = realpathSync(tmpdir());
const folder = mkdtempSync(join(parent, 'warchess-room-test-'));
const previousFolder = process.env.WARCHESS_DATA;
process.env.WARCHESS_DATA = folder;
const { handle, startSweeper } = await import(new URL('../server/api.mjs', import.meta.url).href) as {
  handle: (req: IncomingMessage, res: ServerResponse) => Promise<void>;
  startSweeper: () => ReturnType<typeof setInterval>;
};
const server = createServer((req, res) => void handle(req, res));
await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
const address = server.address();
assert.ok(address && typeof address === 'object');
const root = `http://127.0.0.1:${address.port}/api`;

async function post<T>(path: string, input: unknown, status = 200): Promise<T> {
  const response = await fetch(root + path, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(input),
  });
  const reply = await response.json() as { data: T; error?: string };
  assert.equal(response.status, status, `${path}: ${reply.error ?? ''}`);
  return reply.data;
}

type Opened = { seat: 'A' | 'B'; snapshot: RoomSnapshot };
type Claim = { result: 'ok' | 'taken'; snapshot?: RoomSnapshot };

try {
  const tokenA = randomUUID();
  let tokenB = randomUUID();
  const fixture = createMatch({
    ...DEFAULT_CONFIG, size: 16, expansionIds: ['blackout'], aiOpponent: false, aiAlly: false, aiSeats: [],
  }, 424200);
  fixture.tiles.forEach((tile) => { if (!tile.cityId) tile.terrain = 'plain'; });
  const city = fixture.cities.find((candidate) => candidate.owner === 'A')!;
  const a = fixture.units.find((unit) => unit.owner === 'A')!;
  const b = fixture.units.find((unit) => unit.owner === 'B')!;
  a.x = city.x; a.y = city.y;
  b.x = 2; b.y = 5;
  fixture.cities = fixture.cities.filter((candidate) => candidate.y < 8);
  fixture.units = [a, b];
  fixture.memory.A.known = [];
  fixture.memory.A.tiles = {};
  fixture.memory.A.tilesByBoard = {};
  fixture.memory.A.cities = [];
  fixture.memory.B.known = [];
  fixture.memory.B.tiles = {};
  fixture.memory.B.tilesByBoard = {};
  const hidden = b.y * 16 + b.x;
  fixture.tiles[hidden] = { cityId: null, terrain: 'mountain' };
  const bridgeCell = hidden + 1;
  fixture.tiles[bridgeCell] = {
    cityId: null, terrain: 'marsh', bridge: { source: 'unit', unitId: 'hidden-bridge' },
  };
  fixture.units.push({
    id: 'hidden-bridge', type: 'bridge', owner: 'B', x: b.x + 1, y: b.y,
    hp: 25, kills: 0, moved: false, acted: false,
  });
  fixture.players.B.gold = 98765;
  fixture.log.push({ turn: 1, player: 'B', text: 'other-seat-private-log' });
  // 2027-01-02：只给上帝/观战看的条目（召唤收容物/死境之门事件链）——玩家收不到，观众收得到。
  fixture.log.push({ turn: 1, player: 'A', text: 'gm-only-log', gmOnly: true });

  const ownTile = a.y * fixture.w + a.x;
  fixture.overlays = { shadow: [ownTile, hidden] };
  const created = await post<Opened>('/rooms', { hostKey: randomUUID(), mode: 'current', state: fixture, token: tokenA });
  assert.deepEqual(created.snapshot.state.overlays?.shadow, [ownTile], '暗影只传本席看见的格子');
  const room = `/rooms/${created.snapshot.code}`;
  assert.equal(created.seat, 'A');
  assert.equal(created.snapshot.state.tiles[hidden]?.terrain, 'void');
  assert.deepEqual(created.snapshot.state.tiles[bridgeCell], { cityId: null, terrain: 'void' });
  assert.doesNotMatch(JSON.stringify(created.snapshot), /hidden-bridge/);
  assert.equal(created.snapshot.state.units.some((u) => u.id === b.id), false);
  assert.equal(created.snapshot.state.players.B.gold, 0);
  assert.notEqual(created.snapshot.state.seed, fixture.seed);
  assert.doesNotMatch(JSON.stringify(created), /other-seat-private-log|98765/);
  assert.equal(created.snapshot.state.log.some((e) => e.text === 'gm-only-log'), false, '带席位玩家看不到 gmOnly 日志');
  const head = await post<RoomInfo>(room + '/info', {});
  assert.equal(head.seats.A, true);
  assert.equal(head.seats.B, false);
  // 迷雾进行中也允许观战：观众拿全知视角（2026-11-30 口径，暂不做反作弊）。
  assert.equal(head.watchable, true);
  assert.equal('state' in head, false);
  assert.equal(JSON.stringify(head).includes(tokenA), false);
  const roomFile = join(folder, 'rooms', head.code + '.json');
  const rowText = readFileSync(roomFile, 'utf8');
  assert.equal(rowText.includes(tokenA), false);
  assert.deepEqual(JSON.parse(rowText)._head.info, head);

  /*
   * 观战链路：无席位也能进房、能跟上回合。
   * 此时棋盘是完整的——迷雾只约束参赛双方，不约束观众。
   */
  const watched = await post<RoomSnapshot>(room + '/snapshot', {});
  assert.equal(watched.state.fog, true, '仍然是迷雾局');
  assert.ok(watched.state.units.some((u) => u.owner === 'B'), '观众看到全知棋盘（对方棋子也在）');
  assert.equal(watched.state.units.some((u) => u.id === b.id), true);
  assert.equal(watched.state.log.some((e) => e.text === 'gm-only-log'), true, '观众能看到 gmOnly 日志');
  const watchedUpdate = await post<RoomSnapshot & { watchers: number }>(
    room + '/snapshot', { sinceRevision: 0, chatAfter: 0, presenceId: 'test-observer' },
  );
  assert.equal(watchedUpdate.watchers, 1, '观众会被算进在线人数');
  await post(room + '/chat', {});  // 观众能读聊天（发消息同样允许，身份记为「观众」）
  await post(room + '/presence', { clientId: 'test-observer' });
  // 观战身份不能提交行动：没有席位就过不了那道闸
  await post(room + '/action', { revision: 0, action: { type: 'END_TURN' } }, 403);
  await post('/db/warchess_chat/query', {}, 410);
  await post('/db/warchess_presence/update', {}, 410);
  await post(room + '/snapshot', { token: randomUUID() }, 403);
  await post('/db/warchess_rooms/query', {}, 410);
  await post('/db/warchess_rooms/update', {}, 410);
  await post('/rpc/warchess_room_get', {}, 410);

  const competingToken = randomUUID();
  const [first, second] = await Promise.all([
    post<Claim>(room + '/claim', { seat: 'B', token: tokenB }),
    post<Claim>(room + '/claim', { seat: 'B', token: competingToken }),
  ]);
  assert.deepEqual([first.result, second.result].sort(), ['ok', 'taken']);
  const seated = first.result === 'ok' ? first : second;
  if (seated === second) tokenB = competingToken;
  assert.equal(seated.snapshot?.state.units.some((unit) => unit.id === a.id), false);
  assert.deepEqual(seated.snapshot?.state.tiles[bridgeCell]?.bridge, {
    source: 'built', id: 'hidden-bridge', type: 'bridge', hp: 25, maxHp: 40, armor: 0,
  });
  assert.equal(seated.snapshot?.state.units.some((unit) => unit.id === 'hidden-bridge'), false);
  assert.equal(JSON.stringify(seated).includes(tokenA), false);
  assert.equal((await post<Claim>(room + '/claim', { seat: 'B', token: tokenB })).result, 'ok');

  const chat = await post<{ seat: string; body: string }>(room + '/chat', {
    token: tokenB, message: '你好', seat: 'A',
  });
  assert.equal(chat.seat, 'B');
  assert.equal(chat.body, '你好');
  assert.deepEqual(await post(room + '/chat', { token: tokenA, afterId: 0 }), [chat]);
  const quiet = await post<RoomUpdate>(room + '/snapshot', {
    token: tokenA, sinceRevision: 0, chatAfter: 0, presenceId: 'test-player',
  });
  assert.equal('state' in quiet, false);
  assert.equal('visibleByBoard' in quiet, false);
  assert.equal(quiet.seats.B, true, '同一棋局版本也会收到席位变化');
  assert.deepEqual(quiet.messages, [chat]);
  // 前面登过一次观众心跳，所以这里是 1——计数不区分执子玩家和观众。
  assert.equal(quiet.watchers, 1);
  const idle = await post<RoomUpdate>(room + '/snapshot', { token: tokenA, sinceRevision: 0, chatAfter: 1 });
  assert.deepEqual(idle.messages, []);
  const fullBytes = Buffer.byteLength(JSON.stringify(created.snapshot));
  const idleBytes = Buffer.byteLength(JSON.stringify(idle));
  assert.ok(idleBytes * 20 < fullBytes, '空闲同步的响应应小于完整棋局的 5%');
  console.log(`16×16 迷雾房间：完整棋局 ${fullBytes} B，空闲同步 ${idleBytes} B`);
  const { _head, ...legacyRoom } = JSON.parse(readFileSync(roomFile, 'utf8'));
  assert.ok(_head);
  writeFileSync(roomFile, JSON.stringify(legacyRoom));
  assert.deepEqual(await post(room + '/snapshot', { token: tokenA, sinceRevision: 0, chatAfter: 1 }), idle);
  let bodyReads = 0;
  const readFile = fs.readFileSync;
  fs.readFileSync = ((...args: Parameters<typeof readFileSync>) => {
    if (typeof args[0] === 'number') bodyReads += 1;
    return Reflect.apply(readFile, fs, args);
  }) as typeof readFileSync;
  try {
    const current = await post<RoomUpdate>(room + '/snapshot', { token: tokenA, sinceRevision: 0, chatAfter: 0 });
    assert.deepEqual(current.messages, [chat]);
    const { messages, watchers, ...expectedHead } = quiet;
    assert.deepEqual(await post(room + '/info', {}), expectedHead);
    assert.equal(bodyReads, 0, '旧房间的头部缓存命中时不用再读整局');
  } finally {
    fs.readFileSync = readFile;
  }

  await post(room + '/action', { revision: 0, action: { type: 'END_TURN' } }, 403);
  await post(room + '/action', { token: tokenB, revision: 0, action: { type: 'END_TURN' } }, 403);
  await post(room + '/action', {
    token: tokenA, revision: 0, action: { type: 'MOVE', unitId: b.id, x: b.x, y: b.y + 1 },
  }, 403);
  await post(room + '/action', {
    token: tokenA, revision: 0, action: { type: 'ATTACK', unitId: a.id, targetId: b.id },
  }, 422);
  await post(room + '/action', {
    token: tokenA, revision: 0, action: { type: 'ATTACK', unitId: a.id, targetId: 'hidden-bridge', x: b.x + 1, y: b.y },
  }, 422);
  const ended = await post<RoomSnapshot>(room + '/action', {
    token: tokenA, revision: 0, action: { type: 'END_TURN' },
  });
  assert.equal(ended.state.current, 'B');
  assert.equal(ended.revision, 1);
  assert.equal(JSON.parse(readFileSync(roomFile, 'utf8'))._head.info.revision, 1);
  // 观众跟着同一份提交走：无席位取盘也能看到新回合（全知视角）
  const watchAfter = await post<RoomSnapshot>(room + '/snapshot', { sinceRevision: 0 });
  assert.equal(watchAfter.revision, 1);
  assert.equal(watchAfter.state.current, 'B');
  const changed = await post<RoomUpdate>(room + '/snapshot', { token: tokenA, sinceRevision: 0, chatAfter: 1 });
  assert.ok('state' in changed);
  assert.equal(changed.state.current, 'B');
  assert.equal(changed.state.units.some((unit) => unit.id === b.id), false);
  assert.deepEqual(changed.messages, []);
  await post(room + '/action', { token: tokenB, revision: 0, action: { type: 'END_TURN' } }, 409);
  const surrendered = await post<RoomSnapshot>(room + '/action', {
    token: tokenB, revision: 1, action: { type: 'SURRENDER' },
  });
  assert.equal(surrendered.state.winner, 'A');
  const finished = await post<RoomSnapshot>(room + '/snapshot', {});
  assert.equal(finished.state.winner, 'A');
  assert.equal(JSON.stringify(finished).includes(tokenB), false);

  const townMatch = structuredClone(fixture);
  townMatch.config.expansionIds = [];
  townMatch.fog = true;
  const home = { ...city, id: 'c-home', x: 2, y: 12, size: 2, owner: 'A' as const };
  const front = { ...home, id: 'c-front', x: 7, y: 7, owner: 'B' as const, hp: 100, maxHp: 100, armor: 4 };
  const distant = { ...front, id: 'c-distant', x: 13, y: 1 };
  townMatch.cities = [home, front, distant];
  townMatch.units = [{ ...a, id: 'attacker', type: 'militia', x: 6, y: 7, moved: false, acted: false }];
  /*
   * 默认胜负现在看「敌对方有没有兵 + 城」。这局 fixture 里 B 原本没有兵，
   * 打一下城就会当场判 A 胜 → 这一击变成「分胜负的那一手」，`canUndo` 仍是可逆判断，
   * 但为免这条联机撤回用例被胜负规则误伤，给 B 补一个原地不动的兵（不影响视野/撤回断言）。
   */
  townMatch.units.push({ ...b, id: 'c-bystander', type: 'militia', x: 13, y: 3, moved: true, acted: true });
  townMatch.tiles = townMatch.tiles.map(() => ({ terrain: 'plain', cityId: null }));
  for (const place of townMatch.cities) {
    for (let dy = 0; dy < place.size; dy++) {
      for (let dx = 0; dx < place.size; dx++) {
        townMatch.tiles[(place.y + dy) * townMatch.w + place.x + dx] = { terrain: 'city', cityId: place.id };
      }
    }
  }
  const bridgeIndex = 8 * townMatch.w + 6;
  townMatch.tiles[bridgeIndex] = {
    terrain: 'water', cityId: null,
    bridge: { source: 'built', id: 'visible-bridge', type: 'bridge', hp: 1, maxHp: 40, armor: 0 },
  };
  // 同一队友和城墙都在攻击范围内。迷雾投影与重新入房必须保留关卡或席位表声明的同盟。
  const hasTarget = (snapshot: RoomSnapshot) => {
    const view = playerView(adoptRemoteState(snapshot.state), 'A', false, false, snapshot.visibleByBoard);
    return createUnitOrders().read(view, 'A').list('targets').some(u => u.id === 'attacker');
  };
  for (const byLevel of [true, false]) {
    const team = structuredClone(townMatch);
    Object.assign(team.units[1]!, { x: 6, y: 6 });
    const buddy = team.seats!.find(x => x.id === 'B')!;
    buddy.custom = { secret: 'private-seat-data' };
    if (byLevel) {
      team.config.level = {
        id: 'allies', name: '同盟', version: 1, seats: { count: 2, teams: [['A', 'B']] },
        map: { id: 'private-map', name: '同盟', w: team.w, h: team.h, source: 'user',
          rows: Array(team.h).fill('.'.repeat(team.w)), citiesA: [home], citiesB: [front, distant] },
      };
    } else {
      buddy.team = team.seats!.find(x => x.id === 'A')!.team;
    }
    const { snapshot } = await post<Opened>('/rooms', { hostKey: randomUUID(), mode: 'current', state: team, token: tokenA });
    assert.doesNotMatch(JSON.stringify(snapshot), /private-seat-data|private-map/);
    assert.ok(snapshot.state.units.some(u => u.id === team.units[1]!.id));
    assert.equal(hasTarget(snapshot), false);
    assert.equal(hasTarget(await post<RoomSnapshot>('/rooms/' + snapshot.code + '/snapshot', { token: tokenA })), false);
  }
  const townRoom = await post<Opened>('/rooms', { hostKey: randomUUID(), mode: 'current', state: townMatch, token: tokenA });
  assert.ok(hasTarget(structuredClone(townRoom.snapshot)), '真正的敌城可触发寻敌');
  const townRoute = '/rooms/' + townRoom.snapshot.code;
  const townFile = join(folder, 'rooms', townRoom.snapshot.code + '.json');
  const disk = JSON.parse(readFileSync(townFile, 'utf8'));
  assert.equal(disk.state.cities, undefined);
  assert.equal(disk.state.pieces.find((p: { id: string }) => p.id === front.id)?.kind, 'city');
  const legacyTown = { ...townMatch, cities: townMatch.cities.map(({ kind: _kind, ...rest }) => rest) };
  writeFileSync(townFile, JSON.stringify({ ...disk, state: legacyTown }));
  const resumed = await post<RoomSnapshot>(townRoute + '/snapshot', { token: tokenA });
  assert.deepEqual(resumed.state.cities, townRoom.snapshot.state.cities);
  const knownCity = townRoom.snapshot.state.cities.find((c) => c.id === front.id);
  const unseenCity = townRoom.snapshot.state.cities.find((c) => c.id === distant.id);
  assert.equal(knownCity?.hp, 100);
  assert.equal(unseenCity?.statsKnown, false);
  assert.equal(unseenCity?.ruined === true, false);
  await post(townRoute + '/action', {
    token: tokenA, revision: 0, action: { type: 'ATTACK', unitId: 'attacker', targetId: distant.id },
  }, 422);
  const siegeResult = await post<RoomSnapshot>(townRoute + '/action', {
    token: tokenA, revision: 0, action: { type: 'ATTACK', unitId: 'attacker', targetId: front.id, x: 7, y: 7 },
  });
  assert.ok((siegeResult.state.cities.find((c) => c.id === front.id)?.hp ?? 100) < 100);
  /*
   * 这局 fixture 里 B 只有三座城且被拆得只剩两座，按新胜负规则，
   * 一击打破「B 还有运营中的城」就可能当场判 A 胜；但这一击本身仍是可逆的
   * （没结束本回合、动作不是不可逆），`canUndo` 只看可逆性、不看有没有分胜负——
   * 所以这里仍应为 true，撤回一步照样回到打之前。
   */
  assert.equal(siegeResult.canUndo, true);
  // 2027-01-02：房间存的是撤回栈 `undoStack`（旧房间单份 `undo` 读成只有一层的栈）
  const savedTown = JSON.parse(readFileSync(townFile, 'utf8')) as { state: StoredGameState; undoStack?: StoredGameState[] };
  assert.ok((savedTown.state.pieces.find((piece) => piece.id === front.id)?.hp ?? 100) < 100);
  assert.equal(savedTown.undoStack?.length, 1, '撤回一份之前的局面压进了栈');
  assert.equal(savedTown.undoStack![0]!.pieces.find((piece) => piece.id === front.id)?.hp, 100);
  /* 连撤两步（2027-01-02）：同一回合里连走两步（两个不同的兵各走一步，不撤回），
   * 栈里就该有两份；然后连撤两次，各退一步，直到栈空。旧实现是"一次 undo 就把
   * 快照用光"：撤一步 canUndo 就变 false，这里专测新栈。 */
  const twinMatch = structuredClone(townMatch);
  twinMatch.units.push(
    { ...townMatch.units[0]!, id: 'twin1', x: 6, y: 13, acted: false, moved: false },
    { ...townMatch.units[0]!, id: 'twin2', x: 6, y: 14, acted: false, moved: false },
  );
  const twinRoom = await post<Opened>('/rooms', { hostKey: randomUUID(), mode: 'current', state: twinMatch, token: tokenA });
  const twinRoute = '/rooms/' + twinRoom.snapshot.code;
  const step1 = await post<RoomSnapshot>(twinRoute + '/action', {
    token: tokenA, revision: 0, action: { type: 'MOVE', unitId: 'twin1', x: 7, y: 13 },
  });
  const step2 = await post<RoomSnapshot>(twinRoute + '/action', {
    token: tokenA, revision: step1.revision, action: { type: 'MOVE', unitId: 'twin2', x: 7, y: 14 },
  });
  assert.equal(step2.canUndo, true);
  assert.equal(step2.canUndoCount, 2, '撤回栈里有两份（走第二步前、走第一步前）');
  const undo1 = await post<RoomSnapshot>(twinRoute + '/undo', { token: tokenA, revision: step2.revision });
  assert.equal(undo1.state.units.find((u) => u.id === 'twin2')?.x, 6, '先退第二步');
  assert.equal(undo1.state.units.find((u) => u.id === 'twin1')?.x, 7, '第一步还在');
  assert.equal(undo1.canUndo, true, '连撤第一步后栈里还剩一份');
  assert.equal(undo1.canUndoCount, 1);
  const undo2 = await post<RoomSnapshot>(twinRoute + '/undo', { token: tokenA, revision: undo1.revision });
  assert.equal(undo2.state.units.find((u) => u.id === 'twin1')?.x, 6, '再退一步回到原位');
  assert.equal(undo2.canUndo, false, '撤回栈空了，撤回键才变灰');
  assert.equal(undo2.canUndoCount, 0);

  const combatMatch = structuredClone(townMatch);
  const defender = { ...b, id: 'visible-defender', type: 'militia', x: 5, y: 7, hp: 1 };
  const hiddenReserve = { ...defender, id: 'unseen-reserve', x: 14, y: 2 };
  combatMatch.units.push(defender, hiddenReserve);
  const combatRoom = await post<Opened>('/rooms', { hostKey: randomUUID(), mode: 'current', state: combatMatch, token: tokenA });
  const combatRoute = '/rooms/' + combatRoom.snapshot.code;
  assert.equal(combatRoom.snapshot.state.units.some((unit) => unit.id === defender.id), true);
  assert.equal(combatRoom.snapshot.state.units.some((unit) => unit.id === hiddenReserve.id), false);
  await post<Claim>(combatRoute + '/claim', { seat: 'B', token: tokenB });
  const hit = await post<RoomSnapshot>(combatRoute + '/action', {
    token: tokenA, revision: combatRoom.snapshot.revision,
    action: { type: 'ATTACK', unitId: 'attacker', targetId: defender.id },
  });
  assert.deepEqual(hit.combatDefeats, { attacker: false, target: true });
  assert.equal(hit.state.units.some((unit) => unit.id === defender.id), false);
  assert.doesNotMatch(JSON.stringify(hit), /unseen-reserve|visible-defender/);
  const foeView = await post<RoomSnapshot>(combatRoute + '/snapshot', { token: tokenB });
  const watcherView = await post<RoomSnapshot>(combatRoute + '/snapshot', {});
  assert.equal(foeView.combatDefeats, undefined);
  assert.equal(watcherView.combatDefeats, undefined);

  const facilities = structuredClone(townMatch);
  const site = facilities.cities.find((candidate) => candidate.id === front.id)!;
  site.ruined = true;
  site.hp = 0;
  facilities.fog = false;
  facilities.players.A.gold = 900;
  facilities.units[0]!.x = site.x;
  facilities.units[0]!.y = site.y;
  const facilityRoom = await post<Opened>('/rooms', { hostKey: randomUUID(), mode: 'current', state: facilities, token: tokenA });
  const facilityRoute = '/rooms/' + facilityRoom.snapshot.code;
  await post<Claim>(facilityRoute + '/claim', { seat: 'B', token: tokenB });
  const rebuild = { type: 'REBUILD', unitId: 'attacker', cityId: site.id };
  await post(facilityRoute + '/action', { token: tokenB, revision: 0, action: rebuild }, 403);
  const repaired = await post<RoomSnapshot>(facilityRoute + '/action', { token: tokenA, revision: 0, action: rebuild });
  assert.equal(repaired.state.cities.find((candidate) => candidate.id === site.id)?.owner, 'A');
  assert.equal(repaired.state.players.A.gold, 650);
  assert.equal(repaired.canUndo, true);
  const unbuilt = await post<RoomSnapshot>(facilityRoute + '/undo', { token: tokenA, revision: repaired.revision });
  assert.equal(unbuilt.state.cities.find((candidate) => candidate.id === site.id)?.owner, null);
  assert.equal(unbuilt.state.players.A.gold, 900);

  const open = await post<Opened>('/rooms', { hostKey: randomUUID(), mode: 'standard', token: tokenA, fog: false });
  const watch = await post<RoomSnapshot>(`/rooms/${open.snapshot.code}/snapshot`, {});
  assert.equal(watch.state.fog, false);
  assert.ok(watch.state.units.some((unit) => unit.owner === 'B'));
  const openRoom = '/rooms/' + open.snapshot.code;
  const oldChat = Array.from({ length: 145 }, (_, i) => ({ id: i + 1, body: '下一步 🗺️ '.repeat(15) }));
  writeFileSync(join(folder, 'chat', open.snapshot.code + '.jsonl'), oldChat.map((row) => JSON.stringify(row)).join('\n') + '\n');
  assert.deepEqual(await post(openRoom + '/chat', { afterId: 63 }), oldChat.slice(63, 113));
  assert.deepEqual(await post(openRoom + '/chat', { afterId: 145 }), []);
  const appended = await post<{ id: number }>(openRoom + '/chat', { message: '继续' });
  assert.equal(appended.id, 146);
  assert.deepEqual(await post(openRoom + '/chat', { afterId: 145 }), [appended]);
  const observerUpdate = await post<RoomUpdate>(openRoom + '/snapshot', {
    sinceRevision: watch.revision, presenceId: 'test-observer',
  });
  assert.equal(observerUpdate.watchers, 1);
  assert.equal('state' in observerUpdate, false);
  assert.deepEqual(await post(openRoom + '/presence', { clientId: 'test-observer' }), { watchers: 1 });
  assert.deepEqual(await post(openRoom + '/presence', { token: tokenA, clientId: 'test-player' }), { watchers: 1 });
  const mover = watch.state.units.find((unit) => unit.owner === watch.state.current && reachableTiles(watch.state, unit).size > 0)!;
  const target = reachableTiles(watch.state, mover).keys().next().value!;
  const moved = await post<RoomSnapshot>(openRoom + '/action', {
    token: tokenA, revision: 0, action: {
      type: 'MOVE', unitId: mover.id, x: target % watch.state.w, y: Math.floor(target / watch.state.w),
    },
  });
  assert.equal(moved.state.units.find((unit) => unit.id === mover.id)?.x, target % watch.state.w);
  assert.equal(moved.canUndo, true);
  const undone = await post<RoomSnapshot>(openRoom + '/undo', { token: tokenA, revision: moved.revision });
  assert.deepEqual(undone.state.units.find((unit) => unit.id === mover.id), mover);
  assert.equal(undone.canUndo, false);

  // 连续操作的增量要和服务端按同一席位重算的完整投影相同，不能漏掉视野变化。
  {
    const large = createMatch({ ...DEFAULT_CONFIG, size: 32, aiOpponent: false, aiSeats: [] }, 77711);
    const { snapshot: base } = await post<Opened>('/rooms', { hostKey: randomUUID(), mode: 'current', token: tokenA, state: large, fog: true });
    const route = '/rooms/' + base.code;
    const actor = large.units.find((unit) => unit.owner === 'A' && reachableTiles(large, unit).size)!;
    const dest = reachableTiles(large, actor).keys().next().value!;
    const step = { type: 'MOVE', unitId: actor.id, x: dest % large.w, y: Math.floor(dest / large.w) };
    type Delta = { base: string; viewId: string; revision: number; changes: ViewChanges };
    const delta = await post<Delta>(route + '/action', { token: tokenA, revision: base.revision, action: step, base: base.viewId });
    assert.ok(delta.changes && delta.base === base.viewId && !('state' in delta));
    const local = restoreView(viewParts(base.state), delta.changes);
    const check = await post<RoomSnapshot>(route + '/snapshot', { token: tokenA });
    assert.deepEqual(local, check.state);
    assert.ok(JSON.stringify(delta).length < JSON.stringify(check).length, '走一步的增量应小于完整棋盘');
    const back = await post<Delta>(route + '/undo', { token: tokenA, revision: check.revision, base: check.viewId });
    assert.equal(back.base, check.viewId);
    assert.deepEqual(restoreView(viewParts(local), back.changes), (await post<RoomSnapshot>(route + '/snapshot', { token: tokenA })).state);
    const fallback = await post<RoomSnapshot>(route + '/action', { token: tokenA, revision: back.revision, action: step, base: base.viewId });
    assert.ok(fallback.state && !('changes' in fallback), '基线过期时自动回整盘，仍只结算一次');
    assert.equal(fallback.revision, back.revision + 1);

    // 缓存到期不能提前归档，旧协议和未知文件原样保留。
    const old = '2000-01-01T00:00:00.000Z';
    const roomFile = join(folder, 'rooms', base.code + '.json');
    const legacy = join(folder, 'rooms', 'OLD001.json');
    const malformed = join(folder, 'rooms', 'OLD002.json');
    const broken = join(folder, 'rooms', 'OLD003.json');
    const chat = join(folder, 'chat', 'OLD001.jsonl');
    const original = readFileSync(roomFile, 'utf8');
    assert.ok(original.includes(fallback.updatedAt));
    writeFileSync(roomFile, original.replaceAll(fallback.updatedAt, old));
    writeFileSync(legacy, JSON.stringify({ code: 'OLD001', updated_at: old, state: { turn: 1 } }));
    writeFileSync(malformed, JSON.stringify({ code: 'OLD002', updated_at: 'invalid' }));
    writeFileSync(broken, '{"state":');
    writeFileSync(chat, '{"id":1,"body":"旧记录"}\n');
    const files = [roomFile, legacy, malformed, broken, chat, join(folder, 'chat', open.snapshot.code + '.jsonl')];
    const before = files.map(file => readFileSync(file));
    const stale = join(folder, 'presence', 'OLD001-stale.json');
    const fresh = join(folder, 'presence', 'OLD001-fresh.json');
    const invalid = join(folder, 'presence', 'OLD001-invalid.json');
    writeFileSync(invalid, JSON.stringify({ seen_at: { toString: 'invalid' } }));
    writeFileSync(stale, JSON.stringify({ seen_at: old }));
    const now = Date.now;
    const later = now() + 2 * 24 * 3600 * 1000;
    writeFileSync(fresh, JSON.stringify({ seen_at_ms: later }));
    const ttl = process.env.WARCHESS_ROOM_TTL_DAYS;
    try {
      // 在同步的首轮清理中模拟两天后，不依赖真实等待或系统时钟精度。
      process.env.WARCHESS_ROOM_TTL_DAYS = '1';
      Date.now = () => later;
      clearInterval(startSweeper());
      process.env.WARCHESS_ROOM_TTL_DAYS = 'invalid';
      clearInterval(startSweeper());
    } finally {
      Date.now = now;
      if (ttl === undefined) delete process.env.WARCHESS_ROOM_TTL_DAYS;
      else process.env.WARCHESS_ROOM_TTL_DAYS = ttl;
    }
    assert.ok(!fs.existsSync(stale) && fs.existsSync(fresh), '只清除过期的在线心跳');
    assert.ok(fs.existsSync(invalid), '不能判定过期的记录不得误清或中断本轮清理');
    assert.deepEqual(files.map(file => readFileSync(file)), before);
    assert.deepEqual(await post(openRoom + '/chat', { afterId: 145 }), [appended]);
    const recovered = await post<RoomSnapshot>(route + '/undo', {
      token: tokenA, revision: fallback.revision, base: fallback.viewId,
    });
    assert.ok(recovered.state && !('changes' in recovered), '缓存过期后，原席位仍可撤回并收到完整视野');
    assert.deepEqual(recovered.state, base.state);
  }

  // **带雾房间走一步（新看见格子）之后也能撤回**——
  // 不能再用“视野有没有变化”来禁止撤回（曾用 hasNewSight，已删，别加回来）。
  // 找一个在雾里的兵，走一步让它进入之前黑的格子。
  const fogRoom = await post<Opened>('/rooms', { hostKey: randomUUID(), mode: 'standard', token: tokenA });
  const fogRoute = '/rooms/' + fogRoom.snapshot.code;
  await post(fogRoute + '/claim', { seat: 'B', token: tokenB });
  const fogNow = (await post<RoomSnapshot>(fogRoute + '/snapshot', { token: tokenA })).state;
  assert.equal(fogNow.fog, true, '标准联机局默认带雾');
  const fogMover = fogNow.units.find((unit) => unit.owner === 'A' && reachableTiles(fogNow, unit).size > 0)!;
  assert.ok(fogMover, 'A 应有一个能走的兵');
  const fogTarget = [...reachableTiles(fogNow, fogMover).keys()][0]!;
  const fogMove = await post<RoomSnapshot>(fogRoute + '/action', {
    token: tokenA, revision: fogRoom.snapshot.revision,
    action: { type: 'MOVE', unitId: fogMover.id, x: fogTarget % fogNow.w, y: Math.floor(fogTarget / fogNow.w) },
  });
  assert.equal(fogMove.canUndo, true, '带雾局走一步后仍应能撤回（不因视野变化变灰）');
  assert.equal(fogMove.canUndoCount, 1, '走一步后栈里只有一份');
  const passive = { token: tokenB, sinceRevision: fogRoom.snapshot.revision, turnOnly: true };
  await post(fogRoute + '/chat', { token: tokenA, message: '还在行动' });
  const waiting = await post<RoomUpdate>(fogRoute + '/snapshot', { ...passive, chatAfter: 0 });
  assert.ok(waiting.deferred && !('state' in waiting), '对方同回合移动，等待方不收完整局面');
  assert.equal(waiting.messages?.[0]?.body, '还在行动', '等候不影响聊天');
  for (const body of [
    { ...passive, token: tokenA }, { ...passive, turnOnly: false }, { ...passive, token: undefined },
  ]) {
    const full = await post<RoomUpdate>(fogRoute + '/snapshot', body);
    assert.ok('state' in full, '本席、主动同步和观战都能查看最新局面');
  }
  const fogUndo = await post<RoomSnapshot>(fogRoute + '/undo', { token: tokenA, revision: fogMove.revision });
  assert.deepEqual(fogUndo.state.units.find((unit) => unit.id === fogMover.id), fogMover, '撤回回到原位');

  const afterUndo = await post<RoomUpdate>(fogRoute + '/snapshot', passive);
  assert.ok(afterUndo.deferred && !('state' in afterUndo), '对方撤回仍不重绘');
  const fogEnd = await post<RoomSnapshot>(fogRoute + '/action', { token: tokenA, revision: fogUndo.revision, action: { type: 'END_TURN' } });
  assert.equal(fogEnd.canUndo, false, '结束回合 = 账结了，撤回栈清空');
  assert.equal(fogEnd.canUndoCount, 0);
  const handoff = await post<RoomUpdate>(fogRoute + '/snapshot', passive);
  assert.ok('state' in handoff && handoff.current === 'B', '交接时直接取最终局面');
  const botFixture = createMatch({
    ...DEFAULT_CONFIG, size: 12, aiOpponent: true, aiAlly: false, aiSeats: ['B'], aiLevel: 'basic',
    expansionIds: ['blackout', 'cultivation', 'dark-turmoil', 'era-arms'],
  }, 20260103);
  const bot = await post<Opened>('/rooms', { hostKey: randomUUID(), mode: 'current', state: botFixture, token: tokenA });
  const botRoom = '/rooms/' + bot.snapshot.code;
  await post(botRoom + '/claim', { seat: 'B', token: tokenB }, 400);
  const botCurrent = await post<RoomSnapshot>(botRoom + '/action', {
    token: tokenA, revision: 0, action: { type: 'END_TURN' },
  });
  const job = { token: tokenA, revision: botCurrent.revision, background: true };
  const startedJobs = await Promise.all([post(botRoom + '/auto', job), post(botRoom + '/auto', job)]);
  assert.deepEqual(startedJobs, [{ pending: true }, { pending: true }]);
  assert.ok((await post<RoomInfo>(botRoom + '/info', {})).thinking, '电脑计算时房间可以响应');
  await post(botRoom + '/chat', { token: tokenA, message: '电脑回合中' });
  const whilePlaying = await post<RoomUpdate>(botRoom + '/snapshot', {
    token: tokenA, sinceRevision: botCurrent.revision, chatAfter: 0,
  });
  assert.equal(whilePlaying.messages?.[0]?.body, '电脑回合中');
  assert.ok(whilePlaying.thinking && !('state' in whilePlaying));
  const botPlayed = await post<RoomSnapshot>(botRoom + '/auto', { token: tokenA, revision: botCurrent.revision });
  assert.equal(botPlayed.revision, botCurrent.revision + 1);
  assert.equal(botPlayed.state.current, 'A');
  const botEnd = await post<RoomUpdate>(botRoom + '/snapshot', {
    token: tokenA, sinceRevision: botCurrent.revision, turnOnly: true,
  });
  assert.ok('state' in botEnd && botEnd.revision === botPlayed.revision && !botEnd.thinking,
    '新旧客户端同时请求同一个电脑回合也只推进一次');

  const draftFixture = createMatch({
    ...DEFAULT_CONFIG, size: 12, draftMode: true, aiOpponent: false, aiAlly: false, aiSeats: [],
  }, 20260102);
  const draft = await post<Opened>('/rooms', { hostKey: randomUUID(), mode: 'current', state: draftFixture, token: tokenA });
  const bp = `/rooms/${draft.snapshot.code}`;
  await post(bp + '/action', { token: tokenA, revision: 0, action: { type: 'DRAFT_START' } }, 409);
  const peer = await post<Claim>(bp + '/claim', { seat: 'B', token: tokenB });
  assert.equal(peer.result, 'ok');
  await post(bp + '/action', { token: tokenB, revision: 0, action: { type: 'DRAFT_START' } }, 403);
  const started = await post<RoomSnapshot>(bp + '/action', {
    token: tokenA, revision: 0, action: { type: 'DRAFT_START' },
  });
  assert.equal(started.state.draft?.phase, 'ban');
  const banned = await post<RoomSnapshot>(bp + '/action', {
    token: started.state.draft?.banTurn === 'B' ? tokenB : tokenA,
    revision: started.revision,
    action: { type: 'DRAFT_BAN', unitId: started.state.draft?.pool[0] },
  });
  assert.equal(banned.revision, 2);
  assert.equal(banned.turn, 1);
  assert.ok('state' in await post<RoomUpdate>(bp + '/snapshot', {
    token: tokenB, sinceRevision: started.revision, turnOnly: true,
  }), '选卡不受等候合并影响');
  // 席位视图看不到雾后的飞行单位。落点以完整棋盘为准，不能把对方的兵发过来。
  const nest = createMatch({
    ...DEFAULT_CONFIG, size: 16, aiOpponent: false, aiAlly: false, aiSeats: [],
    expansionIds: ['blackout', 'fantasy-core', 'fantasy-beasts', 'fantasy-heroes'],
  }, 424202);
  nest.current = 'A';
  nest.fog = true;
  nest.cities = [];
  nest.tiles = nest.tiles.map(() => ({ terrain: 'plain', cityId: null }));
  nest.units = [
    { ...a, x: 0, y: 0, type: 'militia' },
    { ...b, x: 7, y: 8, type: 'militia' },
    { ...b, id: 'unseen-flyer', x: 8, y: 8, type: 'harpy' },
  ];
  nest.pendingEgg = { owner: 'A', type: 'phoenix', x: 8, y: 8, radius: 2, hpRatio: 0.5 };
  const hatchedRoom = await post<Opened>('/rooms', { hostKey: randomUUID(), mode: 'current', state: nest, token: tokenA });
  const { code, state: mine, revision } = hatchedRoom.snapshot;
  const nestRoute = '/rooms/' + code;
  const theirs = await post<Claim>(nestRoute + '/claim', { seat: 'B', token: tokenB });
  assert.ok(theirs.snapshot && !theirs.snapshot.state.pendingEgg);
  assert.ok(!mine.units.some(u => u.owner === 'B'));
  const cells = eggPlacement(mine)?.cells;
  assert.ok(cells);
  assert.deepEqual(cells, eggSpots(nest).map(p => p.y * nest.w + p.x));
  assert.ok(!cells.includes(8 * nest.w + 8) && cells.includes(8 * nest.w + 7));
  await post(nestRoute + '/action', { token: tokenA, revision, action: { type: 'PLACE_EGG', x: 8, y: 8 } }, 422);
  const reborn = await post<RoomSnapshot>(nestRoute + '/action', {
    token: tokenA, revision, action: { type: 'PLACE_EGG', x: 7, y: 8 },
  });
  assert.ok(!reborn.state.pendingEgg && reborn.state.units.some(u => u.reborn && u.x === 7 && u.y === 8));
  // 迷雾房间：本席看到的敌方单位字段要完整（修士的境界、修为、后天能力不能被裁成初始状态）。
  {
    const cultiv = createMatch({
      ...DEFAULT_CONFIG, size: 20, aiOpponent: false, aiAlly: false, aiSeats: [],
      expansionIds: ['tactics', 'cultivation'],
    }, 424203);
    cultiv.fog = true;
    cultiv.current = 'A';
    cultiv.cities = [];
    cultiv.tiles = cultiv.tiles.map(() => ({ terrain: 'plain', cityId: null }));
    const ownUnit = cultiv.units.find(u => u.owner === 'A')!;
    const foe = cultiv.units.find(u => u.owner === 'B')!;
    ownUnit.x = 1; ownUnit.y = 1;
    foe.x = 1; foe.y = 2; // 紧贴本席单位，必在视野内
    foe.custom = { ...(foe.custom ?? {}), rank: 6, exp: 500 };
    foe.extraAbilities = ['wan-xie-bu-qin'];
    cultiv.units = [ownUnit, foe];
    cultiv.memory.A.known = [];
    cultiv.memory.B.known = [];
    const room = await post<Opened>('/rooms', { hostKey: randomUUID(), mode: 'current', state: cultiv, token: tokenA });
    const seen = room.snapshot.state.units.find(u => u.id === foe.id)!;
    assert.equal(seen.custom?.rank, 6, '迷雾里视野内的敌方修士：境界随单位下发');
    assert.equal(seen.custom?.exp, 500, '迷雾里视野内的敌方修士：修为一并下发');
    assert.ok(seen.extraAbilities?.includes('wan-xie-bu-qin'), '迷雾里视野内的敌方修士：后天能力一并下发');
    // 雾外的敌方单位仍不下发（不得借这次修复放宽视野）。
    const hiddenFoe = { ...foe, id: 'hidden-foe', x: 18, y: 18 };
    const hiddenRoom = createMatch({
      ...DEFAULT_CONFIG, size: 20, aiOpponent: false, aiAlly: false, aiSeats: [],
      expansionIds: ['tactics', 'cultivation'],
    }, 424204);
    hiddenRoom.fog = true;
    hiddenRoom.current = 'A';
    hiddenRoom.cities = [];
    hiddenRoom.tiles = hiddenRoom.tiles.map(() => ({ terrain: 'plain', cityId: null }));
    const own2 = hiddenRoom.units.find(u => u.owner === 'A')!;
    own2.x = 1; own2.y = 1;
    hiddenRoom.units = [own2, hiddenFoe];
    hiddenRoom.memory.A.known = [];
    hiddenRoom.memory.B.known = [];
    const hiddenOpened = await post<Opened>('/rooms', { hostKey: randomUUID(), mode: 'current', state: hiddenRoom, token: tokenA });
    assert.ok(!hiddenOpened.snapshot.state.units.some(u => u.id === 'hidden-foe'), '雾外敌方单位仍不下发');
  }
  // 正式服从本地盘建房和再读房都须保留时代、机体与模块，不能触发历史退款。
  const mech = createMatch({
    ...DEFAULT_CONFIG, size: 14, startEra: 8, aiOpponent: false, aiAlly: false, aiSeats: [],
    expansionIds: ['pack-contemporary', 'armor-era7', 'armor-era8'],
  }, 201);
  const hawk = mech.units.find(u => u.owner === 'A')!;
  hawk.type = 'armor_hawk';
  setModulesOf(hawk, ['wingpack'], mech);
  const mechRoom = await post<Opened>('/rooms', { hostKey: randomUUID(), mode: 'current', state: mech, token: tokenA });
  const rejoined = await post<RoomSnapshot>('/rooms/' + mechRoom.snapshot.code + '/snapshot', { token: tokenA });
  for (const { state } of [mechRoom.snapshot, rejoined]) {
    assert.deepEqual(state.config.expansionIds, mech.config.expansionIds);
    assert.equal(state.cities.find(c => c.owner === 'A')?.era, 8);
    const restored = state.units.find(u => u.id === hawk.id);
    assert.equal(restored?.type, hawk.type);
    assert.deepEqual(modulesOf(restored!), ['wingpack']);
    assert.equal(state.players.A.gold, mech.players.A.gold);
  }
  // 归档仍占总名额，恢复和转移原席保留棋局。解散或到期清理才释放名额。
  {
    const hostKey = randomUUID(), token = randomUUID(), other = randomUUID();
    const request = { mode: 'standard', hostKey, token };
    const opened = await post<Opened>('/rooms', request);
    const route = '/rooms/' + opened.snapshot.code;
    const guest = await post<Claim>(route + '/claim', { seat: 'B', token: other });
    assert.ok(guest.snapshot);
    const { revision, updatedAt } = guest.snapshot;
    const owner = { hostKey, token, revision, updatedAt };
    await post('/rooms', { ...request, token: randomUUID() }, 409);
    const message = await post(route + '/chat', { token: other, message: '留着下次继续' });
    const before = await post<RoomSnapshot>(route + '/snapshot', { token: other });
    await post(route + '/archive', { ...owner, token: other }, 403);
    await post(route + '/archive', owner);
    await post(route + '/snapshot', { token: other }, 410);
    await post(route + '/chat', { message: '已归档' }, 410);
    const next = await post<Opened>('/rooms', { ...request, token: other });
    await post(route + '/restore', owner, 409);
    const second = '/rooms/' + next.snapshot.code;
    const proof = { token: other, revision: next.snapshot.revision, updatedAt: next.snapshot.updatedAt, confirmCode: next.snapshot.code };
    await post(second + '/disband', proof, 409);
    await post(second + '/chat', { token: other, message: '只在这一局' });
    await post(second + '/archive', proof);
    const summary = () => post<RoomSummary>('/rooms/mine', { hostKey, summary: true });
    const { total, limit } = await summary();
    for (let i = total; i < limit; i++) {
      const key = randomUUID();
      const { snapshot: s } = await post<Opened>('/rooms', { ...request, token: key });
      await post('/rooms/' + s.code + '/archive', { token: key, revision: s.revision, updatedAt: s.updatedAt });
    }
    assert.equal((await summary()).total, limit);
    await post('/rooms', { ...request, token: randomUUID(), known: [] }, 409);
    await post(second + '/disband', { ...proof, token }, 403);
    await post(second + '/disband', { ...proof, confirmCode: opened.snapshot.code }, 400);
    await post(second + '/disband', { ...proof, revision: proof.revision + 1 }, 409);
    await post(route + '/restore', { ...owner, token: other }, 403);
    await post(route + '/restore', owner);
    const after = await post<RoomSnapshot>(route + '/snapshot', { token: other });
    assert.ok(after.revision > before.revision);
    assert.deepEqual(after.state, before.state);
    assert.deepEqual(await post(route + '/chat', { afterId: 0 }), [message]);
    // 闲置归档从实际归档时计时。先前的闲置不能抵扣归档保护期。
    const { archiveIdleRooms, purgeExpiredArchives } = await import(new URL('../server/rooms.mjs', import.meta.url).href);
    const real = Date.now;
    try {
      Date.now = () => real() + 365 * 86400_000;
      archiveIdleRooms();
      archiveIdleRooms();
    } finally { Date.now = real; }
    await post(route + '/info', {}, 410);
    // 创建回包丢失、回房前已经自动归档，仍只能找回属于该凭证的原房。
    const recovered = await post<{ code: string; pending?: boolean; archived: boolean }[]>('/rooms/mine', { hostKey, pending: token });
    assert.deepEqual(recovered.map(r => r.code), [opened.snapshot.code]);
    assert.ok(recovered[0]?.pending && recovered[0].archived);
    await post(route + '/restore', { hostKey, token, revision: after.revision, updatedAt: after.updatedAt });
    const resumed = await post<RoomSnapshot>(route + '/snapshot', { token: other });
    assert.deepEqual(resumed.state, before.state);
    assert.equal((await summary()).total, limit);
    await post(second + '/disband', proof);
    assert.equal((await summary()).total, limit - 1);
    assert.ok(!fs.existsSync(join(folder, 'room-archive', next.snapshot.code + '.json')));
    assert.ok(!fs.existsSync(join(folder, 'chat', next.snapshot.code + '.jsonl')));
    await post(second + '/info', {}, 410);
    assert.deepEqual(await post(route + '/chat', { afterId: 0 }), [message]);

    const archived = { token, revision: resumed.revision, updatedAt: resumed.updatedAt };
    await post(route + '/archive', archived);
    const mine = async (key: string, proof: string) => {
      const result = await post<RoomSummary>('/rooms/mine', {
        hostKey: key, summary: true, known: [{ code: after.code, token: proof }],
      });
      return result.rooms.find(r => r.code === after.code);
    };
    const expiry = (await mine(hostKey, token))?.deadline;
    assert.ok(expiry && expiry.serverNow < expiry.warningAt && expiry.warningAt < expiry.expiresAt);
    const recovery = newRecoveryCode(after.code);
    await post(route + '/backup', { recovery, token: other }, 403);
    await post(route + '/backup', { recovery, token });
    const transfer = { hostKey: randomUUID(), token: randomUUID(), recovery };
    await post(route + '/recover', transfer);
    await post(route + '/recover', { ...transfer, token: randomUUID() }, 403);
    await post(route + '/disband', { ...archived, confirmCode: after.code }, 403);
    const newHost = await mine(transfer.hostKey, transfer.token);
    assert.ok(newHost?.archived && newHost.owner === opened.seat);
    assert.equal(newHost.deadline?.expiresAt, expiry.expiresAt);
    try {
      Date.now = () => expiry.expiresAt - 1;
      purgeExpiredArchives();
      assert.ok((await mine(transfer.hostKey, transfer.token))?.owner);
      Date.now = () => expiry.expiresAt;
      purgeExpiredArchives();
      assert.equal(await mine(transfer.hostKey, transfer.token), undefined);
      assert.ok(!fs.existsSync(join(folder, 'chat', after.code + '.jsonl')));
    } finally { Date.now = real; }
  }
  console.log('联机回归通过，覆盖席位凭证、迷雾、击杀反馈、观战、回合版本、认输、选卡、雾中孵化、聚变存盘建房、自建房名额、房主找回和归档到期。');
} finally {
  await new Promise<void>((resolve) => server.close(() => resolve()));
  if (previousFolder === undefined) delete process.env.WARCHESS_DATA;
  else process.env.WARCHESS_DATA = previousFolder;
  assert.equal(dirname(realpathSync(folder)), parent);
  rmSync(folder, { recursive: true });
}
