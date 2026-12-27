# 搜打撤模式（Roguelike Extract）下一步实现方案（2026-12-13）

> **定位**：紧接 `docs/ROGUELIKE-EXTRACT.md` 已落地的第一批切片（`items.ts` 3 格与 10 件装备、`loot-spots.ts` 三档箱与守卫塔、`runner.ts` 按钮主动撤离、`profile.ts` + `storage/rogue.ts` 基础存款），补齐 **「个体养成 + 三层仓库 + 许可解锁 + 委托板 + 完整存档与导入导出 + 全端 UI」** 闭环，并拆分出可直接交给 Codex CLI（`gpt-6.3-astra`）分阶段实现的工程清单。
>
> **边界约束**：
> - 只演进 **搜打撤（肉鸽 1.0 主线：`src/core/roguelike/*`、`src/storage/rogue.ts`、`src/ui/roguelike/*`、`src/main.ts` 的 `rogue` 控制器）**；不动 `src/roguelike/`（肉鸽 2.0）与常规战役/关卡规则。
> - 保持 `src/core/rules.ts` 零破坏：只新增极少量可选字段（如 `Unit.rosterUid`），对普通对局与旧存档零影响。

---

## 一、现状盘点 vs 核心缺口

| 维度 | 当前已实现 | 核心缺口（本方案解决） |
| --- | --- | --- |
| **个体兵与经验** | `RosterUnit` 仅有 `type / hp / cardLv / gear / serial / record.kills`；`serial` 结算按数组下标重排；无经验/等级 | 缺永久 `uid` 与单调递增编号（`R-0001`）；缺 `unit ↔ roster` 战场绑定；缺搜刮/生还经验公式（`expForRank`）与等级面板加成 |
| **仓库与装备流转** | `RogueProfile v1` 只存 `gold / keys / bestStage / runs / clears`，开局全额取空；整备面板只能点装备直接卖 | 缺**三层仓库**（永久解锁型号 / 跨局兵营个体 / 共享装备库）；无法在兵与仓库间穿脱配装；无「兵种解锁许可」实物物品；无法选出勤编队 |
| **局外驱动（合同）** | 未实现 | 缺 3 槽委托板（采购 / 侦察 / 清除 / 押运），缺「解锁许可」保底获取路径与局内合同进度追踪 |
| **存档与容错** | `warchess:rogue:progress:v1` 单键存 `{ profile, run }`；刷新后 `rogue.snap` / 战场箱子/拾取状态与 `stageStart` 易断层 | 缺 `v1 → v2` 无损自动迁移；缺**存档导出码 / 导入码**（版本 + 校验和）；缺战中续盘完整性与备份回滚 |
| **UI 体验** | `run-screen.ts` 直接显示英文 `u.type`；无仓库页签；结算卡缺少战利品变现/治疗/经验/合同明细；局内缺撤离预估与 3 格余量 | 需要完整的 **基地整备台（4 页签）**、**局内搜打撤 HUD 浮条**、**结算细账卡**，且兼容浅色 `legacy` / 深色 `modern` 与窄屏移动端 |
| **地图与战区结构** | 16×16 线性三幕九场，敌人每回合强制 `rush` | **去爬塔化，改为「自由选战区 · 单趟进出回基地」**：低时代战区（E1~E2）保持 16×16~20×20 紧凑节奏；高时代战区（E4~E5 高机动载具/重炮）弹性扩大至 24×24~32×32，拉开浅区/深区风险梯度 |

---

## 二、功能与核心数据设计

### 2.1 个体兵档案与经验系统（新增 `src/core/roguelike/exp.ts`）
1. **扩展 `RosterUnit`（向后兼容旧档）**：
   ```ts
   export interface UnitRecord {
     sorties: number;   // 出勤次数
     extracts: number;  // 成功撤离次数
     kills: number;     // 累计击杀（仅展示，不给经验）
     loot: number;      // 累计带出物品价值
     lastLayer: number; // 最近到达层/幕
     wounds: number;    // 重伤次数
   }

   export interface RosterUnit {
     uid: string;                 // 永久唯一 id，如 "u_0001"（旧档缺省自动补）
     serial: string;              // 展示编号，如 "M-0001" / "R-0042"
     type: string;                // 基础兵种 id
     hp: number;                  // 当前血量（伤情由此推导）
     cardLv: number;              // 兼容既有兵种卡等级
     exp: number;                 // 累计经验（0 起）
     rank: number;                // 0~9，由 expForRank 推导
     gear: (string | null)[];     // 3 格（穿戴与携带共用）
     record: UnitRecord;
   }
   ```
