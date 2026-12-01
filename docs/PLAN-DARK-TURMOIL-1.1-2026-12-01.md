# 黑暗动乱 1.1 —— 单兵 AI 接管（claim）

> 文档版本：2026-12-01
> 分支：`The-Age-of-Cultivation`（已快进合并 main `06ae6825` / v0.9.144）
> 目标包：黑暗动乱扩展（`src/core/dark-turmoil-packs.ts`）

---

## 一、计划进度

| # | 步骤 | 状态 | 验收 |
|---|---|---|---|
| 0 | 排查现状：AI 到底有没有在指挥仙帝 | **完成** | 已定位 3 个根因，见第二节 |
| 1 | `UnitAiResult` 增加 `claim` 字段（纯新增） | **完成** | 跑批零变化 ✅ |
| 2 | 接入点收敛到 `unit-ai.ts` 单一闸门 | **完成** | 跑批零变化 ✅；`claim` 已生效 |
| 3 | v4 接上同一闸门 | 待做 | 跑批零变化；v4 能反问到扩展 |
| 4 | 仙帝改用 `claim` | 待做 | 帝骸渡有"回家—出山"循环 |

**当前进度：第 0、1、2 步完成。下一步是第 3 步（v4 接闸门）。**

### 第 2 步完成记录（2026-12-01）

**改了什么：**

- `src/core/unit-ai.ts`：从"仅注册表"升级成**唯一询问闸门**，新增三个导出：
  | 函数 | 干什么 |
  |---|---|
  | `askUnitAi(input)` | 上下文 + 调 handler + 崩了兜底，返回原始回答（或 null） |
  | `unitAiClaimsOf(input)` | 只问"被接管了吗"，返回要执行的动作（null = 没接管） |
  | `unitAiAddsOf(input)` | 问 `add` / `must`，返回加进候选表的分（已乘自主分） |
  另外导出 `aiActionKey`（去重键）和 `UnitAiAskInput`（入参类型）。
  **为了让这里不引环，`api`（abilityApi）和 `def` 由调用方注入**，unit-ai 仍不 import rules。
- `src/core/ai-v3.ts` / `src/core/ai.ts`：**删掉各自那一份 `unitAiCandidates` 副本**
  （各 1875 字符，内容逐字节相同），改成调用闸门。
- 调用点同时接上了 `claim`：被接管时该兵的 `own` 候选**一条不留**，
  只放 `claim.actions`，分数 `1_000_000 - i` 保证顺序，`ignoreRisk: true` 跳过推演。

**验收结果（全绿）：**

| 检查项 | 结果 |
|---|---|
| `npx tsc --noEmit` | 0 错误 |
| `npm run test:cultivation` | 通过 208 项，失败 0 |
| `npm run probe:dark-turmoil` | 全部通过 |
| `npm run probe:unit-ai` | 全部通过（新增第 6 段 9 条） |
| `npm run exams:all` | **与改动前逐行完全一致** |

**第 6 段钉住的 9 条（全部可数、不打分）：**

1. 接管后走位生效（不是总指挥的普攻）
2. `claim` 压得住 `must`（整回合归我 > 这一手必须做）
3. `claim: []` = 原地不动（贴脸的敌人也不打）
4. 换 8 个种子，接管每次都生效（不被随机带宽吃掉）
5. `claim` 里混进招募：招募被丢，合法走位照常执行
6. 替别的兵做主 → 那条 `claim` 被清空（只准接管自己）
7. 自己的 `claim` 照常通过
8. 不写 `claim` 时走老路径（`must` 照常生效）
9. 自主分 0.01 时接管照样生效（**接管不乘自主分**）

> **第二次踩到假绿**：6.6 第一版写的是 `mateActed || s.units.length > 0`，
> 后半句恒真，等于没测。改成直接问闸门"mate 的 claim 剩几条"，
> 现在这条断言真的能红。
> **教训**：断言里出现 `|| 某个恒真的条件` 就是假绿，一律拆掉。

### 第 1 步完成记录（2026-12-01）

