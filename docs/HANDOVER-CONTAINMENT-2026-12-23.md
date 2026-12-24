# 交接 · 收容「无兵种收容物」R4 —— 地形类 / 物品类全部做完；下一步：D 世界规则型收容物（2026-12-23 立，2026-12-24 更新）

> **⚠️ 2026-12-24 更新（新窗口从这里读）**：
> - **现在到哪了**：R4 四条形式里 **地形类 + 物品类两条已跑通**。物品类不止 4 只——2026-12-23 一天又加了 烤面包机 / 绝对排斥动力装甲 / 现实稳定锚 / 弹力球 / 资料卷（共 9 只物品型，收容物编号走到第 20 只）。
>   见 `docs/DESIGN-CONTAINMENT-BATCH2-2026-12-23.md`。
> - **本轮做完的事**：物品能力化（`ItemDef.ability` + `onEquip`/`onUnequip`/`onUse`/`canUse`，`PLAN-ITEM-ABILITY-REFACTOR-2026-12-23.md`）、
>   冲突清点 A/B/C/D（`TODO-CONTAINMENT-RULE-CONFLICTS-2026-12-23.md`）、进场「只放主体 + 各收容物落点」（`DESIGN-CONTAINMENT-BATCH2` §4）、
>   电力条 UI（按空间站供电布局挂在单位属性卡 `.unit-power`）。
> - **下一步（用户 2026-12-24 定）**：**D 世界规则型收容物** —— 进 `CONTAINMENT.subRules` 子条目；缺口与验收见
>   `docs/PLAN-CONTAINMENT-R4-2026-12-21.md` §一 D 行。下面「三、下一步」是 2026-12-23 的旧建议（冲突清点已完成），留作历史。
>
> **新窗口第一份读这个。** 进度只看 `docs/ROADMAP.md` 与 `docs/PLAN-CONTAINMENT-ITEMS-2026-12-22.md` §一；
> 冲突清点 → `docs/AUDIT-CONTAINMENT-CONFLICTS-2026-12-22.md`（**§2 是没处理的，这次专门来清它**）。
> 分支 **`Containment`**（已 push；HEAD 见下）。~~下一步不是做新收容物，是「规则冲突与信息深度裁决清点 + bug 排查」。~~（**2026-12-24 起改为下一步做 D 世界规则型收容物**；冲突清点已清完，见上面更新头。）

## 一、现在到哪了

**R4「无兵种收容物」四条形式里，地形类和物品类都完工了**（世界规则型 / 能力型还没做；先不碰）：

| 形式 | 收容物 | 状态 |
|---|---|---|
| 地形型 | 螺旋路（第 8 只）、献祭池（第 9 只，含收割者） | ✅（2026-12-21 / 22） |
| 物品型 | 万能药瓶（12）、世界上最锋利的法棍（13）、甜味空气糖（14）、**占据面具（15）** | ✅（2026-12-22 / 23，进度表 `PLAN-CONTAINMENT-ITEMS-2026-12-22.md` §一 全 ✅） |
| 世界规则型 / 能力型 | D / E 行 | ⬜ 没做（**下一步做 D 世界规则型**，E 能力型在这之后） |

**本轮提交（`Containment` 分支，自 2026-12-22 晚起）**：
`2372f13a` 甜味空气糖 + 螺旋路 7 格 + 全台地视野真因 + 收容 AI 先移动再攻击 + 孽蜥溅射新口径 ·
`fbf7fce3` 糖维护费（上帝也扣 + `candyIgnoreUpkeep` 开关）·
`de9913f5` 修真：逆天者/天人五衰/万邪不侵/灵体继承 ·
`5e0662bf` 规则书：境界表链接化 + 词条去重 + 冷却 undefined ·
`0d300150` 生物力场 n（吃糖次数，减伤 10×n）·
`94c4e207` E 步占据面具方案拍板（文档）·
`c77ace5b` **占据面具**实现（吸引光环/心智扭曲/腐烂 7 不衰减/独立席位/单兵 AI/进背包自动戴）·
`890244a8` 规则书去重保留 + 删啰嗦文案 + 上帝模式物品增删「点空地改落地物品」· 再往后是用户文案清理 + 本条整理。

## 二、这次留下的新东西（后面修 bug / 清冲突要看）

### 1. 新的「信息深度」时机（`containment/common/info-depth.ts`）

