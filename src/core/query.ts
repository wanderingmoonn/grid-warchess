//对 GameState / Unit / 坐标的纯查询：不改变状态、不调用扩展钩子、不依赖 rules.ts 的其他函数，只依赖 types.ts 和基础数据。

// query.ts
import type {
  ActiveCity,
  City,
  CombatAction,
  BoardUnit,
  BoardId,
  PlayerId,
  GameState, 
  UnitTypeDef, 
  SkillDef, 
  Unit,
  Tile,
} from './types.ts';
import { godFogOff } from './types.ts';
import { isNaval } from './naval.ts';
import { boardIdOf, boardOf, EARTH } from './board.ts';
import { spotlightCellsOn } from './spotlight.ts';
import { reconCellsOn } from './recon.ts';
import { visionSourceSees } from './sight.ts';

/** 补给对象按舰种和当前层级判定。水上建筑不算舰艇，潜艇即使现形也仍由潜母维修。 */
export function isSurfaceShip(s: GameState, unit: Unit): boolean {
  const d = s.unitTypes[unit.type];
  return unit.hp > 0 && isNaval(d) && d.category !== 'building' && d.layer !== 'air' &&
    !d.abilities?.includes('fly-over') &&
    (unit.layer ?? d.layer ?? 'ground') === 'ground' &&
    !d.abilities?.includes('nv-submerge') && !unit.extraAbilities?.includes('nv-submerge');
}

// ── 几何 ──
//
// 两套并存，**按图的那套以 `On` 结尾**：
//
//   idx(s, x, y)        Σ 地球口径（这一格在**地球**上的格号）
//   idxOn(s, b, x, y)   Σ 这一格在**图 b** 上的格号
//
// 为什么留着不带 `On` 的版本：地球上的调用点上千处，一次全改没法验证。
// 但新代码一律用 `On`——`scripts/lint-boards.ts` 会把裸调用算成债务，
// 只许降不许升（见 docs/PLAN-SPACE-2.0-2026-12-02.md）。

export function idx(s: GameState, x: number, y: number): number {
  return y * s.w + x;
}

export function xyOf(s: GameState, i: number): { x: number; y: number } {
  return { x: i % s.w, y: Math.floor(i / s.w) };
}

export function inBounds(s: GameState, x: number, y: number): boolean {
  return x >= 0 && y >= 0 && x < s.w && y < s.h;
}

/** 这一格在**图 `board`** 里的格号。地球传 `EARTH` 就是零开销的老写法。 */
export function idxOn(s: GameState, board: BoardId, x: number, y: number): number {
  return y * boardOf(s, board).w + x;
}

/** 图 `board` 里的格号 → 坐标 */
export function xyOn(s: GameState, board: BoardId, i: number): { x: number; y: number } {
  const w = boardOf(s, board).w;
  return { x: i % w, y: Math.floor(i / w) };
}

/*
 * ── 地球的三个快捷读取（2026-12-02 加）─────────────────────────────
 *
 * 存在的理由纯粹是**可读性 + 护栏**：
 *
 * 代码里 `s.w * s.h`、`for (const t of s.tiles)` 这种写法太多，直接换成
 * `boardOf(s, EARTH).w * boardOf(s, EARTH).h` 会变成一行里同一个调用重复三遍，
 * 读起来比原来更糟。
 *
 * 所以给三个名字：`earthW(s)` / `earthH(s)` / `earthTiles(s)`。
 * 短、自解释（**地球的**宽 / 高 / 格子表），而且显式写出了"我要地球"。
 *
 * 只处理地球的代码（关卡、天气、灵气、导出……）用它；
 * 任何"可能不是地球"的地方，仍然用 `boardOf(s, boardIdOf(x))`。
 */
export function earthW(s: GameState): number {
  return boardOf(s, EARTH).w;
}
export function earthH(s: GameState): number {
  return boardOf(s, EARTH).h;
}
export function earthTiles(s: GameState): Tile[] {
  return boardOf(s, EARTH).tiles;
}

