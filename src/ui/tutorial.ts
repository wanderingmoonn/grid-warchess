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
import { earthW, earthH } from '../core/query.ts';
import { incomeOf, reachableTiles, unitsOf } from '../core/rules.ts';
import { CROSSING_BRIDGE, CROSSING_HILL, nextCrossingEnemyAction } from '../core/tutorial-crossing.ts';
import { SUPPLY_FIELD, nextSupplyEnemyAction } from '../core/tutorial-supply.ts';
import { COUNTER_GUARD, nextCounterEnemyAction } from '../core/tutorial-counter.ts';
import type { Action, GameState } from '../core/types.ts';
import { parseTutorialLesson, TUTORIAL_LESSONS, type TutorialLesson } from './tutorial-lessons.ts';

export interface TutorialHooks {
  /** 走 main 自己的应用路径（存档、渲染、联机同步都由它管） */
  apply: (a: Action) => void;
  /** 退出教程：main 负责把玩家原来那局还回去 */
  exit: (selectLesson?: boolean) => void;
  startLesson?: (lesson: TutorialLesson) => void;
  refresh?: () => void;
}

interface Ctx {
  state: GameState;
  selectedId: string | null;
  /** 玩家点过的空格（看地形用）。点兵/点城不会留这个。 */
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
  /** 上一步结束时点过的那格（看地形那步要"点一格**新的**"） */
  tileX: number;
  tileY: number;
}

interface Step {
  key: string;
  title: string;
  body: (c: Ctx) => string;
  /** 返回 true = 这一步做到了。没有 done 的是纯讲解，等玩家点「继续」 */
  done?: (c: Ctx, s: Snap) => boolean;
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
}

const ME = 'A';
/** 第一关玩家手里的兵种。原来靠写死的单位 id（`tut-mine`）认人，
 *  但第一关改成 `LevelDef` 之后 id 由建局器生成（`u0`…），所以改成按"我的兵种"取。 */
const MY_TYPE = 'militia';

const myUnit = (s: GameState) =>
  s.units.find((u) => u.owner === ME && u.type === MY_TYPE) ?? s.units.find((u) => u.owner === ME) ?? null;
const bait = (s: GameState) => s.units.find((u) => u.owner === 'B') ?? null;
const foeCity = (s: GameState) => s.cities.find((c) => (c.formerOwner ?? c.owner) === 'B') ?? null;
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

/** 这一步允不允许落在这个格子上（只在「走过去」那一步设限） */
export function tutorialAllowsMove(state: GameState, x: number, y: number): boolean {
  if (!active) return true;
  const step = steps[stepIndex];
  if (!step || step.key !== 'move') return true;
  return allowedDestinations(state).some((p) => p.x === x && p.y === y);
}

function snapOf(s: GameState, tile: { x: number; y: number } | null = null): Snap {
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
    tileX: tile?.x ?? -1,
    tileY: tile?.y ?? -1,
  };
}

const BASICS_STEPS: Step[] = [
  {
    key: 'goal',
    title: '赢的条件只有一个',
    body: () => '这盘棋的胜利条件是把对面的城打下来。\n红框圈住的那座城就是目标。',
    markCity: true,
  },
  {
    key: 'select',
    title: '第一步：选中你的兵',
    body: () => '点亮着的那一格——那是你唯一的兵。\n选中之后，它能走到的格子会亮起来。',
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
    title: '第二步：走过去',
    body: () => '点亮起来的格子，兵就走过去了。（这一课只让它走到那个农民旁边，别的格子先不给点）\n每个兵每回合只能走一次、打一次；走完它会自动取消选中，想做下一件事要重新点它。',
    mark: (c) => allowedDestinations(c.state),
    done: (c) => {
      const u = myUnit(c.state);
      const b = bait(c.state);
      if (!u || !b) return false;
      return Math.abs(u.x - b.x) + Math.abs(u.y - b.y) === 1;
    },
  },
  {
    key: 'terrain',
    title: '第三步：看一眼地形',
    body: () => '点一下棋盘上的空地（不是兵、也不是城）——界面会告诉你这是什么地形、走一格要多少代价。\n开打之前先看地，比打完了找原因便宜。',
    done: (c, s) => c.tile !== null && (c.tile.x !== s.tileX || c.tile.y !== s.tileY),
  },
  {
    key: 'attack',
    title: '第四步：攻击',
    body: () => '选中兵，再点旁边的农民。按提示完成攻击，看看它的血条掉了多少。',
    mark: (c) => {
      const b = bait(c.state);
      return b ? [{ x: b.x, y: b.y }] : [];
    },
    done: (c, s) => (bait(c.state)?.hp ?? 0) < s.baitHp,
  },
  {
    key: 'endturn',
    title: '第五步：结束回合',
    body: () => '兵打完了，这一回合就没什么可做的了——按「结束回合」。\n对面也会走一回合，所以每做一个动作都要想想：他下一步会不会打过来。',
    markSel: '[data-act="end-turn"]',
    done: (c) => c.state.current !== ME || c.state.turn > 1,
  },
  {
    key: 'upgrade',
    title: '第六步：升级城市',
    body: () => '点一下你自己那座城（琥珀色框住的那座），面板里会出现「升级城市」。\n升级之后城墙更厚、能造的兵也更新一代——钱主要就花在这种地方。',
    markOwnCity: true,
    markSel: '[data-act="upgrade"]',
    done: (c, s) => (ownCity(c.state)?.era ?? 0) > s.cityEra,
  },
  {
    key: 'recruit',
    title: '第七步：造兵',
    body: () => '再点一次你自己的城，面板里就是能造的兵种，挑一个便宜的（民兵就够）。\n兵会站在城边的空格上；每个兵每回合仍然只能走一次、打一次。',
    markOwnCity: true,
    done: (c, s) => unitsOf(c.state, ME).length > s.myUnits,
  },
  {
    key: 'siege',
    title: '最后一步：把城打下来',
    body: (c) => {
      const f = foeCity(c.state);
      if (f?.ruined) return '让地面部队走进废墟，选中这支部队，再点击「重建」。';
      return '让部队走到城墙边上。选中部队，再点城墙发起攻击。';
    },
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
    title: '赢了',
    body: () => '你接管了敌城。下一关练两支兵怎么配合。',
  },
];

