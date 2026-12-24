# 交接 · 收容扩展可扩展性重构（2026-12-20）

给接手「下一步做更丰富的收容物」的人。**本文只写"要做什么、现状、怎么验收"**，进度只写 `docs/ROADMAP.md`。
本轮收工的收容线现状（7 只收容物、2 关、巨型海鳗等）→ `docs/DESIGN-CONTAINMENT-*.md`。

> **R1、R2、R3 都已做完**（2026-12-20/21，`liuks-branch`，三份 `PLAN-*` 进度表全绿、`npm run ci` 过）。
> R3（物品层）已扩成整仓物品层重构并收尾 → `docs/PLAN-ITEM-REFACTOR-2026-12-20.md`（A~K 完成）。
> 下一步回到本文 §5 做 R4（无兵种收容物）。§2.5 是三处现有实现的清点，当时拿来拍板的。
> **R4 方案已立（2026-12-21）→ `docs/PLAN-CONTAINMENT-R4-2026-12-21.md`**（进度表在它第一节；依次做 4 个真收容物：地形 → 物品 → 世界规则 → 能力，内容待作者整理）。
> **2026-12-22 交接 → `docs/HANDOVER-CONTAINMENT-2026-12-22.md`**（R4 地形类已跑通；下一个窗口做物品型）。

---

## 0. 一句话

作者 2026-12-20 说：**下一步想做一些更"多样"的收容物**，不止是"一只新怪物"：

1. **一个特殊的能力**（例：某个能力不是挂在单位上，而是一个全局/被动能力）
2. **一个物品**（收容物掉落/携带/使用的"东西"，不是单位）
3. **一个地形**（收容物关卡/世界里的新地形，不是贴图）
4. **一个世界规则**（一个收容物就是一条全局规则，没有兵种）

**这四样现在的收容包架构（一只收容物 = 一个兵种 + 一组它的能力）都不好直接装**，所以先收工、做一轮"核心引擎扩展性"重构，再回来做收容物。

---

## 1. 现状：收容包能挂什么、挂不上什么

收容包的骨架（见 `src/core/containment/README.md`）：

- 一只收容物 = 一个文件夹（`statue/`、`wax/`、`elder/`、`lizard/`、`chicken/`、`slender/`、`eel/`）；
- 每个文件夹出 `*_MODULE`：`{ units, abilities, unitAi, marks, hooks }`；
- `containment/index.ts` 把它们拼进 `CONTAINMENT`（一个 `Expansion` 对象），**加东西 = 在数组里加一项**；
- 收容物**只能由关卡生成**（`summonedOnly`），生成时 `onUnitSpawned` 给它开独立席位。

**能挂（现成的插座）**：

| 想做的 | 走哪里 | 现在是这么用的 |
|---|---|---|
| 兵种 | `Expansion.units` / `*_MODULE.units` | 7 只收容物 |
| 能力（挂在兵身上） | `Expansion.abilities` + 兵种 `abilities: [...]` | 凝视、粉末雨、记恨、两栖… |
| 单兵 AI | `Expansion.unitAi` + 兵种 `aiProfile` | 每只收容物一个 |
| 格子上的东西（留痕） | `Expansion.marks`（`MarkKindDef`：`onEnter` / `onTurnStart`，有 `charges`、隐藏、地形限制） | 雕像粉末雨、水雷… |
| 状态 | `Expansion.statuses`（`StatusDef`） | 蜡化、衰朽 |
| 全局规则 | `Expansion.hooks`（modifyDamage / modifyMove / onTurnStart / checkWinner / canEnterTile … 约 50 个钩子） | 战争经济、大雾、季节、黑暗动乱 |
| 新地形（数据） | `Expansion.terrainDefs`（`TerrainDef`：步耗/防御/高度/视野/字符/说明） | 太空包的月壤/环形山、空间站甲板 |
| 新星球/多地图 | `Expansion.planets`、`Board` | 口袋次元（工厂式，往 `s.boards` 塞） |
| 规则书涂黑 | `Expansion.manualUnlocks` / `manualNotes` 的 unlock 标记 | 收容关卡用它锁词条 |

**挂不上 / 很别扭（这就是重构要补的坑）**：

