import type { Expansion } from '../expansions.ts';
import { gateGoal } from './ai.ts';
import { forgetSouls, onUnitAction, recordFallen, recordSoul, unitActions } from './actions.ts';
import {
  ASCEND, ASCENDED, ASCEND_NEED, ASCEND_PRICE, ALTAR_RATE, BLESSED, CONFUSION,
  GATE, GATE_ABILITIES, GATE_UNITS, ODIN_TRUE_PERCENT, SEND, SEND_CAP, SEND_RADIUS, SUMMON, TEMPLE, TREASURY,
  URIEL_RANGE_BONUS, ASCEND_RULE, ascensionGain, ascensionPoints, signOf,
} from './data.ts';
import { onTurnEnd, onTurnStart, statuses, stopRites, syncAuras, syncBalance } from './effects.ts';
import {
  attachTemples, checkTreasury, chimeraBoostCount, chimeraBoosted, countProduction, covers, divine, doubleYield,
  faith, ordinary, owns, productionBlocked, requiredFaith, slotSummary, titleOf, treasuryIncome,
} from './faith.ts';
import './skills.ts';

export const GATE_OF_THE_GODS: Expansion = {
  id: GATE,
  name: '诸神之门',
  scale: 'large',
  blurb: '修建神殿，选择一位改变战场的神明。',
  summary: '神像、神殿与牧师提供信仰。达标后可花金币请神，也可献祭信仰来源让原兵登神。每方一个神位，送回己神后下轮可更换。',
  abilities: GATE_ABILITIES,
  units: GATE_UNITS,
  aiGoals: [gateGoal],
  statuses,
  manualColumns: [{
    label: '信仰门槛', after: 'vision', cls: 'num',
    cell: d => String(requiredFaith(d) || ''),
  }],
  manualNotes: [
    '建造者修神像与神殿，城市或神殿训练祈祷牧师。只计算在场的牧师和完工设施，供奉减少不驱逐已经在场的神。',
    `请神台按神的基础生命每点 ${ALTAR_RATE} 金收费。登神台可令台上或相邻的己方部队登神。两者共用唯一神位。`,
    `登神前需 ${ASCEND_NEED} 信仰。先选原兵，再从全场任选一个或多个己方神殿、神像或祈祷牧师。确认后支付 ${ASCEND_PRICE} 金并摧毁所选来源，不返金、不能复生。原兵保留技能并飞行。${ASCEND_RULE}重建来源不会撤回强化。`,
    `送神台按剩余生命每点 1 金送神，最高 ${SEND_CAP} 金。只可选 ${SEND_RADIUS} 格内可见的敌神或本方的神，主动送回后下个己方回合才能换神。`,
    '所有神术都不消耗信仰。亡者仅保留本轮和上一轮的记录，复生不复制装备或乘员。神明不会进入复活名单。',
  ],
  hooks: {
    onRuleEnabled: ({ state }) => attachTemples(state),
    onRuleDisabled: stopRites,
    buildProblem: checkTreasury,
    produceBlocked: productionBlocked,
    modifyYieldPost: ({ state, unit, yields, inAttackRange }) =>
      chimeraBoosted(state, unit, inAttackRange) ? doubleYield(yields) : yields,
    onProduced: countProduction,
    unitActions, onUnitAction,
    onUnitKilled: recordSoul,
    recordFallen,
    redactUnit: ({ unit }) => forgetSouls(unit),
    onTurnStart, onTurnEnd,
    modifyIncome: ({ state, player, income }) => income + treasuryIncome(state, player),
    afterAction: syncAuras,
    onUnitStep: ({ state, unit, toX, toY, api }) => {
      if (unit.x === toX && unit.y === toY) syncBalance(state, api);
    },
    onUnitSpawned: ({ state, unit, api }) => {
      if (owns(state, unit, signOf('vishnu'))) syncBalance(state, api);
    },
    disbandProblem: ({ state, unit }) => divine(state, unit) ? '请在送神台送回己神' : null,
    canCommand: ({ unit }) => unit.status?.[CONFUSION] ? '混乱中，本轮不能行动' : null,
    canCastSkill: ({ unit }) => unit.status?.[CONFUSION] ? '混乱中，本轮不能施技' : null,
    rejectEffect: ({ state, target, source, kind }) =>
      (kind === 'spawn' && (divine(state, target) || (!!source && divine(state, source)))) ||
      (kind === 'mind' && divine(state, target)) ||
      (!!source && owns(state, target, SEND) && divine(state, source)),
    onBeforeLoseHp: ({ state, amount, source, victim }) =>
      source && owns(state, victim, SEND) && divine(state, source) ? amount : 0,
    modifyMove: ({ unit, move }) => {
      const points = ascensionPoints(unit);
      return points && move > 0 ? move + ascensionGain(points).move : move;
    },
    modifyRange: ({ state: s, unit, range }) => {
      const points = ascensionPoints(unit);
      if (points) return Math.max(1, range) + ascensionGain(points).range;
      return range > 0 && ordinary(s, unit) && s.unitTypes[unit.type]!.atk > 0 && covers(s, 'uriel', unit) ? range + URIEL_RANGE_BONUS : range;
    },
    modifyAttacks: ({ state: s, unit, attacks }) =>
      attacks > 0 && ordinary(s, unit) && s.unitTypes[unit.type]!.atk > 0 && covers(s, 'nuada', unit) ? attacks + 1 : attacks,
    // 单位余波在引擎扣甲前抵消这次护甲，再按统一的溅射比例结算，保留溅射免疫。
    modifyDamage: ({ state: s, attacker, damage, armor, splash }) =>
      splash && owns(s, attacker, signOf('odin')) ? damage + armor : damage,
    extraTrueDamage: ({ state: s, attacker, defender, damage, isCounter, splash }) => {
      if (owns(s, defender, SEND) && divine(s, attacker)) return 0;
      if (isCounter || splash || !owns(s, attacker, signOf('odin'))) return damage;
      const hp = s.unitTypes[defender.type]?.maxHp ?? 0;
      return damage + Math.floor(hp * ODIN_TRUE_PERCENT / 100);
    },
    interceptDeath: ({ state: s, victim: u }) => {
      if (!ordinary(s, u) || u.custom?.[BLESSED] || !covers(s, 'nephthys', u)) return false;
      (u.custom ??= {})[BLESSED] = true;
      return { block: true, reviveFraction: 1 };
    },
    unitDisplayName: ({ state, unit }) => owns(state, unit, ASCENDED) ? titleOf(state, unit) : undefined,
    topbarBadges: ({ state, viewer = state.current }) => [{
      id: GATE, text: '信仰 ' + faith(state, viewer) + ' · ' + slotSummary(state, viewer),
      hint: '神像 +2，神殿 +5，祈祷牧师 +0.5。信仰只作门槛，登神时摧毁所选信仰来源。每方一个神位。',
    }],
    getUnitPanelLines: ({ state: s, unit, viewer, inAttackRange }) => {
      if (!unit) return [];
      const lines: string[] = [];
      const points = ascensionPoints(unit);
      if (points) {
        const gain = ascensionGain(points);
        lines.push(`献祭 ${points} 信仰 · 生命 +${gain.hp} 攻击 +${gain.atk} 移动 +${gain.move} 射程 +${gain.range}`);
      }
      if (unit.custom?.[BLESSED]) lines.push('覆翼已使用');
      if (viewer !== undefined && viewer !== unit.owner) return lines;
      if (chimeraBoosted(s, unit, inAttackRange)) lines.push('三相之力加成：生产效率翻倍（已计入收入）');
      if (owns(s, unit, SUMMON) || owns(s, unit, ASCEND) || owns(s, unit, TEMPLE)) {
        lines.push('信仰 ' + faith(s, unit.owner) + ' · ' + slotSummary(s, unit.owner) + ' · 信仰不扣除');
      }
      if (owns(s, unit, ASCEND)) lines.push('先选台上或相邻己方原兵，再选献祭对象 · 需 ' + ASCEND_NEED + ' 信仰 · ' + ASCEND_PRICE + ' 金');
      if (owns(s, unit, SEND)) lines.push(`送走 ${SEND_RADIUS} 格内可见敌神或送回己神。主动送回后下轮可换神。`);
      if (owns(s, unit, TREASURY)) lines.push('本方金银台合计每轮 +' + treasuryIncome(s, unit.owner) + ' 金，已计入收入。');
      if (owns(s, unit, signOf('chimera'))) {
        const boosted = chimeraBoostCount(s, unit, inAttackRange);
        lines.push(boosted > 0 ? `三相之力：当前使攻击范围内 ${boosted} 个己方生产单位产出翻倍` : '三相之力：攻击范围内的己方生产单位产出翻倍');
      }
      if (divine(s, unit)) lines.push('已占用神位。可经送神台付金送回。');
      return lines;
    },
  },
};
