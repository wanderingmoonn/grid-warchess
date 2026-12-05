import { goalText } from '../core/level.ts';
import type { GameState, PlayerId } from '../core/types.ts';

/**
 * 顶栏那一行"这一局的目标"。
 *
 * 普通对局没有关卡，返回空串，顶栏那一块就不占位。
 * 守到第 N 次行动的那一条会带上"还剩几次"——那是玩家真正想知道的东西，
 * 光写"守住 20 次行动"他得自己数，而顶栏的回合数是**行动序号**，本来就不好数。
 *
 * `me` 是玩家坐哪一席（2026-12-05 加）。必须传：关卡的目标可能写成
 * "敌方视角"（第二关就是 `winner: 'B'`，弓手死就输），不翻译的话顶栏
 * 会显示"消灭对方全部我方弓手"——主语是乱的。见 `goalText` 的注释。
 */
export function levelGoalLine(s: GameState, me: PlayerId = 'A'): string {
  const goals = s.config.level?.goals;
  if (!goals || goals.length === 0) return '';
  const parts = goals.map((g) => {
    if (g.kind === 'survive') {
      const left = Math.max(0, g.untilTurn - s.turn + 1);
      // 我要去拆的那座城，不说"守住"
      if (g.seat !== me) return `${g.untilTurn} 次行动内解决对方（还剩 ${left}）`;
      return `守住 ${g.untilTurn} 次行动（还剩 ${left}）`;
    }
    return goalText(g, me);
  });
  return `目标：${parts.join(' · ')}`;
}
