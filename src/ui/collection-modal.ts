/**
 * 局外「典藏与成就」殿堂弹窗与实时成就解锁横幅。
 *
 * 四大页签：
 * 1. 成就殿堂：36 项分阶成就（铜/银/金/秘）、分类与达成筛选、进度条与解锁时间戳；
 * 2. 兵种图鉴：直接复用棋盘斜俯视画笔渲染全彩兵种缩略图，区分「已统帅 / 已目击 / 未发现」，
 *    遵守 `manual-lock.ts` 的收容物防剧透锁，点选展开完整属性与个人统帅次数；
 * 3. 诸神与专题：诸神之门 13 真神殿堂墙、各章节星级进度条、扩展包探索录；
 * 4. 生涯战绩：16 项累计数据、胜率、图鉴收集度与统帅段位称号。
 */

import { UNIT_TYPES, eraDef, isPseudoUnit } from '../core/config.ts';
import { isExpansionHidden } from '../core/channel.ts';
import { EXPANSIONS } from '../core/expansions.ts';
import { abilityById } from '../core/ability-registry.ts';
import { PANTHEON, godType } from '../core/gods/data.ts';
import { manualUnitLocked } from '../core/manual-lock.ts';
import { clearedLevelIds } from '../core/chapter.ts';
import type { UnitTypeDef } from '../core/types.ts';
import { CHAPTERS } from '../levels/chapters.ts';
import { clearedSet, readProgress, starGradesOf, type ChapterProgress } from '../storage/chapter-progress.ts';
import { loadRogueProgress, type RogueProgress } from '../storage/rogue.ts';
import {
  CATEGORY_LABEL,
  TIER_LABEL,
  TIER_POINTS,
  collectionOverview,
  listAchievementViews,
  markAchievementsRead,
  readCollection,
  syncCollectionFromProgress,
  type AchievementCategory,
  type AchievementDef,
  type CollectionRecord,
} from '../storage/collection.ts';
import { uiIcon } from './icons.ts';
import { playSfx } from './sfx.ts';
import { getUnitArtBridge } from './unit-art-bridge.ts';
import { unitThumbDataUrl } from './unit-thumb.ts';
import { cycleDialogTab } from './dialog-keys.ts';

export type CollectionTab = 'achievements' | 'codex' | 'showcase' | 'dossier';

export interface CollectionModalOptions {
  initialTab?: CollectionTab;
  host?: HTMLElement;
  storage?: Storage;
  progress?: ChapterProgress;
  rogue?: RogueProgress | null;
}

interface CodexUnitItem {
  def: UnitTypeDef;
  packId: string;
  packName: string;
  lockedSpoiler: boolean;
}

const thumbCache = new Map<string, string | null>();
let activeClose: (() => void) | null = null;

function esc(text: string): string {
  return text
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;');
}

