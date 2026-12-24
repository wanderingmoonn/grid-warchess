# 收容物 · 世界规则型（R4 / D 步）设计稿

> 2026-12-24 立。这一份是 **D 步「世界规则型收容物」** 的设计稿：
> 4 条灵感的规则口径 + 按顺序逐条落地的方案。
>
> - **进度只看 `docs/PLAN-CONTAINMENT-R4-2026-12-21.md` §一 D 行**（以及它的子表）。
> - 架构总览看 `PLAN-CONTAINMENT-R4-2026-12-21.md` §三 / §四。
> - 冲突口径看 `AUDIT-CONTAINMENT-CONFLICTS-2026-12-22.md`、
>   `TODO-CONTAINMENT-RULE-CONFLICTS-2026-12-23.md`。
>
> **顺序（作者 2026-12-24 定）：半衰期 → 破晓之时 → 常态 → 死亡终结**
> （从最容易到最重；每条做完停下等作者实机看——`AGENTS.md` 二·五）。

---

## 一、共同规则（四条都适用）

1. **形式**：每条都是 `CONTAINMENT.subRules` 里的**子条目**（`Expansion` 同形状），
   各放 `src/core/containment/<名字>/rule.ts`，导出 `Expansion`，加进
   `CONTAINMENT_SUB_RULES`（`containment/proving-rule.ts` 里的清单）。
   - `id` 用正式名（不带兵种），`hidden` 不写（正式内容）。
   - **只有世界规则型走 `subRules`**（R4 方案拍板第 1 条）；物品/地形/能力仍走模块 `units: []`。
   - 子条目可以带兵种（`Expansion` 同形状，`CONTAINMENT.subRules` 能带兵种/能力/地形/物品）——
     「破晓之时」的凝胶团块、「死亡终结」的"身后事"容量就在这里挂。
2. **钩子**：`activeExpansions(state)` 会把开着的子条目也推出来，所以子条目自己的
   `hooks.onTurnStart / onUnitKilled / onRuleEnabled …` 天然跟着生效。
   多个模块同名钩子走 `mergeHooks`（`VOID_HOOKS` 里已有 `onRuleEnabled` 等）。
3. **规则书三处空白（D 行配套，做第一条时一起补）**：
   - ① `scripts/build-manual.ts` 的 `packBookHtml`：渲染子条目的 `manualNotes`
     （`## 标题` + `<!-- unlock: … -->` 同一套语法；现在只读包自己的 `manualNotes`）。
   - ② `src/core/manual-lock.ts` 的 `allManualTermGates` / `allManualUnitGates`：
     汇总子条目的 `manualUnlocks`（百科涂黑）。
   - ③ 开局面板「收容」卡的子勾选（`setup-panel.ts` 已按 `subRules` 渲染 `data-subrule`，验一下）。
4. **测试**：每条至少一条守规则的用例（标题读成一句规则，不钉数值/文案，`AGENTS.md` 二·二）。
5. **不动的东西**：mapgen 不认这些世界规则（除非某条明确要）；`save-migrate.ts` 不动；
   不 push 到 main（自己的 `Containment` 分支照常 push）。

---

## 二、四条一览（先记口径，细节在各自小节）

| # | 名字 | 一句话效果 | 状态 | 详细 |
|---|---|---|---|---|
| 1 | **半衰期** | 每方回合开始时，获得经济单位结算之后，所有资源减半 | ✅ 完成（2026-12-24，D1） | §三 |
| 2 | **破晓之时** | 不与城市/建筑重合的单位每回合受最大生命 50% 无视护甲伤害；因此死亡 → 原地生成「凝胶团块」（破晓之时阵营，拆城拆建筑） | ✅ 完成（2026-12-24，D2） | §四 |
| 3 | **常态** | 连续 10 回合没有时代升级 / 兵种数量新纪录 → 之后每回合召唤一只随机收容物进场 | ⬜ 待细化 | §五 |
| 4 | **死亡终结** | 清场函数被拦截：hp 归 0 不死，获得永恒负面「身后事」，每回合积累 10×n² 疯癫度（n=死后时间）；疯癫度 > 血量 → 转「身后事」阵营，随机移动随机攻击 | ⬜ 待细化 | §六 |

