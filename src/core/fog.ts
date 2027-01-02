/**
 * 视图过滤层。
 *
 * 这是整个架构里最关键的十个字：**不是自己的东西不下发**。
 *
 * 只要客户端拿到的 state 里含有视野外敌方单位的位置，
 * 玩家按 F12 打开控制台就能全看见，联机就是裸奔。
 * 所以 UI 永远只渲染 playerView() 的产物，不直接碰 fullState。
 *
 * 现在跑在本地，等上服务端时，把这个函数搬到后端即可，
 * 上层规则和界面一行都不用改。
 */

import { CONFIG } from './config.ts';
import { activeExpansions } from './expansions.ts';
import { GATE } from './gods/data.ts';
import { visibleRites } from './gods/faith.ts';
import { hidesTerrainInFog } from './blackout.ts';
import { boardIdOf, boardIds, boardKindOf, boardOf, EARTH, idxOn } from './board.ts';
import { bridgeAt, migrateBridges, surfaceTerrain, isBridgeDef } from './bridges.ts';
import { migrateRuins } from './city.ts';
import { visibleMarks } from './marks.ts';
import { cityTiles, isHiddenFrom, unitHeightOf, visibleTilesOn, visionOf } from './rules.ts';
import { terrainHeightOf } from './terrain-defs.ts';
import { isAirborneUnit } from './height-terrain.ts';
import { terrainBlocksSight } from './sight.ts';
import type { BoardId, City, GameState, KnownCity, KnownUnit, PlayerId, Terrain, Unit } from './types.ts';
import { itemDefIn } from './items.ts';

export interface PlayerView {
  /** 可以直接喂给界面的状态：敌方单位已经被裁掉 */
  state: GameState;
  /**
   * **这份视图是哪一张图的**（2026-12-02 加）。
   *
   * `state` 已经换成那张图的宽高与格表了（见 `viewOnBoard`），但"是哪张图"
   * 这件事本身没有记下来——于是渲染层读到 `view.state.w` 时，
   * 它其实是"某张图的宽"，而代码写起来像是"地球的宽"。
   *
   * 加了这个字段，渲染层就能显式写 `boardOf(view.state, view.board)`
   * 或 `idxOn(view.state, view.board, x, y)`：编译器看得出这是哪张图，
   * 多图护栏也认得出来。**渲染层不许再假设自己是地球。**
   */
  board: BoardId;
  /**
   * **地球**的可见格索引。
   *
   * 历史字段：界面现在只画地球，所以它等于 `visibleByBoard.earth`。
   * 新代码（尤其是"当前显示哪张图"的渲染）应当读 `visibleByBoard`，
   * 不要假设 `visible` 覆盖了所有图。
   */
  visible: number[];
  /** 每张图各自的可见格；地图列表、切图渲染都读它 */
  visibleByBoard: Record<BoardId, number[]>;
  /** 联机迷雾中本席已确认的活目标。房间会裁掉技能来源，客户端不能据此重算视野。 */
  confirmedTargets?: ReadonlySet<string>;
  /** 记忆中但当前看不见的敌方单位，渲染成半透明幽灵 */
  ghosts: KnownUnit[];
  /**
   * 已探索、此刻却看不见的格，值是记忆里的地形。
   *
   * 只有「浓雾蔽野」会有内容：基础规则的雾不遮地图，这份表永远是空的。
   * 界面要照它画"记忆里的地形"，不能直接读 state.tiles —— 那是活数据，
   * 对面趁夜在河上架了座桥，我们不该立刻知道。
   */
  rememberedTiles: Map<number, Terrain>;
  /**
   * 每张图各自的"记忆里的地形"。
   *
   * `rememberedTiles` 是它在地球那一份的别名（浓雾扩展目前只作用于地球）。
   */
  rememberedByBoard: Record<BoardId, Map<number, Terrain>>;
  /** 已探索、此刻却看不见的城，值是记忆里的那一份样子（归属、时代、是否废墟） */
  rememberedCities: Map<string, KnownCity>;
  /**
   * 这一局连地形都藏吗？
   *
   * 只有「浓雾蔽野」是 true：基础规则的雾只遮单位，地形全图可见。
   * 界面靠它决定"雾外那一格"该怎么写——是照记忆画地形，还是干脆什么都不说。
   * 别在下游自己摸 `config.expansionIds`：那等于把某个扩展的 id 抄到第三处。
   */
  terrainHidden: boolean;
}