/**
 * 按图取一格（越界返回 null）。
 *
 * **这是唯一的一份实现**。2026-12-02 之前它有两份：`rules.ts` 的 `tileAtOn`
 * 和 `board.ts` 的 `tileOn`，边界检查各写一遍（`tileOn` 那份是为了绕开
 * rules → 扩展 → space 的循环依赖才另抄的）。两份同样的代码迟早会分叉，
 * 所以现在统一在这里——`query.ts` 只依赖 `types.ts` 和 `board.ts`，
 * 谁都引得起，不会再有人需要"再抄一份"。
 *
 * `rules.ts` 和 `board.ts` 各自 re-export 了这个名字，老调用点不用改。
 */
/**
 * **地球**那一格（旧名字，2026-12-03 恢复）。
 *
 * 2.0 多图化时把它删了，因为"默认地球"会悄悄写错图。但有一批**冻结的
 * AI 基线快照**（`scripts/baselines/ai-*.ts`）用着这个名字，而那些文件
 * 有一个 sha256 测试要求"逐字节不变"（`test-ai-evaluation.ts`）。
 * 改快照等于改历史，所以把名字补回来给他们用。
 *
 * **新代码一律不要用它**——多图护栏会把它当"默认地球"报红。
 * 要按图取格子就写 `tileAtOn(s, board, x, y)`。
 */
export function tileAt(s: GameState, x: number, y: number): Tile | null {
  return tileAtOn(s, EARTH, x, y);
}

export function tileAtOn(s: GameState, board: BoardId, x: number, y: number): Tile | null {
  const g = boardOf(s, board);
  if (x < 0 || y < 0 || x >= g.w || y >= g.h) return null;
  return g.tiles[y * g.w + x] ?? null;
}

/**
 * 这一格在不在**图 `board`** 的范围内。
 *
 * 和 `inBounds` 的区别只有一张图：`inBounds` 拿地球的宽高判，
 * 7×7 的空间站上 `(5, 5)` 会被判"越界"，而 `(9, 3)` 会被判"在界内"
 * ——两处都是静默的错，编译器不会说话。
 */
export function inBoundsOn(s: GameState, board: BoardId, x: number, y: number): boolean {
  const g = boardOf(s, board);
  return x >= 0 && y >= 0 && x < g.w && y < g.h;
}

/**
 * **这张图上的全部单位**（含建筑、含空中层）。
 *
 * 替代"先拿一份单图视图、再读它的 `.units`"那种写法：
 *
 *   // 以前：先算一份替身，再读替身的字段
 *   const view = boardStateOf(s, u);
 *   view.units.some(...)
 *
 *   // 现在：直接问"这张图上的人"
 *   unitsOnBoard(s, boardIdOf(u)).some(...)
 *
 * `s.units` 是**全图混装**的（空间站的 (3,3) 和地球的 (3,3) 在数组里挨着），
 * 所以任何"这格有没有人""这张图上有几个"的判定都必须先过这一层，
 * 否则会拿到别的图上同坐标的人。
 *
 * 注意 `rules.unitsAt` **不带 On 的老版本是不筛图的**——它在地球上一直
 * 碰巧正确，正是这条注释要提醒的事。
 */
export function unitsOnBoard(s: GameState, board: BoardId): Unit[] {
  const all = s.units ?? [];
  return board === EARTH ? all.filter((u) => boardIdOf(u) === EARTH) : all.filter((u) => u.board === board);
}

/** 曼哈顿距离。移动和攻击统一用它，避免"能斜着打但斜着走不过去"的怪事。 */
export function distance(a: { x: number; y: number }, b: { x: number; y: number }): number {
  return distanceImpl(a, b);
}

/**
 * 周期边界（无限空间，2026-12-26）：`distance` 的可替换实现。
 *
 * 默认就是曼哈顿距离；AI 在一次决策作用域里会把它换成「按 Board.wrap 绕圈」的版本
 * （ai-v3 的 aiNextActionCore 进出作用域时切换 / 还原）。其它调用方不受影响。
 */
