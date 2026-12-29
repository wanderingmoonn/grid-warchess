import type { LevelDef } from './level.ts';
import type { GameState, PlayerId } from './types.ts';

/** 一份任务说明供选关、军情、教学、顶栏和结算共用。 */
export const FIRST_CAPTURE = '攻破敌城，派陆军进入废墟，点击「重建」占领';
export const FORD_OBJECTIVE = '消灭全部敌军，并保住我方弓手';

export function openingObjective(level?: LevelDef | null, me: PlayerId = 'A'): string | undefined {
  const goal = level?.goals?.[0];
  if (!level || !goal || goal.seat !== me) return;
  // 第五章的护送是同时到场，双塔和督战车则是两条胜利路线。分别列举目标会丢掉这些关系。
  switch (level.id) {
    case 'level:main-ch5-valley': return '击毁 N4、N10 两辆架线车，装甲车可以替火箭炮开视野';
    case 'level:main-ch5-cross': return '让工程师和突击队各一队同时站在接线房 K6–M7，任一兵种全灭即败';
    case 'level:main-ch5-watch': return '守住 G12 城六轮，第 3 轮南路来兵，第 5 轮两面夹击。城内停造坦克和火箭炮';
    case 'level:main-ch5-works': return '攻破 T8 东城。双方停造火箭炮，摧毁配电房可得军费';
    case 'level:main-ch5-ring': return '守住 K19 城，击毁督战车或摧毁 E6、R6 两座号令塔。拆双塔可救下车组';
  }
  if (level.goals?.length !== 1) return;
  if (level.guide === 'basics' && goal.kind === 'takeCity' && goal.capture) return FIRST_CAPTURE;
  // keepTarget 是失败约束。无城、无其他胜利条件时仍需消灭对方。
  if ((level.id === 'level:main-ford' || level.guide === 'crossing') &&
      !level.onlyGoals && goal.kind === 'keepTarget' && goal.unitType === 'archer')
    return FORD_OBJECTIVE;
  if (goal.kind === 'waxBelow' && level.id === 'level:containment-02-wax') {
    const handover = level.events?.find(e => e.do.some(a => a.kind === 'aiControl' && a.seat === me));
    const control = handover?.do.find(a => a.kind === 'aiControl' && a.seat === me);
    if (handover && 'kind' in handover.when && handover.when.kind === 'turn' && control?.kind === 'aiControl') {
      return `你指挥 ${Math.ceil(handover.when.at / 2)} 轮，电脑值守 ${control.turns} 轮。此后蜡像少于 ${goal.max} 只时获胜`;
    }
  }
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
