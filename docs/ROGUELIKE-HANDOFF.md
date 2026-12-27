# 肉鸽 2.0 交接文档

> 写给下一个接手的人（或下一个 AI）。**先读这一页**，再去 `ROGUELIKE-INDEX.md` 查细节。
> 版本：2026-12-27。分支：`feat/roguelike-2.0`。

---

## 一、现在是什么状态

| 项 | 现状 |
|---|---|
| 是什么 | 「肉鸽 2.0」——肉鸽的 if 线：把整个游戏的内容揉进三层，每层 10 步 × 2 门 = 20 房（事件 4 : 商店 2 : 休整 4 : 战斗 10） |
| 跑得怎样 | **L1–L3 已实现并可玩**；L4（远视 / 众生 / 第三张 L4·奇想线，名待定）**只有设计，没有实现**（`ROGUELIKE-L4.md` 已升 v0.6：三张、支史一对一，正史不进 L4） |
| 入口 | 标题页「肉鸽 2.0」按钮，或 `/?rogue=1`（加 `&rogueSeed=…` 复现，`&rogueAuto=win` 预览流程） |
| 代码规模 | `src/roguelike/` 12 个文件约 9 600 行（含注释 2 600 行）+ `scripts/rogue-*.ts` |
| 测试 | `npm run test:rogue` 全通过；`tsc --noEmit` 干净；`npm run test:rules` 通过 |
| 与主线关系 | 已同步 `origin/main` 至 **v0.9.257**（merge commit `36ea91e5`，1783 个提交） |

**这一轮（12-27）刚做的事**：合入 main v0.9.257、解 4 个冲突文件、修 11 个因合并暴露的 UI 测试、更新 `ROGUELIKE-DEMO.md` 的过时表格、补一份叙事 v0.2 的评审意见（未落文档，见 §六）；**晚：L4 设计稿升 v0.6（L4 改支史一对一：正史不进 L4；加速史→远视 / 修行史→众生 / 神话史→第三张 L4（形式已定、命名待定）；见 §七·1）**。

---

## 二、怎么跑、怎么测

```bash
npm run dev          # 打开 http://127.0.0.1:5178/?rogue=1
npm run test:rogue   # 肉鸽冒烟（无头 + jsdom UI + 搜打撤抽取）
npx tsc --noEmit     # 类型
npm run test:rules   # 规则层（合并 main 后已跑通）
npm run rogue:balance  # 四支史强度巡检（三档实际发放 / 敌人预算两张表）
npm run rogue:content  # 内容表 md/tsv/xlsx 重新生成（xlsx 是参数表，别覆盖）
```

**四个场地**：改「兵池 / 世界定性」去 `packs.ts`；改「内容（方略/事件/藏品/决议）」去 `data.ts`；改「流程 / 编成 / 结算」去 `run.ts`；改「一关怎么翻成 GameState」去 `battle.ts`。

---

## 三、代码地图（`src/roguelike/`）

| 文件 | 职责 | 何时进 |
|---|---|---|
| `entry.ts` / `mount.ts` | 地址入口与挂载点（平时不加载） | 改入口时 |
| `app.ts` | 界面与流程：开局 → 层地图 → 房间 → 战斗 → 结算；局外检视栏；自动存档 | 改 UI 流程 |
| `run.ts` | 纯逻辑：房间图生成、效果结算、跨层推进、敌人编成（不碰 DOM） | 改规则 / 编成 |
| `data.ts` | 全部内容表：方略 / 四支史 / 事件 / 藏品 / 决议 / 休整池 | 改数值 / 文案 |
| `packs.ts` | 扩展接入：28 个包定性（`PACK_PLANS`）、`poolOf` 兵池现算、开局可选包 | 接 DLC / 兵池不对 |
| `battle.ts` | **与规则层唯一的适配层**：一关→`GameState`→打完翻回来 | 碰 core 接口 |
| `battle-screen.ts` | 战斗屏：复用战役模式面板 / 预览 / 缩放，自写选择、强制模式、外人卡、守城波次与 AI 循环 | 改战斗交互 |
| `types.ts` | 数据形状 | — |
| `save.ts` / `rng.ts` | 局内存档（localStorage）+ 可复现随机 | 改存档形状要记得 +`SAVE_VERSION` |
| `rogue.css` | 样式（全 `rg-` 前缀） | — |

