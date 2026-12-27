# 计划：贴状态收成一条路（B 方案 + T3）

> 2026-12-04 出。依据：`docs/STATUS-UNIFY-HANDOVER.md` 第四、五节，
> 以及本轮排查发现的 4 个漏（见该文第三节）。**这份只写步骤 / 验收，起因不重述。**

## 一句话目标

**一局里"能不能贴状态"只有一个答案。**
不管谁在贴——核心、扩展、法宝、法术、护盾——都要经过同一道闸门，
那道闸门同时判三件事：注册了没有、等级免疫、诸邪辟易挡负面。

## 现在有几个答案（问题在哪）

| 谁在贴 | 走的函数 | 判诸邪辟易 | 判兵种等级免疫 |
|---|---|---|---|
| 核心自己（`putStatusOn`）| `putStatusNoState` | ✅ | ✅ |
| 扩展走 `c.api.putStatus` | `putStatusNoState` | ✅ | ❌ |
| 扩展自己写 `u.status[id] = …` | **没有函数** | ❌ | ❌ |

第三行目前有两处：

- `cultivation/spell-statuses.ts` 的 `applySpellState`（每门法术挂状态都走它）
- `cultivation/skills/shield.ts` 的 `putShield`（护盾）

**玩家看得见的后果**：身上有「诸邪辟易」的修士，照样会被法术贴上空、麻痹、沉默、定身。

## 目标形状

```
putStatusNoState(target, key, turns)          ← 唯一实现（注册校验 + 挡负面 + 取大）
        ↑
putStatusOn(s, target, key, turns)            ← 加一道等级免疫；核心内部 use only
        ↑
abilityApi.putStatus(s, target, key, turns)   ← 扩展唯一入口（签名 + state）
        ↑
applySpellState(s, u, id, rounds, data?)      ← 修真包内部也走它，不再自己写
putShield(s, u, sh, rounds)                   ← 同上
```

**为什么 `abilityApi` 要加 `s` 而不是给 `c.api` 塞一个 `state` 字段**：
`c.api` 是全局共享的一张表，多塞一个字段就多一处"它什么时候有效"的疑问；
而 `s` 传在参数里，和 `hurt(s, …)` / `hasAbility(s, …)` / `canBeHealed(s, …)`
这几个已经带 `s` 的写法一致。**保持 AbilityApi 内部风格统一。**

## 进度表

| 步 | 要做什么 | 如何验收 | 状态 |
|---|---|---|---|
| 1 | `AbilityApi.putStatus` 加 `s`；`abilityApi.putStatus` 转给 `putStatusOn`。改 14 个调用点 + `timedStatusFor` 传参链 | `npx tsc --noEmit` 绿；`test:rules` 1117 项不变 | 完成 |
| 2 | 加回归用例：扩展贴负面时，等级免疫要挡住 | 新用例先红（改前）后绿（改后），其余 1117 不变 | 完成 |
| 3 | `applySpellState` 加 `s` 参数，改走 `putStatusOn`。改 5 个调用点 | tsc 绿；`test:rules` 全绿；抽一门法术确认贴得上 | 完成 |
| 4 | `putShield` 加 `s` 参数，改走 `putStatusOn`。改 2 个调用点 | tsc 绿；`test:rules` 全绿；护盾血吸满再碎一遍无异常 | 完成 |
| 5 | 删 `StatusDef.debuffTier` 字段与 7 处数据行 | tsc 绿（有漏读会报错）；`test:rules` 全绿 | 完成 |
| 6 | 状态自然到期时顺手删 `statusData` 里那一份 | `test:rules` 全绿；新用例：挂 1 回合的带数据状态，过两回合后 `statusData` 里没有残渣 | 完成 |
| 7 | 清 `PURGE_KEYS` 里已搬走的老键；改两处过时注释 | `test:rules` 全绿；`grep 'spellBuff' src/core/cultivation/skills/buff.ts` 只剩历史说明 | 完成 |
| 8 | 人实机验证（见下）| 玩家亲口确认 | 完成 |

**状态只写三种：未完成 / 进行中 / 完成。**每完成一步就更新这张表，不要事后补写。

---

## 每一步的细节

### 第 1 步：`AbilityApi.putStatus` 加 `s`

**（2026-12-04 已完成。做的时候多出两件计划没写的事，记在这里：**

