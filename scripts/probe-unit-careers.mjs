/**
 * 兵种长期使用观察。两个独立种子组，每张地图分别跑两档 AI 和两种战役规则。
 * node --experimental-strip-types scripts/probe-unit-careers.mjs [分片号 总片数]
 * 输出每局一行 JSON。保留交易时的全部合法替购和已落地行动，供按时代、地形与回合再分析。
 */
import { strict as assert } from 'node:assert';
import { pathToFileURL } from 'node:url';
import { resolve } from 'node:path';
import { play } from './probe-unit-tactics.mjs';

const blocks = {
  core: [1, 2, 3, 4, 5],
  arms: [1, 2, 3, 4, 5, 6],
  joint: [1, 2, 3, 4, 5, 6],
  mech: [7, 8],
  fantasy: [1, 2, 3, 4, 5, 6],
  space: [5, 6, 7, 8],
  dao: [1, 2, 3, 4, 5],
  works: [1, 2, 3, 4, 5, 6],
  contain: [1, 5],
};

export function careerSpecs() {
  const cases = [];
  const terrains = ['open', 'ridge', 'random', 'river-h', 'river-v', 'river'];
  const seas = ['isles', 'river-h', 'river-v', 'isles', 'river', 'river-h'];
  for (let j = 0; j < 12; j++) {
    for (const [k, [profile, eras]] of Object.entries(blocks).entries()) {
      for (const era of eras) {
        const seed = 1268000 + 1000 * k + era * 20 + j;
        const style = (profile === 'joint' || profile === 'mech' ? seas : terrains)[j % 6];
        // 相同地图的四局都计入局数，判断是否持续冷门时另按地图种子去重。
        for (const v2 of [false, true]) {
          for (const level of ['tactic', 'advanced']) {
            const first = (j + Number(v2) + Number(level === 'advanced')) % 2 ? 'B' : 'A';
            const group = j < 6 ? 1 : 2;
            const size = j % 3 === 2 ? 18 : 16;
            const rounds = size === 16 ? 36 : 44;
            const id = [profile, era, seed, level, first, v2 ? 'R' : 'C'].join('-');
            cases.push({ id, group, profile, era, seed, size, style, level, v2, first, rounds });
          }
        }
      }
    }
  }
  return cases;
}

export async function playCareer(spec) {
  return play(spec, { detail: true, planning: true });
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  const first = Number(process.argv[2] ?? 0);
  const parts = Number(process.argv[3] ?? 1);
  assert(Number.isInteger(first) && Number.isInteger(parts) && first >= 0 && first < parts);
  for (const [i, spec] of careerSpecs().entries()) {
    if (i % parts === first) console.log(JSON.stringify(await playCareer(spec)));
  }
}
