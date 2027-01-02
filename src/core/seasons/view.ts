/**
 * 季节与气候的「给人看的那一面」。
 *
 * ── 为什么单独一个文件 ────────────────────────────────────
 *
 * 以前这三块散在两处：图标与效果文案在 `core/info.ts`，徽章与季节条在
 * `ui/panel.ts`。结果是**核心为了一个扩展开了两个洞**——`info.ts` 要
 * import 气候表，`panel.ts` 要 import 气候表 + 图标 + 季节函数。
 *
 * 把气候搬进扩展（`core/seasons/`）之后，这三块跟着一起搬过来，
 * 核心只通过两个钩子拿**成品**：
 *   · `getTilePanelHtml` —— 格子/单位卡上的天气块（带颜色徽标）
 *   · `topbarBadges`     —— 顶栏的季节常驻徽章
 *
 * ── 产出 HTML 是故意的 ────────────────────────────────────
 *
 * 天气块要带 `.weather-badge.w-cold` 这种按气候分色的徽标，纯文本行表达不了。
 * 扩展是代码不是用户输入，所以这里拼 HTML 不需要转义——但**只有这些常量**
 * 能进来，别把玩家可改的名字往模板里塞。
 */
import { earthW, earthH, earthTiles } from '../query.ts';
import type { GameState } from '../types.ts';
import { CLIMATE_NAME, SEASON_NAME, SEASON_TURNS, seasonOf, type Climate } from './climate.ts';
import {
  climateAt,
  formatTemp,
  isGaleAt,
  precipLabel,
  stepClimateField,
  windAt,
  windLevelOf,
} from './field.ts';
import { driversAt, effectLines, weatherEffect } from './effect.ts';

/** 每个气候的图标。颜色只是辅助，名字和数值才是准的（色弱也得读得懂） */
export const CLIMATE_ICON: Record<Climate, string> = {
  mild: '☀',
  cool: '🍃',
  warm: '🌞',
  cold: '❄',
  hardWinter: '☃',
  hot: '☀',
  blazing: '🔥',
  dampCold: '🌧',
  dampHeat: '♨',
  overcast: '☁',
  downpour: '⛈',
  fog: '🌫',
  gale: '💨',
  thunder: '⚡',
  frozen: '🧊',
  driftIce: '❆',
  storm: '🌪',
};

/** 天气徽标：图标 + 中文名。`w-<id>` 让每种气候有自己的底色 */
export function weatherBadge(c: Climate): string {
  return `<span class="weather-badge w-${c}">${CLIMATE_ICON[c]} ${CLIMATE_NAME[c]}</span>`;
}

/**
 * 风向箭头：指向风**吹向**的方向（八方位），**这一份只给文字面板用**。
 *
 * 侧栏那段是 HTML 文本，画不了会转的箭头，所以这里还是得有一个字符版本。
 * 棋盘上的那层不再用它了（见 `windArrowCells`）：那边的方向交给界面按相机换算。
 *
 * 只用整数比大小，不碰三角函数——回放两端得印出同一个字。
 * 横竖占优（1:3 以上）就画直箭头，否则画斜的。
 */
function windArrow(w: { x: number; y: number }): string {
  if (w.x === 0 && w.y === 0) return '';
  const ax = Math.abs(w.x);
  const ay = Math.abs(w.y);
  if (ax * 3 < ay) return w.y > 0 ? ' ↓' : ' ↑';
  if (ay * 3 < ax) return w.x > 0 ? ' →' : ' ←';
  if (w.y > 0) return w.x > 0 ? ' ↘' : ' ↙';
  return w.x > 0 ? ' ↗' : ' ↖';
}

