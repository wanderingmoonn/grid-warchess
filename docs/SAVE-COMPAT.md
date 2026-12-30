# 旧存档兼容 · 唯一入口（2026-12-04 立）

> **（规矩文档，进度看 `docs/ROADMAP.md`）**

> **新增任何"读老档要特殊处理"的东西，只改 `src/core/save-migrate.ts`。**
> 这句话是这一页的全部意义。下面三十分钟能读完，但**不读就会把仓库重新搞乱**。

---

## 一、规矩三条

### ① 只改一个地方

`src/core/save-migrate.ts`。别的地方**一律不许**写"读老档顺手改一下"。

为什么：2026-12-04 之前，同一件事在三个地方各写了一遍——
`storage/save.ts` 的 `loadMatch` 一串、`main.ts` 的 `applyRoom` 一句、
`core/replay-file.ts` 一句。改一处漏两处，**而且都不报错**。

### ② 一段迁移的价值 = 它让核心删掉了一处兜底

写完迁移之后**必须**能在核心代码里删掉一处 `?? 默认值` / `if (x.字段)`。
删不掉的，说明它不是迁移，是**规则**——别放进来。

典型反例：星图航道"老档有、现在声明里没有的就补进来"。
那是**"声明赢还是存档赢"的设计决策**，现在还有效，放进迁移器只会把设计藏起来。

### ③ 加了迁移就要更新两张表

- `MIGRATIONS`（版本链，见下）
- `MIGRATED_FIELDS`（已保证字段清单）—— 列进去的字段，`src/core/` 里
  **不许再读**。`test:rules` 有一条用例 grep 它们，**会在你写的那一刻把测试打红**。

---

## 二、版本号

`GameState.version` **只在"存档形状变了"时 +1**。
改数值、改平衡、调 AI、改文案——**都不动它**。

> 改了它 = 发一次版老档全废。2026-12-04 之前就是这个状态：
> `if (state.version !== 4) { clearMatch(); 重开 }`。

现在的链：

```
v4 ─[M5]→ v5 ─[M6]→ v6 ─[M7]→ v7 ─[M8]→ v8 ─[M9]→ v9 ─[M10]→ v10 ─[M11]→ v11 ─[M12]→ v12 ─[M13]→ v13 ─[M14]→ v14 ─[M15]→ v15 ─[M16]→ v16 ─[M17]→ v17 ─[M18]→ v18 ─[M19]→ v19 ─[M20]→ v20（CURRENT_VERSION）
```

| 级 | 干什么 |
|---|---|
| M9 | 清掉航道/关卡事件里没写全的数 |
| M10 | 记下"是哪一版程序写的"（`writtenBy`，不知道就 `unknown`，**不猜版本号**） |
| M11 | 魔法/元素 5 个字段搬进 `traits`（2026-12-05） |
| M12 | 单位身上的魔法运行时字段搬进 `custom`（`magicAtkBonus`/`magicResBonus`/`element`，2026-12-05） |
| **M13** | 上帝模式能力拆进 `config.god`：老档 `godMode:true` → 补默认能力组（2026-12-14，G2） |
| **M14** | 困难词条「产能爬坡/产能过热」的累计表：老存档 `levelState.challengeCost` 缺 → 补空表（2026-12-15） |
| **M15** | 回合计数：补 `round`（第几轮）与 `seatTurn`（每个席位自己的第几手）（2026-12-18，席位与回合流转重构） |
| **M16** | 装甲/弹药的运行时字段搬进 `custom`：`modules/charges/weaponUse/extraHp/extraHpBonus/overheatTurn → custom.armor.*`、`ammoLeft → custom.ammoPlus.left`（2026-12-20，R3 物品层 A 步清污染；`pieces` 形状的存档在 `finishDecode` 里搬） |
| **M17** | 丹药搬进 `Unit.items`：`custom.pills`（种类→颗数）→ `slot:'pill'` 的一件一颗实例（uid 由 `nextItemSeq` 发）；`pieces` 形状在 `finishDecode` 里搬（2026-12-20，R3 物品层 E 步） |
| **M18** | 装备搬进 `Unit.items`：`#g:` 派生兵种 id（`militia~R1#g:sword+leather`）拆回基础兵种（保留 `~R1`/`~L2` 前缀）+ `slot:'gear'` 的物品实例；`pieces` 形状在 `finishDecode` 里搬（2026-12-21，R3 物品层 H 步） |
| **M19** | 图的类型 `shadow` 改名 `space`（异空间）：世界阴面 / 口袋次元 / 曲速泡统一归这一类（2026-12-25） |
| **M20** | 兵种机制能力化（2026-12-29~30）：老存档兵种表的 `blocksVision` / `autoAttack` / `bridges` / `domain` / `hero` / `obstacle` / `decays`（→能力并删字段）；`carry` 补 `carry-hold`/`carry-deck`、`incomeByTerrain` 补 `terrain-income`、`produce` 补 `camp`、`adjacent`/`buildOn` 补 `placement`、`domain:water` 补 `naval-surface`（水下另补 `naval-underwater`）、`hatch`/`mergeInto` 补 `hatch`/`fuse`（并删字段）；`unlockCost`/`splitInto` → `traits['fantasy-core:xxx']`（走扩展沙盒 unitStats）；`ammo` 补 `ammo` 能力并删字段 |

