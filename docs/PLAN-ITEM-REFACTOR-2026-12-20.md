# 物品层重构（R3，2026-12-20 立）— 单位级别的物品与装备，全仓一套形状

> **状态：2026-12-21 收尾——0、A~K 全部完成，`npm run ci` 退出码 0。** 后续的 UI 调整与 bug 修复不在本文范围。
> **进度只看第一节的进度表**；每做完一步就改它。
> 这份文档写"要做什么、怎么验收"，为什么这么做见 §2 的几条拍板。
> 相关：`docs/HANDOVER-CONTAINMENT-REFACTOR-2026-12-20.md`（R3 的出处；§2.5 是三处现有实现清点）、
> `docs/PLAN-TERRAIN-REFACTOR-2026-12-20.md`（R1，已做完）、
> `docs/PLAN-WORLD-RULE-REFACTOR-2026-12-20.md`（R2，已做完）、
> `docs/ROADMAP.md`（总看板）、`AGENTS.md` 二·五（重构期规矩）、`docs/SAVE-COMPAT.md`（旧档兼容）。

---

## 一、进度表（**只看这一节就够了**）

**总目标**：给单位一套**统一的物品与装备**。判据一句话：
> 一个扩展包能声明自己的物品（`Expansion.items`）；物品是**单位级别**的，存在 `Unit.items`；
> 走到格子上自动捡（也能点击拾取）、槽位满了拾不起来、能用能放、死了会掉出来；
> 远征 3 格 / 修真丹药与法器 / 装甲模块**全部改用这一套**，不再各写一遍、不再把单位变形成派生兵种。

