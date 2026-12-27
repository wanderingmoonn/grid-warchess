# 用 codex 重构 `main.ts`：前提、边界、操作与提示词

> 2026-12-01。执行者是本机的 `codex-cli 0.167.0`（已用 ChatGPT 账号登录，能读仓库、能跑命令、能看测试输出）。
> 上一版按"模型看不到代码、要手工贴"来设计，前提不成立，已作废删除。这一版按"它自己会读仓库"重写。

---

## 0. 换前提之后，结论变了三处

上一版是按"模型看不到代码"设计的，所以重心是"怎么把代码塞进去"。
执行者换成 codex 之后，重心变成"**怎么让它别过度设计、每步都能验证**"。三处修正：

| 项 | 上一版 | 这一版 |
|---|---|---|
| 能不能读代码 | 不能，要贴 | **能，会自己 grep**。不用给清单，给"去哪找、数什么" |
| 主要风险 | 上下文残缺 → 改错 | **过度设计** → 给你引入 store / 事件总线 / 基类 |
| 第一步做什么 | 加 ESLint → 拆文件 → 收敛选中态 | 加 ESLint → **收敛选中态** → 拆文件（理由见 §2） |

第三处是实质修正：**拆文件不减少 bug，只减少"改一处要在 1.1 万行里找"的成本**。
而选中态那 4 个变量是"漏一处就出 bug"的结构，改完类型层面就不可能出错。**先做收益高的。**

---

## 1. 执行者的真实能力边界

### 能干的

- 自己 `grep` / 读文件定位（17 万行装不进上下文，但它会分批读，这跟我一样）
- 批量机械改动（38 行选中态赋值、几十处 import 调整）
- 跑 `npx tsc --noEmit`、`npm run test:ui`，看报错再修
- 看 `git diff` 自己判断有没有多改

### 不能干的（这次任务里必须替它兜住）

| 事 | 为什么不能交给它 |
|---|---|
| 判断"棋力有没有变坏" | 1068 个测试只测规则，不测"下得好不好"。AI 那部分合计约 3.2 万行（`src/core/ai*.ts` 21,153 + `src/core/v4/` 10,794），**改坏了测试不会红** |
| 判断"这个抽象该不该加" | 它倾向加层。给它"重构"，它可能给你 `GameStore` + 订阅 + 中间件，等于重写 |
| 一次改完 | 17 万行，任何"整体方案"都只能是幻觉 |
| 保持行为不变 | 它没有运行时。**只能靠测试红灯发现，不能靠它自觉** |

### 已知会在重构期间咬人的仓库特性

| 坑 | 实情 | 对策 |
|---|---|---|
| `AGENTS.md` 会自动加载 | 已补「二·五、重构期的额外规矩」，覆盖默认 push 规则 | **必须先把 `AGENTS.md` 和本文档 commit 到基线分支，再开 `--worktree`**，否则 worktree 从旧 HEAD 切出，根本读不到新规矩 |
| `scripts/baselines/` 噪音巨大 | 冻结的十余份历史 AI 完整快照，合计约 10 万行（占全仓一半以上） | 检索与 ESLint 一律跳过 `scripts/baselines/`，别让它吃掉上下文 |
| 行尾 | 工作区混有 CRLF/LF，`.gitattributes` 是 `* text=auto`，`core.autocrlf=true` | git 会归一化，但**用脚本按 `'\n'` 替换 CRLF 文件会静默失败**（`HANDOFF` 记了三次）。让它用编辑工具改，别写 sed |
| `npm run ci` 里的规则书闸 | `npm run manual` 的产物必须与源码同一次提交，否则 `git diff --exit-code` 直接红 | 重构期间别跑 `ci`，按修改域跑 `tsc` + `test:ui`（联机加 `test:room`，相机/渲染加 `shot`）；发版前再跑一次 `ci` |
| `main.ts` 有 **0 个 export** + 13 个可变 `const` 容器 | 除了 164 个顶层 `let`，还有 `boardCameras`/`pendingDrops`/`openFolds`/`lastFired`/`netRands`/`aiTrace`/`panHeld` 等可变容器，且 `render()` 被调 143 次、`saveMatch()` 27 次 | 阶段 2 采用「**零反向依赖 + 显式薄回调对象 `deps`**」单向注入（禁止子模块反向 `import main.ts`，也不引入 Store/Class） |
| 失败回滚残留新文件 | 阶段 2 拆文件会新建 untracked `.ts` 文件，`git checkout -- .` 删不掉 | 回滚统一用 `git checkout -- . && git clean -fd src/` |