**① `MarkApi.putStatus` 不加 `s`。** 留痕（陷阱、法术场）有自己的一套接口，
它的 `putStatus` 是 `markApi(s)` 构造时就绑死 `s` 的，所以签名保持三参数。
原计划把 `fantasy-packs.ts:1683`（哥布林陷阱）也算成要改的调用点，实际不改。

**② `abilityApi.putStatus` 里加了一段过渡期兜底。** 原因：`AbilityApi` 是
结构类型，给它加一个**前置**必填参数时，旧的 3 参调用不会被 tsc 拦住——
`(me, 'test-farsight', 2)` 会被当成 `(s=单位, target='test-farsight', key=2, turns=undefined)`，
运行时一切错位且不报错。实测就是这样淹掉了 3 条用例。
所以实现里对 `s == null` 显式接住、退回旧行为并 `console.warn`。
**这是过渡产物**：等 `grep` 确认全仓库没有旧签名，就删掉这个分支。
）

**改签名**

```ts
// ability-hooks.ts
putStatus(s: GameState, target: Unit, key: string, turns: number): boolean;
```

**改实现**

```ts
// rules.ts —— 现在转 putStatusNoState，改成转 putStatusOn
putStatus: (s, target, key, turns) => putStatusOn(s, target, key, turns),
```

**要改的调用点（全量，14 处 + 2 处间接）**

| 文件 | 行 | 说明 |
|---|---|---|
| `fantasy-hit.ts` | 40 / 41 / 42 | 元素命中贴减速/中毒/诅咒 |
| `fantasy-packs.ts` | 788 / 825 / 842 / 1218 / 1683 | 淬毒、霜缚、咒缚、地雷 |
| `cultivation/abilities/artifact-effects.ts` | 39 / 45 / 62 / 67 | 法宝迟缓、熔甲 |
| `cultivation/skills/blast.ts` | 485 / 486 / 487 | 经 `stunFor`/`rootFor`/`timedStatusFor` 传参 |
| `cultivation/skills/record.ts` | 191 / 231 | 同上 |
| `cultivation/skills/bolt.ts` | 341 | 同上 |
| `cultivation/skills/pull.ts` | 179 | 同上 |

**`timedStatusFor` 的传参链怎么办**（这里别偷懒，有两个坑）：

```ts
// 现在
stunFor(c.api.putStatus, v, p.stun)

// 改成
stunFor((u, k, n) => c.api.putStatus(s, u, k, n), v, p.stun)
```

- **不要**把 `stunFor` / `rootFor` / `timedStatusFor` 的签名改成带 `s`——
  它们只关心「加 1 回合再转手」，多传一个 `s` 是噪音，而且会让以后每个调用方都要记得带。
- **不要**在 `c.api` 上塞 `state` 字段。理由见上。
- 顺手删掉 `blast.ts:487` 那个多余的 `(u, k, n) => c.api.putStatus(u, k, n)` 包装，
  统一成同一种写法。

**验收**

- `npx tsc --noEmit` 0 错（签名改了，漏一处就编译不过——这是这步最可靠的检查）
- `npm run test:rules` 1117 项 0 失败
- **行为变化预期：会变，但是"变对"**。以前扩展贴负面不判等级免疫，现在判了。
  已知会受影响的场景：法术对「免疫一级负面」单位（独角兽重骑士等）贴中毒/诅咒/减速/麻痹——
  以前贴得上，现在贴不上。这就是修 bug，不是回归。

### 第 2 步：补回归用例

**（2026-12-04 已完成。用例名：`贴状态只有一道门：扩展走 abilityApi 也要判等级免疫、判「挡负面」`，
在 `scripts/test-rules.ts` 的 `runCultivation()` 之前。验了六件事：一级负面被挡（免疫单位）、
对照组照常中毒、二级负面不受一级免疫、增益不受影响、诸邪辟易挡负面、
少传 `state` 的老写法当场抛错。基线 1117 → **1118**。**

