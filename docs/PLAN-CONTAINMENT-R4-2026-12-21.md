# 收容物多样化 · R4「非兵种收容物」方案（2026-12-21 立 · 2026-12-25 整理）

> 进度只看 `docs/ROADMAP.md`。这份写"怎么做、为什么"；**§十 是 2026-12-25 的历史交接（已完成）**。

**现在到哪了（2026-12-26）**

- R4 五种形式 —— **地形 / 物品 / 世界规则 / 能力 / 异空间** —— 全部做完（土 → 物 → 世 → 能 → 空间）：
  地形（螺旋路 / 献祭池）、物品（9 只）、世界规则（4 条）、能力（幸运儿 / 勺子 / 渡劫者）、
  异空间（曲速泡 / 死境之门 / 无限空间），另含 F 步探针清理、G 步收尾。
- 异空间的方案：讨论稿见 `docs/DESIGN-CONTAINMENT-SPACES-2026-12-25.md`（§三 7 问已答）；
  死境之门/无限空间各自计划见 `PLAN-CONTAINMENT-DEATH-GATE-2026-12-26.md` / `PLAN-CONTAINMENT-INFINITE-SPACE-2026-12-26.md`。
- R4 之后：收容关卡（C-1~C-5b）见 `docs/PLAN-CONTAINMENT-LEVELS-2026-12-27.md`。
- 单位型收容物已有 7 只，不再重做。
- 支线：R1/R2/R3 重构（地形 / 世界规则 / 物品层）均已完成（细节见各 `PLAN-*-REFACTOR-2026-12-20.md`）。
- 其它参考：`docs/AUDIT-CONTAINMENT-CONFLICTS-2026-12-22.md`（规则冲突）、
  `docs/DESIGN-CONTAINMENT-WORLD-RULES-2026-12-24.md`（4 条世界规则）、
  `docs/DESIGN-CONTAINMENT-BATCH2-2026-12-23.md`（第二批 5 只物品）、
  `docs/HANDOVER-CONTAINMENT-2026-12-23.md`（2026-12-23 交接）、
  `docs/HANDOVER-CONTAINMENT-REFACTOR-2026-12-20.md`（R4 出处）。

---

## 一、进度表

> 四步都已完成。详细的「做了什么、踩了什么坑」留在原表的「状态」格里，这里只留一行结论。

| 步骤 | 一句话 | 状态 |
|---|---|---|
| **0. 方案定稿** | 4 条口子：世界规则走 `subRules`、其余走 `units: []` 模块；能力挂给谁由能力自己定；不做假收容物；探针跑通后清掉 | ✅ 2026-12-21（§2） |
| **A. 骨架：模块允许没有兵种** | `ContainmentModule` 形状 + `assembleContainment()`；`UnitTypeDef.seat` 取代手写席位表 | ✅ 2026-12-21 |
| **B. 地形型 · 螺旋路** | 地形型收容物 + 高度/爬坡钩子 + 走满 10 格放收容物 + 改相邻格 | ✅ 2026-12-21（§七） |
| **B2. 地形型 · 献祭池** | 地形型收容物 + 能力挂地形 + 收割者 + 异常场 | ✅ 2026-12-22 |
| **C. 物品型（9 只）** | 万能药瓶 / 法棍 / 甜味空气糖 / 占据面具 / 烤面包机 / 动力装甲 / 现实稳定锚 / 弹力球 / 资料卷 | ✅ 2026-12-23（`PLAN-CONTAINMENT-ITEMS-2026-12-22.md`、`DESIGN-CONTAINMENT-BATCH2-2026-12-23.md`） |
| **D1. 半衰期** | 每方回合开始（收入结算后）资源减半；能力深度 50 + 城格逐格检索裁决 | ✅ 2026-12-24、2026-12-25 补能力 |
| **D2. 破晓之时** | 回合开始脚下不是城/建筑 → 吃 50% 无视护甲；因此死的变凝胶团块 | ✅ 2026-12-24 |
| **D3. 常态** | 连续 10 圈无时代升级/种类新高 → 每圈召唤 1 只未进场收容物 | ✅ 2026-12-24 |
| **D4. 死亡终结** | 死亡前拦截（深度 66）+ 身后事状态 → 疯癫度超限转「死者」阵营 | ✅ 2026-12-24 |
| **E. 能力型（3 只）** | 幸运儿（不可选 + 随机重抽）/ 勺子 / 渡劫者；见 §九 | ✅ 2026-12-25 |
| **F / G. 探针清理、收尾** | 删三条验收探针；ROADMAP 更新；`npm run ci` 退出码 0 | ✅ 2026-12-25 |
| **H. 异空间类** | 讨论稿 `DESIGN-CONTAINMENT-SPACES-2026-12-25.md`；三只已落地：曲速泡 / 死境之门（`PLAN-CONTAINMENT-DEATH-GATE-2026-12-26.md`）/ 无限空间（`PLAN-CONTAINMENT-INFINITE-SPACE-2026-12-26.md`） | ✅ 2026-12-26 |

