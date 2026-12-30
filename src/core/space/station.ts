/**
 * 空间站：核心舱飞上轨道，展开成一张小棋盘。
 *
 * ── 三条设计上的取舍 ────────────────────────────────────
 *
 * 1. **不运输、不施工队**。站上的东西全靠"花资源"直接长出来：
 *    铺一格甲板、造一座舱段。玩家不用先派工兵，也不用等施工回合。
 *    太空战争的节奏已经够慢（发射 1 回合、航程 1 回合），再叠一层运输
 *    就只剩等待了。
 *
 * 2. **棋盘大小由核心舱型号决定**。5×5 / 7×7 / 9×9——同一套规则，
 *    不同的"地皮"。站一开始只有正中间一格，其余全是 `void`，
 *    所以"这个站能长多大"在发射那一刻就定了。
 *
 * 3. **建设费用吃"太空建设折扣"**，而折扣来自地球上火箭井的数量：
 *    井越多越便宜，但边际递减、软上限 +50%（见 `buildRate`）。
 *    于是"多盖井"和"多建站"是同一条投资曲线上的两段，而不是两个独立系统。
 */

import { terrainPassable } from '../terrain-defs.ts';
import type {
  Board,
  BoardId,
  GameState,
  PlayerId,
  SkillDef,
  StarLane,
  StarNodeId,
  StarStation,
  Transit,
  Unit,
  UnitTypeDef,
} from '../types.ts';
import { boardIdOf, boardOf, boardName, EARTH, idxOn, setBoardTile } from '../board.ts';
import { tileAtOn } from '../query.ts';
import { footprintOf } from '../query.ts';

import { addSkillPart } from '../skill-decl.ts';
import { lanesFrom, laneDistance, nodeById, nodeName, nodeOf, peekStarmap, stationSurfaceBoard, starmapOf } from './starmap.ts';
import { cellName, registerOrbitArrival } from './transit.ts';
import { ASTRONAUT_ID } from './astronaut.ts';
import { isArmorHazard, registerHazardExempt } from '../hazard.ts';
import { registerReconAlive, setRecon } from '../recon.ts';
import type { UnitActionOption } from '../expansions.ts';

export const STATION_CORE_ID = 'station-core';
export const STATION_SOLAR_ID = 'station-solar';
export const STATION_LIFE_ID = 'station-life-support';
export const STATION_REMOTE_ID = 'station-remote';
export const STATION_LAB_GRAVITY_ID = 'station-lab-gravity';
export const STATION_LAB_MATERIAL_ID = 'station-lab-material';
export const STATION_COMM_ID = 'station-comm';
export const STATION_THRUSTER_ID = 'station-thruster';
/* ── 战斗舱段（2026-11-12）─────────────────────────────────────────
 * 前四个是"让站能打仗"，后三个是"把人送进别人家"。
 * 拆成四个 id 而不是一个"武器舱"，是因为它们的造价、耗电、位置约束
 * 各不相同，玩家在面板上也要一眼分清。
 */
export const STATION_CANNON_ID = 'station-cannon';
export const STATION_ARMOR_ID = 'station-armor';
/**
 * 「舱口」——一个口，进也走它、出也走它（2026-12-02 用户定）。
 *
 * 原来是两个建筑：「出舱口」把人打出去、「入舱口」接住送来的人。
 * 玩家反馈"没必要搞成两个"，合并之后：
 *   · **进**：同轨道我方舱口送来的人先存在这里（原入舱口的职责）；
 *   · **出**：把相邻的人送到同轨道我方舱口，或者敌方站上的破口（原出舱口的职责）。
 *
 * 两个旧 id **保留成别名**：存档里存的是 id，删掉它们等于让老存档里
 * 那座建筑变成"查不到定义的单位"。所以下面 `STATION_HATCH_IDS` 三个都认。
 */
export const STATION_HATCH_ID = 'station-hatch';
/** @deprecated 2026-12-02 并入「舱口」。老存档里还会出现，判定一律走 `STATION_HATCH_IDS` */
export const STATION_LAUNCH_ID = 'station-launch';
/** @deprecated 同上 */
export const STATION_DOCK_ID = 'station-dock';

/** 所有"舱口"的 id（新的 + 两个老名字） */
export const STATION_HATCH_IDS: readonly string[] = [
  STATION_HATCH_ID,
  STATION_LAUNCH_ID,
  STATION_DOCK_ID,
];

/** 这个单位是不是舱口（不管新旧 id） */
export function isHatch(id: string): boolean {
  return STATION_HATCH_IDS.includes(id);
}

/**
 * 能收"一个火箭货舱"的容器（2026-12-02）：**核心舱和入舱口**。
 *
 * 定义在这里而不是 `silo.ts`：`station.ts` 是底座（`silo.ts` 要 import 它），
 * 反过来 import 会咬成环。而"哪些建筑能收货"本来就是站自己的知识。
 */
export const CONTAINER_IDS: readonly string[] = [
  // 货箱自己也是个容器（能装一仓货、能卸）
  'cargo-pod',
  // 接驳站：星球上的收货点（2026-12-02）
  'landing-pad',
  STATION_CORE_ID,
  // 舱口（含两个老名字：存档里可能还是 station-launch / station-dock）
  STATION_HATCH_ID,
  STATION_LAUNCH_ID,
  STATION_DOCK_ID,
];

/**
 * 发射井类的兵种 id（`silo.ts` 里定义，这里只放一份**名单**）。
 *
 * 为什么名单在 `station.ts`：折扣计算要用它，而折扣在 `station.ts` 里，
 * `silo.ts` 又 import `station.ts`——反过来 import 会咬成环。
 * 两边的一致性由 `silo.ts` 自己断言（见那边的 `ALL_SILO_IDS` 注释）。
 */
export const SILO_TYPE_IDS: readonly string[] = [
  'rocket_silo',
  'rocket_silo_light',
  'rocket_silo_heavy',
  'rocket_silo_advanced',
];

export function isSiloType(id: string): boolean {
  return SILO_TYPE_IDS.includes(id);
}

/** 这座井给太空建设打几折（0 = 不打折）。键名和 `silo.ts` 的 `SILO_DISCOUNT_KEY` 一致 */
export function stationDiscountOf(def: UnitTypeDef | undefined): number {
  const raw = def?.traits?.['space:stationDiscount'];
  return typeof raw === 'number' && raw > 0 ? raw : 0;
}

/**
 * 上线测试期的**采用率折扣**：太空建设的额定价整体打七折。
 *
 * 为什么现在要动价格：这一包的门槛是"先花一大笔钱建井、再花一大笔钱发核心舱"，
 * 玩家在没体验过轨道玩法之前，看到的只有一串"很贵"，于是根本不会去用——
 * **用不上的东西测不出问题**。先把基础费用压下来换采用率，等有人用了再按实测
 * 调回去（数值平衡本来也留到内容冻结之后）。
 *
 * 只乘在**额定价**上，和"太空建设折扣"（发射井数量那条曲线）相乘，
 * 所以 0 座井仍然是最贵的一档（×1.5）。想调回去只改这一个数。
 */
export const PRICE_CUT = 0.7;

/** 额定价（会乘折扣，也会被 PRICE_CUT 打折） */
export const EXPAND_BASE_COST = 80;
/** 一块太阳能舱的额定价（会乘折扣） */
export const SOLAR_BASE_COST = 240;
/** 一台推进器舱的额定价（会乘折扣） */
export const THRUSTER_BASE_COST = 420;
/** 一座维生仓的额定价（会乘折扣） */
export const LIFE_BASE_COST = 360;
export const REMOTE_BASE_COST = 380;
export const GRAVITY_BASE_COST = 450;
export const MATERIAL_BASE_COST = 450;
export const COMM_BASE_COST = 340;
export const CANNON_BASE_COST = 620;
export const ARMOR_BASE_COST = 300;
export const LAUNCH_BASE_COST = 380;
/** 合并后「舱口」的造价：出舱口 380 / 入舱口 320 取中 */
export const HATCH_BASE_COST = 350;
export const DOCK_BASE_COST = 320;

/**
 * 功能舱段（遥感 / 两个研究室 / 通讯）**必须相邻一名航天员**才工作。
 *
 * "相邻"按 4 邻域算，和移动、扩建、装卸同一套口径——玩家已经在用那套判断
 * "贴不贴得上"。8 邻域会让人以为斜角也算，而移动不能斜走。
 */
export const CREW_REACH = 1;

/** 「随军技师」能力：带它的人才能给舱段值班（见 `abilities.ts`） */
const CREW_ABILITY = 'crew-station';
/* 生产舱（每回合 +6 金、204 金造价 = 34 回合回本）2026-12-02 删掉了：
 * 地面经济单位一般 5~6 回合回本，它在太空里造钱既奇怪又亏模。
 * 空间站现在不再产金币，它换来的是"地面做不到的事"，不是现金流。 */

/* ── 能量：每座空间站自己的一条账 ──────────────────────────────
 *
 * 和「装甲与装配」里的电力同一条口径：**能量是派生指标，不是库存**。
 * 每次现算 `供 - 耗`，不攒、不存。
 *
 * 但两者的**范围**不同：装甲那边是"一方所有单位共用一条电网"，
 * 这里必须**每座站各算各的**——两座站隔着几万公里，不可能互相供电。
 * 所以 `stationPower` 收的是"哪张站棋盘"，不是"哪个玩家"。
 *
 * 数值取整是有意的：玩家在面板上要能心算"再来一块太阳能够不够"。
 */
/** 核心舱自带的一点电：让新站至少能带一座舱段，不至于开局就断电 */
export const CORE_POWER = 10;
/** 一块太阳能舱发多少电 */
export const SOLAR_POWER = 12;
/** 一台推进器吃多少电 */
export const THRUSTER_DRAW = 15;
/**
 * 一座维生仓吃多少电。
 *
 * 定成 8 而不是 12：核心舱自带 10 电，玩家造下第一座维生仓时不该立刻过载——
 * 那就变成"必须先造太阳能才能维持生命"，一步都走不动。
 * 8 让第一座刚好够，第二座就得先扩电，这才是"能量约束搭配"该有的节奏。
 */
export const LIFE_DRAW = 8;

/** 功能舱段的耗电（都要相邻航天员才工作，见 `isStaffed`） */
export const REMOTE_DRAW = 10;
export const GRAVITY_DRAW = 12;
export const MATERIAL_DRAW = 12;
export const COMM_DRAW = 8;
export const CANNON_DRAW = 14;
/**
 * 太空装甲**不耗电**。
 *
 * 它是一块焊在甲板上的板子，没有任何"要通电才工作"的东西。这不是随手给的
 * 优惠：如果它也吃电，"保护地板"就变成"先为了防御再造一块太阳能"，
 * 而防的那一格可能只要 80 金就能重铺——玩家不会去造第二块太阳能来救一格甲板。
 */
export const ARMOR_DRAW = 0;
export const LAUNCH_DRAW = 8;
/** 合并后「舱口」的耗电：出舱口 8 / 入舱口 6 取中 */
export const HATCH_DRAW = 7;
export const DOCK_DRAW = 6;

/**
 * 攻击型机械臂一次剪多疼（再照常扣护甲、扣地形掩护、过环境）。
 *
 * 30 这个数是"两下剪不断一块新装甲板"的量级：装甲舱 180 血、站内护甲被
 * 环境折过之后基本是 2~3，一下约 27~28。于是"守着破口"至少要挨七八下——
 * 防守方有整整两个回合去补人，而不是被一下剪穿。
 */
export const CANNON_ATK = 30;
/**
 * **一个货舱最多装几个人**（2026-12-02 改口径）。
 *
 * 原来叫"入舱口能缓存几个单位"——那是"散兵一个个进"的时代。
 * 现在统一成"一个容器只收一个货舱"，所以这个数变成了**货舱的容量**：
 * 舱口送人一次最多装 3 个，装不满也是一舱。
 */
export const DOCK_CAPACITY = 3;

/**
 * 落在空地上的货箱的血量与护甲（2026-12-02）。
 *
 * 用户："不同的发送货箱的单位发送出来的货箱的生命值和护甲不一样"。
 * 目前的发货方只有空间站舱口，所以这两个数是舱口货箱的。
 * 以后有别的发货方（比如被打下来的运兵船），在 `makePodUnit` 里按来源挑。
 */
export const POD_HP = 60;
export const POD_ARMOR = 4;

/**
 * 废墟能撑几个"原主的回合"。
 *
 * 3 = 攻方至少要守住三个回合才能吃干抹净，守方也还有一次反打的机会。
 * 再长就变成"打林战"，再短就没人来得及接管。
 */
export const RUIN_TURNS = 3;
/**
 * 接管一座废墟的维护费：底价 + 每格规模。
 *
 * 按**规模**而不是按"里面剩几座舱段"算，是因为舱段对敌人不可见
 * （`hideUnit`）——按数量定价等于把情报标了价。5×5 的站 500 金、9×9 的 740。
 */
export const SALVAGE_BASE_COST = 200;
export const SALVAGE_PER_SIZE = 60;

/**
 * 核心舱周围自带的甲板：**十字四格**。
 *
 * 2026-12-02 起，新站展开时核心舱上下左右四格直接就是甲板。
 * 理由不是"更便宜"，是**缩短第一次操作**：以前一个新站只有一个格子，
 * 想造第一座舱段得先点两次「扩建甲板」；现在一入轨就能直接开工。
 *
 * 为什么是十字而不是 3×3：3×3 等于把 5×5 的站一口气送出近一半地皮，
 * "扩建"这件事就没有意义了；十字刚好够放下第一座舱段和一个人。
 */
export const CORE_DECK_OFFSETS: Array<[number, number]> = [[0, 0], [1, 0], [-1, 0], [0, 1], [0, -1]];

/**
 * 核心舱周围自带的一名航天员。
 *
 * 同样是为了缩短流程：功能舱段要求"相邻一名航天员才工作"，
 * 以前新站展开后第一件事是造火箭把她送上去，等于要先空跑两三回合。
 * 现在核心舱自带一名——**这也就是发射火箭时本来就该派的那一个人**。
 */
export const CORE_CREW_BOARD = 'astro';

/** 核心舱「轨道观测」的点亮半径（曼哈顿距离） */
export const OBSERVE_RADIUS = 3;

/** 接驳站：太空部队降落的落点由它决定 */
export const LANDING_PAD_ID = 'landing-pad';
/**
 * 每颗星球每方一座。
 *
 * 它不走 `buildCost`（那是站内建设的账，乘的是太空建设折扣），而是一座
 * **地表建筑**，价格走通用的 `recruitResCost`——所以 `PRICE_CUT` 在这里
 * 手工乘一次，别让同一包里两套定价口径。
 */
export const LANDING_PAD_COST = Math.round(320 * PRICE_CUT);

/**
 * 微重力研究室：每座 +10%，软上限 +40%。
 *
 * 2026-12-02 从「+5% / 上限 +20%」加倍：生产舱（每回合产金）删掉之后，
 * 这座舱是空间站**唯一能用金币衡量产出**的东西，5% 在时代 5（单城 82 金
 * 一回合）只值 4 金，配不上它的造价与电。
 * 上限从 20% 抬到 40%，保持的还是"4 座顶满"那个形状：
 * 前两座每座 +10% 都很实在，第五座起再多造就不赚了。
 */
export const GRAVITY_PER = 0.1;
export const GRAVITY_CAP = 0.4;
/** 材料研究室：每座全方护甲 +3，软上限 +12（4 座顶满） */
export const MATERIAL_PER = 3;
export const MATERIAL_CAP = 12;
/** 通讯模块：每座全方视野 +1，软上限 +3 */
export const COMM_PER = 1;
export const COMM_CAP = 3;

/**
 * 维生仓的覆盖半径（曼哈顿距离，含自己那一格）。
 *
 * 为什么是半径而不是"全站"：全站豁免让维生仓变成一次性开关——站再大、
 * 人再多，一座就够，它就只是一笔必交的税。半径逼玩家把舱段围着它布置，
 * 站要长大就得再添一座，于是"站越大越贵"这条曲线自然长出来。
 */
export const LIFE_RADIUS = 3;

/** 每台推进器给航道加多少速度（速度 1 + n） */
export const THRUSTER_SPEED = 1;

/** 一种核心舱：定的是**站的棋盘边长**，核心舱本身是同一个兵种 */
export interface CoreDef {
  id: string;
  name: string;
  /** 站棋盘边长 */
  size: number;
  /** 额定价（会乘折扣） */
  cost: number;
  blurb: string;
}

export const CORE_DEFS: CoreDef[] = [
  { id: 'core-outpost', name: '哨站核心舱', size: 5, cost: 600, blurb: '5×5：小，但便宜，够放几座舱段' },
  { id: 'core-station', name: '空间站核心舱', size: 7, cost: 900, blurb: '7×7：标准尺寸，能铺出像样的站' },
  { id: 'core-hub', name: '枢纽核心舱', size: 9, cost: 1400, blurb: '9×9：大，贵，够放一整排舱段' },
];

