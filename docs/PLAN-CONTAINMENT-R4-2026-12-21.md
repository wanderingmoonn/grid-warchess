# 收容物多样化 · R4「非兵种收容物」方案（2026-12-21 立）

> **进度只看第一节的进度表**；每做完一步就改它。
> 这份文档写"要做什么、怎么验收"；为什么这么做见 §2 的拍板记录。
> 相关：`docs/HANDOVER-CONTAINMENT-REFACTOR-2026-12-20.md`（R4 的出处；§0 的四种"更丰富的收容物"）、
> `docs/PLAN-TERRAIN-REFACTOR-2026-12-20.md`（R1，已做完）、
> `docs/PLAN-WORLD-RULE-REFACTOR-2026-12-20.md`（R2，已做完）、
> `docs/PLAN-ITEM-REFACTOR-2026-12-20.md`（R3，已做完）、
> `docs/ROADMAP.md`（总看板）、`AGENTS.md` 二·五（重构期规矩）。

---

## 一、进度表（**只看这一节就够了**）

**总目标**：让"一只收容物"可以**没有兵种**，而是四种形式之一——**地形 / 物品 / 世界规则 / 能力**。
做法是**依次做 4 个真的收容物**（不做假收容物），每做一个就把对应那条路跑通一次；
单位型收容物已经做过 7 只，不用重做。

> 下面 4 个内容格里的"是什么"**留给作者整理思路后再填**（2026-12-21 作者：这一步先留空）。
> 顺序按作者定的：地形 → 物品 → 世界规则 → 能力。

| 步骤 | 要做什么 / 处理什么问题 | 如何验收 | 状态 |
|---|---|---|---|
| **0. 方案定稿** | 讨论定下四件事：① 只有**世界规则**这一类走 `subRules` 子条目，物品/能力/地形走收容物模块（`units: []`）；② "能力型收容物"= 收容物进场时把能力挂到场上某个单位身上，**挂给谁由能力自己定义**；③ 不做假收容物，依次做 4 个真的；④ 三个验收探针（`silt-probe` / `probe-rule` / `probe-item`）等四条路都跑通后**清理掉、不占着** | 用户确认 §2 的拍板 | ✅ **完成**（2026-12-21，见 §2） |
| **A. 骨架：模块允许没有兵种** | ① 收容物模块允许 `units: []`（以及空的 `abilities` / `unitAi` / `marks` / `hooks`）——纯物品/纯地形/纯能力的收容物都是一个模块；② `containment/index.ts` 的 `CONTAINMENT_TEAMS`（兵种 id 手写名单）改成**兵种自己声明席位**（`UnitTypeDef` 加可选 `seat?: { key?: string; name?: string }`，`onUnitSpawned` 只读它开席，不再比对兵种 id 字符串）；③ `CONTAINMENT` 汇总补上 `items` 与 `terrainDefs` 从各模块合并（现在只有验收物） | `test:rules`：一只 `units: []` 的假收容物模块（临时挂、测规则用）能被 `CONTAINMENT` 收下；7 只旧收容物的席位行为不变 | ✅ **完成**（2026-12-21；`ContainmentModule` 形状 + `assembleContainment()` 统一拼 units/abilities/unitAi/marks/terrainDefs/items；`CONTAINMENT_MODULES` 成为收容物模块唯一清单；`UnitTypeDef.seat` 替换 `CONTAINMENT_TEAMS`，8 个收容物兵种各自声明（鸡人+卵同席 `@chicken-human`）；`containment/README.md` 补 4.1 无兵种写法。新增 3 条规则用例（`containment.test.ts` 58 项）。tsc 绿、`test:rules` 1672+38、`test:ui` 496+10+12、`npm run manual` 无 diff） |
| **B. 地形型收容物（第 8 只）** | **内容**：（待作者整理）——只出 `terrainDefs`（没有兵种）。地形 `owner` 写 `'containment'`（按包查表，`terrainTableFor` 已能）；**如需**它成为某张图的"新地貌"再碰生成器 | 开了收容包：这格能走/能站/有防御/斜俯视画得出来；关包读档读成 `void` + 警告；规则书地形表自动列出；有一条守规则的用例 | ⬜ **未完成** |
| **C. 物品型收容物（第 9 只）** | **内容**：（待作者整理）——只出 `items`（没有兵种）。物品 `owner` 写 `'containment'`；槽位/是否被动/可见性/掉落方式（`ItemDef` 现有字段）按设计填 | 开了收容包：在关卡里拿得到、进背包、能用/能放；对手视图按 `visible` 裁；规则书物品表自动列出；存档往返；有一条守规则的用例 | ⬜ **未完成** |
| **D. 世界规则型收容物（第 10 只）** | **内容**：（待作者整理）——**只有这一类**进 `CONTAINMENT.subRules` 子条目（`id` 正式名，不带兵种）。配套补规则书两处空白：① 规则书渲染子条目的 `manualNotes`（`## 标题` + `<!-- unlock: -->` 同一套语法）；② `allManualTermGates` / `allManualUnitGates` 也要汇总子条目的 `manualUnlocks`（百科涂黑）；③ 开局面板"收容"卡按 R2 的父子勾选自动多出这颗子勾选 | 只开这一条子条目能进对局、整包开时它也在；`npm run manual` 能进册；百科能按解锁表涂黑；有一条守规则的用例 | ⬜ **未完成** |
| **E. 能力型收容物（第 11 只）** | **内容**：（待作者整理）——只出 `abilities` + 钩子（没有兵种）。**挂给谁由这只能力自己定**（在它的 `hooks` 里挑目标，例如 `onMatchStart` / `onRuleEnabled` 时挂到某单位）；挂上去用现成的 `unit.extraAbilities`（后天能力，规则层各处查询都会合并；先例：不灭孽蜥"适应"、修真） | 开了收容包：某个单位被挂上这条能力，它因此有了这项超能力；关包/不开时不挂；对手视图按设计处理（第一只先当公开信息）；有一条守规则的用例 | ⬜ **未完成** |
| **F. 清理验收探针** | 四条路都跑通后：删 `silt-probe`（`proving-terrain.ts`）、`probe-rule`（`proving-rule.ts`）、`probe-item`（`proving-item.ts`）及 `CONTAINMENT.terrainDefs` / `subRules` / `items` 里的探针项、`test:rules` 验收区与 `smoke-dom` 里只认探针的用例；确认规则书重建后探针行消失 | `grep` 不到三个探针 id；`test:rules` / `test:ui` / `npm run manual` 无 diff；`npm run ci` 一轮过 | ⬜ **未完成** |
| **G. 收尾** | 更新 `docs/ROADMAP.md` 收容行（8~11 只、各自形式与文档链接）；`docs/HANDOVER-CONTAINMENT-REFACTOR-2026-12-20.md` 的 R4 行标完成；`npm run ci` 一轮 | `ci` 退出码 0 | ⬜ **未完成** |

