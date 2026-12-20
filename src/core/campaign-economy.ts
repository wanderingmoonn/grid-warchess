import { supportsFortifiedRebuild } from './config.ts';
import type { MatchConfig, UnitTypeDef } from './types.ts';

export const CAMPAIGN_ECONOMY_PERCENT = 75;

export function supportsCampaignV2(c: MatchConfig): boolean {
  return supportsFortifiedRebuild(c) && (c.playerCount ?? 2) === 2;
}

export function riverEconomy(c: MatchConfig): boolean {
  return !!c.campaignV2 && c.campaignEconomy !== 'mines';
}

/** 新局先折算基础产金再算临水；旧矿区对局仍在扩展修正后减半。 */
export function campaignEconomyGold(config: MatchConfig, def: UnitTypeDef, gold: number): number {
  if (!config.campaignV2 || def.category !== 'economy' || gold <= 0) return gold;
  const percent = riverEconomy(config) ? CAMPAIGN_ECONOMY_PERCENT : 50;
  return Math.max(1, Math.floor(gold * percent / 100));
}
