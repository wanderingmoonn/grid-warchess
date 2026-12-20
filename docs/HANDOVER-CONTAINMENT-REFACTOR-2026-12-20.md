# 交接 · 收容扩展可扩展性重构（2026-12-20）

给接手「下一步做更丰富的收容物」的人。**本文只写"要做什么、现状、怎么验收"**，进度只写 `docs/ROADMAP.md`。
本轮收工的收容线现状（7 只收容物、2 关、巨型海鳗等）→ `docs/DESIGN-CONTAINMENT-*.md`。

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

| 想做的 | 现在卡在哪 | 证据 |
|---|---|---|
| **"一个地形"** | `terrainDefs` 只在 **太空包** 生效：`terrainTableFor()` 里写死 `if (d.owner === 'space' && id.startsWith('space'))`；`owner` 也写死 `'space'` 这一种。收容包想带新地形，必须改 `terrain-defs.ts` 的归属判断，还得在 `config.ts` 的 `passable`/`navigable`（写死 `'water' \| 'deep' \| 'mountain'` / 四种水面）里登记通行规则，界面 `angled-board.ts` 的地形配色表、`info.ts` 的说明卡也要认识它 | `src/core/terrain-defs.ts:435-450`、`src/core/config.ts:172-190`、`src/core/info.ts:70-100`、`src/ui/angled-board.ts:291-319` |
| **"一个世界规则"** | 能写成 `Expansion.hooks`，但**收容包是一个整包**：开了收容包就带上了 7 只收容物。想"只开这一条世界规则"没有切口；而且不少钩子按"兵种/阵营"判，纯规则钩子很多地方没走（见下条） | `containment/index.ts` 是单一 `CONTAINMENT` 对象；`expand` 的粒度 = 包 |
| **"一个物品"** | 没有"物品"这一层。最接近的是 `Mark`（格子上的一件东西，有 `charges`、`data`、`onEnter`），但 `Mark` **只能待在地格上**、**没有持有者概念**（不能"某单位背着一个物品"），也没有"拾取/使用/掉落"这套动作；`MarkKindDef` 只有 `onEnter` / `onTurnStart` 两个钩子 | `src/core/marks.ts`（顶部注释明确写"不占地的格子上的东西"） |
| **"一个特殊能力"** | 能力必须挂在 `UnitTypeDef.abilities` 或 `extraAbilities` 上；一个**没有兵种的全局能力**（"世界被动"）只能退化成 `Expansion.hooks` 的一段 if，没有"能力名 + 统一说明 + 规则书词条"这一套 | `AbilityDef` 被 `ability-registry` 收进来，但查能力都是 `hasAbility(def, id)` 从兵种出发 |
| **新地形进地图** | 地图生成器（`height-mapgen.ts` / `mapgen.ts`）和 `level.ts` 的白名单都按**地形名**写死（`'plateau' \| 'valley' \| 'marsh' \| 'dune'`）；扩展地形只能靠关卡 `terrain` 动作手动刷，或者自己写 `mapStyles.build` 生成器 | `src/core/level.ts:538-541`、`src/core/mapgen.ts:1418`、`src/core/height-terrain.ts:168-171` |

---

## 2. 重构要做成什么（目标形态，供拍板）

一句话：**让"收容物"从"一个兵种"变成"一个内容包"——里面可以是兵种、能力、物品、地形、世界规则任意组合。**

建议的落点（四条，按依赖顺序）：

