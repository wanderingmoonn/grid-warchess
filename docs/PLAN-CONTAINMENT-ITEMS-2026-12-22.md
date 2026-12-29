# 收容物 · 物品型（C 步）方案：四件收容物物品（2026-12-22 定）

> **进度只看第一节的进度表**；每做完一步就改它。
> 这份写「做什么、为什么、验收什么」；口径依据见 §2 的拍板记录。
> 上一段：`docs/PLAN-CONTAINMENT-R4-2026-12-21.md`（地形线 A/B/B2 已完成）；
> **2026-12-23：A~E 全 ✅（四件物品做完）；下一步不是再做收容物，是冲突清点 + bug 排查 → `docs/HANDOVER-CONTAINMENT-2026-12-23.md`**；
> 冲突规则：`docs/AUDIT-CONTAINMENT-CONFLICTS-2026-12-22.md`；
> 交接：`docs/HANDOVER-CONTAINMENT-2026-12-22.md`。

---

## 一、进度表

**总目标**：让「物品型收容物」这条路跑通——四件真的收容物物品，从易到难
（万能药瓶 → 法棍 → 甜味空气糖 → 占据面具），同时补齐物品层缺的那些口子。

| 步骤 | 要做什么 / 处理什么问题 | 如何验收 | 状态 |
|---|---|---|---|
| **0. 方案定稿** | 四件物品的规则、信息深度（法棍 101 / 生物力场 37 / 腐烂 7）、不占槽、多形态归并、新裁决时机（「扣血前」）定下来 | 用户确认 §2 的拍板 | ✅ 完成（2026-12-22，见 §2） |
| **A. 物品层地基** | ① **`ItemDef` 补 `traits` 沙盒**（和 `UnitTypeDef`/`TerrainDef` 同一个写法；`containment/index.ts` 里那句强转读 `traits` 换成正常读）；② **不占槽位**：一个「不计容量」的槽（`slot:'anomaly'` 或等价）——`canAddItem` 认它永远放得进，`SLOT_NAMES` 给中文名，背包/规则书自动分组；③ **「物品授予能力」接通**：`abilitiesOf`（`rules.ts:378`）并入 `grantedAbilitiesOf` —— 生效中的物品 `grantsAbility` 进单位能力表，挂钩子/查询全认得（补之前只有 `extraAbilities`/`tempAbilities` 能被看见） | `test:rules`：物品不占槽放得进背包、槽满也能捡；写 `grantsAbility` 的物品在背包且生效时，单位真的拥有那条能力（`hasAbilityIn`/钩子被调用），拿掉物品就没了；`ItemDef.traits['containment:anomaly']` 能被未进场候选按形态归并；`tsc` 绿 | ✅ **完成**（2026-12-22；① `types.ts` `ItemDef.traits?`、`containment/index.ts:352` 去掉强转、`CONTAINMENT_MODULES` 改成导出 `let` 数组以便测试临时挂假模块；② `items.ts` 新 `SLOT_ANOMALY = 'anomaly'`、`SLOT_NAMES.anomaly = '收容物'`、`slotCapsOf` 给它 `Infinity`、`canAddItem` 遇 `Infinity` 直接放行；`panel.ts` 槽位角标「异」+ 无限容量不印 `n / Infinity`；`build-manual.ts` `MANUAL_SLOT_NAMES.anomaly = '收容物'`；③ `rules.ts` `abilitiesOf` 并入 `grantedAbilitiesOf`，另把 5 处直接读 `extraAbilities` 的地方（`canBeHealed` / `hasAbilityId` / `isImmuneToStatus` / `isArmed` / `computeDamage` 的 armor+dammage 钩子表）改走 `abilitiesOf`。新增 4 条规则用例（不占槽 / traits 归并 / 授予能力生效 / 授予能力走主查询）；`itemModEntriesOf` 的「同类只生效一件」只作用 `mods`，不碰授予能力。tsc 绿、`test:rules` 1717+9、`test:ui` 504+10+12、`lint:boards` 绿） | ✅ **完成**（2026-12-22） |
| **B. 万能药瓶（第 12 只，最简单）** | 物品 `slot:'anomaly'`、`activate:'active'`、**不写 `consume`**（无限次）、`onUse`：清除全部 `polarity==='debuff'` 状态 + 回满（按 `maxHpOf`）；`useProblem`：没负面状态且已满血时给一句「现在用不上」；`onUse` 返回 `null` 时 `useItemAction` 不扣行动（已由现有约定）；`visible` 由作者定（默认 `always`）；`traits` 可写 anomaly（单形态，不写也归并成自己） | 开了收容包：物品在本局物品表；用一次清掉负面状态并回满血；无限次可用；无状态满血时不能用；规则书列出；存档往返 | ✅ **完成**（2026-12-22；新 `src/core/containment/potion/`（`data.ts` 物品定义 `omnipotent-potion`、`effect.ts` `usePotion` = `purgeDebuffs(u, Infinity)` + 回满、`index.ts` `POTION_MODULE` 挂进 `CONTAINMENT_MODULES`）；`manualNotes` 补「## 万能药瓶」；新 `scripts/tests/packs/potion.test.ts` 6 项（本局表+不占槽、清负面回满不消耗、重复使用、满血无状态被拦、中性状态不清、traits 归并键）；**顺手修** wax/eel 测试里 3 处 `structuredClone(state)`（`itemTable` 现在带 `useProblem`/`onUse` 函数，克隆会抛）改走 `cloneState`；规则书已重生（收容册多「3. 物品表」一节 + 万能药瓶说明）。tsc 绿、`test:rules` 1723+9、`test:ui` 504+10+12、`lint:boards` 绿） | ✅ **完成**（2026-12-22） |
| **C. 法棍（第 13 只，新裁决时机）** | 物品 `slot:'anomaly'`、`passive` + `grantsAbility` 挂一条能力（深度 **101**）。**新时机：「攻击不能减小伤害」**——攻击距离 `≤ 1`（含同格）时，这一击里**所有能让伤害变小的修正都不生效**：护甲（`computeDamage` 里 `ctx.damage - ctx.armor`）、`damage` 阶段的减伤（`damageTakenMul` 等）、`absorbDamage` 扣减。怎么做：攻击开始记一个原始值；任何一处要缩小伤害时，先比「攻击方这条能力的深度」和「该修正来源的深度」（护甲无深度 = 0）——攻击方更深就跳过缩小 | `test:rules`：相邻攻击（含同格）时，目标带护甲/减伤/锁血全吞都打不出减免；距离 > 1 时照常被减免（不生效）；深度比 101 深的减免仍有效；开了收容包才有，关包行为不变 | ✅ 完成（2026-12-22） |
| **D. 甜味空气糖（第 14 只，能力 + 开关 + 技能）** | 物品 `slot:'anomaly'`、`consume:true`；`onUse`：给使用者挂「生物力场」能力（深度 **37**）；**消耗时在别的随机空地再放一件**（`state.drops` 加 `item:<id>`，确定性随机挑落点，不放回原处）。**生物力场**：射程翻倍、视野 +2、移动 +1、攻击次数翻倍、护甲翻倍、**「即将掉血前减 10 点」**（新的统一扣血前时机，和法棍/腐烂按深度比；减到 0 为止）、**技能「踏空」**（仿御空 `sky-step.ts`：切换空中/地面，走 `registerSkill`，不要求修士身份）；**维护费**：每回合开始从所属阵营金库扣 50 金币，扣不起 → 本回合能力全部钩子失效（按回合标记） | `test:rules`：使用后获得能力、物品消失；射程/视野/移动/攻击次数/护甲按规则生效；被攻击时掉血量少 10；扣不起维护费的那一回合效果全失效，下回合又能扣时恢复；踏空能在空/地间切换；使用后别处地上出现同一件；信息深度 37 vs 法棍 101 时法棍赢 | ✅ 完成（2026-12-22；`containment/candy/`：`data.ts` 物品 `sweet-air-candy`（不占槽/消耗）、`abilities.ts` 能力 `air-candy-biofield`（深度 37，`skills` 挂踏空）、`sky-step.ts` 踏空技能 `registerSkill`（仿御空，不要求修士——注意技能**不能**用 `effect:'sky-step'` 否则会借到御空那段实现被拒）、`hooks.ts`（维护费 settleCandyUpkeep / modifyRange·Vision·Move·Attacks·Armor 各 ×2 / onBeforeLoseHp 减 10 + 深度 37）、`effect.ts`（onUse 挂能力 + 别处空地再放一颗 + 当回合结算一次维护费；pickCandyDropSpot）；核心：`ExpansionHooks.onBeforeLoseHp/onBeforeLoseHpDepth`（hurtUnit 在 absorb 之后、debitHealth 之前问，攻方不许减小深度 > 本减伤深度则跳过——法棍 101 压过 37）、`AbilityDef.skills` + `skillsOfUnit`（rules.ts）/panel/main 的 skillsOf 并入能力授予技能（注入 `common/skill-grant-hook.ts`）；placement.ts 糖进场=随机陆地格；新 `scripts/tests/packs/candy.test.ts` 9 项全过；tsc 绿；规则书已重生） |
| **E. 占据面具（第 15 只，最复杂）** | 物品 `slot:'anomaly'`，地上时是**吸引光环（半径 2）**：每个回合开始扫 `state.drops` 里的 `item:possession-mask`，光环内单位被**强制靠近**（`forcedWalk`，**心智扭曲** `mind:true` 过心灵坚壁）+ 戴上面具（drop 消失、不变单位背包、换成面具独立席位 `@possession-mask`，`convertUnit` 也走心智扭曲）→ 控制期间：`canCommand` 封掉移动/攻击/攻城/技能/建造/用设备；**单兵 AI 接管**（`Unit.custom.unitAiProfile='possession-mask'` + `unitAiAutonomy=1`）：视野翻倍（`modifyVision` 钩子）、追视野内血量最少的敌人；**腐烂状态**（深度 **7**，固定 10% 最大生命、无视护甲、**不衰减**——状态系统新增 `noDecay` 标志，维持 1 层）；戴面具者死亡 → 面具掉回地上并能再次触发（**不防连锁**，周围单位死完自然停） | `test:rules`：地上时 2 格内单位被拉近并戴上面具、换阵营（换阵营过心智检测）；戴面具的单位不能下指令、由 AI 驱动追最弱者；每回合开始掉 10% 最大生命（无视护甲）；死亡后物品回到地上并再次生效；深度 7 能被比 7 深的减伤挡住（`onBeforeLoseHp` 裁决）；心灵坚壁挡住 → 站在原地不脱身 | ✅ 完成（2026-12-23；新 `src/core/containment/mask/`（data/abilities/ai/rot/aura/seat/auto/index + 抓钩 item-added-hook）：状态系统 `StatusDef.noDecay` + tickStatuses 跳过、`hurtUnit` 的 onBeforeLoseHp 放开内源损耗（带 sourceAbility/attrition）、`items.addItem` 末尾通知 → 进背包自动戴上面具、`placement` 随机陆地格；新 `scripts/tests/packs/mask.test.ts` 12 项；规则书重生加「## 占据面具」；test:rules 1780 项全过） |
| **F. 规则书 + 测试收尾** | 规则书 `manualNotes` 补四件的机制说明（`containment/index.ts`，和 `npm run manual` 一起提交）；测试按「守规则不钉数值」写；更新 `docs/PLAN-CONTAINMENT-R4-2026-12-21.md` §一 C 行与 `docs/ROADMAP.md` 收容行 | `npm run ci` 一轮 exit 0；`grep` 不到旧探针被这几件替代 | ✅ 完成（2026-12-23：四件已做完、manualNotes/规则书/测试都在；冲突清点见 `TODO-CONTAINMENT-RULE-CONFLICTS-2026-12-23.md`；物品能力化见 `PLAN-ITEM-ABILITY-REFACTOR-2026-12-23.md`） |