/**
 * 天气预报（2027-01-01 用户定）：**预报下一轮**这一格会变成什么天气。
 *
 * 天气场是确定性的（温度、风、湿度按固定公式每轮推一步），所以"下一轮"
 * 可以精确预演：把当前 `state` 浅拷一份、`round + 1`（因为 `onRoundEnd`
 * 是在 `round` 刚 +1 的那一下调 `stepClimateField`，`seasonBaseOf` 等
 * 都读新 round），再跑一次 `stepClimateField`，最后用 `climateAt` 读那一格。
 *
 * **不许写回真实 state**：tiles 与 custom 是浅拷贝 + 每格新对象（`setBoardTile`
 * 只在数组被标成共享时才拷贝，所以这里直接把数组换成 `slice()` 的新数组，
 * 写进去的格子也都是新对象）。只算一格的天气，不碰棋盘状态。
 *
 * 失败兜底：任何一步算不出（比如地球格越界）就返回 null，调用方不显示预报行。
 */
export interface WeatherForecast {
  /** 这一格现在 */
  now: { climate: Climate; temp: number; rh: number; windLevel: number; windDir: string; precip: string };
  /** 同格下一轮 */
  next: { climate: Climate; temp: number; rh: number; windLevel: number; windDir: string; precip: string };
}

function cellWeather(s: GameState, x: number, y: number): WeatherForecast['now'] {
  const d = driversAt(s, x, y);
  return {
    climate: climateAt(s, x, y),
    temp: d.temp,
    rh: d.rh,
    windLevel: windLevelOf(d.wind),
    windDir: windArrow(windAt(s, x, y)),
    precip: d.precip === 'none' ? '' : precipLabel(d.precip),
  };
}

export function forecastNextRound(s: GameState, x: number, y: number): WeatherForecast | null {
  if (x < 0 || y < 0 || x >= earthW(s) || y >= earthH(s)) return null;
  const now = cellWeather(s, x, y);
  // 浅拷：只换 tiles（每格新对象）与 round，其余字段全指向原 state 的只读内容
  const tiles = earthTiles(s).map((t) => ({ ...t, custom: t.custom ? { ...t.custom } : t.custom }));
  const sim: GameState = { ...s, tiles, round: (s.round ?? 1) + 1 };
  stepClimateField(sim);
  const next = cellWeather(sim, x, y);
  return { now, next };
}

/** 预报行的四条：天气图标变化 / 温度 / 湿度 / 风（风向+风级），每行 `旧 转 新` */
export function forecastLines(f: WeatherForecast): string[] {
  const { now: a, next: b } = f;
  const same = (l: string, r: string) => (l === r ? l : `${l} 转 ${r}`);
  return [
    `${CLIMATE_ICON[a.climate]} ${CLIMATE_NAME[a.climate]} 转 ${CLIMATE_ICON[b.climate]} ${CLIMATE_NAME[b.climate]}`,
    `${same(formatTemp(a.temp), formatTemp(b.temp))}`,
    `${same(`湿度 ${a.rh}%`, `湿度 ${b.rh}%`)}`,
    `${same(`风 ${a.windLevel} 级${a.windDir}`, `风 ${b.windLevel} 级${b.windDir}`)}`,
  ];
}

/**
 * 预报行的表格版（2027-01-01 用户）：「旧值」一列、「转」一列、「新值」一列，
 * 上下对齐；**数值没变时不写两遍**——只写一个值、箭头留空。
 *
 * 返回 4 行，每行 `{ before, arrow, after }`：
 *   · 天气：`☀ 温和 | | ☀ 温和`（没变就只写一组）
 *   · 温度：`15.1°C | → | 17.1°C`
 *   · 湿度：`湿度 45% | → | 湿度 47%`
 *   · 风：`风 5 级 → | → | 风 3 级 →`
 */
export interface ForecastRow {
  before: string;
  arrow: string;
  after: string;
}

/** 天气那一条：给徽标用（图标+名字 两个节点），不受「旧值 / 转 / 新值」三列约束 */
export function forecastWeatherCells(f: WeatherForecast): { before: string; next: string | null } {
  const wIcon = (c: Climate) => `${CLIMATE_ICON[c]} ${CLIMATE_NAME[c]}`;
  const b = wIcon(f.now.climate);
  const n = wIcon(f.next.climate);
  return { before: b, next: b === n ? null : n };
}

