/**
 * 死境之门 · 传送 / 生门动作 / 摧毁联动 / 计时 / 巢穴结算。
 *
 * 规则（作者定，详见 docs/PLAN-CONTAINMENT-DEATH-GATE-2026-12-26.md）：
 *   1. 死境之门（地球上的建筑单位，同时最多 1 扇）：每隔随机 30~40 圈生成一扇；
 *      走到它**相邻格**的**任何非 `@death-gate` 席位**单位 → 被传进死境（随机空地）。
 *   2. 生门（死境里的建筑单位，4~8 个）：
 *      · 走到它相邻格的**本席位（`@death-gate`）单位** → 直接传回地球死境之门的旁边；
 *      · **非本席位**单位站在相邻格 → 该单位「动作」里有**两个**动作：**传送** / **关闭生门**；
 *   3. 摧毁联动：死境之门被摧毁 → 删掉所有生门（= 关掉）；生门被摧毁/关闭 → 若生门全没了 → 死境之门也消失。
 *   4. 「死境之门」席位的 turn 末（`onTurnEnd` 且 `c.player === '@death-gate'`）：
 *      尽可能消耗死境中央 3×3 地面上的心脏（掉落物 `item:heart`），每消耗一颗 → 在死境随机空地生成一只黑色人影。
 *   5. 每圈结束（`onRoundEnd`）若死境里完全没有黑色人影 → 随机位置补生 1 只。
 *
 * 全部走现成钩子（onUnitStep / onUnitKilled / onTurnEnd / onRoundEnd / unitActions / onUnitAction / onSpaceEnteredFromOutside）。
 */
import type { BoardId, GameState, Unit } from '../../types.ts';
import type { AbilityApi } from '../../ability-hooks.ts';
import { askDisplaceGate, notifyDisplaced } from '../common/displace-hook.ts';
import { earthW, earthH, tileAtOn } from '../../query.ts';
import {
  ABILITY_DOOR,
  ABILITY_MAKE_DOOR,
  ABILITY_NEST_SETTLE,
  ABILITY_SPAWN,
  ABILITY_BLACK_FIGURE_HIDDEN,
  ABILITY_TELEPORT,
  BLACK_FIGURE,
  DEATH_GATE_DOOR,
  DEATH_GATE_SEAT,
  DEATH_GATE_SPAWN,
  DEATH_REALM_BOARD,
  DOOR_KIND_KEY,
  DOOR_LAST_KEY,
  DOOR_MAX_ROUNDS,
  DOOR_MIN_ROUNDS,
  DOOR_NEXT_KEY,
  HEART_ITEM,
  NEST_SIZE,
  SPAWN_MAX,
  SPAWN_MIN,
} from './data.ts';
import {
  createDeathRealmBoard,
  deathRealmSize,
  hasDeathRealm,
  inNest,
  nestCells,
  nestCenterOf,
  pickRandomSpot,
  realmUnitsOf,
  rollSpawnCount,
} from './board.ts';

type GateApi = Pick<AbilityApi, 'spawn' | 'hashPick' | 'killUnit' | 'pushLog'> &
  Partial<Pick<AbilityApi, 'sameTeam'>>;

type HashPick = (s: GameState, salt: number, n: number) => number;

/* ───────────────────────── 小工具 ───────────────────────── */

function customOf(u: Unit): Record<string, unknown> {
  return (u.custom ??= {});
}

/** 这个单位是不是「死境之门」席位的（owner 在席位 id 上） */
export function isDeathGateSeat(_s: GameState, u: Unit): boolean {
  return u.owner === DEATH_GATE_SEAT;
}

/** 活着的死境之门（地球上） */
export function deathGateDoorsOf(s: GameState): Unit[] {
  return s.units.filter((u) => u.hp > 0 && s.unitTypes[u.type]?.abilities?.includes(ABILITY_DOOR));
}

/** 活着的生门（死境里） */
export function spawnDoorsOf(s: GameState): Unit[] {
  return s.units.filter(
    (u) => u.hp > 0 && s.unitTypes[u.type]?.abilities?.includes(ABILITY_SPAWN) && (u.board ?? 'earth') === DEATH_REALM_BOARD,
  );
}

/** 活着的黑色人影（死境里） */
export function blackFiguresInRealm(s: GameState): Unit[] {
  return s.units.filter(
    (u) => u.hp > 0 && s.unitTypes[u.type]?.abilities?.includes(ABILITY_BLACK_FIGURE_HIDDEN) && (u.board ?? 'earth') === DEATH_REALM_BOARD,
  );
}

/** 单位在不在某张图上 */
function boardOfUnit(u: Unit): BoardId {
  return (u.board ?? 'earth') as BoardId;
}

