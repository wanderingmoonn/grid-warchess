/**
 * **标准兵种表**（战力评级专用，2026-12-10 立）。
 *
 * ── 它是干什么的 ────────────────────────────────────────────
 *
 * 回答一个问题：**一个兵有多强？**
 *
 * 之前每一代都在用真实兵种互打来标定战力（v4 的 `probe-strength`：19 个兵 171 对）。
 * 但真实兵种**不干净**——它们带破甲、溅射、飞行、光环……测出来的差异
 * 分不清是"属性"造成的还是"能力"造成的。
 *
 * 所以这里配一批**只有 8 个基础属性、能力全空**的标准兵种，专门用来量"属性→战力"。
 *
 * ⚠️ **这个文件不进 `src/core/`，也不被任何真实对局读取。**
 * 它只被测试脚本读，所以它的存在不影响玩家、不进存档。
 *
 * ── 为什么是 4 维、不是 8 个属性各自一维 ──────────────────
 *
 * 8 个属性里有两对**必然耦合**，分开算就是重复计：
 *
 *   · 生命 × 护甲   → 都只影响"能活多久"
 *   · 攻击 × 攻击次数 → 都只影响"一轮打多少"
 *
 * 剩下的才是独立维度。所以 8 个属性归成 4 维：
 *
 * | 维度 | 由什么合成 | 档数 | 它回答什么 |
 * |---|---|---|---|
 * | 耐久 `dur` | 生命 + 护甲 | 3 | 能扛多久 |
 * | 输出 `out` | 攻击 + 攻击次数（各段分别扣甲） | 3 | 打人多疼 |
 * | 射程 `range` | 射程 | 3 | 1v1 是先手开关；**多对多时是"能被几个人集火"的上限** |
 * | 机动 `move` | 移动力 | 2 | 能不能挑在什么条件下开打 |
 *
 * 视野和溅射**不进单兵维度**：
 *   · 视野是**队级**的（一个兵看得远不算本事，全队知道才行）；
 *   · 溅射是**人多时才生效**的修饰（打单个目标时等于 0）。
 *
 * ── 档位的值从哪来（全部对标本体 1~5 代真实兵种，没有一个圆整数）──
 *
 * | 维度 | 低 | 中 | 高 | 对标 |
 * |---|---|---|---|---|
 * | 耐久 | 22 血 1 甲 | 36 血 3 甲 | 102 血 13 甲 | 弓手 → 火枪兵 → 坦克 |
 * | 输出 | 13×1 | 25×1 | **20×4** | 民兵 → 火枪兵 → 重机枪（**多段代表**） |
 * | 射程 | 1 | 3 | **7** | 近战 → 弓/弩 → 炮兵（本体最高） |
 * | 机动 | 2 | — | **5** | 步兵 → 装甲车（本体最高） |
 *
 * 「重输出」特意选**低攻多段（20×4）**而不是坦克的高攻单段（65×1）：
 * 单段高攻已经由「中输出 25×1」在测了，多一个"段数"维度才测得出
 * "同一个 80 伤害，一段打和四段打，对厚甲差 4 倍减免"这件事。
 *
 * ── 组合数是 3×3×3×2 = 54 ────────────────────────────────
 *
 * ⚠️ **要接受一件事**：本体兵种里这 4 维是相关的（炮兵射程 7 但移动 2，
 * 装甲车移动 5 但射程 4），所以 54 个组合里**大部分是本体不存在的兵**
 * （比如"厚甲 + 远火 + 快移"）。**这正是标准兵种该干的**——它测的是
 * "如果存在这种兵，会强多少"。其中有些会算出极端值（薄甲远火快移 = 风筝怪），
 * **那是真的，不是 bug**，它就是我们想知道的"射程和机动的天花板"。
 *
 * ── id 就是坐标 ────────────────────────────────────────────
 *
 * `std-<dur>-<out>-r<射程>-m<机动>`，例如 `std-hi-lo-r7-m5` = 厚甲·轻输出·射程 7·移动 5。
 * 出结果时不用再查表就知道它是哪一维在起作用——**这是硬要求**，
 * 否则结果表里写"兵 17"，过两天就没人知道它是什么了。
 */

/** 一维的档位名 */
export type DurTier = 'lo' | 'md' | 'hi';
export type OutTier = 'lo' | 'md' | 'hi';

