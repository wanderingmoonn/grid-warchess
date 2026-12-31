/**
 * 测试服专属调试台（仅 `WARCHESS_CHANNEL=beta` 渠道启用，正式服构建期彻底剔除）。
 *
 * 四个页签按当前画面自动切页：
 *   1. match      — 常规对局 / 战役关卡 / 远征战中（改金/全资源/跳敌回合/冻结 AI/刷行动/迷雾/升时代/改选中单位/胜负/远征撤离）
 *   2. progress   — 全局进度（一键全通关含三金星、跳过新手教程、按项清空测试服缓存）
 *   3. expedition — 远征（搜打撤）营地（资金/钥匙/一键全解锁/仓库加物/兵营满血升经验）
 *   4. rogue2     — 肉鸽 2.0（金/跳层跳步/史线直切/加藏品加兵/实时自动判胜/战内跳回合冻结 AI 直接判胜）
 */

import { isBetaChannel } from '../core/channel.ts';
import { hasFlag } from '../core/ability-registry.ts';
import { isPseudoUnit } from '../core/config.ts';
import { CHAPTERS } from '../levels/chapters.ts';
import { levelById } from '../core/level.ts';
import { resolveLevelChallenges } from '../core/level-challenges.ts';
import { REALMS } from '../core/cultivation/progression.ts';
import { ESCORT_SEAL } from '../core/roguelike/contracts.ts';
import { rankFromExp, rosterUnitMaxHp } from '../core/roguelike/exp.ts';
import { ITEMS, makePermitId, permitDisplayName } from '../core/roguelike/items.ts';
import {
  EXPEDITION_PACKS,
  expeditionPoolForEra,
  isHeroUnit,
  normalizeExpeditionPacks,
} from '../core/roguelike/packs.ts';
import { syncDiscoveredItems, type RogueProfile } from '../core/roguelike/profile.ts';
import { extractZonesFor, zoneHeroPermitPool, zonePermitPool } from '../core/roguelike/zones.ts';
import { ALL_UNITS, RELICS, WORLDS } from '../roguelike/data.ts';
import type { LayerId, WorldId } from '../roguelike/types.ts';
import {
  PROGRESS_KEY,
  markCleared,
  readProgress,
  writeProgress,
  type ChapterProgress,
} from '../storage/chapter-progress.ts';
import { clearRogueProgress, loadRogueProgress, storeRogueProgress } from '../storage/rogue.ts';
import { markTutorialSeen } from '../storage/tutorial-seen.ts';
import {
  getMainBetaBridge,
  getRogue2BetaBridge,
  onBetaDevtoolsUpdate,
} from './beta-devtools-bridge.ts';

export type DevtoolsTab = 'match' | 'progress' | 'expedition' | 'rogue2';

