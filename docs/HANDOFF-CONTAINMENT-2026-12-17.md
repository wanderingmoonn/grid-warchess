# 交接 · 收容扩展（2026-12-17）

给下一个接手的人。只写"不读代码就会踩"的东西，架构细节看代码注释。
本轮分支：`feat/containment`（已合入 `main` v0.9.192 的远端改动，冲突已解）。

## 0. 一句话现状

**收容扩展包：3 只收容物（雕像 / 增殖蜡像 / 恐怖老人）+ 不灭孽蜥 已实现并测试；2 个关卡（容-1「撤离」、容-2「蜡」）已接入章节；2 个新关卡机制（`waxBelow` 目标、`aiControl` 事件动作）已加。**
CI 本地全绿：`tsc` / `lint:boards` / `test:rules 1466` / `test:ai-optimization` / `test:ui 482` / `test:rogue 38` / `manual` 同步 / `build`。

## 1. 本轮做了什么（按主题）

### 1.1 收容物机制（src/core/containment/）
| 收容物 | 关键机制 | 文件 |
|---|---|---|
| 雕像 `statue` | 凝视（被敌方视野罩住 → 移动/攻击归 0，`statueIsWatched`）、超感知、粉末雨（死后留痕 → 3 回合原点复活）、被打死的兵变雕像、粉末击杀 → 新雕像沿用死者**单位级**美术 | `statue/` |
| 增殖蜡像 `wax-effigy` | 增殖（每 3 自己方回合相邻空格复制，无上限）、同化（被打伤并破防 → 目标变蜡像）、锁血（全场只剩 1 只时无敌）、熔甲、蜡化 | `wax/` |
| 恐怖老人 `horror-elder` | 穿墙、衰朽（攻击附带 decay +10 回合）、**衰朽光环**（半径 2 内不分敌我非自己每回合 +2 层）、捕猎（拖进口袋次元）、复苏（口袋里复活）、回归、超感知 | `elder/` |
| 不灭孽蜥 `immortal-lizard` | 无限适应（0 伤攻击翻倍 atkMul、掉血>甲护甲翻倍、对来源兵种抗性）、死亡原地复活（hpMul×2，重生放大美术 scale）、**口袋次元**（懒创建迷宫，每回合 +2 衰朽，每 10~20 回合随机把非老人传回地球） | `lizard/`、`elder/pocket.ts` |

⚠️ 几个踩过的坑（都在代码注释里）：
- `attackPowerNow` **不调** `modifyStatAtk`（只有面板 `effectiveStats` 调它）→ 攻击力倍率（lizard atkMul）要落在 `modifyDamage` 扩展钩子里；
- 不受控单位**不再给 owner 提供视野** → 但它自己要用 `visibleTilesForUnit` 建 view（`unit-ai-turn.ts` 的 `uncontrolledClaimFor`；AI 席位的 `primeUnitClaims`/`nextClaimedAction` 也补问了）；
- 能力 `onTurnStart` 的 `stage` 必须 ≥ `TURN_START.self`（100）才会被 `runTurnStart` 的段选到（光环段用 `TURN_START.aura=200`）；
- 无城席位（`cityless`）的 deploy 兵必须写 `aiProfile`+`aiAutonomy`（test-rules lint 卡）；
- `onlyGoals` 的 `goalSeats` 白名单要含新 kind（否则目标方出局判不输）。

### 1.2 美术（src/ui/containment/）
- `elder.ts` `paintHorrorElder`（秃顶骷髅脸、黑眼窝、尸蜡黄、破布、露骨前臂、枯爪、佝偻）；
- `lizard.ts` `paintImmortalLizard`（暗青绿鳞、骨白腹鳞、背棘、黄眼竖瞳、利齿、三爪、粗尾）；
- 注册：`containment/index.ts` 的 `registerContainmentArt()`（board.ts 懒加载调用）；角度表沿用 era1 约定：原点=双脚中心、受光西北、投影先画、朝右。
- ⚠️ **画笔坐标系坑（2026-12-17 实机：两兵种完全看不见）**：`paintAngledUnit` 交给扩展画笔的 `opts.x/opts.y` 是**屏幕绝对坐标**、`opts.scale` 是放大后的倍数；而 `elder.ts`/`lizard.ts` 是按「1 倍、原点=脚心」写的，内部 `ctx.scale(opts.facing, 1)` 把 facing 当缩放倍数用 → 画到画布左上角（画面外）。修法：`registerContainmentArt` 用 `wrapContainmentPainter` 先 `translate(x,y)+scale(scale)` 再传 `facing=±1`（只决定镜像）；画笔文件不动。新收容画笔照这个约定写即可。回归：`containment.test` 的「收容美术落点」3 项。
- 着色（雕像 mono 灰 / 蜡像蜡色）：**像素后处理**——离屏画 → `getImageData` → 改像素 → 用 **mini canvas source-over 合成**回去（`ctx.filter` 在实机不生效；`putImageData` 会覆盖透明背景）；
- 不灭孽蜥重生放大：`angled-board.ts` paintUnit 里 `scale = 1 + 0.10*log2(hpMul)`（hpMul 1/2/4/8 → 1/1.1/1.2/1.3）。
- 出图：`node --experimental-strip-types scripts/preview-shot.ts <页面.html> <out.png> 1120 560`（本环境无浏览器工具时改用 preview-shot；预览页 `.tmp/containment-preview.html` 已删）。
- ⚠️ 美术仍是**草案**，待实机看效果调。

