import type { GameState } from '../core/types.ts';
import type { CombatForecast } from './combat-feedback.ts';

export interface BoardOperationState {
  pendingSkill: { unitId: string; skillId: string; targeting: 'point' | 'direction'; input?: string } | null;
  pendingDevice: { unitId: string; deviceId: string } | null;
  buildPlan: { unitId: string; type: string } | null;
  spawnPlan: { cityId?: string; campId?: string; type: string; cells: number[] } | null;
  loadPlan: string | null;
  /**
   * 等待选落点的"卸谁"（2026-12-02）。
   *
   * 原来只是一个字符串（载具 id），所以点下去只能卸 `cargo[0]`——
   * 多货舱的船（渡船、航母、空间站舱口）玩家没法选先卸谁。
   * 现在把"卸哪一个"一起带上：面板上每个乘客一个按钮。
   */
  unloadPlan: { unitId: string; cargoId: string } | null;
  /** 预览过的技能落点，避免同一格反复计算。 */
  skillAimKey: string;
  /** 强制模式持续到玩家切换或清空选择。 */
  forceMode: 'move' | 'attack' | null;
  combatAim: { forecast: CombatForecast; source: GameState; sourceFog: boolean; sourceBoard: string; pinned: boolean } | null;
  combatInspectMode: boolean;
  /** 连点同格时轮换查看重叠棋子。 */
  pickState: { key: number; ids: string[]; index: number } | null;
}

export function createBoardOperation(): BoardOperationState {
  return {
    pendingSkill: null,
    pendingDevice: null,
    buildPlan: null,
    spawnPlan: null,
    loadPlan: null,
    unloadPlan: null,
    skillAimKey: '',
    forceMode: null,
    combatAim: null,
    combatInspectMode: false,
    pickState: null,
  };
}

/** 切图或清空选择时，结束依赖原位置和原选中对象的等待操作。 */
export function clearBoardTargeting(operation: BoardOperationState): void {
  operation.pendingSkill = null;
  operation.pendingDevice = null;
  operation.buildPlan = null;
  operation.spawnPlan = null;
  operation.loadPlan = null;
  operation.unloadPlan = null;
  operation.skillAimKey = '';
}
