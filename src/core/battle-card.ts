/**
 * 战报卡：一局打完，把"这局到底发生了什么"压成一张能存、能发的卡。
 *
 * 为什么要有它：结算卡（右侧那块"要不要捐数据"）是给系统看的，字段是种子、
 * 扩展数、packSize；玩家打完一局真正想记住的是另外三件事——**第几回合破的城、
 * 哪个兵最猛、转折在哪**。这两件事的目标不同，硬凑在一张卡上谁都不满意。
 *
 * 摘要从 GameState 生成。只有本地完整记录才附上按席位过滤的事件与回看。
 */
import { earthW, earthH } from './query.ts';
import { campaignTime } from './campaign-time.ts';
import { campaignRuleName } from './campaign-economy.ts';
import type { PlayerView } from './fog.ts';
import { battleIntel, type BattleMoment } from './battle-moments.ts';
import { citiesOf, cityName, sameTeam, teamOf, unitsOf, utype } from './rules.ts';
import { evaluateChallenges, type ChallengeEvalStatus } from './level-challenges.ts';
import { seatsOf } from './types.ts';
import type { GameState, PlayerId } from './types.ts';

export interface BattleCardSide {
  side: PlayerId;
  name: string;
  units: number;
  cities: number;
  /** 终局总血量：一万个残血兵和一队满血兵不是一回事 */
  hp: number;
  era: number;
}

export interface BattleCardChallenge {
  id: string;
  title: string;
  status: ChallengeEvalStatus;
  progressText?: string;
}

export interface BattleCardData {
  winner: PlayerId | null;
  /** 看这张卡的人是哪一席（决定"我方/对方"的口径） */
  me: PlayerId;
  /** 你赢了没有 */
  iWon: boolean;
  board: string;
  campaignRule?: string;
  moments?: BattleMoment[];
  limitedView?: boolean;
  /**
   * 一共打了多少**轮**（= `state.round`，双方各行动一次算一轮）。
   *
   * 2026-12-27 用户：卡面上「回合」一律指轮数——`state.turn` 是行动序号
   * （两家局里一轮涨两下），拿它当"第 13 回合"会让玩家对不上顶栏的轮数。
   * 字段名沿用 `turns`，因为好几处代码和现成的卡面数据都读它。
   */
  turns: number;
  /** 破城那一轮（从 1 起）：最早一座被夺走的敌城。没破城就是 null */
  /** 战役卡只显示实际记录的轮次与行动方。仅有攻占序号时不反推轮次。 */
  time?: string;
  breachTime?: string;
  winTurn: number | null;
  /** 我方击杀最多的兵种 */
  mvp: { type: string; name: string; kills: number; alive: number } | null;
  /** 关键三步：开局 / 破城 / 定局 */
  steps: string[];
  sides: BattleCardSide[];
  seed: number;
  build: string;
  /** 关卡困难模式的挑战结算（仅当本局勾选了困难挑战时存在） */
  challenges?: BattleCardChallenge[];
}

const sideStats = (s: GameState, p: PlayerId): BattleCardSide => {
  const us = unitsOf(s, p).filter((u) => utype(s, u.type).category !== 'building');
  const cities = citiesOf(s, p).filter((c) => !c.ruined);
  return {
    side: p,
    name: s.players[p]?.name ?? `${p} 方`,
    units: us.length,
    cities: cities.length,
    hp: us.reduce((n, u) => n + Math.max(0, u.hp), 0),
    era: cities.length > 0 ? Math.max(...cities.map((c) => c.era)) : 0,
  };
};

/**
 * 敌方的**队**（没写 `seats.teams` 时每队一个人，结果和以前一样）。
 *
 * 必须走 `seatsOf` 而不是 `Object.keys(s.players)`：状态里的 players 恒有
 * A/B/C/D 四个键（存档结构固定），两人局照样四键齐全，直接遍历会凭空多出
 * 两个 0 兵 0 城的"幽灵席位"，卡面统计和"我方打对方几个"全会错。
 *
 * 同盟局里队友**不算敌方**：以前按 `p !== me` 排，合作关的卡会写成
 * "我方 3 兵 对 蓝方 4 兵 + 绿方 6 兵"——把队友算进敌人，卡面直接是假的。
 */
