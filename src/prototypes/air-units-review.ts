import type { FixedMap } from '../core/fixed-maps.ts';
import { playerView } from '../core/fog.ts';
import { createMatch, DEFAULT_CONFIG } from '../core/setup.ts';
import type { GameState, PlayerId, Terrain, Unit } from '../core/types.ts';
import { createAngledBoard } from '../ui/angled-board.ts';
import { paintAngledUnit } from '../ui/angled-units.ts';

type TeamMode = PlayerId | 'VS' | 'DIM';
type BatchId = 'e45' | 'e6';

interface AirReviewUnit {
  id: string;
  name: string;
  era: 4 | 5 | 6;
  tag: string;
  x: number;
  y: number;
  side: 'A' | 'B';
  overWater?: boolean;
  notes: string;
}

const E45_UNITS: readonly AirReviewUnit[] = [
  {
    id: 'af_balloon', name: '侦察气球', era: 4, tag: 'E4 · 90金/视野9 · 系留观测', x: 2, y: 2, side: 'A',
    notes: '<strong>一战卡阔式侦察气球：</strong>饱满亚麻流线气囊 + 三叶尾稳定气囊 + 阵营腰带 + 悬吊柳编观测吊篮与系留钢索。',
  },
  {
    id: 'af_scout', name: '侦察机', era: 4, tag: 'E4 · 150金/视野10 · 伞翼高单翼', x: 6, y: 2, side: 'A',
    notes: '<strong>一战伞翼长距侦察机：</strong>超长高展弦比单层亚麻伞翼 + 暖木双座骨架机身 + 后座照相机观测员与细钢丝起落架。',
  },
  {
    id: 'af_biplane', name: '双翼战斗机', era: 4, tag: 'E4 · 移8/攻26 · 双翼格斗', x: 10, y: 2, side: 'B',
    notes: '<strong>一战双翼格斗战斗机：</strong>紧凑上下双层机翼 + 木支柱张线 + 鲜艳阵营机鼻罩与高垂尾 + 同步双机枪。',
  },
  {
    id: 'af_fighter', name: '活塞战斗机', era: 5, tag: 'E5 · 移9/制空+12 · 野马流线', x: 2, y: 6, side: 'A',
    notes: '<strong>二战银铝高速活塞战斗机：</strong>拉丝银铝流线机身 + 水滴气泡座舱盖 + 尖锐阵营桨帽与翼尖 + 高速旋转桨盘。',
  },
  {
    id: 'af_dive_bomber', name: '俯冲轰炸机', era: 5, tag: 'E5 · 攻62/反舰+12 · 斯图卡倒鸥翼', x: 6, y: 6, side: 'B',
    notes: '<strong>斯图卡倒鸥翼俯冲轰炸机：</strong>标志性倒鸥折翼 + 固定裤脚整流起落架 + 温室双座舱 + 机腹重型反舰炸弹俯冲姿态。',
  },
  {
    id: 'af_sturmovik', name: '强击机', era: 5, tag: 'E5 · 110血/甲7/对地+14 · 伊尔-2', x: 10, y: 6, side: 'A',
    notes: '<strong>伊尔-2 重甲强击机：</strong>绿褐迷彩粗壮装甲机身 + 机腹散热凸包 + 翼前双门 23mm 航炮 + 翼下 3 枚红头对地火箭弹。',
  },
  {
    id: 'af_heavy_bomber', name: '重型轰炸机', era: 5, tag: 'E5 · 160血/溅射1/破城 · B-17四发', x: 2, y: 10, side: 'A',
    notes: '<strong>B-17 四发重型轰炸机：</strong>全场最宽巨翼配四台引擎与四面旋转桨盘 + 玻璃投弹机鼻 + 机背球形炮塔与超高垂尾。',
  },
  {
    id: 'af_transport', name: '运输机', era: 5, tag: 'E5 · 120血/2舱位 · C-47空运', x: 6, y: 10, side: 'B',
    notes: '<strong>C-47 双发军用运输机：</strong>饱满圆润上绿下银货舱机身 + 诺曼底黑白空降识别条 + 整排伞兵舱窗与双大星型引擎。',
  },
  {
    id: 'af_naval_plane', name: '舰载机', era: 5, tag: 'E5 · 反舰+12/可上舰 · 深海蓝涂装', x: 10, y: 10, side: 'A', overWater: true,
    notes: '<strong>太平洋深海蓝舰载攻击机：</strong>深海蓝机身配亮黄机头环与折翼白条 + 机腹银铜航空反舰鱼雷 + 机尾着舰阻拦钩。',
  },
];

