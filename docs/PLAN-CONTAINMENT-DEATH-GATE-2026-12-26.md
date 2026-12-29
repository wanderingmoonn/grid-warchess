# 收容物「死境之门」（异空间类 · 第 25 只）落地方案

> 2026-12-26 讨论定稿。**只写方案和步骤，进度以 `docs/ROADMAP.md` 为准**。
> 上一只异空间收容物「曲速泡」的机制可照抄 → `docs/DESIGN-CONTAINMENT-SPACES-2026-12-25.md`。

## 进度表

| 步骤 | 要做什么 / 处理什么问题 | 如何验收 | 状态 |
|---|---|---|---|
| A. 数据与定义 | 三个兵种（死境之门 / 生门 / 黑色人影）+ 巢穴地形 + 心脏物品 + 心脏缺失状态 + 能力定义（深度先 0，预留） | `tsc` 绿；规则书里能查到三兵种、巢穴地形、心脏物品、心脏缺失状态 | 完成 |
| B. 建图与进场 | `SpaceDef` + `onSpaceEnteredFromOutside`（建图=进场）：生成死境（平原+高山、中央 3×3 巢穴）、随机 4~8 个生门单位、在地球生成第 1 扇死境之门 | 进场后死境图存在、生门数 4~8、地球上有一扇死门 | 完成 |
| C. 死境之门生成计时 | `onRoundEnd` + `round` 计数：每隔随机 30~40 圈在地球生成一扇死境之门；**同时最多 1 扇** | 到圈出 1 扇；已有 1 扇时不再出 | 完成 |
| D. 传送（死活门 → 死境 / 生门 → 地球） | `onUnitStep`：走到死境之门邻格的**非本席位**单位 → 送进死境；走到生门邻格的**本席位**单位 → 送回地球死门旁 | 走进邻格被传送；本席位单位不会被死门传 | 完成 |
| E. 生门两个动作 | `unitActions` / `onUnitAction`：非本席位单位站在生门邻格 → “传送”“关闭生门”两个按钮（传回地球 / 摧毁生门） | 侧栏出现两个动作，点了生效 | 完成 |
| F. 摧毁联动 | `onUnitKilled`：死门被摧毁 → 删掉所有生门；生门被摧毁 → 若全部生门都没了 → 删死门 | 打死死门 → 生门全没；打光生门 → 死门消失 | 完成 |
| G. 黑色人影 · 能力与状态 | 能力「夺取心脏」（命中：给自己背包塞心脏 + 给目标贴心脏缺失 10 回合）、心脏缺失状态（每回合 200 无视护甲）、常态隐形（`hidden` 钩子，出手后现形） | 命中后黑影背包多一颗心脏、目标挂状态并每回合掉 200 | 完成 |
| H. 黑色人影 · AI | `unitAi`：不主动打带心脏缺失的单位；背包有心脏 → 回死境中央放下；没心脏 → 去生门旁 → 回地球门旁 → 捕猎 | 黑影会捕猎、不打开缺目标、会回巢 | 完成 |
| I. 巢穴结算 | 死境之门席位回合末（`onTurnEnd`，`c.player === '@death-gate'`）：把死境中央 3×3 地面上的心脏**尽可能全部消耗** → 在死境随机空地生成等量黑色人影；每圈若无黑影则补 1 只 | 中央放 2 颗心脏 → 下一圈多 2 只黑影；黑影全灭 → 补 1 只 | 完成 |
| J. 心脏物品使用 | 玩家背包里有心脏 → 「使用」= 销毁（无其他效果） | 使用后心脏消失、无副作用 | 完成 |
| K. 测试与收尾 | 规则用例（`death-gate.test.ts`）+ 规则书重生成 + `test:rules` / `smoke-dom` + 文档收尾 | 新用例全绿；既有用例不回归 | 完成 |

## 一、定案（用户 2026-12-26 原话口径）

### 1. 席位与单位