### 数字口径（你自己复核时用这套，别用别的）

- **「引用次数」** = 在 `main.ts` 里该标识符出现的次数，**排除注释**、**排除 `.xxx` 这种属性访问**、
  再减掉声明那一行。复现命令见 §7。
  > 上一版没做这三件事，`state` 被报成 906，虚高约 13%；去掉注释和 `.state` 属性访问后是 **799**。
- **「赋值行」** = 形如 `selectedId = ...` 的整行。四个选中态变量合计 **38 行**，散在 9 个函数里。
- **测试项数**：`npm run test:rules` → **1068 项 0 失败**；`npm run test:ui` → **377 项 0 失败**。
  两个数都是 2026-12-01 在干净工作区**实跑**的，不是抄交接文档。

---

## 1.5 「城到底算不算单位」——三层，答案不同

这个问题在重构里必须钉死，否则 `Selection` 的类型会写错（第一版就写错了，见 §2 阶段 1 的修正说明）。

| 层 | 城算单位吗 | 证据 |
|---|---|---|
| **引擎数据层** | **算** | `BoardUnit = Unit \| City`（`types.ts:1005`）。占地、距离全共用一套：`coversTile` / `tilesOfUnit` / `distToUnit` / `distBetweenUnits`（`query.ts:99~138`）。攻击目标也是**共用一个 id 空间**：`combatTargetOf` 先查 `units`，查不到再查 `cities`（`query.ts:156`） |
| **存储层** | **不算** | `state.cities: City[]` 与 `state.units: Unit[]` 是两个数组，从不混装 |
| **界面选中层** | **基本不算，但营地是反例** | `selectedId` 要解析成实体时，**15 处全是 `units.find(u => u.id === selectedId)`，没有一处拿它去查 `cities`**；另有 1 处调试通道 `sel: () => selectedId` 只把字符串传给外面（7895）。城的 id 只进 `selectedCityId`。**但营地是 `Unit`，它被同时写进 `selectedId` 和 `selectedCampId`**（`main.ts:3513-3514`） |

两个会误导人的细节：

- `City` 有判别字段 `kind: 'city'`，**`Unit` 没有 `kind`**。所以 `BoardUnit` 不是严格的判别联合，
  `isCityUnit` 才要写成 `'kind' in piece ? piece.kind === 'city' : 'size' in piece`（`query.ts:139`），
  注释说是为了兼容"旧回放和调试工具直接传入未解码局面"。
  **不建议为了统一而给 `Unit` 加 `kind: 'unit'`**：那会让每份存档、每份回放都多一个字段，
  而 `isCityUnit` 那个 `'size' in piece` 兜底正是为了兼容"没有 kind 的旧数据"。收益只是类型整齐，不值这个代价。
- 4088 行 `units.find(e => e.id === selectedId || e.id === selectedCampId)` 这种**自己兜底**的写法，
  就是"一个 id 装在两个变量里"的直接后果。收敛时必须先把它拆明白，不能机械替换。

---

## 2. 分阶段推进，顺序不能变

### 阶段 0 · 加护栏（半小时）

仓库目前**没有 ESLint 配置**。使用 ESLint 9+ Flat Config（`eslint.config.mjs`）并开启 type-aware 检查，只开三条 `tsc` 查不到或最关键的规则，多一条都不要：

```bash
npm i -D eslint typescript-eslint
```

