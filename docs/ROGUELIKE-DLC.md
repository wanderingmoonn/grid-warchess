# 肉鸽 2.0 的扩展包接入（DLC）

> 2026-11-28 重构。上一版在 `data.ts` 里给每层/每支史**手写兵种名单**，只开 1–2 个包；
> 加一个新 DLC、改一个兵的时代、把一个兵标成 `requiresPack`，肉鸽都不会跟着变。
> 这一版照**原版战役模式**的接法重做：包是声明，兵池是算出来的，关卡自己持有
> `LevelDef.expansions.require`。

## 一、数据流（和战役模式一一对应）

```
EXPANSIONS（core 的包声明：units / hooks / requires / unlockEra）
   │
   ├─ PACK_PLANS（肉鸽定性：story / rule / support / system / locked）
   │
   ├─ poolOf(packs, 层, 低/高/上一代)
   │     ├─ era 窗口（层决定，修真有按层的例外）
   │     ├─ category === 'combat'、非水、非 summonedOnly、cost > 0
   │     ├─ 包级 requires 与兵种级 requiresPack 都要满足
   │     └─ 去重、按造价排序
   │
   ├─ LayerTheme（pool / poolHigh / prevPool / expansions）
   │
   └─ battleFor() → BattleInit.expansions
         → LevelDef.expansions.require
         → createMatch({ expansionIds, level })
         → core 按包注册 hooks / 兵种 / 规则书
```

和战役模式的对应关系：

| 战役模式 | 肉鸽 2.0 |
|---|---|
| 开局面板勾扩展 → `config.expansionIds` | 可选包默认全关；由道中事件 `unlockPack` 写入 `RunState.packs`（开局也能手动打开试用） |
| 关卡 `expansions.require / forbid / warn` | 每场战斗的 `LevelDef.expansions.require`（剧情包 + 可选包 + 队伍兵所属包） |
| `createMatch` 按 `EXPANSIONS` 算兵种表 | 同一入口，未复制一行 DLC 数据 |
| 战役兵种池 = 已开包的全部兵 | 肉鸽兵池 = 已开包 × 时代窗口 × 编制口径（见上） |

## 二、28 个包的定性

`src/roguelike/packs.ts` 的 `PACK_PLANS` 是唯一一张表；少写一个包会在控制台点名。

| 包 | 角色 | 层 / 时代 | 在肉鸽里做什么 |
|---|---|---|---|
| `era-arms` 时代军备 | story | L2（e3/e4）、L3 溢出（e5/e6） | 军械库的兵池；L3 混入机械化兵 |
| `fantasy` 奇想 | story | L2（e3/e4）、L3 溢出（仅 e5） | 异境的兵池；L3 混入恶魔/骷髅飞龙/天使等 e5，**不出 e6 英雄**（邪龙王/圣剑勇者是 L4 规格） |
| `cultivation` 修真 | story | L2（e1–e3 / e3–e4）、L3 无 | 池子只有 8+4 个，所以**按境界跨代**取；L3 末法之世没有修士 |
| `pack-contemporary` 信息化 | support（固定） | L3（e6） | 第三层高代底座；也是 e6 兵种的前置 |
| `air` 空军 | support（可勾） | L2 高代、L3 | 勾了之后按 e4–e6 进入池子；有射程的队伍才打得动 |
| `war-economy` 战争经济 | rule | 全局 | 击杀赏金进 `state`，战后随金币带走 |
| `veterans` 老兵不死 | rule | 全局 | 击杀成长 + 城下回血；击杀数每场重置、只有有城方能回血 |
| `scorched-earth` 死亡枕藉 | rule | 全局 | 阵亡波及相邻；小图上放大"挤一团"的代价 |
| `trench` 堑壕战 | rule | 全局 | 林丘 +2 甲；对 e1 互殴影响过大，默认关 |
| `blitz` 闪电战 | rule | 全局 | 快速单位 +2 移；会明显缩短接敌回合 |
| `night-raid` 大雾来了 | rule | 全局 | 视野 −1；战斗屏不开雾，主要在 AI 视野 |
| `fortress` 固若金汤 | rule | 全局 | 所有城 +20 耐久 +1 甲；攻坚/层末变难 |
| `bloodbath` 血战 | rule | 全局 | 城不回血、移动视野 +1；短局影响小 |
| `last-stand` 哀兵必胜 | rule | 全局 | 残部伤害提高；守城战最明显 |
| `high-mobility` 高机动性 | rule | 全局 | 全军移动/射程/视野 +1 |
| `seasons` 季节与气候 | rule | 全局 | 四季改移动/视野/射程/护甲；顶栏有天气徽章与棋盘视图 |
| `naval` 海军 | system | — | 缺海图与临水城；三层地图无水 |
| `space-age` 太空时代 | system | — | 缺月球图/发射井 |
| `space-war` 太空战争 | system | — | 缺星图/空间站；依赖太空时代 |
| `city-works` 城郭与物料 | system | — | 缺城市经济/施工/多资源；玩家前三层没有城 |
| `height-terrain` 地形高差 | system | — | 缺等高线地图；肉鸽地图是平原创成 |
| `action-points` 行动点 | system | — | 会重写移动/攻击的回合结构，战斗屏与 AI 预算未适配 |
| `blackout` 浓雾蔽野 | system | — | 强制锁雾；肉鸽为"小图短兵相接"主动关雾 |
| `conscription` 大征兵 | locked | — | 起始金减半被出征金覆盖；造价修正只影响城内战产 |
| `turn-order-comp` 先后手补偿 | locked | — | 肉鸽没有"后手开局金" |
| `dark-turmoil` 黑暗动乱 | locked | — | 27 个单位全是 `summonedOnly`，不进常规兵池；留给 L4 |
| `armor-era7` 装甲时代 | system | — | e7–e8，前三层最高 e6；留给 L4 |
| `armor-era8` 聚变时代 | system | — | 同上 |