const foeTeamsOf = (s: GameState, me: PlayerId): PlayerId[][] => {
  const out: PlayerId[][] = [];
  for (const p of seatsOf(s)) {
    if (!s.players[p] || sameTeam(s, p, me)) continue;
    const group = teamOf(s, p);
    if (out.some((g) => g.includes(p))) continue;
    out.push(group);
  }
  return out;
};

/** 一支队伍合并后的统计（单人队就是原来那一份） */
const teamStats = (s: GameState, group: PlayerId[]): BattleCardSide => {
  const parts = group.filter((p) => s.players[p]).map((p) => sideStats(s, p));
  if (parts.length === 1) return parts[0]!;
  return {
    side: group[0]!,
    name: group.map((p) => s.players[p]?.name ?? `${p} 方`).join(' + '),
    units: parts.reduce((n, x) => n + x.units, 0),
    cities: parts.reduce((n, x) => n + x.cities, 0),
    hp: parts.reduce((n, x) => n + x.hp, 0),
    era: parts.reduce((n, x) => Math.max(n, x.era), 0),
  };
};

/**
 * 破城回合：**某一方**最早一次夺城的回合。
 *
 * 用 `capturedTurn` 而不是去扫战报文本：战报里有"归你"这类人话，
 * 文案一改这个数就没了；`capturedTurn` 是规则在接管那一刻写进去的，改文案不影响它。
 *
 * 注意找的是"现在归他"的城——城一旦被夺，owner 就换成他了，所以从 `owner === by`
 * 这一侧找才对得上（第一版从"owner !== 我"找，破城那一刻城已经归我了，永远是 null）。
 */
function firstCaptureTurn(
  s: GameState,
  by: PlayerId[] | null,
): { turn: number; city: string } | null {
  if (!by || by.length === 0) return null;
  let best: { turn: number; city: string } | null = null;
  for (const c of s.cities) {
    // 按**队**找：同盟局里"你们第几回合破的城"，不该只看 winner 那一席的城
    if (!c.owner || !by.includes(c.owner) || c.capturedTurn === undefined) continue;
    if (!best || c.capturedTurn < best.turn) {
      best = { turn: c.capturedTurn, city: cityName(c) };
    }
  }
  return best;
}

/**
 * 我方击杀最多的兵种。
 *
 * 数据源分两层，顺序不能反：
 *   1. `state.killTally` —— 规则层在 `fireKilled` 里按"击杀方 × 击杀者兵种"累计的，
 *      单位死了也不丢。这是主路径。
 *   2. 活着的单位身上攒的 `unit.kills` —— 只有旧存档/旧复盘才缺 killTally。
 *      兜底而已：这个数以前只有「老兵不死」在维护，拿它当主数据源的话，
 *      没开那个包的对局里 MVP 永远是空的（这就是这个字段最初坏掉的原因）。
 *
 * 并列时取终局存活多的（"还站着"的更值得吹）。
 *
 * 不按 category 过滤掉建筑：军营、箭塔真的会杀人。把建筑排除掉会出现
 * "营地砍了 6 个，卡面却写没有击杀"——那比让建筑上榜更难看。
 */
