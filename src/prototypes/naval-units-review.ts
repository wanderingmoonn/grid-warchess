import type { FixedMap } from '../core/fixed-maps.ts';
import { playerView } from '../core/fog.ts';
import { createMatch, DEFAULT_CONFIG } from '../core/setup.ts';
import type { GameState, PlayerId, Terrain, Unit } from '../core/types.ts';
import { createAngledBoard } from '../ui/angled-board.ts';
import { paintAngledUnit } from '../ui/angled-units.ts';

type TeamMode = PlayerId | 'VS' | 'DIM';

interface NavalReviewUnit {
  id: string;
  name: string;
  era: 2 | 3;
  tag: string;
  x: number;
  y: number;
  side: 'A' | 'B';
  land?: boolean;
  notes: string;
}

const UNITS: readonly NavalReviewUnit[] = [
  // 时代 2（3 个）：陆岸船坞 + 近海双战舰
  {
    id: 'nv-dock', name: '船坞', era: 2, tag: 'E2 · 临水建筑 · 130金', x: 2, y: 2, side: 'A', land: true,
    notes: '<strong>造船船坞：</strong>石砌木栈桥基座 + 半成品橡木船龙骨与肋骨骨架 + 倾斜 A 字木造吊臂与船坞战旗。',
  },
  {
    id: 'nv_dromon', name: '德罗蒙战舰', era: 2, tag: 'E2 · 攻19/射3 · 希腊火', x: 5, y: 4, side: 'A',
    notes: '<strong>拜占庭希腊火战舰：</strong>双桅斜挂三角拉丁帆 + 舰舯木战楼 + 舰艏青铜虹吸管喷吐炽焰 + 双排长桨。',
  },
  {
    id: 'nv_galley', name: '桨帆船', era: 2, tag: 'E2 · 攻18/射2 · 撞角', x: 9, y: 4, side: 'B',
    notes: '<strong>古典撞角桨船：</strong>单桅宽幅横方帆（阵营横纹带）+ 天鹅颈翘尾 + 水线重青铜撞角 + 彩绘海眼与盾排。',
  },
  // 时代 3（6 个）：大航海风帆 & 东方宝船 & 朝鲜龟船 & 火船
  {
    id: 'nv_carrack', name: '卡拉克帆船', era: 3, tag: 'E3 · 84血 · 高楼大腹', x: 2, y: 7, side: 'A',
    notes: '<strong>早期远洋大帆船：</strong>标志性高前楼 + 深 U 船舯 + 极高尾楼与尾灯，大腹圆船身 + 阵营十字主方帆。',
  },
  {
    id: 'nv_treasure_ship', name: '宝船', era: 3, tag: 'E3 · 135血 · 东方巨舰', x: 6, y: 7, side: 'A',
    notes: '<strong>明代郑和巨型福船：</strong>朱漆乌木宽体船身 + 碧瓦飞檐明代尾楼 + 4 面竹骨硬帆与长条龙旗。',
  },
  {
    id: 'nv_fireship', name: '火船', era: 3, tag: 'E3 · 攻40 · 纵火自爆', x: 10, y: 7, side: 'B',
    notes: '<strong>纵火自爆船：</strong>焦黑轻快木船 + 船舱火药桶油桶 + 船艏冲天烈焰烧穿残帆与翻滚黑烟。',
  },
  {
    id: 'nv_galleon', name: '盖伦帆船', era: 3, tag: 'E3 · 攻33/射3 · 黄金战舰', x: 2, y: 10, side: 'A',
    notes: '<strong>西班牙黄金战舰：</strong>低矮前伸尖首斜桅 + 高耸多层鎏金花窗尾楼 + 双层明黄炮甲板带 + 三桅双层白帆。',
  },
  {
    id: 'nv_turtle_ship', name: '龟船', era: 3, tag: 'E3 · 88血/攻34 · 铁甲近战', x: 6, y: 10, side: 'B',
    notes: '<strong>铁甲龟船：</strong>无帆低矮重甲轮廓 + 六角铁甲穹顶龟背满布防登船铁锥 + 咆哮鎏金龙头喷火与划桨。',
  },
  {
    id: 'nv_sailing_frigate', name: '风帆巡航舰', era: 3, tag: 'E3 · 高速巡洋 · 射3', x: 10, y: 10, side: 'A',
    notes: '<strong>轻快单层炮巡航舰：</strong>修长黑漆低矮船身 + 单条纳尔逊白炮甲板带 + 三根微后倾高耸帆桅与双三角前帆。',
  },
];