let distanceImpl: (a: { x: number; y: number }, b: { x: number; y: number }) => number = (a, b) =>
  Math.abs(a.x - b.x) + Math.abs(a.y - b.y);

/** 切换 `distance` 的实现；传 null 还原成普通曼哈顿距离 */
export function initDistance(fn: ((a: { x: number; y: number }, b: { x: number; y: number }) => number) | null): void {
  distanceImpl = fn ?? ((a, b) => Math.abs(a.x - b.x) + Math.abs(a.y - b.y));
}

// ── 单位状态 ──
/**
 * 这个单位还在施工吗（有建造点数的建筑）。
 *
 * 工地不是"半个建筑"：它挡路、能被打、看得见，但不能开火、不能产兵、不能动手。
 * 这样"塔要两回合才立起来"才是一个真实的窗口——对手看得见你在修，
 * 也有机会在它成型之前拆掉它。
 */
export function underConstruction(u: Unit): boolean {
  if ((u.buildNeed ?? 0) > 0) return (u.buildDone ?? 0) < (u.buildNeed ?? 0);
  // 旧存档的写法：只剩回合数
  return (u.buildLeft ?? 0) > 0;
}

/**
 * 这个单位现在拥有哪些技能：天赋（兵种表）+ 学会的（extraSkills）− 遗忘的。
 * 同 id 以实例为准（允许学会一个覆盖天赋同名技能的新版本）。
 */
export function skillsOf(
  s: { unitTypes: Record<string, UnitTypeDef> }, 
  u: Unit
): SkillDef[] {
  const base = s.unitTypes[u.type]?.skills ?? [];
  const lost = u.lostSkillIds ?? [];
  const kept = base.filter((k) => !lost.includes(k.id));
  const out: SkillDef[] = [];
  const seen = new Set<string>();
  for (const k of [...kept, ...(u.extraSkills ?? [])]) {
    if (seen.has(k.id)) continue;
    seen.add(k.id);
    out.push(k);
  }
  return out;
}

// ── 占地：一格与多格 ──────────────────────────────────────────────────
//
// 单位/建筑以**左上角为锚点**占 n×n 格（n = 任意正整数，缺省 1）。为什么不做成
// "中心点 + 半径"：锚点语义下 `u.x/u.y` 只需要读一次，所有既有的
// 存档、AI 打分、渲染定位都不用改形状；而 2×2 的"中心"其实是 2.5 格，
// 半格坐标会污染每一个距离计算。
//
// 三件事必须一致，否则会出现"看着在这儿、规则说在那儿"：
//   1. 判定（unitAt / unitsAt / canStandAt / blockedFor）
//   2. 距离（distToUnit / distToUnitRect）
//   3. 落子（canStandAt / buildSiteError / 产兵位）

/** 占地边长：缺省 1，**任意正整数**（2026-12-20 用户定：原只允许 1|2）。传单位或兵种 id 都行。 */
export function footprintOf(s: GameState, u: Pick<Unit, 'type' | 'custom'> | Pick<City, 'size'> | string): number {
  /*
   * 单位自己的覆盖（法相天地）：放大之后就是 2×2。
   *
   * 放在兵种表之前而不是改 `unitTypes`：兵种表是**所有同类单位共用**的，
   * 改了它等于全场同类一起变大。而这条法术只该让**这一个**人变大。
   */
  if (typeof u !== 'string') {
    if ('size' in u) return u.size;
    const over = u.custom?.['footprint'];
    if (typeof over === 'number' && Number.isInteger(over) && over >= 1) return over;
  }
  const type = typeof u === 'string' ? u : u.type;
  const fp = s.unitTypes[type]?.footprint;
  return typeof fp === 'number' && Number.isInteger(fp) && fp >= 1 ? fp : 1;
}

/** 这一格是不是被它占着。锚点左上，占 n×n。 */
export function coversTile(s: GameState, u: BoardUnit, x: number, y: number): boolean {
  const n = footprintOf(s, u);
  return x >= u.x && x < u.x + n && y >= u.y && y < u.y + n;
}

