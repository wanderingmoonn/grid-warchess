/** 本机记录偏好与上传许可分别保存。 */
const RECORD_PREF_KEY = 'warchess.setup.record';

export function loadRecordPref(): boolean | null {
  try {
    const raw = localStorage.getItem(RECORD_PREF_KEY);
    return raw === null ? null : raw === '1';
  } catch {
    return null;
  }
}

export function saveRecordPref(on: boolean): void {
  try {
    localStorage.setItem(RECORD_PREF_KEY, on ? '1' : '0');
  } catch {
    // 隐私模式写不进去：这一次有效，下次回到上一局 config 的值
  }
}