/** 一个标准兵种（只有 8 个基础属性里有意义的那些，能力全空） */
export interface StdUnit {
  /** `std-<dur>-<out>-r<range>-m<move>` */
  id: string;
  /** 耐久档：薄 / 中 / 厚 */
  dur: DurTier;
  /** 输出档：轻 / 中 / 重（重 = 多段） */
  out: OutTier;
  /** 射程档：1 / 3 / 7 */
  range: 1 | 3 | 7;
  /** 机动档：2 / 5 */
  move: 2 | 5;
  /** 生命（来自 `dur` 档） */
  hp: number;
  /** 护甲（来自 `dur` 档） */
  armor: number;
  /** 单次攻击（来自 `out` 档） */
  atk: number;
  /** 一回合几次攻击（「重」= 4 段） */
  burst: number;
}

/** 耐久档 → 生命/护甲 */
export const DUR_SPEC: Record<DurTier, { hp: number; armor: number; note: string }> = {
  lo: { hp: 22, armor: 1, note: '薄甲·对标弓手 archer(22血1甲)' },
  md: { hp: 36, armor: 3, note: '中甲·对标火枪兵 musketeer(36血3甲)' },
  hi: { hp: 102, armor: 13, note: '厚甲·对标坦克 tank(102血13甲)' },
};

/** 输出档 → 攻击/次数 */
export const OUT_SPEC: Record<OutTier, { atk: number; burst: number; note: string }> = {
  lo: { atk: 13, burst: 1, note: '轻输出·对标民兵 militia(13×1)' },
  md: { atk: 25, burst: 1, note: '中输出·对标火枪兵 musketeer(25×1)' },
  hi: { atk: 20, burst: 4, note: '重输出·对标重机枪 hmg(20×4，多段代表)' },
};

/** 射程档 */
export const RANGE_TIERS: ReadonlyArray<1 | 3 | 7> = [1, 3, 7];
/** 机动档 */
export const MOVE_TIERS: ReadonlyArray<2 | 5> = [2, 5];

/**
 * **54 个标准兵种**（3 耐久 × 3 输出 × 3 射程 × 2 机动）。
 *
 * 顺序固定：先耐久、再输出、再射程、再机动——按 `std-units.ts` 的生成循环展开，
 * 这样"同一输出档里相邻两个只差机动/射程"，扫一眼就知道哪一维动过。
 */
