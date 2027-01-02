import { DEFAULT_PLAYER_NAMES } from '../core/setup.ts';
import { PLAYER_ORDER } from '../core/types.ts';
import type { GameState, PlayerId } from '../core/types.ts';
import { uiIcon } from './icons.ts';
import { copyText, showManualCopy } from './clipboard.ts';
import { inviteLink } from '../net/invite.ts';
import { openOwnerRecovery } from './room-recovery.ts';
import { rememberedRooms } from '../storage/room-memory.ts';
import {
  connectRoom,
  createRoom,
  fetchHostedRooms,
  fetchRoomInfo,
  manageHostedRoom,
  type HostedRoom,
  type RoomManagement,
  type RoomSummary,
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

  let summary: RoomSummary | null = null;
  let hostError = '';
  let confirming: HostedRoom | null = null;
  let confirmCode = '';
  let notice = '';
  let lookup = 0;
  let backupFor = '';
  let ownerDialog = false;
  let summaryAt = 0;
  const remaining = (item: HostedRoom) => {
    const d = item.deadline;
    if (!d) return { urgent: false, label: '暂缓清理 · 归档时间待核对' };
    const now = d.serverNow + Math.max(0, performance.now() - summaryAt);
    const diff = d.expiresAt - now;
    const urgent = now >= d.warningAt;
    const when = new Date(d.expiresAt);
    const stamp = when.toLocaleString('zh-CN', { year: 'numeric', month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit', hour12: false });
    const unit = diff >= 86400000 ? '天' : diff >= 3600000 ? '小时' : '分钟';
    const amount = Math.ceil(diff / (unit === '天' ? 86400000 : unit === '小时' ? 3600000 : 60000));
    const label = diff <= 0 ? '已到清理时间，等待巡检' : (urgent ? '即将清理 · ' : '') + '剩 ' + amount + ' ' + unit + ' · ' + stamp + ' 到期';
    return { urgent, label };
  };
  const updateDeadlines = () => {
    if (document.visibilityState !== 'visible' || closed) return;
    let count = 0;
    let expired = false;
    for (const el of mask.querySelectorAll<HTMLElement>('[data-deadline]')) {
      const item = summary?.rooms.find(r => r.code === el.dataset.deadline);
      if (!item) continue;
      const { label, urgent } = remaining(item);
      el.textContent = label;
      el.classList.toggle('recovery-warn', urgent);
      if (urgent) count++;
      if (item.deadline && item.deadline.serverNow + performance.now() - summaryAt >= item.deadline.expiresAt) expired = true;
    }
    const badge = mask.querySelector<HTMLElement>('[data-due-count]');
    if (badge) {
      if (count && badge.hidden) badge.closest('details')?.setAttribute('open', '');
      badge.hidden = count === 0;
      badge.textContent = count + ' 间即将清理';
    }
    // 页面长期开着时，只有房间真正到期才向服务器核对清理结果。
    if (expired) void refreshRooms();
  };
  const occupied = () => summary?.rooms.some(r => r.hosted && !r.archived) ?? false;
  const full = () => !!summary && summary.total >= summary.limit;

  const roomList = () => {
    const heading = () => `<div class="field-label room-history-head">
      <strong>我的房间</strong>
      <div class="room-history-links"><button class="btn btn-sm" type="button" data-act="recover-owner">用恢复码找回</button>
        <a href="./progress.html" target="_blank" rel="noopener noreferrer">找回旧站房间</a></div>
    </div>`;
    try {
      const retired = new Set(summary?.disbanded);
      const rooms = rememberedRooms(localStorage).filter(r => !retired.has(r.code));
      const status = new Map(summary?.rooms.map(r => [r.code, r]));
      for (const item of status.values()) {
        if (!rooms.some(r => r.code === item.code)) rooms.push({ code: item.code });
      }
      const active: string[] = [], archived: string[] = [];
      let urgentCount = 0;
      for (const { code, seat, spectator } of rooms) {
        const item = status.get(code);
        const role = item?.owner ? '房主 · ' + seatName(item.owner) : spectator ? '观战' : seat ? seatName(seat) : '仅房间号';
        const button = (act: string, text: string, disabled = false) =>
          `<button type="button" class="btn btn-sm${act === 'disband-room' ? ' btn-danger' : ''}" data-act="${act}" data-code="${escapeHtml(code)}"
            ${busy || disabled ? 'disabled' : ''}>${text}</button>`;
        if (item?.archived) {
          const { urgent, label } = remaining(item);
          if (urgent) urgentCount++;
          const action = item.owner
            ? `<div class="archive-actions">${button('restore-room', '恢复原房', occupied())}${button('backup-owner', '备份恢复码')}${button('disband-room', '解散')}</div>`
            : item.hosted ? '需原房主凭证' : '待房主恢复';
          const row = `<div><strong>${escapeHtml(code)}</strong><span>${escapeHtml(role)}</span>
            <small data-deadline="${escapeHtml(code)}" class="room-deadline${urgent ? ' recovery-warn' : ''}">${escapeHtml(label)}</small>${action}</div>`;
          if (item.hosted) archived.unshift(row);
          else archived.push(row);
          continue;
        }
        const join = spectator ? button('rewatch', '继续观战') : seat ? button('rejoin', '回原席') : button('fill-code', '填入号码');
        const control = item?.owner ? button('backup-owner', '备份恢复码') + button('archive-room', '归档') : item?.hosted ? '需原房主凭证' : '';
        const row = `<div><strong>${escapeHtml(code)}</strong><span>${escapeHtml(role)}</span>${join}${control}</div>`;
        if (item?.hosted) active.unshift(row);
        else active.push(row);
      }
      const own = summary?.rooms.filter(r => r.hosted) ?? [];
      const playing = own.filter(r => !r.archived).length;
      const quota = summary ? `<div class="room-quota">
        <strong>自建房 ${summary.total} / ${summary.limit}</strong>
        <span>在用 ${playing} · 已归档 ${summary.total - playing}</span>
      </div>` : '';
      return heading() + quota
        + (summary && summary.total > own.length ? '<div class="field-hint">部分归档缺少房主凭证，请用恢复码找回或回原浏览器管理。</div>' : '')
        + (!rooms.length && !summary?.total ? '<div class="field-hint">本机还没有房间记录。换到 HTTPS 后，可从旧站找回。</div>' : '')
        + (active.length ? `<div class="remembered-rooms">${active.join('')}</div>` : '')
        + (archived.length ? `<details class="archived-rooms"${full() || urgentCount ? ' open' : ''}>
            <summary>已归档 · ${archived.length}<b class="recovery-warn" data-due-count${urgentCount ? '' : ' hidden'}>${urgentCount} 间即将清理</b></summary>
            <div class="field-hint">到期删除棋局和聊天。恢复原房可停止倒计时。</div>
            <div class="remembered-rooms">${archived.join('')}</div>
          </details>` : '');
    } catch { return heading() + '<div class="field-hint">无法读取本机房间，请检查浏览器存储权限。</div>'; }
  };

  const hosting = () => {
    if (hostError) return `<div class="field-hint">${escapeHtml(hostError)}</div><button class="btn btn-sm" data-act="retry-rooms">重新核对</button>`;
    const count = summary?.rooms.filter(r => r.hosted && !r.archived).length ?? 0;
    const rule = '本浏览器在本站限 1 间在用。归档计入总数，加入和观战不限。';
    if (summary && (full() || count || !summary.hasSpace)) {
      const title = !summary.hasSpace ? '本站空间不足，暂停新建' : full() ? '自建房总数已满' : '已有在用的自建房';
      const hint = [
        count > 1 ? '旧房均可继续。' : '',
        count ? '归档后可切换房间。' : '可以恢复一间归档。',
        !summary.hasSpace ? '已有棋局和聊天保留。' : full() ? '新建前需先解散不再需要的归档。' : '归档后也可新建。',
      ].join('');
      return `<div class="field-label">${title}</div><div class="field-hint">${hint}</div><div class="field-hint">${rule}</div>`;
    }
    const disabled = !summary || busy ? 'disabled' : '';
    return `<div class="field-label">${summary ? '创建房间' : '正在核对自建房…'}</div>
      <div class="field-hint">${rule}</div>
      <label><input type="checkbox" data-field="fog" ${roomFog ? 'checked' : ''}> 战争迷雾</label>
      <div class="online-current">当前这局：<b>${escapeHtml(host.describe())}</b></div>
      <button class="btn btn-primary btn-block" data-act="create" ${disabled}>创建标准双人局 12×12</button>
      <button class="btn btn-block" data-act="create-current" ${disabled}>用当前地图和规则建房</button>
      <button class="btn btn-block" data-act="new-game" ${busy ? 'disabled' : ''}>另选地图或关卡</button>`;
  };

  const refreshRooms = async () => {
    if (closed || busy || ownerDialog || host.room() || confirming) return;
    const id = ++lookup;
    const result = await fetchHostedRooms().catch((e: unknown) => e instanceof Error ? e.message : '核对房间失败');
    if (closed || busy || ownerDialog || host.room() || confirming || id !== lookup) return;
    summaryAt = performance.now();
    summary = typeof result === 'string' ? null : result;
    hostError = typeof result === 'string' ? result : '';
    const recovered = summary?.rooms.find(r => r.pending && r.owner && loadSeat(r.code)?.token);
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
    if (list) {
      const expanded = list.querySelector('details')?.open;
      list.innerHTML = roomList();
      const details = list.querySelector('details');
      if (details && expanded) details.open = true;
    }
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
    if (ownerDialog || closed) return;
    const room = host.room();

    if (!room && confirming) {
      const disband = confirming.archived;
      const code = escapeHtml(confirming.code);
      mask.innerHTML = `<div class="modal modal-narrow">
        <div class="modal-head"><h2>${disband ? '永久解散' : '归档'}房间 ${code}？</h2></div>
        <div class="modal-body">
          ${disband ? `<p>所有玩家将失去这局棋。服务器上的棋局、席位和全部聊天记录会被删除，无法恢复。</p>
            <label class="field">输入房间号 <strong>${code}</strong> 确认解散
              <input class="text-input room-input" type="text" data-field="confirm-code" maxlength="12" autocapitalize="characters"
                autocomplete="off" spellcheck="false" value="${escapeHtml(confirmCode)}" ${busy ? 'disabled' : ''}>
            </label>` : `<p>所有人都会退出这局。房号、席位、棋局和聊天保留 90 天，到期永久删除。</p>
            <p class="field-hint">归档仍计入自建房总数。没有在用房时，可在「已归档」里恢复原房。</p>`}
        </div>
        <div class="modal-foot">
          <button type="button" class="btn" data-act="cancel-archive" ${busy ? 'disabled' : ''}>取消</button>
          ${disband ? `<button type="button" class="btn btn-danger" data-act="confirm-disband"
              ${busy || confirmCode !== confirming.code ? 'disabled' : ''}>永久解散</button>`
            : `<button type="button" class="btn btn-primary" data-act="confirm-archive" ${busy ? 'disabled' : ''}>确认归档</button>`}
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
                <li>连续 30 天无人活动会归档，原房主可以恢复。归档满 90 天后永久清理棋局和聊天。</li>
                <li>房间号用于邀请。恢复码是房主的私密凭证，换浏览器或清除数据前请先备份。</li>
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

          ${backupFor === room.code && !isWatcher ? '<button type="button" class="btn btn-block" data-act="backup-owner">备份房主恢复码</button>' : ''}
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
              <li>退出仍保留席位。连续 30 天无人活动后自动归档，再过 90 天清理棋局和聊天。</li>
              <li>每服最多保留 3 间自建房，归档也算。房主退出后可在「我的房间」管理。</li>
              <li>普通进度不含房主恢复码。换设备前，请房主单独备份。</li>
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
    if (!room || reading || closed || ownerDialog) return;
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

  const doManage = async (item: HostedRoom, op: RoomManagement) => {
    if (busy || !item.owner) return;
    busy = true;
    notice = error = '';
    paint();
    try {
      await manageHostedRoom(item, op, confirmCode);
      notice = op === 'disband' ? `房间 ${item.code} 已永久解散。`
        : item.archived ? `房间 ${item.code} 已恢复，可回原席。` : `房间 ${item.code} 已归档，棋局和聊天已保留。`;
    } catch (err) {
      error = err instanceof Error ? err.message : '房间状态未确认，请重新核对';
    } finally {
      busy = false;
      confirming = summary = null;
      confirmCode = '';
      if (!closed) {
        paint();
        void refreshRooms();
      }
    }
  };

  /** 建房模式：standard = 现造一局标准双人局；current = 用房主本机这局 */
  const doCreate = async (mode: 'standard' | 'current') => {
    if (busy || !summary?.hasSpace || occupied() || full()) return;
    busy = true;
    notice = error = '';
    paint();
    try {
      const joined = await createRoom(mode, mode === 'current' ? host.prepareRoom() : undefined, roomFog);
      if (closed) return;
      host.enter(joined.seat, joined.snapshot);
      backupFor = joined.seat.code;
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
    if (act === 'backup-owner' || act === 'recover-owner') {
      const id = target.closest<HTMLElement>('[data-code]')?.dataset.code ?? host.room()?.code;
      const backup = act === 'backup-owner';
      if (backup && (!id || (id !== backupFor && !summary?.rooms.some(r => r.code === id && r.owner)))) return;
      ownerDialog = true;
      mask.inert = true;
      openOwnerRecovery(backup ? id : undefined, message => {
        mask.inert = ownerDialog = false;
        if (closed) return;
        if (message) {
          error = '';
          notice = message;
          summary = null;
          paint();
        }
        if (!host.room()) void refreshRooms();
        else void refresh();
        mask.querySelector<HTMLElement>(backup ? '[data-act=backup-owner]' : '[data-act=recover-owner]')?.focus();
      });
      return;
    }
    if (act === 'retry-rooms') void refreshRooms();
    if (act === 'archive-room' || act === 'restore-room' || act === 'disband-room') {
      const code = target.closest<HTMLElement>('[data-code]')?.dataset.code;
      const item = summary?.rooms.find(r => r.code === code && r.owner);
      if (!item) return;
      if ((act === 'archive-room' && !item.archived) || (act === 'disband-room' && item.archived)) {
        confirmCode = '';
        confirming = item;
        paint();
        mask.querySelector<HTMLElement>(item.archived ? '[data-field=confirm-code]' : '[data-act=cancel-archive]')?.focus();
      } else if (act === 'restore-room' && item.archived && !occupied()) {
        void doManage(item, 'restore');
      }
      return;
    }
    if (act === 'cancel-archive') {
      confirmCode = '';
      confirming = null;
      paint();
      return;
    }
    if (act === 'confirm-disband' && confirming?.archived && confirmCode === confirming.code) {
      void doManage(confirming, 'disband');
      return;
    }
    if (act === 'confirm-archive' && confirming && !confirming.archived) {
      void doManage(confirming, 'archive');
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
    if (input.dataset.field === 'confirm-code' && confirming?.archived && !busy) {
      confirmCode = input.value.trim().toUpperCase();
      const submit = mask.querySelector<HTMLButtonElement>('[data-act=confirm-disband]');
      if (submit) submit.disabled = confirmCode !== confirming.code;
    }
    if (input.dataset.field === 'code') codeInput = input.value.toUpperCase();
    if (input.dataset.field === 'fog') roomFog = input.checked;
  });

  paint();
  document.body.appendChild(mask);
  if (!joined) {
    timer = window.setInterval(updateDeadlines, 60_000);
    window.addEventListener('focus', refreshRooms);
    void refreshRooms();
  }
  void runProbe();

  if (joined) {
    if (!joined.spectator) void fetchHostedRooms().then(result => {
      if (result.rooms.some(r => r.code === joined.code && r.owner === joined.seat)) {
        backupFor = joined.code;
        paint();
      }
    }).catch(() => { /* 联机列表恢复后仍可在「我的房间」备份 */ });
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
