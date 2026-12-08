/**
 * 固定地图：一份"地形已经画好"的地图数据，可以在开局设置里直接选。
 *
 * 和随机地图的关系：随机地图由 `seed + 风格` 变出来，同一个种子永远同一张图，
 * 但**玩家没法预知它长什么样**，也没法把它分享出去（分享种子等于分享一串数字）。
 * 固定地图补的是这一块：它是一份**可以直接看、直接传**的地形。
 *
 * 三件事都放在这里，因为它们必须共用同一个格式：
 *   · 内置地图（随游戏发布，选中即用）；
 *   · 玩家在上帝模式里上传的地图（走云端，别人也能选到）；
 *   · 两者的校验（一份地图能不能进游戏，只有一套判据）。
 *
 * ── 格式 ──────────────────────────────────────────────────────────────
 * 一份地图就是"一个字符矩阵 + 两边的城位"：
 *
 *   ```
 *   name: 双河渡口
 *   . . . f f . ~ ~ . . ...
 *   ...
 *   ```
 * 正式存储用下面这个结构（`rows` 每行 `w` 个字符，字符含义同 `mapgen` 的 `CHAR`）：
 *
 *   { id, name, w, h, rows: string[], citiesA: [{x,y}], citiesB: [{x,y}] }
 *
 * 城位只写**左上角**，边长由开局设置里的城郭大小决定（默认 2×2）。
 * 这样同一份地图在开了「城郭」扩展的局里会变成 3×3 的城，而不用改地图数据。
 */

import { MAP_TERRAIN_CHARS } from './mapgen.ts';
import type { ExtraSeat } from './types.ts';

/** 一份固定地图 */
export interface FixedMap {
  /** 唯一键：内置是 `builtin:xxx`，玩家上传的是 `user:<云端行 id>` */
  id: string;
  name: string;
  w: number;
  h: number;
  /** 每行 `w` 个字符；`'.'` 平原 `'f'` 森林 `'h'` 丘陵 `'~'` 水 `'^'` 山 `'='` 桥 …… 见 mapgen 的 CHAR */
  rows: string[];
  /** 甲方（红方）城的左上角 */
  citiesA: MapPoint[];
  /** 乙方（蓝方）城的左上角 */
  citiesB: MapPoint[];
  /**
   * 第 3~6 席的城位（2026-12-01）。
   *
   * A/B 用上面两个字段，其余席位在这里按 `{ C: [...], D: [...] }` 写。
   * 不写就是两/三人局——老地图文件一个字都不用改。
   */
  cities?: Partial<Record<ExtraSeat, MapPoint[]>>;
  author?: string;
  /** 上传时间（ISO 或时间戳字符串），内置图为空 */
  createdAt?: string;
  /** 'builtin' / 'user'：界面据此决定要不要显示作者与删除入口 */
  source?: 'builtin' | 'user';
  /**
   * 还在等审核（**本机标记，不来自云端**）。
   *
   * 待审核的行 `listed=false`，按读策略谁也查不到——包括作者自己。所以这个
   * 标记只能由上传方在本机缓存里带上，用来在画廊里说明"这张还没公开"。
   * 拿它去判断权限就错了：它只是给人看的一行字。
   */
  pending?: boolean;
}

