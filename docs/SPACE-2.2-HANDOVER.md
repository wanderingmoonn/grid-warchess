# 太空扩展 2.2 · 交班文档

> **这份文档的唯一用途**：新开一个干净窗口，只读这一份就能接着做太空 2.2。
> 2.1 已经收尾（全部做完），它的详细记录在 `docs/SPACE-2.1-HANDOVER.md`——
> **只有要查"当初为什么那么做"才翻那份，新窗口不用通读**。
>
> 写于 2026-12-03。**2.2 的主线是兵种贴图。**

---

## 零、跟人说话的方式（**新窗口先读这一段**）

用户原话（2026-11-27）：

> "不要用太多术语，不要不加解释的使用变量名和我交流，语言要直白，不然我看不懂。"

具体要求：

- **每次第一次提到一个函数名/字段名，先用一句中文说清它是干什么的**，再往下讲。
  反例："用 `hasAngledUnitArt` 判断" —— 看不懂。
  正例："用 `hasAngledUnitArt(typeId)`（问一句'这个兵种有没有专门的画法'）判断"。
- 宁可多一句解释，也不要甩一个词就过去。
- 多用**具体数字**和**日常类比**。
- 少用"口径 / 收敛 / 链路 / 抽象层"这类堆起来的词。

---

## 一、2.2 要做什么（一句话）

**给还没有立体贴图的兵种补上贴图**，主要是**时代 7 / 时代 8**，
以及太空包那四个航天兵种。

现在的状态：

| 时代 | 兵种贴图 | 在哪 |
|---|---|---|
| 1 ~ 6 | ✅ **有** | `src/ui/angled-units-era1.ts` … `era6.ts` |
| 7 | ✅ **有 9 个**（2026-12-03 合并 main 后发现） | `src/ui/angled-units-era7.ts` |
| **8** | ❌ **没有**（9 个兵种全缺，见下方更正） | — |
| 太空包（航天员那一批） | ❌ **没有**（5 个） | — |

> ⚠️ **2026-12-03 更正（合并 main 后核对代码得到）**：
> 本文件早先写"7/8 都没有"是**错的**。era7 文件来自 main 的 `60c3ba5b`（奇想美术那批），
> 已经覆盖 era 7 全部 9 个兵种（`armor_hawk` / `anvil` / `forge` / `dock` / `coal` /
> `minecrew` / `agri` / `engineer` / `drone`）。
> **真正缺的只有两批**：era 8 的 9 个（`armor_tower` / `swarm` / `hunter` / `fusion` /
> `yard` / `cmd` / `forge8` / `food8` / `drone2`）+ 航天 5 个。
> 动手前请再跑一次核对命令，别信表格——表格会过期，代码不会。

没有贴图的兵种会**退化成一个占位图形**（能看出是一个单位，但认不出是什么）。

---

## 二、先搞清楚这套贴图是怎么工作的（**动手前必读**）

### 2.1 三张表 + 一条判断

| 名字 | 干什么 |
|---|---|
| `BUILTIN_UNIT_SPECS` | 所有时代拼起来的大表：兵种 id → 画法 |
| `SUPPORTED_UNIT_ART` | 额外的一小批（目前只有 `militia`） |
| `customPainters` | 扩展自己注册的画法（`registerAngledUnitArt`） |

问"这个兵有没有专门画法"用 `hasAngledUnitArt(typeId)`
（**就是查这三处有没有这个 id**）。三处都没有 → 用占位图形。

### 2.2 每一代一个文件

`angled-units-era1.ts` ~ `era6.ts`，每个文件导出自己那代的表：

```ts
export const ERA6_UNIT_SPECS: Readonly<Record<string, Era1UnitSpec>> = {
  ct_infantry: { paint: paintCtInfantry, ringRx: 11.8, ringRy: 5.0, barY: 5.6, hitTop: 22 },
  ct_tank:     { paint: paintCtTank,     ringRx: 13.8, ringRy: 5.8, barY: 6.4, hitTop: 22 },
  ...
};
```

**每条只需要五个东西**：

| 字段 | 是什么（用人话说） |
|---|---|
| `paint` | 一个函数，负责把这一格画出来 |
| `ringRx` / `ringRy` | 脚下那个选中圈的**横半径 / 纵半径**（像素）。车长的要宽，步兵窄 |
| `barY` | 血条离地多高 |
| `hitTop` | 点击判定区的高度（比实际模型略高一点，好点） |

### 2.3 画法函数长什么样

```ts
function paintCtTank(g, o) { ... }
```

