import { surfaceTerrain } from '../bridges.ts';
import { cityTiles } from '../city.ts';
import { hasFlag } from '../ability-registry.ts';
import type { LevelDef } from '../level.ts';
import { nextRandom } from '../rng.ts';
import type { Chest, GameState, Unit } from '../types.ts';
import { earthTiles } from '../query.ts';
import { isCultivatorUnit } from '../cultivation/identity.ts';
import { expForRank, totalHpBonusForRank } from '../cultivation/progression.ts';
import { occupiedUnitCells, placeChests } from './loot-spots.ts';
import {
  expeditionPoolForEra,
  garrisonThemesForEra,
  hasEraExpansion,
  normalizeExpeditionPacks,
  resolveUnitDef,
  type GarrisonTheme,
} from './packs.ts';

export interface ExtractZone {
  id: string;
  name: string;
  era: number;
  size: number;
  chestCount: number;
  deepRadius: number;
  guards: string[];
  permitPool: string[];
}

const DEFAULT_UNLOCKED_SET = new Set(['militia', 'archer', 'ge', 'scout']);

function zone(era: number, name: string, size: number, guards: string[]): ExtractZone {
  return {
    id: 'zone-e' + era, name, era, size, chestCount: Math.min(9, era + 3),
    deepRadius: Math.floor(size * 0.65), guards,
    permitPool: era === 1 ? [] : guards.filter(t => resolveUnitDef(t)?.category === 'combat'),
  };
}

export const EXTRACT_ZONES: readonly ExtractZone[] = [
  zone(1, '林间前哨', 16, ['militia', 'archer', 'ge', 'scout']),
  zone(2, '古道哨所', 18, ['spearman', 'longbow', 'knight', 'crossbow', 'miller']),
  zone(3, '火药要塞', 20, ['musketeer', 'mortar', 'halberdier', 'hussar', 'engineer']),
  zone(4, '工业焦土', 24, ['rifleman', 'mg', 'armoredcar', 'foreman']),
  zone(5, '钢铁战区', 32, ['commando', 'tank', 'artillery', 'hmg', 'crew']),
];

export const ERA6_ZONE: ExtractZone = zone(6, '信息高地', 32, []);
export const ERA7_ZONE: ExtractZone = zone(7, '装甲禁区', 32, []);
export const ERA8_ZONE: ExtractZone = zone(8, '聚变核心', 32, []);
const EXTRA_ZONES: readonly ExtractZone[] = [ERA6_ZONE, ERA7_ZONE, ERA8_ZONE];

/** 返回当前扩展配置下开放的全部战区（按已启用的高时代扩展动态追加 E6/E7/E8）。 */
export function extractZonesFor(enabledPacks?: readonly string[] | null): readonly ExtractZone[] {
  const out: ExtractZone[] = [...EXTRACT_ZONES];
  for (const z of EXTRA_ZONES) {
    if (hasEraExpansion(z.era, enabledPacks)) out.push(z);
  }
  return out;
}

export function zoneById(id?: string, enabledPacks?: readonly string[] | null) {
  const list = enabledPacks !== undefined ? extractZonesFor(enabledPacks) : [...EXTRACT_ZONES, ...EXTRA_ZONES];
  return list.find(z => z.id === id);
}

/** 战区可产出的常规作战兵种许可（不含英雄；E1 仅产出非默认解锁的扩展兵）。 */
export function zonePermitPool(z: ExtractZone, enabledPacks?: readonly string[] | null): string[] {
  const packs = normalizeExpeditionPacks(enabledPacks);
  if (!packs.length) return [...z.permitPool];
  const pool = expeditionPoolForEra(z.era, packs);
  return z.era === 1 ? pool.filter(id => !DEFAULT_UNLOCKED_SET.has(id)) : pool;
}

/** 战区可产出的英雄一次性招募许可（仅高危守卫箱掉落）。 */
export function zoneHeroPermitPool(z: ExtractZone, enabledPacks?: readonly string[] | null): string[] {
  const packs = normalizeExpeditionPacks(enabledPacks);
  if (!packs.length) return [];
  return expeditionPoolForEra(z.era, packs, { heroesOnly: true });
}

