import { surfaceTerrain } from '../core/bridges.ts';
import { bridgeVisualKind } from './bridge-style.ts';
import { boardOf } from '../core/board.ts';
import type { PlayerView } from '../core/fog.ts';
import { unitStatBits } from '../core/info.ts';
import { unitLayer, cityTiles, footprintOf, unitDisplayName } from '../core/rules.ts';
import { unitActivity } from './tactical-marks.ts';
import type { BoardUi } from './board.ts';
import { stackRank, layerName } from './unit-stack.ts';
import { unitInsignia, unitRole } from './unit-insignia.ts';
import { paintFloorDrops } from './floor-drop-art.ts';
import { objectiveEdges, zoneStyles } from './level-zones.ts';

interface Layers {
  grid: HTMLElement;
  units: HTMLElement;
  cities: HTMLElement;
  unitDrops: HTMLElement;
  cols: number;
  rows: number;
}

const boards = new WeakMap<HTMLElement, Layers>();

/** Canvas 不可用时的可交互网格，提供地形颜色、文字和选中状态。 */
export function renderBoardFallback(board: HTMLElement, view: PlayerView, ui: BoardUi): void {
  const { state, terrainHidden, rememberedTiles, rememberedCities } = view;
  /*
   * **当前这张图**的格子表（2026-12-03 合并 main 时补）。
   *
   * `view.state` 本身已经是那张图了（`viewOnBoard` 换过宽高和格表），
   * 但护栏只认显式的 `boardOf`——直接写 `state.tiles` 会被当成"默认地球"。
   * 显式取一次，既让护栏看得懂，也让这段代码的意图不再靠"知道 viewOnBoard 干了什么"。
   */
  const grid = boardOf(state, view.board);
  const { w, h } = grid;
  board.classList.toggle('fog', state.fog);
  board.classList.toggle('big', w * h >= 1024);
  board.classList.toggle('blackout', terrainHidden);
  const doc = board.ownerDocument;
  let layers = boards.get(board);
  if (!layers) {
    const layer = (cls: string) => {
      const node = doc.createElement('div');
      node.className = cls;
      board.append(node);
      return node;
    };
    layers = {
      grid: layer('tiles'), units: layer('units'), cities: layer('cities'),
      unitDrops: layer('unit-floor-drops'), cols: 0, rows: 0,
    };
    board.classList.add('board-fallback');
    boards.set(board, layers);
  }
  if (layers.cols !== w || layers.rows !== h) {
    layers.cols = w;
    layers.rows = h;
    const cells = doc.createDocumentFragment();
    for (let i = 0; i < w * h; i++) {
      const node = doc.createElement('div');
      node.dataset.x = String(i % w);
      node.dataset.y = String(Math.floor(i / w));
      cells.append(node);
    }
    layers.grid.replaceChildren(cells);
  }
  const visible = new Set(view.visible);
  const reach = new Set(ui.reach);
  const threat = new Set(ui.threat);
  const aim = new Set(ui.aimTiles);
  const place = new Set(ui.placeable);
  const skill = new Set(ui.skillThreatTiles);
  const tutorial = new Set(ui.tutorialTiles);
  const borders = ui.objectiveZones?.length ? objectiveEdges(ui.objectiveZones, w) : undefined;
  const marquee = new Set(ui.marqueeTiles);
  const searched = new Set(ui.searchTiles ?? []);
  const spanAt = (node: HTMLElement, x: number, y: number, size: number) => {
    node.dataset.x = String(x);
    node.dataset.y = String(y);
    node.style.cssText = `left:${x / w * 100}%;top:${y / h * 100}%;width:${size / w * 100}%;height:${size / h * 100}%`;
  };
  const cityOwners = new Map<number, string>();
  const cities = doc.createDocumentFragment();
  for (const city of state.cities) {
    const cells = cityTiles(city);
    const known = !terrainHidden || cells.some(({ x, y }) => visible.has(y * w + x));
    const memory = known ? undefined : rememberedCities.get(city.id);
    if (!known && !memory) continue;
    const shown = memory ?? city;
    const node = doc.createElement('div');
    node.className = [
      'city-block', shown.owner ? 'owner-' + shown.owner : 'neutral', memory ? 'stale' : '',
      ui.selectedCityId === city.id ? 'selected' : '', shown.ruined ? 'ruined' : '',
      ui.tutorialCityId === city.id || ui.tutorialOwnCityId === city.id ? 'tut-city-ring' : '',
    ].filter(Boolean).join(' ');
    node.dataset.cityId = city.id;
    spanAt(node, city.x, city.y, city.size);
    const era = doc.createElement('span');
    era.className = 'city-era';
    era.textContent = ['', 'I', 'II', 'III', 'IV', 'V', 'VI', 'VII', 'VIII'][shown.era] ?? String(shown.era);
    node.append(era);
    if (memory) {
      const label = doc.createElement('span');
      label.textContent = '侦察记忆';
      node.append(label);
    }
    if (known && !city.ruined && city.statsKnown !== false) {
      const armor = doc.createElement('span');
      armor.className = 'city-armor';
      armor.textContent = '甲 ' + city.armor;
      node.append(armor);
    }
    if (known && !city.ruined && city.statsKnown !== false) {
      const hp = doc.createElement('span');
      hp.className = 'city-hp';
      hp.textContent = `${city.hp}/${city.maxHp}`;
      node.append(hp);
    }
    for (const { x, y } of cells) if (shown.owner && !shown.ruined) cityOwners.set(y * w + x, shown.owner);
    cities.append(node);
  }
  layers.cities.replaceChildren(cities);
  const targets = new Set(ui.targets);
  const units = doc.createDocumentFragment();
  const groups = new Map<number, number>();
  for (const u of state.units) {
    const key = u.y * grid.w + u.x;
    groups.set(key, (groups.get(key) ?? 0) + 1);
  }
  for (const unit of state.units) {
    const def = state.unitTypes[unit.type];
    if (!def) continue;
    const node = doc.createElement('div');
    node.className = [
      'unit', 'owner-' + unit.owner, 'cat-' + def.category, unit.id === ui.selectedId ? 'selected' : '',
      targets.has(unit.id) ? 'targeted' : '',
    ].filter(Boolean).join(' ');
    node.dataset.id = unit.id;
    node.dataset.layer = unitLayer(state, unit);
    if (groups.get(unit.y * grid.w + unit.x)! > 1) {
      node.classList.add('stacked');
      node.style.zIndex = String(4 - stackRank(state, unit));
    }
    const fp = footprintOf(state, unit);
    spanAt(node, unit.x, unit.y, fp);
    // 占地边长写到节点上：CSS 靠它把汉字卡片按占地等比放大（3×3 的海鳗卡片就是 3 倍大）
    node.dataset.footprint = String(fp);
    node.style.setProperty('--fp', String(fp));
    node.title = `${unitDisplayName(state, unit)} · ${layerName(state, unit)} · ${unit.hp}/${def.maxHp} · ${unitStatBits(def).join(' · ')}`;
    const glyph = doc.createElement('span');
    glyph.className = 'unit-glyph';
    glyph.textContent = def.short;
    node.append(glyph);
    const insignia = doc.createElement('span');
    insignia.className = 'unit-insignia';
    insignia.innerHTML = unitInsignia(unitRole(def));
    node.append(insignia);
    if (unit.owner === ui.me && unit.owner === state.current && (unit.moved || unit.acted) && def.category !== 'building') {
      const ready = doc.createElement('span');
      ready.className = 'unit-action-mark';
      const action = unitActivity(state, unit);
      ready.dataset.activity = action;
      ready.textContent = action === 'move' ? '移' : action === 'attack' ? '攻' : '✓';
      ready.setAttribute('aria-label', action === 'move' ? '仍可移动' : action === 'attack' ? '仍可攻击' : '行动已用完');
      node.append(ready);
    }
    const uBadge = ui.unitBadges?.get(unit.id);
    if (uBadge) {
      const pill = doc.createElement('span');
      pill.className = `unit-board-badge tone-${uBadge.tone}`;
      pill.dataset.badgeTone = uBadge.tone;
      if (uBadge.originOwner) pill.dataset.originOwner = uBadge.originOwner;
      pill.textContent = uBadge.tag;
      node.append(pill);
    }
    units.append(node);
  }
  layers.units.replaceChildren(units);
  for (let i = 0; i < layers.grid.children.length; i++) {
    const node = layers.grid.children[i] as HTMLElement;
    const out = state.fog && !visible.has(i);
    const memory = terrainHidden && out ? rememberedTiles.get(i) : undefined;
    const unknown = terrainHidden && out && memory === undefined;
    const tile = grid.tiles[i];
    const kind = unknown ? undefined : memory ?? (tile ? surfaceTerrain(tile) : 'plain');
    const bridgeCls = kind === 'bridge' ? 'bridge-' + bridgeVisualKind(tile, state) : '';
    const owner = !unknown ? cityOwners.get(i) : undefined;
    node.className = [
      'tile', kind ? 't-' + kind : 'unknown', bridgeCls, out ? 'out' : '', memory ? 'remembered' : '',
      owner ? 'own-' + owner : '', reach.has(i) ? 'reach' : '', threat.has(i) && !reach.has(i) ? 'threat' : '',
      aim.has(i) ? 'aim' : '', place.has(i) ? 'placeable' : '', skill.has(i) ? 'skill-threat' : '',
      tutorial.has(i) ? 'tut-ring' : '', marquee.has(i) ? 'god-sel' : '', searched.has(i) ? 'search-ring' : '',
    ].filter(Boolean).join(' ');
    const income = ui.incomeHints?.get(i)?.gold ?? 0;
    const mine = state.mineSites?.some(m => m.y * w + m.x === i);
    /* 普通对局也要标出格子上的地上物品。2026-12-29 起和斜俯视棋盘共用一套「落地物品美术框架」
     * （ui/floor-drop-art.ts）：≤3 件散开画小图、>3 件垃圾堆 + 前 3 个图标，没真美术就画占位符布袋。
     * 平面棋盘用一小块 <canvas> 画，尺寸跟着格子走（jsdom 下 getContext 返回 null，退回黄圈数字）。 */
    const dropItems = out ? [] : (state.drops ?? []).filter((d) => (d.board ?? 'earth') === view.board && d.x === (i % w) && d.y === Math.floor(i / w) && (d.fromType.startsWith('item:') || state.lootOwner !== undefined));
    if (mine || income > 0) {
      const badge = doc.createElement('span');
      badge.className = mine ? 'tile-income tile-mine' : 'tile-income';
      badge.textContent = mine ? (income > 0 ? '矿 +' + income : '金矿') : '+' + income;
      node.replaceChildren(badge);
    } else if (dropItems.length > 0) {
      const badge = doc.createElement('span');
      badge.className = 'tile-drop tile-drop-art';
      const cell = 44;
      const canvas = doc.createElement('canvas');
      canvas.width = cell;
      canvas.height = cell;
      canvas.style.width = '100%';
      canvas.style.height = '100%';
      const c2d = typeof canvas.getContext === 'function' ? canvas.getContext('2d') : null;
      if (c2d) {
        if (paintFloorDrops(c2d, cell / 2, cell / 2, cell, dropItems, { window: doc.defaultView ?? undefined })) {
          badge.appendChild(canvas);
        }
      } else {
        badge.textContent = String(dropItems.length);
      }
      node.replaceChildren(badge);
    } else if (node.firstChild) {
      node.replaceChildren();
    }
    for (const { zone, sides, badge } of borders?.get(i) ?? []) {
      const mark = doc.createElement('span');
      const style = zoneStyles[zone.kind];
      mark.className = 'objective-edge';
      mark.setAttribute('aria-hidden', 'true');
      mark.style.color = style.color;
      mark.style.borderStyle = zone.kind === 'avoid' ? 'dashed' : 'solid';
      mark.style.borderWidth = [0, 1, 2, 3].map(side => sides.includes(side) ? '2px' : '0').join(' ');
      if (badge) mark.textContent = style.icon;
      node.appendChild(mark);
    }
  }
  /*
   * 2026-12-30 用户：「城市美术永远在地形美术之上的最底层」——物品掉进城里时，格子里那块
   * 小图标会被城块（`.cities` 层，画在格子之后）压住看不见。这里再给城格上的地面物品补一块
   * 覆盖层（放在城市层之后、棋子层之前），保证它们画在城块之上、也不会盖住兵。
   */
  const dropOverlay = doc.createDocumentFragment();
  for (const city of state.cities) {
    for (const ct of cityTiles(city)) {
      const ti = ct.y * w + ct.x;
      const out = state.fog && !visible.has(ti);
      const here = out ? [] : (state.drops ?? []).filter(
        (d) => (d.board ?? 'earth') === view.board && d.x === ct.x && d.y === ct.y &&
          (d.fromType.startsWith('item:') || state.lootOwner !== undefined),
      );
      if (here.length === 0) continue;
      const node = doc.createElement('div');
      node.className = 'unit-floor-drop';
      node.style.left = `${ct.x / w * 100}%`;
      node.style.top = `${ct.y / h * 100}%`;
      node.style.width = `${1 / w * 100}%`;
      node.style.height = `${1 / h * 100}%`;
      const badge = doc.createElement('span');
      badge.className = 'tile-drop tile-drop-art';
      const cell = 44;
      const canvas = doc.createElement('canvas');
      canvas.width = cell;
      canvas.height = cell;
      canvas.style.width = '100%';
      canvas.style.height = '100%';
      const c2d = typeof canvas.getContext === 'function' ? canvas.getContext('2d') : null;
      if (c2d) {
        if (paintFloorDrops(c2d, cell / 2, cell / 2, cell, here, { window: doc.defaultView ?? undefined })) {
          badge.appendChild(canvas);
        }
      } else {
        badge.textContent = String(here.length);
      }
      node.append(badge);
      dropOverlay.append(node);
    }
  }
  layers.unitDrops.replaceChildren(dropOverlay);
  board.style.setProperty('--cols', String(w));
  board.style.setProperty('--rows', String(h));
}
