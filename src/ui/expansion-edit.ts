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
 */
import { availableExpansions, expansionById } from '../core/expansions.ts';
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
  /** 当前对局的 state（读 expansionIds、刷新弹窗） */
  getState: () => GameState;
  /** 开关一条规则（包或子条目）——由 main 用 dispatch / applyAction 包装 */
  toggleRule: (ruleId: string, on: boolean) => ToggleRuleResult;
  onClose?: () => void;
}

export function openExpansionEdit(opts: ExpansionEditOptions): void {
  const mask = document.createElement('div');
  mask.className = 'modal-mask';

  let note = '';
  let bad = false;

  const close = (): void => {
    mask.remove();
    opts.onClose?.();
  };

  const renderCard = (e: ReturnType<typeof availableExpansions>[number], ids: readonly string[]): string => {
    const subs = (e.subRules ?? []).filter((r) => r.hidden !== true);
    const packOpen = ids.includes(e.id);
    const listed = subs.filter((r) => ids.includes(r.id));
    const partial = packOpen && listed.length > 0 && listed.length < subs.length;
    const subOn = (rid: string): boolean => (packOpen && !partial) || ids.includes(rid);
    const on = packOpen || subs.some((r) => ids.includes(r.id));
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
    const s = opts.getState();
    const ids = s.config.expansionIds;
    const all = availableExpansions();
    const groupedIds = new Set<string>();
    const blocks = EXP_CATS.map((cat) => {
      const list = all.filter((e) => cat.ids.has(e.id));
      for (const e of list) groupedIds.add(e.id);
      if (list.length === 0) return '';
      return `<div class="exp-group">
        <div class="exp-group-head"><span>${esc(cat.title)}</span></div>
        <div class="expansion-list expansion-grid">${list.map((e) => renderCard(e, ids)).join('')}</div>
      </div>`;
    }).filter(Boolean);
    const others = all.filter((e) => !groupedIds.has(e.id));
    if (others.length > 0) {
      blocks.push(`<div class="exp-group">
        <div class="exp-group-head"><span>奇幻与主题扩展</span></div>
        <div class="expansion-list expansion-grid">${others.map((e) => renderCard(e, ids)).join('')}</div>
      </div>`);
    }
    return `
      <p class="field-hint">这里改的是<b>这一局</b>启用的扩展包和子条目（对局中途开/关）。勾选后立刻生效。</p>
      ${note ? `<div class="${bad ? 'map-err' : 'map-ok'}">${esc(note)}</div>` : ''}
      <div class="exp-groups">${blocks.join('')}</div>`;
  };

  const paint = (): void => {
    mask.innerHTML = `
      <div class="modal wide">
        <div class="modal-head">
          <h2>修改扩展包</h2>
          <p>对局中途开 / 关扩展包和子条目。规则层面走「动态加载卸载」通道。</p>
        </div>
        <div class="modal-body">${body()}</div>
        <div class="modal-foot">
          <button class="btn btn-primary" data-act="close">完成</button>
        </div>
      </div>`;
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
    const input = target.closest<HTMLInputElement>('input[type="checkbox"][data-exp]');
    if (!input) return;
    const id = input.dataset.exp!;
    const on = input.checked;
    const res = opts.toggleRule(id, on);
    if (!res.ok) {
      bad = true;
      note = res.reason ?? '这条规则不能这样开关';
      paint();
      return;
    }
    bad = false;
    note = '';
    paint();
  });

  paint();
  document.body.appendChild(mask);
}

/* 导出给测试 / 未来复用：这个 id 是不是一个合法的包（避免未使用 import 报错） */
export const expansionNameById = (id: string): string | undefined => expansionById(id)?.name;
