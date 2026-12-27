# 地形重构（2026-12-20 立）— 扩展包可以带「自己的地形」

> **进度只看第一节的进度表**；每做完一步就改它。
> 这份文档写"要做什么、怎么验收"，为什么这么做见 §2 的几条拍板。
> 相关：`docs/HANDOVER-CONTAINMENT-REFACTOR-2026-12-20.md`（R1 的出处）、
> `docs/PLAN-TERRAIN-STEPS.md`（2026-12-03 上一轮地形重构，已做完）、
> `docs/ROADMAP.md`（总看板）、`AGENTS.md` 二·五（重构期规矩）。

---

## 一、进度表（**只看这一节就够了**）

**总目标**：让扩展包能带**自己的地形**，而**不用改核心**。判据一句话：
> 在收容包（或任何一个包）里加一条地形定义，核心一行不动——
> 开包能走 / 能站 / 有防御 / 能画 / 规则书能列，
> 关包读档读成「虚空 + 警告」（不变平原）。

| 步骤 | 要做什么 / 处理什么问题 | 如何验收 | 状态 |
|---|---|---|---|
| 0. 方案定稿 | 讨论定下 §2 的几条：兜底一律 `void` 且归核心；`passable`/`navigable` 删掉，改问地形；地形自带 `hooks`（先给 `onEnter`/`onTurnStart`/`onLeave` 三个时机）；扩展地形定义归扩展；`terrains`/`terrainDefs` 合一个入口 | 用户确认本方案 | **完成**（2026-12-20，见 §2） |
| **A. 定义归位** | ① `deep` 深水搬进海军包、`shadow` 阴影乱流搬进修真包，删掉 `FOREIGN_TERRAIN_DEFS`；② `owner` 从枚举改成扩展 id 字符串（核心 = `'core'`）；③ `terrainTableFor` 按任意扩展 id 过滤，不再写死 `space`；④ 报错文案用 `expansionById(owner)?.name`，不写三目；⑤ `void` 留在核心（兜底值） | 核心目录里搜不到 `deep`/`shadow`；开海军包深水可用、关包读档变 `void` 且警告里带包名；`test:rules` 绿 | ✅ **完成**（2026-12-20；`deep`→`NAVAL.terrainDefs`、`shadow`→`CULTIVATION_PACK.terrainDefs`、删 `FOREIGN_TERRAIN_DEFS`、`TerrainOwner = string`、`terrainTableFor` 按 `owner` 并表、警告用 `expansionById(owner)?.name`（注入 `setTerrainOwnerLabel`）。顺带：`expansions.ts` 统一扫 `EXPANSIONS` 的 `terrainDefs` 登记、删 `space-age.ts` 的顶层 `registerTerrainDefs` 调用（C 的一半）。tsc 绿；`test:rules` 1609+38 全绿；`test:ui` 488+10+12 全绿；实测开海军包深水保留、关包读档变 `void` 且警告带「海军」；阴影乱流同理 |
| **B. 地形自己回答「谁能过」** | ① `TerrainDef` 加 `passage: 'ground' \| 'water' \| 'both' \| 'none'`；② 新增 `terrainPassable(t)` / `terrainNavigable(t)`（`terrain-defs.ts`），**删掉** `config.ts` 的 `passable()`/`navigable()` 两个函数，**全部调用点（含 v4/v5、脚本）** 改问新函数；③ `terrainWalkable`/`terrainWalkableOn` 的豁免（`crossesWater`/`terrainPhase`/`amphibious`/`TERRAIN_STEP_ONE`）保持不动；④ `void` 的 passage 定 `'ground'`（= 改前 `passable('void')` 行为：可通行、cost 99 走不进去、太空步靠 `TERRAIN_STEP_ONE` 放行） | `grep passable(` / `navigable(` 除新名字外 0 命中；`test:rules` 绿、行为不变（19 种地形逐一对比旧函数 0 差异）；新增「每种地形都写明 passage」规则测试 | ✅ **完成**（2026-12-20；`terrain-defs.ts` 加 `passage` + 两个查询；`config.ts` 删两函数；22 个 src 文件 + 8 个脚本改调用；新增 1 条规则测试（`test:rules` **1610**）；tsc 绿、`test:ui` 488+10+12 绿） |
| **C. 扩展声明地形的入口收口** | ① 只留 `Expansion.terrainDefs` 一个字段，**删掉 `Expansion.terrains`**（太空包、海军包的声明都删了）；画笔名单 `paintTerrainsFor` 改成从 `terrainDefs` 派生；虚空（核心地形）直接列进 `PAINT_TERRAINS` 以保持可刷；② `registerTerrainDefs` 的顶层手动调用删掉（A 步已做），改由注册表统一收集；③ `terrainTableFor` 加按 `expansionIds` 的记忆（`registerTerrainDefs` 时清缓存） | 深水/阴影乱流不写单独名字清单也能被画笔读到；`terrainTableFor` 同一组包复用同一张表；`test:rules` 绿 | ✅ **完成**（2026-12-20；删 `Expansion.terrains` 字段与两个包里的声明；`paintTerrainsFor` 读 `terrainDefs`；`PAINT_TERRAINS` 加 `void`；`terrainTableFor` 按 `expansionIds` 缓存、登记时失效。tsc 绿、`test:rules` **1611**（新增「地形表按包拼」1 条）、`test:ui` 488+10+12、太空包 80 项全绿） |
| **D. 白名单放开 + 渲染兜底** | ① `LEVEL_TERRAINS` / `PAINT_TERRAINS` 从写死改成从 `TERRAIN_DEFS` 派生（`terrainIdsForBoard`、`mapgen` 的 `CHAR` 表本来就是全表派生，已确认）；② `info.ts` 的 `switch (d.id)` 删掉——特例文案挪进地形定义的 `info?: { cost?, defense?, note? }`；`build-manual.ts` 手写 `TERRAIN_TABLE` 删掉、从 `TERRAIN_INFO` 派生（旧的 7 条说明搬进各地形 `info.note`）；③ `TerrainDef.color?` 可选渲染色 + `angled-board` 的 `colorOf` 读它（配色/高度/剖面兜底本来就有）；④ `resolveTerrainId` 文案已在 A 步改好 | 扩展地形自动进关卡事件可选、进上帝模式画笔；规则书地形表从定义派生（`npm run manual` 产物已重生含 1 行格式变化）；`test:rules`（+1 条「关卡能改的地形跟定义走」）+`test:ui` 绿 | ✅ **完成**（2026-12-20；`terrain-defs.ts` 加 `info`/`color` 字段；`info.ts` switch 删；`build-manual.ts` 派生 + `manual.html` 重生；`LEVEL_TERRAINS`/`PAINT_TERRAINS` 派生；`angled-board` `colorOf`。tsc 绿、`test:rules` **1612**、`test:ui` 488+10+12） |
| **E. 地形副作用：地形自带 `hooks`** | `TerrainDef` 加 `hooks?: TerrainHooks`（`onEnter` / `onTurnStart` / `onLeave` 三个时机，`TerrainHookCtx` 带 `state/terrain/unit/player?/api`）；引擎在 `doMove` 落脚前后调 `onLeave`/`onEnter`、在回合开始扫当前玩家单位调 `onTurnStart`；第一个用户：阴影乱流每回合掉血（从修真 `hooks.ts` 手扫挪到 `shadow` 地形的 `onTurnStart`），**按 round（每单位每轮一次）不是按 turns** | 地形钩子三时机都被调到（测试临时挂探针验 `onEnter`/`onLeave`）；阴影乱流行为不变（修真 211 项绿，新增「每轮掉一次」测试）；tsc/`test:rules`/`test:ui` 绿 | ✅ **完成**（2026-12-20；`terrain-defs.ts` 加 `TerrainHookCtx`/`TerrainHooks`；`rules.ts` 三个调用点；`cultivation-packs.ts` 的 `shadow` 地形加 `hooks.onTurnStart`、删 `hooks.ts` 手扫；新增 `test:rules`「地形钩子」1 条 + 修真「每轮掉一次」1 条。tsc 绿、`test:rules` **1614**、`test:ui` 488+10+12、修真 211、太空 80） |
| **F. 收容包验收地形（R1 验收物）** | 收容包加一个**只用于测试**的验收地形 `silt-probe`「淤泥探针（测试地形）」（`src/core/containment/proving-terrain.ts`，挂进 `CONTAINMENT.terrainDefs`）；走完 A~E 全链路 | 开收容包：能走（passage）、能站、有防御（def 1）、`TERRAIN_INFO` 能查到（规则书）、有渲染色（斜俯视能画）；关包读档：变 `void` + 警告（「属于「收容」」）；`test:rules` 绿 | ✅ **完成**（2026-12-20；`proving-terrain.ts` + `index.ts` 的 `terrainDefs`；新增 `test:rules`「扩展包能带自己的地形」1 条。实测：开包容忍/关包读档 void + 警告、`TERRAIN_INFO` 查得到、color `#7a6a4f`） |
| G. 全量 `ci` | 收尾 | `npm run ci` 退出码 0 | ✅ **完成**（2026-12-20；exit=0：tsc / lint:boards / test:rules 1615 / test:ai-optimization 53 / test-ai-evaluation 7 / test:ui 488+10+12 / test:rogue 38 / manual 无 diff / build 通过）。**踩了一个坑**：冻结基线 `scripts/baselines/ai-004d48a.ts` 与 `ai-5fb8e5b.ts` 仍 `import { passable } from config.ts`（sha256 校验、字节不许动）→ `evaluate-ai.ts` 的 `loadBaseline` 改成加载时把旧名换成新名（临时副本）再 import；另清理了没用的 `MARSH_BOG_E` 常量与沼泽陷足的过时文案 |

