/**
 * 占据面具 ·「吸引光环」。
 *
 * 恐惧光环的反面：恐惧光环让单位在**自己回合开始时**远离海鳗；吸引光环是
 * **每回合开始**（`CONTAINMENT.hooks.onTurnStart` 显式串）扫一遍 `state.drops` 里的
 * `item:possession-mask`（掉在地上 / 被放下的面具），把**半径 2** 内的单位往面具
 * 所在格拉拢（`forcedWalk` 逐格走，带 `mind: true` 过心灵坚壁），拉到之后**戴上面具**。
 *
 * 口径：
 *   · **戴面具是心智扭曲**：`forcedWalk(..., mind: true)` 先过 `askMindGate`；被挡 →
 *     挪不动（原地被拉扯，下回合光环再试——「被挡路就一直被拉扯无法脱身」）；
 *   · **换阵营也是心智扭曲**：`putOnMask` → `convertUnit(...)`——换阵营本身永远过心灵坚壁，
 *     被挡就不换、没戴上；
 *   · **不防连锁**：戴面具者死了 → 面具掉回地上 → 之后再来人继续被拉；周围单位死完自然停；
 *   · **戴上的当回合立刻结算一次腐烂**（`putOnMask` 里 `playRotImmediate`）。
 *
 * 实现注意：
 *   · 收容包不能 import rules → 走零依赖注入口 `containment/common/forced-walk-hook.ts`
 *     （`forcedWalkDeps()`：`movePath` / `canStand` / `refrLayer` / `api`）和 `askMindGate`；
 *   · 面具所在格可能被别的单位占着——拉拢的落点是「站得下且最靠近面具的一格」；
 *   · 戴上面具时面具从 `state.drops` 里消失（`takeMaskDrop`）。
 */
import type { GameState, PlayerId, Unit } from '../../types.ts';
import { boardIdOf, boardOf } from '../../board.ts';
import { distBetweenUnits } from '../../query.ts';
import { forcedWalk } from '../../forced-move.ts';
import { forcedWalkDeps } from '../common/forced-walk-hook.ts';
import { askMindGate } from '../common/mind-hook.ts';
import { mindPullAllowedFor } from '../common/mind-pull.ts';
import { pullConflictWins } from '../common/info-depth.ts';
import { EEL_AURA_RADIUS, EEL, EEL_FEAR_AURA_DEPTH } from '../eel/data.ts';
import { distBetweenUnits as distU } from '../../query.ts';
import {
  POSSESSION_MASK,
  MASK_AURA_RADIUS,
  MASK_TAKEN_KEY,
  MASK_PULL_ABILITY,
  MASK_PULL_DEPTH,
  MASK_PULLED_KEY,
  MASK_SEAT_KEY,
} from './data.ts';
import { putOnMask, ensureRotForWearers } from './seat.ts';

/** 收容包用得到的 api 子集（由 `CONTAINMENT.hooks.onTurnStart` 的 `c.api` 传进来） */
export interface MaskApi {
  convert: (s: GameState, unit: Unit, owner: PlayerId, logText?: string, mind?: { source?: Unit; sourceAbility?: string }) => void;
  addSeat: (s: GameState, init: import('../../types.ts').SeatInit) => { seat: PlayerId };
  hurt: (s: GameState, u: Unit, amount: number, opts?: { attrition?: boolean; sourceAbility?: string }) => unknown;
  pushLog: (s: GameState, p: PlayerId, text: string, open?: boolean) => void;
}

/** 场上所有掉在地上的占据面具（`state.drops` 里 `fromType === 'item:possession-mask'`） */
export function maskDropsOn(s: GameState): Array<{ x: number; y: number; board?: string }> {
  const out: Array<{ x: number; y: number; board?: string }> = [];
  for (const d of s.drops ?? []) {
    if (d.fromType !== `item:${POSSESSION_MASK}`) continue;
    out.push({ x: d.x, y: d.y, board: d.board });
  }
  return out;
}

/**
 * 面具目标格：能站到面具所在格就用它（已经在那更好）；否则找一圈里离面具最近、站得下的格。
 */
