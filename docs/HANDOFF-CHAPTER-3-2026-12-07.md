# 交接：第 3 章关卡（2026-12-07）

> 上一棒（2026-12-06）把第 1~2 章 7 关收尾了：编号、试玩、修 bug、加 `onlyGoals`。
> 这一棒是**写第 3 章（火器时代）**。
>
> **先读这份，再动手。** 进度看 `docs/ROADMAP.md`，别在这里找进度。

---

## 一、先问用户：第 3 章的故事还没写

**这是最重要的一条。** 第 3 章只有骨架（`PLAN-MAIN-STORY-FRAMEWORK-2026-12-06.md` 第三节），
**剧情、人物、这一章的"头目"是谁，一个字都没写。**

所以接手第一件事不是写代码，是**问用户**：

1. 第 3 章讲什么？主线人物从「来路不明的人」往后怎么走？
2. 头目是谁、是什么东西？
3. 五关分别承担什么战术课题（火器时代的"齐射、阵型"具体要教什么）？

用户以前说过「下一阶段再说」，说明他**有自己的想法**，别自己编。

---

## 二、现在的关卡全貌（都做完、都有编号）

```
新手教学（0-x，4 关）
  0-1 攻下第一座城    level:tutorial-basics
  0-2 地形和远程兵    level:tutorial-crossing
  0-3 造建筑         level:tutorial-build
  0-4 钱从哪来       level:tutorial-supply

主线第 1 章（1-x，青铜，2 关）
  1-1 渡口           level:main-ford         遭遇战（双方无城）
  1-2 别硬拼         level:main-counter      遭遇战（双方无城）

主线第 2 章（2-x，铁器，5 关）
  2-1 来路不明的人    level:main-ch2-recon    遭遇战
  2-2a 夺回城关      level:main-ch2-assault  攻坚（对方有城、你无城）★ 分支
  2-2b 守住城门      level:main-ch2-hold     守城（你有城、对方无城）★ 分支
  2-3 两座城         level:main-ch2-duel     对峙（双方都有城）
  2-4 他们的大本营    level:main-ch2-stronghold 攻坚 + 斩首（boss 关）
```

**第 3 章照第 2 章的形状铺**（`PLAN-MAIN-STORY-FRAMEWORK` 3.3 节那张图）：
野战 → 分支（两种战型）→ 汇合 → 收尾。5 关。

---

## 三、这一棒之前改了什么（知道就行，不用再动）

2026-12-06 那一轮，按玩家的反馈改了下面这些。**都是已完成的状态，不是待办**：

| 改了什么 | 在哪 | 为什么 |
|---|---|---|
| 关卡编号 `num`（`1-1`、`2-2a`） | `ChapterNode.num` | 玩家分不清第几章。**写在数据里，不代码算**——中间插关重排会让玩家记忆里的编号全变 |
| 删掉缩略图角上"几家 · 没城 · 固定开局" | `setup-panel.ts` | 简报里都有，光挤占缩略图 |
| 「下一关」按钮从不出现 | `main.ts` `chapterNext()` | 判据换成直接读 `node.next` |
| 重打已通关的关时剧情卡不弹 | `story-card.ts` | 原来"看过"是跨局永久的，改成每局清 |
| 1-2 第一手就白送胜利 | `main-counter.ts` 的 `goals` | 敌方换成骑士时 `goals` 没跟着改（还写着 `hussar`） |
| 四种按价值索敌 | `unit-ai-core.ts` | `core:sniper` / `hunter` / `finisher` / `kiter-sniper` |
| `onlyGoals`：只按关卡目标判胜负 | `LevelDef.onlyGoals` | boss 关占城就直接赢，斩首目标形同虚设 |
| boss 关：首领挪到城南 | `main-ch2-stronghold.ts` | 原来在城北，城完全没起作用 |
| 关卡通关测试台 | `scripts/level-clear.ts` | 让 v1/v3 从新手关打到底 |

### 三个"别再踩"（都是这一轮真栽过的）

**① `validateLevel` 是白名单。**
给 `LevelDef` 加字段，除了改 interface，**还必须改 `level.ts` 里那个构造函数的返回对象**。
漏了的表现是"关卡上明明写了，建局之后功能不生效"——我第一次验 `onlyGoals` 时查了半天。

