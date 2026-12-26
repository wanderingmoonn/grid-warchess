# 收容物 · 「异空间类」收容物（R4 新增的一类）讨论稿

> 2026-12-25 立。~~只是讨论稿，还没写代码~~ → **2026-12-25 晚已落地第一只「曲速泡」**（§七 拍板记录 + 实现）。  
> 背景：R4 原本把「非兵种收容物」分成四种形式——**地形 / 物品 / 世界规则 / 能力**（四种都已在 2026-12-25 前做完）。  
> 和别人讨论后发现漏了一类：**异空间类**——现在的「口袋次元」其实就是一种异空间，  
> 只不过它是作为「恐怖老人」的衍生物出现的（`containment/elder/pocket.ts`）。  
> 本文回答两件事：① 异空间类收容物要怎么装进收容物组装车间（`containment/index.ts`）；② 要拍板什么。
>
> 冲突口径：`AUDIT-CONTAINMENT-CONFLICTS-2026-12-22.md`；R4 总方案：`PLAN-CONTAINMENT-R4-2026-12-21.md`。

---

## 一、先看现有的「异空间」是怎么做的（口袋次元 = 一张新棋盘）

口袋次元不是"把单位藏起来"，而是**真的一张新棋盘**：往 `state.boards['pocket-dim']` 塞一张  
`Board`（`kind: 'shadow'`），单位换个棋盘 id、坐标换一组，地球那一格就真的空出来了。  
这是引擎本来就有多图机制（世界阴面 `shadow-world` 也是这么做的，太空包的空间站也是如此）。

它现在长在恐怖老人身上、靠老人自己的钩子驱动：

| 事情      | 在哪                                          | 说明                                                                    |
| ------- | ------------------------------------------- | --------------------------------------------------------------------- |
| 建图      | `elder/pocket.ts` 的 `ensurePocket(s)`       | 懒创建：没人进过不建；边长 = `max(4, 地球边长/2)`；种子化随机迷宫（平原/丘陵/高原）                    |
| 关进去     | `elder/hunt.ts` 的 `tryHunt`                 | 恐怖老人主动技能「捕猎」：半径 2、<50% 血、不分敌我、冷却 3 回合 → 拉到口袋随机空格（过 `askDisplaceGate`） |
| 里面每回合   | `elder/pocket.ts` 的 `settlePocketDecay`     | 口袋内所有单位每回合 +2 层衰朽（在恐怖老人回合开始结算）                                        |
| 定期"吐出去" | `elder/pocket.ts` 的 `pocketPulseOf`         | 每 10~20 回合把非恐怖老人单位随机传回地球（过 `askDisplaceGate`）                         |
| 视野      | `containment/index.ts` 的 `extraVisionBoard` | 恐怖老人在口袋 → 该玩家看得见口袋每一格                                                 |
| 复苏/回归   | `elder/revive.ts`、`elder/index.ts`          | 老人被杀在口袋满血复活；口袋里没敌人 → 回地球任意陆地格                                         |

**关键点**：引擎不认识"口袋"——它只是 `boardIds(s) = ['earth', ...Object.keys(s.boards)]` 里多出来的一张图。  
地图列表（`ui/board-list.ts`）按 `declaredBoardIds` 列图；`switchBoard` 切过去之前会调 `ensureBoardBuilt`。  
**但 `declaredBoardIds` 只认 `Expansion.planets` 声明 + 已经建出来的图**——  
口袋次元没在 `planets` 里声明，是因为它**被建出来之后才出现在列表里**（懒创建）。

---

## 二、要让「异空间」成为一个独立的收容物模块，缺什么

收容包的组装车间（`containment/index.ts`）现在只拼这几样：

```
ContainmentModule = {
  units?: UnitTypeDef[]      // 兵种
  abilities?: AbilityDef[]   // 能力
  unitAi?: UnitAiProfile[]   // 单兵 AI
  marks?: MarkKindDef[]      // 地面留痕
  terrainDefs?: TerrainDef[] // 地形
  items?: ItemDef[]          // 物品
  hooks?: Expansion['hooks']
}
```

