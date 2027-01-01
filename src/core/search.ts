/**
 * 场上搜索（2027-01-01 用户）：普通面板「战场概览」里的一个搜索框——
 * 输入名字，把**玩家看得见**的匹配对象所在格交给棋盘高亮。
 *
 * 与上帝模式那三个搜索框（`ui/god-search.ts`）的关系：
 *   · 上帝模式是沙盒——搜全场、不管视野、分三个框（单位 / 物品 / 能力）；
 *   · 这里给普通对局用——**只搜看得见的**、一个框管兵种 / 地形 / 物品 / 能力，
 *     并且**连「说明」里出现的文字也搜**（兵种说明、地形说明、物品说明、能力说明）。
 *
 * 判据一句话：**看不到的东西搜不到**。
 *   · 格子视野：`tileVisibleTo(s, viewer, x, y, board)`（雾、视野半径、遮挡、忆记都在它里面）；
 *   · 单位藏起来：`unitInSightOf(s, viewer, u)`（格子可见 且 没藏起来：潜行 / 潜航 / 隐身 /
 *     刺客大师，贴脸能破）。
 *   两个都过 = 看得见。关雾（`s.fog === false`）时全部可见——和规则一致。
 *
 * 纯函数，不碰 DOM：`main.ts` 拿格子索引塞进 `BoardUi.searchTiles` 高亮。
 * 匹配口径沿用上帝模式：空格分词、每个词都要命中、大小写不敏感。
 */
import type { BoardId, GameState, PlayerId, Unit } from './types.ts';
import { boardIdOf, boardOf } from './board.ts';
import { footprintOf } from './query.ts';
import { isItemDrop } from './item-actions.ts';
import { TERRAIN_DEFS } from './terrain-defs.ts';
import { describeTerrain, unitPanelNoteLines } from './info.ts';
import { abilityById } from './ability-registry.ts';
import { unitAbilityIdsOf, tileVisibleTo, unitInSightOf } from './rules.ts';
import { manualTermLocked } from './manual-lock.ts';

/** 把查询词拆成小写词（空/只有空白 → 空数组 = 没有搜索） */
function words(q: string): string[] {
  return q.toLowerCase().split(/\s+/).map((w) => w.trim()).filter(Boolean);
}

function matchWords(hay: string, ws: readonly string[]): boolean {
  if (ws.length === 0) return true;
  const h = hay.toLowerCase();
  return ws.every((w) => h.includes(w));
}

/** 把单位的整个占地（1×1 / 2×2…）的格索引加进 `out` */
function addFootprint(s: GameState, u: { x: number; y: number; type: string; custom?: unknown }, w: number, h: number, out: Set<number>): void {
  const fp = Math.max(1, footprintOf(s, u as never));
  for (let dy = 0; dy < fp; dy += 1) {
    for (let dx = 0; dx < fp; dx += 1) {
      const x = u.x + dx;
      const y = u.y + dy;
      if (x < 0 || y < 0 || x >= w || y >= h) continue;
      out.add(y * w + x);
    }
  }
}

/** 某单位「说明」区里的一堆文字（兵种说明 + 扩展补充行 + 能力名与说明） */
export function unitDescriptionHay(s: GameState, u: Unit): string {
  const def = s.unitTypes[u.type];
  if (!def) return '';
  const parts: string[] = [];
  /* 兵种「说明」：和单位卡上那一块同源（核心说明 + 扩展追加行） */
  try {
    parts.push(...unitPanelNoteLines(s, def, u.owner, u));
  } catch {
    /* 说明生成遇到个别兵种的字段缺失时不该让整个搜索崩掉 */
  }
  /* 能力（单位卡上的词条）：名字 + 说明；规则书还锁着的词条一个字都不露 */
  for (const id of unitAbilityIdsOf(s, u)) {
    const a = abilityById(id);
    if (!a) continue;
    if (manualTermLocked(`ab-${a.id}`, EMPTY_CLEARED)) continue;
    parts.push(a.name ?? '', a.summary ?? '');
  }
  return parts.join(' ');
}

const EMPTY_CLEARED: ReadonlySet<string> = new Set();

