/**
 * localStorage 只保证单键写入。导入先抓原文，每次写完核对，失败回退本次已写的键。
 * 先写备份，最后替换原档。回退时优先释放本次额外占用的空间。
 */
export function writeImport(storage: Storage, changes: ReadonlyMap<string, string | null>): boolean {
  const before = new Map<string, string | null>();
  const written: string[] = [];
  try {
    for (const key of changes.keys()) before.set(key, storage.getItem(key));
    for (const [key, next] of changes) {
      if (before.get(key) === next) continue;
      if (next === null) storage.removeItem(key);
      else storage.setItem(key, next);
      written.push(key);
      if (storage.getItem(key) !== next) throw new Error('存储写入未生效');
    }
    return true;
  } catch {
    const growth = (k: string) => (changes.get(k)?.length ?? 0) - (before.get(k)?.length ?? 0);
    for (const key of written.sort((a, b) => growth(b) - growth(a))) {
      try {
        const old = before.get(key);
        if (old == null) storage.removeItem(key);
        else storage.setItem(key, old);
      } catch { /* 继续恢复其余键。 */ }
    }
    return false;
  }
}
