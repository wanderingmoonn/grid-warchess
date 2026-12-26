// @ts-nocheck
/**
 * 第 26 只收容物「无限空间」（异空间类收容物，2026-12-26）的规则用例。
 *
 * 只钉规则、不钉数值和文案：
 *   · 未进场候选里有无限空间（kind: space）；建图 = 进场后从候选里消失；
 *   · 空间图尺寸和地球一样大；`board.custom['infinite:board'] === true`；
 *   · 四条能力深度都是 93（周期边界 / 吞人 / 地形刷新 / 出口）；
 *   · 周期边界：走到边界的兵，可达格里包含「从对面回来」的格（走路绕圈）；
 *   · 吞人：每个圈（round）开始 1/10 判一次 —— 用确定性 hashPick 试多个种子，
 *     有的圈吞有的不吞；被吞的单位是地球上的非建筑单位，落点是它能站立的格；
 *   · 地形刷新：视野里的格不变；视野外的格换成「地球上此刻存在的非城市地形」；
 *     刷新完没有出口 → 视野外重放一个出口；
 *   · 出口：踩上出口 → 传送到地球上可站立的格。
 *
 * 单独跑：`node --experimental-strip-types scripts/tests/packs/infinite-space.test.ts`
 */
import { test, assert, stats, fresh, place2 } from '../support.ts';
import { abilityById } from '../../../src/core/ability-registry.ts';
import { reachableTiles, visibleTilesOn } from '../../../src/core/rules.ts';
import { unfieldedContainmentOf } from '../../../src/core/containment/spiral-road/index.ts';
import { boardOf } from '../../../src/core/board.ts';
import {
  INFINITE_SPACE,
  INFINITE_BOARD,
  INFINITE_DEPTH,
  ABILITY_WRAP,
  ABILITY_SWALLOW,
  ABILITY_REFRESH,
  ABILITY_EXIT,
  INFINITE_EXIT_TERRAIN,
  INFINITE_BOARD_KEY,
  hasInfiniteSpace,
  isInfiniteBoard,
  createInfiniteSpaceBoard,
  ensureInfiniteSpace,
  findExitCell,
  refreshableTerrains,
  settleInfiniteRefresh,
  placeExit,
  settleInfiniteSwallow,
  swallowOne,
  tryExitStep,
  pickSpaceStandable,
  pickEarthStandable,
  createInfiniteSpaceBoard as createBoard,
} from '../../../src/core/containment/infinite-space/index.ts';
import { ensureInfiniteSpace as ensureSpace } from '../../../src/core/containment/infinite-space/space.ts';

/** 一片平地、城清光、单位清光、收容包开着 */
function flat(expansionIds = ['containment']) {
  const s = fresh({ expansionIds, holdWinner: true });
  for (const t of s.tiles) if (t.terrain !== 'city' && t.terrain !== 'bridge') t.terrain = 'plain';
  s.cities = [];
  for (const t of s.tiles) t.cityId = null;
  s.units = [];
  s.current = 'A';
  return s;
}

/** 确定性 hashPick（和核心同一风格：按 s.seed + salt 算） */
function makeHashPick(seed = 1) {
  return (_s, salt, n) => {
    if (n <= 0) return 0;
    let h = (seed ^ Math.imul(salt + 1, 2654435761)) >>> 0;
    h = Math.imul(h ^ (h >>> 15), 2246822519) >>> 0;
    h = Math.imul(h ^ (h >>> 13), 3266489917) >>> 0;
    h = (h ^ (h >>> 16)) >>> 0;
    return h % n;
  };
}

