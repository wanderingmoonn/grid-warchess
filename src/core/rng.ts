/**
 * 随机数的唯一入口（S1 收口，2026-12-25）。
 *
 * 为什么不用 Math.random：
 *   一旦规则核心里有不可复现的随机，回放会飘、联机会不同步、
 *   测试会随机失败。所有随机都必须由 state.seed 派生，
 *   并且把新的 seed 写回 state。
 *
 * 这里只出**一个入口函数** `roll`（外加几个按名字调它的薄包装）：
 *
 *   roll(s, { kind, ... })
 *     kind: 'advance' —— 推进种子、由调用方写回 s.seed（原来 `nextRandom(seed)` / `nextInt`
 *                        那类：真随机数，每抽一次推进一次）
 *     kind: 'hash'    —— 纯函数、不推进：按 (seed, turn, salt) 算 [0, n) 整数
 *                        （原来 `hashPick` 那一类，同一个参数永远同一个答案）
 *     kind: 'noise'   —— 纯函数、不推进：按 (seed, turn, log 长度 + salt) 算 [0,1)
 *                        （原来 AI 的 `aiNoise` 那一类）
 *
 *   每个分支里都有**同一个拦截点** `reRoll`：抽出来的数不想要 → 换下一个再抽，直到通过
 *   或到上限。这个拦截器是给「抽出的数不想要就换下一个」这类需求留的口子，现在没人用
 *   （幸运儿的随机重抽走的是「动作后置校验」，见 `containment/lucky/reroll.ts`），默认恒为 null。
 *
 * 收口前散落在各处的公式（`hashPick`、`aiNoise`、`nextRandom`/`nextInt`、`lootHash`、
 * 钥匙掉落公式、糖果自写哈希……）全部搬到这里；**公式原样搬，不改**，所以数字一个不变。
 * 只有 `lootHash`（字符串哈希）和 `keyDropRollRand`（箱子给钥匙）这类**没有"换一个再抽"余地**
 * 的纯函数留在入口外面——它们本来就是输入决定的固定答案。
 */

/** 全局拦截器：抽出的数不想要 → 返回 true 表示"重抽"。默认 null（没人挂）。 */
export type RollVeto = (ctx: RollVetoCtx) => boolean;
export interface RollVetoCtx {
  /** 这次抽的是什么：'int' | 'float' | 'hash' | 'noise' */
  kind: 'int' | 'float' | 'hash' | 'noise';
  /** 抽到的值（int/hash 是整数，float/noise 是 [0,1)） */
  value: number;
  /** 这次抽的第几次（从 0 开始）；重抽一次 +1 */
  attempt: number;
  /**
   * 这次掷骰属于哪种随机事件（2027-01-02 幸运儿 × 雷暴）：'thunder' 等。
   * 不传 = 普通随机数（拦截器可能不认、直接放行）。
   */
  tag?: string;
  /**
   * 这次随机事件的参数（和「能力钩子 `beforeRandomEvent`」拿到的是同一份）：
   * 比如雷暴的落点格 / 基础伤害 / 溅射半径。拦截器靠它判「这次会不会伤到某单位」。
   * 不传 = 普通随机数。
   */
  event?: RandomEventInfo;
}
/**
 * 一次「随机事件」（掷骰决定是否发生的规则）的描述。能力钩子 `beforeRandomEvent`
 * 和 `RollVetoCtx.event` 共用这一份。
 */
export interface RandomEventInfo {
  /** 事件类型：'thunder'（雷暴落雷）等 */
  tag: string;
  /** 这次判定要打的格子（世界坐标） */
  hit?: { x: number; y: number };
  /** 落点在哪张图（不写 = 地球；跨图的距离判断靠它） */
  board?: string;
  /** 主体伤害（可选，0 = 无直接伤害） */
  damage?: number;
  /** 本事件的命中概率（0~1；抽到的随机数 < 它 = 命中）。拦截器靠它判「这次抽的是不是命中」 */
  chance?: number;
  /** 掷骰方提供的 api（拦截器里问能力钩子要用；不填 = 拦截器没有 api、会放行） */
  api?: import('./ability-hooks.ts').AbilityApi;
  /** 溅射半径（格）；0 / 不写 = 不溅射 */
  splashRadius?: number;
  /** 溅射伤害（可选） */
  splashDamage?: number;
  /**
   * 这次事件**可能影响到**的单位（落点本人 + 溅射半径内同图单位）。
   * 由掷骰方填；拦截器用它来问这些单位身上能力「会不会受伤」（`beforeRandomEvent`），
   * 并据此扣该单位的预算。不填 = 拦截器不知道牵涉谁（会直接放行）。
   */
  units?: readonly import('./types.ts').Unit[];
  /** 当前局面（拦截器拿它查单位/回合数；不填 = 无法判预算、放行） */
  state?: import('./types.ts').GameState;
}
let rollVeto: RollVeto | null = null;

