# 世界规则重构（R2，2026-12-20 立）— 扩展包可以拆成「子条目」，对局中途也能开关包

> **进度只看第一节的进度表**；每做完一步就改它。  
> 这份文档写"要做什么、怎么验收"，为什么这么做见 §2 的几条拍板。  
> 相关：`docs/HANDOVER-CONTAINMENT-REFACTOR-2026-12-20.md`（R2 的出处）、  
> `docs/PLAN-TERRAIN-REFACTOR-2026-12-20.md`（R1，2026-12-20 已做完）、  
> `docs/ROADMAP.md`（总看板）、`AGENTS.md` 二·五（重构期规矩）。

---



## 一、进度表（**只看这一节就够了**）

**总目标**：让「世界规则」能**单独开**，也能**对局中途开关**。判据一句话：
> 一个扩展包里的子条目（一条规则）可以只开这一条进对局；
> 对局中途也能用**一个正式 Action** 把任意扩展包（或它的某条子条目）打开/关上——
> 打开＝它的规则开始生效，关上＝它的特殊能力/机制不再生效，但已经落地的数值不回滚。

| 步骤 | 要做什么 / 处理什么问题 | 如何验收 | 状态 |
|---|---|---|---|
| 0. 方案定稿 | 讨论定下 §2 的几条：子条目就是 `Expansion` 形状、`subRules` 字段、子条目 id 用原包 id、开关混在 `expansionIds`、12 个小包合成一个包、动态开关走正式 Action、新增 `onRuleEnabled` 钩子 | 用户确认本方案 | **完成**（2026-12-20，见 §2） |
| **A. `Expansion.subRules` 字段 + 判定认子条目** | ① `Expansion` 加 `subRules?: readonly Expansion[]`（子条目同 `Expansion` 形状，禁止再嵌 `subRules`）；② `normalizeExpansionIds` / `enabledExpansionIds` / `activeExpansions` 认「包 id **或** 子条目 id」；③ 包 id 出现＝包内所有子条目都算开（**两者不能同时出现**）；④ 子条目 id 生效＝它的全部字段（hooks + `adjustDisplayedAttack` 等）当一条扩展规则参与，顺序按包内顺序；⑤ 工具 `subRuleOwnerOf` / `subRulesOf` / `ruleKindOf`；⑥ `setup.ts` 重写 `state.config.expansionIds` 时也保留子条目 id；`expansionUnitsFor` 也收子条目的兵 | `test:rules`：加一个假子条目 → 只写子条目 id 时它生效、只写包 id 时全开、两者同写时子条目 id 被包 id 吞掉；tsc 绿 | ✅ **完成**（2026-12-20；`expansions.ts` 加 `subRules` 字段 + 三个工具；`normalizeExpansionIds` 包 id 吞子条目、`enabledExpansionIds`/`activeExpansions` 认子条目并带出包内子条目（按包内顺序）、`expansionUnitsFor` 收子条目 units；`setup.ts` 重写 `state.config.expansionIds` 保留子条目 id；新增 `test:rules`「扩展包的子条目可以单独开」1 条（`test:rules` **1616**）。实测：只写假子条目 id → 它的 `modifyVision` 钩子生效（视野 +100）；写包 id → 包 + 子条目都进 `activeExpansions`。tsc 绿、`test:ui` 488+10+12 绿） |
| **B. 12 个小包合成一个「战术与规则机制」包** | ① 12 个 `Expansion` 对象合成 `tactics` 包的 `subRules`（新 `TACTICS` 常量在 `expansions.ts`，9 个内嵌对象改为命名常量 + `LAST_STAND`/`ACTION_POINTS`/`HIGH_MOBILITY` 引用进来）；② 子条目 id 沿用原包 id；③ 子条目不带 `scale`，包本身 `scale:'small'`；④ 开局面板：`tactics` 一张父卡 + 12 个子勾选框（`data-subrule`）、父卡勾=全亮/全灭、子勾选写子条目 id、关卡 require/forbid/warn 认子条目；⑤ 规则书：`tactics` 进小型册、目录里列 12 行、子条目各带 `summary`（+ `SMALL_NOTES`）；⑥ `docs/ROADMAP` / `EXP_CATS` / 书籍清单 / 远征包表 / 肉鸽包表 `PACK_PLANS` 同步 | `test:rules` 全绿且 12 条原有规则行为不变；开局面板勾/取消父卡 → 子条目同步；`test:ui` 绿 | ✅ **完成**（2026-12-20；`expansions.ts` `TACTICS` 包 + 12 子条目、`expansionNameOf`/`ruleOn` 查询；`setup-panel` 子条目卡 + 勾选事件 + `packOn`；`modals.css` 子条目样式；`build-manual` 印刷子条目 + 目录 12 行 + CSS、`public/*.html` 重生；`books.ts` 认子条目；`panel.ts` 用 `expansionNameOf`；`level.ts` clean 认子条目；`rl/features`、`rl/env-desc` 用 `ruleOn`；`roguelike/packs`（`EXPEDITION_PACKS`+`PACK_PLANS` 加 `tactics`）、`normalizeExpeditionPacks` 认子条目；`smoke-dom`/`rogue-ui-smoke` 断言同步；新增 `test:rules`「「战术与规则机制」合成一个包」1 条。tsc 绿、`test:rules` **1617**+38、`test:ui` 488+10+12、`test:rogue` 全绿、`test:css`/`test:contrast` 绿；截图 `.tmp/shots/02c-expansions-legacy.png` 看过：父卡+12 子勾选、已选 1、血战/先后手补偿亮） |
| **C. 默认配置 + 别名/引用清理** | ① `DEFAULT_CONFIG.expansionIds` 从 `['bloodbath','turn-order-comp']` 改成「`tactics` + 只勾这两条」的写法（用户定 **(b)**）；② `rl/features.ts` 里写死的 `expansionIds.includes('bloodbath'/'action-points'/'turn-order-comp')` 改成查「这条规则开没开」；③ 关卡 `normalizeExpansions` 的 `clean`（`level.ts:3120`）认子条目 id；④ `availableExpansions()` / `unitSourceIdOf` 等归属查询能反查「子条目 id → 所属包」 | `DEFAULT_CONFIG` 起来的那一局行为与改前一致（血战 + 先后手补偿两条生效，其余 10 条不生效）；关卡 require 子条目 id 不再报错 | ✅ **完成**（2026-12-20；`DEFAULT_CONFIG.expansionIds = ['tactics','bloodbath','turn-order-comp']`；新增 `aliasExpansionIds`（只过别名表不吞子条目）与 `resolveExpansionSelection`（分清「整包/包+只勾几条/子条目单开」，按输入顺序、同包子条目按包内顺序），`activeExpansions`/`enabledExpansionIds`/`expansionUnitsFor`/`conflictsWith`/`enabledSubRuleIds` 都改走它；`setup.ts` 写进 `state.config` 时保留原文写法（不再压成 `['tactics']`）、`expansionUnitsFor`/城边/资源认子条目、`save-migrate.finishDecode` 读档用 `aliasExpansionIds`（否则读档后变 12 条全开）；`ruleOnIds` 纯数组版；`draft.ts` `draftBonus` 认子条目；`main.ts` 导入对局认子条目；`level.ts` 关卡 `require/forbid` 同写包+子条目报错、报错文案用 `expansionNameOf`；`unitSourceOf`/`unitSourceIdOf` 收子条目带的兵（归属包）；`setup-panel` 父卡「包+部分子勾」只亮勾了的那几条、子条目勾选写「包+写出来的子条目」、父卡取消顺手清同包子条目、开始对局排序保留写法；`build-manual` 「默认开」标注走 `ruleOnIds`；新增 `test:rules`「关卡可以点名子条目…」1 条（**1618**+38），改「新对局默认开着血战」按 (b) 断言。tsc 绿、`test:rules` 1618+38、`test:ui` 488+10+12、`test:rogue` 全绿、规则书产物稳定；jsdom 实测开局面板：父卡亮、12 子只有血战/先后手补偿勾着、已选 1、勾/取消正常、全勾回整包） |
| **D. 正式 Action：开关任意扩展/子条目** | ① `types.ts` 加 `Action` 类型 `{ type: 'TOGGLE_RULE'; ruleId: string; on: boolean }`（名字待定）；② `applyAction` 的 `switch` 加分支：改 `state.config.expansionIds`（开/关包 id 或子条目 id 都行；关包＝去掉它、开包＝加回并按「包内顺序」排）；③ 关后**不动 `state.unitTypes`、不回滚已落地的数值**（`fortress` 加过的城甲、`conscription` 改过的起始金都留着），只是该包的钩子退出；④ 开包时补 `state.unitTypes`（该包带兵时）与 `RESOURCES`（该包带资源时），**不补跑 `onMatchStart`**；⑤ `AbilityApi` 加一个方法让能力/收容物钩子能发这个 Action（要有权限位，不能让普通单位乱开关） | `test:rules`：中途关掉 `trench`（森林丘陵 +2 甲）→ 之后站森林不再加甲，但改前已计算的数值不变；中途开 `war-economy` → 之后击杀才开始拿钱；回放能重演（动作在序列里）；联机服务端一致（同一 `applyAction`） | ✅ **完成**（2026-12-20；新建 `src/core/rule-toggle.ts`：`planToggleRule(ids, ruleId, on)` 纯函数——解析当前写法→改集→按注册/包内顺序重编码；开包自动补 `requires` 前置、开冲突拒绝、关被依赖的前置拒绝、幂等 no-op；`types.ts` Action 加 `TOGGLE_RULE{ruleId,on}`；`rules.ts` `doToggleRule` 写到 `state.config.expansionIds`（开时补 `unitTypes`/`registerResource`，**不补跑 `onMatchStart`**；关时不动 `unitTypes`、不回滚已落地数值；写战报）+ `applyAction` case；`AbilityApi.setRuleOn(s,ruleId,on,by)`（和 Action 同一规则，返回是否真的改了）；`server/rooms.mjs` `ACTION_FIELDS` 加 `TOGGLE_RULE:['ruleId','on']` 且 `on` 要 boolean；新增 `test:rules` 4 条（TOGGLE_RULE 关 trench/开 war-economy、关包不回滚/不动 unitTypes/开包补兵/不补跑 onMatchStart、子条目开关+前置/冲突/依赖/回放、AbilityApi.setRuleOn）→ `test:rules` **1622**+38。tsc 绿、`test:ui` 488+10+12、`test:rogue` 全绿；`test:room` 在 A 步之前的提交就已失败（smoke-room.ts:254 assert canUndo），不是本次引入） |
| **E. 新钩子 `onRuleEnabled`（「在规则生效时」）** | ① `ExpansionHooks` 加一个可选钩子 `onRuleEnabled?`（名字待定，签名带 `state`）；② 在「规则生效」的那一刻调——两种情况：**开局正常开局**（与 `onMatchStart` 同拍或紧随其后）与**中途开包**（`TOGGLE_RULE` 的 `on: true` 分支里）；③ 现在**没人用**这个钩子——只是先把口子留上；④ 写进文档/规则书注释 | `test:rules`：给一个假包/假子条目挂 `onRuleEnabled` → 开局时调到一次、中途开包时也调到一次；中途关包不调它 | ✅ **完成**（2026-12-20；`expansions.ts` `ExpansionHooks.onRuleEnabled?: (c: MatchStartCtx) => void` + 注释；`setup.ts` 在 `onMatchStart` 循环之后同一批扩展再调一遍 `onRuleEnabled`；`rules.ts` `doToggleRule` 的 `on: true` 分支按 `plan.opened`（真正从关变开的 id，子条目粒度）调 `onRuleEnabled`，关时不调、幂等重复开也不调；新增 `test:rules`「onRuleEnabled：规则开始生效时调到…」1 条（开局开/没开、中途开整包、中途关、开回子条目、幂等）→ **1623**+38） |
| **F. 收容包验收（R2 验收物）+ 全量 `ci`** | ① 收容包加一个**只用于测试**的子条目（假世界规则，比如 `CONTAINMENT.subRules` 里挂一条 `onRuleEnabled` 记日志的 `probe-rule`），验证「只开这一条子条目能进对局、不带动 7 只收容物」；② `npm run ci` 一轮 | 开收容包只用子条目 id 进对局 → 子条目生效、7 只收容物不进场；`npm run manual` 产物稳定（或一起提交）；`ci` 退出码 0 | ✅ **完成**（2026-12-20；新建 `src/core/containment/proving-rule.ts`：`CONTAINMENT_PROVING_RULE` = `probe-rule`「验收探针（测试规则）」（`hooks: {}` 空壳，不是真内容），`CONTAINMENT_SUB_RULES = [CONTAINMENT_PROVING_RULE]`，挂到 `CONTAINMENT.subRules`（`containment/index.ts`）；新增 `test:rules` 2 条：「收容包验收子条目 probe-rule：只开这一条进对局 → 它生效、7 只收容物不进场」（activeExpansions 有 `probe-rule` 没 `containment`、7 种收容物兵种不在 `s.unitTypes`、席位仍 A/B、场上无收容物单位；对比开整包 `statue` 在 unitTypes 里）与「probe-rule 的 onRuleEnabled：开局只开调到一次、中途 TOGGLE_RULE 开调到一次、关不调」→ `test:rules` **1625**+38。`npm run manual` 产物稳定（无 diff）；`test:ui` 488+10+12、`test:rogue` 全绿；`npm run ci` 一轮**退出码 0**（tsc + lint:boards + test:rules 1625+38 + test:ai-optimization + test:ui + test:rogue + manual 产物无 diff + build 全过） |

