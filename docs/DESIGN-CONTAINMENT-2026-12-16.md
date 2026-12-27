# 「收容」扩展包 · 初稿（骨架已建）

> 2026-12-16 立项，分支 `feat/containment`。
> 这份是**骨架**：定位、边界、名字、第一只收容物已经定了；机制细节和每关玩法后面补。
> 进度一律看 `docs/ROADMAP.md`。

---

## 1. 定位（用户口述，原样记录）

- 和「黑暗动乱」扩展包**同一种东西**：一个扩展包，带一批单位，但它们**不能被造出来**。
- 内容是一系列**可怕的收容物**，是**敌人**（不是玩家能用的兵）。
- 用在**关卡模式**，每关怎么收容**不一样**。
- 玩家要**收容、控制**它们，**不是摧毁**它们。
- **战役模式开这个包没用**——因为兵种都不能造（不进产线、不进选卡池）。
- 收容物的行为模型用**单兵 AI**（和黑暗动乱同一思路）。
- 不能打死的原因**因兵而异**：要么后果很严重，要么**锁血**（打不死）。

## 2. 名字

**包名：`睁眼`**（id：`containment`）
来源是你给的那句话——「你会祈求神明的救赎吗？人类睁开了眼。」

- 选「睁眼」的理由：短（两个字）、好念、和"收容物"的神秘感对得上；
  `id` 仍叫 `containment`（类别名），存档、关卡 `require` 都用它。
- 备选（已否）：睁眼的时刻 / 神明的救赎 / 睁眼（收容）。
- 面板那句（`blurb`）：「一群可怕的收容物，只在关卡里出现，不能造。」
- 规则书那段（`summary`）：「收容物只能由关卡生成，不进货架、不进选卡池；
  开在战役模式里没有兵可造。它们各有自己的行为（单兵 AI），不能在关卡里被摧毁——
  要么后果很严重，要么打不死；玩家要收容、控制它们，而不是摧毁。」

## 3. 边界（这个包做什么、不做什么）

| 做 | 不做 |
|---|---|
| 一批**关卡才能遇到**的收容物单位 | 收容物不写进可造兵种（不出现在产线、选卡池、AI 采购表） |
| 收容物自己的行为（单兵 AI 表） | 不新增"阵营"这类核心概念——用现成的关卡席位 + 无城席位表达 |
| 每关自己设计的收容条件（关卡目标 + 事件） | 不为某一关写私有特例（目标/事件要通用） |
| 收容失败的后果（泄漏 / 暴走 / 判负）走通用钩子 | 不改核心规则去认识"收容"这个词 |

## 4. 现有能用的口子（已查过，开工前不用再查）

| 想要的效果 | 走哪里 | 备注 |
|---|---|---|
| 兵种**不可造** | `UnitTypeDef.summonedOnly: true` | 黑暗动乱 27 个兵全走这条；不进产线、不进选卡池、AI 不采购 |
| 关卡里**放**收容物 | 关卡 `deploy` 摆兵 / 事件 `spawn` | 已跑通，不需要新机制 |
| 收容物**有自己的想法** | `aiAutonomy: 1` + 兵种 `aiProfile` + `Expansion.unitAi` 表 | 黑暗动乱全部怪异都这么做；注意"架构教训"：别 import 会反向依赖 `expansions.ts` 的东西 |
| 禁掉收容物**自己的行动** | `aiAutonomy: 0`（或不写）→ 完全听全局 | 收容物如果是"被关着"的状态可用 |
| 某种**状态**（收容进度、压制） | `registerStatus({...})` 注册后写进 `Expansion.statuses` | 状态注册是全量的，不按扩展开关过滤（黑暗动乱同一写法） |
| **按格子触发**的效果 | `Expansion.marks`（格子留痕） | 投送圈、陷阱、收容力场 |
| **扣血前的拦截**（锁血 / 护盾） | `hooks.absorbDamage`、`onUnitDamaged` | 返回吸收量；"掉血之后"才能做的事放 `onUnitDamaged` |
| **不许下命令**（被收容/封印） | `hooks.canCommand` 返回一句给玩家的理由 | 移动/攻击/攻城/放技能/建造五个入口统一问 |
| 关卡判**收容成功** | `goals` 现有五种：`survive` / `escort` / `assassinate` / `gold` / `takeCity` | **"收容"这种新目标要新加**，沿用 12-08 加 `takeCity` 的做法：通用、不写特例 |
| 关卡只按目标判胜负 | `onlyGoals: true` | 防止普通"打光对手"提前结束收容关 |
| 没有城的一方（收容物那边） | `seats.cityless: ['C']` | 兵打光即出局——**注意**：这跟"收容物打不死"冲突，用之前要想清楚 |
| 关掉普通 AI 的插手 | 席位不加进 `seats.ai`，或 `ai: []` | 被 `aiProfile` 管住的兵会自己动 |
| 关卡**依赖**这个包 | 关卡 `expansions: { require: ['containment'] }` | 同 5-5「骨海」写法 |
| 远征/肉鸽里**关掉它** | 两张登记表：`src/core/roguelike/packs.ts`（`EXPEDITION_PACKS`）和 `src/roguelike/packs.ts`（`PACK_PLANS`） | 两道控制台护栏：不登记会点名（已在骨架里登记为"不支持/锁住"） |

