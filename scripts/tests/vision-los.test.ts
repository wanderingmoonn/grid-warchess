// @ts-nocheck
/**
 * 核心视野更新 · 视线遮挡的用例（2026-12-16）。
 *
 * 第 1 步：超覆盖直线（`src/core/sight.ts` 的 `visionLineCells`）——纯几何。
 * 第 2 步：地形按高度遮挡视线——接进 `visibleTilesOn` / `canSeeTile` /
 * `tileVisibleTo`，用真实局面（一片平地 + 自己摆的丘陵/台地/城格）验。
 *
 * 单独跑：`node --experimental-strip-types scripts/tests/vision-los.test.ts`
 */
import { pathToFileURL } from 'node:url';
import { test, assert, stats, fresh, place2 } from './support.ts';
import { visionCircleCells, visionLineCells } from '../../src/core/sight.ts';
import { boardOf, EARTH, idxOn } from '../../src/core/board.ts';
import { visibleTilesOn, canSeeTile, tileVisibleTo, refreshMemory, applyAction, attackableTargets } from '../../src/core/rules.ts';

const fmt = (cells) => cells.map((c) => `${c.x},${c.y}`).join(' ');

/**
 * 一片 16×16 的平地：所有格子抹成平原、城清光、单位清光。
 * 用来自己摆丘陵/台地，验地形遮挡。
 */
function flatScene() {
  const s = fresh();
  for (const t of s.tiles) {
    if (t.terrain !== 'city' && t.terrain !== 'bridge') t.terrain = 'plain';
  }
  s.cities = [];
  for (const t of s.tiles) t.cityId = null;
  s.units = [];
  refreshMemory(s);
  return s;
}

const at = (s, x, y) => s.tiles[y * s.w + x];
const visible = (s, x, y) => visibleTilesOn(s, 'A', EARTH).has(idxOn(s, EARTH, x, y));