**依赖方向**：`app → run → data / packs → core`；`battle-screen → battle → core`。`run.ts` 和 `data.ts` **不碰 DOM**，可以在 node 里直接跑。

---

## 四、必须知道的约定（踩过的坑）

1. **绝不向 main 推送**；工作一律在 `feat/roguelike-2.0`。
2. **同步 main 时以 main 为准**：core / UI 跟着主线走，我们改自己的 `src/roguelike/*` 去适配，不把肉鸽写法反向塞回主线。
3. **`src/core` 是别人的地盘**：本分支只做了两处「只增不改」——`rules.ts` 的 `attackableTargets` / `siegeTargets` 加「不列友军」判据（三席同盟 / 中立单位必需），`cultivation/identity.ts` 加 `baseUnitId()`。别再加第三处，需要就转成我方适配。
4. **本机推送要带参数**：`git -c http.sslBackend=openssl -c http.sslVerify=false push`（schannel 会报证书错）。
5. **「肉鸽」与「肉鸽 2.0」是两套东西**：原版肉鸽在 `src/core/roguelike/`，**一个字节没动**；我们只是标题页并排加了个按钮。
6. **「回旋镖」是校内梗**（反复改平衡），只做彩蛋，不进主线。
7. **单位是「兵种 + 坐标」，没有个体**（没有 `UnitInstance`）——这是很多设计（词条跟人、老兵感情）落不了地的根因。

---

## 五、主线合并带来的变化（这一轮重点，已解完）

合 `origin/main`（v0.9.257）时 4 个冲突文件，处理方式：

| 文件 | 怎么合的 |
|---|---|
| `.gitignore` | 两边都留（我们加的 `output/` + main 的 `*.miora`） |
| `scripts/rogue-smoke.ts` | import 并集；core 层 `step` 已换成 `applyAction`（我们旧版引的 `step` 已不存在） |
| `src/roguelike/app.ts` | 留 main 的 beta devtools 桥（`registerRogue2BetaBridge` / `syncBgmScene`）+ 我们的自动存档（`autosave` / `saveChip` / `hhmm`、`savedAt` / `saveFailed`） |
| `src/roguelike/battle-screen.ts` | 留 main 的新 `runAi`（`aiEngines.v1()` / `presentAction` / try-catch / `aiError`）；把我们的「制胜先机」（`idleSeat` 一次跳过）**重插到新循环里**，`step(state, END_TURN)` 改 `applyAction(state, {type:'END_TURN'})` |

**合并后暴露并修掉的测试问题（不是回归，是两套语义撞了）**：
- main 新加了 `[6c] 攻坚战` 的 11 项 UI 测试，里面写 `bonusAtk: 20`——那是**主线旧语义（绝对加值）**。
- 我们分支早把 `bonusAtk / bonusArmor / bonusHp` 改成了**比例**（0.1 = +10%）。`20` 于是变成 ×20 → 一箭秒城，11 项全挂。
- 修法：`scripts/rogue-ui-smoke.ts` 里 `bonusAtk: 20` → `bonusAtk: 2`（约等于「+20 攻」）。**以后改 `BattleInit.bonus*` 记得这里是比例，不是百分数。**

**顺便清理的**：`battle.ts` 头注释还提到已删除的 `seats.cityless` 豁免，改成现行口径（「不摆城位 + 兵打光即出局」）；`ROGUELIKE-DEMO.md` 的「存档：不落盘」与行数表已更新到 12-27。

**没被合并带坏的东西**：`test:rules` 通过，`tsc` 干净，`test:rogue` 全绿。主线的席位三态（`passive`）、胜负新口径（占光城 + 清光兵）与我们 `battle.ts` 的用法对得上——`isPassiveSeat` 已在用。

---

## 六、还没落的：叙事 v0.2 评审意见（等拍板）

合作者 11-30 的 `肉鸽2.0叙事架构大纲_v0.2.docx`（**在微信文件夹**，不在仓库；v0.1 在 `docs/ROGUELIKE-STORYLINE.md`）改了大纲，并提了三条试玩问题。已给评审意见，**尚未写进文档**：