> **状态（2026-12-21）**：地形（R1）、世界规则（R2）、物品（R3）都已做完——留在表里只当"当时为什么做"的背景；
> 还没解的是**特殊能力**一行和 **R4 无兵种收容物骨架**。

| 想做的 | 现在卡在哪 | 证据 |
|---|---|---|
| **"一个地形"** ✅ R1 已解 | ~~`terrainDefs` 只在 **太空包** 生效：`terrainTableFor()` 里写死 `if (d.owner === 'space' && id.startsWith('space'))`；`owner` 也写死 `'space'` 这一种。~~ **现已改**：`owner` 放开成扩展 id、`terrainTableFor` 按启用扩展并表、`TerrainDef.passage` 四值代替 `passable`/`navigable`、`TerrainDef.hooks`（onEnter / onTurnStart / onLeave） | 做之前：`terrain-defs.ts:435-450`、`config.ts:172-190`、`info.ts:70-100`、`angled-board.ts:291-319`（R1 后见 §3 架构地图） |
| **"一个世界规则"** ✅ R2 已解 | ~~能写成 `Expansion.hooks`，但**收容包是一个整包**：开了收容包就带上了 7 只收容物。想"只开这一条世界规则"没有切口。~~ **现已改**：`Expansion.subRules` 子条目可单独开；`TOGGLE_RULE` 中途开关；`onRuleEnabled` 钩子；收容包验收子条目 `probe-rule` | 做之前：`containment/index.ts` 是单一 `CONTAINMENT` 对象；`expand` 的粒度 = 包 |
| **"一个物品"** ✅ R3 已解 | ~~没有"物品"这一层。最接近的是 `Mark`（格子上的一件东西，有 `charges`、`data`、`onEnter`），但 `Mark` **只能待在地格上**、**没有持有者概念**，也没有"拾取/使用/掉落"这套动作。~~ **现已改**：`Unit.items` + `Expansion.items`（`ItemDef`），槽位按类型、`activate`/`visible` 两字段、拾取/使用/放下/死亡掉落、对手视图裁剪、规则书物品表、上帝模式塞物品、存档 v18；远征 3 格 / 修真丹药·藏书·法器 / 装甲模块全并表，`#g:` 派生兵种已删 | 做之前：三处各写一遍——见 §2.5：远征 3 格装备 / 修真丹药+法器 / 装甲模块与槽位；R3 后见 `docs/PLAN-ITEM-REFACTOR-2026-12-20.md` §七·五 |
| **"一个特殊能力"** ❌ 未做 | 能力必须挂在 `UnitTypeDef.abilities` 或 `extraAbilities` 上；一个**没有兵种的全局能力**（"世界被动"）只能退化成 `Expansion.hooks` 的一段 if，没有"能力名 + 统一说明 + 规则书词条"这一套 | `AbilityDef` 被 `ability-registry` 收进来，但查能力都是 `hasAbility(def, id)` 从兵种出发 |
| **新地形进地图** ⏳ 部分 | 地图生成器（`height-mapgen.ts` / `mapgen.ts`）和 `level.ts` 的白名单都按**地形名**写死（`'plateau' \| 'valley' \| 'marsh' \| 'dune'`）；扩展地形只能靠关卡 `terrain` 动作手动刷，或者自己写 `mapStyles.build` 生成器 | `src/core/level.ts:538-541`、`src/core/mapgen.ts:1418`、`src/core/height-terrain.ts:168-171`（R1 改的是地形**定义/通行**，没改地图生成） |

---

## 2. 重构要做成什么（目标形态，供拍板）

一句话：**让"收容物"从"一个兵种"变成"一个内容包"——里面可以是兵种、能力、物品、地形、世界规则任意组合。**

建议的落点（四条，按依赖顺序）：