## 5. 路线（骨架已建，下一步是雕像）

| # | 步骤 | 要做什么 | 怎么算做完 |
|---|---|---|---|
| ✅ 0 | 立项 | 建分支（`feat/containment`） | 分支已建、已推 |
| ✅ 1 | 名字 | 定为「睁眼」（id `containment`） | 本文第 2 节 |
| ✅ 2 | 空包骨架 | `src/core/containment-packs.ts`（2026-12-17 拆成 `src/core/containment/` 文件夹 + 根入口薄壳，见 `containment/README.md`）+ `expansions.ts` 登记 + 远征两表登记 + 骨架测试 | `test:rules`/`test:ui` 绿、`npm run manual` 出分册 |
| ✅ 3 | 第一只收容物「雕像」 | 数值：血 100 / 甲 100 / 攻 150 / 移 8 / 射 1 / 视 9 / 攻击 1 次；`summonedOnly`；能力「凝视」`statue-gaze` + 「超感知」`super-sense`；关卡 `deploy` 能摆 | 规则测试（`tests/packs/containment.test.ts`）：数值 / 被注视时移动力 0 / 不被注视能走 / 超感知视野不被丘陵挡 |
| ✅ 4 | 雕像的本能（单兵 AI） | 朝**自己视野内最近的目标**移动并攻击，**不攻击城市** | 测试：够不着先走后打 / 贴脸直接打 / 打最近的 / 视野里没人不动 / 只有敌方建筑时不动 |

> 注：「凝视」口径（作者 2026-12-16 澄清）：**被别人的视野罩住** → 移动力归 0（只要不是被城市 /
> 其他雕像的视野罩住，就能动）。判定：**敌方、非城市 / 非雕像的单位**，它自己的视野能罩住雕像
> （曼哈顿 ≤ 它的 `vision`、且视线没被遮挡）→ 被注视。实现：`containment/statue/gaze.ts` 的 `statueIsWatched`。
> 原来的「瞬间移动 + 扭断脖子」**暂缓**：这版先做成"普通移动 8 + 普攻 150"。
| ⬜ 5 | 收容物的"打不死" | 锁血 / 后果严重两套 | 规则测试：打不死，或打死了触发后果 |
| ⬜ 6 | 收容目标 | 关卡新目标（通用） + 判定 | 关卡里能写出"收容成功" |
| ⬜ 7 | 规则书 | `manualNotes` 写清每种收容物的本能 | `npm run manual` 产物一起提交 |

> 第 4 条的「注视」怎么算（谁看得见它、看得见＝注视？"被哪些单位盯着"）**还没定**，
> 那是具体问题，先记在坑里，别自己编。

## 6. 收容物

> 每定一只，记：名字 + 为什么打不死（"锁血"还是"后果很严重"）+ 它的本能（单兵 AI 一句话）。

