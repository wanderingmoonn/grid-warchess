# 黑暗动乱扩展包 · 美术清点（2026-12-13，第一版）

**一句话**：27 个单位，**一个都还没画**。现在棋盘上它们全是白底 + 一个汉字的占位牌。

前一个包（修真 35 个）已经全部画完，那份文档是
`docs/ART-AUDIT-CULTIVATION-2026-12-12.md`，**通用的十三条规则在它第三节**，
这份只写"黑暗动乱特有"的部分，不重复。

---

## 一、先搞清楚它是什么

「黑暗动乱」是**依赖修真包的剧情扩展**（`src/core/dark-turmoil-packs.ts`，8500 行）。

**故事骨架**：尸骸仙帝的实力凌驾于九级修士之上，但它**还会老**。平时缩在「沉眠地」
苟延残喘，寿元将尽时出山发动黑暗动乱，吃掉一切能吃的生物换寿元，然后回去接着睡。

所以美术的气质是**一套和修真完全相反的语言**：

| | 修真包 | **黑暗动乱** |
|---|---|---|
| 色调 | 青灰瓦 + 白石 + 青玉（清雅） | **墨黑 + 暗红 + 骨白 + 脏绿**（腐朽） |
| 线条 | 工整、对称、有礼制 | **歪、破、不对称** |
| 光 | 灵气是柔和的光晕 | **暗蚀是发黑的红光，往外渗** |
| 材质 | 砖瓦木石 | **骨、尸、影、锈蚀青铜、血** |

⚠️ 这一条最要紧：**两个包的单位会出现在同一场仗里**（关卡就是
`require: ['cultivation', 'dark-turmoil']`）。如果配色混了，玩家分不清谁是敌人、
谁是自己的修士。**黑暗动乱的东西必须一眼就"脏"、"暗"、"破"。**

---

## 二、怎么看

```bash
npm run build

# 全兵种点名（没画的是白底汉字牌）
npx tsx scripts/ui-shot.ts angled darkturmoil rollcall root=dist

# 分组建档（**还没写，照修真包的 sect/forge/formations 那样加**）
npx tsx scripts/ui-shot.ts angled darkturmoil shadows  empty fitcheck root=dist
npx tsx scripts/ui-shot.ts angled darkturmoil blood    empty fitcheck root=dist
npx tsx scripts/ui-shot.ts angled darkturmoil bones    empty fitcheck root=dist
npx tsx scripts/ui-shot.ts angled darkturmoil weird    empty fitcheck root=dist
npx tsx scripts/ui-shot.ts angled darkturmoil thralls  empty fitcheck root=dist
npx tsx scripts/ui-shot.ts angled darkturmoil emperor  empty fitcheck root=dist
```

> `scripts/ui-shot.ts` 现在的档位链里**没有 `darkturmoil`**，第一步就得加
> （照 `cultivation` 那几档的写法，注意 `if ... else if` 链要接上，
> 否则会漏到最后的默认分支去摆修士）。

---

## 三、总账（27 个）

| 组 | 数量 | 已画 | 单位（id 已核准） |
|---|---|---|---|
| 影系三兵 | 3 | 0 | 蚀影 `shadow-beast` / 暗影 `shade` / 影主 `shadow-lord` |
| 血系三兵 | 3 | 0 | 淤血 `blood-pool` / 血肉 `flesh` / 血核 `blood-core` |
| 骨系三兵 | 3 | 0 | 骸骨 `bone-skeleton` / 尸骸 `bone-corpse` / 不详 `bone-unnamed` |
| 诡异系三兵 | 3 | 0 | 黑蝗 `black-locust` / 黑茧 `black-cocoon` / 诡异 `unnamable` |
| 眷属三兵 | 3 | 0 | 眷属 `kindred` / 后裔 `descendant` / 子嗣 `offspring` |
| 卫系（傀儡仆从） | 7 | 0 | 青铜卫 `bronze-guard` / 傀儡残躯 `puppet-wreck` / 暗影卫 `shadow-guard` / 号卫 `horn-guard` / 傀儡师 `puppet-master` / 勾魂使 `soul-hooker` / 血医 `blood-medic` |
| 帝系 | 5 | 0 | 尸骸仙帝 `corpse-emperor` / 红尘仙 `mortal-immortal` / 沉眠地 `slumber-site` / 成帝碑 `imperial-stele` / 骨灰罐 `funerary-urn` |
| **合计** | **27** | **0** | |

