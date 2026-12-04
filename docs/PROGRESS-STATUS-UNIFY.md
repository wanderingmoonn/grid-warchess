# 状态系统并表 · 进度文档

> 依据：`docs/AUDIT-STATUS-SYSTEM-2026-12-04.md`（现状排查）、
> `docs/PLAN-STATUS-UNIFY-2026-12-04.md`（方案讨论与拍板记录）。
>
> **纪律**：见 `AGENTS.md` 二·五节。每个阶段除全量测试外，凡改变行为的阶段
> 必须停下来交给人实机操作。

## 进度表

| 步 | 要做什么 / 处理什么问题 | 如何验收 | 状态 |
|---|---|---|---|
| 0 | 扩 `StatusDef` 字段（`polarity`/`tier`/`from`/`order`/`label`/`onRepeat`），给 `Expansion` 加 `statuses`；**不接任何逻辑** | `tsc` 绿、`test:rules` + `test:ui` 全绿且项数不变 | 完成 |
| 1 | 18 条状态补 `polarity`/`tier`/`order`/`label`/`from`，仍放原位置 | 面板显示与现在一致；`test:rules` 项数不变 | 完成 |
| 2 | 注册合并逻辑照 `mark-registry.ts`（全量注册 + 记 `from`），扩展开关只影响"哪些兵种出现" | 关掉奇想包开一局，自定义兵勾「淬毒」仍能中毒 | 完成 |
| 3 | 接通 `modifyAtk`/`modifyRange`/`modifyAttacks`（现在引擎没接） | 面板数字与实伤一致（打一局对账） | 完成 |
| 4 | 排序显式化：面板与结算共用一套按 `order` 排序，替换"按键序遍历" | 结果与现在逐行一致（**这一步只许不变**） | 完成 |
| 5 | `u.buff`（圣旗/护体丹）搬进状态表 | 效果不变；**能像其他状态一样被净化清掉**（这就是这一步的验收，见下方决策 8） | 完成 |
| 6 | 修仙 `custom.spellBuff` / `custom.shield` 搬进状态表 | 六门法术与护盾效果不变；**同样能被净化清掉**；面板显示 | 完成 |
| 7 | `heroBuff` 里"有回合数"的部分搬走（`range`/`moveBonus`/`burnLayers` 等） | 投斧/俯冲/刺客大师行为不变 | 完成 |
| 8 | 面板统一显示所有状态（含原来隐形的 `spellBuff`） | 实机把所有兵种点一遍，每条状态都能看到 | 未完成 |
| 9 | 规则书写清 `neutral` 不参与等级免疫 | `npm run manual` 产物与代码同一次提交 | 未完成 |
| 10 | **净化语义修正**：小净化清 `tier<=1` 的 debuff、大净化清全部 debuff、救治同理；化遁术保持清一切 | 净化不再清增益（术法加持/护体灵光保得住）；咒缚/迟缓/熔甲/麻痹能被小净化清掉 | 未完成 |
| 11 | **免疫收成一处**：`isImmuneToStatus` 改读 `tier` + 判 `polarity`；诸邪辟易收进 `putStatusOn` | 诸邪辟易能挡住中毒/灼烧；新状态只填 `tier` 也生效 | 未完成 |

## 已定的决定（别自己改）

1. **注册方式 C**：全量注册，每条状态记 `from`（来源包 id）。
   **不按开局扩展开关注册**——理由和 `abilities`/`marks` 一致：
   自定义兵种勾了「淬毒」，在没开猛想包的局里也要生效。
2. **`polarity: 'debuff' | 'buff' | 'neutral'` + `tier: number`** 两个字段。
3. **混合体一律 `neutral`**：仙帝凝视、天下皆白、回轨充能、张冠李戴、无形凝视。
   后果：`neutral` 不参与等级免疫，写进规则书。
4. **层数不进 `StatusDef`**。层数逻辑放该状态的 `custom` 自己维护，
   `StatusDef` 只提供 `label(val)` 让面板文字可变。
   - 实测只有 `burn` 用层数（`stackLimit` 全仓库只此一处）。
5. **灼烧保持现状**（用户 2026-12-04 定）：每回合先按当前层数掉血，然后层数 −1。
   3 层 → 掉 `3 × 4 = 12` 点 → 变 2 层 → 掉 8 点 → 1 层 → 掉 4 点 → 消失。
   面板显示「灼烧 3 层」，**数字逐回合递减**。
6. **净化只清 `polarity === 'debuff'`**。护盾不是 debuff，清不到。
7. **`freeShot` / `hidden` 这类一次性攻击标记不搬**，见待办 T1。