## 三、这次"查缺补漏"具体补了什么

1. **`campOnly` 不能当"不可用"**：修真的法器（青木剑/玄石印/寒水镜/赤炎珠）是
   `campOnly: true`——城市产线造不出来、只能由炼器炉产。肉鸽没有产线，兵只从战利品/
   商店/事件来，所以它们本来就是合格的战斗单位。上一版手写池里有它们，按"通用口径"
   过滤会把池子从 8+4 砍到 5+2。现在只排除 `summonedOnly`，不排除 `campOnly`。
2. **包级 `requires` 的闭包**：`packsForUnit` 只取 `[包, unit.requiresPack]`，
   漏了包自己的前置（`armor-era8 → armor-era7`、`dark-turmoil → cultivation`）。
   现在递归取闭包，部署时不会出现"包没开、兵静默消失"。
3. **`requiresPack` 的单位**：圣剑勇者/邪龙王要 `pack-contemporary`；池子按
   `enabledExpansionIds` 过滤，单开奇想拿不到它们，开信息化才拿得到。
   注意：L3 奇想已经通过 `PACK_PLANS.fantasy.windows` 把这两个 e6 英雄挡在池外，
   它们是 L4/其它世界的规格；需要时改窗口即可。
4. **修真不能按"当代"取**：e1–e4 一共 8 个战斗单位（含 4 件法器），按层只取当代会
   退化成 5+2。`PACK_PLANS.cultivation.windows` 给第二层开了 e1–e3 / e3–e4 的窗口；
   第三层仍按 e5/e6 取（取不到，正好是"末法之世"）。
5. **奇想的召唤物**：`goblin-grunt / slimelet / imp / phantom / dragon-egg` 等是
   `summonedOnly`，不会进池、不会拉低"池内最低价"、不会让编成算法退化成一堆杂兵。
6. **`conscription`/`turn-order-comp` 不是"漏了"**：它们的钩子在肉鸽里被出征金覆盖或
   根本没有对应时点；标成 `locked` 并在界面写明，避免下次接手的人重复接一遍。
7. **系统包单列**：海图/星图/等高线/城市经济/行动点/锁雾，每条都写了缺哪一块；
   接的时候照着补，不要"先勾上试试"——那会把规则层推到没调过的状态。
8. **空军是可勾的联动包**：它的 e4–e6 兵按时代进入 L2 高代与 L3；地面纯近战队
   打不到空中目标，`run.ts` 的 `sanitizeAir` 仍保留（一场最多一个飞行单位、
   我方没有射程 ≥2 的兵时不给）。

## 三·五、道中解锁扩展（事件接口，2026-11-28）

**所有可选扩展默认关闭**；正式版通过道中事件打开。结算路径已经接好，事件本身还没写：

```ts
// 事件选项里只要写一行
{
  label: '在老壕沟里歇一晚',
  hint: '解锁「堑壕战」',
  effect: { pack: 'trench' },
}
```

底层是 `run.ts` 的 `unlockPack(run, id)`：
- 只接受 `PACK_PLANS` 里 `choosable` 的 **rule / support** 包；
- 剧情包（军备/奇想/修真）由第一层的事件与试炼决定，不能从这里插队；
- 系统包（海军/太空/地形/城市/行动点/锁雾）与 `locked` 包会被拒绝，并返回一句原因；
- 解锁会写进行记，之后每一场战斗的 `expansions` / `LevelDef.expansions.require` 都会带上它；
- 重复解锁幂等，不重复加。

开局面板的卡片仍然可以手动打开（调试用），但默认全是「关闭」。

## 三·六、功能性单位：不进常规池（2026-11-28）

**问题**：时代军备 L3 把「扫雷兵」当本层兵发，敌人编成里也一排扫雷兵。

