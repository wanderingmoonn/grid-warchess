/**
 * 全局可自定义快捷键管理中心（本机 localStorage 持久化，纯逻辑可离线单测）。
 *
 * 设计要点：
 * 1. 所有快捷键按作用域分三档：`global`（对局与全局）、`camera`（按住平移镜头，仅单键无修饰）、
 *    `replay`（复盘专用，与对局作用域互不冲突）；
 * 2. 兼容真实浏览器 `e.code` 与 jsdom/测试合成事件只有 `e.key` 的场景；
 * 3. `ctrl` 在 macOS 上自动兼容 `Cmd (metaKey)`；
 * 4. 改键实时检测同作用域冲突并支持一键「替换 / 互换 / 撤销 / 单项重置 / 全部恢复默认」。
 */

const STORAGE_KEY = 'warchess:keybindings:v1';

export type ShortcutCategory = 'combat' | 'camera' | 'board' | 'system';

export type ShortcutScope = 'global' | 'camera' | 'replay';

export type ShortcutActionId =
  | 'nextIdle'
  | 'prevIdle'
  | 'centerCamera'
  | 'toggleMinimap'
  | 'undo'
  | 'endTurn'
  | 'panUp'
  | 'panLeft'
  | 'panDown'
  | 'panRight'
  | 'focusBoard'
  | 'focusPanel'
  | 'newMatch'
  | 'openManual'
  | 'replayToggle'
  | 'replayPrev'
  | 'replayNext';

export interface KeyBinding {
  /** 标准物理/功能键码，例如 `KeyC`、`Tab`、`Space`、`F1`、`ArrowLeft` */
  code: string;
  ctrl?: boolean;
  alt?: boolean;
  shift?: boolean;
}

export interface ShortcutDef {
  readonly id: ShortcutActionId;
  readonly category: ShortcutCategory;
  readonly scope: ShortcutScope;
  readonly label: string;
  readonly desc: string;
  /** `null` 表示默认未绑定（用户按需自行设定，如普通对局结束回合） */
  readonly defaultBinding: KeyBinding | null;
  /** 是否要求单键无修饰（镜头持续平移键，需要可靠配合 keyup 释放） */
  readonly singleKeyOnly?: boolean;
}

export const SHORTCUT_CATEGORIES: ReadonlyArray<{ readonly id: ShortcutCategory; readonly label: string }> = [
  { id: 'combat', label: '战场指挥' },
  { id: 'camera', label: '镜头平移' },
  { id: 'board', label: '键盘选格' },
  { id: 'system', label: '对局与复盘' },
];

