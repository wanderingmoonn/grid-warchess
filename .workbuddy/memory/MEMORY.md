# 项目长期笔记（索引：只留指针和"别再踩"；细节都在 docs/ 和 .workbuddy/memory/ 的日志里）

> 本文件只做"总入口 + 规则"，正文尽量压到 3 千字内；进度一律看 `docs/ROADMAP.md`。

## 总规矩（用户原话要求，每个新窗口先读）

- **说话方式**（2026-11-27）：不要用太多术语，不要不加解释地用变量名/函数名（第一次出现要一句话说清），语言直白，多用具体数字和日常类比。
- **文档只写步骤 / 进度 / 验收**（2026-12-03）：不要让读者抓不到重点；背景依据单独写，别混进进度表。
- **进度只看 `docs/ROADMAP.md`**（2026-12-04）。`PLAN-*` / `PROGRESS-*` / `*-HANDOVER` 只查"怎么做"，不写进度。
- **改文案要顺手提交**（2026-12-06）：纯文本改动（关卡 say/card、旁白、提示语）跑完 `test:rules` 直接 commit + push，不等用户说提交；代码改动照旧。
- **收尾三条**（AGENTS.md）：改完就 commit → 推到对应分支 → **发布必须等用户明说"发/上线"**。先看 `git branch --show-current`。
- **v4（`src/core/v4/`）是别人负责的**：代码和文档都不许动（2026-12-02 教训：别为"数字好看"越界）。
- **重构期不 push、不在 main 上做**（AGENTS.md 二·五）；一次只做一个模块，做完停下等人验收。
- **测试只盯规则，不钉数值和文案**（AGENTS.md 二·二）：标题要能读成一句规则；钉具体数字/整句文案的测试是错的。

## 分支现状（2027-01-02 更新）

- **当前分支 `Containment`**（= origin/Containment）：收容扩展线。收容关卡做到 **C-8「不灭孽蜥」**（C-1~C-8 落地；C-8 断头支线，死境之门 C-9 已占位 `containment-deathgate` 待做）。细节看 `docs/ROADMAP.md` 与 `PLAN-CONTAINMENT-LEVELS-2026-12-27.md` §九~§十二。
- 收容 R4 四种无兵种收容物（地形 / 物品 / 世界规则 / 能力）已做完；「异空间」类讨论稿见 `docs/DESIGN-CONTAINMENT-SPACES-2026-12-25.md`。
- C-8 机制要点：`LevelSeats.keepStandingWithCity`（兵光但城在不算出局）、`modifier.extraSurviveRounds`（困难「久守不怠」多守 10 轮）、`onSiegeStrike`（砸城不破防也触发无限适应攻翻倍）、`killTarget.unitTypes`、`magicKills`/`unitMax` 判据。
- R4 已完成四种形式：地形（螺旋路/献祭池）、物品（9 只）、世界规则（半衰期/破晓之时/常态/死亡终结）、能力（幸运儿/勺子/渡劫者）；验收探针已清（F 步）、收尾 G 步 ci 过。E 步细节 → PLAN §九；`lucky-veto.test.ts` 9 项、`test:rules` 1977 + 搜打撤 38。
- **幸运儿随机重抽 = 「动作后置校验」**（2026-12-25 晚定，不是候选组钩子、也不是 rng 拦截）：口子 `src/core/ai-action.ts` 的 `aiNextCheckedAction`（被否 → 不执行 + 推进 `s.seed` + 记 rejected + 重抽，上限 1000）；收容包判断 `containment/lucky/reroll.ts`（经 `veto-hook.ts` 注册）；调用方 main / 肉鸽战斗屏 / 关卡编辑器 / sim-ai / bench / diag-mechanics 都走它；网络内核 `netNextAction` 不走。
- S1 随机数收口：`src/core/rng.ts` 唯一入口 `roll`；`hashPick`/`aiNoise`/`nextRandom` 全是薄包装；`setRollVeto` 是预留口子（现在没人用）。
- 物品层细节：`docs/PLAN-ITEM-REFACTOR-2026-12-20.md` §三~§五 做法、**§七·五 收尾坑清单**（克隆要摘 `itemTable`、`#g:` 兼容别删、同类只生效一件、加 `Expansion.items` 要重生成手册、`picked` 是旧账别再写、服用按钮在背包页）。

## 收容 R4（2026-12-25 交接窗口用）

- **四种无兵种收容物**（`ContainmentModule` 可写 `units: []`）：**地形 → 物品 → 世界规则 → 能力** —— 四种都已在 2026-12-25 前做完。
  **下一个窗口做「异空间」类**（新加的一类）：把「口袋次元」那种懒创建的新棋盘变成收容物的一种形式；缺 `ContainmentModule.spaces` 字段（讨论稿 §2.1）。