/** 它占的那几格（渲染、存档校验、AI 打分都用得上） */
export function tilesOfUnit(s: GameState, u: BoardUnit): Array<{ x: number; y: number }> {
  const n = footprintOf(s, u);
  const out: Array<{ x: number; y: number }> = [];
  for (let dy = 0; dy < n; dy++) {
    for (let dx = 0; dx < n; dx++) out.push({ x: u.x + dx, y: u.y + dy });
  }
  return out;
}

/**
 * 一个坐标到某个单位的距离：到它**覆盖范围**的最近一格。
 *
 * 打一座 2×2 的兵营，站在它右下角旁边就该是一格，而不是"到左上角三格"。
 * 距离只认锚点的话，大建筑会显得比它看起来更难打——玩家没法从画面推出射程。
 */
export function distToUnit(s: GameState, from: { x: number; y: number }, u: BoardUnit): number {
  const n = footprintOf(s, u);
  const cx = Math.min(Math.max(from.x, u.x), u.x + n - 1);
  const cy = Math.min(Math.max(from.y, u.y), u.y + n - 1);
  return Math.abs(from.x - cx) + Math.abs(from.y - cy);
}

/**
 * 两个单位之间的距离：两个矩形的最近距离（锚点对小单位等价于曼哈顿距离）。
 *
 * **不同图的单位距离无穷远**（2026-12-03）。原来只比坐标不比图，于是
 * 地球 (3,4) 的兵和月球 (3,4) 的舱段会被算成"挨着"——光环、治疗、
 * "相邻友军"这类判定全都会跨图误伤。返回 `Infinity` 而不是某个大数：
 * 任何 `<= radius` 的自然比较都会放掉它，不用在每个调用点记得"再判一下图"。
 */
export function distBetweenUnits(s: GameState, a: BoardUnit, b: BoardUnit): number {
  if (boardIdOf(a) !== boardIdOf(b)) return Infinity;
  const na = footprintOf(s, a);
  const nb = footprintOf(s, b);
  const ax2 = a.x + na - 1;
  const ay2 = a.y + na - 1;
  const bx2 = b.x + nb - 1;
  const by2 = b.y + nb - 1;
  const dx = Math.max(0, Math.max(b.x - ax2, a.x - bx2));
  const dy = Math.max(0, Math.max(b.y - ay2, a.y - by2));
  /* 周期边界（无限空间）：越界的两个单位按「绕圈后的最近边」算。 */
  const g = boardOf(s, boardIdOf(a));
  if ((g as { wrap?: boolean }).wrap === true) return wrapDelta(dx, g.w) + wrapDelta(dy, g.h);
  return dx + dy;
}

/** 周期边界：把坐标差折回 [-size/2, size/2]（走哪边近就哪边；d=size-1 要折成 -1） */
export function wrapDelta(d: number, size: number): number {
  if (size <= 0) return d;
  const m = ((d % size) + size) % size;
  return m > size / 2 ? size - m : m;
}

/** 周期边界：把坐标按图宽高绕回界内（任意整数 → [0, size)） */
export function wrapCoord(v: number, size: number): number {
  if (size <= 0) return v;
  return ((v % size) + size) % size;
}
export function isCityUnit(piece: BoardUnit): piece is City {
  // 部分旧回放和调试工具直接传入未经过存档解码的局面。
  return 'kind' in piece ? piece.kind === 'city' : 'size' in piece;
}

/** 可运行的城墙与产线。废墟仍是棋盘上的固定设施。 */
export function isActiveCity(city: City): city is ActiveCity {
  return city.ruined !== true && city.owner !== null;
}