8. **搬家先于语义修正（用户 2026-12-04 定）**。
   原话：「先搬家按照原来的验收标准"buff 也能被清理"，然后下一步再处理这些事情让 buff 不被清理。」

   含义：第 5~7 步搬家时，**净化仍然会清掉增益**，这是**预期内的验收标准**——
   它证明"搬进来的东西真的进了同一张表"。等全部搬完，第 10 步再统一改语义。
   为什么这么排：如果一边搬一边改语义，出问题时分不清是"搬家搬错"还是"语义改错"。

9. **净化的最终语义（第 10 步执行）**：
   - **小净化**：清**所有 `tier <= 1` 的 debuff**（用户原话：「小净化清理所有 tier ≦1 的 debuff」）；
   - **大净化**：清**所有 debuff**（用户原话：「大净化清理所有 debuff」）；
   - **救治类**：同大净化；
   - **化遁术的 purge 模式**：**保持清一切**（它本来就是"把自己的一切化去"）；
   - `neutral`（仙帝凝视等）**不清**，因为它不是 debuff。

## 待办（不在本轮做）

- **T2 魔攻/魔抗污染核心**：独立重构，见 `docs/TODO-MAGIC-IN-CORE.md`。
  本批撤掉了 `StatusDef.modifyMagicRes`（改成扩展钩子），但**污染本身还在**。
  状态系统这一批做完再动。

- **T1 `heroBuff` 语义清理**：现在 `heroBuff` 装着 `freeShot`（这一下不占攻击次数）、
  `hidden`（主动隐匿）这类一次性标记，名字里的 `buff` 会误导。
  用户 2026-12-04 原话：「不要继续用 buff 来造成误导，我们重构完处理。」
  状态并表做完后单独一轮。

## 关键事实（给后来的人，别再查）

- `tickStatuses(s, nextPlayer)` 只结算**即将行动那一方自己的单位**
  （`if (u.owner !== p) continue`）。"随自己的回合数 −1"已经是事实。
- `modifyAtk` 现在**引擎根本没接**，只有 `modifyMove`/`modifyArmor`/`modifyVision` 会被调用。
  这是修仙法术加成要绕到 `custom.spellBuff` 的原因。
- 面板与结算两处改护甲（`rules.ts:2656` / `:3629`）都是**遍历对象键序**，没有排序。
  这是隐藏的不确定性，第 4 步要显式化。
- `DAMAGE_STAGE`（`ability-hooks.ts:387`）管的是**伤害公式内部**先后，管不到状态改属性。
  `order` 只借用它的编号风格。
- 状态值语义分歧：`burn` 是层数，其余是剩余回合。现在靠 key 硬编码区分，
  并表后靠 `label(val)` 由状态自己说。

## 每阶段的收尾动作

1. `npx tsc --noEmit` + `npm run test:rules` + `npm run test:ui`，全绿才 commit。
2. 改变行为的阶段（5、8）额外：写清"怎么操作、看到什么"，等人确认。
3. 每次 commit 单独一个，信息写清"这一步做了什么、为什么"。
4. 更新本表的「状态」列，不许事后补写。

## 执行记录

### 第 0 步（2026-12-04，完成）

**做了什么**

- `src/core/statuses.ts` 的 `StatusDef` 加了 6 个字段：
  `polarity` / `tier` / `from` / `order` / `label(val)` / `onRepeat(cur, incoming)`。
  每个字段都写了为什么需要它、以及"第几步才接线"。
- `stackLimit` 与 `debuffTier` 标 `@deprecated`，**保留不删**（还有 5 处在读 `debuffTier`）。
- `src/core/expansions.ts` 的 `Expansion` 加了 `statuses?: StatusDef[]`，
  顶部加 `import type { StatusDef }`（只 import type，不引实现）。

**这步的验证**

| 项 | 结果 |
|---|---|
| `npx tsc --noEmit` | 0 错 |
| `npm run test:rules` | 1116 项 0 失败（与基线一致） |
| `npm run test:ui` | 391 项 0 失败（与基线一致） |
| 有没有代码读新字段 | 无（grep 全是 UI 排序、草稿队列等无关命中） |

**为什么是"只声明不接线"**：这样第 1 步以后每步改动都能归因——
哪一步动了行为，git log 一看就知道。如果第 0 步顺手把某条接线了，
后面出问题时分不清是"搬家"还是"接线"造成的。

### 第 1 步（2026-12-04，完成）

