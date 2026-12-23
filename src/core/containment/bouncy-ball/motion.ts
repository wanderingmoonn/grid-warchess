/**
 * 弹力球 · 运动、撞击、反射、拾取 的核心实现。
 *
 * 口径（用户定的）：
 *   · 球每回合朝一个方向**直线运动**，移动力 **2 格**（`bouncy-ball-swift` 的 `moveCost` 让全地形只 1 步）；
 *   · 每走一格看下一格：**高山 / 台地 / 单位 / 城市（非废墟）** → 撞上：
 *       - 撞单位或城市：造成 **速度²** 的伤害（单位走 `hurtPhysical` 且忽略护甲，直接扣血）；
 *       - **镜面反射 + 随机扰动**（4 向里在反射方向附近挑）；
 *       - 速度翻倍（每回合最多 3 次）；然后**沿新方向接着走剩下的移动力**；
 *   · 其它地形（森林、丘陵、水、沼泽…）照走不挡；
 *   · 相邻的**任何阵营**单位都可以「拾取」把它收进背包（`unitActions` 按钮 / `pickPickUp`）。
 *
 * 单位级属性（**跟着单位自己走**，同阵营多颗球互不覆盖）：
 *   `unit.bouncyBall = { dir, speed, doubled }` —— 方向 / 速度 / 本回合已翻倍次数。
 *   缺省（还没初始化）：speed = `BOUNCY_BALL_BASE_SPEED`(2)、dir = [0,0]、doubled = 0。
 *
 * ⚠️ 运动不走 `applyAction(MOVE)`：
 *   · `doMove` 要求目标格「能站」（`tileStandsOk`），敌方单位占着的格子直接
 *     → `目标格不可达`，`onUnitStep` 根本不触发（实机症状：球撞人不动、不反弹）；
 *   · `searchMovement` 另有「`leapTerrain` 不能停在不可通行地形上」与 `blockedFor`
 *     （山/台地/城/敌单位是拦的），会把球的直线运动掐成"只能走空地"。
 *   所以球自己逐格走：每一步 1 点 `moveSpent`，撞上就停在前一格、结算、反射，
 *   再沿新方向走剩下的移动力（`bouncyAfterMove` 保证 `moved` 在移动力没花完时为 false）。
 */
import type { GameState, PlayerId, Unit } from '../../types.ts';
import { boardIdOf, boardOf } from '../../board.ts';
import { distBetweenUnits, coversTile, tileAtOn } from '../../query.ts';
import {
  BOUNCY_BALL,
  BOUNCY_BALL_UNIT,
  BOUNCY_BALL_BASE_SPEED,
  BOUNCY_BALL_MOVE,
  BOUNCY_BALL_MAX_BOUNCE_DOUBLE,
} from './data.ts';
import { isBouncyBallUnit } from './abilities.ts';

/** 收容包用得到的 api 子集（`onTurnStart` 的 `c.api` 传进来） */
export interface BouncyApi {
  hurtPhysical: (s: GameState, target: Unit, amount: number, opts?: { source?: Unit; logText?: string; ignoreArmor?: boolean }) => number;
  hurtCity?: (s: GameState, city: import('../../types.ts').City, amount: number, source: Unit, kind?: string) => number;
  pushLog: (s: GameState, p: PlayerId, text: string, open?: boolean) => void;
  hashPick: (s: GameState, salt: number, n: number) => number;
  killUnit?: (s: GameState, victim: Unit, killer?: Unit, logText?: string) => void;
  occupiedByOther?: (s: GameState, u: Unit, x: number, y: number) => boolean;
  movePower?: (s: GameState, u: Unit) => number;
  spawn?: (s: GameState, owner: PlayerId, type: string, x: number, y: number, board?: never, source?: 'internal' | 'external') => void;
}

/** 四向 */
const DIRS: ReadonlyArray<readonly [number, number]> = [[1, 0], [-1, 0], [0, 1], [0, -1]];

/** 这个单位是不是弹力球（兵种 id） */
export function isBouncyBall(u: { type?: string } | undefined): boolean {
  return isBouncyBallUnit(u);
}

/** 弹力球的单位（活着、兵种 = bouncy-ball） */
export function bouncyUnitsOf(s: GameState): Unit[] {
  return s.units.filter((u) => u.hp > 0 && isBouncyBall(u));
}