> 步骤说明：A 是四条路共用的地基；B→E 按作者定的顺序一只一只做，每只的"要做什么 / 怎么验收"写进对应行，
> 做完一只停下交作者实机看（`AGENTS.md` 二·五）；F 放最后——探针是 R1~R3 的验收物，四条路没跑通前先留着。

---

## 二、拍板记录（用户 2026-12-21 定下的口子）

1. **`subRules` 只有一种用途**：**世界规则型收容物**才做成子条目。物品、能力、地形都不进 `subRules`，走收容物自己的模块（`units: []`）。
2. **"能力型收容物"的定义**：这收容物**进场时**就把某个能力**附加到场上某个单位**身上，让这个单位拥有某种超能力。
   挂给谁**由能力自己定义**（随机、或有标准、或按位置/阵营），不做成通用"抽签"那一层。
3. **不做假收容物验收**：直接开工内容，依次做 4 个真的收容物：**地形 → 物品 → 世界规则 → 能力**。
   每个收容物的具体内容作者还在整理，本步骤先留空；开工时再往 §一 对应行补"是什么"。
4. **验收探针等跑通后清理掉，不要占着**：三条探针（`silt-probe` / `probe-rule` / `probe-item`）及其测试在四条路跑通后一起删（§一 F 步）。
5. 单位型收容物已有 7 只，不再重复做；做的是第 8~11 只。
6. 本线仍按 `AGENTS.md` 二·五：一次一个模块、做完停下等人验收、**不 push 到 main、不在 main 上做（自己的分支照常 push）**。
7. 这一轮**在 `Containment` 分支上做**（2026-12-21 先把它快进到 `origin/main` 的 `7ec4ac83`）。

---

## 三、四种形式落在哪（架构现状 + 缺口）