**没有「一张图」这一格**。下面列出要加的东西、以及不依赖新字段的替代做法。

### 2.1 要一个字段：`containment/` 的模块能声明自己的异空间

建议在 `ContainmentModule` 加一项（形状和 `terrainDefs` 同一个思路）：

```ts
spaces?: SpaceDef[]     // 本模块的异空间（一张懒创建的棋盘 + 进出规则）
```

`SpaceDef` 的形状（**讨论用，名字待定**）：

```ts
interface SpaceDef {
  id: BoardId;                    // 棋盘 id（存档里认它，定了别改）
  name: string;                   // 地图列表里显示的名字
  kind: BoardKind;                // 'shadow'（复用；或新增 'space' 类型，见 2.4）
  /** 造图：地球尺寸 + 种子 → 一张 Board（懒创建时调） */
  create: (earthSize: number, seed: number) => Board;
  /** 里面每回合会发生什么（谁在结算时调、多久调一次，由它自己挂在钩子里） */
}
```

**组装车间要做的只有一件事**：把各模块的 `spaces` 汇总进 `CONTAINMENT`（`Expansion.spaces`），  
并在 `onMatchStart` / 首次需要时调 `create` 建图——**不要求开局就建**（懒创建保住了）。

### 2.2 或者不新加字段（更省事，但更散）

异空间收容物可以就是一个**普通模块**：`units: []`、`abilities: []`，只在 `hooks` 里自己  
`ensureSpace(s)`（往 `state.boards[id]` 塞 `Board`）+ 处理进出/每回合效果。  
`ensurePocket` 就是这么干的——它没经过任何"声明"。

代价：**组装车间不知道"这只收容物有一张图"**，于是：

- 规则书/百科列不出它；
- 未进场候选（`buildUnfieldedCandidates`，只认 units/items/terrainDefs/subRules）**扫不到它**——  
  螺旋路/资料卷/常态的"随机放出一只未进场收容物"永远放不出它；
- 地图列表只在建出来之后才看得到它。

所以**建议加 `spaces` 字段**：它让"有一张图"成为收容物的一种**形式**，  
未进场扫描、规则书、地图列表都能顺着它走。

### 2.3 要接的现成机制（不用新引擎）

| 要做的事     | 用现成的                                                                                                                                                      |
| -------- | --------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 建图（懒创建）  | `state.boards[id] = {...}`（口袋次元/世界阴面都这样）；或沿用 `Expansion.planets` 的 `PlanetSpec`（但那会在**声明**里出现、星图上也要节点——异空间不是星球，建议别走 `planets`）                            |
| 进出空间     | **跨图直接改 `u.board / u.x / u.y`**（`tryHunt`、`returnToEarth`、`reviveInPocket` 都这么干），并且**过 `askDisplaceGate` + `notifyDisplaced`**——这样孽蜥「空间抗性」才挡得住（信息深度裁决不绕路） |
| 里面的每回合效果 | 挂 `onTurnStart`（在谁的回合结算、只算一次，在模块自己的钩子里判）                                                                                                                  |
| 只给某人看到里面 | `extraVisionBoard`（`containment/index.ts` 已有现成例子）                                                                                                         |
| "被放出来"   | `on...EnteredFromOutside` 五种钩子之一（`placement-hooks.ts`）——螺旋路/资料卷/常态放出一只未进场收容物时走 `api.releaseIntoMatch(kind, id)`                                           |
| 存档       | `state.boards` 本身就是存档字段；**不用改存档形状、不用迁移**                                                                                                                  |

### 2.4 两个小坑（做之前先想清楚）

|   |   |   |   |
| - | - | - | - |