> 步序说明：A 是四件共用的地基；B→E 一件一只做，每件做完停下交作者实机看（`AGENTS.md` 二·五）；F 收尾。
> 一只收容物 = 一个文件夹 `src/core/containment/<名字>/`，`CONTAINMENT_MODULES` 加一项（`items` 由 `assembleContainment` 拼）。

---

## 二、拍板记录（用户 2026-12-22 定，别再反着改）

1. **多形态归并**：物品也走 `traits['containment:anomaly']`——**给 `ItemDef` 补可选的 `traits` 沙盒**（和兵种/地形同一个写法）。
2. **不占槽位**：四件收容物物品都**不占用现有槽位（不挤 `gear` 的 3 格）**；走一个「不计容量」的槽（见 §三 A）。
3. **掉地上就正常能被看见**：不要隐身物品（`visible` 由作者按件定，但掉地上的物品按现有落物规则显示）。
4. **法棍**：装备（`passive` + `grantsAbility`）后，**近战攻击（攻击距离 ≤ 1，含同格）「完全无视所有减伤」**——含义是**任何伤害修正都不能让伤害变小**，**包括护甲**；深度 **101**。
5. **空气糖维护费**：**每回合开始**从**它所属阵营的金库**扣 **50 金币**；扣不起 → 这条能力**本回合标记为失效**（下回合重新算）。
6. **生物力场深度 37**、**腐烂深度 7**、**法棍深度 101**——深度大的否决深度小的（同一套「信息深度」比较）。
7. **减伤裁决时机**：力场的「受到伤害时减少 10 点」是在**任何一次即将掉血前**检定一次——把这次要扣的血减 10（不足则减到 0，**负数为 0**）；它和法棍的「不能减少」冲突时**按信息深度比较**。
8. **腐烂**：每回合获得 1 层 = **剩余回合数**；每回合初损失 **10% 最大生命（固定，不随层数增大）**、**无视护甲**。
9. **法棍的「≤ 1」不排除同格**。
10. **物品型收容物的「从外部进场（螺旋路放出）落点」**：万能药瓶 → **某个城市附近的陆地格**，不一定是空地（物品只是 `state.drops` 里的坐标）。落在城占地的外扩 1 圈内（含城格本身）。
11. **万能药瓶使用不占行动**（2026-12-22 用户追加）：用完之后单位还能动、还能打。物品层加了 `ItemDef.noActionCost?: boolean`。
12. **品质（普通/精良/稀有/史诗/传说）只有远征装备（装备/许可/封条）才有**；其它物品无品质，面板不该把它们兜底成「普通」。
13. **视线遮挡（2026-12-22 用户实机发现）**：只有**比观察者站的地方更高的**地形才挡；站在台地上时周围同层的台地不该挡。修法：视线遮挡要传「观察者自己的高度修正」进 `terrainBlocksSight`（不只地形高度）。
14. **「状态移除前」的信息深度**（2026-12-22 用户定）：万能药瓶的「清负面」= **10000**；收容物挂给别人的状态自己也带信息深度：**衰朽 `decay` = 27**、**蜡化 `waxing` = 103**（写在 `StatusDef.traits['containment:infoDepth']`）。比的是「移除方能力的深度」对「状态自己的深度」：移除方更深才清得掉。
15. **瘦长鬼影的锁血 = 1000**（原来就有的常量 `SLENDER_LOCK_DEPTH`）；增殖蜡像的锁血深度 = **0**（没定）。两者都通过 `ExpansionHooks.absorbDamageDepth` 暴露给「攻击不能减小伤害」裁决。
16. **法棍落地的细节**（2026-12-22 实现时定）：
17. **蜡像锁血深度 = 100**（2026-12-22 用户）：比法棍 101 浅 → 法棍能破；瘦长鬼影的锁血 1000 照旧压过法棍。`absorbDamageDepth` 改成**按 victim 报深度**的函数（不是包级一个数）：`(c) => c.victim.type === WAX ? 100 : 0`（瘦长同理），`merge-hooks` 合并时取最大（不会出现「瘦长 1000 把蜡像 100 盖掉」）。
18. **法棍进场落点 = 随机一个陆地格**（2026-12-22 用户）：不像药瓶挑城市附近；`pickItemPlacement` 认 `sharpest-baguette` → 任意非水陆地格 → 兜底 `pickFallback`。
19. **雕像「掠过」**（2026-12-22 用户）：「只是不能站在这些地方，还是能掠过这些地方的」。新 flag `leapTerrain`（`AbilityHooks` / `FlagName` / `hasFlag` / `StatusDef.grantsFlags` 同步加）：`terrainWalkable` 放行所有地形（能路过），但 `tileStandsOk` 中 `terrainBlockedForStand` 拦掉原本不可通行地形（水面/深水/山…）的**落脚**。雕像能力 `statue-leap`。
   注意：蜘蛛骑士的「跳跃」= 奇想 `leap`（`crossesWater`）**能过也能停**；`leapTerrain` 是「能过不能停」，给雕像用。