| # | 要做什么 | 为什么这样 | 验收 |
|---|---|---|---|
| R1 | **地形归属通用化**：`terrainDefs` 的 `owner` 放开成扩展 id；`terrainTableFor` 按"这一局启用的扩展"并表；`passable`/`navigable` 改为**问地形定义**（`TerrainDef.passage: 'ground' \| 'water' \| 'both' \| 'none'`）；地形副作用走 `TerrainDef.hooks`（onEnter / onTurnStart / onLeave） | 收容包想带新地形，现在唯一能走的就是改核心 | ✅ **完成**（2026-12-20，`docs/PLAN-TERRAIN-REFACTOR-2026-12-20.md` A~G 全绿；验收地形 `silt-probe` 挂在收容包 `terrainDefs`） |
| R2 | **世界规则可从包里单独取用**：`Expansion.subRules` 子条目（一个世界规则 = 一条带钩子的记录），开关能到"只开这一条"；12 个「战术与规则机制」小包合成 `tactics` 包；正式 Action `TOGGLE_RULE` 中途开关任意扩展/子条目；新钩子 `onRuleEnabled`；收容包验收子条目 `probe-rule` | 现在一条世界规则 = 整个收容包 | ✅ **完成**（2026-12-20，`docs/PLAN-WORLD-RULE-REFACTOR-2026-12-20.md` A~F 全绿、`npm run ci` 过；等用户实机验收） |
| R3 | **物品（Item）这一层**：`Unit.items` + `Expansion.items`（`ItemDef`），并表抽一个共用形状（远征 3 格装备 / 修真丹药+法器 / 装甲模块）；`activate` 两档、`visible` 三档、槽位按类型、`onDropOnDeath` 三档；老档走 `save-migrate.ts` v18 | 三处实现互不相通 | 一个示例物品（拾取 → 持有 → 使用一次 → 移除）在单测里走通；存档往返；规则书词条 | ✅ **完成**（2026-12-21，`docs/PLAN-ITEM-REFACTOR-2026-12-20.md` A~K 全绿、`npm run ci` 过；验收物品 `probe-item` 挂在收容包 `items`） |
| R4 | **"无兵种的收容物"骨架**：收容包的 `*_MODULE` 允许 **`units: []`**（一只收容物可以是纯规则/纯物品/纯地形）；`containment/index.ts` 的 `CONTAINMENT_TEAMS` 不再按兵种名硬编码（改成按模块声明）；`manual-unlocks` / 规则书 `manualNotes` 支持"没有兵种表的收容物" | 现在 `CONTAINMENT_TEAMS` 是一个手写 Set（`statue`、`wax-effigy`…），加第 8 只非兵种收容物会处处漏改 | 加一只 `units: []` 的假收容物（只发一条 `onTurnStart` 日志）：`npm run manual` 能进册、`test:rules` 绿、不污染对局。**状态**：✅ **完成**（2026-12-24~25：地形类 螺旋路/献祭池、物品类 万能药瓶/法棍/甜味空气糖/占据面具/烤面包机/动力装甲/现实稳定锚/弹力球/资料卷、世界规则类 半衰期/破晓之时/常态/死亡终结 全部做完；F 步清理三条验收探针 2026-12-25；进度表 → `PLAN-CONTAINMENT-R4-2026-12-21.md` §一、设计 → `DESIGN-CONTAINMENT-WORLD-RULES-2026-12-24.md`） |

> R1~R4 都已做完（2026-12-20~25）；R4 的 D 线（世界规则型）按 `AGENTS.md` 二·五：一次一个模块、做完停下验收、**自己的分支照常 push，不 push 到 main、不在 main 上做**。

### 2.5 现有物品/装备实现清点（R3 拍板前的底稿，2026-12-20 整理；**R3 已按「并表」做完**，以下只作背景，现状见 `PLAN-ITEM-REFACTOR-2026-12-20.md`）

> 一句话（当时）：**物品与装备在各个扩展包 / 各个游戏模式里各实现过一遍，但互不相通、形状也不同**。
> R3 最后拍的是「并表抽一个共用形状」：`Unit.items` + `Expansion.items`，三处都改用了这一套。下面三处是当时的活样本。

