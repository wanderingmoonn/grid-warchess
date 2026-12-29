import { campaignTime } from '../core/campaign-time.ts';
import { esc } from './level-html.ts';
import { earthW, earthH, earthTiles } from '../core/query.ts';
import { EARTH } from '../core/board.ts';
import { viewOnBoard, type PlayerView } from '../core/fog.ts';
import { TERRAIN_INFO } from '../core/info.ts';
import { cityTiles } from '../core/rules.ts';
import type { PlayerId } from '../core/types.ts';
import { unitInsignia, unitRole } from './unit-insignia.ts';

export interface TitleMatchPreview {
  viewer: PlayerId;
  view: PlayerView;
}

const MAX_SIDE = 16;

export function titleMatchPreview({ viewer, view }: TitleMatchPreview): string {
  const { state: s, visible, terrainHidden, rememberedTiles, rememberedCities } = viewOnBoard(view, EARTH);
  if (!Number.isSafeInteger(earthW(s)) || !Number.isSafeInteger(earthH(s)) || earthW(s) <= 0 || earthH(s) <= 0) return '';
  const cols = Math.min(earthW(s), MAX_SIDE);
  const rows = Math.min(earthH(s), MAX_SIDE);
  const cropped = cols < earthW(s) || rows < earthH(s);
  const center = { x: (earthW(s) - 1) / 2, y: (earthH(s) - 1) / 2 };
  // 名字不叫 `inBounds`：那会和 query 的原语撞名，多图护栏分不清是本地箭头函数还是原语调用
  const insideEarth = ({ x, y }: { x: number; y: number }): boolean =>
    Number.isInteger(x) && Number.isInteger(y) && x >= 0 && x < earthW(s) && y >= 0 && y < earthH(s);
  const units = s.units.filter(insideEarth);
  const cities = s.cities.filter((city) => insideEarth(city) && Number.isInteger(city.size) && city.size > 0);
  // 大图取靠近地图中部的己方战斗单位，开局或无兵时则尽量带上己方城市。
  const frontline = units.filter((unit) => unit.owner === viewer && s.unitTypes[unit.type]?.category === 'combat');
  const anchors = frontline.length ? frontline : cities.filter((city) => city.owner === viewer);
  let focus = center;
  let nearest = Infinity;
  if (cropped) {
    for (const point of anchors.length ? anchors : units) {
      const distance = Math.abs(point.x - center.x) + Math.abs(point.y - center.y);
      if (distance >= nearest) continue;
      nearest = distance;
      focus = point;
    }
  }
  const left = Math.max(0, Math.min(earthW(s) - cols, Math.round(focus.x - (cols - 1) / 2)));
  const top = Math.max(0, Math.min(earthH(s) - rows, Math.round(focus.y - (rows - 1) / 2)));
  const lit = new Set(visible);
  const tiles: string[] = [];
  for (let y = top; y < top + rows; y++) {
    for (let x = left; x < left + cols; x++) {
      const index = y * earthW(s) + x;
      const remembered = terrainHidden && !lit.has(index);
      const terrain = remembered ? rememberedTiles.get(index) : earthTiles(s)[index]?.terrain;
      const kind = terrain && Object.hasOwn(TERRAIN_INFO, terrain) ? terrain : 'unknown';
      const texture = kind === 'forest' ? ' hero-f' : kind === 'hill' ? ' hero-h' : '';
      tiles.push(`<i class="hero-tile hero-match-tile${texture}" data-terrain="${kind}" style="--hero-terrain:var(--${kind},var(--plain))"${remembered ? ' data-dim' : ''}></i>`);
    }
  }

  const markers: string[] = [];
  const marker = (x: number, y: number, size: number, owner: PlayerId, glyph: string, variant: string): void => {
    if (!/^[ABCD]$/.test(owner)) return;
    const col = Math.max(left, x);
    const row = Math.max(top, y);
    const width = Math.min(left + cols, x + size) - col;
    const height = Math.min(top + rows, y + size) - row;
    if (width <= 0 || height <= 0) return;
    const area = `${row - top + 1} / ${col - left + 1} / span ${height} / span ${width}`;
    markers.push(`<span class="hero-match-marker ${variant}" style="grid-area:${area};--piece-team:var(--team-${owner.toLowerCase()})">${glyph}</span>`);
  };
  for (const city of cities) {
    const seen = !terrainHidden || cityTiles(city).some(({ x, y }) => lit.has(y * earthW(s) + x));
    const known = seen ? city : rememberedCities.get(city.id);
    if (!known?.owner) continue;
    marker(city.x, city.y, city.size, known.owner, unitInsignia('building'), 'hero-match-city');
  }
  for (const unit of units) {
    const def = s.unitTypes[unit.type];
    if (def) marker(unit.x, unit.y, def.footprint && def.footprint >= 1 ? def.footprint : 1, unit.owner, unitInsignia(unitRole(def)), 'hero-match-unit');
  }

  const turn = Number.isSafeInteger(s.turn) ? esc(campaignTime(s) ?? `第 ${s.turn} 回合`) : '';
  const details = [turn, cropped ? '局部' : ''].filter(Boolean).join(' · ');
  return `<button type="button" class="title-visual title-resume" aria-label="继续上一局${turn ? `，${turn}` : ''}">
    <span class="title-visual-head">
      <strong>继续上一局 <span aria-hidden="true">→</span></strong>
      ${details ? `<span>${details}</span>` : ''}
    </span>
    <span class="title-sandtable title-sandtable-match" role="img" aria-label="上一局战场${cropped ? '局部' : ''}预览" style="--cols:${cols};--rows:${rows}">
      <span class="title-match-board">
        ${tiles.join('')}
        <span class="title-match-markers">${markers.join('')}</span>
      </span>
    </span>
  </button>`;
}
