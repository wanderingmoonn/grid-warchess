/** 本机性能校验的固定样本。只用生成的局面，不读玩家存档、房间、聊天或令牌。 */
import { createMatch, DEFAULT_CONFIG } from '../../src/core/setup.ts';
import { refreshShadow } from '../../src/core/dark-turmoil-packs.ts';

const packs = ['war-economy', 'veterans', 'trench', 'conscription', 'blackout', 'fortress', 'fantasy', 'turn-order-comp',
  'last-stand', 'era-arms', 'seasons', 'space-age', 'cultivation', 'pack-contemporary', 'naval', 'air', 'dark-turmoil'];
const roster = ['militia', 'archer', 'scout', 'swordsman', 'pikeman', 'spearman', 'chariot', 'knight', 'rifleman', 'tank',
  'cannon', 'musket', 'musketman', 'crossbowman', 'lancer', 'infantry', 'longbowman', 'gatling', 'machine-gun', 'grenadier',
  'mortar', 'worker', 'lumberjack', 'artillery', 'bronze-swordsman', 'musketeer', 'catapult', 'iron-swordsman',
  'halberdier', 'heavy-cavalry', 'war-elephant', 'arquebusier', 'light-cavalry'];

export function playSample(size, fog = true) {
  if (size !== 16 && size !== 64) throw new Error('请选择常规 16 或压力 64');
  const s = createMatch({ ...DEFAULT_CONFIG, size, playerCount: 3, firstSide: 'A',
    aiSeats: ['C'], aiOpponent: false, aiAlly: false, aiLevel: 'advanced',
    expansionIds: size === 64 ? packs : [] }, 77711);
  s.fog = fog;
  const base = Object.fromEntries(['A', 'B', 'C'].map(k => [k, s.units.find(u => u.owner === k)]));
  if (size === 64) {
    const hero = base.A;
    hero.type = 'shadow-beast';
    hero.hp = s.unitTypes[hero.type].maxHp;
    const pool = roster.filter(id => s.unitTypes[id]);
    const occupied = new Set(s.units.map(u => u.y * size + u.x));
    for (let j = 0; s.units.length < 1037 && j < size * size; j++) {
      const i = j * 1399 % (size * size), x = i % size, y = (i - x) / size;
      if (occupied.has(i) || s.tiles[i].cityId || s.cities.some(c => Math.abs(c.x - x) + Math.abs(c.y - y) < 5)
          || Math.abs(hero.x - x) + Math.abs(hero.y - y) < 5) continue;
      const owner = j % 7 === 0 ? 'A' : j % 7 === 1 ? 'B' : 'C';
      const type = j % 89 === 2 ? 'blood-core' : j % 113 === 3 ? 'shadow-lord' : j % 173 === 6 ? 'imperial-stele'
        : owner !== 'C' ? pool[(j + j % 7 * 3) % pool.length] : j % 10 < 6 ? 'black-locust' : j % 10 < 8 ? 'shade' : 'shadow-beast';
      s.tiles[i].terrain = 'plain';
      s.units.push({ ...base[owner], type, moved: j % 4 === 1, acted: j % 11 === 4,
        hp: Math.max(1, s.unitTypes[type].maxHp - (j % 11 < 6 ? 0 : j % 25)), x, y, id: 'sample-' + j });
    }
    refreshShadow(s);
  }
  return s;
}

export function quantiles(samples) {
  if (!samples.length) return { count: 0 };
  const values = [...samples].sort((a, b) => a - b);
  const get = f => Math.round(values[Math.ceil(f * values.length) - 1] * 100) / 100;
  return { count: values.length, p50: get(.5), p95: get(.95), p99: get(.99), max: get(1) };
}
