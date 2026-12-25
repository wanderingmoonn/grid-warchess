/**
 * 曲速泡 · 传送 / 复制 / 抹杀（2026-12-25）。
 *
 * 规则（作者 2026-12-25 定）：
 *   1. 四个传送点，两两相对：
 *        · 地球上「入口」那 4 格 ↔ 泡内**左下角** 4 格（泡内入口）
 *        · 泡内**右上角** 4 格（泡内出口） ↔ 地球上「出口」那 4 格
 *      同一张图上的传送点**不能互传**（只有地球入口和泡出口能配对——它们在不同图）。
 *   2. 单位走一步、**落脚在传送点格**（`onUnitStep` 的 to）→ 在对面那格造一个**完全相同的复制品**
 *      （`api.cloneUnit`：全部字段原样抄一份，只换 id 和位置）。
 *      · 对面格被别的单位占着 → **不生成**（作者口径）。
 *   3. 复制品造出来之后，**传送点上的两个单位各记一条"联系"**（`custom['warp:link']`）：
 *      `{ board, x, y, partnerId }` = 对面那个单位在哪、是谁。
 *   4. **任意一方离开传送点格**（下一步的落脚格不在"自己这个传送点"）→ 对面那个单位受
 *      「无视护甲、最大生命 101%」的伤害（`api.hurt` + `sourceAbility: 'warp-bubble'`，深度 9999）。
 *      ——作者说"不用多考虑"，就是字面意思：只要离开了格就抹杀。
 *   5. 走出传送点之后，这条"联系"就清掉（已经炸过了）。
 */
import type { AbilityApi } from '../../ability-hooks.ts';
import type { BoardId, GameState, Unit } from '../../types.ts';
import { boardIdOf } from '../../board.ts';
import {
  WARP_BUBBLE,
  WARP_COPY_OF_KEY,
  WARP_ENTRY_CELLS,
  WARP_EXIT_CELLS,
  WARP_LINK_KEY,
  WARP_SOURCE_ABILITY,
  type WarpLink,
} from './data.ts';
import {
  earthPortalsOf,
  hasWarpBubble,
  isBubbleEntry,
  isBubbleExit,
  isWarpBubbleBoard,
} from './board.ts';

type Custom = Record<string, unknown>;

function customOf(u: Unit): Custom {
  return (u.custom ??= {});
}

/** 这个单位身上的"传送联系"（没站传送点 / 没复制过 → undefined） */
export function warpLinkOf(u: Unit): WarpLink | undefined {
  const v = (u.custom as Custom | undefined)?.[WARP_LINK_KEY];
  if (!v || typeof v !== 'object') return undefined;
  const l = v as WarpLink;
  if (typeof l.partnerId !== 'string' || typeof l.board !== 'string') return undefined;
  return l;
}

/** 写 / 清联系 */
export function setWarpLink(u: Unit, link: WarpLink | null): void {
  const c = customOf(u);
  if (link) c[WARP_LINK_KEY] = link;
  else delete c[WARP_LINK_KEY];
}

/** 这个单位在哪一格（按 id 找场上还活着的单位） */
function findUnit(s: GameState, id: string): Unit | null {
  for (const u of s.units) if (u.id === id && u.hp > 0) return u;
  return null;
}

/** 这格是不是"这个图的传送点"：泡内认左下角 4 格 + 右上角 4 格；地球认随机挑的 8 格 */
export function isPortalCell(s: GameState, board: string, x: number, y: number): boolean {
  if (board === 'earth') return earthPortalsOf(s).some((p) => p.x === x && p.y === y);
  if (isWarpBubbleBoard(s, board)) return isBubbleEntry(x, y) || isBubbleExit(x, y);
  return false;
}

/** 泡内这格是入口还是出口（不是传送点 → null） */
function bubbleRoleOf(x: number, y: number): 'entry' | 'exit' | null {
  if (isBubbleEntry(x, y)) return 'entry';
  if (isBubbleExit(x, y)) return 'exit';
  return null;
}

