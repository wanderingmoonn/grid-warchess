/**
 * 「开发者模式」规则书（2026-12-19，用户要求）。
 *
 * 用户原话：「还可以做一个"开发者模式"，我从这个模式进入之后看到的就是正常的
 * 规则书，我就能调整里面写的内容。」
 *
 * 规则书里带涂黑内容的册子，`npm run manual` 会多生成一份不涂黑的开发版：
 * `manual-pack-containment.html` → `manual-dev-pack-containment.html`。
 * 带 ?manualdev=1 或 ?debug 参数进入后，可以在设置里开关「开发者模式」。
 *
 * 只是一条本机偏好（存 localStorage），不跟着存档走——它跟"这个玩家坐在哪里看图"
 * 一样，不是游戏规则。
 */

const MANUAL_DEV_KEY = 'warchess:manual-dev';

/**
 * 调试入口只影响当前页面。曾调过规则书的浏览器下次正常打开也按通关记录显示。
 *
 * 2026-12-29 用户定：**观测永久开**（见 main.ts 里 examActionsWanted 的说明）。
 * 规则书这条也一样：不再要求 `?debug` / `?manualdev=1`，开关一直在设置里。
 * 但它只是「能打开开发版」这个入口，真的看不看开发版仍由本机偏好
 * `manualDev`（localStorage）决定，默认关。
 */
export function manualToolsAvailable(_win: Window): boolean {
  return true;
}

export function loadManualDev(win: Window): boolean {
  try {
    if (!manualToolsAvailable(win)) return false;
    return win.localStorage.getItem(MANUAL_DEV_KEY) === '1';
  } catch {
    return false;
  }
}

export function saveManualDev(win: Window, on: boolean): void {
  try {
    win.localStorage.setItem(MANUAL_DEV_KEY, on ? '1' : '0');
  } catch {
    // 存不了就只生效这一次会话
  }
}

/**
 * 开发者模式下该打开哪个文件：`a/b/manual-pack-x.html` → `a/b/manual-dev-pack-x.html`。
 * 没有开发版的册子（本来就不涂黑）原样返回。
 */
export function manualDevFile(file: string): string {
  if (file.includes('/manual-dev-')) return file;
  return file.replace(/manual-/, 'manual-dev-');
}