export function sameTeam(s: GameState, a: PlayerId | null, b: PlayerId | null): boolean {
  if (a === null || b === null) return false;
  if (a === b) return true;
  /*
   * 席位表的 `team` 是权威（2026-12-18 第 3 步）：席位带 team 时按它判——
   * 同席（同队）天然不互打。老关卡（`config.level.seats.teams`）优先——
   * 因为它是作者显式声明的同盟（而且老存档的席位 team 是默认的「各自一队」）。
   */
  const lvTeams = s.config.level?.seats?.teams;
  if (lvTeams && lvTeams.length > 0) {
    return lvTeams.some((group) => group.includes(a) && group.includes(b));
  }
  const sa = s.seats?.find((x) => x.id === a);
  const sb = s.seats?.find((x) => x.id === b);
  if (sa && sb && sa.team !== undefined && sb.team !== undefined) return sa.team === sb.team;
  return false;
}

/** 旧攻城动作和按棋盘实体 ID 发出的攻击共用目标解析。 */
export function combatTargetOf(s: GameState, action: CombatAction): BoardUnit | undefined {
  if (action.type === 'SIEGE') return s.cities.find((city) => city.id === action.cityId);
  return s.units.find((unit) => unit.id === action.targetId) ?? s.cities.find((city) => city.id === action.targetId);
}

/* ── 视野：纯查询 ────────────────────────────────────────────────
 *
 * 为什么进来的是"视野来源"而不是规则函数：`visionOf` 会跑扩展钩子
 * （`modifyVision`、状态、驻军），那些是**规则**，query 不认识也不该认识。
 * 所以这一层只做几何：给我一组 (图, 圆心, 半径)，我回答"这一格在不在圈里"。
 * 规则层把 `forEachVisionSource` 注入进来，两边共用同一份判定。
 */

/**
 * 一个视野来源：哪张图上、圆心、半径。
 *
 * `unit` 只有"单位来源"才有（城市来源没有）——2026-12-16 视线遮挡要问它
 * "是不是空中单位"（空中不被遮挡）。不写 `unit` 的来源按地面算。
 */
export interface VisionSource {
  board: BoardId;
  x: number;
  y: number;
  r: number;
  unit?: Unit;
  airborne?: boolean;
}

/** 规则层注入：把某一方此刻的视野来源喂给 `fn`（含扩展修正后的视野） */
let visionSourceWalker: ((s: GameState, p: PlayerId, fn: (v: VisionSource) => void) => void) | null = null;

export function registerVisionSources(
  fn: (s: GameState, p: PlayerId, cb: (v: VisionSource) => void) => void,
): void {
  visionSourceWalker = fn;
}

/**
 * 规则层注入：**这个单位自己的高度修正**（`unitHeightOf − 脚下地形高度`）。
 *
 * 视线遮挡（`terrainBlocksSight`）拿它算观察者眼睛的绝对高度：只按地形高度时，
 * 站在台地（高 2 层）看周围同层的台地，会把它们算成「比观察者高」而挡住。
 * 没注入时按 0（纯地形高度，旧行为）。
 */
let visionSourceHeightWalker: ((s: GameState, unit: Unit) => number) | null = null;

export function registerVisionSourceHeight(fn: (s: GameState, unit: Unit) => number): void {
  visionSourceHeightWalker = fn;
}

/**
 * 规则层注入：**某个单位此刻的实际视野半径**（含地形/驻军/状态/扩展钩子）。
 *
 * 为什么放这里：`visionOf` 住在 `rules.ts`（它会跑扩展的 `modifyVision` 钩子和状态修正），
 * 而收容包里"凝视"这类判断要读"实际视野"，又不能 import `rules.ts`（会成环，见
 * `src/core/containment/README.md`）。用和 `registerVisionSources` 同一个注入法：
 * `rules.ts` 加载时注册，收容等低层模块用 `visionRadiusOf(s, unit)` 查。
 * 没注入时返回 -1（调用方回退自己的估算）。
 */
let visionRadiusReader: ((s: GameState, unit: Unit) => number) | null = null;

export function registerVisionRadius(fn: (s: GameState, unit: Unit) => number): void {
  visionRadiusReader = fn;
}