/** 汇总指定时代区间内所有战区可产出的常规作战兵种许可（去重，不含英雄）。 */
export function extractPermitsByEra(minEra = 2, maxEra = 5, enabledPacks?: readonly string[] | null): string[] {
  const out: string[] = [];
  const seen = new Set<string>();
  for (const z of extractZonesFor(enabledPacks)) {
    if (z.era < minEra || z.era > maxEra) continue;
    for (const id of zonePermitPool(z, enabledPacks)) {
      if (seen.has(id)) continue;
      seen.add(id);
      out.push(id);
    }
  }
  return out;
}

/** 未解锁单位权重 5，已解锁单位权重降为 1（下调 80% 出率）。 */
export function pickPermitWeighted(
  pool: readonly string[],
  unlocked: readonly string[] | undefined,
  seed: number,
): string | undefined {
  if (!pool.length) return undefined;
  const owned = new Set(unlocked ?? []);
  const weights = pool.map(id => (owned.has(id) ? 1 : 5));
  const total = weights.reduce((a, b) => a + b, 0);
  let target = (Math.abs(Math.trunc(seed)) >>> 0) % total;
  for (let i = 0; i < pool.length; i++) {
    target -= weights[i]!;
    if (target < 0) return pool[i];
  }
  return pool[0];
}

type Point = { x: number; y: number };
const dist = (a: Point, b: Point) => Math.abs(a.x - b.x) + Math.abs(a.y - b.y);
const point = ({ x, y }: Point) => ({ x, y });
const at = (i: number, n: number) => ({ x: i % n, y: Math.floor(i / n) });
const index = (p: Point, n: number) => p.y * n + p.x;

/** 生成关卡时还没有 GameState。先按方形占地核对边界，再转下标，避免越过右边界串到下一行。 */
function deploymentCells(p: Point, n: number, size: number): number[] {
  if (p.x < 0 || p.y < 0 || p.x + size > n || p.y + size > n) return [];
  return size === 1 ? [index(p, n)] : cityTiles({ ...p, size }).map(t => index(t, n));
}

export const ZONE_BIOMES = [
  { id: 'woodland', name: '密林伏击' }, { id: 'riverlands', name: '河谷渡口' },
  { id: 'highlands', name: '山地隘口' }, { id: 'wetlands', name: '沼泽群岛' },
  { id: 'ruins', name: '要塞残垣' }, { id: 'badlands', name: '荒原冲阵' },
] as const;

export const ZONE_MUTATORS = [
  { id: 'standard', name: '常规巡防', description: '标准守备与补给分布',
    chestDelta: 0, patrolDelta: 0, sentryDelta: 0, bonusKeys: 0, lootTierBonus: 0 },
  { id: 'rich', name: '物资富集', description: '额外增刷 2 个宝箱且深处品质提升',
    chestDelta: 2, patrolDelta: 0, sentryDelta: 0, bonusKeys: 0, lootTierBonus: 1 },
  { id: 'heavy', name: '重兵戒备', description: '增派 1 支巡逻队，高阶箱掉落品质提升',
    chestDelta: 0, patrolDelta: 1, sentryDelta: 0, bonusKeys: 0, lootTierBonus: 1 },
  { id: 'ambush', name: '林雾伏击', description: '掩体更密且多 1 名侧翼哨兵，开局附赠 +1 把战区钥匙',
    chestDelta: 1, patrolDelta: 0, sentryDelta: 1, bonusKeys: 1, lootTierBonus: 0 },
  { id: 'elite', name: '精锐据点', description: '战区深处出现精锐守卫，高阶箱产出更高稀有度装备',
    chestDelta: 1, patrolDelta: 0, sentryDelta: 1, bonusKeys: 0, lootTierBonus: 1 },
] as const;

function randomIndex(zone: ExtractZone, seed: number) {
  for (const c of zone.id) seed = Math.imul(seed ^ c.charCodeAt(0), 16777619);
  return (length: number) => {
    const r = nextRandom(seed);
    seed = r.seed;
    return Math.floor(r.value * length);
  };
}