- `g` 是画笔（`CanvasRenderingContext2D` 那一套，会带一层变换：**原点在这一格的中心**）
- `o` 是各种上下文，重点是：**队伍颜色**（红/蓝）、朝向、血量、是否选中

**没有现成的"贴图"系统**——这些不是图片文件，是**用代码画出来的图形**
（一批多边形 + 渐变）。所以"做贴图"= **写画法函数**。

> 想看清楚这一点，打开 `angled-units-era6.ts` 读 `paintCtTank` 那一节，
> 100 行左右，看一遍就知道大概的节奏了。

---

## 三、§ 待办

### 现在能排上队的

| 顺位 | 待办 | 说明 | 成本 |
|---|---|---|---|
| ★1 | ~~**时代 7 兵种贴图**~~ | ✅ **已存在**（`angled-units-era7.ts`，9 个齐全），不用做 | — |
| ★2 | **时代 8 兵种贴图** | `armor-expansion.ts` 里 `era: 8` 那 9 个：含「塔」（`armor_tower`，2×2）、「猎手」（`armor_hunter`）、「蜂群母体」（`armor_swarm`） | 中 |
| ★3 | **航天兵种的贴图** | `astronaut` / `space_engineer` / `space_trooper` / `orbital_trooper` / `orbital_guard`（**共 5 个**，定义在 `src/core/space/astronaut.ts`） | 小 |
| 4 | **月球还要再丰富**（2.1 迁过来） | 月面独有地形、把月球变成投送跳板（从月球打回地球） | 中 |
| 5 | **玩家反馈原文**（2.1 迁过来） | 只拿到三条（站不值、导弹井太大、登月取胜没意思）。其余**不许自己编** | — |
| 6 | **多加星球**（2.1 迁过来，远期） | 一整套（图生成 + 环境 + 航道），不是加一行配置 | 大 |

### 明确不做的（2.1 迁过来，继续有效）

| 不做 | 原因 |
|---|---|
| 导弹数值复核 | 用户明确"这部分不在这里做" |
| **AI 不会玩太空** | 用户原话："各种版本的 AI 玩原版都搞不明白，所以先不管了" |
| **v4（`src/core/v4/`）、`docs/V4-CODE-MAP.md`** | 别人负责，代码和文档都不动 |
| **平衡性统一调整** | "数值等内容补齐后统一调" |

### 已知没做的小口子（2.1 迁过来）

| 口子 | 现状 |
|---|---|
| **上帝模式放城（`placeCity`）** | 只认地球。城的判定全按地球设计。用户 12-02 要的是"跳过建站"，与城无关 |
| **月球的「阶梯/连续坡」显示选项** | `terrainRelief` 只对地球生效。五个月光画法收了个 `_surface` 参数但**是空的** |
| **货箱丢在哪格** | `freeDeckBeside` 只看 4 邻域，角落里的 3 人货箱卸不完。要不要改 8 邻域？ |
| **AI 完全不认识货箱** | 不会卸、不会打、不会躲。属于"AI 先不管"那一档 |

---

## 四、动手前必须知道的几条（2.0 / 2.1 攒下的家规）

### 4.1 碰坐标：只处理地球用 `earthW/earthH/earthTiles`，知道是哪张图用 `boardOf(s, id)`

这两句话的意思：

- `earthW(state)` / `earthH(state)` / `earthTiles(state)`：**只打算处理地球**时用。
- `boardOf(s, id)`：**知道是哪张图**时用它取那张图的格子表。

**护栏** `npm run lint:boards` 是**零容忍**的——出现一处"默认地球"的写法就红。
2026-12-02 一路把债务从 1071 打到 0，**别再新增**。

### 4.2 每个改动都要跑的闸门

```bash
npx tsc --noEmit                                   # 类型
node --experimental-strip-types scripts/test-rules.ts   # 规则（现在 1097 项）
node --experimental-strip-types scripts/smoke-dom.ts    # 界面（383 项）
node --experimental-strip-types scripts/tests/packs/space.test.ts  # 太空包（80 项）
npm run lint:boards                                # 多图护栏（零容忍）
npm run manual                                     # 规则书（12 册）
npm run build                                      # 构建
```

### 4.3 改一处跑一批；净负就回退并登记

判据必须能数，**不许打分**。

### 4.4 ★ 循环依赖：扩展文件不能 import `rules.ts`

`rules → expansions → 各扩展 → rules` 一旦成环，
`mark-registry.ts` 读 `EXPANSIONS` 时报 `Cannot access 'EXPANSIONS' before initialization`，
**规则书整个生成不出来**（测试全绿也发现不了，只有 `npm run manual` 会炸）。

