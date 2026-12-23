/**
 * 弹力球 · 运动、撞击、反射、拾取 的核心实现。
 *
 * 口径（用户定的）：
 *   · 球每回合朝一个方向**直线运动**，移动力 10 格（`bouncy-ball-swift` 的 `moveCost` 让全地形只 1 步）；
 *   · 每走一格看下一格：**高山 / 台地 / 单位 / 城市** → 撞上：
 *       - 撞单位或城市：造成 **速度²** 的物理伤害（走护甲，`hurtPhysical`）；
 *       - **镜面反射 + 随机扰动**（4 向里在反射方向附近挑）；
 *       - 速度翻倍（每回合最多 3 次）；
 *   · 其它地形（森林、丘陵、水、沼泽…）照走不挡；
 *   · 相邻的**任何阵营**单位都可以「拾取」把它收进背包（`unitActions` 按钮 / `pickPickUp`）。
 *
 * 速度：`custom['bouncy-ball:speed']`（初始 `BOUNCY_BALL_BASE_SPEED` = 2；每撞一次 ×2）。
 * 本回合已翻倍次数：`custom['bouncy-ball:doubled']`（回合开始时清零）。
 * 方向：`custom['bouncy-ball:dir']`。
 *
 * ⚠️ 实现走 `onUnitStep`（`doMove` 的逐格钩子）而不是自己改坐标：这样「走一格」是完整的
 * `applyAction(MOVE)` 流程（踩雷、反应射击、`onUnitStep`、地形钩子都触发）。
 */
import type { GameState, PlayerId, Unit } from '../../types.ts';
import { boardIdOf } from '../../board.ts';
import { distBetweenUnits, coversTile, tileAtOn } from '../../query.ts';
import {
  BOUNCY_BALL,
  BOUNCY_BALL_UNIT,
  BOUNCY_BALL_BASE_SPEED,
  BOUNCY_BALL_MAX_BOUNCE_DOUBLE,
  BOUNCY_SPEED_KEY,
  BOUNCY_DIR_KEY,
  BOUNCY_DOUBLED_KEY,
  BOUNCY_STEPPED_KEY,
} from './data.ts';
import { isBouncyBallUnit } from './abilities.ts';

/** 收容包用得到的 api 子集（`onTurnStart` 的 `c.api` 传进来） */
export interface BouncyApi {
  hurtPhysical: (s: GameState, target: Unit, amount: number, opts?: { source?: Unit; logText?: string }) => number;
  hurtCity?: (s: GameState, city: import('../../types.ts').City, amount: number, source: Unit, kind?: string) => number;
  pushLog: (s: GameState, p: PlayerId, text: string, open?: boolean) => void;
  hashPick: (s: GameState, salt: number, n: number) => number;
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
  const c = u.custom as Record<string, unknown> | undefined;
  const v = c?.[BOUNCY_SPEED_KEY];
  return typeof v === 'number' && v > 0 ? v : BOUNCY_BALL_BASE_SPEED;
}

/** 读方向（[dx,dy]，没有就 0,0） */
export function ballDirOf(u: Unit): readonly [number, number] {
  const c = u.custom as Record<string, unknown> | undefined;
  const d = c?.[BOUNCY_DIR_KEY];
  if (Array.isArray(d) && d.length === 2 && typeof d[0] === 'number' && typeof d[1] === 'number') {
    return [d[0], d[1]] as const;
  }
  return [0, 0] as const;
}

/** 写 custom 字段 */
function patchCustom(u: Unit, patch: Record<string, unknown>): void {
  u.custom = { ...(u.custom ?? {}), ...patch };
}

/** 把球的基础状态初始化（扔出去 / 掉地上生成时用） */
export function initBall(s: GameState, u: Unit, dir: readonly [number, number]): void {
  patchCustom(u, {
    [BOUNCY_SPEED_KEY]: BOUNCY_BALL_BASE_SPEED,
    [BOUNCY_DIR_KEY]: [dir[0], dir[1]],
    [BOUNCY_DOUBLED_KEY]: 0,
    [BOUNCY_STEPPED_KEY]: 0,
    'bouncy-ball:rand': (u.id.length * 131 + 7) ^ u.x * 31 ^ u.y * 17 ^ s.turn,
  });
}

/**
 * 这一格对球来说是不是「挡路的东西」：
 *   · 地形：高山（mountain）/ 台地（高台）——用 `canStandAt` 判（站不上去 = 挡）
 *   · 有别的单位（不在自己身上的）
 *   · 有城市（城格：`tile.cityId`）
 * 返回撞到的东西：`{ kind: 'terrain'|'unit'|'city', unit?: Unit }` 或 null。
 */
