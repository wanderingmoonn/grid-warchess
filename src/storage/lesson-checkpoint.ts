import type { GameState } from '../core/types.ts';
import type { LessonProgress } from '../ui/tutorial.ts';
import { exportMatch, importMatch } from './save.ts';

// 教学用独立断点。直接点首页教程不会覆盖正在玩的战役或房间槽。
const KEY = 'warchess:lesson-checkpoint:v1';

export interface LessonCheckpoint {
  state: GameState;
  progress: LessonProgress;
}

export function loadLesson(storage: Storage): LessonCheckpoint | null {
  try {
    const raw = storage.getItem(KEY);
    if (!raw) return null;
    const { match, progress } = JSON.parse(raw);
    const state = importMatch(match);
    if (!state?.config.level?.guide || state.winner || !progress?.step || !progress?.snap ||
        !Array.isArray(progress.actions)) return null;
    return { state, progress };
  } catch { return null; }
}

export function saveLesson(storage: Storage, state: GameState, progress: LessonProgress): boolean {
  if (state.winner || !state.config.level?.guide) return false;
  try {
    storage.setItem(KEY, JSON.stringify({ match: exportMatch(state), progress }));
    return true;
  } catch { return false; }
}

export function clearLesson(storage: Storage): void {
  try { storage.removeItem(KEY); } catch { /* 只读模式不影响结算。 */ }
}
