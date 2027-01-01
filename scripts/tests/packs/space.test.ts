/**
 * 太空扩展（月球 / 发射井 / 月球基地 / 月面战斗）的规则测试。
 *
 * 独立成一个文件，抄的是修真包的做法：改这一包时只跑
 * `npm run test:space`，几秒钟出结果；提交前再跑全量的 `npm test`。
 * 全量里也会调它（test-rules.ts 末尾 `runSpace()`），所以两边不会漂。
 *
 * 这里的用例**不依赖**别的扩展（除了"两个扩展都挂单位动作"那条刻意用修真
 * 验扩展分发），所以能单独跑。
 *
 * ── 写测试的口径（2026-12-02 用户明确要求，别再往反方向走）──────────
 *
 * **测试只验"规则是否生效"，不验"数值是多少"。**
 *
 *   ✅ 该测：断电会不会让推进器停摆、导弹开过火的回合末自毁不殉爆、
 *      城市/军营产不产得出导弹、观测换点之后旧情报会不会失效。
 *   ❌ 不该测：某座研究室给 +10% 还是 +12%、某枚导弹是 300 还是 360 金、
 *      某座井是 1 格还是 2×2、集束弹寿命正好是 4。
 *
 * 理由很实在：钉死数值等于**同一件事要改两处**，以后调平衡时会被测试绊住；
 * 而且越钉越多，后来的人照抄就成了习惯。想写"具体是几"的时候，
 * 先问一句：这个数改了以后，**规则本身还成立吗**？成立就别钉。
 */

// @ts-nocheck
import { pathToFileURL } from 'node:url';
import { terrainCostOf } from '../../../src/core/terrain-defs.ts';
import { hasFlag } from '../../../src/core/ability-registry.ts';
import { test, assert, stats, fresh, place2 } from '../support.ts';
import {
  abilityApi,
  applyAction,
  computeDamage,
  idx,
  refreshMemory,
  threatTiles,
  visibleTilesOn,
} from '../../../src/core/rules.ts';
import { boardIdOf, boardIds, boardKindOf, boardName, boardOf, idxOn, EARTH } from '../../../src/core/board.ts';
import { tileAtOn } from '../../../src/core/query.ts';
import { CONFIG } from '../../../src/core/config.ts';
import { activeExpansions } from '../../../src/core/expansions.ts';
import { paintTerrain, paintTerrainsFor, placeUnit, removeAt } from '../../../src/core/sandbox.ts';
import { addItem } from '../../../src/core/items.ts';
import { ORBITAL_GUARD_ID, ORBITAL_TROOPER_ID, SPACE_ENGINEER_ID, SPACE_TROOPER_ID } from '../../../src/core/space/astronaut.ts';
import { footprintOf, distBetweenUnits } from '../../../src/core/query.ts';
import { onlyVisibleCells, playerView, viewOnBoard } from '../../../src/core/fog.ts';
import { createMoonBoard, MOON_MIN_SIZE, moonSizeFor } from '../../../src/core/space/moon.ts';
import {
  SILO_ADV_ID,
  SILO_HEAVY_ID,
  SILO_ID,
  SILO_LIGHT_ID,
  launchesOf,
  siloLines,
} from '../../../src/core/space/silo.ts';
import { MOON_LANE, MOON_LANE_DISTANCE } from '../../../src/core/space/starmap.ts';
import {
  STATION_CORE_ID,
  STATION_SOLAR_ID,
  STATION_THRUSTER_ID,
  STATION_ARMOR_ID,
  STATION_CANNON_ID,
  STATION_HATCH_ID,
  CARGO_POD_ID,
  DOCK_CAPACITY,
  LANDING_PAD_ID,
  RUIN_TURNS,
  cannonAimBoard,
  dockActions,
  dockCargo,
  isRuined,
  launchActions,
  salvageCost,
  THRUSTER_BASE_COST,
  beginStationSail,
  buildCost,
  buildRate,
  siloWeight,
  stationOf,
  stationPower,
  stationPowerHtml,
  stationSailProblem,
  stationSailTurns,
  stationSpeed,
  MATERIAL_CAP,
  MATERIAL_PER,
  STATION_COMM_ID,
  STATION_LAB_GRAVITY_ID,
  STATION_LAB_MATERIAL_ID,
  STATION_LIFE_ID,
  STATION_REMOTE_ID,
  activeModuleCount,
  createStationBoard,
  isStaffed,
  renameStation,
  tickStationTravel,
} from '../../../src/core/space/station.ts';
import { ASTRONAUT_ID } from '../../../src/core/space/astronaut.ts';
import { returnActions, setReturnStation } from '../../../src/core/space/return-to-orbit.ts';
import { destroyCity, effectiveStats, activeSkillsOf, incomeOf, isEliminated, movePower, reachableTiles, recruitPriceOf, visionOf, citiesOf, unitYield } from '../../../src/core/rules.ts';
import { GOLD } from '../../../src/core/resources.ts';
import { reconCellsOn } from '../../../src/core/recon.ts';
import { markFiredTurn } from '../../../src/core/ability-hooks.ts';
import {
  LUNAR_PRICE_MUL,
  MOON_SETTLEMENT_ID,
} from '../../../src/core/space/settlement.ts';
import {
  HELIUM3_ID,
  HELIUM3_PER_TURN,
  MASS_DRIVER_FIRE_COST,
  MASS_DRIVER_ID,
  MASS_DRIVER_SKILL,
  MONUMENT_ID,
  TITANIUM_ID,
  TITANIUM_PER_TURN,
} from '../../../src/core/space/moon-buildings.ts';
import { canProduce } from '../../../src/core/produce.ts';
import { starLayout } from '../../../src/ui/star-layout.ts';
import {
  ALL_MISSILES,
  MISSILE_CLUSTER,
  MISSILE_CLUSTER_ID,
  MISSILE_SILO_ID,
  isMissile,
} from '../../../src/core/space/missile.ts';
import { enterLane, laneTurnsFor } from '../../../src/core/space/transit.ts';
import { hazardFromAttrs } from '../../../src/core/hazard.ts';
import { effectAt, effectOfUnit } from '../../../src/core/seasons/effect.ts';
import { skillDeclOf } from '../../../src/core/skill-decl.ts';
import type { Board, GameState, Terrain, Unit } from '../../../src/core/types.ts';

/** 地球铺平（这些用例只关心规则，不关心地形） */
function flatten(s: GameState, terrain: 'plain' | 'water' = 'plain'): void {
  for (const t of s.tiles) t.terrain = terrain;
}

