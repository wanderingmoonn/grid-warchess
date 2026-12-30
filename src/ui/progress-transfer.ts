import { BUILD_VERSION } from '../core/build-info.ts';
import { appChannel, isBetaChannel } from '../core/channel.ts';
import { rememberedRooms } from '../storage/room-memory.ts';
import { offerRoomRecovery, receiveRooms } from './room-transfer.ts';
import {
  describeIncoming, describeProgressChange, exportWholeSaveCode, inspectProgressExport,
  loadProgressBackup, mergeWholeSave, mergeWholeSaveIntoStorage, parseWholeSaveCode,
  readWholeSave, WHOLE_SAVE_BACKUP_KEY, type WholeSaveData,
} from '../storage/whole-save.ts';
import { copyText } from './clipboard.ts';
import { cycleDialogTab } from './dialog-keys.ts';

type Mode = 'export' | 'import' | 'restore';
interface TransferOptions {
  standalone?: boolean;
  inRaid?: () => boolean;
  onSaved?: () => void;
}

const storageHint = '无法访问本机存储。请用原设备、原浏览器的普通窗口打开，并允许本站使用本地存储。';
const hasData = (data: WholeSaveData) => !!data.rogue || Object.keys(data.progress).length > 0;

function download(content: string, name: string) {
  const link = document.createElement('a');
  const url = URL.createObjectURL(new Blob([content], { type: 'text/plain;charset=utf-8' }));
  link.href = url;
  link.download = name;
  document.body.append(link);
  try { link.click(); }
  finally {
    link.remove();
    window.setTimeout(() => URL.revokeObjectURL(url), 30000);
  }
}

/** 仅切换同一渠道的协议。地址不携带存档、房间码、原查询串或片段。 */
function transferAddress(to: 'http:' | 'https:') {
  const url = new URL('progress.html', location.href);
  url.protocol = to;
  if (to === 'https:') url.search = '?import';
  return url.href;
}

