# 回合流转 与 AI 行动：整体梳理（2026-12-22）

> 用户 2026-12-22：「不要专门打补丁，我们重新梳理一遍这个回合流转和 AI 行动，
> 因为收容物这里未来会有很多很多个有自己席位的东西，只补丁这一个没意义。」
>
> 这份文档只做两件事：**把现在这条路怎么走的讲清楚**（谁在什么时候被驱动、凭什么），
> 以及**列出按「很多收容物席」这个前提该统一改的地方**。范围只到"回合怎么轮、AI 谁来驱动"。

---

## 一、一句话全景

```
一次 END_TURN
   │  rules.ts · doEndTurn
   │   ├─ nextSeat(s, prev)         ← 谁下一手（按 priority 降序，id 升序；跳过 出局/passive/空壳）
   │   ├─ s.current = nextPlayer; s.turn += 1
   │   ├─ s.seatTurn[nextPlayer] += 1
   │   └─ 走完一圈？（wrapped）→ s.round += 1 → onRoundStart（地形级钩子）
   │
   └─ main.ts · dispatch 之后 → 看"现在轮到谁"决定是否驱动 AI
        ├─ 上帝模式：godAfterTurn / runGodFight 自己那一套（不看 isAiSide 的通常含义）
        └─ 普通对局：isAiSide(s, s.current) → runAiLoop → 逐手 runAiTurn（直到轮回到真人）
```

AI 行动的三个入口都落到同一个原子：`runAiTurn(token, budget, delay, stopWhen)`（main.ts）。
它的内部是：问引擎 `aiNextAction`（AI 层）→ 引擎第一行看**单兵接管层**（`unit-ai-turn.ts`：
`nextClaimedAction`，给写了 `aiProfile` 的兵用）→ 拿到动作 → `applyUnitAiAction` → 成功就记一步，
直到 `stepCap` 用完 / 引擎返回 null → 末尾 END_TURN。

三个入口：
| 入口 | 谁用 | 一局走几手 |
|---|---|---|
| `runAiLoop()` | 普通对局（`isAiSide(s, s.current)`） | 一直走到轮回到真人（或出错/暂停） |
| `runGodFight(mode)` | 上帝模式的「交给 AI · 一回合 / 打到全灭」 | 按 `turns < maxTurns` 逐手循环 |
| `runCommanderBatch/Resolve()` | 指挥官模式 | 按参谋部的槽位 |

外加两个"补一脚"的：
- `kickAiIfNeeded()`：入口处（换局/结束回合/回来等）检查「轮到 AI 就开跑」。
- `aiWatchdog()`：每 500ms 看「轮到电脑 + 局面 1.5s 没动」→ `kickAiIfNeeded()`。

---

## 二、席位是怎么流转的（rules.ts 的现状）

- **席位**：`s.seats: Seat[]`，字段 `id / controller / priority / team / color / state / custom`。
  `seatsOf(s)` 排序：priority 大的在前；同 priority 比 id。
- **下一手 `nextSeat(s, from)`**：从 `from` 往后找，`isEliminated`（认输/退出）跳过，
  `isPassiveSeat`（`state: 'passive' | 'dormant'`）跳过，`canTakeTurn`（上帝模式永远 true；
  否则 `seatStillHolds` = 有运营中的城 或有兵）为假也跳过。找不到就返回 `from` 自己。
- **`round`**：`wrapped = nextIdx <= prevIdx`（上一手在顺序里靠后、下一手靠前或相同 = 走完一圈）
  → `s.round += 1` → `runTerrainRoundStart`（地形级 `onRoundStart`，献祭池扩散/出收割者靠它）。
  **只剩一个席位能行动时，`nextSeat` 返回自己（`nextIdx === prevIdx`）→ 也算走完一圈 → round 每手 +1。**
  这是「一圈 = 把轮转顺序从当前位置走回自己」的直接推论，**不是 bug，别修**：
  一个席位时，它走的每一手本来就等于一整圈。
- **收容物席**：兵种在 `UnitTypeDef.seat` 声明；`onUnitSpawned` 里 `adoptContainmentSeat` 开席
  （`id = seat.key ?? '@'+兵种id`，`controller: { kind: 'ai' }`，`priority: -1`，`team = 席位id`）。
  同一只收容物的多个兵种要同席就写同一个 `key`（鸡人+卵）。

### 现在的问题（很多收容物席时会放大）

1. **只剩一席时 round 每手 +1 —— 这不是问题**（2026-12-22 我一度把它当 bug 改成"没换人不算一圈"，
   用户指出那是现有规则的合理推论、改反而是特例。已退回原样，本行保留作记录）。
   `onRoundStart` 跟着每手触发也是同一推论的后果，不是要单独堵的洞。
2. **收容物席在回合流转里会「轮到自己」，但没有"席位级的事"可做。**
   它们 `controller: ai` → `isAiSide` 为真 → 普通对局的 `runAiLoop` 会轮到它们并驱动；
   它们没城没兵招募，能做的只有「单兵接管层」（写了 `aiProfile` 的兵）。
   `nextClaimedAction` 若返回 null，引擎的 v3 会返回 null → `runAiTurn` 直接 END_TURN（空过一手，OK）。
   但**没有统一约定**：哪些兵是"收容物席的兵"、是不是只能用单兵 AI、能不能被 AI 的普通候选选中。
