# 「收容」扩展包 —— 目录说明

> 2026-12-17 从单文件 `containment-packs.ts`（651 行）拆成文件夹。
> 参照 `cultivation/`（修真）、`fantasy/`（奇想）、`seasons/`、`space/` 的组织方式。
>
> **大原则**：一个收容物一个文件夹（`statue/`）；包内**共用**的放 `common/`；
> `index.ts` 是装配车间（不含业务逻辑）；根部的 `containment-packs.ts` 只是薄壳。

## 1. 目录与职责

| 路径 | 职责 | 备注 |
|---|---|---|
| `../containment-packs.ts` | **根入口薄壳**：re-export `CONTAINMENT` 和旧常量 | 只有两行 export，**不加逻辑**。`expansions.ts` / 测试只认它 |
| `index.ts` | **装配车间**：把各收容物的 `*_MODULE` 拼成 `CONTAINMENT`（`Expansion` 对象）；`CONTAINMENT_MODULES` 是收容物模块的唯一清单，`assembleContainment()` 负责拼装 | 加一只收容物 = 在 `CONTAINMENT_MODULES` 里加一项 |
| `proving-terrain.ts` / `proving-rule.ts` | **验收用测试内容**：`silt-probe` 验收地形、`probe-rule` 验收子条目 | 只验证「扩展包能带地形/子条目」链路，**不是真内容**（R1/R2 验收物）；R4 F 步清理 |
| `constants.ts` | 包 id、占位状态、跨收容物共用的 custom 键（`containment:uncontrolled`） | 纯常量 + `registerStatus` |
| `common/` | **包内共用**（不属于某一个收容物） | 见下 |
| `common/abilities/` | 包内**共用能力**（目前只有「超感知」） | 多数收容物能力不共用，只有少数（超感知）放这。新收容物独有（凝视、粉末雨）不放这 |
| `common/uncontrolled.ts` | 单位级「不受控制」标记（`markUnitUncontrolled`） | 粉末雨 P5 用；以后别的收容物也可能用 |
| `common/marks.ts` | 留痕通用小工具：`tileKey`、`nearestStandable` | 纯函数 |
| `statue/` | 第一只收容物「雕像」：**一物一文件夹** | 见下 |
| `statue/data.ts` | 兵种数据 `STATUE_DEF` + id 常量（`STATUE` / `STATUE_GAZE` / `STATUE_DUST_ABILITY`） | 数值唯一来源 |
| `statue/gaze.ts` | 「凝视」判定 `statueIsWatched` | 规则层和 AI 共用 |
| `statue/abilities.ts` | 雕像专属能力定义（凝视 / 粉末雨） | 「超感知」在 `common/abilities/` |
| `statue/dust.ts` | 粉末雨：留痕定义 + 回合结算 `settleStatueDust` + 铺粉 `scatterStatueDust` | 最大一块，单独文件 |
| `statue/ai.ts` | 雕像单兵 AI `STATUE_AI` + `statueTargets` + `reachableSpots` | |
| `statue/index.ts` | 雕像总出口：汇总 `STATUE_MODULE`（units/abilities/unitAi/marks/hooks）+ `STATUE_HOOKS` | 第二只收容物照这个形状建 |

## 2. 依赖方向（红线）

```
constants.ts
   ↑
common/abilities/super-sense.ts ← common/uncontrolled.ts ← common/marks.ts
   ↑
statue/data.ts
   ↑
statue/gaze.ts   statue/dust.ts   statue/abilities.ts   statue/ai.ts
   ↑                ↑                    ↑                 ↑
   └───────────────┴────────────────────┴─────────────────┘
                         statue/index.ts
                              ↑
                       containment/index.ts
                              ↑
                     ../containment-packs.ts（薄壳）
```

- **箭头只能向上指，底层永远不 import 上层**（和修真 README 同一条）。
- **包内文件不许 import `rules.ts` / `unit-ai.ts`**（会成环）——需要的东西走
  `hooks` 的 `api`（`hurtPhysical` / `spawn` / `pushLog` / `canStandAt`）或
  `Expansion.unitAi` 表注册（`statue/ai.ts` 被 `statue/index.ts` 放进 `unitAi`，
  不是在别处 `registerUnitAiProfile`）。