export function blockerAt(
  s: GameState,
  ball: Unit,
  x: number,
  y: number,
): { kind: 'terrain' | 'unit' | 'city'; unit?: Unit; city?: import('../../types.ts').City } | null {
  const board = boardIdOf(ball);
  /* 有别的单位（任意阵营，含自己阵营的球以外） */
  for (const u of s.units) {
    if (u.id === ball.id || u.hp <= 0) continue;
    if (boardIdOf(u) !== board) continue;
    if (!coversTile(s, u, x, y)) continue;
    return { kind: 'unit', unit: u };
  }
  /* 城市格（`tile.cityId` 有值 = 城格） */
  const t = tileAtOn(s, board, x, y);
  if (t && t.terrain === 'city') {
    const city = t.cityId ? s.cities.find((c) => c.id === t.cityId) : undefined;
    return { kind: 'city', city };
  }
  /* 地形：只把高山 / 台地当撞（其它地形一律照走，每格 1 消耗） */
  const terr = t?.terrain;
  if (terr === 'mountain' || terr === 'plateau' || terr === 'highland') return { kind: 'terrain' };
  return null;
}

/** 镜面反射：把方向 d 沿法线 n 镜像 → d' = d - 2(d·n)n；反正是 4 向就取反/垂直 */
export function reflectDir(d: readonly [number, number], blocker: { kind: string; x: number; y: number }, ballX: number, ballY: number): [number, number] {
  /* 撞到的东西在 (x,y)；法线 = 从障碍指向球 = 反方向（球是从这边撞过去的） */
  const nx = Math.sign(ballX - blocker.x);
  const ny = Math.sign(ballY - blocker.y);
  if (blocker.kind === 'terrain') {
    /* 墙：原路返回（撞正墙 = 反向） */
    return [-(d[0] as number), -(d[1] as number)] as [number, number];
  }
  /* 单位/城市：法线取「从对象到球」方向；镜像 d' = d - 2(d·n)n */
  const dot = d[0] * nx + d[1] * ny;
  if (dot === 0) return [-d[0], -d[1]] as [number, number];
  return [d[0] - 2 * dot * nx, d[1] - 2 * dot * ny] as [number, number];
}

/** 随机扰动：在反射方向上，4 向里挑一个「离反射方向最近的方向」（撞正墙时反向；有随机） */
function perturbDir(reflect: readonly [number, number], seed: number, api: BouncyApi, s: GameState): [number, number] {
  const cands = DIRS.filter(([dx, dy]) => !(dx === -reflect[0] && dy === -reflect[1]) && !(dx === reflect[0] && dy === reflect[1]));
  const pick = Math.abs(api.hashPick(s, seed, cands.length)) % cands.length;
  /* 扰动用 4 向里非正反的（垂直方向）当「一点点扰动」；如果只有正反可用，就返回反射方向 */
  return [cands[pick]![0], cands[pick]![1]] as [number, number];
}

/**
 * 球的回合结算（挂在 `CONTAINMENT.hooks.onTurnStart`）：
 * 球自己的回合开始 → 速度重置为本回合的「基础 + 上回合翻倍？不——速度翻倍是永久的」。
 * 这里的口径：
 *   · 每回合开始时 `doubled = 0`（本回合翻倍次数清零）；
 *   · 球自己走（由单兵 AI 驱动 MOVE，或这里直接做一次「直线运动」）。
 *
 * 本函数只做「每回合翻倍计数清零」——运动由 `bouncy-ball` 的单兵 AI（`ai.ts`）出 MOVE 动作、
 * 逐格走，撞上东西时由 `onStepBounce` 处理。
 */
export function settleBouncyBallOnTurnStart(s: GameState, player: PlayerId): void {
  for (const u of bouncyUnitsOf(s)) {
    if (u.owner !== player) continue;
    const c = u.custom as Record<string, unknown> | undefined;
    if (c?.[BOUNCY_DOUBLED_KEY] !== 0) patchCustom(u, { [BOUNCY_DOUBLED_KEY]: 0 });
  }
}

/**
 * 球走了一格（`onUnitStep`）：判断这一步是不是「撞上了」——若撞上，
 * 处理伤害 + 反射 + 速度翻倍。
 *
 * ⚠️ 由 `CONTAINMENT.hooks.onUnitStep` 调（每一步都调）。
 */
