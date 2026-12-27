/**
 * 「地图环境」：进入某张图就生效的**全图**影响。
 *
 * ── 为什么不用地形 / 不用扩展钩子 ──────────────────────
 *
 * 1. **不是地形**。地形是按格的（森林、环形山），而"外空缺氧"是整张图的事，
 *    和站在哪一格无关。硬塞进地形表，就得给每张图的每一格都改一遍，
 *    而且玩家看到的是"这块地不好"而不是"这里不能待"。
 *
 * 2. **不交给扩展自己算**。`modifyArmor` / `modifyMove` 钩子确实能做同样的事，
 *    但那样有三个地方要各自记得调（面板、结算、寻路），漏一个就会出现
 *    "面板写 2 甲、实际按 12 甲挨打"。放在核心 + 三处接入点，
 *    口径只有一份。
 *
 * 3. **豁免要能动态算**。空间站的维生仓是"造好就生效、被打掉就失效"，
 *    如果把结果写回 `board.hazard`，任何一条销毁路径漏了都会留下永久免疫。
 *    所以这里只提供"读的时候问一句"的钩子，**不缓存**。
 *
 * ── 多条环境（2026-12-03 步 2）────────────────────────────
 *
 * 以前一张图**只有一条**环境（`space-vacuum`："恶劣外空环境" = 护甲 ÷5 + 移动 ×0.5）。
 * 现在允许**多条**，每条只负责一件事：
 *
 *   低重力    移动 ×0.5
 *   气压不足  护甲 ÷5
 *
 * 两张图各自报上来的条数由 `board.hazards` 决定；旧字段 `board.hazard`
 * （单数）仍然认，自动变成"一条"。
 *
 * **多条之间不叠乘**：同一种影响（都在减移动）只取最强的那一条。
 * 这条规矩写在 `combineHazards` 里，别在调用方各写一遍。
 */

import type { BoardAttrs, BoardId, GameState, HazardSpec, Unit } from './types.ts';
import { attrsOf, boardIdOf, EARTH } from './board.ts';

/**
 * 这张图上的**每一条**环境（不考虑谁豁免）。
 *
 * 地球永远返回空数组：它连 `boards` 都不在里面（见 board.ts 开头）。
 *
 * 老字段 `hazard`（单数）和新的 `hazards`（复数）都认，两者都有就并起来——
 * 读老存档时不用写迁移代码。
 */
export function hazardListOf(s: GameState, board: BoardId): HazardSpec[] {
  if (board === EARTH) return [];
  const b = s.boards?.[board];
  if (!b) return [];
  const out: HazardSpec[] = [];
  if (b.hazard) out.push(b.hazard);
  if (b.hazards) out.push(...b.hazards);
  return out;
}

/**
 * 把多条环境**合并成一条**（同一种影响只取最强的那条）。
 *
 * 为什么要有它：`hazardArmorOf` / `hazardMoveOf` 这两个算账函数是"一条进、一条出"，
 * 而三处调用点（面板、结算、寻路）都要"多条合并之后的结果"。
 * 与其在每个调用点各合并一遍（那就是三份口径），不如在这里合并一次。
 *
 * 合并规则：
 *   · `armorDiv` 取**最大**（除得最狠的那个）；
 *   · `moveMul` 取**最小**（乘得最狠的那个）；保底 `moveMin` 跟它走；
 *   · 名字拼起来（"低重力 + 气压不足"），面板显示用。
 *
 * **不是乘法叠加**：那样两条减半会变成 ×0.25。用户 2026-12-03 定的规矩，
 * 写在 `docs/PLAN-BOARD-ATTRS.md` 的「硬规矩」第 1 条。
 */
export function combineHazards(list: readonly HazardSpec[]): HazardSpec | null {
  if (list.length === 0) return null;
  if (list.length === 1) return list[0]!;
  let armorDiv: number | undefined;
  let moveMul: number | undefined;
  let moveMin: number | undefined;
  for (const h of list) {
    if (h.armorDiv && h.armorDiv > 1 && (!armorDiv || h.armorDiv > armorDiv)) armorDiv = h.armorDiv;
    if (h.moveMul && h.moveMul < 1 && (!moveMul || h.moveMul < moveMul)) {
      moveMul = h.moveMul;
      moveMin = h.moveMin;
    }
  }
  return {
    id: list.map((h) => h.id).join('+'),
    name: list.map((h) => h.name).join(' + '),
    ...(armorDiv ? { armorDiv } : {}),
    ...(moveMul ? { moveMul } : {}),
    ...(moveMin ? { moveMin } : {}),
  };
}

/**
 * 这张图"总体上"的环境（多条合并后的一条）。
 *
 * 给**面板**和"这条图大概什么情况"的展示用。
 * 算账（护甲/移动）也走它——见 `hazardFor`。
 */
export function hazardOn(s: GameState, board: BoardId): HazardSpec | null {
  return combineHazards(hazardListOf(s, board));
}