export function coreDef(id: string): CoreDef | undefined {
  return CORE_DEFS.find((c) => c.id === id);
}

// ── 太空建设折扣 ─────────────────────────────────────────────────────

/**
 * 每座井按自己的贡献打折，**叠加时边际递减**（用户 2026-12-02 定）。
 *
 * ── 为什么是"每座井贡献一个百分比" ──────────────────────────────────
 *
 * 原来是 `0.5 − 0.8^n`（n = 井的数量），所有井一视同仁、只数数量。
 * 现在有了分代井，得让"重型井比小型井更值钱"能表达出来，于是把那条式子
 * 展开成"每座井贡献多少"：
 *
 *   第 1 座贡献 20%、第 2 座 16%、第 3 座 12.8%……（每多一座乘 0.8）
 *
 * **数值和原来完全等价**——基础井（`space:stationDiscount = 20`）排在前面的
 * 结果就是 0.5 − 0.8^n 那一串。所以这一改对既有对局的影响是零。
 *
 * ── 三条口径（用户定）────────────────────────────────────────────────
 *
 *   1. 每座井的贡献取它自己的 `space:stationDiscount`（百分比）；
 *   2. 递减系数 0.8，按**贡献从大到小**排序（玩家不用算计"先盖哪座"）；
 *   3. "没有井就贵 50%"那个常数保留。
 */
export const DISCOUNT_ON_CONST = 0.5;
export const DISCOUNT_DECAY = 0.8;

/** 这一方所有**盖好了的**井各自贡献多少（已排序：从大到小） */
export function siloDiscounts(s: GameState, player: PlayerId): number[] {
  const out: number[] = [];
  for (const u of s.units) {
    if (u.owner !== player || !isSiloType(u.type)) continue;
    // 还没盖完的井不该开始打折，否则"先拍三座地基"就成了刷折扣
    if ((u.buildNeed ?? 0) > (u.buildDone ?? 0)) continue;
    const pct = stationDiscountOf(s.unitTypes[u.type]);
    if (pct > 0) out.push(pct / 100);
  }
  return out.sort((x, y) => y - x);
}

/**
 * 折扣率：正数 = 减免，负数 = 加价。
 *
 * ```
 * rate = 0.5 − (1 − Σ 贡献_i × 0.8^(i−1))        i 从 1 开始，按贡献降序
 * ```
 *
 * 只有一种井时退化成老的 `0.5 − 0.8^n`（每座都贡献 20%），所以
 * 既有对局的数值一分不变。
 */
export function buildRate(s: GameState, player: PlayerId): number {
  const list = siloDiscounts(s, player);
  /*
   * **逐项相加，不是连乘**。
   *
   * 老公式 `0.5 − 0.8^n` 展开之后是"第 k 座井带来 0.2 × 0.8^(k−1)"，
   * 也就是**从 0.5 这个基准上累加**（0.5 − 0.8^n = −0.5 + Σ…）。
   * 连乘算出来是另一条曲线（两座 −17.2% vs 老的 −14%），对不上"影响为零"。
   *
   * 所以：`rate = 0.5 − 1 + Σ 贡献_k`，贡献按"从大到小"排、每座再乘 0.8^(k−1)。
   * 只有基础井（都是 20%）时，退化成 Σ 0.2×0.8^(k−1) = 1 − 0.8^n，
   * 正好是老公式。
   */
  let sum = 0;
  list.forEach((pct, i) => {
    if (pct <= 0) return;
    sum += pct * Math.pow(DISCOUNT_DECAY, i);
  });
  // 上限：永远不能把价格打到 0（`DISCOUNT_ON_CONST - 1 = -0.5` 是"最多半价"）
  return Math.min(1, DISCOUNT_ON_CONST - 1 + sum);
}

/** "等效井数"：给规则书和面板用的近似数字（老的 `siloWeight` 的替代） */
export function siloWeight(s: GameState, player: PlayerId): number {
  return siloDiscounts(s, player).length;
}

/** 按折扣算出来的实际价格（至少 1 金，免得算成免费） */
export function buildCost(s: GameState, player: PlayerId, base: number): number {
  return Math.max(1, Math.round(base * PRICE_CUT * (1 - buildRate(s, player))));
}

// ── 棋盘 ─────────────────────────────────────────────────────────────

/**
 * 造一张空间站棋盘：正中间是甲板，其余是虚空。
 *
 * `coreDeck` 为真时，核心舱上下左右四格也一起铺成甲板（见 `CORE_DECK_OFFSETS`）。
 * 默认给真——玩家真正造出来的站都是这一档；`createStationBoard(id, n, name)` 这种
 * 三参数的老写法保持"只有中心一格"，界面测试和手搓图还靠它。
 */
export function createStationBoard(
  id: string,
  size: number,
  name: string,
  coreDeck = true,
): Board {
  const n = Math.max(3, Math.round(size));
  const mid = (n - 1) / 2;
  const deck = new Set<number>();
  const offsets = coreDeck ? CORE_DECK_OFFSETS : [[0, 0]];
  for (const [dx, dy] of offsets) {
    const x = mid + dx;
    const y = mid + dy;
    if (x < 0 || y < 0 || x >= n || y >= n) continue;
    deck.add(y * n + x);
  }
  const tiles = [];
  for (let y = 0; y < n; y++) {
    for (let x = 0; x < n; x++) {
      tiles.push({
        terrain: deck.has(y * n + x) ? ('deck' as const) : ('void' as const),
        cityId: null,
      });
    }
  }
  return {
    id,
    kind: 'station',
    name,
    w: n,
    h: n,
    tiles,
    // 环境同样不在这里挂（2026-12-03 步 3）：站内重力 0 / 气压 0 → 自动推两条
    /*
     * 站内条件（2026-12-03 步 1）：失重 + 真空。
     *
     * 重力用 0 而不是"很小"：站内就是飘着的。用户 2026-12-03 说
     * "0 或者 1，反正比地球小很多"，0 更能表达"失重"。
     *
     * 注意**和「微重力研究室」不冲突**：那个舱是"研究微重力"的地方（加金币），
     * 不是说站里有重力。
     */
    attrs: { gravity: 0, pressure: 0 },
  };
}

/** 这座站是不是空间站（按图判断，别拿 id 前缀猜） */
export function isStationBoard(s: GameState, board: string): boolean {
  return s.boards?.[board]?.kind === 'station';
}

/* ===========================================================================
 * 能量：每座站自己的一条账
 * ======================================================================== */

export interface StationPower {
  supply: number;
  demand: number;
  headroom: number;
  cores: number;
  solars: number;
  thrusters: number;
  lives: number;
  /**
   * 供电不足。所有耗能舱段一起停机：推进器不提速、维生仓与功能舱不起作用。
   *
   * 为什么是"整站停"而不是"按顺序挑几个停"：玩家在面板上看到的是
   * 一条红条 + 一个负数，最直觉的解释就是"这站电不够，停摆了"。
   * 挑着停需要另一套优先级规则，而玩家没有理由猜到那个优先级。
   */
  brownout: boolean;
}

/**
 * 这张棋盘对应的站记录（不是站就 undefined）。
 *
 * 和 `stationOf(unit)` 分开：很多地方手上只有 board id（能量、废墟倒计时、
 * 列表角标），没有单位可传。
 */
export function stationRecordOf(s: GameState, board: string): StarStation | undefined {
  return peekStarmap(s)?.stations.find((st) => st.board === board);
}

/**
 * 这座站是不是废墟（核心舱已经没了，只剩抢修窗口）。
 *
 * 判据只有 `StarStation.ruin` 一个：**别去数"核心舱还在不在"**——
 * 核心舱被自拆、被打掉、被遣散是三条路径，漏一条就出现"没有核心舱却还
 * 在给加成"的站。ruin 是显式状态，写一次管到底。
 */
export function isRuined(s: GameState, board: string): boolean {
  return !!stationRecordOf(s, board)?.ruin;
}

/**
 * 一座站的能量账。
 *
 * 收的是**哪张站棋盘**，不是"哪个玩家"——两座站隔着几万公里，
 * 不可能互相供电。这也是它和 `armor.energyReport`（一方共用一股电）的区别。
 */
export function stationPower(s: GameState, board: string): StationPower {
  /*
   * 废墟：整站断电。
   *
   * 为什么不"照常算出来、再让各处自己判"：这座站已经没有核心舱了，
   * 太阳能板没人接线、舱段没人维护——**物理上就是没电**。
   * 在这里返回 brownout 之后，所有"断电就停摆"的既有判据（航速、
   * 维生仓、功能舱加成）一次全部失效，不用再逐处补 `isRuined`。
   */
  if (isRuined(s, board)) {
    return {
      supply: 0,
      demand: 0,
      headroom: 0,
      cores: 0,
      solars: 0,
      thrusters: 0,
      lives: 0,
      brownout: true,
    };
  }
  let supply = 0;
  let demand = 0;
  let cores = 0;
  let solars = 0;
  let thrusters = 0;
  let lives = 0;
  // `?? []`：界面测试会拿一个只带 starmap 的假 state 来算航程，
  // 这里不该因为"没有 units 字段"就炸
  for (const u of s.units ?? []) {
    if (u.hp <= 0 || boardIdOf(u) !== board) continue;
    switch (u.type) {
      case STATION_CORE_ID:
        cores += 1;
        supply += CORE_POWER;
        break;
      case STATION_SOLAR_ID:
        solars += 1;
        supply += SOLAR_POWER;
        break;
      case STATION_THRUSTER_ID:
        thrusters += 1;
        demand += THRUSTER_DRAW;
        break;
      case STATION_LIFE_ID:
        lives += 1;
        demand += LIFE_DRAW;
        break;
      case STATION_REMOTE_ID:
        demand += REMOTE_DRAW;
        break;
      case STATION_LAB_GRAVITY_ID:
        demand += GRAVITY_DRAW;
        break;
      case STATION_LAB_MATERIAL_ID:
        demand += MATERIAL_DRAW;
        break;
      case STATION_COMM_ID:
        demand += COMM_DRAW;
        break;
      case STATION_CANNON_ID:
        demand += CANNON_DRAW;
        break;
      case STATION_HATCH_ID:
      case STATION_LAUNCH_ID:
      case STATION_DOCK_ID:
        demand += HATCH_DRAW;
        break;
      /* 太空装甲 ARMOR_DRAW = 0：不挂 case 就是不吃电，见那个常量的注释 */
      default:
        break;
    }
  }
  return {
    supply,
    demand,
    headroom: supply - demand,
    cores,
    solars,
    thrusters,
    lives,
    brownout: demand > supply,
  };
}

/** 这支兵所在站的能量账（不在站上返回 null） */
export function stationPowerOf(s: GameState, u: Unit): StationPower | null {
  const board = boardIdOf(u);
  if (!isStationBoard(s, board)) return null;
  return stationPower(s, board);
}

/**
 * 维生仓的豁免：站上有在役的维生仓、且这个单位在它的覆盖半径内，
 * 就不吃「恶劣外空环境」。
 *
 * **读时算，不写回 `board.hazard`**：写回去的话，维生仓被打掉、站被拆、
 * 存档读入这几条路径只要漏一条，那座站就会永久免疫——而这种"永久"没人查得出来。
 *
 * 维生仓**自己也豁免**（`some` 里不排除自己）：它是一个密封的生命维持模块，
 * 本来就该比普通舱段结实一点，也顺带成为攻打一座站时"先拆哪个"的答案。
 */
registerHazardExempt((s, unit, h) => {
  /*
   * 2026-12-03 步 4：判据从"id 是某个字符串"改成"这条在不在折护甲"。
   *
   * 为什么必须改：环境现在是从图属性**推**出来的（id 变成 `low-pressure`），
   * 而旧判据认的是 `space-vacuum`。不改成看效果的话，维生仓会突然罩不住人。
   * 实际上步 3 切算账路径时，两个用例当场红了——就是这个原因。
   *
   * 维生仓挡的是"没有可呼吸的空气"，所以只免**管护甲**的那一条（气压不足）。
   * 它挡不住"重力小"——站内本来就失重，那不是维生仓管的事。
   */
  if (!isArmorHazard(h)) return false;
  const board = boardIdOf(unit);
  if (!isStationBoard(s, board)) return false;
  // 断电 = 生命维持停摆。和"断电的推进器不提速、功能舱加成失效"同一条口径
  if (stationPower(s, board).brownout) return false;
  return s.units.some(
    (v) =>
      v.type === STATION_LIFE_ID &&
      v.hp > 0 &&
      v.owner === unit.owner &&
      boardIdOf(v) === board &&
      Math.abs(v.x - unit.x) + Math.abs(v.y - unit.y) <= LIFE_RADIUS,
  );
});

/* ===========================================================================
 * 航行：装了推进器，空间站就是飞船
 * ======================================================================== */

/** 站脚下那颗星球（实现在 `starmap.ts`，避开循环依赖，见那里的说明） */
export { stationSurfaceBoard };

/** 这支兵所在的站记录（不在站上返回 undefined） */
export function stationOf(s: GameState, u: Unit): StarStation | undefined {
  const board = boardIdOf(u);
  return starmapOf(s)?.stations.find((st) => st.board === board);
}

/**
 * 这座站在役的推进器数。
 *
 * 断电的站算 0——"装了但没通电"不该推得动一座站。玩家在面板上能看见过载，
 * 也该在航速上看见后果。
 */
export function stationThrusters(s: GameState, station: StarStation): number {
  const p = stationPower(s, station.board);
  return p.brownout ? 0 : p.thrusters;
}

/** 这座站的航速：标准 1 + 在役推进器数 */
export function stationSpeed(s: GameState, station: StarStation): number {
  return 1 + stationThrusters(s, station) * THRUSTER_SPEED;
}

/**
 * 空间站开过一段航道要几回合：**距离 ÷ 速度**。
 *
 * 这才是"距离 ÷ 速度"该待的地方。火箭的航程是固定的（见 `transit.laneTurnsFor`）——
 * 火箭是一次性投送，弹道写死；站是自己开过去的，推力越大越快。
 */
export function stationSailTurns(s: GameState, station: StarStation, lane: StarLane): number {
  return Math.max(1, Math.ceil(laneDistance(lane) / stationSpeed(s, station)));
}

/** 启航前的检查。和面板共用一句话，免得"按钮写着能飞、点下去说不能" */
export function stationSailProblem(s: GameState, station: StarStation): string | null {
  if (station.ruin) return '这座站已经成了废墟，飞不了';
  if (station.travel) {
    return `正在驶向${nodeName(s, station.travel.to)}（还有 ${Math.max(0, station.travel.left)} 回合）`;
  }
  if (!starmapOf(s)) return '这一局没有星图';
  if (lanesFrom(s, station.at).length === 0) return '这里没有可去的航道';
  if (stationThrusters(s, station) === 0) return '至少要一台推进器舱才能启航';
  return null;
}

/** 从这座站出发能去哪些节点（含各自航程） */
export function stationDestinations(
  s: GameState,
  station: StarStation,
): Array<{ to: StarNodeId; lane: StarLane; turns: number }> {
  return lanesFrom(s, station.at).map(({ lane, to }) => ({
    to,
    lane,
    turns: stationSailTurns(s, station, lane),
  }));
}

/**
 * 给空间站改名。
 *
 * 为什么要能改：一个轨道上停两座站时，默认名只差一个编号，
 * 「前往 红方的空间站 1 / 2」这种按钮玩家要数着点。让自己起名是最省事的解法。
 *
 * 名字存在 `boards[id].name`——它就是面板、星图、名单共用那一份，
 * 所以改完处处都变，不需要再同步别的地方。
 */
export function renameStation(s: GameState, board: string, name: string): string | null {
  const b = s.boards?.[board];
  if (!b || b.kind !== 'station') return '这不是一座空间站';
  const next = name.trim().replace(/\s+/g, ' ');
  if (!next) return '名字不能是空的';
  if (next.length > 14) return '名字最多 14 个字';
  b.name = next;
  return null;
}

/**
 * 启航：**只改一个字段**。站内坐标、单位、甲板全都不动，
 * 到港时把 `at` 改成目的地。这就是"不用真挪坐标"的实现。
 */
export function beginStationSail(s: GameState, station: StarStation, to: StarNodeId): string | null {
  const problem = stationSailProblem(s, station);
  if (problem) return problem;
  const dest = stationDestinations(s, station).find((d) => d.to === to);
  if (!dest) return '这两个节点之间没有航道';

  station.travel = { lane: dest.lane.id, from: station.at, to, left: dest.turns, total: dest.turns };
  const name = s.boards?.[station.board]?.name ?? '空间站';
  log(
    s,
    station.owner,
    `${name}启航，驶向${nodeName(s, to)}（航程 ${dest.turns} 回合）`,
    true,
  );
  return null;
}