| 在哪 | 文件 | 物品长什么样 | 怎么挂 / 怎么用 | 口径 / 限制 |
|---|---|---|---|---|
| **远征（搜打撤）的装备栏**（2026-11-29） | `src/core/roguelike/items.ts`（`ItemDef` / `ITEMS`）、`src/core/roguelike/stash.ts`（穿脱：`equipFromStash` / `unequipToStash` / `swapGearBetweenUnits`）、`src/core/roguelike/run-state.ts`（`RosterUnit.gear?: (string \| null)[]`）、`docs/ROGUELIKE-EXTRACT.md` §6.1–6.2 | 平面数据：`{ id, name, kind: weapon/armor/misc, quality: 1..5, packId?, atk/atkPct/armor/armorPct/maxHp/maxHpPct/range/vision }`——**"只加面板，不带词条"**（改规则的留给藏品 `relics.ts`）；还有「许可」`permit:<兵种 id>` 这种特殊物品（开兵种用） | 每个兵 **3 格**（穿戴 + 携带战利品抢同一批格子）；**同类只生效一件**；**用"派生兵种 id"实现**：`gearTypeId` 把 `militia` 变成 `militia#g:sword+leather`（走 `unit-variant.ts`，规则内核一个字不改）；装备在**局外**（仓库）配，进战斗就是那个派生兵种 | 只在远征（搜打撤）里；不进 `state.unitTypes` 的常规路径；是**局外**装备而不是局内拾取使用 |
| **修真的丹药 + 法器（炼器）** | `src/core/cultivation/pills.ts`（丹药）、`src/core/cultivation/hooks.ts`（`UNIT_ACTION`：`use:<丹药>` / `brew:<丹药>`）、`src/core/cultivation/artifacts.ts`（法器：「器灵」「温养」两条共有规则）、`src/core/cultivation/units.ts`（每件法器的性格） | **丹药**：不是独立对象，是 `Unit.custom.pills: Record<pillId, 数量>` 的计数（**消耗品**，藏信息——对手视图 `redactUnit` 抹掉 `custom.pills`）；**法器**：被**被迫做成单位**（占位、有血量、能被打、有 AI 的 `UnitTypeDef`，带 `artifact` 标记），设计上**准备改成物品** | 丹药：`UNIT_ACTION` 的 `use:<id>` 服用（作用于自己）、`brew:<id>` 炼丹炉旁炼；携带上限 `PILL_CARRY_BASE(3) + ⌊境界/2⌋`；法器：当成兵种进场，靠 `artifact-spirit` / `warm-nourish` 两条能力挂在修士神识内 | 丹药是"身上背的消耗品 + 隐藏信息"的活样本；法器是"**被迫做成单位**"的反面教材（这正是 R3 要解决的） |
| **装甲时代的模块与装备栏位**（时代 7 / 8） | `src/core/armor.ts`（`MODULES` / `ModuleDef` / `ArmorSlot = main/sub/plate/system/device` / `WeaponProfile` / `DeviceKind`）、`src/core/armor-expansion.ts`（把表接进规则层的钩子：`modifyArmor` / `modifyMove` / 烟幕等）、`Unit.modules?: string[]`（`src/core/types.ts`） | **模块 = 挂在单位上的 id 列表**（`Unit.modules`），**不是独立兵种、没有血量/站位**；槽位分 5 类（主武器/副/装甲/系统/设备）；设备=一次性次数（烟幕/修理/布雷/钩索/…）；能量是派生指标（`supply - demand` 现算）；**模块表不进 `state.unitTypes`** | 在「装配坞」装配 + 整备；开火/设备效果在 `rules.ts` 直接调 `armor.ts` 的函数（不走钩子，因为"不是每回合自动跑一次"）；护甲/移速/视野/步耗的加法才走 `Expansion.hooks` | 只在时代 7/8 的装甲兵素体（`slots` 字段定槽位）上有效；是"**挂在单位上的装备**"的活样本（和远征的"派生兵种 id"正好是两条路） |

**从这三处能看出的共用问题（R3 拍板时要回答）**：

