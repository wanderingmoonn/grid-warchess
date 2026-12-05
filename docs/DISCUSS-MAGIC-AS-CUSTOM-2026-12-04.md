# 走错的一版（只查历史）

> ⚠️ **不要在这找进度。** 进度只看 `docs/DESIGN-MAGIC-AS-TRAITS-2026-12-04.md`。
> 这份建议用 `Unit.custom` 存魔法，**是错的**（那是单位实例的袋子，兵种属性该用 `traits`）。
> 保留原因：里面三个版本对比、以及关于版本号的记录有用。

> 用户原话：
> 「先停一下，"那个能力真正生效"是什么意思，魔法相关变成能力了吗，
> 我记得应该是若干种兵种属性，而且兵种属性这一块貌似也能做成核心不认识扩展包的形式，
> 可以学习"黑暗动乱"扩展包的形式，这部分停一下看看，先不改代码。」

**用户是对的，我的方案在这一点上搞错了。** 下面是核实后的事实和改法。

---

## 一、我原方案说的"能力"是什么意思（先澄清，别误会）

我原方案里的"魔法与元素能力"是：

```ts
// 一个挂在兵种 abilities 数组里的 AbilityDef
{ id: 'fantasy-magic', hooks: { damage: [{ stage: trueDamage, apply: ... }] } }
// 然后 22 个兵的 abilities: [..., 'fantasy-magic']
```

**为什么这么设计**：`DAMAGE_STAGE.trueDamage` 只认"能力钩子"——
`AbilityDef.hooks.damage` 是一个兵种挂不挂钩子的唯一途径。
所以要让魔法在 `trueDamage` 阶段生效，**技术上必须走能力**。

**但这确实是个扭曲**：魔法是"这个兵天生会法术"，不是"这个兵有一个技能"。
玩家的直观、数据表的直观、面板的直观，都是**属性**，不是能力。

---

## 二、核实：魔法确实是兵种属性，而且是硬写进核心的

`src/core/types.ts` 的 `UnitTypeDef` 里有 **6 个字段**：

| 字段 | 行 | 含义 |
|---|---|---|
| `magicAtk?: number` | 748 | 魔法攻击 |
| `magicRes?: number` | 755 | 魔法抗性 |
| `element?: Element` | 757 | 伤害属性 |
| `weak?: Partial<Record<Element, number>>` | 759 | 怕什么 |
| `resist?: Partial<Record<Element, number>>` | 766 | 抗什么 |
| （`Element` 八元素枚举本身） | 121 | 火水地风光暗自然奥术 |

另外 `Unit` 上还有 `magicAtkBonus` / `magicResBonus`（1290/1292）、`element`（1138）。

**这就是污染的真实形状**：不是"少了个能力槽"，是**核心的兵种类型定义里直接写着魔法**。

判据：**打开 `types.ts`，随便一个人都该能说清这个字段是给谁的。**
`armor` 是任何兵都可能有的；`magicAtk` 只有奇想包有——这就是区别。

---

## 三、★ 你说的"黑暗动乱那套"确实存在，而且已经在用

### 3.1 `custom` 就是那个开放槽位

`UnitTypeDef.custom?: Record<string, unknown>`（`types.ts:269`）——**核心不解释里面有什么**。

黑暗动乱就是这么干的（`dark-turmoil-packs.ts`）：

```
u.custom?.lifespan      // 仙帝的寿命
c.self.custom?.devoured // 吞了几个
a.custom?.rank / b.custom?.rank  // 境界
```

`naval-packs.ts` 也一样（`portRepairedTurn` / `deckUpkeepTurn`）。

**核心只知道"有个 custom 袋子"，不知道里面装的是什么。**

### 3.2 更关键：奇想包**已经在用 custom 装魔法加成了**

`fantasy-packs.ts:3080` 和 `3129`：

```ts
custom: { fx: { armorUp: 3, magicResUp: 4 } }
custom: { fx: { atkUp: 8, armorUp: 2, magicAtkUp: 8, magicResUp: 2, hpUp: 30 } }
```