function pickGarrisonTheme(zone: ExtractZone, seed: number, enabledPacks?: readonly string[] | null): GarrisonTheme {
  const themes = garrisonThemesForEra(zone.era, enabledPacks);
  if (!themes.length) {
    return { id: 'core', name: '常规守备军', packId: null, units: zone.guards.filter(t => resolveUnitDef(t)?.category === 'combat'), heroes: [] };
  }
  if (themes.length === 1) return themes[0]!;
  // 开启扩展后提高扩展主题权重（3:1），让玩家勾选扩展后能直观遇到对应主题守军。
  const weights = themes.map(t => (t.packId ? 3 : 1));
  const total = weights.reduce((a, b) => a + b, 0);
  const rand = randomIndex(zone, seed ^ 0x2c1b3c6d);
  let target = rand(total);
  for (let i = 0; i < themes.length; i++) {
    target -= weights[i]!;
    if (target < 0) return themes[i]!;
  }
  return themes[themes.length - 1]!;
}

export function zoneScenario(zone: ExtractZone, seed: number, enabledPacks?: readonly string[] | null) {
  const rand = randomIndex(zone, seed);
  const biome = ZONE_BIOMES[rand(ZONE_BIOMES.length)];
  const mutator = ZONE_MUTATORS[rand(ZONE_MUTATORS.length)];
  const spawnEdge = (['west', 'east', 'north', 'south'] as const)[rand(4)];
  const lateral = Math.floor(zone.size / 3) + rand(Math.floor(zone.size / 3) - 1);
  const offset = 2 + rand(2);
  const depth = spawnEdge === 'west' || spawnEdge === 'north' ? offset : zone.size - 3 - offset;
  const cityPos = spawnEdge === 'west' || spawnEdge === 'east' ? { x: depth, y: lateral } : { x: lateral, y: depth };
  const theme = pickGarrisonTheme(zone, seed, enabledPacks);
  const hasTheme = theme.packId !== null || garrisonThemesForEra(zone.era, enabledPacks).length > 1;
  const brief = `地貌：${biome.name} · 局势：${mutator.name}${hasTheme ? ` · 驻军：${theme.name}` : ''} — 搜集物资，返回己方城市撤离。`;
  return { biome, mutator, spawnEdge, cityPos, theme, brief };
}

type Scenario = ReturnType<typeof zoneScenario>;

/** 四邻距离场。不可达格保留 Infinity，建图、选岗和探针共用。 */
export function zoneDistances(n: number, starts: Point[], pass: (i: number) => boolean) {
  const steps = Array<number>(n * n).fill(Infinity);
  const queue = starts.map(p => index(p, n));
  for (const i of queue) steps[i] = 0;
  for (let k = 0; k < queue.length; k++) {
    const i = queue[k];
    for (const j of [i - n, i + n, i % n ? i - 1 : -1, i % n < n - 1 ? i + 1 : -1]) {
      if (steps[j] !== Infinity || !pass(j)) continue;
      steps[j] = steps[i] + 1;
      queue.push(j);
    }
  }
  return steps;
}

function connect(grid: string[], n: number, city: Point) {
  const land = (i: number) => grid[i] !== '~' && grid[i] !== '^';
  for (;;) {
    const steps = zoneDistances(n, [city], land);
    const i = steps.findIndex((d, j) => !isFinite(d) && land(j));
    if (i < 0) return;
    const p = at(i, n);
    let end = city;
    steps.forEach((d, j) => {
      if (isFinite(d) && dist(p, at(j, n)) < dist(p, end)) end = at(j, n);
    });
    while (dist(p, end)) {
      if (p.x !== end.x) p.x += Math.sign(end.x - p.x);
      else p.y += Math.sign(end.y - p.y);
      const j = index(p, n);
      if (!land(j)) grid[j] = grid[j] === '~' ? '=' : '.';
    }
  }
}