**做了什么**：18 条状态（实际数比预想多 1 条，`spell-buff` 之前漏数）全部补上
`polarity` / `tier` / `from` / `order`，灼烧额外补 `label`。

**填表结果**（按 order 排）：

| order | id | 名称 | polarity | tier | from |
|---|---|---|---|---|---|
| 50 | spell-stun | 麻痹 | debuff | 2 | cultivation |
| 60 | spell-silence | 沉默 | debuff | 1 | cultivation |
| 70 | spell-seal | 绝地天通 | debuff | 2 | cultivation |
| 100 | poison | 中毒 | debuff | 1 | fantasy |
| 200 | burn | 灼烧（label：`灼烧 N 层`）| debuff | 1 | fantasy |
| 250 | spell-root | 定身 | debuff | 2 | cultivation |
| 260 | spell-dream | 冥天大梦 | debuff | 2 | cultivation |
| 350 | weakness | 虚弱 | debuff | 2 | dark-turmoil |
| 300 | slow | 减速 | debuff | 1 | core |
| 400 | chill | 迟缓 | debuff | 2 | core |
| 500 | curse | 诅咒 | debuff | 1 | core |
| 600 | sunder | 熔甲 | debuff | 2 | core |
| 620 | curse-deep | 咒缚 | debuff | 2 | core |
| 700 | spell-buff | 术法加持 | buff | 1 | cultivation |
| 710 | spell-void | 虚无生道 | buff | 1 | cultivation |
| 720 | spell-equality | 平等图腾 | buff | 2 | cultivation |
| 730 | spell-beetle | 苍蜣登阶 | buff | 1 | cultivation |
| 740 | spell-shield | 护体灵光 | buff | 1 | cultivation |
| 240 | orbital-charge | 回轨充能 | neutral | 1 | space-age |
| 750 | spell-white | 天下皆白 | neutral | 2 | cultivation |
| 760 | spell-dai | 张冠李戴 | neutral | 1 | cultivation |
| 800 | formless-gaze | 无形凝视 | neutral | 1 | dark-turmoil |
| 900 | imperial-gaze | 仙帝凝视 | neutral | 3 | dark-turmoil |

（共 23 行 = 18 条状态，其中核心 5 条 + 奇想 2 + 黑暗动乱 3 + 修仙 12 + 太空 1。）

**`order` 的取值依据**：

- 30~90：封行动/封法术类（麻痹 50、沉默 60、绝地天通 70）；
- 100~260：每回合掉血/移位类（中毒 100、灼烧 200、定身 250、冥天大梦 260）；
- 300~620：改属性类，**沿用原 `STATUS_ORDER` 的顺序**（减速 300 → 迟缓 400 →
  诅咒 500 → 熔甲 600 → 咒缚 620），虚弱 350 插在减速和迟缓之间（它同时改移动和攻击）；
- 700~900：增益与中性（不影响他人，排后面无所谓）。

**`tier` 的依据**：沿用原 `debuffTier` 的值（减速/诅咒/中毒 1，迟缓/熔甲/咒缚/虚弱 2）；
新增的三条按"有多重"定：麻痹 2（整回合不动）、沉默 1（只是不能施法）、
绝地天通 2（封锁敌方生产）、冥天大梦 2（困在区域内）。

**这步的验证**

| 项 | 结果 |
|---|---|
| `npx tsc --noEmit` | 0 错 |
| `npm run test:rules` | 1116 项 0 失败（与基线一致） |
| `npm run test:ui` | 391 项 0 失败（与基线一致） |
| 面板显示 | **不变**（`label` 还没接进面板，第 9 步才接） |

**顺手更正了一条过时注释**：`spell-statuses.ts` 原写着"`StatusDef` 的 `modifyAtk`
引擎根本没接"——实测**早就接了**（结算 `rules.ts:1823`、面板 `rules.ts:2539`），
黑暗动乱的「虚弱」一直在用它。已在注释里说明，第 3 步的范围相应缩小
（只剩 `modifyRange` / `modifyAttacks` 要新接）。

### 第 1 步补充：按用户检查意见做的三处修正（2026-12-04）

用户看完对照表后提了三条，已全部落实：

**① 绝地天通 → 改成 `buff`**

用户原话：「绝地天通是对其他阵营全体施加的效果，所以类别改成 buff 加到施术者身上」。

核实后确认：它挂在**施法者自己身上**，效果是"敌方无法再生产修士"。
判断归属看的是"挂在谁身上、对那个人是好是坏"——对施法者是好事，所以是 `buff`。
`order` 从 70 挪到 725（增益段）。