**改了什么：**
- `src/core/expansions.ts`：`UnitAiResult` 新增 `claim?: { actions: Action[]; reason?: string }`，
  并把三出口（claim / must / add）的先后关系、权限纪律、"空数组 ≠ undefined"
  全写进注释。**只加字段，没有任何调用方读它。**
- `scripts/probe-unit-ai.ts`：新增第 1.5 段，7 条断言钉住 `claim` 的类型契约。

**验收结果（全绿）：**

| 检查项 | 结果 |
|---|---|
| `npx tsc --noEmit` | 0 错误 |
| `npm run test:cultivation` | 通过 208 项，失败 0 |
| `npm run probe:dark-turmoil` | 全部通过 |
| `npm run probe:unit-ai` | 全部通过（含新增 1.5 段 7 条） |
| `npm run exams:all` | 与改动前逐行完全一致；连续跑两次也完全一致 |

**第 1.5 段钉住的契约（7 条）：**
1. 现有 15 个 profile 试跑一遍，**没有任何一个写 `claim`**（否则等于偷偷接管）
2. 空回答里 `add` / `must` / `claim` 都是 `undefined`
3. `claim: { actions: [] }` = 接管了自己但原地不动，**和 `undefined` 不是一回事**
4. `claim` 里放走位：合法
5. `claim` 里放招募：不许
6. `claim` 里放结束回合：不许
7. `claim` 里替别的兵做主：不许

> **踩过的坑**：第一版"检查没人写 claim"用的是空跑 `handler({})`，
> 结果因为 handler 需要 `def` / `foes` / `allies` 一整套上下文而直接抛错，
> 断言变成了"0 个 profile 被验过"的**假绿**。改成用真实小局面喂一遍之后，
> 15 个 profile 真的跑到了。以后写这类"全表巡检"必须先确认**跑到了几个**，
> 跑 0 个的绿等于没测。

---

## 二、要解决的问题

### 2.1 实地复现（帝骸渡，v3 引擎，seed 1234，跑到 T70）

```
T3  仙帝 55,31 龄142 寿200 out=1  离家3
T12 仙帝 46,31 龄148 寿200 out=4  离家12
T30 仙帝 33,30 龄160 寿200 out=10 离家26
T45 仙帝 29,37 龄170 寿200 out=15 离家35   → 暗影跳跃 → 攻城 c8
T51 仙帝 17,56 龄174 寿200 out=17 离家66   → 跳 → 打 → 攻城 c6
T63 仙帝  8,31 龄182 寿200 out=21 离家50   → 跳 → 打 → 攻城 c3
T69 仙帝  2,31 龄186 寿200 out=23 离家56
```

**70 回合、一次都没回家，一路往西拆城。** 实机反馈成立。

### 2.2 三个根因

**根因 A：单兵 AI 只是"提意见"，不是"接管"。**

现在的机制是「所有人一起打分，分最高的执行」：

```
总指挥想做的事 → 一堆候选（走这 / 打那 / 造兵），分数 6~100
                        ↓
单兵 AI 也往这张表里塞自己的动作，分 × aiAutonomy(0.35)
                        ↓
                    统一排序，取最高
```

仙帝"回家"给 240 分，乘 0.35 只剩 **84** 分。总指挥那边只要有个动作超过 84，它就不回家。
**它不是不想回，是说不过总指挥。**

**根因 B：回家判据两条都不成立。**

| 判据 | 代码 | 实际 |
|---|---|---|
| 寿元回到 60 就回 | `left >= 60` | 开局 `left = 200-140 = 58`，**差 2 年，永远不满足** |
| 在外超 40 回合就回 | `outTurns > 40` | `outTurns` 只在自己回合 +1，三人局**每 3 总回合才 +1**，40 次要 **120 总回合** |

两条同时失效 → 回家分支是**死代码**。

**根因 C：v4 完全没接单兵 AI。**