| 名字 | 为什么不能打死 | 本能（它自己会干什么） | 备注 |
|---|---|---|---|
| **雕像**（第一只；id `statue`） | 待定（还没做） | **被别人的视野罩住时无法移动**（凝视：敌方非城市/非雕像单位的视野 ≤ 它 vision 且视线没被挡 → 移动力 0；自己有「超感知」视野不被挡）；**单兵 AI 朝自己视野内最近的目标移动并攻击，不攻击城市** | 数值：血 100 / 甲 100 / 攻 150 / 移 8 / 射 1 / 视 9 / 攻击 1 次；能力：凝视 + 超感知；「瞬间移动 + 扭断脖子」暂缓，先做成普通移动+普攻 |

## 7. 「收容」怎么在现有目标上表达（待定）

现有目标五种都不直接等于"收容"。候选做法（**选哪个要用户拍板**）：

- **A. 赶进某个区域**：像 `escort` 但方向相反——要求的是**敌人**被弄进某块区域。
- **B. 叠控制度**：给收容物挂一个状态，叠满就锁住；用 `UnitAi` + 状态表达。
- **C. 守住某个设施**：玩家守一个收容设施若干回合，收容物每回合往里冲。
- **D. 新目标类型**：加一种通用目标，和 `takeCity` 同一个做法。

## 8. 已知的坑 / 待确认

- **雕像的「凝视」**（2026-12-16 作者澄清后定稿）：**是"被别人的视野罩住"**——只要不是被
  城市 / 其他雕像的视野罩住，就能移动。判定 = 敌方（`!sameTeam`）、非城市 / 非雕像的单位，
  曼哈顿距离 ≤ 它自己的视野（`def.vision`），**且**它到雕像的视线没被地形/挡视线单位挡住
  （被挡住就看不见雕像 → 不算被注视）。实现：`containment/statue/gaze.ts` 的 `statueIsWatched`。
  另：原设计的「瞬间移动 + 扭断脖子」**还没做**（先普通移动 8 + 普攻 150）。
- **`cityless` 席位"兵打光即出局"**：收容物打不死就不会出局，但「把它引开」「让它走丢」之类的失败条件要另算；也别让普通胜负规则（打光对手）把收容关提前结束 → 记得 `onlyGoals: true`。
- **别在包里 import `unit-ai.ts` 这类会反向依赖 `expansions.ts` 的东西**（黑暗动乱 2026-11-18 的循环死过）——走 `Expansion.unitAi` 字段。
- **收容物血条特别长时**：先 grep `maxHp * 0.`，别让按比例的消耗（天气、维护费）把它秒杀（黑暗动乱 5x 那个坑）。
- **不可造 ≠ 不会出现**：`summonedOnly` 只是不进产线和选卡池；关卡 `deploy`、事件 `spawn` 照样能摆。
- **`test:rules` 的"不许是空包"护栏（2026-12-16 改过）**：原先只认 `hooks` / `units` / `unlockEra` / `presentationOnly`，
  现在**状态 / 单兵 AI / 格子留痕 / 能力**也算"干了事"（`scripts/test-rules.ts` 那条用例）。骨架期带着
  一个占位状态 + 一个空单兵 AI 表（`containment-placeholder`），做真兵时一起换掉。
- 先别碰主线：这是独立分支，跟 4 章的困难三星、第 5 章不抢道。

---

## 9. 雕像 · 「被打爆的代价：粉末雨」步骤文档（2026-12-16 定稿，**开工前**）

> 进度看本节开头的表（每做完一步改它）。为什么这么设计见 §7；口径是作者 2026-12-16 定的。

### 9.0 进度表