**E 步（能力型）明细**（方案细节 §九；口径：只出能力、`units: []`；深度 幸运儿 69 / 勺子 777 / 渡劫者 201；挂法 幸运儿=当前血量最低，勺子/渡劫者=纯随机非建筑；不排除已带能力的）：

| 步骤 | 一句话 | 状态 |
|---|---|---|
| 幸运儿 · 不可选 | 敌人视野里能打到的目标 >1 时不能选幸运儿当主目标（`canAttackTarget`） | ✅ |
| 勺子 | 回合开始失 1 血 + 上限 −1（到 0 即死）；被敲死 → 最近单位 / 跨图随机 | ✅ |
| 伤害来源上下文 | 伤害出口统一带「来源名」（`sourceName`），只加信息不改行为 | ✅ |
| 渡劫者 | 雷/电来源降 1 + 回 10；回合开始 +1 层引雷；回合结束按层数 n 打 10×n²（覆盖格） | ✅ |
| 随机数收口 | `rng.ts` 唯一入口 `roll`；`hashPick` / `aiNoise` / `nextRandom` 等全改调它 | ✅ |
| 幸运儿 · 随机重抽 | **动作后置校验**（`ai-action.ts` 的 `aiNextCheckedAction`）：被否 → 不执行 + 推进种子 + 记 rejected + 重抽，上限 1000 | ✅ 2026-12-25 |
| 附 · 上帝模式「细则修改 · 能力管理」 | 「物品增删」改名细则修改；能力管理弹窗（草稿+完成）；先天后天一视同仁；搜场上能力 | ✅ 2026-12-25 |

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

### 螺旋路（B 步）拍板追加（2026-12-21 晚）

8. **高度走钩子**：核心加"单位高度"钩子（`unitHeightAdjust` + `unitHeightOf`），不往 `Unit` 加具名字段；值放 `unit.custom['spiral:height']`。
9. **顺时针/逆时针**：最小外接正方形中心 + 方位角变化；跨中心那一步沿用该单位之前的累计方向。
10. **10 格计数**：每只单位各自数；触发后**清 0 重新数**。
11. **中途离开**：路径（含落脚格）出现非螺旋路 → 高度修正 + 计数一起清零。
12. **未进场 = 扫描全场（所有棋盘的地块 + 单位 + 地上和背包里的物品 + 已生效的世界规则）找不到它**（不是"包开没开"——包一开所有定义表都填满，那叫"引擎里有"不叫"进场"）；**不维护"已放出"标记**（死了/被清理掉就再放）；每次触发**只随机放一只**（不要全放出来）。
13. **"第一次进场"口径**：每次从**外部**进来都调；单位自己在场上复制/增殖/分裂/孵化**不算**。生成入口加 `source?: 'internal'|'external'`，**缺省 = internal**（只有真正外部放的才写 external；关卡增援 = 内部）。
14. **"改成自己"**：相邻随机一格只排除越界与已是螺旋路；城格、桥照改（后果见 §七）。
15. **世界规则型收容物放出** = `api.setRuleOn`。
16. **螺旋路数值 = 平原**（cost 1 / def 0 / height 0 / vision 0），除异常效应外无任何不同。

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
| `src/core/containment/common/merge-hooks.ts` | 多收容物同名钩子的合并（值钩子串联、无值钩子逐个调；`VOID_HOOKS` / `ANY_TRUE_HOOKS` 里已含 `onRuleEnabled`、`onRoundEnd`、`onWorldEvent`、`rejectEffect`、`interceptDeath` 等） |
| `src/core/containment/manual-unlocks.ts` | 规则书解锁表：`units` 兵种列锁、`terms` 机制词条锁；`manualNotes` 的锁写在 `index.ts` 行尾 `<!-- unlock: … -->` |
| `src/core/containment/proving-rule.ts` | 子条目清单（`CONTAINMENT_SUB_RULES`：半衰期 / 破晓之时 / 常态 / 死亡终结）；原名「验收探针」，三条探针已清（F 步，2026-12-25） |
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

---

## 七、B 步详细设计 · 螺旋路（地形型收容物，第 8 只）

> 这一节是 B 行的展开（2026-12-21 晚，作者口述规则 + 讨论定稿）。
> 动手前先读这一节；进度只回 §一 B 行看。

### 7.1 规则（作者定）

1. **地形** `spiral-road`「螺旋路」：**和平原完全一样的数值**（cost 1 / def 0 / height 0 / vision 0），
   只有名字、单字、颜色不同；`passage: 'ground'`、`owner: 'containment'`、`boards: ['earth']`。
   除了下面的异常效应没有任何不同。
2. **单位高度**（不是地形高度，是**单位自己**的高度修正）：
   - 单位站在螺旋路上、**逆时针走 1 格** → 这个单位的高度修正 **+1**；
   - **顺时针走 1 格** → **−1**；
   - "高度"影响**所有和高度有关的东西**（步耗爬坡、射程高差、视线遮挡）——不另行筛选。
3. **顺时针/逆时针**：以"这一片**连续螺旋路**的**最小外接正方形**中心"为圆心，看单位这一步
   从 A 格到 B 格的方位角变化判顺逆；**跨中心的那一步沿用这个单位之前的累计方向**
   （之前顺就顺、逆就逆、0 就 0）；第一次走、没有之前方向时算 0。
