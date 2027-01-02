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
    { id: 'tut-1', levelId: 'level:tutorial-basics', title: '攻下第一座城', num: '0-1' },
    { id: 'tut-2', levelId: 'level:tutorial-crossing', title: '地形和远程兵', num: '0-2' },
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
    { id: 'tut-3', levelId: 'level:tutorial-build', title: '造建筑', num: '0-3' },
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
    { id: 'tut-4', levelId: 'level:tutorial-supply', title: '钱从哪来', num: '0-4' },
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
  brief: '一伙来路不明的人占了城，还拦着别人往下走。从渡口追到双湖。',
  kind: 'story',
  order: 1,
  nodes: [
    /*
     * 前两关（2026-12-05）：从新手教程搬来的两场遭遇战，没写 next / requires
     * ——一条直线时"接上一个"就够了。
     */
    /*
     * **不写 `title`**：名字就用关卡自己的 `name`（现在是「渡口」）。
     *
     * 2026-12-06 用户截图发现：卡片上写「守住渡口」、底部写「渡口」——
     * 因为这行 `title` 覆盖了关卡名。同一个关卡有**两个名字**，
     * 迟早对不上（这次就是改了关卡名、忘了改这里）。
     *
     * 规矩：**关卡名字只有一个来源 = 关卡文件的 `name`。**
     * `title` 只在"路线图上想显示比关卡名更短的叫法"时才写，
     * 而且必须是有意为之，不能是随手抄一份。
     */
    { id: 'main-1', levelId: 'level:main-ford', num: '1-1' },
    {
      id: 'main-2',
      levelId: 'level:main-counter',
      title: '别硬拼',
      num: '1-2',
      /*
       * 原来写的是 `['main-3', 'main-4']` —— 那是**旧编号**留下的：
       * 那时 main-3/main-4 才是一对分叉。现在分叉点在 main-3 之后
       * （main-4 和 main-5 二选一，见下面那条注释），
       * 所以 main-2 之后只有 **main-3** 一个。
       *
       * 写错的表现：战报卡上的「下一关」不出现（下游算出来是 2 个，
       * 被当成"分叉"）。2026-12-06 查出来的。
       */
      next: ['main-3'],
    },

    /*
     * ── 第 2 章「铁器」（2026-12-06）：一次分支 ──────────────────
     *
     * 从 **main-4（2-2a 夺回城关）** 和 **main-5（2-2b 守住城门）** 里挑一条打，
     * 打完都进 main-6（2-3 两座城）。
     * 这是路线图第一次用真正的分叉，也是 `requiresAny`（"或"）的第一个使用者。
     *
     * 分叉的第二条路（main-5）**必须手写 requires**：不写就会退回"上一个节点"
     * （＝main-4），两条岔路被串成一条链，玩家以为分叉没了（`lintChapters` 查这个）。
     *
     * ── 2026-12-06 更正：这段原来写的是"main-3 / main-4" ──────────
     *
     * 那是**旧编号**：当时 main-3 是攻坚、main-4 是守城。
     * 后来前面插进了「来路不明的人」，编号整体后移一格，
     * 岔路变成 main-4 / main-5 ——但这段注释没跟着改，
     * 读代码的人会以为岔路在 main-3，找不到。
     *
     * 顺带：`num` 是从这里开始出现的，给玩家认路用（`1-1`、`2-2a` 这种）。
     */
    {
      id: 'main-3',
      levelId: 'level:main-ch2-recon',
      title: '来路不明的人',
      num: '2-1',
      next: ['main-4', 'main-5'],
      requires: ['main-2'],
      at: { col: 2, row: 0 },
    },
    {
      id: 'main-4',
      levelId: 'level:main-ch2-assault',
      title: '夺回城关',
      num: '2-2a',
      next: ['main-6'],
      requires: ['main-3'],
      at: { col: 3, row: 0 },
    },
    {
      id: 'main-5',
      levelId: 'level:main-ch2-hold',
      title: '守住城门',
      num: '2-2b',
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
      num: '2-3',
      next: ['main-7'],
      requires: [],
      requiresAny: ['main-4', 'main-5'],
      at: { col: 4, row: 0 },
    },
    {
      id: 'main-7',
      levelId: 'level:main-ch2-stronghold',
      title: '他们的大本营',
      num: '2-4',
      requires: ['main-6'],
      at: { col: 5, row: 0 },
    },

    /*
     * ── 第 3 章「火器」（2026-12-07）：5 关，一次分支 ──────────────
     *
     * 形状照第 2 章：野战 → 分支（两种战型）→ 汇合 → 收尾。
     * 编号从 main-8 起（main-7 是第 2 章最后一关）。
     *
     * 进度（按 `docs/DESIGN-MAIN-CH3-GUNPOWDER-2026-12-07.md` 第〇节）：
     *   main-8   3-1  火器相遇 ✅
     *   main-9   3-2a 正面难破 ✅
     *   main-10  3-2b 断桥      ✅
     *   main-11  3-3  两张嘴    ✅
     *   main-12  3-4  追        ✅
     *   main-12  3-4  追        ⬜
     *
     * **3-1 现在是真正的分叉点**（`next: ['main-9', 'main-10']`）——
     * 两条路二选一，所以打完 3-1**不给「下一关」按钮**，
     * 回路线图自己挑（用户 2026-12-06 的要求："有分支的话就没有这个按钮"）。
     *
     * ⚠️ **3-2a / 3-2b 现在都接到 3-3（main-11）** —— 两条岔路在 3-3 汇合。
     *
     * `requiresAny`（"或"）的用法和第 2 章的 2-2a/2-2b 一样：
     * 打完任意一条就能进 3-3，不用两条都打。
     *
     * ── 为什么必须写空数组而不是"不写"（2026-12-07 踩的）──────────
     *
     * `nextOfNode`（`main.ts`）的规则是「不写 `next` 就接章里的下一个节点」。
     * 3-2a 后面紧跟着 3-2b，于是**不写的话 3-2a 会被自动接上 3-2b**——
     * 打完 3-2a 冒出一个「下一关：断桥」，可那两条本来是二选一。
     * 写 `next: []` 才是"到这儿为止"（`if (node.next)` 对空数组是 truthy，
     * 所以能正确地挡住自动推导）。
     *
     * **不写 `title`**：名字只有一个来源 = 关卡文件的 `name`
     * （2026-12-06 踩过：卡片写「守住渡口」、底部写「渡口」）。
     */
    {
      id: 'main-8',
      levelId: 'level:main-ch3-contact',
      num: '3-1',
      requires: ['main-7'],
      next: ['main-9', 'main-10'],
      at: { col: 6, row: 0 },
    },
    {
      id: 'main-9',
      levelId: 'level:main-ch3-assault',
      num: '3-2a',
      requires: ['main-8'],
      next: ['main-11'],
      at: { col: 7, row: 0 },
    },
    {
      id: 'main-10',
      levelId: 'level:main-ch3-hold-bridge',
      num: '3-2b',
      requires: ['main-8'],
      next: ['main-11'],
      at: { col: 7, row: 1 },
    },
    {
      id: 'main-11',
      levelId: 'level:main-ch3-two-cities',
      num: '3-3',
      requires: [],
      /* 两条岔路汇合："或"——打完任意一条就开 */
      requiresAny: ['main-9', 'main-10'],
      next: ['main-12'],
      at: { col: 8, row: 0 },
    },
    {
      id: 'main-12',
      levelId: 'level:main-ch3-chase',
      num: '3-4',
      /*
       * 章末：只接 3-3。
       *
       * ⚠️ **`requires` 一定要写，别省**（2026-12-08 踩过）：
       * 不写的话 `requiredNodes` 会取"上一个节点的 `next`"，
       * 而 main-11 的 `next` 现在是 `undefined`，于是退化成 `[prev.id]`
       * 正好等于 `['main-11']` —— 这次侥幸对了，但**语义是碰巧**。
       * 上一个节点一旦补了 `next: ['main-12']`，这里就会变成
       * **自己是自己的前置**，永远锁死（3-3 报"解不开"就是那个坑）。
       * 所以显式写死。
       */
      requires: ['main-11'],
      at: { col: 9, row: 0 },
    },

    /*
     * ── 第 4 章「蒸汽」（2026-12-15）：4-1、4-2a、4-2b、4-3 已建 ─────────
     *
     * 方案 + 进度 → `docs/DESIGN-MAIN-CH4-STEAM-2026-12-15.md`。
     * 五关：4-1 铁甲来潮 / 4-2a 鞍上铁骑 / 4-2b 护住铁厂 / 4-3 油港 / 4-4 铁坞。
     *
     * 形状照第 3 章：4-1 → 4-2a / 4-2b 二选一 → 汇合（4-3）→ 章末（4-4）。
     * 和 3-4 一样：节点**不写 `title`**，名字只有一个来源 = 关卡文件的 `name`。
     */
    {
      id: 'main-13',
      levelId: 'level:main-ch4-contact',
      num: '4-1',
      requires: ['main-12'],
      next: ['main-14', 'main-15'],
      at: { col: 10, row: 0 },
    },
    {
      id: 'main-14',
      levelId: 'level:main-ch4-iron-riders',
      num: '4-2a',
      requires: ['main-13'],
      next: ['main-16'],
      at: { col: 11, row: 0 },
    },
    {
      id: 'main-15',
      levelId: 'level:main-ch4-hold-iron',
      num: '4-2b',
      requires: ['main-13'],
      next: ['main-16'],
      at: { col: 11, row: 1 },
    },
    {
      /* 4-3「油港」：4-2a / 4-2b 两条岔路的汇合点（"或"——打完任意一条就开） */
      id: 'main-16',
      levelId: 'level:main-ch4-oil-port',
      num: '4-3',
      requires: [],
      requiresAny: ['main-14', 'main-15'],
      next: ['main-17'],
      at: { col: 12, row: 0 },
    },
    {
      /* 4-4「铁坞」：章末头目（追一条船）；只接 4-3。 */
      id: 'main-17',
      levelId: 'level:main-ch4-iron-dock',
      num: '4-4',
      requires: ['main-16'],
      next: ['main-18'],
      at: { col: 13, row: 0 },
    },

    // 机械化。渡河和换防任选一场，余下的一场仍能回来打。
    {
      id: 'main-18', levelId: 'level:main-ch5-valley', num: '5-1',
      requires: ['main-17'], next: ['main-19', 'main-20'], at: { col: 14, row: 0 },
    },
    {
      id: 'main-19', levelId: 'level:main-ch5-cross', num: '5-2a',
      requires: ['main-18'], next: ['main-21'], at: { col: 15, row: 0 },
    },
    {
      id: 'main-20', levelId: 'level:main-ch5-watch', num: '5-2b',
      requires: ['main-18'], next: ['main-21'], at: { col: 15, row: 1 },
    },
    {
      id: 'main-21', levelId: 'level:main-ch5-works', num: '5-3',
      requires: [], requiresAny: ['main-19', 'main-20'], next: ['main-22'], at: { col: 16, row: 0 },
    },
    {
      id: 'main-22', levelId: 'level:main-ch5-ring', num: '5-4',
      requires: ['main-21'], next: ['main-23'], at: { col: 17, row: 0 },
    },

    // 第六章「信息化」：盲区 → 空降窗口 / 静默走廊二选一 → 海空铁幕 → 最后一间工厂。
    {
      id: 'main-23', levelId: 'level:main-ch6-blindspot', num: '6-1',
      requires: ['main-22'], next: ['main-24', 'main-25'], at: { col: 18, row: 0 },
    },
    {
      id: 'main-24', levelId: 'level:main-ch6-airlift', num: '6-2a',
      requires: ['main-23'], next: ['main-26'], at: { col: 19, row: 0 },
    },
    {
      id: 'main-25', levelId: 'level:main-ch6-jamming', num: '6-2b',
      requires: ['main-23'], next: ['main-26'], at: { col: 19, row: 1 },
    },
    {
      id: 'main-26', levelId: 'level:main-ch6-triad', num: '6-3',
      requires: [], requiresAny: ['main-24', 'main-25'], next: ['main-27'], at: { col: 20, row: 0 },
    },
    {
      id: 'main-27', levelId: 'level:main-ch6-factory', num: '6-4',
      requires: ['main-26'], at: { col: 21, row: 0 },
    },
  ],
};

