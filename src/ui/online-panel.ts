import { DEFAULT_PLAYER_NAMES } from '../core/setup.ts';
import { PLAYER_ORDER } from '../core/types.ts';
import type { GameState, PlayerId } from '../core/types.ts';
import { uiIcon } from './icons.ts';
import { copyText, showManualCopy } from './clipboard.ts';
import { inviteLink } from '../net/invite.ts';
import { rememberedRooms } from '../storage/room-memory.ts';
import {
  connectRoom,
  createRoom,
  fetchHostedRooms,
  fetchRoomInfo,
  manageHostedRoom,
  type HostedRoom,
  type RoomInfo,
  loadSeat,
  normalizeCode,
  probeCloud,
  type CloudProbe,
  type RoomSeat,
  type RoomSnapshot,
} from '../net/room.ts';

export interface OnlineHost {
  room(): RoomSeat | null;
  /** 进入房间：把云端那一局装进本地 */
  enter(seat: RoomSeat, snapshot: RoomSnapshot): void;
  /** 退出房间，回到本机对局 */
  leave(): void;
  sync(): Promise<void>;
  /**
   * 一句话说清"要上传的是哪一局"（2026-11-19）。
   *
   * 用户报过"一进联机就被锁在一张不认识的图上"：那不是联机的错，
   * 是他本机还停着上一次的关卡存档，创建房间时被原样传了上去。
   * 面板必须先把这件事说清，再让人点创建。
   */
  describe(): string;
  /** 放弃当前这局，去开一局新的（关卡/对局面板） */
  newGame(): void;
  /** 建房前整理这一局（普通对局要把电脑关掉，否则 B 席是"电脑的座"，真人坐不进去） */
  prepareRoom(): GameState;
}

