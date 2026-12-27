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
- `idxOn` / `xyOn` / `tileAtOn` / `inBoundsOn` —— 按图原语
- `boardState(s, id)` / `boardStateOf(s, u)` —— **单图视图**。
  2026-12-02 起它不再是"通用投影工具"，而是**两个出口专用**：
  ① 交给渲染；② 交给扩展的只读查询（第 3 步之后连这一条也删掉，只剩渲染）。
  核心内部禁止拿它做坐标运算，第 6 步会加护栏钉住。
- `shareBoardTiles` / `setBoardTile` —— 解决 `structuredClone` 别名分叉

---

## 三、已定的三条路线（不再讨论）

| # | 决定 | 后果 |
|---|---|---|
| 1 | **走 C2「原语化」**：原语强制带 board，然后删掉不带 board 的版本 | 编译器逼着改完全部，旧写法真的不存在 |
| 2 | **AI 内核冻结**：`ai.ts` / `ai-v3.ts` 逻辑一个字不改，只给每处补 `EARTH` | 行为逐位不变，可用 `ai-duel` 逐局验证；将来要多图时搜 `EARTH` 就能找全 |
| 3 | **扩展接口也全改，`view` 删掉**（2026-12-02 用户拍板） | 扩展只剩一种写法；`AbilityApi` 里吃坐标的方法一律 `(board, x, y)` |

### 3.1 第 3 条的理由（这是最重要的那条）

原计划打算"给扩展的 `c.view` 永远留着"，理由是"扩展只需要操心自己那张图"。
**用户否掉了，理由更硬：**

> 不然以后新扩展包可能搞不明白情况乱写，导致程序虽然能运行但实际兼容有问题。

这句话点到了要害。`c.view` 的问题不是难用，是**它和 `c.state` 长得一模一样**——
都是 `GameState`，都有 `.tiles` / `.w` / `.units`。没有任何机制能阻止新作者写
`api.tileAt(c.state, x, y)`。这种错**在地球上永远是对的**，只在月球/空间站上错，
而且不报错、不崩，只是"结果不对"。

**两套写法并存 = 必有一个是被误用的那个。** 所以删掉一套。
代价是扩展侧 60 处调用要改，这在这个规模下完全可以接受。

### 3.2 关于"冻结"的准确含义

签名一改，AI 那两个内核的调用不改就编译不过。所以"冻结"只能是**显式承认地球**：

```ts
// 改前：裸调用，看不出这张图是哪张
tileAt(s, c.x, c.y)

// 改后：行为完全等价，但"我承认这里只在地球"
tileAt(s, EARTH, c.x, c.y)
```

**这不是妥协，是收益**：现在 AI 里那两百来处"其实只在地球"是**隐含的**，没人知道有哪些；
加完 `EARTH` 之后它们是**显式的**，`grep EARTH src/core/ai.ts` 一眼看全。

---

## 四、六步走（每步一个或多个 commit，跑绿再下一批）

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

### 第 3 步 · 扩展接口全改：删掉 `view`（✅ 2026-12-02 完成，用户拍板）

> **这一节是 2026-12-02 早上加进来的。** 原计划里没有它——原计划打算
> "给扩展的 `c.view` 永远留着"。用户否掉了：**留着两套写法，新扩展的作者
> 一定会选错那套**，程序能跑但兼容性是坏的，而这种坏查不出来。

#### 为什么要改

现状是扩展拿到两样东西：

```ts
{ state: s,  view: boardStateOf(s, self) }
//    ↑           ↑
//  改状态用   查格子用（"这张图的只读视角"）
```

`view` 是个 `GameState` 形状的**单图替身**。它的问题不是不好用，是**没有边界**：

- 别人写了 `c.api.tileAt(c.state, u.x, u.y)` → 在地球上恰好对，月球上静默错；
- 别人把 `c.view` 传给一个吃 `GameState` 的函数、再拿回来改 → 改的是替身，真状态不变；
- 更根本的：**`view` 和 `state` 长得一模一样**，没有任何东西能阻止混用。

