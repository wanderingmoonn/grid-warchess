# 战斗单位进化链表格合集（升级模式设计参考）

> 这是早期设计稿。v0.9.174 起，请查阅从实际规则导出的[无双兵种进化总表](MUSOU-ROUTES.md)。此稿只记录设计沿革，不再生成游戏数据。

> 基于当前全库现有战斗单位整理（`src/core/config.ts` 本体 + 全部扩展包）。
> **整理原则**：
> 1. **只保留自然、有战术分叉意义的进化链**，不强行把每个单位塞进链里（召唤物、一次性弹药、世界 Boss、孤立特色兵单列在文末“建议独立不入链”清单）。
> 2. **支持多分支进化**：同一个前驱单位可按战局需求分叉为不同定位（如重装推进 / 高机动 / 远程火力 / 英雄化）。
> 3. **本体打底 + 扩展挂载**：本体链（E1→E5）不开任何扩展就能完整走通；开启对应扩展包（`时代军备`、`信息化`、`海军`、`空军`、`装甲/聚变`、`太空`、`奇想` 等）后，自动在已有节点上长出新分支或向上延伸到 E6~E8。
> 4. 所有单位均标注真实中文名与 `id`（括号内为 `时代 / 造价`），方便直接转成升级模式配置表。

---

## 一、本体核心进化链（E1 → E5，可接信息化 E6）

> 不开扩展包时的主干进化树；最后一列标注开启 `pack-contemporary`（信息化）后的自然衔接。

| 兵种系 | E1 青铜 | E2 铁器 | E3 火器 | E4 工业 | E5 现代 | E6 信息化（可选扩展） | 分支说明 |
| --- | --- | --- | --- | --- | --- | --- | --- |
| **一线步兵系** | 民兵 `militia` (25) | 长枪兵 `spearman` (55) | 火枪兵 `musketeer` (130) | 步枪兵 `rifleman` (200) | 突击队 `commando` (341) | 摩托化步兵 `ct_infantry` (340) | 标准全能主力步兵线 |
| **长柄反骑线** | 戈兵 `ge` (30) | 长枪兵 `spearman` (55) | 戟兵 `halberdier` (90) | 步枪兵 `rifleman` (200) | 突击队 `commando` (341) | — | 戈兵与民兵在 E2 合流至长枪兵；长枪兵在 E3 可分叉去**戟兵（近战抗线）**或**火枪兵（转远程）** |
| **远程压制线** | 弓手 `archer` (35) | 长弓手 `longbow` (60)<br>弩兵 `crossbow` (80) | 火枪兵 `musketeer` (130)<br>臼炮 `mortar` (140) | 机枪队 `mg` (175)<br>步枪兵 `rifleman` (200) | 重机枪组 `hmg` (237)<br>火箭炮 `artillery` (418) | 榴弹炮 `ct_howitzer` (360) | 弓手 E2 双分支：长弓（射程4）vs 弩兵（破甲）；火枪/机枪偏向架点压制，臼炮转重炮线 |
| **骑兵 / 装甲线** | 斥候 `scout` (50) | 骑士 `knight` (95) | 骠骑兵 `hussar` (150) | 装甲车 `armoredcar` (270) | 坦克 `tank` (440) | 装甲侦察车 `ct_recon` (320)<br>中型坦克 `ct_tank` (450) | 机动突击与重装突破主线；装甲车在 E5 升坦克，若开信息化也可侧转侦察车 |
| **本体水军线** | 舢板 `boat` (45) | 楼船 `tower_ship` (130) | 炮艇 `gunboat` (130) | 铁甲舰 `ironclad` (300) | *（接海军/时代军备）* | *（接海军/时代军备）* | 本体四代水上主线；渡船 `ferry` 建议走独立两栖/运输线（见海军节） |

---

## 二、时代军备扩展（`era-arms`，E1 → E6）

> `era-arms` 与本体同一套历史军事语境，最适合作为**在本体树上长出细分战术分支**的大合集。

