# 无双模式（musou）：怎么写一关

> 代码位置：`src/core/musou/`（`chains.ts` 边表 / `rules.ts` 规则 / `types.ts` 配置）。
> 关卡只负责"摆城、摆兵、摆敌人"，规则全部由这三份文件承担。

## 一句话规则

**有己方城，但造不了兵**。开局给你一批兵，之后靠**击杀换钱**、拿钱把兵
**顺着进化链往上推**。

## 怎么开

在关卡定义里加一个 `musou` 字段，空对象就是默认规则：

```ts
export const myMusouLevel: LevelDef = {
  id: 'level:musou-demo',
  version: 1,
  name: '无双示例',
  map: {
    id: 'levelmap:musou-demo',
    name: '无双示例',
    source: 'builtin',
    w: 20, h: 16,
    rows: [/* ... */],
    citiesA: [{ x: 2, y: 8 }],   // 己方那座"不能产兵的城"
    citiesB: [{ x: 17, y: 8 }],
  },
  seats: { count: 2, ai: ['B'] },
  setup: { startEra: 2 },
  musou: {},                      // ← 就这一行
  deploy: {
    A: [{ type: 'militia', x: 3, y: 8 }, { type: 'archer', x: 3, y: 9 }],
    B: [/* 敌人 */],
  },
  goals: [{ kind: 'assassinate', winner: 'A', loser: 'B', unitType: 'militia', label: '敌军' }],
};
```

不写 `musou` 的关卡一行相关逻辑都不会跑。

## 可调项（`musou` 对象）

| 字段 | 缺省 | 说明 |
| --- | --- | --- |
| `goldPerKill` | 按被杀单位造价 30%，至少 5 | 写死一个固定值适合"敌人成色单一"的关 |
| `costTable` | 按两个兵种造价差，至少 10 | 键是 `from>to`，例如 `militia>spearman` |
| `free` | `false` | 进化不要钱（调试 / 纯剧情） |
| `allowProduce` | `false` | 写成 `true` 就退回普通产兵，只是多了进化 |
| `cityHealPct` | `15` | 站在自己城里时，**每次轮到你回合开始**回复最大生命的百分比；写 0 关掉 |

## 三条约束落在哪

| 约束 | 实现位置 | 为什么在这里 |
| --- | --- | --- |
| 不能生产 | `rules.ts` 的 `produceAt` | 引擎唯一的产兵入口；挡界面的话 AI 和快捷键照样能造 |
| 击杀给钱 | `rules.ts` 的 `fireKilled` | 唯一同时知道"凶手"和"死者"的地方 |
| 进化换兵种 | `core/unit-transform.ts` | 和孵化、晋升共用一份，血量按比例带过去 |
| 城里回血 | `rules.ts` 的 `resetUnitsFor` | "这一家新回合开始"的唯一入口（正常交接和认输让位都走它） |

进化**不占行动**（不写 `moved` / `acted`）：它是"花钱变强"，
和升级城市同一类；代价由金币承担。

## 进化边表从哪来

`src/core/musou/chains.ts` **由脚本生成，别手改**：

```bash
node --experimental-strip-types scripts/build-musou-chains.ts
```

数据源是 `docs/DESIGN-UNIT-EVOLUTION-CHAINS.md`（本体 E1~E5 + 各扩展分支，目前 341 条边）。
边表里写的是全库，**运行时按本局兵种表裁剪**——不开的扩展包，它的分支自然不出现，
开了立刻长出来，不需要重新生成。

## 写关卡时的注意

1. **城必须自己摆**（`map.citiesA`）。不摆就没有"己方城"这个前提，虽然规则照样跑。
2. **兵要够开局打**：不能产兵，开局就是全部家底。建议按"敌人总造价的 1/3"配初始兵。
3. **敌人的钱要断**：敌方 AI 仍然能产兵/升级，关卡给自己留好节奏（`noUpgrade`、`gold` 都能用）。
4. **敌我兵种要能对上进化链**：玩家开局兵种必须在 `chains.ts` 里有出边（民兵、弓手、斥候、骑士、戈兵、长枪、火枪……都在）。
5. **AI 不会进化**：无双模式的"进化"只对玩家席位开放（`isMusouPlayer`）。敌人靠关卡自己的 `deploy` 和事件刷兵。

## 回血的口径

- **回合开始**结算，不是"进门就回"：进门就回等于白送一个瞬发血包，
  玩家会拿"回城→再出门"刷治疗。
- 站在**自己那座没塌的城的格子上**才算（城是 2×2，判距离 0）。
- 按**最大生命**的百分比（缺省 15%），所以兵进化之后治疗量自动跟着涨——
  和进化的"血量按比例带过去"是同一套口径。
- 只有兵吃这条，建筑不回血。

## 还没做的

- **AI 进化**：目前敌方席位不会给自己升级兵种。如果以后要做"敌方也能进化"，
  入口是 `evolutionsFrom` + `doEvolve`，在 AI 的回合里挑一条最划算的即可。
- **进化动画 / 特效**：换兵种是瞬间完成的，棋盘上会直接换模型。
- **关卡自带定价表**：`costTable` 已经支持，但还没有现成的"平衡参考值"——建议先按默认差价跑两关再调。
