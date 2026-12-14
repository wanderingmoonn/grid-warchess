/**
 * 海军扩展（`naval`）斜俯视 3D 微缩美术总注册入口。
 *
 * 按时代分模块（41/41 全覆盖）：
 * - `angled-units-naval-e23.ts`：时代 2（古典桨帆/船坞）+ 时代 3（大航海风帆/宝船/龟船/火船），共 9 个；
 * - `angled-units-naval-e4.ts`：时代 4（蒸汽铁甲/护卫舰/重炮舰/鱼雷艇/布雷/扫雷/潜艇/运输/造船厂），共 8 个；
 * - `angled-units-naval-e5.ts`：时代 5（二战巡洋/战列/战巡/航母 2×2/轻母/航战/远洋潜艇/登陆/潜母/维修），共 12 个；
 * - `angled-units-naval-e6.ts`：时代 6（2×2 核航母/超巡/神盾/核常潜艇/两栖/导弹艇/濒海/无人艇/补给/钻井/海军船台），共 12 个。
 */

import type { Era1UnitSpec } from './angled-units-era1.ts';
import { NAVAL_E23_UNIT_SPECS } from './angled-units-naval-e23.ts';
import { NAVAL_E4_UNIT_SPECS } from './angled-units-naval-e4.ts';
import { NAVAL_E5_UNIT_SPECS } from './angled-units-naval-e5.ts';
import { NAVAL_E6_UNIT_SPECS } from './angled-units-naval-e6.ts';

export const NAVAL_UNIT_SPECS: Record<string, Era1UnitSpec> = {
  ...NAVAL_E23_UNIT_SPECS,
  ...NAVAL_E4_UNIT_SPECS,
  ...NAVAL_E5_UNIT_SPECS,
  ...NAVAL_E6_UNIT_SPECS,
};
