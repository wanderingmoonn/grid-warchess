# 真元改回属性 —— 方案（2026-12-14，**待确认，未开工**）

> 用户 2026-12-14：「因为境界提升都是增加属性，真元其实也是属性之一，
> 只不过每个修士类这个属性的基础数值是 0，以前没有扩展沙盒所以做成了能力，
> 现在有了，就要改回设计初衷。」
>
> 前置：`INVESTIGATE-CULTIVATION-TRUE-DAMAGE-2026-12-14.md`（现状）
> `INVESTIGATE-TRAITS-VS-DAMAGE-HOOK-2026-12-14.md`（沙盒 vs 钩子的分工）

---

## 一、用户定的方向 = 每个属性都有的那个三段式

这句话把设计意图说透了。看攻击是怎么做的：

```
① 兵种基础值        UnitTypeDef.atk        （每个兵都要写，修士类写 0）
② 境界修正          modifyStatAtk 钩子      （atk + atkModifier(unit)）
③ 运行时外挂加成    allyAtkPctOf 光环       （面板另起一行写）
```

**真元要走一模一样的路，只是现在它只有 ② 和 ③，缺 ①。**

| | 攻击 | 护甲 | **真元（现状）** |
|---|---|---|---|
| ① 兵种基础值 | ✅ `atk: 13` | ✅ `armor: 2` | ❌ **没有**（藏在能力里） |
| ② 境界修正 | ✅ `modifyStatAtk` | ✅ `modifyArmor` | ⚠️ 有，但在能力内部 |
| ③ 光环 | ✅ `allyAtkPctOf` | ✅ `allyArmorPctOf` | ⚠️ 有，但靠核心注入 `trueDamagePct` |
| 面板 | ✅ 一行 | ✅ 一行 | ✅ 一行（从 stats 读） |
| 规则书 | ✅ 一列 | ✅ 一列 | ⚠️ 一列 + 能力一条（重复） |

**所以"改回设计初衷"要做三件事：补 ①、把 ② 搬到属性钩子、把 ③ 从核心字段里拿回来。**

---

## 二、① 兵种基础值：进 `traits` 沙盒，不是加具名字段

按 `types.ts:932` 的规矩：

> **用 `traits`**（属性写在兵种上）：这个数值**每个兵种都可能有**
> （哪怕现在只有一个扩展在用）；它和兵种的其他定义放一起更好读。

真元完全符合：**每个兵种都可能有**（非修士是 0）。

```ts
// 修士的兵种定义
traits: { 'cultivation:trueDamage': 0 }
```

**为什么写 0 而不是省略**：用户原话——「每个修士类这个属性的**基础数值是 0**」。
写出来比"省略然后靠缺省 0"更符合"这是它的一项属性"。

**不写具名字段 `UnitTypeDef.trueDamage` 的理由**：那正是奇想包当年清掉的污染
（`types.ts:760` 那段注释）。走沙盒，核心不需要认识"真元"这个词。

**修真要用 `Expansion.unitStats` 声明这个键**：

```ts
unitStats: {
  keys: ['trueDamage'],
  get: (def, key) => def.traits?.[`cultivation:${key}`],
}
```

这是修真**第一次**用 `unitStats`（实测现在一处都没用）。

---

## 三、② 境界修正：新增 `modifyTrueDamage` 属性钩子

核心**现在没有**这个钩子（实测 `grep modifyTrueDamage` 零命中）。
形状照抄 `modifyArmor`：

```ts
/**
 * 纯函数：修正真元（真实伤害）。
 *
 * 和 `modifyArmor` / `modifyStatAtk` 并列——真元是一项**属性**，
 * 不是"一条能力"。
 * `base` 是兵种定义里的基础值（修士类写 0）。
 */
modifyTrueDamage?: (c: { state: GameState; unit: Unit; trueDamage: number }) => number;
```

修真包：

```ts
modifyTrueDamage: ({ state, unit, trueDamage }) => {
  if (!isCultivatorUnit(state, unit)) return trueDamage;
  return trueDamage + trueDamageModifier(unit);   // ← 就是现在的 trueDamageOf
},
```

**`trueDamageOf` 不用改**，它已经是"只看境界与流派"的裸值。
这里只是把它从"能力内部调用"变成"属性钩子调用"。

---

## 四、③ 光环：从核心字段搬回扩展

### 4.1 现在的样子（这是污染点）

```ts
// ability-hooks.ts:338 —— 核心为真元专开的字段
trueDamagePct?: number;

// rules.ts:3803 —— 每一击都填
trueDamagePct: allyTrueDamagePctOf(s, attacker)?.value ?? 0,
```

**核心为了"让赤炎珠光环能加到真元上"，在通用 `HookCtx` 里开了一个只有修真会读的字段。**

### 4.2 搬走之后

修真在伤害结算里**自己查**：

