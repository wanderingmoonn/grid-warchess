import { appChannel, type AppChannel } from '../core/channel.ts';

// 独立的房主恢复码，只在专用面板和 POST 请求体内使用。房间邀请与存档不含它。
export function newRecoveryCode(code: string): string {
  const bytes = globalThis.crypto.getRandomValues(new Uint8Array(24));
  const secret = Array.from(bytes, b => b.toString(16).padStart(2, '0')).join('').toUpperCase();
  return 'WCH1.' + appChannel().toUpperCase() + '.' + code + '.' + secret;
}

export function parseRecoveryCode(input: unknown): { channel: AppChannel; code: string; value: string } | null {
  if (typeof input !== 'string' || input.length > 128) return null;
  const value = input.trim().toUpperCase();
  const parts = /^WCH1\.(PROD|BETA)\.([A-Z0-9]{4,12})\.[A-F0-9]{48}$/.exec(value);
  return parts ? { channel: parts[1] === 'PROD' ? 'prod' : 'beta', code: parts[2]!, value } : null;
}
