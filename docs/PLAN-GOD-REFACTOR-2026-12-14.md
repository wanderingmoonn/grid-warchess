# 上帝模式重构：把上帝模式做成「普通战役 + 一组能力」（2026-12-14 立）

> **进度看第一节的进度表**；每做完一步就改它。
> 这份文档写"怎么改"，不写"为什么这么改"——为什么都在 §0 的一句话里。
>
> 相关：`docs/ANNOUNCE-2026-11-05-god-mode.md`（上帝模式最早的公告，能力清单的原始出处）、
> `docs/SAVE-COMPAT.md`（存档兼容规矩）、`docs/ROADMAP.md`（总看板）。

---

## 0. 进度表（**只看这一节就够了**）

初始状态：2026-12-14 19:15，**一行代码都没改**，只有这份方案。
最近更新：2026-12-15 00:25，「实机 UI 整理」：§0.10 侧栏第三页「世界修改」、§0.11 阵营/城市/橡皮挪进货架、§0.12 城的时代挪进货架城市行 + 「更多」折叠区平铺、§0.13 货架三行文字标题 + 时代常显去「时代」+ 分割线、§0.14 上帝模式顶栏补一颗「撤回」（B 方案）。**已合并**修真线（The-Age-of-Cultivation）与 origin/main v0.9.189，全部测试绿（§0.15）。

**总目标**：上帝模式从"另一套模式"（换掉 UI + 换掉玩法路径）改成
**「普通战役模式 + 一组能力开关」**。玩家用上帝模式看到的应该还是普通战役那一套界面
（侧栏、属性卡、右下角三颗、结束回合），只是多了一些能力：摆兵摆城、刷地形、无胜负、
无雾、装拆免费、改纬度手数、替 AI 走回合。

**用户 2026-12-14 定下的七条前提**（下面每一步都以它们为准）：

1. **上帝模式 =「两边都不是我」**。`me()` 不再返回 `state.current`。
2. **无胜负是开关**（不是模式的固有行为）。
3. **装拆免费是开关**。
4. **开雾与否是开关**（不再是模式强行关雾）。
5. **从哪个阵营看雾 = 上帝的能力**（想让我看到某一方的视野/雾）。
6. **动棋盘**：有笔刷就落子，空手就走子（这条现在是靠 `godInControl()` 的
   "有笔刷→落子 / 空手→走子" 做的，保留本意，但要接到统一路径上）。
7. **侧栏是普通面板**；货架是**可切换到的一个标签页**（标签页头），不是把整块侧栏顶替掉。

| # | 阶段 | 做什么 | 怎么算做完（验收） | 状态 |
|---|---|---|---|---|
| **G0** | **现状盘点** | 把 75 处 `godMode` 判断分类：哪些是"能力"、哪些是"两套实现必须合并"、哪些是"必须保留的模式级语义" | 每一处 `godMode` 都有归属（能力项 / 合并项 / 保留项），写在 §2 | ✅ **完成**（见 §2；2026-12-14） |
| **G1** | **`me()` 语义修正** | 上帝模式下 `me()` 返回「没有我」（`null`），不再返回 `state.current`；所有 `me()` 调用点区分"我是谁" vs "现在轮到谁" | `me()` 在上帝模式返回 `null`；**面板/棋盘/顶栏不再把行动方当成"我"**；属性卡、归属判断改读 `ownerOfSeat()` 之类的显式参数 | ✅ **完成**（2026-12-14 晚；见 §0.1） |
| **G2** | **上帝能力开关表** | 在 `MatchConfig` 加一组独立的上帝能力开关（见 §3）：`god.place` / `god.freeMount` / `god.fogView` / `god.knob`；`godMode` 只保留"以开关模式开局"的门面。**没有 `noWin`**（不判胜负是模式定义）**没有 `aiTakeOver`**（AI 代打是动作） | `state.config.god.*` 存在；旧档迁移把 `godMode:true` 展开成默认开关组（见 §4 迁移） | ✅ **完成**（2026-12-14 晚；见 §0.2） |
| **G3** | **核心豁免搬进开关** | `rules.ts` 的 `doMount`/`doUnmount`、`query.ts:366`、`armor.ts:847` 改成读 `config.god.*`（`freeMount` / `fogView`）；**不判胜负那 3 处仍读 `godMode`**（模式定义） | rules 测试 1272 绿；上帝模式默认开关 = 旧行为的 100% 等价 | ✅ **完成**（2026-12-14 晚；见 §0.3） |
| **G4** | **侧栏：普通面板 + 货架标签页** | 侧栏不再被 `renderGodShelf` 整块替换；普通面板照常 `renderPanel`；货架变成侧栏上的一个**标签页**（`data-tab="shelf"`），标签页头在侧栏顶部 | 上帝模式下侧栏可以点标签页头在「战场概览」和「兵种货架」之间切；**右下角三颗 dock 按钮恢复可用**（它们原来就是靠 `desktopDockOpen` → `context='dock'` 工作的） | ✅ **完成**（2026-12-14 晚；见 §0.4） |
| **G5** | **棋盘点击路径统一** | 去掉 `if (godMode) { if (!godInControl()) onGodClick; else 走普通 }` 的旁路：统一成"有笔刷 → 落子/刷地形；空手 → 走子（普通路径）"；`onGodClick` 只保留"落子"那一小段 | 有笔刷点棋盘 = 落子/刷地形；空手点棋盘 = 普通选中/走子（和普通模式同一条代码） | ✅ **完成**（2026-12-14 晚；见 §0.5） |
| **G6** | **结束回合 / 靠 AI 走** | `godAfterTurn` / `runGodFight` 保留，但 `END_TURN` 的 `if (godMode)` 分支改为读开关（"上帝模式下结束回合交给谁"）；空手走子时 `END_TURN` 就是普通 `END_TURN` | 上帝模式下点右下角结束回合 = 普通 END_TURN（除非开了"AI 代打"开关） | ✅ **完成**（2026-12-14 晚；**改按 19:51 口径：不是开关**，见 §0.7） |
| **G7** | **看雾：从哪一方看** | `godSeeSide` 能力：上帝模式下可以"以 A 方 / B 方 / 全图"的视角看；`spectating()` / `fog` 由开关决定而不是 `godMode` 写死 | 打开雾 + 选"从 A 看" → 看到 A 的视野（自己的兵可见、对面不可见）；选"全图" → 全图 | ✅ **完成**（2026-12-14 晚；见 §0.8） |
| **G8** | **旧档迁移 + 收尾** | `save-migrate.ts` 加一级（`godMode:true` → `config.god = {...}` 默认组）；`docs/ROADMAP.md` 记一笔；冒烟测试更新 | `test:rules` / `test:ui` 全绿；老档（`godMode:true`）读进来仍是上帝模式 | ✅ **完成**（2026-12-14 晚；见 §0.9） |

**依赖**：G1 → G2 → G3 → G6 串行（语义先定、开关再加、豁免再搬）；G4 可独立做；
G5 依赖 G1（`me()` 定下来才能统一点击路径）；G7 依赖 G2。