用户的判断是对的：**同一个概念只能有一种写法**。所以 `view` 删掉，
所有吃坐标的接口一律 `(board, x, y)`，而且 `board` 从哪来必须明写。

#### 好消息：改动量比想象的小得多（实测）

| 项 | 数量 | 说明 |
|---|---|---|
| 扩展里真正用 `c.view` 的 | **9 处** | `fantasy-packs` 4、`fantasy-skills` 2、`cultivation/spell-kernel` 2、其它 1 |
| 扩展里调用"吃 GameState 的 api" | **51 处** | 分布在 15 个文件 |
| 要动的接口 | `AbilityApi` / `SkillApi` 里约 **10 个方法** | 见下 |

合计 **60 处扩展调用 + 10 个接口方法**。不是"几万行"，因为改动集中在**接口层**。

#### 具体改法

`AbilityApi` 里这几个方法要把 `GameState` 换成 `board`：

| 现在 | 改成 | 为什么 |
|---|---|---|
| `tileAt(s, x, y)` | `tileAt(board, x, y)` | 只读一格 |
| `canStandAt(s, x, y, type, opts)` | `canStandAt(board, x, y, type, opts)` | 站位判定 |
| `freeNeighbor(s, u, type)` | → 改吃 `Unit`（单位自带 board） | 已经能自己取 |
| `unitsAt(s, x, y)` | `unitsAt(board, x, y)` | 这一格有谁 |
| `viewOf(s, u)` | **删掉** | 它返回的就是那个替身 |
| `tileOf(s, u)` | 保留（吃 `Unit`，本来就对） | — |
| `spawnNear(s, owner, type, near)` | 保留（吃 `near`，自带 board） | — |
| `citiesOf(s, p)` | `citiesOf(p)` + 内部按图筛 | 城市目前只在地球，但接口不能诱导误用 |
| `patchTerrain` | 已改（第 2 步） | — |

扩展侧对应改成：

```ts
// 改前
const tile = c.api.tileAt(c.view, x, y);
// 改后
const tile = c.api.tileAt(boardIdOf(c.self), x, y);
```

`c.self` 一定在。所以**扩展连"我在哪张图"都不用想**——`boardIdOf(c.self)` 就是答案，
而且这个写法自己能证明正确（不是"碰巧指对了那张图"）。

#### 保留的两处「单图视图」（不是过渡，是出口）

| 位置 | 为什么留 |
|---|---|
| `fog.ts` 的 `boardViewOf` → 界面渲染 | 渲染层一次只画一张图，这就是它的入参形状 |
| `PlayerView`（联机/迷雾下发） | 它本来就是"给某个玩家看的那张图" |

这两个**不在 `AbilityApi` 里**，扩展碰不到，所以不构成"两套写法"。

命名上把 `boardState` 改成 `singleBoardView`（只改注释与文档，符号保留），
并在文件头写死：**只允许在"交给渲染"和"交给扩展的只读查询"这两个出口出现，
核心内部禁止拿它做坐标运算。**

#### 验收（✅ 全部通过，2026-12-02）

| 项 | 判据 | 结果 |
|---|---|---|
| `tsc` | 通过（签名一改，编译器会把全部调用点点名） | ✅ 78 处编译错误全部修完 |
| 规则测试 | 1071 项全绿 | ✅ |
| 界面冒烟 | 385 项全绿 | ✅ |
| `c.view` 残留 | 扩展文件里为 **0** | ✅ 0（连 `viewOf` 一起没了） |
| 太空局对打 | 与改动前逐局相同 | ✅ 1胜/2胜/1平，均 78 回合 |
| 修仙局对打 | 与改动前逐局相同 | ✅ 0胜/3胜/1平，均 108 回合 |

#### 实际改法（和计划有两处不同，都更简单）

**1. `board` 是第 2 个参数，`s` 保留**

计划里写的是 `tileAt(board, x, y)`（去掉 `s`）。做的时候发现 `abilityApi` 是**单例对象**，
去掉 `s` 就得引入一个可变全局来"记住当前是哪一局"——那比多传一个参数糟得多。
所以最终是 `tileAt(s, board, x, y)`：`s` 有、`board` 也明写，没有任何隐藏状态。