/** 设置/清空重抽拦截器（抽出的数不想要就换下一个再抽，最多次数见下） */
export function setRollVeto(fn: RollVeto | null): void {
  rollVeto = fn;
}

/** 一次抽取最多重抽几次（兜底防止死循环） */
export const ROLL_MAX_ATTEMPTS = 1000;

/** 只带 seed 的最小状态（大多数老调用点只有种子） */
export interface SeedOnly { seed: number; }
type RollState = { seed: number; turn: number; log: unknown[] };

function asRollState(s: SeedOnly | RollState): RollState {
  const r = s as Partial<RollState>;
  return { seed: r.seed ?? 0, turn: r.turn ?? 0, log: r.log ?? [] };
}

/* ---------------- 底层公式（原样从各处搬来，一个字没改） ---------------- */

/** mulberry32：32 位种子，分布够用，实现只有五行 */
function mulberry32(seed: number): { value: number; seed: number } {
  let a = (seed + 0x6d2b79f5) >>> 0;
  let t = a;
  t = Math.imul(t ^ (t >>> 15), t | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  const value = ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  return { value, seed: a };
}

/**
 * 线性同余（地图生成器原来自己的 `makeRng`，S1 搬到这里；公式一个字没改）。
 * 只要确定性，不要质量。前几个值对相近种子相关，先空转 5 步搅开。
 */
function lcg32(seed: number): () => number {
  let s = (seed >>> 0) || 1;
  const step = () => {
    s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
    return s / 4294967296;
  };
  for (let i = 0; i < 5; i++) step();
  return step;
}

/** 32 位混合（AI 扰动用，原 ai.ts / ai-v3.ts 各一份，同一个公式） */
function mix32(n: number): number {
  let h = n >>> 0;
  h = Math.imul(h ^ (h >>> 15), 0x85ebca6b) >>> 0;
  h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35) >>> 0;
  return (h ^ (h >>> 16)) >>> 0;
}

/** 原来是 rules.ts 的私有 hashPick：按 (seed, turn, salt) 算 [0, n) 整数（不推进种子） */
function hashPickRand(st: RollState, salt: number, n: number): number {
  const h =
    Math.imul(st.seed ^ 0x9e3779b9, 2654435761) ^
    Math.imul(st.turn + 1, 40503) ^
    Math.imul(salt + 1, 2246822519);
  return Math.abs(h) % Math.max(1, n);
}

/** 原来是 ai.ts / ai-v3.ts 各自的 aiNoise：按 (seed, turn, log 长度 + salt) 算 [0,1) */
function aiNoiseRand(st: RollState, salt = 0): number {
  const h = mix32(mix32(st.seed ^ 0x9e3779b9) ^ (st.turn * 2654435761) ^ ((st.log.length + salt) * 40503));
  return h / 4294967296;
}

/**
 * 原来的「一档箱顺手给钥匙」公式：按 (x, y, turn) 算 [0,1)（不推进种子）。
 * 原样从 rules.ts 的 pickUpAt 搬来，一个字没改。
 * 纯杂项：没有"换一个再抽"的余地（答案由 (x, y, turn) 决定），所以留在入口外。
 */
export function keyDropRollRand(x: number, y: number, turn: number): number {
  return (Math.abs(Math.imul(x * 73856093 ^ y * 19349663 ^ turn, 31)) % 100) / 100;
}

