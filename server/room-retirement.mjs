import fs from 'node:fs';
import path from 'node:path';

// 仅记录作废的房号，旧邀请不能被分给新房。每个六位号只占一行，不保存棋局、聊天或凭证。
export function roomRetirement(dir, live, archive, chat) {
  const list = path.join(dir, 'retired.txt');
  const pending = code => path.join(dir, code + '.disbanding');
  const stat = file => fs.lstatSync(file, { throwIfNoEntry: false });
  const retired = new Set();
  if (stat(list)) {
    if (!stat(list).isFile()) throw new Error('房号记录异常');
    for (const code of fs.readFileSync(list, 'ascii').split('\n')) {
      if (/^[A-Z0-9]{4,12}$/.test(code)) retired.add(code);
    }
  }

  function finish(code) {
    const file = chat(code);
    const log = stat(file);
    if (log && !log.isFile()) throw new Error('聊天文件异常');
    if (log) fs.unlinkSync(file);
    fs.unlinkSync(pending(code));
  }

  // 处理手动解散或到期清理的中断记录。写入作废名单之前中断就恢复原件，之后才清掉聊天和棋局。
  for (const name of fs.readdirSync(dir)) {
    const code = /^([A-Z0-9]{4,12})\.disbanding$/.exec(name)?.[1];
    if (!code || stat(live(code)) || stat(archive(code))) continue;
    try {
      if (!stat(pending(code))?.isFile()) continue;
      const record = JSON.parse(fs.readFileSync(pending(code), 'utf8'));
      if (record.code !== code || record.protocol !== 2) continue;
      if (retired.has(code)) finish(code);
      else fs.renameSync(pending(code), archive(code));
    } catch { console.warn('[rooms] 解散中断记录待核对'); }
  }

  function disband(code) {
    const file = archive(code);
    const log = stat(chat(code));
    if (stat(live(code)) || stat(pending(code)) || !stat(file)?.isFile() ||
        (log && !log.isFile()) || retired.has(code)) throw new Error('归档文件冲突');
    fs.renameSync(file, pending(code));
    try {
      fs.appendFileSync(list, code + '\n', { mode: 0o600, flush: true });
    } catch (err) {
      fs.renameSync(pending(code), file);
      throw err;
    }
    retired.add(code);
    try { finish(code); }
    catch { console.warn('[rooms] 已解散，重启时继续释放空间'); }
  }
  return {
    disband, retired: code => retired.has(code),
    reserved: code => retired.has(code) || !!stat(pending(code)),
  };
}