**2. `c.view` 换成了 `c.board`（不是 `c.boardId`）**

`HookCtx` / `SkillCtx` / `DeathCtx` / `StrikeCtx` / `KillCtx` / `TurnStartCtx` /
`TurnEndCtx` / `SkillPreviewCtx` 上的 `view: GameState` 全部换成 `board: BoardId`。

`atkCtx` / `armorCtx` / 伤害上下文这三处 `board` 用 **getter** 而不是固定字段
（`get board() { return boardIdOf(this.self) }`）——因为 `self` 会被 `runBound`
逐个改绑，写成固定字段的话，第二条能力拿到的是第一个主人的图。
这个坑原来就在 `view` 上，现在原样搬过来了。

#### 顺带修的三处真问题

改的过程里发现，原来用 `c.view` 的地方**有几处本身就是错的**（虽然在地球上看不出来）：

| 位置 | 原来 | 问题 |
|---|---|---|
| `dark-turmoil` 的 `spawnAt` | `api.spawn(state, ..., x, y)` 不传 board | 判定用月球、出生在地球 |
| `fantasy-skills` 的 `eggDropCells` | `s.units.filter(...)` | 不筛图，月面上放的卵会去砸地球同坐标的人 |
| `teleport-swap` 的预览 | `for (const u of state.units)` | 同上，会把月球的人列进"能传送的目标" |

这三处现在都按图筛（`unitsOnBoard(s, board)`）或显式传 `board`。

#### 新增公共原语

`query.ts` 加了 `unitsOnBoard(s, board)` —— "这张图上的全部单位"。
它替代的是"先拿一份单图视图、再读它的 `.units`"那种写法，
以后任何"这张图上有几个人"都该用它。

#### 护栏新增第三条规则：`c.view` 复活即红

`scripts/lint-boards.ts` 里加了 `ctx.view` 这一项，**不需要基线**（现在一处都没有）：
出现就是错。只查扩展侧（排除 `ai*.ts` 那批 —— 那里的 `c.view` 是 `AiGoalCtx` 的雾图快照，
完全是另一回事）。

实测：往 `fantasy-skills.ts` 加一行 `const p = c.view` → 立刻红，报错文案直接说
"用 `c.board` + `(board, x, y)`"。

#### 和计划的一处偏差：`boardState` 没有改名

计划说"把 `boardState` 改叫 `singleBoardView`"。**没做**，理由是改名会动 27 个调用点，
收益只是名字好看。真正要的是**边界**（只许出口用），那是第 6 步的护栏规则该干的事。
名字留着，注释已经写清了它的两个合法用途。

**这一步没有和第 4、5 步合并**：接口一改，编译错误铺满屏幕（实际 78 处），
单独一批做完、单独验证，才分得清哪些错是接口改的、哪些是别处引入的。

### 第 4 步 · 搬 AI（✅ 2026-12-02 完成）

`ai.ts` 94 处 + `ai-v3.ts` 117 处 + `ai-tactics.ts` 13 处 = **224 处**，全部补 `EARTH`，逻辑不动。

放在第 3 步之后，是因为 AI 用的 `AiGoalCtx` 里也有吃坐标的接口——
先让扩展那套干净了，再照同样形状改 AI，写法才统一。

#### 实际改法：三种模式，一一对应

| 原来 | 改成 | 处数 |
|---|---|---|
| `idx(s, x, y)` / `tileAt(s, x, y)` / `inBounds(s, …)` / `xyOf(s, …)` / `unitAt(s, …)` | `xxxOn(s, EARTH, …)` | 67 |
| `s.w` / `s.h` / `s.tiles` | `boardOf(s, EARTH).w` / `.h` / `.tiles` | 64 |
| 同上但变量叫 `view`（`ai-v3` / `ai.ts` 里的雾图快照形参） | `xxxOn(view, EARTH, …)` / `boardOf(view, EARTH).*` | 93 |

