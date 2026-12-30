/**
 * 沙盒：上帝模式的落子操作。
 *
 * 为什么不走 applyAction：那些动作是"规则允许玩家做的事"，每一步都要过
 * 回合、金币、产线、编制四道门。而这里要的恰恰是**绕过门**——凭空摆一个
 * 坦克、凭空立一座城、把碍事的东西擦掉。它不是规则内的一个动作，
 * 它是规则的出入口，所以单独一层纯函数。
 *
 * 但"摆得合不合理"仍然借 rules 的判断（canStandAt 那一条）：
 * 船摆到山顶上、两个单位叠在同一层，之后每一次寻路和每一发攻击
 * 都要跟这个局面较劲。沙盒可以不要钱，不能不要"这是个合法局面"。
 *
 * 一律"克隆再改"：调用方失败时要能整块丢掉，不留半截状态。
 */

import { earthW, earthH, earthTiles } from './query.ts';
import { ammoOf } from './ability-registry.ts';
import { isNaval } from './naval.ts';
import { TERRAIN_DEFS, terrainNameOf } from './terrain-defs.ts';
import { boardIdOf, boardOf, EARTH } from './board.ts';
import { bridgeAt, layUnitBridge, removeUnitBridge, settleCompletedBridges, isBridgeDef } from './bridges.ts';

import { placeCityUnit } from './city.ts';
import { activeExpansions, eraCeilingOf } from './expansions.ts';
import { unitInLayerOn, unitLayer, canStandAt, cityAt, citySizeOf, coversTile, abilityApi, addSeat, removeSeat, refreshMemory } from './rules.ts';
import { footprintOf, tilesOfUnit } from './query.ts';
import { marksOf, removeMark } from './marks.ts';
import type { Board, BoardId, GameState, ItemInstance, PlayerId, Terrain, Unit } from './types.ts';
import { godFreeItem, PLAYER_ORDER, seatsOf } from './types.ts';
import { addItem, canAddItem, itemDefIn, itemTableFor } from './items.ts';

export type SandboxResult = { ok: true; state: GameState } | { ok: false; reason: string };

/**
 * 克隆一份局面再改。
 *
 * `state.itemTable` 里是带 `onUse` 函数的物品定义（缓存，不是
 * 存档数据）——`structuredClone` 遇到函数会抛，所以先摘掉、克隆后再按扩展拼回来。
 */
const clone = (s: GameState): GameState => {
  let src = s;
  if ('itemTable' in s) {
    const { itemTable: _drop, ...rest } = s as GameState & { itemTable?: unknown };
    src = rest as GameState;
  }
  const next = structuredClone(src);
  if ('itemTable' in s) next.itemTable = itemTableFor(next.config.expansionIds);
  return next;
};

/** 摆一个单位。金币、产线、编制、城市等级一概不看，只看"这格站不站得住"。 */
export function placeUnit(
  s: GameState,
  owner: PlayerId,
  type: string,
  x: number,
  y: number,
  /** 摆到**哪张图**（2026-12-02 加；缺省地球）。上帝模式在月球/空间站上摆兵时传当前图 */
  board: BoardId = EARTH,
): SandboxResult {
  const def = s.unitTypes[type];
  if (!def) return { ok: false, reason: '这一局里没有这个兵种' };
  const grid = boardOf(s, board);
  if (x < 0 || y < 0 || x >= grid.w || y >= grid.h) return { ok: false, reason: '点到棋盘外面了' };

  // 对方的城里不放兵。
  //
  // 不是不允许（canStandAt 根本不管城归谁），而是故意堵住：在敌人的城里
  // 摆一个兵，会产生一个规则层从没设计过的局面——城既没被攻陷也没被包围，
  // 却站着敌方部队，"占城"那套判定永远不会触发。想打城就在城外面摆兵。
  const city = cityAt(s, x, y, board);
  if (city?.owner && city.owner !== owner) {
    return { ok: false, reason: `这是${s.players[city.owner].name}的城，兵摆不进去` };
  }

  const tile = grid.tiles[y * grid.w + x];
  if (!tile) return { ok: false, reason: '点到棋盘外面了' };

  // 建筑走建造那一套地形规则（buildOn），不是走位那一套。
  //
  // 两者的差别就在桥上：桥的 buildOn 是 ['water']，而 canStandAt 会以
  // "陆军不能站水里"把它挡掉——用 canStandAt 判建筑，结果就是沙盒里
  // 一座桥都架不起来，而桥恰恰是最想摆上来试的东西之一。
  if (def.buildOn) {
    if (bridgeAt(tile)) return { ok: false, reason: '这里已经有桥面了' };
    if (!def.buildOn.includes(tile.terrain)) {
      const names = def.buildOn.map((t) => terrainNameOf(t)).join('、');
      return { ok: false, reason: `${def.name} 只能建在${names}上` };
    }
    if (unitInLayerOn(s, board, x, y)) {
      return { ok: false, reason: '这一格已经站着东西了' };
    }
  } else if (!canStandAt(s, x, y, type, {}, board)) {
    const why = isNaval(def) ? '船只能停在水上、桥面或浅滩上' : '这一格站不住（水、山，或者已经有人了）';
    return { ok: false, reason: `${def.name}：${why}` };
  }

  const next = clone(s);
  const unit: Unit = {
    id: `u${next.nextUnitSeq++}`,
    type,
    owner,
    x,
    y,
    ...(board === EARTH ? {} : { board }),
    hp: def.maxHp,
    kills: 0,
    // 摆上场就能动、能打：沙盒里没有"刚造出来要等一回合"这回事，
    // 玩家摆完点「交给 AI」就是要立刻看到它参战。
    moved: false,
    acted: false,
    ...(ammoOf(def) > 0 ? { custom: { ammoPlus: { left: ammoOf(def) } } } : {}),
  };
  next.units.push(unit);
  layUnitBridge(next, unit);
  settleCompletedBridges(next);
  // 上帝模式摆兵也算“出场”（2026-12-17）：玩家直接摆出的兵也要有美术/标记
  for (const e of activeExpansions(next)) {
    e.hooks.onUnitSpawned?.({ state: next, unit, api: abilityApi });
  }
  return { ok: true, state: next };
}

