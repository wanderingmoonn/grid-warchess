import { PROFILE_KEY, emptyProfile, parseProfile, type RogueProfile } from '../core/roguelike/profile.ts';
import { RUN_KEY, parseRun, type RunState } from '../core/roguelike/run-state.ts';

export const ROGUE_PROGRESS_KEY = 'warchess:rogue:progress:v1';

export interface RogueProgress {
  profile: RogueProfile;
  run: RunState | null;
}

type StorageAccess = Pick<Storage, 'getItem' | 'setItem'>;

export function loadRogueProgress(storage: StorageAccess): RogueProgress {
  const raw = storage.getItem(ROGUE_PROGRESS_KEY);
  if (raw === null) {
    return {
      profile: parseProfile(storage.getItem(PROFILE_KEY)),
      run: parseRun(storage.getItem(RUN_KEY)),
    };
  }
  try {
    const saved = JSON.parse(raw) as Partial<RogueProgress> | null;
    return {
      profile: parseProfile(JSON.stringify(saved?.profile)),
      run: parseRun(JSON.stringify(saved?.run)),
    };
  } catch {
    return { profile: emptyProfile(), run: null };
  }
}

/** 仓库转账和开局/结局在同一份记录中提交。 */
export function storeRogueProgress(storage: StorageAccess, progress: RogueProgress): void {
  storage.setItem(ROGUE_PROGRESS_KEY, JSON.stringify(progress));
}
