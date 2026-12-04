# 技能系统重构 · 摸底与方案（2026-12-04）

> **（进度看 `docs/ROADMAP.md`，本文只写细节）**

> 只写**事实、问题、方案、步骤、验收**。起因不重述（见 `docs/SKILL-REFACTOR-HANDOVER.md`）。
>
> **2026-12-04 20:10 已开工。** 用户拍板：
> ① 范围＝**搬 5 个专用字段 + 把五个注册表收成一份声明**（AI 全部声明式**不在本轮**）；
> ② 合表后**按技能 id 认**，效果名降级成 `impl`（"用哪段代码"）；
> ③ 战报里"英雄技"改成"技能"。
>
> **迁移器已经建好了**（`docs/SAVE-COMPAT.md`），所以搬字段**不用留兼容**：
> 加一级 `v8→v9` 把老存档里的 5 个字段搬进 `custom` 即可。这是这一轮最大的前提变化。

## 一句话目标

**一条技能只在一个地方声明，声明里写全"怎么结算 / AI 值多少 / 能点哪 / 什么算就绪"，
核心只认这一份声明，不认任何一条具体技能的名字。**

---

## 一、摸底结果（和交接文档的差异先列出来）

### 1.1 交接文档写对了的

- 五个注册表、五个入口 —— 对。
- 施放入口只有一条 `doHeroSkill`（`rules.ts:8210`），拦截顺序有讲究 —— 对。
- 注册 key 不统一：效果/就绪检查/AI 提示按 `effect`，预览器按技能 `id` —— 对。
- 修真包的 `spell-kernel.ts` 是"族骨架 + 数据行"的形状，已经是半成品样板 —— 对。

### 1.2 交接文档**不准或漏掉**的（这几条会直接影响方案）

| 交接文档说 | 代码实际 | 影响 |
|---|---|---|
| `SKILL_EFFECTS` 51 条 | **52 条**（`registerSkillEffect` 调用点，不含 baselines） | 数字纠正，不影响做法 |
| `SKILL_AI_HINTS` 2 条 | 2 条（`soul-devour`、`dragon-egg`）| 对 |
| `SKILL_PREVIEWERS` 4 条 | **4 个注册调用**，但其中 2 个在 `spell-kernel` 的 `registerPreview` 里是**按行循环批量挂**——这一层实际覆盖了修真 **28 个族文件、约 90 条法术** | 数量要按"覆盖的技能条"算，不是按"注册调用次数" |
| `SKILL_TARGET_CELLS` 7 条 | **7 条对**，但全是点选类：`dragon-egg` + 太空 6 条 | 对 |
| `SkillDef` 上 5 个专用字段是给两条技能开 | **但它们只有 2 个读取点**（`fantasy-skills.ts` 的 9~10 行），**核心别处一处都不读**（规则书、界面、AI 全都不读） | 搬家成本**比想象小得多**，见 3.4 |
| "没注册 AI 提示的技能，AI 永远不放" | **不准确**：只有 `ai.ts` / `ai-v3.ts` 两条主内核是这样。黑暗动乱包在 `unitAi` 里直接推 `HERO_SKILL` 动作，绕开了这张表 | AI 那一节要按"两条路"设计，不能只改一张表 |
| 技能要注册才能存在 | **技能本身不用注册**（`skillsOf` 从兵种表读 `skills[]`）。注册的只是"附挂"（结算/AI/预览/可选格/就绪） | 这是好事：技能本体已经是数据，问题全在附挂 |

### 1.3 交接文档没提、但我这轮查出来的三处真乱象

**（a）同一个"效果键"在修真包里被当成两种东西用。**

`rewrite.ts` 里 10 条法术，其中 1 条（`po-sui-xu-kong`）的 `effect` 是 `'bolt'`（借直伤族的结算），
其余 9 条是 `'rewrite'`。也就是说**一个文件里的法术不共用一个效果键**。
于是"按 effect 找 AI 提示"这条路在修真包上从一开始就不成立——一条法术的 key 可能是别人的。

**（b）`spirit-tower-shot.ts` 的 id 和 effect 故意不同，注释里自己承认是历史原因。**