> 注：**R2 的正式内容**（收容物真的带一条世界规则/物品/无兵种骨架）等本文件全部完成后回到
> `docs/HANDOVER-CONTAINMENT-REFACTOR-2026-12-20.md` 的 R3/R4 再做。

---

## 二、拍板记录（用户 2026-12-20 定下的口子）

1. **子条目 = 与 `Expansion` 同形状**，只是不许再嵌 `subRules`、不带 `scale`。
   落在 `Expansion.subRules?: readonly Expansion[]` 上。
2. **子条目 id 直接用原来的包 id**（`war-economy`、`veterans`…）——12 个 id 本来就是全局唯一的；
   老存档、老回放、关卡 `require`/`forbid`、`DEFAULT_CONFIG`、测试里的这些 id 全部原样可用，不用 `MERGED_INTO` 迁移。
3. **开关混在 `state.config.expansionIds` 里**：包 id（`'tactics'`）＝整包（12 条全开）；
   子条目 id（`'war-economy'`）＝只开这一条；**两者不并存**（包 id 出现＝包内所有子条目都视为开）。
4. **「战术与规则机制」这 12 个小包合成一个包** `tactics`（`scale: 'small'`，进小型册）：
   `war-economy` / `veterans` / `trench` / `blitz` / `conscription` / `fortress` / `bloodbath` /
   `turn-order-comp` / `last-stand` / `scorched-earth` / `action-points` / `high-mobility`。
   规则书目录里列 12 行。
