/**
 * 占据面具 · 独立席位 + 「戴上面具」（2026-12-23，R4 / C 步 E）。
 *
 * 口径（用户 2026-12-23 定）：
 *   · **独立收容物席位**（和雕像 `@statue` 同一类：`seat.custom['containment:seat']=true`、
 *     `controller: { kind: 'ai' }`、不设城不设兵）；戴面具的单位 `owner` 改成这个席位；
 *   · 戴上面具 = **心智扭曲**：换阵营走 `convertUnit(..., { mind: true, sourceAbility })`
 *     （过 `askMindGate` 心灵坚壁）；被挡 → 不换、留在原阵营（「被挡路就一直被拉扯」的语义在 aura.ts）；
 *   · 戴上面具时**当回合立刻结算一次腐烂**（贴 1 层 + 掉一次血，用户 2026-12-23 定）。
 */
import type { GameState, PlayerId, Unit } from '../../types.ts';
import { MASK_SEAT_KEY, MASK_SEAT_NAME, MASK_TAKEN_KEY, MASK_CONVERT_ABILITY, MASK_AI_PROFILE } from './data.ts';
import { playRotImmediate, hasRot, applyRot } from './rot.ts';

/**
 * 拿到（或创建）面具的独立席位。返回席位 id，失败（没有空座位了）返回 null。
 * 和 `adoptContainmentSeat` 同一个形状，只是面具没有兵种——按 `seatKey` 直接开席。
 */
export function ensureMaskSeat(
  s: GameState,
  api: { addSeat: (s: GameState, init: import('../../types.ts').SeatInit) => { seat: PlayerId } },
): PlayerId | null {
  const existing = s.seats?.find((x) => x.id === MASK_SEAT_KEY);
  if (existing) return existing.id;
  try {
    const r = api.addSeat(s, {
      id: MASK_SEAT_KEY,
      controller: { kind: 'ai' },
      priority: -1,
      team: MASK_SEAT_KEY,
      name: MASK_SEAT_NAME,
      custom: { 'containment:seat': true },
    });
    return r.seat;
  } catch {
    return null;
  }
}

/** 这个席位是不是面具的席位 */
export function isMaskSeat(s: GameState, p: PlayerId): boolean {
  return p === MASK_SEAT_KEY && (s.seats ?? []).some((x) => x.id === MASK_SEAT_KEY);
}

/**
 * 「戴上面具」的完整流程（单位身上还没有面具时用）：
 *   1. 确保面具席位存在；
 *   2. 换阵营（心智扭曲 → `convertUnit` 过心灵坚壁）；被挡返回 false；
 *   3. 写标记 `custom['possession-mask:taken'] = 原 owner`；
 *   4. 设单兵 AI（`custom.unitAiProfile` + `custom.unitAiAutonomy = 1`）；
 *   5. 贴「腐烂」并**当回合立刻结算一次**（`playRotImmediate`）。
 *
 * 返回是否戴上了（被心智检测挡下 → false）。
 */
export function putOnMask(
  s: GameState,
  target: Unit,
  api: {
    convert: (s: GameState, unit: Unit, owner: PlayerId, logText?: string, mind?: { source?: Unit; sourceAbility?: string; mind?: boolean }) => void;
    addSeat: (s: GameState, init: import('../../types.ts').SeatInit) => { seat: PlayerId };
    hurt: (s: GameState, u: Unit, amount: number, opts?: { attrition?: boolean; sourceAbility?: string }) => unknown;
    pushLog: (s: GameState, p: PlayerId, text: string, open?: boolean) => void;
  },
): boolean {
  if (target.hp <= 0) return false;
  /* 已经戴着了：不重复换阵营/贴状态（重复调用安全） */
  if (s.units.includes(target) && target.custom?.[MASK_TAKEN_KEY] !== undefined && hasRot(target)) return true;
  const seat = ensureMaskSeat(s, api);
  if (!seat) return false;
  const oldOwner = target.owner;
  if (oldOwner !== seat) {
    api.convert(s, target, seat, `占据面具：${s.unitTypes[target.type]?.name ?? target.type} 戴上了面具`, {
      sourceAbility: MASK_CONVERT_ABILITY,
      mind: true,
    });
    /* 被心灵坚壁挡下 → convertUnit 没改 owner → 没戴上（留在原阵营，下一回合继续被拉扯） */
    if (target.owner !== seat) return false;
  }
  target.custom = {
    ...(target.custom ?? {}),
    [MASK_TAKEN_KEY]: oldOwner,
    unitAiProfile: MASK_AI_PROFILE,
    unitAiAutonomy: 1,
  };
  /* 腐烂：贴 1 层 + 当回合立刻结算一次（贴不上，比如被状态免疫/裁决挡 → 之后回合开始由
   * hooks 的 onTurnStart 兜底补一次 applyRot）。 */
  playRotImmediate(s, target, api);
  return true;
}

/**
 * 每个回合开始（面具席自己的回合开始时）对戴面具者兜底：有标记但没有腐烂 → 补贴 1 层。
 * （`playRotImmediate` 被挡时留下的口子；正常路径在 `putOnMask` 就贴好了。）
 */
export function ensureRotForWearers(s: GameState, player: PlayerId): void {
  for (const u of s.units) {
    if (u.owner !== player || u.hp <= 0) continue;
    if (u.custom?.[MASK_TAKEN_KEY] === undefined) continue;
    if (!hasRot(u)) applyRot(s, u, undefined);
  }
}
