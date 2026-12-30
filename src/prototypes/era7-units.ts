import { type ArmorSlot, MODULES, type ModuleDef, modulesOf } from '../core/armor.ts';
import type { FixedMap } from '../core/fixed-maps.ts';
import { playerView } from '../core/fog.ts';
import { createMatch, DEFAULT_CONFIG } from '../core/setup.ts';
import type { GameState, PlayerId, Terrain, Unit } from '../core/types.ts';
import { createAngledBoard } from '../ui/angled-board.ts';

type TeamMode = PlayerId | 'DIM' | 'VS';

interface ShowcaseSlot {
  id: string;
  typeId: string;
  label: string;
  x: number;
  y: number;
  side: 'A' | 'B';
  initialModules?: string[];
  isFrame?: boolean;
}

const SLOTS: ReadonlyArray<ShowcaseSlot> = [
  // 第 1 排（y=2）：裸素体 vs 经典满配对照（隼 / 砧）
  { id: 'hawk-bare', typeId: 'armor_hawk', label: '「隼」裸素体', x: 2, y: 2, side: 'A', initialModules: [], isFrame: true },
  {
    id: 'hawk-full',
    typeId: 'armor_hawk',
    label: '「隼」速射护盾',
    x: 5,
    y: 2,
    side: 'A',
    initialModules: ['autocannon', 'shieldgen', 'swarmpod'],
    isFrame: true,
  },
  { id: 'anvil-bare', typeId: 'armor_anvil', label: '「砧」裸素体', x: 8, y: 2, side: 'B', initialModules: [], isFrame: true },
  {
    id: 'anvil-twin',
    typeId: 'armor_anvil',
    label: '「砧」双联破障',
    x: 11,
    y: 2,
    side: 'B',
    initialModules: ['twin', 'dozer', 'reactive', 'skirts', 'smoke'],
    isFrame: true,
  },

  // 第 2 排（y=6）：近战重装「砧」+ 裸/满配「炉」+ 蜂群无人机
  {
    id: 'anvil-melee',
    typeId: 'armor_anvil',
    label: '「砧」链锯重装',
    x: 2,
    y: 6,
    side: 'A',
    initialModules: ['chainsaw', 'maghammer', 'composite', 'tracks', 'servicerig'],
    isFrame: true,
  },
  { id: 'forge-bare', typeId: 'armor_forge', label: '「炉」裸素体', x: 5, y: 6, side: 'A', initialModules: [], isFrame: true },
  {
    id: 'forge-full',
    typeId: 'armor_forge',
    label: '「炉」防空母舰',
    x: 8,
    y: 6,
    side: 'B',
    initialModules: ['flak', 'grenade', 'radar', 'dronebay', 'servicerig', 'grapnel'],
    isFrame: true,
  },
  { id: 'drone-e7', typeId: 'armor_drone', label: '蜂群无人机 60金', x: 11, y: 6, side: 'B' },

  // 第 3 排（y=10）：建筑与后勤（装配坞 / 燃煤电站 / 无人矿队 / 农产集团 / 工程机组）
  { id: 'dock-e7', typeId: 'armor_dock', label: '装配坞 420金', x: 1, y: 10, side: 'A' },
  { id: 'coal-e7', typeId: 'armor_coal', label: '燃煤电站 620金', x: 4, y: 10, side: 'A' },
  { id: 'mine-e7', typeId: 'armor_minecrew', label: '无人矿队 400金', x: 7, y: 10, side: 'A' },
  { id: 'agri-e7', typeId: 'armor_agri', label: '农产集团 380金', x: 10, y: 10, side: 'B' },
  { id: 'eng-e7', typeId: 'armor_engineer', label: '工程机组 400金', x: 13, y: 10, side: 'B' },
];

const GROUP_TAGS: ReadonlyArray<{ label: string; x: number; y: number; lift: number }> = [
  { label: '素体裸装 vs 满配', x: -1.1, y: 2, lift: 5 },
  { label: '近战改装 / 步行支援', x: -1.1, y: 6, lift: 5 },
  { label: '军工建筑 / 经济工程', x: -1.1, y: 10, lift: 5 },
];