### 0.1 G1 做完了（2026-12-14 晚，含 19:38 用户修正）

**用户 19:38 定的两条铁律**（盖过此前的实现选择）：

1. **只有当前行动方能操作那一方**——A 方回合里不能替 B 方英雄放技能。
   （我在第一版里加了 `PanelInput.godMode` 让 `mine` 两边都成立 → 用户指出是 bug，已撤。）
2. **`me` 为 null 时的占位用「当前行动方」（`state.current`），不是 `'A'`**。

**改了什么**（终版）

| 文件 | 改动 |
|---|---|
| `src/main.ts` `me()` | 上帝模式分支 `return s.current` → **`return null`**；签名 `PlayerId \| null` |
| `src/main.ts` 占位 | 一律 **`me() ?? state.current`**：`viewNow` 的 viewer、星图 viewer、visibleHeat、fieldTwo、projectBoardOverlays、棋盘 `me`、`levelGoalLine`、`forecastCombat`、旧档预览 `me(saved) ?? saved.current`、`commanderSeat()` |
| `src/main.ts` `focus-ready` | `const side = me(); if (!side) return;`（上帝模式没有"我的可动单位"） |
| `src/main.ts` `recordChapterClear` | `if (!seat) return;`（上帝模式不是关卡） |
| `src/main.ts` `dropStaleSelfControl` | 用局部 `seat` 代替 `me()`（`spectating()` 已早退） |
| `src/main.ts` 指挥官段（`ownSites`…`runCommanderBatch`，24 处） | `commanderSeat()` = `me() ?? state.current`，**不动指挥官模式**（用户：那是"早"的东西，等别人重构） |
| `src/ui/panel.ts` | **`PanelInput.me: PlayerId \| null`**；三个 render 函数体内 `const me: PlayerId = meRaw ?? view.state.current`（占位用**当前行动方**）；`mine` / `myTurn` / `canDisband` / `underCamp` **保持** `owner === me` 原样（不放开到两边） |
| `src/ui/side-drawer.ts` | `me: () => PlayerId \| null`；caption 上帝模式显示「上帝模式 · 点棋盘查看详情」、`!seat` 兜底 |
| `src/ui/board-viewport.ts` / `match-report-flow.ts` | 签名 `me: () => PlayerId \| null`；战报卡 `if (!seat) return;` |

**为什么占位用 `state.current`**：上帝模式 `me()` 是 null，但面板里 `s.players[me]`、`me.toLowerCase()`
这些下标/风格色还需要一个合法席位。用当前行动方 → 轮到谁就"是谁"：
`mine = owner === me` 只在**轮到的那一方**成立（A 回合点 B 方英雄 → 没技能按钮；
B 回合 → 有）。这和上帝模式原来的 `me() → s.current` 行为一致，但 `me()` 本身
的语义已改成 null（"两边都不是我"）。

**新增冒烟测试**：`上帝模式：只有轮到的那一方能操作（A 回合点不了 B 方英雄）`
（`424252`）：A 回合点 B 方矮人王 → 无 `hero-skill` 按钮；B 回合 → 有且能按。

**验收**：`tsc` 干净；`test:rules` 1271 绿；`test:ui` **422 + 10** 绿；`build` 通过。

**留给后续的已知残留**

1. **非地球棋盘（月球）的点击走子** `main.ts` 非地球分支里 `sel.owner === me()` 在上帝模式恒 false →
   月球上"空手走子"不生效（地球走的是 `reach`/spectating 分支，没事）。**归 G5**。
2. `panel.ts` 里 `aliveHere`（英雄是否在场）等产兵面板读数在上帝模式占位=行动方
   ——上帝模式本不该出产兵面板（无金币），G2 再看。
3. `panelInput` 的 `spectator` **没有**加 godMode（曾试过 → `mine` 全 false，已撤回）。
   `PanelInput.godMode` 字段不存在（第一版加过，19:38 用户修正后删了）。

### 0.2 G2 做完了（2026-12-14 晚）

**改了什么**

| 文件 | 改动 |
|---|---|
| `src/core/types.ts` | 新增 **`GodAbilities`**（`place` / `freeMount` / `fogView` / `knob`）；`MatchConfig` 加 **`god?: GodAbilities`**。`godMode?: boolean` 保留为"门面" |
| `src/core/setup.ts` | 新增 **`DEFAULT_GOD_ABILITIES`**（全 `true` / `fogView:'off'`，就是上帝模式一直以来的样子）；`createMatch` 在 `godMode:true` 时写 `god = { ...DEFAULT_GOD_ABILITIES, ...(config.god ?? {}) }`；非上帝模式不写 `god` |
| `src/core/save-migrate.ts` | 新增 **`fillGodAbilities(s)`**；**`CURRENT_VERSION` 12 → 13**；迁移表加 v12→v13：`godMode:true` 且没 `god` → 补 `DEFAULT_GOD_ABILITIES`（幂等；已有 `god` 不覆盖；非上帝模式不补） |
| `docs/SAVE-COMPAT.md` | 版本链补 M12 / M13 两行 |
| `scripts/test-rules.ts` | 新增测试 `v12 → v13：老上帝模式存档（godMode:true）补出 config.god 默认能力组`（幂等 / 非上帝不补 / 已有不覆盖） |

**用户 19:51 去掉了两个字段**（第一版多拆了）：
- ~~`noWin`~~ —— 不判胜负/不判出局/不撤兵是**上帝模式的定义**，不是可选能力（`checkWinner` 等读 `godMode`）；
- ~~`aiTakeOver`~~ —— 上帝模式**没有"对面"**；「让 AI 走一回合 / 打到全灭」是**动作**（`godPlay`/`godRunning` 会话态），不是配置。

**为什么升了版本号**：按 SAVE-COMPAT 规矩"形状变了才 +1"——`config.god` 是新字段（形状变了），
和 M9 加 `writtenBy` 同一个道理。文档 §4 原来写"版本不变"是错的，已按实际（+1）改。

**验收**：`tsc` 干净；`test:rules` **1272** 绿（+1）；`test:ui` 422 + 10 绿；`build` 过。
`state.config.god.*` 在新上帝模式局里齐全；`godMode:true` 的 v12 旧档读进来能力齐全。

**下一步**：G3 —— 把 `rules.ts` / `query.ts` / `armor.ts` 的 `godMode` 豁免改为读 `config.god.*`。

### 0.3 G3 做完了（2026-12-14 晚）

**核心改读 `config.god.*` 的 7 处**（`types.ts` 新增两个判据 helper）：

| 文件:行 | 原来 | 现在 |
|---|---|---|
| `types.ts`（新） | — | `godFreeMount(s)`、`godFogOff(s)` 两个判据 |
| `rules.ts` `doMount` (~6282) / `doUnmount` (~6286) | `next.config.godMode === true` | `godFreeMount(next)` |
| `rules.ts` `canSeeTile` 的扩展层 (~9408) | `s.config.godMode === true` → return false | `godFogOff(s)` |
| `query.ts` `canSeeTileOn` (~368) | `s.config.godMode === true` → return true | `godFogOff(s)` |
| `armor.ts` 断电豁免 (~849) | `s.config.godMode === true` | `godFreeMount(s)` |
| `setup.ts` 的 `fog` 初值 | `godMode ? false : CONFIG.fogDefault` | 读 `godAbilities.fogView`：`'off'` → false；别的 → 雾开着 |

