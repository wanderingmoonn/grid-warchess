# 收容物 · 物品机制「能力化」重构方案（2026-12-23 立）

> **进度只看第一节的进度表**；每做完一步就改它（`✅ 完成` / `⬜ 未完成` / `🟡 进行中`）。
> 这份写「要做什么、怎么验收」；为什么这么做见 §2 的拍板记录。
> 相关：`src/core/containment/README.md` §4/§5（固定流程与「能力挂载点」现状）、
> `docs/PLAN-CONTAINMENT-ITEMS-2026-12-22.md`（四件物品的方案，A~E 已完成）、
> `docs/TODO-CONTAINMENT-RULE-CONFLICTS-2026-12-23.md`（冲突待办，本轮不动）。

---

## 一、进度表（**只看这一节就够了**）

**总目标**：把「物品的机制」从**写死在物品上的函数/字段**（`ItemDef.onUse`、`useProblem`、`grantsAbility`、按 id 判）改成
**能力**——物品只负责「装备时把能力给单位、放下时拿走」，能力自己挂钩子。
完成后 `ItemDef` 上**零函数**（只剩数据），信息深度、规则书词条、测试全部只认能力。

**做法**：核心加 4 个小钩子（`onEquip` / `onUnequip` / `onUse` / `canUse`）+ 删 `grantsAbility`；
收容包 4 件物品迁到能力；修真丹药顺手迁（跨包，但 D 步已有 daemon 迁移）；其余物品不动。