---

## 三、半衰期（第 1 条，先做）

### 3.1 规则（作者 2026-12-24 定）

1. **效果**：每个阵营**自己的回合开始时**，在**获得经济单位的结算之后**，这个阵营的**所有资源减半**。
2. **不要特殊保护**：就是"结算完收入 → 资源整体减半"；不用防负数、不用兜底。
   减法就是整数除 2（向下取整）——**1 减半变 0**（就让它变 0，不做"至少留 1"）。
3. **范围**：所有阵营（A / B / …；收容物席位本来就没钱，自然无影响）。
   "所有资源"= 这个阵营资源账本上的每一种（金 `gold`、粮、材……凡是 `addRes` 能加的都算）。
4. **时机不是"回合结束"**：引擎的回合流转是"结束这一方可动 → 把回合交给下一位 → 给下一位结算收入"。
   所以效果挂在**接手方（`nextPlayer`）的回合开始**那一段：先 `settleIncome`（给这一位把本回合收入打进账本），
   紧接着把这一位的资源全部减半。
5. **只砍一次**：减半是"这一位自己的回合开始"这一次；不是每个单位/每座城各减一次。
6. **和没开的时候**：别的都照旧——收入怎么算、城市回血、回合开始的钩子，全不变，只是收入结算之后多一刀减半。

### 3.2 实现方案（不动既有规则，只在"收入之后"插一刀）

**落点**：`src/core/rules.ts` 的 `doEndTurn`（结束回合、把回合交给下一位）里，
`settleIncome(s, nextPlayer);` 那一行（约 11450 行，正在 `recoverCities` 之前）之后。

现在这一带的顺序是：

```
settleIncome(s, nextPlayer);       // ① 把本回合收入打进 nextPlayer 的账本
recoverCities(s, nextPlayer);       // ② 城市回血
pushLog(...);
for (const e of activeExpansions(s)) e.hooks.onTurnStart?.(...);   // ③ 各扩展的回合开始钩子
```

**做法**：在 ① 之后、② 之前，加一个入口：
- 给 `ExpansionHooks`（`src/core/expansions.ts`）加一个可选钩子 **`onIncomeSettled?: (c: TurnStartCtx) => void`**（名字可再定；语义 = "这一方的收入刚结算完、还没做别的"）；
  这个钩子的形状和 `onTurnStart` 一样（`{ state, player, api }`）。
- 在 `doEndTurn` 的 ① 后面调用它：
  ```
  settleIncome(s, nextPlayer);
  for (const e of activeExpansions(s)) e.hooks.onIncomeSettled?.({ state: s, player: nextPlayer, api: abilityApi });
  ```
- 收容包子条目「半衰期」的 `rule.ts` 里挂 `hooks.onIncomeSettled`：把 `s.players[player]` 上的每种资源向下取整除 2。
- **核心不知道"半衰期"**：核心只多一个"收入刚结算完"的口子；规则本身写在收容包（红线：包内不 import `rules.ts`，所以这个钩子只能通过 `ExpansionHooks` 拿到）。
- 没开这条时 `activeExpansions` 里没有它 → 钩子不调 → 行为与今天完全一样。

**`onIncomeSettled` 放哪、怎么并**：`mergeHooks` 的 `VOID_HOOKS` 加一项（无值钩子，多个扩展都挂也逐个跑，不会只留第一个）。
**新开 / 动态打开**：`TOGGLE_RULE` 打开时从下一方回合开始生效（不用额外处理）。

### 3.3 要改的文件清单（半衰期）

