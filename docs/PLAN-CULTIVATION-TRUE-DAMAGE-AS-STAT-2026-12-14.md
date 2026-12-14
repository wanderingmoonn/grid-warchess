# 真元改回属性 —— 方案（2026-12-14）

> 用户 2026-12-14 三条追加：
> 1. **「AI 先不管，现在的 ai 很呆，有没有这点数值都不影响被人类轻松胜利的结果。」**
>    → 第八节的 AI 估值那条**整条作废**，不动 `unit-value.ts`。
> 2. **「非修士不用管，traits 这个扩展沙盒就是给扩展包用的，没有这个属性的单位就不要写。」**
>    → 只给 6 个修士兵种写 `traits`，其余兵种一行不加。
> 3. **「我还不知道 extraTrueDamage、allyTrueDamagePct 这些在注释里面是什么作用，
>    看字面意思就是'真实伤害'相关，和修真的真元也没有关系啊」**
>    → **这条问得对，而且查出来的答案是反的：两处注释里都点名了"真元"。**
>    见下方「零、先回答你的疑问」。

---

## 零、先回答你的疑问：这两个名字确实是"为真元造的"

你的直觉没错——字面上看像通用的"真实伤害"，和修真没关系。**但查注释原文，
两处都直接点名"真元"，而且都是当年为了让真元不走能力才加的。**

### 0.1 `extraTrueDamage`：注释里写着"给修真真元用的"

`expansions.ts:137~161`，`TrueDamageAddCtx` 的原始说明：

> 「伤害管线最后有一个「真实伤害」阶段，但那个阶段**只认能力钩子**
> （`AbilityDef.hooks.damage`）。于是像**修真真元**、黑暗动乱暗蚀这种
> 「某个兵天生带的、非技能性质的」额外伤害，**只能被迫做成一条能力**——
> 结果是**规则书里数值印一列、能力又印一条，自定义兵种时还多看到一个能力**。
>
> 这个钩子给它们一条**不走能力的路**：扩展直接判断「这一下要不要加」，
> 兵种的 `abilities` 里干干净净。」

**这段话描述的正是你这次要解决的问题，而且它就是为解决这个问题加的。**
"真元"被写在了第一句。

再看 `ExpansionHooks.extraTrueDamage` 自己的定义（`expansions.ts:495`）：

> 「纯函数：**在伤害最后再追加一段**（返回新的整段伤害）。
> 给「**某个兵天生带的额外伤害**」用，**不用做成能力**——见 `TrueDamageAddCtx`
> 的注释，那里写了为什么需要它、跑在哪一步。」

**"某个兵天生带的额外伤害，不用做成能力"**——这就是真元的定义。

### 0.2 为什么叫 "TrueDamage" 而不叫 "额外伤害"

因为它的**执行位置**在伤害管线的「真实伤害层」（`DAMAGE_STAGE.trueDamage`）。
名字说的是"跑在哪"，不是"给谁用"。

`TrueDamageAddCtx` 注释里特意澄清过这件事：

> 「**不是另一个阶段。** 这一层只有一个概念：「无视防御的那一段」。
> 2026-12-05 之前它是独立的一段（跑在 1000 之后），结果是
> 「魔法到底算不算真伤」要靠人记，连续改错两次才合并。」

**所以这个钩子 = "在真实伤害层追加一段，但不占能力槽"。**
名字里的 TrueDamage 是位置，不是语义。

### 0.3 `allyTrueDamagePct`：标签直接就叫「真元加成」

这个更直白。三处原文：

**① 光环标签表**（`auras.ts:121`）：
```ts
const ATTR_LABELS = {
  ...
  allyTrueDamagePct: '真元加成',   // ← 面板上显示的字就是"真元加成"
```

**② 光环字段定义**（`ability-hooks.ts:768`）：
> 「友军**真元百分比**加成（0.1 = +10%）。
> **真元（真实伤害）只有修士有**，所以这条实际上只对修士生效。」

**③ 查询函数**（`auras.ts:359`）：
```ts
/** 罩在 unit 身上的**友军真元百分比**加成：取最强的一条，不叠乘。 */
export function allyTrueDamagePctOf(...)
```

**三处注释、一处标签，全部写着"真元"。** 它不是通用设施，它是真元的配套设施。

### 0.4 实测：整条链只有一个用户

| 位置 | 内容 |
|---|---|
| `auras.ts:121` | 标签 `'真元加成'` |
| `auras.ts:360` | `allyTrueDamagePctOf()` 查询函数 |
| `artifact-auras.ts:69` | **唯一的产出方**（赤炎珠·真火） |
| `rules.ts:3803` | **唯一的消费方**（每击填 `trueDamagePct`） |
| `ability-hooks.ts:776` | 唯一的中转字段 |

**一个扩展、一件法器（赤炎珠），占着核心五处设施。** 和当年 `magicAtk` 的形状完全一样。

### 0.5 顺带发现：一处过期注释

`stats.ts:127` 写着：

> 「要算"这一下实际打多少真元"，用 `effectiveTrueDamage(s, u)`。」

**但 `effectiveTrueDamage` 这个函数不存在**（实测 `grep` 零命中）。
实际存在的是 `trueDamageOf` / `trueDamageWithMods`。
注释指向了一个早就改名或删掉的函数——**清理时要一并修掉**。

---

## 一、结论：方向确认，两个名字不构成反对意见

`extraTrueDamage` 和 `allyTrueDamagePct` **都不是"通用真实伤害设施"**，
它们是**当年为解决"真元只能做成能力"而专门加的**。

所以"把真元改回属性"要做的，正是**用属性那套（traits + 属性钩子）替换掉这两个专用设施**。
这不是冲突，这是同一件事的两面。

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

**Q3. ~~`traits` 里要不要给非修士写 0？~~ → 已定：不写。**

用户 2026-12-14：「traits 这个扩展沙盒就是给扩展包用的，没有这个属性的单位就不要写。」
→ 只给 6 个修士兵种写，其余兵种一行不加。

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
   AI 估值：**不动**（见下方说明）
```

**AI 估值：按用户 2026-12-14 的决定，不动。**

> 「AI 先不管，现在的 ai 很呆，有没有这点数值都不影响被人类轻松胜利的结果。」

所以 `aiValue: { bonus: 0.1 }` 跟着能力一起消失就行，
**不补 `unit-value.ts`、不加 `modifyUnitValue` 钩子**。
修士在 AI 眼里会便宜 10%——这个后果已知、可接受。

（如果以后 AI 变强了要补，记在这里：`unit-value.ts:99` 是靠
`allAbilities()` 读 `aiValue.bonus` 的，届时加一个
`Expansion.modifyUnitValue` 即可，形状照 `modifyArmor`。）