4. **10 格计数**：每只单位**各自数**在螺旋路上走了几格；**满 10 格触发**：放出一只**未进场**的收容物
   + 把**相邻随机一格**改成螺旋路；触发后**计数清 0 重新数**。
5. **中途离开**：这次移动的**路径上（含落脚格）**出现非螺旋路 → 这个单位的高度修正 + 计数清零。
6. **只有地面单位触发**；飞行单位（空中层）不受影响。
7. **"未进场"**：扫描全场（所有棋盘的地块 / `state.units` 里有没有这个兵种 / `state.drops` 和单位背包里的物品 /
   单位 `extraAbilities` 与在场兵种的 `abilities` / `state.config.expansionIds` 里已启用的规则）——**地图上找不到 = 未进场**。
   **不维护"已放出"标记**（放出来就在场了、扫描得到；死了/被清理了扫描不到就再放）。每次触发**随机放一只**。
8. **放出时"去哪"由收容物自己定**：核心加一个"**外部纳入**"时机（见 7.3），
   收容物自己声明"第一次进场时去哪"（单位挑位置、物品决定掉哪、能力挑单位挂、地形改格、世界规则走 `api.setRuleOn`）。
9. **"改成自己"**：相邻随机一格只排除**越界**与**已是螺旋路**；城格、桥、水、山、有单位的格**都照改**。
10. **"第一次进场"的口径**：**每次从外部进来都调**；单位自己在场上复制/增殖/分裂/孵化**不算**。
    （例如蜡像增殖、鸡人产卵、雕像粉末复活、海鳗复活……都是内部；玩家/事件/螺旋路生成的算外部。）

### 7.2 核心改动（4 处，都是"加钩子/加可选参数"，不改既有规则行为）

| # | 改什么 | 为什么 | 没扩展时 |
|---|---|---|---|
| ① 单位高度钩子 | `ExpansionHooks` 加 `unitHeightAdjust?({state, unit, base}) → number`（缺省 0）；`rules.ts` 加 `unitHeightOf(s, unit) = 地形高度 + 扩展修正`。把三处读高度的地方改读它：步耗（`stepCostAdjust` 调用点，`rules.ts:1588` 一带，把单位传进去）、射程（`rangeHeightAdjust`，`rules.ts:1620`）、视线（`terrainBlocksSight`，`sight.ts:193`，要传观察者单位） | 让"单位高度"真的存在并影响所有高度相关规则 | 修正 0 = 与今天完全一样 |
| ② 逐格移动通知 | `ExpansionHooks` 加 `onUnitStep?({state, unit, fromX, fromY, toX, toY})`（或复用现有钩子形状）；`doMove` 的 `movePath`（`rules.ts:7413` 已算出逐格坐标）逐格发给扩展 | 顺/逆时针要逐格判；"中途离开"要判路径上的每一格 | 不挂 = 空操作 |
| ③ 外部纳入钩子 | `ExpansionHooks` 加一组"从外部纳入"的时机（放在 `onUnitSpawned` / `onRuleEnabled` 旁边）：单位 `onUnitEnteredFromOutside`、物品 `onItemPlacedFromOutside`、地形 `onTerrainPlacedFromOutside`、能力 `onAbilityAttachedFromOutside`、规则 `onRuleEnabledFromOutside`。**收容物模块**上声明"我进来时去哪" | 螺旋路放出收容物时、收容物自己决定去哪 | 不挂 = 空操作 |
| ④ `source` 可选标记 | 给"生成单位"的入口加可选参数 `source?: 'internal' \| 'external'`，**缺省 = internal**（少改——只有真正从外部放的才显式写 `'external'`，如螺旋路放出；关卡增援沿用缺省 = 内部） | 区分"外部召唤"与"自己增殖" | 缺省 = 今天的行为 |

> ① 存值：`unit.custom['spiral:height']`（`Unit.custom` 是既有扩展沙盒，不给 `Unit` 加具名属性，**不改存档结构**）。
> ② 计数/方向：`unit.custom['spiral:steps']` / `unit.custom['spiral:lastDir']`——同样在 `custom`。

### 7.3 "外部纳入"钩子的形状（③ 的展开）

- 收容物模块（`ContainmentModule`）新增可选字段 `onFirstEnter?: ...` / 或模块自己挂到 `hooks` 上。
- 时机：单位/物品/地形/能力/规则**第一次被外部弄进这一局**时调一次；**自己增殖的不调**（④ 的 `source` 区分）。
- 落地分四种（由收容物自己选）：单位 → 自己挑位置 `api.spawn`；物品 → 自己决定 `state.drops.push({x,y,fromType:'item:<id>'})`；
  能力 → 自己给某单位 `extraAbilities` 加 id；地形 → 自己改格 `api.patchTerrain`（或直接改 tile）；
  世界规则 → `api.setRuleOn(s, 规则id, true, by)`。
- 螺旋路触发时做的事：检索所有未进场收容物 → 随机挑一只 → 调它的"外部纳入"钩子。

