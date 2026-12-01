import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { preprocessCSS, resolveConfig } from 'vite';

/** 按 Vite 的规则展开游戏样式入口，供检查与内嵌快照共用。 */
export async function readAppCss(): Promise<string> {
  const root = fileURLToPath(new URL('../../', import.meta.url));
  const filename = fileURLToPath(new URL('../../src/styles/index.css', import.meta.url));
  const config = await resolveConfig({ root }, 'build', 'production', 'production');
  const { code } = await preprocessCSS(readFileSync(filename, 'utf8'), filename, config);
  return code;
}
