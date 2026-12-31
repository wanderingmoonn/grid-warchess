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
| 3 | **常态** | 连续 10 圈没有时代升级 / 单位种类数新纪录 → 之后每圈召唤一只随机收容物进场 | ✅ 完成（2026-12-24 晚，D3） | §五 |
| 4 | **死亡终结** | 拦截单位死亡（不记击杀、建筑/城市不拦；过信息深度裁决，被稳定锚无效化就走正常死亡）；hp=0 的单位每个 turn 开始贴「身后事」（永恒、每单位回合攒 10×n² 疯癫度、视野 +⌈疯癫度^(1/10)⌉、超最大生命转「死者」阵营，过心灵坚壁） | ✅ 完成（2026-12-24 晚，D4） | §六 |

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
5. **破晓之时阵营颜色 = 肉色**（作者 2026-12-24 晚定）：席位 `Seat.color` 取 `DAWN_TIME_SEAT_COLOR = '#e8b89a'`
   （浅肉粉，深色底上不发灰，不撞 A 的 `#a64b40` 和烤面包机的 `#c98a45`）。实现：`adoptContainmentSeat` 多一个可选
   `color` 参数，`DAWN_TIME_RULE.hooks.onUnitSpawned` 认领 `@dawn-time` 席位时带上它。
6. **凝胶团块**（新兵种）：
   - 数值（用户 2026-12-24 定；同日晚**调整**：生命 300、护甲 15）：生命 **300** / 攻击 100 / 护甲 **15** / 移动 2 / 射程 1（2026-12-31 从 2 改 1）/ 视野 8；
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

- **凝胶团块数值**：生命 100 → **300**、护甲 100 → **15**（攻 100 / 移 2 / 视 8 不变；射程 2026-12-31 从 2 改 1）。
- **能力改名**：伤害能力原「破晓之时」→ **「破晓之光」**（id 仍是 `dawn-time-strike`，深度 99）。
- **破晓的同化** `dawn-assimilate`（深度 98，凝胶团块自带）：凝胶团块击杀的**非建筑**单位 →
  原地生成 1 只凝胶团块（`onUnitKilled` 钩子，来源 `dawn-assimilate`）。击杀建筑不生成。
- **破晓的呼唤** `dawn-call`（深度 99，凝胶团块自带）：**破晓之时阵营（`@dawn-time`）的回合开始时**，
  在场上随机陆地（`terrainPassable` 且没人的格，任何棋盘；`api.hashPick` 确定性随机）生成 1 只凝胶团块。
  实现挂 `onTurnStart`：`isDawnSeat(player)` → 呼唤 / 其他阵营 → 原来的 50% 伤害结算。
  **2026-12-31 用户定：不刷脸**——候选格还要排除**任何非收容物阵营**的「可攻击范围」
  （= 那一方的视野并集 ∩ 射程并集，`rules.attackableCellsOf` 经 `common/attackable-cells-hook.ts` 注入；
  射程按单位当前位置、不含走位）。全被排除时这次不长。
- **生成单位时的信息深度裁决**（作者）：某一格**造 / 生成单位**时，若该格被**现实稳定光环**覆盖，
  就做信息深度裁决，深度低的无效化。
  实现：`rejectEffect` 闸门的 `kind` 增加 `'spawn'`；`api.spawn` / `api.spawnNear` 新增可选参数
  `sourceAbility`（缺省 = 深度 0），生成前调 `rejectSpawnGate` → 扩展的 `rejectEffect`（`kind: 'spawn'`）。
  现实稳定锚的 `realityAnchorReject` 按**格子**判光环（`inRealityAnchorAuraAt`，生成前还没有真单位）；
  口径沿用既有稳定锚：只挡深度 (0,100)（深度 0 的普通生成照常；≥100 不挡）。
  破晓之时的三处生成都带上了来源：50% 致死→`dawn-time-strike`(99)、呼唤→`dawn-call`(99)、同化→`dawn-assimilate`(98)。
  ⚠️ `doRecruit`（城市/营招募，没有来源能力 = 深度 0）不经过光环拦截（按稳定锚「深度 0 照常」的口径）。

---

## 五、常态（第 3 条，详细方案 V2 · 2026-12-24 晚按作者拍板重写）

**灵感原文**：如果持续 10 回合没有时代升级或者兵种数量创造新纪录，之后每回合召唤一个随机收容物进场。