| 文件 | 改什么 |
|---|---|
| `src/core/expansions.ts` | `ExpansionHooks` 加 `onIncomeSettled?` 的声明（和 `onTurnStart` 同形）；`mergeHooks` 的 `VOID_HOOKS` 加 `'onIncomeSettled'` |
| `src/core/rules.ts` | `doEndTurn` 的 `settleIncome` 之后调用 `onIncomeSettled`（1~2 行） |
| `src/core/containment/halving/rule.ts`（新） | 导出 `HALVING_RULE: Expansion`（`id: 'halving'`，名字「半衰期」），`hooks.onIncomeSettled` 做资源减半 |
| `src/core/containment/proving-rule.ts`（或新建的 `sub-rules.ts`） | `CONTAINMENT_SUB_RULES` 加「半衰期」（探针留着，F 步再删） |
| `src/core/containment/index.ts` | `manualNotes` 加「## 半衰期」一条（带 `<!-- unlock: -->`）；`CONTAINMENT_SUB_RULES` 自动被拼进 `CONTAINMENT.subRules` |
| `scripts/build-manual.ts` | 子条目 `manualNotes` 渲染（D 行配套 ①）——半衰期是第一条走这条路的，所以这次一起补 |
| `src/core/manual-lock.ts` | `allManualTermGates` / `allManualUnitGates` 汇总子条目 `manualUnlocks`（D 行配套 ②） |
| `public/manual-*.html` | `npm run manual` 重生的产物，和代码同一次提交 |
| `scripts/tests/packs/…`（新或加到收容包测试） | 守规则用例：开了「半衰期」→ 一方回合开始收入结算之后，它的资源减半；没开 → 不变；只减当前这一位；只减一次 |

### 3.4 验收（半衰期）

1. 只开 `halving` 这一条子条目能进对局（`activeExpansions` 里有它、7 只收容物不进场——子条目不带动整包）。
2. 开了整包（`containment`）时它也在（子条目全开）。
3. 回合开始：`nextPlayer` 的收入照常结算（`settleIncome` 那一下的数对），然后它的资源全部向下取整除 2。
   - 例：资源 5 → 收入 +3 → 8 → 减半 4；资源 1 → 收入 +0 → 减半 0。
4. 没开「半衰期」时：收入、资源与今天完全一样（不能因为加了钩子改了默认行为）。
5. 只有"刚接手这一方"的资源被减半，另一方不受影响。
6. 规则书（`npm run manual`）收容册多出「半衰期」小节；`test:rules` / `test:ui` 全绿。

---

## 四、破晓之时（第 2 条，详细方案 2026-12-24）

**灵感原文**：所有位置不和城市（不是废墟）或者建筑重合的单位每回合受到自己生命值 50% 的无视护甲伤害，
一旦因此死亡，就会原地生成 1 个「凝胶团块」单位，这个凝胶团块单位隶属于破晓之时阵营，
会搜索寻找建筑物和城市并破坏之。

### 4.1 规则（作者 2026-12-24 拍板）

1. **时机 = A（每方自己的回合开始）**：轮到某一方的回合开始时，**只结算这一方自己的单位**
   （谁站在"不和城市/建筑重合"的格子上，谁就挨这一下）。不是每圈一次全场统一。
2. **挨打条件**：这个单位**脚下那格**是否被「**非废墟的城市**」或「**建筑单位**」（`category === 'building'`）
   占着。被占着 = 安全（不挨）；没被占着 = 挨 **最大生命 50%** 的无视护甲伤害。
   - 城市：该格 `tile.cityId` 指向的城，且 `city.ruined !== true` 且 `city.owner !== null`（可运行的城市）；
   - 建筑：`s.unitTypes[u.type]?.category === 'building'` 的单位占着这一格（多格的按 `coversTile` 算）；
   - 飞行单位（空中层）**同样**受这条规则保护（也算"重合"）。
   - 城/建筑本身不是"单位"，不挨这 50%（城走 `hurtCity`，不走 `killUnit`）。
3. **伤害参与信息深度裁决**（用户 2026-12-24）：伤害带一条能力「破晓之光」`dawn-time-strike`（`AbilityDef.infoDepth = 99`，作者定；能力名 2026-12-24 晚由「破晓之时」改名为「破晓之光」），
   走 `api.hurt(..., { sourceAbility: 'dawn-time-strike' })` → 现有那些按深度比的钩子
   （`rejectEffect` 动力装甲 5000 / `onBeforeLoseHpDepth` 生物力场 37 / `absorbDamageDepth`
   蜡像 100、瘦长 1000 / `diffKill` 挡死 …）会自动拿来比。
