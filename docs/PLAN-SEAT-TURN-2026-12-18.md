# 席位与回合流转重构（2026-12-18 · 草稿）

**这份文档只定方向、划边界，不写代码。**
目的：把「阵营写死、回合数把敌方回合也算进来、收容物靠挂别人名下活着」这三件事一次理顺。

---

## 一、进度表

| 步骤 | 要做什么 / 处理什么问题 | 如何验收 | 状态 |
|---|---|---|---|
| 0. 回合计数：加 `round` 与 `seatTurn` | 新增 `s.round`（走完一圈 +1）与 `s.seatTurn[席位]`（每个人自己的第几手）；把「等 N 回合」「第 N 回合起血战」「冷却/到期/回血」改读这两个；`s.turn` 降成「行动序号（版本号）」，只给回放、乐观锁、战报流水用，不再参与判定 | `tsc` 绿 + `test:rules` 全绿；3 人局里血战按「轮」触发（不再被 2 人局的 50 触发）；收容物「3 个自己方回合」与 `seatTurn` 一致；老存档没 `round` 也能读（只写在 `save-migrate.ts`） | 完成（`round/seatTurn` + 血战改读 `round` + v14→v15 迁移；其余按「自己回合」计数的地方已在第八节收口） |
| 1. 席位表数据化（行为零变化） | 新增 `s.seats: Seat[]`，`Seat = { id, controller, priority, team, color }`；`seatsOf(s)` 从它派生；2/3/4 家配置只是填一张默认表；`playerCount` 变成兼容输入、不再是唯一真相 | `tsc` 绿 + `test:rules` 全绿（1482 条一条不改）；2/3/4 家对局行为与改前一致（快照对比） | 完成 |
| 1b. `controller` 能指名「谁」（被 1 收尾时补） | `SeatController = { kind:'human', playerId } \| { kind:'ai', engine?, level? }`；联机里「某个玩家」= 座位/令牌（token 不进存档）；`isAiSide` 读席位表的 controller（保留 `config.aiSeats`/`aiOpponent` 老路）；`aiControllerOf(s,p)` 读「哪版 AI」 | `isAiSide` 在 human/ai 两种 controller 下判对；`aiControllerOf` 读得出 engine/level；老存档没有 seats 时 `isAiSide` 仍按 `aiSeats` 判 | 完成 |
| 2. 优先级轮转 + 中途加席 | `nextSeat` 改为按（优先级降序，id 升序）取下一个，跳过出局/隐藏席位；加 `addSeat`（关卡事件/扩展动作把新席位加进 `s.seats`）；加 `removeSeat`（出局语义挪到席位，不再绑 `PlayerId`） | 新席位默认无城无兵、参与轮转；中途加入的席位按优先级自然轮到；`test:rules` 全绿 + 一个「两家局中途加第三家」的回归用例 | 完成 |
| 3. 收容物切到独立席位、清理绕法 | 收容物各占一个席位（彼此天然互打、同类同席天然互不打）；去掉 `uncontrolled` / `canHitAllies` 的必要性；把「玩家回合开头跑」与「AI 接管层」两份自动行动逻辑收成一份；AI 补「非作战席位不造兵、不升级」 | 收容物在独立席位下行为与现状一致（对照测试）；`uncontrolled`/`canHitAllies` 只剩兼容读取；`test:rules` 全绿 | 部分完成（已落：`sameTeam` 认席位 team、setup 把关卡 teams 写进 Seat.team、`abilityApi.addSeat` 统一入口、**出场钩子收口** `fireUnitSpawnedForNew`（关卡摆兵/造兵也触发 `onUnitSpawned`，修「关卡放雕像没美术」）、独立席位 3 条规则测试；「生成时找/建自己席位」已由 **3.2 + 3.3** 落回；**还差**：去 `canHitAllies`/`uncontrolled`、合并两份自动行动逻辑、AI 不造兵——见 11.2） |
| 3.2 席位 id 开放（原第 4 步上半，提前） | 把 `PlayerId` 从 `'A'..'F'` 放开到「够用即可」（见第十节，**推荐方案**：先扩到字符串集合、槽位扩容，暂不做任意动态创建）；`Record<PlayerId,…>` 改 `Record<string,…>` / 派生；`PLAYER_ORDER` 不再当唯一真相；座位 id 的来源统一走 `seatsOf(s)` 与席位表 | `tsc` 绿 + `test:rules` 全绿；4 收容物 + 3 玩家（7 席位）能同时坐进一局不炸；老存档/AI/UI 不回归 | 完成（`PlayerId = string`；`PLAYER_ORDER` 降为默认表；`angled-board` 颜色表 / `reports-digest` 求和改 `Record<string,…>`；`main.ts` 托管与上帝模式 / `resources.ts` 资源快照 / `space-age.ts` 在途火箭改为按 `seatsOf(s)` 遍历；新增 7 席同局测试；`test:rules` 1498 全绿、`test:space`/`test:net`/`test:ui`/`test:boot`/build 通过） |
| 3.3 收容物「生成时找/建自己席位」落回（接 3.2 后） | 把 3 步撤掉的 `onUnitSpawned`「找/建独立席位 + 改 `u.owner`」逻辑加回来；上线前先解决「4 收容物 + 3 玩家 = 7 席」超 6 座上限；每收容物一席 | 关卡放雕像后 `u.owner` 是它自己的席位、有美术；同类同席天然不打、异类天然打（对照测试） | 完成（`abilityApi.adoptContainmentSeat`：生成时找 `@<兵种>` 席位、没有就 `addSeat` 开一个、把 `u.owner` 改过去（幂等，`custom['containment:seat']`）；收容物 `onUnitSpawned` 接上；顺带修 `setup.ts` 的 `startingPool` 没过滤 `summonedOnly`（开收容包建局 A/B 白送一只雕像）；`settlePocketDecay` 改为只在恐怖老人自己席位的回合结算；新增 6 条规则测试；`test:rules` 1504 全绿、`test:ui`/`boot`/`space`/`net`/build 通过） |
| 3.5 胜负目标翻转（把「无城无兵=出局」从默认改回例外） | **默认胜利目标**改成「占领全部城市 / 清理干净所有敌对阵营的城市和单位」；`isEliminated` 只留「退出/出局」语义（不再是无城自动判负的触发器）；**「无城又无兵 → 移除这个席位」只在「≥3 席的战役模式」里生效**（用 `removeSeat`）；其余模式（上帝、关卡、肉鸽…）一律按各自胜利目标，不再出现「无城直接判负」 | `test:rules` 全绿；两人战役占光对方城 / 清光对方兵才算赢；≥3 席战役无城无兵自动移除席位的回归；上帝/关卡/肉鸽不再被「无城」误判；`cityless`/`freshSeats` 不再参与胜负（详见第九节） | 完成（**遗留待办：胜负判断整套迟早要再过一遍（2026-12-18 用户：先放到待办里）——见 9.5**）。**2026-12-18 晚修正**（用户补充口径）：「占领全部城市 **或** 清理干净所有城市/单位 满足其一就赢」——`stillStands` 改为 `有兵 且 有城`（cityless 席位只看兵）；教程局加 `onlyGoals`（破城不算赢、重建占领才算）；一批只测机制、清空单位的测试改用 holdWinner 跳过胜负；`isCampaignMode`/`isCampaignMulti` 新增；`isEliminated` 只认认输 + ≥3 席战役无城无兵；`checkWinner` 默认胜负改成「占光敌对城 + 清光敌对单位」（非上帝/非 holdWinner/非考试）；`nextSeat` 跳「无城无兵也没援军」的空壳（godMode 豁免、freshSeats 豁免）；删了无用的 `canRecoverCityWith`；`retireLostSeat` 改看 `isActiveCity`；教程局补 `takeCity(capture)` 目标；改了一批老测试（`isEliminated`/胜负口径）守新规则；新增 3 条 3.5 规则测试；`test:rules` 1507 全绿、`test:ui` 483、`test:boot`、`test:rogue`、`test:space`、`test:net`、build 通过） |
| 4. 动态席位 / 任意创建（可后置） | 战斗**中途**加一个新阵营且能带兵入场：`deploy` 任意时刻给新席位放城/放兵；UI 画新颜色；战报按新席位过滤；`checkWinner`/`sameTeam` 认新席位；席位 id 完全任意字符串、想加多少加多少 | 中途加入的新阵营能正常行动、能被打、能结算胜负；`test:rules` + `test:ui` 全绿 | 未完成（**下一步**；详见 11 节交接说明） |

