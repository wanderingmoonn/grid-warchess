import { boardIdOf, boardOf, EARTH, xyOn } from '../core/board.ts';
import { baseUnitType } from '../core/unit-variant.ts';
import { captureStep, openingObjective } from '../core/level-objective.ts';
import { goalText, type LevelDef } from '../core/level.ts';
import { gridLabel, gridRange } from '../core/grid-label.ts';
import { inZone, objectiveZones, zoneStyles } from './level-zones.ts';
import { activeChallengesOf, evaluateChallenges } from '../core/level-challenges.ts';
import { musouBonusSize, musouRecruitsLeft, musouRewardRule } from '../core/musou/rules.ts';
import { situationWhenHolds } from '../core/rules.ts';
import type { GameState, PlayerId } from '../core/types.ts';

/** 无双守城的简报和顶栏共用同一个目标。末波后的 survive 是结算保护，玩家关心的是波次。 */
export function musouDefenseInfo(level: LevelDef | null | undefined, me: PlayerId, revive = level?.musou?.revive !== false) {
  // 建局快照不带选关目录的 chapter。用关卡自身的规则和目标认出这类守城战。
  if (!level?.musou || level.musou.allowProduce || !level.onlyGoals || level.goals?.length !== 4) return null;
  const city = level.goals?.find((g) => g.kind === 'takeCity' && g.target === me);
  const goal = level.goals.find((g) => (g.kind === 'killTarget' || g.kind === 'escort') && g.seat === me);
  if (city?.kind !== 'takeCity' || !city.label || (goal?.kind !== 'killTarget' && goal?.kind !== 'escort')) return null;
  const foe = level.seats?.ai?.[0] ?? (me === 'A' ? 'B' : 'A');
  const waves = level.events?.filter((e) =>
    'kind' in e.when && e.when.kind === 'turn' && e.do.some((a) => a.kind === 'spawn' && a.owner === foe),
  );
  if (!waves?.length) return null;
  if (!level.goals.some((g) => g.kind === 'survive' && g.seat === me && g.group === goal.group)) return null;
  const escort = goal.kind === 'escort' ? goal : undefined;
  if (escort && level.id !== 'level:musou-lantern') return null;
  if (!level.goals.some((g) => g.kind === 'keepTarget' && g.seat === me && g.unitType === escort?.unitType)) return null;
  const verb = level.id === 'level:musou-whale' ? '击沉' : level.id === 'level:musou-drum' ? '击倒' : '击毁';
  const objective = escort ? '灯船停靠东港' : goal.unitType ? verb + (goal.label ?? goal.unitType) : '全歼来敌';
  const rule = musouRewardRule(level.musou);
  const reward = rule.fixed === undefined
    ? `击杀赏金为敌军造价的 ${rule.percent}%（至少 ${rule.minimum} 金）`
    : rule.fixed > 0 ? `每击杀一名敌军获得 ${rule.fixed} 金` : '本关没有击杀赏金';
  const defeat = escort ? '城池失守或灯船沉没' : !revive ? '城池失守或守军全灭' : '城池失守，或守军全灭且无法复活';
  const victory = escort ? `守住${city.label}，末波敌军行动后，灯船停在东港即可，无需全歼`
    : `守住${city.label}，在末波${objective}`;
  return { city: city.label, defeat, objective, victory, escort, waves, total: 1 + waves.length, reward, bonus: musouBonusSize(level) };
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
  const points: { label: string; x: number; y: number }[] = [];
  const mark = (label: string, { x, y }: { x: number; y: number }) => points.push({ label, x, y });
  const { w, h } = boardOf(s, EARTH);
  for (const { kind, label, zone: { x0, y0, x1, y1 } } of objectiveZones(s, me)) {
    if (kind === 'blast') continue;
    // 跨整行、整列的拦截区定位到来敌一侧的边线，放大后仍能看见防线。
    const row = kind === 'guard' && x0 === 0 && x1 === w - 1;
    const x = kind === 'avoid' ? x0 : kind === 'guard' && !row && x0 === 0 ? x1 : Math.floor((x0 + x1) / 2);
    const y = row && y1 === h - 1 ? y0 : row && y0 === 0 ? y1 : Math.floor((y0 + y1) / 2);
    mark(zoneStyles[kind].icon + ' ' + label, { x, y });
  }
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
    case 'level:fantasy-bells':
      target('bard');
      break;
    case 'level:fantasy-tide':
      // 船台的拦截区已定位到船本身。挑战关闭或失守后仍可直接定位船。
      if (!points.some(p => s.units.some(u => u.type === 'nursery_boat' && u.x === p.x && u.y === p.y))) {
        target('nursery_boat');
      }
      break;
    case 'level:fantasy-nests':
      target('dragon-egg');
      break;
    case 'level:fantasy-knights':
      target('royal-king');
      break;
    case 'level:fantasy-standin':
      for (const gate of pageantGates(s)) if (gate.unit) mark(gate.name, gate.unit);
      target('pageant_tower');
      break;
    case 'level:fantasy-funeral':
      for (const u of s.units) {
        if (u.type === 'royal-king' && u.hp > 0 && boardIdOf(u) === EARTH)
          mark(u.owner === me ? '真王' : '冒牌国王', u);
      }
      break;
    case 'level:musou-lantern':
      target('musou_lantern');
      break;
    case 'level:musou-eclipse':
      target('musou_sun');
      target('musou_moon');
      break;
    case 'level:musou-drum':
      target('musou_drum_wall');
      target('musou_drum_general');
      break;
    case 'level:musou-whale':
      target('musou_whale_anchor');
      target('musou_whale');
      break;
    case 'level:musou-steel':
      target('musou_shell');
      target('musou_battery');
      target('musou_reactor');
      break;
    case 'level:main-ch5-valley':
      for (const u of level.deploy?.B ?? []) {
        if (u.type === 'line_truck' && s.units.some(t => t.type === u.type && t.x === u.x && t.y === u.y))
          mark('架线车', u);
      }
      break;
    case 'level:main-ch5-cross':
      target('pilot_light');
      break;
    case 'level:main-ch5-watch':
      city('A', '守城');
      target('lead_car');
      target('depot');
      break;
    case 'level:main-ch5-works':
      for (const c of s.cities) {
        if (c.owner === 'B' && !c.ruined) mark('攻城 ' + gridLabel(c.x, c.y), c);
      }
      target('switch_room');
      break;
    case 'level:main-ch5-ring':
      target('marshal');
      target('command_tower');
      city('A', '守城');
      break;
    case 'level:main-ch6-blindspot':
      for (const u of level.deploy?.B ?? []) {
        if (u.type === 'radar_post' && s.units.some(t => t.type === u.type && t.x === u.x && t.y === u.y))
          mark('雷达站', u);
      }
      break;
    case 'level:main-ch6-airlift':
      target('power_box');
      break;
    case 'level:main-ch6-jamming':
      city('A', '守城');
      target('spotter_post');
      break;
    case 'level:main-ch6-triad':
      for (const c of s.cities) {
        if (c.owner === 'B' && !c.ruined) mark('攻城 ' + gridLabel(c.x, c.y), c);
      }
      target('coord_hq');
      break;
    case 'level:main-ch6-factory':
      target('factory_core');
      target('freq_node');
      city('A', '守城');
      break;
  }
  return points;
}


