import { buildBattleCard } from '../core/battle-card.ts';
import type { BattleMoment } from '../core/battle-moments.ts';
import type { PlayerView } from '../core/fog.ts';
import { BUILD_VERSION } from '../core/build-info.ts';
import { buildMatchReport, reportFileName, reportJson, reportSignature, type LoggedAction, type MatchReport } from '../core/report.ts';
import { sealTimeline, timelineSummary, type MatchTimeline } from '../core/timeline.ts';
import type { GameState, PlayerId } from '../core/types.ts';
import { uploadReport } from '../net/reports.ts';
import { openBattleCard, type BattleCardCampaignMeta } from './battle-card.ts';
import type { PanelReport } from './panel.ts';
import { toast } from './toast.ts';

export function createMatchReportFlow(deps: {
  getState: () => GameState;
  getRecorder: () => MatchTimeline | null;
  getActionHistory: () => { actionLog: LoggedAction[] | null; actionDropped: number };
  getCardView?: (seat: PlayerId) => PlayerView;
  localResult?: (seat: PlayerId) => {
    moments?: BattleMoment[];
    retry: () => void;
    review: (step: number, report: MatchReport) => void;
  } | undefined;
  isReplaying: () => boolean;
  watching: () => boolean;
  me: () => PlayerId | null;
  render: () => void;
  /**
   * 「回路线图」要不要给、点了做什么（2026-12-05 步 4）。
   *
   * 返回 `null` ＝ 这一局不显示这个按钮（自由对局没有路线图可回、输了也不回）。
   * 判断放在 `main.ts`：那里才知道这一局打的是哪张关、赢没赢。
   *
   * 为什么不在这里判：这个文件只管"报告和战报卡"，让它认识章数据
   * 等于把"路线图"这个概念拖进一个和它无关的模块。
   */
  chapterBack?: () => { label: string; go: () => void } | null;
  /**
   * 「下一关」要不要给、点了做什么（2026-12-06）。
   *
   * 和 `chapterBack` 同一个道理：判断放在 `main.ts`（那里知道章数据），
   * 这里只管把按钮画出来。
   *
   * 返回 `null` ＝ 不给按钮。**分叉的关、章末的关都是 `null`**——
   * 有二选一的时候该让玩家回路线图自己挑。
   */
  chapterNext?: () => { label: string; go: () => void } | null;
  /** 战役结算荣誉演出信息（星级勋章与指挥官评语）。 */
  campaignMeta?: () => BattleCardCampaignMeta | null;
}) {
  const { getState, getRecorder, getActionHistory, isReplaying, watching, me, render, chapterBack, chapterNext, campaignMeta } = deps;

  /**
   * 「允许发送结算战报」这个开关本身。
   *
   * 默认关，存在本机：这是一次性的意愿，不该每打完一局都拿弹窗问一遍。
   * 但它只代表"允许"——真正的发送仍然要在结算卡上点一次按钮。
   */
  // 旧版会从本机详细记录推断许可，不能沿用。
  const REPORT_OPT_KEY = 'warchess.report.optin:v3';
  function loadReportOptIn(): boolean {
    try {
      return localStorage.getItem(REPORT_OPT_KEY) === '1';
    } catch {
      return false;
    }
  }
  let reportOptIn = loadReportOptIn();
  /**
   * 结算卡上那次上传走到哪一步。
   *
   * 只活在这次会话里：刷新页面就回到 idle，反正报告随时能重新生成。
   * 也刻意不做"失败自动重试"——传不上去就明说，别在后台偷偷再发一遍。
   */
  let reportSend: { status: 'idle' | 'sending' | 'done' | 'failed'; note?: string; howTo?: string } = {
    status: 'idle',
  };
  /** 上一份已结算对局的指纹：换了新的一局，上传状态就清回 idle */
  let reportSig = '';

  /**
   * 已经传过的那几局的指纹。
   *
   * 为什么要记：一局打完的存档会留在本机，刷新页面还能再看见结算卡——
   * 不记的话同一局能被传三遍，数据里就多出三个"一模一样的人"，
   * 统计出来的胜率立刻歪掉。留 20 个够用，也只占几十字节。
   */
  const REPORT_SENT_KEY = 'warchess.report.sent';
  function loadSentReports(): string[] {
    try {
      const raw = localStorage.getItem(REPORT_SENT_KEY);
      const list: unknown = raw ? JSON.parse(raw) : [];
      return Array.isArray(list) ? list.filter((x): x is string => typeof x === 'string') : [];
    } catch {
      return [];
    }
  }
  let reportSentSigs = loadSentReports();
  const pendingUploads = new Set<string>();

  function markReportSent(sig: string): void {
    reportSentSigs = [sig, ...reportSentSigs.filter((x) => x !== sig)].slice(0, 20);
    try {
      localStorage.setItem(REPORT_SENT_KEY, JSON.stringify(reportSentSigs));
    } catch {
      // 存不进去顶多下次再传一遍，不影响这一局
    }
  }

  /**
   * 当前对局的报告。
   *
   * 面板上的指纹和真正上传的那一份必须是同一个东西，所以在这里统一密封
   * （sealTimeline 会去掉内部用来做差分的单位表）。两处各建一次很容易漂。
   */
  function currentReport(): MatchReport {
    const state = getState();
    const recorder = getRecorder();
    const { actionLog, actionDropped } = getActionHistory();
    return buildMatchReport(state, new Date(), recorder ? sealTimeline(recorder) : null, actionLog, actionDropped);
  }

  function canShowReport(state = getState()): boolean {
    return !!state.winner && state.config.godMode !== true && !watching() && !isReplaying();
  }

  /**
   * 结算卡上的上传区块：一局打完才给。
   *
   * 三种情况不给：
   *   · 沙盒——那盘棋是摆出来试兵的（十个坦克打一个农民），交上去只会把数据搅浑；
   *   · 房间观战位——那不是你的对局，你也没法替两个当事人点头；
   *   · 还在打——没有结局的报告没有用。
   *
   * 双 AI 观战**给**：那正是最该被收集的一类数据（AI 自己打出来的平衡问题，
   * 人打十局也未必撞得上）。
   *
   * 顺手在这里做"换局就清状态"：render 每帧都会走到，不用在十几个
   * "开新局 / 读存档 / 联机同步"的地方各写一遍重置。
   */
  function reportPanel(): PanelReport | undefined {
    /*
     * 复盘里不给结算卡。
     *
     * 拖进来的那份报告**自己就有** `winner`，于是复盘一跳到终局帧，这块卡片就冒出来：
     * "这局的数据要不要捐出来"。按下去传的是别人那局（`currentReport()` 读的是 `state`）——
     * 等于替一个不知情的人签了同意书。这一条和观战位是同一条理由。
     */
    const state = getState();
    if (!canShowReport(state)) {
      reportSig = '';
      return undefined;
    }
    const sig = reportSignature(currentReport());
    if (sig !== reportSig) {
      reportSig = sig;
      // 这一局之前传过（刷新页面又看见结算卡），就别再让点一遍
      reportSend = reportSentSigs.includes(sig)
        ? { status: 'done', note: '这局已经上传过了，不用再传一遍' }
        : { status: pendingUploads.has(sig) ? 'sending' : 'idle' };
    }
    // 配置里说要记、但一帧都没有：中途刷新过（记录器在内存里）或者开了沙盒。
    // 不写这一句的话，玩家会以为"我明明勾了"，然后在数据里留下一个沉默的洞。
    const detail =
      timelineSummary(getRecorder()) ||
      (state.config.recordDetail === true
        ? '（这局没记下摘要：中途刷新过页面，或这一局是沙盒）'
        : '');
    return { optedIn: reportOptIn, detail, ...reportSend };
  }

  function handleReportOptIn(el: HTMLElement): void {
    // 勾选框的 checked 在这时候已经翻好了，照它存就行
    reportOptIn = el instanceof HTMLInputElement ? el.checked : !reportOptIn;
    try {
      localStorage.setItem(REPORT_OPT_KEY, reportOptIn ? '1' : '0');
    } catch {
      // 隐私模式下写不进去，本次会话内仍然生效
    }
    render();
  }

  /** 结算卡上要显示的和要发出去的必须是同一份：都从当前 state 现算 */
  function finishedReport() {
    return currentReport();
  }

  async function sendMatchReport(): Promise<void> {
    if (!canShowReport()) return;
    if (!reportOptIn) {
      toast('先勾上「允许发送结算战报」');
      return;
    }
    const sent = finishedReport();
    const sig = reportSignature(sent);
    if (pendingUploads.has(sig) || reportSentSigs.includes(sig)) return;
    pendingUploads.add(sig);
    reportSig = sig;
    reportSend = { status: 'sending' };
    render();

    const r = await uploadReport(sent);
    pendingUploads.delete(sig);
    if (r.ok) markReportSent(sig);
    if (reportSig !== sig || !canShowReport() || reportSignature(currentReport()) !== sig) return;
    reportSend = r.ok
      ? { status: 'done', note: r.note }
      : { status: 'failed', note: r.reason, howTo: r.howTo };
    render();
    toast(r.ok ? '这一局的数据已上传，谢谢' : '没传上去，报告还在，可以复制或下载');
  }

  /**
   * 复制到剪贴板。
   *
   * 有些环境没有 clipboard API（http 页面、部分旧浏览器），这时退成下载文件，
   * 而不是留一个点了没反应的按钮。
   */
  async function copyMatchReport(): Promise<void> {
    try {
      await navigator.clipboard.writeText(reportJson(finishedReport()));
      reportSend = { ...reportSend, note: '报告已复制到剪贴板，粘到哪都行' };
      render();
      toast('报告已复制');
    } catch {
      downloadMatchReport();
      toast('这个环境不让写剪贴板，改成下载文件');
    }
  }

  /**
   * 战报卡：一局打完才给。
   *
   * 用的是**当前**的 state（不是给系统看的那份报告）：卡面写的是"你这一局发生了什么"，
   * 两边字段故意不共用，免得为了报表好看去改玩家看到的话。
   */
  function openBattleCardFlow(): void {
    const state = getState();
    if (!state.winner) {
      toast('这局还没分出胜负，打完再来看');
      return;
    }
    /*
     * 上帝模式没有"我的一方"（`me()` 返回 null，见 main.ts 的 G1）——但上帝模式
     * 也不判胜负（checkWinner 直接返回 null），所以 `state.winner` 在上帝模式
     * 永远为假，上面那行就早退了。这里再兜一句，免得哪天"不判胜负"变成了
     * 可关的开关之后这里下标炸掉。
     */
    const seat = me();
    if (!seat) return;
    /*
     * 「回路线图」：这一局是路线图上的关就给（**赢了输了都给**——2026-12-15 用户：
     * 失败的战报卡也要有「回路线图」按钮）。
     * `chapterBack` 返回 null 就不显示（自由对局、教程局、复盘会是 null）。
     */
    const back = chapterBack?.() ?? null;
    const next = chapterNext?.() ?? null;
    const campaign = campaignMeta?.() ?? null;
    const local = deps.localResult?.(seat);
    const data = buildBattleCard(state, seat, BUILD_VERSION, local?.moments, deps.getCardView?.(seat));
    openBattleCard(data, document.body, {
      ...(!data.iWon && local ? { onRetry: local.retry } : {}),
      ...(local?.moments?.length ? { onReview: (step: number) => local.review(step, finishedReport()) } : {}),
      onCopied: () => toast('战报文字已复制'),
      ...(back ? { backLabel: back.label, onBack: back.go } : {}),
      ...(next ? { nextLabel: next.label, onNext: next.go } : {}),
      ...(campaign ? { campaign } : {}),
    });
  }

  function downloadMatchReport(): void {
    const rep = finishedReport();
    const blob = new Blob([reportJson(rep)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = reportFileName(rep);
    a.click();
    URL.revokeObjectURL(url);
    toast(`已导出 ${a.download}`);
  }

  return { reportPanel, handleReportOptIn, sendMatchReport, copyMatchReport, downloadMatchReport, openBattleCardFlow };
}