5. **默认开什么：按 (b)** —— 默认配置显式选中「`tactics` + 只勾 `bloodbath`、`turn-order-comp` 两条」
   （和改前默认保持一致），不是 12 条全开，也不是全关。
6. **动态加载扩展包：开关都能**，也支持**单独开关某个包的子条目**（粒度到包、到子条目都行）。
   **触发走一个正式 Action**（不是钩子偷改状态）——这样回放能重演、联机服务端能算、撤销快照能回滚。
7. **关包的语义：改过的数值不回滚**，只是把特殊能力/特殊机制屏蔽掉。
   例：`fortress` 给城加过的 +20 耐久/+1 甲留在那；`conscription` 改过的起始金不回滚；
   关掉后它的钩子（`modifyCityRegen` / `modifyArmor`……）不再生效。
8. **中途开包不补跑 `onMatchStart`**（它在开局只调一次，补跑会重复施加半价、+20 之类）。
   但**补一个新钩子 `onRuleEnabled`（「在规则生效时」）**：开局正常开局时调、中途开包时也调——
   现在没人用，先把口子留着。

---

## 三、清点：改之前长什么样（2026-12-20 查）

### 3.1 一个扩展包到底是什么形状

**一个扩展包 = 一个 `Expansion` 对象**（`expansions.ts:1439` 起的接口，约 40 个可选字段里多数包只用 6~8 个）：