规则只要三条（**不要**开 `no-unused-vars`，`tsconfig.json` 已开 `noUnusedLocals` + `noUnusedParameters`，重复开启只会产生假阳性）：
- `@typescript-eslint/no-floating-promises` ← **最重要**。`HANDOFF` 第 113 行记的复制按钮事故就是这个（必须开 `languageOptions.parserOptions.projectService = true`）
- `@typescript-eslint/no-misused-promises` ← 防止向 `addEventListener` 等同步回调误传 `async` 函数
- `@typescript-eslint/no-explicit-any`

配置要点：
- `ignores` 必须排除 `scripts/baselines/**`、`dist/**`、`_publish/**`、`public/**`。
- 现存 6 处 `any`（`config.ts` / `skill-hooks.ts` / `cultivation` / `rl/policy.ts`）加注释豁免，别顺手改逻辑。
- 注意 `main.ts` 现有 **17 个 `async function`** 和 **80 处 `addEventListener`**，直接开 `no-floating-promises` 可能会先扫出一批历史未 `void` 调用：要么先给 `no-floating-promises` 设 `'warn'`、只对新拆模块严检；要么单独提交一个纯补 `void` 的 `chore(lint)` commit，别把半小时护栏拖成大改。

验收：`npx eslint src` 跑通且规则生效。

**不要**引入 prettier / 格式化全仓。那会产生一个 17 万行的 diff，把后面所有 git 历史埋掉。

### 阶段 1 · 选中态收敛（1 天，**收益最高**）

现状：一个概念用 4 个互斥变量表示 —— `selectedId`（单位）、`selectedCityId`（城）、
`selectedCampId`（营地）、`selectedTile`（格子）。`main.ts` 里 **38 行赋值，散在 9 个函数里**
（`onBoardClick` 14、`switchBoard` 4、`clearSelection` 4、`selectUnit` 4、`selectCamp` 4、`selectCity` 4、
`handleAction` 2、`refreshSelection` 1、`inspectAt` 1），每处手工把另外三个置空
（3092、3352、3487、3508、3524、4731、4764、4775、4824、5462 …）。
其中 `L4731-4740`、`L4763-4766`、`L4774-4778` **已经存在真实的漏清 bug**（未清 `selectedCampId` 或 `selectedTile`）。

改成：

```ts
type Selection =
  | { kind: 'none' }
  | { kind: 'unit'; id: string; as?: 'camp' }  // 兵。id 在 state.units 里
  | { kind: 'city'; id: string }               // 城/废墟。id 在 state.cities 里，**不在 units**
  | { kind: 'tile'; x: number; y: number };
```

**边界锁定（防扩散到 `panel.ts`）**：`src/ui/panel.ts:139-148` 的 `PanelInput` 仍独立接收 `selectedUnit / selectedCityId / selectedCampId / selectedTile`（共 102 处引用）。**阶段 1 不改 `panel.ts`**，只在 `main.ts:1516-1519` 组装 `PanelInput` 时从 `selection` 派生出这 4 个字段。

**为什么营地不能单独一支（2026-12-01 修正）**：营地根本不是第三种东西，它就是一个 `Unit`。
`selectCamp(u: Unit)` 里 `selectedCampId = u.id; selectedId = u.id`（3513~3514）——**同一个 id 写进两个变量**。
如果把它写成并列的 `{ kind: 'camp' }`，就等于宣称"营地不在 units 里"，而 4088 行
`units.find(e => e.id === selectedId || e.id === selectedCampId)` 正是靠这个 id 去 units 里捞的。

所以模型是：**兵一支（含营地，用一个 `as` 标记它走产兵面板）、城一支、格子一支**。
城和兵的关系见 §1.5。

**动类型之前必须先做一件事**：加两个取件函数，把所有"当前选中的棋子"的读取统一：

```ts
function selectedUnit(s: GameState): Unit | undefined;   // 从 selection 取 Unit（含营地）
function selectedCity(s: GameState): City | undefined;   // 从 selection 取 City
```

