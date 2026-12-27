/**
 * 对局报告：一局打完时，把"能用来调平衡的东西"抽出来。
 *
 * 这份东西存在的理由很直白：AI 强不强、哪个兵种偏贵、哪套扩展一开就一边倒，
 * 靠自己和朋友打那几十局是看不出来的。但**收数据不能顺手把人也收了**——
 * 所以这里刻意见字段：只留"这一局长什么样"，不留"这一局是谁在打"。
 *
 * 有意不带的（不是忘了）：
 *   · 玩家名（`players[p].name`）——一个昵称就够把人认出来了；
 *   · 房间码、席位令牌——那是这局对外的钥匙；
 *   · 每一步的操作流水——带时间戳的流水等于作息表；
 *   · 自定义兵种的说明文字——玩家自己写的，什么都有可能。
 *
 * 报告本身是纯函数产物，不联网、不读 localStorage，所以规则测试能直接断言
 * "里面不许出现某个名字"。真发不发，由界面那边问玩家。
 */

import { earthW, earthH, earthTiles } from './query.ts';
import { campaignRuleName } from './campaign-economy.ts';
import { isActiveCity } from './query.ts';
import { BUILD_VERSION } from './build-info.ts';
import { underConstruction } from './rules.ts';
import { timelineSummary, type MatchTimeline } from './timeline.ts';
import {
  seatsOf,
  type Action,
  type AiCallTrace,
  type AiPlanTrace,
  type AiSquadLog,
  type GameState,
  type MatchConfig,
  type PlayerId,
} from './types.ts';

/**
 * 报告格式版本。加字段不一定动它，改语义一定要动。
 *
 * 1 = 2026-10-28 那版（终局快照 + 可选 timeline v1）
 * 2 = 2026-11-02：加 `build` / `aiSides`，timeline 换成 v2（按席位、逐兵种战损与伤害）
 *
 * 为什么必须升：`timeline.samples` 的形状变了（A/B 两行 → sides 按席位）。
 * 光看 v 还是 1，分析脚本会拿新数据按老形状读，读出一片 undefined。
 */
export const REPORT_VERSION = 3;

/**
 * 玩家点"上传"时同意的那份说明的版本。
 *
 * 和 REPORT_VERSION 是两码事：那个说的是**数据结构**变没变，这个说的是
 * **告知与授权**变没变。改一句"可能用于训练模型"，就必须换一个版本号——
 * 否则事后无法说清"这条数据是他按哪一版说明同意的"。
 * 形状跟着数据库的 CHECK：YYYY-MM-DD.vN。
 */
/*
 * 同意书版本。**改了记录范围就必须换版本号**，否则事后说不清"他当时同意的是哪一版"。
 *
 * v1（2026-10-28）：终局快照 + 逐回合压缩摘要（兵力/城防/金币/身价）、出兵与行动次数。
 * v2（2026-11-04）：加上**动作序列**（每一步: 哪个兵走到哪、打了谁），
 *   目的是让这一局能在本地逐帧重放——报告从此可以回答"哪一手错了"，而不只是"比例是多少"。
 *   仍然不含玩家名、房间码、聊天内容。
 */
export const REPORT_CONSENT_VERSION = '2026-12-26.v3';

export interface ReportSide {
  /** 只写 A/B，不写名字 */
  side: PlayerId;
  cities: number;
  /** 非建筑单位数（兵） */
  units: number;
  buildings: number;
  /** 兵种 id -> 终局存活数。平衡分析真正要看的就是这个东西 */
  roster: Record<string, number>;
  gold: number;
  /** 金币以外的资源，按 id 记 */
  res: Record<string, number>;
  /** 各城时代，从高到低 */
  eras: number[];
  /** 终局总血量：一万个残血兵和一队满血兵是两回事 */
  hp: number;
}

/**
 * 一条动作 + 是谁走的。
 *
 * 为什么还要 `by`：`unitId` / `cityId` 能推出归属，但**推不出 END_TURN**——
 * 一个回合结束之后轮到谁，取决于先后手补偿、罚站、热座换手，光看动作顺序算不准。
 * 分析"人这一步怎么想的"和重放校验都要这个字段，所以记动作的时候就带上，
 * 而不是事后猜。
 *
 * 可选：2026-11-11 之前上传的 19 局没有它，读的时候按"能从 unitId 推"处理。
 */