### 7.4 收容包内新建（`src/core/containment/spiral-road/`）

| 文件 | 内容 |
|---|---|
| `data.ts` | `SPIRAL_ROAD = 'spiral-road'`；`SPIRAL_ROAD_DEF: TerrainDef`（数值照平原） |
| `geometry.ts` | 纯函数：`spiralRoadCenter(cells)`（连续螺旋路 → 最小外接正方形中心）、`dirOf(from, to, center, lastDir)`（方位角变化 → +1 逆 / −1 顺 / 0，跨中心沿用 lastDir）、`isContinuous` |
| `hooks.ts` | `onUnitStep`：判方向改 `spiral:height` 与 `count`；到 10 触发「放出 + 改相邻一格 + 清 0」；路径含非螺旋路 → 清三键；飞行单位跳过 |
| `index.ts` | 模块形状：`SPIRAL_ROAD_MODULE = { units: [], terrainDefs: [SPIRAL_ROAD_DEF], hooks }`，放进 `CONTAINMENT_MODULES`（A 步已支持） |
| `index.ts`（收容包） | `manualNotes` 补「## 螺旋路」一条（带 `<!-- unlock: … -->`）；`containment/README.md` 增一行 |

**关卡**：在收容关卡里用现有 `terrain` 事件/地图把螺旋路刷进去——`LEVEL_TERRAINS` 从地形定义自动派生（R1 已做），无需改白名单。

**"未进场"检索**（`containment/spiral-road/release.ts`）：扫描全场——所有棋盘 `tile.terrain` 集合、`state.units` 兵种集合、`state.drops` + 单位背包物品 id 集合、单位 `extraAbilities` + 在场兵种 `abilities` 集合、`state.config.expansionIds` 已启用规则集合；候选的某一项不在对应集合里 = 未进场。
**美术**：螺旋路照抄平原（不写 `color`/`info`；`angled-board.ts` 的 `TERRAIN_ART` 给 `'spiral-road'` 注册 `paintPlainArt`）。

### 7.5 验收（B 行"如何验收"的展开）

新增 `scripts/tests/packs/spiral-road.test.ts`（守规则、不钉数值）：
1. 螺旋路能站/能走（`canStandAt` / `stepCostInto` 与平原同价）。
2. 逆时针走 1 格 → `unitHeightOf` +1；顺时针走 1 格 → −1；两种方向都走对时高度归回。
3. 高度异常真的影响高差（E 爬坡 / 射程）——用 `unitHeightOf` 与外层结果断言，别钉死具体数值。
4. 在螺旋路上走满 10 格 → 触发一次：有未进场收容物被放出（检索 → 它的钩子被调）、旁边一格变成螺旋路、计数清 0。
5. 路径（含落脚格）出现非螺旋路 → 高度修正与计数清 0。
6. 飞行单位在螺旋路上走 → 高度不变、计数不涨。
7. 无扩展时的核心行为不变（`unitHeightOf` 无钩子 = 地形高度）。

### 7.6 不做的（B 步）

- 地图生成器认螺旋路（新地貌）——关卡手动刷即可。
- "已放出"持久标记——按作者口径，不维护（检索不到就是未进场）。
- 城格/桥的额外保护——**照改**（作者明确要）。

### 7.7 城格/桥照改的后果（作者已拍板，写下来备查）

- **城格**：`cityId` 留在格子上（这座城仍是这座城），但 `terrain` 从 `'city'` 变成 `'spiral-road'`——
  这一格不再有城格的地形数值、AI 不再把它当城格、`sight.ts` 不再跳过它（城格原本永不挡视线）。
  等于"这座城的 2×2 占格里被挖了一角"。**照作者口径照改，不改任何保护。**
- **桥**：`bridge` 字段还在（`bridgeAt(tile)` 仍返回桥），`surfaceTerrain` 仍返回 `'bridge'`；
  只是真实地形（河床）从 `'water'` 变成 `'spiral-road'`。陆军走桥照旧；桥塌了
  `removeUnitBridge` 之后会露出螺旋路而不是水。**照样改。**
- 改法是直接写 `tile.terrain`（不走 `patchTerrain`，它会跳过城/桥且到期还原）。


### 7.8 从外部进场时的落点（2026-12-22）

收容物自己声明落点（`containment/placement.ts` + `placement-hooks.ts` 挂的 `onUnitEnteredFromOutside`）：

| 收容物 | 落点 |
|---|---|
| 巨型海鳗 | 最大的水域（连通分片取最大）；没水域 → 随机空地；都没 → 统一兜底 |
| 瘦长鬼影 / 雕像 / 蜡像 / 否决人类 | 一块没被任何一方视野覆盖到的陆地（随机） |
| 老人 / 蜥蜴 | 城市附近（城周 2 格）→ 没城市看建筑物（`category === 'building'` 单位周）→ 都没看非收容物单位周 |
| 所有保底 | **随机一个位置**（不管是不是空地、有没有单位）——作者 2026-12-22 |

