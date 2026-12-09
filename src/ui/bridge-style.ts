/**
 * 桥梁视觉分型工具：将棋盘格上的桥梁统一区分为四类视觉形态，
 * 供斜俯视/正俯视画布、简化网格与侧栏信息卡共享同一口径：
 * - `map`：地图自带的永久地形古桥（含雾中记忆桥）
 * - `wood`：时代 1 建造木桥（`bridge`）
 * - `stone`：时代 3 建造石桥（`bridge2`）
 * - `steel`：时代 5 建造钢桥（`bridge3`）
 */

import { bridgeAt } from '../core/bridges.ts';
import type { GameState, Tile } from '../core/types.ts';

export type BridgeVisualKind = 'map' | 'wood' | 'stone' | 'steel';

function kindFromUnitType(typeId: string, state: GameState): BridgeVisualKind {
  if (typeId === 'bridge3') return 'steel';
  if (typeId === 'bridge2') return 'stone';
  if (typeId === 'bridge') return 'wood';
  const era = state.unitTypes[typeId]?.era ?? 1;
  return era >= 5 ? 'steel' : era >= 3 ? 'stone' : 'wood';
}

export function bridgeVisualKind(tile: Tile | null | undefined, state: GameState): BridgeVisualKind {
  const bridge = bridgeAt(tile);
  if (!bridge || bridge.source === 'map' || bridge.source === 'memory') return 'map';
  if (bridge.source === 'built') return kindFromUnitType(bridge.type, state);
  const unit = state.units.find((u) => u.id === bridge.unitId);
  return unit ? kindFromUnitType(unit.type, state) : 'wood';
}

/** 返回建造桥的受损比例（0 = 完好或地形桥，0~1 = 受损程度）。 */
export function bridgeDamageRatio(tile: Tile | null | undefined): number {
  const bridge = bridgeAt(tile);
  if (!bridge || bridge.source !== 'built' || bridge.maxHp <= 0) return 0;
  return Math.max(0, Math.min(1, (bridge.maxHp - bridge.hp) / bridge.maxHp));
}

/** 返回格子桥梁的展示名称（木桥 / 石桥 / 钢桥 / 地形古桥）。 */
export function bridgeDisplayName(tile: Tile | null | undefined, state: GameState): string | undefined {
  const bridge = bridgeAt(tile);
  if (!bridge) return undefined;
  if (bridge.source === 'map') return '地形古桥';
  if (bridge.source === 'memory') return '桥梁（记忆）';
  if (bridge.source === 'built') return state.unitTypes[bridge.type]?.name ?? '桥梁';
  const unit = state.units.find((u) => u.id === bridge.unitId);
  return unit ? (state.unitTypes[unit.type]?.name ?? '桥梁') : '桥梁';
}
