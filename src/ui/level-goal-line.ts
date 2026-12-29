import { boardIdOf, boardOf, EARTH, idxOn, xyOn } from '../core/board.ts';
import { baseUnitType } from '../core/unit-variant.ts';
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

/** 沿用目标栏的地图定位。雾里的架线车只标简报已告知的固定坐标，不读取其他敌军的位置。 */
export function levelObjectivePoints(s: GameState, me: PlayerId) {
  const level = s.config.level;
  if (me !== 'A' || s.winner || !level) return [];
  if (level.id === 'level:main-ford') return fordPoints(s, me);
  if (!level.id.startsWith('level:main-ch5-')) return [];
  const points: { label: string; x: number; y: number }[] = [];
  const mark = (label: string, { x, y }: { x: number; y: number }) => points.push({ label, x, y });
  const target = (type: string) => {
    for (const u of s.units) {
      if (u.type === type && u.hp > 0 && boardIdOf(u) === EARTH)
        mark(s.unitTypes[type]!.name, u);
    }
  };
  const city = (owner: PlayerId, label: string) => {
    const c = s.cities.find(c => c.owner === owner && !c.ruined);
    if (c) mark(label, c);
  };
  switch (level.id) {
    case 'level:main-ch5-valley':
      for (const u of level.deploy?.B ?? []) {
        if (u.type === 'line_truck' && s.units.some(t => t.type === u.type && t.x === u.x && t.y === u.y))
          mark('架线车', u);
      }
      break;
    case 'level:main-ch5-cross': {
      const goal = level.goals?.find(g => g.kind === 'escort');
      if (goal?.kind === 'escort') mark('接线房', { x: goal.zone.x0, y: goal.zone.y0 });
      target('pilot_light');
      break;
    }
    case 'level:main-ch5-watch':
      city('A', '守城');
      target('lead_car');
      target('depot');
      break;
    case 'level:main-ch5-works':
      city('B', '东城');
      target('switch_room');
      break;
    case 'level:main-ch5-ring':
      target('marshal');
      target('command_tower');
      city('A', '守城');
      break;
  }
  return points;
}

/** 护送看的是下船后实际占据的格子。两个任务共享同一个终点区。 */
export function rendezvousTiles(s: GameState): number[] {
  const level = s.config.level;
  if (level?.id !== 'level:main-ch5-cross' || s.winner) return [];
  const goal = level.goals?.find(g => g.kind === 'escort');
  if (goal?.kind !== 'escort') return [];
  const { x0, x1, y0, y1 } = goal.zone;
  const cells: number[] = [];
  for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) cells.push(idxOn(s, EARTH, x, y));
  return cells;
}

function mechanizedProgress(s: GameState): string | undefined {
  const remaining = (type: string) => s.units.filter(u => u.type === type && u.owner === 'B' && u.hp > 0).length;
  const cityHp = (owner: PlayerId) => s.cities.find(c => c.owner === owner && !c.ruined)?.hp ?? 0;
  switch (s.config.level?.id) {
    case 'level:main-ch5-valley': return `架线车已毁 ${2 - remaining('line_truck')}/2 · N4、N10`;
    case 'level:main-ch5-cross': {
      if (s.winner === 'A') return '接线房 · 两队会合';
      const cells = rendezvousTiles(s);
      const arrived = new Set(s.units.filter(u => u.owner === 'A' && u.hp > 0 &&
        boardIdOf(u) === EARTH && cells.includes(idxOn(s, EARTH, u.x, u.y))).map(u => baseUnitType(u.type)));
      const missing = arrived.has('commando') ? '等工程师' : arrived.has('foreman') ? '等突击队' : '工程师＋突击队';
      return 'K6–M7 · ' + missing;
    }
    case 'level:main-ch5-watch': return `守城 ${Math.min(s.round ?? Math.ceil(s.turn / 2), 6)}/6 轮 · 耐久 ${cityHp('A')}`;
    case 'level:main-ch5-works': return `东城 ${cityHp('B')} · 配电房已拆 ${2 - remaining('switch_room')}/2`;
    case 'level:main-ch5-ring': return `击毁督战车 或 拆塔 ${2 - remaining('command_tower')}/2`;
  }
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
    else if (s.config.level?.id.startsWith('level:main-ch5-')) goalSummary = mechanizedProgress(s);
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