原因：现存的读取是 `units.find(u => u.id === selectedId)`、`units.find(e => e.id === selectedId || e.id === selectedCampId)`
（4088）、以及直接判空的（9138、9188）三种写法混用。不先统一，机械替换必然漏掉那个 `||` 分支。

改完 `tsc` 会把 38 行全报出来（因为 4 个变量没了）。**让它按报错清单逐个改，不要它自己找。**
注：改用单一 `selection` 后，原代码里的“只清了一个、漏清另外三个”会被判别联合**天然自动修复**（单值赋值在类型上不可能同时保留旧状态），只需把原漏清行号记入 `docs/REFACTOR-FOUND-BUGS.md` 备查即可。

验收：`npx tsc --noEmit` + `npm run test:ui`（≥377 项且 0 失败）+ 手工点一遍"选单位 → 选城 → 点空地 → 开战报 → 回放"五步。

### 阶段 1.5 · 互斥瞄准/选点子模式收敛（半天，可选但极高收益）

源码实查显示，`selectUnit`（`L3483`）、`selectCamp`（`L3505`）、`selectCity`（`L3519`）之间对附属交互态的清理已经不一致（例如 `selectUnit` 没清 `spawnPlan`，`selectCamp` 没清 `loadPlan / unloadPlan / clearCombatPreview()`）。
可将互斥的 6 个子模式（`pendingSkill`、`pendingDevice`、`buildPlan`、`spawnPlan`、`loadPlan`、`unloadPlan`）收敛成一个 `ActionMode` 判别联合，并由统一过渡函数 `setSelection(next)` 集中清理，彻底消除跨模式状态残留。

### 阶段 2 · `main.ts` 纯移动拆分（2~3 天，零行为风险）

只搬代码，**函数体一行不改**。按功能域切 7~8 个左右文件：战报、回放、相机、棋盘列表、聊天、联机同步、HUD / 抽屉。

关键约束（修正版）：
- **零循环依赖**：拆出去的子模块严禁反向 `import main.ts`。
- **允许极薄纯回调参数对象 `deps`**（普通字面量对象如 `{ getState, render, toast, dispatch }`，**禁止引入 Store / Class / EventBus**）：因为 `main.ts` 里 `render()` 被调 143 次、`saveMatch()` 27 次，硬卡“跨域引用为 0”只能搬出极少量工具函数；薄回调注入既克制又能真正把 `main.ts` 瘦身下来。
- **把 13 个顶层可变 `const` 容器纳入归属**（`boardCameras`、`pendingDrops`、`openFolds`、`lastFired`、`netRands`、`aiTrace`、`panHeld` 等）。
- **防事件重复绑定**：`main.ts` 现有 80 处 `addEventListener` / 0 处 `removeEventListener`，拆出的带事件监听控制器统一暴露 `dispose()` 或明确标明只初始化一次。
- `state`（799 次）、`rogue`（138）、`room`（106）、`replay`（85）等跨域脊柱状态**仍留在 `main.ts` 作为单一归口**。

验收：每步 `tsc` + `test:ui`；动联机/聊天加跑 `npm run test:room`（~5s）；动相机/输入/渲染胶水加跑 `npm run shot`（真浏览器截图，肉眼比一次）。

### 阶段 3 · `state` 写入口与存档/异步收口（**先压着，等阶段 2 后做**）

先不要急着做全量 `apply(state, action)`（约 800 个访问点）；等阶段 2 把 `main.ts` 压下来后，优先做**低风险高收益的局部收口**（详见 §8 路线图 P1：`persistMatch()` 统一 27 处 `saveMatch` 守卫 + 异步代际令牌）。

---

## 3. 怎么跑（命令都是核对过 0.167.0 的）

**步骤 0 · 先把规矩提交到基线分支！**
`codex exec --worktree` 是从 `HEAD` 切出工作树的；如果 `AGENTS.md` §二·五 和本文档还停留在未提交状态，新 worktree 里**根本看不到这两份文件**。先执行：

```bash
git add AGENTS.md docs/REFACTOR-CODEX-2026-12-01.md
git commit -m "docs(refactor): add Codex refactoring guardrails and execution plan"
```