- 文档入口：`PLAN-CONTAINMENT-R4-2026-12-21.md`（§十 交接 = 新窗口入口）；**`DESIGN-CONTAINMENT-SPACES-2026-12-25.md` = 异空间讨论稿（§三 7 个待拍板问题）**；冲突 `AUDIT-CONTAINMENT-CONFLICTS-2026-12-22.md`；AI 流 `DESIGN-TURN-AI-FLOW-2026-12-22.md`。
- 这次地形线新增的核心能力（后面几类会用）：
  - `forcedWalk`（逐格走，过 `onUnitStep` + `askDisplaceGate` + `askMindGate`）、`changeTerrain` / `terrainChangeVeto`（改地形前裁决，异常场）、
    `askKillVeto`（死亡前裁决）、`askMindGate` / `notifyMindApplied` + `GameState.actCtx`（心智扭曲）、
    `stagedFor`（已修：会连 `extraAbilities` 一起算）。
- 交接口径（用户 2026-12-22 定）：
  - 恐惧光环**不**豁免收容物阵营（收容物照样被驱赶）；**记忆修改光环**豁免收容物（不改收容物阵营、也不把普通单位改成收容物阵营）；
  - 收割者是飞行单位，生成只挑空献祭池格；
  - 献祭池即死深度 1 + 死亡前裁决；异常场 螺旋路 1000 / 献祭池 100。

## 当前状态（2026-12-18 核对）

- **席位与回合线**：`docs/PLAN-SEAT-TURN-2026-12-18.md`——排法 A 的 0/1/1b/2/3.2/3.3/3.5 + 第八节都做完（`round`/`seatTurn`、7 席、收容物认领独立席位、默认胜负改「或」、C6 窗口模型）；**下一步第 4 步「动态席位」**。交接看该文档第十一节。
- 存档 **v18**（v15→v16 清污染、v17 丹药→items、v18 `#g:` 兵种→基础兵种+items）；旧存档兼容只许写在 `src/core/save-migrate.ts`（规矩见 `docs/SAVE-COMPAT.md`、AGENTS.md 五·五）。
- **物品层 R3（2026-12-21 收尾，A~K 全绿）**：`Unit.items` + `Expansion.items`（`ItemDef`：`slot/activate/visible/mods/group/rank/onUse/useProblem/unitForm/onDropOnDeath/consume/left`）；远征 3 格 / 修真丹药·藏书·法器 / 装甲模块全部并表，`#g:` 派生兵种已删；上帝模式有「物品增删」页签；单位侧栏改页签「详情｜背包 / 装备」；规则书有物品表；`DeployUnit.items?` 白名单。收尾坑 → `docs/PLAN-ITEM-REFACTOR-2026-12-20.md` §七·五。
- 主线：第 1~4 章已做完（第 4 章 `10f535bf` 现已在本机各分支）。故事和玩法是用户自己定的，**下一章先问用户，别自己编**。
- 扩展包：修真 35/35 美术画完（`docs/ART-AUDIT-CULTIVATION-2026-12-12.md`，第三节=16 条通用美术规则，动手画前先读）；黑暗动乱 0/27（`docs/ART-AUDIT-DARK-TURMOIL-2026-12-13.md`）；**收容 6 单位 SCP 原作形象美术**（main v0.9.198，2026-12-20 合入）。
- **地形重构 R1（2026-12-20 完成）**：`docs/PLAN-TERRAIN-REFACTOR-2026-12-20.md` A~G；定义归扩展（`TerrainDef.owner` 扩展 id）、`passage` 四值代替 `passable`/`navigable`（已删）、`TerrainDef.hooks`（onEnter/onTurnStart/onLeave）、兜底 void、验收地形 `silt-probe`。
- **世界规则重构 R2（2026-12-20 完成，等实机验收）**：`docs/PLAN-WORLD-RULE-REFACTOR-2026-12-20.md` A~F；`Expansion.subRules`、`tactics` 包（12 子条目）、`TOGGLE_RULE` Action、`AbilityApi.setRuleOn`、`onRuleEnabled` 钩子、验收子条目 `probe-rule`。
- 技能重构暂缓（`docs/PLAN-SKILL-REFACTOR.md` 备查）；平衡现阶段不做。
- **肉鸽 2.0 中立单位（2026-12-19 已看过，用户定：保持现状）**：原靠 `seats.hidden` 让 C 席不占回合，第 4 步改 `seats.passive`，现改成三态 **`SeatState`**（`active` / `passive` / `dormant`）——`seats.state: { C: 'passive' }`；`dormant` 是预留态（平时 passive、被打转 active）。详 `.workbuddy/memory/2026-12-19.md`。
- 各条线的细节和历史：`.workbuddy/memory/2026-12-*.md` 日志 + `docs/`。

## 已定下的设计口径（别再重查）