| 步骤 | 要做什么 / 处理什么问题 | 如何验收 | 状态 |
|---|---|---|---|
| 0. 方案定稿 | 讨论三轮（§2 拍板）：单位级物品挂 `Unit.items`；槽位按**类型**；`activate` 两档、`visible` 三档；注册跟扩展走；动作占不占回合看物品自己；显示照远征（装备类）/ 修真（非装备）；联机只露"生效中"的；上帝模式能塞；规则书照装甲模块表；双形态留给法器；AI 先不管 | 用户确认本方案（§2） | **完成**（2026-12-20，用户拍板见 §2） |
| **A. 清污染：扩展字段搬进 `Unit.custom`** | ① `Unit.modules/charges/weaponUse/extraHp/extraHpBonus/overheatTurn` → `Unit.custom.armor.{modules,charges,weaponUse,extraHp,extraHpBonus,overheatTurn}`（读写全走 `armor.ts` 的小工具）；② `Unit.ammoLeft` → `Unit.custom.ammoPlus.left`（读写走 `outOfAmmo`/`finishStrike`/`makeUnit` 的小工具）；③ `types.ts` 删这 7 个具名字段；④ **只动存储位置、行为不变** | `grep` 确认 `src/` 里 `unit.modules`/`unit.charges`/`unit.weaponUse`/`unit.extraHp`/`unit.extraHpBonus`/`unit.overheatTurn`/`unit.ammoLeft` 的直读只剩下 `armor.ts` 与规则层的工具函数；`test:rules` 绿（钉这些字段的老断言改成走工具函数） | ✅ **完成**（2026-12-20 晚；`Unit` 上 7 个具名字段删掉，状态搬进 `Unit.custom.armor.{modules,charges,weaponUse,extraHp,extraHpBonus,overheatTurn}` 与 `Unit.custom.ammoPlus.left`；读写全走 `armor.ts` 的 `modulesOf/setModulesOf/extraHpOf/setExtraHp/setExtraHpBonus/extraHpBonusOf/overheatTurnOf/setOverheatTurn/setCharge/weaponUseOf/setWeaponUse` 与 `rules.ts` 的 `ammoLeftOf/setAmmoLeft`；`src/ui` 两处（`angled-board/combat-feedback`）与原型、`smoke-dom`/`test-rules` 断言同步改；新增 `scripts/tests/armor-state.test.ts` 4 条。tsc 绿、`test:rules` 1629+8、`test:ui` 488+10+12、`test:rogue` 38、`lint:boards` 绿 |
| **B. 旧档迁移 v16** | ① `save-migrate` 加 `v15 → v16` 一步：把旧档 `Unit` 上的 7 个字段搬进 `custom`；`#g:` 兵种 id → `Unit.items`（按 `gearSig` 拆出物品 id、`slot:'gear'`）；`custom.pills` → `Unit.items`（`slot:'pill'`）；② `MIGRATED_FIELDS` 加这 7 个字段（核心不许再 `?? 兜底`）；③ 迁移幂等（重复跑不变） | `test:rules`：造一份 v15 旧档（带 `modules`、`#g:` 兵种、`custom.pills`）→ `migrateToLatest` 后三种东西都在该在的位置、旧字段被删；再跑一遍结果不变 | ✅ **完成**（2026-12-20 晚；`CURRENT_VERSION` 15→16，`MIGRATIONS` 加 `from:15`：`moveUnitRuntimeToCustom` 把 `modules/charges/weaponUse/extraHp/extraHpBonus/overheatTurn → custom.armor.*`、`ammoLeft → custom.ammoPlus.left`，新写法优先、旧字段删、幂等；**坑**：存档文件的 `pieces` 形状在 decode 里先被解构、迁移看不到它，所以 `finishDecode` 里再调一次 `moveUnitRuntimeToCustom(s)`；`MIGRATED_FIELDS` 加 7 个字段；`docs/SAVE-COMPAT.md` 版本链补到 v16。`armor-state.test.ts` 加 3 条（v15 迁移、新写法优先、老 JSON 走 `decodeGameState`）。tsc 绿、`test:rules` 1632+8、`test:ui` 488+10+12、`test:rogue` 38 |
| **C. 物品定义 + 注册 + 槽位表** | ① `Expansion.items?: ItemDef[]`（`ItemDef`：`id/name/summary/owner/slot/activate/visible/unitForm?/grantsAbility?/effects?`）；② 全量注册表 + 按扩展过滤（"能不能拿到"看本局启用的扩展；定义全量可查，存档/迁移靠它）；③ 槽位表 `Expansion.slots?: SlotDef[]` + `UnitTypeDef.slots` + 默认 `gear: 3`；④ 纯函数：`itemsOf(u)`、`slotsOf(u, def)`、`hasFreeSlot(u, itemDef)`、`canPickUp(u, item)`、`addItem`/`removeItem`；⑤ 物品实例 `ItemInstance { id, uid, slot, left?, on? }`，uid 由 `state.nextItemSeq` 发（和 `Mark` 一个套路） | `test:rules`：一个假包声明一件物品 → 开包能拿到、关包拿不到（定义还在注册表里）；槽位满 `hasFreeSlot` 为 false；tsc 绿 | ✅ **完成**（2026-12-20 晚；`types.ts` 加 `ItemDef/ItemInstance/SlotDef`、`Unit.items`、`GameState.itemTable/nextItemSeq`；`Expansion.items/slots`；新文件 `src/core/items.ts`（注册表/`itemTableFor` 按启用扩展拼/`slotCapsOf`（兵种 slots ∪ Expansion.slots ∪ 默认 gear 3）/`canAddItem/canPickUp/addItem/removeItem/bagOf/activeItemsOf/isItemActive`）；`createMatch`、`TOGGLE_RULE`、`finishDecode` 建 `state.itemTable`。新增 `scripts/tests/items.test.ts` 7 条。tsc 绿、`test:rules` 1640+8、`test:ui` 488+10+12、`test:rogue` 38、`lint:boards` 绿） |
| **D. 物品动作：拾取 / 放下 / 使用 + 满槽拦截** | ① `pickUpAt` 改走 `canPickUp`：走上去自动捡（满了**原地不动**，不再溢出掉地上）；② 面板「脚下物品」按钮（点击拾取，灰着写原因）；③ `UNIT_ACTION` 新增 `use:<物品id>`（`activate:'active'` 才需要点；占一次非移动动作）与 `drop:<物品id>`（不占行动，掉到脚下 `state.drops`）；④ `state.drops` 支持 `item:<id>`（具体是哪件）；⑤ 死亡掉落 `onDropOnDeath`；⑥ 动作全部原子（要么全成要么不动） | `test:rules`：走到一件 `gear` 物品上自动捡进 `Unit.items`；背包满时捡不起来、物品还在原地；点击拾取走同一个函数；`use:` 一次后 `left` 减一；`drop:` 后 `Unit.items` 少一件、`drops` 多一件 | ✅ **完成**（2026-12-20 晚；新文件 `src/core/item-actions.ts`（`item:<id>` 掉落串 / `pickUpItemDrops`（原子、满了留原地）/ `floorItemsAt` / `useItemAction` / `dropItemAction` / `dropItemsOnDeath` / `parseItemActionId` 只认 `use:i<数字>`/`drop:i<数字>`）；`rules.ts`：`pickUpAt` 里 `item:` 掉落留给物品层、`doUnitAction` 先分流物品动作、`killUnit` 掉 `dropItemsOnDeath`；`LootDrop.left?`；面板 `itemPackBlock`（背包按类型分组：装备槽照远征 3 格、非装备照修真列表）+ 「脚下物品」照远征一行 + 拾取按钮（`main.ts` `item-pickup`）。新增 `scripts/tests/item-actions.test.ts` 7 条。tsc 绿、`test:rules` 1647+8、`test:ui` 488+10+12、`test:rogue` 38、`lint:boards` 绿） |
| **E. 丹药并表** | ① `PillDef` 去函数化：`apply` 拆成钩子/能力（回春丹、聚灵丹 = `use` 钩子；护体丹贴状态不变）；② 丹药 `ItemDef`（`slot:'pill'`、`activate:'active'`）；③ 携带上限从 `pillCountOf` 改成 `pill` 槽位（`Expansion.slots`：`3 + ⌊境界/2⌋`）；④ `custom.pills` 读写点改成 `Unit.items`；⑤ 对手视图 `redactUnit` 从抹 `custom.pills` 改成按物品 `visible` 裁 | 修真包测试全绿（丹药行为不变）；`test:rules`：修士 5 颗丹药上限制生效、吃一颗少一颗；对手视图里看不到别人的丹药；⑥ **上帝模式塞物品**（与 E 一起做：用户实机测丹药需要先能往单位身上放丹药）：`sandbox.ts` 新增 `placeItem(s, unitId, itemId, { free })`——免费、不看费用，**槽位类型仍要认**（放得下才放），复用 `items.addItem`；上帝模式侧栏（`god-panel.ts`）给选中的单位一个「塞物品」小面板：列出本局表 `state.itemTable` 里所有物品 + 「塞一件」按钮（走 `data-act="god-item"`，`main.ts` 调 `placeItem`）；`GodAbilities` 复用 `freeMount` 或加 `item` 开关（默认开） | ✅ **完成**（2026-12-20 晚；① `ItemDef.onUse?` 钩子（= 丹药 `apply`）；② 修真 `Expansion.items = PILL_ITEMS`、`slots: [{slot:'pill', cap: pillCarryCap}]`；③ 丹药住 `Unit.items`（`slot:'pill'`、`active`、`visible:'never'`、`consume:true`、`onDropOnDeath:false`），`pillsOf/pillCountOf/takePill` 改读 `items`，`addPill` 保留旧签名 + `addPillIn(s,…)` 正规路径（炼丹）；④ `fog.ts` 新增 `redactItems`：对手视图逐件按 `visible` 裁（`never` 整件抹、`whenActive` 只看 on），修真旧 `redactUnit` 删掉；⑤ **上帝模式塞物品**：`sandbox.placeItem(s, unitId, itemId)`（免费、不算槽位上限 `godFreeItem`，槽位类型仍认），`god-panel` 选中单位时出一行「塞物品」列出 `state.itemTable`，`main.ts` 接 `data-act="god-item"`；⑥ 升 **v17**：`custom.pills` → `Unit.items`（`pieces` 形状在 `finishDecode` 补调），`SAVE-COMPAT` 补 M17；⑦ **坑**：`state.itemTable` 里带函数，`structuredClone` 会抛 → `fog.playerView`/`rules.cloneState`/`cloneActionState`/`sandbox.clone` 克隆前摘表、克隆后 `itemTableFor` 重拼；`addItem` 返回背包里那条的引用；`consume` 的语义 = `left` 不写就只能用一次。新增 6 条修真用例。tsc 绿、`test:rules` 1653+8、`test:ui` 488+10+12、`test:rogue` 38、`lint:boards` 绿） |
| **F. 藏品与法器** | ① **藏书**改造成物品：`research` 产出一件「藏书物品」（`activate:'passive'`），带上就 `grantsAbility`，不再是"躺在一个数组里"；② 4 件法器（青木剑 / 玄石印 / 寒水镜 / 赤炎珠）加 `ItemDef`（`slot:'sea'` 识海、`unitForm:{type, onRelease}`）；③ 收/放动作：修士把一个己方法器单位收进识海（删单位 → 变成 `Unit.items` 里的物品）、从识海放出来（按 `unitForm` 生成单位或掉地上），剩余 HP / 冷却跟着走；④ 单位形态行为不变（占位、能打、有 AI、离神识移速减半） | 修真包测试全绿；`test:rules`：法器收进去 → 场上没有这个单位、修士 `items` 里多一件；放出来 → 场上又是那个单位、血量没回满 | ✅ **完成**（2026-12-20 晚；按用户口径调整：① **藏书 = 物品** `book:<法术id>`（`slot:'book'`、`passive`、`always`），修真 `Expansion.items` 挂 `BOOK_ITEMS`；② 研发成功 = 往贴着宗门的藏经阁书架（兵种 `slots:{book:2}`）放一本书，**不再写 `state.researched`**；`isResearched/researchedOf` 改看「本阵营手里有没有这本书」，`abandon` 改成从书架下架；③ 学法术 (`learn:`) 要站在**贴着这座藏经阁的宗门大殿旁边**（`spellLearnProblem` 改），书被人带着时站到那个人旁边也能学；④ 修士贴藏经阁可「取阅《书》」/「归还《书》」（`take-book:`/`put-book:`，背包 book 槽 = 法术位 `⌊境界/2⌋`，只给修士）；⑤ **法器双形态**：`ARTIFACT_ITEMS` 4 条（`slot:'sea'` 识海、`unitForm:{type, onRelease:'drop'}`），`groundItemsAt` 把「贴着的己方法器单位」列进地上物品清单；`unit-pickup:<单位id>` 拾取（删单位 → 进修士 `sea` 槽），`release:<uid>` 放出来在修士旁边生成单位；`pickUpAt` 也自动捡；`floorItemsAt` 面板「脚下物品」列表同步；`parseItemActionId` 认 `release:` 与 `unit-pickup:`；⑥ `UnitTypeDef.slots` 放开成任意槽（`book` 书架）；新增 3 条修真用例。tsc 绿、`test:rules` 1656+8、`test:ui` 488+10+12、`test:rogue` 38、`lint:boards` 绿） |
| **G. 装甲模块并表** | ① 模块 = 物品：`slot` 是 5 槽位之一、`activate:'passive'`、`visible:'always'`；② 槽位 / 素体限制 / 耗电 / 装配 / 整备留在 `armor.ts` 的玩法层；③ `Unit.modules` 不再单独存：`modulesOf(u)` 读 `Unit.items` 里 `slot` 属装甲的；④ `custom.armor.charges / weaponUse / extraHp / …` 跟着"物品实例"走（`ItemInstance.left` 等）；⑤ `MOUNT` / `UNMOUNT` / `USE_DEVICE` / `RECHARGE` 四个旧动作先保留（行为不变） | 装甲相关测试全绿；`test:rules`：装一件模块 → 它进了 `Unit.items`；卸下 → 出来了；设备次数用完不改其他模块 | ✅ **完成**（2026-12-20 晚；`MODULE_ITEM_DEFS` 由 `MODULES` 派生挂进 ERA7/8 的 `items`；`modulesOf` 读 `Unit.items` 的装甲槽实例、`setModulesOf` 同步并保留 uid/left；设备次数住实例 `left`（`setCharge/chargesLeft` 先读 items）；`armorUnitActions` 出「装配/拆卸」按钮，ERA7 的 `unitActions/onUnitAction` 接 `mount:`/`unmount:`；旧 4 个装甲动作保留。ti=新增 3 条 armor-state 用例；tsc 绿、`test:rules` 1659+8、`test:ui` 488+10+12、`test:rogue` 38、`lint:boards` 绿） |
| **H. 远征 3 格并表** | ① `RosterUnit.gear` → 进战斗时写进 `Unit.items`（`slot:'gear'`、远征装备是 `passive`、`always` 可见）；② **删掉 `#g:` 派生兵种**：`gearTypeId/parseGearType/stripGear/registerGearVariant/gearSig` 及其调用点（`unit-variant.ts` 的 `#g:` 分支、`runner.ts` 的 `syncGear`、UI 的 `parseGearType(u.type)`、`smoke-dom`/`test-rules` 里的 `#g:` 断言）；③ 装备数值（`atk/atkPct/armor/…`）改成物品字段 + 钩子；④ 局外「穿戴/卸下/出售」保留（`stash.ts`），只改存哪；⑤ 许可 / 押运封条 = `gear` 物品（可丢可卖）；钥匙仍是跨关计数、不是物品 | `test:rogue` 全绿；`test:rules` 里 `#g:` 相关断言改成守规则（"装备进了 `Unit.items`、单位还是原兵种"）；远征战斗里兵种 id 不再带 `#g:` | ✅ **完成**（2026-12-21；① `ItemDef` 加 `mods{atk,atkPct,armor,armorPct,maxHp,maxHpPct,range,vision}`/`group`/`rank`，37 件装备 + 押运封条转 `owner:'core'` 物品（`registerGearItems` 挂进物品注册表、`itemTableFor` 总是收 `core` 物品、`itemDefIn` 认 `permit:`）；② 新 `items.ts` 的 `itemModsOf/itemModEntriesOf/itemModsOfDefs`：**同类只生效一件**（同 `group` 取 rank 最高），规则层 5 个数值口（`attackPowerNow/ownArmorOf/maxHpOf/visionOf/effectiveRange`）与 `effectiveStats` 同时接入（两边同一函数）；③ `bindRosterUnit` 不再派生 `#g:` 兵种（只留军衔 `~R`），装备写进 `Unit.items`（`slot:'gear'`）；④ **删掉** `gearTypeId/parseGearType/stripGear/gearSig/registerGearVariant`、`unit-variant` 的 `#g:` 分支、UI 的 `parseGearType`；⑤ 局内捡/丢：`discardUnitGearSlot`/`pickupFloorDrop`/`collect` 改读写 `Unit.items`；`pickUpAt` 落地即入包（箱子当场开出、许可/封条直接进包，`item:` 掉落仍走物品层）；`updateActiveRaid` 把新开箱补记 `lootLog`、旧 `picked` 账逐条 collect（兼容老存档/单测）；`raid.unitGear` 只留兼容快照；⑥ 结算 `settleStage` 从 `Unit.items` 读装备、仍按 `keepBest` 留最好一件；⑦ 面板：远征条 `raidSlots` 仍在（读 `Unit.items` 经 `liveGearOf`），「脚下物品」统一由物品层背包区画（去掉重复块）；引导清单/HUD 战利品数改看开箱日志/背包；⑧ 存档 **v18**：`save-migrate` 加 `splitGearTypeToItems`（`#g:` 兵种 id → 基础兵种 + `schema:'gear'` 物品，幂等，`finishDecode` 补调）并更新 `SAVE-COMPAT`；⑨ 测试改写为守规则：`rogue-extract` 38、`test-rules` 1660+8、`test:ui` 488+10+12 全绿；`armor-state` 加 v18 迁移用例、`test-rules` 加"装备走 `Unit.items` 的 `mods`、同类只生效一件、不改兵种表"） |
| **I. 界面** | ① 装备类（远征装备/装甲模块/法器）：照远征 3 格 UI（带品质色、效果字）；② 非装备（丹药）：照修真丹药列表 UI（名字、剩余数、`use` 按钮、不可用原因）；③ 面板读 `Unit.items` 与槽位表（不再 `parseGearType(u.type)`）；④ 棋子上的小标先不做（`AngledUnitPaintOpts` 只认 `modules` 那条路以后统一）；⑤ **（2026-12-21 用户新想法）仿上帝模式，单位侧栏改成页签：「详情」｜「背包 / 装备」**——背包/装备单开一页；修真丹药列表、装甲块两个专用面板也收进背包页；上帝模式「物品增删」仍单独；切选中单位页签复位回「详情」 | `test:ui` 绿（通过数不低于基线）；选中单位有页签、默认详情、详情无背包块；背包页按类型分组（品质色/使用/放下/丢弃/拾取）；切单位复位；修真丹药只在背包页出现；`lint:boards` 绿 | ✅ **完成**（2026-12-21；`panel.ts`：`PanelInput.unitTab`，`panelContent` 选中单位插 `.unit-tabs` 两页签（`data-act="unit-tab"`：detail/pack）；新 `unitPackTabHtml` = 远征抬头 + 槽位分组（装备槽照 3 格：品质色/效果字/使用·启用/丢弃·放下；非装备槽照丹药列表：名字/剩余/使用（不可用原因走新钩子 `ItemDef.useProblem`）/放下）+ `armorBlock` 装配块（上帝模式不显示）+ 脚下物品（`item-pickup`）；详情里删 `raidSlots`/`itemPackBlock`/`armorBlock` 三块；删 `PanelInput.rogueLiveGear/rogueFloorDrops/rogueCanManagePack` 与 `main.ts` 的 `liveGearOf`；`main.ts` 加 `unitTab`/`unitTabFor` 状态：切单位/取消选择自动复位回详情；`features.css` `.unit-tabs`；修真 `unitActions` 撤掉「服用」组（老 `use:<丹药id>` 仍由 `onUnitAction` 认，兼容）；修真面板 `getCultivationPanelLines` 去掉「携带丹药」行；`ItemDef.useProblem` 钩子（丹药 `unusable` 接上）；`item-actions.ts` 顺手修 `lint:boards`（`state.tiles/w/h` → 按图 `tileAtOn/inBoundsOn`，前序 D/F 步遗留）；测试：`smoke-dom` 489（+1「单位侧栏页签」用例；装配坞/远征背囊/满包押运三条改走背包页）、`cultivation.test` 220（服用走 `use:<uid>`、携带丹药行改物品层规则断言）、`test-rules` 1660+8、`test:rogue` 38、`lint:boards` 绿） |
| **J. 规则书 + 联机裁剪 + 关卡白名单** | ① 规则书：`build-manual.ts` 照"装甲模块表"的写法从 `Expansion.items` 派生物品表；`npm run manual` 产物同一次提交；② 联机对手视图：`fog.ts` 的 `redactUnit` 改成逐件按 `visible`（`always` 可见 / `never` 不可见 / `whenActive` 只在 `on` 时可见）；③ 服务端 `ACTION_FIELDS` 同步（`UNIT_ACTION` 已认，不需要新字段）；④ 新关卡 `DeployUnit.items?` 加进 `normUnits` 与 `validateLevel` 返回对象 | `npm run manual` 后 `public/*.html` 有物品表且 git diff 为 0（提交后）；`test:rules`：上帝模式给普通兵塞一件物品成功；对手视图看得到生效中的、看不到 `never` 的 | ✅ **完成**（2026-12-21；① `build-manual.ts`：`itemsSection/itemsTableOnly` 从 `ItemDef` 派生（`mods`/`summary`/`activate`/`visible` + 槽位中文名）——核心册新增第 21 章「物品表」（34 件核心装备，不含扩展专属）；修真/奇幻合册 `groupBook` 末尾追加 `<h3 id="g-items">物品表</h3>`（修真 87 件：丹药/藏书/法器/修真专属装备、奇幻 2 件）；装甲两包 `packBookHtml` 加 `pack-items` 节（模块表之外的核心装备 1 件）；`itemsForExpansion` 直接读 `Expansion.items` 并按 `packId` 认核心专属装备；手册重生成并同次提交——无物品的 5 册无 diff；② `redactItems` 已在 E 步实现，本条补守规则测试（`items.test.ts`：always 看得到 / whenActive 未激活看不到、激活后看得到 / never 抹掉）；③ `server/rooms.mjs` `ACTION_FIELDS.UNIT_ACTION` 已认、无需改；④ `level.ts` `DeployUnit.items?: string[]` + `normUnits` 白名单逐一 `itemDefOf` 校验（不认识的报错）、`level-deployment.ts` `makeDeployedUnit` 落成 `Unit.items`（`nextItemSeq` 发 uid）；新增测试：`DeployUnit.items` 落成 `Unit.items` + 坏 id 报错；`containment-manual` 的兵种表列序用例排除 `table.item-table`；闸门：tsc 绿、`test:rules` 1662+8、`test:ui` 489+10、`test:rogue` 38、`lint:boards` 绿、`test:css` 绿） |
| **K. 收容包验收物品 + 全量 `ci`** | ① 收容包里挂一件**只用于测试**的验收物品（照 R1 `silt-probe` / R2 `probe-rule` 的写法）：开包能走「拾取 → 持有 → 使用一次 → 移除」整条线；② `npm run manual` 产物稳定；③ `npm run ci` 一轮退出码 0 | 收容包验收物品的单测走通全链路（A~J 的插座都能被扩展用到）；`npm run ci` 退出码 0 | ✅ **完成**（2026-12-21；① 新 `src/core/containment/proving-item.ts`：`probe-item`「验收探针（测试物品）」`slot:'gear'`、`activate:'active'`、`visible:'never'`、`consume:true`、`onDropOnDeath:'destroy'`，挂在 `CONTAINMENT.items`；② `scripts/test-rules.ts` 加 2 条用例（放进单位 → 生效判定 → 对手视图可见性 → 用一次 → 移除；槽满拦下），并照 `silt-probe`/`probe-rule` 放在验收区；③ `npm run manual` 重生成（收容包多出 `pack-items` 物品表节，`manual.html`/`manual-pack-containment.html` 同步；连 dev 册一起提交）；④ `npm run ci` 退出码 0：rules 1664+8、ui 489+10、rogue 38、构建绿） |

