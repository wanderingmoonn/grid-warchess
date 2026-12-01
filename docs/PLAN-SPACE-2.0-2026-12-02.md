# 太空扩展 2.0 · 多图化重构计划

2026-12-02 · 开工前方案（讨论已定稿，按此执行）

> 上游背景：`docs/PLAN-SPACE-WAR-2026-11-12.md` 是太空包本身的设计稿（P0~P4，已完成到这里）。
> 本文是**第二步**：引擎经过几轮大更新之后，把多图这件事从"补丁"改成"地基"。
> 仓库通用规矩看 `AGENTS.md`。

---

## 零、一句话目标

**让"默认地球"的写法从代码里彻底消失**，而不是靠一个没人跑的护栏盯着它别再变多。

判定标准（写死，不再讨论）：`scripts/lint-boards.baseline.json` 这个文件被删除，
`npm run lint:boards` 以**零容忍**模式进 `ci`。

---

## 一、为什么要做（不是洁癖，是三件真事）

### 1. 护栏根本没进 CI

`.github/workflows/ci.yml` 里跑的是 `tsc → test:rules → test:ai-optimization → test:ui → manual → build`。
**`npm run lint:boards` 不在里面。** 它只在有人手动跑时才拦。

所以"总有人改护栏基线"不是人的问题，是它根本不拦人。这条必须先修，否则后面每一批的
"只降不升"都是空话。

### 2. 护栏自己会误报，误报就会逼人去改基线

现在的实现是**逐行正则**：

```ts
{ name: 'state.tiles', re: /\.tiles\b/g, ... }
```

它认不出"这是谁的 tiles"。实测误报 3 处：

| 文件 | 被点名的写法 | 为什么是误报 |
|---|---|---|
| `src/core/fog.ts:260` | `board.tiles.length` | 前面一行是 `const board = boardOf(s, id)`，**已经是按图取的** |
| `src/core/bridges.ts:17,129` | `grid.tiles[i]` | 形参是 `BoardGrid`，调用方传的就是某一张图 |
| `src/core/city.ts:43` | `board.tiles[index]` | 同上 |

有人看到误报、又不想动无关代码，就 `--update` 一次——棘轮就这么松的。
**尺子不准，基线就不可信。**

### 3. 太空包现在"存在但不生效"

2026-12-02 实测（16×16、时代 5、开太空时代，3 颗种子）：

| 种子 | AI 造发射井 | AI 加过油 | AI 发射 | 月面步兵 |
|---|---|---|---|---|
| 900 | 0 | 否 | 0 | 0 |
| 901 | 0 | 否 | 0 | 0 |
| 902 | 0 | 否 | 0 | 0 |

`ai.ts` / `ai-v3.ts` / `v4/*` 里，`rocket_silo`、`astronaut`、`space-age` **一次都没出现**。

多图化不修好，AI 就没有"我在哪张图"的概念可讲，后面给它写 `AiGoal` 会算错
（`distToNearestCity` 拿地球城的坐标去量月球上的点）。

---

## 二、现状盘点（2026-12-02 实测数字）

> **重要更正**：本节数字在开工第一步（修护栏）时被**改写了一次**。
> 旧的护栏是正则 + 只数 7 个原语，量出 386；换成语法树、把 `state.w` /
> `state.h` 也纳入之后，真实数字是 **1071 处 / 60 个文件**。
> 底下的表格已经按新口径重填。别再用旧数字估工期。

### 2.1 护栏口径（AST 版，2026-12-02 起）

| 项 | 数 |
|---|---|
| 基线文件数 | 60 |
| 基线总处数 | **1071** |

按原语拆：

| 原语 | 处数 | 说明 |
|---|---|---|
| `state.w` | 556 | **最大头**，旧护栏完全没数它 |
| `state.h` | 188 | 同上 |
| `state.tiles` | 143 | |
| `tileAt(` | 59 | 已有 `tileAtOn` |
| `inBounds(` | 48 | **没有** `On` 版 |
| `idx(` | 41 | 已有 `idxOn` |
| `unitAt(` | 20 | **没有** `On` 版 |
| `xyOf(` | 13 | 已有 `xyOn` |
| `unitsAt(` | 3 | **没有** `On` 版 |