2. **战场个体绑定**：
   - 在 `Unit`（`src/core/types.ts`）新增可选 `rosterUid?: string`；`startRogueStage` 铺兵时写入 `u.rosterUid = r.uid`。
   - 撤离结算 `settleStage` 通过 `u.rosterUid` 精确找回原 `RosterUnit`，保留其 `uid / serial / exp / record`，并累加本趟击杀、出勤、撤离、带出价值与伤情；战场新招募且活着撤回的兵自动签发新 `uid / serial` 编入兵营。
   - 阵亡或留在城外的兵从兵营永久移除（真死，编号作废），城外未死单位按既有口径折半发抚恤金。
3. **经验公式（严格落实 `ROGUELIKE-EXTRACT.md` §5）**：
   - 仅来自 **搜刮** 与 **生还撤离**（击杀不给经验）：
     - 散落箱（1 档）：`+4`；上锁箱（2 档）：`+8`；守卫箱（3 档）：`+12`（离己方城更远的深处区 `×1.3`）。
     - 防刷护栏：同一兵本局开同类箱子第 3 个起经验 `×0.5`。
     - 成功撤离：本局搜刮经验 `×1.5`（固定值归每个生还者，不按人头摊薄）；空手生还保底 `+5`。
   - 等级阈值复用 `src/core/cultivation/progression.ts` 的 `expForRank`（1~6 级：`10 / 30 / 70 / 133 / 222 / 361`），每级给予克制的面板成长（如 `atk +1`、`maxHp +8%`，通过 `compile.ts` 同套派生变体注入，不改原表）。

### 2.2 三层局外仓库与「兵种解锁许可」（新增 `src/core/roguelike/stash.ts`）
将局外档案 `RogueProfile` 从“存钱罐”升级为三层结构：

| 层级 | 字段 | 规则 |
| --- | --- | --- |
| **型号层（永久知识）** | `unlockedUnits: string[]` | 默认含 E1 基础兵（`militia`、`archer`、`ge`、`scout`）；其余兵种需 **金币 + 1 张对应「许可」物品** 永久解锁，解锁后可在基地直接花钱招募新兵入营 |
| **个体兵营（会死资产）** | `barracks: RosterUnit[]` + `nextSerial: number` | 活着撤回的兵留在兵营（带血量、等级、战绩、3 格装备）；出勤前自由勾选最多 `cityCapacity` 人组成出征小队（支持留 1~2 个裸装便宜兵当“搬运工”） |
| **共享物品库（装备 + 许可）** | `stash: string[]` + `permits: string[]` + `gold` + `keys` | 撤回的多余战利品不再只能自动卖掉，可选择 **入库留用** 或 **一键变现**；装备可在「仓库 ↔ 兵的 3 格」自由穿脱、转移、出售；「兵种许可」在守卫箱/深处箱掉落且占 1 格携带位，活着带回后进入 `permits`，用于解锁型号或直接卖钱 |

**基地整备交互动作（全部做成纯函数，便于单测）**：
- `equipFromStash(profile, uid, slot, stashIdx)` / `unequipToStash(profile, uid, slot)` / `swapGear(profile, uidA, slotA, uidB, slotB)`
- `sellStashItem(profile, stashIdx)` / `buyRecruit(profile, unitType)` / `healUnitInBarracks(profile, uid)` / `healAllBarracks(profile)`
- `unlockUnitWithPermit(profile, permitId)`（消耗许可 + 金币 → 永久加入 `unlockedUnits`）
- `deploySquadForRaid(profile, selectedUids)` & `settleRaidToProfile(profile, stageResult, ending)`（撤离时将带回人员、经验、战利品、许可、金币统一原子写回）