```
id: 'tower-charge'      ← 技能 id（按钮、存档认这个）
effect: 'spirit-tower-shot'  ← 效果键
```
文件注释原文："`spirit-tower-shot` 是效果 id（注册在 SKILL_EFFECTS 上）。历史原因，…"
**这就是"两个名字指的是同一个东西"**，也正是改代码的人最容易写错的地方。

**（c）AI 的两个内核里，11 条 `case` 一字不差抄了两遍。**

`ai.ts:4090~4268` 与 `ai-v3.ts:6631~6794`，`throw-axe / regenerate / dive / cycle / descend /
vanish / mitosis / raise-dead / holy-banner / ascend / fuse` 十一条分支**逐条重复**。
`ai.ts:4251` 留了一句"以后新技能一律走那边，不要再往这里加 case"——但 **v3 那份没写这句**，
下一个人照着 v3 抄就会再长一遍。

---

## 二、现在的"一条技能"实际由几块拼成（这是所有乱象的根）

```
                        ┌── 技能本体：{ id, name, effect, cooldown, ... }
                        │     写在哪：兵种表的 skills[] / 修真的 SpellRow
                        │     ✅ 已经是数据，不用注册
                        │
一条技能 = ─────────────┼── ① 结算   SKILL_EFFECTS[effect]        ← 必须
                        │
                        ├── ② AI     SKILL_AI_HINTS[effect]       ← 缺了 = 只有 v1/v3 不放
                        │                （黑暗动乱的 unitAi 走另一条路）
                        │
                        ├── ③ 预览   SKILL_PREVIEWERS[id]         ← 缺了 = 不画范围
                        │
                        ├── ④ 可选格 SKILL_TARGET_CELLS[effect]   ← 缺了 = 界面不知道能点哪
                        │
                        └── ⑤ 就绪   SKILL_READY_CHECKS[id]       ← 缺了 = 冷却好了就亮
```

**五个键，三个按 `effect`、两个按 `id`，没有任何一处保证它们指的是同一条技能。**

玩家看到的后果只有三种，而且**都不报错**：
高亮不画、点下去没反应、AI 整局不用。

---

## 三、五类乱象的具体清单（按"改起来值不值"排序）

### 3.1 命名残留：`heroSkill` 376 处（排除 baselines 后 275 处）

| 位置 | 处数 | 真实的含义 | 该叫什么 |
|---|---|---|---|
| `rules.ts` `doHeroSkill` / `heroSkillsOf` | 10 | **主动释放技能**（不是英雄专属） | `castSkill` / `skillsOf`（已有 `skillsOf`，重名要先想） |
| `main.ts` | 9 | 界面上的技能按钮与瞄准 | 同左 |
| `ui/panel.ts` `heroSkillBlock` | 5 | 侧栏"待放技能"那一块 | `skillBlock` |
| `timeline.ts` `HERO_SKILL: '英雄技'` | 1 | **玩家看得见的字样**，写着"英雄技" | 先不动文案，见 4.3 |
| `Action.type: 'HERO_SKILL'` | 全链 | 存档与回放里认这个字符串 | **不许改**，见 4.4 |
| `scripts/tests/**` | 184 | 测试里的调用 | 跟着改，纯机械 |

**我的判断：改名值得做，但价值主要是"读代码不再误判"。**
`HERO_SKILL` 这个字符串牵动存档/回放/联机，**单独一刀不动**（改显示名就够，见 4.4）。

### 3.2 `SkillDef` 上"某条技能专用"的 5 个字段

`armorUp` / `magicResUp` / `atkUp` / `hpUp` / `magicAtkUp`，
注释明写给「圣旗」「圣剑觉醒」。

**实测：读取点一共 2 处**，全在 `fantasy-skills.ts`（第 82~83 行圣旗、第 119~123 行圣剑）。
**规则书、界面、AI、存档，一处都不读。**

也就是说：这五个字段**不是"污染了核心"，而是"在公共类型上占了 5 个坑"**。
搬到 `custom` 里去，成本约等于改 3 个文件、动 20 行。**性价比最高的一项。**

### 3.3 AI 侧的三条路，只有一条有"扩展声明"的口子

