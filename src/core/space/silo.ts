/**
 * 火箭发射井（时代 5）——把地面部队送上轨道的地方。
 *
 * ── 2026-12-02 大改：去掉加注、去掉直飞月球 ─────────────────────────
 *
 * 用户原话："加注燃料这一步用不上了，只留一个每回合发射几次的限制。
 * 然后直接去月球的航线也删掉，现在去月球还得靠建设空间站推进器。"
 *
 * 所以现在只剩一件事：**点了就飞**，飞向你自己的空间站。
 *   · 加注燃料（`fuel` / `fueling` 两个字段）整套删掉；
 *   · 每回合发射次数：由兵种的 `launchesPerTurn` 决定（写在 `traits` 里），
 *     超出就这一回合不能再点；
 *   · 目的地只剩"空间站"：去月球必须先有一座自己的站，再靠它的推进器启航。
 *
 * ── 为什么是一个"货舱建筑" ────────────────────────────────────────────
 *
 * 装载/卸载这件事故意**不自己写**：兵种数据上挂 `carry.hold`，
 * 游戏里现成的那套（面板的「装载 / 卸载」按钮、`LOAD` / `UNLOAD` 动作、
 * 货舱随建筑一起被摧毁）立刻就能用。规则层不需要认识"火箭"这个词。
 *
 * ── 三条属性都在 `traits` 里（用户 2026-12-02 定）────────────────────
 *
 * 所有火箭发射井类共用三条：**太空建设折扣 / 每回合发射次数 / 装载单位数量**。
 * 前两条是"这个建筑怎么运作"，第三条本来是 `carry.hold.max`（货舱系统的字段）。
 * 按用户的要求统一写进兵种的 `traits`——这样"一座井的全部参数"在兵种定义里
 * 一眼看得全，不用在 `carry` 和 `traits` 之间跳。
 */

import type { GameState, PlayerId, Unit, UnitTypeDef } from '../types.ts';
import { underConstruction } from '../query.ts';
import { markSpotlight } from '../spotlight.ts';
import { boardIdOf } from '../board.ts';
import { nodeOf } from './starmap.ts';
import { cellName } from './transit.ts';
import { landingSpotOn } from './transit.ts';
import type { DockCargo } from './station.ts';
import { CONTAINER_IDS, isSiloType, stationDiscountOf } from './station.ts';
import { SILO_TYPE_IDS } from './station.ts';

export { isSiloType, stationDiscountOf };

/** 建筑 id。写进存档，改它等于让老存档里的发射井变成一块石头 */
export const SILO_ID = 'rocket_silo';

/* ── 三条通用属性（写在 `traits` 里）────────────────────────────── */

/** 每回合能发射几次。缺省 1 */
export const SILO_LAUNCHES_KEY = 'space:launchesPerTurn';
/** 能装几个单位。缺省读货舱（`carry.hold.max`），再缺省 1 */
export const SILO_HOLD_KEY = 'space:hold';
/** 太空建设折扣。百分比（10 = 便宜一成）；负数 / 缺省 = 不参与折扣 */
export const SILO_DISCOUNT_KEY = 'space:stationDiscount';

/** 这座井每回合能发几次 */
export function launchesOf(def: UnitTypeDef | undefined): number {
  const raw = def?.traits?.[SILO_LAUNCHES_KEY];
  return typeof raw === 'number' && raw > 0 ? Math.round(raw) : 1;
}

/**
 * 这座井的一个货箱能装几个单位（2026-12-02 语义已改）。
 *
 * 注意 `carry.hold.max` 现在的含义就是"一个货箱装几个"，
 * 所以这里读 `traits` 只是历史包袱（井的属性都写在 `traits` 里好找），
 * 两边数值必须一致——下面 `siloHoldOf` 只做兜底。
 */
export function holdOf(def: UnitTypeDef | undefined): number {
  const raw = def?.traits?.[SILO_HOLD_KEY];
  if (typeof raw === 'number' && raw > 0) return Math.round(raw);
  return def?.carry?.hold?.max ?? 1;
}