/** 某个单位此刻的**实际视野半径**（走 `rules.visionOf` 注册进来的那份）；没注入返回 -1 */
export function visionRadiusOf(s: GameState, unit: Unit): number {
  return visionRadiusReader ? visionRadiusReader(s, unit) : -1;
}

/**
 * 规则层注入：**某个单位这一回合走得到的格（含步数代价、绕得开障碍、不含地形高价）**。
 *
 * 为什么放这里：`searchMovement` 住在 `rules.ts`（要读地形、占位、扩展的 moveCost 钩子），
 * 而收容包的单兵 AI（孽蜥/雕像/蜡像/恐怖老人）不能 import `rules.ts`（会成环）。
 * 以前各 AI 自己在 `canStandAt` 上做曼哈顿贪心 BFS：被河/山/墙一挡就只会"朝直线走一步"，
 * 绕不过去。现在统一用引擎的 `searchMovement`（和玩家界面高亮的可达格同一把尺子），
 * 返回「格号 → 步耗」。
 */
let reachableReader: ((s: GameState, unit: Unit) => Map<number, number>) | null = null;

export function registerReachableTiles(fn: (s: GameState, unit: Unit) => Map<number, number>): void {
  reachableReader = fn;
}

/** 某单位此刻可达格（格号 → 步耗）；没注入返回空 Map（调用方回退自己的估算） */
export function reachableTilesOf(s: GameState, unit: Unit): Map<number, number> {
  return reachableReader ? reachableReader(s, unit) : new Map();
}

/**
 * 「这个兵站在这儿能不能打那个目标」——由规则层注入 `canStrike`（2026-12-20，给海鳗 AI 用）。
 * 收容包不能 import rules.ts（成环红线），但 AI 需要和引擎同一把尺子判「够不够得着」
 *（含射程、层、地形、恐惧封攻等），否则会提出被规则层拒掉的动作。
 * 没注入时退化成按射程 + 身体距离估（老行为）。
 */
let strikeReader: ((s: GameState, attacker: Unit, target: Unit) => boolean) | null = null;

/** 扩展技能的候选和结算都要考虑隐匿、反潜及共享视野，不能只查格子。 */
let sightOfUnit: ((s: GameState, side: PlayerId, target: Unit) => boolean) | undefined;
export function registerUnitSight(fn: NonNullable<typeof sightOfUnit>): void {
  sightOfUnit = fn;
}
export function unitInView(s: GameState, side: PlayerId, target: Unit): boolean {
  return side === target.owner || (sightOfUnit?.(s, side, target) ?? !s.fog);
}

export function registerCanStrike(fn: (s: GameState, attacker: Unit, target: Unit) => boolean): void {
  strikeReader = fn;
}

/** 能不能打（够得着）；没注入时返回 false 让调用方走自己的距离估算 */
export function canStrikeOf(s: GameState, attacker: Unit, target: Unit): boolean | null {
  return strikeReader ? strikeReader(s, attacker, target) : null;
}

/**
 * 视野半径判定：**曼哈顿距离**。
 *
 * 本作所有"几格"的口径都是曼哈顿（移动、攻击、威胁圈），视野原来写成
 * `dx*dx + dy*dy <= r*r`——那是欧氏圆，斜角方向会比走得到的距离更远
 * （视野 3 时 (2,2) 曼哈顿是 4，圆判定 2.83 仍算看得见），两边口径不一致。
 *
 * 2026-12-08 统一到这一处：`visibleTilesOn`、`canSeeTile`、`inNaturalVision`
 * 都只调这里，改口径不用再改三遍。
 */
export function inVisionRange(dx: number, dy: number, r: number): boolean {
  return Math.abs(dx) + Math.abs(dy) <= r;
}

/**
 * 这一格在不在"某一方自己的视野"里（不含点亮、侦察、额外视野那三层）。
 *
 * 只看圆形视野：单位与城市各给一个圆。这一条被 `canSeeTile` 和
 * `visibleTilesOn` 共用，所以"画得亮的格"和"打得到的格"不会再各算一套。
 */
