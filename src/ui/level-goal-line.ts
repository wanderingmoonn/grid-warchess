import { goalText } from '../core/level.ts';
import type { GameState } from '../core/types.ts';

/**
 * 顶栏那一行"这一局的目标"。
 *
 * 普通对局没有关卡，返回空串，顶栏那一块就不占位。
 * 守到第 N 次行动的那一条会带上"还剩几次"——那是玩家真正想知道的东西，
 * 光写"守住 20 次行动"他得自己数，而顶栏的回合数是**行动序号**，本来就不好数。
 */
export function levelGoalLine(s: GameState): string {
  const goals = s.config.level?.goals;
  if (!goals || goals.length === 0) return '';
  const parts = goals.map((g) => {
    if (g.kind === 'survive') {
      const left = Math.max(0, g.untilTurn - s.turn + 1);
      return `守住 ${g.untilTurn} 次行动（还剩 ${left}）`;
    }
    return goalText(g);
  });
  return `目标：${parts.join(' · ')}`;
}