### 2.1 近战与重步分支
| 进化链 | E1 | E2 | E3 | E4 | E5 | E6 | 定位 |
| --- | --- | --- | --- | --- | --- | --- | --- |
| **剑盾重装线** | 轻盾兵 `anc_skirmisher` (32)<br>青铜剑士 `anc_bronzesword` (45) | 军团兵 `anc_legionary` (50)<br>重装步兵 `anc_hoplite` (65)<br>重装军士 `med_manatarms` (78) | 线列步兵 `gp_lineinfantry` (150)<br>掷弹兵 `gp_grenadier` (165) | 堑壕突击队 `ind_trenchraider` (195)<br>火焰喷射器 `ind_flamethrower` (215) | 突击队 `commando` (341) | 机械化步兵 `cnt_mechinf` (380) | 轻盾偏抗线（→重步/重装军士），青铜剑士偏输出（→军团兵/双手剑士） |
| **狂暴破阵线** | 战斧手 `anc_axeman` (34) | 双手剑士 `med_doppelsoldner` (88) | 掷弹兵 `gp_grenadier` (165) | 火焰喷射器 `ind_flamethrower` (215)<br>毒气兵 `ind_gas` (230) | 突击队 `commando` (341) | 特种部队 `cnt_specops` (460) | 高攻近距破防、攻坚清壕 |
| **长矛方阵线** | 戈兵 `ge` (30) *本体* | 瑞士长矛兵 `med_pikeman` (74) | 戟兵 `halberdier` (90) *本体*<br>线列步兵 `gp_lineinfantry` (150) | 步枪兵 `rifleman` (200) *本体* | — | — | 反骑重步支线 |

### 2.2 远程、精锐特战与反装甲分支
| 进化链 | E1 | E2 | E3 | E4 | E5 | E6 | 定位 |
| --- | --- | --- | --- | --- | --- | --- | --- |
| **游击精准线** | 投石兵 `anc_slinger` (30)<br>标枪兵 `anc_javelineer` (32) | 弩兵 `crossbow` (80) *本体* | 猎兵 `gp_sharpshooter` (140) | 堑壕突击队 `ind_trenchraider` (195) | 伞兵 `mod_paratrooper` (374) | 特种部队 `cnt_specops` (460)<br>察打无人机 `cnt_uav` (300) | 精准点杀、机动渗透与侦打 |
| **远射轻弓线** | 努比亚弓手 `anc_nubian` (38) | 长弓手 `longbow` (60) *本体*<br>骑射手 `med_horsearcher` (125) | 猎兵 `gp_sharpshooter` (140)<br>法国龙骑兵 `gp_dragoon` (155) | — | — | — | 高机动远程拉扯（步行转猎兵，上马转骑射→龙骑兵） |
| **反装甲 / 防空线** | — | 弩炮 `anc_ballista` (100) | 长管炮 `gp_culverin` (185) | 榴弹炮 `ind_howitzer` (225) | 反坦克炮 `mod_atgun` (286)<br>高射炮 `mod_flak` (319) | 反坦克导弹 `cnt_atgm` (400)<br>防空导弹营 `cnt_sam` (440) | 直射穿甲炮→现代反坦/防空专精双分支 |

### 2.3 骑兵、战车与重甲机械化分支
| 进化链 | E1 | E2 | E3 | E4 | E5 | E6 | 定位 |
| --- | --- | --- | --- | --- | --- | --- | --- |
| **战车 / 突击装甲线** | 战车 `anc_chariot` (52) | 骑射手 `med_horsearcher` (125)<br>战车堡 `med_wagon` (130) | 法国龙骑兵 `gp_dragoon` (155)<br>胸甲骑兵 `gp_cuirassier` (185) | 装甲车 `armoredcar` (270) *本体*<br>马克 I 坦克 `ind_landship` (330) | 坦克 `tank` (440) *本体*<br>重型坦克 `mod_heavytank` (638) | 主战坦克 `cnt_mbt` (640)<br>武装直升机 `cnt_heli` (520) | 战车两条路线：机动火力（骑射→龙骑→装甲车→武直）vs 重甲推进（战车堡→胸甲→马克I→坦克/重坦→主战） |
| **重装冲击线** | — | 战象 `anc_elephant` (75) | 胸甲骑兵 `gp_cuirassier` (185) | 马克 I 坦克 `ind_landship` (330) | 重型坦克 `mod_heavytank` (638) | 主战坦克 `cnt_mbt` (640) | 极致装甲碾压线 |

