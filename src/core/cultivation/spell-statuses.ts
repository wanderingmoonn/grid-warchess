/**
 * 法术专用的状态：目前只有「麻痹」。
 *
 * ── 为什么单开一个文件 ────────────────────────────────────────────
 *
 * 状态注册表已经下沉到 `src/core/statuses.ts`，扩展能自己注册了（2026-11-13），
 * 所以修真包的状态就该住在修真包里，而不是塞回核心的 `CORE_STATUS_DEFS`。
 * 核心那份只留 slow/chill/sunder/curse/curse-deep 这些**别的包也在用**的。
 *
 * ── 为什么是"麻痹"而不是"眩晕" ────────────────────────────────────
 *
 * 这个名字是给玩家看的：一门雷法打上去，屏幕上写"麻痹 1 回合"比"眩晕"
 * 更贴合修士的手感，而且它和兵种自带的「定身」在文案上不会混。
 *
 * ⚠️ 本文件只能 import `../statuses.ts` 和 `../types.ts`，
 * 不许 import rules（会把扩展→rules→扩展绕成运行时环）。
 */
import { registerStatus, putStatusFromExtension } from '../statuses.ts';
import type { GameState, Unit } from '../types.ts';

/** 状态键。带 `spell-` 前缀是为了不和兵种、别的扩展撞名 */
export const STUN_STATUS = 'spell-stun';

registerStatus({
  id: STUN_STATUS,
  name: '麻痹',
  summary: '无法行动',
  /*
   * **补了 `tier: 2`**（原来没填，导致"免疫一级负面"对这个一级效果无效的错觉）。
   * 麻痹整回合什么都不能做，比"减速一格"重得多，按二级算。
   */
  polarity: 'debuff',
  tier: 2,
  from: 'cultivation',
  /* 封印行动，排最前：别的状态算不算都无所谓，它整回合不动 */
  order: 50,
});

/**
 * 让一个单位麻痹 `turns` 个自己的回合。
 *
 * ── 为什么存的是 `turns + 1` ─────────────────────────────────────
 *
 * 状态是在**回合切换时**结算的：轮到谁，先 tick 一遍他的状态、把剩余回合
 * 减 1，然后才允许他行动（`rules.ts` 的 `tickStatuses(s, nextPlayer)`）。
 *
 * 所以"存 1"会在对方刚接手回合时就被减成 0，等于什么都没发生。
 * 想拦住对方**下一次**行动，必须存 2：接手时减成 1（还在），这一整回合都动不了；
 * 再下一回合才减到 0。
 *
 * 这个 +1 不是补丁，是「状态的剩余回合按谁的时间轴数」这件事的具体表现；
 * 中毒 3 回合会真的掉 3 次血，用的是同一套口径。
 *
 * 取 max 而不是覆盖：两发雷打在同一个单位上不该变成"麻痹 1 回合"
 * （那是"后一发把前一发顶掉了"），该按更长的那个算。
 */
export function stunFor(
  put: (u: Unit, key: string, turns: number) => boolean,
  u: Unit,
  turns: number,
): void {
  /*
   * 2026-12-04 第 11 步：改成走 `c.api.putStatus`，不再自己写 `u.status[...]`。
   *
   * 以前它绕过核心入口直写，于是"免疫减益"（诸邪辟易）得在这里再判一遍，
   * 而中毒、灼烧走的是核心那边——同一个问题两个答案。
   * 现在统一走 `putStatus`，挡不挡由核心一处决定。
   */
  timedStatusFor(put, u, STUN_STATUS, turns);
}

/** 这个单位现在是不是被麻痹着（`canCommand` 用它） */
export function isStunned(u: Unit): boolean {
  return (u.status?.[STUN_STATUS] ?? 0) > 0;
}

// ── 定身（无法移动）────────────────────────────────

