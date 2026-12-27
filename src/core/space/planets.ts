/**
 * 「照扩展的声明造星球」（2026-12-03 步 8）。
 *
 * ── 以前是什么样 ─────────────────────────────────────
 *
 * 加一张图只能在核心的初始化代码里手写一句：
 *
 *     state.boards.moon = createMoonBoard(earthW(state), state.seed);
 *
 * 谁带来的、叫什么、和谁连着，全散在几处。加第二颗星球要再抄一遍，
 * 还要记得去 `createStarmap` 里加节点、加航道。
 *
 * ── 现在 ────────────────────────────────────────────
 *
 * 扩展在自己的定义里写一条 `planets: [PlanetSpec]`，
 * 这里统一照着造。核心不认识"月球"这个词，也不认识以后的"火星"。
 *
 * ── 一条硬规矩：**先看这份存档里有没有** ────────────────
 *
 * 已经有那张图就不重造（导入存档、重开同一局都会走到这里）。
 * 重造会把玩家铺过的甲板、挖过的地形全抹掉。
 */

import type { Board, GameState, PlanetSpec } from '../types.ts';
import { earthW } from '../query.ts';
import { activeExpansions } from '../expansions.ts';
import { createStarmap } from './starmap.ts';
import { EARTH, registerDeclaredBoardIds } from '../board.ts';

/**
 * 这一局启用的扩展里，所有声明的星球（按扩展加载顺序）。
 *
 * 顺手去重：两个扩展声明了同一个 id 时，**先加载的赢**——
 * 和航线（步 6）是同一条口径。
 */
export function declaredPlanets(s: GameState): PlanetSpec[] {
  const out: PlanetSpec[] = [];
  const seen = new Set<string>();
  for (const e of activeExpansions(s)) {
    for (const p of e.planets ?? []) {
      if (seen.has(p.id)) continue;
      seen.add(p.id);
      out.push(p);
    }
  }
  return out;
}

/**
 * 这一局声明上有哪些图的 id（**不造图**，只报清单）。
 *
 * 给 `core/board.ts` 的 `boardOf` / `declaredBoardIds` 用：
 * 它们要判断"这个 id 是不是有声明但还没建"。
 *
 * 注意：`board.ts` 是核心最底层（几乎谁都 import 它），所以这个函数
 * 只能读扩展表，不能反向 import 会绕回 board 的模块。
 */
export function declaredPlanetIds(s: GameState): string[] {
  return declaredPlanets(s).map((p) => p.id);
}

/*
 * 登记给核心：`board.ts` 要用它判断"有声明但没建"（见那里的 `boardOf`）。
 * 为什么是登记而不是核心直接 import 这里：会成环（board → planets → starmap → board）。
 */
registerDeclaredBoardIds(declaredPlanetIds);

/**
 * 按声明把还没造出来的图造出来；返回这次真的造了哪几张。
 *
 * 顺带把星图建好（2026-12-03 步 8）：**声明里有星球，就该有星图**。
 * 以前这一步写在太空包的 `onMatchStart` 里，所以"只声明了星球、没写那个钩子"
 * 的扩展会造出图但星图上没有节点——测试当场发现（测试星球就属于这种）。
 */
/** 按声明把星图建出来（**只建星图，不建图**——2026-12-04 步 3b） */
export function ensureStarmap(s: GameState): void {
  const specs = declaredPlanets(s);
  if (specs.length > 0) s.starmap ??= createStarmap({ boards: specs });
}

/**
 * **只建星图，不建地图**（2026-12-04 步 3b：真懒创建）。
 *
 * 以前这个函数叫 `ensureDeclaredPlanets`，会把声明里的每张图都造出来。
 * 现在改成什么都不建——星图节点来自**声明**（它本来就不需要真图），
 * 图等"真的要用"再建（`ensureBoardBuilt`）。
 *
 * 保留这个函数名是为了让 `setup.ts` 的调用点读起来还是"开局初始化"，
 * 但它现在只做星图那一半。
 *
 * 什么时候建图：切图、跨图投送到达、空间站生成、上帝模式造图……
 * 一句话：**有人要拿这张图的格子了**。
 */
/**
 * 把所有声明里的图**立刻全造出来**。
 *
 * 业务代码**不该**用它（懒创建才是目标）。它存在是为了测试：
 * 一堆用例验的是"图造好之后的行为"，需要月球一开局就在。
 */
export function buildAllDeclared(s: GameState): void {
  for (const spec of declaredPlanets(s)) {
    if (s.boards?.[spec.id]) continue;
    s.boards ??= {};
    s.boards[spec.id] = makePlanetBoard(spec, s);
  }
}

export function initDeclaredBoards(s: GameState): void {
  ensureStarmap(s);
}

/**
 * 照一条声明造一张图。
 *
 * **`create` 收的是"地球边长"，不是"这张图的边长"** —— 尺寸怎么由地球
 * 换算成自己那张图，是各星球自己的事（月球是 ×0.75 再夹最小值）。
 * 这里只负责把地球边长和种子递进去。
 *
 * 为什么不在核心统一算：`sizeRatio`/`minSize` 是**声明出来给人看的**
 * （界面、文档、校验能用），真正的换算在 `create` 里。核心替它算一遍
 * 就等于有两处会算错（这一步真踩过：外面乘了一遍、里面又乘一遍，
 * 12×12 的地球算出 9×9 的月球）。
 */
/**
 * 「谁要用谁先建」的唯一入口（2026-12-04 步 3）。
 *
 * 调用时机只有明显的几处：切图、跨图投送到达、空间站生成、上帝模式造图。
 * **不要**在 `boardOf` 这种"读一下"的地方调它——读状态的函数有副作用
 * 是极难查的 bug（存档、回放、AI 搜索都会走到那里）。
 *
 * 返回 true = 这次真的建了。
 */
export function ensureBoardBuilt(s: GameState, id: string): boolean {
  if (id === EARTH || s.boards?.[id]) return false;
  const spec = declaredPlanets(s).find((p) => p.id === id);
  if (!spec) return false;
  s.boards ??= {};
  s.boards[id] = makePlanetBoard(spec, s);
  return true;
}

export function makePlanetBoard(spec: PlanetSpec, s: GameState): Board {
  const board = spec.create(earthW(s), s.seed);
  /*
   * 声明里的属性/航线覆盖造图函数给的那份 —— 声明是"对外承诺"，
   * 造图函数只管格子长什么样。两个都写时以声明为准，免得两处不一致。
   */
  return {
    ...board,
    id: spec.id,
    name: spec.name,
    kind: spec.kind,
    ...(spec.attrs ? { attrs: spec.attrs } : {}),
    ...(spec.lanes ? { lanes: spec.lanes } : {}),
    /* 步 2：声明里没写就是"不上星图"，这里不传 = 沿用造图函数给的（一般也没有） */
    ...(spec.onStarmap ? { onStarmap: true } : {}),
  };
}
