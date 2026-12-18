# 席位与回合流转重构（2026-12-18 · 草稿）

**这份文档只定方向、划边界，不写代码。**
目的：把「阵营写死、回合数把敌方回合也算进来、收容物靠挂别人名下活着」这三件事一次理顺。

---

## 一、进度表

| 步骤 | 要做什么 / 处理什么问题 | 如何验收 | 状态 |
|---|---|---|---|
| 0. 回合计数：加 `round` 与 `seatTurn` | 新增 `s.round`（走完一圈 +1）与 `s.seatTurn[席位]`（每个人自己的第几手）；把「等 N 回合」「第 N 回合起血战」「冷却/到期/回血」改读这两个；`s.turn` 降成「行动序号（版本号）」，只给回放、乐观锁、战报流水用，不再参与判定 | `tsc` 绿 + `test:rules` 全绿；3 人局里血战按「轮」触发（不再被 2 人局的 50 触发）；收容物「3 个自己方回合」与 `seatTurn` 一致；老存档没 `round` 也能读（只写在 `save-migrate.ts`） | 进行中（已落 `round/seatTurn` + 血战改读 `round` + v14→v15 迁移；其余按「自己回合」计数的地方等第八节清单逐条改） |
| 1. 席位表数据化（行为零变化） | 新增 `s.seats: Seat[]`，`Seat = { id, controller, priority, team, color }`；`seatsOf(s)` 从它派生；2/3/4 家配置只是填一张默认表；`playerCount` 变成兼容输入、不再是唯一真相 | `tsc` 绿 + `test:rules` 全绿（1482 条一条不改）；2/3/4 家对局行为与改前一致（快照对比） | 完成 |
| 1b. `controller` 能指名「谁」（被 1 收尾时补） | `SeatController = { kind:'human', playerId } \| { kind:'ai', engine?, level? }`；联机里「某个玩家」= 座位/令牌（token 不进存档）；`isAiSide` 读席位表的 controller（保留 `config.aiSeats`/`aiOpponent` 老路）；`aiControllerOf(s,p)` 读「哪版 AI」 | `isAiSide` 在 human/ai 两种 controller 下判对；`aiControllerOf` 读得出 engine/level；老存档没有 seats 时 `isAiSide` 仍按 `aiSeats` 判 | 完成 |
| 2. 优先级轮转 + 中途加席 | `nextSeat` 改为按（优先级降序，id 升序）取下一个，跳过出局/隐藏席位；加 `addSeat`（关卡事件/扩展动作把新席位加进 `s.seats`）；加 `removeSeat`（出局语义挪到席位，不再绑 `PlayerId`） | 新席位默认无城无兵、参与轮转；中途加入的席位按优先级自然轮到；`test:rules` 全绿 + 一个「两家局中途加第三家」的回归用例 | 完成 |
| 3. 收容物切到独立席位、清理绕法 | 收容物各占一个席位（彼此天然互打、同类同席天然互不打）；去掉 `uncontrolled` / `canHitAllies` 的必要性；把「玩家回合开头跑」与「AI 接管层」两份自动行动逻辑收成一份；AI 补「非作战席位不造兵、不升级」 | 收容物在独立席位下行为与现状一致（对照测试）；`uncontrolled`/`canHitAllies` 只剩兼容读取；`test:rules` 全绿 | 部分完成（已落：`sameTeam` 认席位 team、setup 把关卡 teams 写进 Seat.team、`abilityApi.addSeat` 统一入口、**出场钩子收口** `fireUnitSpawnedForNew`（关卡摆兵/造兵也触发 `onUnitSpawned`，修「关卡放雕像没美术」）、独立席位 3 条规则测试；**暂停**：「生成时找/建自己席位」要开放席位 id，拆到 **3.2 步**；**还差**：去 `canHitAllies`/`uncontrolled`、合并两份自动行动逻辑、AI 不造兵——等 3.2 做完再回来） |
| 3.2 席位 id 开放（原第 4 步上半，提前） | 把 `PlayerId` 从 `'A'..'F'` 放开到「够用即可」（见第十节，**推荐方案**：先扩到字符串集合、槽位扩容，暂不做任意动态创建）；`Record<PlayerId,…>` 改 `Record<string,…>` / 派生；`PLAYER_ORDER` 不再当唯一真相；座位 id 的来源统一走 `seatsOf(s)` 与席位表 | `tsc` 绿 + `test:rules` 全绿；4 收容物 + 3 玩家（7 席位）能同时坐进一局不炸；老存档/AI/UI 不回归 | 完成（`PlayerId = string`；`PLAYER_ORDER` 降为默认表；`angled-board` 颜色表 / `reports-digest` 求和改 `Record<string,…>`；`main.ts` 托管与上帝模式 / `resources.ts` 资源快照 / `space-age.ts` 在途火箭改为按 `seatsOf(s)` 遍历；新增 7 席同局测试；`test:rules` 1498 全绿、`test:space`/`test:net`/`test:ui`/`test:boot`/build 通过） |
| 3.3 收容物「生成时找/建自己席位」落回（接 3.2 后） | 把 3 步撤掉的 `onUnitSpawned`「找/建独立席位 + 改 `u.owner`」逻辑加回来；上线前先解决「4 收容物 + 3 玩家 = 7 席」超 6 座上限；每收容物一席 | 关卡放雕像后 `u.owner` 是它自己的席位、有美术；同类同席天然不打、异类天然打（对照测试） | 完成（`abilityApi.adoptContainmentSeat`：生成时找 `@<兵种>` 席位、没有就 `addSeat` 开一个、把 `u.owner` 改过去（幂等，`custom['containment:seat']`）；收容物 `onUnitSpawned` 接上；顺带修 `setup.ts` 的 `startingPool` 没过滤 `summonedOnly`（开收容包建局 A/B 白送一只雕像）；`settlePocketDecay` 改为只在恐怖老人自己席位的回合结算；新增 6 条规则测试；`test:rules` 1504 全绿、`test:ui`/`boot`/`space`/`net`/build 通过） |
| 3.5 胜负目标翻转（把「无城无兵=出局」从默认改回例外） | **默认胜利目标**改成「占领全部城市 / 清理干净所有敌对阵营的城市和单位」；`isEliminated` 只留「退出/出局」语义（不再是无城自动判负的触发器）；**「无城又无兵 → 移除这个席位」只在「≥3 席的战役模式」里生效**（用 `removeSeat`）；其余模式（上帝、关卡、肉鸽…）一律按各自胜利目标，不再出现「无城直接判负」 | `test:rules` 全绿；两人战役占光对方城 / 清光对方兵才算赢；≥3 席战役无城无兵自动移除席位的回归；上帝/关卡/肉鸽不再被「无城」误判；`cityless`/`freshSeats` 不再参与胜负（详见第九节） | 完成（**2026-12-18 晚修正**（用户补充口径）：「占领全部城市 **或** 清理干净所有城市/单位 满足其一就赢」——`stillStands` 改为 `有兵 且 有城`（cityless 席位只看兵）；教程局加 `onlyGoals`（破城不算赢、重建占领才算）；一批只测机制、清空单位的测试改用 holdWinner 跳过胜负；`isCampaignMode`/`isCampaignMulti` 新增；`isEliminated` 只认认输 + ≥3 席战役无城无兵；`checkWinner` 默认胜负改成「占光敌对城 + 清光敌对单位」（非上帝/非 holdWinner/非考试）；`nextSeat` 跳「无城无兵也没援军」的空壳（godMode 豁免、freshSeats 豁免）；删了无用的 `canRecoverCityWith`；`retireLostSeat` 改看 `isActiveCity`；教程局补 `takeCity(capture)` 目标；改了一批老测试（`isEliminated`/胜负口径）守新规则；新增 3 条 3.5 规则测试；`test:rules` 1507 全绿、`test:ui` 483、`test:boot`、`test:rogue`、`test:space`、`test:net`、build 通过） |
| 4. 动态席位 / 任意创建（可后置） | 战斗**中途**加一个新阵营且能带兵入场：`deploy` 任意时刻给新席位放城/放兵；UI 画新颜色；战报按新席位过滤；`checkWinner`/`sameTeam` 认新席位；席位 id 完全任意字符串、想加多少加多少 | 中途加入的新阵营能正常行动、能被打、能结算胜负；`test:rules` + `test:ui` 全绿 | 未完成 |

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

**状态：待办（第 0 期之后专门做一轮，别和第 0 期混在一起）。**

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