「同一只收容物的多种形态」用兵种定义上的 `traits['containment:anomaly']` 标识（否决人类和卵都写 `chicken-human`）：
候选按它去重，扫描时任一形态在场 = 这一只收容物在场。

### 7.9 螺旋路「反侦察」（2026-12-22）

- 玩家 / AI 看到螺旋路 = **平原**（任何一方视角都不例外）；只有上帝关雾全图视角（`reveal === true`）才看到真身。
- 实现：核心加一个 `ExpansionHooks.hideTerrain`（返回 `Terrain | undefined`，`playerView` 在 `reveal === false` 时对每个格问一遍；`mergeHooks` 登记为「先到先得」）；**记忆地形**（浓雾蔽野 `mem.tilesByBoard`）也走同一个钩子，记录成平原。
- 真身 `tile.terrain` 不动：规则 / 移动 / 可见性 / AI 都照旧按螺旋路算；只是"看到的地形"改了。

---

## 八、B2 步 · 献祭池（第二只地形型收容物）+ 能力挂地形（2026-12-22）

> 注：本节是 12-22 白天版。之后的修订（死亡时机改 turn 末、即死深度 1、异常场、收割者改飞行）
> 见 `AUDIT-CONTAINMENT-CONFLICTS-2026-12-22.md` §0。

### 8.1 规则（作者 2026-12-22 定）

1. 地形 `sacrifice-pool`「献祭池」：`passage: 'both'`（地面单位 + 水上单位都能通行）；其余照平原；
   **只有地面单位**踩上/路过立刻死（水上、空中不受影响）；「路过」= 路径中间格也算（用 `onUnitStep` 逐格判）。
2. 一片连续献祭池连续 3 回合没杀死单位 → 随机往 1 格扩散；连续 9 回合没杀死单位 → 在随机 1 格献祭池上
   生成「收割者」；合并成一片时计数取较大者；**死在献祭池格上**（谁杀的都算）→ 这一片计数清零。
3. 收割者走过的地形都变成献祭池。收割者是**飞行单位**（2026-12-22 改）→ 天然不被献祭池吞，不需要「收割者豁免」特判；生成时只挑空的献祭池格。
4. 收割者数值对标邪龙王基础值（`fantasy/packs.ts` 的 `evil-dragon-king`）：move 2 / atk 40 / armor 8 /
   maxHp 190 / range 4 / vision 11；不要魔攻/魔抗/元素/技能。它是地面单位（不是飞行）。
5. 地形效果的「每回合拍一次」用**地形级钩子** `TerrainHooks.onRoundStart`（作者走 A）：
   每种正在用的地形调一次，**走完一圈（`s.round` 刚 +1）时调**，`unit` 传 `null`。

### 8.2 能力挂地形（路 2，作者 2026-12-22 定）

- `AbilityDef` 加 `mount?: 'unit' | 'terrain' | 'both'`（缺省 `'unit'`，旧能力一个不改）；
- `AbilityDef` 加 `terrainHooks?: TerrainAbilityHooks`（`onEnter` / `onRoundStart` / `onUnitKilled`）——
  `hooks` 是单位向的，不收地形钩子，所以另起一个字段；
- `TerrainDef` 加 `abilities?: string[]`（写能力 id，和兵种 `abilities` 一个写法）；
- `src/core/terrain-ability.ts`：地形调用器（只调 `mount` 是 `terrain`/`both` 的能力；
  `onEnter` 在落脚处调、`onRoundStart` 在圈末调、`onUnitKilled` 接到 `onUnitKilled` 扩展钩子旁边）；
- 献祭池的能力 `sacrifice-pool-harvest` 就挂在 `SACRIFICE_POOL_DEF.abilities` 上，
  它用 `terrainHooks.onEnter` 杀人、`onRoundStart` 计数/扩散/出收割者、`onUnitKilled` 清零。
- 收割者「走过改地形」没走能力钩子（能力钩子管不了改地形），走 `hooks.ts` 的 `onUnitStep`。

### 8.3 验收

`scripts/tests/packs/sacrifice-pool.test.ts` 8 条：踩池即死 / 飞行不受影响 / 路过也死 / 3 回合扩散 /
9 回合出收割者 / 收割者改地形且自己不死 / 死在池上清零 / 地形能力被调用。

### 8.4 多形态归并（方案 A，2026-12-22）

- 给 `TerrainDef` 也加扩展沙盒 `traits`（和 `UnitTypeDef.traits` 同款）；**每种形态**（单位/地形/物品/能力/规则）
  都能用 `traits['containment:anomaly']` 写下它属于哪一只收容物。
- 献祭池地形 + 收割者都写 `containment:anomaly: 'sacrifice-pool'` → 归成**同一只**（收割者是献祭池地形的衍生物）。
- 候选清单按 anomaly id **去重成一条**（`forms` 记下全部形态；地形优先当主形态，`id`/`name` 取它）；
  扫描"在场"：**任一形态在场 = 整只在场**（只放献祭池地形，或只放收割者，整只都算在场、螺旋路不会再放）。
- 验收：`spiral-road.test.ts` 加一条（献祭池+收割者合并一条、收割者不单独算、任一形态在场整只在场）。