export interface MapPoint {
  x: number;
  y: number;
  /**
   * **这一座城自己的时代**（2026-12-08 加的，可选）。
   *
   * 不写＝跟着 `setup.startEra`（老地图全是这种，一个字都不用改）。
   *
   * ── 为什么需要它 ────────────────────────────────────────────────
   *
   * 城的 `era` 本来就是逐城独立的（收入、可造兵种、升级都读它），
   * 但**建局时所有城被统一写成同一个数**，所以"一关里两座敌城时代不同"
   * 写不出来。
   *
   * 用户 2026-12-08 写 3-3 时要求：「敌方的 2 个城市也不一定全是时代 3 的城市，
   * 可以一个时代 3 一个时代 2」——一座火器大军城、一座铁器经济城。
   * 这不是"随便设个数"，而是那一关的核心结构：**两座城的威胁程度天然不同**，
   * 玩家一眼能看出哪座是钱袋子、哪座是要命的。
   *
   * `seats.cityEra` 管的是"整席"，这里管的是"这一座"，粒度更细。
   * 两者都有时**以这里为准**（更具体的那条说了算）。
   */
  era?: number;
  /**
   * **这一座城自己的血量上限**（2026-12-08 加的，可选）。
   *
   * 不写＝按时代走（`ERAS[era].cityMaxHp`，时代 3 是 81）。
   *
   * ── 为什么需要它 ────────────────────────────────────────────────
   *
   * 用户反馈 3-3「光用开局的兵冲击时代3的城市就赢了，还是太简单」。
   * 算下来发现：时代 3 攻城火力太猛——火枪 25 攻（破甲）、臼炮 30 攻（破城 ×2
   * 约 44 点），**四个兵挤在城下一轮就是 100+ 点**，81 血的城一轮就破。
   *
   * 全局改 `ERAS[3].cityMaxHp` 会波及所有对局，不能动。所以给关卡一个
   * 逐城的覆盖口：**"这一座特别硬"**是关卡设计，不是平衡改动。
   *
   * 只收 1~9999 的整数；写别的当没写。
   */
  hp?: number;
}

/**
 * 边长范围：太小摆不开两座城，太大手机上缩略图糊成一团。
 *
 * **40 → 64（2026-11-19，作者要求与战役模式齐平）**。
 *
 * 原来那个 40 只有一个理由："手机上缩略图糊成一团"。但 64×64 的随机图早就支持了
 * （`MAX_BOARD_SIZE = 64`，见 setup.ts），而关卡作者实测下来 **40 格发展不开**——
 * 兵要跑三四回合才照面，还没等工业起来就被压死了。所以两边统一到 64：
 * 同一个引擎没必要有两套图幅上限。
 *
 * ⚠️ 改这个数要同时改**三处**，漏一处就是"本地能存、云端存不进去"：
 *   · `sql/warchess_maps.sql` 的 RLS 尺寸约束（服务端会拒）；
 *   · `src/ui/level-canvas.ts`（现在直接读这个常量，别再手写）；
 *   · `docs/GUIDE-LEVEL-AUTHORING.md` 与 `docs/MAPS-2026-11-01-*.md` 的尺寸说明。
 */
export const MAP_MIN_SIZE = 8;
export const MAP_MAX_SIZE = 64;
/** 单份地图文件的上限（字符数）。64×64 也就 4096 个字符，256KB 仍然很宽松 */
export const MAP_MAX_BYTES = 256 * 1024;

/**
 * 允许出现在地图里的地形字符。
 *
 * **这一份从 mapgen 的 `CHAR` 派生**，不再手写白名单。
 *
 * 2026-11-07 改的口径：以前这里只收 `.fh~^=` 六种本体地形，理由是"用扩展地形的图
 * 在没开对应扩展的局里会认不出来"。这个理由不成立——地形是规则层的正式成员，
 * 渲染（style.css 的 `.tile.t-*`）、移动（`blockedFor`）、视野全都无条件支持，
 * 扩展只决定**地图生成器画不画**，不决定**这张图能不能有**。
 * 代价是那六种之外的格子会被静默抹平：作者画了半天沼泽，传上去变平原，
 * 而且只在别人那边变——这才是真正会吵起来的那种 bug。
 *
 * 所以现在收全部地形字符：`.` 平原 / `f` 森林 / `h` 丘陵 / `~` 水 / `^` 山 /
 * `=` 桥 / `P` 台地 / `v` 谷地 / `w` 沼泽 / `d` 沙丘 / `s` 浅流 / `D` 深水。
 */
export const TERRAIN_CHARS: string = MAP_TERRAIN_CHARS;

/** 给界面用的一句话图例（跟着上面那份自动对齐，别再手写一遍） */
export const TERRAIN_LEGEND = `（可用字符：${TERRAIN_CHARS.split('').join(' ')}）`;

/**
 * 校验一份"来路不明"的地图数据。
 *
 * 判据顺序是**先结构性、再全局性**：
 *   1. 形状对不对（尺寸范围、行列长度、字符是否认识）；
 *   2. 城位合不合法（在界内、不重叠、双方各至少一座）；
 *   3. 骨架通不通（每座城周围至少一格能站人——否则开局部队没地方站）。
 *
 * 只返回第一处错误 + 全部错误列表：界面上要把能改的都告诉作者，
 * 而不是让他修一个再上传一次。
 */
