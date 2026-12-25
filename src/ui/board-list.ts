import { boardIdOf, boardKindOf, boardName, declaredBoardIds, EARTH } from '../core/board.ts';
import type { PlayerView } from '../core/fog.ts';
import { peekStarmap } from '../core/space/starmap.ts';
import type { BoardId, GameState, PlayerId } from '../core/types.ts';
import { hasStarRows, starRows } from './star-panel.ts';

interface BoardListState {
  open: boolean;
  signature: string;
}

interface BoardListOptions {
  state: GameState;
  view: PlayerView;
  activeBoardId: BoardId;
  viewer: PlayerId | null;
  replay: boolean;
  devAdd: boolean;
  spaceWar: boolean;
}

/** 地图列表里的小标记：图的类型（地球单独给个"地"） */
function boardGlyphOf(state: GameState, id: BoardId): string {
  if (id === EARTH) return '地';
  const kind = boardKindOf(state, id);
  return kind === 'station' ? '站' : kind === 'orbit' ? '轨' : kind === 'space' ? '空' : '星';
}

/** 这一张图上还有几个自家单位能动（建筑不算） */
function boardReadyCount(view: PlayerView, id: BoardId, viewer: PlayerId | null): number {
  if (viewer === null) return 0;
  return view.state.units.filter((u) => {
    if (u.owner !== viewer || boardIdOf(u) !== id || u.acted) return false;
    return view.state.unitTypes[u.type]?.category !== 'building';
  }).length;
}

/** 这一张图上有没有看得见的敌人（地图列表上的红点） */
function boardHasContact(view: PlayerView, id: BoardId, viewer: PlayerId | null): boolean {
  if (viewer === null) return false;
  return view.state.units.some((u) => u.owner !== viewer && boardIdOf(u) === id);
}