---

## 二、最终图景（用户 2026-12-18 定的目标）

玩家或 AI 控制一个**席位**；席位是数据，字段包括：

- `id`：是谁（一局内唯一）
- `controller`：谁在操作它（某个玩家 / 某个版本的 AI）
- 行动优先级：一个回合里**数字大的先动**；数字相同再比 `id`
- 队伍：同一队伍无法相互攻击
- 阵营颜色：可以指定；不写就是灰色
- ……以后还能往上加字段

**回合流转**：开始回合 → 优先级高的席位先动 → 依次结束回合 → 全部动完后**回合数 +1**。

带来的好处（也是改造的理由）：

- 战斗过程中**加入新阵营**成为可能；
- 每种收容物可以**单独一个阵营**——天然不会内部攻击、天然攻击所有其他人；
- 不再需要专门写「中立不中立」这件事；
- 一局出现 10 个阵营也能按顺序执行。

---

## 三、现状有什么（2026-12-18 核对）

**阵营是写死的固定座位。**
- `PlayerId = 'A' | 'B' | 'C' | 'D' | 'E' | 'F'`（`src/core/types.ts:19`），`PLAYER_ORDER` 固定 6 个。
- 一局坐几家由 `config.playerCount` 决定：`seatsOf(s) = PLAYER_ORDER.slice(0, playerCount)`（`types.ts:31`）。**开局钉死，中途加不了人。**
- 唯一能「中途登场」的是关卡隐藏席位（`seats.hidden`）：开局不占回合、不算出局，靠 `deploy` 事件上场；但**只有关卡**能用。

**「回合」只有一个 `s.turn`，每次换手就 +1**（`rules.ts` 的 `doEndTurn`：`s.turn += 1`）。
- 所以两人局里 A 结束（+1）、B 结束（+1），「第 3 回合」其实是 A 的第二手。
- `s.turn` 数的是**行动次数**，不是「轮」。要算「我的第几个回合」，现在没有现成的数；`bloodTurnOf` 只能拿 `人数 / 2` 去缩放一个 50。
- 收容物里**算得对的地方都是自己攒计数**：雕像复活每自己回合 `ticks + 1`、蜡像增殖用 `wax:prolif`。**凡是用 `s.turn` 做「等 N 回合」的，都沾了「别人的回合也数进去」这个错。**

**收容物不是中立。** 它们挂在 A/B 名下，靠三样各写一遍的绕法：
- `uncontrolled`（不受玩家控制，只听自己的单兵 AI）
- `canHitAllies`（能打自己人）
- `sameTeam`（「敌我」判据，只认 `owner`）
—— 于是「不是我的兵、却能打我」要到处补判断。

**规模（改动面）**：`rules.ts` 里读 `.owner` 192 处；`sameTeam(` 33 处；`s.current` 66 处；`seatsOf(` 在 16 个文件里；`Record<PlayerId,…>` 68 处。

---

## 四、要提前定下来的几件事

1. **`s.turn` 的语义**
   `s.turn` 保留为「行动序号 = 版本号」：只给回放、乐观锁、战报流水用，不参与任何判定。判定一律改读 `s.round`（轮）或 `s.seatTurn[id]`（我的第几手）。

2. **席位的 id 是固定 6 槽还是开放集合**
   - 只扩到 `'A'..'Z'`、`playerCount` 放开 → 改动较小；
   - 真正开放（任意字符串、想加多少加多少）→ 68 处 `Record<PlayerId,…>` 都要变 Map/Record<string>，颜色/名字/联机座位改按 id 查。
   建议先走**中间路**：`PlayerId` 扩到字符串、`playerCount` 降成兼容输入；**第 4 期再放开任意席位**。

3. **优先级同值比 id**：`nextSeat` 在「存活且参与轮转」的席位里，按（priority 降序，id 升序）取下一个。

4. **队伍与颜色**：`sameTeam` 从 `config.level.seats.teams` 改为读席位的 `team`；没有 `team` 就按「各自一队」（= 谁都能打谁）。颜色按 `Seat.color`，缺省灰。

---

## 五、每期要动哪里（给动手的人查）

**第 0 期（回合计数）**
- 加 `s.round`：`doEndTurn` 末尾判断「走完一圈」再 +1。
- 加 `s.seatTurn[id]`：轮到自己时 +1。
- 改读这两个的地方：`bloodTurnOf` 及血战那几条钩子（`expansions.ts:2115-2125`）、`level-challenges` 的 `max`/`check.turn` 门槛、`grantTempAbility`/`patchTerrain` 的 `until`、`revealed.until`、技能冷却 `skillCd` 的 −1（`turnStartSkills` 里本来就按自己回合减，不用动）、`action-points` 的 `ledgerTurn`、肉鸽 `raid.nextWaveTurn`、收容物的 `pocketNextPulseTurn` 与孽蜥「下一回合 +1」的 `pending.turn`。
- 老存档兼容只写进 `src/core/save-migrate.ts`：没有 `round` 就按 `turn / seatsOf.length` 补。
- **把第 8 节（求余湊回合）彻底收口**：`Math.floor(s.turn / seatsOf(s).length) % 2` 这类、`s.turn >= 50` 这类、
  `pending.turn` 这类老写法，在这一步全部换成读 `round`/`seatTurn`——**不要等重构全部做完再回头做**（见第十节：它和 3.2 的 ID 开放互相卡，越晚改越乱）。

**第 1 期（席位表）**
- 新增 `s.seats`；`seatsOf` 读表；`config.playerCount` 保留为输入，由开局生成默认表时使用。
- 不删任何旧接口，行为一个字不变。

**第 2 期（优先级轮转 + 加席）**
- `nextSeat` 改排序；新增 `addSeat` / `removeSeat`。
- `deploySeat` 的思路可复用（它已经在做「把隐藏席位叫上场」），但要从「关卡专用」放宽成「任意时刻」。

**第 3 期（收容物独立席位）**
- 收容物不再挂 A/B 名下；`sameTeam` 天然成立 → 可逐步删除 `uncontrolled` / `canHitAllies` 的特判（先并存验证，再删）。
- 两套自动行动逻辑（`rules.ts` 的 `runUncontrolledForTurn` 在玩家回合开头跑；`unit-ai-turn.ts` 的 `primeUnitClaims` 在 AI 席位跑）收成一份。

**第 3.2 期（席位 id 开放，原第 4 期上半）**
- `PlayerId` 从 `'A'..'F'` 放开到字符串；`PLAYER_ORDER` 只当「默认表」不再是唯一真相；
  `Record<PlayerId,…>` 全部改 `Record<string,…>` 或派生（`seedsOf`/`seatsOf` 给出当前席位，别的地方按席位表查）。

**第 3.3 期（收容物生成时找/建自己席位）**
- `onUnitSpawned` 里「找自己席位、没有就 `addSeat`、改 `u.owner`」加回来；上线前解决超 6 座上限。

**第 4 期（动态席位 / 任意创建）**
- `deploy` 能在任意时刻给新席位放城/放兵；UI 颜色、战报过滤、`checkWinner`/`sameTeam` 认新席位；
  席位 id 完全任意字符串、想加多少加多少（不再靠扩容）。

---

## 六、已知的坑（动手前看）