**不动（用户 19:51：模式定义，读 `godMode`）**：`rules.ts` 的 `isEliminated` 982 / `checkWinner` 4650 /
`retireLostSeat` 8871。

**没动的**：`ai.ts` 2356/7098、`ai-v3.ts` 4618/10066 —— 文档 §2.2 列为「合并项」（AI 打分不该认模式），不属于 G3。

**新增规则测试**：`G3：核心能力读 config.god.*（freeMount / fogView），不再读 godMode`
（① freeMount 默认免费；② freeMount:false 照扣钱；③ fogView 默认 'off' 全图可见、'A' 按视野算）。

**验收**：`tsc` 干净；`test:rules` **1273** 绿（+1）；`test:ui` 422 + 10 绿；`build` 过。

**下一步**：G4 —— 侧栏 = 普通面板 + 货架标签页（去掉 `renderGodShelf` 整块替换）。

### 0.4 G4 做完了（2026-12-14 晚）

**改了什么**

| 文件 | 改动 |
|---|---|
| `src/main.ts` | 新增 `let godTab: 'panel' \| 'shelf'`（会话态；默认值见 §0.4.1 改成 `'panel'`）；`panelInput()` 传 `godTab` + `godShelf: godShelfHtml(godUi())`；`render()` 的 god 分支**删掉整块替换**（`renderGodShelf` / `renderFooterOnly` / star 特判）→ 照常 `renderPanel`；**删掉 `renderGodShelf` / `godShelfSig` / `godDetailSig` / `syncGodSideCounts`**；`repaintSearchPanel` 统一走 `renderPanel`；新增 `case 'god-tab'`；`dock-open` 在上帝模式先切到 `'panel'`；`star-open` 在上帝模式切到 `'panel'`；`getDrawerState` 传 `godTab` |
| `src/ui/panel.ts` | `PanelInput` 加 **`godTab?: 'panel'\|'shelf'`**、**`godShelf?: string`**；`panelContent` 的 cards 改为 `const cards`，上帝模式返回 `[tabRow, ...]`：`godTab==='shelf'` → `[tabRow, god-shelf 卡, footer]`，否则 `[tabRow, ...普通卡片]`；标签页头 `data-act="god-tab" data-tab="panel/|shelf"`；**删掉** `invalidatePanel` / `renderFooterOnly`（只给整块替换用，已无引用） |
| `src/ui/side-drawer.ts` | `getDrawerState` 加 `godTab`；`context` 的 `godMode()` **从无条件短路改成兜底**（winner→star→unit→city→tile→dock→`god`→idle）；`title` 在 `godTab==='shelf'` 时显示「沙盒兵种库」 |
| `src/styles/features.css` | `.god-tabs`（两格横排）、`.god-shelf-tab`（`display: contents`，让货架片段里那几张卡直接成为 `.side` 的 flex 子项） |
| `scripts/smoke-dom.ts` | 新增 `G4：上帝模式侧栏 = 标签页（战场概览 / 兵种货架），右下角三颗按钮恢复可用`（424253） |

**踩到的一个坑（值得记住）**：`panelInput` 现在要 `godShelfHtml(godUi())`，而 `godUi()` 里的 `detail: godDetailHtml()` 又会调 `panelInput()` →
**无限递归**（3 条测试立刻挂：属性卡里没有「生命」）。修法：`panelInput(known?, withoutGodShelf?)`，
`godDetailHtml()` 传 `withoutGodShelf=true`（属性卡不需要货架）打破回路。

**验收**：`tsc` 干净；`test:rules` 1273 绿；`test:ui` **423 + 10** 绿（+1 G4 用例）；`build` 过。

**下一步**：G5 —— 棋盘点击路径统一（删 `if (godMode) { … }` 旁路）。

#### 0.4.1 G4 收尾（2026-12-14 20:36 用户反馈）

> "现在战场概览和兵种货架有重合的功能，战场概览是正常的战役模式ui，没有问题，
> 但是兵种货架里面却还有旧ui，理论上应该只有兵种货架功能。"

**货架页 = 只有兵种货架**：

| 旧 UI（从货架里拿掉） | 现在在哪 |
|---|---|
| 「手上这支兵」（属性卡 / `ui.detail`） | 战场概览的 `card-detail`（普通面板本来就画） |
| 「战报」（`godLogHtml`） | 战场概览的 `card-log`（普通面板本来就画） |
| 「场上」（兵数 · 城数 + 撤走部队） | 拆成 `godFieldHtml(ui)` → 放进**战场概览**（`PanelInput.godField`，`card key 'god-field'`，插在 detail 前面） |

**默认页改成「战场概览」**（`godTab` 初始值 `'shelf' → 'panel'`）：上帝模式 = 普通战役
模式 + 能力，进去先看到正常面板（属性卡/战报/席位）；要摆兵点「兵种货架」页签。

**删掉的死代码**：`godLogHtml` / `LOG_ROWS`、`godDetailHtml`、`GodUi.detail` 字段、
`panelInput` 的 `withoutGodShelf` 参数（递归的根没了：`godUi()` 不再回调 `panelInput`）。

**测试调整**：`上帝模式开局` / `选兵种→点棋盘就落子` / `手上捏着笔刷` / `货架搜索` /
`快捷模式搜索框` 都先点 `[data-act="god-tab"][data-tab="shelf"]`；G4 用例补充
"货架页不再有 card-log / god-clear / 属性卡" 与 "战场概览有「场上」" 的断言。

**验收**：`tsc` 干净；`test:rules` 1273 绿；`test:ui` 423 + 10 绿；`build` 过。

### 0.5 G5 做完了（2026-12-14 晚）

**统一后的棋盘点击（`onBoardClick`，排在「非地球分支」之前）**：

| 条件 | 行为 |
|---|---|
| 上帝模式 + **有笔刷**（兵种/城/地形/橡皮） | `onGodClick` → **落子 / 刷地形**（哪张图都一样） |
| 上帝模式 + **空手** | 落到**普通路径**（选中 / 走子 / 开火 / 强制移动），地球/月球同一套；前面挡 `godRunning`/`godPassing`、`!godMyTurn()`、清 `godResult` |

**删掉**：`godInControl()`（`godPlay !== null && !godRunning && godBrush.kind === 'none'`，把"有没有笔刷"和"能不能操控"揉在一个布尔里）；
`onGodClick` 里"空手探测"那段（toast 单位/城/地形）——G4 后属性卡/地形卡在「战场概览」，走普通路径就行。
`brush-paint` class 的条件也简化成 `godMode && !replay && brush !== 'none'`；`godStrokeBegin` 的 `if (godInControl()) return false` 是死代码，删。