- **死境之门 / 生门 / 黑色人影三种单位归同一个席位** `@death-gate`（都写 `seat: { key: '@death-gate', name: '死境之门' }`）。同席 = 同队不互打。
- **这个席位占回合**（否则黑色人影无法移动和攻击）。
- **死境之门**：地球上的**建筑单位**，最多同时 1 扇。走到它**相邻格**的**任何非 `@death-gate` 席位**单位 → 被传进死境。
- **生门**：死境里的**建筑单位**，4~8 个随机位置。
  - 走到它相邻格的**本席位（`@death-gate`）单位** → 直接传回地球死境之门旁（不用点）。
  - 走到它相邻格的**非本席位单位** → 不自动传；该单位「动作」里多两个动作：**传送**（传回地球）、**关闭生门**（摧毁生门）。
- **黑色人影**：衍生物单位。常态隐形（出手后现形）。数值：**生命 30、护甲 30、移动力 8、视野 9、攻击次数 2、射程 1**。
- 「死门被摧毁」= 删掉所有生门；「关闭生门」= 摧毁/删掉生门（**同一个意思**）。
- 生门全关 → 死境之门也消失。

### 2. 死境（这张图）

- **死境图就是这个收容物的本体，在「进场」时建**（`onSpaceEnteredFromOutside`）。
- 地形：**平原 + 高山**两种随机；**中央 3×3 是一块特殊地形「巢穴」**（黑色、属性同平原，只颜色不同）。
- 建造时随机摆 4~8 个生门。

### 3. 心脏

- 黑色人影**攻击命中**时：**把自己背包里放一颗心脏**（抽象的心脏，对机械/建筑也成立）+ 被命中单位获得负面状态**「心脏缺失」**（每回合受 200 点**无视护甲**伤害，持续 10 回合）。
- **黑色人影不会“主动攻击”带心脏缺失的单位**（只是不主动打）。
- **心脏是消耗品**：在**「死境之门」席位的 turn 末**，**尽可能消耗所有在死境中央 3×3 地面上的心脏**，在死境随机空地生成**等量**黑色人影。
- 心脏物品**可以被玩家捡走**；玩家背包里有心脏时「使用」= **销毁**，没有其他效果。

### 4. 补生

- 死境里完全没有黑色人影时 → 每圈结束检查，随机位置补生一个（确保不会完全没有）。

### 5. 机制都要做成「能力」

- 取心脏 / 心脏缺失 / 隐形 / 巢穴结算 等机制挂在 `AbilityDef` 上，方便以后定**信息深度**和做裁决。深度值先占位（0），后续统一设定。

## 二、落到现有机制（尽量不动核心）

| 规则 | 用什么 |
|---|---|
| 同席位 | 三个 `UnitTypeDef` 写同一个 `seat.key`，`onUnitSpawned` 自动认领（现有 `adoptContainmentSeat`）。 |
| 占回合 | 席位是 `active`（默认），黑色人影有 AI 就能动。 |
| 死境图 / 建图=进场 | `SpaceDef` + `onSpaceEnteredFromOutside`（照曲速泡 `WARP_SPACE` / `ensureWarpBubble`）。 |
| 巢穴地形 | 扩展地形（`TerrainExtension` 是开放字符串类型）；3×3 坐标记在 `board.custom`。 |
| 30~40 圈生成死门 | `onRoundEnd` 读 `s.round`，`state.custom['death-gate:next']` 记下一个圈；`api.spawn` 放建筑单位。**最多 1 扇**：生成前先查有没有活着的死门。 |
| 相邻传送 | `onUnitStep` 判落脚格与门/生门曼哈顿距离 ≤ 1；跨图搬运照曲速泡（`askDisplaceGate` → 改 `board/x/y` → `notifyDisplaced`）。 |
| 生门两个动作 | `unitActions`（列出按钮）+ `onUnitAction`（处理）。 |
| 摧毁联动 | `onUnitKilled`：按 `victim.type` 判；生门用 `api.killUnit` 删。 |
| 命中拿心脏 + 贴状态 | 能力的 `onHit`（`Staged<HitCtx>[]`，和“无形凝视”同一个口子）：`addItem(self, 'heart')` + `api.putStatus(target, 'heart-missing', 10)`。 |
| 心脏缺失状态 | `Expansion.statuses` 声明：`onTurnStart: c.hurt(200)`（无视护甲）、10 回合、`onRepeat` 取大。 |
| 黑色人影隐形 | 能力的 `hidden: (c) => !c.self.acted`（“无形”同款）。 |
| 不主动打心脏缺失单位 | 单兵 AI 的候选里过滤掉带 `heart-missing` 的目标。 |
| 黑色人影 AI | `unitAi`（`claim`/`must`），和野怪/雕像 AI 一路：有心脏→回中央放下；没心脏→去生门旁→回地球死门旁→捕猎。 |
| 巢穴结算 | `onTurnEnd`（`c.player === '@death-gate'`）：扫死境中央 3×3 地面上的心脏 → 消耗 → 随机空地 `api.spawn` 等量黑色人影。 |
| 每圈补生 | `onRoundEnd` 扫死境里活的黑色人影，没有就 `api.spawn` 一只。 |
| 心脏物品 | `Expansion.items`：`slot: SLOT_ANOMALY`（不占槽），`onUse` → 销毁（移除自身）。 |