4. **"因此死亡" → 原地生成「凝胶团块」**：伤害打出去、`hp <= 0` 就原地生成一只凝胶团块
   （被挡下没死就不生成）。**不走 `onUnitKilled` 钩子**（`KillCtx` 没有死因/能力字段）——在结算函数里
   调完 `hurt` 直接看 `u.hp <= 0`；死亡本身走 `api.killUnit`（回合开始的 `onTurnStart` 之后核心
   不一定会 `sweepDead`，得自己把死者交出去）。
5. **凝胶团块**（新兵种）：
   - 数值（用户 2026-12-24 定；同日晚**调整**：生命 300、护甲 15）：生命 **300** / 攻击 100 / 护甲 **15** / 移动 2 / 射程 2 / 视野 8；
   - **地面单位**（`layer` 默认 ground）；
   - **免疫破晓之光的 50% 伤害** → 给它一条能力「**破晓造物**」`dawn-born`（深度 100）：
     `DAWN_TIME_RULE.hooks.rejectEffect` 判「目标是破晓造物 && 来源是 dawn-time-strike」→ 无效化；
   - **破晓的同化** `dawn-assimilate`（深度 98）：凝胶团块击杀的非建筑单位 → 原地生成凝胶团块（`onUnitKilled` 钩子）；
   - **破晓的呼唤** `dawn-call`（深度 99）：破晓之时阵营的回合开始时 → 场上随机陆地生成 1 只凝胶团块（`onTurnStart` 钩子，`@dawn-time` 席位分支）；
   - **优先级**：优先打**建筑和城市**；场上没有建筑/城市（同一张图、看得到的）时，打**单位**；
   - 独立席位「破晓之时」（`seat: { key: '@dawn-time', name: '破晓之时' }`）；
   - `traits['containment:anomaly'] = 'dawn-time'`（和世界规则子条目归同一只收容物）；
   - `summonedOnly: true`、`aiProfile: 'gel-lump'`、`aiAutonomy: 1`（单兵 AI 接管）。
6. **"破晓之时"子条目**：`id: 'dawn-time'`，名字「破晓之时」，`CONTAINMENT_SUB_RULES` 里位于 `halving` 之后。
   能力「破晓之时」已**改名「破晓之光」**（id 仍是 `dawn-time-strike`，深度 99）。

### 4.2 关键实现坑：子条目带 `abilities` / `unitAi` 现在注册不上

`Expansion` 形状本身有 `abilities` / `unitAi` / `marks` 字段（子条目和包同形状），
但**现在只有 items.ts 会收集子条目的东西**（`[...EXPANSIONS, ...EXPANSIONS.flatMap(x => x.subRules ?? [])]`），
下面三个注册表**只扫 `EXPANSIONS` 顶层**，子条目里的会找不到：

| 注册表 | 影响 |
|---|---|
| `src/core/ability-registry.ts`（`byId`） | 子条目的能力查不到 → `abilityById` undefined → `infoDepth` 读成 0、钩子也不跑 |
| `src/core/unit-ai.ts`（`REGISTRY`） | 子条目的 `unitAi`（凝胶团块的 AI）注册不上 → `unitAiProfileOf` null |
| `src/core/mark-registry.ts` | 子条目的 `marks` 收不到（这条用不到，但顺手一起） |

**要补**：这三个注册循环都加一层 `for (const r of e.subRules ?? []) { … }`（照 items.ts 的写法）。
能力表"核心优先、同 id 不覆盖"的规则照旧。

### 4.3 实现落点（2026-12-24 已按此做完）