```
{
  id: 'war-economy',        // 勾选状态写进 expansionIds 的就是它
  name: '战争经济',
  blurb: '击杀敌人当场拿赏金。',   // 面板卡片一句话
  summary: '每消灭一个对方单位…',  // 规则书一段话
  hooks: { onUnitKilled: (...) => ... },   // 实际生效的规则
}
```

- 开关单位是 `state.config.expansionIds: string[]`（`types.ts:2067`）里的**包 id**；
  勾上 = 这个对象进了 `activeExpansions(s)`，它的 `hooks` 生效。
- 一个对象上**不止 `hooks`**（`last-stand` 还带 `adjustDisplayedAttack` / `unitDescription`），
  子条目若要带走一个包的全部行为，得能带「包上任何字段」。
- **「战术与规则机制」这一组的 12 个包是这形状的活样本**：`war-economy`（只 1 个 `onUnitKilled`）、
  `veterans`（modifyDamage / modifyStatAtk / onTurnStart）、`trench`、`blitz`、`conscription`、
  `fortress`（onMatchStart）、`bloodbath`（5 个钩子）、`turn-order-comp`、`last-stand`（带 2 个非钩子字段）、
  `scorched-earth`（onUnitKilled）、`action-points`（最复杂，onMatchStart/onTurnStart/onTurnEnd/…）、
  `high-mobility`。**没有一个带兵种/能力/留痕**，只用了 `id / name / blurb / summary / scale / hooks`
  （`last-stand` 多两个字段）——「包内子条目」最合适的切入口。