/** 回合开始：推进自己那些在航行的站 */
export function tickStationTravel(s: GameState, player: PlayerId): void {
  const map = starmapOf(s);
  if (!map) return;
  for (const st of map.stations) {
    if (st.owner !== player || !st.travel) continue;
    st.travel.left -= 1;
    if (st.travel.left > 0) continue;
    const to = st.travel.to;
    st.at = to;
    st.travel = undefined;
    const name = s.boards?.[st.board]?.name ?? '空间站';
    log(s, player, `${name}抵达${nodeName(s, to)}轨道`, true);
  }
}



/**
 * 站的能量条（HTML）。
 *
 * 样式复用装甲时代那套 `.power-line` / `.power-bar` / `.power-nums`——
 * 玩家在装配坞已经学过"一条横条 + 供/用/余量"，这边不需要再教一遍。
 * 只在颜色上区分（`.power-bar.station`），免得和地面电网混起来。
 */
export function stationPowerHtml(s: GameState, u: Unit): string | null {
  /*
   * 废墟：不画能量条，画一行"这是什么、还剩几回合"。
   *
   * 一条 0/0 的红条只会让玩家以为"电力算错了"。废墟要表达的是
   * "这站已经完了，还能抢"，所以直接把倒计时写在这儿——它也是这座站
   * 现在唯一重要的数字。
   */
  const rec = stationOf(s, u);
  if (rec?.ruin) {
    const left = Math.max(0, rec.ruin.left);
    return `<div class="hint"><b>废墟</b>：核心舱已被摧毁，所有舱段停摆。`
      + `${left} 个回合后整座站会被彻底抹掉；站上任意单位可付维护费接管。</div>`;
  }
  const p = stationPowerOf(s, u);
  if (!p) return null;
  const over = p.brownout;
  const pct = p.supply > 0 ? Math.min(100, Math.round((p.demand / p.supply) * 100)) : p.demand > 0 ? 100 : 0;
  const gen =
    p.solars > 0
      ? `核心 ${p.cores * CORE_POWER} + 太阳能 ${p.solars * SOLAR_POWER}`
      : `核心 ${p.cores * CORE_POWER}`;
  const parts = [
    p.solars > 0 ? `${p.solars} 块太阳能` : '',
    p.lives > 0 ? `${p.lives} 座维生仓` : '',
    p.thrusters > 0 ? `${p.thrusters} 台推进器` : '',
  ].filter(Boolean);
  const st = stationOf(s, u);
  const speed = st ? stationSpeed(s, st) : 0;
  return `<div class="power-line">
    <div class="power-bar station"><i class="${over ? 'over' : ''}" style="width:${pct}%"></i></div>
    <div class="power-nums">
      <span>供电 <b>${p.supply}</b> <em>${gen}</em></span>
      <span>已用 <b>${p.demand}</b></span>
      <span class="${over ? 'over' : ''}">${over ? `过载 <b>${-p.headroom}</b>` : `余量 <b>${p.headroom}</b>`}</span>
    </div>
  </div>
  <div class="hint">${parts.length > 0 ? parts.join(' · ') : '只有核心舱'} · 航速 ${speed}${
    over ? '（<b>断电：推进器与功能舱停摆</b>）' : ''
  }</div>`;
}

/**
 * 在某个节点的轨道上展开一座空间站。返回新棋盘的 id（失败返回 null）。
 *
 * 拆出来是给两条路共用的：
 *   · 发射井点火 → 直接入轨（现在唯一的走法）；
 *   · 从别的星球/站飞过来 → `transit` 的 orbit 到达（以后用得上）。
 */
export function deployStationAt(
  s: GameState,
  owner: PlayerId,
  coreId: string,
  nodeId: string,
): string | null {
  const map = starmapOf(s);
  if (!map) return null;
  const node = map.nodes.find((n) => n.id === nodeId);
  if (!node) return null;
  const core = coreDef(coreId);
  if (!core) return null;

  const seq = (map.seq ?? 0) + 1;
  map.seq = seq;
  const boardId = `station-${seq}`;
  /*
   * 默认名带编号：同一个轨道上停两座站时，「前往 红方的空间站」两个按钮
   * 一模一样，玩家根本分不清该点哪个。编号至少让它有区别，
   * 想更好认就自己改名（`renameStation`）。
   */
  const base = `${s.players[owner]?.name ?? owner}的空间站`;
  const taken = new Set(map.stations.map((st) => s.boards?.[st.board]?.name));
  let n = map.stations.filter((st) => st.owner === owner).length + 1;
  while (taken.has(`${base} ${n}`)) n += 1;
  const name = `${base} ${n}`;

  /*
   * ── 这里是「工厂式」造图（2026-12-04 步 4）──────────────────
   *
   * 和月球那种「声明式」不同：
   *   · 月球是**开局固定一张**，写在 `Expansion.planets` 里，核心照着造；
   *   · 站是**玩家花 420 金造出来的**，一局能造好几座，id 现编（`station-3`），
   *     而且对局进行中随时可能多一张。
   *
   * 所以它**不走声明**——用户的判断是"两种并存"（2026-12-03 定）。
   * 判据一句话："固定有几个" → 声明式；"玩家能造第 N 个" → 工厂式。
   *
   * 什么时候该考虑改成声明式：如果哪天站变成"开局就有几座、数量固定"，
   * 那它就该走 `Expansion.planets` 了。现在不是。
   */
  s.boards ??= {};
  s.boards[boardId] = createStationBoard(boardId, core.size, name);
  map.stations.push({ board: boardId, at: node.id, owner, core: core.id });

  const mid = (core.size - 1) / 2;
  s.units.push({
    id: `u${s.nextUnitSeq++}`,
    type: STATION_CORE_ID,
    owner,
    x: mid,
    y: mid,
    hp: s.unitTypes[STATION_CORE_ID]?.maxHp ?? 120,
    kills: 0,
    // 刚入轨这一回合不能动手：和"新招的兵当回合不能动"同一条
    moved: true,
    acted: true,
    board: boardId,
    custom: { coreId: core.id },
  });

  /*
   * 站上自带一名航天员（见 `CORE_CREW_BOARD`）。
   *
   * 位置是有讲究的：核心舱正下方 (mid, mid+1)。那一格现在已经是甲板，
   * 而且**不和核心舱重合**——重合的话"站在哪一格"会和核心舱打架；
   * 放在正下方而不是左右，是因为推进器规定要装在核心舱下半区，
   * 把人留在上半区，下半区的四格就都还空着。
   *
   * 老存档没有这个人：那时候玩家本来就得自己派上去一个，不用补。
   */
  if (s.unitTypes[ASTRONAUT_ID]) {
    s.units.push({
      id: `u${s.nextUnitSeq++}`,
      type: ASTRONAUT_ID,
      owner,
      x: mid,
      y: mid + 1,
      hp: s.unitTypes[ASTRONAUT_ID]?.maxHp ?? 24,
      kills: 0,
      // 同上：刚入轨这一回合就是他"刚下飞船"，不能动
      moved: true,
      acted: true,
      board: boardId,
    });
  }

  log(
    s,
    owner,
    `核心舱在${nodeName(s, node.id)}轨道展开：「${name}」（${core.size}×${core.size}）`,
    true,
  );
  return boardId;
}

/**
 * 到达轨道（`transit` 的 orbit 分支）。
 *
 * 现在没有走这条路的发射（核心舱直接从地面入轨），但地基留着：
 * 以后从月球、从别的空间站发射时，走的还是这一段。
 */
export function deployStation(s: GameState, t: Transit): boolean {
  const coreId = String(t.cargo[0]?.custom?.coreId ?? '');
  return deployStationAt(s, t.owner, coreId, t.to) !== null;
}

// 注册一次：transit 那边不认识"空间站"，由这里告诉它在轨道上该干什么
registerOrbitArrival(deployStation);

/**
 * 从发射井直接把核心舱送上轨道。
 *
 * **不加注、不装载、不飞一回合**：地面上点火就能入轨，加注那套是给
 * "送人上月球"准备的。这里只花资源，价格吃太空建设折扣。
 *
 * 为什么走"就地入轨"而不是 `transit`：地月航道连的是月球，
 * 而核心舱要去的是**自己脚下这颗星球的轨道**——两点之间没有航道，
 * 也不需要："从地面到近地轨道"本来就不是一段星际航程。
 */
export function launchCore(s: GameState, silo: Unit, coreId: string): string | null {
  const core = coreDef(coreId);
  if (!core) return '没有这种核心舱';
  const here = nodeOf(s, silo);
  if (!here) return '这里不在星图上';
  const cost = buildCost(s, silo.owner, core.cost);
  if (s.players[silo.owner].gold < cost) return `金币不够（要 ${cost}）`;

  const boardId = deployStationAt(s, silo.owner, coreId, here.id);
  if (!boardId) return '轨道上放不下';
  s.players[silo.owner].gold -= cost;
  log(s, silo.owner, `发射${core.name}，花费 ${cost} 金`, false);
  return null;
}

// ── 单位 ─────────────────────────────────────────────────────────────

/**
 * 轨道观测（2026-12-02 从遥感模块搬到核心舱）。
 *
 * 变化有三处，都是用户当天定的：
 *   · **谁放**：核心舱自己（不再需要一座 380 金的遥感模块，也不再要求
 *     "旁边有没有人"——这个能力是核心舱的，不是仪器的）。
 *   · **多大**：从"目标格 + 四邻共 5 格"变成**曼哈顿半径 3 的整片**（25 格，
 *     出界的不算）。5 格连一个城都盖不住，看不出"我在轨道上盯着这片地"。
 *   · **多久**：从"拍一张照片永久有效"变成**一直亮着**，直到核心舱被打掉、
 *     换一个观测点、或者这座站开去了别的星球（见下面的 `registerReconAlive`）。
 */
const STATION_OBSERVE: SkillDef = {
  id: 'station-observe',
  name: '轨道观测',
  summary:
    `从轨道上盯着脚下这颗星球的一点：曼哈顿 ${OBSERVE_RADIUS} 格内一直亮着，` +
    '直到核心舱被打掉、换一个观测点，或者这座站开去了别的星球。每回合可以换一次。',
  effect: 'station-observe',
  cooldown: 0,
  // 1 发、每回合回 1：正好是"每回合最多一次"，而且跨回合不会攒
  charges: 1,
  regen: 1,
  targeting: 'point',
};

const STATION_EXPAND: SkillDef = {
  id: 'station-expand',
  name: '扩建甲板',
  summary: '将一格虚空铺为甲板，或将破损舱段修复为甲板；每回合可连续铺设，费用享受太空建设折扣。',
  effect: 'station-expand',
  cooldown: 0,
  // 一回合可以铺好几格：空间站是"花钱长大"的，不该被回合数卡住
  multiCast: true,
  targeting: 'point',
};

const STATION_BOMBARD: SkillDef = {
  id: 'station-bombard',
  name: '轨道剪',
  summary:
    '剪切同轨道敌方空间站的一格（不可见该格是否有舱段）：空甲板变为破损舱段，舱段则正常受伤；无法以核心舱为目标。每回合限 1 次。',
  effect: 'station-bombard',
  cooldown: 0,
  // 和遥感一样：每回合 1 次，跨回合不攒
  charges: 1,
  regen: 1,
  targeting: 'point',
};

export const STATION_CORE: UnitTypeDef = {
  id: STATION_CORE_ID,
  name: '空间站核心舱',
  short: '核',
  era: 5,
  category: 'building',
  // 不卖、不产：只能由发射井送上去
  cost: 0,
  move: 0,
  atk: 0,
  armor: 8,
  maxHp: 120,
  range: 0,
  vision: 5,
  footprint: 1,
  summonedOnly: true,
  /**
   * 建造点数（2026-12-02 从默认的 8 调上来，用户："造每个舱段都要等好久"）。
   *
   * 舱段要 40~103 点（造价 ÷ 6），60 点意味着：
   *   · 太阳能 / 装甲 / 维生仓…… 大多**一回合成型**；
   *   · 最贵的攻击型机械臂（103）要两回合。
   * 这正好是用户要的"1~2 回合建好"，而且保留了"大件更费工"的梯度。
   */
  /*
   * 只剩两个技能（2026-12-02 用户定）。
   *
   * 以前这里挂着 13 个：2 个选点 + 11 个"建造 XX"。那 11 个不是技能，
   * 是**建造**——所以核心舱现在是一个"不动的工人"：
   *   · `buildRange: -1` → 本站任意一块甲板都够得到；
   *   · `builds` → 它会盖哪些舱段（写在数据里，和工程队同一套）；
   *   · 舱段自己的 `buildOn: ['deck']` → 只能盖在铺好的甲板上。
   * 留下的两个是真的"选点"：扩建甲板（能连铺）和轨道观测（要选观测点）。
   */
  buildRange: -1,
  // 一回合能连造好几座：`builder` 的 sitesPerTurn = -1（原 `buildsFree`）
  abilities: ['builder'],
  builderPower: { power: 60, sitesPerTurn: -1, radius: 2 },
  builds: [
    STATION_SOLAR_ID,
    STATION_LIFE_ID,
    STATION_THRUSTER_ID,
    STATION_REMOTE_ID,
    STATION_LAB_GRAVITY_ID,
    STATION_LAB_MATERIAL_ID,
    STATION_COMM_ID,
    STATION_CANNON_ID,
    STATION_ARMOR_ID,
    STATION_HATCH_ID,
  ],
  skills: [STATION_OBSERVE, STATION_EXPAND],
};

export const STATION_SOLAR: UnitTypeDef = {
  id: STATION_SOLAR_ID,
  name: '太阳能舱',
  short: '阳',
  era: 5,
  category: 'building',
  /** 造价：和原来那个「建造 XX」技能收的钱是同一个数 */
  cost: SOLAR_BASE_COST,
  move: 0,
  atk: 0,
  armor: 4,
  maxHp: 50,
  range: 0,
  vision: 2,
  footprint: 1,
  summonedOnly: true,
  /*
   * 2026-12-02：舱段不再靠「建造 XX」技能生成，改成**在甲板上建造**。
   * 核心舱就是那个不动的工人（`buildRange: -1` = 覆盖整站）。
   * `buildOn: ['deck']` 是这条改动的地基：只有铺好的甲板能放，
   * 虚空不行（`passable` 会放行 void，所以必须显式写）。
   */
  buildOn: ['deck'],
  abilities: ['placement'],
};

/**
 * 推进器舱：给**全方**的航道提速。
 *
 * 位置有硬约束（见 `inThrusterZone`）：必须在核心舱的**下半区**。
 * 这不是"正下方"——整条下缘都算，因为推进器是"朝后喷"的一组，
 * 只要求装在核心舱后方，不要求对准某一条轴线。
 */
export const STATION_LIFE: UnitTypeDef = {
  id: STATION_LIFE_ID,
  name: '维生仓',
  short: '生',
  era: 5,
  category: 'building',
  /** 造价：和原来那个「建造 XX」技能收的钱是同一个数 */
  cost: LIFE_BASE_COST,
  move: 0,
  atk: 0,
  armor: 3,
  maxHp: 60,
  range: 0,
  vision: 2,
  footprint: 1,
  summonedOnly: true,
  /*
   * 2026-12-02：舱段不再靠「建造 XX」技能生成，改成**在甲板上建造**。
   * 核心舱就是那个不动的工人（`buildRange: -1` = 覆盖整站）。
   * `buildOn: ['deck']` 是这条改动的地基：只有铺好的甲板能放，
   * 虚空不行（`passable` 会放行 void，所以必须显式写）。
   */
  buildOn: ['deck'],
  abilities: ['placement'],
};

/**
 * 遥感模块：**导弹制导**（2026-12-02 改，A4）。
 *
 * 「轨道观测」搬到核心舱之后，这座舱空了一段时间；现在接上的是"制导"：
 * 每座让本方所有导弹类的移动力 +1（见 `space-war.ts` 的 `modifyMove`）。
 * 不加成射程、不加成伤害——导弹真正卡的是"寿命用完之前飞不飞得到"，
 * 而移动力正好解这一条。
 *
 * 它自身没有技能：加成是全方被动的，和微重力研究室 / 材料研究室 / 通讯模块
 * 同一档（但要航天员相邻才工作，那一条在 `activeModuleCount` 里）。
 */
export const STATION_REMOTE: UnitTypeDef = {
  id: STATION_REMOTE_ID,
  name: '遥感模块',
  short: '遥',
  era: 5,
  category: 'building',
  /** 造价：和原来那个「建造 XX」技能收的钱是同一个数 */
  cost: REMOTE_BASE_COST,
  move: 0,
  atk: 0,
  armor: 3,
  maxHp: 50,
  range: 0,
  vision: 2,
  footprint: 1,
  summonedOnly: true,
  /*
   * 2026-12-02：舱段不再靠「建造 XX」技能生成，改成**在甲板上建造**。
   * 核心舱就是那个不动的工人（`buildRange: -1` = 覆盖整站）。
   * `buildOn: ['deck']` 是这条改动的地基：只有铺好的甲板能放，
   * 虚空不行（`passable` 会放行 void，所以必须显式写）。
   */
  buildOn: ['deck'],
  abilities: ['placement'],
};

