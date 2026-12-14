import type { RogueProfile } from './profile.ts';
import { rankFromExp } from './exp.ts';
import { isPermitItem, makePermitId } from './items.ts';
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
  { kind: 'procure', title: '前线采购', desc: '带出两件箱中物资', target: 2, reward: { gold: 80, exp: 10 } },
  { kind: 'recon', title: '战区侦察', desc: '在二代或以上战区撤离', target: 1, reward: { gold: 50 } },
  { kind: 'eliminate', title: '拆除守卫塔', desc: '击败一座守卫塔', target: 1, reward: { gold: 120, keys: 1 } },
  { kind: 'escort', title: '押运封条', desc: '携封条出勤并带回', target: 1, reward: { gold: 240 } },
];

function contractSeed(n: number): number {
  return (Math.imul((n >>> 0) + 1, 2654435761) ^ 0x9e3779b9) >>> 0;
}

function rollContractPermit(
  kind: ContractDef['kind'],
  n: number,
  unlocked: readonly string[],
  expansions?: readonly string[],
): string | undefined {
  const pool = kind === 'recon'
    ? extractPermitsByEra(2, 3, expansions)
    : kind === 'escort'
      ? extractPermitsByEra(3, maxEraForPacks(expansions), expansions)
      : [];
  const unit = pickPermitWeighted(pool, unlocked, contractSeed(n));
  return unit ? makePermitId(unit) : undefined;
}

function offer(n: number, unlocked: readonly string[] = [], expansions?: readonly string[]): ActiveContract {
  const tpl = structuredClone(templates[n % templates.length]);
  const permit = rollContractPermit(tpl.kind, n, unlocked, expansions);
  if (permit) tpl.reward.permit = permit;
  return { ...tpl, id: 'contract-' + n, accepted: false, completed: false, progress: 0 };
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
    if (typeof c?.id !== 'string' || !/^contract-(0|[1-9]\d{0,11})$/.test(c.id)) continue;
    const next = offer(Number(c.id.slice(9)), unlocked, expansions);
    if (board.some(b => b.kind === next.kind)) continue;
    if ((next.kind === 'recon' || next.kind === 'escort') && typeof c?.reward?.permit === 'string' && isPermitItem(c.reward.permit)) {
      next.reward.permit = c.reward.permit;
    }
    next.accepted = c.accepted === true;
    if (next.accepted && Number.isSafeInteger(c.progress)) next.progress = Math.max(0, Math.min(c.progress, next.target));
    next.completed = next.progress === next.target;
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
  let n = Math.max(0, ...board.map(c => Number(c.id.slice(9)))) + 1;
  while (others.some(c => c.kind === templates[n % templates.length].kind)) n++;
  const fresh = offer(n, unlocked, expansions);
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
    if (!c.accepted || c.completed) return c;
    const progress = Math.min(c.target, c.progress + gains[c.kind]);
    return { ...c, progress, completed: progress === c.target };
  });
}

/** 采购经验发给领奖时指定的兵，默认给兵营首人。 */
export function claimContract(p: RogueProfile, id: string, uid = p.barracks[0]?.uid): RogueProfile {
  const done = p.contracts.find(c => c.id === id && c.accepted && c.completed);
  if (!done) return p;
  const { gold, exp, keys, permit } = done.reward;
  if (exp && !p.barracks.some(u => u.uid === uid)) return p;
  let n = Math.max(...p.contracts.map(c => Number(c.id.slice(9)))) + 1;
  while (p.contracts.some(c => c.kind === templates[n % templates.length].kind)) n++;
  return {
    ...p, gold: p.gold + gold, keys: p.keys + (keys ?? 0),
    permits: permit ? [...p.permits, permit] : p.permits,
    contracts: p.contracts.map(c => c === done ? offer(n, p.unlockedUnits, p.expansions) : c),
    barracks: p.barracks.map(u => {
      if (!exp || u.uid !== uid) return u;
      const total = (u.exp ?? 0) + exp;
      return { ...u, exp: total, rank: rankFromExp(total) };
    }),
  };
}