3. **收容物席让 `anyAiSide` 为真 → 顶栏「暂停 AI / 速度」在非上帝模式也是显示/隐藏的判据**
   （上帝模式里已单独藏掉，见 3ffdb35f）。未来很多收容物席时，"整局有没有 AI"和"真人自己能不能操作"要分开看。
4. **上帝模式的 AI 驱动和普通对局是两套**（`runGodFight` vs `runAiLoop`），共享 `runAiTurn`，
   但「谁有权限驱动」没有统一闸门：`aiWatchdog` / `kickAiIfNeeded` / `toggle-ai` / `ai-pause` 都可能
   在上帝模式的 `runGodFight` 跑着时插一脚（3ffdb35f 已把上帝模式的 `aiWatchdog` / `ai-pause` /
   `ai-speed` 堵掉，但这是逐个堵的，不是统一的「驱动权」）。
5. **收容物 AI 的注册 id 和兵种上写的 `aiProfile` 对不上会静默掉成"没自主行为"**
   （收割者：`aiProfile: 'reaper-stalk'` vs 注册 `'sacrifice-pool-reaper'` → `unitAiOf` 记一条
   `missing:` 告警后返回 null，兵就不动）。这种"字符串对不上"没有编译期/测试兜底。

---

## 三、按「很多收容物席」设想的统一做法（只列原则，逐项落）

### 3.1 走完一圈的判据（**保持原样，不改**）
`wrapped = prevIdx >= 0 && nextIdx >= 0 && nextIdx <= prevIdx`，**不区分是否换了人**。
- 只剩一席能行动时 `nextSeat` 返回自己 → `nextIdx === prevIdx` → 算一圈 → `round` 每手 +1。
  这是「一圈 = 从当前席位按顺序走回自己」的直接推论：只有一个席位时，它的一手就是一整圈。
  **不要加「`nextPlayer !== prevPlayer` 才算一圈」这类特例**（2026-12-22 试过，是错的）。
- 推论：`onRoundStart`（献祭池扩散/出收割者）在只剩一席时跟着每手触发，同属这个推论，不单独堵。
- 收容物席、未来再多的席位，都按同一个判据转，没有例外；要改也只在"轮转顺序"本身改（比如
  根本不让某类席位占轮转位），不在 wrapped 这个判据上打补丁。

### 3.2 「谁能驱动 AI」的统一闸门
- 一个地方判定"现在是不是由 AI 驱动当前这一手"：上帝模式看 `godRunning / godPassing`；
  普通对局看 `aiBusy() && !room && !watching()`；指挥官看 `commanderRun !== null`。
- 所有"补一脚"的地方（`kickAiIfNeeded`、`aiWatchdog`、toggle-ai、ai-pause、ai-speed 等）
  都先问这个闸门，**不要各自 `if` 一遍**。
- 补一脚只在"没有任何驱动在跑"时才动手（`runGodFight` 跑着时 `aiWatchdog` 不得 kick）。

### 3.3 收容物席的界定
- 收容物席 = `seat.custom['containment:seat'] === true`（`adoptContainmentSeat` 打标已有）。
- 收容物席的 AI：轮到它时，**只有单兵接管层**（`unitAiOf` 命中的兵）出动作；
  不参与普通 AI 的招募/升级/城市决策（本来它们也没城）。
- 单兵 AI 的 `aiProfile` 名字必须能在注册表里查到——**加一条测试/构建期检查**：
  收容包每个写了 `aiProfile` 的兵种，`unitAiProfileOf(aiProfile)` 必须非空。

### 3.4 上帝模式的工具栏 / 顶栏
- 上帝模式的速度/停止/暂停都在它的工具栏里；顶栏的「暂停 AI / 速度」在上帝模式一律不出现、
  也不响应（已做）。
- 判断顶栏那两颗按钮显隐的 `aiAny` 在上帝模式固定为 false。

---

## 四、这次动的点（对照）
| 项 | 文件 | 结果 |
|---|---|---|
| ~~`wrapped` 不把没换人当一圈~~ | `src/core/rules.ts` | **已撤回**（那是特例，破坏原语义） |
| 献祭池测试 fixture 恢复原样（`flat()`） | `scripts/tests/packs/sacrifice-pool.test.ts` | 已撤回 |
| 收割者 `aiProfile` 对上注册 id | `src/core/containment/sacrifice-pool/data.ts` | 已改（`REAPER_AI_PROFILE_ID`） |
| 收割者 AI：视野内无敌人随机游走 | `src/core/containment/sacrifice-pool/ai.ts` | 已改 |
| 单兵 AI `aiProfile` 必须有注册（测试） | `scripts/tests/packs/sacrifice-pool.test.ts` / `spiral-road.test.ts` | 新增 |
