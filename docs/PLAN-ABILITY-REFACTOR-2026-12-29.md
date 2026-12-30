# 兵种机制「能力化」重构方案（2026-12-29 立）

> **进度只看第一节的进度表**；每做完一步就改它（未完成 / 进行中 / 完成）。
> 这份写「要做什么、怎么验收」；为什么这样子讨论见 §二 拍板记录。
> 相关：`docs/PLAN-ITEM-ABILITY-REFACTOR-2026-12-23.md`（物品能力化，已完工，同一套思路）、
> `src/core/containment/README.md`（收容包早就定了「所有机制都用能力实现」的总原则，
> 这次是把这条原则从收容包推广到全仓库）。

---

## 一、进度表（**只看这一节就够了**）

**总目标**：把兵种机制从**写死在兵种表的字段 + `info.ts` 手写说明**，改为**能力**。
兵种表只留属性数字（攻/血/甲/移/射/视野）和分类标签；玩家要看的机制，统一走「能力词条 + 悬停说明」。

**顺序（用户 2026-12-29 定）**：本体兵 → 奇想 → 海军/空军 → 修真 → 黑暗动乱 → 收容（收容已能力化）。

| 步骤 | 要做什么 / 处理什么问题 | 如何验收 | 状态 |
|---|---|---|---|
| **0. 方案定稿** | 拍板：① 能力化的边界（什么该迁、什么不迁）；② 试点兵种；③ 说明文字口径；④ 分批顺序与每批的收尾 | 用户确认 §二 | 未完成 |
| **1. 清点（原版 52 个兵）** | 盘清原版兵种里每种机制现在的写法（字段/说明文字/能力），分「可迁 / 不迁」两张表（见 §三、§四、§五） | 清点表覆盖原版全部 52 个兵、无遗漏 | 未完成 |
| **2. 试点 A · 视野遮挡** | `blocksVision` 改能力：现在 5 个兵在用（箭塔/石堡/炮台/要塞/碉堡），规则层 8 处引用；**说明区现在根本没有它**，迁过去才第一次「能被玩家看见」 | 新兵种挂能力后规则行为与现在逐字一致；面板能力词条里能看到悬停说明；`describeUnit` 不新增文字 | ✅ **完成**（2026-12-29：能力 `blocks-vision`（`hooks.blocksVision`）+ `block-vision-hook.ts` 注入口（sight.ts 不能引 ability-registry）+ `FlagName`/`grantsFlags` 两处清单补 `blocksVision`；规则 4 处改查能力（sight.ts 的 `unitBlocksAt`、rules.ts 的 `visibleTilesOn`、ai-recovery / ai-garrison）；5 个兵种表 `blocksVision: true` → `abilities: ['blocks-vision']`；`UnitTypeDef.blocksVision` 字段删除；vision-los 测试改守能力写法 27/27） |
| **3. 试点 B · 反应射击** | `autoAttack` 改能力：10 个兵在用、35 处引用（规则/AI/面板/编辑器/关卡数据），说明区现在手写一句「反应射击与手动攻击共用目标规则和次数…」要删掉、改由能力 `summary` 出 | 同上 + 说明区不再有那句手写文字；老测试全绿 | ✅ **完成**（2026-12-29：能力 `reaction-shot`（`hooks.reactionShot`）+ `FlagName`/`grantsFlags`/`hasFlag` 清单补 `reactionShot`；rules.ts 5 处、ai.ts/ai-v3.ts/ai-tactics.ts 13 处、panel.ts 3 处、info.ts 1 处、build-manual.ts 1 处全部改查 `hasFlag(..., 'reactionShot')`；兵种表 10 个（5 炮塔 + 5 军营）+ 扩展 9 个（era 5 / contemporary 3 / cultivation 1）+ 关卡 2 个 + `__city__` 伪装对象改挂能力；`UnitTypeDef.autoAttack` 字段删除；编辑器 `autoAttack` 复选框删掉（改从能力池勾「反应射击」）；`info.ts` 手写说明句删掉、只留「基础射程 N 格」；规则书重新生成（能力 226 条）；test-rules 4 处、chapter/field-motion 测试改守能力写法；tsc 绿、test:rules 2093/0、test:ui 530/0、chapter 73/0、field-motion 全过、vision-los 27/0。**顺带**：试点 A 能力名从「挡视野」改「视野遮挡」（用户 2026-12-29 定）） |
| **4. 试点验收 → 定类型** | 两步试点跑完停下来给用户看：① 怎么改的（一个字段 → 一条能力的完整样子）；② 面板/规则书/说明区/测试四处变成什么样；然后定「机制字段 → 能力」的通用写法（钩子接哪、说明谁出、`valueLabel` 要不要用） | 用户确认这个写法，后面每批照它做 | 未完成 |
| **5a. 本体 · carry（货舱/甲板）** | 拆两条能力 `carry-hold`（货舱）/ `carry-deck`（甲板），`hooks.carryHold`/`carryDeck` + 三处清单；`carry.ts` 的 `carryOf` 改成用纯函数 `hasAbility`（不引 ability-registry，避免循环）；原版 1（渡船）+ 扩展 19 + 无双 `musou_ferry` 共 20 个兵种挂能力；`valueLabel` 现算「上限 2」「3 机位 · 起降半径 2 格」并在面板词条悬停拼上；`info.ts` 那两段手写「货舱：…」「甲板：…」删掉；`def.carry` 数据保留（数值参数） | `tsc` 绿；`test:rules` 2093/0；`test:ui` 530/0；规则书 228 条能力（+2）；渡船说明区不再有手写货舱句、能力词条有「货舱（上限 2）」 | ✅ **完成**（2026-12-29） |
| **5b. 本体 · incomeByTerrain（地形产金）** | 能力 `terrain-income`（`hooks.terrainIncome`）+ 三处清单补 `terrainIncome`；数值表仍留 `def.incomeByTerrain`；`campaign-economy.ts` 新增 `terrainIncomeOf` / `hasTerrainIncome`（走能力）；`rules.ts` 产金、`info.ts` 说明与 `isEarner` 改走 helper；25 个兵种挂能力（原版 10：经济 5 + 建筑 5；扩展 15：装甲 4、城郭 4、当代 3、时代军备 3、海军 1）；v20 存档迁移补 `incomeByTerrain → terrain-income` | 同 5a | ✅ **完成**（2026-12-29） |
| **5c. 本体 · produce + adjacent + buildOn（军营/选址）** | 能力 `camp`「军营」（`hooks.camp`）+ `placement`「选址要求」（`hooks.placement`）；三处清单补 camp/placement；`produceOf` 改查 `hasAbility(def,'camp')`；`adjacentRequirementOf` 与 rules 建造校验的 buildOn 判定改查 `hasFlag(def,'placement')`；数值仍在 `def.produce` / `def.adjacent` / `def.buildOn`；原版 5 军营挂 camp+placement、3 桥挂 placement、扩展 27 个挂 placement；`info.ts` 删「军营类：…」手写句；v20 迁移补 produce→camp、adjacent/buildOn→placement；老迁移 `rewriteOneUnitType` 翻译后也挂能力 | `tsc` 绿；`test:rules` 2093/0；`test:ui` 530/0；规则书 232 条能力；手验 `isProducer(camp)=true`、去掉 camp 能力后 isProducer=false | ✅ **完成**（2026-12-29） |
| **5d. 本体 · bridges（架桥）** | 能力 `bridge`「架桥」（`hooks.bridge`）+ 三处清单补 bridge；`bridges.ts` 加 `isBridgeDef(def)`（走 `hasAbility(def,'bridge')`）；66 处 `.bridges` 引用全部改 `isBridgeDef(...)`（rules 14、ai 10、ai-v3 11、bridges 6、main 4、其余 21 处 + scripts 7 处）；3 个桥兵种 `bridges:true` → `abilities:['bridge','placement']`；删 `UnitTypeDef.bridges` 字段；`info.ts` 删「架于…」手写句；v20 迁移补 bridges→bridge + `MIGRATED_FIELDS` 登记 bridges | 同上 + 桥测试改守能力写法 | ✅ **完成**（2026-12-29） |
| **5e. 本体 · domain（水军）** | 水军拆两条能力：`naval-surface`「水面单位」+ `naval-underwater`「水下单位」（潜艇：4 个潜艇两条都挂；水面船 46 个只挂 naval-surface）。新增 `core/naval.ts` 的 `isNaval` / `isNavalSurface` / `isNavalUnderwater`（走 `hasAbility`）；125+ 处 `domain === 'water'` 判断统一改 `isNaval`（含 scripts / 测试 / 关卡数据）；50 个水军兵种 `domain:'water'` → `abilities` 挂能力；删 `UnitTypeDef.domain` 字段；`seasons/climate.ts` 的 `isNaval` 重导 `core/naval.ts`；v20 迁移补 `domain:water → naval-surface`（layer underwater 另补 naval-underwater）+ `MIGRATED_FIELDS` 登记 domain；`refreshStockUnitRules` 旧船能力列表补 naval | `tsc` 绿；`test:rules` 2093/0；`test:ui` 530/0；规则书 234 条能力（+2）；手验 isNaval 对船/潜艇/民兵 | ✅ **完成**（2026-12-29） |
| **6a. 奇想 · hero + unlockCost** | 能力 `hero`「英雄」（**复查后挪到奇想能力表** `FANTASY_ABILITIES`，`hooks.hero`）+ 三处清单补 hero；`hasFlag(def, 'hero')` 全仓替代 60 处 `.hero` 读取（规则 2、AI 56、roguelike/UI/rl/scripts 余下）；`info.ts` 删「英雄：…」手写句（能力 summary 出）；12 个英雄挂能力（abilities 里加 `hero`；`slime-boss`/`evil-dragon-king` 原本没 abilities，新建 `['hero']`）；删 `UnitTypeDef.hero` 字段；`unlockCost` 留作数值参数（`valueLabel` 现算「解锁 180 金」）；**2026-12-30 复查2：unlockCost 也挪进奇想扩展沙盒 `unitStats`（traits['fantasy-core:unlockCost']），核心用 `numUnitStat` 读**；v20 迁移补 `hero:true → hero` 能力 + `MIGRATED_FIELDS` 登记 hero；`fantasy/skills.ts` 用纯函数 `hasAbility`（不能引 ability-registry，会循环） | `tsc` 绿；`test:rules` 2093/0；`test:ui` 530/0；规则书 235 条能力（+1）；迁移 v19→v20 把 elf-queen hero 转能力 | ✅ **完成**（2026-12-30） |
| **6b. 奇想 · summon** | 5 个兵（哥布林战营/死灵法师/幻术师/元素召唤师/恶魔）原本就挂了 `summoner` 能力，这次只做两件事：① 删 `info.ts` 手写的「召唤：…」句；② 给 `summoner` 加 `valueLabel` 现算「每 N 回合 · 上限 M 个」。`def.summon` 数值表保留（能力参数，同 `carry` 数据）；armor 模块的 `m.summon` 是另一回事不动 | 同 6a | ✅ **完成**（2026-12-30） |
| **6c. 奇想 · hatch** | 能力 `hatch`「孵化」（奇想 `FANTASY_ABILITIES` 里，**复查后 `hooks.hatch: {into,turns}` 写死数值、删 `def.hatch` 字段**，`hatchSpecOf()` 查；`onTurnStart` TURN_START.self 倒计时钩子，调用 `transformUnitType` 换兵种）；三处清单补 hatch；rules/panel/musou/roguelike 的 hatch 读取改 `hasFlag(def,'hatch')`；`info.ts` 无 hatch 手写句；魔龙卵（dragon-egg）挂 `abilities: ['hatch']`；`def.hatch` 数值参数保留；v20 迁移补 `hatch → hatch` 能力 | `tsc` 绿；`test:rules` 2093/0；`test:ui` 530/0；规则书 236 条能力（+1）；验：egg 过 2 个自己回合变 magic-dragon | ✅ **完成**（2026-12-30） |
| **6d. 奇想 · splitInto / mergeInto** | `splitInto` 已是已有 `split` 能力的数值参数（`slime` 挂 `split`、`slime-boss` 的 `splitInto` 走 `mitosis` 技能）——不用新建能力；**2026-12-30 复查2：splitInto 也挪进奇想 `unitStats` 沙盒（traits['fantasy-core:splitInto']），核心用 `rawUnitStat` 读**；`mergeInto` 新建能力 `fuse`「聚合」（奇想 `FANTASY_ABILITIES`，**复查后 `hooks.fuse: {into}` 写死、删 `def.mergeInto` 字段**，`fuseSpecOf()` 查）；三处清单补 fuse；`fantasy/skills.ts` 的 fuse 技能与 `ai.ts`/`ai-v3.ts` 的 bossAlive 判断改先查 `hasFlag(def,'fuse')`；`slime-giant` 挂 `abilities: ['fuse']`；`mergeInto` 数值参数保留；v20 迁移补 `mergeInto → fuse` | `tsc` 绿；`test:rules` 2093/0；`test:ui` 530/0；规则书 237 条能力（+1）；验：迁移后 slime-giant 有 fuse 能力 | ✅ **完成**（2026-12-30） |
| **6e. 奇想 · obstacle** | 能力 `obstacle`「阻挡」（核心 `abilities.ts`，`hooks.obstacle: true`）；三处清单补 obstacle；`rules.ts` 2 处 + `roguelike/battle.ts` 1 处改 `hasFlag(def,'obstacle')`；12 个兵（土墙 + era-arms 10 + 空间站货舱 1）`obstacle: true` → `abilities: ['obstacle']`（货舱合并为 `['obstacle','carry-hold']`）；删 `UnitTypeDef.obstacle` 字段；测试 3 处改守能力写法；v20 迁移补 `obstacle → obstacle` 能力并删字段 | `tsc` 绿；`test:rules` 2093/0；`test:ui` 530/0；规则书 238 条能力（+1） | ✅ **完成**（2026-12-30） |
| **6f. 奇想 · decays** | 能力 `decays`「自损」（**复查后挪到奇想能力表**，`hooks.decays: 5` 写死数值、`decayAmountOf()` 查、删 `def.decays` 字段）；三处清单补 decays；`rules.ts` 的 `decayUnits` 改用 `decayAmountOf`；`info.ts` 删「每回合自损 N 点生命」手写句；土墙挂 `abilities: ['obstacle','decays']`；v20 迁移补 `decays → decays` 能力并删字段 | `tsc` 绿；`test:rules` 2093/0；`test:ui` 530/0；规则书 239 条能力（+1） | ✅ **完成**（2026-12-30） |
| **6g. 奇想 · ammo** | 能力 `ammo`「弹药」（**奇想能力表**，`hooks.ammo: 6` 写死、`ammoOf(def)` 读）；删除 `UnitTypeDef.ammo` 字段（只有炼金术士 1 个兵、1 个值）；炼金术士挂 `abilities: ['ammo','burn-hit']`；`rules/sandbox/roguelike/musou/draft/info` 改 `ammoOf`；`AbilityApi` + `TrueDamageAddCtx` 加 `ammoOf` 给奇想 `magic.ts` 用（它不能引 ability-registry）；`info.ts` 删弹药手写句；v20 迁移补 `ammo → ammo` 能力并删字段；test-rules 3 处改守能力 | `tsc` 绿；`test:rules` 2093/0；`test:ui` 530/0；规则书 240 条能力（+1） | ✅ **完成**（2026-12-30） |
| **7. 海军 / 空军** | 见 §六·四 清点：海军 41 兵 + 空军 18 机**机制基本已能力化**（海军 11 条 / 空军 6 条能力全在 `Expansion.abilities`）。这步只剩「可上舰 / 舰载机位」：新增能力 `carrier-capable`（可上舰，挂 4 架飞机）+ `carrier-receiver`（舰载机位，挂 5 艘带甲板的船）；`canBoard` 改查能力（不再写死白名单）；`deckSpecOf` 要求 `carrier-receiver`；`carry-capable` 挂飞机、`carry-receiver` 挂航母；`carry-deck` 的 valueLabel 挪给 `carrier-receiver`；三处 flag 清单补 `carrierCapable`/`carrierDeck`；`refreshStockUnitRules` 给老存档补这两条能力；`build-manual.ts` 白名单句子改能力口径；`test-rules` 白名单用例改守能力写法；规则书 242 条能力（+2） | 同第 5 步 | ✅ **完成**（2026-12-30） |
| **7·五、飞行层（`flight` + `layer: 'air'`）** | 52 个飞行兵改挂 `fly-over`、删 `flight` 字段（`layer:'air'` 留兼容、underwater 不动）；`airLayer` 改判能力；击落改修真状态 `grounded`（2 回合、落点碰撞保留、御空/踏空/腾空拒升空）；读 flight 的 15 处改能力口径；v20 迁移补能力 + `MIGRATED_FIELDS` 登记 `flight`；测试改守能力；规则书重生（§九·二 A~I） | 同第 5 步 | ✅ **完成**（2026-12-30，`d811a155`） |
| **8. 修真** | 见 §六·六：身份/流派/灵矿/`produceNear` 全部能力化（2026-12-30 用户拍板）——`cultivator`「修炼者」+ `artifact`「法器」+ 4 条流派能力 `cultivator-sword/body/blood/soul` + `mine-mountain-bonus`「高山灵矿」+ `produce-near`「产地要求」；身份判定从 id 名单改查能力；流派系数函数加 `def` 参数；修了体修误挂 `camp`/`placement`；老存档补能力（`refreshStockUnitRules`）；规则书 250 条能力（+8） | 同第 5 步 | ✅ **完成**（2026-12-30） |
| **9. 黑暗动乱** | 见 §六·七 清点 + 拍板（2026-12-30）：身份类已能力化——新增 4 条身份能力 `corpse-emperor`「尸骸仙帝」/ `slumber-site`「沉眠地」/ `not-devourable`「不可吞噬」/ `heir-kin`「裔系」；`isEmperor` / `inSlumber` / `isDevourBanned` / `isWard` 改查能力；顺手修 `isWard` 的 `heir-` 前缀失效（现在按能力）；AI 相关不补词条 | 同第 5 步 | ✅ **完成**（2026-12-30） |
| **10. 收容** | 见 §六·八：① 两座门补挂身份能力 `death-gate-door`「死境之门」/ `death-gate-spawn`「生门」；② 收割者补挂 `reaper-trail`；③ 孽蜥/蜡像锁血/瘦长鬼影/稳定锚/恐怖老人/海鳗/鸡人/死境之门 按 `type` 判的全改查能力（函数签名加 `state`，调用点同步）；④ 15 条没写 infoDepth 保持不写；规则书 256 条能力（+2） | 同第 5 步 | ✅ **完成**（2026-12-30） |
| **11. 定规矩 + 护栏** | `AGENTS.md` 加一节「机制能力化」（新机制必须先写能力、兵种表不许再加机制字段、说明文字不许写进 `describeUnit`、身份能力、环红线、不迁清单）；加一条白名单测试：兵种表出现未登记的机制字段就红（白名单随迁移只减不增） | 规矩写进 AGENTS.md；白名单测试在 `test:rules` 里跑、迁移完只剩「不迁」那几个 | ✅ **完成**（2026-12-30：`AGENTS.md` 五·四节；`test-rules.ts` 新增「兵种表：机制字段只许走能力」测试——白名单 46 字段，白名单只减不增；`__city__` 伪兵种清掉旧字段 `weak/resist/bridges`；`test:rules` 2094/0） |
| **12. 收尾** | `docs/ROADMAP.md` 指这一棒；清点表回填最终状态；`npm run ci` 一轮退出码 0 | `npm run ci` exit 0 | ✅ **完成**（2026-12-30：合并 origin/main 后 `npm run ci` 退出码 0；注释清理、文档整理、走 PR 合入 main） |
| **13. 建筑系统重构** | 用户 2026-12-30 定的下一棒：建筑（城/军营/工事/造船设施…）相关机制整理成一套——`builds` / `buildPower` / `buildCost` / `buildOn` / `produce` 等「建造」相关字段与规则**另有重构计划**。**2026-12-30 第一轮已做完「建造光环」**（§十二·二 五）：能力 `builder` + `builderPower{power,sitesPerTurn,radius}`（14 个工人挂上，核心舱 `sitesPerTurn:-1`）；删 `buildRate`/`buildPower`/`buildsFree`、不再续建；回合末由工人光环给半径内每座工地上进度（工兵死了不涨）；面板/说明改光环口径 | 同第 5 步 | ✅ **第一轮完成**（2026-12-30，`95ded64f`）；余下字段（`builds`/`buildCost`/`buildOn`/`adjacent`/`produce`）待后续 |
| **14. 海军相关（先查有没有做过）** | 用户 2026-12-30 问「海军相关我不记得有没有做了要查一下」——查证结果：**能力化这条线里海军做完了**——5e `domain` 水军能力化（`naval-surface`/`naval-underwater`，50 个水军兵种挂能力、125+ 处 `domain==='water'` 改 `isNaval`，2026-12-29）；第 7 步海军 41 兵 + 空军 18 机机制基本已能力化 + 可上舰/舰载机位（`carrier-capable`/`carrier-receiver`，2026-12-30）；飞行层 7·五 也收了（`fly-over`，2026-12-30）；§六·四 C 的包级规则（封锁/港口抢修/甲板整备/深水地形/钻井平台停产）明确不算兵种机制、不动。**没有剩的坑**——若用户指的是「海军相关的另一件重构」（比如舰船/水域规则本身），需要用户说清是哪一样 | 查证完成（结论：能力化里已做完，无遗留） | ✅ 已查（2026-12-30） |

