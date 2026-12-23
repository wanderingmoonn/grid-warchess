/**
 * 巨型海鳗 · 两个光环的结算（2026-12-20 作者定；恐惧光环 2026-12-22 按 B 方案改）。
 *
 * ── 记忆修改光环 ───────────────────────────────────────────────
 * 在**海鳗自己的回合初**（`onTurnStart`，`player` 是当前行动方）结算：
 * 半径 3（按海鳗 3×3 身体的外缘算距离）内**非收容物**单位（建筑不改）→ 阵营随机改成
 * 「现存其它非收容物阵营」之一、或者新建一个阵营（等概率，可能抽回原本的阵营）；
 * 永久有效；留标记 `custom['eel:originOwner']`（原本来自哪个阵营）。
 *
 * ── 恐惧光环（2026-12-22 用户新口径 + B 方案）────────────────────
 * 不再是「海鳗回合初把别人瞬移走」——改成：**受影响的单位在它自己的回合开始时
 * 自动远离光环持有者**。具体：
 *   · 「受影响」= 它自己回合开始时，位于某只海鳗（光环持有者）的光环范围内
 *     （半径 3、按 3×3 身体外缘算、除海鳗自己席位外、不分敌我）。
 *     **2026-12-22 用户：不再豁免收容物阵营**——收容物（其他收容物席的单位）照样会被驱赶；
 *     只有「记忆修改光环」才豁免收容物阵营（改收容物阵营会出问题）。
 *   · 自动远离 = 用它自己的移动力挑可达格里**离海鳗最远**的那一格，
 *     **沿路逐格走过去**（`forcedWalk`：每格都会触发 `onUnitStep`、每格都过
 *     `askDisplaceGate`；被孽蜥「空间抗性」挡下就原地不动）；
 *   · **不影响攻击和反击**：不再置 `acted`/`moved`/`attacksLeft`，也不再打恐惧封攻标记
 *     （封攻/封反击是老口径的东西，已删）。
 *
 * 随机数：`nextRandom` 从 `s.seed` 派生并写回（回放一致）。
 * 收容物阵营判据：席位自己报的标记 `seat.custom['containment:seat'] === true`
 *（`adoptContainmentSeat` 写的）——不再硬编码名单。
 */
import type { GameState, PlayerId, Unit } from '../../types.ts';
import { boardOf, boardStateOf } from '../../board.ts';
import { reachableTilesOf, distBetweenUnits } from '../../query.ts';
import { seatsOf } from '../../types.ts';
import { nextRandom } from '../../rng.ts';
import { EEL, EEL_AURA_RADIUS, EEL_FEAR_AURA, EEL_FEAR_AURA_DEPTH, EEL_MEMORY_AURA } from './data.ts';
import { isContainmentSeat } from '../../ai-meta.ts';
import { forcedWalk } from '../../forced-move.ts';
import { mindPullAllowedFor } from '../common/mind-pull.ts';
import { forcedWalkDeps } from '../common/forced-walk-hook.ts';

/** custom 键：被改过阵营的单位记下「原本来自哪个阵营」 */
export const EEL_ORIGIN_KEY = 'eel:originOwner';

/**
 * 席位 custom 键（2026-12-20 作者）：记忆修改光环**新建**的阵营打上
 * `seat.custom['eel:newSeat'] = true` —— 这种阵营存在只是为了收容被改记忆的单位，
 * 里面的单位死光后就把这个空阵营从 `s.seats` 里清掉（`pruneMemorySeats`）。
 */
export const EEL_NEW_SEAT_KEY = 'eel:newSeat';

/** 这个席位是不是记忆修改光环新建出来的阵营 */
export function isEelMemorySeat(s: GameState, seat: PlayerId): boolean {
  return s.seats?.find((x) => x.id === seat)?.custom?.[EEL_NEW_SEAT_KEY] === true;
}

/**
 * 清理记忆修改光环新建、但**已无任何存活单位**的空阵营（2026-12-20 作者）。
 * 只清带 `eel:newSeat` 标记的席位；开局的 A/B…、收容物席位、别人中途加的席位都不动。
 * 返回被清掉的席位 id 列表。
 */
