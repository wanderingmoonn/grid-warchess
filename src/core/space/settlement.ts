/**
 * 月球定居点（2026-12-02）。
 *
 * ── 这是什么 ──────────────────────────────────────────────────────────
 *
 * 一座**建在月球上的城**：2×2、能从产线出兵（价格按图翻倍）、能升级、
 * **不产金**、每方最多一座。它算在"城丢光就输"里——所以地球上的城全被打光、
 * 月球上还留着一座，就不算输。这就是"败走月球"。
 *
 * ── 为什么走"真正的城市"而不是"建筑" ────────────────────────────────
 *
 * 产兵、升级、被占领、被围攻、算不算输——这些东西**全都挂在 `City` 上**
 * （见 `rules.isEliminated`：只数 `s.cities`）。做成建筑就要把这一整套
 * 再实现一遍，而且"城丢光就输"那条永远对不上。
 * 所以它落地时不是 push 一个 `Unit`，而是 push 一个 `City` 进 `s.cities`。
 *
 * ── 三条口径（用户 2026-12-02 定）──────────────────────────────────
 *
 * 1. **被摧毁就消失，不留废墟**。留废墟会开出一条刷城的路：
 *    甲造一座、乙打掉废墟去重建、甲再造一座……一方能刷出很多城。
 *    建筑（塔、井）被拆掉就是就地消失，定居点跟它们一样。
 * 2. **价格按图统一翻倍**，不给每个兵做月球版（见 `rules.recruitCost`
 *    里那条 `lunarPriceMul`）。
 * 3. **每方最多一座**，建的时候由产出单位那一步拦（见 `settlementProblem`）。
 *
 * ── 怎么建 ────────────────────────────────────────────────────────────
 *
 * 工程队在月面上走**普通建造流程**（`doBuild`）：施工格按建造者所在图算，
 * 所以月面盖房子这条路本来就通。落成之后由 `settleOnMoon` 把它转成城市。
 *
 * 注意"建造"和"落成"是两件事：
 *   · 建造走兵种 `moon_settlement`，它是 `category: 'building'`、`footprint: 2`；
 *   · 完工那一刻（或施工完成时）才把它从 `s.units` 里拿走、换成 `s.cities` 里的一座城。
 * 这么拆是因为"占地 2×2、要施工、要工人时代够"这些是建筑规则，
 * 而"产兵、升级、算输赢"是城市规则——两边各用各的现成机制。
 */

import type { City, GameState, PlayerId, Terrain, Unit, UnitTypeDef } from '../types.ts';
import { boardIdOf } from '../board.ts';
import { cityTiles } from '../city.ts';
import { eraDef } from '../config.ts';
import { placeCityUnit } from '../city.ts';
import { MOON_BOARD } from './moon.ts';

/** 兵种 id（建造阶段长这样；落成之后它就变成 s.cities 里的一座城） */
export const MOON_SETTLEMENT_ID = 'moon_settlement';

/** 月球城的 id 前缀。用它一眼分辨"这是月球上的城"，不用查 board。 */
export const MOON_CITY_PREFIX = 'mc';

/** 月球定居点能建在哪些地形上：月壤平地。环形山不给——那是月球上的山。 */
export const MOON_SETTLE_TERRAINS: Terrain[] = ['regolith'];

/**
 * 月球上采购的**价格倍率**（用户定：按图统一翻倍）。
 *
 * 放在这里而不是散在 `rules.ts` 里，是因为它的值属于"月球定居点这套东西"；
 * 规则层只负责问一句"这座城在月球吗 → 那乘这个数"。
 */
export const LUNAR_PRICE_MUL = 2;

/**
 * 建造阶段的兵种：工程队在月面盖的就是它。
 *
 * `footprint: 2` 和城市同尺寸；`category: 'building'` 让它走建造流程、
 * 也能被拆（拆了就是没了，不留废墟）。它**不是**产兵点——
 * 产兵能力在落成之后的 `City` 上。
 */
export const MOON_SETTLEMENT: UnitTypeDef = {
  id: MOON_SETTLEMENT_ID,
  name: '月球定居点',
  short: '居',
  era: 5,
  category: 'building',
  // 和一座城同价（城市不卖，取"两座营"的量级）；施工费另算
  cost: 380,
  buildCost: 60,
  move: 0,
  atk: 0,
  armor: 12,
  maxHp: 160,
  range: 0,
  vision: 4,
  footprint: 2,
  abilities: ['placement'],
  buildOn: MOON_SETTLE_TERRAINS,
  /**
   * 每方最多一座、施工完成之后转成城市：这两件事不走兵种字段，
   * 而是绕开核心的"每方一座"接口——在 `space-age.ts` 的
   * `buildProblem` / `onUnitBuilt` 两个钩子里判（核心不认识"月球定居点"）。
   */
};

/**
 * 这一方现在能不能再盖一座月球定居点。返回非空字符串 = 不能（原样给玩家看）。
 *
 * 判据只有一条：**已经有了一座就不行**。废墟不算——因为定居点不留废墟，
 * 被拆掉的城市直接从 `s.cities` 里消失（见 `settlementRazed`）。
 */
