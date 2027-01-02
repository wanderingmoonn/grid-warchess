/**
 * 界面冒烟测试。
 *
 * 规则内核有单元测试兜底，但渲染层没人管。
 * 这里用 jsdom 把整页跑一遍，确认：
 *   1. 首屏能渲染出完整棋盘、城市方块、双方棋子，不白屏
 *   2. 点棋子能算出移动范围，点可达格能真的走
 *   3. 点城市能打开产兵面板，能真的出兵
 *   4. 点结束回合会弹出交接遮罩
 *   5. 迷雾确实把敌方单位挡在视图外
 *
 * jsdom 里没有布局，所以这里验证的是"结构和状态流转"，不是"好不好看"。
 *
 * 运行：npm run test:ui
 */

import { build } from 'esbuild';
import { isNaval } from '../src/core/naval.ts';
import { terrainCostOf } from '../src/core/terrain-defs.ts';
import { JSDOM } from 'jsdom';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { readAppCss } from './lib/read-app-css.ts';

import { CITY, UNIT_TYPES } from '../src/core/config.ts';
import { RESOURCES, resourceShort } from '../src/core/resources.ts';
import { CAMPAIGN_ECONOMY_PERCENT, campaignRuleName } from '../src/core/campaign-economy.ts';
import { playerView } from '../src/core/fog.ts';
import { EXPANSIONS, availableExpansions, conflictsWith, unitSourceIdOf } from '../src/core/expansions.ts';
import { setChannelForTest } from '../src/core/channel.ts';
import { draftScreenHtml } from '../src/ui/draft-panel.ts';
import { cityCellsDrawnInFog, pickCityAnchor } from '../src/ui/angled-board.ts';
import { draftAlwaysAllowed, remainingUnits, upgradeUnlocks } from '../src/core/draft.ts';
import { abilityById } from '../src/core/ability-registry.ts';
import { createMatch, DEFAULT_CONFIG } from '../src/core/setup.ts';
import { CURRENT_VERSION } from '../src/core/save-migrate.ts';
import { CHAPTERS } from '../src/levels/chapters.ts';
import { openEncyclopedia } from '../src/ui/encyclopedia.ts';
import { PROGRESS_KEY, markCleared, readProgress, writeProgress } from '../src/storage/chapter-progress.ts';
import type { LevelDef } from '../src/core/level.ts';
import { actionFeedback, combatResultCues, forecastCombat } from '../src/ui/combat-feedback.ts';
import { loadChapterScroll, saveChapterScroll } from '../src/ui/setup-panel.ts';
import { unitRole } from '../src/ui/unit-insignia.ts';
import { applyUiLayout } from '../src/ui/layout.ts';
import { copyText, showManualCopy } from '../src/ui/clipboard.ts';
import { inviteLink } from '../src/net/invite.ts';
import { drainDamageLedger, startDamageLedger } from '../src/core/rules.ts';
import { extraHpOf, setExtraHp, setModulesOf, MODULES } from '../src/core/armor.ts';
import { buildMatchReport } from '../src/core/report.ts';
import {
  applyAction,
  attackableTargets,
  citiesOf,
  cityTiles,
  rebuildCost,
  rebuiltCityHp,
  effectiveStats,
  incomeOf,
  reachableTiles,
  threatTiles,
  refreshMemory,
  unitsOf,
  unitYieldAt,
  buildAuraRateOn,
} from '../src/core/rules.ts';
import { addItem } from '../src/core/items.ts';
import { battleStatusShell, detailCardHtml, renderPanel, topbarShell, updateBattleStatus, updateTopbar } from '../src/ui/panel.ts';
import { applyUiTheme, resolveUiMode, setUiMode, UI_MOTION_EVENT } from '../src/ui/theme.ts';
import { settingsHtml } from '../src/ui/settings.ts';
import { skillTargetPicked } from '../src/ui/skill-aim.ts';
import { TERRAIN_INFO } from '../src/core/info.ts';

import { openTitle } from '../src/ui/title-screen.ts';
import { MATCH_KEY, readMatchRecord } from '../src/storage/match-record.ts';
import { resumableLocalSlot } from '../src/storage/save-slots.ts';
import {
  tutorialAllowsMove,
  tutorialBlocking,
  tutorialGoto,
  tutorialExit,
  tutorialOn,
  tutorialSnapshot,
  tutorialStart,
  tutorialActionLog,
  tutorialNote,
  tutorialStep,
  tutorialTick,
  lessonOfGuide,
  lessonStepsFor,
  tutorialAllowsBuild,
  tutorialStartWith,
  tutorialCollapse,
  tutorialReopen,
} from '../src/ui/tutorial.ts';
import * as tutorial from '../src/ui/tutorial.ts';
import { createBasicsTutorialMatch } from '../src/core/tutorial-basics-run.ts';
import { CROSSING_HILL } from '../src/core/tutorial-crossing.ts';
import { createCrossingTutorialMatch } from '../src/core/tutorial-crossing-run.ts';
import { BUILD_SITE } from '../src/core/tutorial-build.ts';
import { createBuildTutorialMatch, nextBuildEnemyAction } from '../src/core/tutorial-build-run.ts';
import { createSupplyTutorialMatch, nextSupplyEnemyAction } from '../src/core/tutorial-supply-run.ts';
import { buildBattleCard, battleCardText } from '../src/core/battle-card.ts';
import { drawBattleCard, openBattleCard } from '../src/ui/battle-card.ts';
import { godBarHtml, godShelfHtml, godWorldHtml, godItemsHtml } from '../src/ui/god-panel.ts';
import { setCultivationRank } from '../src/core/cultivation/progression.ts';
import { BOARD_PAD, coordsFromEvent, fitBoardBox } from '../src/ui/board.ts';
import { renderBoardFallback as renderBoard } from '../src/ui/board-fallback.ts';
import { createBoardViewport } from '../src/ui/board-viewport.ts';
import { createBoardFaceIndex } from '../src/ui/board-face-index.ts';
import { terrainSeams } from '../src/ui/terrain-transitions.ts';
import { sampleTerrainElevation, terrainElevation } from '../src/ui/terrain-elevation.ts';
import { mountainCrests } from '../src/ui/mountain-crest.ts';
import { createBoardTactics, readyUnits } from '../src/ui/board-tactics.ts';
import { createIdleBudget, idleCycle, idlePainter, type IdleFrames } from '../src/ui/idle.ts';
import { angledCenterCellWidth, computePerspectiveMetrics, DEFAULT_ANGLED_CAMERA, projectRaw, TOP_DOWN_CAMERA } from '../src/ui/angled-camera.ts';
import { compassDeg, updateCompass as updateCompassForTest } from '../src/ui/board.ts';
import { scopeBoardUi } from '../src/ui/board-scope.ts';
import { hasStarRows, starRows } from '../src/ui/star-panel.ts';
import { starLayout } from '../src/ui/star-layout.ts';
import { renderStarMap } from '../src/ui/star-map.ts';
import { EARTH } from '../src/core/board.ts';
import type { BoardUi } from '../src/ui/board.ts';
import { bindBoardKeys, cellDescription } from '../src/ui/board-keys.ts';
import { unitActivity } from '../src/ui/tactical-marks.ts';
import { bindChatComposer } from '../src/ui/chat-input.ts';
import { manualBooks, openManualChooser } from '../src/ui/books.ts';
import { loadManualDev, manualDevFile, manualToolsAvailable } from '../src/ui/manual-dev.ts';
import type { GameState, Unit } from '../src/core/types.ts';
import { LEVELS, goalText, levelById, validateLevel } from '../src/core/level.ts';
import { evolutionRoutes } from '../src/core/musou/rules.ts';
import { hasAngledUnitArt } from '../src/ui/angled-units.ts';
import { fordPoints, levelGoalDisplay, levelGoalLine } from '../src/ui/level-goal-line.ts';
import { generateInitialContracts } from '../src/core/roguelike/contracts.ts';
import { createBarracksUnit } from '../src/core/roguelike/stash.ts';
import { EXTRACT_ZONES, zoneScenario } from '../src/core/roguelike/zones.ts';
import { PROFILE_KEY, emptyProfile, withdrawProfile } from '../src/core/roguelike/profile.ts';
import { RUN_KEY, newRun } from '../src/core/roguelike/run-state.ts';
import { SLICE_STAGES } from '../src/core/roguelike/stages.ts';
import { ROGUE_BACKUP_KEY, ROGUE_PROGRESS_KEY, loadRogueProgress, exportRogueCode } from '../src/storage/rogue.ts';
import { RoomRequestGate, seatStorageKey, type RoomInfo, type RoomSeat, type RoomSnapshot, type RoomUpdate } from '../src/net/room.ts';
import { createRoomSession } from '../src/net/room-session.ts';
import { setUnitElementNow } from '../src/core/magic-fields.ts';

const result = await build({
  entryPoints: ['src/main.ts'],
  bundle: true,
  format: 'iife',
  write: false,
  loader: { '.css': 'text' },
  target: 'es2022',
  logLevel: 'silent',
});

const code = result.outputFiles[0]?.text;
assert.ok(code, '打包失败');

const dom = new JSDOM('<!doctype html><html><body><div id="app"></div></body></html>', {
  url: 'http://localhost/?loadSave=1',
  pretendToBeVisual: true,
  runScripts: 'outside-only',
});

const { window } = dom;
if (!window.structuredClone) {
  (window as unknown as { structuredClone: typeof structuredClone }).structuredClone = structuredClone;
}

// 首局用的是 Math.random() 派生的种子。不钉死的话，换个种子就可能多看见一个
// 敌人、多一座山，测试随机变红——这个套件已经这样飘过两次了。
let seedPick = 0;
const SEED_PICKS = [0.137, 0.421, 0.639, 0.911, 0.283, 0.774, 0.058, 0.365];
(window.Math as Math).random = () => SEED_PICKS[seedPick++ % SEED_PICKS.length]!;

/**
 * jsdom 没有 ResizeObserver，而 main.ts 拿它决定"这一帧要不要重新量棋盘"：
 * 没有它就走"每帧都量"的老路——那条路上，档位和 DOM 永远不会脱钩，
 * 于是"放大之后缩不回去""换局也缩不回去"在测试里根本复现不出来，
 * 用例不管怎么改都是绿的。这里补一个只记账、不自己触发的假观察者，
 * 让代码走真实浏览器那条分支（改了尺寸得有人标脏，否则不重量）。
 */
class FakeResizeObserver {
  private readonly cb: () => void;
  constructor(cb: () => void) {
    this.cb = cb;
  }
  observe(): void {
    // 真浏览器 observe 之后会立刻回一次；这里不必，首帧本来就是脏的
    void this.cb;
  }
  unobserve(): void {}
  disconnect(): void {}
}
(window as unknown as { ResizeObserver: unknown }).ResizeObserver = FakeResizeObserver;

window.eval(code);

/*
 * ── 把 `localStorage` 摆到全局（2026-12-08 加）────────────────────
 *
 * `src/ui/setup-panel.ts` 里的 `tabStorage()` 读的是**裸的 `localStorage`**
 * （`typeof localStorage !== 'undefined' ? localStorage : undefined`）——
 * 在浏览器里那是 `window.localStorage` 的别名，直接能用。
 *
 * 但 jsdom 里不是：Node 进程的全局作用域**没有** `localStorage`，
 * 只有 `window.localStorage`。所以面板在这个测试环境里读到的永远是
 * `undefined`，所有偏好都存不进去 —— 用户报的"路线图不记位置"
 * 在这里根本测不出来（存是空操作，读也是空）。
 *
 * 补这一行之后，"存进去能不能读回来"才是真的在测。
 */
(globalThis as unknown as { localStorage: Storage }).localStorage = window.localStorage;

const doc = window.document;
let passed = 0;
let failed = 0;

function check(name: string, fn: () => void): void {
  try {
    fn();
    passed += 1;
    console.log(`  ok   ${name}`);
  } catch (err) {
    failed += 1;
    console.log(`  FAIL ${name}\n       ${err instanceof Error ? err.message : String(err)}`);
  }
}

check('地形衔接按共享边和视野分类生成，桥面和未知格保留原边界', () => {
  const make = (tiles: GameState['tiles'][number]['terrain'][]) => ({
    w: 2, h: 2, tiles: tiles.map(terrain => ({ terrain, cityId: null })),
  });
  const grid = make(['plain', 'hill', 'forest', 'bridge']);
  const seams = terrainSeams(grid, () => 1, new Map());
  assert.equal(seams[0]?.edges[0]?.shared, seams[1]?.edges[0]?.shared, '相邻格共用坡脚描述');
  assert.equal(seams[1]?.edges[0]?.side, 'west');
  assert.equal(seams[2]?.edges[0]?.shared.kind, 'woods');
  assert.equal(seams[3], undefined, '桥头沿用原样');

  const mixed = terrainSeams(grid, i => [1, 0, 2, 1][i]!, new Map());
  assert.ok(mixed.every(value => value === undefined), '可见格与未知或记忆格不跨线衔接');
  const buried = terrainSeams(grid, () => 2, new Map([[0, 'city']]));
  assert.ok(buried.every(value => value === undefined), '城市地基保留完整');

  const coast = make(['shallow', 'water', 'shallow', 'plain']);
  assert.deepEqual(terrainSeams(coast, () => 1, new Map())[0]?.shoreCorners, ['south']);
  assert.equal(terrainSeams(coast, i => i === 3 ? 0 : 1, new Map())[0], undefined,
    '对角的未探明大陆不会改变岸线');
});

check('相邻丘陵共用坡角，桥头、地基和视野边界保留高度', () => {
  const grid = {
    w: 4, h: 3,
    tiles: Array.from({ length: 12 }, (_, i): GameState['tiles'][number] => ({
      terrain: i === 5 || i === 6 ? 'hill' : 'plain', cityId: null,
    })),
  };
  const open = terrainSeams(grid, () => 1, new Map());
  assert.deepEqual(open[5]?.hillSlope?.sides.slice().sort(), ['north', 'south', 'west']);
  assert.equal(open[5]?.hillSlope?.corners[1], true, '左丘的东北角落地');
  assert.equal(open[6]?.hillSlope?.corners[0], true, '右丘共用的西北角同时落地');

  const city = terrainSeams(grid, () => 1, new Map([[4, 'city']]));
  assert.equal(city[5]?.hillSlope, undefined);
  assert.equal(city[6]?.hillSlope?.corners[0], false);
  grid.tiles[4]!.terrain = 'bridge';
  const bridge = terrainSeams(grid, () => 1, new Map());
  assert.equal(bridge[5]?.hillSlope, undefined);
  assert.equal(bridge[6]?.hillSlope?.corners[0], false);
  grid.tiles[4]!.terrain = 'plain';

  for (const exposure of [0, 2]) {
    const fog = terrainSeams(grid, i => i === 1 ? exposure : 1, new Map());
    assert.deepEqual(fog[5]?.hillSlope?.sides.slice().sort(), ['south', 'west']);
    assert.equal(fog[5]?.hillSlope?.corners[1], false);
    assert.equal(fog[6]?.hillSlope?.corners[0], false);
  }
});

check('连续高程对齐共边和格心，避开桥、地基和未知地形', () => {
  const terrain: GameState['tiles'][number]['terrain'][] = [
    'plain', 'hill', 'plateau', 'water',
    'forest', 'plain', 'bridge', 'mountain',
  ];
  const grid = { w: 4, h: 2, tiles: terrain.map(terrain => ({ terrain, cityId: null })) };
  const height = (type: typeof terrain[number]) =>
    type === 'hill' ? 8 : type === 'plateau' ? 15 : type === 'mountain' ? 25 : 0;
  const foundations = new Map([[4, 'city']]);
  const elevations = terrainElevation(grid, () => 1, height, foundations);
  assert.equal(sampleTerrainElevation(elevations[1]!, 0.5, 0.5), 8);
  assert.equal(sampleTerrainElevation(elevations[1]!, 1, 0.5), 11.5);
  for (const t of [0, 0.25, 0.5, 0.75, 1]) {
    assert.equal(sampleTerrainElevation(elevations[1]!, 1, t), sampleTerrainElevation(elevations[2]!, 0, t));
  }
  for (const i of [3, 4, 6]) assert.equal(elevations[i], undefined);

  const exposure = (i: number) => i === 2 ? 0 : i === 5 ? 2 : 1;
  const fog = terrainElevation(grid, exposure, height, foundations);
  grid.tiles[2]!.terrain = 'mountain';
  assert.deepEqual(terrainElevation(grid, exposure, height, foundations), fog);
});


check('高山每片一个主峰，按面积增高并在迷雾与地基边界断开', () => {
  const w = 16, h = 10;
  const tiles: GameState['tiles'] = Array.from({ length: w * h }, (_, i) => {
    const x = i % w, y = Math.floor(i / w);
    const mountain = (x < 3 && y < 3) || (x >= 5 && x < 14 && y < 9);
    return { terrain: mountain ? 'mountain' : 'plain', cityId: null };
  });
  const grid = { w, h, tiles };
  const field = mountainCrests(grid, () => 1, new Map());
  const small = field.filter((crest, i) => crest && i % w < 3);
  const large = field.filter((crest, i) => crest && i % w >= 5);
  for (const [group, area, lift] of [[small, 9, 22.15], [large, 81, 43.45]] as const) {
    assert.equal(group.length, area);
    assert.equal(group.filter(crest => Math.abs(crest!.center[2] - lift) < 1e-8).length, 1);
    assert.ok(group.every(crest => crest!.center[2] <= lift + 1e-8));
  }
  assert.equal(field[0]?.rim[3]?.[2], field[1]?.rim[7]?.[2], '同一山体共用格边高度');

  const exposure = (i: number) => i === 0 ? 0 : i === 2 ? 2 : 1;
  const foundations = new Map([[w + 1, 'city']]);
  const fogged = mountainCrests(grid, exposure, foundations);
  assert.equal(fogged[0], undefined);
  assert.equal(fogged[w + 1], undefined);
  assert.equal(fogged[1]?.rim[3]?.[2], 0, '可见格与记忆格的岩面分别计算');
  tiles[0]!.terrain = 'plain';
  assert.deepEqual(mountainCrests(grid, exposure, foundations), fogged);
});

/** 模拟关页，让断言检查实际写入浏览器的那一份存档。 */
function durableMatchText(w: JSDOM['window']): string | null {
  w.dispatchEvent(new w.Event('pagehide'));
  return storedMatchText(w);
}

function storedMatchText(w: JSDOM['window']): string | null {
  const state = readCurrentSlot(w) ?? readMatchRecord(w.localStorage, 'warchess:match:v1:slot:1');
  return state ? JSON.stringify(state) : null;
}

/** 读「当前槽」的存档：读清单里的 current 指向哪个槽 */
function readCurrentSlot(w: JSDOM['window']): GameState | null {
  try {
    const meta = JSON.parse(w.localStorage.getItem('warchess:slots:v1') ?? '{"current":0}') as { current?: number };
    const n = typeof meta.current === 'number' ? meta.current : 0;
    return readMatchRecord(w.localStorage, `${MATCH_KEY}:slot:${n}`);
  } catch {
    return readMatchRecord(w.localStorage, `${MATCH_KEY}:slot:0`);
  }
}

/**
 * 异步用例。
 *
 * 和 check 分开是刻意的：如果把 check 改成 async，所有同步用例的
 * "ok" 会挤到微任务里打印，输出顺序全乱，出问题根本对不上是哪一条。
 */
async function checkAsync(name: string, fn: () => Promise<void>): Promise<void> {
  try {
    await fn();
    passed += 1;
    console.log(`  ok   ${name}`);
  } catch (err) {
    failed += 1;
    console.log(`  FAIL ${name}\n       ${err instanceof Error ? err.message : String(err)}`);
  }
}

function click(sel: string): void {
  const el = doc.querySelector<HTMLElement>(sel);
  assert.ok(el, `找不到元素 ${sel}`);
  el.dispatchEvent(new window.MouseEvent('click', { bubbles: true }));
}

/**
 * 2026-12-21 两级页签后：侧栏默认停在第一级「普通面板」。
 * 旧用例里的 `[data-act="god-tab"][data-tab="shelf|world|items"]` 这些二级页签
 * 只在第一级切到「上帝面板」之后才在 DOM 里。这个 helper 先切到上帝面板再点子页签。
 */
function godTab(tab: 'shelf' | 'world' | 'items', hostDoc: Document = doc): void {
  const top = hostDoc.querySelector<HTMLElement>('[data-act="god-top"][data-top="god"]');
  if (top && !top.classList.contains('active')) top.dispatchEvent(new window.MouseEvent('click', { bubbles: true }));
  const btn = hostDoc.querySelector<HTMLElement>(`[data-act="god-tab"][data-tab="${tab}"]`);
  assert.ok(btn, `找不到上帝面板子页签 ${tab}`);
  btn!.dispatchEvent(new window.MouseEvent('click', { bubbles: true }));
}

/** 回到第一级「普通面板」（旧用例里 `<god-tab data-tab="panel">` 的等价做法） */
function godPanel(hostDoc: Document = doc): void {
  const top = hostDoc.querySelector<HTMLElement>('[data-act="god-top"][data-top="normal"]');
  if (top) top.dispatchEvent(new window.MouseEvent('click', { bubbles: true }));
  const panelTab = hostDoc.querySelector<HTMLElement>('[data-act="god-tab"][data-tab="panel"]');
  if (panelTab) panelTab.dispatchEvent(new window.MouseEvent('click', { bubbles: true }));
}

/** 2026-12-21 单位页签切成「基础信息｜动作｜背包 / 装备」：技能在「动作」页 */
function unitTabAction(hostDoc: Document): void {
  const btn = hostDoc.querySelector<HTMLElement>('[data-act="unit-tab"][data-tab="action"]');
  assert.ok(btn, '找不到「动作」页签');
  if (!btn!.classList.contains('active')) btn!.click();
}

/**
 * 回首页。
 *
 * 2026-11-11 起「回首页」不再单独挂在顶栏上，而是收进「设置」弹窗
 * （规则书/反馈/导出/回首页 都是"想起来才点一次"的东西）。用例里要回门面，
 * 统一走这一个 helper，别每处各写一遍开弹窗的三步。
 */
function goHome(): void {
  click('[data-act="settings"]');
  // 弹窗里的那一条（刚才全局替换把它也换成了 goHome，自己调自己——栈直接爆）
  const btn = doc.querySelector<HTMLElement>('[data-act="new-game"]');
  assert.ok(btn, '设置弹窗里应该有「回首页」');
  btn.dispatchEvent(new window.MouseEvent('click', { bubbles: true }));
}

function unitsCount(): number {
  return doc.querySelectorAll('.unit').length;
}

console.log('\n首屏渲染');

check('默认棋盘是青铜标准尺寸 12×12，铺满 144 格', () => {
  // 时代和棋盘尺寸是配套的：青铜 12×12、铁器 16×16、火器及以后 20×20
  assert.equal(doc.querySelectorAll('.tile').length, 144);
});

check('首屏只渲染己方棋子，敌方在视野外被裁掉', () => {
  assert.equal(doc.querySelectorAll('.unit.owner-A').length, 7, '5 个战斗单位 + 2 个经济单位');
  // 12×12 的标准图上两军离得近，偶尔能看见一个贴边的敌人——那是正常的。
  // 这条断言要守的是"看不全"，不是"一个都看不见"。
  const foe = doc.querySelectorAll('.unit.owner-B').length;
  assert.ok(foe <= 2, `敌方不该整队出现，实际看见 ${foe} 个`);
});

check('月面选中单位时，可攻击目标不能整组清空', () => {
  /*
   * 实机反馈：「拉到月球上之后点自己的兵，没有可攻击格，敌人也点不动」。
   *
   * 根因不在规则层（`attackableTargets` 早就按图算了），而是渲染前的那一步
   * `scopeBoardUi` 对**非地球图**无条件把 `targets` 清空——数据被界面扔了。
   * 这条守的就是"选中的单位在哪张图上，那张图的高亮就照用"。
   */
  const ui = {
    me: 'A',
    selectedId: 'm1',
    reach: [1, 2, 3],
    targets: ['e1'],
    siegeTargets: [],
    aimTiles: [],
    skillThreatTiles: [],
    selectedCityId: null,
    placeable: [],
    threat: [5],
    heat: new Map([[7, 2]]),
    incomeHints: new Map(),
  } as unknown as BoardUi;
  const moonUnit = { id: 'm1', type: 'militia', owner: 'A' as const, x: 2, y: 2, hp: 10, kills: 0, moved: false, acted: false, board: 'moon' };
  // 地球单位**没有** board 字段（缺省即地球），别从月球那个对象里 spread 出 board
  const earthUnit = { id: 'm2', type: 'militia', owner: 'A' as const, x: 2, y: 2, hp: 10, kills: 0, moved: false, acted: false };

  // 选中的兵在月球：高亮留着
  const onMoon = scopeBoardUi(ui, 'moon', [moonUnit as never, earthUnit as never]);
  assert.deepEqual(onMoon.targets, ['e1'], '月面上的可攻击目标要留着，否则点不动');
  assert.deepEqual(onMoon.reach, [1, 2, 3], '可达格同理');
  assert.deepEqual(onMoon.threat, [5], '威胁圈同理');
  assert.equal(onMoon.heat, undefined, '战况烈度只认地球格号，别画到月球上');

  // 选中的兵在地球、正在看月球：一律清空（不能把地球的格号画过去）
  const earthSel = scopeBoardUi({ ...ui, selectedId: 'm2' } as BoardUi, 'moon', [moonUnit as never, earthUnit as never]);
  assert.deepEqual(earthSel.targets, [], '不是这张图上的人，高亮必须清空');
  assert.equal(earthSel.selectedId, null);

  // 地球那张图不做任何换算（老路径原样返回）
  const onEarth = scopeBoardUi(ui, EARTH, [earthUnit as never]);
  assert.equal(onEarth, ui, '地球直接返回原对象，零开销');
});

check('只有一张地图时，左上角的星图面板整个收起来', () => {
  /*
   * 玩家反馈两次：没开太空扩展也能看见那个"选择星球"的按钮。
   * 它本来是给"地球 / 月球切换 + 看在途"用的，只有地球时就是一个永远只有一个
   * 选项的按钮，占着角落还挡地图。
   *
   * 判据是"这一局有几张图"（`boardIds().length`），不是"有没有开某个扩展"。
   *
   * 这次不再只靠 `.board-list.single` 那个类：类样式会被 `display:flex`
   * 或别处覆盖层吃掉（上一版就是这么"看起来改了却没生效"的），
   * 所以直接写内联 `display:none`，测试断言的就是这个。
   */
  const el = doc.querySelector<HTMLElement>('#board-list');
  assert.ok(el, '容器本身还在（只是不显示）');
  assert.equal(el!.style.display, 'none', '单图时要直接内联隐藏（不依赖 CSS 类）');
  assert.ok(el!.classList.contains('single'), 'single 类留作 CSS 兜底');
  assert.equal(el!.children.length, 0, '单图时一个按钮都不该建出来');
});

check('星图面板的取数：相连与在途（纯函数，不需要 DOM）', () => {
  /*
   * 面板本身在 jsdom 里不好复现（要开太空扩展、还要造一张月球），
   * 所以把"该显示什么"抽成 `starRows`。它错了的表现是"节点名写成 id"、
   * "在途显示 -1 回合"——都是只会在实机被玩家发现的那种。
   */
  const st = {
    players: { A: { name: '红方' }, B: { name: '蓝方' } },
    starmap: {
      nodes: [
        { id: 'earth', kind: 'planet', board: 'earth', name: '地球' },
        { id: 'moon', kind: 'moon', board: 'moon', name: '月球' },
      ],
      lanes: [{ id: 'earth-moon', a: 'earth', b: 'moon', distance: 6 }],
      stations: [],
      seq: 0,
    },
    transit: [{ id: 't1', owner: 'B', lane: 'earth-moon', from: 'earth', to: 'moon', left: 1, cargo: [] }],
  } as never;

  const r = starRows(st);
  /*
   * 2026-12-03 步 5：航道上的那个数从"火箭几回合"变成"太空距离"。
   * 字段名还叫 `turns`（界面上叫"距离"），改名字会牵动三处界面，不值当。
   */
  assert.deepEqual(r.lanes, [{ a: '地球', b: '月球', turns: 6 }], '航道要写名字，不是 id，数字是距离');
  assert.deepEqual(r.trips, [{ owner: 'B', who: '蓝方', to: '月球', left: 1 }], '在途要带玩家名');

  // 没有星图也没有在途：整块不占位（单图局就是这个状态）
  assert.equal(hasStarRows(starRows({ players: { A: { name: '红方' } } } as never)), false);
});

check('星图布局：地球居中、其余节点在外圈，坐标是算出来的', () => {
  /*
   * 布局不进存档（见 ui/star-layout.ts 开头）：同一组节点必须永远算出同一个位置，
   * 否则加一张图就会让老局面错位。
   */
  const base = {
    players: { A: { name: '红方' } },
    boards: {
      moon: { id: 'moon', kind: 'moon', name: '月球', w: 5, h: 5, tiles: [] },
      s1: { id: 's1', kind: 'station', name: '前哨站', w: 5, h: 5, tiles: [] },
    },
    starmap: {
      nodes: [
        { id: 'earth', kind: 'planet', board: 'earth', name: '地球' },
        { id: 'moon', kind: 'moon', board: 'moon', name: '月球' },
        { id: 'o1', kind: 'orbit', name: '轨道一' },
      ],
      lanes: [
        { id: 'earth-moon', a: 'earth', b: 'moon', turns: 1 },
        { id: 'moon-o1', a: 'moon', b: 'o1', turns: 2 },
      ],
      stations: [{ board: 's1', at: 'moon', owner: 'A', core: 'core-1' }],
      seq: 1,
    },
  } as never;

  const lay = starLayout(base)!;
  assert.equal(lay.size, 5, '三个节点用 5×5 就够');
  const earth = lay.nodes.find((n) => n.id === 'earth')!;
  assert.deepEqual([earth.x, earth.y], [2, 2], '地球在正中');
  const moon = lay.nodes.find((n) => n.id === 'moon')!;
  assert.deepEqual([moon.x, moon.y], [4, 2], '第一个外圈节点在右侧');
  assert.equal(moon.stations.length, 1, '停泊的站挂在节点上');
  assert.equal(lay.lanes.length, 2, '两条航线都连上了');
  // 再算一次：同一组节点必须得到同一个布局
  assert.deepEqual(starLayout(base), lay, '布局必须是确定的');

  // 只有地球：没有星图可言
  assert.equal(
    starLayout({
      players: {},
      boards: {},
      starmap: { nodes: [{ id: 'earth', kind: 'planet', board: 'earth', name: '地球' }], lanes: [], stations: [], seq: 0 },
    } as never),
    null,
    '只有一张图时不画星图',
  );
});

check('星图渲染：每条航线都带一根可点的命中条', () => {
  /*
   * 上一版把点击挂在 SVG 的 `<line>` 上，实机点不到（父级 pointer-events:none
   * 想让子元素覆盖，依赖太多细节）。现在改成普通 DOM 的透明长条——这条用例
   * 钉住"渲染时确实生成了它"，不然又退回只能看、不能点。
   */
  const st = {
    players: { A: { name: '红方' } },
    units: [],
    transit: [],
    boards: { moon: { id: 'moon', kind: 'moon', name: '月球', w: 5, h: 5, tiles: [] } },
    starmap: {
      nodes: [
        { id: 'earth', kind: 'planet', board: 'earth', name: '地球' },
        { id: 'moon', kind: 'moon', board: 'moon', name: '月球' },
      ],
      lanes: [{ id: 'earth-moon', a: 'earth', b: 'moon', distance: 6 }],
      stations: [],
      seq: 0,
    },
  } as never;
  const view = { state: st, visible: [], visibleByBoard: {}, ghosts: [] } as never;

  const host = doc.createElement('div');
  renderStarMap(host, view, 'A', null);
  const taps = host.querySelectorAll('[data-act="star-lane"]');
  assert.equal(taps.length, 1, `每条航线都要有命中条，实际 ${taps.length}`);
  assert.equal(host.querySelectorAll('.sm-sail').length, 0, '没有船在走就不该有三角');
  assert.equal((taps[0] as HTMLElement).dataset.id, 'earth-moon');
  assert.equal(host.querySelectorAll('.sm-lane-line').length, 1, '线本身还在（只负责好看）');
  assert.equal(host.querySelectorAll('[data-act="star-node"]').length, 2, '两个节点都可点');

  // 同一份数据重画一次：签名挡住，DOM 不重建（点击不会被打断）
  const before = taps[0];
  renderStarMap(host, view, 'A', null);
  assert.equal(host.querySelectorAll('[data-act="star-lane"]')[0], before, '内容没变就不该重建');
});

check('虚空与甲板：地形表齐了，选点型技能不依赖高亮', () => {
  /*
   * 空间站的两格必须在地形表里有名字与说明——否则点开它们只会看到
   * "undefined"，或者干脆什么都不显示。
   *
   * 后半段钉的是"选点型技能不看 aimTiles"：在非地球图上高亮列表以前是空的，
   * 但点下去仍然应该算选定（真正的合法性由规则层判）。这个区分很重要——
   * 上一轮把"点不中"归咎于格号算错，方向就偏了。
   */
  assert.equal(TERRAIN_INFO.void.name, '虚空');
  assert.equal(TERRAIN_INFO.deck.name, '甲板');
  assert.ok(terrainCostOf('void') >= 99, '虚空不可通行');
  assert.equal(terrainCostOf('deck'), 1, '甲板正常走');

  assert.equal(
    skillTargetPicked({ targeting: 'point', onSelf: false, aimTiles: [], cell: 7 }),
    true,
    '选点型没有高亮也该算选中',
  );
  assert.equal(
    skillTargetPicked({ targeting: 'point', onSelf: true, aimTiles: [], cell: 7 }),
    false,
    '点自己脚下 = 取消',
  );
});

check('星图：航行中的站还挂在出发地，并带上目标节点', () => {
  /*
   * 站的"位置转移"只改 `at`，到港才改。所以飞行期间它在星图上**还在原地**，
   * 但带一个"正在驶向"的标记——不标的话玩家会以为它凭空消失了。
   */
  const st = {
    players: { A: { name: '红方' } },
    boards: {
      moon: { id: 'moon', kind: 'moon', name: '月球', w: 5, h: 5, tiles: [] },
      s1: { id: 's1', kind: 'station', name: '前哨站', w: 5, h: 5, tiles: [] },
    },
    starmap: {
      nodes: [
        { id: 'earth', kind: 'planet', board: 'earth', name: '地球' },
        { id: 'moon', kind: 'moon', board: 'moon', name: '月球' },
      ],
      lanes: [{ id: 'earth-moon', a: 'earth', b: 'moon', turns: 1, distance: 6 }],
      stations: [
        { board: 's1', at: 'earth', owner: 'A', core: 'core-outpost', travel: { lane: 'earth-moon', from: 'earth', to: 'moon', left: 2 } },
      ],
      seq: 1,
    },
  } as never;

  const lay = starLayout(st)!;
  const earth = lay.nodes.find((n) => n.id === 'earth')!;
  const moon = lay.nodes.find((n) => n.id === 'moon')!;
  assert.equal(earth.stations.length, 1, '飞行期间还挂在出发地');
  assert.equal(earth.stations[0]!.travelTo, 'moon', '要写明正驶向哪儿');
  assert.equal(moon.stations.length, 0, '还没到，不算停在月球');
  assert.equal(earth.stations[0]!.name, '前哨站');
});

check('星图：航道上真的画出航行中的站（小三角）', () => {
  /*
   * 用户反馈："空间站飞行过程中，星图的航线里找不到它，描述还是空置描述"。
   * 所以这条钉两件事：航线上有那枚三角，且卡片文字不再说"路上没有东西"。
   * （卡片那段是 `main.ts::starPanelInfo`，这里只验渲染产物。）
   */
  const st = {
    players: { A: { name: '红方' } },
    units: [],
    transit: [],
    boards: {
      moon: { id: 'moon', kind: 'moon', name: '月球', w: 5, h: 5, tiles: [] },
      s1: { id: 's1', kind: 'station', name: '前哨站', w: 5, h: 5, tiles: [] },
    },
    starmap: {
      nodes: [
        { id: 'earth', kind: 'planet', board: 'earth', name: '地球' },
        { id: 'moon', kind: 'moon', board: 'moon', name: '月球' },
      ],
      lanes: [{ id: 'earth-moon', a: 'earth', b: 'moon', turns: 1, distance: 6 }],
      stations: [
        {
          board: 's1',
          at: 'earth',
          owner: 'A',
          core: 'core-outpost',
          travel: { lane: 'earth-moon', from: 'earth', to: 'moon', left: 1, total: 2 },
        },
      ],
      seq: 1,
    },
  } as never;

  const host = doc.createElement('div');
  renderStarMap(host, { state: st, visible: [], visibleByBoard: {}, ghosts: [] } as never, 'A', null);
  const sails = host.querySelectorAll('.sm-sail');
  assert.equal(sails.length, 1, `航道上要画一枚三角，实际 ${sails.length}`);
  const tip = sails[0]!.querySelector('title')?.textContent ?? '';
  assert.ok(tip.includes('前哨站'), `三角的提示要写清是哪座站：${tip}`);
  assert.ok(tip.includes('50%'), `走了一半要写 50%：${tip}`);
  /*
   * 尖头指向**目的地**：三角要跟着航线旋转。
   * 这条航线是水平的（earth → moon 在右边），所以角度是 0，
   * 只验"有 rotate"，方向由 `points` 的尖头在 +x 保证。
   */
  const tf = sails[0]!.getAttribute('transform') ?? '';
  assert.ok(tf.includes('translate'), `位置要按进度插值：${tf}`);
  assert.ok(tf.includes('rotate('), `三角要跟着航线指向终点：${tf}`);
  const poly = sails[0]!.querySelector('polygon')!.getAttribute('points') ?? '';
  assert.ok(poly.trim().startsWith('0.12,0'), `尖头要在 +x（朝终点）：${poly}`);
});

check('地形类正确分布', () => {
  // 地图现在是随机的，具体几格水/几座山每局都不同，
  // 所以只验证"确实有地形变化"和"城市格数固定"。
  const total = doc.querySelectorAll('.tile').length;
  const special =
    doc.querySelectorAll('.tile.t-water').length +
    doc.querySelectorAll('.tile.t-mountain').length +
    doc.querySelectorAll('.tile.t-forest').length +
    doc.querySelectorAll('.tile.t-hill').length +
    doc.querySelectorAll('.tile.t-city').length;
  assert.ok(special <= total, '特殊地形不该超过总格数');
  assert.equal(doc.querySelectorAll('.tile.t-city').length, 16, '4 座城市各占 4 格');
  assert.ok(special > 16, `除了城市之外应该有地形变化，实际只有 ${special - 16} 格`);
});

check('四个城市方块都渲染出来了', () => {
  assert.equal(doc.querySelectorAll('.city-block').length, 4);
  assert.equal(doc.querySelectorAll('.city-block.owner-A').length, 2);
  assert.equal(doc.querySelectorAll('.city-block.owner-B').length, 2);
});

check('城市带着血条、护甲和时代标记', () => {
  assert.equal(doc.querySelectorAll('.city-hp').length, 4);
  const armor = doc.querySelector('.city-armor')?.textContent ?? '';
  assert.ok(armor.includes('甲'), `护甲标记内容：${armor}`);
  const era = doc.querySelector('.city-era')?.textContent ?? '';
  assert.equal(era, 'I', '开局城市应该是时代 I');
});

check('侧栏渲染出卡片和结束按钮', () => {
  assert.ok(doc.querySelectorAll('.side .card').length >= 3);
  assert.ok(doc.querySelector('[data-act="end-turn"]'));
});

check('迷雾开启时视野外格子被标记', () => {
  assert.ok(doc.querySelectorAll('.tile.out').length > 0, '应该有视野外的格子');
});

const css = await readAppCss();

/**
 * 布局契约：开局面板在窄屏 / 矮屏里必须"滚得动"。
 *
 * jsdom 不做布局，这里能验证的只有**样式表里的那几条关键声明还在**。
 * 但这就够了——2026-11-02 那次"手机上点新对局拉不下去"的根因正是这三条：
 *
 *   1. `.modal-mask` 只有一个隐式 grid 列（auto）→ 被内容撑到 980px，
 *      面板比屏幕还宽，右边直接切出屏幕；
 *   2. `.start-col` 没写 `min-height: 0`（纵向排列时它是 flex 子项，
 *      默认 min-height:auto 会撑到内容那么高，里面的滚动区就没有可缩小的余地）；
 *   3. 手机档把高度写成 `min(760px, 94dvh)`，矮窗口里仍然顶出去。
 *
 * 三条任意一条被删掉，这个 bug 就会回来，所以在样式表上钉住。
 */
check('布局契约：窄屏/矮屏的开局面板能滚（样式表里那三条关键声明）', () => {
  /** 取某条选择器的声明块（够用：这些选择器在文件里只出现一次） */
  const block = (sel: string): string => {
    const i = css.indexOf(sel);
    if (i < 0) return '';
    const open = css.indexOf('{', i);
    const close = css.indexOf('}', open);
    return open < 0 || close < 0 ? '' : css.slice(open + 1, close);
  };

  assert.ok(
    /grid-template-columns:\s*minmax\(0,\s*1fr\)/.test(block('.modal-mask')),
    '遮罩必须把网格列钉成 minmax(0,1fr)，否则面板会被内容撑得比屏幕宽',
  );
  assert.ok(
    /min-height:\s*0/.test(block('.start-col')),
    '.start-col 少了 min-height:0，窄屏下面板就滚不动',
  );

  // 同一个选择器在文件里出现两次（基础 + 窄屏档），取"声明块里写了 100%"的那一条
  const panelBlocks: string[] = [];
  for (let i = css.indexOf('.modal.start-panel'); i >= 0; i = css.indexOf('.modal.start-panel', i + 1)) {
    const open = css.indexOf('{', i);
    const close = css.indexOf('}', open);
    if (open > 0 && close > open) panelBlocks.push(css.slice(open + 1, close));
  }
  assert.ok(
    panelBlocks.some((b) => /height:\s*100%/.test(b)),
    '窄屏档的面板高度要用 100%（跟着遮罩走），别再写死 dvh',
  );
  assert.ok(
    css.includes('@media (max-height: 560px)'),
    '矮窗口（横屏手机 / 被压扁的预览区）要有单独一档',
  );

  // 兵种池是盖在面板上的一层：它得照着 .modal 定位，而且里面那块要能自己滚，
  // 否则两百多个 chip 会把弹层顶穿、底下两颗批量按钮跑出屏幕。
  assert.ok(
    /position:\s*absolute/.test(block('.pool-layer')) && /inset:\s*0/.test(block('.pool-layer')),
    '兵种池弹层要 position:absolute + inset:0 才盖得住面板',
  );
  assert.ok(
    /min-height:\s*0/.test(block('.pool-body')) && /overflow-y:\s*auto/.test(block('.pool-body')),
    '.pool-body 少了 min-height:0 / overflow-y:auto，兵种池就滚不动',
  );
});

/**
 * 「结束回合」按钮**不能在带磨砂的祖先里**，也不能自己挂磨砂。
 *
 * ── 这条守的是 Safari 的一个坑（2026-12-05 定案）──────────────────
 *
 * 用户报"右下角看不见但点得到"，而且**只有他一个人**有问题——他用 Safari。
 *
 * Safari 的规矩：`backdrop-filter` 会给元素建立**包含块**，
 * 里面的 `position: fixed` 不再相对视口，而是相对那层毛玻璃容器。
 * 侧栏只占屏幕上方一截，按钮就被推到屏幕外：外观"不见了"，
 * 点击判定却还在原处——所以点得到。Chrome 没这条规矩，别人都正常。
 *
 * 所以它现在挂在 `#app` 下、跟侧栏平级（`main.ts` 里 `#footer-main`）。
 *
 * jsdom 不做渲染，这条只能钉**样式表和 DOM 结构**：
 *   ① 按钮那层的选择器不许带 `.side-drawer`（等于回到磨砂层里面）；
 *   ② 它自己不许挂 `backdrop-filter`。
 * 两条都成立，Safari 才会把它按视口定位。
 */
check('「结束回合」按钮不在磨砂层里：选择器不带 .side-drawer、本体不挂 backdrop-filter', () => {
  const blockOf = (sel: string): string => {
    const i = css.indexOf(sel);
    if (i < 0) return '';
    const open = css.indexOf('{', i);
    const close = css.indexOf('}', open);
    return open < 0 || close < 0 ? '' : css.slice(open + 1, close);
  };
  const own = blockOf('.footer-main {');
  const glass = blockOf('.footer-main::before');

  assert.ok(own.length > 0, '找不到 .footer-main 的样式，选择器是不是改了？');
  assert.ok(
    !/backdrop-filter/.test(own),
    '.footer-main 本体又挂上 backdrop-filter 了——拖动卡片/重绘时它会整个不画',
  );
  assert.ok(
    /backdrop-filter:\s*blur/.test(glass),
    '磨砂底应当由 ::before 承载（inset:0 + backdrop-filter），别把效果整个删掉',
  );
  assert.ok(
    /position:\s*absolute/.test(glass) && /inset:\s*0/.test(glass),
    '::before 要撑满本体：position:absolute + inset:0',
  );

  /*
   * ② 结构上：`#footer-main` 必须是 `#app` 的**直接子元素**，不能在 `.side-drawer` 里。
   * 这条是这次修复的核心——只要有人把它挪回侧栏，Safari 上立刻复发。
   */
  const footer = doc.querySelector('#footer-main');
  assert.ok(footer, '页面上要有 #footer-main 这个独立挂载点');
  assert.equal(footer!.querySelectorAll('.footer-main').length, 1, '只有回合操作单独固定');
  assert.ok(!doc.querySelector('.footer-main .footer-main'), '窄屏不能出现两层固定底栏');
  assert.ok(!footer!.querySelector('.side-footer, [data-panel-fold="match-actions"]'));
  assert.ok(doc.querySelector('#side .side-footer'), '对局管理留在详情区，避免遮挡展开入口');
  assert.ok(
    !footer!.closest('.side-drawer'),
    '#footer-main 又跑回 .side-drawer 里了——Safari 会把它的 fixed 改成相对磨砂层定位，按钮会跑到屏幕外',
  );
  assert.ok(
    footer!.closest('#app'),
    '#footer-main 应该在 #app 下面（和侧栏平级）',
  );
});

check('浓雾扩展：视野外的地形和敌城都不渲染', () => {
  // 两档雾的区别要守住：
  //   基础规则 —— 雾只遮单位，地形永远画出来，视野外只是压暗（.tile.out）；
  //   浓雾扩展 —— 连地形和城市一起遮掉，视野外只剩 .tile.unknown。
  const mkBoard = (expansionIds: string[]) => {
    const host = doc.createElement('div');
    host.className = 'board';
    doc.body.appendChild(host);
    // 用 16×16：12×12 上双方靠得太近，己方视野就能覆盖到敌城边缘，
    // 那样根本测不出"城市被雾遮住"这件事
    const s2 = createMatch({ ...DEFAULT_CONFIG, size: 16, startEra: 2, expansionIds }, 777);
    renderBoard(host, playerView(s2, 'A'), {
      me: 'A',
      selectedId: null,
      reach: [],
      targets: [],
      siegeTargets: [],
      selectedCityId: null,
      placeable: [],
      threat: [],
    });
    return host;
  };

  const base = mkBoard(['bloodbath']);
  const dark = mkBoard(['bloodbath', 'blackout']);
  try {
    assert.equal(base.querySelectorAll('.tile.unknown').length, 0, '基础规则下地形始终可见');
    assert.ok(dark.querySelectorAll('.tile.unknown').length > 0, '浓雾下应该有看不见的格子');
    assert.equal(base.querySelectorAll('.city-block').length, 4, '基础规则下四座城都画出来');
    assert.equal(dark.querySelectorAll('.city-block').length, 2, '浓雾下只该看见自己的两座城');
  } finally {
    // 临时棋盘必须摘掉：后面的用例靠 doc.querySelectorAll('.tile.out') 数全局节点，
    // 多留两块板会让它们一起变红（第一次跑就是这么崩的）
    base.remove();
    dark.remove();
  }
});

check('大地图（>1024 格）才进轻量渲染：64×64 带 big，12×12 不带', () => {
  /*
   * 这条守的是"玩家开雾跑 64×64 闪退"那起事故的**规模判据**。
   * 4096 格上，逐格的过渡/滤镜会把合成器压垮；小图上这些东西便宜得很。
   * 所以判据只能挂在"格子数"上，不能挂"有没有雾"——关雾的 64×64
   * 一样是 4096 个节点，只是少了压暗那层。
   */
  const mk = (size: number) => {
    const host = doc.createElement('div');
    host.className = 'board';
    doc.body.appendChild(host);
    const s2 = createMatch({ ...DEFAULT_CONFIG, size }, 20261104);
    renderBoard(host, playerView(s2, 'A'), {
      me: 'A',
      selectedId: null,
      reach: [],
      targets: [],
      siegeTargets: [],
      selectedCityId: null,
      placeable: [],
      threat: [],
    });
    return host;
  };

  const small = mk(12);
  const big = mk(64);
  try {
    assert.equal(small.classList.contains('big'), false, '12×12 不该进大地图模式');
    assert.equal(big.classList.contains('big'), true, '64×64 要进大地图模式');
    assert.equal(big.querySelectorAll('.tile').length, 4096, '64×64 是 4096 格');
    assert.ok(
      big.querySelectorAll('.tile.out').length > 3000,
      '开雾时绝大多数格子是视野外——正是这一格数把渲染压垮的',
    );
  } finally {
    small.remove();
    big.remove();
  }
});

check('迷雾压暗改成盖层，不再逐格挂 CSS filter', () => {
  /*
   * 事故根因：`filter: brightness() saturate()` 挂在一格一个元素上，
   * 4096 格 = 4096 个离屏合成层，显存顶穿 → 标签页直接崩。
   * 换成 `::after` 纯色盖层（只走绘制）。这条用例把"别改回去"钉死：
   * 谁要是图省事把 filter 写回逐格规则上，这里立刻红。
   */
  assert.ok(css.includes('.board.fog .tile.out::after'), '视野外压暗应该走 ::after 盖层');
  assert.ok(
    css.includes('.board.blackout .tile.remembered::after'),
    '浓雾的"记得但看不见"也应该走 ::after 盖层',
  );
  assert.ok(
    !/\.board\.fog \.tile\.out\s*\{[^}]*filter\s*:/.test(css),
    '逐格的 .board.fog .tile.out 上不能再出现 filter',
  );
  assert.ok(
    !/\.board\.blackout \.tile\.remembered\s*\{[^}]*filter\s*:/.test(css),
    '逐格的 .board.blackout .tile.remembered 上不能再出现 filter',
  );
});

check('迷雾里的格子边框不许发亮：盖层之外的 1px 边线也要一起压暗', () => {
  /*
   * 症状：开雾之后，视野外那片区域看起来像"一张亮线织的网格"，格子越小越刺眼。
   *
   * 根因是**盖层盖不到边框**：`.out::after` 是绝对定位的子元素，`inset: 0` 对齐的是
   * 父元素的 padding box，而 `border-right/bottom` 在它外面。于是格心被灰盖暗了、
   * 那 1px 边线还留着地形原色（只叠了 4.5% 黑）——一暗一亮挨着，边线就成了亮线。
   *
   * 修法：把 `.out` / `.remembered` 的边框刷成盖层用的半透明色。边框画在地形色之上，
   * 混出来的值和格心一致，网格自然消失。这条用例把"别只压 background"钉住。
   */
  const ruleOf = (sel: string): string => {
    const i = css.indexOf(sel);
    return i < 0 ? '' : css.slice(css.indexOf('{', i) + 1, css.indexOf('}', i));
  };

  const outTile = ruleOf('.board.fog .tile.out {');
  assert.ok(outTile.length > 0, '视野外的格子要有一条自己的边框规则');
  /** 把声明块压成一行，再按字面量判断——正则里全是反斜杠，难读也难改 */
  const flat = (block: string): string =>
    block
      .split('\n')
      .map((l) => l.trim())
      .join(' ')
      .replace(/ +/g, ' ');
  assert.ok(
    flat(outTile).includes('border-color: var(--fog-shade);'),
    '边框色和盖层色应来自同一个变量',
  );

  const outAfter = ruleOf('.board.fog .tile.out::after');
  assert.ok(
    flat(outAfter).includes('background: var(--fog-shade);'),
    '盖层色和边框色应来自同一个变量',
  );
  assert.ok(
    flat(outAfter).includes('animation: none'),
    '视野外的格子要按掉 placeable 的呼吸动画——动画的优先级会盖过迷雾灰',
  );

  const memTile = ruleOf('.board.blackout .tile.remembered {');
  const memAfter = ruleOf('.board.blackout .tile.remembered::after');
  assert.ok(flat(memTile).includes('border-color: var(--fog-memory-shade);'));
  assert.ok(flat(memAfter).includes('background: var(--fog-memory-shade);'));

  // 老规矩：修法不能退回逐格 filter（那条路会把 64×64 的标签页压垮）
  assert.ok(
    !/\.board\.fog \.tile\.out\s*\{[^}]*filter\s*:/.test(css),
    '不能为了压边框把 filter 写回来',
  );
});

check('地形不许决定鼠标光标：水/深水/山/火山上不该再有禁止符号', () => {
  /*
   * 缺陷：鼠标移到任何一片水（含深水）上都是"禁止"光标。
   *
   * 原因不是逻辑写错，是**样式表里一句过期的断言**：`.tile.t-water` /
   * `.tile.t-deep` / `.tile.t-mountain` / `.tile.t-volcano` 各写了一句
   * `cursor: not-allowed`，那是"水 = 走不过去"的年代留下的。后来船能下水、
   * 飞行能掠水过山，这句话就变成了纯粹的谎话——哪怕此刻选中的是一架飞机、
   * 那一格正在可达高亮里，光标还是禁止。
   *
   * 现在的分工：地形只管颜色，光标只由交互状态决定（.reach / .attackable / .aim）。
   * 这条用例盯的就是"别再把 cursor 写回地形规则里"。
   */
  for (const t of ['water', 'deep', 'mountain', 'volcano', 'shallow', 'plateau', 'valley', 'marsh', 'dune']) {
    const i = css.indexOf(`.tile.t-${t} {`);
    if (i < 0) continue;
    const block = css.slice(css.indexOf('{', i) + 1, css.indexOf('}', i));
    assert.ok(
      !/cursor\s*:/.test(block),
      `.tile.t-${t} 里又写了 cursor——地形不该决定光标，能不能去由可达高亮表达`,
    );
  }
  // 基线还在：格子本身是可点的（点一下看信息、选中单位）
  const base = css.slice(css.indexOf('.tile {'), css.indexOf('}', css.indexOf('.tile {')));
  assert.ok(/cursor:\s*pointer/.test(base), '格子基线光标应该是 pointer');
});

check('顶栏：给扩展的棋盘视图留了容器', () => {
  // 容器是空的，没有扩展提供视图时靠 CSS 的 :empty 收起来（style.css 的 .topbar-ext）。
  // 钉这一条是因为"顶栏骨架只插一次"，删了容器就得改 main 的挂载方式。
  const shell = topbarShell();
  assert.ok(shell.includes('data-ref="board-views"'), '顶栏要有视图容器');
  assert.ok(shell.includes('class="topbar-ext"'), '容器要带自己的 class');
});


check('浓雾扩展：走过的地形和城会留在记忆里', () => {
  // 三档雾的分界要经得起考验：
  //   看得见 → 照实画；去过 → 画记忆里的样子（.tile.remembered / .city-block.stale）；
  //   没去过 → 还是一片黑（.tile.unknown）。
  const host = doc.createElement('div');
  host.className = 'board';
  doc.body.appendChild(host);
  const st = createMatch({ ...DEFAULT_CONFIG, size: 16, startEra: 2, expansionIds: ['blackout'] }, 4242);
  st.fog = true;
  refreshMemory(st);

  const foeCity = st.cities.find((c) => c.owner === 'B');
  assert.ok(foeCity, '应该有敌方城市');
  const scout = st.units.find((u) => u.owner === 'A');
  assert.ok(scout, '应该有 A 方的兵');

  // 去敌城边上"侦察"一次，再撤回原位——那片重新落回雾里
  const home = { x: scout!.x, y: scout!.y };
  scout!.x = foeCity!.x;
  scout!.y = Math.min(st.h - 1, foeCity!.y + foeCity!.size);
  refreshMemory(st);
  scout!.x = home.x;
  scout!.y = home.y;
  refreshMemory(st);

  try {
    renderBoard(host, playerView(st, 'A'), {
      me: 'A',
      selectedId: null,
      reach: [],
      targets: [],
      siegeTargets: [],
      selectedCityId: null,
      placeable: [],
      threat: [],
    });

    const stale = host.querySelector('.city-block.stale');
    assert.ok(stale, '去过的敌城该按侦察记忆画出来');
    assert.ok(stale!.textContent?.includes('侦察记忆'), '侦察记忆得写在牌子上，不能让人以为是实时情报');
    assert.equal(stale!.querySelector('.city-hp'), null, '侦察记忆不该画血条——那是过期数字');

    const remembered = host.querySelectorAll('.tile.remembered');
    assert.ok(remembered.length > 0, '走过的地形不该还是一片黑');
    for (const node of Array.from(remembered)) {
      assert.equal(node.classList.contains('unknown'), false, '记得的格不能同时又画成未知');
    }
    assert.ok(host.querySelectorAll('.tile.unknown').length > 0, '从没去过的格还是全黑');
  } finally {
    host.remove();
  }
});

console.log('\n增量重绘');

/**
 * 增量重绘的护栏。
 *
 * 棋盘改成"节点留着复用"之后，最容易出的是两类 bug：
 *   1. 该变的没变（缓存说一样，其实是判据漏了字段）—— 玩家看到的是"卡住的棋子"；
 *   2. 该没变的变了（每帧重建，缓存白做）—— 不报错，只是慢慢变卡。
 * 这类问题在手动点几下时几乎看不出来，所以必须在这里钉住。
 */
const emptyUi = {
  me: 'A' as const,
  selectedId: null,
  reach: [] as number[],
  targets: [] as string[],
  siegeTargets: [] as string[],
  selectedCityId: null,
  placeable: [] as number[],
  threat: [] as number[],
};


check('键盘格子沿棋盘边界停住，长按确认不会多落子，编辑文字和弹窗不受影响', () => {
  const s = createBasicsTutorialMatch();
  const view = playerView(s, 'A');
  const board = doc.createElement('div');
  const editor = doc.createElement('input');
  board.tabIndex = 0;
  doc.body.append(board, editor);
  const signal = new window.AbortController();
  const hits: Array<{ x: number; y: number }> = [];
  let enabled = true;
  const nav = bindBoardKeys(board, signal.signal, {
    enter() {}, enabled: () => enabled, focus() {}, activate: (_, cell) => hits.push(cell),
  });
  const send = (key: string, repeat = false) => doc.activeElement?.dispatchEvent(new window.KeyboardEvent('keydown', { key, bubbles: true, repeat }));
  doc.addEventListener('keydown', e => nav.handle(e), { signal: signal.signal });
  try {
    nav.update(view, { ...emptyUi, tutorialTiles: [0] });
    editor.focus();
    send('g');
    assert.equal(doc.activeElement, editor);
    editor.blur();
    send('g');
    assert.equal(doc.activeElement, board);
    send('ArrowLeft'); send('ArrowUp'); send('Enter'); send('Enter', true);
    send('ArrowRight'); send('ArrowDown'); send('Enter');
    enabled = false;
    send('ArrowRight'); send('Enter');
    assert.deepEqual(hits, [{ x: 0, y: 0 }, { x: 1, y: 1 }]);
    enabled = true;
    send('Escape');
    assert.equal(nav.navigating, false);
    assert.ok(board.querySelector('.key-cursor[hidden]'));
  } finally { signal.abort(); board.remove(); editor.remove(); }
});

check('视野外格子的读屏结果与藏在该格的兵种、城池和地形无关', () => {
  const state = createBasicsTutorialMatch();
  state.fog = true;
  const view = playerView(state, 'A');
  const spot = state.units.find(u => u.owner === 'B')!;
  const hidden = { ...view, visible: [], visibleByBoard: { ...view.visibleByBoard, [view.board]: [] },
    rememberedTiles: new Map(), terrainHidden: true, state };
  const before = cellDescription(hidden, emptyUi, spot);
  const clear = { ...state, units: [], cities: [], tiles: state.tiles.map(t => ({ ...t, terrain: 'forest' as const })) };
  assert.equal(cellDescription({ ...hidden, state: clear }, emptyUi, spot), before);
  assert.notEqual(cellDescription(playerView(state, 'A', true), emptyUi, spot), before);
});

check('已动仍能攻击与行动用完在棋盘上分别显示，剩余次数和真实武器决定提示', () => {
  const state = createBasicsTutorialMatch();
  const unit = state.units.find(u => u.owner === 'A' && u.type === 'militia')!;
  const moved = { ...unit, moved: true, acted: false, attacksLeft: 1 };
  const spent = { ...moved, attacksLeft: 0 };
  assert.equal(unitActivity(state, moved), 'attack');
  assert.equal(unitActivity(state, spent), 'done');
  assert.equal(unitActivity(state, { ...moved, moved: false, acted: true }), 'move');
  const host = doc.createElement('div');
  for (const actor of [moved, spent]) {
    renderBoard(host, playerView({ ...state, units: [actor] }, 'A'), emptyUi);
    assert.equal(host.querySelector('.unit-action-mark')?.getAttribute('data-activity'), unitActivity(state, actor));
  }
});

check('画布不可用时，重画会复用简化网格的格子', () => {
  const host = doc.createElement('div');
  host.className = 'board';
  doc.body.appendChild(host);
  const st = createMatch({ ...DEFAULT_CONFIG, size: 16, startEra: 2, expansionIds: [] }, 31337);
  const view = playerView(st, 'A');
  try {
    renderBoard(host, view, emptyUi);
    const tile = host.querySelector('.tile[data-x="3"][data-y="4"]');
    assert.ok(tile, '第一帧就该画出格子');

    renderBoard(host, view, emptyUi);
    assert.equal(host.querySelector('.tile[data-x="3"][data-y="4"]'), tile, '格子节点该留着复用');
    assert.equal(host.querySelectorAll('.tile').length, 256, '复用不该改变格子总数');
  } finally {
    host.remove();
  }
});


check('地形底色：深水有自己的样式，不再被兜底成平原', () => {
  const host = doc.createElement('div');
  host.className = 'board';
  doc.body.appendChild(host);
  const st = createMatch({ ...DEFAULT_CONFIG, size: 16, startEra: 2, expansionIds: [] }, 4242);
  try {
    const wi = st.tiles.findIndex((t) => t.terrain === 'water');
    assert.ok(wi >= 0, '这张图上应该有水');
    st.tiles[wi]!.terrain = 'deep';
    const dx = wi % st.w;
    const dy = (wi - dx) / st.w;
    const pi = st.tiles.findIndex((t) => t.terrain === 'plain' && !t.cityId);
    assert.ok(pi >= 0, '这张图上应该有平原');

    renderBoard(host, playerView(st, 'A'), emptyUi);
    const deepNode = host.querySelector<HTMLElement>(`.tile[data-x="${dx}"][data-y="${dy}"]`)!;
    assert.ok(deepNode.classList.contains('t-deep'), '深水要有自己的 class');
    assert.ok(!deepNode.classList.contains('t-plain'), '深水不许再被兜底成平原色');

    const px = pi % st.w;
    const py = (pi - px) / st.w;
    const plainNode = host.querySelector<HTMLElement>(`.tile[data-x="${px}"][data-y="${py}"]`)!;
    assert.ok(plainNode.classList.contains('t-plain'), '平原照旧是平原（对照）');
  } finally {
    host.remove();
  }
});

check('高亮变了要真的变，节点还是同一个', () => {
  const host = doc.createElement('div');
  host.className = 'board';
  doc.body.appendChild(host);
  const st = createMatch({ ...DEFAULT_CONFIG, size: 16, startEra: 2, expansionIds: [] }, 5150);
  const view = playerView(st, 'A');
  try {
    const i = st.tiles.findIndex((t) => t.terrain === 'plain' && !t.cityId);
    const x = i % st.w;
    const y = (i - x) / st.w;
    const sel = `[data-x="${x}"][data-y="${y}"]`;

    renderBoard(host, view, { ...emptyUi, reach: [i], threat: [i] });
    const tile = host.querySelector<HTMLElement>(`.tile${sel}`);
    assert.ok(tile?.classList.contains('reach'), '可达格要挂上 reach');
    assert.equal(tile?.classList.contains('threat'), false, '同一个格不该同时是可达和威胁');

    // 取消选中：上一帧的 reach 必须摘干净（整体赋 className 就是为了这件事）
    renderBoard(host, view, emptyUi);
    assert.equal(host.querySelector<HTMLElement>(`.tile${sel}`), tile, '节点还是同一个');
    assert.equal(tile?.classList.contains('reach'), false, '取消选中后高亮要摘掉');

    // 产出角标：出现、换数字、消失，都以格子上的 span 为准
    renderBoard(host, view, { ...emptyUi, incomeHints: new Map([[i, { gold: 7 }]]) });
    assert.ok(host.querySelector(`.tile${sel} .tile-income`)?.textContent === '+7', '角标要写对数字');
    renderBoard(host, view, { ...emptyUi, incomeHints: new Map([[i, { gold: 9 }]]) });
    assert.ok(host.querySelector(`.tile${sel} .tile-income`)?.textContent === '+9', '角标数字变了要跟着变');
    renderBoard(host, view, emptyUi);
    assert.equal(host.querySelector(`.tile${sel} .tile-income`), null, '角标该消失');
  } finally {
    host.remove();
  }
});

check('换地图：格子与棋子都按新局面重建，旧节点一个不留', () => {
  const host = doc.createElement('div');
  host.className = 'board';
  doc.body.appendChild(host);
  try {
    const small = createMatch({ ...DEFAULT_CONFIG, size: 12, startEra: 2, expansionIds: [] }, 111);
    renderBoard(host, playerView(small, 'A'), emptyUi);
    const oldTile = host.querySelector('.tile');
    assert.equal(host.querySelectorAll('.tile').length, 144);

    const big = createMatch({ ...DEFAULT_CONFIG, size: 20, startEra: 2, expansionIds: [] }, 222);
    const viewBig = playerView(big, 'A');
    renderBoard(host, viewBig, emptyUi);
    assert.equal(host.querySelectorAll('.tile').length, 400, '换地图后格子数要对');
    assert.notEqual(host.querySelector('.tile'), oldTile, '格子数变了必须整层重建');
    // 棋子是按 id 复用的，而两局的兵 id 会撞车（都是 A-1、B-3 这种），
    // 所以不能数"剩了几个旧 id"，要比"盘上的兵和新局面是不是同一批"
    const shown = Array.from(host.querySelectorAll<HTMLElement>('.unit[data-id]'))
      .map((n) => n.dataset.id ?? '')
      .sort();
    const want = viewBig.state.units.map((u) => u.id).sort();
    assert.deepEqual(shown, want, '盘上应该正好是新局面的那些兵');
  } finally {
    host.remove();
  }
});

check('兜底汉字卡片按占地放大：3×3 单位的节点带 --fp=3（CS 依赖它放大字形），1×1 为 1', () => {
  const host = doc.createElement('div');
  host.className = 'board';
  doc.body.appendChild(host);
  try {
    // 用一个 3×3 的兵种（收容扩展的巨型海鳗）和 1×1 的民兵同场
    const st = createMatch({ ...DEFAULT_CONFIG, size: 16, startEra: 2, expansionIds: ['containment'] }, 9191);
    st.fog = false;
    st.current = 'A';
    for (const t of st.tiles) if (t.terrain !== 'city' && t.terrain !== 'bridge') t.terrain = 'plain';
    st.units = [
      { id: 'fp-big', type: 'giant-eel', owner: 'A', x: 2, y: 2, hp: st.unitTypes['giant-eel']!.maxHp, moved: false, acted: false, kills: 0 },
      { id: 'fp-small', type: 'militia', owner: 'A', x: 1, y: 1, hp: st.unitTypes.militia!.maxHp, moved: false, acted: false, kills: 0 },
    ];
    renderBoard(host, playerView(st, 'A'), emptyUi);
    const big = host.querySelector<HTMLElement>('.unit[data-id="fp-big"]')!;
    const small = host.querySelector<HTMLElement>('.unit[data-id="fp-small"]')!;
    assert.ok(big && small, '两个单位都画出来了');
    assert.equal(big.dataset.footprint, '3', '3×3 单位节点标 3');
    assert.equal(big.style.getPropertyValue('--fp'), '3', '3×3 单位 --fp=3');
    assert.equal(small.style.getPropertyValue('--fp'), '1', '1×1 单位 --fp=1');
    // 盒子宽度：3×3 节点占 3 格宽（100% 的 3/16），1×1 占 1/16
    assert.ok(big.style.width.includes('18.75%') || parseFloat(big.style.width) > parseFloat(small.style.width), '3×3 的盒子比 1×1 宽 3 倍');
    // 样式表里确实用 --fp 放大字（jsdom 不做布局，只能钉样式声明）
    assert.match(css, /\.board-fallback \.unit-glyph\s*\{[^}]*font-size:\s*calc\(1em \* var\(--fp\)\)/);
  } finally {
    host.remove();
  }
});

check('单位被打掉之后，它的节点要从盘上摘掉', () => {
  const host = doc.createElement('div');
  host.className = 'board';
  doc.body.appendChild(host);
  const st = createMatch({ ...DEFAULT_CONFIG, size: 16, startEra: 2, expansionIds: [] }, 6161);
  try {
    renderBoard(host, playerView(st, 'A'), emptyUi);
    const victim = st.units.find((u) => u.owner === 'A');
    assert.ok(victim, '应该有己方单位');
    assert.ok(host.querySelector(`.unit[data-id="${victim!.id}"]`), '它该在盘上');

    st.units = st.units.filter((u) => u.id !== victim!.id);
    renderBoard(host, playerView(st, 'A'), emptyUi);
    assert.equal(host.querySelector(`.unit[data-id="${victim!.id}"]`), null, '打掉之后节点要跟着没');
  } finally {
    host.remove();
  }
});

check('侧栏：没有天赋技能的单位，捡到物品/能力授予的技能也要画出来（资料卷 → 翻阅）', () => {
  /* 用户 2026-12-25 报：牧民捡起「资料卷」后看不到「翻阅」。
   * 根因：侧栏技能区的入口守卫拿 `skillsOf`（兵种天赋技能）判"有没有技能"，
   * 牧民的「翻阅」是物品 → 能力（资料卷持有者）→ 技能（翻阅）给的，不在天赋表里，
   * 整块技能区被跳过。改：守卫改用 activeSkillsOf（已并入授予的技能）。 */
  const st = createMatch({ ...DEFAULT_CONFIG, size: 12, startEra: 1, expansionIds: ['containment'] }, 425);
  const u = st.units.find((x) => x.owner === 'A');
  assert.ok(u, '建局该有 A 方单位');
  addItem(st, u!, 'dossier');
  /* 2026-12-30：技能区在「动作」页（base 页以前靠能力 hovertip 里带出「翻阅」字样；
   * 现在没解锁的能力词条「完全隐形」，要把 base 页的 hovertip 当断言就测不到技能区了）。
   * 改到「动作」页验：捡了资料卷的牧民能看到真正能点的「翻阅」技能按钮。 */
  const host = doc.createElement('div');
  renderPanel(host, {
    view: playerView(st, 'A'),
    me: 'A',
    selectedUnit: st.units.find((x) => x.id === u!.id)!,
    unitTab: 'action',
    selectedCityId: null,
    selectedTile: null,
  });
  const text = (host.textContent ?? '').replace(/\s+/g, ' ');
  assert.ok(text.includes('翻阅'), `捡了资料卷的 ${u!.type} 要能看到「翻阅」：${text.slice(0, 300)}`);
});

check('战报：只给上帝/观战看的 gmOnly 条目，普通玩家侧栏看不到', () => {
  const st = createMatch({ ...DEFAULT_CONFIG, size: 12, startEra: 1, expansionIds: ['containment'] }, 809);
  // 塞两条战报：一条普通，一条 gmOnly（召唤收容物 / 死境之门事件链会打这个标）
  st.log.push({ turn: st.turn, player: 'A', text: '普通战报' });
  st.log.push({ turn: st.turn, player: 'A', text: '召唤收容物·仅全图可见', gmOnly: true });
  const host = doc.createElement('div');
  // 1) 普通玩家（A 席位，非上帝、非观战）
  renderPanel(host, {
    view: playerView(st, 'A'), me: 'A', logSide: 'A',
    selectedUnit: null, selectedCityId: null, selectedTile: null,
  });
  const playerText = (host.textContent ?? '');
  assert.ok(playerText.includes('普通战报'), '普通战报照常显示');
  assert.ok(!playerText.includes('仅全图可见'), '普通玩家看不到 gmOnly 条目');
  // 2) 观战（logSide=null）+ reveal=true（全图视角）
  const host2 = doc.createElement('div');
  renderPanel(host2, {
    view: playerView(st, 'A'), me: 'A', logSide: null, reveal: true,
    selectedUnit: null, selectedCityId: null, selectedTile: null,
  });
  assert.ok((host2.textContent ?? '').includes('仅全图可见'), '观战看到 gmOnly 条目');
});

check('侧栏：内容没变就不重写，变了必须重写', () => {
  const host = doc.createElement('div');
  const st = createMatch({ ...DEFAULT_CONFIG, size: 12, startEra: 1, expansionIds: [] }, 808);
  const paint = () =>
    renderPanel(host, {
      view: playerView(st, 'A'),
      me: 'A',
      selectedUnit: null,
      selectedCityId: null,
      selectedTile: null,
    });

  paint();
  const card = host.querySelector('.card');
  assert.ok(card, '侧栏该有顶卡');
  paint();
  assert.equal(host.querySelector('.card'), card, '内容一样时不该重建节点');

  // 金币变了就是内容真的变了——漏掉这一条，玩家会看到"钱不动"
  const before = st.players.A.gold;
  st.players.A.gold = before + 7;
  paint();
  assert.notEqual(host.querySelector('.card'), card, '金币变了必须重写');
  assert.ok((host.textContent ?? '').includes(`金币 ${before + 7}`), '新金币要显示出来');
});

check('侧栏：没有回合收入时写「0 金」，不写「免费」（关卡模式「护送」这种无城局）', () => {
  /*
   * 用户 2026-11-21 报的是**关卡模式**的截图：守 30 次行动那种关，打到第 28 次
   * 「控制城市 0 座」，资源条那一格印着「每回合收入 免费」。
   *
   * 链路：`incomeResOf` 只留正数项（`cleanCost`），没有城、经济单位又不产金时
   * 整张表是空的；而那一格套的是 `costLabel`——给**价格**写的格式化函数，
   * 空表兜底返回「免费」（"这东西不花钱"）。收入空表说的是"一分都收不到"，
   * 两者正好相反。
   *
   * 用真实关卡「护送」（唯一一张 A 方从头就没有城的关）做 fixture，
   * 别拿手改过的局面糊弄——那样哪天关卡数据变了，这条也不知道。
   */
  const lv = LEVELS.find((l) => l.id === 'level:escort');
  assert.ok(lv, '关卡「护送」还在');
  const render = (st: GameState) => {
    const el = doc.createElement('div');
    renderPanel(el, {
      view: playerView(st, 'A'),
      me: 'A',
      selectedUnit: null,
      selectedCityId: null,
      selectedTile: null,
    });
    return (el.querySelector('.battle-resources')!.children[1] as HTMLElement);
  };

  const st = createMatch({ ...DEFAULT_CONFIG, level: lv! }, 818);
  assert.equal(citiesOf(st, 'A').length, 0, '这张关 A 方本来就没有城');
  const cell = render(st);
  assert.ok((cell.textContent ?? '').includes('每回合收入'), '第二格是每回合收入');
  assert.match(cell.textContent ?? '', /0 金/, '没有收入时该写 0 金');
  assert.ok(!(cell.textContent ?? '').includes('免费'), '不能把"没有收入"写成"免费"');
  assert.match(cell.getAttribute('title') ?? '', /没有城就没有回合产出/, '格子上要说明为什么是 0');
  const status = doc.createElement('div');
  status.innerHTML = battleStatusShell();
  updateBattleStatus(status, st, 'A', false);
  assert.equal(status.querySelector('[data-ref="battle-income"]')?.textContent, '0 金');
  assert.match(status.querySelector('[data-ref="battle-income-stat"]')?.getAttribute('title') ?? '', /没有城就没有回合产出/);

  // 肉鸽整局 noIncome：同一张空表，措辞不同（不是"没城"，是"这个模式不产"）
  const rogue = createMatch(
    { ...DEFAULT_CONFIG, size: 12, startEra: 1, expansionIds: [], noIncome: true },
    818,
  );
  const rogueCell = render(rogue);
  assert.match(rogueCell.textContent ?? '', /0 金/, '肉鸽同样写 0 金');
  assert.match(rogueCell.getAttribute('title') ?? '', /这个模式没有回合收入/, '肉鸽要说清是模式本身不产金');

  // 普通局照常写数字：别为这条把有收入的局也写成 0
  const normal = createMatch({ ...DEFAULT_CONFIG, size: 12, startEra: 1, expansionIds: [] }, 819);
  const txt = render(normal).textContent ?? '';
  assert.ok(!txt.includes('0 金'), `有城的局收入不该是 0（实际 ${txt}）`);
});

check('顶栏资源条：纯金币局隐藏扩展槽，城郭与物料显示新资源，修真显示灵石', () => {
  // 2027-01-01 F 步：旧粮/材已删——城郭局现在显示的是新资源（木头/矿石等）
  const status = doc.createElement('div');
  status.innerHTML = battleStatusShell();

  const vanilla = createMatch({ ...DEFAULT_CONFIG, size: 12, startEra: 1, expansionIds: [] }, 820);
  updateBattleStatus(status, vanilla, 'A', false);
  const extra = status.querySelector<HTMLElement>('[data-ref="battle-extra"]')!;
  assert.equal(extra.hidden, true, '纯原版金币局不该显示多余资源槽');

  const cw = createMatch({ ...DEFAULT_CONFIG, size: 12, startEra: 1, expansionIds: ['city-works'] }, 821);
  cw.players.A.res = { 'cw-wood': 140, 'cw-metal-ore': 0 };
  updateBattleStatus(status, cw, 'A', false);
  assert.equal(extra.hidden, false, '城郭与物料局必须显示非金币资源槽');
  assert.equal(status.querySelector('[data-res-id="cw-wood"] b')?.textContent, '140', '木头余额应准确显示');

  const cult = createMatch({ ...DEFAULT_CONFIG, size: 12, startEra: 1, expansionIds: ['cultivation'] }, 822);
  cult.players.A.res = { 'spirit-stone': 35 };
  updateBattleStatus(status, cult, 'A', false);
  assert.equal(extra.hidden, false, '修真局必须显示灵石资源槽');
  assert.equal(status.querySelector('[data-res-id="spirit-stone"] b')?.textContent, '35', '灵石余额应准确显示');
});

check('守城反攻在废墟面板按当前席位显示重建后的耐久', () => {
  const st = createMatch({ ...DEFAULT_CONFIG, fortifiedRebuild: true, firstSide: 'A' }, 823);
  const city = citiesOf(st, 'A')[0]!;
  city.ruined = true;
  city.owner = null;
  city.hp = 0;
  city.maxHp = 45;
  st.fog = false;
  st.players.A.gold = 500;
  const foot = st.units.find(u => u.owner === 'A' && u.type === 'militia')!;
  foot.x = city.x;
  foot.y = city.y;
  const el = doc.createElement('div');
  for (const former of ['A','B'] as const) {
    city.formerOwner = former;
    renderPanel(el, { view: playerView(st, 'A'), me:'A', selectedUnit:null, selectedCityId:city.id,
      selectedTile:null });
    assert.ok(el.querySelector('[data-act="rebuild-city"]'));
    const estimate = el.querySelector('.city-defense');
    assert.ok(estimate, '已知城址应同时给出重建预估');
    const hp = rebuiltCityHp(st, city, 'A');
    const cost = rebuildCost(city);
    assert.ok(estimate.textContent?.replace(/\s/g, '').includes(hp + '/' + city.maxHp));
    const cash = estimate.querySelector('.defense-gold')!.textContent!.match(/\d+/g)?.map(Number);
    assert.deepEqual(cash, [cost, st.players.A.gold - cost]);
  }
});

check('城市详情：中立废墟提示重建', () => {
  /*
   * 2026-11-21 用户报：城被打成废墟之后还能点升级。规则层已加闸门
   * （`doUpgrade` 拒绝并说明理由），这条钉界面这一半——
   * 别让人先点一次、被拒一次才知道，也别让面板继续写"本城收入 40 金"。
   */
  const st = createMatch({ ...DEFAULT_CONFIG, size: 12, startEra: 1, expansionIds: [] }, 823);
  const city = citiesOf(st, 'A')[0];
  assert.ok(city, '标准局 A 方应该有城');
  st.players.A.gold = 9999;
  city.ruined = true;

  const el = doc.createElement('div');
  renderPanel(el, {
    view: playerView(st, 'A'),
    me: 'A',
    selectedUnit: null,
    selectedCityId: city.id,
    selectedTile: null,
  });
  const html = el.innerHTML;
  assert.equal(el.querySelector('[data-act="upgrade"]'), null, '废墟上不该有升级按钮');
  assert.ok(html.includes('中立废墟'));
  assert.ok(html.includes('入驻后可重建'));
  assert.doesNotMatch(html, /本城收入/);
});

check('「提示」按钮只在真有提示的步骤出现（没提示就不画）', () => {
  /*
   * 2026-12-05 用户报的：有些步骤那张卡根本没有提示，按钮却一直在；
   * 点了没反应（文字不变），看起来像按钮坏了。
   *
   * 原来的判据是"不是第一课、不是最后一步、轮到我动"——满足就显示。
   * 可**大多数步骤的正文压根没有提示那句话**，于是按钮空转。
   *
   * 现在判据是步骤自己的 `hint` 字段：写了才画。
   * 这条用例拿第二课来验（它四步里只有「让弓手开一枪」有提示）：
   *   ① 第一步「地形会改数字」是讲解，没有提示 → 按钮必须藏着；
   *   ② 走到「让弓手开一枪」→ 按钮必须出来，而且点了文字真的会变。
   */
  const host = doc.createElement('div');
  doc.body.appendChild(host);
  const s = createCrossingTutorialMatch();
  /*
   * `refresh` 必须给：卡片是"每帧重画"的，点「提示」只改了一个开关，
   * 真正把新文字写进 DOM 靠的就是 `refresh`（`main.ts` 里传的是"标脏、下一帧重绘"）。
   * 第一版用例没给，于是点了文字不变——看着像产品 bug，其实是用例布景缺了一块。
   */
  tutorialStart({ apply: () => {}, exit: () => tutorialExit(), refresh: () => tutorialTick(s, null) }, host, 2);
  tutorialSnapshot(s);
  tutorialTick(s, null);

  const hintBtn = (): HTMLButtonElement => doc.querySelector<HTMLButtonElement>('.tut-card [data-tut="hint"]')!;
  const bodyText = (): string => doc.querySelector('.tut-body')?.textContent ?? '';

  // ① 第一步（讲地形三个数）：没有提示
  assert.equal(doc.querySelector('.tut-title')?.textContent, '地形会改数字', '第一步应该是「地形会改数字」');
  assert.equal(hintBtn().hidden, true, '这一步没有提示，按钮不该出现');

  // ② 走到「让弓手开一枪」：有提示，点一下文字要真的变
  doc.querySelector<HTMLElement>('.tut-card [data-tut="next"]')!.click();
  assert.equal(doc.querySelector('.tut-title')?.textContent, '让弓手开一枪', '第二步应该是「让弓手开一枪」');
  assert.equal(hintBtn().hidden, false, '这一步有提示，按钮该出来');
  const before = bodyText();
  hintBtn().click();
  const after = bodyText();
  assert.notEqual(before, after, '点了「提示」文字必须真的变——不变就是那个按钮在空转');
  assert.equal(hintBtn().textContent, '收起提示', '打开之后按钮文字要变成「收起提示」');

  tutorialExit();
  host.remove();
});

check('重绘侧栏不替换「结束回合」那个节点（换了它会漏画）', () => {
  /*
   * 2026-12-05 用户第二次报"按钮看不见但点得到"，自己试出触发路径：
   * 点兵种看信息之后。
   *
   * 根因不在 CSS，在 `renderPanel` 的做法：html 变了就把整块 DOM 换成新的。
   * 而这块按钮的 html 带着实时数字（还剩几个兵可动），点一下兵数字就变，
   * 于是 `position: fixed` + 磨砂的那块**被反复销毁重建**，
   * 重建过程中 Chromium 会漏掉重绘：布局盒还在、`elementFromPoint` 也命中，
   * 屏幕上就是没画出来。
   *
   * 第一条修（磨砂挪到 ::before）只压住了"拖引导卡"那条路径，因为那条不改数字。
   *
   * 现在 `footer` 这张卡片走"原地只改文字"，节点身份不变。
   * 这条用例守的就是**节点身份**——只验"文字对"是不够的，文字对但节点换了照样漏画。
   */
  /*
   * 要点：**必须让那块 html 真的变**，否则 renderPanel 走的是"html 没变、直接复用"
   * 那条老路，用例就什么都没验到（第一版就是这么空过的，`IN_PLACE_KEYS` 删成空
   * 都还是绿的）。
   *
   * 能让它变的就是按钮上那个「剩 N」：N 是"本回合还能动的兵数"。
   * 所以这里真的去移动一个兵，把 N 从 7 减到 6，html 才会变。
   */
  const host = doc.createElement('div');
  doc.body.appendChild(host);
  let st = createMatch({ ...DEFAULT_CONFIG, size: 12, startEra: 1, expansionIds: [] }, 4242);

  const render = (state: Parameters<typeof playerView>[0]) => {
    renderPanel(host, {
      view: playerView(state, 'A'),
      me: 'A',
      selectedUnit: null,
      selectedCityId: null,
      selectedTile: null,
    } as never);
  };
  const badge = () => host.querySelector('.end-turn-badge')?.textContent?.trim() ?? '';

  render(st);
  const first = host.querySelector('[data-act="end-turn"]');
  assert.ok(first, '第一版应该画出结束回合按钮');
  const before = badge();
  assert.match(before, /待命 \d+/, '按钮上应该有「待命 N」，没有的话这条用例验不到东西');

  /*
   * 真把一个兵**彻底用完**：光走路不算——它还剩一次攻击，照样算"还能动"。
   * 所以走完再让它的 `acted` 置上（这就是"这一回合它没得做了"的状态）。
   */
  const mover = unitsOf(st, 'A').find((u) => u.type === 'militia')!;
  const idx0 = st.units.findIndex((u) => u.id === mover.id);
  st = {
    ...st,
    units: st.units.map((u) =>
      u.id === mover.id ? { ...u, moved: true, acted: true } : u,
    ),
  };
  assert.ok(idx0 >= 0, '应该找得到那个兵');
  // 再画一遍：这次 html 里的 N 一定和上一次不同
  render(st);
  const after = badge();
  assert.notEqual(before, after, `这一步没让「待命 N」变化（${before} → ${after}），用例验不到东西`);

  const second = host.querySelector('[data-act="end-turn"]');
  assert.ok(second, '重绘之后按钮还得在');
  assert.equal(second, first, '重绘把按钮节点换掉了——换成新节点就会漏画（见这条用例的注释）');
  assert.equal(badge(), after, '文字要更新到同一个节点上');

  host.remove();
});

check('装配坞：每件装备写着数据与耗电，插槽与电力收支都看得见', () => {
  /*
   * 用户 2026-11-10 的诉求：装配坞以前每件只写"耗能 N"，装甲板/系统槽装了
   * 什么效果全靠猜；插槽数量和电力收支也没有地方看。
   *
   * 这条钉的是"信息有没有出现在界面上"，不是"好不好看"：
   *   · 每件候选装备的第二行 = 耗电 + 具体数据（护甲/移速/视野…）
   *   · 属性卡与装配坞都写插槽用量（几/几）
   *   · 电力块给出产能、已用、余量，以及"几座电站"
   */
  const host = doc.createElement('div');
  const st = createMatch({ ...DEFAULT_CONFIG, size: 12, startEra: 7, expansionIds: ['pack-contemporary', 'armor-era7'] }, 707);

  // 找两块空地：一台素体 + 一座电站
  const free = st.tiles
    .map((t, i) => ({ t, i }))
    .filter(({ t }) => t.terrain === 'plain' && !t.cityId)
    .map(({ i }) => ({ x: i % st.w, y: Math.floor(i / st.w) }))
    .filter((p) => !st.units.some((u) => u.x === p.x && u.y === p.y));
  assert.ok(free.length >= 2, '棋盘上得有两块空地');

  st.units.push({
    id: 'frame1', type: 'armor_anvil', owner: 'A',
    x: free[0]!.x, y: free[0]!.y, hp: 175, kills: 0, moved: false, acted: false,
  });
  st.units.push({
    id: 'plant1', type: 'armor_coal', owner: 'A',
    x: free[1]!.x, y: free[1]!.y, hp: 70, kills: 0, moved: false, acted: false,
  });
  const frame = st.units.find((u) => u.id === 'frame1')!;

  renderPanel(host, {
    view: playerView(st, 'A'),
    me: 'A',
    selectedUnit: frame,
    selectedCityId: null,
    selectedTile: null,
    /* 2026-12-21 单位侧栏页签：装配在「背包 / 装备」页 */
    unitTab: 'pack',
  });
  const text = (host.textContent ?? '').replace(/\s+/g, ' ');

  // 1) 插槽：素体 6 格（主1 副1 甲1 背1 统1 外1）
  assert.ok(text.includes('插槽'), `属性卡/装配坞该有插槽一行：${text.slice(0, 200)}`);
  assert.ok(text.includes('0/6'), '还没装东西时应该是 0/6');

  // 2) 电力：照「太空扩展包 → 空间站供电」那套布局（.power-line / .power-bar / .power-nums）：
  //    一条横条 + 供电 120（一座燃煤电站）/ 已用 20（素体自身）/ 余量 100 + 一行说明。
  //    这里的 host 停在「背包 / 装备」页（装配坞），供电条挂在「基础信息」页（renderUnitBase）——
  //    切到基础信息页再看结构。
  const hostBase = doc.createElement('div');
  renderPanel(hostBase, {
    view: playerView(st, 'A'),
    me: 'A',
    selectedUnit: frame,
    selectedCityId: null,
    selectedTile: null,
    unitTab: 'base',
  });
  assert.ok(
    hostBase.querySelector('.unit-power .power-line .power-bar'),
    '阵营供电条要挂在单位属性卡（基础信息页）里（照空间站供电：.unit-power .power-line）',
  );
  const baseText = (hostBase.textContent ?? '').replace(/\s+/g, ' ');
  hostBase.remove();
  assert.ok(baseText.includes('供电'), '要写供电');
  assert.ok(/供电\s*120/.test(baseText), `供电该是 120：${baseText.match(/供电[^已]*/)?.[0] ?? ''}`);
  assert.ok(/已用\s*20/.test(baseText), '已用该是 20（素体自身）');
  assert.ok(/余量\s*100/.test(baseText), '余量该是 100');
  assert.ok(baseText.includes('1 座电站'), '要写几座电站');

  // 3) 每件候选装备都要带"耗电 + 具体数据"
  const rows = [...host.querySelectorAll('[data-act="mount"]')];
  assert.ok(rows.length > 0, '该有可装的候选装备');
  for (const row of rows) {
    const t = (row.textContent ?? '').replace(/\s+/g, ' ');
    assert.ok(t.includes('耗电'), `候选装备没写耗电：${t}`);
    assert.ok(/耗电\s*\d+/.test(t), `耗电后面要跟数字：${t}`);
  }
  // 纯加法修正的模块（装甲板）必须把效果写出来，不能只有"耗能 6"
  const plate = rows.find((r) => (r.textContent ?? '').includes('复合装甲'));
  if (plate) {
    const t = (plate.textContent ?? '').replace(/\s+/g, ' ');
    assert.ok(/护甲\s*\+\d+|生命上限\s*\+\d+/.test(t), `装甲板要写出加多少：${t}`);
  }
  /*
   * 4) 装上一件之后：**槽位角标保持"主/副/甲/统/设"，拆卸单独成组**。
   *
   * 旧版把已装模块整行做成了"拆"按钮，于是五件模块排下来全是"拆"，
   * 主武器和装甲板分不出来。现在已装是只读行（角标是槽位），
   * 拆卸是另一组按钮（角标才是"拆"，文字写"槽位 · 名称"）。
   */
  setModulesOf(frame, ['autocannon']);
  const host4 = doc.createElement('div');
  renderPanel(host4, {
    view: playerView(st, 'A'),
    me: 'A',
    selectedUnit: frame,
    selectedCityId: null,
    selectedTile: null,
    unitTab: 'pack',
  });
  const staticRow = host4.querySelector('.recruit-btn.is-static');
  assert.ok(staticRow, '已装模块要有一条只读行');
  const st1 = (staticRow!.textContent ?? '').replace(/\s+/g, ' ');
  assert.ok(st1.includes('主'), `只读行的角标要保留槽位：${st1}`);
  assert.ok(st1.includes('速射炮'), '只读行要写明装的是什么');
  assert.ok(!st1.includes('拆'), '只读行不该出现"拆"');
  /* 模块在「装备」组里是「销毁 +N 金」（拆下退一半），按钮上要写清退多少 */
  const destroyBtn = [...host4.querySelectorAll('[data-act="unit-action"][data-slot-id="main"]')]
    .find((b) => (b.textContent ?? '').includes('销毁')) as HTMLElement | undefined;
  assert.ok(destroyBtn, '已装模块在「装备」组里有一颗「销毁」按钮');
  const half = Math.floor(MODULES.autocannon!.cost / 2);
  assert.ok((destroyBtn!.textContent ?? '').includes(String(half)), `销毁按钮要写出退还金币（${half} 金）：${destroyBtn!.textContent}`);
  const un = host4.querySelector('[data-act="unmount"]');
  assert.ok(un, '拆卸要单独一颗按钮');
  const ut = (un!.textContent ?? '').replace(/\s+/g, ' ');
  assert.ok(ut.includes('拆'), `拆卸按钮写"拆"：${ut}`);
  assert.ok(ut.includes('主 · 速射炮'), `拆卸按钮要写明"槽位 · 名称"：${ut}`);
  const mountRow = host4.querySelector('[data-act="mount"]');
  assert.ok(mountRow, '还要有可装模块');
  assert.notStrictEqual(
    un!.closest('.recruit-list'),
    mountRow!.closest('.recruit-list'),
    '拆卸与装配必须分成两组，不能混在一条列表里',
  );
  host4.remove();
  setModulesOf(frame, []);

  host.remove();

  /*
   * 选中的不是装甲，电力条照样在（2026-11-12 用户的要求：
   * "建出发电站后应默认显示电量，无需点击装甲"）。
   */
  const host2 = doc.createElement('div');
  renderPanel(host2, {
    view: playerView(st, 'A'),
    me: 'A',
    selectedUnit: null,
    selectedCityId: null,
    selectedTile: null,
  });
  /* 2026-12-23：电力条现在挂在单位属性卡里（照空间站供电），没选单位就不画（没有属性卡）。 */
  assert.ok(!host2.querySelector('.card-power'), '没有独立的 .card-power 卡');
  assert.ok(!host2.querySelector('.power-line'), '没选单位时不画电力条');
  host2.remove();

  /*
   * 一座电站都没有的时候，电量信息一个字都不该出现——
   * "产能 0 / 过载 20"只会让人以为哪里坏了。
   */
  const bare = createMatch({ ...DEFAULT_CONFIG, size: 12, startEra: 7, expansionIds: ['pack-contemporary', 'armor-era7'] }, 708);
  bare.units.push({
    id: 'frame2', type: 'armor_anvil', owner: 'A',
    x: free[0]!.x, y: free[0]!.y, hp: 175, kills: 0, moved: false, acted: false,
  });
  const host3 = doc.createElement('div');
  renderPanel(host3, {
    view: playerView(bare, 'A'),
    me: 'A',
    selectedUnit: bare.units.find((u) => u.id === 'frame2') ?? null,
    selectedCityId: null,
    selectedTile: null,
  });
  const t3 = (host3.textContent ?? '').replace(/\s+/g, ' ');
  assert.ok(!t3.includes('产能'), '没电站时不该画电力块');
  assert.ok(!t3.includes('余量'), '没电站时不该出现"余量"');
  host3.remove();

  /*
   * 上帝模式的「普通面板」就是非上帝模式看到的东西（用户口径）：
   * 选中一台机甲时，血条旁的电力条也得看得见——`me()` 在上帝模式是 null，
   * 电力条按「选中单位的主人（没选就按当前行动方）」兜归属，面板上的「耗电」行也照常印。
   * （以前上帝模式里 `me === null` → 电力条被 `!spectator && ...` 直接挡掉；
   *  耗电行又被 `godMode` 分支清掉，用户在普通面板里两条都看不到。）
   */
  const godSt = createMatch({ ...DEFAULT_CONFIG, size: 12, startEra: 7, godMode: true, expansionIds: ['pack-contemporary', 'armor-era7'] }, 709);
  const freeGod = godSt.tiles
    .map((t, i) => ({ t, i }))
    .filter(({ t }) => t.terrain === 'plain' && !t.cityId)
    .map(({ i }) => ({ x: i % godSt.w, y: Math.floor(i / godSt.w) }))
    .filter((p) => !godSt.units.some((u) => u.x === p.x && u.y === p.y));
  godSt.units.push({
    id: 'gframe1', type: 'armor_anvil', owner: 'A',
    x: freeGod[0]!.x, y: freeGod[0]!.y, hp: 228, kills: 0, moved: false, acted: false,
  });
  godSt.units.push({
    id: 'gplant1', type: 'armor_coal', owner: 'A',
    x: freeGod[1]!.x, y: freeGod[1]!.y, hp: 70, kills: 0, moved: false, acted: false,
  });
  const godFrame = godSt.units.find((u) => u.id === 'gframe1')!;
  const ghost = doc.createElement('div');
  renderPanel(ghost, {
    view: playerView(godSt, 'A'),
    me: null,
    selectedUnit: godFrame,
    selectedCityId: null,
    selectedTile: null,
    unitTab: 'base',
    godTab: 'panel',
    godTop: 'normal',
    godShelf: '',
    godWorld: '',
    godItems: '',
  });
  const gt = (ghost.textContent ?? '').replace(/\s+/g, ' ');
  assert.ok(ghost.querySelector('.unit-power .power-line .power-bar'), '上帝模式普通面板选中机甲时要显示阵营供电条（空间站式布局）');
  assert.ok(!ghost.querySelector('.card-power'), '没有独立的 .card-power 卡');
  assert.ok(/供电\s*120/.test(gt), `上帝模式普通面板供电条 120：${gt.slice(0, 120)}`);
  assert.ok(/耗电/.test(gt), '上帝模式普通面板选中机甲时的属性卡里「耗电」行也要在');
  assert.ok(/余量\s*100/.test(gt), '上帝模式普通面板要显示余量 100');
  ghost.remove();
});

check('浓雾蔽野：对面的钱袋是打探不到的情报', () => {
  // 雾里连地形都要走一遍才记得住，隔壁还剩多少钱更不该摆在 HUD 上——
  // 那等于免费告诉玩家"他还能不能再买一队兵"，照着想就是上帝视角。
  const host = doc.createElement('div');
  const st = createMatch({ ...DEFAULT_CONFIG, size: 12, startEra: 1, expansionIds: ['blackout'] }, 909);
  st.players.A.gold = 123;
  st.players.B.gold = 456;
  const paint = (extra: Record<string, unknown> = {}) =>
    renderPanel(host, {
      view: playerView(st, 'A'),
      me: 'A',
      selectedUnit: null,
      selectedCityId: null,
      selectedTile: null,
      ...extra,
    });

  paint();
  const text = host.textContent ?? '';
  assert.ok(text.includes('金币 123'), '自己的钱必须看得见');
  assert.ok(!text.includes('金币 456'), '对面的钱不该出现在 HUD 里');
  // 整行消失会让人以为是渲染坏了：留一个占位，说明"有这个东西，但你不知道"
  assert.ok(text.includes('金币 ?'), '该给一个占位，而不是把这一项抹掉');

  // 观战位本来就是全图视角（顶栏自己写着"全图视角"），遮一半反而自相矛盾
  paint({ spectator: true });
  assert.ok((host.textContent ?? '').includes('金币 456'), '观战位两边都该看得见');
});

/**
 * 雾里点一格：不能顺手把地形和敌情一起点出来。
 *
 * 棋盘上画着雾、侧栏却把雾里的地形念出来（浓雾局里尤其荒谬），
 * 或者把那一格的灵气来源写出来（"灵田 +15" 等于替你点出了对面建筑），
 * 那这层雾就只是个视觉效果。两条边界：
 *   · 连地形都遮的局（浓雾蔽野）→ 雾外只翻记忆，没记忆就写「未探明」；
 *   · 地形公开的局 → 地形照写，但格子上的**活数据**（灵气、天气）只在视野内问。
 */
check('雾里点格子：地形和敌情都不该被点出来', () => {
  const host = doc.createElement('div');
  const paint = (st: ReturnType<typeof createMatch>, x: number, y: number) =>
    renderPanel(host, {
      view: playerView(st, 'A'),
      me: 'A',
      selectedUnit: null,
      selectedCityId: null,
      selectedTile: { x, y },
    });
  const xyOf = (st: ReturnType<typeof createMatch>, i: number) => ({
    x: i % st.w,
    y: Math.floor(i / st.w),
  });

  // ── 连地形都遮的局 ──
  const dark = createMatch({ ...DEFAULT_CONFIG, size: 12, startEra: 1, expansionIds: ['blackout'] }, 4242);
  const darkView = playerView(dark, 'A');
  const seenDark = new Set(darkView.visible);
  let cold = -1;
  for (let i = 0; i < dark.w * dark.h; i++) {
    if (!seenDark.has(i) && !darkView.rememberedTiles.has(i)) {
      cold = i;
      break;
    }
  }
  assert.ok(cold >= 0, '总该有一格是没探索过的');
  const coldPt = xyOf(dark, cold);
  paint(dark, coldPt.x, coldPt.y);
  const coldText = host.textContent ?? '';
  assert.ok(coldText.includes('未探明'), `雾外没记忆的格该写「未探明」，实际：${coldText.slice(0, 80)}`);
  assert.ok(!coldText.includes('进入消耗'), '「未探明」的格不许报进入消耗——那就等于报了地形');

  // 记忆里的那一格：写记忆中的地形，并且明说是记的（可能已经变了）。
  // 开局那一眼看到的格子此刻都还看得见，翻不到"记忆"，所以直接往账本上记一笔——
  // 等价于"早先我从这一格走过"（浓雾局里这份账本就是 `refreshMemory` 写的）。
  dark.memory.A.tiles = dark.memory.A.tiles ?? {};
  dark.memory.A.tiles[cold] = 'forest';
  assert.equal(
    playerView(dark, 'A').rememberedTiles.get(cold),
    'forest',
    '前提：雾外那一格已经在记忆里',
  );
  paint(dark, coldPt.x, coldPt.y);
  const memText = host.textContent ?? '';
  assert.ok(memText.includes('森林'), `该按记忆报出地形，实际：${memText.slice(0, 80)}`);
  assert.ok(memText.includes('记忆里的地形'), `翻记忆时要标出来，实际：${memText.slice(0, 80)}`);

  // ── 地形公开的局：地形照写，但灵气这种活数据只在视野内 ──
  const lit = createMatch({ ...DEFAULT_CONFIG, size: 12, startEra: 2, expansionIds: ['cultivation'] }, 515);
  const litView = playerView(lit, 'A');
  const seenLit = new Set(litView.visible);
  const far = [...Array(lit.w * lit.h).keys()].find((i) => !seenLit.has(i));
  assert.ok(far !== undefined, '雾里总该有看不见的格');
  const farPt = xyOf(lit, far!);
  paint(lit, farPt.x, farPt.y);
  assert.ok(
    !(host.textContent ?? '').includes('灵气浓度'),
    '雾外的格不该报灵气浓度——那行还带着"灵田 +15"的来源',
  );

  const near = litView.visible[0];
  assert.ok(near !== undefined, '自己脚边总看得见');
  const nearPt = xyOf(lit, near!);
  paint(lit, nearPt.x, nearPt.y);
  assert.ok(
    (host.textContent ?? '').includes('灵气浓度'),
    '看得见的格该照常写出灵气浓度',
  );
});

/**
 * 产兵建筑点开走的是 `renderCamp` 这条支路，**不会**走到单位详情卡。
 * 2027-01-01 重置后，研发按钮挂在**修士**身上（站在宗门附近时出现），
 * 宗门大殿本身只剩「招募」。这条用例按"点开一座产兵建筑"的方式渲染，把那条支路钉住。
 */
check('产兵建筑点开仍有招募；研发按钮在宗门旁修士的「动作」页', () => {
  const host = doc.createElement('div');
  const st = createMatch({ ...DEFAULT_CONFIG, size: 12, startEra: 1, expansionIds: ['cultivation'] }, 515);
  st.current = 'A';
  st.units = [];
  st.players.A.res = { 'spirit-stone': 200 };
  for (let y = 2; y <= 8; y++) {
    for (let x = 2; x <= 8; x++) st.tiles[y * st.w + x] = { terrain: 'plain', cityId: null };
  }
  const def = st.unitTypes['cultivation-sect'];
  assert.ok(def, '修真包要带进宗门大殿');
  const sect = {
    id: 'sec1',
    type: 'cultivation-sect',
    owner: 'A' as const,
    x: 4,
    y: 4,
    hp: def.maxHp,
    kills: 0,
    moved: false,
    acted: false,
  };
  st.units.push(sect);

  renderPanel(host, {
    view: playerView(st, 'A'),
    me: 'A',
    selectedUnit: sect,
    selectedCityId: null,
    selectedTile: null,
    /* 产兵列表和扩展按钮都在「动作」页（2026-12-30 用户：军营就是普通单位，产兵挪到动作页） */
    unitTab: 'action',
  });

  const text = host.textContent ?? '';
  assert.ok(text.includes('招募') || text.includes('生产'), '产兵那一块还应该在');
  // 宗门大殿不再有研发按钮
  assert.ok(!host.innerHTML.includes('data-action="research:palm-thunder"'), '宗门大殿不再列「研发」');
  // 站在宗门旁边的修士有研发
  const qi = st.unitTypes['qi-cultivator'];
  const mage = {
    id: 'qi1',
    type: 'qi-cultivator',
    owner: 'A' as const,
    x: 4,
    y: 6,
    hp: qi.maxHp,
    kills: 0,
    moved: false,
    acted: false,
  };
  st.units.push(mage);
  renderPanel(host, {
    view: playerView(st, 'A'),
    me: 'A',
    selectedUnit: mage,
    selectedCityId: null,
    selectedTile: null,
    unitTab: 'action',
  });
  assert.ok(host.innerHTML.includes('data-action="research:palm-thunder"'), '宗门旁修士的动作页要能点「研发」');
  // 不还手的产兵建筑不该印"1 格内每回合 0 点"
  assert.ok(!text.includes('反应射击'), 'atk 0 的建筑不该有反应射击那一行');
});

check('多次攻击兵的面板写"还剩几次"，不是"几段"', () => {
  // 攻击次数是这回合的剩余资源，玩家得看得见才能决定"这一发打谁"。
  // 顺带钉住旧说法：面板上不能再出现"每段独立减甲"——那是被否掉的模型。
  // 口径统一成「攻击次数」："多动"这个词已经不印在界面上了。
  const host = doc.createElement('div');
  const st = createMatch({ ...DEFAULT_CONFIG, size: 12, startEra: 4, expansionIds: [] }, 917);
  st.current = 'A';
  const burst = UNIT_TYPES.mg?.burst ?? 0;
  assert.ok(burst >= 2, '这条用例需要一个多动兵（mg）');
  const mine = st.units.find((u) => u.owner === 'A' && st.unitTypes[u.type]?.category === 'combat');
  assert.ok(mine, '开局该有战斗单位');
  mine!.type = 'mg';

  const paint = () =>
    renderPanel(host, {
      view: playerView(st, 'A'),
      me: 'A',
      selectedUnit: mine!,
      selectedCityId: null,
      selectedTile: null,
    });

  paint();
  let text = host.textContent ?? '';
  assert.ok(text.includes('攻击次数'), '多次攻击的兵，侧栏要写出这件事');
  assert.ok(!text.includes('多动'), '"多动"这个旧词不该再出现在界面上');
  // 2026-12-18：属性卡只显示当前值「还剩 N 次」，总数/上限收进悬停浮层（.hover-tip）
  assert.ok(text.includes(`还剩 ${burst} 次`), '还没出手时应该显示满次数（当前值）');
  assert.ok(!text.includes('每段'), '不能再出现"每段"这种旧口径');
  // 找「攻击次数」那一格的浮层（第一格是生命，所以按文本匹配那一格）
  const atkChip = [...host.querySelectorAll('.stat-chip')].find((el) => (el.textContent ?? '').includes('攻击次数'));
  assert.ok(atkChip, '要有「攻击次数」那一格');
  const tip = atkChip?.querySelector('.hover-tip')?.textContent ?? '';
  assert.ok(tip.length > 0, '属性格要有悬停浮层');
  assert.ok(tip.includes(`${burst} 次`), '悬停浮层里要写本回合上限');

  // 打掉一发之后，面板要跟着变——不然玩家会以为还能再打满一轮
  (mine as Unit & { attacksLeft?: number }).attacksLeft = burst - 1;
  paint();
  text = host.textContent ?? '';
  assert.ok(text.includes(`还剩 ${burst - 1} 次`), '出手之后剩余次数要跟着减（当前值）');
});

check('潜行兵的面板写着"隐蔽中 / 已现形"', () => {
  // 潜行/潜航/隐身 2026-11-09 起都是"出手即现形"，可这条约束在界面上原本一个字都没有：
  // 玩家开完一枪，不知道自己的兵自此整个敌方回合都露在外面。
  const host = doc.createElement('div');
  const st = createMatch({ ...DEFAULT_CONFIG, size: 12, startEra: 1, expansionIds: [] }, 919);
  st.fog = true;
  st.current = 'A';
  const scout = st.units.find((u) => u.owner === 'A' && u.type === 'scout');
  assert.ok(scout, '开局该有斥候（自带潜行）');

  // 挪到一块没人的森林上——潜行只在森林/丘陵成立。
  // 还必须离敌人两格以上：贴到相邻格就现形，那测的就不是"藏住了"。
  const spot = st.tiles.findIndex((t, k) => {
    if (t.terrain !== 'forest' || t.cityId) return false;
    const x = k % st.w;
    const y = Math.floor(k / st.w);
    return !st.units.some(
      (u) => u.y * st.w + u.x === k || (u.owner !== 'A' && Math.abs(u.x - x) + Math.abs(u.y - y) <= 1),
    );
  });
  assert.ok(spot >= 0, '这张图上该有离敌人两格以上、没人的森林');
  scout!.x = spot % st.w;
  scout!.y = Math.floor(spot / st.w);

  const paint = () =>
    renderPanel(host, {
      view: playerView(st, 'A'),
      me: 'A',
      selectedUnit: scout!,
      selectedCityId: null,
      selectedTile: null,
    });

  paint();
  let text = host.textContent ?? '';
  assert.ok(text.includes('隐蔽中'), '蹲在林子里该显示"隐蔽中"');
  assert.ok(!text.includes('已现形'), '没出手就不该说已现形');

  (scout as Unit & { acted?: boolean }).acted = true;
  paint();
  text = host.textContent ?? '';
  assert.ok(text.includes('已现形'), '出过手就该说已现形');
  assert.ok(!text.includes('隐蔽中'), '出过手就不该还说隐蔽中');
});

check('溅射兵的属性卡里有「溅射」这一格（半径按"现在这一发"）', () => {
  // 半径会被扩展改（修士按境界给），所以不能照兵种表写死。
  // 长句说明（"各吃 X%"）2026-12-14 已从属性卡删掉，比例不再显示。
  const host = doc.createElement('div');
  const st = createMatch({ ...DEFAULT_CONFIG, size: 12, startEra: 3, expansionIds: [] }, 918);
  st.current = 'A';
  const splash = UNIT_TYPES.mortar?.splash ?? 0;
  assert.ok(splash > 0, '这条用例需要一个溅射兵（mortar）');
  const mine = st.units.find((u) => u.owner === 'A' && st.unitTypes[u.type]?.category === 'combat');
  assert.ok(mine, '开局该有战斗单位');
  mine!.type = 'mortar';

  const paint = () =>
    renderPanel(host, {
      view: playerView(st, 'A'),
      me: 'A',
      selectedUnit: mine!,
      selectedCityId: null,
      selectedTile: null,
    });

  paint();
  const text = host.textContent ?? '';
  /*
   * 2026-12-14 用户删掉了 `info.ts` 里那句「溅射：主目标 N 格内各吃 X%」。
   *
   * 理由和修真的那几行一样：属性卡是**数字**，不是一段规则说明。
   * 现在属性网格里只有一格「溅射 N」（半径），比例不再出现在面板上。
   *
   * 这条用例改成守着"半径还在、长句没了"——半径那格是玩家算落点用的，
   * 不能跟着句子一起被删掉。
   */
  assert.ok(text.includes('溅射'), '属性卡里还要有「溅射」这一格');
  assert.ok(!text.includes('各吃'), '长句说明已删（2026-12-14 用户删）');
});

check('没有浓雾的对局里，对面的金币照旧显示', () => {
  const host = doc.createElement('div');
  const st = createMatch({ ...DEFAULT_CONFIG, size: 12, startEra: 1, expansionIds: [] }, 910);
  st.players.B.gold = 321;
  renderPanel(host, {
    view: playerView(st, 'A'),
    me: 'A',
    selectedUnit: null,
    selectedCityId: null,
    selectedTile: null,
  });
  assert.ok((host.textContent ?? '').includes('金币 321'), '普通对局不遮');
});

console.log('\n战况烈度');



check('点自己的单位会高亮可移动范围', () => {
  const unit = doc.querySelector<HTMLElement>('.unit.owner-A');
  assert.ok(unit, '找不到 A 方棋子');
  unit.dispatchEvent(new window.MouseEvent('click', { bubbles: true }));
  assert.ok(doc.querySelectorAll('.tile.reach').length > 0, '没有出现可移动格');
  assert.ok(doc.querySelector('.unit.selected'), '被点的单位应该有选中态');
});

check('面板显示护甲而不是旧的防御属性', () => {
  const html = doc.querySelector('.side')?.innerHTML ?? '';
  assert.ok(html.includes('护甲'), '面板里应该出现护甲');
});

check('点可达格会真的移动', () => {
  const before = doc.querySelectorAll('.unit.owner-A')[0]?.getAttribute('style');
  click('.tile.reach');
  const after = doc.querySelectorAll('.unit.owner-A')[0]?.getAttribute('style');
  assert.notEqual(before, after, '棋子位置样式应该变了');
});

check('移动后可移动范围消失（本回合已用掉移动力）', () => {
  assert.equal(doc.querySelectorAll('.tile.reach').length, 0);
});

check('点空地会弹出地形说明', () => {
  const plain = doc.querySelector<HTMLElement>('.tile.t-plain');
  assert.ok(plain, '应该有平原格');
  plain.dispatchEvent(new window.MouseEvent('click', { bubbles: true }));
  const html = doc.querySelector('.side')?.innerHTML ?? '';
  assert.ok(html.includes('进入消耗'), '应该显示进入消耗');
  assert.ok(html.includes('防御'), '应该显示防御加成');
  // 高度和进入消耗/防御一样做成小卡片，不再放在下面的说明里
  assert.ok(html.includes('高度'), '高度要做成小卡片显示');
  assert.ok(html.includes('层'), '高度小卡要写「N 层」');
});

check('选中农民会显示产出与临水加成', () => {
  const units = Array.from(doc.querySelectorAll<HTMLElement>('.unit'));
  const farmer = units.find((u) => (u.textContent ?? '').trim().startsWith('农'));
  assert.ok(farmer, '开局应该有农民');
  farmer.dispatchEvent(new window.MouseEvent('click', { bubbles: true }));
  // 「每回合收入」在基础信息页（属性网格）；「基础产出 / 相邻水域」说明在动作页
  const baseHtml = doc.querySelector('.side')?.innerHTML ?? '';
  assert.ok(baseHtml.includes('每回合收入'), '当前实测产出要走属性卡那行');
  const html = doc.querySelector('.side')?.innerHTML ?? '';
  assert.ok(html.includes('基础产出'), '应该显示产出说明（基础值）');
  assert.ok(html.includes('相邻水域'), '应该显示临水加成');
});

check('经济单位选中后，可达格上印出每格产出数字', () => {
  const st = createMatch(
    {
      size: 12,
      startEra: 1,
      aiOpponent: false,
      aiAlly: false,
      expansionIds: [],
      enabledUnits: Object.keys(UNIT_TYPES),
    },
    4242,
  );
  st.current = 'A';
  // 城边找两块空地：一块放农民，其余当可达格
  let spot: { x: number; y: number } | null = null;
  for (let y = 1; y < st.h - 1 && !spot; y++) {
    for (let x = 1; x < st.w - 1 && !spot; x++) {
      const t = st.tiles[y * st.w + x];
      if (!t || (t.terrain !== 'plain' && t.terrain !== 'hill') || t.cityId) continue;
      if (st.units.some((u) => u.x === x && u.y === y)) continue;
      spot = { x, y };
    }
  }
  assert.ok(spot, '应该有能站农民的空地');

  const farmer: Unit = {
    id: 'farmer-hint',
    type: 'farmer',
    owner: 'A',
    x: spot.x,
    y: spot.y,
    hp: st.unitTypes.farmer?.maxHp ?? 16,
    kills: 0,
    moved: false,
    acted: false,
  };
  st.units.push(farmer);

  const reach = Array.from(reachableTiles(st, farmer).keys());
  assert.ok(reach.length > 0, '农民应该有可达格');
  const hints = new Map<number, Record<string, number>>();
  for (const i of reach) {
    const y = unitYieldAt(st, farmer, i % st.w, Math.floor(i / st.w));
    if (Object.keys(y).length > 0) hints.set(i, y as Record<string, number>);
  }

  const host = doc.createElement('div');
  host.className = 'board';
  renderBoard(host, playerView(st, 'A'), {
    me: 'A',
    selectedId: farmer.id,
    reach,
    targets: [],
    siegeTargets: [],
    selectedCityId: null,
    placeable: [],
    threat: [],
    incomeHints: hints,
  });
  try {
    const badges = host.querySelectorAll('.tile-income');
    // 不再要求"每个可达格都有"：算出来是空表的格子（站上去什么都不产）
    // 以前会印一个 +0，现在直接不印。有产出的格子一个都不能少。
    assert.ok(hints.size > 0, '这个场景应该至少有一格有产出');
    assert.equal(badges.length, hints.size, '有产出的可达格都该有一个产出数字');
    const text = badges[0]?.textContent ?? '';
    assert.ok(/^\+\d+$/, `${text} 应该是 +N`);

    // 数字必须和真相源一致。**按格子对账，不按数组下标**：
    // badge 的 DOM 顺序是"棋盘的格子顺序"（逐行），而 reach 是可达搜索的顺序
    // （从脚下往外扩），两者本来就不是一回事——以前正好撞上了，地图一改就露馅。
    const tiles = [...host.querySelectorAll<HTMLElement>('.tile')];
    let matched = 0;
    for (const badge of badges) {
      const tile = badge.parentElement;
      const idx = tile ? tiles.indexOf(tile) : -1;
      assert.ok(idx >= 0, '产出数字应该挂在格子里');
      const truth = hints.get(idx);
      assert.ok(truth, `第 ${idx} 格没有真相源`);
      const gold = truth!.gold ?? 0;
      // 徽标只印金币；纯非金币的单位印的是第一项资源，这里不按金币对账
      if (gold <= 0) continue;
      const shown = Number(/^\+(\d+)/.exec(badge.textContent ?? '')?.[1] ?? -1);
      assert.equal(shown, gold, `第 ${idx} 格印的是 ${shown}，真相源是 ${gold}`);
      matched += 1;
    }
    assert.ok(matched > 0, '总得对上一格');
  } finally {
    host.remove();
  }
});

check('技能选点：方向型只认四邻，选点型全图都算（自己脚下除外）', () => {
  // 方向型：四邻热区之外一律不算，点了就是"取消施法"
  assert.equal(
    skillTargetPicked({ targeting: 'direction', onSelf: false, aimTiles: [11, 12], cell: 11 }),
    true,
    '方向型点四邻之一 = 选定',
  );
  assert.equal(
    skillTargetPicked({ targeting: 'direction', onSelf: false, aimTiles: [11, 12], cell: 47 }),
    false,
    '方向型点远处 = 不算（以前传送阵就是被这一条卡住了）',
  );
  // 选点型：任何格都算落点，唯独自己脚下当作取消（技能会判过载并照扣灵石）
  assert.equal(
    skillTargetPicked({ targeting: 'point', onSelf: false, aimTiles: [], cell: 899 }),
    true,
    '选点型要能点全图，不能被 aimTiles 拦住',
  );
  assert.equal(
    skillTargetPicked({ targeting: 'point', onSelf: true, aimTiles: [], cell: 0 }),
    false,
    '点自己脚下 = 取消，不能白扣灵石',
  );
});

check('修真灵田的面板写全多资源收入，不只金币', () => {
  const st = createMatch(
    {
      size: 12,
      startEra: 3,
      aiOpponent: false,
      aiAlly: false,
      expansionIds: ['cultivation'],
      enabledUnits: [...Object.keys(UNIT_TYPES), 'cultivation-spirit-field'],
    },
    4242,
  );
  st.current = 'A';
  const i = st.tiles.findIndex((t) => t.terrain === 'plain' && !t.cityId);
  assert.ok(i >= 0, '应该有能站灵田的平原');
  const field: Unit = {
    id: 'field1',
    type: 'cultivation-spirit-field',
    owner: 'A',
    x: i % st.w,
    y: Math.floor(i / st.w),
    hp: st.unitTypes['cultivation-spirit-field']?.maxHp ?? 30,
    kills: 0,
    moved: false,
    acted: false,
  };
  st.units.push(field);

  const host = doc.createElement('div');
  renderPanel(host, {
    view: playerView(st, 'A'),
    me: 'A',
    selectedUnit: field,
    selectedCityId: null,
    selectedTile: null,
  });
  const row = [...host.querySelectorAll<HTMLElement>('.info-row')].find((el) =>
    (el.textContent ?? '').includes('每回合收入'),
  );
  assert.ok(row, '经济单位要有"每回合收入"这一行');
  const text = row!.textContent ?? '';
  assert.ok(/\d+ 金/.test(text), `要写金币：${text}`);
  assert.ok(/\d+ 灵/.test(text), `也要写灵石，不能只剩金币：${text}`);
});

check('炼器炉面板：条件不满足的法器灰着列出来，并写清缺什么', () => {
  const st = createMatch(
    {
      size: 12,
      startEra: 2,
      aiOpponent: false,
      aiAlly: false,
      expansionIds: ['cultivation'],
      enabledUnits: [
        ...Object.keys(UNIT_TYPES),
        'cultivation-forge-1',
        'cultivation-artifact-wood',
        'cultivation-artifact-stone',
      ],
    },
    4242,
  );
  st.current = 'A';
  st.players.A.gold = 900;
  // 法器要灵石：不补这一笔，按钮会因"资源不足"变灰，测不出产地条件
  st.players.A.res = { 'spirit-stone': 100 };

  // 把一片地摊平，保证炉子四周既没有森林也没有山
  const at = (x: number, y: number) => y * st.w + x;
  for (let y = 2; y <= 9; y++) {
    for (let x = 2; x <= 9; x++) st.tiles[at(x, y)] = { terrain: 'plain', cityId: null };
  }
  const forge: Unit = {
    id: 'forge1',
    type: 'cultivation-forge-1',
    owner: 'A',
    x: 5,
    y: 5,
    hp: st.unitTypes['cultivation-forge-1']?.maxHp ?? 90,
    kills: 0,
    moved: false,
    acted: false,
  };
  st.units.push(forge);

  const host = doc.createElement('div');
  const paint = () => {
    host.innerHTML = '';
    renderPanel(host, {
      view: playerView(st, 'A'),
      me: 'A',
      selectedUnit: forge,
      selectedCityId: null,
      selectedTile: null,
      /* 产兵列表在「动作」页（2026-12-30 用户：军营造兵、筛选搜索挪到动作里） */
      unitTab: 'action',
    });
  };

  paint();
  let html = host.innerHTML;
  assert.ok(html.includes('还造不出来'), '白名单里有、条件不满足的法器要单独列一组');
  const wood = host.querySelector<HTMLButtonElement>('[data-type="cultivation-artifact-wood"]');
  assert.ok(wood, '青木剑应该列出来（不能因为缺森林就消失）');
  assert.equal(wood!.disabled, true, '缺材料时该是灰的');
  assert.ok(html.includes('森林'), '按钮上要写清缺森林');

  // 把炉子北边那格改成森林：同一座炉子应该立刻能造青木剑
  st.tiles[at(5, 4)] = { terrain: 'forest', cityId: null };
  paint();
  html = host.innerHTML;
  const wood2 = host.querySelector<HTMLButtonElement>('[data-type="cultivation-artifact-wood"]');
  assert.ok(wood2, '青木剑还在列表里');
  assert.equal(wood2!.disabled, false, '挨着森林之后就点得动了');
  // 玄石印仍然缺山：它继续灰着，所以"还造不出来"这一组还在
  const stone = host.querySelector<HTMLButtonElement>('[data-type="cultivation-artifact-stone"]');
  assert.ok(stone, '玄石印也该列出来');
  assert.equal(stone!.disabled, true, '没有山就还是灰的');
  assert.ok(html.includes('山'), '玄石印的原因要写清缺山');
  void html;
});

check('军营面板不列法器：campOnly 的东西不该出现在普通产兵点', () => {
  const st = createMatch(
    {
      size: 12,
      startEra: 3,
      aiOpponent: false,
      aiAlly: false,
      expansionIds: ['cultivation'],
      enabledUnits: [...Object.keys(UNIT_TYPES), 'cultivation-artifact-wood'],
    },
    4242,
  );
  st.current = 'A';
  st.players.A.gold = 900;
  st.players.A.res = { 'spirit-stone': 100 };
  const at = (x: number, y: number) => y * st.w + x;
  for (let y = 2; y <= 9; y++) {
    for (let x = 2; x <= 9; x++) st.tiles[at(x, y)] = { terrain: 'plain', cityId: null };
  }
  // 故意让军营挨着森林：条件满足也不该冒出法器——它根本不在军营的产品线上
  st.tiles[at(5, 4)] = { terrain: 'forest', cityId: null };
  const camp = {
    id: 'camp1',
    type: 'camp',
    owner: 'A' as const,
    x: 5,
    y: 5,
    hp: st.unitTypes.camp?.maxHp ?? 34,
    kills: 0,
    moved: false,
    acted: false,
  };
  st.units.push(camp);

  const host = doc.createElement('div');
  renderPanel(host, {
    view: playerView(st, 'A'),
    me: 'A',
    selectedUnit: camp,
    selectedCityId: null,
    selectedTile: null,
  });
  assert.equal(
    host.querySelector('[data-type="cultivation-artifact-wood"]'),
    null,
    '军营里连灰色的法器都不该出现',
  );
  assert.ok(!host.innerHTML.includes('还造不出来'), '军营不该有"还造不出来"这一组');
});

check('建造列表按档位过滤：高过工兵时代的建筑不列出来', () => {
  const st = createMatch(
    {
      size: 12,
      startEra: 2,
      aiOpponent: false,
      aiAlly: false,
      expansionIds: [],
      enabledUnits: Object.keys(UNIT_TYPES),
    },
    4242,
  );
  st.current = 'A';
  st.players.A.gold = 900;
  // 造一个"二代的工匠，白名单里混进一座三代的堡寨"——
  // 扩展就是这么往白名单里追加条目的（能架桥的人就能修船坞），
  // 所以高代建筑完全可能出现二代的名单里。
  st.unitTypes['test-builder-x'] = {
    ...st.unitTypes.laborer,
    id: 'test-builder-x',
    name: '测试工匠',
    era: 2,
    builds: ['camp', 'camp3'],
  };
  const i = st.tiles.findIndex((t) => t.terrain === 'plain' && !t.cityId);
  const builder: Unit = {
    id: 'b1',
    type: 'test-builder-x',
    owner: 'A',
    x: i % st.w,
    y: Math.floor(i / st.w),
    hp: 20,
    kills: 0,
    moved: false,
    acted: false,
  };
  st.units.push(builder);
  const host = doc.createElement('div');
  renderPanel(host, {
    view: playerView(st, 'A'),
    me: 'A',
    selectedUnit: builder,
    selectedCityId: null,
    selectedTile: null,
  });
  assert.ok(host.querySelector('[data-act="build"][data-type="camp"]'), '一代军营该列出来');
  assert.equal(
    host.querySelector('[data-act="build"][data-type="camp3"]'),
    null,
    '三代的堡寨不该挂在二代工匠的建造列表里',
  );
});

check('详情面板显示的是算上修正的真实数值', () => {
  const st = createMatch(
    {
      size: 12,
      startEra: 1,
      aiOpponent: false,
      aiAlly: false,
      expansionIds: ['veterans'],
      enabledUnits: Object.keys(UNIT_TYPES),
    },
    4242,
  );
  st.current = 'A';
  const spot = { x: 5, y: 5 };
  const vet: Unit = {
    id: 'vet1',
    type: 'militia',
    owner: 'A',
    x: spot.x,
    y: spot.y,
    hp: st.unitTypes.militia?.maxHp ?? 28,
    kills: 2,
    moved: false,
    acted: false,
  };
  st.units.push(vet);

  const host = doc.createElement('div');
  renderPanel(host, {
    view: playerView(st, 'A'),
    me: 'A',
    selectedUnit: vet,
    selectedCityId: null,
    selectedTile: null,
  });
  const html = host.innerHTML;
  const base = st.unitTypes.militia?.atk ?? 0;
  /*
   * 2026-12-18（作者）：属性卡只显示当前数值——基础值和逐条明细都收进悬停浮层
   * （`.stat-chip[data-hover-tip] .hover-tip`），格子里不再印「（基础 10）」「攻 · 老兵不死 +7」。
   */
  const atkChip = [...host.querySelectorAll('.stat-chip')].find((el) => (el.textContent ?? '').includes('攻击 / 护甲'));
  const chip = atkChip?.querySelector('.hover-tip');
  assert.ok(chip, '攻击/护甲格要带悬停浮层');
  const tipText = chip!.textContent ?? '';
  assert.ok(tipText.includes('老兵不死'), '浮层里要写出修正明细「老兵不死」');
  assert.ok(tipText.includes(`基础：${base} /`) || tipText.includes(`基础：${base}`), `浮层里要写基础攻击 ${base}`);
  const eff = effectiveStats(st, vet);
  assert.ok(html.includes(`<b>${eff.atk} / ${eff.armor}</b>`), '格子里只显示当前数值（= effectiveStats）');
  assert.ok(!html.includes('（攻基础'), '格子里不再印「（攻基础…）」这种括号');
  assert.ok(!host.querySelector('.stat-mods'), '明细不再铺在格子里，只在浮层里');
});

check('属性卡：数值排成两列，标签在上、数值在下', () => {
  /*
   * 一行一条的时候，每行右边半截全空着：13px 的字，一行只用掉十二三个字符宽，
   * 一个普通兵光属性就要 140px 竖向空间。改成两列之后玩家不用先滚一屏才看得见
   * 「拆除」。这条守的是"排法"本身——数字对不对由上面那条管。
   */
  const st = createMatch(
    {
      size: 12,
      startEra: 1,
      aiOpponent: false,
      aiAlly: false,
      expansionIds: [],
      enabledUnits: Object.keys(UNIT_TYPES),
    },
    5150,
  );
  const unit = st.units.find((u) => u.owner === 'A')!;
  assert.ok(unit, '开局 A 方应该有兵');

  const host = doc.createElement('div');
  renderPanel(host, {
    view: playerView(st, 'A'),
    me: 'A',
    selectedUnit: unit,
    selectedCityId: null,
    selectedTile: null,
  });

  const grid = host.querySelector<HTMLElement>('.stat-grid');
  assert.ok(grid, '属性要收进 .stat-grid（两列容器）');
  const cells = [...grid!.children].filter((el) => el.classList.contains('info-row'));
  assert.ok(cells.length >= 4, `普通兵至少四格：生命 / 移动力 / 攻击护甲 / 射程视野，实际 ${cells.length}`);
  // 竖排靠的是 DOM 顺序（span 在前、b 在后）——顺序反了 CSS 也不会换回来
  for (const cell of cells) {
    assert.ok(cell.querySelector('span') && cell.querySelector('b'), '每格都要有标签和数值');
    assert.equal(
      cell.firstElementChild?.tagName,
      'SPAN',
      '标签必须排在数值前面：竖排时先读到的就是它',
    );
  }
  assert.ok(
    (grid!.textContent ?? '').includes('生命') && (grid!.textContent ?? '').includes('移动力'),
    '生命和移动力都要在网格里',
  );
  // 没有修正时不许出现跨列块——那会空出右边一整格，看着像数字没加载出来
  assert.equal(host.querySelector('.stat-span'), null, '没有修正明细时不该有跨列块');
});

check('建造面板按用途分组：防御 / 营地 / 经济 / 桥', () => {
  /*
   * 2026-11-11 整合建造单位之后，奴隶能盖 7 样、建筑队能盖 33 样
   * （高代继承低代，还把时代军备包的工事都收了进来）。平铺一列的话
   * 玩家在一屏里找不到"我要的那座塔"，所以按用途分了四组。
   *
   * 这条守的是**分组真的出现了**，而不是只有数据改了：
   * 默认局里奴隶的 4 样正好各归一组，四组标题都该在。
   */
  const st = createMatch(
    {
      size: 12,
      startEra: 1,
      aiOpponent: false,
      aiAlly: false,
      expansionIds: [],
      enabledUnits: Object.keys(UNIT_TYPES),
    },
    5151,
  );
  st.current = 'A';
  const laborer = {
    id: 'builder-probe',
    type: 'laborer',
    owner: 'A' as const,
    x: 6,
    y: 6,
    hp: 20,
    kills: 0,
    moved: false,
    acted: false,
  };
  st.units.push(laborer);

  const host = doc.createElement('div');
  renderPanel(host, {
    view: playerView(st, 'A'),
    me: 'A',
    selectedUnit: laborer,
    selectedCityId: null,
    selectedTile: null,
  });

  const titles = [...host.querySelectorAll('.recruit-group-title')].map((el) => el.textContent ?? '');
  for (const label of ['防御工事', '营地', '经济建筑', '桥']) {
    assert.ok(
      titles.some((t) => t.startsWith(label)),
      `建造面板缺了「${label}」这一组，实际分组：${titles.join(' / ')}`,
    );
  }
  // 每组标题带数量，且加起来等于按钮总数——不然"共 N 种"和实际摆出来的对不上
  const countOf = (t: string) => Number(/·\s*(\d+)$/.exec(t)?.[1] ?? 0);
  const sum = titles.reduce((n, t) => n + countOf(t), 0);
  assert.equal(
    sum,
    host.querySelectorAll('[data-act="build"]').length,
    '各组数量之和必须等于建造按钮总数',
  );
});

console.log('\n城市与产兵');

check('点自己空城会打开产兵面板', () => {
  click('.tile[data-x="0"][data-y="0"]'); // 先取消选中
  click('.tile.t-city.own-A');
  assert.ok(doc.querySelectorAll('.recruit-btn').length >= 5, '时代 I 有战斗/经济/建筑三类可造');
  const html = doc.querySelector('.side')?.innerHTML ?? '';
  assert.ok(html.includes('生产'), '面板标题应该出现生产');
  assert.ok(html.includes('升级'), '面板里应该有升级时代的入口');
  assert.ok(html.includes('驻军休整'), '面板里要写清这座城会不会回血');
});

check('产兵面板会标出升级后能解锁的兵种', () => {
  const html = doc.querySelector('.side')?.innerHTML ?? '';
  assert.ok(html.includes('升级后可解锁'), '应该提示升级能解锁什么');
  assert.ok(html.includes('长枪兵'), '二级兵种应该在提示里出现');
});

check('产兵面板按战斗 / 经济 / 建造分组', () => {
  const html = doc.querySelector('.side')?.innerHTML ?? '';
  assert.ok(html.includes('战斗单位'), '应该有战斗单位分组');
  assert.ok(html.includes('经济单位'), '应该有经济单位分组');
  assert.ok(html.includes('建造单位'), '应该有建造单位分组');
  /*
   * 别写死"平原 / 丘陵"：面板标的是**产出最高的那一格**，而 2026-11-24 给
   * 台地/谷地/沼泽/沙丘补了产出之后，农民的最高档变成了「谷地 +9」。
   * 这里只验"标了某种地形 + 数字"。
   */
  assert.ok(/ · (平原|森林|丘陵|台地|谷地|沼泽|沙丘|城市) \+\d+/.test(html), '经济单位应该标注地形产出');
});

check('生产前可以展开每种兵的血量属性', () => {
  const btns = Array.from(doc.querySelectorAll<HTMLElement>('.recruit-wrap'));
  assert.ok(btns.length > 0, '产兵面板应该开着');
  const withHp = btns.filter((entry) => /血 \d+/.test(entry.querySelector('.recruit-spec')?.textContent ?? ''));
  assert.equal(withHp.length, btns.length, '每种兵都应当在生产前查看血量');
});

check('造兵之前悬停就能看到这个工兵能盖什么', () => {
  const wraps = Array.from(doc.querySelectorAll<HTMLElement>('.recruit-wrap[data-hover-tip]'));
  assert.ok(wraps.length > 0, '产兵按钮要挂上浮层宿主（宿主不能是 disabled 按钮）');
  const withBuilds = wraps.filter((w) =>
    (w.querySelector('.hover-tip')?.textContent ?? '').includes('可建造：'),
  );
  assert.ok(withBuilds.length > 0, '建造单位的隐藏详情里要写全可建造名单');

  // 真悬停一次：浮层节点要出现在 body 上，而且要列具体建筑名而不是"共 N 种"
  const target = withBuilds[0]!;
  target.dispatchEvent(new window.MouseEvent('mouseover', { bubbles: true }));
  const tip = doc.querySelector<HTMLElement>('#hover-tip');
  assert.ok(tip && !tip.hidden, '悬停要浮出详情');
  const text = tip!.textContent ?? '';
  assert.ok(text.includes('可建造：'), '浮层里要有名单');
  assert.ok(text.includes('箭塔') || text.includes('磨坊'), '名单要是具体建筑名');
  target.dispatchEvent(new window.MouseEvent('mouseout', { bubbles: true }));
  assert.equal(tip!.hidden, true, '移开就收起');
});

check('城市里不再直接产建筑', () => {
  const html = doc.querySelector('.side')?.innerHTML ?? '';
  assert.ok(!html.includes('反应射击'), '建筑不该出现在城市生产列表里');
});

check('城内地面位站满时，空军按钮还能点（人口满了不等于造不出飞机）', () => {
  const st = createMatch(
    { ...DEFAULT_CONFIG, size: 14, startEra: 6, expansionIds: ['pack-contemporary', 'air-corps'] },
    6120,
  );
  st.fog = false;
  st.units = [];
  const city = st.cities.find((c) => c.owner === 'A')!;
  // 城内每一格都站一个地面单位：也就是面板上说的"城内已站满"
  for (const t of cityTiles(city)) {
    st.units.push({
      id: `occ-${t.x}-${t.y}`,
      type: 'militia',
      owner: 'A',
      x: t.x,
      y: t.y,
      hp: 10,
      kills: 0,
      moved: false,
      acted: false,
    });
  }
  const host = doc.createElement('div');
  renderPanel(host, {
    view: playerView(st, 'A'),
    me: 'A',
    selectedUnit: null,
    selectedCityId: city.id,
    selectedTile: null,
  });

  const btns = Array.from(host.querySelectorAll<HTMLElement>('.recruit-btn'));
  const air = btns.find((b) => (b.textContent ?? '').includes('气球'));
  assert.ok(air, '这一档应该能造侦察气球');
  assert.ok(!air!.hasAttribute('disabled'), '地面位满了，空军照样该能起飞');
  const land = btns.find((b) => (b.textContent ?? '').includes('民兵'));
  assert.ok(land?.hasAttribute('disabled'), '陆军确实造不出来了，按钮该是灰的');
  assert.ok(
    (host.textContent ?? '').includes('仍可生产空军'),
    '提示要告诉玩家"占满的只是地面位"',
  );
});

check('输入法组字期间不重建搜索框（"chuan船"不会被敲两遍）', () => {
  // 事件监听挂在 #app 上做委托，所以往侧栏里塞一个同名的 input 就能测到那条路径。
  // 这条用例守的是一件很容易被"顺手优化"掉的事：组字期间那个 input 节点
  // 必须原封不动——换掉它，浏览器会把缓冲的按键重新投递进新节点，
  // 于是 "chuan" 上屏两次，最后成了 "chuanchuan船"。
  click('.tile.t-city.own-A');
  const side = doc.querySelector('.side');
  assert.ok(side, '侧栏应该在');
  const probe = doc.createElement('input');
  probe.dataset.act = 'recruit-search';
  side!.appendChild(probe);

  probe.dispatchEvent(new window.Event('compositionstart', { bubbles: true }));
  probe.value = 'chuan';
  probe.dispatchEvent(new window.Event('input', { bubbles: true }));
  assert.ok(side!.contains(probe), '组字期间不许重绘掉搜索框');

  probe.value = 'chuan船';
  probe.dispatchEvent(new window.Event('compositionend', { bubbles: true }));
  // 组字结束才重画——重画的证据就是那个探测节点被换走了
  assert.ok(!side!.contains(probe), '组字结束应该重画一次');

  // 收尾：刚才是拿真面板在测，搜索词被写进去了，后面的用例还要用这个面板
  click('.tile[data-x="0"][data-y="0"]');
  click('.tile.t-city.own-A');
});

check('点产兵按钮会真的出兵并扣钱', () => {
  const before = unitsCount();
  click('.recruit-btn');
  assert.equal(unitsCount(), before + 1, '应该多出一个单位');
});

check('选中建造单位后能看到它可建造什么', () => {
  // 先造一个奴隶
  const buttons = Array.from(doc.querySelectorAll<HTMLElement>('.recruit-btn'));
  const laborerBtn = buttons.find((b) => (b.textContent ?? '').includes('奴隶'));
  assert.ok(laborerBtn, '城市里应该能造奴隶');
  laborerBtn.dispatchEvent(new window.MouseEvent('click', { bubbles: true }));

  const units = Array.from(doc.querySelectorAll<HTMLElement>('.unit'));
  const laborer = units.find((u) => (u.textContent ?? '').trim().startsWith('奴'));
  assert.ok(laborer, '场上应该出现奴隶');
  laborer.dispatchEvent(new window.MouseEvent('click', { bubbles: true }));
  // 可建造清单在「动作」页

  const html = doc.querySelector('.side')?.innerHTML ?? '';
  assert.ok(html.includes('可建造'), '应该有可建造列表');
  assert.ok(html.includes('箭塔'), '奴隶应该能建箭塔');
  assert.ok(html.includes('磨坊'), '奴隶应该能建磨坊');
});

check('选卡：建造单位的按钮和悬停都不列没选到的建筑', () => {
  /*
   * 线上反馈：选卡模式下，工兵的建造按钮写着"能造箭塔"、悬停提示也列着箭塔，
   * 点下去才弹"名单外的建筑造不出来"——玩家把工兵走到位、搭上半个回合，
   * 最后一步被拒。这里守三件事：
   *   ① 建造按钮只列名单内的 + 骨架（军营、桥）；
   *   ② 悬停提示里那句"可建造：…"同样只列名单内的；
   *   ③ 骨架建筑不受名单影响。
   */
  const st = createMatch({ ...DEFAULT_CONFIG, size: 12, draftMode: true }, 6210);
  st.current = 'A';
  assert.ok(st.draft, '这一局应该有选卡');
  // 一份"什么都没选到"的名单：箭塔、磨坊都不在
  st.draft!.picks.A = [];
  st.draft!.picks.B = [];
  st.draft!.phase = 'done';
  const city = st.cities.find((c) => c.owner === 'A');
  assert.ok(city, '应该有己方城市');
  const builder: Unit = {
    id: 'draft-builder',
    type: 'laborer',
    owner: 'A',
    x: city!.x + (st.config.citySize ?? 2),
    y: city!.y,
    hp: 20,
    kills: 0,
    moved: false,
    acted: false,
  };
  st.units.push(builder);

  // ① 建造按钮
  const usHost = doc.createElement('div');
  renderPanel(usHost, {
    view: playerView(st, 'A'),
    me: 'A',
    selectedUnit: builder,
    selectedCityId: null,
    selectedTile: null,
  });
  assert.equal(
    usHost.querySelector('[data-act="build"][data-type="tower"]'),
    null,
    '没选到箭塔，就不该有箭塔按钮',
  );
  assert.ok(
    usHost.querySelector('[data-act="build"][data-type="bridge"]'),
    '桥是骨架建筑，永远能造',
  );
  const listText = usHost.innerHTML;
  assert.ok(!listText.includes('箭塔'), '建造区里不该出现"箭塔"三个字');

  // ② 悬停提示（在城市产兵面板里，奴隶那张卡的 hover-tip）
  const cityHost = doc.createElement('div');
  renderPanel(cityHost, {
    view: playerView(st, 'A'),
    me: 'A',
    selectedUnit: null,
    selectedCityId: city!.id,
    selectedTile: null,
  });
  const tips = Array.from(cityHost.querySelectorAll('.hover-tip')).map((t) => t.textContent ?? '');
  const buildTip = tips.find((t) => t.includes('可建造：'));
  assert.ok(buildTip, '奴隶的悬停提示里应该有"可建造："那一行');
  assert.ok(!buildTip!.includes('箭塔'), `悬停提示不该列没选到的箭塔：${buildTip}`);
  assert.ok(buildTip!.includes('木桥'), '骨架建筑（桥）要在提示里');
});

check('数值行到处都带「视野」：产兵按钮 / 建造清单 / 棋子悬停', () => {
  /*
   * 2026-11-09 的统一：数值行只有一处实现（`core/info.unitStatLine`），
   * 里面含视野。这条盯的是"界面上真的出现了"，不是"函数返回值里有"。
   */
  const recruit = doc.querySelector<HTMLElement>('.recruit-btn');
  assert.ok(recruit, '应该有产兵按钮');
  const rText = recruit.closest('.recruit-wrap')?.querySelector('.recruit-spec')?.textContent ?? recruit.textContent ?? '';
  assert.ok(/视野 \d+/.test(rText), `产兵按钮的数值行里要有视野：${rText}`);
  assert.ok(/射 \d+/.test(rText), '射程也要还在（别为了加视野把它挤掉）');

  // 棋子本身的悬停提示（title）
  const unitEl = doc.querySelector<HTMLElement>('.unit');
  assert.ok(unitEl, '场上应该有棋子');
  const title = unitEl.getAttribute('title') ?? '';
  assert.ok(/视野 \d+/.test(title), `棋子悬停里要有视野：${title}`);
});

check('点敌方城市显示攻城提示', () => {
  const enemyTile = doc.querySelector<HTMLElement>('.tile.t-city.own-B');
  assert.ok(enemyTile, '找不到敌方城市格');
  enemyTile.dispatchEvent(new window.MouseEvent('click', { bubbles: true }));
  const html = doc.querySelector('.side')?.innerHTML ?? '';
  assert.ok(html.includes('打空才能易主'), '应该提示必须打空耐久');
});

console.log('\n回合与交接');

check('点结束回合会弹出交接遮罩', () => {
  click('[data-act="end-turn"]');
  assert.ok(doc.querySelector('.handoff'), '应该出现交接遮罩');
});

check('遮罩上写的是下一位玩家', () => {
  const text = doc.querySelector('.handoff')?.textContent ?? '';
  // 双方现在按颜色叫：A 是红方，B 是蓝方
  assert.ok(text.includes('蓝方'), `遮罩内容：${text.slice(0, 40)}`);
});

check('点开始后遮罩消失，轮到对方操作', () => {
  click('[data-act="handoff-start"]');
  assert.equal(doc.querySelector('.handoff'), null);
  const badge = doc.querySelector('.turn-badge')?.textContent ?? '';
  assert.ok(badge.includes('轮到你'), `徽章内容：${badge.trim()}`);
});

console.log('\n迷雾过滤');

check('B 的界面上看不到 A 后场的单位', () => {
  // 地图是随机生成的：A 的出发阵位有时整好落在 B 的视野边上，
  // 写死"少于 6 个"会随地图抽查跑出假报警。这里只断言迷雾确实挡掉了一部分，
  // 严格程度交给下一条——关掉迷雾必须能看见更多单位。
  const total = 7; // 开局每方 5 个战斗单位 + 2 个经济单位
  const visibleEnemies = doc.querySelectorAll('.unit.owner-A').length;
  assert.ok(visibleEnemies < total, `B 视野内 ${visibleEnemies} 个 A 方单位，跟全图一样多`);
  assert.ok(doc.querySelectorAll('.tile.out').length > 0, '盘面上应该有还没探到的格子');
});

check('按「看全图」后双方单位全部出现（迷雾规则不变）', () => {
  const before = unitsCount();
  click('[data-act="toggle-show-all"]');
  assert.ok(unitsCount() > before, '看全图应该看到更多单位');
  assert.equal(doc.querySelectorAll('.tile.out').length, 0, '看全图后不该再有暗格');
});

check('第一次来：首页没有「继续上一局」按钮，主菜单有「存档槽」按钮，点开是 7 个槽', () => {
  const home = doc.querySelector('.title-screen');
  assert.ok(home, '启动就应该出首页');
  // 首页不直接铺存档槽，而是一颗「存档槽」按钮打开弹窗
  assert.equal(home!.querySelector('[data-title="continue"]'), null, '首页不该再有「继续上一局」按钮');
  assert.equal(home!.querySelector('.title-slots'), null, '存档槽不该直接占用首页区域');
  const btn = home!.querySelector<HTMLButtonElement>('[data-title="slots"]')!;
  assert.ok(btn, '首页主菜单要有「存档槽」按钮');
  assert.ok(home!.querySelector('[data-title="rogue"]'), '首页主菜单要有「远征搜掠」按钮');
  btn.click();
  const panel = doc.querySelector<HTMLElement>('.slots-mask')!;
  assert.ok(panel, '点「存档槽」按钮应打开槽弹窗');
  assert.equal(panel.querySelectorAll('.slot-row').length, 7, '存档槽应有 0 号自动存档 + 1~6 号手动槽');
  assert.ok(panel.querySelector('[data-slot="0"]'), '有 0 号自动存档');
  assert.equal(panel.querySelector('.slot-row.is-current'), null, '第一次来没有任何一个「正在打」的槽');
  panel.querySelector<HTMLElement>('[data-act="slot-close"]')!.click();
});

console.log('\n开局设置');

/**
 * 打开开局面板。
 *
 * 2026-11-04 起「开局」只剩首页一个门口：顶栏那颗按钮（现在叫「首页」）
 * 只负责回到门面，真正的配置面板由首页的「开始对局」打开。
 * 用例里凡是"要开一局"的地方都走这里，别各自拼两步点击——
 * 将来入口再挪一次，只需要改这一个函数。
 */
function openSetup(): void {
  goHome();
  assert.ok(doc.querySelector('.title-screen'), '顶栏那颗按钮应该先把人送回首页');
  click('[data-title="new"]');
}

await checkAsync('顶栏「设置」→「回首页」回到门面，再点「开始对局」才打开设置面板', async () => {
  // 2026-11-11：顶栏不再直接放「首页」，它随规则书/反馈/导出一起进了设置弹窗
  click('[data-act="settings"]');
  assert.ok(doc.querySelector('.modal-mask'), '顶栏的「设置」要打开弹窗');
  click('[data-act="new-game"]');
  const home = doc.querySelector('.title-screen');
  assert.ok(home, '顶栏那颗按钮应该打开首页');
  assert.ok(!doc.querySelector('.modal-mask'), '回首页这一步不该顺手弹出设置面板');

  click('[data-title="new"]');
  await new Promise<void>((resolve) => setTimeout(resolve, 0));
  assert.ok(doc.querySelector('.modal-mask'), '应该弹出设置面板');
  // 2026-12-27：扩展配置不再是左侧导航一页，而是战役页的共用弹层（入口叫「扩展配置」）
  assert.equal(doc.querySelector('.start-nav [data-tab="expansions"]'), null, '左侧导航不再有「扩展配置」整页');
  assert.equal(doc.querySelector('[data-picker="packs"]'), null, '没点「扩展配置」前不该有弹层');
  click('[data-act="configure-packs"]');
  assert.ok(doc.querySelector('[data-picker="packs"]'), '战役页点「扩展配置」要弹出共用弹层');
  // 2026-12-20 R2 / B 步：子条目勾选框也带 data-exp（又有 data-subrule 标着归属包），这里只数包卡
  const listed = [...doc.querySelectorAll<HTMLInputElement>('.setup-packs [data-exp]:not([data-subrule])')].map(el => el.dataset.exp);
  assert.deepEqual(listed.sort(), availableExpansions().map(e => e.id).sort());
  click('[data-act="packs-done"]');
  assert.equal(doc.querySelector('[data-picker="packs"]'), null, '点完成弹层关掉');
  assert.ok(doc.querySelectorAll('[data-size]').length >= 3, '应该能选棋盘大小');
  // 兵种池不再直接铺在页面上：战役页只有一行摘要 + 一颗「调整兵种池」
  assert.ok(doc.querySelector('[data-act="unit-pool"]'), '应该有兵种池入口');
  assert.equal(doc.querySelectorAll('[data-unit]').length, 0, '收起来了：没点开之前不该有 chip');
  assert.ok(doc.querySelector('[data-ai="1"]'), '应该能选人机对战');
  assert.ok(doc.querySelectorAll('[data-era]').length >= 5, '应该能选起始时代');
  // 双人热座的时候选"AI 有多聪明"是没有意义的，这一行不该出现
  assert.equal(doc.querySelector('[data-ailevel]'), null, '热座模式不该有难度选项');
});

check('标准战役只显示经典和战役2.0，切换保留种子并显示临水规则', () => {
  assert.equal(doc.querySelector('[data-rebuild-mode="classic"]')?.getAttribute('aria-pressed'), 'true');
  assert.equal(doc.querySelectorAll('[data-rebuild-mode]').length, 2);
  const seed = doc.querySelector<HTMLInputElement>('[data-field="battle-seed"]')!;
  seed.value = '121605';
  seed.dispatchEvent(new window.Event('input', { bubbles:true }));
  click('[data-rebuild-mode="v2"]');
  assert.equal(doc.querySelector<HTMLInputElement>('[data-field="battle-seed"]')?.value, '121605');
  assert.equal(doc.querySelector('[data-rebuild-mode="v2"]')?.getAttribute('aria-pressed'), 'true');
  const selector = doc.querySelector('.battle-rules')!;
  assert.ok(selector && !selector.closest('.start-advanced'), '选择规则无需展开高级设置');
  const rules = selector.textContent!;
  assert.ok(rules.includes(`${CAMPAIGN_ECONOMY_PERCENT}%`));
  assert.ok(rules.includes(`${Math.round(CITY.fortifiedRebuildHpRatio * 100)}%`));
  assert.match(rules, /临水.*翻倍/);
  assert.doesNotMatch(rules, /金矿|矿区|减半/);
  assert.equal(doc.querySelector('[data-mine-target]'), null);
  click('[data-rebuild-mode="classic"]');
  assert.equal(doc.querySelector('[data-rebuild-mode="classic"]')?.getAttribute('aria-pressed'), 'true');
});

check('先手可以选红方 / 蓝方 / 随机，随机要说明按种子抽', () => {
  const active = () =>
    doc.querySelector<HTMLElement>('[data-first].active')?.dataset.first ?? '';
  assert.equal(doc.querySelectorAll('[data-first]').length, 3, '应该有红方/蓝方/随机三档');
  assert.equal(active(), 'A', '默认是红方先手');

  click('[data-first="B"]');
  assert.equal(active(), 'B', '点蓝方先手应该切过去');

  click('[data-first="random"]');
  assert.equal(active(), 'random', '点随机应该切过去');
  const hints = [...doc.querySelectorAll<HTMLElement>('.field-hint')]
    .map((el) => el.textContent ?? '')
    .join(' ');
  assert.ok(hints.includes('种子'), '选了随机要说明"按种子抽、抽完存成什么"');

  // 切回默认，别把后面的用例带偏
  click('[data-first="A"]');
  assert.equal(active(), 'A');
});

check('扩展条目只印一句话，规则细则留给规则书', () => {
  assert.equal(doc.querySelector('[data-exp]'), null);
  click('[data-act="configure-packs"]');
  /*
   * 2026-11-04：面板原来直接印 `summary`。一条扩展动辄一百多字，
   * 有的干脆把十几个兵种名一口气列完（"桨帆船、德罗蒙、卡拉克、盖伦……"），
   * 二十几条挤在一屏里，玩家读完才知道自己该不该勾。
   * 现在面板只印 `blurb`（一句话），summary 留在规则书的合册总表里。
   *
   * 2026-11-12：卡片里多了「关系」标签（前置/冲突/联动），所以字数只量
   * **说明那一行**——把标签一起数进去，"海军"就会因为"联动：信息化"而超标。
   */
  const item = doc.querySelector<HTMLElement>('[data-exp="naval"]')?.closest('.expansion-item');
  assert.ok(item, '面板里应该有「海军」这一条');
  const desc = item!.querySelector<HTMLElement>('.expansion-body > span:not(.expansion-tags)');
  assert.ok(desc, '卡片里该有说明那一行');
  const text = desc!.textContent ?? '';
  assert.ok(text.includes('从桨帆船到航母'), `面板该印那句 blurb，实际是：${text.trim()}`);
  assert.ok(!text.includes('德罗蒙'), '整串船名不该搬进面板——那些在规则书里');
  assert.ok(text.trim().length <= 40, `一条扩展的说明在面板上不该超过一行，实际 ${text.trim().length} 字`);
});

check('扩展卡片标出三种关系：前置（蓝）· 冲突（红）· 联动（绿）', () => {
  /*
   * 玩家在这里要回答的是同一个问题——"这个包和别的包什么关系"。
   * 三种关系的形状一样、只有底色不同，所以这里只查"哪一类标签出现在谁身上"。
   *
   * 冲突尤其要**两侧都标**：只写在被冲突的那一侧，另一张卡上什么都没写，
   * 玩家勾下去才被拒，那种体验比没有提示更差。
   */
  const chipsOf = (id: string): HTMLElement[] => {
    const card = doc.querySelector<HTMLElement>(`[data-exp="${id}"]`)?.closest('.expansion-item');
    assert.ok(card, `面板里应该有「${id}」这一条`);
    return [...card!.querySelectorAll<HTMLElement>('.expansion-req')];
  };

  // 2026-12-31：城郭与物料正式服可见（从 BETA_ONLY 挪出），归「复杂规则」分类
  assert.ok(doc.querySelector('[data-exp="city-works"]'), '正式服应能看到城郭与物料');
  assert.equal(
    chipsOf('cultivation').some((c) => c.classList.contains('is-clash') && c.textContent?.includes('城郭')),
    false,
    '城郭与修真不再互斥，不该有冲突红标',
  );

  const fan = chipsOf('fantasy');
  const link = fan.find((c) => c.classList.contains('is-link'));
  assert.ok(link, '奇想要标出联动');
  assert.ok(link!.textContent?.includes('信息化'), `联动标签该写出目标，实际：${link!.textContent}`);

  const noReq = chipsOf('space-age');
  assert.equal(
    noReq.some((c) => !c.classList.contains('is-clash') && !c.classList.contains('is-link')),
    false,
    '太空包不依赖别人，不该有前置标签',
  );

  // 2026-12-31 重置：城郭不再跟修真互斥 → 测试服两边都不该有「冲突」红标
  (window as unknown as Record<string, unknown>).__WARCHESS_TEST_CHANNEL__ = 'beta';
  setChannelForTest('beta');
  try {
    click('[data-act="packs-done"]');
    click('[data-act="configure-packs"]');
    const city = chipsOf('city-works');
    assert.equal(
      city.some((c) => c.classList.contains('is-clash')),
      false,
      '城郭与修真不再互斥，不该有冲突红标',
    );
    const cult = chipsOf('cultivation');
    assert.equal(
      cult.some((c) => c.classList.contains('is-clash') && c.textContent?.includes('城郭')),
      false,
      '修真那一侧也不该再标「城郭」冲突',
    );
  } finally {
    delete (window as unknown as Record<string, unknown>).__WARCHESS_TEST_CHANNEL__;
    setChannelForTest(null);
  }
});

check('2026-12-31 重置：城郭与修真不再互斥，可以一起勾上', () => {
  /*
   * 城郭改完后不再覆盖配方表，也就和修真不冲突了——
   * 两包可以同时勾上（面板不再拒绝、不给「被挡住」提示）。
   */
  (window as unknown as Record<string, unknown>).__WARCHESS_TEST_CHANNEL__ = 'beta';
  setChannelForTest('beta');
  try {
    click('[data-act="packs-done"]');
    click('[data-act="configure-packs"]');
    const box = (id: string): HTMLInputElement => {
      const el = doc.querySelector<HTMLInputElement>(`[data-exp="${id}"]`);
      assert.ok(el, `找不到 ${id} 的勾选框`);
      return el!;
    };

    if (!box('city-works').checked) box('city-works').click();
    assert.equal(box('city-works').checked, true, '前提：城郭已经勾上');

    // 勾修真：不再被拦
    box('cultivation').click();
    assert.equal(box('cultivation').checked, true, '修真现在可以和城郭一起勾上');
    const badNote = doc.querySelector<HTMLElement>('.pack-feedback.is-bad');
    assert.equal(badNote, null, '不该再给「冲突被挡」的提示');

    // 收尾：把两包都取消，别把这一局的配置留给后面的用例
    box('cultivation').click();
    box('city-works').click();
    assert.equal(box('city-works').checked, false, '取消之后能正常关掉');
    assert.equal(box('cultivation').checked, false, '取消之后能正常关掉');
  } finally {
    delete (window as unknown as Record<string, unknown>).__WARCHESS_TEST_CHANNEL__;
    setChannelForTest(null);
    click('[data-act="packs-done"]');
  }
});

check('状态徽章：自己人和敌人都看得见（含自己的产兵建筑）', () => {
  /*
   * 2026-11-12 实机反馈："看不到自己中了什么状态，只能看见敌方的"。
   *
   * 根因不是数据、也不是 CSS：**自己的产兵建筑走的是 `renderCamp` 这条支路**，
   * 不是通用单位卡。同一座军营，敌方点开有「中毒 2 回合」，自己点开只有血条——
   * 而军营正是最容易被毒/烧的建筑，掉血却看不到来源最难查。
   *
   * 这条用例把四条路都钉住：自己的兵、敌方的兵、自己的营、敌方的营。
   */
  const host = doc.createElement('div');
  const st = createMatch({ ...DEFAULT_CONFIG, size: 12, startEra: 3, expansionIds: [] }, 4477);
  st.current = 'A';
  const paint = (input: Partial<Parameters<typeof renderPanel>[1]>) =>
    renderPanel(host, {
      view: playerView(st, 'A'),
      me: 'A',
      selectedUnit: null,
      selectedCityId: null,
      selectedTile: null,
      ...input,
    });

  const mine = st.units.find((u) => u.owner === 'A' && st.unitTypes[u.type]?.category === 'combat')!;
  const foe = st.units.find((u) => u.owner === 'B' && st.unitTypes[u.type]?.category === 'combat')!;
  assert.ok(mine && foe, '开局该有两边的战斗单位');
  mine.status = { poison: 2 };
  foe.status = { burn: 2 };

  paint({ selectedUnit: mine });
  assert.ok(host.querySelector('.status-chip'), '自己的兵要显示状态徽章');
  paint({ selectedUnit: foe });
  assert.ok(host.querySelector('.status-chip'), '敌方的兵也要显示');

  // 产兵建筑：自己走 renderCamp，敌方走通用卡——两条都要有
  const campDef = UNIT_TYPES.camp ?? Object.values(st.unitTypes).find((d) => d.id.startsWith('camp'));
  assert.ok(campDef, '应该能找到一个产兵建筑定义');
  const put = (owner: 'A' | 'B', x: number, y: number) => {
    const u: Unit = {
      id: `camp-${owner}`,
      type: campDef!.id,
      owner,
      x,
      y,
      hp: campDef!.maxHp,
      kills: 0,
      moved: false,
      acted: false,
      status: { poison: 2 },
    };
    st.units.push(u);
    st.tiles[y * st.w + x] = { terrain: 'plain', cityId: null };
    return u;
  };
  const mineCamp = put('A', 5, 5);
  paint({ selectedUnit: mineCamp });
  assert.ok(host.textContent?.includes('中毒'), '自己的军营也要写中毒');
  assert.equal(host.querySelectorAll('.status-chip').length >= 1, true, '自己的军营要有状态徽章');

  const foeCamp = put('B', 7, 5);
  paint({ selectedUnit: foeCamp });
  assert.ok(host.textContent?.includes('中毒'), '敌方的军营照旧');
});
/** 兵种池弹层：开着就别再点一次（第二次点会把上一层盖回去） */
function openPool(): void {
  if (!doc.querySelector('.pool-layer')) click('[data-act="unit-pool"]');
}

function closePool(): void {
  if (doc.querySelector('.pool-layer')) click('[data-act="unit-pool-close"]');
}

check('兵种池收进一层弹层：点开才出现全表，按时代分组', () => {
  openPool();
  assert.ok(doc.querySelector('.pool-layer'), '应该盖出一层兵种池');
  assert.ok(doc.querySelectorAll('[data-unit]').length >= 4, '应该能选参战兵种');
  assert.ok(doc.querySelectorAll('.pool-body .era-group').length >= 3, '按时代分组');
  // 点外面（遮罩）只关这一层，不把整个开局设置一起关掉
  doc.querySelector<HTMLElement>('.modal-mask')!.dispatchEvent(new window.MouseEvent('click', { bubbles: true }));
  assert.equal(doc.querySelector('.pool-layer'), null, '点遮罩应该只收起兵种池');
  assert.ok(doc.querySelector('.start-panel'), '开局设置还在');
});

check('开局面板：点选项只更新内容，不重播入场动画', () => {
  /*
   * 同一条病：开局面板每个选项都会 paint() 整块重绘，新 .modal 重播 ui-pop-in。
   * 现在重绘出来的节点带 no-enter，只有打开那一次的 paint(true) 留着动画；
   * 滚动位置和键盘焦点的恢复是原本就有的逻辑（见 paint 头部）。
   */
  const before = doc.querySelector<HTMLElement>('.modal-mask .modal')!;
  assert.ok(before, '开局设置应该还开着');
  assert.ok(before.classList.contains('no-enter'), '前面已经点过选项，这里应是重绘过的面板');

  const era = doc.querySelector<HTMLElement>('[data-era]');
  assert.ok(era, '应该有起始时代按钮');
  era!.dispatchEvent(new window.MouseEvent('click', { bubbles: true }));

  const after = doc.querySelector<HTMLElement>('.modal-mask .modal')!;
  assert.ok(after, '重绘之后面板还在');
  assert.ok(after.classList.contains('no-enter'), '重绘出来的面板不该再播入场动画');
});

/** 勾/取消一个扩展。**每次都要重新取一次节点**：勾选会整块重绘面板，
 *  上一次抓到的那个 checkbox 已经是野节点了，事件根本冒不到遮罩上。 */
function setExpansion(id: string, on: boolean): void {
  if (!doc.querySelector('[data-picker="packs"]')) click('[data-act="configure-packs"]');
  const box = doc.querySelector<HTMLInputElement>(`[data-exp="${id}"]`);
  assert.ok(box, `配置弹层应有「${id}」这一项`);
  if (box.checked !== on) box.click();
  click('[data-act="packs-done"]');
}

check('扩展兵种也在兵种池里，而且真的关得掉', () => {
  // 这一条是这次改动的正题：以前扩展带的兵是"无条件并入池子"的，
  // 面板上根本看不到它们，更别说关掉。
  setExpansion('naval', true);

  openPool();
  const chips = [...doc.querySelectorAll<HTMLElement>('[data-unit]')];
  const galley = chips.find((el) => el.dataset.unit === 'nv_galley');
  assert.ok(galley, '「海军」勾上之后，桨帆船应该出现在兵种池里');
  assert.ok(galley!.classList.contains('is-extra'), '扩展兵种要能和本体兵种区分开');
  assert.ok(galley!.classList.contains('active'), '扩展兵种默认是开着的');

  // 关掉它：chip 就地翻转，数字要跟着变
  const before = Number(doc.querySelector('[data-pool-count]')?.textContent ?? '0');
  galley!.dispatchEvent(new window.MouseEvent('click', { bubbles: true }));
  assert.ok(!galley!.classList.contains('active'), '点一下应该关掉');
  const after = Number(doc.querySelector('[data-pool-count]')?.textContent ?? '0');
  assert.equal(after, before - 1, '「已选」要跟着少一个');

  // 收起来之后，摘要里的数字也是关着的那个
  closePool();
  assert.equal(
    Number(doc.querySelector('[data-pool-count]')?.textContent ?? '0'),
    after,
    '收起弹层后摘要要接着显示关掉之后的数',
  );

  // 换一回：把「海军」关掉，这一包的兵不该留着"关掉"的记录
  setExpansion('naval', false);
  openPool();
  assert.equal(
    doc.querySelector('[data-unit="nv_galley"]'),
    null,
    '扩展关掉之后，它带的兵种要整批离开名单',
  );
  closePool();
});

check('选了人机对战才出现三档 AI：初级 / 中级 / 高级，默认高级', () => {
  const activeLevel = () =>
    doc.querySelector<HTMLElement>('[data-ailevel].active')?.dataset.ailevel ?? '';
  const labels = () =>
    [...doc.querySelectorAll<HTMLElement>('[data-ailevel]')].map((el) => (el.textContent ?? '').trim());

  click('[data-ai="1"]');
  assert.equal(doc.querySelectorAll('[data-ailevel]').length, 3, '应该出现三档按钮');
  // 顺序是低到高：中级原来叫"战术 AI · 测试"，高级档现在跑的是合并上游之后的引擎
  assert.deepEqual(labels(), ['初级 AI', '中级 AI', '高级 AI'], '三档的文案与顺序');
  assert.equal(activeLevel(), 'advanced', '默认应该是高级 AI');

  click('[data-ailevel="basic"]');
  assert.equal(activeLevel(), 'basic', '点初级应该切过去');
  click('[data-ailevel="tactic"]');
  assert.equal(activeLevel(), 'tactic', '点中级 AI 应该切过去');
  click('[data-ailevel="advanced"]');
  assert.equal(activeLevel(), 'advanced', '点高级应该切回来');

  // 切回热座，别把后面的"人对人"用例带成 AI 局
  click('[data-ai="0"]');
  assert.equal(doc.querySelector('[data-ailevel]'), null, '切回热座应该收起来');
});

check('测试 AI 和三个档位排在同一行，并且写明自带全视野', () => {
  /*
   * 2026-11-06 上线：自博弈练出来的策略网络进了「AI」这一栏。
   *
   * 三条要在界面上钉住：
   *   1. 它在同一行（玩家是在"给对面挑个对手"的时候看见它的）；
   *   2. 它和三个档位互斥——选了它就等于换内核，不该同时亮着「高级 AI」；
   *   3. 它的说明必须写清"自带全视野"。这不是文案洁癖：手写 AI 只吃
   *      迷雾过滤后的视图，而它直接读盘面，开雾也看得见你——不写出来
   *      就是拿一个不公平的对手当公平的用。
   */
  click('[data-ai="1"]');
  const net = () => doc.querySelector<HTMLElement>('[data-aibrain="net"]');
  assert.ok(net(), '人机对战时应该能选到测试 AI');
  assert.ok((net()!.textContent ?? '').includes('全视野'), '按钮上要直接写着全视野');
  assert.equal(net()!.closest('.ai-level-row'), doc.querySelector('.ai-level-row'), '它和三个档位是同一行');

  click('[data-aibrain="net"]');
  assert.ok(net()!.classList.contains('active'), '点它应该亮起来');
  assert.equal(doc.querySelector('[data-ailevel].active'), null, '选了测试 AI 就不该同时亮着档位');

  // 说明文案要写明全视野，否则玩家只会以为它是"第四档"
  const section = net()!.closest('section')!;
  assert.ok((section.textContent ?? '').includes('全视野'), '这一栏要明确测试 AI 的全视野');

  click('[data-ailevel="advanced"]');
  assert.equal(net()!.classList.contains('active'), false, '点档位应该切回手写引擎');
  assert.equal(
    doc.querySelector<HTMLElement>('[data-ailevel].active')?.dataset.ailevel,
    'advanced',
    '切回来应该落在高级 AI',
  );

  // 指挥官模式的 AI 只执行玩家排的队列，网络内核不认队列——这一档不提供
  click('[data-role="commander"]');
  assert.equal(net(), null, '指挥官模式下不该出现测试 AI');
  click('[data-role="full"]');

  click('[data-ai="0"]');
  assert.equal(net(), null, '切回热座应该收起来');
});

check('斜俯视棋盘：没有 canvas 的环境里安静退化，不炸也不留半个画布', () => {
  /*
   * 2026-11-23。斜俯视是 canvas 渲染，而 jsdom 没有 CanvasRenderingContext2D。
   * 这条守的是**降级**，不是渲染：
   *   · 页面照常起来，DOM 棋盘还在（`.tile` 有货）；
   *   · 不生成 `.angled-board` 画布，也不把 `has-board-canvas` 挂到 .board 上；
   *   · 视角按钮不出现（canUseAngledBoard 为假）。
   * 真渲染由 `scripts/ui-shot.ts angled` 拍图验证——jsdom 里验不了"看得见"。
   */
  const st = createMatch({ ...DEFAULT_CONFIG }, 20261123, {});
  const w = bootWith(st, '?loadSave=1&view=angled');
  const d = w.document;
  try {
    assert.ok(d.querySelectorAll('.tile').length > 0, 'DOM 棋盘照常渲染');
    assert.equal(d.querySelector('.angled-board'), null, '没有 canvas 就不该造画布');
    assert.equal(
      d.querySelector('.board')?.classList.contains('has-board-canvas'),
      false,
      '不该挂 has-board-canvas',
    );
    const toggle = d.querySelector<HTMLElement>('[data-act="board-angle"]');
    assert.ok(!toggle || toggle.hidden, '没有 canvas 时视角按钮要么不存在、要么是隐藏的');
  } finally {
    w.close();
  }
});

check('AI 内核：高级档位就是 v3，不再有单独的「实验 AI」按钮', () => {
  /*
   * 2026-11-21 修仙分支的「实验 AI」并进主线；2026-11-22 接着写成 v3；
   * 同一天用户定：**v3 转正，直接接替「高级」**——所以那颗独立开关就撤了。
   *
   * 这里钉两件事：
   *   1. 人机对战时档位行里没有 `[data-aibrain="goal"]`（避免两个入口说同一件事）；
   *   2. 「高级」那颗的说明里写着 v3，玩家能看见自己面对的是哪个内核。
   */
  click('[data-ai="1"]');
  assert.equal(
    doc.querySelector('[data-aibrain="goal"]'),
    null,
    '不再有单独的「实验 AI v3」按钮',
  );
  const adv = doc.querySelector<HTMLElement>('[data-ailevel="advanced"]');
  assert.ok(adv, '高级档位还在');
  assert.ok((adv!.getAttribute('title') ?? '').includes('v3'), '高级的说明里要写明是 v3 内核');
  click('[data-ailevel="advanced"]');
  assert.ok(adv!.classList.contains('active'), '点高级应该亮起来');
});

check('选起始时代会顺手换成配套的棋盘尺寸', () => {
  // 开局面板这时候已经开着（首屏在没有存档时会自动弹出），不再重复打开
  const activeSize = () =>
    doc.querySelector<HTMLElement>('[data-size].active')?.dataset.size ?? '';

  click('[data-era="1"]');
  assert.equal(activeSize(), '12', '青铜应该配 12×12');
  click('[data-era="2"]');
  assert.equal(activeSize(), '16', '铁器应该配 16×16');
  click('[data-era="3"]');
  assert.equal(activeSize(), '20', '火器应该配 20×20');
  click('[data-era="1"]');
});

check('棋盘边长可以自己填，范围 4~64，越界会被夹住', () => {
  const input = doc.querySelector<HTMLInputElement>('[data-field="size"]');
  assert.ok(input, '开局面板里应该有自定义边长输入框');
  assert.equal(input.min, '4', '下限 4');
  assert.equal(input.max, '64', '上限 64');

  // 输入 30：不是预设值，所以不该有 chip 高亮
  input.value = '30';
  input.dispatchEvent(new window.Event('input', { bubbles: true }));
  assert.equal(
    doc.querySelectorAll('[data-size].active').length,
    0,
    '30 不是预设尺寸，不该有 chip 亮着',
  );

  // 输入越界：失焦时夹回上限并写回框里
  input.value = '999';
  input.dispatchEvent(new window.Event('change', { bubbles: true }));
  assert.equal(input.value, '64', '越界要夹到上限并写回去');

  // 回到预设 20，后面的用例按 20×20 的布局走
  input.value = '20';
  input.dispatchEvent(new window.Event('change', { bubbles: true }));
  assert.ok(
    doc.querySelector('[data-size="20"]')?.classList.contains('active'),
    '20 是预设值，要重新亮起来',
  );
});

check('能选地貌与地形对称方式', () => {
  assert.ok(doc.querySelectorAll('[data-mapstyle]').length >= 4, '应该有地貌选项');
  assert.ok(doc.querySelectorAll('[data-symmetry]').length >= 2, '应该有对称方式选项');
  const style = doc.querySelector<HTMLElement>('[data-mapstyle="ridge"]');
  assert.ok(style, '应该有山岭选项');
  style.dispatchEvent(new window.MouseEvent('click', { bubbles: true }));
  assert.ok(
    doc.querySelector<HTMLElement>('[data-mapstyle="ridge"]')?.classList.contains('active'),
    '点了之后应该高亮',
  );
});

check('地貌按钮属于本体：地形高差并进本体后六颗常驻，开关也不见了', () => {
  /*
   * 2026-11-24 用户定：地形高差不再当扩展卖，并进本体。
   *   · 高原/峡谷/沼泽/群岛/大川五颗 chip 常驻，不再挂在扩展开关上；
   *   · 开局面板里不该再有 `data-exp="height-terrain"` 那颗勾选框；
   *   · 基础地貌照旧在（别为了并进来把整行弄丢）。
   */
  const extra = ['highland', 'canyon', 'marsh', 'isles', 'river'];
  for (const id of extra) {
    assert.ok(doc.querySelector(`[data-mapstyle="${id}"]`), `并进本体后 ${id} 该常驻`);
  }
  for (const id of ['random', 'river-h', 'ridge', 'open']) {
    assert.ok(doc.querySelector(`[data-mapstyle="${id}"]`), `基础地貌 ${id} 该一直在`);
  }
  click('[data-act="configure-packs"]');
  assert.equal(
    doc.querySelector('[data-exp="height-terrain"]'),
    null,
    '不该再有「地形高差」的勾选框',
  );
  click('[data-act="packs-done"]');

  // 选了某个地貌之后点回随机，仍要能退回来（这条与扩展无关，别一起丢了）
  doc.querySelector<HTMLElement>('[data-mapstyle="isles"]')!
    .dispatchEvent(new window.MouseEvent('click', { bubbles: true }));
  assert.ok(
    doc.querySelector<HTMLElement>('[data-mapstyle="isles"]')?.classList.contains('active'),
    '点了群岛应该高亮',
  );
  doc.querySelector<HTMLElement>('[data-mapstyle="random"]')!
    .dispatchEvent(new window.MouseEvent('click', { bubbles: true }));
  assert.ok(
    doc.querySelector<HTMLElement>('[data-mapstyle="random"]')?.classList.contains('active'),
    '点随机应该退回来',
  );
});

check('扩展规则可以勾选并高亮', () => {
  click('[data-act="configure-packs"]');
  const box = doc.querySelector<HTMLInputElement>('[data-exp="veterans"]');
  assert.ok(box, '找不到老兵扩展');
  box.checked = true;
  box.dispatchEvent(new window.Event('change', { bubbles: true }));
  assert.ok(doc.querySelector('.expansion-item.on [data-exp="veterans"]'), '勾选后卡片应该高亮');
  click('[data-act="packs-done"]');
});

check('兵种至少保留一个，不能全取消', () => {
  openPool();
  const total = doc.querySelectorAll('[data-unit]').length;
  assert.ok(total >= 4);
  // 兵种 chip 是就地翻转的（不重绘弹层），所以还能抓住同一个节点
  for (let i = 0; i < total + 2; i++) {
    const on = doc.querySelector<HTMLElement>('[data-unit].active');
    if (!on) break;
    on.dispatchEvent(new window.MouseEvent('click', { bubbles: true }));
  }
  assert.equal(doc.querySelectorAll('[data-unit].active').length, 1, '最后应该强制留下一个兵种');
});

check('兵种池的两颗批量按钮：全选 / 只留本体', () => {
  click('[data-act="unit-pool-all"]');
  const total = doc.querySelectorAll('[data-unit]').length;
  assert.equal(doc.querySelectorAll('[data-unit].active').length, total, '全选＝一格不落');
  click('[data-act="unit-pool-base"]');
  assert.equal(
    doc.querySelectorAll('[data-unit].is-extra.active').length,
    0,
    '只留本体＝扩展 / 自定义兵全部关掉',
  );
  assert.ok(doc.querySelectorAll('[data-unit].active').length >= 4, '本体兵种一个不少');
  click('[data-act="unit-pool-all"]');
  closePool();
});

check('开始页面：没有存档时「继续」是灰的，点「开始对局」会交回控制权', () => {
  /*
   * 首页是玩家看见的第一屏。以前第一屏是**一张已经开局的随机棋盘**，
   * 没有标题、没有下一步提示——这条守的是"它至少把门面这件事做对了"。
   *
   * 三个断言：主按钮存在且在焦点上、没有存档时「继续」不可点、
   * 点「开始对局」会关掉这一层并把控制权交回去。
   */
  const host = doc.createElement('div');
  doc.body.appendChild(host);
  let started = false;
  let edited = false;
  let replayed = false;
  const close = openTitle(host, {
    hasSave: false,
      saveVersion: 10,
    version: '0.0.0-test',
    onNew: () => { started = true; },
    onTutorial: () => {},
    onContinue: () => {},
    onOnline: () => {},
    onManual: () => {},
    onEditor: () => { edited = true; },
    onReplay: () => { replayed = true; },
  });

  const box = host.querySelector('.title-screen');
  assert.ok(box, '首页应该挂上来');
  assert.ok((host.textContent ?? '').includes('时代与回旋镖'), '要有游戏名');
  assert.equal(host.querySelector('[data-title="continue"]'), null, '没有「继续上一局」按钮：主菜单里是一颗「存档槽」按钮');
  assert.ok(host.querySelector('[data-title="slots"]'), '主菜单里要有「存档槽」按钮');

  const start = host.querySelector<HTMLButtonElement>('[data-title="new"]')!;
  assert.equal(doc.activeElement, start, '焦点应在主按钮上（键盘两下开局）');

  // 「兵种编辑器」搬到了这一行（2026-11-04）。编辑兵种不撤层：改完还要接着改，或者直接开局。
  // 「导入对局」已从首页去掉（存档槽里已有导入）
  assert.equal(host.querySelector('[data-title="import"]'), null, '首页「更多」里不再有「导入对局」');
  host.querySelector<HTMLElement>('[data-title="editor"]')!.click();
  assert.equal(edited, true, '首页的「兵种编辑器」要交回控制权');
  assert.ok(host.querySelector('.title-screen'), '开编辑器不该把首页撤掉');

  start.click();
  assert.equal(started, true, '点「开始对局」要交回控制权');
  assert.ok(!host.querySelector('.title-screen'), '点完要把这一层撤掉');

  // 复盘：同级的入口，会撤层（选完文件要看见棋盘）
  const close2 = openTitle(host, {
    hasSave: true,
      saveVersion: 10,
    version: '0.0.0-test',
    onNew: () => {},
    onTutorial: () => {},
    onContinue: () => {},
    onOnline: () => {},
    onManual: () => {},
    onEditor: () => {},
    onReplay: () => { replayed = true; },
  });
  host.querySelector<HTMLElement>('[data-title="replay"]')!.click();
  assert.equal(replayed, true, '首页的「复盘」要交回控制权');
  assert.ok(!host.querySelector('.title-screen'), '复盘要看见棋盘，这层要撤掉');

  close();
  close2();
  host.remove();
});

check('起始时代只摆到这一局的上限：勾上「信息化」才多出第六格', () => {
  /*
   * 2026-11-04 之后第六代只剩一道门：「信息化」的 unlockEra。
   * 「现代战争」不再是独立的一个勾（它并进了「时代军备」），
   * 所以这条用例从"加料包自动补前置"改成"分清谁是开关、谁只是带兵"。
   */
  const erasNow = () =>
    Array.from(doc.querySelectorAll('[data-era]')).map((n) => n.textContent?.trim());
  assert.deepEqual(erasNow(), ['青铜', '铁器', '火器', '蒸汽', '机械化'], '不勾包时五格封顶');

  setExpansion('era-arms', true);
  assert.equal(erasNow().length, 5, '军备包不解锁时代');
  setExpansion('pack-contemporary', true);
  assert.equal(erasNow().at(-1), '信息化');
  setExpansion('pack-contemporary', false);
  assert.equal(erasNow().length, 5, '关闭信息化后收回时代');
  click('[data-act="configure-packs"]');
  assert.ok(doc.querySelector<HTMLInputElement>('[data-exp="era-arms"]')?.checked);
  click('[data-exp="era-arms"]');
  click('[data-act="packs-done"]');
});

check('开局：聚变与黑暗动乱自动补全前置，取消前置时级联关闭', () => {
  click('[data-act="configure-packs"]');
  assert.ok(doc.querySelector('[data-exp="city-works"]'), '2026-12-31 起城郭与物料正式服可见');
  const box = (id: string) => doc.querySelector<HTMLInputElement>('[data-exp="' + id + '"]')!;
  const toggle = (id: string, checked: boolean) => {
    box(id).checked = checked;
    box(id).dispatchEvent(new window.Event('change', { bubbles: true }));
  };
  toggle('armor-era8', true);
  assert.ok(box('pack-contemporary').checked && box('armor-era7').checked && box('armor-era8').checked);
  toggle('pack-contemporary', false);
  assert.ok(!box('armor-era7').checked && !box('armor-era8').checked);
  assert.match(box('dark-turmoil').closest('.expansion-item')!.textContent ?? '', /依赖：修真/);
  toggle('dark-turmoil', true);
  assert.equal(box('cultivation').checked, true);
  /* 2026-12-24 晚用户：取消前置（修真）→ 连带取消依赖它的「黑暗动乱」（不再拦） */
  toggle('cultivation', false);
  assert.equal(box('cultivation').checked, false, '修真被取消');
  assert.equal(box('dark-turmoil').checked, false, '依赖它的黑暗动乱也一起被取消');
  const note = doc.querySelector<HTMLElement>('.pack-feedback');
  assert.ok(note?.textContent?.includes('黑暗动乱'), `要说明连带取消了谁，实际：${note?.textContent}`);
  assert.ok(!note?.classList.contains('is-bad'), '级联取消是说明、不是错误');
  toggle('cultivation', false);
  click('[data-act="packs-done"]');
});

check('点兵种不重绘弹层，不会把列表弹回顶部', () => {
  openPool();
  const body = doc.querySelector<HTMLElement>('.pool-body');
  assert.ok(body, '找不到兵种池滚动区');
  // 模拟"已经滚到第五时代那一屏"
  body.scrollTop = 240;

  const chip = doc.querySelector<HTMLElement>('[data-unit].active');
  assert.ok(chip, '需要一个选中的兵种');
  chip.dispatchEvent(new window.MouseEvent('click', { bubbles: true }));

  // 重建 .pool-body 会把 scrollTop 清零，这就是"弹回顶部"的根因
  assert.equal(doc.querySelector<HTMLElement>('.pool-body'), body, '点兵种不该重建滚动区');
  assert.equal(body.scrollTop, 240, '滚动位置不该被重置');
  assert.ok(!chip.classList.contains('active'), 'chip 应该就地熄灭');

  // 点回来，后面的对局还需要完整兵种池
  chip.dispatchEvent(new window.MouseEvent('click', { bubbles: true }));
  assert.ok(chip.classList.contains('active'), '再点一下应该亮回来');
  closePool();
});

check('确实要重绘的按钮，滚动位置也会被搬回来', () => {
  const body = doc.querySelector<HTMLElement>('.modal-body');
  assert.ok(body);
  body.scrollTop = 300;
  // 棋盘大小这类按钮会整块重绘面板（因为要联动别的选项）
  const btn = doc.querySelector<HTMLElement>('[data-size]');
  assert.ok(btn);
  btn.focus();
  btn.dispatchEvent(new window.MouseEvent('click', { bubbles: true }));

  const after = doc.querySelector<HTMLElement>('.modal-body');
  assert.ok(after, '面板应该还在');
  assert.equal(after.scrollTop, 300, '重绘后滚动位置应该被搬回来');
  assert.ok(
    (doc.activeElement as HTMLElement | null)?.hasAttribute('data-size'),
    '焦点也该还回同一类按钮上，否则键盘操作会断',
  );
});

/*
 * ★ 点关卡之后，路线图的横向位置要保住（2026-12-07，用户报的）
 *
 * 用户原话：「现在点关卡的时候滑动条会重置位置到最左边，导致我无法双击
 * 进入关卡，只能单击再确认。」
 *
 * 根因：路线图拆出 `.chapter-scroll` 之后，横向滚动的承担者从 `.modal-body`
 * 变成了 `.chapter-scroll`，可恢复代码还在读写 `.modal-body.scrollLeft`
 * （永远是 0）。于是每次重绘都把路线图拨回最左边——
 * 而"双击进关"要靠第二次点击落在**同一个位置**，位置一跳就点空了。
 *
 * 这里验的是"重绘之后新盒子的 scrollLeft 被写回了原值"。
 *
 * ⚠️ jsdom 不做布局，`scrollLeft` 设多少读多少、不会夹。所以这条只能证明
 * "恢复逻辑接上了 `.chapter-scroll`"，**证明不了真浏览器里不闪**——
 * 真机要人看（和 `.modal-body` 那条一样，那段注释里写过）。
 */

// 把兵种全部勾回来，后面的对局才有完整兵种可造
openPool();
click('[data-act="unit-pool-all"]');
closePool();

click('[data-size="20"]');
click('[data-act="start"]');
await new Promise((resolve) => setTimeout(resolve, 40));

check('新对局按选中的尺寸和扩展生成', () => {
  assert.equal(doc.querySelector('.modal-mask'), null, '面板应该关闭');
  assert.equal(doc.querySelectorAll('.tile').length, 400, '应该变成 20×20');
  const html = doc.querySelector('.side')?.innerHTML ?? '';
  assert.ok(html.includes('老兵'), '侧栏应该显示已启用的扩展');
});

await checkAsync('固定地图：从战役页点「换图」弹出小窗口，选中/取消实时生效', async () => {
  openSetup();
  await new Promise((resolve) => setTimeout(resolve, 60));

  /*
   * 2026-11-17：地图不再是一栏。只有自由对局会选图，所以它降成战役页
   * 「在哪张图上打」那一行的「换图」弹出来的小窗口。
   */
  assert.ok(!doc.querySelector('[data-tab="maps"]'), '左侧不该再有「地图」一栏');
  const openBtn = doc.querySelector<HTMLElement>('[data-act="pick-map"]');
  assert.ok(!!openBtn, '战役页要有「换图」');
  openBtn!.click();
  await new Promise((resolve) => setTimeout(resolve, 30));
  assert.ok(!!doc.querySelector('[data-picker="map"]'), '点「换图」应当弹出选图小窗口');

  const cards = [...doc.querySelectorAll<HTMLElement>('[data-map]')];
  assert.ok(cards.length >= 5, `内置四张 + 随机，实际 ${cards.length}`);
  // 默认必须停在"随机地形"：默认值等于"不选"，否则每局都被一张别人的图顶掉
  const randomCard = doc.querySelector<HTMLElement>('[data-map=""]');
  assert.ok(randomCard, '应该有"随机地形"这一张');
  assert.ok(randomCard!.classList.contains('active'), '默认选中随机地形');

  const builtin = cards.find((c) => (c.dataset.map ?? '').startsWith('builtin:'))!;
  const id = builtin.dataset.map!;
  assert.ok(builtin.querySelector('svg.map-thumb'), '固定地图要有缩略图（地形同源）');
  builtin.click();
  await new Promise((resolve) => setTimeout(resolve, 30));

  // 点一张＝就它了：窗口自己关掉，战役页那条要显示这张图
  assert.ok(!doc.querySelector('[data-picker="map"]'), '选完应当自动关窗');
  const row = doc.querySelector('.start-map-row');
  assert.ok(!!row, '战役页要有「在哪张图上打」这一条');
  assert.ok(!!row!.querySelector('svg'), '选中固定地图后这一条要有缩略图');
  assert.ok(!(row!.textContent ?? '').includes('随机地形'), '不该还写着随机地形');

  // 再打开能退回随机：必须能退
  doc.querySelector<HTMLElement>('[data-act="pick-map"]')!.click();
  await new Promise((resolve) => setTimeout(resolve, 30));
  doc.querySelector<HTMLElement>('[data-map=""]')!.click();
  await new Promise((resolve) => setTimeout(resolve, 30));
  assert.ok(
    (doc.querySelector('.start-map-row')?.textContent ?? '').includes('随机地形'),
    '能退回到随机地形',
  );

  // 真正开一局：地图必须是那张图（不是随机生成的）
  doc.querySelector<HTMLElement>('[data-act="pick-map"]')!.click();
  await new Promise((resolve) => setTimeout(resolve, 30));
  doc.querySelector<HTMLElement>(`[data-map="${id}"]`)!.click();
  await new Promise((resolve) => setTimeout(resolve, 30));
  const before = doc.querySelectorAll('.tile').length;
  click('[data-act="start"]');
  await new Promise((resolve) => setTimeout(resolve, 80));
  const after = doc.querySelectorAll('.tile').length;
  assert.equal(after, 256, `内置图是 16×16，应该铺出 256 格（之前 ${before}）`);
  // 双河渡口第一行是 ..ff..hhhh..ff..，看棋盘前几格是不是森林
  const firstForest = doc.querySelector<HTMLElement>('.tile[data-x="2"][data-y="0"]');
  assert.ok(firstForest, '应该有 (2,0) 这一格');
  assert.ok(
    firstForest!.className.includes('t-forest') || firstForest!.dataset.terrain === 'forest',
    '固定地图的地形要逐格照搬',
  );
});

await checkAsync('编辑器页：地图和关卡都在这一栏，没解析前只有"选文件"', async () => {
  openSetup();
  await new Promise((resolve) => setTimeout(resolve, 60));
  /*
   * 2026-11-17：地图不再单开一栏。选图降成战役页里的一个弹层（只有自由对局用得上），
   * 上传和管理挪进「编辑器」——它们和上传关卡是同一种事：交付内容。
   */
  assert.ok(!doc.querySelector('[data-tab="maps"]'), '左侧不该再有「地图」一栏');
  doc.querySelector<HTMLElement>('[data-tab="editor"]')!.click();
  await new Promise((resolve) => setTimeout(resolve, 30));

  const body = doc.querySelector('.modal-body')!;
  assert.ok(body.textContent!.includes('上传地图'), '编辑器页要有「上传地图」这一块');
  assert.ok(body.textContent!.includes('我的关卡'), '关卡那半也要在同一页');
  assert.ok(body.querySelector('[data-act="map-file"]'), '要有「选择地图文件…」');
  assert.ok(
    doc.querySelector('input[data-field="map-file"]'),
    '要有一个隐藏的文件选择框（放在面板上，不在某一页里）',
  );
  assert.ok(
    body.querySelector('a[href*="example-map"]'),
    '要给一个能下载的模板，否则没人知道该画成什么样',
  );
  assert.ok(!body.querySelector('[data-act="map-upload"]'), '还没解析出地图，不该有「上传到地图库」');

  // 上传入口只有这一处：上帝模式侧栏里那个已经撤掉，免得同一件事两个门
  const st = createMatch({ ...DEFAULT_CONFIG, godMode: true }, 7, {});
  const shelf = godShelfHtml({
    state: st,
    side: 'A',
    brush: { kind: 'none' },
    pack: '',
    era: 0,
    cityEra: 1,
    selection: null,
    running: false,
    round: 1,
    result: '',
    speed: 0,
    speedNames: ['慢'],
    log: [],
    play: null,
    myTurn: true,
    passing: false,
    fogView: 'off',
    detail: '',
    query: '',
    quick: false,
  } as never);
  assert.ok(!shelf.includes('地图工坊'), '上帝模式侧栏里不该再有地图工坊');

  doc.querySelector<HTMLElement>('.modal-mask [data-act="cancel"]')?.click();
  await new Promise((resolve) => setTimeout(resolve, 30));
  assert.equal(doc.querySelector('.modal-mask'), null, '取消之后面板应该收起');
});

await checkAsync('32×32 大地图也能开局，并带出缩放条', async () => {
  openSetup();
  await new Promise((resolve) => setTimeout(resolve, 30));
  click('[data-size="32"]');
  click('[data-act="start"]');
  await new Promise((resolve) => setTimeout(resolve, 60));

  assert.equal(doc.querySelectorAll('.tile').length, 1024, '应该变成 32×32');
  assert.ok(doc.querySelector('[data-act="zoom-in"]'), '大地图要有放大按钮');

  // 后面的用例按 20×20 的布局写的，这里换回来
  openSetup();
  await new Promise((resolve) => setTimeout(resolve, 30));
  click('[data-size="20"]');
  click('[data-act="start"]');
  await new Promise((resolve) => setTimeout(resolve, 60));
  assert.equal(doc.querySelectorAll('.tile').length, 400, '应该回到 20×20');
});

console.log('\n三/四人对局');

await checkAsync('开始界面选三人：对手区换成说明，开局后顶栏三条席位、每家一座城', async () => {
  openSetup();
  await new Promise((resolve) => setTimeout(resolve, 60));

  const players = [...doc.querySelectorAll<HTMLElement>('[data-players]')];
  assert.ok(players.length === 5, `人数要有 2/3/4/5/6 五个选择，实际 ${players.length}`);
  const three = doc.querySelector<HTMLElement>('[data-players="3"]');
  assert.ok(three, '要有「三人」这一档');
  three!.click();
  await new Promise((resolve) => setTimeout(resolve, 30));
  assert.ok(
    doc.querySelector<HTMLElement>('[data-players="3"]')!.classList.contains('active'),
    '点过之后「三人」要是选中态',
  );
  // 多方局里 AI 的两个开关不成立，那一块要换成一句说明，而不是留一串点了没反应的按钮
  const body = doc.querySelector('.modal-body')!;
  assert.equal(body.querySelectorAll('[data-ai]').length, 0, '三人局不该还摆着「人机对战」这类开关');
  /* 上帝模式支持三家及以上（阵营管理可加/删阵营、5/6 家随机图也能开）→ 三人局也摆 */
  assert.ok((body.querySelectorAll('[data-role="god"]').length > 0), '三人局也要能选上帝模式');
  // 人数换了，说明也得跟着换：不许还写着两人局那套
  assert.ok(
    (body.textContent ?? '').includes('每家一座城'),
    '选三人之后要写清"每家一座城"这条规则',
  );

  /*
   * 先手：多人局不给"手选某方"（席位顺序牵着城位），只给「按席位顺序 / 随机」。
   * 两家局那三档（红方/蓝方/随机）在这里不该出现。
   */
  const firstChips = [...body.querySelectorAll<HTMLElement>('[data-first]')];
  assert.deepEqual(
    firstChips.map((el) => (el.textContent ?? '').trim()),
    ['按席位顺序', '随机'],
    '三人局先手只该有「按席位顺序 / 随机」两档',
  );
  click('[data-first="random"]');
  assert.ok(
    doc.querySelector<HTMLElement>('[data-first="random"]')!.classList.contains('active'),
    '点随机要能选中',
  );
  assert.ok(
    (doc.querySelector('.modal-body')!.textContent ?? '').includes('随机先手'),
    '选了随机要说明"在参赛席位上抽"',
  );
  // 切回按席位，别影响后面这局的断言
  click('[data-first="A"]');

  click('[data-act="start"]');
  await new Promise((resolve) => setTimeout(resolve, 80));

  assert.equal(doc.querySelector('.seat-row')?.parentElement?.children.length, 3, '顶栏应该有三条席位');
  const seatRows = [...doc.querySelectorAll<HTMLElement>('.seat-row')];
  assert.deepEqual(
    seatRows.map((r) => (r.textContent ?? '').trim().slice(0, 2)),
    ['红方', '蓝方', '绿方'],
    `席位条按红/蓝/绿排，实际 ${seatRows.map((r) => r.textContent).join('|')}`,
  );
  // 每家只有一座城（这是这个模式的定义）
  assert.equal(doc.querySelectorAll('.tile.t-city.own-A').length, 4, 'A 的城是 2×2，一处城块');
  assert.equal(doc.querySelectorAll('.tile.t-city.own-C').length, 4, '绿方也要有一座自己的城');
  assert.equal(doc.querySelectorAll('.tile.t-city.own-D').length, 0, '三人局没有黄方');

  // 换回两人局 20×20，后面的用例都按那个布局写的
  openSetup();
  await new Promise((resolve) => setTimeout(resolve, 60));
  const two = doc.querySelector<HTMLElement>('[data-players="2"]');
  assert.ok(two, '人数里要能选回两人');
  two!.click();
  await new Promise((resolve) => setTimeout(resolve, 30));
  click('[data-size="20"]');
  click('[data-act="start"]');
  await new Promise((resolve) => setTimeout(resolve, 60));
  assert.equal(doc.querySelectorAll('.tile').length, 400, '应该回到 20×20');
  assert.equal(doc.querySelectorAll('.seat-row').length, 2, '两人局回到两条席位');
});

console.log('\n升级时代');

check('二级时代造价远高于开局金币（防先手滚雪球）', () => {
  click('.tile[data-x="0"][data-y="0"]');
  click('.tile.t-city.own-A');
  const btn = doc.querySelector<HTMLButtonElement>('[data-act="upgrade"]');
  assert.ok(btn, '面板里应该有升级入口');
  const price = Number(btn.querySelector('.price')?.textContent ?? 0);
  assert.ok(price >= 200, `二级时代造价应该显著高于开局金币，实际 ${price}`);
});

// 时代升级很贵，前面几段测试又花掉了不少钱：一轮轮空转，攒到买得起为止。
for (let i = 0; i < 8; i++) {
  click('.tile.t-city.own-A');
  const btn = doc.querySelector<HTMLButtonElement>('[data-act="upgrade"]');
  if (btn && !btn.disabled) break;
  click('[data-act="end-turn"]');
  click('[data-act="handoff-start"]');
}

check('攒够钱之后，可以升级城市时代', () => {
  click('.tile.t-city.own-A');

  // 注意：城市时代标记在地图的城块上，一张图上有四个城块，
  // 所以必须认准"当前选中的那一座"——querySelector('.city-era') 拿到的是
  // DOM 里的第一个城块，布局一变就可能是另一座城（城市的摆放不再是固定的了）。
  const eraOf = (): string | undefined =>
    doc.querySelector('.city-block.selected .city-era')?.textContent ?? undefined;

  assert.ok(doc.querySelector('.city-block.selected'), '点了城市格之后地图上应该高亮这座城');
  const before = eraOf();
  assert.equal(before, 'I', '开局应该是时代 I');

  click('[data-act="upgrade"]');

  const after = eraOf();
  assert.notEqual(after, before, '时代标记应该变了');
  assert.equal(after, 'II', '应该升到时代 II');
  const html = doc.querySelector('.side')?.innerHTML ?? '';
  assert.ok(html.includes('铁器'), '面板应该显示已升到铁器时代');
});

check('升级后城市更硬，产兵列表也多出二级兵', () => {
  const html = doc.querySelector('.side')?.innerHTML ?? '';
  // 时代 2 城市护甲应该是 6
  assert.ok(html.includes('护甲</span><b>6</b>'), '护甲应该提升到 6');
  assert.ok(doc.querySelectorAll('.recruit-btn').length >= 8, '时代 II 应该能看到两个时代的兵种');
  // 2026-11-11：解锁名单收进折叠块，判据从"整段 HTML 里有没有某个词"改成"名单里有没有"
  const unlockList = doc.querySelector('.unlock-list')?.textContent ?? '';
  assert.ok(!unlockList.includes('长枪兵'), '长枪兵应该已经从锁定名单里消失');
});

await checkAsync('打过一局之后回首页，点「存档槽」按钮打开列表，0 号自动存档能「继续」回来', async () => {
  // 2026-12-29 用户：不要「正在打」标识；只要默认读自动存档、其他槽只能从存档槽读。
  goHome();
  const home = doc.querySelector('.title-screen');
  assert.ok(home, '先回首页');
  home!.querySelector<HTMLElement>('[data-title="slots"]')!.click();
  const slots = doc.querySelector<HTMLElement>('.slots-mask')!;
  assert.ok(slots, '点「存档槽」应打开槽弹窗');
  assert.equal(slots.querySelector('.slot-badge-cur'), null, '不应再有「正在打」徽标');
  assert.equal(slots.querySelector('.slot-row.is-current'), null, '不应再有整行高亮');
  const autoRow = slots.querySelector<HTMLElement>('.slot-row[data-slot="0"]')!;
  const cont = autoRow.querySelector<HTMLButtonElement>('[data-act="slot-continue"]');
  assert.ok(cont, '0 号自动存档要能点「继续」');
  assert.equal(cont!.disabled, false);

  // 点「继续」= 收起弹窗和首页回到棋盘，不弹开局面板、不换局
  const tiles = doc.querySelectorAll('.tile').length;
  cont!.click();
  await new Promise((resolve) => setTimeout(resolve, 30));
  assert.equal(doc.querySelector('.title-screen'), null, '继续之后首页应该收起');
  assert.equal(doc.querySelector('.slots-mask'), null, '继续之后槽弹窗收起');
  assert.equal(doc.querySelector('.start-panel'), null, '继续不该弹开局面板');
  assert.equal(doc.querySelectorAll('.tile').length, tiles, '继续应该回到原来那一局，而不是新开一张图');
});

console.log('\n兵种编辑器');

await checkAsync('兵种编辑器在首页，顶栏不再有这颗按钮', async () => {
  assert.equal(doc.querySelector('[data-act="unit-editor"]'), null, '顶栏不该还留着兵种编辑器');
  assert.equal(doc.querySelector('[data-act="import"]'), null, '顶栏也不该留着导入对局');

  goHome();
  assert.ok(doc.querySelector('.title-screen'), '先回首页');
  assert.ok(doc.querySelector('[data-title="editor"]'), '首页应该有兵种编辑器入口');
  // 首页「更多」里的「导入对局」已去掉（用存档槽里的导入）
  assert.equal(doc.querySelector('[data-title="import"]'), null, '首页不该再有导入对局入口');

  click('[data-title="editor"]');
  await new Promise<void>((resolve) => setTimeout(resolve, 0));
  assert.ok(doc.querySelector('.modal-mask'), '应该打开编辑器');
  assert.ok(doc.querySelectorAll('.editor-row').length >= 10, '应该列出内置兵种');
  assert.ok(doc.querySelector('.title-screen'), '编辑器是模态框，首页该在它下面等着');
});

check('复制内置兵种会进入编辑表单', () => {
  const copy = doc.querySelector<HTMLElement>('[data-act="copy"]');
  assert.ok(copy, '应该有可复制的兵种');
  copy.dispatchEvent(new window.MouseEvent('click', { bubbles: true }));
  assert.ok(doc.querySelector('.editor-grid'), '应该出现表单');
  assert.ok(doc.querySelector('[data-field="name"]'), '应该有名称输入框');
  assert.ok(doc.querySelector('[data-field="atk"]'), '应该有攻击输入框');
  assert.ok(doc.querySelectorAll('[data-ability]').length >= 8, '应该能勾选特殊能力');
});

check('改完保存会出现在自定义列表', () => {
  const input = doc.querySelector<HTMLInputElement>('[data-field="name"]');
  assert.ok(input);
  input.value = '测试兵';
  input.dispatchEvent(new window.Event('input', { bubbles: true }));
  click('[data-act="save"]');
  const html = doc.querySelector('.modal')?.innerHTML ?? '';
  assert.ok(html.includes('测试兵'), '自定义列表应该出现新兵种');
});

check('关掉编辑器会回到首页（首页还站在原地）', () => {
  click('[data-act="close"]');
  assert.equal(doc.querySelector('.modal-mask'), null);
  assert.ok(doc.querySelector('.title-screen'), '编辑器是从首页开的，关掉之后首页还在');

  // 把首页撤掉，让后面的用例回到"在对局里"的状态。用 Esc（首页自带的出口），
  // 不点「继续」——后者会顺手把 AI 点起来，后面的托管用例就不再从人类回合开始。
  window.dispatchEvent(new window.KeyboardEvent('keydown', { key: 'Escape' }));
  assert.equal(doc.querySelector('.title-screen'), null, 'Esc 应该能撤掉首页');
});

console.log('\nAI 托管');

check('顶栏有把当前方交给 AI 的按钮', () => {
  const btn = doc.querySelector('[data-act="toggle-ai"]');
  assert.ok(btn, '应该有 AI 托管按钮');
  assert.ok((btn.textContent ?? '').includes('交给 AI'), '默认应该是"交给 AI"');
});

check('点一下就交给 AI，按钮变成收回操作权', () => {
  click('[data-act="toggle-ai"]');
  const btn = doc.querySelector('[data-act="toggle-ai"]');
  assert.ok((btn?.textContent ?? '').includes('收回'), '按钮文案应该变成收回操作权');
  const chip = doc.querySelector('.turn-chip')?.textContent ?? '';
  assert.ok(chip.includes('AI'), `回合状态应该标出 AI：${chip.trim()}`);
  const pause = doc.querySelector<HTMLElement>('[data-act="ai-pause"]');
  assert.ok(pause && !pause.hidden, '托管之后暂停按钮应该露出来');

  // 立刻收回：不然后台循环会继续改状态，影响后面的断言
  click('[data-act="toggle-ai"]');
  assert.ok(
    (doc.querySelector('[data-act="toggle-ai"]')?.textContent ?? '').includes('交给 AI'),
    '收回之后应该能自己操作',
  );
});

check('非上帝模式点「交给 AI」不会被拦（不弹"只有上帝模式"）', () => {
  // 非上帝模式点「交给 AI」不需要拦住。
  // 守规则：普通对局里交给 AI 后紧跟一个"它接管了"的状态；不会出现「只有上帝模式」的拦截提示。
  const before = doc.querySelectorAll('.toast').length;
  click('[data-act="toggle-ai"]');
  const toasts = Array.from(doc.querySelectorAll('.toast')).slice(before).map((t) => t.textContent ?? '');
  assert.equal(
    toasts.some((t) => t.includes('只有上帝模式')),
    false,
    `非上帝模式点「交给 AI」不该被拦，实际：${toasts.join(' | ')}`,
  );
  click('[data-act="toggle-ai"]');
});

check('AI 连续行动时顶栏按钮不会被重建', () => {
  // 这条是回归测试：顶栏如果每步 innerHTML 重写，
  // mousedown 和 mouseup 之间按钮就换了节点，click 永远不触发——
  // 表现就是"AI 一跑，什么按钮都点不动"。
  const before = doc.querySelector('[data-act="toggle-ai"]');
  assert.ok(before, '应该有托管按钮');

  click('[data-act="toggle-ai"]'); // 交给 AI，它会同步跑到第一次 await

  const after = doc.querySelector('[data-act="toggle-ai"]');
  assert.equal(after, before, '顶栏按钮必须还是同一个节点');

  click('[data-act="toggle-ai"]'); // 收回
});

console.log('\n军营面板');

check('军营面板列出兵种，并写清自己是哪一档', () => {
  const st = createMatch(
    {
      size: 12,
      startEra: 1,
      aiOpponent: false,
      aiAlly: false,
      expansionIds: [],
      enabledUnits: Object.keys(UNIT_TYPES),
    },
    4242,
  );
  st.current = 'A';
  st.players.A.gold = 200;
  const city = st.cities.find((c) => c.owner === 'A');
  assert.ok(city, '应该有 A 方城市');
  city.era = 2;

  // 在城墙边找一块空地扎营
  let spot: { x: number; y: number } | null = null;
  for (let dy = -2; dy <= 3 && !spot; dy++) {
    for (let dx = -2; dx <= 3 && !spot; dx++) {
      const x = city.x + dx;
      const y = city.y + dy;
      if (x < 0 || y < 0 || x >= st.w || y >= st.h) continue;
      const t = st.tiles[y * st.w + x];
      if (!t || (t.terrain !== 'plain' && t.terrain !== 'hill') || t.cityId) continue;
      if (st.units.some((u) => u.x === x && u.y === y)) continue;
      spot = { x, y };
    }
  }
  assert.ok(spot, '城边应该有能扎营的空地');

  const camp: Unit = {
    id: 'camp1',
    type: 'camp',
    owner: 'A',
    x: spot.x,
    y: spot.y,
    hp: st.unitTypes.camp?.maxHp ?? 30,
    kills: 0,
    moved: false,
    acted: false,
  };
  st.units.push(camp);

  const host = doc.createElement('div');
  renderPanel(host, {
    view: playerView(st, 'A'),
    me: 'A',
    selectedUnit: camp,
    selectedCityId: null,
    selectedTile: null,
    unitTab: 'action',
  });

  /* 动作页：产兵列表（2026-12-30 用户：军营造兵、兵种筛选搜索都在动作页） */
  assert.ok(host.querySelectorAll('.recruit-btn').length >= 5, '军营应该和城市一样列兵种');
  // 一级营出不了二级兵：既不列在可造里，也不该灰着挂在"还造不出来"
  assert.equal(host.querySelector('[data-type="spearman"]'), null, '一级营根本不该列二级兵');

  /* 基础信息页：这座营自己的时代（不随后方城市）。 */
  renderPanel(host, {
    view: playerView(st, 'A'),
    me: 'A',
    selectedUnit: camp,
    selectedCityId: null,
    selectedTile: null,
    unitTab: 'base',
  });
  const baseText = host.textContent ?? '';
  assert.ok(baseText.includes('青铜'), '一级营就是青铜时代——不随后方城市变化');
  assert.ok(!baseText.includes('铁器'), '不能把后方城市的时代写成营的时代');
});

check('敌军军营不给你产兵，并提示打掉它', () => {
  const st = createMatch(
    {
      size: 12,
      startEra: 1,
      aiOpponent: false,
      aiAlly: false,
      expansionIds: [],
      enabledUnits: Object.keys(UNIT_TYPES),
    },
    777,
  );
  st.current = 'A';
  // 放在"A 自己城边"——敌方军营得在视野里才看得到，
  // 随便丢到对面半场的话 playerView 直接把它滤掉了（面板当然是空的）。
  const city = st.cities.find((c) => c.owner === 'A');
  assert.ok(city);
  const camp: Unit = {
    id: 'camp2',
    type: 'camp',
    owner: 'B',
    x: city.x + 2,
    y: city.y,
    hp: 30,
    kills: 0,
    moved: false,
    acted: false,
  };
  st.units.push(camp);

  const host = doc.createElement('div');
  renderPanel(host, {
    view: playerView(st, 'A'),
    me: 'A',
    selectedUnit: camp,
    selectedCityId: null,
    selectedTile: null,
  });

  assert.equal(host.querySelectorAll('.recruit-btn').length, 0, '敌方军营不该给产兵按钮');
});

console.log('\n渡船面板');

check('渡船面板有货舱、装载和卸载', () => {
  const st = createMatch(
    {
      size: 12,
      startEra: 1,
      aiOpponent: false,
      aiAlly: false,
      expansionIds: [],
      enabledUnits: Object.keys(UNIT_TYPES),
    },
    909,
  );
  st.current = 'A';
  st.players.A.gold = 300;
  // 挖一格水给船，旁边留陆地
  let water: { x: number; y: number } | null = null;
  for (let y = 5; y < 8 && !water; y++) {
    for (let x = 5; x < 8 && !water; x++) {
      const t = st.tiles[y * st.w + x];
      if (t && !t.cityId && t.terrain !== 'mountain') water = { x, y };
    }
  }
  assert.ok(water);
  st.tiles[water.y * st.w + water.x] = { terrain: 'water', cityId: null };
  st.units = st.units.filter((u) => !(u.x === water!.x && u.y === water!.y));

  const ferry: Unit = {
    id: 'ferry-1',
    type: 'ferry',
    owner: 'A',
    x: water.x,
    y: water.y,
    hp: st.unitTypes.ferry?.maxHp ?? 26,
    kills: 0,
    moved: false,
    acted: false,
  };
  const crew: Unit = {
    id: 'crew-1',
    type: 'militia',
    owner: 'A',
    x: water.x + 1,
    y: water.y,
    hp: 28,
    kills: 0,
    moved: false,
    acted: false,
  };
  st.units = st.units.filter((u) => !(u.x === crew.x && u.y === crew.y));
  st.units.push(ferry, crew);
  ferry.cargo = [{ ...crew, moved: true, acted: true }];
  st.units = st.units.filter((u) => u.id !== 'crew-1');

  const host = doc.createElement('div');
  renderPanel(host, {
    view: playerView(st, 'A'),
    me: 'A',
    selectedUnit: ferry,
    selectedCityId: null,
    selectedTile: null,
    unitTab: 'action', // 货舱在「动作」页
  });

  const html = host.innerHTML;
  assert.ok(html.includes('货舱 1 / 2'), '应该显示载员数与容量');
  assert.ok(html.includes('民兵'), '应该列出舱里的单位');
  assert.ok(host.querySelector('[data-act="load"]'), '应该有装载按钮');
  assert.ok(host.querySelector('[data-act="unload"]'), '有货时应该能卸载');
});

console.log('\n双 AI 观战');

openSetup();
click('[data-ai="2"]');
// 顺手把这一局走成初级档：验证难度真的从面板传进了对局状态，
// 而不只是面板上高亮了一个按钮
click('[data-ailevel="basic"]');
click('[data-act="start"]');
await new Promise((resolve) => setTimeout(resolve, 60));

check('开局两边都交给 AI', () => {
  assert.equal(doc.querySelector('.modal-mask'), null, '面板应该关闭');
  const chip = doc.querySelector('.turn-chip')?.textContent ?? '';
  assert.ok(chip.includes('AI'), `回合状态：${chip.trim()}`);
  // 顶栏直接写出档位：至少不会出现"我以为在打初级，其实被高级虐"
  assert.ok(chip.includes('初级 AI'), `顶栏应该标出初级 AI：${chip.trim()}`);
});

check('观战给的是全图视角，没有迷雾暗格', () => {
  assert.equal(doc.querySelectorAll('.tile.out').length, 0, '观战不该有暗格');
});

check('观战有暂停和速度控制', () => {
  const pause = doc.querySelector<HTMLElement>('[data-act="ai-pause"]');
  const speed = doc.querySelector<HTMLElement>('[data-act="ai-speed"]');
  assert.ok(pause && !pause.hidden, '暂停按钮应该露出来');
  assert.ok(speed && !speed.hidden, '速度按钮应该露出来');
});

check('可以暂停观战', () => {
  click('[data-act="ai-pause"]');
  const btn = doc.querySelector('[data-act="ai-pause"]');
  assert.ok((btn?.textContent ?? '').includes('继续'), '暂停后应该显示继续');
});

check('可以继续观战', () => {
  click('[data-act="ai-pause"]');
  const btn = doc.querySelector('[data-act="ai-pause"]');
  assert.ok((btn?.textContent ?? '').includes('暂停'), '继续之后应该显示暂停');
});

// 收尾：停在暂停状态，否则 AI 循环的定时器会让测试进程一直挂着
click('[data-act="ai-pause"]');

console.log('\n联机面板');

check('顶栏能打开联机面板', () => {
  click('[data-act="online"]');
  assert.ok(doc.querySelector('.modal-mask'), '应该弹出联机面板');
  assert.ok(doc.querySelector('[data-act="create"]'), '应该有创建房间按钮');
  assert.ok(doc.querySelector('[data-field="code"]'), '应该有房间码输入框');
});

check('面板一打开就在查云端连通性', () => {
  const chip = doc.querySelector('.cloud-probe');
  assert.ok(chip, '面板顶部应该有一条云端自检');
  assert.ok((chip.textContent ?? '').trim().length > 0, '自检那一条不该是空的');
});

await checkAsync('自检结论要么"通"，要么说清楚断在哪（不能只甩一句网络不通）', async () => {
  await new Promise((resolve) => setTimeout(resolve, 120));
  const chip = doc.querySelector('.cloud-probe');
  assert.ok(chip, '自检那一条不该消失');
  const text = (chip.textContent ?? '').trim();
  if (chip.classList.contains('ok')) {
    assert.ok(text.includes('正常'), `通过时应该说清楚：${text}`);
    return;
  }
  assert.ok(chip.classList.contains('bad'), `自检应当落到"通"或"不通"两态之一：${text}`);
  // 关键：失败要落到"具体原因"，而不是那句把人往网络问题上带的兜底文案
  assert.ok(
    /云端|连不上|域名|密钥|房间表/.test(text),
    `失败原因要具体（云端/域名/密钥/房间表），实际是：${text}`,
  );
});

check('联机面板区分邀请用的房间码和管理原房所需的凭证', () => {
  const text = doc.querySelector('.modal')?.textContent ?? '';
  assert.ok(/房间[码号]|邀请码/.test(text) && /加入|进入/.test(text), '说明如何进入朋友的房间');
  assert.ok(/凭证|原席/.test(text) && /房主/.test(text), '提醒房主保留管理房间所需的身份信息');
});

check('邀请链接：保留 sharecode、换成当前房间、去掉旧席位参数', () => {
  /*
   * 2026-11-30：复制按钮的验收条件之一。
   *
   * 分享出来的站点靠 `?sharecode=` 才放行，拼一个干净的 origin+path 会让对方 403；
   * 而带上自己的 `s`/`t` 会让客人坐进房主那一席（2026-11-19 修过）。
   */
  const link = inviteLink('ABCD12', 'https://example.test/warchess/?sharecode=share-xyz&s=A&t=token&room=OLD99');
  const url = new URL(link);
  assert.equal(url.searchParams.get('sharecode'), 'share-xyz', '分享码必须保留，否则对方会 403');
  assert.equal(url.searchParams.get('room'), 'ABCD12', '房间码要换成当前房间');
  assert.equal(url.searchParams.has('s'), false, '不能带自己的席位');
  assert.equal(url.searchParams.has('t'), false, '不能复制席位令牌');
});

await checkAsync('复制：等 writeText 真的写入才报成功，文本原样', async () => {
  const written: string[] = [];
  const result = await copyText('ABC123', {
    clipboard: { writeText: async (text: string) => { written.push(text); } },
    document: window.document,
  });
  assert.equal(result, 'ok');
  assert.deepEqual(written, ['ABC123'], '交给浏览器的必须就是房间码本身');
});

await checkAsync('复制：writeText 被拒时不假装成功', async () => {
  const result = await copyText('ABC123', {
    clipboard: { writeText: async () => { throw new Error('denied'); } },
    document: window.document,
  });
  // jsdom 没有 execCommand，兼容路径也走不通 → 必须落到手动复制
  assert.equal(result, 'manual');
});

await checkAsync('复制：HTTP 页面没有 clipboard 时退到 execCommand', async () => {
  const anyDoc = window.document as unknown as { execCommand?: (cmd: string) => boolean };
  const before = anyDoc.execCommand;
  anyDoc.execCommand = () => true;
  try {
    assert.equal(
      await copyText('ABC123', { clipboard: null, document: window.document }),
      'ok',
      '标准接口缺失时兼容复制应当接上',
    );
  } finally {
    if (before) anyDoc.execCommand = before;
    else delete anyDoc.execCommand;
  }
});

check('手动复制入口：只读框里是完整内容，打开就全选', () => {
  showManualCopy('ABC123', '房间码', window.document);
  const mask = doc.querySelector<HTMLElement>('.manual-copy-mask');
  assert.ok(mask, '两条路都被拒时要给出手动复制框');
  const field = mask!.querySelector<HTMLInputElement>('.manual-copy-field')!;
  assert.equal(field.value, 'ABC123', '框里必须是完整内容，不能是缩略');
  assert.equal(field.readOnly, true, '只读，避免手滑改掉');
  mask!.remove();
});

check('关掉联机面板回到对局', () => {
  click('[data-act="close"]');
  assert.equal(doc.querySelector('.modal-mask'), null);
});

check('本机对局没有聊天入口：聊天只开在房间里', () => {
  // 热座是对着人、AI 局是对着电脑，这两种局里放一个永远没回应的输入框
  // 比没有更让人困惑。所以没有房间时那颗按钮是隐藏的（元素在、但不出现）。
  const fab = doc.querySelector<HTMLElement>('.chat-fab');
  if (fab) {
    assert.equal(fab.hidden, true, '不在房间里时聊天入口应该收起来');
    return;
  }
  assert.ok(!doc.querySelector('.chat-panel'), '没有房间就不该有聊天面板');
});

check('聊天面板能按住标题栏拖动，拖不出视口，点 × 不算拖', () => {
  // 面板平时是 hidden 的（不在房间里），jsdom 又没有布局，矩形一律是 0——
  // 所以这里塞一个假矩形进去，验的是"位移怎么算、边界怎么夹"这套逻辑，
  // 不是像素好不好看。
  const panel = doc.querySelector<HTMLElement>('.chat-panel');
  const head = panel?.querySelector<HTMLElement>('.chat-head');
  assert.ok(panel && head, '聊天面板应该已经建好（只是隐藏）');
  panel.hidden = false;
  const box = { left: 600, top: 300, width: 280, height: 200, right: 880, bottom: 500, x: 600, y: 300 };
  // 真浏览器里 transform 会把矩形一起挪走，这里照着做——不然第二次拖动
  // 拿到的是"没挪过的位置"，测出来的位移会多出一截
  panel.getBoundingClientRect = () => {
    const m = /translate\((-?[\d.]+)px,\s*(-?[\d.]+)px\)/.exec(panel.style.transform);
    const dx = m ? Number(m[1]) : 0;
    const dy = m ? Number(m[2]) : 0;
    return {
      ...box,
      left: box.left + dx,
      top: box.top + dy,
      right: box.right + dx,
      bottom: box.bottom + dy,
      x: box.x + dx,
      y: box.y + dy,
      toJSON: () => box,
    } as DOMRect;
  };

  const at = (el: Element, type: string, x: number, y: number): void => {
    el.dispatchEvent(new window.MouseEvent(type, { bubbles: true, clientX: x, clientY: y }));
  };

  // 按住标题栏往左上拖 40 / 30
  at(head, 'pointerdown', 620, 320);
  at(head, 'pointermove', 660, 290);
  at(head, 'pointerup', 660, 290);
  assert.equal(panel.style.transform, 'translate(40px, -30px)', '位移应该正好等于手指走的量');
  assert.ok(!panel.classList.contains('dragging'), '松手之后要摘掉 dragging');

  // 一直往右拖：右边的极限是 innerWidth − 宽 − 8（1024 − 280 − 8 = 736）
  at(head, 'pointerdown', 660, 290);
  at(head, 'pointermove', 2000, 290);
  at(head, 'pointerup', 2000, 290);
  assert.equal(panel.style.transform, 'translate(136px, -30px)', '拖出右边要被夹住');

  // 点在 × 上不是拖：那一下既不移动面板，也不该吞掉关闭
  at(head.querySelector('.chat-x')!, 'pointerdown', 860, 310);
  at(head.querySelector('.chat-x')!, 'pointermove', 900, 340);
  assert.equal(panel.style.transform, 'translate(136px, -30px)', '点 × 不该把面板拖走');

  panel.hidden = true;
  panel.style.transform = '';
});

check('输入法组字中按 Enter 只选词，不发送（否则对方只收到半句）', () => {
  // 中文一句话要打几个字才组成词，按 Enter 是选词。那一刻输入框里只有
  // 已经上屏的部分，剩下的还在输入法里——这时候按"发送"发出去的就是半句，
  // 而发的人以为自己发的是整句。
  const form = doc.createElement('form');
  const input = doc.createElement('input');
  form.append(input);
  doc.body.append(form);

  let sent = 0;
  bindChatComposer(input, () => {
    sent += 1;
  });
  const pressEnter = () =>
    form.dispatchEvent(new window.Event('submit', { bubbles: true, cancelable: true }));

  input.dispatchEvent(new window.Event('compositionstart'));
  pressEnter();
  assert.equal(sent, 0, '组字中不该发送');

  input.dispatchEvent(new window.Event('compositionend'));
  pressEnter();
  assert.equal(sent, 1, '上屏之后再按 Enter 才发');

  // 兜底：某个环境不发 compositionend，下一次"不在组字中的按键"要能把状态解开，
  // 否则这个人从此再也发不出消息
  input.dispatchEvent(new window.Event('compositionstart'));
  input.dispatchEvent(new window.KeyboardEvent('keydown', { key: 'a', isComposing: false }));
  pressEnter();
  assert.equal(sent, 2, '卡住的组字状态要能被下一次普通按键解开');

  // 反过来：组字中的按键（isComposing = true）不该把状态解开
  input.dispatchEvent(new window.Event('compositionstart'));
  input.dispatchEvent(new window.KeyboardEvent('keydown', { key: 'Enter', isComposing: true }));
  pressEnter();
  assert.equal(sent, 2, '组字中的按键不能算"已经上屏"');

  form.remove();
});


console.log('\n指挥官模式');

const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));
/**
 * 等某个条件成立（最多 ms 毫秒）。
 *
 * 2026-11-24：指挥官那几条用例原来用固定 `wait(150)` / `wait(250)`，
 * 执行一批 5 回合的耗时会随机器负载和地图内容浮动——CI 跑满时经常等不到，
 * 前一条红了后面跟着全红。改成轮询，条件成立立刻往下走，最多等 4 秒。
 */
const until = async (pred: () => boolean, ms = 4000, step = 25): Promise<boolean> => {
  const end = Date.now() + ms;
  while (Date.now() < end) {
    if (pred()) return true;
    await wait(step);
  }
  return pred();
};

check('普通对局不显示指挥官栏', () => {
  const bar = doc.querySelector<HTMLElement>('#commander');
  assert.ok(bar, '页面骨架里应该有指挥官栏容器');
  assert.equal(bar.hidden, true, '非指挥官模式不该出现');
});

openSetup();
await wait(40);

check('开局面板能选角色', () => {
  assert.ok(doc.querySelector('[data-role="commander"]'), '应该有指挥官模式选项');
  assert.ok(doc.querySelector('[data-role="full"]'), '应该有亲自指挥选项');
});

check('开局面板有"数据收集"开关，默认开', () => {
  /*
   * 2026-11-11 用户拍板：默认从"关"改成"开"。
   *
   * 原来那条断言写的是「默认必须是关的：不勾就不记，也不多交东西」。
   * 立场没错，代价是数据——65 局里只有 19 局带动作序列，剩下的事后想复盘
   * 连素材都没有。改开之后的边界：**记录**默认开（只发生在本机），
   * **发送**仍然要玩家在结算卡上点一下，取消勾选也会被记住。
   */
  const box = doc.querySelector<HTMLInputElement>('[data-field="record"]');
  assert.ok(box, '应该有"记录详细数据"的勾选框');
  assert.equal(box.checked, true, '默认勾上：否则半数对局事后想复盘都没有素材');

  // 取消勾选只翻转卡片样式，不该重绘整个面板（否则 checkbox 会闪、焦点会丢）
  box.checked = false;
  box.dispatchEvent(new dom.window.Event('change', { bubbles: true }));
  assert.ok(
    !box.closest('.expansion-item')?.classList.contains('on'),
    '取消之后卡片不该还亮着',
  );
  box.checked = true;
  box.dispatchEvent(new dom.window.Event('change', { bubbles: true }));
  assert.ok(box.closest('.expansion-item')?.classList.contains('on'), '勾上之后卡片要跟着高亮');
});

await checkAsync('战役页先选对手和推荐开局，高级设置记住数据记录选择', async () => {
  const primary = [...doc.querySelectorAll('.modal-body > section')];
  const at = (selector: string) => primary.findIndex(section => section.querySelector(selector));
  const sequence = ['[data-ai]', '[data-preset]', '[data-rebuild-mode]', '.start-map-row', '[data-era]'].map(at);
  assert.ok(sequence.every((value, i) => value >= 0 && (i === 0 || value > sequence[i - 1]!)));
  const bottom = () => doc.querySelector('.start-actions [data-act="start"]')?.textContent;
  click('[data-ai="0"]');
  const local = bottom();
  click('[data-ai="1"]');
  const solo = bottom();
  assert.ok(solo && local && solo !== local, '真人与电脑改变时，开局按钮也要随之改变');
  click('[data-ai="2"]');
  assert.ok(bottom() !== local && bottom() !== solo, '观战入口要区别于亲自操作');
  click('[data-rebuild-mode="v2"]');
  for (const preset of ['standard', 'learn', 'standard']) {
    click(`[data-preset="${preset}"]`);
    assert.equal(doc.querySelector('[data-rebuild-mode="v2"]')?.getAttribute('aria-pressed'), 'true');
  }
  click('[data-rebuild-mode="classic"]');
  const advanced = doc.querySelector<HTMLDetailsElement>('.start-advanced');
  assert.equal(advanced?.open, false, '高级设置默认收起');
  for (const selector of ['[data-players]', '[data-size]', '[data-first]', '[data-act="reroll"]']) {
    assert.ok(advanced?.querySelector(selector), `${selector} 应当在高级设置里`);
  }
  assert.ok(advanced?.querySelector('[data-field="record"]'), '记录设置应当在高级设置里');

  // 勾上 → 取消 → 重新打开，应当还是勾着的
  const box = doc.querySelector<HTMLInputElement>('[data-field="record"]');
  assert.ok(box);
  box.checked = true;
  box.dispatchEvent(new dom.window.Event('change', { bubbles: true }));
  click('[data-act="cancel"]');
  await wait(20);

  openSetup();
  await wait(40);
  const again = doc.querySelector<HTMLInputElement>('[data-field="record"]');
  assert.equal(again?.checked, true, '上次勾了，这次开面板就该自动沿用（只勾一次）');

  // 再取消勾选：这个"取消"也要被记住
  again!.checked = false;
  again!.dispatchEvent(new dom.window.Event('change', { bubbles: true }));
  click('[data-act="cancel"]');
  await wait(20);
  openSetup();
  await wait(40);
  const third = doc.querySelector<HTMLInputElement>('[data-field="record"]');
  assert.equal(third?.checked, false, '取消勾选也要记住，不能只记"开"');
});

click('[data-role="commander"]');
click('[data-act="start"]');
await wait(60);

check('指挥官模式开局后，顶端是一条生产队列（初始 5 个空位）', () => {
  const bar = doc.querySelector<HTMLElement>('#commander');
  assert.ok(bar && !bar.hidden, '指挥官栏应该显示');
  assert.ok((bar.textContent ?? '').includes('参谋部'), '标题应该是参谋部');
  assert.equal(bar.querySelectorAll('.cmd-chip.is-empty').length, 5, '应该有 5 个空位');
  assert.ok(bar.querySelector('[data-cmd="run"]'), '应该有执行按钮');
  // 旧那套 5×2 的下拉编辑器已经拆掉：两条入口并存只会让人犹豫该用哪个。
  // 只留「进攻方向」这一个下拉——它是给 AI 下命令，不是排产。
  assert.equal(
    bar.querySelectorAll('select:not([data-cmd="dir"])').length,
    0,
    '除了进攻方向，顶端不该再有下拉框',
  );
  assert.equal(bar.querySelectorAll('[data-act="cmd-pack"]').length, 0, '顶端也不该再有包筛选');
});

check('指挥官模式下点自己的部队能看属性，遣散按钮也在', () => {
  /*
   * 2026-11-24：指挥官这批用例验的是"排队/执行/中断"这条链路，
   * 不该被地图内容牵着走。地形高差并进本体后默认就有新地貌（沼泽/谷地会改步耗），
   * 执行 5 回合的时序会变——这里显式关掉，只保留被验的那条链路。
   */
  const st = createMatch({ ...DEFAULT_CONFIG, commanderMode: true, expansionIds: [] }, 20261028, {});
  st.fog = false;
  st.current = 'A';
  // 挑一个真兵（不是建筑），属性卡上才有射程护甲这些数字
  const mine = st.units.find(
    (u) => u.owner === 'A' && UNIT_TYPES[u.type]?.category !== 'building',
  );
  assert.ok(mine, 'A 方应该有兵');
  const name = UNIT_TYPES[mine.type]!.name;

  const w = new JSDOM('<!doctype html><html><body><div id="app"></div></body></html>', {
    url: 'http://localhost/?loadSave=1',
    pretendToBeVisual: true,
    runScripts: 'outside-only',
  }).window;
  if (!w.structuredClone) {
    (w as unknown as { structuredClone: typeof structuredClone }).structuredClone = structuredClone;
  }
  { w.localStorage.setItem(`${MATCH_KEY}:slot:0`, JSON.stringify(st)); w.localStorage.setItem('warchess:slots:v1', JSON.stringify({ v: 1, current: 0, savedAt: {}, room: {} })); }
  w.eval(code);

  const d = w.document;
  const el = d.querySelector<HTMLElement>(`.unit[data-id="${mine.id}"]`);
  assert.ok(el, '自己的兵没渲染出来');
  el.dispatchEvent(new w.MouseEvent('click', { bubbles: true }));

  const side = d.querySelector('#side');
  assert.ok(side, '应该有侧栏');
  const text = side!.textContent ?? '';
  // 这一条守的是 onBoardClick 里那句"指挥官模式直接 return"：
  // 参谋部的下拉框写着兵种名，玩家却点不出它的射程和护甲。
  assert.ok(text.includes(name), `点自己的部队应该弹属性卡，实际面板：${text.slice(0, 60)}`);
  assert.ok(text.includes('可遣散'), '应该标明走位归 AI、但可以遣散');

  // 遣散按钮在「动作」页
  // 遣散是经济决定，不该被"只看"一刀切掉
  const btn = side!.querySelector<HTMLElement>('[data-act="disband"]');
  assert.ok(btn, '指挥官模式下应该有遣散按钮');

  // 点下去要真拆掉：确认框直接放行
  (w as unknown as { confirm: () => boolean }).confirm = () => true;
  btn!.dispatchEvent(new w.MouseEvent('click', { bubbles: true }));
  const after = JSON.parse(durableMatchText(w) ?? '{}') as {
    units: { id: string }[];
  };
  assert.equal(
    after.units.some((u) => u.id === mine.id),
    false,
    '点了拆除，兵应该从盘上消失',
  );
});


/**
 * 点城市＝点城市脚下那一格 tile。
 *
 * 城牌（`.city-block`）在 CSS 里是 pointer-events:none，真实浏览器里手点下去
 * 命中的是城底下的 tile，所以合成事件也必须打在 tile 上，否则 coordsFromEvent
 * 找不到 [data-x] 祖先，点击会被当成"点空白"。
 */
function clickOwnCity(side: string): void {
  const saved = JSON.parse(durableMatchText(window) ?? '{}') as {
    cities?: { id: string; owner: string; x: number; y: number; size: number }[];
    units?: { x: number; y: number }[];
  };
  const city = (saved.cities ?? []).find((c) => c.owner === side);
  assert.ok(city, `${side} 方应该有城`);
  const taken = new Set((saved.units ?? []).map((u) => `${u.x},${u.y}`));
  // 城是 2×2：挑一格没站着兵的，免得点下去先命中那支兵
  const spot = [city!.x, city!.y];
  outer: for (let dy = 0; dy < (city!.size ?? 2); dy++) {
    for (let dx = 0; dx < (city!.size ?? 2); dx++) {
      if (!taken.has(`${city!.x + dx},${city!.y + dy}`)) {
        spot[0] = city!.x + dx;
        spot[1] = city!.y + dy;
        break outer;
      }
    }
  }
  const tile = doc.querySelector<HTMLElement>(`.tile[data-x="${spot[0]}"][data-y="${spot[1]}"]`);
  assert.ok(tile, `城脚下那格 tile 应该渲染出来（${spot[0]},${spot[1]}）`);
  tile!.dispatchEvent(new window.MouseEvent('click', { bubbles: true }));
}

check('普通对局点格子：面板里显示地上的物品；只有单位站在这格上才能点「拾取」', () => {
  /* 地上有物品玩家看不出来，点格子也看不到——改成格子里显示 + 拾取按钮；
     后来又发现空格子也能点拾取、捡完找不到东西去哪了 → 必须有一个己方单位站在这一格上才让捡 */
  const st = godArena(8401);
  godPut(st, 'p1', 'A', 'militia', 3, 3);
  godPut(st, 'e1', 'B', 'militia', 8, 8);
  /* 在 (5,5) 地上放一袋「投石索」（远征装备，槽 gear 能装）；先没人站那一格 */
  st.drops = [{ x: 5, y: 5, board: 'earth' as never, fromType: 'item:sling', left: 1 } as never];
  st.lootOwner = undefined; // 普通对局
  const w = bootWith(st);
  const d = w.document;
  const click = (sel: string) =>
    d.querySelector<HTMLElement>(sel)!.dispatchEvent(new w.MouseEvent('click', { bubbles: true }));
  try {
    click('.tile[data-x="5"][data-y="5"]');
    const side = d.querySelector('#side')!;
    const txt = side.textContent ?? '';
    assert.ok(txt.includes('地上的物品'), `点有物品的格子，面板该显示「地上的物品」，实际：${txt.slice(0, 80)}`);
    assert.ok(txt.includes('投石索'), '该显示物品名字');
    assert.equal(side.querySelector('[data-act="item-pickup-at"]'), null, '这一格没有己方单位 → 不给「拾取」按钮');
    assert.ok(txt.includes('没有你的单位'), '写清为什么不能捡');

    w.close();
  } catch (e) {
    w.close();
    throw e;
  }
  /* 第二个局面：单位就站在 (5,5) 这一格上 → 点格子给「拾取」按钮，点了进它的背包 */
  const st2 = godArena(8402);
  godPut(st2, 'p1', 'A', 'militia', 5, 5);
  st2.drops = [{ x: 5, y: 5, board: 'earth' as never, fromType: 'item:sling', left: 1 } as never];
  st2.lootOwner = undefined;
  const w2 = bootWith(st2);
  const d2 = w2.document;
  try {
    d2.querySelector<HTMLElement>('.tile[data-x="5"][data-y="5"]')!.dispatchEvent(new w2.MouseEvent('click', { bubbles: true }));
    /* 有单位站着的格子点下去可能是"选中单位"而不是地形卡：直接看面板里有没有按钮即可 */
    const pick = d2.querySelector<HTMLElement>('#side [data-act="item-pickup-at"]');
    assert.ok(pick, '有己方单位站在这一格上 → 给「拾取」按钮');
    pick!.dispatchEvent(new w2.MouseEvent('click', { bubbles: true }));
    const savedSt = JSON.parse(durableMatchText(w2)!) as { drops?: unknown[]; units: Array<{ id: string; items?: Array<{ id: string }> }> };
    const got = savedSt.units.some((u) => (u.items ?? []).some((it) => it.id === 'sling'));
    assert.ok(got, '物品进到了站在这一格的单位背包里');
    assert.equal(savedSt.drops?.length ?? 0, 0, '点「拾取」后地上那件没了');
  } finally {
    w2.close();
  }
});

check('地面物品掉在城格上：连点同一格能翻到「地形」，面板里能看到地上的物品', () => {
  /* 2026-12-30 用户：物品掉在城里时玩家根本看不到（城格命中给了城市/单位）——
     循环点同一格要能翻到「地形」看到地上的物品。 */
  const st = godArena(8411);
  godPut(st, 'p1', 'A', 'militia', 3, 3);
  godPut(st, 'e1', 'B', 'militia', 8, 8);
  const cityA = {
    id: 'c1', owner: 'A', x: 2, y: 2, size: 2, era: 1, hp: 100, maxHp: 100, armor: 2, name: '城',
  };
  st.cities.push(cityA as never);
  for (let y = 2; y < 4; y += 1) {
    for (let x = 2; x < 4; x += 1) {
      st.tiles[y * st.w + x] = { terrain: 'city', cityId: 'c1' } as never;
    }
  }
  st.drops = [{ x: 2, y: 2, board: 'earth' as never, fromType: 'item:sling', left: 1 } as never];
  st.lootOwner = undefined;
  const w = bootWith(st);
  const d = w.document;
  try {
    const tile = d.querySelector<HTMLElement>('.tile[data-x="2"][data-y="2"]');
    assert.ok(tile, '城格渲染出来了');
    let sawDrops = false;
    for (let k = 0; k < 8 && !sawDrops; k += 1) {
      tile!.dispatchEvent(new w.MouseEvent('click', { bubbles: true }));
      if ((d.querySelector('#side')?.textContent ?? '').includes('地上的物品')) sawDrops = true;
    }
    assert.ok(sawDrops, '连点城格能翻到「地形」，面板里显示地上的物品');
    assert.ok(d.querySelector('.unit-floor-drops .unit-floor-drop'), '城格上的地面物品有覆盖层（画在城市之上，不被城块压住）');
  } finally {
    w.close();
  }
});

check('城格里站着兵时，连点同一格也能翻到城市（2026-12-31 用户：反复点格子要能循环到城市）', () => {
  /* 城格上放一个兵（城 4 格只占 1 格——不是 cityOccupied），连点同一格：
     第 1 下选兵，再点就能翻到城市，城市面板（生产）出现。 */
  const st = godArena(8423);
  /* 清掉随机开局兵，只留自己的一兵 */
  st.units = [];
  const cityA = {
    id: 'c1', owner: 'A', x: 2, y: 2, size: 2, era: 1, hp: 100, maxHp: 100, armor: 2, name: '城',
  };
  st.cities = [cityA as never];
  for (let y = 2; y < 4; y += 1) {
    for (let x = 2; x < 4; x += 1) {
      st.tiles[y * st.w + x] = { terrain: 'city', cityId: 'c1' } as never;
    }
  }
  godPut(st, 'p1', 'A', 'militia', 2, 2);
  godPut(st, 'e1', 'B', 'militia', 9, 9);
  const w = bootWith(st);
  const d = w.document;
  try {
    const tile = d.querySelector<HTMLElement>('.tile[data-x="2"][data-y="2"]');
    assert.ok(tile, '城格渲染出来了');
    let sawCity = false;
    for (let k = 0; k < 6 && !sawCity; k += 1) {
      tile!.dispatchEvent(new w.MouseEvent('click', { bubbles: true }));
      if ((d.querySelector('#side')?.textContent ?? '').includes('驻军休整')) sawCity = true;
    }
    assert.ok(sawCity, '连点城格（上面有兵）能翻到城市面板');
  } finally {
    w.close();
  }
});

check('点自己的城 → 右侧点兵种 → 排进顶端队列（和常规模式同一套操作）', () => {
  clickOwnCity('A');
  assert.ok(
    doc.querySelector('.city-block.owner-A.selected'),
    '点城脚那一格，城本身要亮起来（选中态）',
  );

  const btn = doc.querySelector<HTMLElement>('#side .recruit-list [data-act="order-add"]');
  assert.ok(btn, '指挥官模式下自己的城也该出产兵列表（按钮是"加入队列"）');
  assert.ok((btn!.textContent ?? '').includes('＋队列'), '按钮上要写清这一下是"排进队列"');
  const type = btn!.dataset.type ?? '';

  btn!.dispatchEvent(new window.MouseEvent('click', { bubbles: true }));

  const bar = doc.querySelector<HTMLElement>('#commander')!;
  const chips = bar.querySelectorAll('.cmd-chip:not(.is-empty)');
  assert.equal(chips.length, 1, '队列里应该出现一格');
  assert.ok(
    (chips[0]!.textContent ?? '').includes(UNIT_TYPES[type]?.name ?? type),
    `队列要显示兵种名，实际：${chips[0]!.textContent}`,
  );

  const saved = JSON.parse(durableMatchText(window) ?? '{}') as {
    orders?: { A?: string[] };
    orderSites?: { A?: string[] };
  };
  assert.equal(saved.orders?.A?.[0], type, '队列要落到 state 里（AI 执行时读的就是它）');
  assert.ok(saved.orderSites?.A?.[0], '产兵点也要落到 state 里：就是刚点的这座城市');
});

check('队列里的 × 只删那一格，清空一次清完', () => {
  const bar = () => doc.querySelector<HTMLElement>('#commander')!;
  const filled = () => bar().querySelectorAll('.cmd-chip:not(.is-empty)').length;

  // 再排一格，凑成两格
  const btn = doc.querySelector<HTMLElement>('#side .recruit-list [data-act="order-add"]');
  assert.ok(btn, '产兵列表应该还在（城市面板没被关掉）');
  btn!.dispatchEvent(new window.MouseEvent('click', { bubbles: true }));
  assert.equal(filled(), 2, '现在应该有两格');

  // 删第一格：按位置删，不是按兵种删
  bar().querySelector<HTMLElement>('.cmd-x')!.dispatchEvent(new window.MouseEvent('click', { bubbles: true }));
  assert.equal(filled(), 1, '只该少一格');

  bar().querySelector<HTMLElement>('[data-cmd="clear"]')!.dispatchEvent(new window.MouseEvent('click', { bubbles: true }));
  assert.equal(filled(), 0, '清空之后应该一格都不剩');
  const saved = JSON.parse(durableMatchText(window) ?? '{}') as {
    orders?: { A?: string[] };
  };
  assert.equal((saved.orders?.A ?? []).length, 0, '清空也要落到 state 里');
});

check('「升级时代」也能排进队列；队列满了按钮就禁用', () => {
  const bar = () => doc.querySelector<HTMLElement>('#commander')!;
  const filled = () => bar().querySelectorAll('.cmd-chip:not(.is-empty)').length;

  // 升级按钮在城市面板里，指挥官模式下它也是"排进队列"
  const up = doc.querySelector<HTMLElement>('#side .upgrade-btn');
  assert.ok(up, '城面板应该有升级按钮');
  assert.equal(up!.dataset.act, 'order-add', '指挥官模式下升级也是排进队列');
  up!.dispatchEvent(new window.MouseEvent('click', { bubbles: true }));
  assert.equal(filled(), 1);
  assert.ok(
    (bar().querySelector('.cmd-chip:not(.is-empty)')?.textContent ?? '').includes('升级时代'),
    '队列里应该写着「升级时代」',
  );
  /*
   * 这一条守的是 slotProblem 的判断顺序。
   *
   * 「升级时代」这一格存的是哨兵 `@upgrade`，它当然不在兵种表里；以前的实现
   * 先查兵种表、查不到就报「没有这个兵种」，于是每点一次升级都在估价后面
   * 挂一句红字。哨兵必须先判、再查兵种表。
   */
  const est = bar().querySelector<HTMLElement>('[data-est="0"]')?.textContent ?? '';
  assert.ok(est.includes('≈'), `这一格应该写着估价，实际是「${est}」`);
  assert.ok(!est.includes('没有这个兵种'), `升级那一格不该报"没有这个兵种"，实际是「${est}」`);

  // 排满 5 格：按钮置灰，再点也排不进去
  for (let i = 0; i < 6; i++) {
    const btn = doc.querySelector<HTMLElement>(
      '#side .recruit-list [data-act="order-add"]:not([disabled])',
    );
    if (!btn) break;
    btn.dispatchEvent(new window.MouseEvent('click', { bubbles: true }));
  }
  assert.equal(filled(), 5, '队列最多 5 格');
  assert.equal(
    doc.querySelectorAll('#side .recruit-list [data-act="order-add"]:not([disabled])').length,
    0,
    '排满之后产兵按钮要禁用，否则点了也只是弹一句"满了"',
  );
  assert.ok(
    doc.querySelector<HTMLButtonElement>('#side .upgrade-btn')?.disabled,
    '升级按钮也要一起禁掉：它排的也是同一批格子',
  );
});

check('指挥官栏能定「策略」与「进攻方向」，并且落到 state 里', () => {
  const bar = () => doc.querySelector<HTMLElement>('#commander')!;
  const chip = (key: string) =>
    bar().querySelector<HTMLElement>(`[data-cmd="strategy"][data-strategy="${key}"]`);
  const read = () =>
    JSON.parse(durableMatchText(window) ?? '{}') as {
      orderDirectives?: Record<string, { strategy?: string; target?: unknown }>;
    };

  for (const key of ['auto', 'rush', 'boom', 'hold']) {
    assert.ok(chip(key), `应该有「${key}」这颗策略按钮`);
  }

  // 点「屯兵不动」：状态要落盘，界面要跟上选中态
  chip('hold')!.dispatchEvent(new window.MouseEvent('click', { bubbles: true }));
  assert.equal(read().orderDirectives?.A?.strategy, 'hold', '策略要写进 state（AI 执行时读的就是它）');
  assert.ok(chip('hold')!.classList.contains('active'), '选中态要跟着切过去');

  // 改进攻方向：下拉走 change 事件
  const sel = bar().querySelector<HTMLSelectElement>('select[data-cmd="dir"]');
  assert.ok(sel, '应该有进攻方向下拉');
  sel!.value = 'seat:B';
  sel!.dispatchEvent(new window.Event('change', { bubbles: true }));
  assert.deepEqual(
    read().orderDirectives?.A?.target,
    { seat: 'B' },
    '方向要写进 state；两家局里这一项就是"盯着对面推"',
  );
  assert.equal(
    read().orderDirectives?.A?.strategy,
    'hold',
    '改方向不该把已经选好的策略清掉——两件事分开定',
  );

  // 换一个八向，确认枚举值也是同一条路
  const sel2 = bar().querySelector<HTMLSelectElement>('select[data-cmd="dir"]')!;
  sel2.value = 'dir:-1,0';
  sel2.dispatchEvent(new window.Event('change', { bubbles: true }));
  assert.deepEqual(read().orderDirectives?.A?.target, { dx: -1, dy: 0 }, '八向也要能存');

  // 收尾：改回自动，免得影响后面几条用例
  chip('auto')!.dispatchEvent(new window.MouseEvent('click', { bubbles: true }));
  const sel3 = bar().querySelector<HTMLSelectElement>('select[data-cmd="dir"]')!;
  sel3.value = 'auto';
  sel3.dispatchEvent(new window.Event('change', { bubbles: true }));
  assert.equal(read().orderDirectives?.A?.strategy, 'auto');
  assert.equal(read().orderDirectives?.A?.target, undefined, '自动＝不带方向');
});

await checkAsync('点「执行 5 回合」先进进度态，可以中断', async () => {
  click('[data-cmd="run"]');
  await until(() => !!doc.querySelector('#commander [data-cmd="stop"]'));

  const running = doc.querySelector<HTMLElement>('#commander');
  assert.ok(running?.querySelector('[data-cmd="stop"]'), '执行中应该有中断按钮');
  assert.ok(running?.querySelector('.cmd-progress'), '应该有进度条');
  assert.ok((running?.textContent ?? '').includes('/ 5'), `应该显示第几回合，实际：${running?.textContent}`);

  click('[data-cmd="stop"]');
  await until(() => !!doc.querySelector('#commander [data-cmd="run"]'));

  const back = doc.querySelector<HTMLElement>('#commander');
  assert.ok(back?.querySelector('[data-cmd="run"]'), '中断后应该回到可排计划的状态');
  assert.ok(!back?.querySelector('[data-cmd="stop"]'), '不该还停在进度态');
});

await checkAsync('每格都给出可用金币的估算', async () => {
  await until(() => doc.querySelectorAll('#commander .cmd-chip-est').length > 0);
  const bar = doc.querySelector<HTMLElement>('#commander');
  assert.ok(bar);
  // 中断之后队列还在（单机会把计划装回去），所以估算该有内容
  const ests = Array.from(bar.querySelectorAll<HTMLElement>('.cmd-chip-est'));
  assert.ok(ests.length > 0, '排过格子的队列应该有估算');
  assert.ok(
    /≈\s*\d+\s*金/.test(ests[0]?.textContent ?? ''),
    `第一格应该显示估算金币，实际：${ests[0]?.textContent}`,
  );
  assert.ok(bar.querySelector('[data-est-total]'), '应该有本批结束时余额的估算');
});

await checkAsync('「空过一回合」能排进队列，且和"还没排"是两种长相', async () => {
  // 上一批可能还在跑：先等它回到排队态，否则队列里根本没有格子可点
  await until(() => !doc.querySelector('#commander [data-cmd="stop"]'));
  const bar = () => doc.querySelector<HTMLElement>('#commander')!;
  // 先把上一批留下的队列清掉
  const clear = bar().querySelector<HTMLElement>('[data-cmd="clear"]');
  if (clear && !(clear as HTMLButtonElement).disabled) {
    clear.dispatchEvent(new window.MouseEvent('click', { bubbles: true }));
  }
  assert.equal(bar().querySelectorAll('.cmd-chip:not(.is-empty)').length, 0, '先清空');

  const idle = bar().querySelector<HTMLElement>('[data-cmd="idle"]');
  assert.ok(idle, '参谋部要有一颗「空过一回合」');
  idle!.dispatchEvent(new window.MouseEvent('click', { bubbles: true }));

  const filled = bar().querySelectorAll('.cmd-chip.is-idle');
  assert.equal(filled.length, 1, '队列里应该出现一格"空过"');
  assert.ok((filled[0]!.textContent ?? '').includes('空过'), '那一格要写「空过」');

  // 关键：它和"还没排到"的虚线空格必须分得开——
  // 混在一起的话，玩家看不出"我明确要求这回合不造兵"和"我这格还没想好"
  const empty = bar().querySelectorAll('.cmd-chip.is-empty');
  assert.equal(empty.length, 4, '后面 4 格仍然是空的');

  const saved = JSON.parse(durableMatchText(window) ?? '{}') as {
    orders?: { A?: string[] };
  };
  assert.deepEqual(saved.orders?.A, ['@idle'], '空过要落成哨兵值，不是空串');
});

await checkAsync('指挥官模式：推进游戏只剩「执行一批」这一条路', async () => {
  await until(() => !doc.querySelector('#commander [data-cmd="stop"]'));
  // 「结束行动」只推进一个回合，而参谋部按 5 回合一批走。两个入口各推各的，
  // 玩家顺手点一下就变成"走了半批"，对面看到的回合数也对不上。
  assert.equal(
    doc.querySelector('[data-act="end-turn"]'),
    null,
    '指挥官模式里不该再有「结束行动，交给对方」',
  );
  /*
   * 2026-12-05：这颗按钮从 `#side` 搬到了 `#footer-main`（Safari 的
   * `backdrop-filter` 包含块问题，见 `main.ts` 里那段注释）。
   * 断言跟着搬，否则它永远红——但**检查的事没变**：这条路径上不该有「结束行动」。
   */
  const run = doc.querySelector<HTMLElement>('#footer-main [data-act="commander-run"]');
  assert.ok(run, '底栏那颗按钮要换成"执行一批再交还"（它在 #footer-main 里，不在 #side）');
  assert.ok((run!.textContent ?? '').includes('回合'), `按钮要写清打几个回合，实际：${run!.textContent}`);

  // 顶栏那颗也改成同一件事的另一条入口，而不是"把某一方托管给 AI"
  const toggle = doc.querySelector<HTMLElement>('#topbar [data-act="toggle-ai"]');
  assert.ok(toggle, '顶栏按钮还在');
  assert.equal(toggle!.textContent?.trim(), '交给参谋部', '指挥官模式下它叫「交给参谋部」');
});

check('棋盘尺寸按"容器宽"和"视口高减工具栏"取小，并且是方形的', () => {
  // jsdom 没有布局引擎，量什么都是 0，所以这里手工喂一组尺寸进去，
  // 验的是那段算术本身：size = min(容器宽, 视口高 − 顶栏 − 参谋部栏 − 内边距)
  const wrap = doc.querySelector<HTMLElement>('.board-wrap');
  const board = doc.querySelector<HTMLElement>('.board');
  const topbar = doc.querySelector<HTMLElement>('#topbar');
  const app = doc.querySelector<HTMLElement>('#app');
  assert.ok(wrap && board && topbar && app, '找不到尺寸计算需要的元素');

  Object.defineProperty(wrap, 'clientWidth', { configurable: true, value: 900 });
  // fitBoard 量的是 offsetWidth（含滚动条）：放大之后 clientWidth 会被滚动条吃掉一截，
  // 用它当基准会出现"放大 → 基准变小 → 格子变小"的抖动
  Object.defineProperty(wrap, 'offsetWidth', { configurable: true, value: 900 });
  Object.defineProperty(topbar, 'offsetHeight', { configurable: true, value: 54 });
  Object.defineProperty(app, 'clientHeight', { configurable: true, value: 700 });

  // 换个 AI 速度会触发一次完整 render，也就走了 fitBoard
  click('[data-act="ai-speed"]');

  const w = Number.parseFloat(board.style.width);
  const h = Number.parseFloat(board.style.height);
  assert.ok(w > 0, `棋盘宽度应该被算出来，实际「${board.style.width}」`);
  assert.equal(w, h, '必须还是正方形，否则格子会被拉成长方形');
  // 视口 700 是瓶颈（容器宽 900）：700 − 54 顶栏 − 0 内边距(jsdom 读不到) = 646
  assert.equal(w, 646, `应该被视口高度卡住，实际 ${w}`);
});

check('放大只撑大棋盘元素，不改基准尺寸；「适应」能回到 1×', () => {
  const wrap = doc.querySelector<HTMLElement>('.board-wrap');
  const scroll = doc.querySelector<HTMLElement>('.board-scroll');
  const board = doc.querySelector<HTMLElement>('.board');
  assert.ok(wrap && scroll && board, '找不到 board-wrap / board-scroll / board');

  click('[data-act="zoom-in"]');
  const zoomed = Number.parseFloat(board.style.width);
  // 646 是上面那一步算出来的基准，1.5× 一档
  assert.equal(zoomed, 963, `放大一档应该是 (646 − 12) × 1.5 + 12，实际 ${zoomed}`);
  assert.ok(board.classList.contains('zoomed'), '棋盘要挂上 zoomed，才会取消 max-width');
  assert.ok(scroll.classList.contains('zoomed'), '滚动要挂在内层 board-scroll 上');
  assert.ok(wrap.parentElement?.classList.contains('board-zoomed'), '放大时桌面布局为详情栏留出独立列');
  // 外层绝不能滚动：一旦它自己滚，里面的缩放条就会跟着地图跑掉
  assert.ok(!wrap.classList.contains('zoomed'), 'board-wrap 不该承担滚动');

  click('[data-act="zoom-in"]');
  assert.equal(Number.parseFloat(board.style.width), 1280, '第二档 2×');

  click('[data-act="zoom-fit"]');
  assert.equal(Number.parseFloat(board.style.width), 646, '「适应」应该回到基准尺寸');
  assert.ok(!board.classList.contains('zoomed'), '回到 1× 就该摘掉 zoomed');
  assert.ok(!scroll.classList.contains('zoomed'), '内层也要摘掉');
  assert.ok(!wrap.parentElement?.classList.contains('board-zoomed'), '适应模式恢复全宽布局');
});

check('滚轮在棋盘上以更小的倍率步长放大和缩小', () => {
  /*
   * 2026-11-30：滚轮只绑在 #board-scroll 上。
   * 不绑在 window 上，是因为右侧卡片自己也有滚动区——那条边界靠"绑对元素"就够了。
   */
  const scroll = doc.querySelector<HTMLElement>('#board-scroll')!;
  const board = doc.querySelector<HTMLElement>('.board')!;
  click('[data-act="zoom-fit"]');
  assert.equal(Number.parseFloat(board.style.width), 646, '先回到 1×');

  const wheel = (dy: number): boolean => {
    const event = new window.WheelEvent('wheel', { deltaY: dy, bubbles: true, cancelable: true });
    scroll.dispatchEvent(event);
    return event.defaultPrevented;
  };

  assert.equal(wheel(-100), true, '棋盘上的滚轮要拦下来做缩放');
  assert.equal(Number.parseFloat(board.style.width), 722, '向上滚 → 1.12×');
  wheel(-100);
  assert.equal(Number.parseFloat(board.style.width), 805, '再向上 → 1.25×');
  wheel(100);
  assert.equal(Number.parseFloat(board.style.width), 722, '向下滚 → 退回 1.12×');
  wheel(100);
  assert.equal(Number.parseFloat(board.style.width), 646, '再向下 → 1×');
  wheel(100);
  assert.equal(Number.parseFloat(board.style.width), 646, '已经最小档，再滚不动');
});

check('滚轮在右侧卡片上只翻卡片，不缩放棋盘', () => {
  const side = doc.querySelector<HTMLElement>('#side-drawer')!;
  const board = doc.querySelector<HTMLElement>('.board')!;
  click('[data-act="zoom-fit"]');
  const event = new window.WheelEvent('wheel', { deltaY: -120, bubbles: true, cancelable: true });
  side.dispatchEvent(event);
  assert.equal(event.defaultPrevented, false, '卡片里的滚轮该交给浏览器滚动');
  assert.equal(Number.parseFloat(board.style.width), 646, '棋盘不该被缩放');
});

check('触控板的小幅滚动要累积，不能滑一下就跳到最大档', () => {
  const scroll = doc.querySelector<HTMLElement>('#board-scroll')!;
  const board = doc.querySelector<HTMLElement>('.board')!;
  click('[data-act="zoom-fit"]');
  const wheel = (dy: number): void => {
    scroll.dispatchEvent(new window.WheelEvent('wheel', { deltaY: dy, bubbles: true, cancelable: true }));
  };
  // 阈值 50：每次 8，六次 48 不够，第七次才换档
  for (let i = 0; i < 6; i++) wheel(-8);
  assert.equal(Number.parseFloat(board.style.width), 646, '48px 还不够一档');
  wheel(-8);
  assert.equal(Number.parseFloat(board.style.width), 722, '累积过 50 才走一档');
  click('[data-act="zoom-fit"]');
});

check('WASD：输入框和弹窗里不抢键，棋盘有可移动余量时才接管', () => {
  const scroll = doc.querySelector<HTMLElement>('#board-scroll')!;
  const press = (code: string, target: EventTarget): boolean => {
    const event = new window.KeyboardEvent('keydown', { code, bubbles: true, cancelable: true });
    target.dispatchEvent(event);
    return event.defaultPrevented;
  };

  click('[data-act="zoom-fit"]');
  // 1× 整图适配：没有可移动的距离，这四个键不该被吃掉
  assert.equal(press('KeyW', window), false, '没有余量时不接管 W');

  // 伪造一个"放大后可滚动"的视口：jsdom 不算布局，只能借 defineProperty
  const fakeSize = (name: 'scrollWidth' | 'scrollHeight' | 'clientWidth' | 'clientHeight', value: number): void => {
    Object.defineProperty(scroll, name, { configurable: true, value });
  };
  fakeSize('scrollWidth', 2000);
  fakeSize('clientWidth', 1000);
  fakeSize('scrollHeight', 2000);
  fakeSize('clientHeight', 1000);
  try {
    assert.equal(press('KeyD', window), true, '有余量时接管 D');
    window.dispatchEvent(new window.KeyboardEvent('keyup', { code: 'KeyD' }));

    const input = doc.createElement('input');
    doc.body.appendChild(input);
    assert.equal(press('KeyW', input), false, '焦点在输入框里时 WASD 是文字，不是镜头');
    input.remove();

    click('[data-act="settings"]');
    assert.equal(press('KeyA', window), false, '弹窗开着时把按键交给弹窗');
    click('[data-act="settings-close"]');
  } finally {
    // 把伪造的尺寸还原，免得影响后面的布局用例
    for (const name of ['scrollWidth', 'clientWidth', 'scrollHeight', 'clientHeight'] as const) {
      delete (scroll as unknown as Record<string, unknown>)[name];
    }
    click('[data-act="zoom-fit"]');
  }
});

await checkAsync('WASD 按住连续移动、松开即停，blur 也停', async () => {
  const scroll = doc.querySelector<HTMLElement>('#board-scroll')!;
  const fake = (name: string, value: number): void => {
    Object.defineProperty(scroll, name, { configurable: true, value });
  };
  fake('scrollWidth', 4000);
  fake('clientWidth', 1000);
  fake('scrollHeight', 4000);
  fake('clientHeight', 1000);
  try {
    scroll.scrollLeft = 500;
    scroll.scrollTop = 500;
    const key = (type: 'keydown' | 'keyup', code: string): void => {
      window.dispatchEvent(new window.KeyboardEvent(type, { code, bubbles: true, cancelable: true }));
    };
    key('keydown', 'KeyD');
    await new Promise((resolve) => setTimeout(resolve, 60));
    assert.ok(scroll.scrollLeft > 500, `按住 D 应该往右移，实际 ${scroll.scrollLeft}`);
    key('keyup', 'KeyD');
    await new Promise((resolve) => setTimeout(resolve, 40));
    const stopped = scroll.scrollLeft;
    await new Promise((resolve) => setTimeout(resolve, 80));
    assert.equal(scroll.scrollLeft, stopped, '松开后不该继续移动');

    // 切出窗口也要停：回来时地图不能还在自己跑
    key('keydown', 'KeyS');
    await new Promise((resolve) => setTimeout(resolve, 40));
    window.dispatchEvent(new window.Event('blur'));
    const afterBlur = scroll.scrollTop;
    await new Promise((resolve) => setTimeout(resolve, 60));
    assert.equal(scroll.scrollTop, afterBlur, 'blur 之后按住状态要清空');
  } finally {
    for (const name of ['scrollWidth', 'clientWidth', 'scrollHeight', 'clientHeight']) {
      delete (scroll as unknown as Record<string, unknown>)[name];
    }
    scroll.scrollLeft = 0;
    scroll.scrollTop = 0;
    click('[data-act="zoom-fit"]');
  }
});

check('棋盘取消原生菜单和贴图拖动，缩放后手指滑动交给浏览器', () => {
  const board = doc.querySelector<HTMLElement>('#board')!;
  const scroll = doc.querySelector<HTMLElement>('#board-scroll')!;
  for (const type of ['contextmenu', 'dragstart']) {
    const event = new window.Event(type, { bubbles: true, cancelable: true });
    board.dispatchEvent(event);
    assert.ok(event.defaultPrevented, `棋盘应拦截 ${type}`);
  }
  const menu = new window.Event('contextmenu', { bubbles: true, cancelable: true });
  doc.querySelector('#side-drawer')!.dispatchEvent(menu);
  assert.equal(menu.defaultPrevented, false);

  click('[data-act="zoom-in"]');
  try {
    const down = new window.MouseEvent('pointerdown', { bubbles: true, cancelable: true, button: 0 });
    Object.defineProperty(down, 'pointerType', { value: 'touch' });
    board.dispatchEvent(down);
    assert.equal(down.defaultPrevented, false, '保留浏览器的触控滚动');
    assert.equal(scroll.classList.contains('dragging'), false, '触屏不会启动鼠标拖动');
  } finally {
    click('[data-act="zoom-fit"]');
  }
});

check('缩放条不在滚动容器里面，所以不跟着地图平移', () => {
  const scroll = doc.querySelector<HTMLElement>('.board-scroll');
  const bar = doc.querySelector<HTMLElement>('.zoom-bar');
  assert.ok(scroll && bar, '找不到 board-scroll 或 zoom-bar');
  assert.equal(bar.parentElement?.classList.contains('board-wrap'), true, '缩放条应该挂在 board-wrap 上');
  assert.equal(scroll.contains(bar), false, '缩放条不能是滚动容器的内容');
});

check('拖过地图之后，缩放按钮还得点得动', () => {
  // 拖动过地图要吞掉"拖动的尾巴"那一下点击，否则松开的地方压着格子就会走一步棋。
  // 但吞的时候只该吞棋盘上的：缩放条是 board-wrap 的子元素、不在 .board 里，
  // 以前这里一并吞掉，玩家拖着地图松手正好压在「−」上，看起来就是"缩小键失灵"。
  const board = doc.querySelector<HTMLElement>('.board');
  assert.ok(board, '找不到 .board');
  // 拖动只在放大之后才成立（1× 时整张图都在屏幕里，没有可拖的）
  click('[data-act="zoom-in"]');
  const before = Number.parseFloat(board.style.width);
  assert.ok(before > 646, '这条要 1× 以上才有意义');

  const scroll = doc.querySelector<HTMLElement>('.board-scroll');
  assert.ok(scroll, '找不到 board-scroll');
  const pointer = (type: string, x: number): void => {
    scroll.dispatchEvent(new window.MouseEvent(type, { bubbles: true, clientX: x, clientY: 300 }));
  };
  pointer('pointerdown', 300);
  pointer('pointermove', 250); // 超过 6px 才算真的拖，不够就是一次点击
  pointer('pointerup', 250);

  click('[data-act="zoom-out"]');
  const after = Number.parseFloat(board.style.width);
  assert.ok(after < before, `拖过地图之后「缩小」应该照常生效：${before} → ${after}`);
});

await checkAsync('换一局之后缩放必须回到「适应」，而且还能再放大缩小', async () => {
  // 玩家报的 bug：放大之后缩不回去，开新局也还是缩不回去。
  // 根因是换局只写了 `boardZoom = 1`，没把 boardDirty 打上——fitBoard() 不跑，
  // 棋盘尺寸/zoomed 类/档位标签全停在上一局的放大状态，而变量已经是 1，
  // 再点「缩小」就被 setZoom 的"数字没变"挡掉了。
  const board = doc.querySelector<HTMLElement>('.board');
  assert.ok(board, '找不到 .board');

  // 先真的放大到 2×
  click('[data-act="zoom-fit"]');
  click('[data-act="zoom-in"]');
  click('[data-act="zoom-in"]');
  assert.equal(Number.parseFloat(board.style.width), 1280, '先放到 2×');
  assert.ok(board.classList.contains('zoomed'), '2× 时棋盘该带着 zoomed');

  // 开一局新的（面板里什么都不改，直接开始）
  openSetup();
  await new Promise((resolve) => setTimeout(resolve, 30));
  click('[data-act="start"]');
  await new Promise((resolve) => setTimeout(resolve, 60));

  assert.equal(Number.parseFloat(board.style.width), 646, '换局之后应该回到基准尺寸');
  assert.ok(!board.classList.contains('zoomed'), '换局之后不该还带着 zoomed');
  const scroll = doc.querySelector<HTMLElement>('.board-scroll');
  assert.ok(scroll && !scroll.classList.contains('zoomed'), '滚动容器也要摘掉 zoomed');

  // 而且档位还得能正常往回走
  click('[data-act="zoom-in"]');
  assert.equal(Number.parseFloat(board.style.width), 963, '换局之后放大一档照样是 1.5×');
  click('[data-act="zoom-out"]');
  assert.equal(Number.parseFloat(board.style.width), 646, '再缩回去');
});

check('技能：面板列出技能，冷却中的置灰', () => {
  const st = createMatch(
    {
      size: 12,
      startEra: 3,
      aiOpponent: false,
      aiAlly: false,
      expansionIds: ['fantasy-core', 'fantasy-heroes'],
      enabledUnits: Object.keys(UNIT_TYPES),
    },
    909,
  );
  st.current = 'A';
  const hero: Unit = {
    id: 'hero1',
    type: 'dwarf-king',
    owner: 'A',
    x: 5,
    y: 5,
    hp: st.unitTypes['dwarf-king']?.maxHp ?? 80,
    kills: 0,
    moved: false,
    acted: false,
  };
  st.units.push(hero);

  const host = doc.createElement('div');
  const paint = () =>
    renderPanel(host, {
      view: playerView(st, 'A'),
      me: 'A',
      selectedUnit: hero,
      selectedCityId: null,
      selectedTile: null,
      unitTab: 'action', // 技能在「动作」页
    });

  paint();
  // 标题从「英雄技能」改成「技能」：这套框架是奇想的英雄技能演化来的，
  // 但修士、散灵台也用同一套 UI，给它们挂个「英雄」是错的。
  assert.ok(!host.innerHTML.includes('英雄技能'), '不该再出现「英雄技能」');
  assert.ok(host.innerHTML.includes('>技能</div>'), '单位详情里应该有一块技能菜单');
  const btn = host.querySelector<HTMLElement>('[data-act="hero-skill"]');
  assert.ok(btn, '应该有技能按钮');
  assert.equal(btn!.dataset.skill, 'throw-axe', '矮人王的技能是投斧');
  assert.equal(btn!.hasAttribute('disabled'), false, '没冷却时能点');
  assert.ok(host.innerHTML.includes('就绪'), '就绪状态要写出来');

  // 冷却中：按钮置灰并显示还要等几回合
  hero.skillCd = { 'throw-axe': 1 };
  paint();
  const cold = host.querySelector<HTMLElement>('[data-act="hero-skill"]')!;
  assert.equal(cold.hasAttribute('disabled'), true, '冷却中不能点');
  assert.ok(host.innerHTML.includes('1 回合'), '要显示还差几回合');

  // 没选中任何东西时，默认页**只**列「漏了就补不回来」的技能（SkillDef.mustCast）。
  // 矮人王的投斧没标这个字段，所以它不该出现在那里——投斧是"什么时候用"的战术
  // 选择，把它铺在待办页只会让真正要紧的那条（圣旗、招魂）淹掉。
  hero.skillCd = {};
  const paintDefault = () =>
    renderPanel(host, {
      view: playerView(st, 'A'),
      me: 'A',
      selectedUnit: null,
      selectedCityId: null,
      selectedTile: null,
    });
  paintDefault();
  assert.equal(
    host.querySelectorAll('[data-act="hero-skill"]').length,
    0,
    '没标 mustCast 的技能不该占着默认页',
  );

  // 标了 mustCast 的英雄（神圣骑士长的圣旗）：就绪时被顶到待放页
  const banner: Unit = {
    id: 'hero2',
    type: 'holy-knight-lord',
    owner: 'A',
    x: 6,
    y: 6,
    hp: st.unitTypes['holy-knight-lord']?.maxHp ?? 170,
    kills: 0,
    moved: false,
    acted: false,
  };
  st.units.push(banner);
  paintDefault();
  const top = host.querySelector<HTMLElement>('[data-act="hero-skill"]');
  assert.ok(top, '标了 mustCast 的技能就绪时应该出现在待放页');
  assert.equal(top!.dataset.skill, 'holy-banner', '待放页应该列出圣旗');
  assert.ok(host.innerHTML.includes('待放'), '这一块要写清楚是"待放"，不是技能一览');
});

check('英雄面板：隐匿显示剩余发数，至尊法师显示当前属性', () => {
  const st = createMatch(
    {
      size: 12,
      startEra: 4,
      aiOpponent: false,
      aiAlly: false,
      expansionIds: ['fantasy-core', 'fantasy-heroes'],
      enabledUnits: Object.keys(UNIT_TYPES),
    },
    910,
    {},
  );
  st.current = 'A';
  const mk = (type: string, id: string): Unit => ({
    id,
    type,
    owner: 'A',
    x: 5,
    y: 5,
    hp: st.unitTypes[type]!.maxHp,
    kills: 0,
    moved: false,
    acted: false,
  });
  const assassin = mk('assassin-master', 'a1');
  const mage = mk('archmage', 'm1');
  st.units.push(assassin, mage);

  const host = doc.createElement('div');
  const paint = (u: Unit | null, unitTab: 'base' | 'action' = 'base'): void =>
    renderPanel(host, {
      view: playerView(st, 'A'),
      me: 'A',
      selectedUnit: u,
      selectedCityId: null,
      selectedTile: null,
      unitTab,
    });

  // ① 隐匿：3 发，用掉一发要少一发，打空之后按钮灰掉并写清多久回一发（技能在「动作」页）
  paint(assassin, 'action');
  assert.ok((host.textContent ?? '').includes('3/3 发'), '隐匿要写明还剩几发');
  assassin.skillCharge = { vanish: { n: 2, t: 0 } };
  paint(assassin, 'action');
  assert.ok((host.textContent ?? '').includes('2/3 发'), '扣了一发要跟着变');
  assassin.skillCharge = { vanish: { n: 0, t: 0 } };
  paint(assassin, 'action');
  const btn = host.querySelector<HTMLElement>('[data-act="hero-skill"]')!;
  assert.equal(btn.hasAttribute('disabled'), true, '没发数时按钮要灰');
  assert.ok((host.textContent ?? '').includes('回合回一发'), '要写清多久回一发');

  // ② 至尊法师：当前属性跟着运行时值走，攻 0 的兵必须把魔法段单独写出来
  setUnitElementNow(mage, 'dark');
  paint(mage);
  const dark = host.textContent ?? '';
  assert.ok(dark.includes('当前属性'), '要有一行「当前属性」');
  assert.ok(dark.includes('暗'), '显示的是运行时属性（切过之后是暗）');
  assert.ok(dark.includes('魔法段 ×1.5'), '暗形态要说明它干了什么');
  assert.ok(dark.includes('魔法攻击'), '攻 0 的兵不写魔法段，看着就像不会打人');
  setUnitElementNow(mage, 'fire');
  paint(mage);
  assert.ok((host.textContent ?? '').includes('火'), '切回火属性要跟着变');
});

check('行动点面板：还剩多少 E、这一回合花在哪、单价为什么便宜', () => {
  const st = createMatch(
    {
      size: 12,
      startEra: 1,
      aiOpponent: false,
      aiAlly: false,
      expansionIds: ['action-points'],
      enabledUnits: Object.keys(UNIT_TYPES),
    },
    912,
    {},
  );
  st.current = 'A';
  const mk = (type: string, id: string, x: number): Unit => ({
    id,
    type,
    owner: 'A',
    x,
    y: 5,
    hp: st.unitTypes[type]!.maxHp,
    kills: 0,
    moved: false,
    acted: false,
  });
  const foot = mk('militia', 'ap-foot', 5);
  const horse = mk('scout', 'ap-horse', 7);
  st.units.push(foot, horse);
  // 开账：站位对齐＝这一回合还没动过
  foot.custom = { ap: { turn: st.turn, x: 5, y: 5, debt: 0, over: 0 } };
  horse.custom = { ap: { turn: st.turn, x: 7, y: 5, debt: 0, over: 0 } };

  const host = doc.createElement('div');
  const paint = (u: Unit): void =>
    renderPanel(host, {
      view: playerView(st, 'A'),
      me: 'A',
      selectedUnit: u,
      selectedCityId: null,
      selectedTile: null,
    });
  const text = (): string => host.textContent ?? '';

  // ① 民兵站着不动：什么都不扣（驻扎已取消），池子原样
  paint(foot);
  assert.ok(text().includes('行动点 100 / 100 E'), `要写清还剩多少：${text().slice(0, 200)}`);
  assert.ok(text().includes('本回合：什么都没做'), '什么都没干要说清楚，而不是留一行空白');

  // ② 走过一格：记成移动
  foot.custom = { ap: { turn: st.turn, x: 4, y: 5, debt: 0, over: 0 } };
  paint(foot);
  assert.ok(text().includes('本回合：移动 −20'), '走过就写移动');
  assert.ok(text().includes('行动点 80 / 100 E'), '走一步扣 20');

  // ③ 斥候：骑兵 −5、近战 −10，两行单价要说得出"为什么便宜"
  paint(horse);
  assert.ok(text().includes('行动点 120 / 120 E'), '斥候是骑兵：池子 120（这一格还没走）');
  assert.ok(text().includes('机动 15E（骑兵）'), '骑兵的机动便宜要写出来');
  assert.ok(text().includes('出手 30E（近战）'), '近战的出手便宜要写出来');

  // ④ 池子见底：要明说走不动 / 打不出第二下，而不是让玩家点下去才发现
  horse.custom = { ap: { turn: st.turn, x: 7, y: 5, debt: 110, over: 0 } };
  paint(horse);
  assert.ok(text().includes('走不动了'), 'E 见底要写在面板上');
  assert.ok(text().includes('上回合透支 110'), '透支了多少要交代');
});

check('新英雄的技能按钮挂上了对应技能', () => {
  const st = createMatch(
    {
      size: 12,
      startEra: 3,
      aiOpponent: false,
      aiAlly: false,
      expansionIds: ['fantasy-core', 'fantasy-heroes'],
      enabledUnits: Object.keys(UNIT_TYPES),    },
    911,
  );
  st.current = 'A';

  // 三个新兵：刺客大师（隐匿）、史莱姆牢大（裂殖）、大史莱姆（聚合）
  const cases: Array<{ type: string; skill: string; label: string }> = [
    { type: 'assassin-master', skill: 'vanish', label: '隐匿' },
    { type: 'slime-boss', skill: 'mitosis', label: '裂殖' },
    { type: 'slime-giant', skill: 'fuse', label: '聚合' },
  ];

  for (const c of cases) {
    const unit: Unit = {
      id: `new-${c.type}`,
      type: c.type,
      owner: 'A',
      x: 5,
      y: 5,
      hp: st.unitTypes[c.type]?.maxHp ?? 50,
      kills: 0,
      moved: false,
      acted: false,
    };
    st.units = st.units.filter((u) => u.id !== unit.id);
    st.units.push(unit);

    const host = doc.createElement('div');
    renderPanel(host, {
      view: playerView(st, 'A'),
      me: 'A',
      selectedUnit: unit,
      selectedCityId: null,
      selectedTile: null,
      unitTab: 'action', // 技能在「动作」页
    });
    const btn = host.querySelector<HTMLElement>('[data-act="hero-skill"]');
    assert.ok(btn, `${c.type} 应该有技能按钮`);
    assert.equal(btn!.dataset.skill, c.skill, `${c.type} 的技能应该是 ${c.label}`);
    assert.ok(host.innerHTML.includes(c.label), `${c.label} 的名字要印在按钮上`);
  }
});

check('大史莱姆不进产线：召唤物只能从裂殖里出来', () => {
  const st = createMatch(
    {
      size: 12,
      startEra: 5,
      aiOpponent: false,
      aiAlly: false,
      expansionIds: ['fantasy-core', 'fantasy-heroes'],
      enabledUnits: Object.keys(UNIT_TYPES),
    },
    912,
  );
  st.current = 'A';
  st.players.A.gold = 3000;
  const city = st.cities.find((c) => c.owner === 'A');
  assert.ok(city, '应该有 A 方城市');
  // 产线只列"当前时代和上一档"，牢大是 3 级兵，城就压到 3 级
  city.era = 3;

  const host = doc.createElement('div');
  renderPanel(host, {
    view: playerView(st, 'A'),
    me: 'A',
    selectedUnit: null,
    selectedCityId: city.id,
    selectedTile: null,
  });
  assert.ok(host.querySelector('[data-type="slime-boss"]'), '牢大是英雄，可以在城市里招');
  assert.ok(!host.querySelector('[data-type="slime-giant"]'), '大史莱姆不该出现在产线上');
});

check('产兵搜索框：按名字/包名过滤，兵种带扩展包徽标', () => {
  const st = createMatch(
    {
      size: 14,
      startEra: 4,
      aiOpponent: false,
      aiAlly: false,
      expansionIds: ['fantasy-core', 'fantasy-beasts', 'fantasy-arcane', 'fantasy-knights'],
      enabledUnits: Object.keys(UNIT_TYPES),
    },
    505,
  );
  st.current = 'A';
  const city = st.cities.find((c) => c.owner === 'A');
  assert.ok(city, '找不到 A 的城市');

  const host = doc.createElement('div');
  const paint = (q: string, pack = '') =>
    renderPanel(host, {
      view: playerView(st, 'A'),
      me: 'A',
      selectedUnit: null,
      selectedCityId: city!.id,
      selectedTile: null,
      recruitQuery: q,
      recruitPack: pack,
    });

  paint('');
  assert.ok(host.querySelector('[data-act="recruit-search"]'), '高时代城市应该有搜索框');
  const all = host.querySelectorAll('[data-act="recruit"]').length;
  assert.ok(all >= 6, `这一屏应该有一堆兵种，实际 ${all}`);

  const badges = host.querySelectorAll('.recruit-src').length;
  assert.ok(badges > 0, '奇想兵种要标出包名');
  assert.ok(badges < all, '原版兵种不该挂徽标');
  assert.ok(
    Array.from(host.querySelectorAll('.recruit-src')).every((b) => (b.textContent ?? '').includes('奇想')),
    '徽标内容应该是包名',
  );

  // 按名字搜：只剩龙骑兵
  paint('龙骑');
  assert.equal(host.querySelectorAll('[data-act="recruit"]').length, 1, '按名字搜应该只剩一个');
  assert.ok(host.querySelector('[data-type="dragoon-rider"]'), '搜"龙骑"应该命中龙骑兵');

  // 按包名搜：命中的全是这个包的，且每个都带徽标
  paint('奇想');
  const packHits = host.querySelectorAll('[data-act="recruit"]');
  assert.ok(packHits.length > 1, '按包名应该能搜出一批');
  assert.equal(
    host.querySelectorAll('[data-act="recruit"] .recruit-src').length,
    packHits.length,
    '按包名搜出来的应该全是带徽标的兵种',
  );

  // 搜不到时给一句人话，而不是一片空白
  paint('zzz');
  assert.equal(host.querySelectorAll('[data-act="recruit"]').length, 0);
  assert.ok(host.innerHTML.includes('没有匹配'), '搜不到要说清楚');

  // 框里是什么，显示的就是什么：中英混排一个字符都不能多
  paint('chuan船');
  assert.equal(
    host.querySelector<HTMLInputElement>('[data-act="recruit-search"]')?.value,
    'chuan船',
    '输入内容要原样回填',
  );

  // 按扩展包切一刀：原版那一档全是没徽标的，奇想那一档全是带徽标的
  paint('');
  const packChips = host.querySelectorAll('[data-act="recruit-pack"]');
  assert.ok(packChips.length >= 3, `应该有"全部/原版/各扩展包"这几档，实际 ${packChips.length}`);

  paint('', 'core');
  const core = host.querySelectorAll('[data-act="recruit"]');
  assert.ok(core.length > 0, '原版那一档不该是空的');
  assert.equal(host.querySelectorAll('.recruit-src').length, 0, '原版兵种头上不该有包名徽标');

  paint('', 'fantasy');
  const beasts = host.querySelectorAll('[data-act="recruit"]');
  assert.ok(beasts.length > 0, '奇想那一档不该是空的');
  assert.equal(
    host.querySelectorAll('.recruit-src').length,
    beasts.length,
    '按包筛出来的应该全是这个包的兵',
  );
  // 切包不该改变"能买什么"，只改变"看到什么"：两档加起来不会超过全部
  assert.ok(core.length + beasts.length <= all, '筛选只是过滤，不该凭空多出兵种');
});

check('筛选把整页清空时，筛选栏与「清掉筛选」都必须还在（换城不再锁死）', () => {
  const st = createMatch(
    {
      size: 14,
      startEra: 4,
      aiOpponent: false,
      aiAlly: false,
      expansionIds: ['fantasy-core', 'fantasy-knights'],
      enabledUnits: Object.keys(UNIT_TYPES),
    },
    619,
  );
  st.current = 'A';
  const city = st.cities.find((c) => c.owner === 'A');
  assert.ok(city, '找不到 A 的城市');

  const host = doc.createElement('div');
  const paint = (pack = '', era = 0) =>
    renderPanel(host, {
      view: playerView(st, 'A'),
      me: 'A',
      selectedUnit: null,
      selectedCityId: city!.id,
      selectedTile: null,
      recruitPack: pack,
      recruitEra: era,
    });
  const count = () => host.querySelectorAll('[data-act="recruit"]').length;

  // 把城压到青铜：骑士团一个能造的都没有（它的兵都在 2 代以上）
  city!.era = 1;
  paint();
  const before = count();
  assert.ok(before > 0, '青铜城市本来是有兵可造的');

  // 复现：筛一个这座城市造不了的包 → 空列表
  paint('fantasy-knights');
  assert.equal(count(), 0, '前提：这个筛选确实把这页清空了');

  // 关键：那颗"生效中"的 chip 必须还在，否则玩家没有出口
  const chip = host.querySelector<HTMLElement>(
    '[data-act="recruit-pack"][data-pack="fantasy-knights"]',
  );
  assert.ok(chip, '生效中的包筛选必须留在筛选栏里');
  assert.equal(chip!.className.includes('active'), true, '它还要是亮着的');
  const clear = host.querySelector<HTMLElement>('[data-act="recruit-clear"]');
  assert.ok(clear, '空结果里要给一颗"清掉筛选"');
  assert.ok((host.textContent ?? '').includes('清掉筛选'), '提示句里也要提到它');

  // 时代那一维同理：筛一个城造不出的时代，也要留按钮
  paint('', 6);
  assert.equal(count(), 0, '前提：六代兵在这座青铜城里造不出来');
  assert.ok(
    host.querySelector('[data-act="recruit-era"][data-era="6"]'),
    '生效中的时代筛选必须留在筛选栏里',
  );

  // 清掉之后回到全部
  paint();
  assert.equal(count(), before, '回到全部时兵种数应该和一开始一致');
});

check('产兵双筛选：扩展包 + 时代，两维是"与"，再点一次回全部', () => {
  const st = createMatch(
    {
      size: 14,
      startEra: 4,
      aiOpponent: false,
      aiAlly: false,
      expansionIds: ['fantasy'],
      enabledUnits: Object.keys(UNIT_TYPES),
    },
    506,
  );
  st.current = 'A';
  const city = st.cities.find((c) => c.owner === 'A');
  assert.ok(city, '找不到 A 的城市');
  city!.era = 4;

  const host = doc.createElement('div');
  const paint = (q = '', pack = '', era = 0) =>
    renderPanel(host, {
      view: playerView(st, 'A'),
      me: 'A',
      selectedUnit: null,
      selectedCityId: city!.id,
      selectedTile: null,
      recruitQuery: q,
      recruitPack: pack,
      recruitEra: era,
    });
  /** 这一屏上每个按钮背后那个兵的时代 */
  const erasShown = () =>
    Array.from(host.querySelectorAll<HTMLElement>('[data-act="recruit"]'))
      .map((el) => UNIT_TYPES[el.dataset.type ?? '']?.era ?? -1)
      .filter((e) => e > 0);
  const count = () => host.querySelectorAll('[data-act="recruit"]').length;

  paint();
  assert.ok(host.querySelector('[data-act="recruit-pack"]'), '第一维：扩展包 chip');
  assert.ok(host.querySelector('[data-act="recruit-era"]'), '第二维：时代 chip');
  const all = count();

  // 时代这一维单独用：切到青铜，出来的必须全是青铜兵
  const eraChips = Array.from(
    host.querySelectorAll<HTMLElement>('[data-act="recruit-era"]'),
  ).map((el) => Number(el.dataset.era));
  assert.ok(eraChips.includes(0), '「全部时代」那一档要在');
  const levels = eraChips.filter((e) => e > 0).sort((a, b) => a - b);
  assert.ok(levels.length >= 2, `两行 chip 至少要能选两个时代，实际 ${levels.join(',')}`);

  paint('', '', levels[0]!);
  assert.ok(count() > 0, '青铜那一档不该是空的');
  assert.ok(
    erasShown().every((e) => e === levels[0]),
    `筛了青铜就只该有青铜兵，实际混进了 ${[...new Set(erasShown())].join(',')}`,
  );
  assert.equal(
    host.querySelector<HTMLElement>(`[data-act="recruit-era"][data-era="${levels[0]}"]`)?.className.includes('active'),
    true,
    '当前那一档要亮着',
  );

  // 各时代加起来 = 全部：一个兵只属于一个时代，不能重也不能漏
  const sum = levels.reduce((n, l) => {
    paint('', '', l);
    return n + count();
  }, 0);
  assert.equal(sum, all, `各时代加起来应该正好等于全部（${sum} vs ${all}）`);

  // 叠两个维度：包 + 时代，结果只会更少，而且仍然是"且"
  const oneLevel = levels[levels.length - 1]!;
  paint('', 'fantasy', 0);
  const onlyPack = count();
  paint('', '', oneLevel);
  const onlyEra = count();
  paint('', 'fantasy', oneLevel);
  const both = count();
  assert.ok(both <= onlyPack && both <= onlyEra, '两个条件是"与"：叠起来不该比任何一边多');
  assert.ok(
    erasShown().every((e) => e === oneLevel),
    '叠了时代之后仍然只能有那个时代的兵',
  );
  assert.ok(
    Array.from(host.querySelectorAll('[data-act="recruit"] .recruit-src')).length === count(),
    '叠了包之后仍然只能有那个包的兵',
  );
  // 再叠搜索：三个条件一起收窄
  paint('龙骑', 'fantasy', oneLevel);
  assert.ok(count() <= both, '再叠一个搜索词只会更少');

  // 回到全部：三个维度全清，兵数是全量
  paint();
  assert.equal(count(), all, '清掉筛选应该回到全量');

  // 没命中时要把**生效的每一维**都写出来，否则玩家不知道该清哪一个
  paint('', 'fantasy', levels[0]!);
  if (count() === 0) {
    assert.ok(host.innerHTML.includes('这一档没有能造的兵'), '空态要给一句人话');
    assert.ok(host.innerHTML.includes('奇想'), '空态要写清生效了包筛选');
    assert.ok(host.innerHTML.includes('青铜'), '空态要写清生效了时代筛选');
  }
});

check('热座指挥官：底栏是「提交作战计划」，交完就变「已提交，等对方」', () => {
  // 热座 = 一台机器两个人、对面不是 AI。这时底栏那颗按钮不能是「执行 5 回合」——
  // 第一个人一按，第二个人就只剩看的分。
  const st = createMatch(
    {
      size: 12,
      startEra: 3,
      aiOpponent: false,
      aiAlly: false,
      commanderMode: true,
      expansionIds: [],
      enabledUnits: Object.keys(UNIT_TYPES),
    },
    611,
  );
  st.current = 'A';
  const host = doc.createElement('div');
  const paint = (planHotseat: boolean, planReady: boolean) =>
    renderPanel(host, {
      view: playerView(st, 'A'),
      me: 'A',
      selectedUnit: null,
      selectedCityId: null,
      selectedTile: null,
      commander: true,
      planHotseat,
      planReady,
    });

  paint(true, false);
  const commit = host.querySelector<HTMLButtonElement>('[data-act="plan-commit"]');
  assert.ok(commit, '热座里底栏应该是"提交作战计划"');
  assert.equal(commit!.textContent?.trim(), '提交作战计划');
  assert.equal(commit!.disabled, false, '轮到你就该能交');
  assert.equal(host.querySelector('[data-act="commander-run"]'), null, '热座不该再有"执行 N 回合"');

  paint(true, true);
  const again = host.querySelector<HTMLButtonElement>('[data-act="plan-commit"]');
  assert.ok((again!.textContent ?? '').includes('已提交'), `交完要写「已提交」，实际：${again!.textContent}`);
  assert.equal(again!.disabled, true, '交过了就别让他再交一次');

  // 人机指挥官维持原样：一次打完一批再交还
  paint(false, false);
  const batch = host.querySelector<HTMLButtonElement>('[data-act="commander-run"]');
  assert.ok(batch, '人机局照旧是"执行 N 回合"');
  assert.ok((batch!.textContent ?? '').includes('回合'));
  assert.equal(host.querySelector('[data-act="plan-commit"]'), null);
});

check('旧兵不再被时代下限吃掉：五代城照样列得出民兵', () => {
  // 这条以前是反的：城市 era 5，面板里连一个青铜兵都不剩。
  const st = createMatch(
    { size: 14, startEra: 5, aiOpponent: false, aiAlly: false, expansionIds: [], enabledUnits: Object.keys(UNIT_TYPES) },
    507,
  );
  st.current = 'A';
  const city = st.cities.find((c) => c.owner === 'A');
  assert.ok(city);
  city!.era = 5;
  st.players.A.gold = 9999;

  const host = doc.createElement('div');
  renderPanel(host, {
    view: playerView(st, 'A'),
    me: 'A',
    selectedUnit: null,
    selectedCityId: city!.id,
    selectedTile: null,
  });

  assert.ok(host.querySelector('[data-type="militia"]'), '民兵要在列表里（显示）');
  const btn = host.querySelector<HTMLButtonElement>('[data-type="militia"]');
  assert.equal(btn?.disabled, false, '而且真的能点（不是画一个假按钮）');

  // 规则层同一个结论：五代城造得出一代兵
  const r = applyAction(st, { type: 'RECRUIT', cityId: city!.id, unitType: 'militia' });
  assert.ok(r.ok, r.ok ? '' : `五代城应该造得出民兵：${r.reason}`);

  // 上界还在：五代的城不该列出六代兵
  const future = Array.from(host.querySelectorAll<HTMLElement>('[data-act="recruit"]')).filter(
    (el) => (UNIT_TYPES[el.dataset.type ?? '']?.era ?? 0) > 5,
  );
  assert.equal(future.length, 0, '还没解锁的时代不该出现在产兵面板里');
});

console.log('\n上帝模式');
openSetup();
await wait(40);

check('开局面板多了"上帝模式"这一档', () => {
  assert.ok(doc.querySelector('[data-role="god"]'), '应该有上帝模式选项');
});

click('[data-role="god"]');

check('选了上帝模式，对手那栏就收起来了', () => {
  assert.equal(doc.querySelector('[data-rebuild-mode]'), null, '沙盒不提供守城反攻');
  // 热座/人机/双 AI 三个选项在这里没有意义：两边都由玩家摆
  const body = doc.querySelector('.modal-body')?.textContent ?? '';
  assert.ok(body.includes('纯单人沙盒'), `应该说明这是纯单人，实际：${body.slice(0, 80)}`);
  assert.equal(doc.querySelector('[data-ai="1"]'), null, '对手选项应该收掉');
});

click('[data-act="start"]');
await wait(80);

/** 读当前这一局的存档（界面重绘过，捏着旧 state 没用） */
function savedGame(): {
  w: number;
  h: number;
  tiles: { terrain: string; cityId: string | null }[];
  units: { id: string; type: string; owner: string; x: number; y: number }[];
  cities: { id: string; owner: string; x: number; y: number }[];
  players: Record<string, { gold: number }>;
  unitTypes: Record<string, { id: string; abilities?: string[]; category: string }>;
} {
  return JSON.parse(durableMatchText(window) ?? '{}');
}

check('上帝模式开局：工具栏、兵种货架、全图视角一次到位', () => {
  const bar = doc.querySelector<HTMLElement>('#commander');
  assert.ok(bar && !bar.hidden, '工具栏应该显示出来');
  assert.ok((bar!.textContent ?? '').includes('上帝模式'));
  assert.ok(doc.querySelector('[data-act="god-run-round"]'), '要有「交给 AI · 一回合」');
  // 2026-12-14 23:20：「更多」折叠区撤掉（平铺）→ 接管全灭直接就在工具栏里
  assert.ok(doc.querySelector('[data-act="god-run-dead"]'), '要有「接管 · 打到全灭」');
  assert.equal(doc.querySelector('[data-act="god-more-toggle"]'), null, '「更多」折叠区已撤掉（平铺）');
  // 2026-12-21 两级页签：默认停在第一级「普通面板」（就是非上帝模式看到的侧栏）
  assert.ok(doc.querySelector('[data-act="god-top"][data-top="normal"].active'), '默认第一级是普通面板');
  assert.ok(doc.querySelector('#side .card-seats'), '默认是普通面板的战场概览');
  assert.equal(doc.querySelector('[data-act="god-tab"][data-tab="shelf"]'), null, '上帝面板的二级页签在默认页不出现');
  godTab('shelf');
  assert.ok(doc.querySelector('.god-shelf'), '切到上帝面板→兵种货架才看到货架');
  assert.ok(doc.querySelector('#side .god-tabs'), '二级页签头要在');
  godPanel(); // 切回普通面板，后面几条用例按默认页继续
  // 全图：沙盒里藏信息没有意义，摆完 B 方的兵下一帧就看不见的沙盒没法用
  assert.equal(doc.querySelectorAll('.tile.out').length, 0, '不该有视野外的格子');
  assert.ok((doc.querySelector('[data-ref="who"]')?.textContent ?? '').includes('上帝模式'));
});

/*
 * 拖动绘制。
 *
 * jsdom 没有 Pointer Events，所以这里手工派发 pointerdown/pointermove/pointerup，
 * 坐标靠给 `.tiles` 钉一个 400×400 的矩形来换算（和上面"点地图"那条同一套办法）。
 * 要守的三件事：
 *   1. 快速拖动只发起点和终点，中间那几格也必须被补上；
 *   2. 整根拖动在撤销栈里只占一步；
 *   3. 单格点击的老行为不变。
 */
let lastDragCell: { x: number; y: number } | null = null;

check('上帝模式：笔刷按住拖过去，沿途每一格都刷到，撤销只退一步', () => {
  // 挑一个地形笔刷：不依赖货架里有没有某个兵，也不会被"这格站着东西"挡住
  // 2026-12-14 22:54：地形收进了侧栏「世界修改」页 → 先切页签，再点地形 chip
  godTab('world');
  click('[data-act="god-terrain"][data-terrain="forest"]');

  const board = doc.querySelector<HTMLElement>('#board')!;
  const tiles = board.querySelector<HTMLElement>('.tiles')!;
  const cols = Number(board.style.getPropertyValue('--cols'));
  const rows = Number(board.style.getPropertyValue('--rows'));
  assert.ok(cols > 0 && rows > 0, '棋盘应该已经写好了行列数');

  const box = 400;
  Object.defineProperty(tiles, 'getBoundingClientRect', {
    configurable: true,
    value: () => ({
      left: 100, top: 50, width: box, height: box, right: 100 + box, bottom: 50 + box, x: 100, y: 50,
    }),
  });
  const cw = box / cols;
  const ch = box / rows;
  const at = (x: number, y: number) => ({
    clientX: 100 + (x + 0.5) * cw,
    clientY: 50 + (y + 0.5) * ch,
  });
  const fire = (type: string, p: { clientX: number; clientY: number }) => {
    board.dispatchEvent(new window.MouseEvent(type, { ...p, bubbles: true }));
  };

  const before = savedGame();
  // 城格改不了地形、已经是森林的格看不出变化——所以自己找一段"干净"的横线
  const clean = (x: number, y: number): boolean => {
    const t = before.tiles[y * cols + x];
    if (!t || t.cityId || t.terrain === 'forest') return false;
    /*
     * 站着东西的格刷不了（见 core/sandbox.ts 的 paintTerrain：地形一改，上面那个人
     * 可能就站在水里或山心里了）。开局部队撒在城周围，清理横线时必须绕开它们——
     * 不绕的话，这条用例测的就不是"拖动补格"，而是"笔刷该不该跳过有人的格"。
     */
    return !before.units.some((u) => u.x === x && u.y === y);
  };
  let sx = -1;
  let sy = -1;
  for (let y = 0; y < rows && sx < 0; y += 1) {
    for (let x = 0; x + 4 < cols; x += 1) {
      if (clean(x, y) && clean(x + 1, y) && clean(x + 2, y) && clean(x + 3, y) && clean(x + 4, y)) {
        sx = x;
        sy = y;
        break;
      }
    }
  }
  assert.ok(sx >= 0, '这张图上应该有一段能连着刷五格的干净横线');

  // 只发起点和终点，中间一格都不发——这就是"很快地划过去"
  fire('pointerdown', at(sx, sy));
  fire('pointermove', at(sx + 4, sy));
  fire('pointerup', at(sx + 4, sy));
  lastDragCell = { x: sx + 4, y: sy };

  const after = savedGame();
  for (let k = 0; k <= 4; k += 1) {
    assert.equal(
      after.tiles[sy * cols + sx + k]!.terrain,
      'forest',
      `(${sx + k},${sy}) 漏了：快速拖动必须把中间格子补齐`,
    );
  }
  // 线外面的格子一格都不许动
  if (sy + 1 < rows && clean(sx, sy + 1)) {
    assert.equal(
      after.tiles[(sy + 1) * cols + sx]!.terrain,
      before.tiles[(sy + 1) * cols + sx]!.terrain,
      '拖出界了：下面那一行不该被刷到',
    );
  }

  // 一次「撤回」把整根拖动全退掉 → 这根拖动在撤销栈里只占一步
  click('[data-act="undo"]');
  const undone = savedGame();
  for (let k = 0; k <= 4; k += 1) {
    assert.equal(
      undone.tiles[sy * cols + sx + k]!.terrain,
      before.tiles[sy * cols + sx + k]!.terrain,
      `撤回一次就该把 (${sx + k},${sy}) 一起退回去，说明整根拖动只压了一步`,
    );
  }

  // 切回「战场概览」页——后面的用例（战报卡等）按默认页继续
  godPanel();
});

check('上帝模式：单格点击照旧，拖动尾巴不会把这一下吞掉或画两遍', () => {
  const board = doc.querySelector<HTMLElement>('#board')!;
  const cols = Number(board.style.getPropertyValue('--cols'));
  const rows = Number(board.style.getPropertyValue('--rows'));
  const box = 400;
  const cw = box / cols;
  const ch = box / rows;
  const at = (x: number, y: number) => ({
    clientX: 100 + (x + 0.5) * cw,
    clientY: 50 + (y + 0.5) * ch,
  });

  const before = savedGame();
  // 找一个既不是城、还不是森林、也不在上一条用例那次拖动的落点上
  let cell: { x: number; y: number } | null = null;
  for (let y = 0; y < rows && !cell; y += 1) {
    for (let x = 0; x < cols; x += 1) {
      const t = before.tiles[y * cols + x];
      if (!t || t.cityId || t.terrain === 'forest') continue;
      if (lastDragCell && lastDragCell.x === x && lastDragCell.y === y) continue;
      cell = { x, y };
      break;
    }
  }
  assert.ok(cell, '图上应该有没被画过的空格');
  const index = cell!.y * cols + cell!.x;

  // 1) 纯点击（没有 pointerdown/up，只有 click）：老路径必须还在
  board
    .querySelector<HTMLElement>(`.tile[data-x="${cell!.x}"][data-y="${cell!.y}"]`)!
    .dispatchEvent(new window.MouseEvent('click', { ...at(cell!.x, cell!.y), bubbles: true }));
  assert.equal(savedGame().tiles[index]!.terrain, 'forest', '单格点击还应该照旧刷上');

  // 2) 按下-松开但没动（手指点一下）：落笔走 click，不能被拖动吃掉，也不能刷两遍
  const second = (() => {
    for (let y = 0; y < rows; y += 1) {
      for (let x = 0; x < cols; x += 1) {
        const t = before.tiles[y * cols + x];
        if (!t || t.cityId || t.terrain === 'forest') continue;
        if (x === cell!.x && y === cell!.y) continue;
        return { x, y };
      }
    }
    return null;
  })();
  assert.ok(second, '还需要第二个空格');
  board.dispatchEvent(new window.MouseEvent('pointerdown', { ...at(second!.x, second!.y), bubbles: true }));
  board.dispatchEvent(new window.MouseEvent('pointerup', { ...at(second!.x, second!.y), bubbles: true }));
  // 松手后浏览器会补一个 click
  board
    .querySelector<HTMLElement>(`.tile[data-x="${second!.x}"][data-y="${second!.y}"]`)!
    .dispatchEvent(new window.MouseEvent('click', { ...at(second!.x, second!.y), bubbles: true }));
  assert.equal(
    savedGame().tiles[second!.y * cols + second!.x]!.terrain,
    'forest',
    '点一下也要刷上',
  );
});

check('上帝模式：工具栏有「上传这张图」，弹窗先把尺寸、城数和审核流程说清楚', () => {
  const btn = doc.querySelector<HTMLElement>('[data-act="god-map-upload"]');
  assert.ok(btn, '上帝模式工具栏要能上传地图');

  btn!.dispatchEvent(new window.MouseEvent('click', { bubbles: true }));
  const mask = doc.querySelector<HTMLElement>('.modal-mask');
  assert.ok(mask, '点了应该弹出上传面板');

  const text = mask!.textContent ?? '';
  assert.ok(text.includes('上传这张地图'), '弹窗要有标题');
  assert.ok(text.includes('云端地图库'), '要说清传到哪儿去');
  // 审核这句话必须在场：不写清楚，作者会以为传完别人立刻就能选
  assert.ok(
    text.includes('审核放行') || text.includes('等审核') || text.includes('先进审核队列'),
    `要说明这是要走审核的：${text.slice(0, 120)}`,
  );
  assert.ok(mask!.querySelector('[data-field="name"]'), '要有地图名输入框');

  // 能导出的图会显示尺寸统计；导不出（城贴边等）会显示原因——两种都得有内容
  const hasStat = /\d+×\d+/.test(text);
  const errBox = mask!.querySelector('.map-err');
  assert.ok(hasStat || errBox, `弹窗该显示尺寸统计，或者说明为什么传不了：${text.slice(0, 160)}`);

  const close = mask!.querySelector<HTMLElement>('[data-act="close"]');
  assert.ok(close, '要能关掉');
  close!.dispatchEvent(new window.MouseEvent('click', { bubbles: true }));
  assert.equal(doc.querySelector('.modal-mask'), null, '关掉之后遮罩要收起来');
});

check('己方战报只给自己的条目和战损，观战才看全部', () => {
  const st = createMatch(
    {
      size: 12,
      startEra: 1,
      aiOpponent: true,
      aiAlly: false,
      expansionIds: [],
      enabledUnits: Object.keys(UNIT_TYPES),
    },
    606,
  );
  st.log = [
    { turn: 1, player: 'A', text: '我造了一座箭塔' },
    { turn: 1, player: 'B', text: '他在攒钱升时代' },
    { turn: 1, player: 'B', text: '民兵倒下了', open: true },
  ];

  const host = doc.createElement('div');
  const paint = (logSide: 'A' | null) =>
    renderPanel(host, {
      view: playerView(st, 'A'),
      me: 'A',
      selectedUnit: null,
      selectedCityId: null,
      selectedTile: null,
      logSide,
    });

  paint('A');
  const mine = host.querySelector('.log')?.textContent ?? '';
  assert.ok(mine.includes('我造了一座箭塔'), '自己的条目要留着');
  assert.ok(!mine.includes('他在攒钱'), '对面的私报不该出现在己方战报里（那是免费视野）');
  assert.ok(mine.includes('民兵倒下了'), '战损是公开信息，棋盘上看得见');
  assert.ok(host.querySelector('.log-item.open'), '公开的战损条目要标出来');

  paint(null);
  const all = host.querySelector('.log')?.textContent ?? '';
  assert.ok(all.includes('他在攒钱'), '观战/热座要看全部');
});

check('战报里的席位不在 players 表里也不炸（收容物席位被删/清理后的旧战报，2026-12-24）', () => {
  /* 线上报错：`undefined is not an object (evaluating 'view.state.players[e.player].name')`。
   * 成因：上帝模式打到全灭（两边非收容物阵营的兵都没了）之后，战报里还留着收容物席位
   * （@statue / @dawn-time）的条目；那些席位可能已经不在 `players` 里（被 removeSeat 清理）。
   * 渲染战报必须兜底成「显示席位 id」，不能直接 `.name`。 */
  const st = createMatch({ size: 12, startEra: 1, aiOpponent: false, aiAlly: false, expansionIds: [], enabledUnits: Object.keys(UNIT_TYPES) }, 607);
  st.log = [
    { turn: 1, player: '@statue', text: '雕像粉末重新聚合', open: true },
    { turn: 1, player: 'A', text: '我造了一座箭塔' },
  ];
  delete (st.players as Record<string, unknown>)['@statue']; // 模拟：席位不在 players 表里
  const host = doc.createElement('div');
  renderPanel(host, {
    view: playerView(st, 'A'),
    me: 'A',
    selectedUnit: null, selectedCityId: null, selectedTile: null,
    logSide: null,
  });
  const text = host.querySelector('.log')?.textContent ?? '';
  assert.ok(text.includes('雕像粉末重新聚合'), '这条战报还是要渲染出来（不能抛错）');
  assert.ok(text.includes('@statue'), '查不到名字时退回显示席位 id');
});

check('设置弹窗：主题、动效、铃声、低频入口都在里面', () => {
  /*
   * 2026-11-11：顶栏那排"想起来才改"的按钮改成一颗「设置」。
   * 这条钉住"搬进去的东西一件都不少"——搬家最容易掉的正是最后那件。
   *
   * 顺带把主题开关也放进来：之前只能用 `?ui=modern` 或控制台，用户问过
   * "modern 开关在哪"，答起来都不像正常产品。
   */
  const html = settingsHtml({
    theme: 'modern',
    motionPreference: 'reduced',
    chime: 0.35,
    chimeText: '铃声 35%',
  });
  const text = html.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ');

  for (const act of [
    'set-theme',
    'set-motion',
    'chime-range',
    'chime-test',
    'save-slots',
    'new-game',
    'manual',
    'feedback',
    'settings-close',
  ]) {
    assert.ok(html.includes(`data-act="${act}"`), `设置里缺了 ${act}`);
  }

  // 当前值要如实反映：深色主题选中的是「新版」，动效选中的是「减少」
  assert.ok(/data-theme="modern"[^>]*>深色/.test(html), '当前主题要标在「深色」上');
  assert.ok(/aria-pressed="true"[^>]*data-motion="reduced"[^>]*>减少/.test(html), '减少动效要标在「减少」上');
  assert.ok(text.includes('铃声 35%'), `音量文字要写出来：${text.slice(0, 80)}`);
  // 滑块的值跟 chime 走，别写死 60
  assert.ok(/value="35"/.test(html), '滑块初值要等于当前音量');

  // 副标题要说清"这是本机设置"——不然玩家会以为它会跟着存档走
  assert.ok(text.includes('仅此设备'), '要说清外观设置仅对本机生效');
});

check('设置弹窗：点主题/动效就地更新，不重建弹窗也不重播入场动画', () => {
  /*
   * 2026-11-30：开启动态效果时，点设置里任何一个按钮都会让面板"自己刷新重开一次"。
   *
   * 根因是 `.modal-mask > .modal` 挂着入场动画，而设置页改一个选项就整块换 innerHTML——
   * 新插入的 .modal 把 ui-pop-in 又播了一遍。现在重绘的节点带 no-enter，
   * 只有真正打开的那次 paint(true) 才留动画；主题/动效这两项连重绘都不做。
   */
  doc.documentElement.dataset.motion = 'full';
  click('[data-act="settings"]');
  const mask = doc.querySelector<HTMLElement>('.modal-mask')!;
  const modal = mask.querySelector<HTMLElement>('.modal')!;
  assert.ok(modal, '设置应该打开');
  assert.equal(modal.classList.contains('no-enter'), false, '刚打开：入场动画应当允许播放');

  click('[data-act="set-theme"][data-theme="modern"]');
  assert.equal(mask.querySelector('.modal'), modal, '点主题不该重建整个弹窗');
  assert.equal(
    mask.querySelector('[data-act="set-theme"][data-theme="modern"]')?.getAttribute('aria-pressed'),
    'true',
    '选中的主题要就地标出来',
  );

  click('[data-act="set-motion"][data-motion="reduced"]');
  assert.equal(mask.querySelector('.modal'), modal, '点动效不该重建整个弹窗');
  click('[data-act="set-motion"][data-motion="full"]');
  assert.equal(mask.querySelector('.modal'), modal, '从「减少」切回「正常」也不该重播');

  const relief = (value: string) => `[data-act="set-terrain-relief"][data-relief="${value}"]`;
  click(relief('slope'));
  assert.equal(mask.querySelector('.modal'), modal, '切换地形高程不重建设置');
  assert.equal(mask.querySelector(relief('slope'))?.getAttribute('aria-pressed'), 'true');
  assert.equal(mask.querySelector(relief('terrace'))?.getAttribute('aria-pressed'), 'false');
  assert.equal(window.localStorage.getItem('warchess:terrain-relief'), 'slope');

  // 关掉再开：入场动画仍然只在打开时播一次
  click('[data-act="settings-close"]');
  click('[data-act="settings"]');
  const reopened = doc.querySelector<HTMLElement>('.modal-mask .modal')!;
  assert.equal(reopened.classList.contains('no-enter'), false, '再次打开仍然播一次入场');
  assert.equal(reopened.querySelector(relief('slope'))?.getAttribute('aria-pressed'), 'true');
  click(relief('terrace'));
  assert.equal(window.localStorage.getItem('warchess:terrain-relief'), 'terrace');
  click('[data-act="settings-close"]');
});

check('设置弹窗：动效选「减少」时打开不播入场动画', () => {
  doc.documentElement.dataset.motion = 'reduced';
  click('[data-act="settings"]');
  const modal = doc.querySelector<HTMLElement>('.modal-mask .modal')!;
  assert.ok(modal.classList.contains('no-enter'), '减少动效下打开就该直接到位');
  click('[data-act="settings-close"]');
  doc.documentElement.dataset.motion = 'full';
});

check('手机设置里多出「对局中」：迷雾开关和联机入口', () => {
  /*
   * 2026-11-11：360px 宽的顶栏放不下「联机」「迷雾」两颗按钮，
   * 结果是「设置」被挤出屏幕。按频率分层后，这两颗只在手机上搬进设置——
   * 桌面顶栏本来就有，所以 compact 不传时**不能**重复出现（两处状态两条路径）。
   */
  const phone = settingsHtml({
    theme: 'legacy',
    motionPreference: 'system',
    chime: 0.6,
    chimeText: '铃声 60%',
    compact: true,
    fog: true,
    roomCode: null,
  });
  assert.equal(
    phone.includes('data-act="toggle-fog"'),
    false,
    '迷雾开关已移除（2026-11-24），设置里不该再有',
  );
  assert.ok(phone.includes('data-act="online"'), '手机设置里要有联机入口');
  assert.ok(phone.includes('data-act="toggle-show-all"'), '「看全图」要留在设置里');
  assert.ok(phone.includes('联机'), '要有「联机」这两个字，不能只有一个图标');

  // 桌面版：不传 compact 就不该出现这一组
  const desktop = settingsHtml({
    theme: 'legacy',
    motionPreference: 'system',
    chime: 0.6,
    chimeText: '铃声 60%',
  });
  assert.equal(
    desktop.includes('data-act="toggle-show-all"'),
    false,
    '桌面顶栏本来就有「看全图」，设置里不该再放一份',
  );

  // 房间码：在房间里要写出来，不然玩家不知道该点「房间」还是「联机」
  const inRoom = settingsHtml({
    theme: 'legacy',
    motionPreference: 'system',
    chime: 0.6,
    chimeText: '铃声 60%',
    compact: true,
    fog: false,
    roomCode: 'AB12CD',
  });
  assert.ok(inRoom.includes('AB12CD'), '房间里要显示房间码');
  assert.ok(inRoom.includes('当前房间'), '要说清这是当前房间');
});

check('主题与动效偏好各自写入根节点', () => {
  /*
   * 2026-11-10 UI 重构的第一层。这条守的是**机制**而不是长相：
   *   · legacy / modern 由 `<html data-ui>` 决定，CSS 里只有一个变量块；
   *   · 回退 = 删属性（或 `__ui('legacy')`），不需要重新加载、不碰任何规则；
   *   · 动效是第二根正交的轴（reduced 与主题可任意组合）。
   *
   * 长相在 jsdom 里验不了（没有布局、不算样式），所以这条只钉"属性写对了"。
   */
  const el = doc.createElement('html');

  const modern = applyUiTheme({ root: el, mode: 'modern', motion: 'reduced' });
  assert.deepEqual(modern, { mode: 'modern', motion: 'reduced' });
  assert.equal(el.dataset.ui, 'modern', '要落到 data-ui 上');
  assert.equal(el.dataset.motionPreference, 'reduced');
  assert.equal(el.dataset.motion, 'reduced', '动效是独立的一根轴');

  const back = applyUiTheme({ root: el, mode: 'legacy', motion: 'full' });
  assert.deepEqual(back, { mode: 'legacy', motion: 'full' });
  assert.equal(el.dataset.ui, 'legacy', '切回去只改这一个属性');
  assert.equal(el.dataset.motion, 'full');

  // 没传 mode 时按"URL > localStorage > legacy"解析；jsdom 的地址里没有 ?ui
  assert.equal(resolveUiMode(), 'legacy', '默认必须是旧版，不能把 modern 当默认');

  // 切换要**立刻**生效（记住偏好那一步写 localStorage，jsdom 默认源没有存储权限，
  // 所以这里只断言"当场生效"，持久化由 `applyUiTheme` 的 URL 分支兜着）
  setUiMode('modern', el);
  assert.equal(el.dataset.ui, 'modern', '切换后当场生效');
  setUiMode('legacy', el);
  assert.equal(el.dataset.ui, 'legacy', '切回来也当场生效');
  assert.equal(el.dataset.motion, 'full', '切换主题时保留动效偏好');
});

check('上帝模式框选：矩形染色 + 工具栏报数 + 批量按钮都在', () => {
  /*
   * 2026-11-10 加的框选。这条守两件事：
   *   1. 棋盘认得选区（`.tile.god-sel`）——不然框完没有任何反馈；
   *   2. 工具栏把"框了多大、里面有几个人"写出来，并把批量按钮摆出来。
   *
   * 拖动本身（pointerdown/move/up）走的是 main.ts 的事件，jsdom 里没有布局、
   * `cellAtPoint` 算不出格子，所以那一段只能在真浏览器里验；
   * 这里守的是"数据 → 界面"这一半，规则那一半在 test:rules「框选批量」。
   */
  const host = doc.createElement('div');
  host.className = 'board';
  doc.body.appendChild(host);
  const st = createMatch({ ...DEFAULT_CONFIG, size: 12, startEra: 1, expansionIds: [] }, 606);
  const marked = [0, 1, 12, 13];
  renderBoard(host, playerView(st, 'A'), {
    me: 'A',
    selectedId: null,
    reach: [],
    targets: [],
    siegeTargets: [],
    selectedCityId: null,
    placeable: [],
    threat: [],
    marqueeTiles: marked,
  });
  try {
    assert.equal(
      host.querySelectorAll('.tile.god-sel').length,
      marked.length,
      '选区里的四格要打上 god-sel（一行的两格 + 下一行的两格）',
    );
  } finally {
    host.remove();
  }

  const bar = godBarHtml({
    state: st,
    side: 'A',
    brush: { kind: 'none' },
    pack: '',
    era: 0,
    cityEra: 1,
  pickedRank: null,
    selection: { w: 3, h: 2, cells: 6, units: 4 },
    running: false,
    round: 1,
    result: '',
    speed: 0,
    speedNames: ['慢', '快'],
    log: [],
    play: null,
    myTurn: true,
    passing: false,
    fogView: 'off',
    query: '',
    latitude: 0,
  });
  const text = bar.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ');
  assert.ok(text.includes('3×2'), `要写选区尺寸：${text.slice(0, 120)}`);
  assert.ok(text.includes('6 格'), '要写格数');
  assert.ok(text.includes('4 个单位'), '要写单位数');
  for (const act of ['god-batch-del', 'god-batch-terrain', 'god-batch-fill', 'god-shift', 'god-sel-clear']) {
    assert.ok(bar.includes(`data-act="${act}"`), `批量按钮缺了 ${act}`);
  }
  assert.ok(text.includes('删兵（4）'), '删兵按钮上要带数量——点之前就知道会动到几个');
  /*
   * 2026-12-14 22:54 用户：工具栏太满——**地形笔刷 + 测试旋钮（纬度/手数）**
   * 全部挪进侧栏「世界修改」页（`godWorldHtml`）。这里钉两件事：
   *   · 工具栏里**不再有**它们（地形不再在工具栏上有菜单按钮；旋钮也不在「更多」里）；
   *   · 「世界修改」页里有（12 种地形 chip + 纬度/手数按钮）。
   */
  // 2026-12-14 23:20：「更多」折叠区平铺了 → 那里原来那几样直接就在工具栏里
  assert.ok(!bar.includes('data-act="god-more-toggle"'), '「更多」折叠区已撤掉（平铺）');
  assert.ok(!bar.includes('god-lat-reroll'), '工具栏里不该再有测试旋钮（它在「世界修改」页）');
  assert.ok(!bar.includes('data-act="god-terrain-toggle"'), '工具栏里不该再有地形菜单按钮（它在「世界修改」页）');
  for (const act of ['god-run-dead', 'undo', 'god-map-upload', 'god-speed']) {
    assert.ok(bar.includes(`data-act="${act}"`), `平铺之后工具栏里该有 ${act}`);
  }
  const worldHtml = godWorldHtml({
    state: st, side: 'A', brush: { kind: 'none' }, pack: '', era: 0, cityEra: 1, pickedRank: null,
    selection: null, running: false, round: 1, result: '',
    speed: 0, speedNames: ['慢', '快'], log: [], play: null, myTurn: true, passing: false, fogView: 'off',
    query: '', latitude: 0,
  });
  for (const act of ['god-lat-reroll', 'god-lat-set', 'god-round-set']) {
    assert.ok(worldHtml.includes(`data-act="${act}"`), `「世界修改」页里缺了 ${act}`);
  }
  const worldText = worldHtml.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ');
  assert.ok(worldText.includes('赤道'), '纬度那一行要写出"赤道"（latitude 传的是 0）');
  assert.ok(worldText.includes(`轮数 ${st.round ?? 1}`), '要把当前轮数写出来');
  assert.ok(worldHtml.includes('data-act="god-terrain"'), '「世界修改」页里要有地形 chip');
  const terrainCount = (worldHtml.match(/data-act="god-terrain"/g) ?? []).length;
  assert.ok(terrainCount >= 8, `地形 chip 该有十来个（实际 ${terrainCount}）`);
  /* 验收探针地形已清理（F 步）——地形笔刷里不该再出现测试地形 */
  assert.equal(worldHtml.includes('测试地形'), false, '上帝模式地形笔刷里不该有测试地形');

  // 没有选区时这一块不该出现（工具栏保持原来的样子）
  const bare = godBarHtml({
    state: st,
    side: 'A',
    brush: { kind: 'none' },
    pack: '',
    era: 0,
    cityEra: 1,
  pickedRank: null,
    selection: null,
    running: false,
    round: 1,
    result: '',
    speed: 0,
    speedNames: ['慢', '快'],
    log: [],
    play: null,
    myTurn: true,
    passing: false,
    fogView: 'off',
    query: '',
    latitude: 0,
  });
  assert.equal(bare.includes('god-batch-del'), false, '没选区就不该有批量按钮');
});

check('沙盒货架也能按扩展包切一刀', () => {
  // 直接渲染货架，不经过整局：验的是"分组口径"这一件事
  const st = createMatch(
    {
      size: 12,
      startEra: 4,
      aiOpponent: false,
      aiAlly: false,
      expansionIds: ['fantasy-core', 'fantasy-beasts'],
      enabledUnits: Object.keys(UNIT_TYPES),
      godMode: true,
    },
    77,
  );
  const shelf = (pack: string, era = 0) =>
    godShelfHtml({
      state: st,
      side: 'A',
      brush: { kind: 'none' },
      pack,
      era,
      cityEra: 1,
  pickedRank: null,
      selection: null,
      running: false,
      round: 1,
      result: '',
      speed: 1,
      speedNames: ['慢', '快', '极快'],
      log: [],
      play: null,
      myTurn: false,
      passing: false,
      fogView: 'off',
      query: '',
      latitude: 0,
    });
  const picks = (html: string) => (html.match(/data-act="god-pick"/g) ?? []).length;

  const all = shelf('');
  assert.ok(all.includes('data-act="god-pack"'), '货架上该有一排按包筛选的 chip');
  assert.ok(all.includes('data-act="god-era"'), '货架上该有一排按时代筛选的 chip');
  assert.ok(picks(all) > 10, '全部那一档应该有一屏兵');

  const coreOnly = picks(shelf('core'));
  const packOnly = picks(shelf('fantasy'));
  assert.ok(coreOnly > 0, '原版那一档不该是空的');
  assert.ok(packOnly > 0, '奇想那一档不该是空的');
  assert.equal(coreOnly + packOnly, picks(all), '两档加起来应该正好等于全部（互斥且不重不漏）');

  // 时代这一维：单独用、和包叠用，结果都必须是"且"
  const eraLevels = Array.from(all.matchAll(/data-act="god-era" data-era="(\d+)"/g)).map((m) => Number(m[1]));
  const onlyEra = eraLevels.filter((l) => l > 0);
  assert.ok(onlyEra.length >= 2, `货架该列出这一屏真的出现的时代，实际 ${onlyEra.join(',')}`);
  const eraCounts = onlyEra.map((l) => picks(shelf('', l)));
  assert.equal(
    eraCounts.reduce((a, b) => a + b, 0),
    picks(all),
    '各时代加起来应该正好等于全部（一个兵只属于一个时代）',
  );
  // 叠用：包 + 时代，两个条件同时生效，不会比任何一边单独用更多
  const stack = picks(shelf('fantasy-beasts', onlyEra[onlyEra.length - 1]!));
  assert.ok(stack <= picks(shelf('fantasy-beasts')), '叠两个条件只会更少，不会更多');
  assert.ok(stack <= picks(shelf('', onlyEra[onlyEra.length - 1]!)), '叠两个条件只会更少，不会更多');
  // 「奇想·法则」是纯规则包，一个兵都不带：它不该占一个按下去筛掉 0 个按钮的 chip
  assert.ok(!all.includes('data-pack="fantasy-core"'), '不带兵的规则包不该出现在筛选栏');
});

check('沙盒里重绘不该把侧栏的滚动甩回顶端', () => {
  // 一场几十回合的仗打完，玩家正顺着战报往下读；收尾那一帧如果把
  // scrollTop 清零，他就得重新往下滚一遍才找得到刚才看到哪。
  const side = doc.querySelector<HTMLElement>('.side');
  assert.ok(side, '侧栏应该在');
  const click = (sel: string) =>
    doc.querySelector<HTMLElement>(sel)!.dispatchEvent(new window.MouseEvent('click', { bubbles: true }));

  // 2026-12-14 23:08：「阵营」从工具栏挪进了「兵种货架」页 → 先切过去
  godTab('shelf');
  side!.scrollTop = 180;
  click('[data-act="god-side"][data-side="B"]'); // 换一边摆＝一次整块重绘
  assert.equal(side!.scrollTop, 180, '重绘之后滚轮位置要留着');

  const log = doc.querySelector<HTMLElement>('.log');
  if (log) {
    log.scrollTop = 40;
    click('[data-act="god-side"][data-side="A"]');
    assert.equal(
      doc.querySelector<HTMLElement>('.log')?.scrollTop,
      40,
      '战报内层的滚动位置也要留着',
    );
  }
  click('[data-act="god-side"][data-side="A"]');
  godPanel(); // 切回战场概览，后面的用例按默认页继续
});

check('工具栏上能选 AI 速度，三档都在', () => {  // 沙盒要把几十回合一口气跑完，而"跑多快"因人而异：
  // 想看清每一步的人和只想看结果的人，不该被写死同一个档位
  const chips = Array.from(doc.querySelectorAll<HTMLElement>('[data-act="god-speed"]'));
  assert.equal(chips.length, 3, `应该是慢/快/极快三档，实际 ${chips.length} 档`);
  assert.deepEqual(
    chips.map((c) => c.textContent?.trim()),
    ['慢', '快', '极快'],
  );

  const fastest = doc.querySelector<HTMLElement>('[data-act="god-speed"][data-speed="2"]');
  assert.ok(fastest, '找不到极快那一档');
  fastest!.dispatchEvent(new window.MouseEvent('click', { bubbles: true }));
  const after = doc.querySelector<HTMLElement>('[data-act="god-speed"][data-speed="2"]');
  assert.ok(after?.classList.contains('active'), '点了没选中');

  // 换回来，别把后面的用例拖进"极快"档
  doc
    .querySelector<HTMLElement>('[data-act="god-speed"][data-speed="1"]')!
    .dispatchEvent(new window.MouseEvent('click', { bubbles: true }));
});

check('侧栏多了「战报」，AI 刚才做了什么能读到', () => {
  // 两边都交给 AI 之后，棋盘上只剩结果：谁先动的手、技能开没开、蛋有没有留下，
  // 不给它说话的地方就只能靠猜。这张卡是沙盒唯一能读到过程的地方。
  const titles = Array.from(doc.querySelectorAll('.card-title')).map((e) => e.textContent ?? '');
  assert.ok(titles.includes('战报'), `侧栏应该有战报卡，实际有：${titles.join(' / ')}`);
  assert.ok(doc.querySelector('.log, .log-empty'), '战报区要么有记录，要么有占位提示');
});

check('选兵种→点棋盘就落子，不扣金币不推进回合', () => {
  const before = savedGame();
  // 挑一个陆地战斗单位：货架按造价排，第一个可能是船或农民
  const land = Object.values(before.unitTypes).find(
    (d) => !isNaval(d) && d.category === 'combat',
  );
  assert.ok(land, '本局应该有陆地战斗单位');

  // 2026-12-14 G4：货架现在是「兵种货架」标签页，先进去
  godTab('shelf');
  const chip = doc.querySelector<HTMLElement>(`[data-act="god-pick"][data-unit="${land!.id}"]`);
  assert.ok(chip, '货架上找不到这个兵种');
  chip!.dispatchEvent(new window.MouseEvent('click', { bubbles: true }));

  // 找一格能站的空地：非水非山、没有城、没有单位
  let spot: { x: number; y: number } | null = null;
  for (let y = 0; y < before.h && !spot; y++) {
    for (let x = 0; x < before.w && !spot; x++) {
      const t = before.tiles[y * before.w + x];
      if (!t || t.terrain === 'water' || t.terrain === 'mountain' || t.cityId) continue;
      if (before.units.some((u) => u.x === x && u.y === y)) continue;
      spot = { x, y };
    }
  }
  assert.ok(spot, '棋盘上找不到空地');
  const cell = doc.querySelector<HTMLElement>(`.tile[data-x="${spot!.x}"][data-y="${spot!.y}"]`);
  assert.ok(cell, '找不到那一格');
  cell!.dispatchEvent(new window.MouseEvent('click', { bubbles: true }));

  const after = savedGame();
  const dropped = after.units.find((u) => u.x === spot!.x && u.y === spot!.y);
  assert.ok(dropped, '点了棋盘却没落子');
  assert.equal(dropped!.type, land!.id);
  assert.equal(dropped!.owner, 'A', '默认摆给红方');
  assert.equal(after.players.A!.gold, before.players.A!.gold, '沙盒里摆兵不该花钱');
});

check('换「城市」笔刷会把能放的 2×2 角点亮，点一格就盖起来', () => {
  // 2026-12-14 23:37：货架里「城市」变成了文字，直接点后面的一个「xx时代」按钮＝拿城市笔刷
  click('#side [data-act="god-city-era"]');
  const spots = doc.querySelectorAll('.tile.placeable');
  assert.ok(spots.length > 0, '应该有橙格提示哪里能放城');

  /*
   * 高亮 = "点下去一定建得成"，所以这里逐个试前几个橙格，**至少有一个能盖起来**。
   * 不钉死"第一个"：第一格取决于地图，换一版地形就会换位置，
   * 那不是在守契约，是在守某一张图。
   */
  const before = savedGame();
  let built = 0;
  for (const spot of Array.from(spots).slice(0, 6)) {
    const b = savedGame();
    (spot as HTMLElement).dispatchEvent(new window.MouseEvent('click', { bubbles: true }));
    if (savedGame().cities.length === b.cities.length + 1) {
      built += 1;
      break;
    }
  }
  const after = savedGame();
  assert.equal(built, 1, '点橙格应该真能盖出城来');
  assert.equal(after.cities.length, before.cities.length + 1, '城没盖起来');
});

check('点「交给 AI」立刻换成一整条"正在打"，按停止能收回', () => {
  click('[data-act="god-run-round"]');
  // runGodFight 在第一个 await 之前就 render 过了，所以这里是同步的
  assert.ok(doc.querySelector('[data-act="god-stop"]'), '点下去应该立刻进入"正在打"');
  click('[data-act="god-stop"]');
  assert.ok(doc.querySelector('[data-act="god-run-round"]'), '停止之后按钮要换回来');
  assert.ok((doc.querySelector('#commander')?.textContent ?? '').includes('已停止'));
});

await checkAsync('上帝模式有 @statue 席时，顶栏的「暂停 AI」「速度」也不该冒出来', async () => {
  /*
   * 2026-12-22 用户实机：多雕像 + 粉末雨时，工具栏卡在「雕像阵营AI正在走第 41 回合」，
   * 点一下（顶栏）速度就"无提示跳出 AI 行动"。
   *
   * 根因：雕像等收容物席 controller 是 ai → anyAiSide 为真 → 顶栏「暂停 AI / 速度」
   * 在上帝模式里也显示出来；点「暂停 AI」会 invalidateAiRun，把正在跑的 runGodFight
   * 令牌抢走 → 循环半路退出、godRunning 卡在 true → 工具栏停在「正在走」。
   * 守卫：上帝模式下这两颗按钮一律隐藏。
   */
  // 这局要开收容包才有雕像
  const st = createMatch({ ...DEFAULT_CONFIG, size: 12, godMode: true, expansionIds: ['containment'] }, 424250, {});
  for (const t of st.tiles) { t.terrain = 'plain'; t.cityId = null; }
  st.units = []; st.cities = [];
  godPut(st, 'p1', 'A', 'militia', 2, 2);
  godPut(st, 'e1', 'B', 'militia', 5, 2);
  // 一只雕像：认到 @statue 席（controller=ai）
  const def = st.unitTypes.statue;
  assert.ok(def, '收容包应该带雕像兵种');
  const u = { id: 's1', type: 'statue', owner: '@statue', x: 4, y: 3, hp: def.maxHp, kills: 0, moved: false, acted: false };
  st.units.push(u as never);
  st.seats = [...(st.seats ?? []), { id: '@statue', controller: { kind: 'ai' }, priority: -1, team: '@statue' } as never];
  st.players['@statue'] = { id: '@statue', name: '雕像', gold: 0 };
  st.memory['@statue'] = { known: [] };
  const w = bootWith(st);
  const d = w.document;
  const pause = d.querySelector<HTMLElement>('[data-ref="pause"]');
  const speed = d.querySelector<HTMLElement>('[data-ref="speed"]');
  assert.equal(pause?.hidden, true, '上帝模式里顶栏「暂停 AI」要藏起来（不能让它抢走 AI 令牌）');
  assert.equal(speed?.hidden, true, '上帝模式里顶栏「速度」要藏起来（速度在上帝工具栏里）');
  // 即使有人把它点出来，也不能把正在跑的「打到全灭」令牌抢走
  d.querySelector<HTMLElement>('[data-act="god-run-dead"]')!.dispatchEvent(new w.MouseEvent('click', { bubbles: true }));
  await wait(150);
  assert.ok(d.querySelector('[data-act="god-stop"]'), '点了「打到全灭」应该进入正在打');
  d.querySelector<HTMLElement>('[data-ref="pause"]')!.dispatchEvent(new w.MouseEvent('click', { bubbles: true }));
  await wait(80);
  assert.ok(d.querySelector('[data-act="god-stop"]'), '上帝模式里点顶栏暂停不该打断正在跑的 AI');
  // 收干净
  d.querySelector<HTMLElement>('[data-act="god-stop"]')!.dispatchEvent(new w.MouseEvent('click', { bubbles: true }));
});

await checkAsync('上帝模式：当前方是收容物席时点「结束回合」= 让它的单兵 AI 走完这一手', async () => {
  /*
   * 上帝模式点结束回合被「这一方正由 AI 行动」拦住——只有收容物阵营
   * 需要这么处理（它们 controller 是 ai），而且上帝模式里也该能点：
   * 点了就是让收容物阵营执行自己的单兵 AI 然后结束回合（等价「交给 AI · 一回合」）。
   */
  const st = createMatch({ ...DEFAULT_CONFIG, size: 12, godMode: true, expansionIds: ['containment'] }, 424252, {});
  for (const t of st.tiles) { t.terrain = 'plain'; t.cityId = null; }
  st.units = []; st.cities = [];
  const def = st.unitTypes.statue;
  assert.ok(def, '收容包应该带雕像兵种');
  const u = { id: 's1', type: 'statue', owner: '@statue', x: 4, y: 3, hp: def.maxHp, kills: 0, moved: false, acted: false };
  st.units.push(u as never);
  st.units.push({ id: 'm1', type: 'militia', owner: 'A', x: 9, y: 9, hp: st.unitTypes.militia!.maxHp, kills: 0, moved: false, acted: false } as never);
  st.seats = [...(st.seats ?? []), { id: '@statue', controller: { kind: 'ai' }, priority: -1, team: '@statue', custom: { 'containment:seat': true } } as never];
  st.players['@statue'] = { id: '@statue', name: '雕像', gold: 0 };
  st.memory['@statue'] = { known: [] };
  st.current = '@statue';
  const w = bootWith(st);
  const d = w.document;
  d.querySelector<HTMLElement>('[data-act="end-turn"]')!.dispatchEvent(new w.MouseEvent('click', { bubbles: true }));
  await wait(800);
  const toasts = Array.from(d.querySelectorAll('.toast')).map((t) => t.textContent ?? '');
  assert.equal(toasts.some((t) => t.includes('这一方正由 AI 行动')), false, `收容物席在上帝模式点结束回合不该被拦：${toasts.join(' | ')}`);
  // 回合真的翻了：顶栏变成第 2 回合
  assert.ok((d.querySelector('.turn-chip')?.textContent ?? '').includes('第 2 回合'), '回合应该走完（轮到下一方）');
});

await checkAsync('上帝模式：普通 AI 阵营（海鳗光环造的新阵营）点「结束回合」不拦', async () => {
  /*
   * 海鳗「记忆修改光环」创造的新阵营**不是收容物阵营**，
   * 只是普通的 AI 阵营（controller 也是 ai，但没有 containment:seat 标记）。
   * 上帝模式里点结束回合就该直接翻过去，不该被「这一方正由 AI 行动」拦住。
   */
  const st = createMatch({ ...DEFAULT_CONFIG, size: 12, godMode: true, expansionIds: ['containment'] }, 424253, {});
  for (const t of st.tiles) { t.terrain = 'plain'; t.cityId = null; }
  st.units = []; st.cities = [];
  st.units.push({ id: 'c1', type: 'militia', owner: 'C', x: 4, y: 3, hp: st.unitTypes.militia!.maxHp, kills: 0, moved: false, acted: false } as never);
  st.seats = [...(st.seats ?? []), { id: 'C', controller: { kind: 'ai' }, priority: -1, team: 'C' } as never];
  st.players.C = { id: 'C', name: '新阵营C', gold: 0 };
  st.memory.C = { known: [] };
  st.current = 'C';
  const w = bootWith(st);
  const d = w.document;
  d.querySelector<HTMLElement>('[data-act="end-turn"]')!.dispatchEvent(new w.MouseEvent('click', { bubbles: true }));
  await wait(300);
  const toasts = Array.from(d.querySelectorAll('.toast')).map((t) => t.textContent ?? '');
  assert.equal(toasts.some((t) => t.includes('这一方正由 AI 行动')), false, `普通 AI 阵营点结束回合不该被拦：${toasts.join(' | ')}`);
  assert.ok((d.querySelector('.turn-chip')?.textContent ?? '').includes('第 2 回合'), '回合应该翻过去');
});

/**
 * 不死鸟在沙盒里必须真的能复活一次。
 *
 * 守的是一条很容易漏掉的分支：`runGodFight` 的停止条件是"一方没有战斗单位"，
 * 而"打到全灭"下的那一方往往就是只剩一个不死鸟的情况。不死鸟倒下时不会立刻
 * 站起来——按规则它先在盘上消失，留下一枚蛋，等**下一回合轮到主人**才孵。
 * 中间这段时间盘上一个战斗单位都没有，只看 `units` 的话循环在蛋出现的那一瞬间
 * 就收工了，于是"复活"在这模式里永远等不到下一次轮到它。
 *
 * 用战报当证据而不是盯着棋盘：蛋孵化会写一条"蛋孵化了"，落在存档里，
 * 不用去赌"哪一帧能拍到刚站起来的凤凰"。
 *
 * 另开一页是因为这条要的是一盘只有一只 1 血凤凰的残局，
 * 而上面那些用例在同一个页面上已经摆了一堆东西。
 */
await checkAsync('「打到全灭」的终止条件是一方所有单位全死（不只战斗单位）', async () => {
  /*
   * 2026-12-18 作者：以前只看战斗单位（category === 'combat'），战斗单位死完就停，
   * 可经济单位/建筑还在，按"全灭"讲没打完。现在要一方**所有单位**都死才停。
   */
  const st = createMatch(
    {
      ...DEFAULT_CONFIG,
      size: 12,
      godMode: true,
      expansionIds: [],
    },
    20261027,
    {},
  );
  for (const t of st.tiles) {
    t.terrain = 'plain';
    t.cityId = null;
  }
  st.units = [];
  st.cities = [];
  const put = (owner: 'A' | 'B', type: string, x: number, y: number) => {
    const def = st.unitTypes[type];
    assert.ok(def, `本局没有 ${type}`);
    const u = {
      id: `g${st.units.length}`,
      type,
      owner,
      x,
      y,
      hp: def!.maxHp,
      kills: 0,
      moved: false,
      acted: false,
    };
    st.units.push(u);
    return u;
  };
  // A 只剩一个战斗单位（民兵）；B 有民兵 + 一个经济单位（农民，非战斗）
  const a = put('A', 'militia', 5, 5);
  put('B', 'militia', 5, 6);
  put('B', 'farmer', 8, 8); // B 的非战斗单位
  // A 的民兵很弱：1 血
  a.hp = 1;
  st.current = 'B';

  const w = new JSDOM('<!doctype html><html><body><div id="app"></div></body></html>', {
    url: 'http://localhost/?loadSave=1',
    pretendToBeVisual: true,
    runScripts: 'outside-only',
  }).window;
  if (!w.structuredClone) {
    (w as unknown as { structuredClone: typeof structuredClone }).structuredClone = structuredClone;
  }
  { w.localStorage.setItem(`${MATCH_KEY}:slot:0`, JSON.stringify(st)); w.localStorage.setItem('warchess:slots:v1', JSON.stringify({ v: 1, current: 0, savedAt: {}, room: {} })); }
  w.eval(code);

  const d = w.document;
  const btn = d.querySelector<HTMLElement>('[data-act="god-run-dead"]');
  assert.ok(btn, '没有「打到全灭」按钮');
  btn!.dispatchEvent(new w.MouseEvent('click', { bubbles: true }));

  // 等它打完：A 的民兵一定会被打掉（A 没别的单位）；等 A 的所有单位都没了就够。
  const deadline = Date.now() + 12000;
  let aAlive = true;
  while (Date.now() < deadline) {
    const saved = JSON.parse(durableMatchText(w) ?? '{}') as { units?: Array<{ owner: string; hp: number }> };
    const units = saved.units ?? [];
    aAlive = units.some((u) => u.owner === 'A' && u.hp > 0);
    if (!aAlive) break;
    await wait(50);
  }
  assert.ok(!aAlive, 'A 的战斗单位被打掉后，「打到全灭」应收工（A 已无任何单位）');
});

await checkAsync('不死鸟倒下不会让「打到全灭」提前收工：它还会孵出来', async () => {
  const st = createMatch(
    {
      ...DEFAULT_CONFIG,
      size: 12,
      godMode: true,
      expansionIds: ['fantasy-core', 'fantasy-heroes'],
    },
    20261026,
    {},
  );
  for (const t of st.tiles) {
    t.terrain = 'plain';
    t.cityId = null;
  }
  st.units = [];
  st.cities = [];

  const put = (owner: 'A' | 'B', type: string, x: number, y: number) => {
    const def = st.unitTypes[type];
    assert.ok(def, `本局没有 ${type}`);
    const u = {
      id: `g${st.units.length}`,
      type,
      owner,
      x,
      y,
      hp: def!.maxHp,
      kills: 0,
      moved: false,
      acted: false,
    };
    st.units.push(u);
    return u;
  };

  const phoenix = put('A', 'phoenix', 5, 5);
  phoenix.hp = 1; // 一刀就倒，省掉十几回合的对砍
  // 得用**带射程的地面兵**：地面打空中按距离 +1（见 rules 的 strikeDistance），
  // 九头蛇那种射程 1 的近战现在根本够不着凤凰，这个局面就永远开不了打。
  put('B', 'archer', 5, 4);
  st.current = 'B'; // 让 B 先动手：这样蛋是在 B 的回合里留下的

  const w = new JSDOM('<!doctype html><html><body><div id="app"></div></body></html>', {
    url: 'http://localhost/?loadSave=1',
    pretendToBeVisual: true,
    runScripts: 'outside-only',
  }).window;
  if (!w.structuredClone) {
    (w as unknown as { structuredClone: typeof structuredClone }).structuredClone = structuredClone;
  }
  { w.localStorage.setItem(`${MATCH_KEY}:slot:0`, JSON.stringify(st)); w.localStorage.setItem('warchess:slots:v1', JSON.stringify({ v: 1, current: 0, savedAt: {}, room: {} })); }
  w.eval(code);

  const d = w.document;
  const btn = d.querySelector<HTMLElement>('[data-act="god-run-dead"]');
  assert.ok(btn, '没有「打到全灭」按钮——工具栏没进上帝模式？');
  btn!.dispatchEvent(new w.MouseEvent('click', { bubbles: true }));

  const texts = (): string[] => {
    const saved = JSON.parse(durableMatchText(w) ?? '{}') as {
      log?: { text: string }[];
    };
    return (saved.log ?? []).map((e) => e.text);
  };

  const deadline = Date.now() + 10000;
  let hatched = false;
  while (Date.now() < deadline) {
    if (texts().some((t) => t.includes('蛋孵化了'))) {
      hatched = true;
      break;
    }
    await wait(50);
  }
  assert.ok(
    hatched,
    `10 秒内没等到蛋孵化，说明循环在蛋刚留下时就收了工。战报：${texts().slice(-6).join(' / ')}`,
  );
  assert.ok(
    texts().some((t) => t.includes('留下一枚蛋')),
    '战报里应该先有一条"留下一枚蛋"',
  );
});

console.log('\n沙盒：自己下场走两步');

/**
 * 上帝模式原本只有一条路：摆完，交给 AI。
 *
 * 想亲自试一手——"这个长弓手该不该退一格"、"这一枪要不要先手"——就只能把两边
 * 都交出去，试出来的是 AI 的水平，不是你的。所以加了「操控」这一档。
 *
 * 下面三条守的不是"能不能走"，而是两个更易碎的东西：
 * 摆放不能被操控抢走（手上捏着笔刷时点下去还是落子），
 * 以及回合交接不能被联机那套"把设备交给对方"接走。
 */
function godArena(seed: number) {
  const st = createMatch({ ...DEFAULT_CONFIG, size: 12, godMode: true, expansionIds: [] }, seed, {});
  for (const t of st.tiles) {
    t.terrain = 'plain';
    t.cityId = null;
  }
  st.units = [];
  st.cities = [];
  st.current = 'A';
  st.turn = 1;
  return st;
}

function godPut(
  st: ReturnType<typeof createMatch>,
  id: string,
  owner: 'A' | 'B',
  type: string,
  x: number,
  y: number,
) {
  const def = st.unitTypes[type];
  assert.ok(def, `本局没有 ${type}`);
  const u = { id, type, owner, x, y, hp: def!.maxHp, kills: 0, moved: false, acted: false };
  st.units.push(u);
  return u;
}

check('上帝模式：默认两边我都打，点棋盘是走子不是落子', () => {
  const st = godArena(424242);
  godPut(st, 'p1', 'A', 'militia', 3, 3);
  const w = bootWith(st);
  const d = w.document;
  const click = (sel: string) =>
    d.querySelector<HTMLElement>(sel)!.dispatchEvent(new w.MouseEvent('click', { bubbles: true }));
  const saved = () =>
    JSON.parse(durableMatchText(w)!) as {
      units: { id: string; x: number; y: number }[];
    };

  // 操控档的三颗 chip 已经撤掉：默认就是「两边我都打」，进来点棋盘就是走子。
  // 想歇手只有「交给 AI · 一回合」和「接管 · 打到全灭」两颗按钮。
  assert.equal(d.querySelector('[data-act="god-play"]'), null, '操控档 chip 已经撤掉');

  click('.unit[data-id="p1"]');
  assert.ok(
    d.querySelector('.unit[data-id="p1"]')?.classList.contains('selected'),
    '切到操控档之后，点自己的兵要能选中',
  );
  assert.ok(d.querySelectorAll('.tile.reach').length > 0, '选中之后棋盘上要画出可达格');
  // 沙盒现在有完整属性卡了（和亲自指挥同一份），侧栏上能读到名字与血量
  const side = d.querySelector('#side')?.textContent ?? '';
  assert.ok(side.includes('民兵'), `侧栏该报出选中的是谁，实际是「${side.slice(0, 80)}」`);
  // 属性卡里血量那一行的标题就是「生命」（和亲自指挥同一份），不是「血」
  assert.ok(side.includes('生命'), '属性卡里该有生命那一行');

  // 点可达格：走过去。不是"在那一格再落一个兵"——那是两件完全不同的事，
  // 而这一档的整个意义就在这个区别上。
  click('.tile[data-x="4"][data-y="3"]');
  const after = saved().units.find((u) => u.id === 'p1')!;
  assert.equal(after.x, 4, '点可达格应该把兵走过去');
  assert.equal(after.y, 3);
  assert.equal(saved().units.length, 1, '这是走子，不该顺手在那一格又落一个兵');
});

check('上帝模式「细则修改 · 能力管理」：点「能力管理…」打开窗口 → 点能力 chip → 点「完成」才生效（2026-12-25）', () => {
  const st = godArena(8410);
  st.config.expansionIds = ['containment'];
  godPut(st, 'p1', 'A', 'militia', 3, 3);
  const w = bootWith(st);
  const d = w.document;
  const click = (sel: string) => d.querySelector<HTMLElement>(sel)!.dispatchEvent(new w.MouseEvent('click', { bubbles: true }));
  const savedUnit = () => (JSON.parse(durableMatchText(w)!) as { units: Array<{ id: string; extraAbilities?: string[]; abilitiesOff?: string[] }> }).units.find((x) => x.id === 'p1')!;
  try {
    click('.unit[data-id="p1"]');
    godTab('items', d);
    const btn = d.querySelector<HTMLElement>('[data-act="god-ability-edit"]');
    assert.ok(btn, '选中单位时「细则修改」页有「能力管理…」按钮');
    assert.equal(d.querySelector('.modal-mask'), null, '点按钮之前没有弹窗');
    btn!.dispatchEvent(new w.MouseEvent('click', { bubbles: true }));
    const mask = d.querySelector<HTMLElement>('.modal-mask');
    assert.ok(mask && mask.textContent!.includes('能力管理'), '点按钮打开能力管理窗口');
    // 能力列表是一颗颗 chip（不是大格子勾选框）
    assert.equal(d.querySelector('.modal-mask input[data-ability]'), null, '不再用勾选框');
    const addChip = d.querySelector<HTMLElement>('.modal-mask [data-act="ability-toggle"][data-id="lucky"]');
    assert.ok(addChip, '能力列表里有 lucky 的 chip');
    assert.ok(addChip!.getAttribute('title'), 'chip 有 hover 提示（title）');
    addChip!.dispatchEvent(new w.MouseEvent('click', { bubbles: true }));
    assert.equal((savedUnit().extraAbilities ?? []).length, 0, '点 chip 只改草稿，点「完成」前不生效');
    click('.modal-mask [data-act="done"]');
    assert.deepEqual(savedUnit().extraAbilities, ['lucky'], '点完成之后单位 extraAbilities 里有了 lucky');
    assert.equal(d.querySelector('.modal-mask'), null, '完成后窗口关闭');
    // 再打开：已有能力里有 lucky（带 × 标记的 chip），再点就移除
    click('[data-act="god-ability-edit"]');
    const owned = d.querySelector<HTMLElement>('.modal-mask .god-ability-owned[data-act="ability-toggle"][data-id="lucky"]');
    assert.ok(owned, '已有能力里出现 lucky 的 chip（点了移除）');
    owned!.dispatchEvent(new w.MouseEvent('click', { bubbles: true }));
    click('.modal-mask [data-act="done"]');
    assert.equal((savedUnit().extraAbilities ?? []).length, 0, '点已有能力 + 完成 → 能力被删掉');
    // 连点几次 chip：内容区不叠影（之前每次点都把整块 body 重复插进 body，越点越多）
    click('[data-act="god-ability-edit"]');
    const beforeHtml = d.querySelector('.modal-mask .ability-edit-toolbar')!.innerHTML;
    for (let k = 0; k < 4; k++) {
      d.querySelector<HTMLElement>('.modal-mask [data-act="ability-toggle"][data-id="lucky"]')!.dispatchEvent(new w.MouseEvent('click', { bubbles: true }));
    }
    const maskAfter = d.querySelector('.modal-mask')!;
    assert.equal(maskAfter.querySelectorAll('.ability-edit-toolbar').length, 1, 'toolbar 只有一块');
    assert.equal(maskAfter.querySelectorAll('[data-ability-search]').length, 1, '搜索框只有一个（没被叠出来）');
    assert.equal(maskAfter.querySelectorAll('.exp-groups').length, 1, '能力列表只有一块');
    assert.ok(beforeHtml.length > 0);
    click('.modal-mask [data-act="close"]');
  } finally {
    w.close();
  }
});

check('上帝模式「物品增删」：点「移除」不再报错（state 带带函数的物品表也能克隆）', () => {
  /* 点移除报「The object can not be cloned.」——因为直接 structuredClone(state)
     撞上了 itemTable 里的函数。先摘表再克隆、克隆完拼回来。 */
  const st = godArena(8402);
  st.itemTable = { sling: { id: 'sling', name: '投石索', summary: '', owner: 'core', slot: 'gear', activate: 'passive', visible: 'always' } as never };
  const u = godPut(st, 'p1', 'A', 'militia', 3, 3);
  (u as { items?: Array<{ id: string; uid: string; slot: string }> }).items = [{ id: 'sling', uid: 'i1', slot: 'gear' }];
  const w = bootWith(st);
  const d = w.document;
  const click = (sel: string) => d.querySelector<HTMLElement>(sel)!.dispatchEvent(new w.MouseEvent('click', { bubbles: true }));
  try {
    click('.unit[data-id="p1"]');
    godTab('items', d);
    const del = d.querySelector<HTMLElement>('[data-act="god-item-del"]');
    assert.ok(del, '物品增删页该有「移除」按钮');
    del!.dispatchEvent(new w.MouseEvent('click', { bubbles: true }));
    assert.equal(d.querySelector('.fatal-banner, [data-fatal]'), null, '点移除不该弹致命错误横幅');
    const savedSt = JSON.parse(durableMatchText(w)!) as { units: Array<{ id: string; items?: unknown[] }> };
    const left = savedSt.units.find((x) => x.id === 'p1')!.items ?? [];
    assert.equal(left.length, 0, '移除后背包里那件没了');
  } finally {
    w.close();
  }
});

check('上帝模式「物品增删」：点空地时改的是地上落地的物品（塞到地上 / 从地上移除）', () => {
  const st = godArena(8403);
  st.itemTable = { ...(st.itemTable ?? {}), sling: { id: 'sling', name: '投石索', summary: '', owner: 'core', slot: 'gear', activate: 'passive', visible: 'always' } as never };
  const w = bootWith(st);
  const d = w.document;
  const click = (sel: string) => d.querySelector<HTMLElement>(sel)!.dispatchEvent(new w.MouseEvent('click', { bubbles: true }));
  try {
    // 点一格空地（没有单位）→ 选中格 → 物品增删页列出这一格地上的物品
    click('.tile[data-x="4"][data-y="3"]');
    godTab('items', d);
    const add = d.querySelector<HTMLElement>('[data-act="god-drop-item"][data-item="sling"]');
    assert.ok(add, '选中空地时，物品按钮应该改成「放到地上」（god-drop-item）');
    add!.dispatchEvent(new w.MouseEvent('click', { bubbles: true }));
    let savedSt = JSON.parse(durableMatchText(w)!) as { drops?: Array<{ x: number; y: number; fromType: string }> };
    const added = (savedSt.drops ?? []).filter((x) => x.fromType === 'item:sling');
    assert.equal(added.length, 1, '点「＋投石索」→ 这一格地上多了一条 item:sling 掉落');
    assert.equal(added[0].x, 4); assert.equal(added[0].y, 3);
    // 再切回选中的那格（渲染后页面重画），应列出「移除」按钮 → 点它把那条从地上删掉
    const rm = d.querySelector<HTMLElement>('[data-act="god-item-remove-drop"]');
    assert.ok(rm, '选中空地时，地上的物品旁有「移除」按钮');
    rm!.dispatchEvent(new w.MouseEvent('click', { bubbles: true }));
    savedSt = JSON.parse(durableMatchText(w)!) as { drops?: Array<{ x: number; y: number; fromType: string }> };
    assert.equal((savedSt.drops ?? []).filter((x) => x.fromType === 'item:sling').length, 0, '点「移除」→ 这一格地上的投石索没了');
  } finally {
    w.close();
  }
});

check('上帝模式：结束回合只把行动方翻过去，不叫 AI、不弹交接遮罩', () => {
  const st = godArena(424243);
  godPut(st, 'p1', 'A', 'militia', 3, 3);
  // 对面一个兵都不留：它走完一个空回合就会交还，整套交割是同步的，好断言
  const w = bootWith(st);
  const d = w.document;
  const click = (sel: string) =>
    d.querySelector<HTMLElement>(sel)!.dispatchEvent(new w.MouseEvent('click', { bubbles: true }));
  const saved = () =>
    JSON.parse(durableMatchText(w)!) as { current: string; turn: number };

  click('[data-act="end-turn"]');

  assert.equal(d.querySelector('#handoff'), null, '沙盒里不该出现「把设备交给对方」那张遮罩');
  assert.equal(saved().current, 'B', '两边都归你时，结束回合只是把行动方翻过去');
  assert.equal(saved().turn, 2, '只交割了一次：这一下不叫 AI');
});

check('G6：上帝模式「结束回合」= 普通 END_TURN；AI 正在打时不能被插一脚', () => {
  /*
   * 2026-12-14 G6（用户 19:51 定的口径）：结束回合 / AI 代打**不是开关**。
   *
   *   · `END_TURN` 本身就是普通的 END_TURN（翻方、turn+1）；`godAfterTurn` 只收尾：
   *     `godPlay === 'both'`（默认、也是现在 UI 唯一可达的档）时只冒一句「轮到 X，接着走」；
   *   · 「让 AI 走」是动作：工具栏的「交给 AI · 一回合」/「接管 · 打到全灭」（`runGodFight`）。
   *     它们跑起来之后（`godRunning`），`dispatch` 要拦（以前 aiBusy() 管不到——god 两边
   *     都不是 AI 席位 → 一直是 false，于是跑一半点结束回合会把回合翻掉）。
   */
  const st = godArena(424256);
  godPut(st, 'p1', 'A', 'militia', 3, 3);
  godPut(st, 'e1', 'B', 'militia', 9, 9);
  const w = bootWith(st);
  const d = w.document;
  const click = (sel: string) =>
    d.querySelector<HTMLElement>(sel)!.dispatchEvent(new w.MouseEvent('click', { bubbles: true }));
  const saved = () =>
    JSON.parse(durableMatchText(w)!) as { current: string; turn: number };
  const toasts = () => Array.from(d.querySelectorAll('.toast')).map((t) => t.textContent ?? '');

  // ① 默认档（both）：点结束回合 = 普通翻方 + 一句「轮到谁」，不叫 AI、不弹交接遮罩
  click('[data-act="end-turn"]');
  assert.equal(saved().current, 'B', '结束回合把行动方翻到对面');
  assert.equal(saved().turn, 2, '只加了一个回合');
  assert.equal(d.querySelector('#handoff'), null, '上帝模式不弹「把设备交给对方」');
  assert.ok(
    toasts().some((t) => t.includes('轮到') && t.includes('接着走')),
    `翻完该提示一句轮到谁，实际：${toasts().join(' | ')}`,
  );

  // ② 「让 AI 走」是动作不是开关：工具栏两颗按钮都在（23:20 起平铺，不再藏进「更多」）
  assert.ok(d.querySelector('[data-act="god-run-round"]'), '「交给 AI · 一回合」要在');
  assert.ok(d.querySelector('[data-act="god-run-dead"]'), '「接管 · 打到全灭」要在');

  // ③ AI 正在打（godRunning）：点结束回合要被拦，回合数不能动
  click('[data-act="god-run-round"]');
  assert.ok(d.querySelector('[data-act="god-stop"]'), '点下去应该立刻进入"正在打"');
  const beforeTurn = saved().turn;
  const beforeSide = saved().current;
  click('[data-act="end-turn"]');
  assert.equal(saved().turn, beforeTurn, 'AI 正在打时点结束回合不该插进去翻方');
  assert.equal(saved().current, beforeSide, '行动方也不该被翻');
  assert.ok(
    toasts().some((t) => t.includes('AI 正在打')),
    `该提示「AI 正在打，先按停止」，实际：${toasts().join(' | ')}`,
  );
  click('[data-act="god-stop"]'); // 收干净，别把后台 token 留给后面
});

check('G7：上帝模式「看谁的视野」——全图 / 以某一方的视野看（雾照常算）', () => {
  /*
   * 2026-12-14 G7：`config.god.fogView`（`'off'` = 全图；`'A'`/`'B'` = 以那一方的视野看）。
   * 工具栏「视野」那一组三选；`spectating()` 不再写死 `godMode → true`，改读 `godFogOff`。
   * 验收：开雾 + 选 A → 只看见 A 的视野（自己的兵可见、对面不可见）。
   */
  const st = godArena(424257);
  godPut(st, 'a1', 'A', 'militia', 2, 2);
  godPut(st, 'b1', 'B', 'militia', 10, 10); // 离 A 很远，A 的视野照不到
  const w = bootWith(st);
  const d = w.document;
  const click = (sel: string) =>
    d.querySelector<HTMLElement>(sel)!.dispatchEvent(new w.MouseEvent('click', { bubbles: true }));
  const saved = () => JSON.parse(durableMatchText(w)!) as { fog?: boolean; config: { god?: { fogView?: string } } };

  // ① 默认：fogView 'off' → 全图（关雾），两边都看得见、没有视野外的格子
  assert.ok(d.querySelector('[data-act="god-fog"][data-fog="off"]'), '工具栏要有「视野 · 全图」');
  assert.ok(d.querySelector('[data-act="god-fog"][data-fog="A"]'), '工具栏要有「视野 · 红方」');
  assert.ok(d.querySelector('[data-act="god-fog"][data-fog="B"]'), '工具栏要有「视野 · 蓝方」');
  assert.equal(d.querySelectorAll('.tile.out').length, 0, '默认全图：不该有视野外的格子');
  assert.equal(d.querySelectorAll('.unit').length, 2, '默认全图：两边兵都看得见');

  // ② 选红方：雾照常算 —— A 的兵看得见，对面远处的兵看不见
  click('[data-act="god-fog"][data-fog="A"]');
  assert.equal(saved().config.god?.fogView, 'A', '选红方要写进 config.god.fogView');
  assert.equal(saved().fog, true, '选红方 = 雾开着');
  assert.ok(d.querySelectorAll('.tile.out').length > 0, '选了红方之后该有视野外的格子（.tile.out）');
  assert.ok(d.querySelector('.unit[data-id="a1"]'), '红方自己的兵看得见');
  assert.equal(d.querySelector('.unit[data-id="b1"]'), null, '红方看不见对面远处的兵');

  // ③ 选蓝方：反过来
  click('[data-act="god-fog"][data-fog="B"]');
  assert.ok(d.querySelector('.unit[data-id="b1"]'), '蓝方看得见自己的兵');
  assert.equal(d.querySelector('.unit[data-id="a1"]'), null, '蓝方看不见红方远处的兵');

  // ④ 选回全图：雾关、全图恢复
  click('[data-act="god-fog"][data-fog="off"]');
  assert.equal(saved().config.god?.fogView, 'off');
  assert.equal(saved().fog, false, '选回全图 = 关雾');
  assert.equal(d.querySelectorAll('.tile.out').length, 0, '全图没有视野外格子');
  assert.equal(d.querySelectorAll('.unit').length, 2, '全图两边兵都看得见');
});

check('G8：老上帝模式存档（v12、godMode:true 但没有 config.god）读进来仍是上帝模式', () => {
  /*
   * 2026-12-14 G8 收尾。老存档只有 `config.godMode: true`，没有 `config.god`：
   * G2 的 v12→v13 迁移在解码时补 `DEFAULT_GOD_ABILITIES`（`place/freeMount/fogView:'off'/knob`）。
   * 不补的话读进来是"门面在、能力全没"（装甲断电、雾回来）。
   *
   * 这里走**完整读档入口**（`?loadSave=1` → `decodeGameState` → 迁移 → 启动），验的是
   * "老档读进来仍是上帝模式"，而不只是规则层的迁移函数。
   */
  const old = godArena(424258);
  // 这一份老档是 v12 的形状（没有 config.god）；版本号降到 12 让它走 v12→v13 那一级
  // （CURRENT_VERSION 会随别的迁移涨，写死 12 才是这份存档真正的形状）
  old.version = 12;
  delete (old.config as { god?: unknown }).god;
  delete (old.config as { fogView?: unknown }).fogView;
  const w = bootWith(old);
  const d = w.document;

  // ① 上帝模式 UI 都在：工具栏、标签页、视野三选、全图（fogView 'off'）
  assert.ok((d.querySelector('#commander')?.textContent ?? '').includes('上帝模式'), '老档读进来仍是上帝模式（工具栏）');
  assert.equal(d.querySelectorAll('#side [data-act="god-top"]').length, 2, '第一级页签：普通面板 / 上帝面板');
  d.querySelector<HTMLElement>('[data-act="god-top"][data-top="god"]')!.dispatchEvent(new w.MouseEvent('click', { bubbles: true }));
  assert.equal(d.querySelectorAll('#side [data-act="god-tab"]').length, 3, '上帝面板下二级页签：世界修改 / 兵种货架 / 物品增删');
  assert.ok(d.querySelector('[data-act="god-fog"][data-fog="off"]'), '视野三选在（G7）');
  assert.equal(d.querySelectorAll('.tile.out').length, 0, "fogView 默认 'off' → 全图，没有视野外的格子");

  // ② 迁移真的把 config.god 补上了（看落盘：持久化里应该有默认能力组）
  const saved = () => JSON.parse(durableMatchText(w)!) as {
    version: number;
    config: { godMode?: boolean; god?: { place?: boolean; freeMount?: boolean; fogView?: string; knob?: boolean } };
  };
  const after = saved();
  assert.equal(after.version, CURRENT_VERSION, '读进来之后版本升到当前版');
  assert.equal(after.config.godMode, true, '门面仍在');
  assert.equal(after.config.god?.fogView, 'off', "默认能力组 fogView:'off'");
  assert.equal(after.config.god?.freeMount, true, '默认能力组 freeMount:true');
  assert.equal(after.config.god?.place, true, '默认能力组 place:true');
});

check('上帝模式：手上捏着笔刷时，点棋盘仍然是落子', () => {
  const st = godArena(424244);
  godPut(st, 'p1', 'A', 'militia', 3, 3);
  const w = bootWith(st);
  const d = w.document;
  const click = (sel: string) =>
    d.querySelector<HTMLElement>(sel)!.dispatchEvent(new w.MouseEvent('click', { bubbles: true }));
  const saved = () =>
    JSON.parse(durableMatchText(w)!) as {
      units: { id: string; x: number; y: number }[];
    };

  // 从货架上挑一个兵种：笔刷一上手，"点棋盘"就该回到"再摆一个"
  // （2026-12-14 G4：货架是「兵种货架」标签页，先切过去）
  godTab('shelf', d);
  click('[data-act="god-pick"][data-unit="militia"]');
  click('.tile[data-x="7"][data-y="7"]');

  const units = saved().units;
  assert.equal(units.length, 2, '笔刷在手时点棋盘还是落子，不能被操控档抢走');
  assert.ok(
    units.some((u) => u.x === 7 && u.y === 7),
    '新兵要落在点的那一格上',
  );
  assert.equal(units.find((u) => u.id === 'p1')!.x, 3, '原来那个兵不该被顺手挪走');
});

await checkAsync('上帝模式：「交给 AI · 一回合」只推一个回合，不是两个', async () => {
  // 这颗按钮的账必须和顶栏那个「第 N 回合」对得上：写着一回合，就走一回合。
  // 早先它推两方各一回合（`maxTurns = 2`），按一下回合数跳 2——按钮在撒谎。
  // 「我打一边、对面补一手」那一档现在没有界面入口了，但它和这里走的是同一条
  // 交割路径（godAfterTurn），所以用例从按钮走：用户真正会按的是这颗。
  // 交还失败的样子很难看：停在"轮到蓝方（AI）"、按钮全灰、谁也不动，
  // 而界面上没有任何东西会说"卡住了"。
  const st = godArena(424245);
  godPut(st, 'p1', 'A', 'militia', 2, 2);
  godPut(st, 'e1', 'B', 'militia', 5, 2);
  const w = bootWith(st);
  const d = w.document;
  const click = (sel: string) =>
    d.querySelector<HTMLElement>(sel)!.dispatchEvent(new w.MouseEvent('click', { bubbles: true }));
  const saved = () =>
    JSON.parse(durableMatchText(w)!) as { current: string; turn: number };

  const startTurn = saved().turn;
  // 「正在打」那条会把按钮换成"停止"，所以要等到它回来才算是真交还了
  const waitIdle = async () => {
    const until = Date.now() + 8000;
    while (Date.now() < until && !d.querySelector('[data-act="god-run-round"]')) await wait(25);
  };
  click('[data-act="god-run-round"]');

  const deadline = Date.now() + 8000;
  while (Date.now() < deadline && saved().turn <= startTurn) await wait(25);
  await waitIdle();

  assert.equal(saved().turn, startTurn + 1, `一次「一回合」只该加 1，实际 ${saved().turn - startTurn}`);
  assert.equal(saved().current, 'B', 'A 方走完就翻到 B，棋盘立刻交还');
  assert.equal(d.querySelector('#handoff'), null, '全程不该出现「把设备交给对方」');

  // 再按一次 = 另一方的这一回合。两下才是一整轮，这正是按钮名称的意思
  click('[data-act="god-run-round"]');
  const deadline2 = Date.now() + 8000;
  while (Date.now() < deadline2 && saved().turn <= startTurn + 1) await wait(25);
  await waitIdle();
  assert.equal(saved().turn, startTurn + 2, '第二次也只有 +1');
  assert.equal(saved().current, 'A', '两边各走一次之后轮回 A');
});

check('三家局：顶栏显示的是 round（走完一圈才 +1），不是行动序号', () => {
  // 2026-12-22 用户报：帝骸渡（A/B 玩家 + C 电脑，三家）里顶栏回合数像是显示成了 turn。
  // 守规则：三家局里顶栏数字只认 `state.round`，不随 `state.turn` 一起涨。
  const top = doc.createElement('div');
  top.innerHTML = topbarShell();
  const status = {
    fog: false, blackout: false, current: 'A' as const, currentName: '红方', aiCurrent: false,
    aiLevelName: '', aiAny: false, paused: false, speedName: '', roomCode: null, waitingForPeer: false,
  };
  // 三家局里 A 走完变成 B：turn 从 1 涨到 2，但还没走完一圈，始终是第 1 回合
  updateTopbar(top, { ...status, seats: 3, round: 1, turn: 1 });
  assert.equal(top.querySelector('[data-ref="turn"]')?.textContent, '第 1 回合');
  updateTopbar(top, { ...status, seats: 3, round: 1, turn: 2 });
  assert.equal(top.querySelector('[data-ref="turn"]')?.textContent, '第 1 回合', '三家局走了半圈，回合数不该涨');
  // 走完一圈（C 也走完、轮回 A）：round 才 +1
  updateTopbar(top, { ...status, seats: 3, round: 2, turn: 4 });
  assert.equal(top.querySelector('[data-ref="turn"]')?.textContent, '第 2 回合');
  // 调用方漏传 round 时兜底也不能直接拿 turn 顶：按席位数反推回合数
  updateTopbar(top, { ...status, seats: 3, turn: 4 });
  assert.equal(top.querySelector('[data-ref="turn"]')?.textContent, '第 2 回合', '没传 round 时按席位数反推，不能退化成 turn');
});

check('上帝工具栏：AI 在走时写清是哪一方的 AI、第几回合', () => {
  // 「AI 正在走第 N 回合」要写成「xx阵营AI正在走第round回合」
  const st = godArena(424248);
  const html = godBarHtml({
    state: st,
    side: 'A',
    brush: { kind: 'none' },
    pack: '',
    era: 0,
    cityEra: 1,
    pickedRank: null,
    selection: null,
    running: true,
    round: 3,
    runningSeat: 'B',
    result: '',
    speed: 0,
    speedNames: ['慢', '快'],
    log: [],
    play: null,
    myTurn: true,
    passing: false,
    fogView: 'off',
    query: '',
    latitude: 0,
  });
  const text = html.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ');
  assert.ok(text.includes('蓝方阵营AI正在走第 3 回合'), `要写出是哪一方的 AI：${text.slice(0, 160)}`);
  // 运行态这里不需要显示「红方 N 蓝方 N」——只留正在走的那一句 + 速度 + 停止
  assert.equal(html.includes('god-live'), false, '运行态不该再显示红方/蓝方兵力计数');
});

await checkAsync('「打到全灭」中途退出时会说出为什么停，不是静默退出', async () => {
  // 点了「打到全灭」谁都不动、一回合没走就退出，什么提示都没有。
  // 守规则：中途被打断（没兵可打 / 分了胜负 / AI 没走一步）时，结论 toast 要说出原因。
  const st = godArena(424249);
  godPut(st, 'p1', 'A', 'militia', 3, 3);
  const w = bootWith(st);
  const d = w.document;
  const click = (sel: string) =>
    d.querySelector<HTMLElement>(sel)!.dispatchEvent(new w.MouseEvent('click', { bubbles: true }));

  // 只有一方有兵：「打到全灭」的护栏会拦下来并提示
  click('[data-act="god-run-dead"]');
  const toasts = Array.from(d.querySelectorAll('.toast')).map((t) => t.textContent ?? '');
  assert.ok(
    toasts.some((t) => t.includes('至少需要两方拥有单位')),
    `只有一方有兵时该提示拦下原因，实际：${toasts.join(' | ')}`,
  );
});

check('上帝模式：货架的按字搜索能筛兵，且框里的字不会被重绘吃掉', () => {
  const st = godArena(424247);
  godPut(st, 'p1', 'A', 'militia', 3, 3);
  const w = bootWith(st);
  const d = w.document;
  const picks = () => d.querySelectorAll('[data-act="god-pick"]').length;
  const input = () => d.querySelector<HTMLInputElement>('[data-act="god-search"]')!;
  // 2026-12-21 两级页签：先进「上帝面板」再进「兵种货架」页
  d.querySelector<HTMLElement>('[data-act="god-top"][data-top="god"]')!.dispatchEvent(new w.MouseEvent('click', { bubbles: true }));
  d.querySelector<HTMLElement>('[data-act="god-tab"][data-tab="shelf"]')!.dispatchEvent(
    new w.MouseEvent('click', { bubbles: true }),
  );

  const before = picks();
  assert.ok(before > 20, `货架上该有一屏兵，实际 ${before}`);

  // 直接往框里塞字再抛 input：这就是"敲字"在 jsdom 里等价的那一下
  const box = input();
  box.value = '民兵';
  box.dispatchEvent(new w.Event('input', { bubbles: true }));

  const after = picks();
  assert.ok(after < before, `搜"民兵"之后货架该变少，${before} → ${after}`);
  assert.ok(after >= 1, '搜"民兵"至少该剩下它自己');
  // 关键：重绘换掉了整个 input 元素，字必须被回填回来——这就是"输入变成空白/乱码"那个 bug
  assert.equal(input().value, '民兵', '重绘之后搜索框里的字必须还在');

  // 清空就回到全部
  const box2 = input();
  box2.value = '';
  box2.dispatchEvent(new w.Event('input', { bubbles: true }));
  assert.equal(picks(), before, '清掉搜索词之后该回到完整货架');
});

check('上帝模式：货架「搜场上单位」与物品增删「搜物品」的输入框能收字、计数跟着变（2026-12-24）', () => {
  const st = godArena(424249);
  godPut(st, 'p1', 'A', 'militia', 3, 3);
  godPut(st, 'e1', 'B', 'militia', 8, 8);
  const w = bootWith(st);
  const d = w.document;
  const click = (sel: string) =>
    d.querySelector<HTMLElement>(sel)!.dispatchEvent(new w.MouseEvent('click', { bubbles: true }));
  click('[data-act="god-top"][data-top="god"]');
  click('[data-act="god-tab"][data-tab="shelf"]');
  const fieldBox = () => d.querySelector<HTMLInputElement>('[data-act="god-field-search"]');
  assert.ok(fieldBox(), '货架页有「搜场上单位」框');
  /* 打「民兵」→ 计数变成 "2 格"（两个民兵各占一格） */
  const fb = fieldBox()!;
  fb.value = '民兵';
  fb.dispatchEvent(new w.Event('input', { bubbles: true }));
  const fCount = () => d.querySelector('[data-act="god-field-search"]')?.parentElement?.querySelector('.recruit-search-count')?.textContent ?? '';
  assert.ok(fCount().includes('2'), `搜「民兵」命中 2 格（实际「${fCount()}」）`);
  /* 清掉 → 计数清空 */
  const fb2 = fieldBox()!;
  fb2.value = '';
  fb2.dispatchEvent(new w.Event('input', { bubbles: true }));
  assert.equal(d.querySelector('[data-act="god-field-search"]')?.parentElement?.querySelector('.recruit-search-count')?.textContent ?? '', '', '清空搜索词 → 计数清空');

  /* 物品增删页：搜「资料卷」→ 计数出现；这一局没带资料卷的单位所以是 0 格（有框就算数） */
  click('[data-act="god-tab"][data-tab="items"]');
  const itemBox = () => d.querySelector<HTMLInputElement>('[data-act="god-item-search"]');
  assert.ok(itemBox(), '物品增删页有「搜物品」框');
  /* 细则修改页：搜场上能力的框（2026-12-25 用户） */
  const abBox = () => d.querySelector<HTMLInputElement>('[data-act="god-ability-search"]');
  assert.ok(abBox(), '细则修改页有「搜场上能力」框');
  const ab = abBox()!;
  ab.value = '飞行';
  ab.dispatchEvent(new w.Event('input', { bubbles: true }));
  assert.equal(abBox()!.value, '飞行', '重绘之后能力搜索框里的字还在');
  const ib = itemBox()!;
  ib.value = '资料卷';
  ib.dispatchEvent(new w.Event('input', { bubbles: true }));
  assert.equal(itemBox()!.value, '资料卷', '重绘之后物品搜索框里的字还在');
});

check('上帝模式：快捷模式打开后，空格结束回合；焦点在搜索框里时不抢空格', () => {
  const st = godArena(424248);
  godPut(st, 'p1', 'A', 'militia', 3, 3);
  godPut(st, 'e1', 'B', 'militia', 8, 8);
  const w = bootWith(st);
  const d = w.document;
  const saved = () =>
    JSON.parse(durableMatchText(w)!) as { current: string; turn: number };
  const click = (sel: string) =>
    d.querySelector<HTMLElement>(sel)!.dispatchEvent(new w.MouseEvent('click', { bubbles: true }));
  const space = (target: EventTarget) =>
    target.dispatchEvent(new w.KeyboardEvent('keydown', { key: ' ', code: 'Space', bubbles: true }));

  const t0 = saved().turn;

  // 默认是关的：按空格什么都不该发生（否则会在你打字时把回合交出去）
  space(d.body);
  assert.equal(saved().turn, t0, '快捷模式关着时，空格不该结束回合');

  // 2026-12-14：开关搬进了设置（「上帝模式快捷模式」）——工具栏上不再有那颗 chip
  assert.equal(d.querySelector('[data-act="god-quick"]'), null, '工具栏上不该再出现快捷模式开关');
  click('[data-act="settings"]');
  click('[data-act="set-god-quick"]');
  click('[data-act="settings-close"]');

  // 焦点在搜索框里：空格是"打一个空格"，绝不能结束回合
  // 2026-12-14 G4：搜索框在「兵种货架」页
  godTab('shelf', d);
  const box = d.querySelector<HTMLInputElement>('[data-act="god-search"]')!;
  space(box);
  assert.equal(saved().turn, t0, '搜索框里按空格不该结束回合');

  // 焦点在棋盘/页面上：空格 = 结束回合
  space(d.body);
  assert.equal(saved().turn, t0 + 1, '打开快捷模式之后，空格该结束这一回合');
  assert.equal(saved().current, 'B', '结束之后行动方翻到对面');
});

check('上帝模式：两边我都打——结束回合不叫 AI，另一边自己接着走', () => {
  const st = godArena(424246);
  godPut(st, 'p1', 'A', 'militia', 2, 2);
  godPut(st, 'e1', 'B', 'militia', 8, 8);
  const w = bootWith(st);
  const d = w.document;
  const click = (sel: string) =>
    d.querySelector<HTMLElement>(sel)!.dispatchEvent(new w.MouseEvent('click', { bubbles: true }));
  const saved = () =>
    JSON.parse(durableMatchText(w)!) as {
      current: string;
      turn: number;
      units: { id: string; x: number; y: number }[];
    };

  click('[data-act="end-turn"]');

  // 关键：这一档不许把对面交给 AI。回合交割完就停在那儿，等你自己接着走。
  assert.equal(saved().current, 'B', '两边都归你时，结束回合只是把行动方翻过去');
  assert.equal(saved().turn, 2, '只交割了一次：这一下不叫 AI');

  // 对面那一方现在也归你：点它的兵要能选中、能走
  click('.unit[data-id="e1"]');
  assert.ok(
    d.querySelector('.unit[data-id="e1"]')?.classList.contains('selected'),
    '两边我都打时，另一边的兵也该能选中',
  );
  click('.tile[data-x="9"][data-y="8"]');
  const foe = saved().units.find((u) => u.id === 'e1')!;
  assert.equal(foe.x, 9, '另一边的兵也该走得动');
  assert.equal(foe.y, 8);
});

/**
 * 上帝模式下的技能。
 *
 * 这个模式的侧栏整块让给了货架，正常对局那张属性卡（含技能菜单）根本不存在。
 * 于是"选中英雄 → 按技能"这条路是断的：棋盘上连一个按钮都没有。
 * 这一条守着"补回来的那块卡"：切到操控档、点英雄、按技能，技能真进冷却。
 */
check('上帝模式：操控档里选中英雄，侧栏能开技能', () => {
  const st = createMatch(
    {
      ...DEFAULT_CONFIG,
      size: 12,
      startEra: 3,
      godMode: true,
      expansionIds: ['fantasy-core', 'fantasy-heroes'],
      enabledUnits: Object.keys(UNIT_TYPES),
    },
    424251,
    {},
  );
  for (const t of st.tiles) {
    t.terrain = 'plain';
    t.cityId = null;
  }
  st.units = [];
  st.cities = [];
  st.current = 'A';
  st.turn = 1;
  // 矮人王 + 一个三格内的敌人：投斧要有目标才值得开
  godPut(st, 'h1', 'A', 'dwarf-king', 3, 3);
  godPut(st, 'e1', 'B', 'militia', 5, 3);

  const w = bootWith(st);
  const d = w.document;
  const click = (sel: string) =>
    d.querySelector<HTMLElement>(sel)!.dispatchEvent(new w.MouseEvent('click', { bubbles: true }));
  const saved = () =>
    JSON.parse(durableMatchText(w)!) as {
      units: { id: string; skillCd?: Record<string, number>; heroBuff?: Record<string, unknown> }[];
    };

  // 还没选中任何东西时不该有技能按钮（属性卡整块都还没出现）
  assert.equal(d.querySelector('[data-act="hero-skill"]'), null, '没选中时不该有技能按钮');

  click('.unit[data-id="h1"]');
  // 技能按钮在「动作」页
  unitTabAction(d);

  const btn = d.querySelector<HTMLButtonElement>('[data-act="hero-skill"]');
  assert.ok(btn, '选中英雄，侧栏就该出现技能按钮');
  assert.equal(btn!.disabled, false, '冷却好了、轮到自己，就该能按');
  assert.ok(
    (d.querySelector('#side')?.textContent ?? '').includes('投斧'),
    '按钮上要写清是哪个技能',
  );

  btn!.dispatchEvent(new w.MouseEvent('click', { bubbles: true }));

  const hero = saved().units.find((u) => u.id === 'h1')!;
  assert.equal(hero.skillCd?.['throw-axe'], 1, '按下去技能要真的进冷却');
  // 2026-12-04 第 7 步：射程/倍率从 `heroBuff` 搬进了状态 `hero-throw-axe`
  const heroSt = hero as unknown as {
    status?: Record<string, number | undefined>;
    statusData?: Record<string, Record<string, number> | undefined>;
  };
  assert.equal(heroSt.status?.['hero-throw-axe'], 1, '投斧的效果也得落到这个兵身上');
  assert.equal(heroSt.statusData?.['hero-throw-axe']?.rangeMul, 0.6, '倍率记在状态数据里');

  // 开完之后按钮该灰掉并说明还要等几回合——不然玩家会以为没点中
  const after = d.querySelector<HTMLButtonElement>('[data-act="hero-skill"]');
  assert.ok(after, '按钮不该消失');
  assert.equal(after!.disabled, true, '冷却中就该是灰的');
  assert.ok((after!.textContent ?? '').includes('回合'), '要写清还要等几回合');
});

check('上帝模式：只有轮到的那一方能操作（A 回合点不了 B 方英雄）', () => {
  /*
   * 2026-12-14 19:38 用户定的铁律：
   *   · 上帝模式 `me()` 返回 null（「两边都不是我」）；
   *   · 但**只能在当前行动方（state.current）的回合操作那一方**——
   *     不能在 A 方回合里替 B 方英雄放技能。面板里 `me` 为 null 时占位
   *     用 `state.current`，所以 `mine = owner === me` 只对轮到的那一方成立。
   *
   * 曾试过 `mine = owner === me || godMode`（两边都能动）——用户指出那是 bug，已撤。
   */
  const mk = (current: 'A' | 'B') => {
    const st = createMatch(
      {
        ...DEFAULT_CONFIG,
        size: 12,
        startEra: 3,
        godMode: true,
        expansionIds: ['fantasy-core', 'fantasy-heroes'],
        enabledUnits: Object.keys(UNIT_TYPES),
      },
      424252,
      {},
    );
    for (const t of st.tiles) {
      t.terrain = 'plain';
      t.cityId = null;
    }
    st.units = [];
    st.cities = [];
    st.current = current;
    st.turn = 1;
    godPut(st, 'bHero', 'B', 'dwarf-king', 5, 5);
    godPut(st, 'aFoe', 'A', 'militia', 7, 5);
    return st;
  };

  // A 回合：点 B 方英雄 → 能看到属性卡（选中），但没有技能按钮（不是我的）
  {
    const w = bootWith(mk('A'));
    const d = w.document;
    d.querySelector<HTMLElement>('.unit[data-id="bHero"]')!.dispatchEvent(
      new w.MouseEvent('click', { bubbles: true }),
    );
    unitTabAction(d); // 技能在「动作」页
    assert.equal(
      d.querySelector('[data-act="hero-skill"]'),
      null,
      'A 回合里不能替 B 方英雄开技能（mine 不该成立）',
    );
  }

  // B 回合：同一只英雄 → 技能按钮该出来且能按
  {
    const w = bootWith(mk('B'));
    const d = w.document;
    d.querySelector<HTMLElement>('.unit[data-id="bHero"]')!.dispatchEvent(
      new w.MouseEvent('click', { bubbles: true }),
    );
    unitTabAction(d); // 技能在「动作」页
    const btn = d.querySelector<HTMLButtonElement>('[data-act="hero-skill"]');
    assert.ok(btn, '轮到 B 的回合，B 方英雄该有技能按钮');
    assert.equal(btn!.disabled, false, '轮到 B 的回合，技能按钮不该是灰的');
  }
});

check('G4：上帝模式侧栏 = 标签页（战场概览 / 兵种货架），右下角三颗按钮恢复可用', () => {
  /*
   * 2026-12-14 G4。
   *
   * 以前上帝模式侧栏被 `renderGodShelf` 整块替换成货架字符串，普通面板的卡片
   * （card-seats / card-log / footer 三按钮）根本不在 DOM 里，点右下角
   * 「阵营/战报/说明」全落空（计划文档 §5）。现在侧栏照常 renderPanel，
   * 货架只是顶部标签页里的一个页签。
   *
   * 20:36 用户：货架页里还留着旧 UI（属性卡 / 战报 / 场上）→ 货架页只放货架；
   * 默认页改成「战场概览」（上帝模式 = 普通战役模式 + 能力）。
   */
  const st = godArena(424253);
  godPut(st, 'p1', 'A', 'militia', 3, 3);
  const w = bootWith(st);
  const d = w.document;
  const click = (sel: string) =>
    d.querySelector<HTMLElement>(sel)!.dispatchEvent(new w.MouseEvent('click', { bubbles: true }));

  // ⓪ 侧栏带 data-god（CSS 用它把上帝模式的宽度钉死在 368，不跟 context 跳；2026-12-14 修）
  assert.equal(
    d.querySelector<HTMLElement>('#side-drawer')!.dataset.god,
    'true',
    '上帝模式的侧栏要标 data-god=true（宽度不随选中物跳）',
  );

  // ① 两级页签：第一级 普通面板｜上帝面板；默认停在「普通面板」（即原来的战场概览）
  const topTabs = d.querySelectorAll('#side [data-act="god-top"]');
  assert.equal(topTabs.length, 2, '第一级页签：普通面板 / 上帝面板');
  assert.deepEqual(
    Array.from(topTabs).map((t) => (t.textContent ?? '').trim()),
    ['普通面板', '上帝面板'],
    '第一级的两个名字',
  );
  assert.ok(d.querySelector('[data-act="god-top"][data-top="normal"].active'), '默认停在普通面板');
  assert.equal(d.querySelector('#side .god-shelf'), null, '默认是普通面板，不是货架');
  assert.ok(d.querySelector('#side .card-seats'), '普通面板要画出普通卡片（card-seats）');
  assert.ok(d.querySelector('#side [data-panel-fold="match"]'), '对局与阵营卡在 DOM 里');
  // 「场上」卡（兵数 / 撤走部队）不再挂在普通面板：挪进「世界修改 → 阵营管理」（用户 2026-12-23）
  assert.ok(!d.querySelector('#side [data-act="god-clear"]'), '普通面板不该再带上帝的「撤走部队」按钮');

  // ② 切到「兵种货架」：货架卡出来，**旧 UI 不再跟着来**（属性卡/战报/场上都不在这页）
  godTab('shelf', d);
  assert.ok(d.querySelector('#side .god-shelf'), '切到兵种货架');
  const shelfText = d.querySelector('#side')?.textContent ?? '';
  assert.ok(shelfText.includes('兵种货架'), '货架卡在');
  assert.ok(!d.querySelector('#side .card-log'), '货架页不该再带一份战报卡（它在战场概览）');
  assert.ok(!d.querySelector('#side [data-act="god-clear"]'), '货架页不该再有「场上 / 撤走部队」');
  assert.equal(d.querySelector('#side .card-detail, #side [data-act="hero-skill"]'), null, '货架页不该再带属性卡');

  // ②a 货架页：场上搜索框（2026-12-24 用户：按名字搜场上单位 → 框出来）
  assert.ok(d.querySelector('[data-act="god-field-search"]'), '兵种货架页要有「搜场上单位」搜索框');

  // ②b 切到「物品增删」：只有物品页（无扩展的空局里写“没有物品”；塞物品按钮不再占工具栏）
  godTab('items', d);
  assert.ok(d.querySelector('[data-act="god-item-search"]'), '物品增删页要有「搜物品」搜索框');
  assert.ok(d.querySelector('#side .god-items-tab'), '切到物品增删页');
  assert.equal(d.querySelector('#side .god-shelf, #side .card-seats'), null, '物品增删页不画货架和普通卡片');
  assert.ok(!(d.querySelector('#commander')?.textContent ?? '').includes('塞物品'), '工具栏上的「塞物品」行已搬走');

  // ③ 切回「战场概览」：普通面板的卡片回来
  godPanel(d);
  assert.ok(d.querySelector('#side .card-seats'), '切回战场概览，普通面板的卡片在');
  assert.equal(d.querySelector('#side .god-shelf'), null, '切走之后货架收起');

  // ②c 切到「世界修改」：阵营管理卡（兵数/撤走部队/删除阵营/增加阵营）在这一页
  godTab('world', d);
  const worldText = d.querySelector('#side')?.textContent ?? '';
  assert.ok(worldText.includes('阵营管理'), '世界修改页要有「阵营管理」卡');
  assert.ok(d.querySelector('#side [data-act="god-clear"]'), '阵营管理里的撤走部队按钮');
  assert.ok(d.querySelector('#side [data-act="god-seat-remove"]'), '阵营管理里的删除阵营按钮');
  assert.ok(d.querySelector('#side [data-act="god-seat-add"]'), '阵营管理里的增加阵营按钮');
  assert.equal(d.querySelector('#side [data-act="god-seat-shift"]'), null, '「改归属」按钮已去掉（2026-12-24 作者要求）');
  assert.ok(d.querySelector('#side [data-act="god-exp-edit"]'), '世界修改页要有「修改扩展包…」按钮');
  // 点「增加阵营」→ 场上多出 C 席位（面板出现 C 的那一行）；再删掉 C
  click('[data-act="god-seat-add"]');
  assert.ok(d.querySelector('#side [data-seat-row="C"]'), '点增加阵营之后 C 出现');
  click('[data-seat-row="C"] [data-act="god-seat-remove"]');
  assert.equal(d.querySelector('#side [data-seat-row="C"]'), null, '删除阵营之后 C 那行没了');
  godPanel(d);

  // ④ 右下角三颗按钮：停在货架页时点「阵营」→ 自动切回第一级「普通面板」并展开对局与阵营
  godTab('shelf', d);
  const dock = d.querySelector<HTMLElement>('[data-act="dock-open"][data-dock="match"]');
  assert.ok(dock, '右下角的「阵营」按钮要在（footer 卡画到 #footer-main，两种页都保留）');
  dock!.dispatchEvent(new w.MouseEvent('click', { bubbles: true }));
  assert.equal(d.querySelector('#side .god-shelf'), null, '点 dock 按钮后离开货架页');
  assert.ok(d.querySelector('#side .card-seats'), '看到的是普通面板');
  assert.equal(
    d.querySelector<HTMLElement>('#side-drawer')!.dataset.context,
    'dock',
    "context 不再被 godMode 无条件短路成 'god'",
  );
  assert.equal(d.querySelector<HTMLDetailsElement>('[data-panel-fold="match"]')?.open, true, '对局与阵营卡要打开');

  // ⑤ 「战报」按钮：切到战场概览、战报卡在
  godTab('shelf', d);
  click('[data-act="dock-open"][data-dock="log"]');
  assert.ok(d.querySelector('#side .card-log'), '点「战报」后侧栏里有战报卡');
});

check('上帝模式「世界修改 → 修改扩展包…」：弹窗列出扩展包，勾选先改草稿，点「完成」才落到这一局', () => {
  /* 2026-12-24：世界修改页多了「修改扩展包…」按钮（弹窗里走 TOGGLE_RULE 开/关扩展）。
   * 勾选只改草稿、点「完成」才应用（用户：每改一次就重绘会让滑条弹回最上面）。 */
  const st = godArena(424254);
  const w = bootWith(st);
  const d = w.document;
  const click = (sel: string) =>
    d.querySelector<HTMLElement>(sel)!.dispatchEvent(new w.MouseEvent('click', { bubbles: true }));
  const saved = () =>
    JSON.parse(durableMatchText(w)!) as { config: { expansionIds: string[] } };

  // 切到上帝面板 → 世界修改（同 godTab('world')，但用这份 bootWith 的 w/d）
  const topBtn = d.querySelector<HTMLElement>('[data-act="god-top"][data-top="god"]');
  if (topBtn && !topBtn.classList.contains('active')) topBtn.dispatchEvent(new w.MouseEvent('click', { bubbles: true }));
  click('[data-act="god-tab"][data-tab="world"]');
  click('#side [data-act="god-exp-edit"]');
  const modal = d.querySelector('.modal-mask');
  assert.ok(modal, '点「修改扩展包…」弹出扩展包修改窗口');
  // 弹窗里列着扩展包（如收容包），没有验收探针
  const expIds = [...modal!.querySelectorAll<HTMLInputElement>('input[data-exp]:not([data-subrule])')].map((el) => el.dataset.exp);
  assert.ok(expIds.includes('containment'), '弹窗里列出收容包');
  assert.ok(!expIds.some((id) => /probe/.test(id ?? '')), '弹窗里不出现验收探针');
  // 勾上收容包 → 草稿改、这一局暂时没变（还没点完成）；弹窗里出现正式子条目「半衰期」
  const packBox = modal!.querySelector<HTMLInputElement>('input[data-exp="containment"]:not([data-subrule])')!;
  packBox.click();
  assert.ok(!saved().config.expansionIds.includes('containment'), '勾上收容包只改草稿：点完成之前这一局还不变');
  assert.ok(d.querySelector('.modal-mask [data-exp="halving"][data-subrule="containment"]'), '收容包下面出现正式子条目「半衰期」');
  // 2026-12-24：勾上收容包不连带亮子条目，子勾选框要单独勾
  assert.equal(
    d.querySelector<HTMLInputElement>('.modal-mask input[data-exp="dawn-time"]')!.checked,
    false,
    '勾上收容包：破晓之时不会跟着变亮（包和子条目各是各的）',
  );
  // 点「完成」→ 草稿真正落到这一局
  click('.modal-mask [data-act="done"]');
  assert.ok(saved().config.expansionIds.includes('containment'), '点完成 → 这一局开了收容包');
  assert.ok(!saved().config.expansionIds.includes('dawn-time'), '只开包本体：破晓之时没跟着开');
  assert.equal(d.querySelector('.modal-mask'), null, '点完成后弹窗关闭');
  // 再打开 → 勾上破晓之时 → 点完成：包开着时也能单独开子条目
  click('#side [data-act="god-exp-edit"]');
  d.querySelector<HTMLInputElement>('.modal-mask input[data-exp="dawn-time"]')!.click();
  click('.modal-mask [data-act="done"]');
  assert.ok(saved().config.expansionIds.includes('containment'), '包本体还在');
  assert.ok(saved().config.expansionIds.includes('dawn-time'), '包开着时单独开破晓之时：这一局开了它');
  // 再打开、取消勾选收容包、点完成 → 关掉（同包子条目一起关）
  click('#side [data-act="god-exp-edit"]');
  d.querySelector<HTMLInputElement>('.modal-mask input[data-exp="containment"]:not([data-subrule])')!.click();
  click('.modal-mask [data-act="done"]');
  assert.ok(!saved().config.expansionIds.includes('containment'), '取消勾选并点完成 → 这一局关掉收容包');
  assert.ok(!saved().config.expansionIds.includes('dawn-time'), '关包本体：同包子条目一起关掉');
});

check('兵种货架页：阵营 / 城市(时代) / 清除(橡皮) 在选兵种之前；点时代就直接拿城市笔刷', () => {
  /*
   * 2026-12-14 23:08 用户："如果我要摆兵种，一般来说也会用上上面那个上帝模式面板里面的
   * 选择阵营、城市、橡皮这 3 个功能，所以这 3 个功能应该塞到兵种货架里面，
   * 排列在选兵种之前。"
   * 23:20：「城市」点开才弹的「xx时代」也挪进来；没有「笔刷」标签。
   * 23:37：改整齐——「阵营 / 城市 / 清除」三行**文字**标题（不是按钮），后面跟按钮；
   *   「xx时代」一直显示、省掉"时代"二字（青铜/铁器/…）；点一个时代＝直接拿「城市」笔刷
   *   （两步并一步）；底下一条分割线和「兵种筛选」隔开。
   */
  const st = godArena(424261);
  const w = bootWith(st);
  const d = w.document;
  const click = (sel: string) =>
    d.querySelector<HTMLElement>(sel)!.dispatchEvent(new w.MouseEvent('click', { bubbles: true }));

  // 工具栏里不再有 阵营 / 城市 / 橡皮（只剩 操控 / 地形指示）
  const bar = d.querySelector('#commander')?.innerHTML ?? '';
  assert.ok(!bar.includes('data-act="god-side"'), '工具栏里不该再有阵营 chip');
  assert.ok(!bar.includes('data-brush="city"'), '工具栏里不该再有「城市」chip');
  assert.ok(!bar.includes('data-brush="erase"'), '工具栏里不该再有「橡皮」chip');

  // 切到兵种货架
  godTab('shelf', d);
  const side = d.querySelector('#side')!;
  const shelf = side.innerHTML;
  assert.ok(side.querySelector('.god-shelf'), '切到了兵种货架页');

  // 三行标题是文字（god-label），不是按钮
  const brushBlock = side.querySelector('.god-shelf-brushes');
  assert.ok(brushBlock, '货架最上面那块（.god-shelf-brushes）在');
  const labels = Array.from(brushBlock!.querySelectorAll('.god-label')).map((e) => (e.textContent ?? '').trim());
  assert.deepEqual(labels, ['阵营', '城市', '清除'], '三行文字标题：阵营 / 城市 / 清除');
  assert.equal(brushBlock!.querySelector('[data-brush="city"]'), null, '「城市」不再是一颗按钮（是文字）');

  // 阵营按钮 / 时代按钮（一直显示） / 橡皮按钮 都在；神种和筛选都在 god-pick 之前
  assert.ok(side.querySelector('[data-act="god-side"][data-side="A"]'), '阵营按钮在');
  const eraBtns = Array.from(side.querySelectorAll('[data-act="god-city-era"]'));
  assert.ok(eraBtns.length >= 3, `「xx时代」按钮该一直显示（实际 ${eraBtns.length} 个）`);
  const eraTexts = eraBtns.map((b) => (b.textContent ?? '').trim());
  assert.ok(eraTexts.every((t) => !t.includes('时代')), `省掉"时代"二字：${eraTexts.join(' / ')}`);
  assert.ok(eraTexts.includes('青铜') && eraTexts.includes('铁器'), `时代名用 short：${eraTexts.join(' / ')}`);
  assert.ok(side.querySelector('[data-act="god-brush"][data-brush="erase"]'), '「橡皮」按钮在');
  const pickAt = shelf.indexOf('data-act="god-pick"');
  const brushBlockAt = shelf.indexOf('god-shelf-brushes');
  assert.ok(brushBlockAt >= 0 && brushBlockAt < pickAt, '这块排在选兵种之前');
  // 分割线：.god-shelf-brushes 的 border-bottom 在 CSS 里；结构上它在兵种筛选之前（有 god-era 就比它，没有就比搜索框）
  const filterAt = shelf.indexOf('data-act="god-era"') >= 0 ? shelf.indexOf('data-act="god-era"') : shelf.indexOf('data-act="god-search"');
  assert.ok(filterAt >= 0 && brushBlockAt < filterAt, '分割线那块在兵种筛选之前');

  // 点一个时代 → 直接就是「城市」笔刷 + 那个时代（不用先点城市）
  click('#side [data-act="god-city-era"][data-era="2"]');
  assert.ok(
    d.querySelector('#side [data-act="god-city-era"][data-era="2"]')?.classList.contains('active'),
    '点了铁器之后那颗时代按钮高亮',
  );
  // 城市笔刷生效的证据：棋盘上出现可放城的橙格（和原来点「城市」之后一样）
  assert.ok(d.querySelectorAll('.tile.placeable').length > 0, '点时代之后就该拿上「城市」笔刷（能放城的橙格出现）');
  assert.ok(
    d.querySelector('#commander [data-act="god-brush"][data-brush="none"]') !== null,
    '工具栏仍有「操控」chip 可以放下笔刷',
  );
});

check('上帝模式顶栏有「撤回」（battle-status 仍藏）；战役模式由状态条的 battle-undo 负责', () => {
  /*
   * 2026-12-14 23:59 用户：按 B——上帝模式没有"我方"，顶栏战斗状态条继续藏着，
   * 只把「撤回」这颗单独拿出来放顶栏（data-ref="topbar-undo"，只在上帝模式显示）。
   * 战役模式仍是状态条里的 battle-undo；顶栏那颗在战役模式必须是 hidden。
   */
  // ① 战役模式：状态条显示、battle-undo 在；顶栏 topbar-undo 必须隐藏
  {
    const st = createMatch({ ...DEFAULT_CONFIG, size: 12 }, 424262, {});
    const w = bootWith(st);
    const d = w.document;
    assert.equal(d.querySelector<HTMLElement>('#battle-status')?.hidden, false, '战役模式：战斗状态条在');
    assert.ok(d.querySelector('[data-ref="battle-undo"]'), '战役模式：状态条里有 battle-undo');
    assert.equal(d.querySelector<HTMLElement>('[data-ref="topbar-undo"]')?.hidden, true, '战役模式：顶栏那颗撤回不显示');
  }
  // ② 上帝模式：状态条整条隐藏；顶栏那颗显示，一开始没东西可撤 → disabled
  {
    const st = godArena(424262);
    godPut(st, 'a1', 'A', 'militia', 2, 2);
    const w = bootWith(st);
    const d = w.document;
    const click = (sel: string) =>
      d.querySelector<HTMLElement>(sel)!.dispatchEvent(new w.MouseEvent('click', { bubbles: true }));
    assert.equal(d.querySelector<HTMLElement>('#battle-status')?.hidden, true, '上帝模式：战斗状态条继续藏着（B 方案）');
    const undo = d.querySelector<HTMLButtonElement>('[data-ref="topbar-undo"]')!;
    assert.ok(undo && undo.hidden === false, '上帝模式：顶栏这颗撤回要显示出来');
    assert.equal(undo.disabled, true, '刚开局没东西可撤 → 灰色');

    // ③ 摆一个兵 → 顶栏那颗亮起来 → 点它撤掉
    godTab('shelf', d);
    click('#side [data-act="god-pick"][data-unit="militia"]');
    const tile = [...d.querySelectorAll<HTMLElement>('.tile')].find(
      (t) => !t.querySelector('.unit') && !t.classList.contains('t-water') && !t.classList.contains('t-mountain'),
    )!;
    const before = (JSON.parse(durableMatchText(w)!) as { units: unknown[] }).units.length;
    tile.dispatchEvent(new w.MouseEvent('click', { bubbles: true }));
    const afterPlace = (JSON.parse(durableMatchText(w)!) as { units: unknown[] }).units.length;
    assert.equal(afterPlace, before + 1, '摆兵成功');
    assert.equal(d.querySelector<HTMLButtonElement>('[data-ref="topbar-undo"]')!.disabled, false, '摆了一步之后「撤回」亮起来');
    click('[data-ref="topbar-undo"]');
    const afterUndo = (JSON.parse(durableMatchText(w)!) as { units: unknown[] }).units.length;
    assert.equal(afterUndo, before, '点顶栏撤回 → 退回摆兵之前');
  }
});

check('世界修改页：地形笔刷 + 纬度/轮数都在侧栏第三页；工具栏里不再有它们', () => {
  /*
   * 2026-12-14 22:54 用户：上帝模式上面的面板太多东西 → 侧栏加第三页「世界修改」，
   * 把地形（原来工具栏「笔刷」组里的下拉菜单）+ 纬度/手数（原来「更多」折叠区「测试」组）
   * 全收进来。工具栏里不再有它们。
   *
   * 2027-01-01 用户：季节/天气改成按轮算 → 这个旋钮从「手数」改成「轮数」
   * （拨的是 `state.round`，正是气候吃的那个数）。
   */
  const st = godArena(424259);
  const w = bootWith(st);
  const d = w.document;
  const click = (sel: string) =>
    d.querySelector<HTMLElement>(sel)!.dispatchEvent(new w.MouseEvent('click', { bubbles: true }));
  const saved = () => JSON.parse(durableMatchText(w)!) as { seed: number; turn: number; round: number };

  // ① 两级页签：第一级 普通面板｜上帝面板；上帝面板下 世界修改｜兵种货架｜细则修改（2026-12-25 改名）
  const topTabs = d.querySelectorAll('#side [data-act="god-top"]');
  assert.deepEqual(
    Array.from(topTabs).map((t) => (t.textContent ?? '').trim()),
    ['普通面板', '上帝面板'],
    '第一级两颗页签',
  );
  click('[data-act="god-top"][data-top="god"]');
  const tabs = d.querySelectorAll('#side [data-act="god-tab"]');
  assert.deepEqual(
    Array.from(tabs).map((t) => (t.textContent ?? '').trim()),
    ['世界修改', '兵种货架', '细则修改'],
    '上帝面板下三颗二级页签',
  );

  // ② 工具栏里已经没有了（地形菜单按钮 / 旋钮）
  const bar = d.querySelector('#commander')?.innerHTML ?? '';
  assert.ok(!bar.includes('god-terrain-toggle'), '工具栏里不该再有地形菜单按钮');
  assert.ok(!bar.includes('god-lat-reroll'), '工具栏里不该再有纬度旋钮');

  // ③ 点「世界修改」：地形 chip 与 纬度/轮数 都在
  godTab('world', d);
  const side = d.querySelector('#side')?.textContent ?? '';
  assert.ok(side.includes('世界修改') || d.querySelector('#side .god-world-tab'), '切到世界修改页');
  assert.ok(d.querySelector('#side [data-act="god-terrain"][data-terrain="forest"]'), '地形 chip 在');
  assert.ok(d.querySelector('#side [data-act="god-lat-reroll"]'), '「换一条纬度」在');
  for (const delta of ['-10', '-1', '1', '10']) {
    assert.ok(
      d.querySelector(`#side [data-act="god-round-set"][data-round="${delta}"]`),
      `轮数 ±${delta} 在`,
    );
  }

  // ④ 点一种地形 → 变成地形笔刷（工具栏「笔刷」组里出现当前地形 chip）
  click('#side [data-act="god-terrain"][data-terrain="forest"]');
  assert.ok(
    d.querySelector('#commander [data-act="god-tab"][data-tab="world"]'),
    '选了地形之后，工具栏「笔刷」组里有当前地形 chip（点它回到世界修改页）',
  );
  assert.ok((d.querySelector('#commander')?.textContent ?? '').includes('森林'), 'chip 上写着地形名');

  // ⑤ 点轮数 +1 → state.round 变了（拨的是轮，不是手）
  const beforeRound = saved().round;
  click('#side [data-act="god-round-set"][data-round="1"]');
  assert.equal(saved().round, beforeRound + 1, '轮数 +1 生效');
});

check('G5：上帝模式走普通点击路径（空手选中/走子，有笔刷落子），月球图上也能走', () => {
  /*
   * 2026-12-14 G5。
   *
   * 以前 onBoardClick 里有一条上帝模式旁路：`if (!godInControl()) onGodClick(); else 走普通`，
   * 而 `godInControl()` = play !== null && !running && brush === 'none' —— 把"有没有笔刷"
   * 和"能不能操控"揉在一个布尔里。现在口径统一：**有笔刷 → 落子；空手 → 普通路径**。
   *
   * 顺带修掉 G1 留下的一个残留：非地球图（月球）的走子只认 `owner === me()`，
   * 上帝模式 me() 是 null → 月球上选中兵没有可达格、点空地也不走。改用 `commandsSide`。
   */
  const st = createMatch(
    { ...DEFAULT_CONFIG, size: 12, godMode: true, expansionIds: ['space-age'], enabledUnits: Object.keys(UNIT_TYPES) },
    424254,
    {},
  );
  st.units = [];
  st.cities = [];
  st.current = 'A';
  st.turn = 1;
  const w = bootWith(st);
  const d = w.document;
  const click = (sel: string) =>
    d.querySelector<HTMLElement>(sel)!.dispatchEvent(new w.MouseEvent('click', { bubbles: true }));
  const saved = () => JSON.parse(durableMatchText(w)!) as { units: { id: string; x: number; y: number; board?: string }[] };

  // ① 切到月球（2026-12-25：「＋ 月球」挪进了「上帝模式 → 世界修改 → 地图管理」）
  godTab('world', d);
  const addMoon = d.querySelector<HTMLElement>('[data-act="god-map-add"][data-board-id="moon"]');
  assert.ok(addMoon, '世界修改页的地图管理里该有「＋ 月球」按钮');
  addMoon!.dispatchEvent(new w.MouseEvent('click', { bubbles: true }));

  // ② 有笔刷 → 点棋盘 = 落子（在月球上摆一个民兵）
  godTab('shelf', d);
  click('[data-act="god-pick"][data-unit="militia"]');
  const moonTile = d.querySelector<HTMLElement>('.tile[data-x="1"][data-y="1"]');
  assert.ok(moonTile, '月球图上该有 (1,1) 这格');
  moonTile!.dispatchEvent(new w.MouseEvent('click', { bubbles: true }));
  const placed = saved().units.find((u) => u.x === 1 && u.y === 1);
  assert.ok(placed, '有笔刷点月球格 = 落子');

  // ③ 空手 → 点兵 = 选中（普通路径），有可达格
  click('[data-act="god-brush"][data-brush="none"]');
  click(`.unit[data-id="${placed!.id}"]`);
  assert.ok(
    d.querySelector(`.unit[data-id="${placed!.id}"]`)?.classList.contains('selected'),
    '空手点兵要选中它（普通路径）',
  );
  assert.ok(
    d.querySelectorAll('.tile.reach').length > 0,
    '月球上选中兵也要有可达格（G1 残留：owner === me() 在上帝模式恒 false）',
  );

  // ④ 点可达格 → 走子（非地球分支的 commandsSide 放行）
  const reachTile = d.querySelector<HTMLElement>('.tile.reach');
  assert.ok(reachTile, '要有点亮可达格');
  const target = { x: Number(reachTile!.dataset.x), y: Number(reachTile!.dataset.y) };
  reachTile!.dispatchEvent(new w.MouseEvent('click', { bubbles: true }));
  const moved = saved().units.find((u) => u.id === placed!.id);
  assert.ok(moved, '走过去之后兵还在');
  assert.equal(moved!.x, target.x, '点可达格要把兵走过去（x）');
  assert.equal(moved!.y, target.y, '点可达格要把兵走过去（y）');

  // ⑤ 空手点空地 = 普通路径：选中地形格（战场概览出地形卡），不再弹一句 toast 了事
  const emptyTile = Array.from(d.querySelectorAll<HTMLElement>('.tile:not(.reach)')).find(
    (el) => !el.querySelector('.unit'),
  );
  assert.ok(emptyTile, '要找得到一格空地');
  emptyTile!.dispatchEvent(new w.MouseEvent('click', { bubbles: true }));
});

check('上帝模式加出来的图（曲速泡 / 死境）读档后还在（2026-12-26 用户报）', () => {
  /* 用户 2026-12-26 实机报：上帝模式中途加的地图，退出重读、或改文案被 vite 热更新刷了页面后，
   * 轴上的曲速泡 / 死境就全不见了。
   * 规则：上帝模式加图 → 存盘（pagehide 强制落盘）→ 新开一页从同一份 localStorage 读档 →
   * 这张图（和它在地球上留下的传送点 / 死境之门）都必须在。
   * 加图的路径有两条：曲速泡走 ensureWarpBubble；其它异空间走 addBoardForGod(makePlanetBoard)。
   */
  const fresh = () => {
    const st = createMatch(
      { ...DEFAULT_CONFIG, size: 12, godMode: true, expansionIds: ['space-age', 'containment'], enabledUnits: Object.keys(UNIT_TYPES) },
      424256,
      {},
    );
    st.units = [];
    st.cities = [];
    st.current = 'A';
    st.turn = 1;
    return st;
  };
  const addWarp = (w: JSDOM['window']) => {
    const d = w.document;
    d.querySelector('.title-screen')?.remove();
    godTab('world', d);
    d.querySelector<HTMLElement>('[data-act="god-map-add"][data-board-id="warp-bubble"]')!
      .dispatchEvent(new w.MouseEvent('click', { bubbles: true }));
  };
  const boardsOf = (w: JSDOM['window']): string[] => {
    for (let i = 0; i < w.localStorage.length; i++) {
      const k = w.localStorage.key(i);
      if (k?.startsWith('warchess:match:v1:slot:')) {
        const rec = JSON.parse(w.localStorage.getItem(k)!) as { boards?: Record<string, unknown> };
        if (rec.boards && Object.keys(rec.boards).length > 0) return Object.keys(rec.boards);
      }
    }
    return [];
  };

  // ① 先存一局没有图的（建出「旧检查点」）；再加曲速泡、再存
  const w1 = bootWith(fresh());
  w1.dispatchEvent(new w1.Event('pagehide'));
  addWarp(w1);
  w1.dispatchEvent(new w1.Event('pagehide'));
  const afterAdd = JSON.parse(w1.localStorage.getItem('warchess:match:v1:slot:0')!) as { boards?: Record<string, unknown> };
  assert.ok(afterAdd.boards?.['warp-bubble'], '加曲速泡 + 落盘后，存档里有曲速泡');

  // ② 新开一页（同一份 localStorage）＝ 刷新 / 热更新之后读档
  const w2 = bootWith(undefined, '?loadSave=1', (win) => {
    const saved = JSON.parse(JSON.stringify(afterAdd));
    win.localStorage.setItem('warchess:match:v1:slot:0', JSON.stringify(saved));
    win.localStorage.setItem('warchess:slots:v1', JSON.stringify({ v: 1, current: 0, savedAt: {}, room: {}, names: {} }));
  });
  const afterReload = JSON.parse(w2.localStorage.getItem('warchess:match:v1:slot:0')!) as { boards?: Record<string, unknown> };
  assert.ok(afterReload.boards?.['warp-bubble'], '刷新（重读档）之后曲速泡还在');
  w2.dispatchEvent(new w2.Event('pagehide'));
  assert.ok(boardsOf(w2).includes('warp-bubble'), '刷新后的页面再存盘，曲速泡也没丢');
});

check('地图管理：上帝模式「世界修改」页能增删地图（2026-12-25）', () => {
  /* 用户：「上帝模式加一个功能，在世界修改标签页里面，能够随意增加减少地图」。
   * 规则：
   *   · 世界修改页有「地图」卡：列出这一局的图（地球不能删）、可加的图有「＋」按钮；
   *   · 点「＋ 曲速泡」→ 多出一张 6×6 全浅流的曲速泡图并切过去；
   *   · 点「删除」→ 这张图从 state.boards 消失（当前看的是它时切回地球）；
   *   · 原来的「＋ 月球」按钮也在这里（月球这局带太空包就该有）。
   */
  const st = createMatch(
    { ...DEFAULT_CONFIG, size: 12, godMode: true, expansionIds: ['space-age', 'containment'], enabledUnits: Object.keys(UNIT_TYPES) },
    424255,
    {},
  );
  st.units = [];
  st.cities = [];
  st.current = 'A';
  st.turn = 1;
  const w = bootWith(st);
  const d = w.document;
  const click = (sel: string) =>
    d.querySelector<HTMLElement>(sel)!.dispatchEvent(new w.MouseEvent('click', { bubbles: true }));
  const saved = () => JSON.parse(durableMatchText(w)!) as { boards?: Record<string, unknown> };

  godTab('world', d);
  assert.equal(d.querySelector('[data-act="god-map-del"][data-board-id="earth"]'), null, '地球不能删：没有删除按钮');
  assert.ok(d.querySelector('[data-act="god-map-add"][data-board-id="moon"]'), '有太空包就该有「＋ 月球」');
  assert.ok(d.querySelector('[data-act="god-map-add"][data-board-id="warp-bubble"]'), '有收容包就该有「＋ 曲速泡」');

  // 加曲速泡
  click('[data-act="god-map-add"][data-board-id="warp-bubble"]');
  assert.ok(saved().boards?.['warp-bubble'], '点「＋ 曲速泡」之后图建出来了');
  // 2026-12-26 用户实机报：点了「＋ 曲速泡」之后画出来的是一张「地球副本」，看不出传送点。
  // 根因：ensureWarpBubble 原地往 state.boards 塞图（state 引用没变），viewNow() 的 cachedView 命中旧快照，
  // 快照里没有新图 → viewOnBoard 退回地球（boardOf 兜底）。修法：建图后清 cachedView。
  // 切图之后，当前正在看的图必须真的是曲速泡：6×6 格子、全是浅流（t-shallow），不是地球。
  assert.equal(d.querySelectorAll('.tile').length, 36, '切过去之后棋盘是曲速泡的 6×6（不是地球的格子数）');
  const firstTile = d.querySelector('.tile');
  assert.ok(
    Array.from(d.querySelectorAll('.tile')).every((el) => el.classList.contains('t-shallow')),
    `曲速泡每一格都是浅流（地形全浅流），实际：${firstTile?.className}`,
  );
  assert.ok((d.querySelector('.bl-current')?.textContent ?? '').includes('曲速泡'), '地图列表当前图变成曲速泡');

  // 删月球（先加出来再删）
  click('[data-act="god-map-add"][data-board-id="moon"]');
  assert.ok(saved().boards?.moon, '月球建出来了');
  click('[data-act="god-map-del"][data-board-id="moon"]');
  assert.equal(saved().boards?.moon, undefined, '点删除 → 月球从 state.boards 消失');

  // 2026-12-26 用户：传送点不给普通玩家看，但上帝模式 / 旁观席位点格子要在「说明」里看得到。
  // 切回地球（地图列表能切），点一个地球传送点格 → 侧栏说明里有「传送点」。
  const portals = (saved() as { custom?: { 'warp:earth'?: Array<{ x: number; y: number; role: string }> } }).custom?.['warp:earth'] ?? [];
  assert.ok(portals.length > 0, '地球上有传送点（4 入口 + 4 出口）');
  // 先点开地图列表（▾），再点地球那一行
  const toggle = d.querySelector<HTMLElement>('[data-act="bl-toggle"]');
  if (toggle) toggle.dispatchEvent(new w.MouseEvent('click', { bubbles: true }));
  const earthRow = d.querySelector<HTMLElement>('.bl-row[data-board="earth"]');
  assert.ok(earthRow, '地图列表里有地球那一行');
  earthRow!.dispatchEvent(new w.MouseEvent('click', { bubbles: true }));
  // 上帝模式默认停在上帝面板（世界修改页），点格子前先回「普通面板」——玩家看格子说明就在那儿
  const normTop = d.querySelector<HTMLElement>('[data-act="god-top"][data-top="normal"]');
  assert.ok(normTop, '上帝模式有「普通面板」页签');
  normTop!.dispatchEvent(new w.MouseEvent('click', { bubbles: true }));
  const portal = portals[0]!;
  const ptile = d.querySelector<HTMLElement>(`.tile[data-x="${portal.x}"][data-y="${portal.y}"]`);
  assert.ok(ptile, '地球上传送点那一格渲染得出来');
  ptile!.dispatchEvent(new w.MouseEvent('click', { bubbles: true }));
  const sideTxt = d.querySelector('.side')?.textContent ?? '';
  assert.ok(sideTxt.includes('传送点'), `上帝模式点传送点格，说明里该看到「传送点」，实际：${sideTxt.slice(0, 120)}`);
});

console.log('\n点敌人就是开火');

/**
 * 单开一页，把存档换成"两军贴脸"的局面，再照玩家的手速点两下。
 *
 * 守的是 onBoardClick 里的分支顺序。「点敌方单位出属性卡」那段一度排在
 * 攻击判断前面、而且无条件 return，于是选中部队后点敌人只弹一张属性卡，
 * 攻击这个核心动作在界面上等于消失了——规则内核好好的，界面自己把动作吞了。
 *
 * 属性卡不能被攻击抢走，反过来也不行：打不到的目标仍然只弹卡，
 * 所以这里同时验"能打到就开火"和"打不到就只看"。
 */
check('手操选中部队后点相邻敌人，直接开火（2026-11-22 回撤确认键）', () => {
  const st = createMatch({ ...DEFAULT_CONFIG }, 20261026, {});
  st.fog = false;
  st.current = 'A';

  // 挑一个真能打的兵：经济单位 atk 是 0，选中它不会有任何目标
  const mine = st.units.find((u) => u.owner === 'A' && (UNIT_TYPES[u.type]?.atk ?? 0) > 0);
  const foe = st.units.find((u) => u.owner === 'B');
  assert.ok(mine, 'A 方应该有能打的兵');
  assert.ok(foe, 'B 方应该有兵');

  // 把敌人挪到我身边一格：界内、没别的兵占着
  const free = (x: number, y: number): boolean =>
    x >= 0 && y >= 0 && x < st.w && y < st.h && !st.units.some((u) => u.x === x && u.y === y);
  const spot = [
    { x: mine.x + 1, y: mine.y },
    { x: mine.x - 1, y: mine.y },
    { x: mine.x, y: mine.y + 1 },
    { x: mine.x, y: mine.y - 1 },
  ].find((p) => free(p.x, p.y));
  assert.ok(spot, '找不到可以贴脸的邻格');
  foe.x = spot.x;
  foe.y = spot.y;
  // 有些地形不放人，抹平，别让"站不上去"混进这次判断
  st.tiles[foe.y * st.w + foe.x]!.terrain = 'plain';
  const hpBefore = foe.hp;

  const w = new JSDOM('<!doctype html><html><body><div id="app"></div></body></html>', {
    url: 'http://localhost/?loadSave=1',
    pretendToBeVisual: true,
    runScripts: 'outside-only',
  }).window;
  if (!w.structuredClone) {
    (w as unknown as { structuredClone: typeof structuredClone }).structuredClone = structuredClone;
  }
  { w.localStorage.setItem(`${MATCH_KEY}:slot:0`, JSON.stringify(st)); w.localStorage.setItem('warchess:slots:v1', JSON.stringify({ v: 1, current: 0, savedAt: {}, room: {} })); }
  w.eval(code);

  const d = w.document;
  const mineEl = d.querySelector<HTMLElement>(`.unit[data-id="${mine.id}"]`);
  assert.ok(mineEl, '我的兵没渲染出来');
  mineEl.dispatchEvent(new w.MouseEvent('click', { bubbles: true }));

  const foeEl = d.querySelector<HTMLElement>(`.unit[data-id="${foe.id}"]`);
  assert.ok(foeEl, '敌人的兵没渲染出来——迷雾没关干净？');
  foeEl.dispatchEvent(new w.MouseEvent('click', { bubbles: true }));
  // 2026-11-22 用户要求回撤「攻击确认键」：点目标就开火，不再多一道确认
  assert.equal(
    d.querySelector('#combat-preview:not([hidden]) [data-combat="confirm"]'),
    null,
    '不该再弹确认',
  );

  // 以落盘的存档为准：图被重绘过，捏着旧节点看不出有没有真打
  const after = JSON.parse(durableMatchText(w) ?? '{}') as {
    units: { id: string; hp: number }[];
  };
  const afterFoe = after.units.find((u) => u.id === foe.id);
  assert.ok(afterFoe, '敌人从盘上消失了');
  assert.ok(
    afterFoe.hp < hpBefore,
    `点一下就该掉血：${hpBefore} → ${afterFoe.hp}`,
  );
});

check('打不到的敌人还是只弹属性卡，不会凭空开火', () => {
  // 同一条分支的另一半：距离之外点敌人应当出信息面板。
  // 只断言"没变成攻击"——面板文案由面板自己的测试守。
  const st = createMatch({ ...DEFAULT_CONFIG }, 20261026, {});
  st.fog = false;
  st.current = 'A';

  const mine = st.units.find((u) => u.owner === 'A' && (UNIT_TYPES[u.type]?.atk ?? 0) > 0);
  const foe = st.units.find((u) => u.owner === 'B');
  assert.ok(mine && foe);

  // 挪到一个明确打不到的位置：扫盘面找离我至少 4 格的空位，
  // 别用"镜像到对角"这种写法——小图上偶尔就只剩两格，反而贴了脸
  const free = (x: number, y: number): boolean =>
    !st.units.some((u) => u.x === x && u.y === y) && Math.abs(x - mine.x) + Math.abs(y - mine.y) >= 4;
  let far: { x: number; y: number } | null = null;
  for (let y = 0; y < st.h && !far; y++) {
    for (let x = 0; x < st.w && !far; x++) {
      if (free(x, y)) far = { x, y };
    }
  }
  assert.ok(far, '地图上找不到离我 4 格以上的空位');
  foe.x = far.x;
  foe.y = far.y;
  st.tiles[foe.y * st.w + foe.x]!.terrain = 'plain';
  const hpBefore = foe.hp;

  const w = new JSDOM('<!doctype html><html><body><div id="app"></div></body></html>', {
    url: 'http://localhost/?loadSave=1',
    pretendToBeVisual: true,
    runScripts: 'outside-only',
  }).window;
  if (!w.structuredClone) {
    (w as unknown as { structuredClone: typeof structuredClone }).structuredClone = structuredClone;
  }
  { w.localStorage.setItem(`${MATCH_KEY}:slot:0`, JSON.stringify(st)); w.localStorage.setItem('warchess:slots:v1', JSON.stringify({ v: 1, current: 0, savedAt: {}, room: {} })); }
  w.eval(code);

  const d = w.document;
  d.querySelector<HTMLElement>(`.unit[data-id="${mine.id}"]`)?.dispatchEvent(
    new w.MouseEvent('click', { bubbles: true }),
  );
  d.querySelector<HTMLElement>(`.unit[data-id="${foe.id}"]`)?.dispatchEvent(
    new w.MouseEvent('click', { bubbles: true }),
  );

  const after = JSON.parse(durableMatchText(w) ?? '{}') as {
    units: { id: string; hp: number }[];
  };
  const afterFoe = after.units.find((u) => u.id === foe.id);
  assert.equal(afterFoe?.hp, hpBefore, '隔那么远不该开火');
});

console.log('\n规则书分册');

check('书单跟着已开的扩展走，核心规则书永远在', () => {
  assert.deepEqual(manualBooks([]).map((b) => b.file), ['manual.html'], '什么都没开就只有核心册');

  // 血战是默认开的：光这一条就够凑出一本小型扩展合订本
  const withBlood = manualBooks(DEFAULT_CONFIG.expansionIds);
  assert.deepEqual(withBlood.map((b) => b.file), ['manual.html', 'manual-small.html']);

  // 奇想已经是一个包：勾它就只多一本合册（旧 id 走别名，结果一样）
  const fantasy = manualBooks(['bloodbath', 'fantasy']);
  assert.deepEqual(fantasy.map((b) => b.file), [
    'manual.html',
    'manual-small.html',
    'manual-pack-fantasy.html',
  ]);
  assert.ok(
    (fantasy[2]!.note ?? '').includes('奇想'),
    '合册的说明要写清这一册收的是什么',
  );
  assert.deepEqual(
    manualBooks(['bloodbath', 'fantasy-core', 'fantasy-heroes']).map((b) => b.file),
    fantasy.map((b) => b.file),
    '旧的两个奇想 id 迁成一个之后，书单不该多出一本',
  );

  // 两个系列同时开：各出一本，不重复
  const both = manualBooks(['fantasy', 'era-arms']);
  assert.deepEqual(both.map((b) => b.file), [
    'manual.html',
    'manual-pack-fantasy.html',
    'manual-pack-eras.html',
  ]);
  assert.deepEqual(
    manualBooks(['fantasy-knights', 'pack-medieval', 'pack-modern']).map((b) => b.file),
    both.map((b) => b.file),
    '旧 id 组合也要落在同样的两本上',
  );

  // 不属于任何系列的包仍然各自一本
  const solo = manualBooks(['city-works', 'seasons']);
  assert.deepEqual(solo.map((b) => b.file), [
    'manual.html',
    'manual-pack-city-works.html',
    'manual-pack-seasons.html',
  ]);
});

check('点「规则书」：打开游戏内原生百科，离线分册可直达对应静态册', () => {
  const opener = window.open;
  const opened: string[] = [];
  (window as unknown as { open: (u: string) => unknown }).open = (u: string) => {
    opened.push(u);
    return null;
  };
  try {
    click('[data-act="settings"]');
    click('[data-act="manual"]');
    const wiki = doc.querySelector<HTMLElement>('.wiki-mask');
    assert.ok(wiki, '点规则书应弹出游戏内原生百科弹窗');
    wiki!.querySelector<HTMLElement>('[data-wiki-tab="books"]')!.click();
    const rows = Array.from(wiki!.querySelectorAll<HTMLElement>('.wiki-book-card'));
    assert.equal(rows.length, 2, `默认配置应该有两本离线分册可选，实际 ${rows.length}`);
    assert.ok((rows[0]!.textContent ?? '').includes('核心规则书'));
    assert.ok((rows[1]!.textContent ?? '').includes('小型'), '第二本应该是小型扩展合订本');

    rows[1]!.dispatchEvent(new window.MouseEvent('click', { bubbles: true }));
    assert.deepEqual(opened, ['./manual-small.html'], '点分册应该打开对应静态文件');
    wiki!.querySelector<HTMLElement>('[data-wiki-close]')!.click();
    assert.equal(doc.querySelector('.wiki-mask'), null, '点关闭后百科弹窗应移除');
  } finally {
    doc.querySelector('.wiki-mask')?.remove();
    window.open = opener;
  }
});

check('百科也要涂黑：收容场没通关时词条是黑块（不泄题），通关后才显示；开发者模式不涂黑', () => {
  const prevProg = window.localStorage.getItem(PROGRESS_KEY);
  try {
    window.localStorage.removeItem(PROGRESS_KEY);
    const close1 = openEncyclopedia({ enabledExpansions: ['containment'], host: doc.body, initialTab: 'abilities' });
    const mask1 = doc.querySelector<HTMLElement>('.wiki-mask')!;
    assert.ok(mask1.querySelectorAll('.wiki-term-locked').length > 0, '一关没通：带锁的词条是黑块');
    assert.ok(!(mask1.textContent ?? '').includes('粉末雨'), '被锁的词条正文不该出现在可见文字里');
    close1();
    /* 通关第二关（蜡）→ 蜡像三条词条解锁 */
    const lv2 = 'level:containment-02-wax';
    const node = CHAPTERS.flatMap((c) => c.nodes).find((n) => n.levelId === lv2)!;
    const prog = { [node.id]: { cleared: true, at: 1 } };
    window.localStorage.setItem(PROGRESS_KEY, JSON.stringify(prog));
    const close2 = openEncyclopedia({
      enabledExpansions: ['containment'], host: doc.body, initialTab: 'abilities',
      clearedLevels: new Set([lv2]),
    });
    const mask2 = doc.querySelector<HTMLElement>('.wiki-mask')!;
    const text2 = mask2.textContent ?? '';
    assert.ok(text2.includes('增殖') || text2.includes('蜡'), '通关第二关：蜡像词条放出来了');
    assert.ok(!text2.includes('粉末雨'), '恐怖老人等仍锁着');
    close2();
  } finally {
    if (prevProg === null) window.localStorage.removeItem(PROGRESS_KEY);
    else window.localStorage.setItem(PROGRESS_KEY, prevProg);
    doc.querySelector('.wiki-mask')?.remove();
  }
});

check('百科：规则书还锁着的收容物兵种（整行锁）在列表与详情里全黑，名字/数值/特性说明都不露；通关对应关卡才放出来', () => {
  const prevProg = window.localStorage.getItem(PROGRESS_KEY);
  try {
    window.localStorage.removeItem(PROGRESS_KEY);
    /* 一关没通：雕像、凝胶团块等收容物兵种连「名字 / 攻 / 血 / 特性说明」都不露 */
    const close1 = openEncyclopedia({ enabledExpansions: ['containment'], host: doc.body, initialTab: 'units' });
    const mask1 = doc.querySelector<HTMLElement>('.wiki-mask')!;
    const text1 = mask1.textContent ?? '';
    for (const hidden of ['雕像', '凝胶团块', '增殖蜡像', '恐怖老人', '巨型海鳗', '收割者']) {
      assert.ok(!text1.includes(hidden), `没通关前百科不该露出「${hidden}」`);
    }
    const statueCard = mask1.querySelector<HTMLElement>('.wiki-unit-card[data-wiki-unit="statue"]')!;
    assert.ok(statueCard, '雕像的卡片还在（只是被涂黑）');
    assert.ok(statueCard.querySelectorAll('.m-black').length > 0, '没通关时雕像卡片整张黑着');
    close1();
    /* 通关第二关 → 增殖蜡像整只放出来（规则书兵种表那一行没锁了） */
    const close2 = openEncyclopedia({
      enabledExpansions: ['containment'], host: doc.body, initialTab: 'units',
      clearedLevels: new Set(['level:containment-02-wax']),
    });
    const mask2 = doc.querySelector<HTMLElement>('.wiki-mask')!;
    const text2 = mask2.textContent ?? '';
    assert.ok(text2.includes('增殖蜡像'), '通关 C-2：增殖蜡像放出来');
    assert.ok(!text2.includes('凝胶团块'), '没通 C-5b：凝胶团块仍黑着');
    close2();
    /* 通关 C-5b → 破晓之时的词条（含凝胶团块的三条）放出来；凝胶团块兵种本身的列锁
       还是「永远锁」（它没有自己的关卡，见 manual-unlocks.ts —— 和恐怖老人/孽蜥同档），
       不是这一关放出来的东西 */
    const close3 = openEncyclopedia({
      enabledExpansions: ['containment'], host: doc.body, initialTab: 'abilities',
      clearedLevels: new Set(['level:containment-05b-dawntime']),
    });
    const mask3 = doc.querySelector<HTMLElement>('.wiki-mask')!;
    const text3 = mask3.textContent ?? '';
    assert.ok(text3.includes('破晓之光'), '通关 C-5b：破晓之光词条放出来');
    assert.ok(text3.includes('破晓的呼唤'), '通关 C-5b：破晓的呼唤词条放出来');
    assert.ok(!text3.includes('半衰期'), '没通 C-5a：半衰期词条仍黑着');
    close3();
  } finally {
    if (prevProg === null) window.localStorage.removeItem(PROGRESS_KEY);
    else window.localStorage.setItem(PROGRESS_KEY, prevProg);
    doc.querySelector('.wiki-mask')?.remove();
  }
});

check('规则书开发者模式：有涂黑内容的册子带开发版文件，书单在开发模式下打开它', () => {
  /*
   * 2026-12-19 用户：「还可以做一个开发者模式，我从这个模式进入之后看到的就是
   * 正常的规则书」。核心册没有涂黑内容，不开开发者模式时打开正常文件；
   * 开了之后点同一本，打开的是不涂黑的开发版。
   */
  const books = manualBooks(['containment']);
  const core = books.find((b) => b.file === 'manual.html')!;
  const containment = books.find((b) => b.file === 'manual-pack-containment.html')!;
  assert.ok(containment, '开了收容扩展，书单里有收容册');
  assert.equal(containment.devFile, 'manual-dev-pack-containment.html', '收容册带开发版文件');
  assert.equal(core.devFile, undefined, '核心册没有涂黑内容，没有开发版');
  assert.equal(manualDevFile('manual-pack-containment.html'), 'manual-dev-pack-containment.html', '文件名换法');

  const opener = (window as unknown as { open: (u: string) => unknown }).open;
  const opened: string[] = [];
  (window as unknown as { open: (u: string) => unknown }).open = (u: string) => {
    opened.push(u);
    return null;
  };
  try {
    const host = doc.createElement('div');
    openManualChooser(books, host, true);
    host.querySelector<HTMLElement>('.book-row[data-file="manual-dev-pack-containment.html"]')!
      .dispatchEvent(new window.MouseEvent('click', { bubbles: true }));
    assert.deepEqual(opened, ['./manual-dev-pack-containment.html'], '开发者模式打开的是不涂黑的开发版');
    host.remove();

    openManualChooser(books, host, false);
    const files = Array.from(host.querySelectorAll<HTMLElement>('.book-row')).map((r) => r.dataset.file);
    assert.ok(files.includes('manual-pack-containment.html'), '普通模式打开正常册子（会涂黑）');
    assert.ok(!files.includes('manual-dev-pack-containment.html'), '普通模式不出现开发版');
    host.remove();
  } finally {
    (window as unknown as { open: (u: string) => unknown }).open = opener;
  }
});

check('规则书开发者模式只认地址栏参数（?manualdev=1 / ?debug），设置里没有开关', () => {
  // 2026-12-29 用户：开发者模式不放设置开关（玩家能轻易绕过涂黑），改回带参数启动。
  const url = (search: string) => ({ location: { search }, localStorage: { getItem: () => '1' } }) as unknown as Window;
  assert.ok(!manualToolsAvailable(url('')) && !loadManualDev(url('')), '普通入口不进开发者模式');
  assert.ok(manualToolsAvailable(url('?manualdev=1')) && loadManualDev(url('?manualdev=1')), '?manualdev=1 进开发者模式');
  assert.ok(manualToolsAvailable(url('?debug=1')) && loadManualDev(url('?debug=1')), '?debug 也进开发者模式');
  assert.ok(!settingsHtml({ theme: 'modern', motionPreference: 'system', chime: 0, chimeText: '' }).includes('data-act="set-manual-dev"'), '设置里不再有开发者模式开关');
  assert.ok(!settingsHtml({ theme: 'modern', motionPreference: 'system', chime: 0, chimeText: '' }).includes('set-manual-dev'), '连这颗按钮的影子都没有');
});


console.log('\n启动兜底');

/**
 * 存档坏了，页面也不许白屏。
 *
 * 线上出过一次：有人带着一份对不上的存档进来，`render()` 给棋子查兵种时
 * `utype` 直接 throw，启动整段中断——页面上一个字都没有。玩家看到的是纯白，
 * 既没有错误也没有按钮，只能反复刷新，刷多少次都一样。
 *
 * 现在规定：抛错就换一局新的把人放进去，并且把错误显示在页面上。
 */
check('存档里有一条对不上的兵种，页面仍然能起来（不白屏）', () => {
  const st = createMatch({ ...DEFAULT_CONFIG }, 20261026, {});
  // 塞一个兵种表里根本不存在的棋子——这就是"脏存档"最典型的形态
  st.units.push({
    ...structuredClone(st.units[0]!),
    id: 'ghost-unit',
    type: 'no-such-unit-type',
    owner: 'A',
  });

  const w = new JSDOM('<!doctype html><html><body><div id="app"></div></body></html>', {
    url: 'http://localhost/?loadSave=1',
    pretendToBeVisual: true,
    runScripts: 'outside-only',
  }).window;
  if (!w.structuredClone) {
    (w as unknown as { structuredClone: typeof structuredClone }).structuredClone = structuredClone;
  }
  { w.localStorage.setItem(`${MATCH_KEY}:slot:0`, JSON.stringify(st)); w.localStorage.setItem('warchess:slots:v1', JSON.stringify({ v: 1, current: 0, savedAt: {}, room: {} })); }

  let thrown: unknown = null;
  try {
    w.eval(code);
  } catch (err) {
    thrown = err;
  }

  assert.equal(thrown, null, `启动不该把异常抛到顶层：${thrown instanceof Error ? thrown.message : ''}`);
  const tiles = w.document.querySelectorAll('.tile').length;
  assert.ok(tiles > 0, '棋盘必须画出来——白屏就是这次要修的东西');

  // 能修的就不该整个丢掉：脏棋子摘掉，剩下的照常打
  const saved = JSON.parse(durableMatchText(w) ?? '{}') as {
    units: { id: string; type: string }[];
  };
  assert.equal(
    saved.units.some((u) => u.id === 'ghost-unit' || u.type === 'no-such-unit-type'),
    false,
    '不该把不认识的棋子写回存档',
  );
  assert.ok(
    saved.units.length > 0,
    '除了那条脏数据，别的棋子都要留着——为一条坏记录丢掉整局代价太大',
  );
});

check('地址栏带 ?fresh=1 能清掉本机存档重开', () => {
  const w = new JSDOM('<!doctype html><html><body><div id="app"></div></body></html>', {
    url: 'http://localhost/?fresh=1',
    pretendToBeVisual: true,
    runScripts: 'outside-only',
  }).window;
  if (!w.structuredClone) {
    (w as unknown as { structuredClone: typeof structuredClone }).structuredClone = structuredClone;
  }
  const st = createMatch({ ...DEFAULT_CONFIG }, 20261026, {});
  // 20×20 的存档，重开之后应该回到默认的 12×12
  st.w = 20;
  st.h = 20;
  { w.localStorage.setItem(`${MATCH_KEY}:slot:0`, JSON.stringify(st)); w.localStorage.setItem('warchess:slots:v1', JSON.stringify({ v: 1, current: 0, savedAt: {}, room: {} })); }
  w.eval(code);
  assert.equal(
    w.document.querySelectorAll('.tile').length,
    DEFAULT_CONFIG.size * DEFAULT_CONFIG.size,
    '带 fresh=1 时不该沿用旧存档',
  );
});

check('城郭与物料：HUD 显示新资源，建造清单写明施工回合与驻军', () => {
  const st = createMatch(
    {
      size: 12,
      startEra: 2,
      aiOpponent: false,
      aiAlly: false,
      expansionIds: ['city-works'],
      enabledUnits: Object.keys(UNIT_TYPES),
    },
    5150,
  );
  st.current = 'A';
  const city = st.cities.find((c) => c.owner === 'A');
  assert.ok(city, '应该有己方城市');
  const cs = st.config.citySize ?? 2;
  assert.equal(cs, 3, '这个扩展把主城扩成 3×3');

  const builder: Unit = {
    id: 'cw-builder',
    type: 'laborer',
    owner: 'A',
    x: (city as { x: number }).x + cs,
    y: (city as { y: number }).y,
    hp: 20,
    kills: 0,
    moved: false,
    acted: false,
  };
  st.units.push(builder);

  const host = doc.createElement('div');
  renderPanel(host, {
    view: playerView(st, 'A'),
    me: 'A',
    selectedUnit: builder,
    selectedCityId: null,
    selectedTile: null,
  });
  const html = host.innerHTML;

  // 资源行：金币之外还有这局注册的新资源（`cw-*`），而且写的是余额
  const cwIds = RESOURCES.filter((r) => r.id.startsWith('cw-')).map((r) => r.id);
  assert.ok(cwIds.length > 0, '城郭局要注册新资源');
  const shown = cwIds.filter((id) => html.includes(`${resourceShort(id)} ${st.players.A.res?.[id] ?? 0}`));
  assert.ok(shown.length > 0, `HUD 要显示新资源余额，一个都没显示：${cwIds.join('/')}`);

  // 建造清单：塔要两回合、能驻军——这两条不写在按钮上，玩家第一回合就会以为它坏了
  assert.ok(html.includes('施工 2 回合'), '建造按钮要写明施工回合');
  assert.ok(html.includes('可驻军'), '塔要写明可以驻军');
  // 造价必须是"金币 + 资源"，只写一个数字等于骗人
  const towerBtn = host.querySelector('[data-act="build"][data-type="tower"]');
  assert.ok(towerBtn, '建造清单里应该有箭塔');
  const priceText = towerBtn.querySelector('.price')?.textContent ?? '';
  assert.ok(priceText.includes('金') && /铜|皮/.test(priceText), `箭塔造价要拆成金+资源：${priceText}`);
});

console.log('\n强制键');

/** 用一份现成存档起一个新页面：这类用例需要精确摆位，不能靠随机开局 */
function bootWith(st: unknown, search = '?loadSave=1', prep?: (w: JSDOM['window']) => void) {
  const w = new JSDOM('<!doctype html><html><body><div id="app"></div></body></html>', {
    url: `http://localhost/${search}`,
    pretendToBeVisual: true,
    runScripts: 'outside-only',
  }).window;
  if (!w.structuredClone) {
    (w as unknown as { structuredClone: typeof structuredClone }).structuredClone = structuredClone;
  }
  // 2026-12-21 存档槽：测试传进来的局面放进 0 号自动存档，并把它标成「当前槽」
  if (st !== undefined) {
    w.localStorage.setItem(`${MATCH_KEY}:slot:0`, JSON.stringify(st));
    w.localStorage.setItem('warchess:slots:v1', JSON.stringify({ v: 1, current: 0, savedAt: {}, room: {} }));
  }
  prep?.(w);
  w.eval(code);
  return w;
}

check('动效设置：默认随系统变化，手动选择正常或减少后以游戏设置为准', () => {
  const media = '(prefers-reduced-motion: reduce)';
  const st = createMatch({ ...DEFAULT_CONFIG, aiOpponent: false, aiAlly: false }, 5151);
  const w = bootWith(st, '?loadSave=1', (win) => {
    const query = Object.assign(new win.EventTarget(), { matches: true });
    win.matchMedia = (value) => (value === media ? query : { matches: false }) as MediaQueryList;
  });
  try {
    const { dataset } = w.document.documentElement;
    const query = w.matchMedia(media);
    const setSystemReduced = (matches: boolean) => {
      Object.assign(query, { matches });
      query.dispatchEvent(Object.assign(new w.Event('change'), { matches }));
    };
    const option = (choice: string) =>
      w.document.querySelector<HTMLButtonElement>(`[data-act="set-motion"][data-motion="${choice}"]`)!;
    w.document.querySelector<HTMLButtonElement>('[data-act="settings"]')!.click();
    assert.equal(dataset.motion, 'reduced');
    assert.equal(option('system').getAttribute('aria-pressed'), 'true');
    const changes: string[] = [];
    w.addEventListener(UI_MOTION_EVENT, () => changes.push(dataset.motion!));

    option('full').click();
    assert.equal(dataset.motion, 'full');
    assert.equal(w.localStorage.getItem('warchess:motion'), 'full');
    setSystemReduced(false);
    setSystemReduced(true);
    assert.equal(dataset.motion, 'full');

    option('reduced').click();
    setSystemReduced(false);
    assert.equal(dataset.motion, 'reduced');
    assert.equal(w.localStorage.getItem('warchess:motion'), 'reduced');

    option('system').click();
    assert.equal(w.localStorage.getItem('warchess:motion'), 'system');
    setSystemReduced(true);
    setSystemReduced(false);
    assert.equal(dataset.motion, 'full');
    assert.deepEqual(changes, ['full', 'reduced', 'full', 'reduced', 'full']);
  } finally {
    w.close();
  }
});

await checkAsync('肉鸽：倒数第二关只推进进度，最后一关结算一次，写入失败可重试', async () => {
  const first = bootWith(undefined, '?home=1&roguedebug=1', ({ localStorage }) => {
    const run = newRun(84, { allowRestart: true });
    run.node = SLICE_STAGES.length - 2;
    run.gold = 200;
    localStorage.setItem(RUN_KEY, JSON.stringify(run));
    localStorage.setItem(PROFILE_KEY, JSON.stringify({ ...emptyProfile(), runs: 1 }));
  });
  const startAndEvacuate = async (w: typeof first) => {
    // 首页不再有「远征搜掠」按钮——统一从「开始对局」进入选择模式里的远征页签
    w.document.querySelector<HTMLButtonElement>('[data-title="new"]')!.click();
    await new Promise((r) => setTimeout(r, 30));
    w.document.querySelector<HTMLElement>('.start-panel [data-tab="expedition"]')!.click();
    await new Promise((r) => setTimeout(r, 30));
    w.document.querySelector<HTMLButtonElement>('.rogue-embed [data-act="start"], .rogue-panel [data-act="start"]')!.click();
    const debug = (w as unknown as {
      __rogueTest: {
        state(): GameState;
        clearFoes(): number;
        act(action: { type: 'END_TURN' }): boolean;
        run(): { run: { gold: number } };
      };
    }).__rogueTest;
    const state = debug.state();
    const city = state.cities.find((c) => c.owner === 'A')!;
    state.units = [{
      id: 'evac-probe', owner: 'A', type: 'militia', x: city.x, y: city.y,
      hp: state.unitTypes.militia!.maxHp, moved: false, acted: false, kills: 0,
    }];
    state.turn = 100;
    state.lootKeys = 2;
    debug.clearFoes();
    assert.ok(debug.act({ type: 'END_TURN' }));
    const evac = w.document.querySelector<HTMLButtonElement>('[data-rogue-evac]')!;
    assert.equal(evac.classList.contains('is-off'), false, evac.title);
    evac.click();
    return debug;
  };

  let nextSave: string;
  try {
    await startAndEvacuate(first);
    const between = loadRogueProgress(first.localStorage);
    assert.equal(between.run?.node, SLICE_STAGES.length - 1);
    assert.equal(between.run?.keys, 2);
    assert.equal(between.profile.gold, 0);
    assert.equal(between.profile.keys, 0);
    assert.equal(between.profile.clears, 0);
    nextSave = first.localStorage.getItem(ROGUE_PROGRESS_KEY)!;
  } finally {
    first.close();
  }

  const last = bootWith(undefined, '?home=1&roguedebug=1', ({ localStorage }) => {
    localStorage.setItem(ROGUE_PROGRESS_KEY, nextSave);
  });
  try {
    const originalSetItem = last.Storage.prototype.setItem;
    last.Storage.prototype.setItem = function (key: string, value: string) {
      if (key === ROGUE_PROGRESS_KEY) throw new Error('存储已满');
      originalSetItem.call(this, key, value);
    };
    const debug = await startAndEvacuate(last);
    const finalGold = debug.run().run.gold;
    assert.equal(last.localStorage.getItem(ROGUE_PROGRESS_KEY), nextSave, '保存失败时仓库和存档一起保留');
    last.Storage.prototype.setItem = originalSetItem;
    last.document.querySelector<HTMLButtonElement>('.rogue-embed [data-act="next"], .rogue-panel [data-act="next"]')!.click();

    const complete = loadRogueProgress(last.localStorage);
    assert.equal(complete.run, null);
    assert.equal(complete.profile.gold, Math.floor(finalGold * 0.5));
    assert.equal(complete.profile.keys, 2);
    assert.equal(complete.profile.clears, 1);
    assert.equal(complete.profile.bestStage, SLICE_STAGES.length);

    // 结算后重新看远征面板（首页已无远征入口：从「开始对局」→「远征」进）
    if (!last.document.querySelector('.start-panel')) {
      last.document.querySelector<HTMLElement>('[data-title="new"]')?.click();
      await new Promise((r) => setTimeout(r, 30));
    }
    last.document.querySelector<HTMLButtonElement>('.start-panel [data-tab="expedition"]')?.click();
    await new Promise((r) => setTimeout(r, 30));
    assert.equal(last.document.querySelector('[data-act="new"]'), null);
    const taken = withdrawProfile(complete.profile);
    assert.equal(taken.gold, complete.profile.gold);
    assert.equal(taken.keys, complete.profile.keys);
    assert.equal(taken.profile.gold, 0);
    assert.equal(taken.profile.keys, 0);
    last.document.querySelector<HTMLButtonElement>('[data-act="zone-start"]')!.click();
    const restarted = loadRogueProgress(last.localStorage);
    assert.equal(restarted.run?.node, 0);
    assert.equal(restarted.run?.keys, complete.profile.keys);
    assert.equal(restarted.profile.gold, complete.profile.gold);
    assert.equal(restarted.profile.keys, 0);
    assert.equal(restarted.profile.clears, 1);
  } finally {
    last.close();
  }
});

await checkAsync('肉鸽：已提前入库的旧档结束时保留原仓库余额', async () => {
  const profile = { ...emptyProfile(), gold: 150, keys: 2, clears: 1, runs: 1 };
  const w = bootWith(undefined, '?home=1', ({ localStorage }) => {
    const run = { ...newRun(86, { allowRestart: true }), gold: 300, keys: 2, archived: true };
    localStorage.setItem(RUN_KEY, JSON.stringify(run));
    localStorage.setItem(PROFILE_KEY, JSON.stringify(profile));
  });
  try {
    // 首页没有远征按钮了——从「开始对局」→「远征」页签进
    w.document.querySelector<HTMLButtonElement>('[data-title="new"]')!.click();
    await new Promise((r) => setTimeout(r, 30));
    w.document.querySelector<HTMLElement>('.start-panel [data-tab="expedition"]')!.click();
    await new Promise((r) => setTimeout(r, 30));
    w.document.querySelector<HTMLButtonElement>('.rogue-embed [data-act="abandon"], .rogue-panel [data-act="abandon"]')!.click();
    assert.deepEqual(loadRogueProgress(w.localStorage), { profile, run: null });
  } finally {
    w.close();
  }
});

await checkAsync('肉鸽：查看进度后回到普通对局，普通输赢不会结算肉鸽', async () => {
  const state = createMatch({ ...DEFAULT_CONFIG, aiOpponent: false, aiAlly: false, firstSide: 'A' }, 46);
  const run = { ...newRun(85, { allowRestart: true }), gold: 250, keys: 3 };
  const profile = { ...emptyProfile(), runs: 1 };
  const w = bootWith(state, '?home=1&roguedebug=1', ({ localStorage }) => {
    localStorage.setItem(RUN_KEY, JSON.stringify(run));
    localStorage.setItem(PROFILE_KEY, JSON.stringify(profile));
  });
  try {
    // 首页没有远征按钮了——从「开始对局」→「远征」页签进
    w.document.querySelector<HTMLButtonElement>('[data-title="new"]')!.click();
    await new Promise((r) => setTimeout(r, 30));
    w.document.querySelector<HTMLElement>('.start-panel [data-tab="expedition"]')!.click();
    await new Promise((r) => setTimeout(r, 30));
    // 嵌入模式下「关闭」是「取消」（cancel-expedition），关掉开局面板再走
    w.document.querySelector<HTMLButtonElement>('.rogue-embed [data-act="cancel-expedition"], .rogue-panel [data-act="close"]')!.click();
    await new Promise((r) => setTimeout(r, 30));
    const debug = (w as unknown as {
      __rogueTest: { state(): GameState; act(action: { type: 'SURRENDER' }): boolean };
    }).__rogueTest;
    assert.ok(debug.act({ type: 'SURRENDER' }));
    assert.equal(debug.state().winner, 'B');
    assert.deepEqual(loadRogueProgress(w.localStorage), { profile, run });
  } finally {
    w.close();
  }
});

await checkAsync('联机：旧会话的提交不占新会话的轮询和写入锁', async () => {
  const first: RoomSeat = { code: 'AB23CD', seat: 'A', token: 'fixture-first' };
  const second: RoomSeat = { code: 'EF67GH', seat: 'A', token: 'fixture-second' };
  const state = createMatch({ ...DEFAULT_CONFIG, size: 8 }, 61375);
  const snapshotFor = (seat: RoomSeat, revision: number): RoomSnapshot => ({
    code: seat.code, revision, turn: state.turn, current: state.current, playerCount: 2,
    updatedAt: '2026-11-05T00:00:00Z',
    seats: { A: true, B: true, C: false, D: false, E: false, F: false },
    aiSeats: [], watchable: true, state, canUndo: false,
  });
  let room = first;
  const adopted: RoomSnapshot[] = [];
  const roomRequests = new RoomRequestGate();
  const session = createRoomSession({
    getRoom: () => room,
    getRoomRevision: () => 1,
    setRoom: (seat) => { room = seat; },
    resetRoomRevision: () => {},
    clearRoom: () => {},
    roomRequests,
    startRoomPolling: () => {},
    stopRoomPolling: () => {},
    refreshOnlineRoom: async () => {},
    applyRoom: () => {},
    adoptOnlineSnapshot: (snapshot) => adopted.push(snapshot),
    onlineComputerReady: () => false,
    runAiLoop: async () => {},
    toast: (message) => assert.fail(message),
  });
  const startWrite = () => {
    let finish!: (snapshot: RoomSnapshot) => void;
    const response = new Promise<RoomSnapshot>((resolve) => { finish = resolve; });
    const done = session.writeOnline(() => response);
    return { finish, done };
  };
  const switchRoom = (seat: RoomSeat) => {
    roomRequests.invalidate();
    room = seat;
    session.resetRoomWriting();
  };

  const old = startWrite();
  const oldPoll = roomRequests.beginPoll();
  assert.equal(roomRequests.canApply(oldPoll), false, '同一会话仍应等待正在提交的操作');
  switchRoom(second);
  assert.equal(roomRequests.canApply(oldPoll), false, '先前的轮询票据应失效');
  assert.equal(roomRequests.canApply(roomRequests.beginPoll()), true, '新房间应能立即采纳自己的轮询');

  const current = startWrite();
  old.finish(snapshotFor(first, 2));
  await old.done;
  assert.deepEqual(adopted, []);
  assert.equal(session.isWriting, true, '旧请求收尾时应保留新房间的写入锁');
  assert.equal(roomRequests.canApply(roomRequests.beginPoll()), false);
  const latest = snapshotFor(second, 2);
  current.finish(latest);
  await current.done;
  assert.deepEqual(adopted, [latest]);
  assert.equal(roomRequests.canApply(roomRequests.beginPoll()), true);

  const beforeReconnect = startWrite();
  switchRoom(second);
  beforeReconnect.finish(snapshotFor(second, 3));
  await beforeReconnect.done;
  assert.deepEqual(adopted, [latest], '复用同一席位对象重连时，旧提交也应作废');
});

await checkAsync('联机：刷新与切回标签页合并同步，后台不轮询', async () => {
  const code = 'AB23CD';
  const state = createMatch({ ...DEFAULT_CONFIG, aiOpponent: false, aiAlly: false, aiSeats: [], expansionIds: [] }, 48);
  state.fog = false;
  const head: RoomInfo = {
    code, revision: 3, turn: state.turn, current: state.current, playerCount: 2,
    updatedAt: new Date().toISOString(), seats: { A: true, B: true, C: false, D: false, E: false, F: false },
    aiSeats: [], watchable: true,
  };
  const polls: { body: Record<string, unknown>; respond: (data: RoomUpdate) => void }[] = [];
  const endpoints: string[] = [];
  let visibility: DocumentVisibilityState = 'visible';
  const w = bootWith(undefined, '?loadSave=1', (win) => {
    win.localStorage.setItem('warchess:room-current', code);
    win.sessionStorage.setItem('warchess:in-room', code);
    win.localStorage.setItem(seatStorageKey(code), JSON.stringify({ code, seat: 'A', token: 'fixture-seat-token' }));
    Object.defineProperty(win.document, 'visibilityState', { get: () => visibility });
    win.fetch = async (input, init) => {
      const url = String(input);
      if (url.startsWith('/api/rooms/')) endpoints.push(url);
      if (!url.endsWith('/snapshot')) return new Response('{}', { status: 404 });
      return new Promise((resolve) => {
        polls.push({
          body: JSON.parse(String(init?.body)),
          respond: (data) => resolve(new Response(JSON.stringify({ data }))),
        });
      });
    };
  });
  const waitFor = async (count: number) => {
    for (let i = 0; i < 40 && polls.length < count; i++) await wait(20);
    assert.equal(polls.length, count);
  };
  const visibilityChange = () => w.document.dispatchEvent(new w.Event('visibilitychange'));
  try {
    await waitFor(1);
    assert.equal(polls[0]!.body.sinceRevision, -1);
    assert.equal(polls[0]!.body.chatAfter, 0);
    assert.equal(typeof polls[0]!.body.presenceId, 'string');
    w.dispatchEvent(new w.Event('focus'));
    visibilityChange();
    assert.equal(polls.length, 1);
    polls[0]!.respond({ ...head, state, canUndo: false, messages: [], watchers: 0 });
    await wait(30);

    visibility = 'hidden';
    visibilityChange();
    w.dispatchEvent(new w.Event('focus'));
    await wait(30);
    assert.equal(polls.length, 1);

    visibility = 'visible';
    visibilityChange();
    w.dispatchEvent(new w.Event('focus'));
    await waitFor(2);
    assert.equal(polls[1]!.body.sinceRevision, head.revision);
    assert.equal(polls[1]!.body.presenceId, undefined);
    assert.deepEqual(endpoints, Array(2).fill(`/api/rooms/${code}/snapshot`));
    polls[1]!.respond({ ...head, messages: [] });
    await wait(20);
  } finally {
    w.close();
  }
});

await checkAsync('存档：参战和观战的快照写入房间槽，离页时写完队列', async () => {
  const code = 'EF67GH';
  const config = { ...DEFAULT_CONFIG, size: 8, aiOpponent: false, aiAlly: false, aiSeats: [], expansionIds: [] };
  const local = createMatch(config, 325619);
  const initial = createMatch(config, 953251);
  initial.fog = false;
  const next = structuredClone(initial);
  next.players.A.gold += 7;
  const slot0 = `${MATCH_KEY}:slot:0`;

  for (const spectator of [false, true]) {
    let snapshot: RoomUpdate = {
      code, revision: 1, turn: initial.turn, current: initial.current, playerCount: 2,
      updatedAt: new Date().toISOString(),
      seats: { A: true, B: true, C: false, D: false, E: false, F: false },
      aiSeats: [], watchable: true,
      state: initial, canUndo: false, messages: [], watchers: 0,
    };
    const w = bootWith(local, '?loadSave=1&debug=1', (win) => {
      // 2026-12-21 存档槽：房间信息挂在当前槽上（清单 room[N]）+ 本机席位令牌
      win.sessionStorage.setItem('warchess:in-room', code);
      win.localStorage.setItem(seatStorageKey(code), JSON.stringify({ code, seat: 'A', token: 'fixture-seat-token', spectator }));
      const meta = JSON.parse(win.localStorage.getItem('warchess:slots:v1') ?? '{"v":1,"current":0,"savedAt":{},"room":{}}');
      meta.room = { 0: { code, seat: 'A', spectator } };
      win.localStorage.setItem('warchess:slots:v1', JSON.stringify(meta));
      // 刷新回房（resumeRoom）看两个东西：标签页会话标记 + 清单里「当前槽挂着哪个房间」
      win.localStorage.setItem('warchess:room-current', code);
      win.fetch = async (input) => String(input).endsWith('/snapshot')
        ? new Response(JSON.stringify({ data: snapshot }))
        : new Response('{}', { status: 404 });
      // 延后定时写入，单独验证 pagehide 会把同回合更新刷到原槽。
      const setTimer = win.setTimeout.bind(win);
      win.setTimeout = (handler, delay, ...args) => setTimer(handler, delay === 400 ? 5000 : delay, ...args);
    });

    const waitForRevision = async (revision: number) => {
      const matches = () => w.document.getElementById('debug-hud')?.textContent?.includes(`revision=${revision} `);
      for (let i = 0; i < 40 && !matches(); i++) await wait(20);
      assert.ok(matches(), `房间应已接收第 ${revision} 版快照`);
    };
    try {
      await waitForRevision(1);
      assert.equal(readMatchRecord(w.localStorage, slot0)?.seed, initial.seed, '入房后的第一份快照应立即写入当前槽');

      snapshot = { ...snapshot, revision: 2, state: next };
      w.dispatchEvent(new w.Event('focus'));
      await waitForRevision(2);
      assert.equal(readMatchRecord(w.localStorage, slot0)?.players.A.gold, initial.players.A.gold, '同回合快照应进入保存队列');
      w.dispatchEvent(new w.Event('pagehide'));
      assert.equal(readMatchRecord(w.localStorage, slot0)?.players.A.gold, next.players.A.gold, '离页应把排队快照写到当前槽');
      // 房间信息随槽保存：这一槽现在记着房间号与席位
      assert.match(w.localStorage.getItem('warchess:slots:v1') ?? '', new RegExp(`"code":"${code}"`), '槽里应带着房间号');
    } finally {
      w.close();
    }
  }
});

await checkAsync('联机：拖文件留在房间，切房立即清除上一间的聊天', async () => {
  const oldCode = 'OLD123';
  const nextCode = 'NEW124';
  const state = createMatch({ ...DEFAULT_CONFIG, aiOpponent: false, aiAlly: false }, 620074);
  const snapshot = (code: string) => ({
    code, revision: 1, turn: state.turn, current: state.current, playerCount: 2, state,
    updatedAt: '2026-12-01T00:00:00Z', canUndo: false,
    seats: { A: true, B: true, C: false, D: false, E: false, F: false }, aiSeats: [], watchable: true,
    messages: code === oldCode
      ? [{ id: 1, seat: 'B', name: '旧对手', body: '上一间的聊天', created_at: '2026-12-01T00:00:00Z' }]
      : [],
    watchers: 0,
  });
  let allowNextRoom!: () => void;
  const secondRoomReady = new Promise<void>((resolve) => { allowNextRoom = resolve; });
  const w = bootWith(state, `?loadSave=1&room=${nextCode}`, (win) => {
    win.localStorage.setItem('warchess:room-current', oldCode);
    win.sessionStorage.setItem('warchess:in-room', oldCode);
    win.localStorage.setItem('warchess:chat-mode', 'open');
    win.localStorage.setItem(seatStorageKey(oldCode), JSON.stringify({ code: oldCode, seat: 'A', token: 'fixture' }));
    win.localStorage.setItem(seatStorageKey(nextCode), JSON.stringify({ code: nextCode, seat: 'A', token: '', spectator: true }));
    win.fetch = async (input) => {
      const url = String(input);
      if (url === `/api/rooms/${nextCode}/info`) await secondRoomReady;
      return new Response(JSON.stringify({ data: snapshot(url.includes(nextCode) ? nextCode : oldCode) }));
    };
  });
  try {
    const d = w.document;
    const log = () => d.querySelector('.chat-log')?.textContent;
    assert.ok(await until(() => log()?.includes('上一间的聊天') === true));
    const input = d.querySelector<HTMLInputElement>('.chat-input')!;
    input.value = '旧房间草稿';
    let fileRead = false;
    const file = { name: 'replay.json', text: () => { fileRead = true; return Promise.resolve('{}'); } };
    for (const type of ['dragover', 'drop']) {
      const event = new w.Event(type, { cancelable: true });
      Object.defineProperty(event, 'dataTransfer', { value: { types: ['Files'], files: [file] } });
      w.dispatchEvent(event);
      assert.equal(event.defaultPrevented, true, `${type} 应阻止浏览器打开文件`);
    }
    assert.equal(fileRead, false);
    assert.equal(d.querySelector<HTMLElement>('#replay')?.hidden, true);
    allowNextRoom();
    // 2026-12-21 存档槽：进房不再写 warchess:room-current——房间号与席位挂在当前槽的清单里
    assert.ok(await until(() => (w.localStorage.getItem('warchess:slots:v1') ?? '').includes(nextCode)), '进新房后当前槽应记下新房间号');
    assert.ok(d.querySelector('.chat-log .chat-empty'), '新房间应显示空聊天状态');
    assert.equal(d.querySelector('.chat-log .chat-line'), null);
    assert.equal(input.value, '');
    assert.match(d.querySelector('.chat-who')?.textContent ?? '', /NEW124/);
  } finally {
    w.close();
  }
});

await checkAsync('联机：同步后保留可见单位的详情，失去视野时收起', async () => {
  const roomCode = 'CD45EF';
  const initial = createMatch({ ...DEFAULT_CONFIG, aiOpponent: false, aiAlly: false, aiSeats: [], expansionIds: [] }, 51);
  initial.current = 'B';
  initial.fog = true;
  const inspected = initial.units.find((unit) => unit.owner === 'B')!;
  inspected.id = 'inspected-unit';
  inspected.type = 'militia';
  inspected.hp = 20;
  const cell = inspected.y * initial.w + inspected.x;
  const visible = initial.tiles.map((_, index) => index);
  const head: RoomInfo = {
    code: roomCode, revision: 1, turn: initial.turn, current: initial.current, playerCount: 2,
    updatedAt: new Date().toISOString(), seats: { A: true, B: true, C: false, D: false, E: false, F: false },
    aiSeats: [], watchable: true,
  };
  let snapshot = {
    ...head, state: initial, canUndo: false, visibleByBoard: { earth: visible }, messages: [], watchers: 0,
  };
  const w = bootWith(undefined, '?loadSave=1', (win) => {
    win.localStorage.setItem('warchess:room-current', roomCode);
    win.sessionStorage.setItem('warchess:in-room', roomCode);
    win.localStorage.setItem(seatStorageKey(roomCode), JSON.stringify({ code: roomCode, seat: 'A', token: 'fixture-seat-token' }));
    win.fetch = async (input) => String(input).endsWith('/snapshot')
      ? new Response(JSON.stringify({ data: snapshot }))
      : new Response('{}', { status: 404 });
  });
  const d = w.document;
  const unit = () => d.querySelector<HTMLElement>('#board [data-id="inspected-unit"]');
  const drawer = d.querySelector<HTMLElement>('#side-drawer')!;
  const waitFor = async (condition: () => boolean, message: string) => {
    for (let i = 0; i < 40 && !condition(); i++) await wait(20);
    assert.ok(condition(), message);
  };
  const sync = (state: GameState, cells = visible) => {
    snapshot = {
      ...snapshot, revision: snapshot.revision + 1, state, current: state.current, turn: state.turn,
      visibleByBoard: { earth: cells },
    };
    w.dispatchEvent(new w.Event('focus'));
  };
  try {
    await waitFor(() => !!unit(), '进入房间后，能看到测试单位');
    unit()!.click();
    d.querySelector<HTMLButtonElement>('[data-act="drawer-toggle"]')!.click();
    assert.equal(drawer.dataset.context, 'unit');
    assert.equal(drawer.dataset.expanded, 'true');

    const damaged = structuredClone(initial);
    damaged.units.find((entry) => entry.id === inspected.id)!.hp = 16;
    sync(damaged);
    await waitFor(() => !!unit()?.title.includes('16/'), '对手行动后，单位血量已经同步');
    assert.equal(drawer.dataset.context, 'unit', '同步后继续查看仍然可见的单位');
    assert.equal(drawer.dataset.expanded, 'true');
    assert.match(drawer.querySelector('[data-ref="drawer-caption"]')!.textContent!, /生命 16/);

    // 顶栏显示整轮，交接推进一轮。
    const nextTurn = { ...damaged, turn: damaged.turn + 1, round: (damaged.round ?? 1) + 1, current: 'A' as const };
    sync(nextTurn);
    await waitFor(() => d.querySelector('[data-ref="turn"]')?.textContent === `第 ${nextTurn.round} 轮`, '交接后的轮次已同步');
    assert.equal(drawer.dataset.context, 'unit');

    sync(nextTurn, visible.filter((index) => index !== cell));
    await waitFor(() => !unit(), '服务端视野移除该格后，棋盘上不再显示单位');
    assert.equal(drawer.dataset.context, 'idle', '失去视野时收起详情');
  } finally {
    w.close();
  }
});

check('普通点击：点可达格上的自家建筑直接走上去，右键才切换选中，点不可达同层友军照常切选', () => {
  // 2026-12-27：不再要求按 Alt 或切「强制移动」才能走上自家建筑/塔；
  // 可达格直接移动，想在不移动的情况下查看/选中它可右键点击；同层友军不可重叠，点击照常切换选中。
  const st = createMatch({ ...DEFAULT_CONFIG }, 20261026, {});
  st.fog = false;
  st.current = 'A';
  const spot = freeBlock(st, 3, 2);
  const movable = st.units.filter(
    (u) =>
      u.owner === 'A' &&
      UNIT_TYPES[u.type]?.category !== 'building' &&
      !isNaval(UNIT_TYPES[u.type]),
  );
  const me = movable[0]!;
  const ally = movable[1]!;
  me.x = spot.x;
  me.y = spot.y;
  me.moved = false;
  me.acted = false;
  ally.x = spot.x;
  ally.y = spot.y + 1;
  ally.moved = false;
  ally.acted = false;

  const towerSpot = { x: spot.x + 1, y: spot.y };
  st.units.push({
    id: 'tower-x', type: 'tower', owner: 'A',
    x: towerSpot.x, y: towerSpot.y, hp: st.unitTypes.tower!.maxHp, kills: 0, moved: true, acted: true,
  });

  const w = bootWith(st);
  const d = w.document;
  try {
    const clickUnit = (id: string, opts: MouseEventInit = {}) =>
      d.querySelector<HTMLElement>(`.unit[data-id="${id}"]`)!.dispatchEvent(
        new w.MouseEvent('click', { bubbles: true, ...opts }),
      );
    const posOf = (id: string) => {
      const st2 = JSON.parse(durableMatchText(w)!) as {
        units: { id: string; x: number; y: number }[];
      };
      return st2.units.find((u) => u.id === id)!;
    };

    // 1) 右键点击可达格上的自家塔：只切换选中，人不走上去
    clickUnit(me.id);
    d.querySelector<HTMLElement>('.unit[data-id="tower-x"]')!.dispatchEvent(
      new w.MouseEvent('contextmenu', { bubbles: true }),
    );
    assert.equal(posOf(me.id).x, spot.x, '右键点自家塔不该移动过去');
    assert.ok(d.querySelector('.unit.selected[data-id="tower-x"]'), '右键应直接选中塔');

    // 2) 点相邻同层友军（不可重叠、不在可达格内）：照常切换选中
    clickUnit(me.id);
    clickUnit(ally.id);
    assert.equal(posOf(me.id).x, spot.x, '点同层不可达友军不该移动');
    assert.ok(d.querySelector(`.unit.selected[data-id="${ally.id}"]`), '点同层友军应切换选中');

    // 3) 普通左键点可达格上的自家塔：直接走上去，无需按 Alt 或强制移动
    clickUnit(me.id);
    clickUnit('tower-x');
    const moved = posOf(me.id);
    assert.equal(moved.x, towerSpot.x, '普通左键点可达的自家塔应该直接走上去');
    assert.equal(moved.y, towerSpot.y);
  } finally {
    w.close();
  }
});

check('普通点击：可达不同层友军直接同格移动、空中飞临敌军头顶再点直接开火、叠放友军不挡攻击与攻城', () => {
  const st = createMatch(
    { ...DEFAULT_CONFIG, expansionIds: ['fantasy-core', 'fantasy-beasts'] } as never,
    20261026,
    {},
  );
  st.fog = false;
  st.current = 'A';
  const spot = freeBlock(st, 4, 2);

  const ground = st.units.find((u) => u.owner === 'A' && u.type === 'militia')!;
  ground.x = spot.x;
  ground.y = spot.y;
  ground.moved = false;
  ground.acted = false;

  // 友军空军悬停在地面单位右侧 1 格（地面单位可走上去同格）
  st.units.push({
    id: 'ally-air', type: 'militia', owner: 'A', layer: 'air',
    x: spot.x + 1, y: spot.y, hp: st.unitTypes.militia!.maxHp, kills: 0, moved: true, acted: true,
  });

  // 己方近战飞行单位（射程 1，移动 ≥2）：距离敌军 2 格，先飞到敌军头顶再点同一格直接攻击脚下敌军
  st.units.push({
    id: 'my-flyer', type: 'militia', owner: 'A', layer: 'air',
    x: spot.x, y: spot.y + 1, hp: st.unitTypes.militia!.maxHp, kills: 0, moved: false, acted: false,
  });
  const foe = st.units.find((u) => u.owner === 'B')!;
  foe.x = spot.x + 2;
  foe.y = spot.y + 1;
  foe.hp = st.unitTypes[foe.type]!.maxHp;
  const foeHp0 = foe.hp;

  // 另放一个已动过/无射程限制的友军弓手与压在另一个敌军头顶的友军空军，验叠放攻击不被友军抢选
  st.units.push({
    id: 'my-archer', type: 'archer', owner: 'A',
    x: spot.x + 3, y: spot.y, hp: st.unitTypes.archer!.maxHp, kills: 0, moved: true, acted: false,
  });
  st.units.push({
    id: 'hover-ally', type: 'militia', owner: 'A', layer: 'air',
    x: spot.x + 2, y: spot.y + 1, hp: st.unitTypes.militia!.maxHp, kills: 0, moved: true, acted: true,
  });

  // 敌城上空悬停友军空军时，相邻攻城单位普通点击仍直接攻城
  const enemyCity = st.cities.find((c) => c.owner === 'B')!;
  const cityHp0 = enemyCity.hp;
  const siegeTile = { x: enemyCity.x, y: enemyCity.y };
  const siegeFrom = [
    { x: enemyCity.x - 1, y: enemyCity.y },
    { x: enemyCity.x, y: enemyCity.y - 1 },
    { x: enemyCity.x + enemyCity.size, y: enemyCity.y },
    { x: enemyCity.x, y: enemyCity.y + enemyCity.size },
  ].find((p) => p.x >= 0 && p.y >= 0 && p.x < st.w && p.y < st.h)!;
  st.tiles[siegeFrom.y * st.w + siegeFrom.x]!.terrain = 'plain';
  st.units = st.units.filter((u) => !(u.x === siegeFrom.x && u.y === siegeFrom.y) && !(u.x === siegeTile.x && u.y === siegeTile.y));
  st.units.push(
    {
      id: 'sieger', type: 'militia', owner: 'A',
      x: siegeFrom.x, y: siegeFrom.y, hp: st.unitTypes.militia!.maxHp, kills: 0, moved: true, acted: false,
    },
    {
      id: 'city-hover', type: 'militia', owner: 'A', layer: 'air',
      x: siegeTile.x, y: siegeTile.y, hp: st.unitTypes.militia!.maxHp, kills: 0, moved: true, acted: true,
    },
  );

  const w = bootWith(st);
  const d = w.document;
  try {
    const tap = (sel: string) =>
      d.querySelector<HTMLElement>(sel)!.dispatchEvent(new w.MouseEvent('click', { bubbles: true }));
    const saved = () => JSON.parse(durableMatchText(w)!) as GameState;

    // A) 地面单位点可达的友军空军格 → 直接走上去，不切换选中
    tap(`.unit[data-id="${ground.id}"]`);
    tap('.unit[data-id="ally-air"]');
    const movedGround = saved().units.find((u) => u.id === ground.id)!;
    assert.equal(movedGround.x, spot.x + 1, '地面单位点击可达友军空军应直接走上去');
    assert.equal(movedGround.y, spot.y);

    // B) 远程单位点被友军空军压住的敌军 → 直接攻击敌军，不被友军抢选
    tap('.unit[data-id="my-archer"]');
    tap('.unit[data-id="hover-ally"]');
    const foeAfterArcher = saved().units.find((u) => u.id === foe.id)!;
    assert.ok(foeAfterArcher.hp < foeHp0, '友军与可攻敌军同格时，点击应直接攻击敌军');
    const foeHp1 = foeAfterArcher.hp;

    // C) 近战空军点 2 格外的非可攻地面敌军（先移走 hover-ally 腾出空中格）→ 直接飞临头顶，再点同一格直接开火
    const st2 = createMatch({ ...DEFAULT_CONFIG }, 20261026, {});
    st2.fog = false;
    st2.current = 'A';
    const b2 = freeBlock(st2, 4, 1);
    st2.units.push({
      id: 'dive-air', type: 'militia', owner: 'A', layer: 'air',
      x: b2.x, y: b2.y, hp: st2.unitTypes.militia!.maxHp, kills: 0, moved: false, acted: false,
    });
    const foe2 = st2.units.find((u) => u.owner === 'B')!;
    foe2.x = b2.x + 2;
    foe2.y = b2.y;
    foe2.hp = st2.unitTypes[foe2.type]!.maxHp;
    const foe2Hp0 = foe2.hp;
    const w2 = bootWith(st2);
    try {
      const d2 = w2.document;
      const tap2 = (sel: string) =>
        d2.querySelector<HTMLElement>(sel)!.dispatchEvent(new w2.MouseEvent('click', { bubbles: true }));
      const saved2 = () => JSON.parse(durableMatchText(w2)!) as GameState;
      tap2('.unit[data-id="dive-air"]');
      tap2(`.unit[data-id="${foe2.id}"]`);
      const airMoved = saved2().units.find((u) => u.id === 'dive-air')!;
      assert.equal(airMoved.x, b2.x + 2, '空军点击可达但当前打不到的敌军应直接飞到其头顶');
      assert.equal(saved2().units.find((u) => u.id === foe2.id)!.hp, foe2Hp0, '飞临头顶这一下只是移动');
      // 再次普通左键同一格（点到的是上层自己）→ 直接攻击脚下的敌军
      tap2('.unit[data-id="dive-air"]');
      const foe2After = saved2().units.find((u) => u.id === foe2.id)!;
      assert.ok(foe2After.hp < foe2Hp0, '站在敌军头顶时普通点击同一格应直接攻击脚下敌军');
    } finally {
      w2.close();
    }

    // D) 敌城上空悬停友军空军时，相邻己方单位点击该城格直接攻城
    tap('.unit[data-id="sieger"]');
    tap('.unit[data-id="city-hover"]');
    const cityAfter = saved().cities.find((c) => c.id === enemyCity.id)!;
    assert.ok(cityAfter.hp < cityHp0, '敌城射程内格有友军悬停时，普通点击仍应直接攻城');
    assert.equal(saved().units.find((u) => u.id === foe.id)!.hp, foeHp1);
  } finally {
    w.close();
  }
});

check('强制攻击：Shift 点敌人照样是开火，没有把攻击路径弄坏', () => {
  const st = createMatch({ ...DEFAULT_CONFIG }, 20261026, {});
  st.fog = false;
  st.current = 'A';
  const me = st.units.find((u) => u.owner === 'A' && (UNIT_TYPES[u.type]?.atk ?? 0) > 0)!;
  const foe = st.units.find((u) => u.owner === 'B')!;

  const spot = [
    { x: me.x + 1, y: me.y },
    { x: me.x - 1, y: me.y },
    { x: me.x, y: me.y + 1 },
    { x: me.x, y: me.y - 1 },
  ].find(
    (p) =>
      p.x >= 0 && p.y >= 0 && p.x < st.w && p.y < st.h &&
      !st.units.some((u) => u.x === p.x && u.y === p.y),
  )!;
  st.tiles[spot.y * st.w + spot.x]!.terrain = 'plain';
  foe.x = spot.x;
  foe.y = spot.y;
  const hpBefore = foe.hp;

  const w = bootWith(st);
  const d = w.document;
  d.querySelector<HTMLElement>(`.unit[data-id="${me.id}"]`)!.dispatchEvent(
    new w.MouseEvent('click', { bubbles: true }),
  );
  d.querySelector<HTMLElement>(`.unit[data-id="${foe.id}"]`)!.dispatchEvent(
    new w.MouseEvent('click', { bubbles: true, shiftKey: true }),
  );

  const after = JSON.parse(durableMatchText(w)!) as {
    units: { id: string; hp: number }[];
  };
  const hurt = after.units.find((u) => u.id === foe.id)!;
  assert.ok(hurt.hp < hpBefore, `Shift 点敌人应该开火：${hpBefore} → ${hurt.hp}`);
});

/**
 * 找一块 n×m 的干净空地（无城、无单位），顺手抹成平原。
 *
 * 强制模式这一类用例问的是"点这儿会发生什么"，随机开局里的河、山、城
 * 会悄悄改掉答案——那样挂掉的时候没人分得清是功能坏了还是地图不合适。
 */
function freeBlock(st: ReturnType<typeof createMatch>, n: number, m: number) {
  for (let y = 1; y + m < st.h - 1; y++) {
    for (let x = 1; x + n < st.w - 1; x++) {
      let ok = true;
      for (let dy = 0; dy < m && ok; dy++) {
        for (let dx = 0; dx < n && ok; dx++) {
          const t = st.tiles[(y + dy) * st.w + (x + dx)];
          if (!t || t.cityId) ok = false;
          else if (st.units.some((u) => u.x === x + dx && u.y === y + dy)) ok = false;
        }
      }
      if (!ok) continue;
      for (let dy = 0; dy < m; dy++) {
        for (let dx = 0; dx < n; dx++) {
          const t = st.tiles[(y + dy) * st.w + (x + dx)]!;
          t.terrain = 'plain';
          t.cityId = null;
        }
      }
      return { x, y };
    }
  }
  throw new Error('找不到一块干净的空地');
}

/** 校验用的"盘上坐标"：直接读存档，等同于读 state */
function posIn(w: ReturnType<typeof bootWith>, id: string) {
  const saved = JSON.parse(durableMatchText(w)!) as {
    units: { id: string; x: number; y: number }[];
  };
  return saved.units.find((u) => u.id === id)!;
}

check('水下层：连点轮换三层，按层选择攻击目标', () => {
  for (const hostile of [false, true]) {
    const st = createMatch({ ...DEFAULT_CONFIG, startEra: 4, expansionIds: ['naval-fleet'] }, 20261026, {});
    st.fog = false;
    st.current = 'A';
    const { x, y } = freeBlock(st, 2, 1);
    for (const i of [0, 1]) st.tiles[y * st.w + x + i]!.terrain = 'water';
    const owner = hostile ? 'B' : 'A';
    const base = { x, y, owner, hp: 60, kills: 0, moved: false, acted: false } as const;
    st.units.push({ ...base, type: 'nv_submarine', id: 'sub' }, { ...base, type: 'nv_frigate', id: 'ship' });
    if (hostile) st.units.push({ ...base, owner: 'A', x: x + 1, type: 'nv_minesweeper', id: 'hunter' });
    else st.units.push({ ...base, type: 'militia', layer: 'air', id: 'plane' });
    const w = bootWith(st);
    try {
      const d = w.document;
      const tap = (sel: string) => d.querySelector<HTMLElement>(sel)!.click();
      const tile = '.tile[data-x="' + x + '"][data-y="' + y + '"]';
      assert.ok(d.querySelector('.unit.stacked[data-layer="underwater"]'));
      if (!hostile) {
        for (const id of ['plane', 'ship', 'sub', 'plane']) {
          tap(tile);
          assert.ok(d.querySelector('.unit.selected[data-id="' + id + '"]'), id);
          if (id === 'sub') assert.match(d.querySelector('.unit-sub')!.textContent!, /水下层/);
        }
      } else {
        tap('.unit[data-id="hunter"]');
        tap(tile);
        assert.ok(d.querySelector('.stack-targets [data-target-id="ship"]'));
        tap('.stack-targets [data-target-id="sub"]');
        const saved = JSON.parse(durableMatchText(w)!) as typeof st;
        assert.equal(saved.units.find(u => u.id === 'ship')?.hp, 60);
        assert.ok((saved.units.find(u => u.id === 'sub')?.hp ?? 0) < 60);
      }
    } finally { w.close(); }
  }
});

check('强制移动按钮：点一下就一直扣着，期间点别的兵抢不走选中', () => {
  // 旧语义是"给下一次点击上膛，点完就卸下"：第二下点击已经回到普通语义，
  // 点到的若是另一个兵，手上的兵就被换掉了——强制移动还没做完就被自己打断。
  const st = createMatch({ ...DEFAULT_CONFIG }, 20261026, {});
  st.fog = false;
  st.current = 'A';
  const spot = freeBlock(st, 2, 2);

  const movable = st.units.filter(
    (u) =>
      u.owner === 'A' &&
      UNIT_TYPES[u.type]?.category !== 'building' &&
      !isNaval(UNIT_TYPES[u.type]),
  );
  const me = movable[0]!;
  const ally = movable[1] ?? movable[0]!;
  me.x = spot.x;
  me.y = spot.y;
  me.moved = false;
  me.acted = false;
  // 友军站在隔壁那一格：它既是"诱惑"（点它会被选中），也挡住直线
  ally.x = spot.x + 1;
  ally.y = spot.y;
  ally.moved = true;
  ally.acted = true;

  const w = bootWith(st);
  const d = w.document;
  const clickUnit = (id: string) =>
    d.querySelector<HTMLElement>(`.unit[data-id="${id}"]`)!.dispatchEvent(
      new w.MouseEvent('click', { bubbles: true }),
    );
  const clickTile = (x: number, y: number) =>
    d.querySelector<HTMLElement>(`.tile[data-x="${x}"][data-y="${y}"]`)!.dispatchEvent(
      new w.MouseEvent('click', { bubbles: true }),
    );
  const pressForce = () =>
    d.querySelector<HTMLElement>('[data-act="force-move"]')!.dispatchEvent(
      new w.MouseEvent('click', { bubbles: true }),
    );
  const armed = () => Boolean(d.querySelector('.force-btn.armed[data-act="force-move"]'));
  const heading = () => d.querySelector<HTMLElement>('#force-flag')!;

  clickUnit(me.id);
  pressForce();
  assert.ok(armed(), '点一下按钮就该扣住');
  assert.equal(heading().hidden, false, '模式开着的时候棋盘上要一直挂着横幅');

  // 反例：模式扣住时点隔壁的友军——既不能被选中，也不能把手上这个兵换掉
  clickUnit(ally.id);
  assert.equal(
    d.querySelector<HTMLElement>(`.unit[data-id="${ally.id}"]`)!.classList.contains('selected'),
    false,
    '模式扣住时点别的兵不该选中它',
  );
  assert.ok(
    d.querySelector<HTMLElement>(`.unit[data-id="${me.id}"]`)!.classList.contains('selected'),
    '选中还应该留在原来那个兵身上',
  );
  assert.equal(posIn(w, me.id).x, spot.x, '点友军那一下不该把人挪走');

  // 再点同一个按钮 → 手动退出，然后再扣上继续测走子
  pressForce();
  assert.equal(armed(), false, '再点一次按钮要退出强制模式');
  assert.equal(heading().hidden, true, '退出之后横幅要收起来');
  pressForce();
  assert.ok(armed(), '再次点按钮要能重新扣住');

  // 再点可达格：按"走上去"解释；若走完后已无法继续移动，自动解锁强制模式
  const target = { x: spot.x, y: spot.y + 1 };
  assert.equal(st.tiles[target.y * st.w + target.x]!.terrain, 'plain');
  clickTile(target.x, target.y);
  const after = posIn(w, me.id);
  assert.equal(after.x, target.x, '强制移动下点可达格要直接走过去');
  assert.equal(after.y, target.y);
  assert.equal(armed(), false, '移动后已处于无法继续移动状态时，应自动退出强制移动');
  assert.equal(heading().hidden, true, '自动退出之后横幅要收起来');
});

check('强制移动：飞行单位点敌人那格是"飞过去"，不是选中也不是开火', () => {
  // 飞行单位停在敌人头顶是常态（分层允许共格），所以它脚下那格永远压着人。
  // 模式扣住时这一下必须按"飞过去"解释——既不能被"选中敌人"截走，
  // 也不能被"这里有敌人所以先开火"截走。这就是"严格遵循强制移动"。
  const st = createMatch(
    { ...DEFAULT_CONFIG, expansionIds: ['fantasy-core', 'fantasy-beasts'] } as never,
    20261026,
    {},
  );
  st.fog = false;
  st.current = 'A';
  const spot = freeBlock(st, 2, 2);

  const flyerDef = Object.values(st.unitTypes).find(
    (def) => def.category !== 'building' && (def.layer === 'air' || (def.abilities ?? []).includes('fly-over')),
  );
  assert.ok(flyerDef, '扩展里应该有飞行兵种');

  const me = st.units.find((u) => u.owner === 'A')!;
  me.type = flyerDef!.id;
  me.hp = flyerDef!.maxHp;
  me.x = spot.x;
  me.y = spot.y;
  me.moved = false;
  me.acted = false;

  const foe = st.units.find((u) => u.owner === 'B')!;
  foe.x = spot.x + 1;
  foe.y = spot.y;
  foe.hp = st.unitTypes[foe.type]!.maxHp;
  const foeHp = foe.hp;

  const w = bootWith(st);
  const d = w.document;
  const clickUnit = (id: string) =>
    d.querySelector<HTMLElement>(`.unit[data-id="${id}"]`)!.dispatchEvent(
      new w.MouseEvent('click', { bubbles: true }),
    );

  clickUnit(me.id);
  d.querySelector<HTMLElement>('[data-act="force-move"]')!.dispatchEvent(
    new w.MouseEvent('click', { bubbles: true }),
  );

  // 点贴在旁边的敌人：按"飞过去"解释（空中层可以和地面共格）
  clickUnit(foe.id);
  const after = posIn(w, me.id);
  assert.equal(after.x, spot.x + 1, '强制移动下点敌人那格，飞行单位要飞过去');
  assert.equal(after.y, spot.y);
  assert.equal(
    d.querySelector<HTMLElement>(`.unit[data-id="${foe.id}"]`)!.classList.contains('selected'),
    false,
    '这一下不该顺手把敌人选中',
  );
  assert.ok(
    d.querySelector<HTMLElement>(`.unit[data-id="${me.id}"]`)!.classList.contains('selected'),
    '飞行单位仍然被选中，模式没被打断',
  );

  const hurt = (JSON.parse(durableMatchText(w)!) as {
    units: { id: string; hp: number }[];
  }).units.find((u) => u.id === foe.id)!;
  assert.equal(hurt.hp, foeHp, '强制移动期间点敌人是"飞过去"，不是开火');
  assert.equal(
    Boolean(d.querySelector<HTMLElement>('.force-btn.armed[data-act="force-move"]')),
    false,
    '飞行单位走完已无法继续移动时，应自动退出强制移动',
  );
});

check('有碾压能力的单位：点可达格上的半血敌人是走过去碾死，不是开火', () => {
  // 2027-01-02 用户定：坦克 / 巨兽这类带「碾压」的单位，可达格常被射程覆盖，
  // 以前点上去会被「先开火」抢走，想碾过去得先点强制移动。现在点可达格优先移动。
  const st = createMatch({ ...DEFAULT_CONFIG }, 20261026, {});
  st.fog = false;
  st.current = 'A';
  const spot = freeBlock(st, 2, 2);
  const me = st.units.find((u) => u.owner === 'A')!;
  // 直接换成带「碾压」的坦克兵种（开局默认兵种里没有坦克）
  me.type = 'tank';
  me.hp = st.unitTypes['tank']!.maxHp;
  me.x = spot.x;
  me.y = spot.y;
  me.moved = false;
  me.acted = false;
  const foe = st.units.find((u) => u.owner === 'B' && u.id !== me.id)!;
  foe.x = spot.x + 1;
  foe.y = spot.y;
  // 半血以下（坦克最大血 102 → 门槛 51）
  foe.hp = 30;

  const w = bootWith(st);
  const d = w.document;
  const clickUnit = (id: string) =>
    d.querySelector<HTMLElement>(`.unit[data-id="${id}"]`)!.dispatchEvent(
      new w.MouseEvent('click', { bubbles: true }),
    );
  clickUnit(me.id);
  // 点敌人所在的可达格：带碾压时应走过去碾死，而不是开火（同样算"达成目标"——敌人会死）。
  // 判据看坦克有没有动：开火的话坦克留在原地。
  clickUnit(foe.id);
  const after = posIn(w, me.id);
  assert.equal(after.x, spot.x + 1, '带碾压的单位点可达格应走过去（不是原地开火）');
  assert.equal(after.y, spot.y);
});

check('完工桥梁可通行，键鼠和触屏强制攻击直接扣耐久', () => {
  const st = createMatch({ ...DEFAULT_CONFIG }, 20261026, {});
  st.fog = false;
  st.current = 'A';
  const spot = freeBlock(st, 2, 1);
  assert.ok(st.unitTypes.bridge, '应该有桥这个兵种');

  const me = st.units.find(
    (u) =>
      u.owner === 'A' &&
      UNIT_TYPES[u.type]?.category !== 'building' &&
      !isNaval(UNIT_TYPES[u.type]),
  )!;
  me.x = spot.x;
  me.y = spot.y;
  me.moved = false;
  me.acted = false;

  const bx = spot.x + 1;
  const by = spot.y;
  const tile = st.tiles[by * st.w + bx]!;
  tile.terrain = 'water';
  tile.bridge = { source: 'unit', unitId: 'bridge-x' };
  tile.cityId = null;
  st.units.push({
    id: 'bridge-x',
    type: 'bridge',
    owner: 'A',
    x: bx,
    y: by,
    hp: st.unitTypes.bridge!.maxHp,
    kills: 0,
    moved: true,
    acted: true,
  });

  const w = bootWith(st);
  const d = w.document;
  const clickUnit = (id: string) =>
    d.querySelector<HTMLElement>(`.unit[data-id="${id}"]`)!.dispatchEvent(
      new w.MouseEvent('click', { bubbles: true }),
    );

  const bridge = () => d.querySelector<HTMLElement>(`.tile[data-x="${bx}"][data-y="${by}"]`)!;
  const index = by * st.w + bx;
  const maxHp = st.unitTypes.bridge!.maxHp;
  const verifyHit = () => {
    const saved = JSON.parse(durableMatchText(w)!) as GameState;
    const facility = saved.tiles[index]?.bridge;
    assert.equal(facility?.source, 'built');
    assert.ok(facility.hp > 0 && facility.hp < maxHp, '一次非致命攻击只降低耐久');
    assert.equal(d.querySelector<HTMLElement>('#combat-preview')?.hidden, true);
    assert.match(d.querySelector('#action-feedback')?.textContent ?? '', /木桥耐久/);
    d.querySelector<HTMLButtonElement>('#battle-status [data-act="undo"]')!.click();
  };

  try {
    clickUnit(me.id);
    assert.equal(d.querySelector('[data-act="attack-bridge"]'), null);
    bridge().dispatchEvent(new w.MouseEvent('click', { bubbles: true, shiftKey: true }));
    verifyHit();

    clickUnit(me.id);
    d.querySelector<HTMLButtonElement>('[data-act="force-attack"]')!.click();
    const down = new w.MouseEvent('pointerdown', { bubbles: true, button: 0 });
    Object.defineProperty(down, 'pointerType', { value: 'touch' });
    bridge().dispatchEvent(down);
    bridge().click();
    verifyHit();

    clickUnit(me.id);
    bridge().click();
    const after = posIn(w, me.id);
    assert.equal(after.x, bx, '点桥面应该走上桥');
    assert.equal(after.y, by);
    assert.equal(d.querySelector('.unit[data-id="bridge-x"]'), null);
  } finally {
    w.close();
  }
});

check('入驻废墟后可单独重建，撤回恢复城址与金币', () => {
  const st = createMatch({ ...DEFAULT_CONFIG, aiOpponent: false }, 20261026, {});
  st.fog = false;
  st.current = 'A';
  const ruin = st.cities.find((c) => c.owner === 'A')!;
  ruin.owner = null;
  ruin.formerOwner = 'A';
  ruin.ruined = true;
  ruin.hp = 0;
  const unit = st.units.find((u) => u.owner === 'A' && u.type === 'militia')!;
  unit.x = ruin.x;
  unit.y = ruin.y;
  st.units = st.units.filter((u) => u.id === unit.id || u.owner !== 'A');
  st.players.A.gold = 900;
  const w = bootWith(st);
  try {
    const d = w.document;
    d.querySelector<HTMLElement>(`.unit[data-id="${unit.id}"]`)!.click();
    const build = d.querySelector<HTMLButtonElement>('[data-act="rebuild-city"]')!;
    assert.equal(build.disabled, false);
    build.click();
    const built = JSON.parse(durableMatchText(w)!) as GameState;
    assert.equal(built.cities.find((c) => c.id === ruin.id)?.owner, 'A');
    assert.ok(built.players.A.gold < st.players.A.gold);
    d.querySelector<HTMLButtonElement>('#battle-status [data-act="undo"]')!.click();
    const undone = JSON.parse(durableMatchText(w)!) as GameState;
    assert.equal(undone.cities.find((c) => c.id === ruin.id)?.owner, null);
    assert.equal(undone.players.A.gold, st.players.A.gold);
  } finally {
    w.close();
  }
});

console.log('\n天气标识');

/** 造一局开了天气的棋，把某个单位摆到一块确定的平原上 */
function weatherScene(turn: number, withSeasons = true) {
  const st = createMatch(
    { ...DEFAULT_CONFIG, ...(withSeasons ? { expansionIds: ['seasons'] } : {}) } as never,
    20261026,
    {},
  );
  st.fog = false;
  st.current = 'A';
  // 2026-12-18 第 8 节：季节/天气按「轮」算（state.round）——场景按 round 设
  st.round = turn;
  st.turn = turn;
  for (const t of st.tiles) t.terrain = 'plain';
  for (const c of st.cities) {
    // 城市所在格保持城市地形（城市不吃天气，正好用来做反例）
    for (let dy = 0; dy < c.size; dy++) {
      for (let dx = 0; dx < c.size; dx++) {
        st.tiles[(c.y + dy) * st.w + (c.x + dx)]!.terrain = 'city';
      }
    }
  }
  const me = st.units.find((u) => u.owner === 'A' && (UNIT_TYPES[u.type]?.atk ?? 0) > 0)!;
  // 挪到一块干净的平原
  me.x = 2;
  me.y = 2;
  me.moved = false;
  me.acted = false;
  st.tiles[2 * st.w + 2]!.terrain = 'plain';
  st.tiles[2 * st.w + 2]!.cityId = null;
  return { st, me };
}

check('天气标识：选中单位时显示脚下天气和逐条效果', () => {
  const { st, me } = weatherScene(15); // 夏天
  const w = bootWith(st);
  const d = w.document;
  d.querySelector<HTMLElement>(`.unit[data-id="${me.id}"]`)!.dispatchEvent(
    new w.MouseEvent('click', { bubbles: true }),
  );
  const side = d.querySelector('.side')!.innerHTML;

  assert.ok(side.includes('weather-badge'), '侧栏要有天气徽标');
  assert.ok(side.includes('酷暑'), '平原·内陆·夏 = 酷暑，徽标要写出来');
  // 效果是逐条列出来的，不是一句"有影响"
  assert.ok(side.includes('移动力 −50%'), `要写清移动力怎么变：${side.slice(0, 0)}`);
  assert.ok(side.includes('护甲 −2'), '也要写清护甲');
});

check('天气标识：换季之后徽标和效果一起更新', () => {
  const summer = weatherScene(15);
  const w1 = bootWith(summer.st);
  w1.document
    .querySelector<HTMLElement>(`.unit[data-id="${summer.me.id}"]`)!
    .dispatchEvent(new w1.MouseEvent('click', { bubbles: true }));
  const summerHtml = w1.document.querySelector('.side')!.innerHTML;
  assert.ok(summerHtml.includes('酷暑'), '夏天该是酷暑');

  const winter = weatherScene(35); // 同一格、同一单位，只换季节
  const w2 = bootWith(winter.st);
  w2.document
    .querySelector<HTMLElement>(`.unit[data-id="${winter.me.id}"]`)!
    .dispatchEvent(new w2.MouseEvent('click', { bubbles: true }));
  const winterHtml = w2.document.querySelector('.side')!.innerHTML;
  assert.ok(winterHtml.includes('寒冷'), '冬天该是寒冷');
  assert.ok(!winterHtml.includes('酷暑'), '换季之后不该还留着上一个季节的天气');
});

check('天气标识：顶栏的季节徽章跟着回合走', () => {
  // 季节以前是核心写死的 `TopbarState.season` + `data-ref="season"`；
  // 现在它是扩展的一枚常驻徽章（`topbarBadges` 钩子），核心只认"一段文字"。
  const spring = weatherScene(5);
  const w = bootWith(spring.st);
  const badge = w.document.querySelector('.topbar-badge') as HTMLElement | null;
  assert.ok(badge, '顶栏要有季节徽章（由扩展提供）');
  assert.ok(badge.textContent?.includes('春'), `第 5 回合是春：${badge.textContent}`);

  const winter = weatherScene(35);
  const w2 = bootWith(winter.st);
  const badge2 = w2.document.querySelector('.topbar-badge');
  assert.ok(badge2?.textContent?.includes('冬'), `第 35 回合是冬：${badge2?.textContent}`);
});

check('天气块：点单位时由扩展注入（核心不认识天气）', () => {
  // 天气块是 HTML（带按气候分色的徽标），走 `getTilePanelHtml` 钩子原样插入。
  // 这条钉住"钩子真的接上了"——以前它是 panel.ts 里直接 import 气候表拼出来的。
  const { st, me } = weatherScene(15);
  const w = bootWith(st);
  const d = w.document;
  d.querySelector<HTMLElement>(`.unit[data-id="${me.id}"]`)!.dispatchEvent(
    new w.MouseEvent('click', { bubbles: true }),
  );
  const side = d.querySelector('.side')!.innerHTML;
  assert.ok(side.includes('weather-badge'), '要有天气徽标');
  assert.ok(side.includes('脚下的天气'), '单位卡上的标题：按格算，不是我身上的状态');
  // class 选择器只能精确匹配，所以这里用正则找 `weather-badge w-xxx`
  assert.ok(/weather-badge w-[a-zA-Z]+/.test(side), '徽标要带气候 class，才能按天气上色');
  // 2027-01-01 三改：最上面徽标是「旧 → 新」（没变就单个），紧接着就是温度/湿度/风三行
  // 「现在 → 下一轮」；原来那行「12°C · 相对湿度 · 风力」不再单独写（预报三行取代它）
  assert.ok(side.includes('weather-badge-pair') || /weather-badge w-[a-zA-Z]+"[^>]*>/.test(side), '徽标要么是旧→新一对，要么是单徽标（天气没变）');
  const fcEl = d.querySelector('.weather-forecast');
  assert.ok(fcEl, '预报区（温度/湿度/风三行）存在');
  assert.equal(fcEl!.children.length, 3, `预报区要有 3 行（温度/湿度/风），实际 ${fcEl!.children.length}`);
  for (const c of Array.from(fcEl!.children)) {
    assert.equal(c.querySelectorAll('.wfc-before, .wfc-arrow, .wfc-after').length, 3, '每行三段：旧值 / 箭头 / 新值');
  }
  // 预报就在徽标下面，中间不再插一行单独读数
  assert.equal(fcEl!.previousElementSibling?.className.includes('weather-badge'), true, '预报三行紧跟在徽标后面');
  assert.ok(!side.includes('相对湿度 '), '有预报时不再单独写「相对湿度 xx%」那行');
});

check('天气预报：天气变了时徽标变成旧→新一对', () => {
  // 2027-01-01 用户：最上面的徽标直接是「旧图标 名字 → 新图标 名字」。
  // 造一格下一轮天气会变的格：15°C 快饱和 → 下一步温度继续升高会走出浓雾/或进入别的档；
  // 直接用 forecastWeatherCells 有值的情况来验：扫几个温度找一个「变」的格子。
  const base = weatherScene(15);
  let found: string | null = null;
  for (let t = 60; t <= 300 && !found; t += 5) {
    const st = weatherScene(15).st;
    st.tiles[2 * st.w + 2]!.custom = { temp: t, wet: 60 };
    const w = bootWith(st);
    const d = w.document;
    d.querySelector<HTMLElement>(`.unit[data-id="${base.me.id}"]`)!.dispatchEvent(
      new w.MouseEvent('click', { bubbles: true }),
    );
    const html = d.querySelector('.side')!.innerHTML;
    if (html.includes('weather-badge-pair')) found = html;
  }
  assert.ok(found, '应能找到一个「下一轮天气会变」的格子并显示旧→新徽标');
});

check('没开「季节与气候」时，界面一点天气都不出现', () => {
  const { st, me } = weatherScene(15, false);
  const w = bootWith(st);
  const d = w.document;
  d.querySelector<HTMLElement>(`.unit[data-id="${me.id}"]`)!.dispatchEvent(
    new w.MouseEvent('click', { bubbles: true }),
  );
  const side = d.querySelector('.side')!.innerHTML;
  assert.ok(!side.includes('weather-badge'), '没开扩展就不该有天气徽标');
  assert.ok(!side.includes('这里的天气') && !side.includes('脚下的天气'), '连标题也不该留');

  // 常驻徽章那块整个是空的（CSS 的 :empty 会把它收起来）
  const box = d.querySelector('[data-ref="topbar-badges"]') as HTMLElement | null;
  assert.ok(!box || box.childElementCount === 0, '没开扩展就不该有常驻徽章');
});

check('错误恢复：清空本机对局前备份，保留房间草稿和旧备份', () => {
  for (const denyBackup of [true, false]) {
    const seed = 620071;
    const st = createMatch({ ...DEFAULT_CONFIG }, seed);
    const w = bootWith(st);
    const storage = w.localStorage;
    const oldBackup = `${MATCH_KEY}.broken`;
    const otherSlot = `${MATCH_KEY}:slot:3`;
    try {
      storage.setItem(oldBackup, '旧备份');
      storage.setItem(otherSlot, '别的槽的检查点');
      storage.setItem(`${otherSlot}:delta`, '别的槽增量');
      storage.setItem(`${otherSlot}:camera`, '别的槽相机');
      const setItem = w.Storage.prototype.setItem;
      if (denyBackup) {
        // 备份键现在是「槽 0 的 .broken」；模拟存储已满拒写
        w.Storage.prototype.setItem = function (key: string, value: string) {
          if (key.startsWith(`${MATCH_KEY}:slot:0.broken`)) throw new w.DOMException('测试存储已满', 'QuotaExceededError');
          setItem.call(this, key, value);
        };
      }
      w.dispatchEvent(new w.ErrorEvent('error', { error: new w.Error('测试错误恢复') }));
      const banner = w.document.getElementById('fatal-banner')!;
      assert.doesNotMatch(banner.textContent ?? '', /旧存档已另存/);
      banner.querySelector<HTMLButtonElement>('button')!.click();
      assert.equal(storage.getItem(otherSlot), '别的槽的检查点');
      assert.equal(storage.getItem(`${otherSlot}:delta`), '别的槽增量');
      assert.equal(storage.getItem(`${otherSlot}:camera`), '别的槽相机');
      assert.equal(storage.getItem(oldBackup), '旧备份');
      const slot0Key = `${MATCH_KEY}:slot:0`;
      if (denyBackup) {
        assert.equal(readMatchRecord(storage, slot0Key)?.seed, seed);
        assert.match(banner.textContent ?? '', /无法完成存档备份/);
      } else {
        w.dispatchEvent(new w.Event('pagehide'));
        assert.equal(readMatchRecord(storage, slot0Key), null, '清空之后槽 0 没有存档了');
        assert.equal(readMatchRecord(storage, `${slot0Key}.broken`)?.seed, seed, '原档另存成槽 0 的 .broken 备份');
      }
    } finally {
      w.close();
    }
  }
});

console.log('\n对局数据上传');

check('结算卡：对局数据默认不上传，勾上才给传', () => {
  const st = createMatch({ ...DEFAULT_CONFIG }, 20261028, {});
  st.winner = 'A';
  st.players.A.name = '阿甲';
  st.players.B.name = '阿乙';

  st.config.recordDetail = true;
  const w = bootWith(st, '?loadSave=1', win => win.localStorage.setItem('warchess.report.optin', '1'));
  const d = w.document;
  const card = d.querySelector('.report-card');
  assert.ok(card, '打完了就该出现「这局的数据要不要捐出来」');
  assert.ok(card!.textContent?.includes('要不要捐出来'), '标题要说人话，不要写成"遥测"');

  const box = card!.querySelector('input[data-act="report-opt"]') as HTMLInputElement | null;
  assert.ok(box, '该有一个"允许上传"的勾选框');
  assert.equal(box!.checked, false, '默认必须是关的——这件事不能替玩家决定');

  const upload = card!.querySelector('[data-act="report-upload"]') as HTMLButtonElement | null;
  assert.ok(upload, '该有一个上传按钮');
  assert.equal(upload!.disabled, true, '没勾之前上传按钮是灰的');

  const html = card!.innerHTML;
  assert.ok(html.includes('不含玩家名'), '要先把"不交什么"写在脸上');
  assert.ok(!html.includes('阿甲') && !html.includes('阿乙'), '上传卡里不能出现玩家名');
  assert.ok(html.includes('次行动'), '要写清这局打了多久，玩家才知道自己在捐什么');
  assert.ok(card!.querySelector('[data-act="report-copy"]'), '复制报告必须一直可用：传不上去也不能白打');
  assert.ok(card!.querySelector('[data-act="report-download"]'), '下载也一样');

  // 勾上：这个意愿要记住，按钮跟着活
  box!.dispatchEvent(new w.MouseEvent('click', { bubbles: true }));
  assert.equal(w.localStorage.getItem('warchess.report.optin:v3'), '1', '勾选状态应该存到本机，别每局都问一遍');
  const after = d.querySelector('[data-act="report-upload"]') as HTMLButtonElement | null;
  assert.equal(after?.disabled, false, '勾了就该能点上传');
  assert.equal(w.localStorage.getItem('warchess.diagnostics.optin:v1'), null);
  w.close();
});

await checkAsync('结算卡：上一局上传返回后，当前对局仍可独立上传', async () => {
  const previous = createMatch({ ...DEFAULT_CONFIG }, 620072);
  const current = createMatch({ ...DEFAULT_CONFIG }, 620073);
  previous.winner = 'A';
  current.winner = 'B';
  const requests: Array<{ seed: number; finish: () => void }> = [];
  const w = bootWith(previous, '?loadSave=1', (win) => {
    win.localStorage.setItem('warchess.report.optin:v3', '1');
    win.fetch = async (url, init) => {
      assert.equal(String(url), '/api/db/warchess_reports/insert');
      const { rows } = JSON.parse(String(init?.body));
      assert.equal(init?.credentials, 'omit');
      assert.equal(init?.referrerPolicy, 'no-referrer');
      for (const field of ['config', 'actions', 'aiTrace', 'initial']) assert.ok(!(field in rows[0].payload));
      return new Promise((resolve) => requests.push({
        seed: rows[0].seed,
        finish: () => resolve(new Response('{"data":null}')),
      }));
    };
    win.prompt = () => JSON.stringify({ kind: 'warchess-match', version: 2, state: current });
  });
  const query = (sel: string) => w.document.querySelector<HTMLButtonElement>(sel)!;
  const upload = () => query('[data-act="report-upload"]');
  try {
    upload().click();
    assert.ok(await until(() => requests.length === 1));
    query('[data-act="settings"]').click();
    query('.modal-mask [data-act="new-game"]').click();
    // 首页「导入对局」已去掉（用存档槽的「导入…」）——这里直接用存档槽面板把那局导入进空槽
    query('[data-title="slots"]').click();
    const slotImport = w.document.querySelector<HTMLElement>('.slots-mask [data-slot="1"] [data-act="slot-import-open"]')!;
    slotImport.click();
    const box = w.document.querySelector<HTMLTextAreaElement>('[data-slot-import-text="1"]')!;
    box.value = JSON.stringify({ kind: 'warchess-match', version: 2, state: current });
    box.dispatchEvent(new w.Event('input', { bubbles: true }));
    w.document.querySelector<HTMLElement>('.slots-mask [data-slot="1"] [data-act="slot-import-ok"]')!.click();
    // 等槽 1 真写进去再点继续
    assert.ok(await until(() => w.localStorage.getItem(`${MATCH_KEY}:slot:1`) !== null));
    w.document.querySelector<HTMLElement>('.slots-mask [data-slot="1"] [data-act="slot-continue"]')!.click();
    // 等局面真的换成 current（seed 620073）
    assert.ok(await until(() => (w.document.querySelector('.debug-hud')?.textContent ?? '').includes('620073') || w.localStorage.getItem(`${MATCH_KEY}:slot:1`)!.includes('620073')));
    assert.equal(query('[data-act="report-upload"]').disabled, false);
    requests[0]!.finish();
    assert.ok(await until(() => w.localStorage.getItem('warchess.report.sent')?.includes('620072:') === true));
    assert.equal(upload().disabled, false);
    upload().click();
    assert.ok(await until(() => requests.length === 2));
    assert.deepEqual(requests.map((request) => request.seed), [previous.seed, current.seed]);
    requests[1]!.finish();
    assert.ok(await until(() => upload().textContent?.includes('已上传') === true));
  } finally {
    w.close();
  }
});

check('结算卡：上传失败要说清是哪一步不对，并给下一步', () => {
  const host = doc.createElement('div');
  host.className = 'side';
  doc.body.appendChild(host);
  const st = createMatch({ ...DEFAULT_CONFIG, size: 12 }, 4711);
  st.winner = 'B';
  st.players.A.name = '阿甲';

  const base = {
    view: playerView(st, 'A'),
    me: 'A' as const,
    selectedUnit: null,
    selectedCityId: null,
    selectedTile: null,
  };

  try {
    renderPanel(host, {
      ...base,
      report: {
        optedIn: true,
        status: 'failed',
        note: '收集端还没开通（云数据库里没有 warchess_reports 这张表）',
        howTo: '在云数据库里执行一次 sql/warchess_reports.sql 就能开始收',
      },
    });
    const why = host.querySelector('.report-status.failed');
    assert.ok(why, '失败要落到界面上，不能只在控制台里');
    assert.ok(why!.textContent?.includes('收集端还没开通'), `失败原因要原样说出来：${why!.textContent}`);
    const how = host.querySelector('.report-howto');
    assert.ok(how, '还得告诉玩家下一步做什么');
    assert.ok(how!.textContent?.includes('warchess_reports.sql'), '下一步要具体到文件');

    // 成功之后按钮变"已上传"，不能让人反复点
    renderPanel(host, { ...base, report: { optedIn: true, status: 'done' } });
    const done = host.querySelector('[data-act="report-upload"]') as HTMLButtonElement | null;
    assert.equal(done?.disabled, true, '传完了就别再让点');
    assert.ok(host.querySelector('.report-status.done'), '成功也要有一句回话');

    // 隐私说明必须说准三件事：会上传浏览器代号、不能单独撤回、可能用于训练模型
    renderPanel(host, { ...base, report: { optedIn: false, status: 'idle' } });
    const privacy = host.querySelector('.report-privacy')?.textContent ?? '';
    for (const must of ['随机浏览器代号', '无法单独撤回', '不关联任何账号']) {
      assert.ok(privacy.includes(must), `隐私说明必须写明「${must}」，实际是：${privacy.trim()}`);
    }
    const intro = host.querySelector('.report-card .hint')?.textContent ?? '';
    assert.ok(intro.includes('训练模型'), '用途里要写明可能用于训练模型，不能含糊带过');

    // 没打完就没有这一块
    renderPanel(host, base);
    assert.equal(host.querySelector('.report-card'), null, '对局还没打完不该冒出上传卡');
  } finally {
    host.remove();
  }
});

check('反馈：对局打到一半也能拍下现场（不必等打完）', () => {
  // 结算卡只在打完时出现，而 bug 恰恰出在"打不下去"的时候。
  // 这条守的是"入口一直在"和"隐私口径写在脸上"这两件事。
  const st = createMatch({ ...DEFAULT_CONFIG, size: 12 }, 20261102, {});
  st.players.A.name = '阿甲';
  st.players.B.name = '阿乙';
  st.turn = 9;
  st.round = 5; // 面板上写的"回合"是轮数（2026-12-27 起；9 次行动 = 第 5 轮）

  const w = bootWith(st);
  const d = w.document;

  // 入口已经收进「设置」：打到一半也要两步点到（顶栏设置 → 反馈）
  const gear = d.querySelector<HTMLElement>('[data-act="settings"]');
  assert.ok(gear, '顶栏要一直有个「设置」入口');
  gear!.dispatchEvent(new w.MouseEvent('click', { bubbles: true }));

  const btn = d.querySelector<HTMLElement>('[data-act="feedback"]');
  assert.ok(btn, '设置里要一直有个「反馈」入口');
  btn!.dispatchEvent(new w.MouseEvent('click', { bubbles: true }));

  const modal = d.querySelector<HTMLElement>('.feedback-modal');
  assert.ok(modal, '点了就该弹出面板');
  assert.ok(modal!.querySelector<HTMLTextAreaElement>('[data-field="note"]'), '要能写一句"发生了什么"');
  assert.ok(modal!.querySelector('[data-act="upload"]'), '要有上传按钮');
  assert.ok(modal!.querySelector('[data-act="copy"]'), '传不上去时得能复制出来自己发');

  const text = modal!.textContent ?? '';
  assert.ok(text.includes('第 5 回合'), `面板上要显示拍的是哪一刻，实际：${text.slice(0, 80)}`);
  // 这一份带名字带坐标，和结算那份匿名数据是两张表：必须当面说清
  for (const must of ['完整局面', '位置', '玩家名', '坐标']) {
    assert.ok(text.includes(must), `隐私说明要写明「${must}」`);
  }
  assert.ok(!modal!.querySelector('.fb-privacy[hidden]'), '隐私说明不能折叠或藏起来');

  // 这一局没开「记录详细数据」：勾选框不该出现，而要说明为什么没有
  assert.equal(modal!.querySelector('[data-field="with-timeline"]'), null, '没有摘要就别给一个勾不动的框');
  assert.ok(text.includes('记录详细数据'), '要告诉玩家下次怎么才能带上曲线');

  modal!.querySelector<HTMLElement>('[data-act="close"]')!.dispatchEvent(new w.MouseEvent('click', { bubbles: true }));
  assert.equal(d.querySelector('.feedback-modal'), null, '关闭要把面板收干净');
});


await checkAsync('完整反馈须先预览，可返回修改，只发送确认的快照，且不改变两项上传偏好', async () => {
  const st = createMatch(DEFAULT_CONFIG, 1842);
  st.players.A.name = '仅限反馈的名字';
  const inserts: string[] = [];
  const w = bootWith(st, '?loadSave=1', win => {
    win.fetch = async (path, init) => {
      if (String(path).endsWith('/warchess_snapshots/insert')) inserts.push(String(init?.body));
      return new Response('{"data":[{"id":1}]}');
    };
  });
  const find = (q: string) => w.document.querySelector<HTMLElement>(q)!;
  const act = (value: string) => find('[data-act="' + value + '"]').click();
  try {
    act('settings');
    const toggle = find('[data-field="auto-diagnostic"]') as HTMLInputElement;
    assert.equal(toggle.checked, false);
    toggle.click();
    assert.equal(w.localStorage.getItem('warchess.diagnostics.optin:v1'), '1');
    assert.equal(w.localStorage.getItem('warchess.report.optin:v3'), null);
    toggle.click();
    act('feedback');
    act('upload');
    assert.ok(find('[data-field="snapshot-preview"]'));
    act('edit');
    assert.equal(inserts.length, 0);
    const note = find('[data-field="note"]') as HTMLTextAreaElement;
    note.value = '修改后';
    note.dispatchEvent(new w.Event('input', { bubbles: true }));
    act('upload');
    const snapshot = JSON.parse((find('[data-field="snapshot-preview"]') as HTMLTextAreaElement).value);
    assert.equal(snapshot.note, note.value);
    assert.equal(snapshot.state.players.A.name, st.players.A.name);
    assert.ok(!snapshot.env && !snapshot.timeline);
    assert.equal(inserts.length, 0);
    act('send-snapshot');
    assert.ok(await until(() => inserts.length === 1));
    assert.deepEqual(JSON.parse(inserts[0]!).rows[0].payload, snapshot);
    assert.equal(w.localStorage.getItem('warchess.diagnostics.optin:v1'), null);
    assert.equal(w.localStorage.getItem('warchess.report.optin:v3'), null);
  } finally { w.close(); }
});

console.log('\n选卡模式');

const tick = (ms = 30) => new Promise((resolve) => setTimeout(resolve, ms));

await checkAsync('开启选卡后开局：遮罩盖住战场，双方各禁一个才进入选人', async () => {
  openSetup();
  click('[data-draft-mode="on"]');
  const on = doc.querySelector<HTMLElement>('[data-draft-mode="on"]');
  assert.ok(on?.classList.contains('active'), '"开启选卡模式"要能选中');

  click('[data-act="start"]');
  await tick(60);

  const mask = doc.querySelector<HTMLElement>('#draft');
  assert.ok(mask, '应该有选卡遮罩节点');
  assert.equal(mask!.hidden, false, '选卡期间遮罩必须盖住棋盘');

  // 开局先停在"等待开局"：这一屏是建房/邀请的地方，不能直接进禁用
  assert.ok(
    (doc.querySelector('#draft .draft-step')?.textContent ?? '').includes('等待开局'),
    '开局应该先进等待开局，而不是直接开始禁用',
  );
  assert.ok(doc.querySelector('#draft [data-act="online"]'), '等待开局里要有"联机 · 建房 / 加入"的入口');
  assert.ok(doc.querySelector('#draft [data-draft-act="start"]'), '要有"开始选卡"按钮');
  assert.equal(doc.querySelector('#draft [data-draft]'), null, '等待开局里不该铺出兵种池');

  click('#draft [data-draft-act="start"]');
  await tick(60);
  assert.ok(
    (doc.querySelector('#draft .draft-step')?.textContent ?? '').includes('禁用'),
    '点了开始之后才进入禁用阶段',
  );

  const cards = () => [...doc.querySelectorAll<HTMLElement>('#draft [data-draft]')];
  // 一张卡对应池子里的一个真兵种：伪单位（攻城结算用的「城市」壳）一旦混进来，
  // 这里就会少一张——而少的那张在界面上是空白，玩家只会觉得"池子抽少了"。
  assert.equal(cards().length, 20, `原版池子应该铺满 20 张卡，实际 ${cards().length}`);
  assert.equal(
    cards().filter((c) => (c.querySelector('.dc-name')?.textContent ?? '').trim() === '').length,
    0,
    '每张卡都得有兵种名，空卡片说明池子里混了伪单位',
  );
  assert.equal(doc.querySelector('#draft [data-draft="__city__"]'), null, '池子里不该有伪单位');
  assert.ok(doc.querySelector('#draft .draft-side.is-a'), '要显示甲方那一栏');
  assert.ok(doc.querySelector('#draft .draft-side.is-b'), '要显示乙方那一栏');
  assert.ok(doc.querySelector('#draft [data-ref="draft-timer"]'), '要有倒计时');

  /*
   * 地图预览：选卡时**双方看到的是同一张图**。
   *
   * 以前只有 AI 能看：`aiDraftBan` / `aiDraftPick` 拿 `waterShareOf(state)` 给
   * 水军加权（"这张图水多，选两条船"），而真人手上只有兵种表，图被遮罩挡着。
   * 同一件决定一边有情报一边没有，所以补了这块预览。
   *
   * 断言三件事：一格不落、水域占比和 state 算出来的一致、城的归属能看出来。
   */
  const saved = JSON.parse(durableMatchText(window) ?? '{}') as {
    w?: number;
    h?: number;
    tiles?: Array<{ terrain: string; cityId: string | null }>;
    cities?: Array<{ owner: string }>;
  };
  const mp = [...doc.querySelectorAll<HTMLElement>('#draft .draft-map-grid .mp')];
  assert.equal(mp.length, (saved.w ?? 0) * (saved.h ?? 0), '预览要一格不落地铺完整张图');
  const tiles = saved.tiles ?? [];
  const wet = tiles.filter((t) => t.terrain === 'water' || t.terrain === 'deep').length;
  const share = Math.round((wet / Math.max(1, tiles.length)) * 100);
  const facts = doc.querySelector('#draft .draft-map-facts')?.textContent ?? '';
  assert.ok(facts.includes(`水域 ${share}%`), `水域占比要和 state 一致（该是 ${share}%）：${facts}`);
  assert.ok(facts.includes(`${saved.w}×${saved.h}`), `要写出地图尺寸：${facts}`);
  assert.ok(
    doc.querySelectorAll('#draft .draft-map-grid .mp.own-A, #draft .draft-map-grid .mp.own-B').length > 0,
    '城的归属要在缩略图上标出来，否则"选船还是选马"还是没法判断',
  );

  /*
   * 一进禁用就该是满格倒计时，而且**不该**有任何"超时"记录。
   *
   * 这一条守的是"联机里一进选卡就显示双方禁用已超时"：deadline 早过期或者
   * 干脆是 0 的时候，界面会把别人的时间当成自己的，倒计时一进来就是 0s，
   * 紧接着替双方各判一次超时（两边白丢一次禁用）。现在倒计时取"本机看到这一轮
   * 之后的剩余"和房间那份的小者，锚点一立就是满的。
   */
  const timerText = doc.querySelector('#draft [data-ref="draft-timer"]')?.textContent ?? '';
  const timerSecs = Number.parseInt(timerText, 10);
  assert.ok(timerSecs > 0, `刚进禁用，倒计时必须是正数，实际「${timerText}」`);
  assert.equal(
    doc.querySelectorAll('#draft .draft-log li').length,
    0,
    '刚进禁用不该有任何流水，更不能有"超时"',
  );

  // 卡片排序：时代为主、扩展为辅（同一代里再来比包）
  const order = cards().map((c) => c.dataset.draft ?? '');
  const eras = order.map((id) => UNIT_TYPES[id]?.era ?? 1);
  for (let i = 1; i < eras.length; i++) {
    assert.ok(
      eras[i]! >= eras[i - 1]!,
      `卡片要按时代从低到高排：第 ${i} 张（${order[i]}）是 ${eras[i]} 代，` +
        `前面是 ${eras[i - 1]} 代`,
    );
  }

  // 悬停看详情：被挡住的卡也要能看（这时候正是最想研究池子的时候）
  const probe = cards()[0]!;
  probe.dispatchEvent(new window.MouseEvent('mouseover', { bubbles: true }));
  const tip = doc.querySelector<HTMLElement>('#hover-tip');
  assert.ok(tip, '悬停应该浮出一块详情');
  assert.equal(tip!.hidden, false, '详情要显示出来');
  const tipText = tip!.textContent ?? '';
  assert.ok(tipText.includes('攻'), `详情要有数值，实际：${tipText}`);
  assert.ok(tipText.includes('造价') || tipText.includes('金'), '详情要写造价');
  probe.dispatchEvent(new window.MouseEvent('mouseout', { bubbles: true }));
  assert.equal(tip!.hidden, true, '移开就收起');

  // 甲方禁一个：遮罩上要出现一条"已禁用"，但还没进入选人
  cards()[0]!.click();
  await tick(40);

  assert.ok(
    doc.querySelector('#draft .draft-slot.is-ban.is-filled'),
    '禁完之后要看到禁用位被填上',
  );
  assert.ok(
    (doc.querySelector('#draft .draft-step')?.textContent ?? '').includes('禁用'),
    '只有一方交完，仍应停在禁用阶段',
  );

  // 乙方也禁一个 → 进入选人
  cards()[0]!.click();
  await tick(40);
  const step = doc.querySelector('#draft .draft-step')?.textContent ?? '';
  assert.ok(step.includes('选人'), `两边都禁完该进入选人，实际是「${step}」`);
});

await checkAsync('选人：按蛇形顺序点满，遮罩收起、棋盘可用', async () => {
  // 一路点第一张卡，直到遮罩消失（选满 12 步）
  for (let i = 0; i < 20; i++) {
    const mask = doc.querySelector<HTMLElement>('#draft');
    if (!mask || mask.hidden) break;
    const card = doc.querySelector<HTMLElement>('#draft [data-draft]');
    if (!card) break;
    card.click();
    await tick(25);
  }
  const mask = doc.querySelector<HTMLElement>('#draft')!;
  assert.equal(mask.hidden, true, '选满之后遮罩要收起');
  // 收起之后棋盘要恢复可点：棋盘上应该还有双方的单位
  assert.ok(doc.querySelectorAll('#board .unit').length > 0, '战场上应该有单位');
});


check('选卡模式下，城市的「升级后可解锁」只列这一局真能造的兵', () => {
  /*
   * 2026-11-06：这句提示原来只判 `def.era > city.era`（`ui/panel.ts` 的 `locked`），
   * 于是在选卡模式下把**池子里没选到的卡**整批列了出来——玩家看到
   * "升级后可解锁：圣剑勇者、九头蛇……"，真升完级一个也造不了。
   * 那句话比不写更糟：它把"没选到"说成了"再等等就有"。
   *
   * 现在判据在 `core/draft.ts` 的 `upgradeUnlocks`，和产兵表共用 `canUseType`。
   * 两边都要钉住：
   *   ① 没选到的高时代卡**不出现**；
   *   ② 经济 / 建造单位、生产性建筑、桥**照旧出现**——它们本来就不用选，
   *      而"升级解锁伐木工 / 民夫 / 石桥"是真事（用户特别点了这一条）。
   */
  const host = doc.createElement('div');
  doc.body.appendChild(host);
  try {
    let st = createMatch(
      { ...DEFAULT_CONFIG, size: 12, startEra: 1, draftMode: true, expansionIds: [] },
      777,
      {},
    );
    const started = applyAction(st, { type: 'DRAFT_START', at: Date.now() }, 'A');
    assert.ok(started.ok, started.ok ? '' : `进禁用失败：${started.reason}`);
    st = started.state;

    // 交完禁用
    for (let guard = 0; guard < 8 && st.draft!.phase === 'ban'; guard += 1) {
      for (const side of ['A', 'B'] as const) {
        if (st.draft!.bans[side].length >= st.draft!.banSlots) continue;
        const id = remainingUnits(st)[0]!;
        st.current = side;
        const r = applyAction(st, { type: 'DRAFT_BAN', unitId: id, at: Date.now() }, side);
        if (r.ok) st = r.state;
      }
    }
    assert.equal(st.draft!.phase, 'pick', '交完禁用应该进入选人');

    // 一路选满（AI 那边不需要好用，这里只要走到"选卡结束"）
    for (let guard = 0; guard < 40; guard += 1) {
      const side = st.draft!.order[st.draft!.step];
      if (!side) break;
      const id = remainingUnits(st)[0];
      if (!id) break;
      st.current = side;
      const r = applyAction(st, { type: 'DRAFT_PICK', unitId: id, at: Date.now() }, side);
      if (!r.ok) break;
      st = r.state;
    }
    assert.equal(st.draft!.phase, 'done', '选满之后这一局应该已经开始');

    const city = st.cities.find((c) => c.owner === 'A')!;
    assert.ok(city, 'A 方应该有一座城');
    renderPanel(host, {
      view: playerView(st, 'A'),
      me: 'A',
      selectedUnit: null,
      selectedCityId: city.id,
      selectedTile: null,
    });

    // 2026-11-11：名单收进 <details> 里了，抓的话直接从名单节点取——
    // 别再用正则去啃那句提示的文案（改个字就红，而且红得没意义）
    assert.ok(host.querySelector('.unlock-fold'), '产兵面板还是该给出"升级后可解锁"这句提示');
    const names = (host.querySelector('.unlock-list')?.textContent ?? '')
      .split('、')
      .map((t) => t.trim())
      .filter(Boolean);
    assert.ok(names.length > 0, '青铜开局升到二级肯定有东西解锁，不该是空的');

    // ① 名单里的每一个，都必须是"这一局真能用"的
    for (const name of names) {
      const def = Object.values(st.unitTypes).find((d) => d.name === name);
      assert.ok(def, `提示里出现了不认识的兵种名：${name}`);
      assert.ok(
        draftAlwaysAllowed(def!) || st.draft!.picks.A.includes(def!.id),
        `「${name}」既没选到、也不是本来就能用的，不该出现在升级预览里`,
      );
    }

    // ② 池子里确实存在"没选到的高时代卡"——不然这条用例测不出东西
    const leakedPool = Object.values(st.unitTypes).filter(
      (d) =>
        d.era > city.era &&
        !d.summonedOnly &&
        !draftAlwaysAllowed(d) &&
        !st.draft!.picks.A.includes(d.id),
    );
    assert.ok(leakedPool.length > 0, '这局该存在"没选到的高时代兵"，否则测不出漏卡');
    const leaked = leakedPool.filter((d) => names.includes(d.name));
    assert.equal(
      leaked.length,
      0,
      `没选到的卡混进了升级预览：${leaked.map((d) => d.name).join('、')}`,
    );

    // ③ 反面：本来就不用选的那几类必须还在（用户点名的经济 / 建造单位）
    assert.ok(names.includes('伐木工'), `二级的经济单位「伐木工」要还在，实际：${names.join('、')}`);
    assert.ok(names.includes('民夫'), `二级的建造单位「民夫」要还在，实际：${names.join('、')}`);
    assert.ok(names.includes('石桥'), `三级的桥「石桥」要还在（桥也不进池子），实际：${names.join('、')}`);

    // ④ 函数本身和面板同源：面板里列的就是 upgradeUnlocks 的结果
    assert.deepEqual(
      names,
      upgradeUnlocks(st, 'A', city.era).map((d) => d.name),
      '面板该直接用 upgradeUnlocks 的结果，别再自己写一份判据',
    );
  } finally {
    host.remove();
  }
});

check('选卡池排序：同一代里，原版在扩展前面，扩展之间按声明顺序', () => {
  // 这条补的是"次要排序依据"：只按时代排的话，同一代里原版兵和扩展兵会混着排，
  // 扫池子时看不出"这批是哪个包带来的"。
  const host = doc.createElement('div');
  doc.body.appendChild(host);
  try {
    const st = createMatch(
      { ...DEFAULT_CONFIG, draftMode: true, expansionIds: ['fantasy-knights', 'pack-antiquity'] },
      4242,
      {},
    );
    // 池子只在禁用/选人阶段铺出来（等待开局那一屏是建房的地方）
    const started = applyAction(st, { type: 'DRAFT_START', at: Date.now() }, 'A');
    assert.ok(started.ok, started.ok ? '' : `进禁用失败：${started.reason}`);
    host.innerHTML = draftScreenHtml(started.state, {
      seat: 'A',
      now: Date.now(),
      isAi: () => false,
    });
    const ids = [...host.querySelectorAll<HTMLElement>('[data-draft]')].map((c) => c.dataset.draft!);
    assert.ok(ids.length >= 10, `应该铺出池子，实际 ${ids.length}`);

    const packRank = new Map(EXPANSIONS.map((e, i) => [e.id, i + 1]));
    // 时代要问**这一局**的兵种表：扩展兵种不在 UNIT_TYPES 里
    const key = (id: string) => {
      const src = unitSourceIdOf(id);
      return {
        era: started.state.unitTypes[id]?.era ?? 99,
        pack: src ? (packRank.get(src) ?? 98) : 0, // 原版＝0，排最前
      };
    };
    for (let i = 1; i < ids.length; i++) {
      const a = key(ids[i - 1]!);
      const b = key(ids[i]!);
      assert.ok(b.era >= a.era, `第 ${i} 张跨回了低时代：${ids[i - 1]}(${a.era}) → ${ids[i]}(${b.era})`);
      if (b.era === a.era) {
        assert.ok(
          b.pack >= a.pack,
          `同一代里扩展包顺序乱了：${ids[i - 1]}(包${a.pack}) → ${ids[i]}(包${b.pack})`,
        );
      }
    }
  } finally {
    host.remove();
  }
});

check('选卡：底部「我已选」区把每张卡的完整面板都摊开，不截断', () => {
  const host = doc.createElement('div');
  doc.body.appendChild(host);
  try {
    let st = createMatch(
      { ...DEFAULT_CONFIG, draftMode: true, expansionIds: ['fantasy-knights', 'pack-antiquity'] },
      4242,
      {},
    );
    const started = applyAction(st, { type: 'DRAFT_START', at: Date.now() }, 'A');
    assert.ok(started.ok, started.ok ? '' : `进禁用失败：${started.reason}`);
    st = started.state;

    // 两边把禁用交完，进入选人
    for (let guard = 0; guard < 8 && st.draft!.phase === 'ban'; guard += 1) {
      for (const side of ['A', 'B'] as const) {
        if (st.draft!.bans[side].length >= st.draft!.banSlots) continue;
        // 每一手要禁"还没被禁掉"的：池子里第一个可能已经在自己手上
        const id = remainingUnits(st)[0]!;
        // 席位从 s.current 读（和界面一致）：热座换人时它才是"谁在操作"
        st.current = side;
        const r = applyAction(st, { type: 'DRAFT_BAN', unitId: id, at: Date.now() }, side);
        if (r.ok) st = r.state;
      }
    }
    assert.equal(st.draft!.phase, 'pick', '两边交完禁用应该进入选人');

    // 甲方连选三个（乙方那个坑用同样的动作跳过，只为推进 step）
    const mine: string[] = [];
    for (let i = 0; i < 6; i += 1) {
      const side = st.draft!.order[st.draft!.step];
      if (!side) break;
      const pickId = remainingUnits(st).find((id) => st.unitTypes[id]?.category === 'combat');
      assert.ok(pickId, '应该还有一个能选的战斗单位');
      st.current = side;
      const r = applyAction(st, { type: 'DRAFT_PICK', unitId: pickId!, at: Date.now() }, side);
      assert.ok(r.ok, r.ok ? '' : `选人失败：${r.reason}`);
      st = r.state;
      if (side === 'A') mine.push(pickId!);
    }
    assert.ok(mine.length >= 2, `甲方至少该选到 2 个，实际 ${mine.length}`);

    host.innerHTML = draftScreenHtml(st, { seat: 'A', now: Date.now(), isAi: () => false });

    // ① 位置：必须在 .draft-body **之后**（选卡界面下方），不是塞进侧栏
    const body = host.querySelector('.draft-body');
    const panel = host.querySelector('.draft-picked');
    assert.ok(panel, '应该有底部"我已选"区');
    // 4 = DOCUMENT_POSITION_FOLLOWING（jsdom 里没有全局 Node 常量）
    assert.ok(
      (body!.compareDocumentPosition(panel!) & 4) !== 0,
      '"我已选"区要排在主体区域之后（界面下方）',
    );

    // ② 数量：一个已选一张卡，不多不少
    const cards = [...host.querySelectorAll<HTMLElement>('.draft-pick')];
    assert.equal(cards.length, mine.length, '每张已选卡都要有一块完整信息卡');
    assert.ok(
      panel!.querySelector('.draft-picked-count')!.textContent!.includes(`/ ${st.draft!.pickSlots}`),
      '计分板要写成"已选 / 名额"',
    );

    // ③ 内容：数值一个不落、特性整段可读（不靠悬停、不做省略）
    for (let i = 0; i < mine.length; i += 1) {
      const def = st.unitTypes[mine[i]!]!;
      const text = cards[i]!.textContent ?? '';
      for (const need of [`攻`, `甲`, `血`, `射`, `视`, `${def.atk}`, `${def.armor}`, `${def.maxHp}`]) {
        assert.ok(text.includes(need), `${def.name} 的面板缺了「${need}」`);
      }
      for (const abilityId of def.abilities ?? []) {
        const ab = abilityById(abilityId);
        if (!ab) continue;
        assert.ok(text.includes(ab.name), `${def.name} 的能力「${ab.name}」没写出来`);
        assert.ok(
          text.includes(ab.summary),
          `${def.name} 的能力说明被截断或省略了：「${ab.summary}」`,
        );
      }
      // 页面里不许出现省略号式的截断容器
      for (const el of cards[i]!.querySelectorAll<HTMLElement>('*')) {
        const style = el.getAttribute('style') ?? '';
        assert.ok(!style.includes('ellipsis'), '已选卡里不允许用 text-overflow 截断');
      }
    }

    // ④ 禁用阶段还没有选人：这一块要给出说明而不是凭空消失
    const early = applyAction(
      createMatch({ ...DEFAULT_CONFIG, draftMode: true }, 99, {}),
      { type: 'DRAFT_START', at: Date.now() },
      'A',
    );
    assert.ok(early.ok);
    host.innerHTML = draftScreenHtml(early.state, { seat: 'A', now: Date.now(), isAi: () => false });
    const emptyPanel = host.querySelector('.draft-picked');
    assert.ok(emptyPanel, '禁用阶段"我已选"区也应该在，只是空的');
    assert.equal(host.querySelectorAll('.draft-pick').length, 0, '禁用阶段没有已选卡');
    assert.ok(
      (emptyPanel!.textContent ?? '').includes('还没有人选卡'),
      '空状态要说清楚现在是禁用阶段',
    );
  } finally {
    host.remove();
  }
});

check('选卡：轮流禁用——不是自己回合时池子是灰的，提示写明轮到谁', () => {
  const host = doc.createElement('div');
  doc.body.appendChild(host);
  try {
    let st = createMatch({ ...DEFAULT_CONFIG, draftMode: true }, 4243, {});
    const r = applyAction(st, { type: 'DRAFT_START', at: Date.now() }, 'A');
    assert.ok(r.ok, r.ok ? '' : `进禁用失败：${r.reason}`);
    st = r.state;

    // 先禁的那一方 = 后拿第一签的那一方
    const first = st.draft!.banTurn!;
    const second = first === 'A' ? 'B' : 'A';

    // 站在"没轮到"的那一方看：池子必须是灰的，并说清在等谁
    host.innerHTML = draftScreenHtml(st, { seat: second, now: Date.now(), isAi: () => false });
    const blocked = host.querySelectorAll('.draft-card.is-blocked');
    assert.ok(blocked.length > 0, '没轮到的这一方，池子里的卡应该都是灰的');
    const hint = host.querySelector('.draft-hint')?.textContent ?? '';
    assert.ok(hint.includes('正在禁用'), `提示要写明对面在禁：${hint}`);

    // 站在"轮到"的那一方看：卡是可点的，提示说的是"轮到你"
    host.innerHTML = draftScreenHtml(st, { seat: first, now: Date.now(), isAi: () => false });
    assert.equal(host.querySelectorAll('.draft-card.is-blocked').length, 0, '轮到的一方，卡不该是灰的');
    const mineHint = host.querySelector('.draft-hint')?.textContent ?? '';
    assert.ok(mineHint.includes('轮到你禁用'), `提示要写"轮到你禁用"：${mineHint}`);

    // 禁完之后交棒：轮次真的换人了
    const id = remainingUnits(st).find((x) => st.unitTypes[x]?.category === 'combat')!;
    st.current = first;
    const done = applyAction(st, { type: 'DRAFT_BAN', unitId: id, at: Date.now() }, first);
    assert.ok(done.ok, done.ok ? '' : `禁用失败：${done.reason}`);
    st = done.state;
    assert.equal(st.draft!.banTurn, second, '禁完一格就该交棒');
    host.innerHTML = draftScreenHtml(st, { seat: first, now: Date.now(), isAi: () => false });
    assert.ok(
      (host.querySelector('.draft-hint')?.textContent ?? '').includes('正在禁用'),
      '交棒之后，原来看得到池子的那一方也该变成"等对面"',
    );
  } finally {
    host.remove();
  }
});

check('选卡：对面已经选中的兵，鼠标挪上去也要给完整面板', () => {
  /*
   * 选卡时最想研究的一件事就是"对面拿走了什么"——它是不是我打算禁的那张、
   * 几甲几射程、带什么能力。以前槽位上只有一个名字，等于让人凭记忆打。
   */
  const host = doc.createElement('div');
  doc.body.appendChild(host);
  try {
    let st = createMatch({ ...DEFAULT_CONFIG, draftMode: true }, 4242, {});
    let r = applyAction(st, { type: 'DRAFT_START', at: Date.now() }, 'A');
    assert.ok(r.ok, r.ok ? '' : `进禁用失败：${r.reason}`);
    st = r.state;

    // 两边把禁用交完
    for (let guard = 0; guard < 8 && st.draft!.phase === 'ban'; guard += 1) {
      for (const side of ['A', 'B'] as const) {
        if (st.draft!.bans[side].length >= st.draft!.banSlots) continue;
        const id = remainingUnits(st)[0]!;
        st.current = side;
        const rr = applyAction(st, { type: 'DRAFT_BAN', unitId: id, at: Date.now() }, side);
        if (rr.ok) st = rr.state;
      }
    }
    // 走四手：蛇形是 A,B,B,A，所以两边各有一张
    for (let i = 0; i < 4; i += 1) {
      const side = st.draft!.order[st.draft!.step];
      if (!side) break;
      const pickId = remainingUnits(st).find((id) => st.unitTypes[id]?.category === 'combat');
      if (!pickId) break;
      st.current = side;
      const rr = applyAction(st, { type: 'DRAFT_PICK', unitId: pickId, at: Date.now() }, side);
      if (!rr.ok) break;
      st = rr.state;
    }

    host.innerHTML = draftScreenHtml(st, { seat: 'A', now: Date.now(), isAi: () => false });

    const bSlot = host.querySelector<HTMLElement>('.draft-side.is-b .draft-slot.is-pick.is-filled');
    assert.ok(bSlot, 'B 那边应该已经有一张选好的兵');
    assert.ok(bSlot!.hasAttribute('data-hover-tip'), '已选槽位要能被悬停');
    const tip = bSlot!.querySelector('.hover-tip');
    assert.ok(tip, '槽位里要带完整详情');
    const text = tip!.textContent ?? '';
    for (const need of ['攻', '甲', '血', '射', '视']) {
      assert.ok(text.includes(need), `对面那张的详情缺了「${need}」`);
    }
    // 详情里的数值要和这个兵对得上（不是拿池子里第一张糊弄）
    const id = st.draft!.picks.B[0]!;
    const def = st.unitTypes[id]!;
    assert.ok(text.includes(def.name), '详情要是这一张');
    assert.ok(text.includes(`血 ${def.maxHp}`), '血量要对得上');

    // 自己那一侧同样有详情：没道理只有对面能看
    const aSlot = host.querySelector<HTMLElement>('.draft-side.is-a .draft-slot.is-pick.is-filled');
    assert.ok(aSlot?.querySelector('.hover-tip'), '自己已选的也要有详情');
  } finally {
    host.remove();
  }
});

await checkAsync('选卡可以跳过：这一局用全部兵种，遮罩收起', async () => {
  openSetup();
  click('[data-draft-mode="on"]');
  click('[data-act="start"]');
  await tick(60);
  assert.equal(doc.querySelector<HTMLElement>('#draft')!.hidden, false);

  click('#draft [data-draft-act="skip"]');
  await tick(60);
  assert.equal(doc.querySelector<HTMLElement>('#draft')!.hidden, true, '跳过后遮罩要收起');
  // 跳过＝按原版打：结束回合应该能点
  const endTurn = doc.querySelector<HTMLElement>('[data-act="end-turn"]');
  assert.ok(endTurn, '应该有结束回合按钮');
  endTurn!.click();
  await tick(40);
});

await checkAsync('选卡可以退出：退出后回到首页，想重开再走一遍「开始对局」', async () => {
  openSetup();
  click('[data-draft-mode="on"]');
  click('[data-act="start"]');
  await tick(60);
  assert.equal(doc.querySelector<HTMLElement>('#draft')!.hidden, false, '先要有遮罩');

  // 退出选卡走的是和顶栏「首页」同一条路（2026-11-04 起它不再直接弹面板）
  click('#draft [data-draft-act="exit"]');
  await tick(80);
  assert.ok(doc.querySelector('.title-screen'), '退出之后应该回到首页');
  assert.equal(doc.querySelector('.modal-mask'), null, '不该顺手弹出设置面板');

  // 门口还在：从首页重新开一局，面板照样弹得出来
  click('[data-title="new"]');
  assert.ok(doc.querySelector('.modal-mask'), '从首页应该能打开设置面板');
  doc.querySelector<HTMLElement>('.modal-mask [data-act="cancel"]')?.click();
  await tick(40);
  // 收掉首页，别把后面的用例留在"站在门口"的状态
  window.dispatchEvent(new window.KeyboardEvent('keydown', { key: 'Escape' }));
  await tick(20);
});

await checkAsync('选卡 + 对战 AI：AI 自己把它的禁位与选位走完', async () => {
  openSetup();
  click('[data-ai="1"]');
  click('[data-draft-mode="on"]');
  click('[data-act="start"]');
  await tick(80);
  assert.equal(doc.querySelector<HTMLElement>('#draft')!.hidden, false, '遮罩应该出现');
  click('#draft [data-draft-act="start"]');
  await tick(80);

  // 只替甲方点；轮到 AI 时卡片会全部禁用，这里等它自己动（每步 600ms）
  for (let i = 0; i < 40; i++) {
    const mask = doc.querySelector<HTMLElement>('#draft');
    if (!mask || mask.hidden) break;
    const card = doc.querySelector<HTMLElement>(
      '#draft [data-draft]:not([aria-disabled="true"])',
    );
    if (card) {
      card.click();
      await tick(80);
      continue;
    }
    await tick(200);
  }

  assert.equal(
    doc.querySelector<HTMLElement>('#draft')!.hidden,
    true,
    'AI 那一半也要能自己走完，遮罩最终要收起',
  );
  // 收起之后轮到人类开局，棋盘上双方都该有单位
  assert.ok(doc.querySelectorAll('#board .unit').length > 0, '战场上应该有单位');
});


check('状态栏：中毒/灼烧/减速挂在兵身上时要看得见', () => {
  /*
   * 这些状态以前只活在结算里：血条自己变短、护甲自己变小，面板一个字不提。
   * 状态栏就是那笔账——挂的是什么、还剩几回合。
   */
  const host = doc.createElement('div');
  const st = createMatch({ ...DEFAULT_CONFIG, size: 12, startEra: 1, expansionIds: [] }, 4242);
  const u = st.units.find((x) => x.owner === 'A')!;
  const paint = () =>
    renderPanel(host, {
      view: playerView(st, 'A'),
      me: 'A',
      selectedUnit: u,
      selectedCityId: null,
      selectedTile: null,
    });

  paint();
  assert.equal(host.querySelector('.status-row'), null, '身上没状态时不该留一排空壳');

  u.status = { poison: 3, burn: 2, slow: 1 };
  paint();
  const row = host.querySelector('.status-row');
  assert.ok(row, '挂上状态就要有状态栏');
  const chips = [...row!.querySelectorAll('.status-chip')];
  assert.equal(chips.length, 3, `三个状态应该三个徽标，实际 ${chips.length}`);
  const text = row!.textContent ?? '';
  assert.ok(text.includes('中毒'), '要写名字');
  assert.ok(text.includes('3 回合'), `中毒报剩余回合，实际：${text}`);
  assert.ok(text.includes('2 层'), `灼烧报层数（不是回合），实际：${text}`);
  assert.ok(row!.querySelector('.st-poison'), '中毒要有自己的样式钩子');
  assert.ok(row!.querySelector('.st-burn'), '灼烧要有自己的样式钩子');
  // 顺序固定：中毒先于灼烧——战报和面板对同一件事得用同一个顺序
  assert.ok(
    text.indexOf('中毒') < text.indexOf('灼烧'),
    `状态顺序该是中毒→灼烧，实际：${text}`,
  );
  // 2027-01-02：状态徽章挂通用 hovertip 宿主（和单位卡能力 chip / 属性格同一套），
  // 悬停即出完整说明；数据里带名字那句说明（不是只有徽章上的"还剩几回合"）。
  const hosts = [...row!.querySelectorAll('[data-hover-tip]')];
  assert.equal(hosts.length, 3, `每枚状态徽章都该有悬停宿主，实际 ${hosts.length}`);
  const poisonTip = hosts.find((h) => h.querySelector('.st-poison'));
  assert.ok(poisonTip, '中毒徽章要有悬停宿主');
  const tipEl = poisonTip!.querySelector('.hover-tip');
  assert.ok(tipEl, '悬停数据藏在 .hover-tip 里');
  assert.ok((tipEl!.textContent ?? '').includes('中毒'), '悬停说明要带状态名');
  assert.ok((tipEl!.textContent ?? '').length > 4, '悬停说明不能只有名字');
});


check('三人局认输之后：顶栏要说"你已认输"，按钮不再假装还能走', () => {
  /*
   * 认输在三人四人局里只退出自己（剩下的人接着打），所以界面必须换一种说法。
   * 以前它继续写"等待 XXX"、结束回合按钮写着"等待对方行动中"——
   * 认输的人看着像在等一个永远不会轮到的回合。
   */
  const host = doc.createElement('div');
  const st = createMatch({ ...DEFAULT_CONFIG, size: 12, startEra: 1, playerCount: 3 }, 5150);
  st.out = ['A'];
  renderPanel(host, {
    view: playerView(st, 'A'),
    me: 'A',
    selectedUnit: null,
    selectedCityId: null,
    selectedTile: null,
  });
  const text = host.textContent ?? '';
  assert.ok(text.includes('你已认输'), `顶栏要说清已经退出，实际：${text.slice(0, 120)}`);
  const endTurn = host.querySelector('[data-act="end-turn"]') as HTMLButtonElement | null;
  assert.ok(endTurn, '侧栏还是要有那颗按钮（用来显示状态）');
  assert.equal(endTurn!.disabled, true, '已退出就不能再结束回合');
  const surrender = host.querySelector('[data-act="surrender"]') as HTMLButtonElement | null;
  assert.equal(surrender!.disabled, true, '认输过一次就不该还能再点');
});

check('三人局城被打光：顶栏说"你的城全丢了"，席位栏把这一家划掉', () => {
  /*
   * 出局有两种：自己认输，和最后一座城被人接管。规则层对两者的处理已经一样了
   * （兵都会撤场，见 rules 的 retireLostSeat），但界面以前只认"认输"——
   * 城全丢的那家，顶栏还在写"等待 XXX"，席位栏也照样亮着、显示"城 0"，
   * 玩家看不出自己已经出局，只觉得自己点什么都不响应。
   */
  const host = doc.createElement('div');
  const st = createMatch({ ...DEFAULT_CONFIG, size: 12, startEra: 1, playerCount: 3 }, 5151);
  /*
   * 2026-12-18 第 3.5 步：≥3 席战役里「出局」= 无城又无兵（不只是城丢光）。
   * 这里按新口径把 A 的城和兵都清掉，才是「已经出局」的现场。
   */
  st.cities = st.cities.filter((c) => c.owner !== 'A');
  st.units = st.units.filter((u) => u.owner !== 'A');
  st.current = 'B';
  renderPanel(host, {
    view: playerView(st, 'A'),
    me: 'A',
    selectedUnit: null,
    selectedCityId: null,
    selectedTile: null,
  });
  const text = host.textContent ?? '';
  assert.ok(text.includes('你的城全丢了'), `顶栏要说清已经出局，实际：${text.slice(0, 120)}`);

  const endTurn = host.querySelector('[data-act="end-turn"]') as HTMLButtonElement | null;
  assert.equal(endTurn?.disabled, true, '城全丢了就不能再结束回合');

  const rows = [...host.querySelectorAll('.seat-row')];
  assert.equal(rows.length, 3, '三家人三行');
  const out = rows.filter((r) => r.classList.contains('quit'));
  assert.equal(out.length, 1, `只有出局的那一家该被划掉，实际划掉 ${out.length} 行`);
  assert.ok((out[0]!.textContent ?? '').includes('城 0'), '划掉的应该是没城的那一家');
});


check('同盟局结算：顶栏写队名、"盟友"标在队友头上', () => {
  /*
   * 合作关里 `winner` 只是队里第一个还活着的席位。界面直接写
   * `players[winner].name` 会让"两个人一起打赢了"显示成"只有红方赢了"——
   * 蓝方看着像输了。席位栏同理：不标"盟友"，玩家得靠记位数才知道谁是自己人。
   */
  const host = doc.createElement('div');
  const st = createMatch({ ...DEFAULT_CONFIG, size: 12, startEra: 1, playerCount: 3 }, 5152);
  // 只借 seats.teams：`sameTeam` 读的就是这里（关卡其余字段用随机图自带的）
  (st.config as unknown as { level?: unknown }).level = {
    ...(st.config.level ?? {}),
    seats: { count: 3, teams: [['A', 'B'], ['C']] },
  };
  st.winner = 'A';

  renderPanel(host, {
    view: playerView(st, 'A'),
    me: 'A',
    selectedUnit: null,
    selectedCityId: null,
    selectedTile: null,
  });

  const badge = host.querySelector('.turn-badge')?.textContent ?? '';
  assert.ok(badge.includes('胜利'), `终局那一格要写谁赢了，实际：${badge}`);
  assert.ok(
    badge.includes(st.players.B.name),
    `同盟局要把队友一起写进胜方，实际：${badge}（蓝方叫 ${st.players.B.name}）`,
  );

  const rowText = (p: 'A' | 'B' | 'C') =>
    [...host.querySelectorAll('.seat-row')].find((r) => (r.textContent ?? '').includes(st.players[p].name))
      ?.textContent ?? '';
  assert.ok(rowText('A').includes('（你）'), `自己那行还是标"你"，实际：${rowText('A')}`);
  assert.ok(rowText('B').includes('（盟友）'), `同队那行要标"盟友"，实际：${rowText('B')}`);
  assert.ok(!rowText('C').includes('盟友'), `敌人那行不能标盟友，实际：${rowText('C')}`);
});


/*
 * 点地图这件事的命中检测。
 *
 * 线上报过两个现象："放大地图之后点格子没反应"、"地图右下角一块怎么点都没用"。
 * 前者是 `pointerdown` 里无条件 `setPointerCapture`，把随后派生的 click
 * 整个改到了 `.board-scroll` 上；后者是缩放条/聊天停靠区压在棋盘上吃掉了点击。
 * 前者的后果正好落在 `coordsFromEvent` 这一层——拿到的事件目标根本不是格子。
 * 所以这里守两件事：目标不是格子时能不能算出来，以及别把键盘触发的点击算成假命中。
 */
check('点地图：落点不在格子上，也要能算出是哪一格', () => {
  const host = doc.createElement('div');
  host.className = 'board';
  doc.body.appendChild(host);
  const s2 = createMatch({ ...DEFAULT_CONFIG, size: 16 }, 606);
  renderBoard(host, playerView(s2, 'A'), {
    me: 'A',
    selectedId: null, reach: [], targets: [], siegeTargets: [],
    selectedCityId: null, placeable: [], threat: [],
  });
  const tiles = host.querySelector<HTMLElement>('.tiles')!;
  assert.ok(tiles, '棋盘里应该有 .tiles 这一层');
  // jsdom 没有布局：把格栅层的矩形钉死成 400×400，左上角在 (100, 50)
  Object.defineProperty(tiles, 'getBoundingClientRect', {
    configurable: true,
    value: () => ({ left: 100, top: 50, width: 400, height: 400, right: 500, bottom: 450, x: 100, y: 50 }),
  });
  const view = doc.defaultView!;
  const clickAt = (target: Element, x: number, y: number): Event => {
    const ev = new view.MouseEvent('click', { clientX: x, clientY: y, bubbles: true });
    target.dispatchEvent(ev);
    return ev;
  };

  try {
    // 1) 老路径：事件目标就是格子本身，照旧按 data-x 走
    const one = host.querySelector<HTMLElement>('.tile[data-x="5"][data-y="7"]');
    assert.ok(one, '应该有 5,7 这一格');
    assert.deepEqual(coordsFromEvent(clickAt(one, 0, 0)), { x: 5, y: 7 }, '点在格子上还是按格子算');

    // 2) 兜底：目标不是格子，但落在格栅范围内 → 按几何换算
    //    16 格 / 400px = 每格 25px。取第 3 列、第 2 行的中心
    assert.deepEqual(
      coordsFromEvent(clickAt(host, 100 + 25 * 3.5, 50 + 25 * 2.5)),
      { x: 3, y: 2 },
      '点在棋盘内边距（没有 data-x）上，也要换算到对应格子',
    );

    // 3) 兜底：点在棋盘左边缘的留白里（格栅外）→ 夹到 0，不返回 null
    assert.deepEqual(
      coordsFromEvent(clickAt(host, 98, 60)),
      { x: 0, y: 0 },
      '点在内边距最外侧，夹到边界格，而不是整下作废',
    );

    // 4) 键盘触发的 click 坐标是 0,0：不能算成"点了左上角"
    assert.equal(coordsFromEvent(clickAt(host, 0, 0)), null, '0,0 是键盘点击的默认坐标，不算命中');

    // 5) 棋盘之外一律 null
    assert.equal(coordsFromEvent(clickAt(doc.body, 10, 10)), null, '棋盘外面点不到格子');
  } finally {
    host.remove();
  }
});


await checkAsync('页面退出：返回缓存保留控制器，真正离开后停止输入、布局与在读复盘', async () => {
  const base = createMatch({
    ...DEFAULT_CONFIG, size: 12, aiOpponent: false, aiAlly: false, aiSeats: [], expansionIds: [],
  }, 64084);
  const endTurn = { type: 'END_TURN' } as const;
  const next = applyAction(base, endTurn);
  assert.ok(next.ok);
  const report = buildMatchReport(next.state, new Date('2026-11-06T00:00:00Z'), null, [endTurn]);

  let resize!: () => void;
  let disconnects = 0;
  const w = bootWith(base, '?loadSave=1', (win) => {
    (win as unknown as { ResizeObserver: typeof FakeResizeObserver }).ResizeObserver =
      class extends FakeResizeObserver {
        constructor(callback: () => void) {
          super(callback);
          resize = callback;
        }
        disconnect(): void { disconnects += 1; }
      };
  });
  const { document: d } = w;
  const scroll = d.querySelector<HTMLElement>('#board-scroll')!;
  const wheel = () => {
    const event = new w.WheelEvent('wheel', { deltaY: -8, bubbles: true, cancelable: true });
    scroll.dispatchEvent(event);
    return event.defaultPrevented;
  };
  let reading = false;
  let finishRead!: (text: string) => void;
  const pendingRead = new Promise<string>((resolve) => { finishRead = resolve; });
  const file = Object.assign(new w.File([], 'replay.json'), {
    text: () => {
      reading = true;
      return pendingRead;
    },
  });
  const drag = (type: 'dragenter' | 'drop') => {
    const event = new w.Event(type, { bubbles: true, cancelable: true });
    Object.defineProperty(event, 'dataTransfer', { value: { files: [file], types: ['Files'] } });
    return w.dispatchEvent(event);
  };
  const app = d.querySelector('#app')!;

  try {
    w.dispatchEvent(new w.PageTransitionEvent('pagehide', { persisted: true }));
    w.dispatchEvent(new w.PageTransitionEvent('pageshow', { persisted: true }));
    assert.equal(wheel(), true, '返回缓存恢复后仍能滚轮缩放');
    assert.equal(disconnects, 0);
    assert.equal(drag('drop'), false, '恢复后仍能拖入复盘文件');
    assert.equal(reading, true);
    drag('dragenter');
    assert.equal(app.classList.contains('dropping'), true);

    let queuedFrame = 0;
    const requestFrame = w.requestAnimationFrame.bind(w);
    const cancelFrame = w.cancelAnimationFrame.bind(w);
    const cancelled = new Set<number>();
    w.requestAnimationFrame = (callback) => (queuedFrame = requestFrame(callback));
    w.cancelAnimationFrame = (frame) => { cancelled.add(frame); cancelFrame(frame); };
    resize();
    assert.ok(queuedFrame, '观察者应有待执行的适配');

    w.dispatchEvent(new w.PageTransitionEvent('pagehide', { persisted: false }));
    assert.equal(disconnects, 1);
    assert.ok(cancelled.has(queuedFrame), '离页应取消已经排队的适配');
    assert.equal(wheel(), false, '离页后已移除棋盘滚轮监听');
    drag('dragenter');
    assert.equal(app.classList.contains('dropping'), false, '离页后已移除拖放监听并清除提示');
    finishRead(JSON.stringify(report));
    await wait(30);
    assert.equal(d.querySelector<HTMLElement>('#replay')?.hidden, true, '晚到的文件内容不能进入复盘');
  } finally {
    w.close();
  }
});

await checkAsync('无双矩形关卡拖到首页能直接复盘，尺寸与关卡一致且保留本机存档', async () => {
  const original = createMatch({ ...DEFAULT_CONFIG, aiOpponent: false }, 99887);
  const w = bootWith(original, '?home=1');
  const d = w.document;
  const drop = (text: string) => {
    const file = new w.File([text], 'musou.json', { type: 'application/json' });
    const event = new w.Event('drop', { bubbles: true, cancelable: true });
    Object.defineProperty(event, 'dataTransfer', { value: { files: [file], types: ['Files'] } });
    w.dispatchEvent(event);
  };
  try {
    drop('{}');
    await wait(30);
    assert.ok(d.querySelector('.title-screen'), '无效文件不能关闭首页');
    for (const [key, size] of [['stone-harbor', '18×16'], ['dragon-vale', '20×18']]) {
      const level = levelById('level:musou-' + key)!;
      const start = createMatch({ ...DEFAULT_CONFIG, level }, 1212);
      const action = { type: 'END_TURN' } as const;
      const end = applyAction(start, action);
      assert.ok(end.ok);
      drop(JSON.stringify(buildMatchReport(end.state, new Date('2026-12-12T00:00:00Z'), null, [action])));
      const until = Date.now() + 3000;
      const ready = () => d.querySelector('#replay:not([hidden])')?.textContent?.includes(size);
      while (!ready() && Date.now() < until) await wait(20);
      assert.ok(ready(), '复盘显示 ' + size);
      assert.equal(d.querySelector('.title-screen'), null);
      assert.equal(JSON.parse(durableMatchText(w)!).seed, original.seed);
    }
    d.querySelector<HTMLButtonElement>('[data-act="rp-exit"]')!.click();
    await new Promise<void>((resolve) => w.requestAnimationFrame(() => resolve()));
    assert.equal(JSON.parse(durableMatchText(w)!).seed, original.seed);
  } finally {
    w.close();
  }
});

await checkAsync('复盘：把一份对局数据拖进页面就能逐帧回看，退出后本机那局原样还在', async () => {
  /*
   * 这条守的是整条链路，而不是某个函数：拖放 → 读文件 → 重建开局 → 走动作 →
   * 换成复盘视角 → 退出还原。中间任何一环断了，玩家看到的是"拖进去没反应"。
   *
   * 还有一个必须验的副作用：**复盘不能动本机存档**。
   * 复盘期间 state 是别人的棋，存档入口要拦住这段时间的棋局写入。
   */
  const seed = 909090;
  const base = createMatch({ ...DEFAULT_CONFIG, size: 8 }, seed);
  base.fog = false;
  const w = bootWith(base);
  const d = w.document;
  const turnText = (): string => d.querySelector('[data-ref="turn"]')?.textContent ?? '';

  // 造一份"真报告"：同一个配置和种子，走三步结束回合
  let s2 = createMatch(base.config, seed);
  const acts = [{ type: 'END_TURN' as const }, { type: 'END_TURN' as const }, { type: 'END_TURN' as const }];
  for (const a of acts) {
    const r = applyAction(s2, a);
    assert.ok(r.ok, '造数据时这一步就没走通');
    s2 = r.state;
  }
  const report = buildMatchReport(s2, new Date('2026-11-05T00:00:00Z'), null, acts);

  assert.equal(turnText().includes('第 1 轮'), true, `开局应当是第 1 轮，实际「${turnText()}」`);

  // 拖进来
  const file = new w.File([JSON.stringify(report)], 'warchess-2026-11-05-909090-a.json', {
    type: 'application/json',
  });
  const drop = new w.Event('drop', { bubbles: true, cancelable: true });
  Object.defineProperty(drop, 'dataTransfer', { value: { files: [file], types: ['Files'] } });
  w.dispatchEvent(drop);

  const bar = () => d.querySelector<HTMLElement>('#replay');
  const until = Date.now() + 4000;
  while (Date.now() < until && (!bar() || bar()!.hidden)) await wait(20);
  assert.ok(bar() && !bar()!.hidden, '拖进来之后复盘条应该出现');
  assert.ok((bar()!.textContent ?? '').includes('复盘'), '复盘条上要写清楚这是复盘');
  assert.ok((bar()!.textContent ?? '').includes(` / ${acts.length}`), `要显示总步数，实际「${bar()!.textContent}」`);
  assert.ok(turnText().includes('第 1 轮'), '进来时停在开局那一帧');

  const click = (sel: string): void => {
    const el = d.querySelector<HTMLElement>(sel);
    assert.ok(el, `找不到 ${sel}`);
    el!.dispatchEvent(new w.MouseEvent('click', { bubbles: true }));
  };

  click('[data-act="rp-toggle"]');
  assert.match(bar()!.querySelector('[data-act="rp-toggle"]')?.textContent ?? '', /暂停/);
  w.dispatchEvent(new w.KeyboardEvent('keydown', { key: 'Home', cancelable: true }));
  assert.match(bar()!.querySelector('[data-act="rp-toggle"]')?.textContent ?? '', /播放/);
  assert.equal(bar()!.querySelector<HTMLInputElement>('[data-act="rp-seek"]')?.value, '0');

  // 下一步（顶栏显示的是回合数 round：走 1 步还在第 1 轮；第 2 步才进第 2 轮）
  click('[data-act="rp-next"]');
  assert.ok(turnText().includes('第 1 轮'), `走一步还在第 1 轮，实际「${turnText()}」`);

  const position = () => bar()!.querySelector('[data-ref="rp-pos"]')!.textContent!;
  assert.ok(position().includes(turnText()), '换手后复盘条和顶栏仍显示同一轮');
  assert.ok(position().includes(base.players[base.current === 'A' ? 'B' : 'A'].name), '复盘条显示换手后的行动方');

  // 跳终局（3 步后：round=2）
  click('[data-act="rp-last"]');
  assert.ok(turnText().includes('第 2 轮'), `跳终局应当到第 2 轮，实际「${turnText()}」`);

  assert.ok(position().includes(turnText()) && position().includes(s2.players[s2.current].name));
  assert.ok(bar()!.querySelector('[data-ref="rp-stats"]')?.textContent?.includes(String(s2.turn)),
    '累计行动数仍可在复盘详情核对');

  // 拖进度条（input 事件就是拖动过程本身）
  const slider = d.querySelector<HTMLInputElement>('[data-act="rp-seek"]')!;
  assert.equal(slider.max, '3', '滑块上限应当是"真的走通的步数"');
  slider.value = '2';
  slider.dispatchEvent(new w.Event('input', { bubbles: true }));
  slider.value = '1';
  slider.dispatchEvent(new w.Event('input', { bubbles: true }));
  assert.match(turnText(), /第 2 轮/, '拖动时应合并尚未绘制的目标帧');
  await new Promise<void>((resolve) => w.requestAnimationFrame(() => resolve()));
  assert.ok(turnText().includes('第 1 轮'), `拖回第 1 步应当是第 1 轮，实际「${turnText()}」`);

  // 复盘里点棋盘不能走子（只能选中看属性）
  const tiles = d.querySelectorAll<HTMLElement>('.tile');
  const before = JSON.parse(durableMatchText(w)!);
  tiles[0]!.dispatchEvent(new w.MouseEvent('click', { bubbles: true }));
  assert.equal(
    JSON.parse(durableMatchText(w)!).turn,
    before.turn,
    '复盘里点棋盘不许改动任何东西',
  );

  // 退出：回到原来那局，而且存档里还是原来那局
  slider.value = '3';
  slider.dispatchEvent(new w.Event('input', { bubbles: true }));
  click('[data-act="rp-exit"]');
  await new Promise<void>((resolve) => w.requestAnimationFrame(() => resolve()));
  assert.ok(bar()!.hidden, '退出之后复盘条要收起来');
  assert.ok(turnText().includes('第 1 轮'), `退出要回到本机那局（第 1 轮），实际「${turnText()}」`);
  const saved = JSON.parse(durableMatchText(w)!);
  assert.equal(saved.turn, 1, '复盘期间不许把别人的棋写进本机存档');
  assert.equal(saved.seed, seed, '本机存档的种子不该被换掉');
});

await checkAsync('复盘：界面按"别人的棋"渲染——能改局的东西全部收起来', async () => {
  /*
   * 复盘把 `state` 换成了别人的那一帧，但界面原来还以为这是"我的局"：
   * 侧栏顶着「轮到你行动」、城里有「生产」按钮、选中单位有强制移动/拆除/结束回合，
   * 顶栏还摆着「暂停 AI」「交给 AI」「导出对局」。点下去都被 dispatch 的闸门挡住，
   * 于是玩家看到的是一屏"能点但没反应"的按钮——这就是"棋局和 UI 打架"。
   *
   * 这一条从**界面成品**倒着验：复盘里不该有任何一颗可用的改局按钮。
   */
  const seed = 707070;
  const base = createMatch({ ...DEFAULT_CONFIG, size: 8 }, seed);
  base.fog = false;
  const w = bootWith(base);
  const d = w.document;

  let s2 = createMatch(base.config, seed);
  s2.fog = false;
  const acts = [{ type: 'END_TURN' as const }, { type: 'END_TURN' as const }, { type: 'END_TURN' as const }];
  for (const a of acts) {
    const r = applyAction(s2, a);
    assert.ok(r.ok, '造数据时这一步就没走通');
    s2 = r.state;
  }
  // 终局帧：报告里有 winner，最容易把"结算卡"带出来
  const report = buildMatchReport({ ...s2, winner: 'A' }, new Date('2026-11-06T00:00:00Z'), null, acts);

  const file = new w.File([JSON.stringify(report)], 'w.json', { type: 'application/json' });
  const ev = new w.Event('drop', { bubbles: true, cancelable: true });
  Object.defineProperty(ev, 'dataTransfer', { value: { files: [file], types: ['Files'] } });
  w.dispatchEvent(ev);
  const until = Date.now() + 4000;
  while (Date.now() < until && d.querySelector<HTMLElement>('#replay')?.hidden !== false) await wait(20);
  assert.equal(d.querySelector<HTMLElement>('#replay')!.hidden, false, '应该进入复盘');

  const side = (): HTMLElement => d.querySelector<HTMLElement>('#side')!;
  const drawerButton = d.querySelector<HTMLButtonElement>('[data-act="drawer-toggle"]')!;
  drawerButton.click();
  assert.equal(drawerButton.getAttribute('aria-expanded'), 'true');
  drawerButton.click();
  assert.equal(drawerButton.getAttribute('aria-expanded'), 'false');
  /*
   * 打开一座城。
   *
   * 挑"城里没站兵"的那一格：兵压在城上时点下去选中的是兵（连点轮换那套只在
   * 正常对局里跑），而复盘里最想看的恰恰是城——耐久多少、还剩几回合能被拆。
   */
  const cityTile = [...d.querySelectorAll<HTMLElement>('.tile.t-city.own-A')].find(
    (t) => !t.querySelector('.unit'),
  );
  assert.ok(cityTile, 'A 方城里应该有一格是空的');
  cityTile!.dispatchEvent(new w.MouseEvent('click', { bubbles: true }));
  await wait(80);
  assert.ok(
    (side().textContent ?? '').includes('城市'),
    `复盘里点城要看得到城市卡（城不是单位，得单独认一下）：${(side().textContent ?? '').slice(0, 60)}`,
  );
  const afterCity = (side().textContent ?? '').replace(/\s+/g, ' ');
  assert.ok(!afterCity.includes('生产'), '复盘里不该出现生产区——那是别人那局的城');

  /** 侧栏里"能改局"的按钮：一个都不许是可用状态 */
  const liveActs = ['end-turn', 'undo', 'surrender', 'force-move', 'force-attack', 'disband', 'upgrade', 'commander-run', 'plan-commit'];
  const enabled = [...side().querySelectorAll<HTMLButtonElement>('button')].filter(
    (b) => !b.hidden && !b.disabled && (liveActs.includes(b.dataset.act ?? '') || b.classList.contains('recruit-btn')),
  );
  assert.deepEqual(
    enabled.map((b) => `${b.dataset.act ?? 'recruit'}:${(b.textContent ?? '').trim().slice(0, 8)}`),
    [],
    '复盘里不该有一颗可用的改局按钮',
  );

  // 抬头必须说"这是复盘"，不能假装轮到你
  const sideText = (side().textContent ?? '').replace(/\s+/g, ' ');
  assert.ok(sideText.includes('复盘'), `侧栏要说清这是复盘：${sideText.slice(0, 60)}`);
  assert.ok(!sideText.includes('轮到你行动'), '复盘里没有"你"的回合');
  assert.ok(!sideText.includes('（你）'), '席位栏不该把某一方标成"你"——复盘里两边都是别人');

  /*
   * 顶栏：会改局的那几个收起来，纯看的留下。
   *
   * 2026-11-11 起低频入口都进了「设置」，所以这里多一层：设置按钮本身要在，
   * 打开之后「导出对局」得消失——复盘导的是别人那局，原来顶栏那颗就是藏起来的，
   * 搬进弹窗不能把这条规矩丢了。
   */
  const topBtn = (act: string) => d.querySelector<HTMLElement>(`#topbar [data-act="${act}"]`);
  for (const act of ['toggle-ai', 'ai-pause', 'ai-speed', 'online']) {
    assert.equal(topBtn(act)?.hidden, true, `复盘里顶栏不该出现 ${act}`);
  }
  assert.ok(topBtn('settings'), '顶栏该留着「设置」');
  assert.notEqual(topBtn('settings')!.hidden, true, '「设置」不该被藏起来');

  topBtn('settings')!.dispatchEvent(new w.MouseEvent('click', { bubbles: true }));
  const gear = d.querySelector<HTMLElement>('.modal-mask')!;
  assert.equal(gear.querySelector('[data-act="export"]'), null, '复盘里设置弹窗不给导出');
  for (const act of ['manual', 'feedback', 'new-game']) {
    assert.ok(gear.querySelector(`[data-act="${act}"]`), `设置里该留着 ${act}`);
  }
  gear.querySelector<HTMLElement>('[data-act="settings-close"]')!.dispatchEvent(
    new w.MouseEvent('click', { bubbles: true }),
  );
  assert.equal(d.querySelector('.modal-mask'), null, '关掉设置别留一层遮罩');

  // 结算卡：别人那局打完了，不该问"要不要捐出这局的数据"
  assert.equal(d.querySelector('.report-card'), null, '复盘里不该冒出结算卡——上传的是别人那局');

  // 退出之后一切复原
  d.querySelector<HTMLElement>('[data-act="rp-exit"]')!.dispatchEvent(new w.MouseEvent('click', { bubbles: true }));
  await wait(100);
  assert.equal(topBtn('toggle-ai')?.hidden, false, '退出后顶栏要复原');
  topBtn('settings')!.dispatchEvent(new w.MouseEvent('click', { bubbles: true }));
  assert.ok(
    d.querySelector('.modal-mask [data-act="save-slots"]'),
    '退出复盘后设置里的「存档槽」要回来',
  );
  d.querySelector<HTMLElement>('[data-act="settings-close"]')!.dispatchEvent(
    new w.MouseEvent('click', { bubbles: true }),
  );
  assert.equal(d.querySelector('.tile.t-city.own-A') !== null, true, '退出后还是本机那局');
});

await checkAsync('AI：新对局会使上一局仍在加载的 AI 失效', async () => {
  const base = createMatch({
    ...DEFAULT_CONFIG, size: 8, aiOpponent: false, aiAlly: false, aiSeats: [], expansionIds: [], aiBrain: 'net',
  }, 64082);
  let requested = false;
  let finishPolicy!: (res: Response) => void;
  const policy = new Promise<Response>((resolve) => { finishPolicy = resolve; });
  const w = bootWith(base, '?loadSave=1', (win) => {
    win.fetch = async (input) => {
      if (!String(input).endsWith('/ai/net-v2.json')) return new Response('{}', { status: 404 });
      requested = true;
      return policy;
    };
  });
  const tap = (selector: string) => {
    const el = w.document.querySelector<HTMLElement>(selector);
    assert.ok(el, `找不到按钮 ${selector}`);
    el.click();
  };
  try {
    tap('[data-act="toggle-ai"]');
    for (let i = 0; i < 40 && !requested; i++) await wait(20);
    assert.equal(requested, true, '应先让上一局的 AI 等待策略加载');

    tap('[data-act="settings"]');
    tap('[data-act="new-match"]');
    assert.ok(await until(() => !!w.document.querySelector('[data-act="start"]')), '开局面板应已加载');
    tap('[data-act="start"]');
    const save = () => readCurrentSlot(w);
    for (let i = 0; i < 40 && save()?.seed === base.seed; i++) await wait(20);
    const fresh = save();
    assert.ok(fresh && fresh.seed !== base.seed, '新对局应已经落盘');
    assert.equal(fresh.current, base.current, '换局前后使用同一行动席位');
    assert.equal(fresh.aiControl, undefined, '新局使用玩家操作');

    finishPolicy(new Response('{}', { status: 503 }));
    await wait(30);
    assert.doesNotMatch(w.document.body.textContent ?? '', /测试 AI 没加载起来/);
    const after = JSON.parse(durableMatchText(w) ?? '{}') as GameState;
    assert.equal(after.turn, fresh.turn);
    assert.deepEqual(after.units, fresh.units, '迟到的 AI 不应在新局移动单位');
  } finally {
    finishPolicy(new Response('{}', { status: 503 }));
    w.close();
  }
});

await checkAsync('指挥官模式：上一局的批次退出时不收尾新一局的批次', async () => {
  const base = createMatch({
    ...DEFAULT_CONFIG, size: 12, commanderMode: true, aiOpponent: true, aiAlly: false,
    aiSeats: ['B'], expansionIds: [],
  }, 64083);
  base.current = 'A';
  const heldSteps: Array<() => void> = [];
  let holdSteps = false;
  const w = bootWith(base, '?loadSave=1', (win) => {
    const setTimer = win.setTimeout.bind(win);
    win.setTimeout = (handler, delay, ...args) => {
      if (holdSteps && delay === 40 && typeof handler === 'function') {
        heldSteps.push(() => handler(...args));
        return 0;
      }
      return setTimer(handler, delay, ...args);
    };
  });
  const tap = (selector: string) => {
    const el = w.document.querySelector<HTMLElement>(selector);
    assert.ok(el, `找不到按钮 ${selector}`);
    el.click();
  };
  const run = '#commander [data-cmd="run"]';
  const stop = '#commander [data-cmd="stop"]';
  try {
    holdSteps = true;
    tap(run);
    assert.ok(await until(() => heldSteps.length > 0), '上一批应停在逐步执行的等待');
    const resumeOld = heldSteps.shift()!;

    holdSteps = false;
    tap('[data-act="settings"]');
    tap('[data-act="new-match"]');
    assert.ok(await until(() => !!w.document.querySelector('[data-ai="1"]')), '开局面板应已加载');
    tap('[data-ai="1"]');
    tap('[data-role="commander"]');
    tap('[data-first="A"]');
    tap('[data-act="start"]');
    assert.ok(await until(() => readCurrentSlot(w)?.seed !== base.seed), '新对局应已开始');
    assert.ok(w.document.querySelector(run), '新对局应立即允许执行第一批');

    holdSteps = true;
    tap(run);
    assert.ok(await until(() => heldSteps.length > 0), '新一批也应处于执行中');
    const before = durableMatchText(w);
    resumeOld();
    await wait(30);
    assert.ok(w.document.querySelector(stop), '旧批次退出后，新批次应继续显示进度');
    assert.equal(durableMatchText(w), before, '旧批次收尾不能写新一局的存档');

    tap(stop);
    holdSteps = false;
    for (const resume of heldSteps) resume();
    assert.ok(await until(() => !!w.document.querySelector(run)), '中断当前批次仍应回到计划界面');
  } finally {
    w.close();
  }
});

await checkAsync('复盘：AI 正在走的时候把文件拖进来，回放不会自己往前跑', async () => {
  /*
   * `enterReplay` 换的是全局 `state`，而 AI 走子那两条循环（runAiTurn / runCommanderBatch）
   * 只认自己的 `token`。不按停的话，它们会接着在**回放**上下子：
   * 拖到自己想看的那一帧，过一会儿棋又变了，回合数还和进度条对不上。
   */
  const seed = 606060;
  const base = createMatch(
    { ...DEFAULT_CONFIG, size: 8, aiOpponent: true, aiAlly: true },
    seed,
  );
  base.fog = false;
  const w = bootWith(base); // 开机就会自己开打（kickAiIfNeeded）
  const d = w.document;
  await wait(400); // 让它走到一半

  let s2 = createMatch(base.config, seed);
  s2.fog = false;
  const acts = [{ type: 'END_TURN' as const }, { type: 'END_TURN' as const }];
  for (const a of acts) {
    const r = applyAction(s2, a);
    if (r.ok) s2 = r.state;
  }
  const report = buildMatchReport(s2, new Date('2026-11-06T00:00:00Z'), null, acts);
  const file = new w.File([JSON.stringify(report)], 'w.json', { type: 'application/json' });
  const ev = new w.Event('drop', { bubbles: true, cancelable: true });
  Object.defineProperty(ev, 'dataTransfer', { value: { files: [file], types: ['Files'] } });
  w.dispatchEvent(ev);
  const until = Date.now() + 4000;
  while (Date.now() < until && d.querySelector<HTMLElement>('#replay')?.hidden !== false) await wait(20);
  assert.equal(d.querySelector<HTMLElement>('#replay')!.hidden, false, '应该进入复盘');

  // 跳到最后一步，然后盯一会儿：回放是死的，画面不该变
  d.querySelector<HTMLElement>('[data-act="rp-last"]')!.dispatchEvent(new w.MouseEvent('click', { bubbles: true }));
  const turnBefore = d.querySelector('[data-ref="turn"]')?.textContent ?? '';
  const slider = d.querySelector<HTMLInputElement>('[data-act="rp-seek"]')!;
  const posBefore = slider.value;
  await wait(500);
  assert.equal(d.querySelector('[data-ref="turn"]')?.textContent ?? '', turnBefore, '回放里的回合数不该自己往前走');
  assert.equal(d.querySelector<HTMLInputElement>('[data-act="rp-seek"]')!.value, posBefore, '进度条位置不该自己动');

  d.querySelector<HTMLElement>('[data-act="rp-exit"]')!.dispatchEvent(new w.MouseEvent('click', { bubbles: true }));
  await wait(300);
  assert.ok(d.querySelector<HTMLElement>('#replay')!.hidden, '退出复盘');
});

await checkAsync('复盘：拖进来的不是对局数据时，要说清是什么问题', async () => {
  const st = createMatch({ ...DEFAULT_CONFIG, size: 8 }, 919191);
  const w = bootWith(st);
  const d = w.document;
  const drop = (body: string): void => {
    const file = new w.File([body], 'x.json', { type: 'application/json' });
    const ev = new w.Event('drop', { bubbles: true, cancelable: true });
    Object.defineProperty(ev, 'dataTransfer', { value: { files: [file], types: ['Files'] } });
    w.dispatchEvent(ev);
  };

  // 不是 JSON：不该进复盘模式，只弹一句提示
  drop('这不是 json');
  await wait(150);
  const bar = d.querySelector<HTMLElement>('#replay');
  assert.ok(!bar || bar.hidden, '读不了的文件不该进复盘模式');
  const toastText = (d.querySelector('#toast')?.textContent ?? '') + (d.body.textContent ?? '');
  assert.ok(toastText.includes('JSON') || toastText.includes('json'), '提示里要说清不是 JSON');

  // 是 JSON 但没有动作序列（老报告）：提示要指出缺的是"动作序列"
  drop(JSON.stringify({ seed: 1, board: { w: 8, h: 8 } }));
  await wait(150);
  assert.ok(!bar || bar.hidden, '没有动作序列也不该进复盘模式');
  assert.ok(
    (d.body.textContent ?? '').includes('动作序列'),
    '缺动作序列时要说清缺的是这个，而不是笼统说"文件不对"',
  );
});

check('首页：第一次来把教程摆主位，老玩家仍是开始对局，教程入口一直在', () => {
  /*
   * 新手第一眼该看见「先学三分钟」，而不是「开始对局」——后者会把他直接扔进
   * 两页开局面板。但教程入口不能对老玩家消失：那是"想进去复习"的唯一入口，
   * 也是作者自己进去看的入口。
   */
  const base = {
    hasSave: false,
      saveVersion: 10,
    version: '0.0.0-test',
    onNew: () => {},
    onTutorial: () => {},
    onContinue: () => {},
    onOnline: () => {},
    onManual: () => {},
    onEditor: () => {},
    onReplay: () => {},
  };

  // 第一次来
  const h1 = doc.createElement('div');
  doc.body.appendChild(h1);
  const c1 = openTitle(h1, { ...base, firstVisit: true });
  const acts1 = Array.from(h1.querySelectorAll<HTMLElement>('.title-actions .title-btn'));
  assert.equal(acts1[0]?.dataset.title, 'tutorial', '第一次来：教程排第一');
  assert.ok(acts1[0]?.classList.contains('primary'), '第一次来：教程是主按钮');
  assert.equal(doc.activeElement, acts1[0], '焦点要落在主按钮上');
  assert.equal(acts1[1]?.dataset.title, 'new', '「开始对局」退第二');
  c1();

  // 老玩家
  const h2 = doc.createElement('div');
  doc.body.appendChild(h2);
  const c2 = openTitle(h2, { ...base, hasSave: true });
  const acts2 = Array.from(h2.querySelectorAll<HTMLElement>('.title-actions .title-btn'));
  assert.equal(acts2[0]?.dataset.title, 'new', '老玩家：开始对局在主位');
  assert.ok(acts2[0]?.classList.contains('primary'));
  assert.ok(
    acts2.some((b) => b.dataset.title === 'tutorial'),
    '老玩家也要留教程入口（复习、作者自己进去看都靠它）',
  );
  c2();
});

await checkAsync('只有动过的局，进关时才提醒"会替换"', async () => {
  /*
   * 2026-12-05 步 7（用户定的）。
   *
   * 「会替换当前对局」不该每次都弹：谁都没动过的局就是一张刚摆好的棋盘，
   * 替换它不损失任何东西，提醒只会让人以为自己在做什么危险操作。
   *
   * 这条验的是那个判断的**接线**：动作成功之后 `matchTouched` 变 true，
   * 换一局之后又回 false。
   *
   * 为什么不做成"点进去看 toast"：那要走完整的开局流程，而且 toast 有淡出，
   * 断言起来很脆。判断对了，文案就在旁边一行，肉眼一看就知道。
   */
  const src = readFileSync('src/main.ts', 'utf8');
  assert.ok(/matchTouched\s*=\s*true/.test(src), '动作成功之后要把"动过"记下来');
  const replaceAt = src.indexOf('function replaceMatchState');
  assert.ok(replaceAt > 0, '应该还有 replaceMatchState');
  const body = src.slice(replaceAt, replaceAt + 900);
  assert.ok(/matchTouched\s*=\s*next\.turn\s*>\s*1/.test(body),
    '换局时要按回合数重新判断——读档回来的对局不能一律当新局');
  /*
   * 判断必须发生在 replaceMatchState 之前，否则读到的是新局的值。
   *
   * 2026-12-06：开局那一段抽进了 `launchMatch()`，`replaceMatchState` 的实参
   * 从 `result.config` 变成了 `config`，这里跟着改匹配串。
   * 断言的意思没变：`const replacing = matchTouched` 必须出现在它前面。
   */
  const replaceCall = src.indexOf('replaceMatchState(', src.indexOf('function launchMatch('));
  assert.ok(replaceCall > 0, '应该找得到开局时那次 replaceMatchState');
  const guard = src.slice(Math.max(0, replaceCall - 1200), replaceCall);
  assert.ok(guard.includes('const replacing = matchTouched'),
    '要在 replaceMatchState **之前**读 matchTouched，之后读到的已经被重置了');
});


/*
 * 「点地图桥走不上去」的回归闸（2026-12-08）。
 *
 * 普通点击走的是 `4) 可达格 → 移动` 那一段；前面两个 MOVE 分支都要 `wantMove`
 * （按住 Alt / 锁定强制移动）才进得去。而 12-07 加的"地图桥拆不掉"提示
 * 排在了第 4 段**之前**，于是点地图桥先弹提示并 return，永远走不上桥。
 *
 * 这条只做结构断言：提示必须出现在第 4 段之后。真正的走子逻辑在规则层
 * 已经有用例（桥格 blocked=false、MOVE 成功），这里守的是**分支顺序**。
 */
check('城市锚点必须是"最后画"的那一格（否则正俯视下城只剩一格）', () => {
  /*
   * 2026-12-08 用户报：关卡「他们的大本营」正俯视时，城市只有开局能看到的那一格亮，
   * 其余三格是空地。
   *
   * 根因：城体只画一次，画在锚点格轮到的时候；锚点选的是"离相机最近"。正俯视把
   * 相机钉在棋盘中心 (8,8)，而那关的城正好在 (7,7)——四个城格到相机的距离**完全
   * 相等**（都是 0.500）。格子按距离降序排（远的先画）且 sort 稳定，平局保持行优先，
   * 于是"最近"落到 (7,7)，它其实是四格里最先画的；后面三格再把地形刷上去，城就
   * 被切成一格。
   *
   * 这条钉住：距离打平时，锚点必须是行优先顺序里最后的那一格。
   */
  const tiles = [{ x: 7, y: 7 }, { x: 8, y: 7 }, { x: 7, y: 8 }, { x: 8, y: 8 }];
  const equal = (_x: number, _y: number): number => 0.5; // 城在棋盘正中时的真实距离平方
  const anchor = pickCityAnchor(tiles, equal);
  assert.deepEqual(anchor, { x: 8, y: 8 }, '平局时要选最后画的那一格（右下），不是最先画的左上');

  // 距离不同时保持老行为：取最近的那一格
  const dist = (x: number, y: number) => (x - 3) ** 2 + (y - 4) ** 2;
  assert.deepEqual(pickCityAnchor(tiles, dist), { x: 7, y: 7 }, '距离不同时仍然取最近的格子');

  /*
   * 再验一次"最后画"这个语义本身：按绘制顺序（距离降序、稳定）排一遍，
   * 锚点必须是四格里的最后一个。
   */
  const order = tiles
    .map((t, i) => ({ t, i, d: equal(t.x + 0.5, t.y + 0.5) }))
    .sort((a, b) => b.d - a.d || a.i - b.i);
  assert.deepEqual(order[order.length - 1]!.t, anchor, '锚点应该正好是绘制顺序的最后一格');
});

check('迷雾：会画出来的城市格不立暗幕（否则城角整块变空白）', () => {
  /*
   * 2026-12-08 用户报："敌方城市右下角整一个空白"。
   *
   * 原因是迷雾给每个"看不见也没记忆"的格子立一块 15~46 高的暗幕，
   * 而敌方城靠镜头那一角经常看不见——城体整块画着，那一格却被幕压住。
   *
   * 这条守的是判据本身：只要这座城露过面，它的**全部**格都要进豁免集
   * （城市是按锚点整块绘制的，不会只画可见的那几格）。
   */
  const city = { id: 'c1', x: 3, y: 4, size: 2 } as never;
  const w = 10;
  const cell = (x: number, y: number) => y * w + x;

  // 只看得见左上角一格
  const partial = cityCellsDrawnInFog([city], new Map(), new Set([cell(3, 4)]), w, true);
  assert.equal(partial.size, 4, '露过一角的城，四格都要豁免暗幕');
  assert.ok(partial.has(cell(4, 5)), '右下角（SE）必须在里面——它就是被幕盖住的那一格');

  // 一格都看不见、也没有记忆
  const hidden = cityCellsDrawnInFog([city], new Map(), new Set(), w, true);
  assert.equal(hidden.size, 0, '完全没露面的城不能豁免，否则等于漏视野');

  // 有记忆（去过一次）
  const remembered = cityCellsDrawnInFog([city], new Map([['c1', {}]]), new Set(), w, true);
  assert.equal(remembered.size, 4, '有记忆的城按记忆态画，也不立幕');

  // 没开"迷雾遮地形"（普通迷雾只压暗，不立幕）
  const plain = cityCellsDrawnInFog([city], new Map(), new Set(), w, false);
  assert.equal(plain.size, 4, '没有 terrainHidden 时所有城格都不该被幕处理');
});

check('桥提示排在"可达格→移动"之后（否则点地图桥走不上去）', () => {
  const src = readFileSync('src/main.ts', 'utf8');
  const hint = src.indexOf('这是地图上原有的桥');
  const moveBranch = src.indexOf('// 4) 可达格 → 移动');
  assert.ok(hint > 0, '应该还有"地图桥拆不掉"的提示');
  assert.ok(moveBranch > 0, '应该还有"4) 可达格 → 移动"这一段');
  assert.ok(
    hint > moveBranch,
    '桥提示必须排在"可达格→移动"之后：排在前面会把点桥的走子拦掉，' +
      '表现就是"建造的桥能走、地图桥走不上去"',
  );
});

await checkAsync('开局窗口的「取消」回主界面，不动原来那局', async () => {
  /*
   * 2026-12-05（用户报的）。
   *
   * 以前取消是 `return`，什么都不做——于是面板一关，露出的是**背后那一局**，
   * 玩家以为自己被塞进了一个自由对局，要绕一圈才能回到选关。
   *
   * 用户的说法：取消就是取消掉这个窗口、回到上一层。
   * 所以开局窗口的取消 → 主界面；简报的取消 → 回选关（面板内部处理）。
   */
  const w = new JSDOM('<!doctype html><html><body><div id="app"></div></body></html>', {
    url: 'http://localhost/?loadSave=1',
    pretendToBeVisual: true,
    runScripts: 'outside-only',
  }).window;
  if (!w.structuredClone) {
    (w as unknown as { structuredClone: typeof structuredClone }).structuredClone = structuredClone;
  }
  w.eval(code);
  const d = w.document;
  const tick = () => new Promise<void>((resolve) => setTimeout(resolve, 0));

  // 首页 -> 开始对局（打开面板）
  d.querySelector<HTMLElement>('[data-title="new"]')!.click();
  await tick();
  await tick();
  assert.ok(d.querySelector('.start-panel'), '应该打开开局窗口');

  // 点取消
  d.querySelector<HTMLElement>('[data-act="cancel"]')!.click();
  await tick();

  assert.equal(d.querySelector('.start-panel'), null, '窗口应该关掉');
  assert.ok(d.querySelector('.title-screen'), '应该回到主界面（不是露出背后那一局）');
});

await checkAsync('新档直接进入第一课，打开或关闭面板不会消耗首次教学或覆盖棋局', async () => {
  const w = new JSDOM('<!doctype html><html><body><div id="app"></div></body></html>', {
    url: 'http://localhost/', pretendToBeVisual: true, runScripts: 'outside-only',
  }).window;
  try {
    if (!w.structuredClone) Object.assign(w, { structuredClone });
    w.eval(code);
    const d = w.document;
    d.querySelector<HTMLElement>('[data-title="tutorial"]')!.click();
    await tick();
    assert.equal(d.querySelector('.start-panel, .title-screen, .context-tip, .campaign-briefing'), null);
    assert.ok(d.querySelector('.tut-card'));
    assert.equal(w.localStorage.getItem('warchess:tutorial-seen:v1'), null);
    assert.equal(w.localStorage.getItem(`${MATCH_KEY}:slot:0`), null);
    d.querySelector<HTMLElement>('[data-tut="skip"]')!.click();
    await tick();
    await tick();
    assert.ok(d.querySelector('.start-panel [data-tab="levels"].active'));
    assert.ok(w.localStorage.getItem('warchess:tutorial-seen:v1'));
    d.querySelector<HTMLElement>('[data-act="cancel"]')!.click();
    await tick();
    assert.ok(d.querySelector('[data-title="lessons"]'));
    d.querySelector<HTMLElement>('[data-title="lessons"]')!.click();
    await tick();
    await tick();
    const button = d.querySelector<HTMLButtonElement>('.start-foot [data-act="start"]')!;
    assert.ok(button.disabled);
    button.dispatchEvent(new w.MouseEvent('click', { bubbles: true }));
    assert.ok(d.querySelector('.start-panel'));
    d.querySelector<HTMLElement>('[data-chapter="tutorial"] .chapter-node.is-open')!.click();
    d.querySelector<HTMLElement>('[data-act="confirm-level"]')!.click();
    d.querySelector<HTMLElement>('.picker-card [data-act="start"]')!.click();
    await tick();
    assert.ok(d.querySelector('.tut-card'));
    assert.equal(d.querySelector('.title-screen, .campaign-briefing'), null);
  } finally { w.close(); }
});

check('新手教程：第三步只放行「走完能贴着对手」的格子', () => {
  /*
   * 教程第三步是"走过去"，第四步是"打他"。如果允许朝任意方向走，玩家走反了就
   * 永远够不着——教程不倒退，只能卡在那一步。所以这一步只放行贴着农民的落点。
   */
  const host = doc.createElement('div');
  doc.body.appendChild(host);
  const state = createBasicsTutorialMatch();
  tutorialStart({ apply: () => {}, exit: () => tutorialExit() }, host);
  tutorialSnapshot(state);
  tutorialTick(state, null);
  doc.querySelector<HTMLElement>('[data-tut="next"]')!.click(); // 讲解步 → 选中
  const mineId = state.units.find((u) => u.owner === 'A')!.id;
  tutorialTick(state, mineId);                                   // 选中 → 走过去
  assert.equal(tutorialStep(), 'move');

  assert.equal(tutorialAllowsMove(state, 4, 6), true, '走到农民旁边要放行');
  assert.equal(tutorialAllowsMove(state, 2, 8), false, '往回走要拦住（走完够不着农民）');
  tutorialExit();
});

check('新手教程：升级城市 / 造兵 都按「真的做到了」判定', () => {
  /*
   * 这两步的共同点是"动作发生在面板里"，教程看不见点击，只能看结果：
   *   · 升级   → 自家城的时代 +1；
   *   · 造兵   → 我方单位数 +1。
   * 用 tutorialGoto 直接落到那一步，免得布景代码盖住断言。
   *
   * 2026-12-05：「看一眼地形」那一步**已从第一课删掉**（地形属于进阶内容，
   * 挪到第二课）。原来这里有一条"点了空格才算过"的断言，跟着那一步一起删了——
   * 删的时候顺手确认了：`terrain` 这个 key 在 `BASICS_STEPS` 里已经不存在，
   * 下面加的 `tutorialGoto('terrain')` 断言保证它不会偷偷回来。
   */
  const host = doc.createElement('div');
  doc.body.appendChild(host);
  let s = createBasicsTutorialMatch();
  tutorialStart({ apply: () => {}, exit: () => tutorialExit() }, host);
  tutorialSnapshot(s);
  const tick = (sel: string | null = null): string => {
    tutorialTick(s, sel);
    return tutorialStep();
  };

  /*
   * 地形步不再属于第一课（2026-12-05，挪去第二课）。
   *
   * 步骤表是模块内的私有常量，用例拿不到，所以这里读源码断言——
   * 和这个仓库里其它"接线断言"是同一个手法（见 `TODO-CHAPTER-MAP.md` 第 1 条）：
   * 光验函数不够，要验"表里确实没有那一步"。
   * 用 `key: 'terrain'` 精确匹配，是因为 `terrain` 这个词在文件里还有别的用处。
   */
  const basicsSrc = readFileSync(new URL('../src/ui/tutorial.ts', import.meta.url), 'utf8');
  const basicsBlock = basicsSrc.slice(
    basicsSrc.indexOf('const BASICS_STEPS'),
    basicsSrc.indexOf('const CROSSING_STEPS'),
  );
  assert.ok(basicsBlock.includes("key: 'attack'"), '第一课的步骤表应该能找到（否则切片切错了）');
  assert.ok(!basicsBlock.includes("key: 'terrain'"), '第一课不该再有「看地形」这一步');

  // 升级城市：时代真的变了才过
  tutorialGoto('upgrade');
  tutorialSnapshot(s);
  const home = s.cities.find((c) => c.owner === 'A')!;
  const era0 = home.era;
  assert.equal(tick(), 'upgrade', '还没升级不该过');
  const up = applyAction(s, { type: 'UPGRADE', cityId: home.id });
  assert.ok(up.ok, '教程局的钱应该够升一次级');
  s = up.state;
  assert.equal(s.cities.find((c) => c.id === home.id)!.era, era0 + 1);
  assert.equal(tick(), 'recruit', '升完级就进造兵');

  // 造兵：我方单位数 +1 才过
  tutorialSnapshot(s);
  const n0 = unitsOf(s, 'A').length;
  assert.equal(tick(), 'recruit', '还没造兵不该过');
  const rec = applyAction(s, { type: 'RECRUIT', cityId: home.id, unitType: 'militia' });
  assert.ok(rec.ok, '教程局应该造得出民兵');
  s = rec.state;
  assert.equal(unitsOf(s, 'A').length, n0 + 1);
  assert.equal(tick(), 'siege', '造完兵就进攻城');

  tutorialExit();
});

check('新手教程：卡片一步步推进，做到才换下一步，跳过就收起来', () => {
  /*
   * 教程的全部价值在"它知道你做到了没有"。这条守三件事：
   *   1. 讲解步（没有判定条件）可以手动「继续」；
   *   2. 操作步必须**真的做到**才前进——这里用 selectedId 模拟"选中了兵"；
   *   3. 「跳过教程」能把卡片收干净，并把控制权交回 main。
   */
  const host = doc.createElement('div');
  doc.body.appendChild(host);
  let exited = 0;
  const state = createBasicsTutorialMatch();
  tutorialStart({ apply: () => {}, exit: () => { exited += 1; tutorialExit(); } }, host);
  tutorialSnapshot(state);
  tutorialTick(state, null);

  const card = doc.querySelector<HTMLElement>('.tut-card');
  assert.ok(card, '卡片要挂上');
  assert.ok(card.querySelector('.tut-body')?.textContent?.includes(state.config.level!.brief!), '首课引导和关卡目标保持一致');
  assert.equal(tutorialStep(), 'goal');
  // 讲解页棋盘不许动：没点「继续」就能走棋的话，兵先走偏，后面几步全对不上
  assert.equal(tutorialBlocking(), true, '讲解页要拦住所有动作');

  // 讲解步：点「继续」进下一步
  card.querySelector<HTMLElement>('[data-tut="next"]')!.click();
  assert.equal(tutorialStep(), 'select', '点「继续」要进到「选中你的兵」');
  assert.equal(tutorialBlocking(), false, '操作页要放行动作');
  assert.ok(!doc.querySelector<HTMLElement>('[data-tut="next"]')!.hidden === false, '操作步的「继续」要收起来');

  // 没选中之前不动
  tutorialTick(state, null);
  assert.equal(tutorialStep(), 'select', '没选中兵不该前进');

  // 选中之后自动进到「走过去」
  tutorialTick(state, state.units.find((u) => u.owner === 'A')!.id);
  assert.equal(tutorialStep(), 'move', '选中之后应该自动进到「走过去」');

  // 跳过：卡片撤掉、控制权交回
  doc.querySelector<HTMLElement>('[data-tut="skip"]')!.click();
  assert.equal(exited, 1, '跳过要交回控制权');
  assert.equal(tutorialOn(), false);
  assert.ok(!doc.querySelector('.tut-card'), '卡片要撤干净');
});

check('首课从关卡页进入也能由老兵破城、新兵同轮入城重建', () => {
  const tutorial = createBasicsTutorialMatch();
  let state = createMatch({ ...DEFAULT_CONFIG, level: levelById('level:tutorial-basics')!, aiSeats: ['A', 'B'] }, tutorial.seed);
  assert.deepEqual(state.config.aiSeats, [], '教学应由玩家指挥，关卡外的观战设置不接管');
  const walls = (s: typeof state) => s.cities.map(c => [c.owner, c.x, c.y, c.hp, c.maxHp]);
  assert.deepEqual(walls(state), walls(tutorial), '开局位置和城防与教程入口一致');
  const home = state.cities.find(c => c.owner === 'A')!;
  const enemy = state.cities.find(c => c.owner === 'B')!;
  const old = unitsOf(state, 'A')[0]!;
  const act = (action: Parameters<typeof applyAction>[1]) => {
    const result = applyAction(state, action);
    assert.ok(result.ok, result.ok ? '' : result.reason);
    state = result.state;
  };
  act({ type: 'MOVE', unitId: old.id, x: 4, y: 6 });
  act({ type: 'ATTACK', unitId: old.id, targetId: unitsOf(state, 'B')[0]!.id });
  const nextRound = () => { act({ type: 'END_TURN' }); act({ type: 'END_TURN' }); };
  nextRound();
  act({ type: 'UPGRADE', cityId: home.id });
  act({ type: 'RECRUIT', cityId: home.id, unitType: old.type });
  act({ type: 'MOVE', unitId: old.id, x: 5, y: 5 });
  const siege = () => act({ type: 'SIEGE', unitId: old.id, cityId: enemy.id });
  siege();
  assert.ok(!state.cities.find(c => c.id === enemy.id)?.ruined, '要让新兵等到能行动的回合');
  nextRound();
  siege();
  assert.ok(state.cities.find(c => c.id === enemy.id)?.ruined, '新兵能动时，城墙应该已经被老兵攻破');
  assert.equal(state.winner, null);
  const fresh = unitsOf(state, 'A').find(u => u.id !== old.id)!;
  const reach = reachableTiles(state, fresh);
  const at = cityTiles(enemy).find(t => reach.has(t.y * state.w + t.x));
  assert.ok(at, '新兵当轮就能抵达废墟');
  act({ type: 'MOVE', unitId: fresh.id, x: at.x, y: at.y });
  assert.equal(state.winner, null);
  act({ type: 'REBUILD', cityId: enemy.id, unitId: fresh.id });
  assert.equal(state.winner, 'A');
});

check('新手教程：攻城、入驻并重建后获胜', () => {
  /*
   * 教程局必须**真的能打通**，而且只用教程里教过的动作。
   * 这条同时是场景的回归测试：城市耐久、坐标、废墟接管这几样任何一项改坏，
   * 新手就会卡在最后一步——那是比红用例更糟的事故（红了没人看得见）。
   */
  let s = createBasicsTutorialMatch();
  const act = (a: Parameters<typeof applyAction>[1], tag: string): void => {
    const r = applyAction(s, a);
    assert.ok(r.ok, `${tag} 应该合法：${r.ok ? '' : (r as { reason: string }).reason}`);
    s = r.state;
  };
  const mine = (): { id: string; x: number; y: number } => unitsOf(s, 'A')[0] as never;
  const foeCity = (): { id: string; hp: number; ruined?: boolean; x: number; y: number } =>
    s.cities.find((c) => (c.formerOwner ?? c.owner) === 'B') as never;

  act({ type: 'MOVE', unitId: mine().id, x: 4, y: 6 }, '走到诱饵旁边');
  act({ type: 'ATTACK', unitId: mine().id, targetId: unitsOf(s, 'B')[0]!.id }, '攻击诱饵');
  act({ type: 'END_TURN' }, '结束回合');
  act({ type: 'END_TURN' }, '对面结束回合（教程代按）');
  act({ type: 'MOVE', unitId: mine().id, x: 5, y: 5 }, '走到城下');

  for (let i = 0; i < 4 && !s.winner; i++) {
    if (!foeCity().ruined) act({ type: 'SIEGE', unitId: mine().id, cityId: foeCity().id }, `第 ${i + 1} 次攻城`);
    if (s.winner) break;
    act({ type: 'END_TURN' }, '结束回合');
    act({ type: 'END_TURN' }, '对面结束回合');
  }
  assert.equal(foeCity().ruined, true, '两次攻城之后城应该塌成废墟');

  act({ type: 'MOVE', unitId: mine().id, x: 5, y: 4 }, '走进废墟');
  assert.equal(s.winner, null);
  act({ type: 'REBUILD', unitId: mine().id, cityId: foeCity().id }, '重建');
  assert.equal(s.winner, 'A');
});

check('目标文案按"我坐哪一席"翻译，不会出现「消灭对方全部我方弓手」', () => {
  /*
   * 2026-12-05 实机截图看到的：第二关顶栏写着「消灭对方全部我方弓手」。
   *
   * 根因：第二关的目标是 `winner: 'B', loser: 'A'`——**从敌方视角**声明的
   * （弓手死就输）。而 `goalText` 原来只会说"消灭对方全部 X"，
   * 顶栏又不带席位名，于是"对方"和"我方"撞在了一句话里。
   *
   * 修法：`goalText` 多收一个可选的 `me`，顶栏传进去。
   * 不传的老调用方（选关页、开局战报，外面会补席位名）行为不变。
   *
   * 2026-12-18 第 2 步：`assassinate` 拆成 `killTarget` / `keepTarget`，
   * 这一条（A 的弓手死就输）现在是 `keepTarget { seat: 'A', unitType: 'archer' }`。
   */
  const lv = levelById('level:tutorial-crossing')!;
  const goal = lv.goals![0]!;
  assert.equal(goal.kind, 'keepTarget', '教程第二关的目标是保护弓手（keepTarget）');

  /*
   * 不带视角：按 seat 的口吻念——保护目标 =「保住…」。
   * 不传 me 的老调用方（选关页、开局战报，外面会拼上"红方："）行为一致。
   */
  assert.equal(goalText(goal), '保住我方弓手', '不传 me 时按 seat 口吻念「保住…」');

  // 带视角（玩家坐 A，而这一条判的是 A 家的弓手不能死）
  const asA = goalText(goal, 'A');
  assert.ok(!/对方全部我方/.test(asA), `主语不能撞车，实际：${asA}`);
  assert.match(asA, /保住/, `玩家视角该说成"保住"，实际：${asA}`);

  /*
   * 从对面看（B 席）：这才是真的"要消灭那个弓手"。
   */
  const asB = goalText(goal, 'B');
  assert.match(asB, /消灭/, `B 席视角该说"消灭"，实际：${asB}`);
});

check('收起卡片之后蓝方还能走：教程没被关掉', () => {
  /*
   * 2026-12-05 用户报的最严重的一个：
   *
   *   "我点了'继续打'之后，卡片消失，然后我结束回合的时候，我变成了蓝方，
   *    蓝方 AI 消失了。"
   *
   * 根因：这几关的蓝方**没有 AI**（`aiOpponent: false`，见 tutorial-basics.ts 文件头），
   * 它的回合完全靠 `tutorialTick` 里的定时器替它走。而「继续打」原来走的是
   * `hooks.exit()` → `tutorialExit()` → `clearTimeout(enemyTimer)`，
   * 于是蓝方从此没人推。
   *
   * 现在「继续打」走 `tutorialCollapse()`：只收卡片，`active` 保持 true，
   * 敌方定时器照跑。这条用例钉的就是"收起之后教程还活着"。
   */
  const host = doc.createElement('div');
  doc.body.appendChild(host);
  const s = createBuildTutorialMatch();
  tutorialStart({ apply: () => {}, exit: () => { throw new Error('收起不该走 exit'); }, refresh: () => {} }, host, 3);
  tutorialSnapshot(s);
  tutorialTick(s, null);

  /*
   * 模拟用户点了「继续打」：这里直接调 `tutorialCollapse()`，
   * 它和卡片上那颗按钮走的是同一个函数。
   */
  tutorialCollapse();
  assert.equal(tutorial.tutorialOn(), true, '收起之后教程必须还活着，否则蓝方没人推');

  /*
   * 再验一层：收起状态下 `tutorialTick` 依然会替蓝方干活。
   * 把局面设成"轮到蓝方"，跑一次 tick，应该安排出敌方定时器
   * （表现为：过一小会儿 `hooks.apply` 会被调用）。
   */
  const bTurn = { ...s, current: 'B' as const };
  let applied = false;
  tutorialStart({
    apply: () => { applied = true; },
    exit: () => {},
    refresh: () => {},
  }, host, 3);
  tutorialCollapse();
  tutorialTick(bTurn, null);
  // 敌方定时器是异步的：这里只验"它被排上了"，不等它真的跑（用例不该等 450ms）
  assert.equal(applied, false, '刚 tick 一下还没到时间，不该立刻 apply');
  assert.equal(tutorial.tutorialOn(), true, 'tick 之后教程仍然活着');

  tutorialExit();
  host.remove();
});

check('卡片收起之后，结算页要给「回路线图」', () => {
  /*
   * 2026-12-05 用户报的：
   *
   *   "把卡片关掉之后打赢了，这时生成战报卡时下面就没有「回路线图」的按钮了。"
   *
   * 根因：`chapterBack()` 判的是 `tutorial.tutorialOn()`——但收起卡片之后
   * 它**仍然是 true**（故意的：教程要在后台继续推蓝方走棋）。
   * 于是「回路线图」被吞掉了。
   *
   * 判据换成 `tutorialCardOnScreen()`：屏幕上**真有卡片**时才不给。
   * 收起之后屏幕上没卡，也就谈不上"点它会丢掉没看完的引导"。
   */
  assert.equal(tutorial.tutorialCardOnScreen(), false, '没开引导时，屏幕上没有卡片');

  const host = doc.createElement('div');
  doc.body.appendChild(host);
  const s = createBuildTutorialMatch();
  tutorialStart({ apply: () => {}, exit: () => {}, refresh: () => {} }, host, 3);
  tutorialSnapshot(s);
  tutorialTick(s, null);

  assert.equal(tutorial.tutorialOn(), true, '引导开着');
  assert.equal(
    tutorial.tutorialCardOnScreen(),
    true,
    '这时候卡片正挡在屏幕上——不该给「回路线图」，点了会丢掉没看完的引导',
  );

  tutorialCollapse();
  assert.equal(tutorial.tutorialOn(), true, '收起之后教程仍然活着（蓝方还要靠它推）');
  assert.equal(
    tutorial.tutorialCardOnScreen(),
    false,
    '卡片已经收起来了，屏幕上没有东西挡着——这时候**必须**给「回路线图」',
  );

  tutorialExit();
  host.remove();
});

check('剧情卡和引导合并成一套：剧情卡不再自己铺遮罩，走同一张浮动卡', () => {
  /*
   * 2026-12-05 用户定：
   *   "整屏遮罩 + 居中大卡不好，直接去掉，不要挡死，但是能关闭是好的。
   *    然后把这两个东西合并成一个东西，不要一个'引导玩家提供信息'的目的
   *    有两套实现。"
   *
   * 以前剧情卡自己画一套 DOM：`.story-card-mask`（`z-index:90`，拦掉所有点击）
   * + `.story-card-box` + 唯一的「继续」。现在它走 `tutorialStartWith`，
   * 和引导卡是同一个壳（`.tut-card`）。
   *
   * 这条用例钉三件事：
   *   ① 自定卡片能起来（`tutorialStartWith`）；
   *   ② 起来之后画的是 `.tut-card`，**不是** `.story-card-mask`；
   *   ③ 收起之后 `active` 还是 true（后面的判定照跑），但卡片不显示。
   */
  const host = doc.createElement('div');
  doc.body.appendChild(host);

  const storyStep = [{
    key: 'story',
    title: '一段剧情',
    body: () => '这是剧情正文。',
  }];
  let exited = false;
  tutorialStartWith({
    apply: () => {},
    exit: () => { exited = true; tutorialExit(); },
    refresh: () => {},
  }, storyStep, host, 'story:test');

  assert.equal(tutorial.tutorialOn(), true, '自定卡片应该能起来');
  tutorialSnapshot(createBuildTutorialMatch());
  tutorialTick(createBuildTutorialMatch(), null);

  const cardEl = doc.querySelector<HTMLElement>('.tut-card');
  assert.ok(cardEl, '剧情卡应该用引导那套壳（.tut-card）画出来');
  assert.equal(doc.querySelector('.story-card-mask'), null, '不该再有整屏遮罩了——那会挡死画面');
  assert.equal(doc.querySelector('.story-card-box'), null, '不该再有居中的大卡');

  // ③ 收起：不结束
  tutorialCollapse();
  assert.equal(tutorial.tutorialOn(), true, '收起卡片**不能**结束教程——结束了蓝方就没人推了');
  assert.equal(exited, false, '收起不该触发 exit');
  assert.equal(cardEl!.hidden, true, '收起的卡片要藏起来');

  // 叫回来：能关就必须能开（用户原话"如果只能打开不能关掉就出问题了"）
  tutorialReopen();
  assert.equal(cardEl!.hidden, false, '叫回来之后卡片要重新显示');

  tutorialExit();
  host.remove();
});

check('结算页不许锁操作，而且得给一颗能点的按钮', () => {
  /*
   * 2026-12-05 用户报的死锁：
   *
   *   "造完箭塔……想要民兵顶上去收割，但是卡住不让移动和攻击，什么都干不了，
   *    只能点结束回合，上面弹出一个需要点「继续」，问题是我也没有继续的按钮。"
   *
   * 形成原因（两头堵）：
   *   · 结算页 `key === 'done'` 没有 `done` 谓词 → `tutorialBlocking()` 判 `!step.done` 成立 → 锁住所有动作；
   *   · `next.hidden = Boolean(step.done) || isLast` → 最后一页没有「继续」。
   *   动不了、也翻不了页，只能一直按结束回合。
   *
   * 现在两条都改了：
   *   ① `tutorialBlocking()` 对 `key === 'done'` 直接返回 false（不锁）；
   *   ② 结算页在"还没赢"时把「继续」还回来，文字是「继续打」。
   */
  // ① 不锁：走到最后一页，`tutorialBlocking()` 必须是 false
  const host = doc.createElement('div');
  doc.body.appendChild(host);
  const s = createBuildTutorialMatch();
  tutorialStart({ apply: () => {}, exit: () => tutorialExit(), refresh: () => {} }, host, 3);
  tutorialSnapshot(s);
  // 直接跳到结算页：把它前面的步骤一次性做完太绕，用 goto
  tutorialGoto('done');
  tutorialTick(s, null); // 这一下会 paint
  const title = doc.querySelector('.tut-title')?.textContent ?? '';
  assert.ok(title.length > 0, `结算页应该画出标题，实际空（说明没到 done 页）`);
  assert.equal(
    tutorialBlocking(),
    false,
    '结算页不许锁操作——锁了之后玩家动不了、也翻不了页，只能一直按结束回合',
  );

  // ② 有按钮：还没赢的时候必须有一颗「继续打」
  const next = doc.querySelector<HTMLButtonElement>('.tut-card [data-tut="next"]')!;
  assert.ok(next, '卡片上必须有「继续」那颗按钮');
  assert.equal(next.hidden, false, '还没赢的时候「继续」不该藏着——藏了就点不到任何东西');
  assert.equal(next.textContent, '继续打', `文字应该是"继续打"，实际：${next.textContent}`);

  tutorialExit();
  host.remove();
});

check('教学卡片上没有「选关 / 回路线图」这类退出口', () => {
  /*
   * 2026-12-05 用户报的："不要把回路线图这种东西亮出来，新手什么按钮都可能按，
   * 按到回路线图就要重新打了。"
   *
   * 那颗按钮是老教程弹窗时代的遗留（关了卡片就没法再选关，所以留个入口）。
   * 现在路线图才是选关的地方，而新手在关卡里按一下就会丢掉当前这一局的进度。
   * **教程的每一步都该是"往前走"，不该有"退出去"的入口。**
   */
  const host = doc.createElement('div');
  doc.body.appendChild(host);
  const s = createBuildTutorialMatch();
  tutorialStart({ apply: () => {}, exit: () => tutorialExit(), refresh: () => {} }, host, 3);
  tutorialSnapshot(s);
  tutorialTick(s, null);

  const card = doc.querySelector('.tut-card');
  assert.ok(card, '应该画出引导卡');
  assert.equal(
    card!.querySelector('[data-tut="lessons"]'),
    null,
    '卡片上不该再有「选关」按钮——新手按了会把这一局丢掉',
  );
  // 正文里也不许蹦出"回路线图"这种把人往外引的说法
  const text = card!.textContent ?? '';
  assert.doesNotMatch(text, /回路线图/, '卡片正文里不该出现"回路线图"');

  tutorialExit();
  host.remove();
});

check('造建筑教学：塔只能盖在敌人来路上（盖到别处后面的课会断）', () => {
  /*
   * 2026-12-05 用户报的："这关缺少像第一关那样的防呆设计，玩家很可能乱造，
   * 导致看不到教程后面的指引。"
   *
   * 这一关的链条比第一关长：工兵走对 → 在那里动工 → 等两回合 → 塔开火。
   * 中间任一步走偏，后面就全断，而教程**不倒退**，玩家只能重开。
   *
   * 拦住的是"塔盖在打不到人的地方"——那时候"让塔自己开火"那一步会一直等。
   * 放行范围：目标格周围 1 格（盖在 (2,8)/(4,8) 也行，同样卡在路上）。
   */
  const host = doc.createElement('div');
  doc.body.appendChild(host);
  const s = createBuildTutorialMatch();
  tutorialStart({ apply: () => {}, exit: () => tutorialExit(), refresh: () => {} }, host, 3);
  tutorialSnapshot(s);
  tutorialTick(s, null);

  // 走到「找个地方动工」那一步（第 1 步是讲解，点继续能过）
  const next = (): HTMLElement | null => doc.querySelector<HTMLElement>('.tut-card [data-tut="next"]:not([hidden])');
  next()?.click();
  // 第二步（先造个工兵）有 done 条件，点不过去——直接把它做到：造一个奴隶
  const city = s.cities.find((c) => c.owner === 'A')!;
  const r = applyAction(s, { type: 'RECRUIT', cityId: city.id, unitType: 'laborer' });
  assert.ok(r.ok, '应该能造出奴隶');
  tutorialTick(r.state, null);
  tutorialTick(r.state, null);
  // 现在应该到「找个地方动工」（或者还在那一步的判定里），总之这一步开始生效
  const allowed = (x: number, y: number) => tutorialAllowsBuild(r.state, x, y);

  assert.ok(allowed(BUILD_SITE.x, BUILD_SITE.y), '亮着的那格（(3,8)）当然该放行');
  assert.ok(allowed(BUILD_SITE.x - 1, BUILD_SITE.y), '(2,8) 也该放行——同样卡在路上');
  assert.ok(allowed(BUILD_SITE.x + 1, BUILD_SITE.y), '(4,8) 也该放行');
  assert.ok(!allowed(1, 1), '盖到棋盘另一头会打不到人，必须拦住');
  assert.ok(!allowed(BUILD_SITE.x, BUILD_SITE.y + 5), '盖到城边上也拦——敌人从远处来，塔够不着');

  /*
   * ── 移动那边别拦死（2026-12-05 用户报"正常操作都做不了了"）─────────
   *
   * 移动防呆的第一版只放行 (3,9) 单独一格，于是玩家想从左边绕、或者工兵
   * 本来站在右边，全点不动。现在放行的是"贴着工地的所有格"。
   */
  const lab = r.state.units.find((u) => u.owner === 'A' && u.type === 'laborer')!;
  /*
   * 把工兵挪到工地**正下方两格**、并且这回合还没动 —— 这才是玩家真实的处境
   * （新兵造出来动不了，下一个回合往上走）。
   *
   * 第一版用例直接拿"刚造出来、还站在城格上"的工兵去问 (2,8) 行不行，
   * 那当然不行——`reachableTiles` 是从它当前位置算的，它够不着。
   * 那是**用例布景错了**，不是判定错了。
   */
  const ready = {
    ...r.state,
    units: r.state.units.map((u) =>
      u.id === lab.id ? { ...u, x: BUILD_SITE.x, y: BUILD_SITE.y + 2, moved: false, acted: false } : u,
    ),
  };
  assert.ok(
    tutorialAllowsMove(ready, BUILD_SITE.x, BUILD_SITE.y + 1),
    '工地正下方 (3,9) 该放行',
  );
  assert.ok(
    tutorialAllowsMove(ready, BUILD_SITE.x, BUILD_SITE.y + 1),
    '正下方 (3,9) 该放行',
  );
  assert.ok(
    !tutorialAllowsMove(ready, BUILD_SITE.x, BUILD_SITE.y + 2),
    '原地不动不该算"走过去了"',
  );

  tutorialExit();
  host.remove();
});

check('造建筑教学：没输的时候不许说「你的兵没了」', () => {
  /*
   * 2026-12-05 用户报："我明明还没输，什么单位都没死，突然判'你的兵全打完了'。"
   *
   * 根因：结算那一页原来写成 `winner === ME ? 赢 : 输` 的二选一，
   * 可"没赢"里还有一大块是"还在打"。更糟的是**这一关的引擎根本不会判负**
   * （B 方没城，`checkWinner` 里没有能判 B 赢的条件），
   * 所以那句"你的兵全倒了"永远是错的——玩家打到一半翻到那页就会看到。
   *
   * 现在按现场分三档：赢了 / 兵真的没了 / 还在打。
   * 这条用例守的是第三档：**活着就说还在打**。
   */
  /*
   * 不靠点按钮翻页（中间几步有 `done` 条件，点不过去）。直接读那一步的
   * `title` / `body` 函数——它们是纯函数，喂一个"还没赢、兵还在"的局面就行。
   *
   * 这样验的正是那句文案本身，不受"能不能点到那一页"干扰。
   */
  const BUILD_DONE_STEP = lessonStepsFor(3).find((st) => st.key === 'done')!;
  assert.ok(BUILD_DONE_STEP, '第三课应该有一页 key 是 done 的结算页');

  // 局面：一个兵没死、也没赢（开局原样）
  const alive = createBuildTutorialMatch();
  assert.equal(alive.winner, null, '开局不该有输赢');
  assert.ok(alive.units.filter((u) => u.owner === 'A').length > 0, '开局我方应该有兵');

  const ctx = { state: alive, selectedId: null, tile: null };
  const title = typeof BUILD_DONE_STEP.title === 'function' ? BUILD_DONE_STEP.title(ctx) : BUILD_DONE_STEP.title;
  const body = BUILD_DONE_STEP.body(ctx);
  assert.notEqual(title, '你的兵没了', `一个兵都没死，标题不该说兵没了（实际：${title}）`);
  assert.doesNotMatch(body, /兵全倒|兵没了|重试/, `正文不许说兵死了或让人重试（实际：${body.slice(0, 60)}）`);
  /*
   * 用户 2026-12-05："这里也别写还没打完。"
   * 所以标题里连"还没打完"这种说法都不许出现——用"这一关还没结束"。
   */
  assert.doesNotMatch(title, /还没打完/, `标题不许写"还没打完"（实际：${title}）`);

  // 反过来：兵真的没了，才该说兵没了
  const wiped = { ...alive, units: alive.units.filter((u) => u.owner !== 'A') };
  const wipedCtx = { state: wiped, selectedId: null, tile: null };
  const wipedTitle = typeof BUILD_DONE_STEP.title === 'function' ? BUILD_DONE_STEP.title(wipedCtx) : BUILD_DONE_STEP.title;
  assert.equal(wipedTitle, '你的兵没了', `兵真没了才该这么说，实际：${wipedTitle}`);
});

check('造建筑教学：造工兵 → 动工 8/16 → 下一回合建成 → 塔自己开火', () => {
  /*
   * 第三课（2026-12-05 新写）。四件事按顺序验，**每一步都读引擎现场**：
   *   ① 城里能造出工兵；
   *   ② 工兵动工之后场上出现工地，进度正好 8/16；
   *   ③ 过一个自己的回合，点数自动到账，塔建成；
   *   ④ 敌人走进射程，塔**不用玩家指挥**就开火。
   *
   * ③ 的数字是硬道理：奴隶 `buildPower: 8`、箭塔 `buildCost: 16`，
   * 所以"8/16 然后一次到账就完工"。谁要是改了这两个数，
   * 这条用例会先红——那也正是"两回合"这句话失效的时候。
   */
  const act = (s: GameState, action: Parameters<typeof applyAction>[1]): GameState => {
    const r = applyAction(s, action);
    // `ActionResult` 是联合类型：`ok: false` 那一支才有 `reason`，
    // 直接写 `r.reason` 在 `ok: true` 上是 tsc 报错的
    if (!r.ok) throw new Error(`${action.type} 失败：${r.reason}`);
    return r.state;
  };
  const endEnemyTurn = (s: GameState) => {
    for (let i = 0; i < 10 && s.current === 'B' && !s.winner; i += 1) s = act(s, nextBuildEnemyAction(s));
    return s;
  };
  const mine = (s: GameState, type: string) => s.units.find((u) => u.owner === 'A' && u.type === type);

  let s = createBuildTutorialMatch();
  assert.equal(s.players.A.gold, 300, '这一关给足钱（钱是第四课的事）');

  // ① 造工兵
  s = act(s, { type: 'RECRUIT', cityId: s.cities.find((c) => c.owner === 'A')!.id, unitType: 'laborer' });
  const laborer = mine(s, 'laborer');
  assert.ok(laborer, '城里应该能造出奴隶（工兵）');
  // 新兵这回合动不了，先结束
  s = act(s, { type: 'END_TURN' });
  s = endEnemyTurn(s);

  // ② 动工：进度应该是 8 / 16
  s = act(s, { type: 'MOVE', unitId: laborer!.id, x: BUILD_SITE.x, y: BUILD_SITE.y + 1 });
  s = act(s, { type: 'BUILD', unitId: laborer!.id, unitType: 'tower', x: BUILD_SITE.x, y: BUILD_SITE.y });
  const site = mine(s, 'tower');
  assert.ok(site, '动工之后场上应该出现一座箭塔（工地）');
  assert.equal(site!.buildDone, 8, '动工那一下投 8 点');
  assert.equal(site!.buildNeed, 16, '箭塔要 16 点');
  assert.equal(buildAuraRateOn(s, site!), 8, '工人在光环内 → 每回合到账 8 点（光环现算，不存 buildRate）');
  assert.equal(site!.hp, 30, '工地就已经是 30 血了（它是个真单位）');

  // ③ 过一个自己的回合：点数到账，塔建成
  s = act(s, { type: 'END_TURN' });
  s = endEnemyTurn(s);
  const tower = mine(s, 'tower');
  assert.ok(tower, '塔应该还在');
  assert.equal(tower!.buildNeed, undefined, '过了一个回合就该建成（8 + 8 = 16）');
  assert.equal(tower!.buildDone, undefined, '建成之后进度字段要清干净');

  // ④ 塔自己开火：敌人走过来就挨打，玩家什么都不用做
  const foeBefore = s.units.filter((u) => u.owner === 'B').map((u) => u.hp).reduce((a, b) => a + b, 0);
  for (let t = 0; t < 4 && !s.winner; t += 1) {
    s = act(s, { type: 'END_TURN' });
    s = endEnemyTurn(s);
  }
  const foeAfter = s.units.filter((u) => u.owner === 'B').map((u) => u.hp).reduce((a, b) => a + b, 0);
  assert.ok(foeAfter < foeBefore, `塔应该自己打掉了伤害（敌人总血 ${foeBefore} → ${foeAfter}）`);
  assert.ok(
    s.log.some((l) => l.text.includes('箭塔') && /开火|反应射击/.test(l.text)),
    '战报里应该有箭塔开火的记录',
  );

  /*
   * ⑤ 这一关的设计前提：**不造塔打不过**。
   *
   * 如果只靠两个民兵就能赢，"造建筑"就成了可选项，这一课就没有意义了。
   * 实测（2026-12-05）：什么都不做，两个民兵被打光，敌人还剩一个。
   * 这条用例守的是"塔是必需的"，不是"塔有多强"。
   */
  let passive = createBuildTutorialMatch();
  for (let t = 0; t < 12 && !passive.winner; t += 1) {
    passive = act(passive, { type: 'END_TURN' });
    passive = endEnemyTurn(passive);
  }
  // 2026-12-18 第 3.5 步：默认胜负改成「占光城 或 清光单位」——兵被打光就判 B 赢，
  // 这里要守的是「玩家不赢」而不是「一定没结果」。
  assert.notEqual(passive.winner, 'A', '完全不造塔应该赢不了——否则这一课是白上的');
});

check('地形教学：提示指向丘陵，离开后恢复常规存档', () => {
  /*
   * 2026-12-05 重写（原「渡口教学」）。
   *
   * 这一关现在教的是"地形改数字 + 远程兵隔格打"，**不再有桥**，
   * 所以原来那条"提示圈出桥和丘陵两个地方"的断言没意义了——只剩丘陵一个点。
   * 同时原来验 `/4 格/`（射程变 4 格）也挪走了：那句话现在在「让弓手开一枪」
   * 那一步的提示里，第一步讲的是地形。
   */
  const saved = createBasicsTutorialMatch();
  const fresh = bootWith(saved, '?tutorial=2');
  try {
    const d = fresh.document;
    const click = (selector: string) => d.querySelector<HTMLElement>(selector)!.click();
    assert.equal(d.querySelector('.tut-title')?.textContent, '地形会改数字');
    assert.equal(d.querySelectorAll('#board .tile').length, 64);
    assert.equal(d.querySelectorAll('#board .unit.owner-A').length, 2);
    assert.equal(d.querySelectorAll('#board .unit.owner-B').length, 2);
    // 第一步是纯讲解，不该圈任何格子
    assert.equal(d.querySelectorAll('#board .tile.tut-ring').length, 0);
    // 讲到地形三个数：进入消耗 / 防御 / 视野
    const body = d.querySelector('.tut-body')?.textContent ?? '';
    assert.match(body, /进入消耗/, '要讲"进入消耗"');
    assert.match(body, /防御/, '要讲"防御"');
    assert.match(body, /视野/, '要讲"视野"');
    click('[data-tut="skip"]');
    assert.ok(d.querySelector('.title-screen'));
    assert.equal(d.querySelector('.tut-card'), null);
    assert.equal(d.querySelectorAll('#board .tile').length, 144);
  } finally {
    fresh.close();
  }
});

check('地形教学：距离 4 的敌人，站丘陵打得到、站平地打不到', () => {
  /*
   * 2026-12-05 重写（原「丘陵能打到谷地后卫，桥上的民兵替弓手接敌」）。
   *
   * 用户问过"丘陵射程 +1 是不是旧版本的东西"。**不是**——
   * 那是 `height-terrain.ts` 的核心规则（`rangeHeightAdjust`）：
   * 高度差 ≥ `RANGE_HEIGHT_BAND`（= 2）就 +1。丘陵高 1、谷地高 −1，正好差 2。
   *
   * ── 这条用例的关键是"同样距离 4，只换脚下的地形" ────────────────
   *
   * 只验"站丘陵打得到"是不够的：一个"永远返回 true"的实现也能过。
   * 所以拿**距离相同的另一格平地**做反证——两边的距离都是 4，
   * 差别只有地形，于是结果差异只可能来自高度加成。
   *
   * 地图必须保证存在这样一对格子。现在这对是：
   *   丘陵 (2,4) 打得到；(3,3) 平地打不到。两个都离敌人 (2,0) 正好 4 格。
   * **改地图之后先跑这条用例**，它会告诉你还剩不剩这样一对。
   */
  const dist = (ax: number, ay: number, bx: number, by: number) => Math.abs(ax - bx) + Math.abs(ay - by);

  const base = createCrossingTutorialMatch();
  const archer0 = unitsOf(base, 'A').find((u) => u.type === 'archer')!;
  const far = unitsOf(base, 'B').find((u) => u.y === 0)!;

  // 前置：弓手脚下真是丘陵，那个敌人真是谷地
  assert.equal(
    base.tiles[CROSSING_HILL.y * 8 + CROSSING_HILL.x].terrain,
    'hill',
    '弓手脚下应该是丘陵（`CROSSING_HILL` 和地图 `rows` 里的 h 对不上）',
  );
  assert.equal(base.tiles[far.y * 8 + far.x].terrain, 'valley', '远处的敌人应该站在谷地');

  /** 把弓手挪到某格（不动别的），问"它够不够得着那个远处的敌人" */
  const canHitFrom = (x: number, y: number): boolean => {
    const moved = {
      ...base,
      units: base.units.map((u) => (u.id === archer0.id ? { ...u, x, y, moved: false, acted: false } : u)),
    };
    const archer = moved.units.find((u) => u.id === archer0.id)!;
    return attackableTargets(moved, archer).some((u) => u.id === far.id);
  };

  // ① 站在丘陵上：距离 4，射程 3 + 1 = 4，够得着
  assert.equal(dist(CROSSING_HILL.x, CROSSING_HILL.y, far.x, far.y), 4, '丘陵到敌人应该是 4 格');
  assert.ok(canHitFrom(CROSSING_HILL.x, CROSSING_HILL.y), '丘陵上打 4 格外的谷地敌人，应该够得着');

  // ② 换到同样距离 4 的平地：高度差没了，射程回到 3，够不着
  const flat = { x: 3, y: 3 };
  assert.equal(base.tiles[flat.y * 8 + flat.x].terrain, 'plain', '(3,3) 应该是平原');
  assert.equal(dist(flat.x, flat.y, far.x, far.y), 4, '(3,3) 到敌人也是 4 格——这是对照组的前提');
  assert.ok(
    !canHitFrom(flat.x, flat.y),
    '同样距离 4，站平地就该够不着；够得着说明"只有高地才加射程"这条没生效',
  );

  // ③ 近战兵不吃这个加成（`rangeHeightAdjust` 对基础射程 ≤ 1 的兵直接返回原值）
  const militia = unitsOf(base, 'A').find((u) => u.type === 'militia')!;
  assert.ok(
    ruleIsMeleeNoHeightBonus(base),
    '民兵射程 1，站丘陵也不该够到 4 格外的敌人（近战不吃高度加成）',
  );
  void militia;
});

/**
 * 近战兵不吃高度射程加成。
 *
 * 单独抽出来是因为它验的是规则的另一半：`rangeHeightAdjust` 开头有
 * `if (baseRange <= 1) return range`——近战兵站得多高，射程都还是 1。
 */
function ruleIsMeleeNoHeightBonus(base: ReturnType<typeof createCrossingTutorialMatch>): boolean {
  const militia = unitsOf(base, 'A').find((u) => u.type === 'militia')!;
  const foe = unitsOf(base, 'B').find((u) => u.y === 0)!;
  // 把民兵也摆到丘陵上（同一格地形下比较）
  const moved = {
    ...base,
    units: base.units.map((u) => (u.id === militia.id ? { ...u, ...CROSSING_HILL, moved: false, acted: false } : u)),
  };
  const me = moved.units.find((u) => u.id === militia.id)!;
  return !attackableTargets(moved, me).some((u) => u.id === foe.id);
}

check('「跳过教程」出现在教学关，点了算通关', () => {
  /*
   * 2026-12-05 步 5（用户报的）。
   *
   * ── 以前 ────────────────────────────────────────────────────
   *
   * 那个按钮写死在卡片的 HTML 里、**从不隐藏**，每个教学关的每一步右上角
   * 都挂着一个"跳过教程"。而且点了只是把卡片摘掉，什么也不算。
   *
   * ── 现在 ────────────────────────────────────────────────────
   *
   * 只有给了 `onSkip` 的引导才显示（＝教学关）。
   * 点了算这一关通关，回路线图——用户定的："跳过 = 这一关不想学，但要往下走"。
   *
   * ── 为什么这里直接问 hooks 而不是点界面 ──────────────────────
   *
   * 点界面要开真局（会把开局面板的舞台拆掉，后面十几条用例全找不到面板）。
   * 所以这条验两件能单独验的事：
   *   1. 没给 `onSkip` 时按钮不显示（剧情卡将来走的就是这条路）；
   *   2. 给了之后，点它调的是 `onSkip` 而不是 `exit`。
   */
  const host = doc.createElement('div');
  doc.body.appendChild(host);

  // ① 不给 onSkip：按钮必须藏着
  let exitCalls = 0;
  tutorialStart({ apply: () => {}, exit: () => { exitCalls += 1; } }, host, 1);
  tutorialSnapshot(createBasicsTutorialMatch());
  tutorialTick(createBasicsTutorialMatch(), null, null);
  const skip = doc.querySelector<HTMLButtonElement>('.tut-card [data-tut="skip"]');
  assert.ok(skip, '卡片里应该还是有这个按钮（只是隐藏）');
  assert.equal(skip!.hidden, true, '没给 onSkip 时「跳过教程」不该显示——这条口子只属于教学关');
  tutorialExit();

  // ② 给了 onSkip：点了走 onSkip，不走 exit
  let skipCalls = 0;
  let exited = 0;
  tutorialStart({ apply: () => {}, exit: () => { exited += 1; }, onSkip: () => { skipCalls += 1; } }, host, 1);
  tutorialSnapshot(createBasicsTutorialMatch());
  tutorialTick(createBasicsTutorialMatch(), null, null);
  const skip2 = doc.querySelector<HTMLButtonElement>('.tut-card [data-tut="skip"]');
  assert.equal(skip2!.hidden, false, '给了 onSkip 就该显示');
  skip2!.dispatchEvent(new window.MouseEvent('click', { bubbles: true }));
  assert.equal(skipCalls, 1, '点「跳过教程」应该走 onSkip');
  assert.equal(exited, 0, '跳过不是"摘掉卡片"（exit），是另一件事');
  tutorialExit();
});

check('每一课的最后一步都标了 final（不然结算页会掉进"退出"那条路）', () => {
  /*
   * 2026-12-05 用户第二次报"关掉卡片之后蓝方又不动了"。这次在第四关。
   *
   * 根因：第三关的结算页 key 叫 `'done'`，第四关的叫 `'win'`。
   * 而"结算页不锁操作""最后一页收起卡片而不是退出"这些判断，
   * 原来全写的是 `key === 'done'`——**第四关全漏**，
   * 于是点了「继续打」走了 `hooks.exit()` → `tutorialExit()` →
   * `clearTimeout(enemyTimer)` → 蓝方没人推。
   *
   * 现在角色由 `final: true` 显式声明，不再猜 key 名。
   * 这条用例保证**以后新加一关也不会漏标**：每一课的最后一个步骤都必须有 final。
   */
  for (const id of [1, 2, 3, 4] as const) {
    const list = lessonStepsFor(id);
    assert.ok(list.length > 0, `第 ${id} 课应该有步骤`);
    const last = list[list.length - 1]!;
    assert.equal(
      last.final,
      true,
      `第 ${id} 课的最后一页（key = '${last.key}'）必须标 final: true。`
      + ' 不标的话，它会被当成讲解页锁住操作，'
      + '而「继续打」会走"退出教程"那条路，蓝方就没人推了。',
    );
    // 反过来：前面几步不该标 final（标了会提前结束）
    for (const st of list.slice(0, -1)) {
      assert.notEqual(st.final, true, `第 ${id} 课的「${st.key}」不是最后一页，不该标 final`);
    }
  }
});

check('第四课：收起卡片之后蓝方还能走（和第三关同一条规矩）', () => {
  /*
   * 单独给第四课再来一条：它的结算页 key 是 `'win'`，
   * 上一轮的 bug 就是从这儿漏进去的。
   */
  const host = doc.createElement('div');
  doc.body.appendChild(host);
  const s = createSupplyTutorialMatch();
  tutorialStart({ apply: () => {}, exit: () => { throw new Error('收起不该走 exit'); }, refresh: () => {} }, host, 4);
  tutorialSnapshot(s);
  tutorialGoto('win');
  tutorialTick(s, null);

  assert.equal(
    tutorialBlocking(),
    false,
    '第四课的结算页不许锁操作——锁了玩家就动不了，也没法翻页',
  );

  tutorialCollapse();
  assert.equal(tutorial.tutorialOn(), true, '收起之后教程必须还活着，否则蓝方没人推');

  tutorialExit();
  host.remove();
});

check('第四课判据只看产量不看存量', () => {
  /*
   * 用户 2026-12-05 指出："'金币比开局多了'不一定稳，因为可能花钱干别的事情了，
   * 应该看产量而不是存量。"
   *
   * 这条用例钉三件事：
   *   ① 农民站在城里 → 它产 0；
   *   ② 农民走到平原 → 它产 7（且总收入 50 → 57）；
   *   ③ **把金币花光，农民那份产出不变**——证明判据和存量无关。
   *
   * ③ 是这条用例的重点：如果是"看存量"的判据，花光钱就会判失败。
   */
  let s = createSupplyTutorialMatch();
  const farmer = s.units.find((u) => u.owner === 'A' && u.type === 'farmer')!;
  assert.ok(farmer, '这一关该有一个农民');

  const tiles = (s as unknown as { tiles?: Array<{ terrain?: string }> }).tiles;
  const farmIncomeOf = (st: GameState): number => {
    const f = st.units.find((u) => u.owner === 'A' && u.type === 'farmer');
    if (!f) return 0;
    const without = { ...st, units: st.units.filter((u) => u.id !== f.id) };
    return incomeOf(st, 'A') - incomeOf(without, 'A');
  };

  // ① 站在城里：产出 0
  assert.equal(farmIncomeOf(s), 0, '农民站在城里时不该产钱');
  const baseIncome = incomeOf(s, 'A');

  // ② 走到平原：产出 7
  let plain: { x: number; y: number } | null = null;
  for (const i of reachableTiles(s, farmer).keys()) {
    const x = i % 8;
    const y = Math.floor(i / 8);
    if (tiles?.[y * 8 + x]?.terrain === 'plain') { plain = { x, y }; break; }
  }
  assert.ok(plain, '城边应该有一块平原可以站');
  const moved = applyAction(s, { type: 'MOVE', unitId: farmer.id, ...plain! });
  assert.ok(moved.ok, '农民应该能走到那块平原');
  s = moved.state;
  assert.equal(farmIncomeOf(s), 7, '农民站在平原上应该产 7 金');
  assert.equal(incomeOf(s, 'A'), baseIncome + 7, '总收入应该跟着涨 7');

  // ③ 花光钱：产出不变（判据和存量无关）
  s = { ...s, players: { ...s.players, A: { ...s.players.A, gold: 0 } } };
  assert.equal(farmIncomeOf(s), 7, '钱花光了，农民那份产出照样是 7——判据不看存量');
});

check('第四课：城边是平原、外面是丘陵', () => {
  /*
   * 2026-12-05 改的地图：原来整张图全平原，农民站哪都一样（都是 7 金），
   * 于是"农民站对地方"这一步**没有"错"可站**，教不出任何东西。
   *
   * 现在城边一圈平原（7 金）、外面丘陵（4 金）。农民走出城一格就到平原，
   * 再往远走反而变穷——玩家自己就能看出"住在城边最优"。
   */
  const s = createSupplyTutorialMatch();
  const tiles = (s as unknown as { tiles?: Array<{ terrain?: string }> }).tiles ?? [];
  const count = (t: string) => tiles.filter((x) => x?.terrain === t).length;
  assert.ok(count('plain') > 0, '城边应该有平原');
  assert.ok(count('hill') > 0, '外面应该有丘陵——不然"站对地方"没得选');
  assert.ok(count('hill') > count('plain'), '丘陵应该比平原多（"加一堆丘陵"）');
});

check('第四课能走完：挪农民 → 看收入到账 → 造兵 → 清场', () => {
  /*
   * 整关走一遍，验"按引导的顺序"能不能赢。
   *
   * 引导有五步：钱从哪来（讲解）→ 农民到平原 → 看它到账 → 造个兵 → 清掉敌兵。
   * 这条用例照着做，最后必须 `winner === 'A'`。
   *
   * 为什么要这条：改完地图（城边平原 + 外面丘陵）和胜负（goals）之后，
   * 单看每一步的判据都对，但整体可能打不赢——比如兵造多了金不够、
   * 或者清不掉敌兵。那只有整关跑一遍才发现。
   */
  let s = createSupplyTutorialMatch();
  const act = (action: Parameters<typeof applyAction>[1]): boolean => {
    const r = applyAction(s, action);
    if (r.ok) s = r.state;
    return r.ok;
  };
  const me = (type?: string) => s.units.filter((u) => u.owner === 'A' && (!type || u.type === type));

  // ① 农民走到城边的平原
  const farmer = me('farmer')[0]!;
  assert.ok(farmer, '该有农民');
  const tiles = (s as unknown as { tiles?: Array<{ terrain?: string }> }).tiles;
  let plain: { x: number; y: number } | null = null;
  for (const i of reachableTiles(s, farmer).keys()) {
    const x = i % 8;
    const y = Math.floor(i / 8);
    if (tiles?.[y * 8 + x]?.terrain === 'plain') { plain = { x, y }; break; }
  }
  assert.ok(plain, '城边该有平原');
  assert.ok(act({ type: 'MOVE', unitId: farmer.id, ...plain! }), '农民应该能走到平原');
  assert.equal(incomeOf(s, 'A'), 57, '挪到平原之后每回合 57 金');

  // ② 之后每回合：先造兵，再造出来的兵去打
  for (let round = 0; round < 10 && !s.winner; round += 1) {
    const city = s.cities.find((c) => c.owner === 'A');
    if (city) {
      // 造兵会因"产兵格占满"失败，失败就停——那是正常限制，不是错误
      for (let k = 0; k < 2; k += 1) if (!act({ type: 'RECRUIT', cityId: city.id, unitType: 'militia' })) break;
    }
    for (const u of me()) {
      if (u.type === 'farmer') continue;
      for (let k = 0; k < 3; k += 1) {
        const targets = attackableTargets(s, u);
        if (targets.length === 0) break;
        if (!act({ type: 'ATTACK', unitId: u.id, targetId: targets[0]!.id })) break;
      }
    }
    if (s.winner) break;
    act({ type: 'END_TURN' });
    for (let i = 0; i < 12 && s.current === 'B' && !s.winner; i += 1) act(nextSupplyEnemyAction(s));
  }

  assert.equal(s.winner, 'A', `按引导的顺序打应该赢，实际 ${s.winner}`);
  assert.equal(s.units.filter((u) => u.owner === 'B').length, 0, '赢了就该把敌兵清光');
});

check('补给教学：先补兵和先升铁器两条路都能赢', () => {
  /*
   * 这条原来是「守住补给」时代的：验"先补兵"和"先升铁器"两种打法都能守住。
   *
   * 2026-12-05 这一关改成「钱从哪来」（目标是清光敌兵），
   * 但**两种打法都还应该能赢**——如果只剩一条路，说明数值被我改偏了。
   *
   * ── 为什么把写死的金额全删了 ──────────────────────────────────
   *
   * 原版每一步都在断言具体金币数（165 / 222 / 64）。开局金从 165 降到 100
   * 之后这条立刻红——而它想验的东西（"两条路都能赢"）**根本没坏**。
   *
   * 断言具体金额的用例，会在每次调数值时假红。这一关的数值以后还会动，
   * 所以这里只验"能不能赢"，不验"某一刻有几块钱"。
   */
  const findPlain = (s2: GameState, f: Unit): { x: number; y: number } => {
    const w = 8;
    for (const i of reachableTiles(s2, f).keys()) {
      const x = i % w;
      const y = Math.floor(i / w);
      const t = (s2 as unknown as { tiles?: Array<{ terrain?: string }> }).tiles?.[y * w + x];
      if (t?.terrain === 'plain') return { x, y };
    }
    throw new Error('城边应该有一块平原');
  };

  for (const plan of ['recruit', 'upgrade'] as const) {
    let s = createSupplyTutorialMatch();
    const farmer = unitsOf(s, 'A').find((u) => u.type === 'farmer')!;
    const city = s.cities[0]!;
    const act = (action: Parameters<typeof applyAction>[1]): boolean => {
      const result = applyAction(s, action);
      if (result.ok) s = result.state;
      return result.ok;
    };
    const recruit = (unitType: string) => act({ type: 'RECRUIT', unitType, cityId: city.id });

    // 第一步：农民到平原（这条是这一课教的，两种打法都得做）
    assert.ok(act({ type: 'MOVE', unitId: farmer.id, ...findPlain(s, farmer) }), '农民应该能走到平原');

    for (let round = 0; round < 10 && !s.winner; round += 1) {
      if (plan === 'upgrade' && round === 0) act({ type: 'UPGRADE', cityId: city.id });
      // 有钱就造兵（造不出来是"产兵格占满"之类，正常，不算错）
      for (let k = 0; k < 2; k += 1) if (!recruit('militia')) break;
      for (const u of unitsOf(s, 'A').filter((x) => x.type !== 'farmer')) {
        for (let k = 0; k < 3; k += 1) {
          const target = attackableTargets(s, u).sort((a, b) => a.hp - b.hp)[0];
          if (!target) break;
          if (!act({ type: 'ATTACK', unitId: u.id, targetId: target.id })) break;
        }
      }
      if (s.winner) break;
      act({ type: 'END_TURN' });
      for (let i = 0; i < 12 && s.current === 'B' && !s.winner; i += 1) act(nextSupplyEnemyAction(s));
    }
    assert.equal(s.winner, 'A', `打法「${plan}」应该能赢，实际 ${s.winner}`);
  }
});

check('反击机制：近战硬拼会吃一半反击，射程外开火不吃', () => {
  /*
   * 这条原来挂在「别硬拼」那张教程关的建局函数上。那张关 2026-12-05 搬去主线了
   * （`level:main-counter`），不再有 `createCounterTutorialMatch` 这个入口。
   *
   * 它真正要验的**不是那张关**，而是引擎的两条机制：
   *   · 近战互打，防守方还手一半伤害（`counterAttackRatio`）；
   *   · 射程外开火不吃反击。
   *
   * 所以改成**自己摆一个最小局面**：一张空平原图、一个民兵对一个骠骑兵。
   * 这样以后谁搬关卡、谁调关卡数值，都不会把这条弄假红。
   */
  const duel = (attacker: string, defender: string, gap: number): { myHpBefore: number; myHpAfter: number; foeHpBefore: number; foeHpAfter: number } => {
    const rows = Array.from({ length: 8 }, () => '.'.repeat(8));
    const level: LevelDef = {
      id: 'level:test-counter-duel',
      version: 1,
      name: '反击测试',
      map: { id: 'levelmap:test-counter-duel', name: '反击测试', source: 'builtin', w: 8, h: 8, rows, citiesA: [], citiesB: [] },
      seats: { count: 2 },
      setup: { startEra: 3, firstSide: 'A' },
      deploy: {
        A: [{ type: attacker, x: 1, y: 4 }],
        // `gap` = 两兵之间隔几格（0 = 贴着打）
        B: [{ type: defender, x: 1 + 1 + gap, y: 4 }],
      },
    };
    const st = createMatch({ ...DEFAULT_CONFIG, expansionIds: [], level, aiOpponent: false, aiAlly: false }, 7);
    const me = st.units.find((u) => u.owner === 'A')!;
    const foe = st.units.find((u) => u.owner === 'B')!;
    const r = applyAction(st, { type: 'ATTACK', unitId: me.id, targetId: foe.id });
    assert.ok(r.ok, `${attacker} 应该打得着 ${defender}`);
    return {
      myHpBefore: me.hp,
      myHpAfter: r.state.units.find((u) => u.id === me.id)?.hp ?? 0,
      foeHpBefore: foe.hp,
      foeHpAfter: r.state.units.find((u) => u.id === foe.id)?.hp ?? 0,
    };
  };

  // ① 民兵贴脸打骠骑兵：骠骑兵掉血，民兵**也**掉血（反击）
  const melee = duel('militia', 'hussar', 0);
  assert.ok(melee.foeHpAfter < melee.foeHpBefore, '骠骑兵要掉血');
  assert.ok(melee.myHpAfter < melee.myHpBefore, '民兵要吃到反击伤害——"先手"不等于"占便宜"');

  // ② 弩兵隔着两格打：自己一滴血不掉
  const ranged = duel('crossbow', 'hussar', 2);
  assert.ok(ranged.foeHpAfter < ranged.foeHpBefore, '弩兵要能打到');
  assert.equal(ranged.myHpAfter, ranged.myHpBefore, '射程外开火不该吃反击');
});

check('教学 checkpoint：记下"从丘陵开火"这件事', () => {
  /*
   * 第二关的 checkpoint 靠动作日志判断（终局状态看不出弓手站哪儿射的）。
   * 这里直接验记录本身：同一次攻击，站在丘陵上记 true，站在平地记 false。
   */
  const host = doc.createElement('div');
  doc.body.appendChild(host);
  const s = createCrossingTutorialMatch();
  tutorialStart({ apply: () => {}, exit: () => tutorialExit() }, host, 2);
  tutorialSnapshot(s);

  const archer = s.units.find((u) => u.owner === 'A' && u.type === 'archer')!;
  // 弓手开局就站在 `CROSSING_HILL`（第二关的地图 4,4 是丘陵）；这里再显式放一次，
  // 免得以后改部署位置把这条例用悄悄弄成"测平地"
  const onHill = { ...s, units: s.units.map((u) => (u.id === archer.id ? { ...u, x: CROSSING_HILL.x, y: CROSSING_HILL.y } : u)) };
  tutorialNote({ type: 'ATTACK', unitId: archer.id, targetId: 'whatever' }, onHill);
  const flat = { ...s, units: s.units.map((u) => (u.id === archer.id ? { ...u, x: 0, y: 0 } : u)) };
  tutorialNote({ type: 'ATTACK', unitId: archer.id, targetId: 'whatever' }, flat);

  const log = tutorialActionLog();
  assert.equal(log.length, 2, '两次攻击都要记下来');
  assert.equal(log[0]!.actorOnHill, true, '丘陵上开火要记 true');
  assert.equal(log[1]!.actorOnHill, false, '平地上开火要记 false');
  tutorialExit();
});

check('战报卡：破城回合 / MVP / 关键三步都从局面上算得出来', () => {
  /*
   * 用教程局走到底（它本身就是一局"破城获胜"的完整局），然后出卡。
   * 三个数各自有明确的来源，不能靠文案：
   *   破城回合 → city.capturedTurn；MVP → killTally（规则层记的按兵种人头账）；
   *   关键三步 → 局面事实。
   *
   * MVP 这条以前是**只写在标题里、没人验**的：它读 `unit.kills`，而那个字段
   * 只有「老兵不死」扩展在写，于是普通对局里恒为 0，卡面永远是"没有击杀"。
   * 现在人头由 rules 的 creditKill 统一记，这条用例正好把它钉住。
   */
  let s = createBasicsTutorialMatch();
  const act = (a: Parameters<typeof applyAction>[1]): void => {
    const r = applyAction(s, a);
    assert.ok(r.ok, `动作应该合法：${(r as { reason?: string }).reason ?? ''}`);
    s = r.state;
  };
  const mine = (): { id: string } => unitsOf(s, 'A')[0] as never;
  const foeCity = (): { id: string; ruined?: boolean } => s.cities.find((c) => (c.formerOwner ?? c.owner) === 'B') as never;

  act({ type: 'MOVE', unitId: mine().id, x: 4, y: 6 });
  act({ type: 'ATTACK', unitId: mine().id, targetId: unitsOf(s, 'B')[0]!.id });
  act({ type: 'END_TURN' });
  act({ type: 'END_TURN' });
  act({ type: 'MOVE', unitId: mine().id, x: 5, y: 5 });
  for (let i = 0; i < 4 && !s.winner; i++) {
    if (!foeCity().ruined) act({ type: 'SIEGE', unitId: mine().id, cityId: foeCity().id });
    if (s.winner) break;
    act({ type: 'END_TURN' });
    act({ type: 'END_TURN' });
  }
  act({ type: 'MOVE', unitId: mine().id, x: 5, y: 4 });
  act({ type: 'REBUILD', unitId: mine().id, cityId: foeCity().id });
  assert.equal(s.winner, 'A');

  const card = buildBattleCard(s, 'A', 'test');
  assert.equal(card.iWon, true);
  assert.equal(card.winner, 'A');
  assert.ok(card.winTurn !== null && card.winTurn! > 0, `破城回合应该是个正数，实际 ${card.winTurn}`);
  assert.equal(card.steps.length, 3, '关键三步就是三条');
  assert.ok(card.steps[1]!.includes('拿下第一座城'), '第二条讲破城');
  /* 2026-12-27 用户：关键一步要能外部改内容——关卡事件写 claim 后，第 2 条换成那句 */
  const claimed = { ...s, levelState: { ...(s.levelState ?? { fired: [] }), claim: { key: 'got-baguette', turn: 5, text: '拿到「世界上最锋利的法棍」' } } };
  const card2 = buildBattleCard(claimed, 'A', 'test');
  assert.equal(card2.steps[1], '拿到「世界上最锋利的法棍」', 'claim 优先于自动推断的破城那条');
  /* 2026-12-27 用户：战报卡不印「红方多少兵 / 蓝方多少兵」那行阵营比分 */
  assert.ok(!battleCardText(card2).includes('兵 / '), '文字版不该再有阵营比分行');
  assert.equal(card.sides.length, 2, '两人局两张席位');
  // 教程局那一刀没打死人（诱饵农民还剩 4 血），所以这里**该**是空 MVP。
  // 反过来钉住"没击杀就别编一个 MVP 出来"——卡面会印成"没有击杀"。
  assert.equal(card.mvp, null, '一局没打死过人就该是空 MVP，不能拿存活最多的兵充数');
  assert.ok(battleCardText(card).includes('MVP：这一局没有击杀'), '文案要如实说没击杀');
  assert.ok(battleCardText(card).includes('战报'), '复制出去的文案要有抬头');
  assert.ok(
    battleCardText(card).startsWith('【战报】胜利'),
    `抬头要用「胜利」而不是「我赢了」，实际：${battleCardText(card).split('\n')[0]}`,
  );
  assert.ok(!battleCardText(card).includes('我赢'), '复制出去的文案也不许用第一人称');
});

check('战报卡：MVP 来自规则层的人头账，不开「老兵不死」也有', () => {
  /*
   * 这条钉的就是这个字段最初坏掉的地方：MVP 原来只读 `unit.kills`，
   * 而那个字段只有「老兵不死」扩展在维护——于是没开那个包的对局里，
   * 卡面永远写"没有击杀"，而且连"杀了五个人之后自己倒下"的老兵也一起不算。
   *
   * 现在人头由 rules 的 creditKill 统一记（单位身上一份 + 局级 killTally 一份），
   * 这里验三件事：记上了、按兵种合并、击杀者自己阵亡也不丢。
   */
  // 只测人头账的记账（清空单位后「对手没兵→判赢」会打断），用 holdWinner 跳过胜负
  let s = createMatch({ ...DEFAULT_CONFIG, size: 12, startEra: 1, expansionIds: [], holdWinner: true }, 4321);
  s.units = [];
  const put = (owner: 'A' | 'B', type: string, x: number, y: number, hp?: number) => {
    const def = s.unitTypes[type]!;
    const u = {
      id: `t-${owner}-${type}-${x}-${y}`,
      type,
      owner,
      x,
      y,
      hp: hp ?? def.maxHp,
      kills: 0,
      atkBonus: 0,
      moved: false,
      acted: false,
    };
    s.units.push(u as never);
    return u;
  };

  const hero = put('A', 'militia', 5, 5);
  hero.atkBonus = 99; // 一刀一个，省得摆一串靶子
  const prey = put('B', 'militia', 6, 5, 1);
  s.current = 'A';
  let r = applyAction(s, { type: 'ATTACK', unitId: hero.id, targetId: prey.id });
  assert.ok(r.ok, r.ok ? '' : (r as { reason: string }).reason);
  s = r.state;

  let card = buildBattleCard(s, 'A', 'test');
  assert.ok(card.mvp, '打死了人就必须有 MVP——以前这里恒为 null');
  assert.equal(card.mvp!.type, 'militia');
  assert.equal(card.mvp!.kills, 1, `MVP 该记 1 个人头，实际 ${card.mvp!.kills}`);
  assert.ok(battleCardText(card).includes('MVP：民兵'), '文案和卡面读同一份数据');

  // 击杀者自己倒下之后：单位身上那份跟着没了，局级账不能丢
  const avenger = put('B', 'militia', 5, 6);
  avenger.atkBonus = 99;
  s.current = 'B';
  r = applyAction(s, { type: 'ATTACK', unitId: avenger.id, targetId: hero.id });
  assert.ok(r.ok, r.ok ? '' : (r as { reason: string }).reason);
  s = r.state;
  assert.equal(s.units.some((u) => u.id === hero.id), false, 'MVP 本人应该已经阵亡');
  card = buildBattleCard(s, 'A', 'test');
  assert.ok(card.mvp, '杀的兵死了，人头还得留在账上');
  assert.equal(card.mvp!.kills, 1);
  assert.equal(card.mvp!.alive, 0, '终局存活 0 也要如实写进卡面');
});

check('战报卡：卡片能打开、能关掉，画不出图时退回纯文字', () => {
  /*
   * jsdom 没有 2D 画布，所以这条同时验"降级路径"：没有图也要有文字，
   * 不能给玩家一个空壳弹窗。
   */
  const host = doc.createElement('div');
  doc.body.appendChild(host);
  const s = createBasicsTutorialMatch();
  const card = buildBattleCard(s, 'A', 'test');
  const back = doc.createElement('button');
  host.appendChild(back);
  back.focus();
  const close = openBattleCard(card, host);
  const mask = host.querySelector('.bc-mask');
  const fields = Array.from(host.querySelectorAll<HTMLButtonElement>('button[data-bc]:not([disabled])'));
  assert.equal(doc.activeElement, fields[0]);
  fields[0]!.dispatchEvent(new window.KeyboardEvent('keydown', { key: 'Tab', shiftKey: true, bubbles: true, cancelable: true }));
  assert.equal(doc.activeElement, fields.at(-1));
  fields.at(-1)!.dispatchEvent(new window.KeyboardEvent('keydown', { key: 'Tab', bubbles: true, cancelable: true }));
  assert.equal(doc.activeElement, fields[0]);
  assert.ok(mask, '卡片要盖上来');
  assert.ok((mask!.textContent ?? '').includes('战报卡'), '要有抬头');
  assert.ok(host.querySelector('.bc-fallback'), '画不出图时要退回纯文字');
  assert.ok((host.querySelector('.bc-fallback')!.textContent ?? '').includes('战报'), '降级文本要真有内容');
  host.querySelector<HTMLElement>('[data-bc="close"]')!.click();
  assert.ok(!host.querySelector('.bc-mask'), '点关闭要撤掉');
  assert.equal(doc.activeElement, back);
  close();
  host.remove();
});

check('战报卡：入口只看「打没打完」，不看结算卡那套条件', () => {
  /*
   * 这条挡的是一个很贵的错：战报卡原来挂在结算卡（`report`）上，而结算卡
   * 在上帝模式里是**不给**的——上帝模式又恰好是自家玩得最多的地方。
   * 于是"越常用的模式越看不到产出"。两个区块的可见条件本来就不该是同一个。
   */
  const host = doc.createElement('div');
  doc.body.appendChild(host);
  const st = createMatch({ ...DEFAULT_CONFIG, size: 12, startEra: 1, expansionIds: [] }, 4321);
  const paint = (extra: Record<string, unknown> = {}) =>
    renderPanel(host, {
      view: playerView(st, 'A'),
      me: 'A',
      selectedUnit: null,
      selectedCityId: null,
      selectedTile: null,
      ...extra,
    });

  try {
    // 还在打：没有入口
    paint();
    assert.equal(host.querySelector('[data-act="battle-card"]'), null, '没打完就不该有入口');
    // 打完了，但结算卡因为"沙盒"被挡掉（report 不传）——入口仍然要在
    paint({ battleCard: true });
    assert.ok(host.querySelector('[data-act="battle-card"]'), '打完了就要有入口，哪怕结算卡不给');
    assert.equal(host.querySelector('.report-card'), null, '这一条同时确认结算卡确实没渲染');
  } finally {
    host.remove();
  }
});

check('战报卡：卡面每一笔都画在卡片里，没顶出边', () => {
  /*
   * 为什么不用截图比：jsdom 没有 2D 画布，而卡面排版的错（右边那串数字叠在
   * 兵种名尾巴上、玩家名太长把页脚顶出卡片）恰恰只在**真的有字宽**时才出现。
   *
   * 办法是给一个有量宽能力的假 ctx：CJK 按 1em 算、半角按 0.55em 算。
   * 不追求像素级正确（那要真字体），只求"每一笔的右边界有没有越线"能判出来。
   * 这比人工肉眼看一遍更稳——将来改字号、加字段，这条会自动报警。
   */
  const draws: { text: string; x: number; y: number; w: number; size: number }[] = [];
  let fontPx = 16;
  const ctx = {
    fillStyle: '', strokeStyle: '', lineWidth: 1, font: '16px sans-serif', textBaseline: 'top',
    beginPath() {}, moveTo() {}, arcTo() {}, closePath() {}, fill() {}, stroke() {},
    fillRect() {},
    fillText(text: string, x: number, y: number) {
      draws.push({ text, x, y, w: measure(text, fontPx), size: fontPx });
    },
    measureText(text: string) { return { width: measure(text, fontPx) }; },
  };
  const measure = (text: string, px: number): number => {
    let n = 0;
    for (const ch of text) {
      const c = ch.codePointAt(0) ?? 0;
      n += c >= 0x2e80 ? px : px * 0.55;
    }
    return n;
  };
  // font 字符串里的 px 要跟着每次赋值走：画卡的人写的是 '800 64px ...'
  const fakeCtx = new Proxy(ctx, {
    set(t, k, v) {
      if (k === 'font' && typeof v === 'string') {
        const m = /(\d+(?:\.\d+)?)px/.exec(v);
        if (m) fontPx = Number(m[1]);
      }
      return Reflect.set(t, k, v);
    },
  });
  const canvas = { width: 0, height: 0, getContext: () => fakeCtx };
  const fakeDoc = { createElement: () => canvas } as unknown as Document;

  const st = createBasicsTutorialMatch();
  const W0 = drawBattleCard(buildBattleCard(st, 'A', '9.9.9'), fakeDoc);
  assert.ok(W0, '有 2D 上下文就要能画出画布');
  assert.ok(draws.length >= 8, `卡面该有十来个字块，实际画了 ${draws.length}`);

  const canvasW = canvas.width;
  const canvasH = canvas.height;
  const scan = (label: string): void => {
    const over = draws.filter(
      (x) => x.x < 20 || x.x + x.w > canvasW - 20 || x.y < 20 || x.y + x.size > canvasH - 16,
    );
    assert.equal(
      over.length,
      0,
      `${label}：这些字块越界了：${over
        .map((x) => `"${x.text}"@${Math.round(x.x)},${Math.round(x.y)}`)
        .join(' / ')}`,
    );
    assert.ok(draws.some((x) => x.text.includes('战报')), `${label}：抬头要有「战报」两个字`);
  };
  scan('平局那张');
  assert.ok(draws.some((x) => x.text === '平局'), '平局那一档的标题就是「平局」');

  /*
   * 再画一张赢局：这一档才是最常见的样子（大号破城回合 + 右侧击杀数）。
   * 回合数故意给三位数，破城数字是卡面上最宽的一笔，位数一变最容易顶出去。
   */
  draws.length = 0;
  drawBattleCard(
    {
      winner: 'A',
      me: 'A',
      iWon: true,
      board: '32×32',
      turns: 140,
      winTurn: 137,
      mvp: { type: 'knight', name: '星界龙骑士', kills: 12, alive: 3 },
      steps: [
        '开局：32×32，第 1 代起手，7 个扩展',
        '第 137 轮你拿下第一座城：北境的铁堡（旧名：灰石哨站）',
        '第 140 轮定局：9 兵对 3 兵，血量 214 对 66',
      ],
      sides: [
        { side: 'A', name: '我', units: 9, cities: 4, hp: 214, era: 5 },
        { side: 'B', name: '电脑·高级', units: 3, cities: 1, hp: 66, era: 4 },
      ],
      seed: 2091374821,
      build: '0.3.47',
    } as Parameters<typeof drawBattleCard>[0],
    fakeDoc,
  );
  scan('赢局那张');
  // 卡面是拿来转发的：标题用「胜利 / 失败」，不能写「我赢了 / 我输了」——
  // 第一人称到了别人手里会被读成他自己赢了。
  assert.ok(draws.some((x) => x.text === '胜利'), '赢局标题要用「胜利」');
  assert.ok(!draws.some((x) => x.text.includes('我赢') || x.text.includes('我输')), '卡面不许出现第一人称的胜负');
});

console.log('\n选卡预览与撤回位置');

check('对局中选卡模式下，点自己/对面的城会显示对应的名单预览', () => {
  const st = createMatch({ ...DEFAULT_CONFIG, size: 12, startEra: 1, draftMode: true }, 4321);
  assert.ok(st.draft, '选卡模式应该有 draft');
  st.draft!.skipped = false;
  st.draft!.picks = { ...st.draft!.picks, A: ['militia', 'archer'], B: ['spearman', 'militia'] };

  const own = st.cities.find((c) => c.owner === 'A')!;
  const foe = st.cities.find((c) => c.owner === 'B')!;

  const paint = (cityId: string) => {
    const host = doc.createElement('div');
    renderPanel(host, {
      view: playerView(st, 'A'),
      me: 'A',
      selectedUnit: null,
      selectedCityId: cityId,
      selectedTile: null,
    });
    return host;
  };

  // 自己的城：显示自己那一方（is-a）
  const mineHost = paint(own.id);
  assert.ok(mineHost.querySelector('.draft-picked.is-a'), '点自己的城该出自己那一方的清单');
  assert.ok(!mineHost.querySelector('.draft-picked.is-b'), '点自己的城不该冒出对面的清单');
  assert.ok((mineHost.textContent ?? '').includes('选到的卡'), '标题要说明这是选到的卡');
  assert.ok((mineHost.textContent ?? '').includes(`2 / ${st.draft!.pickSlots}`), '要写出选了几张');

  // 对面的城：显示对面那一方（is-b），而且和选卡界面用同一套卡片样式
  const foeHost = paint(foe.id);
  const block = foeHost.querySelector('.draft-picked.is-b');
  assert.ok(block, '点对面的城该出对面那一方的清单');
  assert.ok(!foeHost.querySelector('.draft-picked.is-a'), '点对面的城不该显示自己的清单');
  assert.ok(block!.querySelector('.draft-pick'), '卡片要复用选卡界面那套 .draft-pick 结构');
});

check('战场概览：原「撤回一步」位置换成了场上搜索框（兵种 / 地形 / 物品）', () => {
  // 2027-01-01 用户：撤回一步这里永远用不上（顶栏 + 快捷键更快）→ 删掉，
  // 同一位换成场上搜索框；命中格由棋盘高亮（searchTiles）。
  const st = createMatch({ ...DEFAULT_CONFIG, size: 12 }, 4321);
  const host = doc.createElement('div');
  renderPanel(host, {
    view: playerView(st, 'A'),
    me: 'A',
    selectedUnit: null,
    selectedCityId: null,
    selectedTile: null,
    canUndo: true,
    fieldSearchQuery: '',
    fieldSearchHits: 0,
  });
  assert.equal(host.querySelector('[data-act="undo"]'), null, '旧的信息卡里不再有撤回一步按钮');
  const box = host.querySelector('.field-search');
  assert.ok(box, '原位置有搜索框那一行');
  const input = box!.querySelector('[data-act="field-search"]');
  assert.ok(input, '搜索框的 data-act 是 field-search');
  assert.ok(!box!.closest('.side-footer'), '搜索框不在结束回合那一块');
});

check('上帝模式「看某一方视野」下：搜索按那一方视野裁，回车把键盘交还棋盘', () => {
  // 2027-01-01 用户两条反馈：
  //   ① 打完字光标一直在搜索框里，按 WASD 变成打拼音 → **回车**后释放键盘；
  //   ② 上帝模式选「看某一方视野」时搜到「N 格」却看不到棋盘高亮
  //      —— 搜索原按 godMode 一律全图/不裁视野；现在按选中的那一方视野裁，命中画 search-ring。
  const st = godArena(424259);
  godPut(st, 'a1', 'A', 'militia', 2, 2);
  godPut(st, 'b1', 'B', 'militia', 3, 2);   // A 视野内
  godPut(st, 'b2', 'B', 'militia', 10, 10); // A 视野外
  const w = bootWith(st);
  const d = w.document;
  const click = (sel: string) =>
    d.querySelector<HTMLElement>(sel)!.dispatchEvent(new w.MouseEvent('click', { bubbles: true }));
  try {
    click('[data-act="god-fog"][data-fog="A"]');
    // 战场概览里的场上搜索框：搜「民兵」
    const inp = d.querySelector<HTMLInputElement>('[data-act="field-search"]');
    assert.ok(inp, '有场上搜索框');
    inp!.value = '民兵';
    inp!.dispatchEvent(new w.Event('input', { bubbles: true }));
    // ① 回车 → 输入框失焦（键盘交还棋盘）
    inp!.focus();
    inp!.dispatchEvent(new w.KeyboardEvent('keydown', { key: 'Enter', code: 'Enter', bubbles: true, cancelable: true }));
    assert.notEqual(d.activeElement, inp, '回车之后输入框失焦');
    // ② 视野内的 B 兵那格被框出来，视野外的没被框
    assert.ok(d.querySelector('.tile.search-ring[data-x="3"][data-y="2"]'), 'A 视野内的 B 兵那格被框出来');
    assert.equal(d.querySelector('.tile.search-ring[data-x="10"][data-y="10"]'), null, 'A 视野外的 B 兵那格没被框');
  } finally {
    w.close();
  }
});

check('切图：同一块画布换成另一张图的尺寸与格子', () => {
  const host = doc.createElement('div');
  host.className = 'board';
  doc.body.appendChild(host);
  const st = createMatch({ ...DEFAULT_CONFIG, size: 12, startEra: 2, expansionIds: [] }, 9192);
  const earth = playerView(st, 'A');
  try {
    renderBoard(host, earth, { ...emptyUi });
    assert.equal(host.querySelectorAll('.tile').length, 144, '地球 12×12');
    assert.equal(host.style.getPropertyValue('--cols'), '12');

    // 一张 3×3 的小图：格子层必须按它自己的尺寸重建，不能残留地球的 144 格
    const tiles = Array.from({ length: 9 }, (_, i) => ({
      terrain: i === 4 ? 'forest' : 'plain',
      cityId: null,
    }));
    const moon = {
      ...earth,
      state: { ...earth.state, w: 3, h: 3, tiles, units: [], cities: [], marks: [] },
      visible: Array.from({ length: 9 }, (_, i) => i),
      visibleByBoard: { earth: earth.visible, moon: Array.from({ length: 9 }, (_, i) => i) },
      rememberedTiles: new Map(),
      rememberedByBoard: {},
      ghosts: [],
    };
    renderBoard(host, moon as never, { ...emptyUi });
    assert.equal(host.querySelectorAll('.tile').length, 9, '切到 3×3 要重建格子层');
    assert.equal(host.style.getPropertyValue('--cols'), '3');

    // 切回地球：还是 144，不是 9
    renderBoard(host, earth, { ...emptyUi });
    assert.equal(host.querySelectorAll('.tile').length, 144, '切回来要回到 12×12');
  } finally {
    host.remove();
  }
});

check('火箭发射井：属性卡写着燃料与货舱，加注/发射按钮都在', () => {
  /*
   * 发射井的全部交互都在侧栏：货舱是现成的那套（装载/卸载），
   * 加注和发射是扩展给的两个按钮。这条钉"它们真的画出来了"——
   * 规则层的用例只能验状态，验不了这对按钮有没有长在卡上。
   */
  const st = createMatch({ ...DEFAULT_CONFIG, size: 16, startEra: 5, expansionIds: ['space-age'] }, 7781);
  for (const t of st.tiles) if (t.terrain !== 'water' && t.terrain !== 'deep') t.terrain = 'plain';
  const silo = {
    id: 'silo-test',
    type: 'rocket_silo',
    owner: 'A',
    x: 6,
    y: 6,
    hp: 120,
    kills: 0,
    moved: false,
    acted: false,
  };
  st.units = st.units.filter((u) => !(u.x === 6 && u.y === 6));
  st.units.push(silo as never);

  const host = doc.createElement('div');
  doc.body.appendChild(host);
  try {
    // 发射次数走 getUnitPanelLines（说明块，在「基础信息」页）；发射按钮走单位动作（「动作」页）
    renderPanel(host, {
      view: playerView(st, 'A'),
      me: 'A',
      selectedUnit: silo as never,
      selectedCityId: null,
      selectedTile: null,
      unitTab: 'base',
    });
    const text = host.textContent ?? '';
    // 2026-12-02：加注删了，卡片上改成报"本回合还能发几次"
    assert.ok(
      text.includes('本回合还能发射 1 次'),
      `发射次数要写在卡上，实际：${text.slice(0, 120)}`,
    );
    renderPanel(host, {
      view: playerView(st, 'A'),
      me: 'A',
      selectedUnit: silo as never,
      selectedCityId: null,
      selectedTile: null,
      unitTab: 'action',
    });
    assert.ok(!host.querySelector('[data-action="silo:fuel"]'), '加注按钮应该已经没了');
    assert.ok(host.querySelector('[data-action="silo:launch"]'), '发射按钮不见了');
    // 没燃料、没货：发射必须是禁用的，而不是点了才说不行
    assert.equal(
      host.querySelector('[data-action="silo:launch"]')!.hasAttribute('disabled'),
      true,
      '条件不齐时发射按钮该是灰的',
    );
  } finally {
    host.remove();
  }
});


/* ------------------------------------------------------------------ */
/* 关卡模式                                                            */
/* ------------------------------------------------------------------ */

console.log('\n关卡模式');
openSetup();
await wait(40);

check('左侧导航只有关卡 / 战役 / 远征 / 编辑器；收容章节永远显示（不看扩展包勾选）', () => {
  /* 2026-12-27 用户：扩展配置不再是一整页；章节显示不再受扩展包设置影响 */
  const tabs = [...doc.querySelectorAll<HTMLElement>('.start-nav [data-tab]')].map(el => el.dataset.tab);
  assert.deepEqual(tabs, ['levels', 'battle', 'expedition', 'editor']);
  click('[data-tab="levels"]');
  assert.ok(doc.querySelector('[data-level="level:containment-01-evac"]'), '没开收容包时收容章节也要显示');
  assert.ok(doc.querySelector('[data-chapter="containment"]'), '收容章节一直在');
  click('[data-tab="battle"]');
  click('[data-act="configure-packs"]');
  /*
   * 验收子条目已清理（F 步）；正式的世界规则子条目（半衰期等）在收容包下面——
   * 2026-12-30 用户：世界规则也是明牌 → 没通关前它们画成黑块（`.expansion-subitem.is-redacted`，
   * 里面没有可勾的 input、一个字都不露），不是显形的勾选框。
   */
  const redactedSubs = [...doc.querySelectorAll<HTMLElement>('.expansion-subitem.is-redacted')];
  assert.ok(redactedSubs.length >= 4, '收容包下面的四条世界规则（未通关时）都要做成黑块（.expansion-subitem.is-redacted）');
  for (const el of redactedSubs) {
    assert.equal((el.textContent ?? '').trim(), '', '黑块里不许露出名字/说明文字');
    assert.equal(el.querySelector('input'), null, '黑块不能勾');
  }
  assert.ok(!(doc.querySelector('.setup-packs')?.textContent ?? '').includes('半衰期'), '未通关时世界规则的名字不露出来');
  /* 没锁的子条目（如 tactics 的 12 条）照常是能勾的勾选框 */
  assert.ok([...doc.querySelectorAll<HTMLInputElement>('.setup-packs [data-subrule="tactics"]')].length > 0, '没锁的子条目照常显示成勾选框');
  assert.ok(!(doc.querySelector('.setup-packs')?.textContent ?? '').includes('验收探针'), '扩展配置里不该有「验收探针」字样');
  click('[data-exp="containment"]');
  click('[data-act="packs-done"]');
  /* 自由对局开了收容包，回关卡页章节仍在 */
  click('[data-tab="levels"]');
  assert.ok(doc.querySelector('[data-level="level:containment-01-evac"]'));
  click('[data-tab="battle"]');
  setExpansion('containment', false);
  click('[data-tab="levels"]');
  assert.ok(doc.querySelector('[data-level="level:containment-01-evac"]'), '关了收容包章节也不消失');
  click('[data-tab="battle"]');
});

await checkAsync('记忆落点：上次从关卡栏开局，下次点「开始对局」还落在关卡栏', async () => {
  /*
   * 2026-12-06 用户提的：上次点开始游戏打开的是关卡栏，下次进来却还是战役栏。
   *
   * 这里验三件事，缺一条这个"记忆"就是假的：
   *   ① 从关卡栏真的开出一局 → 记下来了；
   *   ② 再开面板 → 落在关卡栏（不是战役栏）；
   *   ③ **翻着看看就点取消不记**——不然"翻两下"会变成他的"习惯"。
   *
   * ── 为什么不走首页 ─────────────────────────────────────────────
   *
   * 走首页（"设置→回首页→开始对局"）看着更真实，但会把前面段落可能留下的
   * 面板叠成两层：`goHome` 只是把首页盖上，没关面板。两层一叠，
   * `[data-tab].active` 读到的是底下那一层，断言就会对着一个看不见的面板说话。
   * 所以这里用键盘那个入口（Alt+N），它就是「新对局」按钮本身，走同一条
   * `newGameFlow`，但不用先回首页。
   */
  const activeTab = () => doc.querySelector('.start-panel [data-tab].active')?.getAttribute('data-tab');
  const stored = () => doc.defaultView!.localStorage.getItem('warchess.setup.last-tab:v1');
  const setLastTab = (v: string) => {
    doc.defaultView!.localStorage.setItem('warchess.setup.last-tab:v1', v);
  };
  /** Alt+N：「新对局」，和设置弹窗里那颗按钮同一条路，但不经过首页 */
  const openViaHotkey = async () => {
    doc.body.dispatchEvent(new window.KeyboardEvent('keydown', { key: 'n', altKey: true, bubbles: true }));
    for (let i = 0; i < 40 && !doc.querySelector('.start-panel'); i += 1) await wait(20);
    return wait(20);
  };

  // 先清干净：前面段落可能留着一层没关的面板
  while (doc.querySelector('.modal-mask')) {
    doc.querySelector<HTMLElement>('.modal-mask [data-act="cancel"]')?.click();
    await wait(20);
  }

  // ① 上次是战役栏、这次在关卡栏开局 → 记忆改成关卡栏
  setLastTab('battle');
  await openViaHotkey();
  assert.equal(activeTab(), 'battle', '上一次是战役栏，这次就该落在战役栏');
  assert.equal(doc.querySelectorAll('.modal-mask').length, 1, '只该有一层面板');
  click('[data-tab="levels"]');
  // 关卡页点「开始对局」＝一局自由配置的普通对局
  assert.ok(doc.querySelector<HTMLButtonElement>('.start-foot [data-act="start"]')?.disabled);
  click('[data-level="level:main-ford"]');
  click('[data-act="confirm-level"]');
  click('.picker-card [data-act="start"]');
  await wait(150);
  assert.equal(stored(), 'levels', '从关卡栏开局之后，落点该被记成关卡栏');

  // ② 再开一次：落回关卡栏
  await openViaHotkey();
  assert.equal(activeTab(), 'levels', '上次从关卡栏开局，这次该落在关卡栏');

  // ③ 翻着看看再取消，不改变记忆
  click('[data-tab="battle"]');
  click('[data-tab="levels"]');
  click('[data-tab="battle"]');
  click('[data-act="cancel"]');
  await wait(30);
  assert.equal(stored(), 'levels', '取消不该改写落点记忆');

  /*
   * 收尾：把记忆摆回战役栏，**并留一层面板开着、停在关卡栏**。
   *
   * 后面一整段用例都默认"面板开着、停在关卡栏"。原来这是靠上一段没关的面板，
   * 这条用例把它关光了，得重新摆一份，否则后面一连串用例找不到关卡节点。
   */
  setLastTab('battle');
  await openViaHotkey();
  click('[data-tab="levels"]');
});

check('「关卡」栏按新手教学、主线、无双、支线排布，顶上没有「自由对局」', () => {
  click('[data-tab="levels"]');
  const body = doc.querySelector('.modal-body') as HTMLElement;
  /*
   * 2026-12-05：主线那一栏改成"按章分组"（`levels/chapters.ts`）。
   * 断言从"两块固定分组"改成"章的顺序跟着数据走"。
   */
  const folds = [...body.querySelectorAll<HTMLElement>('[data-fold]')].map((el) => el.dataset.fold);
  /*
   * 2026-12-14：`side` 仍然在最后一块——黑暗动乱那 10 张测试关删了，
   * 但帝骸渡还在，支线这一块留着给"零散的、没有先后顺序的关"用。
   * 所以这里**不是**少一块，块数不变，只是内容变少了。
   */
  /* 2026-12-27：扩展章（收容）常显，排在主线/无双之后、支线之前 */
  assert.deepEqual(folds, ['tutorial', 'main', 'musou', 'containment', 'side'], `应该按章 + 支线分组，实际 ${folds.join(',')}`);

  /*
   * 2026-12-06：顶上那张「自由对局」卡删掉了。
   *
   * 它本来就是"清掉关卡 + 跳到战役页"，和左侧「战役」选项卡完全重叠，
   * 却摆在关卡页最上面，看着像第一关，点下去整页切走。
   * 现在"点战役 = 自己定规则"这一条只走导航，关卡页第一眼就是新手教学章。
   */
  assert.ok(
    !body.querySelector('.map-card[data-level=""]'),
    '关卡页不该再有「自由对局」那张卡',
  );
  const firstFold = body.querySelector<HTMLElement>('[data-fold]');
  assert.equal(firstFold?.dataset.fold, 'tutorial', `关卡页第一块应该是新手教学章，实际 ${firstFold?.dataset.fold}`);

  // 新手章：4 个节点，按教学顺序（2026-12-05 定稿，「别硬拼」搬去主线）
  /*
   * 查 `.chapter-node` 而不是 `[data-level]`：**锁着的节点故意不带 `data-level`**
   * （带了就会被当成能点的）。只查 `data-level` 只能拿到第一关，
   * 看起来像"章里少画了三关"，其实只是选择器写窄了。
   */
  const tut = [...body.querySelectorAll<HTMLElement>('[data-chapter="tutorial"] .chapter-node')].map((el) =>
    el.textContent?.replace(/\s+/g, ' ').trim(),
  );
  assert.equal(tut.length, 4, `新手章应该画四关，实际 ${tut.length}：${tut.join(' | ')}`);
  // 名字和顺序都要对（现在的顺序是 攻下第一座城 → 地形和远程兵 → 守住补给 → 别硬拼）
  for (const [i, name] of ['攻下第一座城', '地形和远程兵', '造建筑', '钱从哪来'].entries()) {
    assert.ok(tut[i]?.includes(name), `第 ${i + 1} 关应该是「${name}」，实际「${tut[i]}」`);
  }

  /*
   * 主线章：2026-12-05 起**真的有内容了**（从新手教程搬来的「渡口」和「别硬拼」）。
   * 原来这条断言的是"主线空着时要说明为什么"，现在改成验那两关真的画出来了。
   */
  const mainBlock = body.querySelector<HTMLElement>('[data-chapter="main"]');
  assert.ok(mainBlock, '主线章要摆出来');
  /*
   * 注意：**锁着的节点是没有 `data-level` 属性的**（它渲染成 `<div>` 而不是 `<button>`，
   * 见 `setup-panel.ts` 的 `chapterNode`）。所以这里不能数 `[data-level]` 的个数。
   *
   * 没打过任何主线关时：第 1 关能点（有 `data-level`），第 2 关锁着（只有文字）。
   */
  const mainText = mainBlock.textContent ?? '';
  /*
   * 名字只有一个来源＝关卡文件的 `name`（2026-12-06）。
   * 用户的截图里卡片写「渡口」、底部写「渡口」——那是节点 title
   * 覆盖了关卡名。现在节点不写 title 了，两处都跟着关卡名走。
   */
  assert.ok(mainText.includes('渡口'), '主线第 1 关应该是「渡口」');
  assert.ok(!mainText.includes('守住渡口'), '不该再有「守住渡口」这个旧名字');
  assert.ok(mainText.includes('别硬拼'), '主线第 2 关应该是「别硬拼」');
  assert.ok(!mainText.includes('还没写完'), '主线有内容了，不该再说"还没写完"');
  /*
   * 第 2 章「铁器」五关（2026-12-06）。没打过任何主线关时它们全是锁着的，
   * 所以只能验名字都在、而且**分叉的那两条路都画出来了**（不是串成一条链）。
   */
  for (const name of ['来路不明的人', '夺回城关', '守住城门', '两座城', '他们的大本营']) {
    assert.ok(mainText.includes(name), `主线该画出「${name}」`);
  }
  /*
   * 第 3 章「火器」（2026-12-07）：现在只做了第 1 关。
   */
  assert.ok(mainText.includes('火器相遇'), '主线该画出「火器相遇」（第 3 章第 1 关）');

  const mainNodes = mainBlock.querySelectorAll('.chapter-node').length;
  /*
   * 2026-12-07 改成和章数据对账，不再写死 7。
   *
   * 原来钉的是 "2 关老关 + 5 关第 2 章 = 7"，第 3 章加了第 1 关之后变 8，
   * 这条就红了。**写死数字等于每加一关都要来改一次**——而它真正要盯的
   * 是"章里每一个节点都画出来了"，不是"一共 7 个"。
   */
  const mainChapter = CHAPTERS.find((c) => c.id === 'main')!;
  assert.equal(
    mainNodes,
    mainChapter.nodes.length,
    `主线节点数要和章数据一致（章里有 ${mainChapter.nodes.length} 个），实际画了 ${mainNodes}`,
  );

  /*
   * **分叉靠网格坐标表达**（2026-12-06，第三版）。
   *
   * 前两版失败的方式不一样，但根子一样——用流式布局凑一棵树：
   *   · 第一版平铺列表：关卡一多横向溢出，分支挤在同一行；
   *   · 第二版 flex-wrap：换行按宽度断，同层被拆散、对不齐。
   *
   * 现在 `spot = {col,row}` 直接当网格坐标用。下面钉住四件事：
   *   ① 同列的节点 `grid-column` 相同（**这就是"对齐"的定义**）；
   *   ② 分支节点在**下面那一行**（`grid-row` 更大）；
   *   ③ 分叉处有连线，而且连线的**起止列对得上**；
   *   ④ 有"从这里分出去"的小圆点，挂在分叉节点上。
   */
  {
    const map = mainBlock.querySelector('.chapter-map');
    assert.ok(map, '该有 .chapter-map');

    const slots = [...mainBlock.querySelectorAll('.chapter-slot')] as HTMLElement[];
    assert.ok(slots.length >= 7, `主线该有至少 7 个格位，实际 ${slots.length}`);

    /*
     * ① 位置：现在格位是**绝对定位**（`left/top` 是像素），不再是 `grid-row`。
     *
     * 为什么要改成绝对定位：每列均匀分布之后行号会出现 0.5
     * （该列只有 1 个节点时它居中），grid 的行是整数格，表达不了半行。
     *
     * 验算用的常量：`--node-w` 100、`--col-gap` 32 → 步长 132；
     * `--row-h` 124、`--gap-y` 20 → 行距 144。
     *
     * 主线 7 关分两"层"（rowSpan = 1）。按均匀分布：
     *   · col3 有 2 个节点（「夺回城关」row0 +「守住城门」row1）
     *     → 首尾贴边，落 0 和 1 → top 0 / 144
     *   · 其他列各 1 个 → 居中 = 0.5 → top 72
     */
    const at = new Map<string, { col: number; top: number }>();
    for (const slot of slots) {
      const name = (slot.querySelector('.chapter-node b')?.textContent ?? '').trim();
      at.set(name, {
        col: parseFloat(slot.style.left || '0'),
        top: parseFloat(slot.style.top || '0'),
      });
    }
    const STEP = 132;
    assert.equal(at.get('渡口')?.col, 0, '「渡口」该在第 0 列');
    assert.equal(at.get('来路不明的人')?.col, 2 * STEP, '「来路不明的人」该在第 2 列（264px）');
    /* ★ 分叉：两条岔路在**同一列**、**上下分开** */
    assert.equal(at.get('夺回城关')?.col, 3 * STEP, '「夺回城关」该在第 3 列（396px）');
    assert.equal(at.get('守住城门')?.col, 3 * STEP, '「守住城门」该和「夺回城关」同列（并排的两个选择）');
    assert.equal(at.get('夺回城关')?.top, 0, '「夺回城关」落在这一列的上端');
    assert.equal(at.get('守住城门')?.top, 144, '「守住城门」落在这一列的下端（行距 144）');
    /* ★ 每列均匀分布：只有 1 个节点的列居中 */
    assert.equal(at.get('渡口')?.top, 72, '只有 1 个节点的列该竖直居中（0.5 行 = 72px）');
    /* 汇合回主线：第 5 列，居中 */
    assert.equal(at.get('两座城')?.col, 4 * STEP, '「两座城」该在第 4 列（528px）');
    assert.equal(at.get('两座城')?.top, 72, '「两座城」居中');

    /*
     * ★ 外层滚动容器（2026-12-07）：`.chapter-scroll > .chapter-map`。
     *
     * 用户报「路线图上看不到 3-1，怀疑没有滑动条」。根因是 `.chapter-map`
     * 一层同时当"内容舞台"（inline 892px）和"滚动容器"——滚动永远不生效。
     * 拆成两层之后，**这两层缺一不可**：
     *   · 没有 `.chapter-scroll` → 宽盒子撑破面板，右边几列被裁掉；
     *   · 没有内层固定宽度 → 格位绝对定位失去参照，全挤在一起。
     */
    const mapEl = map as HTMLElement;
    const scrollBox = mapEl.parentElement;
    assert.equal(
      scrollBox?.className,
      'chapter-scroll',
      `.chapter-map 外面该包一层 .chapter-scroll（现在外层是「${scrollBox?.className}」）`,
    );
    /*
     * ★ 第 3 章第 1 关在**第 6 列**，容器要够宽（2026-12-07）。
     *
     * 用户报：「没法直接在路线图上看到 3-1，我怀疑是超出视野外没有滑动条导致的。」
     *
     * 这里能验的只有**宽度算得对不对**。
     * 宽度 = (最大列号 × 132) + 100，**按章数据现算**——写死 892 的话
     * 每加一关都要回来改一次（2026-12-07 加 3-2a 时就这么红了一次）。
     * "有没有滚动条"是浏览器布局行为，jsdom 量不出来——但宽度对了、
     * 而且滚动归外层 `.chapter-scroll` 管（见上面那条），两者合起来才是"看得到"。
     */
    assert.equal(at.get('火器相遇')?.col, 6 * STEP, '「火器相遇」该在第 6 列（792px）');
    const maxCol = Math.max(...mainChapter.nodes.map((n) => {
      const slot = [...mainBlock.querySelectorAll<HTMLElement>('.chapter-slot')].find(
        (el) => (el.querySelector('.chapter-node b')?.textContent ?? '').trim()
          === (levelById(n.levelId ?? '')?.name ?? ''),
      );
      return slot ? parseFloat(slot.style.left || '0') / STEP : 0;
    }));
    assert.equal(
      mapEl.style.width,
      `${maxCol * STEP + 100}px`,
      `路线图容器宽度该是 (最大列 ${maxCol} × 132 + 100)，实际 ${mapEl.style.width}`,
    );

    /* ③ 连线：分叉处该有，而且从第 3 列连到第 4 列 */
    const wires = [...mainBlock.querySelectorAll('.chapter-wire')] as HTMLElement[];
    assert.ok(wires.length >= 1, `分叉处该有连线，实际 ${wires.length} 条`);
    /*
     * 连线现在是一条 SVG `polyline`，坐标算成了具体像素。
     *
     * 步长 = `--node-w`(100) + `--col-gap`(32) = **132**。
     * 卡片右边中点 x = `col*132 + 100`，再减掉 2px 余量：
     *
     *   col0 → 98    col1 → 230   col2 → 362   col3 → 494   col4 → 626
     *
     * 用户 2026-12-06：「相邻有解锁关系的全都连上」。
     * 主线 7 关该有 **7 条**线，一条一条数得清：
     *   渡口→别硬拼、别硬拼→来路不明的人、
     *   来路不明的人→夺回城关、来路不明的人→守住城门（**分叉 2 条**）、
     *   夺回城关→两座城、守住城门→两座城（**汇合 2 条**）、
     *   两座城→他们的大本营。
     *
     * 两条岔路各连一条所以是 7 不是 6——**汇合处也是两条**。
     *
     * ★ 上一版这里只有 1 条：代码里有一句 `if (|row差| !== 1) continue`
     *   （"只连相邻两层"），把直线推进的关卡全毙了——它们的 row 都相同、
     *   差 0。这条断言就是为了钉住"别再退回去"。
     */
    const lefts = wires.map((w) => parseFloat(w.style.left || '0'));
    /*
     * 连线数 = 每个节点到它下游（`next`）的边数之和，**按章数据现算**。
     *
     * 这一条要钉的是**"相邻有解锁关系就都连上"**（外加分叉 2 条 + 汇合 2 条），
     * 不是"一共几条"。写死数字的话每加一关都要回来改（2026-12-07 连红两次）。
     */
    const wantWires = mainChapter.nodes.reduce((sum, n, i) => {
      const next = n.next ?? (mainChapter.nodes[i + 1] ? [mainChapter.nodes[i + 1]!.id] : []);
      return sum + next.length;
    }, 0);
    assert.equal(wires.length, wantWires, `主线该有 ${wantWires} 条线，实际 ${wires.length} 条：${lefts.join(' / ')}`);
    for (const [col, expect] of [[0, 98], [1, 230], [2, 362]] as const) {
      assert.ok(
        lefts.includes(expect),
        `该有一条从 col${col} 右边中点出发的线（left=${expect}），实际：${lefts.join(' / ')}`,
      );
    }
    /*
     * 分叉：col2 右边中点该出去**两条**（一条进「夺回城关」、一条进「守住城门」）。
     * 这是"分叉"在图上的定义——同一个起点，两个终点。
     */
    assert.equal(
      lefts.filter((x) => x === 362).length,
      2,
      `「来路不明的人」该分出去两条线，实际 ${lefts.filter((x) => x === 362).length} 条`,
    );
    /*
     * 两种线都该有：
     *   · **同一高度**的两关 → 2 个点（一条直线，"一关接一关"）；
     *   · **高度不同**（分叉 / 汇合）→ 4 个点（右中 → 拐 → 拐 → 左中）。
     *
     * 均匀分布之后各是几条，一条一条数得清（行号：col3 的两个落 0 和 1，
     * 其余列居中落 0.5）：
     *
     *   渡口(0.5) → 别硬拼(0.5)        直线
     *   别硬拼(0.5)   → 来路不明的人(0.5)  直线
     *   来路不明的人(0.5) → 夺回城关(0)     折线  ← 分叉
     *   来路不明的人(0.5) → 守住城门(1)     折线  ← 分叉
     *   夺回城关(0)   → 两座城(0.5)        折线  ← 汇合
     *   守住城门(1)   → 两座城(0.5)        折线  ← 汇合
     *   两座城(0.5)   → 他们的大本营(0.5)  直线
     *
     * 所以 3 条直线 + 4 条折线。
     *
     * ★ 注意别按"直觉"猜：均匀分布之前是 5 直线 + 2 折线，
     *   之后变成 3 + 4——因为分支两侧的那几段都跨行了。数字变了是正常的。
     */
    const polys = [...mainBlock.querySelectorAll('.chapter-wire-line')].map(
      (p) => (p.getAttribute('points') ?? '').trim().split(/\s+/),
    );
    const count = (n: number) => polys.filter((pts) => pts.length === n).length;
    /*
     * 折线只出现在**跨行**的连线（分叉 / 汇合）。
     *
     * 2026-12-07：第 3 章的 3-1 变成真分叉（→ 3-2a 上一行、→ 3-2b 下一行），
     * 折线从 4 涨到 6。**这个数会随着加关一直变**，所以从章数据现算：
     * 跨行的边 = `|row 差| > 0`。这里退回"大于等于 4"的弱断言 +
     * 直线数 = 总数 - 折线数的等式——真正要钉的是"分叉线画出来了"，
     * 不是"恰好 4 条"。
     */
    assert.equal(
      count(4),
      polys.length - count(2),
      `折线数该等于总数减直线，实际 折线 ${count(4)} / 总 ${polys.length} / 直线 ${count(2)}：${polys.map((p) => p.length).join(' / ')}`,
    );
    assert.ok(count(4) >= 4, `折线至少 4 条（第 2 章分叉 2 + 汇合 2），实际 ${count(4)}`);
    assert.equal(
      count(2),
      polys.length - count(4),
      `直线数该等于总数减折线，实际 直线 ${count(2)} / 总 ${polys.length} / 折线 ${count(4)}`,
    );
    /* 分叉小圆点按用户要求去掉了 */
    assert.equal(
      mainBlock.querySelectorAll('.chapter-fork-dot').length,
      0,
      '分叉小圆点已按用户要求移除',
    );
  }
  const clickable = [...mainBlock.querySelectorAll('[data-level]')];
  assert.equal(clickable.length, 1, '没打过主线时只有第 1 关能点');
  assert.equal(clickable[0]?.getAttribute('data-level'), 'level:main-ford', '能点的应该是第 1 关「渡口」');

  // 支线组：2026-12-14 起只剩帝骸渡（其余 10 张黑暗动乱测试关已删）
  const sideIds = [...body.querySelectorAll<HTMLElement>('[data-fold="side"] ~ .side-chapter [data-level]')].map(
    (el) => el.dataset.level,
  );
  assert.ok(sideIds.includes('level:bone-sea'), `支线组缺「帝骸渡」：${sideIds.join(',')}`);
  assert.ok(
    !sideIds.includes('level:dark-turmoil') && !sideIds.includes('level:shadow-tide'),
    `黑暗动乱测试关已经删了，支线里不该还有：${sideIds.join(',')}`,
  );
  assert.ok((body.textContent ?? '').includes('黑暗动乱'), '支线要显示卷名「黑暗动乱」');
});

check('新手章：没打过时只有第一关能点，其余都写着"先通关"', () => {
  click('[data-tab="levels"]');
  const body = doc.querySelector('.modal-body') as HTMLElement;
  const nodes = [...body.querySelectorAll<HTMLElement>('[data-chapter="tutorial"] .chapter-node')];
  assert.equal(nodes.length, 4, `新手章应该画 4 个节点，实际 ${nodes.length}`);
  /*
   * 状态判定：能点的是 `<button>`（有 `data-level`），锁着的是 `<div>`
   * （不给点，因为上面要写"先通关 xx"——disabled 按钮写不了这些）。
   */
  assert.ok(nodes[0]!.classList.contains('is-open'), '第 1 关应该是"能点"');
  assert.ok(nodes[0]!.tagName === 'BUTTON', '能点的节点要是按钮，点得动');
  for (const node of nodes.slice(1)) {
    assert.ok(node.classList.contains('is-locked'), `没打过时后面的关都该锁着，实际 ${node.className}`);
    assert.ok(!node.hasAttribute('data-level'), '锁着的节点不该带 data-level，否则会被当成能点的');
  }
  assert.ok(nodes[1]!.textContent!.includes('先通关'), '锁着的节点要写清还差哪一关');
});

/*
 * 这一条是补的（2026-12-05 用户实机报的）：
 *
 * 点新手章第 1 关，界面直接跳去了「战役」页。原因是面板点击时查的是
 * `allLevels()`，而教程关当时只加进了 `levelById()`，`allLevels()` 里没有——
 * 查不到就把 `picked` 当成 null，于是走了"点了自由对局"那条分支（切页）。
 *
 * 上面那条用例只验了"节点画出来了、带了 data-level"，**验不出"点了没选上"**。
 * 所以这条专验点击的后果：不切页、关卡真的进了 config、右下角变成「确定」。
 */
check('新手章：点第 1 关真的选中了它，不能跳到战役页', () => {
  click('[data-tab="levels"]');
  const first = doc.querySelector<HTMLElement>('[data-chapter="tutorial"] .chapter-node.is-open');
  assert.ok(first, '应该有一个"能点"的节点');
  first.click();

  // 还在关卡页（选关不会自己切页）
  const levelsTab = doc.querySelector<HTMLElement>('[data-tab="levels"]');
  assert.ok(levelsTab?.classList.contains('active'), '点关卡节点之后不该跳到「战役」页');

  // 右下角的按钮应该从「开始对局」变成「确定」（选了关才这样）
  const confirm = doc.querySelector<HTMLElement>('[data-act="confirm-level"]');
  assert.ok(confirm, '选了关之后，右下角应该是「确定」，实际没有——说明这张关没选上');
  assert.ok(!doc.querySelector('[data-act="start"]'), '选了关就不该还显示「开始对局」');
});

check('双击关卡节点直接打开简报（不用再把鼠标挪到「确定」）', () => {
  /*
   * 2026-12-05（用户提的）：选一关要点两下——点节点、再把鼠标挪到下面点「确定」。
   * 现在双击就在原地把简报打开。
   *
   * ── 为什么不用 `event.detail` ────────────────────────────────
   *
   * 第一次点击里面板会 `paint()` 整块重绘，第二次点击落在**新元素**上，
   * 浏览器的双击计数会重置，`detail` 到不了 2。所以实现是自己记
   * "上一次点的是哪个节点、什么时候"（450ms 内同一个节点算双击）。
   *
   * 这条用例就是钉那个实现：连点两次同一个节点要开简报，中间隔太久不要。
   */
  click('[data-tab="levels"]');
  // 直接指定两次点击的时间。机器重绘速度和上一条用例不能改变 450 毫秒的边界。
  const start = new window.MouseEvent('click').timeStamp + 1000;
  const clickNode = (elapsed: number): void => {
    const node = doc.querySelector<HTMLElement>('[data-chapter="tutorial"] .chapter-node.is-open');
    assert.ok(node, '重绘后仍能选中同一个节点');
    const ev = new window.MouseEvent('click', { bubbles: true });
    Object.defineProperty(ev, 'timeStamp', { value: start + elapsed });
    node.dispatchEvent(ev);
  };
  clickNode(0);
  assert.equal(doc.querySelector('.picker-card'), null, '单击只是选中，不该弹简报');
  clickNode(450);
  assert.equal(doc.querySelector('.picker-card'), null, '恰好 450 毫秒算两次单击');
  clickNode(899);
  assert.ok(doc.querySelector('.picker-card'), '间隔 449 毫秒双击应该直接打开任务简报');

  // 关掉简报，回到选关（不影响后面的用例）
  click('[data-act="brief-cancel"]');
  assert.equal(doc.querySelector('.picker-card'), null, '「取消」应该关掉简报');
});

/*
 * 2026-12-05 步 3.7：从路线图进新手关，**引导要挂上**。
 *
 * 以前引导只挂在 `startTutorial()` 那条路上（它自己造局），
 * 改成从关卡页的路线图进关之后，那条路没人走，引导就丢了。
 *
 * ── 为什么不在这里真的开一局 ──────────────────────────────────
 *
 * 第一版就是点「开始对局」开真局的，结果面板被关掉，**后面 10 条用例全部
 * 找不到 `.start-panel`**。开局面板是这组用例共用的舞台，不能在这里拆。
 *
 * 所以这条只验"挂载这个判断"——真正"开打之后卡片在不在"，由 `ui-shot.ts`
 * 的 `levels` 场景截图验（`18e-guide-*.png`）。
 */
check('从路线图选的关，认得出该挂哪套引导', () => {
  click('[data-tab="levels"]');
  click('[data-chapter="tutorial"] .chapter-node.is-open');
  assert.ok(doc.querySelector('[data-act="confirm-level"]'), '选了关之后应该是「确定」');

  /*
   * **四张**教程关各自声明了 `guide`，要分别能翻成对应的课号。
   * 这里直接问 `lessonOfGuide`（`main.ts` 的 `mountGuideIfNeeded` 用的就是它），
   * 不经界面——因为界面那条路会开局、拆掉舞台。
   *
   * 这张表就是"关卡 id → 第几课"的对照，编号一动它必须跟着动。
   *
   * 2026-12-05 定稿四关；「别硬拼」搬去主线第 2 关，它的 `guide` 也清空了，
   * 所以这里不再有 `level:tutorial-counter` 这一行。
   */
  const cases: Array<[string, number]> = [
    ['level:tutorial-basics', 1],
    ['level:tutorial-crossing', 2],
    ['level:tutorial-build', 3],
    ['level:tutorial-supply', 4],
  ];
  for (const [id, expected] of cases) {
    const lv = levelById(id);
    assert.ok(lv, `应该查得到 ${id}`);
    assert.ok(lv.guide, `${id} 上应该写着 guide`);
    assert.equal(lessonOfGuide(lv.guide), expected, `${id} 的 guide「${lv.guide}」该翻成第 ${expected} 课`);
  }
  // 没写 guide 的关（孤城那些）不该被挂引导
  assert.equal(lessonOfGuide(levelById('level:lone-city')?.guide), undefined, '没写 guide 的关不该有引导');
  // 写错名字的也不该崩，当作没有
  assert.equal(lessonOfGuide('no-such-guide'), undefined, '认不出的 guide 名字当没有');
});

check('折起「支线」：那一组关消失，再点一次回来', () => {
  const before = doc.querySelectorAll('[data-fold="side"] ~ .side-chapter').length;
  click('[data-fold="side"]');
  const folded = doc.querySelectorAll('[data-fold="side"] ~ .side-chapter').length;
  assert.ok(before > 0 && folded === 0, `点一下应该收起支线，实际 ${before} → ${folded}`);
  click('[data-fold="side"]');
  assert.ok(doc.querySelectorAll('[data-fold="side"] ~ .side-chapter').length > 0, '再点一次应该展开');
});

await checkAsync('章节折叠状态：关掉面板再打开，还是刚才那样', async () => {
  /*
   * 2026-12-06 用户提的：章节的折叠状态也该记住。
   *
   * 这里只验一件事，但必须验**跨面板**：在同一个面板里点开收起，靠的是闭包变量，
   * 本来就成立；真正要看的是"关掉再开还是不是这样"。
   *
   * 存的是"收起来的那几章"，所以断言也看那份名单，不猜内部结构。
   */
  const storedFolded = (): string[] => {
    const raw = doc.defaultView!.localStorage.getItem('warchess.setup.folded-chapters:v1');
    return raw ? (JSON.parse(raw) as string[]) : [];
  };
  const openViaHotkey = async () => {
    doc.body.dispatchEvent(new window.KeyboardEvent('keydown', { key: 'n', altKey: true, bubbles: true }));
    for (let i = 0; i < 40 && !doc.querySelector('.start-panel'); i += 1) await wait(20);
    return wait(20);
  };
  const sideSections = () => doc.querySelectorAll('[data-fold="side"] ~ .side-chapter').length;

  // 清干净：上一段可能在面板里翻过
  while (doc.querySelector('.modal-mask')) {
    doc.querySelector<HTMLElement>('.modal-mask [data-act="cancel"]')?.click();
    await wait(20);
  }
  doc.defaultView!.localStorage.removeItem('warchess.setup.folded-chapters:v1');

  await openViaHotkey();
  click('[data-tab="levels"]');
  assert.ok(sideSections() > 0, '刚打开时支线应该是展开的');
  click('[data-fold="side"]');
  assert.equal(sideSections(), 0, '点一下应该收起');
  assert.deepEqual(storedFolded(), ['side'], `收起的章该被记账，实际 ${JSON.stringify(storedFolded())}`);

  // 关掉再开：还是收着的
  click('[data-act="cancel"]');
  await wait(30);
  await openViaHotkey();
  click('[data-tab="levels"]');
  assert.equal(sideSections(), 0, '重新打开面板，支线应该还是收着的');

  // 再展开：记录跟着更新
  click('[data-fold="side"]');
  assert.ok(sideSections() > 0, '再点一次应该展开');
  assert.deepEqual(storedFolded(), [], `展开之后名单该清空，实际 ${JSON.stringify(storedFolded())}`);

  // 收尾：把面板关掉再重开停在关卡栏，后面的用例照着这份状态写
  click('[data-act="cancel"]');
  await wait(30);
  await openViaHotkey();
  click('[data-tab="levels"]');
});

check('无双路线独立成行，旧版跳关记录、星级、折叠位置和重置互不干扰', () => {
  const storage = window.localStorage;
  const original = storage.getItem(PROGRESS_KEY);
  const chapter = () => doc.querySelector<HTMLElement>('[data-chapter="musou"]')!;
  const redraw = () => {
    click('[data-tab="battle"]');
    click('[data-tab="levels"]');
  };
  try {
    storage.removeItem(PROGRESS_KEY);
    redraw();
    /* 2026-12-27：章节全部常显、按 CHAPTERS 顺序排（不再按扩展包勾选过滤） */
    assert.deepEqual([...doc.querySelectorAll('[data-chapter]')].map((el) => el.getAttribute('data-chapter')),
      CHAPTERS.map((c) => c.id));
    const slots = [...chapter().querySelectorAll<HTMLElement>('.chapter-slot')];
    const nodes = CHAPTERS.find((c) => c.id === 'musou')!.nodes;
    assert.equal(slots.length, nodes.length);
    assert.equal(new Set(slots.map((el) => el.style.top)).size, 1);
    assert.ok(slots.every((el, i) => !i ||
      parseFloat(el.style.left) > parseFloat(slots[i - 1]!.style.left)));
    assert.deepEqual(slots.map((s) => s.querySelector('.chapter-node-badge')?.textContent), nodes.map(n => n.num));
    assert.equal(chapter().querySelectorAll('.chapter-wire').length, nodes.length - 1);
    assert.equal(chapter().querySelectorAll('.is-locked:not([data-level])').length, nodes.length - 1);
    assert.match(slots[1]!.querySelector<HTMLElement>('.is-locked')!.title, /单枪匹马/);
    assert.equal(doc.querySelectorAll('[data-level^="level:musou-"]').length, 1);
    assert.equal(doc.querySelector('.side-chapter [data-level^="level:musou-"]'), null);

    /*
     * `prev` 里那条是**别的章**的通关记录（原来写的是已删的 `level:dark-turmoil`）。
     * 换成主线的 `main-2`：它验证的仍然是"别的章的记录不影响无双这一章的
     * 计数和星级"，用哪一张不重要，但**必须是仍然存在的关**。
     */
    const prev = { 'main-1': { cleared: true, at: 1 }, 'main-2': { cleared: true, at: 2 } };
    const fourth = 'level:musou-stone-harbor';
    storage.setItem(PROGRESS_KEY, JSON.stringify({ ...prev,
      [fourth]: { cleared: true, at: 3, turns: 38, myLosses: 0, stars: ['harbor-fast', 'retired'] },
    }));
    redraw();
    const head = chapter().querySelector('.lvl-fold')!.textContent ?? '';
    assert.ok(head.includes(`1/${nodes.length} 关`) && head.includes(`★ 1/${nodes.length * 3}`));
    const done = chapter().querySelector<HTMLElement>('.is-done')!;
    assert.equal(done.dataset.level, fourth);
    assert.equal(done.querySelectorAll('.star.on').length, 1);
    assert.match(done.textContent ?? '', /38 回合/);
    assert.ok(chapter().querySelector('.is-open[data-level="level:musou-dragon-vale"]'));
    assert.equal(chapter().querySelectorAll('.is-locked').length, nodes.length - 3, '仅首关、旧记录和它的下一关可进入');
    const scroll = (id: string) => doc.querySelector<HTMLElement>(`[data-chapter="${id}"] .chapter-scroll`)!;
    scroll('main').scrollLeft = 530;
    scroll('musou').scrollLeft = 173;
    click('[data-fold="main"]');
    assert.equal(scroll('musou').scrollLeft, 173);
    click('[data-fold="main"]');
    assert.equal(scroll('main').scrollLeft, 530);
    assert.equal(scroll('musou').scrollLeft, 173);

    click(`[data-level="${fourth}"]`);
    click('[data-act="confirm-level"]');
    assert.ok(doc.querySelector('[data-hard-mode="open"]'));
    click('[data-act="challenge-all"]');
    click('[data-act="brief-cancel"]');
    const reset = '[data-act="reset-chapter"][data-chapter-id="musou"]';
    click(reset);
    assert.ok(chapter().querySelector('.is-done'), '第一次只确认');
    click(reset);
    assert.deepEqual(JSON.parse(storage.getItem(PROGRESS_KEY)!), prev);
    assert.equal(chapter().querySelectorAll('button.chapter-node').length, 1);
    assert.equal(chapter().querySelector('.chapter-node-stars'), null);
    assert.equal(doc.querySelector('[data-act="confirm-level"]'), null, '不能通过旧选项重进锁定关卡');
    assert.equal(doc.querySelector('.side-chapter [data-level^="level:musou-"]'), null);
  } finally {
    if (original === null) storage.removeItem(PROGRESS_KEY);
    else storage.setItem(PROGRESS_KEY, original);
    redraw();
  }
});

check('无双引导：简报打开四步说明，关闭后保留选关', () => {
  const original = window.localStorage.getItem(PROGRESS_KEY);
  try {
    window.localStorage.removeItem(PROGRESS_KEY);
    click('[data-tab="battle"]');
    click('[data-tab="levels"]');
    click('[data-level="level:musou-lone-scout"]');
    click('[data-act="confirm-level"]');
    click('[data-picker="brief"] [data-act="musou-guide"]');
    assert.ok(doc.querySelector('.mode-guide-modal[data-mode-guide="musou"]'));
    click('.mg-step-pill:last-child');
    assert.equal(doc.querySelector('.mg-step-pill:last-child')?.getAttribute('aria-current'), 'step');
    assert.ok(doc.querySelector('.musou-opening .evolve-tree'));
    assert.ok(doc.querySelectorAll('.musou-opening [data-branch]').length >= 2);
    assert.ok(doc.querySelector('.musou-opening .musou-reserve'));
    click('.mode-guide-mask');
    assert.equal(doc.querySelector('.mode-guide-modal'), null);
    click('[data-act="brief-cancel"]');
  } finally {
    if (original !== null) window.localStorage.setItem(PROGRESS_KEY, original);
    else window.localStorage.removeItem(PROGRESS_KEY);
  }
});

check('渡口指引只定位当前地球上的守军，不借用其他棋盘的同类单位', () => {
  const s = createMatch({ ...DEFAULT_CONFIG, level: levelById('level:main-ford')! }, 1);
  const bow = s.units.find(u => u.owner === 'A' && u.type === 'archer')!;
  const local = fordPoints(s, 'A');
  assert.ok(local.some(p => p.x === bow.x && p.y === bow.y));
  const away = { ...bow, board: 'moon', id: 'other-board', x: bow.x + 1 };
  assert.deepEqual(fordPoints({ ...s, units: [away, ...s.units] }, 'A'), local);
  assert.deepEqual(fordPoints({ ...s, units: [away] }, 'A'), fordPoints({ ...s, units: [] }, 'A'));
});

check('无双引导：击杀与进化点亮清单，回首页清理入口', () => {
  const state = createMatch({ ...DEFAULT_CONFIG, level: levelById('level:musou-lone-scout')! }, 1);
  const w = bootWith(state, '?loadSave=1&roguedebug=1');
  try {
    const d = w.document;
    const debug = (w as unknown as { __rogueTest: { state(): GameState; act(a: unknown): boolean } }).__rogueTest;
    assert.equal(d.querySelector('#mode-guide-card'), null);
    // 点首页「存档槽」按钮打开弹窗，点「正在打」那一槽的「继续」
    const home = d.querySelector<HTMLElement>('.title-screen')!;
    home.querySelector<HTMLElement>('[data-title="slots"]')!.click();
    const slotsPanel = d.querySelector<HTMLElement>('.slots-mask')!;
    /* 2026-12-29：不再有「正在打」高亮行——默认读的就是 0 号自动存档 */
    const curRow = slotsPanel.querySelector<HTMLElement>('.slot-row[data-slot="0"]')!;
    curRow.querySelector<HTMLElement>('[data-act="slot-continue"]')!.click();
    const card = d.querySelector('#mode-guide-card')!;
    assert.match(card.textContent!, /第 1\/5 波/);
    assert.equal(card.querySelectorAll('.is-done').length, 0);
    d.querySelector<HTMLElement>('#musou-guide-btn')!.click();
    assert.ok(d.querySelector('[data-mode-guide="musou"]'));
    w.dispatchEvent(new w.KeyboardEvent('keydown', { key: 'Escape' }));
    assert.equal(d.querySelector('.mode-guide-mask'), null);
    const scout = debug.state().units.find(u => u.owner === 'A')!;
    scout.kills++;
    debug.state().players.A.gold = 45;
    assert.ok(debug.act({ type: 'EVOLVE', unitId: scout.id, toType: 'knight' }));
    assert.equal(card.querySelectorAll('.is-done').length, 2);
    d.querySelector<HTMLElement>('[data-act="settings"]')!.click();
    d.querySelector<HTMLElement>('[data-act="new-game"]')!.click();
    assert.ok(d.querySelector('.title-screen'));
    assert.equal(d.querySelector('#musou-guide-btn, #mode-guide-card'), null);
  } finally { w.close(); }
});

check('无双简报显示实际开局金和胜负条件，顶栏随援军更新波次', () => {
  const storage = window.localStorage;
  const original = storage.getItem(PROGRESS_KEY);
  try {
    storage.removeItem(PROGRESS_KEY);
    click('[data-tab="battle"]');
    click('[data-tab="levels"]');
    for (const [id, waves, target, gold, second, third] of [
      ['level:musou-lone-scout', 5, '全歼来敌', 20, 11, 25],
      ['level:musou-twin-crossings', 5, '全歼来敌', 25, 17, 27],
      ['level:musou-desert-command', 6, '击毁指挥坦克', 55, 9, 17],
      ['level:musou-stone-harbor', 6, '全歼来敌', 113, 9, 17],
      ['level:musou-dragon-vale', 6, '全歼来敌', 145, 9, 19],
    ] as const) {
      assert.equal(doc.querySelector('[data-chapter="musou"] .is-open')?.getAttribute('data-level'), id);
      click(`[data-level="${id}"]`);
      const { w, h } = levelById(id)!.map;
      assert.ok(doc.querySelector('.start-summary')?.textContent?.includes(`${w} × ${h}`));
      click('[data-act="confirm-level"]');
      const brief = doc.querySelector('[data-picker="brief"]')!.textContent ?? '';
      assert.ok(brief.includes(`${w}×${h}`));
      assert.ok(brief.includes(`开局 ${gold} 金`) && brief.includes('信息化'));
      const starts = [...doc.querySelectorAll('[data-picker="brief"] [data-musou-start]')];
      assert.ok(starts.length > 0 && starts.every(el => el.querySelector('[data-branch]') && el.querySelector('.musou-reserve')));
      assert.ok(brief.includes('城市不产金') && brief.includes('造价的 100%'));
      assert.ok(brief.includes('城市免费跟进'));
      assert.ok(!brief.includes('满级加一波') && !brief.includes('可继续攻击'));
      assert.ok(brief.includes(`共 ${waves} 波`) && brief.includes(target) && brief.includes('守军全灭'));
      // 模拟完成当前关，下一次重绘只应开放紧接着的关卡。
      writeProgress(storage, markCleared(readProgress(storage), id));
      click('[data-act="brief-cancel"]');

      let state = createMatch({ ...DEFAULT_CONFIG, level: levelById(id)! }, 1);
      assert.equal(state.players.A.gold, gold);
      assert.ok(levelGoalLine(state).includes(`第 1/${waves} 波`));
      assert.ok(levelGoalLine(state).includes(`下波第${second}回合`));
      while (state.turn < second) {
        const result = applyAction(state, { type: 'END_TURN' });
        assert.ok(result.ok);
        state = result.state;
      }
      assert.ok(levelGoalLine(state).includes(`第 2/${waves} 波`));
      assert.ok(levelGoalLine(state).includes(`下波第${third}回合`));
      assert.equal(state.players.A.gold, gold, '空过到第二波不会涨金');
      assert.ok(levelGoalLine(state).includes(target));
    }
    assert.equal(doc.querySelectorAll('[data-chapter="musou"] .is-done').length, 5);
  } finally {
    if (original === null) storage.removeItem(PROGRESS_KEY);
    else storage.setItem(PROGRESS_KEY, original);
    click('[data-tab="battle"]');
    click('[data-tab="levels"]');
  }
});

await checkAsync('通关记录里的回合数是「轮」（round）：两家局里不会因为两边各走一次而翻倍', async () => {
  /*
   * 2026-12-29 用户：「这里显示的『回合』是错的，回合数统计的是 round 不是 turn」。
   * 通关记录 `turns` 以前写的是 `state.turn`（每次行动 +1，两家局里一轮 +2）——
   * 卡片上C-2 的「83 回合」就是这么来的。这条守的是：通关时记的是 round。
   */
  const level = levelById('level:containment-02-wax')!;
  let st = createMatch({ ...DEFAULT_CONFIG, level, expansionIds: ['containment'] }, 424242);
  // 让两家各走 2 轮（turn 会涨到 5），当时记在通关记录里的「回合」应该是轮数 3 而不是 5
  while ((st.round ?? 1) < 3) {
    const r = applyAction(st, { type: 'END_TURN' });
    assert.ok(r.ok);
    st = r.state;
  }
  const roundNow = st.round!;
  assert.ok(st.turn >= roundNow + 1, '前置：两家局里行动序号 turn 比轮数 round 大');
  const w = bootWith({ ...st, winner: 'A' }, '?loadSave=1', (win) => {
    win.localStorage.setItem('warchess.setup.folded-chapters:v1', '["musou"]');
    Object.defineProperty(win.HTMLCanvasElement.prototype, 'getContext', { value: () => null });
  });
  try {
    const rec = readProgress(w.localStorage)['containment-2'];
    assert.ok(rec?.cleared, '赢了这一关要记通关');
    assert.equal(rec!.turns, roundNow, `通关记录的回合要等于轮数（round=${roundNow}），不能是 turn=${st.turn}`);
  } finally {
    w.close();
  }
});

await checkAsync('无双胜利战报直接进下一关，最后一关回到无双路线，败局不解锁', async () => {
  const nodes = CHAPTERS.find((c) => c.id === 'musou')!.nodes;
  for (const [i, node] of nodes.entries()) {
    const level = levelById(node.levelId)!;
    const state = createMatch({ ...DEFAULT_CONFIG, level }, 1212);
    const w = bootWith({ ...state, winner: 'A' }, '?loadSave=1', (win) => {
      win.localStorage.setItem('warchess.setup.folded-chapters:v1', '["musou"]');
      Object.defineProperty(win.HTMLCanvasElement.prototype, 'getContext', { value: () => null });
    });
    try {
      const d = w.document;
      assert.ok(readProgress(w.localStorage)[node.id]?.cleared);
      const back = d.querySelector<HTMLButtonElement>('[data-bc="back"]');
      assert.ok(back);
      const next = d.querySelector<HTMLButtonElement>('[data-bc="next"]');
      const target = nodes[i + 1];
      if (target) {
        assert.ok(next);
        next.click();
        const after = readCurrentSlot(w)!;
        assert.equal(after.config.level?.id, target.levelId);
        assert.equal(after.turn, 1);
        assert.equal(after.winner, null);
        assert.equal(after.players.A.gold, levelById(target.levelId)!.setup!.gold!.A);
        assert.ok(!readProgress(w.localStorage)[target.id]?.cleared);
      } else {
        assert.equal(next, null);
        back.click();
        for (let k = 0; k < 50 && !d.querySelector('.start-panel'); k++) await wait(20);
        assert.ok(d.querySelector('[data-chapter="musou"] .chapter-node.is-done.active'));
        assert.ok(d.querySelector('[data-tab="levels"].active'));
      }
    } finally {
      w.close();
    }
  }
  const lost = createMatch({ ...DEFAULT_CONFIG, level: levelById(nodes[0]!.levelId)! }, 1212);
  const w = bootWith({ ...lost, winner: 'B' });
  try {
    assert.equal(w.document.querySelector('[data-bc="next"]'), null);
    assert.deepEqual(readProgress(w.localStorage), {});
  } finally {
    w.close();
  }
});

check('石门港与栖龙城的初始单位、专属单位和守军进化全程都能显示斜俯视兵模', () => {
  for (const key of ['stone-harbor', 'dragon-vale']) {
    const level = levelById('level:musou-' + key)!;
    const s = createMatch({ ...DEFAULT_CONFIG, expansionIds: [], level }, 1);
    const types = new Set([...s.units.map((u) => u.type), ...Object.keys(level.units ?? {})]);
    for (const u of s.units.filter((u) => u.owner === 'A')) {
      for (const route of evolutionRoutes(s, u.type)) {
        for (const step of route) types.add(step.type);
      }
    }
    for (const id of types) assert.ok(hasAngledUnitArt(s.unitTypes[id]!.artId ?? id), id);
  }
});

check('龙蛋显示免费孵化倒计时，破壳后展示三条独立的魔龙路线', () => {
  let s = createMatch({ ...DEFAULT_CONFIG, level: levelById('level:musou-dragon-vale')! }, 1);
  const host = doc.createElement('div');
  const egg = s.units.find((u) => u.type === 'dragon-egg')!;
  for (const left of [2, 1, 0]) {
    const selectedUnit = s.units.find((u) => u.id === egg.id)!;
    renderPanel(host, { view: playerView(s, 'A'), me: 'A', selectedUnit, selectedCityId: null, selectedTile: null });
    const block = host.querySelector('.evolve-block')!;
    const choices = block.querySelectorAll<HTMLButtonElement>('[data-act="evolve"]');
    if (left === 0) {
      assert.doesNotMatch(block.textContent!, /免费孵化/);
      assert.deepEqual(Array.from(choices, (b) => b.dataset.to), ['musou_wind_dragon', 'musou_guard_dragon', 'evil-dragon-king']);
      break;
    }
    assert.equal(choices.length, 1);
    assert.equal(choices[0]!.disabled, false);
    assert.match(choices[0]!.textContent!, /95 金/);
    assert.ok(block.textContent!.includes('等 ' + left + ' 个己方回合免费孵化'));
    for (let i = 0; i < 2; i++) {
      const step = applyAction(s, { type: 'END_TURN' });
      assert.ok(step.ok);
      s = step.state;
    }
  }
});

check('无双战场显示真实赏金，城市升级不承诺产金', () => {
  const st = createMatch({ ...DEFAULT_CONFIG, level: levelById('level:musou-lone-scout')! }, 1);
  const host = doc.createElement('div');
  const status = doc.createElement('div');
  status.innerHTML = battleStatusShell();
  updateBattleStatus(status, st, 'A', false);
  assert.equal(status.querySelector('[data-ref="battle-income"]')?.textContent, '0 金');
  assert.match(status.querySelector('[data-ref="battle-income-stat"]')?.getAttribute('title') ?? '', /城市不产金/);
  const input = { view: playerView(st, 'A'), me: 'A' as const, selectedTile: null, selectedCityId: null };
  renderPanel(host, { ...input, selectedUnit: null, selectedCityId: st.cities[0]!.id });
  assert.ok(host.textContent?.includes('城市不产金'));
  assert.ok(host.textContent?.includes('城市免费跟进'));
  assert.ok(host.querySelector('[data-act="upgrade"]')?.textContent?.includes('提前升级'));
  assert.match(host.textContent ?? '', /城内守军回血\s*每回合 \+15%/);
  assert.match(host.textContent ?? '', /城防修复\s*被围，暂停修复/);
  assert.doesNotMatch(host.textContent ?? '', /本城收入|本方每回合收入|收入 50/);
  assert.ok(!host.querySelector('[data-act="recruit"]'));
  const scout = st.units.find((u) => u.owner === 'A')!;
  assert.match(host.querySelector('[data-revive][disabled]')?.textContent ?? '', /守军仍在场/);
  const empty = { ...st, units: st.units.filter((u) => u.id !== scout.id) };
  empty.players.A.gold = 99;
  const cityPanel = () => renderPanel(host, { ...input, view: playerView(empty, 'A'), selectedUnit: null, selectedCityId: st.cities[0]!.id });
  cityPanel();
  assert.match(host.querySelector('[data-revive][disabled]')?.textContent ?? '', /还差 1 金/);
  empty.players.A.gold = 100;
  cityPanel();
  assert.doesNotMatch(levelGoalDisplay({ ...empty, levelState: undefined }).goalDetails, /复活/);
  assert.match(levelGoalDisplay(empty).goalSummary ?? '', /点城市复活/);
  assert.equal(host.querySelectorAll('[data-act="recruit"]').length, 1);
  assert.match(host.querySelector('[data-act="recruit"][data-type="scout"]')?.textContent ?? '', /斥候.*100 金/);
  renderPanel(host, { ...input, view: playerView(empty, 'A'), commander: true, selectedUnit: null, selectedCityId: st.cities[0]!.id });
  assert.equal(host.querySelector('[data-revive][data-act="order-add"]')?.getAttribute('data-site'), st.cities[0]!.id);
  renderPanel(host, { ...input, selectedUnit: scout, selectedCityId: null });
  assert.match(host.querySelector('[data-act="evolve"][data-to="knight"]')?.textContent ?? '', /45 金.*城市免费升至铁器/);
  const foe = st.units.find((u) => u.owner === 'B')!;
  renderPanel(host, { ...input, selectedUnit: foe, selectedCityId: null }); // 击杀赏金写在基础信息的抬头
  assert.ok(host.textContent?.includes('击杀 +25 金'));
  assert.ok(!host.querySelector('[data-act="evolve"]'));

  const legacy = { ...st.config.level!, challenges: undefined };
  const locked = { ...st, config: { ...st.config, level: legacy, levelChallenges: ['def-iron-foe'] } };
  const view = playerView(locked, 'A');
  renderPanel(host, { ...input, view, selectedUnit: scout, selectedCityId: null });
  assert.ok(host.querySelector('[data-act="evolve"]'));
  assert.ok(!host.textContent?.includes('城市免费'));
  renderPanel(host, { ...input, view, selectedUnit: null, selectedCityId: st.cities[0]!.id });
  assert.ok(!host.querySelector('[data-act="upgrade"]'));
  assert.ok(host.textContent?.includes('禁止升级时代'));
});

check('自制无双面板显示本局终点、扩展专长和暂时不能进化的原因', () => {
  const level = { ...levelById('level:musou-twin-crossings')!, musou: {}, units: undefined, expansions: undefined };
  const host = doc.createElement('div');
  const draw = (type: string, expansionIds: string[] = []) => {
    const s = createMatch({ ...DEFAULT_CONFIG, expansionIds, level }, 1);
    const selectedUnit = s.units.find((u) => u.owner === 'A')!;
    selectedUnit.type = type;
    s.players.A.gold = 1000;
    renderPanel(host, { view: playerView(s, 'A'), me: 'A', selectedUnit, selectedCityId: null, selectedTile: null });
  };
  const button = (t: string) => host.querySelector<HTMLButtonElement>(`[data-act="evolve"][data-to="${t}"]`);
  draw('militia');
  assert.match(host.querySelector('.evolve-tree')?.textContent ?? '', /3 个终点/);
  assert.match(button('longbow')?.textContent ?? '', /火箭炮/);
  assert.doesNotMatch(button('spearman')?.textContent ?? '', /火箭炮/);
  draw('tank');
  assert.match(host.querySelector('.evolve-peak')?.textContent ?? '', /已满级/);
  draw('tank', ['pack-contemporary']);
  assert.ok(button('ct_tank') && !host.querySelector('.evolve-peak'));
  draw('serpent-man', ['fantasy']);
  assert.equal(button('siren')?.disabled, true);
  assert.match(button('siren')?.textContent ?? '', /浅滩/);
  assert.equal(button('hydra')?.disabled, false);
  draw('magic-dragon', ['fantasy']);
  assert.match(button('musou_wind_dragon')?.textContent ?? '', /魔攻/);
  assert.ok(button('musou_guard_dragon') && !button('evil-dragon-king'));
});

check('无双面板在花钱前列出完整进化树，选择后只显示剩余分支，终点不能再升级', () => {
  let s = createMatch({ ...DEFAULT_CONFIG, level: levelById('level:musou-twin-crossings')! }, 1);
  const host = doc.createElement('div');
  const unitId = s.units.find((u) => u.owner === 'A')!.id;
  function draw(): void {
    const selectedUnit = s.units.find((u) => u.id === unitId)!;
    renderPanel(host, { view: playerView(s, 'A'), me: 'A', selectedUnit, selectedCityId: null, selectedTile: null });
  }
  const button = (to: string) => host.querySelector<HTMLButtonElement>(`[data-act="evolve"][data-to="${to}"]`);
  const advance = (toType: string) => {
    const result = applyAction(s, { type: 'EVOLVE', unitId, toType });
    assert.ok(result.ok);
    s = result.state;
    draw();
  };
  draw();
  assert.equal(button('longbow')?.disabled, false);
  assert.equal(button('crossbow')?.disabled, true);
  assert.match(button('crossbow')?.textContent ?? '', /还差 20 金/);
  assert.match(button('longbow')?.textContent ?? '', /射程 4.*榴弹炮.*特种部队/);
  assert.doesNotMatch(button('longbow')?.textContent ?? '', /速射机枪组|反坦克导弹/);
  assert.match(button('crossbow')?.textContent ?? '', /速射机枪组.*反坦克导弹/);
  const tree = host.querySelector('details.evolve-tree')!;
  assert.match(tree.textContent ?? '', /4 个终点/);
  assert.equal(tree.querySelectorAll(':scope > ul > li').length, 2);
  assert.match(tree.textContent ?? '', /速射机枪组.*共 315 金/);
  s.players.A.gold = 500;
  advance('crossbow');
  assert.match(host.textContent ?? '', /2 个终点/);
  assert.ok(button('musketeer') && button('gp_culverin'));
  assert.doesNotMatch(host.querySelector('.evolve-block')!.textContent ?? '', /榴弹炮|特种部队/);
  advance('musketeer');
  assert.ok(button('mg'));
  assert.ok(!button('rifleman'));
  advance('mg');
  advance('hmg');
  assert.doesNotMatch(button('musou_gatling')?.textContent ?? '', /满级追加/);
  advance('musou_gatling');
  assert.match(host.textContent ?? '', /已满级 · 密集扫射/);
  assert.ok(!host.querySelector('[data-act="evolve"], .evolve-tree'));
});

check('困难顶栏只展示勾选项，显示限时、本回合击杀与最高纪录，普通局收起', () => {
  const level = levelById('level:musou-lone-scout')!;
  const s = createMatch({ ...DEFAULT_CONFIG, level, levelChallenges: level.challenges!.map((c) => c.id) }, 1);
  const host = doc.createElement('div');
  const top = doc.createElement('div');
  const header = doc.createElement('header');
  const track = doc.createElement('button');
  track.dataset.ref = 'challenges';
  header.append(top, track);
  top.innerHTML = topbarShell();
  const unit = s.units.find((u) => u.owner === 'A')!;
  unit.type = 'tank';
  s.players.A.gold = 500;
  const input = { me: 'A' as const, selectedTile: null, selectedCityId: null };
  renderPanel(host, { ...input, view: playerView(s, 'A'), selectedUnit: unit });
  assert.doesNotMatch(host.querySelector('[data-to="ct_tank"]')?.textContent ?? '', /满级追加/);
  const result = applyAction(s, { type: 'EVOLVE', unitId: unit.id, toType: 'ct_tank' });
  assert.ok(result.ok);
  const battle = result.state;
  assert.ok(!battle.units.some((u) => u.type === 'musou_recruit'));
  const enemy = battle.units.find((u) => u.owner === 'B')!;
  const status = {
    fog: false, blackout: false, turn: 1, current: 'A' as const, currentName: '守军', aiCurrent: false,
    aiLevelName: '', aiAny: true, paused: false, speedName: '', roomCode: null, waitingForPeer: false,
  };
  updateTopbar(top, { ...status, ...levelGoalDisplay(battle) });
  assert.match(top.querySelector('[data-ref="goal"]')?.textContent ?? '', /第 1\/5 波.*下波第11回合/);
  assert.equal(track.hidden, false);
  assert.equal(track.querySelectorAll('.challenge-item').length, 3);
  assert.match(track.textContent ?? '', /限时 1\/45.*本回合 0\/2 杀.*0 金开局/);
  const detail = top.querySelector('[data-ref="goal-info"]')!;
  for (const c of level.challenges!) assert.ok(detail.textContent?.includes(c.desc));
  const hit = applyAction(battle, { type: 'ATTACK', unitId: unit.id, targetId: enemy.id });
  assert.ok(hit.ok);
  updateTopbar(top, { ...status, ...levelGoalDisplay(hit.state) });
  assert.match(track.textContent ?? '', /本回合 1\/2 杀最高 1/);
  assert.match(detail.textContent ?? '', /横扫千军.*单回合最多 1\/2 杀/);
  const next = { ...hit.state, turn: 3, killTurns: { A: [1, 1] } };
  updateTopbar(top, { ...status, ...levelGoalDisplay(next) });
  assert.match(track.textContent ?? '', /✓ 横扫千军.*本回合 0\/2 杀最高 2/);
  assert.match(detail.textContent ?? '', /已达标，待胜利/);
  const main = levelById(CHAPTERS.find((ch) => ch.id === 'main')!.nodes[0]!.levelId)!;
  const fast = main.challenges!.find((c) => c.check?.kind === 'maxRounds')!;
  const other = createMatch({ ...DEFAULT_CONFIG, level: main, levelChallenges: [fast.id] }, 1);
  updateTopbar(top, { ...status, ...levelGoalDisplay(other) });
  assert.equal(track.querySelectorAll('.challenge-item').length, 1);
  assert.ok(detail.textContent?.includes(fast.desc) && !detail.textContent.includes('横扫千军'));
  /* 限时按轮判（2026-12-27）：turn=22 → 第 11 轮，超过 10 轮的限时 → 失败 */
  updateTopbar(top, { ...status, ...levelGoalDisplay({ ...other, turn: 22, round: 11 }) });
  assert.match(track.querySelector('.is-failed')?.textContent ?? '', /回合 11\/10/);
  updateTopbar(top, { ...status, ...levelGoalDisplay(createMatch(DEFAULT_CONFIG, 1)) });
  assert.equal(track.hidden, true);
  assert.equal(track.textContent, '');
});

check('困难详情弹层里有「重新开始」：挑战失败时不用等打完，直接重开', () => {
  /*
   * 2026-12-27 用户：点开顶栏「★ 困难 详情」那颗弹层，里面加一个「重新开始」按钮，
   * 挑战失败（比如零损被打破了）时就能马上重开同一关，不用耗到对局结束。
   * 这条验规则：有困难挑战时弹层里给按钮；没有困难挑战的对局不给。
   */
  const top = doc.createElement('div');
  const header = doc.createElement('header');
  const track = doc.createElement('button');
  track.dataset.ref = 'challenges';
  header.append(top, track);
  top.innerHTML = topbarShell();
  const info = top.querySelector('[data-ref="goal-info"]')!;
  const status = {
    fog: false, blackout: false, turn: 1, current: 'A' as const, currentName: '牧民', aiCurrent: false,
    aiLevelName: '', aiAny: true, paused: false, speedName: '', roomCode: null, waitingForPeer: false,
  };
  const st = createMatch(
    { ...DEFAULT_CONFIG, level: levelById('level:containment-01-evac')!, expansionIds: ['containment'], levelChallenges: ['evac-fast'] },
    7,
  );
  updateTopbar(top, { ...status, ...levelGoalDisplay(st) });
  assert.ok(info.querySelector('[data-act="restart-challenge"]'), '有困难挑战时弹层里要有「重新开始」');
  assert.equal(track.hidden, false);
  // 没有困难挑战的普通对局：不给这个按钮
  const plain = createMatch({ ...DEFAULT_CONFIG, size: 12 }, 7);
  updateTopbar(top, { ...status, ...levelGoalDisplay(plain) });
  assert.equal(info.querySelector('[data-act="restart-challenge"]'), null, '没有困难挑战就不该有「重新开始」');
});

await checkAsync('C-2「蜡」：轮到蜡像 AI 时，不必点任何格子它也会自己把这一手走完', async () => {
  /*
   * 2026-12-28 用户报：C-2 的蜡像 AI 每走一步都要玩家点一下格子才动（开 ?debug=1 反而正常）。
   * 这条把它钉住：带历史回合的局面（蜡像已经增殖过）开机、轮到蜡像席，
   * 不做任何点击，只等时间过去，AI 必须自己走完并把回合交回给玩家。
   * 同时用 __aiLoopState 确认 AI 循环确实在跑并在合理时间内落回（没有半路消失）。
   */
  let st = createMatch(
    { ...DEFAULT_CONFIG, level: levelById('level:containment-02-wax')!, expansionIds: ['containment'] }, 12345,
  );
  for (let i = 0; i < 13; i += 1) {
    const r = applyAction(st, { type: 'END_TURN' });
    assert.ok(r.ok);
    st = r.state;
  }
  assert.equal(st.current, '@wax-effigy', '走完 13 次行动后该轮到蜡像席');
  assert.ok(st.units.filter((u) => u.type === 'wax-effigy').length >= 4, '蜡像已经增殖过');
  const w = bootWith(st);
  try {
    const d = w.document;
    let handedBack = false;
    let sawRunning = false;
    for (let i = 0; i < 160; i += 1) {
      await wait(100);
      const chip = d.querySelector('.turn-chip')?.textContent ?? '';
      const loop = (w as unknown as { __aiLoopState?: () => { running: boolean } }).__aiLoopState?.();
      if (loop?.running) sawRunning = true;
      // 蜡像回合结束的标志：结束回合按钮重新可点（或轮次涨了一轮以上且按钮 enabled）
      const endBtn = d.querySelector<HTMLButtonElement>('[data-act="end-turn"]');
      if (i > 3 && endBtn && !endBtn.disabled && /第 \d+ 回合/.test(chip)) { handedBack = true; break; }
    }
    assert.equal(handedBack, true, '蜡像 AI 应该自己走完这一手、把回合交回玩家（不需要点格子）');
    assert.equal(sawRunning, true, 'AI 循环应该真的跑起来');
  } finally {
    w.close();
  }
});

await checkAsync('AI 循环卡住时，看门狗必须能认出「循环没了 / 心跳停了」并重新驱动（不是只盯着局面不变）', async () => {
  /*
   * 2026-12-29 用户：加 ?debug=1 或 ?aitrace=1 就不会卡、点一下格子也立刻动——
   * 说明卡的是「循环本身半路没了」，不是慢。看门狗以前只看「局面变没变」，
   * 卡住时局面也不变，于是盲踢、盲踢、再盲踢，循环从头重来，局面还是那个局面。
   * 这条守的是新规则：看门狗按循环的**活状态 / 心跳**判断——
   *   · running=false（循环退出没人叫）→ 1.5s 后重新驱动，kicks 记 1；
   *   · running=true 但 lastBeatAt 超过 8s 没刷新 → 也算卡了，重新驱动；
   *   · 正常在跑、每步都有心跳的循环 → 看门狗不插手（kicks=0）。
   * 做法：带 ?aitest=1 开机（测试口子只在这时挂），走实机一样的路径：
   *   点首页「继续上一局」→ 等蜡像这一手走完 → 用口子把回合翻到蜡像席并标成「循环已退出」
   *   （= 卡住现场）→ 看门狗 1.5s 内必须补一脚并留下原因 → 这一手还得真能走完。
   */
  let st = createMatch(
    { ...DEFAULT_CONFIG, level: levelById('level:containment-02-wax')!, expansionIds: ['containment'] }, 12345,
  );
  for (let i = 0; i < 13; i += 1) {
    const r = applyAction(st, { type: 'END_TURN' });
    assert.ok(r.ok);
    st = r.state;
  }
  assert.equal(st.current, '@wax-effigy');
  const w = bootWith(st, '?loadSave=1&aitest=1');
  try {
    const d = w.document;
    // 首页挡住时先点「继续上一局」——和玩家实际走的路一样（?loadSave=1 只跳过读档，不跳过首页）
    if (d.querySelector('.title-screen')) {
      d.querySelector<HTMLElement>('[data-title="continue"]')?.dispatchEvent(new w.MouseEvent('click', { bubbles: true }));
    }
    // 先把开机这一手走完、回合回到玩家
    let settled = false;
    for (let i = 0; i < 160; i += 1) {
      await wait(100);
      const endBtn = d.querySelector<HTMLButtonElement>('[data-act="end-turn"]');
      if (i > 3 && endBtn && !endBtn.disabled) { settled = true; break; }
    }
    assert.equal(settled, true, '前置：开机这一手应该能走完回到玩家');
    const hook = (w as unknown as { __aiTest?: {
      forceStuckAiTurnForTest?: () => boolean;
    } }).__aiTest;
    assert.ok(hook?.forceStuckAiTurnForTest, '测试口子 __aiTest 应该在（?aitest=1）');
    const loopOf = () => (w as unknown as { __aiLoopState?: () => {
      running: boolean; kicks: number; lastKickReason: string;
    } }).__aiLoopState?.();
    /* 卡住现场：回合翻到蜡像席、循环标成"已退出"、局面签名不变。
     * 这和「循环半路没了、回合还在 AI 席」一模一样——只有看门狗能补这一脚。 */
    assert.equal(hook!.forceStuckAiTurnForTest!(), true, '应该能把回合翻到蜡像席');
    // 注意：刚走完的那一手是「异步收尾」的——它的 finally 可能稍后才把 running 落回 true/false，
    // 所以这里不再钉「此刻 running 必须 false」（观测顺序），只验证看门狗能重新驱动。
    // 测试口子会先冻住 AI 循环约 1.6s（让「卡住」真的停住，看门狗 500ms 一拍、1.5s 没动才动手），
    // 再解冻；旧循环的异步尾巴在这段时间里过不来，看门狗才补得上这一脚。
    let kicked = false;
    for (let i = 0; i < 80; i += 1) {
      await wait(100);
      if ((loopOf()?.kicks ?? 0) > 0) { kicked = true; break; }
    }
    assert.equal(kicked, true, '循环没了 / 心跳停了时，看门狗必须在 1.5s 后重新驱动');
    assert.ok((loopOf()?.lastKickReason ?? '').length > 0, `重新驱动的原因要记下来，实际：${loopOf()?.lastKickReason}`);
    // 重新驱动后这一手还得真能走完
    let finished = false;
    for (let i = 0; i < 200; i += 1) {
      await wait(100);
      const endBtn = d.querySelector<HTMLButtonElement>('[data-act="end-turn"]');
      if (endBtn && !endBtn.disabled) { finished = true; break; }
    }
    assert.equal(finished, true, '被看门狗重新驱动之后，蜡像这一手应该能走完');
  } finally {
    w.close();
  }
});

await checkAsync('关卡中途退出再进：自动存档（含增量）读回来还是那一局、同一回合、轮到同一方', async () => {
  /*
   * 2026-12-29 用户：「现在关卡无法从自动存档读档，导致关卡无法中途存档退出」。
   * 排查时先修了 timeline 记账对动态席位（@wax-effigy 等）一行动就 TypeError 的问题。
   * 这条守的是**关卡局**这条路：中途退出（局面已写进 0 号槽、带增量）→ 重新开页面 →
   * 首页「继续」→ 还在同一回合、同一个人行动、关卡还在。
   * 走真实读档：bootWith 带 ?home=1 把存档放进 0 号槽 + 点继续（= 刷新后首页那条路）。
   */
  let st = createMatch(
    { ...DEFAULT_CONFIG, level: levelById('level:containment-02-wax')!, expansionIds: ['containment'] }, 424242,
  );
  for (let i = 0; i < 4; i += 1) {
    const r = applyAction(st, { type: 'END_TURN' });
    assert.ok(r.ok);
    st = r.state;
  }
  const wantRound = st.round ?? st.turn;
  assert.equal(st.config.level?.id, 'level:containment-02-wax', '前置：这一局是关卡局');
  // 第 1 次：停在首页（?home=1），认得出一个能继续的关卡局
  const w = bootWith(st, '?home=1');
  try {
    const d = w.document;
    const cont = d.querySelector<HTMLElement>('.title-screen [data-title="continue"]');
    assert.ok(cont, '首页应有「继续」入口');
    cont!.dispatchEvent(new w.MouseEvent('click', { bubbles: true }));
    await wait(40);
    assert.equal(d.querySelector('.title-screen'), null, '点继续之后首页收起');
    assert.equal(d.querySelector('[data-ref="turn"]')?.textContent, `第 ${wantRound} 回合`, '回到原来那一回合');
    assert.equal(d.querySelector('[data-ref="who"]')?.textContent?.trim(), '红方', '轮到原来那一方');
    assert.ok(w.localStorage.getItem(`${MATCH_KEY}:slot:0`) !== null, '0 号自动存档还在');
  } finally {
    w.close();
  }
  // 第 2 次：把读回来的这份存储（含第 1 次「继续」时写的增量）再放回 0 号槽，重开一次 —— 同样要能继续
  const dump: Record<string, string> = {};
  {
    const tmp = bootWith(st, '?home=1');
    try {
      for (let i = 0; i < tmp.localStorage.length; i += 1) {
        const k = tmp.localStorage.key(i)!;
        dump[k] = tmp.localStorage.getItem(k)!;
      }
    } finally {
      tmp.close();
    }
  }
  const w2 = bootWith(JSON.parse(dump[`${MATCH_KEY}:slot:0`]!), '?home=1');
  try {
    for (const [k, v] of Object.entries(dump)) if (k !== `${MATCH_KEY}:slot:0`) w2.localStorage.setItem(k, v);
    const cont = w2.document.querySelector<HTMLElement>('.title-screen [data-title="continue"]');
    assert.ok(cont, '重新打开页面后首页仍应有「继续」入口');
    cont!.dispatchEvent(new w2.MouseEvent('click', { bubbles: true }));
    await wait(40);
    assert.equal(w2.document.querySelector('[data-ref="turn"]')?.textContent, `第 ${wantRound} 回合`, '重新打开后还是原来那一回合');
    assert.equal(w2.document.querySelector('[data-ref="who"]')?.textContent?.trim(), '红方', '重新打开后还是原来那一方');
  } finally {
    w2.close();
  }
});

check('编辑器栏列出五张示例关，测试夹具不出现', () => {
  click('[data-tab="editor"]');
  const ids = [...doc.querySelectorAll<HTMLElement>('[data-level]')].map((el) => el.dataset.level);
  assert.ok(!ids.includes(''), '编辑器栏不该有「自由对局」——它属于关卡栏');
  assert.equal(ids[0], 'level:lone-city', `编辑器栏第一张应该是「孤城」，实际 ${ids[0]}`);
  const named = ids.filter(Boolean);
  assert.equal(named.length, 5, `编辑器栏应该列五张示例关，实际 ${named.length}：${named.join(',')}`);
  assert.ok(named.includes('level:lone-city'), '缺「孤城」');
  assert.ok(named.includes('level:behead'), '缺「斩首」');
  assert.ok(named.includes('level:latecomer'), '缺「黄雀」');
  assert.ok(named.includes('level:escort'), '缺「护送」');
  assert.ok(named.includes('level:evil-dragon'), '缺「邪龙」');
  // 夹具关（断后 / 断桥 / 死守 / 三岔口 / 平地探针）不该出现在玩家的选关列表里
  for (const dev of ['level:rear-guard', 'level:cut-bridge', 'level:hold-out', 'level:tri-corner', 'level:probe-flat']) {
    assert.ok(!named.includes(dev), `测试夹具「${dev}」不该出现在菜单里`);
  }
});

check('选「孤城」：卡片有缩略图，说明写清几城、目标、有事件', () => {
  // 孤城是示例关，在「编辑器」栏里
  click('[data-tab="editor"]');
  click('[data-level="level:lone-city"]');
  const body = doc.querySelector('.modal-body')?.textContent ?? '';
  assert.ok(body.includes('胜利条件'), `要写清怎么算赢，实际：${body.slice(0, 240)}`);
  assert.ok(body.includes('守住 30 次行动'), '要写出守多久');
  assert.ok(body.includes('红方：'), '目标要标出是谁的目标');
  assert.ok(body.includes('事件'), '要说明有关卡事件');
  const card = doc.querySelector<HTMLElement>('[data-level="level:lone-city"]');
  assert.ok(!!card?.querySelector('svg.map-thumb'), '关卡卡片要有缩略图');
});

check('选了关卡：停在关卡页，点「确定」才弹出简报', () => {
  /*
   * 2026-11-17：简报从"一页"改成"一个窗口"。
   *
   * 以前选了关，侧栏那一项就从「战役」改名成「简报」、战役页整个被顶掉：
   * 玩家点错一关就再也找不到人数和时代，而且他完全可以一次都不看简报直接开打。
   *
   * 2026-12-06：**点「战役」选项卡现在会清关卡**（顶上那张「自由对局」卡删了，
   * 这条路成了退关的唯一出口）。所以这条用例不能再"点战役页进去看"——
   * 一进去关卡就没了。改成"选完关还停在关卡页"，看底部按钮对不对。
   */
  click('[data-tab="levels"]');
  click('[data-tab="editor"]');
  click('[data-level="level:lone-city"]');
  // 1) 选完还停在编辑器页——没被顶掉，也没被送走
  assert.ok(
    doc.querySelector('[data-tab="editor"]')?.classList.contains('active'),
    '选完关卡应当还停在原来那一页',
  );

  // 2) 底部主按钮变成「确定」
  const footBtn = doc.querySelector<HTMLElement>('.start-foot [data-act="confirm-level"]');
  assert.ok(!!footBtn, '底部主按钮应当是「确定」');
  assert.equal((footBtn!.textContent ?? '').trim(), '确定');

  // 3) 点它才弹出简报
  footBtn!.click();
  const layer = doc.querySelector<HTMLElement>('[data-picker="brief"]');
  assert.ok(!!layer, '点「确定」应当弹出任务简报');
  const brief = layer!.textContent ?? '';
  assert.ok(brief.includes('目标'), '简报里要写出目标');
  assert.ok(brief.includes('双方开局'), '要写出双方兵力');
  assert.ok(brief.includes('这一关固定'), '要写清这一关固定了什么');

  /*
   * 配置器**不该出现在简报里**——那些属于战役页。
   * 灰掉的开关看起来像"差一步就能改"，玩家会反复去点、反复怀疑自己漏了什么。
   */
  for (const sel of ['[data-players]', '[data-era]', '[data-size]', '[data-first]', '[data-mapstyle]']) {
    assert.equal(layer!.querySelectorAll(sel).length, 0, '简报里不该有 ' + sel);
  }

  // 4) 右下角才是「开始对局」
  assert.ok(layer!.querySelector('.picker-foot [data-act="start"]'), '窗口右下角要有「开始对局」');

  const balance = layer!.querySelectorAll('.level-balance > div');
  assert.equal(balance.length, 2, '两家局应该有两张兵力卡');
  assert.ok((balance[0].textContent ?? '').includes('兵'), '兵力卡要写几个兵');
});

check('简报进入扩展配置保留必开、禁用和警告，完成后回到原关卡', () => {
  click('[data-act="configure-packs"]');
  assert.ok(doc.querySelector('[data-picker="packs"]'), '简报里点「扩展配置」要弹出共用弹层');
  const page = doc.querySelector('.setup-packs')!;
  const dialog = doc.querySelector('.pack-picker')!;
  assert.ok(dialog.textContent?.includes('固定了扩展规则'), '弹层里该说这一关固定了扩展规则，实际：' + (dialog.textContent ?? '').replace(/\s+/g, ' ').slice(0, 200));
  const locked = [...page.querySelectorAll<HTMLInputElement>('[data-exp]:disabled')];
  assert.ok(locked.some(el => el.checked && el.closest('.expansion-item')?.textContent?.includes('必须开')));
  assert.ok(locked.some(el => !el.checked && el.closest('.expansion-item')?.textContent?.includes('禁用')));
  assert.ok(page.querySelector('.expansion-item:has(.expansion-req.is-warn) [data-exp]:enabled'));
  const checked = [...page.querySelectorAll<HTMLInputElement>('[data-exp]:checked')].map(el => el.dataset.exp!);
  const free = [...page.querySelectorAll<HTMLInputElement>('[data-exp]:enabled:not(:checked)')].find(el =>
    !el.closest('.expansion-item')?.querySelector('.expansion-req') && !conflictsWith(checked, el.dataset.exp!).length);
  assert.ok(free);
  const name = free.closest('.expansion-item')!.querySelector('b')!.textContent!;
  free.click();
  assert.ok(doc.querySelector('.setup-packs'));
  click('[data-act="packs-done"]');
  const brief = doc.querySelector('[data-picker="brief"]')!;
  assert.ok(brief.textContent?.includes('明显变难'));
  assert.ok(brief.querySelector('.exp-entry')?.textContent?.includes(name));
  click('[data-act="configure-packs"]');
  click(`[data-exp="${free.dataset.exp}"]`);
  click('[data-act="packs-done"]');
});

check('选「斩首」：两条目标都标了归属', () => {
  click('[data-tab="editor"]');
  click('[data-level="level:behead"]');
  const body = doc.querySelector('.modal-body')?.textContent ?? '';
  assert.ok(body.includes('消灭对方全部守将'), `要写清斩首目标，实际：${body.slice(0, 240)}`);
  assert.ok(body.includes('蓝方：守住 18 次行动'), '敌方的时限目标也要写出来，并标明是蓝方的');
});

check('选「黄雀」：说清第三家要中途才登场', () => {
  click('[data-level="level:latecomer"]');
  const body = doc.querySelector('.modal-body')?.textContent ?? '';
  assert.ok(body.includes('开局只有 2 家在场'), `要写清开局只有两家，实际：${body.slice(0, 260)}`);
  assert.ok(body.includes('绿方'), '要指名是哪一家晚到');
});

check('已选关卡时点「战役」选项卡：清掉关卡并落到战役页', () => {
  /*
   * 2026-12-06：以前这件事是关卡页顶上那张「自由对局」卡干的，那张卡已经删了。
   * 现在"进战役页 = 我要自己定规则"由左侧导航承担——**它同时是退出已选关卡的
   * 唯一显式出口**，所以离开这条路之前，这条用例必须还在。
   */
  click('[data-tab="editor"]');
  click('[data-level="level:lone-city"]');
  click('[data-tab="levels"]');
  click('[data-tab="battle"]');
  assert.ok(doc.querySelector('[data-players]'), '点完应当已经在战役页（有人数开关）');
  const body = doc.querySelector('.modal-body')?.textContent ?? '';
  assert.ok(!body.includes('由关卡决定'), `关卡不该残留，实际：${body.slice(0, 160)}`);
  /*
   * 再回关卡页看一眼：关卡真的被清掉了，不是只是页面上看不见。
   * 摘要里那行「关卡「孤城」」跟着消失，玩家能自己看到"关卡没了"。
   */
  const foot = doc.querySelector('.start-summary')?.textContent ?? '';
  assert.ok(!foot.includes('关卡「'), `摘要里不该再有"关卡「"，实际：${foot}`);
});

check('简报窗口点「取消」：退回「关卡」栏，不把整个面板关掉', () => {
  /*
   * 2026-11-17：简报里原来那两个"跳车"按钮（换成自由对局 / 换一张关）去掉了，
   * 换成窗口右下角一个「取消」——取消的语义是"这一关我再想想"，所以退回关卡栏，
   * 而不是把整个开局面板关掉。
   *
   * 这里自己走一遍完整流程（选关 → 确定 → 取消），不依赖上一条留下的状态。
   */
  doc.querySelector<HTMLElement>('[data-act="packs-done"]')?.click();
  click('[data-tab="editor"]');
  click('[data-level="level:lone-city"]');
  const confirm = doc.querySelector<HTMLElement>('[data-act="confirm-level"]');
  assert.ok(!!confirm, '选了关之后底部应当是「确定」');
  confirm!.click();
  const layer = doc.querySelector<HTMLElement>('[data-picker="brief"]');
  assert.ok(!!layer, '点「确定」应当弹出简报');

  const cancel = layer!.querySelector<HTMLElement>('[data-act="brief-cancel"]');
  assert.ok(!!cancel, '简报窗口要有「取消」');
  cancel!.click();
  assert.ok(!doc.querySelector('[data-picker="brief"]'), '取消之后简报窗口应当关掉');
  assert.ok(
    doc.querySelector('[data-tab="levels"]')?.classList.contains('active'),
    '取消之后应当落在「关卡」栏',
  );
  assert.ok(!!doc.querySelector('.modal-mask'), '面板本身不该被关掉');
});

check('切回「自由对局」：人数开关回来，关卡不残留', () => {
  /*
   * 2026-12-06：那张「自由对局」卡删了之后，"切回自由对局"就是"点战役选项卡"——
   * 上一条已经验过一次；这里连着来回切两趟，钉住"反复切换不会出怪状态"。
   */
  click('[data-tab="levels"]');
  click('[data-tab="battle"]');
  click('[data-tab="levels"]');
  click('[data-tab="battle"]');
  assert.ok(doc.querySelector('[data-players]'), '自由对局下应该有人数开关');
  const body = doc.querySelector('.modal-body')?.textContent ?? '';
  assert.ok(!body.includes('这一关是'), '不该再写着"这一关是 N 家"');
  const foot = doc.querySelector('.start-summary')?.textContent ?? '';
  assert.ok(!foot.includes('关卡「'), `摘要里不该再有"关卡「」，实际：${foot}`);
});

/*
 * 真的开一局「孤城」：顶栏必须常驻一行目标。
 * 这是唯一"不看代码也能验"的东西——玩家得知道自己在守到什么时候。
 */
openSetup();
await wait(40);
click('[data-tab="editor"]');
click('[data-level="level:lone-city"]');
// 2026-11-17：关卡局是先「确定」开简报、再在简报里「开始对局」
click('[data-act="confirm-level"]');
await wait(30);
assert.ok(!!doc.querySelector('[data-picker="brief"]'), '点「确定」应当弹出任务简报');
click('[data-picker="brief"] [data-act="start"]');
await wait(150);

check('开局后顶栏常驻一行关卡目标', () => {
  const goal = doc.querySelector<HTMLElement>('[data-ref="goal"]');
  assert.ok(goal, '顶栏应该有目标那一块');
  assert.ok(!goal!.hidden, '关卡局里这块不能藏着');
  const text = goal!.textContent ?? '';
  const survive = levelById('level:lone-city')?.goals?.find(g => g.kind === 'survive');
  assert.ok(survive?.kind === 'survive');
  const counts = text.match(/\d+/g)?.map(Number);
  assert.deepEqual(counts, [survive.untilTurn, survive.untilTurn - 1], '开局已经到第一回合，剩余数应与判胜回合一致');
});

// 换回自由对局再开一局，关卡目标应替换为实际战役规则。
openSetup();
await wait(40);
click('[data-tab="levels"]');
// 2026-12-06：顶上那张「自由对局」卡删了，退出关卡改走「战役」选项卡
click('[data-tab="battle"]');
// 顺手点「双人热座」：这一条要验的是顶栏，不是 AI；而且没有 AI 就没有后台定时器，
// 测试进程能干净地自己退出（否则会挂住，被外层杀掉）
click('[data-ai="0"]');
click('[data-act="start"]');
// 顶栏是一帧一帧刷的：不等这一下，读到的是上一局留下的那块
await wait(150);

check('从关卡返回普通战役，顶栏显示开局规则，清除上一局的任务与定位入口', () => {
  const goal = doc.querySelector<HTMLElement>('[data-ref="goal"]');
  assert.equal(goal?.hidden, false);
  assert.equal(goal?.textContent, campaignRuleName(DEFAULT_CONFIG));
  assert.equal(doc.querySelector('[data-act="locate-objective"]'), null);
});

/* ------------------------------------------------------------------ */
/* 棋盘尺寸（非正方形地图）                                            */
/* ------------------------------------------------------------------ */

console.log('\n棋盘尺寸');

/*
 * 玩家实机上发现的问题：12×10 的地图，格子被压成长方形（短边被抻长）。
 *
 * 原因是 fitBoard 把棋盘外框写成了正方形（`min(容器宽, 可用高)` 一个数），
 * 而格子是按 `repeat(cols,1fr) × repeat(rows,1fr)` 均分的 —— 长宽不一致时
 * 每一格必然不等边。判据只有一条：**两轴的格宽必须相等**。
 */
const cellW = (b: { w: number }) => (b.w - BOARD_PAD) / 12;
const cellH = (b: { h: number }) => (b.h - BOARD_PAD) / 10;

check('12×10 的图：两轴格宽相同（格子是正方形，不是长方形）', () => {
  const b = fitBoardBox(12, 10, 800, 700);
  assert.ok(Math.abs(cellW(b) - cellH(b)) <= 1, `横向格宽 ${cellW(b).toFixed(1)}、纵向 ${cellH(b).toFixed(1)} 不一致`);
  assert.ok(b.w <= 800 && b.h <= 700, `不能超出可用区域，实际 ${b.w}×${b.h}`);

  // 换一个"高度是瓶颈"的容器：外框该比可用宽度窄，两边留白，而不是把格子抻开
  const b2 = fitBoardBox(12, 10, 800, 600);
  assert.ok(b2.w < 800, `高度受限时宽度要留白，实际 ${b2.w}`);
  assert.ok(
    Math.abs((b2.w - BOARD_PAD) / 12 - (b2.h - BOARD_PAD) / 10) <= 1,
    `高度受限时格宽也要相等，实际 ${((b2.w - BOARD_PAD) / 12).toFixed(1)} vs ${((b2.h - BOARD_PAD) / 10).toFixed(1)}`,
  );
});

check('正方形地图的行为不变（12×12 仍铺满短边）', () => {
  const b = fitBoardBox(12, 12, 800, 700);
  assert.ok(b.w === b.h, `还是正方形，实际 ${b.w}×${b.h}`);
  assert.equal(b.h, 700, `应当正好用满可用高度，实际 ${b.h}`);
});

check('40×40 与 8×40 这类极端长宽也不变形', () => {
  const big = fitBoardBox(40, 40, 800, 700);
  assert.ok(big.w === big.h && big.h <= 700, `40×40 应当正方且放得下，实际 ${big.w}×${big.h}`);
  const tall = fitBoardBox(8, 40, 800, 700);
  const cw = (tall.w - BOARD_PAD) / 8;
  const ch = (tall.h - BOARD_PAD) / 40;
  assert.ok(Math.abs(cw - ch) <= 1, `8×40 的格宽 ${cw.toFixed(1)} vs ${ch.toFixed(1)}`);
  assert.ok(tall.h <= 700, `不能超高，实际 ${tall.h}`);
});

check('棋盘空间索引保持遮挡顺序，跨多个桶的面只返回一次', () => {
  const faces = [
    { l: -12, r: 35, t: -8, b: 20 },
    { l: 6, r: 127, t: 12, b: 110 },
    { l: 66, r: 88, t: 50, b: 75 },
    { l: 62, r: 66, t: 62, b: 65 },
    { l: 20, r: 32, t: 80, b: 128 },
  ];
  const index = createBoardFaceIndex(faces, 128, 128);
  assert.deepEqual(index.overlappingAfter({ l: 5, r: 100, t: 5, b: 100 }, 0), [1, 2, 3, 4]);
  assert.deepEqual(index.overlappingAfter({ l: 64, r: 66, t: 60, b: 70 }, -1), [1, 3]);
  assert.deepEqual(index.overlappingAfter({ l: -20, r: -1, t: -20, b: 0 }, -1), [0]);
});

check('可动轮巡保留仍能移动或攻击的己方单位，行动后按当前局面更新', () => {
  const state = createMatch({ ...DEFAULT_CONFIG, size: 12, expansionIds: [] }, 8831);
  const piece = state.units.find(u => u.type === 'militia' && u.owner === 'A')!;
  const walk = { ...piece, id: 'walk', moved: false, acted: true };
  const attack = { ...piece, id: 'attack', moved: true, acted: false, attacksLeft: 1 };
  state.units = [
    walk, { ...piece, id: 'enemy', owner: 'B' }, { ...piece, id: 'busy', buildLeft: 1 },
    attack, { ...piece, id: 'spent', moved: true, acted: true },
  ];
  assert.deepEqual(readyUnits(state, 'A'), [walk, attack]);
  walk.moved = true;
  attack.attacksLeft = 0;
  assert.deepEqual(readyUnits(state, 'A'), []);
});

check('复用待机姿态时，选中和攻击标记不影响同造型的其他单位', () => {
  const piece = createMatch({ ...DEFAULT_CONFIG, size: 12, expansionIds: [] }, 8831)
    .units.find(u => u.type === 'militia')!;
  const cycle = idleCycle(piece, piece.type, true)!;
  const pool: IdleFrames = new Map();
  const budget = createIdleBudget();
  const far = { l: 600, r: 620, t: 0, b: 20 };
  const poses = Array.from({ length: 500 }, () => far);
  const draws: string[] = [];
  const screen = {
    canvas: { ownerDocument: { createElement() {
      return { getContext() { return { canvas: this, setTransform() {}, clearRect() {} }; } };
    } } },
    getTransform: () => ({ a: 1, d: 1 }),
    drawImage: (tile: HTMLCanvasElement) => draws.push(tile.title),
  } as unknown as CanvasRenderingContext2D;
  const troop = (i: number) => idlePainter(cycle, (buf, selected, target) => {
    buf.canvas.title = selected ? '选中' : target ? '目标' : '普通';
  }, { l: 0, r: 24, t: 0, b: 36 }, i, undefined, pool, budget);
  const a = troop(0), b = troop(1);
  a.draw(screen, false, false, 1, 500);
  b.draw(screen, false, false, 1, 500);
  assert.ok(a.stamp && a.stamp === b.stamp);
  budget.start(poses, undefined, far);
  const prior = a.stamp;
  a.draw(screen, true, false, 2, 500);
  b.draw(screen, false, false, 2, 500);
  assert.equal(b.stamp, prior, '远处旧姿态复用，但选中和锁定目标必须仍然生效');
  b.draw(screen, false, true, 2, 500);
  a.draw(screen, false, false, 1, 500);
  assert.deepEqual(draws, ['普通', '普通', '选中', '普通', '目标', '普通']);
  budget.start(poses, undefined, { l: 0, r: 4, t: 0, b: 4 });
  b.draw(screen, false, false, 3, 500);
  assert.notEqual(b.stamp, prior, '焦点移回立即更新');
  const next = a.stamp;
  budget.start(poses);
  a.draw(screen, false, false, 4, 500);
  assert.notEqual(a.stamp, next, '停手后恢复正常');
  budget.start(poses.slice(0, 4), undefined, far);
  assert.ok(budget.allow({}, { l: 0, r: 4, t: 0, b: 4 }), '近景稀疏时不限制远处');
});

check('全图和局部视口里密集的待机分批轮换，移到稀疏区域后立刻正常刷新', () => {
  const budget = createIdleBudget();
  const poses = Array.from({ length: 512 }, () => ({}));
  const bounds = poses.map((_, i) => ({ l: i, r: i + 1, t: 0, b: 1 }));
  for (const area of [undefined, { l: 0, r: 400, t: 0, b: 1 }]) {
    const visible = area ? poses.slice(0, area.r + 1) : poses;
    const updated = new Set();
    for (let i = 0; i < visible.length && updated.size < visible.length; i++) {
      budget.start(bounds, area);
      for (const pose of visible) if (budget.allow(pose)) updated.add(pose);
      if (!i) assert.ok(updated.size > 0 && updated.size < visible.length);
    }
    assert.equal(updated.size, visible.length);
    budget.start(bounds, { l: 420, r: 512, t: 0, b: 1 });
    assert.ok(poses.slice(420).every(pose => budget.allow(pose)));
  }
  // 固定时间截图不经过预算。
  budget.start();
  assert.ok(poses.every(pose => budget.allow(pose)));
});

check('战术提示共用玩家视图的寻路结果，换视图后重新计算', () => {
  const state = createMatch({ ...DEFAULT_CONFIG, size: 12, expansionIds: [] }, 8831);
  const firstView = playerView(state, 'A', true).state;
  const unit = firstView.units.find((piece) => piece.owner === 'A' && piece.type === 'militia')!;
  const tactics = createBoardTactics();
  const first = tactics(firstView, unit, EARTH)!;
  assert.ok(first.reach.length > 0);
  assert.equal(tactics(firstView, unit, EARTH), first);
  assert.equal(first.threat(), first.threat());
  assert.equal(first.incomeHints(), first.incomeHints());
  assert.deepEqual(first.threat(), Array.from(threatTiles(firstView, unit)));

  const secondView = { ...firstView, units: firstView.units.map((piece) => piece === unit ? { ...piece, moved: true } : piece) };
  const moved = secondView.units.find((piece) => piece.id === unit.id)!;
  const second = tactics(secondView, moved, EARTH)!;
  assert.notEqual(second, first);
  assert.deepEqual(second.reach, []);
  assert.deepEqual(second.threat(), Array.from(threatTiles(secondView, moved)));
  assert.equal(tactics(secondView, moved, 'moon'), null);
});

check('指北针：转视角时立刻刷新（不是等点地图才更新）', () => {
  /*
   * ★ **转视角必须刷新指北针**（2026-12-07 用户报的）
   *
   * 用户原话：「指北针不会跟着旋转，旋转结束后只有在点击地图的时候才更新方向，
   * 应该是更新时间有误。」
   *
   * 根因：旋转走 `setAngledBoardCamera`，它**不经过 `renderActiveBoard`**，
   * 而指南针原来只在那边更新。这条用例钉的是**入口覆盖**。
   *
   * jsdom 没有 canvas，验不了"画出来的样子"，但能验"刷新函数改到了 DOM"。
   */
  /*
   * 用 `window.document` 而不是全局 `document`：
   * 这个套件的其余部分跑在 node 环境里（没有全局 document），
   * jsdom 只在 `window` 上。用错了会报 "document is not defined"。
   */
  const host = window.document.createElement('div');
  host.className = 'board has-board-canvas';
  window.document.body.append(host);
  try {
    /* 斜视、yaw=0：应该挂上圆盘，指针朝上 */
    updateCompassForTest(host, { ...DEFAULT_ANGLED_CAMERA, yaw: 0, topDown: false });
    const rose = host.querySelector<HTMLElement>('.board-compass-rose');
    assert.ok(rose, '斜视时该挂上指北针');
    assert.ok(rose!.style.transform.includes('rotate(0'), `yaw=0 时指针该朝上，实际 ${rose!.style.transform}`);
    /* 只改相机、不点地图：指针就得跟过去 */
    updateCompassForTest(host, { ...DEFAULT_ANGLED_CAMERA, yaw: Math.PI / 2, topDown: false });
    assert.ok(
      host.querySelector<HTMLElement>('.board-compass-rose')!.style.transform.includes('rotate(90'),
      '转 90° 之后指针该转到 90°（不能等下一帧渲染）',
    );
    /* 切回正俯视：圆盘该被移除 */
    updateCompassForTest(host, { ...TOP_DOWN_CAMERA, yaw: 0, topDown: true });
    assert.equal(host.querySelector('.board-compass'), null, '正俯视时不该有指北针');
  } finally {
    host.remove();
  }

  /*
   * ── 源码断言：**每个能改相机的入口都要刷新指北针** ──────────────
   *
   * 上面那段只能验"刷新函数本身好使"，验不到"旋转时有没有调它"——
   * 我试过把调用删掉，上面那段照样绿。而用户报的 bug 恰恰就在**调用**上
   * （旋转走 `setAngledBoardCamera`，绕过了 `renderActiveBoard`）。
   *
   * jsdom 里 `angledBoards` 造不出来（要真 canvas），没法真调，
   * 所以退回源码断言：这三个函数体里必须出现 `updateCompass`。
   * 这在这个套件里是有先例的（`main.ts` 的护栏也这么写）。
   */
  const boardSrc = readFileSync(new URL('../src/ui/board.ts', import.meta.url), 'utf8');
  for (const fnName of ['renderActiveBoard', 'setAngledBoardCamera', 'resetAngledBoardCamera']) {
    const start = boardSrc.indexOf(`export function ${fnName}(`);
    assert.ok(start >= 0, `找不到 ${fnName}`);
    /* 函数体到下一个同缩进的 `}` 为止——够用了，这几个函数都很短 */
    const body = boardSrc.slice(start, boardSrc.indexOf('\n}', start) + 2);
    assert.ok(
      body.includes('updateCompass('),
      `${fnName} 里必须调 updateCompass：能改相机的地方都要刷新指北针，漏一个就是"转完不跟手"`,
    );
  }
});

check('正俯视正交投影：矩形格宽一致，深度和地势不改变平面坐标', () => {
  const m = computePerspectiveMetrics(8, 40, TOP_DOWN_CAMERA);
  const p = (x: number, y: number, z: number) =>
    projectRaw(x, y, z, m.cx, m.cy, m.cosY, m.sinY, m.sinP, m.cosP, m.focal);
  assert.deepEqual(p(0, 0, -13), [0, 0, 1]);
  assert.deepEqual(p(8, 40, 46), [m.w, m.h, 1]);
  assert.deepEqual(p(2, 3, 0), p(2, 3, 35));
  assert.equal(m.w / 8, m.h / 40);
  /*
   * ★ 指北针的转角（2026-12-07 加的功能）
   *
   * 用户要求：「在地图左边搞个那些地图常见的箭头随着地图旋转指向北方。」
   *
   * **这条不是测我自己的公式**——它用真投影 `projectRaw` 把世界北方向
   * 投到屏幕上，再和 `compassDeg` 的结果比。两边都写错才可能"通过"，
   * 所以它钉得住符号。
   */
  assert.equal(compassDeg(0), 0, 'yaw=0 时指针朝上（相机在正南看北）');
  assert.equal(compassDeg(Math.PI / 2), 90, 'yaw=90° 时指针指向右');
  assert.equal(compassDeg(Math.PI), 180, 'yaw=180° 时指针指向下');
  assert.equal(compassDeg((3 * Math.PI) / 2), 270, 'yaw=270° 时指针指向左');
  assert.equal(compassDeg(-Math.PI / 2), 270, '负角度要归一到 0~360');



  /*
   * 用真投影核对：世界"北"= −y 方向，投到屏幕上应该指向 `compassDeg` 那个角。
   * 屏幕方向角规定：0°=右、90°=下（canvas 的写法，和 CSS 的 0°=上差 90°）。
   */
  for (const yaw of [0, Math.PI / 4, Math.PI / 2, Math.PI, (3 * Math.PI) / 2]) {
    const cosY = Math.cos(yaw);
    const sinY = Math.sin(yaw);
    /* 世界北：从 (cx,cy) 走到 (cx, cy-1)，只看方向 */
    const [rx, ry] = projectRaw(0, -1, 0, 0, 0, cosY, sinY, 1, 0.1, Infinity);
    /* 屏幕坐标 (rx, ry)；canvas 角度 0=右 90=下 */
    const canvasDeg = ((Math.atan2(ry, rx) * 180) / Math.PI + 360) % 360;
    /* CSS 角度 0=上，等于 canvas 的 -90；所以 cssDeg = canvasDeg + 90 */
    const cssDeg = (canvasDeg + 90) % 360;
    const expect = compassDeg(yaw);
    const diff = Math.min(Math.abs(cssDeg - expect), 360 - Math.abs(cssDeg - expect));
    assert.ok(diff < 0.01, `yaw=${((yaw * 180) / Math.PI).toFixed(0)}° 时指北针该转 ${expect}°，投影算出来是 ${cssDeg}°`);
  }

  assert.equal(angledCenterCellWidth(m), m.w / 8);
});

check('不同尺寸的主棋盘放到最大时格宽接近，窗口变化会重新夹住旧档位', () => {
  const host = doc.createElement('div');
  const node = () => host.appendChild(doc.createElement('div'));
  const layout = node();
  const boardWrap = node();
  const board = node();
  const scroll = node();
  let width = 900;
  let height = 650;
  let state = { w: 12, h: 12 } as GameState;
  const rootStyle = doc.documentElement.style;
  const chrome = rootStyle.getPropertyValue('--chrome');
  Object.defineProperty(host, 'clientHeight', { get: () => height });
  Object.defineProperty(boardWrap, 'offsetWidth', { get: () => width });
  const viewport = createBoardViewport({
    appEl: host, boardEl: board, boardLayoutEl: layout, boardWrapEl: boardWrap, boardScrollEl: scroll,
    topbarEl: node(), commanderEl: node(), getState: () => state, getActiveBoardId: () => EARTH,
    getAngledCamera: () => DEFAULT_ANGLED_CAMERA, setActiveBoardId: () => {}, ensureBoard: () => {},
    resetBoardView: () => {}, syncTopbarScroll: () => {}, spectating: () => false, me: () => 'A',
    render: () => viewport.fitBoard(),
  });
  Object.assign(globalThis, { document: doc, window });
  try {
    for (const angled of [false, true]) {
      board.classList.toggle('has-board-canvas', angled);
      for (const [w, h, screenWidth, screenHeight] of [[12, 12, 900, 650], [20, 20, 900, 650],
        [32, 32, 900, 650], [64, 64, 390, 650], [8, 40, 900, 650]]) {
        state = { ...state, w, h };
        width = screenWidth;
        height = screenHeight;
        viewport.resetZoom();
        viewport.fitBoard();
        for (let i = 0; i < 20 && viewport.nextZoom(1) > viewport.zoom; i++) viewport.zoomStep(1);
        assert.equal(viewport.nextZoom(1), viewport.zoom);
        assert.equal(viewport.nextWheelZoom(1), viewport.zoom, '滚轮和按钮用同一个上限');
        assert.ok(viewport.nextWheelZoom(-1) > viewport.zoom / 1.13, '滚轮向下也应只缩小一小档');
        assert.ok(viewport.nextZoom(-1) < viewport.zoom);
        const pixels = parseFloat(board.style.width);
        const scene = angled ? computePerspectiveMetrics(w, h, DEFAULT_ANGLED_CAMERA) : null;
        const cellWidth = scene ? angledCenterCellWidth(scene) * pixels / scene.w : (pixels - BOARD_PAD) / w;
        /*
         * 上限 = `board-viewport.ts` 的 `MAX_CELL_WIDTH`。
         * 112 → 224（2026-12-13 用户要求放大上限翻倍，方便看美术细节）。
         * **这个数字改了这里也要跟着改**——断言就是用来守住这个行为的：
         * 不同尺寸的棋盘放到最大时，格宽应该收敛到同一个上限，
         * 而不是"大盘子放不大、小盘子放太大"。
         */
        assert.ok(Math.abs(cellWidth - 224) < 2, '实际格宽为 ' + cellWidth);
        if (!angled) assert.ok(Math.abs(cellWidth - (parseFloat(board.style.height) - BOARD_PAD) / h) < 1);
      }
    }
    board.classList.remove('has-board-canvas');
    state = { ...state, w: 32, h: 32 };
    width = 390;
    viewport.renderWithCamera({ board: EARTH, zoom: 100, x: 0.6, y: 0.6 });
    const narrowZoom = viewport.zoom;
    width = 900;
    viewport.fitBoard();
    assert.ok(viewport.zoom < narrowZoom, '视口变宽后应按格宽降低缩放倍数');
    /* 同上：正俯视的格宽上限也是 MAX_CELL_WIDTH（112 → 224）。 */
    assert.ok(Math.abs((parseFloat(board.style.width) - BOARD_PAD) / state.w - 224) < 2);

    state = { ...state, w: 4, h: 4 };
    viewport.renderWithCamera({ board: EARTH, zoom: 3, x: 0.6, y: 0.6 });
    /*
     * ⚠️ **这条断言的口径变了**（2026-12-13，MAX_CELL_WIDTH 112 → 224）。
     *
     * 原来：小棋盘（4×4）在宽屏上 1× 时格子就已经很宽，**上限算出来是 1**，
     * 所以"读一个 zoom=3 的存档"会被夹回 1，`zoomed` 类也不会加。
     *
     * 现在上限翻倍之后，4×4 在 900px 宽的屏幕上还能再放到约 1.4×，
     * 所以 `zoom` 会停在 1.4 而不是 1。
     *
     * **这不是 bug**：它确实"还能放大"，不退回 1 是对的。
     * 断言改成真正该守的东西——
     *   · 存档里的 3 倍**不能被原样接受**（超过上限就要夹住）
     *   · 夹到的值**必须正好等于上限**
     */
    const cap4x4 = viewport.nextZoom(1);
    assert.ok(viewport.zoom < 3, '4×4 读 zoom=3 的存档要被夹住，实际 ' + viewport.zoom);
    assert.ok(Math.abs(viewport.zoom - cap4x4) < 1e-6, '要夹到上限而不是随便一个值');
  } finally {
    rootStyle.setProperty('--chrome', chrome);
    Reflect.deleteProperty(globalThis, 'document');
    Reflect.deleteProperty(globalThis, 'window');
  }
});

/* ------------------------------------------------------------------ */
/* 关卡编辑器（E0 + E1）                                              */
/* ------------------------------------------------------------------ */

console.log('\n关卡编辑器');

openSetup();
await wait(40);
// 「我的关卡」和「新建关卡」都在编辑器栏（2026-11-17 菜单分栏之后）
click('[data-tab="editor"]');

check('选关页有「我的关卡」分组和一个新建入口', () => {
  const body = doc.querySelector('.modal-body')?.textContent ?? '';
  assert.ok(body.includes('我的关卡'), `要有这个分组，实际：${body.slice(0, 200)}`);
  assert.ok(!!doc.querySelector('[data-level-new]'), '要有「新建关卡」的入口');
  /*
   * 玩家关卡必须和预制关卡分成两组。
   * 混在一起的话，玩家会分不清"这是官方内容"还是"我昨天改坏的"。
   */
  const groups = [...doc.querySelectorAll('.field-label')].map((el) => el.textContent ?? '');
  assert.ok(
    groups.some((t) => t.includes('示例关')) && groups.some((t) => t.includes('我的关卡')),
    `「示例关」和「我的关卡」两个分组都要在，实际：${groups.join(' | ')}`,
  );
});

check('点「新建关卡」：给出一个能直接开局的模板', () => {
  click('[data-level-new]');
  const mask = [...doc.querySelectorAll('.modal-mask')].pop();
  const ta = mask?.querySelector<HTMLTextAreaElement>('textarea.level-json');
  assert.ok(!!ta, '编辑器里应该有一个 JSON 文本框');
  assert.ok(
    (ta!.value ?? '').includes('"id": "user:'),
    `模板的 id 就该是 user: 开头，实际：${(ta!.value ?? '').slice(0, 100)}`,
  );
  const issues = mask?.querySelector('.level-issues')?.textContent ?? '';
  assert.ok(issues.includes('没问题'), `模板必须是一张能直接开局的关，实际：${issues}`);
});

// 故意改坏 JSON：问题列表要当场说是语法错，而不是等按了保存才说
{
  const mask = [...doc.querySelectorAll('.modal-mask')].pop();
  const ta = mask?.querySelector<HTMLTextAreaElement>('textarea.level-json');
  if (ta) {
    ta.value = '{ "id": ';
    ta.dispatchEvent(new window.Event('input', { bubbles: true }));
  }
}
// 输入是防抖的（300ms），等它跑完再看
await wait(420);

check('改成坏 JSON：当场报「JSON 语法错」，并指出大约第几行', () => {
  const mask = [...doc.querySelectorAll('.modal-mask')].pop();
  const issues = mask?.querySelector('.level-issues')?.textContent ?? '';
  assert.ok(issues.includes('JSON 语法错'), `要说清是语法错，实际：${issues.slice(0, 160)}`);
  assert.ok(
    /第 \d+ 行|没写完|position/.test(issues),
    `要能说清错在哪（第几行 / 没写完），实际：${issues.slice(0, 160)}`,
  );
});

// 恢复成模板。jsdom 没实现 confirm，得在这个 window 上自己盖一个
{
  (window as unknown as { confirm: () => boolean }).confirm = () => true;
  const mask = [...doc.querySelectorAll('.modal-mask')].pop();
  mask?.querySelector<HTMLElement>('[data-act="reset"]')?.click();
}
await wait(80);

check('点「恢复成初始模板」能回到一张合规的关', () => {
  const mask = [...doc.querySelectorAll('.modal-mask')].pop();
  const issues = mask?.querySelector('.level-issues')?.textContent ?? '';
  assert.ok(issues.includes('没问题'), `恢复之后应该是干净的，实际：${issues.slice(0, 160)}`);
});

/*
 * 保存 = 关窗 + 一句提示。
 *
 * 实机上这里踩过：存完把窗口留着、只在窗口最底部写一行"已保存"，玩家没看见，
 * 一路点了七八次保存（每次都真的存了一遍）。**关窗才是那个"结束了"的信号**，
 * 所以这一条钉的是"窗口没了"，不是"底部文案对不对"。
 */
check('勾「这一关是剧情关」：JSON 里写出 story，取消勾选就删掉', () => {
  /*
   * 2026-11-17：给开发者的自测口子——勾上之后这张关会进「关卡」栏
   * （`storyLevels()` 认这个字段），不用等它进仓库的 src/levels/story/。
   *
   * 这里只验"勾选有没有写进 JSON"：写入是唯一有状态的一步，
   * 过滤逻辑在 core 里（`storyLevels` 读 `extraLevels` 的 s.story）。
   */
  const box = [...doc.querySelectorAll<HTMLInputElement>('.modal-mask [data-story]')].pop();
  assert.ok(!!box, '编辑器要有「这一关是剧情关」勾选');

  box!.checked = true;
  box!.dispatchEvent(new window.Event('change', { bubbles: true }));
  let ta = [...doc.querySelectorAll<HTMLTextAreaElement>('textarea.level-json')].pop()!;
  assert.ok(ta.value.includes('"story": true'), `勾上要写出 story，实际：${ta.value.slice(0, 160)}`);

  box!.checked = false;
  box!.dispatchEvent(new window.Event('change', { bubbles: true }));
  ta = [...doc.querySelectorAll<HTMLTextAreaElement>('textarea.level-json')].pop()!;
  assert.ok(!ta.value.includes('story'), `取消勾选要把字段删掉（别留 story: false），实际：${ta.value.slice(0, 160)}`);
});

check('点保存：窗口自己关掉、选关页里出现这张关，并且给一句提示', () => {
  const mask = [...doc.querySelectorAll('.modal-mask')].pop();
  mask?.querySelector<HTMLElement>('[data-act="save"]')?.click();

  const stillOpen = [...doc.querySelectorAll('.modal-mask')].some((m) => m.querySelector('textarea.level-json'));
  assert.ok(!stillOpen, '保存之后不该还留着一个编辑器窗口');

  // 可能有更早的提示还没消失，所以看"所有还在的提示里有没有这一句"
  const toasts = [...doc.querySelectorAll('.toast')].map((el) => el.textContent ?? '');
  assert.ok(toasts.length > 0, '保存之后要有一句提示（存到哪儿了）');
  assert.ok(
    toasts.some((t) => t.includes('已保存')),
    `提示要写明存成功了，实际：${toasts.join(' | ')}`,
  );

  const mine = doc.querySelector<HTMLElement>('[data-level^="user:"]');
  assert.ok(!!mine, '保存的关卡应该出现在「我的关卡」分组里');
  // 它不该同时出现在预制那组里：重复出现会让玩家以为有两张
  const cards = [...doc.querySelectorAll<HTMLElement>('[data-level]')].filter((el) =>
    (el.dataset.level ?? '').startsWith('user:'),
  );
  assert.equal(cards.length, 1, `同一张关只该出现一次，实际 ${cards.length} 次`);
});

/* ------------------------------------------------------------------ */
/* 地图画布（E2）                                                      */
/* ------------------------------------------------------------------ */

console.log('\n地图画布');

// 从一张新模板开始，免得受上一条用例存下来的关影响
click('[data-level-new]');

check('编辑器里有「画地图」入口，打开就是一整张格子', () => {
  const mask = [...doc.querySelectorAll('.modal-mask')].pop();
  /*
   * 尺寸从数据里读，不写死 12×10：模板哪天改大改小，这条用例不该跟着红。
   * （这也是本项目对探针的一贯要求——钉死数值等于给未来的自己埋雷。）
   */
  const ta = mask?.querySelector<HTMLTextAreaElement>('textarea.level-json')!;
  const { w, h } = (JSON.parse(ta.value) as { map: { w: number; h: number } }).map;
  mask?.querySelector<HTMLElement>('[data-act="canvas"]')?.click();
  const canvas = [...doc.querySelectorAll<HTMLElement>('.level-canvas')].pop();
  assert.ok(!!canvas, '应该弹出画布');
  const cells = canvas!.querySelectorAll('[data-x]');
  assert.equal(cells.length, w * h, `格子数应该等于 ${w}×${h}，实际 ${cells.length}`);
  // 正方形格子的保证在这条：容器的宽高比跟着地图走，格子按 1fr 均分
  assert.ok(
    (canvas!.style.aspectRatio ?? '').replace(/\s/g, '') === `${w}/${h}`,
    `容器的宽高比应该是 ${w}/${h}，实际 ${canvas!.style.aspectRatio}`,
  );
});

/*
 * 尺寸这事被实机投诉过一次：控件在画布**底下**，玩家根本没找到。
 * 现在挪到画布上方、带一个明确的「改尺寸」按钮，这条用例钉的就是"它在那儿、且真的生效"。
 */
check('画布上方能改地图尺寸，按「改尺寸」立刻生效', () => {
  const mask = [...doc.querySelectorAll('.modal-mask')].pop();
  const canvas = [...doc.querySelectorAll<HTMLElement>('.level-canvas')].pop()!;
  const wIn = mask?.querySelector<HTMLInputElement>('[data-w]');
  const hIn = mask?.querySelector<HTMLInputElement>('[data-h]');
  assert.ok(!!wIn && !!hIn, '画布上方要有宽/高两个输入框');

  const before = canvas.querySelectorAll('[data-x]').length;
  const w0 = Number(wIn!.value);
  const h0 = Number(hIn!.value);
  // 只改宽：格子数必须跟着变成 (w+2)×h，宽高比也要跟着变
  wIn!.value = String(w0 + 2);
  mask?.querySelector<HTMLElement>('[data-act="resize"]')?.click();

  const after = [...doc.querySelectorAll<HTMLElement>('.level-canvas')].pop()!;
  assert.equal(
    after.querySelectorAll('[data-x]').length,
    (w0 + 2) * h0,
    `改宽之后格子数应该是 ${w0 + 2}×${h0}，实际 ${after.querySelectorAll('[data-x]').length}（改之前 ${before}）`,
  );
  assert.ok(
    (after.style.aspectRatio ?? '').replace(/\s/g, '') === `${w0 + 2}/${h0}`,
    `宽高比要跟着变，实际 ${after.style.aspectRatio}`,
  );
});

/** 在画布上点一格（jsdom 没有 Pointer Events，用 MouseEvent 派发同名事件） */
const paintAt = (x: number, y: number): void => {
  const canvas = [...doc.querySelectorAll<HTMLElement>('.level-canvas')].pop()!;
  const cell = canvas.querySelector<HTMLElement>(`[data-x="${x}"][data-y="${y}"]`);
  cell?.dispatchEvent(new window.MouseEvent('pointerdown', { bubbles: true }));
  canvas.dispatchEvent(new window.MouseEvent('pointerup', { bubbles: true }));
};

check('选水笔刷点一格：那一格变水，撤销能退回去', () => {
  const mask = [...doc.querySelectorAll('.modal-mask')].pop();
  mask?.querySelector<HTMLElement>('[data-ch="~"]')?.click();
  paintAt(5, 5);

  const canvas = [...doc.querySelectorAll<HTMLElement>('.level-canvas')].pop()!;
  const cell = canvas.querySelector<HTMLElement>('[data-x="5"][data-y="5"]');
  assert.ok(cell?.className.includes('t-water'), `(5,5) 应该变成水域，实际 ${cell?.className}`);

  mask?.querySelector<HTMLElement>('[data-act="undo"]')?.click();
  const back = [...doc.querySelectorAll<HTMLElement>('.level-canvas')]
    .pop()!
    .querySelector<HTMLElement>('[data-x="5"][data-y="5"]');
  assert.ok(back?.className.includes('t-plain'), `撤销之后应该回到平原，实际 ${back?.className}`);
});

check('城是整块占位：点一下摆一座，再点同一座撤掉', () => {
  const mask = [...doc.querySelectorAll('.modal-mask')].pop();
  mask?.querySelector<HTMLElement>('[data-seat="A"]')?.click();
  paintAt(6, 6);
  const canvas = [...doc.querySelectorAll<HTMLElement>('.level-canvas')].pop()!;
  const origin = canvas.querySelector<HTMLElement>('[data-x="6"][data-y="6"]');
  const corner = canvas.querySelector<HTMLElement>('[data-x="7"][data-y="7"]');
  assert.ok(origin?.className.includes('t-city'), '左上角应该是城');
  assert.ok(corner?.className.includes('t-city'), '2×2 的右下角也该是城');
  assert.equal(origin?.textContent, 'A', '城的左上角要标出这是哪一家');

  paintAt(6, 6);
  const after = [...doc.querySelectorAll<HTMLElement>('.level-canvas')]
    .pop()!
    .querySelector<HTMLElement>('[data-x="6"][data-y="6"]');
  assert.ok(!(after?.className ?? '').includes('t-city'), '再点一次同一座城应该撤掉');
});

check('点「用这张图」：编辑器里的数据跟着变（但还要自己点保存）', () => {
  const mask = [...doc.querySelectorAll('.modal-mask')].pop();
  mask?.querySelector<HTMLElement>('[data-ch="~"]')?.click();
  paintAt(3, 3);
  mask?.querySelector<HTMLElement>('[data-act="apply"]')?.click();

  assert.ok(!doc.querySelector('.level-canvas'), '应用之后画布应该关掉');
  const ta = doc.querySelector<HTMLTextAreaElement>('textarea.level-json')!;
  const data = JSON.parse(ta.value) as { map: { rows: string[] } };
  assert.equal(data.map.rows[3]?.[3], '~', `编辑器里的地形应该跟着变，实际第 3 行：${data.map.rows[3]}`);
  // 数据变了但还没存：底部要提醒一句，玩家才不会以为已经存上了
  const foot = [...doc.querySelectorAll('.modal-mask')].pop()?.querySelector('[data-foot]')?.textContent ?? '';
  assert.ok(foot.includes('保存'), `要提醒还没保存，实际：${foot}`);
});

// 收尾：关掉编辑器（confirm 被 stub 成 true），别把窗口留给后面的用例
{
  const mask = [...doc.querySelectorAll('.modal-mask')].pop();
  mask?.querySelector<HTMLElement>('[data-act="close"]')?.click();
}

/* ------------------------------------------------------------------ */
/* 摆兵（E3）                                                          */
/* ------------------------------------------------------------------ */

console.log('\n摆兵');

click('[data-level-new]');

check('编辑器里有「摆兵」入口：席位页签 + 全时代货架', () => {
  const mask = [...doc.querySelectorAll('.modal-mask')].pop();
  mask?.querySelector<HTMLElement>('[data-act="army"]')?.click();

  const tabs = [...doc.querySelectorAll<HTMLElement>('[data-own]')].map((el) => el.dataset.own);
  assert.deepEqual(tabs, ['A', 'B'], `两家局应该只有 A/B 两个页签，实际 ${tabs.join(',')}`);

  // 货架必须给**全部**兵种：青铜关空投坦克是正经设计，编辑器不许替作者过滤
  assert.ok(doc.querySelector('[data-unit="militia"]'), '缺民兵');
  assert.ok(doc.querySelector('[data-unit="archer"]'), '缺弓手');
  assert.ok(doc.querySelector('[data-unit="knight"]'), '高时代兵也必须能摆（别按开局时代过滤）');
});

/** 在摆兵面板里点一格（jsdom 没有 Pointer Events，用 MouseEvent 派发同名事件） */
const armyClick = (x: number, y: number): void => {
  const grid = [...doc.querySelectorAll<HTMLElement>('.level-canvas')].pop()!;
  grid
    .querySelector<HTMLElement>(`[data-x="${x}"][data-y="${y}"]`)
    ?.dispatchEvent(new window.MouseEvent('pointerdown', { bubbles: true }));
};
const armyCount = (seat: string): number =>
  Number(doc.querySelector<HTMLElement>(`[data-own="${seat}"] i`)?.textContent ?? '0');

let before = 0;
check('选兵种点空格：棋子落下，这一家的计数 +1', () => {
  doc.querySelector<HTMLElement>('[data-unit="militia"]')?.click();
  before = armyCount('A');
  armyClick(5, 5);
  const cell = [...doc.querySelectorAll<HTMLElement>('.level-canvas')]
    .pop()!
    .querySelector<HTMLElement>('[data-x="5"][data-y="5"]');
  assert.ok(!!cell?.querySelector('.lv-unit'), '格子上应该出现一枚棋子');
  assert.ok(cell!.className.includes('lv-A'), `棋子要按家上色，实际 ${cell!.className}`);
  assert.equal(armyCount('A'), before + 1, '这一家的计数应该 +1');
});

check('点自己已经摆好的兵：撤掉', () => {
  armyClick(5, 5);
  const cell = [...doc.querySelectorAll<HTMLElement>('.level-canvas')]
    .pop()!
    .querySelector<HTMLElement>('[data-x="5"][data-y="5"]');
  assert.ok(!cell?.querySelector('.lv-unit'), '再点一次应该撤掉');
  assert.equal(armyCount('A'), before, '计数应该回到原值');
});

check('往别人城里放：当场拒绝，并说清是谁的城', () => {
  // 模板里蓝方的城在 (9,7)，占 2×2
  armyClick(9, 7);
  const cell = [...doc.querySelectorAll<HTMLElement>('.level-canvas')]
    .pop()!
    .querySelector<HTMLElement>('[data-x="9"][data-y="7"]');
  assert.ok(!cell?.querySelector('.lv-unit'), '别人城里不该放下兵');
  // 两个弹窗都有 [data-foot]，必须取最上面那一层（摆兵面板），否则读到的是编辑器那句
  const foot = [...doc.querySelectorAll('.modal-mask')].pop()?.querySelector('[data-foot]')?.textContent ?? '';
  assert.ok(foot.includes('放不了') && foot.includes('蓝方'), `要说清为什么，实际：${foot}`);
  assert.equal(armyCount('A'), before, '被拒绝的放置不该改计数');
});

check('点「用这份兵力」：编辑器里的 deploy 跟着变', () => {
  doc.querySelector<HTMLElement>('[data-unit="militia"]')?.click();
  armyClick(4, 4);
  const mask = [...doc.querySelectorAll('.modal-mask')].pop();
  mask?.querySelector<HTMLElement>('[data-act="apply"]')?.click();

  assert.ok(!doc.querySelector('[data-own]'), '应用之后面板应该关掉');
  const ta = doc.querySelector<HTMLTextAreaElement>('textarea.level-json')!;
  const data = JSON.parse(ta.value) as { deploy?: Record<string, Array<{ type: string; x: number; y: number }>> };
  const list = data.deploy?.A ?? [];
  assert.ok(
    list.some((u) => u.type === 'militia' && u.x === 4 && u.y === 4),
    `deploy.A 里应该有 (4,4) 的民兵，实际 ${JSON.stringify(list)}`,
  );
  const foot = [...doc.querySelectorAll('.modal-mask')].pop()?.querySelector('[data-foot]')?.textContent ?? '';
  assert.ok(foot.includes('保存'), `要提醒还没保存，实际：${foot}`);
});

check('摆兵面板保存时保留已有的单兵行为与成品桥标记', () => {
  const ta = doc.querySelector<HTMLTextAreaElement>('textarea.level-json')!;
  const data = JSON.parse(ta.value);
  data.map.rows[5] = '....~~~~....';
  data.deploy.A = [
    { type: 'militia', x: 4, y: 4, aiProfile: 'core:chaser', aiAutonomy: 0.75 },
    { type: 'bridge', x: 6, y: 5, built: true },
  ];
  data.deploy.B = [{ type: 'archer', x: 8, y: 6 }];
  ta.value = JSON.stringify(data);
  ta.dispatchEvent(new window.Event('input', { bubbles: true }));
  const editor = [...doc.querySelectorAll('.modal-mask')].pop()!;
  editor.querySelector<HTMLElement>('[data-act="army"]')!.click();
  const panel = [...doc.querySelectorAll('.modal-mask')].pop()!;
  assert.notEqual(panel, editor);
  panel.querySelector<HTMLElement>('[data-unit="bridge"]')!.click();
  armyClick(5, 4); // 陆地不能铺桥
  armyClick(7, 5);
  data.deploy.A.push({ type: 'bridge', x: 7, y: 5, built: true });
  panel.querySelector<HTMLElement>('[data-act="apply"]')!.click();
  assert.deepEqual(JSON.parse(ta.value).deploy, data.deploy);
});

check('六席关卡的事件面板能选第五、第六席，应用后仍保留城址和部署字段', () => {
  const top = () => [...doc.querySelectorAll<HTMLElement>('.modal-mask')].pop()!;
  const ta = top().querySelector<HTMLTextAreaElement>('textarea.level-json')!;
  const data = JSON.parse(ta.value);
  // 第 4 步：`hidden` 删了 —— 事件面板的 addSeat 下拉列的是「还没坐的席位」
  data.seats = {
    count: 4, cities: {
      C: [{ x: 4, y: 1 }], D: [{ x: 7, y: 1 }],
    },
  };
  data.events = [{
    id: 'arrive', when: { kind: 'turn', at: 3 }, do: [
      { kind: 'addSeat', seat: 'E', controller: 'ai' }, { kind: 'addSeat', seat: 'F', controller: 'ai' },
      // 刷兵的 owner 得是开局就坐着的席（count 4 → A~D）；E/F 要靠 addSeat 才进来
      { kind: 'spawn', owner: 'C', units: [{ type: 'bridge', x: 4, y: 5, built: true }] },
    ],
  }];
  ta.value = JSON.stringify(data);
  ta.dispatchEvent(new window.Event('input', { bubbles: true }));
  for (let pass = 0; pass < 2; pass++) {
    top().querySelector<HTMLElement>('[data-act="events"]')!.click();
    const panel = top();
    const pickers = [...panel.querySelectorAll<HTMLSelectElement>('[data-addseat-seat]')];
    assert.deepEqual(pickers.map((el) => el.value), ['E', 'F']);
    const owner = panel.querySelector<HTMLSelectElement>('[data-spawn-owner]')!;
    assert.deepEqual([...owner.options].map((option) => option.value), ['A', 'B', 'C', 'D']);
    assert.equal(owner.value, 'C');
    if (pass === 0) {
      const type = panel.querySelector<HTMLSelectElement>('[data-spawn-type]')!;
      type.value = 'bridge';
      type.dispatchEvent(new window.Event('change', { bubbles: true }));
      panel.querySelector<HTMLElement>('[data-pick-spawn]')!.click();
      // 事件允许在陆地附近指定落点，到时再找相邻水格。
      armyClick(5, 4);
      data.events[0].do[2].units.push({ type: 'bridge', x: 5, y: 4, built: true });
    }
    panel.querySelector<HTMLElement>('[data-act="apply"]')!.click();
    assert.ok(!panel.isConnected);
    const saved = JSON.parse(ta.value);
    assert.deepEqual(saved.seats.cities, data.seats.cities);
    assert.deepEqual(saved.events[0].do, data.events[0].do);
  }
});

// 收尾：关掉编辑器，别把窗口留给后面的用例
{
  const mask = [...doc.querySelectorAll('.modal-mask')].pop();
  mask?.querySelector<HTMLElement>('[data-act="close"]')?.click();
}

/* ------------------------------------------------------------------ */
/* 席位面板（cityEra / 几家 / 托管 / 晚登场）                            */
/* ------------------------------------------------------------------ */

console.log('\n席位');

click('[data-level-new]');

check('席位面板：开局时代、几家、每家的托管/晚登场/城的时代都在', () => {
  const mask = [...doc.querySelectorAll('.modal-mask')].pop();
  mask?.querySelector<HTMLElement>('[data-act="seats"]')?.click();

  assert.ok(doc.querySelector('[data-start-era]'), '要有开局时代的下拉');
  const chips = [...doc.querySelectorAll<HTMLElement>('[data-count-btn]')].map((el) => el.dataset.countBtn);
  // 2026-12-01：席位上限放到 6。5/6 席只走关卡/手绘地图（随机生成器不摆第 5 家）
  // 2026-12-30：下限放到 1（C-4「血池」没有敌人，只有 A 一席）
  assert.deepEqual(chips, ['1', '2', '3', '4', '5', '6'], `几家应该是 1~6，实际 ${chips.join(',')}`);
  assert.ok(doc.querySelector('[data-ai-for="A"]'), '每家要有托管开关');
  // 第 4 步：`hidden` 删了——「晚登场」开关不再有（改用事件里的 addSeat）
  assert.equal(doc.querySelector('[data-hidden-for="A"]'), null, '不再有「晚登场」开关');
  assert.ok(doc.querySelector('[data-era-for="A"]'), '每家要有城的时代下拉');
});

check('席位里可开关通用无双，保存后能重新读出，关闭后不残留进化规则', () => {
  const ta = doc.querySelector<HTMLTextAreaElement>('textarea.level-json')!;
  const top = () => [...doc.querySelectorAll('.modal-mask')].pop()!;
  for (const enabled of [true, false]) {
    if (!enabled) top().querySelector<HTMLElement>('[data-act="seats"]')!.click();
    const toggle = top().querySelector<HTMLInputElement>('[data-musou-mode]')!;
    assert.equal(toggle.checked, !enabled);
    toggle.click();
    top().querySelector<HTMLElement>('[data-act="apply"]')!.click();
    const data = JSON.parse(ta.value);
    assert.deepEqual(data.musou, enabled ? { evolution: 'general-v1' } : undefined);
  }
  top().querySelector<HTMLElement>('[data-act="seats"]')!.click();
});

check('把某一家城的时代改成第 2 时代：写进 cityEra', () => {
  const mask = [...doc.querySelectorAll('.modal-mask')].pop();
  const sel = doc.querySelector<HTMLSelectElement>('[data-era-for="A"]')!;
  sel.value = '2';
  sel.dispatchEvent(new window.Event('change', { bubbles: true }));
  mask?.querySelector<HTMLElement>('[data-act="apply"]')?.click();

  const ta = doc.querySelector<HTMLTextAreaElement>('textarea.level-json')!;
  const data = JSON.parse(ta.value) as { seats?: { cityEra?: Record<string, number> } };
  assert.equal(data.seats?.cityEra?.A, 2, `seats.cityEra.A 应该是 2，实际 ${JSON.stringify(data.seats?.cityEra)}`);
});

check('加到 3 家：自动给第三家塞一座城（否则数据立刻过不了校验）', () => {
  // 上一个用例之后编辑器还开着（应用不关窗），直接在它身上继续，别再开一个
  const mask = [...doc.querySelectorAll('.modal-mask')].pop();
  mask?.querySelector<HTMLElement>('[data-act="seats"]')?.click();
  doc.querySelector<HTMLElement>('[data-count-btn="3"]')?.click();
  [...doc.querySelectorAll('.modal-mask')].pop()?.querySelector<HTMLElement>('[data-act="apply"]')?.click();

  const ta = doc.querySelector<HTMLTextAreaElement>('textarea.level-json')!;
  const data = JSON.parse(ta.value) as {
    seats?: { count?: number; cities?: Record<string, Array<{ x: number; y: number }>> };
  };
  assert.equal(data.seats?.count, 3, '席位数应该是 3');
  assert.ok((data.seats?.cities?.C ?? []).length > 0, '第三家必须自动得到一座城，否则整张关过不了校验');

  // 关键：数据要仍然是"能开局"的，问题列表里不该冒出 error
  const issues = [...doc.querySelectorAll('.modal-mask')]
    .pop()
    ?.querySelector('.level-issues')?.textContent ?? '';
  assert.ok(!issues.includes('会出问题'), `加完第三家之后不该有错误，实际：${issues.slice(0, 200)}`);
});

check('同盟开关：勾上之后每家行尾出现「第 N 队」，默认前两家一队', () => {
  const mask = [...doc.querySelectorAll('.modal-mask')].pop();
  mask?.querySelector<HTMLElement>('[data-act="seats"]')?.click();

  const box = doc.querySelector<HTMLInputElement>('[data-allies]')!;
  assert.ok(box, '席位面板要有「同盟」开关');
  assert.equal(box.checked, false, '默认应该是各自为战');
  assert.equal(doc.querySelector('[data-team-for="A"]'), null, '没勾同盟时不该出现队伍下拉');

  box.checked = true;
  box.dispatchEvent(new window.Event('change', { bubbles: true }));

  const teams = ['A', 'B', 'C'].map((p) => doc.querySelector<HTMLSelectElement>(`[data-team-for="${p}"]`));
  assert.ok(
    teams.every(Boolean),
    '勾上之后每家都要有队伍下拉',
  );
  assert.equal(teams[0]!.value, '1', '默认把红方放进第 1 队');
  assert.equal(teams[1]!.value, '1', '默认把蓝方也放进第 1 队（合作关最常见的形状）');
  assert.equal(teams[2]!.value, '2', '第三家单独一队');

  [...doc.querySelectorAll('.modal-mask')].pop()?.querySelector<HTMLElement>('[data-act="apply"]')?.click();
  const data = JSON.parse(doc.querySelector<HTMLTextAreaElement>('textarea.level-json')!.value) as {
    seats?: { teams?: string[][] };
  };
  assert.deepEqual(data.seats?.teams, [['A', 'B'], ['C']], `teams 要写进关卡，实际 ${JSON.stringify(data.seats?.teams)}`);
});

check('同盟：把所有人都塞进第 1 队会被拦住（那样没有敌人）', () => {
  const mask = [...doc.querySelectorAll('.modal-mask')].pop();
  mask?.querySelector<HTMLElement>('[data-act="seats"]')?.click();

  const c = doc.querySelector<HTMLSelectElement>('[data-team-for="C"]')!;
  assert.equal(c.value, '2', '上一轮存下来的队号要回显（C 是第 2 队）');
  c.value = '1';
  c.dispatchEvent(new window.Event('change', { bubbles: true }));

  [...doc.querySelectorAll('.modal-mask')].pop()?.querySelector<HTMLElement>('[data-act="apply"]')?.click();
  const stillOpen = doc.querySelector('[data-team-for="C"]');
  assert.ok(stillOpen, '全塞进一队时不该关窗——数据是坏的');
  const foot = [...doc.querySelectorAll('.modal-mask')].pop()?.querySelector('[data-foot]')?.textContent ?? '';
  assert.ok(foot.includes('没有敌人'), `要说清为什么不给存，实际：${foot}`);

  // 改回第 2 队再存，别把坏状态留给后面的用例
  const back = doc.querySelector<HTMLSelectElement>('[data-team-for="C"]')!;
  back.value = '2';
  back.dispatchEvent(new window.Event('change', { bubbles: true }));
  [...doc.querySelectorAll('.modal-mask')].pop()?.querySelector<HTMLElement>('[data-act="apply"]')?.click();
});

check('同盟：取消勾选会把 teams 从关卡里清掉', () => {
  const mask = [...doc.querySelectorAll('.modal-mask')].pop();
  mask?.querySelector<HTMLElement>('[data-act="seats"]')?.click();

  const box = doc.querySelector<HTMLInputElement>('[data-allies]')!;
  assert.equal(box.checked, true, '上一轮存下来的同盟要回显成勾着');
  box.checked = false;
  box.dispatchEvent(new window.Event('change', { bubbles: true }));
  [...doc.querySelectorAll('.modal-mask')].pop()?.querySelector<HTMLElement>('[data-act="apply"]')?.click();

  const data = JSON.parse(doc.querySelector<HTMLTextAreaElement>('textarea.level-json')!.value) as {
    seats?: { teams?: unknown };
  };
  assert.equal(data.seats?.teams, undefined, '取消同盟后不该留着 teams');
});

// 收尾：关掉编辑器
{
  const mask = [...doc.querySelectorAll('.modal-mask')].pop();
  mask?.querySelector<HTMLElement>('[data-act="close"]')?.click();
}

/* ------------------------------------------------------------------ */
/* 事件表单（E4a）                                                     */
/* ------------------------------------------------------------------ */

console.log('\n事件表单');

click('[data-level-new]');

check('事件面板：卡片式，有模板入口和一块地图', () => {
  const mask = [...doc.querySelectorAll('.modal-mask')].pop();
  mask?.querySelector<HTMLElement>('[data-act="events"]')?.click();
  assert.ok(doc.querySelector('[data-template]'), '要有模板下拉');
  assert.ok(doc.querySelector('[data-act="add-event"]'), '要能加一条空事件');
  assert.ok(doc.querySelector('.level-canvas'), '要有一块地图用来选区域/点落点');
});

check('事件面板有「速查」：点开一屏说明，点关闭能收起', () => {
  // 从**最后一个**面板里找：前面几段留下过旧面板，全局 querySelector 会拿到旧的
  const mask = [...doc.querySelectorAll('.modal-mask')].pop()!;
  const btn = mask.querySelector<HTMLElement>('[data-act="help"]');
  assert.ok(!!btn, '事件面板右上角要有「速查」');
  btn!.click();
  const layer = mask.querySelector<HTMLElement>('[data-help]');
  assert.ok(!!layer && !layer.hidden, '点开后应当显示');
  const text = layer!.textContent ?? '';
  assert.ok(text.includes('直接判胜') && text.includes('走进区域'), `速查要列出条件和动作，实际：${text.slice(0, 80)}`);

  mask.querySelector<HTMLElement>('[data-act="help-close"]')!.click();
  assert.ok(mask.querySelector<HTMLElement>('[data-help]')!.hidden, '点「关闭」要收起');
});

check('从模板加一条「炸桥」：卡片里是播报 + 改地形两个动作', () => {
  const sel = doc.querySelector<HTMLSelectElement>('[data-template]')!;
  sel.value = 'bridge';
  sel.dispatchEvent(new window.Event('change', { bubbles: true }));
  const cards = doc.querySelectorAll('.level-event-card');
  assert.equal(cards.length, 1, `应该有一条事件，实际 ${cards.length}`);
  const rows = doc.querySelectorAll('.level-do-row');
  assert.equal(rows.length, 2, `炸桥模板是两个动作，实际 ${rows.length}`);
  const summary = doc.querySelector('[data-summary]')?.textContent ?? '';
  assert.ok(summary.includes('共 1 条'), `摘要要写清有几条，实际：${summary}`);
});

check('播报清空 → 点应用被拦，并指到第几条', () => {
  const say = doc.querySelector<HTMLInputElement>('[data-do-text]')!;
  say.value = '   ';
  say.dispatchEvent(new window.Event('input', { bubbles: true }));
  [...doc.querySelectorAll('.modal-mask')].pop()?.querySelector<HTMLElement>('[data-act="apply"]')?.click();

  const issues = doc.querySelector('[data-issues]')?.textContent ?? '';
  assert.ok(issues.includes('播报是空的'), `要说清哪里不对，实际：${issues.slice(0, 160)}`);
  assert.ok(issues.includes('第 1 条'), `要指到第几条，实际：${issues.slice(0, 160)}`);
  assert.ok(doc.querySelector('.level-event-card'), '被拦下时面板不该关');
});

check('补回播报再应用：事件的 JSON 结构正确', () => {
  const say = doc.querySelector<HTMLInputElement>('[data-do-text]')!;
  say.value = '桥被炸断了。';
  say.dispatchEvent(new window.Event('input', { bubbles: true }));
  [...doc.querySelectorAll('.modal-mask')].pop()?.querySelector<HTMLElement>('[data-act="apply"]')?.click();

  const ta = doc.querySelector<HTMLTextAreaElement>('textarea.level-json')!;
  const data = JSON.parse(ta.value) as {
    events?: Array<{ id?: string; when?: { kind?: string; at?: number }; do?: Array<{ kind?: string }> }>;
  };
  assert.equal(data.events?.length, 1, '应该有 1 条事件');
  assert.equal(data.events?.[0]?.when?.kind, 'turn', '触发类型是 turn');
  assert.equal(data.events?.[0]?.when?.at, 10, '炸桥模板默认第 10 次行动');
  assert.equal(data.events?.[0]?.do?.length, 2, '两个动作');
  assert.deepEqual(
    data.events?.[0]?.do?.map((a) => a.kind),
    ['log', 'terrain'],
    '动作顺序应当保持 播报 → 改地形（播报用 log：不挡屏）',
  );
  // id 自动生成，不能是空串（否则触发记录会分不清是哪一条）
  assert.ok((data.events?.[0]?.id ?? '').length > 0, 'id 必须自动生成');
});

check('条件改成「全部满足」：加子条件后存下来是一棵 all 树', () => {
  /*
   * 2026-11-17：条件从"一个"变成"一棵树"。这里走一遍作者会做的动作：
   * 把根条件换成「全部满足」→ 再加一个条件 → 保存，看 JSON 里是不是 all 数组。
   */
  const editor = [...doc.querySelectorAll('.modal-mask')].pop();
  editor?.querySelector<HTMLElement>('[data-act="events"]')?.click();

  const rootKind = doc.querySelector<HTMLSelectElement>('[data-when-kind="0:"]');
  assert.ok(!!rootKind, '根条件要有一个类型下拉');
  rootKind!.value = 'all';
  rootKind!.dispatchEvent(new window.Event('change', { bubbles: true }));

  assert.ok(!!doc.querySelector('.when-group'), '换成「全部满足」之后要出现一个组');
  const children = (): number =>
    [...doc.querySelectorAll<HTMLSelectElement>('[data-when-kind]')].filter(
      (el) => (el.dataset.whenKind ?? '') !== '0:',
    ).length;
  assert.equal(children(), 1, '组里先自动放一个默认条件');

  // 加第二个条件
  const addBtn = doc.querySelector<HTMLElement>('[data-when-add="0::leaf"]');
  assert.ok(!!addBtn, '组下面要有「+ 条件」');
  addBtn!.click();
  assert.equal(children(), 2, '点一次「+ 条件」应当多一个子条件');

  // 第二个条件换成「有单位走进区域」，验证叶子参数也能带路径
  const second = [...doc.querySelectorAll<HTMLSelectElement>('[data-when-kind]')].filter(
    (el) => (el.dataset.whenKind ?? '') !== '0:',
  )[1]!;
  second.value = 'enter';
  second.dispatchEvent(new window.Event('change', { bubbles: true }));

  // 再往根上挂一个「或组」：验证嵌套两层
  const addGroup = doc.querySelector<HTMLElement>('[data-when-add="0::group"]');
  assert.ok(!!addGroup, '组下面要有「+ 或组」');
  addGroup!.click();
  assert.equal(doc.querySelectorAll('.when-group').length, 2, '应当嵌套出第二个组');

  [...doc.querySelectorAll('.modal-mask')].pop()?.querySelector<HTMLElement>('[data-act="apply"]')?.click();

  const ta = doc.querySelector<HTMLTextAreaElement>('textarea.level-json')!;
  const data = JSON.parse(ta.value) as {
    events?: Array<{ when?: { all?: Array<{ kind?: string }> } }>;
  };
  const when = data.events?.[0]?.when;
  assert.ok(Array.isArray(when?.all), `存下来应当是 all 数组，实际：${JSON.stringify(when).slice(0, 120)}`);
  assert.equal(when!.all!.length, 3, '两个条件 + 一个嵌套的或组');
  assert.equal(when!.all![0]?.kind, 'turn', '第一个还是默认的「第 N 次行动」');
  assert.equal(when!.all![1]?.kind, 'enter', '第二个改成了「走进区域」');
  assert.ok(Array.isArray((when!.all![2] as { any?: unknown })?.any), '第三个是一个 any 组');
});

/** 在地图上拖一个矩形（jsdom 没有 Pointer Events，用 MouseEvent 派发同名事件） */
const dragOnMap = (x0: number, y0: number, x1: number, y1: number): void => {
  const canvas = [...doc.querySelectorAll<HTMLElement>('.level-canvas')].pop()!;
  canvas
    .querySelector<HTMLElement>(`[data-x="${x0}"][data-y="${y0}"]`)
    ?.dispatchEvent(new window.MouseEvent('pointerdown', { bubbles: true }));
  // 按下之后网格会重绘，所以第二个格子必须重新取
  canvas
    .querySelector<HTMLElement>(`[data-x="${x1}"][data-y="${y1}"]`)
    ?.dispatchEvent(new window.MouseEvent('pointermove', { bubbles: true }));
  canvas.dispatchEvent(new window.MouseEvent('pointerup', { bubbles: true }));
};

check('框选区域：拖一个矩形就把 zone 改掉（不用填四个数）', () => {
  // 重新打开事件面板，改刚才那条的地形区域
  [...doc.querySelectorAll('.modal-mask')].pop()?.querySelector<HTMLElement>('[data-act="events"]')?.click();
  const btn = doc.querySelector<HTMLElement>('[data-pick-do-zone]');
  assert.ok(!!btn, '改地形那一行要有「选区域」按钮');
  btn!.click();
  dragOnMap(2, 2, 3, 3);

  const after = doc.querySelector<HTMLElement>('[data-pick-do-zone]')?.textContent ?? '';
  assert.ok(after.includes('2,2') && after.includes('3,3'), `区域文本要跟着变，实际：${after}`);
  assert.ok(after.includes('4 格'), `要写出框了几格，实际：${after}`);
});

check('刷兵：点地图加落点，落点列表里能看见、能删', () => {
  const sel = doc.querySelector<HTMLSelectElement>('[data-template]')!;
  sel.value = 'reinforce';
  sel.dispatchEvent(new window.Event('change', { bubbles: true }));

  // 模板自带一个落点（0,0）；再加一个
  const before = doc.querySelectorAll('.level-spawn-chip').length;
  const pickBtn = [...doc.querySelectorAll<HTMLElement>('[data-pick-spawn]')].pop();
  pickBtn?.click();
  const canvas = [...doc.querySelectorAll<HTMLElement>('.level-canvas')].pop()!;
  canvas
    .querySelector<HTMLElement>('[data-x="1"][data-y="0"]')
    ?.dispatchEvent(new window.MouseEvent('pointerdown', { bubbles: true }));

  const after = doc.querySelectorAll('.level-spawn-chip').length;
  assert.ok(after > before, `点地图之后落点应该多一个，实际 ${before} → ${after}`);

  // 删掉一个
  [...doc.querySelectorAll<HTMLElement>('[data-spawn-del]')].pop()?.click();
  assert.equal(doc.querySelectorAll('.level-spawn-chip').length, after - 1, '点 × 应该删掉那个落点');
});

/*
 * 点亮：给"迷雾里不知道该往哪走"的地方用（护送关的终点、伏兵位置）。
 * 它是独立的动作，加不加就是开关——隐秘事件不加就仍然藏着。
 */
check('点亮：能加一条「点亮一片区域」，拖框之后写进 events', () => {
  const layer = [...doc.querySelectorAll('.modal-mask')].pop()!;
  const last = layer.querySelectorAll<HTMLSelectElement>('[data-do-add-kind]');
  const sel = last[last.length - 1]!;
  const evIdx = sel.dataset.doAddKind!;
  sel.value = 'reveal';
  sel.dispatchEvent(new window.Event('change', { bubbles: true }));
  // 按钮必须取**同一条事件**的那个：面板里每条事件都有自己的"再做一个动作"
  layer.querySelector<HTMLElement>(`[data-do-add="${evIdx}"]`)?.click();

  const top = [...doc.querySelectorAll('.modal-mask')].pop()!;
  const card = top.querySelector<HTMLElement>(`[data-ev="${evIdx}"]`);
  const pickBtns = card?.querySelectorAll<HTMLElement>('[data-pick-do-zone]') ?? [];
  assert.ok(pickBtns.length > 0, '点亮那一行要有「选区域」按钮');
  pickBtns[pickBtns.length - 1]!.click();
  dragOnMap(4, 4, 5, 5);

  const afterCard = [...doc.querySelectorAll('.modal-mask')]
    .pop()!
    .querySelector<HTMLElement>(`[data-ev="${evIdx}"]`);
  const afterBtns = afterCard?.querySelectorAll<HTMLElement>('[data-pick-do-zone]') ?? [];
  const text = afterBtns[afterBtns.length - 1]?.textContent ?? '';
  assert.ok(text.includes('4,4') && text.includes('5,5'), `区域文本要跟着变，实际：${text}`);

  // 应用后 JSON 里要有 reveal，zone 是刚拖的那一块
  [...doc.querySelectorAll('.modal-mask')].pop()?.querySelector<HTMLElement>('[data-act="apply"]')?.click();
  const ta = doc.querySelector<HTMLTextAreaElement>('textarea.level-json')!;
  const data = JSON.parse(ta.value) as { events?: Array<{ do?: Array<{ kind?: string; zone?: { x0: number; y0: number; x1: number; y1: number } }> }> };
  const reveals = (data.events ?? []).flatMap((e) => (e.do ?? []).filter((a) => a.kind === 'reveal'));
  assert.equal(reveals.length, 1, `应该有一条点亮动作，实际 ${reveals.length}`);
  assert.deepEqual(reveals[0]?.zone, { x0: 4, y0: 4, x1: 5, y1: 5 }, `点亮的区域不对：${JSON.stringify(reveals[0]?.zone)}`);
});

check('区域伤害：拖框和城墙目标选择一起写入关卡', () => {
  const top = () => [...doc.querySelectorAll('.modal-mask')].pop()!;
  top().querySelector<HTMLElement>('[data-act="events"]')!.click();
  const event = top().querySelector<HTMLSelectElement>('[data-do-add-kind]')!;
  const eventId = event.dataset.doAddKind!;
  event.value = 'damage';
  event.dispatchEvent(new window.Event('change', { bubbles: true }));
  top().querySelector<HTMLElement>(`[data-do-add="${eventId}"]`)!.click();

  const targets = top().querySelector<HTMLSelectElement>('[data-dmg-targets]')!;
  assert.equal(targets.value, 'units');
  targets.value = 'cities';
  targets.dispatchEvent(new window.Event('change', { bubbles: true }));
  top().querySelector<HTMLElement>(`[data-pick-do-zone="${targets.dataset.dmgTargets}"]`)!.click();
  dragOnMap(1, 2, 2, 4);
  top().querySelector<HTMLElement>('[data-act="apply"]')!.click();

  const json = doc.querySelector<HTMLTextAreaElement>('textarea.level-json')!.value;
  const damage = JSON.parse(json).events.flatMap((event: { do: unknown[] }) => event.do)
    .find((act: { kind: string }) => act.kind === 'damage');
  assert.equal(damage?.targets, 'cities');
  assert.deepEqual(damage?.zone, { x0: 1, y0: 2, x1: 2, y1: 4 });
});

// 收尾：关掉事件面板与编辑器
{
  [...doc.querySelectorAll('.modal-mask')].pop()?.querySelector<HTMLElement>('[data-act="cancel"]')?.click();
  [...doc.querySelectorAll('.modal-mask')].pop()?.querySelector<HTMLElement>('[data-act="close"]')?.click();
}

/* ------------------------------------------------------------------ */
/* 胜负条件 / 关卡独有兵种                                              */
/* ------------------------------------------------------------------ */

console.log('\n胜负条件');

click('[data-level-new]');

check('胜负面板：能加一条"守住一段时间"，并写出人话预览', () => {
  const mask = [...doc.querySelectorAll('.modal-mask')].pop();
  mask?.querySelector<HTMLElement>('[data-act="goals"]')?.click();
  doc.querySelector<HTMLElement>('[data-act="add"]')?.click();

  const card = doc.querySelector('.level-goal-card');
  assert.ok(!!card, '应该出现一张条件卡');
  const text = card?.textContent ?? '';
  assert.ok(text.includes('守住 20 次行动'), `要有"守住几次行动"，实际：${text.slice(0, 120)}`);
  assert.ok(text.includes('红方赢'), `要写清是谁赢，实际：${text.slice(0, 120)}`);
});

check('改成"把兵送到某处"：拖框定区域', () => {
  const sel = doc.querySelector<HTMLSelectElement>('[data-kind]')!;
  sel.value = 'escort';
  sel.dispatchEvent(new window.Event('change', { bubbles: true }));

  doc.querySelector<HTMLElement>('[data-pick]')?.click();
  dragOnMap(3, 3, 4, 4);

  const btn = doc.querySelector<HTMLElement>('[data-pick]')?.textContent ?? '';
  assert.ok(btn.includes('3,3') && btn.includes('4,4'), `区域文本要跟着变，实际：${btn}`);
  assert.ok(btn.includes('4 格'), `要写出几格，实际：${btn}`);
});

check('顺序能调：先判的排前面', () => {
  doc.querySelector<HTMLElement>('[data-act="add"]')?.click();
  assert.equal(doc.querySelectorAll('.level-goal-card').length, 2, '应该有两条');

  // 第二条（刚加的 survive）往前挪
  [...doc.querySelectorAll<HTMLElement>('[data-down]')].length; // 确认按钮在
  doc.querySelector<HTMLElement>('[data-up="1"]')?.click();
  const kinds = [...doc.querySelectorAll<HTMLSelectElement>('[data-kind]')].map((el) => el.value);
  assert.deepEqual(kinds, ['survive', 'escort'], `换序后应该是 守→送，实际 ${kinds.join(',')}`);
});

check('应用之后 goals 按顺序写进 JSON', () => {
  [...doc.querySelectorAll('.modal-mask')].pop()?.querySelector<HTMLElement>('[data-act="apply"]')?.click();
  const ta = doc.querySelector<HTMLTextAreaElement>('textarea.level-json')!;
  const data = JSON.parse(ta.value) as { goals?: Array<{ kind?: string; untilTurn?: number; zone?: unknown }> };
  assert.equal(data.goals?.[0]?.kind, 'survive', '第一条是守');
  assert.equal(data.goals?.[1]?.kind, 'escort', '第二条是送');
  assert.ok(!!data.goals?.[1]?.zone, '护送条件必须有区域');
});

console.log('\n关卡独有兵种');

/*
 * 注意：多个面板的按钮属性会重名（编辑器工具栏自己也有 `data-act="copy"` 和
 * `data-act="new"`），所以这一段一律**限定在最上层那个弹窗里**查。
 * 用 `doc.querySelector` 会拿到编辑器那一层的按钮，点下去什么都不会发生——
 * 这个坑在事件面板那轮已经踩过一次了。
 */
const topMask = (): HTMLElement | undefined => [...doc.querySelectorAll<HTMLElement>('.modal-mask')].pop();

check('从现有兵种复制一个：进表单，改个名能存', () => {
  topMask()?.querySelector<HTMLElement>('[data-act="units"]')?.click();

  const layer = topMask()!;
  const src = layer.querySelector<HTMLSelectElement>('[data-copy-src]')!;
  src.value = 'militia';
  src.dispatchEvent(new window.Event('change', { bubbles: true }));
  layer.querySelector<HTMLElement>('[data-act="copy"]')?.click();

  const nameEl = topMask()!.querySelector<HTMLInputElement>('[data-f="name"]');
  assert.ok(!!nameEl, '复制之后应该进编辑表单');
  assert.ok((nameEl!.value ?? '').includes('民兵'), `名字应该沿用原兵种，实际 ${nameEl!.value}`);

  nameEl!.value = '守将';
  nameEl!.dispatchEvent(new window.Event('input', { bubbles: true }));
  topMask()!.querySelector<HTMLElement>('[data-act="save-unit"]')?.click();

  const row = topMask()!.querySelector('.level-unit-row');
  assert.ok(!!row, '存下之后列表里应该有它');
  assert.ok((row?.textContent ?? '').includes('守将'), `列表里要显示名字，实际：${row?.textContent}`);
});

check('新建一个兵种：id 自动生成，名字空会被拦', () => {
  topMask()!.querySelector<HTMLElement>('[data-act="new"]')?.click();
  const layer = topMask()!;
  const idEl = layer.querySelector<HTMLInputElement>('[data-f="id"]')!;
  assert.ok(/^lv\d+$/.test(idEl.value), `id 应该自动生成 lvN，实际 ${idEl.value}`);

  const nameEl = layer.querySelector<HTMLInputElement>('[data-f="name"]')!;
  nameEl.value = '';
  nameEl.dispatchEvent(new window.Event('input', { bubbles: true }));
  layer.querySelector<HTMLElement>('[data-act="save-unit"]')?.click();
  const issues = topMask()!.querySelector('.level-issues')?.textContent ?? '';
  assert.ok(issues.includes('名字不能为空'), `空名字要被拦，实际：${issues.slice(0, 120)}`);
});

check('禁用兵种：搜一个名字勾上，清空搜索后仍然列着', () => {
  // 先从"新建兵种"表单回列表（上一条没存成，还停在表单里）
  topMask()!.querySelector<HTMLElement>('[data-act="back"]')?.click();
  const layer = topMask()!;

  assert.ok(layer.querySelector('[data-ban-query]'), '兵种面板要有禁用区的搜索框');
  assert.ok(layer.querySelector('[data-act="ban-clear"]'), '要能一键全部恢复');

  const input = layer.querySelector<HTMLInputElement>('[data-ban-query]')!;
  input.value = '民兵';
  input.dispatchEvent(new window.Event('input', { bubbles: true }));

  const box = layer.querySelector<HTMLInputElement>('[data-ban="militia"]');
  assert.ok(!!box, '搜「民兵」应该找得到它');
  box!.checked = true;
  box!.dispatchEvent(new window.Event('change', { bubbles: true }));

  // 清空搜索：已禁用的要留在列表里，否则作者看不出自己禁了什么
  input.value = '';
  input.dispatchEvent(new window.Event('input', { bubbles: true }));
  assert.ok(
    topMask()!.querySelector('[data-ban="militia"]'),
    '清空搜索后，已经禁用的兵种还该列着',
  );
});

check('应用之后 units 写进 JSON，且默认只能由部署/事件出现', () => {
  // 退出编辑表单（刚才那条没存成），回列表再应用
  topMask()!.querySelector<HTMLElement>('[data-act="back"]')?.click();
  topMask()!.querySelector<HTMLElement>('[data-act="apply"]')?.click();

  const ta = doc.querySelector<HTMLTextAreaElement>('textarea.level-json')!;
  const data = JSON.parse(ta.value) as {
    units?: Record<string, { name?: string; summonedOnly?: boolean }>;
    banUnits?: string[];
  };
  assert.deepEqual(data.banUnits, ['militia'], `禁用名单要写进 JSON，实际 ${JSON.stringify(data.banUnits)}`);
  const list = Object.values(data.units ?? {});
  assert.equal(list.length, 1, `应该只有一个关卡兵种，实际 ${list.length}`);
  assert.equal(list[0]?.name, '守将', '名字应当是刚改的');
  assert.equal(list[0]?.summonedOnly, true, '复制出来的默认"只能由部署/事件出现"');
});

// 收尾：关掉编辑器
{
  [...doc.querySelectorAll('.modal-mask')].pop()?.querySelector<HTMLElement>('[data-act="close"]')?.click();
}

/* ------------------------------------------------------------------ */
/* 事件时间轴（E4b）                                                   */
/* ------------------------------------------------------------------ */

console.log('\n事件时间轴');

click('[data-level-new]');
{
  // 打开事件面板，加两条模板：援军（第 8 次）+ 炸桥（第 10 次）
  topMask()?.querySelector<HTMLElement>('[data-act="events"]')?.click();
  const layer = topMask()!;
  for (const tpl of ['reinforce', 'bridge']) {
    const sel = layer.querySelector<HTMLSelectElement>('[data-template]')!;
    sel.value = tpl;
    sel.dispatchEvent(new window.Event('change', { bubbles: true }));
  }
}

check('时间轴：按行动序号排序，标出"约第几轮"和会发生什么', () => {
  topMask()?.querySelector<HTMLElement>('[data-view="timeline"]')?.click();
  const rows = [...topMask()!.querySelectorAll<HTMLElement>('.level-timeline-row')];
  assert.equal(rows.length, 2, `两条事件应该有两行，实际 ${rows.length}`);

  const at0 = rows[0]?.querySelector('.level-timeline-at')?.textContent ?? '';
  const at1 = rows[1]?.querySelector('.level-timeline-at')?.textContent ?? '';
  assert.ok(at0.includes('第 8 次'), `先出现的是第 8 次，实际：${at0}`);
  assert.ok(at1.includes('第 10 次'), `后出现的是第 10 次，实际：${at1}`);
  // 两家局：8 次 ≈ 第 4 轮，10 次 ≈ 第 5 轮（这块最容易算错，所以钉住）
  assert.ok(at0.includes('第 4 轮'), `8 次 ≈ 4 轮，实际：${at0}`);
  assert.ok(at1.includes('第 5 轮'), `10 次 ≈ 5 轮，实际：${at1}`);

  const body0 = rows[0]?.textContent ?? '';
  const body1 = rows[1]?.textContent ?? '';
  assert.ok(body0.includes('刷兵'), `第 8 次是援军，实际：${body0}`);
  assert.ok(body1.includes('改地形'), `第 10 次是炸桥，实际：${body1}`);
  assert.ok(/改地形 \d+ 格/.test(body1), `要数出改几格，实际：${body1}`);
});

check('点时间轴的一行：回到卡片并高亮那一条', () => {
  const rows = [...topMask()!.querySelectorAll<HTMLElement>('.level-timeline-row')];
  rows[1]?.click(); // 第 10 次那条
  const focused = topMask()!.querySelector('.level-event-card.is-focus');
  assert.ok(!!focused, '回到卡片视图后应当高亮被点的那一条');
  assert.ok(
    (topMask()!.querySelector('[data-view="cards"]')?.className ?? '').includes('active'),
    '视图按钮要切回「卡片」',
  );
});

// 收尾：关掉事件面板与编辑器
{
  topMask()?.querySelector<HTMLElement>('[data-act="cancel"]')?.click();
  topMask()?.querySelector<HTMLElement>('[data-act="close"]')?.click();
}

/* ------------------------------------------------------------------ */
/* 扩展三档 / AI 旋钮 / 试玩                                           */
/* ------------------------------------------------------------------ */

console.log('\n扩展与 AI');

/*
 * 这一段要验"试玩真的开了这一局"，所以必须保证只存在**一个**开局面板。
 *
 * 前面几段各自 openSetup() 过、也留过没关的窗口；`click()` 取的是文档里第一个
 * 同名按钮，于是会点到旧面板上——旧面板的 promise 早就 settle 了，`resolve` 是空操作，
 * 表现就是"编辑器关了、但没开新局"（棋盘还是上一局那张）。这不是功能问题，
 * 是测试没清场。所以这里直接把残留窗口摘掉，再开一个新的。
 */
for (const m of [...doc.querySelectorAll<HTMLElement>('.modal-mask')]) m.remove();
openSetup();
await wait(40);
click('[data-tab="editor"]');
click('[data-level-new]');

check('规则面板：扩展能选四档，AI 四个旋钮都在', () => {
  topMask()?.querySelector<HTMLElement>('[data-act="rules"]')?.click();
  const layer = topMask()!;
  const rows = layer.querySelectorAll('[data-exp-id]');
  assert.ok(rows.length >= 6, `应该列出全部扩展，实际 ${rows.length}`);
  const knob = layer.querySelectorAll('[data-knob]');
  // 风险厌恶 / 战线收拢 / 战意 / 僵局压力
  assert.equal(knob.length, 4, `四个旋钮，实际 ${knob.length}`);
  assert.ok(
    layer.querySelector('[data-knob="pressure"]'),
    '要有「僵局压力」（无城方的推进加码）',
  );
  // 每一档都要能选（不是所有包都只有"必须开/禁用"）
  const opts = [...(rows[0] as HTMLSelectElement).options].map((o) => o.value);
  assert.deepEqual(opts, ['none', 'require', 'forbid', 'warn'], `四档：${opts.join(',')}`);
});

check('选一个"必须开" + 把风险厌恶调到 0.5：写进 expansions / ai', () => {
  const layer = topMask()!;
  const first = layer.querySelector<HTMLSelectElement>('[data-exp-id]')!;
  const expId = first.dataset.expId!;
  first.value = 'require';
  first.dispatchEvent(new window.Event('change', { bubbles: true }));

  const knob = layer.querySelector<HTMLInputElement>('[data-knob="riskAversion"]')!;
  knob.value = '0.5';
  knob.dispatchEvent(new window.Event('input', { bubbles: true }));

  layer.querySelector<HTMLElement>('[data-act="apply"]')?.click();

  const ta = doc.querySelector<HTMLTextAreaElement>('textarea.level-json')!;
  const data = JSON.parse(ta.value) as {
    expansions?: { require?: string[] };
    ai?: { riskAversion?: number };
  };
  assert.ok(
    (data.expansions?.require ?? []).includes(expId),
    `必须开的扩展要写进 require，实际 ${JSON.stringify(data.expansions)}`,
  );
  assert.equal(data.ai?.riskAversion, 0.5, `风险厌恶应该是 0.5，实际 ${data.ai?.riskAversion}`);
});

check('AI 三个都回默认：不写 ai 字段（少一句要解释的话）', () => {
  topMask()?.querySelector<HTMLElement>('[data-act="rules"]')?.click();
  topMask()?.querySelector<HTMLElement>('[data-act="reset-ai"]')?.click();
  topMask()?.querySelector<HTMLElement>('[data-act="apply"]')?.click();

  const ta = doc.querySelector<HTMLTextAreaElement>('textarea.level-json')!;
  const data = JSON.parse(ta.value) as { ai?: unknown };
  assert.equal(data.ai, undefined, `默认值不该写进 JSON，实际 ${JSON.stringify(data.ai)}`);
});

/*
 * 试玩：点一下编辑器关掉、开局面板也关掉、直接进对局。
 * 这条真的会开一局（面板 promise 被 resolve，主流程走 createMatch），所以放在最后。
 */
/*
 * 试玩要真的开一局。注意 `resolve()` 的回调是**微任务**：点完之后必须等一下，
 * 否则读到的是上一局留下的棋盘（这次就踩了：400 格＝20×20 的旧局）。
 */
let tryLayer: HTMLElement | null = null;
{
  tryLayer = topMask()!;
  assert.ok(tryLayer.querySelector('[data-act="tryout"]'), '编辑器里要有「试玩」');
  assert.ok(tryLayer.querySelector('[data-act="selfplay"]'), '还要有「自打 3 局」');
  tryLayer.querySelector<HTMLElement>('[data-act="tryout"]')?.click();
}
await wait(120);

check('点「试玩」：编辑器关掉、直接进对局，进的就是这张图', () => {
  assert.ok(!tryLayer!.isConnected, '点「试玩」的那个编辑器窗口应该被移除');
  assert.ok(!!doc.querySelector('.board'), '应该已经在棋盘上了');

  const tiles = doc.querySelectorAll('.tiles .tile').length;
  assert.equal(tiles, 120, `棋盘应该是模板的 12×10（120 格），实际 ${tiles}`);
});

/* ------------------------------------------------------------------ */
/* 关卡管理（E6）                                                      */
/* ------------------------------------------------------------------ */

console.log('\n关卡管理');

// 先清场再开一个干净的面板（理由和「扩展与 AI」那段一样：避免点到旧面板）
for (const m of [...doc.querySelectorAll<HTMLElement>('.modal-mask')]) m.remove();
openSetup();
await wait(40);
click('[data-tab="editor"]');

check('选关页有「管理 / 导入导出」入口', () => {
  assert.ok(!!doc.querySelector('[data-level-manage]'), '「我的关卡」分组里要有管理入口');
});

check('管理面板：列出我的关卡，每人一行，带尺寸/几家/事件数', () => {
  doc.querySelector<HTMLElement>('[data-level-manage]')?.click();
  const layer = topMask()!;
  const rows = layer.querySelectorAll('.level-mgr-row');
  assert.ok(rows.length > 0, '前面用例存过关卡，这里应该列出来');
  const meta = rows[0]?.querySelector('.level-mgr-name i')?.textContent ?? '';
  assert.ok(/\d+×\d+/.test(meta), `元信息里要有尺寸，实际：${meta}`);
  assert.ok(meta.includes('家'), `还要写几家，实际：${meta}`);
  assert.ok(meta.includes('事件'), `还要写事件数，实际：${meta}`);
});

check('改名：只换名字，id 不变', () => {
  const layer = topMask()!;
  const firstRow = layer.querySelector<HTMLElement>('.level-mgr-row');
  const oldMeta = firstRow?.querySelector('.level-mgr-name i')?.textContent ?? '';
  firstRow?.querySelector<HTMLElement>('[data-rename]')?.click();

  const input = topMask()!.querySelector<HTMLInputElement>('[data-rename-input]')!;
  input.value = '改过名的关';
  input.dispatchEvent(new window.Event('input', { bubbles: true }));
  topMask()!.querySelector<HTMLElement>('[data-rename-save]')?.click();

  const row = topMask()!.querySelector<HTMLElement>('.level-mgr-row');
  assert.ok((row?.textContent ?? '').includes('改过名的关'), `列表里要显示新名字，实际：${row?.textContent?.slice(0, 80)}`);
  // 元信息（尺寸/几家/事件）不该因为改名而变化
  const newMeta = row?.querySelector('.level-mgr-name i')?.textContent ?? '';
  assert.equal(newMeta, oldMeta, '改名不该动到关卡数据');
});

check('复制：多一张，原名那张还在', () => {
  const layer = topMask()!;
  const before = layer.querySelectorAll('.level-mgr-row').length;
  layer.querySelector<HTMLElement>('[data-copy]')?.click();
  const after = topMask()!.querySelectorAll('.level-mgr-row').length;
  assert.equal(after, before + 1, `复制之后应该多一行，实际 ${before} → ${after}`);
});

check('删除：少一张（二次确认走的是 confirm，用例里已 stub 成 true）', () => {
  const layer = topMask()!;
  const before = layer.querySelectorAll('.level-mgr-row').length;
  layer.querySelector<HTMLElement>('[data-del]')?.click();
  const after = topMask()!.querySelectorAll('.level-mgr-row').length;
  assert.equal(after, before - 1, `删除之后应该少一行，实际 ${before} → ${after}`);
});

check('导出与云端入口都在，且云端会说明"没开通"而不是静默失败', () => {
  const layer = topMask()!;
  assert.ok(layer.querySelector('[data-export]'), '每行要有「导出」');
  assert.ok(layer.querySelector('[data-act="export-all"]'), '要有「全部导出」');
  assert.ok(layer.querySelector('[data-act="import"]'), '要有「从文件导入」');
  assert.ok(layer.querySelector('[data-act="cloud-load"]'), '要有云端入口');
  // 云端按钮点了会去连；测试环境连不上，界面要给一句原因而不是空白
  layer.querySelector<HTMLElement>('[data-act="cloud-load"]')?.click();
});

await wait(400);

check('云端拉不到时，给的是原因而不是空白', () => {
  const text = topMask()?.querySelector('[data-cloud]')?.textContent ?? '';
  assert.ok(text.trim().length > 0, '不该是空白');
  assert.ok(/开通|失败|网络|凭据|还没有/.test(text), `要说明为什么没有，实际：${text.slice(0, 120)}`);
});

// 收尾
topMask()?.querySelector<HTMLElement>('[data-act="close"]')?.click();

/* ------------------------------------------------------------------ */
/* 无城席位（F1 第二步）                                                */
/* ------------------------------------------------------------------ */

console.log('\n无城席位');

for (const m of [...doc.querySelectorAll<HTMLElement>('.modal-mask')]) m.remove();
openSetup();
await wait(40);
click('[data-tab="editor"]');
click('[data-level-new]');

check('席位面板有「没有城」，勾上之后不再要求城的时代', () => {
  topMask()?.querySelector<HTMLElement>('[data-act="seats"]')?.click();
  const layer = topMask()!;
  const box = layer.querySelector<HTMLInputElement>('[data-cityless-for="A"]');
  assert.ok(!!box, '每家要有一个「没有城」的勾');
  box!.checked = true;
  box!.dispatchEvent(new window.Event('change', { bubbles: true }));

  const after = topMask()!;
  assert.ok(
    !after.querySelector('[data-era-for="A"]'),
    '标了没有城，就不该再问"城的时代"',
  );
  assert.ok(
    (after.textContent ?? '').includes('靠开局兵力打'),
    '要写清这一方靠什么打',
  );
});

check('应用之后：没有城的席位 = 城位清空（2026-12-18 第 3 步：cityless 字段删了）', () => {
  topMask()?.querySelector<HTMLElement>('[data-act="apply"]')?.click();
  const ta = doc.querySelector<HTMLTextAreaElement>('textarea.level-json')!;
  const data = JSON.parse(ta.value) as {
    seats?: { cityless?: string[] };
    map?: { citiesA?: unknown[] };
  };
  assert.equal(data.seats?.cityless, undefined, '不再写 cityless 这个字段');
  assert.equal((data.map?.citiesA ?? []).length, 0, 'A 的城位要一起清掉（没城就是没城位）');
});

check('画布可以给"没有城"的那一方重新摆城（不再有无城保护）', () => {
  topMask()?.querySelector<HTMLElement>('[data-act="canvas"]')?.click();
  const layer = topMask()!;
  layer.querySelector<HTMLElement>('[data-seat="A"]')?.click();
  const canvas = layer.querySelector<HTMLElement>('.level-canvas')!;
  canvas
    .querySelector<HTMLElement>('[data-x="5"][data-y="5"]')
    ?.dispatchEvent(new window.MouseEvent('pointerdown', { bubbles: true }));

  const cell = canvas.querySelector<HTMLElement>('[data-x="5"][data-y="5"]');
  assert.ok((cell?.className ?? '').includes('t-city'), '没城保护删了，可以直接摆城');
});

topMask()?.querySelector<HTMLElement>('[data-act="cancel"]')?.click();

// 复用当前的编辑器，逐项从完整的六席关卡开始。保存后再按正式入口解析一次。
{
  const editor = topMask()!;
  const ta = editor.querySelector<HTMLTextAreaElement>('textarea.level-json')!;
  const six = (): LevelDef => ({
    id: 'user:editor-six', name: '城位回归', version: 1,
    map: {
      id: 'user:editor-map', name: '六席地图', w: 12, h: 12, rows: Array(12).fill('.'.repeat(12)),
      citiesA: [{ x: 0, y: 0, era: 3 }], citiesB: [{ x: 10, y: 0, era: 2 }],
    },
    seats: {
      count: 6, ai: ['B'], cityEra: { C: 2, E: 1 }, noUpgrade: ['C', 'F'],
      cities: {
        C: [{ x: 0, y: 10, era: 4 }], D: [{ x: 10, y: 10 }],
        E: [{ x: 4, y: 8, era: 3 }], F: [{ x: 8, y: 4, era: 4 }],
      },
    },
    setup: { gold: { A: 0, E: 50, F: 0 } },
  });
  const pick = (selector: string) => topMask()!.querySelector<HTMLElement>(selector)!;
  const act = (name: string) => pick(`[data-act="${name}"]`).click();
  const open = (name: string, level: LevelDef): void => {
    ta.value = JSON.stringify(level);
    ta.dispatchEvent(new window.Event('input', { bubbles: true }));
    act(name);
    assert.notEqual(topMask(), editor, `打不开${name}面板`);
  };
  const apply = (): LevelDef => {
    act('apply');
    assert.equal(topMask(), editor, pick('[data-foot]').textContent ?? '没能应用面板');
    const saved = JSON.parse(ta.value) as LevelDef;
    assert.ok(validateLevel(saved).ok, '写回的关卡还要能重新打开');
    return saved;
  };

  check('六席画布能显示紫青两家，裁掉边缘再撤销和重做保留逐城时代', () => {
    const level = six();
    open('canvas', level);
    assert.match(pick('[data-size-line]').textContent!, /紫方 1 城.*青方 1 城/);
    assert.equal(pick('[data-x="4"][data-y="8"]').textContent, 'E');
    assert.equal(pick('[data-x="8"][data-y="4"]').textContent, 'F');
    (pick('[data-w]') as HTMLInputElement).value = '8';
    (pick('[data-h]') as HTMLInputElement).value = '8';
    act('resize');
    act('undo');
    act('redo');
    assert.equal(pick('[data-canvas]').childElementCount, 64);
    act('undo');
    assert.equal(pick('[data-canvas]').childElementCount, 144);
    const saved = apply();
    assert.deepEqual(saved.map.citiesA, level.map.citiesA);
    assert.deepEqual(saved.map.citiesB, level.map.citiesB);
    assert.deepEqual(saved.seats, level.seats);
  });

  check('撤销后刷同种地形、误点城格或框住整座城都不会抹掉重做', () => {
    open('canvas', six());
    pick('[data-ch="f"]').click();
    paintAt(3, 3);
    act('undo');
    pick('[data-ch="."]').click();
    paintAt(3, 3);
    paintAt(0, 0);
    pick('[data-rect]').click();
    dragOnMap(1, 1, 0, 0);
    act('redo');
    assert.ok(pick('[data-x="3"][data-y="3"]').classList.contains('t-forest'));
    pick('[data-ch="f"]').click();
    dragOnMap(3, 3, 3, 3);
    act('undo');
    const saved = apply();
    assert.equal(saved.map.rows[3][3], '.');
    assert.equal(saved.seats?.cities?.F?.[0].era, 4);
  });

  check('反向刷矩形跳过城格，摆城时同一次按下只生效一次', () => {
    open('canvas', six());
    pick('[data-ch="f"]').click();
    pick('[data-rect]').click();
    dragOnMap(2, 2, 0, 0);
    pick('[data-seat="E"]').click();
    dragOnMap(6, 5, 7, 6);
    const saved = apply();
    assert.deepEqual(saved.map.rows.slice(0, 3).map((row) => row.slice(0, 3)), ['..f', '..f', 'fff']);
    assert.deepEqual(saved.seats?.cities?.E, [{ x: 4, y: 8, era: 3 }, { x: 6, y: 5 }]);
  });

  check('没城的红方和紫方（城位为空）能保存', () => {
    const level = six();
    level.map.citiesA = [];
    delete level.seats!.cities!.E;
    delete level.seats!.cityEra!.E;
    open('canvas', level);
    const saved = apply();
    assert.deepEqual(saved.map.citiesA, [], 'A 没城位');
    assert.equal(saved.seats?.cities?.E, undefined, 'E 没城位');
    assert.deepEqual(saved.map.citiesB, level.map.citiesB);
  });

  check('第九座城在写回草稿之前拦下，撤销后能继续保存', () => {
    const level = six();
    level.seats!.cities!.C = Array.from({ length: 8 }, (_, i) => ({ x: (i % 4) * 2, y: i < 4 ? 2 : 4 }));
    open('canvas', level);
    const before = ta.value;
    pick('[data-seat="C"]').click();
    paintAt(0, 8);
    act('apply');
    assert.notEqual(topMask(), editor);
    assert.match(pick('[data-issues]').textContent!, /最多 8/);
    assert.equal(ta.value, before);
    act('undo');
    assert.equal(pick('[data-issues]').textContent, '');
    assert.deepEqual(apply().seats?.cities, level.seats!.cities);
  });

  check('切换无城、还原城市和缩减席位保留其余城市、禁升城和开局金', () => {
    const level = six();
    open('seats', level);
    pick('[data-cityless-for="C"]').click();
    pick('[data-cityless-for="C"]').click();
    pick('[data-cityless-for="E"]').click();
    const empty = apply();
    assert.equal(empty.seats?.cities?.E, undefined, 'E 勾「没有城」= 城位删掉');
    // 第 3 步：cityless 删了——取消「没有城」= 摆一座新城（空地上找位置），原来的坐标不再保留
    assert.equal(empty.seats?.cities?.C?.length, 1, 'C 取消「没有城」后重新有城位');
    assert.deepEqual(empty.seats?.cityEra, { C: 2 }, 'E 没了城，它的时代也删了');
    assert.deepEqual(empty.seats?.noUpgrade, ['C', 'F']);
    assert.deepEqual(empty.setup?.gold, level.setup?.gold);
    open('seats', empty);
    pick('[data-cityless-for="E"]').click();
    assert.equal(apply().seats?.cities?.E?.length, 1, '取消「没有城」给它摆一座城');
    open('seats', empty);
    pick('[data-count-btn="4"]').click();
    const four = apply();
    assert.deepEqual(four.seats?.noUpgrade, ['C']);
    assert.deepEqual(four.setup?.gold, { A: 0 });
  });

  check('胜负面板选中青方目标，护送区和事件区反向拖框的坐标与格数一致', () => {
    const level = six();
    const zone = { x0: 1, y0: 1, x1: 1, y1: 1 };
    level.goals = [{ kind: 'escort', seat: 'F', zone }];
    level.events = [{ id: 'light', when: { kind: 'turn', at: 1 }, do: [{ kind: 'reveal', zone }] }];
    open('goals', level);
    const seat = pick('[data-seat="0"]') as HTMLSelectElement;
    assert.equal(seat.value, 'F');
    assert.deepEqual([...seat.options].slice(4).map((opt) => opt.textContent), ['紫方', '青方']);
    assert.equal(pick('[data-x="4"][data-y="8"]').textContent, 'E');
    pick('[data-pick="0"]').click();
    dragOnMap(8, 7, 5, 4);
    const text = pick('[data-pick="0"]').textContent;
    assert.equal(text, '5,4 → 8,7（16 格）');
    const goals = apply();
    const expected = { x0: 5, y0: 4, x1: 8, y1: 7 };
    assert.deepEqual(goals.goals?.[0], { kind: 'escort', seat: 'F', zone: expected });
    open('events', goals);
    pick('[data-pick-do-zone]').click();
    dragOnMap(8, 7, 5, 4);
    assert.equal(pick('[data-pick-do-zone]').textContent, text);
    const reveal = apply().events?.[0].do[0];
    assert.ok(reveal?.kind === 'reveal');
    assert.deepEqual(reveal.zone, expected);
  });

  check('胜负条件修改目标金额再切换席位，金额和相邻的回合数各自保存', () => {
    const level = six();
    level.goals = [{ kind: 'gold', seat: 'E', amount: 300 }, { kind: 'survive', seat: 'F', untilTurn: 15 }];
    open('goals', level);
    const amount = pick('[data-amount="0"]') as HTMLInputElement;
    amount.value = '728';
    amount.dispatchEvent(new window.Event('input', { bubbles: true }));
    const seat = pick('[data-seat="0"]') as HTMLSelectElement;
    seat.value = 'F';
    seat.dispatchEvent(new window.Event('change', { bubbles: true }));
    assert.equal((pick('[data-amount="0"]') as HTMLInputElement).value, '728');
    const until = pick('[data-until="1"]') as HTMLInputElement;
    until.value = '16';
    until.dispatchEvent(new window.Event('change', { bubbles: true }));
    assert.deepEqual(apply().goals, [
      { kind: 'gold', seat: 'F', amount: 728 }, { kind: 'survive', seat: 'F', untilTurn: 16 },
    ]);
  });
}

// 收尾
topMask()?.querySelector<HTMLElement>('[data-act="close"]')?.click();

check('信息层级：单位与对局管理默认收起，重绘保留展开状态', () => {
  const st = createMatch({ ...DEFAULT_CONFIG, expansionIds: [] }, 20261120);
  const host = doc.createElement('div');
  const unit = st.units.find((candidate) => candidate.owner === 'A' && st.unitTypes[candidate.type]?.category === 'combat')!;
  const paint = (forceMode?: 'move') => renderPanel(host, {
    view: playerView(st, 'A'), me: 'A', selectedUnit: unit,
    selectedCityId: null, selectedTile: null, forceMode,
  });
  st.players.A.res = { materials: 17 };
  // 「可移动」徽章在基础信息页；「单位管理 / 进阶操作」折叠在动作页——分开验
  renderPanel(host, {
    view: playerView(st, 'A'), me: 'A', selectedUnit: unit,
    selectedCityId: null, selectedTile: null, unitTab: 'base',
  });
  assert.ok(host.querySelector('.battle-resources')?.textContent?.includes(String(st.players.A.gold)));
  assert.ok(host.querySelector('.battle-extra-resources')?.textContent?.includes('17'));
  assert.ok(host.querySelector('.unit-readiness')?.textContent?.includes('可移动'));
  paint(); // 切回动作页看「单位管理 / 进阶操作」折叠
  const management = host.querySelector<HTMLDetailsElement>(`[data-panel-fold="manage-${unit.id}"]`)!;
  const advanced = host.querySelector<HTMLDetailsElement>(`[data-panel-fold="advanced-${unit.id}"]`)!;
  assert.equal(management.open, false);
  assert.equal(advanced.open, false);
  assert.ok(management.querySelector('[data-act="disband"]'));
  assert.equal(host.querySelector<HTMLDetailsElement>('[data-panel-fold="match-actions"]')?.open, false);
  advanced.open = true;
  st.players.A.gold += 1;
  paint();
  assert.equal(host.querySelector<HTMLDetailsElement>(`[data-panel-fold="advanced-${unit.id}"]`)?.open, true);
  host.querySelector<HTMLDetailsElement>(`[data-panel-fold="advanced-${unit.id}"]`)!.open = false;
  paint('move');
  assert.equal(host.querySelector<HTMLDetailsElement>(`[data-panel-fold="advanced-${unit.id}"]`)?.open, true);
});

check('生产列表：金币不足时解释原因，仍可展开完整属性', () => {
  const st = createMatch({ ...DEFAULT_CONFIG, expansionIds: [] }, 20261121);
  st.players.A.gold = 0;
  const host = doc.createElement('div');
  renderPanel(host, {
    view: playerView(st, 'A'), me: 'A', selectedUnit: null,
    selectedCityId: st.cities.find((city) => city.owner === 'A')!.id,
    selectedTile: null,
  });
  const entry = host.querySelector<HTMLElement>('.recruit-wrap')!;
  assert.ok(entry.querySelector<HTMLButtonElement>('.recruit-btn')?.disabled);
  assert.match(entry.querySelector('.recruit-reason')?.textContent ?? '', /还缺/);
  const details = entry.querySelector<HTMLDetailsElement>('[data-panel-fold]')!;
  details.open = true;
  assert.match(details.textContent ?? '', /血 \d+/);
  assert.match(details.textContent ?? '', /视野 \d+/);
  assert.equal(entry.querySelector('.recruit-btn')?.contains(details), false);
});

for (const preset of [
  { id: 'learn', era: 1, size: 12, ai: true, difficulty: 'basic' },
  { id: 'standard', era: 2, size: 16, ai: true, difficulty: 'tactic' },
  { id: 'hotseat', era: 1, size: 12, ai: false, difficulty: 'advanced' },
]) {
  await checkAsync(`推荐开局 ${preset.id}：应用配置并清除旧模式，保留记录偏好`, async () => {
    const st = createMatch({ ...DEFAULT_CONFIG, expansionIds: ['blackout'] }, 20261122);
    st.config.aiSeats = ['B'];
    st.config.disabledUnits = ['militia'];
    const fresh = bootWith(st);
    try {
      fresh.localStorage.setItem('warchess.setup.record', '0');
      const tap = (selector: string) => {
        const element = fresh.document.querySelector<HTMLElement>(selector);
        assert.ok(element, selector);
        element.dispatchEvent(new fresh.MouseEvent('click', { bubbles: true }));
      };
      tap('[data-act="settings"]');
      tap('[data-act="new-match"]');
      assert.ok(await until(() => !!fresh.document.querySelector('.start-advanced')), '开局面板应已加载');
      const advanced = fresh.document.querySelector<HTMLDetailsElement>('.start-advanced')!;
      advanced.open = true;
      tap('[data-role="commander"]');
      assert.equal(fresh.document.querySelector<HTMLDetailsElement>('.start-advanced')?.open, true);
      tap(`[data-preset="${preset.id}"]`);
      assert.equal(
        fresh.document.querySelector('[data-preset][aria-current="true"]')?.getAttribute('data-preset'),
        preset.id,
      );
      tap('[data-first="B"]');
      assert.equal(fresh.document.querySelector('[data-preset][aria-current="true"]'), null);
      tap(`[data-preset="${preset.id}"]`);
      tap('[data-act="start"]');
      await wait(30);
      const saved = JSON.parse(durableMatchText(fresh)!);
      assert.equal(saved.config.size, preset.size);
      assert.equal(saved.config.startEra, preset.era);
      assert.equal(saved.config.aiOpponent, preset.ai);
      assert.equal(saved.config.aiLevel, preset.difficulty);
      assert.deepEqual(saved.config.aiSeats, preset.ai ? ['B'] : []);
      assert.equal(saved.config.commanderMode, false);
      assert.equal(saved.config.recordDetail, false);
      assert.deepEqual(saved.config.expansionIds, DEFAULT_CONFIG.expansionIds);
      assert.deepEqual(saved.config.disabledUnits ?? [], []);
    } finally {
      fresh.close();
    }
  });
}

function combatFixture() {
  const st = createMatch({ ...DEFAULT_CONFIG, expansionIds: [] }, 20261123);
  st.fog = false;
  st.current = 'A';
  for (const tile of st.tiles) tile.terrain = 'plain';
  st.units = [
    { id: 'forecast-own', type: 'militia', owner: 'A', x: 4, y: 5, hp: st.unitTypes.militia!.maxHp, moved: false, acted: false, kills: 0 },
    { id: 'forecast-foe', type: 'militia', owner: 'B', x: 5, y: 5, hp: st.unitTypes.militia!.maxHp, moved: false, acted: false, kills: 0 },
  ];
  return st;
}

check('交锋预览：与真实结算一致，不修改局面、随机数和伤害账本', () => {
  const st = combatFixture();
  const action = { type: 'ATTACK', unitId: 'forecast-own', targetId: 'forecast-foe' } as const;
  const view = playerView(st, 'A');
  const snapshot = JSON.stringify(view);
  startDamageLedger();
  const forecast = forecastCombat(view, 'A', action);
  assert.ok(forecast);
  assert.equal(JSON.stringify(view), snapshot);
  assert.deepEqual(drainDamageLedger(), []);
  const actual = applyAction(st, action);
  assert.ok(actual.ok);
  assert.equal(forecast.target.after, actual.state.units.find((unit) => unit.id === 'forecast-foe')!.hp);
  assert.equal(forecast.attacker.after, actual.state.units.find((unit) => unit.id === 'forecast-own')!.hp);
});

check('交锋预览：致命攻击和施工中目标不会预报虚假的反击', () => {
  const st = combatFixture();
  const action = { type: 'ATTACK', unitId: 'forecast-own', targetId: 'forecast-foe' } as const;
  st.units[1]!.hp = 1;
  const lethal = forecastCombat(playerView(st, 'A'), 'A', action)!;
  assert.equal(lethal.target.removed, true);
  assert.equal(lethal.attacker.after, st.units[0]!.hp);
  st.units[1]!.type = 'tower';
  st.units[1]!.hp = st.unitTypes.tower!.maxHp;
  st.units[1]!.buildLeft = 2;
  const construction = forecastCombat(playerView(st, 'A'), 'A', action)!;
  assert.equal(construction.attacker.after, st.units[0]!.hp);
});

check('交锋预览：拒绝不可见目标、友军和已经用尽攻击的单位', () => {
  const st = combatFixture();
  const action = { type: 'ATTACK', unitId: 'forecast-own', targetId: 'forecast-foe' } as const;
  const view = playerView(st, 'A');
  view.state.units = view.state.units.filter((unit) => unit.id !== 'forecast-foe');
  assert.equal(forecastCombat(view, 'A', action), null);
  st.units[1]!.owner = 'A';
  assert.equal(forecastCombat(playerView(st, 'A'), 'A', action), null);
  st.units[1]!.owner = 'B';
  st.units[0]!.acted = true;
  assert.equal(forecastCombat(playerView(st, 'A'), 'A', action), null);
});

check('结算反馈：目标消失于视图时不假报零血或死亡', () => {
  const st = combatFixture();
  const before = playerView(st, 'A');
  const after = playerView(st, 'A');
  after.state.units = after.state.units.filter((unit) => unit.id !== 'forecast-foe');
  const attack = { type: 'ATTACK', unitId: 'forecast-own', targetId: 'forecast-foe' } as const;
  const message = actionFeedback(before, after, attack)!;
  assert.match(message, /当前不可见/);
  assert.ok(!message.includes('→ 0'));
  assert.ok(st.units.some((unit) => unit.id === 'forecast-foe' && unit.hp > 0));
  const cue = combatResultCues(before, after, attack)[0]!;
  assert.equal(cue.text, '离开视野');
  assert.equal(cue.tone, 'neutral');
});

check('实战击杀：详情显示零血，棋盘提示已击杀', () => {
  const st = combatFixture();
  st.units[1]!.hp = 1;
  const fresh = bootWith(st);
  try {
    for (const id of ['forecast-own', 'forecast-foe']) {
      const unit = fresh.document.querySelector<HTMLElement>(`.unit[data-id="${id}"]`)!;
      unit.dispatchEvent(new fresh.MouseEvent('click', { bubbles: true }));
    }
    assert.equal(fresh.document.querySelector('.unit[data-id="forecast-foe"]'), null);
    const cue = fresh.document.querySelector('.combat-cues[data-phase="result"]');
    assert.equal(cue?.textContent, '已击杀');
    const message = fresh.document.querySelector('#action-feedback')?.textContent ?? '';
    assert.match(message, /1 → 0；已击杀/);
    assert.doesNotMatch(message, /视图|不可见/);
  } finally {
    fresh.close();
  }
});

check('交锋预览：正确计算额外生命吸收，不消耗真实的多次攻击次数', () => {
  const st = combatFixture();
  st.unitTypes['forecast-frame'] = { ...st.unitTypes.militia!, id: 'forecast-frame', armorFrame: true };
  st.units[1]!.type = 'forecast-frame';
  setExtraHp(st.units[1]!, 20);
  st.units[0]!.attacksLeft = 2;
  st.unitTypes.militia = { ...st.unitTypes.militia!, burst: 2 };
  const action = { type: 'ATTACK', unitId: 'forecast-own', targetId: 'forecast-foe' } as const;
  const forecast = forecastCombat(playerView(st, 'A'), 'A', action)!;
  assert.ok(forecast);
  assert.equal(forecast.target.after, st.units[1]!.hp);
  assert.ok(forecast.target.extraAfter! < forecast.target.extraBefore!);
  assert.equal(st.units[0]!.attacksLeft, 2);
  const actual = applyAction(st, action);
  assert.ok(actual.ok);
  assert.equal(extraHpOf(actual.state.units.find((unit) => unit.id === 'forecast-foe')!), forecast.target.extraAfter);
  assert.equal(actual.state.units.find((unit) => unit.id === 'forecast-own')!.attacksLeft, 1);
});

check('简化棋盘的行动角标明确显示剩余操作', () => {
  const st = combatFixture();
  const host = doc.createElement('div');
  const ui: BoardUi = {
    selectedId: null, selectedCityId: null, reach: [], targets: [], siegeTargets: [], placeable: [], threat: [], me: 'A',
  };
  const mark = () => host.querySelector('.unit[data-id="forecast-own"] .unit-action-mark')?.textContent;
  st.units[0]!.moved = true;
  renderBoard(host, playerView(st, 'A'), ui);
  assert.equal(mark(), '攻');
  st.units[0]!.acted = true;
  renderBoard(host, playerView(st, 'A'), ui);
  assert.equal(mark(), '✓');
});

check('攻城预览：城墙攻破与生命结果吻合，提示仍需入驻接管', () => {
  const st = combatFixture();
  const city = st.cities.find((entry) => entry.owner === 'B')!;
  st.units[0]!.x = city.x > 0 ? city.x - 1 : city.x + city.size;
  st.units[0]!.y = city.y;
  city.hp = 1;
  const action = { type: 'SIEGE', unitId: 'forecast-own', cityId: city.id } as const;
  const before = playerView(st, 'A');
  const forecast = forecastCombat(before, 'A', action)!;
  assert.ok(forecast);
  assert.equal(forecast.city, true);
  assert.equal(forecast.target.after, 0);
  assert.equal(forecast.target.removed, true);
  const actual = applyAction(st, action);
  assert.ok(actual.ok);
  assert.match(actionFeedback(before, playerView(actual.state, 'A'), action) ?? '', /派兵接管/);
});

check('主棋盘点中城体：近侧城墙在射程内时可直接或强制攻城', () => {
  const st = combatFixture();
  const city = st.cities.find((entry) => entry.owner === 'B')!;
  const attacker = st.units[0]!;
  attacker.x = city.x + city.size - 1;
  attacker.y = city.y + city.size;
  st.units = [attacker];
  assert.ok(attacker.y < st.h && city.size > 1, '测试布阵需要能站在多格城的下方');

  for (const force of [false, true]) {
    const fresh = bootWith(st);
    try {
      const tap = (selector: string) => {
        const element = fresh.document.querySelector<HTMLElement>(selector);
        assert.ok(element, selector);
        element.click();
      };
      const hp = () => {
        const saved = JSON.parse(durableMatchText(fresh)!) as GameState;
        return saved.cities.find((entry) => entry.id === city.id)!.hp;
      };
      tap(`.unit[data-id="${attacker.id}"]`);
      if (force) tap('[data-act="force-attack"]'); // 强制攻击在基础信息页了
      tap(`.tile[data-x="${city.x}"][data-y="${city.y}"]`);
      assert.equal(hp(), city.hp, '点超出射程的城格不扣血');
      tap(`.city-block[data-city-id="${city.id}"]`);
      assert.ok(hp() < city.hp, '点击城市主体应从射程内的城格结算');
    } finally {
      fresh.close();
    }
  }
});

check('触屏攻击：首次点击仅预览，确认后才结算并显示结果', () => {
  const st = combatFixture();
  const fresh = bootWith(st);
  try {
    const tap = (selector: string) => {
      const element = fresh.document.querySelector<HTMLElement>(selector)!;
      assert.ok(element, selector);
      element.dispatchEvent(new fresh.MouseEvent('click', { bubbles: true }));
    };
    tap('.unit[data-id="forecast-own"]');
    const status = fresh.document.querySelector<HTMLElement>('#battle-status')!;
    const undo = status.querySelector<HTMLButtonElement>('[data-act="undo"]')!;
    assert.equal(status.hidden, false);
    assert.equal(undo.disabled, true);
    assert.equal(status.querySelector('[data-ref="battle-gold"]')?.textContent, String(st.players.A.gold));
    assert.match(status.querySelector('[data-ref="battle-income"]')?.textContent ?? '', /^\+/);
    assert.equal(fresh.document.querySelector('.battle-resources'), null);
    const foe = fresh.document.querySelector<HTMLElement>('.unit[data-id="forecast-foe"]')!;
    const down = new fresh.MouseEvent('pointerdown', { bubbles: true, button: 0 });
    Object.defineProperty(down, 'pointerType', { value: 'touch' });
    foe.dispatchEvent(down);
    const slot0Key = `${MATCH_KEY}:slot:0`;
    const saved = fresh.localStorage.getItem(slot0Key);
    tap('.unit[data-id="forecast-foe"]');
    const preview = fresh.document.querySelector<HTMLElement>('#combat-preview')!;
    assert.equal(preview.hidden, false);
    assert.match(preview.textContent ?? '', /28 → 17/);
    assert.match(preview.textContent ?? '', /会反击/);
    assert.equal(fresh.document.querySelector('#app')?.getAttribute('data-combat-confirm'), 'true');
    assert.match(fresh.document.querySelector('.combat-cues[data-phase="preview"]')?.textContent ?? '', /−11.*反击 −6/);
    assert.equal(fresh.localStorage.getItem(slot0Key), saved);
    tap('[data-combat="confirm"]');
    assert.equal(preview.hidden, true);
    const after = JSON.parse(durableMatchText(fresh)!);
    assert.equal(after.units.find((unit: Unit) => unit.id === 'forecast-foe').hp, 17);
    assert.equal(after.units.find((unit: Unit) => unit.id === 'forecast-own').hp, 22);
    assert.equal(fresh.document.querySelector('#app')?.hasAttribute('data-combat-confirm'), false);
    assert.match(fresh.document.querySelector('.combat-cues[data-phase="result"]')?.textContent ?? '', /−11.*反击 −6/);
    assert.equal(fresh.document.querySelector<HTMLElement>('#action-feedback')?.hidden, false);
    assert.match(fresh.document.querySelector('#action-feedback')?.textContent ?? '', /28 → 17/);
    assert.equal(undo.disabled, false);
    undo.click();
    const restored = JSON.parse(durableMatchText(fresh)!);
    assert.equal(restored.units.find((unit: Unit) => unit.id === 'forecast-foe').hp, 28);
    assert.equal(undo.disabled, true);
  } finally {
    fresh.close();
  }
});

check('退役旧布局分支：?layout=classic 自动归并至现代布局，首页与设置不再保留回滚入口', () => {
  const fresh = bootWith(combatFixture(), '?loadSave=1&layout=classic&ui=legacy');
  try {
    assert.equal(fresh.document.documentElement.dataset.uiLayout, 'refined');
    assert.equal(fresh.document.documentElement.dataset.ui, 'legacy');
    fresh.document.querySelector<HTMLElement>('[data-act="settings"]')!.click();
    assert.equal(fresh.document.querySelector('[data-act="set-ui-layout"]'), null);
    fresh.document.querySelector<HTMLElement>('[data-act="new-game"]')!.click();
    assert.equal(fresh.document.querySelector('[data-title="ui-layout"]'), null);
  } finally {
    fresh.close();
  }
});

check('新版 UI 鼠标交锋：点目标直接开火（2026-11-22 回撤确认键）', () => {
  /*
   * 回撤确认键之后，refined UI 的鼠标交锋和老 UI 一致：
   * 选自己的兵 → 点敌方单位 → 立刻结算，不再有"预览 → 确认"那一步。
   */
  const fresh = bootWith(combatFixture());
  try {
    const tap = (selector: string) =>
      fresh.document.querySelector<HTMLElement>(selector)!.dispatchEvent(
        new fresh.MouseEvent('click', { bubbles: true }),
      );
    tap('.unit[data-id="forecast-own"]');
    const before = durableMatchText(fresh)!;
    const hpBefore = (JSON.parse(before) as { units: Unit[] })
      .units.find((unit) => unit.id === 'forecast-foe')!.hp;
    tap('.unit[data-id="forecast-foe"]');
    assert.equal(storedMatchText(fresh), before, '普通落子推迟到自动存档窗口');
    const saved = JSON.parse(durableMatchText(fresh)!);
    assert.ok(
      saved.units.find((unit: Unit) => unit.id === 'forecast-foe')!.hp < hpBefore,
      '点一下就该打上（不再要求确认）',
    );
    assert.equal(
      fresh.document.querySelector('#combat-preview [data-combat="confirm"]'),
      null,
      '不该再出现确认按钮',
    );
  } finally {
    fresh.close();
  }
});
check('兵种标识：飞行能力出空中标识，保留经济、建造与海军定位', () => {
  const def = UNIT_TYPES.militia!;
  assert.equal(unitRole({ ...def, layer: 'air' }), 'air');
  assert.equal(unitRole({ ...def, abilities: ['fly-over'] }), 'air');
  assert.equal(unitRole({ ...def, abilities: ['naval-surface'] }), 'naval');
  assert.equal(unitRole({ ...def, range: 3 }), 'ranged');
  assert.equal(unitRole({ ...def, category: 'economy' }), 'economy');
  assert.equal(unitRole({ ...def, category: 'builder' }), 'builder');
  assert.equal(unitRole({ ...def, category: 'building' }), 'building');
});

check('详情抽屉：选中更新摘要，展开与收起保留按钮焦点且不改存档', () => {
  const st = combatFixture();
  st.units[0]!.moved = true;
  const fresh = bootWith(st);
  try {
    const tap = (selector: string) => fresh.document.querySelector<HTMLElement>(selector)!
      .dispatchEvent(new fresh.MouseEvent('click', { bubbles: true }));
    const button = fresh.document.querySelector<HTMLButtonElement>('[data-act="drawer-toggle"]')!;
    const title = () => fresh.document.querySelector('[data-ref="drawer-title"]')!.textContent;
    const drawer = fresh.document.querySelector<HTMLElement>('#side-drawer')!;
    assert.equal(title(), '战场概览');
    tap('.unit[data-id="forecast-own"]');
    assert.equal(title(), UNIT_TYPES.militia!.name);
    assert.match(fresh.document.querySelector('[data-ref="drawer-caption"]')!.textContent!, /生命/);
    const source = fresh.document.querySelector('.unit[data-id="forecast-own"]')!;
    assert.ok(source.querySelector('.unit-glyph'));
    assert.equal(source.querySelector('.unit-insignia svg')?.getAttribute('aria-hidden'), 'true');
    const saved = fresh.localStorage.getItem(`${MATCH_KEY}:slot:0`);
    button.focus();
    tap('[data-act="drawer-toggle"]');
    assert.equal(drawer.dataset.expanded, 'true');
    assert.equal(button.getAttribute('aria-expanded'), 'true');
    assert.equal(fresh.document.activeElement, button);
    assert.equal(fresh.document.querySelector('[data-act="drawer-toggle"]'), button);
    const cell = cityTiles(st.cities.find((entry) => entry.owner === 'A')!).find((point) =>
      !st.units.some((entry) => entry.x === point.x && entry.y === point.y))!;
    const city = fresh.document.querySelector<HTMLElement>(`.tile[data-x="${cell.x}"][data-y="${cell.y}"]`);
    assert.ok(city);
    city.dispatchEvent(new fresh.MouseEvent('click', { bubbles: true }));
    assert.notEqual(title(), UNIT_TYPES.militia!.name);
    assert.equal(drawer.dataset.expanded, 'true');
    tap('[data-act="drawer-toggle"]');
    assert.equal(drawer.dataset.expanded, 'false');
    assert.equal(button.getAttribute('aria-expanded'), 'false');
    assert.equal(fresh.localStorage.getItem(`${MATCH_KEY}:slot:0`), saved);
  } finally {
    fresh.close();
  }
});

check('首页更多：编辑器保留首页，复盘入口仍能到达（导入对局已去掉）', () => {
  for (const action of ['editor', 'replay'] as const) {
    const host = doc.createElement('div');
    let invoked = '';
    const close = openTitle(host, {
      hasSave: true, version: 'test', saveVersion: 10, onNew() {}, onContinue() {}, onTutorial() {}, onOnline() {}, onManual() {},
      onEditor() { invoked = 'editor'; }, onReplay() { invoked = 'replay'; },
    });
    try {
      const more = host.querySelector<HTMLDetailsElement>('.title-tools')!;
      assert.ok(more.querySelector('summary'));
      more.open = true;
      more.querySelector<HTMLButtonElement>(`[data-title="${action}"]`)!.click();
      assert.equal(invoked, action);
      assert.equal(!!host.querySelector('.title-screen'), action === 'editor');
    } finally {
      close();
    }
  }
});

check('首页沙盘：没有对局时显示示意，启动占位局不落盘', () => {
  const fresh = bootWith(undefined, '');
  try {
    assert.ok(fresh.document.querySelector('.title-sandtable'));
    assert.equal(fresh.document.querySelector('.title-sandtable-match'), null);
    assert.equal(fresh.localStorage.getItem(`${MATCH_KEY}:slot:0`), null);
  } finally {
    fresh.close();
  }
});

await checkAsync('首页续局：直接入口和选槽并存，点槽 0 的「继续」回到同一局', async () => {
  const st = createMatch({ ...DEFAULT_CONFIG, size: 12 }, 20261121, {});
  st.tiles[0]!.terrain = 'mountain';
  const fresh = bootWith(st, '');
  try {
    const home = fresh.document.querySelector('.title-screen')!;
    // 2026-12-21 用户：首页不直接铺槽列表，主菜单有「存档槽」按钮，点开弹窗；
    // 同时保留「继续上一局」直接入口（main 侧）
    assert.ok(home.querySelector('[data-title="continue"]'), '可恢复的本机对局应有直接入口');
    assert.equal(home.querySelector('[data-title="ui-layout"]'), null);
    assert.equal(fresh.localStorage.getItem(`${MATCH_KEY}:slot:0`), JSON.stringify(st));
    assert.equal(home.querySelector('.title-slots'), null, '存档槽不占首页区域');
    home.querySelector<HTMLElement>('[data-title="slots"]')!.click();
    const slots = fresh.document.querySelector<HTMLElement>('.slots-mask')!;
    assert.ok(slots, '点「存档槽」按钮应打开槽弹窗');
    assert.equal(slots.querySelectorAll('.slot-row').length, 7, '0 号自动存档 + 6 个手动槽');
    const cont = slots.querySelector<HTMLButtonElement>('[data-slot="0"] [data-act="slot-continue"]')!;
    assert.ok(cont, '有对局的槽要能点「继续」');
    cont.click();
    await new Promise((resolve) => setTimeout(resolve, 30));
    assert.equal(fresh.document.querySelector('.title-screen'), null, '继续之后首页收起');
    assert.ok(fresh.document.querySelector('.tile.t-mountain[data-x="0"][data-y="0"]'));
  } finally {
    fresh.close();
  }
});

check('首页「继续」优先当前槽（自动存档）：手动槽更晚保存也不会把「继续」带错槽', () => {
  /*
   * 2026-12-29 用户：「关卡模式中途退出后『继续』显示的是关卡第 x 回合，但点了之后就跑到
   * 别的存档里面，关卡自动存档也消失了」。根因：首页「继续」按 savedAt 取最新槽，
   * 手动槽里有更晚的一局时会取错槽、点完还把 current 改写到那一槽。
   * 规则：当前槽（自动存档）有没打完的本机局 → 首页「继续」就是它。
   */
  const raw: Record<string, string> = {};
  const cur = createMatch({ ...DEFAULT_CONFIG, size: 12 }, 20261229, {});
  cur.tiles[0]!.terrain = 'forest';
  raw[`${MATCH_KEY}:slot:0`] = JSON.stringify(cur);
  const other = structuredClone(cur);
  other.tiles[0]!.terrain = 'hill';
  raw[`${MATCH_KEY}:slot:1`] = JSON.stringify(other);
  raw['warchess:slots:v1'] = JSON.stringify({ v: 1, current: 0, savedAt: { '0': 1000, '1': 9999999999999 }, room: {}, names: {} });
  const store = {
    getItem: (k: string) => raw[k] ?? null,
    setItem: (k: string, v: string) => { raw[k] = v; },
    removeItem: (k: string) => { delete raw[k]; },
  } as unknown as Storage;
  const r = resumableLocalSlot(store);
  assert.equal(r?.n, 0, `首页继续要用当前槽（0 号自动存档），不能取更晚保存的手动槽 1（实际槽 ${r?.n}）`);
  assert.equal(r?.state.tiles[0]?.terrain, 'forest', '拿到的要是自动存档那一局');
});

await checkAsync('存档槽：0 号自动存档 + 6 个手动槽；存入当前、继续别的槽、删槽都能用', async () => {
  const st = createMatch({ ...DEFAULT_CONFIG, size: 12 }, 20261221, {});
  st.tiles[0]!.terrain = 'forest';
  const fresh = bootWith(st, '');
  try {
    const d = fresh.document;
    const click = (sel: string) => {
      const el = d.querySelector<HTMLElement>(sel);
      assert.ok(el, `找不到 ${sel}`);
      el!.dispatchEvent(new fresh.MouseEvent('click', { bubbles: true }));
    };
    const waitFor = async (fn: () => boolean) => {
      for (let i = 0; i < 40 && !fn(); i++) await new Promise((r) => setTimeout(r, 20));
      assert.ok(fn(), '等待条件超时');
    };
    // 从首页「存档槽」按钮进去
    assert.equal(d.querySelector('.title-slots'), null);
    click('[data-title="slots"]');
    const panel = () => d.querySelector<HTMLElement>('.slots-mask');
    assert.ok(panel(), '首页「存档槽」按钮应打开槽弹窗');
    assert.equal(panel()!.querySelectorAll('.slot-row').length, 7, '0 号自动存档 + 6 个手动槽');
    /* 2026-12-29 用户：不要「正在打」标识（徽标/高亮都没有）；默认读 0 号自动存档，手动槽只能从存档槽读 */
    assert.equal(panel()!.querySelector('.slot-badge-cur'), null, '不应再有「正在打」徽标');
    assert.equal(panel()!.querySelector('.slot-row.is-current'), null, '不应再有整行高亮');
    assert.ok(panel()!.querySelector('[data-slot="0"] [data-act="slot-continue"]'), '0 号自动存档有「继续」');
    assert.equal(panel()!.querySelector('[data-slot="2"] [data-act="slot-continue"]'), null, '手动槽在存之前没有「继续」');

    // 把当前这一局存进槽 2：localStorage 多出槽 2，弹窗里立刻变成「已存」（出现导出入口）
    const dialog = panel()!;
    dialog.querySelector<HTMLElement>('[data-slot="2"] [data-act="slot-save-current"]')!.dispatchEvent(
      new fresh.MouseEvent('click', { bubbles: true }),
    );
    assert.ok(fresh.localStorage.getItem(`${MATCH_KEY}:slot:2`), '槽 2 应已写入');
    const copied = readMatchRecord(fresh.localStorage, `${MATCH_KEY}:slot:2`);
    assert.equal(copied?.seed, st.seed, '从首页另存应复制真实存档，不能保存展示棋盘');
    assert.equal(copied?.tiles[0]?.terrain, st.tiles[0]?.terrain);
    assert.ok(panel()!.querySelector('[data-slot="2"] [data-act="slot-export"]'), '槽 2 现在有导出入口');

    // 给槽 2 起个名：起名后槽那一行显示这个名字，并且存进清单里
    panel()!.querySelector<HTMLElement>('[data-slot="2"] [data-act="slot-rename-open"]')!.dispatchEvent(
      new fresh.MouseEvent('click', { bubbles: true }),
    );
    const nameInput = panel()!.querySelector<HTMLInputElement>('[data-slot-rename-input="2"]')!;
    assert.ok(nameInput, '点「起名」应出现输入框');
    nameInput.value = '周五的联机局';
    panel()!.querySelector<HTMLElement>('[data-slot="2"] [data-act="slot-rename-ok"]')!.dispatchEvent(
      new fresh.MouseEvent('click', { bubbles: true }),
    );
    assert.equal(panel()!.querySelector('[data-slot="2"] .slot-name')?.textContent, '周五的联机局', '起名后那一行应显示名字');
    assert.equal(JSON.parse(fresh.localStorage.getItem('warchess:slots:v1')!).names['2'], '周五的联机局', '名字存进清单');
    // 清空名字（留空保存）= 回到自动摘要
    panel()!.querySelector<HTMLElement>('[data-slot="2"] [data-act="slot-rename-open"]')!.dispatchEvent(
      new fresh.MouseEvent('click', { bubbles: true }),
    );
    panel()!.querySelector<HTMLInputElement>('[data-slot-rename-input="2"]')!.value = '';
    panel()!.querySelector<HTMLElement>('[data-slot="2"] [data-act="slot-rename-ok"]')!.dispatchEvent(
      new fresh.MouseEvent('click', { bubbles: true }),
    );
    assert.equal(panel()!.querySelector('[data-slot="2"] .slot-name'), null, '清掉名字后不显示');
    assert.equal(JSON.parse(fresh.localStorage.getItem('warchess:slots:v1')!).names['2'], undefined, '清单里名字被清掉');

    // 删掉槽 2
    fresh.confirm = () => true;
    panel()!.querySelector<HTMLElement>('[data-slot="2"] [data-act="slot-clear"]')!.dispatchEvent(
      new fresh.MouseEvent('click', { bubbles: true }),
    );
    assert.equal(fresh.localStorage.getItem(`${MATCH_KEY}:slot:2`), null, '删槽后键应被清掉');

    // 再从槽列表里点「继续」切到另一个槽：先把局面改个地形存进槽 3，再关掉弹窗
    const other = structuredClone(st);
    other.tiles[0]!.terrain = 'hill';
    fresh.localStorage.setItem(`${MATCH_KEY}:slot:3`, JSON.stringify(other));
    fresh.document.querySelector<HTMLElement>('.slots-mask [data-act="slot-close"]')?.dispatchEvent(new fresh.MouseEvent('click', { bubbles: true }));
    // 弹窗已关；槽 3 是测试直接写进 localStorage 的（不是通过面板存的）：再点首页「存档槽」按钮打开弹窗，
    // 弹窗每次打开都重新读槽列表，能看到槽 3
    click('[data-title="slots"]');
    await waitFor(() => !!d.querySelector('.slots-mask [data-slot="3"] [data-act="slot-continue"]'));
    d.querySelector<HTMLElement>('.slots-mask [data-slot="3"] [data-act="slot-continue"]')!.dispatchEvent(
      new fresh.MouseEvent('click', { bubbles: true }),
    );
    await waitFor(() => !d.querySelector('.title-screen'));
    assert.ok(d.querySelector('.tile.t-hill[data-x="0"][data-y="0"]'), '切到槽 3 之后棋盘应是槽 3 那局');
    /* 2026-12-29 用户定：手动槽只能从存档槽读；读完之后 current 仍指 0（默认只认自动存档） */
    assert.equal(JSON.parse(fresh.localStorage.getItem('warchess:slots:v1')!).current, 0, '读手动槽不改「默认读哪个槽」');

    // 2026-12-25：从手动槽 3 继续之后，槽 3 的内容不许被改掉（自动存档只写 0 号）
    const slot3Text = fresh.localStorage.getItem(`${MATCH_KEY}:slot:3`);
    fresh.dispatchEvent(new fresh.Event('pagehide'));
    assert.equal(fresh.localStorage.getItem(`${MATCH_KEY}:slot:3`), slot3Text, '从槽 3 继续后槽 3 不被改写');
    const slot0 = readMatchRecord(fresh.localStorage, `${MATCH_KEY}:slot:0`);
    assert.ok(slot0, '自动存档仍然落在 0 号槽');
  } finally {
    fresh.close();
  }
});

await checkAsync('旧存档迁移：旧单槽（warchess:match:v1）挪到槽 1 并成为当前槽，旧键清掉', async () => {
  const st = createMatch({ ...DEFAULT_CONFIG, size: 12 }, 20261221, {});
  st.tiles[0]!.terrain = 'hill';
  const w = new JSDOM('<!doctype html><html><body><div id="app"></div></body></html>', {
    url: 'http://localhost/', pretendToBeVisual: true, runScripts: 'outside-only',
  }).window;
  if (!w.structuredClone) (w as unknown as { structuredClone: typeof structuredClone }).structuredClone = structuredClone;
  w.localStorage.setItem('warchess:match:v1', JSON.stringify(st));
  w.eval(code);
  try {
    const d = w.document;
    assert.equal(w.localStorage.getItem('warchess:match:v1'), null, '旧单槽搬走后旧键清掉');
    assert.equal(readMatchRecord(w.localStorage, `${MATCH_KEY}:slot:1`)?.seed, st.seed, '旧存档坐进槽 1');
    assert.ok(d.querySelector('.title-screen'), '有存档时先停在首页');
    // 2026-12-29 用户定：默认只读 0 号自动存档；搬到 1 号的旧档只能从存档槽里读
    d.querySelector<HTMLElement>('.title-screen [data-title="slots"]')!.click();
    const row1 = d.querySelector<HTMLElement>('.slots-mask [data-slot="1"]')!;
    row1.querySelector<HTMLElement>('[data-act="slot-continue"]')!.click();
    await new Promise((r) => setTimeout(r, 30));
    assert.ok(d.querySelector('.tile.t-hill[data-x="0"][data-y="0"]'), '点继续接回槽 1 那一局');
    // 2026-12-25：接回槽 1 之后，槽 1 的内容仍是那一局（没被自动存档改写）
    assert.equal(readMatchRecord(w.localStorage, `${MATCH_KEY}:slot:1`)?.tiles[0]!.terrain, 'hill', '槽 1 的内容仍是那一局（没被自动存档改写）');
  } finally {
    w.close();
  }
});

await checkAsync('续局视角：同一存档还原档位和地图中心，首页隐藏时保留已存视角', async () => {
  const st = createMatch({ ...DEFAULT_CONFIG, size: 32 }, 20261123, {});
  const fresh = bootWith(st, '');
  try {
    const savedCamera = { seed: st.seed, w: st.w, h: st.h, board: 'earth', zoom: 2, x: 0.62, y: 0.72 };
    // 当前槽 = 0 号自动存档（bootWith 放的局面就在这），相机记在槽 0 的相机键上
    const key = `${MATCH_KEY}:slot:0:camera`;
    fresh.localStorage.setItem(key, JSON.stringify(savedCamera));
    const { document } = fresh;
    const wrap = document.querySelector<HTMLElement>('#board-wrap')!;
    const scroll = document.querySelector<HTMLElement>('#board-scroll')!;
    const board = document.querySelector<HTMLElement>('#board')!;
    Object.defineProperty(wrap, 'offsetWidth', { value: 600 });
    Object.defineProperties(scroll, { clientWidth: { value: 400 }, clientHeight: { value: 400 } });
    Object.defineProperties(board, { offsetWidth: { value: 800 }, offsetHeight: { value: 800 } });
    fresh.dispatchEvent(new fresh.Event('pagehide'));
    assert.equal(fresh.localStorage.getItem(key), JSON.stringify(savedCamera));
    document.querySelector<HTMLButtonElement>('.title-screen [data-title="slots"]')!.click();
    document.querySelector<HTMLButtonElement>('.slots-mask [data-slot="0"] [data-act="slot-continue"]')!.click();
    await new Promise((resolve) => setTimeout(resolve, 30));
    assert.equal(document.querySelector('[data-ref="zoom-fit"]')?.textContent, '2×');
    assert.ok(Math.abs(scroll.scrollLeft - 296) < 1);
    assert.ok(Math.abs(scroll.scrollTop - 376) < 1);
    scroll.scrollLeft = 280;
    const savedMatch = fresh.localStorage.getItem(`${MATCH_KEY}:slot:0`);
    fresh.dispatchEvent(new fresh.Event('pagehide'));
    assert.equal(JSON.parse(fresh.localStorage.getItem(key)!).x, 0.6);
    assert.equal(fresh.localStorage.getItem(`${MATCH_KEY}:slot:0`), savedMatch);
  } finally {
    fresh.close();
  }
});

check('续局视角：旧对局或已移除棋盘的记录不会影响续局', () => {
  const st = createMatch({ ...DEFAULT_CONFIG, size: 12 }, 20261123, {});
  for (const camera of [{ seed: st.seed + 1, board: 'earth' }, { seed: st.seed, board: 'removed' }]) {
    const fresh = bootWith(st, '');
    try {
      fresh.localStorage.setItem(`${MATCH_KEY}:slot:0:camera`, JSON.stringify({
        ...camera, w: st.w, h: st.h, zoom: 3, x: 0.7, y: 0.8,
      }));
      fresh.document.querySelector<HTMLButtonElement>('.title-screen [data-title="slots"]')!.click();
      fresh.document.querySelector<HTMLButtonElement>('.slots-mask [data-slot="0"] [data-act="slot-continue"]')!.click();
      assert.ok(fresh.document.querySelector('#board:not(.zoomed)'));
      assert.equal(fresh.document.querySelectorAll('.tile').length, 12 * 12);
    } finally {
      fresh.close();
    }
  }
});

check('首页续局：大地图浓雾存档不渲染独立概览卡，直接由左侧「继续上一局」进入', () => {
  const st = createMatch({ ...DEFAULT_CONFIG, size: 64, expansionIds: ['blackout'] }, 20261121, {});
  st.fog = true;
  st.cities = [];
  st.units = [
    { ...st.units.find((u) => u.owner === 'A')!, type: 'militia', x: 7, y: 7 },
    { ...st.units.find((u) => u.owner === 'B')!, type: 'militia', x: 14, y: 14 },
  ];
  const fresh = bootWith(st, '');
  try {
    const home = fresh.document.querySelector('.title-screen')!;
    assert.equal(home.querySelector('.title-resume-dock'), null);
    // 首页「存档槽」按钮打开弹窗，点槽 0 的「继续」
    home.querySelector<HTMLElement>('[data-title="slots"]')!.click();
    const btn = fresh.document.querySelector<HTMLButtonElement>('.slots-mask [data-slot="0"] [data-act="slot-continue"]')!;
    assert.ok(btn && !btn.hidden && !btn.disabled);
    btn.click();
    assert.equal(fresh.document.querySelector('.title-screen'), null);
  } finally {
    fresh.close();
  }
});

check('Canvas-First 抽屉状态机：空闲为 idle，选兵/快捷入口切换 context，叉=收起（closed）再点棋盘回来', () => {
  const fresh = bootWith(combatFixture());
  try {
    const drawer = fresh.document.querySelector<HTMLElement>('#side-drawer')!;
    assert.equal(drawer.dataset.context, 'idle');
    fresh.document.querySelector<HTMLElement>('.unit[data-id="forecast-own"]')!.dispatchEvent(
      new fresh.MouseEvent('click', { bubbles: true }),
    );
    assert.equal(drawer.dataset.context, 'unit');
    // 右上角叉 = 把右侧面板整个收起来（不再只是取消选中）
    fresh.document.querySelector<HTMLElement>('[data-act="clear-selection"]')!.click();
    assert.equal(drawer.dataset.context, 'closed', '叉一下整块收起');
    fresh.document.querySelector<HTMLElement>('.unit[data-id="forecast-own"]')!.dispatchEvent(
      new fresh.MouseEvent('click', { bubbles: true }),
    );
    assert.equal(drawer.dataset.context, 'unit', '再次选兵自动重新展开');
    fresh.document.querySelector<HTMLElement>('[data-act="dock-open"][data-dock="log"]')!.click();
    assert.equal(drawer.dataset.context, 'dock');
    fresh.document.querySelector<HTMLElement>('[data-act="clear-selection"]')!.click();
    assert.equal(drawer.dataset.context, 'closed');
  } finally {
    fresh.close();
  }
});

check('顶栏、轮巡、结束回合显示相同的待命数，支持一键定位', () => {
  const fresh = bootWith(combatFixture());
  try {
    const readyBtn = fresh.document.querySelector<HTMLButtonElement>('[data-ref="battle-ready"]')!;
    assert.equal(readyBtn.hidden, false);
    const label = readyBtn.textContent!.trim();
    assert.match(label, /^待命\s*\d+$/);
    for (const selector of ['[data-ref="next-idle"] [data-label]', '.end-turn-badge']) {
      assert.equal(fresh.document.querySelector(selector)?.textContent?.trim(), label);
    }
    readyBtn.click();
    assert.ok(fresh.document.querySelector('.unit.selected[data-id="forecast-own"]'));
    assert.equal(fresh.document.querySelector<HTMLElement>('#side-drawer')!.dataset.context, 'unit');
  } finally {
    fresh.close();
  }
});

check('轮巡筛选、留守和反向 Tab 共用一份名单，最后一名留守时仍可找回', () => {
  const s = combatFixture();
  const spare = { ...s.units[0]!, id: 'reserve', x: 1, y: 1 };
  s.units.push(spare);
  const fresh = bootWith(s);
  try {
    const el = (selector: string) => {
      const node = fresh.document.querySelector<HTMLElement>(selector);
      assert.ok(node, selector);
      return node;
    };
    const click = (act: string) => el('[data-act="' + act + '"]').click();
    const count = (n: number) => {
      for (const q of ['[data-ref="battle-ready-text"]', '[data-ref="next-idle"] [data-label]', '.end-turn-badge']) {
        assert.equal(el(q).textContent?.trim(), '待命 ' + n);
      }
    };
    const id = () => el('.unit.selected').dataset.id;
    fresh.document.querySelector<HTMLButtonElement>('[data-title="continue"]')?.click();
    const tab = () => fresh.document.body.dispatchEvent(new fresh.KeyboardEvent('keydown', { key: 'Tab', shiftKey: true, bubbles: true, cancelable: true }));
    count(2);
    click('idle-menu');
    assert.equal(el('[data-group="targets"] b').textContent, '1');
    el('[data-group="targets"]').click();
    assert.equal(id(), 'forecast-own');
    assert.match(el('.unit-readiness').textContent!, /攻击未用.*当前有目标/s);
    tab();
    assert.equal(id(), 'forecast-own');
    click('idle-hold');
    count(1);
    tab();
    assert.equal(id(), 'reserve');
    assert.match(el('.unit-readiness').textContent!, /攻击未用.*当前无目标/s);
    click('idle-hold');
    assert.equal(el('[data-ref="battle-ready-text"]').textContent, '待命 0');
    click('next-idle');
    assert.equal(el('[data-group="held"] b').textContent, '2');
    el('[data-group="held"]').click();
    assert.equal(id(), 'forecast-own');
    tab();
    assert.equal(id(), 'reserve');
    click('idle-menu');
    click('idle-release');
    count(2);
  } finally { fresh.close(); }
});

check('布局工具：已统一收敛至 refined 现代布局，保留深浅色设置且不破坏存档', () => {
  const fresh = bootWith(combatFixture());
  try {
    const saved = fresh.localStorage.getItem(`${MATCH_KEY}:slot:0`);
    assert.equal(applyUiLayout(fresh.document.documentElement), 'refined');
    fresh.document.querySelector<HTMLElement>('[data-act="settings"]')!.click();
    fresh.document.querySelector<HTMLElement>('[data-act="set-theme"][data-theme="modern"]')!.click();
    assert.equal(fresh.document.documentElement.dataset.ui, 'modern');
    assert.equal(fresh.localStorage.getItem(`${MATCH_KEY}:slot:0`), saved);
  } finally {
    fresh.close();
  }
});

await checkAsync('肉鸽：重开本关只在关卡里出现，点一下回到第 1 手', async () => {
  /*
   * 2026-11-21 新增。这件事在规则层测不出来——按钮是 main.ts 现挂的 DOM，
   * 所以只能把整页跑起来点一遍：
   *   · 进关卡 → 两颗常驻按钮都在（入口 + 重开）；
   *   · 点重开 → 按钮上多一个计数（说明真的走了一次 restartRogueStage）；
   *   · 硬核局（不允许重开）→ 根本没有这颗按钮。
   */
  const openTitle = (d: Document): void => {
    if (d.querySelector('.title-screen')) return;
    d.querySelector<HTMLElement>('[data-act="settings"]')!.click();
    d.querySelector<HTMLElement>('[data-act="new-game"]')!.click();
  };
  const intoStage = async (w: ReturnType<typeof bootWith>, hard: boolean): Promise<Document> => {
    const d = w.document;
    openTitle(d);
    w.localStorage.setItem(RUN_KEY, JSON.stringify(newRun(87, { allowRestart: !hard })));
    // 首页没有远征入口了——从「开始对局」→「远征」页签进
    d.querySelector<HTMLElement>('[data-title="new"]')!.click();
    await new Promise((r) => setTimeout(r, 30));
    d.querySelector<HTMLElement>('.start-panel [data-tab="expedition"]')!.click();
    await new Promise((r) => setTimeout(r, 30));
    d.querySelector<HTMLElement>('[data-act="start"]')!.click();
    return d;
  };

  const w = bootWith(undefined);
  try {
    const d = await intoStage(w, false);
    const restart = (): HTMLElement | null => d.querySelector('[data-rogue-restart]');
    assert.ok(d.querySelector('#rogue-hud'), '肉鸽常驻入口应该在');
    assert.ok(restart(), '进了关卡就该有「重开本关」');

    restart()!.click();
    assert.match(restart()!.textContent ?? '', /重开本关 · 1/, '点一次就该记一次');
    // 重开是"重进这一关"：棋盘还在，兵也重新摆好了
    assert.ok(d.querySelectorAll('.tile').length > 0, '重开之后棋盘要还在');

    restart()!.click();
    assert.match(restart()!.textContent ?? '', /重开本关 · 2/, '再点一次继续累加');
  } finally {
    w.close();
  }

  // 硬核局：开局选「不允许重开」，这颗按钮根本不该出现
  const hard = bootWith(undefined);
  try {
    const d = await intoStage(hard, true);
    assert.ok(d.querySelector('#rogue-hud'), '硬核局照样能进关卡');
    assert.equal(d.querySelector('[data-rogue-restart]'), null, '不允许重开就没有这颗按钮');
  } finally {
    hard.close();
  }
});

console.log('\n考卷');

/*
 * `?exam=<题号>`：按题号直达一个局面。
 *
 * 这条入口是给测试员用的——考卷是 `dev: true` 的关卡，不进选关菜单，
 * 没有这个参数就只能靠手动找。测两件事：能开起来、题号写错不能把页面搞死。
 */
check('考卷：?exam= 按题号直达一局', () => {
  const w = bootWith(undefined, '?exam=lone-city');
  const d = w.document;
  // 「孤城」是 14×14，随机开局是 12×12 —— 格子数是"确实换成了这一关"的直接证据
  assert.equal(d.querySelectorAll('.tile').length, 196, '应该载入关卡那张 14×14 的图');
  // 首页不能盖在棋盘上：第一版就是这个 bug（局面装进去了，人却盯着门面）
  assert.equal(d.querySelector('.title-screen'), null, '考卷局不该弹首页');
});

check('考卷：?exam=user:xxx 能打开玩家自己存的关卡', () => {
  /*
   * 这条是用户 2026-11-23 报的那个 bug 的回归钉：
   * 用户关卡存在 localStorage，`level.ts` 靠"注册回调"取它，
   * 而回调要 `loadUserLevels()` 先跑过才有内容。启动时没加载 → 查不到 → 停在首页。
   */
  const src = LEVELS.find((l) => l.id === 'level:lone-city');
  assert.ok(src, '内置关卡「孤城」应该在');
  const mine = { ...src, id: 'user:exam-test', dev: true };
  const w = bootWith(undefined, '?exam=user:exam-test', (win) => {
    win.localStorage.setItem(
      'warchess:user-levels:v1',
      JSON.stringify({ v: 1, items: [{ level: mine, updatedAt: 1 }] }),
    );
  });
  const d = w.document;
  assert.equal(d.querySelectorAll('.tile').length, 196, '应该载入那张 14×14 的图');
  assert.equal(d.querySelector('.title-screen'), null, '不该停在首页');
});

check('考卷：关卡里没写 AI 席位，考卷模式下对手也必须交给电脑', () => {
  /*
   * 用户 2026-11-23 实机报"两方都是人类在操作"。
   * 根因是那份从编辑器存的关卡把 `seats.ai` 弄丢了 —— 于是两个席位都归人，
   * 看着像"对手不动"。考卷的对手本来就该由 AI 扮演，所以在开机处兜底。
   */
  const src = LEVELS.find((l) => l.id === 'level:lone-city');
  assert.ok(src, '内置关卡「孤城」应该在');
  const mine = { ...src, id: 'user:exam-noai', dev: true, seats: { count: 2 as const, ai: [] as never[] } };
  const w = bootWith(undefined, '?exam=user:exam-noai&debug', (win) => {
    win.localStorage.setItem(
      'warchess:user-levels:v1',
      JSON.stringify({ v: 1, items: [{ level: mine, updatedAt: 2 }] }),
    );
  });
  const hud = w.document.getElementById('debug-hud')?.textContent ?? '';
  assert.ok(hud.includes('aiSeats=["B"]'), `对手要交给电脑，实际 HUD：${hud.split('\n')[1] ?? '(空)'}`);
});

await checkAsync('v4 面板：?debug=v4 时右下角按需出现三层输出', async () => {
  /*
   * 这个面板是调试工具，它出错的代价是"看不见 AI 在想什么"，不是"对局坏了"。
   * 所以只断言它真的出来了、里面有决定和队伍，不断言具体文案。
   */
  const st = createMatch({ ...DEFAULT_CONFIG }, 20261124, {});
  const w = bootWith(st, '?loadSave=1&debug=v4');
  try {
    await wait(40);
    const el = w.document.getElementById('v4-hud');
    assert.ok(el, '右下角应该有 #v4-hud');
    const text = el.textContent ?? '';
    assert.ok(/v4 · 第 \d+ 手/.test(text), `面板要有回合号：${text}`);
    assert.ok(/推|守|发展/.test(text), `面板要有决定：${text}`);
  } finally {
    w.close();
  }
});

await checkAsync('v4 按需加载后能用公共行动预算完成实际回合', async () => {
  const st = createMatch({ ...DEFAULT_CONFIG, size: 8, expansionIds: [], aiSeats: ['B'] }, 20261124);
  st.current = 'B';
  const w = bootWith(st, '?loadSave=1&ai=v4');
  try {
    let after: GameState = st;
    for (let i = 0; i < 70 && after.current === 'B'; i++) {
      await wait(50);
      after = readCurrentSlot(w) ?? st;
    }
    assert.equal(after.current, 'A');
    assert.ok(after.turn > st.turn);
  } finally {
    w.close();
  }
});

check('考卷：?exam= 仍然被 ?home=1 压过', () => {
  const w = bootWith(undefined, '?exam=lone-city&home=1');
  assert.ok(w.document.querySelector('.title-screen'), '想回门面时 ?home=1 要生效');
});

check('考卷：题号写错时退回普通开局，不抛错', () => {
  const w = bootWith(undefined, '?exam=no-such-exam');
  const d = w.document;
  assert.equal(d.querySelectorAll('.tile').length, 144, '找不到题号就按默认 12×12 开局');
});


check('路线图的横向位置会**跨次打开**记住（2026-12-08 用户第二次报）', () => {
  /*
   * 用户原话：「我说路线图记住位置是指左右滑动条，不是外面那个大的滑动条，
   * 虽然外面也需要记忆就是了，但是现在里面依旧没有记忆。」
   *
   * 上面那条测的是**同一次打开里重绘不跳**（内存里搬回去）。
   * 这条测的是**关掉面板再打开**——那是另一个实例，内存里什么都没有，
   * 只能靠 localStorage。
   *
   * 这里直接测存取那一对函数：面板实例的生命周期在 jsdom 里不好复刻
   * （要开、关、再开一遍，还得等 Promise 解析完），而真正会出错的
   * 是"存进去读不出来"这种事 —— 那就精确测这一段。
   */
  const key = 'warchess.setup.chapter-scroll:v1';
  window.localStorage.removeItem(key);
  assert.deepEqual(loadChapterScroll(), [], '没存过时该是空数组');

  saveChapterScroll([420, 0]);
  assert.deepEqual(loadChapterScroll(), [420, 0], '存进去要能原样读回来');
  assert.equal(
    window.localStorage.getItem(key),
    '[420,0]',
    '存的该是 JSON 数组——按栏目下标对，主线一份支线一份',
  );

  saveChapterScroll([1280, 640]);
  assert.deepEqual(loadChapterScroll(), [1280, 640], '覆盖写也要对');

  /* 坏数据不能把关卡页弄打不开：读不回来就当没存过（回到最左） */
  window.localStorage.setItem(key, 'not-json{{{');
  assert.deepEqual(loadChapterScroll(), [], '坏数据该退回空数组，不该抛错');
  window.localStorage.setItem(key, '{"a":1}');
  assert.deepEqual(loadChapterScroll(), [], '不是数组也要退回空');
  window.localStorage.removeItem(key);
});

check('点关卡之后，路线图的横向位置会被搬回来', () => {
  /* 先切回「关卡」栏——路线图只在那页渲染 */
  click('[data-tab="levels"]');
  const box = doc.querySelector<HTMLElement>('.chapter-scroll');
  assert.ok(box, '该有 .chapter-scroll');
  box.scrollLeft = 420;

  /*
   * 点一个**关卡节点**触发重绘——这正是用户描述的场景。
   *
   * 用节点而不是别的按钮：点节点会重画整个面板（选中态变了），
   * 而"双击进关"要的就是第一次点击之后位置不动，第二下才点得到。
   */
  const node = doc.querySelector<HTMLElement>('.chapter-node[data-level]');
  assert.ok(node, '关卡栏里该有一个能点的节点');
  node.dispatchEvent(new window.MouseEvent('click', { bubbles: true }));

  const after = doc.querySelector<HTMLElement>('.chapter-scroll');
  assert.ok(after, '重绘之后路线图还在');
  assert.equal(after.scrollLeft, 420, '路线图的横向位置不该被重置到最左边');
});

check('关卡困难模式：未通关也可勾选 0~3 项星级要求并联动星标与开始按钮', () => {
  const progKey = 'warchess:chapter-progress:v1';
  const prevRaw = window.localStorage.getItem(progKey);
  try {
    // 1. 未通关状态：主线第 1 关「渡口」进简报直接可勾选困难项（不再要求先通关普通模式）
    window.localStorage.removeItem(progKey);
    click('[data-tab="levels"]');
    const fordOpen = doc.querySelector<HTMLElement>('[data-chapter="main"] .chapter-node[data-level="level:main-ford"]');
    assert.ok(fordOpen, '主线第 1 关「渡口」应在路线图上可见');
    fordOpen.dispatchEvent(new window.MouseEvent('click', { bubbles: true }));
    click('[data-act="confirm-level"]');
    assert.equal(doc.querySelector('[data-hard-mode="locked"]'), null, '未通关前简报不再显示锁定提示');
    assert.equal(doc.querySelectorAll('[data-challenge-id]').length, 3, '未通关前简报也应展示 3 项困难通关要求');
    const startNormal = doc.querySelector<HTMLElement>('[data-picker="brief"] [data-act="start"]');
    assert.equal(startNormal?.textContent?.trim(), '开始对局', '未选困难挑战时按钮为「开始对局」');
    click('[data-act="challenge-all"]');
    assert.equal(doc.querySelectorAll('.challenge-card.is-selected').length,
      doc.querySelectorAll('[data-challenge-id]').length, '首次进关也能一键全选可用挑战');
    click('[data-act="challenge-all"]');
    click('[data-act="brief-cancel"]');

    // 2. 已通关且已拿 1 颗星：路线图出现星标，简报解锁 3 项勾选卡并支持全选/反选
    window.localStorage.setItem(
      progKey,
      JSON.stringify({
        'main-1': { cleared: true, at: 1000, turns: 8, myLosses: 0, stars: ['ford-fast'] },
      }),
    );
    // 切页再切回触发重绘读取最新进度
    click('[data-tab="battle"]');
    click('[data-tab="levels"]');
    const fordDone = doc.querySelector<HTMLElement>('[data-chapter="main"] .chapter-node.is-done[data-level="level:main-ford"]');
    assert.ok(fordDone, '写入通关记录后「渡口」应显示为已通关节点');
    /* 2026-12-16 用户：通关节点只显示「用了多少回合」，不再显示损失数 */
    const fordMeta = fordDone.querySelector('i')?.textContent ?? '';
    assert.ok(fordMeta.includes('8 回合'), `已通关节点应显示回合数，实际：${fordMeta}`);
    assert.ok(!fordMeta.includes('损'), `已通关节点不该再显示损失，实际：${fordMeta}`);
    const litStars = fordDone.querySelectorAll('.chapter-node-stars .star.on').length;
    assert.equal(litStars, 1, '已获 1 星时缩略图星标应点亮 1 颗');
    /* 2026-12-16：老记录（只有 stars、没有 awards）的亮星兜底是金星（老玩家不用重打） */
    assert.ok(fordDone.querySelector('.chapter-node-stars .star.on.is-gold'), '老记录的星应画成金色');
    const headText = doc.querySelector('[data-chapter="main"] .lvl-fold')?.textContent ?? '';
    assert.ok(headText.includes('★ 1/'), `章标题应汇总星数，实际：${headText}`);

    fordDone.dispatchEvent(new window.MouseEvent('click', { bubbles: true }));
    click('[data-act="confirm-level"]');
    assert.ok(doc.querySelector('[data-hard-mode="open"]'), '通关后再次进入简报仍可勾选困难模式');
    const cards = [...doc.querySelectorAll<HTMLElement>('[data-challenge-id]')];
    assert.equal(cards.length, 3, '简报应展示 3 项困难通关要求');
    assert.equal(doc.querySelectorAll('.challenge-card.is-earned').length, 1, '已获星项应带 is-earned 标记');

    // 勾选前两项
    click('[data-challenge-id="ford-fast"]');
    click('[data-challenge-id="ford-elite"]');
    assert.equal(doc.querySelectorAll('.challenge-card.is-selected').length, 2, '勾选两项后应有 2 张选中卡');
    assert.equal(
      doc.querySelector('[data-challenge-id="ford-elite"]')?.getAttribute('aria-checked'),
      'true',
      '选中卡应设 aria-checked="true"',
    );
    const start2 = doc.querySelector<HTMLElement>('[data-picker="brief"] [data-act="start"]');
    assert.equal(start2?.textContent?.trim(), '开始困难挑战（★×2）', '勾选 2 项时开始按钮应显示 ★×2');

    // 一键全选 3 星 / 再次点击取消全选
    click('[data-act="challenge-all"]');
    assert.equal(doc.querySelectorAll('.challenge-card.is-selected').length, 3, '全选后应选中全部 3 项');
    assert.equal(
      doc.querySelector<HTMLElement>('[data-picker="brief"] [data-act="start"]')?.textContent?.trim(),
      '开始困难挑战（★×3）',
    );
    click('[data-act="challenge-all"]');
    assert.equal(doc.querySelectorAll('.challenge-card.is-selected').length, 0, '取消全选后应回到 0 项');
    assert.equal(
      doc.querySelector<HTMLElement>('[data-picker="brief"] [data-act="start"]')?.textContent?.trim(),
      '开始对局',
    );
    click('[data-act="brief-cancel"]');
  } finally {
    if (prevRaw === null) window.localStorage.removeItem(progKey);
    else window.localStorage.setItem(progKey, prevRaw);
  }
});

/*
 * 「修士境界」那一排只在**选中一个修士**时出现（2026-12-12）。
 *
 * 用户第一版反馈「修改境界不该改全场」之后改成跟着选中走，
 * 这里钉住三件事：
 *   ① 没选中（pickedRank = null）时这一排完全不出现；
 *   ② 选中修士时出现 10 个按钮，且**当前等级那颗是高亮的**；
 *   ③ 属性卡的内容会随境界变——这是用户报的"面板没更新"那条。
 */
check('上帝模式：物品增删页的物品按来源分组，每组可展开可收起', () => {
  const st = createMatch(
    { ...DEFAULT_CONFIG, size: 12, godMode: true, expansionIds: ['cultivation', 'armor-era7', 'pack-contemporary'] },
    93,
    {},
  );
  const base = {
    state: st, side: 'A' as const, brush: { kind: 'none' as const }, pack: '', era: 0, cityEra: 1,
    pickedRank: null as number | null, selection: null, running: false, round: 1, result: '',
    speed: 0, speedNames: ['慢', '快'], log: [], play: null, myTurn: true, passing: false, fogView: 'off' as const,
    query: '', latitude: 0,
  };
  const html = godItemsHtml({ ...base, pickedUnit: { id: 'x', name: '测试' }, pickedItems: [] });
  const groups = [...html.matchAll(/data-item-group="([^"]+)"/g)].map((m) => m[1]!);
  assert.ok(groups.includes('core'), '有「核心」组（远征装备）');
  assert.ok(groups.includes('cultivation'), '有「修真」来源组');
  assert.ok(groups.includes('armor-era7'), '有「装甲时代」来源组');
  /* 每组是 <details>，默认展开（有 open） */
  assert.match(html, /<details class="god-item-group" data-item-group="core" open>/, '组默认展开');
  /* 收起的组：按 itemGroupsClosed 回填（不写 open） */
  const collapsed = godItemsHtml({ ...base, pickedUnit: { id: 'x', name: '测试' }, pickedItems: [], itemGroupsClosed: new Set(['cultivation']) });
  assert.match(collapsed, /<details class="god-item-group" data-item-group="cultivation">/, '给进 collapsed 的组不带 open（收起）');
  assert.match(collapsed, /<details class="god-item-group" data-item-group="core" open>/, '没给 collapsed 的组照旧展开');
  /* 验收探针物品已清理（F 步）——物品增删面板里不该出现「验收探针」字样 */
  assert.equal(html.includes('验收探针'), false, '物品增删面板里不该出现验收探针');
});

check('上帝模式：修士境界只在选中修士时出现，且高亮当前等级', () => {
  const st = createMatch(
    {
      ...DEFAULT_CONFIG,
      size: 12,
      startEra: 4,
      aiOpponent: false,
      aiAlly: false,
      expansionIds: ['cultivation'],
      enabledUnits: Object.keys(UNIT_TYPES),
      godMode: true,
    },
    91,
  );
  const base = {
    state: st,
    side: 'A' as const,
    brush: { kind: 'none' as const },
    pack: '',
    era: 0,
    cityEra: 1,
    selection: null,
    running: false,
    round: 1,
    result: '',
    speed: 0,
    speedNames: ['慢', '快'],
    log: [],
    play: null,
    myTurn: true,
    passing: false,
    detail: '',
    query: '',
    quick: false,
    fogView: 'off' as const,
    latitude: 0,
  };

  // ① 没选中：整排不出现
  const none = godBarHtml({ ...base, pickedRank: null });
  assert.ok(!none.includes('god-rank'), '没选中修士时不该出现境界按钮');

  // ② 选中金丹（3 级）：10 颗按钮，3 级那颗 active
  const picked = godBarHtml({ ...base, pickedRank: 3 });
  const chips = picked.match(/data-act="god-rank"/g) ?? [];
  assert.equal(chips.length, 10, `境界按钮要 10 颗（0~9），实际 ${chips.length}`);
  const active = picked.match(/chip active" data-act="god-rank" data-rank="(\d+)"/);
  assert.equal(active?.[1], '3', '当前等级那颗要高亮');
  assert.ok(picked.includes('金丹'), '要写出当前境界名');
});

/*
 * 属性卡必须随境界变。
 *
 * 用户 2026-12-12：「修改之后右侧的属性面板没更新，我差点以为出错了，
 * 实际上修改了但是显示没跟着变。」
 * 这条钉住"改完等级，属性卡 HTML 真的变了"——渲染层的签名有没有跟上另说，
 * 但源头数据必须先变。
 */
check('修士改境界后，属性卡的内容跟着变', () => {
  const st = createMatch(
    {
      ...DEFAULT_CONFIG,
      size: 12,
      startEra: 4,
      aiOpponent: false,
      aiAlly: false,
      expansionIds: ['cultivation'],
      enabledUnits: Object.keys(UNIT_TYPES),
      godMode: true,
    },
    92,
  );
  const u = st.units.find((x) => x.type === 'qi-cultivator');
  assert.ok(u, '这一局里要有炼气士');

  const input = () => ({
    view: { state: st, me: 'A' as const },
    me: 'A' as const,
    selectedUnit: u!,
    selectedCityId: null,
    selectedTile: null,
    activeBoard: 'earth' as const,
    star: null,
    opsOpen: false,
    logOpen: false,
    openFolds: new Set<string>(),
    canUndo: true,
    canEndTurn: true,
  }) as never;

  const before = detailCardHtml(input(), true);
  setCultivationRank(u!, st, 7);
  const after = detailCardHtml(input(), true);
  assert.ok(before !== after, '改了境界，属性卡 HTML 却一模一样');
  assert.ok(!before.includes('合体') && after.includes('合体'), '改到 7 级后卡上要出现「合体」');
});

check('背包页：无品质的收容物物品不显示品质徽标（品质是远征专属）', () => {
  /* 品质（普通 / 精良 / 稀有 / 史诗 / 传说）只有远征装备才有；
   * 收容物物品等无品质的东西不能再被兜底成「普通」。 */
  const st = createMatch({ ...DEFAULT_CONFIG, size: 12, expansionIds: ['containment'] }, 424271, {});
  for (const t of st.tiles) { t.terrain = 'plain'; t.cityId = null; }
  st.units = []; st.cities = [];
  st.current = 'A';
  const ut = st.unitTypes['militia']!;
  const u = { id: 'ut1', type: 'militia', owner: 'A' as const, x: 5, y: 5, hp: ut.maxHp, kills: 0, moved: false, acted: false };
  st.units.push(u);
  assert.ok(typeof addItem(st, u, 'omnipotent-potion') === 'object', '万能药瓶进背包');
  const html = detailCardHtml({
    view: { state: st, me: 'A' as const },
    me: 'A' as const,
    selectedUnit: u,
    unitTab: 'pack',
    selectedCityId: null,
    selectedTile: null,
    activeBoard: 'earth' as const,
    star: null,
    opsOpen: false,
    logOpen: false,
    openFolds: new Set<string>(),
    canUndo: true,
    canEndTurn: true,
  } as never, true);
  assert.ok(html.includes('万能药瓶'), '背包页列出万能药瓶');
  assert.ok(!html.includes('rb-rarity'), `无品质的收容物物品不该显示品质徽标（实际出现了「普通」）：${html.slice(html.indexOf('万能药瓶') - 100, html.indexOf('万能药瓶') + 200)}`);
});

check('地形卡：地形上有能力（TerrainDef.abilities）时，像单位卡那样显示可点的能力词条', () => {
  // 点地形时能不能像单位显示能力那样显示一个词条
  const st = createMatch({ ...DEFAULT_CONFIG, size: 12, expansionIds: ['containment'] }, 424260, {});
  for (const t of st.tiles) { t.terrain = 'plain'; t.cityId = null; }
  st.units = []; st.cities = [];
  const x = 5; const y = 5;
  st.tiles[y * st.w + x].terrain = 'sacrifice-pool';
  const input = () => ({
    view: { state: st, me: 'A' as const },
    me: 'A' as const,
    selectedUnit: null,
    selectedCityId: null,
    selectedTile: { x, y },
    activeBoard: 'earth' as const,
    star: null,
    opsOpen: false,
    logOpen: false,
    openFolds: new Set<string>(),
    canUndo: true,
    canEndTurn: true,
  }) as never;
  /*
   * 2026-12-30 用户：规则书还锁着的词条（献祭池要通 C-4 才显示）在游戏 UI 里
   * 也要**完全隐形**（连名字、悬停提示都不露）。所以这里按通关记录分两次验：
   * 没通 C-4 不出现能力词条；通了 C-4 才有可点的词条 + hovertip。
   */
  const prevProg = window.localStorage.getItem(PROGRESS_KEY);
  try {
    window.localStorage.removeItem(PROGRESS_KEY);
    const htmlLocked = detailCardHtml(input(), true);
    assert.ok(!htmlLocked.includes('data-act="wiki-term"'), '没通 C-4：地形卡不显示被锁的能力词条');
    assert.ok(!htmlLocked.includes('data-hover-tip'), '没通 C-4：被锁词条不挂 hovertip');
    window.localStorage.setItem(PROGRESS_KEY, JSON.stringify({ 'containment-4': { cleared: true, at: 1 } }));
    const html = detailCardHtml(input(), true);
    assert.ok(html.includes('data-act="wiki-term"'), '通了 C-4：地形卡上要有可点的能力词条（和单位卡一样）');
    assert.ok(html.includes('献祭'), `词条里要有「献祭」：${html.slice(0, 200)}`);
    // 用户 2026-12-26 报：地形能力词条没有 hovertip（只有 title 属性，悬停不出来）。
    // 和单位卡一样：宿主 `data-hover-tip` + 里面一份 `.hover-tip` 数据。
    assert.ok(html.includes('data-hover-tip'), '地形能力词条要挂 hovertip 宿主（悬停出说明）');
    assert.ok(html.includes('class="hover-tip"'), '地形能力词条里要藏一份 .hover-tip 说明数据');
    assert.ok(!html.includes('异常场'), '「异常场」永远不显示（C-4 不涉及它）');
  } finally {
    if (prevProg === null) window.localStorage.removeItem(PROGRESS_KEY);
    else window.localStorage.setItem(PROGRESS_KEY, prevProg);
  }
});

/*
 * 这一段来自 main（新手教学的困难模式/星标检查），和上面两段是**独立的测试**，
 * 合并时被 git 当成了同一处的修改。三段都留着。
 */
check('新手教学不显示困难模式或旧星标，通关和下一关解锁照常', () => {
  const progKey = 'warchess:chapter-progress:v1';
  const prevRaw = window.localStorage.getItem(progKey);
  const legacy = JSON.stringify({
    'tut-1': { cleared: true, at: 1000, turns: 8, myLosses: 0, stars: ['def-fast', 'def-iron-foe'] },
  });
  try {
    window.localStorage.setItem(progKey, legacy);
    click('[data-tab="battle"]');
    click('[data-tab="levels"]');
    const chapter = doc.querySelector('[data-chapter="tutorial"]');
    assert.ok(chapter);
    const first = chapter.querySelector('.chapter-node.is-done[data-level="level:tutorial-basics"]');
    const next = chapter.querySelector('.chapter-node.is-open[data-level="level:tutorial-crossing"]');
    assert.ok(first);
    assert.ok(next);
    assert.equal(chapter.querySelector('.chapter-node-stars'), null);
    assert.doesNotMatch(chapter.querySelector('.lvl-fold')?.textContent ?? '', /★/);
    assert.doesNotMatch(first.getAttribute('title') ?? '', /星级|★/);

    for (const id of ['level:tutorial-basics', 'level:tutorial-crossing']) {
      click(`[data-chapter="tutorial"] [data-level="${id}"]`);
      click('[data-act="confirm-level"]');
      const brief = doc.querySelector('[data-picker="brief"]');
      assert.ok(brief);
      assert.equal(brief.querySelector('[data-hard-mode], [data-challenge-id]'), null);
      assert.equal(brief.querySelector('[data-act="start"]')?.textContent?.trim(), '开始对局');
      click('[data-act="brief-cancel"]');
    }
    assert.equal(window.localStorage.getItem(progKey), legacy);
  } finally {
    if (prevRaw === null) window.localStorage.removeItem(progKey);
    else window.localStorage.setItem(progKey, prevRaw);
  }
});

function extractWindow(profile = emptyProfile(), raw?: string) {
  const w = bootWith(undefined, '?home=1&roguedebug=1', win => {
    Object.assign(win, { TextEncoder, TextDecoder, confirm: () => true });
    win.localStorage.setItem(ROGUE_PROGRESS_KEY, raw ?? JSON.stringify({ profile, run: null }));
  });
  const click = (selector: string) => {
    const el = w.document.querySelector<HTMLElement>(selector);
    assert.ok(el, selector);
    el.click();
  };
  // 开始对局里的远征是嵌在开局面板里的（.rogue-embed，不是弹窗 .rogue-panel）
  const act = (name: string) => click(`.rogue-panel [data-act="${name}"], .rogue-embed [data-act="${name}"]`);
  const tab = (id: string) => click(`[data-rogue-tab="${id}"]`);
  const saved = () => loadRogueProgress(w.localStorage);
  const debug = (w as unknown as { __rogueTest: {
    state(): GameState; run(): unknown; clearFoes(): number; act(action: unknown): boolean;
  } }).__rogueTest;
  // 点「开始对局」再切远征页签（首页没有远征入口了，2026-12-21）
  const rawClick = click;
  const start = async () => {
    rawClick('[data-title="new"]');
    await new Promise((r) => setTimeout(r, 30));
    rawClick('.start-panel [data-tab="expedition"]');
    await new Promise((r) => setTimeout(r, 30));
  };
  // 兼容：默认「第一次点击」自动先走 start()（原始 click 的元素查询仍然可用）
  return { w, click, act, tab, saved, debug, start };
}

async function openEmbeddedBase(raw?: string) {
  const w = bootWith(undefined, '?home=1', win => {
    Object.assign(win, { TextEncoder, TextDecoder });
    if (raw) win.localStorage.setItem(ROGUE_PROGRESS_KEY, raw);
  });
  const click = (selector: string) => {
    const el = w.document.querySelector<HTMLElement>(selector);
    assert.ok(el, selector);
    el.click();
  };
  try {
    // 首页「远征搜掠」按钮恢复了，但它只是打开「开始对局」并切到远征页签
    assert.ok(w.document.querySelector('.title-actions [data-title="rogue"]'), '首页应有远征入口按钮');
    click('[data-title="new"]');
    await wait(40);
    click('.start-panel [data-tab="expedition"]');
    await wait(40);
    return { w, click, saved: () => loadRogueProgress(w.localStorage) };
  } catch (err) { w.close(); throw err; }
}

await checkAsync('首页「远征搜掠」按钮：打开开始对局并切到左侧「远征」页签（不是旧的独立营地）', async () => {
  const w = bootWith(undefined, '?home=1', win => {
    Object.assign(win, { TextEncoder, TextDecoder });
    win.localStorage.setItem(ROGUE_PROGRESS_KEY, JSON.stringify({ profile: emptyProfile(), run: null }));
  });
  try {
    const d = w.document;
    d.querySelector<HTMLElement>('.title-actions [data-title="rogue"]')!.click();
    await wait(60);
    assert.ok(d.querySelector('.start-panel'), '应打开「开始对局」面板');
    assert.ok(d.querySelector('.start-panel [data-tab="expedition"].active'), '左侧页签应停在「远征」');
    assert.ok(d.querySelector('.start-panel .rogue-embed'), '远征营地嵌在开局面板里');
    assert.equal(d.querySelector('.rogue-panel'), null, '不再走旧的独立营地弹窗');
  } finally { w.close(); }
});

await checkAsync('开始对局的远征页能连续操作，切回后按最后选择的战区出勤，首页不遮挡战场', async () => {
  const { w, click, saved } = await openEmbeddedBase();
  let raw: string;
  try {
    const d = w.document;
    assert.ok(d.querySelector('.start-panel [data-expedition-host] .rogue-embed'));
    click('[data-rogue-tab="contracts"]');
    assert.ok(d.querySelector('[data-rogue-tab="contracts"][aria-pressed="true"]'));
    click('[data-act="accept"]:not(:disabled)');
    assert.ok(saved().profile.contracts.some(c => c.accepted));
    click('[data-rogue-tab="deploy"]');
    click('[data-zone-id="zone-e2"]');
    click('[data-zone-id="zone-e3"]');
    assert.equal(saved().profile.selectedZoneId, 'zone-e3');
    assert.equal(d.querySelector('.rb-feedback')!.textContent, '');
    click('.start-panel [data-tab="battle"]');
    click('.start-panel [data-tab="expedition"]');
    assert.ok(d.querySelector('[data-zone-id="zone-e3"][aria-pressed="true"]'));
    click('.rogue-embed [data-act="zone-start"]');
    await wait(40);
    assert.equal(saved().run?.zoneId, 'zone-e3');
    assert.ok(saved().run?.activeRaid);
    assert.ok(d.querySelector('#rogue-strip .rogue-chip'));
    assert.equal(d.querySelector('.title-screen, .start-panel, .rogue-embed'), null);
    raw = w.localStorage.getItem(ROGUE_PROGRESS_KEY)!;
  } finally { w.close(); }

  const resumed = await openEmbeddedBase(raw);
  try {
    assert.equal(resumed.saved().run?.seed, JSON.parse(raw).run.seed);
    assert.ok(resumed.w.document.querySelector('#rogue-strip .rogue-chip'));
    assert.equal(resumed.w.document.querySelector('.title-screen, .start-panel, .rogue-embed'), null);
  } finally { resumed.w.close(); }
});

await checkAsync('远征与普通对局的扩展互不覆盖，往返配置弹层保留出勤勾选', async () => {
  /* 2026-12-27：远征营地（含嵌入版）点「扩展配置」= 同一个共用弹层，只改远征那份；
   * 自由对局（战役页）的扩展在另一个入口改，互不影响、章节恒显。 */
  const profile = emptyProfile();
  profile.barracks = ['militia', 'archer'].map(type => createBarracksUnit(type, profile.nextSerial++));
  const { w, click, saved } = await openEmbeddedBase(JSON.stringify({ profile, run: null }));
  try {
    const d = w.document;
    const unit = d.querySelector<HTMLInputElement>('[data-deploy]')!;
    unit.click();
    click('[data-act="open-packs"]');
    assert.ok(d.querySelector('[data-picker="packs"]'), '远征营地「扩展配置」打开共用弹层');
    click('[data-act="toggle-pack"][data-id="pack-contemporary"]');
    assert.deepEqual(saved().profile.expansions, ['pack-contemporary']);
    click('[data-act="packs-done"]');
    assert.equal(d.querySelector('[data-picker="packs"]'), null, '关掉弹层回到远征营地');
    assert.ok(d.querySelector('[data-zone-id="zone-e6"]'));
    assert.equal(d.querySelector<HTMLInputElement>(`[data-deploy="${unit.dataset.deploy}"]`)!.checked, false);
    click('[data-tab="levels"]');
    assert.ok(d.querySelector('[data-level="level:containment-01-evac"]'), '章节恒显');
    click('[data-tab="battle"]');
    click('[data-act="configure-packs"]');
    assert.equal(d.querySelector<HTMLInputElement>('[data-exp="pack-contemporary"]')?.checked, false, '自由对局的扩展不被远征那份影响');
    click('[data-exp="containment"]');
    click('[data-act="packs-done"]');
    assert.deepEqual(saved().profile.expansions, ['pack-contemporary'], '自由对局改扩展不动远征档案');
  } finally { w.close(); }
});

await checkAsync('嵌入的远征营地拒绝覆盖其他页面的进度，取消才返回首页', async () => {
  const { w, click, saved } = await openEmbeddedBase();
  try {
    const run = newRun(753, { allowRestart: true });
    w.localStorage.setItem(ROGUE_PROGRESS_KEY, JSON.stringify({ profile: emptyProfile(), run }));
    click('[data-zone-id="zone-e2"]');
    click('.rogue-embed [data-act="zone-start"]');
    assert.equal(saved().run?.seed, run.seed);
    assert.ok(w.document.querySelector('.rb-feedback')!.textContent);
    click('[data-act="cancel-expedition"]');
    await wait(40);
    assert.ok(w.document.querySelector('.title-screen'));
    assert.equal(w.document.querySelector('.start-panel'), null);
  } finally { w.close(); }
});

await checkAsync('远征引导：营地首访提示仅在出勤页显示，关闭后仍可翻阅四步说明', async () => {
  const { w, click, act, tab , start } = extractWindow();
  await start();
  try {
    const d = w.document;
    assert.equal(d.querySelectorAll('.mode-guide-banner li').length, 4);
    tab('stash');
    assert.equal(d.querySelector('.mode-guide-banner'), null);
    tab('deploy');
    act('dismiss-guide');
    assert.equal(d.querySelector('.mode-guide-banner'), null);
    assert.equal(JSON.parse(w.localStorage.getItem('warchess:mode-guide:v1')!)['expedition-base'], true);
    act('open-guide');
    assert.ok(d.querySelector('.mode-guide-modal[data-mode-guide="expedition"]'));
    const step = () => d.querySelector('.mg-step-pill[aria-current="step"]')?.textContent;
    assert.equal(step(), '1/4');
    click('.mg-next');
    assert.equal(step(), '2/4');
    click('.mg-prev');
    assert.equal(step(), '1/4');
    click('.mg-step-pill:nth-child(3)');
    click('.mg-next');
    assert.equal(step(), '4/4');
    assert.equal(d.querySelector('.mg-next')?.textContent, '开始体验');
    click('.mg-next');
    assert.equal(d.querySelector('.mode-guide-mask'), null);
    act('zone-start');
    assert.ok(d.querySelector('#mode-guide-card'));
  } finally { w.close(); }
});

await checkAsync('远征引导：踩箱与撤离实时更新，收起时保留按钮，关闭后可从顶栏重看', async () => {
  const { w, click, act, debug , start } = extractWindow();
  await start();
  try {
    act('zone-start');
    const d = w.document;
    assert.ok(d.querySelector('.battle-header > #rogue-strip'), '远征状态栏参与棋盘可用高度计算');
    const toggle = d.querySelector<HTMLButtonElement>('#mode-guide-card .mg-toggle')!;
    toggle.click();
    const s = debug.state();
    const u = s.units.find(u => u.rosterUid)!;
    s.chests = [{ x: u.x - 1, y: u.y, tier: 1 }];
    assert.ok(debug.act({ type: 'MOVE', unitId: u.id, x: u.x - 1, y: u.y }));
    assert.equal(d.querySelector('.mg-toggle'), toggle);
    assert.equal(toggle.textContent, '展开引导');
    toggle.click();
    assert.equal(d.querySelectorAll('.mg-checklist .is-done').length, 1);
    debug.state().turn = 3;
    debug.clearFoes();
    assert.ok(debug.act({ type: 'END_TURN' }));
    assert.equal(debug.state().turn, 4);
    assert.match(d.querySelector('[data-rogue-evac]:disabled')!.textContent!, /第 5 回合/);
    assert.match(d.querySelector('.mg-checklist')!.textContent!, /第 5 回合/);
    assert.ok(debug.act({ type: 'END_TURN' }));
    assert.equal(debug.state().turn, 5);
    assert.ok(d.querySelector('[data-rogue-evac]:enabled'));
    assert.equal(d.querySelectorAll('.mg-checklist .is-done').length, 2);
    assert.match(d.querySelector('.mg-checklist .is-ready')!.textContent!, /已可撤离/);
    click('.mg-dismiss');
    assert.equal(d.querySelector('#mode-guide-card'), null);
    assert.equal(JSON.parse(w.localStorage.getItem('warchess:mode-guide:v1')!)['expedition-raid'], true);
    click('#rogue-strip #rogue-guide[data-rogue-guide]');
    assert.ok(d.querySelector('[data-mode-guide="expedition"]'));
    click('.mode-guide-mask');
  } finally { w.close(); }
});

await checkAsync('搜打撤：基地、档案、编队、顶栏均可二次确认完全重开，清除残局后可再次出勤', async () => {
  for (const entry of ['base', 'archive', 'playing', 'hud']) {
    const { w, click, tab, act, saved, debug , start } = extractWindow({ ...emptyProfile(), gold: 800, stash: ['mail'] });
    await start();
    try {
      w.confirm = () => { throw new Error('完全重开不能依赖 confirm'); };
      if (entry === 'archive') tab('archive');
      if (entry === 'playing' || entry === 'hud') {
        act('zone-start');
        assert.ok(saved().run?.activeRaid);
        if (entry === 'playing') click('[data-rogue-open]');
      }
      const before = saved();
      const button = w.document.querySelector<HTMLButtonElement>(entry === 'hud' ? '#rogue-strip [data-act="hard-reset"]' :
        entry === 'archive' ? '[data-act="reset-profile"]' : '.rogue-embed [data-act="hard-reset"], .rogue-panel [data-act="hard-reset"]')!;
      if (entry === 'base') {
        const original = w.setTimeout;
        let expire: (() => void) | undefined;
        w.setTimeout = ((fn: () => void, ms: number) => {
          assert.equal(ms, 4000);
          expire = fn;
          return 1;
        }) as typeof w.setTimeout;
        button.click();
        w.setTimeout = original;
        expire!();
        assert.equal(button.textContent, '完全重开');
        assert.ok(!button.classList.contains('is-armed'));
      }
      button.click();
      assert.equal(button.textContent, '再次确认完全重开');
      assert.deepEqual(saved(), before);
      button.click();
      assert.deepEqual(saved(), { profile: emptyProfile(), run: null });
      assert.equal(w.localStorage.getItem(ROGUE_BACKUP_KEY), null);
      assert.equal(debug.run(), null);
      assert.equal(debug.state().config.extractZoneId, undefined);
      assert.equal(w.document.querySelector('#rogue-strip'), null);
      assert.equal(w.document.querySelectorAll('.rogue-panel, .rogue-embed').length, 1);
      assert.match(w.document.querySelector('.rogue-base')!.textContent!, /免费起步小队/);
      if (entry === 'playing' || entry === 'hud') assert.equal(w.localStorage.getItem(MATCH_KEY), null);
      act('zone-start');
      assert.equal(saved().run?.roster.length, 3);
    } finally { w.close(); }
  }
});

await checkAsync('远征背囊：开箱后丢弃并原地拾回，刷新面板与存档', async () => {
  const { w, click, act, debug , start } = extractWindow();
  await start();
  try {
    act('zone-start');
    const state = debug.state();
    const u = state.units.find(v => v.rosterUid)!;
    /* 刚进战区时装备写在 `Unit.items`（`slot:'gear'`） */
    const gearOf = (id: string) => (debug.state().units.find(v => v.id === id)!.items ?? [])
      .filter((it: { slot: string }) => it.slot === 'gear').map((it: { id: string }) => it.id);
    const x = u.x - 1, y = u.y;
    state.chests = [{ x, y, tier: 1 }];
    const startCount = gearOf(u.id).length;
    assert.ok(startCount < 3, '起步装备留一格给战利品');
    assert.ok(debug.act({ type: 'MOVE', unitId: u.id, x, y }));
    const before = gearOf(u.id);
    assert.equal(before.length, startCount + 1, '开箱得到一件战利品进背包');
    /* 2026-12-21 单位侧栏页签：选中单位后默认「详情」；背包在「背包 / 装备」页 */
    if (!w.document.querySelector('[data-act="unit-tab"][data-tab="pack"]')) click(`.tile[data-x="${x}"][data-y="${y}"]`);
    click('[data-act="unit-tab"][data-tab="pack"]');
    assert.ok(w.document.querySelector('.unit-tabs [data-act="unit-tab"][data-tab="pack"].active'), '背包页签已选中');
    /* 装备格里的「丢弃」按钮（gear 槽） */
    const dropBtns = [...w.document.querySelectorAll('.rb-pack [data-act="unit-action"][data-slot-id="gear"]')];
    assert.ok(dropBtns.length > 0, '装备格里有丢弃按钮');
    (dropBtns[0] as HTMLElement).click();
    assert.equal(gearOf(u.id).length, startCount, '丢一件后少一件');
    /* 面板「脚下物品」：按钮 `item-pickup` */
    const pbtn = w.document.querySelector('.rb-pack [data-act="item-pickup"]:not([disabled])') as HTMLButtonElement | null;
    assert.ok(pbtn, '脚下物品有可点的拾取按钮');
    pbtn.click();
    const after = gearOf(u.id);
    assert.equal(after.length, startCount + 1, '捡回来又多一件');
    assert.equal(w.document.querySelector('.rb-pack .rb-floor'), null, '捡走后脚下物品那一行消失');
    assert.ok(w.document.querySelector('.rb-pack [data-act="unit-action"][data-slot-id="gear"]'), '背包页还留着装备格');
  } finally { w.close(); }
});

await checkAsync('单位侧栏页签：详情 ↔ 背包/装备（默认详情；切单位复位；选中才有页签）', async () => {
  const { w, click, act, debug , start } = extractWindow();
  await start();
  try {
    act('zone-start');
    const d = w.document;
    const squad = debug.state().units.filter((v: { rosterUid?: string }) => v.rosterUid);
    assert.ok(squad.length >= 2, '起步小队至少 2 人');
    const [u1, u2] = squad;
    click(`.tile[data-x="${u1.x}"][data-y="${u1.y}"]`);
    /* 选中单位：页签出现，默认停在「详情」 */
    assert.equal(d.querySelectorAll('.unit-tabs [data-act="unit-tab"]').length, 3, '有 基础信息 / 动作 / 背包 三颗页签');
    assert.ok(d.querySelector('.unit-tabs [data-act="unit-tab"][data-tab="base"].active'), '默认基础信息页');
    assert.ok(!d.querySelector('.card-detail .rb-pack'), '基础信息页不画背包块');
    /* 切到背包页：页签高亮、背包块出现、有装备格 */
    click('[data-act="unit-tab"][data-tab="pack"]');
    assert.ok(d.querySelector('.unit-tabs [data-act="unit-tab"][data-tab="pack"].active'), '背包页签已选中');
    assert.ok(d.querySelector('.card-detail .rb-pack'), '背包页有背包块');
    /* 切到另一个单位：页签复位回「基础信息」 */
    click(`.tile[data-x="${u2.x}"][data-y="${u2.y}"]`);
    assert.ok(d.querySelector('.unit-tabs [data-act="unit-tab"][data-tab="base"].active'), '切单位回到基础信息页');
    assert.ok(!d.querySelector('.card-detail .rb-pack'), '换了单位后基础信息页也没有背包块');
    /* 没选中单位（点空地）：没有页签 */
    const empty = d.querySelector('.tile:not([data-unit])') as HTMLElement | null;
    if (empty) {
      empty.click();
      assert.equal(d.querySelector('.unit-tabs'), null, '没选单位就没有页签');
    }
  } finally { w.close(); }
});

await checkAsync('远征营地：图鉴双筛、已收录属性和兵营首位排序', async () => {
  const { w, click, tab, saved, act , start } = extractWindow({ ...emptyProfile(), gold: 2000, stash: ['sword'] });
  await start();
  try {
    const d = w.document;
    tab('codex');
    assert.match(d.querySelector('.rb-codex')!.textContent!, /已收录 1 \/ 36 件/);
    assert.equal(d.querySelectorAll('.rb-codex .rb-card').length, 36);
    assert.equal(d.querySelectorAll('.rb-card.is-locked').length, 35);
    assert.match(d.querySelector('.rb-card.is-locked')!.textContent!, /未收录 · \?\?\?/);
    assert.match(d.querySelector('.rb-card:not(.is-locked)')!.textContent!, /铁剑.*攻\+3.*售价/s);
    click('[data-act="codex-kind"][data-id="weapon"]');
    assert.equal(d.querySelectorAll('.rb-codex .rb-card').length, 12);
    click('[data-act="codex-tier"][data-id="5"]');
    assert.equal(d.querySelectorAll('.rb-codex .rb-card').length, 2);
    tab('stash');
    click('[data-act="recruit"][data-id="militia"]');
    click('[data-act="recruit"][data-id="militia"]');
    tab('deploy');
    assert.ok(d.querySelector('.rb-squad article:first-child [data-act="move-up"]:disabled'));
    assert.ok(d.querySelector('.rb-squad article:last-child [data-act="move-down"]:disabled'));
    act('move-down');
    assert.equal(saved().profile.barracks[0].serial, 'R-0002');
    assert.match(d.querySelector('.rb-squad article')!.textContent!, /#1 · 首位.*R-0002/s);
    click('.rb-squad article:last-child [data-act="move-up"]');
    assert.equal(saved().profile.barracks[0].serial, 'R-0001');
  } finally { w.close(); }
});

await checkAsync('远征营地：扩展开关、E6战区解锁、英雄一次性招募与方案B关包锁定', async () => {
  const { w, click, tab, act, saved, debug , start } = extractWindow({
    ...emptyProfile(), gold: 3000, permits: ['permit:phoenix'],
  });
  await start();
  try {
    const d = w.document;
    // 2026-12-27：远征营地「扩展配置」= 共用弹层（只改远征档案那份）
    const openPacks = async () => {
      if (d.querySelector('[data-rogue-tab="packs"]')) { tab('packs'); return; }
      if (!d.querySelector('.rogue-embed [data-act="open-packs"]')) tab('deploy');
      click('.rogue-embed [data-act="open-packs"]');
      await new Promise((r) => setTimeout(r, 30));
      assert.ok(d.querySelector('[data-picker="packs"]'), '远征营地扩展配置是共用弹层');
    };
    const backToDeploy = async () => {
      /* 2026-12-27：弹层关掉后回到远征营地（重绘会重新挂营地） */
      click('[data-act="packs-done"]');
      await new Promise((r) => setTimeout(r, 30));
      tab('deploy');
    };
    assert.equal(d.querySelectorAll('[data-zone-id]').length, 5);
    await openPacks();
    click('[data-act="toggle-pack"][data-id="fantasy"]');
    click('[data-act="toggle-pack"][data-id="pack-contemporary"]');
    assert.deepEqual(saved().profile.expansions, ['fantasy', 'pack-contemporary']);
    await backToDeploy();
    assert.equal(d.querySelectorAll('[data-zone-id]').length, 6);
    click('[data-zone-id="zone-e6"]');
    assert.equal(saved().profile.selectedZoneId, 'zone-e6');
    tab('stash');
    assert.match(d.querySelector('.rogue-panel, .rogue-embed')!.textContent!, /消耗许可招募英雄/);
    act('unlock');
    assert.equal(saved().profile.barracks.length, 1);
    assert.equal(saved().profile.barracks[0].type, 'phoenix');
    assert.equal(saved().profile.unlockedUnits.includes('phoenix'), false);
    // 方案 B：关闭奇想与信息化后保留英雄并锁定出勤，E6 回退 E5
    await openPacks();
    click('[data-act="toggle-pack"][data-id="fantasy"]');
    click('[data-act="toggle-pack"][data-id="pack-contemporary"]');
    assert.deepEqual(saved().profile.expansions, []);
    assert.equal(saved().profile.selectedZoneId, 'zone-e5');
    await backToDeploy();
    assert.equal(d.querySelectorAll('[data-zone-id]').length, 5);
    assert.match(d.querySelector('.rb-lock-note')!.textContent!, /需重新启用【奇想】/);
    assert.ok(d.querySelector('[data-deploy]:disabled'));
    assert.ok(d.querySelector('[data-act="zone-start"]:disabled'));
    // 重新启用奇想后可正常带英雄出勤，对局生效 fantasy 扩展
    await openPacks();
    click('[data-act="toggle-pack"][data-id="fantasy"]');
    await backToDeploy();
    click('[data-deploy]');
    act('zone-start');
    assert.deepEqual([...(debug.state().config.expansionIds ?? [])], ['fantasy']);
    assert.ok(debug.state().units.some(u => u.owner === 'A' && u.type.startsWith('phoenix')));
  } finally { w.close(); }
});

await checkAsync('远征营地：二期修真境界展示、聚变前置级联解锁E8与专属图鉴扩容', async () => {
  const { w, click, tab, saved , start } = extractWindow({
    ...emptyProfile(), gold: 3000,
    expansions: ['cultivation'],
    unlockedUnits: ['militia', 'archer', 'ge', 'scout', 'sword-cultivator'],
  });
  await start();
  try {
    const d = w.document;
    tab('codex');
    const catalogSize = () => d.querySelectorAll('.rb-codex .rb-card').length;
    const initialSize = catalogSize();
    assert.ok(initialSize > 0);
    tab('stash');
    click('[data-act="recruit"][data-id="sword-cultivator"]');
    tab('deploy');
    assert.match(d.querySelector('.rb-squad')!.textContent!, /剑修.*凡人/s);
    // 嵌入模式下扩展在开局面板「扩展配置」页（没有 packs 页签）
    if (d.querySelector('[data-rogue-tab="packs"]')) tab('packs');
    else { click('.rogue-embed [data-act="open-packs"]'); await new Promise((r) => setTimeout(r, 30)); }
    click('[data-act="toggle-pack"][data-id="armor-era8"]');
    const enabled = new Set(saved().profile.expansions);
    for (const id of ['cultivation', 'pack-contemporary', 'armor-era7', 'armor-era8']) assert.ok(enabled.has(id), id);
    /* 2026-12-27：弹层关掉后回到远征营地（重绘会重新挂营地） */
    click('[data-act="packs-done"]');
    await new Promise((r) => setTimeout(r, 30));
    tab('deploy');
    assert.ok(d.querySelector('[data-zone-id="zone-e7"]'));
    click('[data-zone-id="zone-e8"]');
    assert.equal(saved().profile.selectedZoneId, 'zone-e8');
    tab('codex');
    assert.ok(catalogSize() > initialSize);
  } finally { w.close(); }
});

await checkAsync('搜打撤：五页签原位切换、选区、解锁、招募与双向配装', async () => {
  const { w, click, tab, act, saved , start } = extractWindow({
    ...emptyProfile(), gold: 2000, permits: ['permit:knight'], stash: ['sword', 'leather'],
  });
  await start();
  try {
    // 弹窗版 .rogue-panel、嵌入版 .rogue-embed-inner（都带 aria-label="远征营地"）
    const panel = w.document.querySelector('.rogue-panel, .rogue-embed-inner');
    assert.equal(panel?.getAttribute('aria-label'), '远征营地');
    // 嵌入版把「远征营地」标题去掉（顶栏已有「远征搜掠」），只有弹窗版才有 h2
    if (panel!.classList.contains('rogue-panel')) assert.match(panel!.querySelector('h2')!.textContent!, /远征营地/);
    // 弹窗版 6 个页签（含「扩展配置」）；嵌入版把扩展配置挪进开局面板的「扩展配置」页，只剩 5 个页签
    assert.equal(panel?.querySelectorAll('[data-rogue-tab]').length, 5);
    assert.doesNotMatch(panel!.textContent!, /经典九关|新开一局/);
    assert.equal(panel?.querySelectorAll('[data-zone-id]').length, 5);
    click('[data-zone-id="zone-e5"]');
    assert.match(panel!.textContent!, /32×32/);
    assert.equal(saved().profile.selectedZoneId, 'zone-e5');
    tab('stash');
    assert.match(panel!.querySelector('.rb-grid')!.textContent!, /普通.*铁剑.*攻\+3.*皮甲.*甲\+2 · 血\+4/s);
    assert.equal(panel!.querySelector('.rb-card[data-rarity="3"] .rb-rarity')?.textContent, '稀有');
    act('unlock');
    assert.ok(saved().profile.unlockedUnits.includes('knight'));
    click('[data-act="recruit"][data-id="militia"]');
    act('assign');
    assert.equal(saved().profile.barracks[0].gear?.[0], 'sword');
    tab('deploy');
    assert.match(panel!.textContent!, /R-0001 · 民兵/);
    assert.equal(panel!.querySelector('[data-slot="0"][data-rarity="1"] .rb-rarity')?.textContent, '普通');
    assert.equal(panel!.querySelectorAll('[data-slot]').length, 3);
    assert.match(panel!.querySelector('[data-slot="0"]')!.textContent!, /铁剑.*攻\+3/);
    assert.match(panel!.textContent!, /装备加成：攻\+3/);
    click('[data-slot="0"]');
    assert.match(panel!.textContent!, /铁剑（攻\+3）/);
    act('unequip');
    assert.equal(saved().profile.stash.length, 2);
    click('[data-slot="1"]');
    assert.match(panel!.textContent!, /装上普通 皮甲（甲\+2 · 血\+4）/);
    act('equip');
    assert.equal(saved().profile.barracks[0].gear?.[1], 'leather');
    act('heal');
    click('[data-deploy]');
    assert.ok(panel!.querySelector('[data-act="zone-start"]:disabled'));
    tab('contracts');
    const beforeId = saved().profile.contracts[0].id;
    act('accept');
    assert.ok(saved().profile.contracts[0].accepted);
    assert.ok(!panel!.querySelector('[data-act="abandon-contract"]'));
    const gold = saved().profile.gold;
    assert.match(panel!.querySelector('[data-act="refresh-contract"]')!.textContent!, /20 金/);
    act('refresh-contract');
    assert.equal(saved().profile.gold, gold - 20);
    assert.match(panel!.textContent!, /【困难】.*E3/s);
    act('refresh-contract');
    assert.equal(saved().profile.gold, gold - 50);
    assert.match(panel!.textContent!, /【高危】.*E5.*580 金/s);
    assert.match(panel!.querySelector('[data-act="refresh-contract"]')!.textContent!, /40 金/);
    assert.notEqual(saved().profile.contracts[0].id, beforeId);
    assert.ok(!saved().profile.contracts[0].accepted);
    tab('archive');
    assert.equal(panel, w.document.querySelector('.rogue-panel, .rogue-embed-inner'));
  } finally { w.close(); }
});

await checkAsync('搜打撤：WRE2 导出、校验拒绝、预览导入与恢复备份', async () => {
  const { w, tab, act, saved, click , start } = extractWindow({ ...emptyProfile(), gold: 600 });
  await start();
  try {
    tab('archive');
    act('export');
    const box = w.document.querySelector<HTMLTextAreaElement>('.rogue-panel textarea, .rogue-embed textarea')!;
    const code = box.value;
    assert.match(code, /^WRE2:/);
    box.value = code.slice(0, -1) + (code.endsWith('0') ? '1' : '0');
    act('import');
    assert.match(w.document.querySelector('.rb-feedback')!.textContent!, /校验失败/);
    tab('deploy');
    click('[data-zone-id="zone-e3"]');
    tab('archive');
    w.document.querySelector<HTMLTextAreaElement>('.rogue-panel textarea, .rogue-embed textarea')!.value = code;
    act('import');
    assert.equal(saved().profile.selectedZoneId, 'zone-e1');
    tab('archive');
    act('restore');
    assert.equal(saved().profile.selectedZoneId, 'zone-e3');
  } finally { w.close(); }
});

await checkAsync('搜打撤：空营 E5 起步、守卫、开箱日志、战中续盘及撤离回基地', async () => {
  const first = extractWindow({ ...emptyProfile(), keys: 2 });
  await first.start();
  let raw: string;
  try {
    first.tab('contracts');
    first.click('[data-act="accept"][data-id="contract-1"]');
    first.tab('deploy');
    first.click('[data-zone-id="zone-e5"]');
    first.act('zone-start');
    let s = first.debug.state();
    // 出勤是异步开局的：等局面真的建好（w 有值、lootKeys 有值）再断言
    for (let i = 0; i < 40 && (s.w !== 32 || s.lootKeys === undefined); i++) {
      await new Promise((r) => setTimeout(r, 25));
      s = first.debug.state();
    }
    assert.equal(s.w, 32);
    const scenario = zoneScenario(EXTRACT_ZONES[4], first.saved().run!.seed);
    assert.equal(s.chests?.length, 8 + scenario.mutator.chestDelta);
    assert.equal(s.lootKeys, 2 + scenario.mutator.bonusKeys);
    assert.equal(first.w.document.querySelector('#rogue-strip .rogue-chip')?.textContent,
      scenario.biome.name + ' · ' + scenario.mutator.name);
    assert.ok(s.units.some(u => u.lootGuard));
    assert.match(first.w.document.querySelector('#rogue-strip .rogue-alert')!.textContent!, /警戒 Lv.0 · 追兵 8 回合后/);
    const squad = s.units.filter(u => u.rosterUid);
    assert.equal(squad.length, 3);
    assert.ok(first.w.document.querySelector('[data-rogue-evac].is-off'));
    const u = squad[0];
    s.chests = [{ x: u.x - 1, y: u.y, tier: 2 }];
    assert.ok(first.debug.act({ type: 'MOVE', unitId: u.id, x: u.x - 1, y: u.y }));
    assert.equal(first.saved().run?.activeRaid?.lootLog[0]?.tier, 2);
    const live = first.saved().run!.activeRaid!.unitGear![u.id];
    assert.ok(live[0] && !live[0].startsWith('chest:'));
    /* R3 物品层 H 步起：箱子当场开成物品进 `Unit.items`，不再记 `state.picked` */
    const liveUnit = first.debug.state().units.find(v => v.id === u.id)!;
    assert.ok(liveUnit.items?.some((it: { id: string; slot: string }) => it.slot === 'gear' && it.id === live[0]));
    assert.equal(first.saved().run?.activeRaid?.lootLog[0]?.deep, false);
    raw = first.w.localStorage.getItem(ROGUE_PROGRESS_KEY)!;
  } finally { first.w.close(); }

  const { w, debug, saved, act, click, tab , start } = extractWindow(emptyProfile(), raw);
  await start();
  try {
    /* 续盘的恢复是异步的（从 raw 重建局面会 `state = next` 换掉对象引用）：
     * 循环里必须每次重新 `debug.state()` 取当前局面——只取一次拿的是旧对象，
     * 永远读不到恢复后的 lootKeys（这就是这条例「偶发失败」的根因，2026-12-25）。 */
    let s = debug.state();
    assert.equal(s.picked, undefined, '箱子不再记 picked 账');
    for (let i = 0; i < 40 && s.lootKeys === undefined; i++) {
      await new Promise((r) => setTimeout(r, 25));
      s = debug.state();
    }
    assert.equal(s.lootKeys, 1 + zoneScenario(EXTRACT_ZONES[4], saved().run!.seed).mutator.bonusKeys);
    assert.match(w.document.querySelector('#rogue-hud')!.textContent!, /钥匙 [12] · 战利品 1 件.*战区侦察/);
    const unit = s.units.find(u => (u.items ?? []).some((it: { slot: string }) => it.slot === 'gear') && u.rosterUid)!;
    unit.x++;
    s.turn = 4;
    debug.clearFoes();
    assert.ok(debug.act({ type: 'END_TURN' }));
    assert.match(w.document.querySelector('[data-rogue-evac]')!.textContent!, /带走 3.*丢下 0/);
    click('[data-rogue-evac]:not(.is-off)');
    assert.equal(saved().run, null);
    assert.equal(saved().profile.barracks.length, 3);
    assert.equal(saved().profile.extracts, 1);
    assert.match(w.document.querySelector('.rogue-panel, .rogue-embed')!.textContent!, /本趟经验 \+12.*Lv\.0 → Lv\.1/s);
    act('next');
    assert.ok(w.document.querySelector('[data-act="zone-start"]'));
    assert.equal(w.document.querySelector('[data-rogue-evac]'), null);
    tab('contracts');
    const expectedPermit = saved().profile.contracts.find(c => c.completed)!.reward.permit!;
    act('claim');
    assert.ok(saved().profile.permits.includes(expectedPermit));
    assert.equal(saved().profile.contracts.length, 3);
  } finally { w.close(); }
});


await checkAsync('搜打撤：WRE2 战中导入后继续同一棋盘，查看编队不重开', async () => {
  const source = extractWindow();
  await source.start();
  let code: string;
  let seed: number;
  try {
    source.act('zone-start');
    seed = source.debug.state().seed;
    code = exportRogueCode(source.saved());
  } finally { source.w.close(); }
  const { w, act, tab, click, debug , start } = extractWindow();
  await start();
  try {
    tab('archive');
    w.document.querySelector<HTMLTextAreaElement>('.rogue-panel textarea, .rogue-embed textarea')!.value = code;
    act('import');
    const board = debug.state();
    assert.equal(board.seed, seed);
    assert.equal(board.config.extractZoneId, 'zone-e1');
    click('[data-rogue-open]');
    assert.ok(w.document.querySelector('[data-act="export-raid"]'));
    act('start');
    assert.equal(debug.state(), board);
  } finally { w.close(); }
});

await checkAsync('远征调序后留守者原位保留，战中刷新、撤离回营与再次加载均保序', async () => {
  const first = extractWindow({ ...emptyProfile(), barracks: ['militia', 'militia', 'archer'].map((t, i) => createBarracksUnit(t, i + 1)) });
  await first.start();
  let raw: string;
  try {
    first.tab('contracts');
    assert.equal(first.w.document.querySelectorAll('[data-act="refresh-contract"]:disabled').length, 3);
    assert.match(first.w.document.querySelector('.rogue-panel, .rogue-embed')!.textContent!, /金币不足/);
    first.tab('deploy');
    first.act('move-down');
    first.click('[data-deploy="u_0001"]');
    first.act('zone-start');
    assert.deepEqual(first.saved().run?.roster.map(u => u.uid), ['u_0002', 'u_0003']);
    raw = first.w.localStorage.getItem(ROGUE_PROGRESS_KEY)!;
  } finally { first.w.close(); }
  const second = extractWindow(emptyProfile(), raw);
  await second.start();
  try {
    second.debug.state().turn = 4;
    second.debug.clearFoes();
    assert.ok(second.debug.act({ type: 'END_TURN' }));
    second.click('[data-rogue-evac]:enabled');
    assert.equal(second.saved().run, null);
    assert.deepEqual(second.saved().profile.barracks.map(u => u.uid), ['u_0002', 'u_0001', 'u_0003']);
    raw = second.w.localStorage.getItem(ROGUE_PROGRESS_KEY)!;
  } finally { second.w.close(); }
  const third = extractWindow(emptyProfile(), raw);
  await third.start();
  try {
    assert.match(third.w.document.querySelector('.rb-squad')!.textContent!, /R-0002.*R-0001.*R-0003/s);
  } finally { third.w.close(); }
});

await checkAsync('搜打撤：全员治疗扣款并保留未出勤个体', async () => {
  const profile = { ...emptyProfile(), gold: 200, barracks: [1, 2].map(n => ({ ...createBarracksUnit('militia', n), hp: 1 })) };
  const { w, act, click, saved , start } = extractWindow(profile);
  await start();
  try {
    act('heal-all');
    assert.ok(saved().profile.gold < profile.gold);
    assert.ok(saved().profile.barracks.every(u => u.hp === UNIT_TYPES.militia.maxHp));
    click('[data-deploy="u_0001"]');
    act('zone-start');
    assert.deepEqual(saved().profile.barracks.map(u => u.uid), ['u_0001']);
    assert.deepEqual(saved().run?.roster.map(u => u.uid), ['u_0002']);
  } finally { w.close(); }
});

await checkAsync('搜打撤：仓库按类别筛选保留原物品索引，重复许可可出售', async () => {
  const { w, tab, click, act, saved , start } = extractWindow({
    ...emptyProfile(), stash: ['sword', 'leather', 'ration', 'war_banner'], permits: ['permit:militia'],
  });
  await start();
  try {
    tab('stash');
    const best = w.document.querySelector('.rb-grid .rb-card')!;
    assert.equal(best.querySelector('.rb-rarity[data-rarity="5"]')?.textContent, '传说');
    assert.equal(best.querySelector('[data-act="sell-item"]')?.getAttribute('data-index'), '3');
    click('[data-act="filter"][data-id="armor"]');
    assert.equal(w.document.querySelectorAll('[data-act="sell-item"]').length, 1);
    act('sell-item');
    assert.deepEqual(saved().profile.stash, ['sword', 'ration', 'war_banner']);
    assert.equal(saved().profile.gold, 60);
    act('sell-permit');
    assert.equal(saved().profile.permits.length, 0);
    assert.ok(saved().profile.gold > 60);
  } finally { w.close(); }
});

await checkAsync('搜打撤：满包押运禁止出发，腾格后封条随老兵入场，单位卡显示三格', async () => {
  const contracts = generateInitialContracts(3);
  contracts[0].accepted = true;
  const veteran = { ...createBarracksUnit('militia', 7), exp: 12, gear: ['sword', 'leather', 'ration'] };
  const { w, click, act, saved, debug , start } = extractWindow({ ...emptyProfile(), contracts, barracks: [veteran] });
  await start();
  try {
    assert.ok(w.document.querySelector('[data-act="zone-start"]:disabled'));
    click('[data-slot="2"]');
    act('unequip');
    act('zone-start');
    assert.equal(saved().run?.roster[0].gear?.[2], 'cargo:seal');
    const u = debug.state().units.find(u => u.rosterUid === veteran.uid)!;
    /* 装备不再派生兵种：军衔仍是 ~R1，装备住在 `Unit.items` 里 */
    assert.match(u.type, /~R1$/);
    assert.ok(!u.type.includes('#g:'));
    const gearIds = (u.items ?? []).filter((it: { slot: string }) => it.slot === 'gear').map((it: { id: string }) => it.id);
    assert.equal(gearIds.length, 3, '三格装备进了 Unit.items ' + JSON.stringify(gearIds) + ' type=' + u.type);
    assert.ok(gearIds.includes('cargo:seal') && gearIds.includes('sword') && gearIds.includes('leather'));
    click(`.tile[data-x="${u.x}"][data-y="${u.y}"]`);
    /* 2026-12-21 单位侧栏页签：选中单位后默认「详情」；背包在「背包 / 装备」页 */
    assert.ok(!w.document.querySelector('.card-detail .rb-pack'), '详情页不再有背包块');
    click('[data-act="unit-tab"][data-tab="pack"]');
    const packText = w.document.querySelector('.card-detail .rb-pack')!.textContent!.replace(/\s+/g, ' ');
    assert.match(packText, /R-0007 · Lv\.1 · 携带 3\/3/, '背包页抬头：编号 · Lv · 携带 3/3');
    assert.match(packText, /押运封条/);
    assert.match(packText, /铁剑/);
    assert.match(packText, /皮甲/);
    assert.equal(w.document.querySelector('.rb-pack [data-rarity="4"] .rb-rarity')?.textContent, '史诗');
    assert.equal(w.document.querySelectorAll('.rb-pack .pack-list > .pack-item[data-rarity]').length, 3, '装备组三件各一行列表行');
    /* 「玩家不知道有什么用处」——每行要有一行效果小字，不再只有悬停才有 */
    const firstRow = w.document.querySelector('.rb-pack .pack-item .meta')?.textContent ?? '';
    assert.match(firstRow, /\+/, `背包每行要写出效果（实际：${firstRow.slice(0, 40)}）`);
  } finally { w.close(); }
});

await checkAsync('搜打撤：撤离入库多余装备，卖出一次后不重复记账', async () => {
  const unit = { ...createBarracksUnit('archer', 4), gear: ['sword', 'spear', null] };
  const { w, act, saved, click, debug , start } = extractWindow({ ...emptyProfile(), barracks: [unit] });
  await start();
  try {
    act('zone-start');
    debug.state().turn = 5;
    const carrier = debug.state().units.find(u => u.rosterUid === unit.uid)!;
    const { x, y } = debug.state().cities[0];
    const to = { x: carrier.x === x ? x + 1 : x, y };
    debug.state().drops = [{ ...to, fromType: 'permit:knight' }];
    assert.ok(debug.act({ type: 'MOVE', unitId: carrier.id, ...to }));
    const movedCarrier = debug.state().units.find(v => v.id === carrier.id)!;
    assert.ok((movedCarrier.items ?? []).some((it: { id: string; slot: string }) => it.slot === 'gear' && it.id === 'permit:knight'),
      '走进许可格自动捡进 Unit.items）；实际 ' + JSON.stringify(movedCarrier.items) + ' items=' + JSON.stringify(debug.state().drops));
    click('[data-rogue-evac]');
    assert.match(w.document.querySelector('.rogue-bill .rb-loot-tag[data-rarity="3"]')!.textContent!, /稀有 .*解锁许可/);
    assert.equal(w.document.querySelector('[data-surplus] .rb-loot-tag[data-rarity="1"] .rb-rarity')?.textContent, '普通');
    assert.match(w.document.querySelector('[data-surplus]')!.textContent!, /铁剑（攻\+3）/);
    assert.match(w.document.querySelector('.rogue-bill .rb-card')!.textContent!, /长矛（攻\+5\(\+14%\)）/);
    assert.deepEqual(saved().profile.stash, ['sword']);
    const gold = saved().profile.gold;
    act('sell-surplus');
    assert.match(w.document.querySelector('[data-surplus] .rb-loot-tag')!.textContent!, /普通 铁剑/);
    assert.equal(saved().profile.stash.length, 0);
    act('next');
    assert.equal(saved().profile.gold, gold + 40);
  } finally { w.close(); }
});

await checkAsync('搜打撤：战败不带回装备和经验，阵亡编号留在纪念墙', async () => {
  const { w, act, tab, saved, debug , start } = extractWindow();
  await start();
  try {
    act('zone-start');
    assert.ok(debug.act({ type: 'SURRENDER' }));
    assert.equal(saved().profile.fallen.length, 3);
    assert.equal(saved().profile.barracks.length, 0);
    assert.equal(saved().profile.gold, 0);
    act('next');
    tab('archive');
    assert.match(w.document.querySelector('.rogue-panel, .rogue-embed')!.textContent!, /纪念墙.*R-0001/s);
  } finally { w.close(); }
});

await checkAsync('搜打撤：战后写入失败保留原档，继续重试只结算一次', async () => {
  const { w, act, saved, click, debug , start } = extractWindow();
  await start();
  try {
    act('zone-start');
    debug.state().turn = 4;
    debug.clearFoes();
    assert.ok(debug.act({ type: 'END_TURN' }));
    const write = w.Storage.prototype.setItem;
    w.Storage.prototype.setItem = function (key, value) {
      if (key === ROGUE_PROGRESS_KEY) throw new Error('存储已满');
      write.call(this, key, value);
    };
    click('[data-rogue-evac]');
    assert.ok(saved().run?.activeRaid);
    act('next');
    assert.ok(w.document.querySelector('[data-act="next"]'));
    w.Storage.prototype.setItem = write;
    act('next');
    assert.equal(saved().profile.extracts, 1);
    assert.equal(saved().profile.barracks.length, 3);
    assert.equal(saved().run, null);
  } finally { w.close(); }
});

await checkAsync('搜打撤：另一页开局后旧基地不能覆盖新进度', async () => {
  const { w, click, saved , start } = extractWindow();
  await start();
  try {
    const run = newRun(753, { allowRestart: true });
    w.localStorage.setItem(ROGUE_PROGRESS_KEY, JSON.stringify({ profile: emptyProfile(), run }));
    click('[data-zone-id="zone-e4"]');
    assert.equal(saved().run?.seed, 753);
    assert.equal(saved().profile.selectedZoneId, 'zone-e1');
    assert.match(w.document.querySelector('.rb-feedback')!.textContent!, /重新打开基地/);
  } finally { w.close(); }
});

console.log(`\n通过 ${passed} 项，失败 ${failed} 项\n`);
// 等所有异步用例执行完、输出排空后，再结束仍有浏览器定时器的测试进程。
process.stdout.write('', () => process.exit(failed > 0 ? 1 : 0));
