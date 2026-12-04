# 方案 B 修正版：魔法走 `traits` 沙盒（学黑暗动乱的暗影半径）

> 用户 2026-12-04 23:24 指出：
> 「我说学习黑暗动乱扩展包的做法是因为我记得黑暗动乱扩展包里面把一个扩展包内
> 兵种属性"暗影半径"放进了 traits 扩展沙盒里面，这里也可以学习把魔法攻击、
> 魔法抗性什么的放进来。」
>
> **核实完毕：用户记的完全准确，而且这个模板比我上一条建议（用 `custom`）更对。**
> 本文只写方案，不动代码。

---

## 一、先认错：我上一条建议指的是 `custom`，`traits` 才是对的

我上一条说"用 `UnitTypeDef.custom`"。核实之后发现 **`traits` 才是那个专门为此开的沙盒**，
而且它的注释里**已经写着判据**：

> 判断标准一句话：**一个字段如果只有某一个扩展会填，它就不该在核心类型里开成具名字段**
> ——但"数据长什么样"归兵种，"数据怎么用"归扩展。

`magicAtk` / `magicRes` / `element` / `weak` / `resist` ——**这 5 个字段只有奇想包会填**，
正中这条判据。

### `traits` 和 `custom` 的分工（`types.ts` 里写得很清楚）

| 袋子 | 装什么 | 例子 |
|---|---|---|
| **`UnitTypeDef.traits`** | **兵种**的属性（和血量/攻击放一起） | `'dark-turmoil:erosion': 80` |
| `Unit.custom` | **单个单位实例**的状态（这只中毒了没有） | `devoured: 3`、`lifespan: 120` |
| `Tile.custom` | 格子上的状态 | 灵气浓度 |

**所以兵种属性必须进 `traits`，不能进 `Unit.custom`。** 我上一条说错了。

---

## 二、黑暗动乱那套模板，完整长这样（4 步）

以「暗影半径 / 暗蚀」为例（`dark-turmoil-packs.ts`）：

**① 数值写在兵种的 `traits` 上，键带命名空间**

```ts
{ id: 'shade', traits: { 'dark-turmoil:erosion': 80, 'dark-turmoil:shadow': 8 } }
```

**② 一个读取函数，没有就是 0**

```ts
function erosionOf(u: Unit, state: GameState): number {
  return Number(state.unitTypes[u.type]?.traits?.['dark-turmoil:erosion'] ?? 0);
}
```

**关键**：`?? 0` 在**扩展自己这边**，不在核心。
大部分兵没有这个 trait，就不用逐个写 `0`。

**③ 一个能力把它接到伤害管线**

```ts
const EROSION_ABILITY: AbilityDef = {
  id: 'shadow-erosion',
  valueLabel: (def) => `${Number(def.traits?.['dark-turmoil:erosion'] ?? 0)} 点`,
  hooks: { damage: [{ stage: DAMAGE_STAGE.trueDamage, apply: (c) => { c.damage += erosionOf(...) } }] },
};
```

**④ 那个能力手写进兵的 `abilities`**

```ts
{ id: 'shade', abilities: ['shadow-erosion', ...], traits: { 'dark-turmoil:erosion': 80 } }
```

### 2.1 ★ 这个模板解开了一个结

我之前纠结"22 个兵怎么挂能力"，觉得"自动补能力"很假。
**黑暗动乱的做法是：不自动补，就手写。** 而且这样做是对的——

- **`traits` 管"这个兵有多少"**（数据）
- **`abilities` 管"这个兵会不会用"**（行为）

两件事分开之后，**`abilities` 里那个条目是诚实的**：这个兵确实"有暗蚀这个本事"。
面板写"暗蚀 80 点"（靠 `valueLabel`），规则书也这么写——**不是骗人的**。

我原来以为的"污染"其实不存在，因为**能力是行为、属性是数据**，
黑暗动乱把它们分得很干净。

---

## 三、修正后的方案：魔法学这个模板

### 3.1 数据形状

```ts
// 兵种定义（奇想包）
{
  id: 'mage',
  atk: 0, armor: 2, maxHp: 40,          // 核心认识的
  traits: {
    'fantasy-core:magicAtk': 12,        // ← 魔法攻击
    'fantasy-core:magicRes': 4,         // ← 魔法抗性
    'fantasy-core:element': 'arcane',   // ← 伤害属性
    'fantasy-core:weak':   { fire: 1.5 },   // ← 怕火
    'fantasy-core:resist': { arcane: 0.7 },  // ← 抗奥术
  },
  abilities: ['fantasy-core:magic', ...],
}
```