20. **海鳗**（2026-12-22 用户）：休眠间隔上下限翻倍（20~40 轮，原 10~20）；**苏醒捕猎击杀超过 3 个就回休眠** —— `onUnitKilled` 里凶手是海鳗就扣 `eel:forageQuota`（原代码只读不扣），到 0 就重排 `eel:forageRound`。
21. **视线遮挡**（2026-12-22 用户再次反馈"全台地视野只有一圈"）：核对后 16×16 全台地 = 61 格、12×12 贴边 = 32 格（等于圆被地图边界裁后的数量），并非遮挡；`visibleTilesOn` / `canSeeTileOn` 都传 obsDelta。
22. **全台地视野只剩一圈 · 真因修复**（2026-12-22 用户 32×32 实机）：`mergeHooks` 把 `unitHeightAdjust`（返回「修正量」的钩子）当「返回新 base」串联；螺旋路是唯一挂它的模块、返回 0 → 单位高度被顶成 0（不是地形高度）→ `obsDelta = -1` → 同层台地自己挡住视线（视野 41 格只剩 9 格）。修：`mergeHooks` 对 `unitHeightAdjust` 走「base + Σdelta」相加（单模块也走这条，不能走快速路径）。新增视线回归用例「全图台地 → 视野是完整曼哈顿圆」。
23. **不灭孽蜥·无限适应第 8 条改口径**（2026-12-22 用户）：从「射程内可攻击单位数 ≥ ceil(射程面积/4) → 溅射 +1」改成「**视野内可攻击目标数量 > n² → 溅射半径增加到 n**」（n = 当前溅射半径 + 1；排除自己 / 建筑 / 同队）。新函数 `splashUpgradeN` / `onSplashCountReached(u, inVisionTargets)`，`hooks.onTurnStart` 数的是**视野内**不是射程内。
24. **收容物单兵 AI：先移动再攻击**（2026-12-22 用户；收割者除外）：孽蜥 / 瘦长鬼影 / 恐怖老人 / 鸡人 / 雕像 / 增殖蜡像 / 巨型海鳗 都已能原地打时**先挪一步**到「离目标更近且走一步能打到」的落点（MOVE 在前、ATTACK 在后，同一序列）；没有更近的能打落点（被夹住 / 已贴脸）才原地打——**只许靠近不许横跳**（横挪会两点来回横跳、永远打不到）。砸城同样先找能砸的落点。收割者保持「够得着就打」不动。
    - 「完全无视所有减伤」= 只认「会让伤害变小的」修正：护甲（`computeDamage` 里 `ctx.damage - ctx.armor`）、`damage` 阶段的减伤（`damageTakenMul` 等）、`absorbDamage` 扣减——这三处只要这一刀被判「不许减」，就保持原值（负数归 0）；
    - 只对**近战**生效：攻击距离 `≤ 1`（**含同格**，用户明确不排除）；
    - 裁决入口 `damageReduceGateInner`（`rules.ts`）：问**攻方**身上 `diffDamageReduce` 钩子，比较「攻方能力深度」对「这条减伤修正的深度」（护甲 = 0）；`absorbDamage` 那条用 `ExpansionHooks.absorbDamageDepth`（合并见 `merge-hooks.ts` 的伴随深度表）；
    - 攻方能力的钩子写法：`diffDamageReduce: makeDamageReduceGate(自己深度)`（`common/info-depth.ts`）；
