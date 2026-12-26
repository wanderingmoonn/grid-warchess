import { BUILD_VERSION } from '../core/build-info.ts';
import { sendDiagnostic } from '../net/local-cloud.ts';
import { toast } from './toast.ts';

const DIAGNOSTIC_KEY = 'warchess.diagnostics.optin:v1';
export type DiagnosticEvent = 'ai-empty' | 'ai-stalled';
let lastFailure = 0;

export function diagnosticOptIn(): boolean {
  try { return localStorage.getItem(DIAGNOSTIC_KEY) === '1'; }
  catch { return false; }
}

export function setDiagnosticOptIn(enabled: boolean): boolean {
  try {
    if (enabled) localStorage.setItem(DIAGNOSTIC_KEY, '1');
    else localStorage.removeItem(DIAGNOSTIC_KEY);
    return diagnosticOptIn() === enabled;
  } catch { return false; }
}

/** 只接收故障类别。不接收自由文本、棋局、用户标识或调试日志。 */
export async function autoReport(event: DiagnosticEvent): Promise<void> {
  if (!diagnosticOptIn() || (event !== 'ai-empty' && event !== 'ai-stalled')) return;
  const ok = await sendDiagnostic(BUILD_VERSION, event);
  if (!ok && Date.now() - lastFailure > 60_000) {
    lastFailure = Date.now();
    toast('本次诊断未发送成功，未上传棋局。可在设置中查看或关闭自动诊断。');
  }
}
