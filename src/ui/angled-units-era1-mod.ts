/**
 * 时代军备（`era-arms`）· **青铜时代**补充兵种的贴图。
 *
 * 这张表单独一张，**不往原版 `ERA1_UNIT_SPECS` 里塞**：
 * 原版那张表是"原版 12 个兵种"的定稿，混进扩展包的兵会让以后想查
 * "原版到底有哪些"变难。这里只在 `angled-units.ts` 的总表里并入。
 *
 * 加新兵种：写一个 `paintXxx` → 在这张表里登记 → 填好尺寸参数。
 * 写法照 `angled-units-era1-parts.ts` 文件头的模板。
 */

import type { AngledUnitPaintOpts, TeamClothPalette } from './angled-units.ts';
import type { Era1UnitSpec } from './angled-units-era1.ts';
import {
  paintBronzeChariot,
  paintBronzeTrireme,
  paintBronzeRam,
  paintBronzeWatchtower,
  paintBronzeSlinger,
  paintBronzeJavelineer,
  paintBronzeAxeman,
  paintBronzeSwordsman,
  paintBronzeSkirmisher,
  paintBronzeNubianArcher,
  paintBronzeEngineer,
  paintBronzePalisade,
  paintBronzeRammedWall,
} from './angled-units-era1-parts.ts';

/** 战车：两匹马 + 两轮车 + 驭手和武士。见 `paintBronzeChariot` 的注释。 */
function paintChariot(ctx: CanvasRenderingContext2D, pal: TeamClothPalette, opts: AngledUnitPaintOpts): void {
  paintBronzeChariot(ctx, pal, opts, {});
}

/** 旌旗车：在战车骨架上高竖青铜号令大旌旗（呼应 aura-command）。 */
function paintStandardChariot(ctx: CanvasRenderingContext2D, pal: TeamClothPalette, opts: AngledUnitPaintOpts): void {
  paintBronzeChariot(ctx, pal, opts, { crew: 'driver-only', standard: 17.5 });
}

export const ERA1_MOD_UNIT_SPECS: Readonly<Record<string, Era1UnitSpec>> = {
  // 三层桨战船：水面单位。水圈比船身略大，血条压到船身下方
  anc_trireme: { paint: paintBronzeTrireme, waterUnit: true, barY: 11.5, hitTop: 30 },
  // 攻城槌：带坡顶棚的四轮车，比步兵高一点、宽不少
  anc_ram: { paint: paintBronzeRam, ringRx: 12.6, ringRy: 5.2, barY: 6.2, hitTop: 30 },
  // 投石兵 / 标枪兵：双人步兵骨架，标枪兵手里多一把杆，头顶更高
  anc_slinger: { paint: paintBronzeSlinger, ringRx: 9.8, ringRy: 4.2, hitTop: 27 },
  anc_javelineer: { paint: paintBronzeJavelineer, ringRx: 9.8, ringRy: 4.2, hitTop: 29 },
  // 战斧手：宽刃青铜战斧斜举前劈；剑士：圆盾占面积，光环略宽
  anc_axeman: { paint: paintBronzeAxeman, ringRx: 10.2, ringRy: 4.3, hitTop: 27 },
  anc_bronzesword: { paint: paintBronzeSwordsman, ringRx: 10.4, ringRy: 4.4, hitTop: 26 },
  // 轻盾兵 / 努比亚弓手：大圆盾步兵与半跪隐匿长弓手
  anc_skirmisher: { paint: paintBronzeSkirmisher, ringRx: 10.4, ringRy: 4.4, hitTop: 27 },
  anc_nubian: { paint: paintBronzeNubianArcher, ringRx: 9.8, ringRy: 4.2, hitTop: 27 },
  // 工匠：单人青铜大匠 + 工具箱
  anc_engineer: { paint: paintBronzeEngineer, ringRx: 10.2, ringRy: 4.4, hitTop: 27 },
  // 三件青铜工事：瞭望塔 / 栅栏 / 夯土城墙
  anc_watchtower: { paint: paintBronzeWatchtower, ringRx: 11.6, ringRy: 5.0, barY: 5.8, hitTop: 36 },
  anc_palisade: { paint: paintBronzePalisade, ringRx: 11.8, ringRy: 5.0, barY: 5.8, hitTop: 26 },
  anc_rammed_wall: { paint: paintBronzeRammedWall, ringRx: 12.2, ringRy: 5.2, barY: 5.8, hitTop: 26 },
  // 战车与旌旗车：两匹马拉双轮车，旌旗车高竖大旗
  anc_chariot: { paint: paintChariot, ringRx: 13.2, ringRy: 5.6, barY: 6.4, hitTop: 27 },
  anc_standard: { paint: paintStandardChariot, ringRx: 13.2, ringRy: 5.6, barY: 6.4, hitTop: 34 },
};