export function forecastRows(f: WeatherForecast): ForecastRow[] {
  const { now: a, next: b } = f;
  const row = (before: string, after: string) =>
    before === after ? { before, arrow: '', after: '' } : { before, arrow: '→', after };
  return [
    row(formatTemp(a.temp), formatTemp(b.temp)),
    row(`湿度 ${a.rh}%`, `湿度 ${b.rh}%`),
    row(`风 ${a.windLevel} 级${a.windDir}`, `风 ${b.windLevel} 级${b.windDir}`),
  ];
}

/**
 * 天气说明块：**带预报的徽标** + 读数 + 逐条效果 + 三行对齐的预报。
 *
 * 效果文字从效果表派生，不维护第二份；读数从场上现取。
 * 单列一行温度/湿度是有用的：没有它，玩家只能看到"浓雾"这个结论，
 * 看不到"14°C、湿度快满了"这个原因，也就没法理解为什么沿海先起雾。
 *
 * 预报（2027-01-01 用户二改）：**不再单列一行天气**——
 *   · 最上面的徽标直接是「旧图标 旧名字 → 新图标 新名字」，没变就只写一个徽标；
 *   · 下面三行（温度 / 湿度 / 风）是两列对齐的「旧值 → 新值」，没变只写旧值、箭头留空。
 */
export function weatherBlock(
  s: GameState,
  x: number,
  y: number,
  c: Climate,
): string {
  /*
   * 读数与效果都从**驱动**来，不是从标签来。
   *
   * 这是这次改造的关键：标签只决定徽标上的名字和颜色，真正的数字是
   * "温度多少度、湿度多少、风几级"各自算出来的。所以会出现
   * "徽标写着温和、但底下写着空军逆风 +1"——那不是 bug，是天气本来就有
   * 多个维度，徽标只能挑一个说。
   */
  const d = driversAt(s, x, y);
  const lines = effectLines(weatherEffect(d));
  const body =
    lines.length === 0
      ? `<div class="weather-none">这一格没有额外影响。</div>`
      : `<div class="unit-notes">${lines.map((l) => `<div>· ${l}</div>`).join('')}</div>`;
  const dir = windArrow(windAt(s, x, y));
  const fc = forecastNextRound(s, x, y);
  // 最上面：旧徽标 → 新徽标（天气没变就只写当前徽标；没预报时也只能写当前徽标）
  const wCells = fc ? forecastWeatherCells(fc) : null;
  const badgeHtml =
    wCells && wCells.next
      ? `<span class="weather-badge-pair">${weatherBadge(fc!.now.climate)}<span class="weather-arrow">→</span>${weatherBadge(fc!.next.climate)}</span>`
      : weatherBadge(c);
  /*
   * 读数 + 预报合成一块（2027-01-01 三改）：上面不再单独写一行"现在多少度"，
   * 温度/湿度/风三行直接就是「现在 → 下一轮」。没有预报时退回原来的单行读数
   * （降水那半句只在这里有，预报的三行装不下）。
   */
  const nowLine =
    `<div class="weather-readout">${formatTemp(d.temp)} · 相对湿度 ${d.rh}%` +
    `${d.precip === 'none' ? '' : ` · ${precipLabel(d.precip)}`}` +
    ` · 风力 ${windLevelOf(d.wind)} 级${dir}</div>`;
  const fcHtml = fc
    ? `<div class="weather-readout weather-forecast">${forecastRows(fc)
        .map(
          (r) =>
            `<div class="weather-fc-row"><span class="wfc-before">${r.before}</span><span class="wfc-arrow">${r.arrow}</span><span class="wfc-after">${r.after}</span></div>`,
        )
        .join('')}</div>`
    : nowLine;
  return `<div class="weather-box">${badgeHtml}${fcHtml}${body}</div>`;
}

/**
 * 顶栏的季节徽章文案。
 *
 * 以前在 `ui/panel.ts` 里，靠 `TopbarState.season` 一个字段传进去——
 * 那是核心为这个扩展开的一个具名口子。现在走 `topbarBadges`，
 * 核心只认"一个 id 一段文字"。
 */
export function seasonLabel(round: number): string {
  // 入参是**第几轮**（state.round，走完一圈才 +1），不是行动序号——见 climate.ts 的 seasonOf
  const season = seasonOf(round);
  const left = SEASON_TURNS - ((Math.max(1, round) - 1) % SEASON_TURNS);
  return `${SEASON_NAME[season]} · 剩 ${left} 轮`;
}