> 注：**R3 的正式内容**（收容物真的带一件物品）和 **R4**（无兵种收容物骨架）等本文件全部完成后，回到
> `docs/HANDOVER-CONTAINMENT-REFACTOR-2026-12-20.md` 的 §5 再做。

> 步骤说明：A→B→C 是"地基"（**先搬旧字段 → 再迁移 → 最后上物品层**——2026-12-20 晚 A 步试过一次，上物品层顺带删 `Unit` 上 7 个旧字段会连累 `src/ui` 与测试，故把清污染/迁移提前），D 是"动作"，E→F→G→H 是"四处并表"（按风险从小到大：丹药 → 藏品+法器 → 装甲 → 远征），E 顺带做了「上帝模式塞物品」（用户实机测丹药要先用它往单位身上放东西），I→J 是"界面+外围"，K 收口。

---

## 二、拍板记录（用户 2026-12-20 定下的口子）

1. **物品只管单位级别**。肉鸽 2.0 的藏品、下一战 buff 是"队伍级"的，不管。
2. **一切都并表，不留半套**：远征 3 格、修真丹药 + 法器、装甲模块都改成同一套物品；因为问题多，趁早统一。
3. **`Unit.custom` 是扩展的沙盒**：`ammoLeft`（弹药剩余）、装甲的 `charges`（设备次数）/ `weaponUse`（武器冷却）这些是"扩展对核心的污染"，搬进 `Unit.custom`；核心不再为扩展开具名字段。
4. **法术位不是物品**——"学了一门法术"是能力；**藏书可以改造成物品**。
5. **物品挂 `Unit.items`**；拾取/放下学远征的"走上去自动捡"，但**不把单位变形成派生兵种**（远征的 `#g:` 不保留旧 id）。
6. **槽位按「类型」**：`Unit.items` 里每件只记它占哪种槽；"背包" = 按槽位类型分组的容量视图，不是物理格子。槽位上限来源：兵种 `UnitTypeDef.slots`（装甲）+ `Expansion.slots`（修真 `pill`、`sea` 识海）+ 默认（远征 `gear` 3）。
7. **槽位满了要拦**：自动捡 → 原地不动；点击拾取 → 写原因（走同一个判定 `canPickUp`）。
8. **两个独立字段**：
   - 生效方式 `activate`：`'passive'`（进背包就生效）| `'active'`（要点一下才生效）；
   - 可见性 `visible`：`'always'`（一直可见）| `'never'`（永不可见）| `'whenActive'`（激活时可见）。
   "装备了的" = 在单位背包里**生效了**的东西；对手视图只显示生效中的那些，再按 `visible` 逐件决定。