export const STATION_LAB_GRAVITY: UnitTypeDef = {
  id: STATION_LAB_GRAVITY_ID,
  name: '微重力研究室',
  short: '微',
  era: 5,
  category: 'building',
  /** 造价：和原来那个「建造 XX」技能收的钱是同一个数 */
  cost: GRAVITY_BASE_COST,
  move: 0,
  atk: 0,
  armor: 3,
  maxHp: 50,
  range: 0,
  vision: 2,
  footprint: 1,
  summonedOnly: true,
  /*
   * 2026-12-02：舱段不再靠「建造 XX」技能生成，改成**在甲板上建造**。
   * 核心舱就是那个不动的工人（`buildRange: -1` = 覆盖整站）。
   * `buildOn: ['deck']` 是这条改动的地基：只有铺好的甲板能放，
   * 虚空不行（`passable` 会放行 void，所以必须显式写）。
   */
  buildOn: ['deck'],
  abilities: ['placement'],
};

export const STATION_LAB_MATERIAL: UnitTypeDef = {
  id: STATION_LAB_MATERIAL_ID,
  name: '材料研究室',
  short: '材',
  era: 5,
  category: 'building',
  /** 造价：和原来那个「建造 XX」技能收的钱是同一个数 */
  cost: MATERIAL_BASE_COST,
  move: 0,
  atk: 0,
  armor: 3,
  maxHp: 50,
  range: 0,
  vision: 2,
  footprint: 1,
  summonedOnly: true,
  /*
   * 2026-12-02：舱段不再靠「建造 XX」技能生成，改成**在甲板上建造**。
   * 核心舱就是那个不动的工人（`buildRange: -1` = 覆盖整站）。
   * `buildOn: ['deck']` 是这条改动的地基：只有铺好的甲板能放，
   * 虚空不行（`passable` 会放行 void，所以必须显式写）。
   */
  buildOn: ['deck'],
  abilities: ['placement'],
};

export const STATION_COMM: UnitTypeDef = {
  id: STATION_COMM_ID,
  name: '通讯模块',
  short: '讯',
  era: 5,
  category: 'building',
  /** 造价：和原来那个「建造 XX」技能收的钱是同一个数 */
  cost: COMM_BASE_COST,
  move: 0,
  atk: 0,
  armor: 3,
  maxHp: 50,
  range: 0,
  vision: 2,
  footprint: 1,
  summonedOnly: true,
  /*
   * 2026-12-02：舱段不再靠「建造 XX」技能生成，改成**在甲板上建造**。
   * 核心舱就是那个不动的工人（`buildRange: -1` = 覆盖整站）。
   * `buildOn: ['deck']` 是这条改动的地基：只有铺好的甲板能放，
   * 虚空不行（`passable` 会放行 void，所以必须显式写）。
   */
  buildOn: ['deck'],
  abilities: ['placement'],
};

export const STATION_THRUSTER: UnitTypeDef = {
  id: STATION_THRUSTER_ID,
  name: '推进器舱',
  short: '推',
  era: 5,
  category: 'building',
  /** 造价：和原来那个「建造 XX」技能收的钱是同一个数 */
  cost: THRUSTER_BASE_COST,
  move: 0,
  atk: 0,
  armor: 4,
  maxHp: 60,
  range: 0,
  vision: 2,
  footprint: 1,
  summonedOnly: true,
  /*
   * 2026-12-02：舱段不再靠「建造 XX」技能生成，改成**在甲板上建造**。
   * 核心舱就是那个不动的工人（`buildRange: -1` = 覆盖整站）。
   * `buildOn: ['deck']` 是这条改动的地基：只有铺好的甲板能放，
   * 虚空不行（`passable` 会放行 void，所以必须显式写）。
   */
  buildOn: ['deck'],
  abilities: ['placement'],
};

/**
 * 攻击型机械臂：这一包唯一的跨站武器。
 *
 * `atk` 就写一下剪多疼（`CANNON_ATK`）——伤害结算走的是通用的
 * `computeDamage`，它读的就是这个字段。机械臂本身不参加普通攻击（站与站之间
 * 没有几何，`doAttack` 的同图闸门会先把它挡住），所以这个数值只在
 * 「轨道剪」里被用到。
 *
 * 名字：2026-12-02 从「轨道炮舱」改成「攻击型机械臂」，id 仍是 `station-cannon`。
 */
export const STATION_CANNON: UnitTypeDef = {
  id: STATION_CANNON_ID,
  name: '攻击型机械臂',
  short: '臂',
  era: 5,
  category: 'building',
  /** 造价：和原来那个「建造 XX」技能收的钱是同一个数 */
  cost: CANNON_BASE_COST,
  move: 0,
  atk: CANNON_ATK,
  armor: 6,
  maxHp: 80,
  range: 0,
  vision: 2,
  footprint: 1,
  skills: [STATION_BOMBARD],
  /*
   * 2026-12-02：舱段不再靠「建造 XX」技能生成，改成**在甲板上建造**。
   * 核心舱就是那个不动的工人（`buildRange: -1` = 覆盖整站）。
   * `buildOn: ['deck']` 是这条改动的地基：只有铺好的甲板能放，
   * 虚空不行（`passable` 会放行 void，所以必须显式写）。
   */
  buildOn: ['deck'],
  abilities: ['placement'],
};

/**
 * 太空装甲：一块焊在甲板上的板子。
 *
 * 它的作用方式很朴素——**它站在那儿**。机械臂选中的格子上只要有东西，
 * 就剪那个东西；所以把装甲铺在要保住的甲板上，机械臂就只能剪在它身上。
 * 不给光环、不给减伤：一层"替甲板挨打的血条"就够了，规则越少越好解释。
 */
export const STATION_ARMOR: UnitTypeDef = {
  id: STATION_ARMOR_ID,
  name: '太空装甲',
  short: '甲',
  era: 5,
  category: 'building',
  /** 造价：和原来那个「建造 XX」技能收的钱是同一个数 */
  cost: ARMOR_BASE_COST,
  move: 0,
  atk: 0,
  armor: 14,
  maxHp: 180,
  range: 0,
  vision: 2,
  footprint: 1,
  summonedOnly: true,
  /*
   * 2026-12-02：舱段不再靠「建造 XX」技能生成，改成**在甲板上建造**。
   * 核心舱就是那个不动的工人（`buildRange: -1` = 覆盖整站）。
   * `buildOn: ['deck']` 是这条改动的地基：只有铺好的甲板能放，
   * 虚空不行（`passable` 会放行 void，所以必须显式写）。
   */
  buildOn: ['deck'],
  abilities: ['placement'],
};

/**
 * 舱口：**一个口，进也走它、出也走它**（2026-12-02 由出舱口 + 入舱口合并）。
 *
 * 造价取两者中间（380 / 320 → 350），耗电也是（8 / 6 → 7）：
 * 合并之后它一件顶原来两件，但两件事每回合各只能做一次，
 * 所以不是"两倍的东西"，取平均更像"少了一个建筑的位置费"。
 */
export const STATION_HATCH: UnitTypeDef = {
  id: STATION_HATCH_ID,
  name: '舱口',
  short: '舱',
  era: 5,
  category: 'building',
  cost: 350,
  move: 0,
  atk: 0,
  armor: 4,
  maxHp: 70,
  range: 0,
  vision: 2,
  footprint: 1,
  summonedOnly: true,
  buildOn: ['deck'],
  abilities: ['placement'],
};

/**
 * 接驳站：给"从轨道上跳下来"的部队一个落脚点。
 *
 * 它不发电、不产金、不加成——唯一的作用是把降落点从"全图正中"换成
 * "它旁边那一圈"。这件事在战术上很实在：正中往往压着城或山，
 * 而"跳在自家接驳站旁边"等于把空降变成一次可控的侧翼机动。
 *
 * 每颗星球每方一座（`buildProblem` 兜这道闸），2×2：它是场地，不是箱子。
 */
/**
 * **落在空地上的货箱**（2026-12-02 第二步）。
 *
 * 用户："货箱就当作一种建筑来处理，建筑怎么处理货箱就这么处理。"
 *
 * 所以它就是一个普通的 `category: 'building'`：
 *   · 占一格、挡路（建筑本来就挡路）；
 *   · 能被攻击，血没了就消失——**里面的人一起没**（和船被打沉一个口径）；
 *   · 不进迷雾以外的视野逻辑、不进 AI 采购名单（`summonedOnly`）；
 *   · 玩家点它 → 面板上出现「卸下 X」按钮（走 `dockActions`）。
 *
 * 它不是"建造"出来的，是舱口送出来的，所以 `cost: 0` + `summonedOnly`。
 * 血量 / 护甲跟着**发货方**走：见 `makePodUnit`。
 */
export const CARGO_POD_ID = 'cargo-pod';

export const CARGO_POD: UnitTypeDef = {
  id: CARGO_POD_ID,
  name: '货箱',
  short: '箱',
  era: 5,
  category: 'building',
  // 不是造出来的：只能由舱口送来
  cost: 0,
  move: 0,
  atk: 0,
  armor: POD_ARMOR,
  maxHp: POD_HP,
  range: 0,
  vision: 1,
  footprint: 1,
  summonedOnly: true,
  // 建筑默认挡路；货箱也一样（"建筑怎么处理货箱就这么处理"）
  /**
   * 它自己就是一个"容器"（能装一仓货）——所以卸载按钮、`DockCargo` 那套
   * 一行都不用重写，`dockActions` 直接能用。
   */
  abilities: ['obstacle', 'carry-hold'],
  carry: { hold: { max: DOCK_CAPACITY } },
};

export const LANDING_PAD: UnitTypeDef = {
  id: LANDING_PAD_ID,
  name: '接驳站',
  short: '驳',
  era: 5,
  category: 'building',
  cost: LANDING_PAD_COST,
  buildCost: 48,
  move: 0,
  atk: 0,
  armor: 4,
  maxHp: 100,
  range: 0,
  vision: 4,
  footprint: 2,
  /*
   * 白名单而不是"随便什么能站的地"：不给白名单时判据是 `passable`，
   * 而 `passable` 放行 `void`/`deck`——工程队万一被送上站，就能在甲板上
   * 修一座接驳站，这件事没有意义。
   */
  buildOn: ['plain', 'forest', 'hill', 'plateau', 'valley', 'marsh', 'dune', 'regolith', 'crater', 'city'],
  /*
   * 接驳站也是**收容位**（2026-12-02 用户定）。
   *
   * 有它的时候，空投的货箱不进空地、而是**整仓落进它的收容位**，
   * 玩家点它一个一个卸。这样"接驳站"才真的在接东西，
   * 而不只是"把落点挪到它旁边"。
   */
  abilities: ['carry-hold', 'placement'],
  carry: { hold: { max: DOCK_CAPACITY } },
};

// ── 技能：扩建 / 建造 ────────────────────────────────────────────────

function log(s: GameState, p: PlayerId, text: string, open = false): void {
  s.log.push({ turn: s.turn, player: p, text, open });
}

/**
 * 4 邻域里有没有"还连着结构"的格——甲板，或者被打穿的破损舱段。
 *
 * 破损舱段也算：它的地板没了，但舱体骨架还在，扩建就是顺着骨架往外铺。
 * 不认它的话，"打穿一格"会把它外面那一整片甲板变成再也铺不到的孤岛，
 * 而玩家看到的明明是"这块还连着"。
 */
function touchesDeck(s: GameState, board: string, x: number, y: number): boolean {
  const solid = (xx: number, yy: number): boolean => {
    const t = tileAtOn(s, board, xx, yy)?.terrain;
    return t === 'deck' || t === 'wreck';
  };
  return solid(x - 1, y) || solid(x + 1, y) || solid(x, y - 1) || solid(x, y + 1);
}

/**
 * 站内可以动土的两类格：没铺过的虚空，和被打穿的破损舱段。
 *
 * 二者的处理完全一样（花钱铺成甲板），差别只在战报那句话——
 * 玩家把一格破口重新铺好时，看到"铺下一格甲板"会以为点错了。
 */
addSkillPart('station-expand', 'targets', ({ state, self }) => {
  const board = boardIdOf(self);
  const b = boardOf(state, board);
  const out: Array<{ x: number; y: number }> = [];
  for (let y = 0; y < b.h; y++) {
    for (let x = 0; x < b.w; x++) {
      const t = tileAtOn(state, board, x, y)?.terrain;
      if (t !== 'void' && t !== 'wreck') continue;
      if (!touchesDeck(state, board, x, y)) continue;
      out.push({ x, y });
    }
  }
  return out;
});

addSkillPart('station-expand', 'run', (c) => {
  const self = c.self;
  const t = c.target;
  if (!t) {
    c.result.ok = false;
    c.result.reason = '要选一格虚空';
    return;
  }
  const board = boardIdOf(self);
  const tile = tileAtOn(c.state, board, t.x, t.y);
  if (!tile || (tile.terrain !== 'void' && tile.terrain !== 'wreck')) {
    c.result.ok = false;
    c.result.reason = '只能铺虚空或破损舱段';
    return;
  }
  if (!touchesDeck(c.state, board, t.x, t.y)) {
    c.result.ok = false;
    c.result.reason = '要挨着已有的甲板铺';
    return;
  }
  // 修复和铺新板同价：破损舱段不是"废墟"，它是一格还要再付一次钱的地板
  const cost = buildCost(c.state, self.owner, EXPAND_BASE_COST);
  if (c.state.players[self.owner].gold < cost) {
    c.result.ok = false;
    c.result.reason = `金币不够（要 ${cost}）`;
    return;
  }
  const repair = tile.terrain === 'wreck';
  c.state.players[self.owner].gold -= cost;
  setBoardTile(boardOf(c.state, board), idxOn(c.state, board, t.x, t.y), { ...tile, terrain: 'deck' });
  c.result.log = repair ? `修复一格破损舱段（${cost} 金）` : `铺下一格甲板（${cost} 金）`;
});


/**
 * 这座功能舱有没有**人在值班**：4 邻域里有本方的航天员。
 *
 * 为什么是 4 邻域：移动、扩建、装卸用的都是同一套，玩家已经会判断"贴不贴得上"。
 * 8 邻域会让人以为斜角也算，但兵不能斜走，于是"看起来挨着却不工作"。
 *
 * 无人值守的舱段**完全不工作**：不产金币、不加甲、不加视野、技能也不能放。
 * 这不是"效率降低"——一个没人看的仪器就是一个箱子。
 */
export function isStaffed(s: GameState, u: Unit): boolean {
  const board = boardIdOf(u);
  return (s.units ?? []).some(
    (v) =>
      v.owner === u.owner &&
      // 谁能值班看**能力**（`crew-station` 随军技师），不看类型——
      // 见 `abilities.ts` 里那条能力的说明
      s.unitTypes[v.type]?.abilities?.includes(CREW_ABILITY) === true &&
      v.hp > 0 &&
      boardIdOf(v) === board &&
      Math.abs(v.x - u.x) + Math.abs(v.y - u.y) <= CREW_REACH,
  );
}

/**
 * 这一方现在有**几座**某类功能舱在正常工作（有人值守 + 站没断电）。
 *
 * 材料研究室、通讯模块、微重力研究室都靠它算加成；数值给的是"每座多少"，
 * 上限在各自调用点用 `Math.min` 夹住。
 */
export function activeModuleCount(s: GameState, owner: PlayerId, typeId: string): number {
  // 每张站的断电状态只算一次：这个函数会被护甲/视野的钩子频繁调用
  const dark = new Map<string, boolean>();
  let n = 0;
  for (const u of s.units ?? []) {
    if (u.owner !== owner || u.type !== typeId || u.hp <= 0) continue;
    const board = boardIdOf(u);
    if (!isStationBoard(s, board)) continue;
    // 废墟里的舱段只是残骸：不产金、不加甲、不加视野（见 stationPower 的注释）
    if (isRuined(s, board)) continue;
    if (!dark.has(board)) dark.set(board, stationPower(s, board).brownout);
    if (dark.get(board)) continue;
    if (!isStaffed(s, u)) continue;
    n += 1;
  }
  return n;
}


/** 这座站的核心舱（推进器的"下半区"以它为基准） */
function coreOf(s: GameState, board: string): Unit | undefined {
  return s.units.find((u) => u.type === STATION_CORE_ID && u.hp > 0 && boardIdOf(u) === board);
}

/**
 * 这一格算不算推进器舱的合法位置：核心舱的**下半区**。
 *
 * 为什么是"下半区"而不是"正下方"：推进器是一组朝后喷的引擎，
 * 只要求装在核心舱后方，不要求对准某一条轴线。玩家想摆成一排、
 * 想贴左缘、想贴右缘都行——这样"下半区"才是一个能规划的形状，
 * 而不是一条必须精确命中的直线。
 */
export function inThrusterZone(s: GameState, self: Unit, x: number, y: number): boolean {
  const core = coreOf(s, boardIdOf(self));
  if (!core) return false;
  return y > core.y && x >= 0 && y >= 0 && x < boardOf(s, boardIdOf(self)).w;
}