/**
 * 状态键：**只禁移动，不禁攻击**。
 *
 * 和「麻痹」是两件事，别合并：
 *   · 麻痹 = 这一回合什么都不做（移动、攻击、施法全禁），走 `canCommand` 整条封死；
 *   · 定身 = 走不动，但站着还能打（厚土镇岳、垚压住的人）。
 *
 * 实现方式是把移动力改成 0。**不会误伤攻击**：封印判据（`sealedReasonOf`）
 * 只认封印阵，不按移动力判，所以 0 移不会让单位连攻击都被禁。
 */
export const ROOT_STATUS = 'spell-root';

registerStatus({
  id: ROOT_STATUS,
  name: '定身',
  summary: '无法移动',
  polarity: 'debuff',
  tier: 2,
  from: 'cultivation',
  /* 和减速（300）/迟缓（400）同一类，但它直接归零，排在它们更前 */
  order: 250,
  modifyMove: (_s, _u, val, move) => (val > 0 ? 0 : move),
});

/**
 * 定身 `turns` 个自己的回合。
 *
 * 和 `stunFor` 一样要 `+ 1`：状态在回合切换时先 tick 再减 1，
 * 存 1 会在对方接手回合的瞬间失效。理由见 `stunFor` 上面那段。
 */
export function rootFor(
  put: (u: Unit, key: string, turns: number) => boolean,
  u: Unit,
  turns: number,
): void {
  // 同上：统一走 `putStatus`
  timedStatusFor(put, u, ROOT_STATUS, turns);
}

/** 这个单位现在是不是被定身 */
export function isRooted(u: Unit): boolean {
  return (u.status?.[ROOT_STATUS] ?? 0) > 0;
}

// ── 击落（被按回地面）────────────────────────────────

/**
 * 状态键：不是「无法移动」——是**回到地面层**（飞不动了）。
 *
 * 来自修真「击落」（法术 blast 的 downAir 参数，见 skills/blast.ts 的 knockDown）：
 * 把空中单位按回地面层一段时间。核心 `unitLayer()` 认这个名字（`GROUNDED_STATUS = 'grounded'`）
 * ——状态在的时候它把单位视为地面层（和地面单位叠格、地面近战够得着），
 * 期间「御空 / 踏空 / 腾空」都升不上去；到期自然恢复飞行。
 *
 * 击落那一刻落点上有地面单位时按血量对撞（血多者活、平局坠落方死）——
 * 那段碰撞留在击落技能里，状态只负责"按在地上若干回合"。
 */
export const GROUNDED_STATUS = 'grounded';

registerStatus({
  id: GROUNDED_STATUS,
  name: '击落',
  summary: '被按回地面：视为地面单位，期间无法升空',
  polarity: 'debuff',
  tier: 2,
  from: 'cultivation',
  /* 和定身/减速一类但更重：排在定身之后、减速之前 */
  order: 280,
});

/** 这个单位现在是不是被击落着（读核心同一个状态键） */
export function isGroundedStatus(u: Unit): boolean {
  return (u.status?.[GROUNDED_STATUS] ?? 0) > 0;
}

// ── 族 6 的法术加成 ────────────────────────────────
//
// 2026-12-04 之前这里有一条 `spell-buff`「术法加持」，只用来数回合，
// 数值放 `Unit.custom.spellBuff`。那段已删：现在**每门法术一条自己的状态**
// （见文件下半部分），加成用 `StatusDef` 的通用钩子表达，或者由修真包
// 自己的钩子读 `statusData`。
//
// 为什么删干净而不是留着当兜底：兜底会给后来人一条"不用登记也能跑"的路，
// 走通了就会出现第二套加成来源，然后越加越多。报错一次改五秒，
// 乱象蔓延要查一天。

/**
 * 给单位挂一个"持续 `turns` 个自己的回合"的状态（核心已有的状态也用它，例如熔甲）。
 *
 * `+ 1` 只该写在这一处。把 `turns` 直接交给 `c.api.putStatus` 会少一回合——
 * 状态在回合切换时先 tick 再减 1，存 1 等于没有。这个坑踩过一次
 * （麻痹第一版就是这么写成 1 的），所以统一收进这个函数。
 */