9. **动作占不占回合看物品自己说**：`active` 的那一下"点"占一次非移动动作（和 `USE_DEVICE` 一样）；拾取（自动或点击）、放下不占行动。
10. **注册跟扩展走**（`Expansion.items`），不像能力那样全局；定义全量可查（存档/迁移要用），"能不能拿到"看本局启用了哪些扩展。
11. **显示**：装备类照远征 3 格 UI；非装备照修真丹药列表 UI。
12. **规则书**照装甲"模块表"的写法出物品表。
13. **上帝模式要能塞物品**（免费、不看槽位/费用）。
14. **AI 先不管**：现在也几乎没有 AI 会用物品。
15. **丹药的效果拆成钩子 + 能力**（`PillDef.apply` 这种函数字段不能进存档）。
16. **法器变物品**：可以进修士的"识海"（`sea` 槽 = 背包）温养，其余行为不变；所以物品要有"双形态"（放出来是单位、收进去是 item），由物品自己声明（`unitForm`），**现在只有法器用**。
17. **远征装备全部改成 `Unit.items`，不保留旧 `#g:` id**。

---

## 三、清点：改之前长什么样（2026-12-20 查）

### 3.1 要并表的四处（一句话各是什么）

| 在哪 | 现在长什么样 | 要塞进统一后的什么 |
|---|---|---|
| 远征 3 格 | `RosterUnit.gear: (string\|null)[]`（3 个通用格）、局外仓库配、进战斗用 `gearTypeId` 变成 `militia#g:sword+leather` 这样的派生兵种；局内只自动塞战利品（`runner.ts` 的 `collect`），满了掉地上 | `Unit.items`、`slot:'gear'`、`passive`/`always`、**不再派生兵种** |
| 修真丹药 | `Unit.custom.pills: Record<pillId, 数量>`（隐藏信息，`redactUnit` 抹）、`PillDef.apply` 是函数、携带上限 `3 + ⌊境界/2⌋`（按颗数） | `Unit.items`、`slot:'pill'`、`active`、效果 = 钩子+能力 |
| 修真法器 | 4 件被做成**单位**（`artifact:true`、占位、能打、有 AI），器灵 / 温养两条共有能力 | `Unit.items`（`slot:'sea'`）+ `unitForm`；单位形态行为不变 |
| 装甲模块 | `Unit.modules: string[]`（5 种槽位、数量看兵种 `slots`）、`Unit.charges`/`weaponUse`/`extraHp`/`extraHpBonus`/`overheatTurn`、`MODULES` 50 个（7 代 26 + 8 代 24） | `Unit.items`（`slot` = 5 槽位之一）、`passive`/`always`；槽位/耗电/装配留在 `armor.ts` |