/**
 * 无双自成一条路线。旧版自由选关用关卡 id 记进度，节点沿用同一个键，
 * 已经单独打过的后几关也能重玩。直线默认逐关解锁，不另写 next 或 requires。
 */
const musou: Chapter = {
  id: 'musou',
  title: '无双',
  brief: '杀敌进化，逐关解锁',
  kind: 'story',
  order: 2,
  nodes: [
    { num: '01', levelId: 'level:musou-lone-scout' },
    { num: '02', levelId: 'level:musou-twin-crossings' },
    { num: '03', levelId: 'level:musou-desert-command' },
    { num: '04', levelId: 'level:musou-stone-harbor' },
    { num: '05', levelId: 'level:musou-dragon-vale' },
    { num: '06', levelId: 'level:musou-stonefall' },
    { num: '07', levelId: 'level:musou-lantern' },
    { num: '08', levelId: 'level:musou-eclipse' },
    { num: '09', levelId: 'level:musou-drum' },
    { num: '10', levelId: 'level:musou-whale' },
    { num: '11', levelId: 'level:musou-steel' },
  ].map(({ num, levelId }) => ({ id: levelId, levelId, num })),
};

/**
 * 全部章，**按 `order` 排好**。
 *
 * 为什么在定义处就排好、而不是让界面去 sort：界面那边每次渲染都要用一份
 * 排好序的，两处各 sort 一次，迟早有一处漏了、章的顺序就随机跳。
 */