### 2.2 重灾区（AST 口径）

| 文件 | 处数 | 性质 |
|---|---|---|
| `src/core/ai-v3.ts` | 117 | 主力 AI，对太空零认知 |
| `src/core/v4/constrain.ts` | 106 | v4 计划层，只服务地球 |
| `src/core/ai.ts` | 94 | 初/中级 AI |
| `src/core/v4/world.ts` | 73 | v4 世界读数 |
| `src/core/rules.ts` | 71 | **规则内核，最关键** |
| `src/ui/board.ts` | 63 | 渲染层（**已经是投影后**，见 5.1） |
| `src/core/seasons/field.ts` | 62 | 气候场（P2h 天气串站 bug 的源头） |
| `src/ui/angled-board.ts` | 57 | 斜俯视绘制（同样在投影后） |
| `src/main.ts` | 48 | 界面调度 |
| `src/core/dark-turmoil-packs.ts` | 30 | 暗影领域格号 |
| `src/core/roguelike/loot-spots.ts` | 28 | 肉鸽箱子 |
| `src/core/v4/tactics.ts` | 28 | |
| `src/core/cultivation/qi-field.ts` | 22 | 明写"只在地球" |

前 5 个占约 43%。

### 2.4 已经做对的部分（不要推倒）

`board.ts` 那一套设计是对的，**保留**：

- `boardIdOf(x)` —— 唯一默认值出处
- `boardOf(s, id)` —— 取图
- `idxOn` / `xyOn` / `tileOn` —— 按图原语
- `boardState(s, id)` / `boardStateOf(s, u)` —— "换一副眼镜"的投影（31 处在用）
- `shareBoardTiles` / `setBoardTile` —— 解决 `structuredClone` 别名分叉

---

## 三、已定的两条路线（不再讨论）

| # | 决定 | 后果 |
|---|---|---|
| 1 | **走 C2「原语化」**：原语强制带 board，然后删掉不带 board 的版本 | 编译器逼着改完全部，旧写法真的不存在 |
| 2 | **AI 内核冻结**：`ai.ts` / `ai-v3.ts` 逻辑一个字不改，只给每处补 `EARTH` | 行为逐位不变，可用 `ai-duel` 逐局验证；将来要多图时搜 `EARTH` 就能找全 |

### 3.1 关于"冻结"的准确含义

签名一改，128 处 AI 调用不改就编译不过。所以"冻结"只能是**显式承认地球**：

```ts
// 改前：裸调用，看不出这张图是哪张
tileAt(s, c.x, c.y)

// 改后：行为完全等价，但"我承认这里只在地球"
tileAt(s, EARTH, c.x, c.y)
```

**这不是妥协，是收益**：现在 AI 里 128 处"其实只在地球"是**隐含的**，没人知道有哪些；
加完 `EARTH` 之后它们是**显式的**，`grep EARTH src/core/ai.ts` 一眼看全。

---

## 四、五步走（每步一个或多个 commit，跑绿再下一批）

### 第 0 步 · 修护栏（✅ 2026-12-02 完成）

不做它，后面每一批的验收都不可信。

| # | 做什么 | 状态 |
|---|---|---|
| 1 | **把 `lint:boards` 加进 `ci`**（`package.json` 的 `ci` 脚本 + `.github/workflows/ci.yml`） | ✅ 两处都加了，紧跟在 `tsc` 之后 |
| 2 | 从正则改成 **AST 扫描**：只认"直接读 `GameState` 上字段"的写法，不认局部变量 | ✅ `ts.createSourceFile` + 遍历 `PropertyAccessExpression` / `CallExpression` |
| 3 | 基线只许降：任何一项比旧值大就拒绝并列出 | ✅ `--shrink` 逐项取 min，超了 `exit 1` |
| 4 | `--update` 改名 `--shrink` | ✅ `--update` 保留为别名并打废弃提示 |

**为什么用 AST 而不是继续改正则**：正则永远认不出"这个 `.tiles` 属于谁"。
现在按节点判断——左侧表达式必须是 `s` / `state` / `st` / `g` / `view.state` 这类名字，
局部变量（`board` / `grid` / `b`）一律不算。