export function timedStatusFor(
  put: (u: Unit, key: string, turns: number) => boolean,
  u: Unit,
  key: string,
  turns: number,
): void {
  if (turns <= 0) return;
  put(u, key, turns + 1);
}

// ── 从核心搬来的两条 ────────────────────────────────
//
// 2026-12-04 从 `rules.ts` 的 `CORE_STATUS_DEFS` 搬过来。搬的理由：
// **核心没有任何单位会施加它们**，实际上只有修真包的法宝在用。
// 留在核心里等于"关掉修真之后，这两条状态还挂在那儿却没人贴得上"。
//
// 唯一还在核心用的是 `slow`（8 代装甲的电磁脉冲炮/缓速弹），它留在核心。

/**
 * 迟缓：移动力**减半**，不是定身。
 *
 * 和 slow 并存：一个是"按比例砍"，一个是"减一格"。两个都挂上时先减 1
 * 再减半还是反过来，结果会差 1 点，所以顺序靠 `order` 钉死
 * （slow 300 → chill 400）。
 *
 * 保底 1 是设计意图：1 移的单位被减速后仍能走一格，不然它就变成
 * "站着不能动"，那和定身没区别，而这条 debuff 想表达的是"追不上"。
 */
registerStatus({
  id: 'chill',
  name: '迟缓',
  summary: '移动力减半（至少留 1 格）',
  polarity: 'debuff',
  tier: 2,
  from: 'cultivation',
  order: 400,
  modifyMove: (_s, _u, val, move) => (val > 0 ? Math.max(1, Math.floor(move * 0.5)) : move),
});

/**
 * 熔甲：护甲**减半**。
 *
 * 取的是"当前护甲"（含光环、地形、已有加成），不是兵种白值——
 * 玩家的直觉是"打上去甲少了一半"，而不是"基础甲少了一半"。
 * 和「诅咒」（固定 −2）不同，那个对高甲单位几乎无效。
 */
registerStatus({
  id: 'sunder',
  name: '熔甲',
  summary: '护甲减半',
  polarity: 'debuff',
  tier: 2,
  from: 'cultivation',
  order: 600,
  modifyArmor: (_s, _u, val, armor) => (val > 0 ? Math.floor(armor / 2) : armor),
});

/* ==========================================================================
 * 每条法术自己的状态（2026-12-04 状态并表 第 6 步后半）
 *
 * ── 为什么先前只有一条 `spell-buff` ──────────────────────────────
 *
 * 那时状态系统的 `modifyAtk` 引擎没接，法术加成只能全塞进 `custom.spellBuff`
 * 由修真包自己的钩子读。于是"是哪门法术"这个信息丢了——面板只能显示
 * 「术法加持 2 回合」，玩家不知道是体术还是灵目术。
 *
 * ── 现在的做法 ────────────────────────────────────────────────
 *
 * 每门法术一条状态，**加成用 `StatusDef` 的通用钩子直接表达**：
 *
 *   灵目术   → modifyVision + modifyRange
 *   天魔解体 → modifyMove + modifyAttacks + modifySplash
 *   天外飞仙 → modifyMove
 *   ...
 *
 * 表达不了的（倍率 ×3、依赖场况的加成）才退回 `statusData`，
 * 由修真包自己的 `CULTIVATION_HOOKS` 去读——**核心不知道这些词**。
 *
 * ⚠️ 红线：这里注册的状态全部是关键信息 `from: 'cultivation'`，
 *    核心只提供 `StatusDef` 的通用钩子，不认识任何一门法术。
 * ======================================================================== */

/** 每条法术状态的统计数据存在这里（键是法术状态 id） */
function spellStateData(u: Unit, id: string): Record<string, number> | undefined {
  return u.statusData?.[id] as Record<string, number> | undefined;
}