export function openProgressTransfer(mode: Mode, opts: TransferOptions = {}) {
  if (document.querySelector('.progress-transfer')) return;
  const prior = document.activeElement;
  const restore = mode === 'restore';
  const exporting = mode === 'export';
  const http = location.protocol === 'http:';
  const mask = document.createElement('div');
  mask.className = 'modal-mask progress-transfer';
  const panel = document.createElement('section');
  panel.className = 'modal';
  panel.setAttribute('role', 'dialog');
  panel.setAttribute('aria-modal', 'true');
  panel.setAttribute('aria-labelledby', 'transfer-heading');
  panel.tabIndex = -1;
  mask.append(panel);
  const head = document.createElement('header');
  head.className = 'modal-head';
  const title = document.createElement('h2');
  title.id = 'transfer-heading';
  title.textContent = exporting ? '导出进度' : restore ? '恢复导入前进度' : '导入进度';
  const origin = document.createElement('p');
  origin.textContent = (http ? 'HTTP 旧站' : 'HTTPS 新站') + (isBetaChannel() ? ' · 测试服' : ' · 正式服') + ' · v' + BUILD_VERSION;
  head.append(title, origin);
  const body = document.createElement('div');
  body.className = 'modal-body';
  const foot = document.createElement('footer');
  foot.className = 'modal-foot';
  const status = document.createElement('p');
  status.setAttribute('role', 'status');
  status.className = 'transfer-message';
  const say = (msg: string, warn = false) => {
    status.textContent = msg;
    status.classList.toggle('transfer-warning', warn);
    if (msg) status.scrollIntoView?.({ block: 'nearest' });
  };
  const note = (msg: string, style = '') => {
    const p = document.createElement('p');
    p.className = style;
    p.textContent = msg;
    body.append(p);
    return p;
  };
  function button(parent: HTMLElement, label: string, action: () => void, primary = false) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.textContent = label;
    btn.className = primary ? 'btn btn-primary' : 'btn';
    btn.onclick = action;
    parent.append(btn);
    return btn;
  }
  async function copyField(field: HTMLInputElement | HTMLTextAreaElement, done: (copied: boolean) => void) {
    const result = await copyText(field.value).catch(() => 'manual');
    if (!field.isConnected) return;
    if (result !== 'ok') {
      field.focus();
      field.select();
    }
    done(result === 'ok');
  }
  const close = () => {
    mask.remove();
    if (prior instanceof HTMLElement && prior.isConnected) prior.focus({ preventScroll: true });
  };
  if (opts.standalone) {
    const home = document.createElement('a');
    home.href = './';
    home.className = 'btn';
    home.textContent = '返回游戏';
    foot.append(home);
  } else {
    button(foot, '关闭', close);
    mask.addEventListener('click', e => { if (e.target === mask) close(); });
  }
  mask.addEventListener('keydown', e => {
    e.stopPropagation();
    if (e.key === 'Escape' && !opts.standalone) { e.preventDefault(); close(); }
    else cycleDialogTab(panel, e);
  });
  panel.append(head, body, foot);
  document.body.append(mask);
  panel.focus({ preventScroll: true });

  if (opts.standalone && location.protocol === 'https:' && new URLSearchParams(location.search).get('rooms') === '1') {
    title.textContent = '找回联机房间';
    const home = foot.querySelector('a');
    if (home) home.href = './?home=1';
    receiveRooms(body, new URL(transferAddress('http:')));
    return;
  }
  if (!restore && location.protocol === 'https:') {
    // Edge 会把旧站超链接自动升级回本页。复制完整地址，让玩家在地址栏明确选择 HTTP。
    const help = document.createElement('details');
    help.className = 'transfer-help transfer-source';
    help.open = !!opts.standalone && !new URLSearchParams(location.search).has('import');
    const summary = document.createElement('summary');
    summary.tabIndex = 0;
    summary.textContent = '从 HTTP 旧站找回进度或联机房间';
    const guide = document.createElement('p');
    guide.textContent = '请用原浏览器的普通窗口，新建标签页，把下方完整地址粘贴到地址栏，直接回车，别选历史建议。看到「HTTP 旧站」后可导出进度，或点「找回联机房间」单独取回原席位。';
    const address = document.createElement('input');
    address.type = 'text';
    address.readOnly = true;
    address.setAttribute('aria-label', 'HTTP 旧站导出地址');
    address.value = transferAddress('http:');
    address.onclick = () => address.select();
    const feedback = document.createElement('p');
    feedback.setAttribute('role', 'status');
    help.append(summary, guide, address);
    button(help, '复制旧站地址', () => copyField(address, copied => {
      feedback.textContent = copied ? '已复制，请在新标签页的地址栏粘贴。' : '已选中完整地址，请手动复制。';
    }));
    help.append(feedback);
    body.append(help);
  }
  note('进度含章节、星级和远征。普通棋局请从「存档槽」导出。文件不含联机席位、聊天和设置。');
  const area = document.createElement('textarea');
  area.rows = 3;
  area.spellcheck = false;
  area.autocomplete = 'off';
  area.setAttribute('aria-label', 'WSA1 进度码');
  area.placeholder = '在此粘贴 WSA1 进度码';
  const controls = document.createElement('div');
  controls.className = 'transfer-actions';

  function showExport() {
    const rooms = rememberedRooms(localStorage);
    if (http) offerRoomRecovery(body, new URL(transferAddress('https:')), rooms);
    const { data, warnings, original } = inspectProgressExport(localStorage);
    const stamp = new Date(data.exportedAt).toISOString().replace(/[:.]/g, '-');
    const withNumbers = () => exportWholeSaveCode({
      ...data, roomNumbers: { channel: appChannel(), codes: rooms.map(room => room.code) },
    });
    function offerFile(content: string, name: string) {
      try {
        download(content, name);
        say('已请求下载。请确认文件保存成功，再离开原页面。');
      } catch { say('浏览器未能下载，请保留原页并尝试复制进度码。', true); }
    }
    if (original) {
      note(warnings.join('\n') + '\n原档未改动。请同时保存原始记录，留作修复。原始记录不能直接导入。', 'transfer-warning');
      button(body, '保存原始记录（JSON）', () => offerFile(original, '原始进度-' + stamp + '.json'));
    }
    if (!hasData(data)) {
      note(original ? '没有通过校验的记录，未生成空进度码。' :
        '此地址未找到章节或远征记录。请核对 HTTP / HTTPS、正式服 / 测试服及浏览器用户。无痕窗口与普通窗口的进度分开保存。', 'transfer-summary');
      if (rooms.length) button(body, '仅下载房间号（可供观战，请勿公开）', () =>
        offerFile(withNumbers(), '房间号-' + stamp + '.txt'));
      return;
    }
    const summary = (original ? '仅可导出部分进度 · ' : '') + describeIncoming(data);
    note(summary + (data.rogue ? (data.rogue.run ? ' · 出勤中' : ' · 在基地') : ''), 'transfer-summary');
    const code = exportWholeSaveCode(data);
    area.readOnly = true;
    area.value = code;
    area.onclick = () => area.select();
    if (rooms.length) {
      const label = document.createElement('label');
      const include = document.createElement('input');
      include.type = 'checkbox';
      include.onchange = () => {
        area.value = include.checked ? withNumbers() : code;
        say('');
      };
      label.append(include, ' 同时带上 ' + rooms.length + ' 个房间号（可供观战，请勿公开）');
      body.append(label);
    }
    body.append(area, controls);
    button(controls, original ? '下载可用进度' : '下载进度文件', () =>
      offerFile(area.value, (original ? '部分进度-' : '游戏进度-') + stamp + '.txt'), true);
    button(controls, '复制进度码', () => copyField(area, copied => {
      say(copied ? '进度码已复制。请到目标页面粘贴并预览。' : '已选中进度码，请手动复制或下载文件。');
    }));
    if (http) {
      const link = document.createElement('a');
      link.href = transferAddress('https:');
      link.rel = 'noopener noreferrer';
      link.target = '_blank';
      link.textContent = '已备份，去 HTTPS 新站导入';
      note('请先确认下载或复制成功。', 'transfer-help').append(' ', link);
    }
  }

  function showImport() {
    let revision = 0;
    const preview = document.createElement('p');
    preview.className = 'transfer-summary';
    preview.hidden = true;
    const confirm = button(foot, restore ? '确认恢复' : '确认合并', () => {}, true);
    confirm.hidden = true;

    function invalidate() {
      revision++;
      confirm.hidden = true;
      confirm.onclick = null;
      preview.hidden = true;
      say('');
    }
    const blocked = (data: WholeSaveData) => (restore || data.rogue) && opts.inRaid?.();
    const busy = '正在出勤，请回到基地后再调整远征进度。';
    function review() {
      invalidate();
      try {
        const parsed = restore ? null : parseWholeSaveCode(area.value);
        if (parsed && !parsed.ok) { say(parsed.reason, true); return; }
        const incoming = parsed?.ok ? parsed.data : loadProgressBackup(localStorage);
        if (!incoming) { say('没有可恢复的导入前备份。', true); return; }
        const numbers = restore ? undefined : incoming.roomNumbers;
        const sameChannel = numbers?.channel === appChannel();
        const onlyNumbers = !restore && !hasData(incoming);
        if (onlyNumbers && !sameChannel) {
          say(numbers ? '正式服与测试服房间不互通，请在原服导入房间号。' : '这是空进度码，未写入。', true);
          return;
        }
        if (blocked(incoming)) { say(busy, true); return; }
        const before = readWholeSave(localStorage);
        const backup = localStorage.getItem(WHOLE_SAVE_BACKUP_KEY);
        const after = restore ? incoming : mergeWholeSave(before, incoming);
        const modeHint = restore ? '将恢复到上次导入前，当前进度会另存为备份。'
          : '章节取较好成绩，写入前会备份本机进度。' + (before.rogue && incoming.rogue
            ? '已有基地保留本机装备、委托和当前出勤，同编号兵员只保留一份。' : '');
        const roomHint = !numbers ? '' : sameChannel
          ? '附带 ' + numbers.codes.length + ' 个房间号，只补充缺少的号码，不含原席位。'
          : '正式服与测试服房间不互通，跳过房间号。';
        preview.textContent = (onlyNumbers ? '' : describeProgressChange(before, after) + '\n' + modeHint +
          (opts.standalone ? '请先关闭目标站其他游戏页面。' : '') + '\n') + roomHint;
        preview.hidden = false;
        confirm.hidden = false;
        confirm.onclick = () => {
          try {
            if (blocked(incoming)) { invalidate(); say(busy, true); return; }
            const fresh = readWholeSave(localStorage, before.exportedAt);
            if (JSON.stringify(before) !== JSON.stringify(fresh) || backup !== localStorage.getItem(WHOLE_SAVE_BACKUP_KEY)) {
              invalidate();
              say('本机进度或备份刚刚变动，请重新预览。', true);
              return;
            }
            const result = mergeWholeSaveIntoStorage(localStorage, incoming, Date.now(), restore);
            if (!result.ok) { say(result.reason ?? '进度保存失败，原档已保留。', true); return; }
            invalidate();
            body.replaceChildren(status);
            say((onlyNumbers ? '' : (restore ? '已恢复' : '已合并') + ' · ' + describeIncoming(result.data) + '。请返回游戏核对进度。') +
              (sameChannel ? '房间号见「联机对战 → 我的房间」。原席位请在 HTTP 旧站单独找回。' : ''));
            if (!onlyNumbers) opts.onSaved?.();
            panel.focus({ preventScroll: true });
          } catch { invalidate(); say(storageHint, true); }
        };
        preview.scrollIntoView?.({ block: 'nearest' });
      } catch { say('本机进度无法完整读取，已停止写入。请先尝试导出本机进度并保留原始记录。', true); }
    }
    if (!restore) {
      const picker = document.createElement('input');
      picker.type = 'file';
      picker.accept = '.txt,text/plain';
      picker.hidden = true;
      picker.onchange = () => {
        const file = picker.files?.[0];
        if (!file) return;
        picker.value = '';
        invalidate();
        area.value = '';
        if (file.size > 32 * 1024 * 1024) { say('文件过大，请选择下载的进度文本。', true); return; }
        const current = revision;
        const reader = new FileReader();
        reader.onload = () => {
          if (!mask.isConnected || current !== revision) return;
          area.value = String(reader.result ?? '');
          review();
        };
        reader.onerror = () => { if (current === revision) say('文件读取失败，请重新选择或粘贴进度码。', true); };
        reader.readAsText(file);
      };
      area.oninput = invalidate;
      body.append(area, picker);
      button(controls, '选择进度文件', () => picker.click(), true);
    }
    button(controls, restore ? '重新预览' : '预览进度码', review);
    body.append(controls, preview);
    if (restore) review();
  }

  try {
    if (exporting) showExport();
    else showImport();
  } catch { say(storageHint, true); }
  body.append(status);
}