### 3.2 要搬走的"污染字段"（B 步清单，引用数 2026-12-20 查）

| `Unit` 字段 | 搬去哪 | `src/` 里的引用数（不含 v4/v5） |
|---|---|---|
| `.modules` | `custom.armor.modules` | 16 |
| `.charges` | `custom.armor.charges` | 22（含别的 `charges`） |
| `.weaponUse` | `custom.armor.weaponUse` | 6（只有 `armor.ts` + 测试） |
| `.extraHp` | `custom.armor.extraHp` | 20 |
| `.extraHpBonus` | `custom.armor.extraHpBonus` | 3 |
| `.overheatTurn` | `custom.armor.overheatTurn` | 3 |
| `.ammoLeft` | `custom.ammoPlus.left` | 5 |

> 现成的抄法在 `ability-hooks.ts`：`FIRED_TURN_KEY` / `markFiredTurn` / `firedTurnOf` / `clearFiredTurn` —— 核心给扩展在 `custom` 里存一个键、读写都有小工具。

### 3.3 现成的三块地基（直接用，别再造）

| 现成的 | 在哪 | 怎么用 |
|---|---|---|
| 地上有东西 + 走上去自动捡 | `state.drops`（`types.ts` 的 `LootDrop`）+ 规则层 `pickUpAt`（`rules.ts:10991`） | `drops` 的 `fromType` 加一种 `item:<id>`；`pickUpAt` 改成"满了就不捡" |
| 对手视图抹东西 | `fog.ts:192` 的 `redactUnit` 循环（修真在 `cultivation/hooks.ts:1069` 用它抹 `custom.pills`） | 改成逐件按 `visible` 裁 `Unit.items` |
| 单位动作的通用通道 | `UNIT_ACTION` + 扩展的 `unitActions` / `onUnitAction`（`rules.ts:9743`、`expansions.ts:1146`） | `use:<物品id>` / `drop:<物品id>` 走它，不加新的 `Action` 类型 |