/** 城的 id 是 c1、c2……这里取"下一个没用过的号"，别跟建城时撞上 */
function nextCityId(s: GameState): string {
  let n = 1;
  for (const c of s.cities) {
    const m = /^c(\d+)$/.exec(c.id);
    if (m?.[1]) n = Math.max(n, Number(m[1]) + 1);
  }
  return `c${n}`;
}

/**
 * 这块 2×2 能不能盖城：不能的话返回原因，能就返回 null。
 *
 * 抽出来是因为界面要**先把能放的位置点亮**（2×2 的角在哪儿是有讲究的，
 * 光靠点错再弹提示得试十几次）。点亮和真盖必须共用一份判断，
 * 否则会出现"橙格亮着，点下去说不合法"。
 */
export function sandboxCityProblem(s: GameState, left: number, top: number): string | null {
  const size = citySizeOf(s);
  if (left < 0 || top < 0 || left + size > earthW(s) || top + size > earthH(s)) {
    return `城要占 ${size}×${size} 格，这个角放不下`;
  }

  for (let dy = 0; dy < size; dy++) {
    for (let dx = 0; dx < size; dx++) {
      const tile = earthTiles(s)[(top + dy) * earthW(s) + (left + dx)];
      if (!tile) continue;
      if (tile.cityId) return '这里有城了，城不能叠着盖';
      if (bridgeAt(tile)) return '城不能盖在桥面上';
      if (tile.terrain === 'water') return '城不能盖在水上';
      if (tile.terrain === 'mountain') return '城不能盖在高山上';
    }
  }

  const blocked = s.units.find(
    (u) => u.x >= left && u.x < left + size && u.y >= top && u.y < top + size,
  );
  if (blocked) return '城底下还站着一个单位，先把它擦掉';

  return null;
}

/**
 * 盖一座城。left/top 是 2×2 的左上角（和建城时一个意思）。
 *
 * 压在水上、山上、别的城上、还有单位站着的格子上都不行：
 * 城会把这四格地形改成 city，被压在底下的东西既不会被"顶出来"，
 * 也不会被"收进城"，只会变成一个谁都解释不清的局面。
 */
/**
 * 上帝模式给单位塞一件物品。
 *
 * 口径（用户 2026-12-20 拍板）：**免费、不看费用**；上帝模式默认（`godFreeItem`）连
 * **槽位上限也不看**（`freeItem !== false`）——用户实机测丹药要先能往单位身上塞；
 * 槽位**类型**仍要认（不写那种槽的兵种塞不进去）。
 *
 * 走 `items.addItem` 同一套（`Unit.items`、`uid` 发号、本局表检查），所以和正常拾取
 * 得到的是**同一种实例**，面板/激活/放下都认。
 */
export function placeItem(
  s: GameState,
  unitId: string,
  itemId: string,
  opts: { free?: boolean } = {},
): SandboxResult {
  const def = itemDefIn(s, itemId);
  if (!def) return { ok: false, reason: '这一局没有这种物品' };
  const target = s.units.find((u) => u.id === unitId);
  if (!target) return { ok: false, reason: '没有选中单位' };
  if (opts.free !== false && !godFreeItem(s)) {
    /* 不是上帝模式（没有 config.god）：照普通规则判槽位上限 */
    const why = canAddItem(s, target, def);
    if (why) return { ok: false, reason: why };
  }
  const next = clone(s);
  const unit = next.units.find((u) => u.id === unitId)!;
  const r = addItem(next, unit, itemId);
  if (typeof r === 'string') return { ok: false, reason: r };
  return { ok: true, state: next };
}