| 步骤 | 要做什么 / 处理什么问题 | 如何验收 | 状态 |
|---|---|---|---|
| **0. 方案定稿** | 拍板：① `grantsAbility` **删掉**，改成能力的 `onEquip` 赋予 / `onUnequip` 去掉；② 新增 `AbilityHooks.onEquip / onUnequip / onUse / canUse`；③ 4 件收容物物品迁到能力（法棍改为 `onEquip` 赋予）；④ 修真丹药顺手迁；⑤ 其它物品（藏书/法器/远征装备/许可/装甲模块）不动 | 用户确认 §2 的拍板 | ✅ **完成**（2026-12-23 用户口述；§3.3 拍板 A2） |
| **A. 核心：物品能力的 4 个钩子 + 删 `grantsAbility`** | ① `AbilityHooks` 加 4 个钩子（类型定义 + 文档）：`onEquip(ctx)`（物品**首次生效**那一刻）、`onUnequip(ctx)`（物品**不再生效**那一刻：拿走/丢弃/卸下/被消耗）、`onUse(ctx)`（物品被「使用」时，替代 `ItemDef.onUse`）、`canUse(ctx)`（现在用不上 -> 理由，替代 `ItemDef.useProblem`）；② `ItemUseCtx` 上下文（`state/unit/item/inst/api`）；③ **删** `ItemDef.grantsAbility` 与 `grantedAbilitiesOf`，`abilitiesOf` 不再读物品授予；④ **「物品能力怎么进单位能力表」**（见 §3.3，两案选一：A1 能力的 `onEquip` 把能力写进 `u.extraAbilities` + 记账 / A2 核心维护「物品-能力」表，`abilitiesOf` 并入）——**待用户定**；⑤ `item-actions.ts`：`useItemAction` 在 `ItemDef.onUse` 之前先问**物品能力**的 `canUse`/`onUse`，之后仍走原逻辑；`addItem` 末尾问 `onEquip`；`dropItemAction`/`removeItem`（及消耗）问 `onUnequip`；⑥ 修 `auras.ts` 读 `u.extraAbilities` → 走 `abilitiesOf` 的遗漏 | `test:rules`：① 一件被动物品带 `onEquip` 钩子的能力 → 进背包立刻触发；拿走 → `onUnequip` 触发、能力从单位身上消失；② `useItemAction` 走到能力的 `onUse`（返回字符串 = 战报，`null` = 不用、不扣次数）；③ `canUse` 返回理由 → 规则拒绝、面板置灰（同一个入口）；④ `grantsAbility` 删掉后 `grep src scripts` 不再出现；老测试（`items.test.ts` 两条探针）改成守规则的写法；tsc 绿 | ✅ **完成**（2026-12-23，用户定 **A2**；`AbilityHooks` 加 `onEquip`/`onUnequip`/`onUse`/`canUse` + `ItemEquipCtx`/`ItemUseCtx`；`ItemDef.ability` 取代 `grantsAbility`（删 `grantedAbilitiesOf`，新 `itemActiveAbilityIdsOf` / `itemAbilityDefOf` / `itemUseProblemOf` / `itemUseEffectOf` / `fireItemEquip`）；`items.ts` 的 `addItem`/`removeItem`（加可选 `s`）/`fireItemEquip`（幂等记号 `custom['item:equipped']`）；`item-actions.ts` 的 `useItemAction` 先问能力 `canUse`/`onUse`、激活后 `onEquip`、`dropItemAction` 带 `s`；新建 `src/core/item-ability-bridge.ts`（零依赖注入口给 items 注入 `abilityApi`，`rules.ts` 注入）；`auras.ts` 并入物品生效中能力；`build-manual.ts` 的「需条件」也读能力的 `canUse`；`items.test.ts` 两条 `grantsAbility` 探针改写成 `ItemDef.ability` 口径 + 新增两条（法棍 onEquip/onUnequip 幂等、药瓶能力 onUse/canUse）。tsc 绿、`test:rules` 1780+、`test:ui` 506+10、`npm run manual` 无 diff） |
| **B. 收容包：4 件物品迁到能力** | ① **万能药瓶**：`ItemDef.onUse` / `useProblem` 删掉，逻辑搬到能力 `omnipotent-potion-cleanse`（`infoDepth:10000`）的 `onUse` + `canUse`；行为不变（不占行动、无限次、清负面+回满）；② **甜味空气糖**：同法搬 `onUse`（挂生物力场 + 别处放一颗 + 当回合扣维护费）+ `canUse`；③ **法棍**：`grantsAbility` 删掉 → 能力 `sharpest-baguette-unreduce`（101）的 **`onEquip` 给单位赋能力 / `onUnequip` 去掉**（照用户口径：法棍能力自己负责「装备时给我，放下时拿走」）；④ **占据面具**：`grantsAbility` 删掉 → `onEquip` 给单位赋「占据」能力（含戴上：换阵营/贴腐烂/设 AI）；退役 `item-added-hook.ts` / `onMaskItemAdded`（按 id 判的那套不再需要）；⑤ 收容包 `CONTAINMENT.hooks` 里与这些相关的按 id 分派若还有，一并迁走 | 4 件物品的现有测试（`potion.test.ts` 10 / `candy.test.ts` 12 / `baguette.test.ts` 8 / `mask.test.ts` 12）**行为断言全绿**；新增：药瓶/糖走能力 `onUse`、法棍拿下来能力消失、面具进背包戴上由 `onEquip` 触发；`grep ItemDef 上的 onUse` 在收容包内 = 0；tsc 绿 | ✅ **完成**（2026-12-23 随 A 一起；药瓶 `omnipotent-potion-cleanse`、糖 `air-candy-biofield` 加 `onUse`/`canUse`；法棍 `sharpest-baguette-unreduce`、面具 `possession-mask-wearer` 加 `onEquip`/`onUnequip`；4 件 `ItemDef` 均写 `ability`、无函数；`mask/auto.ts`（`onMaskItemAdded`）已删、`containment/index.ts` 的 `injectItemAddedHandler` 退役；4 件测试 10/12/8/12 全绿） |
| **C. 规则书 + 文案 + README** | ① 确认规则书里 4 件物品的词条仍是能力词条（`AbilityDef`），物品表里仍列物品；② `src/core/containment/README.md` §5 更新：「能力挂载点」物品由「半支持」变「✅ 支持（onEquip 赋予 / onUnequip 去掉 / onUse / canUse）」；③ `docs/TODO-CONTAINMENT-RULE-CONFLICTS-2026-12-23.md` 顺手把涉及物品的那两条（D2 面具进背包路径）改口径；④ `npm run manual` 重生成（有 diff 就一起提交） | `npm run manual` 后 `git diff` 干净或有 diff 已提交；README/待办文档两处口径与代码一致 | ✅ **完成**（2026-12-23；README §5 重写为「单位/地形/物品三处都通」+ 物品挂能力写法 + 退役清单；第 0/2 步表格的 `grantsAbility`/`onUse` 改口径；待办 D2 改成 `onEquip` 口径；`npm run manual` 产物随 D 步一起提交） |
| **D. 修真丹药顺手迁（跨包，先问用户）** | 3 颗丹药（回春丹/聚灵丹/护体丹）：`PillDef.apply` → 每条能力一条 `onEquip`/`onUse`？——口径：**丹药是「用一次」的，走能力的 `onUse`**；`unusable` → `canUse`；`PILL_ITEMS` 不再带函数；`useProblem/onUse` 删掉。**先问用户再动**（跨包） | 修真丹药测试全绿（`cultivation.test.ts` 丹药段）；丹药 `ItemDef` 上零函数；`grep itemDef.*onUse` 修真包 = 0 | ✅ **完成**（2026-12-23 用户批准做 C/D/E；`pills.ts` 新增 `pillAbilityIdOf` / `pillAbilityDef` / `PILL_ABILITIES`（`onUse`=apply、`canUse`=unusable），`PILL_ITEMS` 去掉 `useProblem`/`onUse` 写 `ability: pill-<id>`，`PILL_ABILITIES` 并入 `CULTIVATION_ABILITIES`；`cultivation.test.ts` 新增 1 条「丹药机制在能力上」；丹药 3 能力进核心册能力总表，`npm run manual` diff 已提交） |
| **E. 收尾 + 全量 `ci`** | ① 清点：全仓 `ItemDef` 上还剩下的函数字段（期望只剩 `ItemDef.onUse / useProblem` 给未迁的写死物品留兼容——已无使用者则标 deprecated）；② `npm run ci` 一轮退出码 0；③ 提交（文案/规则书同一次提交） | `npm run ci` exit 0；`grep` 结果写进提交说明 | 🟡 **进行中**（2026-12-23：清点完成——`grantsAbility`/`grantedAbilitiesOf` 只剩注释；`ItemDef.onUse`/`useProblem` 字段保留作兼容出口、但全仓已无物品定义写函数；收容包 4 件 + 修真 3 丹药全走能力。`npm run ci`：`test:ui` 的 smoke-dom「搜打撤：空营 E5 起步、守卫、开箱日志…」偶发超时失败 1 项（等待 1s 的异步开局），单独重跑 `smoke-dom` 506 项全过；ci 其余阶段（tsc / lint:boards / test:rules / test:ai-optimization / manual+diff / build）已分别补跑全过） |

