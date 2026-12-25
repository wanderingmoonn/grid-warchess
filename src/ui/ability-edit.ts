/**
 * 上帝模式「细则修改 → 能力管理」弹窗（2026-12-25 用户，第二版）。
 *
 * 2026-12-25 下午改版（用户）：
 *   · 每一个能力**就是一个按钮 / chip**（不再用大格子 + 勾选框），鼠标挪上去有 hover 提示
 *     （`title` = 能力的一句说明；先天能力还标明「先天」）；
 *   · **点一下已经有的能力 = 移除**（按钮上有个 × 标记）；**点下面能力列表里的 = 加入**；
 *   · 不再区分先天 / 后天：这个单位**此刻拥有的全部能力**都列在「已有能力」里，一视同仁；
 *     先天能力（兵种自带 `def.abilities`）被移除 = 记进 `unit.abilitiesOff`（后天屏蔽名单），
 *     单位能力合并时把它过滤掉；再从列表里点回来 = 从 `abilitiesOff` 里去掉；
 *   · 搜索框用 **IME 组字安全**的写法（组字中不刷新列表、不抢焦点——第一版每输入一个字符就
 *     重绘整个窗口、把输入法里的拼音塞进了输入框，2026-12-25 用户的 bug 报告）。
 */
import { allAbilities } from '../core/ability-registry.ts';
import { EXPANSIONS, expansionNameOf } from '../core/expansions.ts';
import type { GameState, Unit } from '../core/types.ts';