**顺带修掉**：
- G1 残留——**月球（非地球）上帝模式走不了**：非地球分支只认 `owner === me()`，上帝模式 `me()=null`。
  新增 `commandsSide(owner)`（`spectating() ? owner === state.current : owner === me()`），
  `refreshSelection` 非地球分支 + `onBoardClick` 非地球 MOVE 分支改用它（口径同地球的 spectating 分支）。
- **月球（非地球）上帝模式落不了子**（G5 测试才撞见）：非地球分支排在 god 块前面，把点击接走了（只弹一句地形名）。
  把 god 块挪到非地球分支**之前** → 有笔刷先落子，空手才走普通路径。

**新增 UI 测试**：`G5：上帝模式走普通点击路径（空手选中/走子，有笔刷落子），月球图上也能走`（424254：
`bl-add` 切月球 → 有笔刷点月球格落子 → 空手点兵选中&&有可达格 → 点可达格走子 → 空手点空地选地形）。

**验收**：`tsc` 干净；`test:rules` 1273 绿；`test:ui` **424** + 10 绿；`build` 过。

### 0.6 侧栏宽度/高度抖动修复（2026-12-14 21:07 用户实测反馈）

> "右侧容纳了战场概览和沙盒兵种库的卡片的宽度会自己变化，貌似和点了什么按钮有关……
> 宽度时而宽时而窄，并且长度有些问题，有时候太长了顶到右下角'结束回合'所在的卡片的后面了。"

**两个原因**（`overrides.css` 桌面块 `@media (min-width:921px)`）：

1. **宽度**：侧栏宽度按 `data-context` 分档：god 368 / dock 348 / unit·star 336 / city 376 / tile 300。
   G4 以后上帝模式的 context 会跟着点兵/点城/点 dock 变 → **每点一样宽就跳一次**（还带 0.18s 过渡）。
   修：`updateDrawer` 在上帝模式（且非复盘）给 `#side-drawer` 打 `data-god='true'`；
   CSS `.side-drawer[data-god='true']:not([data-context='idle']) { width: 368px; }`（优先级 0,3,0 压过 context 的 0,2,0）
   → 上帝模式不管什么 context 都是 368。
2. **高度**：`.side-drawer:not([data-context='idle'])` 的 `max-height: calc(100dvh - chrome - 96)` →
   底边落在 `100dvh - 84`；而右下角「结束回合」浮卡 `#footer-main` **实测 112 高 + bottom 16**（顶边 `100dvh - 128`）
   → 侧栏内容一长就钻到那张卡后面。96 是 12-05 把 dock 三按钮并进 footer 之前的数。
   修：改成 `- 152px`（Edge headless 实测 1440×900：chrome=108，侧栏顶 120、footer 顶 772，底边 760 → 留 12px 间隙）。

**验证**（Edge headless + CDP 实测 1440×900）：god/shelf/unit/dock/tile/city 各 context 宽都 368；底边 760，footer 顶 772。

**新增断言**：G4 用例里 `#side-drawer` `data-god === 'true'`。

**验收**：`test:css` 过；`tsc` 干净；`test:rules` 1273 绿；`test:ui` 424+10 绿；`build` 过。

### 0.7 G6 做完了（2026-12-14 晚，按 19:51 口径 = 不是开关）

**用户 19:51 定的口径**（盖过步骤表里"改为读开关"那行）：上帝模式**没有"对面"**；
「让 AI 走一回合 / 打到全灭」是**动作**（`runGodFight` + `godRunning` 会话态），不是配置字段。
所以 G6 不做 `config.god.*` 开关，只做「写清规则 + 补一个漏掉的守卫」：

| 入口 | 行为 |
|---|---|
| 右下角「结束回合」`END_TURN`（默认 `godPlay === 'both'`） | **就是普通 END_TURN**：`applyAction` 翻方 + turn+1；`godAfterTurn()` 只收尾 → 冒一句「轮到 X，接着走」。不叫 AI、不弹交接遮罩 |
| `godPlay === 'me'`（一步一交） | 翻方后由 `godAfterTurn()` 让 AI 补对面那一个回合再停下（这条档位现在 UI 已撤 chip，保留逻辑） |
| 「交给 AI · 一回合」/「接管 · 打到全灭」 | 动作：`runGodFight('round'|'dead')` → `godRunning` 会话态，不写进配置 |

**修的缺口**（`dispatch`）：`aiBusy()` 只看 `isAiSide(state.current)` → 上帝模式两边都不是 AI 席位 → 永远 false；
于是 AI 正在打（`godRunning`/`godPassing`）时点「结束回合」能插进去把回合翻掉。
→ `dispatch` 在 `aiBusy()` 守卫后面加：

```ts
if (godMode() && (godRunning || godPassing)) {
  toast(godRunning ? 'AI 正在打，先按「停止」' : '对面那一边在走，等它走完');
  return false;
}
```
（`runAiTurn` 内部走 `applyAction` 不走 `dispatch`，不会误伤。）

**新增 UI 测试**：`G6：上帝模式「结束回合」= 普通 END_TURN；AI 正在打时不能被插一脚`（424256）。

**验收**：`tsc` 干净；`test:rules` 1273 绿；`test:ui` **425** + 10 绿；`build` 过。

### 0.8 G7 做完了（2026-12-14 晚）

**`config.god.fogView`**（G2 就有的字段，G3 只让 `setup.ts`/`canSeeTileOn` 读它）现在真正接通了：

| 取值 | 含义 |
|---|---|
| `'off'`（默认） | 关雾看全图（上帝模式一直以来的样子） |
| `'A'` / `'B'` …（任一席位） | **以那一方的视野看**：雾照常算，只看得见那一方看得见的格子 |

**改了什么（`main.ts`）**

- `godFogSeat(s)`（新）：`config.god.fogView` 对应的席位（`'off'`/非上帝 → null）。
- **`spectating(s)` 不再写死 `godMode → true`**：上帝模式返回 `godFogOff(s)`（= fogView === 'off'）。
- **`noSeat()`（新）**：`godMode() || spectating()` —— "有没有我的一方"。`commandsSide` 与 `refreshSelection`
  的 `spectating()` 分支改用它（fogView 选了某一方后 `spectating()` 为 false，但"两边都不是我、能动的是
  当前行动方"仍然成立——不改这两处，G5 的走子会断）。
- `viewNow()`：`viewer = godFogSeat() ?? me() ?? state.current`（看某一方的雾时 viewer 换成那一方）；
  `reveal` 本来就含 `spectating()`，跟着变 false → `playerView` 按视野裁。标题页预览 `viewer` 同理。
- `setGodFogView(next)`（新）：改 `config.god.fogView` 并同步 `state.fog`（渲染层判 `.tile.out` 看 `state.fog`）、
  作废 `cachedView`、清选中、存档、重绘。`case 'god-fog'`（`data-fog="off"|席位`）。
- `godUi()` 加 `fogView`；`renderGodBar` 的签名加 fogView（换档 chip 高亮要重画）。

**UI（`god-panel.ts`）**：工具栏「阵营」下面多一组 **「视野」**：`全图` / 各席位（按 `seatsOf` 列全，六席局也有）。
`GodUi` 加 `fogView: 'off' | PlayerId`。