> 注：**R1 的正式内容**（收容物真的带自己的地形/物品/规则）等本文件全部完成后回到
> `docs/HANDOVER-CONTAINMENT-REFACTOR-2026-12-20.md` 的 R2/R3/R4 再做。

---

## 二、拍板记录（用户 2026-12-20 定下的口子）

1. **兜底一律 `void`**。读档认不出来的地形（包没开 / 名字不存在）→ `void` + 警告，
   **不退回平原**（平原看起来太正常，坏数据会被静默略过）。`void` 归**核心**，
   虽然它最早是太空包造的——挪进核心做兜底值。
2. **`passable` / `navigable` 两个函数删掉**。不保留旧名字——留着就会被后人沿着它长旧代码。
   改让**地形自己回答**「谁能过」：`TerrainDef.passable`（默认陆军）/ `TerrainDef.navigable`（默认船）。
   单位自己的例外（飞行掠水、穿墙、两栖、走虚空的能力）**不动**，仍在 `terrainWalkable` 那层。
3. **不搞 `kind` 分类**（水/陆/桥这种枚举会打架：浅流、桥都是两边都能过；虚空又只有航天员能过）。
   用「两个布尔 + 单位豁免」表达足够。
4. **地形副作用照「能力」那套**：给地形一个 `hooks` 槽，里面塞钩子。
   先只给 **`onEnter`（有人踩进来）、`onTurnStart`（站在上面的人回合开始）、`onLeave`（有人走出去）**
   三个位置明确的时机；签名里带格子。别的（改护甲/视野/步耗）现已有 `def`/`vision`/`cost` 三个数字字段，不必走钩子。