- **上帝模式** = 普通战役 + 一组能力 `config.god.*`（`place` / `freeMount` / `fogView` / `knob`）；`me()` 返回 `null`；占位用 `state.current`。细节 → `docs/PLAN-GOD-REFACTOR-2026-12-14.md`。
- **气温**只认高度：`terrainHeightOf` × −3.4°C/层，不封顶、不留例外；`TUNING.heightTemp = -34` 是唯一旋钮；高山=3 层（不是 ∞）。
- **战力评级**（第二个永恒难题，2026-12-11 改向）→ `docs/DESIGN-COMBAT-MOMENTUM-2026-12-11.md`：队伍不存在、用血当单位、算"这一回合的势头"；不许出现"总战力"、账本不许加总。旧文档只查"为什么不能那样做"。
- **状态系统并表已完成**：核心状态 18→1（只剩减速），35 条归扩展；细节 `docs/STATUS-UNIFY-HANDOVER.md`。还剩 T2 魔攻魔抗污染核心（`docs/TODO-MAGIC-IN-CORE.md`）、T3 `putStatus` 签名缺 `state`。
- **AI 通过率不是难度尺子**：AI 过了不代表简单，没过不代表难（用户 2026-12-07/08 两条原话）；难度只看"这关要求玩家做什么决策"。**不许拿 `scripts/level-clear.ts` 通过率当验收标准**。
- 星球/地形/太空/阶段 5 各线已收尾 → 详见各 `docs/*.md`；太空 AI 不会玩（没接 `aiGoals`/`unitAi`），这条"先不管"。

## 引擎事实（别再记错）

- 攻击同时置 `moved` → 不能"先打再走"，"先走再打"合法。
- 一座城 2×2=4 个产兵格，一回合最多造 3~4 个兵；浅滩对陆军可通行。
- 桥不占位 → "这格有没有人"用 `rules.occupantAt`。
- 可见性：`state.fog` 有没有雾；`config.seeAll` 允许看全图；"能不能看见"和"能不能打着"是两件事（开火要过 `canSeeTile`）。
- 考题是快照（`exams/*/snap.json` 写死兵种，不吃 `config.ts`），所以改平衡不影响考题红绿、实战读数不可比。
- `DEFAULT_CONFIG.expansionIds = ['tactics', 'bloodbath', 'turn-order-comp']`（R2-C 起 = 「战术与规则机制」整包 + 只勾血战/先后手补偿两条；`resolveExpansionSelection` 分清「整包 / 包+部分子条目 / 子条目单开」）；`height-terrain` 已并进本体。
- **加关卡/加字段的坑**：`validateLevel` 是白名单（`LevelDef` 加字段必须同步改 `level.ts` 的返回对象）；换关卡兵种要一起查 `deploy` 和 `goals`（否则第一手白送胜利）；不挂 `aiProfile` ≠ 敌人不动（看 `seats.ai`）。
- **天气方向**（2026-12-14 踩过）：`BoardView.glyph` 是屏幕上的字、朝向是死的；风向这类要指向世界的东西必须走 `arrows`。
- 24×24 标准图只用标准图（`docs/STANDARD-MAPS-24.md`）；`world.foeCombat` 是克隆对象，别和 `actFor` 的 `s` 混。

## 常用命令

```bash
npm run ci                  # 类型 + 规则 + AI + 冒烟 + 规则书 + 构建（一轮最多一次）
npm run verify:ai           # 动 AI 后的收尾验证
npm run manual              # 重生成规则书；必须和代码同一次提交（ci 有 diff 闸）
node --experimental-strip-types scripts/ui-shot.ts angled   # 斜俯视棋盘截图（.tmp/shots/）
```
- 改规则内核/合并别人分支/发版前才跑 `ci`；只改 CSS 跑 `test:css` + `test:contrast`；只改 `src/ui/*.ts` 跑 `test:ui`；只改 `src/core/*.ts` 跑 `test:rules`。同一条命令一轮只跑一次。
- 改动前先量动作变化率（`npm run probe:agreement`），变化 < 5% 就别跑胜率 A/B。

## 别再做的事（血泪）

- 别用绝对词描述规则（"打不到/免疫/一定"——先去读判定函数，把同格、2×2、层级、地形这些例外找全）。
- 别为了测试整齐去批量删老测试；改到哪条、它挡住了合理改动，就顺手改成守规则。
- 美术/设计类改动属于"方案"：先出对照图等用户拍板再写代码。
- 给用户展示棋盘版本默认用「B 台阶」，对照时再补「C 连续缓坡」。
- 检索代码默认跳过 `scripts/baselines/`（冻结的历史 AI 快照，约 10 万行）。
- 别碰 `_publish/`（发布产物）；`npm run manual` 产物要一起提交。
- 老回放永远修不好（按今天规则重跑），别许诺。
- 新规则先量触发率（< 1 次/局无效，当场删）；连续两次中性就换层。
- **批量改注释要先确认是"只删标记"**：2026-12-21 用正则清 `R3 物品层 · X 步` 标签时，差点把不含这个标签的 `（2026-12-17）：` 括号也吃了；正则只锚定要删的标签，改完 `git diff` 抽三行看，再跑 `tsc`。
- **`Expansion.items` 一非空，规则书那册就多一节 `pack-items`**：加物品后 `npm run manual` 必须一起提交（ci 的 diff 闸会红）。
- **`state.itemTable` 里的物品定义带函数**（`onUse`/`useProblem`）：任何 `structuredClone(state)` 前要摘表、克隆后 `itemTableFor` 重拼；新代码往 `state` 上加新克隆点别忘了。