- **新目录** `src/core/containment/dawn-time/`：
  - `data.ts`：`DAWN_TIME = 'dawn-time'`、`DAWN_TIME_ABILITY = 'dawn-time-strike'`、`DAWN_TIME_DEPTH = 99`、
    `DAWN_BORN_ABILITY = 'dawn-born'`、`DAWN_BORN_DEPTH = 100`、`GEL = 'gel-lump'`、
    `GEL_DEF: UnitTypeDef`（数值见 4.1-5）、`GEL_AI_PROFILE_ID = 'gel-lump'`、`DAWN_TIME_SEAT_KEY = '@dawn-time'`；
  - `abilities.ts`：`DAWN_TIME_ABILITY_DEF`（`infoDepth: 99`）、`DAWN_BORN_ABILITY_DEF`（`infoDepth: 100`）；
  - `hooks.ts`：`settleDawnTimeOnTurnStart(s, api, player)` —— 遍历 `u.owner === player` 的单位，
    判断是否"重合城市/建筑"（`isOnCityOrBuilding`）；不重合 → `api.hurt(s, u, Math.ceil(maxHp/2), { sourceAbility: DAWN_TIME_ABILITY })`；
    之后 `u.hp <= 0` → `api.killUnit`（走完整死亡流程）→ `api.spawn(s, owner, GEL, x, y, board, 'internal')`；
    `dawnTimeReject`：带「破晓造物」的目标免疫 `dawn-time-strike`；
  - `ai.ts`：`GEL_AI`：`id: 'gel-lump'`，同图建筑单位 / 非废墟城市优先（能打就打：城 `SIEGE`、建筑 `ATTACK`，
    否则走过去）；没有时打单位；只看 `c.state`（雾图投影，不透视）；
  - `rule.ts`：`DAWN_TIME_RULE: Expansion`（`id: 'dawn-time'`），`units: [GEL_DEF]`、`abilities`、`unitAi: [GEL_AI]`、
    `hooks: { onTurnStart, rejectEffect, onUnitSpawned }`（`onUnitSpawned`：只开子条目、不开整包时包的
    `onUnitSpawned` 不跑 → 这里自己 `adoptContainmentSeat` 认 `@dawn-time` 席位）；
  - `index.ts`：导出。
- **装配**：`CONTAINMENT_SUB_RULES`（`proving-rule.ts`）= `[HALVING_RULE, DAWN_TIME_RULE, CONTAINMENT_PROVING_RULE]`。
- **`CONTAINMENT.manualNotes`** 加「## 破晓之时」三条。
- **`ANOMALY_MAIN`**（`containment/index.ts`）：`'dawn-time': { kind: 'rule', id: 'dawn-time' }`；
  子条目带的兵种（凝胶团块）也进候选形态（`buildUnfieldedCandidates` 循环里补 `for (const u of r.units ?? [])`）。
- **核心改动**（2026-12-24）：`ability-registry.ts` / `unit-ai.ts` / `mark-registry.ts` 注册循环收子条目
  （`[...EXPANSIONS, ...EXPANSIONS.flatMap(x => x.subRules ?? [])]`）；`build-manual.ts` 的 `liveUnits` 也收子条目兵种
  （凝胶团块进兵种表）。**没有新钩子**（沿用 `onTurnStart` / `rejectEffect` / `onUnitSpawned`）。

### 4.4 验收（已做，脚本 `scripts/tests/packs/dawn-time.test.ts` 7 项）

- 只开 `dawn-time` 子条目能进对局；写「包 + 子条目」(`['containment','dawn-time']`) 时包本体也在；凝胶团块在本局兵种表里。
- 回合开始：站在空地的一方单位挨 50% 最大生命伤害（无视护甲）；站在城市 2×2 里或建筑单位的格上的不挨。
- 因这一下死的 → 原地生成 1 只凝胶团块，归 `@dawn-time` 席位；被挡下没死的不生成。
- 凝胶团块带「破晓造物」→ 免疫 `dawn-time-strike`；普通兵会被打到。
- 凝胶团块 AI：有建筑/城市优先打它；没有时打单位。
- `npm run manual` 收容册多「破晓之时」小节 + 兵种表多凝胶团块；`test:rules` 1872 项全绿；smoke-dom 507。