const E6_UNITS: readonly AirReviewUnit[] = [
  { id: 'af_jet', name: '喷气战斗机', era: 6, tag: 'E6 · 移12/制空+12 · 四代双垂尾', x: 2, y: 2, side: 'A', notes: '<strong>四代重型喷气战斗机：</strong>浅银蓝灰针状雷达鼻 + 大后掠梯形翼与翼尖导弹 + 双外倾垂尾 + 双发加力尾焰。' },
  { id: 'af_stealth', name: '隐身战斗机', era: 6, tag: 'E6 · 移12/隐身先手 · 五代暗炭折面', x: 6, y: 2, side: 'A', notes: '<strong>五代隐身战斗机：</strong>暗炭菱形锯齿折面机身与全内埋弹舱 + 金色隐身座舱盖 + 大外倾 V 垂尾。' },
  { id: 'af_attack_jet', name: '攻击机', era: 6, tag: 'E6 · 甲8/对地+14 · A-10 疣猪', x: 10, y: 2, side: 'B', notes: '<strong>A-10 攻击机：</strong>宽厚平直主翼挂满反坦导弹 + 尾背双高置涡扇引擎 + H 形双垂尾 + 机头加特林机炮。' },
  { id: 'af_heli', name: '武装直升机', era: 6, tag: 'E6 · 100血/对地+14 · 阿帕奇长弓', x: 2, y: 6, side: 'B', notes: '<strong>重型武装直升机：</strong>纵列双座机身 + 顶部巨幅半透明四叶旋转主旋翼与长弓雷达球 + 地狱火导弹与颌下链炮。' },
  { id: 'af_drone', name: '无人机', era: 6, tag: 'E6 · 视野11/280金 · MQ-9', x: 6, y: 6, side: 'A', notes: '<strong>察打一体无人机：</strong>袖珍白机身无窗 + 凸起卫星额头与青蓝光电球 + 极细长滑翔翼 + V 尾与尾推螺旋桨。' },
  { id: 'af_strategic', name: '战略轰炸机', era: 6, tag: 'E6 · 200血/溅射2/破城 · B-2', x: 10, y: 6, side: 'A', notes: '<strong>B-2 隐身飞翼战略轰炸机：</strong>全场最宽暗炭无尾锯齿 W 形飞翼 + 埋入式进气道 + 巨型蝠翼投影。' },
  { id: 'af_awacs', name: '预警机', era: 6, tag: 'E6 · 视野13/友军+2攻 · 巨型雷达盘', x: 2, y: 10, side: 'A', notes: '<strong>空中预警指挥机：</strong>洁白四发喷气大机身 + 机背支架巨型旋转雷达圆盘（青蓝扫描条与指挥波弧）。' },
  { id: 'af_ew', name: '电子战机', era: 6, tag: 'E6 · 移10/敌军-2攻 · 咆哮者干扰', x: 6, y: 10, side: 'B', notes: '<strong>双座电子战干扰机：</strong>深海蓝灰机身 + 翼下/机腹白橘色干扰吊舱 + 青紫电磁压制脉冲波。' },
  { id: 'af_heavy_transport', name: '重型运输机', era: 6, tag: 'E6 · 170血/4舱位 · C-17/运-20', x: 10, y: 10, side: 'A', overWater: true, notes: '<strong>战略重型运输机：</strong>肥硕鲸鱼高单翼巨腹机身 + 四台大涡扇引擎 + 超高 T 形尾翼与翼梢小翼。' },
];

const BATCHES: Record<BatchId, { subtitle: string; startEra: number; units: readonly AirReviewUnit[] }> = {
  e45: { subtitle: '首批 9 单位 · 时代 4 一战航空 + 时代 5 二战活塞机群', startEra: 5, units: E45_UNITS },
  e6: { subtitle: '第二批 9 单位 · 时代 6 现代喷气、隐身与特种机群', startEra: 6, units: E6_UNITS },
};

const MAP_W = 13;
const MAP_H = 13;

function cellChar(x: number, y: number): string {
  if (x >= 8 && y >= 8) return '~';
  if (x >= 7 && y >= 7) return 's';
  if (y <= 3 && x >= 7) return 'h';
  if (x <= 3 && y >= 4 && y <= 7) return 'f';
  return '.';
}

const CHAR_TO_TERRAIN: Record<string, Terrain> = {
  '.': 'plain',
  h: 'hill',
  f: 'forest',
  s: 'shallow',
  '~': 'water',
};