/** 时代 7 全部 26 件模块列表（按槽位归类供试衣间下拉实时点选） */
const ERA7_MODULE_IDS = new Set([
  'autocannon', 'antitank', 'flamer', 'twin', 'chainsaw',
  'coax', 'grenade', 'flak', 'dozer', 'maghammer',
  'lightshield', 'towershield',
  'composite', 'reactive', 'lightframe', 'skirts', 'tracks',
  'wingpack', 'booster', 'radarpack',
  'radar', 'shieldgen', 'jammer', 'gyro',
  'pod_missile', 'dronebay', 'smoke', 'servicerig', 'miner', 'grapnel', 'swarmpod',
]);

const SLOT_ORDER: readonly ArmorSlot[] = ['main', 'sub', 'plate', 'pack', 'system', 'device'];
const SLOT_NAME: Record<ArmorSlot, string> = {
  main: '主武器槽',
  sub: '副武器 / 盾',
  plate: '外甲槽',
  pack: '推进背包',
  system: '内置系统',
  device: '外加装备',
};

const FRAME_PRESETS: Record<string, ReadonlyArray<{ name: string; mods: string[] }>> = {
  armor_hawk: [
    { name: '裸素体', mods: [] },
    { name: '速射护盾', mods: ['autocannon', 'shieldgen', 'swarmpod'] },
    { name: '突进侦察', mods: ['autocannon', 'booster', 'smoke'] },
    { name: '链锯电子战', mods: ['chainsaw', 'jammer', 'grapnel'] },
    { name: '雷达布雷', mods: ['autocannon', 'radar', 'miner'] },
  ],
  armor_anvil: [
    { name: '裸素体', mods: [] },
    { name: '双联破障', mods: ['twin', 'dozer', 'reactive', 'skirts', 'smoke'] },
    { name: '反甲重炮', mods: ['antitank', 'coax', 'composite', 'reactive', 'smoke'] },
    { name: '烈焰喷火', mods: ['flamer', 'grenade', 'composite', 'skirts', 'miner'] },
    { name: '链锯重装', mods: ['chainsaw', 'maghammer', 'composite', 'tracks', 'servicerig'] },
  ],
  armor_forge: [
    { name: '裸素体', mods: [] },
    { name: '防空母舰', mods: ['flak', 'grenade', 'radar', 'dronebay', 'servicerig', 'grapnel'] },
    { name: '电子压制', mods: ['coax', 'flak', 'jammer', 'shieldgen', 'smoke', 'swarmpod'] },
    { name: '喷射双榴弹', mods: ['grenade', 'grenade', 'booster', 'gyro', 'miner', 'servicerig'] },
  ],
};

const MAP_W = 16;
const MAP_H = 16;

function cellChar(x: number, y: number): string {
  if ((x === 14 && y <= 1) || (x === 15 && y <= 2)) return '^';
  if ((x === 13 && y <= 1) || (x === 14 && y === 2) || (x === 15 && y === 3)) return 'h';

  if (y >= 12 && y <= 13 && x >= 3 && x <= 11) {
    if (x === 7) return '=';
    if (y === 12) return 's';
    return '~';
  }

  if (y >= 1 && y <= 11) {
    if (x >= 4 && x <= 5 && y <= 7) return 'f';
    if (x >= 6 && x <= 9) return 'h';
    if (x >= 10 && x <= 13) return 'P';
  }
  return '.';
}

const CHAR_TO_TERRAIN: Record<string, Terrain> = {
  '.': 'plain',
  f: 'forest',
  h: 'hill',
  P: 'plateau',
  '^': 'mountain',
  '~': 'water',
  s: 'shallow',
  '=': 'bridge',
};

/** 每台素体当前装配的模块表（可实时在试衣间修改） */
const liveModules = new Map<string, string[]>();
for (const slot of SLOTS) {
  if (slot.isFrame) liveModules.set(slot.id, [...(slot.initialModules ?? [])]);
}

let zoom = 1;
let teamMode: TeamMode = 'VS';
let showTags = true;
let simulateOffline = false;
let selectedUnitId: string | null = 'anvil-twin';
let panX = 0;
let panY = 0;