**做的时候发现第 1 步有个真错误**：`abilityApi.putStatus` 的实现当初只写了三个形参
（`(target, key, turns)`），第 4 个 `turns` 根本没占位。于是**所有走扩展入口的贴状态，
回合数都是 `undefined`**——毒贴上去了、但不掉血也不消失。测试当时没红，是因为
原有用例只断言"贴上/没贴上"，没断言"贴了几回合"。
**教训：加参数时形参必须逐个写出来，不能只改类型。**
现在改成 4 个形参 + 逐个类型校验（认出少传 `s` 就抛错），已回退重跑确认健康。
）

**放在** `scripts/test-rules.ts` 现有两个状态用例附近（`test-farsight` 那条后面）。

**要验三件事**

1. 扩展 `abilityApi.putStatus(s, 独角兽, 'poison', 3)` 返回 `false`，状态没贴上；
2. 同一句对普通步兵返回 `true`，状态贴上了；
3. 身上有「诸邪辟易」时，`applySpellState` 贴的负面被挡（第 3 步之后才绿，可以分两次写）。

**为什么必须写精确断言**：本仓库的教训——模糊断言（"变少了"）抓不住双重计算，
只有 `assert.equal(..., false)` 这种才抓得住。

### 第 3 步：`applySpellState` 走统一入口

**（2026-12-04 已完成。实际比计划多改了一个文件，原因见下。**

**注入点开在 `statuses.ts`，不是 `rules.ts`。** 修真包那个文件红线是"不许 import
`rules.ts`"（会成环），所以核心得反过来把实现**注入**到它合法 import 的那一层：
`statuses.ts` 里放 `registerPutStatusImpl` / `putStatusFromExtension` 两个函数，
`rules.ts` 加载时调一次注册。这样两边谁都不用 import 对方。
**取不到实现就抛错**，不留"自己直写 `u.status`"的兜底——那正是这次要治的病。

**修真包拿到的口子是 `putStatusFromExtension(s, u, id, rounds)`**，
和 `AbilityApi.putStatus(s, target, key, turns)` 是同一个门、两个入口。
以后凡是"手里只有单位、没有 `c.api`"的扩展工具函数，都走这一个。

**行为变化（玩家能看见）**：身上挂诸邪辟易的修士，**法术贴不上负面了**
（以前定身、麻痹、沉默照样贴）。用例已钉住，回退实现会红。）

```ts
// 现在
export function applySpellState(u: Unit, id: string, rounds: number, data?: Record<string, number>): void
// 改成
export function applySpellState(s: GameState, u: Unit, id: string, rounds: number, data?: ...): void
```

内部把 `u.status[id] = Math.max(...)` 换成 `putStatusOn(s, u, id, rounds)`。

**调用点 5 处**：`rewrite.ts` 462 / 464 / 467，`buff.ts` 234，`hooks.ts` 1113。

**注意**：`putStatusOn` 有"取较大回合数"的语义（旧的大就返回 `false`、不改），
而原来这里是 `Math.max(...)`——两者等价，但返回值不同。
调用点原来都不看返回值，所以只要不新增返回值判断就行。

**为什么这一步和上一步分开**：上一步是「接口搬家」，这一步是「修一个具体漏点」。
混在一个提交里，回滚时分不开。

### 第 4 步：`putShield` 走统一入口

**（2026-12-04 已完成。调用点只有 1 个真调用（`shield.ts` 自己的技能），
`skills/index.ts` 那处只是转发导出。用例接在第 3 步那条里，编号 ⑧。**

**顺序反过来了一次，这一步是有意的**：以前是"先写回合数、再无条件覆盖数值"，
现在改成"**先贴状态、贴上了才写数值**"。原因有两个：

1. 被挡住时不能留数值（状态没挂上、`shieldOf` 读不到，留着只是存档垃圾）；
2. `putStatusFromExtension` 在"已有更大回合数"时返回 false —— 所以**短盾不会再顶掉长盾**。
   以前是无条件覆盖，同一回合连按两次，第二次会把第一次的盾和数值一起换掉。

第 2 条是**行为变化**：同一回合套两层盾，现在取"回合数更长的那层"。
护盾本来就该取强的那个，和净化/减速那套"取大回合数"同一个口径。
用例已钉（短盾不顶长盾、数值也不被覆盖）。

```ts
export function putShield(s: GameState, u: Unit, sh: Shield, rounds: number): void
```

调用点只有 2 处：`shield.ts` 164（自己的技能）、`skills/index.ts` 246（只是导出转发，不是调用）。