/**
 * 某个单位是不是**豁免**当前环境（维生仓、宇航服这类）。
 *
 * 返回 true = 不受影响。注册方自己判断"管不管这张图"：
 * 维生仓只看自己那座站，所以别的图它会返回 false。
 */
export type HazardExempt = (s: GameState, unit: Unit, h: HazardSpec) => boolean;

/**
 * 豁免来源可以有好几个（航天员的宇航服、空间站的维生仓……），
 * 所以这里是**列表**不是单个函数：用单槽的话后注册的会悄悄覆盖先注册的，
 * 表现是"只开太空战争时航天员突然不免疫了"——那种 bug 没人查得出来。
 */
const exempts: HazardExempt[] = [];

export function registerHazardExempt(fn: HazardExempt): void {
  exempts.push(fn);
}

/** 这个单位现在实际承受的环境（null = 没有，或者它豁免了） */
/**
 * 「宇航服」能力：带上就免疫**外空造成的护甲折损**（真空/气压不足）。
 *
 * 为什么放在这里而不让太空包去 `registerHazardExempt`：
 * 那样每加一个航天兵种就得改一次注册，而"穿宇航服的人免疫外空"是一条
 * **跟兵种无关**的规则。现在它读能力名，新兵种只要在 `abilities` 里写
 * `'spacesuit'` 就自动生效。
 *
 * 只看外空（`SPACE_HAZARD`）而不是"所有环境"：以后的辐射、毒雾不该被
 * 一件宇航服一起免掉。
 */
const SPACESUIT_ABILITY = 'spacesuit';

/**
 * 一条环境的**类别**：它管的是哪件事。
 *
 * 2026-12-03 步 4：以前豁免靠"id 等于某个字符串"判，那是脆的——
 * 步 2 一拆 id，宇航服就突然不免了（真的踩过）。现在改成看**效果本身**：
 *
 *   · `armor`  —— 它在折护甲（气压不足、真空）
 *   · `move`   —— 它在减移动（低重力）
 *
 * 一件宇航服能挡住"外面没有空气"，所以免 `armor`；
 * 它挡不住"重力小"，所以不免 `move`。这个判据和 id 叫什么无关，
 * 以后加"辐射"（自己一个新的类别）也不会被宇航服顺手免掉。
 *
 * 一条环境同时管两件事时（老存档里那条 `space-vacuum`）返回两个类别。
 */
export type HazardKind = 'armor' | 'move';

export function hazardKinds(h: HazardSpec): HazardKind[] {
  const out: HazardKind[] = [];
  if (h.armorDiv && h.armorDiv > 1) out.push('armor');
  if (h.moveMul && h.moveMul < 1) out.push('move');
  return out;
}

/** 这条环境是不是"管护甲"的（气压不足、真空） */
export function isArmorHazard(h: HazardSpec): boolean {
  return hazardKinds(h).includes('armor');
}

/** 这个单位身上有没有某条能力（含后天挂上的） */
function hasAbility(s: GameState, unit: Unit, id: string): boolean {
  const def = s.unitTypes[unit.type];
  if (def?.abilities?.includes(id)) return true;
  if (unit.extraAbilities?.includes(id)) return true;
  return Boolean(unit.tempAbilities?.some((t) => t.until > (s.seatTurn?.[unit.owner] ?? 0) && t.ids.includes(id)));
}

/**
 * 这个单位现在实际承受的环境（null = 没有，或者它把所有条都豁免了）。
 *
 * 2026-12-03 步 2：从"一条"改成"多条各自判豁免、剩下的再合并"。
 *
 * **为什么每条各自判豁免，而不是先合并再判**：
 * 宇航服只免「气压不足」，不免「低重力」。如果先合并成一条再判，
 * 宇航服要么全免（连低重力也免了）、要么全不免（连真空也不免了），
 * 两种都不对。所以顺序是：一条一条过筛 → 剩下的合并。
 *
 * 步 2 里两条效果的 id 还是从旧 id 派生的（`space-vacuum` 拆成
 * `space-vacuum:grav` 和 `space-vacuum:air`），所以**行为与改之前完全一样**
 * 步 3 会把 id 换成正经的"低重力 / 气压不足"，那时这条判断要跟着改。
 */
export function hazardFor(s: GameState, unit: Unit): HazardSpec | null {
  const list = hazardListOf(s, boardIdOf(unit));
  if (list.length === 0) return null;
  const left: HazardSpec[] = [];
  for (const h of list) {
    if (isArmorHazard(h) && hasAbility(s, unit, SPACESUIT_ABILITY)) continue;
    if (exempts.some((fn) => fn(s, unit, h))) continue;
    left.push(h);
  }
  return combineHazards(left);
}

/* ===========================================================================
 * 从图的属性推出环境效果（2026-12-03 步 3）
 *
 * 以前一张图的环境是**手工配**的（"我给月球挂两条"）。现在改成**推**：
 * 看图的重力、气压是多少，自动得出结论。
 *
 * 阈值只有一个出处（下面两个常数），改这里就等于改所有星球。
 * ======================================================================== */

/** 重力低于这个值就算"低重力"。地球 100、月球 23、空间站 0 分居三档 */
export const LOW_GRAVITY_BELOW = 30;