**根因**：扫雷兵造价 110，是军械库最便宜的兵。`pickEnemyTypes` 的逻辑是
"每个位置先买最贵的"，钱花到后面只剩它买得起 → 工程兵成了填线部队；
`starterOf` 取"本包最便宜的兵" → L3 入门兵就是它。

**判据（不写名单，从本体数据现算）**——`packs.ts` 的 `isUtilityUnit()`：

| 条件 | 例子 |
|---|---|
| 战力 < 同代中位数 × 30% | 侦察气球 0.09、航天员 0.03、运输机 0.18、预警机 0.13 |
| 带 `support` 组能力 **且** 战力 < 中位数 × 60% | 扫雷兵 0.25、工兵 0.35、布雷车 0.22、旌旗车 0.29 |
| 例外：修士 | 剑修基础战力只有 0.37，但强度在境界上（肉鸽会灌修为） |
| 例外：英雄 | 另有"一队一个"的名额规则 |

"同代中位数"按**全部扩展**统计，和这一局开了哪些包无关——一个兵是不是工程兵，
是它自己的属性，不该因为没勾某个包就变。

**结果**：
- `layerPools()` 把每层拆成 `{ pool, poolHigh, prevPool, utility }`，前三个只留"站得住的兵"；
- 战利品、敌人编成、L3 入门兵、休整招募都不会再出现功能性单位；
- 商店**一半的店**会摆一个「功能兵」（占三件兵里的一件）——想拆雷、想布雷，
  得自己花钱买。事件也可以直接发。

> 加新 DLC 时不用管这条：判据是算出来的。只要它的工程兵战力确实低于同代水平，
> 就会自动落到 `utility`；如果它是"能打的支援兵"（牧师 0.89、巫医 0.90），
> 判据不会误伤它。

## 三·七、战利品不再"场场同一个"（2026-11-28）

**问题**：L2 反复发长管炮；同时"守墙人一座塔孤零零"的观感也来自同一类问题。

**根因**：`rollLayerUnit` 两个分支都是取**唯一极值**——低代取最贵的、高代取最便宜的。
同一层每一场战斗的发兵结果完全一样，与运气无关。

**现在**：`pickTopBand()` 在"最强的一档"里随机：

- 档 = 战力 ≥ 本池最强 × 0.62（0.78 时军械库低代只剩 3 只、两只是炮）；
- **至少 4 个候选**：有些池子的顶级兵挤在一起，只按比例卡会退化；
- 最近发过的（`RunState.lastLoot`，留 3 个）**降权到 0.25**，不是直接剔除
  （一档只有 4 只时，硬剔三次就没得选了）。

实测（同一层连打 12 场）：军械库 L2 出 7 种兵、奇想 L2 出 8 种；上一版是 2~4 种。

## 三·八、城边工事的位置（2026-11-28）

**问题**：工事太靠后，兵都打完了塔还在原地，一次没开火。

**改动**（`battle.ts` 的 `placeStructures` / `enemyAnchors`）：

1. **距离**：从"离城 2~3 格"改成"城到对面边缘的 45%，上限 8 格"。
   14 格的图上，城在 y=0 时塔落在 y=6；城在 y=10（守城战）时塔落在 y=5——
   两边都在中线附近，攻方走到哪里都得先处理工事。
2. **守军跟着工事走**：原来守军锚点是 `城 y+3`（贴着城墙），塔在半场孤零零。
   现在锚点 = 塔那一行再退一格：**墙 → 塔 → 守军** 三层一条线。
3. **塔和墙分开排队**：原来所有工事共用一条 preferred 队列，`[塔, 墙]` 里的墙
   拿到的是"第二座塔的位置"，正面那排永远是空的。现在按 `obstacle` / `atk`
   分成"打的"和"堵的"，塔在城正前方、墙比塔再往前一格。
4. **守城战的友军塔不再消失**：`battle.ts` 的 `defenseIds` 漏了 `allyDefense`，
   `DEFENSE_UNIT_DEFS` 又只查了 era-arms（本体的 `tower/keep/battery/fortress/bunker`
   和四支史的外壳 `gp_bastion` / `goblin-warcamp` / `cultivation-spirit-tower` 全没登记）。
   表现是"友军的城光秃秃的，只剩一道墙"。现在按 `ALL_UNITS` 全量登记、三种部署都算进来。

## 四、加一个新 DLC 的姿势

1. 在 `src/core` 的 `EXPANSIONS` 里加包（兵种/钩子/前置）；
2. 在 `src/roguelike/packs.ts` 的 `PACK_PLANS` 里写一行定性：
   - 兵种包 → `kind:'story'` + `world` + `layers`；
   - 联动包 → `kind:'support'` + `layers` + `choosable/defaultOn`；
   - 纯规则包 → `kind:'rule'` + `choosable/defaultOn` + 一句话理由；
   - 需要新系统 → `kind:'system'` + **缺哪一块**；