/**
 * 上帝模式「能力管理」：往单位身上**加一条能力**（`extraAbilities`，后天永久能力）。
 *
 * 免费、不查来源、不查信息深度——上帝模式就是拿来试的。克隆再改（同 placeItem）。
 * 已经在身上 → 返回 ok（幂等，不重复加）。
 */
export function addExtraAbility(s: GameState, unitId: string, abilityId: string): SandboxResult {
  const target = s.units.find((u) => u.id === unitId);
  if (!target) return { ok: false, reason: '没有选中单位' };
  if (!abilityId) return { ok: false, reason: '没有选择能力' };
  const next = clone(s);
  const unit = next.units.find((u) => u.id === unitId)!;
  /* 先天能力被关过（`abilitiesOff`）→ 这次加 = 取消屏蔽（先天本来就该有它，不用再塞 extra） */
  if (unit.abilitiesOff?.includes(abilityId)) {
    const rest = unit.abilitiesOff.filter((x) => x !== abilityId);
    if (rest.length === 0) delete unit.abilitiesOff;
    else unit.abilitiesOff = rest;
    return { ok: true, state: next };
  }
  /* 兵种自带（先天）已有它 → 不用再加（幂等） */
  if (next.unitTypes[unit.type]?.abilities?.includes(abilityId)) return { ok: true, state: next };
  const list = unit.extraAbilities ?? [];
  if (!list.includes(abilityId)) unit.extraAbilities = [...list, abilityId];
  return { ok: true, state: next };
}

/** 上帝模式「能力管理」：从单位身上**删掉一条能力**（`extraAbilities` 里那一条） */
export function removeExtraAbility(s: GameState, unitId: string, abilityId: string): SandboxResult {
  const target = s.units.find((u) => u.id === unitId);
  if (!target) return { ok: false, reason: '没有选中单位' };
  const next = clone(s);
  const unit = next.units.find((u) => u.id === unitId)!;
  const list = unit.extraAbilities ?? [];
  if (list.includes(abilityId)) {
    const rest = list.filter((id) => id !== abilityId);
    if (rest.length === 0) delete unit.extraAbilities;
    else unit.extraAbilities = rest;
    return { ok: true, state: next };
  }
  /* 不是后天 → 看是不是先天（兵种自带）：是 → 记进 `abilitiesOff`（屏蔽名单，能力合并时过滤） */
  if (next.unitTypes[unit.type]?.abilities?.includes(abilityId)) {
    if (!unit.abilitiesOff?.includes(abilityId)) unit.abilitiesOff = [...(unit.abilitiesOff ?? []), abilityId];
    return { ok: true, state: next };
  }
  return { ok: false, reason: '身上没有这条能力' };
}

/** 塞物品之后的实例（给界面提示用）——`placeItem` 成功时最后一个 items 就是新放的那件 */
export function lastPlacedItem(u: Unit): ItemInstance | undefined {
  const list = u.items;
  return Array.isArray(list) && list.length > 0 ? list[list.length - 1] : undefined;
}

export function placeCity(
  s: GameState,
  owner: PlayerId,
  left: number,
  top: number,
  era: number,
): SandboxResult {
  const problem = sandboxCityProblem(s, left, top);
  if (problem) return { ok: false, reason: problem };

  const size = citySizeOf(s);
  // 上帝模式也不许造出一座"这一局根本升不到"的城：那种城没有兵种可造，
  // 面板上时代是 6、兵表里却一件六代装备都没有——看着像 bug，其实就是。
  const lv = Math.max(1, Math.min(eraCeilingOf(s), Math.round(era)));
  const next = clone(s);
  next.cities.push(placeCityUnit(next, {
    id: nextCityId(next),
    x: left,
    y: top,
    size,
    owner,
    era: lv,
  }));
  return { ok: true, state: next };
}

/**
 * 擦掉一格上的东西：先擦单位，擦空了再擦城。
 *
 * 顺序是有意的：单位能叠（飞行压在地面单位头上），擦的时候永远先擦最上面
 * 那个——手上是橡皮，看到的就该是"最上面那一层先没"。城被擦掉之后那四格
 * 退回平原：沙盒里没有"废墟"这个概念，留一片不能站人的瓦砾只会碍事。
 */