**实测验收（四项全过）**：

| 测什么 | 结果 |
|---|---|
| 误报是否消失 | `bridges.ts` / `city.ts` 从"6 / 1 处"降到 **0**；`fog.ts` 只剩 1 处真违规 |
| 新增是否被拦 | 往 `tutorial.ts` 加一行 `const p = s.tiles` → 立刻红 |
| 超基线时 `--shrink` | 拒绝并点名 `state.tiles 3 → 4` |
| 真改好时 `--shrink` | 基线从 1073 收缩到 1071 |

**口径变更的一次性迁移**：旧的 386 是拿正则数 7 个原语数出来的，新口径是语法树数 9 个
（多了 `state.w` / `state.h`），**新旧不可比**。所以提供了 `--remigrate`，
并且**只允许在"度量口径本身变了"时用**——它会在输出里写清这一条。
日常收缩一律 `--shrink`，这样就没有"顺手全量重写"的捷径了。

### 第 1 步 · 补齐原语（✅ 2026-12-02 完成）

C2 要"删旧版"，新版不齐就没法删。

| 原语 | 之前 | 现在 |
|---|---|---|
| `idx` / `xyOf` | `idxOn`/`xyOn` 在 `board.ts` | ✅ 移进 `query.ts`，`board.ts` 不再有 |
| `tileAt` | `tileAtOn` 在 `rules.ts`、`tileOn` 在 `board.ts`（**两份**） | ✅ 合并成 `query.ts` 一份，两处 re-export |
| `inBounds` | **无** | ✅ 新建 `inBoundsOn`（`query.ts`） |
| `unitAt` | **无** | ✅ 新建 `unitAtOn`（`rules.ts`） |
| `unitsAt` | **无** | ✅ 新建 `unitsAtOn`（`rules.ts`） |

**目标分层**（已写进 `query.ts` 文件头）：

```
query.ts      按图原语（idxOn / xyOn / tileAtOn / inBoundsOn）
              —— 只依赖 types.ts 和 board.ts，谁都引得起
board.ts      图的存在与查询（boardOf / boardIdOf / boardIds / boardState）
              —— 只依赖 types
rules.ts      unitAtOn / unitsAtOn（要 `isAirborne`，它依赖 armor.ts，下不去）
```

**为什么要合并 `tileAtOn`**：原来 `rules.ts` 和 `board.ts` 各有一份实现，边界检查
各写一遍。`board.ts` 那份是为了绕开 `rules → 扩展 → space → transit` 的循环依赖
才另抄的。现在 `query.ts` 只依赖 types 和 board，谁都引得起，所以合并成一份，
`board.ts::tileOn` 删除、30 个调用点改指 `tileAtOn`。

**一个语义事实（测试里钉住了）**：`unitsAt`（不带 On）**是全图混装、不筛图**的。
它在地球上一直"碰巧正确"，因为地球上只有地球的单位。所以 `unitAt` 保持
`pickUnitAt(s, null, …)` 不筛图 —— 行为逐位不变；要按图问必须显式用 `On` 版本。

**验收**：

| 项 | 结果 |
|---|---|
| `tsc` | 通过 |
| 规则测试 | **1070 项**（原 1069 + 新增 1 条「按图原语」）全绿 |
| 界面冒烟 | 385 项全绿 |
| 护栏 | 1071 → **1067**（`--shrink`） |
| 太空局对打 | 与改动前**逐局相同**（1胜/2胜/1平，均 78 回合） |

### 第 2 步 · 搬 `rules.ts`（✅ 2026-12-02 完成）

规则层是唯一"每个动作都要过"的地方，它对了后面都是外围。

**结果：`rules.ts` 从 71 处降到 0（6 处带理由豁免），全仓基线 1067 → 1000。**