> 2026-12-24 晚作者补充口径（已写进下面）：
> 1. 「兵种数量创造新纪录」指代的是 **「单位的种类数数量」**——不是某种兵的数量；
> 2. 「召唤收容物」就是和之前两种能召唤其他收容物的机制（螺旋路、资料卷）差不多；
> 3. 10 圈写成**常量**方便调；被解除后，下一次还要再等 10 圈；
> 4. 召唤要**参与信息深度裁决**，之前那两种也要，这次一起看看有没有漏；
> 5. 给世界规则类收容物「常态」一项名为「**常态**」的能力，效果就是上述机制，**深度 101**；
> 6. 查一下 3 种召唤机制能不能召唤世界规则类收容物进场（进场 = 启用该子条目）；「破晓之时」的主体是
>    这条世界规则，凝胶团块是衍生物，按进场逻辑衍生物不被选中。

### 5.1 一句话口径（已拍板）

- **计时单位 = 一圈**（`state.round`，所有人各走一次算一圈；两人局 = A 一次 + B 一次）。
  连续 **`NORMAL_QUIET_ROUNDS`（= 10）圈**里既没有「时代升级」也没有「单位种类数刷新纪录」→ 进入**持续状态**；
  进入之后**每个阵营自己的回合开始时**召唤 1 只未进场的收容物进场；期间只要再出现一次
  「时代升级」或「单位种类数刷新纪录」→ **解除**，计时从 0 重新数（下次还要再等 10 圈）。
- 两个事件的判定口径（作者 2026-12-24 晚拍板）：
  - **Q1 时代升级**：任何一座**有主的、非废墟的城**把 `city.era` 升高了（`applyCityUpgrade` 是唯一落点：
    手动升级 `doUpgrade` 和进化顺带升城 `musouCityUpgrades` 都经过它；新建/易主不算）→ 算一次事件。
  - **Q2 单位的种类数刷新纪录**：**某个阵营**在场的**单位种类数**（按 `u.type` 去重、只数 `hp > 0`；
    **建筑也算、物品也算**（作者 2026-12-24 晚定）；每方各记各的历史最高）> 该方历史最高 → 算一次事件。
    - 口径按字面「单位的种类数数量」：数的是"种类有几种"，不是"某种兵有几只"；
    - 开局时先把每方当前种类数记成初始最高（否则开局的兵第一圈就"刷新纪录"）；
    - **只统计非收容物阵营**（作者 2026-12-24 晚定）：收容物自己的席位（`@` 开头 / `containment:seat`）不算、
      收容物兵种（`traits['containment:anomaly']`，如凝胶团块、雕像）也不算——它们不该给常态计时续命或触发解除。
  - **Q3「每回合」改成 = 每个 round（一圈）开始时召唤一次**（作者 2026-12-24 晚定：不用"每方各自回合开始"，
    免得收容物席位跟着一起触发、容易出问题）。**召唤挂在 `onRoundEnd`（一圈走完那一下）**：
    ① 这一圈里有没有「时代升级 / 种类数新高」→ 有就静默清零（若在持续态里则解除），没有就静默 +1；
    ② 静默达到 10 圈 → 进入持续态；
    ③ 在持续态里 → 这时**召唤 1 只**未进场收容物（一圈一次）。
    - 这个时机要用核心已有的「一圈走完」信号：`doEndTurn` 里的 `roundAdvanced`（`round` +1 那一下）。

### 5.2 「常态」能力（作者 2026-12-24 晚定）

- 能力 id **`normal`**，名字「**常态**」，`infoDepth: 101`（作者 2026-12-24 晚定）。
- 它挂在哪里：世界规则子条目「常态」是一**条规则**，没有单位、没有席位——所以它和「破晓之光」等
  一样是**世界规则自带的机制能力**（`NORMAL_RULE.abilities = [NORMAL_ABILITY_DEF]`，子条目的能力
  已由 `ability-registry` 的 subRules 循环登记）。**它不被任何单位带着**，效果就是本节这套机制：
  - 它的深度 101 有两个用处：① 作为「常态召唤」这次生成的 `sourceAbility`（见 5.4 生成裁决）；
    ② 记在手册/词条上，让玩家查到「常态」是一条深度 101 的能力。
- 能力文案：`常态：连续 10 圈没有时代升级或单位种类数新纪录，之后每圈召唤一只随机收容物进场。`

### 5.3 召唤：沿用「螺旋路」「资料卷」的同一条路（作者：和之前两种差不多）

