/**
 * 「太空时代」——第一个真正跨到地球之外的扩展。
 *
 * 它现在做三件事：
 *   1. **开局生成月球图**（`moon.ts`）；
 *   2. **火箭发射井**（`silo.ts`）：时代 5 的建筑，2×2，装一个地面单位，
 *      点一下就送进**自己头顶的空间站**（每回合能发几次是井的属性）；
 *   3. **月面战斗**（2026-11-11 接上）：开火、射程、地形掩护、溅射全部按图结算。
 *
 * ── 2026-12-02 删掉了「月球基地 / 月壤采样 / 登月胜利」───────
 *
 * 玩家反馈"建月球基地取胜没意思"，作者也认同：它是**第二条胜利线**，
 * 而且和地面战斗完全脱钩——赢的方式和你在下面打得怎么样无关。
 * 现在的方向是"太空反哺地面"：太空提供的价值体现在地面上，
 * 不再自己开一条赢的路。
 *
 * 月球**这张图**留着：发射井要有个地方可飞、空间站要有个轨道可挂、
 * 月面战斗也还在。去掉的只是"落地展开基地 + 采样 + 一到就赢"。
 *
 * 月球图**不放城市**——所以城市的产兵、升级、胜负判定一行都不用改。
 * 攻城与装卸仍然只认地球：月球上没有城，也没有带 hold 的东西。
 */

import {
  COMM_CAP,
  COMM_PER,
  CORE_DEFS,
  GRAVITY_CAP,
  GRAVITY_PER,
  MATERIAL_CAP,
  MATERIAL_PER,
  LANDING_PAD,
  CARGO_POD,
  CARGO_POD_ID,
  LANDING_PAD_ID,
  OBSERVE_RADIUS,
  RUIN_TURNS,
  STATION_REMOTE_ID,
  STATION_ARMOR,
  STATION_CANNON,
  STATION_CANNON_ID,
  STATION_COMM,
  STATION_HATCH,
  isHatch,
  STATION_HATCH_ID,
  STATION_LAUNCH_ID,
  STATION_DOCK_ID,
  STATION_LAB_GRAVITY,
  STATION_LAB_MATERIAL,
  STATION_LIFE,
  STATION_LAB_GRAVITY_ID,
  STATION_LAB_MATERIAL_ID,
  STATION_COMM_ID,
  STATION_CORE,
  STATION_CORE_ID,
  STATION_REMOTE,
  STATION_SOLAR,
  STATION_THRUSTER,
  activeModuleCount,
  CANNON_ATK,
  CORE_POWER,
  SOLAR_POWER,
  THRUSTER_DRAW,
  THRUSTER_SPEED,
  beginStationSail,
  buildCost,
  cannonActions,
  combatLines,
  combatUnitAction,
  dockActions,
  launchActions,
  launchCore,
  stationDestinations,
  stationLines,
  stationOf,
  stationPowerHtml,
  stationSailProblem,
  stationSpeed,
  ruinActions,
  ruinStation,
  tickStationRuins,
  stationBuildProblem,
  tickStationTravel,
} from './station.ts';
import type { Expansion, UnitActionOption } from '../expansions.ts';
import { MOON_BOARD, MOON_PLANET, MOON_MIN_SIZE, MOON_SIZE_RATIO } from './moon.ts';
import { boardIdOf } from '../board.ts';
import {
  ALL_SILOS,
  ROCKET_SILO,
  SILO_ADVANCED,
  SILO_HEAVY,
  SILO_LIGHT,
  isSiloType,
  announceBuiltSilos,
  holdOf,
  launchProblem,
  launchIntoLane,
  launchesLeft,
  ownStationHere,
  siloLines,
  tickSilos,
} from './silo.ts';
import {
  ALL_MISSILES,
  MISSILE_ABILITY,
  MISSILE_SILO,
  MISSILE_SILO_ID,
  MISSILE_REQUIRES_PACK,
  MISSILE_HOMING_CAP,
  MISSILE_HOMING_PER,
  isMissile,
  missileLifeOf,
  teachMissileSilo,
} from './missile.ts';
import { firedTurnOf } from '../ability-hooks.ts';
import {
  LUNAR_BUILDINGS,
  MONUMENT_ATK_PCT,
  MONUMENT_ID,
  isLunarBuilding,
  lunarWorks,
  monumentWorks,
} from './moon-buildings.ts';
import {
  LUNAR_PRICE_MUL,
  MOON_SETTLEMENT,
  MOON_SETTLEMENT_ID,
  isSettlement,
  settleOnMoon,
  settlementProblem,
  settlementRazed,
} from './settlement.ts';
import { seatsOf } from '../types.ts';
import { cityWorksExternalBonus } from '../city-works.ts';
import { activeExpansions } from '../expansions.ts';
import type { GameState, SkillDef, UnitTypeDef } from '../types.ts';
import { ORBITAL_DROP_SKILL } from './orbital-drop.ts';
import { returnActions, setReturnStation, RETURN_TO_ORBIT_SKILL } from './return-to-orbit.ts';
import { claimStatuses } from '../statuses.ts';
import { ASTRONAUT, CREW_STATION_ABILITY, HULL_REPAIR_ABILITY, ORBITAL_GUARD, ORBITAL_GUARD_ID, ORBITAL_TROOPER, SPACE_ENGINEER, SPACE_TROOPER, SPACESUIT_ABILITY, VOID_WALK_ABILITY } from './astronaut.ts';
import { nodeName, nodeOf, starmapOf } from './starmap.ts';
import { tickTransit, transitCountOf } from './transit.ts';

/**
 * 把发射井加进"会盖房的人"的手艺里。
 *
 * 写在开局而不是兵种数据上，是因为**核心不该认识扩展的词汇**：
 * `config.ts` 里那几支工兵的 `builds` 白名单是本体自己的手艺表，
 * 往里塞一个 `rocket_silo` 等于让没开太空包的局也挂着一个查不到的定义。
 *
 * 判据是"时代够、而且本来就带 `builds`"：这样以后新增的六代、七代工程队
 * 自动也会盖，不用回来改这里。
 */
/**
 * 老存档里的「出舱口」「入舱口」→ 合并后的「舱口」（2026-12-02）。
 *
 * 存档里存的是**兵种 id**，而合并时那两个 id 已经从兵种表里拿掉了。
 * 不迁移的话，老存档读进来会得到"查不到定义的单位"——名字空白、面板空、
 * 而且 `utype()` 兜底出来的定义什么都不是。
 *
 * 迁移只改 `type`：坐标、血量、`custom.cargo`（舱里缓存的人）全部保留，
 * 所以读档之后那座站上的人一个都不会丢。
 */
function migrateHatches(state: GameState): void {
  if (!state.unitTypes[STATION_HATCH_ID]) return;
  for (const u of state.units) {
    if (u.type !== STATION_LAUNCH_ID && u.type !== STATION_DOCK_ID) continue;
    u.type = STATION_HATCH_ID;
  }
}

function teachBuilders(state: { unitTypes: Record<string, { category: string; era?: number; builds?: string[] }> }): void {
  /*
   * 三款分代井（2026-12-02）也走这一条：**按每座井自己的时代**逐条判，
   * 而不是只认 5 代那座基础井。这样六代工兵自动会盖小型/重型，
   * 七代自动会盖高级，不用回来加特例。
   */
  for (const def of Object.values(state.unitTypes)) {
    if (def.category !== 'builder') continue;
    if (!def.builds) continue;
    for (const silo of ALL_SILOS) {
      if ((def.era ?? 0) < (silo.era ?? 0)) continue;
      if (!def.builds.includes(silo.id)) def.builds.push(silo.id);
    }
  }
}

