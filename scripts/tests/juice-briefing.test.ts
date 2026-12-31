/**
 * 战斗爽感（微顿帧/分级飘字）、战术小地图与全关卡战役简报覆盖率单元测试。
 */

import assert from 'node:assert/strict';
import { CHAPTERS } from '../../src/levels/chapters.ts';
import { sideLevels } from '../../src/core/level.ts';
import { classifyJuiceSeverity } from '../../src/ui/combat-juice.ts';
import { combatCuesHtml } from '../../src/ui/combat-feedback.ts';
import { shouldShowMinimap, createTacticalMinimap } from '../../src/ui/minimap.ts';
import { JSDOM } from 'jsdom';
import { fresh, place2 } from './support.ts';
import { playerView } from '../../src/core/fog.ts';
import { allCampaignBriefings, briefingForLevel, portraitSvgOf } from '../../src/ui/campaign-briefing.ts';

let passed = 0;
let failed = 0;

function check(name: string, fn: () => void): void {
  try {
    fn();
    passed += 1;
    console.log(`  ok   ${name}`);
  } catch (err) {
    failed += 1;
    console.log(`  FAIL ${name}\n       ${err instanceof Error ? err.message : String(err)}`);
  }
}

console.log('\n战斗爽感、战术小地图与战役简报测试');

check('打击烈度四档判定准确（light / heavy / kill / siege）', () => {
  assert.equal(classifyJuiceSeverity({ damage: 5, targetBeforeHp: 30, fatal: false, cityHit: false, cityBroken: false }), 'light');
  assert.equal(classifyJuiceSeverity({ damage: 14, targetBeforeHp: 40, fatal: false, cityHit: false, cityBroken: false }), 'heavy');
  assert.equal(classifyJuiceSeverity({ damage: 10, targetBeforeHp: 20, fatal: false, cityHit: false, cityBroken: false }), 'heavy');
  assert.equal(classifyJuiceSeverity({ damage: 9, targetBeforeHp: 30, fatal: false, cityHit: true, cityBroken: false }), 'heavy');
  assert.equal(classifyJuiceSeverity({ damage: 8, targetBeforeHp: 8, fatal: true, cityHit: false, cityBroken: false }), 'kill');
  assert.equal(classifyJuiceSeverity({ damage: 12, targetBeforeHp: 12, fatal: true, cityHit: true, cityBroken: true }), 'siege');
});

check('分级伤害飘字 HTML 正确输出 data-emphasis 属性', () => {
  const html = combatCuesHtml([
    { x: 2, y: 3, size: 1, text: '−6', self: false, below: false, inset: false, edge: '', tone: 'loss', emphasis: 'normal' },
    { x: 4, y: 5, size: 1, text: '−16', self: false, below: false, inset: false, edge: '', tone: 'loss', emphasis: 'heavy' },
    { x: 6, y: 7, size: 1, text: '已击杀', self: false, below: false, inset: false, edge: '', tone: 'loss', emphasis: 'kill' },
    { x: 8, y: 9, size: 2, text: '城墙已破', self: false, below: false, inset: false, edge: '', tone: 'loss', emphasis: 'siege' },
  ]);
  assert.ok(!html.includes('data-emphasis="normal"'));
  assert.ok(html.includes('data-emphasis="heavy"'));
  assert.ok(html.includes('data-emphasis="kill"'));
  assert.ok(html.includes('data-emphasis="siege"'));
});

check('大地图小地图阈值判定（<18 隐藏，>=18 显示）', () => {
  assert.equal(shouldShowMinimap(12, 12), false);
  assert.equal(shouldShowMinimap(16, 16), false);
  assert.equal(shouldShowMinimap(18, 18), true);
  assert.equal(shouldShowMinimap(20, 14), true);
  assert.equal(shouldShowMinimap(32, 32), true);
});

check('小地图：2×2 的大单位按占地画满整块（不是只画左上角锚点的圆点）', () => {
  const dom = new JSDOM('<!doctype html><body><div id="mh"></div></body>');
  const host = dom.window.document.getElementById('mh')!;
  const calls: Array<[string, ...unknown[]]> = [];
  dom.window.HTMLCanvasElement.prototype.getContext = function () {
    return {
      save() {}, restore() {}, scale() {},
      fillRect(...a: unknown[]) { calls.push(['fillRect', ...a]); },
      strokeRect(...a: unknown[]) { calls.push(['strokeRect', ...a]); },
      beginPath() {}, closePath() {}, moveTo() {}, lineTo() {},
      arc(...a: unknown[]) { calls.push(['arc', ...a]); },
      fill() {}, stroke() {},
      set fillStyle(_v: unknown) {}, set strokeStyle(_v: unknown) {}, set lineWidth(_v: unknown) {},
    } as never;
  };
  const s = fresh({ expansionIds: ['containment'], holdWinner: true, size: 22 });
  for (const t of s.tiles) if (t.terrain !== 'city' && t.terrain !== 'bridge') t.terrain = 'plain';
  s.cities = [];
  for (const t of s.tiles) t.cityId = null;
  s.units = [];
  s.drops = [];
  s.current = 'A';
  const u = place2(s, 'A', 'militia', 5, 5);
  s.unitTypes = { ...s.unitTypes, militia: { ...s.unitTypes.militia, footprint: 2 } };
  const mm = createTacticalMinimap(host, () => {});
  mm.update({ view: playerView(s, 'A'), boardId: 'earth', selectedUnitId: u.id, viewport: { x0: 0, y0: 0, x1: 1, y1: 1, zoomed: false } });
  const unitArcs = calls.filter((c) => c[0] === 'arc');
  assert.equal(unitArcs.length, 0, '2×2 单位不该再画成圆点（只有圆点 = 只显示锚点那一格）');
  const unitRects = calls.filter((c) => c[0] === 'fillRect').slice(-1);
  assert.ok(unitRects.length === 1, '2×2 单位按占地画成一个方块');
  const [, , , rw, rh] = unitRects[0] as [string, number, number, number, number];
  assert.ok(rw > 6 && Math.abs(rw - rh) <= 1, '方块边长 = 2 格（比单格大）');
  mm.destroy();
});

