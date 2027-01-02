import { boardIdOf, boardIds, boardOf, EARTH, idxOn } from '../src/core/board.ts';
import { playerView } from '../src/core/fog.ts';
import { GATE } from '../src/core/gods/data.ts';
import { visibleRites } from '../src/core/gods/faith.ts';
import { visibleSouls } from '../src/core/gods/actions.ts';
import { cityTiles, eggSpots } from '../src/core/rules.ts';
import { normalizeController, seatsOf } from '../src/core/types.ts';

/** The room response is an allowlist, distinct from the full state used by the rules engine. */
export function roomView(full, seat, publicSeed, view) {
  /*
   * 无雾、已结束，或者**观众（无席位）**：下发完整棋盘。
   *
   * 观战给的是全知视角（2026-11-30 定的口径：目前没有反作弊需求）。
   * 迷雾仍然只约束参赛双方——各席位取盘还是走下面那套按视野裁剪的投影。
   */
  if (!full.fog || full.winner || !seat) {
    /* 无雾/已结束/观众：全量下发；但带席位的玩家仍看不到 `gmOnly` 日志（只给观战/上帝）。 */
    const out = { ...full, showAll: false, seeAllSeen: false };
    if (seat) out.log = (full.log ?? []).filter((entry) => !entry.gmOnly);
    return out;
  }
  view ??= playerView(full, seat, false, true);
  const source = view.state;
  const gate = full.config.expansionIds.includes(GATE);
  const visible = Object.fromEntries(boardIds(source).map((id) => [id, new Set(view.visibleByBoard[id] ?? [])]));
  const own = (record) => record?.[seat] === undefined ? undefined : { [seat]: record[seat] };
  const config = { ...source.config, fixedMap: undefined, examId: undefined, seeAll: false };
  if (config.level) {
    const { id, name, goals, seats } = config.level;
    // 老关卡以显式同盟为准。只传分组，不带各席城位、起始配置等关卡信息。
    config.level = { id, name, goals, seats: seats?.teams?.length
      ? { count: seats.count, teams: seats.teams } : undefined };
  }
  // 新对局还可以直接按席位组队。保留公开的席位关系，剥掉玩家标识和扩展私有数据。
  const seats = source.seats?.map(({ id, team, priority, first, state, controller }) => ({
    id, team, priority, first, state,
    controller: normalizeController(controller).kind === 'ai' ? { kind: 'ai' } : { kind: 'human', playerId: 'local' },
  }));
  const cities = [];
  for (const city of source.cities) {
    const board = boardOf(source, boardIdOf(city));
    const lit = cityTiles(city).some(({ x, y }) => visible[boardIdOf(city)]?.has(y * board.w + x));
    if (lit || city.owner === seat) {
      cities.push(city);
    } else if (!view.terrainHidden) {
      cities.push({ kind: 'city', id: city.id, x: city.x, y: city.y, board: city.board, size: city.size,
        owner: city.owner, era: city.era, ruined: city.ruined, hp: 0, maxHp: 1, armor: 0, statsKnown: false });
    } else {
      const known = view.rememberedCities.get(city.id);
      if (known) cities.push({ kind: 'city', id: city.id, x: city.x, y: city.y, board: city.board, size: city.size,
        owner: known.owner, era: known.era, ruined: known.ruined, hp: 0, maxHp: 1, armor: 0, statsKnown: false });
    }
  }
  const knownCities = new Set(cities.map((city) => city.id));
  function projectedTiles(id) {
    const board = boardOf(source, id);
    return board.tiles.map((tile, i) => {
      if (visible[id]?.has(i)) return tile;
      const remembered = view.rememberedByBoard[id]?.get(i);
      return {
        terrain: view.terrainHidden ? (remembered ?? 'void') : tile.terrain,
        ...(tile.bridge && (!view.terrainHidden || remembered !== undefined) ? { bridge: tile.bridge } : {}),
        cityId: tile.cityId && knownCities.has(tile.cityId) ? tile.cityId : null,
      };
    });
  }

  /*
   * 单位视图（2027-01-02）：**不在这里按字段白名单重抄敌方单位**。
   *
   * 以前这里手工列 28 个字段，漏了 `custom` / `extraAbilities`：
   * 迷雾联机里敌方修士的境界、修为、境界能力全是初始状态（用户报的 bug）。
   * `view.state` 已经是 `playerView` 按本席视野裁过的独立克隆：
   *   · 保留的单位（自己的全部 + 视野内的敌方）**字段原样**，含 `custom` / `extraAbilities` / 可见物品；
   *   · 视野外的敌人早已被 `playerView` 滤掉，隐形被 `isHiddenFrom` 滤掉；
   *   · `redactUnit`（如诸神遗忘灵魂）和 `redactItems`（丹药 `visible:'never'` 整件抹掉）也在里面跑过。
   * 所以这里直接用 `source.units`（= `view.state.units`），不再手工挑字段。
   */
  const units = source.units;
  const players = Object.fromEntries(Object.keys(source.players).map((id) => [
    id, id === seat ? source.players[id] : { id, name: source.players[id].name, gold: 0 },
  ]));
  const memory = Object.fromEntries(seatsOf(source).map((id) => [
    id, id === seat ? source.memory[id] : { known: [] },
  ]));
  const boards = source.boards && Object.fromEntries(Object.entries(source.boards).map(([id, board]) => [
    id, { ...board, tiles: projectedTiles(id) },
  ]));

  // 雾里无法从可见单位推断空中是否有位置。只给正在孵化的席位合法格，不附带阻挡者。
  const egg = source.pendingEgg?.owner === seat ? source.pendingEgg : undefined;
  const pendingEgg = egg && full.current === seat
    ? { ...egg, landingCells: eggSpots(full).map(p => idxOn(full, EARTH, p.x, p.y)) }
    : egg;
  return {
    version: source.version, bridgeFormat: source.bridgeFormat, seed: publicSeed, config, unitTypes: source.unitTypes,
    turn: source.turn, round: source.round, current: source.current, seats,
    w: source.w, h: source.h, tiles: projectedTiles(EARTH), boards,
    cities, units, players, memory, draft: source.draft,
    fog: true, winner: source.winner, out: source.out, nextUnitSeq: 0,
    log: source.log.filter((entry) => !entry.gmOnly && (entry.player === seat || entry.open)),
    heat: own(source.heat), unlocked: own(source.unlocked), researched: own(source.researched),
    orders: own(source.orders), orderSites: own(source.orderSites), orderDirectives: own(source.orderDirectives),
    orderReady: source.orderReady, planStart: source.planStart,
    marks: source.marks?.map(({ data: _data, custom: _custom, ...mark }) => mark),
    starmap: source.starmap,
    transit: source.transit?.map((trip) => trip.owner === seat ? trip : { ...trip, cargo: [] }),
    recon: source.recon?.filter((mark) => mark.owner === seat),
    // 只同步本席当前能看见的暗影。不从裁剪后的单位反推，也不泄露雾外的投影范围。
    overlays: full.overlays?.shadow
      ? { shadow: full.overlays.shadow.filter((i) => visible[EARTH]?.has(i)) } : undefined,
    revealed: source.revealed,
    pendingEgg,
    fallen: source.fallen?.filter((record) => record.owner === seat),
    ...(gate ? { custom: { ...visibleRites(full, seat), ...visibleSouls(full, seat) } } : {}),
  };
}