| # | 要做什么 | 为什么这样 | 验收 |
|---|---|---|---|
| R1 | **地形归属通用化**：`terrainDefs` 的 `owner` 放开成扩展 id（或 `owner: 'expansion', expansionId`）；`terrainTableFor` 按"这一局启用的扩展"并表，不再写死 `space`；`passable`/`navigable` 改为**问地形定义**（`TerrainDef` 加 `passable?: boolean` / `naval?: boolean` 或 `move: 'land' \| 'water' \| 'both'`），核心不点名具体地形 | 收容包想带新地形，现在唯一能走的就是改核心 | 新增一个只属于收容包的测试地形：开了包能走/能站/有防御、关了包读档报"没认出来"而不变平原；界面能画出（配色兜底）；`test:rules` 绿 |
| R2 | **世界规则可从包里单独取用**：给 `Expansion` 或收容包内部加"子条目"（一个世界规则 = 一条带名字、说明、钩子的记录），开关能到"只开这一条"；规则书能用 `manualNotes` 的同一套词条挂上去 | 现在一条世界规则 = 整个收容包 | 能只开一条世界规则（不带兵种）进对局；`Expansion.scale` / 规则书归册有去处 |
| R3 | **物品（Item）这一层**：计划先按 `Mark` 扩展（地格上的一件东西 + `onEnter` / `onTurnStart`），**或**新开一个 `ItemDef`（`id/name/summary/hooks`；`Unit.custom['item']` 持有、动作 `USE_ITEM`、`canUseItem`）——**二选一由作者拍板**；共同要求：不占位、可被单位持有/使用/掉落、对敌人可隐藏、进存档（字段可选，老档兼容走 `save-migrate.ts`） | "物品"现在只能用 Mark 硬凑，且不能挂在单位身上 | 一个示例物品（拾取 → 持有 → 使用一次 → 移除）在单测里走通；存档往返；规则书词条 |
| R4 | **"无兵种的收容物"骨架**：收容包的 `*_MODULE` 允许 **`units: []`**（一只收容物可以是纯规则/纯物品/纯地形）；`containment/index.ts` 的 `CONTAINMENT_TEAMS` 不再按兵种名硬编码（改成按模块声明）；`manual-unlocks` / 规则书 `manualNotes` 支持"没有兵种表的收容物" | 现在 `CONTAINMENT_TEAMS` 是一个手写 Set（`statue`、`wax-effigy`…），加第 8 只非兵种收容物会处处漏改 | 加一只 `units: []` 的假收容物（只发一条 `onTurnStart` 日志）：`npm run manual` 能进册、`test:rules` 绿、不污染对局 |

> ⚠️ 这四条是建议方向，**先给作者拍板**（每条的取舍、`Mark` 还是新 `ItemDef`、世界规则开关键叫法）再动手；
> 每一轮重构按 `AGENTS.md` 二·五：一次一个模块、做完停下验收、不 push、不在 main 上做。

---

## 3. 架构地图（重构前先读这些）

| 文件 | 干什么 |
|---|---|
| `src/core/expansions.ts` | `Expansion` 接口（约 1437 行起）+ `ExpansionHooks`（513 行起）；**这是所有"扩展能挂什么"的总表** |
| `src/core/ability-hooks.ts` / `abilities.ts` / `ability-registry.ts` | 能力定义与钩子；`allAbilities()` 是全局表，`hasAbilityIn` 从兵种出发 |
| `src/core/marks.ts` + `mark-registry.ts` | 格子上的东西（`Mark` / `MarkKindDef`），引擎只管触发时机（`onEnter` / `onTurnStart`）、次数、可见性 |
| `src/core/terrain-defs.ts` | 地形的定义与"这一局地形表"；`terrainTableFor` 的归属过滤是 R1 的修改点 |
| `src/core/config.ts:172-190` | `passable` / `navigable`（写死地形名）；`terrainCostOf` / `terrainDefOf` 等查询函数在 `terrain-defs.ts` 末尾 |
| `src/core/containment/index.ts` | 收容包装配车间：`CONTAINMENT` 的 `units / abilities / unitAi / marks / statuses / hooks / manualNotes`；`CONTAINMENT_TEAMS` 手写集合 |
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

1. 拍板 §2 的四条和 §2 末尾的选择（物品层用 `Mark` 扩展还是新 `ItemDef`；世界规则的开关键叫什么）。
2. 先做 **R1（地形归属）**——它是四类里改动面最小、也最"必须先有"的（没有它，收容包里任何新地形都写不了）。
3. 每做完一个模块停下，按 `AGENTS.md` 写进度到 `docs/ROADMAP.md` 并交人实机验证。
