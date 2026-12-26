import { boardIdOf, boardOf, EARTH, xyOn } from '../core/board.ts';
import { captureStep, openingObjective } from '../core/level-objective.ts';
import { goalText, type LevelDef } from '../core/level.ts';
import { evaluateChallenges } from '../core/level-challenges.ts';
import { musouBonusSize, musouRecruitsLeft, musouRewardRule } from '../core/musou/rules.ts';
import { situationWhenHolds } from '../core/rules.ts';
import type { GameState, PlayerId } from '../core/types.ts';

/** 无双守城的简报和顶栏共用同一个目标。末波后的 survive 是结算保护，玩家关心的是波次。 */
export function musouDefenseInfo(level: LevelDef | null | undefined, me: PlayerId, revive = level?.musou?.revive !== false) {
  // 建局快照不带选关目录的 chapter。用关卡自身的规则和目标认出这类守城战。
  if (!level?.musou || level.musou.allowProduce || !level.onlyGoals || level.goals?.length !== 4) return null;
  const city = level.goals?.find((g) => g.kind === 'takeCity' && g.target === me);
  const goal = level.goals?.find((g) => g.kind === 'killTarget' && g.seat === me);
  if (city?.kind !== 'takeCity' || !city.label || goal?.kind !== 'killTarget') return null;
  const foe = level.seats?.ai?.[0] ?? (me === 'A' ? 'B' : 'A');
  const waves = level.events?.filter((e) =>
    'kind' in e.when && e.when.kind === 'turn' && e.do.some((a) => a.kind === 'spawn' && a.owner === foe),
  );
  if (!waves?.length) return null;
  if (!level.goals.some((g) => g.kind === 'survive' && g.seat === me && g.group === goal.group)) return null;
  if (!level.goals.some((g) => g.kind === 'keepTarget' && g.seat === me && !g.unitType)) return null;
  const objective = goal.unitType ? `击毁${goal.label ?? goal.unitType}` : '全歼来敌';
  const rule = musouRewardRule(level.musou);
  const reward = rule.fixed === undefined
    ? `击杀赏金为敌军造价的 ${rule.percent}%（至少 ${rule.minimum} 金）`
    : rule.fixed > 0 ? `每击杀一名敌军获得 ${rule.fixed} 金` : '本关没有击杀赏金';
  const defeat = !revive ? '城池失守或守军全灭' : '城池失守，或守军全灭且无法复活';
  return { city: city.label, defeat, objective, waves, total: 1 + waves.length, reward, bonus: musouBonusSize(level) };
}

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
 *
 * 开启困难模式时，在目标后追加已勾选困难要求的实时进度（★/☆/✗）。
 */
export function fordPoints(s: GameState, me: PlayerId) {
  if (s.config.level?.id !== 'level:main-ford' || s.winner || me !== 'A') return [];
  const points: { label: string; x: number; y: number }[] = [];
  const bridge = boardOf(s, EARTH).tiles.findIndex(t => !!t.bridge || t.terrain === 'bridge');
  if (bridge !== -1) points.push({ label: '桥口', ...xyOn(s, EARTH, bridge) });
  const bow = s.units.find(u => boardIdOf(u) === EARTH && u.owner === me && u.type === 'archer' && u.hp > 0);
  if (bow) points.push({ label: '弓手', x: bow.x, y: bow.y });
  return points;
}

export function levelGoalLine(s: GameState, me: PlayerId = 'A'): string {
  return levelGoalDisplay(s, me).goalLine;
}