function fmtDate(ts: number | null): string {
  if (!ts || ts <= 0) return '已达成';
  const d = new Date(ts);
  if (Number.isNaN(d.getTime())) return '已达成';
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}/${m}/${day}`;
}

function commanderRankOf(points: number): { name: string; nextAt: number | null } {
  if (points >= 800) return { name: '万神御主', nextAt: null };
  if (points >= 520) return { name: '时代霸主', nextAt: 800 };
  if (points >= 300) return { name: '百战统帅', nextAt: 520 };
  if (points >= 140) return { name: '沙场宿将', nextAt: 300 };
  if (points >= 40) return { name: '先锋校尉', nextAt: 140 };
  return { name: '初出茅庐', nextAt: 40 };
}

function getThumbCached(def: UnitTypeDef, size: number, mono = false, doc?: Document): string | null {
  const key = `${def.id}|${size}|${mono ? 1 : 0}`;
  if (thumbCache.has(key)) return thumbCache.get(key) ?? null;
  const url = unitThumbDataUrl({
    type: def.id,
    def,
    owner: 'A',
    size,
    mono,
    doc,
  });
  // 只有画笔已就绪时才缓存 null，避免懒加载完成前被永久缓存成缺失
  if (url || getUnitArtBridge()) thumbCache.set(key, url);
  return url;
}

function buildCodexCatalog(clearedLevels: ReadonlySet<string>): {
  items: CodexUnitItem[];
  packs: Array<{ id: string; name: string }>;
} {
  const seen = new Set<string>();
  const items: CodexUnitItem[] = [];
  const packs: Array<{ id: string; name: string }> = [{ id: 'base', name: '经典本体' }];

  for (const def of Object.values(UNIT_TYPES)) {
    if (isPseudoUnit(def.id) || seen.has(def.id)) continue;
    seen.add(def.id);
    items.push({
      def,
      packId: 'base',
      packName: '经典本体',
      lockedSpoiler: manualUnitLocked(def.id, clearedLevels),
    });
  }

  for (const exp of EXPANSIONS) {
    if (isExpansionHidden(exp) || !exp.units?.length) continue;
    let added = 0;
    for (const def of exp.units) {
      if (isPseudoUnit(def.id) || seen.has(def.id)) continue;
      seen.add(def.id);
      added += 1;
      items.push({
        def,
        packId: exp.id,
        packName: exp.name,
        lockedSpoiler: manualUnitLocked(def.id, clearedLevels),
      });
    }
    if (added > 0) packs.push({ id: exp.id, name: exp.name });
  }

  items.sort((a, b) => a.def.era - b.def.era || a.def.cost - b.def.cost || a.def.name.localeCompare(b.def.name, 'zh-CN'));
  return { items, packs };
}

/* ── 实时成就解锁横幅（队列防叠压，不阻挡棋盘操作） ────────────────── */

const bannerQueue: Array<{ def: AchievementDef; onOpen?: () => void }> = [];
let bannerRunning = false;

function pumpBannerQueue(): void {
  if (bannerRunning || bannerQueue.length === 0 || typeof document === 'undefined') return;
  const next = bannerQueue.shift()!;
  bannerRunning = true;

  playSfx(next.def.tier === 'bronze' ? 'chest-open' : 'era-up');

  const wrap = document.createElement('div');
  wrap.className = `ach-banner tier-${next.def.tier}`;
  wrap.setAttribute('role', 'status');
  wrap.setAttribute('aria-live', 'polite');
  wrap.innerHTML = `
    <div class="ach-banner-crest" aria-hidden="true">${uiIcon('trophy')}</div>
    <div class="ach-banner-body">
      <div class="ach-banner-kicker">
        <span>成就解锁</span>
        <span class="ach-tier-tag tier-${next.def.tier}">${TIER_LABEL[next.def.tier]} · +${TIER_POINTS[next.def.tier]}</span>
      </div>
      <div class="ach-banner-title">${esc(next.def.title)}</div>
      <div class="ach-banner-desc">${esc(next.def.desc)}</div>
    </div>
  `;

  let closed = false;
  const close = (): void => {
    if (closed) return;
    closed = true;
    wrap.classList.add('is-leaving');
    window.setTimeout(() => {
      wrap.remove();
      bannerRunning = false;
      pumpBannerQueue();
    }, 240);
  };

  if (next.onOpen) {
    wrap.classList.add('is-clickable');
    wrap.title = '点击查看典藏与成就';
    wrap.addEventListener('click', () => {
      close();
      next.onOpen?.();
    });
  }

  document.body.appendChild(wrap);
  window.setTimeout(close, 3400);
}

/** 弹出成就解锁横幅（支持一次解锁多个成就时依次队列展示） */
export function showAchievementBanners(
  unlocked: readonly AchievementDef[],
  onOpenHall?: () => void,
): void {
  if (!unlocked.length || typeof document === 'undefined') return;
  // 极端情况（如一次性补领大量旧成就）只连播前 3 条，避免刷屏过久
  const batch = unlocked.slice(0, 3);
  for (const def of batch) {
    bannerQueue.push({ def, onOpen: onOpenHall });
  }
  pumpBannerQueue();
}

/* ── 典藏与成就主弹窗 ─────────────────────────────────────────────── */

export function openCollectionModal(opts: CollectionModalOptions = {}): () => void {
  if (activeClose) {
    activeClose();
    activeClose = null;
  }

  const host = opts.host ?? document.body;
  const doc = host.ownerDocument;
  const storage = opts.storage ?? (typeof localStorage !== 'undefined' ? localStorage : undefined);
  const progress = opts.progress ?? (storage ? readProgress(storage) : {});
  const rogue = opts.rogue !== undefined ? opts.rogue : (storage ? loadRogueProgress(storage) : null);

  // 打开前自动与最新章节/远征进度对账，并清空未读红点
  syncCollectionFromProgress(progress, rogue, storage, true);
  markAchievementsRead(storage);

  const rec: CollectionRecord = readCollection(storage);
  const ov = collectionOverview(rec, progress, rogue);
  const rank = commanderRankOf(ov.points);
  const clearedNodes = clearedSet(progress);
  const clearedLevels = clearedLevelIds(CHAPTERS, clearedNodes);
  const { items: codexItems, packs: codexPacks } = buildCodexCatalog(clearedLevels);

  let activeTab: CollectionTab = opts.initialTab ?? 'achievements';
  let achCategory: 'all' | AchievementCategory = 'all';
  let achStatus: 'all' | 'unlocked' | 'locked' = 'all';
  let codexPack = 'all';
  let codexStatus: 'all' | 'commanded' | 'seen' | 'unseen' = 'all';
  let codexQuery = '';
  let inspectedUnitId: string | null = null;

  let totalStars = 0;
  for (const r of Object.values(progress)) {
    if (r?.cleared) totalStars += Math.min(3, r.stars?.length ?? 0);
  }
  const codexTotal = codexItems.length;
  const codexPct = codexTotal > 0 ? Math.min(100, Math.round((ov.discoveredUnits / codexTotal) * 100)) : 0;

  const mask = doc.createElement('div');
  mask.className = 'modal-mask col-mask';
  mask.innerHTML = `
    <div class="modal col-modal" role="dialog" aria-modal="true" aria-label="典藏与成就">
      <div class="modal-head col-head">
        <div class="col-head-title-wrap">
          <div class="col-title-row">
            <span class="col-title-ico" aria-hidden="true">${uiIcon('trophy')}</span>
            <h2 class="col-title">典藏与成就</h2>
            <span class="col-rank-pill">${esc(rank.name)}</span>
          </div>
          <p class="col-sub">
            成就 <b>${ov.unlockedCount} / ${ov.totalAchievements}</b>
            · 点数 <b>${ov.points}</b> / ${ov.maxPoints}
            · 兵种图鉴 <b>${ov.discoveredUnits} / ${codexTotal}</b>（${codexPct}%）
            · 战役星数 <b>${totalStars}</b>
          </p>
        </div>
        <button type="button" class="wiki-close col-close" data-col-close aria-label="关闭">${uiIcon('close')}</button>
      </div>

      <div class="col-tabs" role="tablist" aria-label="典藏栏目">
        <button type="button" class="col-tab" data-col-tab="achievements" role="tab">成就殿堂 <small>${ov.unlockedCount}/${ov.totalAchievements}</small></button>
        <button type="button" class="col-tab" data-col-tab="codex" role="tab">兵种图鉴 <small>${ov.discoveredUnits}/${codexTotal}</small></button>
        <button type="button" class="col-tab" data-col-tab="showcase" role="tab">诸神与专题 <small>${ov.summonedGods}/${ov.totalGods}</small></button>
        <button type="button" class="col-tab" data-col-tab="dossier" role="tab">生涯战绩</button>
      </div>

      <div class="col-body" data-col-body></div>
    </div>
  `;

  const bodyEl = mask.querySelector<HTMLElement>('[data-col-body]')!;
  const tabBtns = [...mask.querySelectorAll<HTMLButtonElement>('[data-col-tab]')];

  function renderAchievementsTab(): void {
    const allViews = listAchievementViews(rec, progress, rogue);
    const filtered = allViews.filter((v) => {
      if (achCategory !== 'all' && v.def.category !== achCategory) return false;
      if (achStatus === 'unlocked' && !v.unlocked) return false;
      if (achStatus === 'locked' && v.unlocked) return false;
      return true;
    });
    // 已达成的置顶（按最新解锁排前），未达成的按完成度高到低排，给玩家最清晰的“快达成了”正反馈
    filtered.sort((a, b) => {
      if (a.unlocked !== b.unlocked) return a.unlocked ? -1 : 1;
      if (a.unlocked && b.unlocked) return (b.unlockedAt ?? 0) - (a.unlockedAt ?? 0);
      const ra = a.current / Math.max(1, a.target);
      const rb = b.current / Math.max(1, b.target);
      return rb - ra;
    });

    const cats: Array<['all' | AchievementCategory, string]> = [
      ['all', '全部'],
      ['campaign', CATEGORY_LABEL.campaign],
      ['combat', CATEGORY_LABEL.combat],
      ['economy', CATEGORY_LABEL.economy],
      ['gods', CATEGORY_LABEL.gods],
      ['modes', CATEGORY_LABEL.modes],
      ['collection', CATEGORY_LABEL.collection],
    ];

    bodyEl.innerHTML = `
      <div class="col-toolbar">
        <div class="col-pills" role="group" aria-label="成就分类">
          ${cats.map(([k, label]) =>
            `<button type="button" class="col-pill${achCategory === k ? ' active' : ''}" data-ach-cat="${k}">${label}</button>`,
          ).join('')}
        </div>
        <div class="col-seg" role="group" aria-label="达成状态">
          <button type="button" class="col-seg-btn${achStatus === 'all' ? ' active' : ''}" data-ach-status="all">全部</button>
          <button type="button" class="col-seg-btn${achStatus === 'unlocked' ? ' active' : ''}" data-ach-status="unlocked">已达成</button>
          <button type="button" class="col-seg-btn${achStatus === 'locked' ? ' active' : ''}" data-ach-status="locked">未达成</button>
        </div>
      </div>

      ${filtered.length === 0
        ? '<div class="col-empty">当前筛选条件下暂无成就条目。</div>'
        : `<div class="col-ach-grid">
            ${filtered.map((v) => {
              const pct = Math.min(100, Math.round((v.current / Math.max(1, v.target)) * 100));
              return `
                <article class="col-ach-card tier-${v.def.tier}${v.unlocked ? ' is-unlocked' : ''}">
                  <div class="col-ach-medal tier-${v.def.tier}" aria-hidden="true">
                    ${uiIcon('trophy')}
                    <span>${TIER_LABEL[v.def.tier]}</span>
                  </div>
                  <div class="col-ach-info">
                    <div class="col-ach-top">
                      <h3 class="col-ach-name">${esc(v.def.title)}</h3>
                      <span class="col-ach-pts">+${TIER_POINTS[v.def.tier]}</span>
                    </div>
                    <p class="col-ach-desc">${esc(v.def.desc)}</p>
                    <div class="col-ach-foot">
                      <div class="col-bar"><span style="width:${pct}%"></span></div>
                      <span class="col-ach-meta">${v.unlocked ? fmtDate(v.unlockedAt) : `${v.current} / ${v.target}`}</span>
                    </div>
                  </div>
                </article>
              `;
            }).join('')}
          </div>`}
    `;
  }

  function renderCodexTab(): void {
    const seenSet = new Set(rec.seenUnits);
    const q = codexQuery.trim().toLowerCase();

    const filtered = codexItems.filter((item) => {
      if (codexPack !== 'all' && item.packId !== codexPack) return false;
      const usedCount = rec.usedUnits[item.def.id] ?? 0;
      const isCommanded = usedCount > 0;
      const isSeen = isCommanded || seenSet.has(item.def.id);
      if (codexStatus === 'commanded' && !isCommanded) return false;
      if (codexStatus === 'seen' && (!isSeen || isCommanded)) return false;
      if (codexStatus === 'unseen' && isSeen) return false;
      if (q) {
        if (item.lockedSpoiler) return false;
        const hay = `${item.def.name} ${item.def.id} ${item.packName}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });

    const inspected = inspectedUnitId
      ? codexItems.find((i) => i.def.id === inspectedUnitId)
      : undefined;

    let detailHtml = '';
    if (inspected && !inspected.lockedSpoiler) {
      const d = inspected.def;
      const usedCount = rec.usedUnits[d.id] ?? 0;
      const isSeen = usedCount > 0 || seenSet.has(d.id);
      const bigUrl = isSeen ? getThumbCached(d, 68, false, doc) : null;
      const abNames = (d.abilities ?? [])
        .map((id) => abilityById(id)?.name)
        .filter((x): x is string => Boolean(x));
      detailHtml = `
        <div class="col-detail">
          <div class="col-detail-art${isSeen ? '' : ' is-unseen'}">
            ${bigUrl ? `<img src="${bigUrl}" alt="${esc(d.name)}" draggable="false">` : `<span>${esc(d.short)}</span>`}
          </div>
          <div class="col-detail-main">
            <div class="col-detail-head">
              <h3>${esc(d.name)}</h3>
              <span class="col-chip">时代 ${d.era} · ${esc(eraDef(d.era).name)}</span>
              <span class="col-chip">${esc(inspected.packName)}</span>
              <span class="col-chip ${usedCount > 0 ? 'is-gold' : isSeen ? 'is-seen' : ''}">
                ${usedCount > 0 ? `曾统帅 ${usedCount} 次` : isSeen ? '战场已目击' : '尚未发现'}
              </span>
              <button type="button" class="col-detail-close" data-codex-clear-detail aria-label="收起详情">${uiIcon('close')}</button>
            </div>
            <div class="col-detail-stats">
              <span>造价 <b>${d.cost}</b></span>
              <span>生命 <b>${d.maxHp}</b></span>
              <span>攻击 <b>${d.atk}${d.burst && d.burst > 1 ? `×${d.burst}` : ''}</b></span>
              <span>护甲 <b>${d.armor}</b></span>
              <span>移动 <b>${d.move}</b></span>
              <span>射程 <b>${d.range}</b></span>
              <span>视野 <b>${d.vision}</b></span>
            </div>
            ${abNames.length ? `<div class="col-detail-abs">${abNames.map((n) => `<span>${esc(n)}</span>`).join('')}</div>` : ''}
          </div>
        </div>
      `;
    }

    bodyEl.innerHTML = `
      <div class="col-toolbar col-toolbar-codex">
        <input type="search" class="col-search" data-codex-search placeholder="搜索兵种名称或扩展…" value="${esc(codexQuery)}" />
        <select class="col-select" data-codex-pack aria-label="按来源筛选">
          <option value="all"${codexPack === 'all' ? ' selected' : ''}>全部来源（${codexItems.length}）</option>
          ${codexPacks.map((p) => `<option value="${esc(p.id)}"${codexPack === p.id ? ' selected' : ''}>${esc(p.name)}</option>`).join('')}
        </select>
        <div class="col-seg" role="group" aria-label="点亮状态">
          <button type="button" class="col-seg-btn${codexStatus === 'all' ? ' active' : ''}" data-codex-status="all">全部</button>
          <button type="button" class="col-seg-btn${codexStatus === 'commanded' ? ' active' : ''}" data-codex-status="commanded">已统帅</button>
          <button type="button" class="col-seg-btn${codexStatus === 'seen' ? ' active' : ''}" data-codex-status="seen">已目击</button>
          <button type="button" class="col-seg-btn${codexStatus === 'unseen' ? ' active' : ''}" data-codex-status="unseen">未发现</button>
        </div>
      </div>

      ${detailHtml}

      ${filtered.length === 0
        ? '<div class="col-empty">没有符合条件的兵种。</div>'
        : `<div class="col-codex-grid">
            ${filtered.map((item) => {
              const d = item.def;
              const usedCount = rec.usedUnits[d.id] ?? 0;
              const isCommanded = usedCount > 0;
              const isSeen = isCommanded || seenSet.has(d.id);
              if (item.lockedSpoiler) {
                return `
                  <div class="col-unit-card is-spoiler" title="通关对应收容关卡后解锁档案">
                    <div class="col-unit-thumb"><span>?</span></div>
                    <div class="col-unit-name">机密收容物</div>
                    <div class="col-unit-sub">通关解锁</div>
                  </div>
                `;
              }
              const url = getThumbCached(d, 44, !isSeen, doc);
              const stateCls = isCommanded ? 'is-commanded' : isSeen ? 'is-seen' : 'is-unseen';
              const activeCls = inspectedUnitId === d.id ? ' is-selected' : '';
              return `
                <button type="button" class="col-unit-card ${stateCls}${activeCls}" data-codex-unit="${esc(d.id)}">
                  ${isCommanded ? `<span class="col-unit-badge" title="曾统帅 ${usedCount} 次">★</span>` : ''}
                  <div class="col-unit-thumb">
                    ${url ? `<img src="${url}" alt="${esc(d.name)}" draggable="false">` : `<span>${esc(d.short)}</span>`}
                  </div>
                  <div class="col-unit-name">${esc(d.name)}</div>
                  <div class="col-unit-sub">E${d.era} · ${isCommanded ? `统帅 ${usedCount}` : isSeen ? '已目击' : '未发现'}</div>
                </button>
              `;
            }).join('')}
          </div>`}
    `;
  }

  function renderShowcaseTab(): void {
    const summonedSet = new Set(rec.summonedGods);
    const expSet = new Set(rec.usedExpansions);
    const visibleExps = EXPANSIONS.filter((e) => !isExpansionHidden(e));

    const godUnitMap = new Map<string, UnitTypeDef>();
    const gateExp = EXPANSIONS.find((e) => e.id === 'gate-of-the-gods');
    for (const u of gateExp?.units ?? []) godUnitMap.set(u.id, u);

    const godCards = PANTHEON.map((p) => {
      const id = godType(p.key);
      const def = godUnitMap.get(id);
      const summoned = summonedSet.has(id);
      const thumb = def ? getThumbCached(def, 52, !summoned, doc) : null;
      return `
        <div class="col-god-card${summoned ? ' is-summoned' : ' is-unseen'}">
          <div class="col-god-thumb">
            ${thumb ? `<img src="${thumb}" alt="${esc(p.title)}" draggable="false">` : `<span>${esc(p.sign)}</span>`}
          </div>
          <div class="col-god-meta">
            <div class="col-god-title-row">
              <b>${esc(p.title)}</b>
              <span class="col-god-state">${summoned ? '已请神' : `需 ${p.faith} 信仰`}</span>
            </div>
            <div class="col-god-power">${esc(p.power)}</div>
          </div>
        </div>
      `;
    }).join('');

    const chapterRows = CHAPTERS.map((ch) => {
      let cleared = 0;
      let stars = 0;
      let goldNodes = 0;
      for (const n of ch.nodes) {
        const r = progress[n.id];
        if (!r?.cleared) continue;
        cleared += 1;
        stars += Math.min(3, r.stars?.length ?? 0);
        const grades = starGradesOf(progress, n.id);
        if (grades.length >= 3 && grades.every((g) => g === 'gold')) goldNodes += 1;
      }
      const pct = ch.nodes.length ? Math.round((cleared / ch.nodes.length) * 100) : 0;
      return `
        <div class="col-ch-row">
          <div class="col-ch-head">
            <b>${esc(ch.title)}</b>
            <span>通关 ${cleared} / ${ch.nodes.length}${stars > 0 ? ` · 困难星 ${stars}` : ''}${goldNodes > 0 ? ` · 金星满评 ${goldNodes}` : ''}</span>
          </div>
          <div class="col-bar"><span style="width:${pct}%"></span></div>
        </div>
      `;
    }).join('');

    const expChips = visibleExps.map((e) => {
      const tried = expSet.has(e.id);
      return `<span class="col-exp-chip${tried ? ' is-tried' : ''}" title="${esc(e.blurb ?? '')}">${tried ? '✓ ' : ''}${esc(e.name)}</span>`;
    }).join('');

    bodyEl.innerHTML = `
      <section class="col-sec">
        <div class="col-sec-head">
          <h3>诸神之门 · 十三真神殿</h3>
          <span>已请出 ${ov.summonedGods} / ${ov.totalGods} 位</span>
        </div>
        <div class="col-god-grid">${godCards}</div>
      </section>

      <section class="col-sec">
        <div class="col-sec-head">
          <h3>战役与模式星图</h3>
          <span>累计 ${totalStars} 颗困难星</span>
        </div>
        <div class="col-ch-list">${chapterRows}</div>
      </section>

      <section class="col-sec">
        <div class="col-sec-head">
          <h3>扩展包探索录</h3>
          <span>已体验 ${visibleExps.filter((e) => expSet.has(e.id)).length} / ${visibleExps.length} 个</span>
        </div>
        <div class="col-exp-list">${expChips}</div>
      </section>
    `;
  }

  function renderDossierTab(): void {
    const st = rec.stats;
    const winRate = st.matchesPlayed > 0 ? `${Math.round((st.matchesWon / st.matchesPlayed) * 100)}%` : '—';
    const fastest = st.fastestWinRounds > 0 ? `${st.fastestWinRounds} 轮` : '—';
    const topCommanded = Object.entries(rec.usedUnits)
      .filter(([id]) => !isPseudoUnit(id))
      .sort((a, b) => b[1] - a[1])
      .slice(0, 6)
      .map(([id, count]) => {
        const item = codexItems.find((c) => c.def.id === id);
        if (!item || item.lockedSpoiler) return '';
        const url = getThumbCached(item.def, 40, false, doc);
        return `
          <div class="col-top-unit">
            <div class="col-top-thumb">${url ? `<img src="${url}" alt="${esc(item.def.name)}" draggable="false">` : `<span>${esc(item.def.short)}</span>`}</div>
            <div>
              <b>${esc(item.def.name)}</b>
              <small>统帅 ${count} 次</small>
            </div>
          </div>
        `;
      })
      .filter(Boolean)
      .join('');

    const cards: Array<[string, string, string]> = [
      ['统帅段位', rank.name, rank.nextAt ? `距下一段位还差 ${rank.nextAt - ov.points} 点` : '已达最高段位'],
      ['胜场 / 总场次', `${st.matchesWon} / ${st.matchesPlayed}`, `胜率 ${winRate}`],
      ['累计歼敌', `${st.totalKills}`, '击破敌方单位总数'],
      ['攻城略地', `${st.citiesCaptured}`, '占领或重建城池数'],
      ['征召部队', `${st.unitsRecruited}`, '亲手招募单位数'],
      ['修建工事', `${st.buildingsBuilt}`, '建造设施与防线数'],
      ['施放技能', `${st.skillsCast}`, '主动技能与神术次数'],
      ['最高时代', `时代 ${st.maxEraReached}`, eraDef(st.maxEraReached).name],
      ['最快胜局', fastest, `零损完胜 ${st.zeroLossWins} 次`],
      ['诸神仪轨', `请神 ${st.godsSummonedCount}`, `登神 ${st.godsAscendedCount} 次`],
      ['无双进化', `${st.musouEvolutions} 次`, '无双模式兵种进阶'],
      ['远征战果', `撤离 ${Math.max(st.expeditionExtracts, rogue?.profile?.extracts ?? 0)}`, `通关 ${Math.max(st.expeditionClears, rogue?.profile?.clears ?? 0)} · 开箱 ${st.expeditionChests}`],
    ];

    bodyEl.innerHTML = `
      <div class="col-dossier-grid">
        ${cards.map(([label, val, sub]) => `
          <div class="col-stat-card">
            <span class="col-stat-label">${esc(label)}</span>
            <strong class="col-stat-val">${esc(val)}</strong>
            <small class="col-stat-sub">${esc(sub)}</small>
          </div>
        `).join('')}
      </div>

      ${topCommanded ? `
        <section class="col-sec">
          <div class="col-sec-head">
            <h3>最常统帅兵种</h3>
            <span>按累计出征与征召次数</span>
          </div>
          <div class="col-top-grid">${topCommanded}</div>
        </section>
      ` : ''}
    `;
  }

  function renderActiveTab(): void {
    for (const btn of tabBtns) {
      const on = btn.dataset.colTab === activeTab;
      btn.classList.toggle('active', on);
      btn.setAttribute('aria-selected', String(on));
    }
    if (activeTab === 'achievements') renderAchievementsTab();
    else if (activeTab === 'codex') renderCodexTab();
    else if (activeTab === 'showcase') renderShowcaseTab();
    else renderDossierTab();
  }

  const close = (): void => {
    doc.removeEventListener('keydown', onKeyDown);
    mask.remove();
    if (activeClose === close) activeClose = null;
  };

  const onKeyDown = (e: KeyboardEvent): void => {
    if (e.key === 'Escape') {
      e.preventDefault();
      close();
      return;
    }
    cycleDialogTab(mask, e);
  };

  mask.addEventListener('click', (e) => {
    const target = e.target as HTMLElement | null;
    if (!target) return;
    if (target === mask || target.closest('[data-col-close]')) {
      playSfx('ui-cancel');
      close();
      return;
    }
    const tabBtn = target.closest<HTMLButtonElement>('[data-col-tab]');
    if (tabBtn?.dataset.colTab) {
      activeTab = tabBtn.dataset.colTab as CollectionTab;
      playSfx('ui-click');
      renderActiveTab();
      return;
    }
    const catBtn = target.closest<HTMLButtonElement>('[data-ach-cat]');
    if (catBtn?.dataset.achCat) {
      achCategory = catBtn.dataset.achCat as 'all' | AchievementCategory;
      renderAchievementsTab();
      return;
    }
    const stBtn = target.closest<HTMLButtonElement>('[data-ach-status]');
    if (stBtn?.dataset.achStatus) {
      achStatus = stBtn.dataset.achStatus as 'all' | 'unlocked' | 'locked';
      renderAchievementsTab();
      return;
    }
    const csBtn = target.closest<HTMLButtonElement>('[data-codex-status]');
    if (csBtn?.dataset.codexStatus) {
      codexStatus = csBtn.dataset.codexStatus as 'all' | 'commanded' | 'seen' | 'unseen';
      renderCodexTab();
      return;
    }
    const unitBtn = target.closest<HTMLButtonElement>('[data-codex-unit]');
    if (unitBtn?.dataset.codexUnit) {
      inspectedUnitId = inspectedUnitId === unitBtn.dataset.codexUnit ? null : unitBtn.dataset.codexUnit;
      playSfx('ui-select');
      renderCodexTab();
      return;
    }
    if (target.closest('[data-codex-clear-detail]')) {
      inspectedUnitId = null;
      renderCodexTab();
    }
  });

  mask.addEventListener('input', (e) => {
    const target = e.target as HTMLElement | null;
    if (target instanceof HTMLInputElement && target.matches('[data-codex-search]')) {
      codexQuery = target.value;
      const pos = target.selectionStart ?? codexQuery.length;
      renderCodexTab();
      const nextInput = bodyEl.querySelector<HTMLInputElement>('[data-codex-search]');
      if (nextInput) {
        nextInput.focus();
        nextInput.setSelectionRange(pos, pos);
      }
    }
  });

  mask.addEventListener('change', (e) => {
    const target = e.target as HTMLElement | null;
    if (target instanceof HTMLSelectElement && target.matches('[data-codex-pack]')) {
      codexPack = target.value;
      renderCodexTab();
    }
  });

  doc.addEventListener('keydown', onKeyDown);
  host.appendChild(mask);
  renderActiveTab();
  playSfx('ui-panel');

  // 若在首页尚未加载棋子画笔，懒加载后自动刷新图鉴与诸神缩略图
  if (!getUnitArtBridge()) {
    void import('./angled-units.ts').then(() => {
      if (mask.isConnected && (activeTab === 'codex' || activeTab === 'showcase' || activeTab === 'dossier')) {
        thumbCache.clear();
        renderActiveTab();
      }
    }).catch(() => { /* 无画布环境忽略 */ });
  }

  activeClose = close;
  return close;
}