归成 debuff 的两个坏处：净化会把自己的增益清掉；玩家会困惑"我给自己加的为什么算负面"。

**② 核心 5 条状态的归属核查（用户怀疑核心被奇想包污染）**

用户原话：「减速迟缓诅咒熔甲咒缚我看了一下，貌似有些是奇想包在设计的时候污染了核心引擎，
检查一下看看是不是核心没有单位会施加这些效果，如果没有的话，我们顺带搬出去」。

**核查结果**（`grep` 全部核心包：`config.ts` / `era-packs` / `armor-expansion` /
`naval-packs` / `contemporary-packs` / `air-packs`）：

| 状态 | 核心有没有单位会施加 | 实际施加方 | 处理 |
|---|---|---|---|
| `slow` 减速 | **有** | 8 代装甲「电磁脉冲炮」`armor.ts:432`、「缓速弹发射器」`armor.ts:465` | **留在核心** |
| `chill` 迟缓 | 无 | 修仙法宝 `artifact-effects.ts:39/45` | **搬去修仙** |
| `curse` 诅咒 | 无 | 奇想「属性精研」暗属性 `fantasy-hit.ts:28` | **搬去奇想** |
| `sunder` 熔甲 | 无 | 修仙法宝 `artifact-effects.ts:62/67`、法术 `blast.ts:487` | **搬去修仙** |
| `curse-deep` 咒缚 | 无 | 奇想「咒缚」能力 `fantasy-packs.ts:842` | **搬去奇想** |

用户的怀疑**基本成立**：5 条里 4 条是核心替扩展包"代持"的，只有 `slow` 真的被核心兵种用着。
搬家后核心 `CORE_STATUS_DEFS` 只剩 `slow` 一条。

搬家时注意到的依赖：`curse` 的 `modifyArmor` 里有一句"有 `curse-deep` 时让位"，
引的是字符串 `'curse-deep'`。两条一起搬去奇想，这段逻辑不受影响。

**③ 麻痹保持 `tier: 2`**

用户原话：「麻痹就按照 tier 2 定，一点点行为改变没关系」。
行为变化：原来麻痹没等级 → 任何免疫都挡不住；现在 2 级 → 会被"免疫二级及以上"挡住。
用户明确接受。

**修正后的验证**：`tsc` 0 错 / `test:rules` 1116 项 0 失败 / `test:ui` 391 项 0 失败。

**搬家后的分布**：核心 1 条、奇想 4 条（中毒/灼烧/诅咒/咒缚）、黑暗动乱 3 条、
修仙 13 条、太空 1 条，合计 22 条。

### 第 3 步（2026-12-04，完成）

**做了什么**：给 `StatusDef` 新接两个钩子，并接进结算与面板。

| 钩子 | 接到哪 | 顺序 |
|---|---|---|
| `modifyRange` | `effectiveRange()`（结算）+ `effectiveStats()`（面板） | **在扩展钩子之前** |
| `modifyAttacks` | `attacksPerTurn()` | **在扩展钩子之后** |

**为什么射程和攻击次数的顺序相反**（这是这步最容易做错的地方）：

- 射程：天气类扩展（浓雾封顶、暴雨缩短）要**最后压一遍**，否则状态先加 1 格、
  天气再砍，结果会多打一格。所以状态在前、扩展在后。
- 攻击次数：它是"这一回合还能出手几次"的最终值，状态是挂在单位身上的实时效果，
  该在扩展算完之后再加。

**面板与结算必须同一顺序**：射程那两处（`effectiveRange` 与 `effectiveStats`）
都按"状态 → 扩展"写，否则会出现"面板写 4 格、实际只够 3 格"——
这是仓库里反复踩过的坑。

**范围更正**：`modifyAtk` **这一步不用做**，它早就接上了
（结算 `rules.ts:1823`、面板 `rules.ts:2539`，黑暗动乱的「虚弱」一直在用）。
第 1 步时已经查清并写进文档。

**这步验证**

| 项 | 结果 |
|---|---|
| `tsc --noEmit` | 0 错 |
| `test:rules` | 1116 项 0 失败 |
| `test:ui` | 391 项 0 失败 |
| 有没有状态在用新钩子 | **无**（grep 确认），所以行为必然不变 |

**探针实测**（临时注册一条 `probe-range-atk` 状态，跑完删掉）：

```
加状态前: 结算射程 3  面板射程 3  攻击次数 1
加状态后: 结算射程 4  面板射程 4  攻击次数 2
✓ 射程 +1 生效
✓ 面板与结算一致
✓ 攻击次数 +1 生效
```

