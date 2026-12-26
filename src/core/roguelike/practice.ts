import { createMatch, DEFAULT_CONFIG } from '../setup.ts';
import { applyAction } from '../rules.ts';
import type { Action } from '../types.ts';
import { buildZoneLevel, zoneById } from './zones.ts';
import { emptyProfile } from './profile.ts';
import { stageAt } from './stages.ts';
import { deploySquadForRaid, settleRaidToProfile, swapGearBetweenUnits, withStarterSquad } from './stash.ts';
import { GEAR_SLOTS, itemById, padGear } from './items.ts';
import {
  deployRosterAtCity, evacReadiness, initRunner, MIN_EVAC_TURN, settleStage, updateActiveRaid,
  type RunnerCtx,
} from './runner.ts';

export type PracticeStep = 'camp' | 'loot' | 'gate' | 'home' | 'safe' | 'left' | 'wiped' | 'equipped';

/** 固定战区的一小段练习路线。不接收真实档案、随机数源或持久化回调。 */
export function createEvacPractice() {
  const seed = 11;
  const p = withStarterSquad(emptyProfile());
  const deployed = deploySquadForRaid(p, p.barracks.map(u => u.uid!), seed)!;
  const { run, profile } = deployed;
  const zone = zoneById(run.zoneId)!;
  const meta = stageAt(run.node).meta;
  const ctx: RunnerCtx = {
    run, stageIndex: run.node, expectedTurns: meta.expectedTurns, evacTurns: meta.evacTurns, playerSeat: 'A',
  };
  let board = createMatch({
    ...DEFAULT_CONFIG, level: buildZoneLevel(zone, seed, []), extractZoneId: zone.id, startEra: zone.era,
    noIncome: true, citySize: 2, firstSide: 'A',
  }, seed);
  const city = board.cities.find(c => c.owner === 'A')!;
  // 固定首箱、留一段无遮挡的平路，练习期间守军原地待命。
  const gate = { x: city.x + city.size - 1, y: city.y };
  const chest = { x: gate.x + 1, y: gate.y, tier: 1 as const };
  board.units = board.units.filter(u => u.owner !== 'A' && Math.abs(u.x - gate.x) + Math.abs(u.y - gate.y) > 4);
  board.tiles[chest.y * board.w + chest.x] = { terrain: 'plain', cityId: null };
  board.lootOwner = 'A';
  board.lootKeys = 0;
  board.drops = [];
  board.chests = [chest];
  deployRosterAtCity(board, run.roster, 'A');
  const carrier = board.units.find(u => u.owner === 'A' && u.x === gate.x && u.y === gate.y)!;
  const archer = run.roster.find(u => u.type === 'archer')!;
  run.activeRaid = updateActiveRaid(board, board, initRunner(), ctx);

  function order(action: Action) {
    const result = applyAction(board, action);
    if (!result.ok) throw new Error(result.reason);
    run.activeRaid = updateActiveRaid(board, result.state, run.activeRaid!.snap, ctx);
    board = result.state;
  }

  let step: PracticeStep = 'camp';
  let item = '';
  let outcome: ReturnType<typeof settle> | undefined;
  function settle(wiped: boolean) {
    const final = wiped ? { ...board, units: board.units.filter(u => u.owner !== 'A'), winner: 'B' as const } : board;
    const result = settleStage(final, run.activeRaid!.snap, ctx);
    const camp = settleRaidToProfile(profile, result, !result.summary.extracted ? 'wiped' : result.halfDone ? 'abandon' : 'clear');
    return { camp, result };
  }
  function view() {
    const ready = evacReadiness(board, 'A');
    const carriedBy = outcome?.camp.barracks.find(u => u.gear?.includes(item));
    return {
      step, item, gate, chest, turn: board.turn, ready, bagSize: GEAR_SLOTS,
      zone: zone.name, keys: board.lootKeys ?? 0, size: run.roster.length,
      result: outcome && {
        returned: outcome.camp.barracks.length, lost: outcome.camp.fallen.length,
        gold: outcome.camp.gold, keys: outcome.camp.keys,
        exp: Object.values(outcome.result.expGainByUid).reduce((sum, n) => sum + n, 0),
        refund: outcome.result.summary.extracted ? outcome.result.refund : 0,
        holder: carriedBy?.type, permits: outcome.camp.permits.length,
      },
    };
  }
  function advance(to: PracticeStep) {
    if (step === 'camp' && to === 'loot') {
      order({ type: 'MOVE', unitId: carrier.id, x: chest.x, y: chest.y });
      item = run.activeRaid!.unitGear?.[carrier.id]?.find(id => id && itemById(id)) ?? '';
      if (!item) throw new Error('练习箱未能装入背囊');
    } else if (step === 'loot' && to === 'gate') {
      // 跳过等待与敌军的空回合。逐次使用对局的换手规则。
      for (let i = 0; i < MIN_EVAC_TURN + 2 && (board.turn < MIN_EVAC_TURN || board.current !== 'A'); i++)
        order({ type: 'END_TURN' });
    } else if (step === 'gate' && to === 'home') {
      order({ type: 'MOVE', unitId: carrier.id, ...gate });
    } else if ((step === 'gate' && to === 'left') || (step === 'home' && to === 'safe')) {
      if (!evacReadiness(board, 'A').ok) return view();
      outcome = settle(false);
    } else if ((step === 'gate' || step === 'home') && to === 'wiped') {
      outcome = settle(true);
    } else if (step === 'safe' && to === 'equipped' && outcome) {
      const unit = outcome.camp.barracks.find(u => u.uid === carrier.rosterUid)!;
      const slot = padGear(unit.gear).indexOf(item);
      const changed = swapGearBetweenUnits(outcome.camp, unit.uid!, slot, archer.uid!, 0);
      if (changed === outcome.camp) return view();
      outcome.camp = changed;
    } else return view();
    step = to;
    return view();
  }
  return { view, advance };
}