### 3.2 现在卡住 R2 的地方（就这一条，但很关键）

| 事实 | 证据 |
|---|---|
| 开关粒度 = **整个扩展包** | `state.config.expansionIds: string[]`（`types.ts:2067`），`normalizeExpansionIds` / `enabledExpansionIds` / `activeExpansions` 都按**包 id** 判（`expansions.ts:2281 / 2431 / 2383`） |
| `normalizeExpansionIds` 会把不认识的 id 静默丢掉 | `expansions.ts:2285`：`if (!next) continue`——子条目 id 得让它认 |
| `activeExpansions` 返回 `Expansion[]`，调用方直接 `e.hooks.x(...)` | `rules.ts` 45 处 `for (const e of activeExpansions(s))`；子条目的 hooks 要能出现在这个返回数组里（子条目本身是 `Expansion` 形状，直接塞进去即可） |
| `activeExpansions` 是**热路径**（有缓存：`lastActive / lastCanon / lastIdsKey`，逐位比对、按内容记） | `expansions.ts:2366-2404`——加子条目后缓存要一起认 |
| 关卡 `require/forbid` 只认包 id | `level.ts:3112` 的 `clean` 用 `expansionById(id)` 校验，不认识的报错 |
| `Expansion` 里没有「子条目」字段 | 全仓搜 `subRules` / `ruleToggle` 等为空；约 40 个字段里没有子规则这一层 |
| `DEFAULT_CONFIG.expansionIds = ['bloodbath','turn-order-comp']` | 这两个是 12 条里的两条（`setup.ts:134`） |
| 组里的 12 个包在代码里有引用 | `'bloodbath'` 44 处、`'fortress'` 33 处、`'turn-order-comp'` 20 处、`'last-stand'` 16、`'action-points'` 16……（含测试、`smoke-dom` 等） |

### 3.3 动态加载扩展包：和「规则钩子」无关的现存事实

- **全局注册表是全量注册的**（能力 `ability-registry.ts`、留痕 `mark-registry.ts`、地形 `terrain-defs.ts`、
  状态 `registerStatus`、资源名字）——**和「这一局开了哪些包」无关**。所以「把包放进来」不需要重新注册任何注册表。
