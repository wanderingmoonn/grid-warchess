import { DEFAULT_CONFIG, createMatch } from '../src/core/setup.ts';
import { applyAction, recruitSpawnCells } from '../src/core/rules.ts';
import { placeUnit } from '../src/core/sandbox.ts';
import { DEFAULT_BUDGET } from '../src/core/ai.ts';
import { aiNextAction } from '../src/core/ai-v3.ts';

const me = 'A';
let s = createMatch({ ...DEFAULT_CONFIG, size: 10, startEra: 2, mapSymmetry: 'fair', aiRecruitCap: 0 }, 30);
const city = s.cities.find((c) => c.owner === me)!;
console.log('原城', city.id, city.x, city.y, 'size', city.size);

// 把城挪到左上角，并把 5×5 区域改成平地（排除新城格）
s = structuredClone(s);
// 两边各留一座城。敌方保留一名静止守军，否则第一次 MOVE 就触发歼灭胜利。
s.units = [];
const c2 = s.cities.find((c) => c.id === city.id)!;
const foe = s.cities.find((c) => c.owner === 'B')!;
s.cities = [c2, foe];
c2.x = c2.y = 0;
foe.x = s.w - foe.size;
foe.y = s.h - foe.size;
for (const tile of s.tiles) {
  tile.terrain = 'plain';
  tile.cityId = null;
  delete tile.bridge;
}
for (const c of s.cities) {
  for (let y = c.y; y < c.y + c.size; y++) for (let x = c.x; x < c.x + c.size; x++) {
    const tile = s.tiles[y * s.w + x]!;
    tile.terrain = 'city';
    tile.cityId = c.id;
  }
}
const guard = placeUnit(s, 'B', 'militia', foe.x, foe.y);
if (!guard.ok) throw new Error(guard.reason);
s = guard.state;

let n = 0;
for (let y = 0; y < 5; y++) {
  for (let x = 0; x < 5; x++) {
    const placed = placeUnit(s, me, 'farmer', x, y);
    if (placed.ok) { s = placed.state; n += 1; }
    else console.log('放不了', x, y, placed.reason);
  }
}
console.log('铺农民', n, '产兵格', recruitSpawnCells(s, c2.id, undefined, 'farmer').length);
s.players[me].gold = 0;
const startPos = new Map<string, { x: number; y: number }>();
for (const u of s.units.filter((z) => z.owner === me)) startPos.set(u.id, { x: u.x, y: u.y });
const moveCount = new Map<string, number>();

// 只观察我方连续三回合的让位，对方过回合，禁止招兵把刚腾出的格子填回去。
for (let round = 1; round <= 3; round++) {
  const budget = { ...DEFAULT_BUDGET, maxRecruit: 0, maxUpgrade: 0 };
  if (s.current !== me || s.winner) throw new Error('测试局提前结束');
  const rejected = new Set<string>();
  let moves = 0;
  for (let i = 0; i < 60; i++) {
    const a = aiNextAction(s, budget, rejected);
    if (!a) break;
    const r = applyAction(s, a);
    if (!r.ok) throw new Error(r.reason);
    s = r.state;
    if (a.type === 'MOVE') {
      moves += 1;
      const uid = 'unitId' in a ? String((a as { unitId?: string }).unitId ?? '') : '';
      moveCount.set(uid, (moveCount.get(uid) ?? 0) + 1);
    }
  }
  console.log(`回合 ${round}：MOVE ${moves} 次，产兵格 ${recruitSpawnCells(s, c2.id, undefined, 'farmer').length}`);
  if (round === 3) break;
  for (let i = 0; i < 2; i++) {
    const e = applyAction(s, { type: 'END_TURN' });
    if (!e.ok) throw new Error(e.reason);
    s = e.state;
  }
}
for (let y = 0; y < 5; y++) {
  let row = '';
  for (let x = 0; x < 5; x++) {
    const u = s.units.find((z) => z.x === x && z.y === y && z.owner === me);
    row += u ? '农' : '·';
  }
  console.log(row);
}

console.log('—— 农民动静 ——');
for (const [id, p0] of startPos) {
  const u = s.units.find((z) => z.id === id);
  const n = moveCount.get(id) ?? 0;
  const to = u ? `${u.x},${u.y}` : '（阵亡）';
  console.log(`${id} ${p0.x},${p0.y} → ${to} 移动${n}次${n === 0 ? '  ※没动' : ''}`);
}
const moved = [...startPos.keys()].filter((id) => (moveCount.get(id) ?? 0) > 0).length;
console.log(`共 ${startPos.size} 个农民，动过 ${moved} 个`);

console.log('—— 城格检查 ——');
const cc = s.cities.find((c) => c.id === c2.id)!;
console.log('城', cc.id, cc.x, cc.y, 'size', cc.size);
for (let dy = 0; dy < cc.size; dy++) {
  for (let dx = 0; dx < cc.size; dx++) {
    const x = cc.x + dx, y = cc.y + dy;
    const t = s.tiles[y * s.w + x];
    const u = s.units.find((z) => z.x === x && z.y === y);
    console.log(`(${x},${y}) 地形=${t?.terrain} cityId=${(t as { cityId?: string })?.cityId ?? '-'} 单位=${u ? u.type : '空'}`);
  }
}
