/**
 * 关卡主线的「章」数据（2026-12-05）。
 *
 * ── 这里放什么 ───────────────────────────────────────────────────
 *
 * 只放"哪一关之后打哪一关"这一层关系。地图、兵力、胜负条件全在关卡自己身上
 * （`tutorial-*.ts` / `level.ts` 的 `LEVELS`）。所以改数值不用来这里。
 *
 * 加一章 / 加一关的步骤：
 *   1. 关卡本身得能在 `levelById()` 里查到（要么在 `LEVELS`，要么像教程关那样导出）；
 *   2. 在下面 `CHAPTERS` 里加一项，`levelId` 写那张关的 id；
 *   3. 跑 `npm run test:rules`，`lintChapters` 会把写错的地方报出来。
 *
 * ── 为什么写在这里而不是 JSON ─────────────────────────────────────
 *
 * 教程关是代码里的 `LevelDef` 常量，不是 JSON。章要按 id 指向它们，
 * 用 TS 写就能被类型检查兜住（`levelId` 写错在 tsc 阶段就红）。
 * 等以后关卡真的改从 `src/levels/story/*.json` 读，再考虑把章也搬成 JSON。
 */

import type { Chapter } from '../core/chapter.ts';

/**
 * 新手教学：四个节点，一条直线。
 *
 * 顺序沿用现在的教程 1→2→3→4，**没有重排**：
 *   · 1 攻下第一座城 —— 教"选兵、移动、攻击、建城"
 *   · 2 地形和远程兵 —— 教"地形改数字、远程兵隔格打"（2026-12-05 由「守住渡口」改）
 *   · 3 守住补给     —— 教"看收入、决定补兵还是升级"
 *   · 4 别硬拼       —— 教"交换比、远程兵轮流打"
 *
 * 这四个的顺序是有依赖的：第 2 关要会移动和攻击，第 3 关要会建城（第 1 关教的），
 * 第 4 关要会算伤害。所以调顺序之前先想清楚前一关教的东西后一关用不用得上。
 */
const tutorial: Chapter = {
  id: 'tutorial',
  title: '新手教学',
  brief: '从选兵一路到算交换比，四关走完就能自己开一局。',
  kind: 'tutorial',
  order: 0,
  nodes: [
    // 每关都不写 next / requires：一条直线时，"接上一个"就够了，
    // 写出来只是噪音（`requiredNodes` 的默认行为就管这个）。
    { id: 'tut-1', levelId: 'level:tutorial-basics', title: '攻下第一座城' },
    { id: 'tut-2', levelId: 'level:tutorial-crossing', title: '地形和远程兵' },
    /*
     * 2026-12-05 新增「造建筑」。
     *
     * **ID 用 tut-3 而原来的「守住补给」已经占了 tut-3**——所以后面两个
     * 顺延成 tut-4 / tut-5。
     *
     * 顺延的代价：本机存的关卡进度是按 ID 记的（`warchess:chapter-progress:v1`），
     * 老玩家打过「守住补给」的进度记在旧 tut-3 名下，现在 tut-3 变成了「造建筑」，
     * 于是**「造建筑」会显示成已通关、「守住补给」要重打**。
     *
     * 这可以接受：这三关本来就要按第五节挪去主线，进度重置只是提前发生；
     * 而且错位只影响开发期，玩家手上的版本还没发。
     * （真要修就得给节点加 `legacyIds` 做别名，那是等这几关定稿之后的事。）
     */
    { id: 'tut-3', levelId: 'level:tutorial-build', title: '造建筑' },
    { id: 'tut-4', levelId: 'level:tutorial-supply', title: '守住补给' },
    { id: 'tut-5', levelId: 'level:tutorial-counter', title: '别硬拼' },
  ],
};

/**
 * 主线：**有内容了，但只有前两关**（2026-12-05）。
 *
 * ── 这两关从哪来 ────────────────────────────────────────────────
 *
 * 原新手教程里的「守住渡口」和「别硬拼」。用户定的判据是"教程只教基础动作和
 * 基础信息"，而"卡桥口""算交换比"都是**用基础动作解决战术问题**——那是主线的活。
 *
 * 关卡内容原样搬过去，只删了 `guide`（主线关不弹分步卡片）。
 *
 * ── 为什么只有两关 ──────────────────────────────────────────────
 *
 * 计划里原本还想搬第三关（原「守住补给」），但**那一关已经被改造成
 * 「钱从哪来」了**——教收入到账，属于新手基础，不能搬。
 * 所以主线第 3 关暂时空着，等下次排关卡内容时再补（用户 2026-12-05 定：
 * "具体关卡调整下一阶段再说"）。
 */
const main: Chapter = {
  id: 'main',
  title: '主线',
  brief: '从守桥到算交换比。故事还没写，这些是第一批能打的关。',
  kind: 'story',
  order: 1,
  nodes: [
    // 一条直线，不写 next / requires —— 和上面新手章同一个理由
    { id: 'main-1', levelId: 'level:main-ford', title: '守住渡口' },
    { id: 'main-2', levelId: 'level:main-counter', title: '别硬拼' },
  ],
};

/**
 * 全部章，**按 `order` 排好**。
 *
 * 为什么在定义处就排好、而不是让界面去 sort：界面那边每次渲染都要用一份
 * 排好序的，两处各 sort 一次，迟早有一处漏了、章的顺序就随机跳。
 */
export const CHAPTERS: readonly Chapter[] = [tutorial, main];

/** 单个章的出口，给用例和界面按 id 取 */
export const chapterById = (id: string): Chapter | null => CHAPTERS.find((c) => c.id === id) ?? null;
