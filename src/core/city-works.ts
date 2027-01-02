/**
 * 「城郭与物料」扩展包的**根入口**（薄壳）。
 *
 * 真正的代码在 `src/core/city-works/` 文件夹里（见 `city-works/README.md`）。
 * 这里只做一件事：把 `CITY_WORKS` 和老导出转手出去——
 * `expansions.ts` / `draft.ts` / `ai*.ts` / 测试只认这个路径。
 *
 * ⚠️ 别在这里加逻辑——加任何东西都会让"从文件夹迁移"又变成单文件大杂烩。
 */

export { CITY_WORKS, isEcoBuilding, cityWorksRecruitBonus, cityWorksExternalBonus } from './city-works/index.ts';
