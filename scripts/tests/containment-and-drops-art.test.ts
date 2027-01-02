/**
 * 新收容物美术（死境之门 / 生门 / 黑色人影）与全仓落地物品矢量美术覆盖率及绘制冒烟测试。
 */
import { pathToFileURL } from 'node:url';
import { assert, stats, test } from './support.ts';
import '../../src/core/rules.ts';
import { EXPANSIONS } from '../../src/core/expansions.ts';
import { allItemDefs } from '../../src/core/items.ts';
import { registerContainmentArt } from '../../src/ui/containment/index.ts';
import { hasAngledUnitArt, hasAnimatedArt, paintAngledUnit } from '../../src/ui/angled-units.ts';
import { combatModel } from '../../src/ui/combat-art.ts';
import { isEarlyStructure } from '../../src/ui/combat-reaction.ts';
import { travelKind } from '../../src/ui/march.ts';
import {
  clearFloorDropArt,
  hasBuiltInFloorDropArt,
  paintFloorDrops,
  registerFloorDropIcon,
  setFloorDropImageProvider,
} from '../../src/ui/floor-drop-art.ts';

function createMockCtx() {
  let ops = 0;
  let drawImages = 0;
  const noop = () => { ops += 1; };
  const grad = { addColorStop: noop };
  const ctx = {
    canvas: { ownerDocument: null },
    save: noop,
    restore: noop,
    translate: noop,
    scale: noop,
    rotate: noop,
    beginPath: noop,
    closePath: noop,
    moveTo: noop,
    lineTo: noop,
    quadraticCurveTo: noop,
    bezierCurveTo: noop,
    arc: noop,
    ellipse: noop,
    rect: noop,
    roundRect: noop,
    fillRect: noop,
    strokeRect: noop,
    fill: noop,
    stroke: noop,
    clip: noop,
    fillText: noop,
    setLineDash: noop,
    drawImage: () => { drawImages += 1; ops += 1; },
    createLinearGradient: () => grad,
    createRadialGradient: () => grad,
    fillStyle: '',
    strokeStyle: '',
    lineWidth: 1,
    lineCap: 'butt',
    lineJoin: 'miter',
    globalAlpha: 1,
    font: '',
    textAlign: 'left',
    textBaseline: 'alphabetic',
  };
  return {
    ctx: ctx as unknown as CanvasRenderingContext2D,
    ops: () => ops,
    drawImages: () => drawImages,
  };
}

export function runContainmentAndDropsArtTests() {
  console.log('\n新收容物美术与落地物品矢量美术测试');

  test('收容扩展全部非随机池单位（含死境之门 / 生门 / 黑色人影）均已完成美术、动效与受击注册', () => {
    registerContainmentArt();
    const cont = EXPANSIONS.find((e) => e.id === 'containment')!;
    const randomPool = new Set(['statue', 'wax-effigy']);
    for (const sr of [cont, ...(cont.subRules ?? [])]) {
      for (const u of sr.units ?? []) {
        if (randomPool.has(u.id)) continue;
        assert.ok(hasAngledUnitArt(u.id), `收容单位 ${u.id}（${u.name}）缺少斜俯视美术`);
      }
    }
    for (const id of ['death-gate-door', 'death-gate-spawn', 'black-figure']) {
      assert.ok(hasAnimatedArt(id), `${id} 应注册为动态画笔`);
      const mock = createMockCtx();
      const painted = paintAngledUnit(mock.ctx, {
        typeId: id,
        owner: 'B',
        hp: 80,
        maxHp: 80,
        selected: false,
        target: false,
        dim: false,
        isMine: false,
        activity: 'ready',
        airborne: false,
        x: 64,
        y: 64,
        scale: 1.5,
        facing: 1,
        time: 1.25,
      });
      assert.ok(painted, `${id} 应能正常绘制`);
      assert.ok(mock.ops() > 15, `${id} 绘制指令过少（ops=${mock.ops()}）`);
    }
    assert.ok(isEarlyStructure('death-gate-door'), '死境之门应归入建筑受击集合');
    assert.ok(isEarlyStructure('death-gate-spawn'), '生门应归入建筑受击集合');
    assert.ok(combatModel('black-figure'), '黑色人影应注册近战攻击动效');
    assert.equal(travelKind('black-figure'), 'cart', '黑色人影应注册悬浮/暗影滑行步态');
  });

  test('全仓全部物品（10 收容物 + 43 核心远征 + 丹药/藏书 + 时代 7/8 模块 + 钥匙/许可）100% 命中专属落地美术', () => {
    const missing: string[] = [];
    const seen = new Set<string>();
    const check = (id: string) => {
      if (seen.has(id)) return;
      seen.add(id);
      if (!hasBuiltInFloorDropArt(`item:${id}`)) missing.push(id);
    };
    for (const it of allItemDefs()) check(it.id);
    for (const e of EXPANSIONS) {
      for (const sr of [e, ...(e.subRules ?? [])]) {
        for (const it of sr.items ?? []) check(it.id);
      }
    }
    check('key');
    check('permit:cnt_mbt');
    assert.deepEqual(missing, [], `以下物品缺少内置落地美术：${missing.join(', ')}`);
    assert.ok(seen.size >= 150, `应覆盖全仓物品（实际检查 ${seen.size} 项）`);
  });

  test('落地物品散开（1~3 件）、垃圾堆（>3 件 +N 角标）与外链图标优先覆盖均无报错渲染', () => {
    clearFloorDropArt();
    const samples = [
      { fromType: 'item:sharpest-baguette' },
      { fromType: 'item:possession-mask' },
      { fromType: 'item:toaster' },
      { fromType: 'item:death-heart' },
      { fromType: 'item:omnipotent-potion' },
    ];
    for (const count of [1, 2, 3, 5]) {
      const mock = createMockCtx();
      const ok = paintFloorDrops(mock.ctx, 40, 40, 56, samples.slice(0, count), { hasKey: count === 5 });
      assert.ok(ok, `绘制 ${count} 件落地物品应返回 true`);
      assert.ok(mock.ops() > 12, `绘制 ${count} 件落地物品指令应完整`);
    }
    // 未知旧 ID 兜底到占位符小布袋不报错
    const unk = createMockCtx();
    assert.ok(paintFloorDrops(unk.ctx, 40, 40, 56, [{ fromType: 'unknown_legacy_mob' }]));
    assert.ok(unk.ops() > 5);

    // 显式外链注册优先于内置矢量美术
    registerFloorDropIcon('sharpest-baguette', 'data:image/png;base64,fake');
    setFloorDropImageProvider({ get: () => ({} as CanvasImageSource) });
    const ext = createMockCtx();
    assert.ok(paintFloorDrops(ext.ctx, 40, 40, 56, [{ fromType: 'item:sharpest-baguette' }]));
    assert.equal(ext.drawImages(), 1, '已注册且已加载的外部小图应优先走 drawImage');
    clearFloorDropArt();
  });
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  runContainmentAndDropsArtTests();
  console.log(`\n通过 ${stats.passed} 项，失败 ${stats.failed} 项`);
  process.exit(stats.failed ? 1 : 0);
}