- `MIN_READABLE_VERSION = 4`：比它老的直接拒绝。定在 4 而不是 1，是因为 v4 之前
  连 `pieces` 这个形状都没有，**没有真档能验证**，硬猜一个迁移等于埋一个静默错。
- 链条断了（有人加了 `from: 6` 忘了 `from: 5`）→ `report.problems` 里会说清是哪一级，
  **不会半升不升地返回**。半升不升是最坏的结果：存档看着能读，数据已经错位。

### 加一级迁移的写法

```ts
// src/core/save-migrate.ts 的 MIGRATIONS 里加一条
{
  from: 5,
  what: '把 X 字段从旧写法改成新写法',   // 会打进 [存档] 日志
  run: (s) => {
    // 必须幂等：同一份数据跑两次结果一样（回放/重读会再跑）
    for (const d of Object.values(s.unitTypes)) { /* … */ }
    return s;   // 或者返回新对象
  },
},
```

然后把 `CURRENT_VERSION` 加一，把受影响的字段名加进 `MIGRATED_FIELDS`。

⚠️ **加进 `MIGRATED_FIELDS` 的字段，核心就再也不许读了**（有一条用例盯着）。
唯一的例外是 `magic-fields.ts`——它的职责就是"traits 优先、老字段兜底"。

---

## 三、四个入口，一个收口

> **2026-12-21 存档槽**：对局本身还是 `GameState`（形状没变，`version` 仍是 18），
> 只是存放位置从一条 `warchess:match:v1` 变成 0 号自动存档 + 1~6 号手动槽
> （`warchess:match:v1:slot:N`，见 `storage/save-slots.ts`）。旧单槽在启动时由
> `migrateLegacySlots` 整份搬进槽 1（增量、相机一起搬，旧键清掉），读档仍走
> `readMatchRecord` → `decodeGameState`，不在 `save-migrate.ts` 的版本链里。

```
本地存档   storage/match-record.ts:readMatchRecord   ┐
回放报告   core/replay-file.ts                       ├─→ core/state-file.ts
地图/关卡  core/map-source.ts                        │   decodeGameState()  ← 唯一收口
导入文本   storage/save.ts:importMatch               ┘   里面调 migrateToLatest + finishDecode
联机房间   main.ts:applyRoom  ───────────────────────→ save-migrate.ts:adoptRemoteState()
```

**新房子的入口必须叫 `save-migrate.ts` 里的哪个函数**，不许自己手写一句
`normalizeXxx`。联机房间就是最后一个被收掉的：它不走 `decodeGameState`
（快照直接是个对象），所以单独给了 `adoptRemoteState`。

### 读不开时怎么办（不许静默丢）

`decodeGameState` 返回 `null` → `loadMatch` 调 `reportUnreadableMatch()`：
1. `backupMatch()` 把原档落到 `warchess:match:v1.broken.<n>`（自增编号，不会被覆盖）
2. 派发 `warchess:save-unreadable` 事件 → `main.ts` 收下 → `toast()` 说人话
3. 返回 `null`，上层新开一局

以前这里是 `clearMatch()`：玩家的局没了，一点痕迹都没有。

---

## 四、记账

每加一级迁移，在下面加一行。

| 版本 | 做了什么 | 删掉了核心哪处兜底 | 验收 |
|---|---|---|---|
| v4→v5（2026-12-04） | **只把散在四个入口的归一搬进一条链**，形状未变。同时把 `normalizePlayerNames` / `normalizeUnitTypes` / `normalizeExpansionIds` / `pruneLegacyDraftPool` / `pruneUnknownUnits` 收到 `finishDecode` | 无（纯搬家，行为逐位不变） | `test:rules` 1122 全绿，改前改后项数一致 |
| v5→v6（2026-12-04） | **档 1**：清掉 4 个老字段，翻成新写法后删除。翻译逻辑在 `unit-type-legacy.ts` | ① `rules.ts` 的 `if (def.requiresWater)` 整段删掉；② `carry.ts` 的 `transport + capacity` 分支删掉；③ `produce.ts` 的 `if (def.barracks)` 删掉；④ `customUnits.ts` 读自定义兵种库时也过一遍 | `test:rules` 全绿；`@deprecated` 归零 |
| v6→v7（2026-12-04） | **档 2 第一批**：航道补 `distance`、关卡事件补 `counts` | ① `space/starmap.ts` 的 `laneDistance` 不再兜底，`StarLane.distance` 改成**必填**；② `rules.ts` 里"按 fired 补 counts"的运行时兜底删掉 | 全绿；`distance` 进 `MIGRATED_FIELDS` |
| v7→v8（2026-12-04） | **档 2 第二批**：AI 的两份旧记忆 `aiIntent` + `aiCommit` 并进 `aiFocus` | `ai.ts` / `ai-v3.ts` 的 `focusOf` 不再回落、`setFocus` 不再清旧字段；三处直接读 `s.aiCommit?.[me]` 的地方改走 `focusOf` | 全绿；两个旧字段从类型里删掉 |
| v8→v9（2026-12-04） | **技能 C-1**：五个专用字段（`armorUp` / `magicResUp` / `atkUp` / `hpUp` / `magicAtkUp`）搬进 `custom.fx` | `fantasy-skills.ts` 改走 `fxOf(c)`；五个字段从 `SkillDef` 类型删掉 | 全绿；用例用**非默认数值 7/9** 验证 |
| v9→v10（2026-12-04） | **记下"是哪一版程序写的"**：新增 `writtenBy` | 核心不留兜底——迁移器填 `'unknown'`（**不猜版本号**） | 全绿；`writtenBy` 进 `MIGRATED_FIELDS` |