function terrain(n: number, { biome, mutator, spawnEdge, cityPos }: Scenario, rand: (length: number) => number) {
  const grid = Array<string>(n * n).fill('.');
  // 局部坐标 x 沿进军方向，y 沿侧翼。
  function put(x: number, y: number, tile: string) {
    if (x < 0 || x >= n || y < 0 || y >= n) return;
    if (spawnEdge === 'east' || spawnEdge === 'south') x = n - 1 - x;
    grid[spawnEdge === 'north' || spawnEdge === 'south' ? x * n + y : y * n + x] = tile;
  }
  const kind = biome.id;
  const mid = n / 2;
  const groves = kind === 'woodland' ? n : kind === 'badlands' ? 2 : mid;
  for (let i = 0; i < groves + (mutator.id === 'ambush' ? mid : 0); i++) {
    const x = rand(n), y = rand(n);
    for (let j = 0; j < mid; j++) put(x + rand(3) - 1, y + rand(3) - 1, 'f');
  }
  const phase = rand(8);
  const bend = (i: number) => Math.round(Math.sin((i + phase) / 3) * 1.5);
  if (kind === 'riverlands' || kind === 'highlands') {
    const river = kind === 'riverlands';
    const crossings = 2 + rand(2);
    const gaps = Array.from({ length: crossings }, (_, i) => Math.floor((i + 0.5) * n / crossings));
    for (let y = 0; y < n; y++) {
      const x = mid + 1 + bend(y);
      put(x + 1, y, rand(2) ? 'h' : 'f');
      if (rand(2)) put(x - 1, y, 'h');
      put(x, y, gaps.includes(y) ? (river ? '=' : '.') : river ? '~' : '^');
    }
  } else if (kind === 'wetlands') {
    for (let i = 0; i < mid / 2; i++) {
      const x = 4 + rand(n - 7), y = 2 + 4 * i;
      for (let dx = -2; dx <= 2; dx++) {
        for (let dy = -1; dy <= 1; dy++) {
          if (Math.abs(dx) + Math.abs(dy) <= 2 || rand(2)) put(x + dx, y + dy, dy ? '~' : '=');
        }
      }
    }
  } else if (kind === 'ruins') {
    for (let y = 3; y < n; y += 7) {
      const x = n - 5 - rand(3);
      for (let j = -2; j <= 2; j++) {
        if (j) put(x, y + j, '^');
        put(x + 2 + j, y - 2, j ? '^' : 'h');
        put(x + 2 + j, y + 2, j ? 'h' : '.');
      }
    }
  } else {
    for (let x = 0; x < n; x++) {
      for (const y of [mid - 4, mid + 4]) put(x, y + bend(x), 'h');
      put(x, mid + bend(x), '.');
      if (kind === 'badlands') for (const y of [1, n - 2]) put(x, y, '.');
    }
  }
  for (let y = -1; y <= 3; y++) for (let x = -1; x <= 3; x++) {
    grid[index({ x: cityPos.x + x, y: cityPos.y + y }, n)] = '.';
  }
  connect(grid, n, cityPos);
  return grid;
}

function distanceRatio(city: Point, n: number, size = 2) {
  const center = { x: city.x + (size - 1) / 2, y: city.y + (size - 1) / 2 };
  const max = Math.max(center.x, n - 1 - center.x) + Math.max(center.y, n - 1 - center.y);
  return (p: Point) => dist(p, center) / max;
}

/**
 * 战区外围（巡逻队 / 追猎手 / 第 1 波预警增援）使用的上一时代作战兵池。
 * - E1 直接使用本时代池；
 * - E2+ 常规守军取原版 `era - 1`；扩展主题优先取同扩展 `era - 1`，缺位时回退原版或已启用扩展的 `era - 1`；
 * - 修真走「境界分层」路线，保留主题池并通过初始境界区分内外（见 `initEnemyCultivatorRealm`）。
 */
function outerGuardPool(
  zone: ExtractZone,
  theme: GarrisonTheme,
  activePacks: readonly string[],
  fallback: readonly string[],
): string[] {
  if (zone.era <= 1 || theme.packId === 'cultivation') return [...fallback];
  const prevEra = zone.era - 1;
  if (theme.packId) {
    const samePack = expeditionPoolForEra(prevEra, activePacks, { packId: theme.packId });
    if (samePack.length) return samePack;
  }
  const corePrev = expeditionPoolForEra(prevEra, activePacks, { packId: 'core' });
  if (corePrev.length) return corePrev;
  const anyPrev = expeditionPoolForEra(prevEra, activePacks);
  return anyPrev.length ? anyPrev : [...fallback];
}