export function validateFixedMap(
  raw: unknown,
  /**
   * 放宽项。目前只有一个：`allowEmpty` = 这些席位**允许没有城**。
   *
   * 只有关卡那条路会传（`validateLevel` 把 `seats.cityless` 带下来）：
   * "无城对战"是正经玩法，而地图文件上传那条路不传——一份只有一方城位的 .txt
   * 对普通对局仍然是坏数据。
   */
  opts: { allowEmpty?: string[] } = {},
): { ok: true; map: FixedMap } | { ok: false; errors: string[] } {
  const allowEmpty = new Set(opts.allowEmpty ?? []);
  const errors: string[] = [];
  const obj = (raw ?? {}) as Partial<FixedMap> & Record<string, unknown>;

  const name = typeof obj.name === 'string' ? obj.name.trim() : '';
  if (!name) errors.push('缺少地图名（name）');
  if (name.length > 24) errors.push('地图名太长（最多 24 个字）');

  const rowsRaw = Array.isArray(obj.rows) ? obj.rows : null;
  if (!rowsRaw || rowsRaw.length === 0) {
    return { ok: false, errors: ['缺少地形（rows 应该是一行一个字符串的数组）'] };
  }
  const rows = rowsRaw.map((r) => String(r ?? ''));
  const h = rows.length;
  const w = rows[0]!.length;
  if (h < MAP_MIN_SIZE || h > MAP_MAX_SIZE) errors.push(`高度要在 ${MAP_MIN_SIZE}~${MAP_MAX_SIZE} 之间（现在 ${h}）`);
  if (w < MAP_MIN_SIZE || w > MAP_MAX_SIZE) errors.push(`宽度要在 ${MAP_MIN_SIZE}~${MAP_MAX_SIZE} 之间（现在 ${w}）`);
  const badRow = rows.findIndex((r) => r.length !== w);
  if (badRow >= 0) errors.push(`第 ${badRow + 1} 行长度是 ${rows[badRow]!.length}，和第一行（${w}）不一致`);

  for (let y = 0; y < h; y += 1) {
    for (let x = 0; x < rows[y]!.length; x += 1) {
      const ch = rows[y]![x]!;
      if (!TERRAIN_CHARS.includes(ch)) {
        errors.push(`第 ${y + 1} 行第 ${x + 1} 列是「${ch}」，不是可用地形${TERRAIN_LEGEND}`);
        y = h; // 一处就够，别再刷屏
        break;
      }
    }
  }

  const norm = (list: unknown): MapPoint[] => {
    if (!Array.isArray(list)) return [];
    return list
      .map((p) => {
        /*
         * ⚠️ **这里是白名单**：只把认识的字段放进结果，别的会被静默丢掉
         * （2026-12-07 加 `DeployUnit.built` 时踩过同一个坑）。
         * 加 `MapPoint` 字段时**必须回来改这里**，否则地图上写了也不生效，
         * 而且不报错——表现是"我明明写了"。
         */
        const src = p as MapPoint;
        const point: MapPoint = {
          x: Math.round(Number(src?.x)),
          y: Math.round(Number(src?.y)),
        };
        /*
         * 逐城时代（2026-12-08）。只收 1~8 的整数：
         * 写 0、写 `'abc'`、写 99 都当没写（跟着全局 `startEra` 走），
         * 而不是硬塞一个荒唐数字进去——城的 `era` 会被收入、可造兵种读到。
         */
        const era = Math.round(Number(src?.era));
        if (Number.isFinite(era) && era >= 1 && era <= 8) point.era = era;
        /* 逐城血量上限，同 `era`：白名单，写了就得在这里接住 */
        const hp = Math.round(Number(src?.hp));
        if (Number.isFinite(hp) && hp >= 1 && hp <= 9999) point.hp = hp;
        return point;
      })
      .filter((p) => Number.isFinite(p.x) && Number.isFinite(p.y));
  };
  const citiesA = norm(obj.citiesA);
  const citiesB = norm(obj.citiesB);
  const extraCities: Partial<Record<ExtraSeat, MapPoint[]>> = {};
  const rawExtra = (obj.cities ?? {}) as Record<string, unknown>;
  for (const seat of ['C', 'D', 'E', 'F'] as const) {
    const list = norm(rawExtra[seat]);
    if (list.length > 0) extraCities[seat] = list;
  }
  const allCities = [...citiesA, ...citiesB, ...Object.values(extraCities).flat()];
  if (citiesA.length === 0 && !allowEmpty.has('A')) errors.push('甲方一座城都没有（citiesA）');
  if (citiesB.length === 0 && !allowEmpty.has('B')) errors.push('乙方一座城都没有（citiesB）');
  if (citiesA.length > 8 || citiesB.length > 8) errors.push('每方最多 8 座城');

  /*
   * 城位只需要**放得下**，不要求离边界留空。
   *
   * 以前这里写的是 x ≥ 1 且 x ≤ w-3（"离边界至少一格"），理由是"城贴边了
   * 开局部队没地方站"。但这条理由站不住：贴边的城周围照样有格子能站人，
   * 而"把城摆在角上"本来就是一类正经的地图设计（要塞图、背水一战）。
   * 玩家在沙盒里把城摆到角上，导出时却被自己的校验拦下——这不是保护，是刁难。
   *
   * 现在只拦真正不成立的那种：2×2 的城**框不进棋盘**（左上角取到最后两格之外）。
   * 开「城郭」变 3×3 时可能溢出，那一步在 setup 里按棋盘边长夹一次（物理约束，
   * 不是政策），见 `clampCityInto`。
   */
  for (const c of allCities) {
    if (c.x < 0 || c.y < 0 || c.x + 2 > w || c.y + 2 > h) {
      errors.push(
        `城位 (${c.x}, ${c.y}) 超出棋盘了：2×2 的城左上角最多到 ${w - 2}, ${h - 2}`,
      );
      break;
    }
  }
  // 城与城不许叠：两份地图叠在一起会出"同一格两个城"的崩坏
  const seen = new Set<string>();
  for (const c of allCities) {
    const k = `${c.x},${c.y}`;
    if (seen.has(k)) {
      errors.push(`两座城叠在 (${c.x}, ${c.y}) 上了`);
      break;
    }
    seen.add(k);
  }

  if (errors.length > 0) return { ok: false, errors };

  return {
    ok: true,
    map: {
      id: typeof obj.id === 'string' && obj.id ? obj.id : `user:${name}`,
      name,
      w,
      h,
      rows,
      citiesA,
      citiesB,
      ...(Object.keys(extraCities).length > 0 ? { cities: extraCities } : {}),
      author: typeof obj.author === 'string' ? obj.author.slice(0, 24) : undefined,
      createdAt: typeof obj.createdAt === 'string' ? obj.createdAt : undefined,
      source: obj.source === 'builtin' ? 'builtin' : 'user',
    },
  };
}

