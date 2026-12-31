# 「收容」扩展包 —— 目录说明

> 从单文件 `containment-packs.ts`（651 行）拆成文件夹。
> 参照 `cultivation/`（修真）、`fantasy/`（奇想）、`seasons/`、`space/` 的组织方式。
>
> **大原则**：一个收容物一个文件夹（`statue/`）；包内**共用**的放 `common/`；
> `index.ts` 是装配车间（不含业务逻辑）；根部的 `containment-packs.ts` 只是薄壳。
>
> **总原则**：**所有机制都用「能力」来实现**——不要写死在兵种或物品上。
> 原因：信息深度裁决挂在**能力**上（深度写在 `AbilityDef.infoDepth` / 状态上用
> `traits['containment:infoDepth']`），机制如果不挂在能力上，就没有「能力」可拿来比深度，
> 两条规则撞上时就没有裁决的抓手。
>
> ⚠️ **「信息深度」只是内部实现词，玩家不该看到它**（2026-12-30 用户定）。
> 玩家要**靠自己理解优先级**，不要在规则书/面板/能力说明/物品说明/技能描述等**玩家可见的文字**里写
> 「信息深度」「深度 N」「深度比 X 深」；现实稳定锚这类「花钱提升」的东西也不说「提高信息深度」，
> 说「**提高现实稳定度**」。规则裁决该比的还是比，只是**别把数字和这个名字印给玩家看**。
> ——这条只管**玩家可见文字**（`manualNotes`、`AbilityDef.summary`、物品/技能/建筑的说明、面板文案）；
> 代码注释、测试断言、`infoDepth` 字段名、内部文档不在此列，照旧。

## 1. 目录与职责

| 路径 | 职责 | 备注 |
|---|---|---|
| `../containment-packs.ts` | **根入口薄壳**：re-export `CONTAINMENT` 和旧常量 | 只有两行 export，**不加逻辑**。`expansions.ts` / 测试只认它 |
| `index.ts` | **装配车间**：把各收容物的 `*_MODULE` 拼成 `CONTAINMENT`（`Expansion` 对象）；`CONTAINMENT_MODULES` 是收容物模块的唯一清单，`assembleContainment()` 负责拼装 | 加一只收容物 = 在 `CONTAINMENT_MODULES` 里加一项 |
| `proving-rule.ts` | **子条目清单**（`CONTAINMENT_SUB_RULES`：半衰期 / 破晓之时 / 常态 / 死亡终结） | 文件名是历史遗留（原是 `probe-rule` 验收探针；探针 2026-12-25 已清，现在只给 `CONTAINMENT.subRules` 当清单） |
| `constants.ts` | 包 id、占位状态、跨收容物共用的 custom 键（`containment:uncontrolled`） | 纯常量 + `registerStatus` |
| `common/` | **包内共用**（不属于某一个收容物） | 见下 |
| `common/info-depth.ts` | **信息深度的全部口径与比较**（`depthGate` / `killGate` / `statusRemoveGate` / `damageReduceGate` / `makeDamageReduceGate`） | 深度比较只住这一处，别在别处再写一份 |
| `common/merge-hooks.ts` | 多个模块同名钩子的合并（值钩子串联、无值钩子逐个调） | 新钩子名要登记进对应名单，见 §2 |
| `common/abilities/` | 包内**共用能力**（目前只有「超感知」） | 多数收容物能力不共用，只有少数放这 |
| `common/*-hook.ts` | **零依赖注入口**（`displace-hook` / `kill-hook` / `mind-hook` / `forced-walk-hook` / `item-added-hook`…） | 收容包不能 import `rules.ts`，核心能力从这里注入 |
| `statue/` | 第一只收容物「雕像」：**一物一文件夹** | 见下 |
| `statue/data.ts` | 兵种数据 `STATUE_DEF` + id 常量 | 数值唯一来源 |
| `statue/abilities.ts` | 雕像专属**能力定义**（凝视 / 粉末雨 / 状态抗性 / 掠过） | **机制写这里**，不写死在 `data.ts` |
| `statue/gaze.ts` / `dust.ts` / `ai.ts` | 规则实现 / 留痕结算 / 单兵 AI | 规则层和 AI 共用 |
| `statue/index.ts` | 总出口：汇总 `STATUE_MODULE`（units/abilities/unitAi/marks/hooks） | 下一只照这个形状建 |

