import fs from 'node:fs';
import path from 'node:path';

// 正式服和测试服是两个独立的单写进程。分开预算，两个进程无需跨站读取对方数据。
const GiB = 1024 ** 3;
const MAX_BYTES = (process.env.WARCHESS_CHANNEL === 'beta' ? 1 : 3) * GiB;
const configured = Number(process.env.WARCHESS_ROOM_STORAGE_BYTES);
const limit = Number.isSafeInteger(configured) && configured > 0 ? Math.min(configured, MAX_BYTES) : MAX_BYTES;
const creationLimit = Math.floor(limit * 0.8);
const noSpace = '本站联机存储空间不足，已暂停新建房间。仍可继续、归档或恢复已有房间。';

/** 仅统计棋局、归档和聊天。读盘、移动和回合轮询都不用扫描目录。 */
export function roomCapacity(root, directories) {
  let used;
  function usage() {
    if (used !== undefined) return used;
    let total = 0;
    for (const dir of directories) {
      for (const item of fs.readdirSync(dir, { withFileTypes: true })) {
        if (item.isFile()) total += fs.statSync(path.join(dir, item.name)).size;
      }
    }
    return used = total;
  }

  function canCreate(bytes = 0) {
    if (usage() >= creationLimit || usage() + bytes > creationLimit) return false;
    const disk = fs.statfsSync(root);
    return disk.bavail * disk.bsize >= 2 * GiB + bytes;
  }

  function requireGrowth(change) {
    if (change > 0 && usage() + change > limit) {
      throw Object.assign(new Error('本站联机存储已满，无法保存这次操作。请联系房主清理不再需要的归档。'), {
        status: 422, storageGrowth: change,
      });
    }
  }

  // 同一进程内连续比较、写入和记账。失败时下次从磁盘重算，绝不提前扣名额。
  function write(change, creating, save) {
    if (creating && !canCreate(change)) throw Object.assign(new Error(noSpace), { status: 422 });
    requireGrowth(change);
    try {
      save();
      if (used !== undefined) used += change;
    } catch (err) {
      used = undefined;
      throw err;
    }
  }

  return { canCreate, requireGrowth, write, reset() { used = undefined; } };
}