### 2.4 攻城与炮兵分支
| 进化链 | E1 | E2 | E3 | E4 | E5 | E6 | 定位 |
| --- | --- | --- | --- | --- | --- | --- | --- |
| **破城攻坚线** | 攻城槌 `anc_ram` (46) | 攻城塔 `med_siegetower` (100)<br>投石机 `med_trebuchet` (128) | 攻城加农炮 `gp_siegecannon` (160) | 榴弹炮 `ind_howitzer` (225)<br>列车炮 `ind_railwaygun` (265) | 自行火炮 `mod_spg` (374) | 自行榴弹炮 `cnt_sph` (500) | 拆城与重型远程压制 |
| **曲射 / 火箭炮线** | — | 投石机 `med_trebuchet` (128) | 臼炮 `mortar` (140) *本体*<br>康格里夫火箭 `gp_rocket` (150) | 战壕迫击炮 `ind_trenchmortar` (200) | 重型迫击炮 `mod_heavy_mortar` (286)<br>火箭炮 `artillery` (418) *本体* | 远程火箭炮 `cnt_mlrs` (520) | 曲射面杀伤与饱和覆盖 |
| **工兵雷战线** | — | — | 工兵 `combat-engineer` (130) | 扫雷兵 `mine-sweeper` (110) | 布雷车 `minelayer-truck` (286) | — | 战地雷区控制支线（可选） |
| **军备海战线** | 三层桨战船 `anc_trireme` (64) | 齿轮帆船 `med_cog` (98) | 风帆战列舰 `gp_shipofline` (205) | 铁甲舰 `ironclad` (300) *本体* | 驱逐舰 `mod_destroyer` (396) | 导弹驱逐舰 `cnt_destroyer` (620) | 时代军备自带的精简海军进化线 |

---

## 三、海军扩展（`naval`，E1 → E6）

> 可直接从本体 E1 `舢板` / `渡船` 起步，在 E2~E6 展开完整的海战五分支。

| 舰种线 | E1（本体） | E2 | E3 | E4 | E5 | E6 | 定位 |
| --- | --- | --- | --- | --- | --- | --- | --- |
| **主力战列线** | 舢板 `boat` (45) | 德罗蒙战舰 `nv_dromon` (132) | 盖伦帆船 `nv_galleon` (240)<br>龟船 `nv_turtle_ship` (245) | 铁甲舰 `ironclad` (300) *本体*<br>浅水重炮舰 `nv_monitor` (330) | 战列巡洋舰 `nv_battlecruiser` (660)<br>战列舰 `nv_battleship` (780)<br>航空战列舰 `nv_aviation_battleship` (860) | 超巡 `nv_large_cruiser` (1050) | 重炮大舰队；E5 可在高速（战巡）、重甲（战列）、载机混编（航战）间三选一 |
| **巡洋 / 护航线** | 舢板 `boat` (45) | 桨帆船 `nv_galley` (110) | 风帆巡航舰 `nv_sailing_frigate` (175) | 护卫舰 `nv_frigate` (310) | 装甲巡洋舰 `nv_cruiser` (400)<br>轻巡洋舰 `nv_light_cruiser` (430)<br>重巡洋舰 `nv_heavy_cruiser` (480) | 濒海战斗舰 `nv_lcs` (520)<br>防空巡洋舰 `nv_aegis` (880) | 机动制海与防空反潜护航 |
| **快艇突袭线** | — | — | 火船 `nv_fireship` (105) | 鱼雷艇 `nv_torpedo_boat` (150) | — | 无人艇 `nv_usv` (240)<br>导弹快艇 `nv_missile_boat` (400) | 低造价高速换血、偷袭主力舰 |
| **潜艇水下线** | — | — | — | 潜艇 `nv_submarine` (300) | 远洋潜艇 `nv_fleet_sub` (420)<br>潜母 `nv_sub_tender` (460) | 常规潜艇 `nv_ssk` (520)<br>攻击核潜艇 `nv_attack_sub` (900) | 隐蔽伏击线（E5 可分支转潜母支援） |
| **两栖 / 航母线** | 渡船 `ferry` (60) | 楼船 `tower_ship` (130) *本体* | 卡拉克帆船 `nv_carrack` (210)<br>宝船 `nv_treasure_ship` (235) | 运输舰 `nv_transport` (300) | 登陆舰 `nv_landing_ship` (210)<br>轻型航空母舰 `nv_light_carrier` (640)<br>舰队航母 `nv_fleet_carrier` (950) | 两栖攻击舰 `nv_amphib` (760)<br>航空母舰 `nv_carrier` (1350) | 运兵大船→两栖投送或改装航母两大路线 |
| **扫雷 / 勤务线** | — | — | — | 扫雷舰 `nv_minesweeper` (220)<br>布雷舰 `nv_minelayer` (240) | 维修舰 `nv_repair_ship` (420) | 舰队补给舰 `nv_oiler` (430) | 水雷战与舰队后勤（也可各自独立不强制进化） |