check('小地图「收起/展开」按钮：点一下真的能收起（body.hidden + is-collapsed），再点能展开', () => {
  const dom = new JSDOM('<!doctype html><body><div id="mh2"></div></body>');
  const host = dom.window.document.getElementById('mh2')!;
  dom.window.HTMLCanvasElement.prototype.getContext = function () {
    return { save() {}, restore() {}, scale() {}, fillRect() {}, strokeRect() {}, beginPath() {}, closePath() {}, moveTo() {}, lineTo() {}, arc() {}, fill() {}, stroke() {}, set fillStyle(_v: unknown) {}, set strokeStyle(_v: unknown) {}, set lineWidth(_v: unknown) {} } as never;
  };
  const s = fresh({ expansionIds: ['containment'], holdWinner: true, size: 22 });
  for (const t of s.tiles) if (t.terrain !== 'city' && t.terrain !== 'bridge') t.terrain = 'plain';
  s.cities = [];
  for (const t of s.tiles) t.cityId = null;
  s.units = [];
  s.drops = [];
  s.current = 'A';
  place2(s, 'A', 'militia', 5, 5);
  const mm = createTacticalMinimap(host, () => {});
  mm.update({ view: playerView(s, 'A'), boardId: 'earth', selectedUnitId: null, viewport: { x0: 0, y0: 0, x1: 1, y1: 1, zoomed: false } });
  const btn = host.querySelector<HTMLElement>('[data-minimap="toggle"]')!;
  const body = host.querySelector<HTMLElement>('.mm-body')!;
  assert.equal(mm.isCollapsed(), false);
  assert.equal(body.hidden, false);
  btn.dispatchEvent(new dom.window.MouseEvent('click', { bubbles: true }));
  assert.equal(mm.isCollapsed(), true);
  assert.equal(body.hidden, true, '收起后地图区 hidden（CSS 里 .mm-body[hidden]{display:none} 才真的藏掉）');
  assert.equal(btn.textContent, '展开');
  btn.dispatchEvent(new dom.window.MouseEvent('click', { bubbles: true }));
  assert.equal(mm.isCollapsed(), false);
  assert.equal(body.hidden, false);
  assert.equal(btn.textContent, '收起');
  mm.destroy();
});

check('所有章节节点都有对应的战前简报、肖像和胜负评语', () => {
  const ids = new Set<string>();
  for (const ch of CHAPTERS) {
    for (const node of ch.nodes) {
      /* 占位节点（还没做的岔路，如 C-5b 破晓之时）：还没有关卡，不需要简报 */
      if (!node.levelId) continue;
      ids.add(node.levelId);
      const b = briefingForLevel(node.levelId);
      assert.ok(b, `缺少关卡简报: ${ch.id}/${node.id} (${node.levelId})`);
      assert.equal(b.levelId, node.levelId);
      assert.ok(b.commander.trim(), `缺少指挥官称谓: ${node.levelId}`);
      assert.ok(b.quote.trim(), `缺少简报台词: ${node.levelId}`);
      if (b.tip !== undefined) assert.ok(b.tip.trim(), `战术提点为空: ${node.levelId}`);
      assert.ok(b.victoryLine.trim(), `缺少胜利评语: ${node.levelId}`);
      assert.ok(b.defeatLine.trim(), `缺少战败评语: ${node.levelId}`);
      const svg = portraitSvgOf(b.theme);
      assert.ok(svg.startsWith('<svg') && svg.endsWith('</svg>'), `肖像 SVG 非法: ${b.theme}`);
    }
  }
  // 独立支线也可有简报，不能登记选关目录里不存在的关卡。
  const sides = new Set(sideLevels().map(level => level.id));
  for (const b of allCampaignBriefings()) {
    assert.equal(briefingForLevel(b.levelId), b);
    assert.ok(ids.has(b.levelId) || sides.has(b.levelId), b.levelId);
    assert.ok(b.commander.trim() && b.quote.trim() && b.victoryLine.trim() && b.defeatLine.trim());
    assert.ok(portraitSvgOf(b.theme).startsWith('<svg'));
  }
});

console.log(`\n通过 ${passed} 项，失败 ${failed} 项\n`);
if (failed > 0) process.exit(1);