| # | 步骤 | 做什么 | 怎么算做完 | 状态 |
|---|---|---|---|---|
| **P0** | **通用字段：不受玩家控制 `uncontrolled`** | `UnitTypeDef` 加 `uncontrolled?: boolean`（默认假）。为真：玩家不能操作它——`commandBlockedBy` 对它的 `MOVE / ATTACK / SIEGE / HERO_SKILL / BUILD / USE_DEVICE / UNIT_ACTION` 一律拒（「XX不受控制」）；界面的「可动 N / 可动轮巡」也不计它。**23:50 补时序**：轮到**玩家席位**时（`doEndTurn` 尾部、切到 `nextPlayer` 之后），`runUncontrolledForTurn(s)` 在**玩家操作之前**先让这一方所有 `uncontrolled` 单位按 `aiProfile` 自动行动（内部走 `applyActionRaw(..., allowUncontrolled=true)`，玩家命令照旧被拒）。注入口：`unit-ai-turn.ts` 在模块加载时把 `uncontrolledClaimFor` 塞进 `registerUncontrolledUnitAi`（避免 rules ↔ unit-ai 循环） | 测试：开 `uncontrolled` 后玩家 `MOVE` 被拒；**玩家回合开始时它自己会动**（不被凝视→走了；被凝视→原地，玩家仍命令不了） | ✅ 完成（2026-12-16） |
| **P1** | **通用字段：友伤 `canHitAllies`** | `UnitTypeDef` 加 `canHitAllies?: boolean`（默认假）。为真：`attackableTargets`（可把自己人列进目标、但**永远不含自己**）/ `doAttack`（放行「不能攻击友军」）/ `splashVictims`（溅射波及自己人）三处放行；**默认别的单位仍不能打自己人**。**23:50 补副作用**：**友军也能把「带 `canHitAllies` 的单位」选为攻击目标**（`attackableTargets` 的 `targetIsHittableByAlly` + `doAttack` 的目标侧放行）——否则玩家没法处理「自己单位转化成的雕像」 | 测试：开了 → 自己人进目标表、能打中；没开 → 「不能攻击友军」；自己永远不打自己；**友军可选带 canHitAllies 的目标** | ✅ 完成（2026-12-16） |
| **P2** | **雕像开 `canHitAllies` + AI 打所有「非雕像非城市」单位** | 雕像 `UnitTypeDef` 加 `canHitAllies: true`；`statueTargets` 改为从 `s.units` 里筛：**不分敌我**、只排除 `type === 'statue'` / `category === 'building'` / 自己，仍限同图 + 视野 9 内。**新生成的雕像**不写死 `uncontrolled`（那是 P5 粉末雨产新雕像的事） | 测试：雕像 AI 打自己方民兵（且规则层真打中）/ 不互相打 / 不打建筑 / 不分敌我打最近 | ✅ 完成（2026-12-16） |
| **P3** | **粉末雨回合结算（`Expansion.hooks.onTurnStart`）** | 留痕 `statue-dust` 注册成**可见标记**（`hidden: false`，`CONTAINMENT.marks`）；结算写在 `CONTAINMENT.hooks.onTurnStart` → `settleStatueDust`：扫 `marksOf(state)` 里的 `statue-dust`，**只在 `player === mark.owner` 时**计。**00:46 用户纠正**：不是“半径内所有单位”，也不是“踩上触发”——是**站在粉末格上的单位**（只看它自己所站的那一格有没有粉末，不分敌我）在每个自己方回合开始时 `api.hurtPhysical(150)`（走护甲）。**10:30 用户**：**粉末雨不打雕像**（`if (u.type === STATUE) continue`）——之前雕像站粉末上会掉血。**另：粉末雨做成能力 `statue-dust`**，挂到雕像的 abilities + `CONTAINMENT.abilities` + `manualNotes`。`data.ticks += 1`；别的方回合跳过、不计数 | 测试：站在粉末格上的自己方/敌方民兵都被 150 打死、范围外的不掉；**半径内但脚下没粉末的不受伤**；非雕像走护甲（150-甲）；**雕像站在粉末上不掉血**；不是主人回合不掉血、不计数；能力在、规则书收容册里有「粉末雨」 | ✅ 完成（2026-12-17） |
| **P4** | **雕像死亡 → 铺 3 圈留痕** | `CONTAINMENT.hooks.onUnitKilled`：`victim.type === 'statue'` 时调 `scatterStatueDust` —— 以雕像脚下为中心、曼哈顿 ≤ 3 的**菱形每格**（1+4+8+12=25 格）`addMark({ kind: 'statue-dust', owner: victim.owner, charges: 3, data: { radius: 3, ticks: 0 } })` + `pushLog` 战报；越界裁剪。**别的兵死了不管** | 测试：打死雕像 → 25 条 `statue-dust`、charges 3、owner=原主人、都在曼哈顿 3 内（对角 (7,7) 曼哈顿 4 没有）；打死普通兵 → 0 条 | ✅ 完成（2026-12-17） |
| **P5** | **粉末雨打死人 → 原地生成雕像** | `settleStatueDust` 里（**不分敌我**，范围内每个打死的都算）：打前 `before` 快照里活着、打后 `hp<=0` 的单位 → 从 `state.units` 摘掉、`api.spawn(state, 死者.owner, 'statue', 死者.x, 死者.y, 死者.board)` + `markUnitUncontrolled`（**单位级** `custom['containment:uncontrolled'] = true`）+ 战报。为此 `rules.isUnitUncontrolled(unit, def)` = 兵种级 `def.uncontrolled` **或** 单位级 custom；`commandBlockedBy`/`runUncontrolledForTurn`/界面可动计数 改用它 | 测试：范围内 A/B 民兵各被 150 打死 → 各原地生一只同主人雕像、`isUnitUncontrolled` 为真、玩家命令被拒「不受控制」、`unitAiOf` 立刻有 `statue-stalk`；普通雕像不受影响 | ✅ 完成（2026-12-17） |
| **P6** | **3 个自己方回合后 → 雕像满血复活** | 00:29 用户定：**不是每个标记格都生成**——只由「原雕像死亡的那一格」（留痕 `custom['containment:origin']`）**原地生成一只**满血雕像；其余留痕到期只删除。同时修了 P3 的一个 bug：25 格留痕原来**每条各打一次 150（=25 次伤害）** → 改成**按批（`custom['containment:batch']`）结算一次**（一片粉末雨 = 一次 150）。格子被占 → 逐圈找最近 `api.canStandAt` 的格子；归属 = `mark.owner` | 测试：25 格带 origin 的粉末 ticks=2 → 下一回合只在 (5,5) 生 1 只满血；中心被占 → 落到相邻格；3 个自己方回合前不复活；别的方回合不计 | ✅ 完成（2026-12-17） |
| **P7** | **连锁 / 防爆** | 00:36 用户：**粉末雨打碎的雕像不原地生成新雕像**（P5 循环里 `now.type === 'statue'` 跳过；其他兵种照旧变雕像）。**10:30 用户**：**粉末雨不打雕像**（P3 已改）——"雕像不会攻击其他雕像，粉末雨也该一样"。**覆盖不叠加（10:30）**：`scatterStatueDust` 铺新粉时把**同格/同批**的旧 `statue-dust` 整批收掉（旧批边角不留），旧批的「原雕像复活」改由新批第一条 mark 上的 `custom['containment:covered']` 代办（每批只记一条，ticks 由新批结算推进，满 3 在旧批 origin 格复活）。**凝视也把攻击次数降为 0**——`modifyAttacks` → 不反击 | 测试：粉末雨里雕像不被杀（站粉末上不掉血）；后粉覆盖前粉（同格只剩新批 25 条）；3 个自己方回合后旧批（原死亡格）+ 新批各复活 1 只；凝视 attacksPerTurn 0 不反击 | ✅ 完成（2026-12-17） |
| **P8** | **规则书 + 回归** | 已重生成 `npm run manual`（`public/manual-pack-containment.html` 含「粉末雨」能力词条与 6 条说明）；`tsc --noEmit`、`test:rules` 1410、`test:ui` 479、`lint:boards` 12/12、收容包 30 项**全绿** | 全绿；P0~P8 全表打勾 | ✅ 完成（2026-12-17） |

