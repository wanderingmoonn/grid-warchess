/**
 * 复核战役里的采购与执行。命令 node --experimental-strip-types scripts/probe-field-orders.mjs
 * 只改变地形、守军或预算。A 方走正式 AI，B 方不主动下令，反击、收入、轮次均由规则引擎结算。
 * 这是定点观察，不参与常规胜率比较。每行输出一组场景，可将场景名作为参数筛选。
 */
import { strict as assert } from 'node:assert';
import { pathToFileURL } from 'node:url';
import { DEFAULT_BUDGET, aiStepCap, engineForAi } from '../src/core/ai-meta.ts';
import { boardOf, EARTH, idxOn } from '../src/core/board.ts';
import { applyAction, cloneState, movePower, reachableTiles, refreshMemory } from '../src/core/rules.ts';
import { paintCity, place } from './probe-unit-arena.mjs';
import { sample } from './probe-unit-boundaries.mjs';
import { loadAi } from './probe-unit-tactics.mjs';

const studies = {
  gate: ['anc_ram', 'near', 'camp', 'far', 'blocked', 'alone', 'column', 'ridge', 'worn', 'barrage', 'last', 'fragile', 'battery'],
  raid: ['thief', 'opportunity', 'flank', 'beside', 'empty', 'armored'],
  ferry: ['ferry', 'cross', 'bridge', 'empty', 'blocked', 'return', 'landed', 'ambush', 'intact', 'exposed'],
  galleon: ['nv_galleon', 'sea', 'shore', 'bay', 'cargo'],
  bombard: ['nv_battleship', 'shore', 'save', 'alone', 'bay', 'danger'],
  repair: ['nv_repair_ship', 'pair', 'healthy', 'single', 'follow', 'critical', 'scratch', 'isolated', 'stranded', 'depart', 'gun'],
  speed: ['nv_oiler', 'pair', 'short', 'follow', 'counter', 'close', 'lake', 'hidden', 'spent'],
};
export const scenarios = Object.entries(studies).flatMap(([group, [, ...variants]]) =>
  variants.map(variant => group + '-' + variant));