| 函数 | 改成什么 | 为什么 |
|---|---|---|
| `patchTerrain` | **加 `board` 参数** | 真 bug，见下 |
| `nearSpecCount` / `adjacentSatisfied` | 加 `board` | 产兵/建造的邻接判定，要按建造者所在图 |
| `tileStandsOk` / `canStandAt` | 加 `board`（默认取 `opts.moving` 的图） | 站位判定 |
| `blockedFor` | `unit` 类型加 `board?`，用 `boardIdOf(unit)` | 能不能进这一格 |
| `cityAt` | 加 `board`（默认 `EARTH`） | 城市目前只在地球 |
| `searchMovement` | 内部 `s` 是投影，改用 `idxOn(s0, board, ...)` 等 | 走子本来就按单位所在图算 |
| `threatTiles` | 同上 | 威胁圈格号必须属于那张图 |
| `doMove` | 删掉没用的投影 `st`，改 `idxOn` / `xyOn` | 混用投影和真身是隐患来源 |
| `spawnFromEvent` / `applyTerrainEvent` / `revealCells` / `eggSpots` | 写死 `EARTH` + 注释 | 关卡事件本来就只作用地球 |
| `spawnNear` | camp 分支取 `boardIdOf(camp)`，city 分支取 `boardIdOf(city)` | 产兵位 |
| `noteStrikeHeat` | `EARTH`（函数开头已判"只记地球"） | 战况烈度 |
| `refreshMemory` / `tileVisibleTo` | `EARTH`（已有 `id === EARTH` 分支） | 城市记忆、额外视野 |

### ★ 修掉的真 bug：`patchTerrain` 在月球上改的是地球

旧实现读 `s.tiles` / `s.w`，但注释写着"调用方从 `c.view` 取坐标"。
`fantasy-packs.ts` 的「林海」正是传 `c.view`——于是**在月球上放林海，月球毫无变化，
地球同一坐标却长出森林**，五回合后还被还原成"月球那格的地形"。

根因是"读投影、写真身"混用。修法是显式收 `board`，读、写、记三处统一。
`terrainPatches` 的记录多了可选 `board`（地球不写，老存档语义不变）。

新增测试用"地球和月面在同一坐标放不同地形"来验——只有真的按图区分才能两边都对。

### 新增：护栏支持"行级豁免"

有些地方必须用地球口径，而且不是"懒"，是有理由——比如 `tileAt` 它自己
（它就是"地球版"那个原语）、以及吃格号参数的函数（格号由调用方按图算好）。

以前只能在基线里留一个数字，谁也看不见为什么。现在写成
`// lint-boards: ok —— 原因`，**理由在代码里、能过 code review**。
`rules.ts` 剩下 6 处全部是这种，没有一个是"先记着以后改"。

**验收**：

| 项 | 结果 |
|---|---|
| `tsc` | 通过 |
| 规则测试 | **1071 项**（+1 条 patchTerrain 按图测试）全绿 |
| 界面冒烟 | 385 项全绿 |
| 护栏 | 1067 → **1000** |
| 太空局对打 | 与改动前逐局相同 |

### 第 3 步 · 搬 AI（2 天，机械活）

`ai.ts` 76 处 + `ai-v3.ts` 98 处，全部补 `EARTH`，逻辑不动。

验收（硬判据）：`ai-duel --games 20 --seed 900 --era 5`，
改前改后**逐局结果完全相同**（胜者 + 回合数）。有任何一局不同就是改错了，回退。

### 第 4 步 · 搬外围（2 天）

按这个顺序，一批一 commit：

| 批 | 文件 | 性质 |
|---|---|---|
| 4a | `v4/world.ts` `v4/constrain.ts` `v4/tactics.ts` `v4/needs.ts` | 补 `EARTH`，等阶段 6 再谈多图 |
| 4b | `seasons/field.ts` `cultivation/qi-field.ts` `armor.ts` | 补 `EARTH` + **写明"只在地球"是契约** |
| 4c | `ui/board.ts` `main.ts` `ui/*` | 见 5.4，多半是显式声明 |
| 4d | `rl/*` `sandbox.ts` `tutorial.ts` `draft.ts` 等零碎 | 逐条判断 |

验收：每批 `tsc` + `test:ui`（385 项）；4a 另跑 v4 考卷（40 题红绿不变）。

### 第 5 步 · 收口（半天）

