/**
 * 新手教程的"教练层"。
 *
 * 它不接管棋盘，也不改规则——只在旁边看着：**你说的话、你点的地方、你做到了没有**。
 * 所有动作仍然走 main.ts 平常那条路（选中、移动、攻击、结束回合），教程只做三件事：
 *
 *   1. 写一张卡片告诉他现在该干什么（以及为什么）；
 *   2. 把该看的地方圈出来（棋盘格子 / 面板按钮）；
 *   3. 判定"这一步做到了"，然后换下一步。
 *
 * 为什么判定用**状态谓词**而不是"他点了某个按钮"：
 *   同一个目标玩家可能用不同方式完成（先移动再三步走、或者原地攻击）。绑按钮的话，
 *   只要他换个顺序，教程就会卡住并显示"请点结束回合"，而他其实早就做完了。
 *   绑状态就不会——我们只关心"那个农民掉血了没有""城破了没有"。
 *
 * 对手由教程驱动。第一关自动交回回合，第二关按固定目标走子。
 *
 * 卡片挂在 body 上，不挂 #app：`render()` 每帧会整块重写 #app 里的东西，
 * 挂进去等于每帧重建一次卡片（动画会闪、按钮会丢焦点）。
 */
import { captureInstruction, FIRST_CAPTURE } from '../core/level-objective.ts';
import { earthW, earthH } from '../core/query.ts';
import { incomeOf, movePower, reachableTiles, unitsOf } from '../core/rules.ts';
import { CROSSING_HILL } from '../core/tutorial-crossing.ts';
import { nextCrossingEnemyAction } from '../core/tutorial-crossing-run.ts';
import { BUILD_SITE } from '../core/tutorial-build.ts';
import { nextBuildEnemyAction } from '../core/tutorial-build-run.ts';
import { nextSupplyEnemyAction } from '../core/tutorial-supply-run.ts';
import type { Action, GameState } from '../core/types.ts';
import { parseTutorialLesson, TUTORIAL_LESSONS, type TutorialLesson } from './tutorial-lessons.ts';
import { makeDraggable, type DraggableHandle } from './draggable.ts';

export interface TutorialHooks {
  /** 走 main 自己的应用路径（存档、渲染、联机同步都由它管） */
  apply: (a: Action) => void;
  /** 退出教程：main 负责把玩家原来那局还回去 */
  exit: (selectLesson?: boolean) => void;
  startLesson?: (lesson: TutorialLesson) => void;
  /** 正式首课结算可直接转入第一场自由战术关。 */
  onFirstBattle?: () => void;
  refresh?: () => void;
  /**
   * 最后一步那个按钮（原来固定写「回到首页」）的标签和行为（2026-12-05 步 4）。
   *
   * ── 为什么要可定制 ────────────────────────────────────────────
   *
   * 同一个按钮在两条路上意思不一样：
   *   · 首页教程弹窗进来（老路）：这一局是"借来的棋盘"，回首页是对的；
   *   · 从关卡页的路线图进来（步 3.7 起）：这一局是玩家的真对局，
   *     按「回到首页」会让人以为要退出游戏，而它其实只是摘掉卡片——
   *     这就是用户报的"点了没反应"。
   *
   * 不传就还是「回到首页」+ `exit()`，老路一个字都不用改。
   */
  doneLabel?: string;
  onDone?: () => void;
  /**
   * 点「跳过教程」做什么（2026-12-05 步 5）。
   *
   * ── 为什么不复用 `exit` ──────────────────────────────────────
   *
   * `exit` 是"把卡片摘掉、接着下棋"。跳过是"这一关我不学了，直接算过、回路线图"——
   * 两件事。分开放，将来想改其中一个不会牵动另一个。
   *
   * 不传就**不显示「跳过教程」**。这是刻意的：这个按钮只属于教学关。
   * 剧情卡片、以后的其它引导都没有这个口子——玩家没法靠"跳过"绕过剧情。
   */
  onSkip?: () => void;
}

interface Ctx {
  state: GameState;
  selectedId: string | null;
  /**
   * 玩家这一手点过的空格。点兵/点城不会留这个。
   *
   * 2026-12-05 起**没有哪一步依赖它**了：原来「看一眼地形」那一步靠它判定，
   * 但地形属于进阶内容，挪到第二课去了（见 `docs/PLAN-TUTORIAL-REWORK-2026-12-05.md`）。
   * 字段先留着——它是"玩家刚点了哪一格"的唯一来源，以后做地形课还要用。
   */
  tile: { x: number; y: number } | null;
}

/** 每一步开始时记下的局面读数，`done` 靠"和它比"判断有没有变化 */
interface Snap {
  baitHp: number;
  cityHp: number;
  cityRuined: boolean;
  myX: number;
  myY: number;
  turn: number;
  /** 我方单位数与自家城的时代：造兵 / 升级两步靠它判断"做到了没有" */
  myUnits: number;
  cityEra: number;
}

interface Step {
  key: string;
  /**
   * 卡片标题。给字符串是常态；给函数是为了**按局面换标题**——
   * 结算页那一页要知道"打完了 / 兵没了 / 还没打完"三种情况（见 `BUILD_STEPS` 的 `done`）。
   */
  title: string | ((c: Ctx) => string);
  body: (c: Ctx) => string;
  /** 返回 true = 这一步做到了。没有 done 的是纯讲解，等玩家点「继续」 */
  done?: (c: Ctx, s: Snap) => boolean;
  /**
   * 这一页是**结算页**（最后那一页，只报结果、不要求玩家做动作）。
   *
   * ── 为什么要显式声明，而不是靠 `key === 'done'` 猜 ──────────────
   *
   * 2026-12-05 踩了：第三关的结算页 key 叫 `'done'`，第四关的叫 `'win'`。
   * 而"结算页不锁操作""最后一页给继续""结算页收起卡片"这三处判断
   * 全都写的是 `key === 'done'`——**第四关三处全漏**，
   * 表现就是"关掉卡片之后蓝方不动了"（走了退出那条路）。
   *
   * 靠 key 字符串判断"这一页是什么角色"，加一关就漏一次。
   * 现在改成由作者显式标 `final: true`：**角色写在数据上，不写在名字里**。
   */
  final?: boolean;
  /** 要高亮的格子 */
  mark?: (c: Ctx) => Array<{ x: number; y: number }>;
  /** 要高亮的面板元素（CSS 选择器） */
  markSel?: string;
  /**
   * 把**整座敌城**框起来（画在城市自己那个 `.city-block` 上）。
   *
   * 不能用逐格 outline：四个格子各画一圈，边框会落在格子交界处、中央还会拉出
   * 一个十字，看起来像把城切成了四块。城市本来就有一个整块的 `.city-block`，
   * 直接给它换颜色就行。
   */
  markCity?: boolean;
  /** 把自家城框成琥珀色（"点这里"），和敌城的红框分开 */
  markOwnCity?: boolean;
  /**
   * 这一步**有没有提示可看**。不写＝没有。
   *
   * ── 为什么要这个字段（2026-12-05 用户报的）────────────────────
   *
   * 原来的判据是"不是第一课、不是最后一步、轮到我动"——满足就显示「提示」。
   * 可**大多数步骤的正文里根本没有提示那句话**（`body` 不看 `hintVisible`），
   * 于是玩家点了按钮：文字不变、格子不变，看起来就是"这个按钮坏了"。
   *
   * 现在把"这一步到底有没有另一句话可说"变成数据，写在步骤上。
   * **写了 `hint` 才画按钮**；`body` 里那句 `hintVisible ? ...` 是配套的两份文案。
   *
   * 两者必须同时给：只给 `hint` 不给 `body` 分支，点了还是没反应。
   */
  hint?: boolean;
}

const ME = 'A';
/** 第一关玩家手里的兵种。原来靠写死的单位 id（`tut-mine`）认人，
 *  但第一关改成 `LevelDef` 之后 id 由建局器生成（`u0`…），所以改成按"我的兵种"取。 */
const MY_TYPE = 'militia';

const myUnit = (s: GameState) =>
  s.units.find((u) => u.owner === ME && u.type === MY_TYPE) ?? s.units.find((u) => u.owner === ME) ?? null;
const bait = (s: GameState) => s.units.find((u) => u.owner === 'B') ?? null;
const foeCity = (s: GameState) => s.cities.find((c) => (c.originOwner ?? c.formerOwner ?? c.owner) === 'B') ?? null;
const ownCity = (s: GameState) => s.cities.find((c) => c.owner === ME) ?? null;

/** 敌城四邻：走到这些格子上才能攻城 */
function cityRing(s: GameState): Array<{ x: number; y: number }> {
  const c = foeCity(s);
  if (!c) return [];
  const out: Array<{ x: number; y: number }> = [];
  for (let y = c.y - 1; y <= c.y + c.size; y++) {
    for (let x = c.x - 1; x <= c.x + c.size; x++) {
      const inside = x >= c.x && x < c.x + c.size && y >= c.y && y < c.y + c.size;
      if (inside) continue;
      if (x < 0 || y < 0 || x >= earthW(s) || y >= earthH(s)) continue;
      out.push({ x, y });
    }
  }
  return out;
}