**注意**：护盾的 `sh` 数据仍然走 `statusData`（那是实例数值，不进 `StatusDef`，
这条规矩不变）。这一步只改"回合数怎么写进去"。

### 第 5 步：删 `debuffTier`

- 删 `statuses.ts` 定义（约 177 行）；
- 删 7 处数据行：`fantasy-packs.ts` 89 / 116 / 3552 / 3578，`dark-turmoil-packs.ts` 2664 / 3739，`rules.ts` 1982；
- **不要**顺手改 `isImmuneToStatus`——它已经在读 `tier` 了，这次排查确认过没有别的读者。

### 第 6 步：状态到期时清 `statusData`

关两个口：

1. `rules.ts` 的 `tickStatuses`（约 8514 行，"状态时长 −1、到 0 删掉"那段）；
2. `rules.ts` 的 `turnStartSkills`（约 8586 行，"遍历全部 key，删掉 ≤0 的"那段）。

两处删 `status` 的时候，同一处顺手把 `statusData[key]` 也删掉（**不要**另写一个遍历——
那样又会出现"两个清理点"，就是这次重构反复踩的坑）。

**验收用例**：挂一条带数据的 1 回合状态，过两个回合后：
`u.status[id] === undefined` **且** `u.statusData?.[id] === undefined`。

### 第 7 步：清历史残渣

- `cultivation/skills/rewrite.ts` 的 `PURGE_KEYS`：**只删 `'spellBuff'` 和 `'shield'`**，
  保留 `'pendingStrike'` 和 `'erode'`（排查确认这两把还在用：
  `strike-bonus.ts:123` 在写 `pendingStrike`，`hooks.ts` 两处在读 `erode`）。
  其余几个键（`revive`/`lingShen`/`hunDeng`/`wuxing`/`tint`/`convertIn`/`convertOnHurt`）
  这一步**先不动**，留到"清历史残渣"单独一轮全量核一遍——
  删错一个的表现是"化遁术后敌方还带着旧加成"，不明显；
- `ability-hooks.ts` `putStatus` 注释里那句「内置的（中毒/灼烧/减速/诅咒/咒缚）」
  改成「任意已注册的状态」；
- `cultivation/skills/buff.ts` 文件开头整段（讲数值放 `custom.spellBuff`）重写成现状。

**这一类不改行为**，但会误导下一个读代码的人，所以要单独一个提交。

---

## 不许做的事

| 禁止 | 原因 |
|---|---|
| 在 `c.api` 上加 `state` 字段代替传参 | `c.api` 是共享表，多一个字段就多一个"什么时候有效"的疑问 |
| 改 `stunFor` / `rootFor` / `timedStatusFor` 的签名 | 它们不是"贴状态"，是"算回合数"，不该知道 `state` |
| 给 `putStatusNoState` 加"没有 state 就跳过免疫"的兜底 | 用户原话：静默失效比报错难查。宁可编译不过 |
| 在完成任务后拐到 `src/core/v4/` 的待办路线上去 | v4 有自己的路线，不归这条线排。**但 v4 出 bug 该修就修**，别拿"不归我们"当挡箭牌 |
| 动魔攻/魔抗（T2） | 那是另一批，且身价那一步风险最高。**本计划不碰** |

## 收尾

- 每步过了 `tsc` + `test:rules` 才提交；`test:ui` 在一个阶段（1~4 做完）跑一次就够，不用每步跑。
- 重构期规矩见 `AGENTS.md` 二·五节：一次一个模块、做完停下、**不 push**。
- 全部做完后，把本文的进度表更新完，并把结论回写进 `docs/STATUS-UNIFY-HANDOVER.md` 第四节。

## 需要人实机验证的（第 8 步）

改完之后，玩家能看见的变化只有一条：

**「诸邪辟易」和「免疫一级负面」变强了**——以前法术贴的负面能漏过去，现在漏不过去了。

请按这个顺序看：

1. 开修真 + 奇想，修士给自己上「诸邪辟易」，让对面法师打一轮——
   面板上**不该**出现中毒/灼烧/减速/麻痹/定身；
2. 独角兽重骑士对上法师，同样看面板——一级负面不该贴得上，二级（迟缓、熔甲）应该照样贴得上；
3. 控制台的护盾：套盾、被打碎、再套——不该报错，也不该有残留数据。