> 规则：重构期规矩见 `AGENTS.md` 二·五；测试只盯规则不钉文案（二·二）；
> 一次只做一个模块，做完停下等人看，再继续。

---

## 二、拍板记录（用户 2026-12-29 定，别再反着改）

1. **为什么做**（用户原话的意思）：现在很多机制写死在兵种里，玩家要么看长长的「说明」、
   要么根本不知道这个兵有什么机制；另一方面写死也导致一些互不兼容的事。而「能力」有悬停提示
   （平时不占版面，需要时能塞文本给玩家看），所以**把所有机制做成「能力」，复杂机制拆成多条能力**，
   并且把这条写成规矩让后来人不要乱搞。
2. **迁移顺序**：本体兵 → 奇想 → 海军/空军 → 修真 → 黑暗动乱 → 收容。
3. **能迁移尽量迁移**；**说明文字尽量少**。
4. **粒度看具体兵种**再定（用户原话：「具体什么粒度我得看具体兵种」）。
5. **先试点原版兵种，先清点原版给用户看方案**；其它计划进文档。
6. **水军（`domain`）不是不做，是放后面做**（用户 2026-12-29 晚更新口径）：涉及面太广，排到这一轮最后。
7. **`burst`（连击）和 `splash`（溅射）是基础属性，不需要清理**。

---

## 三、原版兵种清点：现状（52 个，去掉 `__city__`）

**按类别**：战斗 24 · 建筑 18 · 经济 5 · 建造者 5。

### 3.1 机制写在哪：属于「能力」的（本来就对，不用迁）

| 能力 | 用到的兵种 |
|---|---|
| 破甲（`armor-pierce`） | 戈兵、弩兵、火枪兵、步枪兵、炮艇、铁甲舰 |
| 潜行（`stealth`） | 斥候、突击队 |
| 破城（`siege-master`） | 臼炮、坦克、火箭炮 |
| 盾墙（`shield-wall`） | 坦克 |
| 穿林（`forest-walk`） | 伐木工 |

共 12 个兵种挂了能力（有 2 个兵挂两条）。**剩下 40 个兵的机制全是字段 + 手写说明。**

### 3.2 机制写在哪：写在兵种字段上的（候选迁移）

| 机制 | 字段 | 用到的兵 | 规则层引用 | 说明区现在写的 |
|---|---|---|---|---|
| 反应射击 | `autoAttack` | 10 个（箭塔/石堡/炮台/要塞/碉堡/5 军营） | 35 处 | 手写一句 |
| 军营产兵 | `produce` + `adjacent` | 5 个军营 | — | 手写 4 行 |
| 架桥 | `bridges` + `buildOn` | 3 种桥 | 25 处 | 手写 1 行 |
| 施工（能盖什么） | `builds` + `buildPower` | 5 个建造者 | 54 处 | 手写 2 行 |
| 产金（地形收入） | `incomeByTerrain` | 10 个经济/建筑 | 7 处 | 手写一大段（按地形列数） |
| 视野遮挡 | `blocksVision` | 5 个（箭塔/石堡/炮台/要塞/碉堡） | 8 处 | **没有写**（玩家看不到） |
| 造价（建筑） | `buildCost` | 18 个建筑 | — | 手写 1 行 |
| 选址（能盖在什么地形） | `buildOn` + `adjacent` | 8 个建筑 | 4 处 | 手写 1 行 |
| 水军 | `domain:'water'` | 5 个（楼船/舢板/渡船/炮艇/铁甲舰） | 36 处 | 手写一句 — **放最后做** |
| 连击 | `burst` | 3 个（机枪队/重机枪组/装甲车） | 3 处 | 数字行 — **不迁** |
| 溅射 | `splash` | 3 个（臼炮/炮台/火箭炮） | 5 处 | 数字行 — **不迁** |

> 说明区手写的句子在 `src/core/info.ts` 的 `describeUnit` 里，45 段 `lines.push` 里的一部分。
> 迁走一个机制，对应那几行就要删掉（说明文字尽量少）。

### 3.3 完全没有机制的兵（7 个）

民兵、弓手、长枪兵、长弓手、骑士、戟兵、骠骑兵 —— 纯数字属性，**不需要能力化**。

### 3.4 试点完成后的**剩余**字段清点（2026-12-29，试点 A/B 已删 2 个字段）

试点 A 删了 `blocksVision`，试点 B 删了 `autoAttack`。原版兵种表**还剩下**这些非数字字段：

| 字段 | 干什么 | 原版用它的兵 | 扩展用它的兵 | 代码引用点 | 说明区现在写的 | 迁不迁 |
|---|---|---|---|---|---|---|
| `bridges` | 这座桥可以架在水面上（配合 `buildOn`） | 3（木桥/石桥/钢桥） | 0 | **60**（规则 + AI + 扩展） | 「架于水域或沼泽：…」 | **迁**（最大一块，见 §四·五） |
| `buildOn` | 能盖在哪种地形上 | 8（桥 3 + 军营 5） | 25 | 16 | 「只能扎在平原或丘陵上」 | 迁（和 `bridges` / `produce` 一起） |
| `builds` | 能盖哪些建筑（清单） | 5（5 个建造者） | 16 | 41 | 「可建造：…」+「施工能力 N」 | **本轮不动**（用户另有建造相关重构计划，等其方案） |
| `buildPower` | 每回合施工点数 | 5（5 个建造者） | — | — | 「施工能力 N：每回合投入工地的建造点数。」 | **本轮不动**（同上） |
| `carry` | 货舱 / 甲板（能装谁、装几个） | 1（渡船） | 19 | 7 | 「货舱：可装载相邻的任何单位（上限 2）…」 | **迁**（`hold` / `deck` 已经在 carry.ts 里读） |
| `incomeByTerrain` | 按地形产金 | 10（经济 5 + 建筑 5） | 15 | 44 | 「基础产出（金币，按所站地形）：平原 +7 · …」（一大段） | **迁**（说明区最长的一段） |
| `produce` | 军营产兵（产什么、多快、多贵） | 5（5 军营） | 9 | 3 | 「军营类：兵从营门四邻的空地出来…」等 4 行 | **迁** |
| `adjacent` | 选址要求：必须挨着水/某地形 | 5（5 军营） | 3 | 8 | 「必须紧邻水域或深水或浅流或桥」 | **迁**（和 `produce` 一起） |
| `buildCost` | 建造点数（盖这座建筑要多少点施工） | 18（全部建筑） | 38 | 3（只有 `buildCostOf` 一处读） | 「建造点数 16」 | **本轮不动**（建造相关，等用户单独重构计划） |

**已经删掉、不在剩余表里的**：`blocksVision`（试点 A）、`autoAttack`（试点 B）。

**明确本轮不动的**：`domain` 水军（放最后做）· `burst` 连击 · `splash` 溅射（基础属性）· `builds`/`buildPower`/`buildCost`（用户另有建造重构计划）。

**顺便清点说明区（`info.ts`）迁完后还剩哪些手写句**（迁走机制就删对应的）：

| 现存的说明句（模板） | 来自哪个字段 | 迁走后 |
|---|---|---|
| 「军营类：兵从营门四邻的空地出来…」等 4 行 | `produce` + `adjacent` | 删，改由能力 summary 出 |
| 「只能扎在平原或丘陵上」「必须紧邻水域或深水或浅流或桥」 | `buildOn` / `adjacent` | 删 |
| 「可建造：…（消耗整回合，范围 2 格）」「施工能力 N：…」 | `builds` / `buildPower` | 删机制句，留数字 |
| 「架于水域或沼泽：…」 | `bridges` + `buildOn` | 删 |
| 「货舱：…」「舱内单位不占格…」 | `carry` | 删 |
| 「基础产出（金币，按所站地形）：…」「相邻水域额外 +3 金」 | `incomeByTerrain` | 删，改由能力出（数字保留由 `valueLabel` 出） |
| 「造价：在这里产兵便宜 10%。」 | `produce.costScale` | 删 |
| 「建造点数 N」 | `buildCost` | **留**（纯数字） |
| 「来自『青铜时代』，造价 N」「来源：…」 | 出处 | **留**（纯数据） |
| 「基础射程 N 格。」 | 试点 B 留的数字 | **留** |

---

## 四、试点方案（先做这两个，跑完停下来给用户看）

用户 2026-12-29：`burst`/`splash` 不迁、`domain` 不碰，试点只剩「反应射击」。
补充两个同样小、同样有说服力的：

### 试点 A · 视野遮挡（`blocksVision`）——「玩家现在完全看不见的机制」

- **它的问题最典型**：规则层 8 处读 `blocksVision`（视野遮挡、AI 判断），
  但 `describeUnit` 里**一个字都没写**——玩家只能靠猜（「为什么塔后面看不见？」）。
  迁成能力后，能力词条里就有一条「视野遮挡」，悬停能看到说明。
- **改动面小**：5 个兵、8 处引用。
- **验收**：规则行为不变（老测试全绿）；面板能力词条出现「视野遮挡」+ 悬停说明。
- 字号：**1 个字段 → 1 条能力**。

### 试点 B · 反应射击（`autoAttack`）——「说明区手写句要被删掉」的典型

- **10 个兵在用、35 处引用**（规则 + AI + 面板 + 编辑器 + 关卡数据），是原版最大的一个机制字段。
- 说明区现在手写一句「反应射击与手动攻击共用目标规则和次数。基础射程 N 格，对空多算 1 格，正上方按 1 格算。」
  ——迁走后这句删掉，改由能力 `summary` 出，**说明区从此少一句**。
- **验收**：规则行为不变（老测试全绿）；说明区不再有这句手写文字；面板悬停里能读到等价的说明。
- 字号：**1 个字段 → 1 条能力**（附带「射程 / 对空 / 正上方」三个数字用 `valueLabel` 现算）。

### 试点要验证的三件事

1. 能力词条悬停里能读出原来手写说明的信息；
2. 规则行为一点不便（`test:rules` 全绿，老测试改都不改）；
3. 说明区对应的手写句能安全删掉。

### 试点的「不做什么」

- 不动 `domain`（水军）、`burst`（连击）、`splash`（溅射）。
- 不新增机制、不改任何数值。
- 不重命名现有函数（AGENTS 二·五）。

---

## 四·二、剩余字段的修改方案（2026-12-29，**先看方案、不动手**）

**通用写法（试点 A/B 验过的模板）**：每个字段一条能力，能力定义在 `src/core/abilities.ts`（核心词汇）或扩展文件；
`AbilityHooks` 加一个布尔标志（和 `blocksVision`/`reactionShot` 同款）；`hasFlag` / `FlagName` /
`statuses.grantsFlags` 三处清单各补一项；规则/AI/界面统一改查 `hasFlag(def, 'xxx')`；兵种表
`abilities: [...]` 挂上能力；删掉 `UnitTypeDef` 上的旧字段；`info.ts` 里对应的手写句删掉或只留数字；
`npm run manual` 同步规则书。

### 4.2.1 先迁哪个：按「收益 ÷ 复杂度」排

| 顺序 | 字段 | 为什么先它 | 预估引用点 |
|---|---|---|---|
| 1 | `carry`（货舱/甲板） | 用它的兵少（原版 1 个渡船，扩展 19 个），读取入口就 `carry.ts` 三个函数 → 改 3 个函数即可；说明区「货舱：…」两行可删 | 7 |
| 2 | `incomeByTerrain`（产金） | 说明区**最长的一段**（按地形列一大串数字）；读取点 44 处但集中在「读数值」 | 44 |
| 3 | `produce` + `adjacent` + `buildOn`（军营/选址） | 5 个军营 + 8 个建筑；`produce.ts` 是纯数据，读点集中 | 3 + 8 + 16 |
| 4 | `bridges` | **最大一块**：60 处引用（规则 + AI + 3 个扩展 + 架桥系统）；单独一步做 | 60 |
| 5 | `domain` 水军 | 放最后做（139 处引用，涉及面最大） | 139 |

> **本轮跳过**：`builds` / `buildPower` / `buildCost`（建造相关）——用户另有单独重构计划，等那轮方案出来再说（用户 2026-12-29 晚）。

### 4.2.2 每条能力长什么样（草案，动手前再逐字核）