```ts
// 在伤害阶段（见第五节），不再依赖 c.trueDamagePct
const pct = allyTrueDamagePctOf(state, attacker)?.value ?? 0;
const final = trueDamageWithMods(baseTrueDamage, pct);
```

**注意**：`allyTrueDamagePctOf` 在 `core/auras.ts` 里——那是**核心的光环表**。
它是不是也该搬走？见第七节 Q2。

### 4.3 然后删掉

- `HookCtx.trueDamagePct` 字段；
- `rules.ts:3803` 那一行填充；
- `allyTrueDamagePctOf` 的调用点（如果它只有这一个调用方）。

---

## 五、★ 关键选择：结算走 `extraTrueDamage` 还是能力钩子？

真元是"无视护甲的那一段"。核心的真伤层有两个入口（`rules.ts:3988`）：

```
① 能力钩子（DAMAGE_STAGE.trueDamage）—— 真元现在走这条
② 扩展钩子（extraTrueDamage）—— 魔法走这条
```

**改回属性之后走哪条？**

| | 走 ① 能力钩子 | 走 ② extraTrueDamage |
|---|---|---|
| 需要"能力"吗 | **需要**——必须挂在某个能力上才能跑 | 不需要 |
| 能力清单 | 多一条（用户要去掉的就是这个） | 干净 |
| 和奇想同构 | ❌ | ✅ |
| 伤害管线 | 同一层 | 同一层 |

**结论：必须走 ②。** 因为走 ① 的前提就是"有这么一个能力"，
而用户要的正是"不是能力"。**"属性 + 能力钩子"这个组合是自相矛盾的。**

所以：修真注册 `extraTrueDamage`，在里面算
`(兵种基础值 + 境界修正) × 光环倍率`。

**等等——那 `modifyTrueDamage` 钩子还有什么用？**

这是本方案唯一一个需要想清楚的地方，见下一节。

---

## 六、⚠️ `modifyTrueDamage` 钩子和 `extraTrueDamage` 的关系

两者都能改真元，区别是：

| | `modifyTrueDamage` | `extraTrueDamage` |
|---|---|---|
| 输入 | `(state, unit, trueDamage)` | `(state, attacker, defender, damage, ...)` |
| 能看到对手吗 | ❌ | ✅ `defender` |
| 能看到"这一下是不是反击/溅射"吗 | ❌ | ✅ |
| 语义 | **这个兵的真元是多少** | **这一下多打多少** |

**照 `modifyArmor` 的定位**：`modifyArmor` 也是 `(state, defender, armor)`，
**看不到攻击者**。因为"护甲是多少"是守方自己的事。

**真元同理**：`trueDamageOf(unit)` 只看境界和流派，**不需要知道对手**。
所以 `modifyTrueDamage` 的语义是对的、也够用。

**那 `extraTrueDamage` 里干什么？**

```
extraTrueDamage: (c) => c.damage + 真元这一段的最终值
```

其中"最终值" = `modifyTrueDamage` 的结果 × 光环。

**但问题来了**：`modifyTrueDamage` 是给**所有扩展**的属性钩子（像 `modifyArmor`），
而 `extraTrueDamage` 是**一个扩展只能注册一个**。

**如果修真两处都注册，谁调 `modifyTrueDamage`？**

有三个选项：

### 选项 A：核心调 `modifyTrueDamage`，结果塞进 `extraTrueDamage` 的 ctx

太绕。而且等于核心又认识"真元"这个词了。

### 选项 B：修真只注册 `extraTrueDamage`，在里面自己调 `modifyTrueDamage`

```ts
extraTrueDamage: (c) => {
  // 自己走一遍属性钩子
  const base = baseTrueDamageOf(c.attacker);           // traits 沙盒里那个 0
  const withRank = applyTrueDamageModifiers(c.state, c.attacker, base);  // 调所有扩展的钩子
  const withAura = trueDamageWithMods(withRank, pct);   // 光环
  return c.damage + withAura;
}
```

- ✅ 核心不认识真元
- ✅ `modifyTrueDamage` 对**别的扩展**也开放（虽然目前只有修真用）
- ⚠️ 需要 `applyTrueDamageModifiers` 这个工具（类似 `armorOf` 那种聚合器）

### 选项 C：**不加 `modifyTrueDamage`，修真只用一个 `extraTrueDamage`**

最简单。真元的"境界修正"就在 `extraTrueDamage` 里算，
反正只有修真会改真元，没有第二个扩展要插手。

- ✅ 最少的代码
- ✅ 和魔法完全同构
- ❌ 少了"属性钩子"这个对称性（攻击/护甲都有，真元没有）

**我倾向 C，理由是：现在只有修真一家用。等真有第二个扩展要做真元，再加钩子也不迟
——那时才叫"需要抽象"，现在加只是提前设计。**

**但这个要用户定**，因为它牵涉"真元是不是要和攻击/护甲一样对待"的哲学问题。