const esc = (t: unknown): string =>
  String(t ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');

/** 生成全章节（含主线与全部扩展章）通关进度；勾选 `withGoldStars` 时同步写入全部困难模式三金星。 */
export function buildAllClearedProgress(
  base: ChapterProgress = {},
  withGoldStars = true,
  now = Date.now(),
): ChapterProgress {
  let next: ChapterProgress = { ...base };
  for (const chapter of CHAPTERS) {
    for (const node of chapter.nodes) {
      /* 占位节点（还没做的岔路，levelId 空串）：没有关卡，也没有星级可点亮，跳过 */
      if (!node.levelId) continue;
      const level = levelById(node.levelId);
      const challenges =
        withGoldStars && chapter.kind !== 'tutorial' && level
          ? resolveLevelChallenges(level)
          : [];
      const earnedStars = challenges.map((c) => c.id);
      next = markCleared(
        next,
        node.id,
        {
          turns: 1,
          myLosses: 0,
          ...(earnedStars.length > 0 ? { earnedStars, challenges } : {}),
        },
        now,
      );
    }
  }
  return next;
}

/** 生成仅完成新手教学章的进度。 */
export function buildTutorialClearedProgress(
  base: ChapterProgress = {},
  now = Date.now(),
): ChapterProgress {
  let next: ChapterProgress = { ...base };
  const tut = CHAPTERS.find((c) => c.kind === 'tutorial');
  if (tut) {
    for (const node of tut.nodes) {
      next = markCleared(next, node.id, { turns: 1, myLosses: 0 }, now);
    }
  }
  return next;
}

/** 列出当前测试服远征支持的所有兵种扩展 ID（含 E6/E7/E8/奇想/修真/空军/军备）。 */
export function allExpeditionUnitPacks(): string[] {
  return normalizeExpeditionPacks(
    Object.entries(EXPEDITION_PACKS)
      .filter(([, plan]) => plan.kind === 'unit')
      .map(([id]) => id),
  );
}

/**
 * 一键全解锁远征（搜打撤）营地档案：
 * - 可选开启全部远征兵种扩展；
 * - 解锁对应扩展下全部常规作战兵种；
 * - 补齐全部英雄一次性许可；
 * - 点亮全部装备图鉴，并拉满历史战区与撤离次数。
 */
export function buildUnlockedExpeditionProfile(
  base: RogueProfile,
  opts: { enableAllPacks?: boolean } = {},
): RogueProfile {
  const expansions = opts.enableAllPacks
    ? normalizeExpeditionPacks([...(base.expansions ?? []), ...allExpeditionUnitPacks()])
    : normalizeExpeditionPacks(base.expansions);
  const zones = extractZonesFor(expansions);
  const unlocked = new Set<string>(base.unlockedUnits);
  const permits = new Set<string>(base.permits);

  for (const z of zones) {
    for (const unitId of zonePermitPool(z, expansions)) {
      if (!isHeroUnit(unitId)) unlocked.add(unitId);
    }
    for (const heroId of zoneHeroPermitPool(z, expansions)) {
      permits.add(makePermitId(heroId));
    }
  }
  // 额外遍历 E1–E8 池，确保无遗漏
  for (let era = 1; era <= 8; era += 1) {
    for (const unitId of expeditionPoolForEra(era, expansions)) {
      if (!isHeroUnit(unitId)) unlocked.add(unitId);
    }
    for (const heroId of expeditionPoolForEra(era, expansions, { heroesOnly: true })) {
      permits.add(makePermitId(heroId));
    }
  }

  const allItemIds = Object.keys(ITEMS);
  const next: RogueProfile = {
    ...base,
    expansions,
    unlockedUnits: [...unlocked],
    permits: [...permits],
    bestStage: Math.max(base.bestStage, 9),
    extracts: Math.max(base.extracts ?? 0, 10),
    discoveredItems: syncDiscoveredItems(base, allItemIds),
  };
  return next;
}

/** 构造可供仓库下拉挑选的全部装备与英雄许可选项。 */
function expeditionGrantOptions(expansions?: readonly string[]): Array<{ id: string; label: string }> {
  const out: Array<{ id: string; label: string }> = [
    { id: ESCORT_SEAL, label: '押运封条（史诗 · 委托道具）' },
  ];
  const sortedItems = Object.values(ITEMS).sort(
    (a, b) => b.quality - a.quality || a.kind.localeCompare(b.kind) || a.name.localeCompare(b.name),
  );
  for (const it of sortedItems) {
    out.push({ id: it.id, label: `${it.name}（${it.quality}★ · ${it.kind}）` });
  }
  const packs = normalizeExpeditionPacks([...(expansions ?? []), ...allExpeditionUnitPacks()]);
  const heroIds = new Set<string>();
  for (let era = 1; era <= 8; era += 1) {
    for (const id of expeditionPoolForEra(era, packs, { heroesOnly: true })) heroIds.add(id);
  }
  for (const id of heroIds) {
    const pid = makePermitId(id);
    out.push({ id: pid, label: `${permitDisplayName(pid)}（英雄许可）` });
  }
  return out;
}

/** 构造肉鸽 2.0 常用加兵下拉选项（按时代排序，排除建筑与伪单位）。 */
function rogue2UnitOptions(): Array<{ id: string; label: string }> {
  return Object.values(ALL_UNITS)
    .filter((u) => u.category !== 'building' && !isPseudoUnit(u.id) && u.id !== 'city')
    .sort((a, b) => (a.era ?? 1) - (b.era ?? 1) || (a.cost ?? 0) - (b.cost ?? 0))
    .map((u) => ({
      id: u.id,
      label: `E${u.era ?? 1} ${u.name}${hasFlag(u, 'hero') ? ' [英雄]' : ''}`,
    }));
}

function dispatchProgressSyncEvents(expeditionChanged: boolean): void {
  if (typeof window === 'undefined') return;
  window.dispatchEvent(new CustomEvent('warchess:beta-progress-changed'));
  if (expeditionChanged) {
    window.dispatchEvent(new CustomEvent('warchess:beta-expedition-sync'));
  }
}

export interface MountBetaDevtoolsOptions {
  /** 仅用于单元测试强制挂载；业务代码不得传 true。 */
  force?: boolean;
  /** 可选自定义挂载容器（默认 document.body）。 */
  container?: HTMLElement;
}

export function mountBetaDevtools(opts: MountBetaDevtoolsOptions = {}): () => void {
  if (!opts.force && !isBetaChannel()) return () => {};
  if (typeof document === 'undefined') return () => {};

  const parent = opts.container ?? document.body;
  const existing = parent.querySelector('#beta-devtools-root');
  if (existing) existing.remove();

  const root = document.createElement('div');
  root.id = 'beta-devtools-root';
  root.dataset.betaDevtools = '1';
  parent.appendChild(root);

  let open = false;
  let activeTab: DevtoolsTab = 'match';
  let statusText = '测试服调试就绪（快捷键 F9 开关）';
  let statusWarn = false;
  let withGoldStars = true;
  let enableAllExpPacks = true;
  let selectedGrantItem = Object.keys(ITEMS)[0] ?? ESCORT_SEAL;
  let selectedRelicId = RELICS[0]?.id ?? '';
  let selectedRogue2Unit = 'militia';
  let jumpLayer: LayerId = 2;
  let jumpStep = 0;

  const setStatus = (msg: string, warn = false) => {
    statusText = msg;
    statusWarn = warn;
  };

  const detectBestTab = (): DevtoolsTab => {
    if (getRogue2BetaBridge()) return 'rogue2';
    const snap = getMainBetaBridge()?.snapshot();
    if (snap?.expeditionBaseOpen) return 'expedition';
    if (snap?.titleVisible) return 'progress';
    return 'match';
  };

  const renderMatchTab = (): string => {
    const bridge = getMainBetaBridge();
    if (!bridge) {
      return `<div class="bdt-sec"><p class="bdt-note">主对局桥尚未就绪。</p></div>`;
    }
    const s = bridge.snapshot();
    const locked = s.onlineRoom || s.replay;
    const dis = locked ? ' disabled' : '';
    const lockNote = s.onlineRoom
      ? '<div class="bdt-banner">联机房间内已锁定局内修改，避免同步错位。</div>'
      : s.replay
        ? '<div class="bdt-banner">复盘回放中，已锁定局内修改。</div>'
        : '';

    const resSummary = s.resources
      .map((r) => `${esc(r.name)} ${r.value}`)
      .join(' · ');

    const eras: string[] = [];
    for (let e = 1; e <= s.eraCeiling; e += 1) {
      const cls = e === s.ownCityMaxEra ? 'bdt-btn is-on' : 'bdt-btn';
      eras.push(`<button class="${cls}" data-bdt="set-era" data-era="${e}"${dis}>E${e}</button>`);
    }

    const u = s.selectedUnit;
    const unitBlock = !u
      ? `<p class="bdt-note">在棋盘上选中任意单位，可快捷改血量、完工、境界或装甲冷却。</p>`
      : `<div class="bdt-meta">已选：${esc(u.name)}（${esc(u.owner)} 席 · HP ${u.hp}/${u.maxHp}）</div>
         <div class="bdt-row">
           <button class="bdt-btn" data-bdt="unit-heal"${dis}>回满血</button>
           <button class="bdt-btn" data-bdt="unit-onehp"${dis}>设为 1 血</button>
           ${u.underConstruction ? `<button class="bdt-btn is-primary" data-bdt="unit-finish"${dis}>立即完工</button>` : ''}
           ${u.isArmor ? `<button class="bdt-btn is-primary" data-bdt="unit-reset-armor"${dis}>装甲清冷却/满充能</button>` : ''}
         </div>
         ${u.isCultivator ? `<div class="bdt-row">
           <select class="bdt-select" data-bdt-field="cult-rank"${dis}>
             ${REALMS.map((name, idx) => `<option value="${idx}"${idx === u.rank ? ' selected' : ''}>${idx} · ${esc(name)}</option>`).join('')}
           </select>
           <button class="bdt-btn is-primary" data-bdt="unit-set-rank"${dis}>设定境界</button>
         </div>` : ''}`;

    const expStageBlock = s.expeditionStage
      ? `<section class="bdt-sec">
          <div class="bdt-sec-title">远征战中快捷 <span class="bdt-meta">剩余箱子 ${s.chestsLeft}</span></div>
          <div class="bdt-row">
            <button class="bdt-btn" data-bdt="exp-unlock-evac"${dis}>解除撤离回合限制</button>
            <button class="bdt-btn" data-bdt="exp-collect-chests"${dis}>一键收全图宝箱</button>
            <button class="bdt-btn is-primary" data-bdt="exp-evac-now"${dis}>全员安全撤离</button>
          </div>
          <p class="bdt-note">撤离状态：${s.evacReady ? '已可撤离' : esc(s.evacReason || '未满足')}</p>
        </section>`
      : '';

    return `
      ${lockNote}
      <section class="bdt-sec">
        <div class="bdt-sec-title">经济与资源 <span class="bdt-meta">第 ${s.round} 轮 · 手 ${s.turn} · ${esc(s.current)} 席</span></div>
        <div class="bdt-meta">金币 ${s.gold}${resSummary ? ` · ${resSummary}` : ''}</div>
        <div class="bdt-row">
          <button class="bdt-btn is-primary" data-bdt="gold-add" data-val="500"${dis}>+500 金</button>
          <button class="bdt-btn is-primary" data-bdt="gold-add" data-val="5000"${dis}>+5000 金</button>
          <input class="bdt-input" type="number" min="0" step="100" value="${s.gold}" data-bdt-field="gold-input"${dis} />
          <button class="bdt-btn" data-bdt="gold-set"${dis}>设值</button>
        </div>
        ${s.resources.length > 0 ? `<div class="bdt-row">
          <button class="bdt-btn" data-bdt="res-all" data-val="500"${dis}>全部扩展资源 +500</button>
        </div>` : ''}
      </section>

      <section class="bdt-sec">
        <div class="bdt-sec-title">回合与敌方 AI</div>
        <div class="bdt-row">
          <button class="bdt-btn is-primary" data-bdt="skip-enemy"${dis}>跳过敌方回合</button>
          <button class="bdt-btn ${s.aiFrozen ? 'is-on' : ''}" data-bdt="toggle-freeze-ai"${dis}>冻结敌方 AI：${s.aiFrozen ? '开' : '关'}</button>
          <button class="bdt-btn" data-bdt="refresh-units"${dis}>刷新全军行动</button>
        </div>
      </section>

      <section class="bdt-sec">
        <div class="bdt-sec-title">视野与己方城市时代 <span class="bdt-meta">当前最高 E${s.ownCityMaxEra || 0}</span></div>
        <div class="bdt-row">
          <button class="bdt-btn ${!s.fog ? 'is-on' : ''}" data-bdt="toggle-fog"${dis}>全图透视（关迷雾）：${!s.fog ? '开' : '关'}</button>
        </div>
        <div class="bdt-row">${eras.join('')}</div>
      </section>

      <section class="bdt-sec">
        <div class="bdt-sec-title">当前选中单位</div>
        ${unitBlock}
      </section>

      ${expStageBlock}

      <section class="bdt-sec">
        <div class="bdt-sec-title">胜负结算</div>
        <div class="bdt-row">
          <button class="bdt-btn is-primary" data-bdt="force-win"${dis}>立即胜利</button>
          <button class="bdt-btn is-danger" data-bdt="force-lose"${dis}>立即失败</button>
        </div>
      </section>
    `;
  };

  const renderProgressTab = (): string => {
    const progress = readProgress(localStorage);
    const totalNodes = CHAPTERS.reduce((sum, c) => sum + c.nodes.length, 0);
    const clearedNodes = CHAPTERS.reduce(
      (sum, c) => sum + c.nodes.filter((n) => progress[n.id]?.cleared).length,
      0,
    );
    return `
      <section class="bdt-sec">
        <div class="bdt-sec-title">主线 / 扩展关卡 &amp; 规则书涂黑 <span class="bdt-meta">已通 ${clearedNodes}/${totalNodes}</span></div>
        <label class="bdt-check">
          <input type="checkbox" data-bdt-field="with-stars"${withGoldStars ? ' checked' : ''} />
          同时点亮全部困难模式三金星
        </label>
        <div class="bdt-row">
          <button class="bdt-btn is-primary" data-bdt="unlock-all-chapters">一键全通关 + 解锁全部涂黑</button>
          <button class="bdt-btn" data-bdt="skip-tutorial">仅跳过新手教程</button>
        </div>
        <p class="bdt-note">全通关会自动写入全部章节通关记录，同时解开规则书与百科中的收容物涂黑词条。</p>
      </section>

      <section class="bdt-sec">
        <div class="bdt-sec-title">测试服存档清理</div>
        <div class="bdt-row">
          <button class="bdt-btn is-danger" data-bdt="clear-chapters">清空关卡进度</button>
          <button class="bdt-btn is-danger" data-bdt="clear-expedition">清空远征档案</button>
          <button class="bdt-btn is-danger" data-bdt="clear-all-beta">重置测试服全部缓存</button>
        </div>
        <p class="bdt-note">所有清理仅作用于测试服隔离命名空间（warchess-beta::），不会影响正式服存档。</p>
      </section>
    `;
  };

  const renderExpeditionTab = (): string => {
    const saved = loadRogueProgress(localStorage);
    const p = saved.profile;
    const grants = expeditionGrantOptions(p.expansions);
    if (!grants.some((g) => g.id === selectedGrantItem)) {
      selectedGrantItem = grants[0]?.id ?? ESCORT_SEAL;
    }
    const inRaid = Boolean(saved.run);
    return `
      ${inRaid ? '<div class="bdt-banner">当前有进行中的远征出勤：营地改动将在回营后生效，或切到「局内调试」直接撤离。</div>' : ''}
      <section class="bdt-sec">
        <div class="bdt-sec-title">远征营地概况</div>
        <div class="bdt-meta">
          金币 ${p.gold} · 钥匙 ${p.keys} · 解锁兵种 ${p.unlockedUnits.length} · 英雄许可 ${p.permits.length} · 兵营 ${p.barracks.length} 人 · 仓库 ${p.stash.length} 件 · 图鉴 ${(p.discoveredItems ?? []).length}/${Object.keys(ITEMS).length}
        </div>
        <div class="bdt-row">
          <button class="bdt-btn is-primary" data-bdt="exp-gold" data-val="5000">营地 +5000 金</button>
          <button class="bdt-btn is-primary" data-bdt="exp-gold" data-val="50000">营地 +50000 金</button>
          <button class="bdt-btn" data-bdt="exp-keys" data-val="20">钥匙 +20</button>
        </div>
      </section>

      <section class="bdt-sec">
        <div class="bdt-sec-title">一键全解锁</div>
        <label class="bdt-check">
          <input type="checkbox" data-bdt-field="exp-all-packs"${enableAllExpPacks ? ' checked' : ''} />
          同时启用全部远征兵种扩展（含 E6/E7/E8/奇想/修真/空军/军备）
        </label>
        <div class="bdt-row">
          <button class="bdt-btn is-primary" data-bdt="exp-unlock-all">解锁全部兵种 / 英雄许可 / 满图鉴</button>
        </div>
      </section>

      <section class="bdt-sec">
        <div class="bdt-sec-title">仓库补给 &amp; 兵营强化</div>
        <div class="bdt-row">
          <select class="bdt-select" data-bdt-field="exp-grant-item">
            ${grants.map((g) => `<option value="${esc(g.id)}"${g.id === selectedGrantItem ? ' selected' : ''}>${esc(g.label)}</option>`).join('')}
          </select>
          <button class="bdt-btn is-primary" data-bdt="exp-add-item">加入仓库</button>
        </div>
        <div class="bdt-row">
          <button class="bdt-btn" data-bdt="exp-boost-barracks">兵营全员满血 + 经验 +500</button>
        </div>
      </section>
    `;
  };

  const renderRogue2Tab = (): string => {
    const r2 = getRogue2BetaBridge();
    if (!r2) {
      return `
        <section class="bdt-sec">
          <div class="bdt-sec-title">肉鸽 2.0（if 线）</div>
          <p class="bdt-note">当前尚未进入肉鸽 2.0 界面。</p>
          <div class="bdt-row">
            <button class="bdt-btn is-primary" data-bdt="open-rogue2">快捷进入肉鸽 2.0</button>
          </div>
        </section>
      `;
    }
    const s = r2.snapshot();
    if (!s.inRun) {
      return `
        <section class="bdt-sec">
          <div class="bdt-sec-title">肉鸽 2.0 · 开局选方略</div>
          <p class="bdt-note">请先选定一个方略开局；可在此预先开启自动判胜方便快速过流程。</p>
          <div class="bdt-row">
            <button class="bdt-btn ${s.autoWin ? 'is-on' : ''}" data-bdt="r2-toggle-autowin">战斗自动判胜：${s.autoWin ? '开' : '关'}</button>
          </div>
        </section>
      `;
    }
    const unitOpts = rogue2UnitOptions();
    if (!unitOpts.some((u) => u.id === selectedRogue2Unit)) {
      selectedRogue2Unit = unitOpts[0]?.id ?? 'militia';
    }
    const worldBtns = (Object.keys(WORLDS) as WorldId[])
      .map(
        (w) =>
          `<button class="bdt-btn ${s.world === w ? 'is-on' : ''}" data-bdt="r2-world" data-world="${w}">${esc(WORLDS[w].name)}</button>`,
      )
      .join('');

    const battleBlock = s.inBattle
      ? `<section class="bdt-sec">
          <div class="bdt-sec-title">肉鸽战斗内调试 <span class="bdt-meta">手 ${s.battleTurn ?? 1} · ${esc(s.battleCurrent ?? 'A')} 席</span></div>
          <div class="bdt-row">
            <button class="bdt-btn is-primary" data-bdt="r2-skip-enemy">跳过敌方回合</button>
            <button class="bdt-btn ${s.aiFrozen ? 'is-on' : ''}" data-bdt="r2-toggle-freeze">冻结敌方 AI：${s.aiFrozen ? '开' : '关'}</button>
          </div>
          <div class="bdt-row">
            <button class="bdt-btn" data-bdt="r2-refresh-own">刷新我方全军</button>
            <button class="bdt-btn" data-bdt="r2-heal-own">我方满血</button>
            <button class="bdt-btn" data-bdt="r2-weaken-foes">敌军全 1 血</button>
            <button class="bdt-btn is-primary" data-bdt="r2-instant-win">本场立即胜利</button>
          </div>
        </section>`
      : '';

    return `
      ${battleBlock}
      <section class="bdt-sec">
        <div class="bdt-sec-title">本局肉鸽状态 <span class="bdt-meta">L${s.layer} · 第 ${s.step}/${s.stepsPerLayer} 步 · 钟 ${s.clock}</span></div>
        <div class="bdt-meta">金币 ${s.gold} · 军队 ${s.armyCount} 人 · 藏品 ${s.relicCount} 件 · 史线 ${esc(WORLDS[s.world].name)}</div>
        <div class="bdt-row">
          <button class="bdt-btn is-primary" data-bdt="r2-gold" data-val="500">+500 金</button>
          <button class="bdt-btn is-primary" data-bdt="r2-gold" data-val="2000">+2000 金</button>
          <input class="bdt-input" type="number" min="0" step="100" value="${s.gold}" data-bdt-field="r2-gold-input" />
          <button class="bdt-btn" data-bdt="r2-gold-set">设值</button>
        </div>
        <div class="bdt-row">
          <button class="bdt-btn ${s.autoWin ? 'is-on' : ''}" data-bdt="r2-toggle-autowin">后续战斗自动判胜：${s.autoWin ? '开' : '关'}</button>
        </div>
      </section>

      <section class="bdt-sec">
        <div class="bdt-sec-title">跳层 / 跳步 &amp; 史线直切</div>
        <div class="bdt-row">
          <select class="bdt-select" data-bdt-field="r2-layer" style="flex:0 0 78px">
            <option value="1"${jumpLayer === 1 ? ' selected' : ''}>第 1 层</option>
            <option value="2"${jumpLayer === 2 ? ' selected' : ''}>第 2 层</option>
            <option value="3"${jumpLayer === 3 ? ' selected' : ''}>第 3 层</option>
          </select>
          <select class="bdt-select" data-bdt-field="r2-step" style="flex:0 0 112px">
            ${Array.from({ length: s.stepsPerLayer + 1 }, (_, i) =>
              `<option value="${i}"${jumpStep === i ? ' selected' : ''}>${i === s.stepsPerLayer ? '第 10 步 (Boss)' : `第 ${i} 步`}</option>`,
            ).join('')}
          </select>
          <button class="bdt-btn is-primary" data-bdt="r2-jump"${s.inBattle ? ' disabled' : ''}>立即跳转</button>
        </div>
        <div class="bdt-row">${worldBtns}</div>
      </section>

      <section class="bdt-sec">
        <div class="bdt-sec-title">队伍与藏品</div>
        <div class="bdt-row">
          <select class="bdt-select" data-bdt-field="r2-relic">
            ${RELICS.map((r) => `<option value="${esc(r.id)}"${r.id === selectedRelicId ? ' selected' : ''}>${esc(r.name)} — ${esc(r.desc)}</option>`).join('')}
          </select>
          <button class="bdt-btn is-primary" data-bdt="r2-add-relic"${s.inBattle ? ' disabled' : ''}>加藏品</button>
        </div>
        <div class="bdt-row">
          <select class="bdt-select" data-bdt-field="r2-unit">
            ${unitOpts.map((u) => `<option value="${esc(u.id)}"${u.id === selectedRogue2Unit ? ' selected' : ''}>${esc(u.label)}</option>`).join('')}
          </select>
          <button class="bdt-btn is-primary" data-bdt="r2-add-unit"${s.inBattle ? ' disabled' : ''}>+1 兵</button>
          <button class="bdt-btn" data-bdt="r2-promote"${s.inBattle ? ' disabled' : ''}>晋升</button>
        </div>
      </section>
    `;
  };

  const render = (): void => {
    if (!open) {
      root.innerHTML = `<button class="bdt-fab" data-bdt="toggle" title="打开测试服调试台（F9）">🧪 测试工具 <kbd>F9</kbd></button>`;
      return;
    }

    const tabs: Array<{ id: DevtoolsTab; label: string }> = [
      { id: 'match', label: '局内调试' },
      { id: 'progress', label: '全局进度' },
      { id: 'expedition', label: '远征营地' },
      { id: 'rogue2', label: '肉鸽 2.0' },
    ];
    const bodyHtml =
      activeTab === 'match'
        ? renderMatchTab()
        : activeTab === 'progress'
          ? renderProgressTab()
          : activeTab === 'expedition'
            ? renderExpeditionTab()
            : renderRogue2Tab();

    root.innerHTML = `
      <div class="bdt-panel" role="dialog" aria-label="测试服调试台">
        <div class="bdt-head">
          <div class="bdt-title">🧪 测试服调试台 <span class="bdt-tag">BETA ONLY</span></div>
          <button class="bdt-close" data-bdt="toggle" title="收起（F9）">收起</button>
        </div>
        <nav class="bdt-tabs" aria-label="调试分类">
          ${tabs
            .map(
              (t) =>
                `<button class="bdt-tab${t.id === activeTab ? ' is-active' : ''}" data-bdt="tab" data-tab="${t.id}">${t.label}</button>`,
            )
            .join('')}
        </nav>
        <div class="bdt-body">${bodyHtml}</div>
        <div class="bdt-status${statusWarn ? ' is-warn' : ''}" role="status">${esc(statusText)}</div>
      </div>
    `;
  };

  const mutateExpeditionProfile = (fn: (profile: RogueProfile) => { next: RogueProfile; msg: string }): void => {
    const saved = loadRogueProgress(localStorage);
    const { next, msg } = fn(saved.profile);
    storeRogueProgress(localStorage, { profile: next, run: saved.run });
    dispatchProgressSyncEvents(true);
    getMainBetaBridge()?.refreshAfterProgressChange();
    setStatus(msg);
  };

  const onChange = (e: Event): void => {
    const target = e.target as HTMLElement | null;
    const field = target?.dataset.bdtField;
    if (!field) return;
    if (field === 'with-stars') {
      withGoldStars = (target as HTMLInputElement).checked;
    } else if (field === 'exp-all-packs') {
      enableAllExpPacks = (target as HTMLInputElement).checked;
    } else if (field === 'exp-grant-item') {
      selectedGrantItem = (target as HTMLSelectElement).value;
    } else if (field === 'r2-relic') {
      selectedRelicId = (target as HTMLSelectElement).value;
    } else if (field === 'r2-unit') {
      selectedRogue2Unit = (target as HTMLSelectElement).value;
    } else if (field === 'r2-layer') {
      jumpLayer = Number((target as HTMLSelectElement).value) as LayerId;
    } else if (field === 'r2-step') {
      jumpStep = Number((target as HTMLSelectElement).value);
    }
  };

  const onClick = (e: Event): void => {
    const btn = (e.target as HTMLElement | null)?.closest<HTMLElement>('[data-bdt]');
    if (!btn) return;
    if ((btn as HTMLButtonElement).disabled) return;
    const act = btn.dataset.bdt;
    if (!act) return;

    if (act === 'toggle') {
      open = !open;
      if (open) activeTab = detectBestTab();
      render();
      return;
    }
    if (act === 'tab') {
      const next = btn.dataset.tab as DevtoolsTab | undefined;
      if (next) activeTab = next;
      render();
      return;
    }

    const main = getMainBetaBridge();
    const r2 = getRogue2BetaBridge();

    try {
      switch (act) {
        // ---- 局内调试 ----
        case 'gold-add':
          if (main) setStatus(main.addGold(Number(btn.dataset.val ?? 0)));
          break;
        case 'gold-set': {
          const inp = root.querySelector<HTMLInputElement>('[data-bdt-field="gold-input"]');
          const val = Math.max(0, Math.floor(Number(inp?.value ?? 0)));
          if (main && Number.isFinite(val)) setStatus(main.setGold(val));
          break;
        }
        case 'res-all':
          if (main) setStatus(main.addAllResources(Number(btn.dataset.val ?? 500)));
          break;
        case 'skip-enemy':
          if (main) setStatus(main.skipEnemyTurn());
          break;
        case 'toggle-freeze-ai':
          if (main) setStatus(main.setAiFrozen(!main.snapshot().aiFrozen));
          break;
        case 'refresh-units':
          if (main) setStatus(main.refreshAllOwnUnits());
          break;
        case 'toggle-fog':
          if (main) setStatus(main.toggleFog());
          break;
        case 'set-era':
          if (main) setStatus(main.setOwnCitiesEra(Number(btn.dataset.era ?? 1)));
          break;
        case 'unit-heal':
          if (main) setStatus(main.modifySelectedUnit('heal'));
          break;
        case 'unit-onehp':
          if (main) setStatus(main.modifySelectedUnit('onehp'));
          break;
        case 'unit-finish':
          if (main) setStatus(main.modifySelectedUnit('finish-build'));
          break;
        case 'unit-reset-armor':
          if (main) setStatus(main.modifySelectedUnit('reset-armor'));
          break;
        case 'unit-set-rank': {
          const sel = root.querySelector<HTMLSelectElement>('[data-bdt-field="cult-rank"]');
          if (main) setStatus(main.modifySelectedUnit('set-rank', Number(sel?.value ?? 0)));
          break;
        }
        case 'force-win':
          if (main) setStatus(main.forceOutcome('win'));
          break;
        case 'force-lose':
          if (main) setStatus(main.forceOutcome('lose'));
          break;
        case 'exp-unlock-evac':
          if (main) setStatus(main.expeditionUnlockEvac());
          break;
        case 'exp-collect-chests':
          if (main) setStatus(main.expeditionCollectAllChests());
          break;
        case 'exp-evac-now':
          if (main) setStatus(main.expeditionEvacNow());
          break;

        // ---- 全局进度 ----
        case 'unlock-all-chapters': {
          const cur = readProgress(localStorage);
          const next = buildAllClearedProgress(cur, withGoldStars);
          writeProgress(localStorage, next);
          markTutorialSeen();
          dispatchProgressSyncEvents(false);
          main?.refreshAfterProgressChange();
          const count = Object.keys(next).length;
          setStatus(`已全通关 ${count} 个章节节点${withGoldStars ? '（含全部三金星）' : ''}，并解锁全部涂黑`);
          break;
        }
        case 'skip-tutorial': {
          const cur = readProgress(localStorage);
          writeProgress(localStorage, buildTutorialClearedProgress(cur));
          markTutorialSeen();
          dispatchProgressSyncEvents(false);
          main?.refreshAfterProgressChange();
          setStatus('已跳过新手教程并标记教程章通关');
          break;
        }
        case 'clear-chapters': {
          localStorage.removeItem(PROGRESS_KEY);
          dispatchProgressSyncEvents(false);
          main?.refreshAfterProgressChange();
          setStatus('已清空测试服关卡进度', true);
          break;
        }
        case 'clear-expedition': {
          clearRogueProgress(localStorage);
          dispatchProgressSyncEvents(true);
          main?.refreshAfterProgressChange();
          setStatus('已清空测试服远征档案', true);
          break;
        }
        case 'clear-all-beta': {
          const ok = typeof window.confirm === 'function'
            ? window.confirm('确定清空当前测试服全部本地缓存（warchess-beta::）并刷新页面？不会影响正式服。')
            : true;
          if (!ok) return;
          localStorage.clear();
          setStatus('已清空测试服全部缓存，正在刷新…', true);
          if (typeof window.location?.reload === 'function') window.location.reload();
          break;
        }

        // ---- 远征营地 ----
        case 'exp-gold': {
          const delta = Number(btn.dataset.val ?? 5000);
          mutateExpeditionProfile((p) => ({
            next: { ...p, gold: p.gold + delta },
            msg: `远征营地金币 +${delta}（当前 ${p.gold + delta}）`,
          }));
          break;
        }
        case 'exp-keys': {
          const delta = Number(btn.dataset.val ?? 20);
          mutateExpeditionProfile((p) => ({
            next: { ...p, keys: p.keys + delta },
            msg: `远征营地钥匙 +${delta}（当前 ${p.keys + delta}）`,
          }));
          break;
        }
        case 'exp-unlock-all': {
          mutateExpeditionProfile((p) => {
            const next = buildUnlockedExpeditionProfile(p, { enableAllPacks: enableAllExpPacks });
            return {
              next,
              msg: `已解锁 ${next.unlockedUnits.length} 兵种、${next.permits.length} 英雄许可与 ${(next.discoveredItems ?? []).length} 装备图鉴`,
            };
          });
          break;
        }
        case 'exp-add-item': {
          const itemId = selectedGrantItem;
          mutateExpeditionProfile((p) => {
            if (itemId.startsWith('permit:')) {
              const permits = [...p.permits, itemId];
              return { next: { ...p, permits }, msg: `已发放 ${permitDisplayName(itemId)} 至营地许可` };
            }
            const stash = [...p.stash, itemId];
            const discoveredItems = syncDiscoveredItems({ ...p, stash });
            const label = itemId === ESCORT_SEAL ? '押运封条' : (ITEMS[itemId]?.name ?? itemId);
            return { next: { ...p, stash, discoveredItems }, msg: `已将「${label}」加入营地仓库` };
          });
          break;
        }
        case 'exp-boost-barracks': {
          mutateExpeditionProfile((p) => {
            if (p.barracks.length === 0) return { next: p, msg: '兵营当前为空，请先招募至少 1 名士兵' };
            const barracks = p.barracks.map((u) => {
              const exp = (u.exp ?? 0) + 500;
              const rank = rankFromExp(exp);
              const upgraded = { ...u, exp, rank };
              return { ...upgraded, hp: rosterUnitMaxHp(upgraded) };
            });
            return { next: { ...p, barracks }, msg: `兵营 ${barracks.length} 人已回满血并获得 +500 经验` };
          });
          break;
        }

        // ---- 肉鸽 2.0 ----
        case 'open-rogue2':
          main?.openRogue2();
          setStatus('正在进入肉鸽 2.0…');
          break;
        case 'r2-gold':
          if (r2) setStatus(r2.addGold(Number(btn.dataset.val ?? 500)));
          break;
        case 'r2-gold-set': {
          const inp = root.querySelector<HTMLInputElement>('[data-bdt-field="r2-gold-input"]');
          const val = Math.max(0, Math.floor(Number(inp?.value ?? 0)));
          if (r2 && Number.isFinite(val)) setStatus(r2.setGold(val));
          break;
        }
        case 'r2-toggle-autowin':
          if (r2) setStatus(r2.setAutoWin(!r2.snapshot().autoWin));
          break;
        case 'r2-jump':
          if (r2) setStatus(r2.jumpTo(jumpLayer, jumpStep));
          break;
        case 'r2-world': {
          const w = btn.dataset.world as WorldId | undefined;
          if (r2 && w) setStatus(r2.setWorld(w));
          break;
        }
        case 'r2-add-relic':
          if (r2 && selectedRelicId) setStatus(r2.addRelic(selectedRelicId));
          break;
        case 'r2-add-unit':
          if (r2 && selectedRogue2Unit) setStatus(r2.addUnit(selectedRogue2Unit, 1));
          break;
        case 'r2-promote':
          if (r2) setStatus(r2.promoteArmy());
          break;
        case 'r2-skip-enemy':
          if (r2) setStatus(r2.battleSkipEnemyTurn());
          break;
        case 'r2-toggle-freeze':
          if (r2) setStatus(r2.battleSetAiFrozen(!r2.snapshot().aiFrozen));
          break;
        case 'r2-refresh-own':
          if (r2) setStatus(r2.battleRefreshOwnUnits());
          break;
        case 'r2-heal-own':
          if (r2) setStatus(r2.battleHealOwnUnits());
          break;
        case 'r2-weaken-foes':
          if (r2) setStatus(r2.battleWeakenEnemies());
          break;
        case 'r2-instant-win':
          if (r2) setStatus(r2.battleInstantWin());
          break;
        default:
          break;
      }
    } catch (err) {
      setStatus(`操作失败：${err instanceof Error ? err.message : String(err)}`, true);
    }

    render();
  };

  const onKeyDown = (e: KeyboardEvent): void => {
    if (e.key !== 'F9' || e.repeat) return;
    const t = e.target as HTMLElement | null;
    if (t && (t instanceof HTMLInputElement || t instanceof HTMLTextAreaElement || t instanceof HTMLSelectElement || t.isContentEditable)) {
      return;
    }
    e.preventDefault();
    open = !open;
    if (open) activeTab = detectBestTab();
    render();
  };

  root.addEventListener('click', onClick);
  root.addEventListener('change', onChange);
  window.addEventListener('keydown', onKeyDown);
  const unsub = onBetaDevtoolsUpdate(() => {
    if (open) render();
  });

  render();

  return () => {
    unsub();
    root.removeEventListener('click', onClick);
    root.removeEventListener('change', onChange);
    window.removeEventListener('keydown', onKeyDown);
    root.remove();
  };
}