| 路 | 谁在用 | 技能从哪来 | 加技能要改哪 |
|---|---|---|---|
| ① `SKILL_AI_HINTS` | 奇想（2 条）、黑暗动乱（1 条） | 扩展自己声明 | ✅ 只改扩展 |
| ② 写死的 `case` | 奇想 11 条 | 抄在 `ai.ts` + `ai-v3.ts` | ❌ 两个内核各改一遍 |
| ③ 扩展自己的 `unitAi` | 黑暗动乱的 `shadow-step` / `devour` | 扩展自己推动作 | ✅ 只改扩展，但**和 ① 各自一套** |

**修真约 90 条法术在哪一条上都没有**——修真包的 `registerSkillAi` 调用数是 **0**。
修士交给 AI 用，AI 一条也不会放。这不是重构造成的，是**原本就是这个状态**。

### 3.4 修真包已经是对的，只是还没被"认可"

修真的形状：一族一个文件 → `SpellRow[]` → `defineSpellSkill` → 四个批量注册（mana / preview / effect / 族实现）。
**核心不需要认识任何一条法术**，这正是目标形态。

**唯一的问题**：这套骨架只在修真包里有，奇想/黑暗动乱/太空没走；而且 `spell-kernel.ts` 这个名字
（"spell" = 法术）把"修真专用"写进了类型里，别的包照着抄会别扭。

---

## 四、要用户拍板的四件事（**别自己定**）

### 4.1 重构到第几层？

| 方案 | 做什么 | 工作量 | 我的建议 |
|---|---|---|---|
| **A 只清命名** | `heroSkill*` 改名，其它不动 | 小（半天量级） | 不够，问题还在 |
| **B 清命名 + 收注册入口** | A + 五个注册表合成一份"技能声明"，key 统一按技能 `id` | 中 | **推荐作为本轮范围** |
| **C B + 五个专用字段搬 `custom`** | C 全套 | 中 | 顺手做，成本极低（见 3.2） |
| **D 连 AI 一起改成声明式** | C + 删掉两个内核里 22 条 `case`，全部转成扩展声明 + 补修真约 90 条 | **大** | 建议拆成下一轮 |

**我推荐本轮做到 C，D 单独立项。** 理由：C 的改动**不改任何行为**，能用现有 1117 / 391 基线全绿证明；
D 会改 AI 行为，必须走 `AGENTS.md` 第三节的量法（先量动作一致率），是另一个量级的活。

### 4.2 五个注册表合成一份声明，**key 用哪个**？

- **用技能 `id`**（推荐）：一条技能一个 id，预览/可选格/就绪检查已经在用 id；
  效果结算需要"多条技能共用一个实现"（修真 10 条法术共用一个族），所以把 **`effect` 降级成实现的名字**，
  声明里写 `impl: 'bolt'`。这样 `id` 是身份、`effect` 只是"用哪段代码"，两件事分开。
- 用 `effect`：修真的族刚好对上，但 `rewrite.ts` 里那条借 `bolt` 的法术立刻就解释不通（见 1.3 a）。

**我推荐按 `id`。** 代价：`rewrite.ts` 那条要显式写 `impl: 'bolt'`，反而把现在藏着的事写明了。

### 4.3 界面文案要不要跟着改？

`timeline.ts:425` 现在写的是 `HERO_SKILL: '英雄技'`，战报里会印成"英雄技"。
玩家点的是修士的雷法，战报写"英雄技"，这是同一类误解。

**两个选项**：改成"技能"（中性，改一行）/ 保持"英雄技"（奇想包的味儿更足）。
文案是用户拍板范围，我不定。

### 4.4 `HERO_SKILL` 这个动作字符串改不改？

**我建议本轮不改。** 它在存档、回放、联机、以及 `scripts/baselines/` 的 10 万行冻结快照里都出现。
改它 = 老存档、老回放全部认不出来。**收益（代码好看）远小于风险。**

---

## 五、建议的分步计划（**等 4.1~4.4 拍板后再开**）

按状态系统那一轮的纪律：一步一个提交，每步 `npx tsc --noEmit` + `npm run test:rules` 全绿。
**任何一步改了核心行为，都要停下来交人实机验。**