export const ROCKET_SILO: UnitTypeDef = {
  id: SILO_ID,
  name: '火箭发射井',
  short: '井',
  era: 5,
  category: 'building',
  cost: 420,
  buildCost: 72,
  move: 0,
  atk: 0,
  armor: 10,
  maxHp: 120,
  range: 0,
  vision: 5,
  // 2×2：发射井是个场地，不是一个箱子。四格一起挡路、一起挨打。
  footprint: 2,
  /*
   * **不限地形**（2026-12-03 改）。
   *
   * 原来写的是 `buildOn: ['plain']`，于是**月面上一个井都建不起来**——
   * 月球的地形只有月壤和环形山，没有平原（用户当天报的就是这个）。
   *
   * 不写 `buildOn` 时规则层走的是另一条：`!passable(terrain)` 就拒绝，
   * 也就是"水面和高山不能建造"——既让月面能建，又顺手保住了
   * "河道里竖一枚火箭"这条限制，不用另写例外。
   * 见 `rules.ts` 建造校验里 `if (def.buildOn) ... else if (!passable(...))`。
   */
  /**
   * 货舱：默认 1 个。
   *
   * 2026-12-02 起"装几个"也写进 `traits`（`SILO_HOLD_KEY`），这里保留
   * `carry` 是因为**装载/卸载那套动作读的是它**（`core/carry.ts`）。
   * 两者必须一致——`holdOf` 是唯一的口径，兵种表里别各写一个数。
   */
  // `hold.max` = 一个货箱装几个；`pods` = 这座井能装几个货箱（井永远 1：一趟一仓）
  abilities: ['carry-hold'],
  carry: { hold: { max: 1 }, pods: 1 },
  traits: {
    [SILO_LAUNCHES_KEY]: 1,
    [SILO_HOLD_KEY]: 1,
    /*
     * 20%：和老的 `buildRate = 0.5 − 0.8^n` 完全等价（每座井贡献 20%，
     * 叠加时乘 0.8 递减）。所以"每座井贡献百分比"这一改，
     * **对只有基础井的既有对局影响为零**。
     */
    [SILO_DISCOUNT_KEY]: 20,
  },
};

/* ── 三款分代井（2026-12-02）──────────────────────────────────────── */

export const SILO_LIGHT_ID = 'rocket_silo_light';
export const SILO_HEAVY_ID = 'rocket_silo_heavy';
export const SILO_ADV_ID = 'rocket_silo_advanced';

/**
 * 小型火箭发射井（时代 6、1×1、发 1 次、装 1 个）。
 *
 * 用户定："高级的反而占地小"——这不是笔误，高级 = 紧凑。
 * 所以 1×1 的两款（小型 / 高级）靠**紧凑**换运力，2×2 的重型靠**占地**换货舱。
 * 造价按"5 代那座 420 金、2×2"折算：1×1 大致是 2/3 的地皮 + 一代的技术溢价。
 */
export const SILO_LIGHT: UnitTypeDef = {
  id: SILO_LIGHT_ID,
  name: '小型火箭发射井',
  short: '小',
  era: 6,
  category: 'building',
  cost: 340,
  buildCost: 60,
  move: 0,
  atk: 0,
  armor: 11,
  maxHp: 120,
  range: 0,
  vision: 4,
  footprint: 1,
  requiresPack: 'pack-contemporary',
  // `hold.max` = 一个货箱装几个；`pods` = 这座井能装几个货箱（井永远 1：一趟一仓）
  abilities: ['carry-hold'],
  carry: { hold: { max: 1 }, pods: 1 },
  traits: {
    [SILO_LAUNCHES_KEY]: 1,
    [SILO_HOLD_KEY]: 1,
    // 1×1 的小井：便宜好造，对太空建设的贡献只有基础井的一半
    [SILO_DISCOUNT_KEY]: 10,
  },
};

/**
 * 重型火箭发射井（时代 6、2×2、发 1 次、**装 5 个**）。
 *
 * 它换的是"一次运一支小队"，不是"运得更勤"。所以发射次数仍是 1，
 * 货舱和造价一起放大。
 */
export const SILO_HEAVY: UnitTypeDef = {
  id: SILO_HEAVY_ID,
  name: '重型火箭发射井',
  short: '重',
  era: 6,
  category: 'building',
  cost: 760,
  buildCost: 110,
  move: 0,
  atk: 0,
  armor: 18,
  maxHp: 240,
  range: 0,
  vision: 5,
  footprint: 2,
  requiresPack: 'pack-contemporary',
  abilities: ['carry-hold'],
  carry: { hold: { max: 5 }, pods: 1 },
  traits: {
    [SILO_LAUNCHES_KEY]: 1,
    [SILO_HOLD_KEY]: 5,
    [SILO_DISCOUNT_KEY]: 25,
  },
};