export type LoggedAction = Action & { by?: PlayerId };

export interface MatchReport {
  v: number;
  /** 生成时间（ISO）。只用来判断"这批数据是不是同一波版本打的" */
  at: string;
  /**
   * 构建版本（package.json 的 version，构建时注入）。
   *
   * `at` 只能告诉你"什么时候打的"，告诉不了"打的哪一版"。10-28 到 11-02 之间
   * 改过海军、留痕、剑修、AI，三十几局混在一起做趋势是错的——切数据要按这个切。
   */
  build: string;
  seed: number;
  board: { w: number; h: number; terrain: Record<string, number> };
  campaignRule?: string;
  startEra: number;
  /**
   * 几个人在打（2/3/4）。
   *
   * 单独存一层，是因为 sides 的长度已经能看出来但**老数据看不出来**：
   * v1 时代的 sides 一律是两条，混进新数据后没法区分"两人局"和"三人局里有一家被吃掉"。
   */
  playerCount: number;
  expansions: string[];
  /** 兵种表的规模：装了几套自定义兵种，两批数据就没法直接比 */
  packSize: number;
  ai: { opponent: boolean; ally: boolean; level: string; commander: boolean; godMode: boolean };
  /**
   * AI 坐哪几席。
   *
   * 只有 opponent/ally 两个布尔时，"A 座赢了 22 局"这句话没法读：AI 在 B 座
   * 是人赢 AI，双 AI 观战就变成"先手 AI 赢了"。名单写明白，这类误读才不可能发生。
   */
  aiSides: PlayerId[];
  /** 打了多少次行动（不是"回合数"，一步一步数才对得上） */
  turns: number;
  winner: PlayerId | null;
  /** 终局还有几处工地：建造点数有没有拖慢节奏，看这个 */
  sites: number;
  logLines: number;
  sides: ReportSide[];
  /**
   * 这一局开打时**要求过**记录逐回合摘要吗。
   *
   * 和有没有 timeline 分开记：两者不一致就说明"勾了却没记上"，
   * 2026-10-28 出过一次这种事故（createMatch 重建 config 时漏了这个字段），
   * 当时光看数据完全看不出来，只能靠人回忆。有了这个字段，查 SELECT 就知道。
   */
  recordRequested: boolean;
  /**
   * 逐回合摘要 + 行动/出兵计数。
   *
   * 只有开局选择在本机记录详细数据的局才有，上传由单独的开关控制。
   * 报告里少一块，不影响其余字段的可比性（version 一样就能比）。
   */
  timeline?: MatchTimeline;
  /**
   * 动作序列（v3 起）。**这是整份报告里唯一能"重放"的东西**。
   *
   * 为什么非要有它：v2 之前的报告只有聚合量（造了什么、死了什么、伤害多少），
   * 能算"比例"，算不出"第 32 回合它干的那一手是不是错的"。于是数据分析只能
   * 产出猜测——2026-11-04 那次"经济单位吃三成伤害"的结论就是拿 3 局明细推的，
   * 照着改完反而更差。
   *
   * 有了它：seed + 配置 + 动作序列 = 完整一局，本地逐帧重放（引擎是确定性的），
   * 输掉的那一手可以直接定位、那个局面可以直接变成回归用例。
   *
   * 体积：一步约 50 字节，一局 800 步约 40 KB（库里有 256 KB 上限）。
   */
  actions?: LoggedAction[];
  /**
   * AI 的"想法"（计划当值 / 决战判决 / 编队上报）。
   *
   * 复盘是**逐条重放动作**，重放时不跑 AI，所以这些日志在复盘里天然是空的。
   * 想在看回放时知道"它当时在想什么"，只能整份存下来，UI 按回合查。
   * 设为可选：老报告没有这一块，读出来就是 undefined。
   */
  aiTrace?: {
    plans?: AiPlanTrace[];
    calls?: AiCallTrace[];
    squads?: AiSquadLog[];
  };
  /**
   * 开局那一份**完整配置**（v3 追加，可选）。
   *
   * 为什么非要有它：`seed` 只能重建"地图 + 城 + 开局兵"，重建不了"这一局都能造什么"。
   * 而复盘要把动作序列原样重放一遍，兵种表差一个 id，第 N 步的 `RECRUIT` 就会被拒，
   * 整条重放从此歪掉。
   *
   * 加字段不动 REPORT_VERSION：老分析脚本按已知字段读，多一个键不影响它们；
   * 而少了它只会让复盘退回"按种子重建"，那种情况下 `replay-file.ts` 会明说
   * "这是重建不是还原"，不会假装准确。
   *
   * 内容里没有任何"人"的信息——`MatchConfig` 是规则参数（尺寸、时代、扩展开关、
   * 兵种名单），玩家名在 `GameState.players`，从来不在这里。
   */
  config?: MatchConfig;
  /**
   * 开局有没有开迷雾。
   *
   * 它不在 `MatchConfig` 里（是 `GameState` 上的字段），但复盘要不要"只给一方视角"
   * 取决于它，所以单独记一格。
   */
  fog?: boolean;
  /**
   * 因为超过上限被丢掉的动作数。0 / 未设＝完整。
   *
   * 不静默截断：截断了要能从报告本身看出来，否则重放到一半对不上，
   * 会让人以为是重放器坏了（而不是这份日志本来就不全）。
   */
  actionsDropped?: number;
}