> 步序：A 是核心地基；B 只动收容包；C 文档；D 跨包（先问用户，可跳过）；E 收口。
> 规则：重构期规矩见 `AGENTS.md` 二·五；测试只盯规则不钉文案（二·二）。

---

## 二、拍板记录（2026-12-23 用户定，别再反着改）

1. **`grantsAbility` 删掉**（用户 2026-12-23）：「感觉可以重构去掉」。它只是「物品生效中就自动把能力塞进单位能力表」的一条**隐式**规则；
   改成**显式的 `onEquip` / `onUnequip`**：物品的**一条能力**在装备那一刻把「要用的能力」赋给单位，放下那一刻去掉。
   （用户原话的模型：「法棍有个能力，是 onEquip 给其单位赋予「法棍」能力，当放下时把这个能力去掉」。）
2. **要有「当放下时」的钩子**（用户 2026-12-23）：`onUnequip`——物品不在生效中那一刻触发（拿走/丢弃/卸下/被消耗）。不然放下法棍，单位身上还留着能力。
3. **能力的 4 个钩子都放 `AbilityHooks`**（和 `diffStatusEffect`、`onTurnStart` 同一套；不另开 `ItemAbilityHooks`）。
4. **`onEquip` 只触发一次**（物品首次生效那一刻），不每次回合检查是否还在生效。
5. **`canUse`（原 `useProblem`）也放能力上**，面板置灰与规则拒绝同一个入口。
6. **本轮只改收容包 4 件**；修真丹药先问用户再迁（D 步）；藏书 / 法器 / 远征装备 / 许可 / 装甲模块不动。
7. **`ItemDef.onUse` / `useProblem` 保留**（给未迁物品的兼容），但收容包内不再写。

---

## 三、要做的细节（动手前看这节）

### 3.1 新钩子的形状（`src/core/ability-hooks.ts`）