/** 按原址分辨东西门，失守后另一道门不改名。 */
function pageantGates(s: GameState) {
  const gates = s.config.level?.deploy?.A?.filter(u => u.type === 'pageant_gate') ?? [];
  return gates.sort((a, b) => a.x - b.x).map((gate, index) => ({
    name: index ? '东门' : '西门',
    unit: s.units.find(u => u.type === gate.type && u.hp > 0 && u.x === gate.x && u.y === gate.y),
  }));
}

/** 占巢按当下站位计，敲铃按历史计。撤回、孵化、复活后都从当前棋局重读。 */
function fantasyProgress(s: GameState): string | undefined {
  const level = s.config.level;
  const live = (type: string, owner: PlayerId = 'A') => s.units.filter(u =>
    u.hp > 0 && u.owner === owner && baseUnitType(u.type) === type && boardIdOf(u) === EARTH);
  const fired = (id: string) => s.levelState?.fired.includes(id);
  const rounds = () => {
    const goal = level?.goals?.find(g => g.kind === 'survive');
    if (!goal || goal.kind !== 'survive') return '';
    const n = (goal.untilTurn - 1) / 2;
    return `${Math.min(s.round ?? Math.ceil(s.turn / 2), n)}/${n} 轮`;
  };
  switch (level?.id) {
    case 'level:fantasy-bells': {
      const count = ['north', 'south'].filter(fired).length;
      return `护送诗人 · ${fired('causeway') ? '石路已通' : '敲铃 ' + count + '/2'}`;
    }
    case 'level:fantasy-tide':
      return `守船 ${rounds()} · 耐久 ${live('nursery_boat')[0]?.hp ?? 0}`;
    case 'level:fantasy-nests': {
      const dragons = live('magic-dragon');
      const occupied = level.goals?.filter(g => g.kind === 'escort' &&
        dragons.some(u => inZone(g.zone, u.x, u.y))).length ?? 0;
      return `双巢 ${occupied}/2 · 龙卵 ${live('dragon-egg').length} · 魔龙 ${dragons.length}`;
    }
    case 'level:fantasy-knights': {
      const count = live('royal-cavalry').length;
      return count ? `皇家骑兵 ${count} · 东关突围` : '国王靠近骑兵 · 下轮晋升';
    }
    case 'level:fantasy-standin': {
      return [rounds(), ...pageantGates(s).map(g => `${g.name} ${g.unit?.hp ?? 0}`)].join(' · ');
    }
    case 'level:fantasy-funeral': {
      const king = live('royal-king')[0];
      const reached = king && level.goals?.some(g => g.kind === 'escort' && inZone(g.zone, king.x, king.y));
      return (live('royal-king', 'B').length ? '击败冒牌国王' : '假王已败') +
        (reached ? ' · 真王已到' : ' · 真王赴北门');
    }
  }
}