/**
 * 这一步允许走的落点：**走完之后能贴着那个农民**的格子。
 *
 * 为什么只放这些：教程的第三步是"走过去"，第四步是"打他"。如果允许朝任意方向走，
 * 玩家很可能走反，然后第四步永远够不着——而教程又不会倒退，只能卡在那里。
 * 与其在文案里写"请往右上走"，不如直接不给别的格子点。
 */
function allowedDestinations(s: GameState): Array<{ x: number; y: number }> {
  const u = myUnit(s);
  const b = bait(s);
  if (!u || !b) return [];
  const out: Array<{ x: number; y: number }> = [];
  for (const i of reachableTiles(s, u).keys()) {
    const x = i % earthW(s);
    const y = Math.floor(i / earthW(s));
    // 相邻（四邻：斜着走一步要花两步，所以斜角不算相邻）
    if (Math.abs(x - b.x) + Math.abs(y - b.y) === 1) out.push({ x, y });
  }
  return out;
}

/**
 * 第三课「造建筑」：工兵这一步允许走到哪。
 *
 * ── 为什么也要拦（2026-12-05 用户报的）──────────────────────────
 *
 * 用户原话："这关有些缺少像第一关那样的防呆设计，玩家很可能乱造，
 * 导致看不到教程后面的指引。"
 *
 * 这一关的链条比第一关长：工兵要走对地方 → 在那里动工 → 等两回合 → 塔开火。
 * 只要中间走错一步，后面就全断了，而教程**不倒退**，玩家只能卡在那里重开。
 *
 * 拦的只有一点：**动工那一步，工兵只能走到"贴着预定工地"的格子**。
 * 别的地方点不动——然后在 toast 里说清为什么。
 * 这一点和第一关的 `allowedDestinations` 是同一个思路：
 * 与其在文案里喊"请往上走两格"，不如直接把别的格子拦在门外。
 */
function allowedBuildWalk(s: GameState): Array<{ x: number; y: number }> {
  const u = s.units.find((x) => x.owner === ME && x.type === 'laborer');
  if (!u) return [];
  const out: Array<{ x: number; y: number }> = [];
  for (const i of reachableTiles(s, u).keys()) {
    const x = i % earthW(s);
    const y = Math.floor(i / earthW(s));
    /*
     * 放行的是**所有贴着工地能盖到它的格子**，不是单独一格。
     *
     * 第一版只放行 (3,9)（工地正下方那一格）——太死了：
     * 玩家想从左边绕过去站 (2,8) 旁边，或者工兵本来就站在右边，
     * 全都会点不动，看着像"游戏坏了"（用户 2026-12-05 报的
     * "我现在正常操作都做不了了"）。
     *
     * 这里和第一关的 `allowedDestinations` 一样：**判的是"站这里能不能盖到"**，
     * 而不是"是不是那一格"。射程内任何一个相邻格都算。
     * 四邻（不算斜角）：箭塔是 1×1，站在正下方那一格的**四邻**都能盖。
     */
    const d = Math.abs(x - BUILD_SITE.x) + Math.abs(y - BUILD_SITE.y);
    if (d === 1) out.push({ x, y });
    // 工兵原本就站在工地正下方（(3,9) 就是 d===1），上面那条已经覆盖了
  }
  return out;
}

/** 这一步允不允许落在这个格子上 */
export function tutorialAllowsMove(state: GameState, x: number, y: number): boolean {
  if (!active) return true;
  const step = steps[stepIndex];
  if (!step) return true;
  // 第一课：走过去那一步只放行能贴着对手的格子
  if (step.key === 'move') return allowedDestinations(state).some((p) => p.x === x && p.y === y);
  // 第三课：动工那一步只放行"贴着预定工地"的格子
  if (lesson === 3 && step.key === 'start-build') {
    // 工地已经在了（也可能是在别处动过工）就不拦：别把已经做到的事再挡回去
    if (state.units.some((u) => u.owner === ME && u.type === 'tower')) return true;
    return allowedBuildWalk(state).some((p) => p.x === x && p.y === y);
  }
  return true;
}

/**
 * 第三课：建造位置允不允许。
 *
 * 塔要盖在**敌人必经之路上**，否则它打不到人，"让塔自己开火"那一步会一直等。
 * 放行范围是「目标格周围 1 格以内」——玩家想盖在 (2,8) 或 (4,8) 都行，
 * 那两格同样卡在路上，塔照样能开火。
 *
 * 不限制"必须正对"是因为教程不该在这种事上吹毛求疵；只挡住那些
 * **明显会让后面的课断掉**的位置（比如盖到城边上，敌人在另一头）。
 */
export function tutorialAllowsBuild(_state: GameState, x: number, y: number): boolean {
  if (!active || lesson !== 3) return true;
  const step = steps[stepIndex];
  if (step?.key !== 'start-build') return true;
  return Math.abs(x - BUILD_SITE.x) + Math.abs(y - BUILD_SITE.y) <= 1;
}

function snapOf(s: GameState): Snap {
  const c = foeCity(s);
  const u = myUnit(s);
  const home = ownCity(s);
  return {
    baitHp: bait(s)?.hp ?? 0,
    cityHp: c?.hp ?? 0,
    cityRuined: Boolean(c?.ruined),
    myX: u?.x ?? -1,
    myY: u?.y ?? -1,
    turn: s.turn,
    myUnits: unitsOf(s, ME).length,
    cityEra: home?.era ?? 0,
  };
}

const BASICS_STEPS: Step[] = [
  {
    key: 'goal',
    title: '攻下第一座城',
    body: () => FIRST_CAPTURE + '。先点亮起的民兵。',
    mark: c => {
      const unit = myUnit(c.state);
      return unit ? [{ x: unit.x, y: unit.y }] : [];
    },
    markCity: true,
  },
  {
    key: 'select',
    title: '选中你的兵',
    body: () => '点亮起的民兵。蓝色格能移动，红色格能攻击。',
    mark: (c) => {
      const u = myUnit(c.state);
      return u ? [{ x: u.x, y: u.y }] : [];
    },
    done: (c) => {
      const u = myUnit(c.state);
      return Boolean(u) && c.selectedId === u!.id;
    },
  },
  {
    key: 'move',
    title: '走到农民旁边',
    body: c => `点有空心圆的蓝格，靠近敌方农民。民兵还可移动 ${myUnit(c.state) ? movePower(c.state, myUnit(c.state)!) : 0} 格。`,
    mark: (c) => allowedDestinations(c.state),
    done: (c) => {
      const u = myUnit(c.state);
      const b = bait(c.state);
      if (!u || !b) return false;
      return Math.abs(u.x - b.x) + Math.abs(u.y - b.y) === 1;
    },
  },
  {
    key: 'attack',
    title: '攻击农民',
    body: () => '选中民兵，点红框里的农民。出现预览时，点「确认攻击」。',
    mark: (c) => {
      const b = bait(c.state);
      return b ? [{ x: b.x, y: b.y }] : [];
    },
    done: (c, s) => (bait(c.state)?.hp ?? 0) < s.baitHp,
  },
  {
    key: 'endturn',
    title: '交给对方行动',
    body: () => '点「结束回合」。等对方行动完，民兵就能再次移动和攻击。',
    markSel: '[data-act="end-turn"]',
    done: (c) => c.state.current !== ME || c.state.turn > 1,
  },
  {
    key: 'upgrade',
    title: '升级城市',
    body: () => '点己方城市，选择「升级到铁器时代」。升级能增加城防和收入。',
    markOwnCity: true,
    markSel: '[data-act="upgrade"]',
    done: (c, s) => (ownCity(c.state)?.era ?? 0) > s.cityEra,
  },
  {
    key: 'recruit',
    title: '补充一名民兵',
    body: () => '在己方城市的生产区点「民兵」。新兵会出现在城内空格。',
    markSel: '[data-act="recruit"][data-type="militia"]',
    markOwnCity: true,
    done: (c, s) => unitsOf(c.state, ME).length > s.myUnits,
  },
  {
    key: 'siege',
    title: c => foeCity(c.state)?.ruined ? '占领城址' : '攻破敌城',
    body: c => foeCity(c.state)?.ruined ? captureInstruction(c.state) :
      '让民兵走到敌城旁边，点城墙。出现预览时点「确认攻城」。每轮可再攻一次，破城后还要入城重建。',
    markCity: true,
    mark: (c) => {
      const f = foeCity(c.state);
      const u = myUnit(c.state);
      if (!f || !u) return [];
      // 已经贴着城了：只要那个红框（点城就是攻城）；没贴到才给"该往哪站"
      const near = Math.abs(u.x - f.x) <= f.size && Math.abs(u.y - f.y) <= f.size;
      return near ? [] : cityRing(c.state);
    },
    done: (c) => c.state.winner === ME,
  },
  {
    key: 'done',
    final: true,
    title: '赢了',
    body: c => captureInstruction(c.state) + (hooks?.onFirstBattle ? '。去渡口保护弓手，或继续练习地形。' : '。下一关练两支兵怎么配合。'),
  },
];

