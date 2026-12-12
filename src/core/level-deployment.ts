import { layUnitBridge, stampBuiltDeck } from './bridges.ts';
import type { MapPoint } from './fixed-maps.ts';
import type { DeployUnit } from './level.ts';
import type { GameState, PlayerId, Unit, UnitTypeDef } from './types.ts';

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

/** 生成开局兵时还没有完整局面，只需同一套编号。部署的兵当回合可行动。 */
export function makeDeployedUnit(
  ids: Pick<GameState, 'nextUnitSeq'>,
  owner: PlayerId,
  def: UnitTypeDef,
  deployment: Omit<DeployUnit, 'type'> & Pick<Unit, 'custom'>,
): Unit {
  const { x, y, aiProfile, aiAutonomy } = deployment;
  return {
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
    ...(aiProfile
      ? { custom: { ...deployment.custom, unitAiProfile: aiProfile, unitAiAutonomy: aiAutonomy } }
      : {}),
  };
}

/** 成品桥保留归属和可选中的单位，同时给桥面写入耐久。普通完工结算会移除单位。 */
export function finishDeployedBridge(state: GameState, unit: Unit): void {
  layUnitBridge(state, unit);
  stampBuiltDeck(state, unit);
}