/** 这座城此刻有没有任何一格落在**它自己那张图**的视野里 */
function cityInSight(
  s: GameState,
  city: City,
  visibleSet: ReadonlySet<number>,
  id: BoardId,
): boolean {
  for (const t of cityTiles(city)) {
    if (visibleSet.has(idxOn(s, id, t.x, t.y))) return true;
  }
  return false;
}

/** 一张图上所有格子的索引，观战视角用 */
function allTilesOn(s: GameState, id: BoardId): Set<number> {
  const { w, h } = boardOf(s, id);
  const out = new Set<number>();
  for (let i = 0; i < w * h; i++) out.add(i);
  return out;
}

/**
 * @param reveal 全图视角：双 AI 观战、复盘、调试平衡时用。
 *               它只影响"给谁看"，不影响任何规则计算。
 */
/**
 * **别人**单位背包里的物品，逐件按 `ItemDef.visible` 裁。
 *   · `always`  → 留（对手看得见这件装备）
 *   · `never`   → 抹（丹药这种"底牌"）
 *   · `whenActive` → 只在 `on === true` 时留
 * 再问扩展的 `redactItem`（目前没人用，留给扩展追加）。
 */
function redactItems(
  s: GameState,
  u: Unit,
  viewer: PlayerId,
  exps: { hooks: { redactItem?: (c: { state: GameState; unit: Unit; viewer: PlayerId; item: { id: string; slot: string; uid: string } }) => boolean } }[],
): void {
  if (!Array.isArray(u.items) || u.items.length === 0) return;
  const kept = u.items.filter((it) => {
    const def = itemDefIn(s, it.id);
    if (!def) return false;
    if (def.visible === 'never') return false;
    if (def.visible === 'whenActive' && it.on !== true) return false;
    for (const e of exps) {
      if (e.hooks.redactItem?.({ state: s, unit: u, viewer, item: { id: it.id, slot: it.slot, uid: it.uid } })) return false;
    }
    return true;
  });
  if (kept.length === 0) delete u.items;
  else u.items = kept;
}

