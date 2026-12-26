# 收容物「无限空间」（异空间类 · 第 26 只）落地方案

> 2026-12-26 讨论定稿。**只写方案和步骤，进度以 `docs/ROADMAP.md` 为准**。
> 上一只异空间收容物「死境之门」的方案 → `docs/PLAN-CONTAINMENT-DEATH-GATE-2026-12-26.md`；
> 异空间类的总讨论 → `docs/DESIGN-CONTAINMENT-SPACES-2026-12-25.md`。

## 进度表

| 步骤 | 要做什么 / 处理什么问题 | 如何验收 | 状态 |
|---|---|---|---|
| A. 数据与能力 | 常量（图 id / 深度 93 / 四条能力 id）；四张能力定义（周期边界 / 吞人 / 地形刷新 / 出口），`infoDepth` 全 93；出口地形（属性同平原） | `tsc` 绿；能力表能查到 4 条能力，深度都是 93 | 完成 |
| B. 建图与进场 | `SpaceDef` + `onSpaceEnteredFromOutside`（建图=进场）：和地球一样大的图（全平原）、`wrap: true`；随机一格放出口 | 进场后 `state.boards['infinite-space']` 存在、宽高 = 地球、有 1 个出口 | 完成 |
| C. 周期边界（核心） | `Board.wrap` 字段（核心按它绕）：寻路邻格绕圈（走）；`visibleTilesOn` 视野圆绕圈；`terrainBlocksSight` 视线绕圈；`canStrike` 射程绕圈；**追加 103dc6a7**：`distBetweenUnits` / `strikeDistance`（query.ts）——所以射程、近战判定、命中距离全部派生；`visionCircleCells`、tileVisibleTo、threatTiles、`strikeCoverCells`（溅射）、AI 的 `distance()`（`initDistance` 在 aiNextActionCore 作用域内切到绕圈口径） | 从 x=0 往左一步能走到 x=w-1；绕圈的视线/射程能打得到；威胁圈/溅射也绕圈 | 完成 |
| D. 吞人 | 每个圈开始（`onRoundEnd` 判圈号）1/10 概率：随机挑地球上非建筑单位 → 搬进空间里它能站立的随机格；过 `askDisplaceGate`（深度 93） | 有的圈吞、有的圈不吞；被吞单位落到可站格；建筑不被吞 | 完成 |
| E. 视野外地形刷新 | 每 turn 末（`onTurnEnd`）：所有阵营可见格并集 → 视野外每格随机换成本刻地球存在的非城市地形；视野内不动 | 视野里的格不变、视野外的格变；刷新池只含地球此刻有的非城市地形 | 完成 |
| F. 出口 | 特殊地形 `infinite-exit`；踩上去 → 随机传送到地球可站格（过 `askDisplaceGate` 深度 93）；刷新后没出口 → 视野外随机一格重放 | 踩出口传回地球可站格；出口被刷掉后重放且全场只有 1 个 | 完成 |
| G. 测试与收尾 | `scripts/tests/packs/infinite-space.test.ts`（11 项）；挂进 `test-rules.ts`；规则书 manualNotes | 新用例全绿；既有用例不回归 | 完成 |

## 一、定案（用户 2026-12-26 原话口径）

1. **尺寸**：和地球一样大。
2. **吞人**：每个 **round** 开始时有 **1/10 概率**吞人；随机吞一个**非建筑单位**（不分阵营），
   落点是空间里**一个它能站立的随机格**。
3. **地形刷新**：**视野外**每 turn 末刷新**任意地形**——不用管是否可通行，
   只要是**那个时刻地球上有的非城市地形**就行。不用处理"卡在城市里或者死地"的问题（因为都是在视野外刷新的）。
4. **出口**：如果刷新地形之后**没有出口**了，就随机在一个**视野外**格刷一个出口。
   单位**踩上出口**就随机传送到地球上一个**可站立的格**。
5. **周期边界**：理论上**走、视线、射程都要管**。
6. **机制全部做成能力**（信息深度**统一 93**）。
7. **只有一个出口**（全场唯一）。

## 二、落到现有机制

| 规则 | 用什么 |
|---|---|
| 空间图 / 建图=进场 | `SpaceDef` + `onSpaceEnteredFromOutside`（照死境之门 `DEATH_GATE_SPACE` / `ensureDeathRealm`） |
| 周期边界（核心） | `Board.wrap?: boolean` 新字段（存进存档，不用迁移：老档没这个字段 = false）；核心在 `searchMovement`、`visibleTilesOn`、`terrainBlocksSight`、`canStrike` 里按它绕 |
| 吞人 | `onRoundEnd`（`round` 变了那一拍）判 1/10；随机源走 `api.hashPick`（确定性）；搬人走 `askDisplaceGate` + `notifyDisplaced`（深度=吞人能力 93） |
| 视野外刷新 | `onTurnEnd`：`visibleTilesOn(s, p, board)` 对所有席位取并集；不可见格随机换地形；刷新池 = `terrainTableFor(...)` 里地球此刻有的非城市地形 |
| 出口 | 扩展地形 `infinite-exit`（`TerrainDef`，属性同平原、`color` 蓝）；`onUnitStep` 落脚格是出口 → 传回地球可站格 |
| 能力深度 | 4 条 `AbilityDef`（`infinite-wrap` / `infinite-swallow` / `infinite-refresh` / `infinite-exit-portal`），`infoDepth: 93` |

## 三、待定 / 留给后续

1. ~~周期边界的射程/光环绕圈还没接全~~ → **已接（103dc6a7）**：`distBetweenUnits`/`strikeDistance`、`visionCircleCells`、`tileVisibleTo`、`threatTiles`、`strikeCoverCells`、AI 的 `distance()`（`initDistance`）。剩下没接的：`ai.ts`（初级/中级 AI）里直接写 `Math.abs(e.x - x)…` 的地方、以及 `fog.ts` 的 `playerView` 其它边缘路径（按图走 `visibleTilesOn`，已绕）。
2. **吞人时落点**：目前是"空间里任一个该单位能站立的格"（含出口格——落到出口上再踩才传）。
3. **刷新池**：「地球上此刻存在的非城市地形」= 遍历地球 `tiles` 的 `terrain` 去重（去掉 `city`/`bridge`/出口地形）。
4. **吞人被挡**：`askDisplaceGate` 里 `sourceAbility = infinite-swallow`（深度 93）→ 现实稳定锚（90）挡不住 93；
   孽蜥「空间抗性」按深度比（若它深度 < 93 也挡不住）。

## 四、和其他文档的关系

- 异空间类总讨论 → `docs/DESIGN-CONTAINMENT-SPACES-2026-12-25.md`（§十 = 无限空间需求）
- 上一只异空间（死境之门）→ `docs/PLAN-CONTAINMENT-DEATH-GATE-2026-12-26.md`
- 收容 R4 总方案 → `docs/PLAN-CONTAINMENT-R4-2026-12-21.md`
