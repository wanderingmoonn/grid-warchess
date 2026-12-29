/**
 * node --experimental-strip-types scripts/check-keybinding-reset.mjs dist
 * DOM 测试已检查 hidden 属性。这里用浏览器确认实际可见性，防止样式覆盖 hidden。
 */
import assert from 'node:assert/strict';
import { playBrowser } from './lib/play-browser.mjs';

const folder = process.argv[2] ?? 'dist';
await playBrowser(async ({ client }) => {
  for (const [width, height] of [
    [1440, 900],
    [390, 844],
    [568, 320],
  ]) {
    const { page, context, base, errors } = await client(folder, { width, height });
    const button = (selector) => page.locator(selector + ':visible').first();
    const click = (selector) => button(selector).click();
    const badge = page.locator('[data-kb-badge]').first();
    const reset = page.locator('[data-act=reset-keybindings]').first();
    const center = '[data-kb-act=record][data-kb-id=centerCamera]';
    const map = '[data-kb-act=record][data-kb-id=toggleMinimap]';

    async function checkSummary(customized) {
      await badge.waitFor({ state: 'attached' });
      await reset.waitFor({ state: 'attached' });
      assert.equal(await badge.isVisible(), customized, '只有改过键位时才显示自定义计数');
      assert.equal(await reset.isVisible(), customized, '只有改过键位时才显示恢复按钮');
    }

    async function closeEditor() {
      await page.keyboard.press('Escape');
      await page.locator('.kb-modal').waitFor({ state: 'hidden' });
    }

    await page.goto(base);
    await click('[data-title=new]');
    await click('.start-actions [data-act=start]');
    await button('[data-act=settings]').waitFor();
    if (await button('[data-tip-close]').isVisible()) await click('[data-tip-close]');
    await click('[data-act=settings]');
    await checkSummary(false);

    for (const fromEditor of [true, false]) {
      await click('.set-kb-open-btn');
      await button(center).waitFor();
      const original = await button(center).innerText();
      const other = await button(map).innerText();
      await click(center);
      await page.keyboard.press(other.trim().toLowerCase());
      await click('[data-kb-act=swap-conflict]');
      await checkSummary(true);
      if (fromEditor) {
        await click('[data-kb-act=reset-all]');
        await closeEditor();
      } else {
        await closeEditor();
        await reset.click();
      }
      await checkSummary(false);
      await click('.set-kb-open-btn');
      assert.equal(await button(center).innerText(), original);
      assert.equal(await button(map).innerText(), other);
      await closeEditor();
    }

    await page.keyboard.press('Escape');
    await page.locator('[data-act=settings-close]').first().waitFor({ state: 'hidden' });
    await click('[data-act=settings]');
    await checkSummary(false);
    assert.deepEqual(errors, []);
    await context.close();
    console.log(`${width}×${height} 两处恢复默认后均收起计数，重开设置正常`);
  }
});
