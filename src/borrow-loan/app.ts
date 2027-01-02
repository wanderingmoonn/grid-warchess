/**
 * 「借兵还将」模式主流程与界面控制器。
 *
 * 状态机：
 *   本地模式：setup（开局编队） ↔ battle（三席协战） → settle（还将领悟对比） → camp（肉鸽招募 + 营火借兵预演 + 铁匠商店） → victory/defeat
 *   联机协战：setup（创建/加入房间） → online-lobby（双人选流派/复制邀请/快捷沟通） → battle / settle / camp / summary（服务端权威同步，断线重连）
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
import {
  borrowInviteUrl,
  createBorrowRoom,
  joinBorrowRoom,
  lastOnlineRoomCode,
  rememberOnlineRoom,
  restartBorrowRoom,
  sendBorrowBattleAction,
  sendBorrowBattleSurrender,
  sendBorrowBattleUndo,
  sendBorrowCamp,
  sendBorrowChat,
  sendBorrowSettle,
  syncBorrowRoom,
  updateBorrowLobby,
} from './online.ts';
import type { BorrowOnlineRoom } from './online.ts';
import type {
  BorrowRun,
  ControlMode,
  LoanUnit,
  RecruitOption,
  StatKey,
  TeamId,
} from './types.ts';

export interface BorrowAppHandlers {
  onExit: () => void;
  /** 从 `?borrow=<CODE>` 邀请链接进入时自动加入对应联机房间 */
  initialRoomCode?: string;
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
  const fmt = (key: StatKey, label: string, val: number, bonus: number) => {
    const src = u.statSources?.[key];
    const tip = src ? ` title="${esc(`借自 ${src}`)}"` : '';
    return `<span class="bl-stat-cell"${tip}>${label} <b>${val}</b>${bonus > 0 ? `<em class="bl-plus">+${bonus}</em>` : ''}</span>`;
  };
  return `
    <div class="bl-stat-row">
      ${fmt('atk', '攻', st.atk, b.atk)}
      ${fmt('armor', '甲', st.armor, b.armor)}
      ${fmt('hp', '血', st.maxHp, b.hp)}
      ${fmt('move', '移', st.move, b.move)}
      ${fmt('range', '射', st.range, b.range)}
      ${st.burst > 1 ? `<span class="bl-stat-cell"><em class="bl-plus">×${st.burst}连射</em></span>` : ''}
    </div>
  `;
}

function copyTextFallback(text: string): void {
  if (navigator.clipboard?.writeText) {
    void navigator.clipboard.writeText(text).catch(() => {
      window.prompt('复制以下联机邀请链接发送给好友：', text);
    });
  } else {
    window.prompt('复制以下联机邀请链接发送给好友：', text);
  }
}

