/**
 * **标准兵种表**（战力评级专用，2026-12-10 立，20:21 用户重定为 4 维）。
 *
 * ── 它是干什么的 ────────────────────────────────────────────
 *
 * 回答一个问题：**一个兵有多强？**
 *
 * 之前每一代都在用真实兵种互打来标定战力（v4 的 `probe-strength`：19 个兵 171 对）。
 * 但真实兵种**不干净**——它们带破甲、溅射、飞行、光环……测出来的差异
 * 分不清是"属性"造成的还是"能力"造成的。
 *
 * 所以这里配一批**只有基础属性、能力全空**的标准兵种，专门用来量"属性→战力"。
 *
 * ⚠️ **这个文件不进 `src/core/`，也不被任何真实对局读取。**
 * 它只被测试脚本读，所以它的存在不影响玩家、不进存档。
 *
 * ── 4 维（2026-12-10 20:21 用户重定）──────────────────────
 *
 * | 维度 | 是什么 | 3 档 |
 * |---|---|---|
 * | **生命 `hp`** | 血量 | 薄 / 中 / 厚 |
 * | **护甲 `armor`** | 每段减免 | 薄 / 中 / 厚 |
 * | **攻击 `atk`** | 单段伤害 | 轻 / 中 / 重 |
 * | **次数 `burst`** | 一回合几下 | 1 / 2 / 4 |
 *
 * ── 为什么这四个各自独立，不许像上一版那样两两合并 ───────────
 *
 * 上一版把「生命 × 护甲」合成"耐久"、「攻击 × 次数」合成"输出"。
 * 那等于**提前把两对属性绑死**，于是：
 *
 *   · 看不出"血多甲薄"和"血少甲厚"的区别；
 *   · 更看不出**"同样总伤、单段粗 vs 段数多"的区别**——
 *     25×4（总伤 100）打 10 甲只剩 `4×(25−10)=60`，
 *     100×1 打 10 甲还有 `100−10=90`。**这 30 点差是护甲和多段的交互，不是总伤能表达的。**
 *
 * 这正是用户 2026-12-10 指出的："护甲一高，低伤害的多段攻击就容易败，
 * 这不是仅靠血量乘护甲能计算出来的东西。"
 *
 * ── 射程和机动不在这一版 ────────────────────────────────────
 *
 * 用户 2026-12-10 20:21："射程与机动的事情先不考虑，我觉得这 2 个数字
 * **应该在战力场里面才会用上**，贴脸部分就不管了。"
 *
 * 所以这里的兵**射程一律 1、移动力一律 2**（不参与比较）。
 * 射程/机动的价值要靠"战力场"（空间分布）去量，不是这里。
 *
 * ── 档位的值从哪来（全部对标本体 1~5 代真实兵种）────────────
 *
 * | 维度 | 薄/轻 | 中 | 厚/重 | 对标 |
 * |---|---|---|---|---|
 * | 生命 | 22 | 40 | 102 | 弓手 → 骑士 → 坦克 |
 * | 护甲 | 1 | 3 | 13 | 弓手/长枪 → 火枪 → 坦克 |
 * | 攻击 | 13 | 25 | 65 | 民兵 → 火枪 → 坦克 |
 * | 次数 | 1 | 2 | 4 | 单段 → 装甲车 → 重机枪 |
 *
 * **护甲低档取 1 不取 0**（用户 2026-12-10 定）：本体没有 0 甲的战斗兵，
 * 取 0 是虚构值。名字叫"薄甲"而不是"无甲"。
 *
 * ── 组合数是 3×3×3×3 = 81 ─────────────────────────────────
 *
 * ⚠️ **要接受一件事**：这 4 维在真实兵种里是相关的（坦克又厚又硬又疼，
 * 民兵又薄又轻），所以 81 个组合里**大部分是本体不存在的兵**
 * （比如"厚血 + 薄甲 + 重攻 + 1 次"）。**这正是标准兵种该干的**——
 * 它测的是"如果存在这种兵，会强多少"，用来分离各维的独立效应。
 *
 * ── id 就是坐标 ────────────────────────────────────────────
 *
 * `std-hp<生命>-ar<护甲>-at<攻击>-b<次数>`，例如 `std-hp102-ar1-at65-b1`
 * = 102 血 · 1 甲 · 65 攻 · 1 次。
 * 出结果时不用再查表就知道它是哪一维在起作用——**这是硬要求**。
 */

/** 一维的档位名 */
export type Tier = 'lo' | 'md' | 'hi';