/**
 * 舱段作为"建筑"的施工前检查（2026-12-02）。
 *
 * 原来是 `buildModule` 那一段：验格 → 验位置 → 验电 → 验钱。现在前三条搬到这里，
 * **验钱交给建造流程**（`doBuild` 自己会算 `buildCost` 并扣），
 * 落成也由建造流程负责——舱段不再由技能 `spawn`，而是走普通建造。
 *
 * 传进来的 `state` 是**建造者那张图**的投影（见 `buildProblem` 的约定），
 * 所以 `state.units` 就是这座站上的全部东西，可以直接数。
 */
export function stationBuildProblem(
  s: GameState,
  player: PlayerId,
  typeId: string,
  /** 不参与判断：占地固定的 1 格舱段只看"哪一行的下半区"，和列号无关 */
  _x: number,
  y: number,
): string | null {
  const def = s.unitTypes[typeId];
  if (!def || def.buildOn?.[0] !== 'deck') return null;
  /*
   * 推进器舱：必须在核心舱的下半区。
   *
   * 判据走 `inThrusterZone`（和以前那个技能是同一条），先抓住本站的核心舱。
   * 找不到核心舱 = 这不是一座正常的站，直接拒掉。
   */
  if (typeId === STATION_THRUSTER_ID) {
    const core = s.units.find((u) => u.type === STATION_CORE_ID && u.owner === player && u.hp > 0);
    if (!core) return '这座站没有核心舱，装不了推进器';
    if (!(y > core.y)) return '推进器必须装在核心舱的下半区';
  }
  /*
   * 耗电：**建造前就要够**。
   *
   * 写完就生效的舱段如果等造完再查，玩家会看到"造出来却不转"——
   * 那比造不了更让人迷惑。这条和原来技能里的那道闸是同一个判据。
   */
  const draw = MODULE_DRAW[typeId] ?? 0;
  if (draw > 0) {
    const core = s.units.find((u) => u.type === STATION_CORE_ID && u.hp > 0);
    if (core) {
      const p = stationPower(s, boardIdOf(core));
      if (p.headroom < draw) return `电力不足（余量 ${p.headroom}，这座舱段要 ${draw}）`;
    }
  }
  return null;
}

/** 每座舱段要几度电（0 = 自己不用电）。和 `buildModule` 当年那张表同源 */
export const MODULE_DRAW: Readonly<Record<string, number>> = {
  [STATION_SOLAR_ID]: 0,
  [STATION_LIFE_ID]: LIFE_DRAW,
  [STATION_THRUSTER_ID]: THRUSTER_DRAW,
  [STATION_REMOTE_ID]: REMOTE_DRAW,
  [STATION_LAB_GRAVITY_ID]: GRAVITY_DRAW,
  [STATION_LAB_MATERIAL_ID]: MATERIAL_DRAW,
  [STATION_COMM_ID]: COMM_DRAW,
  [STATION_CANNON_ID]: CANNON_DRAW,
  [STATION_ARMOR_ID]: ARMOR_DRAW,
  [STATION_HATCH_ID]: HATCH_DRAW,
  // 老存档里还可能是这两个名字，耗电按同一个算
  [STATION_LAUNCH_ID]: HATCH_DRAW,
  [STATION_DOCK_ID]: HATCH_DRAW,
};

addSkillPart('station-expand', 'ready', (s, u) => {
  const cost = buildCost(s, u.owner, EXPAND_BASE_COST);
  if (s.players[u.owner].gold < cost) return `金币不足 ${s.players[u.owner].gold}/${cost}`;
  return true;
});



/* ── 遥感模块的技能 ───────────────────────────────────────────── */

/**
 * 可点格：**脚下那颗星球的整张图**（格子列表留空）。
 *
 * 为什么不返回具体格子：返回整张图会让 `aimTiles` 把每一格都铺成红色斜纹，
 * 一片红海什么都看不清（传送阵那条注释里踩过同一个坑）。
 * 界面拿到 `board` 会先切图，玩家点哪就用哪——合法性由 effect 判。
 */
addSkillPart('station-observe', 'targets', ({ state, self }) => {
  // "脚下那颗星球"只有一份答案（见 `stationSurfaceBoard`）
  const board = stationSurfaceBoard(state, self);
  if (!board) return { cells: [] };
  return { board, cells: [] };
});

addSkillPart('station-observe', 'run', (c) => {
  const self = c.self;
  const t = c.target;
  const fail = (reason: string): void => {
    c.result.ok = false;
    c.result.reason = reason;
  };
  /*
   * 落点在哪张图：**界面点的那张**（`targetBoard`），缺省退回"脚下那颗星球"。
   *
   * 为什么两个来源：`targetBoard` 是 2026-12-03 才有的——回放/存档里没有它，
   * 得靠 `stationSurfaceBoard` 兜底；而新派发的动作两个都一致。
   * 有了 `targetBoard` 之后，这条技能不再需要"自己猜一遍脚下是哪颗星球"。
   */
  const board = c.targetBoard ?? stationSurfaceBoard(c.state, self);
  if (!board) return fail('这座站不在任何星球的轨道上');
  if (!t) return fail('要选一格');
  const rec = stationOf(c.state, self);

  const b = boardOf(c.state, board);
  if (t.x < 0 || t.y < 0 || t.x >= b.w || t.y >= b.h) return fail('那一格在这张图外面');

  /*
   * 曼哈顿半径内的整片（不是方块）：和移动、扩建、维生仓覆盖半径
   * 同一套距离口径——玩家量"隔几格"一直用的是这个数（|dx|+|dy|）。
   */
  const cells: number[] = [];
  for (let dy = -OBSERVE_RADIUS; dy <= OBSERVE_RADIUS; dy++) {
    for (let dx = -OBSERVE_RADIUS; dx <= OBSERVE_RADIUS; dx++) {
      if (Math.abs(dx) + Math.abs(dy) > OBSERVE_RADIUS) continue;
      const x = t.x + dx;
      const y = t.y + dy;
      if (x < 0 || y < 0 || x >= b.w || y >= b.h) continue;
      cells.push(y * b.w + x);
    }
  }

  /*
   * 选点也记进 `custom`：`setRecon` 只记"哪几格"，而"核心舱是不是还在盯着
   * 这一点"要靠核心舱自己去查——被打掉、被移动、站换轨道时都要能一眼判断。
   */
  self.custom = { ...(self.custom ?? {}), observe: { board, x: t.x, y: t.y } };
  setRecon(c.state, self.owner, board, self.id, cells);
  c.result.log =
    `轨道观测：${nodeName(c.state, rec!.at)} ${cellName(t.x, t.y)} 周围 ${cells.length} 格已标亮`;
});

/*
 * 这条观测什么时候失效（见 `registerReconAlive`）。
 *
 * 三个条件，正好是玩家在界面上能理解的三个：
 *   · 核心舱没了（被打掉 / 自拆）——没有观测的人；
 *   · 换了选点——`custom.observe` 已经不是老的那一点；
 *   · 站开走了——它现在挂在别的星球轨道上，脚下不再是那张图。
 *
 * 为什么不用"到期回合"那套：它不是限时情报，是"一台一直开着的仪器"。
 * 用回合数表达，玩家会以为时间到了还要再点一次。
 */
registerReconAlive((s, r) => {
  const core = (s.units ?? []).find((u) => u.id === r.by);
  if (!core || core.hp <= 0 || core.type !== STATION_CORE_ID) return false;
  const seen = core.custom?.observe as { board?: string; x?: number; y?: number } | undefined;
  if (!seen || seen.board !== r.board) return false;
  const rec = starmapOf(s)?.stations.find((st) => st.board === boardIdOf(core));
  if (!rec) return false;
  const node = nodeById(s, rec.at);
  return node?.board === r.board;
});



/* ===========================================================================
 * 战斗：轨道剪与登船
 *
 * ── 这一段的两个前提 ─────────────────────────────────────────
 *
 * 1. **敌人站里的舱段看不见**。甲板铺到哪是公开的（`playerView` 里空间站
 *    所有格都可见），但装了什么、装在哪，只能靠一格一格打出来
 *    （`hideUnit` 钩子，见 space-war）。所以这里的选点**不做任何"那里有东西"
 *    的判断**——有东西就剪舱段，没东西就剪烂甲板。
 *
 * 2. **站与站之间没有几何**。同一轨道上的两座站隔着一段真空，坐标距离
 *    毫无意义，所以轨道剪不是普通攻击，是技能：够不够得着由"同一轨道"决定。
 * ======================================================================== */

/** 这一格站着谁（站内全是 1×1，按格坐标查就够了；空格 = undefined） */
function unitOnCell(s: GameState, board: string, x: number, y: number): Unit | undefined {
  return (s.units ?? []).find((u) => u.hp > 0 && boardIdOf(u) === board && u.x === x && u.y === y);
}

/**
 * 这个单位这件"跨站的活儿"能碰到哪些站：**同一轨道上的所有站**。
 *
 * "同一轨道"是这一包唯一的距离概念（见 `StarStation.at`）。站内坐标再近也
 * 不算——两座站哪怕在星图上贴着，只要不共轨就隔着航道。
 */
function stationsOnOrbit(s: GameState, self: Unit): StarStation[] {
  const rec = stationOf(s, self);
  const map = starmapOf(s);
  if (!rec || !map) return [];
  return map.stations.filter((st) => st.at === rec.at && !!s.boards?.[st.board]);
}

/** 同一轨道上别人家的站（能打的） */
export function rivalStationsOnOrbit(s: GameState, self: Unit): StarStation[] {
  return stationsOnOrbit(s, self).filter((st) => st.owner !== self.owner);
}

/**
 * 这台机械臂现在瞄着哪座站。
 *
 * 自动瞄的条件是"只有一个目标"：玩家没有必要为了唯一的选择多点一次按钮。
 * 两个以上就必须自己选——不然"剪错了站"没有任何提示，而一次一回合。
 */
export function cannonAimBoard(s: GameState, self: Unit): string | null {
  const rivals = rivalStationsOnOrbit(s, self);
  const aim = self.custom?.aim;
  if (typeof aim === 'string' && rivals.some((st) => st.board === aim)) return aim;
  return rivals.length === 1 ? rivals[0]!.board : null;
}

/** 炮口转向：面板上每个敌方站一个按钮（只有一个目标时不显示，自动瞄上） */
export function cannonActions(s: GameState, cannon: Unit): UnitActionOption[] {
  if (isRuined(s, boardIdOf(cannon))) return [];
  const rivals = rivalStationsOnOrbit(s, cannon);
  if (rivals.length <= 1) return [];
  const aim = cannonAimBoard(s, cannon);
  return rivals.map((st) => ({
    id: `station:aim:${st.board}`,
    group: '目标',
    label: `瞄准「${boardName(s, st.board)}」`,
    detail: '把机械臂对准这座站，再用技能「轨道剪」选一格',
    note: st.board === aim ? '已瞄准' : '未瞄准',
  }));
}

/**
 * 可轰击的格：目标站的所有甲板，**除了核心舱脚下那一格**。
 *
 * 核心舱不是"护甲高"，是根本打不进去（用户定的规矩）。所以它连可点格都不给——
 * "点得亮、点下去说不行"是这套界面最忌讳的一种毛病。
 */
addSkillPart('station-bombard', 'targets', ({ state, self }) => {
  const board = cannonAimBoard(state, self);
  if (!board) return { cells: [] };
  const b = boardOf(state, board);
  const core = (state.units ?? []).find(
    (u) => u.type === STATION_CORE_ID && u.hp > 0 && boardIdOf(u) === board,
  );
  const cells: Array<{ x: number; y: number }> = [];
  for (let y = 0; y < b.h; y++) {
    for (let x = 0; x < b.w; x++) {
      if (tileAtOn(state, board, x, y)?.terrain !== 'deck') continue;
      if (core && core.x === x && core.y === y) continue;
      cells.push({ x, y });
    }
  }
  return { board, cells };
});

addSkillPart('station-bombard', 'run', (c) => {
  const { state, self } = c;
  const fail = (reason: string): void => {
    c.result.ok = false;
    c.result.reason = reason;
  };
  if (!isStaffed(state, self)) return fail('没有航天员在旁边，炮位没人操作');
  if (stationPower(state, boardIdOf(self)).brownout) return fail('这座站断电了，炮打不出去');

  const board = cannonAimBoard(state, self);
  if (!board) return fail('先选一个目标空间站');
  const t = c.target;
  if (!t) return fail('要选一格');

  const tile = tileAtOn(state, board, t.x, t.y);
  if (!tile || tile.terrain !== 'deck') return fail('那一格不是甲板');
  const victim = unitOnCell(state, board, t.x, t.y);
  if (victim?.type === STATION_CORE_ID) return fail('核心舱有整座站的外壳护着，打不穿');

  const name = boardName(state, board);
  const where = cellName(t.x, t.y);

  if (victim) {
    /*
     * 打中舱段：走 `api.computeDamage` + `api.hurt`，不自己造一套伤害公式。
     * 护甲、地形掩护、恶劣外空 ÷5、材料研究室、守御阵这类"替人挨打"的规则
     * 全都还认这一发，和其它所有伤害同一条出口。
     *
     * 唯一的将就差在**距离**：`computeDamage` 会算一次两格之间的坐标距离，
     * 而两座站之间没有距离这回事。它只影响"隔格减伤"那几条（`rangeMul`），
     * 炮本身没有那些加成，所以这里不会偏。
     */
    const dmg = c.api.computeDamage(state, self, victim, false);
    c.api.hurt(state, victim, dmg, { source: self });
    const what = state.unitTypes[victim.type]?.name ?? '舱段';
    const down = victim.hp <= 0 ? '，舱段被摧毁' : '';
    c.result.log = `轨道剪剪中「${name}」的${what}：${dmg} 伤害${down}`;
    // 两边都要有一条：挨打的人不该只看到自己血少了
    log(state, self.owner, `轨道剪剪中「${name}」的${what}，造成 ${dmg} 伤害${down}`, true);
    log(state, victim.owner, `「${name}」的${what}被机械臂剪中，承受 ${dmg} 伤害${down}`, true);
    return;
  }

  /*
   * 打空：把这一格甲板打穿。
   *
   * 没有伤害数字、没有豁免——一发一格，这是"盲打"的全部回报。
   * 打穿之后它是 `wreck`：还能走人（登船就是从破口进来的）、还能从旁边铺，
   * 但站不住舱段；修复要走核心舱的「扩建甲板」。
   */
  setBoardTile(boardOf(state, board), idxOn(state, board, t.x, t.y), { ...tile, terrain: 'wreck' });
  c.result.log = `轨道剪剪烂了「${name}」${where}的甲板`;
  log(state, self.owner, `轨道剪剪烂了「${name}」${where}的甲板`, true);
  log(state, victimOwnerOfBoard(state, board), `「${name}」${where}的甲板被机械臂剪烂`, true);
});

addSkillPart('station-bombard', 'ready', (s, u) => {
  if (!isStaffed(s, u)) return '无航天员';
  if (stationPower(s, boardIdOf(u)).brownout) return '断电';
  if (!cannonAimBoard(s, u)) return '先选目标';
  return true;
});

/** 这座站是谁的（打空甲板时也要给对方写一条战报） */
function victimOwnerOfBoard(s: GameState, board: string): PlayerId {
  return starmapOf(s)?.stations.find((st) => st.board === board)?.owner ?? s.current;
}

/* ── 出舱口 / 入舱口：把人送过去 ─────────────────────────────────── */

/**
 * 入舱口里缓存的人。
 *
 * 他们**不在 `s.units` 里**，也不在任何格子上——舱里没有地板，他们挂在架子上。
 * 所以：看不见、打不到、也不吃外空环境；想让他们干活必须先「卸下」。
 *
 * 存在 `custom.cargo` 里而不是新开一个全局表：缓存跟着那座舱门走，
 * 舱门被打掉（单位消失）时里面的人也一起没了，不需要另一条清理路径。
 */
/**
 * 容器里**一条货**。
 *
 * 2026-12-02 统一口径（用户定）：**一切都当"一个装了 N 个人的货舱"看**。
 *
 *   · 火箭送上来：一舱人 = 一个货舱（`isPack: true`，`unit.cargo` 里是那几个人）
 *   · 舱口送过去：3 个人时装一个货舱里过去，收的一方也是收**这个货舱**
 *   · 一个人单独进去：就是这个货舱里只装了 1 个人
 *
 * 所以下面所有地方（面板、卸载、容量、战报）都只认"货舱"，
 * 不需要再分"这是散兵还是包"。`isPack` 只用来区分**来源**（火箭 vs 舱口），
 * 影响文案，不影响任何判定。
 */
