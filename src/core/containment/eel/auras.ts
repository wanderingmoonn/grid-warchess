/**
 * 巨型海鳗 · 两个光环的结算（2026-12-20 作者定）。
 *
 * 都在**海鳗自己的回合初**（`onTurnStart` 真局，`player` 是当前行动方）结算：
 *   1. 记忆修改光环（半径 3，曼哈顿；按海鳗 3×3 身体的外缘算距离）：
 *      光环内**非收容物**单位（建筑不改）→ 阵营随机改成「现存其它非收容物阵营」之一、
 *      或者新建一个阵营（等概率，可能抽回原本的阵营）；永久有效；
 *      留标记 `custom['eel:originOwner']`（原本来自哪个阵营，"原本来自 xx"）。
 *   2. 恐惧光环（半径 3）：
 *      光环内**除海鳗自己席位外**的任何单位（不分敌我）→ 在它的可达格里（用它自己的
 *      移动力 + 引擎寻路）挑**离海鳗最远**的那一格，瞬间挪过去；走完 `moved=true`
 *      且 `acted=true`（本回合不能再移动、也不能攻击——含反击）。
 *
 * 随机数：`nextRandom` 从 `s.seed` 派生并写回（回放一致）。
 * 收容物阵营判据：席位自己报的标记 `seat.custom['containment:seat'] === true`
 *（`adoptContainmentSeat` 写的）——不再硬编码名单。
 */
import type { GameState, PlayerId, Unit } from '../../types.ts';
import { boardOf } from '../../board.ts';
import { reachableTilesOf, distBetweenUnits } from '../../query.ts';
import { seatsOf } from '../../types.ts';
import { nextRandom } from '../../rng.ts';
import { EEL, EEL_AURA_RADIUS, EEL_FEAR_SEAL_KEY } from './data.ts';
import { isContainmentSeat } from '../../ai-meta.ts';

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
export function settleMemoryAura(s: GameState, eel: Unit, api: { convert: (s: GameState, u: Unit, owner: PlayerId, text?: string) => void; addSeat: (s: GameState, init: import('../../types.ts').SeatInit) => { seat: PlayerId } }): number {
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
      api.convert(s, u, nextOwner, `记忆修改：${s.unitTypes[u.type]?.name ?? u.type} 原本来自 ${oldOwner}，如今认 ${nextOwner} 为同阵营`);
      changed += 1;
    }
    // 永久标记：原本来自哪个阵营（第一次被改时记；之后再被改不覆盖）
    u.custom = { ...(u.custom ?? {}), [EEL_ORIGIN_KEY]: origin };
  }
  return changed;
}

/**
 * 恐惧光环：把 eel 光环内「除自己席位外」的所有单位赶到可达格里离海鳗最远的那一格。
 * 走完 `moved = true` 且 `acted = true`。返回被赶走的单位数。
 */
export function settleFearAura(s: GameState, eel: Unit): number {
  let fled = 0;
  // 除海鳗自己席位外所有单位（不分敌我；同盟席位也算——"所有非自己的单位"）
  const others = inAura(s, eel, EEL_AURA_RADIUS).filter((u) => u.owner !== eel.owner);
  for (const u of others) {
    if (u.moved && u.acted) continue; // 已经动过也没法打了：不折腾
    const board = u.board ?? 'earth';
    const boardState = board === 'earth' ? s : { ...s, ...boardOf(s, board) };
    const reach = reachableTilesOf(boardState, u);
    let best: { x: number; y: number } | null = null;
    let bestScore = -1;
    let bestCost = Infinity;
    const w = boardOf(s, board).w;
    for (const [i, cost] of reach) {
      const x = i % w;
      const y = Math.floor(i / w);
      // 用「落到这一格后」距海鳗身体外缘的曼哈顿距离比（锚点坐标 + 自身占地）
      const probe: Unit = { ...u, x, y };
      const score = distBetweenUnits(s, eel, probe);
      if (score > bestScore || (score === bestScore && cost < bestCost)) {
        best = { x, y };
        bestScore = score;
        bestCost = cost;
      }
    }
    if (best && (best.x !== u.x || best.y !== u.y)) {
      u.x = best.x;
      u.y = best.y;
    }
    u.moved = true;
    u.acted = true;
    // 不能攻击（含反击）：两个条件一起置。`attacksLeft` 由引擎在「这回合已攻击」时判；
    // 反击不走 acted 那条闸（它只看 countersLeft/canStrike），所以另记「恐惧封解」。
    if (u.attacksLeft !== undefined) u.attacksLeft = 0;
    u.custom = { ...(u.custom ?? {}), [EEL_FEAR_SEAL_KEY]: s.turn };
    fled += 1;
  }
  return fled;
}

/**
 * 海鳗回合初结算（hooks.onTurnStart 调）：对当前行动方名下每只海鳗跑两个光环。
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
}): { changed: number; fled: number } {
  const { state, player, api } = c;
  let changed = 0;
  let fled = 0;
  // 清理上一轮之后空掉的新阵营（记忆修改光环新建的那批）
  pruneMemorySeats(state, (s, id) => api.removeSeat(s, id));
  const eels = state.units.filter((u) => u.type === EEL && u.hp > 0 && u.owner === player);
  for (const eel of eels) {
    changed += settleMemoryAura(state, eel, api);
    const f = settleFearAura(state, eel);
    if (f > 0) {
      fled += f;
      api.pushLog(state, player, `恐惧光环：${f} 个单位被巨型海鳗吓跑了。`, true);
    }
  }
  return { changed, fled };
}