export function run() {
  console.log('\n视野遮挡 · 超覆盖直线');

  test('起点＝终点：只剩这一格', () => {
    assert.deepEqual(visionLineCells(3, 4, 3, 4), [{ x: 3, y: 4 }]);
  });

  test('水平 / 竖直：一条直线，首尾都在', () => {
    assert.equal(fmt(visionLineCells(1, 2, 5, 2)), '1,2 2,2 3,2 4,2 5,2');
    assert.equal(fmt(visionLineCells(2, 5, 2, 1)), '2,5 2,4 2,3 2,2 2,1');
  });

  test('45° 对角：正好穿格角，对角格全都算经过', () => {
    assert.equal(fmt(visionLineCells(0, 0, 3, 3)), '0,0 1,1 2,2 3,3');
    assert.equal(fmt(visionLineCells(0, 0, 2, 2)), '0,0 1,1 2,2');
    assert.equal(fmt(visionLineCells(3, 3, 0, 0)), '3,3 2,2 1,1 0,0', '反向也一样');
  });

  test('不穿夹角：两格夹角处两侧的格子都算经过（超覆盖，不是只挑一格）', () => {
    /*
     * 从 (0,0) 到 (2,1)：线在跨 x=1.5 的同一刻也跨过 y 的 1 那条格界 → 穿格角。
     * 超覆盖要把夹角两侧的 (1,0) 和 (1,1) 都算进来（普通 Bresenham 只挑一格）。
     */
    const cells = visionLineCells(0, 0, 2, 1);
    const set = new Set(cells.map((c) => `${c.x},${c.y}`));
    assert.ok(set.has('1,0') && set.has('1,1'), `穿格角的两格都要算：${fmt(cells)}`);
    assert.equal(cells.length, 4, `从 (0,0) 到 (2,1) 超覆盖是 4 格：${fmt(cells)}`);
    assert.deepEqual(cells[0], { x: 0, y: 0 });
    assert.deepEqual(cells[cells.length - 1], { x: 2, y: 1 });
  });

  test('不是格角的地方：经过的格子连着的、不跳过', () => {
    // (0,0) → (4,2)：斜率 1/2，经过 (1,0)、(1,1)、(2,1)、(3,1)、(3,2)、(4,2)
    const cells = visionLineCells(0, 0, 4, 2);
    const keys = new Set(cells.map((c) => `${c.x},${c.y}`));
    assert.ok(keys.has('1,0') && keys.has('1,1'), `(1,0) 和 (1,1) 都得经过：${fmt(cells)}`);
    assert.equal(cells.length, 7, `(0,0)→(4,2) 超覆盖 7 格：${fmt(cells)}`);
    for (let i = 1; i < cells.length; i++) {
      const a = cells[i - 1], b = cells[i];
      assert.ok(Math.max(Math.abs(a.x - b.x), Math.abs(a.y - b.y)) === 1, `第 ${i} 步跳格了`);
    }
  });

  test('往回走 / 斜着走：方向对称，正反互为倒序', () => {
    const a = visionLineCells(5, 7, 1, 3);
    const b = visionLineCells(1, 3, 5, 7);
    assert.deepEqual(a[0], { x: 5, y: 7 });
    assert.deepEqual(a[a.length - 1], { x: 1, y: 3 });
    assert.equal(a.length, b.length, '正反两条线经过的格子数一样');
    assert.equal(fmt(a), fmt([...b].reverse()), '正反两条线互为倒序');
  });

  console.log('\n视野遮挡 · 地形按高度挡视线');

  test('平地看平地：同一高度不挡', () => {
    const s = flatScene();
    place2(s, 'A', 'scout', 5, 5); // 视野 4
    assert.equal(visible(s, 5, 5), true, '自己那格当然看得见');
    assert.equal(visible(s, 5, 3), true);
  });

  test('前方有丘陵（高一层）：丘陵本身看得见，它后面被挡', () => {
    const s = flatScene();
    place2(s, 'A', 'scout', 5, 5);
    at(s, 5, 4).terrain = 'hill';
    assert.equal(visible(s, 5, 4), true, '挡路的那格本身看得见');
    assert.equal(visible(s, 5, 3), false, '丘陵后面的格子被挡');
  });

  test('站在丘陵上看平原：高处看低处不被挡', () => {
    const s = flatScene();
    place2(s, 'A', 'scout', 5, 5);
    at(s, 5, 5).terrain = 'hill'; // 观察者站在丘陵上
    assert.equal(visible(s, 5, 3), true);
  });

  test('站在台地（高两层）越过丘陵看后面：不被挡', () => {
    const s = flatScene();
    place2(s, 'A', 'scout', 5, 7);
    at(s, 5, 7).terrain = 'plateau'; // 观察者台地（2）
    at(s, 5, 5).terrain = 'hill'; // 中间丘陵（1，比观察者矮）
    assert.equal(visible(s, 5, 4), true);
  });

  test('站在台地上看四周同层的台地：同高不挡（只有比自己站的地方更高的才挡）', () => {
    /* 2026-12-22 用户实机：站在台地上时，周围同层的台地也被算成「比观察者高」→ 视野被压得很小。
     * 根因：视线遮挡只按**地形高度**算观察者眼睛，没算单位自己的高度（高度修正）。
     * 规则：台地（高 2 层）上的观察者，周围同是台地（高 2）的格子不该挡。 */
    const s = flatScene();
    place2(s, 'A', 'scout', 5, 5);
    at(s, 5, 5).terrain = 'plateau'; // 观察者站台地
    at(s, 5, 4).terrain = 'plateau'; // 前方也是台地（同层）
    assert.equal(visible(s, 5, 4), true, '同层台地本身看得见');
    assert.equal(visible(s, 5, 3), true, '同层台地不挡它后面的格子');
  });

  test('全图台地（整张图都是台地）：弓箭手视野是完整的圆，不被同层台地挡（2026-12-22 实机回归）', () => {
    /*
     * 根因：收容包的 mergeHooks 把 `unitHeightAdjust`（返回「修正量」的钩子）当成
     * 「返回新 base」串联，螺旋路是唯一挂它的（且返回 0）→ 单位高度变成 0 而不是地形高度 →
     * obsDelta = -1 → 同层台地的视线全被自己脚下的高度吃掉，视野只剩周围一圈。
     */
    const s = flatScene();
    for (const t of s.tiles) if (t.terrain !== 'city' && t.terrain !== 'bridge') t.terrain = 'plateau';
    const cx = 8, cy = 8;
    place2(s, 'A', 'archer', cx, cy);
    refreshMemory(s);
    const r = s.unitTypes['archer'].vision;
    let lit = 0;
    for (let dy = -r; dy <= r; dy += 1) {
      for (let dx = -r; dx <= r; dx += 1) {
        if (Math.abs(dx) + Math.abs(dy) > r) continue;
        if (visible(s, cx + dx, cy + dy)) lit += 1;
      }
    }
    const full = 1 + 2 * r * (r + 1);
    assert.equal(lit, full, `视野应是完整曼哈顿圆（${full} 格），实际 ${lit}`);
  });

  test('站在台地上：更高的高山（3 层）才挡住视线', () => {
    const s = flatScene();
    place2(s, 'A', 'scout', 5, 5);
    at(s, 5, 5).terrain = 'plateau'; // 2 层
    at(s, 5, 4).terrain = 'mountain'; // 3 层，比观察者高 1 层
    assert.equal(visible(s, 5, 4), true, '挡路那格自己看得见');
    assert.equal(visible(s, 5, 3), false, '高山后面被挡');
  });

  test('站在平原上：丘陵（1 层）就挡它后面（对照）', () => {
    const s = flatScene();
    place2(s, 'A', 'scout', 5, 5);
    at(s, 5, 4).terrain = 'hill';
    assert.equal(visible(s, 5, 3), false);
  });

  test('空中单位不被地形挡住视野', () => {
    const s = flatScene();
    const flyer = place2(s, 'A', 'scout', 5, 5);
    flyer.layer = 'air';
    at(s, 5, 4).terrain = 'hill';
    assert.equal(visible(s, 5, 3), true);
  });

  test('城格不挡：隔着城看过去仍看得见', () => {
    const s = flatScene();
    place2(s, 'A', 'scout', 5, 5);
    at(s, 5, 4).cityId = 'city-x';
    at(s, 5, 4).terrain = 'city';
    assert.equal(visible(s, 5, 3), true);
    assert.equal(visible(s, 5, 4), true);
  });

  test('单格判定 canSeeTile / tileVisibleTo 和整张可见表同口径', () => {
    const s = flatScene();
    place2(s, 'A', 'scout', 5, 5);
    at(s, 5, 4).terrain = 'hill';
    assert.equal(canSeeTile(s, 'A', 5, 4, EARTH), true);
    assert.equal(canSeeTile(s, 'A', 5, 3, EARTH), false);
    assert.equal(tileVisibleTo(s, 'A', 5, 3, EARTH), false);
  });

  console.log('\n视野遮挡 · 单位挡视线（能力「挡视野」）');

  test('带「挡视野」能力的单位：它自己看得见，它后面看不见（平地）', () => {
    const s = flatScene();
    place2(s, 'B', 'scout', 5, 4); // 敌人的兵挡路
    s.unitTypes['scout'].abilities = [...(s.unitTypes['scout'].abilities ?? []), 'blocks-vision'];
    place2(s, 'A', 'archer', 5, 5);
    assert.equal(visible(s, 5, 4), true, '挡路的那个兵本身看得见');
    assert.equal(visible(s, 5, 3), false, '它后面的格子看不见');
    assert.equal(visible(s, 5, 6), true, '别的地方不受影响');
  });

  test('侦察新格等于完整视野扣除已见格，已见的遮挡物仍能挡住后方', () => {
    const s = flatScene();
    place2(s, 'B', 'tower', 5, 4);
    place2(s, 'A', 'militia', 4, 5);
    at(s, 6, 5).terrain = 'hill';
    const seen = new Set([idxOn(s, EARTH, 5, 4), idxOn(s, EARTH, 5, 5), idxOn(s, EARTH, 4, 5)]);
    const blockers = s.units.filter(u => (s.unitTypes[u.type].abilities ?? []).includes('blocks-vision'));
    const source = { board: EARTH, x: 5, y: 5, r: 3 };
    for (const [air, sense] of [[false, false], [true, false], [false, true]]) {
      const full = visionCircleCells(s, source, air, sense);
      const fresh = visionCircleCells(s, source, air, sense, { seen, blockers });
      assert.deepEqual(fresh, full.filter(p => !seen.has(idxOn(s, EARTH, p.x, p.y))));
      assert.equal(fresh.some(p => p.x === 5 && p.y === 3), air || sense);
    }
  });
  test('没有「挡视野」能力的单位不挡视线', () => {
    const s = flatScene();
    place2(s, 'B', 'scout', 5, 4);
    place2(s, 'A', 'archer', 5, 5);
    assert.equal(visible(s, 5, 3), true);
    assert.equal(visible(s, 5, 4), true);
  });

  test('本体 5 个炮塔类建筑挡视线：换成磨坊/军营就不挡', () => {
    for (const type of ['tower', 'keep', 'battery', 'fortress', 'bunker']) {
      const s = flatScene();
      place2(s, 'B', type, 5, 4); // 塔离观察者 1 格
      place2(s, 'A', 'scout', 5, 5);
      assert.equal(visible(s, 5, 4), true, `${type} 本身看得见`);
      assert.equal(visible(s, 5, 3), false, `${type} 后面的格子该被挡`);
    }
    for (const type of ['mill', 'camp']) {
      const s = flatScene();
      place2(s, 'B', type, 5, 4);
      place2(s, 'A', 'scout', 5, 5);
      assert.equal(visible(s, 5, 3), true, `${type} 不挡视线`);
    }
  });

  test('挡视线的单位也挡不了"高处看低处"：站丘陵上看，塔后面照样看得见', () => {
    const s = flatScene();
    place2(s, 'B', 'tower', 5, 4);
    place2(s, 'A', 'scout', 5, 5);
    at(s, 5, 5).terrain = 'hill'; // 观察者在丘陵上（1），塔在平地（0）
    assert.equal(visible(s, 5, 3), true);
  });

  test('挡视线的单位也挡不了"空中看"：空中弓手看塔后面照样看得见', () => {
    const s = flatScene();
    place2(s, 'B', 'tower', 5, 4);
    const flyer = place2(s, 'A', 'archer', 5, 5);
    flyer.layer = 'air';
    assert.equal(visible(s, 5, 3), true);
  });

  test('空中单位带「挡视野」能力：地面观察者仍会被它挡（它挡的是"不高的眼睛"）', () => {
    const s = flatScene();
    const flyer = place2(s, 'B', 'scout', 5, 4);
    flyer.layer = 'air';
    s.unitTypes['scout'].abilities = [...(s.unitTypes['scout'].abilities ?? []), 'blocks-vision'];
    place2(s, 'A', 'archer', 5, 5);
    assert.equal(visible(s, 5, 3), false);
  });

  console.log('\n视野遮挡 · 规则一致（第 6 步：看得见才打得到）');

  test('隔着塔：弓手看不到塔后面的兵，也选不中它当攻击目标；塔本身选得中', () => {
    const s = flatScene();
    const tower = place2(s, 'B', 'tower', 5, 4);
    const archer = place2(s, 'A', 'archer', 5, 5);
    const foe = place2(s, 'B', 'militia', 5, 3);
    s.current = 'A';
    const targets = attackableTargets(s, archer).map((u) => u.id);
    assert.equal(targets.includes(foe.id), false, '塔后面的兵看不见，选不中');
    assert.equal(targets.includes(tower.id), true, '塔自己看得见、打得着');
  });

  test('隔着丘陵：关雾不能替代视野，本方空中观察者能为射手指示目标', () => {
    const s = flatScene();
    at(s, 5, 4).terrain = 'hill';
    const archer = place2(s, 'A', 'archer', 5, 5);
    const foe = place2(s, 'B', 'militia', 5, 3);
    s.current = 'A';
    const shot = { type: 'ATTACK', unitId: archer.id, targetId: foe.id, x: foe.x, y: foe.y };
    const check = (allowed: boolean) => {
      assert.equal(attackableTargets(s, archer, 'cell').includes(foe), allowed);
      assert.equal(applyAction(s, shot, 'A').ok, allowed);
    };
    s.current = 'A';
    check(false);
    s.fog = false;
    check(false);
    const spotter = place2(s, 'A', 'scout', 5, 6);
    spotter.layer = 'air';
    check(true);
    s.fog = true;
    check(true);
    s.units = s.units.filter(u => u !== spotter);
    check(false);
  });

  test('真的造一座塔（BUILD 流程）：敌方造的塔立刻开始挡视线', () => {
    /*
     * 注意：塔自己（owner）也是视野来源，自己看自己不挡——所以要验"塔挡视线"，
     * 得是**敌方**的塔挡**我方**的视线。这里让 B 方的工兵造塔，A 方弓手看。
     */
    const s = flatScene();
    const bEng = place2(s, 'B', 'engineer', 5, 6);
    const aArcher = place2(s, 'A', 'archer', 5, 5);
    s.current = 'B';
    const r = applyAction(s, { type: 'BUILD', unitId: bEng.id, unitType: 'tower', x: 5, y: 4 });
    assert.ok(r.ok, r.ok ? '' : r.reason);
    const st = r.state; // applyAction 返回新状态，不原地改 s
    assert.equal(st.units.some((u) => u.type === 'tower' && u.owner === 'B'), true, '塔造出来了');
    st.current = 'A';
    assert.equal(canSeeTile(st, 'A', 5, 3, EARTH), false, '敌方塔后面的格子被挡住');
    assert.equal(canSeeTile(st, 'A', 5, 4, EARTH), true, '塔自己看得见');
  });
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  run();
  console.log(`\n通过 ${stats.passed} 项，失败 ${stats.failed} 项\n`);
  if (stats.failed > 0) process.exit(1);
}