function buildEra7State(): GameState {
  const map: FixedMap = {
    id: 'prototype-era7-armor-units',
    name: '时代 7 装甲全单位与模块试衣间',
    w: MAP_W,
    h: MAP_H,
    rows: Array.from({ length: MAP_H }, (_, y) =>
      Array.from({ length: MAP_W }, (_, x) => cellChar(x, y)).join('')),
    citiesA: [{ x: 1, y: 14 }],
    citiesB: [{ x: 14, y: 14 }],
  };

  const match = createMatch(
    {
      ...DEFAULT_CONFIG,
      fixedMap: map,
      size: MAP_W,
      startEra: 7,
      expansionIds: ['armor-era7'],
    },
    20261127,
    {},
  );
  match.fog = false;

  for (let y = 0; y < match.h; y++) {
    for (let x = 0; x < match.w; x++) {
      const tile = match.tiles[y * match.w + x];
      if (!tile) continue;
      tile.terrain = CHAR_TO_TERRAIN[cellChar(x, y)] ?? 'plain';
    }
  }
  match.cities.forEach((city) => {
    city.era = 7;
  });

  // 正常预览给足发电余量（红蓝双方均有充足供电）；点击「模拟断电」归零供电，触发真实 offlineModules 判定！
  if (match.unitTypes.armor_coal) {
    match.unitTypes.armor_coal = {
      ...match.unitTypes.armor_coal,
      armorPower: simulateOffline ? 0 : 999,
    };
  }
  if (match.unitTypes.armor_engineer) {
    match.unitTypes.armor_engineer = {
      ...match.unitTypes.armor_engineer,
      armorPower: simulateOffline ? 0 : 999,
    };
  }

  const units: Unit[] = SLOTS.map((slot) => {
    const def = match.unitTypes[slot.typeId]!;
    let owner: PlayerId = 'A';
    let moved = false;
    let acted = false;
    if (teamMode === 'DIM') {
      owner = 'A';
      moved = true;
      acted = true;
    } else if (teamMode === 'VS') {
      owner = slot.side;
    } else {
      owner = teamMode;
    }
    const mods = slot.isFrame ? [...(liveModules.get(slot.id) ?? [])] : undefined;
    return {
      id: slot.id,
      owner,
      type: slot.typeId,
      x: slot.x,
      y: slot.y,
      hp: def.maxHp,
      kills: 0,
      moved,
      acted,
      ...(mods ? { modules: mods } : {}),
    };
  });

  match.units = units;
  return match;
}

const viewport = document.querySelector<HTMLElement>('#viewport')!;
const stage = document.querySelector<HTMLElement>('#stage')!;
const canvasWrap = document.querySelector<HTMLElement>('#canvas-wrap')!;
const canvas = document.querySelector<HTMLCanvasElement>('#era7-board')!;
const markersEl = document.querySelector<HTMLElement>('#markers')!;
const inspectPill = document.querySelector<HTMLElement>('#inspect-pill')!;
const toggleTagsBtn = document.querySelector<HTMLButtonElement>('#toggle-tags')!;
const toggleOfflineBtn = document.querySelector<HTMLButtonElement>('#toggle-offline')!;
const fitterEl = document.querySelector<HTMLElement>('#fitter')!;
const fitterTitleEl = document.querySelector<HTMLElement>('#fitter-title')!;
const fitterBodyEl = document.querySelector<HTMLElement>('#fitter-body')!;
const fitterToggleBtn = document.querySelector<HTMLButtonElement>('#fitter-toggle')!;

const angled = createAngledBoard(canvas);
let currentState: GameState = buildEra7State();

interface TagRef {
  id: string;
  el: HTMLDivElement;
  x: number;
  y: number;
  lift: number;
}
const tagRefs: TagRef[] = [];

function buildTags(): void {
  markersEl.innerHTML = '';
  tagRefs.length = 0;
  for (const g of GROUP_TAGS) {
    const el = document.createElement('div');
    el.className = 'group-tag';
    el.textContent = g.label;
    markersEl.appendChild(el);
    tagRefs.push({ id: `g-${g.label}`, el, x: g.x, y: g.y, lift: g.lift });
  }
  for (const slot of SLOTS) {
    const el = document.createElement('div');
    el.className = slot.isFrame ? 'unit-tag frame-tag' : 'unit-tag';
    el.textContent = slot.label;
    markersEl.appendChild(el);
    const lift =
      slot.typeId === 'armor_hawk' || slot.typeId === 'armor_drone'
        ? 36
        : slot.typeId === 'armor_forge' || slot.typeId === 'armor_dock' || slot.typeId === 'armor_coal'
          ? 34
          : 28;
    tagRefs.push({ id: slot.id, el, x: slot.x, y: slot.y, lift });
  }
}

