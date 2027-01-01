import fs from 'node:fs';
import path from 'node:path';

const DAY = 86_400_000;
export const ARCHIVE_IDLE_MS = 30 * DAY;
const WARNING_MS = 60 * DAY;
export const KEEP_MS = 90 * DAY;

// 只在首次启用这一规则时建立保护起点。独立于程序目录、发版号和进程启动时间。
// 缺失时重新给足保护期。内容异常时禁止定时归档和删除，仍可由房主手动管理。
export function startProtection(root) {
  const file = path.join(root, 'room-protection-v1.json');
  try {
    if (!fs.existsSync(file)) {
      const startedAt = Date.now();
      fs.writeFileSync(file, JSON.stringify({ version: 1, startedAt }), { flag: 'wx', mode: 0o600, flush: true });
    }
    if (!fs.lstatSync(file).isFile()) throw new Error();
    const { version, startedAt } = JSON.parse(fs.readFileSync(file, 'utf8'));
    if (version !== 1 || !Number.isSafeInteger(startedAt) || startedAt <= 0) throw new Error();
    return startedAt;
  } catch {
    console.warn('[sweep] 保护期记录不可用，已暂停定时归档和清理');
    return null;
  }
}

// 归档时将原件的文件时间设为归档时间，归档期间换凭证必须原样保留这个时间。
// 更新前就已归档的文件没有可信的归档时间，额外留出完整的闲置期。
export function archiveWindow(since, stamp, now) {
  if (!since || since > now || !Number.isFinite(stamp) || stamp <= 0 || stamp > now) return null;
  const base = stamp < since ? since + ARCHIVE_IDLE_MS : Math.ceil(stamp);
  const expiresAt = base + KEEP_MS;
  return { expiresAt, warningAt: base + WARNING_MS, serverNow: now };
}