/** 地图列表里的文字来自扩展，转义一遍再拼 HTML */
function escapeBoardText(t: string): string {
  return t
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

/**
 * 左下角的地图列表。
 *
 * 收起时只显示当前图（名字 + 待命数 + 敌人红点），点开列出所有图。
 * 用签名挡住每帧重建：棋盘一帧要重画很多次，列表没必要跟着抖。
 */
export function renderBoardList(boardListEl: HTMLElement, list: BoardListState, options: BoardListOptions): void {
  const { state, view, activeBoardId, viewer, replay, devAdd, spaceWar } = options;
  /*
   * 废墟的倒计时也要进列表。
   *
   * 一座站变成废墟之后，它没有核心舱、所有舱段停摆——玩家最需要知道的
   * 就是"还剩几个回合"，而这个数字只在站内面板上看得到。列表是全局面板里
   * 唯一一栏一直亮着的东西，所以这里给一个「废 N」角标。
   */
  const ruinLeftOf = (id: BoardId): number =>
    peekStarmap(state)?.stations.find((st) => st.board === id)?.ruin?.left ?? 0;
  const entryOf = (id: BoardId) => ({
    id,
    name: boardName(state, id),
    ready: boardReadyCount(view, id, viewer),
    contact: boardHasContact(view, id, viewer),
    ruin: ruinLeftOf(id),
  });
  /*
   * 面板的顺序：**星图 → 星球 → 自己的空间站**。
   *
   * 以前站不进这个列表（"站是进得去的地方，不是要切的战场"），但实际用下来
   * "回自己的站"是高频操作，而星图要三步（开星图 → 点星球 → 点前往）。
   * 列表里直接放一个「站」，一步就到。
   *
   * 站排在最后：只有地球和月球的局，这个列表长得还和以前一样，
   * 多出来的那一截在下面。
   */
  /*
   * 2026-12-04 步 3：列**声明**上的图，不只是已建的。
   *
   * 懒创建之后，月球可能在玩家第一次去之前还没建——但他在星图上已经看到月球了。
   * 如果列表只列已建的，他会发现"星图上有、列表里没有"，还得绕一圈才能过去。
   * 所以列表按声明列；切过去的那一步才真的建图（见 `switchBoard`）。
   *
   * 站的判定仍然只看已建的图：站都是运行时造的，声明里没有它们。
   */
  const ids = declaredBoardIds(state);
  const isStation = (id: BoardId) => state.boards?.[id]?.kind === 'station';
  const planetIds = ids.filter((id) => !isStation(id));
  const stationIds = ids.filter(isStation);
  const entries = [...planetIds, ...stationIds].map(entryOf);
  const showList = entries.length > 1 || devAdd;
  const sig = [
    // show/hide 也算进签名：隐藏时 DOM 被清空了，切回来必须重建
    showList ? 'show' : 'hide',
    list.open ? 'open' : 'shut',
    activeBoardId,
    replay ? 'replay' : '',
    ...entries.map((e) => `${e.id}/${e.name}/${e.ready}/${e.contact}/${e.ruin}`),
    // 在途的倒计时：面板展开时它每回合都在变，不进签名就永远停在旧数字
    ...(state.transit ?? []).map((t) => `${t.owner}/${t.to}/${t.left}`),
  ].join('|');
  if (sig === list.signature) return;
  list.signature = sig;

  /*
   * 只有一张图时**整个面板都不出现**。
   *
   * 它存在的理由是"在图之间切换 + 看在途"；只有地球的时候，它是一块永远
   * 只有一个选项的按钮，占着角落还挡地图。判据用"这一局有几张图"，
   * 不是"有没有开某个扩展"——以后加空间站、别的星球不用回来改。
   *
   * 唯一的例外是上帝模式的开发按钮（生成月球图）：那东西本来就是为了
   * "还没有图的时候造一张图"而存在的，藏起来就点不到了。
   *
   * 隐藏用**内联 `display:none`**，不再只靠 `.board-list.single` 那个类：
   * 玩家反馈"还是看得见"，而类样式会被 `display:flex` 或别处的覆盖层吃掉，
   * 内联样式没有这个问题（CSS 那条留作兜底）。
   */
  boardListEl.style.display = showList ? '' : 'none';
  boardListEl.classList.toggle('single', !showList);
  if (!showList) {
    // 收起时把展开状态归位、DOM 也清掉：否则下一局多图时会一进场就是展开的
    list.open = false;
    boardListEl.classList.remove('open');
    boardListEl.innerHTML = '';
    return;
  }

  boardListEl.classList.toggle('open', list.open);
  const cur = entries.find((e) => e.id === activeBoardId) ?? entryOf(activeBoardId);
  const current =
    `<button class="bl-current" data-act="bl-toggle" title="切换地图（共 ${entries.length} 个地方）">` +
    `<span class="bl-kind">${boardGlyphOf(state, cur.id)}</span>` +
    `<span class="bl-name">${escapeBoardText(cur.name)}</span>` +
    (cur.ready > 0 ? `<span class="bl-ready">${cur.ready}</span>` : '') +
    (cur.ruin > 0 ? `<span class="bl-ruin" title="废墟：${cur.ruin} 个回合后消失">废 ${cur.ruin}</span>` : '') +
    (cur.contact ? '<i class="bl-contact" title="这张图上有敌人"></i>' : '') +
    `<span class="bl-caret">▾</span>` +
    `</button>`;

  const rowOf = (e: { id: BoardId; name: string; ready: number; contact: boolean; ruin: number }): string =>
    `<button class="bl-row${e.id === activeBoardId ? ' on' : ''}" data-board="${escapeBoardText(e.id)}" title="${escapeBoardText(e.name)}">` +
    `<span class="bl-kind">${boardGlyphOf(state, e.id)}</span>` +
    `<span class="bl-name">${escapeBoardText(e.name)}</span>` +
    (e.ready > 0 ? `<span class="bl-ready">${e.ready}</span>` : '') +
    (e.ruin > 0 ? `<span class="bl-ruin" title="废墟：${e.ruin} 个回合后消失">废 ${e.ruin}</span>` : '') +
    (e.contact ? '<i class="bl-contact"></i>' : '') +
    `</button>`;
  const rows =
    planetIds.map((id) => rowOf(entryOf(id))).join('') +
    (stationIds.length > 0
      ? `<div class="bl-sep">空间站</div>${stationIds.map((id) => rowOf(entryOf(id))).join('')}`
      : '');

  /*
   * 星图：**相连**与**在途**。
   *
   * 星图放在这个面板里而不是单独开一块，是因为它们回答的是同一个问题
   * "我在哪、还能去哪"。只有一张图时整个面板是隐藏的，玩家也就不会
   * 被这一堆信息淹没——要看的时候它才在。
   *
   * 航道只写"谁连着谁、几回合"：太空里可以向任何方向飞，没有"封哪条路"
   * 这回事（见 `StarLane` 的注释）。
   */
  const star = starRows(state);
  // 航道属于星图（战争包）；"在途"是发射的一部分，基础包也该看得见
  if (!spaceWar) star.lanes = [];
  /*
   * 2026-12-03 步 5：航道上那个数从"火箭几回合"改成"距离"。
   * 火箭不再跨星球飞（只飞到自己头顶的站），所以"几回合"这句话没有意义了；
   * 距离是"站自己开过去要多久"的唯一依据，显示它更诚实。
   */
  const laneRows = star.lanes
    .map(
      (l) =>
        `<div class="bl-lane">${escapeBoardText(l.a)} ⇄ ${escapeBoardText(l.b)}` +
        `<span class="bl-lane-t">距离 ${l.turns}</span></div>`,
    )
    .join('');
  const tripRows = star.trips
    .map(
      (t) =>
        `<div class="bl-trip" title="${escapeBoardText(t.who)}的火箭还有 ${t.left} 个回合到达">` +
        `<span class="bl-trip-who">${escapeBoardText(t.who)}</span>` +
        `<span class="bl-trip-to">→ ${escapeBoardText(t.to)}</span>` +
        `<span class="bl-trip-left">${t.left}</span>` +
        `</div>`,
    )
    .join('');
  const starHtml = hasStarRows(star) ? `<div class="bl-star">${laneRows}${tripRows}</div>` : '';

  // 星图入口：单图时整个面板是隐藏的，走不到这里
  const starBtn = spaceWar
    ? `<button class="bl-row bl-star-open" data-act="star-open">` +
      `<span class="bl-kind">图</span><span class="bl-name">查看星图</span></button>`
    : '';

  /*
   * 2026-12-25：原来这里的「＋ 月球」挪到了**上帝模式 → 世界修改 → 地图管理**
   * （要能随意增删各种图，不只月球）。这里不再放 devAdd 的加图按钮；
   * 面板仍然在上帝模式显示（`devAdd` 留着给别的调试项用 / 将来还要显示别的）。
   */
  void devAdd;
  boardListEl.innerHTML = `${current}<div class="bl-menu">${starBtn}${rows}${starHtml}</div>`;
}