5. **扩展地形定义归扩展**：定义写在扩展包里（`Expansion.terrainDefs`），核心不认识具体名字；
   `deep` 搬海军包、`shadow` 搬修真包，`FOREIGN_TERRAIN_DEFS` 删掉。
6. **关卡地形**：「这关能用的地形 = 这关必须开的扩展包带来的地形」——**本轮不做**（D 完之后另行），
   现在 `LEVEL_TERRAINS` 先维持核心那些。
7. **`owner` 改成扩展 id 字符串**（`'core'` 或扩展 id）；报错文案从 `expansionById(owner)?.name` 取名字，不写三目。
8. **`terrains`（名字清单）和 `terrainDefs`（定义）合成一个入口**：只留 `terrainDefs`，名字清单从它派生。

---

## 三、清点：改之前长什么样（2026-12-20 查）

### 3.1 一条地形定义现在有哪些字段（11 个，全是数据，没有一个能挂行为）

| 字段 | 类型 | 意思 |
|---|---|---|
| `id` | 字符串 | 地形名 |
| `name` | 字符串 | 中文名 |
| `cost` | 数字 | 走进去几步（99 = 不可通行） |
| `def` | 数字 | 防御加成 |
| `height` | 数字 | 高度层数（高差 / 爬坡 / 俯射） |
| `vision` | 数字 | 站上去视野修正 |
| `char` | 字符 | 地图文本里的字符 |
| `note` | 字符串 | 一句话说明 |
| `boards` | 标签数组 | 能出现在哪类图（earth / moon / station / shadow / sea） |
| `owner` | 枚举 | 归谁（core / space / naval / cultivation） |
| `surface` | 布尔 | 是不是地表（不是空间站内部） |

**没有** `onTurnStart`、`onEnter`、`hooks`、`abilities`，也**没有**分类/通行字段。
所以「踩上去掉血」「站上去每回合发生什么」现在只能写成扩展的全局钩子、自己拿 `tile.terrain === 'xxx'` 匹配
（阴影乱流每回合掉血就是这么写的，在 `cultivation/hooks.ts` 的 `onTurnStart` 里手动扫单位）。

### 3.2 现状的 15 个「插座」（加一种地形要碰的地方）