- 走 `releaseUnfieldedContainment(s, api, at, by)`（`spiral-road/release.ts`）：
  ① `unfieldedContainmentOf(s)` 扫全场列出**未进场**的收容物；
  ② `api.hashPick` 随机挑一只（确定性随机，同一存档重放结果一致）；
  ③ 取它的**主体形态**（`main`；没写退回 `forms[0]`）→ `api.releaseIntoMatch(s, kind, id, { at, by })`
  → 核心 `fireExternalEnter` 走各收容物自己的落点声明（`placement-hooks.ts`）/ 默认落点。
- **"进场"对世界规则类 = 启用这个子条目**（`fireExternalEnter` 的 `kind === 'rule'` 分支本来就走
  `setRuleOn(s, id, true, by)`）。所以常态/螺旋路/资料卷都能把「半衰期」「破晓之时」「常态」本身
  作为一次召唤结果放进场（启用 = 进场）。
- **衍生物不被选中**：`buildUnfieldedCandidates()` 里「破晓之时」的主形态是 `{ kind: 'rule', id: 'dawn-time' }`
  （`ANOMALY_MAIN` 已写），凝胶团块是它的形态之一；`releaseUnfieldedContainment` 取 `main` → 只会放规则本身。
  常态的 `ANOMALY_MAIN` 加 `'normal': { kind: 'rule', id: 'normal' }`（它没有衍生物）。
- 候选池空（所有收容物都进场了）→ 这一回合什么都不发生（不报错、不刷日志）。
- 常态的召唤 `sourceAbility` = `normal`（深度 101）。

### 5.4 信息深度裁决：三种召唤机制一起查（作者要求）——**修复已做（2026-12-24 晚，提交见下）**

**查的结果（修之前）：** 之前两种（螺旋路、资料卷）确实漏了——`placement-hooks.ts` 的三个
`placeContainment*` 都没有把「是谁在召唤」当 `sourceAbility` 传下去（单位/地形都是深度 0，
物品直接写 `drops`、连裁决点都没有）；只有破晓之时那三处生成带了来源。

**已做的修复（第一轮，先修 bug）：**

1. **来源能力一路贯通**：`ExternalEnterCtx.sourceAbility` 新增 → `api.releaseIntoMatch(…, { sourceAbility })`
   → `releaseUnfieldedContainment(…, sourceAbility)` → `placement-hooks.ts` 的 `placeContainmentUnit` /
   `placeContainmentTerrain` / `placeContainmentItem` → `api.spawn`（第 7 参）/ `api.changeTerrain`（第 5 参）/
   新增的 `api.spawnItem`；`fireExternalEnter` 的默认落点分支（单位/地形/物品）也带上来源能力。
2. **螺旋路**：它的机制做成能力，名字叫「**螺旋路**」`spiral-road-anomaly`，**深度 10**（作者定）——
   之前它只是词条、没有深度。触发召唤时它当来源能力：落点被现实稳定光环（100）覆盖 → 10 在 (0,100) → 被无效化。
3. **资料卷**：「资料卷持有者」`dossier-holder` 补上**深度 42**（作者定）；「翻阅」召唤时它当来源能力。
4. **生成物品的裁决点**：新增 `rejectItemSpawnGate`（`rejectEffect` 的 `kind: 'item-spawn'`）和
   `api.spawnItem(s, x, y, board, fromType, opts)`；现实稳定锚按**格子**判（`inRealityAnchorAuraAt(…, 1)`）；
   `placeContainmentItem` 改走 `api.spawnItem`。日常掉落（阵亡/开箱/放下物品）不传来源 = 深度 0，照常不受光环影响。
5. **现实稳定锚** `realityAnchorReject` 支持 `kind = 'item-spawn'`。

> 世界观一致：稳定锚挡 (0,100)；**常态深度 101 不会被光环挡**（>100 放行）。螺旋路 10、资料卷 42 在光环里会被挡。

**测试**：`spiral-road.test.ts` 加 2 条（能力深度 = 10；外部进场来源一路传到落点、光环内被挡/光环外照常）；
`reality-anchor.test.ts` 加 1 条（生成物品裁决：光环内深度 42 放不下、光环外放下、深度 0 照常）；
`dossier.test.ts` 加 1 条（能力深度 42）。`test:rules` 1884 全绿、`test:ui` 507+10+12 全绿、`npm run manual` 已重生。

### 5.5 实现落点（拍板后照这份动）