/**
 * 给单位挂一条法术状态，顺便存统计数据。
 *
 * ── 2026-12-04（T3 第 3 步）：改成走核心的统一入口 ──────────────────
 *
 * 以前这里是自己 `u.status[id] = Math.max(...)` —— **绕开了核心那一道门**。
 * 后果和"扩展走 `c.api.putStatus` 不判等级免疫"是同一个，只是更隐蔽：
 * 连"诸邪辟易挡负面"都不判。所以玩家能看到的最直白的现象是
 * **身上挂着诸邪辟易的修士，照样能被法术贴上定身、麻痹**。
 *
 * 现在转给 `putStatusOn`，三件事一次判完：注册校验、挡负面、兵种等级免疫。
 * 这就是为什么函数要多一个 `s`。
 *
 * ⚠️ **`s` 必须真的传**。参数是前置加进去的，旧的 4 参调用（`(u, id, rounds, data)`）
 * 在结构类型上不会被 tsc 拦住——`u` 会落进 `s`、`id` 落进 `u`，状态就贴到了
 * 一个根本不存在的单位上，而且不报错。所以这里也跟 `abilityApi.putStatus`
 * 一样做一次运行时校验：`u` 不是对象就当场抛错。
 *
 * 返回值不对外：调用方（法术实现、钩子）从来不关心"贴没贴上"，
 * 它们只关心"这一拍发生了什么"，战报由它们自己写。
 */
export function applySpellState(
  s: GameState,
  u: Unit,
  id: string,
  rounds: number,
  data?: Record<string, number>,
): void {
  if (typeof u !== 'object' || u === null || typeof (u as Unit).type !== 'string') {
    throw new Error(
      `applySpellState 调用方式不对：签名是 (state, unit, id, rounds, data?)，`
      + `第 2 个参数收到的不是单位。旧的四参写法 (unit, id, rounds, data) 会整体错位。`,
    );
  }
  if (rounds <= 0) return;
  /*
   * 挡负面 / 等级免疫都在 `putStatusOn` 里。**被挡住就不写数据**：
   * 数据是"这条状态的具体数值"，状态本身没挂上，留着数据只会在存档里堆垃圾，
   * 而且 `spellStateData()` 每次读之前都要先问 `hasSpellState`，写了也读不到。
   */
  if (!putStatusViaCore(s, u, id, rounds)) return;
  if (data) u.statusData = { ...(u.statusData ?? {}), [id]: data };
}

/**
 * 修真包拿到的"带 `GameState` 的贴状态函数"。
 *
 * ── 为什么要绕这一圈（2026-12-04 T3 第 3 步）──────────────────────
 *
 * 本文件**不许 import `rules.ts`**（会把 `rules → 扩展 → rules` 绕成运行时环，
 * 见文件顶部那条红线）。所以拿不到核心的 `putStatusOn`。
 *
 * 核心那边开了一个注入器：`rules.ts` 加载时把 `putStatusOn` 塞进一个变量，
 * 这里再从 `statuses.ts` 把它取出来。**取不到就抛错**——不做
 * "没有实现就自己直写 `u.status`"的兜底：那正是这次要修的病。
 *
 * 为什么挂在 `statuses.ts` 而不是这个文件：`statuses.ts` 是扩展和核心
 * 都合法 import 的那一层，注入点放在这里，两边都不用互相 import。
 */
function putStatusViaCore(s: GameState, u: Unit, id: string, rounds: number): boolean {
  return putStatusFromExtension(s, u, id, rounds);
}

/** 这个法术状态是不是还挂着（读附属数据前一律先问它） */
export function hasSpellState(u: Unit, id: string): boolean {
  return ((u.status?.[id] ?? 0) as number) > 0;
}

// ── 灵目术：视野 +2、射程 +1 ────────────────────────
export const LING_MU_STATUS = 'spell-ling-mu';

registerStatus({
  id: LING_MU_STATUS,
  name: '灵目术',
  summary: '视野与射程提高',
  polarity: 'buff',
  tier: 1,
  from: 'cultivation',
  order: 741,
  detail: (_val, data) => {
    const d = data as Record<string, number> | undefined;
    const parts: string[] = [];
    if (d?.vision) parts.push(`视野 +${d.vision}`);
    if (d?.range) parts.push(`射程 +${d.range}`);
    return parts.length ? parts.join('、') : '视野与射程提高';
  },
  modifyVision: (_s, u, _v, vision) => vision + (spellStateData(u, LING_MU_STATUS)?.vision ?? 0),
  modifyRange: (_s, u, _v, range) => range + (spellStateData(u, LING_MU_STATUS)?.range ?? 0),
});