/** 顶栏宽度有限。波次常驻，勾选的挑战另占一行，可点击查看完整条件。 */
export function levelGoalDisplay(s: GameState, me: PlayerId = 'A') {
  const goals = s.config.level?.goals;
  const objective = openingObjective(s.config.level, me);
  const segments: string[] = [];
  const defense = musouDefenseInfo(s.config.level, me, !!s.levelState?.musouRoster);
  let goalSummary: string | undefined;
  const details: string[] = [];
  if (defense) {
    const wave = 1 + defense.waves.filter((e) => s.levelState?.fired.includes(e.id)).length;
    // 顶栏只有 40ch，城名写在简报里，给最长的「击毁指挥坦克」和两位数回合留空间。
    const parts = [`第 ${wave}/${defense.total} 波`, '守城', defense.objective];
    const next = defense.waves[wave - 1]?.when;
    if (!s.winner && next && 'kind' in next && next.kind === 'turn' && next.at > s.turn) {
      parts.push(`下波第${next.at}回合`);
    }
    if (!s.winner && s.levelState?.musouRoster && !s.units.some((u) => u.owner === me && u.hp > 0)) {
      parts.splice(1, parts.length - 1, '守军全灭，点城市复活');
    }
    goalSummary = parts.join(' · ');
    details.push(goalSummary + '\n守住' + defense.city + '，末波' + defense.objective + '。' + defense.defeat + '即失败。');
    if (defense.bonus) {
      const peak = s.levelState?.musouPeak;
      const recruits = musouRecruitsLeft(s, me);
      const bonusLine = peak
        ? `第 ${peak.turn} 回合满级，加波剩余 ${recruits}/${defense.bonus} 人`
        : `首名守军满级时追加 ${defense.bonus} 名新募民兵，每局一次`;
      parts.push(bonusLine);
      details.push(bonusLine + '。主动击杀新募民兵后可继续攻击。');
    }
    segments.push(parts.join(' · '));
  } else if (objective) {
    const capture = s.config.level?.guide === 'basics' ? captureStep(s, me) : null;
    segments.push(`目标：${capture?.instruction ?? objective}`);
    if (capture) goalSummary = capture.summary;
    else if (s.config.level?.id === 'level:main-ford' || s.config.level?.guide === 'crossing') goalSummary = '全歼敌军 · 保住弓手';
    else if (s.config.level?.id === 'level:containment-02-wax') {
      const turns = s.aiAutoTurns?.[me];
      const goal = goals?.[0];
      const limit = goal?.kind === 'waxBelow' ? goal.max : undefined;
      const count = s.units.filter(u => u.type === 'wax-effigy' && u.hp > 0).length;
      if (limit !== undefined) {
        const phase = turns ? `值守剩 ${turns} 轮` : goal?.kind === 'waxBelow' && s.turn >= goal.afterTurn ? '值守结束' : '交接前';
        goalSummary = `${phase} · 蜡像 ${count} 只`;
        segments.push(`场上 ${count} 只 · 值守结束后须少于 ${limit} 只`);
      }
    }
  } else if (goals && goals.length > 0) {
    const parts = goals.map((g) => {
      if (g.kind === 'survive') {
        const left = Math.max(0, g.untilTurn - s.turn);
        // 我要去拆的那座城，不说"守住"
        if (g.seat !== me) return `第 ${g.untilTurn} 回合前解决对方（还剩 ${left}）`;
        return `守到第 ${g.untilTurn} 回合（还剩 ${left}）`;
      }
      return goalText(g, me);
    });
    segments.push(`目标：${parts.join(' · ')}`);
  }
  const chalEvals = evaluateChallenges(s, me);
  if (chalEvals.length > 0) {
    if (!defense) {
      goalSummary ??= segments[0] || '通关目标';
      details.push(segments.join(' · ') || '赢得本场对局');
    }
    details.push('困难挑战 · 获胜后，每达成一项获得一颗星');
    const cParts = chalEvals.map((c) => {
      const mark = c.status === 'pass' ? '★' : c.status === 'fail' ? '✗' : '☆';
      const meter = c.meter;
      const current = meter?.best !== undefined ? meter.label + ' ' + meter.value + ' 杀 · ' : '';
      const result = c.status === 'fail' ? '已失败' : c.status === 'pass' ? '已获星' : meter?.met ? '已达标，待胜利' : '';
      const info = [current + (c.progressText ?? ''), result].filter(Boolean).join(' · ');
      details.push(mark + ' ' + c.title + (info ? ' · ' + info : '') + '\n' + c.desc);
      return `${mark}${c.title}${c.progressText ? `(${c.progressText})` : ''}`;
    });
    segments.push(`困难：${cParts.join(' · ')}`);
  }
  /*
   * **目标提醒（2026-12-15 用户）**：任一目标带 `alertWhen` 且这个局势条件成立 → 顶栏目标
   * 高亮闪烁（"敌方快攒满钱"那种）。`situationWhenHolds` 是纯读当前局面的评估器（见 rules.ts）。
   */
  const goalAlert = (goals ?? []).some(
    (g) => g.kind === 'gold' && !!g.alertWhen && situationWhenHolds(s, g.alertWhen),
  );
  return { goalLine: segments.join(' ｜ '), goalSummary, challengeProgress: chalEvals, goalDetails: details.join('\n\n'), goalAlert };
}
