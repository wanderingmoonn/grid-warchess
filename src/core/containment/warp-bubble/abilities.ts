/**
 * 「曲速泡」能力定义（信息深度 9999，作者 2026-12-25 定：近乎必杀）。
 *
 * 能力本身只承载**深度**：抹杀那一下走 `api.hurt(..., { sourceAbility: 'warp-bubble' })`，
 * 深度从 `AbilityDef.infoDepth` 读（收容包的深度表 `docs/AUDIT-CONTAINMENT-CONFLICTS-2026-12-22.md`）。
 * 传送 / 复制 / 离开抹杀的执行全部在 `hooks.ts` 的 `onUnitStep` 里（和螺旋路一样：
 * 跨格、逐格的东西写在模块 `hooks` 上）。
 *
 * 场的两个单位都带这条能力（复制品连 `extraAbilities` 一起抄），所以「原件」和「复制品」
 * 身上都有同一个深度 9999 的能力可被比较。
 */
import type { AbilityDef } from '../../abilities.ts';
import { WARP_ABILITY, WARP_DEPTH } from './data.ts';

export const WARP_ABILITY_DEF: AbilityDef = {
  id: WARP_ABILITY,
  name: '曲速泡',
  summary:
    '传送点上会造出一个完全相同的复制品；传送点上的两个单位只要有任意一方离开传送点格，另一方就会受到无视护甲的最大生命 101% 伤害（信息深度 9999）。',
  group: 'attack',
  infoDepth: WARP_DEPTH,
};