`src/core/v4/` 里 `unit-ai` 零次出现。切到 v4 那一刻，仙帝所有剧本行为消失，退化成纯数值强兵。
而且 `unitAiCandidates` 在 `ai.ts` 和 `ai-v3.ts` 里**各有一份一模一样的副本**——以后加 v5 就是第三份。

### 2.3 结论

这不是"仙帝的数值不对"，是**架构上单兵 AI 没有夺回控制权的手段**。
不改这一层，每接一个新 AI 版本都要回来改一次扩展。

---

## 三、验收结果

### 3.1 整体验收（第 1~3 步：不得有行为变化）

| 检查项 | 命令 | 要求 |
|---|---|---|
| 类型检查 | `npx tsc --noEmit` | 0 错误 |
| 修真包回归 | `npm run test:cultivation` | 208 项全绿 |
| 黑暗动乱探针 | `npm run probe:dark-turmoil` | 全绿 |
| 单兵 AI 探针 | `npm run probe:unit-ai` | 全绿 |
| 40 题跑批 | `npm run exams:all -- --diff` | **与合并前逐题同结论** |

**第 1~3 步是纯重构，跑批必须零变化。任何一格红绿变化都要回退。**

### 3.2 第 4 步（仙帝改用 claim）的验收

在帝骸渡关卡跑 v3 与 v4 两个引擎，各 4 颗种子，要求：

1. **有"回家"事件**：仙帝至少回家 1 次（`inSlumber` 命中）。
2. **有"在家不出门"的回合**：回家后至少安静 N 回合（N 待定，见 6.3）。
3. **不拆家**：出山之前不碰任何城。
4. **两个引擎结论一致**：v3 和 v4 下都满足 1~3。
5. 修真包 / 黑暗动乱探针仍全绿（`claim` 不该影响别的东西）。

---

## 四、设计

### 4.1 新增 `claim`

`UnitAiResult`（`src/core/expansions.ts`）增加第三个出口：

```ts
export interface UnitAiResult {
  add?: UnitAiCandidate[];    // 原来：加分
  must?: { action: Action; reason?: string };  // 原来：必做一手
  /**
   * 接管：**这一回合这个兵归扩展管**，总指挥给的候选全部作废。
   *
   * 和 `must` 的区别：
   *   · must   —— 只保证"有一手必须做"，做完总指挥接着管其余的；
   *   · claim  —— 整回合归扩展，总指挥闭嘴，扩展自己排优先级。
   */
  claim?: {
    /** 这个兵这一回合想做的事，按数组顺序执行 */
    actions: Action[];
    /** 为什么接管（写进 AI 日志，调试用） */
    reason?: string;
  };
}
```

**纪律（用户 2026-12-01 定）：**

| 允许 | 禁止 |
|---|---|
| MOVE / ATTACK / SIEGE / HERO_SKILL / USE_DEVICE | RECRUIT（招募） |
| MOUNT / UNMOUNT / LOAD / UNLOAD / LAUNCH | UPGRADE（升级） |
| RECOVER / RECHARGE / BUILD | END_TURN（结束回合）、SET_ORDERS、SET_DIRECTIVE |
| | **只准 `claim` 自己**，不能接管别的兵 |

- 白名单复用现有的 `ALLOWED_ACTIONS`（`unit-ai.ts` 已有）。
- `unitId` 必须是这个兵（`unitAiActionProblem` 已经查这条）。
- **仆从跟随不用"跨兵接管"**：仆从自己写 `claim` 就行——每个兵各自管自己。
  这样既满足"带仆从一起回家"，又不引入跨兵的权限问题。

### 4.2 为什么 `claim` 不打折

现在的 `add` 要乘 `aiAutonomy`。`claim` **不乘**。

理由：接管就是接管，再打个三折等于"接管了但只有 35% 的权力"，
比现在更混乱。`aiAutonomy` 的语义是"这个兵多愿意自己拿主意"，
一旦拿了主意，就不该再折。

> 注意：这条会让 `aiAutonomy` 为 0.35 / 0.45 / 0.25 的那批兵在**改用 claim 之后**行为变化。
> 只改仙帝的话，影响面只在黑暗动乱包里，可控。