export function onBouncyBallStep(c: {
  state: GameState;
  unit: Unit;
  /** 这一步走到哪（终点 = 撞击的落点） */
  toX: number;
  toY: number;
  /** 这一步从哪来（出发格）——用来算反射法线 */
  fromX?: number;
  fromY?: number;
  api: BouncyApi;
}): void {
  const { state, unit, toX, toY, api } = c;
  if (!isBouncyBall(unit) || unit.hp <= 0) return;
  /* 每一步都把球「拉回」到出发格（如果已经走到落点）：因为撞上时球应停在撞击前那一格。
   * `doMove` 在调 onUnitStep 之前已经把 `unit.x/y` 改成终点 —— 所以这里把坐标放回 `from`，
   * 落点格留给后面的撞击对象。 */
  if (typeof c.fromX === 'number' && typeof c.fromY === 'number') {
    unit.x = c.fromX;
    unit.y = c.fromY;
  }
  const br = blockerAt(state, unit, toX, toY);
  if (!br) {
    /* 没撞东西：把球挪到落点（正常走了一步） */
    unit.x = toX;
    unit.y = toY;
    return;
  }
  const doubled = Number((unit.custom as Record<string, unknown> | undefined)?.[BOUNCY_DOUBLED_KEY] ?? 0);
  const speedBefore = ballSpeedOf(unit);
  /* 撞击伤害 = 速度²：撞单位 → 物理伤害（走护甲 `hurtPhysical`）；撞城市 → 打城墙（`hurtCity`） */
  if (br.kind === 'unit' && br.unit) {
    api.hurtPhysical(state, br.unit, speedBefore * speedBefore, { source: unit, logText: `弹力球撞上 ${br.unit.type}，造成 ${speedBefore * speedBefore} 点物理伤害` });
  } else if (br.kind === 'city' && br.city && api.hurtCity) {
    const dealt = api.hurtCity(state, br.city, speedBefore * speedBefore, unit, 'bouncy-ball');
    api.pushLog(state, unit.owner, `弹力球撞上城市，城墙损失 ${dealt} 点耐久`, true);
  }
  /* 速度翻倍（每回合最多 3 次） */
  let speedAfter = speedBefore;
  if (doubled < BOUNCY_BALL_MAX_BOUNCE_DOUBLE) {
    speedAfter = speedBefore * 2;
    patchCustom(unit, { [BOUNCY_SPEED_KEY]: speedAfter, [BOUNCY_DOUBLED_KEY]: doubled + 1 });
  }
  /* 反射方向：镜像 + 扰动 */
  const d = ballDirOf(unit);
  const seed = (unit.id.length * 131 + unit.x * 31 + unit.y * 7 + state.turn * 65599 + doubled * 13) | 0;
  let nd = reflectDir(d, { kind: br.kind, x: toX, y: toY }, unit.x, unit.y);
  /* 扰动 */
  const pd = perturbDir(nd, seed, api, state);
  nd = pd;
  patchCustom(unit, { [BOUNCY_DIR_KEY]: nd });
  api.pushLog(state, unit.owner, `弹力球撞上东西，速度变为 ${speedAfter}，反射向 (${nd[0]}, ${nd[1]})`, true);
}

/**
 * 给「相邻的任何阵营单位」用的「拾取」按钮（`unitActions` 挂钩）：
 *   · 看这个单位（被选中的 unit）在不在某颗球的旁边（距离 ≤ 1）→ 给出拾取按钮。
 *   · 实际上「拾取」的对象是球单位（不是被选中的单位）——这里按「被选中单位相邻有球」列出按钮。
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
  /* 物品进背包（用 item-actions 的 addItem；这里通过 api 注入，避免成环） */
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
 * **球的回合运动**（挂在 `CONTAINMENT.hooks.onTurnStart`）：
 * 球所属席位（`@bouncy-ball`）的回合开始时，每颗球沿当前方向直线走完移动力（10 格），
 * 撞到东西就结算（伤害 / 翻倍 / 反射）并继续走剩下的。
 *
 * 走格通过 `api.applyAction` 走 MOVE（完整流程）；这里用极简的方式：直接逐格改坐标
 * —— 因为球的移动是本包自己驱动、不是玩家指挥。**为了不丢引擎流程**，走
 * `applyAction(s, { type: 'MOVE', ... })` 的包装由 `CONTAINMENT.hooks.onTurnStart` 传进来的
 * `api` 提供（`api.applyAction`）。
 */
export interface BouncyMoveApi extends BouncyApi {
  applyAction: (s: GameState, action: { type: 'MOVE'; unitId: string; x: number; y: number }) => { ok: boolean; state?: GameState };
  movePowerOf: (s: GameState, u: Unit) => number;
}

