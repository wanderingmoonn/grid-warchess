/**
 * 游戏内原生百科弹窗（P1 产品化升级）。
 *
 * 数据完全与引擎同源（`UNIT_TYPES` / `EXPANSIONS` / `allAbilities()` / `TERRAIN_INFO` / `manualBooks`）：
 * - 战中随时点击「规则手册」或按 `F1` 呼出，不中断当前对局、不强制跳出新标签页；
 * - 支持全局实时搜索、按时代/本局筛选兵种、双兵种并排数值对比、词条机制检索、地形速查；
 * - 保留「离线规则册」页签，可一键在新标签页打开完整静态 `manual*.html`（兼容开发者模式）。
 */
import { eraDef, UNIT_TYPES, isPseudoUnit } from '../core/config.ts';
import { isExpansionHidden } from '../core/channel.ts';
import { EXPANSIONS, normalizeExpansionIds } from '../core/expansions.ts';
import { allAbilities, abilityById } from '../core/ability-registry.ts';
import { TERRAIN_INFO } from '../core/info.ts';
import { TERRAIN_DEFS } from '../core/terrain-defs.ts';
import type { Terrain, UnitTypeDef } from '../core/types.ts';
import { manualBooks } from './books.ts';
import { unitThumbHtml } from './unit-thumb.ts';
import { uiIcon } from './icons.ts';
import { manualGateOpen, allManualTermGates, allManualUnitGates, type ManualGate } from '../core/manual-lock.ts';

export interface EncyclopediaOptions {
  /** 当前对局已启用的扩展包 ID 列表 */
  enabledExpansions: string[];
  /** 当前对局可用的全部兵种（含自定义/扩展注入） */
  activeUnits?: Record<string, UnitTypeDef>;
  /** 开发者模式：离线分册打开不涂黑开发版 */
  dev?: boolean;
  /** 初始搜索关键词（预留给战中词条跳转） */
  initialQuery?: string;
  /** 初始页签 */
  initialTab?: 'units' | 'abilities' | 'terrain' | 'books';
  host?: HTMLElement;
  /**
   * 已通关的关卡 id 集合（百科也要涂黑，设计原意不能被百科泄题）。
   * 不传 = 当作一关都没通：带解锁条件的词条/数值一律按涂黑处理。
   * main 调用时传 `clearedLevelIds(CHAPTERS, clearedSet(readProgress(localStorage)))`。
   */
  clearedLevels?: ReadonlySet<string>;
}

interface UnitEntry {
  def: UnitTypeDef;
  source: string;
  inMatch: boolean;
}

interface AbilityEntry {
  id: string;
  name: string;
  summary: string;
  sourceId: string;
  sourceName: string;
  inMatch: boolean;
}

interface TerrainEntry {
  id: Terrain;
  info: (typeof TERRAIN_INFO)[Terrain];
  sourceId: string;
  sourceName: string;
  inMatch: boolean;
}

/** 扩展专属地貌归属表（其余均为本体地貌） */
const TERRAIN_PACK: Partial<Record<Terrain, { id: string; name: string }>> = {
  shadow: { id: 'dark-turmoil', name: '黑暗动乱' },
  void: { id: 'space-age', name: '太空时代' },
  regolith: { id: 'space-age', name: '太空时代' },
  crater: { id: 'space-age', name: '太空时代' },
  deck: { id: 'space-age', name: '太空时代' },
  wreck: { id: 'space-age', name: '太空时代' },
};

const TERRAIN_SWATCH: Partial<Record<Terrain, string>> = {
  plain: 'var(--plain)',
  forest: 'var(--forest)',
  hill: 'var(--hill)',
  mountain: 'var(--mountain)',
  water: 'var(--water)',
  deep: 'var(--deep)',
  shallow: 'var(--shallow)',
  bridge: 'var(--bridge)',
  city: 'var(--city)',
  plateau: 'var(--plateau)',
  valley: 'var(--valley)',
  marsh: 'var(--marsh)',
  dune: 'var(--dune)',
  regolith: 'var(--regolith)',
  crater: 'var(--crater)',
  void: 'var(--void)',
  deck: 'var(--deck)',
  wreck: 'var(--wreck)',
  lava: 'var(--lava)',
  volcano: 'var(--volcano)',
};

function esc(s: string): string {
  return s
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;');
}