export function buildZoneLevel(zone: ExtractZone, seed: number, enabledPacks?: readonly string[] | null): LevelDef {
  const { size: n, name, id, era } = zone;
  const activePacks = normalizeExpeditionPacks(enabledPacks);
  const scenario = zoneScenario(zone, seed, activePacks);
  const { cityPos, brief, mutator, theme } = scenario;
  const guards = theme.packId ? theme.units : (zone.guards.length ? zone.guards : theme.units);
  const combatGuards = guards.filter(t => resolveUnitDef(t)?.category === 'combat');
  const effectiveGuards = combatGuards.length ? combatGuards : theme.units;
  const outerGuards = outerGuardPool(zone, theme, activePacks, effectiveGuards);
  const rand = randomIndex(zone, seed ^ 0x51ed270b);
  const grid = terrain(n, scenario, rand);
  const ratio = distanceRatio(cityPos, n);
  const patrols = (era >= 3 ? 2 : 1) + mutator.patrolDelta;
  const count = era + 2 + mutator.patrolDelta + mutator.sentryDelta;
  // 极密林地也要给三段留出足够的落点，必要时只清林丘，不改变水路和山口。
  for (const [lo, hi] of [[0.25, 0.43], [0.48, 0.65], [0.70, 0.94]]) {
    const band = grid.flatMap((t, i) => {
      const d = ratio(at(i, n));
      return d >= lo && d <= hi && '.fh'.includes(t) ? [i] : [];
    });
    let needed = 2 * count + 4 - band.filter(i => grid[i] === '.').length;
    for (const i of band) {
      if (needed <= 0) break;
      if (grid[i] !== '.') { grid[i] = '.'; needed--; }
    }
  }
  const pool = grid.flatMap((t, i) => t === '.' ? [at(i, n)] : []);
  // 给巡逻兵留一条至少四步的直道，避免后放的守军封住狭岸。
  const reserved = new Set<number>();
  function route(p: Point) {
    for (const delta of [n, -n, 1, -1]) {
      const cells = [1, 2, 3, 4].map(k => index(p, n) + k * delta);
      if (dist(p, at(cells[3], n)) !== 4 || grid[cells[3]] !== '.') continue;
      if (cells.every(i => !reserved.has(i) && '.fh='.includes(grid[i]) && ratio(at(i, n)) >= 0.25)) return cells;
    }
    return [];
  }
  let longRangeCount = 0;
  const deploy = Array.from({ length: count }, (_, i) => {
    const patrol = i < patrols;
    const candidates = pool.filter(p => patrol ? ratio(p) >= 0.38 && ratio(p) <= 0.68
      : ratio(p) >= 0.65 && ratio(p) <= 0.95);
    const open = candidates.filter(p => !reserved.has(index(p, n)) && (!patrol || route(p).length));
    const options = open.length ? open : candidates;
    const flank = mutator.id === 'ambush' && i === count - 1;
    const side = scenario.spawnEdge === 'west' || scenario.spawnEdge === 'east' ? 'y' : 'x';
    let pos = flank ? options.reduce((a, b) => Math.abs(a[side] - n / 2) > Math.abs(b[side] - n / 2) ? a : b)
      : options[rand(options.length)];
    const elite = mutator.id === 'elite' && i === count - 1;
    // 外围巡逻使用上一时代作战池，深处哨兵保留本时代主力（且超远程炮兵单图最多 1 台）。
    let types = patrol ? outerGuards : guards;
    if (!patrol && !elite && longRangeCount >= 1) {
      const filtered = types.filter(t => (resolveUnitDef(t)?.range ?? 1) < 6);
      if (filtered.length) types = filtered;
    }
    // 英雄不进常规巡逻，仅在「精锐据点」局势作为战区深处首领出现。
    let type = elite
      ? (theme.heroes.length
        ? theme.heroes[rand(theme.heroes.length)]!
        : effectiveGuards.reduce((a, b) => (resolveUnitDef(a)?.atk ?? 0) >= (resolveUnitDef(b)?.atk ?? 0) ? a : b))
      : types[rand(types.length)]!;
    // 保持抽兵与抽位置的随机序列。大机体放不下时先在原防区内就近挪位。
    const size = resolveUnitDef(type)?.footprint ?? 1;
    if (size > 1) {
      const fits = (p: Point) => {
        const cells = deploymentCells(p, n, size);
        return cells.length > 0 && cells.every(k => !reserved.has(k) && '.fh='.includes(grid[k]));
      };
      if (!fits(pos)) {
        const nearby = options.filter(fits);
        const alternatives = nearby.length ? nearby : pool.filter(p => ratio(p) >= 0.38 && fits(p));
        if (alternatives.length) {
          pos = alternatives.reduce((a, b) => dist(pos, b) < dist(pos, a) ? b : a);
        } else {
          // 整个防区无处落脚时用同一兵池的单格守军补位。
          type = types.find(t => (resolveUnitDef(t)?.footprint ?? 1) === 1) ?? type;
        }
      }
    }
    for (const cell of deploymentCells(pos, n, resolveUnitDef(type)?.footprint ?? 1)) reserved.add(cell);
    if (patrol) for (const k of route(pos)) reserved.add(k);
    pool.splice(pool.indexOf(pos), 1);
    if (!patrol && (resolveUnitDef(type)?.range ?? 1) >= 6) longRangeCount++;
    return { ...pos, type, aiProfile: patrol ? 'core:patrol' : 'core:sentry', aiAutonomy: 1 };
  });
  const fast = [...outerGuards]
    .sort((a, b) => (resolveUnitDef(b)?.move ?? 0) - (resolveUnitDef(a)?.move ?? 0));
  for (let i = 0; i < (era >= 3 ? 2 : 1); i++) {
    const options = pool.filter(p => ratio(p) >= 0.50 && ratio(p) <= 0.85 && !reserved.has(index(p, n)));
    const pos = options[rand(options.length)];
    pool.splice(pool.indexOf(pos), 1);
    deploy.push({ ...pos, type: fast[i % fast.length]!, aiProfile: 'core:hunter', aiAutonomy: 1 });
  }
  const rows = Array.from({ length: n }, (_, y) => grid.slice(y * n, y * n + n).join(''));
  return {
    id: 'level:' + id, version: 1, name, brief,
    map: { id: 'map:' + id, name, w: n, h: n, rows, citiesA: [cityPos], citiesB: [], source: 'user' },
    seats: { count: 2, ai: ['B'] },
    deploy: { A: [], B: deploy },
    setup: { startEra: era }, ai: { pressure: 1 },
    ...(activePacks.length ? { expansions: { require: activePacks } } : {}),
  };
}

