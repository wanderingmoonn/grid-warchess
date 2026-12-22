# 交接 · 收容「无兵种收容物」R4 —— 地形类已跑通，下一步物品类（2026-12-22）

> 交接窗口用。**进度只看 `docs/PLAN-CONTAINMENT-R4-2026-12-21.md` §一**；冲突排查看
> `docs/AUDIT-CONTAINMENT-CONFLICTS-2026-12-22.md`；回合/AI 结论看 `docs/DESIGN-TURN-AI-FLOW-2026-12-22.md`。
> 分支 `Containment`（已 push）。

## 一、现在到哪了

**总目标**：让一只收容物可以**没有兵种**，是四种形式之一 —— **地形 / 物品 / 世界规则 / 能力**。
做法是依次做 4 个真的收容物，每做一个跑通一条路。

| 步骤 | 状态 |
|---|---|
| A 骨架（模块允许 `units: []`、`UnitTypeDef.seat` 自声明席位、`assembleContainment` 统一拼） | ✅ |
| B 螺旋路（地形型 01） | ✅ |
| B2 献祭池（地形型 02 + 能力挂地形 + 多形态归并） | ✅ |
| **C 物品型收容物** | ⬜ **下一个窗口做**（内容由作者定） |
| D 世界规则型 / E 能力型 / F 清探针 / G 收尾 | ⬜ |

**「地形类」跑通的意思是**：地形定义、地形能力（`mount:'terrain'` + `terrainHooks`）、
改地形前裁决（`changeTerrain`/异常场）、死亡前裁决、逐格走出去（`forcedWalk`）、
外部进场落点（`placement.ts`）、多形态归并（`traits['containment:anomaly']`）、规则书/解锁、测试
都已经在两只地形收容物上真跑过一遍 —— 后面三类可以照着这套接口用。

## 二、物品型（C 步）开工前先知道的

- 物品层已经做好（R3）：`ItemDef`（核心字段：`id / name / summary / owner / slot / activate / visible /
  grantsAbility / consume / unitForm / onDropOnDeath / onDrop`）、`Unit.items`、`Expansion.items`、
  拾取/使用/放下/死亡掉落、对手视图按 `visible` 裁、规则书物品表自动列出。
  **文档**：`docs/PLAN-ITEM-REFACTOR-2026-12-20.md` §七·五「收尾坑清单」。
- 收容物物品要怎么写：`ContainmentModule` 只写 `items`（`units: []`），`ItemDef.owner = 'containment'`。
  现有验收样本 `proving-item.ts` 的 `probe-item`（F 步会删）。
- **没做过的**：物品的「从外部进场」落点（`onItemEnteredFromOutside` 目前没接物品——
  `placement-hooks.ts` 只处理单位/地形）；物品型收容物被「放出」时掉在哪要定义。
  螺旋路触发放出来的候选是按 `release.ts` 扫「未进场」的——物品也在扫描范围里。
- AI 用物品沿用 R3：先不管；对手视图裁剪按 `visible` 三档。
- 还没定：物品的「多形态归并」是否照地形（`ItemDef` 有没有 `traits` 沙盒——要做时需要加）。

## 三、这次地形线留下的东西（别改错）

### 信息深度裁决（5 个时机，`containment/common/info-depth.ts`）

| 时机 | 钩子 | 用到它的能力 |
|---|---|---|
| 状态施加前 | `diffStatusEffect` | 雕像「状态抗性」、卵「卵壳」、孽蜥「负面状态抗性」 |
| 强制位移前 | `diffDisplace` | 孽蜥「空间抗性」 |
| 死亡前 | `diffKill` | 瘦长「不死之身」1000、蜡像「锁血」200 |
| 改地形前 | `terrainChange` | 螺旋路异常场 1000、献祭池异常场 100 |
| 心智扭曲前 | `diffMind` | 孽蜥「心灵坚壁」 |

口径：施压方更深 → 放行；抵抗方更深 → 否决；平手 → 不表态（照常）。

### 核心新增（后面几类会用）

- `src/core/forced-move.ts` `forcedWalk({state,unit,path,sourceAbility,source,canStand,api,onMoved,mind})`：
  沿路**逐格**走，每步过 `canStand` / `askDisplaceGate` / `onUnitStep`，走完 `notifyDisplaced`；`mind:true` 时先过 `askMindGate` 并写 `GameState.actCtx`。
- `rules.ts` `changeTerrain(s, board, x, y, to, sourceAbility)` + `terrainChangeVeto(...)`；
  `AbilityApi.changeTerrain`；`patchTerrain` 多一个 `sourceAbility` 参数。
- `askKillVeto`（`containment/common/kill-hook.ts`）：杀之前问目标的 `diffKill`。
- `askMindGate` / `notifyMindApplied`（`containment/common/mind-hook.ts`）+ `GameState.actCtx = { actorUnitId, originUnitId, originAbility }`
  （`applyAction` 进来清空）；判定 `isMindTwisted(s, unit)`。
- `ability-registry.ts` `stagedFor` **已修**：现在会连 `extraAbilities` 一起算（以前漏传 `extra` → 挂在额外能力上的 onTurnStart 等钩子取不到）。

### 交接口径（用户 2026-12-22 定，别再反着改）

- **恐惧光环不豁免收容物阵营**：收容物（其他收容物席的单位）照样在**自己回合开始**被驱赶；
  **只有记忆修改光环豁免收容物**：不改收容物阵营，也不把普通单位改成收容物阵营。
- 恐惧光环 / 勾魂使：**逐格走**、**在单位自己回合开始**触发、**不影响攻击和反击**；恐怖老人捕猎/口袋/回归不走这条路 → 仍由空间抗性管。
- 收割者是**飞行单位**（`layer:'air'`, `flight:true`）→ 天然不被献祭池吞（删掉「收割者豁免」）；生成只挑**空的**献祭池格。
- 献祭池：**每个阵营 turn 结束**结算（踩上不立刻死）、即死深度 1（锁血 1000 / 蜡像 200 挡得住）。
- 异常场：螺旋路 1000 / 献祭池 100。
- `wrapped` 保持 `nextIdx <= prevIdx`（单席每手 round+1 是推论，不是 bug）。

## 四、测试与门禁

- 相关测试：`scripts/tests/packs/{spiral-road,sacrifice-pool,eel,lizard,wax,containment}.test.ts`、`scripts/tests/packs/containment-manual.test.ts`。
- 当前：`test:rules` 1713 + 38、`test:ui` 504、`test:css` 10、`npm run manual` 无 diff。
- 规矩：改了 `src/core/` 要停下实机看；`npm run manual` 产物要一起提交；重构期不 push main（自己的分支照常 push）。