```ts
/** 「物品被使用」的上下文（onUse / canUse 共用） */
export interface ItemUseCtx {
  state: GameState;
  unit: Unit;            // 使用的人
  item: ItemDef;         // 物品定义
  inst: ItemInstance;    // 这一件实例
  api: AbilityApi;
}

// AbilityHooks 新增（都是可选）：
canUse?: (c: ItemUseCtx) => string | null;                  // 返回理由 = 现在用不上（null/undefined = 能用）
onUse?: (c: ItemUseCtx) => string | null | undefined;       // 返回战报；null = 这一下不该用；undefined = 没意见
onEquip?: (c: { state: GameState; unit: Unit; item: ItemDef; inst: ItemInstance }) => void;
onUnequip?: (c: { state: GameState; unit: Unit; item: ItemDef; inst: ItemInstance }) => void;
```

### 3.2 谁在哪个时机问（**核心只给时机，逻辑全在能力里**）

| 时机 | 调用点 | 问谁 |
|---|---|---|
| 物品**第一次生效** | `items.addItem` 成功之后 / `useItemAction` 把 `inst.on = true` 之后 | 物品挂着的**那条能力**的 `onEquip`（「这条能力」= 物品 `grantsAbility` 那条 / 或物品上「带 onEquip 的能力」） |
| 物品**不再生效** | `removeItem` / `dropItemAction` / 消耗品用完被移除 / 导致失效的任何路径 | `onUnequip`（**必须幂等**：同一次卸下只触发一次） |
| 玩家点「使用」 | `item-actions.ts` 的 `useItemAction`（在 `ItemDef.useProblem`/`onUse` **之前**） | 物品能力的 `canUse` → `onUse` |
| 面板置灰 | `panel.ts` 的 `useProblem?.(…)` 那一处 | 同一个 `canUse`（抽一个 `itemUseProblemOf(s,u,inst) = 能力 canUse ?? def.useProblem ?? null` 共用） |

### 3.3 「物品能力怎么进单位能力表」——两种做法（**2026-12-23 用户已定：A2**）

删掉 `grantsAbility` 后，「物品的能力」进单位能力表得另有一条路：

- **A2（我倾向，改动最小）**：`abilitiesOf` 并入一张「物品-能力」表——物品**生效中**期间，它的能力就在单位能力表里（`itemAbilitiesOf(s,u)` 读 `def.grantedOnEquip` / 或直接读物品上「带 `onEquip` 钩子的能力」）。**不需要记账、不会残留**——放下物品 = 不在生效中 = 能力自动没了；`onEquip`/`onUnequip` 只用来做「那一刻的事」（面具自动戴、给能力本身）。
  - ⚠️ 这和用户说的「`onUnequip` 去掉能力」不冲突：账由核心**读物品状态**算出来，不靠写进 `u.extraAbilities` 再手动删；`onUnequip` 负责「那一刻的事」（如卸下时把贴给人物的标记清掉）。
- **A1（用户原话模型）**：`onEquip` 把能力 id **写进 `u.extraAbilities`**，`onUnequip` 把同一个 id **从 `u.extraAbilities` 去掉**；同时记一笔来源（`u.custom['item-abilities:<物品id>'] = [能力id…]`），只删自己那笔（别的来源的同名能力不误删）。
  - 代价：`extraAbilities` 会随物品进进出出地变；要处理「重复装备」「存档时物品丢了但能力还在」的清理；`ablitiesOf` 不需要改。
- **两案都需要的**：`onEquip` 只触发一次（`u.custom` 记 `equipped:<uid>` 或 `inst` 记状态）；`onUnequip` 幂等（没装备过就空转）；幂等工具 `grantItemAbility / revokeItemAbility` 一处写。
- **用户原话（2026-12-23）**：「法棍有个能力，是 onEquip 给其单位赋予“法棍”能力，当放下时把这个能力去掉」——按这条更贴近 **A1**；但 A2 更不容易错。
- **✅ 已定（2026-12-23 用户）**：**按 A2**（核心按「物品生效中」自动把它挂的能力算进单位能力表，不往 `extraAbilities` 里写）。`onEquip`/`onUnequip` 只做「那一刻的事」（法棍记账、面具戴上）。

### 3.4 现有的 4 件怎么改（对照表）