| 字段 | 能力 id（草案） | name（草案） | summary（草案） | 挂在哪 |
|---|---|---|---|---|
| `carry` | `carry-hold` / `carry-deck` | 货舱 / 甲板 | 「可装载相邻的友军（上限 N），登船消耗该单位本回合行动；舱内单位不占格、不受伤且无法作战，载具被毁时一并损失。」/「可停放 N 架舰载机（起降半径 N 格）。」 | 渡船 · 运输机 · 航母等 |
| `incomeByTerrain` | `terrain-income` | 地形产金 | 「按所站地形产金：平原 +7 · 森林 +3 · …；相邻水域额外 +3 金。」 | 5 个经济 + 5 个建筑 |
| `produce` | `barracks`（或 `produce`） | 军营 | 「每回合从营门四邻的空地出兵；按自己的时代等级出兵。」 | 5 个军营 |
| `adjacent` | `needs-water` 等 / 或 `placement` | 选址要求 | 「必须挨着水域或深水或浅流或桥。」 | 5 个军营 + 8 个建筑 |
| `bridges` | `bridge` | 架桥 | 「架在水域或沼泽上：敌我均可通行与停留，舰船可从桥下通过；被毁后复原为水域或沼泽。」 | 3 种桥 |

> ⚠️ 能力名/文案是草案，逐条对照现有 `info.ts` 的文字再定，别凭空改写。
> ⚠️ 带**数字**的（上限 N / 半径 N / +N 金 / 施工 N 点 / 产兵便宜 N%）用 `valueLabel` 现算，
> 和 `ability.valueLabel` 现有 12 处用法一致（同一个兵身上的数值不同就现算）。
> ⚠️ `incomeByTerrain` 的 summary 里**不写具体数字**（每张地形的数不同），数字用 `valueLabel` 出。

### 4.2.3 建造相关（`builds` / `buildPower` / `buildCost`）本轮不动

用户 2026-12-29 晚说：**建造点数和建造能力相关单独有重构计划，这轮能力化先不碰**，
等那轮详细方案出来。所以 `builds`（能盖哪些建筑）、`buildPower`（每回合施工点数）、
`buildCost`（建造点数）这三个字段保留原样，`info.ts` 里对应说明句也保留。

### 4.2.4 迁移时的动作清单（每迁一个字段都照这个走）

1. `abilities.ts`（或扩展文件）加能力定义（id / name / summary / group / hooks）。
2. `ability-hooks.ts` 的 `AbilityHooks` 加布尔标志（能放得下就放布尔；放不下就用结构化字段）。
3. `ability-registry.ts` 的 `hasFlag` 白名单 + `rules.ts` 的 `FlagName` + `statuses.ts` 的
   `grantsFlags` 三处各补一项（**三处都要，少一处就 `tsc` 红**）。
4. 规则/AI/界面里的读取点改成 `hasFlag(def, 'xxx')`（`rules.ts` 有 `hasFlagOn(s, u, 'xxx')` 现成）。
5. 兵种表：`xxx: ...` 删掉，改 `abilities: [..., 'xxx']`。
6. `types.ts` 删字段（留一行注释说明它迁到哪条能力）。
7. `info.ts` 删对应的手写句（数字行留）。
8. 测试里按字段写的用例改成按能力写（守规则，不钉数值）。
9. `npm run manual` 重新生成规则书（能力表 + 兵种表特性列会自动带上）。

### 4.2.5 这一轮**不迁**的（明确）

| 不迁 | 原因 |
|---|---|
| `domain` 水军 | **放最后做**（用户 2026-12-29 晚：不是不做，是放后面），139 处引用 |
| `burst` 连击 / `splash` 溅射 | 用户 2026-12-29 定：是基础属性 |
| `builds` / `buildPower` / `buildCost` | 用户另有建造相关重构计划，本轮不动 |
| 纯数字列（攻/血/甲/移/射/视野/造价/时代/类别） | 不是机制 |

---

## 五、说明文字的处理口径（建议，待用户确认）

`describeUnit` 现在把机制文字和数字混在一起输出。建议分两类：

- **删**：机制解释句（「水军：仅在水上行动…」「飞行：可飞越…」「架于…：敌我均可通行…」等），
  改由能力 `summary` 出。一句机制只在一个地方写。
- **留**：纯数值/出处行（「来自「青铜时代」，造价 50」「建造点数 16」「可建造：…」），
  它们不是机制、是数据。

---

## 六、后续批次

| 批次 | 范围 | 状态 |
|---|---|---|
| 奇想 | 见 §六·一 清点 + §六·二 计划（2026-12-30 拍板） | 清点完成、**计划已定、未开工** |
| 海军 / 空军 | 见 §六·四 清点（2026-12-30）：已完成——能力已基本能力化，上舰白名单改能力（carrier-capable / carrier-receiver）；飞行层挪到 §九（收容包之后）；footprint 是属性不迁 | ✅ 完成（2026-12-30） |
| 修真 | 见 §六·六 清点（2026-12-30）：身份/流派/灵矿/produceNear 已能力化（+8 条能力）；体修误挂已修 | ✅ 完成（2026-12-30） |
| 黑暗动乱 | 见 §六·七（2026-12-30）：身份类已能力化（4 条新能力），`isWard` 前缀 bug 已修；AI 相关不补词条 | ✅ 完成（2026-12-30） |
| 收容 | 见 §六·八（2026-12-30）：两座门挂身份能力 + 收割者补 `reaper-trail` + 按 type 判改查能力 | ✅ 完成（2026-12-30） |

### 六·一、奇想清点（2026-12-30，**先看方案、未开工**）

奇想包 84 个兵种，散布在 `src/core/fantasy/packs.ts`（3982 行）。**能迁的字段都在
兵种表的其它字段上，不在 `abilities` 上**——这和本体一样：机制 `x` 写在 `UnitTypeDef` 上。

**已有能力**（本来就对、不用动）：67/84 个兵有 `abilities`，共用 46 条奇想能力
（`summoner` 召唤 / `split` 分裂 / `fly-over` 飞行 / `element-mastery` 属性精研…）。
**还要迁的是剩下 15 个字段里的「机制」**——分四类：

#### A. 机制字段：只有奇想（+ 少数包）用，能整条迁

| 字段 | 干什么 | 奇想用量 | 全仓用量 | 引用点 | 说明区手写句 |
|---|---|---|---|---|---|
| `hero` | 英雄：同方场上限 1 个、首次招募要付解锁金 | 12 | 12 | **52** | `info.ts:214` |
| `unlockCost` | 英雄解锁金（和 `hero` 合成一条能力） | 12 | 12 | 1 | 同上 |
| `skills` | 英雄天赋技能（技能数组：如 `forest-tide`） | 13 | 36 | 走 `skillsOf` | 面板技能按钮（不手写） |
| `summonedOnly` | 只能靠召唤登场，不能城市生产 | 10 | 70 | **43** | `info.ts:217` —— **不做成能力**（2026-12-30 用户定） |
| `summon` | 召唤：每 N 回合在相邻空格召 1 个（魔/骨/幻影） | 5（全部挂了 `summoner` 能力） | 5 | 18 | `info.ts:186-192` |
| `splitInto` | 阵亡分裂目标（挂了 `split` 能力） | 2 | 2 | 1 | `split` 能力已出 |
| `mergeInto` | 合成目标（大史莱姆→牢大） | 1 | 1 | 2 | 无 |
| `hatch` | 孵化：N 回合后变 X | 1 | 1 | 4 | 无 |
| `obstacle` | 障碍：自己人也过不去（土墙） | 1 | 12（era-arms 10） | 3 | 无 |
| `decays` | 每回合自损 N 血（土墙 5） | 1 | 1 | 2 | `info.ts:218` |
| `ammo` | 弹药 N 发：耗尽后魔法段归零、射程→1（炼金术士） | 1 | 1 | 8 | `info.ts:185` |

#### B. `traits`：魔法属性（21 魔攻 / 16 魔抗 / 22 属性）**写在字段里、不在能力里**

`traits` 是通用数据袋（`fantasy-core:magicAtk` / `magicRes` / `element` / `weak` / `resist` / `cycle`），
**不是奇想私有**——`v10` 存档迁移把旧的 5 个魔法字段全搬进它，修真也用它。所以不能当
「奇想字段」直接改成能力。

处理方案见 §八 的三个选项（拍板前不动）。

#### C. `flight` + `layer`：**全仓 52 个飞行兵都没走能力**

`flight: true` 全仓 52 个兵（奇想 14 + 海军空/修真/时代军备/黑暗动乱/收容/未来…），
`layer: 'air'` 全仓 56 个（其中 4 个海军是 `underwater`，2 个是别的原因）。
`rules.airLayer(def)` 的三条判据是 `layer === 'air' || flight === true || hasFlag(def,'airLayer')` ——
**能力 `fly-over` 的 `hooks.airLayer` 早已存在**（能力 ID `fly-over`，名字「飞行」），
但现在**一个兵都没挂**（全仓 52 个 `flight` 兵里 0 个有 `fly-over` 能力）。
所以 A/B 两案：迁成能力 = 把 `flight: true` 换成 `abilities: [..., 'fly-over']`、
`layer: 'air'` 也可能一并删掉（`airLayer` 就是答案）——**但面很大**（52 个兵 + `layer` 有其它语义，
不能一刀切），已挪到 §九 单独一步（收容包之后做）。

#### D. 不是机制（不需要迁）

- `traits` 里的纯数字属性（魔攻/魔抗/属性/弱点/抗性）——**是数据，不是开关**（同 `incomeByTerrain` 的处理：数值留在数据里，加一条能力只是给玩家看）。
- `burst` / `splash` / `splashLine`（数值/基础属性，用户定：不迁）。

### 六·二、修改方案（2026-12-30 拍板，见 §六·三 决定记录）

**按「收益 ÷ 复杂度」排：**

| 顺序 | 字段 | 能力 id（草案） | name（草案） | summary（草案） | 挂哪些兵 |
|---|---|---|---|---|---|
| 1 | `hero` + `unlockCost` | `hero` | 英雄 | 「同方场上限 1 个；首次招募需支付 N 金解锁，此后永久开放。」（`valueLabel` 现算 N） | 12 个英雄 |
| 2 | `summon` | `summoner`（**已存在**） | 召唤 | 现在的 `summoner` 能力已有；`info.ts` 那句可删（能力 summary 已出） | 5 个（全已挂） |
| 3 | `hatch` | `hatch` | 孵化 | 「经过 N 回合孵化成 X。」 | 1（魔龙卵） |
| 4 | `splitInto` / `mergeInto` | `split`（**已存在**）/ `merge` | 分裂 / 合成 | `split` 能力已有；`mergeInto` 新建「合成」 | 2 + 1 |
| 5 | `obstacle` | `obstacle` | 阻挡 | 「自己人也无法通过。」 | 12（土墙 + era-arms 10 + 1） |
| 6 | `decays` | `decays` | 自损 | 「每回合自损 N 点生命。」 | 1（土墙） |
| 7 | `ammo` | `ammo` | 弹药 | 「弹药 N 发，耗尽后魔法段归零、射程降为 1。」 | 1（炼金术士） |

**不做成能力**（2026-12-30 用户定）：`summonedOnly`（仅可召唤）——保持字段；
`skills`（英雄天赋技能）——保持字段（它已是面板上的技能按钮）；
`flight` + `layer`（飞行）——放后面单独一步、和海军/空军那批一起做；
`traits` 里的魔法属性（魔攻/魔抗/属性…）——先不加能力（数值留在 `traits`，`magic-fields.ts` 已有统一读数）。

**说明区口径**（按 §五）：`info.ts` 里 `hero` / `decays` / `summon` / `ammo` 这几句手写句删掉，
改由能力 `summary` 出（`valueLabel` 现算数字）。`summonedOnly` / `skills` 不动。

### 六·三、决定记录（2026-12-30 用户拍板）

1. **`summonedOnly` 不做成能力**（用户原话：「'只能靠召唤登场'就不用做成能力了」）——保持普通字段，说明句也留着。
2. **`flight` + `layer`（全仓 52 个飞行兵）放后面单独一步**，和海军/空军那批一起做，不混进奇想。
3. **`traits` 里的魔法属性先不加能力**（数值留在 `traits`，`magic-fields.ts` 已有统一读数）。
4. **`hero` + `unlockCost` 合并成一条能力**（一条「英雄」、`valueLabel` 现算解锁金）。
5. **`skills`（英雄天赋技能）不动**（它已是面板上的技能按钮，不是「机制」）。

### 六·四、海军 / 空军清点（2026-12-30，**先看方案、未开工**）

海军 `src/core/naval-packs.ts` **41 个兵**（38 船 + 3 建筑：`nv-dock` / `nv-shipyard` / `nv-naval-yard`；
另有 1 个 `nv_oil_platform` 是经济建筑）；空军 `src/core/air-packs.ts` **18 个兵**（18 架飞机）。

**先说结论：这一批和奇想不一样——大部分机制已经能力化了。**
海军 11 条能力（岸轰 / 布雷 / 扫雷 / 反潜 / 潜航 / 对地 / 区域防空 / 海上补给 / 潜母 / 旗舰 / 远洋补给）
和空军 6 条能力（制空 / 对地攻击 / 反舰 / 隐身 / 空中指挥 / 电子压制）**都在各自包的
`Expansion.abilities` 里**，兵种表的 `abilities` 也基本挂齐了。**没迁的主要是三类**：
① 全仓飞行层（`flight` + `layer`，52 个兵）；② 航母起降的「上舰白名单」；③ 包级规则
（封锁 / 港口抢修 / 甲板整备 / 深水地形）——那是**规则**不是兵种机制，不算这条线的活。

#### A. 兵种字段：**只剩飞行层**（`flight` + `layer: 'air'`）

18 架飞机**全部**写 `...AIRFRAME = { layer: 'air', flight: true }`（`air-packs.ts:167`），
**18 个兵一挂 `fly-over` 能力的都没有**；`fly-over`（名字「飞行」）在 `abilities.ts` 里
早就写好（`hooks: { crossesWater: true, airLayer: true }`）。全仓 `flight: true` 52 个兵
（奇想 14 + 海军空军 18 + 修真/时代军备/黑暗动乱/收容/未来…），`layer: 'air'` 56 个。
这一步就是进度表的 **7·五**。**面很大**，单独一步做。

#### B. 航母「上舰白名单」：`CARRIER_CAPABLE`（`air-packs.ts:510`）

能上舰的飞机是一份**写死的 Set**：
`af_naval_plane` / `af_jet` / `af_attack_jet` / `af_awacs` 四个。
`AIRWING_OPS.canBoard` 只认这份名单（`air-packs.ts:564`）。
**这是机制**（「这架飞机能不能停航母」），但现在既不是能力、也没有任何容量/条件参数。
候选做法：给能上舰的兵挂一条 `carrier-capable`（或 `carrier-board`）能力，
`canBoard` 改成 `hasAbility(plane, 'carrier-capable')`。**未拍板——等用户定**。

#### C. 包级规则（不是兵种机制，本轮不动）

| 机制 | 在哪 | 为什么不算兵种机制 |
|---|---|---|
| 封锁（敌船贴城，每城 −8 金 / 封顶 −24） | `naval-packs.ts` `modifyIncome` | 扩展开关的规则，不是某条船的属性 |
| 港口抢修（贴自家城的水面单位 +4） | `naval-packs.ts` 共享函数 `portRepair` | 同上（任何水面单位都吃） |
| 甲板整备（航母上的飞机每回合回一半血） | `naval-packs.ts` `deckUpkeep` → 空军 `onDeckTurnStart` | 同上（任何有甲板的船都吃） |
| 深水地形 `deep`（`owner: 'naval'`） | `naval-packs.ts` `terrainDefs` | 地形定义已归扩展（R1 重构做完） |
| 造船设施挂进工程兵的 `builds` | `attachShipyards` | 建造相关 → 用户另有重构计划 |
| 钻井平台敌舰贴着就停产 | `platformYield`（`modifyYield`） | 扩展规则；**没有能力词条**——玩家在面板上只能看到「地形产金」 |

#### D. 不是机制（不迁）

- `burst`（连击：`nv_frigate` 1 艘，=2）/ `splash`（溅射：5 艘）——基础属性，用户 2026-12-29 定不迁。
- `carry` 数值（货舱容量 / 机位 / 起飞半径）——能力参数，开关已由 `carry-hold`/`carry-deck` 管。
- `buildCost` / `buildOn`（3 个造船设施 + 钻井平台）/ `incomeByTerrain`（钻井平台）——
  数值参数，开关在 `placement` / `terrain-income` 能力里。
- `footprint`（占地边长）——**是属性，不做成能力**（2026-12-30 用户定）。全仓统一一种写法：
  海军的舰队航母 / 航空母舰写 `footprint: 2`（2×2），收容包的海鳗写 `footprint: 3`（3×3），
  修真的法相天地、太空站/月面定居点/发射井等也是这个字段。`info.ts` 统一出「占地 N×N」。

#### E. 已经对、不用动

- 海军 11 条能力全在 `Expansion.abilities`：`nv-shore-bombard` 岸轰 / `nv-mine` 水雷 /
  `nv-sweep` 扫雷 / `nv-asw` 反潜 / `nv-lay-mines` 布雷 / `nv-submerge` 潜航 /
  `nv-surface-strike` 对地 / `nv-aa-cover` 区域防空 / `nv-fleet-repair` 海上补给 /
  `nv-sub-tender` 潜母 / `nv-fleet-oiler` 远洋补给 / `nv-fleet-command` 旗舰。
