/**
 * 剧情卡片（2026-12-05 步 3.8）：关卡事件里写 `{ kind: 'card' }` 时挡在画面上的那张卡。
 *
 * ── 它解决什么 ──────────────────────────────────────────────────
 *
 * 以前关卡的剧情全靠 `say` 写进战报——**玩家一不留神就漏过去了**，
 * 而战报是侧栏里一行可以滚过去的小字。剧情需要的是"挡在中间，不点不往下走"。
 *
 * ── 为什么在这里做，而不是在引擎里 ────────────────────────────
 *
 * 引擎（`rules.ts`）只负责把 `card` 那条**记进战报并标记要弹**；
 * 弹窗、圈格子、点继续——全是界面的事。这条分界和"引擎不认识 DOM"一致。
 *
 * ── "看过了没有"存在哪 ──────────────────────────────────────────
 *
 * 存**本机 localStorage**，不进存档：
 *   · 不进存档 → 存档形状不变，不用升版本、不用写迁移；
 *   · 不进存档 → 换个设备重看一遍，不算错（本来就该看到）；
 *   · 但同一台机器上刷新页面**不会重复弹**（这是"看过了"的真实含义）。
 *
 * 键由"哪一关 + 第几条战报 + 回合 + 文本"哈希而成。**用文本而不是索引**：
 * 作者改了中间一条 `say`，索引会整体错位，用文本就不会把没看过的当成看过的。
 */

import type { CardHighlight, GameState, LogEntry, PlayerId } from '../core/types.ts';
/*
 * 城的格子口径只有一处（`city.ts`）。**别自己写 `x+1 / y+1`**：
 * 城的边长是按城的大小来的，手写 2 在本体上碰巧对，换个规模的城就错。
 */
import { cityTiles } from '../core/city.ts';

const SEEN_KEY = 'warchess:story-card-seen:v1';

/** 一张卡要显示的东西 */
export interface StoryCard {
  key: string;
  title?: string;
  text: string;
  highlight?: CardHighlight;
}

/**
 * 从战报里挑出"有 card 标记、但**这一局**还没看过"的条目。
 *
 * 一次最多返回一条：多张卡同时触发时排队弹（同时在屏幕上叠两张卡没法看）。
 * 剩下的下一次 `render` 会再被挑到。
 *
 * ── ⚠️ 只看最近 20 条（2026-12-14）────────────────────────────────
 *
 * 用户报：「实机测试的时候经常弹出 card」。
 *
 * 原来的循环从战报**第一条**开始扫。一条 `card` 只要没被记成"看过"，
 * 就会一直躺在战报里，每次 `render` 都可能被重新挑出来。而它没被记上的可能很多：
 * 存档读回来、回放、被打断、隐私模式下 localStorage 写不进去……
 * 结果就是**玩家已经读过十回合的旧卡片，又弹一次**。
 *
 * 现在只看最近 20 条：
 *   · 正常触发那一刻，"这条"一定在队尾，照样弹得到；
 *   · 读档 / 回放 / 任何迟到很久的卡，排在 20 条以外，**自动不再弹**。
 *
 * 这和"剧情卡只在剧情发生的那一刻有意义"是一条口径——旧卡片重弹没有任何信息量，
 * 只有打扰。
 */
const LOOKBACK = 20;

export function nextUnseenCard(state: GameState): StoryCard | null {
  const log = state.log;
  if (!log || log.length === 0) return null;
  const seen = loadSeen();
  /*
   * 遍历用 `for...of`、不取下标——**下标不该参与任何判断**
   * （见 `cardKey` 那段注释：`log` 会被裁，下标会平移）。
   */
  for (const entry of log.slice(-LOOKBACK)) {
    if (!entry.card) continue;
    const key = cardKey(state, entry);
    if (seen.has(key)) continue;
    return { key, title: entry.card.title, text: entry.text, highlight: entry.card.highlight };
  }
  return null;
}

/** 记一笔"这张看过了"，之后同一条不再弹 */
export function markCardSeen(key: string): void {
  try {
    const seen = loadSeen();
    seen.add(key);
    /*
     * 只留最近 300 条：这是个"别重复弹"的集合，不是档案。
     * 留太多会让 localStorage 慢慢胀（一局几百条战报 × 几十局）。
     */
    const arr = [...seen].slice(-300);
    localStorage.setItem(SEEN_KEY, JSON.stringify(arr));
  } catch {
    /* 隐私模式存不了：这次会重复弹，但不会崩 */
  }
}