| 文件 | 改什么 |
|---|---|
| `src/core/containment/normal/data.ts`（新） | `NORMAL = 'normal'`、`NORMAL_ABILITY = 'normal'`、`NORMAL_DEPTH = 101`、`NORMAL_QUIET_ROUNDS = 10`（常量，方便调） |
| `src/core/containment/normal/state.ts`（新） | 计时/历史最高种类数/生效标记，全放 `state.custom['normal:...']` 命名空间（**不动 `types.ts`、不 +存档版本号**） |
| `src/core/containment/normal/rule.ts`（新） | `NORMAL_RULE: Expansion`（`id: 'normal'`，名字「常态」）：`abilities: [NORMAL_ABILITY_DEF]`、`hooks.onRoundEnd`（一圈走完：静默 +1 / 事件清零 / 达 10 进持续态；**在持续态里就在这一刻召唤 1 只**——每 round 一次，不是每方各自回合开始）、`hooks.onRuleEnabled`（开局/中途打开时初始化初始最高种类数） |
| `src/core/expansions.ts` + `merge-hooks.ts` | 新钩子 `onRoundEnd?`（`VOID_HOOKS` 登记）；新事件通知 `onWorldEvent?`（或复用）给「升级/新纪录」用 |
| `src/core/rules.ts` | ① `doEndTurn` 里 `roundAdvanced === true` 那一下调 `onRoundEnd`；② `applyCityUpgrade` 成功后通知「时代升级」；③ `api.spawn` 成功后 + 每回合开始扫一遍 `s.units` 算「某方单位种类数 > 历史最高」→ 通知「新纪录」 |
| `src/core/containment/proving-rule.ts` | `CONTAINMENT_SUB_RULES` 加 `NORMAL_RULE`（排 dawn-time 之后、探针之前）|
| `src/core/containment/index.ts` | `manualNotes` 加「## 常态」；`ANOMALY_MAIN` 加 `'normal': { kind: 'rule', id: 'normal' }` |
| ✅（已做）`placement-hooks.ts` / `rules.ts` / `spiral-road/release.ts` / `ability-hooks.ts` / `expansions.ts` | §5.4 的来源能力贯通（`ExternalEnterCtx.sourceAbility`、`releaseIntoMatch opts`、`placeContainment*` 传 `api.spawn` / `api.changeTerrain` / `api.spawnItem`）+ `rejectItemSpawnGate`（`kind:'item-spawn'`） |
| ✅（已做）`spiral-road/*` / `dossier/*` | 螺旋路能力名「螺旋路」深度 10；资料卷持有者深度 42；调用时传来源能力 |
| `scripts/tests/packs/normal.test.ts`（新） | 守规则用例（见 §5.6）|
| `public/manual-*.html` | `npm run manual` 同一次提交 |

> 存档：新增计数全写 `state.custom` 命名空间，缺省按 0/开局初始化；**不改 `GameState.version`、不加迁移**。

### 5.5bis D3 已完成（2026-12-24 晚）——实现落点与验收记录

- 新目录 `src/core/containment/normal/`：`data.ts`（`NORMAL='normal'`、`NORMAL_ABILITY='normal'`、`NORMAL_DEPTH=101`、
  `NORMAL_QUIET_ROUNDS=10`、`NORMAL_CUSTOM_KEY='normal:state'`）、`abilities.ts`（能力「常态」深度 101）、
  `state.ts`（`normalStateOf` / `normalStateFor` / `unitKindsOf` / `unitKindsBySeat` / `recordKinds` /
  `checkKindsRecord` / `markNormalEvent` / `initNormalState`）、`hooks.ts`（`normalOnRoundEnd` /
  `normalOnTurnStart` / `normalOnWorldEvent` / `normalOnRuleEnabled`）、`rule.ts`（`NORMAL_RULE`：挂钩子
  `onRoundEnd` / `onTurnStart` / `onWorldEvent` / `onRuleEnabled`）、`index.ts`。
- 核心改动：`ExpansionHooks` 加 `onRoundEnd?`（`{state, round, api}`）与 `onWorldEvent?`（`{state, kind:'era'|'kinds', player?}`）；
  `merge-hooks` 的 VOID 名单登记；`rules.ts` 的 `doEndTurn` 在 `roundAdvanced` 那一下调 `onRoundEnd`；
  `applyCityUpgrade` 成功后发 `era`；`api.spawn` 成功后发 `kinds`（通知扩展看一眼种类数）；
  `GameState` 加可选 `custom?: Record<string, unknown>`（整局级扩展沙盒，核心不读不写；老存档 undefined）。