### 2.3 委托板 / 合同系统（新增 `src/core/roguelike/contracts.ts`）
严格遵循已拍板规则：**同时最多 3 张、免费接单、完成自动补 1 张、无每日/限时焦虑**。
- **4 类委托**：
  1. `procure`（采购）：带出指定数量/档位的箱子战利品 → 奖励金币 + 额外经验
  2. `recon`（侦察）：在指定幕/层或带伤/裸装条件下成功撤离 → **保底奖励兵种许可**（解决纯看脸掉不出许可的痛点）
  3. `eliminate`（清除）：击败指定精英/守卫塔 → 奖励金币 + 钥匙
  4. `escort`（押运）：携带 1 件占 1 格的特殊封条物资进图并活着带出 → 高额金币 + 稀有许可
- **数据结构**：`ContractDef` + `ActiveContract { id, kind, title, desc, target, progress, reward, accepted, completed }`，存储在 `RogueProfile.contracts`；战斗结算时由 `evaluateContracts(contracts, raidSummary)` 统一推进并在基地一键领奖补单。

### 2.4 自由选战区与弹性地图尺寸（新增 `src/core/roguelike/zones.ts`）
**取消“五层线性爬塔”肉鸽遗留**，改为纯正搜打撤的 **「基地选战区 → 单趟进图搜打撤 → 回基地仓库结算」**（旧 9 关 `stages.ts` 保留向后兼容供既有冒烟测试使用）：
- **战区配置按时代与兵种机动性弹性定尺寸**：
  | 战区 | 推荐时代 | 地图尺寸 | 搜索箱数 | 风险/收益特征 |
  | --- | --- | --- | --- | --- |
  | **林间前哨** (`zone-e1`) | E1 青铜 | `16×16` | 4 | 低危起步图，散落箱为主，适合跑刀攒启动资金与初级装备 |
  | **古道哨所** (`zone-e2`) | E2 铁器 | `18×18` | 5 | 锁箱比例提升，开始掉落 E2 兵种许可 |
  | **火药要塞** (`zone-e3`) | E3 火器 | `20×20` | 6 | 远程火力与守卫塔增多，掉落 E3 许可与中阶装备 |
  | **工业焦土** (`zone-e4`) | E4 工业 | `24×24` | 7 | 装甲车/机枪高机动与远射程适配更大纵深，掉落 E4 许可与高品装备 |
  | **钢铁战区** (`zone-e5`) | E5 现代 | `32×32` | 8 | 高速机械化大地图（浅区安全穷、深区守卫重但爆率最高），掉落 E5 顶级许可与装备 |
- **每次出勤独立结算**：活着撤出直接回到基地三层仓库（兵营 + 物品库 + 许可 + 委托结算），玩家随时可去低危区稳健跑刀，或带精锐闯高危大地图。

---

## 三、存档系统设计（`src/storage/rogue.ts`）

### 3.1 版本与向后兼容迁移（`v: 1 → v: 2`）
- 保持主键 `ROGUE_PROGRESS_KEY = 'warchess:rogue:progress:v1'` 不变（兼容老玩家本地浏览器已存数据），内部 `profile.v` 升级为 `2`：
  - 读到旧版 `profile.v === 1` 或老双键（`PROFILE_KEY` + `RUN_KEY`）时，自动执行无损迁移 `migrateProfileV1ToV2(v1)`：
    - 保留全部 `gold / keys / bestStage / runs / clears`；
    - 初始化默认 `unlockedUnits`、`barracks: []`、`stash: []`、`permits: []`、`nextSerial: 1`、3 张初始合同；
    - 若老 `run.roster` 非空，自动补齐 `uid / serial / exp: 0 / rank: 0 / record`。
  - 任何坏字段/越界数值按字段级清洗（不整份丢档）；写入前保留上一份有效快照备份键 `warchess:rogue:backup:v1`，防止异常中断写坏存档。

### 3.2 战中续盘完整性（Mid-Raid Save）
- `RunState` 补充 `activeRaid?: { stageNode: number; snap: RunnerSnapshot; lootLog: RaidLootEntry[]; stageStartSnapshot?: string }`，并在 `persistMatch()` 时与棋盘 `GameState` 同步落盘：
  - 刷新页面继续对局时，完整还原 `rogue.snap`（清场回合、撤离倒计时）、`state.chests / drops / picked / lootKeys`、`unit.rosterUid` 以及「重开本关」所需进关前快照。