3. 如果它的兵要进池，确认 `era` 与 `category` 写对；**不要往肉鸽里抄单位 id**。
4. 想让它由事件解锁，在事件选项里写 `effect: { pack: '<id>' }`；不要在事件里手改 `run.packs`。
5. 跑 `node --experimental-strip-types scripts/rogue-smoke.ts` 与
   `scripts/rogue-ui-smoke.ts`；再跑 `npm run test:rules` / `npm run test:ui`。
6. 更新本文件的表与 `ROGUELIKE-INDEX.md` 的决议。

## 五、战斗 UI 与战役模式的对齐

| 战役模式 | 肉鸽 2.0 |
|---|---|
| 顶栏：回合、目标、扩展徽章、棋盘视图 | 复用（去掉联机/迷雾/看全图/设置） |
| 资源条：金币、每回合收入、撤回 | 复用 `battleStatusShell` / `updateBattleStatus` |
| 侧栏：回合徽章、资源、席位、对局信息 | 复用 `renderPanel` |
| 单位卡：数值、状态、技能、扩展面板 | 复用；**补了顶部「我军/友军/敌军」徽章条**（约 60px，点一下即查看，详情卡紧随其后） |
| 城卡 / 地形卡 | 复用（敌城只读；地形可查） |
| 战报、结束行动、认输 | 复用 |
| 攻击预览、缩放、强制模式 | 复用（`forecastCombat` / `fitBoardBox` / `forceMode`） |
| 联机、回放、上帝、选卡、指挥官、战报上传、城市生产/升级 | 删除（肉鸽没有这些玩法） |
| — | **补：外人卡**（中立单位场外交涉）、**补：守城波次**、**补：无城胜负** |

## 五·五、平衡调整后的巡检（2026-11-28）

肉鸽的兵种数值**全部来自本体**，所以本体战役模式一改数值，肉鸽的强弱排序就会变。
两条机制保证它会跟着变：

- 兵池、奖励、商店的"高级兵"不再按造价排，而是按 `core/unit-value.ts` 的
  `unitPower()` 现算（攻/甲/血/射程/移动/能力一起算）。兵被削了，战力就掉，
  不会再被当成"本层最强"发出去。
- 新增 `npm run rogue:balance`：打印四支史 × 三层的兵池、中位战力、战力/造价前 5，
  并标出「贵但弱 / 便宜但强」的可疑项。

**每次本体大范围平衡调整后**（`scripts/audit-stats.ts` 那类改动）：

1. 跑 `npm run rogue:balance`，看有没有"贵但弱"被继续当高级奖励；
2. 跑 `node --experimental-strip-types scripts/rogue-smoke.ts`（含 L3 奇想不出 e6、
   奇想入门兵是恶魔、藏品不按层涨、加成 ×1/×2/×4 等断言）；
3. 跑 `npm run test:rules` / `npm run test:ui`；
4. 若某个兵从"强"变"弱"，优先改**池子/奖励档位**或 `PACK_PLANS` 的窗口，
   不要在肉鸽里复制一套数值。

### 这一轮的具体平衡决定

- **奇想 L3 不出 e6 英雄**：邪龙王 700 / 圣剑勇者 620 是 L4 规格；奇想没有修真
  那种己方成长，玩家在 L3 撞上必死。e5 的恶魔/骷髅飞龙/天使保留。
- **奇想敌方预算系数 1.8 → 1.6**：奇想兵贵在能力与飞行，同系数下编成比原版硬，
  而玩家侧没有对应成长。
- **L3 入门兵按史线给**：奇想给恶魔（而不是原版最便宜的重机枪组），军备给本包
  e5 的兵，修真末法之世仍退到原版。
- **藏品价格不随层涨**：效果仍按层成长（`RELIC_GROWTH`），但价格不乘 4/9，
  否则 L1 攒的钱到 L2 买不起任何藏品。
- **下一战 +攻/+甲/+血按层 ×1/×2/×4**：L3 的 +1 甲等于没有；移动不参与放大
  （它是节奏收益）。商店补给的价格也按同一系数走。

## 六、还没做的

- **L4 的两个终局层**不在本版范围；`armor-era7/8`、`space-*`、`dark-turmoil` 的定性
  已经写好，接 L4 时直接改 `layers` 即可。
- **海军**要等"多水地图 + 临水城"，不是加一行池子能解决的。
- **行动点**要重写战斗屏的"移动/攻击"按钮与 AI 预算，属于另一条改造线。
- **典藏/规则书入口**：本版战斗屏还没有"规则书"按钮；战役模式的设置里有，
  接的时候把 `books.ts` 按 `state.config.expansionIds` 打开即可。
