/**
 * 烤面包机 · 光环与阵营转变的规则实现。
 *
 * 用户口径：
 *   · **光环**：物品 `toaster` 在地上（`state.drops` 里的 `item:toaster`）**或**在某个单位背包里
 *     （生效中）→ 半径 3 内的单位被影响；信息深度 26。
 *   · **效果**：在「这个单位的回合初」（它所属阵营的回合开始时）给它贴
 *     **2 层负面状态「我是一个烤面包机」**（层数 = 剩余回合数）。
 *   · **层数 > 10** → 触发**阵营转变**：这个单位改属「烤面包机」独立席位 `@toaster`，
 *     并挂上「烤面包机」单兵 AI（随机乱走、不攻击）。
 *
 * 深度 26 的表现：状态施加前走 `diffStatusEffect` 裁决——比 26 深的抗性（如蜡像 200 / 整包 10000）
 * 挡得住；更浅的（卵壳 1、普通无抗性 0）挡不住。光环自身 26 也是「被现实稳定锚 (0,100) 无效化」的
 * 那一条（在 `settleToasterOnTurnStart` 里若光环被无效化就整轮不贴）。
 *
 * 谁会被贴：光环半径内**所有单位**（不看敌我），但已经是「烤面包机」阵营的不再贴；
 * 收容物阵营（其他收容物席）按作者口径「收容物不是免疫」→ 照样贴（2026-12-22 恐惧光环同口径）。
 */
import type { GameState, PlayerId, Unit } from '../../types.ts';
import { boardIdOf } from '../../board.ts';
import { distBetweenUnits } from '../../query.ts';
import { putStatusFromExtension } from '../../statuses.ts';
import {
  TOASTER,
  TOASTER_AURA_ABILITY,
  TOASTER_AURA_DEPTH,
  TOASTER_AURA_RADIUS,
  TOASTER_SEAT_KEY,
  TOASTER_SEAT_NAME,
  TOASTER_SEAT_COLOR,
  TOASTER_STACKS_PER_TURN,
  TOASTER_STATUS,
  TOASTER_AI_PROFILE,
  TOASTER_TAKEN_KEY,
  TOASTER_TURN_LIMIT,
  TOASTER_NAME_TEXT,
} from './data.ts';
import { toasterStacksOf } from './status.ts';

/** 收容包用得到的 api 子集（由 `CONTAINMENT.hooks.onTurnStart` 的 `c.api` 传进来） */
export interface ToasterApi {
  convert: (s: GameState, unit: Unit, owner: PlayerId, logText?: string, mind?: { source?: Unit; sourceAbility?: string }) => void;
  addSeat: (s: GameState, init: import('../../types.ts').SeatInit) => { seat: PlayerId };
  pushLog: (s: GameState, p: PlayerId, text: string, open?: boolean) => void;
}

/** 场上的烤面包机物品在哪（地上的 drop + 拿着它的单位）——返回「光环源」的坐标集合 */
function toasterSourceCells(s: GameState): Array<{ board: string; x: number; y: number; source?: Unit }> {
  const out: Array<{ board: string; x: number; y: number; source?: Unit }> = [];
  for (const d of s.drops ?? []) {
    if (d.fromType !== `item:${TOASTER}`) continue;
    out.push({ board: d.board ?? 'earth', x: d.x, y: d.y });
  }
  for (const u of s.units) {
    if (u.hp <= 0) continue;
    /* 能力挂在物品上（`ItemDef.ability`）：物品生效中 → 这条能力算进单位的能力表。
     * 被动物品进背包就生效（`isItemActive` 对 passive 恒真）。收容包不 import rules，
     * 这里按「背包里有烤面包机」（被动物品 = 生效中）判。 */
    const has = (u.items ?? []).some((it) => it.id === TOASTER);
    if (!has) continue;
    out.push({ board: boardIdOf(u), x: u.x, y: u.y, source: u });
  }
  return out;
}

/**
 * 「名字篡改」的显示名钩子（挂 `CONTAINMENT.hooks.unitDisplayName`；`rules.unitDisplayName` 查它）：
 *   · 已被贴上「我是一个烤面包机」（层数 > 0）→ 显示成「烤面包机」（状态掉光恢复原兵种名）；
 *   · 在烤面包机光环内（地上/背包里，半径 3）→ 显示成「烤面包机」；
 *   · 其它 → undefined（用兵种名；永久名 `custom['toaster:name']` 先于本钩子被 `rules.unitDisplayName` 读）。
 */
export function toasterDisplayName(c: { state: GameState; unit: Unit }): string | undefined {
  const u = c.unit;
  if (u.hp <= 0) return undefined;
  if (toasterStacksOf(u) > 0) return TOASTER_NAME_TEXT;
  if (inToasterAura(c.state, u)) return TOASTER_NAME_TEXT;
  return undefined;
}