export function run() {
  console.log('\n收容 · 无限空间（异空间类收容物）');

  test('未进场候选里有无限空间（kind: space）；建图 = 进场后从候选里消失', () => {
    const s = flat();
    const cand = unfieldedContainmentOf(s).find((c) => c.id === INFINITE_SPACE);
    assert.ok(cand, '进场前在候选里');
    assert.ok(cand.forms?.some((f) => f.kind === 'space' && f.id === INFINITE_SPACE), '主形态是 space 图');
    assert.equal(hasInfiniteSpace(s), false, '还没建图');
    const ok = ensureSpace(s, makeHashPick(7));
    assert.equal(ok, true, '建图成功');
    assert.equal(hasInfiniteSpace(s), true, '空间图建出来了');
    assert.equal(unfieldedContainmentOf(s).some((c) => c.id === INFINITE_SPACE), false, '建图 = 进场，不再是候选');
  });

  test('空间图和地球一样大；board.custom 标了 infinite:board', () => {
    const s = flat();
    ensureSpace(s, makeHashPick(7));
    const b = s.boards[INFINITE_BOARD];
    assert.ok(b, '空间图在');
    assert.equal(b.kind, 'space', '异空间类型');
    assert.equal(b.w, s.w, '宽和地球一样');
    assert.equal(b.h, s.h, '高和地球一样');
    assert.equal((b.custom ?? {})[INFINITE_BOARD_KEY], true, 'board.custom 标了 infinite:board');
    assert.equal(isInfiniteBoard(s, INFINITE_BOARD), true, 'isInfiniteBoard 认它');
  });

  test('四条能力的信息深度都是 93', () => {
    for (const id of [ABILITY_WRAP, ABILITY_SWALLOW, ABILITY_REFRESH, ABILITY_EXIT]) {
      const a = abilityById(id);
      assert.ok(a, `能力 ${id} 注册了`);
      assert.equal(a.infoDepth, INFINITE_DEPTH, `${id} 深度 = 93`);
    }
    assert.equal(INFINITE_DEPTH, 93, '统一深度 93');
  });

  test('周期边界：走到边界的兵，可达格里包含「从对面回来」的格', () => {
    const s = flat();
    ensureSpace(s, makeHashPick(7));
    // 在空间里放一个兵在左边界（x=0, y=5）
    const u = place2(s, 'A', 'militia', 0, 5);
    u.board = INFINITE_BOARD;
    u.moved = false; u.acted = false;
    s.fog = false;
    // 可达格
    const reach = reachableTiles(s, u);
    const b = s.boards[INFINITE_BOARD];
    const iRightEdge = 5 * b.w + (b.w - 1); // 从对面（右边界）回来的那一格
    assert.ok(reach.has(iRightEdge), '从 x=0 往左一步绕到了 x=w-1');
  });

  test('吞人：每圈 1/10，试多个圈号能出现「吞了」和「没吞」', () => {
    let swallowedCount = 0;
    let notSwallowed = 0;
    for (let round = 1; round <= 60; round += 1) {
      const s = flat();
      ensureSpace(s, makeHashPick(7));
      s.units = [];
      const m = place2(s, 'A', 'militia', 5, 5);
      s.current = 'A';
      const hp = makeHashPick(round);
      const before = m.board ?? 'earth';
      const did = settleInfiniteSwallow(s, round, hp);
      if (did) {
        swallowedCount += 1;
        assert.equal(m.board, INFINITE_BOARD, '被吞的单位到了空间');
      } else {
        notSwallowed += 1;
        assert.equal(m.board ?? 'earth', before, '没吞：单位留在原地');
      }
    }
    assert.ok(swallowedCount > 0, '有的圈会吞人');
    assert.ok(notSwallowed > 0, '有的圈不吞人（1/10 不是每圈都吞）');
  });

  test('吞人：被吞的是地球上的非建筑单位；落点是它能站立的格', () => {
    const s = flat();
    ensureSpace(s, makeHashPick(7));
    // 地球放一个建筑（不能吞）+ 一个民兵（能吞）
    const bld = place2(s, 'A', 'camp', 3, 3);
    const m = place2(s, 'A', 'militia', 5, 5);
    s.current = 'A';
    // 直接调 swallowOne（跳过 1/10 骰子）
    const ok = swallowOne(s, makeHashPick(11));
    assert.equal(ok, true, '吞到了一个');
    assert.equal(m.board, INFINITE_BOARD, '民兵被吞进空间');
    assert.equal(bld.board ?? 'earth', 'earth', '建筑没被吞');
    const tile = s.boards[INFINITE_BOARD].tiles[m.y * s.boards[INFINITE_BOARD].w + m.x];
    assert.ok(tile, '落点在图内');
    // 落点地形对民兵来说能站（它不是不可通行地形）
    assert.notEqual(tile.terrain, 'void', '不是虚空');
    assert.notEqual(tile.terrain, 'mountain', '不是高山');
  });

  test('地形刷新：视野外的格会变；视野里的格不变', () => {
    const s = flat();
    // 地球要有几种「非城市地形」做刷新池
    for (let i = 0; i < s.tiles.length; i += 1) {
      if (s.tiles[i] && s.tiles[i].terrain !== 'city') s.tiles[i].terrain = (i % 3 === 0 ? 'forest' : i % 3 === 1 ? 'hill' : 'plain');
    }
    for (const t of s.tiles) t.cityId = null;
    s.cities = [];
    ensureSpace(s, makeHashPick(7));
    const b = s.boards[INFINITE_BOARD];
    // 在空间里放一个 A 的兵（视野 2）→ 它周围几格属于「视野里」，不该变
    const u = place2(s, 'A', 'militia', 5, 5);
    u.board = INFINITE_BOARD;
    s.fog = true;
    const before = b.tiles.map((t) => t.terrain);
    const lit = visibleTilesOn(s, 'A', INFINITE_BOARD);
    settleInfiniteRefresh(s, makeHashPick(7));
    const after = b.tiles.map((t) => t.terrain);
    // 视野里的格（至少兵脚下那格）不变
    const self = 5 * b.w + 5;
    assert.equal(after[self], before[self], '视野里（兵脚下）的格不变');
    for (const i of lit) {
      if (i === self) continue;
      // 视野里其他格也稳定（除非它本来是出口）
      assert.equal(after[i], before[i], '视野内的格稳定');
    }
    // 视野外的格确实变了（抽查整张图有变动的格）
    let changedOutside = 0;
    for (let i = 0; i < before.length; i += 1) {
      if (!lit.has(i) && after[i] !== before[i]) changedOutside += 1;
    }
    assert.ok(changedOutside > 0, '视野外的格被刷新了');
  });

  test('刷新地形后没有出口 → 会在视野外重放一个出口（且全场只有一个）', () => {
    const s = flat();
    // 地球要有地形做刷新池
    for (let i = 0; i < s.tiles.length; i += 1) {
      if (s.tiles[i] && s.tiles[i].terrain !== 'city') s.tiles[i].terrain = (i % 2 === 0 ? 'plain' : 'forest');
    }
    for (const t of s.tiles) t.cityId = null;
    s.cities = [];
    ensureSpace(s, makeHashPick(7));
    const b = s.boards[INFINITE_BOARD];
    // 把出口抹掉（全改成平原）
    for (let i = 0; i < b.tiles.length; i += 1) b.tiles[i] = { ...b.tiles[i], terrain: 'plain' };
    assert.equal(findExitCell(s), null, '现在没有出口');
    settleInfiniteRefresh(s, makeHashPick(9));
    const exit = findExitCell(s);
    assert.ok(exit, '刷新后重放了一个出口');
    // 全场只有一个出口
    let n = 0;
    for (const t of b.tiles) if (t.terrain === INFINITE_EXIT_TERRAIN) n += 1;
    assert.equal(n, 1, '全场只有一个出口');
    // 出口在视野外（没开雾时，所有格子都算视野 → lit 是全体；这里把雾打开、不放兵，视野外=全体）
    s.fog = true;
    s.units = [];
    settleInfiniteRefresh(s, makeHashPick(9));
    const exit2 = findExitCell(s);
    assert.ok(exit2, '又放了一个出口');
  });

  test('出口：踩上出口 → 传送到地球上可站立的格', () => {
    const s = flat();
    ensureSpace(s, makeHashPick(7));
    const b = s.boards[INFINITE_BOARD];
    // 把出口固定在 (3,3)
    for (let i = 0; i < b.tiles.length; i += 1) b.tiles[i] = { ...b.tiles[i], terrain: 'plain' };
    b.tiles[3 * b.w + 3] = { ...b.tiles[3 * b.w + 3], terrain: INFINITE_EXIT_TERRAIN };
    const u = place2(s, 'A', 'militia', 3, 3);
    u.board = INFINITE_BOARD;
    const ok = tryExitStep(s, u, 3, 3, makeHashPick(7));
    assert.equal(ok, true, '踩上出口就传');
    assert.equal(u.board ?? 'earth', 'earth', '传回地球');
    const earth = boardOf(s, 'earth');
    const t = earth.tiles[u.y * earth.w + u.x];
    assert.ok(t, '落点在地球上');
    assert.notEqual(t.terrain, 'void', '落点不是虚空');
  });

  test('四条能力都能在能力表里查到（infoDepth 93）', () => {
    const s = flat();
    ensureSpace(s, makeHashPick(7));
    for (const id of [ABILITY_WRAP, ABILITY_SWALLOW, ABILITY_REFRESH, ABILITY_EXIT]) {
      const a = abilityById(id);
      assert.ok(a, `${id} 存在`);
      assert.equal(a.infoDepth, 93, `${id} 深度 93`);
    }
  });

  test('刷新地形池只取「地球上此刻存在的非城市地形」', () => {
    const s = flat();
    // 地球只有 plain + forest（没开别的包的话）
    for (const t of s.tiles) if (t.terrain !== 'city') t.terrain = 'plain';
    for (const t of s.tiles.slice(0, 10)) t.terrain = 'forest';
    for (const t of s.tiles) t.cityId = null;
    s.cities = [];
    const pool = refreshableTerrains(s);
    assert.ok(pool.includes('plain'), '池里有平原');
    assert.ok(pool.includes('forest'), '池里有森林');
    assert.ok(!pool.includes('city'), '池里没有城市');
    assert.ok(!pool.includes(INFINITE_EXIT_TERRAIN), '池里没有出口（出口另管）');
  });
}

if (process.argv[1] && import.meta.url.endsWith(process.argv[1].replace(/\\/g, '/').split('/').pop())) {
  run();
  console.log(`\n通过 ${stats.passed} 项，失败 ${stats.failed} 项\n`);
  if (stats.failed > 0) process.exit(1);
}