export function fieldScene(name, level = 'tactic') {
  assert(scenarios.includes(name), name);
  const [group, variant] = name.split('-');
  const [id] = studies[group];
  const s = cloneState(sample(sample(6).unitTypes[id].era));
  s.config = { ...s.config, aiLevel: level };
  for (const seat of s.seats) seat.controller = { kind: 'ai', level, engine: engineForAi({ level }) };
  s.players.A.gold = s.unitTypes[id].cost;
  s.players.B.gold = 500;
  s.log = [];
  const [home, goal] = s.cities;
  const tile = (x, y) => boardOf(s, EARTH).tiles[idxOn(s, EARTH, x, y)];
  const fill = (x, y, right, bottom, terrain) => {
    for (let j = y; j <= bottom; j++) for (let i = x; i <= right; i++) {
      boardOf(s, EARTH).tiles[idxOn(s, EARTH, i, j)] = { terrain, cityId: null };
    }
  };
  fill(0, 0, 19, 19, 'plain');
  home.x = 2;
  home.y = goal.y = 8;
  goal.x = 16;
  const own = (type, x, y) => place(s, type, 'A', x, y);
  const enemy = (type, x, y) => place(s, type, 'B', x, y);
  if (group === 'gate') {
    const column = ['column', 'ridge', 'worn', 'barrage', 'last', 'fragile', 'battery'].includes(variant);
    goal.x = column ? 8 : variant === 'far' ? 12 : variant === 'camp' ? 11 : 6;
    if (column) {
      // 让前锋单独难以速破的高一时代城市承担目标，留出实际观察抵城的时间。
      const { era, hp, maxHp, armor } = sample(2).cities[1];
      Object.assign(goal, { era, hp, maxHp, armor });
    }
    if (variant !== 'alone') {
      const guard = own(variant === 'battery' ? 'archer' : 'spearman', column ? 5 : goal.x - 1, 9);
      if (variant === 'fragile') guard.hp = 1;
    }
    if (variant === 'last') home.hp = Math.floor(home.maxHp / 3);
    if (variant === 'ridge') fill(6, 0, 6, 19, 'mountain');
    if (variant === 'worn') goal.hp = 1;
    if (variant === 'barrage') {
      enemy('anc_ballista', 7, 7);
      own('anc_watchtower', 6, 6);
    }
    if (variant === 'camp') own('camp', 7, 8);
    if (variant === 'blocked') fill(4, 7, 4, 10, 'mountain');
  } else if (group === 'raid') {
    goal.x = 15;
    if (variant === 'empty') s.players.B.gold = 0;
    if (variant === 'armored') goal.armor = sample(6).cities[0].armor;
    if (variant === 'flank') {
      s.players.A.gold = 0;
      s.fog = true;
      own(id, 7, 8);
      for (let x = 7; x <= 15; x += 2) tile(x, 6).terrain = 'forest';
      own('anc_watchtower', 17, 7);
      enemy('archer', 10, 9);
    }
    if (variant === 'beside') {
      s.players.A.gold = 0;
      own(id, 14, 9);
      enemy('militia', 14, 10);
    }
  } else if (group === 'ferry') {
    fill(4, 0, 6, 19, 'water');
    goal.x = 12;
    if (variant === 'bridge') for (let x = 4; x <= 6; x++) tile(x, 10).bridge = { source: 'map' };
    if (variant === 'blocked' || variant === 'return') fill(7, 0, 7, 19, 'mountain');
    if (['ambush', 'intact', 'exposed'].includes(variant)) {
      // 船靠岸才发现弓手。只在船会沉、岸上的乘员有望存活时冒险卸载。
      s.players.A.gold = 0;
      const boat = own(id, 6, 8);
      boat.moved = true;
      if (variant !== 'intact') boat.hp = 1;
      const soldier = own('spearman', 3, 10);
      s.units.pop();
      boat.cargo = [{ ...soldier, x: 4, y: 8, hp: variant === 'exposed' ? 1 : soldier.hp }];
      enemy('archer', 8, 8);
    } else if (variant === 'return') {
      s.players.A.gold = 0;
      const boat = own(id, 6, 8);
      const soldier = own('spearman', 3, 10);
      s.units.pop();
      boat.cargo = [{ ...soldier, x: 4, y: 8 }];
    } else if (variant !== 'empty') {
      const soldier = own('spearman', 3, 10);
      if (variant === 'landed') {
        soldier.ferryBoostTurn = s.turn - s.seats.length;
        own(id, 4, 10);
        s.players.A.gold = 0;
      }
    }
  } else {
    fill(4, 4, 15, 14, 'water');
    if (variant === 'bay') fill(7, 4, 15, 14, 'plain');
    if (group === 'bombard') {
      if (variant !== 'alone') own('nv_frigate', 6, 9);
      if (variant === 'danger') enemy('nv_heavy_cruiser', 5, 8);
      if (variant === 'save' || variant === 'danger') s.players.A.gold -= 6;
    }
    if (group === 'repair' && ['critical', 'scratch', 'isolated', 'stranded', 'depart', 'gun'].includes(variant)) {
      home.y = 9;
      goal.y = 1;
      const flagship = own('nv_battleship', 5, 9);
      flagship.hp = variant === 'scratch' ? flagship.hp - 1 : Math.floor(flagship.hp / 2);
      if (variant === 'isolated') {
        s.fog = true;
        flagship.hp = 1;
      }
      if (variant === 'stranded') flagship.stranded = true;
      if (variant === 'depart' || variant === 'gun') {
        const def = s.unitTypes[flagship.type];
        const x = flagship.x + def.range + (variant === 'depart' ? def.move : 0);
        fill(x, 9, x, 9, 'plain');
        fill(x, 6, x, 6, 'plain');
        enemy('ct_howitzer', x, 9);
        own('anc_watchtower', x, 6);
      }
    } else if (group === 'speed' && ['counter', 'close', 'lake', 'hidden', 'spent'].includes(variant)) {
      home.y = 9;
      goal.y = 1;
      const flagship = own('nv_battleship', 5, 9);
      const def = s.unitTypes[flagship.type];
      const x = flagship.x + def.range + def.move + Number(variant !== 'close');
      fill(x, 9, x, 9, 'plain');
      enemy('ct_howitzer', x, 9);
      if (variant === 'spent') flagship.moved = true;
      if (variant === 'lake') fill(7, 4, 7, 14, 'mountain');
      fill(x, 6, x, 6, 'plain');
      if (variant === 'hidden') s.fog = true;
      else own('anc_watchtower', x, 6);
    } else if (group === 'repair' || group === 'speed') {
      home.y = 9;
      goal.y = 7;
      goal.x = variant === 'short' ? 14 : 15;
      const front = own('nv_frigate', 5, 9);
      const wing = own('nv_frigate', 4, 8);
      if (group === 'repair' && variant !== 'healthy') {
        front.hp -= 20;
        if (variant !== 'single') wing.hp -= 10;
      }
      if (variant === 'follow') {
        own(id, 6, 11);
        s.players.A.gold = 0;
        if (group === 'repair') front.moved = wing.moved = true;
      }
    }
    if (variant === 'sea') {
      goal.x = 17;
      goal.y = 1;
      enemy('nv_galley', 12, 7);
      own('anc_watchtower', 12, 3);
    }
    if (variant === 'cargo') {
      fill(4, 0, 7, 19, 'water');
      own('spearman', 3, 10);
      own(id, 4, 9);
      enemy('militia', 5, 15);
      s.players.A.gold = 0;
    }
  }
  // 远离试验区的留守兵避免初始空军队触发全灭。
  enemy('militia', 18, 18);
  for (const c of s.cities) paintCity(s, c);
  for (const entry of Object.values(s.memory)) entry.known = [];
  refreshMemory(s);
  return s;
}