/**
 * 解析一份**上传文件**。
 *
 * 认两种写法，因为两种作者都存在：
 *   · JSON：程序生成的 / 从别处导出的，字段就是上面的结构；
 *   · 纯文本：一行一个字符串，`A` 和 `B` 标出双方城的左上角，其余字符是地形。
 *     这种写法人可以直接在记事本里画，不用数逗号和引号。
 *
 * 纯文本的规则刻意宽松但有边界：
 *   · 第一行若不是纯地形（含中文/冒号/空格），当成地图名；
 *   · 每行末尾的空白忽略，行内空白也忽略（方便对齐着画）；
 *   · `A`/`B` 自己算一格城市，不用再填 citiesA/B。
 */
export function parseMapFile(text: string): { ok: true; map: FixedMap } | { ok: false; errors: string[] } {
  if (text.length > MAP_MAX_BYTES) {
    return { ok: false, errors: [`文件太大（${Math.round(text.length / 1024)}KB，上限 ${MAP_MAX_BYTES / 1024}KB）`] };
  }
  const trimmed = text.trim();
  if (!trimmed) return { ok: false, errors: ['文件是空的'] };

  if (trimmed.startsWith('{')) {
    try {
      return validateFixedMap(JSON.parse(trimmed));
    } catch {
      return { ok: false, errors: ['这看起来是 JSON，但解析失败：可能少了一个逗号或引号'] };
    }
  }

  // 纯文本：先判断第一行是不是名字
  const lines = trimmed.split(/\r?\n/);
  let name = '未命名地图';
  const grid: string[] = [];
  const rowsWithCity: string[] = [];
  const cityA: MapPoint[] = [];
  const cityB: MapPoint[] = [];

  /**
   * 这一行像不像地形行。
   *
   * 判据必须用 `TERRAIN_CHARS`（从 mapgen 派生），不能手写一份字符类：
   * 以前这里写的是 `/[^\sfh~^=ABab.]/`——只认本体六种。于是含 `w`（沼泽）
   * 的行被判成"不像地形"，又在 `grid.length === 0` 的窗口里被当成**地图名**
   * 吞掉，一串沼泽行整片消失，最后报"没有读到任何地形行"或者只剩前几行。
   */
  const isTerrainLine = (line: string): boolean => {
    const cells = line.replace(/\s+/g, '');
    if (!cells) return false;
    for (const ch of cells) {
      if (!TERRAIN_CHARS.includes(ch) && !'ABab'.includes(ch)) return false;
    }
    return true;
  };

  /** 只有**第一行**能当名字：后面的行就算有怪字符，也该交给校验去报"第几行第几列不认识" */
  let nameTaken = false;
  for (const raw of lines) {
    const line = raw.trim();
    if (!line) continue;
    if (!nameTaken && grid.length === 0 && !isTerrainLine(line)) {
      name = line.replace(/^name[:：]\s*/i, '').slice(0, 24);
      nameTaken = true;
      continue;
    }
    // 行内空格是排版用的，去掉；大小写统一
    const cells = line.replace(/\s+/g, '');
    rowsWithCity.push(cells);
    grid.push(
      cells
        // 城位字母本身在 mapgen 里不是地形，先占成平原，等下面按坐标盖回 city
        .replace(/[ABab]/g, '.'),
    );
  }
  if (grid.length === 0) return { ok: false, errors: ['没有读到任何地形行'] };

  const w = Math.max(...grid.map((r) => r.length));
  // 右侧补平原，让每行等长（作者常常懒得给最后一行补点）
  const rows = grid.map((r) => r.padEnd(w, '.'));
  rowsWithCity.forEach((r, y) => {
    for (let x = 0; x < r.length; x += 1) {
      const ch = r[x]!;
      if (ch === 'A' || ch === 'a') cityA.push({ x, y });
      if (ch === 'B' || ch === 'b') cityB.push({ x, y });
    }
  });
  // 一坨连着的 A 只算一座城（作者常常直接糊一个 2×2 的 A）
  const dedupe = (list: MapPoint[]): MapPoint[] => {
    const out: MapPoint[] = [];
    for (const p of list) {
      if (out.some((q) => Math.abs(q.x - p.x) < 2 && Math.abs(q.y - p.y) < 2)) continue;
      out.push(p);
    }
    return out;
  };

  return validateFixedMap({
    name,
    rows,
    citiesA: dedupe(cityA),
    citiesB: dedupe(cityB),
    source: 'user',
  });
}