25. **螺旋路触发步数 10 → 7**（2026-12-22 用户）：`SPIRAL_TRIGGER_STEPS = 7`（走满 7 格放出未进场收容物 + 相邻随机一格变螺旋路 + 计数清 0）。文案（地形 note / 能力 summary / 规则书）已同步成读常量/7。
26. **甜味空气糖 · 实现口径**（2026-12-22 用户 + 实现时定的细节）：
    - 物品 `sweet-air-candy`（`slot:'anomaly'` 不占槽、`activate:'active'`、`consume:true`、`visible:'always'`）；`onUse`：把「生物力场」写进 `u.extraAbilities`（永久，直到没交维护费）+ 别处随机空地再放一颗（`state.drops` `item:sweet-air-candy`，`pickCandyDropSpot`：同图可通行陆地、无单位/无掉落、不是自己脚下，`hashPick` 确定性）+ **当回合立刻做一次维护费结算**（扣得起本回合生效、扣不起本回合失效）。
    - **生物力场** `air-candy-biofield`（`infoDepth:37`）：射程/视野/移动力/攻击次数/护甲**翻倍**（扩展级 `modifyRange/modifyVision/modifyMove/modifyAttacks/modifyArmor` 各 ×2，只对「本回合有效」的单位）；「受到伤害时减少 10 点」走**新时机「即将掉血前」**（`ExpansionHooks.onBeforeLoseHp` / `onBeforeLoseHpDepth`）：`hurtUnit` 在 absorb 之后、`debitHealth` 之前问，只对非损耗伤害；每条减伤先过 `damageReduceGateInner(kind:'damage', reduceDepth=本减伤深度)`：攻方近战「不许减小」深度 > 本减伤深度则整条跳过（法棍 101 压过 37）；不足 10 减到 0。
    - **维护费**：每回合开始（`CONTAINMENT.hooks.onTurnStart` 显式串的 `settleCandyUpkeep`）从单位 owner 那一席金库扣 50 金；扣得起记 `custom['air-candy:activeTurn'] = seatTurn[owner]`（本回合有效），扣不起清掉（失效）；`custom['air-candy:paidTurn']` 防同一回合重复扣（测试里手动调 onTurnStart 也不会扣两次）。`CANDY_MODULE.hooks` **不含 onTurnStart**（避免和显式串联重复）。
    - **踏空** `air-candy-sky-step`：`registerSkill` 自注册、仿御空（`layer='air'`/删、耗 1 移动力、每回合一次）但**不要求修士/境界**；技能定义挂在能力 `AbilityDef.skills`（新字段），由 `rules.skillsOfUnit` / panel / main 的 `skillsOf` 并入（注入 `common/skill-grant-hook.ts`，避免 query 直连 ability-registry 成环）。**踩坑**：`SkillDef.effect` 不能写 `'sky-step'`——那会借到修真「御空」的结算实现（`implOf` 二级回退读 effect），被「只有修士才能御空」拒；必须 `effect: AIR_CANDY_SKY_STEP`（= id）。
    - 外部进场（螺旋路放出）：`pickItemPlacement` 认 `sweet-air-candy` → 随机陆地格（和法棍同口径）。