- `statue/ai.ts` 可以 import `statue/data.ts`（要 `STATUE`），**不** import
  `statue/dust.ts`（AI 不认识粉末，粉末是回收钩子管的事）。
- 读规则层的纯查询（`boardIdOf`、`sameTeam`、`distBetweenUnits`、
  `terrainBlocksSight`、`addMark`/`marksOf`/`removeMark`）可以 import——
  它们不会反向依赖本文件夹。

## 3. 不在这里的东西（容易找错）

| 你以为在这 | 实际在哪 | 为什么 |
|---|---|---|
| 「超感知」能力 | `common/abilities/super-sense.ts` | 包内共用（别的收容物也可能用） |
| 单位级 `uncontrolled` 的**判定** | 核心 `rules.ts` 的 `isUnitUncontrolled` | 规则层要读它（命令拦截、自动执行） |
| 收容目标（关卡 goal） | 核心 `level.ts`（还没做） | 关卡系统，不归扩展包 |
| `manualNotes` 的渲染 | `scripts/build-manual.ts` | 构建脚本 |
| 远征/肉鸽的"关掉这个包" | `src/core/roguelike/packs.ts` + `src/roguelike/packs.ts` | 两道控制台护栏 |

## 4. 加一只新收容物（步骤）

1. 新建 `containment/<名字>/`（照 `statue/` 的形状：`data.ts` / `abilities.ts` / `ai.ts` / `index.ts`，需要留痕再加 `dust.ts` 之类的文件）；
2. 它独有的能力放它自己的 `abilities.ts`；**共用**的都放 `common/abilities/`（先想清楚，多数不共用）；
3. `containment/index.ts` 里 `import { X_MODULE } from './<名字>/index.ts'`，把 `X_MODULE` 加进 `CONTAINMENT_MODULES` 清单（`units / abilities / unitAi / marks / terrainDefs / items` 由 `assembleContainment` 统一拼；`hooks` 由 `mergeHooks` 拼，钩子内部按 `unit.type` 判断，互不干扰）；
4. `manualNotes` 里补一句它的规则；
5. 测试加到 `scripts/tests/packs/containment.test.ts`（新加 `runXxx()` 段）。

### 4.1 没有兵种的收容物（2026-12-21 R4 / A 步）

一只收容物**可以没有兵种**（`ContainmentModule` 每个零件都可省略）：

| 收容物是什么 | 模块里写什么 | `CONTAINMENT` 怎么收 |
|---|---|---|
| **地形** | 只写 `terrainDefs`（`TerrainDef.id` 全局唯一，`owner: 'containment'`） | `CONTAINMENT_MODULES` → `terrainDefs` |
| **物品** | 只写 `items`（`ItemDef.owner: 'containment'`） | `CONTAINMENT_MODULES` → `items` |
| **能力** | 写 `abilities` + `hooks`（挂给谁由能力/收容物自己决定，挂上去用 `Unit.extraAbilities`） | `CONTAINMENT_MODULES` → `abilities`，钩子进 `mergeHooks` 并显式串接到 `CONTAINMENT.hooks`（`onTurnStart` 等已有显式串联，新钩子照做） |
| **世界规则** | **不走模块**——写成 `CONTAINMENT.subRules` 里的一条子条目（见 `proving-rule.ts` 的形状） | `subRules` |

- **收容物单位的独立席位**：兵种自己在 `UnitTypeDef.seat` 里声明（`seat: {}` = `@<兵种 id>` 开席；`seat: { key, name }` 指定同席/席位名）。`onUnitSpawned` 只读这个字段，**不再有**手写的兵种名单。
- 规则书里新收容物的说明写在 `containment/index.ts` 的 `manualNotes`（`## 标题` + 行尾 `<!-- unlock: 关卡id -->`）；词条锁写 `manual-unlocks.ts`。

## 5. 拆完后的验收（2026-12-17）

- `npx tsc --noEmit` 过；`npm run test:rules` 1410；`npm run test:ui` 479；`lint:boards` 12/12；
  收容包测试 30 项**一条不改**全绿；`npm run manual` 后 `public/` 无 diff。