### 4.3 接入点收敛（核心）

现在：

```
ai.ts      ─→ unitAiCandidates()   ← 副本 1
ai-v3.ts   ─→ unitAiCandidates()   ← 副本 2
v4         ─→ （无）
```

改成：

```
ai.ts      ─┐
ai-v3.ts   ─┼─→ unit-ai.ts 的单一闸门 ─→ 扩展的 profile
v4         ─┘
v5/v6...   ─┘
```

`unit-ai.ts` 新增一个函数，**这是唯一入口**：

```ts
/**
 * 问一句"这个兵是不是被扩展接管了"。
 *
 * 返回 null = 没接管，调用方走原来的打分流程（行为不变）。
 * 返回数组 = 接管了，调用方**丢掉自己所有候选**，只用这个数组。
 *
 * 所有 AI 版本都必须走这里。加新版本时不用改任何扩展。
 */
export function unitAiClaimOf(
  view: GameState,
  unit: Unit,
  foes: Unit[],
  allies: Unit[],
): Action[] | null;
```

实现要点：
- 内部调 `unitAiOf` → 查表 → 调 `profile.handler`。
- handler 抛错 → 记一次警告，返回 null（按"没接管"处理，和现在 `add` 的容错一致）。
- 返回的 `claim.actions` 逐条过 `unitAiActionProblem`，不合格的丢掉并告警。
- **不许有副作用**：这个函数会被每个兵每回合问一次。

### 4.4 三个引擎各自怎么接

**v1 / v3（打分体系）**

在给这个兵算完 `own` 候选之后，先问一次：

```ts
const claim = unitAiClaimOf(view, u, foes, allies);
if (claim) {
  // 这个兵被接管：它的候选只留 claim 的动作，排在最前
  own.length = 0;
  own.push(...claim.map((a, i) => ({ action: a, score: 100000 - i })));
}
```

为什么不直接"短路返回第一个动作"：v3 的候选表后面还有**合法性过滤**
（落点核真局、`rejected` 去重、建造位置检查）。走候选表天然吃到这些过滤，
短路返回就要把这些重抄一遍。

**v4（优先级流水线）**

v4 不是打分表，是按顺序 `return` 的流水线。接在**最前面**：

```ts
/* 接管优先：扩展说这个兵归它，就别走后面的流水线 */
for (const u of s.units.filter((x) => x.owner === me)) {
  const claim = unitAiClaimOf(currentView(...), u, foes, allies);
  if (!claim) continue;
  for (const a of claim) {
    if (usable(a)) return a;   // 第一条能做的就返回
  }
}
```

放在 `plannedRebuild` 之前还是之后，需要第 3 步实测确认——
如果放在最前会打乱 v4 的重建节奏（导致考题变红），就放到 ① 让开之后。

### 4.5 仙帝的 `claim` 怎么写（第 4 步）

```
每回合开始：
  1. 更新 homeX/homeY、outTurns、inSlumber 状态
  2. 判断现在属于哪个阶段：
     ├── 在家（inSlumber）
     │     └── 不出门，待在沉眠地（claim 一个空数组 = 什么都不做）
     ├── 该回家（出山够了 / 寿元见底）
     │     └── claim：跳一段 + 走，直到进沉眠地
     └── 在外（刚出山，还在打）
           └── claim：跳 + 走 + 打 + 攻城，自己排优先级
```

**注意**：`claim: { actions: [] }` 表示"接管了但什么都不做"——
这个语义必须和"没接管"（返回 null）区分清楚。
前者是"我决定原地不动"，后者是"我不干预"。

**出山/回家的状态机（第 4 步要定的数值）：**

| 参数 | 含义 | 待定 |
|---|---|---|
| `REST_TURNS` | 回家后至少安静几回合 | 建议 10~15（见 6.3） |
| `HUNT_TURNS` | 出山后最多打几回合就回家 | 建议 8~12 |
| `WAKE_LEFT` | 寿元低于多少才出山 | 建议保持 `HARVEST_HUNGRY_LEFT`(30) 或更严 |