/** 一个标准兵种（只有基础属性，能力全空，射程 1、移 2） */
export interface StdUnit {
  /** `std-hp<hp>-ar<armor>-at<atk>-b<burst>` */
  id: string;
  /** 生命档 */
  hpT: Tier;
  /** 护甲档 */
  arT: Tier;
  /** 攻击档 */
  atT: Tier;
  /** 次数档 */
  bT: Tier;
  /** 生命 */
  hp: number;
  /** 护甲 */
  armor: number;
  /** 单段攻击 */
  atk: number;
  /** 一回合几次攻击 */
  burst: number;
}

/** 生命档 → 血量 */
export const HP_SPEC: Record<Tier, { hp: number; note: string }> = {
  lo: { hp: 22, note: '薄血·对标弓手 archer(22)' },
  md: { hp: 40, note: '中血·对标骑士 knight(40)' },
  hi: { hp: 102, note: '厚血·对标坦克 tank(102)' },
};

/** 护甲档 → 护甲 */
export const AR_SPEC: Record<Tier, { armor: number; note: string }> = {
  lo: { armor: 1, note: '薄甲·对标弓手/长枪(1)' },
  md: { armor: 3, note: '中甲·对标火枪兵 musketeer(3)' },
  hi: { armor: 13, note: '厚甲·对标坦克 tank(13)' },
};

/** 攻击档 → 单段伤害 */
export const AT_SPEC: Record<Tier, { atk: number; note: string }> = {
  lo: { atk: 13, note: '轻攻·对标民兵 militia(13)' },
  md: { atk: 25, note: '中攻·对标火枪兵 musketeer(25)' },
  hi: { atk: 65, note: '重攻·对标坦克 tank(65)' },
};

/** 次数档 → 一回合几次 */
export const B_SPEC: Record<Tier, { burst: number; note: string }> = {
  lo: { burst: 1, note: '单段' },
  md: { burst: 2, note: '两段·对标装甲车 armoredcar(2)' },
  hi: { burst: 4, note: '四段·对标重机枪 hmg(4)' },
};

const TIERS: readonly Tier[] = ['lo', 'md', 'hi'];

/**
 * **81 个标准兵种**（3 生命 × 3 护甲 × 3 攻击 × 3 次数）。
 *
 * 顺序固定：生命 → 护甲 → 攻击 → 次数。
 * 这样"相邻几个只差最后一维"，扫一眼就知道哪一维动过。
 */
export const STD_UNITS: ReadonlyArray<StdUnit> = (() => {
  const out: StdUnit[] = [];
  for (const hpT of TIERS) {
    for (const arT of TIERS) {
      for (const atT of TIERS) {
        for (const bT of TIERS) {
          out.push({
            id: `std-hp${HP_SPEC[hpT].hp}-ar${AR_SPEC[arT].armor}-at${AT_SPEC[atT].atk}-b${B_SPEC[bT].burst}`,
            hpT,
            arT,
            atT,
            bT,
            hp: HP_SPEC[hpT].hp,
            armor: AR_SPEC[arT].armor,
            atk: AT_SPEC[atT].atk,
            burst: B_SPEC[bT].burst,
          });
        }
      }
    }
  }
  return out;
})();

/** 按 id 取一个标准兵种 */
export function stdUnit(id: string): StdUnit {
  const u = STD_UNITS.find((x) => x.id === id);
  if (!u) throw new Error(`没有这个标准兵种：${id}`);
  return u;
}

/**
 * **分组**：按某一维固定，其余三维变化——这样每组只回答"这一维怎么影响结果"。
 *
 *   · `byHp(tier)`    —— 固定生命，看 护甲 × 攻击 × 次数
 *   · `byArmor(tier)` —— 固定护甲
 *   · `byAtk(tier)`   —— 固定攻击
 *   · `byBurst(tier)` —— 固定次数
 */
export const byHp = (t: Tier): StdUnit[] => STD_UNITS.filter((u) => u.hpT === t);
export const byArmor = (t: Tier): StdUnit[] => STD_UNITS.filter((u) => u.arT === t);
export const byAtk = (t: Tier): StdUnit[] => STD_UNITS.filter((u) => u.atT === t);
export const byBurst = (t: Tier): StdUnit[] => STD_UNITS.filter((u) => u.bT === t);

/** 一维的显示名（出表用） */
export const TIER_LABEL: Record<Tier, string> = { lo: '低', md: '中', hi: '高' };
