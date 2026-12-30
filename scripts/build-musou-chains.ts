/**
 * 直接用实际对局的进化规则生成路线总表，不再反向解析设计稿。
 * 默认写 docs/MUSOU-ROUTES.md，--check 只比对，--json 输出结构化数据。
 */
import assert from 'node:assert/strict';
import { hasFlag, hatchSpecOf } from '../src/core/ability-registry.ts';
import { isNaval } from '../src/core/naval.ts';
import fs from 'node:fs';
import { EXPANSIONS, expansionById } from '../src/core/expansions.ts';
import { sideLevels, type LevelDef } from '../src/core/level.ts';
import { magicAtkOfDef } from '../src/core/magic-fields.ts';
import { GENERAL_STARTS, generalBranch } from '../src/core/musou/general.ts';
import { evolutionRoutes, evolveCost, isMusouPeakType } from '../src/core/musou/rules.ts';
import type { EvolutionBranch } from '../src/core/musou/branches.ts';
import { createMatch, DEFAULT_CONFIG } from '../src/core/setup.ts';
import type { GameState } from '../src/core/types.ts';
import { airLayer } from '../src/core/rules.ts';

const file = 'docs/MUSOU-ROUTES.md';
const generic: LevelDef = {
  id: 'test:musou-table', name: '通用无双', version: 1, musou: {},
  map: {
    id: 'testmap:musou-table', name: '路线核对', source: 'builtin', w: 12, h: 12,
    rows: Array.from({ length: 12 }, () => '.'.repeat(12)), citiesA: [{ x: 1, y: 1 }], citiesB: [{ x: 9, y: 9 }],
  },
  deploy: { A: [{ type: 'militia', x: 4, y: 4 }], B: [{ type: 'ge', x: 8, y: 8 }] },
};
const origin = new Map<string, string>();
for (const pack of EXPANSIONS) {
  for (const def of pack.units ?? []) {
    if (generalBranch(def.id)) origin.set(def.id, pack.id);
  }
}
const allPacks = [...new Set(origin.values())];
const games = new Map<string, GameState>();
function match(ids: string[]): GameState {
  const key = [...ids].sort().join(',');
  if (!games.has(key)) games.set(key, createMatch({ ...DEFAULT_CONFIG, expansionIds: ids, level: generic }, 1));
  return games.get(key)!;
}
const full = match(allPacks);
const packName = (id: string) => expansionById(id)!.name;

function required(type: string): string[] {
  const def = full.unitTypes[type]!;
  const ids = new Set<string>();
  function add(id?: string): void {
    if (!id || ids.has(id)) return;
    for (const prior of expansionById(id)?.requires ?? []) add(prior);
    ids.add(id);
  }
  add(origin.get(type) ?? origin.get(def.artId ?? ''));
  add(def.requiresPack);
  return [...ids];
}

const duplicateNames = new Set<string>();
const names = new Set<string>();
for (const def of Object.values(full.unitTypes)) {
  if (!generalBranch(def.id)) continue;
  if (names.has(def.name)) duplicateNames.add(def.name);
  names.add(def.name);
}
function describe(state: GameState, node: EvolutionBranch) {
  const type = node.type;
  const d = state.unitTypes[type]!;
  const pack = origin.get(type);
  const name = duplicateNames.has(d.name) && pack ? `${d.name}（${packName(pack)}）` : d.name;
  return {
    type, name, role: node.role, era: d.era, cost: d.cost, hp: d.maxHp, atk: d.atk,
    magic: magicAtkOfDef(d), burst: d.burst ?? 1, armor: d.armor, move: d.move, range: d.range,
    splash: d.splash ?? 0, footprint: d.footprint ?? 1, hold: d.carry?.hold?.max ?? 0,
    deck: d.carry?.deck?.max ?? 0, domain: airLayer(d) ? '空中' : isNaval(d) ? '水面' : '地面',
    specialty: type.startsWith('musou_'), hero: hasFlag(d, 'hero'), frame: !!d.armorFrame,
  };
}

const units = new Map<string, ReturnType<typeof describe> & { scope: string; packs: string[] }>();
const edges = new Map<string, { scope: string; from: string; to: string; price: number; fixed: boolean }>();
interface Route {
  scope: string;
  path: string[];
  packs: string[];
  extensions: string[][];
  costs: number[];
  total: number;
}
const routes: Route[] = [];
interface LevelInfo {
  name: string;
  gold: number;
  starts: string[];
  hatch?: { from: string; to: string; turns: number; cost: number };
}
const levels: LevelInfo[] = [];

function record(state: GameState, path: EvolutionBranch[], ids: string[], extensions: string[][]): void {
  const scope = state.config.level!.name;
  const costs: number[] = [];
  for (const [i, node] of path.entries()) {
    const to = node.type;
    const key = scope + ':' + to;
    if (!units.has(key)) {
      const packs = scope === generic.name ? required(to) : ids;
      units.set(key, { scope, ...describe(state, node), packs: packs.map(packName) });
    }
    if (i === 0) continue;
    const from = path[i - 1]!.type;
    const price = evolveCost(state, from, to);
    const fixed = state.config.level!.musou?.costTable?.[from + '>' + to] !== undefined;
    edges.set(scope + ':' + from + '>' + to, { scope, from, to, price, fixed });
    costs.push(price);
  }
  routes.push({
    scope, path: path.map((n) => n.type), packs: ids.map(packName),
    extensions: extensions.map((group) => group.map(packName)), costs, total: costs.reduce((a, b) => a + b, 0),
  });
}

