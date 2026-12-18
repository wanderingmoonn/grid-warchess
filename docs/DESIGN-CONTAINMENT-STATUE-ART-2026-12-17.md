# 雕像 · 美术方案（2026-12-17）

> 作者需求：粉末雨击杀转化来的雕像**沿用死者单位的贴图，去掉彩色（黑白）**；
> 其他方式上场的雕像**进场随机选一种“非建筑”的美术资源，变黑白**当自己的贴图。
> 难点：同一种单位可能有不同美术贴图。本文只讨论方案，**未开工**。

---

## 0. 现状（我查过的）

| 事项 | 现状 |
|---|---|
| 兵种美术 | `UnitTypeDef.artId`（兵种级，可复用别的兵种美术）→ `resolveAngledUnitArt(type, artId)` → `paintAngledUnit` 按 artId 找画笔 |
| 美术资源 | 一大张表：`ERA1_UNIT_SPECS` / `ERA2_…` / … / `SPACE` / `FANTASY` / `NAVAL` / `AIR` / `MECHA_FRAMES` + 运行时 `registerAngledUnitArt`（修真/黑暗动乱/收容）——**键就是各种 artId（兵种 id 或美术 id）** |
| 单位级美术 | **没有**——`Unit` 上没有 artId 字段；`angled-board` 只读 `def.artId`（兵种级）。**每个雕像想“各自不同”必须加单位级 art**（`unit.custom['statue:artId']`） |
| 调色板 | `getAngledUnitTeamPalette(owner, dim)` 给`TeamClothPalette`（lit/mid/shade/ring/ringFill）；`dim` 是已有的“去彩”调色板（`DIM_PALETTE` 已偏灰，但不是纯黑白） |
| 材质 | `getMat(dim)` 一套 `Era1Mat`（hemp/leather/skin/wood/bronze/… 都带 `dim` 开关灰度版） |
| 雕像生成点 | `statue/dust.ts`：粉末雨打死 → `api.spawn(STATUE, victim.x, victim.y)`（P5）；粉末到期 → `api.spawn(STATUE)`（P6）；被覆盖旧批复活（P6b） |

---

## 1. 方案总览

**核心：每个雕像身上记一个 `artId`（单位级）**——放 `unit.custom['statue:artId']`（或 `unit.artId` 新字段）。
渲染时：**用这个 artId 找画笔**（`resolveAngledUnitArt` 改成优先读 `unit.custom['statue:artId']`），
**并强制走黑白**（灰度）。

### 1.1 来源 A：粉末雨击杀转化
- 在 `statue/dust.ts` 的 P5（打死 → spawn 雕像）处，把 `victim` 的美术 id 抄给新雕像：
  `spawned.custom = { ...custom, 'statue:artId': victimArtOf(victim) }`
- `victimArtOf` = `victim` 的 artId（`unitTypes[victim.type].artId ?? victim.type`，**沿用死者单位**）。
- **同一种单位不同贴图怎么办**：如果那个单位本身有 `artId` / `artScale` / 形态（比如某些兵挂载模块或`variant`）——
  沿用 `def.artId` 就照它的；若“同兵种不同贴图”来自**单位级**（目前没有），一并抄过去（`unit.custom['statue:artId']` 直接 copy）。

### 1.2 来源 B：其他方式上场 → **随机选非建筑美术**
- 所有 spawn STATUE 的地方（P6 复活、P6b 被覆盖旧批复活、关卡摆的雕像……）在**没有 `statue:artId`** 时，
  从**美术池**里随机挑一个：`pool = ① 全部内置/自定义 artId 里，兵种表 category 不是 building 的（排除塔/建筑类）`；
- **随机**：用 `hashPick(state, salt, pool.length)`（同恐怖老人捕猎的随机数方案：种子派生、不推进 seed、回放一致）。
  salt 用「这个雕像的 id」或「turn+坐标」；
- 把选中的 artId 写进 `unit.custom['statue:artId']`——**之后固定**（不再变）。

### 1.3 灰度（去彩色）
三条路（推荐 **C**）：

| 方案 | 做法 | 优点 | 缺点 |
|---|---|---|---|
| A. 加一个 `tone:'mono'` 渲染选项：`getAngledUnitTeamPalette(owner, dim)` 之后做一遍灰度（每个颜色 → 亮度灰） | 统一改色板 | 所有画笔**自动**变灰、不用改 30 个 era 文件 | 色板只有 cloth；`getMat` 的材质色（皮肤/木/铜）不走 pal——还得改 `getMat` |
| B. 画面后处理：在 painted canvas 上套 `filter: grayscale(1)`（或 ctx.filter='grayscale(1)' 画） | 整张 Canvas 灰度 | 30 个 era 文件**完全不用动**；一行 | ① 血条/环/选中框也变灰（要画完再灰度或给血条白名单）；② 性能：每个雕像一帧多一次 filter（canvas2d 可接受）|
| **C. 灰化参数 + 后处理结合**：① 给 `paintAngledUnit` 加 `opts.mono` → 挑调色板时传**灰度调色板**（`TeamClothPalette` 的 lit/mid/shade 用**明度灰**、ring 也灰）；② `getMat(mono)`：让 dim 的灰度版直接复用（`Era1Mat` 的 dim 色本来就是灰系）；③ 个别没覆盖到的彩色（各 era 里硬编码的颜色）→ 用一个**共享 `monoColor()`** 工具或在最终 canvas 上补一层 `ctx.filter='grayscale(0.9)'` | 干净 + 性能可控 + **不靠全局滤镜** | 要逐个 era 检查硬编码色 |