---

## 九、E 步 · 能力型收容物方案（2026-12-25）

### 9.1 共同口径（作者定）

- **形式**：只出能力（模块 `units: []`、`abilities` + `hooks`）。进场时把能力挂到目标单位 `unit.extraAbilities`（后天永久能力，存档字段）。
- **挂给谁**：幸运儿 = 当前**血量最低**的单位（并列随机挑一个）；勺子、渡劫者 = 纯随机挑一个非建筑单位（`category !== 'building'`）。**不排除已带能力的单位**。
- **信息深度**：幸运儿 `69`、勺子 `777`、渡劫者 `201`、引雷状态 `201`。
- **进场**：走「外部纳入」口子（`releaseIntoMatch` / `onAbilityEnteredFromOutside`），能被螺旋路/资料卷/常态召唤；关卡也可安排。
- **不改存档形状**（`extraAbilities` 已是存档字段；引雷是新注册状态）。

### 9.2 幸运儿 · 不可选（视野里多目标时不能选它当主目标）

- 规则：某个敌人**视野内能攻击到的敌方单位数 > 1** 时，不能选幸运儿当主目标；只剩幸运儿一个照常能打。
- 做法：能力 `hooks.canAttackTarget`（修仙「留食」同款口子）；AI 攻击候选 `attackableTargets` 自动过滤；界面高亮跟着变。
- 核心补一个给能力用的纯查询：某单位视野内能打到的敌方单位数（收容包不能 import rules）。
- 不拦溅射/范围技能（不是「选目标」）。

### 9.3 勺子

- 回合开始（单位所属方回合开始）：失去 1 点生命（走统一伤害出口）+ 最大生命上限 −1（永久）。
- 生命上限减到 **0 就死**——需要核心确认「减 `maxHpBonus` 到负 / 上限归零即死」的路径（现有只有加的先例）。
- 死亡转移：被勺子敲死的单位 → 同图曼哈顿距离最近的单位（不分阵营、不排除已带能力的）；同图没有其他单位 → 随机跨图单位；都没有 → 能力消失。挂「死亡」钩子（`onUnitKilled` 类）。
- 纯能力不是状态：不能被净化、不显示负面图标。

### 9.4 伤害来源上下文

- 伤害出口（`hurtUnit` / `hurtPhysical` / `api.hurt` / `c.hurt`）统一多收一个来源描述 `{ kind, name }`；**不传 = 空名**（照旧、不算雷/电）。
- 落点：单位普攻/反击取兵种名；技能取技能名（掌心雷、五雷正法）；状态 tick（`tickStatuses`）把状态 id/名放进 `StatusTickCtx` → 状态 `c.hurt` 自动带状态名；地形钩子/地形能力/法术场取地形名/能力名/场名；能力直伤/物品取能力名/物品名。
- 约 50 处 `hurt`/`hurtPhysical` 调用：能自动带的自动带，手写的逐个补；**只加信息不改行为**。

### 9.5 渡劫者

- 来源名含「雷」或「电」才算（来源名来自 §9.4 的伤害来源上下文）；无主不算。
- 降到 1：所有来源、物理法术都算；**护盾之后**；被盾全吃掉 → 不触发降 1、不回血、不清引雷。走「即将掉血前」减伤钩子（深度 201）。
- 回 10 血：真的因雷/电掉血才回（守「不能治疗」）。
- 状态「引雷」：深度 201、`noDecay`；回合开始 +1 层；**回合结束**（单位自己）按层数 n：自己吃主伤害 10×n²（物理、吃护甲）+ 圆心自己那格、半径 n 的覆盖格内**所有单位（不分阵营）**各吃一份 10×n²。覆盖格复用 `strikeCoverCells`（图、圆心、半径、非直线），不走 `splashVictims`（它只打敌方、按比例）。
- 被雷/电实际造成伤害后：清空引雷。

### 9.6 随机数收口

- 现状三份：`rng.ts` 的 `nextRandom/nextInt`（推进种子，调用方有的写回 `s.seed` 有的不写）、`rules.ts` 私有的 `hashPick` + 糖果里的同公式副本 + `c.api.hashPick`（不推进、纯算）、`ai.ts`/`ai-v3.ts` 各一份 `aiNoise`（不推进、纯算）。另有 `lootHash`、钥匙掉落公式。
- 收口：`rng.ts` 只出**一个入口函数**，统一管：抽什么（整数/比例/抽几个）、**写不写回 `s.seed`**、**重抽拦截器**（抽出的数不想要 → 换下一个再抽，直到通过或到上限）。
- 所有调用点改调它；**公式不改，结果逐位不变**；原本不写回的保持不写回。

**随机数收口 · 收尾记录（2026-12-25）**