export const SHORTCUT_DEFS: readonly ShortcutDef[] = [
  // ── 战场指挥 ──
  {
    id: 'nextIdle',
    category: 'combat',
    scope: 'global',
    label: '下一名待命单位',
    desc: '在当前可行动部队之间依次轮巡定位',
    defaultBinding: { code: 'Tab' },
  },
  {
    id: 'prevIdle',
    category: 'combat',
    scope: 'global',
    label: '上一名待命单位',
    desc: '反向切换回上一名待命部队',
    defaultBinding: { code: 'Tab', shift: true },
  },
  {
    id: 'centerCamera',
    category: 'combat',
    scope: 'global',
    label: '镜头居中',
    desc: '把视口平滑拉回当前选中单位或己方主城',
    defaultBinding: { code: 'KeyC' },
  },
  {
    id: 'toggleMinimap',
    category: 'combat',
    scope: 'global',
    label: '战术小地图',
    desc: '展开或收起棋盘角落的战术缩略图',
    defaultBinding: { code: 'KeyM' },
  },
  {
    id: 'undo',
    category: 'combat',
    scope: 'global',
    label: '撤回上一步',
    desc: '撤销本回合最近一次行动（本地对局可用）',
    defaultBinding: { code: 'KeyZ', ctrl: true },
  },
  {
    id: 'endTurn',
    category: 'combat',
    scope: 'global',
    label: '结束当前回合',
    desc: '默认未绑定以防误触；绑定后可一键交出本回合',
    defaultBinding: null,
  },

  // ── 镜头平移 ──
  {
    id: 'panUp',
    category: 'camera',
    scope: 'camera',
    label: '镜头上移',
    desc: '大地图或放大棋盘时按住向上平移视角',
    defaultBinding: { code: 'KeyW' },
    singleKeyOnly: true,
  },
  {
    id: 'panLeft',
    category: 'camera',
    scope: 'camera',
    label: '镜头左移',
    desc: '大地图或放大棋盘时按住向左平移视角',
    defaultBinding: { code: 'KeyA' },
    singleKeyOnly: true,
  },
  {
    id: 'panDown',
    category: 'camera',
    scope: 'camera',
    label: '镜头下移',
    desc: '大地图或放大棋盘时按住向下平移视角',
    defaultBinding: { code: 'KeyS' },
    singleKeyOnly: true,
  },
  {
    id: 'panRight',
    category: 'camera',
    scope: 'camera',
    label: '镜头右移',
    desc: '大地图或放大棋盘时按住向右平移视角',
    defaultBinding: { code: 'KeyD' },
    singleKeyOnly: true,
  },

  // ── 棋盘键盘选格 ──
  {
    id: 'focusBoard',
    category: 'board',
    scope: 'global',
    label: '定位棋盘选格',
    desc: '唤出棋盘键盘光标，配合方向键逐格移动、回车确认',
    defaultBinding: { code: 'KeyG' },
  },
  {
    id: 'focusPanel',
    category: 'board',
    scope: 'global',
    label: '聚焦右侧操作区',
    desc: '将键盘焦点快速切至右侧指令按钮区',
    defaultBinding: { code: 'KeyP' },
  },

  // ── 对局与复盘 ──
  {
    id: 'newMatch',
    category: 'system',
    scope: 'global',
    label: '打开新对局',
    desc: '直接呼出新对局配置面板',
    defaultBinding: { code: 'KeyN', alt: true },
  },
  {
    id: 'openManual',
    category: 'system',
    scope: 'global',
    label: '百科与规则书',
    desc: '随时打开或关闭兵种、地形与机制百科',
    defaultBinding: { code: 'F1' },
  },
  {
    id: 'replayToggle',
    category: 'system',
    scope: 'replay',
    label: '复盘播放 / 暂停',
    desc: '仅在战报复盘模式生效',
    defaultBinding: { code: 'Space' },
  },
  {
    id: 'replayPrev',
    category: 'system',
    scope: 'replay',
    label: '复盘上一步',
    desc: '仅在战报复盘模式生效',
    defaultBinding: { code: 'ArrowLeft' },
  },
  {
    id: 'replayNext',
    category: 'system',
    scope: 'replay',
    label: '复盘下一步',
    desc: '仅在战报复盘模式生效',
    defaultBinding: { code: 'ArrowRight' },
  },
];

const DEF_MAP = new Map<ShortcutActionId, ShortcutDef>(SHORTCUT_DEFS.map((d) => [d.id, d]));

export function shortcutDefOf(id: ShortcutActionId): ShortcutDef {
  return DEF_MAP.get(id)!;
}

/* ── 键码规范化与展示 ───────────────────────────────────────────── */

const MODIFIER_CODES = new Set([
  'ControlLeft',
  'ControlRight',
  'ShiftLeft',
  'ShiftRight',
  'AltLeft',
  'AltRight',
  'MetaLeft',
  'MetaRight',
]);

const MODIFIER_KEYS = new Set(['Control', 'Shift', 'Alt', 'Meta', 'OS', 'AltGraph']);

const KEY_TO_CODE: Record<string, string> = {
  ' ': 'Space',
  spacebar: 'Space',
  space: 'Space',
  tab: 'Tab',
  enter: 'Enter',
  escape: 'Escape',
  esc: 'Escape',
  backspace: 'Backspace',
  delete: 'Delete',
  arrowup: 'ArrowUp',
  arrowdown: 'ArrowDown',
  arrowleft: 'ArrowLeft',
  arrowright: 'ArrowRight',
  home: 'Home',
  end: 'End',
  pageup: 'PageUp',
  pagedown: 'PageDown',
  insert: 'Insert',
  '-': 'Minus',
  '_': 'Minus',
  '=': 'Equal',
  '+': 'Equal',
  '[': 'BracketLeft',
  '{': 'BracketLeft',
  ']': 'BracketRight',
  '}': 'BracketRight',
  '\\': 'Backslash',
  '|': 'Backslash',
  ';': 'Semicolon',
  ':': 'Semicolon',
  "'": 'Quote',
  '"': 'Quote',
  ',': 'Comma',
  '<': 'Comma',
  '.': 'Period',
  '>': 'Period',
  '/': 'Slash',
  '?': 'Slash',
  '`': 'Backquote',
  '~': 'Backquote',
};

