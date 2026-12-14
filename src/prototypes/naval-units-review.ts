import type { FixedMap } from '../core/fixed-maps.ts';
import { playerView } from '../core/fog.ts';
import { createMatch, DEFAULT_CONFIG } from '../core/setup.ts';
import type { GameState, PlayerId, Terrain, Unit } from '../core/types.ts';
import { createAngledBoard } from '../ui/angled-board.ts';
import { paintAngledUnit } from '../ui/angled-units.ts';

type TeamMode = PlayerId | 'VS' | 'DIM';
type BatchId = 'e23' | 'e4';

interface NavalReviewUnit {
  id: string;
  name: string;
  era: 2 | 3 | 4;
  tag: string;
  x: number;
  y: number;
  side: 'A' | 'B';
  land?: boolean;
  notes: string;
}

const BATCHES: Record<BatchId, { subtitle: string; startEra: number; units: readonly NavalReviewUnit[] }> = {
  e23: {
    subtitle: '时代 2~3 · 9 单位（古典桨帆 / 船坞 / 大航海风帆）',
    startEra: 3,
    units: [
      {
        id: 'nv-dock', name: '船坞', era: 2, tag: 'E2 · 临水建筑 · 120金', x: 2, y: 2, side: 'A', land: true,
        notes: '<strong>造船船坞：</strong>石砌木栈桥基座 + 半成品橡木船龙骨与肋骨骨架 + 倾斜 A 字木造吊臂与船坞战旗。',
      },
      {
        id: 'nv_dromon', name: '德罗蒙战舰', era: 2, tag: 'E2 · 攻19/射3 · 希腊火', x: 5, y: 4, side: 'A',
        notes: '<strong>拜占庭希腊火战舰：</strong>双桅斜挂三角拉丁帆 + 舰舯木战楼 + 舰艏青铜虹吸管喷吐炽焰 + 双排长桨。',
      },
      {
        id: 'nv_galley', name: '桨帆船', era: 2, tag: 'E2 · 攻18/射2 · 撞角', x: 9, y: 4, side: 'B',
        notes: '<strong>古典撞角桨船：</strong>单桅宽幅横方帆（阵营横纹带）+ 天鹅颈翘尾 + 水线重青铜撞角 + 盾排与长桨。',
      },
      {
        id: 'nv_carrack', name: '卡拉克帆船', era: 3, tag: 'E3 · 84血 · 高楼大腹', x: 2, y: 7, side: 'A',
        notes: '<strong>早期远洋大帆船：</strong>标志性高前楼 + 深 U 船舯 + 极高尾楼与尾灯，大腹圆船身 + 宽端十字主方帆。',
      },
      {
        id: 'nv_treasure_ship', name: '宝船', era: 3, tag: 'E3 · 135血 · 东方巨舰', x: 6, y: 7, side: 'A',
        notes: '<strong>明代郑和巨型福船：</strong>朱漆乌木宽体船身 + 双檐碧瓦飞檐明代尾楼 + 4 面竹骨硬帆与长条龙旗。',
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
    ],
  },
  e4: {
    subtitle: '时代 4 · 8 单位（蒸汽铁甲 / 造船厂 / 潜艇 / 水雷战）',
    startEra: 4,
    units: [
      {
        id: 'nv-shipyard', name: '造船厂', era: 4, tag: 'E4 · 造船建筑 · 260金', x: 2, y: 2, side: 'A', land: true,
        notes: '<strong>工业蒸汽造船厂：</strong>混凝土干船坞台基 + 红砖蒸汽锅炉工棚与冒烟砖囱 + 钢桁架龙门起重机 + 滑道在建铁甲船壳。',
      },
      {
        id: 'nv_frigate', name: '护卫舰', era: 4, tag: 'E4 · 移6/攻30×2 · 蒸汽二动', x: 5, y: 4, side: 'A',
        notes: '<strong>蒸汽螺旋桨护卫舰：</strong>修长黑铁白带高速舰体 + 双座后倾赭黄烟囱 + 双辅帆桅杆 + 前后带盾速射主炮（呼应 2 连击）。',
      },
      {
        id: 'nv_monitor', name: '浅水重炮舰', era: 4, tag: 'E4 · 攻50/甲10 · 溅射岸轰', x: 9, y: 4, side: 'B',
        notes: '<strong>铁甲重炮浮台（莫尼特型）：</strong>极低矮宽厚贴水铁筏甲板 + 舯部巨型圆柱旋转装甲炮塔与双联超大口径岸轰重炮。',
      },
      {
        id: 'nv_torpedo_boat', name: '鱼雷艇', era: 4, tag: 'E4 · 150金/移6/攻38破甲', x: 2, y: 7, side: 'A',
        notes: '<strong>高速蒸汽鱼雷艇：</strong>短小极低龟背破浪艇身 + 强劲白色 V 字浪花 + 大倾角细烟囱 + 舯后旋转鱼雷管与黄铜鱼雷弹头。',
      },
      {
        id: 'nv_minelayer', name: '布雷舰', era: 4, tag: 'E4 · 110血/甲8 · 自动布雷', x: 6, y: 7, side: 'B',
        notes: '<strong>装甲布雷舰：</strong>敦实高舷船体 + 前置舰桥让出宽平后甲板 + 双铁轨列装三枚黑铁触角水雷与舰尾滑槽投放雷。',
      },
      {
        id: 'nv_minesweeper', name: '扫雷舰', era: 4, tag: 'E4 · 视野6 · 扫雷/反潜', x: 10, y: 7, side: 'A',
        notes: '<strong>护航扫雷舰：</strong>高飘抗浪舰艏 + 高耸鸦巢瞭望桅（视野 6）+ 舰尾扫雷绞车/A字吊架拖曳橙色扫雷浮标与舰艏声纳波纹。',
      },
      {
        id: 'nv_submarine', name: '潜艇', era: 4, tag: 'E4 · 攻62/射3 · 潜航偷袭', x: 4, y: 10, side: 'B',
        notes: '<strong>一战 U 艇：</strong>半潜涌浪暗影轮廓 + 窄长鞍形水舱艇体 + 舰艏破网锯齿与甲板炮 + 铆钉圆筒指挥塔与双潜望镜。',
      },
      {
        id: 'nv_transport', name: '运输舰', era: 4, tag: 'E4 · 110血/甲8 · 5舱位运兵', x: 9, y: 10, side: 'A',
        notes: '<strong>大型蒸汽运兵运输舰：</strong>宽大高舷商船钢壳 + 白色双层中央舰桥与橙色救生艇 + 前后双吊杆桅柱与帆布军资货舱。',
      },
    ],
  },
};

const MAP_W = 13;
const MAP_H = 13;

function cellChar(x: number, y: number): string {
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

function buildState(batchId: BatchId, teamMode: TeamMode): GameState {
  const batch = BATCHES[batchId];
  const map: FixedMap = {
    id: `prototype-naval-${batchId}`,
    name: `海军精审图 (${batchId})`,
    w: MAP_W,
    h: MAP_H,
    rows: Array.from({ length: MAP_H }, (_, y) => Array.from({ length: MAP_W }, (_, x) => cellChar(x, y)).join('')),
    citiesA: [{ x: 10, y: 0 }],
    citiesB: [{ x: 0, y: 0 }],
  };
  const match = createMatch(
    { ...DEFAULT_CONFIG, fixedMap: map, size: MAP_W, startEra: batch.startEra, expansionIds: ['naval'] },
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
  const units: Unit[] = batch.units.map((u) => {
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
const batchSubEl = document.querySelector<HTMLElement>('#batch-sub');

const angled = createAngledBoard(canvas);

const initialBatch = (new URLSearchParams(location.search).get('batch') === 'e23' ? 'e23' : 'e4') as BatchId;
let batchId: BatchId = initialBatch;
let teamMode: TeamMode = 'A';
let facing: 1 | -1 = 1;
let zoom = 1;
let showTags = true;
let activeId = BATCHES[batchId].units[0]!.id;

function paintCloseup(targetCanvas: HTMLCanvasElement, meta: NavalReviewUnit, drawScale: number, cx: number, cy: number): void {
  const ctx = targetCanvas.getContext('2d')!;
  const w = targetCanvas.width;
  const h = targetCanvas.height;
  ctx.clearRect(0, 0, w, h);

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
  const batch = BATCHES[batchId];
  const units = batch.units;
  if (!units.some(u => u.id === activeId)) activeId = units[0]!.id;
  if (batchSubEl) batchSubEl.textContent = batch.subtitle;
  document.querySelectorAll('[data-batch]').forEach(b => b.setAttribute('aria-pressed', String((b as HTMLElement).dataset.batch === batchId)));

  const state = buildState(batchId, teamMode);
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

  markersEl.innerHTML = '';
  if (showTags && angled) {
    const cw = canvas.clientWidth;
    const ch = canvas.clientHeight;
    for (const u of units) {
      const [rx, ry] = angled.marker(u.x, u.y, 1, 2);
      const el = document.createElement('div');
      el.className = 'marker';
      el.style.left = `${rx * cw}px`;
      el.style.top = `${ry * ch}px`;
      el.textContent = `E${u.era} ${u.name}`;
      markersEl.appendChild(el);
    }
  }

  stripEl.innerHTML = units.map(u =>
    `<button class="unit-chip" data-pick="${u.id}" aria-pressed="${u.id === activeId}">E${u.era} · ${u.name}</button>`,
  ).join('');

  const meta = units.find(u => u.id === activeId) ?? units[0]!;
  closeupBox.classList.toggle('is-land', !!meta.land);
  paintCloseup(closeupCanvas, meta, 9.2, 280, 345);
  cardTitle.textContent = meta.name;
  cardTag.textContent = meta.tag;
  cardNotes.innerHTML = meta.notes;

  galleryEl.innerHTML = units.map(u =>
    `<button class="mini-card${u.id === activeId ? ' is-active' : ''}" data-pick="${u.id}">
      <canvas width="180" height="148" data-thumb="${u.id}"></canvas>
      <span>${u.name}</span></button>`,
  ).join('');
  for (const u of units) {
    const c = galleryEl.querySelector<HTMLCanvasElement>(`canvas[data-thumb="${u.id}"]`);
    if (c) paintCloseup(c, u, 3.3, 90, 114);
  }
}

document.addEventListener('click', (e) => {
  const btn = (e.target as HTMLElement).closest<HTMLElement>('button');
  if (!btn) return;
  if (btn.dataset.batch) {
    batchId = btn.dataset.batch as BatchId;
    activeId = BATCHES[batchId].units[0]!.id;
    render();
  } else if (btn.dataset.team) {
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