**为什么 `s.w` 写成 `boardOf(s, EARTH).w` 而不是别的**：
`boardOf(s, EARTH)` 返回地球那个 grid（就是 `s` 自己），语义是"我要地球那张图的宽"。
护栏认的是"左侧表达式是不是 `s`"——`boardOf(...)` 是函数调用，不算，
所以它天然通过，同时又**把 EARTH 显式写出来了**，不是靠"碰巧"。

#### 一个必须说清的边界：`c.view` 不动

`ai-v3` 里有 58 处 `c.view`，`ai.ts` 里也有几处 `view`。它们**不是**扩展那个 `HookCtx.view`，
而是 `PlanCtx` / 雾图快照的形参（类型是 `GameState`，本身就是一份单图 state）。
第 3 步删的是扩展上下文上的 `view`，跟这个无关。**这一批一个都没碰。**

#### 验收（三组对照，全部逐局完全相同）

| 对照 | 规模 | 结果 |
|---|---|---|
| 太空（era5 / 16×16 / exp space-age,space-war） | 40 局（seed 900~919） | ✅ 逐局相同 |
| 早期（era1 / 12×12） | 20 局（seed 500~509） | ✅ 逐局相同 |
| 修仙（era4 / 16×16 / exp cultivation） | 20 局（seed 700~709） | ✅ 逐局相同 |

外加：`tsc` 过、规则 1071 项绿、界面 385 项绿、护栏 **1000 → 776**（-224）。

三组对照是有意选的：太空局走多图分支、era1 走最朴素的兵种、修仙局扩展钩子最密
（`statAttack` / `damage` / `onTurnStart` 全在跑）。三组都逐局相同，才敢说行为真的没变。

### 第 5 步 · 搬外围（✅ 2026-12-02 完成，**基线 459 → 2**）

实际分了三批（没有 5d，零碎文件和 5c 一起做完了）：

| 批 | 内容 | 基线 |
|---|---|---|
| 5a | `v4/` 五个文件（219 处） | 776 → 554 |
| 5b | `seasons/` `qi-field` `armor` + core 其余（95 处） | 554 → 459 |
| 5c | 渲染层 + 剩下的全部（457 处） | 459 → **2** |

#### ★ 关键发现：`PlayerView` 必须带上"我是哪张图"

计划 5.1 标出了这个坑（`ui/board.ts` 的 `const s = view.state` 里 `s.w` 本来就是
"那张图的宽"，加 `EARTH` 是错的），但**原来没有地方能问出"是哪张图"**。

解法是给 `PlayerView` 加 `board: BoardId`：

| 产出点 | 给什么 |
|---|---|
| `playerView()` | `EARTH`（它产出的都是地球那一份） |
| `viewOnBoard(view, id)` | `id`（换上哪张就是哪张） |

加完之后渲染层能写 `boardOf(view.state, view.board)` / `idxOn(view.state, view.board, x, y)`，
编译器看得出是哪张图。**这一条是 5c 的唯一设计改动**，其余都是机械替换。

#### 新增三个地球快捷读取（`query.ts`）

```ts
earthW(s) / earthH(s) / earthTiles(s)
```

专治"一行里同一个 `boardOf(s, EARTH)` 重复三遍"。短、自解释，而且显式写出
"我要地球"——这正是这批重构要的。

注意一个容易搞混的点：对**投影后的单图 state** 用它们**也恰好正确**，
因为 `boardOf(s, EARTH)` 就是 `s` 自己（见 `board.ts:63`）。
但语义上它表达的是"这份 state 自己装着的宽高"，不是"我假设这是地球"。

#### 顺带修了三处"名字骗了护栏"

| 位置 | 名字 | 真相 |
|---|---|---|
| `heat.ts` `strikeCoverCells` | 形参叫 `s: {w,h}` | 是一张图的格子表，不是 `GameState` |
| `armor-expansion.ts` `freeSpotNear` | 形参叫 `state: {w,h,...}` | 同上 |
| `title-match-preview.ts` | 本地箭头函数叫 `inBounds` | 不是原语，撞名了 |