const CODE_DISPLAY: Record<string, string> = {
  Space: 'Space',
  Tab: 'Tab',
  Enter: 'Enter',
  Escape: 'Esc',
  Backspace: 'Backspace',
  Delete: 'Del',
  ArrowUp: '↑',
  ArrowDown: '↓',
  ArrowLeft: '←',
  ArrowRight: '→',
  Home: 'Home',
  End: 'End',
  PageUp: 'PgUp',
  PageDown: 'PgDn',
  Insert: 'Ins',
  Minus: '-',
  Equal: '=',
  BracketLeft: '[',
  BracketRight: ']',
  Backslash: '\\',
  Semicolon: ';',
  Quote: "'",
  Comma: ',',
  Period: '.',
  Slash: '/',
  Backquote: '`',
  NumpadAdd: 'Num+',
  NumpadSubtract: 'Num-',
  NumpadMultiply: 'Num*',
  NumpadDivide: 'Num/',
  NumpadDecimal: 'Num.',
  NumpadEnter: 'NumEnter',
};

export function isModifierOnlyEvent(e: Pick<KeyboardEvent, 'code' | 'key'>): boolean {
  if (e.code && MODIFIER_CODES.has(e.code)) return true;
  if (e.key && MODIFIER_KEYS.has(e.key)) return true;
  return false;
}

/** 把 `KeyboardEvent`（含仅传 `key` 的测试合成事件）归一到标准 `code`。 */
export function normalizeEventCode(e: Pick<KeyboardEvent, 'code' | 'key'>): string | null {
  const rawCode = typeof e.code === 'string' ? e.code.trim() : '';
  if (rawCode && !MODIFIER_CODES.has(rawCode) && rawCode !== 'Unidentified') {
    return rawCode;
  }
  const rawKey = typeof e.key === 'string' ? e.key : '';
  if (!rawKey || MODIFIER_KEYS.has(rawKey) || rawKey === 'Unidentified' || rawKey === 'Process' || rawKey === 'Dead') {
    return null;
  }
  if (/^[a-zA-Z]$/.test(rawKey)) return `Key${rawKey.toUpperCase()}`;
  if (/^[0-9]$/.test(rawKey)) return `Digit${rawKey}`;
  if (/^F([1-9]|1[0-2])$/i.test(rawKey)) return rawKey.toUpperCase();
  const mapped = KEY_TO_CODE[rawKey.toLowerCase()];
  return mapped ?? null;
}

export function normalizeBinding(b: KeyBinding | null | undefined): KeyBinding | null {
  if (!b || typeof b.code !== 'string' || !b.code.trim()) return null;
  const code = b.code.trim();
  const out: KeyBinding = { code };
  if (b.ctrl) out.ctrl = true;
  if (b.alt) out.alt = true;
  if (b.shift) out.shift = true;
  return out;
}

export function bindingsEqual(a: KeyBinding | null | undefined, b: KeyBinding | null | undefined): boolean {
  const na = normalizeBinding(a);
  const nb = normalizeBinding(b);
  if (!na && !nb) return true;
  if (!na || !nb) return false;
  return (
    na.code === nb.code &&
    Boolean(na.ctrl) === Boolean(nb.ctrl) &&
    Boolean(na.alt) === Boolean(nb.alt) &&
    Boolean(na.shift) === Boolean(nb.shift)
  );
}

/** 从一次按键事件构造可保存的 `KeyBinding`；遇到系统保留键时返回中文提示原因。 */
export function bindingFromKeyboardEvent(
  e: Pick<KeyboardEvent, 'code' | 'key' | 'ctrlKey' | 'metaKey' | 'altKey' | 'shiftKey'>,
  def?: ShortcutDef,
): { ok: true; binding: KeyBinding } | { ok: false; reason: string } {
  const code = normalizeEventCode(e);
  if (!code) return { ok: false, reason: '请按下字母、数字、方向键或功能键' };
  const ctrl = Boolean(e.ctrlKey || e.metaKey);
  const alt = Boolean(e.altKey);
  const shift = Boolean(e.shiftKey);

  if (code === 'Escape' && !ctrl && !alt && !shift) {
    return { ok: false, reason: 'Esc 固定用于关闭弹窗与取消操作' };
  }
  if (code === 'Enter' && !ctrl && !alt && !shift) {
    return { ok: false, reason: '单独 Enter 用于按钮与选格确认，请搭配 Ctrl / Alt / Shift 或改用其他键' };
  }
  if (def?.singleKeyOnly && (ctrl || alt || shift)) {
    return { ok: false, reason: '镜头平移需按住生效，请设置不带 Ctrl / Alt / Shift 的单键' };
  }
  return {
    ok: true,
    binding: normalizeBinding({ code, ctrl, alt, shift })!,
  };
}