**步骤 1 · 隔离工作树。** 别在 `main` 上让它动刀：

```bash
# 方式一：让它自己建托管 worktree（推荐，codex exec 自带 --worktree）
codex exec -C . --worktree -s workspace-write "..."

# 方式二：手工建，路径可控
git worktree add ../_refactor -b refactor/main-split
codex exec -C ../_refactor -s workspace-write "..."
```

`-s workspace-write` 是让它能写文件但出不了工作区。**别用 `--dangerously-bypass-approvals-and-sandbox`。**

**一次只推进一步。** 每轮对话只做文档里的一步，做完停。别一次说"把阶段 1 和 2 都做了"。

**收尾。** `AGENTS.md` 第一节让 codex 改完自动 commit + push。这件事已经由下面第 4 节补的
「二·五」覆盖（重构期只 commit、不 push、不在 `main` 上做），不需要每次在提示词里重复叮嘱。
`--worktree` 开出来的会话本来也在独立目录里，推不到你的分支。

---

## 4. `AGENTS.md` 已补的一节（已同步最新修订）

> 仓库根已有 `AGENTS.md`，codex 自动加载。**别另建一份**，会打架。
> 已在第二节「验证闸门」后面维护「二·五、重构期的额外规矩」，核心约束：

```markdown
## 二·五、重构期的额外规矩（只在「拆 main.ts / 收敛状态」这类重构任务时生效）

- **先提交规矩再开 worktree**：用 `codex exec --worktree` 前，确保本文件与重构文档已提交在基线分支上。
- **一次只做一个模块**，做完停，等我看过再继续。不许一口气改完。
- **按阶段守边界**：
  - 纯移动拆分（阶段 2）：函数体一行都不许动，只加 import/export、薄回调 `deps` 参数并挪位置；严禁反向 `import main.ts`。
  - 状态/类型收敛（阶段 1 / 1.5）：只改目标状态读写点，允许判别联合自动消除互斥漏清，禁止顺手改业务规则。
  - 看到其他 bug 记到 `docs/REFACTOR-FOUND-BUGS.md`，**不要顺手修**。
- 每步必须贴出 `npx tsc --noEmit` 和 `npm run test:ui` 的完整输出，全绿才 commit（联机加 `test:room`，相机/渲染加 `shot`）。
  红了就 `git checkout -- . && git clean -fd src/` 彻底回滚并报告，**不许试第二次**。
- 重构期间**不要 push**，也不要在 `main` 上做。用 `codex exec --worktree` 或独立分支。
- 不许引入框架、状态库、DI、装饰器。不许重命名现有函数（想要就先写进「以后再说」清单）。
- 不许动 `src/core/`。检索代码时**默认跳过 `scripts/baselines/`**。
- 判断标准：`test:ui` 失败数必须为 **0**，通过数**不得低于当前基线 377 项**。
```

---

## 5. 提示词

### 5.1 第一轮：只出方案，不改代码

```
读 AGENTS.md 和 docs/REFACTOR-CODEX-2026-12-01.md 的第 2 节。
检索代码时一律跳过 scripts/baselines/。

这一轮**只写一份文档**：docs/REFACTOR-MAP-2026-12-01.md。不许改任何 .ts 文件。

内容按这个顺序：

1. 归属表
   src/main.ts 顶层有 164 个 let，另有 13 个顶层可变 const 容器（Map/Set/Array，如 boardCameras/pendingDrops/openFolds/lastFired/netRands/aiTrace/panHeld）。按功能域分组，每组给：
   - 组名、包含的 let 变量与可变 const 容器名
   - 主要引用这组状态的函数名（挑引用最多的 10 个即可）
   - 建议的新文件路径
   - **这组状态被「其他组」引用的次数**，以及**它需要回调 main.ts 的极薄 deps 接口列表**（如 render/toast/dispatch/saveMatch/getState）
   数的时候把统计命令写进文档，我要能自己复现。

2. 拆分顺序
   从耦合最轻的组开始。每组给出：拆完 main.ts 剩多少行（说明估算依据）、
   薄回调 deps 需要传哪几个字段、会不会产生循环依赖（会 → 直接说这组不该拆）、
   如果包含 addEventListener/setInterval 是否需要返回 dispose()。

3. export 成本
   每组预估要新增多少 export / import，并核对有没有隐藏的 DOM 引用耦合。

4. 不可拆清单
   state(799 次)、rogue(138)、room(106)、replay(85)、selection 逐个判断，给理由。

约束：不提框架/状态库/DI/Class；不建议重命名（另开一节"以后再说"）；不碰 src/core/。
写完停，等我审。
```