function step(s, a) {
  const r = applyAction(s, a, s.current);
  assert.ok(r.ok, JSON.stringify(a) + ' ' + r.reason);
  return r.state;
}

export async function inspectOrders(name, level, observe = () => {}) {
  const next = await loadAi(level);
  let s = fieldScene(name, level);
  const target = studies[name.split('-')[0]][0];
  const events = [];
  const fleet = () => s.units.filter(u => ['nv_frigate', 'nv_battleship'].includes(u.type) && u.owner === 'A').map(u => u.hp);
  const health = [fleet()];
  observe(s);
  for (let turn = 1; turn <= 5 && !s.winner; turn++) {
    const budget = { ...DEFAULT_BUDGET };
    const limit = aiStepCap(s);
    for (let i = 0; i < limit && !s.winner; i++) {
      const action = next(s, budget);
      if (!action || action.type === 'END_TURN') break;
      assert(i + 1 < limit, name + ' 行动次数触顶');
      const unit = s.units.find(u => u.id === action.unitId);
      const after = step(s, action);
      events.push({
        turn, actor: action.unitType ?? unit?.type, loot: action.type === 'SIEGE'
          ? after.players.A.gold - s.players.A.gold : 0, ...action,
      });
      if (action.type === 'RECRUIT') budget.recruited++;
      if (action.type === 'UPGRADE') budget.upgraded++;
      s = after;
      observe(s, events.at(-1));
    }
    if (!s.winner) s = step(s, { type: 'END_TURN' });
    if (!s.winner) s = step(s, { type: 'END_TURN' });
    health.push(fleet());
  }
  return { name, level, target, events, health };
}

export function wolfDrill() {
  const s = cloneState(sample(4));
  const wolf = place(s, 'werewolf', 'A', 8, 8);
  const power = movePower(s, wolf);
  const reach = reachableTiles(s, wolf);
  const at = (gap) => idxOn(s, EARTH, wolf.x + gap, wolf.y);
  assert(reach.has(at(power)) && !reach.has(at(power + 1)));
  const after = step(s, { type: 'MOVE', unitId: wolf.id, x: wolf.x + power, y: wolf.y });
  const result = after.units.find(u => u.id === wolf.id);
  return { type: wolf.type, move: power, actual: result.x - wolf.x, hp: result.hp, gold: s.unitTypes[wolf.type].cost };
}

if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url) {
  console.log(JSON.stringify(wolfDrill()));
  const selected = process.argv.slice(2);
  for (const level of ['tactic', 'advanced']) {
    for (const name of selected.length ? selected : scenarios) {
      console.log(JSON.stringify(await inspectOrders(name, level)));
    }
  }
}