**依赖**：P0、P1 可并行；P2 依赖 P1（雕像开 `canHitAllies`）；P4 只要 P0/P1 就够（铺留痕）；P3/P5/P6 依赖 P4（留痕先铺上）；P7 依赖 P4~P6。

### 9.0b 2026-12-17 10:30 追加口径（用户）

- **粉末雨不打雕像**：雕像站在粉末格上不受伤（和"雕像不攻击雕像"同理）。
- **粉末不叠加**：后被打碎的雕像产生的粉末**覆盖**同一格的前粉——同格只留新批；被覆盖的旧批**整批收掉**（旧批边角不留，防止旧批自己再复活一次），旧批的「原雕像复活」由**新批第一条 mark** 上的 `custom['containment:covered']` 代办（每批只记一条；ticks 由新批结算推进，满 3 在旧批 origin 格复活）。

**P3 的计时放哪（已定）**：**不放留痕的 `onTurnStart`**（`MarkApi` 没有 `spawn`）——放 `CONTAINMENT.hooks.onTurnStart`，它每方回合开始都调一次、带 `AbilityApi`（有 `spawn` / `hurtPhysical` / `pushLog`），也能看 `c.player` 判「自己方回合才计」。留痕 `statue-dust` 只当**可见标记**（给界面画粉末、给 `s.marks` 查范围），计数放留痕 `data`（比如 `data.ticks`）。

