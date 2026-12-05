# 奇想扩展包（Fantasy Pack）—— 目录说明

> 2026-12-05 从 `src/core/` 根目录收进来。以前这 5 个文件散在核心里，
> 找文件要在几十个 `.ts` 里翻，用户原话是"我现在找文件都不好找"。
>
> 修真（`cultivation/`）、太空（`space/`）、黑暗动乱都有独立文件夹，奇想是最后一个没归位的。

## 1. 这 5 个文件各管什么

| 文件 | 职责 | 一句话 |
|---|---|---|
| `packs.ts` | **兵种 + 能力的数据表**（142KB，最大） | 84 个奇想兵、100 多条能力都在这。**只有数据，逻辑都在别处** |
| `skills.ts` | **技能数值包**（`custom.fx`） | 读"这个技能在这条兵身上加多少"，面板和规则书走同一个口子 |
| `hit.ts` | **命中后的属性效果** | 火点燃、水霜缚、暗自伤这类"打到人才发生的事" |
| `ai.ts` | **AI 采购配合** | 「国王 + 精英骑兵」这种 A+B 组合，让 AI 知道该一起买 |
| `magic.ts` | **魔法/元素/护壁的伤害计算** | 从核心搬过来的那一段（方案 B）。**目前只算不发**，见下面第 3 节 |

## 2. 不在这个文件夹里的（容易找错）

| 你以为在这 | 实际在哪 | 为什么 |
|---|---|---|
| `magic-fields.ts` | `src/core/magic-fields.ts` | **它是核心的**。核心 AI、`unit-value`、`rules.ts`、规则书都在调它，放奇想文件夹里会形成反向依赖 |
| 兵种表的类型 `UnitTypeDef` | `src/core/types.ts` | 核心类型 |
| 规则书里的魔法列 | `scripts/build-manual.ts` | 构建脚本，不在运行时 |

## 3. 魔法现在的位置（2026-12-05 状态）

**数值**已经从 `UnitTypeDef.magicAtk` 这类硬字段**搬进 `traits`**：

```ts
traits: {
  'fantasy-core:magicAtk': 18,
  'fantasy-core:element': 'arcane',
  'fantasy-core:weak': { water: 2 },
}
```

**读取一律走 `src/core/magic-fields.ts`**（`magicAtkOfDef` 等），不要直接读 `traits`，
也不要再读 `def.magicAtk`（那个字段已标 `@deprecated`，只为老存档留着）。

**结算还没搬**——魔法段/元素倍率/护壁还在核心 `rules.ts` 里跑。
`magic.ts` 里已经写好了一份等价实现，但**没有被任何钩子接上**，所以不影响游戏。
等下一步（2-2）切换。

> 进度只看 `docs/DESIGN-MAGIC-AS-TRAITS-2026-12-04.md`。

## 4. 依赖方向（红线）

```
packs.ts ──→ skills.ts / hit.ts / magic.ts
   ↑            （都只向 core 根目录取东西，不互相绕圈）
hit.ts ──→ packs.ts   ← 唯一的包内反向引用（读兵种常量的类型）
```

**新增文件时的规矩**：

- 想引用核心的：`from '../xxx.ts'`（上一级）
- 想引用本包的：`from './xxx.ts'`
- **不要**从 `src/core/` 根目录反过来 import 本文件夹之外的深层东西——
  那些应该已经在 `packs.ts` 里导出了

## 5. 数值在哪改

| 想改什么 | 改哪 |
|---|---|
| 某个兵的魔攻/魔抗/属性 | `packs.ts` 里该兵的 `traits['fantasy-core:xxx']` |
| 兵的攻/甲/血/射程 | `packs.ts` 里该兵的正常字段 |
| 技能加多少 | `skills.ts`（`custom.fx` 那一套） |
| 元素克制的倍率 | `packs.ts` 的 `traits['fantasy-core:weak' / ':resist']` |

**改完必须跑**：

```
npm run probe:magic-ruler -- --diff     # 伤害数变了没有
npm run test:rules                      # 规则有没有坏
npm run manual                          # 规则书有没有跟着变（该变就得变）
```