### 3.4 白名单坑（动手时会静默吞东西）

- `validateLevel`（`level.ts:3008` 起）是白名单：`DeployUnit` 加字段必须同步改 `normUnits`（`level.ts:3231`）和 `validateLevel` 的返回对象。
- `createMatch` 的 `state.config` 拷贝、`MapConfig` 同理。
- `server/rooms.mjs` 的 `ACTION_FIELDS`：`UNIT_ACTION` 已认（`unitId/actionId`），不用加字段。

### 3.5 测试里会被动到的地方（不是删，是改成守规则）

- `test-rules.ts`：`ammoLeft`（4 处）、`weaponUse`（2 处）、`chargesLeft`（6 处）、`extraHp`（10 处）、`#g:` / `gearTypeId`（多处）。
- `smoke-dom.ts`：`st.extraHp = 20`、`/~R1#g:/` 等。
- `tests/rogue-extract.test.ts`：`registerGearVariant`、`#g:` 断言。

---

## 四、核心数据结构（动手前先读这一节）

```ts
// src/core/items.ts（新）
export type SlotKind = 'gear' | 'main' | 'sub' | 'plate' | 'system' | 'device' | 'pill' | 'sea' | (string & {});

export interface ItemDef {
  id: string;
  name: string;
  summary: string;
  /** 哪个扩展的（物品注册跟扩展走；核心本体可写 'core'） */
  owner: string;
  /** 占哪种槽（槽位按类型） */
  slot: SlotKind;
  /** 进背包就生效，还是要点一下才生效 */
  activate: 'passive' | 'active';
  /** 对手视图：一直可见 / 永不可见 / 激活时可见 */
  visible: 'always' | 'never' | 'whenActive';
  /** 双形态（现在只有法器用）：放出来是单位还是掉地上 */
  unitForm?: { type: string; onRelease: 'unit' | 'drop' };
  /** 带上就有的能力（效果走能力/钩子，不写函数） */
  grantsAbility?: string[];
  /** 用一次后消失（left 用完 = 移除） */
  consume?: boolean;
  /** 死了掉地上吗（默认掉） */
  onDropOnDeath?: boolean;
}

// 单位实例（挂 Unit.items，字段名就叫 items）
export interface ItemInstance {
  id: string;          // ItemDef.id
  uid: string;         // 这一件的唯一号（state.nextItemSeq 发：'i1'、'i2'…）
  slot: SlotKind;      // 占哪种槽
  left?: number;       // 还剩几次（消耗品用）
  on?: boolean;        // 正"生效中"（active 物品点了才 true；passive 视为恒 true）
}

// 槽位表（单位能装几件、每类几件）
export interface SlotDef {
  slot: SlotKind;
  /** 这个单位在这类槽上有几个位置；0 = 没有这种槽 */
  cap: (u: Unit, s: GameState) => number;   // 注意：槽位表是"定义"不是"存档"，可以用函数
}
// 来源：兵种 UnitTypeDef.slots（装甲 5 类，已有）＋ 扩展 Expansion.slots（修真 pill/sea）＋ 默认 gear:3
```

**"背包" = 视图**：`bagOf(s, u)` 返回 `{ slot, cap, items }[]`，按槽位类型分组；没有物理格子。

**"生效中"**：`isActive(item)` = `item.def.activate === 'passive' ? true : item.on === true`。
对手视图只显示 `isActive` 的、且 `visible === 'always' || (visible === 'whenActive' && isActive)` 的。

---

## 五、每一步的做法（动手前看这一节）

### C. 物品定义 + 注册 + 槽位表（新文件 `src/core/items.ts`）

1. `Expansion.items?: ItemDef[]`、`Expansion.slots?: SlotDef[]`（`expansions.ts`）；`ITEM_REGISTRY` 由 `EXPANSIONS` 全量收集（和 `mark-registry.ts` 一样是"定义全量、启用按包"）。
2. `itemDefOf(id)` 全量查；`itemsAvailable(s)` 按本局启用的扩展过滤（"能不能拿到"）。
3. `slotsOf(s, u)`：把 `s.unitTypes[u.type].slots`（装甲）∪ 各启用扩展的 `Expansion.slots` ∪ 默认 `{ gear: 3 }` 合起来；`capOf(s, u, slot)`。
4. 纯函数：`itemsOf(u)`、`hasFreeSlot(s, u, def)`、`canPickUp(s, u, def)`、`addItem(s, u, item)`、`removeItem(s, u, uid)`、`findItem(u, uid)`。
5. `GameState` 加 `nextItemSeq?: number`（同 `nextMarkSeq`）；`Unit` 加 `items?: ItemInstance[]`。
6. **验收**：`test-rules` 新增「扩展能声明自己的物品」一条（假包 + 开/关包）；tsc 绿。

### A. 清污染：7 个字段搬进 `Unit.custom`

