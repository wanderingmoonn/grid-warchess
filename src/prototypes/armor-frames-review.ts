import type { FixedMap } from '../core/fixed-maps.ts';
import { playerView } from '../core/fog.ts';
import { createMatch, DEFAULT_CONFIG } from '../core/setup.ts';
import type { GameState, PlayerId, Terrain, Unit } from '../core/types.ts';
import { createAngledBoard } from '../ui/angled-board.ts';
import { getAngledUnitTeamPalette } from '../ui/angled-units.ts';
import { SDEX_MECHA_FRAME_SPECS } from '../ui/angled-units-mecha-frames.ts';

type TeamMode = PlayerId | 'DIM';

const MAP_W = 10;
const MAP_H = 10;

function cellChar(x: number, y: number): string {
  if (y >= 8 && x >= 3 && x <= 6) return y === 8 ? 's' : '~';
  if (y >= 2 && y <= 6 && x >= 4 && x <= 7) return x >= 6 ? 'P' : 'h';
  return '.';
}

const CHAR_TO_TERRAIN: Record<string, Terrain> = {
  '.': 'plain',
  h: 'hill',
  P: 'plateau',
  '~': 'water',
  s: 'shallow',
};

let teamMode: TeamMode = 'A';
let studioZoom = 7.5;
let boardZoom = 1;
let flipFacing = false;

function buildBoardState(): GameState {
  const map: FixedMap = {
    id: 'prototype-nightingale-swarm-review',
    name: '蜂群母体夜莺原型实机对照',
    w: MAP_W,
    h: MAP_H,
    rows: Array.from({ length: MAP_H }, (_, y) =>
      Array.from({ length: MAP_W }, (_, x) => cellChar(x, y)).join('')),
    citiesA: [{ x: 1, y: 8 }],
    citiesB: [{ x: 8, y: 8 }],
  };

  const match = createMatch(
    {
      ...DEFAULT_CONFIG,
      fixedMap: map,
      size: MAP_W,
      startEra: 8,
      expansionIds: ['height-terrain', 'armor-era7', 'armor-era8'],
    },
    20261127,
    {},
  );
  match.fog = false;

  for (let y = 0; y < match.h; y++) {
    for (let x = 0; x < match.w; x++) {
      const tile = match.tiles[y * match.w + x];
      if (tile) tile.terrain = CHAR_TO_TERRAIN[cellChar(x, y)] ?? 'plain';
    }
  }
  match.cities.forEach((city) => {
    city.era = 8;
  });

  const def = match.unitTypes.armor_swarm!;
  const primaryOwner: PlayerId = teamMode === 'DIM' ? 'A' : teamMode;
  const secondaryOwner: PlayerId = primaryOwner === 'A' ? 'B' : 'A';

  const units: Unit[] = [
    {
      id: 'swarm-a',
      owner: primaryOwner,
      type: 'armor_swarm',
      x: 3,
      y: 4,
      hp: def.maxHp,
      kills: 0,
      moved: teamMode === 'DIM',
      acted: teamMode === 'DIM',
      modules: [],
    },
    {
      id: 'swarm-b',
      owner: secondaryOwner,
      type: 'armor_swarm',
      x: 6,
      y: 4,
      hp: def.maxHp,
      kills: 0,
      moved: false,
      acted: false,
      modules: [],
    },
  ];
  match.units = units;
  return match;
}

const studioCanvas = document.querySelector<HTMLCanvasElement>('#studio-canvas')!;
const boardCanvas = document.querySelector<HTMLCanvasElement>('#review-board')!;
const stageEl = document.querySelector<HTMLElement>('#stage')!;
const flipBtn = document.querySelector<HTMLButtonElement>('#flip-facing')!;

const angled = createAngledBoard(boardCanvas, new URL('../../', document.baseURI).href);