### 5.2 第二轮起：执行一步

> 把 `第 N 步` 换成 `REFACTOR-MAP` 里的具体步骤。

```
执行 docs/REFACTOR-MAP-2026-12-01.md 里的【第 N 步】，只做这一步。

规则：
- 纯移动。函数体一行都不许改，只加 import/export、极薄纯回调 deps 参数，只挪位置。
- 严禁新文件反向 import src/main.ts（零循环依赖）。
- 不许顺手修任何东西。看到 bug 记到 docs/REFACTOR-FOUND-BUGS.md。
- 不许重命名现有函数。
- 做完依次运行：npx tsc --noEmit，然后 npm run test:ui（如涉及联机/聊天加跑 npm run test:room；如涉及相机/输入/渲染胶水加跑 npm run shot）。把完整输出贴出来。
- 全部绿且 test:ui 失败为 0、通过数 ≥ 377 才 commit（一个 commit，消息：refactor(move): 把 X 从 main.ts 搬到 Y）。
- 任一条红：执行 git checkout -- . && git clean -fd src/ 彻底回滚（清理本步新建文件），告诉我红在哪里，不要尝试第二次。
- 不要 push。
- 做完停。
```

### 5.3 阶段 1 专用：收敛选中态

```
任务：把 src/main.ts 里表示"当前选中了什么"的 4 个变量，收敛成一个判别式联合类型。

现状（我已经数过，你不用再确认）：
selectedId（单位 id）、selectedCityId（城 id）、selectedCampId（营地 id）、selectedTile（格子坐标）
语义互斥，但代码里是 4 个独立 let，在 38 行赋值里手工把另外三个置空
（分布在 9 个函数：onBoardClick 14 处、switchBoard 4、clearSelection 4、selectUnit 4、
selectCamp 4、selectCity 4、handleAction 2、refreshSelection 1、inspectAt 1）。

目标类型：

type Selection =
  | { kind: 'none' }
  | { kind: 'unit'; id: string; as?: 'camp' }
  | { kind: 'city'; id: string }
  | { kind: 'tile'; x: number; y: number };

范围边界（务必遵守）：
- **不修改 src/ui/panel.ts 的 PanelInput 接口**！只在 main.ts:1516-1519 组装 PanelInput 时，从 selection 派生出 selectedUnit / selectedCityId / selectedCampId / selectedTile 四个字段传给 panel.ts。
- 不碰 src/core/，不顺手修改与选中态无关的业务逻辑。

为什么营地不单列一支：营地就是一个 Unit（selectCamp 的参数类型就是 Unit），
现在的 selectedCampId 和 selectedId 存的是**同一个 id**（main.ts:3513-3514）。
把它拆成第三种等于宣称"营地不在 units 里"，而 4088 行正是拿这个 id 去 units 里查的。
用 as: 'camp' 只表达"这个单位要用产兵面板看"，不改变它在哪个数组里。
城是另一支，因为城的 id 只在 state.cities 里，不在 units 里。

做法：
1. 先加两个取件函数，把"当前选中的棋子"统一成一个入口：
   function selectedUnit(s: GameState): Unit | undefined
   function selectedCity(s: GameState): City | undefined
   把现有的三种读法（units.find(u => u.id === selectedId)、
   units.find(e => e.id === selectedId || e.id === selectedCampId)（4088 行）、
   直接判空（9138/9188））全部改成走这两个函数。
   **这一步单独 commit**，改完要先跑 tsc + test:ui 绿一次。
2. 再删掉那 4 个 let，加一个 `let selection: Selection = { kind: 'none' }`。
3. 运行 npx tsc --noEmit，**按报错清单逐个改**，不要自己找。
4. 每处按语义改写为单值赋值：
   - 特别注意 selectCamp：改成 `selection = { kind: 'unit', id: u.id, as: 'camp' }`，确保 selectedUnit() 仍能取到这个单位，且 `selection.kind === 'unit' && selection.as === 'camp'` 精确对应原来的 selectedCampId。
   - 遇到原代码里“只清了一两个、漏清另外几个”的旧遗漏（已知至少 L4731-4740、L4763-4766、L4774-4778），改用单值 selection 后会自然全部清空——**直接正常收敛，不要造兼容漏洞**，但把这些原漏清行号全部记到 docs/REFACTOR-FOUND-BUGS.md 供我核对。

验收：npx tsc --noEmit 绿 + npm run test:ui 全绿（失败 0，通过数 ≥ 377）。
最后告诉我：一共改了多少处、以及清单里发现哪几处是原本漏清的旧 bug。
```