/** 拆分成独立键帽文字数组（用于渲染 `<kbd>` 组），如 `['Ctrl', 'Z']`、`['Alt', 'N']`。 */
export function formatBindingParts(b: KeyBinding | null | undefined): string[] {
  const nb = normalizeBinding(b);
  if (!nb) return [];
  const parts: string[] = [];
  if (nb.ctrl) parts.push('Ctrl');
  if (nb.alt) parts.push('Alt');
  if (nb.shift) parts.push('Shift');
  let keyLabel = CODE_DISPLAY[nb.code];
  if (!keyLabel) {
    if (nb.code.startsWith('Key') && nb.code.length === 4) keyLabel = nb.code.slice(3);
    else if (nb.code.startsWith('Digit') && nb.code.length === 6) keyLabel = nb.code.slice(5);
    else if (nb.code.startsWith('Numpad') && nb.code.length === 7) keyLabel = `Num${nb.code.slice(6)}`;
    else keyLabel = nb.code;
  }
  parts.push(keyLabel);
  return parts;
}

export function formatBindingText(b: KeyBinding | null | undefined, emptyLabel = '未绑定'): string {
  const parts = formatBindingParts(b);
  return parts.length ? parts.join(' + ') : emptyLabel;
}

export function formatShortcut(id: ShortcutActionId, emptyLabel = '未绑定'): string {
  return formatBindingText(getKeybinding(id), emptyLabel);
}

/* ── 存储、订阅与冲突处理 ───────────────────────────────────────── */

type OverridesMap = Partial<Record<ShortcutActionId, KeyBinding | null>>;

let overrides: OverridesMap = loadOverrides();
const listeners = new Set<() => void>();
let recordingActive = false;

function loadOverrides(): OverridesMap {
  try {
    if (typeof localStorage === 'undefined') return {};
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return {};
    const parsed: unknown = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return {};
    const out: OverridesMap = {};
    for (const def of SHORTCUT_DEFS) {
      if (!Object.prototype.hasOwnProperty.call(parsed, def.id)) continue;
      const val = (parsed as Record<string, unknown>)[def.id];
      if (val === null) {
        out[def.id] = null;
      } else if (val && typeof val === 'object') {
        const rec = val as Record<string, unknown>;
        if (typeof rec.code === 'string' && rec.code.trim()) {
          const norm = normalizeBinding({
            code: rec.code,
            ctrl: Boolean(rec.ctrl),
            alt: Boolean(rec.alt),
            shift: Boolean(rec.shift),
          });
          if (norm && !(def.singleKeyOnly && (norm.ctrl || norm.alt || norm.shift))) {
            out[def.id] = norm;
          }
        }
      }
    }
    return out;
  } catch {
    return {};
  }
}

function saveOverrides(): void {
  try {
    if (typeof localStorage === 'undefined') return;
    if (Object.keys(overrides).length === 0) localStorage.removeItem(STORAGE_KEY);
    else localStorage.setItem(STORAGE_KEY, JSON.stringify(overrides));
  } catch {
    // 隐私模式忽略
  }
}

function emit(): void {
  for (const fn of listeners) fn();
}

