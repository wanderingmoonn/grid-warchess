# 收容物之间的规则冲突排查（2026-12-22）

> 用户 2026-12-22：「现在各种收容物已经很多了，貌似会有一些规则冲突的地方，之前的处理方法是用
> 信息深度来判断，现在估计会漏，所以排查一下，先不修改。」
>
> 这份文档只做**排查**，不改代码。每一处列出：冲突的两条规则、现在的行为、是否漏了裁决。

## 0. 一句话结论

**「信息深度」现在只在两处生效**（`core/containment/common/info-depth.ts` + `lizard/counter.ts`）：
1. **状态施加前**（`diffStatusEffect`）：雕像「状态抗性」、孽蜥「负面状态抗性」、卵「卵壳」；
2. **强制位移前**（`diffDisplace`）：孽蜥「空间抗性」。

其它「两条规则给出相反结论」的地方**根本没走这个裁决**——要么是直接 `killUnit`、要么直接改
`u.x / u.y / u.owner`、要么先到先得。下面 6 处是按"现行代码跑出来会怎样"排的。

---

## 1. 献祭池「即死」 vs 锁血不死的收容物（瘦长鬼影 / 蜡像）

- **规则 A**：献祭池——地面单位站在池上、其阵营结束回合时死亡（`hooks.ts` `sacrificePoolTurnEnd`）。
- **规则 B**：瘦长鬼影「不死之身」——锁血，**永远不会掉血**（`slender/immortal.ts`，`absorbDamage`
  全吞，信息深度 1000）；蜡像「锁血」同理（`wax/ward.ts`）。
- **现在**：献祭池走 **`api.killUnit(s, u, undefined, ...)` 直接把单位从 `s.units` 里摘掉**，
  **完全不经过 `absorbDamage`** → 锁血单位照样死。
  - 实测：一只瘦长鬼影站在献祭池上，结束回合后**死了**（`alive? false`）。
- **为什么漏**：`absorbDamage` 只在 `hurtUnit` 的**伤害**路径里调（`rules.ts` 约 1011 行）；
  「即死」走 `killUnit`，两者是两条路。
- **裁决缺失**：这就是两个收容物的规则直接矛盾（"永远不掉血" vs "踩上去就死"），
  现行没有 depth 比较，也没有问过目标身上有没有锁血能力。
- **建议（不在这次改）**：要么给"即死"加一个"问一下目标身上有没有免死的裁决"（比如
  `absorbDamage` 或新的 `diffKill`），要么按信息深度的口径——献祭池即死给一个深度、
  锁血给 1000，谁深谁赢。**要用户拍板**：献祭池能不能吞掉锁血单位。

## 2. 海鳗「恐惧光环」强制位移 没走 `askDisplaceGate`

- **规则 A**：海鳗「恐惧光环」——光环内除它自己席位外的单位**被赶到**可达格里离它最远的一格
  （`eel/auras.ts` `settleFearAura`，直接 `u.x = best.x; u.y = best.y`）。
- **规则 B**：孽蜥「空间抗性」——被别人**强行挪动**时按深度比较否决（`lizard/counter.ts`
  `diffDisplace`）。
- **现在**：恐惧光环**直接改坐标，没有调 `askDisplaceGate`** → 孽蜥的空间抗性**挡不住**恐惧光环。
  - 对比：恐怖老人的「捕猎」（拖进口袋）、「口袋脉冲」（甩回地球）、「回归」都走了 `askDisplaceGate`
    （`elder/hunt.ts` / `pocket.ts` / `index.ts`）。
- **为什么漏**：恐惧光环写于「强制位移裁决」之前（它直接改字段），后来加 `askDisplaceGate` 时
  只把恐怖老人那三个接入点补上了，没回头查海鳗。
- **建议**：`settleFearAura` 里搬之前先 `askDisplaceGate`（sourceAbility = 恐惧光环能力 id），
  被否决就跳过这个单位（但要不要仍封它的行动 `moved/acted` 得想）。

## 3. 献祭池「即死」 vs 蜡像「同化」/ 雕像「粉末转化」 都不看锁血（同一类）