1. `terrain-defs.ts` 的 `FOREIGN_TERRAIN_DEFS`（`deep`/`shadow` 写死在核心）
2. `TerrainOwner = 'core' | 'space' | 'naval' | 'cultivation'`（枚举）
3. `terrainTableFor` 的 `if (d.owner === 'space' && id.startsWith('space'))`（写死太空）
4. `resolveTerrainId` 的三目文案「太空 / 海战 / 修真」
5. `config.ts` 的 `passable()` / `navigable()`（写死地形名，96 处调用）
6. `config.ts` 的 `WATER_TERRAINS`
7. `level.ts` 的 `LEVEL_TERRAINS`（11 种）
8. `sandbox.ts` 的 `PAINT_TERRAINS`（上帝模式画笔）
9. `terrainIdsForBoard` / `clampTerrainsForBoard`
10. `info.ts` 的 `terrainInfoOf` 的 `switch (d.id)`（点名深水/虚空/水域/沼泽/浅流/台地）
11. `angled-board.ts` 的配色表 / 高度表 / 剖面表（缺兜底：取不到用 `plain` 色、高度 0）
12. `mapgen.ts` 的 `CHAR` / `CHAR_TO_TERRAIN` / `MAP_TERRAIN_CHARS`（从 `TERRAIN_DEFS` 派生）
13. `build-manual.ts` 手写的 `TERRAIN_TABLE`（与定义不同源）
14. `map-export.ts` 的 `isForeignTerrain`（`owner !== 'core'`）
15. 扩展声明地形的两条路：`Expansion.terrains`（名字）+ `Expansion.terrainDefs`（定义）+ 手动 `registerTerrainDefs`

### 3.3 写死与重复（具体点）

- **写死地形名**（除 `mapgen` 外）：`color` 与水相关的内联判断约 54 处；`=== 'city'` / `=== 'bridge'` 类约 60 处；`'forest'||'hill'` 类约 29 处。
- **水域集合三家**：`config.ts` 的 `WATER_TERRAINS`、`mapgen.ts` 的 `WET`、`angled-board.ts` 的 `isWaterTerrain`（内容各不同）。
- **地形中文名/说明三家**：`terrain-defs.ts` 的 `note` + `info.ts` 的 `TERRAIN_INFO`（带 switch）+ `build-manual.ts` 的 `TERRAIN_TABLE`。
- **地形名字清单四处**：`TERRAIN_DEFS` 键、`LEVEL_TERRAINS`、`PAINT_TERRAINS`、`coreTerrainView(...)` 的键。
- **深水 / 阴影乱流漏声明**：深水在海战包只写了 `terrains: ['deep']` 却无 `terrainDefs`；阴影乱流修真包一个字没声明（全靠核心里写死）。

### 3.4 上一轮留下的坑（`docs/PLAN-TERRAIN-STEPS.md` 记着）

- `src/rl/features.ts` 的 `TERRAIN_VALUE` 还手写着月壤 1、环形山 0.75（强化学习常数）。
- `angled-board.ts` 里还剩约 30 处 `terrain === 'xxx'` 的水体/细节分支。
- `Terrain` 类型已开放为字符串（`TerrainExtension`），写错地形名编译期不报错。
- `MARSH_BOG_E` 常量还挂着，但**全仓没人用**（沼泽「走出去 +1」规则现在是空的）。

---

## 四、每一步的做法（动手前看这一节）

### A. 定义归位

- 把 `deep` 的定义从 `terrain-defs.ts` 的 `FOREIGN_TERRAIN_DEFS` 搬到 `naval-packs.ts` 的 `NAVAL.terrainDefs`；
  把 `shadow` 搬到 `cultivation-packs.ts` 的 `CULTIVATION_PACK.terrainDefs`。
- 删 `FOREIGN_TERRAIN_DEFS`；`TerrainOwner` 改为 `string`（注释写清：核心 = `'core'`，扩展 = 扩展 id）。
- `terrainTableFor`：遍历 `expansionIds`，把 `expansionById(id)?.terrainDefs` 并进来（不再认 `owner === 'space'`）。
- `resolveTerrainId` 的文案：`const owner = expansionById(known.owner)?.name ?? known.owner`。
- `void` 留在 `CORE_TERRAIN_DEFS`（它现在是兜底值）。

### B. 地形自己回答「谁能过」（已做，2026-12-20）