---

## 四、空军扩展（`air`，E4 → E6）

| 机种线 | E4 工业 | E5 现代 | E6 信息化 | 定位 |
| --- | --- | --- | --- | --- |
| **侦察 / 信息战线** | 侦察气球 `af_balloon` (90) → 侦察机 `af_scout` (150) | 舰载机 `af_naval_plane` (330) *可选分支* | 无人机 `af_drone` (280)<br>预警机 `af_awacs` (620)<br>电子战机 `af_ew` (660) | 视野压制→分支去廉价察打、全图预警或电子干扰 |
| **制空战斗机线** | 双翼战斗机 `af_biplane` (210) | 活塞战斗机 `af_fighter` (340)<br>舰载机 `af_naval_plane` (330) | 喷气战斗机 `af_jet` (700) → 隐身战斗机 `af_stealth` (900) | 夺取制空权（E6 支持同代二次进阶至隐身战机） |
| **对地强击线** | 双翼战斗机 `af_biplane` (210) | 俯冲轰炸机 `af_dive_bomber` (380)<br>强击机 `af_sturmovik` (420) | 武装直升机 `af_heli` (480)<br>攻击机 `af_attack_jet` (620) | 精准反装甲与近距空中支援 |
| **战略轰炸线** | — | 俯冲轰炸机 `af_dive_bomber` (380) → 重型轰炸机 `af_heavy_bomber` (620) | 战略轰炸机 `af_strategic` (950) | 远程拆城与战略打击 |
| **空运投送线** | — | 运输机 `af_transport` (300) | 重型运输机 `af_heavy_transport` (520) | 跨地形战略机动 |

---

## 五、近未来与星际线（`armor-era7` / `armor-era8` / `space-age`，E5 → E8）

> 可直接衔接本体 / 时代军备 E5~E6 单位，让老兵在超长对局里继续升级到机甲与轨道军。

| 进化链 | 前驱（E5~E6） | E7 装甲/轨道 | E8 聚变/星际 | 分支说明 |
| --- | --- | --- | --- | --- |
| **机甲主战线** | 坦克 `tank` / 主战坦克 `cnt_mbt` | 「砧」主战型 `armor_anvil` (520) | 「塔」重型 `armor_tower` (820) | 重甲正面推进 |
| **机甲高机动线** | 装甲车 `armoredcar` / 装甲侦察车 `ct_recon` | 「隼」侦察型 `armor_hawk` (420) | 「猎手」高速 `armor_hunter` (760) | 高速穿插猎杀 |
| **机甲支援 / 蜂群线** | 自行火炮 `mod_spg` / 火箭炮 `artillery` | 「炉」支援型 `armor_forge` (470) | 「蜂群母体」 `armor_swarm` (720) | 火力支援→无人机母舰 |
| **无人机群线** | 察打无人机 `cnt_uav` / 无人机 `af_drone` | 蜂群无人机 `armor_drone` (60) | 重装无人机 `armor_drone2` (110) | 低成本蜂群进阶 |
| **空天步兵线** | 航天员 `astronaut` (E5, 220) → 太空突击队 `space_trooper` (E6, 380)<br>*（也允许 E5 伞兵/突击队转入）* | 轨道空降师 `orbital_trooper` (480) | 轨道空天军 `orbital_guard` (760) | 跨星域空降与轨道作战 |

