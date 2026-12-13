/** 单个无装备侦察兵，已知箱位。按全样本统计，阵亡、超时的收益记零。 */
import { aiNextAction } from '../src/core/ai.ts';
import { aiActionKey } from '../src/core/ai-meta.ts';
import { validateLevel } from '../src/core/level.ts';
import { earthW } from '../src/core/query.ts';
import { applyAction, attackableTargets, cityTiles, reachableTiles, refreshMemory } from '../src/core/rules.ts';
import { createMatch, DEFAULT_CONFIG } from '../src/core/setup.ts';
import type { Action, GameState } from '../src/core/types.ts';
import { placeGuards } from '../src/core/roguelike/loot-spots.ts';
import { emptyProfile } from '../src/core/roguelike/profile.ts';
import { bindRosterUnit, evacReadiness, initRunner, tickRaidEscalation, settleStage, updateActiveRaid } from '../src/core/roguelike/runner.ts';
import { createBarracksUnit, deploySquadForRaid } from '../src/core/roguelike/stash.ts';
import { bindZoneAiAnchors, buildZoneLevel, EXTRACT_ZONES, zoneChests, zoneScenario, zoneDistances, zonePassable, type ExtractZone } from '../src/core/roguelike/zones.ts';

type Point = { x: number; y: number };
const dist = (a: Point, b: Point) => Math.abs(a.x - b.x) + Math.abs(a.y - b.y);

function lootAction(s: GameState): Action | null {
  const u = s.units.find(v => v.owner === 'A')!;
  const targets = (s.chests ?? []).filter(c => c.tier === 1 || s.lootKeys);
  const retreat = (s.picked?.length ?? 0) >= 2 || u.hp <= s.unitTypes[u.type].maxHp / 2 || !targets.length;
  const goals = retreat ? cityTiles(s.cities[0]) : targets;
  const w = earthW(s);
  const pass = zonePassable(s);
  const blocked = new Set(s.units.filter(v => v.owner === 'B').map(v => v.y * w + v.x));
  const steps = zoneDistances(w, goals.filter(g => !blocked.has(g.y * w + g.x)), i => pass(i) && !blocked.has(i));
  const score = (p: Point) => steps[p.y * w + p.x];
  if (!u.moved) {
    const best = [...reachableTiles(s, u)].map(([k, cost]) => ({ x: k % w, y: Math.floor(k / w), cost }))
      .sort((a, b) => score(a) - score(b) || a.cost - b.cost || a.y - b.y || a.x - b.x)[0];
    if (best && score(best) < score(u)) return { type: 'MOVE', unitId: u.id, x: best.x, y: best.y };
  }
  const foe = attackableTargets(s, u).sort((a, b) => a.hp - b.hp)[0];
  return foe ? { type: 'ATTACK', unitId: u.id, targetId: foe.id } : null;
}