const CROSSING_STEPS: Step[] = [
  {
    key: 'crossing',
    title: '守住渡口',
    body: () => hintVisible
      ? '民兵守桥，弓手上丘陵。从丘陵射向对岸谷地时，射程从 3 格变成 4 格。'
      : '击退两名民兵，保住弓手。敌人会从桥上压过来，想想两支兵各站哪。',
    mark: () => hintVisible ? [CROSSING_BRIDGE, CROSSING_HILL] : [],
    done: ({ state }) => state.winner !== null,
  },
  {
    key: 'done',
    title: '守住了渡口',
    body: ({ state }) => state.winner === ME
      ? '你击退了两名敌兵，弓手也保住了。占住过河的路，远程兵就有空间出手。' + checkpointNote(state)
      : '弓手阵亡了。重试时先守住桥口，再找弓手够得到敌人的位置。',
  },
];

const SUPPLY_STEPS: Step[] = [
  {
    key: 'supply',
    title: '守住补给',
    body: ({ state }) => {
      if (state.turn === 1) return hintVisible
        ? '让农民站到亮着的平原上——站对了收入会多一截，新回合开始时到账。'
        : '三个敌人正在压过来，其中一个跑得比你的弓手快。先把阵型摆好：谁顶、谁射。';
      if (hintVisible) return '长枪兵是唯一敢站着挨打的兵：把它放在敌人必经的位置，两个弓手分列两侧。'
        + '弓手被贴上就往后撤一格再射——射程 3 的兵退一步还够得着，敌人却要多走一步。';
      return `回合收入已到账（下回合预计 +${incomeOf(state, ME)} 金）。用这笔钱补人还是升级，自己定；`
        + '但阵型别散——弓手站一起会被一次包掉。';
    },
    mark: ({ state }) => hintVisible && state.turn === 1 ? [SUPPLY_FIELD] : [],
    done: ({ state }) => state.winner !== null,
  },
  {
    key: 'done',
    title: '守住了补给',
    body: ({ state }) => state.winner === ME
      ? '你守住了城。近战顶住、弓手在射程边上交替开火——这一关要练的就是这个。' + checkpointNote(state)
      : '城被打空了。重试时把长枪兵横在敌人来路上，两个弓手不要站成一排。',
  },
];

/**
 * 第四关：别硬拼。
 *
 * 这一关不再分步——它就是个"看一眼、想一下、自己试"的小局面。
 * 判定只有一条：骑士倒下。其余交给结算页的 checkpoint 说。
 */
