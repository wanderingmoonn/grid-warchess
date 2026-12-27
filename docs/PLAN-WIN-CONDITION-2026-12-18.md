# 胜负条件重构（2026-12-18 · 方案）

> 起因：用户「我现在只知道胜负条件很乱，但是乱成什么程度说不清楚。」清点后确认乱在三处：
> ① 胜负判定散在 4 个入口（`checkWinner` + 肉鸽/上帝/远征各一套）；
> ② 只有标准模式才要求有城，却靠 `cityless` 给别的模式打补丁（反了）；
> ③ `assassinate` 一种写法承载两种语义，多人局会歧义。
>
> **这份文档只写怎么做 + 进度，不写代码。** 施工按进度表一步一步来，每步一个提交。
>
> **状态：六步全部完成（2026-12-19），已合入 `main`。** 收尾小结见文末「九、收尾」。

---

## 一、进度表

| 步骤 | 要做什么 / 处理什么问题 | 如何验收 | 状态 |
|---|---|---|---|
| 0. 方案定稿 | 讨论定下：按规则枚举（`MatchOutcome`）、`assassinate` 拆成 `killTarget`/`keepTarget`、删三个豁免、`hidden` 改成 `addSeat` | 用户确认方案 | **完成**（2026-12-18） |
| 1. 加 `MatchOutcome` 枚举 | 由 `config` 推导 `outcomeOf(s)`；`checkWinner` 的三个早退（`godMode`/`holdWinner`/`examId`）和 `level` 分支改成读它。**行为不变** | `test:rules` 全绿（一条测试不改） | **完成**（2026-12-18；tsc 绿 + `test:rules` **1515 项全绿**，一条测试没改） |
| 2. 拆 `assassinate` | `killTarget`（**打光对手**的这个兵种→那席赢）/ `keepTarget`（**这一席**的这个兵种死光→那席**输**，其他席位继续打）；改 11 处关卡 + `goalText` + 编辑器 + 判定 | 每个旧 assassinate 都能对应到一个新 kind；2 人局行为等价 | **完成**（2026-12-18；tsc 绿、`test:rules` **1517**、`test:ui` **483** 全绿；新增 2 条规则测试） |
| 3. 删三个豁免 | 删 `cityless` / `hasPendingSpawn` / `freshSeats`；出局只留 `standard` 且 ≥3 人时；`nextSeat` 的空壳跳过和 `isEliminated` 合并成一处；`onlyGoals` 的「目标方出局」改用 `stillStands`（`isEliminated` 在关卡里恒 false）；守住城门改 `onlyGoals` | 删完跑 3.5 那批测试确认没退化 | **完成**（2026-12-18；tsc 绿、`test:rules` **1517** 全绿、`test:ui` **483** 全绿） |
| 4. `hidden` → `addSeat` | `SeatInit` 加 `units`/`cityEra`；事件 `addSeat` 带 `city`/`cityEra`/`units`；黄雀改写（`count 2` + 事件 `addSeat` 带城/铁器时代/5 兵）；删 `hidden` 全链路（`seats.hidden`/`isHiddenSeat`/`deploySeat`/`levelState.hidden`）；肉鸽 2.0 的中立席位改 **`seats.state`**（三态 `SeatState`，见 §四·补） | 黄雀实机：第 8 次行动 C 带着铁器城 + 5 个兵登场 | **完成**（2026-12-18；tsc 绿、`test:rules` **1519**（+2 条新测试）、`test:ui` **483** 全绿、`test:rogue` 全过；2026-12-19 补三态 `SeatState`：`passive` → `state`） |
| 5. 登记 3 套 manual 入口 | `outcomeOf`（肉鸽）/ `runGodFight`（上帝）/ `settleStage`（远征）各加一句「走 manual，不走 checkWinner」；`GUIDE-LEVEL-AUTHORING.md` 第 7 节改新口径 | 文档 + 注释 | **完成**（2026-12-19；3 处注释 + 指南 2.4/2.5/3/6/7/8/12 节全部改到新口径） |
| 6. 全量 `ci` | 收尾验证 | 全绿 | **完成**（2026-12-19；`npm run ci` 退出码 0：tsc / lint:boards / test:rules 1519 / test:ui 483 / test:rogue / manual 无 diff / build） |

---

## 二、清点（改之前长什么样）

### 2.1 一个核心入口，9 层判断叠在一起

所有对局走 `rules.ts` 的 `checkWinner`（约 5045 行），按顺序：