- 蜡像「同化」走 `api.killUnit` 后 `spawn` 蜡像（`wax/assimilate.ts`），前提是"实际掉了血"
  （`amount > 0`）→ 锁血单位不掉血 → 自然挡得住。**这条没问题**。
- 雕像「粉末转化」：粉末雨打死的人变雕像（`statue/dust.ts` P5，靠 `hurtPhysical` 扣到 hp≤0）
  → 锁血单位不掉血 → 也不会被转化。**这条也没问题**。
- **但**：`onUnitKilled` 里多个收容物都挂（雕像粉末 `victim.type === STATUE` 才铺粉；蜡像同化
  是 `onUnitDamaged`；恐怖老人 `onUnitKilled` 只认 `ELDER`）——类型互斥，不打架（已核对）。
  真正只有**献祭池**这一条是"直接杀不看锁血"。

## 4. 海鳗「记忆修改光环」改阵营 没有裁决（也不该有？）

- **规则 A**：记忆修改光环把光环内**非收容物**单位的阵营随机改成另一个非收容物阵营或新阵营
  （`eel/auras.ts` `settleMemoryAura` → `api.convert`）。
- **规则 B**：卵「免疫负面状态」、雕像「状态抗性」——它们只管**状态**（`diffStatusEffect`），
  改阵营是 `convert`（换 owner），**不经过状态施加的裁决**。
- **现在**：光环按 `isContainmentSeat` 跳过收容物席位（`settleMemoryAura` 的 filter）——
  所以收容物阵营本身不会被改。但**「被改的单位身上有 "免疫一切" 的能力」会不会挡？不会。**
  因为 `convert` 不走 `diffStatusEffect`。
- **判断**：这算不算冲突取决于口径——"免疫负面状态"是状态，改阵营不是状态。**暂列为观察项**。

## 5. 恐惧光环 与「凝视」/「已经行动过」的交互

- **规则 A**：海鳗恐惧光环给被赶的单位 `moved = true; acted = true; attacksLeft = 0` 并封反击
  （`EEL_FEAR_SEAL_KEY`）。
- **规则 B**：雕像「凝视」也是在单位回合初把 `moved/acted` 置真（`statue/gaze.ts`）。
- **现在**：两者各改各的字段，**不互斥也不裁决**——同时被凝视 + 被恐惧光环赶，结果就是
  "既被赶了、也动不了"，没有矛盾；但**顺序**决定谁的有效果（`onTurnStart` 里先跑谁）。
  目前 `onTurnStart` 的串联顺序是固定名单（`containment/index.ts` 的 `onTurnStart` 显式串起
  雕像/蜡像/老人/孽蜥/鸡人/瘦长/海鳗…）。**这是一处"隐式优先级"**，不是深度裁决出来的。
- **建议**：记下这个顺序就是事实上的优先级；以后收容物多了要小心。

## 6. 先到先得的钩子（`FIRST_ANSWER_HOOKS`）只有 `hideTerrain`

- `merge-hooks.ts` 里 `hideTerrain` 是"先到先得"（多个收容物都想伪装同一格时按模块顺序），
  这只是"视觉"层面的，不算规则冲突。**没问题**。

---

## 7. 总结：「信息深度」覆盖不到的地方

| 冲突对 | 现在谁赢 | 是否走深度裁决 |
|---|---|---|
| 献祭池即死 vs 锁血（瘦长/蜡像锁） | **献祭池赢**（直接 killUnit） | ❌ 没走 |
| 恐惧光环位移 vs 孽蜥空间抗性 | **恐惧光环赢**（直接改坐标） | ❌ 没走（漏了 `askDisplaceGate`） |
| 记忆修改光环改阵营 vs 免疫类状态能力 | 光环赢（convert 不走状态裁决） | 口径待定（不算状态） |
| 多个「回合初」钩子的先后（凝视/恐惧/粉末…） | 按 `onUnitStart` 串联名单的固定顺序 | 隐式优先级，非深度 |
| 蜡像同化 vs 锁血 | 锁血赢（amount=0 不同化） | ✅ 自然挡住（伤害路径） |
| 雕像粉末转化 vs 锁血 | 锁血赢（不掉血不转化） | ✅ 自然挡住（hurtPhysical） |

