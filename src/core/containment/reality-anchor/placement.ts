/**
 * 现实稳定锚「进场归谁」：**离哪个非收容物阵营的单位或城市最近，就归哪个阵营**（2026-12-25 用户定）。
 *
 * 口径（用户原话）：
 *   · 现实稳定锚**不要有自己的阵营**（不写 `seat`、不认领独立席位）；
 *   · 进场时（生成那一刻，`onUnitSpawned`）看**离它最近**的「非收容物阵营的单位或城市」是哪个阵营的 →
 *     它的 owner 就改成那个阵营；**没有**这样的目标（全世界只剩收容物/中立）→ 不改，保持放它的那一方；
 *   · 「非收容物阵营」判据：席位 id 不以 `@` 开头、席位没打 `containment:seat` 标记、不是中立（`owner === ''`）；
 *   · 距离用**占地最近距离**（`distBetweenUnits`，和引擎同一把尺子；同图才算，不同图 ∞）；
 *   · 同分（恰好一样近）→ 取先扫到的那个（单位按 `s.units` 顺序、城市按 `s.cities` 顺序；确定性，不用随机）。
 *
 * 写在 `placement.ts`（不依赖 `rules.ts`，避免成环）：它只读 `GameState` + 几个纯查询函数。
 */
import type { GameState, PlayerId, Unit } from '../../types.ts';
import { boardIdOf } from '../../board.ts';
import { distBetweenUnits } from '../../query.ts';

/** 这个阵营是不是「非收容物阵营」（不是 `@` 开头的收容物席位，也没打 `containment:seat` 标记） */
function isNonContainmentSeat(s: GameState, id: PlayerId | '' | null | undefined): id is PlayerId {
  if (id === undefined || id === null || id === '') return false;
  if (id.startsWith('@')) return false;
  const seat = s.seats?.find((x) => x.id === id);
  return seat?.custom?.['containment:seat'] !== true;
}

/**
 * 离这个锚最近的那个「非收容物阵营」是谁。
 * 找不到（没有这样的单位/城市）→ `null`（调用方保持原 owner 不动）。
 */
export function anchorOwnerNearest(s: GameState, anchor: Unit): PlayerId | null {
  const board = boardIdOf(anchor);
  let best: PlayerId | null = null;
  let bestD = Infinity;

  /* ① 单位：同图、活着、非收容物阵营 */
  for (const u of s.units) {
    if (u.id === anchor.id) continue;
    if (u.hp <= 0) continue;
    if (boardIdOf(u) !== board) continue;
    if (!isNonContainmentSeat(s, u.owner)) continue;
    const d = distBetweenUnits(s, anchor, u);
    if (d < bestD) {
      bestD = d;
      best = u.owner;
    }
  }
  /* ② 城市：同图、非废墟、有主、非收容物阵营（城也按占地矩形算距离） */
  for (const c of s.cities ?? []) {
    if (c.ruined === true) continue;
    if (boardIdOf(c) !== board) continue;
    if (!isNonContainmentSeat(s, c.owner)) continue;
    const d = distBetweenUnits(s, anchor, c);
    if (d < bestD) {
      bestD = d;
      best = c.owner;
    }
  }
  return best;
}

/** 现实稳定锚进场归阵营：离哪个非收容物阵营的单位或城市最近就归哪个；没有可归的 → 不动（返回 null） */
export function settleAnchorOwner(s: GameState, anchor: Unit): PlayerId | null {
  const owner = anchorOwnerNearest(s, anchor);
  if (owner !== null && owner !== anchor.owner) anchor.owner = owner;
  return owner;
}
