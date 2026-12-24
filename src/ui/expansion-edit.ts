/**
 * 上帝模式 →「修改扩展包…」弹窗（世界修改页的按钮打开）。
 *
 * 对局中途开 / 关扩展包和子条目：核心已经有「动态加载卸载」的能力
 * （`TOGGLE_RULE` 动作 → `planToggleRule` / `doToggleRule`），但上帝模式面板
 * 之前没有入口。这个弹窗只做展示 + 勾选，实际改动由调用方用 `applyAction(TOGGLE_RULE)` 去做。
 *
 * 口径和开局面板的扩展配置保持一致：
 *   · 只列 `availableExpansions()`（`hidden` 的探针不出现）；
 *   · 带子条目的包：一张父卡 + 子勾选框（`data-subrule` 标明归属）；
 *   · 父卡勾上 = 整包开；只勾部分子条目 = 写「包 id + 那几条」。
 *
 * 勾选先改**草稿**（`draftIds`），点「完成」才真正应用到这一局（2026-12-24 用户：
 * 每改一次就重绘会把滑条弹回最上面）。重绘时也会记住并恢复滚动位置。
 */
import { availableExpansions, isKnownRuleId, ruleOnIds } from '../core/expansions.ts';
import { planToggleRule } from '../core/rule-toggle.ts';
import type { GameState } from '../core/types.ts';