const COUNTER_STEPS: Step[] = [
  {
    key: 'counter',
    title: '别硬拼',
    body: () => hintVisible
      ? '骑士每挨一下都会还手一半伤害：民兵打它 9 点，自己吃 7 点，四轮之后先倒下的是民兵。'
        + '弩兵站在射程 3 外面打，它够不着。'
      : `对面那个骑士正朝你压过来（它在 ${COUNTER_GUARD.x}, ${COUNTER_GUARD.y}）。`
        + '先别急着让民兵上——先想清楚这一下打下去，谁亏。',
    mark: () => hintVisible ? [COUNTER_GUARD] : [],
    done: ({ state }) => state.winner !== null,
  },
  {
    key: 'done',
    title: '打退了骑士',
    body: ({ state }) => state.winner === ME
      ? '骑士倒下了。你刚才做的事，就是"交换比"：让够不着你的兵去输出。' + checkpointNote(state)
      : '你的兵全倒下了。硬拼换不过它：民兵打它 9 点、自己吃 7 点，四轮之后先倒的是民兵。',
  },
];

/** 每一关"学会了没有"的判据。空数组＝这一关只看胜负 */
interface LessonCheck {
  key: string;
  met: (state: GameState) => boolean;
  /** 没做到时，结算页上说的那句话。要具体到"你哪一步没做" */
  miss: string;
}

const LESSON_CHECKS: Record<TutorialLesson, LessonCheck[]> = {
  1: [],
  2: [
    {
      key: 'archer-from-hill',
      met: () => actionLog.some((a) => a.kind === 'ATTACK' && a.actorType === 'archer' && a.actorOnHill),
      miss: '你的弓手一次都没从丘陵上开火——"站高一点射得更远"就是这一关的全部。',
    },
  ],
  3: [
    {
      key: 'line-holder-alive',
      met: (s) => s.units.some((u) => u.owner === ME && u.type === 'spearman'),
      miss: '长枪兵没活下来。它是替弓手挡刀的那块石头，倒了弓手就直接暴露。',
    },
    {
      key: 'both-archers-fired',
      met: () => new Set(
        actionLog.filter((a) => a.kind === 'ATTACK' && a.actorType === 'archer').map((a) => a.actorId),
      ).size >= 2,
      miss: '两个弓手没有都开过火。拉扯的意思是交替后撤、交替输出，不是让一个从头射到尾。',
    },
  ],
  4: [
    {
      key: 'melee-never-into-knight',
      met: () => !actionLog.some((a) => a.kind === 'ATTACK' && a.targetType === 'hussar' && a.actorType !== 'crossbow'),
      miss: '你让近战单位去打骠骑兵了：它每挨一下都还手一半伤害，那一刀是亏的。',
    },
    {
      key: 'crossbow-unharmed',
      met: (s) => {
        const bow = s.units.find((u) => u.owner === ME && u.type === 'crossbow');
        if (!bow) return false;
        return bow.hp >= (s.unitTypes['crossbow']?.maxHp ?? Number.POSITIVE_INFINITY);
      },
      miss: '弩兵挨打了。它该站在骠骑兵够不着的地方——射程 3 打射程 1，这一关的全部差距就在这里。',
    },
  ],
};

/** 赢了但没做到时，追加在结算文案后面的那段话 */
function checkpointNote(state: GameState): string {
  if (state.winner !== ME) return '';
  const missed = (LESSON_CHECKS[lesson] ?? []).filter((c) => !c.met(state));
  if (!missed.length) return '';
  return '\n\n不过这一局有个地方没练到：\n· ' + missed.map((c) => c.miss).join('\n· ');
}

const LESSON_STEPS = { 1: BASICS_STEPS, 2: CROSSING_STEPS, 3: SUPPLY_STEPS, 4: COUNTER_STEPS };
let steps = BASICS_STEPS;
let lesson: TutorialLesson = 1;
let hintVisible = false;
let active = false;
let stepIndex = 0;
let snap: Snap = {
  baitHp: 0, cityHp: 0, cityRuined: false, myX: -1, myY: -1, turn: 1,
  myUnits: 0, cityEra: 0, tileX: -1, tileY: -1,
};
let hooks: TutorialHooks | null = null;
let card: HTMLElement | null = null;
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
  return active ? lesson : null;
}

export function tutorialStart(h: TutorialHooks, host?: HTMLElement, id: TutorialLesson = 1): void {
  tutorialExit();
  hostDoc = host?.ownerDocument ?? (typeof document === 'undefined' ? null : document);
  hooks = h;
  lesson = id;
  steps = LESSON_STEPS[id];
  active = true;
  stepIndex = 0;
  hintVisible = false;
  actionLog = [];
}