---

## 七、要用户确认的

**Q1. 真元的结算走 `extraTrueDamage`（方案 C），还是也要一个 `modifyTrueDamage` 属性钩子（方案 B）？**

- C：最少代码、和奇想同构，但真元没有"属性钩子"这一层
- B：和攻击/护甲完全对称，多一个聚合器

**Q2. `allyTrueDamagePctOf` 和它背后的 `allyAtkPctOf` 这些怎么办？**

`auras.ts` 里有一整套"友军 XX% 加成"：
`allyAtkPct` / `allyArmorPct` / **`allyTrueDamagePct`**。

- 攻击/护甲的留在核心（核心认识这两个属性）；
- **`allyTrueDamagePct` 是核心为真元加的**——实测**只有修真一家在用**：

   ```
   src/core/auras.ts:121         '真元加成'          ← 核心的标签表
   src/core/auras.ts:360         allyTrueDamagePctOf  ← 核心的查询函数
   src/core/cultivation/abilities/artifact-auras.ts:69  ← 唯一的产出方（赤炎珠真火）
   src/core/rules.ts:3803        唯一的消费方
   src/core/ability-hooks.ts:776 唯一的中转字段
   ```

   **整条链只有一个扩展在用**，和 `magicAtk` 当年一模一样。
   按同一逻辑，它该搬进修真。

**如果 Q1 选 C（真元不是核心属性），那 `allyTrueDamagePct` 也该搬走**，
否则核心还是留着一块"专门给真元用的光环类型"。

**Q3. `traits` 里要不要给非修士写 0？**

用户说"每个修士类这个属性的基础数值是 0"。非修士（民兵、骑兵）呢？
- 不写 → `rawUnitStat` 返回 `undefined` → 按 0 处理（现状）
- 也写 0 → 兵种表里多 300 行噪音

建议**只在修士上写**，靠"没有就当 0"的缺省。

---

## 八、按方案 C 的分步（等确认后开工）

```
① 立尺子
   现有真元的基线：0~9 级 × 普攻 / 溅射 / 攻城 / 反击 / 赤炎珠光环
   验收：逐字节一致

② 加 traits 基础值
   6 个修士兵种写 traits: { 'cultivation:trueDamage': 0 }
   修真注册 unitStats.keys = ['trueDamage']

③ 写 extraTrueDamage（只算不发，先对拍）
   算 = (traits 基础值 + 境界修正) × 光环

④ 切换 + 删能力
   让 extraTrueDamage 生效
   删 qi-true-damage.ts、删 6 处 abilities 声明
   删 HookCtx.trueDamagePct、删 rules.ts:3803 的填充
   验收：尺子差异 0

⑤ 收尾
   规则书：能力章节删「真元」，各境界表保留真元那一列
   面板：真元那一行改从新路径读
   AI 估值：原来靠 aiValue: {bonus: 0.1}，现在要在 unit-value 里按属性估
```

**第 ⑤ 步的 AI 估值要特别说一句（这条最容易漏）**：

`unit-value.ts:99` 的机制是——

```ts
for (const { id, aiValue } of allAbilities()) {
  if (!aiValue) continue;
  ABILITY_VALUE[id] = aiValue.bonus;     // ← 真元的 0.1 就是从这来的
}
```

真元的 `aiValue: { bonus: 0.1 }` 一旦不再是能力，**AI 就完全看不见它了**
（`allAbilities()` 里没这条了）。后果：修士的估值掉 10%，
AI 会觉得"修士变弱了"——而实际数值一点没变。

**这是"改回属性"必须一起处理的一件事**，否则会静默地改变 AI 行为。
**但这里有个缺口**：`expansions.ts` 里**没有** AI 估值的扩展钩子
（实测 `grep modifyUnitValue` 零命中）。也就是说扩展**没法**告诉 AI
"我这个兵还有额外价值"。

三条出路：

| 出路 | 做法 | 代价 |
|---|---|---|
| **A. 核心读真元属性** | `unit-value.ts` 加一句"真元每点折多少价值" | ❌ 核心又认识"真元"了，和方向相悖 |
| **B. 加一个估值钩子** | `Expansion.modifyUnitValue` | ✅ 干净，但要改核心 |
| **C. 修真自己写死** | 修真没法影响 `ABILITIES_VALUE` | ❌ 做不到 |

**这条要单独拍板**——它是"真元不再是能力"这个改动的**必然连带项**，
不是可选项。（不处理的话，AI 会静默地把修士估低 10%，而这种变化
在测试里查不出来，只会表现为"AI 突然不太爱造修士了"。）

**建议 B**：加 `Expansion.modifyUnitValue`，修真按 `trueDamageForRank` 补价值。
这个口子和 `modifyArmor` 是同一类东西（"扩展说一个兵多值钱"），
不是新发明。