// ── 体术：攻击伤害 ×N ──────────────────────────────
export const TI_SHU_STATUS = 'spell-ti-shu';

registerStatus({
  id: TI_SHU_STATUS,
  name: '体术',
  summary: '攻击伤害成倍提高',
  polarity: 'buff',
  tier: 1,
  from: 'cultivation',
  order: 742,
  detail: (_val, data) => {
    const mul = (data as Record<string, number> | undefined)?.atkMul;
    return mul ? `攻击伤害 ×${mul}` : '攻击伤害成倍提高';
  },
  /*
   * 倍率**不走 `modifyAtk`**：那个是加减法（返回的是攻击力，不是伤害）。
   * 体术 ×3 说的是"打出来的伤害"，写进面板攻击力会让玩家按 ×3 去算
   * 攻城和反击，而那两条走的是别的钩子。
   * 所以这里不提供钩子，交给修真包的 `damage` 钩子读 `statusData`。
   */
});

// ── 天魔解体大法：移动 +2、攻击次数 +1、溅射 +1 ─────
export const TIAN_MO_STATUS = 'spell-tian-mo';

registerStatus({
  id: TIAN_MO_STATUS,
  name: '天魔解体大法',
  summary: '移动、攻击次数、溅射半径都提高（代价已付）',
  polarity: 'buff',
  tier: 2,
  from: 'cultivation',
  order: 743,
  detail: (_val, data) => {
    const d = data as Record<string, number> | undefined;
    if (!d) return '移动、攻击次数、溅射半径都提高';
    const parts: string[] = [];
    if (d.move) parts.push(`移动 +${d.move}`);
    if (d.attacks) parts.push(`攻击次数 +${d.attacks}`);
    if (d.splash) parts.push(`溅射 +${d.splash}`);
    return parts.join('、') || '移动、攻击次数、溅射半径都提高';
  },
  modifyMove: (_s, u, _v, move) => move + (spellStateData(u, TIAN_MO_STATUS)?.move ?? 0),
  modifyAttacks: (_s, u, _v, attacks) => attacks + (spellStateData(u, TIAN_MO_STATUS)?.attacks ?? 0),
  modifySplash: (_s, u, _v, splash) => splash + (spellStateData(u, TIAN_MO_STATUS)?.splash ?? 0),
});

// ── 御风术：伤害额外加上本回合移动格数 ──────────────
export const YU_FENG_STATUS = 'spell-yu-feng';

registerStatus({
  id: YU_FENG_STATUS,
  name: '御风术',
  summary: '攻击伤害额外加上本回合移动的格数',
  polarity: 'buff',
  tier: 1,
  from: 'cultivation',
  order: 744,
  /* 依赖"本回合走了几格"，这只有伤害结算那一拍才知道，交给修真包的 damage 钩子 */
});

// ── 诸邪辟易：免疫减益 ─────────────────────────────
export const ZHU_XIE_STATUS = 'spell-zhu-xie';

registerStatus({
  id: ZHU_XIE_STATUS,
  name: '诸邪辟易',
  summary: '免疫减益状态（身上有它的时候，新的负面状态贴不上来）',
  polarity: 'buff',
  tier: 2,
  from: 'cultivation',
  order: 745,
  /*
   * 2026-12-04 第 11 步：从"修真包三个函数各自判断"改成核心的一个字段。
   *
   * 以前它只在 `stunFor` / `rootFor` / `timedStatusFor` 三处生效——
   * 也就是只挡得住**法术给的**麻痹、定身、熔甲。中毒、灼烧、减速、诅咒
   * 走核心的 `putStatusOn`，一条都挡不住，而说明上写着"免疫减益"。
   *
   * 现在 `putStatusOn` 会问"身上有没有状态声明挡负面"，全自动。
   */
  blocksDebuffs: true,
});