for (const level of sideLevels().filter((l) => l.musou && l.chapter === '无双')) {
  const s = createMatch({ ...DEFAULT_CONFIG, expansionIds: [], level }, 1);
  const starts = s.units.filter((u) => u.owner === 'A' && evolutionRoutes(s, u.type).some(path => path.length > 1)).map((u) => u.type);
  const info: LevelInfo = { name: level.name, gold: s.players.A.gold, starts };
  levels.push(info);
  for (const type of starts) {
    const paths = evolutionRoutes(s, type);
    const hatch = hatchSpecOf(s.unitTypes[type]);
    if (hatch && paths.some((path) => path[1]?.type === hatch.into)) {
      info.hatch = { from: type, to: hatch.into, turns: hatch.turns, cost: evolveCost(s, type, hatch.into) };
    }
    for (const path of paths) record(s, path, s.config.expansionIds, []);
  }
}

// 只打开走到候选终点必需的包。此时还没封顶，打开更多包也不会在这里封顶。
// 这样可找出所有包组合下的不同终点，不用把几百种配置全部塞进读者的表。
for (const start of GENERAL_STARTS) {
  const seen = new Set<string>();
  for (const path of evolutionRoutes(full, start)) {
    for (let i = 1; i < path.length; i++) {
      const end = path[i]!;
      if (seen.has(end.type)) continue;
      seen.add(end.type);
      const prefix = path.slice(0, i + 1);
      const ids = [...new Set(prefix.flatMap((n) => required(n.type)))];
      const state = match(ids);
      if (!isMusouPeakType(state, end.type)) continue;
      assert.ok(evolutionRoutes(state, start).some((r) => r.at(-1)!.type === end.type), end.type);
      const extras = new Set(end.children.map((c) => required(c.type).filter((id) => !ids.includes(id)).join(',')));
      assert.ok(!extras.has(''));
      record(state, prefix, ids, [...extras].map((s) => s.split(',')));
    }
  }
}

function markdown(): string {
  const list = routes.filter((r) => r.scope === generic.name);
  const max = list.filter((r) => !r.extensions.length).length;
  const lines = [
    '# 无双兵种进化总表',
    '',
    `内置 ${levels.length} 关按各关必开扩展计算，共有 ${routes.length - list.length} 条守军路线。通用树有 ${GENERAL_STARTS.length} 个起点，收录 ${list.length} 种可达终点组合，其中全开相关扩展时有 ${max} 条路线。`,
    '',
    '每行从起点算到终点，括号里是这一步的金币。总价不扣开局金。自制关可以改价，也可以直接从中间兵种开局。',
    '',
    '「所需扩展」列出走完这条路线所需的包。「后续扩展」按组列出能继续升级的条件，组内的包要同时开启，任一组满足即可继续。禁用某个兵种会隐藏经过它的路线。',
    '',
    '新建自制关时，在「席位」里开启无双模式，再用「摆兵」放置守军。详见[无双关卡配置](MUSOU-MODE.md)。',
    '',
    '<!-- 由 scripts/build-musou-chains.ts 根据游戏规则导出。 -->',
  ];
  for (const scope of [...levels.map((l) => l.name), generic.name]) {
    lines.push('', '## ' + scope, '');
    const level = levels.find((l) => l.name === scope);
    if (level) lines.push(`普通难度开局 ${level.gold} 金。${level.starts.length > 1 ? '守军共用金币，分别选择自己的路线。' : ''}`, '');
    if (level?.hatch) {
      const { from, turns, cost } = level.hatch;
      const unit = units.get(scope + ':' + from)!;
      lines.push(`${unit.name}按立即孵化计价。等待 ${turns} 个己方回合可免费孵化，走这条路线时从表中合计减去 ${cost} 金。`, '');
    }
    lines.push('| 起点 | 后续兵种与单步金币 | 终点定位 | 合计金币 | 所需扩展 | 后续扩展 |', '|---|---|---|---:|---|---|');
    for (const row of routes.filter((r) => r.scope === scope)) {
      const path = row.path.map((t) => units.get(scope + ':' + t)!);
      const steps = path.slice(1).map((u, i) => `${u.name}（${row.costs[i]}）`).join(' → ');
      const next = row.extensions.map((a) => a.join('＋')).join(' 或 ');
      lines.push(`| ${path[0]!.name} | ${steps} | ${path.at(-1)!.role} | ${row.total} | ${row.packs.join('＋') || '本体'} | ${next || '无'} |`);
    }
  }
  return lines.join('\n') + '\n';
}

if (process.argv.includes('--json')) {
  console.log(JSON.stringify({ levels, routes, units: [...units.values()], edges: [...edges.values()] }));
} else {
  const body = markdown();
  if (process.argv.includes('--check')) {
    assert.ok(fs.readFileSync(file, 'utf8').replaceAll('\r\n', '\n') === body, '进化表已变更，请重新运行 scripts/build-musou-chains.ts');
  } else {
    fs.writeFileSync(file, body);
  }
  console.log(`${file} 共 ${routes.length} 条路线`);
}
