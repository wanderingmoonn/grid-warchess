/**
 * 同图换先后手。node --experimental-strip-types scripts/probe-campaign-styles.mjs 121605 1 tactic 60
 * 最后可选填另一份工程的 src/core 目录，便于用同一套规则复测旧决策。
 * 每行是一局。开局类别读当时的决策记录，升代、分兵攻城和反攻只认实际行动。
 */
import { strict as assert } from 'node:assert';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { DEFAULT_CONFIG, createMatch } from '../src/core/setup.ts';
import { engineForAi } from '../src/core/ai-meta.ts';
import { applyAction, incomeOf } from '../src/core/rules.ts';
import { finishGame } from './lib/campaign-run.mjs';

const [first = '121605', count = '1', level = 'tactic', limit = '60', core] = process.argv.slice(2);
assert(['basic', 'tactic', 'advanced'].includes(level));
assert([first, count, limit].every(x => Number.isSafeInteger(+x) && +x > 0));
const engine = engineForAi({ level, brain: 'script' }) === 'v3' ? 'ai-v3.ts' : 'ai.ts';
const { aiNextAction } = await import(core ? pathToFileURL(resolve(core, engine)).href : '../src/core/' + engine);

for (let seed = +first; seed < +first + +count; seed++) {
  let map;
  for (const firstSide of ['A', 'B']) for (const river of [false, true]) {
    const config = {
      ...DEFAULT_CONFIG, size: 16, startEra: 2, playerCount: 2, aiOpponent: true,
      aiLevel: level, aiBrain: 'script', aiSeats: ['A', 'B'], firstSide, ...(river ? { campaignV2: true } : {}),
    };
    const game = createMatch(config, seed);
    const shape = [game.tiles, game.cities, game.units.map(u => [u.owner, u.type, u.x, u.y])];
    if (map) assert.deepEqual(shape, map);
    else map = structuredClone(shape);
    const actions = [], opening = {};
    let accepted = 0;
    const report = finishGame(game, actions, +limit * 2, (s, budget, rejected) => {
      assert(!rejected.size, '出现被拒指令，请用相同种子定位');
      const a = aiNextAction(s, budget, rejected);
      if (s.round === 1) opening[s.current] ??= s.aiFocus?.[s.current]?.campaign?.aim ?? null;
      if (a && a.type !== 'END_TURN') accepted++;
      return a;
    });
    let s = createMatch(config, seed), turn = null, fall = null, reclaimed = null, deficit = null;
    const upgrades = {}, buys = { A: [], B: [] }, sieges = { A: [], B: [] };
    let fight = null, joint = false, twoFronts = false, counter = false;
    const cities = p => s.cities.filter(c => !c.ruined && c.owner === p).length;
    for (const { by, ...a } of actions) {
      assert.equal(s.current, by);
      if (turn !== s.turn) {
        turn = s.turn;
        const other = by === 'A' ? 'B' : 'A';
        if (!deficit && s.round >= 4 && cities(by) > 0 && cities(by) < cities(other) &&
            incomeOf(s, by) < incomeOf(s, other)) deficit = { by, round: s.round };
      }
      const result = applyAction(s, a);
      assert(result.ok, result.reason);
      const next = result.state;
      if (a.type === 'UPGRADE') upgrades[by] ??= s.round;
      if (a.type === 'RECRUIT' && s.round === 1) buys[by].push(a.unitType);
      if (a.type === 'ATTACK' || a.type === 'SIEGE') fight ??= s.round;
      if (a.type === 'SIEGE') {
        const last = sieges[by];
        if (last.some(x => x.round === s.round && x.city === a.cityId && x.unit !== a.unitId)) joint = true;
        if (last.some(x => s.round - x.round <= 2 && x.city !== a.cityId)) twoFronts = true;
        last.push({ round: s.round, city: a.cityId, unit: a.unitId });
        if (deficit?.by === by && s.round - deficit.round < 6) counter = true;
      }
      if (!fall) {
        const city = s.cities.find(c => !c.ruined && c.owner && c.owner === c.originOwner &&
          next.cities.some(t => t.id === c.id && t.ruined));
        if (city) fall = { by: city.owner, city: city.id, round: s.round };
      } else if (next.cities.some(c => c.id === fall.city && c.owner === fall.by && !c.ruined)) {
        reclaimed ??= s.round;
      }
      s = next;
    }
    assert.equal(accepted, actions.filter(x => x.type !== 'END_TURN').length);
    assert.equal(s.winner ?? null, report.winner ?? null);
    console.log(JSON.stringify({ seed, firstSide, river, level, opening, buys, upgrades, fight, joint, twoFronts,
      fall, reclaimed, deficit, counter, accepted, winner: s.winner ?? null }));
  }
}