## 2. 依赖方向（红线）

```
constants.ts
   ↑
common/abilities/* ← common/*-hook.ts（零依赖注入口）
   ↑
data.ts / abilities.ts（能力定义：机制写这里，并填 infoDepth）
   ↑
规则实现（hooks.ts / aura.ts / effect.ts …）   ai.ts
   ↑                                              ↑
   └──────────────── index.ts（模块出口）──────────┘
                         ↑
                   containment/index.ts（装配车间）
                         ↑
                   ../containment-packs.ts（薄壳）
```

- **箭头只能向上指，底层永远不 import 上层**（和修真 README 同一条）。
- **包内文件不许 import `rules.ts` / `unit-ai.ts`**（会成环）——核心能力走 `common/*-hook.ts` 的零依赖注入口：
  `rules.ts` 加载时 `inject*`，收容包 `ask*` / 用 `forcedWalkDeps().api`。照 `displace-hook.ts` / `kill-hook.ts` 的样子。
- 读规则层的纯查询（`boardIdOf`、`sameTeam`、`distBetweenUnits`、`terrainBlocksSight`、`addMark`/`marksOf`）可以 import——它们不会反向依赖本文件夹。
- 单兵 AI 走 `Expansion.unitAi` 表（模块的 `unitAi` 里注册），**不要**在别处 `registerUnitAiProfile`。
- ⚠️ `UnitTypeDef.aiProfile` 字符串必须对到某个注册 id——**对不上会静默变"不动"**（踩过：收割者）。测试里对一下。

## 3. 不在这里的东西（容易找错）

| 你以为在这 | 实际在哪 | 为什么 |
|---|---|---|
| 「信息深度」的比较 | `common/info-depth.ts` | 只是约定，核心不认识这个数 |
| 裁决的**时机**（「状态施加前」等钩子） | `src/core/ability-hooks.ts`（类型）+ `src/core/rules.ts`（调用） | 核心提供时机，比较住在收容包 |
| 单位级 `uncontrolled` 的**判定** | 核心 `rules.ts` 的 `isUnitUncontrolled` | 规则层要读它（命令拦截、自动执行） |
| 收容目标（关卡 goal） | 核心 `level.ts` | 关卡系统，不归扩展包 |
| `manualNotes` 的渲染 | `scripts/build-manual.ts` | 构建脚本 |
| 能力挂载的**基础实现** | `src/core/abilities.ts`（`AbilityDef.mount`）、`src/core/terrain-ability.ts`（地形调用器） | 核心能力层，不是收容包 |

---

## 4. 加一只收容物（**固定流程**）

> 新收容物 = 走完这张表；**表上每一项都要在提交说明里写「做了 / 不适用 + 为什么」**。

### 第 0 步：先选形式（五种，可叠加）