### 9.1 口径（作者 2026-12-16 23:25~23:33 定，别改）

1. **伤害走护甲**（`api.hurtPhysical`，不是真伤）。每回合 150。
2. **不是一次炸**：范围内的单位**每回合**受到 150 伤害，不逃出去就持续受伤。
3. **每回合末打一次**（`tickMarks` 在回合切换时跑——见 §9.2）、**共 3 回合**。
4. **计数只在「自己方」回合算**（留痕的 `owner` 那一方才计；别的方回合触发时返回 `false` 不消耗）。
5. **新雕像归属 = 死掉那个兵的主人**（不是原雕像主人）；**立刻激活**（有 `aiProfile`）。
6. **复活无条件**；格子上有人就找**最近的**能站的格子。
7. **新字段两条都是通用的可选字段**：`uncontrolled?`（不受玩家控制）、`canHitAllies?`（友伤）——以后别的收容物也能用。
8. **不防连锁**：粉末雨里死掉的雕像也会再炸一圈（「可怕的后果之一」）。
9. **雕像的单兵 AI 打所有「不是雕像、不是城市」的单位**（作者 2026-12-16 23:37）：不再只打敌方——包括自己人（配合 `canHitAllies`）；排除的只有 `type === 'statue'` 和 `category === 'building'`（城/建筑）。**P2 已改 `statueTargets`（从 `s.units` 筛，不分敌我）**。

### 9.2 实现上已查清楚的点（照这些写，不用再猜）

- **回合结算顺序**（`rules.ts` 的 `doEndTurn` 尾部）：**`Expansion.hooks.onTurnStart` 扩展钩子** →（`if (marksOf(s).length > 0)`）`tickMarks(s, nextPlayer, markApi(s))` → `sweepDead(s)`。
  - 所以扩展钩子拿到的 `c.player` 是**接手的下一方** `nextPlayer`。
  - 「每回合末打一次」= **就在 `Expansion.hooks.onTurnStart` 里做**（它在切到下一方时触发——等价于上一方回合的末尾结算）；留痕 `statue-dust` 只当可见标记（`hidden: false`、`charges: 3`）。
- **「只在自己方回合算」**：`onTurnStart` 里 `if (c.player !== mark.owner) continue;`（别的方回合跳过这条标记、不动它的计数）。
- **留痕 `hidden` 默认是 true（对敌隐藏）**——粉末雨要**双方可见**就写 `hidden: false`。
- **`MarkApi`（`marks.ts`）只有 `utype / log / hurt / hurtPhysical / putStatus`——没有 `sweepDead`、也没有 `spawn`**。已确认：
  · `hurtPhysical(unit, amount, text?, opts?)` 返回**实际扣掉的血**（可能为 0）；
  · 清场不用自己操心——`doEndTurn` 在 `tickMarks` 之后紧跟 `sweepDead(s)`；
  · 要**立刻**读「谁死了」（用来产新雕像）就在 `onTurnStart` 里自己比对「打前/打后」的快照；
  · `spawn` 不在 `MarkApi`：`spawn` 在 `AbilityApi`（`c.api`）里。**留痕的 `onTurnStart` 拿不到 `AbilityApi`**（只有 `MarkApi`）。→ **已定：回合结算全部写在 `Expansion.hooks.onTurnStart`**（它每方回合开始都调一次、带 `api: AbilityApi`——有 `spawn` / `hurtPhysical` / `pushLog`，能看 `c.player` 判「自己方回合才计」）；留痕只当可见标记（给界面画粉末、给 `s.marks` 查范围，计数放 `data`）。