export function playerView(
  s: GameState,
  p: PlayerId,
  reveal = false,
  /**
   * **按视野裁剪，无视 `s.fog`**（2026-11-21）。
   *
   * `s.fog` 原本兼职两件事：玩家要不要看全图、以及 AI 能不能看见远处。
   * 于是"我要看全图"一关，AI 立刻全知——这轮用户报的就是这个。
   * 现在规则层的视野由这个参数单独控制：AI 传 `true`，玩家显示不传。
   */
  clipByVision = false,
  projectedVisibility?: Readonly<Record<BoardId, readonly number[]>>,
): PlayerView {
  /*
   * 每张图各算一份可见格。
   *
   * 多图之后这一步不能再只算地球：月球上的侦察兵不该点亮地球，
   * 地球的视野也不该把月球上的敌人漏下来。`visible` 是历史字段，
   * 保留成地球那一份——界面现在只画地球。
   */
  const ids = boardIds(s);
  const visibleByBoard: Record<BoardId, number[]> = {};
  const visibleSets: Record<BoardId, Set<number>> = {};
  for (const id of ids) {
    /*
     * 空间站全可见：站是自己的，虚空只是"还没铺"，不该像未探明地形那样黑着。
     * 而且站就几格大，核心舱视野 4 基本也全罩住了——这条只是把"基本"变成"一定"。
     */
    // 联机直接采用本席快照的可见格。单机的关卡点亮由 visibleTilesOn 统一并入。
    const set =
      projectedVisibility && !reveal
        ? new Set(projectedVisibility[id] ?? [])
        : reveal || boardKindOf(s, id) === 'station'
          ? allTilesOn(s, id)
          : visibleTilesOn(s, p, id);
    /*
     * ── 黑暗动乱 × 浓雾蔽野：暗影格重新被雾吞掉（2026-12-01）──────────
     *
     * 两个扩展同时开的时候，**暗影区域的格一律不给看**——
     * 除非此刻正被自己（或队友）的视野照着。
     *
     * ── 为什么这条联动说得通 ────────────────────────────────────
     *
     * 浓雾蔽野会记住走过的地方（`rememberedTiles`），但暗影是**会动**的、
     * 是主动侵蚀的东西。"走过的路它给你抹掉了"——这一条把浓雾那层
     * "记忆可靠"的假设拔掉了，正是"未知的恐怖"该有的样子。
     *
     * ── 为什么不加任何提示 ──────────────────────────────────────
     *
     * 作者 2026-12-01 明确要求：**不要提示**。暗影格和"未探明"长得一模一样，
     * 玩家分不清"我没去过"和"我去过但它把记忆抹了"——这个分不清本身就是恐怖。
     *
     * ── 实现上只做减法，不加新逻辑 ──────────────────────────────
     *
     * 剔掉之后，下游（`panel.ts` 的"未探明"那条路）自动就对了，
     * 单位筛选也会跟着把它们藏起来——所以这里不需要另外处理单位。
     *
     * **只在我方视角做**（`reveal` 是观战/复盘，要看全）。
     */
    visibleSets[id] = set;
    visibleByBoard[id] = Array.from(set);
  }
  const visible = visibleByBoard[EARTH] ?? [];
  const earthSet = visibleSets[EARTH] ?? new Set<number>();

  /* `state.itemTable` 里是带 `onUse` 函数的定义（不是存档数据，是缓存）；
   * `structuredClone` 遇到函数会抛 —— 克隆前把它摘掉（物品实例本身还在 `Unit.items`，不受影响）。 */
  const cloneSrc = 'itemTable' in s ? (({ itemTable: _drop, ...rest }) => rest as GameState)(s) : s;
  // 行军、避险与目标记忆属于各自的指挥者。雾中不能从另一方的 AI 计划读出位置。
  const focus = cloneSrc.aiFocus;
  const scoped = focus && !reveal && (s.fog || clipByVision)
    ? { ...cloneSrc, aiFocus: focus[p] ? { [p]: focus[p] } : {} } : cloneSrc;
  const cloned = migrateRuins(migrateBridges(structuredClone(scoped)));
  if (!reveal && s.fog && s.config.expansionIds.includes(GATE)) {
    cloned.custom = { ...cloned.custom, ...visibleRites(s, p) };
  }

  /*
   * 「反侦察」地形伪装：扩展的 `hideTerrain` 钩子可以让某一格在
   * **这个视角下看起来是另一种地形**（真身 `tile.terrain` 不动，规则/移动/可见性照旧）。
   *   · 只在 `reveal === false`（玩家 / AI 视角）时问——上帝关雾的全图视角（reveal=true）
   *     看到的是真身；
   *   · 装问的是 `cloned`（下发的那一份），不是原 state；所以只影响"看到的"。
   * 第一个用户：螺旋路（玩家看是平原）。
   */
  if (!reveal) {
    const hideExps = activeExpansions(s);
    for (const id of boardIds(s)) {
      const cb = boardOf(cloned, id);
      for (let i = 0; i < cb.tiles.length; i++) {
        const tile = cb.tiles[i];
        if (!tile) continue;
        for (const e of hideExps) {
          const h = e.hooks.hideTerrain;
          if (!h) continue;
          const seen = h({ state: s, board: id, x: i % cb.w, y: Math.floor(i / cb.w), terrain: tile.terrain, viewer: p });
          if (seen && seen !== tile.terrain) tile.terrain = seen;
        }
      }
    }
  }

  /*
   * 隐藏信息：有些"底牌"和视野无关，是设计上就不给对面看的。
   *
   * 修真包的丹药是第一个用户——对手能看见你身上的 buff（药力藏不住），
   * 但数不出你兜里还有几颗（那是底牌）。这一步必须放在"按雾筛单位"之前：
   * 无雾模式下也照裁，因为这不是"看不见"，是"本来就不该给"。
   *
   * 观战（reveal）不裁：复盘和双 AI 观战要看全。
   */
  if (!reveal) {
    const exps = activeExpansions(s);
    for (const u of cloned.units) {
      if (u.owner === p) continue;
      for (const e of exps) e.hooks.redactUnit?.({ state: s, unit: u, viewer: p });
      /* `Unit.items` 逐件按 `ItemDef.visible` 裁（always 留 / never 抹 / whenActive 只看 on）；
       * 再问一遍扩展的 `redactItem`（追加）。修真丹药是 `visible:'never'` → 整件抹掉。 */
      redactItems(s, u, p, exps);
    }
  }

  // 「浓雾蔽野」连地形一起遮。判断只做这一次，下游（面板、棋子）都读这个字段。
  const terrainHidden = s.fog && !reveal && hidesTerrainInFog(s.config.expansionIds);

  /*
   * "设计上不给看"的单位（敌方空间站里的舱段）。
   *
   * 和视野是两回事：外形（甲板铺到哪）是公开的，装了什么只能靠打出来。
   * 所以这条判据要在**两处**同时生效——
   *   · 活单位：一下发就全露了；
   *   · `memory.known` 里的幽灵：不筛的话"曾经看过"会留下一份完整布局，
   *     按 F12 就能读出对面哪一格有炮。
   * 无雾模式也照裁（同理 `redactUnit` 的注释）：这不是"看不见"，是"本来就不该给"。
   */
  const exps = activeExpansions(s);
  const concealed = (u: { type: string; x: number; y: number; board?: BoardId }): boolean => {
    for (const e of exps) {
      if (e.hooks.hideUnit?.({ state: s, unit: u, viewer: p })) return true;
    }
    return false;
  };

  if ((!s.fog && !clipByVision) || reveal) {
    cloned.units = cloned.units.filter((u) => u.owner === p || !concealed(u));
    // 无雾时幽灵表用不上，但 `memory` 是随 state 一起下发的：
    // 留着一份"对面哪一格有炮"的记忆，等于把这条规则废掉
    const own = cloned.memory?.[p];
    if (own) own.known = own.known.filter((k) => !concealed(k));
    return {
      state: cloned,
      // playerView 产出的都是地球那一份（别的图走 viewOnBoard 再裁）
      board: EARTH,
      visible,
      visibleByBoard,
      ghosts: [],
      rememberedTiles: new Map(),
      rememberedByBoard: {},
      rememberedCities: new Map(),
      terrainHidden: false,
    };
  }

  /*
   * 按**单位所在的那张图**筛。
   *
   * 不能再用一个全局 `visibleSet`：地球的索引 5 和月球图的索引 5 是两回事，
   * 拿错表会把月球上的敌人当成"在地球视野里"直接下发。
   */
  cloned.units = cloned.units.filter((u) => {
    if (u.owner === p) return true;
    if (concealed(u)) return false;
    const id = boardIdOf(u);
    const set = visibleSets[id];
    return !!set && set.has(idxOn(s, id, u.x, u.y)) && !isHiddenFrom(s, u, p);
  });

  /*
   * 格子上留的东西（水雷、地雷……）同样要按"该不该让他知道"裁一遍。
   *
   * 两条边界，别写反：
   *   · 自己布的永远看得见——不然埋完就忘了，等于给自己也埋了；
   *   · 别人布的默认看不见，只有"自己的单位贴到规定距离以内、且那一格在视野里"
   *     才算发现。视野外一律不给（否则按 F12 就是一整张雷区地图）。
   *
   * 目前留痕只在地球，所以这里用地球的可见集；等月球也能布雷再按图分组。
   */
  const visibleLoot = ({ x, y }: { x: number; y: number }) => earthSet.has(idxOn(s, EARTH, x, y));
  if (cloned.chests) cloned.chests = cloned.chests.filter(visibleLoot);
  if (cloned.drops) cloned.drops = cloned.drops.filter(visibleLoot);
  if (cloned.marks) {
    cloned.marks = visibleMarks(s, p, (i) => earthSet.has(i));
  }

  // 看不见的格只保留自己修的桥，或上次观察到的桥面。
  const ownBridges = new Set(s.units.filter((u) => u.owner === p && isBridgeDef(s.unitTypes[u.type])).map((u) => u.id));
  const rememberedBridges = cloned.memory[p]?.bridgesByBoard;
  for (const id of ids) {
    const board = boardOf(cloned, id);
    const visibleHere = visibleSets[id]!;
    const known = rememberedBridges?.[id];
    for (let i = 0; i < board.tiles.length; i++) {
      const tile = board.tiles[i];
      if (!tile || visibleHere.has(i)) continue;
      const bridge = bridgeAt(tile);
      if (bridge?.source === 'unit' && ownBridges.has(bridge.unitId)) continue;
      if (known?.[i]) tile.bridge = { source: 'memory' };
      else if (bridge) delete tile.bridge;
    }
  }

  // 战况烈度账本只留自己的那一份。
  //
  // 对方的账本里记着"他的哪些格子挨了打"——那等于把他部队的位置和交火点
  // 直接送给对手。视图层的老规矩：不是自己的东西不下发。
  if (cloned.heat) {
    for (const key of Object.keys(cloned.heat)) {
      if (key !== p) delete cloned.heat[key];
    }
  }

  const seenIds = new Set(cloned.units.map((u) => u.id));
  const mem = cloned.memory[p];
  /*
   * 记忆里也要过一遍「整块不给看」。
   *
   * 不筛的话，敌方空间站的舱段会被记成幽灵：它们**永远**不在 `cloned.units`
   * 里，于是每一次刷新都"失踪"，每一帧都画成半透明的影子——既泄露布局，
   * 又让那座站永远在闪烁。直接把它从下发的记忆里删掉，等于"从没看见过"。
   */
  mem.known = mem.known.filter((k) => !concealed(k));
  const ghosts = mem.known.filter((k) => !seenIds.has(k.id));

  /*
   * 浓雾才需要"记忆里的地图"：它连地形和城市一起遮，
   * 走过路过的地方必须留个样子，否则第二次经过等于第一次来。
   *
   * 每张图一份。地球同时回填老的 `rememberedTiles`：那个字段界面还在读，
   * 而且浓雾目前只作用于地球。
   */
  const rememberedByBoard: Record<BoardId, Map<number, Terrain>> = {};
  const rememberedTiles = new Map<number, Terrain>();
  const rememberedCities = new Map<string, KnownCity>();
  if (terrainHidden) {
    for (const id of ids) {
      const map = new Map<number, Terrain>();
      /*
       * 地球这一份要把老的 `mem.tiles` 合并进来：
       * 它已经写进老存档，而且有些测试/工具只往那一份里记。
       * 两份同源时值相同，合并只是让"只有其中一份"的数据都不丢。
       */
      const memTiles =
        id === EARTH
          ? { ...(mem.tilesByBoard?.[EARTH] ?? {}), ...(mem.tiles ?? {}) }
          : (mem.tilesByBoard?.[id] ?? {});
      const set = visibleSets[id] ?? new Set<number>();
      const board = boardOf(cloned, id);
      for (const [key, terrain] of Object.entries(memTiles)) {
        const i = Number(key);
        if (set.has(i)) continue; // 眼前看得见，按活的画
        if (!board.tiles[i]) continue; // 地图缩小过，老记忆越界了
        map.set(i, terrain);
      }
      rememberedByBoard[id] = map;
      if (id === EARTH) for (const [i, terrain] of map) rememberedTiles.set(i, terrain);
    }
    for (const snap of mem.cities ?? []) {
      const city = cloned.cities.find((c) => c.id === snap.id);
      if (!city) continue; // 城已经没了，这份记忆作废
      if (cityInSight(s, city, earthSet, EARTH)) continue; // 眼前看得见，用活的
      rememberedCities.set(snap.id, snap);
    }
  }

  let confirmedTargets: Set<string> | undefined;
  if (projectedVisibility && s.fog) {
    // 不含幽灵、上次见到的城或仅在地形上公开的城墙。
    confirmedTargets = new Set(cloned.units.map(u => u.id));
    for (const city of cloned.cities) {
      const id = boardIdOf(city);
      const seen = visibleSets[id];
      if (city.statsKnown !== false && seen && cityInSight(s, city, seen, id)) confirmedTargets.add(city.id);
    }
  }
  return {
    state: cloned,
    confirmedTargets,
    // 同上：这里是地球那一份
    board: EARTH,
    visible,
    visibleByBoard,
    ghosts,
    rememberedTiles,
    rememberedByBoard,
    rememberedCities,
    terrainHidden,
  };
}