function raid(zone: ExtractZone, seed: number) {
  const profile = emptyProfile();
  profile.selectedZoneId = zone.id;
  profile.barracks = [createBarracksUnit('scout', 1)];
  profile.nextSerial = 2;
  const { run } = deploySquadForRaid(profile, [profile.barracks[0].uid!], seed)!;
  const ctx = { run, playerSeat: 'A' as const, stageIndex: 0, expectedTurns: 12, evacTurns: 2 };
  const checked = validateLevel(buildZoneLevel(zone, seed));
  if (!checked.ok) throw Error(checked.errors.join());
  let s = createMatch({ ...DEFAULT_CONFIG, level: checked.level, startEra: zone.era,
    extractZoneId: zone.id, noIncome: true, citySize: 2 }, seed);
  s.drops = [];
  s.lootOwner = 'A';
  s.lootKeys = (run.keys ?? 0) + zoneScenario(zone, seed).mutator.bonusKeys;
  s.chests = zoneChests(s, zone, seed);
  for (const g of placeGuards(s, s.chests, zone.era)) {
    s.units.push({ ...g, id: 'u' + s.nextUnitSeq++, owner: 'B', hp: s.unitTypes[g.type].maxHp,
      kills: 0, moved: true, acted: true, lootGuard: true });
  }
  const city = s.cities[0];
  city.maxHp *= 2;
  city.hp = city.maxHp;
  const r = run.roster[0];
  const bound = bindRosterUnit(s.unitTypes, { id: 'u' + s.nextUnitSeq++, owner: 'A', type: r.type,
    ...cityTiles(city)[0], hp: r.hp, kills: 0, moved: false, acted: false }, r);
  s.unitTypes = bound.types;
  s.units.push(bound.unit);
  bindZoneAiAnchors(s, zone);
  refreshMemory(s);
  let snap = initRunner();
  const sentries = s.units.filter(u => u.custom?.unitAiProfile === 'core:sentry');
  const patrols = s.units.filter(u => u.custom?.unitAiProfile === 'core:patrol');
  if (!sentries.length || !patrols.length) throw Error(zone.id + ' 缺警戒单位');
  const inBounds = (state: GameState) => state.units.every(u => {
    if (u.custom?.unitAiProfile !== 'core:sentry') return true;
    return dist(u, u.custom.aiHome as Point) <= Number(u.custom.aiLeash);
  });
  let waves = 0, safe = inBounds(s), patrolMoves = 0, steps = 0;
  const rejected = new Set<string>();
  while (s.turn <= 60 && !s.winner && s.units.some(u => u.owner === 'A' && u.hp > 0)) {
    if (s.current === 'A' && evacReadiness(s, 'A').ok) {
      const result = settleStage(s, snap, ctx);
      const loot = result.taken.reduce((n, unit) => n + (unit.gear?.filter(Boolean).length ?? 0), 0)
        + result.permits.length + result.surplus.length;
      const exp = Object.values(result.expGainByUid).reduce((a, b) => a + b, 0);
      return { turns: s.turn, safe, patrolMoves, waves, loot, exp, success: 1, timeout: 0 };
    }
    if (++steps > 100) throw Error(zone.id + ' 卡死 seed=' + seed);
    const action: Action = (s.current === 'A' ? lootAction(s) : aiNextAction(s, undefined, rejected)) ?? { type: 'END_TURN' };
    const result = applyAction(s, action);
    if (!result.ok) {
      const key = aiActionKey(action);
      if (s.current === 'A' || rejected.has(key)) throw Error(key + ' ' + result.reason);
      rejected.add(key);
      continue;
    }
    if (action.type === 'END_TURN') {
      steps = 0;
      rejected.clear();
    } else if (action.type === 'MOVE' && s.units.find(u => u.id === action.unitId)?.custom?.unitAiProfile === 'core:patrol') {
      patrolMoves++;
    }
    run.activeRaid = updateActiveRaid(s, result.state, snap, ctx);
    snap = run.activeRaid.snap;
    s = result.state;
    if (s.winner === 'A') s.winner = null;
    s.config.holdWinner = !s.units.some(u => u.owner === 'B' && !u.lootGuard && u.hp > 0);
    if (!s.winner && tickRaidEscalation(s, ctx).spawned.length) waves++;
    safe &&= inBounds(s);
  }
  return { turns: s.turn, safe, patrolMoves, waves, loot: 0, exp: 0, success: 0, timeout: Number(s.turn > 60) };
}

const rows = EXTRACT_ZONES.map(zone => {
  const games = Array.from({ length: 24 }, (_, i) => raid(zone, 101 + i));
  const scenarios = games.map((_, i) => zoneScenario(zone, 101 + i));
  const mean = (get: (g: typeof games[number]) => number) => games.reduce((n, g) => n + get(g), 0) / games.length;
  const percent = (n: number) => (100 * n).toFixed(1) + '%';
  const timeouts = games.filter(g => g.timeout).length;
  games.forEach((g, i) => {
    if (g.timeout || !g.safe || !g.patrolMoves) {
      console.error(zone.id, 101 + i, g);
      process.exitCode = 1;
    }
  });
  return { 战区: 'E' + zone.era, 尺寸: zone.size + '×' + zone.size, 局数: games.length,
    地貌数: new Set(scenarios.map(s => s.biome.id)).size, 局势数: new Set(scenarios.map(s => s.mutator.id)).size,
    追兵波数: games.reduce((n, g) => n + g.waves, 0),
    最少巡逻移动: Math.min(...games.map(g => g.patrolMoves)),
    平均回合: mean(g => g.turns).toFixed(2), 撤离率: percent(mean(g => g.success)),
    平均带出: mean(g => g.loot).toFixed(2), 平均个体经验: mean(g => g.exp).toFixed(2),
    守点未越绳: percent(mean(g => Number(g.safe))), 场均巡逻移动: mean(g => g.patrolMoves).toFixed(2), 超时: timeouts };
});
console.table(rows);
for (const row of rows) if (!row.追兵波数) throw Error(row.战区 + ' 未触发追兵');