| 形式 | 模块里写什么 | 谁执行机制 |
|---|---|---|
| 单位型 | `units` + `abilities` + `unitAi` + `marks` | 单位身上的**能力**（`AbilityDef.hooks`）或 `hooks` |
| 地形型 | `terrainDefs`（`owner:'containment'`）+ `abilities` + `hooks` | 地形能力 `mount:'terrain'` + `terrainHooks`；跨格钩子走 `hooks` |
| 物品型 | `items`（`slot:'anomaly'`、`owner:'containment'`） | 物品写 `ability` 指到自己的**能力**；物品向钩子 `onEquip`/`onUnequip`/`onUse`/`canUse`（见 §5） |
| 世界规则型 | `subRules` 子条目（`containment/<名字>/rule.ts` 导出 `Expansion`）+ 它的 `hooks` | 已做完 4 条（半衰期 / 破晓之时 / 常态 / 死亡终结）；加进 `proving-rule.ts` 的 `CONTAINMENT_SUB_RULES`；见 `docs/DESIGN-CONTAINMENT-WORLD-RULES-2026-12-24.md` |
| 能力型 | `abilities` + `hooks`（`units: []`）+ `hooks.onAbilityEnteredFromOutside` 认领进场 | 已跑通（R4 E 行）：幸运儿 `lucky/`、勺子 `spoon/`（2026-12-25）——两条规矩：① `onAbilityEnteredFromOutside` 必须返回 `true`（认领这次纳入，否则核心走「默认落地」兜底）；② 模块里带这个钩子时，`buildUnfieldedCandidates` 会把它 `abilities` 里的每条能力自动登记成一只收容物（主形态 `ANOMALY_MAIN[能力id] = {kind:'ability', id}`） |
| 异空间型 | `spaces`（`SpaceDef`：一张新棋盘）+ `hooks.onSpaceEnteredFromOutside` 认领进场 | 已跑通：曲速泡 `warp-bubble/`、死境之门 `death-gate/`、无限空间 `infinite-space/`（2026-12-25~26）——正另外注意：**周期边界**用 `Board.wrap: true` 字段（核心按它绕：走/视线/射程）——**建图 = 进场**；模块里带 `onSpaceEnteredFromOutside` 时，`buildUnfieldedCandidates` 把它 `spaces` 里的每张图登记成一只收容物（主形态 `ANOMALY_MAIN[space.id] = {kind:'space', id}`，登记在 `ANOMALY_MAIN`）；地图列表那格图标字是「空」；`BoardKind` 是 `'space'`（老存档 `'shadow'` 在 `save-migrate.ts` v19 自动改）。跨图搬运一律过 `askDisplaceGate`（空间抗性 / 现实稳定锚才挡得住）。懒创建图建好后要清视图缓存（`cachedView = null`），否则实机看到的是地球地形副本。 |

### 第 1 步：建文件夹（一物一文件夹）

```
containment/<名字>/
  data.ts       数值唯一来源：*_DEF、id 常量、anomaly 归并键（traits['containment:anomaly']）
  abilities.ts  它独有的能力：*_ABILITY_DEF（机制写这里，并填 infoDepth）
  规则实现         hooks.ts / aura.ts / effect.ts / rot.ts …（纯函数，不 import rules）
  ai.ts          （单位型）单兵 AI profile
  index.ts       导出 X_MODULE + 供装配车间用的 settle* 函数
```
- **能力 ID 常量放 `data.ts`**（`abilities.ts` 引用）；**共用的能力放 `common/abilities/`**（先想清楚，多数不共用）。
- 多形态（同一只收容物有兵种 + 地形 / 物品）都用同一个 `traits['containment:anomaly']` 归并键。

### 第 2 步：机制必须挂到「能力」上（**本轮用户新定的硬要求**）

> 原因：信息深度裁决按**能力**查深度。机制写死在兵种/物品上 = 没有能力可查 = 没法和别人比深度。

| 机制落点 | ❌ 不要写死 | ✅ 写成 |
|---|---|---|
| 状态免疫、锁血、改伤害 | 兵种字段 / `ExpansionHooks` 里按 `type` 判 | 能力的 `diffStatusEffect` / `diffKill` / `absorbDamage`… 钩子 |
| 移动限制、穿地形、两栖 | 兵种字段（`passThrough` 等） | 能力的 hooks（`passThrough` / `terrainPhase` / `leapTerrain` / `amphibious` / `moveCost`） |
| 每回合效果、死亡效果 | `CONTAINMENT.hooks.onTurnStart` 里按 `type` 判 | 能力的 `hooks.onTurnStart` / `onUnitKilled`（或 `terrainHooks`） |
| 物品效果 | 物品 `onUse` 里直接改状态 / `grantsAbility` 列表 | 物品写 `ability` 指到能力；能力的 `onUse`/`canUse`/`onEquip`/`onUnequip` 钩子（见 §5） |
| 地形效果 | `hooks.onUnitStep` 里按地形 id 判 | 地形能力 `mount:'terrain'` + `terrainHooks` |
| 异空间进出 | 写死「谁该被关进来」的字段 | `spaces` 声明图 + 能力钩子（或模块 `hooks`）自己建图/搬运；建图走 `onSpaceEnteredFromOutside`，搬运走 `askDisplaceGate` |

- **每个能力都要写 `infoDepth`**（哪怕 0；0 = 最弱，会被所有正深度压过）。状态自身深度写
  `StatusDef.traits['containment:infoDepth']`。**没写深度 = 0**——新能力不写深度，它的抵抗会显成 0。