export function removeAt(
  s: GameState,
  x: number,
  y: number,
  /** 擦**哪张图**（2026-12-02 加；缺省地球） */
  board: BoardId = EARTH,
): SandboxResult {
  const grid = boardOf(s, board);
  if (x < 0 || y < 0 || x >= grid.w || y >= grid.h) return { ok: false, reason: '点到棋盘外面了' };
  const next = clone(s);
  const nextGrid = boardOf(next, board);

  const here = next.units.filter((u) => boardIdOf(u) === board && u.x === x && u.y === y);
  if (here.length > 0) {
    const victim = here[here.length - 1]!;
    next.units = next.units.filter((u) => u.id !== victim.id);
    removeUnitBridge(next, victim);
    return { ok: true, state: next };
  }

  const tile = nextGrid.tiles[y * nextGrid.w + x];
  if (tile?.bridge?.source === 'map' || tile?.bridge?.source === 'built') {
    delete tile.bridge;
    return { ok: true, state: next };
  }
  const city = tile?.cityId ? next.cities.find((c) => c.id === tile.cityId) : null;
  if (city) {
    next.cities = next.cities.filter((c) => c.id !== city.id);
    for (const t of nextGrid.tiles) {
      if (t.cityId !== city.id) continue;
      t.cityId = null;
      t.terrain = 'plain';
    }
    return { ok: true, state: next };
  }

  /*
   * 地上的留痕（2026-12-17 用户）：橡皮也擦这一格的 mark —— 粉末雨、地雷、火场……
   * 一格可能叠了多条（比如同一格的粉末 + 别的），**一次擦掉这一格的全部**。
   * 留痕没有 board 字段（目前只在地球），所以不按 board 过滤。
   */
  const hereMarks = marksOf(next).filter((m) => m.x === x && m.y === y);
  if (hereMarks.length > 0) {
    for (const m of hereMarks) removeMark(next, m.id);
    return { ok: true, state: next };
  }

  return { ok: false, reason: '这一格上没有东西' };
}


/* ── 框选与批量操作（2026-11-10） ────────────────────────────────────────
 *
 * 上帝模式以前只有"一笔一笔地摆/擦"。摆一场三十个单位的歼灭战要点三十下，
 * 想清掉半个棋盘得一个一个擦——这不是"绕过规则"，这就是"手酸"。
 *
 * 这一组是**纯函数**：给一个矩形，返回新状态和"做了几件、跳过几件"。
 * 界面那边只负责"选区怎么来、结果怎么说"，一行规则都不写死在里面。
 *
 * 三个共同的取舍：
 *   · 只认**格坐标**，不认屏幕：矩形在 main.ts 里由两次 pointer 点算出来；
 *   · 一律"克隆再改"，失败整块丢掉，不留半截状态（和上面那些单点操作一致）；
 *   · 批量操作**能跳过的就跳过、并报数**，不因为一格不合格就把整批撤掉——
 *     "刷一片地形"里有座城很正常，为它让整个操作失败是帮倒忙。
 */

/** 矩形选区：含两个端点，字段已归一（x0 ≤ x1） */
export interface Rect {
  x0: number;
  y0: number;
  x1: number;
  y1: number;
}

/** 两次点击之间的矩形，顺序随便给（斜着拖是常态） */
export function rectOf(a: { x: number; y: number }, b: { x: number; y: number }, w: number, h: number): Rect {
  const x0 = Math.max(0, Math.min(a.x, b.x));
  const y0 = Math.max(0, Math.min(a.y, b.y));
  const x1 = Math.min(w - 1, Math.max(a.x, b.x));
  const y1 = Math.min(h - 1, Math.max(a.y, b.y));
  return { x0, y0, x1, y1 };
}

export function rectW(r: Rect): number {
  return r.x1 - r.x0 + 1;
}

export function rectH(r: Rect): number {
  return r.y1 - r.y0 + 1;
}

/** 选区里的单位：**按覆盖格算**，2×2 的建筑只要压到一格就算选中 */
export function unitsInRect(s: GameState, r: Rect): Unit[] {
  return s.units.filter((u) => {
    for (let y = r.y0; y <= r.y1; y += 1) {
      for (let x = r.x0; x <= r.x1; x += 1) if (coversTile(s, u, x, y)) return true;
    }
    return false;
  });
}

/** 批量删兵。城留着——"删兵"和"拆城"是两件事，别一个按钮干两件 */
export function deleteUnitsInRect(
  s: GameState,
  r: Rect,
): { ok: true; state: GameState; removed: number } | { ok: false; reason: string } {
  const doomed = unitsInRect(s, r);
  if (doomed.length === 0) return { ok: false, reason: '选区里没有单位' };
  const ids = new Set(doomed.map((u) => u.id));
  const next = clone(s);
  next.units = next.units.filter((u) => !ids.has(u.id));
  for (const u of doomed) removeUnitBridge(next, u);
  return { ok: true, state: next, removed: doomed.length };
}