1. **`BoardKind` 只有四种**：`'planet' | 'station' | 'orbit' | 'shadow'`。  
   口袋次元借用了 `'shadow'`（世界阴面的类型）。异空间类要么也借 `'shadow'`，  
   要么加一个 `'space'`（`types.ts:2835` + `board.ts` 的 `BOARD_KINDS` + `ui/board-list.ts` 的图标字）。  
   借 `'shadow'` 最省事；代价是地图列表图标会显示成"星"（目前 `boardGlyphOf` 只认站/轨，其余都是星）。
2. **`declaredBoardIds` 只列"声明过或已建"的图**：懒创建意味着异空间图在**建出来之前**不在图列表里。  
   想让它建出来才出现，没问题（口袋次元就是这样）；想让它开局就出现在列表里，就得在 `planets` 里声明  
   ——但那会牵扯星图节点、`ensureBoardBuilt`，不建议。  
   或者把 `spaces` 也合进 `declaredBoardIds`（只影响列表显示，不建图），**待定**。

---

## 三、需要拍板的问题（按重要性排）

| # | 问题                              | 选项                                                                                                  | 建议                                                        |
| - | ------------------------------- | --------------------------------------------------------------------------------------------------- | --------------------------------------------------------- |
| 1 | 异空间类收容物**装进组装车间的哪种形式**？         | A. 加 `ContainmentModule.spaces`（一张懒创建棋盘 + 进出规则，组装车间汇总进 `CONTAINMENT.spaces`）；B. 不加字段，就是普通模块自己在钩子里建图 | **A**：让"有一张图"成为可被扫描/进规则书/进未进场候选的一种形式；B 会像口袋次元一样"藏"在别人的模块里 |
| 2 | **怎么"进"异空间**（谁被关进去、怎么关）？        | A. 收容物自己的技能/光环/钩子（像老人的捕猎）；B. 踩到某个入口地形/物品；C. 回合开始随机吸人                                                | 由这只收容物的**能力**定（和"能力型"同一条：挂给谁、拉谁，由能力自己定义）                  |
| 3 | **怎么"出"异空间**？                   | A. 定时吐回（像老人的 10~20 回合脉冲）；B. 里面清光敌人就回（像老人的回归）；C. 里面死掉就算（不回来）；D. 要玩家自己走出口                             | 待定——老人两种都有（脉冲 + 回归），说明这套现成                                |
| 4 | 异空间里的单位能不能**看到外面 / 外面能不能看到里面**？ | 默认跨图互不可见（引擎本来就是按图算视野）；给特定人 `extraVisionBoard`                                                       | 默认即可；要给某人全景视野再挂 `extraVisionBoard`                        |
| 5 | **建图为空**（没人去过的图）显示不显示在图列表？      | A. 建了才出现（现状）；B. 声明了就出现、点了才建                                                                         | A（现状）较稳；B 要接 `declaredBoardIds`                           |
| 6 | 现有口袋次元**要不要挪出来**独立成"异空间类收容物"？   | A. 留在恐怖老人身上不动（它只是老人的技能）；B. 以后写异空间类收容物时顺手把建图/进出抽成共用函数                                                | **A**（这次不动恐怖老人，避免改动既有收容物）                                 |
| 7 | 异空间里的单位**算不算"在场"**（未进场候选扫描）？    | 扫图 id / 扫 `state.units`（天然算在场）                                                                      | 扫 `state.units` 就够——单位只是在另一张图上，`units` 里照样有它              |

---

## 四、和「能力型收容物」（R4 E 步）的关系

- ~~E 步仍然是下一步~~ → **E 步已做完（2026-12-25）**：能力型 = 只出 `abilities` + 钩子（`units: []`），  
  进场时把能力挂到场上某个单位身上（`unit.extraAbilities`，挂给谁由能力自己定）。幸运儿 / 勺子 / 渡劫者三只已上线。
- 异空间类是**新加的一类**，它同样可以带能力（"把谁关进来"多半就是一条能力）。  
  两条路可以叠加：一只异空间收容物 = `spaces`（图 + 进出）+ 能力（谁被关进去）。
