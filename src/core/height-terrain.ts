/**
 * 地形高差 —— **本体规则，2026-12-03 起不再是扩展**。
 *
 * 以前它挂在「地形高差」这个扩展的钩子后面（有开关、能整个关掉）。
 * 并进本体的过程做了一半：面板把开关藏了，可它仍然是注册表里的一个包，
 * 老存档里缺这个 id 就**真的没有地形高差**，而玩家还没有任何入口能修。
 * 2026-12-03 用户拍板：**整个包删掉，规则直接写进本体。**
 *
 * ── 它给地形加了三层东西 ──────────────────────────────
 *
 *   1. **高度**。每类地形有一个高度（层），是所有高差规则的唯一输入；
 *   2. **高差咬住战斗与机动**：站得比目标高 2 层以上射程 +1、低 2 层以上 -1；
 *      往高处走每层多花 1 点移动力（封顶算 2 层），下坡不加价；
 *   3. **每类地形自己的脾气**（不只是数字高低）：
 *        · 沙丘  —— 沙脊视野 +1，但没有掩体（防御只有 +1）；
 *        · 台地  —— 视野 +1、射程 +1，代价是从下面爬上来要 4 点；
 *        · 谷地  —— 视野 -1、射程 -1，但防御 +2，是"躲"的地方不是"打"的地方；
 *        · 浅流  —— 陆军唯一能涉水过去的水域，防御 -1（站在水里没处躲），
 *                   水军反而进不来（水太浅，船搁底）。
 *
 * ── 为什么放在 `rules.ts` 之外 ────────────────────────
 *
 * 高度、爬坡、俯射这三件事**已经是本体规则**了（`rules.ts` 的 `stepCostInto` /
 * `effectiveRangeAgainst` / `visionOf` 直接读这里的三张表）。文件单独留着，
 * 是因为它同时还有**地图生成**那一半（六种等高线地貌 + 山脚收尾），
 * 而 mapgen 不能反过来 import rules。
 *
 * ── 为什么"高度差"要放在射程里而不是兵种射程里 ──────────
 *
 * 同一支弓箭手，站台地上和站谷地里射程本来就该不一样，那是**地形**的属性，
 * 写进兵种表就变成"每个兵种都要为每类地形各写一份"。
 */

import type { Terrain } from './types.ts';
import { hasAbility } from './abilities.ts';
import { terrainDefView, terrainHeightOf, terrainVisionOf } from './terrain-defs.ts';
import { buildContour, HEIGHT_MAP_TERRAIN } from './height-mapgen.ts';
export { HEIGHT_MAP_TERRAIN };


/**
 * 这个单位是不是在**空中层**。
 *
 * 判据和 rules 的 `airLayer` 一致（类型字段优先，老数据的能力标记兜底）——
 * 两处写法的差别只允许是"一个也没有"。
 */
function airborne(
  s: { unitTypes: Record<string, { layer?: string; abilities?: string[]; flight?: boolean }> },
  unit: { type: string; layer?: string; status?: Record<string, number | undefined> } | undefined | null,
): boolean {
  if (!unit) return false;
  // 击落状态最优先：按到地上（状态键与 rules.GROUNDED_STATUS 同一个字符串）
  if ((unit.status?.grounded ?? 0) > 0) return false;
  if (unit.layer) return unit.layer === 'air';
  const def = s.unitTypes[unit.type];
  if (!def) return false;
  // 能力口径：`fly-over`（hooks.airLayer）；`layer === 'air'` / `flight` 是旧数据兼容
  return hasAbility(def as never, 'fly-over') || def.layer === 'air';
}


/**
 * 高度（层）：**相对平原**的带符号层数，平原 = 0。
 *
 * 2026-10-30 改成有符号：以前是"绝对海拔"（水 0、平原 2、台地 4），
 * 差值才是规则真正读的东西，而绝对刻度逼着人每次心算减法。现在直接写差值，
 * 面板上"高 2 层"和表里的数字是同一个数。
 *
 *   valley / marsh −1 → plain（水、森林、城、桥）0 → hill / dune +1
 *   → plateau +2 → mountain 3（站不上去，3 是个象征"比台地高一层"的数）
 *
 * 浅流、水域、深水都是 0：水面和陆地基准面齐平，真正的落差来自岸线而不是水深
 * （水文上的深浅由"能不能过、大舰会不会搁浅"表达，那是另一条规则）。
 */