| # | 做什么 |
|---|---|
| 1 | 删掉不带 board 的 `idx` / `xyOf` / `inBounds` / `tileAt` / `unitAt` / `unitsAt` |
| 2 | 删掉 `scripts/lint-boards.baseline.json`，护栏改成零容忍模式 |
| 3 | `s.w` / `s.h` / `s.tiles` 从公开类型上 `@deprecated`，只留内部 `EarthGrid` |
| 4 | `ci` 里 `lint:boards` 变成零容忍 |
| 5 | 更新 `docs/V4-CODE-MAP.md` 与 `board.ts` 文件头 |

---

## 五、必须提前说清的风险

### 5.1 `ui/board.ts` 那 44 处其实是安全的（已核实）

`renderBoard(el, view: PlayerView, ...)` 里的 `const s = view.state`，
而 `PlayerView` 是 `fog.ts` 的 `boardViewOf` 产出的**单图投影**。

所以那 44 处**已经是"这张图"的口径**，不构成 bug。但"安全"依赖一个**看不见的前提**
（调用方必须先投影）——这正是护栏要消灭的"隐含假设"。这里加 `EARTH` **不对**，
应该改成从 `view` 里拿明确的 board。批 4c 会单独处理。

### 5.2 `qi-field.ts` 加了 `EARTH` 等于正式推迟"修仙 × 太空"

文件头已经写明"整个文件按地球口径写，哪天修士能上天要整个重改"。
这次给它补 `EARTH` 是对的，但要接受：**"修士上月球"被明确推迟**，不是遗漏，是决定。

### 5.3 `seasons/field.ts` 是这次重构最大的实际收益

P2h 那个 bug（开季节包时空间站核心舱被地球的雷劈死）根因就是它只按坐标读地球气候场。
补完 `EARTH` 之后，这个 bug 在**类型层面**不可能再犯——不是靠测试兜，是靠签名挡。

### 5.4 `main.ts` 40 处要分开看

里面既有"地球相机"（确实只在地球），也有"当前图"（应该跟着 `activeBoardId`）。
不能一律补 `EARTH`，批 4c 会逐个判。

---

## 六、纪律（照 `AGENTS.md`）

- **每批一个 commit，跑绿再下一批**。红了就回退那一批，不带着红往下走。
- **护栏只降不升**，从第 0 步起就是硬规则。
- 读数读真实入口，不重建 `decide`/`constrain`（见仓库长期笔记）。
- 改 AI 之前先量：本计划里 AI 的判据是"逐局完全相同"，不需要胜率 A/B。
- 不写"顺手修一下"的额外改动——重构批次里只做多图，别的另开。

---

## 七、工期与产出

| 步 | 内容 | 估计 |
|---|---|---|
| 0 | 修护栏（进 CI + AST + 只降不升） | ✅ 已完成 |
| 1 | 补齐 5 个原语 + 合并重复实现 | ✅ 已完成，基线 1071 → 1067 |
| 2 | `rules.ts` 71 处 | ✅ 已完成，基线 1067 → **1000**（顺带修真 bug） |
| 3 | `ai.ts` + `ai-v3.ts` 211 处 | 2~3 天 |
| 4 | 外围约 790 处（其中渲染三层 168 处已经是投影后，改法是显式声明） | 3~4 天 |
| 5 | 收口、删基线、零容忍 | 半天 |
| | **合计** | **约 9~11 个工作日** |

> 工期比初稿长的原因：真实债务是 1071 不是 690，主要是 `state.w` / `state.h`
> 从来没被数过（556 + 188 处）。好消息是它们大多是**纯算术**（`y * w + x`），
> 改成 `idxOn` 是机械替换，比 `tileAt` 那类要想清楚"哪张图"的便宜。

产出：`lint-boards.baseline.json` 删除，`s.tiles` 类写法归零，
`ci` 里多一条零容忍闸门。之后太空包的 AI 接入（`AiGoal`）才有干净的地基可站。

---

## 八、开工顺序

**现在从第 0 步开始**——修护栏。它是整个工程的前提：
护栏不准，"只降不升"就是空话；护栏不进 CI，就没有人遵守。