/**
 * 天气视图：整张图按"这一格是什么天气"染色。
 *
 * 和灵气视图的区别很实在——灵气是**连续的场**（同一支绿分五档），
 * 天气是**离散的标签**（十四种各一个色相）。所以这里不需要分档，
 * 一张表查到底。
 */
const CLIMATE_TINT: Record<Climate, string> = {
  mild: 'rgba(0, 0, 0, 0)',
  cool: 'rgba(110, 190, 190, 0.24)',
  warm: 'rgba(245, 200, 110, 0.26)',
  cold: 'rgba(120, 170, 220, 0.30)',
  hardWinter: 'rgba(90, 130, 200, 0.46)',
  hot: 'rgba(240, 160, 80, 0.28)',
  blazing: 'rgba(230, 110, 60, 0.44)',
  dampCold: 'rgba(90, 160, 170, 0.34)',
  dampHeat: 'rgba(200, 110, 150, 0.34)',
  overcast: 'rgba(140, 145, 155, 0.34)',
  downpour: 'rgba(80, 110, 160, 0.48)',
  fog: 'rgba(200, 205, 210, 0.46)',
  gale: 'rgba(150, 175, 200, 0.30)',
  thunder: 'rgba(180, 150, 60, 0.44)',
  frozen: 'rgba(150, 215, 235, 0.50)',
  driftIce: 'rgba(175, 220, 240, 0.36)',
  storm: 'rgba(110, 90, 160, 0.48)',
};

/**
 * 风向上的方向：**只给刮大风的那几格，而且只给方向，不给字符**。
 *
 * 2026-12-14 改：以前这里返回的是 `↘` `↑` 这类**字符箭头**，核心把它当普通的字
 * 印在格中央——而字形的朝向是死的，相机一转（甚至只是默认的 45° 斜视角）
 * 就和地形对不上。实机上看到的就是"风向箭头永远指屏幕下方"。
 *
 * 方向是**数据**，不是文字：这里只说"世界坐标里往哪吹"，换算成屏幕角度
 * 是界面层的事（它才知道相机转到哪了）。所以这条走 `arrows` 而不是 `glyph`。
 *
 * 全图铺箭头太吵——秋天大风能占四分之一的地，而且大多数格子的风根本不影响规则。
 * 只标"风真的会收钱的地方"，玩家一眼就知道该绕哪边走。再隔一格画一个，
 * 免得大风季整片棋盘长毛。
 */
export function windArrowCells(
  s: GameState,
): Array<{ x: number; y: number; dir: { x: number; y: number } }> {
  const out: Array<{ x: number; y: number; dir: { x: number; y: number } }> = [];
  for (let y = 0; y < earthH(s); y++) {
    for (let x = 0; x < earthW(s); x++) {
      if ((x + y) % 2 !== 0) continue; // 隔一格画一个
      if (!isGaleAt(s, x, y)) continue;
      const w = windAt(s, x, y);
      if (w.x === 0 && w.y === 0) continue;
      out.push({ x, y, dir: w });
    }
  }
  return out;
}

/**
 * 每格的天气染色。**"温和"不画**——它占了绝大多数格子，
 * 画一层透明色只会让整张图看起来什么都没发生；留白反而是"这里没事"。
 *
 * 返回全图，**不裁视野**：遮蔽统一由 `fog.ts` 的 `onlyVisibleCells` 在渲染前做。
 * 天气场是按全图算的，不裁就等于把对面的地形和建筑分布摊开给你看。
 */
export function climateOverlayCells(
  s: GameState,
): Array<{ x: number; y: number; color: string }> {
  const out: Array<{ x: number; y: number; color: string }> = [];
  for (let y = 0; y < earthH(s); y++) {
    for (let x = 0; x < earthW(s); x++) {
      const c = climateAt(s, x, y);
      if (c === 'mild') continue;
      out.push({ x, y, color: CLIMATE_TINT[c] });
    }
  }
  return out;
}
