/**
 * 「反馈」面板：对局打到一半发现不对劲，随手拍一张快照传上来。
 *
 * 为什么这件事要单独做一层面板，而不是塞进结算卡：
 *
 *   · 结算卡只在**打完**出现，而 bug 恰恰发生在"打不下去"的时候——
 *     攻城伤害算错、兵卡在水里、AI 不动了，这时候棋还没结束；
 *   · 找 bug 要的是"当时那一刻的现场"，隔十分钟再复述就只剩一句"它就卡住了"。
 *
 * 所以入口固定在顶栏，任何时候都能点。面板里只做三件事：
 * 写一句话、决定要不要带逐回合摘要、上传（或复制出来自己发）。
 *
 * 隐私口径写在同一屏上，不折叠、不藏在链接后面：这份快照**带名字和坐标**，
 * 和结算时那份匿名数据不是一回事。看得见，才谈得上同意。
 */

import type { GameState } from '../core/types.ts';
import { BUILD_VERSION } from '../core/build-info.ts';
import type { MatchTimeline } from '../core/timeline.ts';
import {
  buildSnapshot,
  snapshotFileName,
  snapshotHeadline,
  snapshotJson,
  type BugSnapshot,
} from '../core/snapshot.ts';
import { fetchSnapshotById, uploadSnapshot } from '../net/snapshots.ts';