27. **占据面具 · 拍板口径**（2026-12-23 用户定 + 实现检查单）：
    - **不防连锁**：戴面具者死了面具掉回地上、下一回合/当场可以再拉人，周围单位死光了自然停。
    - **独立收容物席位、换 owner**：面具自己的席位（`@possession-mask`，`seat.custom['containment:seat']=true`，`controller: {kind:'ai'}`，`priority` 默认最低，和其他收容物一样）；被戴上后 `u.owner = 面具席`。**没有兵种**，席位靠「有兵」`canTakeTurn` 进轮转——戴上才会有兵。
    - **吸引光环 = 恐惧光环的反面**，每回合开始扫 `state.drops` 里的 `item:possession-mask`（和恐惧光环一样挂在 `CONTAINMENT.hooks.onTurnStart` 里显式串）。半径 2 内的单位逐个被**强制靠近**到面具所在格 / 相邻格（`forcedWalk` 走现成组件，过 `askDisplaceGate`），到达后戴面具。
    - **戴面具与换阵营都是心智扭曲**：`forcedWalk(..., mind:true)` 先过 `askMindGate`（心灵坚壁）；换阵营的 `convertUnit(..., { mind:true, sourceAbility })` 也过。被挡路就**一直拉扯、无法脱身**（每回合光环都试一次；心智被挡 → 原地不动）。理论上不会出现「走过来了但没换阵营」的中间态（一步走完即换）。
    - **腐烂不衰减**：状态系统新增「不衰减」标志（`StatusDef` 上如 `noDecay?: boolean`，`tickStatuses` 递减循环跳过它；到达 0 才删，供以后无限层数状态用）。腐烂**始终 1 层**，不每回合 +1——因为 `onTurnStart` 的 `c.hurt(...)` 调的是 `hurtUnit` 的 `attrition` 路径，走扣血前深度裁决。
    - **腐烂也过深度裁决**：`hurtUnit` 的 `onBeforeLoseHp` 段原来写死 `if (!opts.attrition)`，内源损耗直接跳过——要让腐烂（深度 7）被比 7 深的减伤挡，得把这段改成「内源损耗也问，但只问带自己深度 7 的、不含生物力场 37」的语义（实现时二选一：让 `onBeforeLoseHp` 带 `attrition` 标志，各钩子自己决定；或腐烂单独走一个带深度的扣血入口）。**注意**：生物力场 37 > 腐烂 7，所以戴面具/吃糖时腐烂会被力场减伤挡（这是深度规则的预期结果）。
    - **视野翻倍 = `modifyVision` 钩子**（扩展级：`{state, player, unit, base} => base * 2`，只对戴面具者——认 `unit.custom` 标记或 `unit.owner === 面具席`）。
    - **腐烂状态**：深度 7（`traits['containment:infoDepth']=7`）、`tier` 按现有收容物状态、每回合掉 `ceil(maxHp*0.1)` 最大生命、**无视护甲**（走 `c.hurt` 不走 `hurtPhysical`）、不衰减。
    - **戴面具者的指令**：单独席位后玩家本来就不能指挥；`canCommand` 钩子作兜底（若该席被人类控制）。单兵 AI 用 `registerUnitAiProfile` + `custom.unitAiProfile='possession-mask'` + `unitAiAutonomy=1`，handler 追视野内**血量最少**的敌人（和 `sacrifice-pool/ai.ts` 追最近不同）。
    - **掉落/拾取**：面具不能经现有 `pickUpItemDrops` 被普通单位捡进背包（`pickUpItemDrops` 对同格 `item:` 物会收走，`slot:'anomaly'` 不占槽放行）——要在拾取入口挡掉这颗（或 `ItemDef` 加不可拾取标记），否则单位站上去就「捡走」面具而不会戴上。