export interface DockCargo {
  /** 货舱"本身"：`cargo` 字段里装着这一舱的单位 */
  unit: Unit;
  /** 进舱那一回合：**当回合不能卸**，得在里面待一轮 */
  arrivedTurn: number;
  /**
   * 来源是**火箭**（`isPack: true`）还是**舱口投送**（不写）。
   *
   * 只影响文案（"火箭货舱" vs "舱口送来的"），**不影响判定**——
   * 两种货舱的卸法、容量、能不能收，全都一样。
   */
  isPack?: boolean;
  /** 这个货舱最多装几个（缺省 = 现在装的这几个，不再加） */
  cap?: number;
}

/**
 * 把一组人打成一个"货舱"。
 *
 * 为什么要包一层：货舱是**行动的单位**——它整体被送进另一个容器、
 * 整体出现在面板上、整体被拒绝("满了")。散着存的话，每一次"收了几个"
 * 都要各自维护，而"一个容器只收一个货舱"这条就表达不出来。
 */
export function makePod(
  owner: PlayerId,
  pax: Unit[],
  board: BoardId,
  x: number,
  y: number,
  opts: { isPack?: boolean; fromType?: string } = {},
): DockCargo {
  return {
    unit: {
      id: `pod-${owner}-${x}-${y}-${pax[0]?.id ?? 'e'}-${pax.length}`,
      type: opts.fromType ?? STATION_HATCH_ID,
      owner,
      x,
      y,
      hp: 1,
      kills: 0,
      moved: true,
      acted: true,
      board,
      cargo: pax.map((u) => ({ ...u })),
    },
    arrivedTurn: -1,
    ...(opts.isPack ? { isPack: true } : {}),
    cap: pax.length,
  };
}

/**
 * 把一仓人做成**棋盘上的货箱建筑**（2026-12-02）。
 *
 * 它和 `makePod()` 的区别：`makePod` 产出的是"塞在容器 `custom.cargo` 里的记录"，
 * 这个是**场上一个真单位**（`s.units` 里的一条）。
 *
 * 血量 / 护甲按**发货方**取（用户："不同的发送货箱的单位……不一样"）。
 * 现在只有空间站舱口发货，所以都取 `POD_HP / POD_ARMOR`；
 * 以后要分化就在这里加一张"来源 → 数值"的表。
 */
function makePodUnit(
  s: GameState,
  owner: PlayerId,
  pax: Unit[],
  board: string,
  x: number,
  y: number,
): Unit {
  const def = s.unitTypes[CARGO_POD_ID];
  const box: Unit = {
    id: `pod-${board}-${x}-${y}-${s.turn}-${pax[0]?.id ?? 'e'}`,
    type: CARGO_POD_ID,
    owner,
    x,
    y,
    hp: def?.maxHp ?? POD_HP,
    kills: 0,
    moved: true,
    acted: true,
    ...(board === EARTH ? {} : { board }),
  };
  /*
   * 里面装的人按"一条 `DockCargo`"存——和核心舱 / 舱口**完全一样**的格式，
   * 所以 `dockActions` / `station:unpack:i:k` 不用改就能卸它。
   */
  box.custom = { cargo: [makePod(owner, pax, board, x, y, { fromType: CARGO_POD_ID })] };
  return box;
}

/** 这个容器现在是不是空的（可以收一个货舱）。和 `silo.ts` 的 `containerEmpty` 同一条判据 */
export function emptyContainer(u: Unit): boolean {
  return dockCargo(u).length === 0;
}

export function dockCargo(port: Unit): DockCargo[] {
  const raw = port.custom?.cargo;
  return Array.isArray(raw) ? (raw as DockCargo[]) : [];
}

/** 这个单位能不能被装进出舱口：建筑不行（舱段没法自己走进舱门） */
function launchable(s: GameState, u: Unit): boolean {
  if (u.hp <= 0) return false;
  return (s.unitTypes[u.type]?.category ?? '') !== 'building';
}

/** 入舱口旁边能放下一个人的空甲板（4 邻域，按"上右下左"找第一格） */
function freeDeckBeside(s: GameState, port: Unit): { x: number; y: number } | null {
  const board = boardIdOf(port);
  /*
   * 能放人的邻格：
   *   · 站上（`deck` 甲板）→ 一定要是甲板，虚空站不了人；
   *   · 星球上（货箱空投落在那种地方）→ 按**地形能不能站**判，不是找甲板。
   *
   * 2026-12-02 之前这里只认 `deck`：货箱落到星球之后，旁边全是平原，
   * 一个都判成"不能放"，于是"人卸不下来"。这是货箱能落地之后才暴露的。
   */
  for (const [dx, dy] of [[0, -1], [1, 0], [0, 1], [-1, 0]] as const) {
    const x = port.x + dx;
    const y = port.y + dy;
    const tile = tileAtOn(s, board, x, y);
    if (!tile) continue;
    if (tile.terrain !== 'deck') {
      // 不是甲板：那就在星球上，按"能站"判（城格可以进，那是走进去）
      if (!terrainPassable(tile.terrain) || tile.terrain === 'void') continue;
    }
    if (unitOnCell(s, board, x, y)) continue;
    return { x, y };
  }
  return null;
}

/**
 * 出舱口这个可以点"发射"的人 × 目的地组合。
 *
 * 为什么是按钮而不是"先点这个再点那个"：目的地在**另一张图**上（另一座站），
 * 而技能选点只认一张图（声明里的 `targets` 只能返回一个 board）。
 * 按钮列表是这套引擎里唯一能跨图选目标的现成交互（发射井选目的地就是它）。
 *
 * 每回合 1 次：一个舱门一口气把半支队伍甩过去，等于给了"传送"。
 */
export function launchActions(s: GameState, port: Unit): UnitActionOption[] {
  /*
   * 能"发射货箱"的只有**舱口和核心舱**（2026-12-02 用户定）。
   * 核心舱是站上的主控，舱口是专门的舱门——两者都能把身边的人送走。
   */
  if (!isHatch(port.type) && port.type !== STATION_CORE_ID) return [];
  const out: UnitActionOption[] = [];
  if (port.custom?.launchedTurn === s.turn) return out;
  if (!stationOf(s, port)) return out;
  if (isRuined(s, boardIdOf(port))) return out;
  // 断电：舱门是电动的。与其列一串点不动的按钮，不如直接把理由写在面板行里
  if (stationPower(s, boardIdOf(port)).brownout) return out;

  const board = boardIdOf(port);
  const cargos = (s.units ?? []).filter(
    (u) =>
      u.owner === port.owner &&
      boardIdOf(u) === board &&
      u.id !== port.id &&
      launchable(s, u) &&
      Math.abs(u.x - port.x) + Math.abs(u.y - port.y) === 1,
  );
  if (cargos.length === 0) return out;

  /*
   * **这一仓装谁**（2026-12-02 用户定：送出去的是"一个装了 N 人的容器"）。
   *
   * 规则很简单：舱口旁边所有能走的单位**一起走**，装进一个货舱。
   * 给上限是因为"整站的人挤一舱飞过去"太离谱，而且对面也没法拦——
   * `DOCK_CAPACITY`（3）就是"一舱最多几个人"。
   */
  const podPax = cargos.slice(0, DOCK_CAPACITY);
  const podPlan = {
    pax: podPax,
    ids: podPax.map((u) => u.id),
    get label(): string {
      return podPax.length === 1
        ? s.unitTypes[podPax[0]!.type]?.name ?? '单位'
        : `${podPax.length} 个单位`;
    },
  };

  // 我方入舱口：**满了也列出来**，只是点不动——"为什么我的入舱口不在列表里"
  // 是比"它写着满了"更差的一种体验
  const docks: Array<{ board: string; dock: Unit; space: number }> = [];
  for (const st of stationsOnOrbit(s, port)) {
    if (st.owner !== port.owner || st.board === board) continue;
    const dock = (s.units ?? []).find(
      (u) => isHatch(u.type) && u.hp > 0 && boardIdOf(u) === st.board,
    );
    if (!dock) continue;
    docks.push({ board: st.board, dock, space: emptyContainer(dock) ? 1 : 0 });
  }

  // 敌方站上的破口（能直接登船的地方）
  const wrecks: Array<{ board: string; x: number; y: number }> = [];
  for (const st of rivalStationsOnOrbit(s, port)) {
    // 废墟没有"破口"可登——要上去只能等它变成废墟之后从轨道降落（见下）
    if (st.ruin) continue;
    const b = boardOf(s, st.board);
    for (let y = 0; y < b.h; y++) {
      for (let x = 0; x < b.w; x++) {
        if (tileAtOn(s, st.board, x, y)?.terrain !== 'wreck') continue;
        if (unitOnCell(s, st.board, x, y)) continue;
        wrecks.push({ board: st.board, x, y });
      }
    }
  }

  /*
   * 降落：这个轨道对应的那颗星球（第三类目的地）。
   *
   * 落点由 `landingCell` 决定（自家接驳站旁边，否则全图正中）——
   * 界面上只给"降落到月球"这一句，玩家不需要知道坐标，也不想算。
   */
  const rec = stationOf(s, port);
  const planet = rec ? nodeById(s, rec.at)?.board : undefined;
  const landSpot = planet ? landingCell(s, planet, port.owner) : null;

  /*
   * **投送到别的站：每座目标舱口一个按钮**，送的是"这一仓人"。
   *
   * 2026-12-02 之前是"每个乘客 × 每个目标"各一个按钮，一舱 3 个人就铺出 3 个
   * 一模一样的按钮。现在一仓人是一件事，所以按钮数 = 目标舱口数。
   */
  for (const d of docks) {
    out.push({
      id: `station:launch:${podPlan.ids.join('+')}:dock:${d.dock.id}`,
      group: '舱口',
      label: `装一仓（${podPlan.label}）→「${boardName(s, d.board)}」`,
      detail: `这 ${podPax.length} 人合成一个货舱整仓过去；进去之后要等一回合才能一个个卸`,
      note: d.space > 0 ? '同轨道' : '那边已经有一仓货了',
      disabled: d.space <= 0,
    });
  }

  /*
   * **破口和降落也是"整仓"**（2026-12-02）。
   *
   * 原来是 `for (const cargo of cargos)` 里每个乘客各列一个"降落"按钮——
   * 一仓 3 人就有 3 个一模一样的按钮。现在按目的地列：
   *   · 每处破口一个（能落几个由格子决定，见 `deliverPod`）
   *   · 降落一个（一仓人散开）
   */
  for (const w of wrecks) {
    out.push({
      id: `station:launch:${podPlan.ids.join('+')}:wreck:${w.board}:${w.x}:${w.y}`,
      group: '舱口',
      label: `装一仓（${podPlan.label}）→ 破口 ${cellName(w.x, w.y)}`,
      detail: '从破口直接登船（破口只容得下 1 个人，其余留下来）',
      note: '登船',
    });
  }
  if (planet && landSpot) {
    const pad = (s.units ?? []).some(
      (u) => u.type === LANDING_PAD_ID && u.owner === port.owner && u.hp > 0 && boardIdOf(u) === planet,
    );
    out.push({
      id: `station:launch:${podPlan.ids.join('+')}:land`,
      group: '舱口',
      label: `装一仓（${podPlan.label}）→ 降落「${boardName(s, planet)}」`,
      detail: pad
        ? `一仓人散开落在接驳站旁边（${cellName(landSpot.x, landSpot.y)}）`
        : `一仓人散开落在图中央附近（${cellName(landSpot.x, landSpot.y)}）；盖一座接驳站可以改落点`,
      note: '降落',
    });
  }
  return out;
}

/**
 * 容器（入舱口 / 核心舱）的按钮：舱里有几条就有几个按钮。
 *
 * 2026-12-02 核心舱也成了容器（火箭到站就停在这里），所以这个函数
 * 不再是"入舱口专用"。**火箭货舱**（`isPack`）单独一条：一次卸一整舱人。
 */
export function dockActions(s: GameState, port: Unit): UnitActionOption[] {
  const out: UnitActionOption[] = [];
  if (isRuined(s, boardIdOf(port))) return out;
  const cargo = dockCargo(port);
  const group = s.unitTypes[port.type]?.name ?? '舱门';
  for (let i = 0; i < cargo.length; i += 1) {
    const item = cargo[i]!;
    const stuck = item.arrivedTurn >= s.turn;

    /*
     * 火箭货舱（`isPack`）：**包里每人一个按钮**（2026-12-02 用户定）。
     *
     * 上一版是"一次全卸"，那等于把货舱上限钉死在"舱口旁边 4 格"——
     * 装 5、装 6 的井白设计了。现在改成点名卸：
     * 想在哪个位置放谁，由玩家决定；放不下的就先留着，下次再卸。
     *
     * 落点判据走本体的 `unloadProblem`（越界 / 贴一格 / 能不能站），
     * 不再自己数"旁边有几格空位"——那是另一种二次实现。
     */
    /*
     * **任何货舱都一样**（2026-12-02 统一口径）：
     * 一舱人，每人一个按钮，点谁卸谁。不再区分"火箭货舱"和"舱口送来的"——
     * 两种东西现在的存法、卸法、容量全都相同，`isPack` 只影响这一行的说法。
     */
    const pax = item.unit.cargo ?? [];
    if (pax.length === 0) continue;
    const from = item.isPack ? '火箭货舱' : '舱口送来';
    for (let k = 0; k < pax.length; k += 1) {
      const one = pax[k]!;
      const name = s.unitTypes[one.type]?.name ?? one.type;
      const spot = freeDeckBeside(s, port);
      out.push({
        id: `station:unpack:${i}:${k}`,
        group: `${group}·${from}`,
        label: `卸下 ${name}`,
        detail: stuck
          ? '刚进舱，还在固定（下一回合才能出来）'
          : `放到舱口旁边一格空甲板上（这一仓还剩 ${pax.length} 人）`,
        note: stuck ? '等一回合' : spot ? cellName(spot.x, spot.y) : '旁边没空位',
        disabled: stuck || !spot,
      });
    }

    const name = s.unitTypes[item.unit.type]?.name ?? '单位';
    const spot = freeDeckBeside(s, port);
    out.push({
      id: `station:unload:${i}`,
      group,
      label: `卸下 ${name}`,
      detail: stuck ? '刚进舱，还在固定（下一回合才能出来）' : '放到隔壁的空甲板上，下来就能动',
      note: stuck ? '等一回合' : spot ? cellName(spot.x, spot.y) : '旁边没空位',
      disabled: stuck || !spot,
    });
  }
  return out;
}


/**
 * 处理出舱口/入舱口的动作。返回字符串 = 拒绝（给玩家看的理由），null = 成功。
 *
 * 三件事都集中在这一个函数里，是因为它们共用同一批前置检查
 * （是不是你的、断电没有、那个单位还在不在）。
 */