- `infoDepth` 的数值**必须在文档里能对上**（见 `docs/AUDIT-CONTAINMENT-CONFLICTS-2026-12-22.md` §1 的表）。

### 第 3 步：规则里过「三个问题」

1. **它会强改世界的哪一样？**
   - 状态 / 位移 / 死亡 / 地形 / 心智 / 伤害 → **必须**走下面速查表里的裁决入口，别直接改。
   - 属性 / 格子状态 / 变身（同化等）→ 目前**没有**走深度；在 `manualNotes` 写一句「这条不走信息深度，因为 X」，
     并在 `docs/TODO-CONTAINMENT-RULE-CONFLICTS-2026-12-23.md` 记一笔。
2. **它的深度是多少？**（`AbilityDef.infoDepth`）——写进深度表。
3. **别人能不能挡它？**（若改的是状态/位移/死亡/地形/心智之一，目标身上要有一条对应的抵抗能力；没有就是「没人能挡」，要明说）

### 第 4 步：五个裁决入口速查（走哪个用哪个，别新造第二个答案）

| 你要干的事 | 调哪个 | 抵抗方挂什么钩子 |
|---|---|---|
| 给目标贴状态 | `putStatusFromExtension(s, t, key, turns, source, 你的能力 id)` | `diffStatusEffect` |
| 强移 / 强拉目标 | `applyAction(s, {type:'MOVE',...})`（普通 MOVE 走完整流程） | — |
| 即死目标 | 不走即死，改 `api.hurt(s, u, ⌈最大血×1.01⌉, { sourceAbility })`（101% 无视护甲伤害，见 C4） | `absorbDamage` / 锁血 |
| 改地形 | `api.changeTerrain(s, board, x, y, to, 你的能力 id)` | 地形能力 `terrainChange`（异常场） |
| 心智类（吓跑 / 拉走 / 换阵营） | `applyMindActionFor({type:'MOVE',...}, {source, sourceAbility})` / `convertUnit(..., {sourceAbility})`（永远过 `askMindGate`） | `diffMind` |
| 清状态 | `purgeDebuffsWith(u, n, { state, removerAbility })` | 状态自身深度 / `diffStatusRemoval` |
| 让伤害变小 | 写 `absorbDamage` / `onBeforeLoseHp` 时**同时**写 `...Depth`（**按 victim 报**，不是包级常数） | `diffDamageReduce` |
| 看穿隐形 | 观察者能力写 `seeHidden` 钩子（`SeeHiddenCtx{hiddenAbility, hiddenDepth}`） | 隐形方写 `hidden` + `hiddenAbility` |

> ⚠️ **三条纪律**（踩过才写）：
> - `mergeHooks` 只合函数字段；**带「深度」的伴随字段（`absorbDamageDepth` / `onBeforeLoseHpDepth`）要在
>   `merge-hooks.ts` 的伴随表里登记、取 max**，否则第二个模块的会被丢掉。
> - `onBeforeLoseHpDepth` / `absorbDamageDepth` 必须**按 victim 判断**（`if (c.victim.type !== X) return 0`，
>   或者像生物力场那样 `isCandyFieldOn(state, victim) ? 37 : 0`），
>   不能「场上有能力就报数」。
> - `VOID_HOOKS`（`merge-hooks.ts`）里没有的钩子名会被当值钩子、只留第一个——新钩子要登记。

### 第 5 步：接入装配车间（`containment/index.ts`）

- `CONTAINMENT_MODULES` 加一项；
- 若模块有包级 `onTurnStart` / `onTurnEnd` / `onUnitKilled` / `onUnitDamaged` → 在对应**显式串接**里加一行。
  **顺序 = 谁先动手，是有意义的**（和「深度大者胜」是两套逻辑，见 §C1）；
- `manualNotes` 补 `## 名字` + 条目（解锁标记照现有写：`<!-- unlock: level:xxx -->` / `<!-- unlock: -->` = 永远锁）；
- 新词条进 `manual-unlocks.ts` 的 `CONTAINMENT_TERM_GATES`（**涂黑表**，不给条件 = 永远显示）。

