import { appChannel } from '../core/channel.ts';
import {
  checkedRoomTransfer, recoverRooms, type RoomMemory,
} from '../storage/room-memory.ts';

const REQUEST = 'warchess:recover-rooms:v1';
const retry = '请回到 HTTP 旧站，在同一浏览器的普通窗口再次点击「找回联机房间」，并允许打开新标签页。';

function control(label: string, onClick: () => void) {
  const el = document.createElement('button');
  el.type = 'button';
  el.className = 'btn btn-primary';
  el.textContent = label;
  el.onclick = onClick;
  return el;
}

function summary(rooms: RoomMemory[]) {
  const players = rooms.filter(room => room.token).length;
  const watchers = rooms.filter(room => room.spectator).length;
  return [rooms.length + ' 个房间', players && players + ' 个原席位', watchers && watchers + ' 个观战',
    rooms.length - players - watchers && (rooms.length - players - watchers) + ' 个仅存房间号'].filter(Boolean).join(' · ');
}

/** 旧站主动打开同渠道新站。只接收这一页送来的专用端口，绝不广播席位或发送给 HTTP。 */
export function offerRoomRecovery(parent: HTMLElement, target: URL, rooms: RoomMemory[]) {
  const box = document.createElement('div');
  box.className = 'transfer-help room-recovery';
  const description = document.createElement('p');
  const status = document.createElement('p');
  status.setAttribute('role', 'status');
  box.append(description);
  parent.append(box);
  if (!rooms.length) {
    description.textContent = '此窗口没有联机记录。请在当初进房的浏览器和用户下打开旧站。';
    return;
  }

  description.textContent = summary(rooms) + '。单独找回房间与原席位，无需再导入章节或远征。';
  target.search = '?rooms=1';
  const button = control('找回联机房间', () => {
    if (window.top !== window || target.protocol !== 'https:' || target.host !== location.host) {
      status.textContent = '请在独立标签页打开旧站。';
      return;
    }
    const child = window.open(target.href, '_blank');
    if (!child) { status.textContent = retry; return; }
    button.disabled = true;
    status.textContent = '请保留本页，转到新站核对房间。';
    const finish = (message: string) => {
      window.removeEventListener('message', ready);
      window.clearInterval(timer);
      button.disabled = false;
      status.textContent = message;
    };
    const ready = (event: MessageEvent) => {
      if (event.source !== child || event.origin !== target.origin ||
          event.data?.kind !== REQUEST || event.data?.channel !== appChannel() || event.ports.length !== 1) return;
      const port = event.ports[0];
      try {
        if (!box.isConnected || Date.now() > until) { finish(retry); return; }
        port.postMessage(rooms);
        finish('请在新站点击「确认找回」。旧站记录会保留。');
      } catch { finish(retry); }
      finally { port.close(); }
    };
    const until = Date.now() + 60000;
    const timer = window.setInterval(() => {
      if (!box.isConnected || child.closed || Date.now() > until) finish(retry);
    }, 500);
    window.addEventListener('message', ready);
  });
  box.append(button, status);
}

/** 新站只发出空的握手请求。数据在端口内一次性接收，确认前不写入任何存储。 */
export function receiveRooms(parent: HTMLElement, source: URL) {
  const status = document.createElement('p');
  status.setAttribute('role', 'status');
  status.textContent = '正在读取旧站房间，请保留旧站页面…';
  parent.append(status);
  if (window.top !== window || !window.opener || typeof MessageChannel === 'undefined') {
    status.textContent = retry;
    return;
  }
  const { port1, port2 } = new MessageChannel();
  const finish = () => {
    window.clearTimeout(timer);
    port1.close();
  };
  const timer = window.setTimeout(() => { finish(); status.textContent = retry; }, 15000);
  port1.onmessageerror = () => { finish(); status.textContent = retry; };
  port1.onmessage = event => {
    finish();
    const rooms = checkedRoomTransfer(event.data);
    if (!rooms) { status.textContent = '房间记录无法识别，未写入。' + retry; return; }
    const codes = document.createElement('p');
    codes.className = 'transfer-summary room-numbers';
    codes.textContent = summary(rooms) + '\n' + rooms.map(room => room.code).join('  ·  ');
    const hint = document.createElement('p');
    hint.textContent = '只在这台设备保存。已有席位优先保留，章节、远征和存档槽不变。回房时由服务器核对席位并读取最新棋局。';
    const save = control('确认找回', () => {
      try {
        const result = recoverRooms(localStorage, rooms);
        if (result.ok) {
          save.remove();
          hint.remove();
          status.textContent = '本机新增或补全 ' + result.added + ' 条记录。' +
            (result.kept.length ? '以下房间保留新站原记录：' + result.kept.join('、') + '。' : '') +
            '\n返回游戏，在「联机对战 → 我的房间」选择房间。仅有房间号时，可以填入号码加入或观战。';
          return;
        }
      } catch { /* 存储可能被禁用，保留预览供重试。 */ }
      status.textContent = '无法保存房间，请检查浏览器的本地存储权限和空间后重试。旧站记录仍在。';
    });
    status.textContent = '';
    parent.prepend(codes, hint, save);
    save.focus({ preventScroll: true });
  };
  try {
    window.opener.postMessage({ kind: REQUEST, channel: appChannel() }, source.origin, [port2]);
    window.opener = null;
  } catch {
    finish();
    status.textContent = retry;
  }
}