/** 这个单位是否已在「烤面包机」阵营 */
export function isToasterFaction(_s: GameState, u: Unit): boolean {
  if (u.custom?.[TOASTER_TAKEN_KEY] !== undefined) return true;
  return u.owner === TOASTER_SEAT_KEY;
}

/** 这个单位此刻是否在烤面包机光环内（任一光环源到它占地外缘距离 ≤ 3） */
export function inToasterAura(s: GameState, u: Unit): boolean {
  if (u.hp <= 0) return false;
  const sources = toasterSourceCells(s);
  if (sources.length === 0) return false;
  for (const src of sources) {
    if (boardIdOf(u) !== src.board) continue;
    /* 光环源可以是地上的格（1×1 占位形体）也可以是拿着它的单位 */
    const d = distBetweenUnits(s, u, (src.source ?? { size: 1, x: src.x, y: src.y }) as unknown as Unit);
    if (d <= TOASTER_AURA_RADIUS) return true;
  }
  return false;
}

/** 拿到（或创建）烤面包机的独立席位（`@toaster`） */
function ensureToasterSeat(s: GameState, api: ToasterApi): PlayerId | null {
  const existing = s.seats?.find((x) => x.id === TOASTER_SEAT_KEY);
  if (existing) return existing.id;
  try {
    const r = api.addSeat(s, {
      id: TOASTER_SEAT_KEY,
      controller: { kind: 'ai' },
      priority: -1,
      team: TOASTER_SEAT_KEY,
      name: TOASTER_SEAT_NAME,
      color: TOASTER_SEAT_COLOR,
      custom: { 'containment:seat': true },
    });
    return r.seat;
  } catch {
    return null;
  }
}

/**
 * 「变成一个烤面包机」：阵营转变（心智扭曲：走 `convert` → `askMindGate` 心灵坚壁裁决）+
 * 挂单兵 AI（随机乱走、不攻击）+ 写标记。
 * 返回是否转变成功（被心灵坚壁挡下 → false）。
 */
export function becomeToaster(s: GameState, target: Unit, api: ToasterApi): boolean {
  if (target.hp <= 0) return false;
  if (isToasterFaction(s, target)) return true;
  const seat = ensureToasterSeat(s, api);
  if (!seat) return false;
  const oldOwner = target.owner;
  if (oldOwner !== seat) {
    api.convert(s, target, seat, `烤面包机：${s.unitTypes[target.type]?.name ?? target.type} 变成了烤面包机`, {
      sourceAbility: TOASTER_AURA_ABILITY,
    });
    /* 被心灵坚壁挡下 → convert 没改 owner → 没转变成功 */
    if (target.owner !== seat) return false;
  }
  target.custom = {
    ...(target.custom ?? {}),
    [TOASTER_TAKEN_KEY]: oldOwner,
    unitAiProfile: TOASTER_AI_PROFILE,
    unitAiAutonomy: 1,
    /* 变成烤面包机阵营 → 名字**永远**改成烤面包机（永久名；`rules.unitDisplayName` 最先读它） */
    'toaster:name': TOASTER_NAME_TEXT,
  };
  api.pushLog(s, seat, `烤面包机：${s.unitTypes[target.type]?.name ?? target.type} 加入了烤面包机阵营`, true);
  return true;
}

/**
 * 每个「单位回合初」（该单位所属阵营的回合开始）给光环内的单位 +2 层状态；
 * 层数 > 10 的单位触发阵营转变。返回本轮转变的个数。
 *
 * 传 `player`：只处理 `owner === player` 的单位（它们自己的回合刚开始）。
 */
export function settleToasterOnTurnStart(s: GameState, player: PlayerId, api: ToasterApi): number {
  if (toasterSourceCells(s).length === 0) return 0;
  let turned = 0;
  for (const u of [...s.units]) {
    if (u.hp <= 0 || u.owner !== player) continue;
    if (isToasterFaction(s, u)) continue;
    if (!inToasterAura(s, u)) continue;
    /* 贴 2 层（走统一入口：过免疫 / `diffStatusEffect` 深度裁决）。
     * 层数语义 = 剩余回合数：现有状态 `putStatusNoState` 取较大值（不累加），
     * 所以要「+2 层」得自己把当前层数 +2 再贴。 */
    const cur = toasterStacksOf(u);
    const next = cur + TOASTER_STACKS_PER_TURN;
    putStatusFromExtension(s, u, TOASTER_STATUS, next, undefined, TOASTER_AURA_ABILITY);
    /* 层数 > 10 → 阵营转变 */
    if (toasterStacksOf(u) > TOASTER_TURN_LIMIT) {
      if (becomeToaster(s, u, api)) turned += 1;
    }
  }
  return turned;
}

/** 给测试/别的模块：读「光环深度」常量（供现实稳定锚比较） */
export const TOASTER_AURA_INFO_DEPTH = TOASTER_AURA_DEPTH;
