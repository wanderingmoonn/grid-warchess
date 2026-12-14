/**
 * 海军扩展（`naval`）斜俯视 3D 微缩美术总注册入口。
 *
 * 按时代分模块：
 * - `angled-units-naval-e23.ts`：时代 2（古典桨帆/船坞）+ 时代 3（大航海风帆/宝船/龟船/火船），共 9 个；
 * - `angled-units-naval-e4.ts`：时代 4（蒸汽铁甲/护卫舰/重炮舰/鱼雷艇/布雷/扫雷/潜艇/运输/造船厂），共 8 个；
 * - 后续按验收批次依次接入时代 5（12）、时代 6（12）。
 */

import type { Era1UnitSpec } from './angled-units-era1.ts';
import { NAVAL_E23_UNIT_SPECS } from './angled-units-naval-e23.ts';
import { NAVAL_E4_UNIT_SPECS } from './angled-units-naval-e4.ts';

export const NAVAL_UNIT_SPECS: Record<string, Era1UnitSpec> = {
  ...NAVAL_E23_UNIT_SPECS,
  ...NAVAL_E4_UNIT_SPECS,
};