### 第 6 步：测试（`scripts/tests/packs/<名字>.test.ts`）

- 只盯规则、不钉数值/文案：标题要能读成一句规则（`AGENTS.md` 二·二）；
- 四类必有：① 它生效；② 被更深的挡下；③ 更浅的挡不住；④ 关包 / 没能力时行为不变；
- 异空间型再加一条：**图没建之前不进场、建了才进场**，以及跨图搬运过 `askDisplaceGate`；
- 涉及「强改世界」→ 再补一条「深度相等时走引擎默认」；
- 加了外部进场落点 → 在 `placement-hooks.ts` / `placement.ts` 登记并补用例。

### 第 7 步：闸门与收尾

- `npx tsc --noEmit` 绿；只改 `src/core` → `npm run test:rules`；动 UI → `npm run test:ui`；
- 动到核心寻路 / 周期边界 / 多图渲染 → 额外**停下等人实机操作**（测试绿不等于没问题）；
- `npm run manual` 重生成（**必须和代码同一次提交**，ci 有 diff 闸）；
- 改完 commit → 推 `Containment` 分支；**发布等作者明说**；
- **新冲突点**（拿不准的）→ 写进 `docs/TODO-CONTAINMENT-RULE-CONFLICTS-2026-12-23.md`。

### 第 8 步：收尾检查单（提交说明里逐条打钩）

- [ ] 机制挂在**能力**上（不写死在兵种/物品字段上）
- [ ] 能力的 `infoDepth` 写了；深度进了表
- [ ] 强改世界的地方走了对应裁决入口（或 `manualNotes` 写了「不走，因为 X」）
- [ ] 抵抗方（若该有）挂上了钩子、标了口径
- [ ] `onTurnStart` 等的显式串接顺序想过了
- [ ] `manualNotes` + 涂黑表 + `npm run manual`
- [ ] 测试四类齐全、`tsc` 绿
- [ ] 没有 import `rules.ts`（红线）
- [ ] `traits['containment:anomaly']` 归并键写了（多形态写同一个）
- [ ] `aiProfile` 字符串对到注册 id（单位型）
- [ ] （异空间型）`spaces` + `onSpaceEnteredFromOutside` 认领；主形态在 `ANOMALY_MAIN` 登记成 `{kind:'space', id}`；建图后清视图缓存（`cachedView = null`）

---

## 4.5 「杀人」的两条路（2026-12-26 写死，别再混）

一个单位「死」只有两条入口，**各走各的门**，别往另一条路里加逻辑：

| 入口 | 谁走的 | 核心做的事 | 走什么裁决 |
|---|---|---|---|
| **即死**（绕过伤害，直接杀） | `api.killUnit(s, victim, killer, ...)`（如「死亡终结」拦截之后的清场、死境之门拆生门、**没有别的收容物是即死**——献祭池的「即死」已改成伤害，见下） | `killUnit` → `interceptDeath` 钩子（死亡终结）/ `diffKill`（锁血、不死之身这类挡死）→ 没有挡就清场 | `diffKill`（死亡前裁决，深度比） + `interceptDeath`（扩展拦截） |
| **被伤害打死**（先掉血，hp ≤ 0 再清场） | 攻击 / 反伤 / 献祭池 101% / 中毒灼烧 / 所有走 `hurtUnit` 与 `computeDamage` 的 | `hurtUnit` → 扣血 → 调用方判 `hp<=0` 再 `killUnit` 清场 | `absorbDamage`（护甲/减伤/吞伤，按深度比）；`onBeforeLoseHp`（即将掉血前）；**不走** `diffKill` |

要点：
- **即死**（`killUnit` 直接调用）之前，目标身上挂 `diffKill` 的能力（瘦长鬼影「不死之身」1000 / 增殖蜡像「锁血」200，见 `wax/data.ts`、`slender/data.ts` 的深度常量）会先过「死亡前裁决」；挡得住就不死。
- **伤害致死**不经过 `diffKill`——它经过的是减伤链（`absorbDamage` / `onBeforeLoseHp`）。想让某只收容物「打不死」，要么给 `absorbDamage`，要么挂 `diffKill` 只拦即死；**不要**在 `diffKill` 里写「伤害打死也算」。
- **献祭池的「即死」已经改成「最大生命 101% 无视护甲伤害」**（`api.hurt(..., { sourceAbility: 'sacrifice-pool' })`，深度 1）——它走的是**伤害路**，所以蜡像锁血 / 瘦长不死之身靠「吞伤害」挡；`sacrifice-pool/hooks.ts` 里 `askKillVeto` 那条旧即死路已退役（注释保留）。
- **死亡终结**走的是 `interceptDeath`（扩展拦截），不是 `diffKill`：它拦下 `killUnit` 的死亡让他「没死成」，再贴「身后事」状态。