/** 气压低于这个值就算"气压不足"。地球 100、月球 1、空间站 0 分居三档 */
export const LOW_PRESSURE_BELOW = 20;

/**
 * 效果系数（**和拆之前逐字相同**）。
 *
 * 不放进 `BoardAttrs` 是因为它们是"规则",不是"这张图是什么样"：
 * 所有低重力星球都该是同一套减益，不该每颗星球各写一份。
 * 真想给某颗星球特殊待遇，那属于"加一条新环境"，不是改这个数。
 */
const LOW_GRAVITY_MULT = 0.5;
const LOW_GRAVITY_MIN = 1;
const LOW_PRESSURE_DIV = 5;

/**
 * 一张图的属性 → 它该有的环境（可能是空数组）。
 *
 * 纯函数：只吃 `BoardAttrs`，不碰 state。所以：
 *   · 面板要显示"这张图有什么环境"可以直接算；
 *   · 测试可以拿任意一组数值验证推出什么，不用造一局。
 */
export function hazardsFromAttrs(attrs: BoardAttrs): HazardSpec[] {
  const out: HazardSpec[] = [];
  if (attrs.gravity < LOW_GRAVITY_BELOW) {
    out.push({
      id: 'low-gravity',
      name: '低重力',
      moveMul: LOW_GRAVITY_MULT,
      moveMin: LOW_GRAVITY_MIN,
    });
  }
  if (attrs.pressure < LOW_PRESSURE_BELOW) {
    out.push({
      id: 'low-pressure',
      name: '气压不足',
      armorDiv: LOW_PRESSURE_DIV,
    });
  }
  return out;
}

/**
 * 这个单位**该吃**的环境：从图属性推出来，再逐条过豁免。
 *
 * 这是步 3 之后算账走的路（`hazardFor` 已经不是唯一入口了——
 * 它现在只回答"图上挂了什么"，回答不了"从属性推应该是什么"）。
 *
 * 为什么不复用 `hazardFor`：那个读的是 `board.hazards`（挂上去的），
 * 而步 3 要的是"从数值推"。等步 3 收尾把挂上去的那份删掉之后，
 * 两个函数会合并——现在留着两个，是为了让这一步能单独验证。
 */
export function hazardFromAttrs(s: GameState, unit: Unit): HazardSpec | null {
  const attrs = attrsOf(s, boardIdOf(unit));
  const list = hazardsFromAttrs(attrs);
  if (list.length === 0) return null;
  const left: HazardSpec[] = [];
  for (const h of list) {
    if (isArmorHazard(h) && hasAbility(s, unit, SPACESUIT_ABILITY)) continue;
    if (exempts.some((fn) => fn(s, unit, h))) continue;
    left.push(h);
  }
  return combineHazards(left);
}

/**
 * 环境对护甲的影响：整除数，**无保底**。
 *
 * 无保底是有意的：护甲 12 的基地在月面上只剩 2，护甲 4 的舱段直接归零。
 * 这正是"穿宇航服很脆"的表达——要保底的话，环境就只是个小减益了。
 */
export function hazardArmorOf(armor: number, h: HazardSpec | null): number {
  if (!h?.armorDiv || h.armorDiv <= 1) return armor;
  return Math.floor(armor / h.armorDiv);
}

/** 环境对移动力的影响：乘完再抬到保底 */
export function hazardMoveOf(move: number, h: HazardSpec | null): number {
  if (!h?.moveMul || h.moveMul >= 1 || move <= 0) return move;
  return Math.max(h.moveMin ?? 1, Math.floor(move * h.moveMul));
}

/** 单条环境怎么念（"低重力：移动 ×0.5（保底 1）"） */
function oneHazardLine(h: HazardSpec): string {
  const bits: string[] = [];
  if (h.armorDiv && h.armorDiv > 1) bits.push(`护甲 ÷${h.armorDiv}（无保底）`);
  if (h.moveMul && h.moveMul < 1) {
    bits.push(`移动 ×${h.moveMul}${h.moveMin ? `（保底 ${h.moveMin}）` : ''}`);
  }
  return bits.length > 0 ? `${h.name}：${bits.join(' · ')}` : h.name;
}

/**
 * 面板上要显示的几行（没有环境就返回空数组）。
 *
 * 2026-12-03 步 2：一条环境拆成两条之后，**每条各占一行**。
 * 原来合并成一句会念成"低重力 + 气压不足：护甲 ÷5 · 移动 ×0.5"，
 * 玩家看不出哪个原因导致哪个结果。
 *
 * 传进来的可以是"合并过的"（`hazardOn`）也可以是单条——合并过的那个
 * 名字里带 `+`，这里按原样念一行，老调用点不用改。
 */
export function hazardLines(h: HazardSpec | null): string[] {
  if (!h) return [];
  return [oneHazardLine(h)];
}

/** 多条环境各占一行（步 2 起，面板优先用这个） */
export function hazardLinesOf(list: readonly HazardSpec[]): string[] {
  return list.map(oneHazardLine);
}