- **现在的顺序：E 已收尾 → 下一步就是本类（异空间）**，新窗口从这里开工；  
  入口见 `docs/PLAN-CONTAINMENT-R4-2026-12-21.md` §十（2026-12-25 交接）。

---

## 五、不改的东西（本轮）

- 不改 `src/core/` 的任何代码（这份只是讨论稿）。
- 不动口袋次元 / 恐怖老人（先保留现状）。
- 不改存档形状（`boards` 本来就是存档字段）。

---

## 六、开工前的约定（2026-12-25 晚补充）

- **新窗口从这里开工**：先把 §三 的 7 个问题找作者拍板（尤其 1 和 2），再动代码。
- 收容包规矩照旧：一物一文件夹（`containment/<名字>/`）；包内不许 import `rules.ts` / `unit-ai.ts`；  
  收容物用组装车间 `ContainmentModule` 装配。
- 第一只的目标：`spaces` 字段 + 建图/进出/每回合效果 跑通一条路（和当初 地形/物品/世界规则/能力 各自的"第一只"同一个打法）。
- 改动前先读 `src/core/containment/README.md`（目录规范）与 `containment/elder/pocket.ts`（现成的异空间样例）。

---

## 七、拍板记录（2026-12-25 晚）+ 第一只「曲速泡」已落地

§三 的 7 个问题已全部拍板：

1. **装配形式** = 加 `ContainmentModule.spaces`（汇总进 `CONTAINMENT.spaces`），并在外部纳入类别里加第六类 `space`。
2. **怎么进** = 由收容物自己定。异空间类的进场特别简单：**建图 = 进场**（不选落点、不选单位）。
3. **怎么出** = 第一只（曲速泡）不设"出"——传送点离开会挨抹杀。
4-7. 沿用讨论稿建议：里外按图互不可见；空图建了才出现；口袋次元不动；在场扫描用 `state.units`。

**收口**：`ExternalKind` 六选一联合类型只写在 `expansions.ts` 一处（`EXTERNAL_KINDS` + `EXTERNAL_HOOK_OF_KIND` 一张表），
`ability-hooks.ts` / `rules.ts` / `spiral-road` 都引用它，不再各抄一份。

**曲速泡（第 24 只收容物，异空间型）**：作者 2026-12-25 定稿：

- 6×6 全浅流的泡（2026-12-26 用户改：船也能开进来、更快赶到传送点）；泡内左下角 4 格 = 入口，右上角 4 格 = 出口；
- 进场（建图）同时：地球上**除城市格以外**随机 4 格入口 + 随机 4 格出口；
- 单位走上传送点 → 对面那格造一个**完全相同的复制品**（血/装备/能力/状态/行动状态都抄）；对面格被占 → 不生成；
- 传送点上的两个单位：**任意一方离开传送点格** → 另一方受**无视护甲的最大生命 101%** 伤害（抹杀）；
- 能力「曲速泡」`infoDepth = 9999`（近乎必杀）；抹杀走统一伤害出口（`sourceAbility: 'warp-bubble'`）。
- 数据存在 `board.custom` / `unit.custom` / `state.custom`（不走 `earth.custom`——`state` 才是地球这张格子表的对象），不改存档形状。
- 代码：`src/core/containment/warp-bubble/`（`data.ts` / `board.ts` / `warp.ts` / `abilities.ts` / `hooks.ts` / `index.ts`）
- 测试：`scripts/tests/packs/warp-bubble.test.ts`（11 项）；`test:rules` 1986 项（唯一红项是基线就有的 `normal.test.ts` 一条，与本次无关）。
- 未做：AI 不会用曲速泡的传送点；地图列表图标借用 `'shadow'`（显示"星"）；关卡/上帝模式入口未做。

---

## 八、2026-12-25 晚 · 追加（BoardKind 改名 + 上帝模式地图管理）

