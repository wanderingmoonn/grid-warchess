import type { FixedMap } from '../core/fixed-maps.ts';
import { playerView } from '../core/fog.ts';
import { createMatch, DEFAULT_CONFIG } from '../core/setup.ts';
import type { GameState, PlayerId, Terrain, Unit } from '../core/types.ts';
import { createAngledBoard } from '../ui/angled-board.ts';
import { paintAngledUnit } from '../ui/angled-units.ts';

type TeamMode = PlayerId | 'VS' | 'DIM';
type BatchId = 'e23' | 'e4' | 'e5' | 'e6';

interface NavalReviewUnit {
  id: string;
  name: string;
  era: 2 | 3 | 4 | 5 | 6;
  tag: string;
  x: number;
  y: number;
  side: 'A' | 'B';
  land?: boolean;
  big?: boolean;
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
        id: 'nv_submarine', name: '潜艇', era: 4, tag: 'E4 · 攻62/射3 · 水下潜航', x: 4, y: 10, side: 'B',
        notes: '<strong>水下潜航 U 艇：</strong>完全沉没于海面之下的深蓝青暗影艇体与潜舵 + 覆盖艇身的海面折射波纹与气泡 + 仅露水面的金属潜望镜与 V 字羽状尾迹。',
      },
      {
        id: 'nv_transport', name: '运输舰', era: 4, tag: 'E4 · 110血/甲8 · 5舱位运兵', x: 9, y: 10, side: 'A',
        notes: '<strong>大型蒸汽运兵运输舰：</strong>宽大高舷商船钢壳 + 阶梯双层白色上层建筑与救生艇 + 前后双吊杆桅柱与捆扎军资货舱。',
      },
    ],
  },
  e5: {
    subtitle: '时代 5 · 12 单位（二战海灰巨舰 / 2×2 舰队航母 / 水下远洋潜艇 / 后勤辅助）',
    startEra: 5,
    units: [
      {
        id: 'nv_cruiser', name: '装甲巡洋舰', era: 5, tag: 'E5 · 400金 · 破甲/岸轰', x: 2, y: 4, side: 'A',
        notes: '<strong>老派三烟囱装甲巡洋舰：</strong>前无畏厚重钢舷与侧舷炮廓 + 三座高大直立赭黄烟囱 + 前后双联主炮塔与战斗桅。',
      },
      {
        id: 'nv_heavy_cruiser', name: '重巡洋舰', era: 5, tag: 'E5 · 480金/攻70 · 条约重巡', x: 5, y: 4, side: 'A',
        notes: '<strong>条约型 8 吋重巡：</strong>修长锐利飞剪舰艏 + 三座背负式重双联炮塔 + 双斜烟囱与舯后水上侦察机弹射器。',
      },
      {
        id: 'nv_light_cruiser', name: '轻巡洋舰', era: 5, tag: 'E5 · 移6/视6 · 高速侦察', x: 8, y: 4, side: 'B',
        notes: '<strong>高速侦察轻巡：</strong>浅灰轻快窄体舰壳与高速白浪 + 高耸雷达侦察桅（视野 6）+ 三座灵巧速射 6 吋双联炮塔。',
      },
      {
        id: 'nv_fleet_sub', name: '远洋潜艇', era: 5, tag: 'E5 · 攻78 · 水下大洋潜艇', x: 11, y: 4, side: 'B',
        notes: '<strong>水下二战大洋潜艇：</strong>更修长流线的水下深海暗影艇体与大十字尾舵 + 折射水幕覆盖 + 破水攻击潜望镜与通气管羽尾迹。',
      },
      {
        id: 'nv_landing_ship', name: '登陆舰', era: 5, tag: 'E5 · 100血 · 3舱位抢滩 LST', x: 2, y: 7, side: 'A',
        notes: '<strong>坦克登陆舰（LST）：</strong>平头双开舰艏大门与前伸抢滩钢跳板 + 敞开甲板停载 2 辆陆军装甲车 + 后置方正舰桥。',
      },
      {
        id: 'nv_fleet_carrier', name: '舰队航母', era: 5, tag: 'E5 · 2×2 大型 · 3机位/防空', x: 5, y: 7, side: 'A', big: true,
        notes: '<strong>2×2 埃塞克斯/翔鹤级舰队航母：</strong>超大尺幅全通柚木飞行甲板（白色跑道虚线与阻拦索）+ 右舷舰岛与斜烟囱 + 4 架二战舰载机。',
      },
      {
        id: 'nv_battlecruiser', name: '战列巡洋舰', era: 5, tag: 'E5 · 移6/攻92 · 高速巨炮', x: 9, y: 7, side: 'B',
        notes: '<strong>高速战列巡洋舰：</strong>全海最修长流线主力舰体 + 双粗斜烟囱 + 前二后二共四座背负式大口径双联重炮塔。',
      },
      {
        id: 'nv_battleship', name: '战列舰', era: 5, tag: 'E5 · 180血/甲18/攻95 · 溅射2', x: 11, y: 7, side: 'A',
        notes: '<strong>终极大舰巨炮战列舰：</strong>极宽重甲钢舷 + 巍峨多层宝塔司令塔与横臂测距仪 + 三座三联装 16 吋巨炮塔（9 门主炮）。',
      },
      {
        id: 'nv_light_carrier', name: '轻型航空母舰', era: 5, tag: 'E5 · 1×1 · 2机位护航轻母', x: 2, y: 10, side: 'B',
        notes: '<strong>1×1 独立级轻型航母：</strong>紧凑巡洋舰改装直通柚木甲板 + 侧舷外伸短烟囱与极小右舷舰岛 + 2 架螺旋桨舰载机。',
      },
      {
        id: 'nv_aviation_battleship', name: '航空战列舰', era: 5, tag: 'E5 · 攻70 + 1机位 · 伊势混血', x: 5, y: 10, side: 'A',
        notes: '<strong>伊势级航空战列舰：</strong>前半战列舰双背负重炮与宝塔桅楼 + 后半拆除主炮改装的抬高柚木飞行甲板与 1 架舰载机。',
      },
      {
        id: 'nv_sub_tender', name: '潜母', era: 5, tag: 'E5 · 视7 · 专修潜艇母舰', x: 8, y: 10, side: 'A',
        notes: '<strong>潜水母舰：</strong>高舷后勤母舰 + 后甲板绿氧瓶与黄铜鱼雷 + 大型曲臂吊车正为舷侧停靠的迷你潜艇补给维修。',
      },
      {
        id: 'nv_repair_ship', name: '维修舰', era: 5, tag: 'E5 · 130血 · 海上移动船厂', x: 11, y: 10, side: 'B',
        notes: '<strong>舰队维修舰：</strong>中央大型钢构机修厂房（绿十字维修徽记与暖光检修窗）+ 前后双橙色重吊臂悬吊装甲板迸发电焊火花。',
      },
    ],
  },
  e6: {
    subtitle: '时代 6 · 12 单位（现代隐身海军 / 2×2 核动力航母 / 水下核常潜艇 / 钻井平台 / 海军船台）',
    startEra: 6,
    units: [
      {
        id: 'nv-naval-yard', name: '海军船台', era: 6, tag: 'E6 · 现代超级船坞 · 460金', x: 2, y: 2, side: 'A', land: true,
        notes: '<strong>现代化超级海军船台：</strong>混凝土深水干船坞 + 冷银波纹钢总装厂房（青蓝玻璃中控带）+ 巨型橘红色现代龙门吊 + 在建隐身舰与激光焊弧。',
      },
      {
        id: 'nv_carrier', name: '航空母舰', era: 6, tag: 'E6 · 2×2 核动力 · 4机位/旗舰', x: 5, y: 5, side: 'A', big: true,
        notes: '<strong>2×2 核动力超级航母：</strong>超宽深炭沥青斜角飞行甲板 + 青蓝电磁弹射轨（EMALS）+ 极后置无烟囱相控阵隐身舰岛 + 4 架后掠喷气舰载机。',
      },
      {
        id: 'nv_large_cruiser', name: '超巡', era: 6, tag: 'E6 · 175血/甲17/射7 · 基洛夫', x: 9, y: 4, side: 'B',
        notes: '<strong>核动力重型导弹巡洋舰：</strong>冷灰高干舷 + 暗砖红主甲板 + 前甲板倾斜重型反舰导弹发射井阵列 + 金字塔电子桅与双白色卫星大球。',
      },
      {
        id: 'nv_aegis', name: '防空巡洋舰', era: 6, tag: 'E6 · 视野8 · 神盾区域防空', x: 11, y: 5, side: 'A',
        notes: '<strong>现代神盾防空巡洋舰：</strong>隐身切削多面体上层建筑 + 两面醒目发光青蓝八角相控阵雷达盾面 + 一体化隐身金字塔综合桅。',
      },
      {
        id: 'nv_attack_sub', name: '攻击核潜艇', era: 6, tag: 'E6 · 攻92/射5 · 水下核潜艇', x: 2, y: 6, side: 'A',
        notes: '<strong>水下攻击核潜艇：</strong>宽钝水滴型核潜艇水下折射暗影 + 静音泵喷尾环 + 围壳前青蓝巡航导弹垂发井 + 破水光电桅杆。',
      },
      {
        id: 'nv_ssk', name: '常规潜艇', era: 6, tag: 'E6 · 520金/射5 · AIP 静音', x: 2, y: 9, side: 'B',
        notes: '<strong>水下 AIP 常规潜艇：</strong>紧凑短粗近海静音水滴艇体 + 醒目大角度 X 形尾舵 + 破水光电潜望镜与柴电通气桅。',
      },
      {
        id: 'nv_amphib', name: '两栖攻击舰', era: 6, tag: 'E6 · 4舱位+2机位 · 直升机母舰', x: 5, y: 9, side: 'A',
        notes: '<strong>1×1 全通甲板两栖攻击舰：</strong>深炭直通直升机甲板（2 架武装/运输直升机 + 黄圈起降点）+ 舰尾敞开坞舱探出气垫登陆艇。',
      },
      {
        id: 'nv_missile_boat', name: '导弹快艇', era: 6, tag: 'E6 · 移7/攻58 · 022 隐身快艇', x: 8, y: 8, side: 'B',
        notes: '<strong>022 穿浪双体导弹快艇：</strong>海洋碎斑迷彩隐身艇身与喷水高速尾浪 + 后甲板双联高仰角箱式反舰导弹发射箱（露橘红弹头）。',
      },
      {
        id: 'nv_lcs', name: '濒海战斗舰', era: 6, tag: 'E6 · 移7/甲10 · 独立级三体舰', x: 11, y: 8, side: 'A',
        notes: '<strong>三体隐身濒海战斗舰：</strong>浅银白倒削穿浪主船体 + 标志性三体船侧浮体 + 极简菱形金字塔隐身舰桥 + 宽阔后直升机坪。',
      },
      {
        id: 'nv_usv', name: '无人艇', era: 6, tag: 'E6 · 移8最快 · 240金无人快艇', x: 8, y: 11, side: 'A',
        notes: '<strong>高速自主无人水面艇（USV）：</strong>袖珍贴水扁平无窗隐身艇体 + 白色卫星圆顶与发光青蓝自主光电球 + 移 8 狂暴喷水白浪。',
      },
      {
        id: 'nv_oiler', name: '舰队补给舰', era: 6, tag: 'E6 · 视野6 · 友舰+1移', x: 5, y: 11, side: 'B',
        notes: '<strong>现代高速综合补给舰：</strong>甲板白橘色大型舰用油罐 + 双座标志性 H 形横向液货补给门架与悬垂橘黄加油软管 + 后置双层舰桥。',
      },
      {
        id: 'nv_oil_platform', name: '海上钻井平台', era: 6, tag: 'E6 · 深水50金 · 海工经济建筑', x: 11, y: 11, side: 'A',
        notes: '<strong>深水海上钻井平台：</strong>四根橘灰钢柱直插海面浪花 + 高耸钢桁架钻井井架 + 悬挑圆形 H 直升机坪 + 燃烧橙焰的伴生气火炬臂。',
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
    { ...DEFAULT_CONFIG, fixedMap: map, size: MAP_W, startEra: batch.startEra, expansionIds: ['naval', 'pack-contemporary'] },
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

const qsBatch = new URLSearchParams(location.search).get('batch');
const initialBatch: BatchId = qsBatch === 'e23' ? 'e23' : qsBatch === 'e4' ? 'e4' : qsBatch === 'e5' ? 'e5' : 'e6';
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
    activity: teamMode === 'DIM' ? 'done' : 'ready',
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
  paintCloseup(closeupCanvas, meta, meta.big ? 6.6 : 9.2, 280, meta.big ? 330 : 345);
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
    if (c) paintCloseup(c, u, u.big ? 2.4 : 3.3, 90, u.big ? 110 : 114);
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