草稿建议：**先做 B（最简单、立刻能看）**，同时把 `opts.mono` 传进 `paintAngledUnit` 作为语义入口——B 的滤镜画/不画由 `opts.mono` 决定。
以后要把滤镜去掉换 C 的调色板灰度，只是 `paintAngledUnit` 内部换实现。

### 1.4 同种单位不同贴图（作者点名的难点）
- **当前**：兵种美术是兵种级的（`def.artId`），同兵种的人长得一样——所以“同种不同贴图”现在**基本不存在**（除了 `variant`/`artScale`/挂载模块）。
- 但方案要留口：单位级 `unit.custom['statue:artId']` 优先于兵种级；**粉末雨击杀**时抄死者的 artId；
  **随机**时从“美术池”抽（同一兵种的不同美术 = 美术池里不同的 artId，比如 `spearman` 与 `spearman#L2` 这种带变体的 id）。
- 美术池要去重 + 过滤建筑：`池 = { artId | unitTypes 里有对应兵种且 category !== 'building' }`；
  还需**排除**只有建筑/塔用的、以及会动的（动画画笔）？——待拍板（§3）。

---

## 2. 需要动的改动（预估）

| 文件 | 改动 |
|---|---|
| `src/core/containment/statue/art.ts`（新）| `statueArtOf(unit)`（读 `custom['statue:artId']`）、`pickRandomStatueArt(state, salt)`（美术池 + hashPick）、`monoOpt` |
| `src/core/containment/statue/dust.ts` | P5 抄 victim 的 artId；P6 / P6b spawn 时若无 artId → `pickRandomStatueArt` |
| `src/ui/angled-board.ts` | `resolveAngledUnitArt` 前：若 `unit.custom['statue:artId']` 存在 → 用它当 artId；`opts.mono` 传入 |
| `src/ui/angled-units.ts` | `AngledUnitPaintOpts.mono`；`paintAngledUnit` 里 `mono` → 灰度调色板 / 滤镜 |
| 美术池 | 从 `BUILTIN_UNIT_SPECS` + `customSpecs` 的键 + 兵种表过滤（category !== building） |

---

## 3. 已确认（作者 2026-12-17 16:20）

1. **随机池**：**按开着的扩展包过滤**（`s.config.expansionIds`；没开的包的美术不进池）；**排除会动的美术**（动画画笔）；**不需要只限人形**（海船/飞机/机甲都可以）。
2. **黑白程度**：**全灰**（`grayscale(1)`，不留原色）。
3. **粉末击杀「沿用」**：死者自己有美术（`unitTypes[type].artId` 或单位级 `artId`）→ 沿用；**死者没有美术 → 走随机那条路**。`artScale` 不抄？——按“沿用死者贴图”只抄美术 id（scale 不抄，保持统一大小）。
4. **随机**：**每次复活重抽**（P6、P6b 复活时重选 artId）。
5. **不加描边/石质**，**纯灰度**。

---

## 4. 完成（2026-12-17）

- `src/core/containment/statue/art.ts`：`custom['statue:artId']`、`victimArtOf`（有美术沿用/无→随机）、`pickRandomStatueArt`（哈希、不推 seed）、`registerStatueArtPool`（池由 UI 注入）、`assignStatueArt`。
- `dust.ts`：P5 粉末击杀 → `assignStatueArt(spawned, victim)`（死者有美术沿用，无→随机）；P6/P6b 复活 → `assignStatueArt(born)`（**重抽**）。
- `src/ui/board.ts`：注册池 —— `listAngledUnitArtIds()` → 只留开着的包的兵种 + 排除动画(`hasAnimatedArt`) + 非建筑 + 不限人形。
- `src/ui/angled-board.ts`：`unit.custom['statue:artId']` 优先于 `def.artId`；`mono` → `ctx.filter='grayscale(1)'` 包住 `paintAngledUnit`。
- `src/ui/angled-units.ts`：`AngledUnitPaintOpts.mono` + `listAngledUnitArtIds()`。
- 测试：`containment.test` +2（沿用/随机/池空）；`test:rules` 1445、`test:ui` 479、`lint` 绿。

## 5. 施工要点（原计划，已据上实施）

- `statue/art.ts`（新）：`pickRandomStatueArt(state, salt)`——池 = 内置/自定义 artId，**限 `s.config.expansionIds` 的包**，**排除动画**（`ANIMATED_ART` 集合里的）。`hashPick(s, salt, pool.length)`。
- `dust.ts`：P5 = `victimArtOf(victim)`（有美术则抄 artId，没有 → `pickRandomStatueArt`）；P6/P6b 复活 → `pickRandomStatueArt` 重抽（**每次复活重抽**）。
- `angled-board.ts`：`resolveAngledUnitArt` 前，若有 `unit.custom['statue:artId']` → 用它；`opts.mono` 传入。
- `angled-units.ts`：`AngledUnitPaintOpts.mono` → 全灰（`grayscale(1)`）。