- **颜色 / 名字 / 存档 / 联机**：现在都按 `PLAYER_ORDER` 的位置推；席位有 `color` 后要改成按 `id` 查。
- **`Record<PlayerId,…>` 68 处**：`PlayerId` 一改开放字符串，tsc 会把该改的地方顶出来——按这张清单走。
- **AI 的「谁是敌人」**：`ai.ts` / `ai-v3.ts` 现在按 `owner !== me` / `enemySeats` 推导；有「队伍」后要改成 `!sameTeam`，否则同队互相打分、互相当敌人。
- **`isEliminated`**：出局语义要挪到席位上（无城/无兵/隐藏），别继续绑在 `PlayerId` 上。
- **「回合」和「轮」不能混**：能看见玩家界面上「第 N 回合」指的是 `round`，日志/回放里「第 N 手」指的是 `turn`。

---

## 七、不做的事

- 不把 `'N'` 塞进 `PlayerId`（旧方案 C 已否）。
- 不碰 v4（`src/core/v4/`）。
- 不为了好看批量改测试；测试只守规则，不钉数值和文案（见 AGENTS.md 二·二）。

---

## 八、待办：把「求余湊回合」全部揪出来重构成 `round`

> 用户 2026-12-18：「查清楚哪些以前的代码实际上需要 round 的效果、却迫不得已改成了 turns 求余的地方，
> 我觉得这些地方应该挺多，甚至还有应该求余但是忘记求的地方，留个代办以后查了全部重构成 round。」

**状态：完成（2026-12-18 · 排法 A 里 3.2 → 3.3 → 3.5 之后的这一轮：8.1 盘点 → 8.2 A/B → 8.3 C 清点 → 8.4 C 改完 → C6 窗口模型）。
验收：`test:rules` 1514 全绿；`test:ui` 483、`test:boot`/`test:rogue`/`test:space`/`test:net`/`vite build` 通过；
只剩 C3（revealZone 没有 owner，暂按轮）待用户确认口径，见 8.4 末尾。**

要查三类：

1. **该用 `round` 却写成 `turn` 求余的**——典型是 `Math.floor(s.turn / N) % 2` 这种「两人局里看起来等于轮」的写法；
   它的毛病是：三人四家局、隐藏席位、有人出局之后，除法里的 N 和实际坐席对不上，结果静默错位。
   已知一处：`ai-v3.ts:7571` 与 `7605` 的 `Math.floor(s.turn / Math.max(1, seatsOf(s).length)) % 2`
   （用 `seatsOf(s).length` 硬凑"轮"——`seatsOf` 是 `playerCount`，不是实际轮转的席位）。
2. **该求余却忘了求的**——把 `s.turn` 直接当「第几轮」用（`s.turn >= 50` 当"第 50 轮"之类），
   两人局碰巧对、三人四家局提前一半触发。已知几处：`bloodTurnOf` 用的是 `人数 / 2` 去放大 50（是"凑"，不是"算"）。
3. **按「行动次数」数却该按「自己回合数」的**——冷却、到期、回血这类：`tempAbilities.until`、`terrainPatches.until`、
   `revealed.until`、`skillCd`、`ledgeTurn` 的 `turn - 1` 兜底等（第 0 期只先接 `round/seatTurn` 供新代码用，老的一处一处改）。

**做法（做完一轮再更新这张表）**：

- 列出清单：文件:行 + 现在写的什么 + 应该是什么 + 为什么；
- 每处补一条「规则测试」守住「三人局也按轮触发」；
- 全部改成读 `s.round` / `s.seatTurn[id]`，删掉求余的凑法；
- `test:rules` 全绿后，把本节状态改成「完成」。

### 8.1 盘点结果（2026-12-18，只查不改）

> 扫了 `src/core/`（跳过 `v4/`）里所有 `s.turn / state.turn` 的用法，按三类分。
> **`turn` 有正当用法**（战报的 `turn` 字段、`seenAt`、`bornTurn` 比较、`capturedTurn`、「这一手一回合一次」的
> `skillTurn === s.turn` / `reactedTurn === s.turn` / `ferryBoostTurn === s.turn`）——这些**不是 bug**，不动。
> 下面只列**疑似该按轮 / 该按自己的回合、却按行动次数**的。

#### A 类：该用 `round` 却用 `turn` 求余 / 除

| 文件:行 | 现在写的 | 语义 | 问题 |
|---|---|---|---|
| `ai.ts:5039` | `Math.floor(s.turn / Math.max(1, seatsOf(s).length)) % 2` | 「攒钱相位」：两人局里让先手/后手轮流进入紧缩期 | `seatsOf(s).length` 是**开局席位数**，3/4 人局或有人出局后除数是错的；应该是 `s.round % 2` |
| `ai.ts:5073` | 同上（回收续攒的那一处） | 同上 | 同上 |
| `ai-v3.ts:7571` | 同上 | 同上 | 同上 |
| `ai-v3.ts:7605` | 同上 | 同上 | 同上 |
| `armor-expansion.ts:598` | `state.turn % spec.every !== 0`（母舱每 `every` 回合放一架） | 「每 N 个自己的回合放一次」 | 用行动序号取模 = 全局节拍；3 人局每 3 次行动才碰到一次 2 的倍数 → 错位。应按**自己的回合**（`seatTurn[owner] % spec.every === 0`） |
| `timeline.ts:341` | `s.turn % every !== 0` | 时间轴「每 N 回合采一帧」 | 是「按行动序号采样」的刻意设计（抽稀），**保留**；但要在注释里写明它按行动不按轮（现在没写） |
| `cultivation/hooks.ts:1226` | `Math.floor(state.turn / 5)` | 苍蜣登阶：每 5 回合一次检定 | 同上：按行动序号分批；3 人局变成每 1.6 轮一次。待确认「5 回合」是全局还是自己的 |
| `unit-ai-core.ts:1356` | `Math.floor((s.turn - 1) / span) % 2`，`span = 2 * 走完全程步数` | 巡逻 AI 往返 | `span` 写死了 ×2（两人局的假设），3 人局 ↔ 轮换对不上。应按 `s.round` 奇偶 |
| `seasons/climate.ts:57` | `seasonOf(turn) = SEASON_ORDER[floor((n-1)/SEASON_TURNS) % 4]` | 季节：每 `SEASON_TURNS` 回合换季 | 季节是**全局天气**，按行动序号也算合理（谁是先手不影响换季）；待确认要不要按轮 |
| `seasons/field.ts:757` | `TUNING.gust[floor((turn-1)/2) % len]` | 阵风节拍 | 同季节：全局节拍，待确认 |

#### B 类：该求余 / 该按轮却忘了（把 `s.turn` 直接当「第几轮」用）

| 文件:行 | 现在写的 | 语义 | 问题 |
|---|---|---|---|
| `expansions.ts:1796` `bloodTurnOf` | `round(BLOOD_TURN * n / 2)` | 血战门槛（2 人 50 / 3 人 75 / 4 人 100） | **第 0 期已改成 `bloodRoundOf()` + `state.round`**（`expansions.ts:2132-2142` 全部读 `state.round`）。`bloodTurnOf` 保留给老测试，新代码不许再用 |
| `rules.ts:4861` | `if (s.turn < goal.untilTurn) return null`（`survive` 目标） | 关卡「守到第 N 次行动」 | 字段名/文案就是「第 N 次行动」（`level.ts:673` 写「N 次行动」），**是行动次数，按 turn 正确**；但若日后要让玩家理解为「轮」需换 `round` |
| `rules.ts:4872` | `if (s.turn < goal.afterTurn) return null`（`waxBelow`） | 收容第 2 关「到第 N 次行动时蜡像少于 X」 | 同 survive：写作「次行动」，按 turn 正确 |
| `ai.ts:6823` / `ai-v3.ts:9792` | `s.turn >= 20` | AI「僵持」判定的门槛：前十个回合没接触不算僵持 | 两人局下 20 行动 = 10 轮，3 人局下 20 行动 ≈ 6.6 轮 → 门槛被「提前」到更早。应改 `(s.round ?? 0) >= 10` |
| `roguelike/runner.ts:189` `nextWaveTurn` | `state.turn >= raid.nextWaveTurn`，每次 +6 | 搜打撤的波次 | 搜打撤是 2 人局（A vs B），按行动序号 = 2 倍轮数——**先确认**它想表达的是「6 次行动」还是「3 轮」 |
| `roguelike/runner.ts:549` `MIN_EVAC_TURN = 5` | `state.turn < 5` | 「第 5 回合起才能撤」 | 同上一行：两人局下 5 行动 = 2.5 轮（文案写「第 5 回合」）→ 语义待确认 |
| `level-challenges.ts:643/673/679/755` | `state.turn > check.turn` / `turn <= max` / `t <= state.turn` | 关卡挑战的「步数/回合」门槛（`maxTurns`、`musouPeakBy`） | 文案有「步」（`剩 N 步`）→ 作者语义是**行动次数**；若玩家理解成轮需改文案。**先按行动次数保留** |
| `expansions.ts` 血战 2132-2142 | 已改 `state.round` | — | ✅ 已完成 |