- 保留现有的多标签页防串写检测（`saved.run?.seed !== rogue.run.seed` 提示重新打开，不静默覆盖）。

### 3.3 存档导出码 / 导入码（跨设备与防清缓存）
- 新增 `exportRogueCode(progress): string` 与 `importRogueCode(code): { ok: true; progress } | { ok: false; reason }`:
  - 格式：`WRE2:<base64url(json)>:<crc32hex>`（带版本前缀与 8 位校验和，防粘贴截断或手改损坏）；
  - 导入前先预览摘要（金币、兵营人数、解锁型号数、最高关数），确认后先自动备份当前存档再覆盖。

---

## 四、UI 与交互设计（桌面 + 移动端 + 浅/深色主题）

所有新增样式严格走 `src/styles/tokens.css` 语义变量与 `var(--fs-*)` 字阶，确保 `test:css` 与 `test:contrast` 0 警告。

### 4.1 基地整备台（升级 `src/ui/roguelike/run-screen.ts`，采用 4 页签模态弹窗）
1. **「出勤编队」页签（默认）**：
   - 顶部紧凑状态条：仓库金币、钥匙、兵营人数 / 本关兵额上限、城市时代、历史最远关。
   - **出征小队槽位**（勾选兵营里的兵上阵/下阵）：每张士兵卡显示**中文兵种名**（修正当前显示英文 `u.type` 的问题）、永久编号（如 `R-0004`）、`Lv.X` 经验条、血条与伤情治疗按钮（单人治 / 一键全治）、以及 **3 个交互装备槽**（点空槽从仓库选装、点已装备槽脱回仓库或出售；空格明确标“留给战利品”）。
   - 底部主 CTA：「出发出勤 · 第 X 关（已编队 N/M 人，携带空格 K 格）」。
2. **「军械与兵营」页签**：
   - **共享仓库网格**：分类筛选（全部 / 武器 / 护甲 / 杂项 / 许可），支持点选装备直接装给指定士兵、或一键变现低品质物品。
   - **兵种许可与招募区**：已解锁型号可直接花金币招募新兵进兵营；未解锁型号标明所需「许可」+ 金币，持有对应许可时高亮「消耗许可解锁」按钮。
3. **「委托板」页签**：
   - 展示 3 张委托卡（标签：采购 / 侦察 / 清除 / 押运），显示目标进度条、报酬（含许可图标）、接取/放弃/领奖按钮；接取中的委托自动同步到局内 HUD。
4. **「档案与存档」页签**：
   - 展示生涯战绩（出勤/撤离/通关数、历史最高关、阵亡老兵纪念墙前 10 条）。
   - 提供「复制存档导出码」「粘贴导入存档」「恢复上次备份」「重置搜打撤档案（二次确认）」。

### 4.2 局内搜打撤 HUD（增强 `src/main.ts` 的 `syncRogueHud` 与侧栏单位卡）
- **顶栏搜打撤状态胶囊**：
  - 实时显示：`钥匙 ×N`、`本局战利品 X 件`、`委托进度（如 1/2）`、以及增强版 **「撤离」按钮**（悬停/副行直接提示：`可撤：带走 3 人 · 战利品 4 件 / 丢下 1 人`，不可撤时显示精确门槛原因）。
- **选中单位卡增强**：
  - 显示该兵编号 `R-0004`、`Lv.2`、3 格实时占用（`[铁剑] [皮甲] [战利品:锁箱]` 或 `[空]`），玩家在战场上扫一眼就知道谁背包满了、谁还能再去摸箱子。
- **箱子与掉落提示**：
  - 点击或悬停地图上的箱子显示档位（散落 / 上锁需钥匙 / 守卫高价值）与预计经验。