---

## 三、架构：每件落在哪、要补什么

| 件 | 现有可用的 | 要补的 |
|---|---|---|
| **A 地基** | `ItemDef`（`types.ts:610`）；`assembleContainment` 已拼 `items`；`itemTableFor` 按启用包过滤；`containment/index.ts:352` 已在读 `it.traits`（强转） | ① `ItemDef.traits?: Record<string, unknown>`；② 无容量槽（`slot:'anomaly'` + `canAddItem` 放行 + `SLOT_NAMES` 中文名）；③ `abilitiesOf` 并入 `grantedAbilitiesOf`（`items.ts:374`） |
| **B 药瓶** | `useItemAction`：不写 `consume` 且不写 `left` → 不消耗、保留在背包；`onUse` / `useProblem` 钩子；`putStatus` 等状态表；`maxHpOf` | 只写物品定义 + `onUse`/`useProblem` 函数体 |
| **C 法棍** | `grantsAbility`（A 补完才有用）；`DAMAGE_STAGE`、`ARMOR_STAGE`、`absorbDamage`；`computeDamage` 在 `rules.ts:4720~`；`hitDistance`（攻击距离） | **新时机：攻击不能减小伤害**——`computeDamage` 记原始伤害，任何缩小处（护甲 / `damage` 阶段 / `absorbDamage`）先比深度；「近战」= `距离 ≤ 1`（含同格）；深度 101 |
| **D 空气糖** | `modifyRange` / `modifyVision` / `modifyMove` / `modifyAttacks` / `modifyArmor` 五个扩展钩子都已存在（`expansions.ts`）；`absorbDamage`；`registerSkill` + `sky-step.ts`（御空）；`state.players[owner].gold`；`state.drops` | ① **新时机：扣血前修正**（即将 `debitHealth` 前问一遍「谁要改这次扣血」——力场减 10 在这里应答，按深度比）；② **能力失效开关**（按回合的标记，钩子先查它）；③ 维护费：`onTurnStart` 扣 50，扣不起置失效；④ **踏空技能**（`registerSkill`，照 `sky-step.ts`，不要求修士身份；技能要出现在能力/面板里）；⑤ 「别处随机空地再放一件」走 `drops` + 确定性 `hashPick` |
| **E 面具** | `forcedWalk`（`forced-move.ts`，带 `mind:true`）；`convertUnit`（带 `mind`）；`canCommand`（`expansions.ts:659`，`commandBlockedBy` 唯一调用点）；单兵接管（`Unit.custom.unitAiProfile` + `unitAiAutonomy` 覆盖兵种；`registerUnitAiProfile` 注册 `possession-mask`，`unit-ai-turn.claimOf`）；`modifyVision` 钩子；`decay.ts`（衰朽 = 腐烂的样板，但腐烂走 `c.hurt` 无视护甲）；`onUnitKilled`；`drops`；`addSeat`（`seatKey` 自定义 + 占位，面具无兵种 → 不想让空席占轮转就用 `state:'passive'` 或靠 `canTakeTurn` 空壳跳过）；吸引光环挂在 `CONTAINMENT.hooks.onTurnStart` 显式串 | ① **状态系统加「不衰减」标志**（`StatusDef.noDecay` + `tickStatuses` 递减循环跳过）；② **腐烂过深度裁决**——`hurtUnit` 的 `onBeforeLoseHp` 段现在 `if (!opts.attrition)` 跳过了内源损耗，要改成让腐烂（深度 7）也能被更深减伤挡（生物力场 37 则是另一档，见拍板 27）；③ 吸引光环（`onTurnStart` 扫 `drops` 的 `item:possession-mask`，半径 2，拉近 + 戴）；④ 戴面具（删 drop、换 `owner` 为 `@possession-mask` 席、写 `custom` 标记）；⑤ 单兵 AI（追视野内血量最少、视野翻倍）；⑥ `canCommand` 兜底；⑦ 死亡掉回地上（`onUnitKilled` → `drops`，不防连锁）；⑧ 摘掉现有 `pickUpItemDrops` 的拾取路径（否则会被「捡进背包」而不是戴上）；⑨ `manualNotes` 条目 |