#### C 类：按「行动次数」计时，却该按「自己的回合数」

| 文件:行 | 现在写的 | 语义 | 问题 |
|---|---|---|---|
| `rules.ts:345-347` `grantTempAbility` | `until = s.turn + turns` | 临时能力持续 `turns` | `turns` 按行动序号算；3 人局「5 回合」变成 1.6 轮。应改 per-seat（存 `{ until: { seat: turn } }`）或按 `round` |
| `rules.ts:371` `patchTerrain` | `until = s.turn + turns` | 临时地形（林海）持续 `turns` | 同上 |
| `rules.ts:6567` `revealZone` | `until = s.turn + turns`（默认 1） | 点亮持续「回合」 | 注释自认「turns=1 覆盖两个行动序号，两家局正好一个轮次」——**两人局专属假设**。3 人局 turns=1 只覆盖 1/3 轮 |
| `fog.ts:148` / `query.ts:445` / `rules.ts:10075` / `rules.ts:10556` | `r.until >= s.turn` | 上面三个 until 的读法 | 跟着上面一起改 |
| `fog.ts:148` `revealed.until` | — | — | 同上 |
| `hazard.ts:169` / `rules.ts:1443` | `t.until > s.turn` | 临时能力是否生效 | 同 `grantTempAbility` |
| `rules.ts:402/415` `expireTemps` | `p.until > s.turn` | 到期回收（**每个席位回合开始都跑**） | 因为 `turnStartSkills` 每次切人跑一次而 `until` 是全局行动序号 → 3 人局里确实会「提前」到期 |
| `rules.ts:9910-9913` `skillCd` | `cd - 1` 每自己的回合 | 技能冷却 | **按自己回合正确**（`turnStartSkills` 只对 `u.owner === p` 跑）——不是 bug，仅记录「这里是按自己回合」 |
| `action-points.ts:307` `ledgerTurn` | `u.owner === s.current ? s.turn : s.turn - 1` | 行动点账本按「这一手」记 | 是「每手一本账」的设计（不是按轮）；3 人局下 `s.turn - 1` 是「上一个行动者的位置」= 不是他自己上一手 → **会读错**：应改 `s.seatTurn[u.owner]`（自己第几手）或 `lastActedTurn[u.owner]` |
| `heat.ts:116/142` | `s.turn - 1` | 热度按上一手取 | 同 ledgerTurn：`s.turn - 1` 假设“上一手是对方” → 3 人局错。待查 |
| `space/missile.ts:292/330` | `state.turn - 1` / `bornTurn` | 导弹自毁 / 年龄 | `bornTurn` 比较（`age = turn - bornTurn`）→ 按行动数（接受）；`fireTurn = turn - 1` 同 heat |
| `space/space-age.ts:788` | `state.turn - 1` | 上一手记录 | 同 heat |
| `dark-turmoil-packs.ts:3346` `retreatUntil` | `state.turn + WITHDRAW_TURNS` | 撤退持续 | 同 grantTempAbility |
| `dark-turmoil-packs.ts:8266` `doomAt` | `state.turn + STELE_DOOM_TURNS` | 石碑倒计时 | 同 |
| `roguelike/runner.ts:184-191` | `state.turn + 2` / `+ 6` | 波次间隔 | 同 B 类 nextWaveTurn |
| `cultivation/skills/tianyan.ts:79` | `s.turn - save.turn` | 天眼「 wiped 了多久」 | 同 |
| `containment/lizard/ai.ts:213` | `c.state.turn <= pending.turn` | 孽蜥「下一回合 +1」 | 是「下一次行动」的自增（`pending.turn` 记的是触发时的 turn）→ 两人局 = 下一手；3 人局 = 下一手仍是别人…**待确认** |
| `rules.ts:5635` / `9738` | `{ ..., turn: s.turn }` | 记「最后行动那一步」的快照 | `turn` 作版本号（正当用法） |
| `rules.ts:9769` `s.fallen` | `r.turn >= s.turn - 1` | 阵亡记录保留「最近两手」 | 按行动数（上个行动者）；3 人局下会漏掉自己上一手 → 待查 |
| `containment/elder/pocket.ts:124` | `if (s.turn < b.pocketNextPulseTurn) return` | 口袋脉冲节拍 | `pocketNextPulseTurn` 是 `s.turn + N` 的写法 → 同 B 类 |
| `level-challenges.ts:755` `withinTurns` | `t <= state.turn && state.turn - t < check.withinTurns` | 挑战窗口 | 同 maxTurns：按行动还是按轮待确认 |
| `ai-plan.ts:533/668/697` | `turn < until` / `until <= turn` | AI 计划冷却 | AI 自己的节拍（每手一跑），按行动数可接受 → **不算 bug**，记录 |
| `v5/tasklines.ts:143` | `s.turn + LINE_SPAN` | v5 任务线期限 | v5 自己的（且不是本次重构对象） |
| `draft.ts` | `s.turn` 相关 | 选卡轮次 | 待查 |

#### 8.1 汇总（一眼看）

- **确定要改**（有明显「多人局就错」的）：`ai.ts:5039/5073`、`ai-v3.ts:7571/7605`（`s.round % 2`）；
  `armor-expansion.ts:598`（`seatTurn[owner] % every`）；`unit-ai-core.ts:1356`（`s.round`）；
  `ai.ts:6823`/`ai-v3.ts:9792`（`s.round >= 10`）；`action-points.ts:307` `ledgerTurn`；
  `heat.ts:116/142`、`space/missile.ts:292`、`space/space-age.ts:788` 的 `s.turn - 1`（多人局读错）；
  `rules.ts:345/371/6567` + `fog/query/hazard/expireTemps` 的 `until` 体系（改成按自己的回合或按 round）。
- **待确认语义（要问用户）**：`level-challenges` 的「步/回合」；`reveled.until` 的「亮几回合」；
  `roguelike` 的「第 5 回合起能撤」「波次 +6」；`seasons` 的季节/阵风节拍（全局 or 按轮）；
  `cultivation/hooks.ts:1226` 的「每 5 回合」；`lizard/ai.ts:213` 的「下一回合」；`fallen` 的「最近两手」；`draft.ts`。
- **确认不是 bug（不动）**：战报 `turn` 字段、`seenAt`、`bornTurn` 比较、`capturedTurn`、
  `skillTurn === s.turn`、`reactedTurn === s.turn`、`ferryBoostTurn === s.turn`、`skillCd` 每自己回合 −1、
  `timeline` 采样、`ai-plan` 冷却、`survive/waxBelow` 的「次行动」、`maxTurns`（暂时）。

> 下一步：按「确定要改」逐条改 + 补「三人局也按轮触发」的规则测试。