/** 批量刷地形：城格和有兵站着的格跳过，报数给界面 */
export function paintRect(
  s: GameState,
  r: Rect,
  terrain: Terrain,
): { ok: true; state: GameState; painted: number; skipped: number } | { ok: false; reason: string } {
  if (!paintTerrainsFor(s).includes(terrain)) return { ok: false, reason: '这种地形不能直接刷' };
  const next = clone(s);
  let painted = 0;
  let skipped = 0;
  for (let y = r.y0; y <= r.y1; y += 1) {
    for (let x = r.x0; x <= r.x1; x += 1) {
      const t = next.tiles[y * next.w + x];
      if (!t) {
        skipped += 1;
        continue;
      }
      if (t.cityId || next.units.some((u) => coversTile(next, u, x, y))) {
        skipped += 1;
        continue;
      }
      if (t.terrain === terrain) {
        skipped += 1;
        continue;
      }
      t.terrain = terrain;
      if (terrain === 'deep') delete t.bridge;
      painted += 1;
    }
  }
  if (painted === 0) return { ok: false, reason: '选区里没有能改的格子（城和兵都站在上面？）' };
  return { ok: true, state: next, painted, skipped };
}

/**
 * 批量放兵：**只填空格**，每格一个。
 *
 * `cap` 是安全阀：9×9 的选区一口气放 81 个兵，局就跑不动了（AI 每帧都要遍历）。
 * 到顶就停手并把 `capped` 报给界面，让人知道"没放完"而不是以为选区别名。
 */
export function fillUnitsInRect(
  s: GameState,
  r: Rect,
  owner: PlayerId,
  type: string,
  cap = 120,
): { ok: true; state: GameState; placed: number; skipped: number; capped: boolean } | { ok: false; reason: string } {
  const def = s.unitTypes[type];
  if (!def) return { ok: false, reason: '这一局里没有这个兵种' };
  const next = clone(s);
  let placed = 0;
  let skipped = 0;
  for (let y = r.y0; y <= r.y1; y += 1) {
    for (let x = r.x0; x <= r.x1; x += 1) {
      if (placed >= cap) return { ok: true, state: next, placed, skipped, capped: true };
      if (!canStandAt(next, x, y, type)) {
        skipped += 1;
        continue;
      }
      next.units.push({
        id: `u${next.nextUnitSeq++}`,
        type,
        owner,
        x,
        y,
        hp: def.maxHp,
        kills: 0,
        moved: true,
        acted: true,
        bornTurn: next.turn,
        ...(ammoOf(def) > 0 ? { custom: { ammoPlus: { left: ammoOf(def) } } } : {}),
      });
      placed += 1;
    }
  }
  if (placed === 0) return { ok: false, reason: '选区里没有能站下它的空格' };
  return { ok: true, state: next, placed, skipped, capped: false };
}

/**
 * 整体平移选区内所有单位（含 2×2 的建筑）。
 *
 * **要么全动、要么全不动**：只要有一个会被推到棋盘外、或者落点站不下，
 * 整笔就拒绝。半截平移比不动糟得多——兵散了一半、队形全乱，而玩家是按
 * "整体挪一格"去想的。
 *
 * 判落点前先把自己这一批从盘上摘掉：否则"整个方阵往前一步"里，
 * 每个人都会撞到前面的自己人。
 */
export function translateUnitsInRect(
  s: GameState,
  r: Rect,
  dx: number,
  dy: number,
): { ok: true; state: GameState; moved: number } | { ok: false; reason: string } {
  const movers = unitsInRect(s, r);
  if (movers.length === 0) return { ok: false, reason: '选区里没有单位' };
  const ids = new Set(movers.map((u) => u.id));
  const next = clone(s);
  next.units = next.units.filter((u) => !ids.has(u.id));

  for (const u of movers) removeUnitBridge(next, u);

  // 已经占住的格（没在移动的那批人）
  const taken = new Set<string>();
  for (const u of next.units) for (const t of tilesOfUnit(next, u)) taken.add(`${unitLayer(next, u)}:${t.y * next.w + t.x}`);

  const movedUnits: Unit[] = [];
  for (const u of movers) {
    const nx = u.x + dx;
    const ny = u.y + dy;
    const n = footprintOf(next, u);
    if (nx < 0 || ny < 0 || nx + n > next.w || ny + n > next.h) {
      return { ok: false, reason: '有单位会被推到棋盘外面' };
    }
    for (const t of tilesOfUnit(next, { ...u, x: nx, y: ny })) {
      const i = `${unitLayer(next, u)}:${t.y * next.w + t.x}`;
      if (taken.has(i)) return { ok: false, reason: `(${t.x},${t.y}) 已经有人站着了` };
      taken.add(i);
    }
    // 地形/层级合法性交给 canStandAt；它看的是"这一格能不能站这个兵"
    const def = next.unitTypes[u.type];
    const tile = next.tiles[ny * next.w + nx];
    const suitable = isBridgeDef(def)
      ? !!tile && !bridgeAt(tile) && def.buildOn?.includes(tile.terrain)
      : canStandAt(next, nx, ny, u.type, { moving: u });
    if (!suitable) {
      return { ok: false, reason: `(${nx},${ny}) 这个兵站不上去` };
    }
    movedUnits.push({ ...u, x: nx, y: ny });
  }
  next.units.push(...movedUnits);
  for (const u of movedUnits) layUnitBridge(next, u);
  return { ok: true, state: next, moved: movedUnits.length };
}

