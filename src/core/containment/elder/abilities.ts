/**
 * 恐怖老人的能力定义（2026-12-17）。
 *
 * 超感知来自 `../common/abilities/super-sense.ts`（包内共用），不在这里定义。
 * 这里只放恐怖老人专属的五个能力；行为分别挂在：
 *   · 穿墙 `elder-phase`：能力 hooks（passThrough + moveCost）
 *   · 衰朽 `elder-decay`：onStrike 能力钩子
 *   · 捕猎 `elder-hunt`：AI / 主动
 *   · 复苏 `elder-revive`：onUnitKilled 钩子（复苏/回归都在 elder/index.ts 的 ELDER_HOOKS）
 *   · 回归 `elder-return`：AI / onTurnStart
 */
import type { AbilityDef } from '../../abilities.ts';
import { ELDER, ELDER_PHASE, ELDER_DECAY, ELDER_HUNT, ELDER_REVIVE, ELDER_RETURN, ELDER_AURA } from './data.ts';
import { addDecayTurns } from './decay.ts';
import { STRIKE_STAGE, TURN_START } from '../../ability-hooks.ts';
import { elderPhaseMoveCost } from './phase.ts';
import { applyDecay } from './decay.ts';
import { distBetweenUnits } from '../../query.ts';

export const ELDER_ABILITIES: AbilityDef[] = [
  {
    id: ELDER_PHASE,
    name: '穿墙',
    summary: '可以穿过敌军，也能通过所有陆地地形（山、河照走，移动消耗都是 1）。',
    group: 'move',
    /* 信息深度 100（2026-12-19 用户）：可能和强力护盾/阻挡类规则冲突，先给上 */
    infoDepth: 100,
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
    /* 信息深度 90（2026-12-19 用户）：比雕像「状态抗性」(100) 浅 → 衰朽贴不上雕像 */
    infoDepth: 90,
    hooks: {
      onStrike: [
        {
          stage: STRIKE_STAGE.afterDamage,
          apply: (c) => {
            if (!c.state.unitTypes[c.self.type]?.abilities?.includes('elder-decay')) return;
            if (!c.target || c.target.hp <= 0) return;
            applyDecay(c.state, c.target, c.self, ELDER_DECAY);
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
    /* 信息深度 100（2026-12-19 用户）：强制位移，和「不能被移动」类规则冲突 */
    infoDepth: 100,
  },
  {
    id: ELDER_REVIVE,
    name: '复苏',
    summary: '被杀死时，在口袋次元里满血复活。',
    group: 'defense',
    /* 信息深度 200（2026-12-19 用户）：和「击杀即消失 / 锁血」类规则冲突时优先 */
    infoDepth: 200,
  },
  {
    id: ELDER_RETURN,
    name: '回归',
    summary: '在口袋次元里没有敌人的时候，回归地球上的任意一个陆地格子。',
    group: 'move',
  },
  {
    /*
     * 衰朽光环（2026-12-17 作者）：恐怖老人**半径 2** 内、**不分敌我、不包括自己**的单位，
     * 每回合（它的回合开始时）获得 **2 层「衰朽」**。
     * 用归属能力的 `onTurnStart` 钩子（跑在真 state 上）扫同图、距离 ≤2 的非自己单位 → addDecayTurns(u, 2)。
     * 口袋次元里本来就有“每回合所有单位 +2 层衰朽”，这条是**恐怖老人身边的**光环（地球/任何图都生效）。
     */
    id: ELDER_AURA,
    name: '衰朽光环',
    summary: '半径 2 内的所有单位（不分敌我，不含自身）每回合获得 2 层「衰朽」。',
    group: 'support',
    /* 信息深度 90（同「衰朽」，2026-12-19）：光环也是给目标贴衰朽 */
    infoDepth: 90,
    hooks: {
      onTurnStart: [
        {
          stage: TURN_START.aura, // 光环段（200）
          apply: (c) => {
            if (c.self.type !== ELDER) return;
            const me = c.self;
            const myBoard = me.board ?? 'earth';
            for (const u of c.state.units) {
              if (u.id === me.id || u.hp <= 0) continue;
              if ((u.board ?? 'earth') !== myBoard) continue;
              // 距离按**矩形最近边**算（distBetweenUnits）——n×n 单位（3×3 的老人类/海鳗）
              // 的光环从整个身体外缘起算，不再只看左上角锚点
              const d = distBetweenUnits(c.state, u, me);
              if (d > 2) continue;
              addDecayTurns(u, 2, c.state, me, ELDER_AURA);
            }
          },
        },
      ],
    },
  },
];