| 时机 | 钩子 | 用到它的能力 | 深度 |
|---|---|---|---|
| 状态施加前 | `diffStatusEffect` | 雕像「状态抗性」、卵「卵壳」、孽蜥「负面状态抗性」 | 各能力自己的 |
| 强制位移前 | `diffDisplace` | 孽蜥「空间抗性」 | 孽蜥深度 |
| 死亡前 | `diffKill` | 瘦长「不死之身」1000、蜡像「锁血」200 | 1000 / 200 |
| 改地形前 | `terrainChange` | 螺旋路 / 献祭池「异常场」 | 1000 / 100 |
| 心智扭曲前 | `diffMind` | 孽蜥「心灵坚壁」 | 孽蜥深度 |
| **状态移除前** | `statusRemoveGate`（药瓶清负面） | 万能药瓶「净化」10000 vs 状态自身深度（衰朽 27、蜡化 103） | 10000 |
| **攻击不能减小伤害** | `diffDamageReduce`（挂在攻方能力上） | 法棍 101；被 `onBeforeLoseHpDepth` / `absorbDamageDepth` 的减伤深度比 | 101 |
| **即将掉血前减伤**（`onBeforeLoseHp`/`onBeforeLoseHpDepth`） | 扩展钩子（不是能力钩子） | 生物力场 37（**2026-12-23 起内源损耗也问**） | 37 |

口诀（`info-depth.ts`）：施压方更深 → 放行；抵抗方更深 → 否决；平手 → 不表态（照常）。

### 2. 核心层这轮加的口子

- **物品层**：`ItemDef.traits?`、`slot:'anomaly'`（不占槽，`slotCapsOf` 给 Infinity）、`abilitiesOf` 并入物品授予能力、`ItemDef.grantsAbility`。
- **状态系统**：`StatusDef.noDecay`（不随回合递减；腐烂用）、`StatusDef.onExpire`（1→0 前问，`'doom'` 判死；天人五衰用）。
- **扣血**：`hurtUnit` 的 `onBeforeLoseHp` 段不再 `if (!opts.attrition)` 跳过——**内源损耗也问**（带 `attrition`/`sourceAbility` 上下文）；`AbilityApi.hurt` opts 加 `sourceAbility`。
- **物品进背包**：`items.addItem` 末尾 → `containment/common/item-added-hook.ts`（零依赖注入）→ 收容包 `onMaskItemAdded`（占据面具进背包自动戴）。
- **强制移动**：`forcedWalk`（逐格、过 `canStand`/`askDisplaceGate`/`onUnitStep`/`notifyDisplaced`，`mind:true` 过 `askMindGate` 并写 `actCtx`）；`convertUnit(..., {mind:true, sourceAbility})` 过心灵坚壁。
- **单兵 AI**：`Unit.custom.unitAiProfile` + `unitAiAutonomy` 覆盖兵种；`registerUnitAiProfile`；收容物 AI 已全部改「先移动再攻击」（收割者除外）。
- **席位**：收容物各自独立席位（`@<type>` 或 `seat.key`/`seatKey`，`seat.custom['containment:seat']=true`，`isContainmentSeat`）。
- **放置**：`placement.ts` 物品型外部进场落点（药瓶城市附近；法棍/糖/面具随机陆地格）。
- **上帝模式**：物品增删点空地 = 改 `state.drops` 的落地物品（`god-drop-item` / `god-item-remove-drop`），点单位仍是塞背包。

### 3. 每只物品型收容物的入口文件

| 收容物 | 文件夹 | 要点 |
|---|---|---|
| 万能药瓶 | `containment/potion/` | `usePotion` = `purgeDebuffsWith(u, Infinity, …)` + 回满；不占行动 |
| 法棍 | `containment/baguette/` | 能力 101 + `diffDamageReduce`；近战「所有减小伤害的修正都跳过」 |
| 甜味空气糖 | `containment/candy/` | 生物力场 37（五项 ×2 + 踏空 + 减 10×n）、维护费 50、`candyIgnoreUpkeep` 测试开关、`onBeforeLoseHp` 也拦内源损耗 |
| 占据面具 | `containment/mask/` | 吸引光环（`onTurnStart` 扫 `drops`）、`putOnMask`（心智扭曲换阵营 + 腐烂立即结算）、腐烂 `possession-mask-rot`（noDecay、深度 7、无视护甲）、单兵 AI 追视野内血量最少、进背包自动戴、死亡掉回死者格 |