- 空军 6 条能力全在 `Expansion.abilities`：`af-superiority` 制空 / `af-ground-strike` 对地攻击 /
  `af-anti-ship` 反舰 / `af-stealth` 隐身 / `af-command` 空中指挥 / `af-jam` 电子压制。
- 41 艘船 38 艘挂 `naval-surface`（潜艇两条都挂），3 个造船设施挂 `camp`+`placement` —— 这一半已经对齐。

**要用户拍板的**：① ~~飞行层（7·五）~~ **已定（2026-12-30）**：牵涉面很广（其他扩展包也有飞行），
**放后面一起做**，不跟着海军/空军这一批走，放到收容包之后（计划见 §九）；② ~~航母上舰白名单~~ **已定并已做完（2026-12-30）**：
做成两条能力——「可上舰」（`carrier-capable`，挂 4 架飞机）+「舰载机位」（`carrier-receiver`，挂 5 艘带甲板的船），
`canBoard` 改查能力，`deckSpecOf` 要求 `carrier-receiver`；③ ~~`footprint: 2`~~ **已定（2026-12-30）**：
**是属性，不做成能力**——它就是全仓统一的 `footprint` 字段（收容包海鳗是 3×3，也是同一个字段），面板统一写「占地 N×N」。

### 六·六、修真清点（2026-12-30，**已定并已做完**）

修真包 **35 个兵**（`src/core/cultivation/units.ts`，6 支修士 + 3 个建造工 + 1 个阵师×3阶 + 14 个建筑 + 4 件法器 + 4 个召唤物）。
另有 **19 条能力**（`cultivation/abilities/index.ts` 的 `CULTIVATION_ABILITIES`：16 个具名 + 3 个丹药）、**71 门法术**（`skills/` 里 `defineSpellSkill` 的调用数）、
**~50 条技能**（`SkillDef`，在 `skills/` 下自注册）。

**结论：修真包不是"一团散沙"——它自己就有一套能力体系。但要先分清它的三层。**
和前面几批最大的不同：修真的很多机制**不在兵种表字段上**，而在
① 能力（`abilities/`，19 条）② 技能（`skills/`，约 50 条 `SkillDef`）③ 法术（`spells.ts` 注册表，71 门）
④ 身份判定（`identity.ts`，按兵种 id 判修士/剑修/体修/魔修/魂修/法器）。

#### A. 已经做成能力的（19 条，本来就对）

`spirit-aura` 灵田灵气滋养 · `body-ward` 金刚不坏 · `spirit-ascension` 灵体道果 ·
`defier-of-heaven` 逆天者 + `wan-xie-bu-qin` 万邪不侵（境界解锁）· `anomaly`（旧「异象」能力，老档兼容）·
`formation-kill` 杀伐阵 / `formation-seal` 封印阵 / `formation-guardian` 守御阵 ·
法器 7 条：`artifact-spirit` 器灵 / `warm-nourish` 温养 / `artifact-sword-qi` 剑气环 / `artifact-stone-ward` 石印护 /
`artifact-fire-qi` 火气环 / `artifact-chill` 寒水镜减速 / `artifact-sunder` 赤炎珠熔甲 ·
丹药 3 条：`pill-healing-pill` / `pill-spirit-pill` / `pill-ward-pill`。

**这些能力挂在兵种表 `abilities` 上**（法器 4 件、灵田、体修、散灵台、三个阵、三个炉子、宗门、藏经阁、
静心阁…）；**境界解锁的能力走 `extraAbilities`**（逆天者 / 灵体道果 / 万邪不侵）。

#### B. 还没做成能力、但明显是「兵种机制」的（候选）

| # | 机制 | 现在写在哪 | 谁在用 | 候选做法 |
|---|---|---|---|---|
| 1 | **「修士」身份** | `identity.ts` 的 `CULTIVATOR_IDS`（6 个 id）+ `isCultivatorUnit`（60 处引用） | 6 支修士 | ✅ **已完成**：能力 `cultivator`「修炼者」（用户 2026-12-30 定：身份也做） |
| 2 | **「法器」身份** | `artifact: true` 字段（`isArtifactDef`） | 4 件法器 | ✅ **已完成**：能力 `artifact`「法器」；`artifact` 字段已删 |
| 3 | **剑修流派系数** | `isSwordCultivatorType`（`stats.ts` 的 `swordMul`、`SWORD_BASE_MUL`、`progression.ts` 打坐减半、`hooks.ts`） | 剑修 1 个兵 | 是一个"身份 → 系数"的硬编码。可改成能力数值（`swordMul` 现读 `hasAbility` + 常量）。**看用户** |
| 4 | **体修流派系数**（攻 ×1.1 / 真元·移动·射程 ×0.5） | `isBodyCultivatorType`（`stats.ts` 5 处） | 体修 1 个兵 | 同上 |
| 5 | **魔修**（打坐只给 1 点、击杀经验翻倍） | `isBloodCultivatorType`（`progression.ts` 2 处、`stats.ts` 1 处） | 魔修 1 个兵 | 同上 |
| 6 | **魂修**（化灵不吃灵体削弱） | `SOUL_MASTER_IDS`（`identity.ts`）+ `isSoulMasterType` / `isSoulMasterSpirit` | 魂修 1 个兵 | 同上 |
| 7 | **灵体削弱**（攻 ×0.1、甲 ×10、移 ×1.2） | `stats.ts` 的 `SPIRIT_*_MUL` + `isWeakenedSpirit` | 灵体 | 同上（按"是不是灵体且不是魂修"判） |
| 8 | **神兵/灵体的寿元（天人五衰）** | 能力 `defier-of-heaven` 里（已有） | — | 已做成能力 |
| 9 | **灵矿每相邻高山 +2 灵石** | `hooks.ts` 里 `UNIT_IDS.SPIRIT_MINE` 按 id 判 | 灵矿 1 个 | ✅ **已完成**：能力 `mine-mountain-bonus`「高山灵矿」 |
| 10 | **炼器炉的产物/产地门槛**（`produceNear`） | 数据字段 `produceNear`（核心已有，和 `produce`/`placement` 同族） | 4 件法器 | ✅ **已完成**：能力 `produce-near`「产地要求」（放修真能力表）；数值仍在 `def.produceNear` |
| 11 | **阵法三件的机制** | `formation-*` 能力已有 | — | 已做成能力 |
| 12 | **众妙之门 / 魂灯 / 替劫灵身 / 化身** | `custom` 里的标记（`hunDeng`、`cloneOf`）+ `hooks.ts` 的 `onUnitKilled` 走法 | 4 个召唤物 | 是"召唤物的特殊绑定"，不在兵种表；**多数是法术效果，不是兵种机制** |

#### C. 不是兵种机制、不走能力化的

- **法术**（71 门 `SkillDef`，`skills/*.ts` 走 `spell-kernel.ts` 数据行）——它们是"技能"，不是能力（用户 2026-12-30 早定：`skills` 不动，见 §六·三 第 5 条）。
- **技能**（50 条 `SkillDef`：剑气纵横、血祭、御空、泉涌、散灵台释放灵气、传送…）——同上，**技能不是能力**。
- **境界加成**（`stats.ts` 的 `realmAtkFor` 等）——是"属性计算"，不是"机制开关"。
- **灵力**（`mana.ts`）、**灵气场**（`qi-field.ts`）、**寿元/修炼经验**（`progression.ts`）——系统规则，不是某个兵种的开关。
- **丹药/藏书/法器物品**（`pills.ts`、`spells.ts` 的 `BOOK_ITEMS`、`artifacts.ts`）——物品层，已能力化/已并表。
- **宗门招募、藏经阁/静心阁/炼丹炉的选址**——已经是 `camp` / `placement` 能力（`sect.ts` 走 `produceBlocked` 钩子，是规则不是机制）。
- **阴影乱流地形**（`terrainDefs`，`owner: 'cultivation'`）——R1 地形重构已归扩展，不是兵种机制。

#### D. 一个 bug 顺手记下来（不是能力化，但清点时看到）

`body-cultivator`（体修）的 `abilities` 在 v20 迁移里**多挂了 `camp` 和 `placement`**（`5afb0b5f` 那次批量加能力时误加），
但它没有 `produce` / `adjacent` / `buildOn` 数据——这两个能力对它不生效（`isProducer` 查 `produce`，`adjacentRequirementOf` 查 `adjacent`），
只在面板上多出两个不相关的词条。**待用户定：清掉（改回 `abilities: ['body-ward']`）还是留**。这是全仓唯一一个"能力与数据不匹配"的修真兵种。

#### E. 拍板 + 做完（2026-12-30 用户定：**「身份也做」+「其他几个也都做」**）

五项全做：

1. **身份**：新增 `cultivator`「修炼者」能力（6 支修士 + 灵体挂）与 `artifact`「法器」能力（4 件法器挂），
   `isCultivatorDef` / `isArtifactDef` 改查能力；`CULTIVATOR_IDS` 旧名单已删、`UnitTypeDef.artifact` 字段已删。
   `identity.ts` 的判定函数改收 `def`（`isSwordCultivatorType` 等从 `type: string` 改 `def: UnitTypeDef`）；
   靠 `type` 的调用点（`stats.ts` 的 `realmAtkFor / trueDamageOf / moveModifier / RangeModifier / swordMul / drillConvOf`、
   `getExpGrowth`、`digestDrill`、`blastDamage` / `boltDamage` 等）加 `def?` 参数，调用方传 `state.unitTypes[u.type]`。
2. **流派**：4 条能力 `cultivator-sword`「剑修」/ `cultivator-body`「体修」/ `cultivator-blood`「魔修」/ `cultivator-soul`「魂修」
   （id 带 `cultivator-` 前缀，避开与兵种 id 撞名）。魂修灵体化后把 `cultivator-soul` 写进 `extraAbilities`（`isSoulMasterSpirit` 查它）。
3. **灵矿高山加成**：`mine-mountain-bonus`「高山灵矿」能力；`hooks.ts` 的 `modifyYield` 改 `hasAbility(..., 'mine-mountain-bonus')`。
4. **`produceNear`**：`produce-near`「产地要求」能力（**放在修真能力表**——「能力各归各家」测试说只有 cultivation 用），
   `rules.ts` 校验与 `info.ts` 说明都要求 `hasFlag(def, 'produceNear')`。
5. **体修误挂**：已清（`['cultivator', 'cultivator-body', 'body-ward']`）。

老存档：`refreshStockUnitRules` 按旧名单补 `cultivator` + 流派能力、按 `artifact`/`produceNear` 旧字段补 3 条能力。
规则书：250 条能力（+8）。验证：tsc 0、test:rules 2093/0、test:ui 530/0。

### 六·七、黑暗动乱清点（2026-12-30，**已定并已做完**）

黑暗动乱只有一个大文件 `src/core/dark-turmoil-packs.ts`（8648 行），**27 个兵 + 41 条能力**，
能力全部在 `DARK_TURMOIL.abilities`（`Expansion.abilities`）里、兵种表 `abilities` 也挂齐了。

**先说结论：这一包是「本来就能力化」的样板**——连暗蚀/暗影这种数值都走 `traits` 而不是字段；
**没做成能力的地方主要是「身份」**：谁是仙帝、谁是裔系、什么不能吞、什么算仆从、谁该被护着，
全靠**写死的兵种 id 判断**。**真正一个能力都没有的只有 1 个兵**：沉眠地 `slumber-site`
（只有「挨打的建筑」属性，没有词条）。

#### A. 已经做成能力的（41 条，对照 `Expansion.abilities`）

| 系列 | 能力（id = 名字） |
|---|---|
| 影系 | `shadow-possess` 暗影侵蚀 · `shadow-spawn` 化影 |
| 血系 | `blood-clot` 化血 · `blood-siphon` 汲取 · `blood-infect` 侵染 · `blood-grow` 增生 |
| 骨系 | `bone-seek-body` 寻躯 · `bone-revive` 复苏 · `bone-airborne` 腾空 · `bone-assemble` 拼装 · `bone-transmute` 点化 · `bone-dissolve` 解离 |
| 蝗/茧/诡异 | `locust-breed` 繁殖 · `locust-cocoon` 结茧 · `cocoon-ascend` 升华 · `shadow-breath` 暗影呼吸 · `unnamable-formless` 无形 |
| 仆从 | `break-lineage` 断传承 · `dull-wit` 痴愚 · `leave-food` 留食 · `shadow-drive` 暗影驱动 |
| 傀儡/勾魂/血医 | `wreck-revive` 重启 · `weaken-cry` 衰鸣 · `puppet-craft` 傀儡制造 · `shadow-stalk` 暗影潜行 · `soul-hook` 勾魂 · `blood-aura` 增生光环 |
| 裔系 | `heir-withdraw` 避城 · `scorn-city` 不据城 · `kindred-convert` 归附 · `heir-summon-descendant` 传裔 · `heir-summon-offspring` 衍嗣 |
| 帝/碑/罐 | `transcend` 超脱 · `knowledge-pollution` 知识污染 · `dark-source` 黑暗之源 · `lineage-well` 衍脉 · `swift-aging` 加速衰老 · `emperor-cycle` 出山 |
| 衰败 | `decay-3` / `decay-4` / `decay-5`（工厂生成，5 个炮灰按血量分档；规则书合并成一条「衰败」） |

**这批 41 条里没有共享核心能力、没有 `fly-over`**（飞行层 7·五 见 §九），
但 **`flight: true` + `layer: 'air'` 有 9 个兵**（仙帝 / 暗影 / 影主 / 黑蝗 / 诡异 / 暗影卫 /
勾魂使 / 子嗣 / 红尘仙），跟着 §九 一起做。

#### B. 还在按兵种 id 硬判的（**真正的候选**）

| # | 机制 | 现在怎么写 | 谁在用 | 候选能力 |
|---|---|---|---|---|
| 1 | **尸骸仙帝身份** | `isEmperor(u) = u.type === EMPEROR` + 9 处 `u.type === EMPEROR` 硬判 | 出山/回巢、白骨遗言、面板「正在沉眠地休整」 | `corpse-emperor`「尸骸仙帝」——一条身份能力 |
| 2 | **裔系** | `isWard(u) = u.type === EMPEROR \|\| u.type.startsWith('heir-')` | 血医的「护的人」（仙帝 + 裔系） | 可拆成 `ward`「守护对象」或沿用「裔系」能力 |
| 3 | **不能吞噬** | `isDevourBanned = FUNERARY_URN \| IMPERIAL_STELE \| SLUMBER` | 吞噬技能（弃置/禁止目标） | `not-devourable` 之类（或「来历」身份） |
| 4 | **沉眠地** | `s.type !== SLUMBER`（5 处：出山/衰老判「在不在沉眠地附近」） | 加速衰老、出山判据 | 是否要 `slumber-site` 能力（建筑身份） |
| 5 | **仆从 / 怪异**（听不听指挥） | `aiAutonomy` 数值 + `aiProfile`，按兵种数据；**没有能力词条** | 规则书手写「怪异 / 仆从」两类 | 和第 1 条是同一个问题：能不能挂一条「怪异 / 仆从」能力来表达 |
| 6 | **血核 / 血肉 / 蚀影 等按 id 找** | `u.type === FLESH`（AI 里 4 处）、`u.type === BLOOD_CORE`（1 处）、`u.type === SHADE`（1 处） | 血系 AI 的配对判断 | 这些是「AI 配对」，不是兵种机制；倾向**不做** |

#### C. 数值在 `traits`、不是字段（本来就对，不用迁）

- 暗蚀 `traits['dark-turmoil:erosion']` + `DARK_TURMOIL.hooks.extraTrueDamage`（外挂式真伤，非能力）——**2026-12-14 已从能力改成扩展钩子**，别改回去。
- 暗影 `traits['dark-turmoil:shadow']`（`shadowRadiusOf` 三态：`undefined` 不投 / `0` 只投脚下 / `n` 半径 n）。
- 寿元 `AGING` 表（仙帝 200/140、红尘仙 160/120）——`SWIFT_AGING` 能力里 `AGING[self.type]` 取。
- `DECAY_OF`（蚀影 3 / 暗影 4 / 淤血 4 / 骸骨 4 / 血肉 5）——`decayAbility(n)` 工厂生成。

#### D. 不是兵种机制的（这轮不动）

- 包级规则：`DARK_TURMOIL.hooks` 里的 `onTurnStart`（衰老 / 读碑清算 / 勾魂）`onMatchStart`（铺暗影）、`onTurnEnd`（重铺暗影 / 凝结）、`onUnitKilled`（超脱召回）。
- 技能：`soul-devour` 吞噬、`shadow-step` 暗影跳跃（`skills` 用户 2026-12-29 定不动）。
- `AI`（`unitAi` 21 个 profile）、`manualNotes`、`manualDiagram`。
- `summonedOnly`、`aiAutonomy`、`aiProfile`（兵种数据字段，和 H 之前一样不算机制）。