export function combatUnitAction(s: GameState, unit: Unit, actionId: string): string | null {
  if (actionId === 'station:salvage') return salvageStation(s, unit);
  if (actionId === 'station:scuttle') return scuttleStation(s, unit);

  if (actionId.startsWith('station:aim:')) {
    const board = actionId.slice('station:aim:'.length);
    if (!rivalStationsOnOrbit(s, unit).some((st) => st.board === board)) {
      return '那不是一个能打的目标';
    }
    unit.custom = { ...(unit.custom ?? {}), aim: board };
    log(s, unit.owner, `机械臂转向「${boardName(s, board)}」`, false);
    return null;
  }

  /*
   * 从容器里卸人。两种 actionId：
   *   `station:unload:i`       —— 普通的一条（一个人）
   *   `station:unpack:i:k`     —— 火箭货舱里的第 k 个人（2026-12-02）
   *
   * 后者是这次改动的全部：之前是"一次全卸"，那等于把货舱上限钉死在
   * "舱口旁边 4 格"。现在每人一个按钮，想放谁、放哪格，玩家自己定。
   */
  if (actionId.startsWith('station:unload:') || actionId.startsWith('station:unpack:')) {
    if (!CONTAINER_IDS.includes(unit.type)) return '这支部队不是容器';
    const isUnpack = actionId.startsWith('station:unpack:');
    const parts = actionId.slice(isUnpack ? 'station:unpack:'.length : 'station:unload:'.length).split(':');
    const idx = Number(parts[0]);
    const cargo = dockCargo(unit);
    const item = cargo[idx];
    if (!item) return '舱里没有这个人';
    if (item.arrivedTurn >= s.turn) return '刚进舱，这一回合还在固定';

    {
      const k = Number(parts[1]);
      const pax = item.unit.cargo ?? [];
      const one = pax[k];
      if (!one) return '货舱里没有这个人';
      /*
       * 落点：走本体同一套 `unloadProblem`（贴一格、能不能站、越界）。
       * 放不下就只拒绝这一个人，货舱里其余的人照旧待着。
       */
      const spot = freeDeckBeside(s, unit);
      if (!spot) return '旁边没有空的甲板，这个人卸不下来';
      const board = boardIdOf(unit);
      s.units.push({
        ...one,
        board,
        x: spot.x,
        y: spot.y,
        // 落地就能动：这一舱人在发射前就已经整装待发
        moved: false,
        acted: false,
      });
      const rest = pax.filter((_, j) => j !== k);
      const name = s.unitTypes[one.type]?.name ?? '单位';
      if (rest.length === 0) {
        // 包空了：这一条 cargo 消失，容器变空，下一趟火箭能进
        cargo.splice(idx, 1);
      } else {
        cargo[idx] = { ...item, unit: { ...item.unit, cargo: rest } };
      }
      unit.custom = { ...(unit.custom ?? {}), cargo };
      /*
       * **货箱卸空了就自己消失**（2026-12-02）。
       *
       * 只有落在空地上的那种货箱要走这条：它是"一次性的包装"，
       * 里面的人拿完了它还杵在那儿，就成了一个挡路的空箱子。
       * 站上的核心舱 / 舱口当然不能删——它们一直是收容位。
       */
      if (cargo.length === 0 && unit.type === CARGO_POD_ID) {
        s.units = s.units.filter((u) => u.id !== unit.id);
      }
      log(
        s,
        unit.owner,
        `${name} 从货舱下到甲板（${cellName(spot.x, spot.y)}）${rest.length > 0 ? `，货舱里还剩 ${rest.length} 人` : '，货舱空了'}`,
        false,
      );
      return null;
    }

    /*
     * 走到这里说明有一条既不是 `unpack`、里面又没装人的记录——
     * 那是 2026-12-02 之前存的"散装"老数据。新数据一律是货舱（`unit.cargo`），
     * 所以这里什么都不做，交给玩家重新装一次就好。
     */
    return null;
  }

  if (!actionId.startsWith('station:launch:')) return null;

  // 能发射的只有舱口和核心舱（和 `launchActions` 同一条口径）
  if (!isHatch(unit.type) && unit.type !== STATION_CORE_ID) return '这支部队不能发射';
  if (unit.custom?.launchedTurn === s.turn) return '这个出舱口本回合已经发射过了';
  if (stationPower(s, boardIdOf(unit)).brownout) return '这座站断电了，舱门打不开';

  const rest = actionId.slice('station:launch:'.length).split(':');
  /*
   * 第一段可能是**一舱人**（`id1+id2+id3`）——2026-12-02 起"送出去"送的是
   * 一个装了 N 个人的容器，而不是一个一个送。
   */
  const podIds = (rest[0] ?? '').split('+').filter(Boolean);
  const cargoId = podIds[0] ?? '';
  const kind = rest[1] ?? '';
  const body = (s.units ?? []).find((u) => u.id === cargoId);
  if (!body) return '这个人已经不在了';
  if (body.owner !== unit.owner) return '不能把别人的兵发射出去';
  if (!launchable(s, body)) return '舱段没法自己走进舱门';
  if (boardIdOf(body) !== boardIdOf(unit)) return '这个人不在这座站上';
  // 一舱人都要贴着舱口——有一个走不到就不许发（免得"半舱人飞了"）
  const podPax: Unit[] = [];
  for (const id of podIds) {
    const one = (s.units ?? []).find((u) => u.id === id);
    if (!one) return '有一个人已经不在了';
    if (one.owner !== unit.owner) return '不能把别人的兵发射出去';
    if (!launchable(s, one)) return '舱段没法自己走进舱门';
    if (boardIdOf(one) !== boardIdOf(unit)) return '有人不在这座站上';
    if (Math.abs(one.x - unit.x) + Math.abs(one.y - unit.y) !== 1) return '要贴着舱口才能把这一仓送出去';
    podPax.push(one);
  }

  if (kind === 'dock') {
    const dock = (s.units ?? []).find((u) => u.id === rest[2]);
    if (!dock || !isHatch(dock.type)) return '那个舱口不见了';
    if (dock.owner !== unit.owner) return '不能往别人的舱口里送人';
    const orbit = stationsOnOrbit(s, unit).find((st) => st.board === boardIdOf(dock));
    if (!orbit) return '那个舱口不在同一轨道上';
    if (dockCargo(dock).length > 0) return '那个舱口里已经有一仓货了，等它卸完再送';

    // 整仓塞进对面的收容位（公共路径）
    const placed = deliverPod(s, podPax, { kind: 'container', dock });
    if (placed.length === 0) return '那边收不下这一仓货';
    unit.custom = { ...(unit.custom ?? {}), launchedTurn: s.turn };
    log(
      s,
      unit.owner,
      `一仓 ${placed.length} 人从舱口发射，进入「${boardName(s, boardIdOf(dock))}」`,
      false,
    );
    return null;
  }

  if (kind === 'land') {
    const rec = stationOf(s, unit);
    const planet = rec ? nodeById(s, rec.at)?.board : undefined;
    if (!planet) return '这个轨道上没有可以降落的星球';

    /*
     * **有我方接驳站 → 整仓进它的收容位**（2026-12-02 用户定）。
     *
     * 以前是"落在接驳站旁边的空地、人直接散开站着"；现在接驳站是个容器，
     * 货先存在里面，玩家点它一个一个卸。这样"接驳站"才真的在**接**东西。
     */
    const pad = (s.units ?? []).find(
      (u) => u.type === LANDING_PAD_ID && u.owner === unit.owner && u.hp > 0 && boardIdOf(u) === planet,
    );
    if (pad) {
      if (dockCargo(pad).length > 0) return '这颗星球上的接驳站里已经有一仓货了';
      const placed = deliverPod(s, podPax, { kind: 'container', dock: pad });
      if (placed.length === 0) return '接驳站收不下这一仓货';
      unit.custom = { ...(unit.custom ?? {}), launchedTurn: s.turn };
      log(
        s,
        unit.owner,
        `一仓 ${placed.length} 人空投进「${boardName(s, planet)}」的接驳站，等卸货`,
        true,
      );
      return null;
    }

    /*
     * **没有接驳站 → 落成货箱，砸在正中**（不看地形，只看别砸到人）。
     *
     * 用户："以前那个设计是因为没有『货箱』这个概念，现在不需要管了，
     * 只需要管不砸到别的单位就行。"——所以这里不再按人散开，
     * 整仓变成一个 `cargo-pod`，落在图上，谁都能去点它。
     */
    const cell = landingCell(s, planet, unit.owner);
    if (!cell) return '那颗星球上一个空位都没有';
    const placed = deliverPod(s, podPax, { kind: 'ground', board: planet, x: cell.x, y: cell.y, owner: unit.owner });
    if (placed.length === 0) return '那颗星球上放不下货箱';
    unit.custom = { ...(unit.custom ?? {}), launchedTurn: s.turn };
    const box = placed[0]!;
    log(
      s,
      unit.owner,
      `一仓 ${podPax.length} 人空投成货箱，落在「${boardName(s, planet)}」${cellName(box.x, box.y)}`,
      true,
    );
    return null;
  }

  if (kind === 'wreck') {
    const board = rest[2] ?? '';
    const x = Number(rest[3]);
    const y = Number(rest[4]);
    const orbit = rivalStationsOnOrbit(s, unit).find((st) => st.board === board);
    if (!orbit) return '那个破口不在同一轨道上';
    if (tileAtOn(s, board, x, y)?.terrain !== 'wreck') return '那已经不是一个破口了';
    if (unitOnCell(s, board, x, y)) return '破口那儿已经有人了';

    /*
     * 破口是**一格**：`deliverPod` 里"每人各站一格"自然只放得下一个人，
     * 剩下的留在舱口旁边。这是几何结论，不为破口另开规则。
     */
    const placed = deliverPod(s, podPax, { kind: 'wreck', board, from: { x, y } });
    if (placed.length === 0) return '破口那儿站不下人';
    unit.custom = { ...(unit.custom ?? {}), launchedTurn: s.turn };
    const first = placed[0]!;
    log(
      s,
      unit.owner,
      `${s.unitTypes[first.type]?.name ?? '单位'} 从破口登上「${boardName(s, board)}」${cellName(first.x, first.y)}`,
      true,
    );
    log(s, orbit.owner, `有敌人从 ${cellName(first.x, first.y)} 的破口登上了「${boardName(s, board)}」`, true);
    if (placed.length < podPax.length) {
      log(s, unit.owner, `破口只容得下 1 个人，另外 ${podPax.length - placed.length} 人还留在舱口旁边`, true);
    }
    return null;
  }

  return `认不出这个发射方式：${kind}`;
}

/** 战斗舱段的面板说明（核心舱之外的那几个） */
export function combatLines(s: GameState, u: Unit): string[] {
  /*
   * 废墟优先：这时候"这座舱段能干什么"已经不重要了，重要的是
   * "这站还剩几个回合、谁能接手"。所有舱段共用同一段话。
   */
  const rec = stationOf(s, u);
  if (rec?.ruin) {
    const price = salvageCost(s, rec);
    const mine = rec.owner === u.owner;
    return [
      `废墟：核心舱已被摧毁，全站停摆`,
      `${Math.max(0, rec.ruin.left)} 个回合后整座站会被彻底抹掉（连同上的人和舱段）`,
      mine ? '你是这座站的原主：站在这里付维护费可以把它修回来' : '站上任意单位可以付维护费接管这座站',
      `维护费 ${price} 金，接管后所有舱段归你`,
    ];
  }
  switch (u.type) {
    case STATION_CANNON_ID: {
      const aim = cannonAimBoard(s, u);
      const rivals = rivalStationsOnOrbit(s, u);
      const out = [
        `每回合 1 发，伤害 ${CANNON_ATK}（照常扣护甲），需要航天员相邻、站不能断电`,
        '打不到核心舱；空的甲板会被打穿成破损舱段，站上去的舱段照常结算伤害',
      ];
      if (rivals.length === 0) out.unshift('同一轨道上没有敌方空间站，这门炮暂时没目标');
      else if (!aim) out.unshift(`同一轨道上有 ${rivals.length} 座敌方空间站：先在下面选一个目标`);
      else out.unshift(`当前瞄准「${boardName(s, aim)}」`);
      return out;
    }
    case STATION_ARMOR_ID: {
      const def = s.unitTypes[STATION_ARMOR_ID];
      return [
        `生命 ${u.hp}/${def?.maxHp ?? 0} · 不吃电`,
        '它在的时候，机械臂只能剪在它身上——脚下这格甲板不会被剪烂',
        '站被打成破口之后，往往就是靠它顶着，让对面没法接着往下打',
      ];
    }
    case STATION_HATCH_ID:
    case STATION_LAUNCH_ID:
    case STATION_DOCK_ID: {
      /*
       * 舱口的面板行：**进出两件事都写**（合并之后它是一个门）。
       * 老 id 也走这一支——存档里的老出舱口 / 入舱口读进来之后
       * 显示的就是新的合并版本。
       */
      const used = u.custom?.launchedTurn === s.turn;
      const dark = stationPower(s, boardIdOf(u)).brownout;
      const n = dockCargo(u).length;
      return [
        dark ? '这座站断电了，舱门打不开' : used ? '这个舱口本回合已经送人出去过了' : '本回合可以送一次人出去',
        '送出去：把相邻的一个单位送到同一轨道的我方舱口空位，或敌方站上的破口',
        `收进来：舱内缓存 ${n}/${DOCK_CAPACITY}${n >= DOCK_CAPACITY ? '（满了，拒绝进入）' : ''}`,
        n > 0 ? '点下面的「卸下」把里面的人放到隔壁空甲板' : '同轨道我方舱口送来的人会先存在这里',
      ];
    }
    default:
      return [];
  }
}

/**
 * 面板上的几行字（核心舱）。
 *
 * **只留"现在是什么状态"，不留"每一座舱段多少钱、干什么"**。
 * 后者每一句都已经写在对应技能的说明里了，在这里再列一遍只是把侧栏拉长：
 * 规则书可以啰嗦，面板不行——玩家在面板上要看的是"这站现在怎么样"。
 * 具体价格在建造按钮上：买不起时右边会写"金币不足 120/450"，那才是需要它的时刻。
 */
export function stationLines(s: GameState, u: Unit): string[] {
  if (u.type !== STATION_CORE_ID) return [];
  const board = boardIdOf(u);
  const b = boardOf(s, board);
  const pct = Math.round(buildRate(s, u.owner) * 100);
  const p = stationPower(s, board);
  const rec = stationOf(s, u);
  const out = [
    `规模 ${b.w}×${b.h} · 建设${pct >= 0 ? `便宜 ${pct}%` : `贵 ${-pct}%`}（${siloWeight(s, u.owner)} 座发射井）`,
    `舱段 ${p.solars} 太阳能 · ${p.lives} 维生仓 · ${p.thrusters} 推进器 · 航速 ${rec ? stationSpeed(s, rec) : 1}`,
  ];
  // 在航是一个**状态**，不是说明——它得在这儿，因为启航按钮只列目的地
  if (rec?.travel) out.push(`正在驶向${nodeName(s, rec.travel.to)}：还有 ${Math.max(0, rec.travel.left)} 回合`);
  return out;
}

/* ===========================================================================
 * 废墟与接管
 *
 * ── 生命周期 ────────────────────────────────────────────
 *
 *   核心舱被打掉 / 被自拆
 *        ↓   （`ruinStation`：写 StarStation.ruin，站立刻全停摆）
 *   废墟：3 个原主回合内，站上任意单位可付维护费接管
 *        ↓   （没人接 → `tickStationRuins` 倒计时归零）
 *   整张棋盘连同上面的舱段和人一起删掉（`removeStationBoard`）
 *
 * 为什么是"先变废墟、过 3 回合再删"而不是当场删：打掉核心的战争目标
 * 通常是**抢船**，不是清屏；给一个窗口，攻守双方才有得抢。自己点「拆除」
 * 走的是同一条流程（`by` 写自己），所以不需要第二套实现。
 * ======================================================================== */

/** 拆掉一座站要付的维护费。按**规模**算，不按里面剩下多少舱段——
 *  舱段对敌人是不可见的（`hideUnit`），按数量定价等于把情报标了价。 */
export function salvageCost(s: GameState, station: StarStation): number {
  const b = s.boards?.[station.board];
  const size = b ? Math.max(b.w, b.h) : 5;
  return SALVAGE_BASE_COST + SALVAGE_PER_SIZE * size;
}

/**
 * 让一座站进入废墟。
 *
 * 三条路都走这里：核心舱被打掉（`onUnitKilled`）、玩家点「拆除」、
 * 以及以后可能出现的"弃站"。**幂等**：已经是废墟就直接返回——
 * 死亡钩子在某些路径上会跑两次（先 fireKilled 再 sweepDead），
 * 不幂等的话倒计时会被重置成满格。
 */
export function ruinStation(
  s: GameState,
  board: string,
  x: number,
  y: number,
  by: PlayerId,
  reason: string,
): void {
  const rec = stationRecordOf(s, board);
  if (!rec || rec.ruin) return;
  rec.ruin = { left: RUIN_TURNS, by, x, y };
  // 一座被打烂的站不会再自己飞：半路被毁的站也得当场停在原地
  delete rec.travel;
  // 站里的舱段不再是"这座站的"，但也不销毁：它们是接管时的战利品
  const name = boardName(s, board);
  log(s, by, `${name} 变成废墟（${reason}）：${RUIN_TURNS} 个回合内可以花钱接管`, true);
}

/**
 * 回合开始：给**原主**的那些废墟倒计时。
 *
 * 按原主的回合数算，和火箭/站航行同一套口径（"3 回合"= 这个人自己的三次回合）。
 * 用全局回合会让先手方平白少等一轮，玩家算不出来。
 */
export function tickStationRuins(s: GameState, player: PlayerId): void {
  const map = starmapOf(s);
  if (!map) return;
  for (const st of [...map.stations]) {
    if (!st.ruin || st.ruin.by !== player) continue;
    st.ruin.left -= 1;
    if (st.ruin.left > 0) continue;
    removeStationBoard(s, st.board);
  }
}

/**
 * 把一张站棋盘整块删掉：棋盘、星图记录、上面的一切。
 *
 * 三件容易漏的事，都在这里收口：
 *   · **上面的人**：销毁时他们跟着没（战报要点名，否则玩家只看到自己的兵
 *     从名单里消失了）；
 *   · **飞向它的火箭**：目的地没了再让它到港，会在 `s.boards[board]` 上读到
 *     undefined；
 *   · **记忆里的幽灵**：`memory.known` 里留着已删除棋盘的记录，
 *     名单/星图偶尔还会算到它们。
 */