**核心改动预计为零**：所有钩子（`onUnitStep` / `onUnitKilled` / `onRoundEnd` / `onTurnEnd` / `unitActions` / `unitAi`）都是现成的；新地形 / 新单位 / 新状态 / 新物品都走收容物模块的现有声明槽位。**唯一要确认**：`onTurnEnd` 的 `c.player` 是否等于刚结束的那一席（已查 `rules.ts`：传的是 `prevPlayer`，可以用）。

## 三、待定 / 留给实现时定的细节

1. **能力深度值**：用户要求“机制做成能力，方便以后设定和裁决”——先建 4 条能力（夺取心脏 / 心脏缺失 / 常态隐形 / 巢穴结算），`infoDepth` 先占位 0，等作者统一给数。
2. **黑色人影数值已定**（生命 30 / 护甲 30 / 移动力 8 / 视野 9 / 攻击次数 2 / 射程 1），**攻击力**待定。
3. **死境图的尺寸**：按地球边长比例（和曲速泡一样可写死，比如跟地球一样大，留待定）。
4. **生门数量**：4~8 由 `hashPick` 定；生门摆放在“随机空地”。
5. **“相邻”是曼哈顿距离 1**（四邻）。
6. **传送落点**：送进死境时落在死境的随机空地？送出门时落在地球死门旁的空格——落点规则要和曲速泡的“对面 4 格挑空格”一致。
7. **死境之门生成位置**：地球随机空位（避开城市/水？——沿用曲速泡“除城市外随机”还是只挑可站格，待定）。

## 四、与其他文档的关系

- 上一只异空间（曲速泡）→ `docs/DESIGN-CONTAINMENT-SPACES-2026-12-25.md`
- 下一只（无限空间）→ 见该文档末尾「待办」
- 交接 → `docs/PLAN-CONTAINMENT-R4-2026-12-21.md`


## 五、落地情况（2026-12-26 A~K 全部完成）

代码：`src/core/containment/death-gate/`（`data.ts` / `terrain.ts` / `status.ts` / `items.ts` / `abilities.ts` / `board.ts` / `gate.ts` / `ai.ts` / `hooks.ts` / `index.ts`）。
测试：`scripts/tests/packs/death-gate.test.ts`（13 项，已挂 `test-rules.ts`）。规则书已重生成（兵种 368 / 能力 216，含 manualNotes）。

- 三个兵种（死境之门 / 生门 / 黑色人影）写同一个 `seat.key: '@death-gate'`；黑色人影 `abilities: [take-heart, hidden]`。
- 巢穴地形 `death-nest`（黑色、同平原）；心脏物品 `death-heart`（`SLOT_ANOMALY`，`consume: true`，`ability` → 使用即销毁）；
  心脏缺失状态 `heart-missing`（`onTurnStart` `c.hurt(200)` 无视护甲、10 回合）。
- 能力 5 条：夺取心脏（`onStrike`，命中即夺、含致死；`damage <= 0` 不算）、心脏缺失（标签）、常态隐形（`hidden: () => !c.self.acted`）、
  巢穴结算（`mount:'terrain'` 标签）、使用心脏（物品 `onUse`）；`infoDepth` 暂 0（`DEATH_GATE_DEPTH`，留待作者定）。