// ── 万族之劫：攻击力按麾下兵种种类数加成 ────────────
export const WAN_ZU_STATUS = 'spell-wan-zu';

registerStatus({
  id: WAN_ZU_STATUS,
  name: '万族之劫',
  summary: '攻击力随麾下兵种种类数提高',
  polarity: 'buff',
  tier: 2,
  from: 'cultivation',
  order: 746,
  /* 要扫全场，交给修真包的 damage 钩子 */
});

// ── 破碎虚空：射程拉满、攻击次数翻倍 ────────────────
export const PO_SUI_STATUS = 'spell-po-sui';

registerStatus({
  id: PO_SUI_STATUS,
  name: '破碎虚空',
  summary: '射程拉满，攻击次数翻倍',
  polarity: 'buff',
  tier: 3,
  from: 'cultivation',
  order: 747,
  modifyRange: (_s, u, _v, range) => Math.max(range, spellStateData(u, PO_SUI_STATUS)?.range ?? range),
  /**
   * 攻击次数这里是**乘法**，所以不能在 `modifyAttacks` 里做（那是加）。
   * 交给修真包的 `modifyAttacks` 扩展钩子——它在那里既能加也能乘，
   * 核心的 `StatusDef.modifyAttacks` 保持"只做加减"这一条简单约定。
   */
});

// ── 天外飞仙：这一回合可一步千里 ───────────────────
export const TIAN_WAI_STATUS = 'spell-tian-wai';

registerStatus({
  id: TIAN_WAI_STATUS,
  name: '天外飞仙',
  summary: '这一回合可以一步千里',
  polarity: 'buff',
  tier: 2,
  from: 'cultivation',
  order: 748,
  detail: (_val, data) => {
    const mv = (data as Record<string, number> | undefined)?.move;
    return mv ? `移动力变成 ${mv}（可以一步千里）` : '这一回合可以一步千里';
  },
  modifyMove: (_s, u, _v, move) => Math.max(move, spellStateData(u, TIAN_WAI_STATUS)?.move ?? move),
});

// ── 天下皆白：别人的伤害随回合数暴涨 ────────────────
/*
 * 不在这里注册：它的效果是"别人的伤害变高"，挂在**施法者身上**、
 * 但要影响的是全场判定，状态本身只当"术还在"的记号。
 * 现有实现（`WHITE_STATUS`）已经是独立状态，处理方式一致，无需再动。
 */

/**
 * 法术 id → 它那条状态的 id。
 *
 * 记在这里而不是让施放函数自己 if/else：加一门法术时只需要在这个表里
 * 加一行 + 在上面注册一条状态，施放入口一行都不用改。
 *
 * 表里没有的法术走老路（`spell-buff`），保证不会静默失效。
 */
export const SPELL_STATE_BY_SPELL: Record<string, string> = {
  'ling-mu-shu': LING_MU_STATUS,
  'ti-shu': TI_SHU_STATUS,
  'tian-mo-jie-ti': TIAN_MO_STATUS,
  'yu-feng-shu': YU_FENG_STATUS,
};

/**
 * 某一门法术状态挂在身上时，它的附属数值是什么。
 *
 * 修真包的钩子（伤害倍率、攻击次数、视野……）统一用它取数。
 *
 * `spellBuffsOf()` 那个老的单槽函数**已经不存在了**（随 `custom.spellBuff`
 * 一起删的，2026-12-04 状态并表）。别按旧名字去找它。
 */
export function spellStateOf(u: Unit, id: string): Record<string, number> | undefined {
  if (!hasSpellState(u, id)) return undefined;
  return spellStateData(u, id);
}

/*
 * `ignoresDebuffOf()` 已删（2026-12-04 第 11 步）。
 *
 * 它原来是修真包自己判断"诸邪辟易还在不在"。现在这件事由核心的
 * `StatusDef.blocksDebuffs` + `putStatusOn` 一处完成——
 * 修真包不需要、也不该再自己判断一遍。
 */