/**
 * 第二课：地形和远程兵（2026-12-05 重写，原来是「守住渡口」）。
 *
 * 两道题，各问一件事，**都不考站位**：
 *
 *   ① 地形能改变数字（站上去和不站上去不一样）；
 *   ② 远程兵隔两格就能打，它和近战兵不是一回事。
 *
 * 官方答案（丘陵站弓手、打谷地里的人）只要走两步就能达成：弓手已经在丘陵上，
 * 敌人从北边谷地压下来，第一回合就能开火。但**判定不要求走那条路**——
 * 只要弓手开过火、民兵开过火，就算两种兵都使过。这样玩家换个打法也不会卡住。
 */
const CROSSING_STEPS: Step[] = [
  {
    key: 'terrain',
    title: '地形会改数字',
    body: () => '地图上有两种地形要注意：丘陵和谷地。\n'
      + '站上去之后，面板里的数字会变，三个最要紧的：\n'
      + '· 丘陵「进入消耗 2」：移动力 2 的兵走一格就用完，比平原贵一倍；\n'
      + '· 丘陵「防御 +3」：站上去挨打，少掉 3 点；\n'
      + '· 丘陵「视野 +1」：站上去看得更远。\n'
      + '谷地正好反过来——高度低，视野 −1。',
  },
  {
    key: 'archer-fire',
    title: '让弓手开一枪',
    body: () => hintVisible
      ? '弓手现在就站在丘陵上、离敌人两格——射程 3 够得着，直接点它打。\n'
        + '它站丘陵打谷地，高度差正好 2 格，射程变成 4；退回平地高度差就没那么大了。'
      : '先看看两支兵的差别：民兵射程 1，必须贴着打；弓手射程 3，隔两格就能打。\n'
        + '但弓手血 22、甲 1，民兵血 28、甲 2——它更脆，别让它挨打。\n'
        + '现在让弓手打一下。',
    mark: () => hintVisible ? [CROSSING_HILL] : [],
    done: () => actionLog.some((a) => a.kind === 'ATTACK' && a.actorType === 'archer'),
    hint: true,
  },
  {
    key: 'militia-hit',
    title: '让民兵打一次',
    body: () => '民兵只能贴着打（射程 1）。点它，走到敌人旁边，再打。\n'
      + '顺便看它的「移动力」：进丘陵要花 2 点，它一回合就只能走那一格。',
    done: () => actionLog.some((a) => a.kind === 'ATTACK' && a.actorType === 'militia'),
  },
  {
    key: 'crossing',
    title: '把两个敌兵都清掉',
    body: () => '剩下的自己打。目标是保住弓手、把两个敌兵解决掉——\n'
      + '注意敌人会优先咬弓手，因为它脆。',
    done: ({ state }) => state.winner !== null,
  },
  {
    key: 'done',
    final: true,
    title: '打完了',
    body: ({ state }) => state.winner === ME
      ? '两个敌兵都清掉了，弓手也保住了。\n'
        + '这一关的两件事：地形会改数字（消耗/防御/视野），远程兵能隔格打但更脆。' + checkpointNote(state)
      : '弓手阵亡了。重试时记住：它更脆，别让它顶在最前面。',
  },
];

/**
 * 第三课：造建筑（2026-12-05 新写）。
 *
 * 教三件事，**都不考战术**：
 *   1. 建筑也是单位（在场上、有血、会被打）；
 *   2. 造建筑要工兵，工兵自己也得从城里造；
 *   3. 建造要投点数，一回合投不完就分两回合。
 *
 * ── 判定为什么这么写 ────────────────────────────────────────────
 *
 * 每一步都读**引擎的真实现场**，不记"玩家点过什么按钮"：
 *   · 有工兵 → `state.units` 里有 `laborer`；
 *   · 动了工 → 场上出现一个 `buildNeed` 还没清的 `tower`（工地）；
 *   · 建完了 → 那个 `tower` 的 `buildNeed` 没了。
 *
 * 为什么不用动作日志：日志记的是"他做了什么"，可这一关允许玩家换个打法
 * （比如先造兵再建塔）。按现场判"东西有没有出现"，换顺序也认。
 */
const BUILD_STEPS: Step[] = [
  {
    key: 'building-is-unit',
    title: '建筑也是单位',
    body: () => '建筑也是单位。\n'
      + '它站在格子上、有血有条，会被打、会被拆，和士兵一样。\n'
      + '区别只有一个：它自己不会走动；\n'
      + '箭塔这种带「反应攻击」的建筑，能在敌人进入射程时立刻反应射击，是优质防御建筑。',
  },
  {
    key: 'make-laborer',
    title: '先造个工兵',
    body: () => '所有兵都从城里造，工兵也一样。\n'
      + '点你右下角那座城，在产兵列表里找到「奴隶」，造一个。\n'
      + '它是会造建筑的兵。',
    markOwnCity: true,
    // 场上有工兵就算做到了
    done: ({ state }) => state.units.some((u) => u.owner === ME && u.type === 'laborer'),
  },
  {
    key: 'start-build',
    title: '找个地方动工',
    body: () => '工兵刚造出来，这一回合还动不了（新兵都要等一个回合）。\n'
      + '轮到它之后：选中它，往上走两格到亮着的那格，\n'
      + '面板上会列出它能盖的东西，点「箭塔」，再点空地。',
    // 圈出建议的动工点（塔就盖在这里）
    mark: () => [BUILD_SITE],
    // 场上出现一座还没建完的箭塔 = 动工了
    done: ({ state }) =>
      state.units.some((u) => u.owner === ME && u.type === 'tower' && (u.buildNeed ?? 0) > 0),
  },
  {
    key: 'two-turns',
    title: '要两回合才盖好',
    body: ({ state }) => {
      const site = state.units.find((u) => u.owner === ME && u.type === 'tower' && (u.buildNeed ?? 0) > 0);
      if (!site) return '工兵每回合能投 8 点建造点，箭塔要 16 点——所以要两回合。\n现在按「结束回合」，等它自己建。';
      const done = site.buildDone ?? 0;
      const need = site.buildNeed ?? 16;
      return `工地现在是 ${done} / ${need}。\n`
        + '工兵每回合能投 8 点，箭塔要 16 点——所以要两回合。\n'
        + '按「结束回合」，下一个你自己的回合开始时，剩下的点数会自动到账。\n'
        + '（点一下工地，右边会写出还差多少。）';
    },
    // 场上有箭塔且 buildNeed 清零 = 建完了
    done: ({ state }) => state.units.some((u) => u.owner === ME && u.type === 'tower' && !(u.buildNeed ?? 0)),
  },
  {
    key: 'tower-fires',
    title: '让塔自己打',
    body: () => '塔建好了。它不需要你指挥：敌人走进射程，它自己开火。\n'
      + '你现在什么都不用做，按「结束回合」，看它打。\n',
    /*
     * ── 判"塔真的打到了人"，不是"过了一个回合"（2026-12-05 重写）──────────
     *
     * 第一版写的是 `state.turn > towerReadyTurn`——**错的**。
     * `turn` 每行动一次就涨（包括对面回合），所以塔一建好，随便过一下就到了下一页，
     * 玩家还没看到塔开火就被推到结算页，那里写着"还没打完"。
     * 用户报的就是这个："这里也别写还没打完"。
     *
     * 现在改成记**塔建成那一刻敌人的总血量**，敌人总血下降了才算这一步做到。
     * 这个判据没法误触发：塔不开火，敌人不掉血。
     */
    done: ({ state }) => {
      const tower = state.units.find((u) => u.owner === ME && u.type === 'tower' && !(u.buildNeed ?? 0));
      if (!tower || foeHpAtTowerReady === null) return false;
      return foeHp(state) < foeHpAtTowerReady;
    },
  },
  {
    key: 'done',
    final: true,
    /*
     * 这一页要分三种情况说，**不能只有"赢"和"输"两种**（2026-12-05 用户报的）。
     *
     * 用户："我明明还没输，什么单位都没死，突然判'你的兵全打完了'。"
     *
     * 原来这里写成二选一（`winner === ME ? 赢 : 输`），可"没赢"里还包含
     * "还在打"这一大块。更糟的是：**这一关的引擎根本不会判负**
     * （B 方没有城，`checkWinner` 里没有能判 B 赢的条件），
     * 所以那句话永远是错的——玩家打赢之前翻到这一页，就会看到"你的兵全倒了"。
     *
     * ── 2026-12-05 第二版：去掉"还没打完"这一档 ─────────────────────
     *
     * 用户："这里也别写还没打完。"
     *
     * 说得对，而且这句本来就不该出现：它出现在这一页，说明**引导提前推到了
     * 结算页**。根因在 `tower-fires` 那一步——原来用 `state.turn > 建好的回合`
     * 判"塔开过火"，可 turn 每行动一次就涨（含对面回合），塔一建好随便过一下
     * 就跳到了这一页，于是玩家在"什么都没发生"的时候看到"还没打完"。
     *
     * 现在 `tower-fires` 改成判"敌人真的掉过血"，那一页不达成就不放行。
     * 所以到了这一页只有两种真实情况：打赢了，或者兵全没了。
     * 中间那档不存在了，删掉。
     */
    /*
     * 标题按**实际情况**出，不许假设"到这一页就一定输或一定赢"。
     *
     * 上一版写成 `winner === ME ? '打完了' : '你的兵没了'`，看似合理，
     * 可万一真的走到这一页而局面既不输也不赢（比如玩家在塔建成后一直按
     * 结束回合，敌人始终没进射程），就会对着满血的部队说"你的兵没了"。
     * 用例当场抓到了这一条。
     *
     * 现在三档都留着，只是**不加"还没打完"这种让玩家困惑的说法**：
     * 那种情况写成"再打打看"，并说清下一步做什么。
     */
    title: ({ state }) => (state.winner === ME ? '打完了'
      : unitsOf(state, ME).length === 0 ? '你的兵没了' : '这一关还没结束'),
    body: ({ state }) => {
      if (state.winner === ME) {
        return '清场了。这一关的三件事：\n'
          + '建筑也是单位（有血、会被打）；造建筑要工兵，工兵也得从城里造；\n'
          + '建造要投点数，一回合投不完就分两回合。' + checkpointNote(state);
      }
      if (unitsOf(state, ME).length === 0) {
        return '你的兵没了。重试时记住：先把塔盖起来，它比民兵打得远。';
      }
      /*
       * 走到这里说明引导没走完就到了结算页——正常情况下到不了（`tower-fires`
       * 那一步卡着"塔真的打到过人才放行"）。但既然能把人送到这里，
       * 就得给一句能照着做的话，而不是让玩家盯着一个死按钮。
       */
      return '两个敌兵还没清完。按「结束回合」，塔和民兵会继续打；\n'
        + '打不动了就先造个兵补上来。';
    },
  },
];

