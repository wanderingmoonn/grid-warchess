/**
 * 上帝模式「规则修改 → 能力管理」弹窗（2026-12-25 用户）。
 *
 * 仿「修改扩展包」弹窗（`expansion-edit.ts`）：点按钮打开一个窗口，在窗口里勾选/取消，
 * 点「完成」才真正改到当前单位身上（`extraAbilities`）。
 *
 *   · 只能编辑**当前选中单位**的后天能力（`extraAbilities`）；
 *   · 能力列表按来源包分组（和 god-panel 里的分组同源：`allAbilities()` + `EXPANSIONS`）；
 *   · 草稿（`draft` = 打开那一刻的 extraAbilities 副本）：点一下 toggle，不碰 state；
 *   · 点「完成」→ 按差异调 `applyAdd(abilityId)` / `applyRemove(abilityId)`（main 包一层
 *     `addExtraAbility` / `removeExtraAbility`，走撤销栈 + 存档）；
 *   · 关掉窗口 / 点遮罩 → 丢弃草稿，什么都不改。
 */
import { allAbilities } from '../core/ability-registry.ts';
import { EXPANSIONS, expansionNameOf } from '../core/expansions.ts';
import type { GameState, Unit } from '../core/types.ts';

const esc = (t: string): string =>
  t.replace(/[&<>"]/g, (c) => (c === '&' ? '&amp;' : c === '<' ? '&lt;' : c === '>' ? '&gt;' : '&quot;'));

export interface AbilityEditOptions {
  /** 当前被编辑的单位（复制出来做草稿——不直接改原对象） */
  unit: Unit;
  /** 当前 state（查兵种名等；不改） */
  state: GameState;
  /** 真正加一条能力（main 走 addExtraAbility）——返回是否成功 + 理由 */
  applyAdd: (abilityId: string) => { ok: boolean; reason?: string };
  /** 真正删一条能力（main 走 removeExtraAbility） */
  applyRemove: (abilityId: string) => { ok: boolean; reason?: string };
  onClose?: () => void;
}

function abilityGroupsOf(_s: GameState): Array<{ owner: string; label: string; items: Array<{ id: string; name: string; summary: string }> }> {
  const ownerByAbility = new Map<string, string>();
  for (const e of EXPANSIONS) {
    for (const a of e.abilities ?? []) if (!ownerByAbility.has(a.id)) ownerByAbility.set(a.id, e.id);
    for (const r of e.subRules ?? []) for (const a of r.abilities ?? []) if (!ownerByAbility.has(a.id)) ownerByAbility.set(a.id, e.id);
  }
  const labelOf = (owner: string): string => (owner === 'core' ? '功能' : expansionNameOf(owner) || owner);
  const groups = new Map<string, Array<{ id: string; name: string; summary: string }>>();
  for (const a of allAbilities()) {
    const owner = ownerByAbility.get(a.id) ?? 'core';
    const list = groups.get(owner) ?? [];
    list.push({ id: a.id, name: a.name, summary: a.summary ?? '' });
    groups.set(owner, list);
  }
  return [...groups.keys()]
    .sort((x, y) => (x === 'core' ? -1 : y === 'core' ? 1 : labelOf(x).localeCompare(labelOf(y), 'zh')))
    .map((owner) => ({
      owner,
      label: labelOf(owner),
      items: groups.get(owner)!.slice().sort((a, b) => a.name.localeCompare(b.name, 'zh')),
    }));
}

export function openAbilityEdit(opts: AbilityEditOptions): void {
  const mask = document.createElement('div');
  mask.className = 'modal-mask';

  /* 草稿：打开那一刻的 extraAbilities 副本；勾选只改它，点「完成」才落到 state */
  let draft: string[] = [...(opts.unit.extraAbilities ?? [])];
  let note = '';
  let bad = false;
  let query = '';
  const unitName = opts.state.unitTypes[opts.unit.type]?.name ?? opts.unit.type;
  const groups = abilityGroupsOf(opts.state);
  const nameOf = new Map<string, string>();
  for (const g of groups) for (const a of g.items) nameOf.set(a.id, a.name);

  const close = (): void => {
    mask.remove();
    opts.onClose?.();
  };

  const body = (): string => {
    const q = query.trim().toLowerCase();
    const match = (a: { id: string; name: string; summary: string }): boolean =>
      !q || a.name.toLowerCase().includes(q) || a.id.toLowerCase().includes(q) || (a.summary ?? '').toLowerCase().includes(q);
    const pickedHtml = draft.length === 0
      ? `<div class="hint">这个单位身上还没有后天能力。</div>`
      : `<div class="chip-row">${draft
          .map(
            (id) =>
              `<span class="chip god-item-chip" title="${esc(allAbilities().find((a) => a.id === id)?.summary ?? '')}">${esc(nameOf.get(id) ?? id)}<button class="btn btn-xs" data-act="ability-del" data-id="${esc(id)}" title="从单位身上移除">移除</button></span>`,
          )
          .join('')}</div>`;
    const listHtml = groups
      .map((g) => ({ ...g, items: g.items.filter(match) }))
      .filter((g) => g.items.length > 0)
      .map(
        (g) => `<div class="exp-group">
          <div class="exp-group-head"><span>${esc(g.label)}</span><span class="hint">${g.items.length} 条</span></div>
          <div class="expansion-list expansion-grid">
            ${g.items
              .map((a) => {
                const on = draft.includes(a.id);
                return `<label class="expansion-item ${on ? 'on' : ''}" title="${esc(a.summary ?? '')}">
                  <span class="expansion-body">
                    <input type="checkbox" data-ability="${esc(a.id)}" ${on ? 'checked' : ''} />
                    <b>${esc(a.name)}</b>
                  </span>
                </label>`;
              })
              .join('')}
          </div>
        </div>`,
      )
      .join('');
    return `
      <p class="field-hint">给「${esc(unitName)}」<b>加 / 删后天能力</b>（身上已有的能力）。勾选先改草稿，点「完成」才真正生效。</p>
      ${note ? `<div class="${bad ? 'map-err' : 'map-ok'}">${esc(note)}</div>` : ''}
      <div class="god-group">
        <span class="god-label">已有能力</span>
        ${pickedHtml}
      </div>
      <div class="recruit-search">
        <input type="search" class="recruit-search-input" data-ability-search value="${esc(query)}" placeholder="搜能力：名字 / 说明" autocomplete="off" spellcheck="false" />
      </div>
      <div class="exp-groups">${listHtml || `<div class="hint">没有匹配的能力。</div>`}</div>
    `;
  };

  const paint = (): void => {
    const prevBody = mask.querySelector<HTMLElement>('.modal-body');
    const scrollTop = prevBody?.scrollTop ?? 0;
    const prevQueryFocus = document.activeElement === mask.querySelector('[data-ability-search]');
    mask.innerHTML = `
      <div class="modal wide">
        <div class="modal-head">
          <h2>能力管理</h2>
          <p>编辑「${esc(unitName)}」身上的后天能力（能力池：全部能力）。</p>
        </div>
        <div class="modal-body">${body()}</div>
        <div class="modal-foot">
          <button class="btn" data-act="close">取消</button>
          <button class="btn btn-primary" data-act="done">完成</button>
        </div>
      </div>`;
    const nextBody = mask.querySelector<HTMLElement>('.modal-body');
    if (nextBody) nextBody.scrollTop = scrollTop;
    if (prevQueryFocus) {
      const inp = mask.querySelector<HTMLInputElement>('[data-ability-search]');
      if (inp) {
        inp.focus({ preventScroll: true });
        const end = inp.value.length;
        try { inp.setSelectionRange(end, end); } catch { /* 某些内核 type=search 不支持选区 */ }
      }
    }
  };

  /** 把草稿落到单位身上：先删掉草稿里没有的，再加草稿里有的（按 id 顺序） */
  const commit = (): { ok: boolean; reason?: string } => {
    for (const id of [...(opts.unit.extraAbilities ?? [])]) {
      if (!draft.includes(id)) {
        const r = opts.applyRemove(id);
        if (!r.ok) return r;
      }
    }
    for (const id of draft) {
      const r = opts.applyAdd(id);
      if (!r.ok) return r;
    }
    return { ok: true };
  };

  mask.addEventListener('click', (e) => {
    const target = e.target as HTMLElement;
    if (target === mask) {
      close();
      return;
    }
    const actEl = target.closest<HTMLElement>('[data-act]');
    const act = actEl?.dataset.act;
    if (act === 'done' || act === 'close') {
      if (act === 'done') {
        const res = commit();
        if (!res.ok) {
          bad = true;
          note = res.reason ?? '改不了这条能力';
          paint();
          return;
        }
      }
      close();
      return;
    }
    if (act === 'ability-del') {
      const id = actEl?.dataset.id;
      if (!id) return;
      draft = draft.filter((x) => x !== id);
      bad = false;
      note = '';
      paint();
    }
  });

  mask.addEventListener('change', (e) => {
    const input = e.target as HTMLInputElement | null;
    if (!input || input.dataset.ability === undefined) return;
    const id = input.dataset.ability;
    if (input.checked) {
      if (!draft.includes(id)) draft = [...draft, id];
    } else {
      draft = draft.filter((x) => x !== id);
    }
    bad = false;
    note = '';
    paint();
  });

  mask.addEventListener('input', (e) => {
    const input = e.target as HTMLInputElement | null;
    if (!input || !input.hasAttribute('data-ability-search')) return;
    query = input.value;
    paint();
  });

  paint();
  document.body.appendChild(mask);
}