**最值得修的两处**（等用户拍板）：① 献祭池即死对锁血单位（要不要尊重）；② 恐惧光环没走
`askDisplaceGate`（这是明确的漏接，和恐怖老人三个入口不一致）。

## 8. 排查时用到的验证片段（没落成测试）

- 瘦长鬼影站献祭池上 → `END_TURN` → `units.some(slender-man && hp>0) === false`（死了）。
- 恐惧光环（`settleFearAura`）直接 `u.x = best.x`，文件里没有 `askDisplaceGate` 的引用。
- 全收容包的 `killUnit` 调用点：只有 `sacrifice-pool/hooks.ts`（2 处）、`wax/assimilate.ts`（1 处）。
- `diffStatusEffect` / `diffDisplace` 的使用点：只有 `statue/abilities.ts`、`lizard/counter.ts`。

---

## 9. 2026-12-22 下午：献祭池即死接上信息深度裁决（已实施）

用户拍板的方案：

- **献祭池的「即死」给 `infoDepth: 1`**：比普通能力（0）优先；比收容物能力（衰朽 90、雕像状态抗性 100、
  蜡像 200、瘦长锁血 1000）都浅。
- **在「某个单位死亡前」做一次裁决**（模仿 `diffStatusEffect` / `diffDisplace`）：

  | 角色 | 在哪 | 做什么 |
  |---|---|---|
  | 提供时机 | 核心 `rules.ts` 的 `killUnit` | 真正删单位之前，问目标身上挂 `diffKill` 的能力：「这次死亡你让不让它生效？」；`true` = 否决（单位**活着**留在原地），`false`/`undefined` = 照死 |
  | 提供深度 | `containment/common/info-depth.ts` | 新增 `killGate(c, killDepth)`：按「死亡原因的能力深度 vs 目标身上所有能挡死的能力（逐条 `diffKill` 钩子 / 带 `infoDepth` 的防御能力）的最高深度」比大小 |
  | 施压方 | 献祭池 `sacrificePoolTurnEnd` | 每个要杀的池上地面单位前，调 `askKillVeto({ state, victim, killerAbility: SACRIFICE_POOL_ABILITY })`；被否决不杀 |
  | 抵抗方 | `common/abilities/kill-immune.ts`（挂给瘦长鬼影 / 蜡像） | `diffKill: (c) => killGate(c, 自己的能力深度)` |

  - 瘦长鬼影「不死之身」深度 **1000**、蜡像「锁血」深度 **200** → 都比 1 深 → 献祭池吞不掉锁血单位。
  - 没有反抗能力的普通单位 → 没有 `diffKill` 钩子 → 照常被吞（深度 1 > 0，就是原来的行为）。
  - 孽蜥「适应」/ 海鳗「超速恢复」/ 恐怖老人「复苏」都是 `onUnitKilled` 阶段的**死后复活**（不是挡死），
    不在这个裁决里：照旧先被吞、再由它们复活（原来就这样，这次没变）。
  - 献祭池没有 `diffKill` 钩子：它不保护自己（收割者早就靠 `isGroundUnit` 免疫）。

**连带发现的缺口（只记录，没改）**：

- 孽蜥「适应」走 `onUnitKilled` 复活；献祭池照吞不误——献祭池没有信息深度（之前）；「那死亡前裁决要不要也挡复活类」待定。
- `sacrificePoolKillOnTile`（测试/手动直调）和 `sacrificePoolTurnEnd` 共用一条检查：只拦「被裁决否决」的。
- 蜡像「锁血」的条件是"全场同类只剩 1 只"，所以只有全场最后一只蜡像能挡；第二只照吞。这是蜡像自己的口径。
  - 尾巴：`common/abilities/kill-immune.ts` 的 `diffKill` 不管"现在有没有在锁"，只看「这条能力有多深」。
    也就是说，哪怕两只蜡像都在（锁血没生效），献祭池也先被深度 200 挡下来。**要以「此刻是否生效」为准得让钩子读状态**——
    这次按"深度=能力本身的属性"实现，和 `diffKill` 的写法一致（它不认识蜡像）。若用户要"第二只照吞"，
    把 `diffKill` 挪到蜡像自己的能力里（或钩子里读 `waxWardOn(u)`）即可。
