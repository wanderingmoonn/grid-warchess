import type { LevelDef } from './level.ts';
import type { GameState, PlayerId } from './types.ts';

/** 一份任务说明供选关、军情、教学、顶栏和结算共用。 */
export const FIRST_CAPTURE = '攻破敌城，派陆军进入废墟，点击「重建」占领';
export const FORD_OBJECTIVE = '消灭全部敌军，并保住我方弓手';
export const SEVENTH_OBJECTIVE = '击毁 N4、N10 的两辆架线车';
export const FERRY_OBJECTIVE = '接线房（K6–M7）内须同时有工程师和突击队。任一类全灭即败';
export const RELIEF_ROUNDS = 10;
export const RELIEF_OBJECTIVE = `守住 G12 主城 ${RELIEF_ROUNDS} 轮。城内停造坦克和火箭炮`;
export const WORKS_OBJECTIVE = '攻破 T8 桥头城和 AJ8 东城。双方停造火箭炮';
export const WHISTLE_OBJECTIVE = '守住 K39 主城，击毁督战车或摧毁两座号令塔（E6、R6）';
export const BLINDSPOT_OBJECTIVE = '击毁 Q3、Q12 的两座敌军雷达站';
export const AIRLIFT_OBJECTIVE = '中继站（P6–R8）内须同时有特种部队和工程兵。任一类全灭即败';
export const JAMMING_ROUNDS = 7;
export const JAMMING_OBJECTIVE = `守住 I17 主城 ${JAMMING_ROUNDS} 轮，或主动摧毁 D3、P3 两座敌军引导所`;
export const TRIAD_OBJECTIVE = '夺取或攻破东岸基地（W7）。击毁中岛协调所可获补给与先遣队';
export const FACTORY_OBJECTIVE = '守住 J19 基地，击毁主控核心（K5）或切断两座频率节点（D5、R5）';

export function openingObjective(level?: LevelDef | null, me: PlayerId = 'A'): string | undefined {
  const goal = level?.goals?.[0];
  if (!level || !goal || goal.seat !== me) return;
  if (level.id.startsWith('level:fantasy-')) return level.brief;
  // 第五、六章的护送是同时到场，双路线目标不能拆成孤立清单。
  switch (level.id) {
    case 'level:main-ch5-valley': return SEVENTH_OBJECTIVE;
    case 'level:main-ch5-cross': return FERRY_OBJECTIVE;
    case 'level:main-ch5-watch': return level.brief ?? RELIEF_OBJECTIVE;
    case 'level:main-ch5-works': return level.brief ?? WORKS_OBJECTIVE;
    case 'level:main-ch5-ring': return level.brief ?? WHISTLE_OBJECTIVE;
    case 'level:main-ch6-blindspot': return BLINDSPOT_OBJECTIVE;
    case 'level:main-ch6-airlift': return AIRLIFT_OBJECTIVE;
    case 'level:main-ch6-jamming': return level.brief ?? JAMMING_OBJECTIVE;
    case 'level:main-ch6-triad': return level.brief ?? TRIAD_OBJECTIVE;
    case 'level:main-ch6-factory': return level.brief ?? FACTORY_OBJECTIVE;
  }
  if (level.goals?.length !== 1) return;
  if (level.guide === 'basics' && goal.kind === 'takeCity' && goal.capture) return FIRST_CAPTURE;
  // keepTarget 是失败约束。无城、无其他胜利条件时仍需消灭对方。
  if ((level.id === 'level:main-ford' || level.guide === 'crossing') &&
      !level.onlyGoals && goal.kind === 'keepTarget' && goal.unitType === 'archer')
    return FORD_OBJECTIVE;
}

/** 破城、进城和重建是独立动作。中立废墟保留 originOwner。 */
export function captureStep(state: GameState, me: PlayerId = 'A') {
  const target = state.config.level?.goals?.find(g => g.kind === 'takeCity' && g.seat === me);
  const foe = target?.kind === 'takeCity' ? target.target : 'B';
  const city = state.cities.find(c => (c.originOwner ?? c.formerOwner ?? c.owner) === foe);
  if (!city || (!city.ruined && city.owner !== me))
    return { summary: '破城 → 入城 → 重建', instruction: FIRST_CAPTURE };
  if (!city.ruined) return { summary: '占领完成', instruction: '敌城已重建，完成占领' };
  if (state.config.facilityRules !== 'neutral')
    return { summary: '入城 → 重建', instruction: '将陆军移入废墟，支付重建费占领' };
  const inside = state.units.filter(u => u.hp > 0 && u.x >= city.x && u.y >= city.y &&
    u.x < city.x + city.size && u.y < city.y + city.size);
  if (!inside.some(u => u.owner === me))
    return { summary: '入城 → 重建', instruction: '城墙已破，派陆军进入废墟，再点「重建」' };
  if (inside.some(u => u.owner !== me))
    return { summary: '清敌 → 重建', instruction: '先消灭废墟里的敌军，再点「重建」' };
  return { summary: '选驻军 → 重建', instruction: '已进入废墟，选中驻军，点击「重建」占领' };
}

export function captureInstruction(state: GameState, me: PlayerId = 'A'): string {
  return captureStep(state, me).instruction;
}