**有待拍板的 6 条**：① L1 正史线补偿叠了三项太肥（→建议只留军费）；② L4「准入代价＝全体老兵强制退役」与 L4「老兵死了补不回来」冲突（→建议「本局不入账」）；③ 法令效仿没写折扣（→敌方抄七成）；④ 营缮司用时代钟结算须保前半层能买；⑤ 司天监「历史记录」定义太虚；⑥ 代际履历「已阵亡 3 次」只记换层阵亡，否则变段子。另加一条：结算盖章旁要有「账本多了什么」的正反馈。

**三条试玩问题的回答（已给方案，待定）**：
- **修真线 L3 没新血** → 不给新修士（会破「末法」），改「喂」：境界靠丹药（L3 商店挂「丹药行」），不靠钟涨。
- **奇想线进众生过不去** → 根因是神话缺 e7–e8 段位；提「古神化」局内变体（4 只，复用原图）+ 建议胜利条件从「击杀」改「封印进度」。**（12-27 已定：奇想改走自己的第三张 L4，不再进众生——见 INDEX 105–106；「古神化」4 只挪作第三张 L4 的 Boss 素材。）**
- **局外货币** → 定案**「军功」**（已口头定）：战利品二选一「收人 / 记功」；金币＝一代人的钱（没有城就没有市场），军功＝番号的信用，两者不通兑。**代码尚未实现**。
- **名字**：定了要给新正式名？没有定案（给过两轮候选，均未选中）。

---

## 七、未完成 / 下一步

1. **L4 未实现**（`ROGUELIKE-L4.md` 已升 **v0.6**：三张 L4＝远视 / 众生 / 第三张 L4·奇想线（2 席无城、一张地契定四结局；层名 / Boss / 结局名待定），**正史不进 L4**）。待办：远视 / 众生两张 40×40 城战图（含**玩家城能产兵**）、第三张 2 席无城图、剧情战不判负、深空航线。**旧稿说的"第 5 席扩 `'E'` / 仙帝无城特判 / 地图上限 40"主线已解决（12-27 核过，见 L4 §0.2），不用再做。** 这是最大的一块。
2. **叙事改名未落地**：v0.2 定三家为「营缮司 / 均输署 / 司天监」、钟楼→「司天台」、破钟→「停摆」——**代码与文档里还是「守墙人 / 持秤者 / 守钟人」「钟楼」**，要改是一大串字符串。
3. **军功（局外货币）未实现**（见 §六）。
4. **v0.2 那 6 条评审意见未写进文档**（见 §六）。
5. 既有待定：科技树 / 元进度 N0–N10 / 建筑卡 / 方略被动操作化 / 敌人成长数值 / 盘口信息价 / 三家最终名 / **第三张 L4 的层名、Boss 名、四结局名（形式已定，名字再议）**。
6. `ROGUELIKE-DEMO.md` 的文件表是 12-27 的数，改完代码记得顺手刷。

---

## 八、文档该按什么顺序读

1. `ROGUELIKE-INDEX.md` — 总索引 + 已定决议 1–107 + 待定问题 + 核实过的代码事实
2. `ROGUELIKE-DEMO.md` — 实现说明：做了什么、怎么跑、与设计的差异
3. `ROGUELIKE-STORY.md` / `ROGUELIKE-STORYLINE.md` — 叙事骨架、完整故事线
4. `ROGUELIKE-FLOW.md` — 房间图结构（**结构以它为准**）
5. `ROGUELIKE-L4.md` — **三张终局层设计（v0.6）**：远视 / 众生 / 第三张 L4（奇想线，名待定）；约束重核 + 补票
6. `ROGUELIKE-CONTENT.md` / `肉鸽内容表.xlsx` — 内容总表 / 参数表
7. `ROGUELIKE-RELICS.md` / `ROGUELIKE-RISKS.md` — 藏品词条 / 风险与待定
8. `ROGUELIKE-EXTRACT.md` — 搜打撤（并行线，别和 2.0 混口径）

---

*2026-12-27 ｜ 合并 main v0.9.257 后整理；同日晚随 `ROGUELIKE-L4.md` v0.6 同步 L4 改动（三张 L4、正史不进 L4、第三张 L4 形式已定、命名待定）*