/**
 * 第三课：塔**建成那一刻**敌人的总血量。
 *
 * 「让塔自己打」那一步要判"塔真的打到了人"，判据就是敌人总血比这个数少了。
 *
 * 为什么不用 `state.turn` 记回合（第一版那么写的）：`turn` 每行动一次就涨，
 * 包括对面回合，所以塔一建好、随便过一下就到了下一页——玩家还没看见塔开火
 * 就被推到结算页（用户 2026-12-05 报的）。
 */
let foeHpAtTowerReady: number | null = null;

/** 敌方当前总血量（判"塔打到了人"用） */
function foeHp(s: GameState): number {
  let sum = 0;
  for (const u of s.units) if (u.owner !== ME && u.hp > 0) sum += u.hp;
  return sum;
}

/**
 * 第四课：钱从哪来（2026-12-05 重写）。
 *
 * ── 这一课只教"看见钱"，不教"规划钱" ──────────────────────────
 *
 * 原来的「守住补给」教的是"补兵还是攒钱"——那是资源规划，属于主线的事。
 * 但它底下压着一个从没教过的基础事实：**钱每回合自己会到账，从哪看、怎么变多？**
 * 新手现在完全不知道钱从哪来（顶栏只在选中自己的城时才显示"每回合收入"）。
 *
 * ── 每一步的判据为什么这么写 ────────────────────────────────────
 *
 * 用户 2026-12-05 指出："'金币比开局多了'不一定稳，因为可能花钱干别的事情了，
 * 应该看产量而不是存量。" 对，所以：
 *   · 第 2 步判的是**农民这一个人产出了多少**（不是总收入，也不是存量）；
 *   · 第 3 步判的是**真的过了一个自己的回合**（不看钱，只看回合）。
 *
 * 为什么不直接判总收入 `incomeOf(state,'A') > 50`：**城升级也会让收入涨**
 * （实测 1 代 50 → 2 代 55）。玩家什么都没学、只是点了升级，就会被判"学会了"。
 * 所以 `farmIncome()` 只算农民那一份。
 */
const SUPPLY_STEPS: Step[] = [
  {
    key: 'see-income',
    title: '钱从哪来',
    body: () => '先弄清楚一件最基本的事：你的钱是每回合自己到账的。\n'
      + '来源有两块：\n'
      + '· 城本身——城越大、时代越高，给得越多；\n'
      + '· 会干活的单位——农民、牧民、伐木工，站在什么地形上就产什么。\n'
      + '现在你的农民站在城里，什么也没产。',
    markOwnCity: true,
  },
  {
    key: 'move-farmer',
    title: '让农民到平原上去',
    body: ({ state }) => {
      const cur = incomeOf(state, ME);
      const gain = farmIncome(state);
      return '点一下农民，把它挪到城边的平原上（亮着的格子）。\n'
        + (gain > 0
          ? `现在它每回合给你产 ${gain} 金，全方合计 ${cur} 金/回合。`
          : `它现在站在城里，产出是 0，全方合计 ${cur} 金/回合。\n`
            + '挪出去之后这个数会变大——你可以在右边面板上看着它涨。')
        + '\n（城外面全是丘陵，丘陵比平原差一截，所以别走远。）';
    },
    mark: ({ state }) => {
      const f = state.units.find((u) => u.owner === ME && u.type === 'farmer');
      if (!f) return [];
      const out: Array<{ x: number; y: number }> = [];
      const w = earthW(state);
      for (const i of reachableTiles(state, f).keys()) {
        const x = i % w;
        const y = Math.floor(i / w);
        if (tileTerrain(state, x, y) === 'plain') out.push({ x, y });
      }
      return out;
    },
    /*
     * 判据：**农民真的在产钱了**。
     *
     * 不判"农民动过"——走到另一格城里也算动过，等于没教。
     * 也不判总收入——升代会把它顶上去。只算农民这一份。
     */
    done: ({ state }) => farmIncome(state) > 0,
  },
  {
    key: 'watch-income',
    title: '看它到账',
    body: ({ state }) => `现在每回合能收 ${incomeOf(state, ME)} 金。\n`
      + '它不会立刻进你口袋——要到这一回合结束、交给对面的时候才结算。\n'
      + '按「结束回合」，然后看顶栏的金币数字。',
    // 判据：真的过了一个自己的回合（回合数涨了），不看钱
    done: ({ state }) => incomeSnap !== null && state.turn > incomeSnap.turn,
  },
  {
    key: 'spend',
    title: '拿这笔钱造个兵',
    body: () => '钱不是摆着看的，是拿来花的。\n'
      + '点你的城，在产兵列表里挑一个便宜的近战兵造出来。\n'
      + '（注意：城边能站的位置有限，站满了就造不出来了。）',
    markOwnCity: true,
    done: ({ state }) => incomeSnap !== null && unitsOf(state, ME).length > incomeSnap.myUnits,
  },
  {
    key: 'win',
    final: true,
    title: '把两个敌兵清掉',
    body: ({ state }) => state.winner === ME
      ? '清场了。这一课要记住的是：\n'
        + '钱每回合自己到账；会干活的单位站在什么地形上，就产多少。' + checkpointNote(state)
      : '两个敌兵还在。用你造出来的兵把它们打掉——钱就是这么变成战斗力的。',
  },
];

/**
 * 第四课：「看它到账」和「造个兵」两步要跟一个起点比，所以在进这一课的第 1 步时记一次。
 *
 * 为什么不直接用 `snapOf()` 里那份：那份记的是"当前步骤开始时"，
 * 而这两步要的是"这一课开始时"。混用的话，玩家翻到第 3 步时快照被刷成
 * 当时的回合数，就永远判不到了。
 */
let incomeSnap: { turn: number; myUnits: number } | null = null;

/** 农民的产出（金币/回合）。只算这一个单位，不受城升级影响 */
function farmIncome(s: GameState): number {
  for (const u of s.units) {
    if (u.owner !== ME || u.type !== 'farmer') continue;
    // 走引擎的口径：把它拿掉，收入差多少，就是它产了多少
    const without = { ...s, units: s.units.filter((x) => x.id !== u.id) };
    return incomeOf(s, ME) - incomeOf(without, ME);
  }
  return 0;
}

/** 某格的地形 */
function tileTerrain(s: GameState, x: number, y: number): string {
  const tiles = (s as unknown as { tiles?: Array<{ terrain?: string } | undefined> }).tiles;
  return tiles?.[y * earthW(s) + x]?.terrain ?? 'plain';
}


/** 每一关"学会了没有"的判据。空数组＝这一关只看胜负 */
interface LessonCheck {
  key: string;
  met: (state: GameState) => boolean;
  /** 没做到时，结算页上说的那句话。要具体到"你哪一步没做" */
  miss: string;
}