/** 读速度（没有就初始化为基础速度） */
export function ballSpeedOf(u: Unit): number {
  const v = u.bouncyBall?.speed;
  return typeof v === 'number' && v > 0 ? v : BOUNCY_BALL_BASE_SPEED;
}

/** 读方向（[dx,dy]，没有就 0,0） */
export function ballDirOf(u: Unit): readonly [number, number] {
  const d = u.bouncyBall?.dir;
  if (Array.isArray(d) && d.length === 2 && typeof d[0] === 'number' && typeof d[1] === 'number') {
    return [d[0], d[1]] as const;
  }
  return [0, 0] as const;
}

/** 读本回合已翻倍次数（没有就 0） */
export function ballDoubledOf(u: Unit): number {
  const v = u.bouncyBall?.doubled;
  return typeof v === 'number' && v > 0 ? v : 0;
}

/** 把球的基础状态初始化（扔出去 / 掉地上生成时用） */
export function initBall(_s: GameState, u: Unit, dir: readonly [number, number]): void {
  u.bouncyBall = {
    dir: [dir[0], dir[1]],
    speed: BOUNCY_BALL_BASE_SPEED,
    doubled: 0,
  };
}

/**
 * 两种计数：`speed` 是**永久速度**（撞一次 ×2，回合开始不清零，一局里只增不减），
 * `doubled` 是本回合已翻倍次数（回合开始清零）。
 */
/** 改球的方向（保留其它字段） */
export function setBallDir(u: Unit, dir: readonly [number, number]): void {
  u.bouncyBall = {
    dir: [dir[0], dir[1]],
    speed: ballSpeedOf(u),
    doubled: ballDoubledOf(u),
  };
}

/** 改球的速度 / 翻倍计数（保留方向） */
function setBallSpeed(u: Unit, speed: number, doubled: number): void {
  u.bouncyBall = {
    dir: [ballDirOf(u)[0], ballDirOf(u)[1]],
    speed,
    doubled,
  };
}

/**
 * 这一格对球来说是不是「挡路的东西」：
 *   · 有别的单位（任意阵营、任意层——球是撞上去的）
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

/** 镜面反射：把方向 d 沿法线 n 镜像 → d' = d - 2(d·n)n（4 向里取反/垂直） */
export function reflectDir(d: readonly [number, number], blocker: { kind: string; x: number; y: number }, ballX: number, ballY: number): [number, number] {
  /* 撞到的东西在 (x,y)；法线 = 从障碍指向球 = 反方向（球是从这边撞过去的） */
  const nx = Math.sign(ballX - blocker.x);
  const ny = Math.sign(ballY - blocker.y);
  if (blocker.kind === 'terrain') {
    /* 墙：撞击面法线 = 球的来向 → 原路返回（反向） */
    return [-(d[0] as number), -(d[1] as number)] as [number, number];
  }
  /* 单位/城市：法线取「从对象到球」方向；镜像 d' = d - 2(d·n)n */
  const dot = d[0] * nx + d[1] * ny;
  if (dot === 0) return [-d[0], -d[1]] as [number, number];
  return [d[0] - 2 * dot * nx, d[1] - 2 * dot * ny] as [number, number];
}

/**
 * 反射 + 一点点随机扰动：
 *   · 一半概率原样沿镜面反射方向；
 *   · 否则在「垂直于反射方向」的两向里随机挑一个（90° 偏转）；
 * 结果一定不是反射方向的反向（不会原地来回弹同一堵墙）。
 */
function perturbDir(reflect: readonly [number, number], seed: number, api: BouncyApi, s: GameState): [number, number] {
  const seedVal = Math.abs(api.hashPick(s, seed, 1000));
  if (seedVal % 2 === 0) return [reflect[0] as number, reflect[1] as number];
  const cands = DIRS.filter(([dx, dy]) => !(dx === -reflect[0] && dy === -reflect[1]) && !(dx === reflect[0] && dy === reflect[1]));
  if (cands.length === 0) return [reflect[0] as number, reflect[1] as number];
  const pick = seedVal % cands.length;
  return [cands[pick]![0], cands[pick]![1]] as [number, number];
}