### 4.5 扩展包语义：包和子条目各是各的（2026-12-24 作者定，取代 `disabledSubRules`）

作者 2026-12-24 定：**勾选扩展包不再默认同时开启所有子条目**。
- 包 id 在 → 只开**包本体**（它自己的兵种/钩子/规则），子条目一个都不带；
- 子条目 id 写出来才开（包 id 在不在都不影响）；「包 + 子条目」= 包本体 + 那几条子条目；
- **关包本体 = 把所有子条目一起关掉**（用户 2026-12-24 定）；关包还会级联关掉依赖它的包；
- 由 `resolveExpansionSelection` / `enabledExpansionIds` / `enabledSubRuleIds` / `expansionUnitsFor` /
  `activeExpansions` / `normalizeExpansionIds`（不再吞子条目）/ `rule-toggle.ts` 整套改口径；
  `DEFAULT_CONFIG.expansionIds` 仍是 `['tactics','bloodbath','turn-order-comp']`（包本体 + 两条子条目，其余 10 条不开）。
- 老用例不再需要 `disabledSubRules`（已删掉）：开收容包本体不再带出半衰期/破晓之时，老测试照旧；
- 现成的收容章节关卡（`expansions.require: ['containment']`）也只开收容包本体，**不会**自动带半衰期/破晓之时。

### 4.6 2026-12-24 晚调整（作者）：数值 / 能力改名 / 两条新能力 / 生成单位裁决

- **凝胶团块数值**：生命 100 → **300**、护甲 100 → **15**（攻 100 / 移 2 / 射 2 / 视 8 不变）。
- **能力改名**：伤害能力原「破晓之时」→ **「破晓之光」**（id 仍是 `dawn-time-strike`，深度 99）。
- **破晓的同化** `dawn-assimilate`（深度 98，凝胶团块自带）：凝胶团块击杀的**非建筑**单位 →
  原地生成 1 只凝胶团块（`onUnitKilled` 钩子，来源 `dawn-assimilate`）。击杀建筑不生成。
- **破晓的呼唤** `dawn-call`（深度 99，凝胶团块自带）：**破晓之时阵营（`@dawn-time`）的回合开始时**，
  在场上随机陆地（`terrainPassable` 且没人的格，任何棋盘；`api.hashPick` 确定性随机）生成 1 只凝胶团块。
  实现挂 `onTurnStart`：`isDawnSeat(player)` → 呼唤 / 其他阵营 → 原来的 50% 伤害结算。
- **生成单位时的信息深度裁决**（作者）：某一格**造 / 生成单位**时，若该格被**现实稳定光环**覆盖，
  就做信息深度裁决，深度低的无效化。
  实现：`rejectEffect` 闸门的 `kind` 增加 `'spawn'`；`api.spawn` / `api.spawnNear` 新增可选参数
  `sourceAbility`（缺省 = 深度 0），生成前调 `rejectSpawnGate` → 扩展的 `rejectEffect`（`kind: 'spawn'`）。
  现实稳定锚的 `realityAnchorReject` 按**格子**判光环（`inRealityAnchorAuraAt`，生成前还没有真单位）；
  口径沿用既有稳定锚：只挡深度 (0,100)（深度 0 的普通生成照常；≥100 不挡）。
  破晓之时的三处生成都带上了来源：50% 致死→`dawn-time-strike`(99)、呼唤→`dawn-call`(99)、同化→`dawn-assimilate`(98)。
  ⚠️ `doRecruit`（城市/营招募，没有来源能力 = 深度 0）不经过光环拦截（按稳定锚「深度 0 照常」的口径）。

---

## 五、常态（第 3 条，待细化）

**灵感原文**：如果持续 10 回合没有时代升级或者兵种数量创造新纪录，之后每回合召唤一个随机收容物进场。

**落点**：
- **计时**：`state.round` 一圈 +1（全局回合）计数，连续 10 圈没有任何一次"时代升级 / 兵种数量新纪录" → 进入持续状态。
- **"时代升级"的检测** ⚠️ 要作者明确：城市升时代（`city.era` 变高，`applyCityUpgrade` / `UPGRADE` 动作），
  还是单位升到更高时代？两者检测点不同。
