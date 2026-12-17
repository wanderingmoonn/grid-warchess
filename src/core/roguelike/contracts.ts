import type { RogueProfile } from './profile.ts';
import { rankFromExp } from './exp.ts';
import { isPermitItem, itemRarity, makePermitId } from './items.ts';
import { maxEraForPacks } from './packs.ts';
import { extractPermitsByEra, pickPermitWeighted } from './zones.ts';

export const MAX_CONTRACTS = 3;
export { ESCORT_SEAL } from './items.ts';

export interface ContractDef {
  kind: 'procure' | 'recon' | 'eliminate' | 'escort';
  title: string;
  desc: string;
  target: number;
  reward: { gold: number; exp?: number; keys?: number; permit?: string };
}

export interface ActiveContract extends ContractDef {
  id: string;
  /** 刷新出的进阶委托才有门槛，旧编号沿用普通模板。 */
  minEra?: number;
  accepted: boolean;
  completed: boolean;
  progress: number;
}

export interface RaidSummary {
  extracted: boolean;
  era: number;
  chestTiers: number[];
  guardsKilled: number;
  escorted: boolean;
}

const templates: ContractDef[] = [
  { kind: 'procure', title: '前线采购', desc: '带出两件箱中物资', target: 2, reward: { gold: 80 } },
  { kind: 'recon', title: '战区侦察', desc: '在二代或以上战区撤离', target: 1, reward: { gold: 50 } },
  { kind: 'eliminate', title: '拆除守卫塔', desc: '击败一座守卫塔', target: 1, reward: { gold: 120, keys: 1 } },
  { kind: 'escort', title: '押运封条', desc: '携封条出勤并带回', target: 1, reward: { gold: 240 } },
];

export function contractDifficulty(c: ActiveContract) {
  return !c.minEra ? '普通' : c.minEra === 3 ? '困难' : '高危';
}

const advanced = {
  procure:   { goal: '搜箱并撤离', targets: [4, 7], gold: [280, 580] },
  recon:     { goal: '成功撤离', targets: [1, 2], gold: [260, 560] },
  eliminate: { goal: '击败守卫塔', targets: [2, 4], gold: [320, 660] },
  escort:    { goal: '携封条撤离', targets: [1, 2], gold: [400, 800] },
} as const;

function contractSeed(n: number): number {
  return (Math.imul((n >>> 0) + 1, 2654435761) ^ 0x9e3779b9) >>> 0;
}

function rollContractPermit(
  kind: ContractDef['kind'],
  n: number,
  minEra: number | undefined,
  unlocked: readonly string[],
  expansions?: readonly string[],
): string | undefined {
  if (kind !== 'recon' && kind !== 'escort') return undefined;
  // 侦察和押运都按实际任务难度定许可池，不能靠反复刷普通押运抽传说。
  const pool = !minEra ? extractPermitsByEra(2, 2, expansions)
    : minEra === 3 ? extractPermitsByEra(3, 3, expansions)
    : extractPermitsByEra(4, minEra, expansions);
  const unit = pickPermitWeighted(pool, unlocked, contractSeed(n));
  return unit ? makePermitId(unit) : undefined;
}

function offer(n: number, unlocked: readonly string[] = [], expansions?: readonly string[], minEra?: number): ActiveContract {
  const tpl = structuredClone(templates[n % templates.length]);
  const permit = rollContractPermit(tpl.kind, n, minEra, unlocked, expansions);
  tpl.reward.exp = !minEra ? 50 : minEra === 3 ? 200 : 600 + 200 * (minEra - 5);
  if (permit) tpl.reward.permit = permit;
  if (minEra) {
    const tier = minEra === 3 ? 0 : 1;
    const spec = advanced[tpl.kind];
    tpl.target = spec.targets[tier];
    const unit = tpl.kind === 'procure' ? '箱' : tpl.kind === 'eliminate' ? '座' : '次';
    tpl.desc = `E${minEra} 及以上 · ${spec.goal}，累计 ${tpl.target} ${unit}`;
    tpl.reward.gold = spec.gold[tier];
    if (tpl.reward.keys) tpl.reward.keys = tpl.target;
  }
  return { ...tpl, id: 'contract-' + n + (minEra ? '-' + minEra : ''), ...(minEra ? { minEra } : {}), accepted: false, completed: false, progress: 0 };
}

export function generateInitialContracts(
  seed = 0,
  unlocked: readonly string[] = [],
  expansions?: readonly string[],
): ActiveContract[] {
  return Array.from({ length: MAX_CONTRACTS }, (_, i) => offer(Math.abs(Math.trunc(seed)) % 4 + i, unlocked, expansions));
}

