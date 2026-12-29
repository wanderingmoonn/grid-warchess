/**
 * 非城市出兵单列。专用生产、衍生兵和事件单位不混进城市购买率。
 * node --experimental-strip-types scripts/probe-unit-special.mjs
 */
import { strict as assert } from 'node:assert';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import {
  applyAction,
  canAttack,
  canStrike,
  cloneState,
  adoptContainmentSeat,
  unitInSightOf,
} from '../src/core/rules.ts';
import { defs, packs, place } from './probe-unit-arena.mjs';
import { troops, field, playField } from './probe-unit-duels.mjs';

export const special = defs.filter((d) => d.category === 'combat' && (d.summonedOnly || d.campOnly) && !d.legacy);

// 收容物生成后有独立势力，不得把换阵营误判为阵亡。只比较能否命中、能否一轮除掉和真实反伤。
export function anomaly(a, b, gap) {
  let s = cloneState(field(a, b, 'close', { gap }).s);
  const actor = s.units.find((t) => t.type === a.id && t.owner === 'A');
  const victim = s.units.find((t) => t.type === b.id && t.owner === 'B');
  const seat = adoptContainmentSeat(s, victim, undefined, b.id === 'chicken-egg' ? '@chicken-human' : undefined);
  assert(seat && victim.owner === seat);
  place(s, 'militia', 'B', 18, 17);
  const get = (id) => s.units.find((t) => t.id === id);
  let shots = 0,
    reason;
  while (
    get(actor.id) &&
    get(victim.id) &&
    canAttack(get(actor.id)) &&
    canStrike(s, get(actor.id), get(victim.id)) &&
    unitInSightOf(s, 'A', get(victim.id)) &&
    !s.winner
  ) {
    const r = applyAction(s, { type: 'ATTACK', unitId: actor.id, targetId: victim.id });
    if (!r.ok) {
      reason = r.reason;
      break;
    }
    s = r.state;
    shots++;
    assert(shots < 32);
  }
  const left = get(victim.id);
  return {
    a: a.id,
    gap,
    seat,
    shots,
    damage: victim.hp - (left?.hp ?? 0),
    lost: actor.hp - (get(actor.id)?.hp ?? 0),
    gone: !left,
    reason,
  };
}

export function specialTrial(d) {
  const producers = defs.filter((t) => t.produce?.units?.includes(d.id)).map((t) => t.id);
  if (packs[d.id] === 'containment') {
    return { id: d.id, producers, checks: troops.flatMap((a) => [1, 3].map((gap) => anomaly(a, d, gap))) };
  }
  const pool = troops.filter((a) => a.era === d.era || (d.era >= 7 && a.era === 6));
  const matches = pool.map((a) => {
    const row = { b: a.id };
    for (const mode of ['close', 'far', 'cover']) {
      const first = playField(d, a, mode);
      const second = playField(a, d, mode);
      row[mode] = [first.result, -second.result];
      if (first.blocks || second.blocks) (row.blocks ??= []).push(...(first.blocks ?? []), ...(second.blocks ?? []));
    }
    return row;
  });
  return { id: d.id, producers, matches };
}
if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  for (const d of special) console.log(JSON.stringify(specialTrial(d)));
}
