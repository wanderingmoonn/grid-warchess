import { campaignRuleName } from './campaign-economy.ts';
import type { GameState } from './types.ts';

/** 轮次和行动方取同一帧。多人局有跳过的席位，不能用累计行动序号反推。 */
export function campaignTime(s: GameState): string | undefined {
  if (!Number.isSafeInteger(s.round) || !campaignRuleName(s.config)) return;
  return `第 ${s.round} 轮 · ${s.players[s.current]?.name ?? s.current}`;
}
