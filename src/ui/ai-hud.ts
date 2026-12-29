import { aiEngines } from '../core/ai-loader.ts';
import type { ReplaySession } from '../core/replay-file.ts';
import type { GameState, PlayerId } from '../core/types.ts';

/**
 * v4 的三层面板：`?ai=v4` 或 `?debug=v4` 时出现。
 *
 * 2026-12-29 用户定：**观测永久开、显示才看参数**。这块面板是「显示」不是「观测」，
 * 所以仍然由 URL 参数控制（默认不显示，免得占画面）；观测本身（日志/记录）已在
 * main.ts 里永久开着。
 */
function v4HudWanted(): boolean {
  const q = new URLSearchParams(location.search);
  return q.get('ai') === 'v4' || q.get('debug') === 'v4';
}

export function createV4HudRenderer({ getState, hidden }: { getState: () => GameState; hidden?: () => boolean }): () => void {
  /**
   * v4 的三层面板。
   *
   * **按回合缓存**：`buildWorld` + `decide` + `constrain` 不便宜，而 render 每帧都跑。
   * 只有回合号 / 当前方 / 单位数 / 金币变了才重建（和 ai-v4 里的缓存同一个理由）。
   */
  let v4HudKey = '';
  let v4HudRequested = false;
  let v4Hud: (typeof import('./v4-hud.ts') & Pick<Awaited<ReturnType<typeof aiEngines.v4>>, 'v4Snapshot'>) | null = null;

  function renderV4Hud(state = getState()): void {
    if (!v4HudWanted()) return;
    if (hidden?.()) {
      document.getElementById('v4-hud')?.remove();
      v4HudKey = '';
      return;
    }
    if (!v4Hud) {
      if (v4HudRequested) return;
      v4HudRequested = true;
      void Promise.all([import('./v4-hud.ts'), aiEngines.v4()])
        .then(([hud, { v4Snapshot }]) => {
          v4Hud = { ...hud, v4Snapshot };
          renderV4Hud();
        })
        .catch((err) => console.warn('[ai] 无法加载 v4 调试面板', err));
      return;
    }
    const el = v4Hud.ensureV4Hud();
    /* 面板展示"当前这一方如果按 v4 走会怎么想"。轮到人时也能看——正好用来对照 */
    const me = state.current;
    const key = `${state.seed}:${state.turn}:${me}:${state.units.length}:${state.players[me]?.gold ?? 0}`;
    if (key === v4HudKey) return;
    v4HudKey = key;
    try {
      el.innerHTML = v4Hud.v4HudHtml(state, me, v4Hud.v4Snapshot(state, me));
    } catch (err) {
      /* 面板是调试工具：它自己出错不该把对局弄崩 */
      el.textContent = `v4 面板出错：${err instanceof Error ? err.message : String(err)}`;
    }
  }

  return renderV4Hud;
}

/**
 * 「AI 在想什么」小窗口（仅显式调试时使用，玩家视角的回看中始终关闭）。
 *
 * 数据全是 AI 自己写进局面的：
 *   · `aiPlanTrace` —— 计划排序层当值的是哪条、净权重多少；
 *   · `aiCalls`     —— 决战时机判"打"还是"发展"、投影比、行军回合；
 *   · `aiSquads`    —— 编队（几支、几人、队形散布、上报结论）。
 *
 * 回放时按**当前帧的回合**往回找最近一条，所以拖动进度条时它会跟着变。
 */