/**
 * 高级火箭发射井（时代 7、1×1、**发 3 次**、装 6 个）。
 *
 * 一回合最多 18 个人上轨道——但这**不等于 18 个人能落地**：
 * 到站要先塞进"容器"（核心舱 / 入舱口），而一个容器只收**一个火箭货舱**。
 * 所以真正的运力上限是"站上有几个空容器"，井只决定"一回合能送几趟"。
 */
export const SILO_ADVANCED: UnitTypeDef = {
  id: SILO_ADV_ID,
  name: '高级火箭发射井',
  short: '高',
  era: 7,
  category: 'building',
  cost: 1150,
  buildCost: 150,
  move: 0,
  atk: 0,
  armor: 12,
  maxHp: 130,
  range: 0,
  vision: 5,
  footprint: 1,
  requiresPack: 'armor-era7',
  abilities: ['carry-hold'],
  carry: { hold: { max: 6 }, pods: 1 },
  traits: {
    [SILO_LAUNCHES_KEY]: 3,
    [SILO_HOLD_KEY]: 6,
    [SILO_DISCOUNT_KEY]: 30,
  },
};

/** 所有"发射井"类建筑（凡是能把货送上轨道的都算） */
export const ALL_SILO_IDS: readonly string[] = [
  SILO_ID,
  SILO_LIGHT_ID,
  SILO_HEAVY_ID,
  SILO_ADV_ID,
];

/**
 * 四款井的兵种定义（兵种表里展开，工程队学习时也要用）。
 *
 * ⚠️ `ALL_SILO_IDS`（本文件，真值）和 `station.ts` 的 `SILO_TYPE_IDS`（折扣用的副本）
 * 必须一致。方向不能反：`silo.ts` 依赖 `station.ts`，反过来会咬成环。
 * 这里在加载时断言一次——两边少写一个 id，启动就红，不会静默算错折扣。
 */
if (ALL_SILO_IDS.join(',') !== SILO_TYPE_IDS.join(',')) {
  throw new Error(`发射井名单不一致：silo=${ALL_SILO_IDS.join(',')} station=${SILO_TYPE_IDS.join(',')}`);
}
export const ALL_SILOS: readonly UnitTypeDef[] = [
  ROCKET_SILO,
  SILO_LIGHT,
  SILO_HEAVY,
  SILO_ADVANCED,
];

/* ── 到站：容器（核心舱 / 入舱口）────────────────────────────── */

/** 座站上所有的容器（按从上到下、从左到右；顺序稳定，玩家看得出"先卸哪个"） */
export function containersOn(s: GameState, board: string, owner: PlayerId): Unit[] {
  return s.units
    .filter((u) => u.owner === owner && boardIdOf(u) === board && CONTAINER_IDS.includes(u.type) && u.hp > 0)
    .sort((a, b) => a.y - b.y || a.x - b.x);
}

/**
 * 一个容器现在是不是"空的"。
 *
 * 判据（用户定）：**它的货舱是空的**。这里的货舱是 `custom.cargo`（入舱口那套
 * `dockCargo` 存法），火箭货舱也往这里塞——**一个容器只收一个火箭货舱**。
 */
export function containerEmpty(u: Unit): boolean {
  const raw = u.custom?.cargo;
  return !Array.isArray(raw) || raw.length === 0;
}

/** 座站上有没有能接货的容器 */
export function emptyContainerOn(s: GameState, board: string, owner: PlayerId): Unit | undefined {
  return containersOn(s, board, owner).find(containerEmpty);
}

/* ── 每回合发射次数 ─────────────────────────────────────────────── */

/** 这一回合这座井已经发了几次（`custom.launched` 记的是回合号 + 次数） */
function launchesUsed(s: GameState, u: Unit): number {
  const rec = u.custom?.launched as { turn?: number; count?: number } | undefined;
  if (!rec || rec.turn !== s.turn) return 0;
  return typeof rec.count === 'number' ? rec.count : 0;
}