const LESSON_CHECKS: Record<TutorialLesson, LessonCheck[]> = {
  1: [],
  /*
   * 第二课「地形和远程兵」（2026-12-05 重写）。
   *
   * 引导里的 `archer-fire` / `militia-hit` 两步已经卡过"两种兵都使过"了，
   * 所以这里**不再重复检查那件事**——同一个要求查两遍，玩家会觉得被念叨。
   *
   * 留下的是引导**卡不住**的那条：弓手有没有真的利用高地。
   * 引导那一步只要求"弓手开过火"，玩家完全可能站在平地上打完；
   * 结算时提醒一句"你没试过站高地"，比在步骤里硬卡着不让过要好——
   * 教程的原则是"赢了就能往下走，没做到只是提示"（见 DESIGN-CHAPTER-MAP 第八节）。
   */
  2: [
    {
      key: 'archer-from-hill',
      met: () => actionLog.some((a) => a.kind === 'ATTACK' && a.actorType === 'archer' && a.actorOnHill),
      miss: '你的弓手没试过站在丘陵上开火。站高一点，射程从 3 格变成 4 格（高度差够 2 格才加）。',
    },
  ],
  /*
   * 第三课「造建筑」（2026-12-05 新写）。空数组＝赢下来就算学会了。
   *
   * 引导的四步已经把"造工兵 / 动工 / 建完"都卡过了，这里再查一遍是重复。
   * 而且这一关**没有"做不到但能赢"的路径**——不盖塔打不过（实测：只靠两个
   * 民兵会被打光），所以赢了必然盖过塔。
   */
  3: [],
  // 第四课「守住补给」：它教的是"收入到账后怎么花"，赢下来就等于学会了
  4: [],
};

/** 赢了但没做到时，追加在结算文案后面的那段话 */
function checkpointNote(state: GameState): string {
  if (state.winner !== ME) return '';
  const no = lessonNo();
  const missed = (no === undefined ? [] : (LESSON_CHECKS[no as TutorialLesson] ?? []))
    .filter((c) => !c.met(state));
  if (!missed.length) return '';
  return '\n\n不过这一局有个地方没练到：\n· ' + missed.map((c) => c.miss).join('\n· ');
}

const LESSON_STEPS = { 1: BASICS_STEPS, 2: CROSSING_STEPS, 3: BUILD_STEPS, 4: SUPPLY_STEPS };

/**
 * 把 `lesson` 收窄成课号。
 *
 * `lesson` 现在是 `TutorialLesson | string`（剧情卡用字符串身份）。
 * 凡是需要**按课号查表**的地方（步骤表、敌方 AI 表、结算检查表）都先过这里：
 * 剧情卡的字符串身份一律返回 `undefined`，查不到 → 走"没有专属逻辑"那条路，
 * 这正是剧情卡要的。
 */
function lessonNo(): number | undefined {
  return typeof lesson === 'number' ? lesson : undefined;
}

/**
 * 取某一课的步骤数组（**只读**，给用例用）。
 *
 * 有了它，用例可以直接调某一步的 `title` / `body` 函数去验文案，
 * 不必先"点按钮翻到那一页"——中间几步有 `done` 条件，点不过去，
 * 硬点会验到别的东西（2026-12-05 写用例时踩到的）。
 */
export function lessonStepsFor(id: TutorialLesson): readonly Step[] {
  return LESSON_STEPS[id];
}
let steps = BASICS_STEPS;
/**
 * 这套卡片的身份。
 *
 * 平时是课号（`1`~`5`）；剧情卡走 `tutorialStartWith` 时是一串名字，
 * 比如 `'story:level-x:3:abc'`。**类型放宽是有意的**：卡片渲染本身不关心
 * 它是几号，只有各课自己的专属逻辑（`lesson === 3` 之类）才关心，
 * 而那些判断对字符串一律不命中——正是剧情卡要的。
 */
let lesson: TutorialLesson | string = 1;

/**
 * `LevelDef.guide` 里写的名字 → 第几课。
 *
 * ── 为什么还要数字 ────────────────────────────────────────────────
 *
 * 引导层内部（`ENEMY_ACTIONS` / `FAIL_TITLES` / 卡片上的"下一关"）
 * 到处按 1~4 索引，"第几课"这个概念在界面上也是有用意的（"第 2 关"比
 * "crossing 那关"好读）。所以内部不改，只在**入口处**做一次名字→数字的翻译。
 *
 * ── 为什么入口要用名字 ────────────────────────────────────────────
 *
 * 从路线图进关时，手上只有"这一局打的是哪张关卡"（`config.level`），
 * 不知道"第几课"。让关卡自己声明 `guide: 'crossing'`，入口按名字查回来，
 * 就不必在入口维护一张"关卡 id → 第几课"的表（那又是一份要同步的数据）。
 *
 * 加一套新引导：写 `BASICS_STEPS` 那样的步骤数组，塞进 `LESSON_STEPS`
 * （数字索引，`TutorialLesson` 类型要跟着扩），再在这里加一行名字。
 */
export const GUIDE_TO_LESSON: Record<string, TutorialLesson> = {
  basics: 1,
  crossing: 2,
  build: 3,
  supply: 4,
};

/** 按 `LevelDef.guide` 的名字取第几课。不认识的名字返回 undefined（＝这一关没引导） */
export function lessonOfGuide(guide: string | undefined | null): TutorialLesson | undefined {
  if (!guide) return undefined;
  return GUIDE_TO_LESSON[guide];
}
let hintVisible = false;
let active = false;
let stepIndex = 0;
let snap: Snap = {
  baitHp: 0, cityHp: 0, cityRuined: false, myX: -1, myY: -1, turn: 1,
  myUnits: 0, cityEra: 0,
};
let hooks: TutorialHooks | null = null;
let card: HTMLElement | null = null;
let latestContext: Ctx | null = null;
let lessonFooter: HTMLElement | null = null;
let lessonResize: ResizeObserver | undefined;

/** 实际底栏含安全区、可换行。只在引导存在时跟踪它，棋盘已有 ResizeObserver。 */
function reserveLessonSpace(doc: Document): void {
  const footer = doc.querySelector<HTMLElement>('.footer-main');
  if (!footer || footer === lessonFooter || !doc.defaultView?.ResizeObserver) return;
  lessonResize?.disconnect();
  lessonFooter = footer;
  const main = doc.getElementById('board-wrap')?.parentElement;
  lessonResize = new doc.defaultView.ResizeObserver(() => {
    if (!main || !footer.isConnected) return;
    main.style.setProperty('--lesson-footer', Math.ceil(footer.getBoundingClientRect().height) + 'px');
  });
  lessonResize.observe(footer);
}
/** 引导卡的拖动手柄（卡片只建一次，手柄跟着它走） */
let dragHandle: DraggableHandle | null = null;
/**
 * 用宿主自己的 document，而不是全局那个。
 *
 * 界面用例跑在 jsdom 里，那边只把 `window.document` 挂在一个局部变量上，
 * 全局 `document` 根本不存在——第一版就是这么炸的（`document is not defined`）。
 * title-screen.ts 的注释里也记着同一个坑。
 */
let hostDoc: Document | null = null;
let marked: HTMLElement[] = [];
let enemyTimer: ReturnType<typeof setTimeout> | undefined;

/**
 * 卡片被收起来了吗（2026-12-05）。
 *
 * ── 为什么要单独一个状态 ────────────────────────────────────────
 *
 * 用户点「继续打」把卡片收走时，**教程本身不能停**：
 * 这几关的敌方没有 AI，是靠 `tutorialTick` 里的定时器替它走棋的
 * （`aiOpponent: false`，见 `tutorial-basics.ts` 文件头）。
 * 一 `tutorialExit()` 就会 `clearTimeout(enemyTimer)`，蓝方从此不动——
 * 用户报的"我变成了蓝方、蓝方 AI 消失了"就是这个。
 *
 * 所以"收起"和"结束"必须是两件事：
 *   · 收起（这个变量）→ 卡片 DOM 藏起来，`active` 仍为 true，引导在后台继续跑；
 *   · 结束（`tutorialExit`）→ 真停，连敌方定时器一起收掉。
 *
 * 收起之后玩家还能把它叫回来（`tutorialReopen`），
 * 不然"能关不能开"就出问题了——用户原话。
 */
let collapsed = false;

/**
 * 玩家做过的动作，只留判定要用的几个事实。
 *
 * 为什么需要它：checkpoint 要回答的是"他**是不是这样做**才赢的"——比如第二关
 * "弓手有没有从丘陵上开过火"。光看终局状态看不出来：弓手活着、敌人死了，
 * 但他完全可能全程站在平地射完。所以要记动作，不是记结果。
 */
export interface TutorialActionNote {
  kind: Action['type'];
  actorId: string;
  actorType: string;
  /** 出手那一刻这个兵站在丘陵上（射程加成只在这里生效） */
  actorOnHill: boolean;
  targetType?: string;
}
let actionLog: TutorialActionNote[] = [];

/** main 在应用每个动作**之前**调一次（要用应用前的局面判断地形） */
export function tutorialNote(action: Action, before: GameState): void {
  if (!active) return;
  const actorId = 'unitId' in action ? (action.unitId as string | undefined) : undefined;
  if (!actorId) return;
  const actor = before.units.find((u) => u.id === actorId);
  if (!actor) return;
  const targetId = 'targetId' in action ? (action.targetId as string | undefined) : undefined;
  const target = targetId ? before.units.find((u) => u.id === targetId) : undefined;
  const tile = before.tiles[actor.y * earthW(before) + actor.x];
  actionLog.push({
    kind: action.type,
    actorId,
    actorType: actor.type,
    actorOnHill: tile?.terrain === 'hill',
    targetType: target?.type,
  });
}

