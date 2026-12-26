/**
 * node --experimental-strip-types scripts/check-room-clients.mjs dist <旧客户端构建目录> [16|64]
 * 同机两个隔离的浏览器上下文。真实轮询、按键、刷新，不绕过调度也不连接正式房间。
 */
import assert from 'node:assert/strict';
import { setTimeout as delay } from 'node:timers/promises';
import { playBrowser } from './lib/play-browser.mjs';
import { playSample } from './lib/play-sample.mjs';

const [current = 'dist', previous = current, geometry = '16'] = process.argv.slice(2);
const size = Number(geometry);
const sample = playSample(size);

await playBrowser(async ({ client, service, version }) => {
  const room = await service.open(sample);
  const a = await client(current), b = await client(previous);
  const log = [], actions = [], messages = [];
  // 服务端在迷雾下隐藏地图种子，以此房间的公开种子识别客户端是否已经回到原局。
  const { state: initial } = await room.send('A', 'snapshot');
  const state = (p, turn) => p.waitForFunction(([expected, seed]) => {
    const s = window.__rogueTest?.state();
    return s?.turn === expected && s.seed === seed;
  }, [turn, initial.seed], { timeout: 45000 });
  async function until(fn, message, max = 45000) {
    const start = performance.now();
    while (performance.now() - start < max) {
      if (await fn()) return Math.round(performance.now() - start);
      await delay(110);
    }
    throw new Error(message);
  }
  const head = () => room.send('A', 'info');
  let lost = 0, offline = 0, breakRead = false, refreshedWhileThinking = false;
  for (const [seat, { page }] of [['A', a], ['B', b]]) {
    await page.route('**/api/rooms/*/action', async route => {
      const { action, revision } = route.request().postDataJSON();
      actions.push({ seat, type: action.type, revision });
      if (seat !== 'A' || lost) return route.fallback();
      const response = await route.fetch();
      assert.equal(response.status(), 200);
      lost++;
      await route.fulfill({ status: 502, body: 'test lost response' });
    });
  }
  await b.page.route('**/api/rooms/*/snapshot', route => {
    if (!breakRead || offline) return route.fallback();
    offline++;
    return route.abort('internetdisconnected');
  });
  async function pass({ page }, turn) {
    await state(page, turn);
    await page.locator('[data-act=end-turn]:visible:enabled').first().click();
    const modal = page.locator('.modal-mask [data-act=confirm]:visible').first();
    await until(async () => {
      if (await modal.isVisible()) await modal.click();
      return (await head()).turn === turn + 1;
    }, '交班超时', 10000);
  }
  try {
    await Promise.all([a.join(room, 'A'), b.join(room, 'B')]);
    await Promise.all([state(a.page, 1), state(b.page, 1)]);
    for (let round = 1; round <= 3; round++) {
      const turn = 3 * round - 2;
      const t0 = performance.now();
      if (round === 1) breakRead = true;
      await pass(a, turn);
      await Promise.all([state(a.page, turn + 1), state(b.page, turn + 1)]);
      const handoff = Math.round(performance.now() - t0);
      console.error('交班', round, handoff, 'ms');
      const message = '演练第' + round + '轮';
      if (!await a.page.locator('.chat-input').isVisible()) await a.page.locator('[data-chat=toggle]').click();
      await a.page.locator('.chat-input').click();
      await a.page.locator('.chat-input').fill(message);
      await a.page.locator('.chat-input').press('Enter');
      messages.push(message);
      await until(async () => (await room.send('B', 'chat', {})).length === messages.length, '聊天写入丢失');
      await pass(b, turn + 1);
      const t1 = performance.now();
      if (round === 2) {
        await until(async () => (await head()).thinking, '未观察到后台 AI', 15000);
        refreshedWhileThinking = true;
        await a.page.reload();
      }
      await Promise.all([state(a.page, turn + 3), state(b.page, turn + 3)]);
      const info = await head();
      assert.equal(info.current, 'A');
      assert.equal(info.revision, 3 * round);
      assert.ok(!info.thinking);
      assert.deepEqual((await room.send('B', 'chat', {})).map(row => row.body), messages);
      log.push({ round, handoff, returnToBoth: Math.round(performance.now() - t1),
        revision: info.revision, turn: info.turn, chat: messages.length });
      console.error('回到玩家', JSON.stringify(log.at(-1)));
    }
    await b.page.reload();
    await state(b.page, 10);
    // 旧版右下回合栏会挡住收起的聊天钮，旧端用键盘打开，新端上面必须能直接点开。
    if (!await b.page.locator('.chat-input').isVisible()) await b.page.locator('[data-chat=toggle]').press('Enter');
    await b.page.waitForFunction(messages => messages.every(m => document.querySelector('.chat-log')?.innerText?.includes(m)), messages);
    assert.deepEqual(actions.map(a => a.revision), [0, 1, 3, 4, 6, 7]);
    assert.ok(actions.every(a => a.type === 'END_TURN'));
    assert.ok(offline === 1 && lost === 1 && refreshedWhileThinking);
    assert.deepEqual([...a.errors, ...b.errors], []);
    console.log(JSON.stringify({ version, size, seed: sample.seed, units: sample.units.length, log,
      actions, offline, lost, refreshedWhileThinking, chatAfterRefresh: messages.length }, null, 2));
  } catch (error) {
    console.error('流程', JSON.stringify({ actions, offline, lost }));
    for (const { page, errors } of [a, b]) {
      console.error('页面', JSON.stringify(await page.evaluate(() => {
        const s = window.__rogueTest?.state();
        return { turn: s?.turn, seed: s?.seed, current: s?.current, modal: document.querySelector('.modal-mask')?.innerText?.slice(0, 100),
          end: document.querySelector('[data-act=end-turn]')?.innerText };
      })), errors.slice(-2));
    }
    throw error;
  }
});