**新增 UI 测试**：`G7：上帝模式「看谁的视野」——全图 / 以某一方的视野看（雾照常算）`（424257）：
默认全图（无 `.tile.out`、两边兵都在）→ 选红方（fogView='A'、fog=true、出现 `.tile.out`、只看得到 A 的兵）→
选蓝方（反过来）→ 选回全图（恢复）。

**验收**：`test:css` 过；`tsc` 干净；`test:rules` 1273 绿；`test:ui` **426** + 10 绿；`build` 过。

### 0.9 G8 做完了（2026-12-14 晚）—— 收尾，G1~G8 全部完成

- **迁移**：G2 已写好 `fillGodAbilities` + v12→v13（`save-migrate.ts`）与规则层测试；这一步补的是**界面层的冒烟**。
- **新增 UI 冒烟测试**：`G8：老上帝模式存档（v12、godMode:true 但没有 config.god）读进来仍是上帝模式`（424258）——
  走完整读档入口（`?loadSave=1` → 解码 → 迁移 → 启动）：工具栏仍是「上帝模式」、侧栏两个标签页还在、
  视野三选在、`fogView` 默认 `'off'` → 全图（无 `.tile.out`）；落盘里 `version === CURRENT_VERSION`、
  `config.god` 补出默认组（`place:true` / `freeMount:true` / `fogView:'off'`）。
- **`docs/ROADMAP.md`**：顶部专项文档列表加入本文档；第一节进度表加 「**I. 上帝模式重构** ✅ 做完了（G1~G8）」；
  「已收尾」表加一行（2026-12-14）。
- **验收**：`test:css` / `tsc` / `test:rules` 1273 / `test:ui` **427** + 10 / `build` 全过。

**G1~G8 状态一览**：G1 `me()` 返回 null · G2 `config.god` 开关表（v12→v13）· G3 核心豁免改读开关 ·
G4 侧栏 = 标签页 + 收尾（默认战场概览；货架只放货架）· G5 棋盘点击统一 · G6 结束回合 = 普通 END_TURN ·
G7 看雾 `fogView` · G8 迁移 + 收尾。

> 2026-12-14 21:36 用户：**这不是最后一步**——实机测试里想到一些别的 UI 改动，做完 G8 再说。

### 0.10 实机 UI 整理（一）：侧栏第三页「世界修改」（2026-12-14 22:54 用户）

> "上帝模式上面的面板还是太多东西了，我准备整理这里，……在右侧卡片里面的
> 战场概览、兵种货架之外加一个标签页「世界修改」，把那些地形修改的东西全部丢这里，
> 还有什么修改纬度之类的东西也丢这里。"

**上帝模式工具栏** 去掉两样（都是"偶尔才用一次"的）：

| 原来在工具栏 | 现在 |
|---|---|
| 「笔刷」组里的地形下拉菜单（`god-terrain-toggle` + `.god-menu` 浮层） | 侧栏「世界修改」页 · 「地形」卡：11 种地形 chip 网格（`god-terrain`） |
| 「更多」折叠区里的「测试」组（纬度 换一条/赤道/N30/N60、手数 ±10/±1） | 侧栏「世界修改」页 · 「纬度 · 手数」卡 |

工具栏「笔刷」组在有地形笔刷时留一颗 **`地形：森林`** 指示 chip（`data-act="god-tab" data-tab="world"`）——
点它跳回世界修改页换地形。`godTerrainMenuOpen` / `god-terrain-toggle` / 菜单自动收起 / `.god-menu*` CSS 全删。

**改动**：`god-panel.ts` 新 `godWorldHtml(ui)`；`panel.ts` 三颗标签页 + `PanelInput.godWorld`；`main.ts` `godTab` 加 `'world'`；
`side-drawer.ts` 标题「世界修改」；`features.css` `.god-tabs` 三列 + `.god-world-tab` + `.god-world-terrains` 网格。

**测试**：新增「世界修改页：地形笔刷 + 纬度/手数都在侧栏第三页；工具栏里不再有它们」（424259）；拖动/框选/G4/G8 用例跟着改。

**验收**：`tsc` / `test:css` / `test:rules` 1273 / `test:ui` **428** + 10 / `build` 过；Edge 无头截图确认三标签一行、地形网格正常。

### 0.11 实机 UI 整理（二）：阵营 / 城市 / 橡皮挪进「兵种货架」页（2026-12-14 23:08 用户）

> "如果我要摆兵种，一般来说也会用上上面那个上帝模式面板里面的选择阵营、城市、
> 橡皮这 3 个功能，所以这 3 个功能应该塞到兵种货架里面，排列在选兵种之前。"

- `godBarHtml`：去掉「阵营」组与「城市」「橡皮」chip —— 工具栏「笔刷」组只剩 `操控/查看` + 地形指示 chip。
- `godShelfHtml`：在 `packRow / eraChipRow / godSearchBox`（选兵种）**之前**插入两行：
  「阵营」（sideChips）+「笔刷」（城市 / 橡皮）。
- 用户改的文案（同一批提）：世界修改页「地形」卡里的那句 hint 删掉。
- 未跟踪的 `修真美术.miora` 是临时文件，删掉。
- 测试：新增「兵种货架页：阵营 / 城市 / 橡皮摆在选兵种之前；工具栏里不再有它们」（424261）；
  「沙盒里重绘不该把侧栏的滚动甩回顶端」先切货架页（`god-side` 在那儿）再切回。
- 验收：`tsc` / `test:css` / `test:rules` 1273 / `test:ui` **429** + 10 / `build` 过。

### 0.12 实机 UI 整理（三）：城市时代挪进货架；「更多」改平铺（2026-12-14 23:20 用户）

1. **点「城市」时工具栏弹出的「xx时代」也挪进货架**。货架从上到下：
   `阵营`（按钮）/ `城市`（点中后紧跟 xx 时代按钮）/ `橡皮`（按钮）/ 兵种筛选 / 兵种列表。
   那行「笔刷」标签不要了。工具栏里不再有 `eraChips`。
2. **工具栏「更多」折叠区撤掉，直接平铺**（里面只剩 速度 / 接管全灭 / 撤回 / 上传）：
   `交给 AI · 一回合 / 接管 · 打到全灭 / 撤回 / 上传这张图` 一行 + `速度` 一行。
   删 `godMoreOpen` / `god-more-toggle` / `GodUi.moreOpen` / `godSig` 项 / `.god-more*` CSS。

**测试**：折叠相关的 5 处断言改成平铺直出；货架测试扩展（无「笔刷」标签；点城市 → 时代按钮**在货架里**、不在工具栏）。
**验收**：`tsc` / `test:css` / `test:rules` 1273 / `test:ui` 429 + 10 / `build` 过；Edge 截图确认。

### 0.13 实机 UI 整理（四）：货架三行文字标题、时代常显、分割线（2026-12-14 23:37 用户）

