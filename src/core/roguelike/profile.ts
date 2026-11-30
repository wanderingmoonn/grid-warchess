/**
 * 局外档案（2026-11-30）。
 *
 * 为什么需要：在此之前，一局结束（放弃 / 打完 / 全灭）东西就全清了——
 * "带出去"只在**同一局内的关卡之间**有意义，跨局归零。
 * 搜打撤的"存"因此缺了最后一格：玩家没有"这一趟没白跑"的落点。
 *
 * 口径（刻意保守，先让它成立再调）：
 *   · **钱按比例入库**：放弃 30%、通关 50%、全灭 0%。不搞 100%，否则每局越滚越肥。
 *   · **钥匙全额入库**：它不是钱，是通行证；清零它等于惩罚玩家上一局的谨慎。
 *   · **下一局开局把仓库取空**：取多少就等于把余额移进这一局，
 *     这样"仓库"永远只有一个来源一个去处，不会出现"存款利息"那种复利。
 *
 * 这个文件只放数据与纯函数（不碰 localStorage），方便在 node 里直接测。
 */

export interface RogueProfile {
  v: 1;
  /** 仓库里的钱（下一局开局自动带入并清零） */
  gold: number;
  /** 仓库里的钥匙（同上） */
  keys: number;
  /** 打到过的最远一关（1 起）；只增不减 */
  bestStage: number;
  /** 开过几局 */
  runs: number;
  /** 通关几次 */
  clears: number;
}

export const PROFILE_KEY = 'warchess:rogue:profile:v1';

/** 各类结局的入库比例 */
export const DEPOSIT_RATIO = {
  /** 主动放弃：留三成，算是"跑出来了" */
  abandon: 0.3,
  /** 通关：一半 */
  clear: 0.5,
  /** 全灭：一分不留 */
  wiped: 0,
} as const;

export type RunEnding = keyof typeof DEPOSIT_RATIO;

export function emptyProfile(): RogueProfile {
  return { v: 1, gold: 0, keys: 0, bestStage: 0, runs: 0, clears: 0 };
}

export function serializeProfile(p: RogueProfile): string {
  return JSON.stringify(p);
}

/** 读档案：坏了就当空的，不要把脏数据带进下一局 */
export function parseProfile(raw: string | null): RogueProfile {
  if (!raw) return emptyProfile();
  try {
    const obj = JSON.parse(raw) as Partial<RogueProfile>;
    if (!obj || obj.v !== 1) return emptyProfile();
    const num = (x: unknown): number =>
      typeof x === 'number' && Number.isFinite(x) && x >= 0 ? Math.floor(x) : 0;
    return {
      v: 1,
      gold: num(obj.gold),
      keys: num(obj.keys),
      bestStage: num(obj.bestStage),
      runs: num(obj.runs),
      clears: num(obj.clears),
    };
  } catch {
    return emptyProfile();
  }
}

export interface RunSnapshotForArchive {
  gold: number;
  keys?: number;
  /** 当前第几关（0 起） */
  node: number;
}

/**
 * 一局结束：把可以带走的东西写进仓库。
 *
 * 注意 `gold` 是**扣完治疗费之后**的余额——调用方要在结算末尾再来一次。
 */
export function depositRun(
  profile: RogueProfile,
  run: RunSnapshotForArchive,
  ending: RunEnding,
): RogueProfile {
  const ratio = DEPOSIT_RATIO[ending];
  const gold = Math.max(0, Math.floor(Math.max(0, run.gold) * ratio));
  return {
    ...profile,
    gold: profile.gold + gold,
    keys: profile.keys + Math.max(0, Math.floor(run.keys ?? 0)),
    bestStage: Math.max(profile.bestStage, run.node + 1),
    clears: profile.clears + (ending === 'clear' ? 1 : 0),
  };
}

/**
 * 开局：把仓库取空带进这一局。
 *
 * 返回的是"该给新 run 的起手"，剩下的档案里 gold/keys 归零——
 * 取空是为了不出现复利：钱只能从一局流到下一局，不能在仓库里生崽。
 */
export function withdrawProfile(profile: RogueProfile): {
  gold: number;
  keys: number;
  profile: RogueProfile;
  runs: number;
} {
  const gold = Math.max(0, Math.floor(profile.gold));
  const keys = Math.max(0, Math.floor(profile.keys));
  return {
    gold,
    keys,
    runs: profile.runs + 1,
    profile: { ...profile, gold: 0, keys: 0, runs: profile.runs + 1 },
  };
}