export function openOnlinePanel(host: OnlineHost): void {
  const mask = document.createElement('div');
  mask.className = 'modal-mask';

  const joined = host.room();
  // 面板只消费席位和回合信息，不与棋盘轮询重复下载局面。
  let snapshot: RoomInfo | null = null;
  let reading = false;
  let error = '';
  let busy = false;
  let closed = false;
  let codeInput = '';
  let roomFog = true;
  let timer = 0;
  /** 云端自检结果：null = 还在查 */
  let probe: CloudProbe | null = null;
  let probing = false;

  /**
   * 面板一开就先问一句"云端通不通"。
   *
   * 这不是装饰：联机失败的报错天生含糊（"网络不通，稍后再试"），
   * 而真正的原因常常是配置过期——域名换了、密钥作废、房间表没建。
   * 把这几件事分开报出来，用户就知道该改配置还是该换个网络。
   */
  const runProbe = async () => {
    if (probing) return;
    probing = true;
    probe = null;
    if (!closed) paint();
    try {
      probe = await probeCloud();
    } catch (err) {
      probe = {
        ok: false,
        kind: 'unknown',
        message: err instanceof Error ? err.message : '自检失败',
      };
    }
    probing = false;
    if (!closed) paint();
  };

  /** 自检结果那一条：绿色通了，红色说清楚断在哪 */
  const probeHtml = (): string => {
    if (probing || !probe) {
      return '<div class="cloud-probe wait">正在检查云端连通…</div>';
    }
    if (probe.ok) return `<div class="cloud-probe ok">${uiIcon('ready')}<span>云端连通正常</span></div>`;
    return `<div class="cloud-probe bad">${escapeHtml(probe.message)}</div>`;
  };

  const close = () => {
    closed = true;
    window.removeEventListener('focus', refreshRooms);
    window.clearInterval(timer);
    mask.remove();
  };

  // 名字只有一处定义（setup.ts 的默认名），这里不再抄一遍
  const seatName = (seat: PlayerId) => DEFAULT_PLAYER_NAMES[seat];

  let hosted: HostedRoom[] | null = null;
  let hostError = '';
  let confirming: HostedRoom | null = null;
  let notice = '';
  let lookup = 0;
  const occupied = () => hosted?.some(r => r.hosted && !r.archived) ?? false;

  const roomList = () => {
    const heading = (count?: number) => `<div class="field-label room-history-head">
      <strong>我的房间${count ? ' · ' + count : ''}</strong>
      <a href="./progress.html" target="_blank" rel="noopener noreferrer">找回旧站房间</a>
    </div>`;
    try {
      const rooms = rememberedRooms(localStorage);
      const status = new Map(hosted?.map(r => [r.code, r]));
      for (const item of status.values()) {
        if (!rooms.some(r => r.code === item.code)) rooms.push({ code: item.code });
      }
      if (!rooms.length) return heading() + '<div class="field-hint">本机还没有房间记录。换到 HTTPS 后，可从旧站找回。</div>';
      const active: string[] = [], archived: string[] = [];
      for (const { code, seat, spectator } of rooms) {
        const item = status.get(code);
        const role = item?.owner ? '房主 · ' + seatName(item.owner) : spectator ? '观战' : seat ? seatName(seat) : '仅房间号';
        const button = (act: string, text: string, disabled = false) =>
          `<button type="button" class="btn btn-sm" data-act="${act}" data-code="${escapeHtml(code)}"
            ${busy || disabled ? 'disabled' : ''}>${text}</button>`;
        if (item?.archived) {
          const action = item.owner ? button('restore-room', '恢复原房', occupied()) : '待房主恢复';
          archived.push(`<div><strong>${escapeHtml(code)}</strong><span>${escapeHtml(role)}</span>${action}</div>`);
          continue;
        }
        const join = spectator ? button('rewatch', '继续观战') : seat ? button('rejoin', '回原席') : button('fill-code', '填入号码');
        const control = item?.owner ? button('archive-room', '归档') : item?.hosted ? '需原房主凭证' : '';
        const row = `<div><strong>${escapeHtml(code)}</strong><span>${escapeHtml(role)}</span>${join}${control}</div>`;
        if (item?.hosted) active.unshift(row);
        else active.push(row);
      }
      return heading(active.length)
        + (active.length ? `<div class="remembered-rooms">${active.join('')}</div>` : '')
        + (archived.length ? `<details class="archived-rooms">
            <summary>已归档 · ${archived.length}</summary>
            <div class="remembered-rooms">${archived.join('')}</div>
          </details>` : '');
    } catch { return heading() + '<div class="field-hint">无法读取本机房间，请检查浏览器存储权限。</div>'; }
  };

  const hosting = () => {
    if (hostError) return `<div class="field-hint">${escapeHtml(hostError)}</div><button class="btn btn-sm" data-act="retry-rooms">重新核对</button>`;
    const count = hosted?.filter(r => r.hosted && !r.archived).length;
    if (count) return `<div class="field-label">自建房名额已用</div>
      <div class="field-hint">${count > 1 ? '本机有 ' + count + ' 个旧自建房，均可继续。' : ''}
      先归档已有自建房，再新建或恢复。加入和观战不占名额。</div>`;
    const disabled = !hosted || busy ? 'disabled' : '';
    return `<div class="field-label">${hosted ? '创建房间' : '正在核对自建房…'}</div>
      <div class="field-hint">本浏览器在本站可保留 1 个自建房。加入和观战不限。</div>
      <label><input type="checkbox" data-field="fog" ${roomFog ? 'checked' : ''}> 战争迷雾</label>
      <div class="online-current">当前这局：<b>${escapeHtml(host.describe())}</b></div>
      <button class="btn btn-primary btn-block" data-act="create" ${disabled}>创建标准双人局 12×12</button>
      <button class="btn btn-block" data-act="create-current" ${disabled}>用当前地图和规则建房</button>
      <button class="btn btn-block" data-act="new-game" ${busy ? 'disabled' : ''}>另选地图或关卡</button>`;
  };

  const refreshRooms = async () => {
    if (closed || busy || host.room() || confirming) return;
    const id = ++lookup;
    const result = await fetchHostedRooms().catch((e: unknown) => e instanceof Error ? e.message : '核对房间失败');
    if (closed || busy || host.room() || confirming || id !== lookup) return;
    hosted = typeof result === 'string' ? null : result;
    hostError = typeof result === 'string' ? result : '';
    const recovered = hosted?.find(r => r.pending && r.owner && loadSeat(r.code)?.token);
    if (recovered) {
      error = '';
      notice = recovered.archived
        ? `已找回房间 ${recovered.code}，请在「已归档」里恢复。`
        : `已找回房间 ${recovered.code}，点「回原席」继续。`;
      paint();
      return;
    }
    const list = mask.querySelector('[data-room-list]');
    const create = mask.querySelector('[data-room-host]');
    if (list) list.innerHTML = roomList();
    if (create) create.innerHTML = hosting();
  };

  const agoText = (iso: string): string => {
    const t = new Date(iso).getTime();
    if (!Number.isFinite(t)) return '未知';
    const min = Math.floor((Date.now() - t) / 60000);
    if (min < 1) return '刚刚';
    if (min < 60) return `${min} 分钟前`;
    const hour = Math.floor(min / 60);
    if (hour < 24) return `${hour} 小时前`;
    return `${Math.floor(hour / 24)} 天前`;
  };

  const paint = () => {
    const room = host.room();

    if (!room && confirming) {
      mask.innerHTML = `<div class="modal modal-narrow">
        <div class="modal-head"><h2>归档房间 ${escapeHtml(confirming.code)}？</h2></div>
        <div class="modal-body">
          <p>所有人都会退出这局。房号、席位、棋局和聊天保留，腾出自建房名额。</p>
          <p class="field-hint">名额空闲时，你可以在「我的房间 → 已归档」恢复。</p>
        </div>
        <div class="modal-foot">
          <button type="button" class="btn" data-act="cancel-archive" ${busy ? 'disabled' : ''}>取消</button>
          <button type="button" class="btn btn-danger" data-act="confirm-archive" ${busy ? 'disabled' : ''}>确认归档</button>
        </div>
      </div>`;
      return;
    }
    if (!room) {
      mask.innerHTML = `
        <div class="modal modal-narrow">
          <div class="modal-head">
            <h2 class="modal-title-ico">${uiIcon('online')}联机房间</h2>
            <p>创建房间后，把六位房间码发给朋友。</p>
          </div>
          <div class="modal-body">
            ${probeHtml()}
            ${
              error
                ? `<div class="online-error">${escapeHtml(error)}</div>`
                : ''
            }
            ${notice ? `<div class="cloud-probe ok" role="status">${escapeHtml(notice)}</div>` : ''}
            <section class="field" data-room-list>${roomList()}</section>
            <section class="field" data-room-host>${hosting()}</section>

            <section class="field">
              <div class="field-label">用代码进入别人的局</div>
              <div class="seed-row">
                <input class="text-input room-input" data-field="code" placeholder="六个字符，例如 K7M2QP"
                  value="${escapeHtml(codeInput)}" maxlength="12" autocapitalize="characters" spellcheck="false" />
                <button class="btn" data-act="join" ${busy ? 'disabled' : ''}>进入</button>
                <button class="btn" data-act="watch" ${busy ? 'disabled' : ''}>只看</button>
              </div>
              <div class="field-hint">
                也可粘贴邀请链接。观战时可见完整棋盘。
              </div>
            </section>

            <section class="field">
              <div class="field-label">须知</div>
              <ul class="online-notes">
                <li>连续 30 天无人活动的房间会归档，原房主可以恢复。</li>
                <li>保留本机席位凭证。只有房间号无法取回房主权限。</li>
              </ul>
            </section>
          </div>
          <div class="modal-foot">
            <button class="btn" data-act="probe">重新自检</button>
            <button class="btn" data-act="close">关闭</button>
          </div>
        </div>
      `;
      return;
    }

    const snap = snapshot;
    const isWatcher = room.spectator === true;
    const myTurn = snap && !isWatcher ? snap.current === room.seat : false;
    const tableSeats = PLAYER_ORDER.slice(0, snap?.playerCount ?? 2);
    const others = tableSeats.filter((x) => x !== room.seat);
    const emptySeats = snap ? others.filter((x) => !snap.seats[x] && !snap.aiSeats.includes(x)) : [];
    const allSeated = snap !== null && emptySeats.length === 0;

    let status = '正在读取房间状态…';
    let statusKind = '';
    if (snap) {
      if (snap.thinking) {
        status = '电脑正在后台行动，可继续聊天或查看棋盘。完成后会自动同步。';
        statusKind = 'wait';
      } else if (isWatcher) {
        status = `观战中 —— 现在轮到 ${seatName(snap.current)}（最近一次提交：${agoText(snap.updatedAt)}）`;
        statusKind = 'wait';
      } else if (allSeated) {
        status = myTurn
          ? `轮到你 —— 上一手已于 ${agoText(snap.updatedAt)}提交`
          : `等别人行动（最近一次提交：${agoText(snap.updatedAt)}）`;
        statusKind = myTurn ? 'go' : 'wait';
      } else {
        status = `还差 ${emptySeats.length} 位没进来。把房间码发给他们，进来就会自动接上。`;
        statusKind = 'wait';
      }
    }
    if (error) {
      status = error;
      statusKind = 'bad';
    }

    mask.innerHTML = `
      <div class="modal modal-narrow">
        <div class="modal-head">
          <h2 class="modal-title-ico">${uiIcon('online')}房间 ${room.code}</h2>
          <p>${isWatcher ? '你是观战者：不占座位，看的是全知视角。' : `你执 ${seatName(room.seat)}。`}</p>
        </div>
        <div class="modal-body">
          <div class="room-code-card">
            <div class="room-code">${room.code}</div>
            <div class="room-actions">
              <button class="btn btn-primary" data-act="copy-code">复制代码</button>
              <button class="btn" data-act="copy-link">复制邀请链接</button>
            </div>
          </div>

          <div class="room-status ${statusKind}">${escapeHtml(status)}</div>
          ${probeHtml()}

          <section class="field">
            <div class="field-label">席位</div>
            <div class="room-seats">
              ${tableSeats
                .map((p) => {
                  const mine = room.seat === p && !isWatcher;
                  const taken = snap ? snap.seats[p] || snap.aiSeats.includes(p) : false;
                  const tag = mine ? '（你）' : taken ? '' : '（空着）';
                  return `<span class="seat-chip ${mine ? 'mine' : ''} ${taken ? '' : 'open'}">${p} ${seatName(p)}${tag}</span>`;
                })
                .join('')}
              ${isWatcher ? '<span class="seat-chip mine">观战（你）</span>' : ''}
            </div>
            <div class="field-hint">
              ${snap ? (allSeated ? '人都到齐了。' : `还有 ${emptySeats.length} 个席位空着。`) : ''}
              ${isWatcher ? '观战位不占座，多几个人同时看也不会互相挤掉。' : '同一浏览器刷新会回到原席；新浏览器会安排到空席，不会复制房主身份。'}
            </div>
          </section>

          <section class="field">
            <div class="field-label">怎么走</div>
            <ul class="online-notes">
              <li>每步由服务器确认。等待方在回合交接时同步棋盘，也可点「刷新状态」查看最新局面。</li>
              <li>退出仍保留席位。连续 30 天无人活动后自动归档，棋局和聊天保留。</li>
              <li>房主退出后可在「我的房间」归档或恢复自建房。</li>
              <li>切换设备前，请用存档槽导出本机棋局，用进度码备份章节与远征。</li>
            </ul>
          </section>
        </div>
        <div class="modal-foot">
          <button class="btn" data-act="refresh">刷新状态</button>
          <button class="btn" data-act="close">${isWatcher ? '去看棋盘' : '回到棋盘'}</button>
          <button class="btn btn-danger" data-act="leave">${isWatcher ? '退出观战' : '退出房间'}</button>
        </div>
      </div>
    `;
  };

  const refresh = async () => {
    const room = host.room();
    if (!room || reading || closed) return;
    reading = true;
    try {
      snapshot = await fetchRoomInfo(room.code);
      error = '';
      if (probe && !probe.ok) void runProbe();
    } catch (err) {
      error = err instanceof Error ? err.message : '读取失败';
    } finally {
      reading = false;
    }
    if (!closed) paint();
  };

  const doManage = async (item: HostedRoom) => {
    if (busy || !item.owner) return;
    busy = true;
    notice = error = '';
    paint();
    try {
      await manageHostedRoom(item);
      notice = item.archived ? `房间 ${item.code} 已恢复，可回原席。` : `房间 ${item.code} 已归档，棋局和聊天已保留。`;
    } catch (err) {
      error = err instanceof Error ? err.message : '房间状态未确认，请重新核对';
    } finally {
      busy = false;
      confirming = hosted = null;
      if (!closed) {
        paint();
        void refreshRooms();
      }
    }
  };

  /** 建房模式：standard = 现造一局标准双人局；current = 用房主本机这局 */
  const doCreate = async (mode: 'standard' | 'current') => {
    if (busy || !hosted || occupied()) return;
    busy = true;
    notice = error = '';
    paint();
    try {
      const joined = await createRoom(mode, mode === 'current' ? host.prepareRoom() : undefined, roomFog);
      if (closed) return;
      host.enter(joined.seat, joined.snapshot);
    } catch (err) {
      error = err instanceof Error ? err.message : '创建失败';
    } finally {
      busy = false;
      if (!closed) {
        paint();
        if (host.room()) void refresh();
        else void refreshRooms();
      }
    }
  };

  const doJoin = async (watchOnly: boolean, originalSeat = false) => {
    const code = normalizeCode(codeInput);
    if (code.length < 4) {
      error = '房间码太短了，再确认一下';
      paint();
      return;
    }
    busy = true;
    notice = error = '';
    paint();
    try {
      const saved = loadSeat(code);
      if (originalSeat && (!saved?.token || saved.spectator)) {
        error = '本机原席位记录已更改，请重新核对房间。';
        return;
      }
      const joined = await connectRoom(code, watchOnly, saved);
      if (closed) return;
      if (!joined) {
        error = '没有找到这个房间';
        return;
      }
      host.enter(joined.seat, joined.snapshot);
      close();
    } catch (err) {
      error = err instanceof Error ? err.message : '进入房间失败';
    } finally {
      busy = false;
      if (!closed) {
        paint();
        void refreshRooms();
      }
    }
  };

  mask.addEventListener('click', (e) => {
    const target = e.target as HTMLElement;
    if (target === mask) {
      close();
      return;
    }
    const act = target.closest<HTMLElement>('[data-act]')?.dataset.act;
    if (!act || busy) return;
    if (act === 'retry-rooms') void refreshRooms();
    if (act === 'archive-room' || act === 'restore-room') {
      const code = target.closest<HTMLElement>('[data-code]')?.dataset.code;
      const item = hosted?.find(r => r.code === code && r.owner);
      if (!item) return;
      if (act === 'archive-room' && !item.archived) {
        confirming = item;
        paint();
        mask.querySelector<HTMLElement>('[data-act=cancel-archive]')?.focus();
      } else if (act === 'restore-room' && item.archived && !occupied()) {
        void doManage(item);
      }
      return;
    }
    if (act === 'cancel-archive') {
      confirming = null;
      paint();
      return;
    }
    if (act === 'confirm-archive' && confirming) {
      void doManage(confirming);
      return;
    }

    if (act === 'close') close();
    if (act === 'create') void doCreate('standard');
    if (act === 'create-current') void doCreate('current');
    if (act === 'join') void doJoin(false);
    if (act === 'watch') void doJoin(true);
    if (!busy && (act === 'rejoin' || act === 'rewatch' || act === 'fill-code')) {
      codeInput = target.closest<HTMLElement>('[data-code]')?.dataset.code ?? '';
      if (act === 'fill-code') {
        const input = mask.querySelector<HTMLInputElement>('[data-field="code"]');
        if (input) {
          input.value = codeInput;
          input.focus();
          input.scrollIntoView?.({ block: 'nearest' });
        }
      } else void doJoin(act === 'rewatch', act === 'rejoin');
    }
    if (act === 'refresh') {
      void host.sync();
      void refresh();
    }
    if (act === 'probe') {
      void runProbe();
      void refreshRooms();
    }
    if (act === 'new-game') {
      close();
      host.newGame();
      return;
    }
    if (act === 'leave') {
      host.leave();
      close();
      return;
    }
    if (act === 'copy-code' || act === 'copy-link') {
      const room = host.room();
      if (!room) return;
      const text = act === 'copy-code' ? room.code : inviteLink(room.code, location.href);
      const btn = target.closest<HTMLElement>('[data-act]');
      /*
       * 写成功才改文案。
       *
       * 第一版是 `void navigator.clipboard?.writeText(text)` 紧跟一句
       * 「已复制」：writeText 是异地的 Promise，HTTP 页面上接口干脆不存在，
       * 两步都没被察觉——按钮写着已复制，粘出来是空的（2026-11-30 复现）。
       */
      void copyText(text).then((result) => {
        if (result === 'ok') {
          if (btn?.isConnected) {
            const label = btn.textContent;
            btn.textContent = '已复制';
            window.setTimeout(() => {
              if (btn.isConnected) btn.textContent = label;
            }, 1600);
          }
          return;
        }
        // 两条路都被拒：给一个能选中复制的地方，别让按钮假装成功
        if (btn?.isConnected) btn.textContent = '请手动复制';
        showManualCopy(text, act === 'copy-code' ? '房间码' : '邀请链接');
      });
    }
  });
  mask.addEventListener('input', (e) => {
    const input = e.target as HTMLInputElement;
    if (input.dataset.field === 'code') codeInput = input.value.toUpperCase();
    if (input.dataset.field === 'fog') roomFog = input.checked;
  });

  paint();
  document.body.appendChild(mask);
  if (!joined) {
    window.addEventListener('focus', refreshRooms);
    void refreshRooms();
  }
  void runProbe();

  if (joined) {
    void refresh();
    // 面板开着的时候让状态自己跟上：对方提交了要能看见
    timer = window.setInterval(() => {
      if (document.visibilityState === 'visible') void refresh();
    }, 8000);
  }
}

function escapeHtml(text: string): string {
  return text.replace(/[&<>"']/g, (ch) => {
    switch (ch) {
      case '&':
        return '&amp;';
      case '<':
        return '&lt;';
      case '>':
        return '&gt;';
      case '"':
        return '&quot;';
      default:
        return '&#39;';
    }
  });
}