/** 32 位字符串哈希（FNV-1a；只用来把局面变成稳定的骰子）——原 lootHash；纯杂项，留在入口外 */
export function fnv1a(str: string): number {
  let h = 2166136261;
  for (let i = 0; i < str.length; i += 1) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

/* ---------------- 唯一入口 ---------------- */

export type RollSpec =
  /** 真随机：推进一步种子，返回 [0,1)（新种子由调用方写回 s.seed） */
  | { kind: 'advance'; float: true }
  /** 真随机：推进一步种子，返回 [min, max] 整数 */
  | { kind: 'advance'; int: [number, number] }
  /** 纯函数、不推进：按 (seed, turn, salt) 算 [0, n) 整数 */
  | { kind: 'hash'; salt: number; n: number }
  /** 纯函数、不推进：按 (seed, turn, log 长度 + salt) 算 [0,1) */
  | { kind: 'noise'; salt?: number }
  /** 纯函数、不推进：用一个局部种子流（原来 `nextRandom(局部种子)` 那类） */
  | { kind: 'advance'; baseSeed: number; float: true }
  | { kind: 'advance'; baseSeed: number; int: [number, number] }
  /** 纯函数、不推进：线性同余流（原地图生成器的 `makeRng`；一般用 `lcgStream` 直接拿函数） */
  | { kind: 'lcg'; seed: number };

export interface RollResult {
  /** 抽到的值（int/hash 是整数；float/noise 是 [0,1)） */
  value: number;
  /** 新种子（advance 分支用；其余情况 = 原种子，未用） */
  seed: number;
}

/**
 * 唯一入口：所有随机数都从这里抽。
 *
 * `s` 只要带 `seed`（可选 `turn` / `log`，纯 seed 调用时按 0 / 空数组算）。
 * 拦截器的语义：抽出的数被否 → 用**新种子**再抽一次（advance 分支继续推进；
 * hash/noise 把 salt 换一个再算），直到通过或到上限（`ROLL_MAX_ATTEMPTS`）。
 */
export function roll(s: SeedOnly | RollState, spec: RollSpec, ctx?: { tag?: string; event?: RandomEventInfo }): RollResult {
  const st = asRollState(s);
  let seed = st.seed;
  let attempt = 0;
  for (;;) {
    let value: number;
    let next = seed;
    let kind: RollVetoCtx['kind'];
    if (spec.kind === 'advance' && 'baseSeed' in spec) {
      const r = mulberry32((spec.baseSeed + attempt) >>> 0);
      next = r.seed;
      if ('int' in spec) {
        value = spec.int[0] + Math.floor(r.value * (spec.int[1] - spec.int[0] + 1));
        kind = 'int';
      } else {
        value = r.value;
        kind = 'float';
      }
    } else if (spec.kind === 'lcg') {
      value = lcg32(spec.seed)();
      kind = 'float';
    } else if (spec.kind === 'advance') {
      const r = mulberry32(seed);
      next = r.seed;
      if ('int' in spec) {
        value = spec.int[0] + Math.floor(r.value * (spec.int[1] - spec.int[0] + 1));
        kind = 'int';
      } else {
        value = r.value;
        kind = 'float';
      }
    } else if (spec.kind === 'hash') {
      value = hashPickRand({ ...st, seed }, (spec.salt + attempt * 0x9e37) >>> 0, spec.n);
      kind = 'hash';
    } else {
      value = aiNoiseRand({ ...st, seed }, (spec.salt ?? 0) + attempt);
      kind = 'noise';
    }
    if (
      !rollVeto ||
      !rollVeto({ kind, value, attempt, ...(ctx?.tag !== undefined ? { tag: ctx.tag } : {}), ...(ctx?.event !== undefined ? { event: ctx.event } : {}) }) ||
      attempt >= ROLL_MAX_ATTEMPTS
    ) {
      return { value, seed: next };
    }
    if (spec.kind === 'advance') seed = next; // 推进：换下一个数
    attempt += 1;
  }
}

/* ---------------- 薄包装（保持老名字，调用方改动最小） ---------------- */

/** 推进一步种子，返回 [0,1)（原 `nextRandom(seed)`；新种子由调用方写回） */
export function nextRandom(seed: number): { value: number; seed: number } {
  const r = roll({ seed }, { kind: 'advance', float: true });
  return { value: r.value, seed: r.seed };
}

/** 推进一步种子、返回 [0,1) 的值（只取值的旧写法；等价 `nextRandom(seed).value`） */
export function nextRandomValue(seed: number, ctx?: { tag?: string; event?: RandomEventInfo }): number {
  return roll({ seed }, { kind: 'advance', float: true }, ctx).value;
}

/** 推进一步种子，返回 [min, max] 整数（原 `nextInt`） */
export function nextInt(seed: number, min: number, max: number): { value: number; seed: number } {
  const r = roll({ seed }, { kind: 'advance', int: [min, max] });
  return { value: r.value, seed: r.seed };
}

/** 线性同余流（原地图生成器的 `makeRng`）：返回一个每次调用吐 [0,1) 的函数；不碰 s.seed */
export function lcgStream(seed: number): () => number {
  return lcg32(seed);
}

/** 纯函数：按 (s.seed, s.turn, salt) 算 [0, n) 整数（原 `hashPick`，不推进种子） */
export function hashPick(s: { seed: number; turn: number }, salt: number, n: number): number {
  return roll(s, { kind: 'hash', salt, n }).value;
}

/** 纯函数：按 (s.seed, s.turn, s.log.length + salt) 算 [0,1)（原 `aiNoise`，不推进种子） */
export function aiNoise(s: { seed: number; turn: number; log: unknown[] }, salt = 0): number {
  return roll(s, { kind: 'noise', salt }).value;
}
