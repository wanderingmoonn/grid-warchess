/**
 * 弹力球 · 运动、撞击、反射、拾取 的核心实现。
 *
 * 口径（用户定的）：
 *   · 球每回合朝一个方向**直线运动**，**「速度」就是它的移动力**：基础速度 2 格，撞一次速度 ×2
 *     （越跑越快，下一回合就能多走几格）；直角每步消耗 1、**斜向一步消耗 2**（与引擎斜向 2 格一致）；
 *   · 方向是 **8 向**（直角 4 向 + 斜向 4 向），斜向走对角线；
 *   · 每走一格看下一格：**高山 / 台地 / 单位 / 城市（非废墟）** → 撞上：
 *       - 撞单位或城市：造成 **速度²** 的伤害（单位 `hurtPhysical` 且忽略护甲，直接扣血；城市 `hurtCity`）；
 *         （速度 = 移动力，所以越跑越快、撞得也越来越疼）
 *       - **真镜面反射**（斜撞斜弹、正撞正回）+ 一点点随机扰动；
 *       - 速度翻倍（每回合最多 3 次）；然后**沿新方向接着走剩下的移动力**；
 *   · 其它地形（森林、丘陵、水、沼泽…）照走不挡；
 *   · 相邻的**任何阵营**单位都可以「拾取」把它收进背包（`unitActions` 按钮 / `pickPickUp`）。
 *
 * 单位属性（**存在扩展沙盒** `unit.custom['bouncy-ball']` 里，不污染核心 Unit 定义）：
 *   `{ dir: [dx, dy], speed, doubled }` —— 方向（8 向之一）/ 速度（= 移动力；永久，每撞一次 ×2）/
 *   本回合已翻倍次数（回合开始清零）。同一阵营多颗球各存各的，互不覆盖。
 *   速度通过「神速」能力的 `modifyMove` 钩子变成这颗球的移动力（`movePower` 会读它）。
 *
 * ⚠️ 运动不走 `applyAction(MOVE)`：`doMove` 要求目标格「能站」、`searchMovement` 会过滤掉
 *   单位占着的格 / 不可通行地形（球撞上去会被判 `目标格不可达`），所以球自己逐格走：
 *   每一步 1 点 `moveSpent`，撞上就停在前一格、结算、反射，再沿新方向走剩下的移动力。
 */
import type { GameState, PlayerId, Unit } from '../../types.ts';
import { boardIdOf, boardOf } from '../../board.ts';
import { distBetweenUnits, coversTile, tileAtOn } from '../../query.ts';
import {
  BOUNCY_BALL,
  BOUNCY_BALL_UNIT,
  BOUNCY_BALL_BASE_SPEED,
  BOUNCY_BALL_MAX_BOUNCE_DOUBLE,
  BOUNCY_STATE_KEY,
  BOUNCY_IMPACT_ABILITY,
} from './data.ts';
import { isBouncyBallUnit } from './abilities.ts';

/** 收容包用得到的 api 子集（`onTurnStart` 的 `c.api` 传进来） */
export interface BouncyApi {
  hurtPhysical: (s: GameState, target: Unit, amount: number, opts?: { source?: Unit; logText?: string; ignoreArmor?: boolean; sourceAbility?: string }) => number;
  hurtCity?: (s: GameState, city: import('../../types.ts').City, amount: number, source: Unit, kind?: string) => number;
  pushLog: (s: GameState, p: PlayerId, text: string, open?: boolean) => void;
  hashPick: (s: GameState, salt: number, n: number) => number;
  killUnit?: (s: GameState, victim: Unit, killer?: Unit, logText?: string) => void;
  occupiedByOther?: (s: GameState, u: Unit, x: number, y: number) => boolean;
  movePower?: (s: GameState, u: Unit) => number;
  spawn?: (s: GameState, owner: PlayerId, type: string, x: number, y: number, board?: never, source?: 'internal' | 'external') => void;
}

/** 斜向一步的移动力消耗（与引擎「斜向 2 格」口径一致） */
const DIAGONAL_STEP_COST = 2;

/** 8 向：直角 4 向 + 斜向 4 向 */
const DIRECTIONS_8: ReadonlyArray<readonly [number, number]> = [
  [1, 0], [-1, 0], [0, 1], [0, -1],
  [1, 1], [1, -1], [-1, 1], [-1, -1],
];

