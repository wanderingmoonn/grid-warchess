/**
 * 瘦长鬼影的能力定义（2026-12-19）。
 *
 *   · 「注视·记恨」（slender-gaze）——被任何敌对单位的实际视野罩住 → 记住那个单位
 *     （效果在 `gaze.ts` 的 `slenderWatchersOf` + `hooks.ts` 的 onTurnStart 记名单）；
 *   · 「步影随形」（slender-stride）——移动力按离目标距离加成（`hooks.ts` 的 modifyMove）；
 *     穿所有陆地地形 + 穿敌军（`passThrough` + `terrainPhase` + `moveCost`）；
 *   · 「不死之身」（slender-immortal）——锁血：永远一直锁、任何掉血都免掉；信息深度 1000；
 *   · 「踱步」（slender-pace）——没有目标时在相邻 2 格来回挪（`ai.ts`）；
 *   · 「愈杀愈强」（slender-escalate）——对同一目标每次基础攻击力翻倍，换目标清零（`hooks.ts` 的 modifyStatAtk）；
 *   · 「无视」（slender-ignore）——打了很久不掉血的目标进「无视」名单（`targets.ts` 的 `custom['slender:ignore']`）。
 */
import type { AbilityDef } from '../../abilities.ts';
import {
  SLENDER_GAZE,
  SLENDER_STRIDE,
  SLENDER_IMMORTAL,
  SLENDER_PACE,
  SLENDER_ESCALATE,
  SLENDER_IGNORE,
  SLENDER_IMMORTAL_DEPTH,
} from './data.ts';
import type { MoveCostCtx } from '../../ability-hooks.ts';
import { STRIKE_STAGE } from '../../ability-hooks.ts';
import { recordStrikeOnSlender } from './targets.ts';
import { SLENDER } from './data.ts';

/** 步影随形：陆地地形步耗一律 1（覆盖山/河/丘陵的全部代价） */
export function slenderStrideMoveCost(_c: MoveCostCtx): number | undefined {
  return 1;
}

export const SLENDER_ABILITIES: AbilityDef[] = [
  {
    id: SLENDER_GAZE,
    name: '注视·记恨',
    summary: '任何敌对单位的视野罩住它时，它会记住那个单位，并按被看到的顺序一个个追杀过去。',
    group: 'attack',
  },
  {
    id: SLENDER_STRIDE,
    name: '步影随形',
    summary: '移动力按与目标的距离加成（每离 3 格 +1，不封顶）；能通过所有陆地地形并穿过敌军；与目标直线连线上挡路的都会被顺手打掉。',
    group: 'move',
    hooks: {
      passThrough: true,
      terrainPhase: true,
      moveCost: slenderStrideMoveCost,
    },
  },
  {
    id: SLENDER_IMMORTAL,
    name: '不死之身',
    summary: '锁血：永远不会掉血（任何伤害都无效）。',
    group: 'defense',
    /* 信息深度 1000（作者 2026-12-19）：常规穿甲/破甲（深度 0）比它浅 → 直接无效 */
    infoDepth: SLENDER_IMMORTAL_DEPTH,
  },
  {
    id: SLENDER_PACE,
    name: '踱步',
    summary: '没有被任何人看到时，在相邻的两格之间来回踱步。',
    group: 'move',
  },
  {
    id: SLENDER_ESCALATE,
    name: '愈杀愈强',
    summary: '对同一个目标每攻击一次，下一次对它的基础攻击力翻倍；换目标就回到基础攻击力。',
    group: 'attack',
    hooks: {
      /*
       * 每打中一下：记一次（同一目标 hits+1 → 下次攻击力 = 基础 × 2^hits）。
       * 这一刀**一点血没掉**（damage ≤ 0，比如对面锁血/护甲全挡）→ zeroHits+1；
       * 连续 `IGNORE_ZERO_HITS` 次都不掉血 → 目标进「无视」名单、翻倍清零。
       * （挂在这条能力的 onStrike：核心对每次命中（含 0 伤害）都调 afterDamage 段。）
       */
      onStrike: [
        {
          stage: STRIKE_STAGE.afterDamage,
          apply: (c) => {
            if (c.self.type !== SLENDER) return;
            if (!c.target || !c.target.id) return;
            // 只算“打中单位”（城市/建筑不算目标；打建筑是拆挡路，不叠倍率）
            recordStrikeOnSlender(c.self, c.target.id, c.damage);
          },
        },
      ],
    },
  },
  {
    id: SLENDER_IGNORE,
    name: '无视',
    summary: '对一个目标打了很久它还是不掉血 → 把它列入「无视」名单，就算它活着也不再追杀。',
    group: 'defense',
  },
];