三处都改成了 `g` / `insideEarth`。**它们本来就是对的**，只是名字让护栏误判。

#### 验收

| 项 | 结果 |
|---|---|
| `tsc` | 通过 |
| 规则测试 | 1071 项绿 |
| 界面冒烟 | 385 项绿（`PlayerView.board` 改动的直接验证） |
| AI 对打 | 40 局逐局相同 |
| v4 考卷 | S-013 绿 / D-3-01 红 / S-017 红，与改前逐题一致 |
| 基线 | 459 → **2** |

> 关于 `exams:all --diff` 报的"动了 11 处"：用 `git stash` 对照过，
> 改前改后输出**字节完全相同**——那是它跟历史快照的既有差异，不是这些批次造成的。

### 第 6 步 · 收口（✅ 2026-12-02 完成）

| # | 做什么 | 结果 |
|---|---|---|
| 1 | 删掉不带 board 的 `tileAt` | ✅ 删了（外部 0 引用）；`unitsAt` 改签名并**顺手修了一个真 bug** |
| 2 | 删基线文件，护栏零容忍 | ✅ 已删，`0 处` |
| 3 | `s.w` / `s.h` / `s.tiles` 标 `@deprecated` | ✅ 注释写在 `types.ts` 的 `GameState` 上 |
| 4 | `ci` 零容忍 | ✅ ci 里那条已改注释与名字 |
| 5 | 护栏加 `boardState` 规则 | ✅ 白名单三个：`board.ts` / `rules.ts` / `main.ts` |
| 6 | 更新 `V4-CODE-MAP.md` 与 `board.ts` 文件头 | ✅ 两处都加/改了 |

#### ★ 第 1 项查出一个第 3 步漏掉的真 bug

`unitsAt` 原来在 `AbilityApi` 上是 `(s, x, y)`——**只有坐标，不筛图**。
`sky-step.ts`（御空）用它判断"这一格还有没有别的单位"：

```ts
c.api.unitsAt(c.state, c.self.x, c.self.y)   // 老写法
  .filter((u) => u.id !== c.self.id && ...)
```

月面上的兵站在 (3,3)，地球 (3,3) 上恰好也有人 → 它会以为"同一格已有其他单位"，
**上不了天**。而且这不报错，只是那个技能在月面上永远失败。

改成 `unitsAt(s, board, x, y)`，`sky-step` 传 `c.board`。第 3 步漏它是因为
当时的编译错误只盯着 `c.view` 和 `tileAt`/`canStandAt`，`unitsAt` 的签名没动。

#### 关于"删掉不带 board 的 idx / xyOf / inBounds / unitAt"

**没有全删**，理由：

- `idx` / `xyOf` / `inBounds` 是 `idxOn` / `xyOn` / `inBoundsOn` 的**实现基础**，
  删了要重写一遍（`idxOn` = `y * boardOf(s,id).w + x`，和 `idx` 是同一行公式）。
- 全代码库**已经没有人**直接调它们了（AST 查过：只剩 `rules.ts` 里 3 处，
  而且都是原语自己的实现或兼容层）。

所以真正的收口判据不是"函数被删掉"，而是**"没有地方再用它们"**——
这一条已经达到，护栏零容忍会一直守着。

第 3 项说的"只留内部 `EarthGrid`"也没做：`s.w/h/tiles` 是**存储格式**的一部分
（存档、回放、`encodeGameState` 都直接读写），拆成独立类型会牵动存档兼容性，
收益只是编译器帮忙拦一下——而**护栏已经拦住了**，两者重复。注释够了。

---

## 五、必须提前说清的风险

### 5.1 `ui/board.ts` / `ui/angled-board.ts` 那 168 处其实是安全的（已核实）

`renderBoard(el, view: PlayerView, ...)` 里的 `const s = view.state`，
而 `PlayerView` 是 `fog.ts` 的 `boardViewOf` 产出的**单图视图**。