export function removeStationBoard(s: GameState, board: string): void {
  const map = starmapOf(s);
  if (!map) return;
  const rec = map.stations.find((st) => st.board === board);
  if (!rec) return;
  const name = boardName(s, board);

  const lost = (s.units ?? []).filter((u) => boardIdOf(u) === board);
  if (lost.length > 0) {
    // 站上的人按**各自的主人**分别写一条：一句话里混着两边的兵，谁也读不懂
    const byOwner = new Map<PlayerId, string[]>();
    for (const u of lost) {
      const list = byOwner.get(u.owner) ?? [];
      list.push(s.unitTypes[u.type]?.name ?? u.type);
      byOwner.set(u.owner, list);
    }
    for (const [owner, names] of byOwner) {
      log(s, owner, `${name} 彻底解体，${names.length} 个单位随之消失：${names.join('、')}`, true);
    }
  }
  s.units = (s.units ?? []).filter((u) => boardIdOf(u) !== board);

  // 在途的火箭：目的地没了。就地取消，并把货还到起点那颗星球的轨道上？——
  // 不还：火箭已经飞出去一半，凭空变回一群人比"失联"更难解释。
  const transit = s.transit ?? [];
  const doomed = transit.filter((t) => t.board === board);
  if (doomed.length > 0) {
    for (const t of doomed) {
      log(s, t.owner, `${name} 已经不存在，飞向它的火箭失联（${t.cargo.length} 个单位）`, true);
    }
    s.transit = transit.filter((t) => t.board !== board);
  }

  // 记忆：每方各删一份
  for (const mem of Object.values(s.memory ?? {})) {
    if (!mem?.known) continue;
    mem.known = mem.known.filter((k) => k.board !== board);
  }
  // 侦察情报同样按图存
  if (s.recon) s.recon = s.recon.filter((r) => r.board !== board);

  map.stations = map.stations.filter((st) => st.board !== board);
  delete s.boards?.[board];
  // 一条公开战报就够：名字消失这件事两方都该看到（`open` 只写一次）
  log(s, rec.owner, `${name} 已经从星图上消失`, true);
}

/**
 * 站在废墟上的单位能看到「接管」按钮。
 *
 * 换成**动作**而不是"走过去自动接管"（城市废墟是后者）：站内的"走上去"
 * 稀松平常，一次误点就掏掉几百金；而且废墟本身要连续几回合被人站着，
 * 做成按钮才说得清"我打算接手这艘船"。
 */
export function ruinActions(s: GameState, unit: Unit): UnitActionOption[] {
  const rec = stationOf(s, unit);
  if (!rec?.ruin) return [];
  const price = salvageCost(s, rec);
  const afford = s.players[unit.owner].gold >= price;
  return [
    {
      id: 'station:salvage',
      group: '废墟',
      label: rec.owner === unit.owner ? '抢修这座空间站' : '接管这座空间站',
      detail: `付维护费把它连同所有舱段修好，归你所有（核心舱重新出现在原位）`,
      note: afford ? `${price} 金` : `金币不足 ${s.players[unit.owner].gold}/${price}`,
      disabled: !afford,
    },
  ];
}

/**
 * 接管废墟：付钱 → 换主 → 核心舱在原位重生 → 舱段一起改姓。
 *
 * 站上的**其他人**（原主的守军）不会因此消失，也不会自动变节：他们还在
 * 这座站里，于是立刻变成"在敌站里的一小队人"——这正是抢船该有的样子。
 */
export function salvageStation(s: GameState, unit: Unit): string | null {
  const rec = stationOf(s, unit);
  if (!rec?.ruin) return '这里没有可以接管的废墟';
  const board = rec.board;
  const price = salvageCost(s, rec);
  if (s.players[unit.owner].gold < price) return `维护费不够（要 ${price} 金）`;

  const { x, y } = rec.ruin;
  const prevOwner = rec.owner;
  s.players[unit.owner].gold -= price;

  rec.owner = unit.owner;
  delete rec.ruin;
  // 名字跟着换主：只改"默认名"（原主的名字 + 编号），玩家自己起过的名字不动
  const b = s.boards?.[board];
  const prevName = s.players[prevOwner]?.name ?? prevOwner;
  const myName = s.players[unit.owner]?.name ?? unit.owner;
  const prefix = `${prevName}的空间站`;
  if (b?.name?.startsWith(prefix)) b.name = `${myName}的空间站${b.name.slice(prefix.length)}`;
  // 舱段跟着换主：只是"重新接上电"，不是重新造一遍。
  // 原主自己抢修时这些舱段本来就是他的，只数不改。
  let modules = 0;
  for (const u of s.units ?? []) {
    if (boardIdOf(u) !== board || u.type === STATION_CORE_ID) continue;
    u.owner = unit.owner;
    u.acted = true;
    modules += 1;
  }

  // 核心舱在原位重生：满血、当回合不能动（它是"刚修好"，不是"一直在"）。
  // 原位被站着（接管的人自己就可能站在那儿）就退到旁边最近的一格空甲板——
  // 两个单位叠在一格上，后面每一条占位判定都会错。
  let spot = { x, y };
  if (coveredOn(s, board, x, y)) {
    for (const [dx, dy] of [[0, -1], [1, 0], [0, 1], [-1, 0]] as const) {
      const nx = x + dx;
      const ny = y + dy;
      if (tileAtOn(s, board, nx, ny)?.terrain !== 'deck') continue;
      if (coveredOn(s, board, nx, ny)) continue;
      spot = { x: nx, y: ny };
      break;
    }
  }
  const coreDef = s.unitTypes[STATION_CORE_ID];
  const core: Unit = {
    id: `u${s.nextUnitSeq++}`,
    type: STATION_CORE_ID,
    owner: unit.owner,
    x: spot.x,
    y: spot.y,
    hp: coreDef?.maxHp ?? 120,
    kills: 0,
    moved: true,
    acted: true,
    board,
  };
  s.units.push(core);

  const name = boardName(s, board);
  log(s, unit.owner, `支付 ${price} 金接管「${name}」，${modules} 座舱段归你`, true);
  if (prevOwner !== unit.owner) log(s, prevOwner, `「${name}」被对手接管了`, true);
  return null;
}

/**
 * 拆除自己的站：**不是当场消失**，而是立刻进入废墟，走完 3 回合的毁灭流程。
 *
 * 为什么要留这段：拆站的目的通常是"不留给对面"。当场删掉等于替对手
 * 省了判断；走废墟流程，对面还有 3 个回合可以抢修——拆的一方要么守住，
 * 要么接受它可能被接手。这也是为什么这个按钮要二次确认。
 */
export function scuttleStation(s: GameState, unit: Unit): string | null {
  const rec = stationOf(s, unit);
  if (!rec) return '这支部队不在任何空间站上';
  if (unit.type !== STATION_CORE_ID) return '只有核心舱能拆掉一座站';
  if (rec.ruin) return '这座站已经是废墟了';

  ruinStation(s, rec.board, unit.x, unit.y, unit.owner, '被自己人拆除');
  // 核心舱当场没了：站立刻停摆，剩下的舱段留作接管时的战利品
  s.units = (s.units ?? []).filter((u) => u.id !== unit.id);
  return null;
}

/* ── 降落：出舱口的第三个目的地 ─────────────────────────────────── */

/**
 * 太空部队落到某颗星球时的落点。
 *
 * 两种规则，按"有没有接驳站"分：
 *   · 有：落在接驳站**身边**（近处那一圈空地上），这就是接驳站的全部作用；
 *   · 没有：落在全图正中央，再往外螺旋找第一块能站的地。
 *
 * 从中心往外找而不是"中心不行就失败"：正中央常常压着城或山，
 * 那种情况下还回一句"落不下去"，等于让这个目的地随机不可用。
 */
/**
 * 从某个落点**往外散开**的一串格子（2026-12-02）。
 *
 * 为什么需要它：`landingCell` 只回答"落哪儿合适"，返回**一格**。
 * 而"送下去一仓 3 个人"需要 3 格。以前三条目的地各写一遍"摘人 → 写坐标"，
 * 于是降落/破口那两条只处理了第一个人（真 bug）。
 *
 * 这里按 4 邻域 BFS 一圈圈往外找，返回**最多 n 个**能站人的格子：
 *
 *   · 地形可通行、不是空地（`void`）、不是废墟、不是城格；
 *   · 该格上没人（按 `coveredOn` 判，桥那种不占位的也算"有人"）。
 *
 * 顺序是"离落点由近到远"，所以第一个人永远落在最理想的那一格。
 */
export function spilloverCells(
  s: GameState,
  board: string,
  from: { x: number; y: number },
  n: number,
): Array<{ x: number; y: number }> {
  const b = boardOf(s, board);
  /*
   * `wreck`（破损舱段）**要放行**：破口登船的唯一落点就是那种格子。
   * 以前这里把 `wreck` 和 `void` 一起排除，于是"破口就在 (0,0)"时
   * 起点那一格被跳过，人落到了隔壁 (1,0)——看着像"登错地方"。
   */
  const ok = (x: number, y: number): boolean => {
    if (x < 0 || y < 0 || x >= b.w || y >= b.h) return false;
    const tile = tileAtOn(s, board, x, y);
    if (!tile) return false;
    const t = tile.terrain;
    if (t === 'city' || tile.cityId) return false;
    if (!terrainPassable(t) || t === 'void') return false;
    return !coveredOn(s, board, x, y);
  };

  const out: Array<{ x: number; y: number }> = [];
  const seen = new Set<number>();
  const push = (x: number, y: number): void => {
    if (out.length >= n) return;
    const i = y * b.w + x;
    if (seen.has(i)) return;
    seen.add(i);
    if (ok(x, y)) out.push({ x, y });
  };

  /*
   * 从落点自己开始，按**欧氏距离由近到远**取格子。
   *
   * 为什么不是逐圈扫曼哈顿环：那样在 `r=2` 时，"前两格"会先给到
   * (from.x±2, from.y) 而不是更近的斜角，人散开的形状会歪。
   * 这里直接把所有候选按 (dx²+dy², dy, dx) 排序，取前 n 个——
   * 第一格永远是落点自己，其余从小到大一圈圈推开。
   */
  const cand: Array<{ x: number; y: number; d: number; dy: number; dx: number }> = [];
  for (let dy = -b.h; dy <= b.h; dy += 1) {
    for (let dx = -b.w; dx <= b.w; dx += 1) {
      const x = from.x + dx;
      const y = from.y + dy;
      if (x < 0 || y < 0 || x >= b.w || y >= b.h) continue;
      if (!ok(x, y)) continue;
      cand.push({ x, y, d: dx * dx + dy * dy, dy, dx });
    }
  }
  cand.sort((p, q) => p.d - q.d || p.dy - q.dy || p.dx - q.dx);
  for (const c of cand) {
    push(c.x, c.y);
    if (out.length >= n) break;
  }
  return out.slice(0, n);
}

/**
 * **把一仓人送到某处**——所有"送出去"的唯一出口（2026-12-02）。
 *
 * 三个目的地原本各写一遍"摘人 → 写坐标 → 推回 `s.units`"，于是降落和破口
 * 那两条只处理了 `podPax[0]`，其余人被静默留在原地。抽成一个函数之后，
 * 这种漏法从结构上不可能再出现。
 *
 * 三种目标：
 *   · `container`：整仓塞进一个收容位（核心舱 / 舱口）——不落地
 *   · `surface`  ：铺到某张图上（`from` 是理想落点，放不下的往外散）
 *   · `wreck`    ：和 `surface` 同一条路，只是落点是唯一的破口格
 *
 * 返回被放下的单位；放不下的留在原处（调用方据此决定"这一仓走了几个"）。
 */
export function deliverPod(
  s: GameState,
  podPax: Unit[],
  target:
    | { kind: 'container'; dock: Unit }
    | { kind: 'surface' | 'wreck'; board: string; from: { x: number; y: number } }
    /** 落到空地上 = 变成一个**货箱建筑**（2026-12-02 第二步） */
    | { kind: 'ground'; board: string; x: number; y: number; owner: PlayerId },
): Unit[] {
  if (podPax.length === 0) return [];

  /*
   * 落到空地：**整仓变成一个货箱建筑**（不是把人摊开）。
   *
   * 用户定："货箱就当作一种建筑来处理"。所以这里只生成**一个** `cargo-pod`
   * 单位，里面装着这一仓人；要拿人出来，玩家点这个货箱、点「卸下 X」。
   *
   * 这样"货箱"在棋盘上是一个正常单位：占格、挡路、能被打、被打掉连人一起没——
   * 全是建筑本来就有的行为，不需要为它写第二条规则。
   */
  if (target.kind === 'ground') {
    const tile = tileAtOn(s, target.board, target.x, target.y);
    if (!tile) return [];
    if (coveredOn(s, target.board, target.x, target.y)) return [];
    const ids = new Set(podPax.map((u) => u.id));
    s.units = s.units.filter((u) => !ids.has(u.id));
    const box = makePodUnit(s, target.owner, podPax, target.board, target.x, target.y);
    s.units.push(box);
    return [box];
  }

  if (target.kind === 'container') {
    const cargo = dockCargo(target.dock);
    // 一个收容位只收一个货箱
    if (cargo.length > 0) return [];
    const ids = new Set(podPax.map((u) => u.id));
    s.units = s.units.filter((u) => !ids.has(u.id));
    const pod = makePod(podPax[0]!.owner, podPax, boardIdOf(target.dock), target.dock.x, target.dock.y, {
      fromType: target.dock.type,
    });
    /*
     * 进舱那一回合**不能卸**（给防守方一个能反应的窗口）。
     * `makePod` 默认 `-1`（"早就到了"），这里必须覆盖成"这一回合刚到"。
     */
    pod.arrivedTurn = s.turn;
    cargo.push(pod);
    target.dock.custom = { ...(target.dock.custom ?? {}), cargo };
    return podPax;
  }

  /*
   * 落地：**每个人各站一格**，放不下的留在原地。
   *
   * 破口只有一格，所以 `spilloverCells(..., 1)` 自然只放得下一个人——
   * 这是"一格站一个"的几何结论，不需要为破口单开一条规则。
   */
  const spots = spilloverCells(s, target.board, target.from, podPax.length);
  const placed: Unit[] = [];
  const ids = new Set<string>();
  podPax.forEach((pax, i) => {
    const spot = spots[i];
    if (!spot) return;
    ids.add(pax.id);
    const landed: Unit = {
      ...pax,
      board: target.board === EARTH ? undefined : target.board,
      x: spot.x,
      y: spot.y,
      moved: true,
      acted: true,
    };
    placed.push(landed);
  });
  if (placed.length === 0) return [];
  const movedIds = new Set(placed.map((u) => u.id));
  s.units = s.units.filter((u) => !movedIds.has(u.id));
  s.units.push(...placed);
  return placed;
}

/**
 * 货箱空投的落点（2026-12-02 口径）。
 *
 * ── 规则（用户定）──────────────────────────────────────────────────
 *
 *   · 这颗星球上有**我方接驳站** → 不落空地，整仓进接驳站的收容位
 *     （调用方自己判，这个函数不管）
 *   · 没有 → **直接落地图正中，不看地形**
 *
 * "不看地形"是用户明确要求的：
 * "以前那个设计是因为没有『货箱』这个概念，现在不需要管了，
 * 只需要管不砸到别的单位就行。"
 *
 * 所以这里只排除一种情况：**那一格上已经有单位**（货箱不能砸在人身上）。
 * 城、山、水、虚空都可以——货箱是个包装箱，它不是"人走进去"。
 *
 * ── 为什么还返回 null ────────────────────────────────────────────────
 *
 * 正中被占的时候，规格上没说怎么办。这里给一个**保守**的处理：
 * 从中心往外找第一格**没人**的格子（仍然不看地形）。
 * 这样"中央被人站着"不会导致完全降不了——那对玩家是莫名其妙的失败。
 */
export function landingCell(s: GameState, board: string, owner: PlayerId): { x: number; y: number } | null {
  const b = boardOf(s, board);
  const cx = Math.floor((b.w - 1) / 2);
  const cy = Math.floor((b.h - 1) / 2);

  /*
   * 有接驳站：落点就是接驳站自己（整仓进它的收容位）。
   * 返回接驳站的锚点，调用方据此走"投进容器"那条路。
   */
  const pad = (s.units ?? []).find(
    (u) => u.type === LANDING_PAD_ID && u.owner === owner && u.hp > 0 && boardIdOf(u) === board,
  );
  if (pad) return { x: pad.x, y: pad.y };

  // 没接驳站：正中，不看地形，只看"有没有人"
  if (!coveredOn(s, board, cx, cy)) return { x: cx, y: cy };

  // 正中被占：由近到远找第一格没人的（仍然不看地形）
  const cand: Array<{ x: number; y: number; d: number }> = [];
  for (let y = 0; y < b.h; y += 1) {
    for (let x = 0; x < b.w; x += 1) {
      if (coveredOn(s, board, x, y)) continue;
      cand.push({ x, y, d: (x - cx) ** 2 + (y - cy) ** 2 });
    }
  }
  cand.sort((p, q) => p.d - q.d || p.y - q.y || p.x - q.x);
  const spot = cand[0];
  return spot ? { x: spot.x, y: spot.y } : null;
}

/** 这一格是不是被某个单位（按占地）压着 */
function coveredOn(s: GameState, board: string, x: number, y: number): boolean {
  return (s.units ?? []).some((u) => {
    if (u.hp <= 0 || boardIdOf(u) !== board) return false;
    const n = footprintOf(s, u);
    return x >= u.x && x < u.x + n && y >= u.y && y < u.y + n;
  });
}