/** 曼哈顿相邻（四邻或同格） */
function isAdjacent(ax: number, ay: number, bx: number, by: number): boolean {
  return Math.abs(ax - bx) + Math.abs(ay - by) <= 1;
}

/* ───────────────────────── 进场：建死境图 + 生门 + 第一扇死门 ───────────────────────── */

/**
 * 出场（建图 = 进场）：建死境图（平原 + 高山、中央 3×3 巢穴），
 * 在死境随机空地摆 4~8 个生门；在地球随机放第 1 扇死境之门；排好下次死门的圈数。
 * 幂等（已有图就什么都不做）。
 */
export function ensureDeathRealm(
  s: GameState,
  hashPick: HashPick,
  api: Pick<AbilityApi, 'spawn' | 'pushLog'>,
): boolean {
  if (hasDeathRealm(s)) return false;
  const board = createDeathRealmBoard(deathRealmSize(s), (salt, n) => hashPick(s, salt, n));
  s.boards = { ...(s.boards ?? {}), [DEATH_REALM_BOARD]: board };
  // 生门 4~8 个：随机空地（避开巢穴）
  const count = rollSpawnCount(hashPick, s);
  for (let i = 0; i < count; i++) {
    const spot = pickRandomSpot(s, hashPick, 0x2000 + i * 97, DEATH_REALM_BOARD, true);
    if (!spot) break;
    api.spawn(s, DEATH_GATE_SEAT, DEATH_GATE_SPAWN, spot.x, spot.y, DEATH_REALM_BOARD, 'internal', ABILITY_MAKE_DOOR);
  }
  // 第一扇死境之门：地球随机空地
  spawnDeathGateDoor(s, hashPick, api);
  // 排下一扇：随机 30~40 圈后
  scheduleNextDoor(s, hashPick);
  return true;
}

/** 在地球随机空地放一扇死境之门（最多同时 1 扇：已有就不放） */
export function spawnDeathGateDoor(
  s: GameState,
  hashPick: HashPick,
  api: Pick<AbilityApi, 'spawn' | 'pushLog'>,
): Unit | null {
  if (deathGateDoorsOf(s).length > 0) return null;
  const spot = pickEarthSpot(s, hashPick);
  if (!spot) return null;
  const before = s.units.length;
  api.spawn(s, DEATH_GATE_SEAT, DEATH_GATE_DOOR, spot.x, spot.y, 'earth', 'internal', ABILITY_MAKE_DOOR);
  const door = s.units.length > before ? s.units[s.units.length - 1]! : null;
  if (door) {
    (door.custom ??= {})[DOOR_KIND_KEY] = 'door';
    api.pushLog(s, 'A', '死境之门在地球上出现了一扇门。', false, true); // 2027-01-02：死境事件链只给上帝/观战看（要突发性）
  }
  return door;
}

/** 地球上的随机空地（避开城市/水/山/有单位的格） */
function pickEarthSpot(s: GameState, hashPick: HashPick): { x: number; y: number } | null {
  const w = earthW(s);
  const h = earthH(s);
  const pool: Array<{ x: number; y: number }> = [];
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const t = tileAtOn(s, 'earth', x, y);
      if (!t) continue;
      if (t.cityId != null) continue;
      if (t.terrain === 'water' || t.terrain === 'deep' || t.terrain === 'mountain' || t.terrain === 'void') continue;
      if (s.units.some((u) => u.hp > 0 && (u.board ?? 'earth') === 'earth' && u.x === x && u.y === y)) continue;
      pool.push({ x, y });
    }
  }
  if (pool.length === 0) return null;
  const idx = Math.min(pool.length - 1, Math.max(0, hashPick(s, 0x7d0a, pool.length)));
  return pool[idx]!;
}

/** 排下一扇死境之门出现的圈数（随机 30~40 圈后） */
function scheduleNextDoor(s: GameState, hashPick: HashPick): void {
  const now = s.round ?? 1;
  const span = DOOR_MAX_ROUNDS - DOOR_MIN_ROUNDS + 1;
  const after = DOOR_MIN_ROUNDS + Math.min(span - 1, Math.max(0, hashPick(s, 0x3a17 + now * 31, span)));
  const c = (s.custom ??= {});
  c[DOOR_NEXT_KEY] = now + after;
}

/* ───────────────────────── 传送 ───────────────────────── */

/** 把一个单位跨图搬到某处（过位移裁决 + 通知）；返回是否搬成功 */
export function teleportUnit(
  s: GameState,
  target: Unit,
  to: { board: BoardId; x: number; y: number },
  source: Unit | undefined,
  sourceAbility: string,
): boolean {
  if (target.hp <= 0) return false;
  if (askDisplaceGate({ state: s, target, source, sourceAbility, to }) === true) return false;
  target.board = to.board;
  target.x = to.x;
  target.y = to.y;
  notifyDisplaced({ state: s, target, source, sourceAbility, to });
  return true;
}