/** 球每回合开始：本回合翻倍次数清零（速度保留） */
export function settleBouncyBallOnTurnStart(s: GameState, player: PlayerId): void {
  for (const u of bouncyUnitsOf(s)) {
    if (u.owner !== player) continue;
    if (u.bouncyBall && u.bouncyBall.doubled !== 0) setBallSpeed(u, ballSpeedOf(u), 0);
  }
}

/** 撞击结算结果：球停在原处、方向变了、速度可能翻倍 */
function resolveBounce(
  s: GameState,
  ball: Unit,
  br: NonNullable<ReturnType<typeof blockerAt>>,
  api: BouncyApi,
): void {
  const speedBefore = ballSpeedOf(ball);
  /* 撞击伤害 = 速度²：撞单位 → 物理伤害（走护甲 `hurtPhysical`）；撞城市 → 打城墙（`hurtCity`） */
  if (br.kind === 'unit' && br.unit) {
    api.hurtPhysical(s, br.unit, speedBefore * speedBefore, {
      source: ball,
      ignoreArmor: true,
      logText: `弹力球撞上 ${br.unit.type}，造成 ${speedBefore * speedBefore} 点物理伤害`,
    });
    /* 单位被撞死了：如果接口给了 killUnit，就走统一出口（清场、战报、死亡钩子）。
     * 没给的话 hurtPhysical 已经把 hp 打到 ≤ 0，等引擎扫场。 */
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
  /* 反射方向：镜像 + 一点点随机扰动 */
  const d = ballDirOf(ball);
  const seed = (ball.id.length * 131 + ball.x * 31 + ball.y * 7 + s.turn * 65599 + doubled * 13) | 0;
  const mirror = reflectDir(d, { kind: br.kind, x: br.x, y: br.y }, ball.x, ball.y);
  const nd = perturbDir(mirror, seed, api, s);
  setBallDir(ball, nd);
  api.pushLog(s, ball.owner, `弹力球撞上东西，速度变为 ${speedAfter}，反射向 (${nd[0]}, ${nd[1]})`, true);
}

/**
 * 球的回合运动：移动力 = `movePower`（2 格；「神速」moveCost 恒 1），
 * 沿当前方向逐格直线走；撞上（单位/城市/高山/台地）→ 结算 + 速度翻倍 + 反射，**然后沿新方向
 * 继续走剩下的移动力**。出界 = 掉头（方向换反向），不消耗移动力。
 *
 * 返回实际走过几格。
 */
export function moveBouncyBall(s: GameState, ballId: string, api: BouncyApi): number {
  let steps = 0;
  /* 预算在回合开始时定下来（`movePower` 会扣掉 moveSpent；这里已经清零，所以是整回合移动力） */
  const startBall = s.units.find((u) => u.id === ballId);
  if (!startBall || startBall.hp <= 0 || !isBouncyBall(startBall)) return 0;
  const budget = api.movePower ? api.movePower(s, startBall) : BOUNCY_BALL_MOVE;
  if (budget <= 0) return 0;
  for (let guard = 0; guard < 64; guard += 1) {
    const ball = s.units.find((u) => u.id === ballId);
    if (!ball || ball.hp <= 0 || !isBouncyBall(ball)) break;
    if ((ball.moveSpent ?? 0) >= budget) break;
    const d = ballDirOf(ball);
    if (d[0] === 0 && d[1] === 0) break;
    const board = boardIdOf(ball);
    const { w, h } = boardOf(s, board);
    const nx = ball.x + d[0];
    const ny = ball.y + d[1];
    /* 出界 → 掉头（不消耗移动力） */
    if (nx < 0 || ny < 0 || nx >= w || ny >= h) {
      setBallDir(ball, [-d[0], -d[1]]);
      api.pushLog(s, ball.owner, '弹力球撞到边界，掉头', false);
      continue;
    }
    let br = blockerAt(s, ball, nx, ny);
    if (!br) {
      /* 别的层的单位（如空中）不算挡球；但如果这一格「被别的单位占着」（同层），按撞单位处理 */
      if (api.occupiedByOther?.(s, ball, nx, ny)) {
        const other = s.units.find((u) => u.id !== ball.id && u.hp > 0 && coversTile(s, u, nx, ny));
        if (other) br = { kind: 'unit', unit: other, x: nx, y: ny };
      }
    }
    if (br) {
      resolveBounce(s, ball, br, api);
      /* 撞上了：这一下不消耗移动力；沿新方向继续走剩下的移动力（guard 防死循环）。 */
      continue;
    }
    /* 空格：正常走一格（1 点移动力） */
    ball.x = nx;
    ball.y = ny;
    ball.moveSpent = (ball.moveSpent ?? 0) + 1;
    steps += 1;
    /* 移动力花完 → moved 置 true（这一回合动完了） */
    if ((ball.moveSpent ?? 0) >= budget) {
      ball.moved = true;
      break;
    }
  }
  return steps;
}

/**
 * 「神速」：移动力没消耗完，`moved` 不置 true（`afterMove` 钩子，核心在 `doMove` 的
 * `unit.moved = true` 之后问一句，返回 false → 改回 false）。球自己的运动
 * （`moveBouncyBall`）不走 `doMove`，它自己管 `moved`；这里管的是别的动作链路走的那一次。
 */
export function bouncyAfterMove(c: { state: GameState; unit: Unit }): boolean | undefined {
  void c.state;
  const { unit } = c;
  if (!isBouncyBall(unit) || unit.hp <= 0) return undefined;
  const spent = unit.moveSpent ?? 0;
  const budget = BOUNCY_BALL_MOVE;
  if (spent < budget) return false;
  return undefined;
}

/** 落地 / 放出来时：没有指定方向就随机一个（`onUnitSpawned` 钩子） */
export function bouncyOnSpawned(c: { state: GameState; unit: Unit; api?: { hashPick?: (s: GameState, salt: number, n: number) => number } }): void {
  const { state, unit } = c;
  if (!isBouncyBall(unit)) return;
  const d = ballDirOf(unit);
  if (d[0] !== 0 || d[1] !== 0) return;
  const dirs: Array<[number, number]> = [[1, 0], [-1, 0], [0, 1], [0, -1]];
  let pick: number;
  if (c.api?.hashPick) pick = Math.abs(c.api.hashPick(state, unit.x * 31 + unit.y * 7 + state.turn * 65599, 4)) % 4;
  else pick = Math.abs((unit.x * 31 + unit.y * 7 + state.turn * 65599) % 4);
  initBall(state, unit, dirs[pick]!);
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
    /* 立刻随机一个方向（不依赖 core 后续补调的 onUnitSpawned） */
    const unit = s.units[s.units.length - 1];
    if (unit && isBouncyBall(unit)) bouncyOnSpawned({ state: s, unit, api });
    made += 1;
  }
  if (made > 0) s.drops = keep;
  return made;
}