/** 地球这格是入口还是出口（不是传送点 → null） */
function earthRoleOf(s: GameState, x: number, y: number): 'entry' | 'exit' | null {
  for (const p of earthPortalsOf(s)) {
    if (p.x === x && p.y === y) return p.role;
  }
  return null;
}

/**
 * 从 `board(x, y)` 这个传送点走进去，对面是哪里（不存在 / 没建泡 → null）。
 *   · 地球入口 → 泡内左下角 4 格
 *   · 泡内入口 → 地球上的入口 4 格
 *   · 泡内出口 → 地球上的出口 4 格
 *   · 地球出口 → 泡内右上角 4 格
 */
function counterpartCells(
  s: GameState,
  board: string,
  x: number,
  y: number,
): { board: string; role: 'entry' | 'exit'; cells: ReadonlyArray<{ x: number; y: number }> } | null {
  if (board === 'earth') {
    const role = earthRoleOf(s, x, y);
    if (!role) return null;
    if (!hasWarpBubble(s)) return null;
    return { board: WARP_BUBBLE, role, cells: role === 'entry' ? WARP_ENTRY_CELLS : WARP_EXIT_CELLS };
  }
  if (isWarpBubbleBoard(s, board)) {
    const role = bubbleRoleOf(x, y);
    if (!role) return null;
    const list = earthPortalsOf(s).filter((p) => p.role === role).map((p) => ({ x: p.x, y: p.y }));
    if (list.length === 0) return null;
    return { board: 'earth', role, cells: list };
  }
  return null;
}

/** 对面要不要落在这个传送点格上：4 格里选一个**没单位**的（按 hashPick 定） */
function pickFreeCell(
  s: GameState,
  board: string,
  cells: ReadonlyArray<{ x: number; y: number }>,
  hashPick: (s: GameState, salt: number, n: number) => number,
): { x: number; y: number } | null {
  const free = cells.filter(
    (c) => !s.units.some((u) => u.hp > 0 && boardIdOf(u) === board && u.x === c.x && u.y === c.y),
  );
  if (free.length === 0) return null;
  const idx = Math.min(free.length - 1, Math.max(0, hashPick(s, 0x0a2b + cells.length * 31, free.length)));
  return free[idx]!;
}

/** 对面格被占 / 没空格可落 → 不生成复制品（作者口径） */
export function warpBlocked(s: GameState, board: string, x: number, y: number): boolean {
  const cp = counterpartCells(s, board, x, y);
  if (!cp) return true;
  return cp.cells.every((c) => s.units.some((u) => u.hp > 0 && boardIdOf(u) === cp.board && u.x === c.x && u.y === c.y));
}

/**
 * 执行一次"传送"：在对面那格造一个完全相同的复制品，并给两边各记一条联系。
 * 对面格被占 / 没有空位 → 不生成（返回 null，不记联系）。
 * `unit` 是刚走上传送点格的原单位。
 */
export function tryWarp(
  s: GameState,
  unit: Unit,
  api: Pick<AbilityApi, 'hashPick' | 'cloneUnit'>,
): Unit | null {
  if (unit.hp <= 0) return null;
  const fromBoard = boardIdOf(unit);
  const cp = counterpartCells(s, fromBoard, unit.x, unit.y);
  if (!cp) return null;
  // 对面这张图得建好了（地球永远有；泡没建 → counterpartCells 已返回 null）
  const spot = pickFreeCell(s, cp.board, cp.cells, api.hashPick);
  if (!spot) return null; // 对面 4 格全被占 → 不生成复制品
  const copy = api.cloneUnit?.(s, unit, { board: cp.board as BoardId, x: spot.x, y: spot.y }, WARP_SOURCE_ABILITY);
  if (!copy) return null;
  // 复制品先把自己身上的"旧联系"清掉（完全复制会把原件身上的联系也抄过去）
  setWarpLink(copy, null);
  customOf(copy)[WARP_COPY_OF_KEY] = unit.id;
  // 两边各记一条：我在哪，对面是谁、在哪
  setWarpLink(unit, { board: cp.board, x: spot.x, y: spot.y, partnerId: copy.id });
  setWarpLink(copy, { board: fromBoard, x: unit.x, y: unit.y, partnerId: unit.id });
  return copy;
}