### 1.3 关卡
| 关 | id | 设计 | 文件 |
|---|---|---|---|
| 容-1「撤离」 | `level:containment-01-evac` | 18×8 横条；A: 2 装甲车+步枪兵+牧民（无城 cityless）；B: 雕像@9,3（视野 9 绕不开）；`escort` 牧民进最东一列 x=17；地形 h/^/v 起伏挡视线 | `src/levels/containment-01-evac.ts` |
| 容-2「蜡」 | `level:containment-02-wax` | 16×10 平原；A 城(1,7)+4 兵；B: 1 只蜡像@14,1（远处）；第 40 次行动 `aiControl A 15 回合`；第 70 次行动 `waxBelow <3` 判胜；`onlyGoals` | `src/levels/containment-02-wax.ts` |

章节：`src/levels/chapters.ts` 的 `containment` 扩展章（`needsExpansion: 'containment'`, order 5），节点 `容-1`、`容-2`。
**新机制**（通用，够别的关用）：
- `LevelGoal` 新 kind `waxBelow`：`{ seat, afterTurn, max }`——到第 afterTurn 次行动时全场 `wax-effigy` < max → seat 赢。改动点：`level.ts`（类型/goalText/normalizeGoals）、`rules.ts`（`singleGoalWinner` + `onlyGoals` 的 goalSeats）、`ui/level-goals.ts`（编辑器选项）。
- 事件动作 `aiControl`：`{ seat, turns }` → `s.aiControl[seat]=true` + `s.aiAutoTurns[seat]=turns`；`doEndTurn` 的 `tickAiAutoTurns` 每轮到该席 -1，到 0 收回。`GameState.aiAutoTurns` 新字段。`runEventAction`/`normalizeDo` 已接。main 的 `runAiLoop/myTurn/aiBusy` 读 `isAiSide` 自动对接。

### 1.4 测试
- `scripts/tests/packs/containment-levels.test.ts`（5 项：第 2 关 validate、waxBelow 判/不判、aiControl 倒计时收回、handover turn 40 触发；import 进 test-rules 即跑）；
- 各扩展的 pack 测试更新（wax/elder/lizard 等）；`smoke-dom` 章节断言按 `needsExpansion` 过滤。

## 2. 待办 / 下一步（按优先级）

1. **实机试玩**：容-1、容-2 的数值都还没被实机验证过；容-2 的蜡像初始数 / 发展期 40 回合 / 阈值 3 是初版，等作者打完再压。
2. **美术**：恐怖老人 / 不灭孽蜥的美术是草案（实机看效果后调色/比例/露骨位置）。
3. **收容物之间的联动**：雕像·粉末雨把蜡像变雕像（美术已修：查单位级美术）；要不要更多收容物互动的关卡。
4. 第 3 只收容物「恐怖老人」的**回归地球**定位/传送落点（当前是随机可站）没做细；口袋次元的「回归」能否手动。
5. 新目标/事件机制（waxBelow/aiControl）只有第 2 关用了；编辑器 UI 对它们的支持只到了能选/能填。

## 3. 关键文件地图
- 核心收容：`src/core/containment/{statue,wax,elder,lizard,common}/`、`src/core/containment/index.ts`（CONTAINMENT 扩展定义）、`src/core/containment-packs.ts`（转手给 expansions.ts）
- 关卡：`src/levels/containment-01-evac.ts`、`containment-02-wax.ts`、`src/levels/chapters.ts`、`src/core/level.ts`（LEVELS 注册 / LevelGoal / normalizeGoals）
- 新机制：`src/core/rules.ts`（singleGoalWinner / runEventAction / tickAiAutoTurns）、`src/core/types.ts`（GameState.aiAutoTurns）
- 美术：`src/ui/containment/{elder,lizard,index}.ts`、`src/ui/angled-board.ts`（着色 / 重生放大）
- 测试：`scripts/tests/packs/containment-levels.test.ts`、`scripts/tests/packs/{wax,elder,lizard}.test.ts`
- 设计文档：`docs/DESIGN-CONTAINMENT-2026-12-16.md`（雕像）、`DESIGN-CONTAINMENT-WAX-2026-12-17.md`、`DESIGN-CONTAINMENT-3RD/4TH-2026-12-17.md`、`DESIGN-CONTAINMENT-STATUE-ART-2026-12-17.md`