### 8.1 `BoardKind`：`'shadow'` → `'space'`（异空间）
- 用户：「借 `'shadow'` 迟早出问题；要一个更泛用的名字来描述这种异空间」。
- 改法：核心第五种图类型从 `'shadow'` 改名 **`'space'`**（地图列表图标字 =「空」）。
  世界阴面（修真「虚空放逐」）、口袋次元（恐怖老人）、曲速泡（异空间类）都归 `'space'`。
- 旧存档的 `Board.kind === 'shadow'` 由 `save-migrate.ts` 的 v18→v19 迁移（`fixLegacyBoardKinds`）改成 `'space'`；
  `CURRENT_VERSION` 18 → 19。
- 注意：`Terrain 'shadow'`（阴影乱流地形）和 `BoardTag 'shadow'`（地形归属标签）**不是**图类型，没动。

### 8.2 上帝模式「世界修改 → 地图管理」（2026-12-25 用户）
- 用户：「上帝模式加一个功能，在世界修改标签页里面，能够随意增加减少地图，以前太空时代包有个专门
  的创建月球地图的入口，也挪过来放一起。」
- 世界修改页新增「地图」卡（`god-panel.ts` 的 `godMapManageHtml`）：
  - 列出这一局全部图（地球不能删）；
  - 「＋」按钮列举能加的图：各扩展 `planets` 声明的（月球…）、收容包 `spaces` 声明的（曲速泡…）；
  - 删图会把图上的人和掉落一起删（`sandbox.ts` 的 `removeBoardForGod`）；加图用 `addBoardForGod`。
- 地图列表里原来的「＋ 月球」（`bl-add`，`board-list.ts`）挪进这张卡；`addMoonBoard` 函数留着未删。


---

## 九、2026-12-26 · 曲速泡改版 + 传送点说明

### 9.1 泡改成 6×6 全浅流（用户 2026-12-26）
- 「改成 6×6 大小的地图，全部是浅流，这样船也能开进来，并且能更快赶往传送点」。
- `warp-bubble/data.ts`：`WARP_SIZE` 12 → 6；入口格 x∈{0,1}, y∈{4,5}；出口格 x∈{4,5}, y∈{0,1}。
- `warp-bubble/board.ts`：所有格子 `terrain: 'shallow'`（浅流：`passage: 'both'`，陆军涉水、水军滑过）。
- `WARP_SPACE.minSize` 6；注释里的 12×12/全丘陵 一并对齐。

### 9.2 传送点说明只给上帝模式 / 旁观席位看（用户 2026-12-26）
- 「传送点就不需要给玩家看了，但是上帝模式和旁观席位的人点格子要能在『说明』那里看到某个格子是传送点」。
- `getTilePanelLines` 钩子加了 `omniscient?: boolean` 入参（`expansions.ts`）：
  - 界面层（`panel.ts`）算 `omniscient = (input.god && godFogOff(s)) || input.reveal`；
  - `main.ts` 的 `panelInput` 传 `god`（`config.godMode`）与 `reveal`（`spectating() || showAll || replay`）；
  - 普通玩家（`god=false`、`reveal=false`）传 false → 曲速泡的 `getWarpTileLines` 返回空，**棋盘上也不画传送点**（不做任何标记）。
- 曲速泡 `getWarpTileLines`（`board.ts`）：地球上传送点格 → 「传送点 · 入口/出口…」；泡内 8 格同理。
- ⚠️ 踩坑：`containment/index.ts` 的 `hooks` 里原来又写了一遍 `getTilePanelLines: statueDustTileLines`，
  把 `...mergeHooks([...])` 合并出来的数组钩子（雕像粉末 + 曲速泡）整个顶成单条 → 曲速泡永远返回空。
  已把雕像粉末移进 `STATUE_HOOKS.getTilePanelLines`（走 mergeHooks 数组拼接），删掉那行覆盖；
  同时修了 `mergeHooks` 数组分支里 `Array.isArray(f(c)) ? f(c) : []` 把 f 调两次的毛病。
  测试：`warp-bubble.test.ts` 加「两种说明行共存」一条。