- 装配：`CONTAINMENT_SUB_RULES`（`proving-rule.ts`）= `[HALVING_RULE, DAWN_TIME_RULE, NORMAL_RULE, CONTAINMENT_PROVING_RULE]`；
  `ANOMALY_MAIN` 加 `'normal': {kind:'rule', id:'normal'}`；`manualNotes` 加「## 常态」。
- 验收：`scripts/tests/packs/normal.test.ts` 7 项全绿（只开子条目能进、能力深度 101；连续 10 圈 → 进入常态并召唤；
  时代升级清零解除 + 再等 10 圈；种类数（去重、建筑算、物品算）→ 新纪录；世界规则被召进=启用子条目且破晓之时
  主形态是规则本体；候选池空静默不报错；来源深度 101 在稳定锚光环内照常放下）。
  `test:rules` 1891 全绿、`test:ui` 507+10+12 全绿、`npm run manual` 已重生（手册多「常态」小节 + 能力 204 条）。

### 5.6 验收

1. 只开 `normal` 子条目能进对局；整包开时也在；`normal` 能力深度 = 101。
2. 默认对局（没升级、种类数不涨）连续 10 圈结束 → 进入常态；**下一圈**每方回合开始各召唤 1 只未进场收容物。
3. 中途升一级城（`applyCityUpgrade`）→ 静默清零、常态解除；之后再静默 10 圈才重新进入。
4. 某方多了一种新兵（种类数 > 历史最高）→ 同样清零/解除。
5. 所有收容物都在场时召唤静默（不报错）。
6. 三种召唤机制（螺旋路 / 资料卷 / 常态）都传了来源能力；现实稳定光环覆盖的格子上：
   常态（101）不被挡，来源深度 (0,100) 的会被挡。
7. 世界规则型收容物（半衰期/破晓之时/常态）可以被三种机制"召唤进场"= 启用子条目；「破晓之时」被选中时启用的是规则本身、不是凝胶团块。
7b. 常态召唤只在一圈结束时发生一次（不跟收容物席位的回合开始挂钩）。
8. 规则书收容册多「常态」小节；`npm run manual` 与代码同一次提交。

### 5.7 小值（作者 2026-12-24 晚已全部拍板）

1. 螺旋路：机制做成能力「螺旋路」，深度 **10** → ✅ 已做。
2. 资料卷：「翻阅」深度 **42** → ✅ 已做。
3. 补一个**生成物品的裁决点** → ✅ 已做（`rejectItemSpawnGate` / `api.spawnItem` / `kind:'item-spawn'`）。
4. 单位种类数：**建筑也算、物品也算** → 写进 §5.1 Q2，常态开工时照此实现。
5. 「每回合」改成**每个 round 开始时召唤一次** → 写进 §5.1 Q3（挂在 `onRoundEnd`），不再跟席位回合挂钩。

> 至此常态方案 V2 口径齐了；常态已完成（D3，2026-12-24 晚）。

---

## 六、死亡终结（第 4 条 · 方案 V1 · 2026-12-24 晚按作者拍板）

**灵感原文**：死亡将会不再发生（清场函数被拦截），单位生命值变成 0 的时候不会死亡，
而是获得永恒负面状态「身后事」，每回合积累 10×n² 点疯癫度，n 为「死后时间」，
当疯癫度大于血量的时候，会触发阵营转换进入「身后事」阵营，随机移动和随机攻击。

> 2026-12-24 晚作者拍板（已写进下面）：
> 1. 机制做成**能力**（参与信息深度裁决）：名为「**死亡终结**」，**信息深度 66**；
> 2. 效果 = **拦截单位死亡时的清场**（**建筑和城市不拦截**）+ **每个 turn 开始时**给所有
>    「没有身后事状态的 hp=0 单位」施加「身后事」；
> 3. **拦截死亡也参与信息深度裁决** → 被**现实稳定光环**（深度 100）覆盖的地方：「拦截死亡」
>    经比较（66 < 100）被**无效化** → 走**正常的死亡流程**（照常死）；
> 4. **不记击杀**（被拦截的那一下不算谁杀的）；
> 5. 「身后事」状态**信息深度 66**，效果 = 积累疯癫度 + **视野 + ⌈疯癫度^(1/10)⌉**（「增益」）+
>    疯癫度 > 最大生命值时**陷入疯狂、转换阵营**；**转换要过心灵坚壁**；**转换后还继续积累**；
> 6. 「每回合」= **每个单位自己的回合开始**（走 `StatusDef.onTurnStart`）；
> 7. **n 起始 = 0**（第一次结算 +10）；身后事阵营名字 = **「死者」**，颜色 = **黑色**；
> 8. 其它按 AI 推荐：用 `maxHpOf` 比；hp=0 的尸体不特殊处理；`custom['afterlife:...']` 存数。