function collectAllUnits(enabledIds: string[], activeUnits?: Record<string, UnitTypeDef>): UnitEntry[] {
  const normEnabled = new Set(normalizeExpansionIds(enabledIds));
  const map = new Map<string, UnitEntry>();

  for (const def of Object.values(UNIT_TYPES)) {
    if (isPseudoUnit(def.id) || def.legacy) continue;
    map.set(def.id, { def, source: '本体', inMatch: !activeUnits || Boolean(activeUnits[def.id]) });
  }
  for (const exp of EXPANSIONS) {
    if (!exp.units) continue;
    const isOn = normEnabled.has(exp.id);
    if (isExpansionHidden(exp) && !isOn) continue;
    for (const def of exp.units) {
      if (isPseudoUnit(def.id) || def.legacy) continue;
      if (!map.has(def.id)) {
        map.set(def.id, { def, source: exp.name, inMatch: isOn || Boolean(activeUnits?.[def.id]) });
      }
    }
  }
  if (activeUnits) {
    for (const def of Object.values(activeUnits)) {
      if (isPseudoUnit(def.id) || def.legacy || map.has(def.id)) continue;
      map.set(def.id, { def, source: '本局专属', inMatch: true });
    }
  }

  return [...map.values()].sort((a, b) => a.def.era - b.def.era || a.def.cost - b.def.cost || a.def.name.localeCompare(b.def.name, 'zh'));
}

function collectAllAbilities(enabledIds: string[], activeUnits?: Record<string, UnitTypeDef>): AbilityEntry[] {
  const normEnabled = new Set(normalizeExpansionIds(enabledIds));
  const usedInActive = new Set<string>();
  if (activeUnits) {
    for (const def of Object.values(activeUnits)) {
      for (const abId of def.abilities ?? []) usedInActive.add(abId);
    }
  }
  const ownerMap = new Map<string, { sourceId: string; sourceName: string; enabled: boolean }>();
  for (const exp of EXPANSIONS) {
    if (!exp.abilities?.length) continue;
    const enabled = normEnabled.has(exp.id);
    if (isExpansionHidden(exp) && !enabled) continue;
    for (const ab of exp.abilities) {
      if (!ownerMap.has(ab.id)) {
        ownerMap.set(ab.id, { sourceId: exp.id, sourceName: exp.name, enabled });
      }
    }
  }

  return allAbilities()
    .map((a): AbilityEntry => {
      const own = ownerMap.get(a.id);
      if (own) {
        return {
          id: a.id,
          name: a.name,
          summary: a.summary || '',
          sourceId: own.sourceId,
          sourceName: own.sourceName,
          inMatch: own.enabled || usedInActive.has(a.id),
        };
      }
      return {
        id: a.id,
        name: a.name,
        summary: a.summary || '',
        sourceId: 'core',
        sourceName: '本体',
        inMatch: true,
      };
    })
    .sort((a, b) => {
      if (a.sourceId === 'core' && b.sourceId !== 'core') return -1;
      if (b.sourceId === 'core' && a.sourceId !== 'core') return 1;
      return a.sourceName.localeCompare(b.sourceName, 'zh') || a.name.localeCompare(b.name, 'zh');
    });
}

function collectAllTerrains(enabledIds: string[]): TerrainEntry[] {
  const normEnabled = new Set(normalizeExpansionIds(enabledIds));
  return (Object.entries(TERRAIN_INFO) as Array<[Terrain, (typeof TERRAIN_INFO)[Terrain]]>)
    /* hidden 的测试地形（`TerrainDef.hidden`）不在百科地形页列出来 */
    .filter(([id]) => (TERRAIN_DEFS[id] as { hidden?: boolean } | undefined)?.hidden !== true)
    .map(([id, info]) => {
    const pack = TERRAIN_PACK[id];
    if (pack) {
      return { id, info, sourceId: pack.id, sourceName: pack.name, inMatch: normEnabled.has(pack.id) };
    }
    return { id, info, sourceId: 'core', sourceName: '本体', inMatch: true };
  });
}

function eraNameOf(era: number): string {
  return eraDef(era)?.name ?? `时代 ${era}`;
}

/**
 * 逐字涂黑（照规则书 `maskText`：每个字一块黑格、标点保留，看得出这一条有多长却读不出是什么）。
 * 百科里收容物原本该涂黑的词条全展出来了，要收口成一个来源。
 */
function maskText(text: string): string {
  let out = '';
  for (const ch of text) {
    if (/\s/.test(ch)) out += ' ';
    else if (/[\p{L}\p{N}]/u.test(ch)) out += '<span class="m-black"></span>';
    else out += esc(ch);
  }
  return out;
}

/**
 * 一块被锁住的内容：外面是涂黑块 `<span class="m-black">`，原文放 `<template>` 里（和规则书同一套）。
 * 判定同出自 `manualGateOpen`：条件没满足就只给黑块，原文放 `<template>` 里——
 * 普通看页面的玩家看不见、悬停拿不到、搜索也不搜它。
 */