/**
 * 清掉"看过了"记录 —— **每次开一局都要调**（2026-12-06，用户定）。
 *
 * 用户报的：「打已经打过的关卡中的 card 动作又消失了，没有 card 出来。」
 *
 * 原因是这套"看过就不弹"的记录是**跨局永久**的：它按
 * "关卡 + 回合 + 文本"做键，重打同一关时三样全一样 → 判定看过 → 不弹。
 *
 * 用户的决定是「每次开新局都重弹」。理由站得住：剧情是**这一局**的一部分，
 * 不是"一次性通知"。重打一关就是想再看一遍，结果卡不出来，那是 bug 不是体贴。
 *
 * 所以现在它的语义变成"**这一局内**别重复弹同一张"——
 * 同一条战报在一局里被 render 扫到几十次，仍然只弹一次（这是它真正要防的）。
 */
export function clearSeenCards(): void {
  try {
    localStorage.removeItem(SEEN_KEY);
  } catch {
    /* 同上 */
  }
}

function loadSeen(): Set<string> {
  try {
    const raw = localStorage.getItem(SEEN_KEY);
    if (!raw) return new Set();
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return new Set();
    return new Set(parsed.filter((x): x is string => typeof x === 'string'));
  } catch {
    return new Set();
  }
}

/**
 * 一条战报的稳定标识。
 *
 * 带**关卡 id**：同一句"援军到了"在两张关里是两张不同的卡。
 * 带**文本**：作者在中间插一句不会让后面的全部错位成"看过了"。
 * 带**回合**：同一关里重复触发的卡（`repeat`）能各弹一次。
 *
 * ── 绝对不掺 `log` 的下标（2026-12-06 修的就是这个）──────────────
 *
 * 原来结尾拼了一个 `index`（这条战报在 `state.log` 里的位置）。看着无害，
 * 但 **`state.log` 会被裁**：`rules.ts` 里超过 120 条就
 * `splice(0, len-120)` 切掉最老的。一切，所有下标整体往前平移，
 * 于是：
 *   · 已经看过的卡 → key 变了 → **重新弹一遍**；
 *   · 还没看的卡 → key 也变了 → 可能和旧 key 撞上 → **永远不弹**。
 * 用户看到的正是"要么不出现，要么出现在错误的位置"。
 *
 * 现在只用**内容**做键：同一关、同一回合、同一句话 = 同一张卡。
 * 代价是"同一回合里同一句话触发两次"会只弹一张——那种情况本来也分不清，
 * 宁可少弹一张，也不要乱弹。
 */
function cardKey(state: GameState, entry: LogEntry): string {
  const level = state.config.level?.id ?? 'free';
  /* 用短哈希而不是整段文本：键会写进 localStorage，长文本没必要全存 */
  const seed = `${level}|${entry.turn}|${entry.text}`;
  let hash = 0;
  for (let i = 0; i < seed.length; i += 1) {
    hash = (hash * 31 + seed.charCodeAt(i)) | 0;
  }
  return `${level}:${entry.turn}:${(hash >>> 0).toString(36)}`;
}

/**
 * 把 `highlight` 解析成**棋盘上的格子**，给界面画圈用。
 *
 * 引擎只给"圈哪个兵种 / 哪一家的城"，坐标由这里按**当前局面**算——
 * 所以换地图、换开局位置都不会失效。
 *
 * 返回空数组＝找不到（那个兵已经死了、那家没城了）。**不报错**：
 * 圈不到就不圈，卡照样弹——剧情不该因为一个兵死了就不演。
 */
export function highlightTiles(state: GameState, h: CardHighlight | undefined): Array<{ x: number; y: number }> {
  if (!h) return [];
  if (h.kind === 'unitType') {
    return state.units
      .filter((u) => u.type === h.type && (h.owner === undefined || u.owner === h.owner))
      .map((u) => ({ x: u.x, y: u.y }));
  }
  /*
   * 圈城要圈**整座城**，不是左上角一格。
   *
   * 第一版只给了 `{ x: c.x, y: c.y }`（左上角那一格）：城建筑画在 2×2 的中下部，
   * 那一格的高亮被建筑挡掉大半，截图上看就是"没圈上"。
   *
   * 用 `cityTiles()` 而不是手写 `c.x+1 / c.y+1`：城的边长是**按城的大小来的**
   * （`roguelike/runner.ts` 里写着"城市占 size×size"），手写 2 迟早对不上。
   */
  return state.cities
    .filter((c) => (c.owner as PlayerId | undefined) === h.seat)
    .flatMap((c) => cityTiles(c).map((t) => ({ x: t.x, y: t.y })));
}
