/** 生成同图换先手的经典战役对照。只用高级 AI 和原版规则，不模拟真人。 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { createMatch, DEFAULT_CONFIG } from '../src/core/setup.ts';
import { finishGame } from './lib/campaign-run.mjs';
import assert from 'node:assert/strict';

const [dir, start = '121601', count = '1', stride = '1'] = process.argv.slice(2);
if (!dir || ![start, count, stride].every(x => Number.isSafeInteger(+x) && +x > 0))
  throw Error('node --experimental-strip-types scripts/campaign-pairs.mjs 输出目录 首颗种子 种子数量 间隔');
mkdirSync(dir, { recursive: true });
for (let i = 0; i < +count; i++) {
  const seed = +start + i * +stride;
  let layout;
  for (const firstSide of ['A','B']) {
    const started = Date.now();
    const s = createMatch({ ...DEFAULT_CONFIG, aiSeats: ['A','B'], firstSide }, seed);
    assert.equal(s.current, firstSide);
    const board = [s.tiles, s.cities, s.units.map(u => [u.owner,u.type,u.x,u.y])];
    if (layout) assert.deepEqual(board, layout);
    else layout = structuredClone(board);
    const report = finishGame(s, []);
    writeFileSync(join(dir, seed + '-' + firstSide + '.json'), JSON.stringify(report), { flag: 'wx' });
    console.log(seed,firstSide,report.turns,report.winner,report.actions.length,Date.now()-started);
  }
}