const esc = (t: string): string =>
  t.replace(/[&<>"]/g, (c) => (c === '&' ? '&amp;' : c === '<' ? '&lt;' : c === '>' ? '&gt;' : '&quot;'));

const EXP_CATS: ReadonlyArray<{ title: string; ids: ReadonlySet<string> }> = [
  { title: '时代与兵种包', ids: new Set(['pack-contemporary', 'armor-era7', 'armor-era8', 'era-arms', 'naval', 'air', 'space-age']) },
  { title: '地形与环境', ids: new Set(['seasons', 'city-works', 'night-raid', 'blackout']) },
  { title: '战术与规则机制', ids: new Set(['tactics']) },
];

export interface ToggleRuleResult {
  ok: boolean;
  reason?: string;
  state?: GameState;
}

export interface ExpansionEditOptions {
  /** 当前对局的 state（读 expansionIds） */
  getState: () => GameState;
  /** 开关一条规则（包或子条目）——由 main 用 applyAction 包装 */
  toggleRule: (ruleId: string, on: boolean) => ToggleRuleResult;
  onClose?: () => void;
}

export function openExpansionEdit(opts: ExpansionEditOptions): void {
  const mask = document.createElement('div');
  mask.className = 'modal-mask';

  /* 草稿：打开的这一刻的 expansionIds 副本；勾选只改它，点「完成」才落到 state */
  let draftIds: string[] = [...opts.getState().config.expansionIds];
  let note = '';
  let bad = false;

  const close = (): void => {
    mask.remove();
    opts.onClose?.();
  };

  const renderCard = (e: ReturnType<typeof availableExpansions>[number], ids: readonly string[]): string => {
    const subs = (e.subRules ?? []).filter((r) => r.hidden !== true);
    const packOn = ids.includes(e.id);
    const listed = subs.filter((r) => ids.includes(r.id));
    const partial = packOn && listed.length > 0 && listed.length < subs.length;
    const subOn = (rid: string): boolean => (packOn && !partial) || ids.includes(rid);
    const on = packOn || subs.some((r) => ids.includes(r.id));
    const subsHtml = subs.length === 0 ? '' : `
      <div class="expansion-sublist">
        ${subs.map((r) => {
          const rOn = subOn(r.id);
          return `<label class="expansion-subitem ${rOn ? 'on' : ''}">
            <input type="checkbox" data-exp="${esc(r.id)}" data-subrule="${esc(e.id)}" ${rOn ? 'checked' : ''} />
            <span><b>${esc(r.name)}</b> <span class="expansion-subnote">${esc(r.blurb ?? r.summary ?? '')}</span></span>
          </label>`;
        }).join('')}
      </div>`;
    return `
      <div class="expansion-item ${on ? 'on' : ''}">
        <label class="expansion-main">
          <input type="checkbox" data-exp="${esc(e.id)}" ${on ? 'checked' : ''} />
          <span class="expansion-body">
            <b>${esc(e.name)}</b>
            <span>${esc(e.blurb ?? e.summary ?? '')}</span>
          </span>
        </label>${subsHtml}
      </div>`;
  };

  const body = (): string => {
    const all = availableExpansions();
    const groupedIds = new Set<string>();
    const blocks = EXP_CATS.map((cat) => {
      const list = all.filter((e) => cat.ids.has(e.id));
      for (const e of list) groupedIds.add(e.id);
      if (list.length === 0) return '';
      return `<div class="exp-group">
        <div class="exp-group-head"><span>${esc(cat.title)}</span></div>
        <div class="expansion-list expansion-grid">${list.map((e) => renderCard(e, draftIds)).join('')}</div>
      </div>`;
    }).filter(Boolean);
    const others = all.filter((e) => !groupedIds.has(e.id));
    if (others.length > 0) {
      blocks.push(`<div class="exp-group">
        <div class="exp-group-head"><span>奇幻与主题扩展</span></div>
        <div class="expansion-list expansion-grid">${others.map((e) => renderCard(e, draftIds)).join('')}</div>
      </div>`);
    }
    return `
      <p class="field-hint">这里改的是<b>这一局</b>启用的扩展包和子条目（对局中途开/关）。改完点「完成」才真正应用。</p>
      ${note ? `<div class="${bad ? 'map-err' : 'map-ok'}">${esc(note)}</div>` : ''}
      <div class="exp-groups">${blocks.join('')}</div>`;
  };

  /** 重绘弹窗，但把滚动位置恢复回去（不然每勾一下就弹回最上面） */
  const paint = (): void => {
    const prevBody = mask.querySelector<HTMLElement>('.modal-body');
    const scrollTop = prevBody?.scrollTop ?? 0;
    mask.innerHTML = `
      <div class="modal wide">
        <div class="modal-head">
          <h2>修改扩展包</h2>
          <p>对局中途开 / 关扩展包和子条目。规则层面走「动态加载卸载」通道。</p>
        </div>
        <div class="modal-body">${body()}</div>
        <div class="modal-foot">
          <button class="btn btn-primary" data-act="done">完成</button>
        </div>
      </div>`;
    const nextBody = mask.querySelector<HTMLElement>('.modal-body');
    if (nextBody) nextBody.scrollTop = scrollTop;
  };

  /** 把草稿应用到这一局：按差异逐条走 TOGGLE_RULE（核心自己处理级联/前置） */
  const commit = (): { ok: boolean; reason?: string } => {
    /* 目标：让实际 state 的 expansionIds 变成 draftIds。
     * 做法：先关掉草稿里没有的、再打开草稿里有的，反复直到收敛
     * （关一个包会级联关掉依赖它的包，后面可能要再补开）。 */
    for (let guard = 0; guard < 64; guard++) {
      const cur = opts.getState().config.expansionIds;
      // 要关的：当前开着、但草稿里不该开的
      let changed = false;
      for (const id of [...cur]) {
        if (!isKnownRuleId(id)) continue;
        if (!ruleOnIds(draftIds, id)) {
          const r = opts.toggleRule(id, false);
          if (!r.ok) return { ok: false, reason: r.reason };
          changed = true;
          break; // 改完重读 state 再判断（一轮只动一条，避免拿旧 cur）
        }
      }
      if (changed) continue;
      // 要开的：草稿里有、但当前没开的
      for (const id of draftIds) {
        if (!isKnownRuleId(id)) continue;
        if (!ruleOnIds(cur, id)) {
          const r = opts.toggleRule(id, true);
          if (!r.ok) return { ok: false, reason: r.reason };
          changed = true;
          break;
        }
      }
      if (!changed) return { ok: true };
    }
    return { ok: true };
  };

  mask.addEventListener('click', (e) => {
    const target = e.target as HTMLElement;
    if (target === mask) {
      close();
      return;
    }
    const act = target.closest<HTMLElement>('[data-act]')?.dataset.act;
    if (act === 'done' || act === 'close') {
      if (act === 'done') {
        const res = commit();
        if (!res.ok) {
          bad = true;
          note = res.reason ?? '这条规则不能这样开关';
          paint();
          return;
        }
      }
      close();
      return;
    }
    const input = target.closest<HTMLInputElement>('input[type="checkbox"][data-exp]');
    if (!input) return;
    /* 只改草稿（和核心的 planToggleRule 同一套口径：开包补前置、关包级联关依赖），
     * 不碰 state、不重绘整张表，所以滑条不会跳回顶部。 */
    const id = input.dataset.exp!;
    const on = input.checked;
    const plan = planToggleRule(draftIds, id, on);
    if (!plan.ok) {
      bad = true;
      note = plan.reason;
      paint();
      return;
    }
    bad = false;
    note = '';
    draftIds = plan.ids;
    paint();
  });

  paint();
  document.body.appendChild(mask);
}