> **id 全部从 `dark-turmoil-packs.ts` 的常量区核过**（43~3722 行，
> `export const X = 'xxx-yyy'`）。注意几个容易猜错的：
> 尸骸仙帝是 `corpse-emperor`（不是 emperor）、沉眠地是 `slumber-site`、
> 骨灰罐是 `funerary-urn`、成帝碑是 `imperial-stele`、傀儡残躯是 `puppet-wreck`。

---

## 四、**关键发现：五个"三兵套"**

代码里反复出现「/* ── 三个兵 ─── */」，一共五组。这不是巧合，是**设计上的套装结构**：

```
影系  ── 蚀影（小） → 暗影（中） → 影主（大）
血系  ── 淤血（小） → 血肉（中） → 血核（大）
骨系  ── 骸骨（小） → 尸骸（中） → 不详（大）
诡异系 ── 黑蝗（小） → 黑茧（中） → 诡异（大）
眷属  ── 眷属（小） → 后裔（中） → 子嗣（大）
```

**这对美术是极大的便宜**：每套三兵共用**一份骨架 + 三档变化**，
和修真包的工人三档、阵师三档、炼器炉三档同一个办法
（见修真文档第 7 条：**骨架只写一份**，分开写比例迟早各自漂移）。

所以工作量不是 27 件，而是：
**5 套骨架（每套带 3 档）+ 7 个仆从 + 6 个帝系 ≈ 18 次设计**。

---

## 五、优先级（按"玩家什么时候看到"排）

### 第一档：先画两套，验证气质合不合适

| 套 | 三档 | 为什么先画 |
|---|---|---|
| **影系** | 蚀影 / 暗影 / 影主 | 它是这个包的**门面**——尸骸仙帝的核心机制是"化影"，场上一开始就有一堆影。而且"影"最好画（半透明 + 墨黑），先做能最快看到成品 |
| **骨系** | 骸骨 / 尸骸 / 不详 | 骨头的颜色和形状都好处理，而且它能验证"脏、暗、破"的调子定得对不对 |

### 第二档：血系 + 诡异系

| 套 | 三档 | 说明 |
|---|---|---|
| **血系** | 淤血 / 血肉 / 血核 | 三个都是"肉"，靠**血色和形态**（滩 / 块 / 核）区分，别都画成红球 |
| **诡异系** | 黑蝗 / 黑茧 / 诡异 | 虫、茧、不可名状——三个形态差最大，也最能出彩 |

### 第三档：仆从七件 + 帝系

仆从是"机关傀儡"路线（青铜 + 锈），和五个三兵套的"血肉"是两套材质，
**单独做一批**。帝系是 boss 和叙事建筑（沉眠地、成帝碑、骨灰罐），
**每次只出现一件**，可以最后慢慢做。

---

## 六、五套三兵的具体画法方向

### 影系：**墨黑 + 紫，向外渗的边**

| 档 | 尺寸 | 形态 | 关键 |
|---|---|---|---|
| 蚀影 | 小 | **标准人形**，被暗影侵蚀盖住（来源：被吞噬的尸体"爬了起来"） | 移动 2、攻 22——它是爬的，画低、画沉 |
| 暗影 | 中 | **一团活着的影子**——不规则、没有固定人形、没有五官 | 移动 5、攻 10、血 30——最快最脆，画"飘" |
| 影主 | 大 | **一团暗影，中间一只眼睛**（名字拆开是"暗影之主"，第一任是尸骸仙帝的影子——它从来不是人） | 血 220、攻 40，是这一套的核心 |

> ⚠️ 2026-12-13 更正：这三行原来写的是"伏地黑影 / 半透明人形 / 人形+小影"，
> **是错的**。用户指出：蚀影是"人被暗影侵蚀控制"（人形），
> 暗影"就是一团活着的影子，没说是人影"，影主"从来就不是个人"。
> 以 `dark-turmoil-packs.ts` 的注释和用户口径为准，**本文档不是权威**。