- **"兵种数量创造新纪录"** ⚠️ 要作者明确：全场单位总数创新高？还是某种兵 / 某阵营创新高？
  要存历史最高值（放 `state.custom` 或子条目自己的存档字段——注意存档兼容只走 `save-migrate.ts`）。
- **召唤**：用现有 `buildUnfieldedCandidates()`（`containment/index.ts`）+ "未进场"扫描（`spiral-road/release.ts`），
  落点由收容物自己声明（`placement-hooks.ts`）；参照「资料卷」的"随机召唤一只未进场收容物"。
- **每回合时机**：全局一圈触发一次（`onRoundStart` 类时机，或 `onTurnStart` 按 round 去重）。

---

## 六、死亡终结（第 4 条，待细化 / 最重）

**灵感原文**：死亡将会不再发生（清场函数被拦截），单位生命值变成 0 的时候不会死亡，
而是获得永恒负面状态「身后事」，每回合积累 10×n² 点疯癫度，n 为「死后时间」，
当疯癫度大于血量的时候，会触发阵营转换进入「身后事」阵营，随机移动和随机攻击。

**现状**：死亡唯一入口 `killUnit`（`rules.ts:5641`），批量清场 `sweepDead`（`rules.ts:5736`）里调它。
已有"死亡前裁决" `diffKill` / `askKillVeto`（瘦长「不死之身」、蜡像「锁血」用它挡死）。

**两条路（要拍板）**：
- A. **复用 `diffKill` 盾**：给全场单位挂一条 `diffKill` 返回 `true` 的能力——只挡"死不发生"，
  但 **亡语 / `onUnitKilled` 仍会照跑**（因为那条路没拦住），语义不够"清场被拦截"。
- B. **在 `killUnit` 入口拦截死亡流程**：加一个世界规则钩子 `onBeforeDeath` / `interceptDeath`；
  开着「死亡终结」时 `killUnit` 不删单位、不跑亡语，而是 hp 归 0 + 贴「身后事」。
  这更贴近"清场函数被拦截"。**推荐 B**（要新加核心钩子）。
- **「身后事」**：永恒负面状态（`statusRemoveGate` 自身深度很高，清负面挡不掉）；
  `unit.custom['afterlife:n']` 记死后时间 n；每个回合加 `10×n²` 疯癫度。
- **触发阵营转换**：`convertUnit` 进「身后事」独立席位（类似收容物席位）；转后单兵 AI「随机移动随机攻击」。
- ⚠️ 待拍板：
  - "疯癫度 > 血量"里的"血量"是**当前 hp**（hp=0 时第一回合就触发）还是**最大生命**？
  - "每回合"是每全局回合还是每方回合开始；n 的定义要和它一致。
  - hp 归 0 后单位能不能继续被打/被行动（建议：锁住不行动、等转阵营）。
  - 转换是否过心灵坚壁（`askMindGate`）——「身后事」要多"深"？
  - "死亡终结"对城（`hurtCity`，不走 `killUnit`）和"遣散/桥塌落水"（`removeUnit`，不算死亡）的影响。
  - 和第 2 条「破晓之时」同时开时谁优先（死亡终结拦死 → 凝胶团块就不生成）。

---

## 七、后续顺序

1. ~~**半衰期**~~ ✅ 已完成（D1，2026-12-24）。
2. ~~**破晓之时**~~ ✅ 已完成（D2，2026-12-24）。
3. 常态（§五，先请作者拍板 ⚠️ 那几项）。
4. 死亡终结（§六，先请作者拍板 A/B 与 ⚠️ 那几项）。
   （在 §六 的待拍板里，`第 2 条「破晓之时」同时开时谁优先` 也要到时定。）
5. F 步：清理三条验收探针（`silt-probe` / `probe-rule` / `probe-item`）；G 步：收尾 `npm run ci` 一轮。