/** 这一回合还能发几次 */
export function launchesLeft(s: GameState, silo: Unit): number {
  const cap = launchesOf(s.unitTypes[silo.type]);
  return Math.max(0, cap - launchesUsed(s, silo));
}

function noteLaunch(s: GameState, silo: Unit): void {
  silo.custom ??= {};
  silo.custom.launched = { turn: s.turn, count: launchesUsed(s, silo) + 1 };
}

function isSilo(s: GameState, u: Unit): boolean {
  // 四款井都算（2026-12-02 起分代）
  return isSiloType(u.type) && !!s.unitTypes[u.type];
}

function log(s: GameState, p: PlayerId, text: string, open = false): void {
  s.log.push({ turn: s.turn, player: p, text, open });
}

/** 容器的显示名（战报里说"停在核心舱里"比说坐标好懂） */
function containerName(s: GameState, u: Unit): string {
  return s.unitTypes[u.type]?.name ?? u.type;
}

/** 本站点轨道上，这一方自己的空间站（同轨道允许有多个，取第一座） */
export function ownStationHere(
  s: GameState,
  nodeId: string,
  owner: PlayerId,
): string | undefined {
  return (s.starmap?.stations ?? []).find(
    (st) => st.owner === owner && st.at === nodeId && !st.ruin,
  )?.board;
}

/**
 * 发射前的检查。和发射本身分开：面板要用同一句话告诉玩家"还差什么"。
 *
 * 现在只有三条：这一回合还有次数 / 货舱不空 / 有一座自己的站在头顶。
 */
export function launchProblem(s: GameState, silo: Unit): string | null {
  const def = s.unitTypes[silo.type];
  const name = def?.name ?? '发射井';
  if (launchesLeft(s, silo) <= 0) {
    return `${name}这一回合已经发射过了（每回合 ${launchesOf(def)} 次）`;
  }
  if ((silo.cargo ?? []).length === 0) return '货舱是空的：先让一个单位登舱（面板上的「装载」）';

  const here = nodeOf(s, silo);
  if (!here) return '这座井不在任何星球上';
  /*
   * 目的地只有一种：**自己停在本站点轨道上的空间站**。
   *
   * 去月球（节点表面）这条直飞路线 2026-12-02 删了——现在的路是
   * "先发核心舱建站，再靠站的推进器启航"，见 `station.ts` 的 `stationSailProblem`。
   */
  const board = ownStationHere(s, here.id, silo.owner);
  if (!board) return '头顶没有自己的空间站：先发一座核心舱上去';
  /*
   * 到站不是"直接放到甲板上"，而是整舱塞进一个**容器**（核心舱或入舱口）。
   * 一个容器只收一个火箭货舱，所以真正的上限是"站上有几个空容器"——
   * 这条在发射前就要拦住，否则玩家点完才发现火箭没地方停。
   */
  if (!emptyContainerOn(s, board, silo.owner)) {
    return '站上没有空的容器（核心舱或入舱口）：先在站上腾一个出来';
  }
  return null;
}

/**
 * 点火：把货舱里的单位送上头顶那座站。
 *
 * 两个细节：
 *   · **单位立刻移出 `s.units`**（`landCargoOn` 负责写进站的棋盘）；
 *   · 空货舱、计一次发射。井本身不消耗。
 */
export function launchIntoLane(s: GameState, silo: Unit): string | null {
  const problem = launchProblem(s, silo);
  if (problem) return problem;

  const here = nodeOf(s, silo)!;
  const board = ownStationHere(s, here.id, silo.owner)!;
  const cargo = silo.cargo ?? [];
  const name = s.boards?.[board]?.name ?? board;
  const box = emptyContainerOn(s, board, silo.owner)!;

  /*
   * **整舱进容器**（用户定：先按"一整个包"实现）。
   *
   * 存法复用入舱口那套 `custom.cargo`（一个 `DockCargo` 一个条目），
   * 但这次**一个条目就是一整个火箭货舱**：`unit.count` 记包里有几个人。
   * 这样「卸载」还是本体现成的那个动作，只是"卸下一个人"变成"卸下这一舱"。
   *
   * 为什么不是把 6 个人拆成 6 条塞进容器：那等于回到"每人占一格"，
   * 和"一个容器只收一个火箭货舱"直接矛盾（用户原话）。
   */
  const pack: DockCargo = {
    unit: {
      // 货舱本身不是场上的单位，id 只是给界面一个抓手
      id: `pack-${silo.id}-${s.turn}`,
      type: silo.type,
      owner: silo.owner,
      x: box.x,
      y: box.y,
      hp: 1,
      kills: 0,
      moved: true,
      acted: true,
      board,
      // 包里的人：原样存着（id / 境界 / 装备都在）
      cargo: cargo.map((u) => ({ ...u })),
    },
    arrivedTurn: s.turn,
    /** 这一条是一整个火箭货舱（卸的时候逐个放出来） */
    isPack: true,
  };
  box.custom = { ...(box.custom ?? {}), cargo: [pack] };

  silo.cargo = [];
  noteLaunch(s, silo);
  const names = cargo.map((u) => s.unitTypes[u.type]?.name ?? u.type).join('、');
  log(
    s,
    silo.owner,
    `火箭把一舱人（${names}）送上${name}，停在${containerName(s, box)}里等着卸货`,
    true,
  );
  return null;
}