### 8.2 已改（2026-12-18 第一轮：A + B 的「确定要改」）

**用户拍板**（2026-12-18）：「先改 A 和 B」「天气是要按照 round 计算的，季节也一样」「苍蜣登阶的「每 5 回合」也是 round」。
**C 类先不动**——等用户看完 8.3 的逐条说明再判断。

| 位置 | 改前 | 改后 |
|---|---|---|
| `ai.ts:5039/5073`、`ai-v3.ts:7571/7605` | `Math.floor(s.turn / seatsOf(s).length) % 2` | `(s.round ?? 0) % 2` |
| `armor-expansion.ts:598`（母舱召唤） | `state.turn % spec.every` | `(state.seatTurn?.[player] ?? 0) % spec.every` |
| `unit-ai-core.ts:1356`（巡逻往返） | `floor((turn-1)/span) % 2`，`span = 2×(1+ceil(…))` | `floor((seatTurn[owner]-1)/span) % 2`，`span = 1+ceil(…)` |
| `ai.ts:6823`、`ai-v3.ts:9792`（僵持门槛） | `s.turn >= 20` | `(s.round ?? 0) >= 10` |
| `cultivation/hooks.ts:1226`（苍蜣登阶） | `Math.floor(state.turn / 5)` | `Math.floor((state.round ?? 0) / 5)` |
| `seasons/climate.ts:55`（`seasonOf`） | 入参 turn，`floor((n-1)/SEASON_TURNS)` | 入参改成 **round**（语义不变，调用方传 round） |
| `seasons/view.ts:125`（`seasonLabel`） | 传 `state.turn` | 传 `state.round ?? 1` |
| `seasons/field.ts:675/756/757/492` | 温度季节基准 / 湿度季节 / 主导风 / 阵风 读 `s.turn` | 全部改读 `s.round`；阵风 `floor((round-1)) % len`（等价于原两人局 `(turn-1)/2`） |
| `seasons/index.ts:347`（顶栏徽章） | `seasonLabel(state.turn)` | `seasonLabel(state.round ?? 1)` |

连带改的测试（把 `s.turn = N` 的场景改成 `s.round = N` / `seatTurn`）：气候 3 条、苍蜣登阶 1 条、重装母舱 1 条、
巡逻 1 条、`weatherScene` 场景辅助；新增 5 条「三人局按轮」规则测试。
`test:rules` **1512 全绿**（+5）；`test:ui` 483、`test:boot` 通过。

### 8.3 C 类逐条清点（等你判断怎么改）

> 这一批都是**用行动序号（s.turn）记时间**的东西。两人局「1 手 = 0.5 轮」时看着正好，
> 3 人局就会错位。下面每条写清：**它是什么、现在怎么算、改成什么、改了对谁有影响**。
> 你圈选哪几条要改。

| # | 位置 | 这是什么 | 现在怎么算 | 三人局会怎样（错在哪） | 建议改成 |
|---|---|---|---|---|---|
| C1 | `rules.ts:345` `grantTempAbility` + `:339` `abilitiesOf` | 给一个单位**限时能力**（如精灵女王「林海」给友军 5 回合「穿林」） | `until = s.turn + turns`，之后每处判定 `t.until > s.turn` | 「5 回合」= 5 次行动 → 3 人局只撑 1.6 轮 | 按**自己的回合数**：存 `{ until: {seat: 自己第几手} }`，或按 `round` |
| C2 | `rules.ts:371` `patchTerrain` + `:402` `expireTemps` | 把一片格子**临时改成地形**（林海变森林），到期还原 | 同上 `until = s.turn + turns` | 同上 | 同上 |
| C3 | `rules.ts:6567` `revealZone` + `fog.ts:148`、`query.ts:445`、`rules.ts:10075/10556` | 点亮一片区域（「视野照亮」），到 `until` 灭 | `until = s.turn + turns`（默认 1）；注释自认「turns=1 覆盖两个行动序号，两家局正好一个轮次」 | 3 人局下 turns=1 只覆盖 1/3 轮 → 灭得太快 | 按轮（`s.round + turns`）或按「自己回合」 |
| C4 | `rules.ts:1443` / `hazard.ts:169` | 临时能力是否还在生效（和 C1 同一个字段的读取） | `t.until > s.turn` | 同 C1 | 同 C1（一起改） |
| C5 | `action-points.ts:307` `ledgerTurn` | 行动点账本「这一手是第几手」：`mark.turn` 开账时存的是 `s.turn`（自己的手） | `u.owner===current ? turn : turn-1` | 3 人局下「上一手」不一定是对方 → 别人的账被读成「没开账」 | 改存 `seatTurn[owner]` 或直接比 `mark.seat` |
| C6 | `heat.ts:116/142` | 敌方回合挨打的「热度格子」：`heat[player][turn]` 记；`heatCells` 读 `s.turn - 1` | `String(s.turn - 1)` = 「上一次敌方回合」 | 3 人局下 `turn-1` 是另一个人的回合 | 要问**热度要读谁**：按轮/按席位 |
| C7 | `dark-turmoil-packs.ts:3346` `retreatUntil` / `:8266` `doomAt` | 撤退持续 / 石碑倒计时：`state.turn + N` | 同 C1 | 同 C1 | 同 C1 |
| C8 | `cultivation/skills/tianyan.ts:79` | 天眼回档：`wiped = s.turn - save.turn`（读「回档后过了几手」） | 差值 | 3 人局下「几手」变大 | 待定：这是显示文案用的数值 |
| C9 | `containment/lizard/ai.ts:213` | 孽蜥「下一个回合多打几刀」：`pending.turn` 记触发时 `s.turn`，`state.turn <= pending.turn` 则还不能转正 | 行动序号比较 | 「下一手」在 3 人局是别人的动作 | 按「它自己的下一手」→ `seatTurn` |
| C10 | `containment/elder/pocket.ts:124` | 口袋次元「10~20 回合后把所有非老人随机传回地球」：`pocketNextPulseTurn = s.turn + 10 + rand(11)` | 行动序号 | 3 人局下间隔变短（10 手 ≈ 3.3 轮） | 按轮或按自己回合 |
| C11 | `rules.ts:9769` `s.fallen` | 阵亡记录只留「最近两手」：`r.turn >= s.turn - 1` | 行动序号 | 3 人局下会漏掉自己上一手的 | 待定（要看 `fallen` 被谁读） |
| C12 | `rules.ts:5635` / `9738`、`seenAt`、`bornTurn` | 记「最后行动那一步」的快照 / 记忆里的看到时间 | `turn` 作版本号 | 这里 `turn` 就是版本号，**按行动数是对的** | 不动（已列「不是 bug」） |
| C13 | `v5/tasklines.ts:143/161/195/218` | v5 任务线「期限」`s.turn + LINE_SPAN` | 行动序号 | v5 自己的玩法（且不是本次重构对象） | 不动（待 v5 自己处理） |
| C14 | `draft.ts`（`s.turn` 相关） | 选卡轮次（待查） | — | — | 待查清后再说 |

**已确认「不是 bug，不动」的**（在同一次清点里核过）：
`space/missile.ts:292` 与 `space/space-age.ts:788` 的 `state.turn - 1` —— 那是「回合末钩子跑时 `turn` 已 +1，
所以回到开火那一手的号」（`firedTurn` 也是开火时的 `turn`），同一手比较，正确；
`skillTurn === s.turn` / `reactedTurn === s.turn` / `ferryBoostTurn === s.turn` 都是「这一手一次」，正确；
`skillCd` 每自己的回合 −1（`turnStartSkills` 只对 `u.owner === p` 跑），正确。

**要你定的三件事**：
1. C1/C2/C3 这一套 `until` 体系，改「按自己的回合」还是「按轮」？（能力/地形/照亮都是「持续 N 回合」）
2. C5/C6 的「上一手是谁」在 3 人局怎么算？
3. C8/C11 这类「差值/最近两手」是否也要跟着改？

