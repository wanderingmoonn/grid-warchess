# 核心视野更新 · 视线遮挡（LOS）方案

> 2026-12-16 立项，分支 `feat/containment`。
> **对所有对局生效**（不是开关）。和「收容」扩展包一起做——雕像的「被注视」要用遮挡后的视野。
> 进度看 `docs/ROADMAP.md`。

---

## 1. 要解决什么

现在的视野是**纯圆**：每个视野来源（己方每个单位、己方每座城的 4 格）在自己周围点亮一个
曼哈顿距离的圆，圆里全亮，**没有任何东西会挡视线**（`query.ts` 的 `inVisionRange`、
`rules.ts` 的 `visibleTilesOn` 扫圆那一段）。

更新之后：

- **地形**按高度挡视线（只用高度，不管别的）；
- **单位**可以挡视线，看一个**新增的可选字段**（默认假 = 不挡；为真就**挡一切**，空中单位也一样看这个字段）；
- 走**视线算法**：从观察点拉一条线到目标格，线上有东西挡就看不见；
- **挡路的那一格本身看得见**；
- **自然视野**才被遮挡（点亮 / 侦察 / 扩展额外视野这三种"强行看见"照旧不受影响）。

## 2. 用户定的口径（2026-12-16）

1. **视线算法**：从观察点拉一条线到目标格，线上的格子按高度挡。
2. **挡路的那格本身看得见**：被挡住的格子看不见，挡住它的那一格露头。
3. **空中单位**不论如何都不被遮挡视野；**从高处看低处**也不被遮挡视野（视点比线上任何一格都高就不挡）。
4. **城格**保持"永远可见"，不参与遮挡。
5. **对所有对局生效**。
6. **单位遮挡**：单位类型上新加一个可选字段（默认假 = 不挡；为真就**挡一切**）；
   **空中单位挡不挡也看这个字段**（不按"是空中所以不挡"特殊处理）。
7. **地形遮挡只看高度**（不要森林挡、不要"薄"、不要别的属性）。
8. **对角线用超覆盖**（supercover，不从两格夹角穿过去）。

## 3. 影响面（已查过的代码事实）

| 想要的效果 | 位置 | 备注 |
|---|---|---|
| 几何层的视野判定 | `src/core/query.ts` 的 `inVisionRange` / `inNaturalVision` | 现在只有圆；`inNaturalVision` 被 `canSeeTileOn` 调用 |
| 规则层的整张可见格 | `src/core/rules.ts` 的 `forEachVisionSource` / `visibleTilesOn` | 扫圆 → 变成"扫圆 + 视线遮挡" |
| 单格判定 | `rules.ts` 的 `canSeeTile` / `tileVisibleTo` | 都走上面两条，不用各改一遍 |
| 看得见才打得到 | `rules.ts` 的 `unitInSightOf`（`= 格子看得见 + !isHiddenFrom`） | 攻击、塔反应射击、反击、AI 候选共用 |
| 视图层 | `src/core/fog.ts` 的 `playerView` | 用 `visibleTilesOn` 裁敌方单位 |
| 高度表 | `src/core/terrain-defs.ts` 的 `terrainHeightOf`（`terrainHeightOf` 在 `height-terrain.ts` 也有引用） | 平原/森林/水/城/桥 0，丘陵/沙丘 1，台地 2，高山 3，谷地/沼泽 −1 |
| 空中判断 | `height-terrain.ts` 的 `isAirborneUnit` / `layer: 'air'` | 观察者是空中时不遮挡 |
| 城格例外 | `query.ts` 的 `canSeeTileOn` 里 `if (tile.cityId) return true`；`rules.ts` 的 `tileVisibleTo` 同款 | 保留不动 |

**影响**：改在几何层 → `canSeeTile`、`playerView`（含 AI 吃的视图）、`unitInSightOf`
一起变。**所有现有对局**的可见范围、潜行、塔反应射击、AI 判定都会跟着变——这是这条更新的代价。

## 4. 方案

### 4.1 新增字段

`UnitTypeDef` 加一个可选字段，**默认假**：

```ts
/** 为真＝这个单位会挡住别人的视线（挡一切，不分高度；空中单位也看这个字段）。默认不挡。 */
blocksVision?: boolean;
```

### 4.2 视线算法（超覆盖）

对每个"视野来源 → 圆内每一格"：

1. 用**超覆盖（supercover）**画格子直线，得到这条线经过的全部格子：
   - 观察者格（起点）和在看的格子（终点）不算挡路；
   - 超覆盖保证对角线不会从两格夹角穿过去（经过的格子更全，不会漏挡）。
2. 线上每一格求"遮挡高度"：
   - **地形**：`terrainHeightOf(tile.terrain)`（只认高度；森林、水、城、桥都是 0，不挡）。
   - **单位**：这一格上有没有单位带 `blocksVision: true` → 有就算挡一切（高度当作"无穷"）。
   - **城格**：不参与（城格永远看得见，所以线上经过的城格不从"看不到"的角度挡，也不挡它后面——按第 2 条口径，城格是公开信息）。