---

## 四点五、两个版本号**不是一回事**（2026-12-04 用户问过，先写死在这里）

主界面左下角有个 `v0.9.156`，存档里有个 `version: 10`。**它们没有任何对应关系。**

| | 界面上的 `v0.9.x` | 存档里的 `version` |
|---|---|---|
| 是什么 | **程序**的发布版本（`package.json`） | **存档形状**的代数 |
| 什么时候变 | 每次发版都变（修文案、调美术、改平衡都算） | **只有存档形状变了**才 +1 |
| 存哪 | `BUILD_VERSION` | `GameState.version` |

**为什么绝对不能对齐**：程序版本天天涨，存档形状几个月才变一次。一旦把
`CURRENT_VERSION` 绑到 `0.9.156`，下次发版就变成"存档版本 +1"，
迁移链会以为所有存档都要转，**所有老存档当场读不开**——而且不报错，
是读进去全错。`test:rules` 有一条用例钉住这件事
（`两个版本号各管一件事`）。

### 第三个数字：`writtenBy`

存档里还记着 **"这局是哪一版程序开的"**（`writtenBy`，比如 `0.9.156`）。

它的用处只有一个：玩家报"读不开存档"时，一眼分清两种情况——
  · **老程序写的** → 正常，走迁移或明确拒绝；
  · **刚发的新程序写的** → **迁移器有 bug**，必须马上查。

老存档没有这个字段，迁移器补成 `'unknown'`（**不猜版本号**，猜错比不知道更坏）。

印在哪：反馈表单（`ui/feedback.ts`）、对局快照（`snapshot.ts` 的 `saveVersion` / `writtenBy`）、
标题页版本行（`v0.9.156 · 存档 v10`）。

---

## 五、这一轮**没有**做的事（别以为漏了）

- **老回放能按新规则重放**——做不到。回放是把动作序列在**今天的规则代码**上重跑
  （`replay-file.ts:272` 的 `applyAction`），改开局存档救不了"第 37 步那一下伤害按哪套公式算"。
  要修只能每版留一份冻结的规则代码，那是另一个量级的决定。
- **`replay-file.ts` 的 `configForReplaySetup`** 不在统一链里，是故意的：它修的是
  **重建开局用的 `MatchConfig`**（报告里没有状态，只有 config + seed + 动作），
  拿不到状态收口那一层的迁移。那一处已加注释说明。
- **其余"字段可选"注释**没有逐条改成必填（档 1 已经清掉了 4 个老字段，剩下的属于档 2/档 3）。原因见 `docs/PLAN-SAVE-MIGRATOR.md`
  第三节：把字段改成必填会逼出满地 `s.xxx!`，比 `??` 更糟。
  现在的做法是"字段保持可选，但核心不许再读它"。
- **4 处"设计型"兜底**（航道补进来 / 季节的风 / 地形高差双轨）没有迁——
  它们是现在还有效的设计，不是历史包袱。

---

## 六、验收手段（照抄，不要自己发明）

```bash
npx tsc --noEmit          # 类型
npm run test:rules        # 规则，含本页的三条用例
npm run test:ui           # 界面
```

三条用例守的是本页的规矩：

| 用例 | 守什么 |
|---|---|
| `旧存档修改器：版本链能一级级升上来，断了会明说` | 链条完整性；太老的拒绝 |
| `旧存档修改器：已保证有值的字段，核心代码里不许再写兜底` | 第 ① ③ 条规矩，**这条最有用** |
| `旧存档修改器：太老的存档读不开时，留备份而不是静默消失` | "不许静默丢" |
| `旧存档修改器：链条最后一级必须正好接到当前版本` | **加了迁移忘了升版本号**（真犯过） |
| `旧存档修改器：老字段过一遍完整的读档（JSON → 局面）就没了` | 端到端：不是只测函数，是测真存档字符串 |

**别忘了**：测试绿 ≠ 真能读老档。拿一份真老档实机读一遍，才算完。