**注意这个矛盾**：
- **技能带来的魔法加成**已经走 `custom.fx` 了（C-1 那一轮搬的）
- **兵种的基础魔法**还在硬字段 `magicAtk` / `magicRes` 上

同一个概念，两套存法。**这才是真正该消灭的不一致**——比我原方案说的"搬能力"准确得多。

---

## 四、改法：魔法走 `custom`，不走"能力"

### 4.1 数据长什么样

```ts
// 兵种定义（奇想包里）
{
  id: 'mage',
  atk: 0, armor: 2, maxHp: 40, ...          // 核心认识的
  custom: {
    magic: { atk: 12, res: 4, element: 'arcane' },   // ← 奇想包自己认识的
    fx: { magicAtkUp: 8 },                            // 技能加成（已有写法）
  },
}
```

### 4.2 核心要做的只剩两件事

| 核心做什么 | 怎么做 |
|---|---|
| 不认识的字段**原样带着走** | 已经有了（`custom` 是 `Record<string, unknown>`） |
| **提供一个钩子**让它参与伤害结算 | 复用 `DAMAGE_STAGE.trueDamage` + 现有的扩展钩子机制 |

**核心不需要知道 `custom.magic` 是什么意思**——它只递一个口子出去。

### 4.3 那"能力"呢？——奇想包自己决定怎么挂

关键问题：`DAMAGE_STAGE` 只认 `AbilityDef.hooks.damage`。
如果魔法成了 `custom` 属性，**怎么让它挂到伤害阶段上？**

三条路，下面第五节比较。

---

## 五、三条路（都不动核心类型）

### 路 A：仍然靠能力，但能力是"自动挂"的

奇想包在装配时，**凡是 `custom.magic` 存在的兵，自动补一个 `__fantasy-magic` 能力**。

```ts
units: [...].map(u => hasMagic(u) ? { ...u, abilities: [...(u.abilities ?? []), FANTASY_MAGIC_ABILITY] } : u)
```

- ✅ 不动核心一行
- ✅ 数据上魔法是属性，能力只是"内部接线"
- ⚠️ 但 `abilities` 数组里会多出一个玩家看得见的东西（面板会显示"魔法"这个能力条目）
- ⚠️ 存档里也带着它（存档存的是兵种表）

### 路 B：奇想包注册一个"全扩展"的伤害钩子

如果 `ExpansionHooks` 有一个"每次伤害都跑一遍"的口子，就不用挂到每个兵身上。

**核实结果：现在没有这个口子。** `ExpansionHooks` 只有 `modifyDamage`（跑在减甲**之前**，
位置不对）和 `modifySiegeDamage`。**`trueDamage` 阶段只有能力钩子能进。**

→ **这条路要走，得给 `ExpansionHooks` 加一个新钩子**（比如 `extraTrueDamage`）。
这不是"核心认识魔法"，只是"核心多给一个通用口子"，**方向是对的**。

### 路 C：兵种属性 = 能力 = 同一个东西（合并）

让 `AbilityDef` 支持"能力即属性"，也就是能力可以声明"我改这个兵的某个值"。
**这是大改**，会把能力的语义搞糊，不建议。

---

## 六、我的建议：**路 B**，并且连"能力"这个词也去掉

理由：

1. **路 A 的 `abilities` 是假的**：魔法不是技能，塞进去之后面板、存档、
   规则书都会把它当技能写出来——**等于换了个地方污染**（从 `types.ts` 搬到 `abilities`，
   而玩家看到的"这个兵有 X 个技能"会被污染）。

2. **路 B 只加一个通用口子**：
   ```ts
   // ExpansionHooks 新增（名字中性，不提魔法）
   extraTrueDamage?: (c: { state; attacker; defender; damage; isCounter; distance }) => number;
   ```
   核心仍然不认识魔法，只知道"有些扩展想在最后加一段"。
   **真元（修真）也可以改成走这个**——现在是靠能力挂的，正好一起统一。