- **按包门控的只有三处**：
  1. `activeExpansions(s)` 的钩子分发（73 处 `for (const e of activeExpansions(s))`，`rules.ts` 45 处，UI/AI 另一些）；
  2. `state.unitTypes`（这一局的兵种表，`setup.ts` 从 `expansionUnitsFor(expansionIds)` 拷一份）；
  3. `state.config.expansionIds` 本身 + 几个「开局算一次」的派生值：`config.citySize`（`setup.ts:288` 折进 `config`）、
     `RESOURCES` 本局流通表（`registerResource`，`expansions.ts:294` 按包 push）；
     `eraCeilingOf(state)`（`expansions.ts:2494`）是**现算的**，没问题。
- **对局中读地形走全局 `TERRAIN_DEFS`**（`terrainRecordOf` 4 处），只有**读档**才 `terrainTableFor(expansionIds)`
  （`state-file.ts:70`）——所以中途关掉带地形的包，地图上已有深水/月壤不会变虚空；存档后再读档才按新的 `expansionIds` 判。
- **没有「改扩展」的动作**：`Action` 联合类型（`types.ts:3717-3877`）里没有这一类；`applyAction`（`rules.ts:6992`）
  的 `switch (action.type)` 从 `MOVE` 到 `END_TURN` 共 40 来个分支。收容物钩子拿得到 `state`，但**改 state.config 等于绕过纯函数纪律**。
- **回放 / 联机 / 撤销都要靠「动作」**：
  - 回放是 `config + seed + actions` 重演（`replay-file.ts:288` `applyAction(s, actions[i])`）；
  - **联机服务端也算规则**（`server/rooms.mjs:233` `applyAction(state, action, seat)`），客户端提交动作、服务端算、广播 `RoomSnapshot.state` 全量；
  - 撤销栈是整份 `GameState` 快照（`main.ts:841`），随动作回滚。
- **`AbilityApi`**（`ability-hooks.ts:69`）有 `spawn` / `addSeat` / `hurt` 等 30 来个方法，**没有**改 `expansionIds` 的方法。
- **`onMatchStart` 只在开局调一次**（`setup.ts:1174`）；12 条里有 3 条依赖它：
  `conscription`（起始金减半）、`fortress`（城耐久 +20 / 甲 +1）、`action-points`（给先手单位开账）。
- **`ui/panel.ts:941`** 用 `s.config.expansionIds` 拼「本局扩展：[...]」，`report.ts:264` 记 `expansions: [...s.config.expansionIds]`
  （终态）——动态改之后显示会自动变，但报告里会写成「开局就带了」；要在 `log` 里留一句「中途开/关了 X」随动作进回放。
- **AI 不读 `expansionIds`**（只有 `air-packs.ts:555` 一处 `includes('air')`）；`rl/features.ts` 里写死了几个 id 的特征
  （`bloodbath` / `action-points` / `turn-order-comp`）→ 合并后要改成查「这条规则开没开」。
- **`commandBlockedBy`**（`rules.ts:6252`）只对 7 种动作问 `canCommand`——新动作不在其中则不挡。

---

## 四、每一步的做法（动手前看这一节）

### A. `Expansion.subRules` 字段 + 判定认子条目

- `expansions.ts` 的 `Expansion` 接口加：

  ```ts
  /**
   * 这个扩展包带的**子条目**（世界规则等）。
   * 子条目与包**同形状**（`Expansion`），只是不许再嵌 `subRules`、不带 `scale`。
   */
  subRules?: readonly Expansion[];
  ```

- `normalizeExpansionIds`：认「包 id **或** 某个包的子条目 id」；`enabledExpansionIds` / `activeExpansions`
  同理（先查 `expansionById(id)`，查不到再查「哪个包的 `subRules` 里有这个 id」）。
- **包 id 出现＝包内全部子条目都算开**；子条目 id 与包 id 同写时，子条目 id 被包 id 吞掉（不报错）。
- `activeExpansions(s)` 的返回数组里，**开着的子条目也作为一条 `Expansion` 出现**（按包内顺序），
  调用方零改动就能 `e.hooks.xxx(...)`。缓存（`lastActive / lastCanon / lastIdsKey`）跟着认子条目 id。