## 5. 「能力」能挂在谁身上（物品能力化之后：单位 / 地形 / 物品 三处都通）

| 挂载对象 | 支持 | 怎么挂 | 说明 |
|---|---|---|---|
| **单位** | ✅ | `UnitTypeDef.abilities` / `Unit.extraAbilities` / `tempAbilities` | `AbilityDef.hooks`（单位向）；`hooksFor(def, extra)` 会读 |
| **地形** | ✅（`mount:'terrain'` / `'both'`） | `TerrainDef.abilities`；`terrainHooks`（`onEnter`/`onRoundStart`/`onUnitKilled`/`terrainChange`） | `terrain-ability.ts` 调用器；**只**认 `terrainHooks` 那 4 个钩子 |
| **物品** | ✅ | `ItemDef.ability`（指到一条能力）+ 能力的 4 个**物品向钩子** | 物品生效中时那条能力算进单位能力表（`itemActiveAbilityIdsOf`）；**不再有 `grantsAbility`** |

### 物品挂能力怎么挂（照这个写）

物品的机制**挂在它自己的能力上**，物品定义只留数据：

```ts
// 物品定义
export const SOME_ITEM: ItemDef = {
  ..., slot: 'anomaly', activate: 'passive',
  ability: 'some-ability',            // ← 物品「是哪条能力的载体」（不写 = 没挂能力）
};
// 能力定义
{ id: 'some-ability', infoDepth: 37,
  hooks: {
    onEquip:   (c) => {...},          // 物品第一次生效那一刻（进背包 / 主动物品被点）
    onUnequip: (c) => {...},          // 物品不再生效那一刻（拿走 / 丢弃 / 卸下 / 用完被消耗）
    onUse:     (c) => '...',          // 玩家点「使用」时（返回战报；null = 这一下不该用；不写 = 没意见）
    canUse:    (c) => null,           // 现在能不能用（返回理由 = 不能；面板置灰与规则拒绝共用）
  } }
```

- **生效中**：`ItemDef.ability` 那条能力由核心自动算进单位能力表（`abilitiesOf` 并入 `itemActiveAbilityIdsOf`）——
  放下 / 拿走 / 用完 → 不再生效 → **自动不在表里**（不用记账、不会残留）。
- **onEquip / onUnequip 只做「那一刻的事」**（例：法棍记一笔 `custom['baguette:equipped']`；面具 `putOnMask` 戴上）。
  幂等记号在 `custom['item:equipped']`（`items.fireItemEquip` 里管）。
- **能力放哪**：物品自己的能力通常写在物品同一文件夹的 `abilities.ts`；**能力 id 必须在 `EXPANSIONS` 的 abilities 里注册**（`abilityById` 才查得到）。
- **谁调**：`items.addItem` 末尾 → `fireItemEquip(equip)`；`items.removeItem(u, uid, s)` 带 `s` → `fireItemEquip(unequip)`；
  `item-actions.ts` 的 `useItemAction` → 先 `itemUseProblemOf`（canUse）→ `itemUseEffectOf`（onUse）→ 激活后 `onEquip`。
- **能力常去的钩子**：`diffDamageReduce`（法棍 101）、`modifyVision`/`canCommand`（面具）、`onBeforeLoseHp`（力场 37）、
  `modifyRange/Vision/Move/Attacks/Armor`（糖）。
- **旧的 `ItemDef.onUse` / `ItemDef.useProblem` 函数还在**（`useItemAction` 在能力和函数都没写时按「用了」算）；
  新代码**别写**——都写能力的 `onUse`/`canUse`（收容包 4 件 + 修真 3 颗丹药已经迁完）。