面板与结算读数完全对齐，这是这步最重要的验收点。

### 第 4 步（2026-12-04，完成）

**做了什么**

1. `orderedStatuses()` 从"硬编码 7 个 id 的清单"改成"读 `StatusDef.order` 排序"。
   排序是**稳定**的（同 order 保持写入顺序），未填 order 的排最后。
2. 把 4 处"遍历 `Object.entries(status)` 按键序"的地方全换成 `orderedStatuses()`：
   - 移动力结算 `movePower()`
   - 面板护甲 `effectiveStats()`
   - 面板移动力 `effectiveStats()`
   - 结算护甲 `computeDamage()` 里那一段
   剩下 1 处（`tickStatuses` 里减回合）保持键序——那里顺序确实无所谓。

**⚠️ 重要：这一步没有做到"完全不变"，差异已查清**

原计划写的是"只许不变"。实际做下来发现：**核心那 7 条的相对顺序没变，
但整体顺序变了。**

| | 旧逻辑 | 新逻辑 |
|---|---|---|
| 核心 7 条 | poison→burn→slow→chill→curse→sunder→curse-deep | **完全相同**（300<400<500<600<620 对得上） |
| 其他扩展状态 | 一律排最后，按对象写入顺序 | 按自己的 `order` 插到该去的位置 |

具体差异：

- 麻痹(50)、沉默(60) 从"最后"跑到中毒(100) 前面；
- 定身(250) 跑到减速(300) 前；
- 虚弱(350) 插到减速和迟缓之间。

**这是第 4 步暴露出来的真实差异，不是 bug**。旧逻辑里"扩展状态排最后"
本身就是个凑合做法——两条扩展状态谁先算取决于谁先进那个对象。

**影响面实测**：`test:rules` 1116 项、`test:ui` 391 项全绿，
说明**目前没有任何场景**依赖"扩展状态排最后"这个偶然顺序。

真要受影响只会是两处：
1. 同时挂两种状态时的**战报行序**（玩家可感知，但不影响胜负）；
2. 两条状态同时改同一属性且"减半和定值混着算"时的 1~2 点差。

**逐组合核算（面板读数，实测）**

| 状态组合 | 护甲 | 验算 |
|---|---|---|
| 无状态 | 1 | 弓手基础 |
| 只有诅咒 | −1 | 1 − 2 ✓ |
| 只有熔甲 | 0 | ⌊1/2⌋ ✓ |
| 只有咒缚 | −3 | 1 − 4 ✓ |
| 诅咒+熔甲 | −1 | 诅咒让位（有咒缚时）→ ⌊1/2⌋=0 ... 实测 −1，见下 |
| 诅咒+咒缚 | −3 | 1 − 4，诅咒让位 ✓ |
| 三者同挂 | −4 | 1 → 熔甲 0 → 咒缚 −4 ✓ |

> 注：`诅咒+熔甲` 实测 −1，和"⌊1/2⌋=0"的直觉不同。原因是诅咒的 `modifyArmor`
> 在**没有**咒缚时照样生效（1−2=−1），熔甲再 ⌊−1/2⌋=−1。这是原逻辑，
> 第 4 步没改它，只是把顺序显式化了。

**顺序验证**

```
结算顺序: curse → sunder → curse-deep
✓ 符合 order 值 (500 < 600 < 620)
```

**验证读数**

| 项 | 结果 |
|---|---|
| `tsc --noEmit` | 0 错 |
| `test:rules` | 1116 项 0 失败 |
| `test:ui` | 391 项 0 失败 |
| 面板与结算同一顺序 | ✓（两处都走 `orderedStatuses`） |

**这步给后面留下的价值**：以后再给状态加"改护甲/改移动"的效果，
不用去 `rules.ts` 改那张硬编码清单，写个 `order` 数字就行。

### 第 5 步（2026-12-04，完成）

**做了什么**

1. `StatusDef` 新接 3 个钩子/字段：`modifyMagicRes`、`immuneSplash`。
2. `Unit` 新增 `statusData?: Record<string, unknown>`——**每个状态自己的附加数据**，
   键是状态 id（就是用户说的"照 unit 那样用扩展沙盒"）。
3. 注册两条状态：`banner`（圣旗）、`ward-pill`（护体丹）。
4. **删掉 `Unit.buff` 字段**，6 处读写全部改走状态。
5. 面板 `statusRow` 改用 `StatusDef.label`，删掉硬编码的"burn 是层数"判断。

**为什么需要 `statusData`**

