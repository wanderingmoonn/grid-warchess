/**
 * 空军扩展（`air`）斜俯视 3D 微缩美术总注册入口。
 *
 * 按批次分模块（18/18 全覆盖）：
 * - `angled-units-air-e45.ts`：首批 9 个（时代 4 侦察气球/侦察机/双翼机 + 时代 5 二战活塞机群）；
 * - `angled-units-air-e6.ts`：第二批 9 个（时代 6 喷气/隐身/攻击机/武直/无人机/战略/预警/电子战/重运）。
 */

import type { Era1UnitSpec } from './angled-units-era1.ts';
import { AIR_E45_UNIT_SPECS } from './angled-units-air-e45.ts';
import { AIR_E6_UNIT_SPECS } from './angled-units-air-e6.ts';

export const AIR_UNIT_SPECS: Record<string, Era1UnitSpec> = {
  ...AIR_E45_UNIT_SPECS,
  ...AIR_E6_UNIT_SPECS,
};