**② 换关卡里的兵种时，`deploy` 和 `goals` 要一起查。**
1-2 改了兵种忘了改 `goals`，结果是"第一手白送胜利"。
引擎那条"兵种不在 `unitTypes` 里就不算"的防护拦不住——骠骑兵是注册过的兵种，只是这张关没摆。
`probe-level.ts` 里已经有一条护栏盯这个。

**③ 不挂 `aiProfile` ≠ 敌人不动。**
那只是"交给全局 AI 指挥"（席位写了 `ai: ['B']` 就有 AI 在管）。
`aiProfile` 只在"想让这个兵脱离 AI、按固定意图走"时才写。
想判断敌人会不会动，看 `seats.ai`，别用 `nextClaimedAction`（它只管被接管的兵）。

---

## 四、写新关卡时手上有什么

### 4.1 四种战型（`PLAN-MAIN-STORY-FRAMEWORK` 3.2）

|  | 对方无城 | 对方有城 |
|---|---|---|
| **你无城** | 遭遇战 | 攻坚 |
| **你有城** | 守城 | 对峙 |

选战型只需要改 `seats.cityless`——写 `['A']` 就是"玩家无城"，敌人有城。

### 4.2 单兵 AI 想挂就挂（`unit-ai-core.ts`）

| 名字 | 打谁 / 干什么 |
|---|---|
| `core:chaser` | 追最近的敌人 |
| `core:siege-runner` | 朝最近的敌城走，能砸就砸 |
| `core:kiter` | 保持射程、被贴近就退 |
| `core:raider` | 劫掠经济单位 |
| `core:sniper` | **先打远程**，其次残血 |
| `core:hunter` | **先打攻击力最高的** |
| `core:finisher` | **先打残血的**（独用危险，会变捡漏队） |
| `core:kiter-sniper` | 保持射程 + 先打远程 |

**默认不写就行**——敌人交给全局 AI。只有想让它有"固定章法"时才挂。

### 4.3 特殊关卡目标（`LevelGoal`）

- `assassinate`（斩首）：`loser` 场上没有该兵种就赢
- `survive`（守 N 次行动）
- `escort`（把人送进区域）
- `gold`（攒到多少钱）
- **`onlyGoals: true`**（关卡级开关）：只按上面这些判，**不认"城丢光 / 没兵"**

写 boss 关/斩首关**一定要配 `onlyGoals`**，否则玩家占了对面的城就直接赢了。

### 4.4 剧情演出

- `say`：一行战报，**不挡屏**
- `card`：带标题的卡片，**浮在底部可拖动**，看过的在同一局之内不重复弹
- 完整能力 → `docs/EVENTS-CAPABILITY.md`

### 4.5 想知道新关有没有解

```
node --experimental-strip-types scripts/level-clear.ts --ai v3 --level <关卡id>
```

⚠️ 但**别拿它当"关卡做得对不对"的判据**：v1/v3 打不通不等于关卡有问题
（2026-12-06 实测：11 关它们各过 7 关，用户自己每关都通了）。
它的用处是"这一关有没有确定性的死局"——比如第 1 手就判赢那种。

---

## 四点五、几份文档现在什么状态

| 文档 | 还能不能用 |
|---|---|
| `HANDOFF-MAIN-STORY-2026-12-06.md` | **标题已标过期。** 但它的**第三节（加一关动哪几处）**、**第五节（已知的坑）**仍然准确，可以查 |
| `DRAFT-MAIN-STORY-2026-12-06.md` | 是"建议草稿"，不是状态。6.2（下一关按钮）已标 ✅ 已做 |
| `DESIGN-MAIN-CH2-IRON-2026-12-06.md` | 第 2 章的设计依据，仍然准确 |
| `PLAN-MAIN-STORY-FRAMEWORK-2026-12-06.md` | **五章大纲 + 四种战型 + 每章形状**，全在这里。写第 3 章必读 |
| `EVENTS-CAPABILITY.md` | 事件系统缺什么。写剧情/机制时查 |
| `docs/ROADMAP.md` | **唯一的进度看板**，别在别处找进度 |

---

## 五、写完之后

```
npx tsc --noEmit
npm run test:rules        # 会验关卡数据、文案、章结构
npm run test:ui
```

**全绿再提交。** 提交之后：

1. 改 `docs/ROADMAP.md` 第一节表格里第 3 章那行
2. 关卡编号写进 `ChapterNode.num`（`3-1`、`3-2a`、`3-2b`……）
3. **文案改动直接提交，不用等用户说**（用户 2026-12-06 明确要求）