export function zonePassable(state: GameState) {
  const tiles = earthTiles(state);
  return (i: number) => ['plain', 'forest', 'hill', 'bridge', 'city'].includes(surfaceTerrain(tiles[i]));
}

export function zoneChests(state: GameState, zone: ExtractZone, seed: number): Chest[] {
  const { size: n } = zone;
  const city = state.cities.find(c => c.owner === 'A')!;
  const ratio = distanceRatio(city, n, city.size);
  const steps = zoneDistances(n, [city], zonePassable(state));
  const pool = placeChests(state, n * n, seed).filter(p => isFinite(steps[index(p, n)]));
  const count = zone.chestCount + zoneScenario(zone, seed).mutator.chestDelta;
  const chests: Chest[] = [];
  const deepStart = Math.ceil(count / 2) + 1;
  const sentries = state.units.filter(u => u.custom?.unitAiProfile === 'core:sentry');
  for (let i = 0; i < count; i++) {
    const [lo, hi] = i < 2 ? [0.22, 0.46] : i < deepStart ? [0.46, 0.72] : [0.68, 0.98];
    const band = pool.filter(p => ratio(p) >= lo && ratio(p) <= hi);
    const spaced = (gap: number) => band.filter(p => chests.every(c => dist(p, c) >= gap));
    const options = spaced(3);
    const choices = options.length ? options : spaced(2);
    const guard = sentries[i - 3];
    const chest = (guard && choices.find(p => dist(p, guard) <= 3)) ?? choices[0] ?? band[0];
    pool.splice(pool.indexOf(chest), 1);
    const guarded = i >= deepStart && (i === count - 1 || i >= 5);
    chest.tier = i < 2 || (i === 2 && count > 4) ? 1 : guarded ? 3 : 2;
    chests.push(chest);
  }
  return chests;
}