**用户 2026-12-18 回复**：「1-4 是自己的回合；5 行动点这个扩展很久无人维护了，随便处理但写好注释；
6 应该是记录上个 round 里的所有非己方的攻击覆盖的格子，或许改动面还会大一些；7-9 都按自己的回合；
10 按「恐怖老人」的回合；11 应该是最近 2 回合；14 不清楚选卡为什么会遇上 turns，再查一下」。

### 8.4 C 类已改（2026-12-18 第二轮）

| # | 位置 | 改法 |
|---|---|---|
| C1 | `rules.ts:345` `grantTempAbility` / `:339` `abilitiesOf` | `until = ownTurnOf(s, u.owner) + turns`（`seatTurn`）；新加 `ownTurnOf(s, owner)` 小助手 |
| C2 | `rules.ts:371` `patchTerrain` / `:402` `expireTemps` | 加可选 `owner` 参数（林海传 `c.self.owner`）；`terrainPatches` 每条记 `owner`；到期按 `ownTurnOf(s, p.owner)` 判 |
| C3 | `rules.ts:6567` `revealZone` + `fog.ts:148` / `query.ts:445` / `rules.ts:10097·10578` | reveal 没有「谁的回合」可指（关卡事件）→ 按**轮**（`s.round`）；`until = round + turns`，各处读 `until >= s.round` |
| C4 | `rules.ts:1463` / `hazard.ts:169` | `t.until > ownTurnOf(s, u.owner)`（同 C1） |
| C5 | `action-points.ts:306` `ledgerTurn` | 非当前方改看 `mark.turn`（它自己开账那手的 `s.turn`）；没开账退回 `s.turn - 1`；注释写明「扩展很久无人维护」 |
| C6 | `heat.ts` 整个 | **窗口模型**（2026-12-18 用户二次确认）：`heat[X]` = X 的当前窗口 `Record<格, 次数>`（不按轮分层了）。X 结束回合 → `clearHeatFor(X)` 清空；其他 seat 攻击/溅射 → `noteHeatFrom(攻击方, …)` 记给**所有非攻击方席位**；X 第一次行动 → 界面收起（`heatDismissTurn`）。去掉了 `book` 参数。 |
| C7 | `dark-turmoil-packs.ts` `retreatUntil` / `doomAt` | 按 `seatTurn[owner]`：`retreatUntil = myTurn + WITHDRAW_TURNS`、`doomAt = seatTurn[unit.owner] + STELE_DOOM_TURNS`、判定同上 |
| C8 | `cultivation/skills/tianyan.ts` | `wiped = seatTurn[owner] - save.turn`；存点记 `seatTurn[owner]` |
| C9 | `containment/lizard/` `abilities·hooks·ai` | `onOwnAttackNoKill` / `flushNextTurnAttacks` 的 `atTurn` 改传 `seatTurn[owner]`；`ai.ts` 的 `pending.turn` 比较也改 seatTurn |
| C10 | `containment/elder/pocket.ts` `pocketPulseOf` / `pocketNextPulseTurn` | 按**恐怖老人席位自己的回合数**（`seatTurn['@horror-elder']`；没认领席位时退回 `s.turn`）；加 `elderTurnOf(s)` |
| C11 | `rules.ts:9770` `recordDeaths` + `rosterOf` + `ai/ai-v3/fantasy/skills` 的读点 | `FallenRecord.turn` 改存**轮**（`s.round`）；过滤 `r.turn >= (s.round ?? 1) - 1`（最近 2 轮） |
| C14 | `draft.ts` 的 `s.turn` 全是 `{ turn: s.turn, player, text }` 的**战报条目**（`LogEntry.turn`） | 不是「轮次」用途、是日志序号 → **不动**（确认不是 bug） |

连带改的测试：战况烈度 2 条（按轮改写）、林海 1 条（正常轮转让 `seatTurn` 涨）。
`test:rules` **1512 全绿**；`test:ui` 483、`test:boot`/`test:rogue`/`test:space`/`test:net` 通过。

**尚待确认**：C3 的 reveal 没有 owner，我先按「轮」处理（`until = round + turns`）；
如果你想要的是别的口径（比如按某一席自己），说一声再改。

**2026-12-18 晚 · C6 改回窗口模型**（用户：「某一方（称作 X）看到的格子应该是从上一个 X 点结束回合后
开始记录，直到 X 在本回合第一次行动前，其他 seat 攻击以及溅射覆盖的格子」）：
- `heat[X]` 不再按轮分层，直接是 X 当前窗口的 `Record<格号, 次数>`；
- X 结束回合 → `clearHeatFor(s, X)`；其他 seat 攻击 → `noteHeatFrom(s, 攻击方, x, y)`（记给所有非攻击方）；
- 去掉 `noteStrikeHeat` 的 `book` 参数；`noteHeatCell` / `noteHeat` 改成走 `noteHeatFrom`；
- 老存档旧形状（`heat[玩家][轮][格]`）读出时会被 `heatCells` / `heatTally` 的 `typeof === 'number'` 过滤掉；
- `main.ts` 的 `heatDismissTurn === state.turn` 正好对应「X 第一次行动前收起」，不用改。
- 改了 3 条战况烈度测试（改成窗口模型）+ 新增一条「三人局其他 seat 也看得到」。

> ✅ 第八节收口：A/B 改完、C 类 14 条按用户口径落定（C3 的 reveal 暂按轮，待用户确认）。

---

## 九、3.5 步：胜负目标翻转（2026-12-18 用户提出）

> 用户原话大意：这个「无城无兵自动出局」其实只是**战役模式多人游戏**这一个特定模式下才有的规则，
> 却污染了所有其他模式（上帝模式、关卡模式…）。以前用 `cityless` 打了个补丁——
> 实际上「无城市无兵自动移除席位」**才是那个补丁**，全反了。

### 9.1 想翻成什么样

- **默认胜利目标**：**占领全部城市**，**或** **清理干净所有敌对阵营的城市和单位**。
  （2026-12-18 用户补充口径：「占领了所有城市，或者清理干净所有城市或者单位，就能赢，
  不是非要把城市全占领并且把单位杀光。」——两条是**或**，满足其一就赢。
  「占领」= 重建废墟那一步；「清理」= 把城市打破了（不一定要后面再重建）。）
- **战役模式，≥3 席位开局**，有一条额外规则：**无城又无兵 → 移除这个席位**（就是现在这句，但只在
  「≥3 席的战役模式」里生效）。
- **其他情况下**：都按各自这一局的胜利目标走，**不会出现「无城直接判负」**。

### 9.2 现状（2026-12-18 查到的影响面）

- `isEliminated()`（`src/core/rules.ts:1049`）是**全局通用**的、不分模式：认「无城 → 出局」
  （有城席位没城就真；无城的靠 `cityless` 补丁「兵打光才输」）。**两人战役也用它**，没有任何人数区分——
  「占光城 / 灭光兵」的现实现就是靠它间接达成。
- 上帝模式 / 肉鸽是打补丁绕的：上帝模式 `godMode` 豁免（`rules.ts:1061` 直接 return false、`checkWinner` 也 return null）；
  肉鸽 `holdWinner` 豁免（`rules.ts:4950`）。
- 关卡模式：26 个关卡里 16 个用 `cityless`（12 个同时写 `goals`、3 个只写 `goals`、7 个两样都不写走默认胜负）。
- `checkWinner` 的默认结尾（`rules.ts:5110` 一带）用 `isEliminated` + `unitsOf` + `canPay` 组合判 alive——
  翻转时这段也要改写。
- `isEliminated` 18 处调用：`rules.ts` 13、`ui/panel.ts` 2（席位栏变灰 / 失去操作权）、`main.ts` 1、关卡 1、`level.ts` 1。
- 第 2 步为 `addSeat` 加的 `Seat.cityless` / `freshSeats` 也是给「无城=出局」打的补丁——翻转后可删或退化。