**为什么用扁平键 `'fantasy-core:magicAtk'` 而不是嵌套 `'fantasy-core:magic': { atk }`**：

- `traits` 的类型是 `Record<string, unknown>`，**扁平键**和现有写法一致
  （`'dark-turmoil:erosion'`、`'cultivation:qiMax'` 都是扁平）
- 嵌套的话，`traits['x:magic']` 返回 `unknown`，用起来更绕
- 但**五个键要写五遍命名空间**，有点啰嗦

→ **两个都行，我倾向扁平**（和现有约定一致）。这一条请用户拍板。

### 3.2 读取函数（扩展侧）

```ts
// fantasy-magic.ts
function magicAtkOfUnit(s: GameState, u: Unit): number {
  const base = Number(s.unitTypes[u.type]?.traits?.['fantasy-core:magicAtk'] ?? 0);
  return base + (u.magicAtkBonus ?? 0);
}
```

### 3.3 能力（扩展侧）

```ts
const FANTASY_MAGIC: AbilityDef = {
  id: 'fantasy-core:magic',
  name: '魔法',
  valueLabel: (def) => `魔攻 ${...} / 魔抗 ${...}`,   // ← 面板和规则书自动印
  hooks: { damage: [{ stage: DAMAGE_STAGE.trueDamage, apply: ... }] },
};
```

**注意 `valueLabel`**：这是黑暗动乱模板里最省事的一环——
**面板和规则书会自动印出"魔攻 12 / 魔抗 4"，不需要我新加什么 `statRows` 钩子。**

> 这比我方案里原来说的"新增 `statRows` 让扩展往面板塞行"简单得多。
> **`valueLabel` 已经存在，我不用发明新机制。**

### 3.4 那 22 个兵怎么办

**手写 `abilities: ['fantasy-core:magic', ...]`**，和黑暗动乱一样。

- 22 处手改，一次性
- 好处：诚实（这个兵确实会法术）
- 代价：以后奇想包加新法师，要记得也写进 `abilities`

**要不要自动补**？我倾向**不自动**：
自动补会让"加了 `traits` 却忘了加 `abilities`"这种错变成无声无息，
而且装配时 `.map()` 一遍 134 个兵，读代码的人看不到"谁有魔法"。

---

## 三点五、★ 原方案漏掉的一大片：`info.ts` 里的元素文案

查 `Element` 的依赖时发现的（`core/info.ts` 约 195~216 行），**原方案完全没算这一块**：

```ts
if (def.magicAtk) lines.push(`魔法攻击 ${def.magicAtk}：这是**第二段伤害**，不吃护甲……`);
if (def.magicRes) lines.push(`魔法抗性 ${def.magicRes}：直接减掉对方魔法段……`);
if (def.element)  lines.push(`攻击属性：${ELEMENT_NAME[def.element]}……`);
if (weakEntries.length)   lines.push(`弱点：${...} ×${v}`);
if (resistEntries.length) lines.push(`抗性：${...} −${v}`);
if (def.ammo)     lines.push(`弹药 ${def.ammo} 发：打完魔法段归零、射程掉到 1，只能贴身砍。`);
```

这是**给玩家看的规则说明**。加上 `panel.ts`（当前属性、`ELEMENT_EFFECT`）
和 `draft-panel.ts`（选卡时显示属性），**一共三处界面要跟着改**。

### 3.5.1 好消息：`valueLabel` 能替掉其中一部分

能力上的 `valueLabel: (def) => ...` 会**自动印到面板和规则书**（黑暗动乱的暗蚀就是这么印的）。
所以：

| 原来在哪印 | 搬完之后 |
|---|---|
| `info.ts` 的"魔法攻击 12：这是第二段伤害……" | 能力 `fantasy-core:magic` 的 `valueLabel` + `summary` |
| `panel.ts` 的"魔法攻击 / 魔抗"那行 | 同上（`valueLabel`） |
| `draft-panel.ts` 显示属性 | 需要单独处理（选卡面板读的是兵种表） |

**但 `info.ts` 那段"不吃护甲、不吃地形"的解释性文字，`valueLabel` 装不下**
（`valueLabel` 是短标签）。可能要挪进能力的 `summary`（那句话会印在规则书上）。

### 3.5.2 顺手发现一条写错的文案

```ts
`抗性：${k}属性伤害 −${v}`   // ← 写成"减法"
```

但抗性实际是**倍率**（0.7 表示打七折），`applyElementMul` 的注释明写着
"抗性必须写 0.7，写成 4 是受四倍伤害"。**这条文案在骗玩家。**