/**
 * 球所属席位（`@bouncy-ball`）的回合开始：**球自己走完这一回合的移动力**（直线运动 + 反弹）。
 *
 * 挂在 `CONTAINMENT.hooks.onTurnStart`：`c.player` 是 `@bouncy-ball` 时，对每颗球调
 * `moveBouncyBall`。它不是 AI 提的 MOVE——球不需要「寻路」，自己走（见文件头注释）。
 */
export function settleBouncyBallMovementOnTurnStart(
  s: GameState,
  player: PlayerId,
  api: BouncyApi,
): number {
  let moved = 0;
  for (const ball of [...bouncyUnitsOf(s)]) {
    if (ball.owner !== player) continue;
    /* 先清零本回合翻倍次数（上一回合的残留） */
    if (ball.bouncyBall && ball.bouncyBall.doubled !== 0) setBallSpeed(ball, ballSpeedOf(ball), 0);
    ball.moveSpent = 0;
    ball.moved = false;
    moved += moveBouncyBall(s, ball.id, api);
  }
  return moved;
}

/** 单位面板上的「弹力球」属性行（可选，给 UI 显示速度 / 方向用） */
export function bouncyBallSummary(u: Unit): string {
  const d = ballDirOf(u);
  const dirTxt = d[0] === 1 ? '东' : d[0] === -1 ? '西' : d[1] === 1 ? '南' : d[1] === -1 ? '北' : '—';
  return `速度 ${ballSpeedOf(u)} · 方向 ${dirTxt}`;
}