---

## 四、新裁决时机总结（现在共 5 个 → 加 2 个）

| 时机 | 谁比较 | 用在 |
|---|---|---|
| 状态施加前 `diffStatusEffect` | 施压方 `sourceAbility` | 既有 |
| 强制位移前 `diffDisplace` | 施压方 `sourceAbility` | 既有 |
| 死亡前 `diffKill` | `killerAbility` | 既有 |
| 改地形前 `terrainChange` | 施压方 `sourceAbility` | 既有 |
| 心智扭曲前 `diffMind` | 施压方 `sourceAbility` | 既有 |
| **攻击不能减小伤害**（新） | 攻击方能力深度 vs 各修正来源深度（护甲按 0） | 法棍 101；被更深的减免压住 |
| **扣血前修正**（新） | 要扣血事件的能力深度 vs 减伤能力深度 | 力场 37（减 10）对腐烂 7；两处都随时可被更深者否 |

口径（`containment/common/info-depth.ts`）：施压方更深 → 放行；抵抗方更深 → 否决；平手 → 不表态（照常）。

---

## 五、架构地图（动手前先读）

| 文件 | 干什么 |
|---|---|
| `src/core/types.ts` `ItemDef`(~610) / `ItemInstance`(~703) | 物品定义/实例；`traits` 建议加在 `ItemDef` 上（可选） |
| `src/core/items.ts` | `itemTableFor` / `itemDefIn` / `addItem` / `removeItem` / `slotCapsOf` / `slotCapOf` / `slotUsedOf` / `canAddItem`(~265) / `canPickUp` / `grantedAbilitiesOf`(~374) / `itemModEntriesOf` / `itemModsOf` |
| `src/core/item-actions.ts` | 拾取(`pickUpItemDrops` ~130)、使用(`useItemAction` ~377)、放下(`dropItemAction`)、死亡(`dropItemsOnDeath`)、`useProblem`/`onUse` 调用 |
| `src/core/rules.ts` | `abilitiesOf`(~378)；`computeDamage`(~4720) 伤害链；`hurtUnit`(~1008) / `hurtPhysical`(~1161) / `debitHealth`；`attacksPerTurn`(~3212)；`commandBlockedBy`(~6677)；`fireExternalEnter`(~710，`onItemEnteredFromOutside` 分派)；`convertUnit`(~5389) |
| `src/core/items.ts` `ItemDef.grantsAbility` 注释 | 「效果走能力」的承诺——今天没接通，A 步补 |
| `src/core/expansions.ts` | `ExpansionHooks`：`modifyRange/modifyVision/modifyMove/modifyAttacks/modifyArmor/modifyDamage/absorbDamage`、`canCommand`、`onTurnStart/onTurnEnd/onUnitKilled`、`onItemEnteredFromOutside`、`redactItem/redactUnit`、`hideTerrain` |
| `src/core/cultivation/skills/sky-step.ts` | 御空样板：`registerSkill` + `layer='air'` 切换 |
| `src/core/containment/elder/decay.ts` | 衰朽状态样板（每回合 10% 最大生命、层数=剩余回合、`putStatusFromExtension`） |
| `src/core/containment/wax/ward.ts` / `slender/immortal.ts` | `absorbDamage`「吞掉全部」的样板 |
| `src/core/forced-move.ts` | `forcedWalk`（逐格、过 `askDisplaceGate`） |
| `src/core/unit-ai.ts` / `unit-ai-turn.ts` | 单兵 AI 接管：`unitAiOf` 读 `def.aiProfile` / `unit.custom.unitAiProfile`；`nextClaimedAction` |
| `src/core/containment/sacrifice-pool/ai.ts` | 单兵 AI 写法样板（追最近 / 够得着就打 / 随机游走） |
| `src/core/containment/placement-hooks.ts` | 收容包外部进场落点：目前只接了单位/地形，**物品没接**（`fireExternalEnter` 物品会兜底掉在 `at`） |
| `src/core/containment/index.ts` | `CONTAINMENT_MODULES` 加物品模块；`manualNotes` 补说明；`setUnfieldedCandidateSource` 里物品已按 `traits` 归并 |
| `src/core/fog.ts` `redactItems`(~108) | 对手视图按 `visible` 裁背包物品；地上 `drops` 只按格子视野裁（不看 `visible`） |
| `scripts/build-manual.ts` `itemsTableOnly`(~3371) | 规则书物品表（按槽位分组，`EQUIP` 之外的归「丹药 / 藏书 / 法器」一组） |
| `scripts/tests/items.test.ts` / `item-actions.test.ts` | 物品层规则测试样板 |
| `docs/AGENTS.md` 二·二 | 测试只盯规则、不钉数值/文案 |