const esc = (t: string): string =>
  t.replace(/[&<>"]/g, (c) => (c === '&' ? '&amp;' : c === '<' ? '&lt;' : c === '>' ? '&gt;' : '&quot;'));

export interface AbilityEditOptions {
  /** 当前被编辑的单位（复制出来的快照——只读，不改原对象） */
  unit: Unit;
  /** 当前 state（查兵种名、兵种自带能力） */
  state: GameState;
  /** 真正加一条能力（main 走加能力函数）——返回是否成功 + 理由 */
  applyAdd: (abilityId: string) => { ok: boolean; reason?: string };
  /** 真正删一条能力（先天 / 后天由 main 判断怎么删） */
  applyRemove: (abilityId: string) => { ok: boolean; reason?: string };
  onClose?: () => void;
}

/** 这个单位**此刻拥有的全部能力**（先天兵种自带 + 后天 extraAbilities，减去被屏蔽的先天性） */
export function ownedAbilityIdsOf(s: GameState, u: Unit): { id: string; innate: boolean }[] {
  const defIds = s.unitTypes[u.type]?.abilities ?? [];
  const off = new Set(u.abilitiesOff ?? []);
  const out: { id: string; innate: boolean }[] = [];
  const seen = new Set<string>();
  for (const id of defIds) {
    if (off.has(id)) continue;
    if (seen.has(id)) continue;
    seen.add(id);
    out.push({ id, innate: true });
  }
  for (const id of u.extraAbilities ?? []) {
    if (seen.has(id)) continue;
    seen.add(id);
    out.push({ id, innate: false });
  }
  return out;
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

  /* 草稿：打开那一刻「已有能力」的 id 集合（点按钮只改它，点「完成」才落到 state） */
  let draft = ownedAbilityIdsOf(opts.state, opts.unit).map((x) => x.id);
  /* 每个 id 原本是先天还是后天（悬停提示用；草稿里新加的一律算后天） */
  const innate = new Map<string, boolean>();
  for (const x of ownedAbilityIdsOf(opts.state, opts.unit)) innate.set(x.id, x.innate);
  let note = '';
  let bad = false;
  let query = '';
  const unitName = opts.state.unitTypes[opts.unit.type]?.name ?? opts.unit.type;
  const groups = abilityGroupsOf(opts.state);
  const defOf = new Map<string, { id: string; name: string; summary: string }>();
  for (const g of groups) for (const a of g.items) defOf.set(a.id, a);
  const nameOf = (id: string): string => defOf.get(id)?.name ?? id;

  const close = (): void => {
    mask.remove();
    opts.onClose?.();
  };

  const body = (): string => {
    const q = query.trim().toLowerCase();
    const match = (a: { id: string; name: string; summary: string }): boolean =>
      !q || a.name.toLowerCase().includes(q) || a.id.toLowerCase().includes(q) || (a.summary ?? '').toLowerCase().includes(q);
    const pickedHtml = draft.length === 0
      ? `<div class="hint">这个单位身上还没有能力。</div>`
      : `<div class="chip-row">${draft
          .map((id) => {
            const d = defOf.get(id);
            const tag = innate.get(id) ? '先天' : '后天';
            const tip = `${d?.summary ?? ''}（${tag}；点一下移除）`.trim();
            return `<button type="button" class="chip god-item-chip god-ability-owned" data-act="ability-toggle" data-id="${esc(id)}" title="${esc(tip)}">${esc(nameOf(id))} ×</button>`;
          })
          .join('')}</div>`;
    const listHtml = groups
      .map((g) => ({ ...g, items: g.items.filter(match) }))
      .filter((g) => g.items.length > 0)
      .map(
        (g) => `<div class="exp-group">
          <div class="exp-group-head"><span>${esc(g.label)}</span><span class="hint">${g.items.length} 条</span></div>
          <div class="chip-row god-ability-list">
            ${g.items
              .map((a) => {
                const on = draft.includes(a.id);
                return `<button type="button" class="chip${on ? ' active' : ''}" data-act="ability-toggle" data-id="${esc(a.id)}" title="${esc(a.summary ?? '')}">${esc(a.name)}</button>`;
              })
              .join('')}
          </div>
        </div>`,
      )
      .join('');
    return `
      <p class="field-hint">点已有能力 = 移除；点下面能力列表 = 加入。改完点「完成」才真正生效。</p>
      ${note ? `<div class="${bad ? 'map-err' : 'map-ok'}">${esc(note)}</div>` : ''}
      <div class="god-group">
        <span class="god-label">已有能力<span class="hint">（${draft.length} 条）</span></span>
        ${pickedHtml}
      </div>
      <div class="recruit-search">
        <input type="search" class="recruit-search-input" data-ability-search value="${esc(query)}" placeholder="搜能力：名字 / 说明" autocomplete="off" spellcheck="false" />
      </div>
      <div class="exp-groups">${listHtml || `<div class="hint">没有匹配的能力。</div>`}</div>
    `;
  };

  /** 只重绘内容区（不碰搜索输入框），避免打字时丢焦点/吞输入 */
  const paint = (): void => {
    const prevBody = mask.querySelector<HTMLElement>('.modal-body');
    const scrollTop = prevBody?.scrollTop ?? 0;
    /* 保留搜索框 DOM（值 / 光标都不动），只重建它的兄弟节点 */
    const groupsHost = mask.querySelector<HTMLElement>('.exp-groups');
    const contentHost = mask.querySelector<HTMLElement>('.ability-edit-body');
    if (groupsHost && contentHost) {
      groupsHost.innerHTML = '';
      const tmp = document.createElement('div');
      tmp.innerHTML = body();
      while (tmp.firstChild) contentHost.insertBefore(tmp.firstChild, groupsHost);
      const newGroups = contentHost.querySelector<HTMLElement>('.exp-groups');
      if (newGroups) newGroups.replaceWith(groupsHost);
      if (prevBody) prevBody.scrollTop = scrollTop;
      return;
    }
    mask.innerHTML = `
      <div class="modal wide">
        <div class="modal-head">
          <h2>能力管理</h2>
          <p>编辑「${esc(unitName)}」身上的能力（先天、后天一视同仁）。</p>
        </div>
        <div class="modal-body"><div class="ability-edit-body">${body()}</div></div>
        <div class="modal-foot">
          <button class="btn" data-act="close">取消</button>
          <button class="btn btn-primary" data-act="done">完成</button>
        </div>
      </div>`;
  };

  /** 把草稿落到单位身上：先删掉草稿里没有的，再加草稿里有的 */
  const commit = (): { ok: boolean; reason?: string } => {
    const cur = ownedAbilityIdsOf(opts.state, opts.unit).map((x) => x.id);
    for (const id of cur) {
      if (!draft.includes(id)) {
        const r = opts.applyRemove(id);
        if (!r.ok) return r;
      }
    }
    for (const id of draft) {
      if (!cur.includes(id)) {
        const r = opts.applyAdd(id);
        if (!r.ok) return r;
      }
    }
    return { ok: true };
  };

  const toggle = (id: string): void => {
    if (draft.includes(id)) draft = draft.filter((x) => x !== id);
    else draft = [...draft, id];
    bad = false;
    note = '';
    paint();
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
    if (act === 'ability-toggle') {
      const id = actEl?.dataset.id;
      if (id) toggle(id);
    }
  });

  /* 搜索框：组字（中文输入法）期间**不刷新列表**——只记下组成中的拼音，
   * 等 compositionend / 非组字的 input 才过滤并重绘。第一版的 bug：input 里没判组字，
   * 每敲一个字母就把整个窗口重绘一遍，输入法把拼音直接塞进了输入框。 */
  let composing = false;
  mask.addEventListener('compositionstart', (e) => {
    const t = e.target as HTMLInputElement | null;
    if (t && t.hasAttribute('data-ability-search')) composing = true;
  });
  mask.addEventListener('compositionend', (e) => {
    const t = e.target as HTMLInputElement | null;
    if (!t || !t.hasAttribute('data-ability-search')) return;
    composing = false;
    query = t.value;
    paint();
  });
  mask.addEventListener('input', (e) => {
    const t = e.target as HTMLInputElement | null;
    if (!t || !t.hasAttribute('data-ability-search')) return;
    if (composing || (e as InputEvent).isComposing === true) return;
    query = t.value;
    paint();
  });

  paint();
  document.body.appendChild(mask);
  // 把焦点放搜索框后面（用户常直接搜）：不自动聚焦以免挡住弹窗；需要时点一下即可
}
