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
| 1 | 17 条状态补 `polarity`/`tier`/`order`/`label`/`from`，仍放原位置 | 面板显示与现在一致；`test:rules` 项数不变 | 未完成 |
| 2 | 注册合并逻辑照 `mark-registry.ts`（全量注册 + 记 `from`），扩展开关只影响"哪些兵种出现" | 关掉猛想包开一局，自定义兵勾「淬毒」仍能中毒 | 未完成 |
| 3 | 接通 `modifyAtk`/`modifyRange`/`modifyAttacks`（现在引擎没接） | 面板数字与实伤一致（打一局对账） | 未完成 |
| 4 | 排序显式化：面板与结算共用一套按 `order` 排序，替换"按键序遍历" | 结果与现在逐行一致（**这一步只许不变**） | 未完成 |
| 5 | `u.buff`（圣旗/护体丹）搬进状态表 | 圣旗、护体丹效果不变；**能被净化清掉**（行为变了，人实机验） | 未完成 |
| 6 | 修仙 `custom.spellBuff` / `custom.shield` 搬进状态表，删掉 `spell-buff`、`spell-shield` 两个计时器 | 灵目/体术/天魔解体/御风/破碎虚空/护盾效果不变；面板开始显示 | 未完成 |
| 7 | `heroBuff` 里"有回合数"的部分搬走（`range`/`moveBonus`/`burnLayers` 等） | 投斧/俯冲/刺客大师行为不变 | 未完成 |
| 8 | 免疫收成一处；`burn`/`stun`/`root`/`silence` 补 `tier` | 诸邪辟易能挡住中毒（**行为变了**，人实机验） | 未完成 |
| 9 | 面板统一显示所有状态（含原来隐形的 `spellBuff`） | 实机把所有兵种点一遍，每条状态都能看到 | 未完成 |
| 10 | 规则书写清 `neutral` 不参与等级免疫 | `npm run manual` 产物与代码同一次提交 | 未完成 |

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

## 待办（不在本轮做）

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
