// src/core/skill-hooks.ts
import type { BoardId, BoardUnit, Element, GameState, PlayerId, Unit, UnitTypeDef, SkillDef } from './types.ts';
import type { AbilityApi } from './ability-hooks.ts';
import type { ResourceCost } from './resources.ts';
/*
 * 2026-12-04：五个注册表收成了一份声明（见 `skill-decl.ts`）。
 *
 * 这个文件里的五个 `registerSkillXxx` **还在**，但实现改成"往声明表里写一项"。
 * 这样做是为了让已经写好的几十个包**一行都不用改**就能先跑起来，
 * 然后一批批把调用点换成 `registerSkill({ id, effect, ai, preview, targets, ready })`。
 * 新代码请直接用 `registerSkill`。
 */
import {
  attachSkill,
  effectHandlerOf,
  registerEffect,
  registerSkill,
  skillDeclOf,
} from './skill-decl.ts';

export interface SkillApi extends AbilityApi {
  applyElementMul(
    damage: number,
    element: Element | undefined,
    weak?: Partial<Record<Element, number>>,
    resist?: Partial<Record<Element, number>>,
  ): number;
  freeSpotWithin(s: GameState, u: Unit, type: string, radius: number): { x: number; y: number } | null;
  magicDamageOf(s: GameState, attacker: Unit, defender: Unit): number;
  /** 创建单位并分配编号，交给技能决定何时入场。 */
  makeUnit(s: GameState, owner: PlayerId, type: string, x: number, y: number, board?: BoardId): Unit;
  recruitCost(s: GameState, owner: PlayerId, def: UnitTypeDef): number;
  recruitResCost(s: GameState, owner: PlayerId, def: UnitTypeDef): ResourceCost;
  sweepDead(s: GameState): void;
  /**
   * **溅射结算**：给一个爆心矩形，返回所有该挨溅射的敌人和各自伤害。
   *
   * 为什么由规则层给：溅射的几何（覆盖哪几格、2×2 单位算不算中弹）和
   * 伤害折算（护甲、免疫、阵列）是**一套**东西，扩展自己再写一遍迟早
   * 出现"红格盖住了他、血没掉"。跨图打击传 `onBoard`，别自己铺格子。
   */
  splashVictims(s: GameState, c: {
    attacker: Unit;
    rect: { x: number; y: number; n: number };
    hit: { x: number; y: number };
    /** 在哪张图上铺；缺省 = 攻击者所在那张 */
    onBoard?: BoardId;
    /** 覆盖半径；缺省读兵种的 `splash` */
    radius?: number;
    excludeIds?: string[];
  }): Array<{ unit: Unit; dmg: number }>;
  /**
   * **一次打击的伤害**（攻 − 护甲 − 地形那一套，含扩展修正）。
   *
   * 打兵、打城都走它——"不要给伤害计算搞出太多路径"（2026-12-02 用户原话）。
   * `target` 传城的时候，护甲取城自己的，和攻城完全同一条算式。
   */
  strikeDamage(s: GameState, attacker: Unit, target: BoardUnit, splash?: boolean): number;
}

export interface SkillCtx {
  state: GameState;
  /**
   * 施法者在哪张图（2026-12-02：原来是 `view: GameState`，已删）。
   *
   * 查格子一律 `api.tileAt(c.board, x, y)`；
   * `api.tileAt(c.state, ...)` 在地球上恰好对，在月面上选点会选到"地球上同一坐标"，
   * 而且不报错——所以那一套写法连同 `state` 一起从"查格子"这个用途里拿掉了。
   * 改状态（生成、扣血、写战报）仍然用 `state`。
   */
  board: BoardId;
  /**
   * **选点落在哪张图**（2026-12-03）。
   *
   * 和 `board` 的区别：`board` 是**施法者**在哪张图，这个是**玩家点的格子**
   * 在哪张图。跨图技能（遥感看脚下星球、轨道炮击对面板、轨道空降落到地面）
   * 这两张图不是一个，以前每个这样的技能都得自己算一遍"落点在哪张图"——
   * 忘了算就会静默地在错误的图上找人，**不报错，就是找不到**。
   *
   * **缺省 = 施法者那张**（不传就是不跨图）。老存档、老回放没有这个字段，
   * 行为逐位不变。要"落点那张图的格子"一律用它：
   *
   * ```ts
   * const b = c.targetBoard ?? c.board;
   * ```
   */
  targetBoard?: BoardId;
  self: Unit;
  skill: any; // 这里建议换成 import type { SkillDef } from './types.ts' 如果 types.ts 定义了的话
  /** 提供给技能引擎工具（比如算伤害、算溅射） */
  api: SkillApi;
  /** 如果 UI 传了目标坐标 */
  target?: { x: number; y: number };
  /** 玩家在界面上填的那个值（`SkillDef.input` 声明要填时才可能有） */
  input?: string;
  result: {
    ok: boolean;
    reason?: string;
    log?: string;
  };
}