#### E. 拍板 + 做完（2026-12-30 用户定：**AI 相关不用能力词条，其他按倾向来**）

做了 4 条**身份能力**（都在 `DARK_TURMOIL.abilities`，`hasAbility` 查）：

| 能力 | 挂给谁 | 替换的硬判 |
|---|---|---|
| `corpse-emperor`「尸骸仙帝」 | 尸骸仙帝 1 个 | `isEmperor`、`u.type === EMPEROR` 9 处（出山/遗言/面板/AI 找仙帝） |
| `slumber-site`「沉眠地」 | 沉眠地 1 个 | `inSlumber`、`u.type === SLUMBER`（找沉眠地 3 处） |
| `not-devourable`「不可吞噬」 | 骨灰罐 / 成帝碑 / 沉眠地 3 个 | `isDevourBanned`（吞噬技能 + AI 吃人） |
| `heir-kin`「裔系」 | 眷属 / 后裔 / 子嗣 3 个 | `isWard` 的 `startsWith('heir-')`（**这个判断原来永远不成立**——裔系 3 个兵 id 是 `kindred`/`descendant`/`offspring`，都不是 `heir-` 开头，血医只护仙帝不护裔系——顺手修了） |

判定函数改成收 `state` 查 `state.unitTypes[type]` 的能力：`isEmperor(state, u)`、`isDevourBanned(state, type)`、`isWard(state, u)`；
`inSlumber` 内部改 `hasAbility(state.unitTypes[s.type], 'slumber-site')`。超脱召回按 `not-devourable` + `transcend` 找骨灰罐、
成帝碑按 `knowledge-pollution` 找。

**没做的（用户定）**：
- **仆从 vs 怪异**（`aiAutonomy` 那种听不听指挥）——**AI 相关，不补能力词条**；
- **血系 AI 按 id 配对**（影主→血核、血肉→蚀影）——AI 逻辑，不做；
- **9 个 `flight`/`layer: 'air'` 兵**跟着 §九 飞行层一起做。

规则书：254 条能力（+4）。验证：tsc 0、test:rules 2093/0、test:ui 530/0。

**2026-12-30 晚补：探针 4 项失败已修**（`probe-dark-turmoil` → **全部通过**）。四项都是探针自己的建局/口径问题，不是规则坏：
① `arena()` 只给 A 摆兵 → 默认胜负「清光敌方单位」第一次 `END_TURN` 就判 A 赢 → 给 B 也摆一个兵；
② 衰败老死用例同样补 - B 的兵；
③ 勾魂用例 victim 放 (10,13)、离暗影最深处 (10,10) 3 格，militia 移动力 2 够不着 → 放 (10,11)；且勾魂在「被拉单位自己回合开始」结算（2026-12-22 改的），用例要 `endTurnOf(…, 'B')` 而不是 `'A'`；
④ 裔系撤离期按 `seatTurn` 算（2026-12-18 C7），用例还在比 `turn` → 改比 `seatTurn.B`。

---

### 六·八、收容物清点（2026-12-30，**已定并已做完**）

收容包 `src/core/containment/`：**29 个文件夹**（27 只收容物 + `common/` + `dawn-time`/`halving`/`normal`/`death-end` 4 条子规则）、
**173 个 ts 文件、17456 行**。装配清单在 `containment/index.ts` 的 `CONTAINMENT_MODULES`（26 个模块）+ `CONTAINMENT_SUB_RULES`（4 条世界规则）。

**包的口径本来就是「所有机制都用能力」**（README 顶部总原则：信息深度裁决挂在能力上，机制不挂能力就没法比深度）。
逐项清点后：**大面已经做到**，剩的是「一些地方还在按兵种 id 判」+「收割者没挂能力」+「15 条能力没写 infoDepth」这几个漏网。

#### A. 收容包贡献了什么（数量）

| 形态 | 数量 | 说明 |
|---|---|---|
| 兵种 `units` | **15** | 雕像 / 增殖蜡像 / 恐怖老人 / 不灭孽蜥 / 否决人类 / 卵 / 瘦长鬼影 / 巨型海鳗 / **收割者** / 现实稳定锚 / 可移动锚 / 弹力球 / 死境之门 / 生门 / 黑色人影 |
| 能力 `abilities` | **71** | 其中 61 条挂到了某个形态（单位 38 / 地形 4 / 物品 10），**19 条没挂到任何形态**（见 C） |
| 物品 `items` | 10 | 万能药瓶 / 法棍 / 空气糖 / 占据面具 / 烤面包机 / 动力装甲 / 单兵锚 / 弹力球 / 资料卷 / 死亡心脏 |
| 异空间 `spaces` | 3 | 曲速泡 / 死境之门 / 无限空间 |
| 地形 `terrainDefs` | 4 | 螺旋路 / 献祭池 / 死境巢 / 无限出口 |
| 世界规则 `subRules` | 4 | 半衰期 / 破晓之时 / 常态 / 死亡终结 |
| 状态 `statuses` | 8 | 占位 / 蜡化 / 石化 / 衰朽 / 面具腐烂 / 烤面包机 / 渡劫 / 心脏缺失 |

#### B. 已经做成能力的（**大面是对的**）

- 单位型 13 只里 **11 只** 的机制都挂在能力上（雕像 5 条、蜡像 4 条、恐怖老人 7 条、海鳗 5 条、弹力球 5 条、瘦长鬼影 4 条、否决人类 3 条、卵 3 条、黑色人影 2 条、孽蜥 1 条、现实稳定锚 1 条）。
- 地形/物品/能力型也都走能力（`ItemDef.ability` 指到能力；地形 `abilities` + `mount:'terrain'`；能力型的幸运儿/勺子/渡劫者/曲速泡…都有能力）。
- 信息深度比较统一住 `common/info-depth.ts`（`depthGate` / `killGate` / `statusRemoveGate` / `damageReduceGate`）——**别在别处再写第二份**。

#### C. 还在按兵种 id 硬判的（**真正的候选**）

包内 `type === X` 的判定共 **64 处**（按文件：`lizard/hooks.ts` 9、`index.ts` 7、`death-gate/gate.ts` 5、`slender/hooks.ts` 3、`reality-anchor/aura.ts` 3、`eel/auras.ts` 3 …）。
**其中大部分是「找这一类单位」（`state.units.filter(u => u.type === EEL)`）——和前面几批一样，属于「从场上挑出某只收容物」，不算机制。**
真正像「身份开关」的可拆 4 组：

| # | 机制 | 现在怎么写 | 候选能力 |
|---|---|---|---|
| 1 | **孽蜥的 8 个系数**（护甲/攻击/移动/射程/视野/段数/溅射/减伤） | `lizard/hooks.ts` 里 9 处 `xxx.type === LIZARD` 才应用 `adaptOf()` | `lizard-adapt` 能力已经在（`lizard-adapt`），只是**按 id 判而不是按能力判**——把 `=== LIZARD` 换成查能力即可 |
| 2 | **蜡像锁血** | `wax/index.ts` `absorbDamageDepth: (c) => c.victim.type === WAX ? WAX_LOCK_DEPTH : 0` | 按 `wax-ward` 能力判（能力已在） |
| 3 | **瘦长鬼影不死之身** | `slender/hooks.ts` 同样 `victim.type === SLENDER ? SLENDER_LOCK_DEPTH : 0` | 按 `slender-immortal` 能力判（能力已在） |
| 4 | **现实稳定锚两形态** | `reality-anchor/aura.ts` `if (u.type === REALITY_ANCHOR) return ANCHOR_AURA_RADIUS; if (u.type === REALITY_ANCHOR_CART) …` | 两形态各有能力（`reality-anchor-aura` / `reality-anchor-cart-aura`）——按能力判 |
| 5 | **恐怖老人**（`elder/*.ts` 5 处） | `u.type !== 'horror-elder'` 判它在不在口袋次元、衰朽给谁等 | 可换成「是不是恐怖老人」能力（它已有 7 条能力） |
| 6 | **海鳗**（`eel/auras.ts` 3 处） | `u.type === EEL` 找海鳗算恐惧/记忆光环 | 同上（海鳗有 5 条能力） |
| 7 | **死境之门/生门/黑色人影**（`death-gate/gate.ts` 5 处） | `u.type === DEATH_GATE_DOOR / DEATH_GATE_SPAWN / BLACK_FIGURE` | 这三只没能力（见 D）→ 要么给能力、要么维持 |
| 8 | **鸡人/卵**（`chicken/eggs.ts` 2 处） | `u.type === CHICKEN \|\| u.type === CHICKEN_EGG` | 按能力判 |
| 9 | **`index.ts` 的 `onUnitSpawned`**（7 处） | 按 `u.type` 给雕像/蜡像补美术、给海鳗跑 `EEL_MODULE.hooks.onUnitSpawned`、给锚归阵营 | **不是机制**（是装配车间派发），倾向不动 |
| 10 | **`dawn-time/hooks.ts` 的 `GEL`** | `victim.type === GEL` | 子规则里的特殊单位，倾向不动 |

#### D. 2 个兵种**一条能力都没有**

| 兵种 | 现状 | 候选 |
|---|---|---|
| **收割者 `reaper`** | `abilities` 没写（`REAPER_DEF` 只有数值 + `traits['containment:anomaly']`），**但「收割者的足迹」能力 `reaper-trail` 定义好了却没人挂**（`abilities.ts` 定义了、`SACRIFICE_POOL_ABILITIES` 收了，但兵种 `abilities` 数组是空的）；`hooks.ts` 的 `reaperTrail()` 按 `unit.type !== REAPER` 判 | **把 `reaper-trail` 挂回收割者**（1 行）+ `reaperTrail` 改查能力——这是**明显漏挂** |
| **死境之门 `death-gate-door` / 生门 `death-gate-spawn`** | 两座建筑「门」没有能力（机制在 `death-gate/gate.ts` 的 hooks 里按 `type` 判） | 要不要给门能力，**待定** |

#### E. 15 条**已挂但没写 `infoDepth`** 的能力（README 要求「每个能力都要写 infoDepth，哪怕 0」）

`statue-leap` 掠过 / `wax-proliferate` 增殖 / `elder-return` 回归 / `chicken-lay` 产卵 / `chicken-hatch` 孵化 / `chicken-leave-egg` 留卵 /
`chicken-egg-regen` 卵壳回血 / `slender-gaze` 记恨 / `slender-stride` 步影随形 / `slender-escalate` 愈杀愈强 / `eel-amphibious` 两栖 /
`eel-regenerate` 超速恢复 / `possession-mask-wearer` 占据 / `bouncy-ball-holder` 弹力球持有者 / `bouncy-ball-pickable` 可拾取
（**注**：没写 = 0，等于「最浅」——它们要是不参与深度裁决（比如纯移动/成长类）也许是有意的，**待定**）。

另 19 条「没挂到任何形态」的能力：`lizard-counter-*`（4 条，给孽蜥**反弹/抵抗**用的，可能在代码里直接调）、`reaper-trail`（见 D，漏挂）、
`possession-mask-convert/pull`、`lucky/spoon/tribulation/warp-bubble/infinite-*`、`death-gate-*`——**大多是能力型收容物/异空间的「进场能力」，由 `onAbilityEnteredFromOutside` 自动登记**，不是孤儿，别乱删。

#### F. 不是兵种机制的（这轮不动）

- 包级钩子（`CONTAINMENT.hooks` 40 多个键）：`onTurnStart`（各收容物的光环/凝视/衰败结算）、`absorbDamage`、`modifyArmor`、`onUnitStep`、`onUnitEnteredFromOutside` 等。
- 单兵 AI（`unitAi` 22 个 profile）、`manualNotes`、`manualUnlocks`。
- 信息深度裁决本身（`common/info-depth.ts`）、异空间边界/周期（`Board.wrap`）、席位（`UnitTypeDef.seat`）。

#### G. 拍板 + 做完（2026-12-30 用户定：**「两个门两座建筑需要挂什么能力吗？我不太清楚。其他先按照你倾向的来」**）

**A. 用户问的：两座门要不要挂能力 → 挂了 2 条「身份能力」**（和前面几批身份能力同一套路）：

| 能力 | 挂给谁 | 说明 |
|---|---|---|
| `death-gate-door`「死境之门」 | 死境之门建筑 | 地球上那扇门：走到相邻格的非本席位移位被传进死境；被摧毁时所有生门关闭。深度 77 |
| `death-gate-spawn`「生门」 | 生门建筑 | 死境里的门：本席位传回地球；非本席位可「传送」/「关闭生门」。深度 77 |

`gate.ts` 的 `deathGateDoorsOf` / `spawnDoorsOf` / `blackFiguresInRealm` / `settleDeathGateKilled` 都改成查能力；
`death-gate/ai.ts` 找死境之门也改查能力。黑色人影的本体能力不变。

**B. 其余按倾向做完**：

1. **收割者补挂 `reaper-trail`**（`REAPER_DEF.abilities: [REAPER_TRAIL_ABILITY]`）——原来能力定义了、能力表收了，就是没挂到兵种上；
   `reaperTrail()` 改查 `reaper-trail` 能力（本地 `hasAbility`，不引 registry）。
2. **按 id 判的全部改查能力**（能力本来都在，只是没按能力判）：
   - 孽蜥 `lizard/adapt.ts` 的 `isLizard` 改按 `lizard-adapt` 能力判（10 个函数加 `state` 参数，`hooks.ts` / `abilities.ts` / `ai.ts` / 测试同步）；`hooks.ts` 9 处、`abilities.ts` 4 处、`revive.ts` 1 处、`ai.ts` 1 处；
   - 蜡像锁血 `wax/ward.ts` + `wax/index.ts` 改按 `wax-ward`；
   - 瘦长鬼影 `slender/hooks.ts` + `immortal.ts` + `abilities.ts` + `ai.ts` 改按 `slender-immortal` / `slender-stride` / `slender-escalate` / `slender-gaze`；
   - 现实稳定锚 `reality-anchor/aura.ts` 按 `reality-anchor-aura` / `reality-anchor-cart-aura`；`ruin.ts` 的 `isAnchorBuilding(s,u)` / `isAnchorCart(s,u)` 加 `state` 参数（12 处调用点同步）；
   - 恐怖老人 `elder/index.ts` + `abilities.ts` + `pocket.ts` + `index.ts` 改按 `elder-phase` / `elder-decay` / `elder-hunt` / `elder-revive`；
   - 海鳗 `eel/auras.ts` + `eel/hooks.ts` 改按 `eel-fear-aura`；
   - 鸡人 `chicken/eggs.ts` + `ai.ts` 改按 `chicken-lay` / `chicken-hatch`。
3. **不动**：`index.ts` 的 `onUnitSpawned` 派发（装配车间，不是机制）、`type ===` 的「找这一类单位」用法、**15 条没写 `infoDepth` 的保持不写**（纯移动/成长类，不参与深度裁决；用户没反对这条倾向）、AI / manualNotes / 包级钩子。

规则书：**256 条能力（+2）**。验证：tsc 0、test:rules 2093/0、test:ui 530/0、`containment/wax/lizard/eel/elder/reality-anchor/sacrifice-pool/death-gate` 各自通过。

---

## 七、不做的（本轮明确不碰）

| 不做 | 原因 |
|---|---|
| 水军 `domain` | 放最后做，不是不做（用户 2026-12-29 晚） |
| `burst` 连击 / `splash` 溅射 | 是基础属性（用户 2026-12-29 定） |
| `builds` / `buildPower` / `buildCost` | 建造相关，用户另有重构计划（2026-12-29 晚） |
| 纯数字列（攻/血/甲/移/射/视野/造价/时代/类别） | 本就该是兵种表的列 |
| 数值平衡 | 不属于本轮 |
| 新增机制 | 本轮只搬不改 |

---

## 八、风险与坑

- `autoAttack` 有 35 处引用（含 AI、编辑器、关卡数据），`bridges` 25 处、`domain` 36 处——
  **每个字段迁之前先 `grep` 全引用点**，确认没有按字段名硬判的地方漏掉。
- 规则层有「按兵种 id 硬判断」的老代码（`u.type === 'wax-effigy'`、`id === 'anc_ram'` 等），
  迁字段时顺手看看是不是同一个机制的两套写法，别只迁一半。
- AI 读机制有两种：走 `hasAbility`（如 `siege-master`）和走字段（如 `autoAttack`）。
  迁成一个之后要确认 AI 那条路还通。
- 老存档：能力是挂在 `UnitTypeDef.abilities` 上的，**不进存档**（和物品能力化同一个结论），
  不需要存档迁移。
- 规则书 `scripts/build-manual.ts` 的 `traitsOf` 已经按能力词条出「能力名 + 数值」，
  迁过去刚好接上；说明区删句后规则书不会少信息。

---

## 九、飞行层重构计划（`flight` + `layer: 'air'`，2026-12-30 立，**未开工；放在收容包之后**）

**用户 2026-12-30 定：现在不做**——牵涉面很广（其他扩展包也有飞行），**放到收容包之后**（2026-12-30 再定：顺序排到收容包后面）统一做。