/** 8 向单位向量（斜向已归一化，用于镜面反射算术） */
function unitVec(d: readonly [number, number]): [number, number] {
  const m = Math.hypot(d[0], d[1]) || 1;
  return [d[0] / m, d[1] / m];
}

/** 把任意实数向量吸附到最近的 8 向（非法/零向量返回 null） */
function snapDir8(x: number, y: number): [number, number] | null {
  if (!Number.isFinite(x) || !Number.isFinite(y) || (x === 0 && y === 0)) return null;
  let best: [number, number] | null = null;
  let bestDot = -Infinity;
  const m = Math.hypot(x, y) || 1;
  for (const [dx, dy] of DIRECTIONS_8) {
    const [ux, uy] = unitVec([dx, dy]);
    const dot = (x / m) * ux + (y / m) * uy;
    if (dot > bestDot) {
      bestDot = dot;
      best = [dx, dy];
    }
  }
  return best;
}

/** 这个单位是不是弹力球（兵种 id） */
export function isBouncyBall(u: { type?: string } | undefined): boolean {
  return isBouncyBallUnit(u);
}

/** 弹力球的单位（活着、兵种 = bouncy-ball） */
export function bouncyUnitsOf(s: GameState): Unit[] {
  return s.units.filter((u) => u.hp > 0 && isBouncyBall(u));
}

/* ── 沙盒读写：`unit.custom['bouncy-ball']` 一个对象存三样 ── */
interface BallState {
  dir?: [number, number];
  speed?: number;
  doubled?: number;
}

function rawBallState(u: Unit): BallState | undefined {
  const raw = u.custom?.[BOUNCY_STATE_KEY];
  return raw && typeof raw === 'object' ? (raw as BallState) : undefined;
}

function writeBallState(u: Unit, patch: Partial<BallState>): void {
  const prev = rawBallState(u) ?? {};
  u.custom = { ...(u.custom ?? {}), [BOUNCY_STATE_KEY]: { ...prev, ...patch } };
}

/** 读速度（没有就初始化为基础速度） */
export function ballSpeedOf(u: Unit): number {
  const v = rawBallState(u)?.speed;
  return typeof v === 'number' && v > 0 ? v : BOUNCY_BALL_BASE_SPEED;
}

/** 读方向（[dx,dy] 8 向之一；没有就 0,0） */
export function ballDirOf(u: Unit): readonly [number, number] {
  const d = rawBallState(u)?.dir;
  if (Array.isArray(d) && d.length === 2 && typeof d[0] === 'number' && typeof d[1] === 'number') {
    return [d[0], d[1]] as const;
  }
  return [0, 0] as const;
}

/** 读本回合已翻倍次数（没有就 0） */
export function ballDoubledOf(u: Unit): number {
  const v = rawBallState(u)?.doubled;
  return typeof v === 'number' && v > 0 ? v : 0;
}

/** 把球的基础状态初始化（扔出去 / 掉地上生成时用） */
export function initBall(_s: GameState, u: Unit, dir: readonly [number, number]): void {
  writeBallState(u, {
    dir: [dir[0], dir[1]],
    speed: BOUNCY_BALL_BASE_SPEED,
    doubled: 0,
  });
}

/** 改球的方向（保留速度 / 翻倍计数） */
export function setBallDir(u: Unit, dir: readonly [number, number]): void {
  writeBallState(u, { dir: [dir[0], dir[1]] });
}

/** 改速度 / 翻倍计数（保留方向） */
function setBallSpeed(u: Unit, speed: number, doubled: number): void {
  writeBallState(u, { speed, doubled });
}

/** 下一点（8 向每步 1 格，斜向走对角线） */
function nextCell(ball: { x: number; y: number }, d: readonly [number, number]): { x: number; y: number } {
  return { x: ball.x + d[0], y: ball.y + d[1] };
}

/**
 * 这一格对球来说是不是「挡路的东西」：
 *   · 有别的单位（任意阵营）
 *   · 城市格（`tile.cityId` 有值；**非废墟**才挡，城市废墟照走）
 *   · 地形：高山（mountain）/ 台地（plateau / highland）——其它地形一律照走
 * 返回撞到的东西：`{ kind: 'terrain'|'unit'|'city', unit?, city?, x, y }` 或 null。
 */