**共同语言**：边缘**不是实线**，要"散"（用几个渐淡的叠层，不要一笔画出轮廓）。
实线会让它变成"黑色的人"，散边才是"影"。

### 血系：**暗红 + 肉粉，形态差最大**

| 档 | 形态 | 关键 |
|---|---|---|
| 淤血 | **一滩**（铺开在格子上，不是立体的） | 移动 3、攻 14、血 45 |
| 血肉 | **一块**（有厚度的肉团，能看到筋络） | 攻 26、血 130 |
| 血核 | **一颗**（球 + 外面缠着血丝） | 攻 45、血 200，是核心 |

三个必须**形态完全不同**（滩 / 块 / 核），不能都画成"红色的东西"。

### 骨系：**骨白 + 土黄，要"站不住"**

| 档 | 形态 | 关键 |
|---|---|---|
| 骸骨 | 一副**站着的人骨**，姿势歪 | 攻 20、血 70 |
| 尸骸 | **有肉的尸体**，佝偻 | 攻 32、血 150 |
| 不详 | 骨架 + **多出来的东西**（多一条臂 / 多一个头） | 攻 38、血 160 |

**骨系的读法在"歪"**：修真包的修士全是端正站立的，骨系全都要**歪、塌、不对称**，
一眼就是"这不是活人"。

> ⚠️ **2026-12-13 存疑**：骸骨实际是照**标准站姿**画的（腿张开、前后错开、
> 有脚掌，和修士同一套骨架），作者验收过并且没提"要歪"。
> 所以"全部歪、塌、不对称"这条**可能只适用于中高档（尸骸 / 不详）**，
> 不适用于最低档的骸骨。**待作者确认**——见 `DESIGN-BLOOD-SERIES-2026-12-13.md` §六。

### 诡异系：**脏绿 + 虫褐，越往上越不可名状**

| 档 | 形态 | 关键 |
|---|---|---|
| 黑蝗 | 一只**大虫**（能跳，移动 5） | 攻 1、血 14——最弱，画小 |
| 黑茧 | 一个**茧**（倒挂的椭圆形，表面有纹） | 是建筑（血 200），不动 |
| 诡异 | **说不清是什么**（一堆扭曲的肢体 + 一点光） | 攻 12、血 60，移动 5 |

**"诡异"是五个套里唯一可以"画不清楚"的**——它就该让人看不出是什么。
用几个互相矛盾的形状叠起来（人的肩 + 虫的腿 + 一张脸）。

### 眷属：**人形，但"被改造过"**

| 档 | 形态 | 关键 |
|---|---|---|
| 眷属 | 人形，皮肤灰，**眼睛是黑的** | 攻 18、血 100 |
| 后裔 | 人形 + **身上有凸起/骨刺** | 攻 26、血 130 |
| 子嗣 | 人形 + **明显不像人了**（多肢 / 太大 / 太小） | 攻 40、血 180 |

这一套最容易和修真包的修士混（都是人形）。区分点：
**灰皮肤 + 黑衣 + 黑眼 + 姿势佝偻**，绝不能画成"穿了黑衣服的修士"。

---

## 七、和修真包共用的通用规则（从那边抄过来的）

完整的十三条在 `docs/ART-AUDIT-CULTIVATION-2026-12-12.md` 第三节，这里只列最相关的：

1. **一套画法带多档，骨架只写一份**（一份骨架 + 一张色表）。
   五个三兵套就是五次这个模式。
2. **一格大小的东西，别画需要"认细节"的形态**。
   形状在小尺寸下画不对时，**换语言**（"火"用光表达，"锋利"用拖尾表达）。
3. **该不该有底座，看"这块地是不是人整过的"**。
   沉眠地、成帝碑有台；血滩、影没有。
4. **材质不要复用修真的 `getSpiritMat()`**。
   那是青灰瓦 + 白石 + 青玉，和黑暗动乱的气质正相反。
   **这个包要自己一套材质**（见下）。