export function pruneMemorySeats(s: GameState, removeSeat: (s: GameState, id: PlayerId) => void): PlayerId[] {
  const held = new Set<PlayerId>();
  for (const u of s.units) if (u.hp > 0 && u.owner) held.add(u.owner);
  const dead = (s.seats ?? [])
    .filter((st) => st.custom?.[EEL_NEW_SEAT_KEY] === true && !held.has(st.id))
    .map((st) => st.id);
  for (const id of dead) removeSeat(s, id);
  return dead;
}

/** 从 s.seed 派生一个 [0,1) 随机数，并把新种子写回 s.seed */
function roll(s: GameState): number {
  const r = nextRandom(s.seed >>> 0);
  s.seed = r.seed >>> 0;
  return r.value;
}

/*
 * 这一席是不是收容物席位（席位自己报的标记）——2026-12-22 移到核心 `ai-meta.ts`，
 * 上帝模式判断"要不要拦结束回合"也用同一个函数；这里转出去保持原导出不变。
 */
export { isContainmentSeat } from '../../ai-meta.ts';

/** 光环距离：到海鳗身体（n×n）外缘的曼哈顿距离（和 distToUnit 同口径） */
function auraDist(s: GameState, eel: Unit, u: Unit): number {
  // distBetweenUnits 自己按 boardIdOf 判「不同图无限远」
  return distBetweenUnits(s, eel, u);
}

/** 光环内（半径 3）的所有单位（按身体外缘算距离） */
function inAura(s: GameState, eel: Unit, radius: number): Unit[] {
  return s.units.filter((u) => u.id !== eel.id && u.hp > 0 && auraDist(s, eel, u) <= radius);
}

/** 存活单位及其归属席位（用于「现存阵营」候选集） */
function seatsWithUnits(s: GameState): PlayerId[] {
  const out = new Set<PlayerId>();
  for (const u of s.units) if (u.hp > 0 && u.owner) out.add(u.owner);
  return [...out];
}

/** 新建一个阵营的席位 id：尽量用 A~F 空位，满了就用 `X1`、`X2`…（A~F 被占满不是报错） */
function freshSeatId(s: GameState): string | null {
  const used = new Set(seatsOf(s));
  for (const p of ['A', 'B', 'C', 'D', 'E', 'F'] as const) {
    if (!used.has(p)) return p;
  }
  for (let n = 1; n < 1000; n += 1) {
    const id = `X${n}`;
    if (!used.has(id)) return id;
  }
  return null;
}

/**
 * 记忆修改光环：把 eel 光环内非建筑、非收容物的单位阵营随机改成
 * 「现存其它非收容物阵营之一」或「新建阵营」。
 * 返回被改的单位数。
 */
export function settleMemoryAura(s: GameState, eel: Unit, api: { convert: (s: GameState, u: Unit, owner: PlayerId, text?: string, mind?: { source?: Unit; sourceAbility?: string; mind?: boolean }) => void; addSeat: (s: GameState, init: import('../../types.ts').SeatInit) => { seat: PlayerId } }): number {
  let changed = 0;
  const targets = inAura(s, eel, EEL_AURA_RADIUS).filter((u) => {
    const def = s.unitTypes[u.type];
    if (def?.category === 'building') return false;
    if (isContainmentSeat(s, u.owner)) return false;
    return true;
  });
  for (const u of targets) {
    // 现存其它阵营：场上有单位、不是收容物席位、不是海鳗自己那一席（和要改的单位当前阵营无关）
    const pool = seatsWithUnits(s).filter((p) => !isContainmentSeat(s, p) && p !== eel.owner);
    // 候选 = 现存其它非收容物阵营各 1 份 + 「新建」1 份
    const rollValue = roll(s);
    const pickIndex = Math.floor(rollValue * (pool.length + 1));
    let nextOwner: PlayerId | null = null;
    if (pickIndex >= pool.length) {
      // 新建阵营（抽到「新建」这一份）
      const id = freshSeatId(s);
      if (id) {
        try {
          api.addSeat(s, { id, controller: { kind: 'ai' }, team: id, name: `新阵营${id}`, custom: { [EEL_NEW_SEAT_KEY]: true } });
          nextOwner = id;
        } catch {
          nextOwner = null;
        }
      }
    } else {
      nextOwner = pool[pickIndex] ?? null;
    }
    if (!nextOwner) continue;
    const origin = (u.custom?.[EEL_ORIGIN_KEY] as PlayerId | undefined) ?? u.owner;
    const oldOwner = u.owner;
    if (nextOwner !== oldOwner) {
      // 2026-12-22「心智扭曲」：记忆修改是心智类 → 传源头（海鳗 + 记忆修改光环能力），过「心灵坚壁」裁决
      const before = s.actCtx;
      api.convert(s, u, nextOwner, `记忆修改：${s.unitTypes[u.type]?.name ?? u.type} 原本来自 ${oldOwner}，如今认 ${nextOwner} 为同阵营`, {
        source: eel,
        sourceAbility: EEL_MEMORY_AURA,
      });
      // 被心灵坚壁否决 → convert 没改，且没写 actCtx；changed 也不加
      if (u.owner !== oldOwner) changed += 1;
      else s.actCtx = before;
    }
    // 永久标记：原本来自哪个阵营（第一次被改时记；之后再被改不覆盖）
    u.custom = { ...(u.custom ?? {}), [EEL_ORIGIN_KEY]: origin };
  }
  return changed;
}