- 「城市」从按钮变成**文字标题**（和「阵营」一样）；后面的「xx时代」按钮**一直显示**、省掉"时代"
  二字（`ERAS[].short`：青铜 / 铁器 / 火药 / 蒸汽 / 机械化）；**点一个时代 = 直接拿「城市」笔刷 + 设时代**
  （两步并一步，`god-city-era` 里补 `godBrush = { kind: 'city' }`）。
- 「橡皮」那行最前面写文字「清除」，后面放「橡皮」按钮 → 三行对齐：`阵营 / 城市 / 清除`。
- 下面「兵种筛选」（按包 / 按时代）和这三行之间加**分割线**（`.god-shelf-brushes` 的 `border-bottom`），
  免得两组时代按钮混在一起。
- CSS：`.god-shelf-brushes .god-group { flex-wrap: nowrap }` + `.chip-row { flex: 1 1 auto; min-width: 0 }`
  让 chip 在行内折（否则标题单独一行）；窄屏保留货架的三行标题（那条 `.god-label{display:none}` 不适用于这里）。

**测试**：货架测试重写（三行标题是文字不是按钮；时代常显、无"时代"二字；点时代 → 城市笔刷 + 可放城橙格）；
「换城市笔刷」用例改点时代按钮。**验收**：`tsc` / `test:css` / `test:rules` 1273 / `test:ui` 429 + 10 / `build` 过。

### 0.14 实机 UI 整理（五）：上帝模式顶栏补「撤回」（B 方案，2026-12-14 23:59 用户）

**查出的问题**：战役模式的「撤回」在顶栏 `#battle-status` 战斗状态条里（`battle-undo`）；
上帝模式看不到它，因为 `showBattleStatus()` 里写了 `!godMode()` → `statusPlayer = null` →
`updateBattleStatus(me === null)` 把整条 `#battle-status` 隐藏（`delete undo.dataset.act` + `disabled`）。
这是 11-21 同步 v0.9.110 时留下的（§2.3 「合并项」）。另外 G1 之后 `me()` 返回 null，就算去掉
`!godMode()` 也会被 `me === null` 那一层藏掉。

**用户选 B**：状态条继续藏（上帝模式没有「我方」，金币/可动/每回合没意义），
**只把「撤回」这颗单独拿出来放顶栏**：

- `panel.ts`：`topbarShell` 的 `topbar-actions` 末尾加 `data-ref="topbar-undo"`（默认 `hidden`，
  `data-act="undo"`，和工具栏那颗同一个动作）；`TopbarState` 加 `canUndo?: boolean`；
  `updateTopbar` 签名带 `canUndo`；`god === true` 时显示、`!canUndo` 时 `disabled`。
- `main.ts`：`updateTopbar` 传 `canUndo = godMode && undoStack.length > 0 && !winner && !godRunning && !godPassing`。
- 实测位置：和战役模式 `battle-undo` 一模一样（l=1361, w=65）——顶栏最右。
- 上帝模式里完整的三颗撤回：顶栏 `topbar-undo`、工具栏「撤回」、战场概览「对局与阵营」里的「撤回一步」。

**测试**：新增「上帝模式顶栏有「撤回」（battle-status 仍藏）；战役模式由状态条的 battle-undo 负责」（424262）。
**验收**：`tsc` / `test:css` / `test:rules` 1273 / `test:ui` **430** + 10 / `build` 过；Edge 截图确认。

### 0.15 合并 + 收尾（2026-12-15 00:25）

- 本分支 `liuks-branch` 并入 **The-Age-of-Cultivation**（修真线，41 个 origin/main 没有的提交）和
  **origin/main v0.9.189**（两道 merge：`01520f09` origin/main、`d8d199c0` TAC）。
- 冲突处理要点：`main.ts` 的 `setGodFogView`（G7）与 `pickedCultivatorRank`（TAC）都保留；G4 删掉的
  `godDetailSig` / `syncGodSideCounts` / `renderGodShelf` 仍删；`god-rank` 里残留的 `godShelfSig` 清掉；
  `syncModeCoach` 的 me 用 `me() ?? state.current`；`panel.ts` 补回 `invalidatePanel`（TAC 侧在用）；
  `god-panel.ts` 的 GodUi 字段并集（fogView / latitude / pickedRank），工具栏用我们的布局 + 保留 TAC 的 `rankRow`；
  `angled-board.ts` 两边都留（sameArrowMap / stackRank 等）；
  `angled-units-air-parts.ts` 循环变量 `s` → `stn`（lint:boards 把 `s` 当 GameState 误报 `state.w`）。
- 文档整理：ROADMAP 的存档版本号 → v13；MEMORY.md 加了本节指针；`public/manual*.html` 重新生成。
- **`npm run ci` 全绿**（tsc / lint:boards / test:rules 1321 / test:ai-optimization / test:ui 479+10 / test:rogue 36 / manual / build）。

---

## 1. 目标态（一句话）

```
上帝模式 = 普通战役模式
        + 一组能力开关（摆兵摆城 / 刷地形 / 无胜负 / 无雾 / 装拆免费 / 看谁家的雾 / 改纬度手数 / 替 AI 走）
        + 侧栏多一个「兵种货架」标签页
```

普通模式里有的东西（面板、属性卡、战报、结束回合、三颗 dock 按钮、选中走子）
**一个字都不写第二份**。上帝模式只是在它们旁边多挂了几样能力。

---

## 2. 现状盘点：75 处 `godMode` 的归属

数据来自 2026-12-14 19:15 的 `grep -rn godMode src/ --include="*.ts"`（75 处，17 个文件）。
下面**每一处都要归到三类之一**：

- **能力项**：变成一个开关（G2 开出来的）
- **合并项**：两套实现必须合并成一套（普通路径优先）
- **保留项**：模式级语义，本来就该是上帝模式独有

### 2.1 核心规则层（rules.ts，7 处）—— 全部是能力项

| 行 | 现在做的事 | 归属 |
|---|---|---|
| 982 `isEliminated` | 上帝模式永不判出局 | **保留项**（读 `godMode`；用户 19:51：模式定义，不是开关） |
| 4650 `checkWinner` | 上帝模式不判胜 | **保留项**（读 `godMode`） |
| 6281 `doMount` | 装模块免费 | **能力项 `godFreeMount`** |
| 6285 `doUnmount` | 拆模块免费 | **能力项 `godFreeMount`** |
| 8871 `retireLostSeat` | 不撤兵 | **保留项**（读 `godMode`） |
| 9405 `canSeeTile` 的扩展层 | 上帝模式跳过扩展 `extraVision` 钩子（因为 `query.ts:366` 已经直接返回 true，走不到这里；这个 `return false` 是"别问扩展了"） | **能力项 `godSeeSide`**（"全图"时连扩展视野都不用问；G7 落地时和 `query.ts:366` 一起改） |

### 2.2 核心其它层