function syncMarkerOverlay(): void {
  if (!angled) return;
  const wrapRect = canvasWrap.getBoundingClientRect();
  const canvasRect = canvas.getBoundingClientRect();
  if (wrapRect.width <= 0 || canvasRect.width <= 0) return;

  const offLeft = (canvasRect.left - wrapRect.left) / zoom;
  const offTop = (canvasRect.top - wrapRect.top) / zoom;
  const cw = canvasRect.width / zoom;
  const ch = canvasRect.height / zoom;
  const invZoom = Math.max(0.45, Math.min(1, 1 / Math.sqrt(zoom)));

  for (const tag of tagRefs) {
    const [rx, ry] = angled.marker(tag.x, tag.y, 1, tag.lift);
    tag.el.style.left = `${offLeft + rx * cw}px`;
    tag.el.style.top = `${offTop + ry * ch}px`;
    tag.el.style.setProperty('--inv-zoom', invZoom.toFixed(3));
  }
}

function applyStageTransform(): void {
  if (zoom <= 1) {
    panX = 0;
    panY = 0;
  } else {
    const maxPanX = viewport.clientWidth * (zoom - 1) * 0.52;
    const maxPanY = viewport.clientHeight * (zoom - 1) * 0.52;
    panX = Math.max(-maxPanX, Math.min(maxPanX, panX));
    panY = Math.max(-maxPanY, Math.min(maxPanY, panY));
  }
  stage.style.transform = `translate(${panX.toFixed(1)}px, ${panY.toFixed(1)}px) scale(${zoom})`;
  viewport.classList.toggle('can-pan', zoom > 1);
  syncMarkerOverlay();
}

function legalModulesFor(typeId: string, slot: ArmorSlot): ModuleDef[] {
  const def = currentState.unitTypes[typeId];
  if (!def) return [];
  const out: ModuleDef[] = [];
  for (const id of ERA7_MODULE_IDS) {
    const m = MODULES[id];
    if (!m || m.slot !== slot) continue;
    if (m.frames && !m.frames.includes(typeId)) continue;
    if (m.excludeFrames && m.excludeFrames.includes(typeId)) continue;
    if (m.groundOnly && ((def.layer && def.layer !== 'ground') || (def.abilities ?? []).includes('fly-over'))) continue;
    if (m.airOnly && def.layer !== 'air') continue;
    out.push(m);
  }
  return out;
}

function renderFitter(): void {
  const slot = SLOTS.find((s) => s.id === selectedUnitId && s.isFrame) ?? null;
  fitterBodyEl.innerHTML = '';

  // 顶部快捷切换 6 台展台素体
  const framePicker = document.createElement('div');
  framePicker.className = 'preset-row';
  for (const s of SLOTS.filter((x) => x.isFrame)) {
    const btn = document.createElement('button');
    btn.className = `chip${s.id === slot?.id ? ' active' : ''}`;
    btn.textContent = s.label;
    btn.addEventListener('click', () => {
      selectedUnitId = s.id;
      redraw();
    });
    framePicker.appendChild(btn);
  }
  fitterBodyEl.appendChild(framePicker);

  if (!slot) {
    fitterTitleEl.textContent = '装甲装配试衣间';
    const p = document.createElement('p');
    p.className = 'fitter-hint';
    p.textContent = '点选上方任一素体，或直接点击沙盘上的「隼 / 砧 / 炉」，即可实时替换 26 件时代 7 模块并观察 3D 挂件变化。';
    fitterBodyEl.appendChild(p);
    return;
  }

  const def = currentState.unitTypes[slot.typeId]!;
  const curMods = liveModules.get(slot.id) ?? [];
  fitterTitleEl.textContent = `试衣间 · ${slot.label}`;

  // 一键套装预设
  const presets = FRAME_PRESETS[slot.typeId] ?? [];
  if (presets.length > 0) {
    const pBlock = document.createElement('div');
    pBlock.className = 'slot-block';
    const pLab = document.createElement('div');
    pLab.className = 'slot-label';
    pLab.textContent = '一键套装预设';
    pBlock.appendChild(pLab);

    const row = document.createElement('div');
    row.className = 'preset-row';
    for (const preset of presets) {
      const btn = document.createElement('button');
      btn.className = 'chip';
      btn.textContent = preset.name;
      btn.addEventListener('click', () => {
        liveModules.set(slot.id, [...preset.mods]);
        redraw();
      });
      row.appendChild(btn);
    }
    pBlock.appendChild(row);
    fitterBodyEl.appendChild(pBlock);
  }

  // 每个槽位的独立下拉框（支持 2 槽如 plate:2 / sub:2 / system:2 / device:2）
  const slotsDef = def.slots ?? {};
  for (const slotKey of SLOT_ORDER) {
    const cap = slotsDef[slotKey] ?? 0;
    if (cap <= 0) continue;
    const legal = legalModulesFor(slot.typeId, slotKey);
    const inSlot = curMods.filter((id) => MODULES[id]?.slot === slotKey);

    const block = document.createElement('div');
    block.className = 'slot-block';
    const lab = document.createElement('div');
    lab.className = 'slot-label';
    lab.innerHTML = `<span>${SLOT_NAME[slotKey]}</span><span>${inSlot.length}/${cap}</span>`;
    block.appendChild(lab);

    for (let idx = 0; idx < cap; idx++) {
      const sel = document.createElement('select');
      sel.className = 'slot-select';
      const emptyOpt = document.createElement('option');
      emptyOpt.value = '';
      emptyOpt.textContent = `（空置 ${SLOT_NAME[slotKey]} #${idx + 1}）`;
      sel.appendChild(emptyOpt);

      for (const m of legal) {
        const opt = document.createElement('option');
        opt.value = m.id;
        opt.textContent = `${m.name}（${m.cost}金 · 耗电 ${m.draw}）`;
        sel.appendChild(opt);
      }
      sel.value = inSlot[idx] ?? '';
      sel.addEventListener('change', () => {
        const others = (liveModules.get(slot.id) ?? []).filter((id) => MODULES[id]?.slot !== slotKey);
        const nextSlot = [...inSlot];
        nextSlot[idx] = sel.value;
        const cleaned = nextSlot.filter((v) => v && v.length > 0);
        liveModules.set(slot.id, [...others, ...cleaned]);
        redraw();
      });
      block.appendChild(sel);
    }

    fitterBodyEl.appendChild(block);
  }
}