/** 把一方摆上去的兵全部撤走（城留着——城是靶子，不是"部队"） */
export function clearUnits(s: GameState, owner: PlayerId): SandboxResult {
  const next = clone(s);
  const doomed = next.units.filter((u) => u.owner === owner);
  if (doomed.length === 0) return { ok: false, reason: '这一方本来就没有兵' };
  next.units = next.units.filter((u) => u.owner !== owner);
  for (const u of doomed) removeUnitBridge(next, u);
  return { ok: true, state: next };
}

/**
 * **把一个阵营（席位）整个删掉**（上帝模式「世界修改 → 阵营管理」的「删除阵营」）。
 *
 * 做三件事：清走它的兵、清掉它名下的城（变回平地）、把它从 `s.seats` 摘掉。
 * 席位是数据（`s.seats` / `seatsOf`），摘掉之后它就不参与轮转、不再出现在面板里。
 *
 * 留一条底线：**场上至少留两家**——全删光就没法玩了（`s.current` 指向一个不存在的席位，
 * 轮转也会停死）。已经只剩两家时拒绝，并给出原因。
 *
 * 和其它沙盒动作一样：克隆再改，失败整块丢掉。
 */
export function removeSeatWithThings(s: GameState, owner: PlayerId): SandboxResult {
  const remaining = seatsOf(s).filter((p) => p !== owner);
  if (remaining.length < 2) {
    return { ok: false, reason: '场上至少得留两家阵营（再删就没法玩了）' };
  }
  const next = clone(s);
  const doomed = next.units.filter((u) => u.owner === owner);
  next.units = next.units.filter((u) => u.owner !== owner);
  for (const u of doomed) removeUnitBridge(next, u);
  /* 它名下的城：删掉（和橡皮擦城一个效果：城格退回平地） */
  const gone = new Set(next.cities.filter((c) => c.owner === owner).map((c) => c.id));
  if (gone.size > 0) {
    next.cities = next.cities.filter((c) => !gone.has(c.id));
    for (const grid of [next.tiles, ...Object.values(next.boards ?? {}).map((b) => b.tiles)]) {
      for (const t of grid) {
        if (t.cityId && gone.has(t.cityId)) {
          t.cityId = null;
          t.terrain = 'plain';
        }
      }
    }
  }
  removeSeat(next, owner);
  /* 当前行动方被删了 → 落到剩下的第一家（不然 s.current 指向一个不存在的席位） */
  if (next.current === owner) next.current = remaining[0]!;
  refreshMemory(next);
  return { ok: true, state: next };
}

/**
 * **在场上加一个阵营**（上帝模式「世界修改 → 阵营管理」的「增加阵营」）。
 *
 * 直接调规则层的 `addSeat`（和关卡/收容物认领席位同一个函数）：
 *   · 取一个没用过的座位 id（`PLAYER_ORDER` A→F 里找一个空的；A~F 全被占就报错）；
 *   · 默认**真人操控**（`controller: human / local`）——上帝模式里玩家自己就能指挥它；
 *   · 可选给一座城（`city`）与一些钱（`gold`，默认 0）——没有城也没兵的空席
 *     在标准局里会被判出局，所以这里允许传 `city`。
 */
export function addSeatForGod(
  s: GameState,
  opts: { id?: PlayerId; name?: string; city?: { x: number; y: number; era?: number }; gold?: number } = {},
): SandboxResult {
  const used = new Set(seatsOf(s));
  const id = opts.id ?? PLAYER_ORDER.find((p) => !used.has(p));
  if (!id) return { ok: false, reason: 'A~F 六个座位 id 都被占用了' };
  if (used.has(id)) return { ok: false, reason: `席位 ${id} 已经在场上了` };
  const next = clone(s);
  try {
    addSeat(next, {
      id,
      controller: { kind: 'human', playerId: 'local' },
      ...(opts.name ? { name: opts.name } : {}),
      ...(opts.city ? { city: opts.city } : {}),
    });
  } catch (e) {
    return { ok: false, reason: e instanceof Error ? e.message : '加不了这个阵营' };
  }
  if (typeof opts.gold === 'number' && opts.gold > 0 && next.players[id]) next.players[id].gold = opts.gold;
  refreshMemory(next);
  return { ok: true, state: next };
}