### 6.1 一句话口径（已拍板）

- **能力「死亡终结」**（id `death-end`，**infoDepth 66**）：世界规则子条目「死亡终结」
  （id `death-end`）自带的机制能力，不被任何单位带着。
  - ① **拦截死亡**：任何单位要走 `killUnit` 时，如果拦下这一下——**不删单位、不跑亡语、
    不记击杀、不掉落、不写「被消灭」**；把 `hp` 夹到 0，写一条「没死」战报。
    **建筑（`category === 'building'`）与城市不拦**（城走 `hurtCity`/`destroyCity`，本来就不经
    `killUnit`；建筑走 `killUnit` 但被放行）。
  - ② **补挂身后事**：某个 turn 开始（某方回合开始，`onTurnStart`）时，遍历**全场**所有
    `hp <= 0` 且**身上没有「身后事」**的单位 → 尝试施加「身后事」状态（来源 = 「死亡终结」能力，深度 66）。
    这次走「状态施加前」裁决（`statusApplyGate`）→ **现实稳定锚**（光环深度 100）参与：
    光环内 66 < 100 → **无效化**（贴不上）；光环外的照常贴。
- **状态「身后事」**（id `afterlife`，**infoDepth 66** = `traits['containment:infoDepth']`）：
  - **永恒**：`noDecay: true`；净化类清负面走 `statusRemoveGate`——比 66 浅的**清不掉**，
    ≥ 66 的才可能清掉。
  - **每回合**（= **这个单位自己所属那一方的回合开始**，`StatusDef.onTurnStart`）：
    `n`（死后时间，起始 0）**+1**，`疯癫度 += 10 × n²`（第 1 回合 +10，第 2 回合 +50，第 3 回合 +140…）。
  - **视野增益**：`modifyVision` 返回 `视野 + ⌈疯癫度^(1/10)⌉` 格（`10^0.1≈1.26→2`、`100^0.1≈1.58→2`…）。
  - **陷入疯狂**：当 **疯癫度 > `maxHpOf(unit)`（当前生命上限）** → 触发**阵营转换**：
    走 `convertUnit(s, u, '@afterlife', ..., { sourceAbility: 身后事能力 id })` → **过心灵坚壁
    （`askMindGate`）**——被挡住就不转、下回合继续攒；转进 **「死者」** 阵营（席位 `@afterlife`，
    名字「死者」、**颜色黑色**）。**转换后照样继续积累疯癫度**（状态还在，照常结算）。
- **「死者」阵营**：独立席位 `@afterlife`（和烤面包机/破晓之时同类：`custom['containment:seat']=true`、
  `controller: {kind:'ai'}`、`state: 'active'`），单位挂单兵 AI「随机移动 + 随机攻击」。
- **不记击杀**：被拦截死亡的那一下不写 `kills` / `killTally`、不给凶手击杀奖励。

### 6.2 几个连带点（已按推荐定，写在方案里备查）