| 文件:行 | 现在做的事 | 归属 |
|---|---|---|
| `query.ts:366` `canSeeTileOn` | 上帝模式全可见 | **能力项 `godSeeSide`**（"全图"就是它的一个取值） |
| `armor.ts:847` | 上帝模式装甲一律在线 | **能力项 `godFreeMount`**（或单列 `godNoPower`；先归到它） |
| `setup.ts:903` / `966` | 开局把 `godMode` 写进 config、把 `fog` 关掉 | **合并项**：`fog` 不再由 `godMode` 决定（`godNoFog` 开关决定） |
| `ai.ts:2356` / `ai-v3.ts:4618` | AI 打分在上帝模式走另一条（基本档） | **合并项**：AI 打分不应认"模式"，应认"当前是不是在替上帝模式走"这个调用上下文 |
| `ai.ts:7098` / `ai-v3.ts:10066` | 同上 | 同上 |
| `types.ts:1691` | `godMode?: boolean` 定义 | **保留项**（模式门面），但语义收窄成"以开关模式开局" |

### 2.3 界面层 main.ts（32 处）

| 行 | 现在做的事 | 归属 |
|---|---|---|
| 1056 `spectating` | 上帝模式 = 全图视角 | **能力项 `godSeeSide`**（value: `'all'`） |
| 1126 `me()` | **返回 `state.current`** | **合并项（G1 的核心）**：返回 `null`（"两边都不是我"） |
| 1180 `showBattleStatus` | 上帝模式不画战斗状态条 | **合并项**：不该按模式关，按"有没有我方"关 |
| 1547 / 1583 | 战斗预览 / 可读态 在上帝模式关掉 | **合并项**：同上，按"有没有我方"判 |
| 1721 / 1728 / 1741 | 笔刷手势 / 强制横幅 / 上帝分支渲染 | **合并项**：渲染分支（G4）要拆 |
| 1807 | `god:` 顶栏字段 | **保留项**（顶栏显示"上帝模式 · 全图"） |
| 2378 | `devAdd` 只给上帝模式 | **保留项**（开发用） |
| 2441 | 星图在上帝模式可建 | **保留项** |
| 2693 | 摆城时点亮橙格 | **保留项**（摆城能力的视觉反馈） |
| 3363 `showCombatPreview` | 上帝模式不弹战斗预览 | **合并项** |
| 3503 | 上帝模式不走"确认开战" | **合并项**（上帝模式本来就没有"我的战斗"） |
| 3604 `END_TURN` 后 `godAfterTurn` | 结束回合后替对面走 AI | **保留项**，但改成读开关（G6） |
| 4070 棋盘点击 | 整块旁路 | **合并项（G5）** |
| 4453 `selectCamp` | 上帝模式点军营不选生产 | **合并项**：G1 之后 `me()` 为 null 自然走到"普通选中" |
| 5149 顶栏托管开关 | 上帝模式点了弹 toast | **保留项**（提示改用工具栏按钮） |
| 8672 `godMode()` 本身 | `config.godMode === true` | **保留项** |
| 8793–8869 `godUi/godPickedSig/godDetailHtml/renderGodBar/godDetailSig/syncGodSideCounts` | 上帝模式的 UI 助手 | **合并项**：G4 之后大半要删，属性卡回归普通面板 |
| 9075 `godStrokeBegin` | 拖动绘制的门槛 | **合并项**（G5） |
| 9233/9291 `godAfterTurn/runGodFight` 入口 | AI 代打 | **保留项** |
| 9880 快捷模式空格 | `godQuick` | **保留项**（已搬设置） |
| 9953 全屏快捷键 | 上帝模式不响应 | **合并项** |
| 10346 设置传参 | `godMode` 给设置面板 | **保留项**（已在用） |

### 2.4 界面层 side-drawer（4 处）—— 全部是合并项（G4 直接落点）

| 行 | 现在做的事 | 归属 |
|---|---|---|
| 162 `title` | 上帝模式叫「沙盒兵种库」 | **合并项**：标题应跟当前标签页（"战场概览" / "兵种货架"）走 |
| 165 `context` | **`godMode() ? 'god'` 短路**，所以 `desktopDockOpen` 永远轮不到 | **合并项**：**这就是右下角三颗按钮不生效的根因**（见 §5） |
| 25 / 34 | 依赖注入里 `godMode: () => boolean` | 保留（G4 之后不再影响 context 短路） |

### 2.5 界面层 setup-panel（13 处）—— 保留项

开局面板里选角色（亲自指挥 / 指挥官 / 上帝模式）的 chip。G2 之后可以顺带把
"上帝模式"拆成"上帝模式 + 勾一堆能力"，但**不是必须的**（后做）。

### 2.6 其它

`settings.ts` 3 处（快捷模式，已落位）、`match-report-flow.ts:121`（上帝模式不弹结算卡，**保留项**）、
`report.ts:280`（报告里记 `godMode`，**保留项**）、`level.ts:3499` / `tutorial-basics-run.ts:34`
（关卡/教程里写死 `godMode:false`，**保留项**）、`board-rotation.ts:182`（注释，已无代码）。

---

## 3. 目标数据形状：`config.god`

在 `MatchConfig` 加一个可选对象（和 `godMode?: boolean` 并存，`godMode` 收窄为门面）：

```ts
/** 上帝模式的各项能力开关。2026-12-14 起从 `godMode` 一个布尔里拆出来。 */
export interface GodAbilities {
  /** 摆兵/摆城/刷地形/橡皮（＝原来的沙盒笔刷） */
  place?: boolean;
  /** 装/拆装甲免费、装甲不断电（＝原来 doMount/doUnmount/armor.ts 的豁免） */
  freeMount?: boolean;
  /**
   * 看雾：`'off'` = 关雾看全图；`'A'`/`'B'`… = 以某一方的视野看（雾照常算）；
   * 缺省 = 跟随普通模式的雾设置
   */
  fogView?: 'off' | PlayerId;
  /** 改纬度/手数/换种子（测试旋钮） */
  knob?: boolean;
}
```

**哪些东西不在这里**（用户 2026-12-14 19:51 指出）：

- **不判胜负 / 不判出局 / 不撤兵** → 这是上帝模式的定义，不是可选能力。关掉了那就不是上帝模式了。
  `checkWinner` / `isEliminated` / `retireLostSeat` 读 `godMode` 本身。
- **「让 AI 走一回合」/「让 AI 打到全灭」** → 上帝模式**没有"对面"**（两边都是上帝），
  这是**一次性动作**（工具栏按钮 + 会话态 `godPlay` / `godRunning`），不是配置字段。

**注意**：`godMode: true` 仍然存在，含义收窄为"这局是上帝模式"的门面；
`god` 对象存在时以它为准（缺字段走老行为，见 §4）。

**命名对照**：§2 表里的语义名 → 实际字段：`godFreeMount` → `freeMount`，
`godSeeSide` / `godNoFog` → `fogView`（"关雾"和"看哪一方"合并），`godPlace` → `place`，
`godKnob` → `knob`。**`godNoWin` 不进开关**（读 `godMode`）。

**`me()` 的新语义**（G1）：

```ts
function me(): PlayerId | null {
  if (godMode()) return null;         // 两边都不是我
  if (watching()) return 'A';          // 观战位：没有"我的一方"（保持原样）
  ...
}
```