/** 只给用例用：看这一次教学里玩家做过哪些动作 */
export function tutorialActionLog(): readonly TutorialActionNote[] {
  return actionLog;
}

export function tutorialOn(): boolean {
  return active;
}

export function tutorialLesson(): TutorialLesson | null {
  return active && typeof lesson === 'number' ? lesson : null;
}

export function tutorialStart(h: TutorialHooks, host?: HTMLElement, id: TutorialLesson = 1): void {
  tutorialExit();
  hostDoc = host?.ownerDocument ?? (typeof document === 'undefined' ? null : document);
  hooks = h;
  lesson = id;
  steps = LESSON_STEPS[id];
  active = true;
  collapsed = false;
  stepIndex = 0;
  hintVisible = false;
  actionLog = [];
  // 第三课那一步要读它，重开一关必须清掉，否则上一局记的血量会带过来
  foeHpAtTowerReady = null;
  incomeSnap = null;
}

/**
 * 用**一张自定卡片**启动（2026-12-05 起剧情卡也走这条路）。
 *
 * ── 为什么要它 ──────────────────────────────────────────────────
 *
 * 用户："把这两个东西合并成一个东西，不要一个'引导玩家提供信息'的目的有两套实现。"
 *
 * 以前剧情卡（`story-card.ts`）自己画一套 DOM：整屏遮罩 + 居中大卡 + 一个「继续」。
 * 那套东西**挡死画面、不能只收起不结束**，而且和引导卡各写一份样式、
 * 各写一份拖拽逻辑。同一件事两套实现，改一处必漏一处。
 *
 * 现在剧情卡也走这个入口：它就是一个"只有一步、没有判定条件"的引导。
 * 于是它自动获得引导卡的一切——可拖动、浮在底部、不挡棋盘、能收起。
 *
 * `key` 只是给卡片的身份（和 `TutorialLesson` 的数字编号并列），
 * `steps` 里的判定里 `lesson === 3` 这类判断对它不成立，正好——
 * 剧情卡不需要那些专属逻辑。
 */
export function tutorialStartWith(
  h: TutorialHooks,
  cardSteps: readonly Step[],
  host?: HTMLElement,
  key: string = 'card',
): void {
  tutorialExit();
  hostDoc = host?.ownerDocument ?? (typeof document === 'undefined' ? null : document);
  hooks = h;
  // 用一个"不存在的课号"当身份：`LESSON_STEPS[...]` 那些判断全部不命中。
  // 类型上仍塞成 `TutorialLesson`，因为卡片逻辑里只把它当"身份"用。
  lesson = key;
  steps = cardSteps as Step[];
  active = true;
  collapsed = false;
  stepIndex = 0;
  hintVisible = false;
  actionLog = [];
  foeHpAtTowerReady = null;
  incomeSnap = null;
}

/**
 * 记下这一步开始时的局面读数。
 *
 * 第二个参数 `tile` 2026-12-05 起**没人传了**（地形步挪去第二课），
 * 但签名留着——它在 `main.ts` 和一批用例里被调，删参数会牵动十几处调用点，
 * 收益只有一个未使用的形参。等第二课真要用"点过的格子"再决定留不留。
 */
/** 引导记录只保存步骤所需的差量。棋局走现有编解码和版本迁移。 */
export interface LessonProgress {
  step: string;
  selectedId?: string | null;
  snap: Snap;
  actions: TutorialActionNote[];
  towerHp: number | null;
  income: { turn: number; myUnits: number } | null;
}

export function lessonProgress(): LessonProgress {
  return { step: tutorialStep(), snap, actions: actionLog, towerHp: foeHpAtTowerReady, income: incomeSnap };
}

export function restoreLessonProgress(p: LessonProgress): boolean {
  if (!tutorialLesson() || !p?.snap || !Array.isArray(p.actions) || !steps.some(s => s.key === p.step)) return false;
  if (!Object.keys(snap).every(key => typeof p.snap[key as keyof Snap] === typeof snap[key as keyof Snap])) return false;
  if (!p.actions.every(a => a && typeof a.actorId === 'string' && typeof a.kind === 'string')) return false;
  tutorialGoto(p.step);
  snap = p.snap;
  actionLog = p.actions;
  foeHpAtTowerReady = p.towerHp;
  incomeSnap = p.income;
  return true;
}

export function tutorialSnapshot(state: GameState, _tile: { x: number; y: number } | null = null): void {
  snap = snapOf(state);
}

/** 这一步要圈的格子 / 要框的城，直接交给棋盘渲染（见 BoardUi.tutorialTiles） */
export function tutorialMarks(state: GameState): {
  tiles: number[];
  cityId: string | null;
  ownCityId: string | null;
} {
  const step = steps[stepIndex];
  if (!active || !step) return { tiles: [], cityId: null, ownCityId: null };
  const tiles = (step.mark?.({ state, selectedId: null, tile: null }) ?? []).map((p) => p.y * earthW(state) + p.x);
  const cityId = step.markCity ? (foeCity(state)?.id ?? null) : null;
  const ownCityId = step.markOwnCity ? (ownCity(state)?.id ?? null) : null;
  return { tiles, cityId, ownCityId };
}

/**
 * 现在这一页是"讲解页"吗（没有判定条件的那些）。
 *
 * 讲解页上棋盘是**不许动的**：第一步还没点「继续」，玩家就能自由移动的话，
 * 他可能在读到"目标是打城"之前先把兵走偏了，后面的步骤就全乱。所以讲解页上
 * main.ts 会把所有动作拦下来，只放行卡片上的按钮。
 */
export function tutorialBlocking(): boolean {
  if (!active) return false;
  /*
   * 收起了就不许锁（2026-12-05）。
   *
   * 收起的意思是"我要自己下"，这时候还锁操作就是死锁的另一种形态：
   * 卡片看不见、提示却还在说"点继续"。
   */
  if (collapsed) return false;
  const step = steps[stepIndex];
  if (!step) return false;
  /*
   * ── 最后一页（结算页）**不许锁**（2026-12-05 用户报的，死锁）──────────
   *
   * 用户："造完箭塔……想要民兵顶上去收割，但是卡住不让移动和攻击，
   *       什么都干不了，只能点结束回合，上面弹出一个需要点「继续」，
   *       问题是我也没有继续的按钮。"
   *
   * 死锁是怎么形成的：
   *   · 这一页是结算页（`final: true`），它**没有 `done` 谓词**（不是动作页）；
   *   · 于是 `!step.done` 成立 → 锁住所有动作；
   *   · 而 `next.hidden = Boolean(step.done) || isLast` → 最后一页没有「继续」；
   *   · 结果：动不了、也翻不了页，只能点结束回合，永远出不来。
   *
   * 结算页本来就该是"看结果"的，玩家在上面还能继续下棋才对
   * （尤其是这一关的 `done` 页可能就是"这一关还没结束"，那就更得让他打）。
   */
  if (step.final) return false;
  return !step.done;
}

/**
 * 只给用例用：跳到某一步。正常游玩不会用到——真实流程只靠 `done` 谓词前进。
 * 加它是因为"十步全流程"的用例如果每次都从第一步走真实动作，读起来就淹没在
 * 布景代码里，反而看不出每一步在验什么。
 */
export function tutorialGoto(key: string): void {
  const i = steps.findIndex((x) => x.key === key);
  if (i >= 0) stepIndex = i;
}

/** 当前步骤（给用例断言用） */
export function tutorialStep(): string {
  return steps[stepIndex]?.key ?? 'off';
}

/**
 * 把卡片收起来——**教程不停**（2026-12-05）。
 *
 * 用户要的就是这个：「继续打」点完卡片消失、能自由下棋，
 * 但蓝方还得有人替它走、后面的步骤还得继续认。
 *
 * 和 `tutorialExit()` 的区别就一句话：
 *   · 这个 → 卡片藏起来，`active` 还是 true，敌方定时器照跑；
 *   · `tutorialExit()` → 真停，`clearTimeout(enemyTimer)`，蓝方从此不动。
 *
 * 收起之后**引导不会忘掉自己的进度**：`stepIndex` 不变、`done` 判定照常跑，
 * 只是不画卡。玩家再点「提示」可以从右下角叫回来（`tutorialReopen`）。
 */
export function tutorialCollapse(): void {
  if (!active) return;
  collapsed = true;
  if (card) card.hidden = true;
  // 圈在棋盘上的格子也要撤掉：卡片都没了还留着圈，看着像bug
  for (const el of marked) el.classList.remove('tut-ring');
  marked = [];
}

/** 卡片是不是被收起来了（main 用它决定要不要画那个"叫回来"的小按钮） */
export function tutorialCollapsed(): boolean {
  return active && collapsed;
}