1. **形状不统一**：远征是平面数值（派生兵种 id）、修真丹药是 `Unit.custom` 计数、装甲模块是 `Unit.modules` id 列表、法器是兵种——**同一件"物品"在四处长得不一样**。
2. **"挂在哪"有两条路**：`unit-variant` 的派生兵种 id（远征）vs `Unit.modules` / `Unit.custom` 这种实例字段（装甲 / 丹药）。收容物 R3 想挂"单位背着的一件东西"，这两条都现成可抄，但要选一条。
3. **"拾取 / 使用 / 掉落"这套动作**：只有修真丹药有 `UNIT_ACTION` 的 `use:<id>`，且只作用于自己；远征是局外配装（不涉及局内拾取）；装甲是装配坞。**局内"地上有件东西 → 走过去捡 → 带着 → 用一次 → 没了"这条完整线没有现成的**——这是 R3 最可能要新建的部分。
4. **改规则的物品**：远征明确"装备只加面板、改规则留给藏品（`relics.ts`）"；装甲的武器/设备有 `WeaponProfile`（开火次数/射程/冷却/溅射/破甲……）；收容物的物品如果要"带特殊效果"，要决定是走 `hooks` 还是另开一层。
5. **隐藏信息**：修真丹药是现成的先例（`redactUnit` 在对手视图抹掉 `custom.pills`）；新物品要"对敌人隐藏"就照它写。
6. **存档兼容**：`Unit.custom` / `Unit.modules` 都在 `Unit` 上、缺省就是 `undefined`，老存档零迁移；新加字段（如果放 `types.ts`）按 `save-migrate.ts` 规矩来。

---

## 3. 架构地图（重构前先读这些）

| 文件 | 干什么 |
|---|---|
| `src/core/expansions.ts` | `Expansion` 接口（约 1437 行起）+ `ExpansionHooks`（513 行起）；**这是所有"扩展能挂什么"的总表** |
| `src/core/ability-hooks.ts` / `abilities.ts` / `ability-registry.ts` | 能力定义与钩子；`allAbilities()` 是全局表，`hasAbilityIn` 从兵种出发 |
| `src/core/marks.ts` + `mark-registry.ts` | 格子上的东西（`Mark` / `MarkKindDef`），引擎只管触发时机（`onEnter` / `onTurnStart`）、次数、可见性 |
| `src/core/terrain-defs.ts` | 地形的定义与"这一局地形表"；R1 后 `TerrainDef` 带 `owner`（扩展 id）/ `passage` / `color` / `hooks`（onEnter / onTurnStart / onLeave）；`terrainTableFor(expansionIds)` 按启用扩展并表（有缓存） |
| `src/core/terrain-defs.ts` 末尾的查询函数 | `terrainPassable` / `terrainNavigable`（R1 起，问定义不问硬编码；原 `passable`/`navigable` 已删）、`terrainCostOf` / `terrainDefOf` |
| `src/core/containment/index.ts` | 收容包装配车间：`CONTAINMENT` 的 `units / abilities / unitAi / marks / statuses / hooks / manualNotes / terrainDefs / subRules`；`CONTAINMENT_TEAMS` 手写集合（**R4 要改**） |
| `src/core/expansions.ts` | `Expansion.subRules` 子条目（R2）：`subRuleOwnerOf` / `subRulesOf` / `ruleKindOf` / `expansionNameOf` / `ruleOn` / `ruleOnIds` / `resolveExpansionSelection` / `aliasExpansionIds`；`ExpansionHooks.onRuleEnabled`（R2-E） |
| `src/core/rule-toggle.ts` | `planToggleRule(ids, ruleId, on)` 纯函数（R2-D）；`TOGGLE_RULE` Action 在 `rules.ts` 的 `doToggleRule`；`AbilityApi.setRuleOn` |
| **物品相关（R3 会碰/会抄）** | `src/core/roguelike/items.ts`（远征 `ItemDef` / 3 格 / 派生兵种 id `gearTypeId`）、`src/core/roguelike/stash.ts`（穿脱）、`src/core/unit-variant.ts`（`unitStatVariant` 派生兵种 id）、`src/core/cultivation/pills.ts` + `hooks.ts`（丹药 `custom.pills` / `UNIT_ACTION` `use:`）、`src/core/cultivation/artifacts.ts`（法器当单位）、`src/core/armor.ts`（`MODULES` / `Unit.modules` / 5 槽位 / `WeaponProfile`）、`src/core/marks.ts`（格子上的一次性东西）；§2.5 有横向对比 |
| `src/core/containment/README.md` | 收容包目录规范（依赖方向红线：**包内不许 import `rules.ts` / `unit-ai.ts`**，走 `api` 或 `Expansion` 表） |
| `src/core/containment/common/merge-hooks.ts` | 多个收容物同名钩子怎么串（值钩子前一个的输出当后一个的输入；无值钩子逐个调） |
| `src/core/save-migrate.ts` | **旧存档兼容只许写在这里**（`AGENTS.md` 五·五）；新增字段若可缺省可不升版本号 |
| `src/ui/angled-board.ts:291-319` | 地形配色/渲染表（新地形要有兜底色，否则画不出来） |
| `src/core/info.ts:60-110` | 地形说明卡（`switch (d.id)` 点名了几个扩展地形） |