**这会把所有 `me() === x` 的地方炸一遍**——这正是 G1 的工作量所在：
它们要改成"我有没有这一方"（`null` 就跳过"我的"这类判断），或者改读显式参数。

---

## 4. 存档迁移

`docs/SAVE-COMPAT.md` 的规矩：**只改 `src/core/save-migrate.ts`**。

旧档是 `config.godMode === true`，新档是 `config.god = {...}`。迁移只做一件事：

```
godMode:true 且没有 config.god  →  config.god = { place:true, freeMount:true, fogView:'off', knob:true }
```

这样**老档读进来 = 现在的行为**，一个字段都不用自己认。

`GameState.version` **+1**（12 → 13）：按 SAVE-COMPAT 的规矩"形状变了才 +1"——
`config.god` 是新字段（形状变了），和 M9 加 `writtenBy` 同一个道理。
（原稿写"版本不变"是错的，G2 落地时按实际 +1。）

⚠️ 这条必须在 G2 落地**同时**写，不然老档的 `godMode` 读进来会变成"只有门面、没有能力"。

---

## 5. 为什么"右下角三颗按钮不生效"是这次重构的直接证据

> 2026-12-14 19:00 查到（`docs` 里这一条同时是 G4 的验收用例）。

点「阵营/战报/说明」→ `openDesktopDock` 设 `desktopDockOpen = true` → `render()`。
但 `side-drawer.ts:165` 的 `context` 判定把 `godMode()` 排在 `desktopDockOpen` 前面：

```ts
const context = state.winner ? 'winner'
  : godMode() ? 'god'                    // ← 永远在这里短路
  : ... : desktopDockOpen ? 'dock' : 'idle';
```

而且上帝模式下 `renderGodShelf()` 用 `sideEl.innerHTML = godShelfHtml(...)` **整块替换了侧栏**，
普通面板的卡片（`[data-panel-fold="match"]` 等）根本不在 DOM 里，`openDesktopDock`
里那几句 `sideEl.querySelector(...)` 全部落空。

**G4 做完后**：侧栏不再被整块替换，普通面板的卡片回到 DOM 里，
`context` 不再被 `godMode()` 短路 → 三颗按钮自然恢复。**不需要**给它们单独写上帝模式分支。

---

## 6. 分步：每一步动什么文件（施工顺序）

### G1 — `me()` 返回 null

- 改：`src/main.ts:1126` `me()` 的 godMode 分支 → `return null`
- 改：所有 `me()` 的调用点里"把我当成一方"的（`unitsOf(state, me)`、`u.owner === me()`、
  `state.players[me()]`）加 `me() !== null` 守卫或换 `currentSeat()` / `ownerSeat()`
- **调用点实测 72 处**（`grep -rn "\bme()" src/main.ts`，2026-12-14）→ 先列清单，按
  "会不会给 `state.players[null]` 下标 / 把 null 当 PlayerId 用" 分成**高危**与**可留**两批改；
- 验收：`test:rules` 1271 绿；`test:ui` 绿。

### G2 — `config.god` 开关

- 改：`src/core/types.ts` 加 `GodAbilities`；`MatchConfig.god?: GodAbilities`
- 改：`setup.ts` 建局时按 `godMode` 填默认 `god`
- 改：`save-migrate.ts` 加一级（老档 `godMode:true` → 默认 `god`）
- 验收：`godMode:true` 的旧档读进来 `config.god` 字段齐全。

### G3 — 核心豁免搬进开关

- 改：`rules.ts`（`doMount` 6281 / `doUnmount` 6285 → `freeMount`；`canSeeTile` 9405 → `fogView`）、`query.ts:366` → `fogView`、`armor.ts:847` → `freeMount`
- **不判胜负那 3 处（`isEliminated` 982 / `checkWinner` 4650 / `retireLostSeat` 8871）仍读 `godMode`**——
  用户 19:51：那是上帝模式的定义，不是开关
- 验收：`test:rules` 1272 绿。

### G4 — 侧栏 = 普通面板 + 货架标签页

- 改：`main.ts:1741-1771` `render()` 的 god 分支 → 删掉"整块替换"，侧栏照常 `renderPanel`，
  货架改成 `renderPanel` 里的一个标签页卡（`data-tab`）
- 改：`god-panel.ts`：`godShelfHtml` 改成"货架内容"（不再带整块 `sideEl` 的卡片）
- 改：`side-drawer.ts:165` `context` 不再短路
- 验收：上帝模式下点右下角三颗按钮能展开对应面板；货架是一个标签页可切。

### G5 — 棋盘点击统一

- 改：`main.ts:4070` 删掉 `if (godMode) { ... }` 旁路
- 统一：`有笔刷 → 落子/刷地形`（收窄 `onGodClick`），`空手 → 普通选中/走子`
- 验收：`test:ui` 里上帝模式的走子/落子用例。

### G6 — 结束回合 + AI 代打

- **不是开关**（用户 19:51）：上帝模式没有"对面"。`if (godMode) godAfterTurn()` 是
  会话态 `godPlay`（`'me'`/`'both'`）+ AI 代打动作（`godAfterTurn` / `runGodFight`），保持原样。
- 这一项实际只剩：**`god.play === 'both'` 时 END_TURN = 普通翻方**（现状即如此）；`'me'` 时才叫 AI。

### G7 — 看雾

- 改：`spectating()` / `fog` / `canSeeTile` / `canSeeTileOn` 改读 `god?.fogView`
- 加 UI：工具栏"看谁的视野"三选（全图 / 红 / 蓝）
- 验收：开雾 + 选 A → 只看见 A 的视野。

### G8 — 迁移 + 收尾

- 改：`save-migrate.ts`、`ROADMAP.md`、冒烟测试
- 验收：全绿。

---

## 7. 不做的事（明确划掉）

- **不做"上帝模式再复制一套普通面板"**——侧栏、属性卡、战报、结束回合全部复用。
- **不给 dock 三按钮写上帝模式分支**——G4 做完它们自然恢复（§5）。
- **不删 `onGodClick`**——它的"落子"那一半是新能力，要保留；只是"空手走子"那一半归普通路径。
- **不改 `godBarHtml` 的能力按钮**（交给 AI · 一回合 / 接管 · 打到全灭）——保留，只把
  不改成配置字段（AI 代打是动作）。
- **不在 G1 之前加新能力**——`me()` 的语义是所有能力的地基。

---

## 8. 风险

| 风险 | 说明 | 对策 |
|---|---|---|
| `me()` 返回 null 炸一片 | 调用点 72 处，`state.players[me()]` 会 NPE | G1 单独一步，先 grep 清单分批改；每批 `tsc` + 测试 |
| 老档读进来能力全丢 | 忘了写迁移 | G2 落地**同时**写 `save-migrate.ts`（§4） |
| 两侧逻辑漂移 | 上帝模式和普通模式各维护一份 | 每步的验收都要求"普通路径不改一个字"：改完 `git diff` 里普通路径的 diff 应该为零 |
| 侧栏标签页和 `data-context` 打架 | `god` context 和 `dock` context 抢 | G4 先把 `god` 短路去掉，看测试怎么说 |