/** 敌方修真守军按战区时代与内外纵深初始化对应境界（外围低 1 档，深处维持高境界）。 */
function initEnemyCultivatorRealm(state: GameState, u: Unit, era: number, outer = false): void {
  if (!isCultivatorUnit(state, u)) return;
  const rank = Math.min(4, Math.max(0, era - (outer ? 2 : 1)));
  if (rank <= 0) return;
  const bonus = totalHpBonusForRank(rank);
  u.custom = { ...(u.custom ?? {}), rank, exp: expForRank(rank - 1) };
  u.maxHpBonus = bonus;
  u.hp = (state.unitTypes[u.type]?.maxHp ?? u.hp) + bonus;
}

/** 铺完箱子和塔后再定岗。只在新局调用，续盘保留原来的锚点。 */
export function bindZoneAiAnchors(state: GameState, zone: ExtractZone): void {
  const { size: n } = zone;
  const city = state.cities[0];
  const lateralY = Math.abs(city.x + 1 - n / 2) >= Math.abs(city.y + 1 - n / 2);
  const chests = state.chests ?? [];
  const deep = chests.filter(c => c.tier >= 2);
  const reserved = new Set(state.units.map(u => index(u, n)));
  const pass = zonePassable(state);
  const plain = earthTiles(state).flatMap((t, i) => t.terrain === 'plain' && !t.cityId ? [at(i, n)] : []);
  for (const u of state.units) {
    if (u.owner !== 'B' || !u.custom) continue;
    const isOuter = u.custom.unitAiProfile === 'core:patrol' || u.custom.unitAiProfile === 'core:hunter';
    initEnemyCultivatorRealm(state, u, zone.era, isOuter);
    if (u.custom.unitAiProfile === 'core:hunter') u.custom.raidTarget = point(city);
    const patrol = u.custom.unitAiProfile === 'core:patrol';
    if (!patrol && u.custom.unitAiProfile !== 'core:sentry') continue;
    const steps = zoneDistances(n, [u], i => pass(i) && !reserved.has(i));
    const targets = patrol ? chests : deep;
    const score = (p: Point) => Math.min(n, ...targets.map(c => dist(p, c))) +
      (patrol ? Math.abs(lateralY ? p.x - u.x : p.y - u.y) : 0);
    const candidates = plain.filter(p => {
      const d = dist(u, p);
      return d > 0 && steps[index(p, n)] === d && (patrol ? d >= 4 && d <= 8 : d <= 3);
    });
    // 优先选直通的侧翼路线，避免警戒 AI 为绕障碍先向目标反方向走。
    const straight = patrol ? candidates.filter(p => p.x === u.x || p.y === u.y) : [];
    const options = straight.length ? straight : candidates;
    const best = options.sort((a, b) => score(a) - score(b) || dist(a, u) - dist(b, u))[0];
    const anchor = best && (patrol || score(best) < score(u)) ? best : point(u);
    reserved.add(index(anchor, n));
    Object.assign(u.custom, patrol ? { aiHome: point(u), aiPatrolTo: anchor, aiLeash: 3 }
      : { aiHome: anchor, aiLeash: 3 });
  }
}

/** 增援首波回合按地图纵深（deepRadius）解耦：16/18→9，20→11，24→13，32→17。 */
export function firstWaveTurn(zone: ExtractZone): number {
  return Math.max(9, Math.round(zone.deepRadius * 0.85));
}

/** 后续增援波次间隔随地图尺寸放宽：16~20→6，24→7，32→8。 */
export function waveInterval(zone: ExtractZone): number {
  return zone.size >= 30 ? 8 : zone.size >= 24 ? 7 : 6;
}

