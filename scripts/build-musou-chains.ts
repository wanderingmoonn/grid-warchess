/**
 * 从 `docs/DESIGN-UNIT-EVOLUTION-CHAINS.md` 生成进化边表。
 *
 * 用法：`node --experimental-strip-types scripts/build-musou-chains.ts`
 *
 * ── 为什么用脚本而不是手抄 ────────────────────────────────────
 *
 * 那份设计文档本身就是作者按表格整理的（一行一条链、一列一个时代）。手抄一遍
 * 一定会漏、会和文档走偏；解析一遍既快又能保证"文档改了、重新跑一次就是新的"。
 *
 * ── 解析规则 ──────────────────────────────────────────────────
 *
 * 表格单元格里一个兵种长这样：`` 长枪兵 `spearman` (55) ``；
 * 一格多兵种用 `<br>` 分隔（同代多分支）；
 * 一格自带箭头（`小史莱姆 → 史莱姆`）表示**同格内**的前后关系。
 *
 * 一条链 = 按列顺序把每格的兵种摊平成一串，相邻两个之间连一条边。
 * 兄弟分支（同一格的多个兵）**互不连边**——它们是从上一格分出来的岔路，
 * 不是彼此的前置。
 */

import fs from 'node:fs';
import path from 'node:path';

interface Edge {
  from: string;
  to: string;
  /** 出处（表格所在的小节标题），只用于生成注释，运行时不用 */
  section: string;
  /** 同一格内的多兵种，用来判断"分支" */
  branch: number;
}

const DOC = path.resolve('docs/DESIGN-UNIT-EVOLUTION-CHAINS.md');
const OUT = path.resolve('src/core/musou/chains.ts');

const lines = fs.readFileSync(DOC, 'utf8').split(/\r?\n/);

let section = '';
const edges: Edge[] = [];
/** 去重：同一条边只留一条（不同表里会重复描述同一条链） */
const seen = new Set<string>();

/** 从一格文本里按顺序抽出兵种 id（保留 `<br>` 与 `→` 的顺序） */
function idsInCell(cell: string): string[] {
  const out: string[] = [];
  for (const part of cell.split(/<br\s*\/?>/i)) {
    for (const piece of part.split(/→|->/)) {
      const m = piece.match(/`([a-z0-9][a-z0-9_-]*)`/);
      if (m) out.push(m[1]!);
    }
  }
  return out;
}

for (const line of lines) {
  const head = line.match(/^#{2,4}\s+(.+?)\s*$/);
  if (head) {
    section = head[1]!.trim();
    continue;
  }
  if (!line.startsWith('|')) continue;
  /* 表头与分隔行跳过 */
  if (/^\|[\s:-]+\|/.test(line)) continue;
  if (/^\|\s*兵种|^\|\s*进化链|^\|\s*职业线|^\|\s*舰种线|^\|\s*机种线|^\|\s*种族线|^\|\s*道途线|^\|\s*异化线/.test(line)) continue;

  const cells = line.split('|').slice(1, -1);
  /* 第一列是名字，后面全是时代列 */
  const eras = cells.slice(1).map(idsInCell);

  let prev: string[] = [];
  for (const cell of eras) {
    if (cell.length === 0) continue;
    for (const from of prev) {
      for (const to of cell) {
        if (from === to) continue;
        const key = `${from}>${to}`;
        if (seen.has(key)) continue;
        seen.add(key);
        edges.push({ from, to, section, branch: cell.length });
      }
    }
    prev = cell;
  }
}

const body = edges
  .map((e) => `  { from: '${e.from}', to: '${e.to}' },`)
  .join('\n');

const file = `/**
 * 无双模式的进化边表（**由脚本生成，别手改**）。
 *
 * 来源：\`docs/DESIGN-UNIT-EVOLUTION-CHAINS.md\`
 * 生成：\`node --experimental-strip-types scripts/build-musou-chains.ts\`
 *
 * 共 ${edges.length} 条边。边表里**故意不判"本局有没有这个兵种"**：
 * 文档覆盖本体 + 全部扩展，而一局只开其中几个包。真正的裁剪发生在运行时
 * （\`evolutionsFrom\` 里查 \`state.unitTypes\`）——不开的包，它的分支自然不出现，
 * 开了立刻长出来，不需要重新生成这张表。
 *
 * 升级费用同样不写死在这里：默认按两个兵种的造价差算（见 \`musou/rules.ts\`），
 * 关卡要改就自己在 \`LevelDef.musou.costTable\` 里覆盖。
 */

export interface EvolutionEdge {
  from: string;
  to: string;
}

export const EVOLUTION_EDGES: readonly EvolutionEdge[] = [
${body}
];
`;

fs.mkdirSync(path.dirname(OUT), { recursive: true });
fs.writeFileSync(OUT, file, 'utf8');
console.log(`生成 ${OUT}：${edges.length} 条边，来自 ${new Set(edges.map((e) => e.section)).size} 个小节`);