- **`api.hurtPhysical(s, target, 150, { source: undefined, logText })`**：走护甲，返回实际扣血；**不分敌我**就是直接遍历 `s.units`（轨道引导就是这么干的：`armor-expansion.ts` 的 `ARMOR_LANCE`，`hurt(t, 156)` 对范围内每一个单位）。
- **`api.spawn(s, owner, type, x, y, board)`**：`makeUnit` + `u.summoned = true`。**复活/产新雕像用这个**（不是 `spawnNear`，要原位/最近空格时自己找 `canStandAt`）。
- **`uncontrolled` 的拦截点**：`applyAction` 里对 `MOVE / ATTACK / SIEGE / BUILD / UNIT_ACTION` 检查单位是否 `uncontrolled` → 拒（「不受控制」）；界面 `selectUnit` / 动作菜单那边加提示（不是必做，**规则层拒了就够**）。
- **`canHitAllies` 的拦截点**：`attackableTargets` 的 `!sameTeam(s, unit.owner, u.owner)`、`doAttack` 的 `sameTeam(s, defender.owner, attacker.owner)`、`splashVictims` 的 `sameTeam(s, v.owner, attacker.owner)` 三处，对「攻击者（或溅射来源）带 `canHitAllies`」放行。
- **别在扩展包里 `import rules.ts`**（循环依赖，`containment-packs.ts` 已经踩过一次）——用 `Expansion.hooks` 的 `api` 和 `marks.ts` 的 `addMark`（后者不反向依赖）。
- **目录结构（2026-12-17 拆）**：代码在 `src/core/containment/`：`constants.ts`、`common/`（共用：`uncontrolled.ts`、`marks.ts`、`abilities/super-sense.ts`）、`statue/`（`data.ts`/`gaze.ts`/`dust.ts`/`abilities.ts`/`ai.ts`/`index.ts`）、`index.ts`（装配 `CONTAINMENT`）；根入口 `containment-packs.ts` 只是薄壳 re-export。加新收容物照 `statue/` 的形状建文件夹 → 详见 `src/core/containment/README.md`。
- **`canHitAllies` 的单位**（如雕像）的**单兵 AI** 目标表 `foes`（`unit-ai-turn.ts` 的 `sidesOf`）现在还只给「敌方」——若要它也能选自己人当目标，`statueTargets` 得自己从 `s.units` 里筛（P2/P5 做 AI 时一起改）。

### 9.3 已知的坑

- **防递归**：`onTurnStart` 里 `hurtPhysical` 打死一只雕像 → 它的 `onUnitKilled` 又铺一圈留痕（当场铺、下回合才结算，**不会当场死循环**）。但同一回合内如果有多条留痕挨着，每一条都会打一遍——这是设计（「连锁」）。
- **`MarkApi` 没有 `spawn`**（已确认）：产新雕像、复活要用 `AbilityApi.spawn`——它只在 `Expansion.hooks.onTurnStart` 的 `api` 里。这就是为什么回合结算写在 `Expansion.hooks.onTurnStart`、留痕只做可见标记。
- **多图**：留痕只在**地球**结算吗？`tickMarks` 是全局的、对 `s.marks` 里每条都跑（没有按图过滤）——雕像目前只在地球出现，先不管；如果以后上月球要补「按图」。

---

## 10. 已知问题（时有时无，先记录不修，2026-12-17 记录）

> 用户实机（上帝模式）里遇到、**暂时复现不了**的疑似 bug。先记在这，等能稳定复现再查。

| # | 现象 | 用户观察 | 状态 |
|---|---|---|---|
| 1 | **上帝模式点「结束回合」，雕像有时不自己动** | 只有点「交给 AI」雕像才会移动；同样是结束回合，有时会自己走、有时不会 | ⬜ 待复现 |
| 2 | **粉末雨标记在某些情况下不会消失** | 上帝模式测试时看到残留的粉末雨 mark | ⬜ 待复现 |

> 待查方向（只是猜想，不要据此改代码）：①雕像 `uncontrolled` 的自动执行挂在玩家回合开始（`runUncontrolledForTurn`），上帝模式的回合推进 / 「交给 AI」走的是不同入口，可能有路径没触发；②粉末雨到期删除按 batch 整批删，可能存在“没带 batch 的留痕”或批次不一致的残留。