export const TERRAIN_HEIGHT: Record<Terrain, number> = terrainDefView('height');
/**
 * 视野 = 高度层数（森林额外 −1，树冠把天遮了一半）。
 *
 * 2026-10-30 取消了两张"地形静态修正"表里的射程那一张：射程只由**高差**决定
 * （差 2 层以上 ±1），丘陵/台地/沙丘以前那点"制高点 +1"现在由高度自然表达，
 * 再单独挂一份静态修正就是同一件事算两次。视野留着，因为森林挡视线是高度算不出来的。
 */
export const TERRAIN_VISION_MOD: Record<Terrain, number> = terrainDefView('vision');
/**
 * 每往上一层多花多少移动力。
 *
 * 2026-10-30 收口：地形高差**只留这一条移速惩罚**。以前这里还叠了
 * 「各地形自己的额外步耗」（浅流 2、沼泽 2、熔岩 3）和「沼泽陷足 +1」，
 * 叠到爬坡上经常把一格顶到 3~4 点，移动力 2 的兵连隔壁的丘陵都上不去——
 * 部队被自己的地形规则堵死。现在只按高差算。
 */
export const CLIMB_COST = 1;
/**
 * 爬坡最多算几层。
 *
 * 封顶是给"从谷底爬到台地"这类极端落差留的活口：不封顶的话，
 * 一层 +1 会一路叠上去，高地变成一堵爬不动的墙。
 */
export const CLIMB_CAP = 2;

/**
 * 丘陵在地形表里多收的那 1 点，在高差下退回去。
 *
 * `CONFIG.terrainCost.hill = 2` 是**本体**的口径（平原 1 + 地形本身难走 1）。
 * 但「地形高差」已经把"上去吃力"表达成爬坡了，两条叠在一起就是重复收费：
 * 平原→丘陵 会变成 3 点，移动力 2 的步兵爬上去一格都剩不下。
 * 所以这里退回 1，丘陵只按"高度差"收钱，和森林（难走但不高）区分开。
 */
export const HILL_TERRAIN_CREDIT = 1;


/**
 * 高度差影响射程的阈值。
 *
 * 定 2 而不是 1：平原↔丘陵只差一层，那是"略高一点"，弓箭手站上去就多一格射程的话，
 * 地形会压过兵种本身的差异。
 */
export const RANGE_HEIGHT_BAND = 2;
/*
 * 沼泽陷足「走出去 +1」的常量（原 `MARSH_BOG_E`）已于 2026-12-20 清理：
 * 那条规则在 2026-10-30（94a4fc79）就取消了（只按高差算），常量一直没人用。
 */

/**
 * 本体地貌之外的六种**等高线地貌**。
 *
 * 2026-12-03 之前它们挂在扩展的 `mapStyles` 上，靠"勾了这个包"才出现在
 * 开局面板的"地貌"一栏。现在是本体地貌，**永远可选、也进随机袋**。
 */
export const MAP_STYLES_CONTOUR: Array<{
  id: string;
  name: string;
  note: string;
  build: (c: Parameters<typeof buildContour>[0]) => void;
}> = [
  {
    id: 'highland',
    name: '高原',
    note: '层层递进的高地：山心、台地、丘陵、平原一圈圈铺开，俯射优势明显',
    build: (c) => buildContour(c, 'highland'),
  },
  {
    id: 'canyon',
    name: '峡谷',
    note: '一条深沟横在中间，两岸越往外越高；沟底走得快但仰攻吃亏',
    build: (c) => buildContour(c, 'canyon'),
  },
  {
    id: 'marsh',
    name: '沼泽',
    note: '低平积水，塘洼与烂地交错；泥泞难行、视野差',
    build: (c) => buildContour(c, 'marsh'),
  },
  {
    id: 'isles',
    name: '群岛',
    note: '整片海隔开两军，只有几串浅滩能徒涉，其余得靠船或桥',
    build: (c) => buildContour(c, 'isles'),
  },
  {
    id: 'river',
    name: '大川',
    note: '一条大河南北（或东西）贯到底，只有几处浅滩能过，其余要架桥',
    build: (c) => buildContour(c, 'river'),
  },
];

/**
 * 地形高差带来的 5 种地形（地图生成与上帝模式画笔都照这张表）。
 *
 * 2026-12-03 之前它挂在扩展的 `terrains` 字段上，靠"勾了这个包"才出现。
 * 现在是本体地形：**永远可生成、永远可刷**（用户定的"上帝模式越自由越好"）。
 */
