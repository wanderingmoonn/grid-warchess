/**
 * 时代军备（era-arms）**贴图覆盖率**自检。
 *
 * 干什么：把 `ERA_ARMS` 里登记的每个兵种过一遍 `hasAngledUnitArt`，
 * 打印「有 N / 缺 M」。这是"还差多少个兵要画"的**唯一权威数字**。
 *
 * 为什么单列一个脚本：兵种清单散在两个地方（`era-packs.ts` 是数据，
 * `angled-units-era1-mod.ts` 等是画法），手数一定会数错。
 *
 * 用法：
 *   node --experimental-strip-types scripts/check-era-arms-coverage.ts
 *   node --experimental-strip-types scripts/check-era-arms-coverage.ts --list   # 顺便列出还缺哪些
 */

import { hasAngledUnitArt } from '../src/ui/angled-units.ts';
import { ERA_ARMS } from '../src/core/era-packs.ts';

const wantList = process.argv.includes('--list');

const units = ERA_ARMS.units ?? [];
let has = 0;
const missing: string[] = [];

for (const u of units) {
  if (hasAngledUnitArt(u.id)) {
    has++;
  } else {
    missing.push(`${u.id}（${u.name}·时代${u.era}）`);
  }
}

console.log(`时代军备覆盖：有 ${has} / 缺 ${missing.length}（共 ${units.length}）`);

if (wantList) {
  console.log('\n还缺的：');
  for (const m of missing) console.log('  -', m);
}