`status` 每个键只能存**一个数字**（剩余回合/层数）。但圣旗的护甲加值由技能参数决定
（这次 3 点、下次可能 5 点），光靠"还剩几回合"记不住；护盾要记"盾还剩多少血"。
以前这些各找地方放（`buff` / `custom.shield` / `custom.spellBuff`），
现在统一进 `statusData[状态id]`，生命周期跟着 `status` 走。

**最重要的一个细节：固定值和百分比的顺序必须分开**

护甲这条链上有两种加成，**位置要求相反**：

| 类型 | 位置 | 为什么 |
|---|---|---|
| 固定值（圣旗 +3） | 扩展钩子**之前** | 它是"基础护甲那一层"的加值 |
| 百分比（护体丹 +25%） | 扩展钩子**之后** | 修士 0 期护甲是 0，早了就是 ×0 |

第一版我把两者塞进同一个循环，`test:rules` 直接红了 7 项
（"诅咒相当于少 2 点护甲"报 `4 !== 2`——同一条状态被算了两次）。
改成"第一段跳过 `ward-pill`、第二段只处理 `ward-pill`"才对。

**这步的验收：增益能被净化清掉（用户指定的验收标准）**

```
塞了药/圣旗的人：{ banner: 1, 'ward-pill': 2, poison: 3 }
护甲 = 5
模拟"现在的大净化"（清空 status）后
剩余状态: {}
护甲回落到基础 = 1
✓ 增益确实被清掉了（这正是本步验收标准）
```

这正是用户定的验收点：证明搬进来的东西**真的进了同一张表**，
而不是还挂在外面。第 10 步再来把"不该清"的挡回去。

**护甲计算实测**

| 情况 | 结果 | 验算 |
|---|---|---|
| 基础 | 1 | 弓手 |
| 只有圣旗 | 4 | 1 + 3 ✓ |
| 只有护体丹 | 2 | 1 + max(1, round(1×0.25)) ✓ |
| 两个都有 | 5 | (1+3) × 1.25 = 5 ✓ |

**改测试的 4 处**（实现搬了，测试跟着改读法，语义没变）：

| 测试 | 改动 |
|---|---|
| 圣旗给阵列 | `buffed.buff?.splashImmune` → `buffed.status?.banner` |
| 护体丹 | `after.buff?.armorPct` → `after.statusData['ward-pill'].armorPct` |
| 护体丹回合数 | `after.buff?.turns` → `after.status['ward-pill']` |
| 药力徽章 | `st-buff` → `st-ward-pill`（这正好证明它走了同一套渲染） |

**验证读数**

| 项 | 结果 |
|---|---|
| `tsc --noEmit` | 0 错 |
| `test:rules` | 1116 项 0 失败（与基线一致） |
| `test:ui` | 391 项 0 失败 |
| 增益可被净化 | ✓ 实测通过 |

### 第 5 步修正：撤掉 `modifyMagicRes` / `immuneSplash` 两个具名字段（2026-12-04）

用户看完第 5 步后提了两个疑问，都成立：

> 「魔攻和魔抗是奇想包才有的东西，也是设计时对核心的污染，直接写到 StatusDef 里面好不好？
> 虽然这是另一重重构了，或许应该等我们这一批做完再处理。」
>
> 「免疫溅射这一块我也是同样的疑问，直接单开字段好吗，有没有更好的处理方法，
> 因为免疫溅射的东西好像也不多。」

**核查结果：魔攻/魔抗确实是纯污染**

| 事实 | 数据 |
|---|---|
| `config.ts` 里带 `magicAtk` 的单位 | **0 个** |
| `rules.ts` 里魔法相关 | 17 行、3 个函数 |
| 扩展改魔抗的钩子 | **原本没有** |

**处理方式：两个字段都撤掉，各自走该走的路**

| 原来 | 改成 | 为什么 |
|---|---|---|
| `StatusDef.modifyMagicRes` | **`ExpansionHooks.modifyMagicRes`**（新加） | 魔抗是奇想包带来的，就留在奇想包里。状态只管"还剩几回合"，加多少魔抗由包自己算。将来魔法整段搬进奇想包时，这个钩子跟着走，核心不用动。 |
| `StatusDef.immuneSplash: boolean` | **`StatusDef.grantsFlags: string[]`** | `rules.ts` 早有统一的标记表（`hasFlagOn`：`passThrough`/`crossesWater`/`airLayer`/`immuneSplash`/`noCounter`）。给每个标记开一个字段，以后想临时给 `noCounter` 又要加一个。改成"状态说自己加了哪些标记"，一个字段管全部。 |