/**
 * 把一份视图裁成"只看某一张图"。
 *
 * 渲染层（`ui/board.ts`）是按"一个 state 一张图"写的，一千多行，不值得为了
 * 多图去改它。所以切图时给它一份**替身视图**：宽高、格子、单位、城市都换成
 * 目标图的那一份，其余字段（config / unitTypes / players）原样保留。
 *
 * ⚠️ 地球也一样要裁。以前地球走的是"原样返回"的快路径，于是月球上的兵
 * 跟着 `state.units` 一起被画到地球上（同一个坐标）——实机上看到的就是
 * "月球的兵和月球基地出现在地球"（2026-11-10 第二次反馈）。
 * 只有当所有单位、城市、幽灵本来就在地球上时，这份视图才真的只是地球那一份。
 */
/**
 * **某个单位自己的视野**（2026-12-17）：以它为中心的视野圆（同图、遮挡/超感知同口径）。
 *
 * 2026-12-19：`uncontrolled` 删掉后引擎本身不再用它建立 playerView（所有单位都用 owner 的
 * 视野），这里留给测试/诊断用来验证"这个单位单独能看见哪些格"。
 */
export function visibleTilesForUnit(s: GameState, u: Unit): Set<number> {
  const out = new Set<number>();
  const id = boardIdOf(u);
  const board = boardOf(s, id);
  const r = visionOf(s, u);
  const unblocked = (s.unitTypes[u.type]?.abilities ?? []).includes('super-sense');
  const airborne = isAirborneUnit(s, u);
  // 这个单位自己的高度修正（unitHeightOf − 脚下地形高度）
  const obsDelta = unitHeightOf(s, u) - terrainHeightOf(surfaceTerrain(board.tiles[u.y * board.w + u.x]) ?? 'plain');
  for (let dy = -r; dy <= r; dy++) {
    for (let dx = -r; dx <= r; dx++) {
      if (Math.abs(dx) + Math.abs(dy) > r) continue; // 曼哈顿圆（和 inVisionRange 同口径？先按曼哈顿）
      const x = u.x + dx;
      const y = u.y + dy;
      if (x < 0 || y < 0 || x >= board.w || y >= board.h) continue;
      if (!airborne && !unblocked && terrainBlocksSight(s, id, u.x, u.y, x, y, obsDelta)) continue;
      out.add(y * board.w + x);
    }
  }
  return out;
}