export function settlementProblem(s: GameState, owner: PlayerId): string | null {
  const have = s.cities.some(
    (c) => c.owner === owner && String(c.id).startsWith(MOON_CITY_PREFIX),
  );
  return have ? '每方只能有一座月球定居点' : null;
}

/** 这座城是不是月球定居点（看 id 前缀，不看 board——月球上的普通城以后可能有） */
export function isSettlement(city: { id: string }): boolean {
  return String(city.id).startsWith(MOON_CITY_PREFIX);
}

/**
 * 把一座盖好的「月球定居点」建筑变成一张真正的城市。
 *
 * 调用点在 `rules.doBuild` 完工之后（扩展钩子 `onUnitBuilt`）。
 * 做的事和 `setup.ts` 开局摆城一样：`placeCityUnit` 把 2×2 的地形改成 `city`、
 * 那四格挂上 `cityId`——从这一刻起，攻城、占领、产兵、升级、算输赢
 * 全都是城市那一套，一行特例都没有。
 */
export function settleOnMoon(s: GameState, built: Unit): boolean {
  if (built.type !== MOON_SETTLEMENT_ID) return false;
  const board = boardIdOf(built);
  if (board !== MOON_BOARD) return false;
  const owner = built.owner;
  const problem = settlementProblem(s, owner);
  if (problem) {
    // 已经有一座了：把刚盖的拆掉，钱不退（拦在前面是正常的，这里是兜底）
    s.units = s.units.filter((u) => u.id !== built.id);
    s.log.push({ turn: s.turn, player: owner, text: problem, open: true });
    return false;
  }

  const maxSeq = s.cities.reduce(
    (m, c) => Math.max(m, Number(String(c.id).replace(/\D/g, '')) || 0),
    0,
  );
  /*
   * 传给 `placeCityUnit` 的必须是**月球那张图的格子表**，不是整个 `s`：
   * 它要按 `board.w` 算格号、按 `board.tiles` 改地形。传 `s` 的话
   * 算出来的是地球的格号，于是"月壤"没变成"城"、而地球某处被悄悄改了一格。
   */
  const grid = s.boards?.[board];
  if (!grid) return false;
  /*
   * 注意 `placeCityUnit` 的 `setBoardTile` 会**换掉 `grid.tiles` 这个数组本身**
   * （它按写时复制的规则 slice 一份新的）。所以这里先接住它返回的城，
   * 再把新的格子表写回 `s.boards[board]`——不写回去的话，城在 `s.cities` 里、
   * 地形却还是月壤，玩家会看到"一座看不见的城"。
   */
  const placed = placeCityUnit(grid, {
      id: `${MOON_CITY_PREFIX}${maxSeq + 1}`,
      x: built.x,
      y: built.y,
      // 边长跟着"定居点那个建筑"走（2×2）
      size: 2,
      owner,
      /*
       * 起步档：**时代 5**（用户定）。
       *
       * 原来是 1 代，但"青铜时代的月球定居点"读起来很怪——登月本来就是
       * 火箭时代（5 代）的事。定在 5 代之后，它能从火箭时代往上升到信息化、
       * 装甲纪元，反攻的那条线才接得上地面的时代。
       */
      era: 5,
  });
  s.boards![board] = grid;
  const city: City = {
    ...placed,
    // `placeCityUnit` 不写 board（它只认得一张格子表），这里补上"这是月球上的城"
    board,
  };
  s.cities.push(city);
  // 建造件本身从场上拿走：它现在是一张"城"，不是一座"建筑"
  s.units = s.units.filter((u) => u.id !== built.id);
  s.log.push({
    turn: s.turn,
    player: owner,
    text: `${s.players[owner].name}在月面建成「月球定居点」（${built.x},${built.y}）`,
    open: true,
  });
  return true;
}

/**
 * 月球定居点被摧毁时：**不留废墟，直接从场上消失**。
 *
 * 为什么和普通城不一样：留废墟就开出一条刷城的路——甲造、乙打掉、乙重建、
 * 甲再打掉……一方能靠来回易手刷出无数座城外壳。建筑被拆是就地消失，
 * 定居点按建筑算。
 *
 * 顺带把地形还原成月壤：城的四格在 `placeCityUnit` 时被改成了 `city`，
 * 城没了就该退回可建的地面，否则那片地永远是一块"城市的影子"。
 */
export function settlementRazed(s: GameState, cityId: string): void {
  const city = s.cities.find((c) => c.id === cityId);
  if (!city) return;
  const board = boardIdOf(city);
  const grid = s.boards?.[board];
  if (grid) {
    for (const { x, y } of cityTiles(city)) {
      const i = y * grid.w + x;
      const tile = grid.tiles[i];
      if (!tile || tile.cityId !== city.id) continue;
      grid.tiles[i] = { ...tile, terrain: 'regolith', cityId: null };
    }
  }
  s.cities = s.cities.filter((c) => c.id !== cityId);
}

/** 一座城的耐久/护甲（按时代）——月球定居点用同一套，不另设数值 */
export function cityStatsOf(era: number): { maxHp: number; armor: number } {
  const d = eraDef(Math.max(1, Math.round(era)));
  return { maxHp: d.cityMaxHp, armor: d.cityArmor };
}