/**
 * 恐惧光环（2026-12-22 用户新口径 + B 方案）：**让 `victim` 因恐惧自动远离 `eel`**。
 *
 * 由「victim 自己的回合开始」调（`eel/hooks.ts` 的 `settleEelFearOnTurnStart`，
 * 挂在 `CONTAINMENT.hooks.onTurnStart` 末尾，早于这个单位的 `onTurnStart` 能力钩子）：
 *   · 先判它与海鳗的距离（按海鳗 3×3 身体外缘）：超过半径 3 就不受影响；
 *   · 受影响 → 用它自己的移动力在可达格里挑**离海鳗最远**的那一格（同距离取步耗小的）；
 *   · 沿路**逐格走过去**：`forcedWalk` 每一格都会触发 `onUnitStep`（螺旋路的高度/计数、
 *     收割者走过的地形变献祭池…）、每一格都过 `askDisplaceGate`（孽蜥「空间抗性」挡得住）；
 *   · **不影响攻击和反击**：不置 `acted`/`moved`/`attacksLeft`，也不打恐惧封攻标记。
 *
 * 返回：这一只单位有没有真的走开。
 */
export function settleFearAuraFor(victim: Unit, eel: Unit, s: GameState): boolean {
  if (victim.id === eel.id || victim.hp <= 0) return false;
  if (victim.owner === eel.owner) return false; // 海鳗自己席位不受恐惧光环影响
  /* 心智竞争裁决：同一回合被多股心智动作抢时，深度最大的生效（平手都照常）——
   * 我的深度 45 若不是这一拍该单位被争抢的最大深度之一，就不抢它。 */
  if (!mindPullAllowedFor(s, victim.owner, victim, EEL_FEAR_AURA_DEPTH)) return false;
  // 2026-12-22 用户：恐惧光环不豁免收容物阵营——其他收容物席的单位照样会被驱赶
  // （只有「记忆修改光环」豁免收容物阵营）
  // 距离按海鳗 3×3 身体外缘算（distBetweenUnits），超过半径就不在光环里
  if (distBetweenUnits(s, eel, victim) > EEL_AURA_RADIUS) return false;
  const board = victim.board ?? 'earth';
  const boardState = boardStateOf(s, victim);
  const reach = reachableTilesOf(boardState, victim);
  if (reach.size === 0) return false;
  const w = boardOf(s, board).w;
  // 选可达格里离海鳗最远的一格（同距离取步耗小的）
  let best: { x: number; y: number } | null = null;
  let bestScore = -1;
  let bestCost = Infinity;
  for (const [i, cost] of reach) {
    const x = i % w;
    const y = Math.floor(i / w);
    // 用「落到这一格后」距海鳗身体外缘的曼哈顿距离比（锚点坐标 + 自身占地）
    const probe: Unit = { ...victim, x, y };
    const score = distBetweenUnits(s, eel, probe);
    if (score > bestScore || (score === bestScore && cost < bestCost)) {
      best = { x, y };
      bestScore = score;
      bestCost = cost;
    }
  }
  if (!best || (best.x === victim.x && best.y === victim.y)) return false;
  const deps = forcedWalkDeps();
  if (!deps) {
    // 没注入（纯函数单测直接调）：退回直接改坐标
    victim.x = best.x;
    victim.y = best.y;
    victim.moved = true;
    return true;
  }
  const path = deps.movePath(s, victim, best.x, best.y);
  if (!path || path.length <= 1) return false;
  const walked = forcedWalk({
    state: s,
    unit: victim,
    path,
    sourceAbility: EEL_FEAR_AURA,
    source: eel,
    mind: true,
    canStand: (x, y) => deps.canStand(s, victim, x, y),
    api: deps.api,
    onMoved: () => deps.refrLayer(s),
  });
  /* 被操纵着走了 → 这回合已经移动过（`moved` 置真）：之后玩家/AI 不能再指挥它移动
   * 。不影响攻击（`acted` 不置）。 */
  if (walked > 0) victim.moved = true;
  return walked > 0;
}

