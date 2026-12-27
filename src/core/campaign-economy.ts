import { CITY, CONFIG, supportsFortifiedRebuild } from './config.ts';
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

/** 取实际对局规则，旧矿区和分开测试的重建规则都保留原名。 */
export function campaignRuleName(c: MatchConfig): string | undefined {
  if (c.level || c.extractZoneId || c.godMode || c.examId || c.holdWinner || c.noIncome || c.freeRebuild) return;
  if (riverEconomy(c)) return '临水争夺';
  if (c.campaignV2 || c.mineContest) return '旧版矿区';
  if (c.fortifiedRebuild) return '守城反攻';
  return '经典战役';
}

/** 选规则和进对局后的说明共用。这里不从选项反推旧档。 */
export function campaignRuleDetail(c: MatchConfig): string {
  const retreat = Math.round(CITY.fortifiedRebuildHpRatio * 100);
  const base = Math.round(CITY.captureHpRatio * 100);
  const recovery = (c.campaignV2 || c.fortifiedRebuild) && supportsFortifiedRebuild(c)
    ? `原主重建恢复 ${retreat}% 耐久，其他人恢复 ${base}%。`
    : `重建恢复 ${base}% 耐久。`;
  if (riverEconomy(c))
    return `经济单位基础产金为 ${CAMPAIGN_ECONOMY_PERCENT}%，向下取整，正产出至少 1 金。经济单位和经济建筑临水产金翻倍。${recovery}`;
  if (c.campaignV2 || c.mineContest) return '保留原局矿区与驻守收益。' + recovery;
  return `产金单位临水每回合多 ${CONFIG.riverTradeBonus} 金。${recovery}`;
}