/**
 * 屏幕上**有没有一张挡路的卡片**（2026-12-05）。
 *
 * 和 `tutorialOn()` 的区别：收起之后它仍然是"开着"（教程要接着推蓝方），
 * 但屏幕上已经没有卡片了。需要判断"玩家是不是正被一张卡挡着"的地方用这个。
 *
 * 目前两处用它：
 *   · 结算页「回路线图」显不显示（`main.ts` 的 `chapterBack`）——
 *     卡片开着时给这个按钮，玩家点它会把没看完的引导丢掉；
 *     收起之后就该给，用户报的"关掉卡片打赢了没有回路线图"就是这个。
 */
export function tutorialCardOnScreen(): boolean {
  return active && !collapsed;
}

/** 把收起来的卡片叫回来（不改步骤、不改判定） */
export function tutorialReopen(): void {
  if (!active || !collapsed) return;
  collapsed = false;
  if (card) card.hidden = false;
  hooks?.refresh?.();
}


export function tutorialExit(): void {
  active = false;
  collapsed = false;
  clearTimeout(enemyTimer);
  enemyTimer = undefined;
  hooks = null;
  for (const el of marked) el.classList.remove('tut-ring');
  marked = [];
  dragHandle?.destroy();
  dragHandle = null;
  card?.remove();
  card = null;
  latestContext = null;
  lessonResize?.disconnect();
  lessonResize = undefined;
  lessonFooter = null;
}

/** 每一关的敌方行动：没有登记的就是"对面只会按结束回合"（第一关） */
const ENEMY_ACTIONS: Partial<Record<TutorialLesson, (s: GameState) => Action>> = {
  2: nextCrossingEnemyAction,
  3: nextBuildEnemyAction,
  4: nextSupplyEnemyAction,
};

/** 输了的时候卡片标题：说清楚"没守住的是什么"，不要只说"失败" */
const FAIL_TITLES: Partial<Record<TutorialLesson, string>> = {
  2: '弓手阵亡',
  3: '全军覆没',
  4: '没打下来',
};

/**
 * 每次渲染后调一次。返回 true 表示"教程替玩家做了一个动作"，
 * 调用方（main）据此决定要不要再排一次渲染。
 */
export function tutorialTick(
  state: GameState,
  selectedId: string | null,
  tile: { x: number; y: number } | null = null,
): boolean {
  if (!active || !hooks || !hostDoc) return false;

  // 第一关让对面直接过回合。实战关逐步走子，让玩家看清敌兵从哪来。
  if (state.current !== ME && !state.winner) {
    const no = lessonNo();
    const nextAction = no === undefined ? null : (ENEMY_ACTIONS[no as TutorialLesson] ?? null);
    if (enemyTimer === undefined) {
      enemyTimer = setTimeout(() => {
        enemyTimer = undefined;
        if (active && hooks) hooks.apply(nextAction ? nextAction(state) : { type: 'END_TURN' });
      }, nextAction ? 450 : 300);
    }
    paint(state, selectedId, tile, nextAction ? '敌军正在推进。' : '对面在走它的回合……（这一局它不会打你）');
    return false;
  }

  if (lesson === 1 && steps[stepIndex]?.key === 'goal' && selectedId && selectedId === myUnit(state)?.id) {
    tutorialGoto('select');
  }
  const step = steps[stepIndex];
  if (!step) return false;
  if (step.done && step.done({ state, selectedId, tile }, snap)) {
    stepIndex += 1;
    // 换了一步就把提示收起来：上一步开着"收起提示"的状态不该带到下一步，
    // 否则新卡片的正文会直接是"提示版"，玩家以为自己没操作过（2026-12-05）
    hintVisible = false;
    snap = snapOf(state);
    if (stepIndex >= steps.length) {
      tutorialExit();
      return false;
    }
    paint(state, selectedId, tile);
    return false;
  }
  paint(state, selectedId, tile);
  return false;
}