/** 取某颗球「这一回合还能走几格」（移动力 = 剩余预算） */
function stepsBudget(s: GameState, ball: Unit, api: BouncyMoveApi): number {
  const budget = api.movePowerOf(s, ball);
  const spent = ball.moveSpent ?? 0;
  return Math.max(0, budget - spent);
}

/**
 * 让一颗球沿方向直线走：每步判碰撞；撞上就「停在这一格前」并反射（方向换掉），
 * 然后继续沿新方向走剩余步数。返回实际走了几格。
 *
 * 走格：`api.applyAction` 返回新 state（克隆）——调用方负责把 state 写回（`replaceState`）。
 */
export function moveBouncyBall(s: GameState, ballId: string, api: BouncyMoveApi): number {
  let cur = s;
  let steps = 0;
  for (;;) {
    const ball = cur.units.find((u) => u.id === ballId);
    if (!ball || ball.hp <= 0) break;
    const budget = stepsBudget(cur, ball, api);
    if (budget <= 0) break;
    const d = ballDirOf(ball);
    if (d[0] === 0 && d[1] === 0) break;
    /* 朝方向走 1 格（移动力按 1 算——因为 moveCost 已经恒为 1） */
    const nx = ball.x + d[0];
    const ny = ball.y + d[1];
    const r = api.applyAction(cur, { type: 'MOVE', unitId: ballId, x: nx, y: ny });
    if (!r.ok || !r.state) {
      /* 走不了 → 撞上东西：处理撞击 + 反射（onBouncyBallStep 在 onUnitStep 里已经被调过？
       * 不一定——applyAction 失败说明 doMove 没走到，onUnitStep 没触发。这里补一次撞击结算） */
      const br = blockerAt(cur, ball, nx, ny);
      if (br) onBouncyBallStep({ state: cur, unit: ball, toX: nx, toY: ny, api });
      else {
        /* 没撞东西但走不动（比如被封住）→ 反向一次 */
        const dd = ballDirOf(ball);
        patchCustom(ball, { [BOUNCY_DIR_KEY]: [-dd[0], -dd[1]] });
      }
      /* 避免死循环：走不动就停 */
      break;
    }
    cur = r.state;
    steps += 1;
    if (steps > 50) break; // 安全上限
  }
  return steps;
}


/**
 * 「神速」：移动力没消耗完，`moved` 不置 true（`afterMove` 钩子，核心在 `doMove` 的
 * `unit.moved = true` 之后问一句，返回 false → 改回 false）。
 */
export function bouncyAfterMove(c: {
  state: GameState;
  unit: Unit;
}): boolean | undefined {
  void c.state;
  const { unit } = c;
  if (!isBouncyBall(unit) || unit.hp <= 0) return undefined;
  /* 剩余移动力 = 移动力(10) − 已用（`moveSpent`）；> 0 → 还能走 → moved 改回 false */
  const spent = unit.moveSpent ?? 0;
  if (spent < 10) return false;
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
  /* 注意：`onUnitSpawned` 触发时 `containment/onUnitSpawned` 可能还没把 owner 改成 `@bouncy-ball`，
   * 所以方向随机不能依赖 owner，只用坐标+回合做种子（hashPick 是确定性随机） */
  if (c.api?.hashPick) pick = Math.abs(c.api.hashPick(state, unit.x * 31 + unit.y * 7 + state.turn * 65599, 4)) % 4;
  else pick = Math.abs((unit.x * 31 + unit.y * 7 + state.turn * 65599) % 4);
  initBall(state, unit, dirs[pick]!);
}

/**
 * **「物品落到地上 → 变成弹力球单位」**（挂在 `CONTAINMENT.hooks.onTurnStart` 最前面）：
 * 扫 `state.drops` 里所有 `item:bouncy-ball` 掉落 → 删掉这条 drop、在原地生成一颗球单位
 * （兵种 `bouncy-ball`，独立席位 `@bouncy-ball` 由 onUnitSpawned 认领，方向随机）。
 *
 * 为什么放在 onTurnStart：drops 的写入路径很多（上帝模式放地上、放下、死亡掉落……），
 * 不做每一处特判；每回合开始统一把「地上的弹力球物品」转成单位（幂等：删了 drop 就没了）。
 */
export function settleBouncyBallDropsOnTurnStart(s: GameState, api: { spawn: (s: GameState, owner: PlayerId, type: string, x: number, y: number, board?: never, source?: 'internal' | 'external') => void }): number {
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
    made += 1;
  }
  if (made > 0) s.drops = keep;
  return made;
}
