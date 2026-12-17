/**
 * 恐怖老人的能力定义（T0，2026-12-17）。
 *
 * 超感知来自 `../common/abilities/super-sense.ts`（包内共用），不在这里定义。
 * 这里只放恐怖老人专属的五个能力；行为分别挂在：
 *   · 穿墙 `elder-phase`：能力 hooks（passThrough + moveCost）——T1
 *   · 衰朽 `elder-decay`：onStrike 能力钩子——T2
 *   · 捕猎 `elder-hunt`：AI / 主动——T3
 *   · 复苏 `elder-revive`：onDeath 能力钩子——T5
 *   · 回归 `elder-return`：AI——T5
 */
import type { AbilityDef } from '../../abilities.ts';
import { ELDER_PHASE, ELDER_DECAY, ELDER_HUNT, ELDER_REVIVE, ELDER_RETURN } from './data.ts';
import { STRIKE_STAGE } from '../../ability-hooks.ts';
import { elderPhaseMoveCost } from './phase.ts';
import { applyDecay } from './decay.ts';

export const ELDER_ABILITIES: AbilityDef[] = [
  {
    id: ELDER_PHASE,
    name: '穿墙',
    summary: '可以穿过敌军，也能通过所有陆地地形（山、河照走，移动消耗都是 1）。',
    group: 'move',
    hooks: {
      passThrough: true,
      terrainPhase: true,
      moveCost: elderPhaseMoveCost,
    },
  },
  {
    id: ELDER_DECAY,
    name: '衰朽',
    summary: '被攻击到的目标获得「衰朽」：持续 10 回合，每回合受到等于最大生命 10% 的物理伤害（走护甲）；被命中再加 10 回合。',
    group: 'attack',
    hooks: {
      onStrike: [
        {
          stage: STRIKE_STAGE.afterDamage,
          apply: (c) => {
            if (c.self.type !== 'horror-elder') return;
            if (!c.target || c.target.hp <= 0) return;
            applyDecay(c.state, c.target);
          },
        },
      ],
    },
  },
  {
    id: ELDER_HUNT,
    name: '捕猎',
    summary: '主动技能（半径 2、残血阈值 50%、不分敌我、冷却 3 回合）：把附近残血单位拖进口袋次元。',
    group: 'support',
  },
  {
    id: ELDER_REVIVE,
    name: '复苏',
    summary: '被杀死时，在口袋次元里满血复活。',
    group: 'defense',
  },
  {
    id: ELDER_RETURN,
    name: '回归',
    summary: '在口袋次元里没有敌人的时候，回归地球上的任意一个陆地格子。',
    group: 'move',
  },
];
