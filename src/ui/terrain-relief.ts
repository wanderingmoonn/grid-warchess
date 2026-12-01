export type TerrainRelief = 'terrace' | 'slope';

export const DEFAULT_TERRAIN_RELIEF: TerrainRelief = 'terrace';
const TERRAIN_RELIEF_KEY = 'warchess:terrain-relief';

export function loadTerrainRelief(win: Window): TerrainRelief {
  try {
    return win.localStorage.getItem(TERRAIN_RELIEF_KEY) === 'slope' ? 'slope' : DEFAULT_TERRAIN_RELIEF;
  } catch {
    return DEFAULT_TERRAIN_RELIEF;
  }
}

export function saveTerrainRelief(win: Window, relief: TerrainRelief): void {
  try { win.localStorage.setItem(TERRAIN_RELIEF_KEY, relief); } catch {
    // The current session can still use the setting when local storage is unavailable.
  }
}
