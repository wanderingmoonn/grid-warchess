# 收容物之间的规则冲突排查（2026-12-22）

> 这份文档是**排查记录**：列出现行规则里「两条能力给出相反结论」的地方、现在谁赢、是否走信息深度裁决。
> 已经处理好的条目只留一句话（见 §0），细节看各自的 commit；未处理的集中在 §3。

## 0. 已处理（一句话）

- ✅ **献祭池即死 vs 锁血**：即死深度 1、锁血（瘦长 1000 / 蜡像 200）更深 → 挡得住（commit d7a24a99）。
- ✅ **恐惧光环 / 勾魂使的强制移动**：改成 B 方案「逐格走」（`forcedWalk`），每格过 `askDisplaceGate` → 孽蜥「空间抗性」挡得住；随后心智类改走「心灵坚壁」（`diffMind`），见 §2（commit f1260c1f / 5318e0e0）。
- ✅ **异常场**：螺旋路（1000）/ 献祭池（100）不被别人改地形（commit 7d98af0a）。
- ✅ **蜡像「锁血」**原来没有能力定义 → 补成正式能力 `wax-ward`（深度 200），进规则书。
- ✅ **心智扭曲裁决**：`actCtx`（发出者/源头）+ `diffMind` + 孽蜥「心灵坚壁」（commit 5318e0e0，详见 §2）。
- ✅ **献祭池杀孽蜥**：走 `killUnit → onUnitKilled → reviveLizard`，**会复活**（实测：满血翻倍复活）。不是冲突。
- ✅ **收割者改飞行单位**：`layer: 'air'` + `flight: true` → 献祭池吞地面单位天然管不到它，删掉旧的「收割者豁免」特判；生成时只挑**空的**献祭池格。
- ✅ **恐惧光环不再豁免收容物阵营**：收容物（其他收容物席的单位）在自己回合开始照样被驱赶；只有记忆修改光环豁免收容物阵营（不改收容物阵营，也不把普通单位改成收容物阵营）。

## 1. 现状总览

「信息深度」裁决的**时机**（见 `containment/common/info-depth.ts`）：

| 时机 | 钩子 | 施压方深度来源 | 用到它的能力 |
|---|---|---|---|
| 状态施加前 | `diffStatusEffect` | `sourceAbility` | 雕像「状态抗性」、卵「卵壳」、孽蜥「负面状态抗性」 |
| 强制位移前 | `diffDisplace` | `sourceAbility` | 孽蜥「空间抗性」 |
| 死亡前 | `diffKill` | `killerAbility` | 瘦长「不死之身」、蜡像「锁血」 |
| 改地形前 | `terrainChange` | `sourceAbility` | 螺旋路/献祭池「异常场」 |
| 心智扭曲前 | `diffMind` | `sourceAbility` | 孽蜥「心灵坚壁」 |

**缺口**（还没裁决的）：
1. 多个 `onTurnStart` 的先后 = 固定串联名单的**隐式优先级**（不是深度裁决出来的）。
2. `hideTerrain` 先到先得（仅视觉，不算冲突）。

---

## 2. 心智扭曲（2026-12-22 已实施，commit 5318e0e0）

**一句话**：动作 = 一次 `applyAction`（= 撤回栈一段）；`GameState.actCtx` 记「发出者单位 / 源头单位」，
`actCtx.originUnitId !== unit.id` → 心智扭曲 → 问目标的 `diffMind`（心灵坚壁）。
恐惧光环/勾魂（`forcedWalk` 的 `mind: true`）与记忆修改光环（`convertUnit` 的 `mind` 参数）都接上了；
恐怖老人捕猎/口袋/回归不设 `actCtx` → 仍走空间抗性。

- `GameState.actCtx = { actorUnitId, originUnitId, originAbility }`；`applyAction` 进来 `delete next.actCtx`。
- 判定 `isMindTwisted(s, unit)`：`originUnitId && originUnitId !== unit.id`。
- 抵抗方：孽蜥 `lizard-counter-mind`「心灵坚壁」——`diffMind` 深度比、`onMindApplied` 触发成长（和空间抗性同流程，1 → 翻倍 → 封顶 10000）。
- **残留（未做，记一笔）**：「凝视」（雕像让人不能行动）不改 `actCtx`，不走 `diffMind`——它算不算心智待定；魅惑类 debuff 归 `diffStatusEffect`，没再进 `diffMind`。

## 3. 剩余冲突清点（2026-12-22，未处理）

| # | 冲突 | 现状 | 说明 |
|---|---|---|---|
| 2 | 恐惧光环 / 勾魂 对「已动过 / 已攻击过」的单位 | 新口径下它们只看 `diffMind`，不看 `moved`——已动过的单位仍会被吓跑/拉走 | 按新口径（不影响攻击和反击）算合理，但要不要接「已动过就不受」待定 |
| 3 | 记忆修改光环改阵营 vs 雕像「状态抗性」 | 改阵营不是状态（不走 `diffStatusEffect`）；只走 `diffMind`（心灵坚壁挡） | 已由心灵坚壁接住；状态抗性不挡改阵营（口径：只管状态） |
| 4 | 多 `onTurnStart` 的先后（凝视 / 增殖 / 衰朽 / 孽蜥 / 鸡人 / 瘦长 / 海鳗光环 / 口袋衰朽） | `containment/index.ts` 显式串起来的固定顺序 | 隐式优先级，非深度裁决 |
| 5 | 孽蜥在献祭池上「死 → 复活（仍在池上）→ 再死 → …」 | 实测连续回合 hp 40→80→160…循环 | 符合「无限适应」设计，不是冲突，但很夸张（待确认是否接受） |
| 6 | 恐惧光环 / 勾魂 逐格走时触发 `onUnitStep`（螺旋路 +1、收割者留池） | 会触发 | B 方案的预期副作用，不是冲突 |

**这次清点新扫到的（需要确认）**：以上 #2、#5（原 #1「收割者叠格」已处理：改飞行 + 只挑空池格，见 §0）。