function lockHtml(gate: ManualGate | undefined, raw: string, cleared: ReadonlySet<string>): string {
  if (!gate) return raw;
  if (cleared.has('*') || manualGateOpen(gate, cleared)) return raw;
  return `<span class="wiki-locked" title="通关后解锁"><span class="m-black" aria-label="未解锁"></span><template>${raw}</template></span>`;
}

/**
 * 被锁住的一段内容：涂黑 + 原文放 `<template>`。`state` 决定怎么显示：
 *   · 'open'   = 解锁了（或压根没锁）→ 原文 
 *   · 'locked' = 没解锁 → 只有一块黑
 */
function termLocked(termKey: string, cleared: ReadonlySet<string>): boolean {
  if (cleared.has('*')) return false;
  const gate = allManualTermGates()[termKey];
  return !!gate && !manualGateOpen(gate, cleared);
}

/**
 * 地形说明（`note`）要不要锁。
 *
 * 地形上挂的能力里**不是「异常场」**的那些还在锁着 → 整条说明锁着（涂黑）。
 * 「异常场」现在还没有关卡能解锁（`GATE_NEVER`），它不该拖着整张地形卡永远锁住
 * ——C-4 通了以后献祭池的「献祭」要放出来。所以这里跳过 `*-anomaly-field` 这条能力。
 */
function terrainNoteLocked(abilities: readonly string[], cleared: ReadonlySet<string>): boolean {
  return abilities.some((ab) => !ab.endsWith('-anomaly-field') && termLocked(`ab-${ab}`, cleared));
}

/**
 * 这个兵种在该扩展的解锁表里被锁住的列：
 * 规则书的兵种表按列锁（名称/攻/甲/血/移/射/视/图标/特性），百科的详情卡/列表也要照同一张表涂黑。
 * 只认**自己来源包**的 manualUnlocks（雕像/蜡像/老人/孽蜥都在收容包名下）。
 */
function unitGatesOf(defId: string): Record<string, ManualGate> | undefined {
  return allManualUnitGates()[defId] as Record<string, ManualGate> | undefined;
}

function thumbOf(def: UnitTypeDef): string {
  /* 雕像 / 增殖蜡像的图标是现场生成的（随机美术池），百科这里没有单位可借，
     直接借用「民兵」的美术资源来画对应图标（雕像保持灰度，和棋盘一致） */
  let html = unitThumbHtml({ type: def.artId ?? def.id, owner: 'A', size: 42 }, def.name);
  if (!html && (def.id === 'statue' || def.id === 'wax-effigy')) {
    html = unitThumbHtml({ type: 'militia', owner: 'A', size: 42, mono: def.id === 'statue' }, def.name);
  }
  if (html) return html;
  return `<span class="wiki-glyph">${esc(def.short || def.name.slice(0, 1))}</span>`;
}

