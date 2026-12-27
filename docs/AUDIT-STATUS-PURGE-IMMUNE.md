# 状态系统 · 免疫与净化语义排查（插入步 4.5）

> 用户 2026-12-04 指出：「净化设计上只清理 debuff，只是净化这个能力出现的时候
> 状态系统只有 debuff，所以偷懒直接设计成了清理所有状态。我们需要找一步插队
> 把这些'免疫'或者'清理'状态系统的东西排查一遍，恢复他们设计时的语义。」
>
> **排查结论：用户说的完全成立，而且比想象的更严重。**
> 一共找到 **7 处**语义错误的实现，其中 4 处现在就能清掉增益。

---

## 一、净化侧：5 处，全部有错

### ① 小净化 `purge`（`fantasy-packs.ts:996`）——硬编码 4 个 id

```ts
for (const k of ['poison', 'burn', 'slow', 'curse'] as const) {
```

**问题**：这张表是**状态系统刚建立时**的清单，后来加的状态**一条都不在内**。

| 状态 | 会被净化吗 |
|---|---|
| 中毒 / 灼烧 / 减速 / 诅咒 | 会 |
| **咒缚**（curse-deep）| ❌ 不会 |
| **迟缓**（chill）| ❌ 不会 |
| **熔甲**（sunder）| ❌ 不会 |
| **麻痹 / 定身 / 沉默 / 冥天大梦 / 虚弱** | ❌ 都不会 |
| 术法加持 / 护体灵光 / 回轨充能 | 会（**但它不该被清**）|

**设计意图**（写在它自己的配置里）：`attack` 组，`aiValue.bonus 0.05`，
summary 写着"移除**一层**负面状态"。**只清负面**，而且只清一层。

### ② 大净化 `purge-greater`（`fantasy-packs.ts:1025`）——清空整个对象

```ts
t.status = {};      // ← 把整个 status 抹掉
```

**问题**：不只是"清负面"，是**清一切**。术法加持、护体灵光、虚无生道、
平等图腾、回轨充能、仙帝凝视……全被抹掉，而且**回轨充能的施法者自己的
充能也会被抹**（它是友军也会受大净化影响）。

数值在 `custom` 里的（`spellBuff` / `shield`）虽然还在，但状态没了，
`spellBuffsOf()` 读不到 → 加成失效，而 `custom` 里留着一份垃圾数据。

### ③ 救治 `battlefield-medic` 类（`fantasy-packs.ts:3394`）——同样清空

```ts
if (t.status && Object.keys(t.status).length > 0) {
  t.status = {};     // ← 同样清一切
  cleansed += 1;
}
```

这个能力叫"救治"，summary 说"回血 + 清负面"。**意图和净化一样**。

### ④ 化遁术 `purge` 模式（`cultivation/skills/rewrite.ts:429`）——这条是对的

```ts
if (p.mode === 'purge') {
  self.status = {};
  for (const k of PURGE_KEYS) delete custom[k];
```

**这条是"把自己的状态与加成尽数化去"，本来就该清一切**（连加成一起）。
只有一点要确认：`PURGE_KEYS` 是不是把 `spellBuff` / `shield` 都列全了。
**这条不用改**，但要看清它的语义和净化不同。

### ⑤ 回轨充能自己删（`space/return-to-orbit.ts:215`）——这条是对的

```ts
delete self.status[CHARGING_STATUS];
```

只删自己那一条，精确。**不用改**。

---

## 二、免疫侧：2 处，一个覆盖不全、一个方向错

### ⑥ 「免疫一级负面」`debuff-immune-1`（`fantasy-packs.ts:881`）

```ts
hooks: { immuneDebuffTier: 1 }
```

走的是 `isImmuneToStatus()` → `immuneDebuffTierOf(...) >= tier`。

**问题**：靠的是 `debuffTier` 字段。第 1 步已经把它换成 `polarity` + `tier`，
但现在 `isImmuneToStatus` **还在读 `debuffTier`**：

```ts
// rules.ts:1883
const tier = STATUS_REGISTRY[key]?.debuffTier;
```