function countTerrain(s: GameState): Record<string, number> {
  const out: Record<string, number> = {};
  for (const t of earthTiles(s)) out[t.terrain] = (out[t.terrain] ?? 0) + 1;
  return out;
}

/**
 * 生成报告。
 *
 * `now` 可以传进来，测试里钉死时间才能比两次产物一样不一样；
 * 生产代码不传，用当前时间。
 */
export function buildMatchReport(
  s: GameState,
  now: Date = new Date(),
  timeline?: MatchTimeline | null,
  /** 动作序列（见 `MatchReport.actions`）：不传就不带这一块 */
  actions?: LoggedAction[] | null,
  actionsDropped = 0,
): MatchReport {
  const seats = seatsOf(s);
  const sides: ReportSide[] = seats.map((side) => {
    const mine = s.units.filter((u) => u.owner === side);
    const roster: Record<string, number> = {};
    let buildings = 0;
    let hp = 0;
    for (const u of mine) {
      const def = s.unitTypes[u.type];
      if (def?.category === 'building') buildings += 1;
      else roster[u.type] = (roster[u.type] ?? 0) + 1;
      hp += Math.max(0, u.hp);
    }

    const cities = s.cities.filter((c) => isActiveCity(c) && c.owner === side);
    const res: Record<string, number> = {};
    for (const [id, n] of Object.entries(s.players[side].res ?? {})) {
      if (typeof n === 'number') res[id] = n;
    }

    return {
      side,
      cities: cities.length,
      units: mine.length - buildings,
      buildings,
      roster,
      gold: s.players[side].gold,
      res,
      eras: cities.map((c) => c.era).sort((a, b) => b - a),
      hp,
    };
  });

  return {
    v: REPORT_VERSION,
    at: now.toISOString(),
    build: BUILD_VERSION,
    seed: s.seed,
    board: { w: earthW(s), h: earthH(s), terrain: countTerrain(s) },
    campaignRule: campaignRuleName(s.config),
    startEra: s.config.startEra,
    playerCount: seats.length,
    expansions: [...s.config.expansionIds],
    packSize: Object.keys(s.unitTypes).length,
    ...(s.aiPlanTrace || s.aiCalls || s.aiSquads
      ? {
          aiTrace: {
            ...(s.aiPlanTrace ? { plans: s.aiPlanTrace } : {}),
            ...(s.aiCalls ? { calls: s.aiCalls } : {}),
            ...(s.aiSquads ? { squads: s.aiSquads } : {}),
          },
        }
      : {}),
    ai: {
      opponent: s.config.aiOpponent === true,
      ally: s.config.aiAlly === true,
      level: s.config.aiLevel ?? 'advanced',
      commander: s.config.commanderMode === true,
      godMode: s.config.godMode === true,
    },
    // AI 代打哪几席。优先读 `aiSeats`（三家四家局只有它有值），
    // 老存档没有这个字段时退回两个布尔：ally＝A 由 AI 代打，opponent＝对面（B）是 AI。
    aiSides:
      s.config.aiSeats !== undefined
        ? [...s.config.aiSeats]
        : [...(s.config.aiAlly === true ? ['A' as PlayerId] : []), ...(s.config.aiOpponent === true ? ['B' as PlayerId] : [])],
    turns: s.turn,
    winner: s.winner,
    sites: s.units.filter((u) => underConstruction(u)).length,
    logLines: s.log.length,
    sides,
    recordRequested: s.config.recordDetail === true,
    // 只有真的采到帧才带上：一份 0 帧的摘要既占体积又误导分析
    // （"有 timeline 字段"会被当成"有曲线"）。真丢了就让它缺着，
    // 和 recordRequested 一对照就知道是"要求了却没记上"。
    ...(timeline && timeline.samples.length > 0 ? { timeline } : {}),
    // 完整配置：复盘靠它还原兵种池与全部规则开关。
    // 数组都浅拷一份——报告是会被序列化存下来的，别让它和活着的 config 共用一个引用
    config: {
      ...s.config,
      expansionIds: [...s.config.expansionIds],
      enabledUnits: [...s.config.enabledUnits],
      ...(s.config.disabledUnits ? { disabledUnits: [...s.config.disabledUnits] } : {}),
    },
    fog: s.fog === true,
    // 动作序列：没有就不带（没开详细记录时本来也记不到）
    ...(actions && actions.length > 0 ? { actions } : {}),
    ...(actions && actions.length > 0 && actionsDropped > 0 ? { actionsDropped } : {}),
  } satisfies MatchReport;
}