3. **数据改成 `custom.magic`**，和 `custom.fx` 一致。

### 6.1 但路 B 有个必须查清的代价

`extraTrueDamage` 是**每个扩展都有**的笼统口子。
奇想包跑这个钩子时，要自己判断"这一下有没有魔法"——
也就是**每次伤害都要跑一遍魔法计算**（哪怕这个兵没魔攻）。

现在的做法（能力只有 22 个兵有）是**按兵筛选**，更省。

**代价估算**：一局打几百下伤害，每下多一次判断（读 `custom.magic` 是不是 undefined），
**开销可以忽略**。但这个得说在前面。

---

## 七、要你先定的事

| # | 问题 | 选项 |
|---|---|---|
| 1 | 魔法放 `custom.magic`，还是留硬字段？ | **我推荐 `custom.magic`**（和你说的"兵种属性做成核心不认识"一致） |
| 2 | 让魔法生效靠**能力**（路 A）还是**扩展钩子**（路 B）？ | **我推荐路 B**（加一个通用口子，真元也能一起统一） |
| 3 | 真元要不要也改成走这个新口子？ | 可以一起，但会让这一步变大。**我倾向先只做魔法，真元单独一步** |
| 4 | `custom.magic` 的形状：`{ atk, res, element, weak, resist }` 一坨，还是拆成 `custom.magicAtk` 这种平铺？ | **一坨**（`custom.magic.*`），一眼能看出是同一件事 |

---

## 七点五、两条必须先想清楚的副作用

### 7.5.1 兵种表是**存进存档的**，所以 `custom.magic` 会跟着走

`GameState.unitTypes` 是一份完整快照（存档自包含，发给别人也能接着玩）。
所以：

- ✅ **好处**：读档不需要重新装配兵种表，`custom.magic` 天然在
- ⚠️ **代价**：老存档里的兵种表**没有** `custom.magic`（它们是硬字段 `magicAtk`），
  **必须加一级迁移**把 `magicAtk` → `custom.magic.atk`

这又是一次存档形状变化 → **v10 → v11**（和方案里已经规划的 v11 是同一级）。

### 7.5.2 迁移要扫三处（C-1 的教训）

1. 兵种 `skills` / 兵种 `custom.fx`（技能加成，已经在 custom 里了，不用动）
2. **兵种自己的 `magicAtk` / `magicRes` / `element` / `weak` / `resist`** → 搬进 `custom.magic`
3. **单位身上的 `magicAtkBonus` / `magicResBonus` / `element`**（运行时覆盖）

**第 3 处最容易漏**：单位身上的 `magicAtkBonus` 是"圣剑觉醒叠上去的"，
它不在兵种表里，在单位实例上。C-1 就差点漏掉第三处。

**用例必须用非默认值**（7 / 9），默认值 0 抓不住"没搬"。

### 7.5.3 一个额外的好处（顺带解决了 C-1 的遗留）

C-1 把技能加成搬进了 `custom.fx.magicAtkUp`，但**兵种基础还是 `magicAtk`**。
搬完之后两者都在 `custom` 下：

```ts
custom: {
  magic: { atk: 12, res: 4, element: 'arcane' },  // 兵种基础
  fx:    { magicAtkUp: 8 },                        // 技能加成
}
```

**同一个概念终于只有一种存法。**

---

## 八、这次修正对已有进度的影响

| 已完成 | 受影响吗 |
|---|---|
| B-0 尺子 | **不受影响**（它量的是数，不关心魔法存在哪） |
| B-1 `fantasy-magic.ts` | **大部分能用**：里面的算法不动，只是"怎么拿到 magicAtk"改成读 `custom` |
| 方案 B-2 及之后 | **要改**：原来说"挂到 22 个兵的 abilities"，改成"走新的扩展钩子" |

**代价很小，而且改对了方向。** 幸好停在这里——B-2 做完再改就得返工一大片。
