/**
 * 「借兵还将」模式主流程与界面控制器。
 *
 * 状态机：setup（开局编队） ↔ battle（三席协战） → settle（还将领悟对比） → camp（肉鸽招募 + 营火借兵预演 + 铁匠商店） → victory/defeat（终局结算）
 */
import {
  FACTION_PRESETS,
  RELIC_CATALOG,
  STAT_LABELS,
  TRAIT_CATALOG,
  baseUnitDef,
  signatureTraitOf,
} from './roster.ts';
import {
  VETERAN_TITLES,
  buyShopOffer,
  clearBorrowRun,
  createBorrowRun,
  departFromCamp,
  findUnitByUid,
  finishSettlementToCamp,
  hasRelic,
  healAllAtCamp,
  loadBorrowRun,
  pickDraftOption,
  previewLoanOutcome,
  resolveSettlementDecision,
  saveBorrowRun,
  setCampLoanPick,
  settleBattle,
  unitDisplayName,
  unitEffectiveStats,
} from './engine.ts';
import { mountBorrowBattle } from './battle-screen.ts';
import type {
  BorrowRun,
  ControlMode,
  LoanUnit,
  RecruitOption,
  RunLength,
  TeamId,
} from './types.ts';

export interface BorrowAppHandlers {
  onExit: () => void;
}