/** 这个视野来源（单位）有没有「超感知」：有的话视野不被遮挡 */
function sourceHasSuperSense(s: GameState, unit: Unit | undefined): boolean {
  if (!unit) return false;
  const def = s.unitTypes[unit.type];
  return !!def && (def.abilities ?? []).includes('super-sense');
}

export function inNaturalVision(s: GameState, p: PlayerId, board: BoardId, x: number, y: number): boolean {
  if (!visionSourceWalker) return false;
  let lit = false;
  visionSourceWalker(s, p, (v) => {
    if (lit || v.board !== board) return;
    /* 周期边界（无限空间）：按「绕圈后的最短差」算这一格在不在视野半径内。 */
    const g = boardOf(s, board);
    const wrap = (g as { wrap?: boolean }).wrap === true;
    const dx = wrap ? wrapDelta(x - v.x, g.w) : x - v.x;
    const dy = wrap ? wrapDelta(y - v.y, g.h) : y - v.y;
    if (!inVisionRange(dx, dy, v.r)) return;
    // 视线遮挡（2026-12-16）：圆里还要视线没被地形高度挡住；
    // 带「超感知」（能力 super-sense）的单位视野不被遮挡
    /* 观察者自己的高度修正也要传进来（`unitHeightOf − 脚下地形高度`）——
     * 否则 `terrainBlocksSight` 只能按**地形高度**算观察者眼睛，站在台地上时
     * 周围同层的台地也算「比观察者高」→ 视野被自己旁边挡住（用户实机发现）。
     * 高度查询由 `rules.ts` 注入（query 不 import rules，会成环）。 */
    const obsDelta = v.unit && visionSourceHeightWalker ? visionSourceHeightWalker(s, v.unit) : 0;
    if (visionSourceSees(s, v, x, y, v.airborne, sourceHasSuperSense(s, v.unit), obsDelta)) lit = true;
  });
  return lit;
}

/** 事件点亮的是地球格，按轮次过期。 */
export function isRevealedTile(s: GameState, board: BoardId, x: number, y: number): boolean {
  if (board !== EARTH || !s.revealed?.length) return false;
  const i = y * boardOf(s, board).w + x;
  return s.revealed.some((r) => r.i === i && r.until >= (s.round ?? 1));
}

/**
 * 这一方**真正看得见**这一格吗。
 *
 * 和 `playerView` 的裁剪同源，但**不看 `state.fog` / `showAll`**：
 * 那两个是"玩家想不想看全图"，不是"能不能打到"。关掉迷雾之后双方都看得见
 * 整张地图，但打一个没人看见的目标依然不该成立——"看全图 ≠ 能打全图"。
 *
 * 四层，从便宜到贵：
 *   1. 自己的视野圈（走注入的 `inNaturalVision`）；
 *   2. 城的格子**永远看得见**（城墙是公开信息，否则雾里连城都拆不了）；
 *   3. 「点亮一回合」（`spotlight.ts`，核心机制，任何图都认）；
 *   4. 侦察情报（`recon.ts`，遥感模块看到的那几格）。
 *
 * 额外视野（扩展钩子 `extraVision`）只在规则层有，所以本函数不认识它——
 * 规则层那个包装（`rules.canSeeTile`）先问这里、再补那一层。
 */
export function canSeeTileOn(
  s: GameState,
  side: PlayerId,
  board: BoardId,
  x: number,
  y: number,
): boolean {
  // 上帝模式关雾看全图（G3，2026-12-14：读 config.god.fogView === 'off'，不再读 godMode）
  if (godFogOff(s)) return true;
  const tile = tileAtOn(s, board, x, y);
  if (!tile) return false;
  if (tile.cityId || isRevealedTile(s, board, x, y)) return true;
  if (inNaturalVision(s, side, board, x, y)) return true;
  const cell = y * boardOf(s, board).w + x;
  if (spotlightCellsOn(s, side, board).includes(cell)) return true;
  if (reconCellsOn(s, side, board).includes(cell)) return true;
  return false;
}
