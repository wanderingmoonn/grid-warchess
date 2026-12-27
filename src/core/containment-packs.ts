/**
 * 「收容」扩展包的**根入口**（薄壳）。
 *
 * 真正的代码在 `src/core/containment/` 文件夹里（见 `containment/README.md`）。
 * 这里只做两件事：
 *   1. 把 `CONTAINMENT`（`Expansion` 对象）转手出去——`expansions.ts` 只认这一行 import；
 *   2. 把旧的导出路径原样转出去（测试 / 其它模块的 `import { ... } from '.../containment-packs.ts'` 不用改）。
 *
 * ⚠️ 别在这里加逻辑——加任何东西都会让"从文件夹迁移"又变成单文件大杂烩。
 */

export { CONTAINMENT } from './containment/index.ts';
export {
  CONTAINMENT_ID,
  CONTAINMENT_PLACEHOLDER_STATUS,
  STATUE,
  STATUE_GAZE,
  SUPER_SENSE,
  STATUE_DUST_ABILITY,
  STATUE_DUST_KIND,
  STATUE_DUST_RADIUS,
  STATUE_DUST_DAMAGE,
  STATUE_DUST_TURNS,
  statueIsWatched,
} from './containment/index.ts';
