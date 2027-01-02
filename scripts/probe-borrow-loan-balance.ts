/**
 * 「借兵还将」平衡性与难度曲线实战跑批探针。
 *
 * 使用引擎真实规则（`applyAction`）与 `ai-v3` 跑完整 4 战 / 3 战冒险：
 *   · 统计每一关胜率、平均轮数、我方存活率、首领血量压制与卡局率；
 *   · 统计四大首发流派的胜率与贡献差异；
 *   · 统计借兵战功档位（none / solid / great）、特性领悟率、高数值借壳维度分布。
 */
import { aiNextAction } from '../src/core/ai-v3.ts';
import { AI_MAX_STEPS, DEFAULT_BUDGET, aiActionKey, aiProgressFingerprint, aiStallGuard } from '../src/core/ai-meta.ts';
import { aiNextCheckedAction } from '../src/core/ai-action.ts';
import { applyAction } from '../src/core/rules.ts';
import { earthW } from '../src/core/query.ts';
import { eggPlacement } from '../src/ui/egg-placement.ts';
import { FACTION_PRESETS, STAT_LABELS } from '../src/borrow-loan/roster.ts';
import {
  buyShopOffer,
  createBorrowRun,
  departFromCamp,
  finishSettlementToCamp,
  healAllAtCamp,
  pickDraftOption,
  previewLoanOutcome,
  resolveSettlementDecision,
  setCampLoanPick,
  settleBattle,
} from '../src/borrow-loan/engine.ts';
import {
  battleOutcome,
  buildBorrowBattle,
  createBattleTracker,
  finalizeBattleReport,
  recordBattleStep,
} from '../src/borrow-loan/battle.ts';
import type { BorrowBattleReport, BorrowRun, RunLength, StatKey, TeamId } from '../src/borrow-loan/types.ts';

const engine = { aiNextAction };
const MAX_ROUNDS = 28;

function simulateBattle(run: BorrowRun): { report: BorrowBattleReport; stalled: boolean; aliveAllies: number; totalAllies: number } {
  const bundle = buildBorrowBattle(run);
  const tracker = createBattleTracker(bundle, run);
  let state = bundle.state;
  const totalAllies = run.squads.A.length + run.squads.B.length;
  let stalled = false;

  while (true) {
    const out = battleOutcome(state);
    if (out) {
      const aliveAllies = state.units.filter((u) => (u.owner === 'A' || u.owner === 'B') && u.hp > 0).length;
      return { report: finalizeBattleReport(tracker, state, out === 'win'), stalled: false, aliveAllies, totalAllies };
    }
    const rounds = Math.ceil(state.turn / 3);
    if (rounds > MAX_ROUNDS) {
      stalled = true;
      const aliveAllies = state.units.filter((u) => (u.owner === 'A' || u.owner === 'B') && u.hp > 0).length;
      return { report: finalizeBattleReport(tracker, state, false), stalled, aliveAllies, totalAllies };
    }

    const seat = state.current;
    const guard = aiStallGuard();
    const rejected = new Set<string>();
    const budget = { ...DEFAULT_BUDGET, maxRecruit: 0, recruited: 0, upgraded: 0 };

    for (let step = 0; step < AI_MAX_STEPS; step += 1) {
      if (state.current !== seat || battleOutcome(state)) break;

      const egg = eggPlacement(state);
      if (egg && egg.cells.length > 0 && state.pendingEgg?.owner === seat) {
        const idx = egg.cells[0]!;
        const act = { type: 'PLACE_EGG' as const, x: idx % earthW(state), y: Math.floor(idx / earthW(state)) };
        const res = applyAction(state, act);
        if (res.ok) {
          recordBattleStep(tracker, state, res.state, act);
          state = res.state;
          continue;
        }
      }

      const picked = aiNextCheckedAction(state, engine, budget, rejected);
      if (!picked || picked.type === 'END_TURN') break;
      const key = aiActionKey(picked);
      const res = applyAction(state, picked);
      if (!res.ok) {
        if (rejected.has(key)) break;
        rejected.add(key);
        continue;
      }
      rejected.clear();
      recordBattleStep(tracker, state, res.state, picked);
      state = res.state;
      if (guard.note(key, aiProgressFingerprint(state))) break;
    }

    if (state.current === seat && !battleOutcome(state)) {
      const endRes = applyAction(state, { type: 'END_TURN' });
      if (endRes.ok) state = endRes.state;
      else break;
    }
  }
  const aliveAllies = state.units.filter((u) => (u.owner === 'A' || u.owner === 'B') && u.hp > 0).length;
  return { report: finalizeBattleReport(tracker, state, false), stalled, aliveAllies, totalAllies };
}