- `src/core/rng.ts` 现只出**一个入口函数** `roll(s, spec)`：`spec.kind` 四态——`advance`（推进种子，float/int）、`hash`（按 seed+turn+salt，不推进）、`noise`（按 seed+turn+log 长度，不推进）；老名字 `nextRandom` / `nextInt` / `hashPick` / `aiNoise` / `nextRandomValue` / `lcgStream` 都是调它的薄包装。旧公式逐位搬过来，**一个字没改**。
- 拦截器 `setRollVeto(fn | null)` 挂在唯一入口里（给「抽出的数不想要 → 换下一个再抽」这类需求留的口子，最多 `ROLL_MAX_ATTEMPTS = 1000` 次后停）。现在没有人用它（幸运儿的随机重抽走的是「动作后置校验」，见 §9.7）。
- 搬走的副本：`rules.ts` 私有 `hashPick` + `lootHash`（→ `fnv1a`）+ 一档箱给钥匙公式（→ `keyDropRollRand`）、`candy/effect.ts` 的 `hashPick` 副本、`ai.ts` / `ai-v3.ts` 各一份 `aiNoise`（现 `export { aiNoise }` 转出口）、`wax/art.ts` 与 `statue/art.ts` 的 hashPick 副本、`mapgen.ts` 的 `makeRng`（→ `lcgStream`）。`draft.ts` / `setup.ts` 的纯种子抽取改 `nextRandomValue`；`eel` 的随机整数改 `nextInt`。
- 逐位验证：新旧公式对比 200 组 0 处不同；`lcgStream` 对比 0 处不同；拦一次的结果等于第 2 个数；全拦时停在 1000 次并正确停。`test:rules` 1968 项 + 搜打撤 38 项全绿。
- 没搬的（纯杂项、无「换一个再抽」余地，留原地）：`wax/art.ts` / `statue/art.ts` / `roguelike/runner.ts` / `ai-meta.ts` 的 FNV 字符串哈希、`roguelike/contracts.ts` 的 `(n+1)*2654435761^0x9e3779b9`、`seasons/field.ts` 的温度扰动哈希；`setup.ts` 的 `randomSeed()` 是 UI 生成开局种子用的 `Math.random`（进 `state.seed` 前的源头，不算规则随机）。
- `probe:agreement` 现状：旧基线 `baselines/ai-*.ts` 早过期（import 的 `heroSkillsOf` / `navigable` 已删），收口前后都会报「12 片失败」——不是这次改坏的；要跑一致率得换一个能加载的新基线。
- `npm run manual` 已重生成（无 diff）。

### 9.7 幸运儿 · 随机重抽（原计划编号 S6）

**口径（作者 2026-12-25）**：敌人 AI 的动作若让敌人靠近幸运儿 / 幸运儿掉血 / 幸运儿进敌人视野 / 幸运儿进敌人射程 → 重抽（换下一个随机数）；不执行被否定动作；只看一步；每回合最多 1000 次。

**落地（2026-12-25 晚改成「动作后置校验」，作者定）**：
- 口子 = 核心 `src/core/ai-action.ts` 的 `aiNextCheckedAction(s, engine, budget, rejected)`：
  - 调 `engine.aiNextAction` 拿一个动作 → 问 `luckyActionVeto`（`containment/lucky/veto-hook.ts`，收容包注册）「这个动作能不能要」；
  - 能要 → 原样返回；
  - 不能要 → **不执行** + `s.seed = nextRandom(s.seed).seed`（推进一次随机种子）+ `rejected.add(aiActionKey(a))` + 让 AI 重抽；
  - 最多 1000 次（`LUCKY_REROLL_MAX`），到上限返回 `null`。
  - 覆盖：v1 / v3 / v4 / v5 / 空壳 都经过 `aiNextAction`；单兵 AI 接管层（`nextClaimedAction`）也在里面 → 之前「候选组钩子」漏掉的缺口补上了。
  - 调用方都改走它：`src/main.ts`（AI 循环）、`src/roguelike/battle-screen.ts`、`src/ui/level-editor.ts`、`scripts/sim-ai.ts` / `bench.ts` / `diag-mechanics.ts`。
  - 不在范围：网络内核（`netNextAction`）。
- 判断全在 `containment/lucky/reroll.ts` 的 `candidateVetoed`（四种被否，同前）：`MOVE` 走完更近 / **新**进视野 / **新**进射程（本来就看得到、够得着的，不算）；`ATTACK` / `HERO_SKILL` / `USE_DEVICE` 以幸运儿为目标。同阵营的幸运儿不算「敌方幸运儿」。
- 每回合 1000 次预算：`vetoLuckyAction` 每否一次扣一次；`LUCKY_HOOKS.onTurnStart`（收容包钩子）清零。
- 代价（知情）：推进种子是**全局副作用**——这一局此后的随机（掉落 `fnv1a` 里带 seed、收容物落点 `hashPick`、海鳗/口袋次元的 `nextRandom`）都会跟着变。这正是「换下一个随机数」。
- 删掉的旧东西：候选组钩子（`reroll-hook.ts`、`ai.ts`/`ai-v3.ts` 里那两行 `pickLuckyReroll`）；核心 AI 挑候选时不再问收容包。
- 与「不可选」（`abilities.ts` 的 `canAttackTarget`）的分工：「不可选」管视野里多于 1 个能打的目标时不能选幸运儿当主目标；「随机重抽」把会靠近/打到幸运儿的动作否掉。
- 测试：`scripts/tests/packs/lucky-veto.test.ts` 9 项；`test:rules` 1977 项。
- **未做**：动作一致率没跑（`probe:agreement` 的默认旧基线已过期，一直「12 片失败」；要跑得换新基线）。