function esc(raw: string): string {
  return raw
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

export interface FeedbackOptions {
  /** 取当前局面。面板开着的时候 AI 可能还在走，所以每次用的时候现取 */
  current: () => GameState;
  /** 逐回合摘要（没勾「记录详细数据」时是 null） */
  timeline: () => MatchTimeline | null;
}

export function openFeedbackPanel(opts: FeedbackOptions, host: HTMLElement = document.body): void {
  const mask = document.createElement('div');
  mask.className = 'modal-mask';

  // 逐回合摘要这一局有没有，是打开面板时就定下来的：中途不会有人再去勾它
  const hasTimeline = (opts.timeline()?.samples.length ?? 0) > 0;
  let note = '';
  let withTimeline = false;
  let reviewed: BugSnapshot | null = null;
  let busy = false;
  let result = '';
  let resultBad = false;

  const close = () => mask.remove();

  const paint = () => {
    const s = reviewed?.state ?? opts.current();
    mask.innerHTML = `
      <div class="modal feedback-modal">
        <div class="modal-head">
          <h2>报告问题</h2>
          <p>把这一盘棋的现场拍下来。带上完整局面，收到的人把文本粘进存档槽的「导入…」就能还原到同一手。</p>
        </div>

        <div class="modal-body">
          <div class="fb-summary">
            <b>${esc(snapshotHeadline(s))}</b>
            <!--
              两个版本号都印出来，缺一不可（2026-12-04 用户要求）：
                · 程序版本 BUILD_VERSION：玩家玩的是哪一版
                · 存档版本 s.version：这份局面的形状是第几代
              另加 writtenBy：这局是**哪一版程序**开的。收报告时靠它区分
              "老程序写的（正常）"和"新程序写的但读不开（迁移器有 bug）"。
            -->
            <span>种子 ${s.seed} · 程序 ${esc(BUILD_VERSION)} · 存档 v${s.version}${
              s.writtenBy && s.writtenBy !== 'unknown' ? ` · 开局于 ${esc(s.writtenBy)}` : ''
            }</span>
          </div>

          <label class="fb-field">
            <span class="fb-label">发生了什么（可选）</span>
            <textarea class="fb-text" data-field="note" rows="3" maxlength="500" ${reviewed ? 'readonly' : ''}
              placeholder="例：攻城时投石车打城墙，伤害算成了 0 / 这个兵卡在水里走不动 / AI 第 3 回合就不动了">${esc(note)}</textarea>
          </label>

          ${
            hasTimeline
              ? `<label class="fb-check">
                   <input type="checkbox" data-field="with-timeline" ${reviewed ? 'disabled' : ''} ${withTimeline ? 'checked' : ''} />
                   <span>附带本机记录的回合摘要（兵力变化、生产和战损）</span>
                 </label>`
              : `<div class="fb-hint">这一局没开「记录详细数据」，所以只有当前局面，没有逐回合曲线。下次开新局时在战役页勾上就有。</div>`
          }

          <div class="fb-hint fb-privacy">
            本次反馈用于复现故障。<b>完整局面</b>包含双方玩家名、单位位置、血量、地图坐标和规则，
            以及最近 60 条游戏日志。发送时会附问题描述、程序版本、测试批次和随机浏览器代号。
            不会开启自动诊断或战报上传。确认前可检查下方数据或只复制到本机。
          </div>
          ${reviewed ? `<label class="fb-field"><span>即将发送的棋局快照</span>
            <textarea class="fb-text" readonly data-field="snapshot-preview" rows="6">${esc(snapshotJson(reviewed))}</textarea>
          </label>` : ''}

          ${result ? `<div class="fb-result ${resultBad ? 'is-bad' : 'is-ok'}">${esc(result)}</div>` : ''}
        </div>

        <div class="modal-foot">
          <button class="btn" data-act="close">关闭</button>
          <input class="level-say-input" data-look-id placeholder="按编号查看 #" style="width:110px">
          <button class="btn" data-act="look">查看</button>
          <button class="btn" data-act="copy">复制 JSON</button>
          ${reviewed ? '<button class="btn" data-act="edit" ' + (busy ? 'disabled' : '') + '>返回修改</button>' : ''}
          <button class="btn btn-primary" data-act="${reviewed ? 'send-snapshot' : 'upload'}" ${busy ? 'disabled' : ''}>
            ${busy ? '上传中…' : reviewed ? '确认发送本次现场' : '预览上传内容'}
          </button>
        </div>
      </div>
    `;
  };

  const take = () => {
    // 用的时候现拍：面板可能开着，AI 又走了好几步
    const s = opts.current();
    return buildSnapshot(s, {
      note,
      timeline: withTimeline ? opts.timeline() : null,
    });
  };

  mask.addEventListener('click', (e) => {
    const target = e.target as HTMLElement;
    if (target === mask) {
      close();
      return;
    }
    const act = target.closest<HTMLElement>('[data-act]')?.dataset.act;
    if (act === 'close') {
      close();
      return;
    }
    if (act === 'copy') {
      const snap = reviewed ?? take();
      const text = snapshotJson(snap);
      const done = () => {
        result = `已复制（${Math.round(text.length / 1024)}KB），可以直接发给作者`;
        resultBad = false;
        paint();
      };
      // 剪贴板在非 https / 老浏览器里会直接抛，退回到一个能全选的输入框
      navigator.clipboard?.writeText(text).then(done).catch(() => {
        const name = snapshotFileName(snap);
        const w = window.open('', '_blank');
        if (w) {
          w.document.title = name;
          w.document.body.innerHTML = `<pre style="white-space:pre-wrap;font:12px monospace">${esc(text)}</pre>`;
        } else {
          window.prompt('复制下面的内容：', text);
        }
        done();
      });
      return;
    }
    if (act === 'look') {
      /*
       * 按编号看一条反馈（2026-11-19）。
       *
       * 快照表不给客户端读权限，只有 `warchess_snapshot_get(id)` 这个函数
       * 能按 id 取单条（见 sql/warchess_snapshot_get.sql）。这条入口的意义：
       * 玩家上传后拿到 `#12`，直接在这里输入就能看到云端那份内容，
       * 不用整个 JSON 复制粘贴。
       */
      const input = mask.querySelector<HTMLInputElement>('[data-look-id]');
      const id = Number((input?.value ?? '').replace(/[^0-9]/g, ''));
      if (!id) {
        result = '先填编号（上传成功后会显示 #编号）';
        resultBad = true;
        paint();
        return;
      }
      result = `正在查 #${id}…`;
      resultBad = false;
      paint();
      void fetchSnapshotById(id).then((row) => {
        if (!row) {
          result = `查不到 #${id}：函数没建（先跑 sql/warchess_snapshot_get.sql），或者这条不存在`;
          resultBad = true;
        } else {
          result = `#${id} · ${row.build} · ${row.headline}\n${row.note || '（没有写描述）'}`;
          resultBad = false;
        }
        paint();
      });
      return;
    }
    if (act === 'edit' && !busy) {
      reviewed = null;
      result = '';
      paint();
      return;
    }
    if (act === 'upload' && !busy) {
      // 冻结预览内容，防止 AI 在两次点击之间走棋，导致实际发送的局面改变。
      reviewed = JSON.parse(snapshotJson(take())) as BugSnapshot;
      result = '';
      paint();
      mask.querySelector<HTMLTextAreaElement>('[data-field="snapshot-preview"]')?.focus();
      return;
    }
    if (act === 'send-snapshot' && reviewed) {
      if (busy) return;
      busy = true;
      result = '';
      const snap = reviewed;
      paint();
      void uploadSnapshot(snap).then((res) => {
        busy = false;
        if (res.ok) {
          /*
           * 上传成功后**自动把摘要复制到剪贴板**（2026-11-19）。
           *
           * 为什么：开发者那头不一定能直接查库（工具不在），
           * 而玩家最省事的接力方式就是"上传 → 粘贴给我"。
           * 摘要只含编号/版本/回合/描述，不含整份快照，粘起来不臃肿。
           */
          const digest = [
            res.id ? `#${res.id}` : '#（无编号）',
            `build=${snap.build}`,
            `turn=${snap.turns}`,
            snap.note ? `问题：${snap.note}` : '（没写描述）',
          ].join(' · ');
          navigator.clipboard?.writeText(digest).catch(() => {});
          result = res.duplicate
            ? '这条刚刚已经传过了，云端只留一份'
            : res.id
              ? `已上传 #${res.id}，摘要已复制到剪贴板，直接粘给开发者就行。`
              : res.note ?? '已上传（云端没回行号，但写入成功）。';
          resultBad = false;
          // 传成功了就把描述清空：下一次通常是另一个问题
          note = '';
          reviewed = null;
        } else {
          result = [res.reason, res.howTo].filter(Boolean).join('；');
          resultBad = true;
        }
        paint();
      });
      return;
    }
  });

  mask.addEventListener('input', (e) => {
    const el = e.target as HTMLTextAreaElement;
    if (el.dataset.field === 'note') note = el.value;
  });

  mask.addEventListener('change', (e) => {
    const el = e.target as HTMLInputElement;
    if (el.dataset.field === 'with-timeline') withTimeline = el.checked;
  });

  paint();
  host.appendChild(mask);
}