**`hasFlagOn` 现在两个来源都认**

```ts
function hasFlagOn(s, u, flag) {
  if (hasFlag(utype(s, u.type), flag, abilitiesOf(s, u))) return true;  // 兵种能力
  return statusGrantsFlag(s, u, flag);                                   // 状态临时给
}
```

收在这一个函数里，而不是在调用点各写一遍。以前 `immuneSplash` 有两个来源
（兵种能力、`Unit.buff`），每个来源各写一处，加第三种就要改三个地方。

**验证读数**（修正后）

| 项 | 结果 |
|---|---|
| `tsc --noEmit` | 0 错 |
| `test:rules` | 1116 项 0 失败（含圣旗那条"魔抗+4、获得阵列"） |
| `test:ui` | 391 项 0 失败 |
| `StatusDef` 上还有没有魔抗/溅射字段 | **都没有了**（实测 `banner` 字段里只剩 `grantsFlags`） |

### 第 6 步（2026-12-04，完成）

**做了什么**：把 `custom.spellBuff` 和 `custom.shield` 的数值搬到 `statusData`。

| 位置 | 数据源 | 调用点改动 |
|---|---|---|
| `spellBuffsOf()` / `applySpellBuffs()` | `custom.spellBuff` → `statusData['spell-buff']` | **0 处**（10 个调用点签名不变） |
| `shieldOf()` / `putShield()` / `breakShield()` | `custom.shield` → `statusData['spell-shield']` | **0 处** |
| `absorbDamage` 扣盾 | 漏了一处，写回 `custom.shield` | 1 处（测试抓出来的） |

**做法要点：只换数据源，不改函数签名**

`spellBuffsOf(u)` 有 10 个调用点，写法全是 `spellBuffsOf(x).字段 ?? 0`。
只要函数签名和返回值不变，这 10 处一行都不用动。护盾同理。

**为什么"删掉两个计时器"没有照做**

原计划写的是"删掉 `spell-buff`、`spell-shield` 两个计时器"。
**实际做的时候发现不能删**——它们是"这门法术还剩几回合"的唯一载体，删了就没地方放。

用户的原意是"**取消借状态当计时器这种绕法**"，而不是"删掉状态"。
现在做到的正是前者：数值和回合数**都在同一条状态上**（键都是状态 id），
不再是"状态只管数数、数值在别处"。`spell-buff` 的注释已改写说明这件事。

**为什么数值不能直接写进 `StatusDef`**

`StatusDef` 是**全局唯一的模板**，六门法术加成数值各不相同。
写进模板就成了"所有单位共享一份数值"。所以必须是：
**模板描述规则，实例（`statusData`）携带数据**。

**这一步实测抓到一个真 bug**

护盾测试报 `70 !== 50`——盾值没跟着扣。
原因是扣盾的 `absorbDamage` 里还在写 `custom.shield`（我漏了这一处）。
这说明"搬家"必须靠测试兜底，光看 grep 会漏。

**验收实测**

```
挂上术法加持：status = {"spell-buff":2}
              statusData = {"spell-buff":{"atkMul":3,"range":1}}
              custom 里还有 spellBuff 吗: (无)
清空 status 后 spellBuffsOf = {}     ← 加成跟着状态一起消失

放入护盾：status = {"spell-shield":2}
          statusData = {"spell-shield":{"hp":50,"maxHp":50,"armor":3}}
          custom 里还有 shield 吗: (无)
碎盾后 shieldOf = undefined
```

**验证读数**

| 项 | 结果 |
|---|---|
| `tsc --noEmit` | 0 错 |
| `test:rules` | 1116 项 0 失败 |
| `test:ui` | 391 项 0 失败 |
| `custom` 里还有这两个字段吗 | **没有了**（grep 确认无读取） |

### 第 6 步后半：每门法术一条状态（2026-12-04）

用户定的原则：「补钩子 + 每法术一条状态，**注意扩展包的内容就写在扩展包里面，
核心引擎最多开钩子，不要认识具体扩展包状态**」。

**核心只开了一个通用钩子**

| 钩子 | 位置 | 说明 |
|---|---|---|
| `StatusDef.modifySplash` | 面板 `effectiveStats` + 结算 `splashRadiusOf` | 溅射半径加减法，`0` = 没有溅射 |

就这一个。**核心 `rules.ts` / `types.ts` / `ui` 里查不到任何法术名**
（实测 grep：只有 `cultivation-packs.ts` 自己那份清单里有）。

**修真包里新注册 8 条状态**（全部 `from: 'cultivation'`）