const MAP_W = 13;
const MAP_H = 13;

function cellChar(x: number, y: number): string {
  // 北岸陆地与浅滩（y = 0..2），供船坞建造与海岸过渡
  if (y <= 1) return x <= 5 ? '.' : 'h';
  if (y === 2) return x <= 4 ? '.' : 's';
  if (y === 3 && x <= 4) return 's';
  return '~';
}

const CHAR_TO_TERRAIN: Record<string, Terrain> = {
  '.': 'plain',
  h: 'hill',
  s: 'shallow',
  '~': 'water',
};

function buildState(teamMode: TeamMode): GameState {
  const map: FixedMap = {
    id: 'prototype-naval-e23',
    name: '海军时代 2~3 海岸精审图',
    w: MAP_W,
    h: MAP_H,
    rows: Array.from({ length: MAP_H }, (_, y) => Array.from({ length: MAP_W }, (_, x) => cellChar(x, y)).join('')),
    citiesA: [{ x: 10, y: 0 }],
    citiesB: [{ x: 0, y: 0 }],
  };
  const match = createMatch(
    { ...DEFAULT_CONFIG, fixedMap: map, size: MAP_W, startEra: 3, expansionIds: ['naval'] },
    20261214,
    {},
  );
  match.fog = false;
  for (let y = 0; y < match.h; y++) {
    for (let x = 0; x < match.w; x++) {
      const tile = match.tiles[y * match.w + x];
      if (tile) tile.terrain = CHAR_TO_TERRAIN[cellChar(x, y)] ?? 'water';
    }
  }
  match.cities = [];
  const units: Unit[] = UNITS.map((u) => {
    const def = match.unitTypes[u.id]!;
    const owner: PlayerId = teamMode === 'DIM' ? 'A' : teamMode === 'VS' ? u.side : teamMode;
    return {
      id: `rev-${u.id}`,
      owner,
      type: u.id,
      x: u.x,
      y: u.y,
      hp: def.maxHp,
      kills: 0,
      moved: teamMode === 'DIM',
      acted: teamMode === 'DIM',
    };
  });
  match.units = units;
  return match;
}

const canvas = document.querySelector<HTMLCanvasElement>('#naval-board')!;
const stage = document.querySelector<HTMLElement>('#stage')!;
const markersEl = document.querySelector<HTMLElement>('#markers')!;
const stripEl = document.querySelector<HTMLElement>('#unit-strip')!;
const closeupBox = document.querySelector<HTMLElement>('#closeup-box')!;
const closeupCanvas = document.querySelector<HTMLCanvasElement>('#closeup-canvas')!;
const cardTitle = document.querySelector<HTMLElement>('#card-title')!;
const cardTag = document.querySelector<HTMLElement>('#card-tag')!;
const cardNotes = document.querySelector<HTMLElement>('#card-notes')!;
const galleryEl = document.querySelector<HTMLElement>('#grid-gallery')!;
const toggleTagsBtn = document.querySelector<HTMLButtonElement>('#toggle-tags')!;

const angled = createAngledBoard(canvas);

let teamMode: TeamMode = 'A';
let facing: 1 | -1 = 1;
let zoom = 1;
let showTags = true;
let activeId = UNITS[0]!.id;

function paintCloseup(targetCanvas: HTMLCanvasElement, meta: NavalReviewUnit, drawScale: number, cx: number, cy: number): void {
  const ctx = targetCanvas.getContext('2d')!;
  const w = targetCanvas.width;
  const h = targetCanvas.height;
  ctx.clearRect(0, 0, w, h);

  // 背景水波或海岸草地微纹理
  const grad = ctx.createLinearGradient(0, 0, 0, h);
  if (meta.land) {
    grad.addColorStop(0, '#c6cfa9');
    grad.addColorStop(1, '#93a179');
  } else {
    grad.addColorStop(0, '#3a789e');
    grad.addColorStop(1, '#1c4d70');
  }
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, w, h);

  if (!meta.land) {
    ctx.strokeStyle = 'rgba(220, 244, 255, 0.14)';
    ctx.lineWidth = 2;
    for (let y = 36; y < h; y += 36) {
      ctx.beginPath();
      ctx.moveTo(16, y);
      ctx.quadraticCurveTo(w * 0.5, y + 6, w - 16, y - 2);
      ctx.stroke();
    }
  }

  const owner: PlayerId = teamMode === 'DIM' ? 'A' : teamMode === 'VS' ? meta.side : teamMode;
  paintAngledUnit(ctx, {
    typeId: meta.id,
    owner,
    hp: 100,
    maxHp: 100,
    selected: false,
    target: false,
    dim: teamMode === 'DIM',
    isMine: owner === 'A',
    spent: teamMode === 'DIM',
    moved: false,
    airborne: false,
    scale: drawScale,
    x: cx,
    y: cy,
    facing,
  });
}