## 三、**下一步（新窗口）**：规则冲突与信息深度裁决清点 + bug 排查

用户 2026-12-23 定：四件物品都做完了，但**没有清点规则冲突和信息深度裁决，也没做 bug 排查**——新窗口干这个，不是继续加新收容物。

建议入手顺序（详表见 `AUDIT-CONTAINMENT-CONFLICTS-2026-12-22.md` §2「还没处理的」）：

1. **把 4 件新物品的规则放进冲突表**（旧表只写到地形类）：生物力场 37 与腐烂 7 / 法棍 101 / 状态移除 10000 / 锁血 100·1000 的深度对；药瓶的「清所有负面」 vs 深度 27/103 的状态；糖的减伤对 `attrition`（力场 37>腐烂 7 → 力场会减腐烂掉血，是用户确认过的预期）；面具的 `diffMind`（心灵坚壁 vs 吸引/换阵营）与 `action`（`forcedWalk` 走 `onUnitStep` 会触发螺旋路/割喉者留池——预期副作用）。
2. **已知待确认的冲突项**（旧 §2 里还挂着的）：多个 `onTurnStart` 的先后次序（`containment/index.ts` 固定串联，隐式优先级）；「凝视」不改 `actCtx` 不算心智扭曲；恐惧光环/勾魂对已动过单位；孽蜥在献祭池循环复活。
3. **bug 排查**（实机优先，按用户「测试绿不等于没问题」）：
   - 占据面具：吸引光环把人拉过去后 `moved/acted` 状态、站着被占的格、`unitAiProfile` 与 `unitAiAutonomy`、死亡掉回地上后 `pickUpItemDrops` 会不会被别人捡走、腐烂在「回合开始 onTurnStart 与 tickStatuses 的先后」下的当回合结算是否重复；
   - 甜味空气糖：维护费结算时机、`activeTurn` 标记与 `seatTurn`、踏空技能；
   - 甜味空气糖/面具/法棍 与 收容包 onTurnStart 显式串联的**重复调用**风险（`CANDY_MODULE.hooks` 不含 onTurnStart，`MASK_MODULE_HOOKS` 也不含）；
   - `tickStatuses` 的 `noDecay` 是否影响其它状态（`onExpire` 也被 skip）；`SweepDead` 顺序。
4. **文档收尾**：清完冲突后把结果写回 `AUDIT-CONTAINMENT-CONFLICTS-2026-12-22.md`（已处理一句话 / 未处理）；`PLAN-CONTAINMENT-ITEMS-2026-12-22.md` F 步（规则书+测试收尾、`npm run ci` 一轮）还没勾。

## 四、别踩的坑（这轮踩过的）

- `applyAction` 返回的是**新 state**（`r.state`），不是原地改——测试里要换用 `r.state`。
- `containment/index.ts` 的 `CONTAINMENT_MODULES` 是 `let` 数组，测试可临时 push/pop；规则/能力/单兵 AI/物品由 `assembleContainment` 统一拼；`hooks`、`statuses`、`manualNotes` 仍手写。
- `mergeHooks` 只合函数字段，**数值伴随字段**（`absorbDamageDepth`/`onBeforeLoseHpDepth`）要专门处理（取最大）；`unitHeightAdjust` 要「base + Σdelta」相加。
- 收容包不能 import `rules.ts` / `unit-ai.ts`（成环红线）：需要 rules 的能力走 `containment/common/*-hook.ts` 零依赖注入口。
- `StatusDef.noDecay` 改的是 `tickStatuses` 的递减循环 + `onExpire` 两处都跳过。
- `hurtUnit` 的 `onBeforeLoseHp` 段现在**内源损耗也问**了：写减伤钩子时注意 `attrition` 标志（生物力场照减 = 深度规则预期）。
- 规则书：`npm run manual` 产物要和代码同一提交；去重逻辑（`skillTerm`/`idRedirect`/`termTable` 同类去重/`near` 合并/境界表链接化）已恢复并保留。
- 测试只盯规则不钉数值/文案；`test:rules` 1780 项、`test:ui` 506 项当前全绿；`tsc` 绿（`build-manual.ts` 两个旧 unused 已随用户删文案清掉）。
- 测试跑法：`npm run test:rules`（~1800 项）；`npm run test:ui`；单跑：`node --experimental-strip-types scripts/tests/packs/<x>.test.ts`。