function bestUnit(s: GameState, group: PlayerId[]): BattleCardData['mvp'] {
  const kills = new Map<string, number>();
  const tallies = group.map((p) => s.killTally?.[p]).filter((x) => !!x && Object.keys(x).length > 0);
  const hasTally = tallies.length > 0;

  if (hasTally) {
    // 同盟局把队友的击杀也并进来：卡是"我们这一边"的战报，不是某一个人的
    for (const tally of tallies) {
      for (const [type, n] of Object.entries(tally!)) {
        if (!n || n <= 0 || !s.unitTypes[type]) continue;
        kills.set(type, (kills.get(type) ?? 0) + n);
      }
    }
  } else {
    for (const p of group) {
      for (const u of unitsOf(s, p)) {
        if (!u.kills) continue;
        kills.set(u.type, (kills.get(u.type) ?? 0) + u.kills);
      }
    }
  }

  const aliveByType = new Map<string, number>();
  for (const p of group) {
    for (const u of unitsOf(s, p)) {
      aliveByType.set(u.type, (aliveByType.get(u.type) ?? 0) + 1);
    }
  }

  let best: { type: string; kills: number; alive: number } | null = null;
  for (const [type, n] of kills) {
    const alive = aliveByType.get(type) ?? 0;
    if (!best || n > best.kills || (n === best.kills && alive > best.alive)) {
      best = { type, kills: n, alive };
    }
  }
  if (!best || best.kills <= 0) return null;
  return { ...best, name: s.unitTypes[best.type]?.name ?? best.type };
}

export function buildBattleCard(s: GameState, me: PlayerId, build: string, moments?: BattleMoment[], view?: PlayerView): BattleCardData {
  const myTeam = teamOf(s, me);
  // 挑战结算仍以规则为准，敌方终局数字只统计本方实际看见的兵和城。
  const intel = view ? battleIntel(view, me) : s;
  /*
   * 轮数换算（2026-12-27）：`s.round` 是"走完一圈 +1"的轮号，开局就是 1。
   * `s.turn` 是行动序号，不能直接当回合写进卡面。
   * 破城/定局那一刻的轮数：从那一刻的行动序号反推——每过一整圈（席位数次行动）算一轮，
   * 和 `updateTopbar` 里老档兜底的算法一致。没有席位数信息就退回 `s.round`。
   */
  const seats = seatsOf(s).length || 2;
  const roundAtTurn = (turn: number): number => Math.max(1, Math.ceil(turn / seats));
  const roundNo = s.round && s.round > 0 ? s.round : roundAtTurn(s.turn);
  const mine = teamStats(intel, myTeam);
  const theirs = foeTeamsOf(s, me).map((g) => teamStats(intel, g));
  /*
   * 破城回合按**赢的那一队**算：输了也要能说清"对方第几回合破的城"。
   * 同盟局里"你"指的是整队，所以后面那句用 `myTeam.includes` 而不是 `by === me`。
   */
  const winTeam = s.winner ? teamOf(s, s.winner) : myTeam;
  const cap = firstCaptureTurn(intel, winTeam);
  const mvp = bestUnit(s, myTeam);
  const wall = moments?.find(e => e.kind === (winTeam.includes(me) ? 'breach' : 'loss'));
  /* 2026-12-27 用户（轮数口径）沿用，main 的战役时间 time 也留着 */
  const wallRound = wall ? (wall.round ?? roundAtTurn(wall.turn)) : null;
  const capRound = cap ? roundAtTurn(cap.turn) : null;
  const winTurn = wallRound ?? capRound ?? null;
  const time = campaignTime(s);

  const steps: string[] = [];
  steps.push(
    `开局：${earthW(s)}×${earthH(s)}，第 ${s.config.startEra ?? 1} 代起手` +
      ((s.config.expansionIds?.length ?? 0) > 0 ? `，${s.config.expansionIds!.length} 个扩展` : ''),
  );
  /*
   * 第 2 条「关键一步」：2026-12-27 用户——**要能由关卡外部改内容**。
   * 优先用关卡事件 `{ kind: 'claim' }` 写进 `levelState.claim` 的那条（比如"拿到世界上最锋利的法棍"）；
   * 没有 claim 才退回"破城/攻城"的自动推断，再没有才写"没有可确认的城池易手记录"。
   * main 的战役时间 `time` 优先（有 time 用 time，否则写「第 N 轮」）。
   */
  const claimed = s.levelState?.claim;
  if (claimed) {
    steps.push(claimed.text);
  } else if (wall) {
    steps.push(`${time || wall.time || `第 ${wallRound} 轮`} · ${wall.title} · ${wall.detail}`);
  } else if (cap) {
    steps.push(
      `${time || `第 ${capRound} 轮`}${winTeam.includes(me) ? '你' : '对方'}拿下第一座城：${cap.city}`,
    );
  } else {
    steps.push('没有可确认的城池易手记录');
  }
  /* 非战役对局：按轮（round）写，不再拿行动序号 turn 当「回合」 */
  const end = time ?? `第 ${roundNo} 轮`;
  const foeUnits = theirs.reduce((n, x) => n + x.units, 0);
  steps.push(view && s.fog
    ? `${end}定局 · 我方 ${mine.units} 兵，视野内敌军 ${foeUnits} 兵`
    : `${end}定局 · ${mine.units} 兵对 ${foeUnits} 兵，血量 ${mine.hp} 对 ${theirs.reduce((n, x) => n + x.hp, 0)}`);

  const evals = evaluateChallenges(s, me);
  const challenges: BattleCardChallenge[] | undefined =
    evals.length > 0
      ? evals.map(({ id, title, status, progressText }) => ({ id, title, status, progressText }))
      : undefined;

  return {
    winner: s.winner,
    me,
    // 按队判：同盟局里队友赢了也是"你赢了"，否则蓝方打开卡会看到"失败"
    iWon: s.winner ? sameTeam(s, s.winner, me) : false,
    board: `${earthW(s)}×${earthH(s)}`,
    campaignRule: campaignRuleName(s.config),
    ...(moments?.length ? { moments } : {}),
    ...(view && s.fog ? { limitedView: true } : {}),
    turns: roundNo,
    ...(time ? { time, breachTime: wall?.time } : {}),
    winTurn,
    mvp,
    steps,
    sides: [mine, ...theirs],
    seed: s.seed,
    build,
    ...(challenges ? { challenges } : {}),
  };
}

