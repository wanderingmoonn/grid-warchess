/**
 * 「借兵还将」纯规则与肉鸽成长引擎。
 *
 * 所有状态流转均为确定性计算（自带 Mulberry32 PRNG，状态落盘进 `run.rngState`），
 * 方便自动化测试与本地断点续玩。
 */
import {
  ALL_RELIC_IDS,
  FACTION_PRESETS,
  RECRUIT_POOLS,
  RELIC_CATALOG,
  STAT_LABELS,
  TRAIT_CATALOG,
  baseUnitDef,
  signatureTraitOf,
} from './roster.ts';
import { buildStagePlan } from './roster.ts';
import type {
  ActiveLoan,
  BorrowBattleReport,
  BorrowRun,
  BorrowedStatGain,
  BorrowedTraitId,
  ContributionGrade,
  ControlMode,
  EffectiveStats,
  LoanForecast,
  LoanSettlement,
  LoanUnit,
  RecruitOption,
  RelicId,
  ShopOffer,
  StatBonus,
  StatKey,
  TeamId,
} from './types.ts';

const STORAGE_KEY = 'warchess:borrow-loan:run:v1';

export const EMPTY_BONUS: StatBonus = { atk: 0, armor: 0, hp: 0, move: 0, range: 0 };

/** 确定性 PRNG：推进并返回 [0, 1) */
export function nextRand(run: BorrowRun): number {
  let t = (run.rngState + 0x6d2b79f5) | 0;
  run.rngState = t;
  t = Math.imul(t ^ (t >>> 15), t | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}

function randInt(run: BorrowRun, min: number, max: number): number {
  if (max <= min) return min;
  return min + Math.floor(nextRand(run) * (max - min + 1));
}

function pickUnique<T>(run: BorrowRun, pool: T[], count: number): T[] {
  const copy = [...pool];
  const out: T[] = [];
  while (copy.length > 0 && out.length < count) {
    const idx = Math.floor(nextRand(run) * copy.length);
    out.push(copy.splice(idx, 1)[0]!);
  }
  return out;
}

export function otherTeam(team: TeamId): TeamId {
  return team === 'A' ? 'B' : 'A';
}

export function hasRelic(run: BorrowRun, id: RelicId): boolean {
  return run.relics.includes(id);
}

/** 老兵阶级称谓与永久加成（晋升所需累计经验：Lv.2=3, Lv.3=7, Lv.4=13, Lv.5=21） */
export const VETERAN_TITLES = ['', '新兵', '老兵', '精锐', '传奇', '神话'] as const;
export const VETERAN_EXP_THRESHOLDS = [0, 0, 3, 7, 13, 21] as const;

export function veteranBonusForLevel(level: number): StatBonus {
  const lv = Math.max(1, Math.min(5, level)) - 1;
  return {
    atk: lv * 2,
    armor: Math.floor(lv / 2) + (lv >= 3 ? 1 : 0),
    hp: lv * 7,
    move: 0,
    range: 0,
  };
}

/** 计算单位在当前肉鸽状态下的完整有效数值（UI 卡片与战斗建局共用此唯一口径） */
export function unitEffectiveStats(
  run: BorrowRun,
  unit: LoanUnit,
  opts: { isLentInBattle?: boolean } = {},
): EffectiveStats {
  const def = baseUnitDef(unit.typeId);
  const vet = veteranBonusForLevel(unit.level);
  const bootsMove = hasRelic(run, 'vanguard-boots') && def.move <= 2 ? 1 : 0;
  const bondAtk = opts.isLentInBattle && hasRelic(run, 'bond-resonance') ? 4 : 0;
  const bondMove = opts.isLentInBattle && hasRelic(run, 'bond-resonance') ? 1 : 0;
  const bondHp = opts.isLentInBattle && hasRelic(run, 'bond-resonance') ? 10 : 0;

  let burst = def.burst ?? 1;
  if (unit.borrowedTrait && TRAIT_CATALOG[unit.borrowedTrait]?.grantBurst) {
    burst = Math.max(burst, TRAIT_CATALOG[unit.borrowedTrait].grantBurst!);
  }

  return {
    atk: Math.max(1, def.atk + vet.atk + unit.statBonus.atk + bondAtk),
    armor: Math.max(0, def.armor + vet.armor + unit.statBonus.armor),
    maxHp: Math.max(8, def.maxHp + vet.hp + unit.statBonus.hp + bondHp),
    move: Math.max(1, def.move + vet.move + unit.statBonus.move + bootsMove + bondMove),
    range: Math.max(1, def.range + vet.range + unit.statBonus.range),
    burst,
  };
}

/** 动态展示名：带上借来特性的称号前缀（如「裂殖骑士」「余烬弩兵」） */
export function unitDisplayName(unit: LoanUnit): string {
  const baseName = baseUnitDef(unit.typeId).name;
  if (!unit.borrowedTrait) return baseName;
  const prefix = TRAIT_CATALOG[unit.borrowedTrait].prefix;
  if (baseName.startsWith(prefix)) return baseName;
  return `${prefix}${baseName}`;
}

/** 创建个体单位 */
export function createLoanUnit(run: BorrowRun, owner: TeamId, typeId: string): LoanUnit {
  const uid = `${owner}${run.nextUid}`;
  run.nextUid += 1;
  return {
    uid,
    owner,
    typeId,
    statBonus: { ...EMPTY_BONUS },
    borrowedTrait: null,
    level: 1,
    exp: 0,
    kills: 0,
    assists: 0,
    hpRatio: 1,
    history: [`入伍：加入${owner === 'A' ? '甲方' : '乙方'}小队`],
  };
}

export function findUnitByUid(run: BorrowRun, uid: string): LoanUnit | undefined {
  for (const u of run.squads.A) if (u.uid === uid) return u;
  for (const u of run.squads.B) if (u.uid === uid) return u;
  return undefined;
}

export interface CreateBorrowRunOpts {
  seed?: number;
  controlMode?: ControlMode;
  factionA?: string;
  factionB?: string;
}

/** 开一局全新的「借兵还将」 */
export function createBorrowRun(opts: CreateBorrowRunOpts = {}): BorrowRun {
  const seed = (opts.seed ?? Math.floor(Date.now() % 1_000_000_000)) >>> 0;
  const factionA = opts.factionA ?? FACTION_PRESETS[0]!.id;
  const factionB = opts.factionB ?? FACTION_PRESETS[1]!.id;
  const presetA = FACTION_PRESETS.find((f) => f.id === factionA) ?? FACTION_PRESETS[0]!;
  const presetB = FACTION_PRESETS.find((f) => f.id === factionB) ?? FACTION_PRESETS[1]!;
  const stages = buildStagePlan();

  const run: BorrowRun = {
    version: 1,
    seed,
    rngState: seed ^ 0x9e3779b9,
    controlMode: opts.controlMode ?? 'dual',
    factionA: presetA.id,
    factionB: presetB.id,
    stageIdx: 0,
    stages,
    phase: 'battle',
    squads: { A: [], B: [] },
    gold: 100,
    capPerTeam: 5,
    relics: [],
    activeLoans: [],
    pendingSettlements: [],
    drafts: {
      A: { picked: true, options: [] },
      B: { picked: true, options: [] },
    },
    shop: [],
    campHealed: false,
    campPick: { A: null, B: null },
    nextUid: 1,
    stats: {
      totalRounds: 0,
      totalKills: 0,
      totalLoans: 0,
      totalTraitsLearned: 0,
      totalStatPointsBorrowed: 0,
    },
    chronicle: [
      `出征：甲方「${presetA.name}」与乙方「${presetB.name}」结成双人联军（${stages.length} 战冒险）`,
    ],
  };

  for (const tid of presetA.starterUnits) run.squads.A.push(createLoanUnit(run, 'A', tid));
  for (const tid of presetB.starterUnits) run.squads.B.push(createLoanUnit(run, 'B', tid));

  return run;
}

/** 单位已经拥有的所有特性（自身自带招牌 + 借来的） */
function unitKnownTraits(unit: LoanUnit): Set<BorrowedTraitId> {
  const out = new Set<BorrowedTraitId>();
  const sig = signatureTraitOf(unit.typeId);
  if (sig) out.add(sig);
  if (unit.borrowedTrait) out.add(unit.borrowedTrait);
  const def = baseUnitDef(unit.typeId);
  for (const ab of def.abilities ?? []) {
    if (ab in TRAIT_CATALOG) out.add(ab as BorrowedTraitId);
  }
  return out;
}

/**
 * 计算某个维度上「高数值借壳」的增益范围。
 * 规则透明、可控封顶，同时足以诞生极具戏剧性的强力杂交个体：
 *   · 攻击：差值的 40%~55%（大成功 65%），单次封顶 +14
 *   · 生命：差值的 35%~50%（大成功 60%），单次封顶 +28
 *   · 护甲：差值的 45%~60%（大成功 75%），单次封顶 +4
 *   · 移动：寄宿方高出 >= 2 时可借 +1（每名兵累积借移上限 +2）
 *   · 射程：寄宿方高出 >= 2 时可借 +1（每名兵累积借射上限 +2）
 */
function statBorrowBounds(
  stat: StatKey,
  selfVal: number,
  hostVal: number,
  existingBonus: number,
  multiplier: number,
): { min: number; max: number } | null {
  const diff = hostVal - selfVal;
  if (stat === 'atk') {
    if (diff < 3) return null;
    const min = Math.max(2, Math.min(14, Math.round(diff * 0.38 * multiplier)));
    const max = Math.max(min, Math.min(16, Math.round(diff * 0.56 * multiplier)));
    return { min, max };
  }
  if (stat === 'hp') {
    if (diff < 8) return null;
    const min = Math.max(6, Math.min(28, Math.round(diff * 0.35 * multiplier)));
    const max = Math.max(min, Math.min(34, Math.round(diff * 0.52 * multiplier)));
    return { min, max };
  }
  if (stat === 'armor') {
    if (diff < 2) return null;
    const min = Math.max(1, Math.min(4, Math.round(diff * 0.42 * multiplier)));
    const max = Math.max(min, Math.min(5, Math.round(diff * 0.65 * multiplier)));
    return { min, max };
  }
  if (stat === 'move') {
    if (diff < 2 || existingBonus >= 2) return null;
    return { min: 1, max: 1 };
  }
  // range
  if (diff < 2 || existingBonus >= 2) return null;
  return { min: 1, max: 1 };
}

/**
 * 营火选借实时预估：把 `fromTeam` 的 `uid` 借给对方后，
 * 预计能学到对方哪些招牌特性，以及哪些比自己高的维度可借回来！
 */
export function previewLoanOutcome(
  run: BorrowRun,
  fromTeam: TeamId,
  uid: string,
): LoanForecast | null {
  const unit = findUnitByUid(run, uid);
  if (!unit || unit.owner !== fromTeam) return null;
  const hostTeam = otherTeam(fromTeam);
  const hostUnits = run.squads[hostTeam];
  const known = unitKnownTraits(unit);

  // 优先展示对方本轮准备借出的伙伴特性（互借默契感），再列对方其余成员
  const hostPickedUid = run.campPick[hostTeam];
  const orderedHost = [...hostUnits].sort((a, b) => {
    if (a.uid === hostPickedUid) return -1;
    if (b.uid === hostPickedUid) return 1;
    return 0;
  });

  const seenTraits = new Set<BorrowedTraitId>();
  const traitCandidates: LoanForecast['traitCandidates'] = [];
  for (const mate of orderedHost) {
    const t = signatureTraitOf(mate.typeId);
    if (!t || seenTraits.has(t)) continue;
    seenTraits.add(t);
    traitCandidates.push({
      traitId: t,
      fromName: unitDisplayName(mate),
      fromTypeId: mate.typeId,
      alreadyOwned: known.has(t),
    });
  }
  // 优先把本单位尚未学会的特性排在前面
  traitCandidates.sort((a, b) => Number(a.alreadyOwned) - Number(b.alreadyOwned));

  // 扫描寄宿方每个维度的最高同袍，算出高数值借壳候选
  const selfStats = unitEffectiveStats(run, unit);
  const statMul = (hasRelic(run, 'forge-multiplier') ? 1.25 : 1) * (hostPickedUid ? 1.12 : 1);
  const keys: StatKey[] = ['atk', 'hp', 'armor', 'move', 'range'];
  const statCandidates: LoanForecast['statCandidates'] = [];

  for (const stat of keys) {
    const selfVal = stat === 'hp' ? selfStats.maxHp : selfStats[stat];
    let bestVal = selfVal;
    let bestMate: LoanUnit | null = null;
    for (const mate of hostUnits) {
      const ms = unitEffectiveStats(run, mate);
      const mv = stat === 'hp' ? ms.maxHp : ms[stat];
      if (mv > bestVal) {
        bestVal = mv;
        bestMate = mate;
      }
    }
    if (!bestMate) continue;
    const bounds = statBorrowBounds(stat, selfVal, bestVal, unit.statBonus[stat], statMul);
    if (!bounds) continue;
    statCandidates.push({
      stat,
      selfVal,
      hostVal: bestVal,
      minGain: bounds.min,
      maxGain: bounds.max,
      fromName: unitDisplayName(bestMate),
      fromTypeId: bestMate.typeId,
    });
  }

  return {
    uid,
    fromTeam,
    hostTeam,
    traitCandidates,
    statCandidates,
  };
}

/** 营火内切换某队待借出的单位 */
export function setCampLoanPick(run: BorrowRun, team: TeamId, uid: string | null): void {
  if (run.phase !== 'camp') return;
  if (uid === null) {
    run.campPick[team] = null;
    return;
  }
  const found = run.squads[team].find((u) => u.uid === uid);
  if (found) run.campPick[team] = uid;
}

/** 锁定本轮营火的借兵方案并进入下一场战斗 */
export function departFromCamp(run: BorrowRun): void {
  if (run.phase !== 'camp') return;
  const loans: ActiveLoan[] = [];
  if (run.campPick.A && run.squads.A.some((u) => u.uid === run.campPick.A)) {
    loans.push({ from: 'A', to: 'B', uid: run.campPick.A });
  }
  if (run.campPick.B && run.squads.B.some((u) => u.uid === run.campPick.B)) {
    loans.push({ from: 'B', to: 'A', uid: run.campPick.B });
  }
  run.activeLoans = loans;
  run.stats.totalLoans += loans.length;
  if (loans.length === 2) {
    const uA = findUnitByUid(run, loans[0]!.uid)!;
    const uB = findUnitByUid(run, loans[1]!.uid)!;
    run.chronicle.push(`营火互借：甲借出「${unitDisplayName(uA)}」，乙借出「${unitDisplayName(uB)}」（双借共鸣）`);
  } else if (loans.length === 1) {
    const u = findUnitByUid(run, loans[0]!.uid)!;
    run.chronicle.push(`营火借兵：${loans[0]!.from === 'A' ? '甲' : '乙'}借出「${unitDisplayName(u)}」`);
  } else {
    run.chronicle.push('营火出发：本战各自统帅原班人马');
  }
  run.stageIdx += 1;
  run.phase = 'battle';
}

/** 战后为某队生成 3 选 1 肉鸽招募选项（新兵供体 + 共享遗物 / 全队强化） */
function generateTeamDraft(run: BorrowRun, team: TeamId, poolTier: 1 | 2 | 3): RecruitOption[] {
  const pool = RECRUIT_POOLS[poolTier];
  const existingTypes = new Set(run.squads[team].map((u) => u.typeId));
  // 优先抽队内尚未拥有的新兵，增加特性与数值多样性
  const fresh = pool.filter((id) => !existingTypes.has(id));
  const unitPicks = pickUnique(run, fresh.length >= 2 ? fresh : pool, 2);
  const options: RecruitOption[] = unitPicks.map((typeId) => ({ kind: 'unit', typeId }));

  // 第 3 槽：优先给未拥有的共享营火遗物，否则给实用全队演练强化
  const missingRelics = ALL_RELIC_IDS.filter((id) => !run.relics.includes(id));
  if (missingRelics.length > 0 && nextRand(run) < 0.72) {
    const relicId = pickUnique(run, missingRelics, 1)[0]!;
    options.push({ kind: 'relic', relicId });
  } else {
    const drills: Array<NonNullable<RecruitOption['drill']>> = [
      { title: '精铁锻锋', desc: `${team === 'A' ? '甲方' : '乙方'}全员永久 +3 攻击`, bonus: { atk: 3 } },
      { title: '重盾合练', desc: `${team === 'A' ? '甲方' : '乙方'}全员永久 +10 生命、+1 护甲`, bonus: { hp: 10, armor: 1 } },
      { title: '轻装急行', desc: `${team === 'A' ? '甲方' : '乙方'}全员永久 +1 移动（已 ≥5 不叠加）`, bonus: { move: 1 } },
    ];
    options.push({ kind: 'drill', drill: drills[randInt(run, 0, drills.length - 1)]! });
  }
  return options;
}

/** 生成营火商店货架（教官兵种 + 遗物 + 淬炼铁匠） */
function generateCampShop(run: BorrowRun, poolTier: 1 | 2 | 3): ShopOffer[] {
  const offers: ShopOffer[] = [];
  const pool = RECRUIT_POOLS[poolTier];
  const unitPicks = pickUnique(run, pool, 2);
  unitPicks.forEach((typeId, idx) => {
    const def = baseUnitDef(typeId);
    const price = Math.max(70, Math.min(220, Math.round(def.cost * 0.85)));
    offers.push({
      id: `shop-u-${run.stageIdx}-${idx}`,
      kind: 'unit',
      typeId,
      price,
      sold: false,
    });
  });

  const missingRelics = ALL_RELIC_IDS.filter((id) => !run.relics.includes(id));
  if (missingRelics.length > 0) {
    const relicId = pickUnique(run, missingRelics, 1)[0]!;
    offers.push({
      id: `shop-r-${run.stageIdx}`,
      kind: 'relic',
      relicId,
      price: 130,
      sold: false,
    });
  }

  offers.push({
    id: `shop-f-atk-${run.stageIdx}`,
    kind: 'forge',
    forgeStat: 'atk',
    forgeAmount: 4,
    price: 75,
    sold: false,
  });
  offers.push({
    id: `shop-f-hp-${run.stageIdx}`,
    kind: 'forge',
    forgeStat: 'hp',
    forgeAmount: 14,
    price: 70,
    sold: false,
  });
  return offers;
}

/** 计算单个借兵归队时的「借特性 + 借高数值」结算单 */
function buildLoanSettlement(
  run: BorrowRun,
  loan: ActiveLoan,
  report: BorrowBattleReport,
  mutualBonus: boolean,
): LoanSettlement {
  const unit = findUnitByUid(run, loan.uid)!;
  const hostTeam = loan.to;
  const hostSquad = run.squads[hostTeam];
  const m = report.metrics[loan.uid] ?? {
    uid: loan.uid,
    kills: 0,
    assists: 0,
    damageDealt: 0,
    survived: true,
    endHpRatio: unit.hpRatio,
  };

  // 战功评级：只要打出伤害、助攻、击杀或互借并肩出战即可保底达标，减少前排吃伤害暴毙的挫败感
  let grade: ContributionGrade = 'none';
  if (hasRelic(run, 'twin-echo') && mutualBonus) {
    grade = 'great';
  } else if (m.kills >= 2 || (m.kills >= 1 && m.assists >= 1) || m.damageDealt >= 38) {
    grade = 'great';
  } else if (m.kills >= 1 || m.assists >= 1 || m.damageDealt >= 1 || mutualBonus) {
    grade = 'solid';
  }

  const unitNameBefore = unitDisplayName(unit);
  const known = unitKnownTraits(unit);

  // 1) 借特性候选：优先学对方未学会的招牌特性（从寄宿方队伍里挑选）
  let offeredTrait: LoanSettlement['offeredTrait'] = null;
  if (grade !== 'none') {
    const freshMates: Array<{ id: BorrowedTraitId; fromName: string; fromTypeId: string }> = [];
    const fallbackMates: Array<{ id: BorrowedTraitId; fromName: string; fromTypeId: string }> = [];
    for (const mate of hostSquad) {
      const tid = signatureTraitOf(mate.typeId);
      if (!tid) continue;
      const item = { id: tid, fromName: unitDisplayName(mate), fromTypeId: mate.typeId };
      if (!known.has(tid)) freshMates.push(item);
      else if (tid !== unit.borrowedTrait) fallbackMates.push(item);
    }
    const pool = freshMates.length > 0 ? freshMates : fallbackMates;
    if (pool.length > 0) {
      offeredTrait = pool[randInt(run, 0, pool.length - 1)]!;
    }
  }

  // 2) 借高数值结算：对比寄宿方同袍，抽取高于自身的维度并按比例永久继承
  const statGains: BorrowedStatGain[] = [];
  const selfStats = unitEffectiveStats(run, unit);
  const relicMul = hasRelic(run, 'forge-multiplier') ? 1.25 : 1;
  const gradeMul = grade === 'great' ? 1.28 : grade === 'solid' ? 1.0 : 0.7;
  const mutualMul = mutualBonus ? 1.12 : 1;
  const totalMul = relicMul * gradeMul * mutualMul;

  const keys: StatKey[] = ['atk', 'hp', 'armor', 'move', 'range'];
  const candidates: Array<{
    stat: StatKey;
    min: number;
    max: number;
    fromName: string;
    fromTypeId: string;
    weight: number;
  }> = [];

  for (const stat of keys) {
    const selfVal = stat === 'hp' ? selfStats.maxHp : selfStats[stat];
    let bestVal = selfVal;
    let bestMate: LoanUnit | null = null;
    for (const mate of hostSquad) {
      const ms = unitEffectiveStats(run, mate);
      const mv = stat === 'hp' ? ms.maxHp : ms[stat];
      if (mv > bestVal) {
        bestVal = mv;
        bestMate = mate;
      }
    }
    if (!bestMate) continue;
    const bounds = statBorrowBounds(stat, selfVal, bestVal, unit.statBonus[stat], totalMul);
    if (!bounds) continue;
    // 移动/射程作为强策略回报赋予接近常规属性的权重，方便玩家刻意搭配供体
    const weight = stat === 'move' || stat === 'range' ? 1.15 : 1.25;
    candidates.push({
      stat,
      min: bounds.min,
      max: bounds.max,
      fromName: unitDisplayName(bestMate),
      fromTypeId: bestMate.typeId,
      weight,
    });
  }

  let pickCount = grade === 'great' ? 2 : grade === 'solid' ? 1 : nextRand(run) < 0.65 ? 1 : 0;
  if (hasRelic(run, 'forge-multiplier') && candidates.length > pickCount && grade !== 'none') {
    pickCount += 1;
  }
  pickCount = Math.min(pickCount, candidates.length, 3);

  const remaining = [...candidates];
  for (let i = 0; i < pickCount && remaining.length > 0; i += 1) {
    const totalW = remaining.reduce((acc, c) => acc + c.weight, 0);
    let r = nextRand(run) * totalW;
    let chosenIdx = 0;
    for (let j = 0; j < remaining.length; j += 1) {
      r -= remaining[j]!.weight;
      if (r <= 0) {
        chosenIdx = j;
        break;
      }
    }
    const chosen = remaining.splice(chosenIdx, 1)[0]!;
    const amount =
      grade === 'great'
        ? randInt(run, Math.ceil((chosen.min + chosen.max) / 2), chosen.max)
        : randInt(run, chosen.min, chosen.max);
    unit.statBonus[chosen.stat] += amount;
    unit.statSources = { ...(unit.statSources ?? {}), [chosen.stat]: chosen.fromName };
    run.stats.totalStatPointsBorrowed += amount;
    statGains.push({
      stat: chosen.stat,
      amount,
      fromName: chosen.fromName,
      fromTypeId: chosen.fromTypeId,
      grade: grade === 'great' ? 'great' : 'normal',
    });
    unit.history.push(`向${chosen.fromName}借来 +${amount} ${STAT_LABELS[chosen.stat]}`);
  }

  return {
    uid: unit.uid,
    owner: unit.owner,
    hostTeam,
    unitNameBefore,
    unitTypeId: unit.typeId,
    battleKills: m.kills,
    battleAssists: m.assists,
    battleDamage: m.damageDealt,
    survived: m.survived,
    grade,
    mutualBonus,
    offeredTrait,
    previousTrait: unit.borrowedTrait,
    statGains,
    decision: offeredTrait ? 'pending' : 'done',
  };
}

/**
 * 结算一场战斗：更新老兵成长、血量、金币、还将结算单与下一营火货架。
 */
export function settleBattle(run: BorrowRun, report: BorrowBattleReport): void {
  run.stats.totalRounds += report.rounds;

  if (!report.won) {
    run.phase = 'defeat';
    run.chronicle.push(`第 ${run.stageIdx + 1} 战失利（坚持 ${report.rounds} 轮）`);
    return;
  }

  const stage = run.stages[run.stageIdx]!;
  const extraExp = hasRelic(run, 'mentor-seal') ? 2 : 0;
  const campHealBonus = hasRelic(run, 'field-medic') ? 0.3 : 0;
  const lentUids = new Set(run.activeLoans.map((l) => l.uid));

  // 1) 更新全员战绩、老兵晋升与跨战回血（借出阵亡按设计安全归队，以 55% 血回归）
  for (const team of ['A', 'B'] as const) {
    for (const u of run.squads[team]) {
      const m = report.metrics[u.uid];
      const kills = m?.kills ?? 0;
      const assists = m?.assists ?? 0;
      run.stats.totalKills += kills;
      u.kills += kills;
      u.assists += assists;
      const gainedExp = kills * 2 + assists + 1 + extraExp;
      u.exp += gainedExp;
      while (u.level < 5 && u.exp >= VETERAN_EXP_THRESHOLDS[u.level + 1]!) {
        u.level += 1;
        u.history.push(`晋升为「${VETERAN_TITLES[u.level]}」（永久攻/血/甲成长）`);
      }
      if (m && !m.survived) {
        u.hpRatio = lentUids.has(u.uid)
          ? Math.min(1, 0.55 + campHealBonus)
          : Math.min(1, 0.45 + campHealBonus);
      } else {
        const endRatio = m?.endHpRatio ?? u.hpRatio;
        u.hpRatio = Math.min(1, Math.max(0.45, endRatio + 0.35 + campHealBonus));
      }
    }
  }

  // 2) 结算金币奖励（适配 6 战节奏）
  const baseGold =
    stage.kind === 'skirmish'
      ? 115
      : stage.kind === 'exchange'
        ? 135
        : stage.kind === 'vanguard'
          ? 155
          : stage.kind === 'elite'
            ? 175
            : 195;
  const bonusGold = hasRelic(run, 'war-chest') ? 90 : 0;
  run.gold += baseGold + bonusGold;
  run.chronicle.push(`捷报：攻克「${stage.title}」（${report.rounds} 轮，获军费 +${baseGold + bonusGold}）`);

  // 3) 终局战直接胜利
  if (!stage.hasCampAfter || run.stageIdx >= run.stages.length - 1) {
    run.activeLoans = [];
    run.pendingSettlements = [];
    run.phase = 'victory';
    run.chronicle.push('终局告捷：双人联军击溃双王铁幕军团，凯旋归营！');
    return;
  }

  // 4) 若本战有借兵，生成「还将与领悟」结算单
  const mutual = run.activeLoans.length === 2;
  const settlements = run.activeLoans.map((loan) => buildLoanSettlement(run, loan, report, mutual));
  run.activeLoans = [];
  run.pendingSettlements = settlements;

  // 5) 准备下一处营火的三选一招募与商店（6 战对应 5 处营火：1→阶1、2~3→阶2、4~5→阶3）
  const poolTier: 1 | 2 | 3 = run.stageIdx === 0 ? 1 : run.stageIdx <= 2 ? 2 : 3;
  run.drafts = {
    A: { picked: false, options: generateTeamDraft(run, 'A', poolTier) },
    B: { picked: false, options: generateTeamDraft(run, 'B', poolTier) },
  };
  run.shop = generateCampShop(run, poolTier);
  run.campHealed = false;
  // 默认预选每队第一个单位以便即时显示借兵预演
  run.campPick = {
    A: run.squads.A[0]?.uid ?? null,
    B: run.squads.B[0]?.uid ?? null,
  };

  // 有还兵时先展示震撼的「还将领悟」界面，否则直接进营火
  run.phase = settlements.length > 0 ? 'settle' : 'camp';
}

/** 原主决定是否学习/替换借来的招牌特性 */
export function resolveSettlementDecision(
  run: BorrowRun,
  uid: string,
  choice: 'take-new' | 'keep-old',
): void {
  const item = run.pendingSettlements.find((s) => s.uid === uid);
  if (!item || !item.offeredTrait) return;
  const unit = findUnitByUid(run, uid);
  if (!unit) return;

  if (choice === 'take-new') {
    unit.borrowedTrait = item.offeredTrait.id;
    unit.borrowedTraitFrom = item.offeredTrait.fromName;
    run.stats.totalTraitsLearned += 1;
    const tName = TRAIT_CATALOG[item.offeredTrait.id].name;
    unit.history.push(`向${item.offeredTrait.fromName}习得招牌特性【${tName}】`);
    run.chronicle.push(`还将成才：「${item.unitNameBefore}」归队蜕变为「${unitDisplayName(unit)}」`);
    item.decision = 'take-new';
  } else {
    item.decision = 'keep-old';
  }
}

/** 所有还兵抉择完毕后，进入营火整备 */
export function finishSettlementToCamp(run: BorrowRun): boolean {
  if (run.phase !== 'settle') return false;
  if (run.pendingSettlements.some((s) => s.decision === 'pending')) return false;
  run.pendingSettlements = [];
  run.phase = 'camp';
  return true;
}

/** 获得一件营火遗物并立即处理即时效果（如扩编帅旗） */
function grantRelic(run: BorrowRun, relicId: RelicId): void {
  if (run.relics.includes(relicId)) return;
  run.relics.push(relicId);
  if (relicId === 'banner-slot') {
    run.capPerTeam += 1;
  }
  run.chronicle.push(`获得共享遗物：【${RELIC_CATALOG[relicId].name}】`);
}

/** 执行战后三选一肉鸽招募 */
export function pickDraftOption(run: BorrowRun, team: TeamId, optionIdx: number): { ok: boolean; reason?: string } {
  if (run.phase !== 'camp') return { ok: false, reason: '当前不在营火阶段' };
  const draft = run.drafts[team];
  if (draft.picked) return { ok: false, reason: '本队已完成战后招募' };
  const opt = draft.options[optionIdx];
  if (!opt) return { ok: false, reason: '无效选项' };

  if (opt.kind === 'unit' && opt.typeId) {
    if (run.squads[team].length >= run.capPerTeam) {
      return { ok: false, reason: `该队已满编（上限 ${run.capPerTeam} 人），可选遗物或强化` };
    }
    const created = createLoanUnit(run, team, opt.typeId);
    run.squads[team].push(created);
    run.chronicle.push(`肉鸽招募：${team === 'A' ? '甲方' : '乙方'}招入「${baseUnitDef(opt.typeId).name}」`);
  } else if (opt.kind === 'relic' && opt.relicId) {
    grantRelic(run, opt.relicId);
  } else if (opt.kind === 'drill' && opt.drill) {
    for (const u of run.squads[team]) {
      u.statBonus.atk += opt.drill.bonus.atk ?? 0;
      u.statBonus.armor += opt.drill.bonus.armor ?? 0;
      u.statBonus.hp += opt.drill.bonus.hp ?? 0;
      if (opt.drill.bonus.move) {
        const curMove = unitEffectiveStats(run, u).move;
        if (curMove < 5) u.statBonus.move += opt.drill.bonus.move;
      }
      u.history.push(`营火演练：${opt.drill.title}`);
    }
    run.chronicle.push(`全队演练：${team === 'A' ? '甲方' : '乙方'}完成「${opt.drill.title}」`);
  }

  draft.picked = true;
  return { ok: true };
}

/** 在营火商店购买兵种、遗物或定向锻造 */
export function buyShopOffer(
  run: BorrowRun,
  offerId: string,
  targetTeam: TeamId,
  targetUid?: string,
): { ok: boolean; reason?: string } {
  if (run.phase !== 'camp') return { ok: false, reason: '当前不在营火阶段' };
  const offer = run.shop.find((s) => s.id === offerId);
  if (!offer || offer.sold) return { ok: false, reason: '该商品已售罄' };
  if (run.gold < offer.price) return { ok: false, reason: '共享军费不足' };

  if (offer.kind === 'unit' && offer.typeId) {
    if (run.squads[targetTeam].length >= run.capPerTeam) {
      return { ok: false, reason: `${targetTeam === 'A' ? '甲方' : '乙方'}小队已满编（${run.capPerTeam} 人）` };
    }
    run.gold -= offer.price;
    offer.sold = true;
    const u = createLoanUnit(run, targetTeam, offer.typeId);
    run.squads[targetTeam].push(u);
    run.chronicle.push(`营火雇佣：${targetTeam === 'A' ? '甲方' : '乙方'}以 ${offer.price} 金雇佣「${baseUnitDef(offer.typeId).name}」`);
    return { ok: true };
  }

  if (offer.kind === 'relic' && offer.relicId) {
    run.gold -= offer.price;
    offer.sold = true;
    grantRelic(run, offer.relicId);
    return { ok: true };
  }

  if (offer.kind === 'forge' && offer.forgeStat && offer.forgeAmount) {
    const unit = targetUid ? findUnitByUid(run, targetUid) : run.squads[targetTeam][0];
    if (!unit) return { ok: false, reason: '请先选择要锻造的单位' };
    run.gold -= offer.price;
    offer.sold = true;
    unit.statBonus[offer.forgeStat] += offer.forgeAmount;
    unit.history.push(`营火淬炼：+${offer.forgeAmount} ${STAT_LABELS[offer.forgeStat]}`);
    run.chronicle.push(`营火淬炼：「${unitDisplayName(unit)}」永久 +${offer.forgeAmount} ${STAT_LABELS[offer.forgeStat]}`);
    return { ok: true };
  }

  return { ok: false, reason: '无效商品' };
}

/** 营火医官：全体伤兵补满血量 */
export function healAllAtCamp(run: BorrowRun): { ok: boolean; reason?: string } {
  if (run.phase !== 'camp') return { ok: false, reason: '当前不在营火阶段' };
  if (run.campHealed) return { ok: false, reason: '本次营火已经休整过了' };
  const cost = hasRelic(run, 'field-medic') ? 0 : 45;
  if (run.gold < cost) return { ok: false, reason: `军费不足（需要 ${cost} 金）` };
  run.gold -= cost;
  run.campHealed = true;
  for (const u of [...run.squads.A, ...run.squads.B]) u.hpRatio = 1;
  run.chronicle.push(`营火医治：全员恢复至满血（花费 ${cost} 金）`);
  return { ok: true };
}

/** 本地存档读写 */
export function saveBorrowRun(run: BorrowRun): void {
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(run));
  } catch {
    // 隐私模式或测试环境忽略
  }
}

export function loadBorrowRun(): BorrowRun | null {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as BorrowRun;
    if (!parsed || parsed.version !== 1 || !parsed.squads?.A || !parsed.squads?.B) return null;
    return parsed;
  } catch {
    return null;
  }
}

export function clearBorrowRun(): void {
  try {
    window.localStorage.removeItem(STORAGE_KEY);
  } catch {
    // ignore
  }
}
