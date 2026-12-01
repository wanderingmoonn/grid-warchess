/** The browser loads only the engine a game mode asks to run. */
export const aiEngines = {
  v1: () => import('./ai.ts'),
  v3: () => import('./ai-v3.ts'),
  v4: () => import('./v4/ai-v4.ts'),
};