```
① holdWinner 早退 → 不判（肉鸽撤离用）
② godMode 早退 → 不判（沙盒）
③ 关卡挑战「丢城即败」(loseOnCityLost)
④ 事件判的胜（levelState.decided）
⑤ 关卡 goals（组内 and / 组间 or）
   └ 目标都没成时：onlyGoals → 只判「目标方全灭」这一种
⑥ 扩展包的特殊胜利（hooks.checkWinner，目前没人用）
⑦ 默认胜负：占光敌对城 或 清光敌对单位 → 只剩一队
```

**根子**：「输」从来不是一条规则，而是「对方判赢」或「自己被判出局」的副作用。

### 2.2 各模式的胜负规则

| 模式 | 赢怎么定 | 输怎么定 | 特殊之处 |
|---|---|---|---|
| 标准战役 2 人 | 占光敌对城 或 清光敌对单位 | 反过来 | 用户定的「或」 |
| 标准战役 ≥3 人 | 同上 + 同队按队算 | 无城无兵 → `isEliminated` | 唯一走这条的模式 |
| 关卡 | `goals` 或事件 `win` | 默认走 ⑦；写 `onlyGoals` 只认目标 | 24 关里 19 关写了 goals |
| 教程 4 关 | 同关卡 | 同关卡 | 要分步引导 |
| 无双 6 关 | `musouDefense` 生成的 4 条 goals | 同上，`onlyGoals: true` | 守军可复活 |
| 上帝模式 | **没有**（`checkWinner` 返回 null） | 无 | 停止条件是 `main.ts` 的 `runGodFight` |
| 肉鸽守城 | **没有**（`holdWinner`） | 无 | `outcomeOf`：战斗单位打光=输 |
| 远征搜掠 | 撤离成功 | `settleStage` 里 `winner !== 玩家` | `keepPlaying` 抹掉 winner 再恢复 |
| 考试 | `examId` 早退 | 无 | 评分不在引擎里 |

### 2.3 三个补丁（删）

| 补丁 | 现在用来干嘛 | 为什么删 |
|---|---|---|
| `cityless` | 关卡设计上本来无城的席位（如 4-2a 的 A），告诉引擎「没城合法」 | 只有标准模式要求双方有城；关卡走 `goals`，不关心城 |
| `hasPendingSpawn` | 守城关援军还没来，别提前判死 | 只在标准模式判「占光/清光」，关卡不判 |
| `freshSeats` | `addSeat` 中途加席位默认无城无兵，不加豁免会被立刻判死 | 出局只在 `standard` ≥3 人里判，用不到 |

### 2.4 4 套入口

| 入口 | 在哪 | 管谁 |
|---|---|---|
| `checkWinner` | `rules.ts:5045` | 核心 |
| `outcomeOf` | `roguelike/battle.ts:1184` | 肉鸽守城 |
| `runGodFight` | `main.ts:9981` | 上帝模式 |
| `settleStage` | `core/roguelike/runner.ts:362` | 远征搜掠 |

### 2.5 已查出来的真问题：`assassinate` 没进 `onlyGoals` 的「目标方」集合

`rules.ts` 的 `onlyGoals` 分支只收有 `seat` 字段的 goal（`takeCity`/`gold`/`escort`/`survive`/`waxBelow`），
`assassinate` 只有 `winner`/`loser` 没 `seat` → 被漏掉。对只有 assassinate 目标的 `onlyGoals` 关
（2-4、3-4、4-4、无双 6 关），「目标方全灭 → 判对手赢」这条**永远不生效**。
（第 2 步拆 kind 时一并解决。）

---

## 三、`MatchOutcome` 枚举（第 1 步）

由 `config` 推导，**存进 `state`**（存档派生量，迁移里补），`checkWinner` 只读它，
不再自己读 `godMode / holdWinner / examId / level / extractZoneId`。

| 枚举值 | 由来 | 胜负规则 |
|---|---|---|
| `standard` | 普通战役（2 人 / ≥3 人） | 占光敌对城市 **或** 清光敌对单位；同队按队算 |
| `goals` | 关卡 / 教程 / 无双 | 只按 `goals`；**没写 `onlyGoals`** → 目标成立优先、不成立走 `standard` 兜底；**写了 `onlyGoals`** → 只认 `goals` + 「目标方出局→对手赢」 |
| `manual` | 上帝 / 肉鸽守城 / 远征 / 考试 | `checkWinner` 返回 null，外部结算 |