function mechanizedProgress(s: GameState): string | undefined {
  const remaining = (type: string) => s.units.filter(u => u.type === type && u.owner === 'B' && u.hp > 0).length;
  const cityHp = (owner: PlayerId) => s.cities.find(c => c.owner === owner && !c.ruined)?.hp ?? 0;
  switch (s.config.level?.id) {
    case 'level:main-ch5-valley': return `架线车已毁 ${2 - remaining('line_truck')}/2 · N4、N10`;
    case 'level:main-ch5-cross': {
      if (s.winner === 'A') return '接线房 · 两队会合';
      const dock = s.config.level.goals?.find(g => g.kind === 'escort');
      const arrived = new Set(s.units.filter(u => u.owner === 'A' && u.hp > 0 &&
        boardIdOf(u) === EARTH && dock?.kind === 'escort' && inZone(dock.zone, u.x, u.y)).map(u => baseUnitType(u.type)));
      const missing = arrived.has('commando') ? '等工程师' : arrived.has('foreman') ? '等突击队' : '工程师＋突击队';
      return 'K6–M7 · ' + missing;
    }
    case 'level:main-ch5-watch': {
      const goal = s.config.level.goals?.find(g => g.kind === 'survive');
      if (!goal || goal.kind !== 'survive') return;
      const rounds = (goal.untilTurn - 1) / 2;
      return `守城 ${Math.min(s.round ?? Math.ceil(s.turn / 2), rounds)}/${rounds} 轮 · 耐久 ${cityHp('A')}`;
    }
    case 'level:main-ch5-works': {
      const forts = s.cities.filter(c => c.owner === 'B' && !c.ruined)
        .map(c => `${gridLabel(c.x, c.y)} 城 ${c.hp}`).join(' · ');
      return `${forts || '敌城已破'} · 配电房已拆 ${2 - remaining('switch_room')}/2`;
    }
    case 'level:main-ch5-ring': return `击毁督战车 或 拆塔 ${2 - remaining('command_tower')}/2`;
    case 'level:main-ch6-blindspot': return `雷达站已毁 ${2 - remaining('radar_post')}/2 · Q3、Q12`;
    case 'level:main-ch6-airlift': {
      if (s.winner === 'A') return '中继站 · 双队空降会合';
      const dock = s.config.level.goals?.find(g => g.kind === 'escort');
      const arrived = new Set(s.units.filter(u => u.owner === 'A' && u.hp > 0 &&
        boardIdOf(u) === EARTH && dock?.kind === 'escort' && inZone(dock.zone, u.x, u.y)).map(u => baseUnitType(u.type)));
      const missing = arrived.has('cnt_specops') ? '等工程兵' : arrived.has('ct_sapper') ? '等特种部队' : '特种部队＋工程兵';
      return 'P6–R8 · ' + missing;
    }
    case 'level:main-ch6-jamming': {
      const goal = s.config.level.goals?.find(g => g.kind === 'survive');
      const rounds = goal && goal.kind === 'survive' ? (goal.untilTurn - 1) / 2 : 7;
      return `守城 ${Math.min(s.round ?? Math.ceil(s.turn / 2), rounds)}/${rounds} 轮 或 拆引导所 ${2 - remaining('spotter_post')}/2`;
    }
    case 'level:main-ch6-triad': {
      const fort = s.cities.find(c => c.owner === 'B' && !c.ruined);
      return `${fort ? gridLabel(fort.x, fort.y) + ' 基地 ' + fort.hp : '东岸基地已破'} · 协调所 ${remaining('coord_hq') ? '运作中' : '已毁'}`;
    }
    case 'level:main-ch6-factory':
      return `主控核心 ${s.units.find(u => u.type === 'factory_core' && u.owner === 'B' && u.hp > 0)?.hp ?? 0} 或 频率节点已断 ${2 - remaining('freq_node')}/2`;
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
  const zones = objectiveZones(s, me);
  const chalEvals = evaluateChallenges(s, me);
  let goalSummary: string | undefined;
  const details: string[] = [];
  if (defense) {
    const wave = 1 + defense.waves.filter((e) => s.levelState?.fired.includes(e.id)).length;
    // 顶栏只有 40ch，城名写在简报里，给最长的「击毁指挥坦克」和两位数回合留空间。
    const parts = [`第 ${wave}/${defense.total} 波`, '守城', defense.objective];
    const level = s.config.level!;
    const fired = (id: string) => !!s.levelState?.fired.includes(id);
    const markComplete = (id: string, label: string, goal: number) => {
      const challenge = chalEvals.find(c => c.id === id && c.status === 'pending');
      if (!challenge) return;
      challenge.meter = { label, value: goal, goal, met: true };
      challenge.progressText = '已按时完成';
    };
    let special = '';
    if (level.id === 'level:musou-stonefall') {
      const used = ['stone-north', 'stone-south'].filter(fired).length;
      if (used < 2) parts[2] = `石台 ${used}/2`;
      else markComplete('stone-both', '石台', 2);
      special = used < 2 ? '停在石台上即可放石，每座限用一次。' : '两处落石都已用过。';
    } else if (defense.escort) {
      const { unitType, zone } = defense.escort;
      const lamp = s.units.find(u => u.owner === me && u.type === unitType && u.hp > 0);
      const docked = lamp && inZone(zone, lamp.x, lamp.y);
      if (fired('lantern-bell')) markComplete('lantern-ring', '敲钟', 1);
      parts[2] = !lamp ? '灯船沉没' : docked ? '灯船已靠岸' : defense.objective;
      special = fired('lantern-bell') ? '北汊钟已响，巡船撤回。' : fired('lantern-patrol')
        ? '东港巡船已出航。' : '第 8 轮结束前，任一己方船只停进北汊钟区可遣散巡船。';
    } else if (level.id === 'level:musou-eclipse') {
      const kings = s.units.filter(u => (u.type === 'musou_sun' || u.type === 'musou_moon') && u.hp > 0);
      if (kings.length) parts[2] = kings.map(u => s.unitTypes[u.type]!.short + ' ' + u.hp).join(' / ');
      special = fired('eclipse-both') ? '双王已倒，还魂钟沉寂。' : level.brief ?? '';
    } else if (level.id === 'level:musou-drum') {
      const present = s.units.filter(u => u.type === 'musou_drum_general' && u.hp > 0).length;
      const down = (wave === defense.total ? 2 : 1) - present;
      parts[2] = `击倒鼓将 ${down}/2`;
      if (fired('drum-silenced')) markComplete('drum-first', '前鼓', 1);
      special = fired('drum-open') ? '正门已开。第二名鼓将在第 12 轮出现。' : level.brief ?? '';
    } else if (level.id === 'level:musou-whale') {
      const anchors = s.units.filter(u => u.type === 'musou_whale_anchor' && u.hp > 0).length;
      const flagship = s.units.find(u => u.type === 'musou_whale' && u.hp > 0);
      parts[2] = flagship ? `白鲸号 ${flagship.hp}` : `击沉锚舰 ${2 - anchors}/2`;
      if (!anchors) markComplete('whale-pincer', '断锚', 2);
      special = flagship ? '击沉白鲸号即可，无须清场。'
        : anchors ? level.brief ?? '' : '双锚尽断，白鲸号进港时将触雷。';
    } else if (level.id === 'level:musou-steel') {
      const living = (type: string) => s.units.some(u => u.type === type && u.hp > 0);
      const removed = Number(wave >= 4 && !living('musou_shell'))
        + Number(fired('steel-battery') && !living('musou_battery'))
        + Number(fired('steel-core') && !living('musou_reactor'));
      if (removed < 3) parts[2] = `拆甲 ${removed}/3`;
      const timing = chalEvals.find(c => c.id === 'steel-separate' && c.status === 'pending');
      if (fired('steel-core')) markComplete('steel-separate', '拆甲', 2);
      else if (timing) {
        const battery = fired('steel-battery');
        const deadline = battery ? 13 : 10;
        timing.meter = { label: battery ? '炮架剩' : '重壳剩', value: deadline + 1 - (s.round ?? 1),
          goal: deadline, remaining: true, clock: 'round' };
        timing.progressText = battery ? '第 13 轮结束前拆掉炮架' : '第 10 轮结束前击破重壳';
      }
      special = level.brief ?? '';
    }
    const next = defense.waves[wave - 1]?.when;
    if (!s.winner && next && 'kind' in next && next.kind === 'turn') {
      parts.push(next.clock === 'round' ? `下波第${next.at}轮` : `下波第${next.at}回合`);
    }
    if (!s.winner && s.levelState?.musouRoster && !s.units.some((u) => u.owner === me && u.hp > 0)) {
      parts.splice(1, parts.length - 1, '守军全灭，点城市复活');
    }
    goalSummary = parts.join(' · ');
    details.push(goalSummary + '\n' + defense.victory + '。' + defense.defeat + '即失败。');
    if (special) details.push(special);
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
    else if (s.config.level?.id.startsWith('level:fantasy-')) goalSummary = fantasyProgress(s);
    else if (s.config.level?.id.startsWith('level:main-ch5-') || s.config.level?.id.startsWith('level:main-ch6-'))
      goalSummary = mechanizedProgress(s);
    else if (s.config.level?.id === 'level:main-ford' || s.config.level?.guide === 'crossing') goalSummary = '全歼敌军 · 保住弓手';
  } else if (goals && goals.length > 0) {
    const parts = goals.map((g) => {
      if (g.kind === 'survive') {
        const extraRounds = activeChallengesOf(s).reduce((n, c) => n + (c.modifier?.extraSurviveRounds ?? 0), 0);
        const left = Math.max(0, g.untilTurn + extraRounds - (g.clock === 'round' ? s.round ?? 1 : s.turn));
        if (g.clock === 'round') return `${goalText(g, me)}（还剩 ${left} 轮）`;
        // 我要去拆的那座城，不说"守住"
        if (g.seat !== me) return `第 ${g.untilTurn} 回合前解决对方（还剩 ${left}）`;
        return `守到第 ${g.untilTurn} 回合（还剩 ${left}）`;
      }
      return goalText(g, me);
    });
    segments.push(`目标：${parts.join(' · ')}`);
  }
  if (zones.length) {
    if (!defense) details.push(segments[0] || '本局目标');
    details.push(zones.map(({ kind, label, zone, detail }) => {
      const style = zoneStyles[kind];
      return `${style.icon} ${style.title} · ${label} ${gridRange(zone)}` + (detail ? ' · ' + detail : '');
    }).join('\n'));
  }
  if (chalEvals.length > 0) {
    if (!defense) {
      goalSummary ??= segments[0] || '通关目标';
      if (!zones.length) details.push(segments.join(' · ') || '赢得本场对局');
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