export function blockerAt(
  s: GameState,
  ball: Unit,
  x: number,
  y: number,
): { kind: 'terrain' | 'unit' | 'city'; unit?: Unit; city?: import('../../types.ts').City; x: number; y: number } | null {
  const board = boardIdOf(ball);
  /* 有别的单位（任意阵营；含球以外的一切单位） */
  for (const u of s.units) {
    if (u.id === ball.id || u.hp <= 0) continue;
    if (boardIdOf(u) !== board) continue;
    if (!coversTile(s, u, x, y)) continue;
    return { kind: 'unit', unit: u, x, y };
  }
  /* 城市格（`tile.cityId` 有值 = 城格；**废墟**不挡：城市废墟照走） */
  const t = tileAtOn(s, board, x, y);
  if (t && t.terrain === 'city') {
    const city = t.cityId ? s.cities.find((c) => c.id === t.cityId) : undefined;
    if (!city || city.ruined !== true) return { kind: 'city', city, x, y };
  }
  /* 地形：只把高山 / 台地当撞（其它地形一律照走，每格 1 消耗） */
  const terr = t?.terrain;
  if (terr === 'mountain' || terr === 'plateau' || terr === 'highland') return { kind: 'terrain', x, y };
  return null;
}

/**
 * 真镜面反射（8 向）：把方向 d 沿「撞击面法线」镜像 → d' = d - 2(d·n)n。
 *
 * 撞击面怎么取（二维网格里的常识口径）：
 *   · 球从**水平方向**撞到障碍（d 有 x 分量）→ 撞的是竖直面，法线取 (±1, 0)：
 *       正撞（(1,0) 撞正西面）→ 原路返回 (-1,0)；
 *       斜撞（(1,1) / (1,-1) 撞正西面）→ 折成另一条斜向 ((-1,1) / (-1,-1))；
 *   · 球从**竖直方向**撞到障碍（d 只有 y 分量）→ 撞的是水平面，法线取 (0, ±1)：
 *       正撞 → 原路返回；斜撞的 y 分量同理折成另一条斜向。
 * 法线的符号取「球相对障碍的那一侧」（球是从哪边撞过去的）。
 * 所以正撞永远原路返回、斜撞永远折成另一条斜向——像光打平面镜。
 */
export function reflectDir(
  d: readonly [number, number],
  blocker: { kind: string; x: number; y: number },
  ballX: number,
  ballY: number,
): [number, number] {
  const dv = unitVec(d);
  const nx = ballX - blocker.x;
  const ny = ballY - blocker.y;
  if (nx === 0 && ny === 0) return [-d[0], -d[1]] as [number, number];
  /* 法线轴：撞的方向有 x 分量就撞竖直面（法线水平），否则撞水平面（法线竖直） */
  const normal: [number, number] =
    d[0] !== 0 ? [Math.sign(nx) || -Math.sign(d[0]), 0] : [0, Math.sign(ny) || -Math.sign(d[1])];
  const dot = dv[0] * normal[0] + dv[1] * normal[1];
  if (dot === 0) return [-d[0], -d[1]] as [number, number];
  const rx = dv[0] - 2 * dot * normal[0];
  const ry = dv[1] - 2 * dot * normal[1];
  const snapped = snapDir8(rx, ry);
  return snapped ?? ([-d[0], -d[1]] as [number, number]);
}

/**
 * 反射 + 一点点随机扰动：
 *   · 大多时候沿镜面反射方向；
 *   · 约 1/4 概率偏到与反射方向成 45° 的相邻斜向（左右各一个里随机挑一个）；
 * 结果**一定不是反射方向的反向**（不会原地来回弹同一堵墙）。
 */
function perturbDir(reflect: readonly [number, number], seed: number, api: BouncyApi, s: GameState): [number, number] {
  const r = Math.abs(api.hashPick(s, seed, 1000));
  if (r % 4 === 0) {
    const [rx, ry] = unitVec([reflect[0], reflect[1]]);
    const adj: Array<readonly [number, number]> = DIRECTIONS_8.filter(([dx, dy]) => {
      const [ux, uy] = unitVec([dx, dy]);
      const ang = Math.acos(Math.max(-1, Math.min(1, ux * rx + uy * ry)));
      return Math.abs(ang - Math.PI / 4) < 1e-6;
    });
    if (adj.length > 0) {
      const pick = adj[r % adj.length]!;
      return [pick[0], pick[1]] as [number, number];
    }
  }
  return [reflect[0] as number, reflect[1] as number];
}

