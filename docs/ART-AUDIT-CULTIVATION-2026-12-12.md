# 修真扩展包美术清点（2026-12-12，第三版）

**一句话**：35 个修真单位里，**已画 12 个，还缺 23 个**。
没画的是「白底 + 一个汉字」的占位牌（`angled-board.ts` 的 `paintUnit` 兜底）。

怎么看：

```bash
npm run build
# 全兵种点名：有画的是人形，没画的是白卡片
npx tsx scripts/ui-shot.ts angled cultivation rollcall root=dist

# 只清点建筑 + 把格子真实边界画成红框
npx tsx scripts/ui-shot.ts angled cultivation buildings empty fitcheck root=dist
```

---

## 一、总账

| 类别 | 总数 | 已画 | 缺 |
|---|---|---|---|
| 修士（五流派） | 5 | **5** | 0 |
| 建造工人 | 3 | **3** | 0 |
| 地块建筑（资源/防御） | 3 | **3** | 0 |
| 建筑（宗门/修炼/炼器） | 9 | 0 | **9** |
| 阵法 | 4 | 0 | **4** |
| 阵师 | 3 | 0 | **3** |
| 法器 | 4 | 0 | **4** |
| 法术召唤物 | 4 | 0 | **4** |
| **合计** | **35** | **12** | **23** |

> 灵体（`cultivator-spirit`）借魂修那套画法，算已画。

---

## 二、已经画完的 12 个

| 单位 | id | 文件 |
|---|---|---|
| 炼气士 / 剑修 / 体修 / 魔修 / 魂修 / 灵体 | `*-cultivator` / `cultivator-spirit` | `cultivators.ts` |
| 仆役 / 执事 / 管事 | `cultivation-servant/-deacon/-steward` | `workers.ts` |
| 灵田 / 灵矿 / 散灵台 | `cultivation-spirit-field/-mine/-tower` | `buildings.ts` |

---

## 三、还缺的 23 个，按「玩家什么时候会看到」排

### 第一档：一局里必造，而且造得不少（**建议先画这 5 个**）

| 单位 | id | 时代 | 占地 | 造价 | 说明 |
|---|---|---|---|---|---|
| **宗门大殿** | `cultivation-sect` | 3 | **2×2** | 200 + 灵石20 | 整条产线的心脏，招弟子靠它 |
| **炼器炉** | `cultivation-forge-1` | 2 | 1 | 150 | 造法器的地方 |
| **杀伐阵** | `cultivation-kill-formation` | 3 | 1 | 80 | 阵师的第一件作品，中前期必造 |
| **藏经阁** | `cultivation-scripture-pavilion` | 3 | **2×2** | 120 + 灵石10 | 学法术 / 加研发额度 |
| **静心阁** | `cultivation-silent-pavilion` | 3 | 1 | — | 和藏经阁对称，忘掉法术腾位置 |

宗门大殿和藏经阁都是 **2×2**，这一批里最费工，也是棋盘上的视觉地标。

### 第二档：中期必造，但只有一两座

| 单位 | id | 时代 | 造价 |
|---|---|---|---|
| 炼丹炉 | `cultivation-alchemy-furnace` | 3 | — |
| 地火炉 | `cultivation-forge-2` | 3 | 200 |
| 灵泉 | `cultivation-spirit-spring` | 4 | 150 + 灵石18 |
| 天工炉 | `cultivation-forge-3` | 4 | 280 |
| 封印阵 / 守御阵 | `cultivation-seal-formation` / `-guard-formation` | 4 | 100 / 110 |
| 传送阵 | `cultivation-teleport-formation` | 5 | 140 |

**三档炼器炉（150/200/280）应该是一套画法递增**——和工人三档一样：
低档土炉、中档带地火口、高档青铜鼎器。画一套带三档，别当三件画。

### 第三档：打起来才看见，出现频率低

| 单位 | id | 说明 |
|---|---|---|
| 青木剑 / 玄石印 / 寒水镜 / 赤炎珠 | `cultivation-artifact-*` | 法器只有半格大，画细了糊成一团 |

### 第四档：法术召唤出来，偶尔出现