推导优先序：`godMode` → `holdWinner` → `examId` → `extractZoneId` → `level` → `standard`。
「≥3 人」不进枚举——它只是 `standard` 内部的一条（见 §五）。

---

## 四、`killTarget` / `keepTarget`（第 2 步）

现在 `{ kind: 'assassinate', winner, loser, unitType }` 一种写法同时表达两件事，≥3 人局会歧义。拆开：

| 新 kind | 含义 | 判定 | 2 人局等价于 |
|---|---|---|---|
| **`killTarget`** `{ seat, unitType }` | **把对手**的这个兵种打光 → `seat` 赢 | 除 seat/队友之外的席位都没了这个兵种 | 旧 `winner = 我` |
| **`keepTarget`** `{ seat, unitType }` | **`seat` 自己**的这个兵种死光 → 那一席输，其他席位继续打 | `seat` 没了这个兵种 → `seat` 输 | 旧 `winner = 敌` |

**`keepTarget` 多人局口径（用户 2026-12-18 拍板）**：只判**这一席输**，其他席位继续战斗决出后续胜负。
不凭空给某个对手判赢。实现：这一席记进 `s.out`（和认输同一口径，`isEliminated` 认它）；
两人局里 seat 输了自然只剩对手 → `keepTargetWinner` 返回对手。

**12 处旧 assassinate → 新 kind 的对照**：
- `main-01-ford`（winner B, loser A, archer）→ `keepTarget { seat: A, unitType: archer }`
- `main-02-counter` → `killTarget { seat: A, unitType: knight }`
- `main-ch2-01-recon` → `killTarget { seat: A, unitType: archer }`
- `main-ch2-04-stronghold` → `killTarget { seat: A, unitType: harbinger }`
- `main-ch3-04-chase` → `killTarget { seat: A, unitType: fugitive }`
- `main-ch4-01-contact` → `killTarget { seat: A }`
- `main-ch4-04-iron-dock` → `killTarget { seat: A, unitType: boat_boss }`
- `musou-defense` 两条：守军 `keepTarget { seat: A }` / 来敌 `killTarget { seat: A }`
- `tutorial-crossing` → `keepTarget { seat: A, unitType: archer }`；`tutorial-build` / `tutorial-supply` → `killTarget { seat: A }`
- 内置 demo 关（`level:behead` 守将、邪龙 `corpse-emperor`）→ `killTarget { seat: A, … }`

**`validateLevel` 不再认 `assassinate`**（未知 kind 报错，列出 `killTarget / keepTarget`）。
`keepTarget` 的 `seat` 也进了 `onlyGoals` 的"目标方"集合（否则无双守城 A 的兵打光判不出输）。

---

## 五、删三个豁免 + 出局只在标准模式 ≥3 人（第 3 步）

- `cityless`（`seats.cityless` / `Seat.cityless` / `stillStands` 那句 / `setup.ts` 跳过）→ **删**
- `hasPendingSpawn`（`stillStands` 那句 + 函数）→ **删**
- `freshSeats` / `isFreshSeat`（`addSeat` 不再塞）→ **删**
- 出局（`isEliminated`）只留 `standard` 且 ≥3 人时：「无城无兵」就是「占光城+清光兵」的自然结果，不再单列
- `nextSeat` 的空壳跳过 与 `isEliminated` 合并成**一处**判据
- 认输/弃权（`hasQuit`）照旧：任何模式都算退出

---

## 六、`hidden` → `addSeat`（第 4 步 · 黄雀）

黄雀现在用旧的 `seats.hidden` + `deploy` 事件（散在 4 个文件、6 处判断）。改成 `addSeat`：

```
删：seats.hidden: ['C']、deploy.C、cityEra: { C: 2 }
addSeat 加三样能力：city（已有）、cityEra、units（新增）
事件写法：
{ kind: 'addSeat', seat: 'C', controller: 'ai', priority: -1,
  city: { x: 12, y: 12 }, cityEra: 2,
  units: [ {type:'spearman',x:10,y:11}, ... ] }
```

删掉：`seats.hidden` / `isHiddenSeat` / `deploySeat` / `levelState.hidden`、`setup.ts` 5 处、`level-lint` 3 处。

**实际做的（2026-12-18）**：
- 黄雀改成 `seats: { count: 2, ai: ['B'] }`，`arrive` 事件的 `do` 写 `addSeat`（city 12,12 / cityEra 2 / 5 个铁器兵）；
  `seats.cities.C`、`cityEra.C`、`deploy.C` 删掉。`doctrine C` 同事件里——校验要把「本事件 addSeat 的席位」算合法（`validatingJoinSeats`）。