/** 把卡片和圈画出来（每帧重画；棋盘每帧重建，圈也得跟着重挂） */
function paint(
  state: GameState,
  selectedId: string | null,
  tile: { x: number; y: number } | null,
  override?: string,
): void {
  const doc = hostDoc;
  const step = steps[stepIndex];
  if (!doc || !step) return;
  /*
   * 收起来了就不画（2026-12-05）。
   *
   * 注意 `tutorialTick` 里**判定照常跑**：收起只是不画卡，
   * 不是暂停教程。玩家收起卡片之后自己打赢了，该翻页还是翻页、
   * 该记进度还是记进度——只是他看不见那张卡在动。
   */
  if (collapsed) return;

  /*
   * 第三课：塔建成的那一刻，把敌人的总血量记下来。
   *
   * 「让塔自己打」那一步的判据是"敌人总血比这个数少了"——只有塔真的开过火
   * 才会发生。用回合数判不行（第一版就是这么错的）：`turn` 每行动一次就涨，
   * 包括对面回合，塔一建好随便过一下就会被推进结算页。
   *
   * 只记第一次（`=== null`）：建成之后塔的 `buildNeed` 一直是空的，
   * 每次重画都覆盖的话，这个基准会被新手后的血量顶掉，"打到了人"就永远不成立。
   */
  if (lesson === 3 && foeHpAtTowerReady === null) {
    const tower = state.units.find((u) => u.owner === ME && u.type === 'tower' && !(u.buildNeed ?? 0));
    if (tower) foeHpAtTowerReady = foeHp(state);
  }
  /*
   * 第四课：进第 1 步时记一次回合数和兵力。
   *
   * 「看它到账」和「造个兵」两步要跟这个起点比（`state.turn > incomeSnap.turn`
   * 之类的写法）。**必须在这一课的开头记**，不能每帧刷——每帧刷的话
   * 基准跟着走，永远判不到。
   *
   * 用 `!== undefined` 判"记过没有"而不是判值：开局回合数可能就是 0。
   */
  if (lesson === 4 && incomeSnap === null) {
    incomeSnap = { turn: state.turn, myUnits: unitsOf(state, ME).length };
  }

  reserveLessonSpace(doc);
  // 事件处理器读取当前棋局，避免卡片跨步骤复用时仍操作第一帧。
  latestContext = { state, selectedId, tile };
  if (!card) {
    card = doc.createElement('div');
    card.className = 'tut-card';
    card.setAttribute('role', 'region');
    card.setAttribute('aria-label', '战场提示');
    card.setAttribute('aria-live', 'polite');
    card.innerHTML = `
      <div class="tut-head">
        <span class="tut-step"></span>
        <button class="tut-skip" data-tut="skip" type="button" hidden>跳过教程</button>
      </div>
      <h3 class="tut-title"></h3>
      <p class="tut-body"></p>
      <div class="tut-foot">
        <button class="btn btn-primary" data-tut="next" type="button">继续</button>
        <button class="btn btn-primary" data-tut="ford" type="button" hidden>试试《渡口》</button>
        <button class="btn btn-primary" data-tut="lesson" type="button" hidden></button>
        <button class="btn" data-tut="hint" type="button" hidden aria-pressed="false">提示</button>
        <button class="btn" data-tut="done" type="button" hidden>回到首页</button>
      </div>
    `;
    card.addEventListener('click', (e) => {
      const btn = (e.target as HTMLElement).closest<HTMLElement>('[data-tut]');
      if (!btn) return;
      const act = btn.dataset.tut;
      if (act === 'skip') {
        /*
         * 教学关专属：直接算这一关过了、回路线图（2026-12-05 步 5）。
         * 没有 `onSkip` 的引导（比如以后的剧情卡）不该有这个按钮，
         * 见 `TutorialHooks.onSkip`。
         */
        if (hooks?.onSkip) hooks.onSkip();
        else hooks?.exit();
        return;
      }
      if (act === 'next' && latestContext) {
        const { state, selectedId, tile } = latestContext;
        /*
         * 结算页上的「继续打」＝**收起卡片**，不是退出教程（2026-12-05 修）。
         *
         * 用户报的 bug：点了它之后蓝方就不动了。
         * 因为原来走的是 `hooks.exit()`，而退出会 `clearTimeout(enemyTimer)`，
         * 而这几关的蓝方**没有 AI**、全靠那个定时器替它走棋。
         *
         * 现在改成收起：卡片藏起来、教程在后台接着跑，蓝方照常被推着走。
         */
        if (steps[stepIndex]?.final && !state.winner) {
          tutorialCollapse();
          hooks?.refresh?.();
          return;
        }
        // 其余情况：讲解步（没有 done）才允许手动继续；有 done 的步必须真做到
        stepIndex += 1;
        hintVisible = false; // 同上：提示状态不跨步骤
        snap = snapOf(state);
        if (stepIndex >= steps.length) hooks?.exit();
        else if (hooks?.refresh) hooks.refresh();
        else paint(state, selectedId, tile);
        return;
      }
      if (act === 'ford') {
        if (latestContext?.state.winner === ME) hooks?.onFirstBattle?.();
        return;
      }
      if (act === 'lesson') {
        const targetLesson = parseTutorialLesson(btn.dataset.lesson);
        if (targetLesson) hooks?.startLesson?.(targetLesson);
      }
      if (act === 'lessons') hooks?.exit(true);
      if (act === 'hint') {
        hintVisible = !hintVisible;
        hooks?.refresh?.();
      }
      if (act === 'done') {
        if (hooks?.onDone) hooks.onDone();
        else hooks?.exit();
      }
    });
    /*
     * 卡片可以拖到旁边（2026-12-05 步 8）：它浮在棋盘底部中间，
     * 正好压住靠下那几排格子。位置记在本机，四关共用一个键——
     * 它本来就是"同一块地方的东西"，拖过一次就不用再拖。
     */
    const main = doc.getElementById('board-wrap')?.parentElement;
    (main ?? doc.body).appendChild(card);
    // 大屏保留拖动。手机横竖屏共用布局，忽略桌面记录的绝对坐标。
    if (!main || (doc.defaultView?.innerWidth ?? 0) > 920) {
      dragHandle = makeDraggable(card, 'warchess:tut-card-pos:v1', { dragFrom: '.tut-head' });
      dragHandle.apply();
    }
  }

  /*
   * 棋盘上的圈**不在这里画**。
   *
   * 棋盘是每帧重建的、首帧还在 rAF 里，往 DOM 上贴的 class 随时会被冲掉或贴到
   * 还没建出来的节点上——第一版就是这样：城市红框一直不出现。现在圈和红框都走
   * `renderBoard` 的渲染参数（`tutorialTiles` / `tutorialCityId`），见 main.ts。
   * 这里只留"面板按钮"的高亮，它不在棋盘里，重建节奏不一样。
   */
  for (const el of marked) el.classList.remove('tut-ring');
  marked = [];
  const selEl = step.markSel ? doc.querySelector<HTMLElement>(step.markSel) : null;
  if (selEl) { selEl.classList.add('tut-ring'); marked.push(selEl); }

  const failed = state.winner === 'B';
  const no = lessonNo();
  /*
   * 卡片抬头那一行。
   *
   * 课号（1~5）→ 「新手教程 · 第 N 关」；第一课特殊，显示「第 x / y 步」。
   * 剧情卡没有课号 → 留空：它不该顶着"第几关"的帽子，
   * 标题（`.tut-title`）已经说清这是什么了。
   */
  card.querySelector('.tut-step')!.textContent = no === undefined
    ? ''
    : no === 1
      ? `第 ${stepIndex + 1} / ${steps.length} 步`
      : `新手教程 · 第 ${no} 关`;
  const stepTitle = typeof step.title === 'function'
    ? step.title({ state, selectedId, tile }) : step.title;
  card.querySelector('.tut-title')!.textContent = failed && no !== undefined && no !== 1
    ? FAIL_TITLES[no as TutorialLesson] ?? '失败了' : stepTitle;
  let body = step.body({ state, selectedId, tile });
  if (lesson === 1 && (doc.defaultView?.innerWidth ?? 1024) <= 920) {
    if (step.key === 'upgrade') body = '点己方城市，点「展开详情」，再点「升级到铁器时代」。';
    if (step.key === 'recruit') body = '在城市详情里向上滑动，找到「生产」，点「民兵」。';
    if (step.key === 'siege' && foeCity(state)?.ruined && doc.querySelector('[data-act="rebuild-city"]'))
      body = '选中废墟里的驻军，点「展开详情」，再点「重建」。';
  }
  card.querySelector('.tut-body')!.textContent = override ?? body;
  const next = card.querySelector<HTMLButtonElement>('[data-tut="next"]')!;
  const done = card.querySelector<HTMLButtonElement>('[data-tut="done"]')!;
  const isLast = step.final === true;
  const nextLesson = failed || no === undefined ? undefined : parseTutorialLesson(String(no + 1));
  const lessonButton = card.querySelector<HTMLButtonElement>('[data-tut="lesson"]')!;
  /*
   * 和「回路线图」同一条规矩：**通关之后才给**（2026-12-05）。
   *
   * 原来只判 `!isLast`。可最后一页也可能是"还没结束"，那时候给一个
   * 「下一关」，等于让玩家跳过一关没打完的课——而他的进度会被记成"过了"。
   * 输了才给「重试本关」，这也是同一个 `lesson` 按钮通过 `failed` 换字。
   */
  lessonButton.hidden = !isLast || !hooks?.startLesson || (!failed && state.winner !== ME);
  lessonButton.dataset.lesson = String(nextLesson ?? lesson);
  const ford = card.querySelector<HTMLButtonElement>('[data-tut="ford"]')!;
  ford.hidden = !isLast || !hooks?.onFirstBattle || state.winner !== ME;
  lessonButton.classList.toggle('btn-primary', ford.hidden);
  lessonButton.textContent = !ford.hidden ? '继续上课' : nextLesson
    ? `下一课 · ${TUTORIAL_LESSONS[nextLesson].name}`
    : failed ? '重试本关' : '再玩一次';
  /*
   * 「提示」按钮只在**这一步真有提示**时出现（2026-12-05 用户报的）。
   *
   * 以前的条件是"不是第一课、不是最后一步、轮到我动"——可大部分步骤的正文
   * 压根没有提示那句话，于是按钮在、点了一点反应都没有（看起来像坏了）。
   * 现在判据是 `step.hint`：写在步骤上，有才有。
   *
   * 后面三条仍然要留：
   *   · 最后一页没有"下一步"可提示；
   *   · 不是自己回合时不给提示（提示里常说"现在就打"，对面回合点了会误导）；
   *   · 已经输了（`failed`）时也给不出有意义的提示。
   */
  const hint = card.querySelector<HTMLButtonElement>('[data-tut="hint"]')!;
  hint.hidden = !step.hint || isLast || failed || state.current !== ME;
  hint.setAttribute('aria-pressed', String(hintVisible));
  hint.textContent = hintVisible ? '收起提示' : '提示';
  /*
   * 「继续」在结算页上的特殊处理（2026-12-05 用户报的死锁）。
   *
   * 用户："卡住不让移动和攻击，什么都干不了，只能点结束回合，
   *       上面弹出一个需要点「继续」，问题是我也没有继续的按钮。"
   *
   * 结算页原来既锁操作（`tutorialBlocking` 判 `!step.done`）、又没有「继续」
   * （`next.hidden` 里带 `isLast`）——两头堵死。
   *
   * 现在 `tutorialBlocking` 已经把结算页放开了，这一步再把「继续」还给它：
   * 只要这一关还没赢，就显示「继续打」，点了摘掉卡片让人自由下完这一局。
   * 赢了就走「回路线图」，输了走「重试本关」，各归各的。
   */
  if (isLast && !failed && state.winner !== ME) {
    next.hidden = false;
    next.textContent = '继续打';
  } else {
    next.hidden = Boolean(step.done) || isLast;
    next.textContent = '继续';
  }
  /*
   * 「回路线图 / 回到首页」这颗**只在真的通关之后才亮**（2026-12-05 用户报的）。
   *
   * 用户："不要把回路线图这种东西亮出来，新手什么按钮都可能按，
   *       按到回路线图就要重新打了。"
   *
   * 原来判的是 `!isLast`——只要翻到最后一页就给。可最后一页也可能是
   * "这一关还没结束"（见 `BUILD_STEPS` 的 `done`），那时候点它就是把
   * 一个没打完的局丢掉。**通关才是出口的条件，不是"翻到最后一页"。**
   *
   * `failed` 时也不给：输了应该看到的按钮是「重试本关」（那个由 `lesson` 那颗负责）。
   */
  done.hidden = !isLast || failed || state.winner !== ME;
  /*
   * 最后一步的按钮文字跟着 hooks 走（见 `TutorialHooks.doneLabel`）。
   * 每帧都写一次而不是只在创建时写：这一局可能中途换了"从哪进来"的身份
   * （比如玩家在引导里点「选关」换了一关），只写一次会留着上一套的字。
   */
  done.textContent = hooks?.doneLabel ?? '回到首页';
  /*
   * 「跳过教程」只在给了 `onSkip` 时出现（2026-12-05 步 5）。
   *
   * 以前这个按钮写死在卡片的 HTML 里、**从不隐藏**，于是每个教学关的每一步
   * 右上角都挂着一个"跳过教程"。现在它只属于教学关；剧情卡和其它引导没有这个口子。
   */
  card.querySelector<HTMLButtonElement>('[data-tut="skip"]')!.hidden = !hooks?.onSkip || state.winner === ME;
  /*
   * 「选关」也是老教程弹窗时代的遗留：它靠 `startLesson` 重开一关，
   * 而现在路线图才是选关的地方。没有 `startLesson` 就不该出现。
   */
  /*
   * 「选关」这颗按钮删掉了（2026-12-05 用户报的："不要把回路线图这种东西亮出来，
   * 新手什么按钮都可能按，按到回路线图就要重新打了"）。
   *
   * 它是老教程弹窗时代的遗留：那时候关了卡片就没法再选关，所以留个入口。
   * 现在路线图才是选关的地方，而**新手在关卡里按一下就会丢掉当前这一局的进度**。
   * 教程的每一步都该是"往前走"，不该有"退出去"的入口。
   *
   * `act === 'lessons'` 那段点击处理留着没删：老版本卡片/回放里可能还带着这个属性，
   * 删了会让偶发的旧 DOM 报"点了没反应"。反正按钮已经不画了，点不到。
   */
}