---

## 六、奇想扩展（`fantasy`，E1 → E6）

> 奇想包单位极多（82 个），天然形成清晰的**种族 / 职业转职树**；末端允许在合适节点进阶为 `英雄`（标注 ★）。

### 6.1 人族与圣光王国系
| 职业线 | E1（本体可接） | E2 | E3 | E4 | E5 | E6 | 分支说明 |
| --- | --- | --- | --- | --- | --- | --- | --- |
| **剑士 / 勇者线** | 民兵 `militia` (25) | 剑士 `swordsman` (70) | 狂战士 `berserker` (120)<br>符文守卫 `rune-guardian` (165)<br>圣骑士 `paladin` (215) | 皇家守卫 `royal-guard` (255)<br>国王 `royal-king` (330)<br>★神圣骑士长 `holy-knight-lord` (470) | ★天使 `angel` (600) | ★圣剑勇者 `sword-saint` (620) | 剑士是人族核心枢纽：三条路（狂暴输出 / 符文铁壁 / 圣光骑士），最终汇聚向圣剑勇者或升格天使 |
| **骑兵 / 龙骑线** | 斥候 `scout` (50) | 骑士 `knight` (95) *本体*<br>精英骑兵 `elite-cavalry` (125) | 诅咒骑士 `cursed-knight` (195)<br>超级重骑 `cataphract` (205)<br>圣骑士 `paladin` (215)<br>皇家骑兵 `royal-cavalry` (235)<br>狮鹫骑士 `griffin-rider` (190) | 龙骑兵 `dragoon-rider` (265)<br>★神圣骑士长 `holy-knight-lord` (470) | 独角兽重骑士 `unicorn-knight` (460) | — | 地面重骑（重骑→皇家/独角兽）、堕落线（诅咒骑士）、空骑线（狮鹫→龙骑兵）三轨分叉 |
| **盗贼 / 刺客线** | 斥候 `scout` (50) | 盗贼 `thief` (85) | 刺客 `assassin` (135) | ★刺客大师 `assassin-master` (430) | — | — | 潜行背刺单挑线 |
| **游侠 / 精灵弓线** | 弓手 `archer` (35) | 游侠 `ranger` (95)<br>半人马 `centaur` (105) | 精灵弓手 `elf-archer` (175) | — | ★精灵女王 `elf-queen` (560) | — | 远射狙击与森林机动线 |

### 6.2 施法者与神秘学系
| 职业线 | E1 | E2 | E3 | E4 | E5 | 分支说明 |
| --- | --- | --- | --- | --- | --- | --- |
| **奥术 / 元素线** | — | 女巫 `witch` (115)<br>吟游诗人 `bard` (115) | 法师 `mage` (150)<br>幻术师 `illusionist` (160) | 元素召唤师 `elementalist` (280)<br>炼金术士 `alchemist` (240) | ★至尊法师 `archmage` (640) | 纯法术爆发（法师→元素→至尊）与辅助控场（诗人→幻术→炼金） |
| **圣职 / 自然线** | — | 牧师 `priest` (105) | 德鲁伊 `druid` (155)<br>圣骑士 `paladin` (215) | — | ★天使 `angel` (600) | 牧师可转自然变形（德鲁伊）或武装圣光（圣骑士→天使） |
| **黑魔法 / 死灵线** | 兽人萨满 `orc-shaman` (95) | 女巫 `witch` (115) | 诅咒师 `curser` (145)<br>巫医 `witch-doctor` (185)<br>死灵法师 `necromancer` (175) | — | — | 死灵法师在 E3 同代可升格为 **★暗夜死灵法师 `night-necromancer` (320)** |