export function subscribeKeybindings(fn: () => void): () => void {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

export function setKeybindingRecording(active: boolean): void {
  recordingActive = active;
}

export function isRecordingKeybinding(): boolean {
  return recordingActive;
}

export function getKeybinding(id: ShortcutActionId): KeyBinding | null {
  if (Object.prototype.hasOwnProperty.call(overrides, id)) {
    return overrides[id] ?? null;
  }
  return shortcutDefOf(id).defaultBinding;
}

export function isKeybindingCustomized(id: ShortcutActionId): boolean {
  return !bindingsEqual(getKeybinding(id), shortcutDefOf(id).defaultBinding);
}

export function customizedKeybindingCount(): number {
  let n = 0;
  for (const def of SHORTCUT_DEFS) {
    if (isKeybindingCustomized(def.id)) n += 1;
  }
  return n;
}

function scopesOverlap(a: ShortcutScope, b: ShortcutScope): boolean {
  if (a === 'replay' || b === 'replay') return a === b;
  return true;
}

/** 查找与 `(id, binding)` 在重叠作用域内冲突的另一项快捷键。 */
export function findShortcutConflict(id: ShortcutActionId, binding: KeyBinding | null): ShortcutActionId | null {
  const norm = normalizeBinding(binding);
  if (!norm) return null;
  const targetDef = shortcutDefOf(id);
  for (const other of SHORTCUT_DEFS) {
    if (other.id === id) continue;
    if (!scopesOverlap(targetDef.scope, other.scope)) continue;
    if (bindingsEqual(getKeybinding(other.id), norm)) return other.id;
  }
  return null;
}

export interface SetKeybindingResult {
  prev: KeyBinding | null;
  next: KeyBinding | null;
  /** 若与另一项冲突，返回被清空的原冲突项 ID 及它原来的绑定（便于一键「互换」或「撤销」） */
  clearedConflict?: { id: ShortcutActionId; prev: KeyBinding | null };
}

function writeSlot(id: ShortcutActionId, binding: KeyBinding | null): void {
  const norm = normalizeBinding(binding);
  const def = shortcutDefOf(id);
  if (bindingsEqual(norm, def.defaultBinding)) {
    delete overrides[id];
  } else {
    overrides[id] = norm;
  }
}

/** 修改某项快捷键；若同作用域内存在冲突则自动清空原冲突项并返回记录供 UI 提示或互换。 */
export function setKeybinding(id: ShortcutActionId, binding: KeyBinding | null): SetKeybindingResult {
  const prev = getKeybinding(id);
  const next = normalizeBinding(binding);
  const conflictId = findShortcutConflict(id, next);
  let clearedConflict: SetKeybindingResult['clearedConflict'];
  if (conflictId) {
    clearedConflict = { id: conflictId, prev: getKeybinding(conflictId) };
    writeSlot(conflictId, null);
  }
  writeSlot(id, next);
  saveOverrides();
  emit();
  return { prev, next, clearedConflict };
}

/** 将两项快捷键的按键直接互换（常用于解决冲突时的「一键互换」）。 */
export function swapKeybindings(a: ShortcutActionId, b: ShortcutActionId, bindingA: KeyBinding | null, bindingB: KeyBinding | null): void {
  writeSlot(a, bindingA);
  writeSlot(b, bindingB);
  saveOverrides();
  emit();
}

export function resetKeybinding(id: ShortcutActionId): SetKeybindingResult {
  return setKeybinding(id, shortcutDefOf(id).defaultBinding);
}

export function resetAllKeybindings(): void {
  overrides = {};
  saveOverrides();
  emit();
}

/** 从 localStorage 重新加载（主要用于测试或重置场景）。 */
export function reloadKeybindings(): void {
  overrides = loadOverrides();
  emit();
}

/* ── 运行时按键匹配 ─────────────────────────────────────────────── */

/** 检查一次 `KeyboardEvent` 是否精确命中指定动作的当前快捷键。 */
export function matchesShortcut(
  e: Pick<KeyboardEvent, 'code' | 'key' | 'ctrlKey' | 'metaKey' | 'altKey' | 'shiftKey'>,
  id: ShortcutActionId,
): boolean {
  if (recordingActive) return false;
  const binding = getKeybinding(id);
  if (!binding) return false;
  const ctrl = Boolean(e.ctrlKey || e.metaKey);
  if (ctrl !== Boolean(binding.ctrl)) return false;
  if (Boolean(e.altKey) !== Boolean(binding.alt)) return false;
  if (Boolean(e.shiftKey) !== Boolean(binding.shift)) return false;
  const code = normalizeEventCode(e);
  return code !== null && code === binding.code;
}

/** 当前四个镜头平移方向对应的物理键码集合（供 `board-scroll-controls.ts` 按住平滑移动读取）。 */
export function getCameraPanCodes(): {
  up: string | null;
  left: string | null;
  down: string | null;
  right: string | null;
} {
  return {
    up: getKeybinding('panUp')?.code ?? null,
    left: getKeybinding('panLeft')?.code ?? null,
    down: getKeybinding('panDown')?.code ?? null,
    right: getKeybinding('panRight')?.code ?? null,
  };
}