- 死境图 `SpaceDef`（进场时 `onSpaceEnteredFromOutside` → `ensureDeathRealm`）：平原+高山、中央 3×3 巢穴、生门 4~8、地球第 1 扇死门。
- 计时：`onRoundEnd` 到圈（`state.custom['death-gate:doorNext']`= round+30~40）出一扇死门，**同时最多 1 扇**；
  每圈结束若死境里没有黑色人影 → 补 1 只。
- 传送：`onUnitStep` 落点与死门相邻（非本席）→ 进死境随机空地；与生门相邻（本席）→ 回地球死门旁（`pickEarthSpot`）。
- 生门两个动作：`unitActions`（非本席站在生门邻格）→「传送」「关闭生门」；`onUnitAction` 处理（`forcedWalkDeps().api` 拿 api）。
- 摧毁联动：`onUnitKilled` 死门 → 删所有生门；生门 → 没生门了 → 删死门。
- 巢穴结算：`onTurnEnd` 且 `c.player === '@death-gate'` → `settleNestAtDeathGateTurnEnd`（扫 `state.drops` 里巢穴上的 `item:death-heart` → 删 → 等量 `api.spawn` 黑色人影）。
- 黑色人影 AI（`death-gate-black-figure`）：有心脏回巢穴放下（变 ground drop）；死境里没心脏 → 朝最近生门走（到了自动传）；地球上 → 捕猎（**过滤掉带心脏缺失的目标**）。
- 踩到的坑：黑色人影攻击力 66，常一击打死目标 → `onHit` 不触发（`applyOnHitStatus` 要 `target.hp > 0`）→ 改用 `onStrike`（击杀前、带 api、含致死）。
- ~~能力 `infoDepth` 定数（现 0）~~ → 已定（见 §六：六条 77、使用心脏 0）；未做 / 留给作者：黑色人影的圆形美术；生门动作是否占行动（目前走 `unitActions`，由核心 `doUnitAction` 决定是否占行动）；`pickEarthSpot` 只挑可站非城市格。

## 六、2026-12-26 晚 · 信息深度定数 + 两个新裁决时机

作者定：**夺取心脏 / 心脏缺失 / 巢穴结算 / 常态隐形 / 建门 / 传送 = 77**；**使用心脏 = 0**（就是销毁）。

- `data.ts`：`DEATH_GATE_DEPTH = 77`（前六条共用）、`HEART_USE_DEPTH = 0`（使用心脏）。
- **建门** 做成能力 `death-gate-make-door`（深度 77，`infoDepth`）：`api.spawn(..., sourceAbility: ABILITY_MAKE_DOOR)` →
  参与「**生成单位前**」的信息深度裁决（`rejectEffect` kind `'spawn'`）：这一格被现实稳定光环（初始 90）覆盖时 77 < 90 → 门生不出来。
  死境之门与生门都用它；黑色人影 spawn 用 `ABILITY_NEST_SETTLE`（巢穴结算 77）。
- **传送** 做成能力 `death-gate-teleport`（深度 77）：`teleportUnit(..., sourceAbility: ABILITY_TELEPORT)` →
  走 `askDisplaceGate` → 参与「**位移前**」裁决（`rejectEffect('displace')` 与现实稳定光环 / `diffDisplace` 与孽蜥「空间抗性」对抗）。
- **看穿隐形的新裁决时机**（原来没有）：`AbilityHooks.seeHidden`（观察者能力上，入参 `SeeHiddenCtx{hiddenAbility, hiddenDepth}`）；
  `isHiddenFrom` 在「能力隐形」成立后遍历观察者单位的能力问 `seeHidden`，返回 true → 看得见。
  超感知加 `infoDepth`（**100**，作者 2026-12-26 定）+ `seeHidden`：`超感知深度 > 隐形深度 → 看穿`（100 > 77 → 能看见黑色人影的隐形）。
  状态给的隐匿（`skillHidden`，无 `hiddenAbility`）不归 seeHidden 管。
- 测试：death-gate.test.ts 加到 17 项（深度定数 / 建门被光环挡 / 传送被光环挡 / 超感知看穿隐形）。