### 6.3 绿皮、巨人与蛮族系
| 种族线 | E1 | E2 | E3 | E4 | E5 | 分支说明 |
| --- | --- | --- | --- | --- | --- | --- |
| **哥布林诡道线** | 哥布林小兵 `goblin-grunt` (20)<br>哥布林投矛手 `goblin-spearthrower` (45) | 哥布林陷阱师 `goblin-trapper` (80)<br>哥布林皮划艇 `goblin-kayak` (60)<br>蜘蛛骑士 `spider-rider` (78) | — | — | — | 前期低费骚扰、布陷阱与水上突袭（短平快，不硬拉到后期） |
| **兽人部落线** | 哥布林小兵 `goblin-grunt` (20) *可选* | 兽人步兵 `orc-grunt` (55)<br>兽人狼骑士 `wolf-rider` (55) | 狂战士 `berserker` (120)<br>牛头人 `minotaur` (155)<br>巨魔 `troll` (170)<br>食人魔 `ogre` (190) | 双头巨人 `two-head-giant` (300) | 石巨人 `stone-giant` (520) | 兽人步兵 E2 亦可直接升格 **★兽人酋长 `orc-chieftain` (300)**；狼骑士可走高机动或转狼人 `werewolf` (E4, 235) |
| **矮人与机关线** | — | 矮人攻城车 `dwarf-siegecart` (150) | ★矮人王 `dwarf-king` (360) | 机关傀儡 `clockwork-golem` (245) | 石巨人 `stone-giant` (520) | 矮人重工与傀儡构装线 |

### 6.4 亡灵、魔物、史莱姆与巨龙系
| 种族线 | E1 | E2 | E3 | E4 | E5 | E6 | 分支说明 |
| --- | --- | --- | --- | --- | --- | --- | --- |
| **亡灵天灾线** | 僵尸 `zombie` (45) | 骷髅 `skeleton` (45) | 幽灵 `ghost` (130)<br>诅咒骑士 `cursed-knight` (195) | 吸血鬼 `vampire` (235) | 骷髅飞龙 `bone-dragon` (430) | — | 僵尸/骷髅可分叉去灵体（幽灵→吸血鬼）或亡灵重骑→骨龙 |
| **蝙蝠 / 血族线** | 蝙蝠 `poison-bat` (35) | — | 鹰身女妖 `harpy` (120)<br>石像鬼 `gargoyle` (150) | 吸血鬼 `vampire` (235) | — | — | 夜行飞行猎手线 |
| **史莱姆成长线** | — | 小史莱姆 `slimelet` (20) → 史莱姆 `slime` (60) | 大史莱姆 `slime-giant` (130) → ★史莱姆牢大 `slime-boss` (520) | — | — | — | 极有特色的吞噬/膨胀成长链 |
| **蛇人 / 异兽线** | 蛇人 `serpent-man` (72) | — | — | 海妖 `siren` (200)<br>九头蛇 `hydra` (360) | — | — | 鳞族双分支：海妖（水陆控场）vs 九头蛇（重装多头巨兽） |
| **恶魔炼狱线** | — | — | 小恶魔 `imp` (55)<br>地狱犬 `hellhound` (155) | — | 恶魔 `demon` (400) | ★邪龙王 `evil-dragon-king` (700) | 恶魔升格路线 |
| **巨龙孵化线** | — | — | — | ★不死鸟 `phoenix` (480) *独立神兽* | — | 魔龙卵 `dragon-egg` (60) → 魔龙 `magic-dragon` (300) → ★邪龙王 `evil-dragon-king` (700) | 魔龙卵本身就是天然进化起点 |

---

## 七、修真扩展（`cultivation`）与黑暗动乱（`dark-turmoil`）

### 7.1 修真扩展（职业转职参考）
> 修真包本身已内置「境界突破」机制；若升级模式同时接入修真，可作为**道途转职树**（E1 炼气士择道入 E2/E3）：

| 道途线 | E1 | E2 | E3 | E4 | 说明 |
| --- | --- | --- | --- | --- | --- |
| **修士道途** | 炼气士 `qi-cultivator` (110) | 剑修 `sword-cultivator` (180)<br>体修 `body-cultivator` (180) | 魔修 `blood-cultivator` (270)<br>魂修 `soul-cultivator` (270) | *（走修真自身境界突破）* | 炼气士四选一转职（正道剑/体、旁门魔/魂） |
| **法宝温养线** | — | 青木剑 `cultivation-artifact-wood` (150)<br>玄石印 `cultivation-artifact-stone` (180) | 寒水镜 `cultivation-artifact-water` (190) | 赤炎珠 `cultivation-artifact-fire` (260) | 可选：五行法宝依次祭炼升阶，或各自独立 |

