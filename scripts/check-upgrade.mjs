/**
 * node --experimental-strip-types scripts/check-upgrade.mjs <旧版构建> [候选构建]
 * 旧页面开局并保存，同源换版、续局、走棋、恢复备份、回退。使用空的临时浏览器数据。
 */
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { playBrowser } from './lib/play-browser.mjs';
import { reachableTiles } from '../src/core/rules.ts';
import { decodeGameState } from '../src/core/state-file.ts';
import { gridLabel } from '../src/core/grid-label.ts';

const [previous, candidate = 'dist'] = process.argv.slice(2);
assert.ok(previous, '需要上版构建目录');
await playBrowser(async ({ client, version }) => {
  const { page, base, use, errors } = await client(previous);
  // 仅读本次临时副本中的棋局。截获此页面的复制，完全不读写系统剪贴板。
  await page.addInitScript(() => {
    Object.defineProperty(navigator, 'clipboard', { configurable: true, value: {
      writeText: async text => { window.copied = text; },
    } });
  });
  const dialogs = [];
  page.on('dialog', async d => { dialogs.push(d.type()); await d.accept(); });
  const checkpoints = [];
  function record(stage, s) {
    const hash = createHash('sha256').update(JSON.stringify(s)).digest('hex');
    console.error(stage, s.seed, s.turn, hash.slice(0, 12));
    checkpoints.push({ stage, seed: s.seed, turn: s.turn, sha256: hash });
  }
  function situation(s) {
    return { seed: s.seed, turn: s.turn, current: s.current, width: s.w, height: s.h,
      players: Object.entries(s.players).map(([id, p]) => [id, p.gold]),
      units: s.units.map(u => [u.id, u.owner, u.type, u.x, u.y, u.hp, u.moved, u.acted]),
      cities: s.cities.map(c => [c.id, c.owner, c.x, c.y, c.hp, c.era, c.ruined]),
      buildings: Object.values(s.unitTypes).filter(u => u.category === 'building').map(u => [u.id, u.vision]),
      terrain: s.tiles.map(t => t.terrain), economy: s.config.campaignEconomy ?? null };
  }
  const inspect = async () => situation(await page.evaluate(() => {
    const s = window.__rogueTest.state();
    const { seed, turn, current, w, h, players, units, cities, unitTypes, tiles, config } = s;
    return { seed, turn, current, w, h, players, units, cities, unitTypes, tiles, config };
  }));
  const button = q => page.locator(q + ':visible').first();
  async function click(q, delay = 180) { await button(q).click(); await page.waitForTimeout(delay); }
  async function title() {
    await page.goto(base + '/?roguedebug=1&motion=reduced&view=flat', { waitUntil: 'domcontentloaded' });
    await page.waitForSelector('.title-screen');
    await page.waitForTimeout(240);
    assert.equal(new URL(page.url()).origin, base);
    return page.locator('script[type=module][src]').first().getAttribute('src');
  }
  async function enter(q) {
    await click(q, 650);
    await page.waitForSelector('.title-screen', { state: 'detached' });
    await page.waitForSelector('[data-act=end-turn]:enabled');
    return inspect();
  }
  async function exported(slot) {
    await click('[data-slot="' + slot + '"] [data-act=slot-export]');
    return page.evaluate(() => window.copied);
  }
  const go = async (x, y) => {
    await page.keyboard.press('g');
    await page.waitForSelector('.key-cursor:visible');
    const label = await button('.key-cursor').getAttribute('data-label');
    const from = [label.charCodeAt(0) - 65, Number(label.slice(1)) - 1];
    for (let i = 0; i < Math.abs(from[0] - x); i++) await page.keyboard.press(x > from[0] ? 'ArrowRight' : 'ArrowLeft');
    for (let i = 0; i < Math.abs(from[1] - y); i++) await page.keyboard.press(y > from[1] ? 'ArrowDown' : 'ArrowUp');
    assert.equal(await button('.key-cursor').getAttribute('data-label'), gridLabel(x, y));
    await page.keyboard.press('Enter');
    await page.waitForTimeout(450);
  };

  try {
    const old = await title();
    assert.equal(await button('[data-title=continue]').count(), 0);
    await click('[data-title=new]');
    await click('[data-tab=battle]');
    await click('[data-preset=learn]');
    const before = await enter('.start-foot [data-act=start]');
    assert.ok(before.units.length && before.cities.length && before.buildings.length);
    record('旧版新档', before);
    assert.equal(await title(), old);
    await click('[data-title=slots]');
    const backup = await exported(0);
    assert.ok(backup);
    const restored = decodeGameState(JSON.parse(backup).state);
    assert.ok(restored);
    assert.deepEqual(situation(restored), before);
    record('导出还原', situation(restored));
    await use(candidate);
    const next = await title();
    assert.notEqual(old, next, '两个版本的入口应有不同内容');
    const resumed = await enter('[data-title=continue]');
    assert.deepEqual(resumed, before);
    record('新版续局', resumed);
    const units = restored.units.filter(u => u.owner === restored.current);
    const step = units.flatMap(u => {
      const cell = [...reachableTiles(restored, u).keys()].find(i => {
        const x = i % restored.w, y = Math.floor(i / restored.w);
        return !restored.tiles[i]?.cityId && !restored.units.some(other => other.x === x && other.y === y);
      });
      return cell === undefined ? [] : [{ u, x: cell % restored.w, y: Math.floor(cell / restored.w) }];
    })[0];
    assert.ok(step, '初始局面应有空地可供移动');
    const { u, x, y } = step;
    await go(u.x, u.y);
    await go(x, y);
    const moved = await inspect();
    assert.deepEqual(moved.units.find(row => row[0] === u.id)?.slice(3, 5), [x, y]);
    assert.notDeepEqual(moved, before);
    record('新版移动', moved);
    assert.equal(await title(), next);
    assert.deepEqual(await enter('[data-title=continue]'), moved);
    record('刷新后读取最新一步', moved);
    await title();
    await click('[data-title=slots]');
    await click('[data-slot="1"] [data-act=slot-import-open]');
    await page.locator('[data-slot-import-text="1"]').fill(backup);
    await click('[data-slot="1"] [data-act=slot-import-ok]', 400);
    const again = await enter('[data-slot="1"] [data-act=slot-continue]');
    assert.deepEqual(again, before);
    record('备份恢复到空槽', again);
    await use(previous);
    assert.equal(await title(), old);
    await click('[data-title=slots]');
    const rolled = await enter('[data-slot="1"] [data-act=slot-continue]');
    assert.deepEqual(rolled, before);
    record('回退读原档', rolled);
    await title();
    await click('[data-title=slots]');
    const advanced = await enter('[data-slot="0"] [data-act=slot-continue]');
    assert.deepEqual(advanced, moved);
    record('回退读新版增量', advanced);
    assert.deepEqual(errors, []);
    console.log(JSON.stringify({ version, old, next, checkpoints, dialogs, buildings: before.buildings.length,
      move: { type: u.type, from: gridLabel(u.x, u.y), to: gridLabel(x, y) } }, null, 2));
  } catch (e) {
    console.error('未通过', errors.slice(0, 3), (await page.locator('body').innerText()).slice(-140));
    throw e;
  }
});