export function renderAiHud(state: GameState, replay: ReplaySession | null, hidden = false): void {
  const on = !hidden && new URLSearchParams(location.search).has('aihud');
  const old = document.getElementById('ai-hud');
  if (!on) {
    old?.remove();
    return;
  }
  const el =
    old ??
    (() => {
      const d = document.createElement('div');
      d.id = 'ai-hud';
      d.style.cssText =
        'position:fixed;right:10px;bottom:10px;z-index:99998;font:12px/1.6 ui-monospace,SFMono-Regular,Menlo,monospace;' +
        'background:rgba(16,18,22,.9);color:#dbe4ee;padding:10px 12px;border-radius:8px;white-space:pre;' +
        'pointer-events:none;max-width:48ch;box-shadow:0 6px 22px rgba(0,0,0,.4);border:1px solid rgba(255,255,255,.08)';
      document.body.appendChild(d);
      return d;
    })();

  const t = state.turn;
  /*
   * 回放里这些日志**不在 state 上**：重放只跑 applyAction，不跑 AI。
   * 所以优先读报告里带过来的那一份（`buildMatchReport` 存的 `aiTrace`）。
   */
  const tracePlans = replay?.aiTrace?.plans ?? state.aiPlanTrace;
  const traceCalls = replay?.aiTrace?.calls ?? state.aiCalls;
  const traceSquads = replay?.aiTrace?.squads ?? state.aiSquads;
  const lastOf = <T extends { turn: number; me: PlayerId }>(list: T[] | undefined, p: PlayerId): T | undefined =>
    [...(list ?? [])].reverse().find((x) => x.me === p && x.turn <= t);

  const lines: string[] = [`AI 想法 · t=${t}${replay ? ' · 回放' : ''}`];
  for (const p of ['A', 'B'] as PlayerId[]) {
    const plan = lastOf(tracePlans, p);
    const call = lastOf(traceCalls, p);
    const squad = lastOf(traceSquads, p);
    if (!plan && !call && !squad) continue;
    lines.push(`── ${p} ──`);
    if (plan) {
      const net = plan.net;
      const w = net
        ? ` ÷攻${net.attack.toFixed(2)} 经${net.econ.toFixed(2)}${net.advance !== undefined ? ` 推${net.advance.toFixed(2)}` : ''}`
        : '';
      lines.push(`计划 ${plan.plan ?? '无'}${w}`);
    }
    if (call) {
      const ratio = call.myPower / Math.max(1, call.foePower);
      lines.push(`决战 ${call.call === 'attack' ? '打' : '发展'} · 投影比 ${ratio.toFixed(2)} · 行军 ${call.marchTurns}`);
    }
    /* v4 把决定类型也记在队长上（`kind`），有就显示——它的三层链路口径和 v3 不同 */
    const kindOfTurn = (squad as { kind?: string } | undefined)?.kind;
    if (kindOfTurn) lines.push(`决定 ${kindOfTurn}${squad?.cityId ? ` · ${squad.cityId}` : ''}`);
    for (const sq of squad?.squads ?? []) {
      /* v4 的 `assemble`（集结）等价于 v3 的 `forming`（组队） */
      const stateName = sq.state === 'forming' || (sq.state as string) === 'assemble' ? '组' : '走';
      /*
       * 标出编队类型：之前只显示 id（`atk-3`），建造编队 `build-120` 会被当成
       * 另一种 atk；用户 2026-11-22 要求"不同种类的编队都要能看到"。
       */
      const kind = sq.role === 'build' ? '建造' : sq.role === 'defend' ? '防守' : '进攻';
      /* v4 多带的三样：要几个人、打谁、分几列（v3 的日志没有，读不到就不显示）
       * `columns` 是 2026-11-26 之后的名字；老回放里叫 `lanes`，两个都认。 */
      const extra: string[] = [];
      const q = sq as unknown as { want?: number; focusId?: string | null; columns?: number; lanes?: number };
      if (typeof q.want === 'number' && q.want > 0) extra.push(`要${q.want}人`);
      if (q.focusId) extra.push(`集火${q.focusId}`);
      const cols = typeof q.columns === 'number' ? q.columns : q.lanes;
      if (typeof cols === 'number' && cols > 1) extra.push(`${cols}列`);
      lines.push(
        `编队[${kind}] ${sq.id} ${stateName} ${sq.count}人 散${sq.spread} ${sq.note}${extra.length > 0 ? ` · ${extra.join(' ')}` : ''}`,
      );
    }
  }
  el.textContent = lines.length > 1 ? lines.join('\n') : `AI 想法 · t=${t}\n（这一帧没有 AI 记录）`;
}