### 9.3 要做的四件（按此顺序）

1. **新增默认胜负目标**（`rules.ts` 的 `checkWinner`）：占光所有敌对城 / 清光所有敌对单位/席位 → 赢；
   不再靠 `isEliminated`。
2. **`isEliminated` 收口成「退出/出局」**：认输、城全毁（但不再当"自动判负的触发器"）；逐处调用改成正确语义
   （UI 的"变灰/只读"要重新想：无城不再是"出局"）。
3. **「无城无兵 → 移除这个席位」只在 ≥3 席战役里生效**：判 `playerCount >= 3` 且是战役（非关卡/非上帝/非肉鸽），
   命中就 `removeSeat`；其他模式一律按各局胜利目标。
4. **清理**：`cityless` 不再参与胜负；`addSeat` 的 `Seat.cityless` / `freshSeats` 退化成纯说明（或删掉）。

### 9.4 验收

- `test:rules` 全绿；
- 两人战役：**占光对方城**（或清光对方兵）就赢——不是两样都要做；
- ≥3 席战役：无城无兵自动移除席位（回归）；
- 上帝 / 关卡 / 肉鸽：不再被「无城」误判；
- `cityless` / `freshSeats` 不再参与胜负判定。

### 9.5 遗留待办：胜负判断整套迟早要再过一遍（2026-12-18 用户：「先放一放到代办里面吧」）

> 用户原话：「这些胜负判断的问题先放一放到代办里面吧，感觉迟早要重新处理一遍。」
> —— 3.5 的「或」语义修正后（`stillStands` 改成 `有兵 且（cityless 或 有运营中的城）`），
> 仍然有几处是**权宜**，不保证长期正确，记在这里以后专门翻：

1. **`isCampaignMulti` 的「≥3 席」口径**：现在按 `seatsOf(s).length >= 3` 算。加席位（`addSeat`）后
   席位表会变，一条「≥3 席」的规则可能中途被打破/满足。要想清是「开局席位」还是「当前席位」。
2. **「无城无兵 → 出局」只是判 `isEliminated`**，没有真 `removeSeat` —— 席位表里它还在（UI 能看见、`seatsOf` 还数它）。
   要不要真删席位、删了之后 `≥3 席` 判定怎么算，是个循环依赖，待想清楚。
3. **`nextSeat` 跳「空壳」+ `seatStillHolds` 不是胜负判定但和它耦合**：
   `isEliminated` 说「不算出局」，`nextSeat` 又说「无城无兵就跳过」——两套判据并存，容易再打架。
4. **`cityless` 豁免（`stillStands` 里「cityless 席位不看城」）**：是为了 4-2a 这类「本来没城的关卡席」打的补丁；
   它和「占光所有城市就赢」的关系需要再想：一个 cityless 席位如果还有兵，永远不算被占光。
5. **`stillStands` 的 `hasPendingSpawn` 豁免**（2026-12-06 加的）——「还有援军没来就活着」。3.5 之后还成立吗？
6. **`checkWinner` 的 `examId / holdWinner / godMode` 三个早退**：三个模式各有一句「不走默认胜负」，
   其实它们当初就是因为没地方放才写进来的。
7. **教程局 `onlyGoals`**：为了不让「破城」提前判赢，给它加了 `onlyGoals` —— 其他「破城即教学终点」的关卡
   是不是也要这样，得再查一遍。
8. **`retireLostSeat`（城被打光撤兵）**：现在看 `isActiveCity`；和「≥3 席战役无城无兵 → 出局」重叠，
   两者是不是一回事，待想。

**后续（2026-12-19）：这 8 条已由「胜负条件重构」处理**（`PLAN-WIN-CONDITION-2026-12-18.md` 六步全做完）：
① `isEliminated` 改成 `outcomeOf(s) === 'standard' && seatsOf(s).length >= 3`（口径换了，仍看当前席位表）；
② 仍不真 `removeSeat`（故意留的）；③ `nextSeat` 空壳与 `isEliminated` 合进 `canTakeTurn` ✓；
④ `cityless` 删掉、改看 `originOwner` ✓；⑤ `hasPendingSpawn` 删掉 ✓；⑥ 三个早退收进 `outcomeOf` 的 `MatchOutcome` 枚举 ✓；
⑦ 教程 `onlyGoals` 已有；⑧ `retireLostSeat` 删了 `hasPendingSpawn` 那行，仍是独立逻辑。

---

## 十、新的步骤顺序（2026-12-18 复盘后整理 · **待拍板**）

> 起因：走完第 2、3 步的过程中接连撞出四件事，原顺序（0 → 1 → 2 → 3 → 3.5 → 4）已对不上，
> 需要先把冲突摊开讨论，再定「要不要提前做」。
> 下面的「现状」都是这轮实测/查代码得到的。

### 10.1 过程中撞出的问题（按出现顺序）

1. **「无城无兵=出局」是全局默认**（`isEliminated` 不分模式），不是战役多人专属。
   → 第 3.5 步翻转。
2. **`cityless` / `freshSeats` 是补丁**：第 2 步做 `addSeat` 时，新席位默认无城无兵，`isEliminated` 立刻把它判死，
   只能加豁免。这本身就是「默认目标错了」的症状。
   → 由 3.5 彻底解决；3.5 之前**加新席位都会踩这个补丁**。
3. **收容物「生成时找/建自己席位」卡在 `PlayerId` 只有六座**（`A~F`）：
   4 收容物 + 3 玩家 = 7 席 > 6 座，`addSeat` 直接抛「没有空余的座位 id」。
   → 需要先开放席位 id（原第 4 步上半，拆成 **3.2**）。
4. **「生成时」钩子没口**（关卡里摆的雕像没美术）：`fireUnitSpawnedForNew` 已补。
   顺带发现：**「按行动次数当回合数」的凑法还在**——
   `ai.ts:5039/5073`、`ai-v3.ts:7571/7605` 用 `Math.floor(s.turn / seatsOf(s).length) % 2`
   硬凑「第几轮」；`seasons/field.ts:757` 把 `s.turn` 直接当轮次。

### 10.2 这些问题的先后依赖（谁卡谁）

| 卡点 | 被谁卡 | 解掉之后才能做 |
|---|---|---|
| 收容物独立席位（3 的剩余） | 需要「4 收容物 + 3 玩家 = 7 席」，座位要超过 6 | **3.2 席位 id 开放** |
| 3.5 胜负翻转 | 不卡 3.2；但它依赖 `removeSeat`（已落）+ 只在 ≥3 席战役生效 | 可以先做，但做完后 `freshSeats/cityless` 一删，3.2 之后的测试会变 |
| 第 8 节「求余湊回合」收口 | 不卡 3.2；但它影响「按轮触发」的语义，3.2 放开 id 后 `seatsOf(s).length` 不再等于实际轮转席位 | 最好在 3.2 前把主要几处先换掉，否则 3.2 后更乱 |
| 第 4 步任意动态席位 | 必须等 3.2 + 3.5 都稳 | 放最后 |

**一句话**：`3.2（id 开放）` 是收容物独立席位的前置；`3.5` 和 `第 8 节` 理论上可并行/先做，但都会改变「席位»和「轮」的语义。

### 10.3 新顺序（推荐，待拍板）

```
0（回合计数 round/seatTurn + 血战改 round + 迁移）           [进行中，主改动已落]
  → 1  席位表数据化                                         [完成]
  → 1b controller                                           [完成]
  → 2  优先级轮转 + addSeat/removeSeat                      [完成]
  → 3  收容物独立席位（已做 half 部分：sameTeam/addSeat/出场钩口）→ 暂停在「4+3 坐不下」  [部分完成]
  → 3.2 席位 id 开放（PlayerId 放开；先扩槽再谈任意字符串）  ← 解锁 3 的剩余
  → 3.3 收容物生成时找/建自己席位（接 3.2 落回）              [3 的收尾]
  → 3.5 胜负目标翻转（无城无兵只留给 ≥3 席战役）              ← 删 cityless/freshSeats 补丁
  → 8  求余湊回合收口（该用 round 的都换掉）                   ← 可与 3.5 调换
  → 4  任意动态席位（deploy 任意时刻 + UI 颜色 + 结算认新席位）← 最后
```