第 1 步搬家时我**两条都留着**（`debuffTier` 标了 `@deprecated` 但没删），
所以现在还能跑。但这意味着：**新加状态如果只写 `tier` 不写 `debuffTier`，
免疫就失效**——这正是当初"灼烧挡不住"的同一个坑。

而且它**不判 `polarity`**：理论上一条 `polarity: 'buff'` 但填了 `tier: 1`
的状态会被"免疫一级负面"挡掉。现在没有这种数据，但迟早会有。

### ⑦ 诸邪辟易 `ignoresDebuff`（`cultivation/skills/rewrite.ts:444`）——覆盖极不全

它只在这三个地方判：

```ts
spell-statuses.ts:60   stunFor()
spell-statuses.ts:104  rootFor()
spell-statuses.ts:212  timedStatusFor()
```

**也就是说它只挡得住走这三个函数的**：麻痹、定身、熔甲（法术给的）。
**挡不住**：
- 中毒、灼烧、减速、诅咒（走 `putStatusOn`）
- 虚弱、无形凝视（黑暗动乱自己写的）
- 所有扩展用 `c.api.putStatus()` 贴的状态

summary 却写着"**免疫减益**（麻痹、定身、熔甲一律挂不上）"——括号里那三个
不是举例，是**它实际的全部覆盖范围**。玩家读到的和实际生效的不是一回事。

---

## 三、设计意图推演（我的理解，待你确认）

从各处的 summary 和 `aiValue` 能反推出原始设计：

| 能力 | 设计意图 | 现在实际 |
|---|---|---|
| 净化 | 清**一层** debuff（先中毒后点燃…的顺序） | 只清 4 条老状态 |
| 大净化 | 清**全部** debuff | 清一切，连增益一起 |
| 救治 | 回血 + 清 debuff | 清一切 |
| 免疫一级负面 | 挡 `polarity=debuff && tier<=1` | 读 `debuffTier`，不判方向 |
| 诸邪辟易 | 挡**所有** debuff | 只挡三个函数来的 |

---

## 四、要修的东西（插入步 4.5）

| # | 位置 | 改法 |
|---|---|---|
| 1 | `rules.ts` 加 `isDebuffStatusOf(id)` | 统一判 `polarity === 'debuff'`，找不到定义返回 false |
| 2 | `rules.ts` 加 `purgeStatuses(unit, layers)` | 按 `order` 顺序清 debuff：`layers=1` 清一条，`Infinity` 清全部 |
| 3 | 小净化 | 改调 `purgeStatuses(t, 1)` |
| 4 | 大净化 | 改调 `purgeStatuses(t, Infinity)` |
| 5 | 救治 | 改调 `purgeStatuses(t, Infinity)` |
| 6 | `isImmuneToStatus` | 改成读 `tier` + 判 `polarity === 'debuff'`；`debuffTier` 彻底退场 |
| 7 | 诸邪辟易 | 把免疫判断收进 `putStatusOn`（引擎唯一入口），删掉那三处手写判断 |
| 8 | 化遁术 / 回轨充能 | **不动**，一条是"化去自己的一切"，一条只删自己 |

第 7 条最关键：现在"能不能贴状态"有三个答案（`putStatusOn` 判等级、
三个手写函数判 `ignoresDebuff`、黑暗动乱自己写）。**收成一处**之后，
以后加任何免疫机制都只改一个函数。

---

## 五、会改变行为的地方（必须人实机验）

| 改动 | 玩家会看到什么 |
|---|---|
| 小净化能清咒缚/迟缓/熔甲/麻痹 | 净化变强了（本该如此） |
| 大净化不再清增益 | 术法加持、护体灵光**保得住**了 |
| 救治不再清增益 | 同上 |
| 诸邪辟易真能挡中毒 | 这个技能变强了 |
| 免疫一级负面改读 `tier` | 数据一样时结果不变（两条都填了）；只填 `tier` 的新状态开始生效 |

这五条都**只增强、不削弱**。但如果某处平衡依赖"净化顺手清掉增益"
（可能性很低），要回头调。