export function spawnZoneReinforcement(state: GameState, zone: ExtractZone, seed: number, waveIndex: number): Unit[] {
  const city = state.cities.find(c => c.owner === 'A' && !c.ruined);
  if (!city) return [];
  const n = zone.size;
  const rand = randomIndex(zone, seed ^ Math.imul(waveIndex, 0x9e3779b9));
  const steps = zoneDistances(n, [city], zonePassable(state));
  const occupied = occupiedUnitCells(state);
  for (const chest of state.chests ?? []) occupied.add(index(chest, n));
  const candidates = earthTiles(state).flatMap((tile, i) => {
    const p = at(i, n);
    if (tile.terrain !== 'plain' || tile.cityId || occupied.has(i) || !isFinite(steps[i]) || dist(city, p) < 6) return [];
    const edge = Math.min(p.x, p.y, n - 1 - p.x, n - 1 - p.y);
    return [{ p, score: (edge <= 2 ? n : 0) + dist(city, p) + rand(n) }];
  }).sort((a, b) => b.score - a.score);
  const activePacks = normalizeExpeditionPacks(state.config.expansionIds);
  const { theme } = zoneScenario(zone, seed, activePacks);
  const rawPool = theme.packId ? theme.units : (zone.guards.length ? zone.guards : theme.units);
  const pool = rawPool.filter(t => state.unitTypes[t]?.category === 'combat' && !hasFlag(state.unitTypes[t], 'hero'))
    .sort((a, b) => state.unitTypes[a]!.cost - state.unitTypes[b]!.cost);
  if (!pool.length) return [];
  const rawOuter = outerGuardPool(zone, theme, activePacks, pool)
    .filter(t => state.unitTypes[t]?.category === 'combat' && !hasFlag(state.unitTypes[t], 'hero'))
    .sort((a, b) => state.unitTypes[a]!.cost - state.unitTypes[b]!.cost);
  const outerPool = rawOuter.length ? rawOuter : pool;
  const heroPool = theme.heroes.filter(t => !!state.unitTypes[t]);
  const hasEnemyHero = state.units.some(u => u.owner === 'B' && u.hp > 0 && hasFlag(state.unitTypes[u.type], 'hero'));
  const available = new Set(candidates.map(({ p }) => index(p, n)));
  const spawned: Unit[] = [];
  for (let idx = 0; idx < (waveIndex < 3 ? 2 : 3) && available.size; idx++) {
    const useHero = waveIndex >= 3 && idx === 0 && !hasEnemyHero && heroPool.length > 0;
    // 波次强度梯度：第 1 波全员上一时代预警轻骑；第 2 波 1 上一时代 + 1 本时代；第 3 波起全员本时代主力。
    const useOuter = !useHero && (waveIndex === 1 || (waveIndex === 2 && idx === 0));
    const pickPool = useOuter ? outerPool : pool;
    const type = useHero
      ? heroPool[rand(heroPool.length)]!
      : pickPool[rand(waveIndex === 1 && zone.era <= 1 ? Math.ceil(pickPool.length / 2) : pickPool.length)]!;
    const def = state.unitTypes[type]!;
    // 仍按原边缘评分排序，每派一人就扣除全部占地，后续援军不能叠在「塔」上。
    let p: Point | undefined;
    for (const candidate of candidates) {
      const cells = deploymentCells(candidate.p, n, def.footprint ?? 1);
      if (!cells.length || !cells.every(k => available.has(k))) continue;
      for (const k of cells) available.delete(k);
      p = candidate.p;
      break;
    }
    if (!p) continue;
    const unitAiProfile = def.range > 1 ? 'core:chaser' : 'core:hunter';
    const unit: Unit & { aiAutonomy: number } = {
      ...p, id: 'u' + state.nextUnitSeq++, owner: 'B', type, hp: def.maxHp,
      moved: false, acted: false, kills: 0, aiAutonomy: 1,
      custom: { unitAiProfile, unitAiAutonomy: 1, raidWave: waveIndex, raidTarget: point(city) },
    };
    initEnemyCultivatorRealm(state, unit, zone.era, useOuter);
    spawned.push(unit);
  }
  state.units.push(...spawned);
  return spawned;
}