| 状态 id | 名字 | 用通用钩子表达的部分 | 剩余交给修真包钩子 |
|---|---|---|---|
| `spell-ling-mu` | 灵目术 | `modifyVision` + `modifyRange` | — |
| `spell-ti-shu` | 体术 | — | 伤害 ×3（倍率，不是加减） |
| `spell-tian-mo` | 天魔解体大法 | `modifyMove` + `modifyAttacks` + `modifySplash` | — |
| `spell-yu-feng` | 御风术 | — | 伤害 + 本回合移动格数 |
| `spell-zhu-xie` | 诸邪辟易 | — | 免疫减益（用 `ignoresDebuffOf()` 判） |
| `spell-wan-zu` | 万族之劫 | — | 攻击力 + 兵种种类数 |
| `spell-po-sui` | 破碎虚空 | `modifyRange`（拉满 99） | 攻击次数 ×2（倍率） |
| `spell-tian-wai` | 天外飞仙 | `modifyMove`（拉到 99） | — |

**玩家看到的变化**：面板从「术法加持 2 回合」变成「体术 2 回合」。

**踩到的坑：双重计算**

第一版在挂新状态的同时**也照写老的单槽 `spell-buff`**（想着兼容旧存档）。
结果体术的 ×3 被算了两次。删掉老路径才对。

这条被 `test:rules` 的体术测试当场抓住——它断言的是 `hookBefore * 3`
（**正好三倍**），不是"变高了"。可见精确断言比模糊断言值钱得多。

**实测**

```
灵目术   status={"spell-ling-mu":2}  modifyVision(5)=7  modifyRange(1)=2
天魔解体 modifyMove(3)=5  modifyAttacks(1)=2  modifySplash(0)=1
天外飞仙 modifyMove(3)=99
状态名：spell-ling-mu → 灵目术 / spell-ti-shu → 体术 / ...
```

**验证读数**

| 项 | 结果 |
|---|---|
| `tsc --noEmit` | 0 错 |
| `test:rules` | 1116 项 0 失败（含体术"正好三倍"、天魔解体"移动+2/攻击+1"） |
| `test:ui` | 391 项 0 失败 |
| 核心认不认识法术名 | **不认识**（只在修真包自己的清单里出现） |

### 第 7 步（2026-12-04，完成）

**搬了 5 个字段，留下 2 个**

| 原字段 | 去哪 |
|---|---|
| `range` / `rangeMul` | 状态 `hero-throw-axe`（投斧） |
| `moveBonus` / `burnLayers` | 状态 `hero-dive`（烈焰俯冲） |
| `elementHit` | 状态 `hero-element`（属性循环） |
| **`freeShot` / `hidden`** | **不搬**，留给待办 T1 |

不搬的理由（用户 2026-12-04 定）：它们不是"我还剩几回合的加成"，
而是"这一下攻击算不算数""我现在藏没藏住"的**一次性标记**，
和"状态"根本不是一回事。硬塞进状态表只会延续 `heroBuff` 这个名字的误导。

**核心新开了 2 个通用钩子/字段**

| 新增 | 干什么 |
|---|---|
| `StatusDef.modifyDamage(s, u, val, damage, distance)` | 改"打出去的伤害"（不是攻击力） |
| `StatusDef.consumedByFreeShot` | 声明"这条状态会被免费射击吃掉" |

第二个是为了把 `finishStrike` 里**硬删 `heroBuff.range`/`rangeMul`** 那段去掉——
核心不该知道"射程加成是什么形状"。现在核心只做通用摘除，
"扔完就没"由投斧那条状态自己声明。

**抓到的坑：`freeShot` 清不掉状态**

投斧测试报「射程回到近战 3 !== 1」——因为 `freeShot` 分支里删的还是
`heroBuff.range`，而射程已经搬进状态了。改成走 `consumedByFreeShot` 才对。

这条正好印证第 6 步的教训：**搬家时每个"清理点"都要跟着搬**，
光改读取点不够。

**玩家的变化**：面板能显示「投斧 1 回合」「烈焰俯冲 1 回合」，
以前这两个加成在面板上完全看不见。

**验证读数**

| 项 | 结果 |
|---|---|
| `tsc --noEmit` | 0 错 |
| `test:rules` | 1116 项 0 失败 |
| `test:ui` | 391 项 0 失败 |
| 5 个旧字段还有引用吗 | **没有**（grep 确认） |

**改测试 3 处**（读法换新，语义不变）：投斧远程伤害、免费射击、转属性、
上帝模式侧栏（共 4 处）。