**现状（2026-12-30 清点）**：全仓 `flight: true` 52 个兵、`layer: 'air'` 56 个。
`fly-over`（能力名「飞行」）早就在 `abilities.ts` 写好（`hooks: { crossesWater: true, airLayer: true }`），
**全仓 52 个飞行兵挂它的 0 个**。`rules.airLayer(def)` 三条判据：`layer === 'air' || flight === true || hasFlag(def, 'airLayer')`。
另外还有 1 条相关能力 `fly`「掠空」（只掠水、仍在地面层，`hooks: { crossesWater: true }`）——名字和
「飞行」在 2026-11-08 对调过（id 没动），别再按 id 猜名字。

**要做的事**：
1. 把挂 `flight: true` 的兵改成挂 `fly-over` 能力（能力化），`flight` / `layer: 'air'` 字段最终删掉（或保留为能力参数）；
2. 改所有读 `flight` / `layer === 'air'` 的地方走统一 helper（现有 ~15 处：`rules.airLayer`、`height-terrain`、
   `expansions`、`query`、`armor`、`unit-value`、`info`、`ability-registry.abilityNames`、`sfx`、
   `containment/placement`、`roguelike/run`、`prototypes`）；注意 `unit-value` 的 `d.flight` 和 `armor` 的 hover 模块
   也写 `layer: 'air'`，要一并看；
3. 说明区 `info.ts` 那句「飞行：可飞越或停在水面…」改成能力 summary 出（`fly-over` 已有 summary）；
4. 老存档：能力不进存档，但要确认读档/建局路径不需要迁移（能力是兵种表上的，`refreshStockUnitRules` 可按需补）；
5. 测试：按 `flight` / `layer==='air'` 写的断言改守能力写法（`test-rules`、`spiral-road`、`sacrifice-pool` 等）。

**坑**：
- `layer: 'underwater'` 也是 `layer` 字段的一档（潜艇），改 `layer: 'air'` 时别把水下层带进去；
- `armor.ts` 的 hover 模块 `hasHoverModule(...) || def?.flight || abilities.includes('fly-over')` 返回 `'air'`——
  这条已经是"能力或字段都认"的写法，可以照它改；
- `unit-value.ts` 的 `FLIGHT_VALUE` 估算走 `d.flight`，改成查能力后要确认价值估算不变。

**验收**：同上（见第 5 步）——`tsc` 绿、`test:rules` 全绿、规则书 `npm run manual` 同步、
全仓 `grep "flight: true"` 只剩「不迁」的（如果有）；飞行行为（空中层、掠水、林丘 1 步、地面打空中 +1 格）逐字一致。

---

## 九·二、飞行层清点（2026-12-30，只清点不动代码）

**一句话结论**：全仓**始终在空中**的兵 52 个（8 个文件），全都写的是 `flight: true` + `layer: 'air'` 双字段，**没有一个挂 `fly-over` 能力**；另有 4 处（3 个技能 + 1 个回合钩子）会把单位**临时**改到空中层或落地（`u.layer = 'air'` / 删掉），1 处动态层（海鳗）写 `u.layer = 'underwater'`，2 个装甲模块（装上就升空）靠 `hasHoverModule` 现算。`fly-over`（能力名「飞行」）在能力表里早就写好（`hooks: { crossesWater: true, airLayer: true }`），`rules.airLayer(def)` 的三条判据是 `def.layer === 'air' || def.flight === true || hasFlag(def, 'airLayer')`。

### A. 天生就在空中层：52 个兵（全写 `flight: true` + `layer: 'air'`）

| 文件（包） | 数量 | 兵种 |
|---|---|---|
| `air-packs.ts`（空军） | **18** | 全部 `af_*`（气球/侦察机/双翼/活塞/俯冲/强击/重轰/运输/舰载机/喷气/隐身/攻击机/直升机/无人机/战略轰/预警/电子战/重运）——共用 `const AIRFRAME = { layer: 'air', flight: true }`（写在每个兵上，不是直接字段） |
| `fantasy/packs.ts`（奇想） | **14** | imp、griffin-rider、dragoon-rider、poison-bat、gargoyle、harpy、bone-dragon、air-elemental、vampire、demon、phoenix、angel、evil-dragon-king、magic-dragon |
| `dark-turmoil-packs.ts`（黑暗动乱） | **9** | `EMPEROR_DEF` 尸骸仙帝、化影（`shade-spread` 那组）、`SHADOW_LORD_DEF` 影主、黑蝗、`UNNAMABLE_DEF` 诡异、`SHADOW_GUARD_DEF` 暗影卫、`SOUL_HOOKER_DEF` 勾魂使、子嗣、红尘仙 |
| `space/missile.ts`（太空导弹） | **4** | 集束导弹、巡航导弹、弹道导弹、拦截弹 |
| `armor-expansion.ts`（装甲） | **4** | armor_drone「蜂群无人机」、armor_swarm「蜂群母体」、armor_hunter「猎手」、armor_drone2「重装无人机」 |
| `contemporary-packs.ts`（现代） | **1** | `cnt_uav`「察打无人机」 |
| `cultivation/units.ts`（修真） | **1** | 灵体 `SPIRIT_CULTIVATOR`（注意：**4 件法器不写这两个字段，它们早已挂 `fly-over` 能力**——见 `units.ts` 的 `FLY_ABILITY`） |
| `containment/sacrifice-pool/data.ts`（献祭池） | **1** | 收割者 `REAPER_DEF`（飞行 → 天然不被献祭池吞，注释里明写） |

（`fantasy/packs.ts` 里数出来的 14 个是真兵；`air-packs.ts` 的 18 个来自 `...AIRFRAME` 展开。）

### B. 后天飞起来（不写字段，靠别的机制进空中层）

| 机制 | 位置 | 说明 |
|---|---|---|
| 技能「御空」`sky-step` | `cultivation/skills/sky-step.ts` | 修士境界 ≥ 2 可学；`c.self.layer = 'air'` 升空 / `delete c.self.layer` 落地，耗 1 点移动力、每回合一次 |
| 技能「踏空」`air-candy-sky-step` | `containment/candy/sky-step.ts` | 甜味空气糖给单位挂上「生物力场」后自带；同样改 `u.layer`，不要求修士身份 |
| 能力「腾空」`bone-airborne` | `dark-turmoil-packs.ts` | 尸骸/不详：本回合攻击过 → `c.self.layer = 'air'`；没攻击过且脚下没地面单位 → `c.self.layer = undefined` |
| 黑蝗「结茧」`locust-cocoon` | `dark-turmoil-packs.ts` | 落地成茧时 `self.layer = undefined`（黑茧不再是空中单位） |
| 「击落」`knockDown` | `cultivation/skills/blast.ts` | 把 `victim.layer = 'ground'`（按回地面，落点若有人按血量对撞） |
| 装甲模块 `layerAir`（2 件） | `armor.ts` 的 `wingpack`（喷射飞翼背包）、`booster`（重型矢量推进背包） | 现算 `hasHoverModule(s, u)`（断电不算），不走 `u.layer`，`deviceLayer()` 里 `|| def?.flight \|\| def?.abilities?.includes('fly-over')` 判成 `'air'` |

**注意「不详」（BONE_UNNAMED）**：注释里写明**故意不写** `flight: true`——它平时在地面，只有「腾空」后才进空中层（写了就永远是空中单位，地面近战够不着）。

### C. 动态层（`u.layer` 被运行时改写）

| 谁 | 位置 | 改成什么 | 说明 |
|---|---|---|---|
| 巨型海鳗 | `containment/eel/stratum.ts` | `'underwater'` / `'ground'` | 3×3 覆盖格全是水/深水 → 水下层，否则普通层；只对带「两栖」（`eel-amphibious`，hooks 含 `amphibious`）的兵种生效 |
| 御空 / 踏空 / 腾空 / 黑蝗结茧 / 击落 | 见 B | `'air'` / 删 | 这是**实例层**（`u.layer`），`unitLayer()` 读它优先于兵种默认层 |

### D. 字段保留给「不迁」（不是空中层）

- `layer: 'underwater'`：4 个潜艇（`naval-packs.ts` 的 `nv_submarine` / `nv_fleet_sub` / `nv_attack_sub` / `nv_ssk`）—— 这是**水下层**不是飞行层，`defLayer` 里单独一档；`save-migrate.ts` 也在用它。**别跟着 flight 一起删**。
- `fly`「掠空」（只掠水、仍在地面层，`hooks.crossesWater: true`，不设 `airLayer`）：蜘蛛骑士 / 女巫等老写法，**不是空中层**。`fly-over` 才是空中层；名字和 id 在 2026-11-08 对调过，别按 id 猜名字。
- 能力「制空」「对地攻击」「对空」：**读**飞行层（`isAirborne` / `layer === 'air'`）而不是给飞行身份；迁移时改成 `airLayer(def)` 就行。

### E. 读飞行层的代码（改成能力后要跟着改的地方）

`rules.ts`：`airLayer()`（三判据，核心 `hasFlag(def,'airLayer')` 已在）、`defLayer()`、`unitLayer()`、`crossesWater()`（走 `airLayer`）、`terrainWalkableOn` / 移动步耗（`layer === 'air'` 硬判）、`strikeDistance` 等；
`expansions.ts`（`isGroundUnitType` 三判据抄了一份「不要循环 import」的）、`height-terrain.ts`（`airborne()` 自己抄了一份，输入类型只有 `{layer?, flight?}`，**能力化后要能读 abilities**）、`query.ts`（L27 的 `!d.flight`）、`unit-value.ts`（L120 `d.flight` + `FLIGHT_VALUE`、L571 `d.flight || d.layer === 'air'`）、`info.ts`（L140 飞行说明句，要删、由能力 summary 出）、`ability-registry.ts`（L102 `abilityNames` 给没有能力 id 的兵补「飞行」标签）、`armor.ts`（`deviceLayer` L1577 已「能力或字段都认」）、`air-packs.ts`（L576 `findAirspace` 写的是 `(u.layer ?? def.layer) === 'air'`）、`fantasy/packs.ts`（L737「拖入深海」`targetDef.layer === 'air'`）、`carry.ts`（L108/L151 按 `pax.layer` 判；空运飞机靠 `carry.layers` 自己列）、`containment/placement.ts`（L113 `def.layer === 'air' || def.flight === true`）、`roguelike/run.ts`（`CATALOG[id]?.layer === 'air' || flight`）、`prototypes/era7-units.ts`（`def.flight || def.layer !== 'ground'`）、`ui/sfx.ts`（L724/739）、`scripts/audit-stats.ts`、`scripts/fantasy-table.ts`、`scripts/smoke-dom.ts`、`test-rules.ts` 多处。

**能力化后的口径**：`airLayer(def)` 只认 `hasFlag(def,'airLayer')`；实例层 `unitLayer(s,u)` 仍优先 `u.layer`；`uf.layer` 由「御空/踏空/腾空/击落」写的**实例层**写法不动（那是运行时状态，不是兵种身份）。

### F. 待用户拍板

1. **字段怎么处置**：`flight` / `layer` 两个字段全删、只留能力 `fly-over`？还是 `flight` 保留当「掠水」参数、`layer` 留给 `'underwater'`？（现状：两者成对出现，`flight` 不再有单独含义——`airLayer` 判据把 `flight` 并入空中层。）
2. **`fly`（掠空）+ `fly-over`（飞行）要不要并入一条？**：`fly` 只掠水仍在地面层，`fly-over` 才是空中层；若并入，`crossesWater` 与 `airLayer` 解耦，`fly` 当旧别名保留。
3. **御空/踏空的「落地」用删字段 (`delete u.layer`) 还是写 `u.layer='ground'`**：现在两种都有（击落写 `'ground'`，御空/腾空删除）。建议统一成写 `ground` 或走 helper（`setLayer(u, 'ground'|'air')`）。
4. **能力化后 `unit-value.ts` 的 `FLIGHT_VALUE`** 要不要改成读能力（`fly-over` 计入 0.18 × tempo）——现状 `d.flight` 恒真、`abilities` 里没有 `fly-over`，两份价值表可能重复计或漏计。
5. **装甲 `layerAir` 模块（2 件）** 要不要也走 `fly-over` 能力（现在是 `hasHoverModule` 现算）——用户上次说「不需要做成能力」的是 **2×2/3×3 占地（`footprint`）**，这条没定。

**验收（照旧）**：`tsc` 绿、`test:rules` 全绿、`npm run manual` 同步、行为逐字一致（空中层可同格、掠水、林丘 1 步、地面打空中 +1 格）。

### G. 讨论（2026-12-30 第二轮，用户定 + 待定）

**用户已定**：
- **掠空（`fly`）和飞行（`fly-over`）是两种状态，不能统一**。
- **`layer` 字段保留**（`'underwater'` 还要用它；它是「占格层」这个一等字段）。
- **击落应该做成一个负面状态**（把单位按到地上），而不是在技能里直接改 `u.layer`。

**"`flight` 是干嘛用的？"——清点结论：它已经名不副实，没有独立用处**

| 名义意思（`types.ts` 注释 / 2026-10-27 引入时） | 现在的实际行为 |
|---|---|
| 「掠水：可以掠过水面、能停在水上，林丘按 1 步计」；注释原话："和 layer 分开：一只鹰是会飞+在空中，热气球只是在空中却不飞得快" | ① `rules.airLayer(def)` = `layer==='air' \|\| flight===true \|\| hasFlag(airLayer)` → **写了 `flight: true` 就进空中层**，连 `layer: 'air'` 都不必写（有专门用例 `test-gull`）；② `rules.crossesWater(def)` = `airLayer(def) \|\| hasFlag(crossesWater)` → **空中层自动掠水**，`flight` 在这一条里根本没被单独读；③ 其余 14 处读 `d.flight`（`expansions.isGroundUnitType`、`height-terrain.airborne`、`placement`、`info`、`abilityNames`、`unit-value` 两处、`query`、`armor` 两处、`ui/sfx`、`roguelike/run`、`prototypes`）全都是 `layer==='air' \|\| flight` 的**冗余同义词**；④ 全仓**没有任何一个兵**只写 `flight: true` 而不写 `layer: 'air'`，也没有（除测试里的 `flight: false` 探针外）写 `flight: false` 的。 |

→ 结论：**`flight` 现在是 `layer: 'air'` 的影子**。它想表达的"掠水/林丘 1 步"那半边，其实由 `crossesWater` 钩子（`fly` 掠空、`fly-over` 飞行都带）承担；它想表达的"飞"那半边，`fly-over` 能力已经带了 `airLayer: true`。**建议删掉 `flight` 字段**（和 `hero`/`decays` 一样在 v20 迁移里消化，`MIGRATED_FIELDS` 登记）。

**待定（接着谈）**：
1. `layer` 保留后，`layer === 'air'` 这个静态身份还写不写？两种做法：
   - **A（推荐，用户「layer 保留」+ 能力化）**：52 个飞行兵的兵种表改成挂能力 `fly-over`（hooks 带 `airLayer: true, crossesWater: true`），`layer` 只留 `'underwater'`（潜艇）和**运行时实例层**（御空/踏空/击落/海鳗写的 `u.layer`）；`airLayer(def)` 只认能力，`defLayer` 读能力。`def.layer === 'air'` 的旧写法在 `airLayer` 里可以保留为兼容（老存档/编辑器数据）。
   - **B**：`layer: 'air'` 继续当空中层的静态写法（一层两写），能力 `fly-over` 只做"掠水/林丘 1 步"。这回到今天之前的老路，能力化收益只剩标签展示。
2. **击落状态**：新增核心状态（名字暂「击落」，`id: 'grounded'`），**持续 2 回合**（本回合 + 下一回合，和「麻痹」同样 +1 的存法），效果两层：
   - ① **按到地上**：`unitLayer(s,u)` 在 `u.status.grounded` 生效时把单位视为 `'ground'`（类似 `hasHoverModule` 现算，不写死 `u.layer`）；掉下来的瞬间做一次落点判定——脚下有地面单位按现状「血多者活」（**活的那个扣掉对方血量**）的碰撞要不要保留？**待用户定**；
   - ② **飞不起来**：状态期间「御空 / 踏空 / 腾空」被拒（升空入口判 `grounded`），到期后自然恢复飞行。
   - 原先 `knockDown()` 里的 `victim.layer = 'ground'` 改成 `putStatus(victim, 'grounded', 2)`；`blast.ts` 的其余逻辑（击退先算、再击落）不变。
3. 御空/踏空「落地」的写法：击落既然走状态，御空/踏空自己落地（主动选择）仍写 `u.layer` 就好了？还是统一走 `setLayer` helper？切层时要不要连带清 `grounded`？**待定**。
4. `unit-value.ts` 的飞行价值：`flight` 删后，`ABILITY_VALUE['fly-over']` 0.18 照旧吃，只是 `if (d.flight) v += FLIGHT_VALUE` 那两处要改读能力（避免漏算/重复算）。
5. 装甲 `layerAir` 两件模块（wingpack/booster）：`hasHoverModule` 现算留不动、还是挂 `fly-over`？`fitsFrame` 的 `groundOnly`/`airOnly` 要改成读能力。**待定**（可沿用现状，只改读法）。