/** 模拟理性的玩家在营火的决策：优先补满编新兵/强力遗物、挑最高收益互借组合、花金币回血与购兵/锻造 */
function autoCampPolicy(run: BorrowRun): void {
  // 1) 三选一招募：未满编优先拿遗物或新兵，满编拿遗物/全队演练
  for (const team of ['A', 'B'] as const) {
    const draft = run.drafts[team];
    if (draft.picked) continue;
    const full = run.squads[team].length >= run.capPerTeam;
    let pickIdx = 0;
    const relicIdx = draft.options.findIndex((o) => o.kind === 'relic');
    const unitIdx = draft.options.findIndex((o) => o.kind === 'unit');
    const drillIdx = draft.options.findIndex((o) => o.kind === 'drill');
    if (full) {
      pickIdx = relicIdx >= 0 ? relicIdx : drillIdx >= 0 ? drillIdx : 0;
    } else if (run.squads[team].length < 4 && unitIdx >= 0) {
      pickIdx = unitIdx;
    } else if (relicIdx >= 0) {
      pickIdx = relicIdx;
    } else if (unitIdx >= 0) {
      pickIdx = unitIdx;
    }
    pickDraftOption(run, team, pickIdx);
  }

  // 2) 若有明显伤兵，优先营火医官回血
  const injured = [...run.squads.A, ...run.squads.B].filter((u) => u.hpRatio < 0.85).length;
  if (injured >= 2) healAllAtCamp(run);

  // 3) 商店花钱：优先共享遗物 -> 缺人队伍补兵 -> 锻造主力
  for (const offer of run.shop) {
    if (offer.sold || run.gold < offer.price) continue;
    if (offer.kind === 'relic') {
      buyShopOffer(run, offer.id, 'A');
    } else if (offer.kind === 'unit') {
      const targetTeam: TeamId = run.squads.A.length <= run.squads.B.length ? 'A' : 'B';
      if (run.squads[targetTeam].length < run.capPerTeam) {
        buyShopOffer(run, offer.id, targetTeam);
      }
    } else if (offer.kind === 'forge') {
      const target = run.squads.A[0] ?? run.squads.B[0];
      if (target) buyShopOffer(run, offer.id, 'A', target.uid);
    }
  }

  // 4) 借兵选择：挑预估可借属性最多、且尚未学过新特性的兵互借
  for (const team of ['A', 'B'] as const) {
    let bestUid = run.squads[team][0]?.uid ?? null;
    let bestScore = -1;
    for (const u of run.squads[team]) {
      const fc = previewLoanOutcome(run, team, u.uid);
      if (!fc) continue;
      const freshTraits = fc.traitCandidates.filter((t) => !t.alreadyOwned).length;
      const statPotential = fc.statCandidates.reduce((s, c) => s + c.maxGain, 0);
      const score = (u.borrowedTrait ? 0 : 12) + freshTraits * 3 + statPotential;
      if (score > bestScore) {
        bestScore = score;
        bestUid = u.uid;
      }
    }
    setCampLoanPick(run, team, bestUid);
  }
}

interface StageAgg {
  played: number;
  won: number;
  stalled: number;
  roundsSum: number;
  surviveRatioSum: number;
}