/** 老名字保留（有的单测/外部会调）：把 `eel` 光环内、`s` 里当前行动方 `s.current` 的单位都吓一遍。 */
export function settleFearAura(s: GameState, eel: Unit): number {
  let fled = 0;
  for (const u of [...s.units]) {
    if (u.owner !== s.current || u.hp <= 0) continue;
    if (settleFearAuraFor(u, eel, s)) fled += 1;
  }
  return fled;
}

/**
 * 海鳗回合初结算（hooks.onTurnStart 调）：只跑**记忆修改光环**。
 * 恐惧光环已改成「各单位自己回合开始被吓跑」——见 `settleEelFearOnTurnStart`。
 */
export function settleEelAuras(c: {
  state: GameState;
  player: PlayerId;
  api: {
    convert: (s: GameState, u: Unit, owner: PlayerId, text?: string) => void;
    addSeat: (s: GameState, init: import('../../types.ts').SeatInit) => { seat: PlayerId };
    removeSeat: (s: GameState, id: PlayerId) => void;
    pushLog: (s: GameState, p: PlayerId, text: string, open?: boolean) => void;
  };
}): { changed: number } {
  const { state, player, api } = c;
  let changed = 0;
  // 清理上一轮之后空掉的新阵营（记忆修改光环新建的那批）
  pruneMemorySeats(state, (s, id) => api.removeSeat(s, id));
  const eels = state.units.filter((u) => u.type === EEL && u.hp > 0 && u.owner === player);
  for (const eel of eels) {
    changed += settleMemoryAura(state, eel, api);
  }
  return { changed };
}

/**
 * 恐惧光环：**当前行动方（`player`）名下、自己在回合开始被海鳗吓跑的单位**（2026-12-22）。
 *
 * 挂 `CONTAINMENT.hooks.onTurnStart`（在 `for (const u of s.units) runTurnStart(...)` 之后）：
 * 这一刻 `grantTurnTo` 已把这方 `moved/acted/attacksLeft` 重置干净，但还没进它自己的
 * 能力钩子；「自动远离」放在这里不影响攻击和反击。
 *
 * 只处理**当前行动方**的单位：别人的单位等轮到它自己再说（这才叫「自己的回合开始」）。
 * 返回被吓跑的单位数。
 */
/** 恐惧光环这一拍想抢的单位（供心智竞争裁决用）：当前行动方、距某只海鳗 ≤ 半径的单位 */
export function fearAuraTargetsOf(state: GameState, player: PlayerId): Array<{ unitId: string; depth: number }> {
  const eels = state.units.filter((u) => u.type === EEL && u.hp > 0);
  if (eels.length === 0) return [];
  const out: Array<{ unitId: string; depth: number }> = [];
  for (const u of state.units) {
    if (u.owner !== player || u.hp <= 0) continue;
    for (const eel of eels) {
      if (eel.id === u.id || u.owner === eel.owner) continue;
      if (distBetweenUnits(state, eel, u) > EEL_AURA_RADIUS) continue;
      out.push({ unitId: u.id, depth: EEL_FEAR_AURA_DEPTH });
      break;
    }
  }
  return out;
}

export function settleEelFearOnTurnStart(state: GameState, player: PlayerId): number {
  const eels = state.units.filter((u) => u.type === EEL && u.hp > 0);
  if (eels.length === 0) return 0;
  let fled = 0;
  for (const u of [...state.units]) {
    if (u.owner !== player || u.hp <= 0) continue;
    for (const eel of eels) {
      if (settleFearAuraFor(u, eel, state)) {
        fled += 1;
        break; // 一只单位一次只被一只海鳗吓跑
      }
    }
  }
  return fled;
}
