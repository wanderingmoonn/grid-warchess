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
import { nodeOf } from './starmap.ts';
import { cellName, landCargoOn, landingSpotOn } from './transit.ts';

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

/** 这座井货舱装几个 */
export function holdOf(def: UnitTypeDef | undefined): number {
  const raw = def?.traits?.[SILO_HOLD_KEY];
  if (typeof raw === 'number' && raw > 0) return Math.round(raw);
  return def?.carry?.hold?.max ?? 1;
}

/** 这座井给太空建设打几折（0 = 不打折） */
export function stationDiscountOf(def: UnitTypeDef | undefined): number {
  const raw = def?.traits?.[SILO_DISCOUNT_KEY];
  return typeof raw === 'number' && raw > 0 ? raw : 0;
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
  vision: 4,
  // 2×2：发射井是个场地，不是一个箱子。四格一起挡路、一起挨打。
  footprint: 2,
  // 只能建在平原：要一块平地当发射场，也顺手把"河道里竖一枚火箭"挡掉
  buildOn: ['plain'],
  /**
   * 货舱：默认 1 个。
   *
   * 2026-12-02 起"装几个"也写进 `traits`（`SILO_HOLD_KEY`），这里保留
   * `carry` 是因为**装载/卸载那套动作读的是它**（`core/carry.ts`）。
   * 两者必须一致——`holdOf` 是唯一的口径，兵种表里别各写一个数。
   */
  carry: { hold: { max: 1 } },
  traits: {
    [SILO_LAUNCHES_KEY]: 1,
    [SILO_HOLD_KEY]: 1,
    // 时代 5 这座基础井：不参与太空建设折扣（折扣本来就是它自己提供的，见 `station.ts`）
    [SILO_DISCOUNT_KEY]: 0,
  },
};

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
  return u.type === SILO_ID && !!s.unitTypes[SILO_ID];
}

function log(s: GameState, p: PlayerId, text: string, open = false): void {
  s.log.push({ turn: s.turn, player: p, text, open });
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
  if (!landingSpotOn(s, board)) return '站里没有空位了';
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
  const landed = landCargoOn(s, silo.owner, board, cargo, name);
  if (landed.length === 0) return '站里没有空位了';

  silo.cargo = [];
  noteLaunch(s, silo);
  log(
    s,
    silo.owner,
    `${landed.map((u) => s.unitTypes[u.type]?.name ?? u.type).join('、')} 乘火箭进入${name}`,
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