/**
 * 走到死境之门相邻格（且不是本席位）→ 传进死境随机空地。
 * 由 `onUnitStep` 调。
 */
export function tryEnterViaDoor(s: GameState, unit: Unit, api: GateApi): boolean {
  if (unit.hp <= 0) return false;
  if (isDeathGateSeat(s, unit)) return false;
  const b = boardOfUnit(unit);
  if (b !== 'earth') return false;
  const door = deathGateDoorsOf(s).find((d) => isAdjacent(d.x, d.y, unit.x, unit.y));
  if (!door) return false;
  if (!hasDeathRealm(s)) return false;
  const spot = pickRandomSpot(s, api.hashPick, 0x4e21 + unit.id.length * 7, DEATH_REALM_BOARD, false);
  if (!spot) return false;
  return teleportUnit(s, unit, { board: DEATH_REALM_BOARD, x: spot.x, y: spot.y }, unit, ABILITY_TELEPORT);
}

/**
 * 走到生门相邻格：本席位（黑色人影）→ 直接传回地球死境之门旁。
 * 非本席位 → 不自动传（走 unitActions 的两个动作）。
 */
export function tryLeaveViaSpawn(s: GameState, unit: Unit, api: GateApi): boolean {
  if (unit.hp <= 0) return false;
  if (boardOfUnit(unit) !== DEATH_REALM_BOARD) return false;
  if (!isDeathGateSeat(s, unit)) return false;
  const spawn = spawnDoorsOf(s).find((d) => isAdjacent(d.x, d.y, unit.x, unit.y));
  if (!spawn) return false;
  const door = deathGateDoorsOf(s)[0];
  if (!door) return false;
  // 地球死境之门的旁边一格（可站、没单位）
  const here = pickEarthSpot(s, api.hashPick) ?? { x: door.x, y: door.y };
  return teleportUnit(s, unit, { board: 'earth', x: here.x, y: here.y }, unit, ABILITY_TELEPORT);
}

/* ───────────────────────── 生门两个动作（unitActions / onUnitAction） ───────────────────────── */

export interface GateActionOption {
  id: string;
  label: string;
  hint?: string;
}

/** 这个单位站在哪个生门相邻格（没有 → null） */
function spawnDoorNextTo(s: GameState, u: Unit): Unit | null {
  if (boardOfUnit(u) !== DEATH_REALM_BOARD) return null;
  if (isDeathGateSeat(s, u)) return null;
  return spawnDoorsOf(s).find((d) => isAdjacent(d.x, d.y, u.x, u.y)) ?? null;
}

/** 给单位列出这两个动作（非本席位、站在生门相邻格） */
export function gateActionsFor(s: GameState, u: Unit): GateActionOption[] {
  if (!spawnDoorNextTo(s, u)) return [];
  return [
    { id: `death-gate:teleport`, label: '传送', hint: '传回地球死境之门旁' },
    { id: `death-gate:close`, label: '关闭生门', hint: '摧毁这扇生门' },
  ];
}

/** 处理 `UNIT_ACTION`：返回字符串 = 拒绝（理由）；null = 成功 */
export function handleGateAction(s: GameState, u: Unit, actionId: string, api: GateApi): string | null {
  if (!actionId.startsWith('death-gate:')) return '不认识的操作';
  const door = spawnDoorNextTo(s, u);
  if (!door) return '你不在任何生门旁边';
  if (actionId === 'death-gate:teleport') {
    const gate = deathGateDoorsOf(s)[0];
    if (!gate) return '地球上没有死境之门';
    const spot = pickEarthSpot(s, api.hashPick) ?? { x: gate.x, y: gate.y };
    teleportUnit(s, u, { board: 'earth', x: spot.x, y: spot.y }, u, ABILITY_TELEPORT);
    return null;
  }
  if (actionId === 'death-gate:close') {
    api.killUnit(s, door, u, `生门被关闭了`);
    return null;
  }
  return '不认识的操作';
}

/* ───────────────────────── 摧毁联动（onUnitKilled） ───────────────────────── */

/**
 * 死境之门被摧毁 → 删掉所有生门；生门被摧毁/关闭 → 若生门全没了 → 死境之门也消失。
 * 由 `onUnitKilled` 调。
 */