|  |  |
| --- | --- |
- 写个小工具：`subRuleOwnerOf(id): Expansion | null`（子条目 id → 所属包）、`subRulesOf(id): readonly Expansion[]`（包 id → 子条目）。

### B. 12 个小包合成一个「战术与规则机制」包（已做，2026-12-20）

- `src/core/expansions.ts`：9 个内嵌包对象改成命名常量（`WAR_ECONOMY` / `VETERANS` / `TRENCH` / `BLITZ` /
  `CONSCRIPTION` / `FORTRESS` / `BLOODBATH` / `TURN_ORDER_COMP` / `SCORCHED_EARTH`），连同 `LAST_STAND` /
  `ACTION_POINTS` / `HIGH_MOBILITY` 一起挂进 `export const TACTICS: Expansion` 的 `subRules`（12 条按原顺序）；
  `TACTICS` 插在 `EXPANSIONS` 数组最前（原来 12 项的位置）；`TACTICS` 自身 `scale: 'small'`、钩子空 `{}`。
- 子条目 id 沿用原包 id；子条目不带 `scale`。
- 开局面板（`src/ui/setup-panel.ts`）：`EXP_CATS`「战术与规则机制」改成 `ids: new Set(['tactics'])`；
  `renderExpCard` 在带 `subRules` 的卡片下渲染 `.expansion-sublist`（每条一个 `.expansion-subitem` 勾选框，
  `data-exp=子条目 id` + `data-subrule=包 id`，带 关卡 require/forbid/warn 标签）；勾选事件：勾子条目 → 写子条目 id（包 id 不出现）；
  取消全部 → 父卡灭；父卡勾 → 写包 id（`activeExpansions` 带出全部子条目）；`packOn` 把「任一子条目开着」算作该包装开。
- 规则书（`scripts/build-manual.ts`）：`smallSection` 对带 `subRules` 的包印 `.subrule` 小节（h3 + summary + 该子条目的 `SMALL_NOTES`）；
  小册目录在 tactics 行下列 12 行（`a.subrule-link`）；`MANUAL_CSS` 加对应样式；`npm run manual` 重生 `public/*.html`。
- 查询：`expansionNameOf(id)`（包或子条目都拿中文名）、`ruleOn(state, id)`（开没开，包整开也算）。
- 同步：`books.ts`（开了某子条目 → 该包的册子出现）、`panel.ts`（侧栏扩展名用 `expansionNameOf`）、
  `level.ts`（关卡 `require/forbid/warn` 认子条目 id）、`rl/features.ts` + `rl/env-desc.ts`（用 `ruleOn`）、
  `core/roguelike/packs.ts`（`EXPEDITION_PACKS` 加 `tactics: rule`、`normalizeExpeditionPacks` 保留子条目 id）、
  `src/roguelike/packs.ts`（`PACK_PLANS` 加 `tactics: rule`）。
- 测试：`test-rules` 新增「「战术与规则机制」合成一个包」；`smoke-dom` 的扩展列表断言排除 `data-subrule`；
  `rogue-ui-smoke` 可选卡下限从 10 改 3（12 卡合成 1 卡）。

### C. 默认配置 + 引用清理

- `DEFAULT_CONFIG.expansionIds` 改成能表达「包 + 只勾两条」的写法：`['tactics', 'rule:bloodbath', 'rule:turn-order-comp']`
  或 `['tactics', 'bloodbath', 'turn-order-comp']`（**用子条目 id 直接写**，不另造 `rule:` 前缀——用户口径「子条目 id 用原包 id」）。
- `rl/features.ts` 里 `s.config.expansionIds.includes('bloodbath')` 等 → 改成「这条规则开没开」
  （`expansions.ts` 加一个查询：`ruleOn(state, id): boolean`＝`activeExpansions(state)` 的 id/子条目 id 里有它）。
- `level.ts:3112` 的 `clean`：`expansionById(id)` 查不到时再查子条目，认得出就不报错。
- `availableExpansions()` / `unitSourceIdOf` / `packOf`：子条目 id 要能反查回所属包（`unitSourceIdOf` 遍历 `EXPANSIONS` 看 `units`；
  子条目在包上，需要时递归一层）。

### D. 正式 Action：开关任意扩展/子条目