**已经做过的同类"归属"先例（照着抄）**：`Expansion.terrainDefs`（2026-12-03 步 7，把太空地形搬进太空包）、`Expansion.statuses`（2026-12-04 状态并表，35 条归扩展）、`Expansion.marks`、`Expansion.unitAi`、`Expansion.unitStats`。它们共同的口径是：**定义跟着扩展走，核心只查表**。

---

## 4. 验收与规矩

- **重构期额外规矩**（`AGENTS.md` 二·五）：一次只做一个模块（R1→R2→R3→R4），每步跑 `npx tsc --noEmit` + `npm run test:ui` + `npm run test:rules` 全绿才 commit；**重构期间不 push 到 main、不在 main 上做（自己的分支照常 push）**；改了 `src/core/` 要停下交人实机看。
- **测规则不钉数值/文案**（`AGENTS.md` 二·二）：新测试的标题读成一句规则（例："开了包的扩展地形能站、关包的存档读成不认识"）。
- **收容包红线**：包内不 import `rules.ts` / `unit-ai.ts`（会成环）；只能用 `AbilityApi` / `Expansion.unitAi` 表 / 纯查询函数。
- **白名单坑**：`validateLevel`、`createMatch` 的 `state.config` 拷贝、`MapConfig` → 新字段必须同步加白名单，否则被静默吞掉。
- **规则书**：`npm run manual` 的产物要一起提交（`ci` 有 `git diff --exit-code` 兜底）；改 `manualNotes` 文案只改 `containment/index.ts` 一处。
- **参考现状**：`docs/DESIGN-CONTAINMENT-7TH-2026-12-20.md` 写了第七只海鳗怎么从"在现有架构里硬加到 3×3"；`docs/HANDOVER-2026-12-11.md` 写了更早一版仓库/门禁的基线（旧，仅参考）。
- **最终门禁**：`npm run ci`（`tsc` + `lint:boards` + `test:rules` + `test:ai-optimization` + `test:ui` + `test:rogue` + `manual` diff + `build`），一轮只跑一次。

---

## 5. 下一步（给作者 / 新窗口）

**R1、R2 已做完**（2026-12-20，`liuks-branch`）：

| 步 | 做到哪 | 文档 / 代码落点 |
|---|---|---|
| R1 地形 | ✅ A~G 全绿 | `PLAN-TERRAIN-REFACTOR-2026-12-20.md`；验收地形 `silt-probe`（`containment/proving-terrain.ts`） |
| R2 世界规则 | ✅ A~F 全绿，`npm run ci` exit 0，等实机验收 | `PLAN-WORLD-RULE-REFACTOR-2026-12-20.md`；验收子条目 `probe-rule`（`containment/proving-rule.ts`） |

**接下来（只剩 R4）**：

| 步 | 做到哪 | 文档 / 代码落点 |
|---|---|---|
| R3 物品层 | ✅ A~K 全绿，`npm run ci` exit 0（2026-12-21） | `PLAN-ITEM-REFACTOR-2026-12-20.md`；验收物品 `probe-item`（`containment/proving-item.ts`）；收尾坑清单见该文档 §七·五 |

1. **R4**（无兵种收容物）：`CONTAINMENT_TEAMS` 手写集合改成按模块声明、`*_MODULE` 允许 `units: []`、`manualNotes` 支持无兵种条目——R2 的 `subRules` + `probe-rule` 已证明"纯规则收容物"能作为子条目存在，R4 把"模块化/进规则书"补齐。
2. 每做完一个模块停下，按 `AGENTS.md` 写进度到 `docs/ROADMAP.md` 并交人实机验证；**自己的分支照常 push，不 push 到 main、不在 main 上做**。
3. **注意**：main 上刚合进来 UI 产品化 P0/P1/P2（开局面板加了「我的预设收藏」），`src/ui/setup-panel.ts` 里它和 R2 的子条目勾选改动叠在一起——动开局面板时先读这两块。
