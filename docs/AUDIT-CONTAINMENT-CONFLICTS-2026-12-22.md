# 收容物之间的规则冲突排查（2026-12-22）

> 两条能力给出相反结论时，现在谁赢、走不走「信息深度」裁决。
> **已处理的只留一句话**（细节看 commit 与 `docs/PLAN-CONTAINMENT-R4-2026-12-21.md`）；没处理的在 §2。

## 0. 已处理（一句话一条）

- ✅ **献祭池即死 vs 锁血**：即死深度 1，瘦长「不死之身」1000 / 蜡像「锁血」200 更深 → 挡得住。
- ✅ **恐惧光环 / 勾魂使的强制移动**：逐格走（`forcedWalk`），每格过 `askDisplaceGate` → 孽蜥「空间抗性」挡得住；心智类改走「心灵坚壁」（见 §1）。
- ✅ **异常场**：螺旋路（深度 1000）/ 献祭池（100）不被别人改地形。
- ✅ **蜡像「锁血」**补成正式能力 `wax-ward`（200），进规则书。
- ✅ **心智扭曲裁决**：`actCtx`（发出者 / 源头）+ `diffMind` + 孽蜥「心灵坚壁」。
- ✅ **献祭池杀孽蜥**：走 `killUnit → onUnitKilled → reviveLizard`，会复活（满血翻倍）。不是冲突。
- ✅ **收割者改飞行单位**：`layer: 'air'` + `flight: true` → 献祭池吞地面单位管不到它；生成只挑**空的**献祭池格。
- ✅ **恐惧光环不豁免收容物阵营**（收容物照样被驱赶）；只有记忆修改光环豁免（不改收容物阵营，也不把普通单位改成收容物阵营）。
- ✅ **药瓶清负面 vs 状态自身深度**（R4 / C 步，2026-12-22）：万能药瓶「净化」深度 **10000** 走「状态移除前」裁决（`statusRemoveGate`）——比状态自身深度（衰朽 27、蜡化 103）深才清得掉；状态过深就清不掉（待与实机确认）。
- ✅ **法棍 101 vs 减伤**：近战（距离 ≤ 1 含同格）时攻方 `diffDamageReduce` 101 压过 `onBeforeLoseHpDepth`（力场 37）/ `absorbDamageDepth`（蜡像 100、瘦长 1000）——比 101 浅的减伤都被跳过（蜡像 100 被破、瘦长 1000 照旧、力场 37 照旧被压）。
- ✅ **法棍 101 vs 孽蜥「特异性免疫」（2026-12-26 用户定 + 已实现）**：孽蜥对来源兵种的抗性也是一种减伤，带信息深度（`lizard/hooks.ts` 的 `damageReduceDepth` 按攻击者兵种报当前深度）——**被法棍这类「不许减」打穿一次就 `bumpCounter` 深度翻倍**（`damageReduceDenied`），翻到 ≥ 攻方深度后抗性生效、法棍压不过（4 层 = 100% 减伤）。用例 `lizard.test.ts` 的 C3 两条（单次 + 逐次翻倍）。
- ✅ **生物力场 37 vs 腐烂 7（2026-12-23）**：`hurtUnit` 的「即将掉血前」段**内源损耗也问**（带 `attrition`/`sourceAbility`）；37 > 7 → 力场把腐烂每回合那 10% 也减 10（用户确认的预期，不是 bug）。
- ✅ **占据面具的两个心智扭曲**：吸引光环拉人走 `forcedWalk(..., mind:true)` 过心灵坚壁；换阵营走 `convertUnit(..., { mind:true })` 再过一次；被挡 → 原地被拉扯、不戴（「被挡路就一直被拉扯无法脱身」）。
- ✅ **D1 / D3 清理（2026-12-23）**：生物力场的 `onBeforeLoseHpDepth` 改成按 victim 判（`isCandyFieldOn` 为真才报 37）；`mergeHooks` 的 `VOID_HOOKS` 补进 `onRuleEnabled` 等一批事件钩子（多个模块都挂也逐个跑，不会被值钩子分支只留第一个）。

## 1. 「信息深度」裁决的时机