/** 球每回合开始：本回合翻倍次数清零（速度保留） */
export function settleBouncyBallOnTurnStart(s: GameState, player: PlayerId): void {
  for (const u of bouncyUnitsOf(s)) {
    if (u.owner !== player) continue;
    if (ballDoubledOf(u) !== 0) setBallSpeed(u, ballSpeedOf(u), 0);
  }
}

/** 撞击结算：球停在原处（前一格）、造成伤害、速度翻倍、反射 */
function resolveBounce(
  s: GameState,
  ball: Unit,
  br: NonNullable<ReturnType<typeof blockerAt>>,
  api: BouncyApi,
): void {
  const speedBefore = ballSpeedOf(ball);
  /* 撞击伤害 = 速度²：撞单位 → 直接扣血（`hurtPhysical` 忽略护甲）；撞城市 → 打城墙（`hurtCity`） */
  if (br.kind === 'unit' && br.unit) {
    api.hurtPhysical(s, br.unit, speedBefore * speedBefore, {
      source: ball,
      ignoreArmor: true,
      /* 撞击伤害的能力（深度 0）：撞击本身不是异常，异常只来自反常加速（异常弹性 99） */
      sourceAbility: BOUNCY_IMPACT_ABILITY,
      logText: `弹力球撞上 ${br.unit.type}，造成 ${speedBefore * speedBefore} 点物理伤害`,
    });
    if (br.unit.hp <= 0 && api.killUnit) api.killUnit(s, br.unit, ball);
  } else if (br.kind === 'city' && br.city && api.hurtCity) {
    const dealt = api.hurtCity(s, br.city, speedBefore * speedBefore, ball, 'bouncy-ball');
    api.pushLog(s, ball.owner, `弹力球撞上城市，城墙损失 ${dealt} 点耐久`, true);
  }
  /* 速度翻倍（每回合最多 3 次） */
  const doubled = ballDoubledOf(ball);
  let speedAfter = speedBefore;
  if (doubled < BOUNCY_BALL_MAX_BOUNCE_DOUBLE) {
    speedAfter = speedBefore * 2;
    setBallSpeed(ball, speedAfter, doubled + 1);
  }
  /* 反射方向：镜面反射 + 一点点随机扰动 */
  const d = ballDirOf(ball);
  const seed = (ball.id.length * 131 + ball.x * 31 + ball.y * 7 + s.turn * 65599 + doubled * 13) | 0;
  const mirror = reflectDir(d, { kind: br.kind, x: br.x, y: br.y }, ball.x, ball.y);
  const nd = perturbDir(mirror, seed, api, s);
  setBallDir(ball, nd);
  api.pushLog(s, ball.owner, `弹力球撞上东西，速度变为 ${speedAfter}，反射向 (${nd[0]}, ${nd[1]})`, true);
}

/**
 * 球的回合运动：移动力 = `movePower`（2 格；「神速」moveCost 恒 1），
 * 沿当前方向（8 向）逐格直线走；撞上（单位/城市/高山/台地）→ 结算 + 速度翻倍 + 镜面反射，
 * **然后沿新方向继续走剩下的移动力**。出界 = 掉头（方向换反向），不消耗移动力。
 *
 * 返回实际走过几格。
 */
