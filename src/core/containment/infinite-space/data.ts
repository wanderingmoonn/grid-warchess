/**
 * 第 26 只收容物「无限空间」—— **异空间类收容物**（第 3 只异空间）。
 *
 * 口径（作者 2026-12-26）：
 *   · 异空间的本体 = **一张和地球一样大的新棋盘**（周期边界：走出边界从对面回来）。
 *     建出来 = 进场（`onSpaceEnteredFromOutside` → `ensureInfiniteSpace`）；
 *   · **周期边界**：走 / 视线 / 射程都绕。核心给了一张图的「边界怎么算」，
 *     越界的位置按取模绕回对面（具体见 `core/board.ts` 的 `wrapX / wrapY`）；
 *   · **吞人**：每个**圈**开始时有 1/10 概率吞人——随机挑一个地球上的**非建筑**单位
 *     （不分阵营），搬进空间里一个**他能站立的随机格**；
 *   · **视野外地形不稳定**：每 turn 末，对所有阵营「视野点亮区」取并集；不在并集里的格子
 *     随机换成一个**地球上此刻存在的非城市地形**（不管能不能通行，也可能换成死地）；
 *     视野里的格子不动；
 *   · **只有一个出口**：一种特殊地形（`infinite-exit` / `INFINITE_EXIT`）。刷新完地形后如果
 *     出口没了，就在所有视野外格里随机挑一格放出口；单位踩上出口 → 随机传送到地球上一个
 *     **可站立的格**；
 *   · **机制全部做成能力**（信息深度统一 93）：
 *     周期边界 / 吞人 / 地形刷新 / 出口传送，各一条 `AbilityDef`（`infoDepth: 93`）。
 *
 * 图 id = 收容物 id = `'infinite-space'`（空间图 id 也是它）。
 */
import { CONTAINMENT_ID } from '../constants.ts';

export const INFINITE_SPACE = 'infinite-space';
/** 空间图 id（`state.boards[INFINITE_SPACE]`） */
export const INFINITE_BOARD = INFINITE_SPACE;
/** 收容物的 anomaly 归并键 / owner（和别的收容物同一个写法） */
export const INFINITE_ANOMALY = INFINITE_SPACE;
export const INFINITE_OWNER = CONTAINMENT_ID;

/** 机制的信息深度（作者 2026-12-26：全部 93） */
export const INFINITE_DEPTH = 93;

/** 四条能力 id（机制都挂能力上，方便以后设深度 / 裁决） */
export const ABILITY_WRAP = 'infinite-wrap';            // 周期边界
export const ABILITY_SWALLOW = 'infinite-swallow';      // 吞人
export const ABILITY_REFRESH = 'infinite-refresh';      // 视野外地形刷新
export const ABILITY_EXIT = 'infinite-exit-portal';     // 出口

/** 吞人概率：每个圈开始 1/10（作者 2026-12-26） */
export const SWALLOW_ODDS = 10;

/** 出口地形 id（核心不认：它是收容包自带的扩展地形；属性同平原，只换名字和颜色） */
export const INFINITE_EXIT_TERRAIN = 'infinite-exit';

/** `board.custom` 键：这张图是无限空间（用来认图，不靠 `kind`） */
export const INFINITE_BOARD_KEY = 'infinite:board';

/** `state.custom` 键：上一个圈号（吞人判定按圈） */
export const INFINITE_LAST_ROUND_KEY = 'infinite:lastRound';

/** `unit.custom` 键：这个单位刚被吞进空间（避免同一圈重复吞） */
export const INFINITE_SWALLOWED_KEY = 'infinite:swallowed';

/** `state.custom` 键：刷新随机用的「洗牌盐」（打散格子分布，别产生斜条纹） */
export const INFINITE_SALT_KEY = 'infinite:salt';
