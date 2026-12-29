import { boardIdOf, boardIds, boardOf, EARTH, hasBoard, idxOn, setBoardTile, type BoardGrid } from './board.ts';
import { tileAtOn } from './query.ts';
import { hidesTerrainInFog } from './blackout.ts';
import { neutralFacilities } from './city.ts';
import { memoByState, memoTable } from './memo.ts';
import { underConstruction } from './query.ts';
import { hasAbility } from './abilities.ts';
import { seatsOf, type BoardId, type BridgeFacility, type BuiltBridge, type CombatAction, type GameState, type Terrain, type Tile, type Unit, type UnitTypeDef } from './types.ts';

/** 从当前棋盘或玩家视图查完工后的桥面。 */
export function bridgeAt(tile: Tile | null | undefined): BridgeFacility | undefined {
  return tile?.bridge;
}

/**
 * 2026-12-29 能力化：这个兵种是不是桥（挂了能力 `bridge`）。
 * 以前读 `def.bridges` 字段（66 处），统一改走这里。
 */
export function isBridgeDef(def: UnitTypeDef | undefined | null): boolean {
  return !!def && hasAbility(def, 'bridge');
}

export function bridgePositions(s: GameState, board = EARTH): { x: number; y: number; bridge: BridgeFacility }[] {
  const grid = boardOf(s, board);
  const collect = () => {
    const positions: { x: number; y: number; bridge: BridgeFacility }[] = [];
    for (let i = 0; i < grid.tiles.length; i++) {
      const bridge = grid.tiles[i]?.bridge;
      if (bridge) positions.push({ x: i % grid.w, y: Math.floor(i / grid.w), bridge });
    }
    return positions;
  };
  const memo = memoTable<ReturnType<typeof collect>>('bridge-positions');
  return memo ? memoByState(memo, grid.tiles, collect) : collect();
}

/** 桥梁建筑本身不占用完工桥面的通行位置。 */
export function bridgeSupportedBy(tile: Tile | null | undefined, unit: Unit): boolean {
  const bridge = bridgeAt(tile);
  return bridge?.source === 'unit' && bridge.unitId === unit.id;
}

/** 给陆路和绘图使用的表面地形。水路直接读取 Tile.terrain。 */
export function surfaceTerrain(tile: Tile): Terrain;
export function surfaceTerrain(tile: Tile | null | undefined): Terrain | undefined;
export function surfaceTerrain(tile: Tile | null | undefined): Terrain | undefined {
  return bridgeAt(tile) ? 'bridge' : tile?.terrain;
}

/** 落点预检和实际铺桥使用同一个河床条件，已有桥面不可覆盖。 */
export function canLayBridgeDeck(def: UnitTypeDef, tile: Pick<Tile, 'terrain' | 'bridge'>): boolean {
  return !!isBridgeDef(def) && !tile.bridge && !!def.buildOn?.includes(tile.terrain);
}

export function layUnitBridge(s: GameState, unit: Unit): void {
  const def = s.unitTypes[unit.type];
  const id = boardIdOf(unit);
  if (!isBridgeDef(def) || unit.hp <= 0 || underConstruction(unit) || !hasBoard(s, id)) return;
  const tile = tileAtOn(s, id, unit.x, unit.y);
  if (!tile || !canLayBridgeDeck(def, tile)) return;
  setBoardTile(boardOf(s, id), idxOn(s, id, unit.x, unit.y), { ...tile, bridge: { source: 'unit', unitId: unit.id } });
}