export type SkillHandler = (c: SkillCtx) => void;

/**
 * 技能效果表。**只为兼容旧调用点保留**（测试和几个工具还在直接查它）。
 *
 * 新代码用 `effectHandlerOf(effect)`。这张对象是**按需生成的只读快照**——
 * 直接改它不会生效，也不会报错，所以别改。
 */
export const SKILL_EFFECTS: Record<string, SkillHandler> = new Proxy(
  {} as Record<string, SkillHandler>,
  {
    get: (_t, prop: string) => effectHandlerOf(prop),
    has: (_t, prop: string) => effectHandlerOf(prop) !== undefined,
    ownKeys: () => [],
    getOwnPropertyDescriptor: () => undefined,
  },
);

/**
 * 登记一个技能效果（老的写法）。
 *
 * `id` 在这里**同时是效果名和技能 id**——这覆盖了绝大多数情况。
 * "一条法术借用别人的结算"那种（id 和效果名不同）请用 `registerSkill`。
 */
export function registerSkillEffect(id: string, handler: SkillHandler): void {
  registerEffect(id, handler);
  // 技能声明可能已经由别处建好了空壳（比如先登记了 ai），这里补上 effect 那半
  const decl = skillDeclOf(id);
  if (decl) {
    if (decl.impl !== undefined) throw new Error(`技能「${id}」的结算已经登记过了`);
    (decl as { impl?: string }).impl = id;
  } else {
    registerSkill({ id, impl: id });
  }
}

/** 技能就绪检查的注册表 */
/** 就绪检查表。只为兼容旧调用点保留；新代码读 `skillDeclOf(id)?.ready`。 */
export const SKILL_READY_CHECKS: Record<string, (s: GameState, u: Unit, api?: AbilityApi) => boolean | string> = new Proxy(
  {} as Record<string, (s: GameState, u: Unit, api?: AbilityApi) => boolean | string>,
  {
    get: (_t, prop: string) => skillDeclOf(prop)?.ready,
    has: (_t, prop: string) => skillDeclOf(prop)?.ready !== undefined,
    ownKeys: () => [],
    getOwnPropertyDescriptor: () => undefined,
  },
);
export function registerSkillReadyCheck(id: string, check: (s: GameState, u: Unit, api?: AbilityApi) => boolean | string): void {
  attachSkill(id, 'ready', check);
}

/* ══════════════════════════════════════════════════════════════════
 * 「这个技能什么时候值得放」——技能自带的 AI 提示
 *
 * 为什么需要：以前 AI 判断"技能该不该放"是一串写死在 `ai.ts` 里的
 * `case '效果名'`。那意味着**引擎认识具体内容**——每加一个英雄技能就得回
 * 核心改一处；更糟的是扩展的技能（比如修真的法术）AI 根本不认识，
 * 配上去等于没配。
 *
 * 现在换过来：技能效果在哪个包里，就由那个包顺手声明一句"什么条件下该放、
 * 值多少分"。核心只负责问，然后照常比较分数。
 *
 * ── 和 `Expansion.unitAi` 的分工（别搞混） ────────────────────────
 *
 *   · `unitAi`：管**一整个兵这一回合的行为**，能给走位、能提别的动作、
 *     能标"必须做"。要兵种写 `aiAutonomy > 0` 才生效。
 *   · 这里：只管**单个技能放不放**，只能给分数（和可选落点）。
 *     对所有会技能的兵生效，不需要开自主分。
 *
 * 一句话：unitAi 管剧本，这里管常识。普通英雄该走常识这条路——
 * 给它们开自主分等于让每个兵各打各的，协同就散了。
 * ══════════════════════════════════════════════════════════════════ */

export interface SkillAiCtx {
  /**
   * 施法者视角的**雾图**（`playerView` 的结果）。
   *
   * 和全局 AI 看到的完全一样多，不是真局。能看全图的话，
   * 技能就会去打玩家看不见的兵——一眼看出来在作弊，回放也对不上。
   */
  state: GameState;
  unit: Unit;
  def: UnitTypeDef;
  skill: SkillDef;
  /** 查询用的小工具（距离、站位、生命上限……）。**只查不改** */
  api: AbilityApi;
  /**
   * 核心已经筛好的"能打的敌人"：敌人席位里、还活着、且是战斗单位。
   *
   * 由核心给而不是让包自己筛，是为了**两处口径一致**：以前写死的那些 case
   * 用的就是这一份名单，包自己再筛一遍很容易差一点（漏掉"己方同盟"这类）。
   */
  foes: Unit[];
  /** 自己的血量比例（0~1），省得每个技能都算一遍 */
  hpRatio: number;
  /** 自己这边能看到的单位（含自己） */
  allies: Unit[];
}

/**
 * 提示的返回值。三种：
 *   · `null`（或 `false`）＝ 现在不值得放，跳过这个技能；
 *   · `数字` ＝ 值这么多分，落点交给规则层自动挑；
 *   · `{ score, x, y }` ＝ 值这么多分，**并且指定落点**（要选点的技能才用得上）。
 */