| 收容物形式 | 放哪 | 用到的现成机制 | 缺口 / 要补 |
|---|---|---|---|
| **地形** | 收容物模块的 `terrainDefs`（`units: []`） | R1：`terrainDefs` 按启用包的 `owner` 并表、`passage` 四值、`hooks`（onEnter/onTurnStart/onLeave）、渲染色兜底、规则书地形表自动派生 | 无（`owner: 'containment'` 即可）。**地图生成器不认扩展地形**——作为关卡地形/事件手动刷够用，要当"新地貌"再另说 |
| **物品** | 收容物模块的 `items`（`units: []`） | R3：`Expansion.items`、`Unit.items`、拾取/使用/放下/死亡掉落、`visible` 三档、`activate` 两档、规则书物品表自动列出 | 无（`owner: 'containment'` 即可；槽位用现有槽位或 `Expansion.slots` 声明） |
| **世界规则** | `CONTAINMENT.subRules` 里的**子条目**（`Expansion` 同形状） | R2：`subRules` 可单独开关、`activeExpansions` 带出子条目钩子、`TOGGLE_RULE`、`onRuleEnabled`；开局面板按 R2 的父子勾选自动多一颗子勾选 | 规则书只印子条目的"名字 + summary"，**不渲染子条目的 `manualNotes`**；`allManualTermGates` / `allManualUnitGates` 不汇总子条目 `manualUnlocks`（百科涂黑不到）；`smallSection` 里子条目只认 `SMALL_NOTES[r.id]`（收容包是大型包，走 `packBookHtml`） |
| **能力** | 收容物模块的 `abilities` + `hooks`（`units: []`） | `AbilityDef` 注册表（`EXPANSIONS[].abilities` → `ability-registry` 的 `byId`）；`Unit.extraAbilities` 后天挂能力（`hooksOfUnit` / `hasAbilityIn` / `stagedOfUnit` 全合并）；先例：不灭孽蜥"适应"、修真 |
| 谁挂 | 由收容物自己的钩子挑目标 | `onMatchStart`（开局）、`onRuleEnabled`（中途 `TOGGLE_RULE` 打开时也调） | 可选：若设计要"开局给单位挂"之外的时机，用别的现有钩子（`onUnitSpawned` / `onTurnStart`） |
| **单位**（已有 7 只） | 收容物模块的 `units` / `abilities` / `unitAi` / `marks` / `hooks` | 全部已有 | `CONTAINMENT_TEAMS` 是手写兵种 id 名单——A 步改成兵种自声明 `seat` |

---

## 四、架构地图（动手前先读这些）

