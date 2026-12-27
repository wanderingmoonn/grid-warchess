/**
 * 巨型海鳗 · 钩子汇总（2026-12-20）。
 *
 *   · onUnitSpawned：首次出场记下觅食计时（`custom['eel:forageLeft']`）。
 *   · onTurnStart（真局，当前行动方 = player）：
 *       1. 超速恢复：自己名下每只海鳗回满血；
 *       2. 重算动态层（全身水/深水 → 水下层；否则普通层；见 stratum.ts）；
 *       3. 清掉上一回合被恐惧光环封住的攻击标记（`eel:fearSealedTurn`）；
 *       4. 两个光环：记忆修改光环 + 恐惧光环（见 auras.ts）；
 *       5. 觅食计时：每 10~20 回合安排一次觅食（AI 读 `eel:forageQuota`）。
 *   · onUnitKilled：超速恢复——死亡**原地满血复活**（保留 custom）。
 *   · canAttackTarget：被恐惧光环封住的单位这回合不能主动攻击（含反击：反击走 canStrike）。
 */
import type { ExpansionHooks } from '../../expansions.ts';
import type { GameState, PlayerId, Unit } from '../../types.ts';
import { boardIdOf, boardOf } from '../../board.ts';
import { nextRandom } from '../../rng.ts';
import { EEL, EEL_AMPHIBIOUS, EEL_FEEDING_KILLS, EEL_FORAGE_MAX, EEL_FORAGE_MIN, EEL_FEAR_SEAL_KEY } from './data.ts';
import { settleEelAuras, pruneMemorySeats } from './auras.ts';
import { refreshEelLayer, refreshDynamicLayers } from './stratum.ts';
import { injectDynamicLayerRefresh } from '../common/stratum-hook.ts';

/**
 * custom 键：下一次觅食的**轮**（`s.round`，走完一圈才 +1）——2026-12-20 作者：
 * 「休息时间应该很长（随机 10~20 回合，这里的回合是 round 不是 turn）」。
 * 存「到期轮」而不是倒计时：轮只在海鳗自己的回合前后才会变，两席位交替时
 * 存到期轮天然按圈算，不会被行动次数（turn）快一倍。
 */
export const EEL_FORAGE_KEY = 'eel:forageRound';
/** custom 键：剩余还要觅食击杀几个（> 0 = 正在觅食，AI 才会主动猎杀） */
export const EEL_FORAGE_LEFT_KEY = 'eel:forageQuota';

/**
 * 最近一次真局（和瘦长鬼影同一套零依赖注入）：AI 拿到的 `c.state` 是雾图投影，
 * 被裁掉了看不见的单位/地形改动——海鳗的 AI 要读真局的地图找水域、找视野内的目标。
 */
let lastEelState: GameState | null = null;
export function rememberEelState(s: GameState): void {
  lastEelState = s;
}
export function lastEelRealState(): GameState | null {
  return lastEelState;
}

/** 海鳗是不是被恐惧光环封着攻击（本回合） */
export function isEelFearSealed(u: Unit): boolean {
  return typeof u.custom?.[EEL_FEAR_SEAL_KEY] === 'number';
}

/** 取一个 [min,max] 的随机整数，种子写回 */
function randomInt(s: GameState, min: number, max: number): number {
  const r = nextRandom(s.seed >>> 0);
  s.seed = r.seed >>> 0;
  return min + Math.floor(r.value * (max - min + 1));
}

/** 在海鳗当前 3×3 位置附近找一格能站下的锚点（原地优先） */
function spotForEel(s: GameState, victim: Unit, canStand: (s: GameState, board: string, x: number, y: number, type: string) => boolean): { x: number; y: number } | null {
  const board = boardIdOf(victim);
  if (canStand(s, board, victim.x, victim.y, EEL)) return { x: victim.x, y: victim.y };
  const grid = boardOf(s, board);
  const maxR = Math.max(grid.w, grid.h);
  for (let r = 1; r <= maxR; r += 1) {
    for (let dy = -r; dy <= r; dy += 1) {
      for (let dx = -r; dx <= r; dx += 1) {
        if (Math.abs(dx) + Math.abs(dy) !== r) continue;
        const x = victim.x + dx;
        const y = victim.y + dy;
        if (canStand(s, board, x, y, EEL)) return { x, y };
      }
    }
  }
  return null;
}