1. 新增 `src/core/armor-state.ts`（或直接在 `armor.ts` 里）小工具：`armorStateOf(u)`、`setModuleList(u, ids)`、`chargeOf(u, id)`、`weaponUseOf(u)`、`extraHpOf(u)` 等 —— 只有这几个函数读写 `u.custom.armor`。
2. `ammo`:规则层 `outOfAmmo` / `finishStrike` / `makeUnit` / `sandbox.ts:93,372` / `musou/rules.ts:214` / `roguelike/battle.ts:1166` / `fantasy/magic.ts:95,370` 改读 `custom.ammoPlus.left`；
3. `types.ts` 删 7 个字段（`modules/charges/weaponUse/extraHp/extraHpBonus/overheatTurn/ammoLeft`）；
4. UI 的 `unit.modules`（`angled-board.ts:4303`）改走 `modulesOf(u)`；测试里的直读改成工具函数；
5. **验收**：上述 grep 结果只剩工具函数；`test:rules` 绿。

### B. 旧档迁移 v16（只写 `save-migrate.ts`）

1. `MIGRATIONS` 加 `{ from: 15 }`：对每个 `s.units`：
   - 旧 `modules/charges/weaponUse/extraHp/extraHpBonus/overheatTurn` → `custom.armor.*`（删旧字段）；
   - `ammoLeft` → `custom.ammoPlus.left`；
   - `type` 带 `#g:` → 拆出 `gear` 物品写进 `items`，`type` 改成基础兵种；
   - `custom.pills` → 每颗写一个 `{ id, slot: 'pill', left: 1 }`（或按数量合并成一个实例 `left: n`）；
2. `MIGRATED_FIELDS` 加 7 个字段；`CURRENT_VERSION = 16`；
3. **验收**：造 v15 档 → 迁移后全对、幂等；`test:rules` 绿。

### D. 物品动作 + 满槽拦截

1. `pickUpAt`：遇到 `drops` 里 `item:<id>` 的条目 → `canPickUp` 通过才捡，否则留原地；
2. 面板「脚下物品」：列出 `state.drops` 里脚下的条目，按钮 `data-act="item-pickup"`，禁用原因用 `canPickUp` 的返回；
3. `unitActions`（核心/扩展注册一个"内置物品动作"）：列出 `use:<id>`（只有 `active` 的、在背包里的）与 `drop:<id>`；`onUnitAction` 分发到 `items.ts` 的 `useItem` / `dropItem`；
4. `useItem`：`active` 的那一下 `u.acted = true`（和 `USE_DEVICE` 同口径）；`left` 减一，为 0 且 `consume` 就移除；`passive` 的物品不允许 `use:`；
5. 死亡掉落：`killUnit` 处按 `onDropOnDeath` 把 `Unit.items` 摊到 `state.drops`；
6. **验收**：`test-rules` 三条（自动捡、满了捡不起、use/drop）。

### E. 丹药并表

1. `PILLS` 改成 `ItemDef`（`owner:'cultivation'`、`slot:'pill'`、`activate:'active'`、`grantsAbility`/`effects`）；`apply` 拆开（回春丹/聚灵丹用 `onUse` 钩子，护体丹保留贴状态写法）；
2. `pillCarryCap` → `Expansion.slots` 的 `pill` 槽 `cap: (u) => 3 + ⌊境界/2⌋`；
3. `pillsOf/addPill/takePill` 改成走 `itemsOf` / `addItem` / `removeItem`（对外保留函数名和签名，内部换实现，调用方不用动）；
4. `redactUnit` 删掉 `custom.pills` 那段（D 步已改通用裁剪）；
5. **上帝模式塞物品**（与 E 同步）：`sandbox.ts` 加 `placeItem(s, unitId, itemId)`（`godFreeMount(s)` 时免费、不看费用；槽位类型仍照 `canAddItem` 判，放不下就返回原因）；`god-panel.ts` 给当前选中的单位加「塞物品」区（按钮 `data-act="god-item"`，列出 `state.itemTable` 的全部物品）；`main.ts` 接这个点击；
6. **验收**：`cultivation.test` 全绿；新增"丹药上限生效、吃一颗少一颗、对手看不到"；上帝模式里给单位塞一颗丹药 → 它的 `Unit.items` 里出现这件物品、面板背包里看得到、能点「激活」。

### F. 藏书 + 法器

1. **藏书**：`research` 成功后产出一件「藏书物品」（`ItemDef` 由法术定义派生，`activate:'passive'`、`grantsAbility` 带上就学会）；放哪种槽见 §七 未定项 1。
2. **法器**：`ItemDef { id:'artifact-qingmu', slot:'sea', activate:'passive', visible:'always', unitForm:{ type:'qingmu-sword', onRelease:'unit' } }`，4 件各一条；单位定义加反向 `artifactItem?: string`；
3. 收/放动作：`storeArtifact(修士, 法器单位)` / `releaseArtifact(修士, 物品, x, y)`，走 `UNIT_ACTION`（`store:<unitId>` / `release:<itemUid>:<x>,<y>`）；
4. 状态跟着走：剩余 HP 存进 `ItemInstance.left`？—— 建议 `ItemInstance` 加 `state?: Record<string, number>`（法器放回时的 hp/冷却）；
5. **验收**：修真测试全绿 + 新两条（收放）。

### G. 装甲并表

1. `MODULES` 每件派生一条 `ItemDef`（`owner:'armor-era7'|'armor-era8'`，`slot` = 槽位，`passive`、`always`）；
2. `modulesOf(u)` 改成读 `Unit.items` 里 `slot` 属装甲 5 种之一的；
3. `ItemInstance` 的 `left` 充当 `charges`、`state` 充当 `weaponUse` 的逐件账；
4. 四个装甲动作（`MOUNT/UNMOUNT/USE_DEVICE/RECHARGE`）保持原样（只是内部读写换了地方）；
5. **验收**：装甲相关测试全绿（`test-rules` 的 `chargesLeft`/`weaponUse` 用例改走工具函数）。

### H. 远征 3 格并表

1. `RosterUnit.gear` 保留为"仓库数据"（局外），进战斗 `createMatch` 之后的第一个拍写进 `Unit.items`：`{ id: 'sword', slot: 'gear' }`；
2. `gearBonus(gear)` 改成"物品数值字段 + 钩子"：`ItemDef` 加 `mods?: { atk?, atkPct?, armor?, armorPct?, maxHp?, maxHpPct?, range?, vision? }`，由规则层的修正钩子读取 —— 不再生成派生兵种；
3. 删 `gearTypeId/parseGearType/stripGear/registerGearVariant/gearSig/gearTags`，以及 `unit-variant.ts` 的 `#g:` 分支、`baseUnitType`、`runner.ts` 的 `syncGear`、UI `parseGearType(u.type)`；
4. `stash.ts` 的 `equipFromStash/unequipToStash/swapGearBetweenUnits/sellStashItem` 保留，内部改走 `items.ts`；
5. 许可/押运封条 = `gear` 物品（`permit:兵种` 仍是一个 id，只是现在有 `ItemDef` 生成器）；
6. **验收**：`test:rogue` 全绿；`smoke-dom` 的 `~R1#g:` 断言改掉。