export const HEIGHT_PAINT_TERRAINS: readonly Terrain[] = [
  'plateau',
  'valley',
  'marsh',
  'dune',
  'shallow',
];

/**
 * 收尾：给每一个山心补上"山脚"。
 *
 * 本体那五种地貌是**撒团块**的：山是一坨一坨撒出来的，团块的边缘也就是山的边缘，
 * 靠外的格子直接和平原/丘陵接壤——一步就从 2 层跨到 5 层。
 * 地形高差要的是"高低差层层递进"，所以每张图长完都要把这道悬崖抹成坡：
 *
 *   1. 从所有高山/火山出发做一次 4 邻 BFS，记下"离山心几格"；
 *   2. 第 1 圈抬成台地（4 层）、第 2 圈抬成丘陵（3 层）；
 *   3. 只抬平原/林地/丘陵这三类"软地面"——水、浅流、谷地、沼泽、熔岩、沙丘、
 *      城市一律不动：海边是悬崖、沟底是沟底，那些本来就该是断的。
 *
 * 于是任何一座山从外往内一定是 平原(2) → 丘陵(3) → 台地(4) → 高山(5)，
 * 每步只差一层；特征尺度也从"一格柱子"变成"三圈 5~9 格"的山体。
 *
 * 为什么不做"整体重新生成"：本体地貌有它自己的手感（开阔图就该平），
 * 换掉生成器等于把原版地图全变样。这里只补山脚，不搬山。
 */
export function softenPeaks(g: Terrain[], w: number, h: number, keep?: ReadonlySet<number>): void {
  const n = w * h;
  /** 离山心几格：0 = 山心本身，-1 = 没算到 */
  const dist = new Int16Array(n).fill(-1);
  const queue = new Int32Array(n);
  let tail = 0;
  for (let i = 0; i < n; i += 1) {
    const t = g[i];
    if (t === 'mountain') {
      dist[i] = 0;
      queue[tail] = i;
      tail += 1;
    }
  }
  // 两圈就够了：再往外是平原，不需要更远的"缓坡"。
  // 水不参与传播——隔着一条河的对岸不该被算成这座山的山脚。
  for (let head = 0; head < tail; head += 1) {
    const cur = queue[head] as number;
    const d = dist[cur] as number;
    if (d >= 2) continue;
    const x = cur % w;
    const y = (cur - x) / w;
    for (const [dx, dy] of [
      [1, 0],
      [-1, 0],
      [0, 1],
      [0, -1],
    ] as const) {
      const nx = x + dx;
      const ny = y + dy;
      if (nx < 0 || ny < 0 || nx >= w || ny >= h) continue;
      const ni = ny * w + nx;
      if (dist[ni] !== -1) continue;
      const t = g[ni];
      if (t === 'water' || t === 'shallow') continue;
      dist[ni] = d + 1;
      queue[tail] = ni;
      tail += 1;
    }
  }

  for (let i = 0; i < n; i += 1) {
    const d = dist[i];
    if (d !== 1 && d !== 2) continue;
    /*
     * 城郊那一圈**第二圈**不能抬：出生点要能站人，城门口也不该变成台地。
     *
     * 但紧贴山心的那一格（d === 1）要例外：城郊保护的本意是"别把平地抬成台地"，
     * 而那一格本来就贴着高山，不抬就是一步两层的悬崖（玩家看到的是柱子）。
     * 抬成台地反而更能走。
     */
    if (keep?.has(i) && d !== 1) continue;
    const t = g[i] as Terrain;
    if (t !== 'plain' && t !== 'forest' && t !== 'hill') continue;
    const height = terrainHeightOf(t);
    /*
     * 这两个数（4 / 3）是**绝对海拔时代**留下的：那时水里 0、平原 2、台地 4。
     * 后来高度改成"相对平原的层数"，这几类地形就都是 0~2 了，所以两个判断
     * 现在恒为真——行为没变（该抬的照抬），但别照着这两个数去理解高度。
     */
    if (d === 1 && height < 4) g[i] = 'plateau';
    else if (d === 2 && height < 3) g[i] = 'hill';
  }
}

/* ===========================================================================
 * 规则侧：爬坡、俯射、地形视野
 *
 * 这三段原来是扩展的钩子（`modifyStepCost` / `modifyRangeAgainst` / `modifyVision`），
 * 2026-12-03 并进本体。**行为与当时逐字相同**，只是不再需要"先有一个包把它挂上"。
 * ======================================================================== */