- `types.ts` 的 `Action` 联合加：

  ```ts
  | { type: 'TOGGLE_RULE'; ruleId: string; on: boolean }   // 名字待定（TOGGLE_RULE / SWITCH_RULE）
  ```

- `applyAction` 的 `switch` 加 `case 'TOGGLE_RULE'`：
  - `on: true`：把 `ruleId`（包 id 或子条目 id）加进 `state.config.expansionIds`（按注册顺序排好）；
    包带兵 → 补 `state.unitTypes`（`expansionUnitsFor` 现成）；包带资源 → 补 `RESOURCES`（`registerResource` 幂等）；
    **不补跑 `onMatchStart`**；调 `onRuleEnabled`（见 E）。
  - `on: false`：从 `state.config.expansionIds` 去掉它（关包 = 去掉包 id，关子条目 = 去掉子条目 id）；
    **不动 `state.unitTypes`、不回滚已落地的数值**；不调 `onRuleEnabled`。
  - 写一条 `log`（「X 规则生效 / 失效」），随动作进回放。
- `AbilityApi` 加一个方法（名字待定，如 `setRuleOn(state, ruleId, on)`），让能力/收容物钩子能发这个 Action；
  要有权限位（只有 `owner` 是该收容物的钩子 / 特定事件能发，普通单位不能乱开关）——具体判据在文档里写清。
- 回放 / 联机：因为它是 Action，`replay-file.ts` 重演、`server/rooms.mjs` 服务端算、撤销快照回滚全都自然成立。
- **验收用的行为样本**（`test:rules`）：
  - 中途关 `trench`（森林丘陵 +2 甲）→ 之后站森林不再加甲；改前已算的数值不变。
  - 中途开 `war-economy` → 之后击杀才开始拿钱。
  - 关 `fortress` → 城的 +20 耐久/+1 甲留着，只是 `modifyCityRegen` 之类不再生效。

### E. 新钩子 `onRuleEnabled`（「在规则生效时」）

- `ExpansionHooks` 加：

  ```ts
  /** 这条规则**开始生效**时调：开局正常开局、或对局中途开包时。 */
  onRuleEnabled?: (c: { state: GameState }) => void;
  ```

- 调用点两处：① 开局（`setup.ts` 的 `onMatchStart` 之后/同拍）；② `TOGGLE_RULE` 的 `on: true` 分支里。
- **现在没人用**——先把口子留上；文档里写明「以后有人要中途开包时的初始化，挂这里」。
- 写测试：假包/假子条目挂 `onRuleEnabled` → 开局调一次、中途开包调一次、中途关包不调。

### F. 收容包验收 + 全量 `ci`

- 收容包 `CONTAINMENT.subRules` 里挂一条**只用于测试**的假世界规则 `probe-rule`（`onRuleEnabled` 记一条日志），
  验证「只用它的子条目 id 进对局 → 这条规则生效、7 只收容物不进场」。
- `npm run ci`（一轮）。

---

## 五、验收总闸（AGENTS.md 二·五）

- 每步：`npx tsc --noEmit` + `npm run test:rules` + `npm run test:ui` 全绿才 commit。
- 重构期**不 push 到 main、不在 main 上做**（用 `liuks-branch`）；**自己的分支照常 push**；一次只做一个模块，做完停下等人实机看。
- 改了 `src/core/` 要停下交人实机验证。
- 测试标题读成一句规则（测趋势/关系，不钉数值和整句文案）。

---

## 六、不做的（本轮别碰）

| 不做 | 原因 |
|---|---|
| 补跑 `onMatchStart` | 用户定：中途开包**不补跑**（会重复施加半价、+20 之类）；留 `onRuleEnabled` 这个口子 |
| 关包时回滚已落地的数值 | 用户定：**不回滚**，只是屏蔽特殊能力/机制 |
| 把收容物真的做成子条目（无兵种收容物骨架） | 那是 R4；本轮只留字段、判定、开关、验收用一个假子条目 |
| 给大包拆子条目（季节、海军……） | 本轮只动「战术与规则机制」这 12 个小包 |
| 物品层（Item） | 那是 R3 |