export function openEncyclopedia(opts: EncyclopediaOptions): () => void {
  const host = opts.host ?? document.body;
  const doc = host.ownerDocument;
  const win = doc.defaultView ?? window;

  // 避免重复打开多份百科
  const existing = host.querySelector('.wiki-mask');
  if (existing) existing.remove();

  /* 开发者模式（规则书不涂黑）= 百科也不涂黑；平时按通关记录来（不传 = 一关没通） */
  const cleared: ReadonlySet<string> = opts.dev ? new Set(['*']) : (opts.clearedLevels ?? new Set());
  const allUnits = collectAllUnits(opts.enabledExpansions, opts.activeUnits);
  const abilities = collectAllAbilities(opts.enabledExpansions, opts.activeUnits);
  const terrains = collectAllTerrains(opts.enabledExpansions);
  const books = manualBooks(opts.enabledExpansions);

  let tab: 'units' | 'abilities' | 'terrain' | 'books' = opts.initialTab ?? 'units';
  let query = (opts.initialQuery ?? '').trim();
  let eraFilter = 0; // 0 = 全部
  let abilityPackFilter = 'all';
  let scope: 'match' | 'all' = 'match';
  let selectedUnitId: string | null = allUnits.find((u) => u.inMatch)?.def.id ?? allUnits[0]?.def.id ?? null;
  const compareIds: string[] = [];

  const mask = doc.createElement('div');
  mask.className = 'modal-mask wiki-mask';
  mask.setAttribute('role', 'dialog');
  mask.setAttribute('aria-modal', 'true');
  mask.setAttribute('aria-label', '战棋百科');

  mask.innerHTML = `
    <div class="wiki-shell">
      <header class="wiki-head">
        <div class="wiki-title-group">
          <h2 class="wiki-title">战棋百科</h2>
          <span class="wiki-sub">数据与当前引擎实时同步</span>
        </div>
        <div class="wiki-search-box">
          <input type="search" class="wiki-search" data-wiki-search placeholder="搜索兵种、词条、地形或效果…" value="${esc(query)}" />
        </div>
        <div class="wiki-head-actions">
          <button type="button" class="wiki-btn-ghost" data-wiki-ext title="在新标签页打开完整静态核心规则书">离线完整册 ↗</button>
          <button type="button" class="wiki-close" data-wiki-close data-act="cancel" aria-label="关闭百科">${uiIcon('close')}</button>
        </div>
      </header>

      <div class="wiki-tabs" role="tablist">
        <button type="button" class="wiki-tab" data-wiki-tab="units" role="tab">兵种图鉴 <em data-count="units">${allUnits.length}</em></button>
        <button type="button" class="wiki-tab" data-wiki-tab="abilities" role="tab">词条机制 <em data-count="abilities">${abilities.length}</em></button>
        <button type="button" class="wiki-tab" data-wiki-tab="terrain" role="tab">地形地貌 <em data-count="terrain">${terrains.length}</em></button>
        <button type="button" class="wiki-tab" data-wiki-tab="books" role="tab">离线分册 <em data-count="books">${books.length}</em></button>
      </div>

      <div class="wiki-body" data-wiki-body></div>
    </div>
  `;

  const bodyEl = mask.querySelector<HTMLElement>('[data-wiki-body]')!;
  const searchInput = mask.querySelector<HTMLInputElement>('[data-wiki-search]')!;

  function renderUnitDetail(entry: UnitEntry | undefined): string {
    if (!entry) return '<div class="wiki-empty">点击左侧任意兵种查看详情</div>';
    const d = entry.def;
    const inCmp = compareIds.includes(d.id);
    const gates = unitGatesOf(d.id);
    const g = (col: string): ManualGate | undefined => gates?.[col];
    /* 百科也要涂黑（按扩展的 manualUnlocks 表，和规则书同一套条件） */
    const colName = lockHtml(g('名称'), esc(d.name), cleared);
    const colIcon = lockHtml(g('图标'), thumbOf(d), cleared);
    const abs = (d.abilities ?? []).map((id) => abilityById(id)).filter((a): a is NonNullable<typeof a> => Boolean(a));
    const absHtml = abs.length > 0
      ? `
          <div class="wiki-ability-list">
            <h4>特性词条</h4>
            ${abs.map((a) => {
              /* 词条被锁：整条只出一块黑，原文放 template 里 */
              if (termLocked(`ab-${a.id}`, cleared)) {
                return `<div class="wiki-ab-item" data-term-locked="1"><b>${maskText(a.name)}</b><p>${maskText(a.summary || '')}</p><template><b>${esc(a.name)}</b><p>${esc(a.summary || '')}</p></template></div>`;
              }
              return `<div class="wiki-ab-item"><b>${esc(a.name)}</b><p>${esc(a.summary || '')}</p></div>`;
            }).join('')}
          </div>
        `
      : (g('特性') && !manualGateOpen(g('特性'), cleared)
        ? '<p class="wiki-muted"><span class="wiki-locked" title="通关后解锁"><span class="m-black" aria-label="未解锁"></span></p>'
        : '<p class="wiki-muted">该单位无额外特殊词条。</p>');
    const stat = (col: string, raw: string): string => lockHtml(g(col), raw, cleared);
    return `
      <div class="wiki-detail-card">
        <div class="wiki-detail-head">
          <div class="wiki-detail-thumb">${colIcon}</div>
          <div class="wiki-detail-meta">
            <h3>${colName}</h3>
            <div class="wiki-tags">
              <span>${esc(eraNameOf(d.era))}</span>
              <span>${esc(entry.source)}</span>
              ${d.summonedOnly ? '<span class="is-special">不可常规建造</span>' : ''}
            </div>
          </div>
          <button type="button" class="wiki-cmp-btn ${inCmp ? 'is-on' : ''}" data-wiki-cmp="${esc(d.id)}">
            ${inCmp ? '移出对比' : '+ 加入对比'}
          </button>
        </div>

        <div class="wiki-stat-grid">
          <div><small>造价</small><b>${d.cost > 0 ? `${d.cost} 金` : '—'}</b></div>
          <div><small>生命</small><b>${stat('血', String(d.maxHp))}</b></div>
          <div><small>护甲</small><b>${stat('甲', String(d.armor))}</b></div>
          <div><small>攻击</small><b>${stat('攻', `${d.atk}${d.burst && d.burst > 1 ? ` ×${d.burst}` : ''}`)}</b></div>
          <div><small>射程</small><b>${stat('射', String(d.range))}</b></div>
          <div><small>移动</small><b>${stat('移', String(d.move))}</b></div>
          <div><small>视野</small><b>${stat('视', String(d.vision))}</b></div>
          <div><small>溅射</small><b>${d.splash ? `${d.splash} 格` : '—'}</b></div>
        </div>

        ${absHtml}
      </div>
    `;
  }

  function renderCompareBar(): string {
    if (compareIds.length === 0) return '';
    const pair = compareIds.map((id) => allUnits.find((u) => u.def.id === id)).filter((u): u is UnitEntry => Boolean(u));
    if (pair.length === 0) return '';
    const [a, b] = pair;
    const diff = (va: number, vb: number, lowerBetter = false): [string, string] => {
      if (va === vb) return ['', ''];
      const aWin = lowerBetter ? va < vb : va > vb;
      return [aWin ? 'is-win' : 'is-lose', aWin ? 'is-lose' : 'is-win'];
    };
    const colKey: Record<string, string> = { 生命: '血', 护甲: '甲', 攻击: '攻', 射程: '射', 移动: '移' };
    const row = (label: string, va: number, vb: number, lowerBetter = false) => {
      const [ca, cb] = diff(va, vb, lowerBetter);
      const key = colKey[label];
      const ga = key ? unitGatesOf(a!.def.id)?.[key] : undefined;
      const gb = key ? unitGatesOf(b!.def.id)?.[key] : undefined;
      const sa = ga && !manualGateOpen(ga, cleared) ? maskText(String(va)) : String(va);
      const sb = gb && !manualGateOpen(gb, cleared) ? maskText(String(vb)) : String(vb);
      const caFinal = sa === String(va) ? ca : '';
      const cbFinal = sb === String(vb) ? cb : '';
      return `<div class="wiki-cmp-row"><span class="${caFinal}">${sa}</span><small>${label}</small><span class="${cbFinal}">${sb}</span></div>`;
    };
    return `
      <div class="wiki-cmp-drawer">
        <div class="wiki-cmp-head">
          <b>兵种对比（${pair.length}/2）</b>
          <button type="button" class="wiki-link-btn" data-wiki-cmp-clear>清空</button>
        </div>
        ${pair.length === 1 && a ? `
          <div class="wiki-cmp-wait">已选 <b>${esc(a.def.name)}</b>，再选一个兵种即可并排对比数值。</div>
        ` : a && b ? `
          <div class="wiki-cmp-names">
            <span>${esc(a.def.name)}</span>
            <em>VS</em>
            <span>${esc(b.def.name)}</span>
          </div>
          <div class="wiki-cmp-rows">
            ${row('造价', a.def.cost, b.def.cost, true)}
            ${row('生命', a.def.maxHp, b.def.maxHp)}
            ${row('护甲', a.def.armor, b.def.armor)}
            ${row('攻击', a.def.atk, b.def.atk)}
            ${row('射程', a.def.range, b.def.range)}
            ${row('移动', a.def.move, b.def.move)}
          </div>
        ` : ''}
      </div>
    `;
  }

  function syncTabCounts(): void {
    const unitCount = scope === 'match' ? allUnits.filter((u) => u.inMatch).length : allUnits.length;
    const abCount = scope === 'match' ? abilities.filter((a) => a.inMatch).length : abilities.length;
    const terCount = scope === 'match' ? terrains.filter((t) => t.inMatch).length : terrains.length;
    const setCount = (key: string, n: number) => {
      const el = mask.querySelector<HTMLElement>(`[data-count="${key}"]`);
      if (el) el.textContent = String(n);
    };
    setCount('units', unitCount);
    setCount('abilities', abCount);
    setCount('terrain', terCount);
  }

  function renderBody(): void {
    syncTabCounts();
    for (const btn of mask.querySelectorAll<HTMLButtonElement>('[data-wiki-tab]')) {
      const active = btn.dataset.wikiTab === tab;
      btn.classList.toggle('is-active', active);
      btn.setAttribute('aria-selected', String(active));
    }

    const q = query.toLowerCase();

    if (tab === 'units') {
      const filtered = allUnits.filter((u) => {
        if (scope === 'match' && !u.inMatch) return false;
        if (eraFilter > 0 && u.def.era !== eraFilter) return false;
        if (!q) return true;
        if (u.def.name.toLowerCase().includes(q) || u.def.id.toLowerCase().includes(q) || u.source.toLowerCase().includes(q)) return true;
        return (u.def.abilities ?? []).some((id) => {
          const ab = abilityById(id);
          if (!ab) return false;
          /* 被锁的词条不参与搜索（否则搜「凝视」能从兵种卡片反推出来） */
          if (termLocked(`ab-${id}`, cleared)) return false;
          return ab.name.toLowerCase().includes(q) || (ab.summary ?? '').toLowerCase().includes(q);
        });
      });

      const activeEntry = filtered.find((u) => u.def.id === selectedUnitId) ?? filtered[0];
      if (activeEntry) selectedUnitId = activeEntry.def.id;

      bodyEl.innerHTML = `
        <div class="wiki-filters">
          <div class="wiki-filter-group">
            <button type="button" class="wiki-chip ${scope === 'match' ? 'is-on' : ''}" data-wiki-scope="match">本局可用</button>
            <button type="button" class="wiki-chip ${scope === 'all' ? 'is-on' : ''}" data-wiki-scope="all">全图鉴</button>
          </div>
          <div class="wiki-filter-group">
            <button type="button" class="wiki-chip ${eraFilter === 0 ? 'is-on' : ''}" data-wiki-era="0">全时代</button>
            ${[1, 2, 3, 4, 5, 6, 7, 8].map((e) => `<button type="button" class="wiki-chip ${eraFilter === e ? 'is-on' : ''}" data-wiki-era="${e}">E${e}</button>`).join('')}
          </div>
        </div>
        <div class="wiki-split">
          <div class="wiki-unit-grid">
            ${filtered.length === 0 ? '<div class="wiki-empty">没有找到匹配的兵种</div>' : filtered.map((u) => {
              const ug = unitGatesOf(u.def.id);
              const lg = (k: string, raw: string): string => lockHtml(ug?.[k], raw, cleared);
              return `
              <button type="button" class="wiki-unit-card ${u.def.id === selectedUnitId ? 'is-selected' : ''} ${compareIds.includes(u.def.id) ? 'is-compared' : ''}" data-wiki-unit="${esc(u.def.id)}">
                <div class="wiki-unit-thumb">${lg('图标', thumbOf(u.def))}</div>
                <div class="wiki-unit-info">
                  <b>${lg('名称', esc(u.def.name))}</b>
                  <small>E${u.def.era} · ${u.def.cost > 0 ? `${u.def.cost}金` : '特殊'} · 攻${lg('攻', String(u.def.atk))} 血${lg('血', String(u.def.maxHp))}</small>
                </div>
              </button>`;
            }).join('')}
          </div>
          <aside class="wiki-detail-pane">
            ${renderUnitDetail(activeEntry)}
            ${renderCompareBar()}
          </aside>
        </div>
      `;
      return;
    }

    if (tab === 'abilities') {
      const scoped = abilities.filter((a) => scope === 'all' || a.inMatch);
      const packOrder: Array<{ id: string; name: string; count: number }> = [];
      for (const a of scoped) {
        let g = packOrder.find((p) => p.id === a.sourceId);
        if (!g) {
          g = { id: a.sourceId, name: a.sourceName, count: 0 };
          packOrder.push(g);
        }
        g.count += 1;
      }
      if (abilityPackFilter !== 'all' && !packOrder.some((p) => p.id === abilityPackFilter)) {
        abilityPackFilter = 'all';
      }

      const filtered = scoped.filter((a) => {
        if (abilityPackFilter !== 'all' && a.sourceId !== abilityPackFilter) return false;
        if (!q) return true;
        if (termLocked(`ab-${a.id}`, cleared)) {
          /* 被锁的词条：搜索只能靠来源名/包名匹配，不能靠被涂黑的名字或正文 */
          return a.sourceName.toLowerCase().includes(q);
        }
        return a.name.toLowerCase().includes(q) || a.id.toLowerCase().includes(q) || a.sourceName.toLowerCase().includes(q) || a.summary.toLowerCase().includes(q);
      });

      const grouped = new Map<string, { name: string; items: AbilityEntry[] }>();
      for (const a of filtered) {
        let bucket = grouped.get(a.sourceId);
        if (!bucket) {
          bucket = { name: a.sourceName, items: [] };
          grouped.set(a.sourceId, bucket);
        }
        bucket.items.push(a);
      }

      bodyEl.innerHTML = `
        <div class="wiki-filters">
          <div class="wiki-filter-group">
            <button type="button" class="wiki-chip ${scope === 'match' ? 'is-on' : ''}" data-wiki-scope="match">本局可用</button>
            <button type="button" class="wiki-chip ${scope === 'all' ? 'is-on' : ''}" data-wiki-scope="all">全图鉴</button>
          </div>
          <div class="wiki-filter-group">
            <button type="button" class="wiki-chip ${abilityPackFilter === 'all' ? 'is-on' : ''}" data-wiki-ab-pack="all">全部分组</button>
            ${packOrder.map((p) => `<button type="button" class="wiki-chip ${abilityPackFilter === p.id ? 'is-on' : ''}" data-wiki-ab-pack="${esc(p.id)}">${esc(p.name)} (${p.count})</button>`).join('')}
          </div>
        </div>
        <div class="wiki-scroll">
          ${filtered.length === 0 ? '<div class="wiki-empty">没有匹配的词条</div>' : [...grouped.values()].map((g) => `
            <section class="wiki-group">
              <header class="wiki-group-head">
                <h4>${esc(g.name)}</h4>
                <span>${g.items.length} 条</span>
              </header>
              <div class="wiki-group-grid">
                ${g.items.map((a) => {
                  const locked = termLocked(`ab-${a.id}`, cleared);
                  const body = `<b>${esc(a.name)}</b><p>${esc(a.summary || '暂无详细说明')}</p>`;
                  if (locked) {
                    return `<div class="wiki-term-card wiki-term-locked" data-term-locked="1">
                      <div class="wiki-term-head"><b>${maskText(a.name)}</b></div>
                      <p>${maskText(a.summary || '暂无详细说明')}</p>
                      <template>${body}</template>
                    </div>`;
                  }
                  return `
                  <div class="wiki-term-card">
                    <div class="wiki-term-head">
                      <b>${esc(a.name)}</b>
                      <button type="button" class="wiki-link-btn" data-wiki-find-ab="${esc(a.name)}">查相关兵种 →</button>
                    </div>
                    <p>${esc(a.summary || '暂无详细说明')}</p>
                  </div>`;
                }).join('')}
              </div>
            </section>
          `).join('')}
        </div>
      `;
      return;
    }

    if (tab === 'terrain') {
      const scoped = terrains.filter((t) => scope === 'all' || t.inMatch);
      /* 被锁的地形（有**会露给玩家**的能力还锁着）说明正文不能参与搜索——否则搜「逆时针」也能把螺旋路翻出来。
       * 「异常场」永远是 GATE_NEVER（不给玩家看），它不算这把尺子：否则献祭池通了 C-4 也永远锁着。 */
      const noteSearchable = (id: Terrain, t: TerrainEntry['info']): string => {
        const abs = (TERRAIN_DEFS[id] as { abilities?: string[] } | undefined)?.abilities ?? [];
        return terrainNoteLocked(abs, cleared) ? '' : t.note;
      };
      const filtered = scoped.filter(({ id, info: t, sourceName }) => !q || t.name.toLowerCase().includes(q) || sourceName.toLowerCase().includes(q) || noteSearchable(id, t).toLowerCase().includes(q) || t.cost.toLowerCase().includes(q) || t.defense.toLowerCase().includes(q));

      const grouped = new Map<string, { name: string; items: TerrainEntry[] }>();
      for (const item of filtered) {
        let bucket = grouped.get(item.sourceId);
        if (!bucket) {
          bucket = { name: item.sourceName, items: [] };
          grouped.set(item.sourceId, bucket);
        }
        bucket.items.push(item);
      }

      bodyEl.innerHTML = `
        <div class="wiki-filters">
          <div class="wiki-filter-group">
            <button type="button" class="wiki-chip ${scope === 'match' ? 'is-on' : ''}" data-wiki-scope="match">本局可用</button>
            <button type="button" class="wiki-chip ${scope === 'all' ? 'is-on' : ''}" data-wiki-scope="all">全图鉴</button>
          </div>
        </div>
        <div class="wiki-scroll">
          ${filtered.length === 0 ? '<div class="wiki-empty">没有匹配的地形</div>' : [...grouped.values()].map((g) => `
            <section class="wiki-group">
              <header class="wiki-group-head">
                <h4>${esc(g.name)}地貌</h4>
                <span>${g.items.length} 种</span>
              </header>
              <div class="wiki-group-grid">
                ${g.items.map(({ id, info: t }) => {
                  /* 地形上挂的能力**锁着**（规则书还黑着）→ 地貌卡的说明也锁着（和规则书同一把尺子）：
                   * 螺旋路要等它的关卡、献祭池要通 C-4。规则书里地形说明从没按「永远显示」印过，
                   * 百科地形页以前却直接全露（用户 2026-12-30 报「游戏里能看到规则书还锁着的机制」）。 */
                  const noteLocked = terrainNoteLocked((TERRAIN_DEFS[id] as { abilities?: string[] } | undefined)?.abilities ?? [], cleared);
                  return `
                  <div class="wiki-term-card wiki-terrain-card${noteLocked ? ' wiki-term-locked' : ''}">
                    <div class="wiki-terrain-head">
                      <i class="wiki-swatch" style="background:${TERRAIN_SWATCH[id] ?? 'var(--plain)'}"></i>
                      <b>${esc(t.name)}</b>
                      <span class="wiki-terrain-badges"><em>${esc(t.cost)}</em><em>${esc(t.defense)}</em></span>
                    </div>
                    <p>${noteLocked ? maskText(t.note) : esc(t.note)}</p>
                  </div>
                `;
                }).join('')}
              </div>
            </section>
          `).join('')}
        </div>
      `;
      return;
    }

    // 离线静态规则分册
    bodyEl.innerHTML = `
      <div class="wiki-books-grid">
        ${books.map((b) => {
          const file = opts.dev && b.devFile ? b.devFile : b.file;
          return `
            <button type="button" class="wiki-book-card" data-wiki-open-file="${esc(file)}">
              <b>${esc(b.title)} ↗</b>
              <p>${esc(b.note)}</p>
            </button>
          `;
        }).join('')}
      </div>
    `;
  }

  let closed = false;
  const close = (): void => {
    if (closed) return;
    closed = true;
    mask.remove();
    win.removeEventListener('keydown', onKey);
  };
  const onKey = (e: KeyboardEvent): void => {
    if (e.key === 'Escape') {
      e.preventDefault();
      e.stopImmediatePropagation();
      close();
    }
  };
  win.addEventListener('keydown', onKey, true);

  searchInput.addEventListener('input', () => {
    query = searchInput.value.trim();
    renderBody();
  });

  function updateDetailPaneInPlace(): void {
    const detailPane = bodyEl.querySelector<HTMLElement>('.wiki-detail-pane');
    if (!detailPane) {
      renderBody();
      return;
    }
    const entry = allUnits.find((u) => u.def.id === selectedUnitId);
    detailPane.innerHTML = `${renderUnitDetail(entry)}${renderCompareBar()}`;
    for (const card of bodyEl.querySelectorAll<HTMLElement>('[data-wiki-unit]')) {
      const id = card.dataset.wikiUnit ?? '';
      card.classList.toggle('is-selected', id === selectedUnitId);
      card.classList.toggle('is-compared', compareIds.includes(id));
    }
  }

  mask.addEventListener('click', (e) => {
    if (e.target === mask) {
      close();
      return;
    }
    const target = (e.target as HTMLElement).closest<HTMLElement>('button');
    if (!target) return;
    if (target.hasAttribute('data-wiki-close')) {
      close();
      return;
    }
    if (target.hasAttribute('data-wiki-ext')) {
      win.open('./manual.html', '_blank', 'noopener');
      return;
    }
    if (target.dataset.wikiTab) {
      tab = target.dataset.wikiTab as typeof tab;
      renderBody();
      return;
    }
    if (target.dataset.wikiScope) {
      scope = target.dataset.wikiScope as 'match' | 'all';
      renderBody();
      return;
    }
    if (target.dataset.wikiEra !== undefined) {
      eraFilter = Number(target.dataset.wikiEra) || 0;
      renderBody();
      return;
    }
    if (target.dataset.wikiAbPack) {
      abilityPackFilter = target.dataset.wikiAbPack;
      renderBody();
      return;
    }
    if (target.dataset.wikiUnit) {
      selectedUnitId = target.dataset.wikiUnit;
      updateDetailPaneInPlace();
      return;
    }
    if (target.dataset.wikiCmp) {
      const id = target.dataset.wikiCmp;
      const idx = compareIds.indexOf(id);
      if (idx >= 0) compareIds.splice(idx, 1);
      else {
        if (compareIds.length >= 2) compareIds.shift();
        compareIds.push(id);
      }
      updateDetailPaneInPlace();
      return;
    }
    if (target.hasAttribute('data-wiki-cmp-clear')) {
      compareIds.length = 0;
      updateDetailPaneInPlace();
      return;
    }
    if (target.dataset.wikiFindAb) {
      query = target.dataset.wikiFindAb;
      searchInput.value = query;
      tab = 'units';
      scope = 'all';
      renderBody();
      return;
    }
    if (target.dataset.wikiOpenFile) {
      win.open(`./${target.dataset.wikiOpenFile}`, '_blank', 'noopener');
    }
  });

  renderBody();
  host.appendChild(mask);
  searchInput.focus();
  return close;
}