| 步 | 要做什么 | 如何验收 | 状态 |
|---|---|---|---|
| 0 | 只写文档，不动代码（本文） | 用户确认范围 | 进行中 |
| 1 | `SkillDef` 补 `impl?` 字段（可选），不接线 | tsc 绿；`test:rules` 1117 不变 | 未完成 |
| 2 | 五个专用字段搬进 `custom.fx`，改 2 处读取点 + 2 处数据行 | tsc 绿；`test:rules` 全绿；实机放一次圣旗/圣剑 | **完成**（v8→v9；新用例用**非默认数值** 7/9 验证，故意改坏迁移会红） |
| 3 | 删五个字段（搬空后） | tsc 绿（有漏读会直接报错） | **完成** |
| 4 | 新增 `SkillDecl` 合表（结算/AI/预览/可选格/就绪），**和旧五表并行注册** | tsc 绿；`test:rules` 全绿 | **完成**（`skill-decl.ts`；旧五个 registerXxx 改成写声明，几十个包一行没动） |
| 5 | 修真包改走合表 | 修真全部按 `id` 挂上；`cultivation.test.ts` 全绿 | **完成**（29 个有注册的文件全改；旧写法归零；`spell-kernel` 的批量挂载仍走旧入口，见下） |
| 6 | 奇想 / 黑暗动乱 / 太空改走合表 | 全绿；`src/` 里旧写法归零 | **完成**（C-4） |
| 7 | 删旧五表，`doHeroSkill` 只查合表 | 全绿 | **完成**（C-5） |
| 8 | 启动对账：声明了 `impl` 但没实现 → 报出来 | 造一条坏的能抓到，真实局面 0 条 | **完成**（`auditSkillDecls`，接在 `rules.ts` 末尾） |
| 9 | `heroSkill*` 改名（不动 `HERO_SKILL` 字符串） | tsc 绿；用例拴住 `HERO_SKILL` | **完成**（C-6） |
| 10 | 人实机验证 | 玩家亲口确认 | 未完成 |

**每步失败就 `git checkout -- . && git clean -fd src/` 彻底回滚并报告，不许试第二次。**

---

## 六、这一轮明确不做的

- **`HERO_SKILL` 动作字符串改名**（见 4.4）。
- **补修真约 90 条法术的 AI 提示**——属于 D（4.1），单独立项。
- **删两个内核里 22 条写死的 `case`**——属于 D。
- **平衡数值**。
- **v4（`src/core/v4/`）**——不归这条线，但出 bug 该修。
- **`scripts/baselines/`** 里的任何字节。

---

## 七、备注：本文引用的行号会漂

所有行号取自 `ba087fa6`（`liuks-branch`）。动手前用 `grep` 复核，别照抄行号。


---

## C-3 做完的记录（2026-12-04）

修真包 31 个文件里，**29 个有注册的全改完了，旧写法归零**（`index` / `unlocks` 本来就没有注册）。

### 一件事必须先说：脚本差点造成事故

写了个脚本批量做文本手术（把 `registerSkillEffect('x', (c) => {…});` 换成
`registerSkill({ id: 'x', run: (c) => {…} });`），29 个文件里 27 个一次过。

**剩下 2 个出事了：**

| 文件 | 问题 |
|---|---|
| `spirit-tower-shot.ts` | 技能 id 是 `tower-charge`，结算代码叫 `spirit-tower-shot`。脚本按"技能 id"找就绪检查，**找不到也就静默跳过了** |
| `spirit-spring.ts` / `blood-rite.ts` | 就绪检查是**多行函数**，第一版正则只认单行，同样静默跳过 |

后果：**"0 灵石时按钮该变灰"失效了**。抓出来的不是 tsc，也不是脚本自己，
是 `散灵台：灵石不足时「释放灵气」应提前显示为不可用` 这条老用例。

**所以补了一条守门员用例**（`技能声明：每一处旧写法都已搬进声明，没有漏项的`）：
修真包里只要还有 `registerSkillXxx(` 调用就红。它当场又抓出两个我漏掉的文件
（`bolt.ts` / `rewrite.ts`，它们的 id 和文件名不一致）。