export function moveBouncyBall(s: GameState, ballId: string, api: BouncyApi): number {
  let steps = 0;
  const startBall = s.units.find((u) => u.id === ballId);
  if (!startBall || startBall.hp <= 0 || !isBouncyBall(startBall)) return 0;
  /* 预算 = 这颗球的移动力（**= 速度**；`movePower` 里神速的 modifyMove 钩子把 move 覆盖成 speed） */
  const budget = api.movePower ? api.movePower(s, startBall) : ballSpeedOf(startBall);
  if (budget <= 0) return 0;
  for (let guard = 0; guard < 256; guard += 1) {
    const ball = s.units.find((u) => u.id === ballId);
    if (!ball || ball.hp <= 0 || !isBouncyBall(ball)) break;
    if ((ball.moveSpent ?? 0) >= budget) break;
    const d = ballDirOf(ball);
    if (d[0] === 0 && d[1] === 0) break;
    const board = boardIdOf(ball);
    const { w, h } = boardOf(s, board);
    const { x: nx, y: ny } = nextCell(ball, d);
    /* 出界 → 掉头（不消耗移动力） */
    if (nx < 0 || ny < 0 || nx >= w || ny >= h) {
      setBallDir(ball, [-d[0], -d[1]]);
      api.pushLog(s, ball.owner, '弹力球撞到边界，掉头', false);
      continue;
    }
    let br = blockerAt(s, ball, nx, ny);
    if (!br) {
      if (api.occupiedByOther?.(s, ball, nx, ny)) {
        const other = s.units.find((u) => u.id !== ball.id && u.hp > 0 && coversTile(s, u, nx, ny));
        if (other) br = { kind: 'unit', unit: other, x: nx, y: ny };
      }
    }
    if (br) {
      resolveBounce(s, ball, br, api);
      /* 撞上了：这一下不消耗移动力；沿新方向继续走剩下的移动力（guard 防死循环）。
       * 注意：撞击会改 speed（越快），但本回合预算在回合开始就已经按当时的移动力定了。 */
      continue;
    }
    /* 空格：移动力消耗 = 1（直角）/ 2（斜向，与引擎斜向 2 格一致）；预算不够走不完这一步就不走 */
    const stepCost = d[0] !== 0 && d[1] !== 0 ? DIAGONAL_STEP_COST : 1;
    if ((ball.moveSpent ?? 0) + stepCost > budget) break;
    ball.x = nx;
    ball.y = ny;
    ball.moveSpent = (ball.moveSpent ?? 0) + stepCost;
    steps += 1;
    if ((ball.moveSpent ?? 0) >= budget) {
      ball.moved = true;
      break;
    }
  }
  return steps;
}

/**
 * 「神速」：移动力没消耗完，`moved` 不置 true（`afterMove` 钩子，核心在 `doMove` 的
 * `unit.moved = true` 之后问一句，返回 false → 改回 false）。
 *
 * 预算 = 球的**速度**（= 移动力，经神速的 `baseStats.finalMove` 生效；这里直接读 speed）。
 */
export function bouncyAfterMove(c: { state: GameState; unit: Unit }): boolean | undefined {
  void c.state;
  const { unit } = c;
  if (!isBouncyBall(unit) || unit.hp <= 0) return undefined;
  const spent = unit.moveSpent ?? 0;
  const budget = ballSpeedOf(unit);
  if (spent < budget) return false;
  return undefined;
}

/** 落地 / 放出来时：没有指定方向就随机一个（`onUnitSpawned` 钩子）——8 向随机 */
export function bouncyOnSpawned(c: { state: GameState; unit: Unit; api?: { hashPick?: (s: GameState, salt: number, n: number) => number } }): void {
  const { state, unit } = c;
  if (!isBouncyBall(unit)) return;
  const d = ballDirOf(unit);
  if (d[0] !== 0 || d[1] !== 0) return;
  /* 方向：8 向随机（用 hashPick 或坐标+回合种子）；同时初始化 speed = 基础速度 2、doubled = 0 */
  const n = DIRECTIONS_8.length;
  let pick: number;
  if (c.api?.hashPick) pick = Math.abs(c.api.hashPick(state, unit.x * 31 + unit.y * 7 + state.turn * 65599, n)) % n;
  else pick = Math.abs((unit.x * 31 + unit.y * 7 + state.turn * 65599) % n);
  initBall(state, unit, DIRECTIONS_8[pick]!);
}

/**
 * 给「相邻的任何阵营单位」用的「拾取」按钮（`unitActions` 挂钩）：
 *   · 看这个单位（被选中的 unit）在不在某颗球的旁边（距离 ≤ 1）→ 给出拾取按钮。
 */
export function bouncyUnitActions(c: {
  state: GameState;
  unit: Unit;
  viewer: PlayerId;
}): Array<{ id: string; label: string; group?: string; detail?: string }> {
  const { state, unit } = c;
  const out: Array<{ id: string; label: string; group?: string; detail?: string }> = [];
  for (const b of bouncyUnitsOf(state)) {
    if (b.id === unit.id) continue;
    if (distBetweenUnits(state, unit, b) > 1) continue;
    out.push({
      id: `bouncy:pickup:${b.id}`,
      label: `拾取弹力球（${b.hp}）`,
      group: '弹力球',
      detail: '把相邻的弹力球收进这个单位的背包（任何阵营都可以拾取）',
    });
  }
  return out;
}