export function settleDeathGateKilled(s: GameState, victim: Unit, api: GateApi): void {
  if (s.unitTypes[victim.type]?.abilities?.includes(ABILITY_DOOR)) {
    // 死境之门被摧毁 → 所有生门随之关闭
    for (const sp of spawnDoorsOf(s)) api.killUnit(s, sp, undefined, '生门随死境之门的崩毁而关闭');
    return;
  }
  if (s.unitTypes[victim.type]?.abilities?.includes(ABILITY_SPAWN)) {
    // 生门被关闭/摧毁 → 若生门全没了 → 死境之门也消失
    if (spawnDoorsOf(s).length === 0) {
      for (const gate of deathGateDoorsOf(s)) {
        api.killUnit(s, gate, undefined, '生门全部关闭，死境之门也消失了');
      }
    }
  }
}

/* ───────────────────────── 计时（onRoundEnd） ───────────────────────── */

/**
 * 每圈结束：到圈 → 在地球生成一扇死境之门（最多同时 1 扇，已有就跳过）；
 * 若死境里完全没有黑色人影 → 随机位置补 1 只。
 */
export function settleDeathGateRound(
  s: GameState,
  round: number,
  api: GateApi,
): void {
  if (!hasDeathRealm(s)) return;
  const c = (s.custom ??= {});
  const next = typeof c[DOOR_NEXT_KEY] === 'number' ? (c[DOOR_NEXT_KEY] as number) : null;
  if (next !== null && round >= next) {
    if (deathGateDoorsOf(s).length === 0) spawnDeathGateDoor(s, api.hashPick, api);
    c[DOOR_LAST_KEY] = round;
    scheduleNextDoor(s, api.hashPick);
  }
  // 死境里完全没有黑色人影 → 补 1 只
  if (blackFiguresInRealm(s).length === 0) spawnBlackFigure(s, api);
}

/** 在死境随机空地生成一只黑色人影 */
export function spawnBlackFigure(s: GameState, api: GateApi): Unit | null {
  const spot = pickRandomSpot(s, api.hashPick, 0x9b1f + (s.round ?? 1) * 13, DEATH_REALM_BOARD, true);
  if (!spot) return null;
  const before = s.units.length;
  api.spawn(s, DEATH_GATE_SEAT, BLACK_FIGURE, spot.x, spot.y, DEATH_REALM_BOARD, 'internal', ABILITY_NEST_SETTLE);
  return s.units.length > before ? s.units[s.units.length - 1]! : null;
}

/* ───────────────────────── 巢穴结算（onTurnEnd · 死境之门席位） ───────────────────────── */

/** 死境中央 3×3 地面上的心脏掉落物（`state.drops` 里 `fromType: 'item:death-heart'`）的数量 */
export function heartsOnNest(s: GameState): number {
  const cells = nestCells(s);
  if (cells.length === 0) return 0;
  const set = new Set(cells.map((c) => `${c.x},${c.y}`));
  let n = 0;
  for (const d of s.drops ?? []) {
    if ((d.board ?? 'earth') !== DEATH_REALM_BOARD) continue;
    if (d.fromType !== `item:${HEART_ITEM}`) continue;
    const left = typeof d.left === 'number' ? d.left : 1;
    if (left <= 0) continue;
    if (set.has(`${d.x},${d.y}`)) n += left;
  }
  return n;
}

/**
 * 「死境之门」席位的 turn 末：尽可能消耗死境中央 3×3 地面上的心脏（逐颗清掉 `state.drops` 里的
 * 那些条目），每消耗一颗 → 在死境随机空地生成一只黑色人影。
 * 返回消耗的心脏数量。
 */
export function settleNestAtDeathGateTurnEnd(s: GameState, api: GateApi): number {
  if (!hasDeathRealm(s)) return 0;
  const cells = nestCells(s);
  if (cells.length === 0) return 0;
  const set = new Set(cells.map((c) => `${c.x},${c.y}`));
  const drops = s.drops ?? [];
  let consumed = 0;
  for (let i = drops.length - 1; i >= 0; i--) {
    const d = drops[i]!;
    if ((d.board ?? 'earth') !== DEATH_REALM_BOARD) continue;
    if (d.fromType !== `item:${HEART_ITEM}`) continue;
    if (!set.has(`${d.x},${d.y}`)) continue;
    consumed += typeof d.left === 'number' ? d.left : 1;
    drops.splice(i, 1);
  }
  for (let i = 0; i < consumed; i++) spawnBlackFigure(s, api);
  if (consumed > 0) api.pushLog(s, 'A', `死境中央的 ${consumed} 颗心脏化作了新的黑色人影。`, false, true); // 2027-01-02：同上
  return consumed;
}

/* 让导出被使用（避免 TS 未使用告警） */
void inNest;
void nestCenterOf;
void realmUnitsOf;
void SPAWN_MAX;
void SPAWN_MIN;
void NEST_SIZE;
void DEATH_GATE_SEAT;
void customOf;
