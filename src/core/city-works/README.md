# 「城郭与物料」扩展包 —— 目录说明

> 从单文件 `src/core/city-works.ts`（668 行）拆成文件夹（2026-12-31）。
> 参照 `containment/`（收容）、`cultivation/`（修真）、`seasons/`、`space/` 的组织方式：
> **`index.ts` 是装配车间（不含业务逻辑）；根部的 `../city-works.ts` 只是薄壳。**
>
> 搬家这一步只做**纯移动**：旧代码原样搬进 `legacy/`，行为一个字不改（AGENTS.md 二·五）。
> 新东西（多资源表 / 配方 / 产线 / 联动）以后按 §七 的定案往这里加。

## 1. 目录与职责

| 路径 | 职责 | 备注 |
|---|---|---|
| `../city-works.ts` | **根入口薄壳**：re-export `CITY_WORKS` / `isEcoBuilding` / `cityWorksRecruitBonus` | 只有几行 export，**不加逻辑**。`expansions.ts` / `draft.ts` / `ai*.ts` / 测试只认它 |
| `index.ts` | **装配车间**：把 `legacy/` 里的 `CITY_WORKS` 转手出去；以后的资源表 / 配方 / 产线 / 联动也在这里拼 | 加新东西 = 在 `index.ts` 里加一行 |
| `legacy/city-works.ts` | 旧城郭（**2027-01-01 F 步清理后**：采矿场 + 税官/采矿工/矿队/采矿公司 + 搭在旧建筑上的钩子；粮仓/砖窑/水泥厂/建材基地与旧粮/材已删） | 逐步改造成新模式 |
| `resources.ts` | 新资源表：8 个时代各 2 个（主/次）+ 中间产物（矿石/石油/铝/钨/铝土矿/石英砂/粗稀土/粗钛/钛…）+ 联动资源（太空：钛合金/光学器件；奇想：元素水晶/符文石；修真：玄铁/灵草）| 已建；6~8 代资源、联动资源都挂 `requiresPack`（E1）；石英砂/粗稀土挂 `requiresAny`（信息化或太空任一）；旧粮/材已删 |
| `era-table.ts` | 配方算法：`recipeShares` / `recipeCost`（2 成金 + 2 成次 + 6 成主按 2/3 递减、<10 截断）；联动包的当代主/次覆盖 `applyPackOverride`（太空=钛合金/光学器件；奇想/修真 era3 起=元素水晶/符文石、玄铁/灵草） | 已建（A 步 + 四家联动） |
| `production.ts` | 生产线：设施定义、冶炼/化工配方（含太空 5 条、奇想 6 条、修真 3 条，都带 `requiresPack` 只拦按钮）、能力（含税官光环「收税」`TAX_COLLECT_ABILITY`）、每回合扣料结算 `settleCrucibles` | 已建（C 步）：1~8 代（6~8 代挂 `requiresPack`） |
| `linkage.ts` | 扩展联动（按 `requiresPack` 的资源门 + 配方门 + 单位配方覆盖 + 联动包单位的额外产出入口 `cityWorksExternalBonus`） | **不单独建文件**：分散在 `resources.ts` / `era-table.ts` / `production.ts` / `legacy/city-works.ts`（太空、奇想、修真已落地；诸神走「供奉」核心统一挡；详见计划 §十五~§十八） |

## 2. 依赖方向（红线）

```
index.ts（装配车间）
   ↑
legacy/（旧东西，原样）        新模块（resources / era-table / production）
   ↑
核心（expansions.ts / draft.ts / ai*.ts / 测试）→ 只 import 根部薄壳
```

- 文件夹里的模块**不能反向 import `rules.ts`**（成环）；需要规则层的东西走钩子或注入口（照 `containment/common/*-hook.ts`）。
- 新机制先写「能力」（AGENTS.md 五·四），说明文字由能力出，不写进 `info.ts` 的 `describeUnit`。

## 3. 怎么加新资源 / 新产线

1. 资源注册：照修真包的做法，在 `Expansion.resources` 里声明 `ResourceDef`（`id / name / short / color / summary`）。
2. 配方：在 `era-table.ts` 写「时代 → 资源」表，运行时按表算（不往 416 个兵种的 `costRes` 里手写）。
3. 产线：地形产原始矿（走 `yieldByTerrain`，§二·四 第 11 条），建筑做加工（扣上游、产下游）。
4. 联动：资源在城郭包（§二·六 第 22 条），**没开联动包时资源不出现**（§7.5）。
5. 产量尺子：**全部折成金币（1:1）后，回本速度 = 原版同代 × 2**（§二·六 第 20 条）。
6. 美术不归我们（§二·六 第 22 条）：新单位只写数据。

## 4. 改之前先读

- 总计划与拍板记录：`docs/PLAN-CITY-WORKS-RESET-2026-12-31.md`（§二 拍板、§七 设计空白、§八 步骤）。
- 进度只看 `docs/ROADMAP.md`（J 线）。
