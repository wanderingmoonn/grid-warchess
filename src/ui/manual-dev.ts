/**
 * 「开发者模式」规则书（2026-12-19 加，2026-12-29 改成只认 URL 参数）。
 *
 * 规则书里带涂黑内容的册子，`npm run manual` 会多生成一份不涂黑的开发版：
 * `manual-pack-containment.html` → `manual-dev-pack-containment.html`。
 * 带 `?manualdev=1` 或 `?debug` 参数进入时，规则书/百科打开不涂黑的开发版。
 *
 * ── 为什么不放设置开关（2026-12-29 用户）──────────────────────────
 *
 * 「规则书开发者模式就不要搞成一个设置里面的选项了，这样玩家可以轻易绕过遮挡，
 * 还是用类似 debug 这样带参数启动来搞」——设置里的开关谁都能点开，开发版册子里的
 * 涂黑内容（收容物/关卡剧透）就白涂了。改回：**只有地址栏带参数启动才进开发者模式**，
 * 设置里不再有这颗开关，也不在 localStorage 里存偏好（以前存过 `warchess:manual-dev`
 * 的浏览器也不认了，免得残留一份「永远开」的记录）。
 *
 * 这是本机页面级开关，不跟着存档走。
 */

/** 调试入口：只认地址栏参数（`?manualdev=1` 或 `?debug`），没有设置开关。 */
export function manualToolsAvailable(win: Window): boolean {
  const params = new URLSearchParams(win.location.search);
  return params.get('manualdev') === '1' || params.has('debug');
}

/** 现在要不要按开发者模式（不涂黑）显示规则书/百科。 */
export function loadManualDev(win: Window): boolean {
  return manualToolsAvailable(win);
}

/**
 * 开发者模式下该打开哪个文件：`a/b/manual-pack-x.html` → `a/b/manual-dev-pack-x.html`。
 * 没有开发版的册子（本来就不涂黑）原样返回。
 */
export function manualDevFile(file: string): string {
  if (file.includes('/manual-dev-')) return file;
  return file.replace(/manual-/, 'manual-dev-');
}