### H. 讨论（2026-12-30 第三轮，用户拍板，代码仍没动）

**用户拍板**：
1. **美术也在读 `u.layer` 分高度——改的时候必须保住**：`angled-board.ts` 的 `const airborne = layer === 'air'`（`altitude = airborne ? 10 : 0`、`lift = heightAt + (air ? 10 : 0)`）、`combatAnchor`（`layer === 'air' ? 10 : 0`）、`unit-stack.ts` 的 `layerName` 全走 **`unitLayer(state, unit)`**（它优先读实例 `u.layer`，没写就读 `defLayer(def)`）；`board-fallback` 用 `unitLayer` 写 `dataset.layer`；`ui/sfx.ts` 走 `def.layer/flight`。→ **所以「能力 `fly-over` 控制单位到底在哪一层」= `unitLayer()` 读到的必须是能力算出来的层**（`defLayer` 读能力），不能只改兵种表不动 `unitLayer`。
2. **击落那一刻的碰撞要保留**（血多者活、活的那个扣掉对方血量、平局坠落方死）。
3. **主动落地就是直接改 `u.layer`**（御空/踏空/腾空照旧写 `u.layer`）。
4. 其余四项按我倾向来：
   - **方案 A**：52 个飞行兵改挂 `fly-over` 能力，`layer` 只留 `'underwater'` 与实例层；`airLayer(def)` 只认能力（`def.layer === 'air'` 旧写法当兼容，保留给老存档/编辑器数据）。
   - **删 `flight` 字段**（v20 迁移消化，`MIGRATED_FIELDS` 登记）。
   - **击落 = 新核心状态 `spawn-grounded`「击落」**：持续 2 回合（存 2 = 本回合+下一回合，与麻痹同口径）；在 `unitLayer()` 里：`u.status.grounded` 生效时把单位视为 `'ground'`（现算，不写 `u.layer`）；期间御空/踏空/腾空被拒（升空入口判 `grounded`）；**击落瞬间**先做落点碰撞（保留），再贴状态。
   - `unit-value.ts`：`FLIGHT_VALUE` 两处改读能力（`fly-over` 的 0.18 已计，删掉 `if (d.flight)` 那两处，避免重复算）。
   - 装甲 `layerAir` 模块：`hasHoverModule` 现算保留；`fitsFrame` 的 `groundOnly`/`airOnly` 改读 `airLayer(def)`（能力口径）；`deviceLayer` 里 `def?.flight` 改 `airLayer(def)`。

**由此确定的改法（开工清单）**：
- `rules.airLayer(def)`：`hasFlag(def,'airLayer') || def.layer === 'air'`（兼容旧数据）；`defLayer` 据此；`unitLayer(s,u)` 优先级：**实例 `u.layer`** > 装甲 hover 模块 > 击落状态（视为 `'ground'`）> `defLayer(def)`。
- `rules.crossesWater(def)`：`airLayer(def) || hasFlag(def,'crossesWater')` 不变（`fly` 掠空只带 `crossesWater` 不带 `airLayer`，两状态不并）。
- 读 `flight` 的 15 处删字段：`expansions.isGroundUnitType`、`height-terrain.airborne`（类型补 abilities）、`placement`、`info.ts`（删飞行那句、由能力 summary 出）、`abilityNames`（能力词条自己会出「飞行」）、`unit-value` 两处、`query` L27、`armor.ts` 两处、`ui/sfx` 两处、`roguelike/run`、`prototypes/era7-units`。
- 兵种表：52 个兵 `flight: true` + `layer: 'air'` → `abilities: [...,'fly-over']`（空军 `AIRFRAME` 去掉两个字段、由 18 个兵各自挂 `fly-over`；`ab_*` 一个不能漏）。
- 测试：`test-rules.ts` 里 `flight: true`/`layer: 'air'` 断言改守能力写法；`test('飞行层是类型字段…')` 改成守 `airLayer()` 能力口径；`sacrifice-pool.test` 的 `def.flight === true` 改 `airLayer(def)`；`smoke-dom` / `spiral-road` / `sfx` / `probe` 里的自造兵种补 `abilities: ['fly-over']`。
- `save-migrate.ts`：v20 迁移补 `flight/layer:'air' → fly-over` 能力；`MIGRATED_FIELDS` 登记 `flight`。
- 美术确认：`angled-board.ts` 的 `unitLayer` 与 `combatAnchor` 不改，只要 `unitLayer` 对能力化的飞行兵仍返回 `'air'`、对「击落」中的单位返回 `'ground'`（落地后自动不再抬高 10）。

### I. 改动落地记录（2026-12-30，代码已改）

- **击落改为修真状态**（用户：击落只有修真有，不要核心状态）：`cultivation/spell-statuses.ts` 新增 `grounded`「击落」（debuff，tier 2，from cultivation，order 280）；`rules.unitLayer()` 最优先认 `u.status.grounded` 视为 `'ground'`（排在实例层之前）；`height-terrain.airborne()` 同步；`blast.ts` 的 `knockDown()` 把 `victim.layer='ground'` 改为 `c.api.putStatus(s, victim, GROUNDED_STATUS, 2, c.self, 'grounded')`（**落点碰撞原样保留**）；升空入口拒：御空 `sky-step`、踏空 `air-candy-sky-step`、腾空 `bone-airborne`（被击落期间不腾空）。核心不含任何击落常量/函数，只知道状态键字面量。
- **airLayer**：`hasFlag(def,'airLayer') || def.layer === 'air'`（能力优先、旧字段兼容）；`crossesWater` 不变（`fly` 掠空只带 crossesWater）。52 个飞行兵改挂 `fly-over`：空军（`AIRFRAME = { abilities: ['fly-over'] as string[] }` 并入各机）、奇想 14、黑暗动乱 9、导弹 4、装甲 4、现代 1、灵体 1、收割者 1；`flight` 字段删除，`layer: 'air'` 保留给旧数据兼容、`layer:'underwater'` 不动。
- **读 flight 的 15 处**改能力口径（`expansions.isGroundUnitType`、`height-terrain.airborne`、`placement`、`info.ts` 删飞行手写句、`abilityNames`、`unit-value` 删 FLIGHT_VALUE 重复计、`query`、`armor` 两处、`ui/sfx`、`roguelike/run`、`prototypes/era7-units`）；`ui/angled-board` 不改（读 `unitLayer` 自动对）。
- **迁移**：v20 加 `flight:true / layer:'air'` → `fly-over` 并删字段；`MIGRATED_FIELDS` 登记 `flight`；`refreshStockUnitRules` 给老档补。
- **测试/规则书**：`test-rules` 改守能力写法（飞行层测试、空军 18、制空/对地探针、邪龙王、龙骑、猎手）；`cultivation.test` 厚土镇岳改守状态；`sacrifice-pool`、`spiral-road`、`smoke-dom`（2 处）、`sfx` 改守能力；`npm run manual` 重生（规则书能力 256 条 + 击落状态）。
- **验证**：tsc 0、`test:rules` 2093/0、`test:ui` 530/0、黑暗动乱探针全过、sfx 12/0。

---

## 十一、规矩 + 护栏（2026-12-30 第 11 步，已做完）

**规矩**写进 `AGENTS.md` **五·四「机制能力化」**（8 条）：新机制先写能力、开关=能力数值留字段、三处清单、说明文字由能力 `summary` 出、身份能力、环红线（`abilities.ts` 的纯 `hasAbility`，别 import `ability-registry`）、不迁清单（burst/splash/splashLine/footprint/建造/魔法 traits/layer underwater）、护栏。

**护栏测试**（`scripts/test-rules.ts`）：「兵种表：机制字段只许走能力——兵种定义里不许再出现没登记的机制字段」。
- 跑法：遍历 `UNIT_TYPES`（本体）+ 各扩展 `Expansion.units` / `subRules[].units`，把所有字段名和一张白名单对照。
- 白名单 46 个字段分四类：纯数字/标签（`id/name/move/atk/armor/maxHp/range/vision/era/category/cost/costRes/ap/splash/burst/splashLine/income/yield/goldGrowth/yieldByTerrain/cityEraUnlocks/abilities/requiresPack/bio/footprint/garrison/buildRange/buildsFree/summonedOnly/campOnly/legacy/aiAutonomy/aiProfile/seat/traits/summon/skills` + `layer`（只给 underwater 与实例层用，旧 `layer:'air'` 兼容））、装甲模块化（`armorFrame/slots/draw/chassis/ramAtk/armorPower`）、本轮明确不迁（`incomeByTerrain/carry/builds/buildCost/buildPower/buildOn/adjacent/produce/produceNear`）。
- 2026-12-30 顺带：`config.ts` 的 `__city__` 伪兵种清掉旧字段 `weak/resist/bridges`；`scripts/fantasy-table.ts` 末了一处 `d.flight` 改能力口径（tsc 丢出来才看见）。
- **白名单只减不增**：以后谁往兵种表加机制字段，测试红；要留就先过 §二 拍板再进白名单。

**验证**：tsc 0；`test:rules` 2094/0（+1 新护栏）；`test:ui` 530/0。

---

## 十二、建筑系统清点（2026-12-30，只清点、未改代码）

**现状一句话**：工人（`category: 'builder'`）有 `builds`（能盖哪些）+ `buildPower`（施工能力，N 点/回合）；建筑有 `buildCost`（建造点数，盖它要多少点）。工人放一个工地（`doBuild`）：动工当场投 `buildPower` 点，没投够就留一个 `buildNeed / buildDone / buildRate` 三个字段的工地（单位实体，能被打、挡路、不能开火不能产兵），之后**在业主自己回合开始时** `advanceConstruction` 按 `buildRate` 自动往 `buildDone` 加，到 `buildNeed` 就建成。本体的 5 个工人：奴隶 8、磨坊主 12、工程师 18、工头 24、建筑队 32；另有扩展 10 个（修真 4 个工头、阵师 3 阶、工兵 36、装甲工程师 60、空间站核心舱 60 且不占回合 `buildsFree`）；56 个建筑有 `buildCost`。

### A. 问题清单

| # | 现象 | 代码位置 | 备注 |
|---|---|---|---|
| 1 | **「合力」其实没做全**：续建同一座工地走的是 `doBuild` 里的 `site` 分支（**在 `buildSiteError` 之前**判断），同型工地能被第二个工人 `BUILD` 到（`rate += power`、`done += power`，测试 `建造点数：两个工兵同回合能叠加，工期减半` 钉着）。但**还有两道墙**：① `builderDef.builds.includes(unitTypeId)` 在 `doBuild` 开头（10023 行）——只有**同工种**的工人才续得动；异工种（奴隶建一半、工程师接手）直接被拒「不会建造这个」；② 界面高亮 `buildSiteIndices` → `buildSiteError` → 9874 行 `unitInLayerOn(...)` 判「这里已经有单位或建筑了」——**工地那一格不会高亮**，玩家点上去靠 `dispatch` 的续建分支兜底（`main.ts` 5519），但**没有任何提示说「这格是工地可以续建」**。AI 走 `buildSiteError` 也看不到工地格。 | `rules.ts` 10065-10090（续建段）、10023（builds 白名单）、9819/9874（高亮与选址）、`main.ts` 5519 | 同型续建能成，异工种不能、高亮不显示 |
| 2 | **工兵走了/被打死，工地进度照涨**：工地只有 `buildRate` 一个数字（= 每次 `doBuild` 加进来的工兵能力之和），**不记是谁在施工**。`advanceConstruction` 每回合只读 `u.buildRate` 往 `buildDone` 上加（`Math.max(1, u.buildRate ?? buildPowerOf(utype(s, u.type)))`），**从不问那个工兵还在不在、死没死、走没走**。工兵被打死 → 那一份 rate 仍永久留在工地上。 | `rules.ts` 7337-7355；`types.ts` 1358-1365（注释写「= 参与施工的工兵能力之和」但没存谁） | **用户已提** |
| 3 | **注释与实现不符**：`types.ts` 1358-1365、`rules.ts` 10062-10063 的注释写「两个工兵一起修，rate 相加、各投一次——协作最直白的表达 / 工兵建完就走是常态，别把进度绑在站位上」。但「建完就走」+「rate 永久生效」= **工地自己会长**，不是「合力」——「合力」只在两人都还在时成立，走了之后工地仍按两人的力涨。 | 同上 | 与 #2 同源 |
| 4 | **工地格没有续建提示/高亮**：`buildSiteError` 的占格检查在续建分支之后（`doBuild` 先查 `site` 再调 `buildSiteError`），所以**点击**能续建；但**高亮**走 `buildSiteError` → 被 9874 挡掉，只有可建空地亮，工地自己那格不亮。玩家看不出「可以往那座工地再投一把」。 | `rules.ts` 9819 / 9874 / 10065 | |
| 5 | **工地也能产出/占地/挡路**：`UPDATE-2026-10-28-economy.md` §五 自己写了「没有给经济建筑加"施工中不产出"（老行为，所有建筑一样）」；工地是单位实体，占格、能被打、挡路、挡产兵格。 | `docs/UPDATE-2026-10-28-economy.md`、`rules.ts` 9874 | 老问题，用户没提，先记着 |
| 6 | **旧存档 `buildLeft` 还走「每回合 −1」**：新档用点数（`buildDone/buildNeed`），旧档只有 `buildLeft`（回合数），`advanceConstruction` 两套都还在；而 `buildProgress`/`panel.constructionLine` 只认新字段（`buildRate ?? 1`），旧档工地的面板会显示「每回合 +1」这种假数。 | `rules.ts` 7346-7355 / 2202、`panel.ts` 741-746 | 老存档兼容 |
| 7 | **续建不保 `buildNeed`**：`buildNeed` 是第一次动工时 `buildCostOf(def)` 抄下来的；之后动态改 `buildCost`（挑战/涨价）不跟着变。 | `rules.ts` 10120-10125 | 低优先 |

### B. 讨论要点（待用户拍板，先不改）

1. **「合力」要哪种语义**？三候选：
   - **A. 永久加力（现状实现）**：工兵投过一次就永久记在工地，走开/死了也不减。→ 工地自己会长；和「参与施工的工兵能力之和」注释矛盾。
   - **B. 按人算（推荐）**：工地记 **施工者列表**（`builders: [{id, power}]`），每回合到账 = 还**活着**的施工者 `buildPower` 之和；工兵被打死 → 那一份自动消失；工兵走开 → 按用户定的粒度（走开即停 / 走开仍算 / 在建造范围内才算）。最贴近「合力」，也一并解决 #2/#3。
   - **C. 只算'在场'不记人**：每回合扫工地相邻范围内带对应 `builds` 的己方工兵求和。最简单但和 `rules.ts` 10062 的“别把进度绑在站位上”相冲突。
   → 倾向 **B**：工地记人、死一个少一份；走开要不要减由用户定。
2. **工人被打死工地怎么办**：停摆（进度留着，等新工人来续）/ 直接拆除 / 维持现状。若走 B 则自然变成「rate 少一份，减到 0 就停」。
3. **续建入口**：要不要允许**异工种**接手（现在被 `builds.includes` 挡）；高亮要不要把「能续建的工地格」亮出来（现在不亮）；AI 要不要看得见工地格（现在 `buildSiteError` 看不见）。
4. **工地被击杀时的清理**：工地被打死字段随单位没了，但若走 B 需要把「施工者列表」里被死工兵占的份量清掉（或在每回合重算时自然清）。
5. **工地能不能被敌方踩上直接拆**（现在只能靠攻击杀）——要问一句。
6. **旧 `buildLeft` 路径要不要删/统一**。
7. **`builds`/`buildPower`/`buildCost` 这次要不要顺手能力化**（当前在能力化"不迁"白名单里）。

### C. 相关文件

- 规则：`src/core/rules.ts`（`doBuild` 10000-10160、`advanceConstruction` 7335-7360、`buildProgress` 2195-2212、`buildSiteError` 9834-9975、`buildSiteIndices` 9802-9823、`buildOutOfRange` 9781-9800）
- 类型：`src/core/types.ts`（`buildDone` 1349-1353、`buildNeed` 1354、`buildRate` 1355-1365、`buildLeft` 1366-1372、`builds/buildPower/buildCost/buildOn/adjacent/produce` 对应段）
- 查询/面板：`src/core/query.ts`（`underConstruction` 184-190）、`src/ui/panel.ts`（`constructionLine` 725-746、可建造按钮 1947-2000）、`src/ui/tutorial.ts`（第三课 485-557）
- 配置：`src/core/config.ts`（`buildCostOf`/`buildPowerOf` 1364-1384；工人 466/611/801/924/1059 行）
- 扩展工人：`src/core/cultivation/units.ts` 184-256（管事/执事/仆役/阵师三阶）、`armor-expansion.ts` 175、`space/station.ts` 1056（核心舱 buildsFree）
- 测试：`scripts/test-rules.ts` 14402-14456（点数/合力叠加）、`scripts/smoke-dom.ts` 12606-12617、`scripts/tests/packs/cultivation.test.ts` 1629/5893、`scripts/tests/packs/space.test.ts` 197/532
- 说明：`src/core/info.ts` 205-225（建造点数/施工能力/可建造）、`src/ui/campaign-briefing.ts` 73-76