不是这次要修的东西（它和搬家无关），但记在这里，免得又忘。

---

## 四、核心要改什么（比原方案少）

| 原方案（能力+硬字段） | 修正后（traits） |
|---|---|
| 删 5 个硬字段 | 删 5 个硬字段（**一样**） |
| 新增 `statRows` 钩子供面板用 | **不需要**——`valueLabel` 已经有了 |
| 新增 `extraTrueDamage` 钩子 | **不需要**——能力已经能挂 `trueDamage` |
| 22 个兵自动补能力 | 22 个兵手写 `abilities`（**和黑暗动乱一致**） |

**核心只剩一件事要改**：删 `types.ts` 里那 5 个字段 + `Element` 枚举的去留。

### 4.1 但有个真问题：`Element` 枚举还在核心里

`export type Element = 'fire' | 'water' | ...`（`types.ts:121`）。
它出现在：
- `UnitTypeDef.element`（要删）
- `Unit.element`（运行时覆盖，至尊法师用）
- `applyElementMul` 的参数（B-2 要搬到扩展）

**删掉 5 个字段之后，`Element` 还有谁用？** 这个要查清。
如果只剩扩展用，那 `Element` 也该搬走——但它是 `types.ts` 的导出的，
搬走要确认没有别的地方依赖。

**已查清**（2026-12-04 23:30）：

| 谁 import 了那个 `Element` | 用在哪 |
|---|---|
| `src/core/info.ts` | 元素文案（见 3.5） |
| `src/core/skill-hooks.ts` | 只出现在类型签名里（`applyElementMul` 的参数） |
| `src/core/fantasy-magic.ts` | 我刚写的（搬走之后它归奇想包） |

**注意**：`src/ui/` 里那一堆 `Element` 是 **DOM 的 `Element`**，同名但完全无关
（`querySelector<T extends Element>`）。**查依赖时别被它们骗了。**

所以结论：**`Element` 和 `ELEMENT_NAME` 跟着走**，改动面就是 `info.ts` + `skill-hooks.ts`
两处类型签名 + `fantasy-magic.ts`。`types.ts` 里删掉它们。

---

## 五、和原方案的差异汇总（要改的地方）

| 项 | 原方案 | 修正后 |
|---|---|---|
| 数据存哪 | 硬字段 `magicAtk` 等 | **`traits['fantasy-core:magicAtk']`** |
| 让数值生效 | 自动补能力 / 新钩子 | **手写 `abilities`**（学黑暗动乱） |
| 面板显示 | 新增 `statRows` 钩子 | **用现成的 `valueLabel`** |
| 新增扩展钩子 | 4 个 | **0 个** |
| 核心要改 | 删字段 + 加钩子 | **只删字段** |

**修正后这一轮小了非常多。** 而且不用发明任何新机制——全是照抄黑暗动乱。

---

## 六、还剩两个要用户定的

### 6.1 键名：扁平还是嵌套

| 方案 | 写法 | 优点 | 缺点 |
|---|---|---|---|
| **扁平**（我倾向） | `traits: { 'fantasy-core:magicAtk': 12, 'fantasy-core:magicRes': 4, 'fantasy-core:element': 'arcane' }` | 和 `'dark-turmoil:erosion'` 一致 | 五个键写五遍前缀 |
| 嵌套 | `traits: { 'fantasy-core:magic': { atk: 12, res: 4, element: 'arcane' } }` | 一眼看出是一件事 | 和现有写法不一致；取出来是 `unknown`，要多写类型断言 |

### 6.2 那 22 个兵的 `abilities` 手写，还是有别的办法

我倾向手写（见 3.4）。

---

## 七、迁移（存档 v10→v11）

`unitTypes` 进存档，所以老存档要搬：

```
兵种.magicAtk        → traits['fantasy-core:magicAtk']
兵种.magicRes        → traits['fantasy-core:magicRes']
兵种.element         → traits['fantasy-core:element']
兵种.weak / resist   → traits['fantasy-core:weak'] / [':resist']
单位.magicAtkBonus   → traits 不变（这是实例状态，应进 Unit.custom）
单位.magicResBonus   → 同上
单位.element         → Unit.custom['fantasy-core:element']
```

**第 5~7 行要注意**：单位身上的加成是**实例状态**，按 `types.ts` 的约定该进 `Unit.custom`，
不是 `traits`。**这是搬的时候最容易搞混的一处。**

用例必须用**非默认值**（7 / 9）。
