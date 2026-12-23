/**
 * 增殖蜡像的三个能力定义。
 *
 *   · 「增殖」（wax-proliferate）：每 3 个自己方回合，在相邻格复制一只自己；
 *   · 「同化」（wax-assimilate）：被造成伤害（破防 = 实际扣血）的非建筑单位被贴上「蜡像化」
 *     （信息深度 99）；「蜡像化」到期造成最大生命 101% 的无视护甲伤害，因此死亡就原地变蜡像；
 *   · 「熔甲」（wax-melt-armor）：被攻击到的单位不论是否破防都获得 1 层「蜡化」（护甲减半，叠层重置时长）。
 *
 * 增殖 / 同化 不挂能力钩子，效果走收容包的 `onTurnStart` / `onUnitDamaged` 钩子；
 * 熔甲挂在自己能力的 `onStrike` 上（不论是否破防都要叠层）。
 */
import type { AbilityDef } from '../../abilities.ts';
import { STRIKE_STAGE } from '../../ability-hooks.ts';
import { killGate } from '../common/info-depth.ts';
import { WAX, WAX_PROLIFERATE, WAX_ASSIMILATE, WAX_ASSIMILATE_DEPTH, WAX_MELT_ARMOR, WAX_WARD, WAX_WARD_DEPTH } from './data.ts';
import { aliveWaxCount } from './ward.ts';
import { meltArmorOnStrike } from './waxing.ts';

/** 增殖蜡像的能力定义 */
export const WAX_ABILITIES: AbilityDef[] = [
  {
    id: WAX_PROLIFERATE,
    name: '增殖',
    summary: '每 3 个自己方回合，在相邻的一个空格复制一只满血的增殖蜡像（新蜡像从 0 开始计）。',
    group: 'support',
  },
  {
    id: WAX_ASSIMILATE,
    name: '同化',
    summary: '被造成伤害并破防（实际扣了血）的非建筑单位获得「蜡像化」：1 回合后受到最大生命 101% 的无视护甲伤害，若因此死亡则原地变成一只新的增殖蜡像。',
    group: 'attack',
    /* 信息深度 99：比普通强，但弱于所有其他收容物（雕像状态抗性 100 挡得住） */
    infoDepth: WAX_ASSIMILATE_DEPTH,
  },
  {
    id: WAX_MELT_ARMOR,
    name: '熔甲',
    summary: '被攻击到的单位不论是否破防都获得 1 层「蜡化」：护甲减半，持续 3 回合；再次命中叠层并重置时长（多层叠乘：护甲 × 0.5^n）。',
    group: 'attack',
    /* 信息深度 200（2026-12-19 用户定）：压过雕像「状态抗性」（100），蜡化能贴上雕像 */
    infoDepth: 200,
    hooks: {
      onStrike: [
        {
          stage: STRIKE_STAGE.afterDamage,
          apply: (c) => meltArmorOnStrike(c),
        },
      ],
    },
  },
  {
    id: WAX_WARD,
    name: '锁血',
    summary: '全场同类蜡像只剩 1 只时，它进入无敌状态（挨打血量不变）。',
    group: 'defense',
    /* 信息深度 200（同熔甲）：比献祭池即死（1）深 → 挡得住即死 */
    infoDepth: WAX_WARD_DEPTH,
    hooks: {
      /*
       * 「死亡前」裁决（2026-12-22）：只有在**锁血此刻真的生效**时才挡——
       * 全场同类只剩 1 只。两只蜡像都在场时锁血没生效，献祭池照吞。
       */
      diffKill: (c) => {
        if (c.victim.type !== WAX) return undefined;
        if (aliveWaxCount(c.state) !== 1) return undefined;
        return killGate(c, WAX_WARD_DEPTH);
      },
    },
  },
];