export type SkillAiHintResult = number | { score: number; x?: number; y?: number } | null;

export type SkillAiHint = (c: SkillAiCtx) => SkillAiHintResult;

/** AI 提示表。只为兼容旧调用点保留；新代码读 `skillDeclOf(id)?.ai`。 */
export const SKILL_AI_HINTS: Record<string, SkillAiHint> = new Proxy(
  {} as Record<string, SkillAiHint>,
  {
    get: (_t, prop: string) => skillDeclOf(prop)?.ai,
    has: (_t, prop: string) => skillDeclOf(prop)?.ai !== undefined,
    ownKeys: () => [],
    getOwnPropertyDescriptor: () => undefined,
  },
);

/**
 * 注册一个技能的 AI 提示。key 是**效果 id**（`skill.effect`），不是技能 id。
 *
 * 重复注册直接抛错：和技能效果、单兵行为表同一条纪律——不许"开了某个包，
 * 同一个技能换了个脑子"，那种问题玩家永远查不清。
 */
export function registerSkillAi(effect: string, hint: SkillAiHint): void {
  /*
   * 老的 key 是**效果名**，新的身份是**技能 id**。现有的几个调用点里两者同名
   * （`soul-devour` / `dragon-egg`），所以直接按 id 登记。
   *
   * 将来真有"一条法术借别人的结算又要单独给它写 AI"的情况，
   * 应当用 `registerSkill({ id, effect, ai })` —— 那种情形下 key 本来就该是 id。
   */
  attachSkill(effect, 'ai', hint);
}

export interface SkillPreviewCtx {
  state: GameState;
  /** 施法者在哪张图（2026-12-02：原来是 `view: GameState`，已删，见 `SkillCtx.board`） */
  board: BoardId;
  self: Unit;
  /** 玩家瞄准的落点或方向格 */
  target: { x: number; y: number };
}

/** 返回这个技能打向 target 时，会波及的所有格子索引 (y * w + x) */
export type SkillPreviewer = (c: SkillPreviewCtx) => number[];

/** 预览器表。只为兼容旧调用点保留；新代码读 `skillDeclOf(id)?.preview`。 */
export const SKILL_PREVIEWERS: Record<string, SkillPreviewer> = new Proxy(
  {} as Record<string, SkillPreviewer>,
  {
    get: (_t, prop: string) => skillDeclOf(prop)?.preview,
    has: (_t, prop: string) => skillDeclOf(prop)?.preview !== undefined,
    ownKeys: () => [],
    getOwnPropertyDescriptor: () => undefined,
  },
);

export function registerSkillPreview(id: string, previewer: SkillPreviewer): void {
  attachSkill(id, 'preview', previewer);
}

/**
 * "选点类技能"（`targeting: 'point'`）里，玩家**能点**的格子。
 *
 * key 是**效果 id**（`skill.effect`），不是技能 id：同一个效果可能挂在好几个
 * 单位身上，界面不该认得具体是谁的技能。
 *
 * 为什么由规则层提供而不是界面自己算：
 * 高亮的格子必须和"点下去会不会被判失败"是同一套判断，否则就会出现
 * 最常见的那个 bug——"高亮成能点，点下去回一句'这里不行'"。
 *
 * 返回空数组 = 现在没有任何合法落点（界面照常进瞄准模式，点哪都会失败，
 * 但至少不会高亮出一片假的可选格）。
 */
export type SkillTargetCells = (c: {
  state: GameState;
  /** 施法者在哪张图（2026-12-02：原来是 `view: GameState`，已删，见 `SkillCtx.board`） */
  board: BoardId;
  self: Unit;
  skill: any;
}, api: Pick<AbilityApi, 'canStandAt'>) =>
  | Array<{ x: number; y: number }>
  | {
      /**
       * 选点在哪张图。缺省 = 施法者所在的那张。
       *
       * 遥感模块是第一个用它的：站在轨道上，要选的是**脚下那颗星球表面**的格子。
       * 界面拿到这个字段会先把图切过去，再进瞄准模式——不这么做的话，
       * 玩家点的是地球表面，而 `aimTiles` 算的是空间站，一个都对不上。
       */
      board?: BoardId;
      cells: Array<{ x: number; y: number }>;
    };

/** 可选格表。只为兼容旧调用点保留；新代码读 `skillDeclOf(id)?.targets`。 */
export const SKILL_TARGET_CELLS: Record<string, SkillTargetCells> = new Proxy(
  {} as Record<string, SkillTargetCells>,
  {
    get: (_t, prop: string) => skillDeclOf(prop)?.targets,
    has: (_t, prop: string) => skillDeclOf(prop)?.targets !== undefined,
    ownKeys: () => [],
    getOwnPropertyDescriptor: () => undefined,
  },
);

export function registerSkillTargetCells(effect: string, fn: SkillTargetCells): void {
  attachSkill(effect, 'targets', fn);
}