import { randomUUID } from 'node:crypto';
import { diffView, viewParts } from '../src/net/room-delta.ts';

// 只缓存服务端已按本席视野裁剪过的字段。缓存未命中、重启、换手时直接返回完整快照。
const bases = new Map();
const maxChars = 8 * 1024 * 1024;
let chars = 0;

export function dropViewBase(code) {
  const base = bases.get(code);
  if (!base) return false;
  chars -= base.size;
  return bases.delete(code);
}

// 视野缓存丢弃后，下一次操作自动返回本席完整快照。
export function sweepViewBases(ttlMs) {
  if (!Number.isFinite(ttlMs) || ttlMs <= 0) return 0;
  const cutoff = Date.now() - ttlMs;
  let removed = 0;
  for (const [code, base] of bases) {
    if (base.lastUsed < cutoff && dropViewBase(code)) removed++;
  }
  return removed;
}

export function attachViewBase(data, seat, requestedBase) {
  if (!seat || data.current !== seat || data.state.winner || data.state.w * data.state.h < 256) return data;
  const parts = viewParts(data.state);
  let size = 0;
  for (const text of parts.values()) size += text.length;
  if (size > maxChars) return data;
  const prev = bases.get(data.code);
  if (prev) dropViewBase(data.code);
  while (chars + size > maxChars || bases.size >= 32) {
    dropViewBase(bases.keys().next().value);
  }
  chars += size;
  const viewId = randomUUID();
  bases.set(data.code, { parts, size, seat, revision: data.revision, viewId, lastUsed: Date.now() });
  if (prev && prev.seat === seat && prev.viewId === requestedBase && prev.revision + 1 === data.revision) {
    const { state, ...head } = data;
    return { ...head, viewId, base: requestedBase, changes: diffView(prev.parts, parts) };
  }
  return { ...data, viewId };
}