### I. 界面（2026-12-21 定稿：侧栏页签）

**用户新想法**：像上帝模式一样，把背包和装备做成**侧栏独立页签**，一个页面别塞太多东西。
**2026-12-21 用户拍板三点**：① 修真丹药列表、装甲块两个专用面板**收进背包页**（不再各自画）；② 上帝模式「物品增删」**保持单独页签**；③ 切换选中单位时页签**默认回「详情」**。

- 侧栏顶部页签（仿 `god-tabs`）：选中单位时出现 **「详情」（默认）｜「背包 / 装备」** 两页。
  - 「详情」= 原来的单位头 + 属性卡 + 技能 + 动作按钮 + 进阶操作，去掉 `raidSlots`（远征 3 格条）与 `itemPackBlock`（背包区）两块整体搬走；修真丹药面板、装甲块也整体删掉。
  - 「背包 / 装备」= 物品一页全包：按槽位分组的背包（装备类照远征 3 格 UI：品质色+效果字+空位+丢弃/放下；非装备照修真丹药列表 UI：名字+剩余+使用按钮+灰掉原因+放下）；**脚下物品**（拾取）；抬头一行（编号·Lv·携带 x/3，原远征条那行）。
  - 生效方式标出：「生效中 / 未生效」（`passive` 恒生效；`active` 未点前是未生效）。
- 面板数据来源：`bagOf(s, u)` + `itemsOf(u)`，不再 `parseGearType(u.type)`。
- 棋子上的小标仍不做（进度表 ④）。
- 验收：`test:ui` 绿且通过数不低于 488；选中带装备/丹药/模块的单位 → 详情页无背包块，背包页按类型分组、能使用/启用/放下/丢弃/拾取；切单位/取消选择时页签复位；修真丹药、装甲模块都只在背包页出现一份。

### J. 规则书 + 联机裁剪 + 关卡白名单

（上帝模式塞物品已并入 E 步）
- 规则书：`build-manual.ts` 仿 §"装甲模块表"（`:3253` 附近）从 `EXPANSIONS[].items` 生成表格；
- 联机：`fog.ts:192` 的 `redactUnit` 循环后加"逐件按 visible 裁 `Unit.items`"；
- `DeployUnit.items?`：`level.ts` 的 `normUnits` + `validateLevel` 返回对象；`level-deployment.ts` 的 `makeDeployedUnit` 写进 `Unit.items`。

### K. 收容包验收物品 + `ci`

- `src/core/containment/proving-item.ts`：「验收探针（测试物品）」（`slot:'gear'`、`active`、`visible:'never'`、`consume:true`），挂 `CONTAINMENT.items`；
- `test-rules.ts` 两条用例走全链路：放进单位 → 生效判定 → 对手视图可见性 → 用一次 → 移除；槽满拦下。

---

## 六、验收总闸（AGENTS.md 二·五）

- 每一步都跑 `npx tsc --noEmit` + `npm run test:ui` + `npm run test:rules`，全绿才 commit；
- 动 `src/core/` → 停下交人实机看；
- 动门禁的其它闸（依改动）：`npm run test:rogue`（H 步）、`npm run manual`（J 步，产物同一次提交）、`npm run lint:boards`；
- 最后 `npm run ci` 一轮退出码 0；
- 自己的分支照常 push，**不 push 到 main、不在 main 上做**。

## 七、未定项（都已按括号里的选择落地）

1. **藏书放哪种槽** → `book`（藏书）槽；识海 `sea` 留给法器。
2. **法器进出识海时"状态"存哪** → 落成单位放出来/收回去（场上是单位、放出来按 `unitForm` 生成，血量/冷却跟着走），没有另开 `ItemInstance.state`。
3. **`ItemDef.mods` 的读法** → 规则层统一读 `mods`（`itemModsOf(s, u)`，面板与结算同一函数），不走 `Expansion.hooks`。
4. **许可 / 押运封条** → 已是普通 `gear` 物品（`owner:'core'`，`itemDefIn` 认 `permit:`）；钥匙保持计数、不是物品。
5. **旧回放**：`#g:` 兵种在旧回放里会变成原兵种——按仓库规矩"老回放不修"，只在 `save-migrate` 里迁移存档。

## 七·五、收尾时留下的坑（以后改这块先看）

- **`itemTable` 里带函数**（`onUse` / `useProblem`），`structuredClone(state)` 会抛 → 克隆前摘表、克隆后 `itemTableFor(...)` 重拼（`fog.playerView` / `rules.cloneState` / `cloneActionState` / `sandbox.clone` 已处理，新增克隆点别忘了）。
- **装备不再派生 `#g:` 兵种**；老存档里 `#g:` 由 `save-migrate` v18 拆成基础兵种 + `Unit.items`。`unit-variant.ts` / `angled-units.ts` 里还留着认 `#g:` 的兼容（给旧回放读，别删）。
- **同类只生效一件**（`ItemDef.group` + `rank`）；改装备数值请改物品定义的 `mods`，别再往兵种表上写。
- **`Expansion.items` 一非空，规则书那册就多一节 `pack-items`**（`build-manual.ts` 自动）；加完记得 `npm run manual` 一起提交。
- **远征 `state.picked` 是旧账**：`Unit.items` 是唯一真相，`updateActiveRaid` 只把遗留账逐条 collect 兼容；新代码别往 `picked` 里写。
- **修真「服用」按钮收进背包页**（`use:i<uid>`）；老 `use:<丹药id>` 动作仍被 `onUnitAction` 认（旧存档/回放兼容），但 `unitActions` 不再列「服用」组。
- **验收物三家**（`probe-item` / `silt-probe` / `probe-rule`）都挂在收容包里，测试在 `test-rules.ts` 的验收区，别挪到别处。

## 八、不做的（本轮别碰）

- AI 用物品（用户定：先不管）。
- 肉鸽 2.0 的藏品 / 下一战 buff / 补给（队伍级）。
- 双形态只给法器；别的物品以后要填 `unitForm` 再加。
- 钥匙变成物品（保持跨关计数）。
- 棋子上的物品挂件小标（`AngledUnitPaintOpts` 先只沿用 `modules` 那条）。
- 新关卡地图生成器里的"物品放置"（先做事件/部署能发物品，地图拖放以后再说）。
- 技能重构（`PLAN-SKILL-REFACTOR.md` 备查）、平衡调整。