function targetSpotFor(
  s: GameState,
  unit: Unit,
  mask: { x: number; y: number },
  canStand: (s: GameState, u: Unit, x: number, y: number) => boolean,
): { x: number; y: number; onMask: boolean } | null {
  if (canStand(s, unit, mask.x, mask.y)) return { x: mask.x, y: mask.y, onMask: true };
  const board = boardIdOf(unit);
  const grid = boardOf(s, board);
  let best: { x: number; y: number; d: number } | null = null;
  for (const [dx, dy] of [
    [1, 0], [-1, 0], [0, 1], [0, -1],
    [1, 1], [1, -1], [-1, 1], [-1, -1],
  ] as const) {
    const nx = mask.x + dx;
    const ny = mask.y + dy;
    if (nx < 0 || ny < 0 || nx >= grid.w || ny >= grid.h) continue;
    if (!canStand(s, unit, nx, ny)) continue;
    const d = Math.abs(nx - mask.x) + Math.abs(ny - mask.y);
    if (!best || d < best.d) best = { x: nx, y: ny, d };
  }
  return best ? { x: best.x, y: best.y, onMask: false } : null;
}

/** 把地上的面具拿走（从 `state.drops` 删掉那一条） */
export function takeMaskDrop(s: GameState, x: number, y: number, board?: string): boolean {
  const drops = s.drops ?? [];
  const i = drops.findIndex(
    (d) => d.fromType === `item:${POSSESSION_MASK}` && d.x === x && d.y === y && (d.board ?? 'earth') === (board ?? 'earth'),
  );
  if (i < 0) return false;
  s.drops = drops.filter((_, k) => k !== i);
  return true;
}

/** 已经戴上面具的人不再被别的（地上的）面具拉。 */
function alreadyTaken(u: Unit): boolean {
  return u.custom?.[MASK_TAKEN_KEY] !== undefined;
}

/**
 * 「面具吸引」是否被恐惧光环压过（恐惧 45 > 面具吸引 35）。
 *
 * 同一个单位同时被两边拉（在面具吸引半径内 + 在某只海鳗的恐惧光环半径内）时，
 * 只有一股起作用，更深的赢——恐惧 45 赢 → 面具吸引这一回合跳过这个单位。
 * 没有恐惧光环，或在光环外 → 返回 false（面具吸引照常起效）。
 */
export function maskPullBeatenByFear(s: GameState, u: Unit): boolean {
  if (!pullConflictWins(MASK_PULL_DEPTH, EEL_FEAR_AURA_DEPTH)) return false;
  // 恐惧光环 45 > 面具吸引 35 → 有恐惧光环同时作用时，面具吸引跳过
  const eels = s.units.filter((x) => x.type === EEL && x.hp > 0);
  for (const eel of eels) {
    if (eel.owner === u.owner) continue;
    if (eel.id === u.id) continue;
    if (distU(s, eel, u) <= EEL_AURA_RADIUS) return true;
  }
  return false;
}

/** 面具吸引这一拍想抢的单位（供心智竞争裁决用）：当前行动方、距某张地面具 ≤ 半径的单位 */
export function maskAuraTargetsOf(s: GameState, player: PlayerId): Array<{ unitId: string; depth: number }> {
  const out: Array<{ unitId: string; depth: number }> = [];
  const masks = maskDropsOn(s);
  if (masks.length === 0) return out;
  for (const u of s.units) {
    if (u.hp <= 0 || u.owner !== player) continue;
    if (alreadyTaken(u)) continue;
    for (const m of masks) {
      const d = distBetweenUnits(s, u, { size: 1, x: m.x, y: m.y } as unknown as Unit);
      if (d <= MASK_AURA_RADIUS) { out.push({ unitId: u.id, depth: MASK_PULL_DEPTH }); break; }
    }
  }
  return out;
}

/**
 * 每个「地上的面具」结算一次吸引光环（每回合开始对全部面具都调）。
 * 返回这一轮真的戴上面具的单位数。
 */