| 文件 | 干什么 |
|---|---|
| `src/core/containment/index.ts` | 收容包装配车间：`CONTAINMENT` 的 `units / abilities / unitAi / marks / statuses / hooks / manualNotes / terrainDefs / subRules / items`；**`CONTAINMENT_TEAMS` 手写集合（A 步要改）**、`onUnitSpawned`（开席） |
| `src/core/containment/README.md` | 收容包目录规范（一物一文件夹；包内不许 import `rules.ts` / `unit-ai.ts`） |
| `src/core/containment/common/merge-hooks.ts` | 多收容物同名钩子的合并（值钩子串联、无值钩子逐个调；`VOID_HOOKS` 里已有 `onMatchStart`，**没有 `onRuleEnabled`**——若能力型/世界规则型事件用 `onRuleEnabled` 且多个模块挂，要补进 `VOID_HOOKS`） |
| `src/core/containment/manual-unlocks.ts` | 规则书解锁表：`units` 兵种列锁、`terms` 机制词条锁；`manualNotes` 的锁写在 `index.ts` 行尾 `<!-- unlock: … -->` |
| `src/core/containment/proving-terrain.ts` / `proving-rule.ts` / `proving-item.ts` | 三条验收探针（F 步删） |
| `src/core/terrain-defs.ts` | `TerrainDef`（owner/passage/color/hooks）、`terrainTableFor(expansionIds)`（按 owner 并表）、`TERRAIN_DEFS` 全表 |
| `src/core/items.ts` | `itemTableFor` / `itemDefIn` / `addItem` / `removeItem` / 槽位 / 背包视图 |
| `src/core/expansions.ts` | `Expansion` 接口（`terrainDefs` / `items` / `subRules` / `manualNotes` / `manualUnlocks` / `slots`）；子条目查询 `subRuleOwnerOf` / `subRulesOf`；`activeExpansions` / `enabledSubRuleIds` / `expansionUnitsFor` |
| `src/core/rules.ts` | `adoptContainmentSeat` / `fireUnitSpawned`（出场钩子，幂等，挂在 `custom['unit:spawned']`）；`doToggleRule` 的 `onRuleEnabled` 调用（只看 `plan.opened`）；`applyAction` 末尾 `fireUnitSpawnedForNew` |
| `src/core/types.ts` | `Unit.extraAbilities` / `tempAbilities` / `custom`；`UnitTypeDef`（没有"席位声明"字段——A 步加 `seat`）；`ItemDef`；`DeployUnit.items` |
| `src/core/ability-registry.ts` | `allAbilities()` / `abilityById` / `hasAbilityIn`：只扫 `EXPANSIONS` 顶层（收容包的 `abilities` 就在顶层，自然在表里） |
| `src/core/mark-registry.ts` / `unit-ai.ts` | 同理只扫顶层扩展；收容包的 marks/unitAi 都在 `CONTAINMENT` 顶层 |
| `src/core/setup.ts` | 开局：`activeExpansions(state)` 依次调 `onMatchStart` 与 `onRuleEnabled`（同批量） |
| `scripts/build-manual.ts` | 规则书：`packBookHtml`（大包分册，收容包走这里）渲染 `manualNotes` → 小节 h4；`smallSection`（小包）渲染子条目只用 `summary` + `SMALL_NOTES`；`termOf` 把 `AbilityDef` 印成 `ab-<id>` 词条；文件末尾的涂黑自检（`manualNotes` 解锁标记、`manualUnlocks` 的兵种/词条键必须存在） |
| `scripts/test-rules.ts` | 验收区有 3 条探针用例（16807~16920 附近）；`scripts/tests/packs/containment*.test.ts` 收容包测试 |
| `src/ui/setup-panel.ts` | 开局面板：`renderExpCard` 给带子条目的包画父卡 + 子勾选（`data-subrule`），`hidden` 的探针不显示 |
| `src/ui/encyclopedia.ts` | 百科按 `allManualTermGates` / `allManualUnitGates` 涂黑 |
| `docs/SAVE-COMPAT.md` | 旧存档兼容只改 `src/core/save-migrate.ts`；**本轮目前不打算改存档形状**（`extraAbilities` 已是存档字段；地形/物品/钩子都不进存档） |

---

## 五、验收与规矩

- **重构期规矩**（`AGENTS.md` 二·五）：一次只做一个模块（A→B→C→D→E→F→G），每步跑 `npx tsc --noEmit` + `npm run test:ui` + `npm run test:rules` 全绿才 commit；**不 push 到 main、不在 main 上做，自己的分支照常 push**；改了 `src/core/` 要停下交人实机看。
- **测规则不钉数值/文案**（`AGENTS.md` 二·二）：新测试标题读成一句规则（例："开了收容包的扩展地形能站、关包的存档读成不认识"）。
- **收容包红线**：包内不 import `rules.ts` / `unit-ai.ts`（会成环）；能力/钩子只用 `AbilityApi`、`Expansion.unitAi` 表、纯查询函数。
- **规则书**：`npm run manual` 的产物要一起提交（`ci` 有 `git diff --exit-code` 兜底）；改 `manualNotes` 文案只改 `containment/index.ts` 一处。
- **最终门禁**：`npm run ci`（`tsc` + `lint:boards` + `test:rules` + `test:ai-optimization` + `test:ui` + `test:rogue` + `manual` diff + `build`），一轮只跑一次。

---

## 六、不做的（本轮别碰）

| 不做 | 原因 |
|---|---|
| 把 `subRules` 扩成通用"什么都能装" | 用户定：只有世界规则型收容物用它 |
| 让物品/地形/能力进子条目 | 同上；它们走模块（`items` / `terrainDefs` / `abilities`） |
| 地图生成器认扩展地形（"新地貌"） | 关卡地形手动刷够用；以后要做"新地貌"另开 |
| 给能力型收容物做通用"抽目标"框架 | 挂给谁由能力自己定义 |
| 隐藏能力 / 对手视图裁剪能力 | 第一只先当公开信息；要做再另加 |
| AI 用新收容物 / AI 买卖物品 | 沿用 R3：AI 用物品先不管 |
| 旧存档迁移（`save-migrate.ts`） | 本轮的字段（`extraAbilities`、模块声明）已有或只在定义层，不进存档 |
| 兵种编辑器/上帝模式里新形式的入口 | 先跑通关卡里的出现方式；要进编辑器另说 |
| 给大包拆子条目（季节、海军……） | 仍不做 |
