/** 首尾循环只在当前图层内生效。子弹窗自己处理键盘，保留浏览器正常的 Tab 顺序。 */
export function cycleDialogTab(layer: HTMLElement, event: KeyboardEvent): void {
  if (event.key !== 'Tab' || event.ctrlKey || event.metaKey || event.altKey || event.defaultPrevented) return;
  const doc = layer.ownerDocument;
  const controls = [...layer.querySelectorAll<HTMLElement>('button, a[href], input, textarea, select, [tabindex]')]
    .filter(el => {
      if (el.tabIndex < 0 || el.matches(':disabled') || el.closest('[hidden],[inert]')) return false;
      const style = doc.defaultView?.getComputedStyle(el);
      return style?.display !== 'none' && style?.visibility !== 'hidden';
    });
  if (!controls.length) return;
  const first = controls[0]!, last = controls[controls.length - 1]!;
  if (doc.activeElement === (event.shiftKey ? first : last) || !layer.contains(doc.activeElement)) {
    event.preventDefault();
    (event.shiftKey ? last : first).focus();
  }
}