| 点 | 口径 |
|---|---|
| **现实稳定光环** | 拦截死亡走 `rejectEffect`（kind `kill`）→ 66 ∈ (0,100) → **被无效化** → 走正常死亡流程（照常死、该生成的凝胶团块照常生成、照常记击杀）。**光环只影响“拦截死亡”这一下，状态施加也是另一处裁决**（见 6.3 路径②） |
| **稳定锚对“补挂身后事”** | 同样 66 < 100 → 光环内的 hp=0 单位贴不上身后事 → 就“卡”在 hp=0（下个 turn 开始再试；离开光环就贴上了） |
| **建筑 / 城市** | 建筑放行（照常死）；城市走 `destroyCity`，不经 `killUnit`，不受影响 |
| **认输 / 撤军 / 删除阵营** | 走 `withdrawUnits`（直接 filter）/ `removeSeatWithThings`，不过 `killUnit`，不受影响 |
| **和破晓之时同开** | 死亡终结拦死 → `onUnitKilled` 不跑 → 破晓之时的「同化/破晓之光致死生成凝胶团块」不触发；破晓之光的 50% 伤害照打（打到 hp=0 就卡住不死） |
| **「每个单位自己的回合开始」** | 用 `StatusDef.onTurnStart`——`tickStatuses(s, nextPlayer)` 只处理 `u.owner === nextPlayer` 的单位，天然等于“它所属那一方的回合开始” |
| **hp=0 的尸体** | 不特殊处理：仍占位、仍挨打（再被打到还是被拦截）、`stillStands` 看 `hp>0`（不算活兵） |
| **n 起始** | 0：贴上身之后第一次 `onTurnStart` 记为 `n=1` → `+10` |
| **疯癫度上限/比较** | 用 `maxHpOf(unit)`（当前生命上限，含加成） |
| **数值存哪** | `unit.custom['afterlife:...']`（`n` / 疯癫度），不动 `types.ts`、不改存档版本号 |
| **转换后视野** | 继续随疯癫度涨（`modifyVision` 不区分转没转） |
| **胜负** | 照旧（`hp>0` 才算活兵）：全队被打到 hp=0 → 这一方站不住 → 判负 |

### 6.3 实现落点（开工照这份动）

| 文件 | 改什么 |
|---|---|
| **核心：新钩子 `interceptDeath`**（`expansions.ts` 的 `ExpansionHooks` + `merge-hooks.ts` 的 VOID 名单） | 形如 `interceptDeath?: (c: { state, victim, killer?, killerAbility? }) => boolean`；返回 true = **拦截这次死亡** |
| **核心：`killUnit`（rules.ts:5747）** | 开头（幂等检查之后、`dropItemsOnDeath` 之前）问一遍 `interceptDeath`：<br>① 先过 `rejectEffectGate(s, victim, 'kill', killerAbility, killer)` —— 现实稳定锚在光环内会按深度 66 < 100 返回 true（无效化拦截）→ 不拦、走正常死亡；<br>② 再问扩展的 `interceptDeath` 钩子（死亡终结返回 true）；<br>③ 被拦下：`hp = Math.min(hp, 0)`、**不动 units、不调 `fireKilled`、不记击杀、不掉落**，写一条「没死」战报，`return`；**建筑不拦**（在拦截判断里放行 `category==='building'`；城市本来就不走这条路） |
| **`src/core/containment/death-end/data.ts`（新）** | `DEATH_END='death-end'`、`DEATH_END_ABILITY='death-end'`、`DEATH_END_DEPTH=66`、`AFTERLIFE_STATUS='afterlife'`、`AFTERLIFE_DEPTH=66`、`AFTERLIFE_SEAT_KEY='@afterlife'`、`AFTERLIFE_SEAT_NAME='死者'`、`AFTERLIFE_SEAT_COLOR='#000000'`、`AFTERLIFE_AI_PROFILE='death-end-wander'` |
| **`src/core/containment/death-end/abilities.ts`（新）** | 能力「死亡终结」`DEATH_END_ABILITY_DEF`（id `death-end`、`name:'死亡终结'`、`infoDepth: 66`、`group:'defense'`），摘要 = 拦截清场（不记击杀、建筑/城市不拦）+ 每个 turn 开始给 hp=0 无身后事者施加「身后事」 |
| **`src/core/containment/death-end/status.ts`（新）** | `AFTERLIFE_STATUS_DEF: StatusDef`：`id:'afterlife'`、`name:'身后事'`、`polarity:'debuff'`、`tier:3`、`from:'containment'`、`noDecay:true`、`traits:{'containment:infoDepth':66}`、`onTurnStart`（`n += 1`；`疯癫度 += 10*n*n`；`疯癫度 > maxHpOf` 时调 `settleAfterlifeMadness`）、`modifyVision`（`+ Math.ceil(Math.pow(疯癫度, 0.1))`）；**`registerStatus(AFTERLIFE_STATUS_DEF)`**（文件加载即注册） |
| **`src/core/containment/death-end/hooks.ts`（新）** | `deathEndIntercept(c)`（拦截死亡：建筑放行；`hp = Math.min(hp,0)`；写战报）；`deathEndAttachAfterlifeOnTurnStart(s, api)`（每个 turn 开始：全场 hp<=0 且无「身后事」→ `putStatusFromExtension(s, u, 'afterlife', 1, undefined, DEATH_END_ABILITY)`，走 `statusApplyGate`：稳定锚在光环里会否决、光环外贴上）；`settleAfterlifeMadness(s, u)`（疯癫度超「最大生命」→ `api.convert(s, u, '@afterlife', logText, { sourceAbility: AFTERLIFE_STATUS })`，过心灵坚壁）；`ensureAfterlifeSeat`（仿烤面包机 `ensureToasterSeat`：`addSeat(@afterlife, 名字「死者」色黑)`）；`AFTERLIFE_AI` 单兵 AI |
| **`src/core/containment/death-end/ai.ts`（新）** | `AFTERLIFE_AI: UnitAiProfile`：仿 `toaster-wander` 的随机走 + `gel-lump` 的找最近可打目标攻击（随机移动 + 随机攻击） |
| **`src/core/containment/death-end/rule.ts`（新）** | `DEATH_END_RULE: Expansion`（`id:'death-end'`、`name:'死亡终结'`、`abilities:[DEATH_END_ABILITY_DEF]`、`unitAi:[AFTERLIFE_AI]`、`hooks: { interceptDeath, onTurnStart: deathEndAttachAfterlifeOnTurnStart, rejectEffect?: (classTierBypass 给 afterlife 走信息深度) }`） |
| **`src/core/containment/death-end/index.ts`（新）** | 出口 |
| **`src/core/containment/proving-rule.ts`** | `CONTAINMENT_SUB_RULES` 加 `DEATH_END_RULE`（排在 `NORMAL_RULE` 之后、探针之前） |
| **`src/core/containment/index.ts`** | 导出 `DEATH_END_RULE` 及常量；`ANOMALY_MAIN` 加 `'death-end': { kind:'rule', id:'death-end' }`；`manualNotes` 加「## 死亡终结」 |
| **`tests`：`scripts/tests/packs/death-end.test.ts`（新）** | 见 6.4 |