5. **`'none'` 在 canvas 里不是"不画"**，是"用上一次的颜色画"。
   `parts.ts` 的 `poly()` 已经修过了（显式判 `'none'`），可以直接用。
6. **自定义画笔必须自己做 `translate` + `scale`**（核心不会替你摆位置）。
7. **阵/图类贴地的东西不要立面、不要厚度、不要投影**。
   血滩属于这一类。

---

## 八、这个包要自己的一套材质

`parts.ts` 里的零件（`BODY` / `drawLegs` / `drawHead` / `drawRobedBody`）
**可以借**——人是同一套人体。但**颜色必须换**：

```ts
// 影：墨黑 → 紫
robe: '#2a2430' / edge: '#120e18'
// 血：暗红 → 肉粉
robe: '#6b2330' / edge: '#3a1018'
// 骨：骨白 → 土黄
robe: '#cdc3a8' / edge: '#6b6248'
// 锈青铜（仆从）：铜绿
robe: '#5c7a5c' / edge: '#2e4030'
// 帝：黑金
robe: '#1c1a16' / edge: '#8a6a2a'
```

**描边色要更黑**（修真包用 `SPIRIT_EDGE = rgba(38,32,24,0.72)`，
黑暗动乱应该更暗、更硬，比如 `rgba(10,8,12,0.85)`）——
描边更重，东西看起来才"沉"。

---

## 九、注册模板（照修真包来）

```ts
// 新建 src/ui/dark-turmoil/index.ts
import type { AngledUnitPainter } from '../angled-units.ts';
import { registerAngledUnitArt } from '../angled-units.ts';

const SPECS: Record<string, { paint: AngledUnitPainter; ringRx: number; ringRy: number; hitTop: number; barY: number }> = {
  // 影系
  'shadow-beast': { paint: paintShadowBeast as unknown as AngledUnitPainter, ringRx: 9.8, ringRy: 4.2, hitTop: 16, barY: -3.2 },
  'shade':        { paint: paintShade       as unknown as AngledUnitPainter, ringRx: 9.8, ringRy: 4.2, hitTop: 24, barY: -3.2 },
  'shadow-lord':  { paint: paintShadowLord  as unknown as AngledUnitPainter, ringRx: 10.5, ringRy: 4.4, hitTop: 26, barY: -3.2 },
  // ...
};

for (const [id, spec] of Object.entries(SPECS)) {
  registerAngledUnitArt(id, (ctx, opts) => {
    (spec.paint as unknown as (c: CanvasRenderingContext2D, o: unknown) => void)(ctx, opts);
    return undefined;
  });
}
```

**注意三件事**：
1. **兵种 id 要查真表**——`dark-turmoil-packs.ts` 里的 `id:` 引用的是常量
   （`id: EMPEROR`），真正的字符串在同一个文件 43~3722 行的
   `export const X = 'xxx-yyy'` 区。**不要凭名字猜**——
   这一版文档第一次写的时候我猜了 5 个，全错（见第三节的提醒）。
2. 走 `registerAngledUnitArt`（运行时可注册），**不塞进核心的 `BUILTIN_UNIT_SPECS`**——
   核心不该认识扩展的兵种。
3. 尸骸仙帝是 `flight: true` + `layer: 'air'`（**空中 boss**），
   它的环要投在下方地面、血条跟着主体（修真文档第 15 条）。

---

## 十、相关文件

| 文件 | 职责 |
|---|---|
| `src/core/dark-turmoil-packs.ts` | 27 个单位的定义（8500 行，单位定义夹在规则里） |
| `src/core/expansions.ts` | 扩展注册入口（`DARK_TURMOIL`） |
| `src/ui/angled-units.ts` | `registerAngledUnitArt` / `registerAnimatedUnitArt` |
| `src/ui/cultivation/parts.ts` | 人体零件（**可以借**，颜色要换） |
| `src/ui/cultivation/index.ts` | 修真包的登记表，**照它的结构写黑暗动乱的** |
| `scripts/ui-shot.ts` | 截图脚本（**要先加 `darkturmoil` 档位**） |
| `docs/ART-AUDIT-CULTIVATION-2026-12-12.md` | 修真包的完整画法与十三条规则（通用部分看它） |