// 读合同编号、进度与合法许可奖励，目标和其余奖励按模板重建。
export function parseContracts(
  raw: unknown,
  unlocked: readonly string[] = [],
  expansions?: readonly string[],
): ActiveContract[] {
  const board: ActiveContract[] = [];
  for (const c of Array.isArray(raw) ? raw : []) {
    const match = typeof c?.id === 'string' && /^contract-(0|[1-9]\d{0,11})(?:-(3|[5-8]))?$/.exec(c.id);
    if (!match) continue;
    // 关掉高时代扩展后，下调到仍开放的最高战区，保留已累计进度。
    const minEra = match[2] ? Math.min(Number(match[2]), maxEraForPacks(expansions)) : undefined;
    const next = offer(Number(match[1]), unlocked, expansions, minEra);
    if (board.some(b => b.kind === next.kind)) continue;
    next.accepted = c.accepted === true;
    if (next.accepted && Number.isSafeInteger(c.progress)) next.progress = Math.max(0, Math.min(c.progress, next.target));
    next.completed = next.progress === next.target;
    const saved = c?.reward?.permit;
    // 已做完的旧单按承诺兑现。未完成的越档许可改用同编号的新奖励，保留任务进度。
    if ((next.kind === 'recon' || next.kind === 'escort') && typeof saved === 'string' && isPermitItem(saved) &&
        (next.completed || itemRarity(saved) <= (!minEra ? 3 : minEra === 3 ? 4 : 5))) {
      next.reward.permit = saved;
    }
    board.push(next);
    if (board.length === MAX_CONTRACTS) break;
  }
  for (const c of generateInitialContracts(0, unlocked, expansions)) {
    if (board.length < MAX_CONTRACTS && !board.some(b => b.kind === c.kind)) board.push(c);
  }
  return board;
}

export function acceptContract(board: readonly ActiveContract[], id: string) {
  return board.map(c => c.id === id ? { ...c, accepted: true } : c);
}

export function abandonContract(board: readonly ActiveContract[], id: string) {
  return board.map(c => c.id === id && !c.completed ? { ...c, accepted: false, progress: 0 } : c);
}

function nextNumber(board: readonly ActiveContract[]) {
  return Math.max(0, ...board.map(c => Number(c.id.split('-')[1]))) + 1;
}

export function contractRefreshCost(count: number) {
  return 20 + 10 * count;
}

export function refreshProfileContract(p: RogueProfile, id: string): RogueProfile {
  const cost = contractRefreshCost(p.contractRefreshes);
  if (p.gold < cost || !p.contracts.some(c => c.id === id && !c.completed)) return p;
  const contracts = refreshContract(p.contracts, id, p.unlockedUnits, p.expansions);
  return { ...p, contracts, gold: p.gold - cost, contractRefreshes: p.contractRefreshes + 1 };
}

/** 刷新一条未完成委托：清掉该条进度并替换为新的委托与重新抽取的许可奖励。 */
export function refreshContract(
  board: readonly ActiveContract[],
  id: string,
  unlocked: readonly string[] = [],
  expansions?: readonly string[],
): ActiveContract[] {
  const target = board.find(c => c.id === id && !c.completed);
  if (!target) return [...board];
  const others = board.filter(c => c !== target);
  let n = nextNumber(board);
  while (others.some(c => c.kind === templates[n % templates.length].kind)) n++;
  // 同一槽按普通 → 困难 → 高危 → 普通轮换，避免连续付费却刷不到高难。
  const minEra = !target.minEra ? 3 : target.minEra === 3 ? maxEraForPacks(expansions) : undefined;
  const fresh = offer(n, unlocked, expansions, minEra);
  return board.map(c => (c === target ? fresh : c));
}

export function evaluateContracts(board: readonly ActiveContract[], raid: RaidSummary) {
  const gains = {
    procure: raid.extracted ? raid.chestTiers.length : 0,
    recon: Number(raid.extracted && raid.era >= 2),
    eliminate: raid.guardsKilled,
    escort: Number(raid.extracted && raid.escorted),
  };
  return board.map(c => {
    if (!c.accepted || c.completed || raid.era < (c.minEra ?? 0)) return c;
    const progress = Math.min(c.target, c.progress + gains[c.kind]);
    return { ...c, progress, completed: progress === c.target };
  });
}

/** 所有委托经验发给领奖时指定的兵，默认给兵营首人。空营仍能领物资重新招募。 */
export function claimContract(p: RogueProfile, id: string, uid = p.barracks[0]?.uid): RogueProfile {
  const done = p.contracts.find(c => c.id === id && c.accepted && c.completed);
  if (!done) return p;
  const { gold, exp, keys, permit } = done.reward;
  if (exp && p.barracks.length && !p.barracks.some(u => u.uid === uid)) return p;
  let n = nextNumber(p.contracts);
  while (p.contracts.some(c => c.kind === templates[n % templates.length].kind)) n++;
  return {
    ...p, contractRefreshes: 0, gold: p.gold + gold, keys: p.keys + (keys ?? 0),
    permits: permit ? [...p.permits, permit] : p.permits,
    contracts: p.contracts.map(c => c === done ? offer(n, p.unlockedUnits, p.expansions) : c),
    barracks: p.barracks.map(u => {
      if (!exp || u.uid !== uid) return u;
      const total = (u.exp ?? 0) + exp;
      return { ...u, exp: total, rank: rankFromExp(total) };
    }),
  };
}