所以那 168 处**已经是"这张图"的口径**，不构成 bug。但"安全"依赖一个**看不见的前提**
（调用方必须先投影）——这正是护栏要消灭的"隐含假设"。这里加 `EARTH` **不对**，
应该改成从 `view` 里拿明确的 board。批 5c 会单独处理。

### 5.1b 删 `view` 之后，界面的那条路不受影响

第 3 步删的是 `AbilityApi` 里的 `view`/`viewOf`（扩展用的），
**不是**渲染用的 `PlayerView`。两者只是长得像，用途完全不同：

| | 给谁 | 第 3 步之后 |
|---|---|---|
| `HookCtx.view` / `SkillCtx.view` | 扩展（能力、技能） | **删掉**，改 `(board, x, y)` |
| `PlayerView`（`boardViewOf`） | 界面渲染、联机下发 | 保留，它是出口不是工具 |

### 5.2 `qi-field.ts` 加了 `EARTH` 等于正式推迟"修仙 × 太空"

文件头已经写明"整个文件按地球口径写，哪天修士能上天要整个重改"。
这次给它补 `EARTH` 是对的，但要接受：**"修士上月球"被明确推迟**，不是遗漏，是决定。

### 5.3 `seasons/field.ts` 是这次重构最大的实际收益

P2h 那个 bug（开季节包时空间站核心舱被地球的雷劈死）根因就是它只按坐标读地球气候场。
补完 `EARTH` 之后，这个 bug 在**类型层面**不可能再犯——不是靠测试兜，是靠签名挡。

### 5.4 `main.ts` 40 处要分开看

里面既有"地球相机"（确实只在地球），也有"当前图"（应该跟着 `activeBoardId`）。
不能一律补 `EARTH`，批 5c 会逐个判。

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
| 3 | **扩展接口全改：删 `view`**（60 处调用 + 10 个 api 方法） | ✅ 已完成（实际 78 处编译错误） |
| 4 | `ai.ts` + `ai-v3.ts` + `ai-tactics.ts` 224 处 | ✅ 已完成，基线 1000 → 776 |
| 5 | 外围约 776 处（其中渲染层需要先给 `PlayerView` 加 board） | ✅ 已完成，基线 459 → **2** |
| 6 | 收口、删基线、零容忍、加"禁止核心用单图视图"护栏 | ✅ 已完成（并修好 `sky-step` 一个真 bug） |
| | **合计** | **约 10~12 个工作日**（含已完成的 0~2 步） |

> 工期比初稿长的原因：真实债务是 1071 不是 690，主要是 `state.w` / `state.h`
> 从来没被数过（556 + 188 处）。好消息是它们大多是**纯算术**（`y * w + x`），
> 改成 `idxOn` 是机械替换，比 `tileAt` 那类要想清楚"哪张图"的便宜。
>
> 第 3 步比预想便宜得多：原本担心"改扩展要动几万行"，实测只要 **60 处调用**
> ——因为变的是接口层，不是每个扩展都重写。

产出：

1. `lint-boards.baseline.json` 删除，`s.tiles` 类写法归零，`ci` 多两条零容忍闸门；
2. **扩展只剩一种写法**（`boardIdOf(c.self)` + `(board, x, y)`），新人不会再踩；
3. 太空包的 AI 接入（`AiGoal`）才有干净的地基可站。

---

## 八、开工顺序

第 0~2 步已完成（护栏、原语、`rules.ts`）。

**下一步是第 3 步：扩展接口全改、删掉 `view`。**

为什么不是先改 AI：

1. **接口先定，写法才有统一目标**。AI 的 `AiGoalCtx` 里也有吃坐标的方法
   （`distToNearestCity` / `inDanger`），它们该长什么样，要照着扩展那套来定。
   反过来先改 AI，等于先用手写一遍、再回头对齐，白做。
2. **第 3 步会制造大量编译错误**，必须单独一批。混在 AI 那批里，
   到时候分不清哪些错是接口改的、哪些是 AI 改的。
3. 扩展那套改动小（60 处），先做能很快拿到"接口定稿"这个确定的东西。