**两种排法，自己挑**：

- **排法 A（推荐）：3.2 → 3.3 → 3.5 → 8 → 4。** 先把「卡住收容物」的 id 放开，收容物独立席位落地，
  再翻胜负目标（这时 `cityless/freshSeats` 才真正能删），再收口求余凑回合，最后动态席位。
- **排法 B：3.5 → 3.2 → 3.3 → 8 → 4。** 先把「默认胜负目标」翻正，再开放 id。
  好处：3.2 之后写测试不用带着 `cityless/freshSeats` 补丁里的假设；坏处：3.5 要改 `isEliminated`/`checkWinner`
  和 18 处调用，面不小，会晚一点解锁收容物。

### 10.4 「要不要提前做」——直接回答

- **id 开放（3.2）不是「提前做第 4 步」，它本来是第 4 步的上半，现在只是拆出来提前**：
  因为「4 收容物 + 3 玩家 = 7 席」超过六座，没它做不了。**建议提前做**，且**只提前到「槽位扩容 / 字符串 id」这一档**，
  任意动态创建（第 4 步的完整版）仍留最后。
- **3.5 翻转**不依赖 3.2，但依赖「先想清楚胜负规则」，工作量中等；
  建议在 3.2/3.3 之后做（排法 A），或用户更看重语义正确就先做（排法 B）。
- **第 8 节**建议在 3.2 **之前**至少把已知 5 处 `ai.ts`/`ai-v3.ts`/`seasons/field.ts` 的求余改了，
  因为它会随 3.2 的「`seatsOf(s).length` 不再等于轮转席位数」而更难对。

> 规矩：用户拍板前**先别动代码**。先确认这段新顺序，再开下一期。

---

## 十一、交接（2026-12-18 晚 · 排法 A 走到了哪）

**一句话**：排法 A 的 `3.2 → 3.3 → 3.5 → 第八节` 四步都做完了并全绿；**下一步是第 4 步「动态席位」**（还没开始）。

### 11.1 本轮做完的（对照进度表）

| 步骤 | 结果 | 关键改动 |
|---|---|---|
| 0 回合计数 | ✅ | `s.round`（走完一圈 +1）、`s.seatTurn[席位]`（自己第几手）；`s.turn` 降成版本号；血战改读 round；v14→v15 迁移 |
| 3.2 席位 id 开放 | ✅ | `PlayerId` 改成 `string`；`PLAYER_ORDER` 降为默认表；7 席同局回归 |
| 3.3 收容物认领独立席位 | ✅ | `abilityApi.adoptContainmentSeat`（生成时找 `@<兵种>` 席位、没有就 `addSeat`、改 `u.owner`，幂等）；修 `startingPool` 没过滤 `summonedOnly`（开局白送雕像） |
| 3.5 胜负翻转 | ✅ | 默认胜负＝占光敌对城 **或** 清光敌对单位（`stillStands = 有兵 且（cityless 或 有城）`）；`isEliminated` 只留认输 + ≥3 席战役无城无兵；教程加 `onlyGoals` |
| 第八节 | ✅ | A/B 改 round/seatTurn；C 类按用户口径全改；C6 战况烈度改成「窗口模型」 |

**测试基线**：`test:rules` **1514** 全绿、`test:ui` 483、`test:boot`/`test:rogue`/`test:space`/`test:net`、`vite build` 通过。

### 11.2 还没做完 / 等你的

1. **第 4 步 动态席位**（未开始）：中途加阵营，`deploy` 任意时刻给新席位放城/放兵；UI 画新颜色；战报按新席位过滤；`checkWinner`/`sameTeam` 认新席位；席位 id 任意字符串。
2. **第 3 步剩下的清理**（做第 4 步前顺手）：去掉 `canHitAllies`/`uncontrolled` 的必要性；把两份自动行动逻辑（`runUncontrolledForTurn` 与 `primeUnitClaims`）合并成一份；AI 补「非作战席位不造兵、不升级」。
3. **C3 待你一句话**：`revealZone` 没有「谁的回合」可指（关卡事件），先按**轮**（`until = round + turns`）；要不要换别的口径？
4. **9.5 的 8 条胜负遗留待办**（你说迟早要重做一遍）：`isCampaignMulti` 的 ≥3 席口径、`cityless`/`freshSeats` 豁免、`hasPendingSpawn` 豁免、三个早退（examId/holdWinner/godMode）、教程 `onlyGoals`、`retireLostSeat` 与出局重叠等。
5. **上一轮遗留的行号是盘点时的**：A/B 改完后行号都漂了，清单以 8.2/8.4 的表为准，不要再按 8.1 里的行号找。

### 11.3 接手的规矩（别踩）

- 测试只守规则（AGENTS.md 二·二）；这次给一批「只测机制」的测试加了 `holdWinner: true`，别当它们是漏测。
- 加关卡/字段先看 `validateLevel` 白名单（AGENTS 七·加关卡/加字段的坑）。
- 别碰 `src/core/v4/`。
- 每次改完跑对应闸门，`test:rules` 是这一块的主闸。

---

## 十二、2026-12-23 落地：上帝模式多阵营（5/6 家随机图 + 阵营管理）

用户：「上帝模式没法以 3 家 4 家甚至更多家开局」「普通面板里那张『场上』却带上帝的撤走部队按钮，也看不到第三家之后的阵营；应该在上帝面板的『世界修改』页签下放阵营管理，可以撤走部队、删除阵营、增加阵营」。

- **5/6 家随机图可开局**：`generateMultiLayout` 的 `players` 收 `3|4|5|6`；5/6 家城位走**内切圆等分**（5 等分 72°、6 等分 60°、半径 0.40）；地貌不走四人图 90° 旋转，用 `paintBlobsForMany()`（每家 Voronoi 区里各撒一团天险 + 一团树林）；`setup.ts` 原先「5/6 家直接抛错」的分支删掉，改走 `generateMultiLayout`；开局面板人数按钮常驻 2/3/4/5/6，>4 时关双城并把棋盘抬到 20。
- **阵营管理（世界修改页第一张卡 `godSeatManageHtml`）**：按 `seatsOf(s)` 列**全部在场阵营**（名字 + 兵/城数），每行「撤走部队」（`god-clear` 改按 `data-side` 的真实席位 id）与「删除阵营」（`god-seat-remove`）；底部「增加阵营」（`god-seat-add`，`addSeatForGod` 取空座位 id，默认真人）与「改归属」（`god-seat-shift`）。沙盒函数在 `core/sandbox.ts`：`removeSeatWithThings`（清兵清城摘席，至少留两家）、`addSeatForGod`、`transferOwnership`、`rebuildCityFor`。
- **普通面板不再塞上帝按钮**：`godFieldHtml` 删除，`PanelInput.godField` 删掉；`god-clear` 的 `data-side` 按在场席位认（不再写死 `B/A`）。
- 开局面板：人数 > 2 时「对手」栏优先显示每席真人/电脑，且不再把「上帝模式」按钮藏掉（原来 `playerCount > 2` 就不摆）。
- 测试：`test:rules` 1827 全绿（新增 4 条：删除阵营、增加阵营、5/6 家开局、六人随机图能开）；`smoke-dom` 同步更新两处旧断言（人数按钮 3→5 档、三人局也摆上帝模式）；`test:css`、`draggable`(10)、`imperial-cloud`(12) 绿。
- 第 4 步「动态席位」的一小块（**上帝模式里**加/删阵营）由此落地；通用「战斗中途任意加席」仍留给第 4 步。