/**
 * 把"这格上有一座单位撑着的桥"升级成**带耐久的可攻击形态**，但**不删单位**。
 *
 * ── 为什么需要它（2026-12-07，用户定的）─────────────────────────────
 *
 * 用户原话：「……也可以走建造流程造某一个阵营的单位桥，这个单位桥会附带把
 * 脚下的格子变成地形桥，但是此时这种桥是能拆的。现在的状态就是造出一种
 * 能拆的地形桥，和玩家习惯不同，需要改。」
 *
 * 引擎里桥有两种数据形态，差别很关键：
 *
 *   | `source` | 由谁产生 | 能被攻击吗 | 单位还在吗 |
 *   |---|---|---|---|
 *   | `'unit'`  | `layUnitBridge`（工兵架桥、**开局摆桥**） | **不能** | 在 |
 *   | `'built'` | `settleCompletedBridges`（完工落定） | **能** | 不在了 |
 *
 * 以前开局摆桥走的是 `settleCompletedBridges`，于是桥变成"一格贴着标签的水"：
 * 单位没了，棋盘上**看不见一枚桥**，玩家只知道那格有个隐形血条。
 * 而玩家习惯的桥是"那儿站着一座桥，我能点它、打它"。
 *
 * 这个函数把两者拼起来：**格子记成 `built`（能打），单位留着（看得见）**。
 *
 * ⚠️ 它**不**调 `settleCompletedBridges`——那一句就是"单位消失"的来源。
 */
export function stampBuiltDeck(s: GameState, unit: Unit): void {
  const def = s.unitTypes[unit.type];
  const board = boardIdOf(unit);
  if (!isBridgeDef(def) || unit.hp <= 0 || !hasBoard(s, board)) return;
  const tile = tileAtOn(s, board, unit.x, unit.y);
  /* 只在**这座单位撑着的桥面**上写：别人的桥、地图桥都不许覆盖 */
  if (!tile || tile.bridge?.source !== 'unit' || tile.bridge.unitId !== unit.id) return;
  setBoardTile(boardOf(s, board), idxOn(s, board, unit.x, unit.y), {
    ...tile,
    bridge: {
      source: 'built', id: unit.id, type: unit.type, hp: unit.hp,
      maxHp: def.maxHp + (unit.maxHpBonus ?? 0), armor: def.armor + (unit.armorBonus ?? 0),
    },
  });
}

export function removeUnitBridge(s: GameState, unit: Unit): void {
  const id = boardIdOf(unit);
  if (!hasBoard(s, id)) return;
  const tile = tileAtOn(s, id, unit.x, unit.y);
  /*
   * ── 两种 `source` 都要认（2026-12-07）──────────────────────────
   *
   *   · `'unit'`  —— `layUnitBridge` 刚铺上去的样子，字段是 **`unitId`**；
   *   · `'built'` —— 完工落定 / `stampBuiltDeck` 升过级的，字段是 **`id`**。
   *
   * **这两个字段名不一样**，只看一个就会漏（我第一次就踩了：
   * 找 `unitId`，可 `built` 记录里叫 `id`，于是永远不匹配，
   * 拆除自己的桥之后桥面还在，人能照样过河）。
   */
  const b = tile?.bridge;
  if (!b) return;
  const ownerId = b.source === 'unit' ? b.unitId : b.source === 'built' ? b.id : undefined;
  if (ownerId !== unit.id) return;
  const next = { ...tile };
  delete next.bridge;
  setBoardTile(boardOf(s, id), idxOn(s, id, unit.x, unit.y), next);
}

/** 工地完工后只有一份桥面记录。原建造者得到桥面的视野记忆。 */
export function settleCompletedBridges(s: GameState): Set<string> {
  const settled = new Set<string>();
  if (!neutralFacilities(s.config)) return settled;
  for (const unit of s.units) {
    const def = s.unitTypes[unit.type];
    if (!isBridgeDef(def) || unit.hp <= 0 || underConstruction(unit)) continue;
    const board = boardIdOf(unit);
    if (!hasBoard(s, board)) continue;
    const tile = tileAtOn(s, board, unit.x, unit.y);
    if (!tile || !bridgeSupportedBy(tile, unit)) continue;
    const i = idxOn(s, board, unit.x, unit.y);
    const bridge: BuiltBridge = {
      source: 'built', id: unit.id, type: unit.type, hp: unit.hp,
      maxHp: def.maxHp + (unit.maxHpBonus ?? 0), armor: def.armor + (unit.armorBonus ?? 0),
    };
    setBoardTile(boardOf(s, board), i, { ...tile, bridge });
    const memory = s.memory[unit.owner];
    if (memory) ((memory.bridgesByBoard ??= {})[board] ??= {})[i] = true;
    settled.add(unit.id);
  }
  if (settled.size) {
    s.units = s.units.filter((unit) => !settled.has(unit.id));
    for (const memory of Object.values(s.memory)) {
      memory.known = memory.known.filter((entry) => !settled.has(entry.id));
    }
  }
  return settled;
}