- **退役**：`ItemDef.grantsAbility`（已删）、`grantedAbilitiesOf`、`item-added-hook` 的注册者（`onMaskItemAdded` 已删）、
  `ExpansionHooks.onItemAdded` 声明（留着但无调用者）。

### 地形类机制怎么挂（现有样板）

- 地形能力写 `mount: 'terrain'` + `terrainHooks`（`onEnter` / `onRoundStart` / `onUnitKilled` / `terrainChange`），挂到 `TerrainDef.abilities`；地形调用器在 `rules.ts` 的 4 个位置调它。
- **跨格 / 逐格**效果（螺旋路的 `onUnitStep`、`unitHeightAdjust`、`hideTerrain`）不走 `terrainHooks`——地形调用器只认那 4 个钩子，这类目前写在地形模块的 `hooks` 里（`SPIRAL_ROAD_HOOKS`）。**这是现存的「地形型收容物半截没挂能力」**。

---

## 6. 拆完后的验收

- `npx tsc --noEmit` 过；`npm run test:rules` 1410；`npm run test:ui` 479；`lint:boards` 12/12；
  收容包测试 30 项**一条不改**全绿；`npm run manual` 后 `public/` 无 diff。

## 7. 现状盘点（只记事实，改动在待办里）

- 信息深度裁决时机：**9 个**（状态施加、强制位移、死亡、改地形、心智扭曲、状态移除、攻击不能减小伤害、即将掉血前、看穿隐形）——
  详 `docs/AUDIT-CONTAINMENT-CONFLICTS-2026-12-22.md` §1；
- 冲突待办：`docs/TODO-CONTAINMENT-RULE-CONFLICTS-2026-12-23.md`（A/B/C/D 四类均已处理，剩少量待定项）；
- 兵种定义上**已经没有**写死的机制字段（`passThrough` / `amphibious` / `leapTerrain` 等都挪到能力上了）；
- 地形型两部（螺旋路 / 献祭池）的能力挂了 `terrainHooks`，但跨格钩子仍在模块级 `hooks`（见 §5）。
- 物品能力化：`ItemDef.ability` + 能力钩子 `onEquip`/`onUnequip`/`onUse`/`canUse`；收容包 4 件 + 修真 3 颗丹药已迁；详见 `docs/PLAN-ITEM-ABILITY-REFACTOR-2026-12-23.md`。
- **收容物现状（2026-12-26）**：单位型 7 只（雕像 / 增殖蜡像 / 恐怖老人 / 不灭孽蜥 / 鸡人 / 瘦长鬼影 / 巨型海鳗）+ 地形型 2 只（螺旋路 / 献祭池）+ 物品型 9 只（万能药瓶 / 法棍 / 甜味空气糖 / 占据面具 / 烤面包机 / 绝对排斥动力装甲 / 现实稳定锚 / 弹力球 / 资料卷；现实稳定锚也有建筑/可移动形态的兵种）+ 世界规则型 4 只（半衰期 / 破晓之时 / 常态 / 死亡终结）+ 能力型 3 只（幸运儿 / 勺子 / 渡劫者）+ 异空间型 3 只（曲速泡 `warp-bubble/` / 死境之门 `death-gate/` / 无限空间 `infinite-space/`）；三条验收探针（`silt-probe` / `probe-rule` / `probe-item`）**已清理**（R4 F 步，2026-12-25）。
- **第二批（已实现，2026-12-23）**：烤面包机 / 绝对排斥动力装甲 / 现实稳定锚 / 弹力球 / 资料卷，设计+落地记录 → `docs/DESIGN-CONTAINMENT-BATCH2-2026-12-23.md`。
- **世界规则型（2026-12-24~25）**：半衰期 / 破晓之时 / 常态 / 死亡终结 → `docs/DESIGN-CONTAINMENT-WORLD-RULES-2026-12-24.md`。
- **现实稳定锚（2026-12-25 用户定）**：不带自己的阵营（不写 `seat`）；进场时归「离它最近的非收容物阵营的单位或城市」那一方（`reality-anchor/placement.ts` 的 `anchorOwnerNearest` / `settleAnchorOwner`，在 `onUnitSpawned` 里调）。