| 时机 | 钩子 | 谁比深度 | 用到它的能力 |
|---|---|---|---|
| 状态施加前 | `diffStatusEffect` | 施压方 `sourceAbility` | 雕像「状态抗性」、卵「卵壳」、孽蜥「负面状态抗性」 |
| 强制位移前 | `diffDisplace` | `sourceAbility` | 孽蜥「空间抗性」 |
| 死亡前 | `diffKill` | `killerAbility` | 瘦长「不死之身」、蜡像「锁血」 |
| 改地形前 | `terrainChange` | `sourceAbility` | 螺旋路 / 献祭池「异常场」 |
| 心智扭曲前 | `diffMind` | `sourceAbility` | 孽蜥「心灵坚壁」 |
| 状态移除前 | `statusRemoveGate` | 移除方能力深度 | 万能药瓶「净化」10000 vs 状态自身深度（27 / 103 …） |
| 攻击不能减小伤害 | `diffDamageReduce`（挂在攻方能力） | 攻方能力深度 vs 各减伤来源深度 | 法棍 101（护甲/减伤/吞伤） |
| 即将掉血前 | `onBeforeLoseHp` / `onBeforeLoseHpDepth`（扩展钩子） | 施压深度（`sourceAbility`）vs 减伤深度 | 生物力场 37；腐烂 7（**内源损耗也问**） |
| 看穿隐形（2026-12-26 加） | `seeHidden`（挂在观察者能力上；`isHiddenFrom` 里问） | 观察者能力深度 vs 隐形能力深度（`hiddenAbility` 的 `infoDepth`） | 超感知（100）vs 黑色人影「常态隐形」（77） |

判定口径（`containment/common/info-depth.ts`）：施压方更深 → 放行；抵抗方更深 → 否决；平手 → 不表态（照常）。

## 2. 还没处理的

**2026-12-23 新窗口要清的点（物品类 4 只做完后加的）**：

| 项 | 现状 | 待定 |
|---|---|---|
| 生物力场 37 减「腐烂 7」 | `onBeforeLoseHp` 现在内源损耗也问、力场不看 `attrition` → 力场减腐烂 | 用户已确认是预期；以后若要有更深内源损耗压过力场，钩子里按 `sourceAbility` 深度比 |
| 药瓶净化 vs 衰朽 27 / 蜡化 103 | `purgeDebuffsWith` 走 `statusRemoveGate`：10000 比它们深 → 能清 | 需实机确认「药瓶能把衰朽/蜡化清掉」是否符合预期 |
| 占据面具吸引光环改 `onUnitStep` | `forcedWalk` 会触发螺旋路 +1、收割者留池 | 预期副作用（同恐惧光环）；不算冲突 |
| 占据面具「死亡掉回地上」 vs `pickUpItemDrops` | 面具掉 `drops` 后会被同格单位捡进背包 → 走 `onItemAdded` 自动戴上 | 检查实机上掉回后会不会立刻被捡走并戴上（可能是预期、也可能要挡） |
| 腐烂 `noDecay` 的 `onExpire` 也被跳过 | `tickStatuses` 两处跳过 noDecay | 无过期判定（腐烂没有到期判死）；确认不要求 |
| 多个 `onTurnStart` 先后 | `containment/index.ts` 固定串联名单（含 `settleMaskOnTurnStart`、`settleCandyUpkeep`） | 隐式优先级，暂按现状 |
| 面具单兵 AI 的视野翻倍 | AI handler 里用 `def.vision * 2`（`UnitAiCtx` 没有 vision 工具） | 若将来有其它视野修正（地形等）会不一致，记一笔 |

（更早的待定项，沿用旧表）

| 项 | 现状 | 待定 |
|---|---|---|
| 多个 `onTurnStart` 的先后 | `containment/index.ts` 固定串联名单 | 隐式优先级，不是深度裁决；暂按现状 |
| `hideTerrain` 先到先得 | 仅视觉伪装 | 不算冲突 |
| 恐惧光环 / 勾魂对「已动过」的单位 | 只看 `diffMind`，不看 `moved` | 新口径下算合理，要不要接「已动过就不受」待定 |
| 记忆修改光环改阵营 vs 雕像「状态抗性」 | 改阵营不算状态（不走 `diffStatusEffect`），只走 `diffMind` | 已由心灵坚壁接住；状态抗性只管状态 |
| 孽蜥在献祭池上循环复活 | 每回合死→复活（血量翻倍） | 符合无限适应设计，但很夸张，待确认是否接受 |
| 恐惧光环 / 勾魂逐格走触发 `onUnitStep` | 螺旋路 +1、收割者留池都会生效 | B 方案预期副作用，不是冲突 |
| 「凝视」（雕像让人不能行动） | 不改 `actCtx`、不走 `diffMind` | 算不算心智扭曲待定 |
| `actCtx` 目前只有写入口 | 由 `forcedWalk` / `convertUnit` 显式设置 | 以后新加「心智类」效果记得走这条 |
