/**
 * 肉鸽的两个面板：**回合间**（开始下一关）与**战后结算**（2026-11-19）。
 *
 * 只做展示与回调，不碰运行状态——状态机在 `core/roguelike/runner.ts`，
 * 这样面板可以随时被替换（比如以后换成带地图的路线图）而不动逻辑。
 */

import { dismissGuide, expeditionBaseGuideHtml, openModeGuide } from '../mode-guide.ts';
import { hasFlag } from '../../core/ability-registry.ts';
import { openEvacPractice } from './evac-practice.ts';
import { STARTER_SQUAD } from '../../core/roguelike/stash.ts';
import { syncBgmScene } from '../bgm.ts';
import type { RosterUnit, RunState } from '../../core/roguelike/run-state.ts';
import { cityCapacity, citySizeFor } from '../../core/roguelike/roster.ts';
import { chestGoldRate, codexItemsFor, itemDropHint, itemRarity, rarityLabel, itemById, itemPrice, gearBonusText, itemEffectText, itemWithEffect } from '../../core/roguelike/items.ts';
import { RELICS, relicNames } from '../../core/roguelike/relics.ts';
import {
  expeditionPackCatalog,
  isHeroUnit,
  isUnitEnabledInProfile,
  maxEraForPacks,
  missingPacksForUnit,
  normalizeExpeditionPacks,
  packName,
  resolveUnitDef,
  unitPackId,
} from '../../core/roguelike/packs.ts';
import { cultivatorRealmLabel, expProgress, rankFromExp, rosterUnitMaxHp } from '../../core/roguelike/exp.ts';
import { gearBonus, healCost, GEAR_SLOTS, padGear, permitDisplayName, permitUnitId } from '../../core/roguelike/items.ts';
import { extractZonesFor, zoneById, zoneScenario } from '../../core/roguelike/zones.ts';
import { syncDiscoveredItems, type RogueProfile } from '../../core/roguelike/profile.ts';
import { contractDifficulty, contractRefreshCost } from '../../core/roguelike/contracts.ts';
import { MIN_EVAC_TURN, type StageResult } from '../../core/roguelike/runner.ts';
import { importRogueCode, type RogueProgress } from '../../storage/rogue.ts';
import { uiIcon } from '../icons.ts';
/** 各面板各写一份，和别的 UI 文件保持一致（没有共享的 util） */
const esc = (t: string): string =>
  String(t).replace(/[&<>"]/g, (c) => (c === '&' ? '&amp;' : c === '<' ? '&lt;' : c === '>' ? '&gt;' : '&quot;'));

function stageStepperHtml(stageNo: number, total: number): string {
  const count = Math.max(1, total);
  const parts: string[] = [];
  for (let i = 1; i <= count; i++) {
    const cls = i < stageNo ? 'is-done' : i === stageNo ? 'is-current' : 'is-next';
    if (i > 1) {
      parts.push(`<span class="rogue-step-line${i <= stageNo ? ' is-done' : ''}" aria-hidden="true"></span>`);
    }
    parts.push(`<span class="rogue-step ${cls}" title="第 ${i} 关"><b>${i}</b></span>`);
  }
  return `<div class="rogue-stepper" aria-label="关卡进度：第 ${stageNo} / ${count} 关">${parts.join('')}</div>`;
}

export interface RunPanelOptions {
  run: RunState;
  /** 第几关（1 起） */
  stageNo: number;
  total: number;
  stageTitle: string;
  onStart: () => void;
  onHardReset: () => boolean;
  playing?: boolean;
  onExport?: () => string;
  onClose: () => void;
  /** 局外仓库（跨局）：让人看见"上一局留下了什么" */
  profile?: { gold: number; keys: number; bestStage: number; clears: number };
  /** 有存档时才有 */
  onAbandon?: () => void;
  /** 卖掉某个兵第 slot 格的装备（面板关掉后由调用方刷新） */
  onSellGear?: (idx: number, slot: number) => void;
}

export type BaseAction =
  | { kind: 'zone' | 'recruit' | 'unlock' | 'heal' | 'accept' | 'refresh-contract' | 'claim' | 'toggle-pack'; id: string }
  | { kind: 'heal-all' }
  | { kind: 'pass-gear'; from: string; sourceSlot: number; uid: string; slot: number }
  | { kind: 'move-unit'; uid: string; dir: -1 | 1 }
  | { kind: 'sell-item' | 'sell-permit'; index: number }
  | { kind: 'equip' | 'unequip' | 'sell-slot'; uid: string; slot: number; index: number };

interface BaseControls {
  profile: RogueProfile;
  onHardReset(): boolean;
  onClose(): void;
  change(action: BaseAction): RogueProfile | null;
  /** 可选：外部（如测试服调试台）写入远征档后同步刷新内存会话与界面 */
  reload?: () => RogueProfile | null;
  start(zoneId: string, squad: string[]): boolean;
  exportCode(): string;
  replace(progress: RogueProgress | 'backup'): boolean;
  /**
   * 可选：把营地**嵌进某个容器**（主界面左栏「远征搜掠」那一页），而不是弹出整页弹窗。
   * 返回卸载函数——调用方换页/关门时调它把营地摘掉。
   * 没传就照旧 `document.body.appendChild(mask)`（弹窗）。
   */
  host?: HTMLElement;
  configure?: () => void;
  draft?: { selected?: Set<string> };
}

const unitName = (type: string) => esc(resolveUnitDef(type)?.name ?? '未知兵种');
const soldier = (u: RosterUnit) => `${esc(String(u.serial ?? '新兵'))} · ${unitName(u.type)}`;
const chips = (labels: string[]) => `<div class="rogue-stats">${labels.map(t => `<span class="rogue-chip">${t}</span>`).join('')}</div>`;
function badge(id: string) {
  const r = itemRarity(id);
  return `<span class="rb-rarity" data-rarity="${r}">${rarityLabel(r)}</span>`;
}
function lootTag(id: string) {
  return `<span class="rb-loot-tag" data-rarity="${itemRarity(id)}">${badge(id)} ${itemWithEffect(id)}</span>`;
}
function unitTags(type: string) {
  const pack = unitPackId(type);
  const parts: string[] = [];
  if (pack) parts.push(`<span class="rb-source-tag">${esc(packName(pack))}</span>`);
  if (isHeroUnit(type)) parts.push('<span class="rb-rarity" data-rarity="5">★英雄</span>');
  return parts.join(' ');
}
const tabs = { deploy: '出勤编队', stash: '军械与许可', contracts: '委托板', packs: '扩展配置', codex: '装备图鉴', archive: '档案与存档' };
const kinds = { all: '全部', weapon: '武器', armor: '护甲', misc: '杂项' };
const contractTags = { procure: '采购', recon: '侦察', eliminate: '清除', escort: '押运' };
const briefs: Record<number, string> = {
  1: '低危起步，轻装搜集',
  2: '骑兵巡防，可获二代许可',
  3: '火力密集，留意守卫塔',
  4: '装甲推进，纵深更大',
  5: '高速机动，深入搜寻许可',
  6: '高危现代/高魔战区，产出终局装备与英雄许可',
  7: '装甲素体巡防，可获 E7 机甲许可与外骨骼装',
  8: '终局聚变战区，产出聚变平台许可与聚变核心',
};
function button(act: string, label: string, attrs = '', disabled = false) {
  return `<button class="btn" data-act="${act}" ${attrs} ${disabled ? 'disabled' : ''}>${label}</button>`;
}
/** 只推荐不覆盖现有装备、不会扣减原持有人生命的操作。仍由基地统一校验并存档。 */
function fieldLoadout(p: RogueProfile, squad: RosterUnit[]): string {
  function offer(id: string, index: number, from?: RosterUnit) {
    const item = itemById(id);
    if (!item) return '';
    const eligible = squad.filter(u => u !== from && u.hp > 0 && padGear(u.gear).includes(null) &&
      !u.gear?.some(held => held && itemById(held)?.kind === item.kind));
    if (!eligible.length) return '';
    const tag = from ? soldier(from) + ' → ' : '仓库 → ';
    return `<article class="rb-field-loadout">
      <div><b>出勤配装</b> ${lootTag(id)}</div>
      <div class="rb-row"><label>${tag}<select aria-label="配装对象">${eligible.map(u =>
        `<option value="${esc(u.uid!)}">${soldier(u)}</option>`).join('')}</select></label>
        ${button(from ? 'pass-gear' : 'assign', from ? '转交装备' : '装入空格',
          `data-index="${index}"${from ? ' data-from="' + esc(from.uid!) + '"' : ''}`)}</div>
      <small>${from ? '原持有人卸下这件装备。' : ''}装备会随出勤人员进入战场，未撤回会损失。</small>
    </article>`;
  }
  if (!squad.length) return '';
  const kinds = new Set<string>();
  for (const [i, id] of p.stash.entries()) {
    const kind = itemById(id)?.kind;
    if (!kind || kinds.has(kind)) continue;
    kinds.add(kind);
    const html = offer(id, i);
    if (html) return html;
  }
  for (const u of squad) {
    const gear = padGear(u.gear);
    for (const [i, id] of gear.entries()) {
      if (!id || u.hp > rosterUnitMaxHp({ ...u, gear: gear.map((x, j) => j === i ? null : x) })) continue;
      const html = offer(id, i, u);
      if (html) return html;
    }
  }
  return '';
}

function health(u: RosterUnit) {
  const def = resolveUnitDef(u.type);
  const max = rosterUnitMaxHp(u);
  return { max, cost: healCost(def?.cost ?? 0, u.hp, max) };
}

export function hardResetButton(reset: () => boolean, archive = false): HTMLButtonElement {
  const btn = document.createElement('button');
  btn.className = 'btn btn-sm rb-reset';
  btn.dataset.act = archive ? 'reset-profile' : 'hard-reset';
  btn.title = '清空远征搜掠档案、出勤进度和备份';
  const label = archive ? '重置档案' : '完全重开';
  btn.textContent = label;
  let until = 0;
  let timer: number;
  function disarm() {
    until = 0;
    btn.classList.remove('is-armed');
    btn.textContent = label;
  }
  btn.onclick = e => {
    e.stopPropagation();
    window.clearTimeout(timer);
    if (Date.now() < until) {
      disarm();
      const mask = btn.closest('.rogue-embed, .modal-mask');
      if (reset()) mask?.remove();
      return;
    }
    until = Date.now() + 4000;
    btn.classList.add('is-armed');
    btn.textContent = '再次确认完全重开';
    timer = window.setTimeout(disarm, 4000);
  };
  return btn;
}

function expeditionPacksHtml(p: RogueProfile, cat: 'all' | 'unit' | 'rule' = 'all') {
  const active = new Set(normalizeExpeditionPacks(p.expansions));
  const catalog = expeditionPackCatalog();
  const unitPacks = catalog.filter(e => e.kind === 'unit');
  const rulePacks = catalog.filter(e => e.kind === 'rule');
  const unsupported = catalog.filter(e => e.kind === 'unsupported');
  const unitOnCount = unitPacks.filter(e => active.has(e.id)).length;
  const ruleOnCount = rulePacks.filter(e => active.has(e.id)).length;
  const activeList = catalog.filter(e => active.has(e.id));
  const card = (e: typeof catalog[number]) => {
    const on = active.has(e.id);
    const meta = e.kind === 'unit' ? `${e.unitCount} 兵 · 至 E${e.maxEra}` : '规则扩展';
    const req = e.requires.length ? `<small class="rb-pack-req">前置：${esc(e.requires.map(packName).join('、'))}</small>` : '';
    return `<article class="rb-card rb-pack-card" data-selected="${on}">
      <div class="rb-row rb-pack-card-head">
        <b>${esc(e.name)}</b>
        <span class="rb-pack-badges">
          <span class="rb-source-tag">${meta}</span>
          <span class="exp-switch-pill${on ? ' is-on' : ''}">${on ? '已开启' : '未开启'}</span>
        </span>
      </div>
      <small class="rb-pack-desc">${esc(e.reason)}</small>${req}
      ${button('toggle-pack', on ? '已启用 · 点击关闭' : '点击开启此扩展', `data-id="${e.id}" aria-pressed="${on}" class="rb-pack-toggle${on ? ' is-on' : ''}"`)}</article>`;
  };
  const activeBar = `<div class="exp-active-bar rb-active-bar">
    <div class="exp-active-chips">
      <span class="exp-active-label">当前已选</span>
      ${activeList.length
        ? activeList.map(e => `<button type="button" class="exp-active-chip" data-act="toggle-pack" data-id="${e.id}" title="点击关闭「${esc(e.name)}」">${esc(e.name)}<span aria-hidden="true">×</span></button>`).join('')
        : '<span class="exp-active-empty">原版编队（未开启额外扩展）</span>'}
    </div>
    ${activeList.length ? '<button type="button" class="btn btn-sm exp-clear-btn" data-act="clear-exp-packs">全部关闭</button>' : ''}
  </div>`;
  const filterTabs = `<div class="exp-cat-tabs" role="tablist" aria-label="远征扩展分类">
    <button type="button" class="exp-cat-tab${cat === 'all' ? ' active' : ''}" data-rb-pack-cat="all" aria-pressed="${cat === 'all'}">全部 <em>${active.size}/${unitPacks.length + rulePacks.length}</em></button>
    <button type="button" class="exp-cat-tab${cat === 'unit' ? ' active' : ''}" data-rb-pack-cat="unit" aria-pressed="${cat === 'unit'}">兵种扩展 ${unitOnCount > 0 ? `<em class="is-on">${unitOnCount}</em>` : `<em>${unitPacks.length}</em>`}</button>
    <button type="button" class="exp-cat-tab${cat === 'rule' ? ' active' : ''}" data-rb-pack-cat="rule" aria-pressed="${cat === 'rule'}">规则扩展 ${ruleOnCount > 0 ? `<em class="is-on">${ruleOnCount}</em>` : `<em>${rulePacks.length}</em>`}</button>
  </div>`;
  return `<section class="rb-packs">
    <div class="rb-pack-summary">已启用 <b>${active.size}</b> 项扩展 · 开放战区至 <b>E${maxEraForPacks([...active])}</b> · 守军按扩展主题编组；关闭扩展后对应老兵保留在兵营并暂缓出勤。</div>
    ${activeBar}
    ${filterTabs}
    <div class="rb-pack-section${cat !== 'all' && cat !== 'unit' ? ' is-cat-hidden' : ''}">
      <h3>兵种扩展（${unitOnCount}/${unitPacks.length}）</h3>
      <div class="rb-grid">${unitPacks.map(card).join('')}</div>
    </div>
    <div class="rb-pack-section${cat !== 'all' && cat !== 'rule' ? ' is-cat-hidden' : ''}">
      <h3>规则扩展（${ruleOnCount}/${rulePacks.length}）</h3>
      <div class="rb-grid">${rulePacks.map(card).join('')}</div>
    </div>
    <details class="rb-unsupported"><summary>暂未开放的扩展（${unsupported.length} 项 · 查看原因）</summary>
      <div class="rb-grid">${unsupported.map(e => `<article class="rb-card is-locked"><b>${esc(e.name)}</b><small>${esc(e.reason)}</small></article>`).join('')}</div>
    </details></section>`;
}

/** 开局面板和独立营地使用相同的扩展目录、开关规则与存档校验。 */
export function mountExpeditionPacks(host: HTMLElement, profile: RogueProfile, change: BaseControls['change']): void {
  let curProfile = profile;
  let packCat: 'all' | 'unit' | 'rule' = 'all';
  host.innerHTML = expeditionPacksHtml(curProfile, packCat);
  host.addEventListener('click', event => {
    const target = event.target as HTMLElement;
    const catBtn = target.closest<HTMLButtonElement>('[data-rb-pack-cat]');
    if (catBtn?.dataset.rbPackCat) {
      const nextCat = catBtn.dataset.rbPackCat;
      packCat = nextCat === 'unit' || nextCat === 'rule' ? nextCat : 'all';
      host.innerHTML = expeditionPacksHtml(curProfile, packCat);
      return;
    }
    if (target.closest('[data-act="clear-exp-packs"]')) {
      const current = normalizeExpeditionPacks(curProfile.expansions);
      for (const id of [...current].reverse()) {
        if (!normalizeExpeditionPacks(curProfile.expansions).includes(id)) continue;
        const next = change({ kind: 'toggle-pack', id });
        if (!next) {
          host.querySelector('.rb-pack-summary')!.textContent = '未能保存，请重新打开扩展配置并检查存储空间。';
          return;
        }
        curProfile = next;
      }
      host.innerHTML = expeditionPacksHtml(curProfile, packCat);
      return;
    }
    const button = target.closest<HTMLButtonElement>('[data-act="toggle-pack"]');
    const id = button?.dataset.id;
    if (!id) return;
    const next = change({ kind: 'toggle-pack', id });
    if (!next) {
      host.querySelector('.rb-pack-summary')!.textContent = '未能保存，请重新打开扩展配置并检查存储空间。';
      return;
    }
    curProfile = next;
    host.innerHTML = expeditionPacksHtml(curProfile, packCat);
    const buttons = host.querySelectorAll<HTMLButtonElement>('[data-act="toggle-pack"]');
    Array.from(buttons).find(b => b.dataset.id === id)?.focus({ preventScroll: true });
  });
}

export function openBase(base: BaseControls): (() => void) | void {
  syncBgmScene('expedition');
  let p = base.profile;
  let tab: keyof typeof tabs = 'deploy';
  let packCat: 'all' | 'unit' | 'rule' = 'all';
  let filter = 'all';
  let codexKind = 'all';
  let codexTier = 0;
  let focus: { uid: string; slot: number } | undefined;
  const cap = cityCapacity(citySizeFor(0));
  const selected = base.draft?.selected ?? new Set(
    p.barracks.filter(u => isUnitEnabledInProfile(u.type, p.expansions)).slice(0, cap).map(u => u.uid!),
  );
  if (base.draft) base.draft.selected = selected;
  function syncSelected() {
    for (const uid of [...selected]) {
      const u = p.barracks.find(item => item.uid === uid);
      if (!u || !isUnitEnabledInProfile(u.type, p.expansions)) selected.delete(uid);
    }
  }
  const mask = document.createElement('div');
  const embedded = !!base.host;
  mask.className = embedded ? 'rogue-embed' : 'modal-mask rogue-mask';
  if (!embedded) mask.dataset.bgmOverlay = 'expedition';
  const nav = `<nav class="rb-tabs" aria-label="远征营地">${Object.entries(tabs)
    .filter(([id]) => id !== 'packs' || !base.configure)
    .map(([id, name]) =>
    `<button data-rogue-tab="${id}">${name}</button>`).join('')}</nav>`;
  if (embedded) {
    // 嵌进主界面右栏：整个营地当一页（`.start-col` 的内容区），不要遮罩/弹窗外壳
    /*
     * 嵌入时面板顶栏已经写着「远征搜掠」，这里不再重复标题；顶部放 5 页签 + 右侧常驻「扩展配置」快捷钮，
     * 保证在出勤/军械/委托/图鉴/档案任意一页都能一键打开扩展工坊。
     */
    mask.innerHTML = `<div class="rogue-embed-inner rogue-base" role="region" aria-label="远征营地">
      <div class="modal-head rb-head-bar">${nav}<button type="button" class="exp-head-btn rb-head-pack-btn" data-act="open-packs"><span>扩展配置</span><em data-rb-pack-count></em></button></div>
      <div class="modal-body"></div><div class="rb-feedback" role="status"></div><div class="modal-foot"></div></div>`;
  } else {
    mask.innerHTML = `<div class="modal rogue-panel rogue-base" role="dialog" aria-label="远征营地">
      <div class="modal-head"><div class="rb-row"><h2 class="modal-title-ico">${uiIcon('swords')}远征营地</h2>
        <div class="mg-actions"><button class="btn btn-sm" data-act="open-guide">玩法引导</button>
        ${button('close', '关闭')}</div></div>
        ${nav}</div>
      <div class="modal-body"></div><div class="rb-feedback" role="status"></div><div class="modal-foot"></div></div>`;
  }
  const body = mask.querySelector<HTMLElement>('.modal-body')!;
  const foot = mask.querySelector<HTMLElement>('.modal-foot')!;
  const message = (t: string) => { mask.querySelector('[role=status]')!.textContent = t; };

  function unitCard(u: RosterUnit, idx: number) {
    const uid = u.uid!;
    const missing = missingPacksForUnit(u.type, p.expansions);
    const locked = missing.length > 0;
    const checked = !locked && selected.has(uid);
    const { max, cost } = health(u);
    const xp = expProgress(u.exp ?? 0);
    const slots = padGear(u.gear);
    const slot = focus?.uid === uid ? focus.slot : -1;
    const id = slots[slot];
    const bonus = gearBonusText(gearBonus(slots));
    const tags = unitTags(u.type);
    const actions = slot < 0 ? '' : id ?
      `<strong>${lootTag(id)}</strong>` + button('unequip', '脱回仓库') + button('sell-slot', `出售 +${itemPrice(id)} 金`) :
      p.stash.map((item, i) => button('equip', '装上' + lootTag(item), `data-rarity="${itemRarity(item)}" data-index="${i}"`)).join('') || '仓库暂无装备，空格留给战利品。';
    return `<article class="rb-card${locked ? ' is-locked' : ''}" data-uid="${uid}" data-selected="${checked}">
      <div class="rb-row rb-row-start rb-order"><b>#${idx + 1}${idx === 0 ? ' · 首位' : ''}</b>
        ${tags}
        ${button('move-up', '↑', `data-id="${uid}" aria-label="上移${soldier(u)}"`, idx === 0)}
        ${button('move-down', '↓', `data-id="${uid}" aria-label="下移${soldier(u)}"`, idx === p.barracks.length - 1)}</div>
      <div class="rb-row"><label><input type="checkbox" data-deploy="${uid}" ${checked ? 'checked' : ''} ${locked || (!checked && selected.size >= cap) ? 'disabled' : ''}> ${soldier(u)}</label>
        ${button('heal', cost ? `治疗 ${cost} 金` : '满血', `data-id="${uid}"`, !cost || cost > p.gold)}</div>
      ${locked ? `<div class="rb-lock-note">需重新启用【${esc(missing.map(packName).join('、'))}】方可出勤</div>` : ''}
      <div class="rb-meter">生命 ${u.hp}/${max}<progress value="${u.hp}" max="${max}"></progress></div>
      <div class="rb-meter">Lv.${xp.rank}${(() => { const realm = cultivatorRealmLabel(u.type, xp.rank); return realm ? ` · ${realm}` : ''; })()} · 经验 ${u.exp ?? 0}/${xp.next ?? '满级'}<progress value="${xp.ratio}" max="1"></progress></div>
      <div class="rb-slots">${slots.map((item, i) => button('slot', item ?
        `${badge(item)} ${itemById(item)?.name ?? permitDisplayName(item)}<span class="rb-effect">${itemEffectText(item)}</span>` : '＋ 空格',
        `data-slot="${i}" ${item ? `data-rarity="${itemRarity(item)}"` : ''} title="${item ? itemWithEffect(item) : '空格'}" aria-pressed="${slot === i}"`)).join('')}</div>
      ${bonus ? `<div class="rb-effect">装备加成：${bonus}</div>` : ''}
      ${actions ? `<div class="rb-row">${actions}</div>` : ''}</article>`;
  }
  function arsenal() {
    const available = p.barracks.filter(u => padGear(u.gear).includes(null));
    const items = p.stash.map((item, i) => ({ item, i }))
      .sort((a, b) => itemRarity(b.item) - itemRarity(a.item)).map(({ item, i }) => {
      const def = itemById(item)!;
      if (filter !== 'all' && def.kind !== filter) return '';
      return `<article class="rb-card" data-rarity="${def.quality}"><b>${badge(item)} ${def.name} · ${kinds[def.kind]}</b>
        <strong class="rb-effect">${itemEffectText(item)}</strong>
        <select aria-label="装备给指定士兵" ${available.length ? '' : 'disabled'}>${available.map(u =>
          `<option value="${u.uid}">${soldier(u)}</option>`).join('') || '<option>暂无空格</option>'}</select>
        <div class="rb-row">${button('assign', '装备', `data-index="${i}"`, !available.length)}
        ${button('sell-item', `出售 +${itemPrice(item)} 金`, `data-index="${i}"`)}</div></article>`;
    }).join('');
    const sortedUnlocked = [...p.unlockedUnits].sort((a, b) => {
      const da = resolveUnitDef(a);
      const db = resolveUnitDef(b);
      return (da?.era ?? 0) - (db?.era ?? 0) || (da?.cost ?? 0) - (db?.cost ?? 0) || a.localeCompare(b);
    });
    return `<h3>共享物品库 · ${p.stash.length}</h3><div class="rb-row rb-row-start">${Object.entries(kinds).map(([id, label]) =>
      button('filter', label, `data-id="${id}" aria-pressed="${id === filter}"`)).join('')}</div>
      <div class="rb-grid">${items || '暂无此类装备'}</div><h3>兵种许可 · ${p.permits.length}</h3>
      <div class="rb-grid">${p.permits.map((id, i) => {
        const type = permitUnitId(id)!;
        const def = resolveUnitDef(type)!;
        const price = def.cost;
        const missing = missingPacksForUnit(type, p.expansions);
        const actionBtn = missing.length
          ? button('unlock', `需启用【${esc(missing.map(packName).join('、'))}】`, `data-id="${id}"`, true)
          : hasFlag(def, 'hero')
            ? button('unlock', `消耗许可招募英雄 · ${price} 金`, `data-id="${id}"`, p.gold < price)
            : p.unlockedUnits.includes(type)
              ? '型号已解锁'
              : button('unlock', `消耗许可解锁 · ${price} 金`, `data-id="${id}"`, p.gold < price);
        return `<article class="rb-card${missing.length ? ' is-locked' : ''}" data-rarity="${itemRarity(id)}">
          <b>${badge(id)} ${permitDisplayName(id)} ${unitTags(type)}</b>
          <strong class="rb-effect">${itemEffectText(id)}</strong>
          ${actionBtn}
          ${button('sell-permit', `出售 +${itemPrice(id)} 金`, `data-index="${i}"`)}</article>`;
      }).join('') || '从深处箱、守卫箱或委托中获取许可。'}</div>
      <h3>已解锁型号 · 招募入营</h3><div class="rb-grid">${sortedUnlocked.map(id => {
        const def = resolveUnitDef(id);
        if (!def) return '';
        const missing = missingPacksForUnit(id, p.expansions);
        const pack = unitPackId(id);
        const tag = pack ? `[${esc(packName(pack))}] ` : '';
        const label = missing.length
          ? `E${def.era} · ${tag}${unitName(id)}　需启用【${esc(missing.map(packName).join('、'))}】`
          : `E${def.era} · ${tag}${unitName(id)}　招募 ${def.cost} 金`;
        return button('recruit', label, `data-id="${id}"`, missing.length > 0 || p.gold < def.cost);
      }).join('')}</div>`;
  }
  function contracts() {
    const cost = contractRefreshCost(p.contractRefreshes);
    const poor = p.gold < cost;
    return `<p>普通委托最高稀有，困难最高史诗，高危可获传说许可。刷新清空该条进度，本次 ${cost} 金，每次增加 ${contractRefreshCost(1) - contractRefreshCost(0)} 金，完成任意委托或领奖后重置为 ${contractRefreshCost(0)} 金。${poor ? '金币不足。' : ''}</p>
      <div class="rb-grid">${p.contracts.map(c => {
      const r = c.reward;
      const permitType = r.permit ? permitUnitId(r.permit) : null;
      const permitOwned = !!permitType && p.unlockedUnits.includes(permitType);
      const permitTag = r.permit
        ? `${badge(r.permit)} ${permitDisplayName(r.permit)}${permitOwned ? '（已解锁）' : ''}`
        : '';
      const rewards = [r.gold + ' 金', r.keys && r.keys + ' 钥匙', r.exp && (p.barracks.length ? r.exp + ' 经验（兵营首位）' : '空营领取不计经验'),
        permitTag].filter(Boolean);
      const attrs = `data-id="${c.id}"`;
      const actions = c.completed
        ? button('claim', '领取奖励', attrs)
        : `<div class="rb-row rb-row-start">
            ${c.accepted ? '<span>已接取</span>' : button('accept', '接取', attrs)}
            ${button('refresh-contract', `刷新 · ${cost} 金`, attrs, poor)}</div>`;
      return `<article class="rb-card" data-selected="${c.accepted}">
        <strong>【${contractDifficulty(c)}】${contractTags[c.kind]} · ${esc(c.title)}</strong>${esc(c.desc)}
        <progress value="${c.progress}" max="${c.target}"></progress>进度 ${c.progress}/${c.target}
        <b>${rewards.join(' · ')}</b>
        ${actions}</article>`;
    }).join('')}</div>`;
  }
  function codex() {
    const known = new Set(syncDiscoveredItems(p));
    const items = codexItemsFor(p.expansions, known);
    const tiers = [1, 2, 3, 4, 5] as const;
    const counts = tiers.map(r => {
      const all = items.filter(d => d.quality === r);
      return `<span class="rb-rarity" data-rarity="${r}">${rarityLabel(r)} ${all.filter(d => known.has(d.id)).length}/${all.length}</span>`;
    });
    const cards = items.filter(d => (codexKind === 'all' || d.kind === codexKind) && (!codexTier || d.quality === codexTier))
      .map(({ id, name, kind, quality, packId }) => {
        const found = known.has(id);
        const tag = packId ? ` <span class="rb-source-tag">${esc(packName(packId))}</span>` : '';
        return `<article class="rb-card${found ? '' : ' is-locked'}" data-rarity="${quality}">
          <b>${badge(id)} ${found ? name : '未收录 · ???'} · ${kinds[kind]}${tag}</b>
          ${found ? `<strong class="rb-effect">${itemEffectText(id)}</strong>售价 ${itemPrice(id)} 金` : ''}
          <small>${itemDropHint(id)}</small></article>`;
      });
    return `<section class="rb-codex"><b>已收录 ${known.size} / ${items.length} 件</b>
      <progress aria-label="图鉴进度" value="${known.size}" max="${items.length}"></progress>
      <div class="rb-row rb-row-start">${counts.join('')}</div>
      <div class="rb-row rb-row-start">${Object.entries(kinds).map(([k, label]) =>
        button('codex-kind', label, `data-id="${k}" aria-pressed="${codexKind === k}"`)).join('')}</div>
      <div class="rb-row rb-row-start">${([0, ...tiers] as const).map(r =>
        button('codex-tier', r ? rarityLabel(r) : '全部品质', `data-id="${r}" aria-pressed="${codexTier === r}"`)).join('')}</div>
      <div class="rb-grid">${cards.join('')}</div></section>`;
  }
  function archive() {
    return `${chips([`出勤 ${p.runs}`, `撤离 ${p.extracts ?? 0}`, `通关 ${p.clears}`, `最远进度 ${p.bestStage}`])}
      <h3>阵亡老兵纪念墙</h3>${p.fallen.slice(0, 10).map(u =>
        `<div>${soldier(u)} · Lv.${u.rank} · 出勤 ${u.record?.sorties ?? 0} 次</div>`).join('') || '尚无记录'}
      <h3>存档迁移 · WRE2</h3><textarea rows="4" aria-label="存档码" placeholder="在这里粘贴 WRE2 存档码"></textarea>
      <div class="rb-row rb-row-start">${button('export', '生成并复制导出码')}${button('import', '校验并导入')}${button('restore', '从上次备份恢复')}</div>`;
  }
  function draw(reset = false) {
    const scroll = reset ? 0 : body.scrollTop;
    syncSelected();
    const activePacks = normalizeExpeditionPacks(p.expansions);
    const zones = extractZonesFor(activePacks);
    const zone = zoneById(p.selectedZoneId, activePacks) ?? zones[0]!;
    const squad = p.barracks.filter(u => selected.has(u.uid!) && isUnitEnabledInProfile(u.type, activePacks));
    const count = p.barracks.length ? squad.length : STARTER_SQUAD.length;
    const escort = p.contracts.some(c => c.accepted && !c.completed && c.kind === 'escort');
    const free = count * GEAR_SLOTS - squad.reduce((n, u) => n + padGear(u.gear).filter(Boolean).length, 0);
    const blocked = !count || (escort && !free);
    const hasLockedUnit = p.barracks.some(u => !isUnitEnabledInProfile(u.type, activePacks));
    mask.querySelectorAll<HTMLElement>('[data-rogue-tab]').forEach(b =>
      b.setAttribute('aria-pressed', String(b.dataset.rogueTab === tab)));
    const headPackBtn = mask.querySelector<HTMLElement>('.rb-head-pack-btn');
    const headPackCount = mask.querySelector<HTMLElement>('[data-rb-pack-count]');
    if (headPackBtn && headPackCount) {
      headPackBtn.classList.toggle('is-on', activePacks.length > 0);
      headPackCount.textContent = activePacks.length > 0 ? String(activePacks.length) : '原版';
    }
    const stats = chips([`仓库 ${p.gold} 金`, `钥匙 ${p.keys}`, `兵营 ${p.barracks.length} 人`,
      `出勤 ${count}/${cap}`, `已开扩展 ${activePacks.length}`, `已接委托 ${p.contracts.filter(c => c.accepted).length}`]);
    const packChips = activePacks.length
      ? activePacks.slice(0, 6).map(id => `<span class="exp-dock-chip">${esc(packName(id))}</span>`).join('')
        + (activePacks.length > 6 ? `<span class="exp-dock-chip is-more">+${activePacks.length - 6}</span>` : '')
      : '<span class="exp-dock-empty">当前仅原版兵种 · 点击开启时代军备、奇想、修真、空军与规则扩展</span>';
    const packBar = `<div class="rb-pack-dock-wrap">
      <button type="button" class="exp-entry exp-dock rb-pack-dock" data-act="open-packs">
        <span class="exp-dock-lead">
          <span class="exp-dock-title-row">
            <span class="exp-entry-main">远征扩展</span>
            <em class="exp-dock-count${activePacks.length > 0 ? ' is-on' : ''}">${activePacks.length > 0 ? `已启 ${activePacks.length} 项` : '原版'}</em>
            <em class="exp-dock-count">战区至 E${maxEraForPacks(activePacks)}</em>
          </span>
          <span class="exp-dock-chips">${packChips}</span>
        </span>
        <span class="exp-dock-cta">配置扩展 ▸</span>
      </button>
    </div>`;
    const guide = tab === 'deploy' ? expeditionBaseGuideHtml() : '';
    const practice = guide || '<div class="rb-row rb-practice-link"><button type="button" class="btn btn-sm" data-act="practice-evac">撤离与配装练习</button></div>';
    body.innerHTML = stats + (tab === 'deploy' ? `${packBar}${practice}${fieldLoadout(p, squad)}<div class="rb-zones">${zones.map(z =>
      `<button data-zone-id="${z.id}" aria-pressed="${z.id === zone.id}"><b>E${z.era} · ${z.name}</b>
      <span>${z.size}×${z.size} · ${z.chestCount}–${z.chestCount + 2} 箱</span><small>${briefs[z.era] ?? ''}</small><small>守卫箱传说基础概率 ${chestGoldRate(z.era, 3)}%</small></button>`).join('')}</div>
      <div class="rb-row"><h3>出勤 ${count}/${cap} · 空携带格 ${Math.max(0, free - Number(escort))}${escort ? ' · 押运预留 1 格' : ''}</h3>
      ${button('heal-all', '一键全治', '', !p.barracks.some(u => health(u).cost))}</div>
      <div class="rb-grid rb-squad">${p.barracks.map(unitCard).join('') ||
        '<article class="rb-card"><strong>免费起步小队</strong>兵营为空，出发时自动签发 2 名民兵和 1 名弓手。</article>'}</div>
      <p>空格留给战利品，同类装备只取最优。第 ${MIN_EVAC_TURN} 回合起，回到己方城内撤离。</p>`
      : tab === 'stash' ? arsenal() : tab === 'contracts' ? contracts() : tab === 'packs' ? expeditionPacksHtml(p, packCat) : tab === 'codex' ? codex() : archive());
    // 嵌入页始终保留出勤入口，独立营地的其他页则先返回编队。
    const guideBtn = embedded ? `<button class="btn btn-sm rb-guide-btn" data-act="open-guide">玩法引导</button>` : '';
    const cancelBtn = embedded ? `<button class="btn" data-act="cancel-expedition">取消</button>` : '';
    const hint = tab === 'deploy' && blocked ? `<span class="rb-foot-hint">${!count ? (hasLockedUnit ? '请选择可用出勤人员，或先重新启用对应扩展' : '请选择出勤人员') : '请为封条腾出一格'}</span>` : '';
    if (embedded) {
      foot.innerHTML = `${guideBtn}<span class="rb-foot-spacer"></span>${hint}${cancelBtn}<button class="btn btn-primary" data-act="zone-start" ${blocked ? 'disabled' : ''}>出发出勤${tab === 'deploy' ? ` · ${zone.name}` : ''}</button>`;
    } else {
      foot.innerHTML = tab === 'deploy' ? `${blocked ? (!count ? (hasLockedUnit ? '请选择可用出勤人员，或先重新启用对应扩展' : '请选择出勤人员') : '请为封条腾出一格') : ''}
        <button class="btn btn-primary" data-act="zone-start" ${blocked ? 'disabled' : ''}>出发出勤 · ${zone.name}</button>` :
        button('deploy', '返回出勤编队');
    }
    foot.prepend(hardResetButton(base.onHardReset));
    if (tab === 'archive') body.querySelector('[data-act="restore"]')!.after(hardResetButton(base.onHardReset, true));
    body.scrollTop = scroll;
  }

  mask.addEventListener('change', e => {
    const uid = (e.target as HTMLElement).dataset.deploy;
    if (!uid) return;
    const u = p.barracks.find(item => item.uid === uid);
    if (!u || !isUnitEnabledInProfile(u.type, p.expansions)) return;
    if (selected.has(uid)) selected.delete(uid);
    else if (selected.size < cap) selected.add(uid);
    draw();
  });
  mask.addEventListener('click', async e => {
    const b = (e.target as HTMLElement).closest('button');
    const act = b?.dataset.act;
    if ((!embedded && e.target === mask) || act === 'close') {
      mask.remove();
      base.onClose();
      return;
    }
    if (!b || b.disabled) return;
    if (act === 'practice-evac') { openEvacPractice(b); return; }
    if (act === 'open-guide') { openModeGuide('expedition'); return; }
    if (act === 'dismiss-guide') { dismissGuide('expedition-base'); draw(); return; }
    if (act === 'cancel-expedition') { mask.remove(); base.onClose(); return; }
    message('');
    const { rogueTab, zoneId, id = '' } = b.dataset;
    const index = Number(b.dataset.index);
    if (act === 'open-packs' && base.configure) return base.configure();
    if (b.dataset.rbPackCat) {
      const nextCat = b.dataset.rbPackCat;
      packCat = nextCat === 'unit' || nextCat === 'rule' ? nextCat : 'all';
      return draw();
    }
    if (act === 'clear-exp-packs') {
      const current = normalizeExpeditionPacks(p.expansions);
      for (const pid of [...current].reverse()) {
        if (!normalizeExpeditionPacks(p.expansions).includes(pid)) continue;
        const next = base.change({ kind: 'toggle-pack', id: pid });
        if (!next) return message('未能保存，请检查存储空间。');
        p = next;
      }
      message('已关闭全部远征扩展。');
      return draw();
    }
    if (rogueTab || act === 'deploy' || act === 'open-packs') {
      tab = (rogueTab ?? (act === 'open-packs' ? 'packs' : 'deploy')) as keyof typeof tabs;
      focus = undefined;
      return draw(true);
    }
    if (act === 'zone-start') {
      if (base.start(p.selectedZoneId, p.barracks.filter(u => selected.has(u.uid!)).map(u => u.uid!))) {
        mask.remove();
      } else message('出勤失败，请检查编队、存储空间或重新打开基地。');
      return;
    }
    if (act === 'codex-kind') { codexKind = id; return draw(); }
    if (act === 'codex-tier') { codexTier = Number(id); return draw(); }
    if (act === 'filter') { filter = id; return draw(); }
    if (act === 'slot') {
      const uid = b.closest<HTMLElement>('[data-uid]')!.dataset.uid!;
      const slot = Number(b.dataset.slot);
      focus = focus?.uid === uid && focus.slot === slot ? undefined : { uid, slot };
      return draw();
    }
    if (tab === 'archive') {
      const box = body.querySelector('textarea')!;
      if (act === 'export') {
        box.value = base.exportCode();
        box.select();
        try {
          await navigator.clipboard.writeText(box.value);
          message('已复制 WRE2 存档码。');
        } catch { message('已生成 WRE2 存档码，请手动复制。'); }
        return;
      }
      let target: RogueProgress | 'backup';
      if (act === 'import') {
        const result = importRogueCode(box.value);
        if (!result.ok) return message(result.reason);
        const q = result.progress.profile;
        const summary = `校验通过 · ${q.gold} 金 · 兵营 ${q.barracks.length} 人 · 解锁 ${q.unlockedUnits.length} 种 · 最远 ${q.bestStage}`;
        message(summary);
        if (!window.confirm(summary + '，备份并覆盖当前存档？')) return;
        target = result.progress;
      } else if (act === 'restore') {
        if (!window.confirm('用上次备份覆盖当前存档？')) return;
        target = 'backup';
      } else return;
      if (base.replace(target)) mask.remove();
      else message('操作失败，请检查备份、存档内容或存储空间。');
      return;
    }
    let action: BaseAction;
    if (zoneId) action = { kind: 'zone', id: zoneId };
    else if (act === 'move-up' || act === 'move-down') action = { kind: 'move-unit', uid: id, dir: act === 'move-up' ? -1 : 1 };
    else if (act === 'assign' || act === 'pass-gear') {
      const uid = b.closest('article')!.querySelector('select')!.value;
      const unit = p.barracks.find(u => u.uid === uid);
      const slot = unit ? padGear(unit.gear).indexOf(null) : -1;
      if (!unit || slot < 0) return message('请先留出装备空格。');
      action = act === 'assign' ? { kind: 'equip', uid, slot, index }
        : { kind: 'pass-gear', from: b.dataset.from!, sourceSlot: index, uid, slot };
    } else if ((act === 'equip' || act === 'unequip' || act === 'sell-slot') && focus) {
      action = { kind: act, ...focus, index };
    } else if (act === 'sell-item' || act === 'sell-permit') action = { kind: act, index };
    else if (act === 'heal-all') action = { kind: act };
    else if (act === 'recruit' || act === 'heal' || act === 'unlock' || act === 'claim' || act === 'accept' || act === 'refresh-contract' || act === 'toggle-pack') {
      action = { kind: act, id };
    } else return;
    const prevBarracksCount = p.barracks.length;
    const next = base.change(action);
    if (!next) return message('操作未完成，请检查金币、兵营或重新打开基地。');
    const heroRecruited = act === 'unlock' && next.barracks.length > prevBarracksCount;
    if ((act === 'recruit' || heroRecruited) && selected.size < cap) {
      const added = next.barracks.at(-1);
      if (added && isUnitEnabledInProfile(added.type, next.expansions)) selected.add(added.uid!);
    }
    p = next;
    syncSelected();
    focus = undefined;
    draw();
    if (action.kind === 'pass-gear' || action.kind === 'equip') {
      const target = p.barracks.find(u => u.uid === action.uid);
      if (target) message((resolveUnitDef(target.type)?.name ?? '队员') + '已装备' + itemWithEffect(target.gear![action.slot]!));
    }
    if (act === 'recruit') message('新兵已入营。');
    if (heroRecruited) message('英雄已消耗许可入营。');
    if (act === 'toggle-pack') message('已更新扩展配置。');
    if (act === 'claim') message('已领取奖励并补充新委托。');
    if (act === 'refresh-contract') message('已刷新委托。');
    if (act === 'heal-all' && p.barracks.some(u => health(u).cost)) message('金币不足，部分伤员尚未治疗。');
  });
  const onBetaSync = () => {
    if (!mask.isConnected) {
      window.removeEventListener('warchess:beta-expedition-sync', onBetaSync);
      return;
    }
    const fresh = base.reload?.();
    if (!fresh) return;
    p = fresh;
    syncSelected();
    focus = undefined;
    draw();
  };
  if (base.reload) window.addEventListener('warchess:beta-expedition-sync', onBetaSync);

  draw();
  if (embedded) {
    base.host!.innerHTML = '';
    base.host!.appendChild(mask);
    return () => {
      window.removeEventListener('warchess:beta-expedition-sync', onBetaSync);
      mask.remove();
    };
  }
  document.body.appendChild(mask);
}

export function openRunPanel(opts: RunPanelOptions): void {
  const { run } = opts;
  const cap = cityCapacity(citySizeFor(run.wallProgress));
  const zone = zoneById(run.zoneId);
  const scenario = zone && zoneScenario(zone, run.seed, run.expansions);
  const mask = document.createElement('div');
  if (!opts.playing) {
    mask.dataset.bgmOverlay = 'run';
    syncBgmScene(zone ? 'expedition' : 'rogue:map');
  }
  mask.className = 'modal-mask';
  mask.innerHTML = `
    <div class="modal rogue-panel">
      <div class="modal-head">
        <h2 class="modal-title-ico">${uiIcon('swords')}${zone?.name ?? `远征搜掠 · 第 ${opts.stageNo} / ${opts.total} 关`}</h2>
        <p>${zone && scenario ? `E${zone.era} · ${zone.size}×${zone.size} · ${zone.chestCount + scenario.mutator.chestDelta} 箱 · ${scenario.biome.name} · ${scenario.mutator.name}${scenario.theme.packId ? ` · ${scenario.theme.name}` : ''}（${scenario.mutator.description}）` : esc(opts.stageTitle)}</p>
      </div>
      <div class="modal-body">
        ${zone ? '' : stageStepperHtml(opts.stageNo, opts.total)}
        <div class="rogue-stats">
          <span class="rogue-chip">${uiIcon('gold')}金币 <b>${run.gold}</b></span>
          <span class="rogue-chip">${uiIcon('swords')}兵额 <b>${run.roster.length} / ${cap}</b></span>
          <span class="rogue-chip">${uiIcon('city')}城市时代 <b>${run.cityEra}</b></span>
          <span class="rogue-chip" title="跨局保留：下一局开局自动带入">
            ${uiIcon('gold')}仓库 <b>${opts.profile ? opts.profile.gold : 0}</b>
            ${opts.profile && opts.profile.keys > 0 ? ` + ${opts.profile.keys} 钥匙` : ''}
          </span>
          <span class="rogue-chip">${uiIcon('flag')}免费建造 <b>${run.freeBuilds}</b></span>
          <span class="rogue-chip">${uiIcon('ready')}遗物 <b>${
            run.relics.length === 0 ? '无' : relicNames(run).join('、')
          }</b></span>
          <span class="rogue-chip">${uiIcon('reset')}重开 <b>${run.allowRestart ? '允许' : '不允许'}</b></span>
        </div>
        ${
          run.roster.length > 0
            ? `<div class="rogue-roster">${run.roster
                .map((u, i) => {
                  const gear = u.gear ?? [];
                  const slots = Array.from({ length: 3 }, (_, s) => {
                    const id = gear[s];
                    const def = id ? itemById(id) : undefined;
                    if (opts.playing) return `<span class="rogue-slot">${def?.name ?? (id === 'cargo:seal' ? '封条' : '空')}</span>`;
                    if (!id || !def) {
                      return '<span class="rogue-slot is-empty" title="空格：留给战利品"></span>';
                    }
                    const bits = itemEffectText(id);
                    return `<button class="rogue-slot" data-rarity="${def.quality}" data-act="sell-gear" data-idx="${i}" data-slot="${s}" title="${esc(def.name)}（${bits}）· 点一下卖掉 ${itemPrice(id)} 金">${badge(id)} ${esc(def.name)}</button>`;
                  }).join('');
                  return `<div class="rogue-unit"><span class="rogue-unit-name">${soldier(u)} · Lv.${u.rank ?? 0} <b>${u.hp}</b></span><span class="rogue-slots">${slots}</span></div>`;
                })
                .join('')}</div>
                <div class="field-hint">${opts.playing ? '出勤前编队与配装' : '点格子里的装备可以卖掉换钱。空格留给战利品。'}</div>`
            : '<div class="field-hint">还没有兵——第一关的兵要在战前征募（切片阶段由关卡自带开局兵）。</div>'
        }
        <div class="field-hint">回到己方城市后按「撤离」，带走城内的兵。</div>
        ${opts.onExport ? button('export-raid', '复制战中存档码') : ''}
      </div>
      <div class="modal-foot">
        <button class="btn btn-primary" data-act="start">${zone ? '继续出勤' : `继续第 ${opts.stageNo} 关`}</button>
        ${opts.onAbandon ? '<button class="btn" data-act="abandon">放弃这局</button>' : ''}
        ${
          run.relics.length > 0
            ? `<button class="btn" data-act="relics">遗物 ${run.relics.length}（看效果）</button>`
            : ''
        }
        <button class="btn" data-act="close">关掉</button>
      </div>
    </div>`;
  mask.querySelector('.modal-foot')!.prepend(hardResetButton(opts.onHardReset));
  mask.addEventListener('click', (ev) => {
    const act = (ev.target as HTMLElement).closest<HTMLElement>('[data-act]')?.dataset.act;
    if (ev.target === mask || act === 'close') {
      mask.remove();
      opts.onClose();
      return;
    }
    if (act === 'export-raid' && opts.onExport) {
      const code = opts.onExport();
      const btn = mask.querySelector('[data-act="export-raid"]')!;
      const manual = () => window.prompt('复制战中存档码', code);
      if (navigator.clipboard) void navigator.clipboard.writeText(code).then(() => { btn.textContent = '已复制 WRE2 存档码'; }, manual);
      else manual();
      return;
    }
    if (act === 'relics') {
      openRelicPanel(opts.run);
      return;
    }
    if (act === 'sell-gear') {
      const el = (ev.target as HTMLElement).closest<HTMLElement>('[data-act="sell-gear"]');
      const idx = Number(el?.dataset.idx);
      const slot = Number(el?.dataset.slot);
      if (Number.isInteger(idx) && Number.isInteger(slot)) {
        mask.remove();
        opts.onSellGear?.(idx, slot);
      }
      return;
    }
    if (act === 'start') {
      mask.remove();
      opts.onStart();
    } else if (act === 'abandon') {
      mask.remove();
      opts.onAbandon?.();
    }
  });
  document.body.appendChild(mask);
}

export interface SettlePanelOptions {
  gold: number;
  taken: RosterUnit[];
  left: RosterUnit[];
  refund: number;
  halfDone: boolean;
  detail?: StageResult;
  healPaid?: number;
  contracts?: string[];
  zone?: boolean;
  onSellSurplus?: () => boolean;
  ending?: 'clear' | 'wiped';
  onNext: () => boolean | void;
}

export function openSettlePanel(opts: SettlePanelOptions): void {
  const mask = document.createElement('div');
  mask.className = 'modal-mask';
  mask.dataset.bgmOverlay = 'settlement';
  syncBgmScene(opts.ending === 'wiped' ? 'defeat' : opts.ending === 'clear' ? 'victory' :
    opts.zone ? 'expedition' : 'rogue:map');
  const d = opts.detail;
  const title = opts.ending === 'wiped' ? '出勤失败' : opts.zone ? '撤离完成' : opts.ending === 'clear' ? '通关' : '撤离完成';
  const fallen = d?.fallen ?? [];
  const surplus = d?.surplus ?? [];
  const value = surplus.reduce((sum, id) => sum + itemPrice(id), 0);
  mask.innerHTML = `
    <div class="modal rogue-panel rogue-bill">
      <div class="modal-head"><h2 class="modal-title-ico">${uiIcon('flag')}${title}</h2>
        <p>${opts.halfDone && opts.ending !== 'wiped' ? '未清场，按三成结算。' : ''}带回 ${opts.taken.length} 人 · 损失 ${opts.left.length + fallen.length} 人</p></div>
      <div class="modal-body">
        ${chips([`金币 +${opts.gold}`, `抚恤 +${opts.refund}`, `战利品变现 ${d?.sold.length ?? 0} 件 +${d?.lootGold ?? 0} 金`,
          `满格丢弃 ${d?.dropped ?? 0} 件`, `治疗费 ${opts.healPaid ?? 0} 金`])}
        ${d?.sold.length ? `<div>已出售 · ${d.sold.map(lootTag).join(' ')}</div>` : ''}
        <div data-surplus>多余入库 ${surplus.length} 件 ${surplus.map(lootTag).join(' ')} ${value && opts.onSellSurplus ? button('sell-surplus', `一键卖多余 +${value} 金`) : ''}</div>
        <div>带回许可 · ${d?.permits.map(lootTag).join(' ') || '无'}</div>
        <h3>生还人员</h3>
        ${opts.taken.map(u => {
          const gain = d?.expGainByUid[u.uid!] ?? 0;
          const before = rankFromExp((u.exp ?? 0) - gain);
          const rank = u.rank ?? 0;
          const gear = u.gear?.map(id => id && lootTag(id)).filter(Boolean).join('、');
          return `<article class="rb-card"><div class="rb-row"><b>${soldier(u)}</b>剩余生命 ${u.hp}
            <strong>本趟经验 +${gain}</strong>
            ${rank > before ? `<mark>Lv.${before} → Lv.${rank}</mark>` : `Lv.${rank}`}</div>
            ${gear || '空装'}${opts.zone ? ' · 回营治疗需 ' + health(u).cost + ' 金' : ''}</article>`;
        }).join('') || '无人撤回'}
        <h3>失联与阵亡</h3>
        <div>城外失联 · ${opts.left.map(soldier).join('、') || '无'}</div>
        <div>阵亡 · ${fallen.map(soldier).join('、') || '无'}</div>
        ${opts.contracts?.map(t => `<strong>${esc(t)}</strong>`).join('') ?? ''}
      </div>
      <div class="modal-foot">
        <button class="btn btn-primary" data-act="next">${opts.zone ? '继续 · 返回基地' : opts.ending ? '返回首页' : '继续'}</button>
      </div>
    </div>`;
  mask.addEventListener('click', (ev) => {
    const act = (ev.target as HTMLElement).closest<HTMLElement>('[data-act]')?.dataset.act;
    if (act === 'sell-surplus' && opts.onSellSurplus?.()) {
      mask.querySelector('[data-surplus]')!.innerHTML = `多余入库 0 件 · 已变现 ${surplus.length} 件 +${value} 金 ${surplus.map(lootTag).join(' ')}`;
    }
    if (act === 'next' && opts.onNext() !== false) {
      mask.remove();
    }
  });
  document.body.appendChild(mask);
}


export interface CardChoiceOptions {
  /** 三个候选：兵种 id + 显示名 + 已有张数（用来提示"再来一张就升级"） */
  cards: Array<{ id: string; name: string; owned: number; note: string }>;
  /** 「不选，拿钱」给多少 */
  money: number;
  onPick: (id: string) => void;
  onSkip: () => void;
}

/**
 * 战后三选一（2026-11-19）。
 *
 * 设计稿里定的是"兵种卡 70% / 战术卡 30% / 永远并列一个不选拿钱"。
 * 切片先只做**兵种卡 + 不选拿钱**——战术卡要一套一次性效果的落点，
 * 那是下一步的事，先别把两种东西混在一个面板里。
 */
export function openCardChoice(opts: CardChoiceOptions): void {
  const mask = document.createElement('div');
  mask.dataset.bgmOverlay = 'cards';
  syncBgmScene('rogue:map');
  mask.className = 'modal-mask';
  mask.innerHTML = `
    <div class="modal rogue-panel">
      <div class="modal-head">
        <h2 class="modal-title-ico">${uiIcon('swords')}三选一</h2>
        <p>三张同名合成一级（每级 +25% 攻血）。</p>
      </div>
      <div class="modal-body">
        <div class="rogue-cards">
          ${opts.cards
            .map(
              (c) => `<button class="rogue-card${c.owned % 3 === 2 ? ' is-upgrade-ready' : ''}" data-pick="${esc(c.id)}">
                <span class="rogue-card-head">
                  <span class="rogue-card-name">${esc(c.name)}</span>
                  ${c.owned % 3 === 2 ? '<span class="rogue-card-tag">再拿升级</span>' : ''}
                </span>
                <span class="rogue-card-note">${esc(c.note)}</span>
                <span class="rogue-card-owned">已有 ${c.owned} 张</span>
              </button>`,
            )
            .join('')}
        </div>
      </div>
      <div class="modal-foot">
        <button class="btn" data-act="skip">不选，拿 ${opts.money} 金</button>
      </div>
    </div>`;
  mask.addEventListener('click', (ev) => {
    const t = ev.target as HTMLElement;
    const pick = t.closest<HTMLElement>('[data-pick]')?.dataset.pick;
    if (pick) {
      mask.remove();
      opts.onPick(pick);
      return;
    }
    if (t.closest<HTMLElement>('[data-act="skip"]')) {
      mask.remove();
      opts.onSkip();
    }
  });
  document.body.appendChild(mask);
}


export interface RestPanelOptions {
  /** 城墙加固进度（几次能升一级由 roster.WALL_STEPS 决定） */
  wallProgress: number;
  /** 城墙要到第几次才升一级 */
  wallSteps: number;
  /** 当前城市边长与兵额 */
  citySize: number;
  capacity: number;
  /** 花名册（用来显示"修整"会回多少血） */
  roster: Array<{ type: string; hp: number }>;
  /** 已经抽过几种卡（面板上显示一下） */
  cardKinds: number;
  /** 上一关结束时的城血（0 = 第一关，按满血算） */
  cityHp: number;
  /** 城市时代与升下一代的价钱（升城**不占整备次数**） */
  cityEra: number;
  upgradeCost: number | null;
  gold: number;
  onUpgradeCity: () => void;
  onPick: (kind: 'wall' | 'repairCity' | 'card') => void;
}

/**
 * 整备关（2026-11-19）。
 *
 * 三选一，**每项都只有一个方向**：加固城墙（累计两次升一级）/ 修整部队（回满血）/
 * 升一级兵种卡。为什么是"三选一"而不是全给：整备关是这一 run 里少数几个
 * "必须放弃点什么"的地方，全给就变成了纯奖励，节奏会塌。
 */
export function openRestPanel(opts: RestPanelOptions): void {
  const wallLeft = opts.wallSteps - (opts.wallProgress % opts.wallSteps);
  const mask = document.createElement('div');
  mask.dataset.bgmOverlay = 'rest';
  syncBgmScene('rogue:map');
  mask.className = 'modal-mask';
  mask.innerHTML = `
    <div class="modal rogue-panel">
      <div class="modal-head">
        <h2 class="modal-title-ico">${uiIcon('city')}整备</h2>
        <p>停下来喘口气，只能选一件。</p>
      </div>
      <div class="modal-body">
        <div class="field-hint">
          城市是 ${opts.cityEra} 代 · 金币 ${opts.gold}
          ${
            opts.upgradeCost === null
              ? '　（已经到顶）'
              : `　升到 ${opts.cityEra + 1} 代要 ${opts.upgradeCost} 金——<b>不占这次整备</b>`
          }
        </div>
        <div class="rogue-cards">
          <button class="rogue-card" data-rest="wall">
            <span class="rogue-card-name">加固城墙</span>
            <span class="rogue-card-note">再加固 ${wallLeft} 次升一级（兵额 ${opts.capacity} → ${
              opts.capacity + (opts.citySize * 2 + 1)
            }）</span>
            <span class="rogue-card-owned">当前：${opts.citySize}×${opts.citySize} · 已加固 ${opts.wallProgress} 次</span>
          </button>
          <button class="rogue-card" data-rest="repairCity">
            <span class="rogue-card-name">修城</span>
            <span class="rogue-card-note">下一关开局城市回满血（城血跨关保留，打完仗是带着伤进下一关的）</span>
            <span class="rogue-card-owned">当前城血：${opts.cityHp > 0 ? opts.cityHp : '满'}</span>
          </button>
          <button class="rogue-card" data-rest="card">
            <span class="rogue-card-name">升一级兵种卡</span>
            <span class="rogue-card-note">直接给一张已有的卡 +1 级（等于一次补满三张）</span>
            <span class="rogue-card-owned">已抽 ${opts.cardKinds} 种</span>
          </button>
        </div>
      </div>
      <div class="modal-foot">
        ${
          opts.upgradeCost !== null
            ? `<button class="btn ${opts.gold >= opts.upgradeCost ? 'btn-primary' : ''}" data-upgrade-city ${
                opts.gold >= opts.upgradeCost ? '' : 'disabled'
              }>升城市：${opts.cityEra} → ${opts.cityEra + 1} 代（${opts.upgradeCost} 金）</button>`
            : '<span class="field-hint">城市已到顶代</span>'
        }
      </div>
    </div>`;
  mask.addEventListener('click', (ev) => {
    const t = ev.target as HTMLElement;
    /*
     * 升城**不关面板、不占三选一**（2026-11-19 用户定）：
     * 它是花钱买成长，和"停下来整备一次"是两件事。
     */
    if (t.closest('[data-upgrade-city]')) {
      const btn = t.closest<HTMLButtonElement>('[data-upgrade-city]')!;
      if (!btn.disabled) opts.onUpgradeCity();
      return;
    }
    const kind = t.closest<HTMLElement>('[data-rest]')?.dataset.rest;
    if (!kind) return;
    mask.remove();
    opts.onPick(kind as 'wall' | 'repairCity' | 'card');
  });
  document.body.appendChild(mask);
}


/**
 * 遗物一览（2026-11-19）。
 *
 * 之前只有关卡面板上一句"遗物：铁壁"，效果只写在代码注释里——
 * 玩家拿了什么、有什么用，界面上一概看不到。这一页把**每一件遗物**
 * 连同效果一起列出来：已获得的实心显示，没获得的灰掉（名字也藏着，
 * 免得剧透还没打到的东西）。
 */
export function openRelicPanel(run: RunState): void {
  const mask = document.createElement('div');
  mask.className = 'modal-mask';
  const owned = new Set(run.relics);
  mask.innerHTML = `
    <div class="modal rogue-panel">
      <div class="modal-head">
        <h2 class="modal-title-ico">${uiIcon('ready')}遗物 ${owned.size} / ${RELICS.length}</h2>
        <p>遗物靠"打谁"获得：精英与 Boss 关固定掉落，拿到就永久生效。</p>
      </div>
      <div class="modal-body">
        <div class="rogue-cards">
          ${RELICS.map((r) => {
            const has = owned.has(r.id);
            return `<div class="rogue-card${has ? '' : ' is-locked'}">
              <span class="rogue-card-name">${has ? esc(r.name) : '？？？'}</span>
              <span class="rogue-card-note">${has ? esc(r.blurb) : '还没拿到'}</span>
              <span class="rogue-card-owned">${has ? '已获得' : '未获得'}</span>
            </div>`;
          }).join('')}
        </div>
      </div>
      <div class="modal-foot">
        <button class="btn" data-act="close">关掉</button>
      </div>
    </div>`;
  mask.addEventListener('click', (ev) => {
    const t = ev.target as HTMLElement;
    if (t === mask || t.closest('[data-act="close"]')) mask.remove();
  });
  document.body.appendChild(mask);
}