function redraw(): void {
  currentState = buildEra7State();
  const view = playerView(currentState, 'A', true);
  const me: PlayerId = teamMode === 'DIM' || teamMode === 'VS' ? 'A' : teamMode;
  angled?.draw(view, {
    selectedId: selectedUnitId,
    selectedCityId: null,
    reach: [],
    targets: [],
    siegeTargets: [],
    placeable: [],
    threat: [],
    me,
  });
  syncMarkerOverlay();
  renderFitter();

  if (selectedUnitId) {
    const u = currentState.units.find((x) => x.id === selectedUnitId);
    if (u) {
      const def = currentState.unitTypes[u.type]!;
      const modNames = modulesOf(u).map((id) => MODULES[id]?.name ?? id);
      const modStr = def.armorFrame
        ? ` · 模块：${modNames.length > 0 ? modNames.join(' / ') : '裸素体（无模块）'}${simulateOffline ? ' [模拟断电]' : ''}`
        : '';
      inspectPill.textContent = `已选中：${def.name}（${def.cost} 金 · 血 ${def.maxHp} · 甲 ${def.armor} · 移 ${def.move}）${modStr}`;
    }
  }
}

function syncControls(): void {
  for (const btn of document.querySelectorAll<HTMLButtonElement>('[data-zoom]')) {
    btn.setAttribute('aria-pressed', String(Number(btn.dataset.zoom) === zoom));
  }
  for (const btn of document.querySelectorAll<HTMLButtonElement>('[data-team]')) {
    btn.setAttribute('aria-pressed', String(btn.dataset.team === teamMode));
  }
  toggleTagsBtn.setAttribute('aria-pressed', String(showTags));
  toggleOfflineBtn.setAttribute('aria-pressed', String(simulateOffline));
  markersEl.classList.toggle('hidden', !showTags);
}