/** 卡面文案（复制到聊天框的那一份，和图上写的一致） */
export function battleCardText(d: BattleCardData): string {
  // 「胜利/失败」而不是「我赢了/我输了」：这段文字是拿去转发的，
  // 第一人称在别人手里会被读成他自己赢了/输了。
  const head = d.time
    ? (d.winner ? d.iWon ? '胜利' : '失败' : '平局') + ' · ' + d.time
    : d.winner
    ? d.iWon
      ? d.winTurn ? `胜利 · 第 ${d.winTurn} 轮破城` : `胜利 · 第 ${d.turns} 轮`
      : `失败 · 撑到第 ${d.turns} 轮`
    : `平局 · 打了 ${d.turns} 轮`;
  const chalLine =
    d.challenges && d.challenges.length > 0
      ? `困难挑战（★ ${d.challenges.filter((c) => c.status === 'pass').length}/${d.challenges.length}）：` +
        d.challenges
          .map((c) => `${c.status === 'pass' ? '★' : '☆'}${c.title}${c.progressText ? `(${c.progressText})` : ''}`)
          .join(' · ')
      : null;
  const lines = [
    `【战报】${head}`,
    `${d.campaignRule ? d.campaignRule + ' · ' : ''}${d.board} · 种子 ${d.seed} · v${d.build}`,
    ...(chalLine ? [chalLine] : []),
    d.mvp ? `MVP：${d.mvp.name}（击杀 ${d.mvp.kills}）` : 'MVP：这一局没有击杀',
    ...d.steps.map((x) => `· ${x}`),
    ...(d.moments ?? []).map(e => `${e.time ?? `第 ${e.round} 轮`} · 第 ${e.step} 步 · ${e.title} · ${e.detail}`),
    ...(d.limitedView ? ['敌情仅统计可见部分'] : []),
  ];
  return lines.join('\n');
}