/** 中立目标的战斗投影只存在于本次瞄准和扣血。 */
export function bridgeCombatTarget(s: GameState, attacker: Unit, action: CombatAction): { bridge: BuiltBridge; target: Unit } | undefined {
  if (action.type !== 'ATTACK' || action.x === undefined || action.y === undefined) return;
  const { x, y } = action;
  if (!hasBoard(s, boardIdOf(attacker))) return;
  const bridge = bridgeAt(tileAtOn(s, boardIdOf(attacker), x, y));
  if (bridge?.source !== 'built' || bridge.id !== action.targetId || !isBridgeDef(s.unitTypes[bridge.type])) return;
  return { bridge, target: {
    type: bridge.type, owner: attacker.owner, x, y, board: attacker.board, id: bridge.id,
    hp: bridge.hp, armorBonus: bridge.armor - s.unitTypes[bridge.type].armor,
    moved: false, acted: true, kills: 0,
  } };
}

type LegacyBridgeGrid = BoardGrid & { mapBridges?: number[]; bridgeDeck?: Record<number, Terrain> };

/** 地图导入、存档和旧联机房间共用的原地迁移。 */
export function migrateBridges(s: GameState): GameState {
  if (s.bridgeFormat === 1) {
    settleCompletedBridges(s);
    return s;
  }

  const constructed = new Map<BoardId, Map<number, Unit>>();
  for (const u of s.units) {
    const id = boardIdOf(u);
    if (!hasBoard(s, id) || !isBridgeDef(s.unitTypes[u.type]) || u.hp <= 0 || underConstruction(u)) continue;
    let cells = constructed.get(id);
    if (!cells) {
      cells = new Map();
      constructed.set(id, cells);
    }
    cells.set(idxOn(s, id, u.x, u.y), u);
  }

  for (const id of boardIds(s)) {
    const board: LegacyBridgeGrid = boardOf(s, id);
    const statics = board.mapBridges ? new Set(board.mapBridges) : undefined;
    const built = constructed.get(id);
    const publicBridges: Record<number, true> = {};
    for (let i = 0; i < board.tiles.length; i++) {
      const tile = board.tiles[i];
      if (tile?.terrain !== 'bridge') continue;
      const unit = built?.get(i);
      const recorded = unit?.custom?.deckFrom;
      const bed = board.bridgeDeck?.[i] ?? (typeof recorded === 'string' ? recorded as Terrain : 'water');
      const next: Tile = { ...tile, terrain: bed === 'bridge' ? 'water' : bed };
      if (unit) next.bridge = { source: 'unit', unitId: unit.id };
      else if (!statics || statics.has(i)) {
        next.bridge = { source: 'map' };
        publicBridges[i] = true;
      }
      setBoardTile(board, i, next);
    }
    delete board.bridgeDeck;
    delete board.mapBridges;

    for (const p of seatsOf(s)) {
      const mem = s.memory[p];
      if (!mem) continue;
      const bridges = { ...(hidesTerrainInFog(s.config.expansionIds) ? {} : publicBridges), ...mem.bridgesByBoard?.[id] };
      for (const old of [mem.tilesByBoard?.[id], ...(id === EARTH ? [mem.tiles] : [])]) {
        for (const [i, terrain] of Object.entries(old ?? {})) {
          if (terrain !== 'bridge' || !old) continue;
          old[Number(i)] = 'water';
          bridges[Number(i)] = true;
        }
      }
      if (Object.keys(bridges).length > 0) (mem.bridgesByBoard ??= {})[id] = bridges;
    }
    for (const unit of built?.values() ?? []) layUnitBridge(s, unit);
  }
  for (const u of s.units) {
    if (u.custom) delete u.custom.deckFrom;
  }
  s.bridgeFormat = 1;
  settleCompletedBridges(s);
  return s;
}