export const STD_UNITS: ReadonlyArray<StdUnit> = [
  { id: 'std-lo-lo-r1-m2', dur: 'lo', out: 'lo', range: 1, move: 2, hp: 22, armor: 1, atk: 13, burst: 1 },
  { id: 'std-lo-lo-r1-m5', dur: 'lo', out: 'lo', range: 1, move: 5, hp: 22, armor: 1, atk: 13, burst: 1 },
  { id: 'std-lo-lo-r3-m2', dur: 'lo', out: 'lo', range: 3, move: 2, hp: 22, armor: 1, atk: 13, burst: 1 },
  { id: 'std-lo-lo-r3-m5', dur: 'lo', out: 'lo', range: 3, move: 5, hp: 22, armor: 1, atk: 13, burst: 1 },
  { id: 'std-lo-lo-r7-m2', dur: 'lo', out: 'lo', range: 7, move: 2, hp: 22, armor: 1, atk: 13, burst: 1 },
  { id: 'std-lo-lo-r7-m5', dur: 'lo', out: 'lo', range: 7, move: 5, hp: 22, armor: 1, atk: 13, burst: 1 },
  { id: 'std-lo-md-r1-m2', dur: 'lo', out: 'md', range: 1, move: 2, hp: 22, armor: 1, atk: 25, burst: 1 },
  { id: 'std-lo-md-r1-m5', dur: 'lo', out: 'md', range: 1, move: 5, hp: 22, armor: 1, atk: 25, burst: 1 },
  { id: 'std-lo-md-r3-m2', dur: 'lo', out: 'md', range: 3, move: 2, hp: 22, armor: 1, atk: 25, burst: 1 },
  { id: 'std-lo-md-r3-m5', dur: 'lo', out: 'md', range: 3, move: 5, hp: 22, armor: 1, atk: 25, burst: 1 },
  { id: 'std-lo-md-r7-m2', dur: 'lo', out: 'md', range: 7, move: 2, hp: 22, armor: 1, atk: 25, burst: 1 },
  { id: 'std-lo-md-r7-m5', dur: 'lo', out: 'md', range: 7, move: 5, hp: 22, armor: 1, atk: 25, burst: 1 },
  { id: 'std-lo-hi-r1-m2', dur: 'lo', out: 'hi', range: 1, move: 2, hp: 22, armor: 1, atk: 20, burst: 4 },
  { id: 'std-lo-hi-r1-m5', dur: 'lo', out: 'hi', range: 1, move: 5, hp: 22, armor: 1, atk: 20, burst: 4 },
  { id: 'std-lo-hi-r3-m2', dur: 'lo', out: 'hi', range: 3, move: 2, hp: 22, armor: 1, atk: 20, burst: 4 },
  { id: 'std-lo-hi-r3-m5', dur: 'lo', out: 'hi', range: 3, move: 5, hp: 22, armor: 1, atk: 20, burst: 4 },
  { id: 'std-lo-hi-r7-m2', dur: 'lo', out: 'hi', range: 7, move: 2, hp: 22, armor: 1, atk: 20, burst: 4 },
  { id: 'std-lo-hi-r7-m5', dur: 'lo', out: 'hi', range: 7, move: 5, hp: 22, armor: 1, atk: 20, burst: 4 },
  { id: 'std-md-lo-r1-m2', dur: 'md', out: 'lo', range: 1, move: 2, hp: 36, armor: 3, atk: 13, burst: 1 },
  { id: 'std-md-lo-r1-m5', dur: 'md', out: 'lo', range: 1, move: 5, hp: 36, armor: 3, atk: 13, burst: 1 },
  { id: 'std-md-lo-r3-m2', dur: 'md', out: 'lo', range: 3, move: 2, hp: 36, armor: 3, atk: 13, burst: 1 },
  { id: 'std-md-lo-r3-m5', dur: 'md', out: 'lo', range: 3, move: 5, hp: 36, armor: 3, atk: 13, burst: 1 },
  { id: 'std-md-lo-r7-m2', dur: 'md', out: 'lo', range: 7, move: 2, hp: 36, armor: 3, atk: 13, burst: 1 },
  { id: 'std-md-lo-r7-m5', dur: 'md', out: 'lo', range: 7, move: 5, hp: 36, armor: 3, atk: 13, burst: 1 },
  { id: 'std-md-md-r1-m2', dur: 'md', out: 'md', range: 1, move: 2, hp: 36, armor: 3, atk: 25, burst: 1 },
  { id: 'std-md-md-r1-m5', dur: 'md', out: 'md', range: 1, move: 5, hp: 36, armor: 3, atk: 25, burst: 1 },
  { id: 'std-md-md-r3-m2', dur: 'md', out: 'md', range: 3, move: 2, hp: 36, armor: 3, atk: 25, burst: 1 },
  { id: 'std-md-md-r3-m5', dur: 'md', out: 'md', range: 3, move: 5, hp: 36, armor: 3, atk: 25, burst: 1 },
  { id: 'std-md-md-r7-m2', dur: 'md', out: 'md', range: 7, move: 2, hp: 36, armor: 3, atk: 25, burst: 1 },
  { id: 'std-md-md-r7-m5', dur: 'md', out: 'md', range: 7, move: 5, hp: 36, armor: 3, atk: 25, burst: 1 },
  { id: 'std-md-hi-r1-m2', dur: 'md', out: 'hi', range: 1, move: 2, hp: 36, armor: 3, atk: 20, burst: 4 },
  { id: 'std-md-hi-r1-m5', dur: 'md', out: 'hi', range: 1, move: 5, hp: 36, armor: 3, atk: 20, burst: 4 },
  { id: 'std-md-hi-r3-m2', dur: 'md', out: 'hi', range: 3, move: 2, hp: 36, armor: 3, atk: 20, burst: 4 },
  { id: 'std-md-hi-r3-m5', dur: 'md', out: 'hi', range: 3, move: 5, hp: 36, armor: 3, atk: 20, burst: 4 },
  { id: 'std-md-hi-r7-m2', dur: 'md', out: 'hi', range: 7, move: 2, hp: 36, armor: 3, atk: 20, burst: 4 },
  { id: 'std-md-hi-r7-m5', dur: 'md', out: 'hi', range: 7, move: 5, hp: 36, armor: 3, atk: 20, burst: 4 },
  { id: 'std-hi-lo-r1-m2', dur: 'hi', out: 'lo', range: 1, move: 2, hp: 102, armor: 13, atk: 13, burst: 1 },
  { id: 'std-hi-lo-r1-m5', dur: 'hi', out: 'lo', range: 1, move: 5, hp: 102, armor: 13, atk: 13, burst: 1 },
  { id: 'std-hi-lo-r3-m2', dur: 'hi', out: 'lo', range: 3, move: 2, hp: 102, armor: 13, atk: 13, burst: 1 },
  { id: 'std-hi-lo-r3-m5', dur: 'hi', out: 'lo', range: 3, move: 5, hp: 102, armor: 13, atk: 13, burst: 1 },
  { id: 'std-hi-lo-r7-m2', dur: 'hi', out: 'lo', range: 7, move: 2, hp: 102, armor: 13, atk: 13, burst: 1 },
  { id: 'std-hi-lo-r7-m5', dur: 'hi', out: 'lo', range: 7, move: 5, hp: 102, armor: 13, atk: 13, burst: 1 },
  { id: 'std-hi-md-r1-m2', dur: 'hi', out: 'md', range: 1, move: 2, hp: 102, armor: 13, atk: 25, burst: 1 },
  { id: 'std-hi-md-r1-m5', dur: 'hi', out: 'md', range: 1, move: 5, hp: 102, armor: 13, atk: 25, burst: 1 },
  { id: 'std-hi-md-r3-m2', dur: 'hi', out: 'md', range: 3, move: 2, hp: 102, armor: 13, atk: 25, burst: 1 },
  { id: 'std-hi-md-r3-m5', dur: 'hi', out: 'md', range: 3, move: 5, hp: 102, armor: 13, atk: 25, burst: 1 },
  { id: 'std-hi-md-r7-m2', dur: 'hi', out: 'md', range: 7, move: 2, hp: 102, armor: 13, atk: 25, burst: 1 },
  { id: 'std-hi-md-r7-m5', dur: 'hi', out: 'md', range: 7, move: 5, hp: 102, armor: 13, atk: 25, burst: 1 },
  { id: 'std-hi-hi-r1-m2', dur: 'hi', out: 'hi', range: 1, move: 2, hp: 102, armor: 13, atk: 20, burst: 4 },
  { id: 'std-hi-hi-r1-m5', dur: 'hi', out: 'hi', range: 1, move: 5, hp: 102, armor: 13, atk: 20, burst: 4 },
  { id: 'std-hi-hi-r3-m2', dur: 'hi', out: 'hi', range: 3, move: 2, hp: 102, armor: 13, atk: 20, burst: 4 },
  { id: 'std-hi-hi-r3-m5', dur: 'hi', out: 'hi', range: 3, move: 5, hp: 102, armor: 13, atk: 20, burst: 4 },
  { id: 'std-hi-hi-r7-m2', dur: 'hi', out: 'hi', range: 7, move: 2, hp: 102, armor: 13, atk: 20, burst: 4 },
  { id: 'std-hi-hi-r7-m5', dur: 'hi', out: 'hi', range: 7, move: 5, hp: 102, armor: 13, atk: 20, burst: 4 },
];

/** 按 id 取一个标准兵种 */
export function stdUnit(id: string): StdUnit {
  const u = STD_UNITS.find((x) => x.id === id);
  if (!u) throw new Error(`没有这个标准兵种：${id}`);
  return u;
}

/**
 * **贴脸套**要用的 9 个兵：只动耐久 × 输出，射程和机动锁死（射程 1、机动 2）。
 *
 * 为什么锁射程 1：贴脸时双方距离就是 1 格，射程 1 也够得着，
 * 这样"射程"这一维对结果**完全没有影响**，测出来的差异只能来自耐久和输出。
 */
export const FACE_UNITS: ReadonlyArray<StdUnit> = STD_UNITS.filter(
  (u) => u.range === 1 && u.move === 2,
);

/**
 * **有距离套**要用的 6 个兵：耐久和输出锁在中档，只动射程 × 机动。
 *
 * 为什么锁中档：中档是本体最常见的值（火枪兵就是中耐久 + 中输出），
 * 用它当"底盘"，射程和机动的效果不会跟极端值搅在一起。
 */
export const RANGED_UNITS: ReadonlyArray<StdUnit> = STD_UNITS.filter(
  (u) => u.dur === 'md' && u.out === 'md',
);
