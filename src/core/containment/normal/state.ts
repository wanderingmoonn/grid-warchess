/**
 * 常态 · 状态的读写（计时 / 历史最高种类数 / 持续态标记）。
 *
 * 全放在 `state.custom['normal:state']` 命名空间里（见 data.ts）——不动 `GameState` 的具名字段、
 * 不改存档版本号、不加迁移：老存档读成 `undefined` 就按全 0 处理。
 */
import type { GameState, PlayerId } from '../../types.ts';
import { isContainmentSeat } from '../../ai-meta.ts';
import { NORMAL_CUSTOM_KEY, freshNormalState, type NormalState } from './data.ts';

/** 读常态状态（没有就返回一份全 0 的新状态——**不写回**；要改请用 `normalStateFor`） */
export function normalStateOf(s: GameState): NormalState {
  const v = (s.custom ?? {})[NORMAL_CUSTOM_KEY];
  if (v && typeof v === 'object') {
    const st = v as Partial<NormalState>;
    return {
      quiet: typeof st.quiet === 'number' && Number.isFinite(st.quiet) ? st.quiet : 0,
      active: st.active === true,
      best: st.best && typeof st.best === 'object' ? { ...(st.best as Record<string, number>) } : {},
      sawEvent: st.sawEvent === true,
    };
  }
  return freshNormalState();
}

/** 拿到可写的常态状态并写回 `state.custom`（返回同一份对象） */
export function normalStateFor(s: GameState): NormalState {
  const st = normalStateOf(s);
  s.custom = { ...(s.custom ?? {}), [NORMAL_CUSTOM_KEY]: st };
  return st;
}

/**
 * 某个阵营此刻的「单位种类数」：在场的、还活着的单位里，**种类**有几种。
 *
 * 作者 2026-12-24 晚口径：「兵种数量创造新纪录」= **单位的种类数数量**（不是某种兵的数量）；
 * **建筑也算、物品也算**。
 *   · 单位按 `u.type` 去重（同一种兵 10 只算 1 种；建筑 `category === 'building'` 也算 1 种）；
 *   · 物品：这一方**背包里带着的**物品按物品 id 去重各算 1 种（同一种物品带 10 件算 1 种）；
 *     "物品也算"指家当里的物品——不把地上无主的掉落算进来（不然谁捡到就算谁见过，太容易刷）；
 *   · 只数这一方自己的（`u.owner === player`）；只看 `hp > 0` 的（废墟 `hp = 0` 不算）。
 */
export function unitKindsOf(s: GameState, player: PlayerId): number {
  const kinds = new Set<string>();
  for (const u of s.units) {
    if (u.owner !== player) continue;
    if (u.hp <= 0) continue;
    /* 收容物兵种（凝胶团块、雕像等）不算玩家阵营的「新兵种」 */
    if (isContainmentUnitType(s, u.type)) continue;
    kinds.add(u.type);
    for (const it of u.items ?? []) if (it?.id) kinds.add(`item:${it.id}`);
  }
  return kinds.size;
}

/**
 * 这个席位算不算「收容物阵营」：席位自己报的 `containment:seat`（`adoptContainmentSeat` 打上的）、
 * 以 `@` 开头的收容物系席位（如 `@dawn-time` / `@statue`），或单位上带 `containment:anomaly` 的。
 *
 * 2026-12-24 晚作者（「新兵种种类数纪录只统计非收容物阵营」）：
 *   · 收容物自己的席位不算——它们不是玩家阵营，不该给常态计时「续命」或触发解除；
 *   · 收容物单位（`traits['containment:anomaly']`）出的兵也不算纪录（就算挂在玩家名下，
 *     比如被转化/召唤来的收容物形态），它进的是收容物的账，不是玩家阵营的「新兵种」。
 */
export function isNonContainmentSeatForKinds(s: GameState, seat: PlayerId): boolean {
  if (seat.startsWith('@')) return false;
  if (isContainmentSeat(s, seat)) return false;
  return true;
}

/** 是不是「收容物」兵种（`traits['containment:anomaly']` 归属某只收容物的形态） */
function isContainmentUnitType(s: GameState, type: string): boolean {
  const t = s.unitTypes[type]?.traits?.['containment:anomaly'];
  return typeof t === 'string' && t.length > 0;
}

/** 全部阵营此刻各自的种类数（**只统计非收容物阵营**；给初始化历史最高 / 新纪录检查用） */
export function unitKindsBySeat(s: GameState): Record<string, number> {
  const out: Record<string, number> = {};
  for (const seat of s.seats ?? []) {
    if (!isNonContainmentSeatForKinds(s, seat.id)) continue;
    out[seat.id] = 0;
  }
  for (const u of s.units) {
    if (!isNonContainmentSeatForKinds(s, u.owner)) continue;
    if (isContainmentUnitType(s, u.type)) continue;
    if (!(u.owner in out)) out[u.owner] = 0;
  }
  for (const id of Object.keys(out)) out[id] = unitKindsOf(s, id);
  return out;
}

/**
 * 把每方「当前种类数」记进历史最高（只在比原来高时更新）。
 * 返回有没有任何一方的最高被抬高。
 */
export function recordKinds(s: GameState): boolean {
  const st = normalStateFor(s);
  let grew = false;
  for (const [seat, n] of Object.entries(unitKindsBySeat(s))) {
    const prev = st.best[seat] ?? 0;
    if (n > prev) {
      st.best[seat] = n;
      grew = true;
    }
  }
  return grew;
}

/**
 * 检查一次「单位种类数刷新纪录」：某一方的当前种类数 > 该方历史最高 → 记为事件。
 * 返回有没有发生新纪录（发生就把 `best` 抬到新值）。
 */
export function checkKindsRecord(s: GameState): boolean {
  const st = normalStateFor(s);
  let hit = false;
  for (const [seat, n] of Object.entries(unitKindsBySeat(s))) {
    const prev = st.best[seat] ?? 0;
    if (n > prev) {
      st.best[seat] = n;
      hit = true;
    }
  }
  if (hit) st.sawEvent = true;
  return hit;
}

/** 记一次事件（时代升级 / 种类数新高）：本圈发生过 → 圈结束时静默清零 */
export function markNormalEvent(s: GameState): void {
  const st = normalStateFor(s);
  st.sawEvent = true;
}

/**
 * 规则刚生效（开局 / 中途打开）：把每方当前种类数记成初始最高，并清掉旧的圈内事件标记。
 * （否则开局的兵在第一圈就会被算成「刷新纪录」。）
 */
export function initNormalState(s: GameState): void {
  const st = normalStateFor(s);
  st.best = {};
  st.sawEvent = false;
  recordKinds(s);
}