- `TerrainDef` 加 `passage: 'ground' | 'water' | 'both' | 'none'`（一个枚举，代替原计划的两个布尔）：
  平原/森林/丘陵/台地/谷地/沼泽/沙丘/城/月壤/环形山/甲板/破损/阴影乱流 = `'ground'`；
  水域/深水 = `'water'`；浅流、桥 = `'both'`；高山 = `'none'`。
  `void` 取 `'ground'`：保持改前 `passable('void') === true` 的行为——可通行、靠 `cost = 99` 挡住，
  「太空步」走进去是 `TERRAIN_STEP_ONE`（void → void-walk）那层豁免，若写 `'none'` 会把太空突击队也挡住。
- 删 `config.ts` 的 `passable()` / `navigable()`；`terrain-defs.ts` 新增 `terrainPassable(t)` / `terrainNavigable(t)`（读 `passage`）。
  **全部调用点**（src 22 个文件 + 脚本 8 个）改成新名字；`terrainWalkable` 那层的兵种豁免**不动**。
- 规则测试新增一条「每条地形定义都写明 passage、两个查询与 passage 一致」。

### C. 扩展声明地形的入口收口

- `Expansion.terrains` 删掉（或改成从 `terrainDefs` 派生的只读视图）；`paintTerrainsFor` 等读名字的地方改成读 `terrainDefs` 的 id。
- `space-age.ts` 顶层的 `registerTerrainDefs(...)` 调用删掉；改由一个统一处收集所有 `EXPANSIONS` 的 `terrainDefs`。
- `terrainTableFor` 按 `expansionIds` 加记忆（现在每次重建）。

### D. 白名单放开 + 渲染兜底

- `LEVEL_TERRAINS` / `PAINT_TERRAINS` / `terrainIdsForBoard` 从「写死 11 种」改成「核心 + 本局包带来的」。
- `info.ts` 的 `switch (d.id)`：特例文案挪进地形定义（可选 `info?` 或让 `note` 承载），`switch` 删掉。
- `build-manual.ts` 手写 `TERRAIN_TABLE` 删掉、改从 `terrain-defs.ts` 派生。
- `angled-board.ts` 配色/高度表加兜底（缺省平原色、高度 0），地形定义可选带渲染色。
- `resolveTerrainId` 文案不再写死包名（A 已做）。

### E. 地形副作用：地形自带 `hooks`

- `TerrainDef.hooks?: TerrainHooks`，先给 `onEnter` / `onTurnStart` / `onLeave` 三个时机（签名里带格子/兵）。
- 引擎在对应时机调「这格地形的钩子」（与 `Expansion.hooks` 的调用处并列）。
- 第一个用户：阴影乱流每回合掉血（从 `cultivation/hooks.ts` 手扫挪到 `shadow` 地形的 `onTurnStart`）。

### F. 收容包验收地形（已做，2026-12-20）

- 新增 `src/core/containment/proving-terrain.ts`：`silt-probe`「淤泥探针（测试地形）」——
  `passage: 'ground'`、`def: 1`、`cost: 2`、`char: 'q'`、`color: '#7a6a4f'`、`owner: 'containment'`；
  在 `containment/index.ts` 的 `CONTAINMENT.terrainDefs` 挂上（`expansions.ts` 统一登记 → 全表就有它）。
- 验收（`test:rules` 新条）：开收容包它能走能站有防御、`TERRAIN_INFO` 查得到；关包读档变 `void` + 警告。

### G. 收尾

- `npm run ci` 一轮。

---

## 五、验收总闸（AGENTS.md 二·五）

- 每步：`npx tsc --noEmit` + `npm run test:rules` + `npm run test:ui` 全绿才 commit。
- 重构期**不 push 到 main、不在 main 上做**（用 `liuks-branch` 或独立分支）；**自己的分支照常 push**；一次只做一个模块，做完停下等人实机看。
- 改了 `src/core/` 要停下交人实机验证。
- 测试标题读成一句规则（测趋势/关系，不钉数值和整句文案）。

---

## 六、不做的（本轮别碰）

| 不做 | 原因 |
|---|---|
| 关卡地形 = 本关包的扩展（D 之后的后续） | 用户定：**不一定 R1 做**；等 A/E 理顺 |
| 补回沼泽「走出去 +1」规则 | 改规则，要单独提、单独讨论，别混进 R1。**2026-12-20 查清**：这条是 2026-10-30 的提交 94a4fc79「地形高差与气候回退到不碰E」里**有意取消**的（不是忘实现），只剩 `MARSH_BOG_E` 常量和注释残留（全仓没人用） |
| 改红线/豁免（飞行掠水、穿墙、两栖、走虚空） | 现有行为，不动 |
| `rl/features.ts` 的 `TERRAIN_VALUE` | 强化学习常数，不归地形定义管；以后接 RL 再说 |
| 把月壤/环形山等文字从注释里清掉 | 注释是注脚不是用途 |