### 4.3 战后撤离结算卡（升级 `openSettlePanel`）
将目前分散在多条 Toast 里的信息收拢到一张清晰账单：
- **成果总览**：金币奖励 + 抚恤 + 战利品处理选项（默认将超出 3 格/重复装备放入**暂存区**，支持「全部入库」或「一键卖多余」）。
- **生还人员清单**：逐人列出编号、中文名、血量/治疗费、**本趟经验 `+XX`（升级时高亮 `Lv.2 → Lv.3`）**、带回的装备与许可。
- **失联/阵亡清单**：明确标注哪些编号阵亡、哪些留在城外折算抚恤。
- **委托结算栏**：本趟达成的委托直接高亮「已达成，回基地领奖」。

### 4.4 响应式与主题适配
- 桌面端（`> 720px`）：基地整备台双栏布局（左出征队伍 / 右仓库装备与筛选），一目了然。
- 移动端窄屏（`<= 640px`）：自动单栏堆叠、顶部 4 页签横向可滚、按钮触控区 `min-height: 44px`、底部固定操作条，零横向溢出。

---

## 五、分阶段实施计划与 Codex CLI 分工

建议拆成 **3 个可独立验收的阶段**，每阶段由 **Codex CLI（`gpt-6.3-astra`）** 负责主力代码实现，我负责把关接口边界、跑全套测试门禁（`tsc`、`test:rules`、`test:rogue`、`test:ui`、`test:css`、`test:contrast`、`build`）与真实浏览器桌面/移动端截图验收：

### 阶段 1（P0 · 核心数据、自由战区与存档基座）
- **交付模块**：
  1. `src/core/roguelike/exp.ts`（经验公式、防刷护栏、`expForRank` 衔接、升级面板加成）
  2. `src/core/roguelike/stash.ts`（`RogueProfile v2` 三层仓库、许可物品、穿脱/转移/买卖/招募/治疗/出勤编队纯函数）
  3. `src/core/roguelike/contracts.ts`（4 类委托生成、接取、进度评估、领奖补单）
  4. `src/core/roguelike/zones.ts`（5 个可自由挑选的搜打撤战区，E1 16×16 → E5 32×32 弹性地图尺寸与对应时代守军/箱子/许可池）
  5. `src/storage/rogue.ts`（`v1 → v2` 自动迁移、备份键、`WRE2` 导出码/导入码含 CRC32 校验、战中快照保存）
  6. `src/core/types.ts`、`src/core/roguelike/items.ts`、`src/core/roguelike/run-state.ts`、`src/core/roguelike/runner.ts`（`Unit.rosterUid` 绑定、许可作为占格战利品、搜刮经验结算、兼容既有测试）
- **验收标准**：新增完整纯逻辑单测接入 `npm run test:rogue` 与 `test:rules`，覆盖迁移、导出导入、防刷经验、穿脱转移、许可解锁、合同结算、弹性战区生成，全绿无回归。

### 阶段 2（P1 · 全端基地 UI、局内 HUD 与主循环接入）
- **交付模块**：
  1. `src/ui/roguelike/run-screen.ts`（4 页签基地整备台：战区选择+出勤编队与 3 格配装 / 军械库与许可解锁 / 委托板 / 档案与导出导入；修正英文 `u.type` 为中文名；升级版战后细账结算卡）
  2. `src/main.ts`（接入基地自由选战区出勤流程、战中续盘恢复、增强顶栏搜打撤 HUD 与单位 3 格显示）
  3. `src/styles/overrides.css`（语义 token 浅/深色 + `<=640px` 移动端适配）
- **验收标准**：`test:css`、`test:contrast`（0 告警）、`test:ui`（≥434 且新增搜打撤 UI 用例）、`test:rogue`、`build` 全绿，并用 `scripts/preview-shot.ts` 实拍桌面浅/深色 + 390px 移动端截图逐张验收。

### 阶段 3（P2 · 巡逻/守点 AI 深化与数值精调，按需推进）
- **交付模块**：
  - 为高危战区（尤其 24×24 / 32×32 工业/现代图）引入「巡逻 / 守点不死追」单兵 AI 配置，强化“绕开强敌摸深区箱子”的潜行与取舍感；
  - 跑自动化平衡脚本检验核心节奏指标（单局 8~15 分钟 / 撤离率 ~60% / 平均带出 ~1.7 件）。