/** 给一局已经打过的对局做个指纹：用来判断"这局是不是已经传过了" */
/** 发送白名单与可回放的本机文件分开。自定义关卡、坐标、逐步动作和 AI 调试信息不发送。 */
export function balanceReport(r: MatchReport): MatchReport {
  const { v, at, build, seed, board, startEra, playerCount, expansions, packSize, ai, aiSides, turns,
    winner, sites, logLines, sides, recordRequested, timeline, fog } = r;
  return { v, at, build, seed, board, startEra, playerCount, expansions, packSize, ai, aiSides, turns,
    winner, sites, logLines, sides, recordRequested, ...(timeline ? { timeline } : {}), fog };
}

export function reportSignature(r: MatchReport): string {
  const tally = r.sides.map((x) => `${x.cities}-${x.units}-${x.hp}`).join('_');
  // 有没有逐回合摘要进指纹：同一局"详细版"和"精简版"是两份不同的东西，
  // 先传了精简版再传详细版不该被当成重复。摘要的**格式版本**也要进去——
  // v1 的 26 帧和 v2 的 26 帧是两套字段，混成一条会让分析时读出一半 undefined。
  const detail = r.timeline ? `+v${r.timeline.v}t${r.timeline.samples.length}` : '';
  return `${r.seed}:${r.turns}:${r.winner ?? '-'}:${tally}${detail}`;
}

/** 报告里那句"含多少逐回合数据"，给界面和日志用 */
export function reportDetailLine(r: MatchReport): string {
  return timelineSummary(r.timeline);
}

/**
 * 要发出去的正文。
 *
 * 缩进两格：玩家点「复制报告」时是能直接看懂的，
 * 而不是一坨压缩过的花括号——**能看，才谈得上同意**。
 */
export function reportJson(r: MatchReport): string {
  return JSON.stringify(r, null, 2);
}

/**
 * 下载用的文件名：只留 ASCII 字母数字和短横。
 *
 * 中文文件名在浏览器里没问题，但一进命令行、一进压缩包、一转手到别的系统
 * 就变成一串问号——而这份报告本来就是拿来发给别人的。
 */
export function reportFileName(r: MatchReport): string {
  const stamp = r.at.slice(0, 10);
  const who = r.winner ? r.winner.toLowerCase() : 'draw';
  return `warchess-${stamp}-${r.seed}-${who}.json`.replace(/[^\w.-]/g, '');
}