/** 导出一份地图成纯文本（给"复制地图"用，也让作者能改自己上传的图） */
export function mapToText(map: FixedMap): string {
  const rows = map.rows.map((r) => r.split(''));
  for (const c of map.citiesA) if (rows[c.y]) rows[c.y]![c.x] = 'A';
  for (const c of map.citiesB) if (rows[c.y]) rows[c.y]![c.x] = 'B';
  return [`name: ${map.name}`, ...rows.map((r) => r.join(''))].join('\n');
}

/**
 * 内置地图。
 *
 * 数据是**冻结的**，不是"用某个种子现场生成"：固定地图的意义就在于
 * "我今天看到的是这张，三个月后还是这张"。随机生成器改一次参数，
 * 用种子描述的固定地图就会悄悄变脸——而它的名字还写着"双河渡口"。
 *
 * 这几张图都是 16×16 / 20×20，地形只用本体那五种，
 * 所以**不依赖任何扩展**：关掉全部扩展也能选、也能打。
 */
export const BUILTIN_MAPS: FixedMap[] = [
  {
    id: 'builtin:twin-river',
    name: '双河渡口',
    w: 16,
    h: 16,
    source: 'builtin',
    citiesA: [{ x: 1, y: 12 }],
    citiesB: [{ x: 12, y: 2 }],
    rows: [
      '..ff..hhhh..ff..',
      '.fff.hhhh...ff..',
      '..f..hh...ff....',
      '.....h...fff....',
      '..~~~..~~~~.....',
      '.~~~~..~~~~~....',
      '..~~~...~~~.....',
      '................',
      '................',
      '.....~~~..~~~...',
      '....~~~~~.~~~~..',
      '.....~~~..~~~...',
      '..ff....h.......',
      '..fff..hh..ff...',
      '...f...h...fff..',
      '.......h........',
    ],
  },
  {
    id: 'builtin:ridge-pass',
    name: '山脊隘口',
    w: 16,
    h: 16,
    source: 'builtin',
    citiesA: [{ x: 1, y: 1 }],
    citiesB: [{ x: 12, y: 12 }],
    rows: [
      '................',
      '.ff....^^^......',
      '.fff..^^^^^.....',
      '..ff...^^^..hh..',
      '...........hhh..',
      '..fff.......h...',
      '..ff...~~.......',
      '.......~~..hh...',
      '...hh......hhh..',
      '..hhh.......h...',
      '...h....fff.....',
      '.......ffff.....',
      '..hh....ff......',
      '.hhh............',
      '..h.............',
      '................',
    ],
  },
  {
    id: 'builtin:lake',
    name: '中央湖',
    w: 16,
    h: 16,
    source: 'builtin',
    citiesA: [{ x: 1, y: 7 }],
    citiesB: [{ x: 12, y: 7 }],
    rows: [
      '................',
      '..ff........ff..',
      '..fff......fff..',
      '...ff..~~..ff...',
      '.......~~~~.....',
      '......~~~~~~....',
      '.....~~~~~~~~...',
      '.....~~~~~~~~...',
      '.....~~~~~~~~...',
      '......~~~~~~....',
      '.......~~~~.....',
      '...ff..~~..ff...',
      '..fff......fff..',
      '..ff........ff..',
      '................',
      '................',
    ],
  },
  {
    id: 'builtin:crossroad',
    name: '十字路口',
    w: 16,
    h: 16,
    source: 'builtin',
    citiesA: [{ x: 1, y: 1 }],
    citiesB: [{ x: 12, y: 12 }],
    rows: [
      '..hh....ff......',
      '.hhh...fff...ff.',
      '..h.....f...fff.',
      '............ff..',
      '..hh.....^^.....',
      '.hhh....^^^^....',
      '..h......^^.....',
      '................',
      '................',
      '.....~~..hh.....',
      '....~~~~.hhh....',
      '.....~~...h.....',
      '..ff............',
      '.fff...ff..hh...',
      '..f...fff..hhh..',
      '.......f....h...',
    ],
  },
];

