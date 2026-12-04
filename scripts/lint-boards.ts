/**
 * 多图护栏：盯着"又有人把地球当成唯一那张图"。
 *
 * ── 为什么需要它 ──────────────────────────────────────────────────────
 *
 * 多图之后，`state.tiles` / `idx()` / `tileAt()` / `inBounds()` / `xyOf()` /
 * `unitAt()` 这一批**默认指地球**。在地球上写对了、在月球上静默写错，
 * 编译器一句话都不说——这类错误只能靠人肉复查，而复查会漏。
 *
 * 所以这里做一道"棘轮"：把当前每个文件里的"地球口径调用次数"存成基线，
 * 以后**只能变少、不能变多**。
 *
 * ── 怎么让它满意 ──────────────────────────────────────────────────────
 *
 *   1. 手里有单位 → 用按单位的原语：`tileUnder` / `tileOf` / `spawnNear` /
 *      `boardStateOf`（扩展侧是 `c.view`、`c.api.tileOf`）；
 *   2. 手里只有坐标 → 显式要一个 board：`tileAtOn` / `idxOn` / `boardOf`；
 *   3. 确实是"只可能在地球"的地方（桥、地雷、城市经济）→ 在基线里留着，
 *      但**别让它变多**；
 *   4. 真的把某处改好了 → `npm run lint:boards -- --shrink` 把基线压下去。
 *
 * ── 2026-12-02 重写：从正则改成语法树 ────────────────────────────────
 *
 * 旧版是逐行正则 `/\.tiles\b/`，认不出"这是谁的 tiles"，于是：
 *
 *   · `const board = boardOf(s, id); board.tiles[i]` —— **已经按图取好了**，却算违规；
 *   · `grid.tiles`（形参是 BoardGrid）—— 同上。
 *
 * 这些误报逼着人去 `--update` 一次，棘轮就松了。现在改成解析语法树，只认
 * **直接读 GameState 上那个字段**的写法：左侧表达式必须是 `s` / `state` /
 * `view.state` 这类名字。局部变量（`board` / `grid` / `b`）一律不算。
 *
 * 同一次改动还收紧了基线更新：
 *   · `--update` 改名 `--shrink`，语义是"逐项取 min"，**任何一项都不许变大**；
 *   · 这样就没有"全量重写"这条捷径可走了。
 *
 * ── 不算违规的文件 ────────────────────────────────────────────────────
 *
 * `board.ts` / `query.ts` 是这些原语自己的实现；`fixed-maps.ts` 是地图数据。
 * 它们本来就该直接读写格表和索引。
 */