/**
 * 爬坡与丘陵地形费：从某类地形走进某类地形的**加价**。
 *
 *   · 往高处走每层 +1（封顶 2 层），下坡与平走不加价；
 *   · 丘陵的地形费先退回 1（本体表里它是 2 = 平原 1 + "陡" 1，
 *     而"陡"已经由爬坡收过费了，同一件事收两遍会让移动力 2 的步兵爬不上一格丘陵）；
 *   · 森林不动（它是高度 0 的"难走"，不是"难爬"）。
 *
 * `state` / `unit` 可以是 null：AI 的地形距离图是一张给全军用的静态图，没有具体单位。
 * 传了单位时再钳一下"一格最多吃掉这个兵全部的移动力"——这样"爬得上去"永远成立，
 * 不会出现"看起来能走、点了没反应"的死角。
 */
export function stepCostAdjust(
  state: { unitTypes: Record<string, { move?: number }> } | null,
  unit: { type: string } | null,
  from: Terrain | null,
  to: Terrain,
  cost: number,
  /**
   * 单位高度修正：单位自身的高度异常。
   * 把出发高度换成 `地形高度(from) + 修正` 再算爬坡——单位被抬高了，"往高处走"的落差就变小。
   */
  unitHeightDelta = 0,
): number {
  // 丘陵：把地形表里那 1 点"陡"退回去，陡不陡交给下面的爬坡算。
  // 只在丘陵上退，台地（2）与森林（2）照旧——它们贵在别的理由上。
  const base = to === 'hill' ? Math.max(1, cost - HILL_TERRAIN_CREDIT) : cost;
  if (!from) return base;

  const dh = terrainHeightOf(to) - (terrainHeightOf(from) + unitHeightDelta);
  if (!(dh > 0)) return base;

  const out = base + Math.min(CLIMB_CAP, dh) * CLIMB_COST;
  if (!state || !unit) return out;
  const move = state.unitTypes[unit.type]?.move ?? 0;
  return move > 0 ? Math.min(out, move) : out;
}

/**
 * 高差给射程的修正：只看射手与目标的高度差。
 *
 * 只对**远程兵种**生效（`baseRange <= 1` 直接不动）。近战兵种的射程就是贴身距离，
 * 站上台地让它"隔三格砍人"不是我们所想的"看得远"——判断依据取兵种表的
 * **基础射程**，不取传进来的 `range`（那个已经被天气之类改过了，浓雾天会让弓兵
 * 看起来像近战）。
 *
 * 加成分可以叠加，减成分取最差的那一个：谷地打台地 -1（不是 -2）——
 * "被坡挡住"和"被地形本身压住"是同一件事，两个惩罚乘在一起会让弓兵在谷地里
 * 只剩射程 1，那不是削弱，是废掉。
 */
export function rangeHeightAdjust(
  here: Terrain | null,
  targetTerrain: Terrain | null,
  range: number,
  baseRange: number,
  /** 射手 / 目标的高度修正 */
  hereHeightDelta = 0,
  targetHeightDelta = 0,
): number {
  if (baseRange <= 1) return range;
  if (!here || !targetTerrain) return range;
  const dh = terrainHeightOf(here) + hereHeightDelta - (terrainHeightOf(targetTerrain) + targetHeightDelta);
  if (!Number.isFinite(dh)) return range;
  if (dh >= RANGE_HEIGHT_BAND) return range + 1;
  if (dh <= -RANGE_HEIGHT_BAND) return Math.max(1, range - 1);
  return range;
}

/**
 * 地形给这个兵**自己**视野的修正。
 *
 * 只改"这个兵自己看多远"，不改整方的视野半径——后者是"国家有多少眼睛"，
 * 和脚下站的是什么没关系。空中单位不吃（飞在沙脊上并不比飞在平原上看得远）。
 */
export function visionHeightAdjust(here: Terrain | null, base: number): number {
  if (!here) return base;
  return Math.max(1, base + terrainVisionOf(here));
}

/** 这个单位是不是在**空中层**（判据与 `rules.airLayer` 同源） */
export function isAirborneUnit(
  s: { unitTypes: Record<string, { layer?: string; abilities?: string[]; flight?: boolean }> },
  unit: { type: string; layer?: string; status?: Record<string, number | undefined> } | undefined | null,
): boolean {
  return airborne(s, unit);
}