/** 地形「说明」：地形名的固定说明 + 地形自带能力（词条）的名字与说明 */
function terrainDescriptionHay(s: GameState, t: string): string {
  const def = (TERRAIN_DEFS as Readonly<Record<string, { hidden?: boolean; name?: string; note?: string; abilities?: readonly string[] }>>)[t];
  if (!def) return '';
  const parts: string[] = [];
  try {
    parts.push(...describeTerrain(t as never, s));
  } catch {
    if (def.note) parts.push(def.note);
  }
  for (const id of def.abilities ?? []) {
    const a = abilityById(id);
    if (!a) continue;
    if (manualTermLocked(`ab-${a.id}`, EMPTY_CLEARED)) continue;
    parts.push(a.name ?? '', a.summary ?? '');
  }
  return parts.join(' ');
}

/**
 * 在**某张图**上搜：兵种名 / 地形名 / 物品名 / 能力 + 说明文字（多合一）。
 *
 * 返回命中格的索引（按这张图的格号）。只算 `viewer` 看得见的：
 *   · **地形**：格子得在你视野里（`tileVisibleTo`）——地形是公开的，但视野外的地你没见过；
 *   · **单位**：格子在视野里 且 它没藏起来（`unitInSightOf`）；自己人永远可见；
 *   · **物品**：持有它的单位或地上的掉落必须可见（同上）；
 *   · **能力 / 说明**：跟着单位走——命中说明文字的单位，所在格同样按「看得见」判。
 *
 * `god` = 上帝模式 / 观战等全图视角：不按视野裁（和 god-search 一致）。
 */
export function searchVisibleTiles(
  s: GameState,
  board: BoardId,
  viewer: PlayerId,
  q: string,
  god = false,
): number[] {
  const ws = words(q);
  if (ws.length === 0) return [];
  const g = boardOf(s, board);
  if (!g) return [];
  const out = new Set<number>();
  const visible = (x: number, y: number): boolean =>
    god || !s.fog || tileVisibleTo(s, viewer, x, y, board);
  const unitVisible = (u: Unit): boolean => god || !s.fog || unitInSightOf(s, viewer, u);

  /* ── ① 单位（按兵种名 / id / 短名） ── */
  for (const u of s.units) {
    if (boardIdOf(u) !== board) continue;
    const def = s.unitTypes[u.type];
    const hay = [def?.name ?? u.type, u.type, def?.short ?? ''].join(' ');
    if (!matchWords(hay, ws)) continue;
    if (!unitVisible(u)) continue;
    addFootprint(s, u, g.w, g.h, out);
  }

  /* ── ② 地形（按地形中文名 / id / 地形说明） ── */
  const terrainHit = new Set<string>();
  for (const [id, def] of Object.entries(TERRAIN_DEFS)) {
    if ((def as { hidden?: boolean }).hidden) continue;
    const hay = [def.name ?? '', id, terrainDescriptionHay(s, id)].join(' ');
    if (matchWords(hay, ws)) terrainHit.add(id);
  }
  if (terrainHit.size > 0) {
    for (let y = 0; y < g.h; y += 1) {
      for (let x = 0; x < g.w; x += 1) {
        const t = g.tiles[y * g.w + x];
        if (!t || !terrainHit.has(t.terrain)) continue;
        if (!visible(x, y)) continue;
        out.add(y * g.w + x);
      }
    }
  }

  /* ── ③ 物品（持有者的格 / 地上掉落的格） ── */
  const hitItem = (id: string): boolean => {
    const def = s.itemTable?.[id];
    const hay = [def?.name ?? id, id, def?.summary ?? ''].join(' ');
    return matchWords(hay, ws);
  };
  for (const u of s.units) {
    if (boardIdOf(u) !== board) continue;
    if (!(u.items ?? []).some((it) => it && hitItem(it.id))) continue;
    if (!unitVisible(u)) continue;
    addFootprint(s, u, g.w, g.h, out);
  }
  for (const d of s.drops ?? []) {
    if ((d.board ?? 'earth') !== board) continue;
    if (!isItemDrop(d.fromType)) continue;
    const id = d.fromType.slice(5);
    if (!hitItem(id)) continue;
    if (!visible(d.x, d.y)) continue;
    out.add(d.y * g.w + d.x);
  }

  /* ── ④ 能力 / 说明文字：跟着单位走（兵种说明、扩展说明行、能力名与说明） ── */
  for (const u of s.units) {
    if (boardIdOf(u) !== board) continue;
    if (!unitVisible(u)) continue;
    if (!matchWords(unitDescriptionHay(s, u), ws)) continue;
    addFootprint(s, u, g.w, g.h, out);
  }

  return [...out].sort((a, b) => a - b);
}