3. 比高度：沿线走每格，若某格的遮挡高度**严格大于**"观察者所在格高度"就挡住。
   - 观察者在高处（高度比线上任何格都高）→ 什么都不挡（"从高处看低处不被遮挡"）。
   - 观察者是**空中单位**（`isAirborneUnit`）→ 直接不遮挡（第 3 条）。
   - 观察者是地面单位：只能看"线上最高那一格 ≤ 自己所在高度"的范围。
4. 结论：**挡路的那一格本身看得见**（它 ≤ 阈值）——它后面的格子才看不见。

**空中单位**：作为**观察者**不受遮挡（第 3 条）；作为**被看的目标**：如果它带 `blocksVision`，
它就是线上一个"挡一切"的格子——"空中单位是否遮挡也看这个字段"（第 6 条）。

**没开雾时**：`!s.fog` → 和现在一样全看得见（`tileVisibleTo` / `unitInSightOf` 最前面就 `if (!s.fog) return true`）。
遮挡只管"开雾时看什么"。

### 4.3 三样"强行看见"不动

| 机制 | 实现 | 遮挡后 |
|---|---|---|
| 自然视野 | `forEachVisionSource` 扫圆 | **被遮挡**（新的） |
| 点亮一回合 | `spotlight.ts`（别人的单位/位置亮给敌方） | 照旧，不受遮挡 |
| 侦察情报 | `recon.ts`（遥感/核心舱拍下的小片格子） | 照旧，不受遮挡 |
| 扩展额外视野 | `ExpansionHooks.extraVision` | 照旧，不受遮挡 |
| 城格 | `canSeeTileOn` 提前返回 | 永远可见 |

只改"圆扫出来的那一部分"；后面并进来的 `spotlight / recon / extraVision` 一个字不动。

### 4.4 改哪里

- `src/core/query.ts`：`inNaturalVision` 加视线遮挡判定（需要知道 `s`、板子、单位定义）。
- `src/core/rules.ts`：`visibleTilesOn` 里扫圆的循环改成"圆 ∩ 视线"；`forEachVisionSource`
  已经有 (board, x, y, r)，扩成带"来源是哪一块"（单位 / 城 / 观察者高度 / 是否空中）。
- `src/core/types.ts`：`UnitTypeDef` 加 `blocksVision?: boolean`。
- 新增小函数（比如 `src/core/sight.ts`）：`visionLineCells`（超覆盖）、`blocksSightAt`（这一格挡不挡、挡多高）。
- 测试：`scripts/tests/vision-los.test.ts`（或并进现有 `test-rules.ts`）。

## 5. 路线（待开工）

| # | 步骤 | 要做什么 | 怎么算做完 |
|---|---|---|---|
| ✅ 1 | 超覆盖直线 | 写 `visionLineCells(x0,y0,x1,y1)`（`src/core/sight.ts`），只返回经过的格 | 单元测试：水平/竖直/45° 对角/两格夹角不穿格（`scripts/tests/vision-los.test.ts`，6 项绿） |
| ✅ 2 | 地形按高度遮挡 | 视线判定接进 `visibleTilesOn` / `inNaturalVision` / `tileVisibleTo`（`src/core/sight.ts` 的 `terrainBlocksSight` / `visionSourceSees`） | 测试：平地不挡 / 丘陵挡后面但丘陵本身可见 / 高地看低处不挡 / 空中不挡 / 城格不挡 / 单格与整表同口径（7 项） |
| ⬜ 3 | 单位 `blocksVision` | `UnitTypeDef` 加字段；为真的单位挡一切（含空中单位看这个字段） | 测试：加了这个字段的单位挡住视线，没加的不挡 |
| ⬜ 4 | 空中观察者不遮挡 | 空中单位看东西不受遮挡 | 测试：空中单位在墙后面仍看得见 |
| ⬜ 5 | 城格不变 | 城格永远可见、且不挡 | 测试：隔着山看城仍可见 |
| ⬜ 6 | 回归 | `test:rules`、`test:ui`、AI 读数 | 全绿；记录哪些既有用例（潜行、塔）因遮挡变化而调整 |
| ⬜ 7 | 收容物用上 | 雕像的「被注视」接 `canSeeTile` / `unitInSightOf` | 雕像 AI 能判断"有没有人看着我" |

## 6. 待确认 / 坑

- **"是否空中"**：`isAirborneUnit` 判的是 `layer === 'air'` 或 `flight`——空中单位的"看不见不受遮挡"用这个。
- **`visionHeightAdjust`**（站高处看得远）是另一件事，别和遮挡混。
- **潜行 `isHiddenFrom`** 和遮挡是两回事：一个是"兵露不露头"，一个是"地形/单位挡不挡视线"。
- **超覆盖的边界**：起点＝终点要短路；线经过观察者自己的格不算挡。
- **性能**：`visibleTilesOn` 是热路径（AI 每回合每兵 × 每目标都会问），视线判定必须便宜；
  先做正确，再量；必要时按 (来源, 目标) 缓存线。
- 遮挡会改变**所有对局**的可见范围——既有测试里凡是"视线穿过丘陵/台地/高山仍看得见"的假设，会跟着红，要看是规则变了还是用例写死。