> 存档：不动 `types.ts`、不改 `GameState.version`；疯癫度/ n 放 `unit.custom['afterlife:...']`。

### 6.4 验收（写下用例的规则清单）

1. 只开子条目 `death-end` 能进对局；整包开也在；能力「死亡终结」深度 = 66；状态「身后事」深度 = 66。
2. 普通单位被打到 hp=0 → **不死**（还在 s.units）、**不记击杀**（无 kills/killTally 变化）、不会被 `onUnitKilled` 的亡语波及。
3. **建筑**被打到 hp=0 → 照常死（不被拦）；城市被攻破 → 照常塌（不受影响）。
4. **现实稳定光环**内：单位被打到 hp=0 → 拦截被无效化（66<100）→ **走正常死亡流程**（真的死、照常记击杀）。
5. 每个 turn 开始：hp=0 且无身后事的单位 → 施加「身后事」（光环外）；**光环内**贴不上（被无效化）。
6. 「身后事」每回合（单位所属方的回合开始）：`n` 从 0 → 1 → 2…；疯癫度累加 `10×n²`。
7. 疯癫度 > 最大生命 → 转阵营进入「死者」`@afterlife`（过心灵坚壁；被挡就不转、继续攒）；转后仍继续积累。
8. 「身后事」清不掉（比 66 浅的净化类 `purgeDebuffsWith` 清不掉）。
9. 视野增益 = `⌈疯癫度^(1/10)⌉`。
10. 与破晓之时同开：拦截死亡 → 不生成凝胶团块；光环内被无效化后走正常死亡 → 凝胶团块照常生成。
11. 候选池 / 规则书：`npm run manual` 收容册多「死亡终结」。

> 一句话：方案口径齐了；死亡终结已完成（D4，2026-12-24 晚；实现 `src/core/containment/death-end/` + 核心 `interceptDeath` 钩子 + `killUnit` 拦截分支）。

---

## 七、后续顺序

1. ~~**半衰期**~~ ✅ 已完成（D1，2026-12-24）。
2. ~~**破晓之时**~~ ✅ 已完成（D2，2026-12-24）。
3. ~~**常态**~~ ✅ 已完成（D3，2026-12-24 晚）。
4. ~~**死亡终结**~~ ✅ 已完成（D4，2026-12-24 晚）。
5. ~~F 步：清理三条验收探针（`silt-probe` / `probe-rule` / `probe-item`）~~ ✅ 完成（2026-12-25）；~~G 步：收尾 `npm run ci` 一轮~~ ✅ 完成（2026-12-25，退出码 0）。
