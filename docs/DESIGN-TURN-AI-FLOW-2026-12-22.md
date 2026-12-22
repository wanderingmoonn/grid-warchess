# 回合流转与 AI 行动：梳理与结论（2026-12-22）

> 起因：收容物以后会有很多个「有自己的席位」的东西，需要先看清回合怎么轮、AI 谁来驱动。
> **结论都在 §二**；§一 是现状速查。

## 一、现状速查

```
一次 END_TURN → rules.ts doEndTurn
  ├─ nextSeat(s, prev)     按 priority 降序、id 升序；跳过出局 / passive / 无城无兵（收容物席有兵就算）
  ├─ s.current = next；s.turn += 1；s.seatTurn[next] += 1
  └─ wrapped（nextIdx <= prevIdx）→ s.round += 1 → onRoundStart（地形级钩子）
之后 main.ts 看"轮到谁"决定是否驱动 AI：
  ├─ 上帝模式：godAfterTurn / runGodFight
  └─ 普通对局：isAiSide(current) → runAiLoop → 逐手 runAiTurn（直到轮到真人）
```

- AI 三个入口（`runAiLoop` / `runGodFight` / `runCommanderBatch`）都落到同一个原子 `runAiTurn`：
  问引擎 `aiNextAction` → 引擎先看**单兵接管层**（写了 `aiProfile` 的兵）→ `applyUnitAiAction` →
  直到步数上限 / 引擎返回 null → END_TURN。
- 收容物席：兵种在 `UnitTypeDef.seat` 声明，`onUnitSpawned` → `adoptContainmentSeat` 开席
  （`controller: { kind: 'ai' }`、`priority: -1`、`seat.custom['containment:seat'] === true`）。

## 二、已定口径（别再改）

1. **`wrapped` 保持原样**：`nextIdx <= prevIdx`，不区分有没有换人。只剩一席时 `nextSeat` 返回自己 →
   `nextIdx === prevIdx` → 算走完一圈 → `round` 每手 +1。**这是「一圈 = 从当前席位走回自己」的推论，不是 bug。**
   2026-12-22 试过加 `nextPlayer !== prevPlayer` 当特例，被用户否掉，已撤回。`onRoundStart` 跟着每手触发同属推论。
2. **上帝模式与普通对局的 AI 驱动分开**：上帝模式里顶栏「暂停 AI / 速度」不显示也不响应，
   `aiWatchdog` 不干；`runGodFight` 的 `finally` 一定复位 `godRunning`；令牌被抢时给 toast。
3. **上帝模式点结束回合**：当前方是收容物席（`isContainmentSeat`）→ 等价「交给 AI 一回合」（`runGodFight('round')`）；
   普通 AI 阵营（如海鳗光环新建的）不拦，直接翻过去。
4. **收容物单兵 AI 的自动行为**：收割者 = 视野内最近敌人打 / 追，没有就基于 `hashPick` 随机游走。
   兵种上的 `aiProfile` 名字必须能对到注册 id（对不上会静默掉成"不动"）。
5. **收容物席的兵**：轮到它时只走单兵接管层；普通 AI 的招募/城市决策不参与（本来也没城）。

## 三、留给后面的

- 若以后「很多收容物席」让「谁有权限驱动 AI」成为问题：统一一个闸门（现在上帝模式是靠逐个堵出来的）。
- `aiProfile` 写错没有编译期检查，只有测试兜底（`sacrifice-pool.test.ts` 有一条）。