function esc(s: string): string {
  return s
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

/** 异步加载本体 3D 棋子画笔，为页面内所有 `<canvas data-bl-thumb>` 渲染真实立绘 */
async function paintAllUnitThumbs(root: HTMLElement): Promise<void> {
  if (typeof window.CanvasRenderingContext2D !== 'function') return;
  const canvases = [...root.querySelectorAll<HTMLCanvasElement>('canvas[data-bl-thumb]')];
  if (canvases.length === 0) return;
  try {
    const { paintAngledUnit } = await import('../ui/angled-units.ts');
    for (const cv of canvases) {
      if (!cv.isConnected) continue;
      const typeId = cv.dataset.blThumb ?? '';
      const owner = (cv.dataset.blOwner === 'B' ? 'B' : 'A') as 'A' | 'B';
      const ctx = cv.getContext('2d');
      if (!ctx || !typeId) continue;
      const w = cv.width;
      const h = cv.height;
      ctx.clearRect(0, 0, w, h);
      paintAngledUnit(ctx, {
        typeId,
        owner,
        x: w * 0.5,
        y: h * 0.78,
        scale: w / 52,
        facing: owner === 'A' ? 1 : -1,
        hp: 100,
        maxHp: 100,
        selected: false,
        target: false,
        dim: false,
        isMine: false,
        activity: 'ready',
        airborne: false,
        time: 0,
      });
    }
  } catch {
    // 降级忽略，卡片已有中文名与标签
  }
}

function unitThumbHtml(typeId: string, owner: TeamId = 'A', size = 54): string {
  return `<canvas class="bl-thumb" width="${size}" height="${size}" data-bl-thumb="${esc(typeId)}" data-bl-owner="${owner}" aria-hidden="true"></canvas>`;
}

/** 提炼某基础兵种最亮眼的「供体标签」（方便玩家在招募时一眼看出能借什么高数值） */
function donorHighlightsHtml(typeId: string): string {
  const def = baseUnitDef(typeId);
  const sig = signatureTraitOf(typeId);
  const pills: string[] = [];
  if (sig) {
    const td = TRAIT_CATALOG[sig];
    pills.push(`<span class="bl-tag tone-${td.tone}">招牌：${esc(td.name)}</span>`);
  }
  if (def.maxHp >= 50) pills.push(`<span class="bl-tag tone-stat">高血 ${def.maxHp}</span>`);
  if (def.atk >= 26) pills.push(`<span class="bl-tag tone-stat">高攻 ${def.atk}</span>`);
  if (def.armor >= 6) pills.push(`<span class="bl-tag tone-stat">高甲 ${def.armor}</span>`);
  if (def.move >= 4) pills.push(`<span class="bl-tag tone-stat">高移 ${def.move}</span>`);
  if (def.range >= 4) pills.push(`<span class="bl-tag tone-stat">长射 ${def.range}</span>`);
  if ((def.burst ?? 1) >= 2) pills.push(`<span class="bl-tag tone-offense">连击 ×${def.burst}</span>`);
  return pills.join('');
}

function statLineHtml(run: BorrowRun, u: LoanUnit): string {
  const st = unitEffectiveStats(run, u);
  const b = u.statBonus;
  const fmt = (label: string, val: number, bonus: number) =>
    `<span class="bl-stat-cell">${label} <b>${val}</b>${bonus > 0 ? `<em class="bl-plus">+${bonus}</em>` : ''}</span>`;
  return `
    <div class="bl-stat-row">
      ${fmt('攻', st.atk, b.atk)}
      ${fmt('甲', st.armor, b.armor)}
      ${fmt('血', st.maxHp, b.hp)}
      ${fmt('移', st.move, b.move)}
      ${fmt('射', st.range, b.range)}
      ${st.burst > 1 ? `<span class="bl-stat-cell"><em class="bl-plus">×${st.burst}连射</em></span>` : ''}
    </div>
  `;
}

export function bootBorrowLoan(host: HTMLElement, handlers: BorrowAppHandlers): void {
  let run: BorrowRun | null = null;
  let unmountBattle: (() => void) | null = null;
  let shopNotice = '';
  let forgeTargetUid: string | null = null;

  // 开局设置草稿
  const setupDraft: {
    controlMode: ControlMode;
    runLength: RunLength;
    factionA: string;
    factionB: string;
  } = {
    controlMode: 'dual',
    runLength: 4,
    factionA: FACTION_PRESETS[0]!.id,
    factionB: FACTION_PRESETS[1]!.id,
  };

  const cleanupBattle = (): void => {
    if (unmountBattle) {
      unmountBattle();
      unmountBattle = null;
    }
  };

  const persistAndRender = (): void => {
    if (run) saveBorrowRun(run);
    render();
  };

  const renderSetup = (): void => {
    const saved = loadBorrowRun();
    const savedHint = saved
      ? `第 ${saved.stageIdx + 1}/${saved.stages.length} 战 · ${
          saved.phase === 'camp' ? '营火整备中' : saved.phase === 'settle' ? '还将结算中' : '战斗进行中'
        } · 甲 ${saved.squads.A.length} 人 / 乙 ${saved.squads.B.length} 人`
      : '';

    const factionCards = (side: TeamId, chosenId: string) =>
      FACTION_PRESETS.map((f) => {
        const active = f.id === chosenId;
        const unitChips = f.starterUnits
          .map((tid) => {
            const def = baseUnitDef(tid);
            const sig = signatureTraitOf(tid);
            return `
              <div class="bl-mini-unit">
                ${unitThumbHtml(tid, side, 44)}
                <div>
                  <b>${esc(def.name)}</b>
                  <small>${sig ? `招牌：${esc(TRAIT_CATALOG[sig].name)}` : ''} · 攻${def.atk}/甲${def.armor}/血${def.maxHp}</small>
                </div>
              </div>
            `;
          })
          .join('');
        return `
          <button type="button" class="bl-faction-card ${active ? 'active' : ''}" data-setup-faction="${side}" data-faction-id="${esc(f.id)}">
            <div class="bl-faction-head">
              <strong>${esc(f.name)}</strong>
              <span>${esc(f.tagline)}</span>
            </div>
            <div class="bl-faction-units">${unitChips}</div>
            <div class="bl-faction-hl">${esc(f.highlight)}</div>
          </button>
        `;
      }).join('');

    host.innerHTML = `
      <div class="bl-page">
        <header class="bl-header">
          <div class="bl-brand">
            <span class="bl-kicker">双队协作肉鸽 · 特性杂交 × 数值借壳</span>
            <h1>借兵还将</h1>
            <p class="bl-sub">“我借你的是一个骑士，你怎么还我两个——还顺手借走了一身树人的血甲？”</p>
          </div>
          <div class="bl-head-actions">
            ${
              saved
                ? `<button type="button" class="bl-btn primary" data-setup-act="resume">继续上次冒险<small>${esc(savedHint)}</small></button>`
                : ''
            }
            <button type="button" class="bl-btn ghost" data-setup-act="exit">返回首页</button>
          </div>
        </header>

        <section class="bl-rules-strip">
          <div>
            <h3>1. 互借一关，真借特性</h3>
            <p>营火边甲乙各借出 1 名兵交由对方指挥。只要借兵在战场打出伤害、助攻或击杀，归队就能学走对方招牌绝活（裂殖、余烬重生、连射、冲锋、吸血等）。</p>
          </div>
          <div>
            <h3>2. 数值借壳，以长补短</h3>
            <p>还兵时还会比对寄宿方同袍的高维属性，按战功把高出的攻击、护甲、生命乃至移动/射程按比例永久借回！脆皮去重甲队镀金，低攻泥怪去高攻队淬锋。</p>
          </div>
          <div>
            <h3>3. 肉鸽招募，双队养成</h3>
            <p>每战胜利后双队各自 3 选 1 招募新兵供体或共享遗物，辅以营火锻造与老兵晋升，两轮互借即可养出离谱的传奇杂交战神合打终局首领！</p>
          </div>
        </section>

        <section class="bl-config-bar">
          <div class="bl-cfg-group">
            <label>操作方式</label>
            <div class="bl-seg">
              <button type="button" class="${setupDraft.controlMode === 'dual' ? 'active' : ''}" data-setup-ctrl="dual">一人双控<span>自己操甲乙两队</span></button>
              <button type="button" class="${setupDraft.controlMode === 'hotseat' ? 'active' : ''}" data-setup-ctrl="hotseat">双人同屏<span>甲乙轮流操作</span></button>
              <button type="button" class="${setupDraft.controlMode === 'coop-ai' ? 'active' : ''}" data-setup-ctrl="coop-ai">人机搭档<span>你操甲 · AI 操乙</span></button>
            </div>
          </div>
          <div class="bl-cfg-group">
            <label>冒险长度</label>
            <div class="bl-seg">
              <button type="button" class="${setupDraft.runLength === 4 ? 'active' : ''}" data-setup-len="4">4 战完整<span>2 轮借还 + 精英 + 首领</span></button>
              <button type="button" class="${setupDraft.runLength === 3 ? 'active' : ''}" data-setup-len="3">3 战快速<span>1 轮借还 + 首领</span></button>
            </div>
          </div>
        </section>

        <div class="bl-setup-grid">
          <section class="bl-team-col team-a">
            <h2><span class="bl-pin a">甲</span>甲方首发流派</h2>
            <div class="bl-faction-list">${factionCards('A', setupDraft.factionA)}</div>
          </section>
          <section class="bl-team-col team-b">
            <h2><span class="bl-pin b">乙</span>乙方首发流派</h2>
            <div class="bl-faction-list">${factionCards('B', setupDraft.factionB)}</div>
          </section>
        </div>

        <footer class="bl-setup-foot">
          <button type="button" class="bl-btn primary xl" data-setup-act="start">结盟出征 · 开启第 1 战 →</button>
        </footer>
      </div>
    `;
    void paintAllUnitThumbs(host);
  };

  const renderSettle = (r: BorrowRun): void => {
    const allResolved = r.pendingSettlements.every((s) => s.decision !== 'pending');
    const cards = r.pendingSettlements
      .map((s) => {
        const u = findUnitByUid(r, s.uid)!;
        const gradeLabel =
          s.grade === 'great' ? '★ 战功大成功' : s.grade === 'solid' ? '✓ 战功达成' : '出勤归队';
        const offered = s.offeredTrait ? TRAIT_CATALOG[s.offeredTrait.id] : null;
        const prevTrait = s.previousTrait ? TRAIT_CATALOG[s.previousTrait] : null;
        const newNamePreview = offered
          ? `${offered.prefix}${baseUnitDef(u.typeId).name}`
          : unitDisplayName(u);

        const statGainsHtml =
          s.statGains.length > 0
            ? s.statGains
                .map(
                  (g) => `
                  <div class="bl-gain-pill ${g.grade}">
                    <b>+${g.amount} ${STAT_LABELS[g.stat]}</b>
                    <span>借自 ${esc(g.fromName)}</span>
                  </div>
                `,
                )
                .join('')
            : `<p class="bl-muted">寄宿方在各维度未显著高于本兵（或本战未拿到助攻），未触发高数值借壳。</p>`;

        let traitBlock = '';
        if (!offered) {
          traitBlock = `<p class="bl-muted">本战未达到特性领悟条件（下次记得让借兵出手打伤害或拿助攻！）。</p>`;
        } else if (s.decision === 'pending') {
          traitBlock = `
            <div class="bl-trait-offer">
              <div class="bl-trait-head">
                <span class="bl-tag tone-${offered.tone}">领悟新特性：${esc(offered.name)}</span>
                <small>师承 ${esc(s.offeredTrait!.fromName)}</small>
              </div>
              <p>${esc(offered.desc)}</p>
              <div class="bl-rename-preview">
                <span>${esc(s.unitNameBefore)}</span>
                <em>→</em>
                <strong>${esc(newNamePreview)}</strong>
              </div>
              ${
                prevTrait
                  ? `<p class="bl-warn-note">该兵当前已持有【${esc(prevTrait.name)}】（每名兵最多保留 1 招），请原主决定是否替换：</p>`
                  : ''
              }
              <div class="bl-decision-row">
                <button type="button" class="bl-btn primary" data-settle-uid="${esc(s.uid)}" data-settle-choice="take-new">
                  ${prevTrait ? `替换为【${esc(offered.name)}】` : `领悟并装上【${esc(offered.name)}】`}
                </button>
                <button type="button" class="bl-btn ghost" data-settle-uid="${esc(s.uid)}" data-settle-choice="keep-old">
                  ${prevTrait ? `保留原招【${esc(prevTrait.name)}】` : '暂不学习'}
                </button>
              </div>
            </div>
          `;
        } else {
          traitBlock = `
            <div class="bl-decision-done">
              ${
                s.decision === 'take-new'
                  ? `✓ 原主已拍板：蜕变为 <b>${esc(unitDisplayName(u))}</b>（习得【${esc(offered.name)}】）`
                  : `✓ 原主选择保持原招（当前：<b>${esc(unitDisplayName(u))}</b>）`
              }
            </div>
          `;
        }

        return `
          <article class="bl-settle-card owner-${s.owner.toLowerCase()}">
            <div class="bl-settle-top">
              <span class="bl-pin ${s.owner.toLowerCase()}">${s.owner === 'A' ? '甲' : '乙'}</span>
              <div class="bl-settle-title">
                <h3>${esc(s.unitNameBefore)} 归队！</h3>
                <small>曾借往 ${s.hostTeam === 'A' ? '甲方' : '乙方'} · 击杀 ${s.battleKills} · 助攻 ${s.battleAssists} · 伤害 ${s.battleDamage} · ${s.survived ? '凯旋生还' : '力战归营（已救回）'}</small>
              </div>
              <span class="bl-grade-badge ${s.grade}">${gradeLabel}</span>
            </div>
            <div class="bl-settle-body">
              <div class="bl-settle-art">
                ${unitThumbHtml(u.typeId, s.owner, 84)}
                <div class="bl-settle-name">${esc(unitDisplayName(u))}</div>
                ${statLineHtml(r, u)}
              </div>
              <div class="bl-settle-details">
                <div class="bl-subsec">
                  <h4>✦ 借回的高数值淬炼（已永久生效）${s.mutualBonus ? ' · 互借共鸣加成' : ''}</h4>
                  <div class="bl-gain-list">${statGainsHtml}</div>
                </div>
                <div class="bl-subsec">
                  <h4>✦ 借来的招牌特性（由原主抉择）</h4>
                  ${traitBlock}
                </div>
              </div>
            </div>
          </article>
        `;
      })
      .join('');

    host.innerHTML = `
      <div class="bl-page">
        <header class="bl-header compact">
          <div class="bl-brand">
            <span class="bl-kicker">借兵还将 · 战后归队仪式</span>
            <h1>看看队友替你养出了什么怪物</h1>
          </div>
          <button type="button" class="bl-btn ghost" data-app-act="exit">返回首页</button>
        </header>

        <div class="bl-settle-grid">${cards}</div>

        <footer class="bl-setup-foot">
          <button type="button" class="bl-btn primary xl" data-settle-act="next" ${allResolved ? '' : 'disabled'}>
            ${allResolved ? '归队完毕，进入营火招募与下一轮借兵 →' : '请先为所有归队单位拍板特性抉择'}
          </button>
        </footer>
      </div>
    `;
    void paintAllUnitThumbs(host);
  };

  const renderDraftOption = (team: TeamId, opt: RecruitOption, idx: number, full: boolean): string => {
    if (opt.kind === 'unit' && opt.typeId) {
      const def = baseUnitDef(opt.typeId);
      return `
        <button type="button" class="bl-draft-card" data-draft-team="${team}" data-draft-idx="${idx}" ${full ? 'disabled' : ''}>
          <div class="bl-draft-top">
            ${unitThumbHtml(opt.typeId, team, 52)}
            <div>
              <strong>${esc(def.name)}</strong>
              <small>攻 ${def.atk} · 甲 ${def.armor} · 血 ${def.maxHp} · 移 ${def.move} · 射 ${def.range}</small>
            </div>
          </div>
          <div class="bl-tag-wrap">${donorHighlightsHtml(opt.typeId)}</div>
          ${full ? '<span class="bl-full-hint">已满编，可选遗物/强化</span>' : ''}
        </button>
      `;
    }
    if (opt.kind === 'relic' && opt.relicId) {
      const rel = RELIC_CATALOG[opt.relicId];
      return `
        <button type="button" class="bl-draft-card relic" data-draft-team="${team}" data-draft-idx="${idx}">
          <div class="bl-draft-top">
            <span class="bl-relic-ico">✦</span>
            <div>
              <strong>共享遗物 · ${esc(rel.name)}</strong>
              <small>${esc(rel.tag)}</small>
            </div>
          </div>
          <p class="bl-draft-desc">${esc(rel.desc)}</p>
        </button>
      `;
    }
    return `
      <button type="button" class="bl-draft-card drill" data-draft-team="${team}" data-draft-idx="${idx}">
        <div class="bl-draft-top">
          <span class="bl-relic-ico">⚔</span>
          <div>
            <strong>全队强化 · ${esc(opt.drill?.title ?? '演练')}</strong>
            <small>立即永久生效</small>
          </div>
        </div>
        <p class="bl-draft-desc">${esc(opt.drill?.desc ?? '')}</p>
      </button>
    `;
  };

  const renderForecastCard = (r: BorrowRun, from: TeamId): string => {
    const uid = r.campPick[from];
    const fromName = from === 'A' ? '甲方' : '乙方';
    const hostName = from === 'A' ? '乙方' : '甲方';
    if (!uid) {
      return `
        <div class="bl-forecast empty">
          <b>${fromName}暂未借出单位</b>
          <p>点选上方一名${fromName}兵借给${hostName}，此处将实时推演预计能学到的特性与可借回的高数值！</p>
        </div>
      `;
    }
    const unit = findUnitByUid(r, uid);
    const fc = previewLoanOutcome(r, from, uid);
    if (!unit || !fc) return '';
    const traitHtml =
      fc.traitCandidates.length > 0
        ? fc.traitCandidates
            .slice(0, 4)
            .map((t) => {
              const td = TRAIT_CATALOG[t.traitId];
              return `<span class="bl-tag tone-${td.tone} ${t.alreadyOwned ? 'dim' : ''}">${esc(td.name)}<small>（${esc(t.fromName)}${t.alreadyOwned ? '·已有' : ''}）</small></span>`;
            })
            .join('')
        : '<span class="bl-muted">暂无新特性候选</span>';

    const statHtml =
      fc.statCandidates.length > 0
        ? fc.statCandidates
            .map(
              (s) => `
              <div class="bl-fc-stat">
                <b>${STAT_LABELS[s.stat]} +${s.minGain}${s.maxGain > s.minGain ? `~${s.maxGain}` : ''}</b>
                <span>${s.selfVal} → 借自 ${esc(s.fromName)}（${s.hostVal}）</span>
              </div>
            `,
            )
            .join('')
        : `<p class="bl-muted">${unitDisplayName(unit)} 各项数值已不低于${hostName}最高同袍，本次以借特性为主。</p>`;

    return `
      <div class="bl-forecast">
        <div class="bl-fc-head">
          <span>${fromName}借出 <b>${esc(unitDisplayName(unit))}</b> → ${hostName}代管</span>
        </div>
        <div class="bl-fc-sec">
          <label>预计可学招牌特性</label>
          <div class="bl-tag-wrap">${traitHtml}</div>
        </div>
        <div class="bl-fc-sec">
          <label>预计可借回的高数值（按战功抽取）</label>
          <div class="bl-fc-stats">${statHtml}</div>
        </div>
      </div>
    `;
  };

  const renderCamp = (r: BorrowRun): void => {
    const nextStage = r.stages[r.stageIdx + 1]!;
    const mutualPicked = Boolean(r.campPick.A && r.campPick.B);
    const healCost = hasRelic(r, 'field-medic') ? 0 : 45;
    const allUnits = [...r.squads.A, ...r.squads.B];
    if (!forgeTargetUid || !allUnits.some((u) => u.uid === forgeTargetUid)) {
      forgeTargetUid = allUnits[0]?.uid ?? null;
    }

    const renderTeamRoster = (team: TeamId) =>
      r.squads[team]
        .map((u) => {
          const picked = r.campPick[team] === u.uid;
          const sig = signatureTraitOf(u.typeId);
          const hpPct = Math.round(u.hpRatio * 100);
          return `
            <button type="button" class="bl-unit-card ${picked ? 'picked' : ''}" data-loan-team="${team}" data-loan-uid="${esc(u.uid)}">
              <div class="bl-unit-main">
                ${unitThumbHtml(u.typeId, team, 54)}
                <div class="bl-unit-info">
                  <div class="bl-unit-name-row">
                    <strong>${esc(unitDisplayName(u))}</strong>
                    <span class="bl-lv-pill">${VETERAN_TITLES[u.level]} Lv.${u.level}</span>
                    ${picked ? '<span class="bl-lent-pill">本轮借出</span>' : ''}
                  </div>
                  ${statLineHtml(r, u)}
                  <div class="bl-unit-meta">
                    <span>生命 ${hpPct}%</span>
                    ${sig ? `<span>自带：${esc(TRAIT_CATALOG[sig].name)}</span>` : ''}
                    ${
                      u.borrowedTrait
                        ? `<span class="bl-borrowed-badge">已借：${esc(TRAIT_CATALOG[u.borrowedTrait].name)}</span>`
                        : '<span class="bl-muted">特性槽空</span>'
                    }
                  </div>
                </div>
              </div>
            </button>
          `;
        })
        .join('');

    const shopCards = r.shop
      .map((s) => {
        if (s.kind === 'unit' && s.typeId) {
          const def = baseUnitDef(s.typeId);
          return `
            <div class="bl-shop-card ${s.sold ? 'sold' : ''}">
              <div class="bl-shop-top">
                ${unitThumbHtml(s.typeId, 'A', 46)}
                <div>
                  <strong>${esc(def.name)}</strong>
                  <small>攻${def.atk}/甲${def.armor}/血${def.maxHp}/移${def.move}/射${def.range}</small>
                </div>
                <span class="bl-price">${s.price} 金</span>
              </div>
              <div class="bl-tag-wrap">${donorHighlightsHtml(s.typeId)}</div>
              <div class="bl-shop-btns">
                <button type="button" class="bl-mini-btn" data-shop-buy="${esc(s.id)}" data-shop-team="A" ${s.sold || r.gold < s.price ? 'disabled' : ''}>雇给甲方</button>
                <button type="button" class="bl-mini-btn" data-shop-buy="${esc(s.id)}" data-shop-team="B" ${s.sold || r.gold < s.price ? 'disabled' : ''}>雇给乙方</button>
              </div>
            </div>
          `;
        }
        if (s.kind === 'relic' && s.relicId) {
          const rel = RELIC_CATALOG[s.relicId];
          return `
            <div class="bl-shop-card relic ${s.sold ? 'sold' : ''}">
              <div class="bl-shop-top">
                <span class="bl-relic-ico">✦</span>
                <div>
                  <strong>${esc(rel.name)}</strong>
                  <small>${esc(rel.tag)}</small>
                </div>
                <span class="bl-price">${s.price} 金</span>
              </div>
              <p class="bl-draft-desc">${esc(rel.desc)}</p>
              <div class="bl-shop-btns">
                <button type="button" class="bl-mini-btn primary" data-shop-buy="${esc(s.id)}" data-shop-team="A" ${s.sold || r.gold < s.price ? 'disabled' : ''}>购买共享遗物</button>
              </div>
            </div>
          `;
        }
        const statName = s.forgeStat ? STAT_LABELS[s.forgeStat] : '属性';
        return `
          <div class="bl-shop-card forge ${s.sold ? 'sold' : ''}">
            <div class="bl-shop-top">
              <span class="bl-relic-ico">⚒</span>
              <div>
                <strong>定向淬炼 · +${s.forgeAmount} ${statName}</strong>
                <small>永久强化指定一名单位</small>
              </div>
              <span class="bl-price">${s.price} 金</span>
            </div>
            <div class="bl-shop-btns">
              <button type="button" class="bl-mini-btn primary" data-shop-buy="${esc(s.id)}" data-shop-team="A" ${s.sold || r.gold < s.price ? 'disabled' : ''}>
                锻造所选单位
              </button>
            </div>
          </div>
        `;
      })
      .join('');

    const relicsHtml =
      r.relics.length > 0
        ? r.relics
            .map((id) => `<span class="bl-relic-pill" title="${esc(RELIC_CATALOG[id].desc)}">✦ ${esc(RELIC_CATALOG[id].name)}</span>`)
            .join('')
        : '<span class="bl-muted">尚未获得共享遗物</span>';

    host.innerHTML = `
      <div class="bl-page">
        <header class="bl-header compact">
          <div class="bl-brand">
            <span class="bl-kicker">营火整备 · 下一战：${esc(nextStage.title)}</span>
            <h1>招募供体 · 互借大将</h1>
            <p class="bl-sub">${esc(nextStage.subtitle)}</p>
          </div>
          <div class="bl-camp-status">
            <div class="bl-gold-pill">共享军费 <b>${r.gold}</b> 金</div>
            <button type="button" class="bl-btn" data-camp-act="heal" ${r.campHealed || r.gold < healCost ? 'disabled' : ''}>
              ${r.campHealed ? '✓ 已医治满血' : `营火医官：全体满血（${healCost === 0 ? '免费' : `${healCost} 金`}）`}
            </button>
            <button type="button" class="bl-btn ghost" data-app-act="exit">返回首页</button>
          </div>
        </header>

        <div class="bl-relic-bar">
          <span class="bl-bar-label">共享遗物：</span>
          ${relicsHtml}
        </div>
        ${shopNotice ? `<div class="bl-notice">${esc(shopNotice)}</div>` : ''}

        <!-- 1. 战后肉鸽三选一招募 -->
        <section class="bl-panel">
          <div class="bl-panel-head">
            <h2>一、战后肉鸽招募（甲乙各 3 选 1）</h2>
            <span>挑能打的主力，或专门挑极端高血/高甲/高射程的「供体教官」给队友借数值！</span>
          </div>
          <div class="bl-draft-two">
            <div class="bl-draft-col">
              <h3><span class="bl-pin a">甲</span>甲方招募（${r.squads.A.length} / ${r.capPerTeam}）</h3>
              ${
                r.drafts.A.picked
                  ? '<div class="bl-picked-done">✓ 甲方已完成本轮招募</div>'
                  : `<div class="bl-draft-list">${r.drafts.A.options
                      .map((o, i) => renderDraftOption('A', o, i, r.squads.A.length >= r.capPerTeam))
                      .join('')}</div>`
              }
            </div>
            <div class="bl-draft-col">
              <h3><span class="bl-pin b">乙</span>乙方招募（${r.squads.B.length} / ${r.capPerTeam}）</h3>
              ${
                r.drafts.B.picked
                  ? '<div class="bl-picked-done">✓ 乙方已完成本轮招募</div>'
                  : `<div class="bl-draft-list">${r.drafts.B.options
                      .map((o, i) => renderDraftOption('B', o, i, r.squads.B.length >= r.capPerTeam))
                      .join('')}</div>`
              }
            </div>
          </div>
        </section>

        <!-- 2. 营火借兵台 + 实时预演 -->
        <section class="bl-panel highlight">
          <div class="bl-panel-head">
            <h2>二、营火借兵台（下一战互换指挥）</h2>
            <span>${
              mutualPicked
                ? '✦ 双借共鸣已激活：双方高数值借壳继承率额外 +12%！'
                : '双方各选 1 名兵互借可激活「双借共鸣」，也可单向借出或暂不借兵'
            }</span>
          </div>
          <div class="bl-borrow-grid">
            <div class="bl-roster-col">
              <div class="bl-col-head">
                <h3><span class="bl-pin a">甲</span>甲方小队 · 点选要借给乙方的兵</h3>
                <button type="button" class="bl-link-btn" data-loan-team="A" data-loan-uid="">暂不借出</button>
              </div>
              <div class="bl-unit-list">${renderTeamRoster('A')}</div>
            </div>
            <div class="bl-roster-col">
              <div class="bl-col-head">
                <h3><span class="bl-pin b">乙</span>乙方小队 · 点选要借给甲方的兵</h3>
                <button type="button" class="bl-link-btn" data-loan-team="B" data-loan-uid="">暂不借出</button>
              </div>
              <div class="bl-unit-list">${renderTeamRoster('B')}</div>
            </div>
          </div>
          <div class="bl-forecast-grid">
            ${renderForecastCard(r, 'A')}
            ${renderForecastCard(r, 'B')}
          </div>
        </section>

        <!-- 3. 营火商店与铁匠锻造 -->
        <section class="bl-panel">
          <div class="bl-panel-head">
            <h2>三、营火雇佣与定向淬炼</h2>
            <label class="bl-forge-picker">
              锻造目标：
              <select data-forge-select>
                ${allUnits
                  .map(
                    (u) =>
                      `<option value="${esc(u.uid)}" ${u.uid === forgeTargetUid ? 'selected' : ''}>${
                        u.owner === 'A' ? '[甲]' : '[乙]'
                      } ${esc(unitDisplayName(u))}</option>`,
                  )
                  .join('')}
              </select>
            </label>
          </div>
          <div class="bl-shop-grid">${shopCards}</div>
        </section>

        <footer class="bl-setup-foot">
          <button type="button" class="bl-btn primary xl" data-camp-act="depart">
            锁定借兵方案，奔赴「${esc(nextStage.title)}」 →
          </button>
        </footer>
      </div>
    `;
    void paintAllUnitThumbs(host);
  };

  const renderSummary = (r: BorrowRun): void => {
    const won = r.phase === 'victory';
    const renderSquad = (team: TeamId) =>
      r.squads[team]
        .map(
          (u) => `
          <div class="bl-summary-unit">
            ${unitThumbHtml(u.typeId, team, 60)}
            <div>
              <strong>${esc(unitDisplayName(u))} <small>${VETERAN_TITLES[u.level]} Lv.${u.level}</small></strong>
              ${statLineHtml(r, u)}
              <div class="bl-unit-meta">
                <span>累计击杀 ${u.kills} · 助攻 ${u.assists}</span>
                ${u.borrowedTrait ? `<span class="bl-borrowed-badge">借招：${esc(TRAIT_CATALOG[u.borrowedTrait].name)}</span>` : ''}
              </div>
              <div class="bl-history-mini">${u.history.slice(-3).map((h) => `<span>· ${esc(h)}</span>`).join('')}</div>
            </div>
          </div>
        `,
        )
        .join('');

    host.innerHTML = `
      <div class="bl-page">
        <header class="bl-header ${won ? 'win' : 'lose'}">
          <div class="bl-brand">
            <span class="bl-kicker">${won ? '双人联军凯旋' : '远征折戟'}</span>
            <h1>${won ? '恭喜通关「借兵还将」！' : '战局失利 · 营火重燃'}</h1>
            <p class="bl-sub">
              累计激战 ${r.stats.totalRounds} 轮 · 歼敌 ${r.stats.totalKills} 名 · 互借 ${r.stats.totalLoans} 人次 · 领悟特性 ${r.stats.totalTraitsLearned} 项 · 累计借壳属性点 +${r.stats.totalStatPointsBorrowed}
            </p>
          </div>
          <div class="bl-head-actions">
            <button type="button" class="bl-btn primary" data-summary-act="again">再开一局新流派</button>
            <button type="button" class="bl-btn ghost" data-app-act="exit">返回首页</button>
          </div>
        </header>

        <div class="bl-summary-grid">
          <section class="bl-panel">
            <h2><span class="bl-pin a">甲</span>甲方最终阵容</h2>
            <div class="bl-summary-list">${renderSquad('A')}</div>
          </section>
          <section class="bl-panel">
            <h2><span class="bl-pin b">乙</span>乙方最终阵容</h2>
            <div class="bl-summary-list">${renderSquad('B')}</div>
          </section>
        </div>

        <section class="bl-panel">
          <h2>本局战史纪要</h2>
          <ol class="bl-chronicle">
            ${r.chronicle.map((line) => `<li>${esc(line)}</li>`).join('')}
          </ol>
        </section>
      </div>
    `;
    void paintAllUnitThumbs(host);
  };

  const render = (): void => {
    cleanupBattle();
    if (!run) {
      renderSetup();
      return;
    }
    if (run.phase === 'battle') {
      unmountBattle = mountBorrowBattle(host, run, {
        onDone: (report) => {
          if (!run) return;
          settleBattle(run, report);
          shopNotice = '';
          if (run.phase === 'victory' || run.phase === 'defeat') clearBorrowRun();
          else saveBorrowRun(run);
          render();
        },
        onExit: handlers.onExit,
      });
      return;
    }
    if (run.phase === 'settle') {
      renderSettle(run);
      return;
    }
    if (run.phase === 'camp') {
      renderCamp(run);
      return;
    }
    renderSummary(run);
  };

  // 统一事件委托（Setup / Settle / Camp / Summary）
  host.addEventListener('click', (ev) => {
    const el = ev.target as HTMLElement;

    const appAct = el.closest<HTMLElement>('[data-app-act]')?.dataset.appAct;
    if (appAct === 'exit') {
      cleanupBattle();
      handlers.onExit();
      return;
    }

    // Setup 交互
    const ctrlBtn = el.closest<HTMLElement>('[data-setup-ctrl]');
    if (ctrlBtn) {
      setupDraft.controlMode = ctrlBtn.dataset.setupCtrl as ControlMode;
      render();
      return;
    }
    const lenBtn = el.closest<HTMLElement>('[data-setup-len]');
    if (lenBtn) {
      setupDraft.runLength = (Number(lenBtn.dataset.setupLen) === 3 ? 3 : 4) as RunLength;
      render();
      return;
    }
    const facBtn = el.closest<HTMLElement>('[data-setup-faction]');
    if (facBtn) {
      const side = facBtn.dataset.setupFaction as TeamId;
      const fid = facBtn.dataset.factionId!;
      if (side === 'A') setupDraft.factionA = fid;
      else setupDraft.factionB = fid;
      render();
      return;
    }
    const setupAct = el.closest<HTMLElement>('[data-setup-act]')?.dataset.setupAct;
    if (setupAct === 'exit') {
      handlers.onExit();
      return;
    }
    if (setupAct === 'resume') {
      const loaded = loadBorrowRun();
      if (loaded) {
        run = loaded;
        render();
      }
      return;
    }
    if (setupAct === 'start') {
      run = createBorrowRun(setupDraft);
      persistAndRender();
      return;
    }

    if (!run) return;

    // Settle 交互
    const settleBtn = el.closest<HTMLElement>('[data-settle-uid]');
    if (settleBtn) {
      const uid = settleBtn.dataset.settleUid!;
      const choice = settleBtn.dataset.settleChoice as 'take-new' | 'keep-old';
      resolveSettlementDecision(run, uid, choice);
      persistAndRender();
      return;
    }
    if (el.closest('[data-settle-act="next"]')) {
      if (finishSettlementToCamp(run)) persistAndRender();
      return;
    }

    // Camp 交互
    const draftBtn = el.closest<HTMLElement>('[data-draft-team]');
    if (draftBtn) {
      const team = draftBtn.dataset.draftTeam as TeamId;
      const idx = Number(draftBtn.dataset.draftIdx);
      const res = pickDraftOption(run, team, idx);
      shopNotice = res.ok ? '' : (res.reason ?? '');
      persistAndRender();
      return;
    }
    const loanBtn = el.closest<HTMLElement>('[data-loan-team]');
    if (loanBtn) {
      const team = loanBtn.dataset.loanTeam as TeamId;
      const uid = loanBtn.dataset.loanUid || null;
      setCampLoanPick(run, team, uid);
      persistAndRender();
      return;
    }
    const shopBtn = el.closest<HTMLElement>('[data-shop-buy]');
    if (shopBtn) {
      const id = shopBtn.dataset.shopBuy!;
      const team = (shopBtn.dataset.shopTeam === 'B' ? 'B' : 'A') as TeamId;
      const res = buyShopOffer(run, id, team, forgeTargetUid ?? undefined);
      shopNotice = res.ok ? '' : (res.reason ?? '');
      persistAndRender();
      return;
    }
    const campAct = el.closest<HTMLElement>('[data-camp-act]')?.dataset.campAct;
    if (campAct === 'heal') {
      const res = healAllAtCamp(run);
      shopNotice = res.ok ? '全员已休整至满血！' : (res.reason ?? '');
      persistAndRender();
      return;
    }
    if (campAct === 'depart') {
      shopNotice = '';
      departFromCamp(run);
      persistAndRender();
      return;
    }

    // Summary 交互
    if (el.closest('[data-summary-act="again"]')) {
      run = null;
      clearBorrowRun();
      render();
    }
  });

  host.addEventListener('change', (ev) => {
    const sel = (ev.target as HTMLElement).closest<HTMLSelectElement>('[data-forge-select]');
    if (sel) forgeTargetUid = sel.value;
  });

  render();
}