export function tutorialSnapshot(state: GameState, tile: { x: number; y: number } | null = null): void {
  snap = snapOf(state, tile);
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
  const step = steps[stepIndex];
  return Boolean(step) && !step.done;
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

export function tutorialExit(): void {
  active = false;
  clearTimeout(enemyTimer);
  enemyTimer = undefined;
  hooks = null;
  for (const el of marked) el.classList.remove('tut-ring');
  marked = [];
  card?.remove();
  card = null;
}

/** 每一关的敌方行动：没有登记的就是"对面只会按结束回合"（第一关） */
const ENEMY_ACTIONS: Partial<Record<TutorialLesson, (s: GameState) => Action>> = {
  2: nextCrossingEnemyAction,
  3: nextSupplyEnemyAction,
  4: nextCounterEnemyAction,
};

/** 输了的时候卡片标题：说清楚"没守住的是什么"，不要只说"失败" */
const FAIL_TITLES: Partial<Record<TutorialLesson, string>> = {
  2: '弓手阵亡',
  3: '补给城失守',
  4: '全军覆没',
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
    const nextAction = ENEMY_ACTIONS[lesson] ?? null;
    if (enemyTimer === undefined) {
      enemyTimer = setTimeout(() => {
        enemyTimer = undefined;
        if (active && hooks) hooks.apply(nextAction ? nextAction(state) : { type: 'END_TURN' });
      }, nextAction ? 450 : 300);
    }
    paint(state, selectedId, tile, nextAction ? '敌军正在推进。' : '对面在走它的回合……（这一局它不会打你）');
    return false;
  }

  const step = steps[stepIndex];
  if (!step) return false;
  if (step.done && step.done({ state, selectedId, tile }, snap)) {
    stepIndex += 1;
    snap = snapOf(state, tile);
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

  if (!card) {
    card = doc.createElement('div');
    card.className = 'tut-card';
    card.innerHTML = `
      <div class="tut-head">
        <span class="tut-step"></span>
        <button class="tut-skip" data-tut="skip" type="button">跳过教程</button>
      </div>
      <h3 class="tut-title"></h3>
      <p class="tut-body"></p>
      <div class="tut-foot">
        <button class="btn btn-primary" data-tut="next" type="button">继续</button>
        <button class="btn btn-primary" data-tut="lesson" type="button" hidden></button>
        <button class="btn" data-tut="hint" type="button" hidden aria-pressed="false">提示</button>
        <button class="btn" data-tut="lessons" type="button" hidden>选关</button>
        <button class="btn" data-tut="done" type="button" hidden>回到首页</button>
      </div>
    `;
    card.addEventListener('click', (e) => {
      const btn = (e.target as HTMLElement).closest<HTMLElement>('[data-tut]');
      if (!btn) return;
      const act = btn.dataset.tut;
      if (act === 'skip') {
        hooks?.exit();
        return;
      }
      if (act === 'next') {
        // 只有讲解步（没有 done）才允许手动继续；有 done 的步必须真做到
        stepIndex += 1;
        snap = snapOf(state, tile);
        if (stepIndex >= steps.length) hooks?.exit();
        else paint(state, selectedId, tile);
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
      if (act === 'done') hooks?.exit();
    });
    doc.body.appendChild(card);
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
  card.querySelector('.tut-step')!.textContent = lesson === 1
    ? `第 ${stepIndex + 1} / ${steps.length} 步` : `新手教程 · 第 ${lesson} 关`;
  card.querySelector('.tut-title')!.textContent = failed && lesson !== 1
    ? FAIL_TITLES[lesson] ?? '失败了' : step.title;
  card.querySelector('.tut-body')!.textContent = override ?? step.body({ state, selectedId, tile });
  const next = card.querySelector<HTMLButtonElement>('[data-tut="next"]')!;
  const done = card.querySelector<HTMLButtonElement>('[data-tut="done"]')!;
  const isLast = step.key === 'done';
  const nextLesson = failed ? undefined : parseTutorialLesson(String(lesson + 1));
  const lessonButton = card.querySelector<HTMLButtonElement>('[data-tut="lesson"]')!;
  lessonButton.hidden = !isLast || !hooks?.startLesson;
  lessonButton.dataset.lesson = String(nextLesson ?? lesson);
  lessonButton.textContent = nextLesson ? `下一关 · ${TUTORIAL_LESSONS[nextLesson].name}` : failed ? '重试本关' : '再玩一次';
  card.querySelector<HTMLButtonElement>('[data-tut="lessons"]')!.hidden = !isLast || !hooks?.startLesson;
  const hint = card.querySelector<HTMLButtonElement>('[data-tut="hint"]')!;
  hint.hidden = lesson === 1 || isLast || state.current !== ME;
  hint.setAttribute('aria-pressed', String(hintVisible));
  hint.textContent = hintVisible ? '收起提示' : '提示';
  next.hidden = Boolean(step.done) || isLast;
  done.hidden = !isLast;
}
