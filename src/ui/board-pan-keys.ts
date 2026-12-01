/**
 * 按键该不该由棋盘接管。
 *
 * 输入框、搜索框、输入法组字、弹窗打开时一律还回去：那里 W/A/S/D 是文字，
 * 不是移动镜头。切出窗口（blur）也要停，否则切回来地图还在自己走。
 */
export function panKeysAllowed(e: KeyboardEvent): boolean {
  if (e.isComposing || e.keyCode === 229) return false;
  if (e.ctrlKey || e.metaKey || e.altKey) return false;
  const t = e.target as HTMLElement | null;
  if (
    t &&
    (t instanceof HTMLInputElement ||
      t instanceof HTMLTextAreaElement ||
      t instanceof HTMLSelectElement ||
      t.isContentEditable)
  ) {
    return false;
  }
  if (document.querySelector('.modal-mask')) return false;
  return true;
}
