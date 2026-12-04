/**
 * 邀请链接：**只带房间码**。
 *
 * 三条规矩都在这里，别在调用点再拼一次：
 *   · 必须基于当前地址（`location.href`）——分享站是靠 URL 上的 `?sharecode=…`
 *     才放行的，拼一个干净的 origin+path 会让对方直接 403；
 *   · `room` 填当前房间码；
 *   · **绝不带席位令牌**（`s` / `t`）。2026-11-19 之前这里附带过，
 *     房主把选卡邀请发给客人后，客人拿着同一个令牌坐进了同一席——
 *     两端都执 A，B 仍为空。旧链接的回座参数仍由入房逻辑识别，但不再用于认证。
 */
export function inviteLink(code: string, href: string): string {
  const url = new URL(href);
  url.searchParams.set('room', code);
  url.searchParams.delete('s');
  url.searchParams.delete('t');
  return url.toString();
}