function render(): void {
  const state = buildState(teamMode);
  const view = playerView(state, 'A', true);
  const me: PlayerId = teamMode === 'DIM' || teamMode === 'VS' ? 'A' : teamMode;
  const activeUnit = state.units.find(u => u.type === activeId) ?? null;

  angled?.draw(view, {
    selectedId: activeUnit?.id ?? null,
    selectedCityId: null,
    reach: [],
    targets: [],
    siegeTargets: [],
    placeable: [],
    threat: [],
    me,
  });

  stage.style.transform = `scale(${zoom})`;

  // 棋盘标签
  markersEl.innerHTML = '';
  if (showTags && angled) {
    const cw = canvas.clientWidth;
    const ch = canvas.clientHeight;
    for (const u of UNITS) {
      const [rx, ry] = angled.marker(u.x, u.y, 1, 2);
      const el = document.createElement('div');
      el.className = 'marker';
      el.style.left = `${rx * cw}px`;
      el.style.top = `${ry * ch}px`;
      el.textContent = `E${u.era} ${u.name}`;
      markersEl.appendChild(el);
    }
  }

  // 顶部单位芯片
  stripEl.innerHTML = UNITS.map(u =>
    `<button class="unit-chip" data-pick="${u.id}" aria-pressed="${u.id === activeId}">E${u.era} · ${u.name}</button>`,
  ).join('');

  // 右侧大图精审
  const meta = UNITS.find(u => u.id === activeId) ?? UNITS[0]!;
  closeupBox.classList.toggle('is-land', !!meta.land);
  paintCloseup(closeupCanvas, meta, 9.2, 280, 345);
  cardTitle.textContent = meta.name;
  cardTag.textContent = meta.tag;
  cardNotes.innerHTML = meta.notes;

  // 九宫格对比缩略图
  galleryEl.innerHTML = UNITS.map(u =>
    `<button class="mini-card${u.id === activeId ? ' is-active' : ''}" data-pick="${u.id}">
      <canvas width="180" height="148" data-thumb="${u.id}"></canvas>
      <span>${u.name}</span></button>`,
  ).join('');
  for (const u of UNITS) {
    const c = galleryEl.querySelector<HTMLCanvasElement>(`canvas[data-thumb="${u.id}"]`);
    if (c) paintCloseup(c, u, 3.3, 90, 114);
  }
}

document.addEventListener('click', (e) => {
  const btn = (e.target as HTMLElement).closest<HTMLElement>('button');
  if (!btn) return;
  if (btn.dataset.team) {
    teamMode = btn.dataset.team as TeamMode;
    document.querySelectorAll('[data-team]').forEach(b => b.setAttribute('aria-pressed', String((b as HTMLElement).dataset.team === teamMode)));
    render();
  } else if (btn.dataset.facing) {
    facing = Number(btn.dataset.facing) as 1 | -1;
    document.querySelectorAll('[data-facing]').forEach(b => b.setAttribute('aria-pressed', String((b as HTMLElement).dataset.facing === String(facing))));
    render();
  } else if (btn.dataset.zoom) {
    zoom = Number(btn.dataset.zoom);
    document.querySelectorAll('[data-zoom]').forEach(b => b.setAttribute('aria-pressed', String((b as HTMLElement).dataset.zoom === String(zoom))));
    render();
  } else if (btn === toggleTagsBtn) {
    showTags = !showTags;
    toggleTagsBtn.setAttribute('aria-pressed', String(showTags));
    render();
  } else if (btn.dataset.pick) {
    activeId = btn.dataset.pick;
    render();
  }
});

render();