/** 处理「拾取弹力球」动作（`onUnitAction` 挂钩）：把球单位删掉，物品进这个单位背包 */
export function bouncyOnUnitAction(c: {
  state: GameState;
  unit: Unit;
  actionId: string;
  api?: { addItem?: (s: GameState, u: Unit, id: string) => unknown };
}): string | null {
  const { state, unit, actionId } = c;
  if (!actionId.startsWith('bouncy:pickup:')) return '不认识的操作';
  const ballId = actionId.slice('bouncy:pickup:'.length);
  const ball = state.units.find((u) => u.id === ballId);
  if (!ball || ball.hp <= 0 || !isBouncyBall(ball)) return '这里已经没有弹力球了';
  if (distBetweenUnits(state, unit, ball) > 1) return '离弹力球太远，捡不到';
  if (c.api?.addItem) {
    const r = c.api.addItem(state, unit, BOUNCY_BALL);
    if (typeof r === 'string') return r;
  } else {
    return '拾取接口没接上';
  }
  state.units = state.units.filter((u) => u.id !== ball.id);
  return null;
}

/**
 * **「物品落到地上 → 变成弹力球单位」**（挂在 `CONTAINMENT.hooks.onTurnStart` 最前面）：
 * 扫 `state.drops` 里所有 `item:bouncy-ball` 掉落 → 删掉这条 drop、在原地生成一颗球单位
 * （兵种 `bouncy-ball`，独立席位 `@bouncy-ball` 由 onUnitSpawned 认领，方向随机）。
 */
export function settleBouncyBallDropsOnTurnStart(s: GameState, api: { spawn: (s: GameState, owner: PlayerId, type: string, x: number, y: number, board?: never, source?: 'internal' | 'external') => void; hashPick?: (s: GameState, salt: number, n: number) => number }): number {
  const drops = s.drops ?? [];
  let made = 0;
  const keep: typeof drops = [];
  for (const d of drops) {
    if (d.fromType !== `item:${BOUNCY_BALL}`) {
      keep.push(d);
      continue;
    }
    const board = d.board ?? 'earth';
    api.spawn(s, s.current, BOUNCY_BALL_UNIT, d.x, d.y, board as never, 'internal');
    const unit = s.units[s.units.length - 1];
    if (unit && isBouncyBall(unit)) bouncyOnSpawned({ state: s, unit, api });
    made += 1;
  }
  if (made > 0) s.drops = keep;
  return made;
}

/**
 * 球所属席位（`@bouncy-ball`）的回合开始：**球自己走完这一回合的移动力**（直线运动 + 反弹）。
 * 挂在 `CONTAINMENT.hooks.onTurnStart`：`c.player` 是 `@bouncy-ball` 时，对每颗球调 `moveBouncyBall`。
 */
export function settleBouncyBallMovementOnTurnStart(
  s: GameState,
  player: PlayerId,
  api: BouncyApi,
): number {
  let moved = 0;
  for (const ball of [...bouncyUnitsOf(s)]) {
    if (ball.owner !== player) continue;
    if (ballDoubledOf(ball) !== 0) setBallSpeed(ball, ballSpeedOf(ball), 0);
    ball.moveSpent = 0;
    ball.moved = false;
    moved += moveBouncyBall(s, ball.id, api);
  }
  return moved;
}

/** 单位面板上的「弹力球」属性行（可选，给 UI 显示速度 / 方向用） */
export function bouncyBallSummary(u: Unit): string {
  const d = ballDirOf(u);
  const dirTxt =
    d[0] === 1 && d[1] === 0 ? '东' : d[0] === -1 && d[1] === 0 ? '西'
    : d[0] === 0 && d[1] === 1 ? '南' : d[0] === 0 && d[1] === -1 ? '北'
    : d[0] === 1 && d[1] === 1 ? '东南' : d[0] === 1 && d[1] === -1 ? '东北'
    : d[0] === -1 && d[1] === 1 ? '西南' : d[0] === -1 && d[1] === -1 ? '西北' : '—';
  return `速度 ${ballSpeedOf(u)} · 方向 ${dirTxt}`;
}