**这批的教训**：旧写法在新表里**仍然能用**，所以"改了一半"不会报错，
只会让某个附挂留在旧表、某个挂到新表。这种错误只能靠"旧写法必须归零"来抓。

### `spirit-tower-shot.ts` 现在是"id ≠ impl"的样板

```ts
registerSkill({
  id: 'tower-charge',          // 身份：存档、冷却、就绪检查都认它
  impl: 'spirit-tower-shot',   // 用哪段代码
  run: (c) => { … },
  ready: (s, u) => { … },
});
```

以前这里要写两行不同 key 的注册，还得加注释提醒"必须是 skill.id 不是 effect 名，
写成后者会静默失效"。现在条声明本身就把这件事表达完了。

### 还没搬的：`spell-kernel.ts` 的批量挂载

修真 **28 个族、约 90 条法术**的预览器和就绪检查是 `spell-kernel.ts` 里
**按行循环批量挂**的（`registerPreview(rows)`）。它用的是旧入口，但仍然工作正常
（因为旧入口会往新声明里写）。**下一轮处理它**：把"批量"表达成声明，
而不是给 90 条法术各写一遍。


---

## C-4 做完的记录（2026-12-04）

**全仓 `src/` 里已经一处旧写法都没有了**（`grep 'registerSkillXxx('` 归零）。

改了 7 个文件：`fantasy-skills`（7 项）、`fantasy-packs`（9 项）、
`dark-turmoil-packs`（3 项）、`orbital-drop`、`return-to-orbit`、
`moon-buildings`、`station`（8 项 / 3 条技能）。

### 方法变了：不搬代码，只换挂载方式

C-3 里我试图把分散的注册项**搬**到一起合成一个对象，**把 `moon-buildings.ts` 改坏了一次**
（选点在最上面、结算在中间、就绪检查夹在两者之间，中间隔着一百多行，还嵌着注释）。
回退之后换了个办法：

```ts
// 以前（三行，分散在三处）
registerSkillTargetCells(ID, targetsFn);
registerSkillReadyCheck(ID, readyFn);
registerSkillEffect(ID, runFn);

// 现在（同样分散在三处，但都进同一份声明）
addSkillPart(ID, 'targets', targetsFn);
addSkillPart(ID, 'ready', readyFn);
addSkillPart(ID, 'run', runFn);
```

**代码位置一行都不动**，只是把"往旧表里写"换成"往声明里挂"。diff 干净、风险低，
而且效果一样——查的时候只有一份声明。

**这是个可复用的判断**：要在两个形状之间搬家时，先问"能不能只换入口、不挪代码"。
挪代码的收益通常只是"看着整齐"，代价却是把文件改坏。

### `spell-kernel` 的批量挂载保留了

修真 28 族约 90 条法术的 `ready` / `preview` 是 `for (const row of rows)` 批量挂的。
这套**批量本身是正确设计**（一条规则套一批法术，改文案只改一处），
所以只把里面的 `registerSkillReadyCheck` / `registerSkillPreview` 换成
`addSkillPart(id, 'ready'/'preview', …)`，循环结构没动。

### 守门员升级成全仓

`技能声明：全仓都不许再用旧写法（改一半最危险）` —— 从"只查修真包"改成**扫整个 `src/`**。
故意塞一句旧调用进去，它会红并指出行号（实测过）。

### 还没做的：AI 提示仍是"按效果名"登记的

`fantasy-packs` 和 `dark-turmoil-packs` 里各有一处 AI 提示（`dragon-egg` / `soul-devour`）。
它们现在挂进去了，但**主内核查的时候仍然按 `k.effect` 查**（`ai.ts` / `ai-v3.ts` 各一处）。
C-5 一并改成按 id。


---

## C-5 做完的记录（2026-12-04）

**旧五张表已经从代码里删掉了。** 现在只有一份 `skill-decl.ts`。

### 最容易错的一处：`implOf` 的三级回退

要判断"这条技能用哪段结算"，顺序是：

1. 声明里显式写的 `impl`
2. **技能定义自己的 `effect`** ← 修真 90 条法术全靠这一级
3. 技能 id