| 物品 | 删除 | 新增/改 |
|---|---|---|
| 万能药瓶 | `ItemDef.onUse` / `useProblem` | 能力 `omnipotent-potion-cleanse`（10000）挂 `onUse`（`usePotion` 的逻辑搬进来）+ `canUse`（`potionUseProblem` 搬进来）；`noActionCost:true`、不写 `consume` 不变 |
| 甜味空气糖 | `ItemDef.onUse` / `useProblem` | 能力 `air-candy-biofield`（37）挂 `onUse`（`useAirCandy` 逻辑搬进来）+ `canUse`；`consume:true` 不变 |
| 法棍 | `grantsAbility` | 能力 `sharpest-baguette-unreduce`（101）加 `onEquip`（把自身能力 id 写进 `u.extraAbilities` 并记账）/ `onUnequip`（按账去掉）；`diffDamageReduce` 钩子不动 |
| 占据面具 | `grantsAbility`、`item-added-hook` / `onMaskItemAdded` 按 id 那套 | 能力 `possession-mask-wearer` 加 `onEquip`（**在 `putOnMask` 之前**把能力赋予，并把 `putOnMask` 的「戴上」逻辑接进来）/ `onUnequip` |

> ⚠️ 面具的 `putOnMask` 会 `convertUnit` 换阵营——**要保证「能力已经挂上」发生在换阵营之前**，否则换完阵营的一瞬间能力表里找不到它自己。
> ⚠️ 糖的 `onUse` 里「给单位挂生物力场」是用 `u.extraAbilities.push(...)` 的手动写法——迁移时统一走 §3.3 的账（来源 = 糖），卸载语义自洽。

### 3.5 要查的遗漏点（动手前 grep 一遍）

- `src/core/auras.ts:41/48` 用 `u.extraAbilities` 而不是 `abilitiesOf(s,u)` → 物品能力的光环不生效（顺手修）。
- `src/core/rules.ts:392` 的 `grantedAbilitiesOf` 引用（删 `grantsAbility` 时一起删）。
- `scripts/tests/items.test.ts` 两条 `grantsAbility` 探针 → 改成「`onEquip` 给能力 / `onUnequip` 去掉」的规则测试。
- `src/core/item-actions.ts` `useItemAction` 的 `def.useProblem` / `def.onUse` 两处 → 改成「先问能力、再问物品」。

---

## 四、不做的（本轮别碰）

| 不做 | 原因 |
|---|---|
| 修真**藏书**（`book:<法术>` 27 种）能力化 | 它靠 `spells.ts` 扫背包判"会这个法术"，不是物品钩子；要改得先设计「书=能力」的口径，另开一条 |
| **法器**（`slot:'sea'` 双形态 4 种） | 机制在兵种能力上（器灵/温养），物品形态不生效；不动 |
| **远征装备** 40 件（`mods` 数值） | 纯数值，没有机制可迁；不动 |
| **许可 / 押运封条**（按 id 判） | 远征结算的事，不是战场规则；不进 `abilitiesOf` |
| **装甲模块** 50 条 | 机制在 `armor.ts` 的模块表里，迁移要动整个装甲层；不动 |
| 冲突待办（A1/A2/C3/C2 等） | `docs/TODO-CONTAINMENT-RULE-CONFLICTS-2026-12-23.md`，本轮不做 |

---

## 五、风险与坑

- `useItemAction` 的顺序要守住：**`canUse`（置灰/拒绝）→ `onUse`（效果）→ 记账（`inst.on`/`left`/`consume`）→ `acted`**；任何一步返回 null 都不能扣次数。
- `addItem` 在 `pickUpItemDrops` / `useItemAction`（糖放回别处）/ `pickUpFloorItemAt` 多处被调 → `onEquip` 要保证**只在真正进入背包并生效时触发一次**。
- `state.itemTable` 里带函数字段（`onUse` 已经是函数）→ 克隆点（`withoutItemTable` / `sandbox.clone` / `fog.playerView`）已处理，新钩子长在 `AbilityDef.hooks`（同样带函数）上，**不需要新克隆点**，但确认没有新 `structuredClone(state)`。
- `onEquip` 里如果直接改 `u.extraAbilities`，`abilitiesOf` 会立刻看到（同一帧）——和 `onUnequip` 的「去能力」成对；**别两边各写一遍**（统一一个 `grantItemAbility / revokeItemAbility` 的小工具）。
- 回放 / 联机：`onEquip`/`onUnequip` 是物品动作的副作用，**不进存档**（定义跟着扩展走）。