/**
 * 一步走完之后的判定（`onUnitStep` 调）：
 *   · 这一格的落脚（to）是传送点 → 传送（造复制品）；
 *   · 这个单位身上有"联系"、但落脚格**不在**它那个传送点上 → 它离开了传送点格 →
 *     对面那个单位受 101% 无视护甲伤害（抹杀），然后清掉联系。
 *
 * "它那个传送点"= 联系里记的对面 `board/x/y` 反过来看：联系我们只记对面那格，
 * 所以"自己离开哪格"要靠单位当前的（走的这一格）——在 `from` 那一格是传送点、
 * `to` 不是 → 离开了。
 */
export function settleWarpStep(
  s: GameState,
  unit: Unit,
  from: { x: number; y: number },
  to: { x: number; y: number },
  api: Pick<AbilityApi, 'hashPick' | 'cloneUnit' | 'hurt' | 'pushLog' | 'maxHpOf'>,
): void {
  const board = boardIdOf(unit);
  // ① 离开传送点：走之前站的那格是传送点、这一格不是 → 抹杀对面的单位
  const link = warpLinkOf(unit);
  if (link) {
    const leftPortal = isPortalCell(s, board, from.x, from.y) && !isPortalCell(s, board, to.x, to.y);
    if (leftPortal) {
      breakPortalLink(unit, link, s, api);
      return;
    }
  }
  // ② 走上传送点：这一格（to）是传送点 → 传送（造复制品）
  if (isPortalCell(s, board, to.x, to.y)) {
    tryWarp(s, unit, api);
  }
}

/**
 * 离开传送点格 → 对面那个单位挨 101% 无视护甲伤害；清掉自己的联系。
 * 由外部（单位死亡 / 被挪走）或 `settleWarpStep` 调。
 */
export function breakPortalLink(
  unit: Unit,
  link: WarpLink,
  s: GameState,
  api: Pick<AbilityApi, 'hurt' | 'pushLog' | 'maxHpOf'>,
): void {
  setWarpLink(unit, null);
  const partner = findUnit(s, link.partnerId);
  if (!partner) return;
  const partnerLink = warpLinkOf(partner);
  // 只抹杀"还连着我"的那个对面（防止联系已经对不上）
  if (partnerLink && partnerLink.partnerId === unit.id) setWarpLink(partner, null);
  const maxHp = Math.max(1, api.maxHpOf ? api.maxHpOf(s, partner) : s.unitTypes[partner.type]?.maxHp ?? 1);
  const dmg = Math.ceil(maxHp * 1.01);
  api.hurt(s, partner, dmg, {
    sourceAbility: WARP_SOURCE_ABILITY,
    sourceName: '曲速泡',
    logText: `曲速泡：${nameOf(s, unit)} 离开传送点，对面那个 ${nameOf(s, partner)} 被抹杀（${dmg}）`,
  });
}

/**
 * 单位死了之后：它身上若还挂着"传送联系"，对面那个单位照样挨抹杀（死在传送点上 =
 * 这个传送点上的单位离开了）。由 `onUnitKilled` 调。
 */
export function settleWarpDeath(
  s: GameState,
  unit: Unit,
  api: Pick<AbilityApi, 'hurt' | 'pushLog' | 'maxHpOf'>,
): void {
  const link = warpLinkOf(unit);
  if (!link) return;
  breakPortalLink(unit, link, s, api);
}

function nameOf(s: GameState, u: Unit): string {
  return s.unitTypes[u.type]?.name ?? u.type;
}

/** 这个单位此刻站在传送点格上（读 `custom['warp:link']`） */
export function onWarpPortal(u: Unit): boolean {
  return !!warpLinkOf(u);
}