/** 海鳗自己回合初：回满血、重算层、清恐惧封解、光环、觅食计时 */
export function settleEelTurnStart(c: {
  state: GameState;
  player: PlayerId;
  api: Pick<import('../../ability-hooks.ts').AbilityApi, 'convert' | 'addSeat' | 'removeSeat' | 'pushLog'>;
  canStand?: (s: GameState, board: string, x: number, y: number, type: string) => boolean;
}): void {
  const { state, player, api } = c;
  rememberEelState(state);
  const eels = state.units.filter((u) => u.type === EEL && u.hp > 0 && u.owner === player);
  if (eels.length === 0) return;
  for (const u of eels) {
    // 1) 超速恢复：每自己方回合初回满
    const cap = state.unitTypes[u.type]?.maxHp ?? u.hp;
    if (u.hp < cap) u.hp = cap;
    // 2) 动态层
    refreshEelLayer(state, u);
    // 3) 海鳗自己身上的恐惧封解清掉
    if (u.custom?.[EEL_FEAR_SEAL_KEY] !== undefined) {
      const rest = { ...u.custom };
      delete rest[EEL_FEAR_SEAL_KEY];
      u.custom = rest;
    }
    // 5) 觅食计时（**按轮 s.round 算**，不是行动序号 s.turn —— 作者 2026-12-20）
    //    `eel:forageRound` 记「下一次觅食的轮」；到这一轮（round >= 到期轮）就开一次觅食。
    const roundNow = state.round ?? 1;
    const due = u.custom?.[EEL_FORAGE_KEY];
    const quotaLeft = Number(u.custom?.[EEL_FORAGE_LEFT_KEY] ?? 0);
    if (typeof due !== 'number') {
      // 刚出场 / 老存档：排一次未来的觅食（10~20 轮后）
      u.custom = { ...(u.custom ?? {}), [EEL_FORAGE_KEY]: roundNow + randomInt(state, EEL_FORAGE_MIN, EEL_FORAGE_MAX) };
    } else if (roundNow >= due && quotaLeft <= 0) {
      u.custom = {
        ...(u.custom ?? {}),
        [EEL_FORAGE_KEY]: roundNow + randomInt(state, EEL_FORAGE_MIN, EEL_FORAGE_MAX),
        [EEL_FORAGE_LEFT_KEY]: EEL_FEEDING_KILLS,
      };
      api.pushLog(state, player, '巨型海鳗开始觅食。', true);
    }
  }
  // 4) 光环（记忆修改 + 恐惧）
  settleEelAuras({
    state,
    player,
    api: {
      convert: api.convert,
      addSeat: (s, init) => api.addSeat(s, init),
      removeSeat: (s, id) => api.removeSeat(s, id),
      pushLog: api.pushLog,
    },
  });
  // 上一回合被恐惧封住的攻击标记：过了自己这轮的回合开始就解掉（本回合新封的标在 `state.turn`，这里清的是旧的）
  for (const u of state.units) {
    const sealed = u.custom?.[EEL_FEAR_SEAL_KEY];
    if (typeof sealed === 'number' && sealed !== state.turn) {
      const rest = { ...u.custom };
      delete rest[EEL_FEAR_SEAL_KEY];
      u.custom = rest;
    }
    if (typeof sealed === 'number' && sealed === state.turn) {
      // 本回合新被吓到：把攻击余数清零（由海鳗清，不留给引擎的"每回合开始还攻击次数"）
      const rest = { ...u.custom, [EEL_FEAR_SEAL_KEY]: state.turn };
      u.custom = rest;
      u.moved = true;
      u.acted = true;
      if (u.attacksLeft !== undefined) u.attacksLeft = 0;
    }
  }
}

/** 死亡立刻原地满血复活（保留 custom）；返回是否复活成功 */
export function reviveEel(c: {
  state: GameState;
  victim: Unit;
  api: Pick<import('../../ability-hooks.ts').AbilityApi, 'spawn' | 'pushLog' | 'canStandAt'>;
}): boolean {
  const { state, victim, api } = c;
  if (victim.type !== EEL) return false;
  const board = boardIdOf(victim);
  const spot = spotForEel(state, victim, (s, b, x, y, t) => api.canStandAt(s, b, x, y, t));
  if (!spot) return false;
  const before = state.units.length;
  api.spawn(state, victim.owner, EEL, spot.x, spot.y, board);
  if (state.units.length === before) return false;
  const born = state.units[state.units.length - 1]!;
  const keep: Record<string, unknown> = { ...(victim.custom ?? {}) };
  delete keep[EEL_FEAR_SEAL_KEY];
  born.custom = { ...(born.custom ?? {}), ...keep };
  const cap = state.unitTypes[EEL]?.maxHp ?? born.hp;
  born.hp = cap;
  api.pushLog(state, victim.owner, '巨型海鳗的伤口瞬间愈合——原地满血复活了。', true);
  return true;
}

function fearSealReason(unit: Unit): string | null {
  return isEelFearSealed(unit) ? '被恐惧光环吓到，本回合无法攻击' : null;
}

/**
 * 把「移动落定后按 amphibious 重算动态层」登记给规则层（2026-12-20）。
 * 规则层只认「带 amphibious 能力的兵种」：在本局里就是海鳗（EEL_AMPHIBIOUS 能力的 hook 带 amphibious:true）。
 * 用能力 id 判，不 import ability-registry（成环红线）。
 */
injectDynamicLayerRefresh((s) => {
  refreshDynamicLayers(s, (def) => (def.abilities ?? []).includes(EEL_AMPHIBIOUS));
});

export const EEL_HOOKS: ExpansionHooks = {
  onUnitSpawned: (c) => {
    const u = c.unit;
    if (u.type !== EEL) return;
    if (typeof u.custom?.[EEL_FORAGE_KEY] !== 'number') {
      const roundNow = c.state.round ?? 1;
      u.custom = { ...(u.custom ?? {}), [EEL_FORAGE_KEY]: roundNow + randomInt(c.state, EEL_FORAGE_MIN, EEL_FORAGE_MAX) };
    }
    // 出场就按落点切层（上帝模式/关卡摆在水里 → 立刻是水下层，不用等回合开始）
    refreshEelLayer(c.state, u);
  },
  onTurnStart: (c) => {
    settleEelTurnStart({
      state: c.state,
      player: c.player,
      api: c.api,
      canStand: (s, board, x, y, t) => c.api.canStandAt(s, board, x, y, t),
    });
  },
  onUnitKilled: (c) => {
    reviveEel({ state: c.state, victim: c.victim, api: c.api });
    // 2026-12-20 作者：记忆修改光环新建的阵营里单位死光 → 把空阵营清掉
    pruneMemorySeats(c.state, (s, id) => c.api.removeSeat(s, id));
  },
  canCommand: ({ unit }) => fearSealReason(unit),
};
