/**
 * 巨型海鳗的能力定义（2026-12-20）。
 *
 *   · 「记忆修改光环」（eel-memory-aura）——海鳗回合初，半径 3 内非收容物单位的阵营
 *     被随机改成现存其它非收容物阵营之一或新建阵营（效果在 `auras.ts`，由 hooks.onTurnStart 调）；
 *   · 「恐惧光环」（eel-fear-aura）——海鳗回合初，半径 3 内除自己席位外所有单位被赶到
 *     可达格里离海鳗最远的格子；被赶完 `moved/acted` 都置真（不能移动也不能攻击，含反击）；
 *   · 「超速恢复」（eel-regenerate）——每自己方回合初回满血；死亡立刻原地满血复活（`hooks.ts`）。
 */
import type { AbilityDef } from '../../abilities.ts';
import { EEL_MEMORY_AURA, EEL_FEAR_AURA, EEL_REGENERATE, EEL_AMPHIBIOUS, EEL_AURA_RADIUS } from './data.ts';

export const EEL_ABILITIES: AbilityDef[] = [
  {
    /*
     * 两栖：只是让引擎放行地形（水/深水/浅水/陆地/桥/城都能站）——海鳗的浮沉靠
     * `stratum.ts` 按 3×3 地形动态切层：全在水/深水 → 水下层，沾到浅水或陆地 → 普通层。
     * 不显示成单独的词条（infoDepth 0、面板不列），玩家看到的是「动态潜航」的效果本身。
     */
    id: EEL_AMPHIBIOUS,
    name: '两栖',
    summary: '水陆都能去：全身在水/深水时潜入水下层，沾到浅水或陆地就回到普通层。',
    group: 'move',
    hooks: {
      amphibious: true,
      /*
       * 两栖的步耗：水域一格 1 步（水军口径）。不挂这个，`terrainCostOf('water')` 是 99，
       * 海鳗在水里一步都走不了（n×n 平均也是 ceil 到一个大数）。陆地上仍按地形价平均。
       */
      /*
       * n×n 单位这一步的基础步耗是「覆盖的 n² 格取平均」（可能含水域的 99 → 平均成 11、33 这种大数），
       * 而 `MoveCostCtx.terrain` 只给锚点那一格的地形。两栖单位：把大数（≥99 的不可通/水价被平均进来）
       * 一律压回 1——即「水这段按 1 步走」；陆地地形平均出来的 1/2 不动。
       */
      moveCost: (c) => {
        if (c.terrain === 'water' || c.terrain === 'deep' || c.terrain === 'shallow') return 1;
        return c.cost >= 99 ? 1 : undefined;
      },
    },
  },
  {
    id: EEL_MEMORY_AURA,
    name: '记忆修改光环',
    summary: `光环半径 ${EEL_AURA_RADIUS} 格。巨型海鳗每个回合开始时，把光环内非收容物单位的阵营随机改成现存的另一个非收容物阵营，或者一个新阵营；改完永久有效，并留下「原本来自哪个阵营」的标记。`,
    group: 'support',
  },
  {
    id: EEL_FEAR_AURA,
    name: '恐惧光环',
    summary: `光环半径 ${EEL_AURA_RADIUS} 格。巨型海鳗每个回合开始时，光环内除它自己以外的单位都会逃到这个单位走得到、离海鳗最远的格子；逃走后这回合不能再移动、也不能攻击。`,
    group: 'support',
  },
  {
    id: EEL_REGENERATE,
    name: '超速恢复',
    summary: '每个自己方回合开始时回满血；死亡时原地满血复活。',
    group: 'defense',
  },
];