function drawStudio(): void {
  const dpr = Math.min(2, window.devicePixelRatio || 1);
  const cssW = Math.max(320, Math.round(studioCanvas.clientWidth || 640));
  const cssH = Math.max(320, Math.round(studioCanvas.clientHeight || 560));
  if (studioCanvas.width !== cssW * dpr || studioCanvas.height !== cssH * dpr) {
    studioCanvas.width = cssW * dpr;
    studioCanvas.height = cssH * dpr;
  }
  const ctx = studioCanvas.getContext('2d');
  if (!ctx) return;
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.clearRect(0, 0, cssW, cssH);

  const cx = cssW * 0.52;
  // 头胸特写模式把垂直锚点下移，对准头部/护颈/肩翼
  const cy = studioZoom >= 10 ? cssH * 0.88 : studioZoom >= 7 ? cssH * 0.72 : cssH * 0.68;

  // 模型工作室圆盘底座
  ctx.beginPath();
  ctx.ellipse(cx, cy + 12, Math.min(cssW * 0.32, 190), 34, 0, 0, Math.PI * 2);
  ctx.fillStyle = 'rgba(42, 58, 72, 0.10)';
  ctx.fill();
  ctx.strokeStyle = 'rgba(72, 168, 210, 0.36)';
  ctx.lineWidth = 1.4;
  ctx.stroke();

  const spec = SDEX_MECHA_FRAME_SPECS.armor_swarm;
  if (!spec) return;
  const owner: PlayerId = teamMode === 'DIM' ? 'A' : teamMode;
  const dim = teamMode === 'DIM';
  const pal = getAngledUnitTeamPalette(owner, dim);

  ctx.save();
  ctx.translate(cx, cy);
  ctx.scale(studioZoom, studioZoom);
  spec.paint(ctx, pal, {
    typeId: 'armor_swarm',
    owner,
    hp: 312,
    maxHp: 312,
    selected: false,
    target: false,
    dim,
    isMine: true,
    spent: dim,
    moved: dim,
    airborne: true,
    scale: studioZoom,
    x: cx,
    y: cy,
    facing: flipFacing ? -1 : 1,
    modules: [],
  });
  ctx.restore();
}

function drawBoard(): void {
  const state = buildBoardState();
  const view = playerView(state, 'A', true);
  const me: PlayerId = teamMode === 'DIM' ? 'A' : teamMode;
  angled?.draw(view, {
    selectedId: null,
    selectedCityId: null,
    reach: [],
    targets: [],
    siegeTargets: [],
    placeable: [],
    threat: [],
    me,
  });
  stageEl.style.transform = `scale(${boardZoom})`;
}

function redraw(): void {
  drawStudio();
  drawBoard();
}

function syncButtons(): void {
  for (const btn of document.querySelectorAll<HTMLButtonElement>('[data-team]')) {
    btn.setAttribute('aria-pressed', String(btn.dataset.team === teamMode));
  }
  for (const btn of document.querySelectorAll<HTMLButtonElement>('[data-studio-zoom]')) {
    btn.setAttribute('aria-pressed', String(Number(btn.dataset.studioZoom) === studioZoom));
  }
  for (const btn of document.querySelectorAll<HTMLButtonElement>('[data-board-zoom]')) {
    btn.setAttribute('aria-pressed', String(Number(btn.dataset.boardZoom) === boardZoom));
  }
  flipBtn.setAttribute('aria-pressed', String(flipFacing));
}

for (const btn of document.querySelectorAll<HTMLButtonElement>('[data-team]')) {
  btn.addEventListener('click', () => {
    teamMode = btn.dataset.team as TeamMode;
    syncButtons();
    redraw();
  });
}
for (const btn of document.querySelectorAll<HTMLButtonElement>('[data-studio-zoom]')) {
  btn.addEventListener('click', () => {
    studioZoom = Number(btn.dataset.studioZoom);
    syncButtons();
    drawStudio();
  });
}
for (const btn of document.querySelectorAll<HTMLButtonElement>('[data-board-zoom]')) {
  btn.addEventListener('click', () => {
    boardZoom = Number(btn.dataset.boardZoom);
    syncButtons();
    stageEl.style.transform = `scale(${boardZoom})`;
  });
}
flipBtn.addEventListener('click', () => {
  flipFacing = !flipFacing;
  syncButtons();
  drawStudio();
});
for (const btn of document.querySelectorAll<HTMLButtonElement>('[data-cam]')) {
  btn.addEventListener('click', () => {
    if (!angled) return;
    const action = btn.dataset.cam;
    if (action === 'reset') {
      angled.resetCamera();
    } else {
      const cur = angled.getCamera();
      angled.setCamera({ yaw: cur.yaw + (action === 'left' ? -Math.PI / 4 : Math.PI / 4) });
    }
  });
}

syncButtons();
redraw();
new ResizeObserver(() => drawStudio()).observe(studioCanvas.parentElement!);