---

## 五、改动清单

### 5.1 文件级

| 文件 | 改动 | 步骤 |
|---|---|---|
| `src/core/expansions.ts` | `UnitAiResult` 加 `claim` | 1 |
| `src/core/unit-ai.ts` | 新增 `unitAiClaimOf` | 2 |
| `src/core/ai.ts` | 改为调 `unitAiClaimOf`，删掉本地副本 | 2 |
| `src/core/ai-v3.ts` | 同上 | 2 |
| `src/core/v4/ai-v4.ts` | 接上 `unitAiClaimOf` | 3 |
| `src/core/dark-turmoil-packs.ts` | 仙帝 profile 改用 `claim` | 4 |
| `scripts/probe-unit-ai.ts` | 加 `claim` 的用例 | 1~2 |
| `docs/DESIGN-DARK-TURMOIL-*.md` | 补一节"单兵 AI 接管" | 4 |

### 5.2 不动的部分

- `ALLOWED_ACTIONS` 白名单（复用，不改）
- `aiAutonomy` 字段本身（只是 `claim` 不读它）
- `must` 的语义（保留，有些剧本确实只要"必做一手"）
- 修真包任何代码

---

## 六、风险与待定

### 6.1 已知风险

1. **v4 接错位置会打乱流水线** → 第 3 步跑批必须零变化，红了就调到 ① 之后。
2. **`claim` 短路了 v3 的推演层**（`tactical.exposure` / 一层对手推演）。
   这是**有意的**——接管就是要不受总指挥的"风险评估"影响。
   但要在文档里写清：被接管的兵**不走推演**，它自己的 profile 必须自己考虑挨打。
3. **`claim` 返回空数组** 容易和 `null` 混淆 → 类型上区分，测试要专门覆盖。
4. **多引擎行为不一致**：v3 有推演，v4 没有。同一个 `claim` 在两个引擎下
   "下一步做什么"应该一样（都是 claim 的第一条），但**之后**的画面可能不同。

### 6.2 明确不做

- 不做跨兵接管（仆从自己 claim）。
- 不改 `aiAutonomy` 的打折规则，只是 `claim` 不用它。
- 不在这一步调仙帝的数值 / 关卡节奏数值（那是 1.2 的事）。

### 6.3 待用户决定

1. **`REST_TURNS` 到底多少回合？** 建议 10~15，但要你按关卡体验定。
   这个数直接决定"玩家有多少喘息时间"。
2. **这一关的胜利方式是"熬死他"还是"打死后砸罐子"？** 决定寿元要不要真的往下掉。
3. **`claim` 的日志要记多细？** 建议只记 `reason` 一句，不记每一条动作。

---

## 七、执行顺序（不可打乱）

```
① expansions.ts 加 claim           → tsc + 跑批必须零变化
② unit-ai.ts 加闸门，两版 AI 改调用  → tsc + 跑批必须零变化
③ v4 接闸门                        → tsc + 跑批必须零变化
   ────── 到这里为止，玩法一个字没变 ──────
④ 仙帝改 claim + 调参数             → 只看帝骸渡的验收
```

**前三步只要有一格红绿变化，立刻回退**，因为那说明重构引入了副作用，
第四步出问题时就分不清是重构的锅还是仙帝的锅。

---

## 八、复现命令

```bash
# 类型检查
npx tsc --noEmit

# 三个探针
npm run test:cultivation
npm run probe:dark-turmoil
npm run probe:unit-ai

# 40 题跑批（判据是逐题同结论，不是总分）
npm run exams:all -- --diff

# 帝骸渡实地观察（临时脚本，可删）
node --experimental-strip-types scripts/tmp-diag-emperor.ts v3
node --experimental-strip-types scripts/tmp-diag-emperor.ts v1
```

> `scripts/tmp-diag-emperor.ts` 是这次排查留下的临时诊断脚本，
> 只读不写、不进任何测试，确认完可以删。
