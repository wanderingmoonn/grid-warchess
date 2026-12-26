import type { GameState } from '../core/types.ts';

// 基线独立于可变的游戏对象。每个顶层字段分别编码，移动一名单位不会重传地形、兵种表等。
export type ViewParts = Map<string, string>;
export type ViewChanges = Record<string, [prefix: number, suffix: number, insert: string] | null>;

export function viewParts(state: GameState): ViewParts {
  const parts: ViewParts = new Map();
  for (const [key, value] of Object.entries(state)) {
    const text = JSON.stringify(value);
    if (text !== undefined) parts.set(key, text);
  }
  return parts;
}

export function diffView(before: ViewParts, after: ViewParts): ViewChanges {
  const changes: ViewChanges = Object.create(null);
  for (const key of before.keys()) if (!after.has(key)) changes[key] = null;
  for (const [key, text] of after) {
    const prev = before.get(key) ?? '';
    if (prev === text) continue;
    const len = Math.min(prev.length, text.length);
    let start = 0;
    let end = 0;
    while (start < len && prev[start] === text[start]) start++;
    while (end < len - start && prev[prev.length - end - 1] === text[text.length - end - 1]) end++;
    changes[key] = [start, end, text.slice(start, text.length - end)];
  }
  return changes;
}

export function restoreView(before: ViewParts, changes: ViewChanges): GameState {
  const parts = new Map(before);
  for (const [key, edit] of Object.entries(changes)) {
    if (!edit) {
      parts.delete(key);
      continue;
    }
    const [start, end, insert] = edit;
    const prev = before.get(key) ?? '';
    if (start < 0 || end < 0 || start + end > prev.length) throw new Error('房间视野版本不匹配');
    parts.set(key, prev.slice(0, start) + insert + prev.slice(prev.length - end));
  }
  return Object.fromEntries(Array.from(parts, ([key, text]) => [key, JSON.parse(text)])) as GameState;
}