export function bootBorrowLoan(host: HTMLElement, handlers: BorrowAppHandlers): void {
  let run: BorrowRun | null = null;
  let unmountBattle: (() => void) | null = null;
  let shopNotice = '';
  let forgeTargetUid: string | null = null;

  // 联机双人协战状态
  let onlineRoom: BorrowOnlineRoom | null = null;
  let onlineSeat: TeamId | null = null;
  let onlineBattleKey = '';
  let onlinePollTimer: number | null = null;
  let onlineBusy = false;
  let onlineNotice = '';
  let joinCodeDraft = handlers.initialRoomCode ?? '';
  let playerNameDraft = '';
  let chatDraft = '';
  const onlineListeners = new Set<(room: BorrowOnlineRoom) => void>();

  // 开局设置草稿
  const setupDraft: {
    controlMode: ControlMode;
    factionA: string;
    factionB: string;
  } = {
    controlMode: handlers.initialRoomCode ? 'online' : 'dual',
    factionA: FACTION_PRESETS[0]!.id,
    factionB: FACTION_PRESETS[1]!.id,
  };

  const cleanupBattle = (): void => {
    if (unmountBattle) {
      unmountBattle();
      unmountBattle = null;
    }
    onlineBattleKey = '';
  };

  const stopOnlinePoll = (): void => {
    if (onlinePollTimer !== null) {
      window.clearInterval(onlinePollTimer);
      onlinePollTimer = null;
    }
  };

  const leaveOnlineRoom = (): void => {
    stopOnlinePoll();
    cleanupBattle();
    onlineRoom = null;
    onlineSeat = null;
    onlineNotice = '';
    run = null;
    rememberOnlineRoom(null);
  };

  const applyOnlineRoom = (next: BorrowOnlineRoom, seat?: TeamId): void => {
    if (seat) onlineSeat = seat;
    const prevKey = onlineBattleKey;
    onlineRoom = next;
    run = next.run;

    const nextInBattle = next.status === 'playing' && next.run?.phase === 'battle' && Boolean(next.battle);
    const nextBattleKey = nextInBattle ? `${next.code}:${next.battle!.stageIdx}` : '';

    // 仍在同一场联机战斗内：直接向 battle-screen 推送增量同步，不销毁重挂棋盘！
    if (nextInBattle && unmountBattle && prevKey === nextBattleKey) {
      for (const fn of onlineListeners) fn(next);
      return;
    }

    render();
  };

  const startOnlinePoll = (): void => {
    stopOnlinePoll();
    onlinePollTimer = window.setInterval(() => {
      if (!onlineRoom || onlineBusy) return;
      const code = onlineRoom.code;
      const rev = onlineRoom.rev;
      void syncBorrowRoom(code, rev)
        .then((res) => {
          if (!onlineRoom || onlineRoom.code !== code) return;
          if (res.changed && res.room) {
            applyOnlineRoom(res.room, res.seat);
          } else {
            // 仅刷新搭档在线指示灯
            const changedOnline =
              onlineRoom.seats.A.online !== res.online.A || onlineRoom.seats.B.online !== res.online.B;
            if (changedOnline) {
              onlineRoom.seats.A.online = res.online.A;
              onlineRoom.seats.B.online = res.online.B;
              if (unmountBattle) {
                for (const fn of onlineListeners) fn(onlineRoom);
              } else {
                render();
              }
            }
          }
        })
        .catch(() => {
          // 瞬时网络波动等待下一次轮询自动恢复
        });
    }, 1300);
  };

  const persistAndRender = (): void => {
    if (run && !onlineRoom) saveBorrowRun(run);
    render();
  };

  const onlineChatHtml = (room: BorrowOnlineRoom): string => {
    const msgs = room.chat.slice(-8);
    const list =
      msgs.length > 0
        ? msgs
            .map(
              (m) => `
              <div class="bl-chat-line seat-${m.seat.toLowerCase()}">
                <span class="bl-pin ${m.seat.toLowerCase()}">${m.seat === 'A' ? '甲' : '乙'}</span>
                <b>${esc(m.name)}</b>
                <span>${esc(m.text)}</span>
              </div>
            `,
            )
            .join('')
        : '<div class="bl-muted">快捷沟通：可约好互借哪张供体、谁先手破甲！</div>';
    return `
      <section class="bl-panel bl-chat-panel">
        <div class="bl-panel-head">
          <h2>联机搭档频道 · 房码 ${esc(room.code)}</h2>
          <div class="bl-chat-quick">
            <button type="button" class="bl-mini-btn" data-online-quick="把主力特性兵借给我！">求借特性兵</button>
            <button type="button" class="bl-mini-btn" data-online-quick="把高血高甲供体借给我！">求借高数值</button>
            <button type="button" class="bl-mini-btn" data-online-quick="我选好了，准备出发！">准备出发</button>
          </div>
        </div>
        <div class="bl-chat-list">${list}</div>
        <div class="bl-chat-input-row">
          <input type="text" maxlength="120" placeholder="给搭档发一句战术消息…" value="${esc(chatDraft)}" data-online-chat-input />
          <button type="button" class="bl-btn primary" data-online-act="send-chat">发送</button>
        </div>
      </section>
    `;
  };

  const renderOnlineLobby = (room: BorrowOnlineRoom): void => {
    const mySeat = onlineSeat ?? 'A';
    const invite = borrowInviteUrl(room.code);
    const myFaction = room.seats[mySeat].faction;
    const canStart = mySeat === 'A' && room.seats.B.joined && !onlineBusy;

    const factionCards = FACTION_PRESETS.map((f) => {
      const active = f.id === myFaction;
      const unitChips = f.starterUnits
        .map((tid) => {
          const def = baseUnitDef(tid);
          const sig = signatureTraitOf(tid);
          return `
            <div class="bl-mini-unit">
              ${unitThumbHtml(tid, mySeat, 44)}
              <div>
                <b>${esc(def.name)}</b>
                <small>${sig ? `招牌：${esc(TRAIT_CATALOG[sig].name)}` : ''} · 攻${def.atk}/甲${def.armor}/血${def.maxHp}</small>
              </div>
            </div>
          `;
        })
        .join('');
      return `
        <button type="button" class="bl-faction-card ${active ? 'active' : ''}" data-lobby-faction="${esc(f.id)}">
          <div class="bl-faction-head">
            <strong>${esc(f.name)}</strong>
            <span>${esc(f.tagline)}</span>
          </div>
          <div class="bl-faction-units">${unitChips}</div>
          <div class="bl-faction-hl">${esc(f.highlight)}</div>
        </button>
      `;
    }).join('');

    const seatCard = (seat: TeamId) => {
      const s = room.seats[seat];
      const fac = FACTION_PRESETS.find((f) => f.id === s.faction) ?? FACTION_PRESETS[0]!;
      const isMe = seat === mySeat;
      return `
        <div class="bl-online-seat seat-${seat.toLowerCase()} ${isMe ? 'is-me' : ''}">
          <div class="bl-online-seat-top">
            <span class="bl-pin ${seat.toLowerCase()}">${seat === 'A' ? '甲' : '乙'}</span>
            <strong>${esc(s.name)}${isMe ? '（你）' : ''}</strong>
            <span class="bl-presence-dot ${s.joined && s.online ? 'on' : 'off'}">${
              !s.joined ? '待加入' : s.online ? '在线' : '离线'
            }</span>
          </div>
          <div class="bl-online-seat-body">
            ${
              s.joined
                ? `<span>当前流派：<b>${esc(fac.name)}</b></span><small>${esc(fac.tagline)}</small>`
                : '<span class="bl-muted">复制右上角邀请链接或房码发给好友即可直接加入乙方席位</span>'
            }
          </div>
        </div>
      `;
    };

    host.innerHTML = `
      <div class="bl-page">
        <header class="bl-header compact">
          <div class="bl-brand">
            <span class="bl-kicker">联机双人协战大厅 · 6 战冒险</span>
            <h1>房码 ${esc(room.code)}</h1>
            <p class="bl-sub">你是${mySeat === 'A' ? '甲方（房主）' : '乙方（搭档）'} · 双方各自挑选首发流派，刷新页面凭房码自动重连</p>
          </div>
          <div class="bl-head-actions">
            <button type="button" class="bl-btn primary" data-online-act="copy-invite">复制邀请链接</button>
            <button type="button" class="bl-btn ghost" data-online-act="leave">退出房间</button>
          </div>
        </header>

        ${onlineNotice ? `<div class="bl-notice">${esc(onlineNotice)}</div>` : ''}

        <section class="bl-panel bl-online-invite-bar">
          <div>
            <b>好友直达链接</b>
            <code class="bl-invite-code">${esc(invite)}</code>
          </div>
          <button type="button" class="bl-mini-btn primary" data-online-act="copy-invite">一键复制</button>
        </section>

        <div class="bl-online-seats-grid">
          ${seatCard('A')}
          ${seatCard('B')}
        </div>

        <section class="bl-panel">
          <div class="bl-panel-head">
            <h2>选择你的首发流派（${mySeat === 'A' ? '甲方' : '乙方'}）</h2>
            <span>推荐两人选不同流派，营火互借时特性与高数值收益翻倍！</span>
          </div>
          <div class="bl-lobby-faction-grid">${factionCards}</div>
        </section>

        ${onlineChatHtml(room)}

        <footer class="bl-setup-foot">
          ${
            mySeat === 'A'
              ? `<button type="button" class="bl-btn primary xl" data-online-act="start" ${canStart ? '' : 'disabled'}>
                  ${room.seats.B.joined ? '双人结盟出征 · 开启 6 战冒险 →' : '等待乙方搭档加入房间…'}
                </button>`
              : `<div class="bl-wait-pill">已就位！等待房主（甲方）点击出征开局…</div>`
          }
        </footer>
      </div>
    `;
    void paintAllUnitThumbs(host);
  };

  const renderSetup = (): void => {
    const saved = loadBorrowRun();
    const lastRoom = lastOnlineRoomCode();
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

    const isOnlineTab = setupDraft.controlMode === 'online';

    host.innerHTML = `
      <div class="bl-page">
        <header class="bl-header">
          <div class="bl-brand">
            <span class="bl-kicker">双队协作肉鸽 · 特性杂交 × 数值借壳 · 6 战远征</span>
            <h1>借兵还将</h1>
            <p class="bl-sub">“我借你的是一个骑士，你怎么还我两个——还顺手借走了一身树人的血甲？”</p>
          </div>
          <div class="bl-head-actions">
            ${
              lastRoom
                ? `<button type="button" class="bl-btn" data-online-act="reconnect-last">重连联机房<small>${esc(lastRoom)}</small></button>`
                : ''
            }
            ${
              saved
                ? `<button type="button" class="bl-btn primary" data-setup-act="resume">继续本地冒险<small>${esc(savedHint)}</small></button>`
                : ''
            }
            <button type="button" class="bl-btn ghost" data-setup-act="exit">返回首页</button>
          </div>
        </header>

        ${onlineNotice ? `<div class="bl-notice">${esc(onlineNotice)}</div>` : ''}

        <section class="bl-rules-strip">
          <div>
            <h3>1. 互借一关，真借特性</h3>
            <p>营火边甲乙各借出 1 名兵交由对方指挥。只要借兵在战场打出伤害、助攻或击杀，归队就能学走对方招牌绝活（裂殖、余烬重生、连射、冲锋、吸血等）。</p>
          </div>
          <div>
            <h3>2. 数值借壳，以长补短</h3>
            <p>还兵时还会比对寄宿方同袍的高维属性，按战功把高出的攻击、护甲、生命乃至移动/射程按比例永久借回！战场自带原主虚线环与杂交角标一眼识别。</p>
          </div>
          <div>
            <h3>3. 六战养成，联机共战</h3>
            <p>6 场递进战役 × 5 轮营火借还与时代军备/奇想招募，支持一人双控、双人同屏、人机搭档与在线联机双人开房协战！</p>
          </div>
        </section>

        <section class="bl-config-bar">
          <div class="bl-cfg-group">
            <label>操作方式</label>
            <div class="bl-seg">
              <button type="button" class="${setupDraft.controlMode === 'dual' ? 'active' : ''}" data-setup-ctrl="dual">一人双控<span>自己操甲乙两队</span></button>
              <button type="button" class="${setupDraft.controlMode === 'hotseat' ? 'active' : ''}" data-setup-ctrl="hotseat">双人同屏<span>甲乙轮流操作</span></button>
              <button type="button" class="${setupDraft.controlMode === 'coop-ai' ? 'active' : ''}" data-setup-ctrl="coop-ai">人机搭档<span>你操甲 · AI 操乙</span></button>
              <button type="button" class="${isOnlineTab ? 'active' : ''}" data-setup-ctrl="online">联机双人协战<span>开房发链接共战</span></button>
            </div>
          </div>
          <div class="bl-cfg-group">
            <span class="bl-muted">当前流程：6 战冒险（破冰 → 双桥 → 峡谷 → 黑曜要塞 → 断崖铁幕 → 双王王座，共 5 轮营火借还与招募）</span>
          </div>
        </section>

        ${
          isOnlineTab
            ? `
            <section class="bl-panel highlight bl-online-entry">
              <div class="bl-panel-head">
                <h2>联机双人协战 · 创建或加入房间</h2>
                <span>甲方（房主）与乙方（搭档）各自指挥己方小队、营火并行招募互借，敌军由服务端统一结算</span>
              </div>
              <div class="bl-online-entry-grid">
                <div class="bl-online-box">
                  <h3>我是房主（甲方）</h3>
                  <label class="bl-field">
                    <span>你的代号（选填）</span>
                    <input type="text" maxlength="16" placeholder="甲方指挥官" value="${esc(playerNameDraft)}" data-online-name />
                  </label>
                  <button type="button" class="bl-btn primary xl" data-online-act="create" ${onlineBusy ? 'disabled' : ''}>
                    ${onlineBusy ? '正在创建房间…' : '创建联机房间（拿房码与邀请链接）'}
                  </button>
                </div>
                <div class="bl-online-box">
                  <h3>我有房码（加入乙方 / 重连）</h3>
                  <label class="bl-field">
                    <span>房间码（如 BL4K9Q）</span>
                    <input type="text" maxlength="12" placeholder="输入 6 位房间码" value="${esc(joinCodeDraft)}" data-online-code />
                  </label>
                  <button type="button" class="bl-btn primary xl" data-online-act="join" ${onlineBusy ? 'disabled' : ''}>
                    ${onlineBusy ? '正在加入…' : '加入好友房间'}
                  </button>
                </div>
              </div>
            </section>
            `
            : `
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
              <button type="button" class="bl-btn primary xl" data-setup-act="start">结盟出征 · 开启第 1 / 6 战 →</button>
            </footer>
            `
        }
      </div>
    `;
    void paintAllUnitThumbs(host);
  };

  const renderSettle = (r: BorrowRun): void => {
    const isOnline = Boolean(onlineRoom && onlineSeat);
    const mySeat = onlineSeat;
    const allResolved = r.pendingSettlements.every((s) => s.decision !== 'pending');
    const cards = r.pendingSettlements
      .map((s) => {
        const u = findUnitByUid(r, s.uid)!;
        const canDecide = !isOnline || s.owner === mySeat;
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
              ${
                canDecide
                  ? `<div class="bl-decision-row">
                      <button type="button" class="bl-btn primary" data-settle-uid="${esc(s.uid)}" data-settle-choice="take-new" ${onlineBusy ? 'disabled' : ''}>
                        ${prevTrait ? `替换为【${esc(offered.name)}】` : `领悟并装上【${esc(offered.name)}】`}
                      </button>
                      <button type="button" class="bl-btn ghost" data-settle-uid="${esc(s.uid)}" data-settle-choice="keep-old" ${onlineBusy ? 'disabled' : ''}>
                        ${prevTrait ? `保留原招【${esc(prevTrait.name)}】` : '暂不学习'}
                      </button>
                    </div>`
                  : `<div class="bl-wait-pill">等待${s.owner === 'A' ? '甲方' : '乙方'}原主拍板是否学习【${esc(offered.name)}】…</div>`
              }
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
            <span class="bl-kicker">借兵还将 · 战后归队仪式（第 ${r.stageIdx + 1}/${r.stages.length} 战结算）</span>
            <h1>看看队友替你养出了什么怪物</h1>
          </div>
          <div class="bl-head-actions">
            ${isOnline ? `<button type="button" class="bl-btn" data-online-act="copy-invite">房码 ${esc(onlineRoom!.code)}</button>` : ''}
            <button type="button" class="bl-btn ghost" data-app-act="exit">返回首页</button>
          </div>
        </header>

        <div class="bl-settle-grid">${cards}</div>

        <footer class="bl-setup-foot">
          <button type="button" class="bl-btn primary xl" data-settle-act="next" ${allResolved && !onlineBusy ? '' : 'disabled'}>
            ${allResolved ? '归队完毕，进入营火招募与下一轮借兵 →' : '请先等待所有归队单位原主拍板特性抉择'}
          </button>
        </footer>
      </div>
    `;
    void paintAllUnitThumbs(host);
  };

  const renderDraftOption = (team: TeamId, opt: RecruitOption, idx: number, full: boolean, locked: boolean): string => {
    const dis = locked || (opt.kind === 'unit' && full);
    if (opt.kind === 'unit' && opt.typeId) {
      const def = baseUnitDef(opt.typeId);
      return `
        <button type="button" class="bl-draft-card" data-draft-team="${team}" data-draft-idx="${idx}" ${dis ? 'disabled' : ''}>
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
        <button type="button" class="bl-draft-card relic" data-draft-team="${team}" data-draft-idx="${idx}" ${dis ? 'disabled' : ''}>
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
      <button type="button" class="bl-draft-card drill" data-draft-team="${team}" data-draft-idx="${idx}" ${dis ? 'disabled' : ''}>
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
    const isOnline = Boolean(onlineRoom && onlineSeat);
    const mySeat = onlineSeat;
    const nextStage = r.stages[r.stageIdx + 1]!;
    const mutualPicked = Boolean(r.campPick.A && r.campPick.B);
    const healCost = hasRelic(r, 'field-medic') ? 0 : 45;
    const forgePool = isOnline && mySeat ? r.squads[mySeat] : [...r.squads.A, ...r.squads.B];
    if (!forgeTargetUid || !forgePool.some((u) => u.uid === forgeTargetUid)) {
      forgeTargetUid = forgePool[0]?.uid ?? null;
    }

    const renderTeamRoster = (team: TeamId) => {
      const canPick = !isOnline || team === mySeat;
      return r.squads[team]
        .map((u) => {
          const picked = r.campPick[team] === u.uid;
          const sig = signatureTraitOf(u.typeId);
          const hpPct = Math.round(u.hpRatio * 100);
          return `
            <button type="button" class="bl-unit-card ${picked ? 'picked' : ''}" data-loan-team="${team}" data-loan-uid="${esc(u.uid)}" ${canPick ? '' : 'disabled'}>
              <div class="bl-unit-main">
                ${unitThumbHtml(u.typeId, team, 54)}
                <div class="bl-unit-info">
                  <div class="bl-unit-name-row">
                    <strong>${esc(unitDisplayName(u))}</strong>
                    <span class="bl-lv-pill">${VETERAN_TITLES[u.level] ?? '传奇'} Lv.${u.level}</span>
                    ${picked ? '<span class="bl-lent-pill">本轮借出</span>' : ''}
                  </div>
                  ${statLineHtml(r, u)}
                  <div class="bl-unit-meta">
                    <span>生命 ${hpPct}%</span>
                    ${sig ? `<span>自带：${esc(TRAIT_CATALOG[sig].name)}</span>` : ''}
                    ${
                      u.borrowedTrait
                        ? `<span class="bl-borrowed-badge">已借：${esc(TRAIT_CATALOG[u.borrowedTrait].name)}${
                            u.borrowedTraitFrom ? `（${esc(u.borrowedTraitFrom)}）` : ''
                          }</span>`
                        : '<span class="bl-muted">特性槽空</span>'
                    }
                  </div>
                </div>
              </div>
            </button>
          `;
        })
        .join('');
    };

    const shopCards = r.shop
      .map((s) => {
        if (s.kind === 'unit' && s.typeId) {
          const def = baseUnitDef(s.typeId);
          const buyBtns = isOnline && mySeat
            ? `<button type="button" class="bl-mini-btn primary" data-shop-buy="${esc(s.id)}" data-shop-team="${mySeat}" ${
                s.sold || r.gold < s.price || onlineBusy ? 'disabled' : ''
              }>雇入${mySeat === 'A' ? '甲方' : '乙方'}小队</button>`
            : `<button type="button" class="bl-mini-btn" data-shop-buy="${esc(s.id)}" data-shop-team="A" ${s.sold || r.gold < s.price ? 'disabled' : ''}>雇给甲方</button>
               <button type="button" class="bl-mini-btn" data-shop-buy="${esc(s.id)}" data-shop-team="B" ${s.sold || r.gold < s.price ? 'disabled' : ''}>雇给乙方</button>`;
          return `
            <div class="bl-shop-card ${s.sold ? 'sold' : ''}">
              <div class="bl-shop-top">
                ${unitThumbHtml(s.typeId, mySeat ?? 'A', 46)}
                <div>
                  <strong>${esc(def.name)}</strong>
                  <small>攻${def.atk}/甲${def.armor}/血${def.maxHp}/移${def.move}/射${def.range}</small>
                </div>
                <span class="bl-price">${s.price} 金</span>
              </div>
              <div class="bl-tag-wrap">${donorHighlightsHtml(s.typeId)}</div>
              <div class="bl-shop-btns">${buyBtns}</div>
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
                <button type="button" class="bl-mini-btn primary" data-shop-buy="${esc(s.id)}" data-shop-team="${mySeat ?? 'A'}" ${s.sold || r.gold < s.price || onlineBusy ? 'disabled' : ''}>购买共享遗物</button>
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
              <button type="button" class="bl-mini-btn primary" data-shop-buy="${esc(s.id)}" data-shop-team="${mySeat ?? 'A'}" ${s.sold || r.gold < s.price || onlineBusy ? 'disabled' : ''}>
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

    const myCampReady = isOnline && mySeat ? onlineRoom!.campReady[mySeat] : false;
    const peerSeat: TeamId | null = mySeat ? (mySeat === 'A' ? 'B' : 'A') : null;
    const peerCampReady = isOnline && peerSeat ? onlineRoom!.campReady[peerSeat] : false;

    host.innerHTML = `
      <div class="bl-page">
        <header class="bl-header compact">
          <div class="bl-brand">
            <span class="bl-kicker">营火整备（第 ${r.stageIdx + 1}/${r.stages.length - 1} 轮）· 下一战：${esc(nextStage.title)}</span>
            <h1>招募供体 · 互借大将</h1>
            <p class="bl-sub">${esc(nextStage.subtitle)}</p>
          </div>
          <div class="bl-camp-status">
            ${
              isOnline && mySeat
                ? `<button type="button" class="bl-btn" data-online-act="copy-invite">房码 ${esc(onlineRoom!.code)} · ${mySeat === 'A' ? '甲方' : '乙方'}</button>`
                : ''
            }
            <div class="bl-gold-pill">共享军费 <b>${r.gold}</b> 金</div>
            <button type="button" class="bl-btn" data-camp-act="heal" ${r.campHealed || r.gold < healCost || onlineBusy ? 'disabled' : ''}>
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
              <h3><span class="bl-pin a">甲</span>甲方招募（${r.squads.A.length} / ${r.capPerTeam}）${isOnline && mySeat === 'B' ? '<small class="bl-muted"> · 搭档自选</small>' : ''}</h3>
              ${
                r.drafts.A.picked
                  ? '<div class="bl-picked-done">✓ 甲方已完成本轮招募</div>'
                  : `<div class="bl-draft-list">${r.drafts.A.options
                      .map((o, i) => renderDraftOption('A', o, i, r.squads.A.length >= r.capPerTeam, isOnline && mySeat !== 'A'))
                      .join('')}</div>`
              }
            </div>
            <div class="bl-draft-col">
              <h3><span class="bl-pin b">乙</span>乙方招募（${r.squads.B.length} / ${r.capPerTeam}）${isOnline && mySeat === 'A' ? '<small class="bl-muted"> · 搭档自选</small>' : ''}</h3>
              ${
                r.drafts.B.picked
                  ? '<div class="bl-picked-done">✓ 乙方已完成本轮招募</div>'
                  : `<div class="bl-draft-list">${r.drafts.B.options
                      .map((o, i) => renderDraftOption('B', o, i, r.squads.B.length >= r.capPerTeam, isOnline && mySeat !== 'B'))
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
                ${!isOnline || mySeat === 'A' ? '<button type="button" class="bl-link-btn" data-loan-team="A" data-loan-uid="">暂不借出</button>' : ''}
              </div>
              <div class="bl-unit-list">${renderTeamRoster('A')}</div>
            </div>
            <div class="bl-roster-col">
              <div class="bl-col-head">
                <h3><span class="bl-pin b">乙</span>乙方小队 · 点选要借给甲方的兵</h3>
                ${!isOnline || mySeat === 'B' ? '<button type="button" class="bl-link-btn" data-loan-team="B" data-loan-uid="">暂不借出</button>' : ''}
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
                ${forgePool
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

        ${isOnline && onlineRoom ? onlineChatHtml(onlineRoom) : ''}

        <footer class="bl-setup-foot">
          ${
            isOnline && mySeat
              ? `<div class="bl-online-ready-foot">
                  <div class="bl-ready-badges">
                    <span class="bl-ready-chip ${onlineRoom!.campReady.A ? 'ok' : ''}">甲方：${onlineRoom!.campReady.A ? '✓ 已锁定' : '整备中'}</span>
                    <span class="bl-ready-chip ${onlineRoom!.campReady.B ? 'ok' : ''}">乙方：${onlineRoom!.campReady.B ? '✓ 已锁定' : '整备中'}</span>
                  </div>
                  <button type="button" class="bl-btn ${myCampReady ? 'ghost' : 'primary'} xl" data-online-act="camp-ready" data-want-ready="${myCampReady ? '0' : '1'}" ${onlineBusy ? 'disabled' : ''}>
                    ${
                      myCampReady
                        ? peerCampReady
                          ? '正在发车进入下一战…'
                          : '✓ 你已锁定（等待搭档锁定 · 点此取消）'
                        : `锁定借兵方案 · 准备奔赴「${esc(nextStage.title)}」 →`
                    }
                  </button>
                </div>`
              : `<button type="button" class="bl-btn primary xl" data-camp-act="depart">
                  锁定借兵方案，奔赴「${esc(nextStage.title)}」 →
                </button>`
          }
        </footer>
      </div>
    `;
    void paintAllUnitThumbs(host);
  };

  const renderSummary = (r: BorrowRun): void => {
    const isOnline = Boolean(onlineRoom && onlineSeat);
    const won = r.phase === 'victory';
    const renderSquad = (team: TeamId) =>
      r.squads[team]
        .map(
          (u) => `
          <div class="bl-summary-unit">
            ${unitThumbHtml(u.typeId, team, 60)}
            <div>
              <strong>${esc(unitDisplayName(u))} <small>${VETERAN_TITLES[u.level] ?? '传奇'} Lv.${u.level}</small></strong>
              ${statLineHtml(r, u)}
              <div class="bl-unit-meta">
                <span>累计击杀 ${u.kills} · 助攻 ${u.assists}</span>
                ${u.borrowedTrait ? `<span class="bl-borrowed-badge">借招：${esc(TRAIT_CATALOG[u.borrowedTrait].name)}</span>` : ''}
              </div>
              <div class="bl-history-mini">${u.history.slice(-4).map((h) => `<span>· ${esc(h)}</span>`).join('')}</div>
            </div>
          </div>
        `,
        )
        .join('');

    host.innerHTML = `
      <div class="bl-page">
        <header class="bl-header ${won ? 'win' : 'lose'}">
          <div class="bl-brand">
            <span class="bl-kicker">${won ? '双人联军凯旋（6 战全通）' : `远征折戟（止步第 ${r.stageIdx + 1}/${r.stages.length} 战）`}</span>
            <h1>${won ? '恭喜通关「借兵还将」！' : '战局失利 · 营火重燃'}</h1>
            <p class="bl-sub">
              累计激战 ${r.stats.totalRounds} 轮 · 歼敌 ${r.stats.totalKills} 名 · 互借 ${r.stats.totalLoans} 人次 · 领悟特性 ${r.stats.totalTraitsLearned} 项 · 累计借壳属性点 +${r.stats.totalStatPointsBorrowed}
            </p>
          </div>
          <div class="bl-head-actions">
            ${
              isOnline
                ? onlineSeat === 'A'
                  ? '<button type="button" class="bl-btn primary" data-online-act="restart">原房重开新局</button>'
                  : '<span class="bl-wait-pill">可等待房主原房重开，或退出房间</span>'
                : '<button type="button" class="bl-btn primary" data-summary-act="again">再开一局新流派</button>'
            }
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
    if (onlineRoom && onlineRoom.status === 'lobby') {
      renderOnlineLobby(onlineRoom);
      return;
    }
    if (!run) {
      renderSetup();
      return;
    }
    if (run.phase === 'battle') {
      if (onlineRoom && onlineSeat && onlineRoom.battle) {
        const roomRef = onlineRoom;
        const battleRef = onlineRoom.battle;
        const mySeat = onlineSeat;
        onlineBattleKey = `${roomRef.code}:${battleRef.stageIdx}`;
        unmountBattle = mountBorrowBattle(host, run, {
          onDone: () => {
            // 联机模式由服务端权威结算，通过 applyOnlineRoom 切换至 settle/camp/summary
          },
          onExit: () => {
            leaveOnlineRoom();
            handlers.onExit();
          },
          online: {
            mySeat,
            roomCode: roomRef.code,
            initialRoom: roomRef,
            submitAction: async (action) => {
              const res = await sendBorrowBattleAction(roomRef.code, action);
              applyOnlineRoom(res.room, res.seat);
              return res.room;
            },
            submitUndo: async () => {
              const res = await sendBorrowBattleUndo(roomRef.code);
              applyOnlineRoom(res.room, res.seat);
              return res.room;
            },
            submitSurrender: async () => {
              const res = await sendBorrowBattleSurrender(roomRef.code);
              applyOnlineRoom(res.room, res.seat);
              return res.room;
            },
            onCopyInvite: () => {
              copyTextFallback(borrowInviteUrl(roomRef.code));
            },
            subscribe: (listener) => {
              onlineListeners.add(listener);
              return () => {
                onlineListeners.delete(listener);
              };
            },
          },
        });
        return;
      }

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

  const runOnlineCall = (fn: () => Promise<{ seat: TeamId; room: BorrowOnlineRoom }>, noticeOnOk = ''): void => {
    if (onlineBusy) return;
    onlineBusy = true;
    onlineNotice = '';
    shopNotice = '';
    void fn()
      .then((res) => {
        onlineBusy = false;
        if (noticeOnOk) onlineNotice = noticeOnOk;
        applyOnlineRoom(res.room, res.seat);
        startOnlinePoll();
      })
      .catch((err: unknown) => {
        onlineBusy = false;
        const msg = err instanceof Error ? err.message : '联机请求失败';
        onlineNotice = msg;
        shopNotice = msg;
        render();
      });
  };

  // 统一事件委托（Setup / Online Lobby / Settle / Camp / Summary）
  host.addEventListener('click', (ev) => {
    const el = ev.target as HTMLElement;

    const appAct = el.closest<HTMLElement>('[data-app-act]')?.dataset.appAct;
    if (appAct === 'exit') {
      stopOnlinePoll();
      cleanupBattle();
      handlers.onExit();
      return;
    }

    // 联机快捷消息
    const quickMsg = el.closest<HTMLElement>('[data-online-quick]')?.dataset.onlineQuick;
    if (quickMsg && onlineRoom) {
      const code = onlineRoom.code;
      runOnlineCall(() => sendBorrowChat(code, quickMsg));
      return;
    }

    // 联机大厅流派选择
    const lobbyFac = el.closest<HTMLElement>('[data-lobby-faction]')?.dataset.lobbyFaction;
    if (lobbyFac && onlineRoom) {
      const code = onlineRoom.code;
      runOnlineCall(() => updateBorrowLobby(code, { faction: lobbyFac }));
      return;
    }

    // 联机通用动作
    const onlineAct = el.closest<HTMLElement>('[data-online-act]')?.dataset.onlineAct;
    if (onlineAct) {
      if (onlineAct === 'create') {
        runOnlineCall(
          () => createBorrowRoom({ name: playerNameDraft || undefined, faction: setupDraft.factionA }),
          '房间已创建！复制上方邀请链接发给好友即可双人开战。',
        );
        return;
      }
      if (onlineAct === 'join') {
        const code = joinCodeDraft.trim().toUpperCase();
        if (!code) {
          onlineNotice = '请先输入 6 位房间码';
          render();
          return;
        }
        runOnlineCall(() => joinBorrowRoom(code, { name: playerNameDraft || undefined }));
        return;
      }
      if (onlineAct === 'reconnect-last') {
        const code = lastOnlineRoomCode();
        if (code) runOnlineCall(() => joinBorrowRoom(code));
        return;
      }
      if (onlineAct === 'copy-invite' && onlineRoom) {
        copyTextFallback(borrowInviteUrl(onlineRoom.code));
        onlineNotice = `已复制房间 ${onlineRoom.code} 邀请链接！`;
        shopNotice = onlineNotice;
        render();
        return;
      }
      if (onlineAct === 'leave') {
        leaveOnlineRoom();
        render();
        return;
      }
      if (onlineAct === 'start' && onlineRoom) {
        const code = onlineRoom.code;
        runOnlineCall(() => updateBorrowLobby(code, { start: true }));
        return;
      }
      if (onlineAct === 'send-chat' && onlineRoom) {
        const txt = chatDraft.trim();
        if (!txt) return;
        const code = onlineRoom.code;
        chatDraft = '';
        runOnlineCall(() => sendBorrowChat(code, txt));
        return;
      }
      if (onlineAct === 'camp-ready' && onlineRoom) {
        const btn = el.closest<HTMLElement>('[data-online-act="camp-ready"]');
        const want = btn?.dataset.wantReady === '1';
        const code = onlineRoom.code;
        runOnlineCall(() => sendBorrowCamp(code, { op: 'ready', ready: want }));
        return;
      }
      if (onlineAct === 'restart' && onlineRoom) {
        const code = onlineRoom.code;
        runOnlineCall(() => restartBorrowRoom(code));
        return;
      }
    }

    // Setup 交互
    const ctrlBtn = el.closest<HTMLElement>('[data-setup-ctrl]');
    if (ctrlBtn) {
      setupDraft.controlMode = ctrlBtn.dataset.setupCtrl as ControlMode;
      onlineNotice = '';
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
      stopOnlinePoll();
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
      if (onlineRoom) {
        const code = onlineRoom.code;
        runOnlineCall(() => sendBorrowSettle(code, { uid, choice }));
      } else {
        resolveSettlementDecision(run, uid, choice);
        persistAndRender();
      }
      return;
    }
    if (el.closest('[data-settle-act="next"]')) {
      if (onlineRoom) {
        const code = onlineRoom.code;
        runOnlineCall(() => sendBorrowSettle(code, { finish: true }));
      } else if (finishSettlementToCamp(run)) {
        persistAndRender();
      }
      return;
    }

    // Camp 交互
    const draftBtn = el.closest<HTMLElement>('[data-draft-team]');
    if (draftBtn) {
      const team = draftBtn.dataset.draftTeam as TeamId;
      const idx = Number(draftBtn.dataset.draftIdx);
      if (onlineRoom) {
        if (team !== onlineSeat) return;
        const code = onlineRoom.code;
        runOnlineCall(() => sendBorrowCamp(code, { op: 'draft', optionIdx: idx }));
      } else {
        const res = pickDraftOption(run, team, idx);
        shopNotice = res.ok ? '' : (res.reason ?? '');
        persistAndRender();
      }
      return;
    }
    const loanBtn = el.closest<HTMLElement>('[data-loan-team]');
    if (loanBtn) {
      const team = loanBtn.dataset.loanTeam as TeamId;
      const uid = loanBtn.dataset.loanUid || null;
      if (onlineRoom) {
        if (team !== onlineSeat) return;
        const code = onlineRoom.code;
        runOnlineCall(() => sendBorrowCamp(code, { op: 'loan', uid }));
      } else {
        setCampLoanPick(run, team, uid);
        persistAndRender();
      }
      return;
    }
    const shopBtn = el.closest<HTMLElement>('[data-shop-buy]');
    if (shopBtn) {
      const id = shopBtn.dataset.shopBuy!;
      const team = (shopBtn.dataset.shopTeam === 'B' ? 'B' : 'A') as TeamId;
      if (onlineRoom) {
        const code = onlineRoom.code;
        runOnlineCall(() => sendBorrowCamp(code, { op: 'buy', offerId: id, targetUid: forgeTargetUid ?? undefined }));
      } else {
        const res = buyShopOffer(run, id, team, forgeTargetUid ?? undefined);
        shopNotice = res.ok ? '' : (res.reason ?? '');
        persistAndRender();
      }
      return;
    }
    const campAct = el.closest<HTMLElement>('[data-camp-act]')?.dataset.campAct;
    if (campAct === 'heal') {
      if (onlineRoom) {
        const code = onlineRoom.code;
        runOnlineCall(() => sendBorrowCamp(code, { op: 'heal' }), '全员已休整至满血！');
      } else {
        const res = healAllAtCamp(run);
        shopNotice = res.ok ? '全员已休整至满血！' : (res.reason ?? '');
        persistAndRender();
      }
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

  host.addEventListener('input', (ev) => {
    const el = ev.target as HTMLInputElement;
    if (el.matches('[data-online-name]')) playerNameDraft = el.value;
    else if (el.matches('[data-online-code]')) joinCodeDraft = el.value;
    else if (el.matches('[data-online-chat-input]')) chatDraft = el.value;
  });

  host.addEventListener('keydown', (ev) => {
    if (ev.key === 'Enter' && (ev.target as HTMLElement)?.matches('[data-online-chat-input]') && onlineRoom) {
      ev.preventDefault();
      const txt = chatDraft.trim();
      if (!txt) return;
      const code = onlineRoom.code;
      chatDraft = '';
      runOnlineCall(() => sendBorrowChat(code, txt));
    }
  });

  host.addEventListener('change', (ev) => {
    const sel = (ev.target as HTMLElement).closest<HTMLSelectElement>('[data-forge-select]');
    if (sel) forgeTargetUid = sel.value;
  });

  render();

  // 若通过邀请链接 `?borrow=BLxxxx` 进入，自动加入/重连该联机房间
  if (handlers.initialRoomCode) {
    const code = handlers.initialRoomCode;
    runOnlineCall(() => joinBorrowRoom(code));
  }
}