### 7.2 黑暗动乱（E2 → E6）
| 异化线 | E2 | E3 | E4 | E6 | 说明 |
| --- | --- | --- | --- | --- | --- |
| **古卫体系** | 青铜卫 `bronze-guard` (90) | 暗影卫 `shadow-guard` (120)<br>号卫 `horn-guard` (150)<br>勾魂使 `soul-hooker` (220) | — | — | 古代守护者三分支（潜行/远程号角/突袭） |
| **血脉眷属线** | — | 血医 `blood-medic` (180) *可选* | 眷属 `kindred` (120) → 后裔 `descendant` (200) → 子嗣 `offspring` (320) | 血核 `blood-core` (380) | 非常纯粹的血脉逐代纯化链 |
| **骸骨异化线** | — | — | — | 骸骨 `bone-skeleton` (110) → 尸骸 `bone-corpse` (260) → 不详 `bone-unnamed` (420) | 同代三阶蜕变 |
| **血肉 / 暗影异化线** | — | — | — | 淤血 `blood-pool` (100) → 血肉 `flesh` (150) → 血核 `blood-core` (380)<br>蚀影 `shadow-beast` (90) / 暗影 `shade` (120) → 诡异 `unnamable` (350) / 影主 `shadow-lord` (400) | 黑暗动乱后期多形态升变 |

---

## 八、建议独立、不强行塞入进化链的单位

| 类别 | 单位举例 | 不入链原因 |
| --- | --- | --- |
| **召唤物 / 衍生体** | 幻象 `phantom`、灵体 `cultivator-spirit`、替劫灵身 `cultivation-ling-shen`、化身 `cultivation-clone`、傀儡残躯 `puppet-wreck` | 技能临时产物，非正常养成单位 |
| **四大基础元素** | 水/风/火/土元素 `*-elemental`、树人 `treant` | 召唤物/自然化身，独立定位更清晰 |
| **一次性导弹** | 集束/拦截/巡航/弹道导弹 `missile-*` | 消耗品弹药，不适合作为兵种升级节点 |
| **超规格剧情 Boss** | 红尘仙 `mortal-immortal`、尸骸仙帝 `corpse-emperor` | 数值远超常规体系（数千~上万血），常规升级会彻底破坏平衡 |
| **特殊功能辅助** | 旌旗车 `anc_standard`、航天工程师 `space_engineer`、黑蝗 `black-locust`、傀儡师 `puppet-master`、不死鸟 `phoenix` | 各自机制高度独立，直接保留单兵特色即可 |

---

## 九、后续做「升级模式」的数据结构建议

实现升级模式时，只需一张纯数据边表（按激活的扩展包自动过滤掉本局不存在的 `to` 即可实现“开扩展自动长出新分支”）：

```ts
export interface UnitEvolutionEdge {
  from: string;          // 前驱 unitId
  to: string;            // 目标 unitId（本局未启用该兵种时自动隐藏）
  minCityEra?: number;   // 最低城市时代要求（默认取 target.era）
  /** 升级费用算法：默认差价（max(10, to.cost - from.cost)）或按比例折扣 */
  cost?: number;
  /** 可选门槛：例如需先有击杀/经验才可分支进阶或英雄化 */
  minKills?: number;
  tag?: string;          // UI 分支标签，如 "重装" / "机动" / "空骑" / "英雄化"
}
```

这套设计的最大好处是：
1. **零耦合扩展包**：边表里写全所有分支，运行时按 `state.unitTypes[edge.to]` 是否启用自动裁剪，不开扩展只见本体链，开了扩展立刻冒出分支按钮；
2. **血量按比例继承**：升级后按 `Math.round(hp / oldMaxHp * newMaxHp)` 保留战损（或附带小幅回血奖励），老兵感极强；
3. **支持同代进化与跨代进化**：像 `小史莱姆 → 史莱姆`、`喷气战斗机 → 隐身战斗机`、`眷属 → 后裔 → 子嗣` 都能用同一套边表直接驱动。