import { readFileSync, writeFileSync, readdirSync, statSync, unlinkSync } from 'node:fs';
import { join, relative, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import ts from 'typescript';

const ROOT = fileURLToPath(new URL('..', import.meta.url));
const SRC = join(ROOT, 'src');
const BASELINE = join(ROOT, 'scripts', 'lint-boards.baseline.json');

/** 原语的实现处与地图数据：它们本来就该直接摸格表 */
const EXEMPT = new Set([
  'src/core/board.ts',
  'src/core/query.ts',
  'src/core/fixed-maps.ts',
]);

/**
 * 允许调用 `boardState` 的地方（2026-12-02 起，其余地方一律红）。
 *
 * `boardState(s, id)` 把一份多图 state 投影成"只有那一张图"的替身。
 * 它本身是对的，**但用错了很贵**：拿投影去写状态，改动会落在投影的副本上
 * （`shareBoardTiles` 那套的保护也只在某些路径成立）；拿投影去当"这是地球"
 * 的借口，等于把多图又绕回单图。
 *
 * 所以它只留三个出口：
 *   · `board.ts` —— 它自己的实现
 *   · `rules.ts` —— 选点/建造这类"按某个单位那张图"的只读计算
 *   · `main.ts` —— 建造预览（渲染侧的选址高亮）
 *
 * 想加第四个出口，先回答"为什么不能直接用 boardOf / idxOn"。
 */
const BOARD_STATE_OK = new Set([
  'src/core/board.ts',
  'src/core/rules.ts',
  'src/main.ts',
]);

/**
 * 直接读 GameState 上那个字段的写法。
 *
 * 判据：`<左>.tiles` 里左是这些名字之一。**不认**任意标识符——
 * `board.tiles` / `grid.tiles` / `b.tiles` 都是"已经按图取好了"，
 * 不是违规（这正是旧版正则的误报来源）。
 *
 * `view.state` 也算：`PlayerView` 的 `state` 就是一份 GameState。
 */
/*
 * 只认这几个名字。**`g` 不在里面**（2026-12-02 移出）：
 *
 * `g` 现在几乎总是 `boardOf(s, board)` 的返回值——那是一张 grid（格子表 + 宽高），
 * 不是 `GameState`。把它当 state 别名会误报 `tileAtOn` / `inBoundsOn` 自己的实现
 * （里面写 `g.w` / `g.tiles`，本来就是"取这张图的格子"，完全正确）。
 *
 * 早先 `board.ts` 里拿 `g` 当 `GameState` 用过，那批早就改完了，留着只会说谎。
 */
const STATE_NAMES = new Set(['s', 'state', 'st']);
const STATE_FIELDS = new Set(['tiles', 'w', 'h']);

/**
 * 要盯的调用。名字都**不带 `On` 后缀**——带了就是按图版，放行。
 *
 * `why` 会直接打给开发者看，写清"换成什么"。
 */
const CALLS: Record<string, string> = {
  idx: 'idx 按地球宽度算格号；按图用 idxOn',
  tileAt: 'tileAt 读地球格；按图用 tileAtOn / tileUnder',
  inBounds: 'inBounds 按地球宽高判；按图用 inBoundsOn',
  xyOf: 'xyOf 按地球宽度反算坐标；按图用 xyOn',
  unitAt: 'unitAt 只认地球那一格；按图用 unitAtOn 或先 boardStateOf',
  unitsAt: '同上：多图时先取视图，再问这一格有谁',
};

/** 给 --shrink 用���稳定顺序 */
const ORDER = ['ctx.view', 'state.tiles', 'state.w', 'state.h', 'idx(', 'tileAt(', 'inBounds(', 'xyOf(', 'unitAt(', 'unitsAt('];

function walk(dir: string, out: string[] = []): string[] {
  for (const name of readdirSync(dir)) {
    if (name === 'node_modules' || name.startsWith('.')) continue;
    const p = join(dir, name);
    const st = statSync(p);
    if (st.isDirectory()) walk(p, out);
    else if (name.endsWith('.ts') && !name.endsWith('.d.ts')) out.push(p);
  }
  return out;
}

/**
 * 行级豁免：`// lint-boards: ok ——原因`（写在那一行，或正上方一行）。
 *
 * 为什么需要它：有些地方**必须**用地球口径，而且不是"懒"，是它有理由——
 * 比如 `tileAt` 它自己（它就是"地球版"那个函数，实现当然读 `s.tiles`）、
 * 以及吃格号参数的函数（格号是调用方按图算好后传进来的）。
 *
 * 和"改基线"的区别：豁免要**写在代码里、带理由、能过 code review**；
 * 基线是一个数字，谁也看不见它为什么在那儿。
 */
function hasWaiver(sf: ts.SourceFile, line: number): boolean {
  const lines = sf.text.split('\n');
  for (const probe of [line, line - 1]) {
    const t = lines[probe];
    if (t && t.includes('lint-boards: ok')) return true;
  }
  return false;
}

/** 左边这个表达式是不是"直接读 GameState" */
function isStateExpr(node: ts.Expression): boolean {
  // s / state / st / g
  if (ts.isIdentifier(node) && STATE_NAMES.has(node.text)) return true;
  // view.state、st.state
  if (ts.isPropertyAccessExpression(node) && node.name.text === 'state') {
    return isStateExpr(node.expression);
  }
  // (s) 之类
  if (ts.isParenthesizedExpression(node)) return isStateExpr(node.expression);
  return false;
}

/**
 * 统计一个文件里的违规次数。
 *
 * **按语法树数**，所以注释、字符串、局部变量都不会误报或漏报。
 */
function countIn(file: string): Record<string, number> {
  // Windows 下 sep 是反斜杠，而白名单与 include 判断写的是 '/'：先归一化再比
  const norm = file.split(sep).join('/');
  const text = readFileSync(file, 'utf8');
  const sf = ts.createSourceFile(file, text, ts.ScriptTarget.Latest, true, ts.ScriptKind.TS);
  const hits: Record<string, number> = {};
  const bump = (k: string, node: ts.Node): void => {
    // 行级豁免：该节点所在的行（或上一行）写了 `lint-boards: ok ——原因`
    const line = sf.getLineAndCharacterOfPosition(node.getStart()).line;
    if (hasWaiver(sf, line)) return;
    hits[k] = (hits[k] ?? 0) + 1;
  };

  const visit = (node: ts.Node): void => {
    // ① 属性访问：s.tiles / state.w / view.state.tiles
    if (ts.isPropertyAccessExpression(node) && STATE_FIELDS.has(node.name.text)) {
      if (isStateExpr(node.expression)) bump(`state.${node.name.text}`, node);
    }
    // ② 调用：idx(...) / tileAt(...) …（不带 On 后缀才算）
    if (ts.isCallExpression(node)) {
      const callee = node.expression;
      let name: string | null = null;
      // 只认裸函数名，排除 obj.idx(...) 这类方法调用
      if (ts.isIdentifier(callee)) name = callee.text;
      if (name !== null && Object.hasOwn(CALLS, name)) bump(`${name}(`, node);
    }
    /*
     * ③ `.view` 复活检查（2026-12-02，第 3 步删掉之后加的一道闸）
     *
     * `HookCtx.view` / `SkillCtx.view` 曾经是"那张图的只读替身"。它和 `state`
     * 长得一模一样，于是"顺手用 state 查格子"永远拦不住——地球上永远对，
     * 别的图上静默错。2026-12-02 把它整个删了，改成 `c.board` + `(board, x, y)`。
     *
     * 这条**不需要基线**（现在一处都没有）：出现即红。想再加回去的话，
     * 得先回答"为什么不直接用 c.board"，而不是顺手加个字段。
     *
     * 只查**扩展目录**：AI 的 `c.view` 是另一回事（那是 `AiGoalCtx` 的雾图快照，
     * 不是给扩展的替身），界面里的 `view` 是渲染参数。两者都不该被这条误伤。
     * 判据是"标识符叫 c 或 ctx，且以 `.view` 结尾"——`viewBox` 这类名字不会命中。
     */
    /*
     * ④ `boardState(...)` 调用检查（2026-12-02）
     *
     * 见 `BOARD_STATE_OK` 的注释：它只有三个合法出口，别的地方出现就红。
     * 不算违规的写法是 `boardOf` / `idxOn` / `xyOn` —— 它们不造替身。
     */
    if (
      ts.isCallExpression(node) &&
      ts.isIdentifier(node.expression) &&
      node.expression.text === 'boardState' &&
      // `file` 是绝对路径，白名单是相对路径：按后缀比，避免写死工作目录
      ![...BOARD_STATE_OK].some((ok) => norm.endsWith(ok))
    ) {
      bump('boardState(', node);
    }
    if (
      norm.includes('/src/core/') &&
      !norm.includes('/src/core/v4/') &&
      ts.isPropertyAccessExpression(node) &&
      node.name.text === 'view' &&
      ts.isIdentifier(node.expression) &&
      (node.expression.text === 'c' || node.expression.text === 'ctx')
    ) {
      // AI 那几个文件里 `c` 是 AiGoalCtx（雾图快照），不是扩展上下文
      if (!/\/(ai|ai-v3|ai-plan|ai-strong|ai-tactics|unit-ai)\.ts$/.test(norm)) {
        bump('ctx.view', node);
      }
    }
    ts.forEachChild(node, visit);
  };
  visit(sf);
  return hits;
}

const current: Record<string, Record<string, number>> = {};
for (const file of walk(SRC)) {
  const rel = relative(ROOT, file).split(sep).join('/');
  if (EXEMPT.has(rel)) continue;
  const hits = countIn(file);
  if (Object.keys(hits).length > 0) {
    // 键按固定顺序排，--shrink 的输出才稳定
    const sorted: Record<string, number> = {};
    for (const k of ORDER) if (hits[k]) sorted[k] = hits[k];
    for (const k of Object.keys(hits)) if (!sorted[k]) sorted[k] = hits[k];
    current[rel] = sorted;
  }
}

const totalOf = (m: Record<string, Record<string, number>>): number =>
  Object.values(m).reduce((a, h) => a + Object.values(h).reduce((x, y) => x + y, 0), 0);

/* ── --shrink：只许降，不许升 ─────────────────────────────────────────
 *
 * 2026-12-02 改（原来是 `--update` 全量重写）。
 *
 * 全量重写意味着"顺手跑一次"就能把 386 变成 400——而护栏正是为了防这个。
 * 现在的语义是**逐项取 min**：某个文件某条原语改好了，基线跟着降；
 * 一旦当前值比基线大，直接拒绝，把多出来的那几处点名。
 *
 * 想"重新开始数"？那要先把真的债还掉，不是改数字。
 */
if (process.argv.includes('--remigrate')) {
  /*
   * 一次性重建基线：**只在"度量口径本身变了"时用**。
   *
   * 2026-12-02 唯一一次合法的用法：护栏从正则改成语法树，口径从
   * 7 个原语扩到 9 个（多了 `state.w` / `state.h`），新旧数字不可比。
   * 这时候如果还走 `--shrink`，会被"全都在涨"整片拒绝——那不是在还债，
   * 是尺子换了。
   *
   * 用它的代价写在这里：**这会抹掉"只降不升"的历史**。所以除了口径变更，
   * 平时一律走 `--shrink`。想加新原语？先把旧的还完。
   */
  writeFileSync(BASELINE, JSON.stringify(current, null, 2) + '\n', 'utf8');
  console.log(
    `基线已按新口径重建：${Object.keys(current).length} 个文件，共 ${totalOf(current)} 处` +
      '（度量口径变更专用；日常收缩请用 --shrink）',
  );
  process.exit(0);
}

if (process.argv.includes('--shrink') || process.argv.includes('--update')) {
  const legacy = process.argv.includes('--update');
  let base: Record<string, Record<string, number>> = {};
  try {
    base = JSON.parse(readFileSync(BASELINE, 'utf8')) as typeof base;
  } catch {
    base = {};
  }

  const grew: Array<{ file: string; name: string; was: number; now: number }> = [];
  const next: Record<string, Record<string, number>> = {};
  for (const [file, hits] of Object.entries(current)) {
    const row: Record<string, number> = {};
    for (const [name, now] of Object.entries(hits)) {
      const was = base[file]?.[name] ?? 0;
      if (now > was) {
        grew.push({ file, name, was, now });
        row[name] = was; // 保留旧值，不跟涨
      } else {
        row[name] = now;
      }
    }
    if (Object.keys(row).length > 0) next[file] = row;
  }
  // 基线里有、当前没有的（文件删了 / 改好了）：直接丢掉，这就是"降"

  if (grew.length > 0) {
    console.error('✗ 有地方比基线还多，基线不能调高。先把这些改掉：\n');
    for (const g of grew) {
      console.error(`  ${g.file}  ${g.name}  ${g.was} → ${g.now}`);
    }
    console.error('\n（基线只会下降。要新开一个文件记账，先把它清成 0。）');
    process.exit(1);
  }

  const before = totalOf(base);
  const after = totalOf(next);
  /*
   * 零容忍模式下没有账要记：全零就别生成一个空文件回来。
   * 留一个 `{}` 在那儿只会让人以为"还有个基线"，下次进来先去看它。
   */
  if (after === 0) {
    try { unlinkSync(BASELINE); } catch { /* 本来就没有 */ }
    console.log('没有债务可记：基线文件已删除，护栏零容忍。');
    process.exit(0);
  }
  writeFileSync(BASELINE, JSON.stringify(next, null, 2) + '\n', 'utf8');
  console.log(
    `基线已收缩：${before} → ${after}（-${before - after}），` +
      `${Object.keys(next).length} 个文件` +
      (legacy ? '（--update 已废弃，下次请用 --shrink）' : ''),
  );
  process.exit(0);
}

/*
 * 基线：**文件不存在就等于"全部为零"**（2026-12-02 起）。
 *
 * 以前读不到就报错退出，于是这道护栏离开基线文件就跑不起来。现在债务已经清零，
 * 基线文件也删了——"零容忍"就是字面意思：任何一处新的地球口径调用都直接红，
 * 不需要再解释"这是第几次"。
 *
 * 万一哪天真的需要一个临时债务窗口（比如某个包正在迁移），再建这个文件、
 * 写清原因和期限。**默认是不建。**
 */
let base: Record<string, Record<string, number>> = {};
try {
  base = JSON.parse(readFileSync(BASELINE, 'utf8')) as typeof base;
} catch {
  base = {};
}

interface Bad {
  file: string;
  name: string;
  was: number;
  now: number;
  why: string;
}

const bad: Bad[] = [];
for (const [file, hits] of Object.entries(current)) {
  for (const [name, now] of Object.entries(hits)) {
    const was = base[file]?.[name] ?? 0;
    if (now > was) {
      const key = name.replace(/\($/, '');
      bad.push({
        file,
        name,
        was,
        now,
        why:
          name === 'ctx.view'
            ? '`c.view` / `ctx.view` 已经删掉了（2026-12-02）：用 `c.board` + `(board, x, y)`'
            : name === 'boardState('
              ? '`boardState` 只许在 board.ts / rules.ts / main.ts 用；别处请用 boardOf / idxOn'
              : (CALLS[key] ?? `\`${name}\` 是"默认地球"的写法，按图用它对应的 On 版本`),
      });
    }
  }
}

if (bad.length > 0) {
  console.error('✗ 又用了"默认地球"的写法（多图之下会静默出错）：\n');
  for (const b of bad) {
    console.error(`  ${b.file}  ${b.name}  ${b.was} → ${b.now}`);
    console.error(`      ${b.why}`);
  }
  console.error(
    '\n改成按单位/按图的写法（见 scripts/lint-boards.ts 开头）。' +
      '\n债务已经清零，所以这里是**零容忍**：没有基线可压，直接改对。',
  );
  process.exit(1);
}

const total = totalOf(current);
const baseTotal = totalOf(base);
if (baseTotal === 0 && total === 0) {
  console.log('✓ 多图护栏（零容忍）：没有一处"默认地球"的写法');
} else {
  console.log(
    `✓ 多图护栏：${Object.keys(current).length} 个文件、${total} 处地球口径调用，没有新增` +
      (total < baseTotal ? `（基线 ${baseTotal}）` : ''),
  );
}
