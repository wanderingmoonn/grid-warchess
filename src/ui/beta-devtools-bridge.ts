import type { PlayerId, ResourceId } from '../core/types.ts';
import type { LayerId, WorldId } from '../roguelike/types.ts';

export interface MainBetaSelectedUnit {
  id: string;
  name: string;
  owner: PlayerId;
  hp: number;
  maxHp: number;
  underConstruction: boolean;
  isCultivator: boolean;
  rank: number;
  isArmor: boolean;
}

export interface MainBetaSnapshot {
  turn: number;
  round: number;
  current: PlayerId;
  me: PlayerId | null;
  winner: PlayerId | 'draw' | null;
  fog: boolean;
  gold: number;
  resources: Array<{ id: ResourceId; name: string; value: number }>;
  selectedUnit: MainBetaSelectedUnit | null;
  ownCityMaxEra: number;
  eraCeiling: number;
  onlineRoom: boolean;
  replay: boolean;
  aiFrozen: boolean;
  expeditionStage: boolean;
  chestsLeft: number;
  evacReady: boolean;
  evacReason: string;
  titleVisible: boolean;
  expeditionBaseOpen: boolean;
}

export interface MainBetaBridge {
  snapshot(): MainBetaSnapshot;
  addGold(delta: number): string;
  setGold(value: number): string;
  addAllResources(delta: number): string;
  skipEnemyTurn(): string;
  setAiFrozen(on: boolean): string;
  refreshAllOwnUnits(): string;
  toggleFog(): string;
  setOwnCitiesEra(era: number): string;
  modifySelectedUnit(
    action: 'heal' | 'onehp' | 'finish-build' | 'reset-armor' | 'set-rank',
    rank?: number,
  ): string;
  forceOutcome(outcome: 'win' | 'lose'): string;
  expeditionUnlockEvac(): string;
  expeditionCollectAllChests(): string;
  expeditionEvacNow(): string;
  openRogue2(): void;
  refreshAfterProgressChange(): void;
}

export interface Rogue2BattleBetaHooks {
  snapshot(): { turn: number; current: PlayerId; aiFrozen: boolean };
  skipEnemyTurn(): string;
  setAiFrozen(on: boolean): string;
  refreshOwnUnits(): string;
  healOwnUnits(): string;
  weakenEnemies(): string;
  instantWin(): string;
}

export interface Rogue2BetaSnapshot {
  inRun: boolean;
  inBattle: boolean;
  layer: LayerId;
  step: number;
  stepsPerLayer: number;
  gold: number;
  clock: number;
  world: WorldId;
  worldLocked: WorldId | null;
  autoWin: boolean;
  aiFrozen: boolean;
  armyCount: number;
  relicCount: number;
  battleTurn?: number;
  battleCurrent?: PlayerId;
}

export interface Rogue2BetaBridge {
  snapshot(): Rogue2BetaSnapshot;
  addGold(delta: number): string;
  setGold(value: number): string;
  setAutoWin(on: boolean): string;
  jumpTo(layer: LayerId, step: number): string;
  setWorld(world: WorldId): string;
  addRelic(relicId: string): string;
  addUnit(typeId: string, count?: number): string;
  promoteArmy(): string;
  battleSkipEnemyTurn(): string;
  battleSetAiFrozen(on: boolean): string;
  battleRefreshOwnUnits(): string;
  battleHealOwnUnits(): string;
  battleWeakenEnemies(): string;
  battleInstantWin(): string;
}

let mainBridge: MainBetaBridge | null = null;
let rogue2Bridge: Rogue2BetaBridge | null = null;
const listeners = new Set<() => void>();

export function registerMainBetaBridge(bridge: MainBetaBridge | null): void {
  mainBridge = bridge;
  notifyBetaDevtools();
}

export function registerRogue2BetaBridge(bridge: Rogue2BetaBridge | null): void {
  rogue2Bridge = bridge;
  notifyBetaDevtools();
}

export function getMainBetaBridge(): MainBetaBridge | null {
  return mainBridge;
}

export function getRogue2BetaBridge(): Rogue2BetaBridge | null {
  return rogue2Bridge;
}

export function onBetaDevtoolsUpdate(fn: () => void): () => void {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

export function notifyBetaDevtools(): void {
  for (const fn of listeners) {
    try {
      fn();
    } catch {
      /* 调试视图刷新异常不影响主循环 */
    }
  }
}