function buildState(batchId: BatchId, teamMode: TeamMode): GameState {
  const batch = BATCHES[batchId];
  const map: FixedMap = {
    id: `prototype-air-${batchId}`,
    name: `空军精审图 (${batchId})`,
    w: MAP_W,
    h: MAP_H,
    rows: Array.from({ length: MAP_H }, (_, y) => Array.from({ length: MAP_W }, (_, x) => cellChar(x, y)).join('')),
    citiesA: [{ x: 11, y: 0 }],
    citiesB: [{ x: 0, y: 0 }],
  };
  const match = createMatch(
    { ...DEFAULT_CONFIG, fixedMap: map, size: MAP_W, startEra: batch.startEra, expansionIds: ['air', 'pack-contemporary'] },
    20261214,
    {},
  );
  match.fog = false;
  for (let y = 0; y < match.h; y++) {
    for (let x = 0; x < match.w; x++) {
      const tile = match.tiles[y * match.w + x];
      if (tile) tile.terrain = CHAR_TO_TERRAIN[cellChar(x, y)] ?? 'plain';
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

const canvas = document.querySelector<HTMLCanvasElement>('#air-board')!;
const markersEl = document.querySelector<HTMLElement>('#markers')!;
const stripEl = document.querySelector<HTMLElement>('#unit-strip')!;
const closeupCanvas = document.querySelector<HTMLCanvasElement>('#closeup-canvas')!;
const cardTitle = document.querySelector<HTMLElement>('#card-title')!;
const cardTag = document.querySelector<HTMLElement>('#card-tag')!;
const cardNotes = document.querySelector<HTMLElement>('#card-notes')!;
const galleryEl = document.querySelector<HTMLElement>('#grid-gallery')!;
const toggleTagsBtn = document.querySelector<HTMLButtonElement>('#toggle-tags')!;
const batchSubEl = document.querySelector<HTMLElement>('#batch-sub');

const angled = createAngledBoard(canvas);

let batchId: BatchId = new URLSearchParams(location.search).get('batch') === 'e45' ? 'e45' : 'e6';
let teamMode: TeamMode = 'A';
let facing: 1 | -1 = 1;
let showTags = true;
let activeId = BATCHES[batchId].units[0]!.id;

function paintCloseup(targetCanvas: HTMLCanvasElement, meta: AirReviewUnit, drawScale: number, cx: number, cy: number): void {
  const ctx = targetCanvas.getContext('2d')!;
  const w = targetCanvas.width;
  const h = targetCanvas.height;
  ctx.clearRect(0, 0, w, h);

  // 空中高空蓝天到下方大地/海面的俯视渐变背景
  const grad = ctx.createLinearGradient(0, 0, 0, h);
  if (meta.overWater) {
    grad.addColorStop(0, '#5a9bc4');
    grad.addColorStop(0.55, '#3b79a1');
    grad.addColorStop(1, '#1e4d6d');
  } else {
    grad.addColorStop(0, '#78afd4');
    grad.addColorStop(0.42, '#a7cde0');
    grad.addColorStop(0.72, '#a6ba8d');
    grad.addColorStop(1, '#7e9468');
  }
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, w, h);

  // 淡淡高空云丝纹理
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.22)';
  ctx.lineWidth = 3;
  for (const [x0, y0, len] of [[30, 56, 120], [340, 88, 150], [110, 130, 90]] as const) {
    ctx.beginPath();
    ctx.moveTo(x0, y0);
    ctx.lineTo(x0 + len, y0);
    ctx.stroke();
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
    activity: teamMode === 'DIM' ? 'done' : 'ready',
    airborne: true,
    scale: drawScale,
    x: cx,
    y: cy,
    facing,
  });
}

function render(): void {
  const batch = BATCHES[batchId];
  const UNITS = batch.units;
  if (!UNITS.some(u => u.id === activeId)) activeId = UNITS[0]!.id;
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

  stripEl.innerHTML = UNITS.map(u =>
    `<button class="unit-chip" data-pick="${u.id}" aria-pressed="${u.id === activeId}">E${u.era} · ${u.name}</button>`,
  ).join('');

  const meta = UNITS.find(u => u.id === activeId) ?? UNITS[0]!;
  paintCloseup(closeupCanvas, meta, 8.6, 280, 290);
  cardTitle.textContent = meta.name;
  cardTag.textContent = meta.tag;
  cardNotes.innerHTML = meta.notes;

  galleryEl.innerHTML = UNITS.map(u =>
    `<button class="mini-card${u.id === activeId ? ' is-active' : ''}" data-pick="${u.id}">
      <canvas width="180" height="148" data-thumb="${u.id}"></canvas>
      <span>${u.name}</span></button>`,
  ).join('');
  for (const u of UNITS) {
    const c = galleryEl.querySelector<HTMLCanvasElement>(`canvas[data-thumb="${u.id}"]`);
    if (c) paintCloseup(c, u, 3.0, 90, 96);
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