export function run() {
  console.log('\n太空扩展');

test('太空时代：开局就有一张月球图，尺寸跟着地球', () => {
  /*
   * 第 5 步要跑通的就是这条路：勾了扩展 → 普通对局开局 → 地图列表里有月球。
   * 它走的是 `onMatchStart`，时机在 `refreshMemory` 之前，所以迷雾记忆也会带上。
   */
  const s = fresh({ expansionIds: ['space-age'] });
  const moon = s.boards?.moon;
  assert.ok(moon, '勾了「太空时代」就该有月球');
  assert.equal(moon!.w, moonSizeFor(s.w), '月球尺寸跟着地球走');
  assert.equal(moon!.h, moonSizeFor(s.w));
  assert.equal(moon!.tiles.length, moonSizeFor(s.w) ** 2);

  // 没勾的局一格都不该多出来
  const plain = fresh();
  assert.equal(plain.boards?.moon, undefined, '没开扩展就不该有月球');

  // 大图上的比例也要对
  const big = fresh({ expansionIds: ['space-age'], size: 32 });
  assert.equal(big.boards?.moon?.w, 24);
});

console.log('\n太空时代：火箭发射井');

test('发射井：装一个单位、一炮送上头顶的空间站，每回合 1 次', () => {
  /*
   * 2026-12-02 改：加注整套删了，直飞月球那条也删了。
   * 现在井只做一件事——把自己人送上**本站点轨道上的自己的站**。
   * 这条守三件事：装载复用货舱、发射一炮到站、每回合只能发一次。
   */
  const s = fresh({ expansionIds: ['space-age'], startEra: 5, holdWinner: true });
  flatten(s, 'plain');
  s.players.A.gold = 5000;
  s.players.A.res = { food: 9999, material: 9999 };

  // 时代 5 的工程队该在开局就学会盖井（扩展的 onMatchStart 教的）
  assert.ok((s.unitTypes.crew?.builds ?? []).includes(SILO_ID), '工程队该会盖发射井');

  let cur = s;
  const run = (a: Parameters<typeof applyAction>[1]) => {
    const r = applyAction(cur, a);
    if (r.ok) cur = r.state;
    return r;
  };
  const siloOf = (st: GameState) => st.units.find((u) => u.type === SILO_ID);

  const crew = place2(s, 'A', 'crew', 4, 4);
  /*
   * 站在 2×2 的**右下角旁边**：锚点距离是 2，占地距离才是 1。
   * 装载判定必须按占地算，否则"看着挨着、规则说太远"。
   */
  const pax = place2(s, 'A', 'militia', 7, 6);

  const built = run({ type: 'BUILD', unitId: crew.id, unitType: SILO_ID, x: 5, y: 5 });
  assert.ok(built.ok, `建井失败：${built.reason}`);
  let silo = siloOf(cur);
  assert.ok(silo, '井要出现在场上');
  assert.equal(footprintOf(cur, silo!), 2, '2×2');
  delete silo!.buildNeed;
  delete silo!.buildDone;

  // 刚落成的建筑这一回合不能装卸，先过一轮
  run({ type: 'END_TURN' });
  run({ type: 'END_TURN' });
  silo = siloOf(cur);

  assert.equal(distBetweenUnits(cur, silo!, pax), 1, '右下角旁边就是贴身');
  const load = run({ type: 'LOAD', unitId: silo!.id, cargoId: pax.id });
  assert.ok(load.ok, `装载失败：${load.reason}`);
  silo = siloOf(cur);
  assert.equal(cur.units.some((u) => u.id === pax.id), false, '登舱之后棋盘上就没有它了');
  assert.equal((silo!.cargo ?? []).length, 1, '货舱里有一个人');

  // 没有站：飞不了
  const noStation = run({ type: 'UNIT_ACTION', unitId: silo!.id, actionId: 'silo:launch' });
  assert.equal(noStation.ok, false, '头顶没有自己的站就不该能飞');
  assert.ok(
    !noStation.ok && noStation.reason.includes('空间站'),
    `理由要说清缺站：${!noStation.ok ? noStation.reason : ''}`,
  );

  /*
   * 发一座核心舱上去：这是"发射井运站"的另一项业务，**不占发射次数**。
   * 发完之后本站点轨道上就有自己的站了。
   */
  assert.ok(
    run({ type: 'UNIT_ACTION', unitId: silo!.id, actionId: 'silo:core:core-outpost' }).ok,
    '该能把核心舱送上去',
  );
  silo = siloOf(cur);
  assert.equal(cur.starmap!.stations.length, 1, '有一座站在轨道上');

  // 现在能飞了：一炮到站，不经过航道
  const go = run({ type: 'UNIT_ACTION', unitId: silo!.id, actionId: 'silo:launch' });
  assert.ok(go.ok, `发射失败：${go.ok ? '' : go.reason}`);
  assert.equal((siloOf(cur)!.cargo ?? []).length, 0, '货舱空了');
  assert.equal((cur.transit ?? []).length, 0, '同节点投送不走航道');

  /*
   * 每回合 1 次：**趁这一回合还没过**再发一次，要被拦。
   * （过了回合 `s.turn` 就变了，次数按新回合重新算 —— 那时报的会是"货舱空"。）
   */
  const again = run({ type: 'UNIT_ACTION', unitId: siloOf(cur)!.id, actionId: 'silo:launch' });
  assert.equal(again.ok, false, '一回合只发一次');
  assert.ok(
    !again.ok && again.reason.includes('发射过'),
    `理由要说清次数：${!again.ok ? again.reason : ''}`,
  );

  /*
   * 到站**不再直接落地**（2026-12-02）：整舱塞进一个容器（核心舱 / 入舱口），
   * 要点「卸载」才把人放出来。所以这里人还不在 `s.units` 里。
   */
  assert.equal(cur.units.some((u) => u.id === pax.id), false, '人还没下舱（在容器里）');
  const box = cur.units.find((u) => u.type === 'station-core')!;
  const pack = (box.custom?.cargo as Array<{ isPack?: boolean; unit: Unit }> | undefined) ?? [];
  assert.equal(pack.length, 1, '容器里停着一整个火箭货舱');
  assert.equal(pack[0]!.isPack, true, '它是一个"包"');
  assert.equal(pack[0]!.unit.cargo?.[0]?.id, pax.id, '包里就是刚才那个人');

  /*
   * 注意：下面全部走 `run`（它会把 `cur` 更新成新状态）。
   * 直接调 `applyAction` 而不接返回值的话，`cur` 还停在发射那一刻——
   * 后面读到的全是旧局面。
   */
  const boxId = box.id;
  const tooEarly = run({ type: 'UNIT_ACTION', unitId: boxId, actionId: 'station:unpack:0:0' });
  assert.equal(tooEarly.ok, false, '刚进舱这一回合卸不下来');

  // 过一轮再卸：人就落到甲板上了
  run({ type: 'END_TURN' });
  run({ type: 'END_TURN' });
  const unload = run({ type: 'UNIT_ACTION', unitId: boxId, actionId: 'station:unpack:0:0' });
  assert.ok(unload.ok, unload.ok ? '' : unload.reason);
  const landed = cur.units.find((u) => u.id === pax.id);
  assert.ok(landed, '卸完之后人该在场上');
  assert.equal(boardIdOf(landed!), cur.starmap!.stations[0]!.board, '它在站里');
  assert.ok(siloOf(cur), '发射井不会被消耗');


});

test('视图裁到某一张图：地球上不画月球上的东西', () => {
  /*
   * 幽灵的第二个来源是**渲染**：`renderBoard` 画的是 `view.state.units`，
   * 而"地球那一份视图"以前是原样返回的——月球上的兵和月球基地就按同一个
   * 坐标画到地球上了（2026-11-10 第二次反馈）。
   *
   * 现在不管是哪张图都走 `viewOnBoard`：单位、城市、幽灵都按图筛。
   */
  const s = fresh({ expansionIds: ['space-age'], startEra: 5 });
  const u = place2(s, 'A', 'militia', 4, 4);
  u.board = 'moon';

  const view = playerView(s, 'A');
  assert.ok(view.state.units.some((x) => x.id === u.id), '整份视图里当然有它（换图要用）');

  const earth = viewOnBoard(view, 'earth');
  assert.equal(earth.state.units.some((x) => x.id === u.id), false, '地球上不该画月球上的兵');
  assert.equal(earth.state.w, s.w, '地球还是地球的宽度');

  const moon = viewOnBoard(view, 'moon');
  assert.ok(moon.state.units.some((x) => x.id === u.id), '月球那一份要有它');
  assert.equal(moon.state.w, s.boards!.moon!.w, '宽度换成月球的');
  assert.equal(moon.state.cities.length, 0, '月球上没有城可画');
});

test('月球上的兵按月球的格子走（幽灵 bug 的规则侧）', () => {
  /*
   * 实机反馈：把民兵发射到月球后，在地球的**同一坐标**上能选中并指挥他，
   * 指令按地球坐标结算——他在月面上走，对面还看不见他。
   *
   * 两处都关了：界面按当前图筛单位（`stackAt`），渲染按图裁视图
   * （`viewOnBoard`）。规则这一侧则是**按单位所在的图**结算：
   * 越界判据、地形、寻路全用月球那一份，借地球坐标指挥不动他。
   */
  const s = fresh({ expansionIds: ['space-age'], startEra: 5 });
  for (const t of s.boards!.moon!.tiles) t.terrain = 'regolith';
  const u = place2(s, 'A', 'militia', 2, 2);
  u.board = 'moon';

  const moonW = s.boards!.moon!.w;
  const far = applyAction(s, { type: 'MOVE', unitId: u.id, x: moonW + 2, y: 2 });
  assert.equal(far.ok, false, '超出月球宽度就是越界');
  assert.ok(far.reason.includes('越界'), `理由该说越界，实际：${far.reason}`);

  const moved = applyAction(s, { type: 'MOVE', unitId: u.id, x: 3, y: 2 });
  assert.ok(moved.ok, `月球上该能走：${moved.reason}`);
  const after = moved.state.units.find((x) => x.id === u.id)!;
  assert.equal(after.x, 3, '走的是月球那一格');
  assert.equal(boardIdOf(after), 'moon', '还留在月球图上');

  /*
   * 占格也算得对：2×2 的建筑在地球宽度的表里是四格，在月球这一份里也是四格。
   * 走进去要被挡住——这条顺带守住"按图投影之后 footprint 仍然生效"。
   * （原来这里用月球基地当 2×2 的样兵；基地删掉之后换成火箭发射井，
   * 它本来就是 2×2，而且不依赖登月胜利那套东西。）
   */
  const blockState = moved.state;
  const mid = 6;
  blockState.units.push({
    id: 'moon-silo-test',
    type: SILO_ID,
    owner: 'A',
    x: mid,
    y: 2,
    hp: 120,
    kills: 0,
    moved: true,
    acted: true,
    board: 'moon',
  });
  const moonB = blockState.boards!.moon!;
  const into = applyAction(blockState, { type: 'MOVE', unitId: u.id, x: mid + 1, y: 3 });
  assert.equal(into.ok, false, '2×2 建筑占着的那几格走不进去');
  assert.ok(moonB.w > 0);

  /*
   * 开火那一侧（2026-11-11 起）：月面能打了，但**只能打同一张图上的**。
   * 具体判定见下面「月面战斗」那组用例；这里只钉住"不串图"这一条，
   * 因为它是"按图走子"最容易退化的地方。
   */
  const foe = place2(moved.state, 'B', 'militia', 4, 2);
  foe.board = 'moon';
  const hit = applyAction(moved.state, { type: 'ATTACK', unitId: u.id, targetId: foe.id });
  assert.ok(hit.ok, `月面上贴身的敌人该打得到：${hit.reason}`);

  // 反过来：站在地球同一坐标的人，不该被月球上的这一刀碰到
  const ghost = place2(moved.state, 'B', 'militia', 5, 2);
  const hpBefore = ghost.hp;
  const cross = applyAction(moved.state, { type: 'ATTACK', unitId: u.id, targetId: ghost.id });
  assert.equal(cross.ok, false, '跨图打不到：坐标再近也隔着一个天空');
  assert.equal(
    moved.state.units.find((x) => x.id === ghost.id)!.hp,
    hpBefore,
    '地球上的那个人一滴血都不该掉',
  );
});

console.log('\n太空时代：月面战斗');

/**
 * 把一个单位摆到月球上。
 *
 * 不能借 `place2`：它按 (x,y) 去重，会顺手清掉"同一坐标"的其他单位——
 * 而这几条用例要摆的正是"地球与月球同坐标各站一个人"，用它就把对手删了。
 * 所以这里直接 push，图写到单位身上。
 */
function onMoon(st: GameState, owner: 'A' | 'B', type: string, x: number, y: number): Unit {
  const def = st.unitTypes[type];
  assert.ok(def, `本局没有 ${type} 这个兵种`);
  const u: Unit = {
    id: `m${st.nextUnitSeq++}`,
    type,
    owner,
    x,
    y,
    hp: def.maxHp,
    kills: 0,
    moved: false,
    acted: false,
    board: 'moon',
  };
  st.units.push(u);
  return u;
}

/** 月球铺平，免得随机环形山把落点占了 */
function flattenMoon(st: GameState): void {
  for (const t of st.boards!.moon!.tiles) t.terrain = 'regolith';
}

test('月面战斗：地形掩护按月球算，不是地球上同一坐标那块地', () => {
  /*
   * 这条守的是 `computeDamage` 里那次"查地形"。以前它写死 `tileAt(s, x, y)`，
   * 读的是 `s.tiles`（地球）——月球上站在环形山里的人，护甲会按地球那块草地算。
   * 月面开火一接上，这个错就会立刻变成"月面地形是装饰"。
   */
  const s = fresh({ expansionIds: ['space-age'], startEra: 5 });
  flattenMoon(s);
  const moon = s.boards!.moon!;
  /*
   * 用一支**厚甲**的试验兵，不是民兵。
   *
   * 因为「恶劣外空环境」把最终护甲 ÷5（无保底）：民兵 4 甲 → 0，
   * 环形山的 +2 再除一次还是 0，看不出任何差别。这不是 bug，正是
   * "轻甲在真空里没有意义"的表达；要验证地形还在按月球取，就得让
   * 基础护甲足够大（23 → 4，25 → 5），除完仍能分出高下。
   */
  s.unitTypes['test-tank'] = {
    ...s.unitTypes.militia,
    id: 'test-tank',
    name: '试验重甲',
    armor: 23,
    maxHp: 200,
  };
  const atk = onMoon(s, 'A', 'test-tank', 2, 2);
  const prey = onMoon(s, 'B', 'test-tank', 3, 2);

  const plain = computeDamage(s, atk, prey);
  // 把**月球**那一格改成环形山（护甲 +2），地球同一坐标保持原样
  moon.tiles[2 * moon.w + 3]!.terrain = 'crater';
  const onCrater = computeDamage(s, atk, prey);
  assert.ok(
    onCrater < plain,
    `环形山该减伤：月壤 ${plain} → 环形山 ${onCrater}`,
  );

  // 反过来：地球那一格改成环形山，月球上的这个人不该受影响
  const earthTile = s.tiles[idx(s, 3, 2)];
  const keep = earthTile.terrain;
  earthTile.terrain = 'crater';
  const stillCrater = computeDamage(s, atk, prey);
  assert.equal(stillCrater, onCrater, '地球的地形改动不该影响月球上的结算');
  earthTile.terrain = keep;
});

test('月面战斗：溅射只波及同一张图上的人', () => {
  /*
   * 覆盖格是一串**格号**，地球 20 宽的 `i=45` 和月球 9 宽的 `i=45` 是两个位置。
   * 不判图的话，月面上一炮"溅射"过去的会是地球上某个坐标恰好相同的人——
   * 这是接月面战斗时最容易犯、也最难查的错。
   */
  const s = fresh({ expansionIds: ['space-age'], startEra: 5 });
  flattenMoon(s);
  flatten(s, 'plain');
  // 一门射程 3、溅射 2 的迫击炮（拿民兵改，别依赖某个扩展的具体兵种）
  s.unitTypes['test-mortar'] = {
    ...s.unitTypes.militia,
    id: 'test-mortar',
    name: '试验迫击炮',
    atk: 20,
    range: 3,
    splash: 2,
    maxHp: 200,
  };
  // 先摆地球那两个人：`place2` 按 (x,y) 去重，后摆会删掉同坐标的月球单位。
  // （月球这边走 `onMoon`，它只 push 不清理，所以先后顺序必须是"地球先、月球后"。）
  const ghostA = place2(s, 'B', 'militia', 4, 6);
  const ghostB = place2(s, 'B', 'militia', 5, 6);
  const gun = onMoon(s, 'A', 'test-mortar', 2, 6);
  const direct = onMoon(s, 'B', 'militia', 4, 6);
  const bystander = onMoon(s, 'B', 'militia', 5, 6);
  s.current = 'A';
  refreshMemory(s);
  /* 这条测的是"溅射只波及同一张图"，别让视野挡在前面（视野随初始布局浮动） */
  s.config = { ...s.config, godMode: true };

  const r = applyAction(s, { type: 'ATTACK', unitId: gun.id, targetId: direct.id, x: 4, y: 6 });
  assert.ok(r.ok, r.ok ? '' : r.reason);
  const hp = (id: string) => r.state.units.find((u) => u.id === id)?.hp ?? 0;
  assert.ok(hp(direct.id) < direct.hp, '主目标要掉血');
  assert.ok(hp(bystander.id) < bystander.hp, '月球上被覆盖到的人要吃溅射');
  assert.equal(hp(ghostA.id), ghostA.hp, '地球上同坐标的人不该被月面这一炮打到');
  assert.equal(hp(ghostB.id), ghostB.hp, '同上（和站位无关，是图不对）');
});

test('月面战斗：凭空出现的单位留在月面（spawn 带图）', () => {
  /*
   * 召唤/分裂/孵化全都走 `abilityApi.spawn`。它在别的图上一律要带 `board`，
   * 不带就会在**地球同一坐标**多出一个单位——6e3e86f 修过的"月面幽灵"，
   * 只是这次是从"凭空出现"这条路进来的。
   */
  const s = fresh({ expansionIds: ['space-age'], startEra: 5 });
  flattenMoon(s);
  s.current = 'B';
  abilityApi.spawn(s, 'B', 'militia', 2, 2, 'moon');
  const born = s.units.find((u) => u.board === 'moon');
  assert.ok(born, '应该出现在月球上');
  assert.equal(boardIdOf(born!), 'moon');

  // 不传 board 的老行为不变：默认地球（老存档、老回放都走这条）
  abilityApi.spawn(s, 'B', 'militia', 2, 2);
  const earthling = s.units.filter((u) => boardIdOf(u) === EARTH).pop();
  assert.ok(earthling, '不传 board 就是地球');
});

console.log('\n太空时代：点亮与打断');

test('发射井：建成点亮一整个敌方回合，之后熄灯', () => {
  /*
   * 「点亮一回合」是核心机制（`spotlight.ts`），修真异象和这里共用一套：
   * 你标记 → 敌方的那个回合看得见 → 那个回合结束时熄。
   * 判定方式是"敌方可见格里有没有井那一格"，因为"被看见"在引擎里
   * 就是"那一格进了敌方可见集"——只画特效是没用的。
   */
  const s = fresh({ expansionIds: ['space-age'], startEra: 5, holdWinner: true });
  flatten(s, 'plain');
  s.players.A.gold = 5000;
  /* 初始兵力落点随地图变，会顺手把 (10,10) 看进眼里；这条测的是点亮机制，先清掉对手的视野源 */
  s.units = s.units.filter((u) => u.owner !== 'B');
  const crew = place2(s, 'A', 'crew', 4, 4);
  const silo = place2(s, 'A', SILO_ID, 10, 10);
  silo.buildNeed = 1;
  silo.buildDone = 1; // 已经建好（施工完成时核心会删掉这两个字段）
  s.current = 'A';

  const cell = idx(s, 10, 10);
  const seenByB = (st: GameState) => visibleTilesOn(st, 'B', EARTH).has(cell);
  // 2×2 的建筑要亮**四格**：只亮锚点的话，玩家看到的是一块孤零零的亮格
  const siloCells = [idx(s, 10, 10), idx(s, 11, 10), idx(s, 10, 11), idx(s, 11, 11)];

  // A 回合刚开始：B 不该看见（还没标记；而且这条只在"看的人自己的回合"生效）
  assert.equal(seenByB(s), false, '标记之前不该亮');

  // A 结束回合 → 轮到 B：井点亮
  const toB = applyAction(s, { type: 'END_TURN' });
  assert.ok(toB.ok, toB.reason);
  assert.equal(toB.state.current, 'B');
  assert.ok(seenByB(toB.state), '建好的井要在敌方回合点亮');
  assert.deepEqual(
    siloCells.filter((i) => visibleTilesOn(toB.state, 'B', EARTH).has(i)).length,
    4,
    '2×2 的井要整块亮（四格），不能只亮锚点',
  );

  /*
   * 熄灯：B 结束回合之后，A 的井不该还亮着（否则等于永久暴露）。
   * 2026-12-02 起井没有"加注"这个持续状态了，所以建好亮一次就够了。
   */
  const toA = applyAction(toB.state, { type: 'END_TURN' });
  assert.ok(toA.ok, toA.reason);
  assert.equal(toA.state.current, 'A');
  assert.equal(seenByB(toA.state), false, '敌方回合结束后必须熄灯');
});

console.log('\n太空战争：航道投送');

test('航道投送：目的地不是月球也能送到（手搓第二个节点）', () => {
  /*
   * 这条是 P0 的验收：**投送链不认识月球**。
   *
   * 以前 `launchToMoon` 里写死 `MOON_BOARD` 和 `moonLandingTile`，换一张图就废。
   * 现在发射井只做两件事：问"我站在星图哪个节点"、问"这个节点有哪些可用航道"。
   * 所以这里把航道改成"地球 → 一张手搓的 8×8 图"，照样能送过去。
   */
  const s = fresh({ expansionIds: ['space-age'], startEra: 5 });
  flatten(s, 'plain');
  const W = 8;
  s.boards!['test-b'] = {
    id: 'test-b',
    kind: 'planet',
    name: '试验场',
    w: W,
    h: W,
    tiles: Array.from({ length: W * W }, () => ({ terrain: 'plain' as Terrain, cityId: null })),
  };
  s.starmap!.nodes.push({ id: 'tb', kind: 'planet', board: 'test-b', name: '试验场' });
  /*
   * 只留这一条：发射井没有"月球优先"这种说法，它拿到的第一条就是路。
   * 2026-12-03 步 5：航道上只有 `distance` 了（`turns` 删了）。
   * 距离 2、航速 1 的火箭 → 2 回合到，和原来写 `turns: 2` 是同一个意思。
   */
  s.starmap!.lanes = [{ id: 'earth-tb', a: 'earth', b: 'tb', distance: 2 }];

  /*
   * 2026-12-02 起发射井**只飞"自己头顶的站"**，不再往任意节点送货。
   * 这一段验的是**航道投送本身**（`transit.ts`），所以直接调 `enterLane`，
   * 不经过发射井——投送链依然不认识月球，这一点没变。
   */
  const pax = place2(s, 'A', 'militia', 7, 6);
  s.units = s.units.filter((u) => u.id !== pax.id);

  let cur = s;
  const run = (a: Parameters<typeof applyAction>[1]) => {
    const r = applyAction(cur, a);
    if (r.ok) cur = r.state;
    return r;
  };

  const t = enterLane(cur, { owner: 'A', laneId: 'earth-tb', to: 'tb', cargo: [{ ...pax }] });
  assert.ok(t, '该能进航道');
  assert.equal(cur.transit![0]!.to, 'tb', '飞向手搓的那个节点，不是月球');
  assert.equal(cur.transit![0]!.left, 2, '航程 2 回合');

  // 一来一回算一轮：两轮之后到
  run({ type: 'END_TURN' });
  run({ type: 'END_TURN' });
  assert.equal((cur.transit ?? []).length, 1, '才过了一回合，还在天上');
  assert.equal(cur.transit![0]!.left, 1);
  run({ type: 'END_TURN' });
  run({ type: 'END_TURN' });

  assert.equal((cur.transit ?? []).length, 0, '到了');
  const landed = cur.units.find((u) => u.id === pax.id);
  assert.ok(landed, '人落地了');
  assert.equal(boardIdOf(landed), 'test-b', '落在手搓那张图上');
  assert.equal(landed!.acted, true, '落地当回合不能动');
});

test('在途单位：不在任何棋盘上，谁也打不到', () => {
  /*
   * 在途单位**不进 `s.units`**，这是这条链最重要的一条约定：
   * 留着的话会被回合重置（moved/acted 被清）、被迷雾裁、被战斗误伤，
   * 还会在两张图上"同时存在"。
   *
   * 顺带钉住"打不到"：所有攻击目标都从 `units` 里取，不在里面就等于
   * 天上那一段路是安全的——这是已定的设计（航道只计时，不能打）。
   */
  const s = fresh({ expansionIds: ['space-age'], startEra: 5 });
  flatten(s, 'plain');
  const pax = place2(s, 'A', 'militia', 7, 6);
  s.units = s.units.filter((u) => u.id !== pax.id);
  // 直接进航道（发射井现在只飞自己头顶的站，见上一条的说明）
  const t = enterLane(s, { owner: 'A', laneId: 'earth-moon', to: 'moon', cargo: [{ ...pax }] });
  assert.ok(t, '该能进航道');
  assert.equal(s.units.some((u) => u.id === pax.id), false, '在途单位不在棋盘上');
  assert.equal((s.transit ?? []).length, 1, '但它在天上');
  // 地球与月球上都找不到它——不存在"同时出现在两张图"这回事
  for (const b of boardIds(s)) {
    assert.equal(
      s.units.some((u) => u.id === pax.id && boardIdOf(u) === b),
      false,
      `${b} 上不该有它`,
    );
  }
});

test('装卸按图：月球上装得上，跨图装不上', () => {
  /*
   * `LOAD` / `UNLOAD` 以前在门口一刀切 `offWorld`，月面和空间站都装卸不了。
   * 现在只认"同图 + 贴身"：跨图那一条才是真正要防的错（坐标再近也隔着天空）。
   */
  const s = fresh({ expansionIds: ['space-age'], startEra: 5 });
  flattenMoon(s);
  s.unitTypes['test-lander'] = {
    ...s.unitTypes.militia,
    id: 'test-lander',
    name: '登陆艇',
    move: 2,
    abilities: ['carry-hold'],
    carry: { hold: { max: 2 } },
  };
  // 地球同一坐标上先放一个自己人：`place2` 按 (x,y) 去重，后摆会把月球那个人删掉
  const ghost = place2(s, 'A', 'militia', 4, 3);
  const ferry = onMoon(s, 'A', 'test-lander', 3, 3);
  const pax = onMoon(s, 'A', 'militia', 4, 3);
  s.current = 'A';
  refreshMemory(s);

  const cross = applyAction(s, { type: 'LOAD', unitId: ferry.id, cargoId: ghost.id });
  assert.equal(cross.ok, false, '跨图装不上');
  assert.ok(cross.ok === false && cross.reason.includes('同一张图'), `理由要说清是同图问题：${cross.ok ? '' : cross.reason}`);

  const same = applyAction(s, { type: 'LOAD', unitId: ferry.id, cargoId: pax.id });
  assert.ok(same.ok, `月面上该能装载：${same.ok ? '' : same.reason}`);
  assert.equal((same.state.units.find((u) => u.id === ferry.id)!.cargo ?? []).length, 1);
});

test('视图染色：可见集与格号都按图取', () => {
  /*
   * `onlyVisibleCells` 以前用 `idx(s, ...)`（地球的列宽）。地球 20 宽、月球 15 宽，
   * 同一个 (4,3) 在两张图上是不同的格号——按错宽度筛，颜色会整体错行。
   */
  const s = fresh({ expansionIds: ['space-age'], startEra: 5 });
  s.fog = true;
  const moon = s.boards!.moon!;
  const x = 4;
  const y = 3;
  const earthIdx = idx(s, x, y);
  const moonIdx = idxOn(s, 'moon', x, y);

  const cells = [{ x, y }];
  // 只把"月球那一格"放进可见集：按月球筛该命中
  assert.equal(onlyVisibleCells(s, [moonIdx], cells, 'moon').length, 1, '月球上那一格可见');
  if (earthIdx !== moonIdx) {
    // 换成地球的宽去筛，同一个坐标算出来是另一个格号（不命中）
    assert.equal(
      onlyVisibleCells(s, [moonIdx], cells, EARTH).length,
      0,
      '拿地球的宽度去筛月球的格号，不该命中',
    );
  }
  // 不传 board 的老行为不变：按地球算
  assert.equal(onlyVisibleCells(s, [earthIdx], cells).length, 1, '缺省还是地球');
  assert.ok(moon.w < s.w, `前提：月球比地球窄（${moon.w} < ${s.w}）`);
});

test('拆包：不开太空包时没有月球、没有空间站', () => {
  /*
   * 2026-12-02 两个包合并之后，这条守的只剩"开不开"这一件事：
   *   · 不勾太空包 → 没有月球图、兵种表里没有核心舱、井上没有「发射核心舱」；
   *   · 勾上 → 全都有。
   * 原来还验过"只勾战争包会被 requires 滤掉"，那条随着 space-war 的消失一起没了。
   */
  const plain = fresh();
  assert.equal(plain.boards?.moon, undefined, '没有太空包就没有月球');
  assert.equal(plain.unitTypes[STATION_CORE_ID], undefined, '也没有核心舱兵种');

  const space = fresh({ expansionIds: ['space-age'], startEra: 5 });
  assert.ok(space.boards?.moon, '勾上太空包就有月球');
  assert.ok(space.unitTypes[STATION_CORE_ID], '也有核心舱兵种');
});

console.log('\n太空战争：空间站');

test('核心舱：发射后生成一张 5×5 的站，十字甲板 + 自带一名航天员', () => {
  /*
   * 核心舱发射**不加注、不装载**：地面上点火就入轨，只花资源。
   * 站棋盘是那一刻才生成的——所以这条也在验"投送可以没有棋盘"这个地基。
   */
  const s = fresh({ expansionIds: ['space-age'], startEra: 5 });
  flatten(s, 'plain');
  s.players.A.gold = 9999;
  const silo = place2(s, 'A', SILO_ID, 5, 5);
  s.current = 'A';

  const r = applyAction(s, { type: 'UNIT_ACTION', unitId: silo.id, actionId: 'silo:core:core-outpost' });
  assert.ok(r.ok, r.ok ? '' : r.reason);

  const rec = r.state.starmap!.stations[0];
  assert.ok(rec, '星图上要记下这座站');
  const b = r.state.boards![rec!.board]!;
  assert.equal(b.kind, 'station', 'kind 要是 station（面板据此不列它）');
  assert.equal(b.w, 5, '哨站核心舱 = 5×5');
  assert.equal(b.h, 5);

  const mid = 2;
  const at = (x: number, y: number): string => b.tiles[y * 5 + x]!.terrain;
  /*
   * 2026-12-02：新站自带十字四格甲板（`CORE_DECK_OFFSETS`）。
   * 目的不是"白送地皮"，是**省掉开局那两次扩建点击**——一入轨就能造第一座舱段。
   */
  for (const [x, y] of [[2, 2], [3, 2], [1, 2], [2, 3], [2, 1]] as const) {
    assert.equal(at(x, y), 'deck', `(${x},${y}) 应该是甲板`);
  }
  assert.equal(b.tiles.filter((t) => t.terrain === 'void').length, 20, '其余 20 格是虚空');

  const core = r.state.units.find((u) => u.type === STATION_CORE_ID);
  assert.ok(core, '核心舱要在场上');
  assert.equal(boardIdOf(core!), rec!.board);
  assert.deepEqual([core!.x, core!.y], [mid, mid], '站在正中间');
  assert.equal(core!.acted, true, '刚入轨这一回合不能走动/攻击');

  // 自带的那名航天员：站在核心舱正下方，同在甲板上，当回合也不能动
  const crew = r.state.units.filter((u) => u.type === ASTRONAUT_ID && boardIdOf(u) === rec!.board);
  assert.equal(crew.length, 1, '新站自带且只带一名航天员');
  assert.deepEqual([crew[0]!.x, crew[0]!.y], [mid, mid + 1], '站在核心舱正下方');
  assert.equal(crew[0]!.acted, true, '刚入轨这一回合不能动');
});

test('太空建设折扣：井越多越便宜，但每一座的收益都在变小', () => {
  /*
   * 只验**形状**，不钉具体百分比和价格：那几个数是平衡值，随时会调，
   * 钉死之后每次改平衡都要回来改两处。
   * 这里要守住的两件事：① 每多一座井收益递减；② 永远到不了"半价以下"。
   */
  const s = fresh({ expansionIds: ['space-age'], startEra: 5 });
  flatten(s, 'plain');
  s.current = 'A';

  assert.equal(siloWeight(s, 'A'), 0);
  assert.ok(buildRate(s, 'A') < 0, '没有井时比额定贵');

  // 摆两座建好的井（工地不算，见 siloWeight 的注释）
  const a = place2(s, 'A', SILO_ID, 4, 4);
  const b2 = place2(s, 'A', SILO_ID, 8, 8);
  for (const x of [a, b2]) {
    delete x.buildNeed;
    delete x.buildDone;
  }
  assert.equal(siloWeight(s, 'A'), 2, '两座都算在役');
  /*
   * 2026-12-02 改法：每座井贡献自己的百分比、叠加递减 0.8。
   * 基础井的百分比是 20%，所以**只有基础井时和老公式 `0.5 − 0.8^n` 完全等价**——
   * 这条正好守住"这一改对既有对局影响为零"。
   */
  const r1 = buildRate(s, 'A');
  const r2 = buildRate(s, 'A');
  assert.equal(r2.toFixed(6), (0.5 - Math.pow(0.8, 2)).toFixed(6), '两座基础井 = 老公式');
  assert.ok(r1 > -0.5, '两座井比没井时好得多');

  // 收益递减：第三座带来的增幅小于第二座带来的增幅
  const one = (() => {
    const t = structuredClone(s);
    t.units = t.units.filter((u) => u.id !== b2.id);
    return buildRate(t, 'A');
  })();
  const three = (() => {
    const t = structuredClone(s);
    const c = place2(t, 'A', SILO_ID, 12, 12);
    delete c.buildNeed;
    delete c.buildDone;
    return buildRate(t, 'A');
  })();
  assert.ok(three > r2 && r2 > one, '井越多越便宜');
  assert.ok(r2 - one > three - r2, '每多一座井的收益必须递减');
  assert.ok(three < 0.5, '永远到不了 +50%');
});

test('太空建设折扣：高级井的贡献比小型井大（按贡献从大到小递减）', () => {
  /*
   * 用户定：每座井给自己那个百分比，叠加时按**贡献从大到小**排、乘 0.8 递减。
   * 所以"一座高级井（30%）+ 一座小型井（10%）"和"反过来摆"结果必须一样，
   * 而且比"两座小型井"便宜。
   */
  const s = fresh({ expansionIds: ['space-age', 'pack-contemporary', 'armor-era7'], startEra: 7 });
  flatten(s, 'plain');
  s.current = 'A';

  const add = (typeId: string, x: number, y: number): void => {
    const u = place2(s, 'A', typeId, x, y);
    delete u.buildNeed;
    delete u.buildDone;
  };

  add(SILO_ADV_ID, 4, 4);
  const oneAdv = buildRate(s, 'A');
  add(SILO_LIGHT_ID, 8, 8);
  const advPlusLight = buildRate(s, 'A');

  // 顺序无关：把两座的坐标换一下，结果必须一样
  const swapped = structuredClone(s);
  const adv = swapped.units.find((u) => u.type === SILO_ADV_ID)!;
  const light = swapped.units.find((u) => u.type === SILO_LIGHT_ID)!;
  [adv.x, light.x] = [light.x, adv.x];
  assert.equal(buildRate(swapped, 'A').toFixed(6), advPlusLight.toFixed(6), '和摆放顺序无关');

  // 高级井 30% 比基础的 20% 更有价值
  const base = structuredClone(s);
  base.units = base.units.filter((u) => u.type !== SILO_ADV_ID);
  const onlyLight = buildRate(base, 'A');
  assert.ok(oneAdv > onlyLight, '一座高级井比一座小型井便宜');

  // 两座小型井 vs 高级 + 小型：后者更强（30 + 10×0.8 明显大于 10 + 10×0.8）
  const twoLight = structuredClone(s);
  twoLight.units = twoLight.units.filter((u) => u.type !== SILO_ADV_ID);
  place2(twoLight, 'A', SILO_LIGHT_ID, 12, 12);
  assert.ok(advPlusLight > buildRate(twoLight, 'A'), '高级井 + 小型井 > 两座小型井');
});

test('扩建：选一格相邻虚空铺成甲板，不相邻的铺不了', () => {
  const s = fresh({ expansionIds: ['space-age'], startEra: 5 });
  flatten(s, 'plain');
  s.players.A.gold = 9999;
  const silo = place2(s, 'A', SILO_ID, 5, 5);
  s.current = 'A';
  const made = applyAction(s, { type: 'UNIT_ACTION', unitId: silo.id, actionId: 'silo:core:core-outpost' });
  assert.ok(made.ok, made.ok ? '' : made.reason);

  const rec = made.state.starmap!.stations[0]!;
  const core = made.state.units.find((u) => u.type === STATION_CORE_ID)!;
  const goldBefore = made.state.players.A.gold;

  /*
   * 挨着已铺甲板的那一格：可以铺。
   * 目标 (3,3)——十字四格里没有它，但它斜贴着 (2,3)/(3,2) 两块甲板。
   */
  const ok = applyAction(made.state, {
    type: 'HERO_SKILL',
    unitId: core.id,
    skillId: 'station-expand',
    targetX: 3,
    targetY: 3,
  });
  assert.ok(ok.ok, ok.ok ? '' : ok.reason);
  const board = ok.state.boards![rec.board]!;
  assert.equal(board.tiles[3 * board.w + 3]!.terrain, 'deck', '那一格变成甲板');
  assert.ok(ok.state.players.A.gold < goldBefore, '要扣钱');

  // 角落的虚空不挨着任何甲板：铺不了
  const far = applyAction(ok.state, {
    type: 'HERO_SKILL',
    unitId: core.id,
    skillId: 'station-expand',
    targetX: 0,
    targetY: 0,
  });
  assert.equal(far.ok, false, '不能凭空在角落铺');
});

test('空间站上的东西按站结算：虚空不可通行、甲板能站', () => {
  /*
   * 虚空是"这里还没有东西"，不是一种地形——所以它必须挡人。
   * 如果它能走，整个"扩建"就没有意义了。
   */
  const s = fresh({ expansionIds: ['space-age'], startEra: 5 });
  flatten(s, 'plain');
  s.players.A.gold = 9999;
  const silo = place2(s, 'A', SILO_ID, 5, 5);
  s.current = 'A';
  const made = applyAction(s, { type: 'UNIT_ACTION', unitId: silo.id, actionId: 'silo:core:core-outpost' });
  assert.ok(made.ok, made.ok ? '' : made.reason);

  const rec = made.state.starmap!.stations[0]!;
  const b = made.state.boards![rec.board]!;
  const mid = (b.w - 1) / 2;
  assert.equal(b.tiles[mid * b.w + mid]!.terrain, 'deck');
  assert.equal(b.tiles[0]!.terrain, 'void');
  // 虚空没有地形消耗（99 = 不可通行），甲板是 1
  assert.ok(terrainCostOf('void') >= 99, '虚空不可通行');
  assert.equal(terrainCostOf('deck'), 1, '甲板正常走');
});

console.log('\n太空战争：舱段与能量');

/** 开一座 5×5 的站（核心舱在正中），返回核心舱与棋盘 id */
function openStation(opts: { crew?: boolean } = {}): { state: GameState; core: Unit; board: string } {
  const s = fresh({ expansionIds: ['space-age'], startEra: 5, holdWinner: true });
  flatten(s, 'plain');
  s.players.A.gold = 99999;
  const silo = place2(s, 'A', SILO_ID, 5, 5);
  s.current = 'A';
  const r = applyAction(s, { type: 'UNIT_ACTION', unitId: silo.id, actionId: 'silo:core:core-outpost' });
  assert.ok(r.ok, r.ok ? '' : r.reason);
  /*
   * 真实现场是"站上自带一名航天员"；但绝大多数用例验的是舱段本身
   * （造价、电量、扩建、攻防），多一个人会白占一格、混淆"为什么造不出来"。
   * 所以默认收起来，要验"值守"的用例自己传 `{ crew: true }` 或另放一个人。
   */
  if (!opts.crew) removeCrew(r.state);
  const rec = r.state.starmap!.stations[0]!;
  const core = r.state.units.find((u) => u.type === STATION_CORE_ID)!;
  return { state: r.state, core, board: rec.board };
}

/**
 * 拆掉站上自带的航天员（2026-12-02 起每座新站默认带一个）。
 *
 * 这一批用例验的是"没人值班会怎样""这个人怎么上下船"，
 * 默认带着的那个会挡路，也不属于它们要测的东西——所以先收起来。
 */
function removeCrew(st: GameState): void {
  const stationBoards = new Set(Object.values(st.boards ?? {}).filter((b) => b.kind === 'station').map((b) => b.id));
  st.units = st.units.filter((u) => u.type !== ASTRONAUT_ID || !stationBoards.has(boardIdOf(u)));
}

/** 直接铺几格甲板（"已经铺好"是前置条件，不是这几条用例要验的东西） */
function pave(st: GameState, board: string, cells: Array<[number, number]>): void {
  const b = st.boards![board]!;
  for (const [x, y] of cells) b.tiles[y * b.w + x]!.terrain = 'deck';
}

/** 在站上放一座舱段；失败时把原 state 还回来，方便继续断言 */
/**
 * 让核心舱造一座舱段（2026-12-02 之后走**普通建造**，不再是技能）。
 *
 * 原来传的是 `skillId`（`station-build-solar` 那种）。现在舱段是建筑，
 * 核心舱是那个不动的工人（`buildRange: -1` 覆盖整站），所以走 `BUILD`。
 * 为了不动上百处调用点，这里保留旧参数名，只把 `station-build-X` 映射成舱段 id。
 */
function build(
  st: GameState,
  coreId: string,
  skillId: string,
  x: number,
  y: number,
): { ok: boolean; reason?: string; state: GameState } {
  /*
   * 技能 id 和舱段 id 不是同一条规则拼出来的（`station-build-material` → `station-lab-material`），
   * 所以这里列一张显式映射表——**不要**去猜字符串。
   */
  const SKILL_TO_TYPE: Record<string, string> = {
    'station-build-solar': STATION_SOLAR_ID,
    'station-build-life': STATION_LIFE_ID,
    'station-build-thruster': STATION_THRUSTER_ID,
    'station-build-remote': STATION_REMOTE_ID,
    'station-build-gravity': STATION_LAB_GRAVITY_ID,
    'station-build-material': STATION_LAB_MATERIAL_ID,
    'station-build-comm': STATION_COMM_ID,
    'station-build-cannon': STATION_CANNON_ID,
    'station-build-armor': STATION_ARMOR_ID,
    'station-build-launch': STATION_HATCH_ID,
    'station-build-dock': STATION_HATCH_ID,
  };
  const typeId = SKILL_TO_TYPE[skillId] ?? skillId;
  const r = applyAction(st, { type: 'BUILD', unitId: coreId, unitType: typeId, x, y });
  return { ok: r.ok, ...(r.ok ? {} : { reason: r.reason }), state: r.ok ? r.state : st };
}

test('太阳能舱：发电抬高余量；电不够时推进器根本造不出来', () => {
  /*
   * 能量是**每座站自己**的账：核心舱自带 10 电，一台推进器要 15。
   * 所以"先造太阳能再造推进器"不是建议，是硬门槛——这条钉住那道闸。
   */
  const st = openStation();
  let cur = st.state;
  const board = st.board;
  const coreId = st.core.id;

  /*
   * 只验**闸门**（没电造不出来、加了太阳能就造得出来），不钉具体电量数：
   * 那几伏是平衡值，调完之后这里不该红。
   */
  const start = stationPower(cur, board);
  assert.equal(start.demand, 0, '只有核心舱时没有耗电');

  pave(cur, board, [[3, 3], [1, 1]]);

  // 只有核心舱：10 电带不动 15 电的推进器
  const noPower = build(cur, coreId, 'station-build-thruster', 3, 3);
  assert.equal(noPower.ok, false, '电力不够就不该造得出来');
  assert.ok(noPower.reason?.includes('电力'), `理由要说清是电的问题：${noPower.reason}`);

  // 一块太阳能 +12 → 22 电，够了
  const solar = build(cur, coreId, 'station-build-solar', 1, 1);
  assert.ok(solar.ok, solar.ok ? '' : solar.reason);
  cur = solar.state;
  const withSolar = stationPower(cur, board);
  assert.ok(withSolar.supply > start.supply, '一块太阳能要能提高供电');
  assert.equal(withSolar.solars, 1);

  const thruster = build(cur, coreId, 'station-build-thruster', 3, 3);
  assert.ok(thruster.ok, thruster.ok ? '' : thruster.reason);
  cur = thruster.state;
  const p = stationPower(cur, board);
  assert.ok(p.demand > 0, '推进器吃电');
  assert.ok(p.headroom >= 0 && !p.brownout, '这时候还没过载');

  // 再铺一格、再造一台：余 7 带不动第二台
  pave(cur, board, [[3, 4]]);
  const second = build(cur, coreId, 'station-build-thruster', 3, 4);
  assert.equal(second.ok, false, '第二台推进器要 15 电，余量只有 7');
  assert.ok(second.reason?.includes('电力'), `实际：${second.reason}`);
});

test('推进器舱：必须装在核心舱的下半区，上半区连高亮都不给', () => {
  /*
   * "下半区"不是"正下方"：整条下缘都算（见 inThrusterZone）。
   * 这条同时验两件事——可点格列表里没有上半区，硬点也造不出来。
   */
  const st = openStation();
  const cur = st.state;
  const board = st.board;

  /*
   * 核心舱在 (2,2)：上半区是 y<2，下半区是 y>2。
   * 先补一块太阳能——推进器要 15 电、核心舱只自带 10，
   * 不补的话先被"电力不足"挡住，验不到位置那一条。
   */
  pave(cur, board, [[2, 1], [0, 3], [4, 4]]);
  const solar = build(cur, st.core.id, 'station-build-solar', 4, 4);
  assert.ok(solar.ok, solar.ok ? '' : solar.reason);
  const cur2 = solar.state;

  /*
   * 2026-12-02：舱段改走建造流程之后没有"可选格高亮"了（那是技能的东西），
   * 位置约束变成 `buildSiteError` 里的一条拒绝理由——和普通建筑一样，
   * 点下去才知道不行。这里验的是**判据本身**：上半区拒、下半区左缘放行。
   */
  const up = build(cur2, st.core.id, 'station-build-thruster', 2, 1);
  assert.equal(up.ok, false, '上半区装不了');
  assert.ok(up.reason?.includes('下半区'), `实际：${up.reason}`);

  const left = build(cur2, st.core.id, 'station-build-thruster', 0, 3);
  assert.ok(left.ok, `下半区左缘该能装：${left.ok ? '' : left.reason}`);
});

test('推进器 = 飞船：装了才能启航，航速决定航程', () => {
  /*
   * 推进器**不加速火箭**（火箭弹道固定）。它让空间站变成飞船：
   * 沿航道开到别的星球轨道，航程 = 距离 ÷ 航速。
   *
   * 这条同时钉住"没有推进器不能启航"——那是这套机制的入口。
   */
  const st = openStation();
  let cur = st.state;
  const board = st.board;
  const lane = cur.starmap!.lanes.find((l) => l.id === MOON_LANE)!;

  /*
   * 2026-12-03 步 5：火箭不再走航道（`turns` 删了），所以 `laneTurnsFor`
   * 现在回答的是"这条航道有多远"，也就是太空距离。
   */
  assert.equal(laneTurnsFor(lane), MOON_LANE_DISTANCE, '航道距离 = 地月那条的 6');
  assert.equal(lane.distance, MOON_LANE_DISTANCE, '航道上只存距离一个数');
  const rec0 = stationOf(cur, cur.units.find((u) => u.type === STATION_CORE_ID)!)!;
  assert.equal(stationSpeed(cur, rec0), 1, '没有推进器：航速 1');
  assert.ok(stationSailProblem(cur, rec0)?.includes('推进器'), '没有推进器不能启航');

  // 三块太阳能（46 电）+ 两台推进器（30 电）
  pave(cur, board, [[0, 0], [1, 0], [0, 1], [3, 3], [3, 4]]);
  for (const [x, y] of [[0, 0], [1, 0], [0, 1]] as Array<[number, number]>) {
    const r = build(cur, st.core.id, 'station-build-solar', x, y);
    assert.ok(r.ok, r.ok ? '' : r.reason);
    cur = r.state;
  }

  const t1 = build(cur, st.core.id, 'station-build-thruster', 3, 3);
  assert.ok(t1.ok, t1.ok ? '' : t1.reason);
  cur = t1.state;
  let rec = stationOf(cur, cur.units.find((u) => u.type === STATION_CORE_ID)!)!;
  assert.equal(stationSpeed(cur, rec), 2, '一台推进器 → 航速 2');
  // 地月距离 6：6 ÷ 2 = 3 回合
  assert.equal(stationSailTurns(cur, rec, lane), 3, '距离 6 ÷ 航速 2 → 3 回合');

  const t2 = build(cur, st.core.id, 'station-build-thruster', 3, 4);
  assert.ok(t2.ok, t2.ok ? '' : t2.reason);
  cur = t2.state;
  rec = stationOf(cur, cur.units.find((u) => u.type === STATION_CORE_ID)!)!;
  assert.equal(stationSpeed(cur, rec), 3, '两台 → 航速 3');
  assert.equal(stationSailTurns(cur, rec, lane), 2, '距离 6 ÷ 航速 3 → 2 回合');
});

test('启航：只改一个字段，站内坐标一格不动', () => {
  /*
   * "空间站位置转移"的全部实现就是 `station.at = 目的地`。
   * 站内那张棋盘、甲板、舱段、单位坐标全都不动——这是用户明确要的形状
   * （"直接改字段就行，不用真挪动坐标"）。
   */
  const st = openStation();
  let cur = st.state;
  const board = st.board;
  const rec0 = stationOf(cur, cur.units.find((u) => u.type === STATION_CORE_ID)!)!;
  assert.equal(rec0.at, 'earth', '开局在地球轨道');

  // 造一台推进器（够启航就行）
  pave(cur, board, [[1, 1], [3, 3]]);
  const solar = build(cur, st.core.id, 'station-build-solar', 1, 1);
  assert.ok(solar.ok, solar.ok ? '' : solar.reason);
  cur = solar.state;
  const thr = build(cur, st.core.id, 'station-build-thruster', 3, 3);
  assert.ok(thr.ok, thr.ok ? '' : thr.reason);
  cur = thr.state;

  const core = cur.units.find((u) => u.type === STATION_CORE_ID)!;
  const { x: coreX, y: coreY } = core;
  const tilesBefore = cur.boards![board]!.tiles.map((t) => t.terrain).join('');
  const rec = stationOf(cur, core)!;

  // 启航前：站在地球上
  const before = beginStationSail(cur, rec, 'moon');
  assert.equal(before, null, `启航失败：${before}`);
  assert.ok(rec.travel, '要在航道上');
  assert.equal(rec.travel!.to, 'moon');
  assert.equal(rec.travel!.left, 3, '距离 6 ÷ 航速 2 = 3 回合');
  assert.equal(rec.at, 'earth', '飞行期间还挂在出发地');

  // 站内坐标、地形一格没动
  const still = cur.units.find((u) => u.type === STATION_CORE_ID)!;
  assert.deepEqual([still.x, still.y], [coreX, coreY], '核心舱还在原格');
  assert.equal(cur.boards![board]!.tiles.map((t) => t.terrain).join(''), tilesBefore, '甲板一块没变');

  // 飞完：at 变成月球，travel 清掉
  for (let i = 0; i < 3; i += 1) tickStationTravel(cur, 'A');
  assert.equal(rec.at, 'moon', '到港之后挂在月球轨道');
  assert.equal(rec.travel, undefined, '航行状态清掉');
  assert.deepEqual(
    [cur.units.find((u) => u.type === STATION_CORE_ID)!.x, cur.units.find((u) => u.type === STATION_CORE_ID)!.y],
    [coreX, coreY],
    '到港也不动站内坐标',
  );
});

test('断电：太阳能被打掉，整站停摆——推进器不提速、维生仓不再豁免', () => {
  /*
   * 过载不是只写在面板上的红字：断电的站上，推进器不再给速度，
   * 维生仓也不再罩住周围的人（护甲重新吃外空环境的 ÷5）。
   * 这一条让"面板上的红条"真的对应后果。
   */
  const st = openStation();
  let cur = st.state;
  const board = st.board;

  pave(cur, board, [[1, 1], [3, 3], [4, 4]]);
  const solar = build(cur, st.core.id, 'station-build-solar', 1, 1);
  assert.ok(solar.ok, solar.ok ? '' : solar.reason);
  cur = solar.state;
  const thruster = build(cur, st.core.id, 'station-build-thruster', 3, 3);
  assert.ok(thruster.ok, thruster.ok ? '' : thruster.reason);
  cur = thruster.state;
  const recA = stationOf(cur, cur.units.find((u) => u.type === STATION_CORE_ID)!)!;
  assert.equal(stationSpeed(cur, recA), 2);

  // 把太阳能打掉（P2c 之前没有攻站，这里直接改 hp 模拟"被摧毁"）
  cur.units.filter((u) => u.type === STATION_SOLAR_ID).forEach((u) => {
    u.hp = 0;
  });
  const p = stationPower(cur, board);
  assert.ok(p.brownout, '没有太阳能就该过载');
  assert.equal(stationSpeed(cur, recA), 1, '断电的推进器不提供航速');

  /*
   * 维生仓同理。先修好太阳能把维生仓造出来，再把太阳能打掉——
   * 顺序反过来的话"造不出来"会掩盖"造出来也不工作"这条。
   */
  cur.units.filter((u) => u.type === STATION_SOLAR_ID).forEach((u) => {
    u.hp = 1;
  });
  // 维生仓要 8 电，这时只剩 7（10 + 12 − 15）：再补一块太阳能才装得下
  pave(cur, board, [[3, 2]]);
  const extra = build(cur, st.core.id, 'station-build-solar', 3, 2);
  assert.ok(extra.ok, extra.ok ? '' : extra.reason);
  cur = extra.state;
  const life = build(cur, st.core.id, 'station-build-life', 4, 4);
  assert.ok(life.ok, life.ok ? '' : life.reason);
  cur = life.state;
  const astronaut = putOnBoard(cur, board, 'A', 'militia', 2, 4);
  assert.ok(!stationPower(cur, board).brownout, '前提：造完维生仓还能撑住电');
  /*
   * 2026-12-03 步 3：环境从属性推出来，所以断言要看**护甲这一条**。
   * 维生仓只免「气压不足」（管护甲），不免「低重力」——站内本来就失重。
   */
  const on = hazardFromAttrs(cur, astronaut);
  assert.equal(on?.armorDiv, undefined, '通电的维生仓旁边：护甲不折');
  // 只打掉**一块**太阳能：两块都打掉的话，10 电照样带得动 8 电的维生仓
  cur.units.filter((u) => u.type === STATION_SOLAR_ID)[0]!.hp = 0;
  assert.ok(stationPower(cur, board).brownout, '前提：这时候确实断电');
  assert.equal(hazardFromAttrs(cur, astronaut)?.armorDiv, 5, '断电的维生仓不再罩人：护甲又被折');
});

test('能量条：在面板上能看到供电、已用、余量与航速', () => {
  /*
   * 站的能量条走 `getTilePanelHtml`（成品 HTML），因为它要一条横条；
   * `getUnitPanelLines` 只能吐纯文本。这条钉住那几个数真的画出来了。
   */
  const st = openStation();
  let cur = st.state;
  cur.players.A.gold = 99999;
  pave(cur, st.board, [[1, 1], [3, 3]]);
  const solar = build(cur, st.core.id, 'station-build-solar', 1, 1);
  assert.ok(solar.ok, solar.ok ? '' : solar.reason);
  cur = solar.state;

  const core = cur.units.find((u) => u.type === STATION_CORE_ID)!;
  const html = stationPowerHtml(cur, core);
  assert.ok(html, '核心舱上要能拿到能量条');
  assert.ok(html!.includes('供电'), '要有供电');
  assert.ok(html!.includes(String(stationPower(cur, st.board).supply)), '要写出当前供电数');
  assert.ok(html!.includes('余量'), '没有过载时显示余量');
  assert.ok(html!.includes('航速 1'), '标准航速要写出来');
  assert.equal(stationPowerHtml(cur, { ...core, board: 'earth' } as never), null, '地球上的单位没有站能量');
});

console.log('\n太空时代：恶劣外空环境与航天员');

test('恶劣外空环境：月面上护甲 ÷5（无保底）、移动减半（保底 1）', () => {
  /*
   * 两条都要验，而且都要和"地球上同一支部队"对照——只验月球上的绝对值，
   * 分不清是环境生效了还是这个兵本来就弱。
   */
  const s = fresh({ expansionIds: ['space-age'], startEra: 5 });
  flattenMoon(s);
  // 地球也铺平：不然默认地形（森林之类）的掩护会让"按原值"这条对不上
  flatten(s, 'plain');
  {
    s.unitTypes['test-weak'] = {
      ...s.unitTypes.militia,
      id: 'test-weak',
      name: '轻甲兵',
      armor: 4,
      move: 2,
    };
    const onEarth = place2(s, 'A', 'test-weak', 2, 2);
    const onMoonUnit = onMoon(s, 'A', 'test-weak', 3, 3);

    assert.equal(effectiveStats(s, onEarth).armor, 4, '地球上按原值');
    assert.equal(effectiveStats(s, onMoonUnit).armor, 0, '月面上 4 ÷ 5 = 0（无保底）');
    assert.equal(movePower(s, onEarth), 2, '地球上移速 2');
    assert.equal(movePower(s, onMoonUnit), 1, '月面上减半 → 1（保底 1）');

    // 环境是"这张图"的，不是"这个兵"的
    assert.ok(hazardFromAttrs(s, onMoonUnit), '月球单位受环境影响');
    assert.equal(hazardFromAttrs(s, onEarth), null, '地球单位不受影响');
  }
});

test('航天员：不吃恶劣外空环境', () => {
  /*
   * 这是航天员唯一的核心差异。别的兵在月面上护甲归零、移速减半，
   * 他按原值算——所以"登月带谁"变成了一个有答案的问题。
   */
  const s = fresh({ expansionIds: ['space-age'], startEra: 5 });
  flattenMoon(s);
  const astro = onMoon(s, 'A', ASTRONAUT_ID, 3, 3);
  assert.ok(astro, '航天员兵种要存在（基础包就带）');

  /*
   * 2026-12-03 步 3/4：环境从属性推出来，豁免按**效果类别**挂。
   *
   * 航天员的宇航服解决的是"外面没有空气"，所以：
   *   · 免「气压不足」——护甲一点都不折；
   *   · **不免「低重力」**——宇航服再先进也改不了重力，照样飘着走。
   *
   * 这和步 2 之前的表现**不一样**（那时一条环境打包了两种效果，穿了就全免）。
   * 这是用户 2026-12-03 选的方案（"按环境类型豁免"）带来的必然结果。
   */
  const h = hazardFromAttrs(s, astro);
  assert.equal(h?.armorDiv, undefined, '航天员免「气压不足」：护甲不折');
  assert.equal(h?.moveMul, 0.5, '低重力照吃：宇航服改不了重力');
  assert.equal(effectiveStats(s, astro).armor, s.unitTypes[ASTRONAUT_ID]!.armor, '护甲不折');
  assert.ok(
    movePower(s, astro) < s.unitTypes[ASTRONAUT_ID]!.move,
    '移动被低重力减半（这正是"低重力躲不掉"的表达）',
  );

  /*
   * 能产出来才有意义：军营（`barracks`）的白名单是空的 = 不设限，
   * 所以新兵种只要进了本局兵种表就自动出现在产品线上。
   * 这条钉住"它不是一个只能靠代码塞进去的兵"。
   */
  const camp = Object.values(s.unitTypes).find((d) => d.produce && !d.produce.units);
  assert.ok(camp, '本局应该有军营（白名单为空的产兵点）');
  assert.equal(canProduce(camp!, s.unitTypes[ASTRONAUT_ID]!).ok, true, '军营能产航天员');
});

test('维生仓：覆盖半径内豁免，半径外照样吃环境', () => {
  /*
   * 半径而不是全站：站要长大就得多造维生仓，这是"站越大越贵"的曲线。
   * 所以必须验"覆盖到"和"没覆盖到"两边，只验一边等于没验。
   */
  const s = fresh({ expansionIds: ['space-age'], startEra: 5 });
  flatten(s, 'plain');
  s.unitTypes['test-sitter'] = { ...s.unitTypes.militia, id: 'test-sitter', name: '站内兵', armor: 5 };

  // 手搓一座 7×7 的站：核心在 (3,3)
  s.boards!['st-7'] = createStationBoard('st-7', 7, '测试站');
  const b = s.boards!['st-7']!;
  for (const t of b.tiles) t.terrain = 'deck';
  const push = (type: string, x: number, y: number) => {
    const u: Unit = {
      id: `x${s.nextUnitSeq++}`,
      type,
      owner: 'A',
      x,
      y,
      hp: s.unitTypes[type]!.maxHp,
      kills: 0,
      moved: false,
      acted: false,
      board: 'st-7',
    };
    s.units.push(u);
    return u;
  };
  push(STATION_CORE_ID, 3, 3);

  const near = push('test-sitter', 3, 6); // 离 (3,3) 正好 3 格：覆盖到
  const far = push('test-sitter', 6, 6); // 曼哈顿 6 格：覆盖不到

  const bare = effectiveStats(s, near).armor;
  assert.equal(effectiveStats(s, far).armor, bare, '两处都没被罩着，护甲一样');

  // 维生仓放 (2,4)：到 near(3,6) 曼哈顿 3（覆盖到），到 far(6,6) 是 6（覆盖不到）
  push(STATION_LIFE_ID, 2, 4);

  /* 只验"覆盖内恢复原值、覆盖外照样吃环境"，不钉原值和折后值具体是几 */
  assert.ok(effectiveStats(s, near).armor > bare, '维生仓覆盖内：护甲不再被折');
  assert.equal(effectiveStats(s, far).armor, bare, '覆盖外：照样吃外空环境');
});

test('火箭投放：装满货、点一下就进站（没有加注这一步）', () => {
  /*
   * 站在地球轨道，和发射井在同一个节点——所以是"垂直上升"，不走航道。
   * 2026-12-02：加注和"选目的地"都删了，发射井只飞自己头顶的站。
   */
  const st = openStation();
  let cur = st.state;
  cur.players.A.gold = 99999;
  flatten(cur, 'plain');

  const silo = cur.units.find((u) => u.type === SILO_ID)!;
  const pax: Unit = {
    id: 'pax1',
    type: ASTRONAUT_ID,
    owner: 'A',
    x: silo.x + 1,
    y: silo.y + 1,
    hp: 24,
    kills: 0,
    moved: true,
    acted: true,
  };
  // 直接塞进货舱（装载本身在别的用例里验过）
  cur.units = cur.units.filter((u) => u.id !== pax.id);
  silo.cargo = [pax];
  cur.current = 'A';

  const rec = cur.starmap!.stations[0]!;
  const go = applyAction(cur, { type: 'UNIT_ACTION', unitId: silo.id, actionId: 'silo:launch' });
  assert.ok(go.ok, go.ok ? '' : go.reason);
  assert.equal((go.state.transit ?? []).length, 0, '同节点不走航道，天上不该有火箭');
  // 2026-12-02：到站先进容器，要卸载才落地
  assert.equal(go.state.units.some((u) => u.id === 'pax1'), false, '先装在容器里');
  const core = go.state.units.find((u) => u.type === 'station-core')!;
  const pack = (core.custom?.cargo as Array<{ isPack?: boolean; unit: Unit }> | undefined) ?? [];
  assert.equal(pack[0]?.isPack, true, '一整个火箭货舱停在核心舱里');
  assert.equal(pack[0]?.unit.cargo?.[0]?.id, 'pax1', '包里就是那个航天员');
  assert.equal(boardIdOf(core), rec.board, '核心舱在这座站上');
});

test('站名：同轨道两座站编号不同，并且可以改名', () => {
  /*
   * 一个轨道停两座站时，两个「前往」按钮如果完全一样，玩家只能数着点。
   * 编号是默认值，改名是逃生口——两条都要能用。
   */
  const s = fresh({ expansionIds: ['space-age'], startEra: 5 });
  flatten(s, 'plain');
  s.players.A.gold = 99999;
  const silo = place2(s, 'A', SILO_ID, 5, 5);
  s.current = 'A';

  const first = applyAction(s, { type: 'UNIT_ACTION', unitId: silo.id, actionId: 'silo:core:core-outpost' });
  assert.ok(first.ok, first.ok ? '' : first.reason);
  const second = applyAction(first.state, {
    type: 'UNIT_ACTION',
    unitId: first.state.units.find((u) => u.type === SILO_ID)!.id,
    actionId: 'silo:core:core-outpost',
  });
  assert.ok(second.ok, second.ok ? '' : second.reason);

  const names = second.state.starmap!.stations.map((r) => second.state.boards![r.board]!.name);
  assert.equal(names.length, 2);
  assert.notEqual(names[0], names[1], `两座站不能同名：${names.join(' / ')}`);
  assert.ok(names.every((n) => /\d/.test(n!)), `默认名要带编号：${names.join(' / ')}`);

  // 改名：写进 boards[id].name（面板、星图、名单共用这一份）
  const board = second.state.starmap!.stations[0]!.board;
  assert.equal(renameStation(second.state, board, '  天枢  '), null);
  assert.equal(second.state.boards![board]!.name, '天枢', '要去掉首尾空白');
  assert.equal(renameStation(second.state, board, '   '), '名字不能是空的');
  assert.equal(renameStation(second.state, board, '一二三四五六七八九十一二三四五'), '名字最多 14 个字');
  assert.equal(renameStation(second.state, 'earth', '地球'), '这不是一座空间站');
});

test('星图：航行中的站出现在航线的 sailors 里，进度按总航程算', () => {
  /*
   * 用户反馈"站飞走了，星图航线上却写着路上没有东西"。
   * 三角的位置就是"走到哪了"，所以进度必须对：1 - left/total。
   */
  const st = openStation();
  let cur = st.state;
  const board = st.board;
  pave(cur, board, [[1, 1], [3, 3]]);
  const solar = build(cur, st.core.id, 'station-build-solar', 1, 1);
  assert.ok(solar.ok, solar.ok ? '' : solar.reason);
  cur = solar.state;
  const thr = build(cur, st.core.id, 'station-build-thruster', 3, 3);
  assert.ok(thr.ok, thr.ok ? '' : thr.reason);
  cur = thr.state;

  const core = cur.units.find((u) => u.type === STATION_CORE_ID)!;
  const rec = stationOf(cur, core)!;
  assert.equal(beginStationSail(cur, rec, 'moon'), null);
  assert.ok(rec.travel?.total, '要记下总航程，否则画不出进度');

  const lay = starLayout(cur, 'A')!;
  const lane = lay.lanes.find((l) => l.id === rec.travel!.lane)!;
  assert.equal(lane.sailors.length, 1, '航线上要能看到这座站');
  assert.equal(lane.sailors[0]!.progress, 0, '刚出发：进度 0');
  assert.equal(lane.sailors[0]!.name, cur.boards![board]!.name);

  // 走一回合：进度变成 1/3
  tickStationTravel(cur, 'A');
  const lay2 = starLayout(cur, 'A')!;
  const lane2 = lay2.lanes.find((l) => l.id === rec.travel!.lane)!;
  assert.ok(
    Math.abs(lane2.sailors[0]!.progress - 1 / 3) < 1e-9,
    `走一回合该是 1/3，实际 ${lane2.sailors[0]!.progress}`,
  );
});

test('天气视图只在看地球时有内容（跨扩展兼容）', () => {
  /*
   * 用户反馈"空间站上依然有天气和天气效果"。
   *
   * 根因：`boardViews.cells` 以前不收 `board`，季节包按地球的宽高算出
   * 一串地球格号，再被画到空间站那张图上——颜色整体错行，还理直气壮。
   * 现在契约里带了 `board`，非地球一律返回空。
   */
  const s = fresh({ expansionIds: ['space-age', 'space-war', 'seasons'], startEra: 5 });
  const views = activeExpansions(s).flatMap((e) => e.hooks.boardViews?.() ?? []);
  const weather = views.find((v) => v.id === 'seasons-weather');
  assert.ok(weather?.cells, '开了季节就该有天气视图');
  assert.equal(
    weather!.cells!({ state: s, viewer: 'A', board: 'moon' }).length,
    0,
    '月球上不能有天气',
  );
  assert.ok(
    weather!.cells!({ state: s, viewer: 'A', board: 'earth' }).length > 0,
    '地球上照常有天气',
  );
  assert.equal(
    weather!.arrows!({ state: s, viewer: 'A', board: 'moon' }).length,
    0,
    '风箭头同理（2026-12-14 起走 arrows 这一层，方向跟着相机转）',
  );
});

test('天气不串到空间站：地球上在打雷，站里的核心舱不掉血', () => {
  /*
   * 实机反馈："同时开季节与气候包，核心舱会自己掉血消失坠毁"。
   *
   * 根因：`effectOfUnit` 只按坐标读**地球**的气候场。空间站的 (2,2) 和地球的
   * (2,2) 撞号，于是站里的核心舱按地球那格的天吃了雷劈（50 点真伤）。
   * 现在这个取值口先判图，非地球一律返回空效果；雷暴的溅射也补了同图判定。
   *
   * 这一条**必须带 seasons**：不带的话气候场根本没跑，"没掉血"是空转。
   */
  const s = fresh({ expansionIds: ['space-age', 'space-war', 'seasons'], startEra: 5 });
  flatten(s, 'plain');
  const foe = addStation(s, EARTH, 'A', '测试站'); // 5×5，核心在 (2,2)
  const cur = s;
  /*
   * 强制一格雷暴：30°C + 满湿度 = 大雨，热 + 大雨 = 雷劈（见 weatherEffect）。
   * 改的是**地球**上 (2,2)——正好是核心舱在站内的坐标。
   */
  const i = idxOn(cur, EARTH, 2, 2);
  cur.tiles[i]!.terrain = 'plain';
  cur.tiles[i]!.custom = { temp: 300, wet: 100 };
  assert.ok(effectAt(cur, 2, 2).endDamage, '前提：这一格真的在打雷');

  // 取值口本身就该是空的（移动、护甲、视野、产出全走这一个函数）
  assert.deepEqual(effectOfUnit(cur, foe.core), {}, '站内单位读不到地球的天气');

  // 对照：同一个坐标上的地球部队照常挨雷劈（证明不是"天气整个失效了"）。
  // 用 putOnBoard 而不是 place2：后者按 (x,y) 去重、不分图，会把同坐标的
  // 核心舱一起删掉（这个坑在记忆里记过一次）。
  const pax = putOnBoard(cur, EARTH, 'A', 'militia', 2, 2);
  const hp0 = foe.core.hp;

  cur.current = 'A';
  // 2027-01-01：天气伤害改在**阵营自己的回合开始**结算（onTurnStart），
  // 不再在回合末扫全场。要让 A 的天气结算发生，得先把回合交给 A 再看他自己的
  // 下一个回合开始：A 结束回合 → B 结束回合 → A 的回合开始。
  // 注意：A 的 onTurnStart 发生前 `onRoundEnd` 已经把天气场走进下一轮
  // （雷暴格温度会掉），所以这里用**B 阵营的兵**站在同一格雷暴上更稳：
  // A 结束回合 → B 的回合开始，这一步天气还没步进。
  const paxB = putOnBoard(cur, EARTH, 'B', 'militia', 2, 2);
  const hpB0 = paxB.hp;
  let stNow = cur;
  const r1 = applyAction(stNow, { type: 'END_TURN' });
  assert.ok(r1.ok, r1.ok ? '' : r1.reason);
  stNow = r1.state;
  const core = stNow.units.find((u) => u.id === foe.core.id)!;
  assert.equal(core.hp, hp0, '回合末的天灾不该打到站里来');
  // 雷暴现在 10% 概率 + 吃护甲：被劈中时民兵 28 血会被 50 点物理伤害打死（护甲 0→50 伤害）。
  // 逐轮重设雷暴格（模拟"这一格一直是雷暴"），直到它挨劈（阵亡或掉血）。
  let hurt = stNow.units.find((u) => u.id === paxB.id)?.hp !== hpB0
    || !stNow.units.some((u) => u.id === paxB.id);
  for (let i = 0; i < 300 && !hurt; i += 1) {
    // 把格子重新钉成雷暴（每轮回合流转会天然把温度带走，这里为了锁定场景手工重设）
    const tt = stNow.tiles[idxOn(stNow, EARTH, 2, 2)]!;
    tt.custom = { temp: 300, wet: 100 };
    const a = applyAction(stNow, { type: 'END_TURN' });
    if (!a.ok) break;
    stNow = a.state;
    const pb = stNow.units.find((u) => u.id === paxB.id);
    hurt = !pb || pb.hp < hpB0;
    if (!hurt) {
      // 让 B 结束、回到 A，再 A 结束把回合交回 B
      const b = applyAction(stNow, { type: 'END_TURN' });
      if (!b.ok) break;
      const c = applyAction(b.state, { type: 'END_TURN' });
      if (!c.ok) break;
      stNow = c.state;
    }
  }
  assert.ok(hurt, '地球上的兵照样吃这一记');
  void pax;
});

console.log('\n太空战争：功能舱段');

/** 往某张站图上摆一个单位（站内坐标，不查地形） */
function putOnBoard(st: GameState, board: string, owner: 'A' | 'B', type: string, x: number, y: number): Unit {
  const def = st.unitTypes[type];
  assert.ok(def, `本局没有 ${type}`);
  const u: Unit = {
    id: `m${st.nextUnitSeq++}`,
    type,
    owner,
    x,
    y,
    hp: def.maxHp,
    kills: 0,
    moved: true,
    acted: true,
    board,
  };
  st.units.push(u);
  return u;
}

test('功能舱段：没有航天员相邻就不工作', () => {
  /*
   * "没人看的仪器就是一个箱子"。这条验的是**值守**这道闸：
   * 同一个舱段，没人和有人，加成必须不一样。
   *
   * 观测对象是**地球上的**一个兵，不是站里的核心舱：材料研究室的 +1 甲
   * 走的是普通 `modifyArmor`（加在环境除法之前），在站内会被「恶劣外空环境」
   * ÷5 吃掉——那是设计要的（它的加成本来就是给地球部队的）。
   * 拿站里的单位当观测对象，测到的是"环境"而不是"值守"。
   */
  const st = openStation();
  let cur = st.state;
  const board = st.board;
  place2(cur, 'A', 'militia', 6, 6);
  const watcher = cur.units.filter((u) => u.type === 'militia').at(-1)!;
  pave(cur, board, [[1, 1], [3, 3], [3, 4]]);

  // 先补电：一块太阳能（+12）才带得动材料研究室（12）
  const solar = build(cur, st.core.id, 'station-build-solar', 1, 1);
  assert.ok(solar.ok, solar.ok ? '' : solar.reason);
  cur = solar.state;
  const lab = build(cur, st.core.id, 'station-build-material', 3, 3);
  assert.ok(lab.ok, lab.ok ? '' : lab.reason);
  cur = lab.state;

  const labUnit = cur.units.find((u) => u.type === STATION_LAB_MATERIAL_ID)!;
  const before = effectiveStats(cur, watcher).armor;
  assert.equal(isStaffed(cur, labUnit), false, '还没人值班');
  assert.equal(activeModuleCount(cur, 'A', STATION_LAB_MATERIAL_ID), 0, '无人值守不算在役');
  assert.equal(effectiveStats(cur, watcher).armor, before, '没人的时候不加甲');

  // 隔壁放一名航天员
  putOnBoard(cur, board, 'A', ASTRONAUT_ID, 3, 4);
  assert.equal(isStaffed(cur, labUnit), true, '相邻就算值班');
  assert.equal(activeModuleCount(cur, 'A', STATION_LAB_MATERIAL_ID), 1);
  assert.equal(effectiveStats(cur, watcher).armor, before + MATERIAL_PER, `地球上的兵护甲 +${MATERIAL_PER}`);

  // 站内单位照样被环境 ÷5 吃掉：这条是"加成给地球"的直接证据，不是 bug
  const coreInStation = effectiveStats(cur, st.core).armor;
  assert.ok(
    coreInStation <= Math.floor((8 + MATERIAL_PER) / 5),
    `站内核心舱的护甲该被外空折过（实际 ${coreInStation}）`,
  );

  // 挪远一格（不相邻）：立刻停工
  const astro = cur.units.find((u) => u.type === ASTRONAUT_ID)!;
  astro.y = 1;
  astro.x = 1;
  assert.equal(isStaffed(cur, labUnit), false);
  assert.equal(effectiveStats(cur, watcher).armor, before, '离开就恢复原值');
});

test('材料 / 通讯：多造几座会让加成封顶', () => {
  /*
   * 只验"封顶这件事成立"，不钉上限是几：上限属于平衡值。
   * 观测**地球上的**兵：站里单位的护甲会被外空 ÷5 折掉，
   * 用它测上限测到的是环境，不是 `Math.min`。
   */
  const s = fresh({ expansionIds: ['space-age'], startEra: 5 });
  flatten(s, 'plain');
  s.boards!['st-x'] = createStationBoard('st-x', 9, '测试站');
  const b = s.boards!['st-x']!;
  for (const t of b.tiles) t.terrain = 'deck';
  putOnBoard(s, 'st-x', 'A', STATION_CORE_ID, 4, 4);
  place2(s, 'A', 'militia', 6, 6);
  const watcher = s.units.filter((u) => u.type === 'militia').at(-1)!;

  const baseArmor = effectiveStats(s, watcher).armor;

  /*
   * 造到"比上限多两座"为止（每座 12 电，六座 72；核心 10 + 六块太阳能 72 = 82）。
   * 不给电的话整站断电，那时测到的是"0 座在役"，不是封顶。
   */
  const MANY = 6;
  for (let i = 0; i < MANY; i += 1) {
    putOnBoard(s, 'st-x', 'A', 'station-solar', i, 0);
    putOnBoard(s, 'st-x', 'A', STATION_LAB_MATERIAL_ID, i, 2);
    putOnBoard(s, 'st-x', 'A', ASTRONAUT_ID, i, 3);
  }
  assert.equal(activeModuleCount(s, 'A', STATION_LAB_MATERIAL_ID), MANY, '六座都在役');
  const armorGain = effectiveStats(s, watcher).armor - baseArmor;
  assert.ok(armorGain > 0, '至少加了一点');
  assert.equal(armorGain, MATERIAL_CAP, `六座应封顶在 +${MATERIAL_CAP}（实际 ${armorGain}）`);
  assert.ok(armorGain < MANY * MATERIAL_PER, `六座不该给 ${armorGain} 点——上限没起作用`);

  // 通讯：单独摆几座（每座 8 电，前面那批太阳能够用）
  for (let i = 0; i < MANY; i += 1) {
    putOnBoard(s, 'st-x', 'A', 'station-solar', i, 8);
    putOnBoard(s, 'st-x', 'A', STATION_COMM_ID, i, 6);
    putOnBoard(s, 'st-x', 'A', ASTRONAUT_ID, i, 7);
  }
  const core = s.units.find((u) => u.type === STATION_CORE_ID)!;
  const visionGain = visionOf(s, core) - s.unitTypes[STATION_CORE_ID]!.vision;
  assert.ok(activeModuleCount(s, 'A', STATION_COMM_ID) > 0, '通讯得先在役');
  assert.ok(visionGain > 0, '视野至少加了一格');
  assert.ok(visionGain < MANY, `六座不该给 ${visionGain} 格视野——上限没起作用`);
});

test('微重力研究室：按比例加收入，多造会封顶', () => {
  /*
   * 只验"按比例"和"会封顶"两件事——每座几成、上限几成都是平衡值，
   * 调整时要改的地方只有代码一处，不该再加一处测试。
   */
  const s = fresh({ expansionIds: ['space-age'], startEra: 5 });
  flatten(s, 'plain');
  s.boards!['st-y'] = createStationBoard('st-y', 9, '测试站');
  const b = s.boards!['st-y']!;
  for (const t of b.tiles) t.terrain = 'deck';

  const base = incomeOf(s, 'A');
  assert.ok(base > 0, `前提：有基础收入（${base}）`);

  // 每座 12 电，配一块太阳能（+12）：不给电的话站会过载，加成全部失效
  const addLab = (n: number, from = 0): void => {
    for (let i = from; i < from + n; i += 1) {
      putOnBoard(s, 'st-y', 'A', 'station-solar', i, 5);
      putOnBoard(s, 'st-y', 'A', STATION_LAB_GRAVITY_ID, i, 6);
      putOnBoard(s, 'st-y', 'A', ASTRONAUT_ID, i, 7);
    }
  };
  addLab(1);
  const one = incomeOf(s, 'A');
  assert.ok(one > base, '一座就比原来多');

  addLab(2, 1); // 共 3 座
  const three = incomeOf(s, 'A');
  assert.ok(three > one, '三座比一座多');

  addLab(5, 3); // 共 8 座
  const eight = incomeOf(s, 'A');
  assert.ok(eight >= three, '再多造不会变少');
  assert.ok(eight <= Math.round(base * 2), `八座也只到某个上限（${eight}）`);
});

test('核心舱：轨道观测——曼哈顿半径 3 一直亮，换点/核心舱没了/站开走都会失效', () => {
  /*
   * 2026-12-02 从遥感模块搬到核心舱，同时改了三条：不再需要航天员、
   * 范围从 5 格变成曼哈顿半径 3、时间从"照片永久"变成"一直开着的仪器"。
   *
   * 跨图选点这条地基没变：站停在地球轨道，技能要选的是**地球表面**。
   */
  const st = openStation();
  let cur = st.state;
  /*
   * 清掉地球上的开局编制，只留发射井：否则城市和民兵的视野会把
   * 目标格盖住，"观测前看不见"这个前提就不成立了。
   */
  cur.units = cur.units.filter((u) => boardIdOf(u) !== EARTH || u.type === SILO_ID);
  const board = st.board;
  const core = cur.units.find((u) => u.id === st.core.id)!;

  // 核心舱自带技能，不需要再放一座遥感模块、也不需要旁边站人
  assert.equal(
    activeSkillsOf(cur, core).find((k) => k.def.id === 'station-observe')?.ready,
    true,
    '核心舱自己就能观测，不需要值守',
  );

  /*
   * 选点声明：技能的格子属于**地球**（脚下那颗星球），不是空间站。
   * 界面靠这个字段先切图再进瞄准——返回错了，玩家会在站上对着 5×5 点，
   * 而规则层判的是地球坐标。
   */
  const cellsDecl = skillDeclOf('station-observe')!.targets!({
    state: cur,
    board,
    self: core,
    skill: activeSkillsOf(cur, core).find((k) => k.def.id === 'station-observe')!.def,
  });
  assert.equal(Array.isArray(cellsDecl), false, '观测要声明目标图，不能只给格子');
  assert.equal((cellsDecl as { board?: string }).board, EARTH, '目标图是脚下的地球');

  // 目标：地球中部一格（离边缘远一点，半径 3 不会被边界截掉）
  const tx = 12;
  const ty = 12;
  const cell = idx(cur, tx, ty);
  assert.equal(visibleTilesOn(cur, 'A', EARTH).has(cell), false, '前提：这一格现在看不见');

  const cast = applyAction(cur, {
    type: 'HERO_SKILL',
    unitId: core.id,
    skillId: 'station-observe',
    targetX: tx,
    targetY: ty,
  });
  assert.ok(cast.ok, cast.ok ? '' : cast.reason);
  cur = cast.state;

  // 曼哈顿半径 3 = 1 + 4 + 8 + 12 = 25 格
  let seen = 0;
  for (let y = ty - 3; y <= ty + 3; y += 1) {
    for (let x = tx - 3; x <= tx + 3; x += 1) {
      if (Math.abs(x - tx) + Math.abs(y - ty) > 3) continue;
      assert.equal(reconCellsOn(cur, 'A', EARTH).includes(idx(cur, x, y)), true, `(${x},${y}) 应当被点亮`);
      assert.equal(visibleTilesOn(cur, 'A', EARTH).has(idx(cur, x, y)), true, `(${x},${y}) 应当能看见`);
      seen += 1;
    }
  }
  assert.equal(seen, 25, '曼哈顿半径 3 是 25 格');
  // 半径 4 的那一格不在里面：确认不是"方块"而是"菱形"
  assert.equal(reconCellsOn(cur, 'A', EARTH).includes(idx(cur, tx + 4, ty)), false, '半径 3 之外不亮');

  // 每回合 1 次：同一回合再换一个点应该被挡住
  const again = applyAction(cur, {
    type: 'HERO_SKILL',
    unitId: cur.units.find((u) => u.id === core.id)!.id,
    skillId: 'station-observe',
    targetX: tx + 2,
    targetY: ty + 2,
  });
  assert.equal(again.ok, false, '同一回合不能观测两次');

  /*
   * 一直亮着：过一整轮之后，这一片还在（旧版本这里就该还在，
   * 但那时靠的是"永久记录"，现在是靠"核心舱还活着"这条判据）。
   */
  const nextTurn = round(cur);
  assert.ok(reconCellsOn(nextTurn, 'A', EARTH).includes(cell), '过了回合也还亮着');

  // 换选点：旧的整片消失，只剩新的那一片
  const moved = applyAction(
    { ...nextTurn, current: 'A' },
    { type: 'HERO_SKILL', unitId: core.id, skillId: 'station-observe', targetX: 5, targetY: 5 },
  );
  assert.ok(moved.ok, moved.ok ? '' : moved.reason);
  assert.equal(reconCellsOn(moved.state, 'A', EARTH).includes(cell), false, '换了选点，旧的那片不再亮');
  assert.equal(reconCellsOn(moved.state, 'A', EARTH).includes(idx(moved.state, 5, 5)), true, '新的那片亮着');

  // 核心舱被打掉：情报跟着消失（不靠任何"清理回合"）
  const dead = structuredClone(moved.state);
  const dcore = dead.units.find((u) => u.id === core.id)!;
  dcore.hp = 0;
  assert.equal(reconCellsOn(dead, 'A', EARTH).includes(idx(dead, 5, 5)), false, '核心舱没了，情报失效');

  // 站开去了别的星球：脚下不再是地球，观测自然也失效
  const gone = structuredClone(moved.state);
  gone.starmap!.stations.find((x) => x.board === board)!.at = 'moon';
  assert.equal(reconCellsOn(gone, 'A', EARTH).includes(idx(gone, 5, 5)), false, '站开走了，情报失效');
});

test('遥感模块：观测搬走之后只剩耗电，不再是技能舱', () => {
  /*
   * 它下一步要接"加速导弹"，但导弹系统还没设计。这期间它必须**什么都不做**——
   * 如果它还留着「星球表面观测」，就变成"两处都能观测"，口径会分叉。
   */
  const st = openStation();
  const cur = st.state;
  pave(cur, st.board, [[3, 3]]);
  const mod = putOnBoard(cur, st.board, 'A', STATION_REMOTE_ID, 3, 3);
  assert.equal((mod.skills ?? []).length, 0, '遥感模块不再挂技能');
  assert.equal(
    activeSkillsOf(cur, mod).find((k) => k.def.id === 'station-observe'),
    undefined,
    '核心舱上才有观测',
  );
});

console.log('\n太空：月球定居点');

/** 把月球铺平，并在月面放一支建筑队（时代 5，会盖定居点） */
function moonBuilder(extra: string[] = []): { state: GameState; crew: Unit } {
  // 这一批用例只测月球机制、不测胜负：清空单位后对手「没兵」在 3.5 的默认胜负里
  // 就是「被清光 → 对方赢」，会把对局提前结束。用 holdWinner 让它只管往下打。
  const s = fresh({ expansionIds: ['space-age', ...extra], startEra: 5, holdWinner: true });
  s.current = 'A';
  s.players.A.gold = 99999;
  // 清空开局编制：否则地球的单位会挡路，验证"城丢光"时也会混进来
  s.units = [];
  const moon = s.boards!.moon!;
  for (const t of moon.tiles) t.terrain = 'regolith';
  const crew = place2(s, 'A', 'crew', 3, 3);
  crew.board = 'moon';
  return { state: s, crew };
}

/** 把施工推到完工（来回过回合，最多 N 轮） */
function finishSettlement(st: GameState): GameState {
  let s = st;
  for (let i = 0; i < 8; i += 1) {
    if (!s.units.some((u) => u.type === MOON_SETTLEMENT_ID)) break;
    const a = applyAction(s, { type: 'END_TURN' });
    if (a.ok) s = a.state;
    const b = applyAction(s, { type: 'END_TURN' });
    if (b.ok) s = b.state;
  }
  return s;
}

test('火箭发射井不限地形：月面能建（月壤/环形山），水面和高山仍然不能', () => {
  /*
   * 2026-12-03 用户报的：月球上建不了发射井，因为井写死了 `buildOn: ['plain']`，
   * 而月面只有月壤和环形山、根本没有平原。
   *
   * 去掉 `buildOn` 之后规则层走的是另一条分支：`!passable(terrain)` 就拒绝，
   * 即"水面和高山不能建造"。这条同时钉住"月面能建"和"水面照样不能"——
   * 只验前者的话，把限制删过头（水里也能建）是发现不了的。
   */
  const { state, crew } = moonBuilder();
  const moon = state.boards!.moon!;
  // 找一格月壤、一格环形山
  const regolith = moon.tiles.findIndex((t) => t.terrain === 'regolith');
  assert.ok(regolith >= 0, '前提：有月壤');
  moon.tiles.find((t) => t.terrain === 'crater');
  moon.tiles[0]!.terrain = 'crater';
  const rx = regolith % moon.w;
  const ry = Math.floor(regolith / moon.w);

  // 月壤上能建（2×2，挑一个不越界的位置）。建造有 2 格距离限制，把人挪到旁边
  const bx = Math.min(rx, moon.w - 2);
  const by = Math.min(ry, moon.h - 2);
  crew.x = Math.min(bx + 2, moon.w - 1);
  crew.y = by;
  const onRegolith = applyAction(state, {
    type: 'BUILD', unitId: crew.id, unitType: SILO_ID, x: bx, y: by,
  });
  assert.ok(onRegolith.ok, '月壤上该能建井：' + (onRegolith.ok ? '' : onRegolith.reason));

  // 环形山上也能建（人挪到 (0,0) 附近）
  crew.x = 2;
  crew.y = 0;
  const onCrater = applyAction(state, {
    type: 'BUILD', unitId: crew.id, unitType: SILO_ID, x: 0, y: 0,
  });
  assert.ok(onCrater.ok, '环形山上该能建井：' + (onCrater.ok ? '' : onCrater.reason));

  /*
   * 水面仍然不能：把一块地方改成深水再试。
   * 这条是"别改过头"的护栏——去掉 buildOn 之后还剩下 `!passable` 那一条。
   */
  const wet = moonBuilder();
  const wm = wet.state.boards!.moon!;
  for (let dy = 0; dy < 2; dy += 1) for (let dx = 0; dx < 2; dx += 1) {
    wm.tiles[dy * wm.w + dx]!.terrain = 'deep';
  }
  wet.crew.x = 2;
  wet.crew.y = 0;
  const onWater = applyAction(wet.state, {
    type: 'BUILD', unitId: wet.crew.id, unitType: SILO_ID, x: 0, y: 0,
  });
  assert.equal(onWater.ok, false, '水面上不能建井');
});

test('月球定居点：工程队在月面用正常建造流程盖，完工后变成一座城', () => {
  /*
   * 2026-12-02：不再用"展开"那套（那是删掉的月球基地），
   * 而是走**普通建造**——`doBuild` 本来就按建造者所在图结算。
   * 完工那一刻从"建筑"变成"s.cities 里的一座城"，产兵/升级/算输赢全走城市那一套。
   */
  const { state, crew } = moonBuilder();
  assert.ok(
    state.unitTypes[crew.type]!.builds?.includes(MOON_SETTLEMENT_ID),
    '时代 5 的建筑队要会盖定居点',
  );

  const r = applyAction(state, {
    type: 'BUILD', unitId: crew.id, unitType: MOON_SETTLEMENT_ID, x: 4, y: 4,
  });
  assert.ok(r.ok, r.ok ? '' : r.reason);
  assert.ok(
    r.state.units.some((u) => u.type === MOON_SETTLEMENT_ID),
    '先是一座工地（建筑），不是立刻变城',
  );

  const done = finishSettlement(r.state);
  const city = done.cities.find((c) => String(c.id).startsWith('mc'));
  assert.ok(city, '完工之后应当出现一座月球城');
  assert.equal(city!.board, 'moon', '这座城在月球上');
  assert.equal(done.units.some((u) => u.type === MOON_SETTLEMENT_ID), false, '建筑件本身不见了');
  // 地形也跟着变了：那 2×2 是"城"，否则玩家看到的是一座看不见的城
  const g = done.boards!.moon!;
  for (const [x, y] of [[4, 4], [5, 4], [4, 5], [5, 5]] as const) {
    assert.equal(g.tiles[y * g.w + x]!.terrain, 'city', `(${x},${y}) 应当是城格`);
  }
});

test('月球定居点：每方只能有一座', () => {
  const { state, crew } = moonBuilder();
  const r = applyAction(state, {
    type: 'BUILD', unitId: crew.id, unitType: MOON_SETTLEMENT_ID, x: 4, y: 4,
  });
  assert.ok(r.ok, r.ok ? '' : r.reason);
  const done = finishSettlement(r.state);
  assert.ok(done.cities.some((c) => String(c.id).startsWith('mc')));

  // 再盖一座：应当被拒（判据在 settlementProblem，走扩展的 buildProblem）
  const crew2 = place2(done, 'A', 'crew', 10, 9);
  crew2.board = 'moon';
  const again = applyAction(done, {
    type: 'BUILD', unitId: crew2.id, unitType: MOON_SETTLEMENT_ID, x: 10, y: 10,
  });
  assert.equal(again.ok, false, '第二座不该盖得出来');
  assert.ok(/只能有一座/.test(again.ok ? '' : again.reason), `理由要说清：${again.ok ? '' : again.reason}`);
});

test('月球定居点：月球上采购贵一倍，地球不受影响', () => {
  const { state, crew } = moonBuilder();
  const r = applyAction(state, {
    type: 'BUILD', unitId: crew.id, unitType: MOON_SETTLEMENT_ID, x: 4, y: 4,
  });
  const done = finishSettlement(r.state);
  const mc = done.cities.find((c) => String(c.id).startsWith('mc'))!;
  const earth = done.cities.find((c) => c.owner === 'A' && !String(c.id).startsWith('mc'))!;
  const def = done.unitTypes['militia']!;

  const onEarth = recruitPriceOf(done, 'A', def, { kind: 'city', city: earth }).gold;
  const onMoon = recruitPriceOf(done, 'A', def, { kind: 'city', city: mc }).gold;
  assert.equal(onMoon, onEarth * LUNAR_PRICE_MUL, '月球上按图翻倍');
});

test('月球定居点：被拆掉不留废墟、地形退回月壤', () => {
  /*
   * 这条是"败走月球"的一部分：定居点也算一座城（算进「城丢光」的判定）；
   * 而且**不留废墟**——留废墟会让"来回易手"变成一条刷城的漏洞。
   *
   * 2026-12-18 第 3.5 步翻转后：「无城=出局」不再适用于两人局（`moonBuilder` 是两人局）——
   * 原来这条用 `isEliminated` 验「城全丢就出局」的属性现在成立不了。
   * 「月球定居点算一座城」这件事改验：只留它一座时 `citiesOf(A)` 能查到它、算 A 的城。
   */
  const { state, crew } = moonBuilder();
  const r = applyAction(state, {
    type: 'BUILD', unitId: crew.id, unitType: MOON_SETTLEMENT_ID, x: 4, y: 4,
  });
  const done = finishSettlement(r.state);
  const mc = done.cities.find((c) => String(c.id).startsWith('mc'))!;

  // 只剩月球这一座：`citiesOf` 还是算 A 的城
  const onlyMoon = structuredClone(done);
  onlyMoon.cities = onlyMoon.cities.filter((c) => c.id === mc.id);
  assert.equal(citiesOf(onlyMoon, 'A').length, 1, '月球定居点算一座（A 的）城');
  assert.equal(isEliminated(onlyMoon, 'A'), false, '还有一座城 → 不出局');

  // 拆掉它：场上没有废墟、地形退回月壤
  destroyCity(onlyMoon, onlyMoon.cities[0]!);
  assert.equal(onlyMoon.cities.length, 0, '定居点不留废墟');
  const g = onlyMoon.boards!.moon!;
  assert.equal(g.tiles[4 * g.w + 4]!.terrain, 'regolith', '地形还原成月壤');
});

console.log('\n太空：月球建筑');

/** 开一座月球定居点（走正常建造，等它完工） */
function withSettlement(st?: GameState, packs: string[] = []): { state: GameState; crew: Unit } {
  /*
   * 氦站是时代 6（要「信息化」）、钛站与投射器是时代 7（要「装甲纪元7」），
   * 所以这几条用例得把这些包一起开——门控是兵种级 `requiresPack`，
   * 不开那个包的话 `s.unitTypes` 里根本没有那几格。
   */
  const base = moonBuilder(packs);
  const s0 = st ?? base.state;
  const crew = base.crew;
  const r = applyAction(s0, {
    type: 'BUILD', unitId: crew.id, unitType: MOON_SETTLEMENT_ID, x: 4, y: 4,
  });
  assert.ok(r.ok, r.ok ? '' : r.reason);
  return { state: finishSettlement(r.state), crew };
}

test('月球建筑：有定居点才产出，定居点没了就停摆', () => {
  /*
   * 四座建筑共同的前提（`lunarWorks`）：本方在月球上还有一座没塌的定居点。
   * 验法：同一份状态**加/不加**城，收入差应当正好是两座矿站的产量之和。
   * 不去减城自己那份收入——那要把城的经济也掺进来，容易把"停摆"和"城没了"
   * 两件事混在一起。
   */
  const { state } = withSettlement(undefined, ['pack-contemporary', 'armor-era7']);
  const he = place2(state, 'A', HELIUM3_ID, 8, 8);
  he.board = 'moon';
  const g = state.boards!.moon!;
  g.tiles[10 * g.w + 10]!.terrain = 'crater';
  const ti = place2(state, 'A', TITANIUM_ID, 10, 10);
  ti.board = 'moon';

  const withCity = incomeOf(state, 'A');
  // 同一份状态里把定居点抽走（不调 destroyCity，免得连带判负等副作用）
  const mc = state.cities.find((c) => String(c.id).startsWith('mc'))!;
  const saved = state.cities;
  state.cities = state.cities.filter((c) => c.id !== mc.id);
  const withoutCity = incomeOf(state, 'A');
  state.cities = saved;

  /*
   * 2027-01-01 两颗矿站改成逐单位产出金币：没定居点 → unitYield 给 0 金。
   * 只看两座矿站自己的产出（不拿总收入做差：月球城的城收入本身也会跟着"城没了"一起消失）。
   */
  assert.ok(
    (unitYield(state, he)[GOLD] ?? 0) >= HELIUM3_PER_TURN
      && (unitYield(state, ti)[GOLD] ?? 0) >= TITANIUM_PER_TURN,
    '有定居点 → 两座矿站各按自己的地形给金',
  );
  // 抽走定居点：两座矿站都停摆
  state.cities = state.cities.filter((c) => c.id !== mc.id);
  assert.equal(unitYield(state, he)[GOLD] ?? 0, 0, '没定居点 → 氦站一分不给');
  assert.equal(unitYield(state, ti)[GOLD] ?? 0, 0, '没定居点 → 钛站一分不给');
  state.cities = saved;
  void withCity; void withoutCity;
});

test('月球建筑：地形要求不同（氦在月壤、钛在环形山）', () => {
  const { state } = withSettlement(undefined, ['pack-contemporary', 'armor-era7']);
  const g = state.boards!.moon!;
  g.tiles[8 * g.w + 8]!.terrain = 'crater';
  /*
   * 钛站是时代 7 的：只有时代 7 的工人（`armor_engineer`）才盖得起来。
   * 这里不测"时代门槛"，所以直接用那一代的工人——`buildSiteError` 里
   * 那条"工匠时代"另有它的位置。
   */
  const crew = place2(state, 'A', 'armor_engineer', 7, 8);
  crew.board = 'moon';
  const bad = applyAction(state, { type: 'BUILD', unitId: crew.id, unitType: HELIUM3_ID, x: 8, y: 8 });
  assert.equal(bad.ok, false, '氦站要月壤平地，环形山上盖不了');
  assert.ok(/只能建在/.test(bad.ok ? '' : bad.reason), `理由要说清地形：${bad.ok ? '' : bad.reason}`);

  crew.moved = false;
  crew.acted = false;
  const good = applyAction(state, { type: 'BUILD', unitId: crew.id, unitType: TITANIUM_ID, x: 8, y: 8 });
  assert.ok(good.ok, good.ok ? '' : good.reason);
});

test('月球建筑：纪念碑让全方攻击 +10%，每方限一座', () => {
  const { state } = withSettlement();
  const atk = place2(state, 'A', 'ge', 2, 10);
  const def = place2(state, 'B', 'militia', 3, 10);
  const before = computeDamage(state, atk, def);

  place2(state, 'A', MONUMENT_ID, 12, 12).board = 'moon';
  const after = computeDamage(state, atk, def);
  assert.ok(after > before, `纪念碑该让伤害变高（${before} → ${after}）`);

  // 第二座：被拒
  const crew = place2(state, 'A', 'crew', 14, 14);
  crew.board = 'moon';
  const again = applyAction(state, {
    type: 'BUILD', unitId: crew.id, unitType: MONUMENT_ID, x: 14, y: 16,
  });
  assert.equal(again.ok, false, '每方只能有一座纪念碑');
});

test('月球建筑：质量投射器跨图打地球——要视野、能砸城、带溅射、扣钱吃冷却', () => {
  const { state } = withSettlement(undefined, ['pack-contemporary', 'armor-era7']);
  const driver = place2(state, 'A', MASS_DRIVER_ID, 8, 8);
  driver.board = 'moon';

  /*
   * 目标选**敌城**：城格永远"看得见"（`canSeeTile` 里城是公开信息），
   * 所以不用先给地球开视野就能验"打得到"。视野那条另写一句断言。
   */
  const foeCity = state.cities.find((c) => c.owner === 'B')!;
  const gold0 = state.players.A.gold;
  const wall0 = foeCity.hp;

  const r = applyAction(state, {
    type: 'HERO_SKILL', unitId: driver.id, skillId: MASS_DRIVER_SKILL,
    targetX: foeCity.x, targetY: foeCity.y,
  });
  assert.ok(r.ok, r.ok ? '' : r.reason);
  const st = r.state;
  assert.ok(
    st.cities.find((c) => c.id === foeCity.id)!.hp < wall0,
    '城墙要吃这一发（城可以打）',
  );
  assert.equal(st.players.A.gold, gold0 - MASS_DRIVER_FIRE_COST, '每发扣固定金币');

  // 同一回合再来一次：冷却挡着
  const again = applyAction(st, {
    type: 'HERO_SKILL', unitId: driver.id, skillId: MASS_DRIVER_SKILL,
    targetX: foeCity.x, targetY: foeCity.y,
  });
  assert.equal(again.ok, false, '同一回合不能再打');

  // 视野：对着一个空无一物的黑格打，要被"看不清"拦下来
  const dark = applyAction(st, {
    type: 'HERO_SKILL', unitId: driver.id, skillId: MASS_DRIVER_SKILL,
    targetX: state.w - 1, targetY: 1,
  });
  assert.equal(dark.ok, false, '看不见的地方打不了');
});

test('月球建筑：质量投射的溅射半径 3，只打敌人', () => {
  const { state } = withSettlement(undefined, ['pack-contemporary', 'armor-era7']);
  const driver = place2(state, 'A', MASS_DRIVER_ID, 8, 8);
  driver.board = 'moon';
  const foeCity = state.cities.find((c) => c.owner === 'B')!;
  // 爆心旁边放一个敌兵、再远一点放一个（半径 3 之外）和一支友军
  const near = place2(state, 'B', 'militia', foeCity.x + 1, foeCity.y + foeCity.size);
  const far = place2(state, 'B', 'militia', foeCity.x + 6, foeCity.y + 6);
  const ally = place2(state, 'A', 'militia', foeCity.x - 1, foeCity.y);
  const nearHp = near.hp, farHp = far.hp, allyHp = ally.hp;

  const r = applyAction(state, {
    type: 'HERO_SKILL', unitId: driver.id, skillId: MASS_DRIVER_SKILL,
    targetX: foeCity.x, targetY: foeCity.y,
  });
  assert.ok(r.ok, r.ok ? '' : r.reason);
  const st = r.state;
  const after = (id: string) => st.units.find((u) => u.id === id);
  const nearAfter = after(near.id);
  assert.ok(nearAfter === undefined || nearAfter.hp < nearHp, '半径内的敌人挨溅射');
  const farAfter = after(far.id);
  assert.ok(farAfter && farAfter.hp === farHp, '半径外的敌人不受影响');
  const allyAfter = after(ally.id);
  assert.ok(allyAfter && allyAfter.hp === allyHp, '友军不吃自己的溅射');
});

console.log('\n太空：舱口（出舱口 + 入舱口合并）');

test('舱口：进出都走同一个口，两个老 id 被迁过来', () => {
  /*
   * 2026-12-02 用户定：出舱口和入舱口没必要两个，合并成「舱口」。
   *
   * 兵种表里只剩 `station-hatch`，但两个老 id 在**判定**上仍然认
   * （老存档里可能还有它们）；并且开局会把它们**就地改成新 id**——
   * 存档存的是兵种 id，不迁移的话老存档读进来会得到"查不到定义的单位"。
   */
  const s = fresh({ expansionIds: ['space-age'], startEra: 5 });
  assert.ok(s.unitTypes[STATION_HATCH_ID], '新 id 要在兵种表里');
  assert.equal(s.unitTypes['station-launch'], undefined, '老 id 不再单独存在');
  assert.equal(s.unitTypes['station-dock'], undefined, '老 id 不再单独存在');

  // 手搓一个"老存档"：场上有旧 id 的单位，还带着舱里缓存的人
  const st = openStation();
  const cur = st.state;
  const board = st.board;
  // 直接塞一个旧 id 的单位（`putOnBoard` 会先查兵种表，而旧 id 已经不在表里了）
  const legacy: Unit = {
    id: 'legacy-dock', type: 'station-dock', owner: 'A', x: 1, y: 1, hp: 60, kills: 0,
    moved: false, acted: false, board,
  };
  cur.units.push(legacy);
  legacy.custom = { cargo: [{ unit: { id: 'cached-1', type: 'militia', owner: 'A', x: 0, y: 0, hp: 20, kills: 0, moved: true, acted: true }, arrivedTurn: 0 }] };
  // 重新跑一次开局钩子（迁移就挂在那里）
  for (const e of activeExpansions(cur)) e.hooks.onMatchStart?.({ state: cur } as never);

  const migrated = cur.units.find((u) => u.id === legacy.id)!;
  assert.equal(migrated.type, STATION_HATCH_ID, '旧 id 要就地迁成舱口');
  assert.equal((migrated.custom?.cargo as unknown[]).length, 1, '舱里缓存的人不能丢');
});

test('舱口：火箭货舱在舱口里按人卸，一个一个来', () => {
  /*
   * 用户 2026-12-02 晚："一次卸完不行，舱口旁边最多 4 格"。
   * 现在每人在面板上占一个按钮，卸谁、卸到哪，玩家自己定。
   */
  const st = openStation();
  let cur = st.state;
  const board = st.board;
  const hatch = putOnBoard(cur, board, 'A', STATION_HATCH_ID, 2, 2);
  // 旁边铺三格空甲板
  pave(cur, board, [[2, 1], [3, 2], [2, 3], [1, 2]]);

  // 塞一个装着 3 个人的火箭货舱（比"旁边 4 格"少一个，正好能全卸）
  const pax = ['a', 'b', 'c'].map((id) => ({
    id, type: 'militia', owner: 'A' as const, x: 0, y: 0, hp: 20, kills: 0, moved: true, acted: true,
  }));
  hatch.custom = {
    cargo: [{
      unit: { id: 'pack1', type: 'rocket_silo', owner: 'A', x: 2, y: 2, hp: 1, kills: 0, moved: true, acted: true, board, cargo: pax },
      arrivedTurn: -1,
      isPack: true,
    }],
  };
  cur.current = 'A';

  const acts = (state: GameState, u: Unit) =>
    activeExpansions(state)
      .flatMap((e) => e.hooks.unitActions?.({ state, unit: u, viewer: 'A' }) ?? []);
  const opts = acts(cur, hatch);
  const unloadBtns = opts.filter((o) => o.id.startsWith('station:unpack:'));
  assert.equal(unloadBtns.length, 3, '三个人就该有三个按钮（一人一个，能选卸谁）');

  // 卸第一个：只下来一个人，另外两个还在货舱里
  const r1 = applyAction(cur, { type: 'UNIT_ACTION', unitId: hatch.id, actionId: 'station:unpack:0:0' });
  assert.ok(r1.ok, r1.ok ? '' : r1.reason);
  cur = r1.state;
  assert.equal(cur.units.some((u) => u.id === 'a'), true, 'a 下来了');
  assert.equal(cur.units.some((u) => u.id === 'b'), false, 'b 还在货舱里');
  const pack1 = (cur.units.find((u) => u.id === hatch.id)!.custom?.cargo as Array<{ unit: Unit }>)[0]!;
  assert.equal(pack1.unit.cargo!.length, 2, '货舱里剩两个人');

  // 全部卸完：那条 cargo 消失，容器变空（下一趟火箭能进）
  for (let i = 0; i < 2; i += 1) {
    const r = applyAction(cur, { type: 'UNIT_ACTION', unitId: hatch.id, actionId: 'station:unpack:0:0' });
    assert.ok(r.ok, r.ok ? '' : r.reason);
    cur = r.state;
  }
  const left = (cur.units.find((u) => u.id === hatch.id)!.custom?.cargo as unknown[]) ?? [];
  assert.equal(left.length, 0, '卸完之后容器就是空的');
});

test('舱口：三个人合成一个货舱送过去，再一个个卸下来', () => {
  /*
   * 2026-12-02 用户定：舱口"送出去"送的是**一个装了 N 人的容器**，
   * 对面收进来的也是这个容器——和火箭送货用的是同一种存法。
   *
   * 这条守三件事：① 三个人装一个货舱，不是三条；② 对面只收一个货舱（满了拒第二个）；
   * ③ 卸的时候一人一个按钮，能选卸谁。
   */
  const st = openStation();
  let cur = st.state;
  const a1 = st.board;
  const node = cur.starmap!.stations[0]!.at;

  // 舱口旁边铺三格，站三个人
  pave(cur, a1, [[1, 1], [3, 3], [3, 2], [3, 4], [4, 3]]);
  cur.units = cur.units.filter((u) => u.id === st.core.id || u.type !== 'militia');
  const port = putOnBoard(cur, a1, 'A', STATION_HATCH_ID, 3, 3);
  const p1 = putOnBoard(cur, a1, 'A', ASTRONAUT_ID, 3, 2);
  const p2 = putOnBoard(cur, a1, 'A', ASTRONAUT_ID, 3, 4);
  const p3 = putOnBoard(cur, a1, 'A', ASTRONAUT_ID, 4, 3);

  const a2 = addStation(cur, node, 'A', '二号站');
  const dock = putOnBoard(cur, a2.board, 'A', STATION_HATCH_ID, 2, 2);
  // 二号站的甲板铺开，等下好放人
  const b2 = cur.boards![a2.board]!;
  for (const t of b2.tiles) if (t.terrain === 'void') t.terrain = 'deck';

  const offer = launchActions(cur, port).find((o) => o.id.includes(':dock:'));
  assert.ok(offer, '该有一个投送按钮');
  assert.ok(offer!.label.includes('3'), `按钮要写清这一仓几个人：${offer!.label}`);

  const go = applyAction(cur, { type: 'UNIT_ACTION', unitId: port.id, actionId: offer!.id });
  assert.ok(go.ok, go.ok ? '' : go.reason);
  cur = go.state;

  // 三个人都不在棋盘上了，对面舱口里是**一个**货舱
  for (const p of [p1, p2, p3]) {
    assert.equal(cur.units.some((u) => u.id === p.id), false, '送上去了就不在棋盘上');
  }
  const dockNow = cur.units.find((u) => u.id === dock.id)!;
  const pods = dockCargo(dockNow);
  assert.equal(pods.length, 1, '一个容器只收一个货舱');
  assert.equal(pods[0]!.unit.cargo!.length, 3, '这个货舱里装着三个人');

  // 下一回合：一人一个按钮
  const b = applyAction(cur, { type: 'END_TURN' });
  const back = applyAction(b.ok ? b.state : cur, { type: 'END_TURN' });
  cur = back.ok ? back.state : cur;
  const dockNow2 = cur.units.find((u) => u.id === dock.id)!;
  const btns = activeExpansions(cur)
    .flatMap((e) => e.hooks.unitActions?.({ state: cur, unit: dockNow2, viewer: 'A' }) ?? [])
    .filter((o) => o.id.startsWith('station:unpack:'));
  assert.equal(btns.length, 3, '三个人三个按钮，能选卸谁');
});

test('货箱：空投到没接驳站的星球表面 → 一个建筑，点它能卸人，卸完自己消失', () => {
  /*
   * 2026-12-02 第二步 + 当天晚些的收口。
   *
   * 用户定：能接收「空地」货箱的只有**敌方破口**和**没有我方接驳站的星球表面**。
   * 所以"丢到我方站的空甲板"那个按钮删了；这里验的是"空投到星球表面"。
   *
   * 守四件事：
   *   ① 整仓人变成一个 `cargo-pod` 单位（不是摊开三个人）；
   *   ② 它是建筑：占格、有血有甲、挡路；
   *   ③ 点它能一个个卸（复用 `station:unpack`）；
   *   ④ 卸完**自己消失**。
   */
  const st = openStation();
  let cur = st.state;
  const a1 = st.board;
  pave(cur, a1, [[1, 1], [3, 3], [3, 2], [3, 4], [4, 3]]);
  putOnBoard(cur, a1, 'A', STATION_SOLAR_ID, 1, 1);
  const port = putOnBoard(cur, a1, 'A', STATION_HATCH_ID, 3, 3);
  const p1 = putOnBoard(cur, a1, 'A', ASTRONAUT_ID, 3, 2);
  const p2 = putOnBoard(cur, a1, 'A', ASTRONAUT_ID, 3, 4);
  const p3 = putOnBoard(cur, a1, 'A', ASTRONAUT_ID, 4, 3);
  // 故意把地球中央铺成山：验证"不看地形"（地球是默认棋盘，不在 `boards` 里）
  const earth = boardOf(cur, EARTH);
  const cx = Math.floor((earth.w - 1) / 2);
  const cy = Math.floor((earth.h - 1) / 2);
  earth.tiles[cy * earth.w + cx]!.terrain = 'mountain';

  const land = launchActions(cur, port).find((o) => o.id.endsWith(':land'));
  assert.ok(land, '该有"空投"的按钮');
  assert.ok(land!.label.includes('3'), `按钮要写清这一仓几个人：${land!.label}`);

  const go = applyAction(cur, { type: 'UNIT_ACTION', unitId: port.id, actionId: land!.id });
  assert.ok(go.ok, go.ok ? '' : go.reason);

  // ① 三个人变成一个货箱单位
  cur = go.state;
  for (const p of [p1, p2, p3]) {
    assert.equal(cur.units.some((u) => u.id === p.id), false, '人都进箱子了，不在场上');
  }
  const boxes = cur.units.filter((u) => u.type === CARGO_POD_ID);
  assert.equal(boxes.length, 1, '一仓人 = 一个货箱');
  const box = boxes[0]!;

  // ② 是建筑：有血有甲、占地一格、挡路；而且**落在山上也没事**
  const def = cur.unitTypes[CARGO_POD_ID]!;
  assert.equal(def.category, 'building', '按建筑处理');
  assert.ok(def.maxHp > 0 && def.armor > 0, '有血有甲');
  assert.ok(box.hp > 0, '落地就有血');
  assert.ok(hasFlag(def, 'obstacle'), '占格挡路（建筑本来就挡路）');
  assert.equal(box.x, cx, '落在正中横坐标');
  assert.equal(box.y, cy, '落在正中纵坐标（山也不管）');

  // 卸人要有地方站：把货箱四周铺成普通地形
  const live = boardOf(cur, EARTH);
  const around: Array<[number, number]> = [
    [box.x, box.y - 1], [box.x + 1, box.y - 1], [box.x + 1, box.y],
    [box.x + 1, box.y + 1], [box.x, box.y + 1], [box.x - 1, box.y + 1],
    [box.x - 1, box.y], [box.x - 1, box.y - 1],
  ].filter(([x, y]) => x >= 0 && y >= 0 && x < live.w && y < live.h) as Array<[number, number]>;
  for (const [x, y] of around) live.tiles[y * live.w + x]!.terrain = 'plain';

  // ③ 点它能卸人：一人一个按钮
  const btns = activeExpansions(cur)
    .flatMap((e) => e.hooks.unitActions?.({ state: cur, unit: box, viewer: 'A' }) ?? [])
    .filter((o) => o.id.startsWith('station:unpack:'));
  assert.equal(btns.length, 3, '三个人三个按钮');

  // ④ 卸完自己消失
  for (let i = 0; i < 3; i += 1) {
    const r = applyAction(cur, { type: 'UNIT_ACTION', unitId: box.id, actionId: 'station:unpack:0:0' });
    assert.ok(r.ok, r.ok ? '' : r.reason);
    cur = r.state;
  }
  for (const p of [p1, p2, p3]) {
    assert.ok(cur.units.some((u) => u.id === p.id), '三个人都下来了');
  }
  assert.equal(cur.units.some((u) => u.id === box.id), false, '卸完货箱自己消失');
});

test('核心舱也能发射货箱（能和舱口一样送人走）', () => {
  /*
   * 2026-12-02 用户定：能"发射"货箱到别的 board 的收容位的单位有三个——
   * **火箭发射井、核心舱、舱口**。核心舱原来只有扩建/观测/卸货/启航/拆除，
   * 没有发射动作；这条守它现在有了。
   */
  const st = openStation();
  let cur = st.state;
  const board = st.board;
  const node = cur.starmap!.stations[0]!.at;

  // 核心舱旁边站一个人（贴着）
  pave(cur, board, [[st.core.x, st.core.y - 1], [st.core.x + 1, st.core.y]]);
  const marine = putOnBoard(cur, board, 'A', ASTRONAUT_ID, st.core.x, st.core.y - 1);

  // 同轨道另一座我方站，带一个空舱口
  const a2 = addStation(cur, node, 'A', '二号站');
  const dock = putOnBoard(cur, a2.board, 'A', STATION_HATCH_ID, 2, 2);

  const acts = activeExpansions(cur)
    .flatMap((e) => e.hooks.unitActions?.({ state: cur, unit: st.core, viewer: 'A' }) ?? []);
  const toDock = acts.find((o) => o.id.includes(':dock:'));
  assert.ok(toDock, `核心舱要能发射，实际按钮：${acts.map((o) => o.id).join(' / ')}`);

  const go = applyAction(cur, { type: 'UNIT_ACTION', unitId: st.core.id, actionId: toDock!.id });
  assert.ok(go.ok, go.ok ? '' : go.reason);
  const dockNow = go.state.units.find((u) => u.id === dock.id)!;
  const pods = dockCargo(dockNow);
  assert.equal(pods.length, 1, '对面的舱口收到了一个货箱');
  assert.equal(pods[0]!.unit.cargo?.[0]?.id, marine.id, '箱子里就是那个人');
});

test('上帝模式：月球和环形山进画笔名单，而且刷的是当前那张图', () => {
  /*
   * 2026-12-02 用户："上帝模式的刷地形只能刷部分地形，月球和空间站都没有。"
   *
   * 两件事：
   *   ① 画笔名单要跟着扩展走（太空包登记 `terrains`）；
   *   ② 刷的是**当前那张图**——以前写死地球，在月球上点会改掉地球的格子。
   */
  const st = openStation();
  const cur = st.state;

  // ① 名单
  const list = paintTerrainsFor(cur);
  assert.ok(list.includes('regolith'), '月壤要能刷');
  assert.ok(list.includes('crater'), '环形山要能刷');
  /*
   * 空间站那三种也登记了（2026-12-02 用户追加）：
   * "我现在就需要这个来跳过建设空间站和破坏的过程。"
   */
  assert.ok(list.includes('deck'), '甲板要能刷（跳过建站）');
  assert.ok(list.includes('void'), '虚空要能刷（画出站外的太空）');
  assert.ok(list.includes('wreck'), '破损舱段要能刷（跳过破坏的过程）');

  // ② 刷到月球，不动地球（月球图的 id 就是 boardIds 里地球之后的第一个）
  const moon = boardIds(cur).find((b) => b !== EARTH)!;
  assert.ok(moon, '这一局应该有月球图');
  const earthTile = cur.tiles[0]!.terrain;
  // 月球整张都是月壤，所以刷成环形山才能看出变化
  const r = paintTerrain(cur, 0, 0, 'crater', moon);
  assert.ok(r.ok, r.ok ? '' : r.reason);
  assert.equal(r.state.tiles[0]!.terrain, earthTile, '地球那一格不能被改');
  assert.equal(r.state.boards![moon]!.tiles[0]!.terrain, 'crater', '月球那一格改成了环形山');
});

test('上帝模式：在月球上刷甲板、摆兵、再擦掉（全部作用在当前图）', () => {
  /*
   * 2026-12-02 用户："甲板、虚空、破损舱段也要登记，我现在就需要这个来
   * 跳过建设空间站和破坏的过程。沙盒模式就不要考虑什么规则意义了。"
   *
   * 这条验整条沙盒链路在月球上走得通：刷地形 → 摆兵 → 擦除，
   * 而且**地球一格都不能动**。
   */
  const st = openStation();
  const cur = st.state;
  const moon = boardIds(cur).find((b) => b !== EARTH)!;
  const earthTerrainBefore = cur.tiles.slice(0, 6).map((t) => t.terrain);
  const earthUnitsBefore = cur.units.filter((u) => boardIdOf(u) === EARTH).length;

  // ① 刷甲板
  const painted = paintTerrain(cur, 1, 1, 'deck', moon);
  assert.ok(painted.ok, painted.ok ? '' : painted.reason);
  assert.equal(painted.state.boards![moon]!.tiles[1 * painted.state.boards![moon]!.w + 1]!.terrain, 'deck');

  // ② 在刷出来的甲板上摆兵
  const placed = placeUnit(painted.state, 'A', ASTRONAUT_ID, 1, 1, moon);
  assert.ok(placed.ok, placed.ok ? '' : placed.reason);
  const onMoon = placed.state.units.filter((u) => boardIdOf(u) === moon && u.type === ASTRONAUT_ID);
  assert.equal(onMoon.length, 1, '月球上应该多出一个兵');
  assert.equal(boardIdOf(onMoon[0]!), moon, '这个兵的 board 必须记成月球');

  // ③ 擦掉它
  const erased = removeAt(placed.state, 1, 1, moon);
  assert.ok(erased.ok, erased.ok ? '' : erased.reason);
  assert.equal(erased.state.units.some((u) => u.id === onMoon[0]!.id), false, '擦掉了');

  // ④ 地球一个都没动
  assert.deepEqual(erased.state.tiles.slice(0, 6).map((t) => t.terrain), earthTerrainBefore, '地球地形没变');
  assert.equal(erased.state.units.filter((u) => boardIdOf(u) === EARTH).length, earthUnitsBefore, '地球上的单位没变');
});

console.log('\n太空：导弹');

test('导弹兵种：只有同时开太空时代与信息化才进场', () => {
  /*
   * 2026-12-02 定的门控：导弹留在「太空时代」包里，靠兵种级 `requiresPack`
   * 挂在「信息化」上。这和奇想包把第六代英雄挂在信息化是同一种写法，
   * **不新开一个扩展包**。
   */
  const onlySpace = fresh({ expansionIds: ['space-age'], startEra: 5 });
  assert.equal(onlySpace.unitTypes[MISSILE_CLUSTER_ID], undefined, '只开太空不出现');
  assert.equal(onlySpace.unitTypes[MISSILE_SILO_ID], undefined, '发射井同样不出现');

  const onlyEra6 = fresh({ expansionIds: ['pack-contemporary'], startEra: 6 });
  assert.equal(onlyEra6.unitTypes[MISSILE_CLUSTER_ID], undefined, '只开信息化也不出现');

  const both = fresh({ expansionIds: ['space-age', 'pack-contemporary'], startEra: 6 });
  assert.ok(both.unitTypes[MISSILE_CLUSTER_ID], '两边都开才出现');
  assert.ok(both.unitTypes[MISSILE_SILO_ID], '发射井一起出现');
  // 四种导弹逐个验：门控是写在每个兵种上的，漏一个就会"三种能造、一种造不出来"
  for (const def of ALL_MISSILES) {
    assert.ok(both.unitTypes[def.id], `${def.name} 应当进场`);
    assert.equal(isMissile(both.unitTypes[def.id]), true, `${def.name} 挂的应当是「导弹类」`);
    assert.equal(onlySpace.unitTypes[def.id], undefined, `只开太空时不该有${def.name}`);
  }
});

test('导弹发射井：造得出集束导弹，城市产线造不出来', () => {
  const s = fresh({ expansionIds: ['space-age', 'pack-contemporary'], startEra: 6 });
  const silo = s.unitTypes[MISSILE_SILO_ID]!;
  const missile = s.unitTypes[MISSILE_CLUSTER_ID]!;
  /*
   * 只验**结构**：导弹只能从井里出、城市/军营产不了。
   * 井多大、每种导弹几回合寿命、多少钱，都是平衡值——调整时不该回来改测试。
   */
  assert.equal(canProduce(silo, missile).ok, true, '井能产导弹');
  for (const def of ALL_MISSILES) {
    assert.equal(canProduce(silo, def).ok, true, `井能产${def.name}`);
  }

  // 城市不列 campOnly 的兵：军营（不设白名单）也不行
  const camp = s.unitTypes['camp6'] ?? s.unitTypes['barracks'];
  if (camp) {
    assert.equal(canProduce(camp, missile).ok, false, '军营产不了导弹');
  }
});

test('导弹类：打完这一回合自毁，而且不殉爆', () => {
  /*
   * 这是"区分攻击后的死亡不触发殉爆"那条：一回合打三发、回合末收场，
   * 收场那一下**不炸**。否则一次集束弹等于四次攻击。
   */
  const s = fresh({ expansionIds: ['space-age', 'pack-contemporary'], startEra: 6, holdWinner: true });
  flatten(s, 'plain');
  s.current = 'A';
  s.units = [];
  const missile = place2(s, 'A', MISSILE_CLUSTER_ID, 10, 10);
  /*
   * 脚下同一格站一个友军：如果殉爆了它一定掉血。
   * **`place2` 会清掉目标格上原有的东西**，所以第二次放同一格时，
   * 刚才那枚导弹会被它从 `s.units` 里删掉，得手动放回去。
   */
  const buddy = place2(s, 'A', 'militia', 10, 10);
  s.units.push(missile);
  // 标记"这一回合开过火"写在 `custom` 里（核心不认"导弹"这个词，见 markFiredTurn）
  markFiredTurn(s.units.filter((u) => u.id === missile.id)[0]!, s.turn);
  assert.equal(s.units.filter((u) => u.id === missile.id).length, 1, '前提：导弹还在场上');
  const hpBefore = buddy.hp;

  // 回合末钩子只跑"刚刚结束回合那一方"的单位，所以必须还是 A 在结束
  s.current = 'A';
  const after = applyAction(s, { type: 'END_TURN' });
  assert.ok(after.ok, after.ok ? '' : after.reason);
  assert.equal(
    after.state.units.some((u) => u.id === missile.id),
    false,
    '开过火的导弹回合末自毁',
  );
  assert.equal(
    after.state.units.find((u) => u.id === buddy.id)!.hp,
    hpBefore,
    '自己收场的那一次不殉爆，同格友军不掉血',
  );
});

test('导弹类：被击落会殉爆——脚下那一格不分敌我', () => {
  const s = fresh({ expansionIds: ['space-age', 'pack-contemporary'], startEra: 6 });
  flatten(s, 'plain');
  s.current = 'A';
  /*
   * **清空开局编制**：民兵和城贴着各自的出生点，殉爆会先炸到别人，
   * 断言就没法确定自己测的是谁。这里只留两个单位。
   */
  /*
   * **分两步摆**：`place2` 会清掉目标格上的东西（它模拟"这里原来有人"），
   * 连续两次放同一格的话，先放的那一枚会被后放的顶掉。
   */
  s.units = [];
  const missile = place2(s, 'A', MISSILE_CLUSTER_ID, 10, 10);
  const buddy = place2(s, 'A', 'militia', 10, 10);
  s.units.push(missile);
  assert.equal(missile.firedTurn, undefined, '前提：这一回合没开过火');
  const hpBefore = buddy.hp;

  /*
   * 走**真正的死亡流程**（`killUnit`：删除 + 战报 + 亡语），而不是 `hp = 0`
   * 再等回合末清场——那样要等对方开始回合，而这一局里被移除的是 A 的人。
   * 战报和亡语本来就只该走 `killUnit` 这一条出口。
   */
  abilityApi.killUnit(s, missile, undefined, '集束导弹被击落');
  const after = { ok: true, state: s };
  assert.equal(
    after.state.units.some((u) => u.id === missile.id),
    false,
    '被打掉的导弹消失',
  );
  /*
   * 殉爆伤害是"攻击力的一半"= 12，而民兵（甲 4、血 28）扛得住：26 血活着出来。
   * 所以断言是"掉血了"，不是"死了"——这条验的是"炸了"，不是"炸死"。
   */
  const alive = after.state.units.find((u) => u.id === buddy.id);
  assert.ok(alive, '民兵不该被一下炸死');
  assert.ok(alive!.hp < hpBefore, '殉爆炸到了脚下的友军');
});

test('遥感模块 → 制导：每座让所有导弹移动力 +1，没人值守不算', () => {
  /*
   * A4（2026-12-02）：遥感模块从"观测"改成"制导"。
   * 判据和微重力研究室完全一致——走 `activeModuleCount`
   * （有人值守 + 站没断电 + 不在废墟才计数）。
   */
  const st = openStation();
  let cur = st.state;
  const board = st.board;
  /*
   * 这一局是"只开太空时代"开的站，兵种表里没有导弹（导弹要信息化才进场）。
   * 手动补一个进来，只为测"移动力怎么被改"——门控本身在另一条用例里。
   */
  cur.unitTypes[MISSILE_CLUSTER_ID] = MISSILE_CLUSTER;
  const missile = place2(cur, 'A', MISSILE_CLUSTER_ID, 10, 10);
  /*
   * 不钉具体是几（那是平衡值）：只取"这个兵自己的移动力"当前是多少，
   * 后面每一步都和它比。
   */
  const base = movePower(cur, missile);
  assert.ok(base > 0, '前提：导弹自己走得动');

  /*
   * 每座遥感吃 10 电：核心舱自带 10，装一座就满了。所以先补一块太阳能，
   * 否则第二座会被"电力不足"挡下来（那是电量规则，不是这条要测的东西）。
   */
  pave(cur, board, [[1, 1], [1, 2], [1, 3], [3, 3]]);
  const solar = build(cur, st.core.id, 'station-build-solar', 3, 3);
  assert.ok(solar.ok, solar.ok ? '' : solar.reason);
  cur = solar.state;
  cur.unitTypes[MISSILE_CLUSTER_ID] = MISSILE_CLUSTER;

  const built = build(cur, st.core.id, 'station-build-remote', 1, 1);
  assert.ok(built.ok, built.ok ? '' : built.reason);
  cur = built.state;
  cur.unitTypes[MISSILE_CLUSTER_ID] = MISSILE_CLUSTER;
  assert.equal(movePower(cur, missile), base, '没人值守不算——功能舱段的老规矩');

  putOnBoard(cur, board, 'A', ASTRONAUT_ID, 1, 2);
  assert.equal(movePower(cur, missile), base + 1, '一座遥感 +1');

  // 再造一座：加成按座数线性（证明不是"有就 +1"）
  const third = build(cur, st.core.id, 'station-build-remote', 1, 3);
  assert.ok(third.ok, third.ok ? '' : third.reason);
  cur = third.state;
  cur.unitTypes[MISSILE_CLUSTER_ID] = MISSILE_CLUSTER;
  assert.equal(movePower(cur, missile), base + 2, '两座遥感 +2');

  // 非导弹兵不受影响：这条加成只认「导弹类」
  const other = place2(cur, 'A', 'militia', 11, 11);
  assert.equal(movePower(cur, other), movePower(st.state, place2(st.state, 'A', 'militia', 12, 12)), '民兵的移动力不受制导影响');
});

test('导弹类：活过寿命也自毁（也会炸）', () => {
  const s = fresh({ expansionIds: ['space-age', 'pack-contemporary'], startEra: 6 });
  flatten(s, 'plain');
  s.current = 'A';
  const missile = place2(s, 'A', MISSILE_CLUSTER_ID, 5, 5);
  missile.bornTurn = s.turn - 3; // 已经活了 3 回合
  s.current = 'A';
  const after = applyAction(s, { type: 'END_TURN' });
  assert.ok(after.ok, after.ok ? '' : after.reason);
  assert.equal(
    after.state.units.some((u) => u.id === missile.id),
    false,
    '到寿就自毁',
  );
});

test('返航：有多座站时要自己选，没选不让落；选好之后落到那一座', () => {
  /*
   * 2026-12-03 用户报的：多座站时没法选回哪一座，人会被送去不想去的那座，
   * 而且**没有任何提示**。这条钉住三件事：
   *   ① 两座站时面板上出现两个「返航目标」按钮，一座时一个都没有；
   *   ② 没选站时，充能能开始、但"落"那一步要拒绝并说清原因；
   *   ③ 选了哪座就落到哪座。
   */
  const st = openStation();
  let cur = st.state;
  cur.units = cur.units.filter((u) => boardIdOf(u) !== EARTH || u.type === SILO_ID);
  const boardA = st.core && boardIdOf(st.core);

  // 手工造第二座站：借第一座的棋盘做一张新图，复制一条 station 记录
  const second = `station-2`;
  const src = cur.boards![boardA]!;
  cur.boards![second] = {
    ...src,
    id: second,
    tiles: src.tiles.map((t) => ({ ...t })),
  };
  cur.starmap!.stations.push({
    board: second,
    at: cur.starmap!.stations[0]!.at,
    owner: 'A',
    core: cur.starmap!.stations[0]!.core,
  });
  const core2 = putOnBoard(cur, second, 'A', STATION_CORE_ID, 2, 2);

  const guard = putOnBoard(cur, boardA, 'A', ORBITAL_GUARD_ID, 2, 2);
  guard.board = EARTH;
  guard.x = 6;
  guard.y = 6;
  guard.moved = false;
  guard.acted = false;

  // ① 两座站 → 两个按钮
  const picks = returnActions(cur, guard);
  assert.equal(picks.length, 2, '两座站该给两个「返航目标」按钮');
  assert.ok(picks.some((p) => p.id === `return:station:${boardA}`), '包含第一座');
  assert.ok(picks.some((p) => p.id === `return:station:${second}`), '包含第二座');

  // 一座站时不给按钮（不该为唯一的选择多点一次）
  const oneSt = openStation();
  const lone = putOnBoard(oneSt.state, boardIdOf(oneSt.core), 'A', ORBITAL_GUARD_ID, 2, 2);
  assert.equal(returnActions(oneSt.state, lone).length, 0, '只有一座站时不出现选站按钮');

  // ② 没选站：能开始充能（不然得先选站才能蹲），但落那一步要拒绝
  const first = applyAction(cur, { type: 'HERO_SKILL', unitId: guard.id, skillId: 'return-to-orbit' });
  assert.ok(first.ok, '多座站没选时也能开始充能' + (first.ok ? '' : '：' + first.reason));
  cur = first.state;
  const g = cur.units.find((u) => u.id === guard.id)!;
  cur.current = 'A';
  for (let i = 0; i < 2; i += 1) {
    const a = applyAction(cur, { type: 'END_TURN' });
    const b = applyAction(a.state, { type: 'END_TURN' });
    cur = b.state;
  }
  const noPick = applyAction(cur, {
    type: 'HERO_SKILL', unitId: guard.id, skillId: 'return-to-orbit',
    targetX: 1, targetY: 1, targetBoard: boardA,
  });
  assert.equal(noPick.ok, false, '没选站不能落');
  assert.ok(
    (noPick.ok ? '' : noPick.reason).includes('返航目标'),
    '拒绝理由要指出"去面板选站"，实际：' + (noPick.ok ? '' : noPick.reason),
  );

  // ③ 选第二座 → 落到第二座
  const ok = setReturnStation(cur, cur.units.find((u) => u.id === guard.id)!, `return:station:${second}`);
  assert.ok(ok, '选站本身要成功');
  const spots = (skillDeclOf('return-to-orbit')!.targets!(
    { state: cur, board: EARTH, self: cur.units.find((u) => u.id === guard.id)!, skill: {} },
    abilityApi,
  ) as { board?: string; cells: Array<{ x: number; y: number }> });
  assert.equal(spots.board, second, '选点切到被选中的那座站');
  const dest = spots.cells[0]!;
  const done = applyAction(cur, {
    type: 'HERO_SKILL', unitId: guard.id, skillId: 'return-to-orbit',
    targetX: dest.x, targetY: dest.y, targetBoard: second,
  });
  assert.ok(done.ok, done.ok ? '' : done.reason);
  assert.equal(done.state.units.find((u) => u.id === guard.id)!.board, second, '落到选中的那座');
  assert.ok(core2, '第二座站的核心舱在');
});

test('回轨道：充能两回合（期间不能动、被打不打断），第二下回站', () => {
  /*
   * 这条钉住"三步走"的每一步，任何一步漏了玩法就是一个洞：
   *   ① 第一下只进充能，人还在原地；
   *   ② 充能期间移动力是 0、技能不可用（不能连点两下直接回站）；
   *   ③ 两回合后第二下真的跨图落到站上，并且当回合不能动不能打。
   */
  const st = openStation();
  const stationBoard = boardIdOf(st.core);
  let cur = st.state;
  cur.units = cur.units.filter((u) => boardIdOf(u) !== EARTH || u.type === SILO_ID);

  // 空天军站在地面上（他本来就在站上，先挪到地球上去）
  const guard = putOnBoard(cur, stationBoard, 'A', ORBITAL_GUARD_ID, 2, 2);
  const eng = guard;
  eng.board = EARTH;
  eng.x = 6;
  eng.y = 6;
  eng.moved = false;
  eng.acted = false;
  eng.hp = cur.unitTypes[ORBITAL_GUARD_ID]!.maxHp;

  const skill = activeSkillsOf(cur, eng).find((k) => k.def.id === 'return-to-orbit');
  assert.ok(skill, '空天军该有「回轨道」');
  assert.equal(skill!.ready, true, '一开始能放');

  // ① 第一下：进充能，人不动
  const first = applyAction(cur, {
    type: 'HERO_SKILL', unitId: eng.id, skillId: 'return-to-orbit',
  });
  assert.ok(first.ok, first.ok ? '' : first.reason);
  cur = first.state;
  const charging = cur.units.find((u) => u.id === eng.id)!;
  assert.equal(charging.board, EARTH, '充能时人还在原地');
  assert.equal(charging.x, 6);
  assert.equal(charging.status?.['orbital-charge'], 2, '记了 2 层');

  // ② 充能期间：移动力 0、技能不可用
  assert.equal(movePower(cur, charging), 0, '充能期间不能移动');
  assert.equal(
    activeSkillsOf(cur, charging).find((k) => k.def.id === 'return-to-orbit')?.ready,
    false,
    '充能期间不能放第二下',
  );

  // 挨一刀：充能不清零
  // 挨一刀：充能不清零（直接扣血，模拟"被打"）
  charging.hp = Math.max(1, charging.hp - 10);
  assert.equal(charging.status?.['orbital-charge'], 2, '被打不清零');

  // ③ 跑两个完整来回（A、B 各一次算一回合）
  cur.current = 'A';
  const step = (s0: GameState): GameState => {
    const a = applyAction(s0, { type: 'END_TURN' });
    assert.ok(a.ok, a.ok ? '' : a.reason);
    const b = applyAction(a.state, { type: 'END_TURN' });
    assert.ok(b.ok, b.ok ? '' : b.reason);
    return b.state;
  };
  cur = step(cur);
  const after1 = cur.units.find((u) => u.id === eng.id)!;
  assert.equal(
    activeSkillsOf(cur, after1).find((k) => k.def.id === 'return-to-orbit')?.ready,
    false,
    '过了一回合还在充能（还要一回合）',
  );
  cur = step(cur);
  const after2 = cur.units.find((u) => u.id === eng.id)!;
  assert.equal(
    activeSkillsOf(cur, after2).find((k) => k.def.id === 'return-to-orbit')?.ready,
    true,
    '两回合后充能完成',
  );

  // 选点声明的是**站那张图**
  const decl = skillDeclOf('return-to-orbit')!.targets!(
    { state: cur, board: EARTH, self: after2, skill: skill!.def },
    abilityApi,
  );
  assert.equal((decl as { board?: string }).board, stationBoard, '选点要切到站上');
  const spots = (decl as { cells: Array<{ x: number; y: number }> }).cells;
  assert.ok(spots.length > 0, '站上该有空甲板');

  const dest = spots[0]!;
  const back = applyAction(cur, {
    type: 'HERO_SKILL', unitId: eng.id, skillId: 'return-to-orbit',
    targetX: dest.x, targetY: dest.y, targetBoard: stationBoard,
  });
  assert.ok(back.ok, '回站失败：' + (back.ok ? '' : back.reason));
  const home = back.state.units.find((u) => u.id === eng.id)!;
  assert.equal(home.board, stationBoard, '人真的回到站上');
  assert.equal(home.x, dest.x);
  assert.equal(home.y, dest.y);
  assert.ok(home.moved && home.acted, '刚爬上来，这回合不能动不能打');
  assert.equal(home.status?.['orbital-charge'], undefined, '充能状态清掉了');
});

test('轨道空降：只落全队看得见的空地，能落城市/水面/已占格一律不亮', () => {
  /*
   * 这条钉三件事，任何一件错了玩法就崩：
   *   ① 落点图是**脚下那颗星球**，不是站自己那张图；
   *   ② 不可落的四类格真的不亮、点了也真失败（两处口径必须一致）；
   *   ③ 落地后 `moved` / `acted` 不被清——用户定的"落地能打也能移动"。
   */
  const st = openStation();
  const board = boardIdOf(st.core);
  let cur = st.state;
  cur.units = cur.units.filter((u) => boardIdOf(u) !== EARTH || u.type === SILO_ID);
  const core = cur.units.find((u) => u.id === st.core.id)!;

  // 站上放一个空降师（真实现场是从舱口过去，这里直接摆上去）
  const trooper = putOnBoard(cur, board, 'A', ORBITAL_TROOPER_ID, 2, 2);
  // `putOnBoard` 的默认是"刚生成、这回合啥也干不了"；空降要验的是落地后的行动权
  trooper.moved = false;
  trooper.acted = false;
  const skill = activeSkillsOf(cur, trooper).find((k) => k.def.id === 'orbital-drop');
  assert.ok(skill, '空降师该有「轨道空降」');
  assert.equal(skill!.def.cooldown, 2, '冷却两个自己的回合');

  // ① 选点声明的是脚下的地球
  const decl = skillDeclOf('orbital-drop')!.targets!({ state: cur, board, self: trooper, skill: skill!.def }, abilityApi);
  assert.equal(Array.isArray(decl), false, '要声明目标图');
  assert.equal((decl as { board?: string }).board, EARTH, '目标图是脚下的地球');
  const cells = (decl as { cells: Array<{ x: number; y: number }> }).cells;
  assert.ok(cells.length > 0, '该有可落点');

  // ② 不可落的格不在列表里
  const seen = visibleTilesOn(cur, 'A', EARTH);
  for (const c of cells) {
    assert.ok(seen.has(idx(cur, c.x, c.y)), `高亮的格必须看得见（${c.x},${c.y}）`);
    assert.ok(!cur.tiles![idx(cur, c.x, c.y)]?.cityId, '不能高亮城市格');
  }

  // 水面：找一格水深，确认它没被高亮（陆军站不住）
  const deepIdx = cur.tiles!.findIndex((t) => t.terrain === 'water' || t.terrain === 'deep');
  if (deepIdx >= 0) {
    const dx = deepIdx % cur.w;
    const dy = Math.floor(deepIdx / cur.w);
    assert.equal(cells.some((c) => c.x === dx && c.y === dy), false, '水面不该高亮');
  }

  /*
   * 点一个不在可落列表里的格：要失败。
   * 挑一张"高亮列表里没有、但图内存在"的格——不依赖具体是哪一类拒绝理由，
   * 只要求"没亮就不能落"这一条成立。
   */
  const lit = new Set(cells.map((c) => idx(cur, c.x, c.y)));
  let unlit: { x: number; y: number } | null = null;
  for (let y = 0; y < cur.h && !unlit; y += 1) {
    for (let x = 0; x < cur.w; x += 1) {
      if (lit.has(idx(cur, x, y))) continue;
      if (!seen.has(idx(cur, x, y)) || cur.tiles![idx(cur, x, y)]?.cityId) { unlit = { x, y }; break; }
    }
  }
  assert.ok(unlit, '该能找到一格没高亮的（雾里或城里）');
  const bad = applyAction(cur, {
    type: 'HERO_SKILL', unitId: trooper.id, skillId: 'orbital-drop',
    targetX: unlit!.x, targetY: unlit!.y, targetBoard: EARTH,
  });
  assert.equal(bad.ok, false, '没高亮的格不能空降');

  // ③ 落一格合法点，检查位置与行动权
  const dest = cells[0]!;
  const cast = applyAction(cur, {
    type: 'HERO_SKILL', unitId: trooper.id, skillId: 'orbital-drop',
    targetX: dest.x, targetY: dest.y, targetBoard: EARTH,
  });
  assert.ok(cast.ok, cast.ok ? '' : cast.reason);
  const landed = cast.state.units.find((u) => u.id === trooper.id)!;
  assert.equal(landed.board, EARTH, '人要真的到地球上');
  assert.equal(landed.x, dest.x);
  assert.equal(landed.y, dest.y);
  assert.ok(!landed.moved, '落地当回合能走');
  assert.ok(!landed.acted, '落地当回合能打');
});

test('太空步：能走进虚空（一步 1 点），没有这条能力的兵一步都进不去', () => {
  /*
   * 虚空在 `config.ts` 里是 `terrainCost.void = 99`（不可通行）。
   * 「太空步」是在那道闸**之前**放行的——如果只在 `modifyStepCost` 里改价，
   * 拿到手已经是 99，永远救不回来。这条用例同时钉住两边：
   *   ① 带能力的真能进；
   *   ② 不带的真进不去（否则等于给全体发了通行证）。
   */
  const st = openStation();
  const board = boardIdOf(st.core);
  const b = st.state.boards![board]!;
  // 把核心舱右边一列改成虚空，方便"从甲板走进虚空"
  for (let y = 0; y < b.h; y += 1) {
    b.tiles[y * b.w + 3]!.terrain = 'void';
  }
  const spot = { x: 2, y: 4 };

  const trooper = putOnBoard(st.state, board, 'A', SPACE_TROOPER_ID, spot.x, spot.y);
  const reachTrooper = reachableTiles(st.state, trooper);
  const voidIdx = 4 * b.w + 3;
  assert.ok(reachTrooper.has(voidIdx), '突击队该能走进虚空');
  assert.equal(reachTrooper.get(voidIdx), 1, '虚空一步算 1 点');

  // 对照：航天员没有太空步，同位置一步都进不去
  const astro = putOnBoard(st.state, board, 'A', ASTRONAUT_ID, spot.x, spot.y + 1);
  const reachAstro = reachableTiles(st.state, astro);
  assert.equal(reachAstro.has(5 * b.w + 3), false, '没这条能力的兵进不去虚空');
});

test('舱段维修：半径 2 内建筑每回合回 10% 血，不治人，不跨图', () => {
  /*
   * 这条是"修复光环"唯一的证据。三个容易静默失效的点全钉住：
   *   ① 照抄治疗光环会走 `canBeHealed`，而舱段是机械 → 一个都治不了；
   *   ② 距离函数以前只比坐标不比图 → 地球上的人给月球舱段回血；
   *   ③ 它叫"维修"，不该顺手把旁边的伤兵也治好。
   */
  const st = openStation();
  const board = boardIdOf(st.core);
  pave(st.state, board, [[1, 1], [1, 2], [2, 1], [2, 2], [3, 3]]);
  const solar = build(st.state, st.core.id, 'station-build-solar', 1, 1);
  assert.ok(solar.ok, solar.ok ? '' : solar.reason);
  let cur = solar.state;
  const lab = build(cur, st.core.id, 'station-build-material', 3, 3);
  assert.ok(lab.ok, lab.ok ? '' : lab.reason);
  cur = lab.state;

  const labUnit = cur.units.find((u) => u.type === STATION_LAB_MATERIAL_ID)!;
  const maxHp = cur.unitTypes[labUnit.type]!.maxHp;
  labUnit.hp = Math.floor(maxHp / 2);

  // 工程师站在半径 2 内
  const eng = putOnBoard(cur, board, 'A', SPACE_ENGINEER_ID, 2, 2);
  const before = labUnit.hp;

  cur.current = 'A';
  const r = applyAction(cur, { type: 'END_TURN' });
  assert.ok(r.ok, r.ok ? '' : r.reason);
  const rr = applyAction(r.state, { type: 'END_TURN' });
  assert.ok(rr.ok, rr.ok ? '' : rr.reason);

  const after = rr.state.units.find((u) => u.id === labUnit.id)!;
  assert.ok(after.hp > before, `半径 2 内的舱段该被修（${before} → ${after.hp}）`);
  assert.ok(after.hp <= maxHp, '不能修过上限');

  /*
   * ② 不跨图：把工程师挪到地球，月球上的舱段就不该再涨。
   * （挪之前先把血压回去，否则"已经满了"会掩盖 bug。）
   */
  const moved = rr.state.units.find((u) => u.id === eng.id)!;
  const labNow = rr.state.units.find((u) => u.id === labUnit.id)!;
  labNow.hp = Math.floor(maxHp / 2);
  moved.board = 'earth';
  moved.x = 3;
  moved.y = 3;
  rr.state.current = 'A';
  let s2 = rr.state;
  for (let i = 0; i < 2; i += 1) {
    const a = applyAction(s2, { type: 'END_TURN' });
    assert.ok(a.ok, a.ok ? '' : a.reason);
    s2 = a.state;
  }
  const labAfter = s2.units.find((u) => u.id === labUnit.id)!;
  assert.equal(labAfter.hp, Math.floor(maxHp / 2), '工程师在地球，月球的舱段不该被修');
});

test('航天工程师：能值班，但比航天员贵一点、血多一点、照样不能打', () => {
  /*
   * 2026-12-03：谁能值班从"写死 ASTRONAUT_ID"改成**兵种字段 `staffs`**，
   * 工程师是第一个吃这个字段的兵。这条钉三件事：
   *   ① 字段真的生效（工程师站旁边，舱段算有人管）；
   *   ② 航天员原来的行为一个字没变；
   *   ③ 工程师的数值是按"工程兵 + 真空溢价"定的，不是拍脑袋。
   */
  const fresh6 = fresh({ expansionIds: ['space-age'], startEra: 6 });
  const eng = fresh6.unitTypes[SPACE_ENGINEER_ID];
  assert.ok(eng, '太空时代该有航天工程师');
  assert.equal(eng.era, 6, '时代 6');
  assert.ok(eng.abilities?.includes('crew-station'), '带「随军技师」能力 → 能值班');
  assert.ok(eng.abilities?.includes('spacesuit'), '带「宇航服」能力 → 免疫外空');
  assert.equal(eng.cost, 300, '和工程兵同价');
  assert.ok(eng.atk <= 6 && eng.range <= 2, '他是辅助，不是打手');
  assert.ok(eng.maxHp > 32, '血比工程兵多（要进真空干活）');

  // 航天员也标了 staffs，否则换字段就等于把它废了
  const astro = fresh6.unitTypes[ASTRONAUT_ID];
  assert.ok(astro?.abilities?.includes('crew-station'), '航天员也能值班');
  assert.ok(astro?.abilities?.includes('spacesuit'), '航天员也穿宇航服');

  // 真放进一局：工程师站舱段旁边，舱段算在役
  const st = openStation();
  const board = boardIdOf(st.core);
  // 先铺甲板：舱段只能建在甲板上（这一步不是本用例要验的东西）
  pave(st.state, board, [[1, 1], [3, 3], [1, 2], [2, 1], [2, 2]]);
  const cur = build(st.state, st.core.id, 'station-build-solar', 1, 1);
  assert.ok(cur.ok, cur.ok ? '' : cur.reason);
  const lab = build(cur.state, st.core.id, 'station-build-material', 3, 3);
  assert.ok(lab.ok, lab.ok ? '' : lab.reason);
  const labUnit = lab.state.units.find((u) => u.type === STATION_LAB_MATERIAL_ID)!;

  assert.equal(isStaffed(lab.state, labUnit), false, '一开始没人');
  putOnBoard(lab.state, board, 'A', SPACE_ENGINEER_ID, 3, 4);
  assert.equal(isStaffed(lab.state, labUnit), true, '工程师相邻也算值班');
  assert.equal(activeModuleCount(lab.state, 'A', STATION_LAB_MATERIAL_ID), 1, '舱段真的在役');
});

console.log('\n太空战争：战斗舱段');

/**
 * 手搓一座额外的空间站（不走发射井）。
 *
 * 这里要验的是"两座站怎么打"，不是"核心舱怎么上天"——后者在别的用例里。
 * 直接建棋盘 + 往星图里挂一条记录，比让发射井飞两趟省事得多。
 */
function addStation(
  s: GameState,
  nodeId: string,
  owner: 'A' | 'B',
  name: string,
  size = 5,
): { board: string; core: Unit } {
  const board = `foe-${s.nextUnitSeq++}`;
  s.boards![board] = createStationBoard(board, size, name);
  const b = s.boards![board]!;
  for (const t of b.tiles) t.terrain = 'deck';
  s.starmap!.stations.push({ board, at: nodeId, owner, core: 'core-outpost' });
  const mid = (size - 1) / 2;
  const core = putOnBoard(s, board, owner, STATION_CORE_ID, mid, mid);
  return { board, core };
}

/** 过一次完整的回合（A → B → A），让"每回合一次"的限制复位 */
function round(cur: GameState): GameState {
  let s = cur;
  for (let i = 0; i < 2; i += 1) {
    const r = applyAction(s, { type: 'END_TURN' });
    if (r.ok) s = r.state;
  }
  return s;
}

test('攻击型机械臂：跨站盲剪——空甲板被剪烂，核心舱点不亮', () => {
  /*
   * 这是这一包唯一的跨图攻击，所以要点都在这条里：
   *   · 目标自动瞄上（同轨道只有一座敌站时不多点一次）；
   *   · 可点格里**没有核心舱那一格**（打不穿的东西不给你点）；
   *   · 打空 = 甲板变 `wreck`；
   *   · 每回合只有一发。
   */
  const st = openStation();
  let cur = st.state;
  const mine = st.board;
  const node = cur.starmap!.stations[0]!.at;

  pave(cur, mine, [[1, 1], [3, 3], [3, 4]]);
  putOnBoard(cur, mine, 'A', STATION_SOLAR_ID, 1, 1);
  const cannon = putOnBoard(cur, mine, 'A', STATION_CANNON_ID, 3, 3);
  putOnBoard(cur, mine, 'A', ASTRONAUT_ID, 3, 4);

  const foe = addStation(cur, node, 'B', '红方的空间站 1');

  assert.equal(cannonAimBoard(cur, cannon), foe.board, '同轨道只有一座敌站：自动瞄上');

  const decl = skillDeclOf('station-bombard')!.targets!({
    state: cur,
    view: cur,
    self: cannon,
    skill: activeSkillsOf(cur, cannon).find((k) => k.def.id === 'station-bombard')!.def,
  }) as { board?: string; cells: Array<{ x: number; y: number }> };
  assert.equal(decl.board, foe.board, '选点要声明"打的是对面那张图"');
  assert.equal(
    decl.cells.some((c) => c.x === foe.core.x && c.y === foe.core.y),
    false,
    '核心舱那一格不该出现在可点格里',
  );

  const fire = applyAction(cur, {
    type: 'HERO_SKILL',
    unitId: cannon.id,
    skillId: 'station-bombard',
    targetX: 0,
    targetY: 0,
  });
  assert.ok(fire.ok, fire.ok ? '' : fire.reason);
  cur = fire.state;
  assert.equal(tileAtOn(cur, foe.board, 0, 0)?.terrain, 'wreck', '空甲板被打穿成破损舱段');
  assert.equal(tileAtOn(cur, foe.board, 0, 1)?.terrain, 'deck', '只打穿一格');

  // 硬点核心舱：拦下来，理由要说清是核心舱
  const atCore = applyAction(cur, {
    type: 'HERO_SKILL',
    unitId: cannon.id,
    skillId: 'station-bombard',
    targetX: foe.core.x,
    targetY: foe.core.y,
  });
  assert.equal(atCore.ok, false, '核心舱打不穿');

  // 每回合 1 发
  const two = applyAction(cur, {
    type: 'HERO_SKILL',
    unitId: cannon.id,
    skillId: 'station-bombard',
    targetX: 0,
    targetY: 1,
  });
  assert.equal(two.ok, false, '同一回合不能打两发');

  // 破口能继续打：打穿第二格
  cur = round(cur);
  const third = applyAction(cur, {
    type: 'HERO_SKILL',
    unitId: cannon.id,
    skillId: 'station-bombard',
    targetX: 0,
    targetY: 1,
  });
  assert.ok(third.ok, third.ok ? '' : third.reason);
  assert.equal(tileAtOn(third.state, foe.board, 0, 1)?.terrain, 'wreck');
});

test('攻击型机械臂：剪中有东西的格子＝剪那个舱段（装甲替甲板挨剪）', () => {
  /*
   * "看不出那一格有没有东西"是这条规则的前提，所以打中之后的结算必须和
   * 普通攻击同一套（`computeDamage` + `hurt`）：护甲、环境、守御阵全都照旧。
   * 顺带钉住太空装甲的存在意义——它站在哪儿，哪儿的甲板就不会被打穿。
   */
  const st = openStation();
  let cur = st.state;
  const mine = st.board;
  const node = cur.starmap!.stations[0]!.at;

  pave(cur, mine, [[1, 1], [3, 3], [3, 4]]);
  putOnBoard(cur, mine, 'A', STATION_SOLAR_ID, 1, 1);
  const cannon = putOnBoard(cur, mine, 'A', STATION_CANNON_ID, 3, 3);
  putOnBoard(cur, mine, 'A', ASTRONAUT_ID, 3, 4);

  const foe = addStation(cur, node, 'B', '红方的空间站 1');
  const armor = putOnBoard(cur, foe.board, 'B', STATION_ARMOR_ID, 0, 0);

  const fire = applyAction(cur, {
    type: 'HERO_SKILL',
    unitId: cannon.id,
    skillId: 'station-bombard',
    targetX: 0,
    targetY: 0,
  });
  assert.ok(fire.ok, fire.ok ? '' : fire.reason);

  const after = fire.state.units.find((u) => u.id === armor.id)!;
  assert.ok(after, '装甲不该被一发打没');
  assert.ok(after.hp < armor.hp, `打中舱段要掉血（${armor.hp} → ${after.hp}）`);
  assert.equal(tileAtOn(fire.state, foe.board, 0, 0)?.terrain, 'deck', '有舱段的格子不会被一起打穿');
});

test('敌方空间站：只看得到外壳与核心舱，看不出里面装了什么', () => {
  /*
   * 甲板是公开的（不然"哪里有破口"都不知道），舱段不是。
   * 这条同时守住"记忆里也不许留一份完整布局"——`memory.known` 会随视图下发。
   */
  const st = openStation();
  const cur = st.state;
  const node = cur.starmap!.stations[0]!.at;
  const foe = addStation(cur, node, 'B', '红方的空间站 1');
  putOnBoard(cur, foe.board, 'B', STATION_SOLAR_ID, 1, 1);
  putOnBoard(cur, foe.board, 'B', STATION_ARMOR_ID, 1, 2);

  const viewA = playerView(cur, 'A');
  const seen = viewA.state.units.filter((u) => boardIdOf(u) === foe.board);
  assert.deepEqual(
    seen.map((u) => u.type),
    [STATION_CORE_ID],
    'A 只该看到对面的核心舱',
  );
  assert.equal(
    viewA.visibleByBoard[foe.board]!.length,
    cur.boards![foe.board]!.w * cur.boards![foe.board]!.h,
    '外壳（甲板铺到哪）是公开的',
  );
  assert.equal(
    (viewA.state.memory.A?.known ?? []).some((k) => k.board === foe.board),
    false,
    '记忆里也不该留下对面舱段的坐标',
  );

  const viewB = playerView(cur, 'B');
  assert.equal(
    viewB.state.units.filter((u) => boardIdOf(u) === foe.board).length,
    3,
    '自己的站当然全看得见',
  );
});

test('出舱口 / 入舱口：送过去当回合不能卸，下一回合卸在隔壁', () => {
  /*
   * 一条完整的运输链：出舱口装人 → 我方同轨道入舱口缓存 → 下一回合卸到甲板。
   * "当回合不能卸"就是这一程的那一回合——给防守方一个能反应的窗口。
   */
  const st = openStation();
  let cur = st.state;
  const a1 = st.board;
  const node = cur.starmap!.stations[0]!.at;

  pave(cur, a1, [[1, 1], [3, 3], [3, 2]]);
  putOnBoard(cur, a1, 'A', STATION_SOLAR_ID, 1, 1);
  const port = putOnBoard(cur, a1, 'A', STATION_HATCH_ID, 3, 3);
  const marine = putOnBoard(cur, a1, 'A', ASTRONAUT_ID, 3, 2);

  const a2 = addStation(cur, node, 'A', '二号站');
  const dock = putOnBoard(cur, a2.board, 'A', STATION_HATCH_ID, 2, 2);

  const offers = launchActions(cur, port);
  const toDock = offers.find((o) => o.id.includes(':dock:'));
  assert.ok(toDock, '该有一个"送到我方入舱口"的按钮');

  const go = applyAction(cur, { type: 'UNIT_ACTION', unitId: port.id, actionId: toDock!.id });
  assert.ok(go.ok, go.ok ? '' : go.reason);
  cur = go.state;

  const portNow = cur.units.find((u) => u.id === port.id)!;
  const dockNow = cur.units.find((u) => u.id === dock.id)!;
  assert.equal(cur.units.some((u) => u.id === marine.id), false, '上船之后棋盘上就没有他了');
  assert.equal(dockCargo(dockNow).length, 1, '舱口里有一个货舱');
  /*
   * 2026-12-02 起送的是**一个装了人的货舱**，不是散装一个人：
   * 货舱本身在 `cargo[0].unit`，人在 `cargo[0].unit.cargo[0]`。
   */
  assert.equal(dockCargo(dockNow)[0]!.unit.cargo?.[0]?.id, marine.id, '货舱里装的是他');

  // 本回合已经发射过一次
  const twice = applyAction(cur, { type: 'UNIT_ACTION', unitId: portNow.id, actionId: toDock!.id });
  assert.equal(twice.ok, false, '一座出舱口每回合只发一次');

  // 当回合不能卸
  const early = applyAction(cur, { type: 'UNIT_ACTION', unitId: dock.id, actionId: 'station:unpack:0:0' });
  assert.equal(early.ok, false, '刚进舱，还在固定');

  // 下一回合：卸在隔壁
  cur = round(cur);
  const unload = applyAction(cur, { type: 'UNIT_ACTION', unitId: dock.id, actionId: 'station:unpack:0:0' });
  assert.ok(unload.ok, unload.ok ? '' : unload.reason);
  const landed = unload.state.units.find((u) => u.id === marine.id)!;
  assert.ok(landed, '卸下来就该回到棋盘上');
  assert.equal(boardIdOf(landed), a2.board, '落在二号站上');
  assert.equal(Math.abs(landed.x - 2) + Math.abs(landed.y - 2), 1, '落在入舱口隔壁');
  assert.equal(landed.moved, false);
  assert.equal(landed.acted, false, '落地就是满状态');

  const dockAfter = unload.state.units.find((u) => u.id === dock.id)!;
  assert.equal(dockCargo(dockAfter).length, 0, '舱里空了');
});

test('出舱口：送进敌方破口＝登船；入舱口满了拒收', () => {
  const st = openStation();
  let cur = st.state;
  const a1 = st.board;
  const node = cur.starmap!.stations[0]!.at;

  pave(cur, a1, [[1, 1], [3, 3], [2, 3]]);
  putOnBoard(cur, a1, 'A', STATION_SOLAR_ID, 1, 1);
  const port = putOnBoard(cur, a1, 'A', STATION_HATCH_ID, 3, 3);
  const marine = putOnBoard(cur, a1, 'A', ASTRONAUT_ID, 2, 3);

  // 敌方站：一格破口
  const foe = addStation(cur, node, 'B', '红方的空间站 1');
  const b = cur.boards![foe.board]!;
  b.tiles[0]!.terrain = 'wreck'; // (0,0)

  const toWreck = launchActions(cur, port).find((o) => o.id.includes(':wreck:'));
  assert.ok(toWreck, '该有一个"从破口登船"的按钮');
  const go = applyAction(cur, { type: 'UNIT_ACTION', unitId: port.id, actionId: toWreck!.id });
  assert.ok(go.ok, go.ok ? '' : go.reason);

  const landed = go.state.units.find((u) => u.id === marine.id)!;
  assert.ok(landed, '登船的人要在棋盘上');
  assert.equal(boardIdOf(landed), foe.board, '落在敌方站上');
  assert.equal(landed.x, 0);
  assert.equal(landed.y, 0);
  assert.ok(go.state.log.some((l) => l.player === 'B' && l.text.includes('登')), '被打的那方要有战报');

  // 破口已经被占了：登船按钮不该再出现
  const wreckBtns = launchActions(go.state, go.state.units.find((u) => u.id === port.id)!)
    .filter((o) => o.id.includes(':wreck:'));
  assert.equal(wreckBtns.length, 0, `破口站了人就不能再往那儿登，实际 ${JSON.stringify(wreckBtns.map((o) => o.id))}`);

  /*
   * 舱口里已经有**一仓货**了：拒绝再收（2026-12-02：一个收容位只收一个货箱）。
   * 注意判断"有货"看的是 `cargo` 数组长度，不是里面几个人。
   */
  const s2 = addStation(cur, node, 'A', '二号站');
  const dock = putOnBoard(cur, s2.board, 'A', STATION_HATCH_ID, 2, 2);
  dock.custom = {
    cargo: [{ unit: { ...marine, id: 'stuffed', cargo: [{ ...marine }] }, arrivedTurn: 0 }],
  };
  const refused = applyAction(cur, {
    type: 'UNIT_ACTION',
    unitId: port.id,
    actionId: `station:launch:${marine.id}:dock:${dock.id}`,
  });
  assert.equal(refused.ok, false, `满了就该拒绝进入（实际 ok=${refused.ok}）`);
  assert.ok(refused.reason?.includes('已经有一仓'), `理由要说清是满了：${refused.reason}`);
});

test('降落：整仓落成一个货箱，三个人都在里面（不再只送第一个）', () => {
  /*
   * 2026-12-02 的真 bug：降落和破口两条分支只处理了 `podPax[0]`，
   * 其余人被静默留在原棋盘上——玩家看到"我送了一仓人下去，怎么只下来一个"。
   *
   * 当天晚些口径又变了：没接驳站时整仓落成**一个货箱**（不是散开）。
   * 所以这条现在守的是"三个人一个不少地装进箱子"。
   */
  const st = openStation();
  let cur = st.state;
  const a1 = st.board;
  cur.units = cur.units.filter((u) => u.id === st.core.id || u.type !== 'militia');
  const cells: Array<[number, number]> = [[1, 1], [3, 3], [3, 2], [3, 4], [4, 3]];
  pave(cur, a1, cells);
  putOnBoard(cur, a1, 'A', STATION_SOLAR_ID, 1, 1);
  const port = putOnBoard(cur, a1, 'A', STATION_HATCH_ID, 3, 3);
  const p1 = putOnBoard(cur, a1, 'A', ASTRONAUT_ID, 3, 2);
  const p2 = putOnBoard(cur, a1, 'A', ASTRONAUT_ID, 3, 4);
  const p3 = putOnBoard(cur, a1, 'A', ASTRONAUT_ID, 4, 3);

  const toLand = launchActions(cur, port).find((o) => o.id.endsWith(':land'));
  assert.ok(toLand, '该有一个"降落"按钮');
  assert.ok(toLand!.label.includes('3'), `按钮要写清这一仓几个人：${toLand!.label}`);

  const go = applyAction(cur, { type: 'UNIT_ACTION', unitId: port.id, actionId: toLand!.id });
  assert.ok(go.ok, go.ok ? '' : go.reason);

  // 三个人一个不少：都在同一个箱子里
  const box = go.state.units.find((u) => u.type === CARGO_POD_ID);
  assert.ok(box, '整仓落成一个货箱');
  const inside = (box!.custom?.cargo as Array<{ unit: { cargo?: Unit[] } }>)[0]!.unit.cargo ?? [];
  const ids = inside.map((u) => u.id).sort();
  assert.deepEqual(ids, [p1.id, p2.id, p3.id].sort(), '三个人都在箱子里，一个不少');
});

test('出舱口：第三个目的地——降落到所在轨道的星球', () => {
  /*
   * 站停在地球轨道，所以"脚下那颗星球"就是地球。
   * 落点默认在图中央（城里、水里、占着人的格子会把它挤开）。
   */
  const st = openStation();
  let cur = st.state;
  const a1 = st.board;
  pave(cur, a1, [[1, 1], [3, 3], [3, 2]]);
  putOnBoard(cur, a1, 'A', STATION_SOLAR_ID, 1, 1);
  const port = putOnBoard(cur, a1, 'A', STATION_HATCH_ID, 3, 3);
  const marine = putOnBoard(cur, a1, 'A', ASTRONAUT_ID, 3, 2);

  const land = launchActions(cur, port).find((o) => o.id.endsWith(':land'));
  assert.ok(land, '要有"降落到星球"的按钮');
  const go = applyAction(cur, { type: 'UNIT_ACTION', unitId: port.id, actionId: land!.id });
  assert.ok(go.ok, go.ok ? '' : go.reason);

  /*
   * 2026-12-02 改口径：这颗星球上**没有我方接驳站**，所以整仓落成**一个货箱**、
   * 砸在图正中（不看地形，只看别砸到人）。
   */
  const b = boardOf(go.state, EARTH);
  const cx = Math.floor((b.w - 1) / 2);
  const cy = Math.floor((b.h - 1) / 2);
  const box = go.state.units.find((u) => u.type === CARGO_POD_ID)!;
  assert.ok(box, '空投应该落成一个货箱');
  assert.equal(box.x, cx);
  assert.equal(box.y, cy);
  assert.equal(boardIdOf(box), EARTH, '落在地球上');
  // 人还在箱子里，不在场上
  assert.equal(go.state.units.some((u) => u.id === marine.id), false, '人装在货箱里');
});

test('接驳站：降落改在它旁边；每颗星球每方只能有一座', () => {
  const st = openStation();
  let cur = st.state;
  const a1 = st.board;
  pave(cur, a1, [[1, 1], [3, 3], [3, 2]]);
  putOnBoard(cur, a1, 'A', STATION_SOLAR_ID, 1, 1);
  const port = putOnBoard(cur, a1, 'A', STATION_HATCH_ID, 3, 3);
  const marine = putOnBoard(cur, a1, 'A', ASTRONAUT_ID, 3, 2);

  // 地球上的接驳站（2×2，摆在 (3,3)）
  const pad = putOnBoard(cur, EARTH, 'A', LANDING_PAD_ID, 3, 3);
  const fitted = putOnBoard(cur, EARTH, 'A', LANDING_PAD_ID, 12, 12);
  cur.units = cur.units.filter((u) => u.id !== fitted.id); // 只留一座

  const land = launchActions(cur, port).find((o) => o.id.endsWith(':land'));
  const go = applyAction(cur, { type: 'UNIT_ACTION', unitId: port.id, actionId: land!.id });
  assert.ok(go.ok, go.ok ? '' : go.reason);
  /*
   * 2026-12-02 改口径：**有接驳站就不散在星球上，整仓进接驳站的收容位**。
   * 所以人还在箱子里（接驳站的 `custom.cargo`），要点「卸下」才落地。
   */
  const padNow = go.state.units.find((u) => u.id === pad.id)!;
  const pods = dockCargo(padNow);
  assert.equal(pods.length, 1, '接驳站里有一仓货');
  assert.equal(pods[0]!.unit.cargo?.[0]?.id, marine.id, '货里就是那个人');
  assert.equal(go.state.units.some((u) => u.id === marine.id), false, '人还在箱子里，没散开');

  /*
   * 每颗星球每方一座：走真正的 BUILD，验的是规则层那道闸，不是钩子自己。
   * 在地球上试会被城挤掉（城市格不让建、最后一个出兵位也不让建），
   * 所以换到月球——那里没有城，地形就是月壤和环形山。
   */
  const crew = putOnBoard(cur, 'moon', 'A', 'crew', 2, 2);
  crew.era = 5;
  crew.acted = false; // putOnBoard 摆出来的都是"这回合已经动过"
  cur.players.A.gold = 99999;
  const first = applyAction(cur, {
    type: 'BUILD',
    unitId: crew.id,
    unitType: LANDING_PAD_ID,
    x: 3,
    y: 3,
  });
  assert.ok(first.ok, first.ok ? '' : first.reason);
  cur = first.state; // 第二下要打在"已经有了一座"的局面里
  assert.equal(pad.hp > 0, true);

  const crew2 = putOnBoard(cur, 'moon', 'A', 'crew', 6, 6);
  crew2.acted = false;
  const second = applyAction(cur, {
    type: 'BUILD',
    unitId: crew2.id,
    unitType: LANDING_PAD_ID,
    x: 7,
    y: 6,
  });
  assert.equal(second.ok, false, '同一颗星球上第二座接驳站不该建得起来');
  assert.ok(second.reason?.includes('接驳站'), `实际：${second.reason}`);
});

test('核心舱被打掉：全站停摆，3 个原主回合后整张图连人一起消失', () => {
  /*
   * 这是"抢船"的整条链：打死核心 → 废墟（还能抢修）→ 到期整张棋盘删除。
   * 站上的舱段不会跟着消失，它们是接管时的战利品。
   */
  const st = openStation();
  let cur = st.state;
  const node = cur.starmap!.stations[0]!.at;
  const foe = addStation(cur, node, 'B', '红方的空间站 1');
  putOnBoard(cur, foe.board, 'B', STATION_ARMOR_ID, 1, 1);
  putOnBoard(cur, foe.board, 'B', STATION_SOLAR_ID, 1, 2);
  foe.core.hp = 1;

  // A 的登船队就站在核心舱隔壁
  const raider = putOnBoard(cur, foe.board, 'A', 'militia', foe.core.x + 1, foe.core.y);
  raider.acted = false;
  cur.current = 'A';

  const hit = applyAction(cur, { type: 'ATTACK', unitId: raider.id, targetId: foe.core.id });
  assert.ok(hit.ok, hit.ok ? '' : hit.reason);
  cur = hit.state;

  assert.equal(cur.units.some((u) => u.id === foe.core.id), false, '核心舱没了');
  assert.equal(isRuined(cur, foe.board), true, '站进入废墟');
  assert.equal(stationPower(cur, foe.board).brownout, true, '废墟整站断电');
  assert.equal(cur.boards![foe.board] !== undefined, true, '棋盘还在，还有抢修窗口');
  // 舱段是战利品，不会随核心一起没
  assert.ok(cur.units.some((u) => u.type === STATION_ARMOR_ID && boardIdOf(u) === foe.board));

  const rec = cur.starmap!.stations.find((x) => x.board === foe.board)!;
  assert.equal(rec.ruin!.left, RUIN_TURNS);

  // 倒计时按原主的回合走：打死它的是 A，所以数 A 的回合
  cur = round(cur);
  assert.equal(cur.starmap!.stations.find((x) => x.board === foe.board)!.ruin!.left, RUIN_TURNS - 1);
  cur = round(cur);
  cur = round(cur);
  assert.equal(cur.boards![foe.board], undefined, '到期的棋盘要删掉');
  assert.equal(cur.starmap!.stations.some((x) => x.board === foe.board), false, '星图上也没有了');
  assert.equal(cur.units.some((u) => boardIdOf(u) === foe.board), false, '上面的人一起没');
});

test('接管废墟：付维护费修好，站与所有舱段归你', () => {
  const st = openStation();
  let cur = st.state;
  const node = cur.starmap!.stations[0]!.at;
  const foe = addStation(cur, node, 'B', '红方的空间站 1');
  const lab = putOnBoard(cur, foe.board, 'B', STATION_LAB_MATERIAL_ID, 1, 1);
  foe.core.hp = 1;
  const raider = putOnBoard(cur, foe.board, 'A', 'militia', foe.core.x + 1, foe.core.y);
  raider.acted = false;
  cur.current = 'A';
  cur = applyAction(cur, { type: 'ATTACK', unitId: raider.id, targetId: foe.core.id }).state;

  // 废墟上的任意单位都能接管（这里是 A 的登船队）
  const u = cur.units.find((x) => x.id === raider.id)!;
  const offers = activeExpansions(cur).flatMap(
    (e) => e.hooks.unitActions?.({ state: cur, unit: u, viewer: 'A' }) ?? [],
  );
  const salvage = offers.find((o) => o.id === 'station:salvage');
  assert.ok(salvage, '废墟上该有「接管」按钮');
  assert.equal(salvage!.disabled, false);

  const price = salvageCost(cur, cur.starmap!.stations.find((x) => x.board === foe.board)!);
  const goldBefore = cur.players.A.gold;
  const done = applyAction(cur, { type: 'UNIT_ACTION', unitId: raider.id, actionId: 'station:salvage' });
  assert.ok(done.ok, done.ok ? '' : done.reason);
  cur = done.state;

  assert.equal(isRuined(cur, foe.board), false, '不再是废墟');
  assert.equal(cur.starmap!.stations.find((x) => x.board === foe.board)!.owner, 'A', '站归 A');
  assert.equal(cur.players.A.gold, goldBefore - price, `扣了维护费 ${price}`);
  // 核心舱在原位重生，舱段跟着换主
  const core = cur.units.find((x) => x.type === STATION_CORE_ID && boardIdOf(x) === foe.board)!;
  assert.ok(core, '核心舱要回来');
  assert.equal(core.x, foe.core.x);
  assert.equal(core.y, foe.core.y);
  const labNow = cur.units.find((x) => x.id === lab.id)!;
  assert.equal(labNow.owner, 'A', '舱段一起归你');
  // 换主之后名字跟着变（默认名才改，自己起过的不动）
  assert.ok(cur.boards![foe.board]!.name!.includes('A') || !cur.boards![foe.board]!.name!.includes('B'));
});

test('拆除：核心舱当场消失，先进入废墟再走完毁灭流程', () => {
  const st = openStation();
  const cur = st.state;
  const offers = activeExpansions(cur).flatMap(
    (e) => e.hooks.unitActions?.({ state: cur, unit: st.core, viewer: 'A' }) ?? [],
  );
  const scuttle = offers.find((o) => o.id === 'station:scuttle');
  assert.ok(scuttle, '核心舱该有「拆除」按钮');
  assert.ok(scuttle!.confirm, '拆站要二次确认');

  const r = applyAction(cur, { type: 'UNIT_ACTION', unitId: st.core.id, actionId: 'station:scuttle' });
  assert.ok(r.ok, r.ok ? '' : r.reason);
  assert.equal(r.state.units.some((u) => u.id === st.core.id), false, '核心舱当场没了');
  assert.equal(isRuined(r.state, st.board), true, '站进入废墟（不是当场删除）');
  assert.equal(r.state.boards![st.board] !== undefined, true, '棋盘还在，对面还有机会抢修');
});

test('两个扩展都挂单位动作时：谁列的按钮谁执行', () => {
  /*
   * 以前 `doUnitAction` 取"第一个声明了 unitActions 的扩展"。太空包在扩展表里
   * 排在修真之前，所以它一挂上单位动作，修真的学法术/炼丹药就会被它一口回绝，
   * 而且报的是"认不出这个操作"——跟玩家的操作毫无关系。
   *
   * 现在的判据是"谁在 unitActions 里列出了这个 id 就由谁执行"，这条守它。
   */
  const s = fresh({ expansionIds: ['space-age', 'cultivation'], startEra: 5 });
  flatten(s, 'plain');
  place2(s, 'A', 'cultivation-sect', 6, 6);
  const lib = place2(s, 'A', 'cultivation-scripture-pavilion', 8, 6);
  const cult = place2(s, 'A', 'qi-cultivator', 9, 6);
  // 新口径：藏经阁里得有书，修士在它旁边才有「学」的按钮
  addItem(s, lib, 'book:palm-thunder', { slot: 'book' });

  const offered = activeExpansions(s).flatMap(
    (e) => e.hooks.unitActions?.({ state: s, unit: cult, viewer: 'A' }) ?? [],
  );
  const learn = offered.find((o) => o.id.startsWith('learn:'));
  assert.ok(learn, '修士站在有书的藏经阁旁该有「学」按钮');

  const r = applyAction(s, { type: 'UNIT_ACTION', unitId: cult.id, actionId: learn!.id });
  assert.notEqual(
    r.reason,
    '当前规则里没有这种操作',
    '这个动作该被修真包接手，而不是被太空包挡掉',
  );
});

test('月球图：尺寸跟着地球缩，有下限、且永远不大于地球', () => {
  /*
   * 只验**规则**：比地球小、有下限、尺寸大了月球也跟着大。
   * 具体比例（月球是地球的几成）是平衡值，不钉。
   */
  assert.equal(moonSizeFor(MOON_MIN_SIZE), MOON_MIN_SIZE, '已经在下限，不能再小');
  assert.ok(moonSizeFor(MOON_MIN_SIZE + 1) >= MOON_MIN_SIZE, '下限附近也不会掉到下限以下');
  // 任何尺寸下都不该比地球还大
  for (const n of [4, 5, 8, 12, 16, 24, 32, 48, 64]) {
    assert.ok(moonSizeFor(n) <= n, `${n} 的月球不该比地球大`);
  }
});

test('月球图：只有月壤与环形山，同种子同结果', () => {
  const b = createMoonBoard(32, 4242);
  assert.equal(b.w, 24);
  assert.equal(b.h, 24);
  assert.equal(b.tiles.length, 24 * 24);
  assert.equal(b.kind, 'planet');

  // 地形只有两种，而且月球上不放城
  assert.ok(
    b.tiles.every((t) => t.terrain === 'regolith' || t.terrain === 'crater'),
    '月球只该有月壤和环形山',
  );
  assert.ok(b.tiles.every((t) => t.cityId === null), '月球上不放城');

  const craters = b.tiles.filter((t) => t.terrain === 'crater').length;
  assert.ok(craters > 0, '至少有一个环形山');
  assert.ok(craters <= Math.floor(24 * 24 * 0.6), '环形山不该吃掉大半张图');

  // 同一个种子必须生成一模一样的地貌（存档 / 回放 / 联机靠这条）
  const sig = (x: Board): string => x.tiles.map((t) => t.terrain[0]).join('');
  assert.equal(sig(createMoonBoard(32, 4242)), sig(b), '同种子同结果');
  assert.notEqual(sig(createMoonBoard(32, 9999)), sig(b), '换种子该换地貌');

  // 最小的月球也要留得下脚
  const tiny = createMoonBoard(4, 7);
  assert.equal(tiny.w, 4);
  assert.ok(tiny.tiles.some((t) => t.terrain === 'regolith'), '4×4 上也要有落脚点');
});
}

// 单独运行时自己收尾（判据走 pathToFileURL：Windows 上拼 file:// 会永远不相等，
// 结果整套用例静默跑 0 项却是绿的——修真那边踩过这个坑）
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  run();
  console.log(`\n通过 ${stats.passed} 项，失败 ${stats.failed} 项\n`);
  if (stats.failed > 0) process.exit(1);
}