export function settleMaskAura(s: GameState, api: MaskApi, player?: PlayerId): number {
  const deps = forcedWalkDeps();
  if (!deps) return 0;
  let worn = 0;
  const masks = maskDropsOn(s).slice();
  for (const mask of masks) {
    /* 面具可能已在前面被拿走 */
    if (!maskDropsOn(s).some((m) => m.x === mask.x && m.y === mask.y && (m.board ?? 'earth') === (mask.board ?? 'earth'))) continue;
    const board = mask.board ?? 'earth';
    const inRange = s.units.filter((u) => {
      if (u.hp <= 0) return false;
      /* 心智动作只对「当前行动方自己的单位」（它的阵营回合开始时）——2026-12-23 */
      if (player !== undefined && u.owner !== player) return false;
      if (alreadyTaken(u)) return false;
      if (boardIdOf(u) !== board) return false;
      /* 距离：单位占地外缘到面具格（面具 1×1 占地，用 `size` 占位形状避开 type 查表） */
      return distBetweenUnits(s, u, { size: 1, x: mask.x, y: mask.y } as unknown as Unit) <= MASK_AURA_RADIUS;
    });
    for (const u of inRange) {
      if (u.hp <= 0) continue;
      /* 心智竞争裁决：同一单位被多股心智动作抢时按深度比——
       * 低深度的全部无效（我的 35 输给更深的，如恐惧 45），平手照常。 */
      if (!mindPullAllowedFor(s, player ?? (s.current as PlayerId), u, MASK_PULL_DEPTH)) continue;
      /* 方向冲突裁决：恐惧光环（45）比面具吸引（35）深 → 同时作用时恐惧赢，这一回合不拉 */
      if (maskPullBeatenByFear(s, u)) continue;
      /* 心智扭曲：被心灵坚壁挡下 → 留在原地（下回合光环再试，一直拉扯无法脱身） */
      const mindBlocked = askMindGate({ state: s, target: u, source: undefined, sourceAbility: MASK_PULL_ABILITY }) === true;
      if (mindBlocked) {
        u.custom = { ...(u.custom ?? {}), [MASK_PULLED_KEY]: true };
        continue;
      }
      const spot = targetSpotFor(s, u, mask, deps.canStand);
      if (!spot) continue;
      const atMask = u.x === mask.x && u.y === mask.y;
      if (!atMask) {
        const path = deps.movePath(s, u, spot.x, spot.y);
        if (!path || path.length <= 1) continue; // 走不到（被挡/无路）
        const walked = forcedWalk({
          state: s,
          unit: u,
          path,
          sourceAbility: MASK_PULL_ABILITY,
          mind: true,
          canStand: (x, y) => deps.canStand(s, u, x, y),
          api: deps.api,
          onMoved: () => deps.refrLayer(s),
        });
        if (walked <= 0) {
          /* 一格都没走成 → 标记「被拉扯」（下回合继续试） */
          u.custom = { ...(u.custom ?? {}), [MASK_PULLED_KEY]: true };
          continue;
        }
        /* 被操纵着走了 → 这回合已经移动过（moved 置真）：之后玩家/AI 不能再指挥它移动 */
        u.moved = true;
      }
      const onMaskNow = u.x === mask.x && u.y === mask.y;
      /* 站到了面具格 → 戴上面具；只走到格里（面具格被占）→ 标记「被拉扯」 */
      if (onMaskNow) {
        if (tryWear(s, u, mask, api)) worn += 1;
      } else {
        u.custom = { ...(u.custom ?? {}), [MASK_PULLED_KEY]: true };
      }
    }
  }
  return worn;
}

/** 站到了面具格：戴上面具（心智扭曲换阵营 + 腐烂当回合结算）→ 拿走地上的面具 */
function tryWear(s: GameState, u: Unit, mask: { x: number; y: number; board?: string }, api: MaskApi): boolean {
  const ok = putOnMask(s, u, api);
  if (!ok) return false;
  takeMaskDrop(s, mask.x, mask.y, mask.board);
  api.pushLog(s, u.owner, `占据面具：${s.unitTypes[u.type]?.name ?? u.type} 被面具占据了`, true);
  return true;
}

/**
 * 每回合开始的总入口（`CONTAINMENT.hooks.onTurnStart` 显式串）：
 *   · 面具席自己的回合：先给戴面具者兜底补腐烂（`ensureRotForWearers`）；
 *   · 对所有地上的面具：跑一次吸引光环（`settleMaskAura`）。
 */
export function settleMaskOnTurnStart(s: GameState, player: PlayerId, api: MaskApi): number {
  if (player === MASK_SEAT_KEY) ensureRotForWearers(s, player);
  return settleMaskAura(s, api, player);
}