for (const btn of document.querySelectorAll<HTMLButtonElement>('[data-zoom]')) {
  btn.addEventListener('click', () => {
    zoom = Number(btn.dataset.zoom);
    syncControls();
    applyStageTransform();
  });
}
for (const btn of document.querySelectorAll<HTMLButtonElement>('[data-team]')) {
  btn.addEventListener('click', () => {
    teamMode = btn.dataset.team as TeamMode;
    syncControls();
    redraw();
  });
}
toggleTagsBtn.addEventListener('click', () => {
  showTags = !showTags;
  syncControls();
});
toggleOfflineBtn.addEventListener('click', () => {
  simulateOffline = !simulateOffline;
  syncControls();
  redraw();
});
fitterToggleBtn.addEventListener('click', () => {
  const collapsed = fitterEl.classList.toggle('collapsed');
  fitterToggleBtn.textContent = collapsed ? '展开试衣间' : '收起';
});
for (const btn of document.querySelectorAll<HTMLButtonElement>('[data-cam]')) {
  btn.addEventListener('click', () => {
    if (!angled) return;
    const action = btn.dataset.cam;
    if (action === 'reset') {
      angled.resetCamera();
      panX = 0;
      panY = 0;
      applyStageTransform();
    } else {
      const cur = angled.getCamera();
      const delta = action === 'left' ? -Math.PI / 4 : Math.PI / 4;
      angled.setCamera({ yaw: cur.yaw + delta });
      syncMarkerOverlay();
    }
  });
}

let dragMode: null | {
  kind: 'orbit' | 'pan';
  id: number;
  x: number;
  y: number;
  yaw: number;
  tilt: number;
  panX: number;
  panY: number;
  moved: boolean;
} = null;
let orbitRaf = 0;
let pendingCam: { yaw: number; tilt: number } | null = null;

viewport.addEventListener('contextmenu', (e) => e.preventDefault());
viewport.addEventListener('mousedown', (e) => {
  if (e.button === 1) e.preventDefault();
});

viewport.addEventListener('pointerdown', (e) => {
  if (!angled) return;
  if ((e.target as HTMLElement | null)?.closest('.fitter')) return;
  if (e.button === 1 || e.button === 2) {
    e.preventDefault();
    const cur = angled.getCamera();
    dragMode = {
      kind: 'orbit',
      id: e.pointerId,
      x: e.clientX,
      y: e.clientY,
      yaw: cur.yaw,
      tilt: cur.tilt,
      panX,
      panY,
      moved: false,
    };
    viewport.setPointerCapture?.(e.pointerId);
    viewport.classList.add('is-panning');
  } else if (e.button === 0 && zoom > 1) {
    dragMode = {
      kind: 'pan',
      id: e.pointerId,
      x: e.clientX,
      y: e.clientY,
      yaw: 0,
      tilt: 0,
      panX,
      panY,
      moved: false,
    };
    viewport.setPointerCapture?.(e.pointerId);
    viewport.classList.add('is-panning');
  }
});

viewport.addEventListener('pointermove', (e) => {
  if (!dragMode || e.pointerId !== dragMode.id || !angled) return;
  const dx = e.clientX - dragMode.x;
  const dy = e.clientY - dragMode.y;
  if (!dragMode.moved && Math.abs(dx) + Math.abs(dy) >= 4) dragMode.moved = true;
  if (dragMode.kind === 'orbit') {
    pendingCam = { yaw: dragMode.yaw - dx * 0.0052, tilt: dragMode.tilt + dy * 0.0026 };
    if (!orbitRaf) {
      orbitRaf = requestAnimationFrame(() => {
        orbitRaf = 0;
        if (pendingCam) {
          angled.setCamera(pendingCam);
          pendingCam = null;
          syncMarkerOverlay();
        }
      });
    }
  } else {
    panX = dragMode.panX + dx;
    panY = dragMode.panY + dy;
    applyStageTransform();
  }
});

const endDrag = (e: PointerEvent): void => {
  if (!dragMode || e.pointerId !== dragMode.id) return;
  const wasMoved = dragMode.moved;
  dragMode = null;
  viewport.classList.remove('is-panning');
  if (viewport.hasPointerCapture?.(e.pointerId)) viewport.releasePointerCapture(e.pointerId);
  if (!wasMoved && e.button === 0) pickUnitAt(e.clientX, e.clientY);
};
viewport.addEventListener('pointerup', endDrag);
viewport.addEventListener('pointercancel', endDrag);

canvas.addEventListener('click', (e) => {
  if (zoom > 1) return;
  pickUnitAt(e.clientX, e.clientY);
});

function pickUnitAt(clientX: number, clientY: number): void {
  if (!angled) return;
  const cell = angled.pick(clientX, clientY);
  if (!cell) return;
  const hit = currentState.units.find((u) => u.x === cell.x && u.y === cell.y);
  if (!hit) return;
  selectedUnitId = hit.id;
  redraw();
}

buildTags();
syncControls();
redraw();
applyStageTransform();
new ResizeObserver(() => applyStageTransform()).observe(viewport);