C-5 第一版我在这里踩了个坑：`registerSkill` 里写的是 `impl = decl.impl ?? decl.id`，
**没写 `impl` 时就默认填成 id**，于是第二级永远走不到——所有法术都报
"未实现的技能效果：bolt"，一次红了 10 条用例。

修法是：**只在真的写了 `impl` 时才记下来**，不写就什么都不记。
`addSkillPart` 自动建空壳时同理，也不能顺手把 id 记进去。

这条已写进代码注释（`skill-decl.ts` 两处），因为太容易再犯。

### 11 处查表改成按 id

| 位置 | 以前 | 现在 |
|---|---|---|
| `rules.ts` 结算 | `SKILL_EFFECTS[skill.effect]` | `effectHandlerOf(implOf(skill))` |
| `rules.ts` 就绪 | `SKILL_READY_CHECKS[k.id]` | `skillDeclOf(k.id)?.ready` |
| `ai.ts` / `ai-v3.ts` | `SKILL_AI_HINTS[k.effect]` | `skillDeclOf(k.id)?.ai` |
| `main.ts` 预览 ×4 | `SKILL_PREVIEWERS[skillId]` | `skillDeclOf(id)?.preview` |
| `main.ts` 可选格 ×2 | `SKILL_TARGET_CELLS[skillDef.effect]` | `skillDeclOf(skillDef.id)?.targets` |
| `rl/legal.ts` | `SKILL_EFFECTS[skill.effect]` | `effectHandlerOf(implOf(skill))` |

测试和探针脚本（`cultivation.test.ts` / `space.test.ts` / `probe-skill-ai.ts` /
`probe-dark-turmoil.ts`）也一并改了。

### 启动对账的边界（重要，别扩大）

`auditSkillDecls()` **只查两种**：
  · 显式写了 `impl` 的——它明确说"用那段代码"，就得有那段；
  · 自己带了 `run` 的（其实已经被上一条覆盖）。

**只声明了 id、什么都没写的不查。** 修真 90 条法术就是这种——
它们的结算在技能定义的 `effect` 里，审计这一刻手上没有技能定义。
硬查会一口气误报 77 条（真试过）。

那种情况由运行时兜底：`doHeroSkill` 找不到结算会明确报
"未实现的技能效果：xxx"，不再静默。

### 守门员用例保留

`技能声明：全仓都不许再用旧写法（防止旧入口被加回来）`——
旧入口删了以后它恒绿，但留着是**防有人为了省事把旧入口加回来**。
一旦加回来，"改一半不报错"的坑就重新出现。


---

## C-6 做完的记录（2026-12-04）

### 改了什么名字

| 旧 | 新 | 为什么 |
|---|---|---|
| `doHeroSkill` | `castSkill` | 放一个技能。修士放雷法不是"英雄技能" |
| `heroSkillsOf` | `activeSkillsOf` | 返回"这个单位现在能放什么 + 冷却/就绪" |
| `heroSkillCandidate` | `skillCandidate` | 候选技能 |
| `heroSkillBlock` | `skillBlock` | 技能区（界面上那一块） |

顺带把 `ui/panel.ts` 里的 `myHeroes` → `mustCastUnits`、`heroBlock` → `mustCastBlock`——
那两个变量从来装的就**不是**英雄，是"有必放技能的单位"（修士也算）。

共 21 个文件，纯改名，没动任何逻辑。

### 一个字都没动的两样东西

| 没动 | 为什么 |
|---|---|
| **`HERO_SKILL` 字符串**（30 处） | 存档、回放、联机协议都认它。改了不会报错，只会让老存档里所有技能动作变成"未知动作"被跳过 |
| **`data-act="hero-skill"`**（界面事件名） | 内部协议，玩家看不见；改了只是增加风险 |

新增用例 `技能：改名之后动作字符串 HERO_SKILL 一个字都没变` 钉住这两件事：
动作名还是 `HERO_SKILL`、战报上印的字不含"英雄"、新函数名确实存在。

### 一个要留意的边界

`scripts/roguelike` 那边有个同名局部函数 `castSkill`（在 `battle-screen.ts` 里），
和核心的 `castSkill` **作用域不同，不冲突**。但如果将来要把两边合并，得先想清楚。