export function viewOnBoard(view: PlayerView, id: BoardId): PlayerView {
  const units = view.state.units.filter((u) => boardIdOf(u) === id);
  const cities = view.state.cities.filter((c) => boardIdOf(c) === id);
  const ghosts = view.ghosts.filter((g) => boardIdOf(g) === id);

  if (
    id === EARTH &&
    units.length === view.state.units.length &&
    cities.length === view.state.cities.length &&
    ghosts.length === view.ghosts.length
  ) {
    return view.board === EARTH ? view : { ...view, board: EARTH };
  }

  const b = boardOf(view.state, id);
  return {
    ...view,
    board: id,
    state: {
      ...view.state,
      w: b.w,
      h: b.h,
      tiles: b.tiles,
      units,
      cities,
      // 留痕（水雷、火场）只在地球上，别的图先不给
      marks: id === EARTH ? view.state.marks : [],
      mineSites: id === EARTH ? view.state.mineSites : undefined,
    },
    visible: view.visibleByBoard[id] ?? [],
    rememberedTiles: view.rememberedByBoard[id] ?? new Map(),
    ghosts,
  };
}

/**
 * 棋盘视图染色的可见性过滤：有雾就只留看得见的格子。
 *
 * 闸门收在这里而不是各个扩展的 `cells` 里，因为**所有**棋盘视图都走同一条路
 * （天气、灵气、热度……），逐个扩展去记得"我该不该过滤"迟早漏一个。
 *
 * 为什么连"只遮单位"的基础雾也要裁：扩展算的是**全图**的场——温度湿度由地形
 * 推出来，灵气浓度里还掺着对面灵田、灵泉的贡献。整张铺开就等于白送一张敌方
 * 建筑与地形分布图：一座灵田就是一团深绿，"这一片在下雨"就等于说那边不是沙漠。
 * 地形本身在基础雾里是公开的（棋盘上一直画着），但**由地形推出来的场**不是。
 *
 * `visible` 传这一帧 `playerView` 已经算好的那一份：观战 / 复盘拿到的是全图，
 * 所以这里不必再判断"是不是在观战"。
 *
 * 被裁掉的格**不画成灰色**：灰度本身也在说"这里有东西"，留白才是真的一无所知。
 */
export function onlyVisibleCells<T extends { x: number; y: number }>(
  s: GameState,
  visible: readonly number[],
  cells: readonly T[],
  /** `visible` 是哪张图的格号。不传 = 地球（老调用点一个都不用改） */
  board: BoardId = EARTH,
): readonly T[] {
  if (!s.fog) return cells;
  const vis = new Set(visible);
  return cells.filter((c) => vis.has(idxOn(s, board, c.x, c.y)));
}

/** 视野外的格子亮度，用于渲染时压暗。返回 0-1 */
export function tileDim(visibleSet: ReadonlySet<number>, s: GameState, x: number, y: number): number {
  if (!s.fog) return 0;
  return visibleSet.has(idxOn(s, EARTH, x, y)) ? 0 : CONFIG.fogDim;
}
