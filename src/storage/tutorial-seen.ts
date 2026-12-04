/**
 * 看过教程了没有。
 *
 * 跳过也算看过——跳过一次的人不该每次回来都被摆一次"先学三分钟"。
 * 这个标记和"打过一局"是两件事：看教程不产生存档（教程期间存档是挂起的），
 * 所以只用 hasRealSave 判断的话，学完教程回首页还会被再推一次。
 */
const TUTORIAL_SEEN_KEY = 'warchess:tutorial-seen:v1';

export function tutorialSeen(): boolean {
  try {
    return localStorage.getItem(TUTORIAL_SEEN_KEY) === '1';
  } catch {
    return false;
  }
}

export function markTutorialSeen(): void {
  try {
    localStorage.setItem(TUTORIAL_SEEN_KEY, '1');
  } catch {
    /* 隐私模式下存不了：不影响这一局，下次还会提示一遍而已 */
  }
}