---

## 十二·二、建筑系统方案讨论（2026-12-30 第二轮，用户提「借光环机制」，不改代码）

> 用户原话的口径：**一个工人的建造能力包含几个数字**——
> ① 建造能力（每回合多少点数）；② **每回合能立几个工地**（现在一律 1，以后可能改）；③ **建造光环半径**（现在一律 2，和能立起工地的范围一样）。
> 在**自己回合末**，光环把**范围内工地的进度条**加上这个工人的建造能力。
> 好处：工兵死了光环就没了、工地不再「人走力留」；行为变化：**光环范围内多个工地时工人效率翻倍**，用户接受。

### 一、现有代码能借什么 / 要先改什么

| 点 | 现状（代码位置） | 借光环之后 |
|---|---|---|
| 到账时机 | `advanceConstruction(s, nextPlayer)` 在 `doEndTurn` 里**交给下一家之后**、对自己回合开始时算（`rules.ts` 11945）；它只读 `u.buildRate`（`rules.ts` 7333-7355） | 改成**自己回合末**：`doEndTurn` 里的 `onTurnEnd` 能力钩子（`ability-hooks.ts` 1413；`rules.ts` 11888-11920 那段：先取快照、**只跑 `prevPlayer` 的活单位**、`c.self` 是工人、`c.state` 是本周期的 s，`TurnEndCtx` 有 `state/board/self/owner/api`）。顺序在 `e.hooks.onTurnEnd`（扩展层）**之后**、`sweepDead` 之前。**结论：光环到账挂在能力 `onTurnEnd` 钩子上最省事**（不用碰 `advanceConstruction` 的调用点之外的东西）；`advanceConstruction` 要么删掉新的 buildRate 路径、要么只留旧档兼容 |
| 「光环」怎么表达 | AuraSpec 是**给单位加减属性/对敌削弱**的（`allyAtk/allyArmor/foeMovePct/...` + `radius`），由 `auras.ts` 合并；`aura` 字段不是「给工地上进度」这种事 | **不要硬塞进 AuraSpec**。用「**能力带钩子**」表达：新建能力 `ability: 'build-power'`（或 `'builder'`），`hooks: { buildPower: { power: N, sitesPerTurn: 1, radius: 2 } }`（数字写在钩子里 → 以后工人各不相同；`builds` 白名单继续留字段当「能盖什么」） |
| 能力三处清单 | `FlagName`（rules.ts 621）、`hasFlag`（ability-registry 178）、`grantsFlags`（statuses 412）——**布尔标志要三处补**；数值参数用 `stagedFor`/`hooksFor` 读则不用 | 要不要走「三处清单」看形态：如果只是 `abilityById(id).hooks.buildPower`（读数值），不用加布尔标志；如果要 `hasFlag(def,'builder')` 则要补 |
| 到账时**找哪些工地** | 现在只算自己那一座（`advanceConstruction` 按 owner 遍历所有 `underConstruction` 单位，按各自 `buildRate`） | **按半径找**：`c.state.units.filter(u => u.owner===c.self.owner && underConstruction(u) && 同图 && 覆盖格到工人的曼哈顿距离 <= radius)`；**所有工地都加** `power`（多个工地 = 多个都涨，用户已接受） |
| 半径与能建的范围 | `CONFIG.buildRange = 2`（`config.ts` 53）；`buildOutOfRange`（`rules.ts` 9781）算距离；钻井平台 `def.buildRange = 6`、核心舱 `-1`（全图） | 光环半径**先一律 2**；和 `buildRange` 的关系：**「能立在哪」用 `buildRange`，「光环覆盖到哪」用光环半径**（两者都=2 时等价；以后可分开，比如钻井平台能立 6 格远但光环只照 2 格——见问题 4） |
| 每回合能立几个工地 | `doBuild` 不数为某工人立了几座；`buildsFree`（核心舱）不占回合可连造 | 新字段/新钩子数字：`sitesPerTurn`（现在 1）。`doBuild` 里如果**该工人本回合已立的工地数 ≥ sitesPerTurn** 就不能再立（但可能还能续建？见问题 5）；记录放哪：`u.custom['builder:builtTurn']` 记 `{turn, count}` 或 `u.custom.builtTurnCount`（按 `s.turn` 或 `seatTurn`，参考 `skyStepTurn`） |
| 面板/说明 | `info.ts` 219「施工能力 N：每回合投入工地的建造点数。」；`panel.ts` 741-746「施工中 X/Y · 每回合 +N，还要 M 回合」 | 改成光环口径：能力 `summary` 出「建造光环：2 格内的工地每回合 +N 点（每回合可立 M 座）」；工地状态行要算「**此刻范围内**的施工光环之和」而不是存的 rate |

### 二、要用户拍板的细节（问题清单）

1. **「每回合能立几个工地」的含义**：是「每回合最多能**新建**几个工地」（续建不占 quota），还是「每回合能**动手**几次（新建+续建都算）」？现在续建本来就占整回合（`doBuild` 里 `builder.acted=true`），一个工人一回合只能动一次——所以 `sitesPerTurn` 现在=1 时就是「一回合只能动手一次」；以后 >1 才需要「一次 BUILD 之后还能再来一次」的连造逻辑（参考 `buildsFree`）。**建议**：`sitesPerTurn` = 每回合最多新建/动手次数，`buildsFree`（核心舱）保留为特例（不耗行动、不计数）。
2. **续建还保不保留 `buildRate`**：光环方案下工伤是**每回合实算**（看谁的光环罩着），那 `buildRate` 这个字段还有必要吗？建议：**删 `buildRate`**（不再存「每回合到账」），`buildNeed/buildDone` 保留（进度条还得有分母）；`advanceConstruction` 里旧字段兜底（老存档 `buildRate` 有值 → 按旧法加）。
3. **「续建」动作还要不要**：光环自动给进度之后，玩家还要不要手动「再派一个工人去同一座工地「续建」」？如果不要——`doBuild` 的 `site` 分支删掉、工人只负责立工地，进度全靠光环（这样「两个工人同回合叠加」的测试要改成「两个光环」）；如果要——续建就是「让另一个工人也来」（他站到范围内就行），不需要 BUILD 动作。**我倾向删掉自动 BUILD 续建分支**（光环已经是「谁站得近谁出力」），但**保留**「行动：动工」。
4. **光环半径和 `buildRange`**：现在都=2；钻井平台 `buildRange: 6`（能立 6 格外）、核心舱 `buildRange: -1`（全图）——光环半径也按 `buildRange` 走吗？（如果按 `buildRange` 走，钻井平台工人能隔 6 格立，但光环只照 2 格 → 立完第一回合之后进度不涨？）建议：**光环半径独立字段**，现在一律 2；`-1`（核心舱）视为全图；
5. **建筑被打死 / 工地被杀**：光环方案下工兵死了光环消失、下一回合工地就不涨了（自然解决 #2）；如果工兵和工地都死光，工地就停在原进度——要不要「无光环工地自动废掉/消失」？建议：**停摆不消失**，等另一个工人来罩。
6. **面板上的进度文案**：「施工中 X/Y · 每回合 +N（来自光环）」；`buildProgress` 的 `rate` 从「工地存的 buildRate」改成「此刻范围内光圈之和」——如果半径内没工人，rate=0、「还要 ∞ 回合」还是怎么写？
7. **能力化形态**：新能力叫什么、放核心还是扩展（`build-power`「建造光环」？或者一个工人一条 `builder` 能力，把 `builds` 白名单也并进去——顺带把 `builds` 能力化）；`buildPower`/`builds` 字段还留不留（数值参数 vs 改钩子数字）。
8. **AI**：`ai.ts` / `ai-v3.ts` 里建造评分用 `buildPower`、`buildCost`、`buildRange` 的很多处（见 §十二 C）；光环方案下 AI 要**知道**「现在光环盖着几座工地、派这个工人过去能涨几座」——这波要不要一起改（建议先只改规则，AI 沿用现有估值，等规则稳了再动 AI）。
9. **旧存档兼容**：`buildDone/buildNeed` 在、`buildRate` 可能还在；`buildLeft` 旧路径还要不要（见 §十二 A#6）；`save-migrate` 要不要迁。
10. **工人被「光环」覆盖的其他工地**：同一工人同时给多个工地加进度（用户已接受）；**同一个工地被两个工人覆盖 → 两份都加**（`rate = 工A + 工B`），这就是「合力」自然成立。

### 三、改动面（预估，本轮不动）

- 新能力 + 钩子（`ability-hooks.ts` 加 `buildPower` 数值钩子；`AbilityDef` 能力定义；若走 `hasFlag` 就补三处清单）
- `rules.ts`：`advanceConstruction` 改成「每个工人回合末按半径扫工地加进度」/ 或新增 `applyBuildAuras` 在 `onTurnEnd` 之后跑；`doBuild` 去掉 `buildRate` 写入、加 `sitesPerTurn` 计数、去掉/保留续建分支；`buildProgress` 现算半径内光环之和
- `types.ts`：`buildRate` 字段注释改/删；新增 `sitesPerTurn`/`buildAuraRadius`（如果放字段）
- `panel.ts` 进度行文案；`info.ts` 施工能力/光环说明；`tutorial.ts` 第三课（奴隶 8 点/箭塔 16 点两回合，光环口径下一样成立）
- 测试：`test-rules.ts` 14402-14456（两个工兵同回合叠加）改成「光环口径」；others 见 §十二 C

### 四、用户拍板（2026-12-30 第三轮，按此开工）

- **每回合能立几个工地 = 新建几座**（`sitesPerTurn`，续建不存在了）；**`buildsFree` 融合进来**——用 `sitesPerTurn: -1` 表示「不占回合、可连立」（原核心舱的法子），`buildsFree` 字段随之删掉（或只留旧档兼容）。
- **删 `buildRate`**；**不再有续建**（删掉 `doBuild` 的 `site` 分支，工人只立新工地；进度全由光环给）。
- **光环半径单独一个数**（不跟 `buildRange` 混）；现在一律 2；`-1` 可表示全图（同 `buildRange` 写法；核心舱是否全图看数据——它本来就 `buildRange:-1`）。
- **没光环覆盖的工地保持工地状态**（停摆不消失、不清进度）。
- 其余按我倾向（§十二·二·二 里的建议）：`buildDone/buildNeed` 保留、`buildRate` 删；旧档走 `buildRate` 兜底；AI 先不动；`builder` 能力 + `hooks.buildPower` 数字钩子；`sitesPerTurn` 记账放 `u.custom`。

### 五、落地记录（2026-12-30，代码已改）

按用户拍板实现，**建造光环**：
- **能力 `builder`「建造」**（`abilities.ts` 核心能力表 257 条 +1；`hooks: { buildPower: { power, sitesPerTurn, radius } }` 占位默认值）+ 布尔钩子 `builder: true`；`AbilityHooks.buildPower?: BuildPowerHooks`；三处清单补 `builder`（`ability-registry.hasFlag`、`rules.FlagName`、`statuses.grantsFlags`）；`ability-registry.buildPowerSpecOf(def, extra)`（**先读 `def.builderPower`，没有才回退能力默认钩子**）+ `buildPowerValueOf(def)`。
- **兵种表**：14 个工人（本体 5：奴隶 8/磨坊主 12/工程师 18/工头 24/建筑队 32；现代 2：工程兵 36/工程兵团 40；修真 6：仆役 10/执事 18/管事 24/阵师 10/阵师2 14/阵师3 18；装甲 1：工程师 60；空间站核心舱 60）挂 `abilities: ['builder']` + `builderPower: { power, sitesPerTurn: 1, radius: 2 }`（核心舱 `sitesPerTurn: -1` = 不占回合可连立，原 `buildsFree`）。**删字段**：`buildPower`、`buildsFree`。白名单测试去掉这两个、加 `builderPower`（数值参数，同 `carry`/`produce`）。
- **规则层**（`rules.ts`）：
  - `doBuild`：**删续建分支**（不再有「第二个工人往同一工地投」）；开头取 `buildPowerSpecOf`，`sitesPerTurn: -1` 不占回合；`sitesPerTurn >= 1` 每回合最多新建 N 座（记 `builder.custom['build:newSites'] = { turn, count }`，`s.turn` 口径）；动工投 `power` 点、不够落工地（只写 `buildDone/buildNeed`，**不再写 `buildRate`**）。
  - **`applyBuildAuras(s, prevPlayer)`**：`doEndTurn` 里在 `onTurnEnd` 能力钩子之后、切人之前——每个带 `builder` 的活工人给自己光环半径内（同图、同阵营、`coversAuraRadius` 曼哈顿按占地覆盖格；`radius < 0` 全图）的每座在建工地 +`power`，够了 `finishBuild`。工兵死了/走远自然不涨。
  - `buildAuraRateOn(s, site)`（新导出，面板/`buildProgress` 用，现算罩着的光环之和）；`buildProgress` 的 `rate` 改现算（没光环 → 0、`turnsLeft: Infinity`）；`advanceConstruction` 改成**旧档兜底**（工地还带 `buildRate` 数字 → 老法加；`buildLeft` → 每回合 −1）。
  - `types.ts`：`Unit.buildRate` 删（留注释）、`UnitTypeDef.builderPower` 加；`buildLeft` 留作旧档。
- **面板/说明**：`panel.ts` 施工行改「每回合 +N（光环现算）／没有工人光环覆盖，暂时停摆」；可建造按钮 power 走 `buildPowerSpecOf`、显示「不占回合 / 每回合可立 N 座」；`info.ts` 施工能力句改光环口径；`config.buildPowerOf` 读 `builderPower`（旧引用兼容）。
- **测试**：`test-rules` 14437 把「两个工兵同回合叠加」改成「两个工兵的光环罩同一座工地 → `buildAuraRateOn` 变两份」（合力）；桥链测试手工清 `build:newSites` 配额；`smoke-dom` 工地断言 `buildRate` → `buildAuraRateOn` = 8；老档 `moonBridge.buildRate = 1` 用 `as unknown` 写（走旧法兜底）。
- **验证**：tsc 0；`test:rules` 2094/0；`test:ui` 530/0；`npm run manual`（能力 257 条）；手测：活工兵回合末 +8 / 死工兵工地不动 / 两工人光环 16 / 同回合第二座被拒「每回合只能新建 1 座工地」/ 核心舱 `sitesPerTurn:-1`。

---

## 十三、收尾记录（2026-12-30 晚）

**这次能力化线（2026-12-29 立，12-30 收尾）做完的东西**，一眼能查：

| 批次 | 结论 | 位置 |
|---|---|---|
| 本体（0~5e） | `blocksVision`→`blocks-vision`、`autoAttack`→`reaction-shot`、`carry`→`carry-hold`/`carry-deck`、`incomeByTerrain`→`terrain-income`、`produce/adjacent/buildOn`→`camp`/`placement`、`bridges`→`bridge`、`domain`→`naval-surface`/`naval-underwater` | 进度表 2~5e；§三~§五 |
| 奇想（6a~6g） | `hero`→`hero`、`unlockCost`→沙盒 `unitStats`、`summon` 说明、`hatch`→`hatch`、`splitInto`→沙盒 + `mergeInto`→`fuse`、`obstacle`→`obstacle`、`decays`→`decays`、`ammo`→`ammo` | 进度表 6a~6g；§六·一~六·三 |
| 海军/空军（7、7·五） | `carrier-capable`/`carrier-receiver`；飞行层 52 兵挂 `fly-over`、删 `flight`、击落改修真状态 `grounded` | §六·四、§九·二 |
| 修真（8） | 身份/流派/灵矿/产地要求 8 条能力 | §六·六 |
| 黑暗动乱（9） | 4 条身份能力（`corpse-emperor`/`slumber-site`/`not-devourable`/`heir-kin`） | §六·七 |
| 收容（10） | 两座门身份能力 + 按 type 判改查能力 | §六·八 |
| 规矩 + 护栏（11） | `AGENTS.md` 五·四「机制能力化」；`test-rules` 兵种表字段白名单测试 | §十一 |
| 建筑·建造光环（13 第一轮） | `builder` 能力 + `builderPower` 三个数；光环回合末到账；删 `buildRate`/`buildPower`/`buildsFree` | §十二·二 |
| 界面（顺带） | 军营就是普通单位（三页签），产兵/筛选/搜索挪到「动作」页，去掉「打开脚下的军营」按钮 | `.workbuddy/memory/2026-12-30.md` |

**收尾动作**：清掉剩余过时注释（界面层 `flight: true` 的旧说法等）；合并 `origin/main`（v0.9.269）；`npm run ci` 一轮退出码 0；走 PR 合入 main。

**以后加机制**：照 `AGENTS.md` 五·四（先写能力、开关=能力数值留字段、三处清单、说明由能力出、身份能力、环红线、不迁清单、白名单护栏）。