function runBatch(runLength: RunLength, runsCount: number): void {
  const stagesAgg: StageAgg[] = Array.from({ length: runLength }, () => ({
    played: 0,
    won: 0,
    stalled: 0,
    roundsSum: 0,
    surviveRatioSum: 0,
  }));
  const pairStats = new Map<string, { runs: number; clears: number; stageReached: number }>();
  const gradeCounts = { none: 0, solid: 0, great: 0 };
  const statBorrowCounts: Record<StatKey, { count: number; sum: number }> = {
    atk: { count: 0, sum: 0 },
    armor: { count: 0, sum: 0 },
    hp: { count: 0, sum: 0 },
    move: { count: 0, sum: 0 },
    range: { count: 0, sum: 0 },
  };
  let traitsOffered = 0;
  let totalLoansSettled = 0;
  let fullClears = 0;

  const pairs: Array<[string, string]> = [];
  for (let i = 0; i < FACTION_PRESETS.length; i += 1) {
    for (let j = i; j < FACTION_PRESETS.length; j += 1) {
      pairs.push([FACTION_PRESETS[i]!.id, FACTION_PRESETS[j]!.id]);
    }
  }

  for (let rIdx = 0; rIdx < runsCount; rIdx += 1) {
    const [fA, fB] = pairs[rIdx % pairs.length]!;
    const run = createBorrowRun({
      seed: 10001 + rIdx * 7919 + runLength * 131,
      controlMode: 'dual',
      runLength,
      factionA: fA,
      factionB: fB,
    });
    const pairKey = `${fA} + ${fB}`;
    if (!pairStats.has(pairKey)) pairStats.set(pairKey, { runs: 0, clears: 0, stageReached: 0 });
    const pRec = pairStats.get(pairKey)!;
    pRec.runs += 1;

    while (run.phase === 'battle') {
      const idx = run.stageIdx;
      const agg = stagesAgg[idx]!;
      const sim = simulateBattle(run);
      agg.played += 1;
      agg.roundsSum += sim.report.rounds;
      agg.surviveRatioSum += sim.aliveAllies / Math.max(1, sim.totalAllies);
      if (sim.stalled) agg.stalled += 1;
      if (sim.report.won) agg.won += 1;

      settleBattle(run, sim.report);

      if ((run.phase as string) === 'settle') {
        for (const s of run.pendingSettlements) {
          totalLoansSettled += 1;
          gradeCounts[s.grade] += 1;
          if (s.offeredTrait) traitsOffered += 1;
          for (const g of s.statGains) {
            statBorrowCounts[g.stat].count += 1;
            statBorrowCounts[g.stat].sum += g.amount;
          }
          if (s.decision === 'pending') {
            resolveSettlementDecision(run, s.uid, 'take-new');
          }
        }
        finishSettlementToCamp(run);
      }

      if ((run.phase as string) === 'camp') {
        autoCampPolicy(run);
        departFromCamp(run);
      }
    }

    pRec.stageReached += run.phase === 'victory' ? runLength : run.stageIdx + 1;
    if (run.phase === 'victory') {
      fullClears += 1;
      pRec.clears += 1;
    }
  }

  console.log(`\n================ ${runLength} 战模式实战跑批（共 ${runsCount} 局，全 AI-v3 对抗） ================`);
  console.log(`整局通关率：${fullClears}/${runsCount} (${((fullClears / runsCount) * 100).toFixed(1)}%)`);
  console.log('\n各关难度曲线：');
  stagesAgg.forEach((a, i) => {
    const wr = a.played > 0 ? ((a.won / a.played) * 100).toFixed(1) : '0.0';
    const avgR = a.played > 0 ? (a.roundsSum / a.played).toFixed(1) : '0.0';
    const surv = a.played > 0 ? ((a.surviveRatioSum / a.played) * 100).toFixed(1) : '0.0';
    console.log(
      `  第 ${i + 1} 战 | 场次 ${String(a.played).padStart(2)} | 胜率 ${wr.padStart(5)}% | 均轮 ${avgR.padStart(4)} | 战后存活 ${surv.padStart(5)}% | 超时卡局 ${a.stalled}`,
    );
  });

  if (totalLoansSettled > 0) {
    console.log('\n借兵还将产出统计：');
    console.log(
      `  总计还兵 ${totalLoansSettled} 人次 | 大成功 ${gradeCounts.great} (${((gradeCounts.great / totalLoansSettled) * 100).toFixed(0)}%) | 战功 ${gradeCounts.solid} (${((gradeCounts.solid / totalLoansSettled) * 100).toFixed(0)}%) | 未达标 ${gradeCounts.none} (${((gradeCounts.none / totalLoansSettled) * 100).toFixed(0)}%) | 特性领悟率 ${((traitsOffered / totalLoansSettled) * 100).toFixed(0)}%`,
    );
    const statSummary = (Object.keys(statBorrowCounts) as StatKey[])
      .map((k) => {
        const rec = statBorrowCounts[k];
        const avg = rec.count > 0 ? (rec.sum / rec.count).toFixed(1) : '0';
        return `${STAT_LABELS[k]}:${rec.count}次(均+${avg})`;
      })
      .join(' | ');
    console.log(`  高数值借壳：${statSummary}`);
  }

  console.log('\n流派组合表现：');
  for (const [k, v] of pairStats.entries()) {
    const wr = ((v.clears / v.runs) * 100).toFixed(0);
    const avgSt = (v.stageReached / v.runs).toFixed(2);
    console.log(`  ${k.padEnd(32)} | 通关 ${v.clears}/${v.runs} (${wr.padStart(3)}%) | 均抵第 ${avgSt} 战`);
  }
}

runBatch(4, 20);
runBatch(3, 10);
