/**
 * 「城郭与物料」扩展包 —— 装配车间。
 *
 * 这个文件**不含任何业务逻辑**：只负责把各模块（`legacy/` 与以后的
 * `resources` / `recipe` / `production` / `linkage`）拼成 `CITY_WORKS`。
 * 详见 `./README.md`。
 *
 * 2026-12-31 搬家：旧单文件 `city-works.ts` 原样搬进 `legacy/`，行为不变。
 */

export { CITY_WORKS, isEcoBuilding, cityWorksRecruitBonus, cityWorksExternalBonus } from './legacy/city-works.ts';