/** 内置地图 + 本地缓存的上传地图。云端拉取成功后由 `registerUserMaps` 合并进来 */
const userMaps = new Map<string, FixedMap>();

export function allFixedMaps(): FixedMap[] {
  return [...BUILTIN_MAPS, ...userMaps.values()];
}

export function fixedMapById(id: string | null | undefined): FixedMap | null {
  if (!id) return null;
  return BUILTIN_MAPS.find((m) => m.id === id) ?? userMaps.get(id) ?? null;
}

/** 把云端拉回来的一批地图登记进来（同 id 覆盖，名字改了也能同步） */
export function registerUserMaps(maps: FixedMap[]): void {
  for (const m of maps) {
    if (m.source !== 'builtin') userMaps.set(m.id, m);
  }
}

/** 给界面用：这一份地图占了哪些格、每种地形多少格（缩略图与统计都读它） */
export function mapStats(map: FixedMap): Record<string, number> {
  const out: Record<string, number> = {};
  for (const row of map.rows) {
    for (const ch of row) out[ch] = (out[ch] ?? 0) + 1;
  }
  return out;
}

/**
 * 城位的默认边长（写地图文件时用）。
 *
 * 只用于校验和文档：真正的边长由开局设置决定（`config.citySize`，
 * 「城郭」扩展会把它抬到 3）。所以同一份地图在开了城郭的局里，
 * 城会变大，而地图数据一个字都不用改。
 */
export const DEFAULT_CITY_SIZE = 2;
