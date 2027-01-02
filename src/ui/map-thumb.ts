/**
 * 固定地图的缩略图。
 *
 * 用**内联 SVG，同色相邻格合并成一个 rect**（2027-01-02 起；原来一格一个 rect），不用 canvas：
 *   · canvas 要等 DOM 插进去之后再跑一遍绘制代码，开局面板每次重绘都得再补一次；
 *   · SVG 是纯字符串，跟着面板一起出现、一起消失，没有"第二遍绘制"这回事。
 * 代价是节点多（16×16 一张最多 256 个 rect；合并后一般降到几十个）。五张图一起铺在一个弹窗里
 * 也就几百个 rect——比"缩略图糊成一团"划算。
 */

import type { FixedMap, MapPoint } from '../core/fixed-maps.ts';

/** 地形配色：和 style.css 里那套保持一致，缩略图才和进局后看到的是同一种绿 */
const COLOR: Record<string, string> = {
  '.': '#dfe9d3', // 平原
  f: '#aecb98', // 森林
  h: '#ddcba6', // 丘陵
  '~': '#a8cadf', // 水
  '^': '#c4ccd6', // 山
  '=': '#c9a878', // 桥
  /*
   * 扩展地形也要有颜色。
   *
   * 这份表和样式表里的 `--plateau/--valley/...` 是同一批颜色（直接抄过来，
   * 因为 SVG 内联字符串读不到 CSS 变量）。以前这里只有本体六种，于是
   * "含沼泽的地图"缩略图会缺一片格子——看起来像坏图，其实只是没配颜色。
   */
  P: '#e7ecdf', // 台地
  v: '#c3cfa6', // 谷地
  w: '#a9b795', // 沼泽
  d: '#e8d9a8', // 沙丘
  s: '#b7dcd6', // 浅流
  D: '#4a7fa6', // 深水
};

const TEAM_A = '#b8433a';
const TEAM_B = '#2f6ea8';
/* 第三四席：和顶栏那套"红蓝绿黄"一致，否则缩略图上的颜色和进局后对不上 */
const TEAM_C = '#3f7f4a';
const TEAM_D = '#b58a2a';

/**
 * 一张地图的缩略图（SVG 字符串）。
 *
 * @param cell 每格画多少个 SVG 单位。1 就够——`viewBox` 会缩放到 CSS 尺寸。
 * @param size 天了的城边长（默认 2），只影响画出来的方块大小。
 * @param extra 第三四席的城位。**只有关卡会有**——公开的地图格式只有 A/B 两组，
 *   不放这个参数的话，三家关卡的缩略图会少画一座城，看起来像坏图。
 */
export function mapThumbSvg(
  map: FixedMap,
  citySize = 2,
  extra?: Partial<Record<'C' | 'D', MapPoint[]>>,
): string {
  /*
   * 同一行里相邻的**同色格合并成一个横向 rect**（2027-01-02）。
   *
   * 原来是「一格一个 rect」：一张 22×14 的关 ≈ 300 个节点，选关页几十关就是
   * 两万多个 DOM 节点——每次重绘（切页签、点一关）都要重新解析一遍，
   * DOM 冒烟测试里反复切页签时堆内存被打满（V8 默认 4G 直接 OOM）。
   * 合并不改变画面（同色相邻块拼起来和分开画一模一样），节点数降到 1/4 左右。
   */
  const cells: string[] = [];
  for (let y = 0; y < map.h; y += 1) {
    const row = map.rows[y] ?? '';
    let runFill = '';
    let runStart = 0;
    const flush = (end: number) => {
      if (!runFill) return;
      cells.push(`<rect x="${runStart}" y="${y}" width="${end - runStart}" height="1" fill="${runFill}"/>`);
      runFill = '';
    };
    for (let x = 0; x < map.w; x += 1) {
      const ch = row[x] ?? '.';
      const fill = COLOR[ch];
      if (!fill) { flush(x); continue; } // 不认识的字符画成透明，让问题一眼看出来
      if (fill !== runFill) { flush(x); runFill = fill; runStart = x; }
    }
    flush(map.w);
  }
  // 城：地图数据只存左上角，这里按边长画一个实心方块盖在地形上
  for (const [list, color] of [
    [map.citiesA, TEAM_A],
    [map.citiesB, TEAM_B],
    [extra?.C ?? [], TEAM_C],
    [extra?.D ?? [], TEAM_D],
  ] as const) {
    for (const c of list) {
      cells.push(
        `<rect x="${c.x}" y="${c.y}" width="${citySize}" height="${citySize}" fill="${color}" stroke="#2b2823" stroke-width="0.25"/>`,
      );
    }
  }
  return `<svg class="map-thumb" viewBox="0 0 ${map.w} ${map.h}" preserveAspectRatio="xMidYMid meet" aria-hidden="true" focusable="false">${cells.join('')}</svg>`;
}
