/**
 * 战斗爽感（微顿帧/分级飘字）、战术小地图与全关卡战役简报覆盖率单元测试。
 */

import assert from 'node:assert/strict';
import { CHAPTERS } from '../../src/levels/chapters.ts';
import { classifyJuiceSeverity } from '../../src/ui/combat-juice.ts';
import { combatCuesHtml } from '../../src/ui/combat-feedback.ts';
import { shouldShowMinimap } from '../../src/ui/minimap.ts';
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

check('所有章节节点都有对应的战前简报、肖像和胜负评语', () => {
  const ids = new Set<string>();
  for (const ch of CHAPTERS) {
    for (const node of ch.nodes) {
      ids.add(node.levelId);
      const b = briefingForLevel(node.levelId);
      assert.ok(b, `缺少关卡简报: ${ch.id}/${node.id} (${node.levelId})`);
      assert.equal(b.levelId, node.levelId);
      assert.ok(b.commander.length >= 2, `缺少指挥官称谓: ${node.levelId}`);
      assert.ok(b.quote.length >= 12, `简报台词过短: ${node.levelId}`);
      assert.ok(b.tip.length >= 8, `战术提点过短: ${node.levelId}`);
      assert.ok(b.victoryLine.length >= 8, `缺少胜利评语: ${node.levelId}`);
      assert.ok(b.defeatLine.length >= 8, `缺少战败评语: ${node.levelId}`);
      const svg = portraitSvgOf(b.theme);
      assert.ok(svg.startsWith('<svg') && svg.endsWith('</svg>'), `肖像 SVG 非法: ${b.theme}`);
    }
  }
  assert.deepEqual(allCampaignBriefings().map(b => b.levelId).sort(), [...ids].sort());
});

console.log(`\n通过 ${passed} 项，失败 ${failed} 项\n`);
if (failed > 0) process.exit(1);