| 单位 | id |
|---|---|
| 替劫灵身 | `cultivation-ling-shen` |
| 化身 | `cultivation-clone` |
| 众妙之门 | `cultivation-miao-men` |
| 魂灯 | `cultivation-hun-deng` |

> `miao-men` / `hun-deng` 在 `UNIT_IDS` 里标的是 `building`，
> 但实际是法术造出来的，不在建造表里。

### 单列：阵师三档（人物，不是建筑）

| 单位 | id | 时代 |
|---|---|---|
| 阵师 | `cultivation-formation-master` | 3 |
| 大阵师 | `cultivation-formation-master-2` | 4 |
| 天阵师 | `cultivation-formation-master-3` | 5 |

和工人三档同一个道理：**一套画法带三档**，只差衣服讲究程度。
排在建筑之后，因为玩家盯得少。

---

## 四、画之前必须知道的七条（都是这轮踩出来的）

### 1. 底座必须铺满这一格的菱形

实测（默认 yaw=π/4，`BASE_SCALE = hypot(19,19) = 26.87`，tilt ≈ 0.595）：

| | 半宽 | 半高 | 比例 |
|---|---|---|---|
| **一格菱形** | **18.7** | **12.2** | 1.53 |
| 最初画的（错） | 8 | 3.4 | 2.35 |

差 2.3 倍。常量在 `buildings.ts` 的 `CELL_HALF_W` / `CELL_HALF_D`。
**只对默认视角精确**——真 3D 透视，转角度后格子形状会变（太空包也一样）。

### 2. 该不该有底座，看"这块地是不是人整过的"

- **有底座**：灵田（田埂是人修的）、散灵台（坛是人夯的）、宗门大殿
- **没底座**：灵矿（从山里开出来的，脚下就是原地形）

给灵矿垫方台，等于说"这块地被人整平过"，语义说反了。

### 3. 矮建筑靠"四周立一圈东西"撑轮廓

平的物件在斜俯视里会被压成一条线。灵田改了四版才立住：
厚土坝（4.6 高）+ 四角石桩。别指望靠颜色区分。

### 4. 菱形里画平行的东西，长度要按菱形算

- 沿边方向的半长 ≠ `w`：方向向量 `(1, ±d/w)` 的模 > 1，得除一下
- 还要再减掉物件自己的半宽（它压在水面上，中线到边时边已经出去了）

不遵守就一定捅到隔壁格上。

### 5. 材质不要复用 `getMat()`

那是铁器时代的村子（茅草、麻布、土墙）。修真用自己的：
青灰瓦 + 白石 + 深木 + 青玉。青玉只出现在"和灵气有关"的地方。

### 6. 画笔抛异常会**静默吞掉整帧**

`paintAngledUnit` 调 painter 没有 try/catch，一个画错整帧就不画了，
表现是"这一批建筑全没了"，看不出是谁。排查时先单独跑画笔。

### 7. 测试地图要先抹平

`ui-shot ... empty` 会把地形也抹成平原。不抹的话建筑会摆在水里/山上，
你看着像在检查美术，其实在检查一张错的地图。

---

## 五、建议的下一步

**画宗门大殿（2×2）+ 三档炼器炉**。

宗门大殿是整条线的视觉地标，2×2 的画法一次解决，
后面藏经阁（同为 2×2）可以直接复用那套体量；
炼器炉一套带三档，投入产出最高。

---

## 六、相关文件

| 文件 | 职责 |
|---|---|
| `src/core/cultivation/units.ts` | 兵种定义（名称/时代/造价/占地） |
| `src/core/cultivation/identity.ts` | 兵种 id 唯一来源 `UNIT_IDS` |
| `src/ui/cultivation/index.ts` | 美术登记表（画了才在这里登记） |
| `src/ui/cultivation/cultivators.ts` | 五流派修士 |
| `src/ui/cultivation/workers.ts` | 建造工人三档 |
| `src/ui/cultivation/buildings.ts` | 地块建筑（含 `CELL_HALF_W/D` 常量） |
| `src/ui/angled-board.ts` 的 `paintUnit` | 没画时的兜底（白卡片） |