/**
 * 新盖好的井喊一嗓子：**只喊一次**，点亮一整个敌方回合。
 *
 * 两个时机都要调（回合开始 + 回合结束）：井可能在对方回合里被你自己的施工队
 * 补完，也可能在本回合刚立起来；只在回合开始喊，会漏掉"本回合刚建好"的那一座，
 * 于是对手整回合都看不见它。
 *
 * 判"建好"用 `buildNeed` 有没有被删掉（施工完成时核心会删），
 * 再用 `announced` 保证不重复——读存档、重开都不会反复点亮。
 */
export function announceBuiltSilos(s: GameState, player: PlayerId): void {
  for (const u of s.units) {
    if (u.owner !== player || !isSilo(s, u)) continue;
    if (underConstruction(u)) continue;
    if (u.custom?.announced === true) continue;
    u.custom = { ...(u.custom ?? {}), announced: true };
    markSpotlight(s, u);
    log(s, player, `${s.unitTypes[u.type]?.name ?? '发射井'}立起来了。`, true);
  }
}

/**
 * 回合开始：喊一嗓子新井。
 *
 * 加注那套没了，所以这里不再"推进燃料"，只是把新井点亮。
 */
export function tickSilos(s: GameState, player: PlayerId): void {
  announceBuiltSilos(s, player);
}

/**
 * 面板上的几行字。
 *
 * 只报"发射次数 / 货舱 / 目的地"三件事——它们正好是玩家做决定需要的全部信息。
 *
 * **对手看到的少一半**，这条是故意的：装了谁**不公开**——那是你的底牌
 * （和丹药一个口径：看得到 buff、数不出兜里几颗）。
 */
export function siloLines(s: GameState, u: Unit, viewer?: PlayerId): string[] {
  const def = s.unitTypes[u.type];
  if (def?.carry?.hold?.max === undefined) return [];
  const mine = viewer === undefined || viewer === u.owner;
  const name = def.name;
  const out: string[] = [];

  const cap = launchesOf(def);
  const left = launchesLeft(s, u);
  out.push(
    left <= 0
      ? `这一回合已经发射过了（${cap} 次 / 回合，下回合恢复）`
      : `本回合还能发射 ${left} 次（共 ${cap} 次 / 回合）`,
  );

  const cargo = u.cargo ?? [];
  if (!mine) {
    out.push(cargo.length === 0 ? '货舱：空' : '货舱：已装载（看不出装的是谁）');
    return out;
  }
  const hold = holdOf(def);
  out.push(
    cargo.length === 0
      ? `货舱：空（${hold} 格；贴着井点「装载」接一个地面单位上来）`
      : `货舱：${cargo.map((c) => s.unitTypes[c.type]?.name ?? c.type).join('、')}（${cargo.length} / ${hold}）`,
  );

  const here = nodeOf(s, u);
  const board = here ? ownStationHere(s, here.id, u.owner) : undefined;
  if (!board) {
    out.push(`目的地：无——${name}只把自己人送上头顶的空间站；先去发一座核心舱`);
  } else {
    out.push(`目的地：${s.boards?.[board]?.name ?? board}（自己的空间站）`);
    const spot = landingSpotOn(s, board);
    if (spot) out.push(`落点：${cellName(spot.x, spot.y)}`);
  }
  return out;
}