---

## 六、验收与规矩

- **重构期规矩**（`AGENTS.md` 二·五）：一次只做一个模块（A→B→C→D→E→F），每步 `npx tsc --noEmit` + `npm run test:ui` + `npm run test:rules` 全绿才 commit；**不 push 到 main、不在 main 上做（自己的分支照常 push）**；改了 `src/core/` 要停下交人实机看。
- **测规则不钉数值/文案**（`AGENTS.md` 二·二）：新测试标题要能读成一句规则（"带护甲的兵被法棍打到时不吃减免"），断言用关系（`>`/`<`）而不是具体数字。
- **收容包红线**：包内不 import `rules.ts` / `unit-ai.ts`；能力/钩子只用 `AbilityApi`、`Expansion.unitAi` 表、纯查询函数。
- **旧存档兼容**：物品不新增存档字段（实例仍只存 id/uid/slot/left/on）；改 `types.ts` 只加可选字段，不动版本号。
- **规则书**：`npm run manual` 产物与代码同一次提交。

---

## 七、不做的（本轮别碰）

| 不做 | 原因 |
|---|---|
| 给收容物物品单独开槽位 | 用户定：都不占槽位 |
| 修改 `ItemDef` 现有字段语义（`activate`/`visible`/`consume`） | 沿用 R3 口径 |
| AI 主动买卖/使用物品 | 沿用 R3：先不管 |
| 旧存档迁移 | 无存档形状变化 |
| 兵种编辑器/上帝模式新形式的入口 | 先跑通关卡里的出现方式 |