- 技能定义不能放兵种表：技能在 `space-age.ts` 用 `withSkills` 补挂。
- 要 `rules` 的函数（如 `visibleTilesOn`）：由 `rules.ts` **文件末尾注入**，
  见 `installOrbitalDrop` / `installReturnToOrbit`。

### 4.5 去掉建筑的地形限制：删 `buildOn` 就行

`rules.ts` 建造校验里是：

```ts
if (def.buildOn) { ... } else if (!passable(terrain)) return '水面和高山上不能建造';
```

**不写 `buildOn` 就自动变成"任何可通行地形"**，水面和高山照样挡住。
不用写 `buildOn: [所有地形]` 那种笨办法。（2026-12-03 发射井就是这么改的。）

---

## 五、代码在哪

| 要改什么 | 去哪 |
|---|---|
| **兵种贴图（按时代分文件）** | `src/ui/angled-units-era{1..6}.ts`，新增 `era7` / `era8` |
| 贴图的公共类型与总表 | `src/ui/angled-units.ts`（`Era1UnitSpec` / `BUILTIN_UNIT_SPECS` / `hasAngledUnitArt`） |
| 棋盘主渲染 | `src/ui/angled-board.ts` |
| 时代 7 / 8 的兵种定义 | `src/core/armor-expansion.ts`（`armor-era7` / `armor-era8`） |
| 四个航天兵种 | `src/core/space/astronaut.ts` |
| 轨道空降 / 返航 | `src/core/space/orbital-drop.ts` / `return-to-orbit.ts` |
| 造井 / 发射 / 落月 | `src/core/space/space-age.ts` + `silo.ts` |
| 星图 / 空间站 / 舱段 | `space-age.ts`（钩子）+ `station.ts`（主体） |
| 月球定居点 / 月球建筑 | `settlement.ts` / `moon-buildings.ts` |
| 月球与空间站的**地形外观** | `angled-board.ts` 的 `paintRegolithArt` / `paintCraterArt` / `paintDeckArt` / `paintVoidArt` / `paintWreckArt` |

**现在只有一个太空包**（`space-age`），没有 `space-war.ts` 了。太空代码 13 个文件。

---

## 六、开工清单（新窗口照着做）

1. **读这份文档**（你正在读），重点是「三、§ 待办」。
2. **先打开 `angled-units-era6.ts` 读一个画法函数**——不读就不知道"做贴图"是什么量级。
   推荐 `paintCtTank`（坦克，结构典型）。
3. **确认这次画的是哪几个兵种**，把它们 id 列出来。
4. **照 `era6` 的格式新建 `era7.ts` / `era8.ts`**，导出 `ERA7_UNIT_SPECS` / `ERA8_UNIT_SPECS`，
   然后在 `angled-units.ts` 的 `BUILTIN_UNIT_SPECS` 里加两行 `...ERA7_UNIT_SPECS,` /
   `...ERA8_UNIT_SPECS,`（那个表现在就是六行 `...ERAx_UNIT_SPECS` 拼起来的）。
5. **每画完一个就 `npm run build` 看一眼**——贴图这类东西测试管不了，只能用眼睛。
6. **改一处跑一次**「四·4.2」那批闸门。

---

## 七、2.1 的结论（**只留指针，要看细节去那份文档**）

2.1 全部做完了，代码干净。留给 2.2 的只有几条"别再踩"：

| 结论 | 一句话 |
|---|---|
| 多图化（2.0） | 做完了，债务 0，护栏零容忍 |
| 美术 | 月球/空间站的**地形**外观做完了；**兵种**贴图是 2.2 的活 |
| 时代 7/8 四个航天兵种 | 六步全做完（工程师 / 突击队 / 空降师 / 空天军） |
| 跨图选点 | 统一走 `targetBoard` + `stationSurfaceBoard`，别再各写一遍 |
| 返航 | 多座站时面板上选站，一座自动选 |

数字（2026-12-03 复核）：

| 项 | 值 |
|---|---|
| 规则测试 | 1097 项 |
| 界面测试 | 383 项 |
| 太空包测试 | 80 项 |
| 扩展兵种 | 350 个 |
| 规则书 | 12 册 |
| 太空代码 | 6781 行 / 13 文件 |

---

## 八、这个文档本身怎么维护

- **待办永远在已完成的前面**（用户 2026-12-02 要求：先看到还欠什么）。
- 做完一件就挪到文末，只留结论和"别再踩"。
- 有改动**直接改这份文件**，别另开。
- 数值最后以代码为准，这里只记"为什么这么定"。
