// 与游戏共用格式和渠道隔离，但不启动棋局、自动存档、联机或上报。
import './style.css';
import { installBetaStorageIsolation } from './core/beta-storage.ts';
import { isBetaChannel } from './core/channel.ts';
import { openProgressTransfer } from './ui/progress-transfer.ts';

const status = document.getElementById('transfer-status')!;
if (isBetaChannel() && !installBetaStorageIsolation()) {
  status.textContent = '测试服无法访问独立存储。请用原来的普通浏览器窗口打开，保留网站数据。';
} else {
  // 协议被浏览器升级时只显示新站导入页，不把 HTTPS 的空进度误当作旧档。
  openProgressTransfer(location.protocol === 'http:' ? 'export' : 'import', { standalone: true });
  status.hidden = true;
}