/** 收容扩展的章节（2026-12-17）：只在开了「收容」扩展包时显示 */
const containment: Chapter = {
  id: 'containment',
  title: '收容',
  brief: '一群可怕的收容物。把它们处理掉，或者从它们眼皮底下活着离开。',
  kind: 'expansion',
  needsExpansion: 'containment',
  order: 5,
  nodes: [
    { id: 'containment-1', levelId: 'level:containment-01-evac', num: 'C-1' },
    { id: 'containment-2', levelId: 'level:containment-02-wax', num: 'C-2' },
    { id: 'containment-3', levelId: 'level:containment-03-aircandy', num: 'C-3' },
    { id: 'containment-4', levelId: 'level:containment-04-pool', num: 'C-4', next: ['containment-5a', 'containment-5b'] },
    /*
     * ── 分叉（2026-12-30 作者定）：C-4 之后分两条路 ───────────────────
     *   · C-5a 半衰期（世界规则关）：定稿 → `level:containment-05a-halving`（2026-12-31）；
     *   · C-5b 破晓之时（世界规则关）：定稿 → `level:containment-05b-dawntime`（2026-12-31）；
     * 两条岔路的第二条（C-5b）必须显式写 `requires`（分叉的岔路不写会被串成一条链）；
     * `at` 手写：同一列（col 4）竖着排，row 0 是 C-5a、row 1 是 C-5b。
     * 2027-01-02 用户改：只有通 C-5a 才能进 C-6；C-5b 是断头支线（挑战关，可打可不打）。
     * 所以 C-6 写 `requires: ['containment-5a']`，C-5a 的 `next` 点 C-6，C-5b 的 `next: []`。
     */
    { id: 'containment-5a', levelId: 'level:containment-05a-halving', num: 'C-5a', requires: ['containment-4'], next: ['containment-6'], at: { col: 4, row: 0 } },
    /*
     * C-5b 断头支线（2027-01-02 用户定：只有通 C-5a 才能进 C-6；C-5b 是挑战关，可打可不打）。
     * `next: []` 必须写：不写会被自动接到下一个节点（C-6），打完 C-5b 就会冒出「下一关：否决人类」。
     */
    { id: 'containment-5b', levelId: 'level:containment-05b-dawntime', num: 'C-5b', requires: ['containment-4'], next: [], at: { col: 4, row: 1 } },
    /* C-6「否决人类」（`level:containment-06-chicken`）。只有打完 C-5a 才能进；`requires` 写死 `containment-5a`。 */
    { id: 'containment-6', levelId: 'level:containment-06-chicken', num: 'C-6', requires: ['containment-5a'], at: { col: 5, row: 0 } },
    /* C-7「巨型海鳗」（`level:containment-07-eel`，2027-01-02 第一版）：现实稳定锚 vs 巨型海鳗。接在 C-6 后面。 */
    { id: 'containment-7', levelId: 'level:containment-07-eel', num: 'C-7', requires: ['containment-6'], next: ['containment-8'], at: { col: 6, row: 0 } },
    /*
     * C-8「不灭孽蜥」（`level:containment-08-lizard`，2027-01-02 第一版）：断头支线（挑战关，可打可不打）。
     * 接在 C-7 后面；`next: []` 必须写——死境之门在另一条岔路上（见下面的占位节点）。
     */
    { id: 'containment-8', levelId: 'level:containment-08-lizard', num: 'C-8', requires: ['containment-7'], next: [], at: { col: 7, row: 0 } },
    /*
     * 死境之门占位（2027-01-02 用户：「这里是断头路分支，另一个分支死境之门可以先做一个占位符占住，不要后来的人忘记了」）。
     * 它和 C-8 不灭孽蜥并列为 C-7 之后的两个岔路：C-8 是断头支线（挑战关），死境之门是**能接续后续关卡的主线**。
     * 现在还没做关卡：`levelId: ''` = 占位节点（不能点、显示「还没做」）；做出来后把 `` 换成真实关卡 id。
     * `requires: ['containment-7']`：和 C-8 同一入口（过了 C-7 才看得到两条岔路）。
     */
    { id: 'containment-deathgate', levelId: '', title: '死境之门（待做）', num: 'C-9', requires: ['containment-7'], next: [], at: { col: 7, row: 1 } },
  ],
};

export const CHAPTERS: readonly Chapter[] = [tutorial, main, musou, containment];

/** 单个章的出口，给用例和界面按 id 取 */
export const chapterById = (id: string): Chapter | null => CHAPTERS.find((c) => c.id === id) ?? null;