/**
 * **把一方的全部东西（兵 + 城）改归另一方**（上帝模式「世界修改 → 阵营管理」的「改归属」）。
 *
 * 用途：上帝模式里想"把蓝方并入红方"、或者把某家的地盘转给另一家。
 * 原方还留在场上（只是变成空壳，没有兵也没有城）。
 */
export function transferOwnership(s: GameState, from: PlayerId, to: PlayerId): SandboxResult {
  if (from === to) return { ok: false, reason: '两边是同一家' };
  if (!seatsOf(s).includes(to)) return { ok: false, reason: '没有这个阵营' };
  const next = clone(s);
  let moved = 0;
  for (const u of next.units) {
    if (u.owner === from) {
      u.owner = to;
      moved += 1;
    }
  }
  for (const c of next.cities) {
    if (c.owner === from) {
      c.owner = to;
      moved += 1;
    }
  }
  if (moved === 0) return { ok: false, reason: '这一方没有兵也没有城' };
  return { ok: true, state: next };
}

/**
 * **重建一座城**（上帝模式「世界修改 → 阵营管理」的「重建城市」）。
 *
 * 给一家没有城（或城被打光）的阵营造一座新城里——位置由调用方从棋盘上挑（`{x,y}` 是
 * 2×2 的左上角；`placeCity` 能查合法位置）。有城之后这家才能造兵、也才不算出局。
 */
export function rebuildCityFor(
  s: GameState,
  owner: PlayerId,
  x: number,
  y: number,
  era: number,
): SandboxResult {
  if (!seatsOf(s).includes(owner)) return { ok: false, reason: '没有这个阵营' };
  const why = sandboxCityProblem(s, x, y);
  if (why) return { ok: false, reason: why };
  return placeCity(s, owner, x, y, era);
}

/**
 * 能直接刷的地形（本体部分）。
 *
 * 没有 `city`：城格的地形是城市的附属品，直接刷成别的会让
 * "这座城的四格"里出现一格平原——城市的出兵位、回血判定、攻城判定
 * 全按 cityId 走，地形对不上只会得到一个自相矛盾的局面。
 * 想改那儿的地形，先拿橡皮把城擦掉（擦完那几格会退回平原）。
 *
 * 扩展新引入的地形**不在这里**：它们跟着扩展开关走，见 paintTerrainsFor。
 * （地形高差那 5 种 2026-12-03 并进本体，已经算本体地形了。）
 */
/*
 * 2026-12-20（R1 / D 步）：原先这里是手写的 12 种；现在从 `TERRAIN_DEFS` 派生——
 * 归核心的地形（`owner === 'core'`）全都能刷。扩展带来的地形不在这里，它们跟着
 * 这一局开了哪些包走（见 `paintTerrainsFor`）。以前虚空靠太空包的 `terrains`
 * 清单进画笔名单，现在直接靠「核心地形」这一条进来（上帝模式越自由越好）。
 */
export const PAINT_TERRAINS: readonly Terrain[] = (
  Object.values(TERRAIN_DEFS) as Array<{ id: Terrain; owner: string; hidden?: boolean }>
).filter((d) => d.owner === 'core' && d.id !== 'city' && d.hidden !== true).map((d) => d.id);

/**
 * 这一局上帝模式能刷的地形：本体清单 + 已启用扩展新引入的地形。
 *
 * 为什么要问扩展而不是直接列全：没开「太空时代」的局里刷一块月壤，
 * 得到的是一格"规则不认识"的地形——玩家摆出来的是个空壳。画笔该跟规则同一份名单。
 * （用户 2026-12-03：**能刷的都刷得出来，越自由越好**；地图生成侧的限制是另一回事。）
 */
export function paintTerrainsFor(s: GameState): readonly Terrain[] {
  const out: Terrain[] = [...PAINT_TERRAINS];
  for (const e of activeExpansions(s)) {
    /* 2026-12-20（R1 / C 步）：名字清单从地形定义派生（`Expansion.terrains` 已删） */
    for (const d of e.terrainDefs ?? []) {
      /* hidden 的测试地形不进上帝模式笔刷 */
      if (d.hidden === true) continue;
      const t = d.id;
      if (!out.includes(t)) out.push(t);
    }
  }
  return out;
}

/**
 * 刷一格地形。
 *
 * 上帝模式最缺的其实是这个：想试"守住这个山口"，得先有个山口。
 * 以前只能摆兵摆城，地形是生成器给的，改不了——于是"渡河""过山"这类
 * 局面根本摆不出来，只能碰运气等一张合适的地图。
 *
 * 两条硬限制：城格不许刷（理由见 PAINT_TERRAINS），站东西的格不许刷。
 * 后者不是懒——一块地形改完，上面那个人可能就站在水里或者山心里了，
 * 那是规则层从没设计过的局面（寻路、攻击判定、迷雾全都要跟它较劲）。
 * 想在那儿挖河，先把人擦掉，刷完再摆回去。
 */