- 「已坐」判定：`addSeat` 校验要求 seat 不在 `seated`（`seats.count` 展开那几家）里。
- **肉鸽 2.0 的中立单位原来也用 `hidden`**（代码生成的关卡 `makeLevel` 里写 `hidden: ['C']`，让 C 不占回合）——
  删 hidden 后临时改 `seats.passive: ['C']`（布尔 / 数组）；**2026-12-19 用户拍板收成三态**：
  `SeatState = 'active' | 'passive' | 'dormant'`，关卡写 `seats.state: { C: 'passive' }`（`Seat.state` / `SeatInit.state` / `LevelSeats.state`）。
  - `active` 正常；`passive` 不占回合；`dormant` 是**预留的中间态**：平时 passive，**一被打整席转 active**（`hurtUnit` 里 `wakeDormantSeat`，只认真的掉血、不是自损）。
  - `seatStateOf(s,p)`（不写 = active）、`isPassiveSeat`（`!== 'active'`）；`nextSeat` / `checkWinner` 的 inPlay 照旧走 `isPassiveSeat`。
  - 肉鸽的 `battle-screen.ts` 席位栏隐藏、`battle.ts` 的席位数计数跟着从 `seats.state` 读。
- UI：`level-seats.ts` 的「中途才登场」复选框删掉；`level-events.ts` 的 `deploy` 动作换成 `addSeat`（下拉列「还没坐的席位」）；
  `setup-panel.ts` 的提示改为扫事件里的 `addSeat`。
- `level-lint`：删「未登场席位没人叫它上场」；`addSeat` 的 `units` 也走 `checkUnits`（nearby 口径）。
- 适配的测试：迟到登场两条（`test-rules`）、黄雀 probe 段、精英关「无城席位」→ 城数 0、事件面板选 5/6 席（count 4 + addSeat）、「晚登场开关」→ 没有。
- 新增 2 条规则测试（`addSeat` 带城/时代/兵、`passive` 不轮不参与胜负）。

---

## 七、3 套 manual 入口登记（第 5 步）

不合并（判定标准本来就不同），但每套在源码里加一行注释登记「走 manual，不走 checkWinner」：
`outcomeOf`（肉鸽守城）/ `runGodFight`（上帝）/ `settleStage`（远征）。

`GUIDE-LEVEL-AUTHORING.md` 第 7 节改成新口径（`killTarget` / `keepTarget`、`onlyGoals`、
城市不再是胜负前置条件）。

---

## 八、已拍板的决定（2026-12-18）

1. 按**规则枚举**（`MatchOutcome`）走，不是把 9 层 if 原地理一理。
2. 关卡**保留**「没写 `onlyGoals` 就走兜底」。
3. `keepTarget` 多人局只判这一席输，其他席位继续打。
4. `assassinate` 拆成 `killTarget` / `keepTarget`；黄雀用的 `deploy` 事件 `city`/`cityEra`/兵全写在事件里。
5. `cityless` / `hasPendingSpawn` / `freshSeats` 全删；「出局/移除席位」只留标准模式 ≥3 人。
6. 3 套 manual 入口不合并，只登记。
7. `hidden` 这套旧机制用 `addSeat` 替换（黄雀是唯一用户；查过了）。

---

## 九、收尾（2026-12-19）

- 六步全部完成并合入 `main`；`npm run ci` 全绿（tsc / lint:boards / test:rules **1521** / test:ui **483** / test:rogue / manual 无 diff / build）。
- 多出来的两件事：
  - **肉鸽 2.0 的中立单位**：第 4 步删 `hidden` 时发现的第二个用户（代码生成关卡里的 `hidden: ['C']`），
    先临时改 `seats.passive`，2026-12-19 收成三态 **`SeatState = 'active' | 'passive' | 'dormant'`**
    （`seats.state: { C: 'passive' }`；`dormant` 预留：平时 passive、被打转 active）。
  - **`assassinate` 的旧写法**：`GUIDE-LEVEL-AUTHORING.md` 全部改到新口径（不止第 7 节——2.4/2.5/3/6/8/12 里的
    `cityless` / `hidden` / `deploy` / `say` 也一起改了）。
- `docs/ROADMAP.md` 已登记「胜负条件重构 ✅ 六步全部做完」；`PLAN-SEAT-TURN-2026-12-18.md` 9.5 的 8 条遗留已标注处理情况。
