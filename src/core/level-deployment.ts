import { layUnitBridge, stampBuiltDeck, isBridgeDef } from './bridges.ts';
import type { MapPoint } from './fixed-maps.ts';
import type { DeployUnit, LevelDef } from './level.ts';
import { seatsOf, type GameState, type ItemInstance, type PlayerId, type Unit, type UnitTypeDef } from './types.ts';
import { itemDefOf } from './items.ts';

/** 编辑器和校验器都按实际对局的席位顺序解释人数。 */
export function levelSeats(level: LevelDef): PlayerId[] {
  return seatsOf({ config: { playerCount: level.seats?.count } });
}

/** 关卡的前两席城位在地图里，后四席城位在席位配置里。 */
export function levelCityPoints(level: LevelDef): Partial<Record<PlayerId, MapPoint[]>> {
  return { A: level.map.citiesA, B: level.map.citiesB, ...level.seats?.cities };
}

/** 编辑器点选的是阵营的成品桥。地图字符 = 仍然只表示固定桥面。 */
export function deploymentAt(def: UnitTypeDef, x: number, y: number): DeployUnit {
  return { type: def.id, x, y, ...(isBridgeDef(def) ? { built: true } : {}) };
}

/** 地图只保证 2×2 能放下。城郭扩大占地时，城的整块地基都要留在棋盘内。 */
export function clampCityInto(point: MapPoint, board: { w: number; h: number }, size: number): MapPoint {
  return {
    ...point,
    x: Math.max(0, Math.min(board.w - size, point.x)),
    y: Math.max(0, Math.min(board.h - size, point.y)),
  };
}

/** 逐城设定优先于席位，再回退到开局时代，三者都受本局扩展限制。 */
export function deployedCityEra(
  point: MapPoint,
  seatEra: number | undefined,
  startEra: number,
  ceiling: number,
): number {
  return Math.max(1, Math.min(ceiling, point.era ?? seatEra ?? startEra));
}

/**
 * 生成开局兵时还没有完整局面，只需同一套编号。部署的兵当回合可行动。
 *
 * `items`：`DeployUnit.items` 写到的物品 id 在这里变成
 * `Unit.items` 实例（`slot` 取物品定义的 slot、`uid` 用 `nextItemSeq` 发——`addItem`
 * 那套发号）。没写 `items` 就跟老样子不带东西。
 */
export function makeDeployedUnit(
  ids: Pick<GameState, 'nextUnitSeq' | 'nextItemSeq'>,
  owner: PlayerId,
  def: UnitTypeDef,
  deployment: Omit<DeployUnit, 'type'> & Pick<Unit, 'custom'>,
): Unit {
  const { x, y, aiProfile, aiAutonomy, aiGuard } = deployment;
  const unit: Unit = {
    id: `u${ids.nextUnitSeq++}`,
    type: def.id,
    owner,
    x,
    y,
    hp: def.maxHp,
    kills: 0,
    moved: false,
    acted: false,
    ...(deployment.built ? { buildLeft: 0, buildDone: 0, buildNeed: 0 } : {}),
    ...(aiProfile ? { custom: {
      ...deployment.custom, unitAiProfile: aiProfile, unitAiAutonomy: aiAutonomy,
      ...(aiGuard ? { aiHome: { x, y }, aiLeash: aiGuard.radius } : {}),
      ...(aiGuard?.patrolTo ? { aiPatrolTo: aiGuard.patrolTo } : {}),
      ...(aiGuard?.post ? { aiPost: aiGuard.post } : {}),
      ...(aiGuard?.counterTo ? { aiCounterTo: aiGuard.counterTo } : {}),
    } } : {}),
  };
  const list = deployment.items;
  if (list && list.length > 0) {
    const items: ItemInstance[] = [];
    let seq = Math.max(1, ids.nextItemSeq ?? 1);
    for (const id of list) {
      const defItem = itemDefOf(id);
      if (!defItem) continue;
      items.push({ id, uid: `i${seq++}`, slot: defItem.slot });
    }
    if (items.length > 0) {
      unit.items = items;
      ids.nextItemSeq = seq;
    }
  }
  return unit;
}

/** 成品桥保留归属和可选中的单位，同时给桥面写入耐久。普通完工结算会移除单位。 */
export function finishDeployedBridge(state: GameState, unit: Unit): void {
  layUnitBridge(state, unit);
  stampBuiltDeck(state, unit);
}