export function paintTerrain(
  s: GameState,
  x: number,
  y: number,
  terrain: Terrain,
  /** 刷**哪张图**（2026-12-02 加；缺省地球）。上帝模式在月球上刷时传当前图 */
  board: BoardId = EARTH,
): SandboxResult {
  if (!paintTerrainsFor(s).includes(terrain)) {
    return { ok: false, reason: '这种地形不能直接刷' };
  }
  const grid = boardOf(s, board);
  if (x < 0 || y < 0 || x >= grid.w || y >= grid.h) return { ok: false, reason: '点到棋盘外面了' };

  const tile = grid.tiles[y * grid.w + x];
  if (!tile) return { ok: false, reason: '点到棋盘外面了' };

  /*
   * ── 上帝模式不设防（2026-12-02 用户）──────────────────────────────
   *
   * 用户："沙盒模式就不要考虑什么规则意义了，越自由越好。"
   * 而且明确说："'这一格有人'的判定也可以删了。"
   *
   * 原来这里有两道闸：
   *   · `tile.cityId` —— 城格不许刷；
   *   · `coversTile` —— 那格站着单位就不许刷。
   *
   * 两道都拆了。代价是可能摆出"人站在水里 / 山心里"的局面——那是
   * **玩家自己选的**，沙盒存在的意义就是让他造出正式对局里不会出现的局面。
   * 规则层读到这种局面时的表现（能不能走、算不算掩护）按地形走，
   * 不会崩，只是可能不像话——这可以接受。
   *
   * 唯一保留的是"已经是这种地形了"那条：那不是限制，是**提示**
   * （玩家连点同一种会觉得"点了没反应"）。
   */
  if (tile.terrain === terrain) {
    return { ok: false, reason: `这一格已经是${terrainNameOf(terrain)}了` };
  }

  const next = clone(s);
  const nextGrid = boardOf(next, board);
  const t = nextGrid.tiles[y * nextGrid.w + x];
  if (t) {
    t.terrain = terrain;
    if (terrain === 'deep') delete t.bridge;
  }
  return { ok: true, state: next };
}

/**
 * **上帝模式「世界修改 → 地图管理」：加一张图**（2026-12-25 用户）。
 *
 * 能做两件事之一（按 `spec` 给什么定）：
 *   · 给一张 `Board`（`make`）：直接塞进 `state.boards[id]`（比如「加一张曲速泡」用收容包自己的
 *     `ensureWarpBubble` / 造图函数）；
 *   · 给一个已声明的 `PlanetSpec`（`planetId`，比如月球）：按声明造（`ensureBoardBuilt` 同一个口径）。
 *
 * 已有这张图 → 报错（"已经在了"）。沙盒不设防：不看扩展开没开、不看星图节点。
 */
export function addBoardForGod(
  s: GameState,
  board: Board,
): SandboxResult {
  if (s.boards?.[board.id]) return { ok: false, reason: `图「${board.name ?? board.id}」已经在了` };
  // 先克隆再塞：传进来的 `board` 不直接挂到新 state 上（调用方还要留着原对象）
  const next = clone(s);
  next.boards = { ...(next.boards ?? {}), [board.id]: structuredClone(board) };
  refreshMemory(next);
  return { ok: true, state: next };
}

/**
 * **上帝模式「世界修改 → 地图管理」：删一张图**（2026-12-25 用户）。
 *
 * 删掉这张图以及**它上面的单位**（含这些单位身上的掉落 / 桥）；掉在这张图上的物品也清掉。
 * 地球不能删。删的是当前正在看的那张图的话，调用方自己把视图切回地球
 * （沙盒只改状态、不改界面）。
 */
export function removeBoardForGod(s: GameState, id: BoardId): SandboxResult {
  if (id === EARTH) return { ok: false, reason: '地球不能删' };
  if (!s.boards?.[id]) return { ok: false, reason: '这张图不在场上' };
  const next = clone(s);
  const doomed = next.units.filter((u) => (u.board ?? EARTH) === id);
  for (const u of doomed) removeUnitBridge(next, u);
  next.units = next.units.filter((u) => (u.board ?? EARTH) !== id);
  next.drops = (next.drops ?? []).filter((d) => (d.board ?? EARTH) !== id);
  // 这张图上的城（正常不会有，沙盒放得出来）也一起删
  const citiesOn = new Set(next.cities.filter((c) => (c.board ?? EARTH) === id).map((c) => c.id));
  if (citiesOn.size > 0) next.cities = next.cities.filter((c) => !citiesOn.has(c.id));
  delete next.boards![id];
  refreshMemory(next);
  return { ok: true, state: next };
}
