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
 * 新手教学：**四关**，一条直线（2026-12-05 定稿）。
 *
 *   · 1 攻下第一座城 —— 教"选兵、移动、攻击、建城"
 *   · 2 地形和远程兵 —— 教"地形改数字、远程兵隔格打"
 *   · 3 造建筑       —— 教"建筑也是单位、建造要投点数"
 *   · 4 钱从哪来     —— 教"钱每回合自己到账、会干活的单位按地形产钱"
 *
 * ── 判据（用户 2026-12-05 定）──────────────────────────────────
 *
 * **教程只教基础动作和基础信息。** 战术、战略、交换比这类"要想一想"的东西，
 * 一律放主线。所以原来在这里的「守住渡口」和「别硬拼」都搬去主线了——
 * 它们分别要"卡桥口"和"算交换比"。
 *
 * 这四关的顺序是有依赖的：第 2 关要会移动和攻击，第 3 关要会建城（第 1 关教的），
 * 第 4 关要有自己的城（第 1 关教的）。调顺序之前先想清楚。
 */
const tutorial: Chapter = {
  id: 'tutorial',
  title: '新手教学',
  brief: '基础操作教学。',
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
    /*
     * 第 4 关 2026-12-05 从「守住补给」改成「钱从哪来」。
     *
     * 节点 id 仍然是 `tut-4`、关卡 id 仍然是 `level:tutorial-supply`——
     * **只改显示的名字和内容**，不改 id：本机的通关进度按 id 记，
     * 改 id 等于把打过的人的进度丢掉。
     *
     * 原「别硬拼」那个 tut-5 节点删了：那张关已经搬去主线第 2 关，
     * 留着就是同一张关卡在两章里各出现一次。
     */
    { id: 'tut-4', levelId: 'level:tutorial-supply', title: '钱从哪来' },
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
  brief: '一伙来路不明的人占了城，还拦着别人往下走。从守桥打到拆城。',
  kind: 'story',
  order: 1,
  nodes: [
    /*
     * 前两关（2026-12-05）：从新手教程搬来的两场遭遇战，没写 next / requires
     * ——一条直线时"接上一个"就够了。
     */
    { id: 'main-1', levelId: 'level:main-ford', title: '守住渡口' },
    {
      id: 'main-2',
      levelId: 'level:main-counter',
      title: '别硬拼',
      // 后两关是二选一的两条岔路，所以这里要显式写 next
      next: ['main-3', 'main-4'],
    },

    /*
     * ── 第 2 章「铁器」（2026-12-06）：一次分支 ──────────────────
     *
     * 从 main-3（攻坚）和 main-4（守城）里**挑一条打**，打完都进 main-5。
     * 这是路线图第一次用真正的分叉，也是 `requiresAny`（"或"）的第一个使用者。
     *
     * 分叉的第二条路（main-4）**必须手写 requires**：不写就会退回"上一个节点"
     * （＝main-3），两条岔路被串成一条链，玩家以为分叉没了（`lintChapters` 查这个）。
     */
    {
      id: 'main-3',
      levelId: 'level:main-ch2-recon',
      title: '来路不明的人',
      next: ['main-4', 'main-5'],
      requires: ['main-2'],
      at: { col: 2, row: 0 },
    },
    {
      id: 'main-4',
      levelId: 'level:main-ch2-assault',
      title: '夺回城关',
      next: ['main-6'],
      requires: ['main-3'],
      at: { col: 3, row: 0 },
    },
    {
      id: 'main-5',
      levelId: 'level:main-ch2-hold',
      title: '守住城门',
      next: ['main-6'],
      requires: ['main-3'],
      at: { col: 3, row: 1 },
    },
    /*
     * 汇合：main-6 只要 main-4 **或** main-5 通一个就能点。
     *
     * `requires: []` 必须显式写出来（不是省略）——省略会退回"上一个节点"
     * ＝main-5，于是"必须先打过守住城门"，"或"当场失效（2026-12-06 踩过）。
     */
    {
      id: 'main-6',
      levelId: 'level:main-ch2-duel',
      title: '两座城',
      next: ['main-7'],
      requires: [],
      requiresAny: ['main-4', 'main-5'],
      at: { col: 4, row: 0 },
    },
    {
      id: 'main-7',
      levelId: 'level:main-ch2-stronghold',
      title: '他们的大本营',
      requires: ['main-6'],
      at: { col: 5, row: 0 },
    },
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