### 5.4 审单个模块（阶段 2 之后用，上下文完整时才安全）

```
审 src/ui/[文件名]。这是重构后从 main.ts 拆出来的独立模块，运行在线上。

我只要**会导致运行时错误或状态不一致**的问题，不要风格建议。

按优先级找：
1. 异步竞态：await 之后继续用 await 之前读的变量（典型场景：玩家在 AI 思考期间点了别的单位）。
2. 多个变量表示同一个概念、需要手工同步。指出所有同步点。
3. 越权写存档 / 越权操作：复盘（replay）、观战（watching）、联机等待时是否漏守卫误调 saveMatch() 或改了历史帧。
4. 多棋盘坐标与迷雾泄露：是否误用地球的 state.w / state.tiles 代替 boardOf(state, activeBoardId)；UI 是否直接读 state 而非 playerView 裁剪后的 view.state。
5. 克隆体与原件混用：structuredClone / JSON.parse(JSON.stringify()) 的结果被当原件用。
6. DOM 引用失效：缓存的节点在 innerHTML 重新赋值后指向已脱离文档的旧节点。
7. 清理遗漏：addEventListener / setTimeout / setInterval 注册后没有对应移除或可能重复绑定。

输出表格：| 序号 | 函数名 + 关键行 | 问题 | 触发条件 | 后果 | 置信度 |
置信度只用 确定 / 很可能 / 存疑 三档。某一类没找到就写"未发现"。
最后单独列「最该优先修的 3 个 + 每个的修法（只描述，不要写补丁）」。
```

---

## 6. 什么时候该叫停

出现下面任一情况，**停下来找我，别继续**：

- 它开始引入 `GameStore` / 订阅 / 中间件 / 基类 / DI —— 这是要重写，不是重构
- 拆出的子模块反向 `import src/main.ts`（出现循环依赖）
- 阶段 1 擅自改了 `src/ui/panel.ts` 的 `PanelInput` 接口
- 同一个报错它试了第二次 —— `AGENTS.md` 里"不许在同一个旋钮上再投"的规矩同样适用
- `test:ui` 出现失败，或通过数**低于当前基线 377 项**（比如它顺手删了测试）
- 它把改动扩到了 `src/core/` 或 `server/`
- 一个 commit 超过 800 行改动 —— 说明粒度失控，回滚重切

---

## 7. 附：数字怎么复现

