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
import { earthW, earthH } from '../query.ts';
import type { GameState } from '../types.ts';
import { CLIMATE_NAME, SEASON_NAME, SEASON_TURNS, seasonOf, type Climate } from './climate.ts';
import {
  climateAt,
  formatTemp,
  isGaleAt,
  precipLabel,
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
 * 天气说明块：徽标 + **气象读数** + 逐条效果。
 *
 * 效果文字从效果表派生，不维护第二份；读数从场上现取。
 * 单列一行温度/湿度是有用的：没有它，玩家只能看到"浓雾"这个结论，
 * 看不到"14°C、湿度快满了"这个原因，也就没法理解为什么沿海先起雾。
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
  // 风力放在读数里：不然"大风"只是个名字，玩家不知道风有多大、
  // 也不知道往哪边吹——而这两件事正是它唯一的规则含义。
  const dir = windArrow(windAt(s, x, y));
  return (
    `<div class="weather-box">${weatherBadge(c)}` +
    `<div class="weather-readout">${formatTemp(d.temp)} · 相对湿度 ${d.rh}%` +
    `${d.precip === 'none' ? '' : ` · ${precipLabel(d.precip)}`}` +
    ` · 风力 ${windLevelOf(d.wind)} 级${dir}</div>` +
    `${body}</div>`
  );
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
  return `${SEASON_NAME[season]} · 剩 ${left} 回合`;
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