---

## 十、交接（2026-12-25 写；异空间已于 2026-12-26 全部做完，本节留档）

> 本节是 2026-12-25 的交接原样，**已完成、不要当待办**：三只异空间收容物（曲速泡 / 死境之门 / 无限空间）
> 已落地，见 `PLAN-CONTAINMENT-DEATH-GATE-2026-12-26.md` / `PLAN-CONTAINMENT-INFINITE-SPACE-2026-12-26.md`。

**当时的下一步**：「异空间」类收容物（R4 新加的一类）。

### 10.1 已经做完的（不用重做）

R4 五种形式里前四种全部跑通：**地形 / 物品 / 世界规则 / 能力**（细节见 §一、§七~§九 与各子文档）。
`Containment` 分支最新 HEAD 是 `b21ed6a3`（含「幸运儿随机重抽」的动作后置校验）；`npm run ci` 上一轮退出码 0。
`docs/ROADMAP.md` 的「下一棒」已指向本类。

### 10.2 异空间类要做什么（先读讨论稿）

- 讨论稿：**`docs/DESIGN-CONTAINMENT-SPACES-2026-12-25.md`**（这是入口，先读它）。
- 一句话：把「口袋次元」那种**一张懒创建的新棋盘**变成收容物的一种**形式**，独立成收容物模块。
- 要补的核心缺口：**`ContainmentModule` 目前没有「一张图」这一格**（只有 units / abilities / unitAi / marks / terrainDefs / items）。讨论稿 §2.1 建议加 `spaces?: SpaceDef[]`，汇总进 `CONTAINMENT.spaces`（这样规则书、未进场候选扫描、地图列表都能顺着它走）。
- 现成能用的机制：`state.boards[id]` 塞 `Board`（懒创建）、跨图改 `u.board/x/y`（过 `askDisplaceGate` + `notifyDisplaced`）、`onTurnStart` / `extraVisionBoard` / `on...EnteredFromOutside`、`state.boards` 本来就在存档里（**不用改存档形状**）。
- 不改的东西：**不动口袋次元 / 恐怖老人**（先保留现状）。

### 10.3 待拍板的 7 个问题（讨论稿 §三）

| # | 问题 | 建议 |
|---|---|---|
| 1 | 异空间怎么装进组装车间：加 `ContainmentModule.spaces` 还是普通模块自己在钩子里建图 | **加字段**（成为可被扫描/进规则书/未进场候选的一种形式） |
| 2 | 怎么「进」异空间：收容物自己的技能/光环/钩子 / 踩入口地形/物品 / 回合开始随机吸人 | 由这只收容物的**能力**定 |
| 3 | 怎么「出」异空间：定时吐回 / 里面清光敌人就回 / 死掉就算 / 玩家自己走出口 | 待定（老人的脉冲+回归都现成） |
| 4 | 里外互不互见 | 默认按图不可见；要全景再 `extraVisionBoard` |
| 5 | 建图为空时显不显示在图列表 | 建了才出现（现状） |
| 6 | 口袋次元要不要挪出来独立 | **不动**（避免改既有收容物） |
| 7 | 异空间里的单位算不算「在场」 | 扫 `state.units` 就够 |

**新窗口开工顺序建议**：① 先把讨论稿里的 7 个问题找作者拍板（尤其是 1 和 2）；
② 按拍板结果加 `spaces` 字段（`ContainmentModule` + `CONTAINMENT` 汇总 + `ANOMALY_MAIN` + 未进场候选扫描）；
③ 写第一只异空间收容物；④ 跑 `test:rules` / `test:ui` / `manual`。

### 10.4 这个窗口最后改的东西（备忘）

- **幸运儿随机重抽**最终落地为「**动作后置校验**」（不是候选组钩子，也不是 rng 拦截器）：
  - 口子：`src/core/ai-action.ts` 的 `aiNextCheckedAction(s, engine, budget, rejected)`；
  - 收容包判断：`containment/lucky/reroll.ts` 的 `vetoLuckyAction`（通过 `containment/lucky/veto-hook.ts` 注册）；
  - 调用方：`main.ts` / `roguelike/battle-screen.ts` / `ui/level-editor.ts` / `scripts/sim-ai.ts` / `bench.ts` / `diag-mechanics.ts`。
  - 已知限制：网络内核（`netNextAction`）不走这个口子。
- 随机数收口：`src/core/rng.ts` 唯一入口 `roll`；`hashPick` / `aiNoise` / `nextRandom` 等全是薄包装；`setRollVeto` 是预留口子（现在没人用）。
- E 步结束时 `test:rules` 1977 项、搜打撤 38 项全绿、`lucky-veto.test.ts` 9 项满绿、`npm run manual` 无 diff。
- 没做：动作一致率（`probe:agreement` 的旧基线早已过期，一直「12 片失败」，要换新基线再跑）。