```bash
# 变量热度（排除注释、排除 .xxx 属性访问、减去声明）
node -e "
const fs=require('fs');
let code=fs.readFileSync('src/main.ts','utf8')
  .replace(/\/\*[\s\S]*?\*\//g,'')
  .split(/\r?\n/).map(l=>l.replace(/\/\/.*$/,'')).join('\n');
const names=[...code.matchAll(/^let ([A-Za-z_\$][\w\$]*)/gm)].map(m=>m[1]);
names.map(n=>{
  const ms=[...code.matchAll(new RegExp('\\\\b'+n+'\\\\b','g'))];
  const prop=ms.filter(m=>code[m.index-1]==='.').length;
  return [n, ms.length-1-prop];
}).sort((a,b)=>b[1]-a[1]).slice(0,12)
 .forEach(([n,c])=>console.log(String(c).padStart(4)+'  '+n));
"

# 选中态赋值行数 + 落在哪些函数
node -e "
const L=require('fs').readFileSync('src/main.ts','utf8').split(/\r?\n/);
const hits=[];L.forEach((t,i)=>{if(/^\s*(selectedId|selectedCityId|selectedCampId|selectedTile)\s*=/.test(t))hits.push(i)});
const fn=i=>{for(let k=i;k>=0;k--){const m=L[k].match(/^(export )?(async )?function (\w+)/);if(m)return m[3]}return '?'};
const by={};hits.forEach(i=>{const f=fn(i);by[f]=(by[f]||0)+1});
console.log('赋值行',hits.length);Object.entries(by).sort((a,b)=>b[1]-a[1]).forEach(([f,c])=>console.log(' ',c,f));
"
```

已知的两个口径陷阱（我第一版都踩了）：

1. `grep -c "state"` 会把注释和 `view.state` 一起算进去 → 虚高。
2. 按行计数和按出现次数计数不是一回事：`selectedId` 是 **85 行 / 89 次**。

---

## 8. 后续全仓重构路线图（`main.ts` 阶段 0~2 完成后按优先级推进）

| 优先级 | 目标域 / 文件 | 现状与痛点 | 建议步骤 | 验证护栏 |
|---|---|---|---|---|
| **P1** | `main.ts` 持久化与异步收口 | 27 处散落 `saveMatch(`、17 个 `async` 函数、80 个 `addEventListener` / 0 个 `removeEventListener` | ① 统一 `persistMatch()` 单入口内置 `!replay && !room && !watching()` 守卫；② 拆出的控制器补 `dispose()`；③ AI / 联机轮询 / 指挥官统一用代际令牌防异步竞态 | `tsc` + `test:ui` + `test:room` |
| **P2** | `src/style.css`（13,769 行） | 全仓 `src/` 第一大文件；legacy / modern 两套主题变量重复定义、跨数千行级联覆写 | 按域拆为 `tokens.css` / `title.css` / `board.css` / `drawer.css` / `modals.css` / `editor.css` 由 Vite 合并；审计清理已退役 `?layout=classic` 死规则 | `test:css` + `test:contrast` + `npm run shot` |
| **P3** | `src/ui/angled-board.ts`（5,703 行）& `src/ui/panel.ts`（3,132 行） | 纯渲染/纯模板大文件，无全局状态副作用，极适合 Codex 纯拆分 | `angled-board` 拆出 `angled-cities.ts` / `angled-camera.ts` / `angled-terrain.ts`；`panel.ts` 按 8 种卡片类型拆分 | `tsc` + `test:ui` + `npm run shot` |
| **P4** | `src/core/rules.ts`（9,145 行）& `src/core/types.ts`（3,235 行） | 规则引擎体量庞大，但有 1068 项规则单测强保护（与无棋力单测的 `ai*.ts` 不同） | 单独开期做**纯 barrel re-export 拆分**（保留 `rules.ts` 导出签名 100% 不变，内部按战斗/移动/经济/城市/状态拆开），**依然不动 `ai.ts` / `ai-v3.ts` / `v4/`** | `tsc` + `test:rules` + `npm run ci` |
| **P5** | `scripts/test-rules.ts`（22,227 行）& `scripts/smoke-dom.ts`（12,363 行） | 单测文件过长，全量跑 40~60s 且检索极耗上下文 | 按功能域拆成多测试文件，交给现有 `scripts/run-tests.ts --parallel` 并行加速 | `npm run test` |