/**
 * 给一个兵种补挂技能。
 *
 * 为什么需要这个：技能定义（`orbital-drop.ts`）要 import `rules.ts`，
 * 而兵种表（`astronaut.ts`）被 `space-age.ts` import，`space-age.ts` 又被
 * `expansions.ts` import——兵种表直接 import 技能会绕成环。
 * 在扩展组装这一步补，就落在环外面了。
 */
function withSkills(def: UnitTypeDef, skills: SkillDef[]): UnitTypeDef {
  return { ...def, skills: [...(def.skills ?? []), ...skills] };
}

export const SPACE_AGE: Expansion = {
  id: 'space-age',
  /* 这个包的状态清单（2026-12-04 状态并表 第 2 步）：定义在 return-to-orbit.ts，这里只声明归属 */
  statuses: claimStatuses('space-age', ['orbital-charge']),
  name: '太空时代',
  blurb: '发射井、空间站与月球战场，将制高点推向轨道。',
  summary:
    `开局在地球外额外生成月球战场（约为地球 ${Math.round(MOON_SIZE_RATIO * 100)}%，最小 ${MOON_MIN_SIZE}×${MOON_MIN_SIZE}），`
    + '可在左下角自由切换地图与星图。时代 5 起可建造「火箭发射井」，将核心舱与地面部队送入轨道展开空间站，'
    + '并沿星图航道航向月球采集资源、部署轨道打击以反哺地面决战。',
  scale: 'large',
  /**
   * 「信息化」不是前置，只是**联动提示**（和奇想包挂第六代英雄同一个写法）：
   * 开了它，这一包里的导弹那几格才会出现；不开也能照常玩太空。
   */
  recommends: [MISSILE_REQUIRES_PACK],
  /** 只有这一包用得到的能力跟着这一包走（见 test-rules 的"能力各归各家"） */
  abilities: [MISSILE_ABILITY, SPACESUIT_ABILITY, CREW_STATION_ABILITY, HULL_REPAIR_ABILITY, VOID_WALK_ABILITY],
  /**
   * 这一包引入的地形（2026-12-02，用户："上帝模式的刷地形只有部分，月球和空间站没有"）。
   *
   * 上帝模式的画笔名单是"本体六种 + 已启用扩展登记的"（见 `sandbox.ts` 的
   * `paintTerrainsFor`）。太空包原来**没登记**，所以刷不出月壤和环形山。
   *
   * 空间站那三种（`deck` / `void` / `wreck`）**也登记**（2026-12-02 用户追加）：
   * "我现在就需要这个来跳过建设空间站和破坏的过程。沙盒模式就不要考虑
   * 什么规则意义了，越自由越好。"
   *
   * 也就是说：想试"一座站被炸开一个口子之后怎么打"，不用真去建站、再真去把它打坏，
   * 直接刷出甲板、刷出破损舱段就行。
   */
  /*
   * 地形的**定义**跟着这个包走（2026-12-03 步 7）。
   *
   * 以前这四种的数值写在核心的 `terrain-defs.ts` 里，核心被迫认识月壤和甲板。
   * 现在它们只存在于这里：没勾太空包的对局，这一局的地形表里根本没有这几个名字，
   * 读老存档碰到它们会按「虚空」兜底 + 打警告（见 terrain-defs 的 resolveTerrainId）。
   *
   * 虚空不在这里——它是**核心**地形（"查不到归属"的兜底值，用户 2026-12-03 定）。
   */
  terrainDefs: [
    {
      id: 'regolith',
      name: '月壤',
      cost: 1,
      def: 0,
      height: 0,
      vision: 0,
      char: 'r',
      note: '月球表面最常见的地形，开阔、没有掩护。',
      boards: ['moon'],
      owner: 'space-age',
      surface: true,
      passage: 'ground',
    },
    {
      id: 'crater',
      name: '环形山',
      cost: 2,
      def: 2,
      height: 1,
      vision: 0,
      char: 'c',
      note: '坑缘的碎石坡，能挡一点，但要爬上去。',
      boards: ['moon'],
      owner: 'space-age',
      surface: true,
      passage: 'ground',
    },
    {
      id: 'deck',
      name: '甲板',
      cost: 1,
      def: 0,
      height: 0,
      vision: 0,
      char: '_',
      note: '空间站铺好的地板。舱段和人都站在这里。',
      boards: ['station'],
      owner: 'space-age',
      surface: false,
      passage: 'ground',
    },
    {
      id: 'wreck',
      name: '破损舱段',
      cost: 2,
      def: 0,
      height: 0,
      vision: 0,
      char: '%',
      note: '被机械臂剪烂的甲板。还能走人、还能从旁边接着铺，但站不住建筑；修复要走「扩建甲板」。',
      boards: ['station'],
      owner: 'space-age',
      surface: false,
      passage: 'ground',
    },
  ],
  /*
   * 这个扩展带来的星球（2026-12-03 步 8）。
   *
   * 一条声明 = 一张图 + 星图上那个节点 + 它的属性 + 它连出去的航线。
   * 加第二颗星球就往这个数组里再放一条，**核心一行不用改**。
   */
  planets: [MOON_PLANET],
  manualNotes: [
    `月球尺寸 = max(${MOON_MIN_SIZE}, round(地球边长 × ${MOON_SIZE_RATIO}))，`
      + '例如 12×12 的地球对应 9×9 的月球、16×16 对应 12×12。',
    '月壤：1 点移动力、无掩护；环形山：2 点移动力、护甲 +2。',
    '月球上不放城市——城市的产兵、升级与"城打光就输"的判定只作用于地球。',
    '<b>火箭发射井</b>：时代 5、2×2、420 金。它有一个货舱，贴着它点「装载」把一个地面单位接进来。',
    '<b>发射只有一个目的地</b>：你头顶（同一个星图节点）的空间站。'
      + '没有站就飞不了——火箭不是地月班车，它只是"地面到轨道"的那一段。'
      + '<b>去月球要先建站</b>：站装上推进器之后能沿航道启航，那才是登月的路。',
    '<b>四种发射井</b>：'
      + '时代 5「火箭发射井」（2×2、发 1 次、装 1）；'
      + '时代 6「小型火箭发射井」（<b>1×1</b>、发 1 次、装 1）与'
      + '「重型火箭发射井」（2×2、发 1 次、<b>装 5</b>）；'
      + '时代 7<b>「高级火箭发射井」（1×1、发 3 次、装 6）</b>。'
      + '<b>高级的反而占地小</b>——高级靠紧凑换运力，重型靠占地换货舱。'
      + '每座井的发射次数、装载量、太空建设折扣都写在它自己的属性里，<b>各算各的</b>。',
    '<b>到站要先卸货</b>：火箭不是把人放到甲板上，而是<b>整舱停进一个容器</b>——'
      + '核心舱或舱口。<b>一个容器只收一个火箭货舱</b>，所以能送多少人由'
      + '"站上有几个空容器"决定，不是由井装多少决定。'
      + '停在容器里的货舱要在它的面板上点「卸下火箭货舱」，一次全卸；'
      + '甲板放不下就不许卸。没卸掉之前，下一趟火箭飞不进来。',
    '<b>每回合发射次数</b>：这是井自己的属性（写在 `traits` 的 `space:launchesPerTurn`，'
      + '基础的火箭发射井是 1 次 / 回合）。用完这一回合就点不动，下回合恢复。',
    '<b>装载数量</b>：同样是井的属性（`traits` 的 `space:hold`）；装载/卸载的动作本身复用本体那套货舱。',
    '<b>恶劣外空环境</b>：月球上<b>所有单位</b>都背着这条——护甲 ÷5（无保底，0 就是 0）、'
      + '移动力减半（保底 1）。它不是地形（和站在哪一格无关），是"进了这张图就生效"。'
      + '结果是很脆：4 甲的小兵在月面上等于没有甲，12 甲的月球基地只剩 2 甲。',
    '<b>航天员</b>：时代 5 的新兵种，<b>不受恶劣外空环境影响</b>（护甲和移动都按原值）。'
      + '别的兵上去护甲归零、走得慢，他不用——所以"登月带谁"从此有了答案。'
      + '航天员也照常受地形和其他规则影响，只是免疫外空环境。',
    '<b>航道</b>：地球和月球之间连着一条地月航道，点火之后单位进入航道飞 1 个回合'
      + '（火箭弹道固定，不受任何加成影响）——顶栏会出现「红方 火箭 1」，双方都看得见。'
      + '在途的单位不在任何棋盘上，<b>打不到</b>：航道只计时，不是战场。'
      + '落地之后当回合不能动。',
    '<b>井藏不住</b>：发射井一建成就会在敌方视野里点亮一整个敌方回合。'
      + '建好之后不再持续暴露——对手只能看见"那里有一座井"。',
    '落地在空间站上<b>离中心最近的一块空甲板</b>，当回合不能再动。发射井本身不会被消耗。',
    '<b>月球定居点</b>：工程队在月面用<b>正常建造流程</b>盖（2×2、月壤平地、时代 5 起），'
      + '完工之后它就是<b>一座真正的城</b>——能产兵、能升级，但<b>不产金</b>。'
      + '<b>月面上采购的兵贵一倍</b>（按图算，地球不受影响）。'
      + '<b>每方最多一座</b>，而且它<b>算在"城丢光就输"里</b>：地球上的城全丢了、'
      + '月球上还留着一座就不算出局——但被拆掉时<b>不留废墟，直接消失</b>'
      + '（留废墟会让人靠来回易手刷城）。',
    '<b>月球建筑</b>（只在<b>本方月球定居点还在</b>时工作）：'
      + '<b>氦-3 采集站</b>（时代 6、月壤）每回合 +127 金；'
      + '<b>钛采矿站</b>（时代 7、<b>环形山</b>）每回合 +175 金；'
      + '<b>纪念碑</b>（时代 5、每方 1 座）本方所有单位伤害 +10%；'
      + '<b>质量投射器</b>（时代 7）：向<b>地球</b>任意一格（<b>要有视野</b>）投下一枚载荷，'
      + '爆心按 320 攻击力结算（和普通攻击<b>同一条算式</b>，吃护甲），半径 3 溅射，'
      + '<b>兵和城都能打</b>；每发 900 金、冷却 7 回合。'
      + '定居点一没，这四座全部停摆。',
    '<b>月球战略定位</b>：登月不设独立胜利条件，而是开辟第二战线——'
      + '通过月球定居点、资源站与质量投射器支援地球决战。',
    '月面上的部队可正常移动与交火，寻路、地形消耗、射程与溅射均按<b>月面地形</b>独立结算。'
      + '**地球与月球之间无法直接互射**；攻城与舰船装卸按各自所在地图独立结算。',
    '<b>怎么拦住别人登月</b>：可以在<strong>发射之前</strong>拆掉发射井、或者杀掉等舱的那支单位；'
      + '也可以跟着登月，在月面上把他打掉。',
    /* ── 下面这些原来是「太空战争」那一册的 ── */

    '<b>空间站</b>：发射井可以直接发射「核心舱」——<b>不用加注、不用装载</b>，只花资源，'
      + '点火就入轨。核心舱决定站的规模（5×5 / 7×7 / 9×9），到轨道时只有正中间一格甲板，'
      + '其余全是虚空。点核心舱的「扩建甲板」选一格挨着已有甲板的虚空，花资源铺出来；'
      + '铺好之后，<b>核心舱本身就能盖舱段</b>——选一块空甲板，付钱就长出来'
      + '（太阳能、维生仓、推进器、研究室、战斗舱段）。'
      + '<b>它一回合能盖好几座，而且够得到本站任意一块甲板</b>；'
      + '站上的建设<b>不需要工程队、不需要运输</b>，钱到位就长。',
    '<b>太空建设折扣</b>：地球上每多一座发射井，站上建设就更便宜一点——'
      + '每座井贡献自己那份（基础井 20%、小型 10%、重型 25%、高级 30%），'
      + '叠加时按贡献从大到小、每多一座乘 0.8 递减。'
      + '没有井时比额定贵 50%；三座基础井基本平价，之后才开始便宜，永远到不了半价。'
      + '所以"多盖井"和"多建站"是同一条投资曲线上的两段。',
    '<b>舱段与能量</b>：空间站有一条<b>自己的能量账</b>（不是地球上的电网）：'
      + `核心舱自带 ${CORE_POWER} 电，每块「太阳能舱」+${SOLAR_POWER}，`
      + `每台「推进器舱」耗 ${THRUSTER_DRAW}。`
      + '电不够就造不出来（按钮会写明还差多少）；万一被打到过载，整站停摆——'
      + '推进器不提速、维生仓与功能舱一起失效。',
    '<b>功能舱段</b>：微重力研究室、材料研究室、通讯模块（遥感模块暂时不提供任何加成）——'
      + '它们<b>必须有一名航天员贴着（上下左右相邻）才会工作</b>，'
      + '没人值守就是一个箱子：不加成、技能也放不出来。'
      + '航天员自己免疫外空环境，所以"派个人上去值班"是这些舱段的前置条件。'
      + '<b>新站展开时自带一名航天员</b>（站在核心舱正下方），所以第一座舱段不用等派人。',
    '<b>轨道观测</b>（核心舱自带，不需要遥感模块）：从轨道上盯着<b>脚下这颗星球</b>的一点，'
      + `曼哈顿 ${OBSERVE_RADIUS} 格内一直亮着。选点每回合可以换一次；`
      + '核心舱被打掉、换一个观测点、或者这座站开去了别的星球，这片情报就失效。',
    `<b>微重力研究室</b>：每座让本方<b>总金币收入 +${Math.round(GRAVITY_PER * 100)}%</b>，`
      + `多座叠加，上限 +${Math.round(GRAVITY_CAP * 100)}%。`,
    `<b>材料研究室</b>：每座让本方<b>所有单位护甲 +${MATERIAL_PER}</b>，上限 +${MATERIAL_CAP}。`
      + '这条加成是<b>给地球上的部队</b>准备的：站内单位仍在「恶劣外空环境」里，'
      + '那 ÷5 会把它吃掉——空间站里的装甲挡不住没有空气，这不是算错。',
    `<b>通讯模块</b>：每座让本方<b>所有单位视野 +${COMM_PER}</b>，上限 +${COMM_CAP}。`,
    '<b>维生仓</b>：造好之后，<b>半径 3 格</b>内的单位不再吃「恶劣外空环境」'
      + '（护甲不再 ÷5、移动不再减半）。航天员本来就免疫，不用罩。'
      + '覆盖是<b>按格算</b>的：站要长大就得多造几座，围着它布置才划算。'
      + '维生仓自己也是密封模块，所以它自己同样不受影响——攻打一座站时，'
      + '它往往是最难拆的那一块。',
    '<b>推进器舱</b>：必须造在核心舱的<b>下半区</b>（不是正下方，整条下缘都行）。'
      + `每台让这座站的<b>航速</b> +${THRUSTER_SPEED}。`
      + '<b>装了推进器，空间站就是飞船</b>：点核心舱出现「启航 → 目的地」，'
      + '沿航道开到别的星球轨道，站内坐标一格不动，变的只是它挂在哪颗星球上。'
      + '航程 = 航道距离 ÷ 航速（向上取整、至少 1 回合），地月距离 6，'
      + '所以 1 台推进器 3 回合、2 台 2 回合、3 台 2 回合、5 台 1 回合。'
      + '<b>火箭不跨星球飞</b>：它只负责"地面 → 自己头顶那座站"，一次到位；'
      + '要从一颗星球去另一颗，只能靠装了推进器的站沿航道开。',
    '<b>星图</b>：左上角面板里点「查看星图」。星图把每颗星球画成一格，'
      + '连线就是航道；点星球能看到轨道上停着哪些站、有没有东西正在飞来，'
      + '还能直接「前往」那张图或那座站。点连线能看到航程与路上的东西。'
      + '只有一张图的局面没有星图可看。',
    /* ── 战斗：P2f ── */
    '<b>看得到的和看不到的</b>：敌方空间站的<b>外形</b>是公开的——甲板铺到了哪、'
      + '哪里被打穿了破口，都画在地图上。但里面装了什么<b>只有核心舱看得见</b>：'
      + '舱段位置、类型、还剩多少血，一律不显示。所以打别人的站，是<b>盲打</b>。',
    '<b>攻击型机械臂</b>：功能舱段（要航天员相邻、要电）。技能「轨道剪」——'
      + '伸出去<b>剪、砸</b>同一轨道上敌方空间站的一格，每回合 1 次，'
      + `造成 ${CANNON_ATK} 伤害（照常扣护甲）。<b>够不到核心舱</b>（那一格连点都点不亮）。`
      + '同一轨道上有两座以上敌方站时，先在面板上「瞄准」一座；只有一座时自动瞄上。'
      + '剪中舱段就结算伤害，<b>剪空就把那一格的甲板剪烂</b>。',
    '<b>破损舱段</b>：被打穿的甲板。它能走人（一格顶两格）、能人从它旁边继续铺甲板，'
      + '但<b>站不住舱段</b>（地板都没了）。修复走核心舱的「扩建甲板」，价格和铺一格虚空一样。'
      + '想拆一座站，就得先剪出一串破口。',
    '<b>太空装甲</b>：不吃电，血厚甲硬（生命 180 / 护甲 14）。它的作用很朴素——'
      + '<b>它站在那儿</b>：机械臂选中的格子上只要有东西，就剪那个东西。'
      + '所以把装甲铺在要保住的甲板上，机械臂就只能剪在它身上。它自己那格甲板也不会被剪烂。',
    '<b>舱口</b>：兼具送出与接收功能，每回合可各执行一次：',
    '　· <b>送出去</b>：舱口旁边的人会合成<b>一个货舱</b>（最多 3 人）整仓送走——'
      + '送到<b>我方空间站的舱口</b>（那边空着时），或<b>敌方空间站的破损舱段</b>（就是登船）。'
      + '送进破口的人当回合不能动；送进我方舱口的整仓货要等一回合才能开始卸。'
      + '舱段（建筑）过不去，只有人过得去。',
    '　· <b>收进来</b>：同轨道我方舱口送来的**整个货舱**先存在这里。'
      + '<b>一个容器只收一个货舱</b>——想再送一仓，得先把这一仓卸空。'
      + '货舱里的人不在棋盘上：看不见、打不到、也不吃外空环境。'
      + '舱口被打掉时，货舱里的人一起没了。',
    '<b>谁能发射</b>：<b>核心舱</b>和<b>舱口</b>都能把身边的人送走（整仓）。'
      + '能接收的收容位是<b>核心舱、舱口、接驳站</b>；能收「空地」货箱的只有'
      + '<b>敌方空间站的破损舱段</b>和<b>没有我方接驳站的星球表面</b>。',
    '<b>空投星球</b>：<b>有我方接驳站</b> → 整仓进接驳站的收容位，点它一个一个卸；'
      + '<b>没有接驳站</b> → 整仓落成一个货箱，<b>砸在图正中、不看地形</b>'
      + '（只要别砸到人），谁都能去点它。',
    '<b>货箱</b>：空投之后落地的是一个「货箱」——'
      + '它就是一个建筑：占一格、挡路、有血有甲，被人打掉里面的人跟着没。'
      + '点它能一个个把人放出来，<b>人放完了箱子自己消失</b>。'
      + '所以"先运到前哨，再慢慢搬进去"是可行的，但那批人在路上是能被截的。',
    '<b>货舱怎么卸</b>：不管这一仓是火箭送上来的、还是舱口送过来的，卸法完全一样——'
      + '<b>一个一个来</b>，面板上每个乘客一个按钮，想先放谁、放哪格，你自己定。'
      + '旁边没空位就先留着，剩下的下次再卸。全卸完了容器才空出来，下一趟货才进得来。',
    '<b>降落到星球</b>：舱口的另一个目的地是<b>所在轨道对应的那颗星球</b>——'
      + '地球轨道上就跳回地球，月球轨道上就跳上月球。默认落在<b>图的正中央</b>'
      + '（城里、水里、被人占着的格子会把它挤到旁边的空地）。降落的人当回合不能动，'
      + '和登船同一口径。',
    '<b>接驳站</b>（2×2，工程队修，每颗星球每方只能有一座）：不发电、不产金，'
      + '唯一的作用是<b>改降落点</b>——你这边的部队降落到这颗星球时，'
      + '不再落在图中央，而是落在接驳站旁边那一圈空地上。'
      + '没有它就只能盲跳正中，有了它，空降才是一次能规划位置的机动。',
    `<b>废墟与接管</b>：核心舱被打掉（或者自己点「拆除」）之后，这座站<b>不会当场消失</b>，`
      + `而是变成废墟：全站停摆、倒计时 ${RUIN_TURNS} 个回合（按原主的回合算）。`
      + '<b>站上任意一个单位</b>都能付维护费接管——核心舱在原位重生、'
      + '所有舱段连同所有权一起归他（名字也换成新主）。'
      + `到期还没人接管，整张棋盘连同上面的人和舱段一起被删掉。`
      + '所以打掉一座站最好是<b>派人进去</b>，而不是隔空打完就走。',
  ],
  /*
   * 导弹（2026-12-02）：**放在基础包里、靠兵种级 requiresPack 门控**。
   * 不开「信息化」时它们不会进兵种表，所以这里写上也没关系——
   * 那一批格子在面板和规则书里都不出现（见 setup.ts 的 expansionUnitsFor）。
   */
  /*
   * 2026-12-02 两个包合并：下面这一批原来在「太空战争」包里。
   * 合并的理由是「上下级」其实没有意义——没有月球就没有轨道站，
   * 拆成两个包只会让玩家开场多看一个勾选框，而玩法上从来没有
   * 「只想要月球、不想要星图」这种局面。
   */
  units: [
    /* 空降技能在这里补上（兵种表那边不能 import 技能定义，见 astronaut.ts 的说明） */
    ROCKET_SILO,
    SILO_LIGHT,
    SILO_HEAVY,
    SILO_ADVANCED,
    ASTRONAUT,
    SPACE_ENGINEER,
    SPACE_TROOPER,
    withSkills(ORBITAL_TROOPER, [ORBITAL_DROP_SKILL]),
    withSkills(ORBITAL_GUARD, [ORBITAL_DROP_SKILL, RETURN_TO_ORBIT_SKILL]),
    ...ALL_MISSILES,
    MISSILE_SILO,
    // 月球定居点（建造阶段是建筑，落成后变成一座城，见 settlement.ts）
    MOON_SETTLEMENT,
    // 月球建筑四件套（氦站 / 钛站 / 纪念碑 / 质量投射器），见 moon-buildings.ts
    ...LUNAR_BUILDINGS,
    /* ── 原「太空战争」：空间站与它的舱段 ── */

    STATION_CORE,
    STATION_SOLAR,
    STATION_LIFE,
    STATION_THRUSTER,
    STATION_REMOTE,
    STATION_LAB_GRAVITY,
    STATION_LAB_MATERIAL,
    STATION_COMM,
    STATION_CANNON,
    STATION_ARMOR,
      STATION_HATCH,
    LANDING_PAD,
    CARGO_POD,
  ],
  hooks: {
    /* ── 原「太空战争」的钩子（2026-12-02 合并进来，内容一字未改）── */
    /**
     * 材料研究室：本方**所有单位**护甲 +3/座，上限 +12（4 座顶满）。
     *
     * 走普通的 `modifyArmor`（和环境除法之前那些加成同一条路）——这条加成
     * **本来就是给地球上的部队用的**：站里那点空间，装甲板再好也挡不住没有空气，
     * 所以它在站内会被「恶劣外空环境」÷5 吃掉，这是有意的，不是漏洞。
     */
    modifyArmor: ({ state, defender, armor }) => {
      const count = activeModuleCount(state, defender.owner, STATION_LAB_MATERIAL_ID);
      const bonus = Math.min(MATERIAL_CAP, count * MATERIAL_PER);
      return bonus > 0 ? armor + bonus : armor;
    },

    /** 通讯模块：本方所有单位视野 +1/座，上限 +3 */
    modifyVision: ({ state, player, base, shared }) => {
      let n = shared?.get(STATION_COMM_ID);
      if (n === undefined) {
        n = Math.min(COMM_CAP, activeModuleCount(state, player, STATION_COMM_ID));
        shared?.set(STATION_COMM_ID, n);
      }
      return n > 0 ? base + n * COMM_PER : base;
    },

    /**
     * 微重力研究室：本方总金币收入 +5%/座，上限 +20%。
     *
     * 按**比例**而不是固定值：收入随城市和地形涨，固定值到后期就等于没有。
     */
    /**
     * 2027-01-01：两颗矿站（氦-3 / 钛）改成**逐单位产出金币**——它们的 `incomeByTerrain` 写好了，
     * 但「有定居点、没在施工」是`modifyYield` 负责挡的（地形上本来就只能建在月壤/环形山，所以按地形给钱就等于按位置给钱）。
     *
     * 另外钛采矿站顺便产粗钛（照无人矿队 / 海上钻井平台的先例）：物料包开着才多给，
     * 这时 `yields.gold` 已经是它自己那份金币，`cityWorksExternalBonus` 按它折一份粗钛。
     */
    modifyYield: ({ state, unit, yields }) => {
      const def = state.unitTypes[unit.type];
      // 月球建筑：没定居点 / 还在施工 → 一分金币都没有（和原来 lunarIncomeOf 里 activeLunarCount 的判定一致）
      if (def && isLunarBuilding(def)) {
        const working = lunarWorks(state, unit.owner)
          && (unit.buildNeed ?? 0) <= (unit.buildDone ?? 0);
        if (!working) {
          const out: typeof yields = { ...yields };
          delete out.gold;
          return out;
        }
        // 有定居点、已完工：照常给（它自己按地形那份金币）。不走下面的「钛站额外粗钛」分支的提前 return，
        // 所以下面统一用 yields.gold 折粗钛（否则钛站永远走不到粗钛）。
      }
      if (unit.type !== 'moon_titanium') return yields;
      if (!activeExpansions(state).some((e) => e.id === 'city-works')) return yields;
      const out: typeof yields = { ...yields };
      cityWorksExternalBonus(state.unitTypes[unit.type]!, yields.gold ?? 0, out);
      return out;
    },
    modifyIncome: ({ state, player, income }) => {
      /*
       * 微重力研究室按比例放大基础收入（2027-01-01 15:29 起，月球建筑的金币已改走自己的
       * `incomeByTerrain` + `modifyYield`，这里不再给它们加固定额）。
       */
      let out = income;
      const n = activeModuleCount(state, player, STATION_LAB_GRAVITY_ID);
      if (n > 0) {
        const rate = Math.min(GRAVITY_CAP, GRAVITY_PER * n);
        out = Math.round(out * (1 + rate));
      }
      // 月球建筑（氦-3 / 钛矿站）的金币已改为逐单位产出（`incomeByTerrain` + modifyYield），这里不再加
      return out;
    },

    /**
     * 纪念碑：本方**所有单位**攻击力 +10%（乘法，全局限 1 座）。
     *
     * 走 `modifyDamage` 而不是给兵种加攻击：`modifyDamage` 拿到的是"攻−甲−地形"
     * 之后的伤害，乘 1.1 就等于"这一下多打一成"——和玩家直觉一致。
     * 若要加成"攻击力"本身，会因为护甲是先减后乘而变成"打越硬的甲越多"，
     * 那不是"攻击 +10%"。
     *
     * 条件是**纪念碑在月球上、没在施工、本方定居点在**——三条都由
     * `monumentWorks` 收在一处。
     */
    modifyDamage: ({ state, attacker, damage }) => {
      if (!monumentWorks(state, attacker.owner)) return damage;
      return Math.round(damage * (1 + MONUMENT_ATK_PCT));
    },

    /**
     * 遥感模块 → **制导**：每座让本方所有导弹类的移动力 +1（2026-12-02，A4）。
     *
     * 为什么是"移动力"而不是"射程"或"瞄准"：导弹的射程只有 3、
     * 寿命只有 3 回合，真正卡它的是**能不能在寿命用完之前飞到目标**。
     * 加快移动力直接解这个结，而且不需要另外一套"锁定"状态。
     *
     * 判定对象用 `isMissile`（查「导弹类」能力），不猜 id 前缀——
     * 以后加巡航弹、弹道弹都自动吃到这条加成。
     *
     * 和别的 `modifyMove` 一个口径：纯函数、只读 state；座数走
     * `activeModuleCount`（有人值守 + 站没断电 + 不在废墟里才算），
     * 所以断电那几座遥感不提供加成，这一点和微重力研究室完全一致。
     */
    /**
     * 月球上造兵，**价格按图统一翻倍**（用户 2026-12-02 定）。
     *
     * 判据只看"产兵点在哪张图"，不看兵种、不看是不是月球定居点自己——
     * 月球上任何一座城（以后的月球城也算）出来的人都翻倍。
     * 这样加兵种、改数值都不用回来动这里。
     *
     * 倍率常量在 `settlement.ts`（`LUNAR_PRICE_MUL`）：它属于"月球"这件事，
     * 规则层只是照着乘。
     */
    modifyCost: ({ unitType, source }) => {
      if (!source) return unitType.cost;
      const where = source.kind === 'city' ? source.city : source.camp;
      if (boardIdOf(where) !== MOON_BOARD) return unitType.cost;
      return Math.round(unitType.cost * LUNAR_PRICE_MUL);
    },

    modifyMove: ({ state, unit, move }) => {
      if (!isMissile(state.unitTypes[unit.type])) return move;
      const n = Math.min(MISSILE_HOMING_CAP, activeModuleCount(state, unit.owner, STATION_REMOTE_ID));
      if (n <= 0) return move;
      return move + n * MISSILE_HOMING_PER;
    },

    /**
     * 核心舱没了 = 这座站变成废墟。
     *
     * 走 `onUnitKilled` 而不是各个伤害来源：核心舱能被打死、被亡语炸死、
     * 被拆（自己点按钮走的是另一条），钩子是唯一一处"任何死法都会经过"的地方。
     * 自拆时核心是我方主动删的，不经过这里——那边自己写 ruin。
     */
    /**
     * 月球定居点完工 → 变成一座真正的城。
     *
     * 为什么放在"完工"而不是"放下工地"那一刻：施工期间它得占 2×2、
     * 能被拆、能显示进度——那些是建筑规则。完工之后才切到城市规则
     * （产兵、升级、算不算输）。两种身份各自用现成机制，不发明中间态。
     */
    onUnitBuilt: ({ state, unit }) => {
      settleOnMoon(state, unit);
    },

    /**
     * 月球定居点被摧毁 → **不留废墟，直接消失**（用户 2026-12-02 定）。
     *
     * 留废墟会开出一条刷城的路：甲造、乙打掉、乙重建、甲再打掉……
     * 一方能靠来回易手刷出无数座城。建筑被拆是就地消失，定居点按建筑算。
     *
     * 走 `onCityRazed`：城"变成废墟"的那一刻。这里把它直接从 `s.cities` 里拿掉、
     * 把四格地形还原成月壤——`isEliminated` 只数 `s.cities`，所以"城丢光"会立刻成立。
     */
    onCityRazed: ({ state, city }) => {
      if (!isSettlement(city)) return;
      settlementRazed(state, city.id);
    },

    onUnitKilled: ({ state, victim, killerOwner }) => {
      if (victim.type !== STATION_CORE_ID) return;
      const board = victim.board;
      if (!board) return;
      const rec = starmapOf(state)?.stations.find((st) => st.board === board);
      if (!rec || rec.ruin) return;
      ruinStation(state, board, victim.x, victim.y, killerOwner, '核心舱被摧毁');
    },

    /**
     * 「每颗星球每方只许有一座接驳站」。
     *
     * 传进来的 `state` 是**建造者那张图**的投影，所以 `units` 就是这颗星球上
     * 的全部单位——直接数就是"这个星球上有几座"。
     */
    buildProblem: ({ state, player, typeId, x, y }) => {
      /*
       * 舱段：只能盖在甲板上、推进器只能在下半区、电要够。
       * 判据在 `station.ts` 的 `stationBuildProblem`（和原来那些技能里的闸是同一套）。
       * 注意这里拿到的 `state` 是**建造者那张图的投影**，所以它能直接数站上的东西。
       */
      const stationProblem = stationBuildProblem(state, player, typeId, x, y);
      if (stationProblem) return stationProblem;
      /*
       * 月球定居点：每方一座。
       * 判据写在 settlement.ts（`settlementProblem`），这里只负责把它接上——
       * 核心那条 `buildProblem` 是"这一格能不能建"，正好也是玩家看到"不能建"的地方。
       */
      if (typeId === MOON_SETTLEMENT_ID) return settlementProblem(state, player);
      /*
       * 纪念碑：每方 1 座（用户定）。
       * 判据是"月球上已有一座没在施工的"——施工中的那座也算（否则能连排两个工地）。
       */
      if (typeId === MONUMENT_ID) {
        const have = state.units.some(
          (u) => u.owner === player && u.type === MONUMENT_ID && u.hp > 0,
        );
        if (have) return '每方只能有一座纪念碑';
      }
      if (typeId !== LANDING_PAD_ID) return null;
      const have = (state.units ?? []).filter(
        (u) => u.type === LANDING_PAD_ID && u.owner === player,
      ).length;
      return have > 0 ? '这颗星球上你已经有一座接驳站了（每颗星球每方只能有一座）' : null;
    },

    /**
     * 敌方空间站：只看得到"壳"，看不到里面装了什么。
     *
     * 甲板铺到哪是公开的（`playerView` 里站内所有格本来就全可见），所以
     * "这座站有多大、哪里有破口"玩家一直知道。但舱段装在哪、装的是什么，
     * 只有核心舱例外——核心舱是整座站的中心，看不见它就没法判断该往哪儿打。
     *
     * 于是轨道剪是**盲剪**：选一格，剪中舱段算你运气好，剪空就是剪烂甲板。
     * 这条规矩把"太空装甲铺在哪"变成了一个真正的决定。
     */
    hideUnit: ({ state, unit, viewer }) => {
      const board = unit.board;
      const st = board ? starmapOf(state)?.stations.find((x) => x.board === board) : undefined;
      if (!st) return false;
      if (st.owner === viewer) return false;
      return unit.type !== STATION_CORE_ID;
    },

    onMatchStart: ({ state }) => {
      // 老存档里的出舱口 / 入舱口就地改成合并后的「舱口」
      migrateHatches(state);
      // 会盖房的人先学会盖井（没开太空包的局连这个类型都没有，见上面）
      teachBuilders(state);
      /*
       * 月球定居点 + 四座月球建筑：**直接加进同时代那几个工人的建造列表**。
       *
       * 2026-12-02 用户定：不做"学习"那套——每个时代本来就有自己的建筑工人
       * （5 代建筑队 / 6 代工兵 / 7 代工程机组），把这几件东西加进对应那一代
       * 的 `builds` 就行。所以这里按"工人的时代 ≥ 建筑的时代"一条判，
       * 不做跨代继承、也不做"老工人学会新东西"。
       */
      for (const def of Object.values(state.unitTypes)) {
        if (def.category !== 'builder') continue;
        if (!def.builds) continue;
        if ((def.era ?? 0) < (MOON_SETTLEMENT.era ?? 0)) continue;
        if (!def.builds.includes(MOON_SETTLEMENT_ID)) def.builds.push(MOON_SETTLEMENT_ID);
        for (const b of LUNAR_BUILDINGS) {
          if ((def.era ?? 0) < (b.era ?? 0)) continue;
          if (!def.builds.includes(b.id)) def.builds.push(b.id);
        }
      }
      // 接驳站：每颗星球每方一座，工程队要先学得会
      for (const def of Object.values(state.unitTypes)) {
        if (def.category !== 'builder') continue;
        if ((def.era ?? 0) < LANDING_PAD.era!) continue;
        if (!def.builds) continue;
        if (!def.builds.includes(LANDING_PAD_ID)) def.builds.push(LANDING_PAD_ID);
      }
      // 导弹发射井同一处口径；兵种表里没有导弹时（没开信息化）它学不到
      if (state.unitTypes[MISSILE_SILO_ID]) {
        for (const def of Object.values(state.unitTypes)) {
          if (def.category !== 'builder') continue;
          teachMissileSilo(def.builds, def.era ?? 0);
        }
      }
      /*
       * 造星球 / 建星图**不在这里做**（2026-12-03 步 8）。
       *
       * 核心在 `setup.ts` 里统一调 `ensureDeclaredPlanets(state)`：
       * 照着 `SPACE_AGE.planets` 这份声明造图、建星图。
       * 扩展不需要写任何钩子，只要声明。
       *
       * 这里只剩"读档之后立刻把星图补出来"这一句（老存档没有这个字段时，
       * `starmapOf` 会按现有棋盘补一张）。
       */
      starmapOf(state);
    },

    /**
     * 每回合推自己的那些"计时器"：加注、在途火箭、在航的站、废墟倒计时。
     *
     * 全按"谁的东西谁推进"来算——飞着的、正在倒数的，都归主人管。
     */
    onTurnStart: ({ state, player }) => {
      tickSilos(state, player);
      tickTransit(state, player);
      tickStationTravel(state, player);
      tickStationRuins(state, player);
    },

    /**
     * 回合结束再喊一次"新井立起来了"。
     *
     * 施工可能就在这个回合里完成（对面回合里被补完，或者你刚盖好）。
     * 只在回合开始喊会漏掉它，对手那一整回合都看不见——"井藏不住"就白写了。
     * 这里喊完正好赶上交给下一位：`s.current` 已经换人，点亮立刻生效。
     */
    onTurnEnd: ({ state, player, api }) => {
      announceBuiltSilos(state, player);
      /*
       * 注意：这个钩子的 `player` 是"刚刚交棒出去的那一方"，而 `state.current`
       * 已经是下一位了。导弹要判"这一回合是谁在打"，所以两边都用得上：
       * 归属按 `player`（打的人），回合号按 `state.turn`（此时已经 +1）。
       * `firedTurn` 记的是**开火当时**的回合号，所以比较的是 `state.turn - 1`。
       */
      const firedTurn = state.turn - 1;
      /*
       * 导弹的两种死：**开过火 → 回合末自毁**、**到寿自毁**。
       *
       * 归属用钩子给的 `player`（和 `announceBuiltSilos` 同一个数）：它指
       * "刚刚交棒出去的那一方"，也就是这一回合该收场的导弹的主人。
       *
       * 为什么不用能力里的 `onTurnEnd`（`MISSILE_ABILITY` 里那条本来就写着）：
       * 扩展这一条**每条都会跑**，而能力那条只在 `stagedFor` 认得出钩子名时才跑，
       * 认不出来就静默不执行——不报错、也不生效，只在某一局表现为
       * "导弹活到了下回合"。放在这里能确定它真的会消失。能力里那一条保留着，
       * 作为"这个兵种怎么死"的说明书（改文案时以它为准），但**执行以这里为准**。
       *
       * 自毁只把血扣到 0，清场交给规则层的 `sweepDead`（纪律同 TurnEndCtx）。
       * 殉爆不在这里：那是 `MISSILE_ABILITY` 的 `onDeath`，谁打死都走那条。
       */
      for (const u of [...(state.units ?? [])]) {
        if (u.owner !== player || u.hp <= 0) continue;
        const def = state.unitTypes[u.type];
        if (!def?.abilities?.includes(MISSILE_ABILITY.id)) continue;
        const fired = firedTurnOf(u) === firedTurn;
        const age = state.turn - (u.bornTurn ?? state.turn);
        const life = missileLifeOf(u.type, def);
        const expired = life > 0 && age >= life;
        if (!fired && !expired) continue;
        // 先写战报再扣血：后面那一步会把人清掉
        api.pushLog(state, player, fired ? `${def.name} 打完这一轮，自毁` : `${def.name} 燃料耗尽，自毁`);
        api.hurt(state, u, u.hp);
        /*
         * 直接置 0 而不是 `api.hurt`：`hurt` 会被"守御阵/受伤转移"这类钩子接住，
         * 一枚没油的导弹把自己炸到别人身上——那是殉爆该做的事，不是寿终。
         * 置 0 之后由规则层的 `sweepDead` 统一走死亡流程（亡语照常触发）。
         */
      }
    },

    unitActions: ({ state, unit, viewer }) => {
      if (unit.owner !== viewer) return [];

      /*
       * 废墟：站上**任何**单位都能付维护费接管（不管是谁的兵）。
       * 放在最前面——废墟里的舱段一个按钮都不该有。
       * （2026-12-02 合并「太空战争」时从那边搬过来的）
       */
      const salvage = ruinActions(state, unit);
      if (salvage.length > 0) return salvage;

      /*
       * 有多座站时，"返航"要能选回哪一座（2026-12-03 用户报的）。
       * 只有一座时 `returnActions` 返回空数组，面板上不出现多余按钮。
       */
      if (unit.type === ORBITAL_GUARD_ID) {
        const picks = returnActions(state, unit);
        if (picks.length > 0) return picks;
      }

      /*
       * 非发射井：核心舱启航 / 拆除、机械臂转向、舱门收放。
       * 这几条原来是「太空战争」包里的同一条 `unitActions`，合并后并到这里。
       */
      if (unit.type === STATION_CORE_ID) {
        const rec = stationOf(state, unit);
        if (!rec) return [];
        const problem = stationSailProblem(state, rec);
        const out: UnitActionOption[] = [];
        for (const d of stationDestinations(state, rec)) {
          out.push({
            id: `station:sail:${d.to}`,
            group: '启航',
            label: `启航 → ${nodeName(state, d.to)}`,
            detail: `航程 ${d.turns} 回合（航速 ${stationSpeed(state, rec)}）`,
            note: problem ?? '条件齐了',
            disabled: !!problem,
          });
        }
        /*
         * 拆除：走完整毁灭流程（先废墟、N 回合后消失），不是当场删。
         * 二次确认是必须的——这一下把站里所有人也一起送上了倒计时。
         */
        if (!rec.ruin) {
          out.push({
            id: 'station:scuttle',
            group: '拆除',
            label: '拆除这座空间站',
            detail: `当场进入废墟：${RUIN_TURNS} 个回合内谁都能花钱接管，到期连同舱段和人一起消失`,
            note: '不可撤回',
            confirm: '拆除之后这座站会立刻变成废墟，N 个回合后彻底消失（连同上面的人）。确定？',
          });
        }
        /*
         * 核心舱**也是容器**（火箭到站停在这里），而且它**也能发射**（2026-12-02）：
         *   · `dockActions`：卸货（一人一个按钮）
         *   · `launchActions`：把身边的人送走（别的站的收容位 / 破口 / 星球）
         * 不并进来就会 return `out`，那两条分支永远走不到。
         */
        return [...out, ...launchActions(state, unit), ...dockActions(state, unit)];
      }
      if (unit.type === STATION_CANNON_ID) return cannonActions(state, unit);
      /*
       * 舱口：一个口，进出都在这里（2026-12-02 由出舱口 + 入舱口合并）。
       * 两组按钮一起给——"送出去"和"卸下来"本来就是同一个门的两件事。
       */
      if (isHatch(unit.type)) return [...launchActions(state, unit), ...dockActions(state, unit)];
      /*
       * 核心舱和入舱口都是**容器**（火箭到站停在这里），都要有「卸下火箭货舱」。
       * 核心舱自己那两个技能（扩建 / 观测）在 `skills` 里，不冲突——
       * 这里是"单位动作"，和技能是两套按钮。
       */
      /*
       * 货箱（2026-12-02）：落在空地上的那一坨。它只有一个动作——卸人。
       * 复用 `dockActions`（里面就是"一舱人、一人一个按钮"那套）。
       */
      if (unit.type === CARGO_POD_ID || unit.type === LANDING_PAD_ID) {
        return dockActions(state, unit);
      }
      if (unit.type === STATION_CORE_ID) {
        return dockActions(state, unit);
      }

      if (!isSiloType(unit.type)) return [];
      // 还没盖完（有几座建筑是"工地"状态）：按钮一律不给
      if ((unit.buildNeed ?? 0) > (unit.buildDone ?? 0)) return [];

      const out: UnitActionOption[] = [];

      /*
       * 发射核心舱：**不看次数**——核心舱不算"发射一趟人"。
       * 它是把站送上去，和运兵是两件生意，共用一个发射台而已。
       */
      for (const core of CORE_DEFS) {
        const coreCost = buildCost(state, unit.owner, core.cost);
        out.push({
          id: `silo:core:${core.id}`,
          group: '空间站',
          label: core.name,
          detail: core.blurb,
          note: `${coreCost} 金`,
          disabled: state.players[unit.owner].gold < coreCost,
        });
      }

      /*
       * 发射：目的地**只有一种**（自己的空间站），所以不再有"选目的地"这一步。
       * 加注也删了（2026-12-02 用户定），只受"每回合几次"限制。
       */
      const cargo = unit.cargo ?? [];
      const problem = launchProblem(state, unit);
      const here = nodeOf(state, unit);
      const board = here ? ownStationHere(state, here.id, unit.owner) : undefined;
      const left = launchesLeft(state, unit);
      out.push({
        id: 'silo:launch',
        group: '发射井',
        label: '发射',
        detail: board
          ? `把货舱里的东西送进「${state.boards?.[board]?.name ?? board}」（航程 0，点火即到）`
          : '头顶没有自己的空间站——这一井暂时飞不了',
        note: problem ?? `本回合还剩 ${left} 次`,
        disabled: !!problem,
      });
      out.push({
        id: 'silo:hold',
        group: '发射井',
        label: '货舱',
        detail: `一共 ${holdOf(state.unitTypes[unit.type])} 格：贴着井点「装载」把地面单位接上来`,
        note: `${cargo.length} / ${holdOf(state.unitTypes[unit.type])}`,
        disabled: true,
      });
      return out;
    },

    onUnitAction: ({ state, unit, actionId }) => {
      // 空间站那一摊（启航、拆除、机械臂、舱门）
      if (actionId.startsWith('silo:core:')) {
        return launchCore(state, unit, actionId.slice('silo:core:'.length));
      }
      if (actionId.startsWith('station:sail:')) {
        const rec = stationOf(state, unit);
        if (!rec) return '这支部队不在任何空间站上';
        return beginStationSail(state, rec, actionId.slice('station:sail:'.length));
      }
      if (
        actionId.startsWith('station:aim:')
        || actionId.startsWith('station:launch:')
        || actionId.startsWith('station:unload:')
        || actionId.startsWith('station:unpack:')
        || actionId === 'station:salvage'
        || actionId === 'station:scuttle'
      ) {
        return combatUnitAction(state, unit, actionId);
      }

      // 返航目标：面板上一个站一个按钮（见 `returnActions`）
      if (actionId.startsWith('return:station:')) {
        if (!setReturnStation(state, unit, actionId)) return '那不是你的一座空间站';
        return null;
      }

      if (isSiloType(unit.type) && actionId === 'silo:launch') return launchIntoLane(state, unit);
      return `认不出这个操作：${actionId}`;
    },

    getUnitPanelLines: ({ state, unit, viewer }) => {
      if (unit.type === STATION_CORE_ID) return stationLines(state, unit);
      // 战斗舱段各有各的账（瞄着谁、舱里几个人、本回合还能不能发射）
      const combat = combatLines(state, unit);
      if (combat.length > 0) return combat;
      return siloLines(state, unit, viewer);
    },

    /**
     * 站的能量条。
     *
     * 挂在**格子卡**上而不是 `getUnitPanelLines`：那个只能吐纯文本，
     * 而这里要的是一条能一眼看出"用掉多少"的横条。
     * 只给自己的东西画：对面站里的舱段本来就不下发（`hideUnit`），
     * 拿残缺数据算出来的余量是错数，不如不显示。
     */
    getTilePanelHtml: ({ state, unit, viewer }) => {
      if (!unit || unit.owner !== viewer) return null;
      const power = stationPowerHtml(state, unit);
      if (!power) return null;
      const rec = stationOf(state, unit);
      const rename =
        rec && unit.type === STATION_CORE_ID && unit.owner === viewer
          ? `<button class="btn btn-sm" data-act="star-rename" data-id="${rec.board}" title="给这座空间站起个名字">给空间站改名</button>`
          : '';
      return power + rename;
    },

    /**
     * 顶栏徽章：**在途的火箭**。
     *
     * 登月倒计时那条已经删了（2026-12-02 去掉登月胜利，见文件头）。
     * 留在这里的理由只有一条：天上飞着的东西藏不住，
     * 对手得读得到"还有几回合到"，才谈得上在落点等它。
     */
    topbarBadges: ({ state }) => {
      const out: Array<{ id: string; text: string; hint: string }> = [];
      /*
       * 在途的火箭也是**公开**的：天上飞着的东西藏不住，
       * 而且对手得读得到"还有几回合到"，才谈得上在落点等它。
       * 每方一条（取最近的那一枚），不按人头刷屏。
       */
      // 2026-12-18 第 3.2 步：席位 id 开放后按这一局在场席位走（收容物席、第 7 家也可能发火箭）
      for (const owner of seatsOf(state)) {
        if (transitCountOf(state, owner) === 0) continue;
        const trips = (state.transit ?? []).filter((t) => t.owner === owner);
        const soonest = Math.min(...trips.map((t) => Math.max(0, t.left)));
        const who = state.players[owner].name;
        out.push({
          id: `space-transit-${owner}`,
          text: `${who} 火箭 ${soonest}`,
          hint:
            `${who}有 ${trips.length} 枚火箭在航道上，最快 ${soonest} 个回合后落地；` +
            '落点固定写在发射井面板上，可以在那里等它',
        });
      }
      return out;
    },
  },
};

/*
 * 这个包的地形定义交给核心（2026-12-03 步 7 本来在这里手动调
 * `registerTerrainDefs`；2026-12-20 R1 / A 步起改由 `expansions.ts` 的
 * 注册表统一扫 `EXPANSIONS` 的 `terrainDefs`，这里不再手动登记）。
 *
 * `void` 不在这里：它是核心地形（"查不到归属"的兜底值）。
 */

