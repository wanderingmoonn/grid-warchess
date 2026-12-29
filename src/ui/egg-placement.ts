import { EARTH, idxOn } from '../core/board.ts';
import { eggSpots } from '../core/rules.ts';
import { gridLabel } from '../core/grid-label.ts';
import type { GameState } from '../core/types.ts';

/** 棋盘橙格、侧栏和手机收起时的提示共用同一份合法落点。 */
export function eggPlacement(s: GameState) {
  const egg = s.pendingEgg;
  if (!egg || s.current !== egg.owner || s.winner) return;
  const cells = egg.landingCells ?? eggSpots(s).map(p => idxOn(s, EARTH, p.x, p.y));
  const center = gridLabel(egg.x, egg.y);
  return cells.length ? {
    cells, title: '不死鸟重生', caption: '点橙格孵化，地面可以有兵',
    hint: `点 ${center} 附近的橙格。地面有兵也能孵化，重生时有 ${Math.round(egg.hpRatio * 100)}% 生命。`,
  } : {
    cells, title: '没有可孵化的空位', caption: '请在回合结束前腾出空中位置',
    hint: `请先在 ${center} 周围 ${egg.radius} 格内腾出空中位置。回合结束时仍无空位，蛋会熄灭。`,
  };
}
