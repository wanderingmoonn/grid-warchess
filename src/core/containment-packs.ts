/**
 * 「收容」扩展包（2026-12-16 立项；第一只收容物「雕像」2026-12-16）。
 *
 * ── 这个包要做什么 ─────────────────────────────────────────────────
 *
 * 一系列**可怕的收容物**：只能在关卡模式里遇到（单位不能造、不进产线、
 * 不进选卡池、AI 不采购）。每关怎么收容不一样，收容物的行为用**单兵 AI**
 * （`aiAutonomy` + `aiProfile` + `Expansion.unitAi`）——和「黑暗动乱」同一个思路。
 *
 * 收容物「打不死」的原因因兵而异：要么后果很严重，要么锁血（还没做）。
 *
 * ── 这一版做到哪 ─────────────────────────────────────────────────
 *
 * **第一只收容物「雕像」**：
 *   · 数值：血 100 / 甲 100 / 攻 150 / 移 8 / 射 1 / 视 9 / 攻击 1 次；
 *   · 能力「凝视」（id `statue-gaze`）：不在任何非城市/非雕像的**视野**里时，
 *     移动力归 0（被人盯着就不能动）；
 *   · 单兵 AI：朝**自己视野内最近的目标**移动并攻击，**不攻击城市**。
 *
 * 还没做：打不死（锁血/后果）、收容目标、规则书 `manualNotes`。
 */

import type { Action, GameState, PlayerId, Unit, UnitTypeDef } from './types.ts';
import type { Expansion, TurnStartCtx, UnitAiCtx, UnitAiProfile, UnitAiResult } from './expansions.ts';
import type { MarkKindDef } from './marks.ts';
import { addMark, marksOf, removeMark } from './marks.ts';
import type { AbilityDef } from './abilities.ts';
import { registerStatus, type StatusDef } from './statuses.ts';
import { boardIdOf, boardOf } from './board.ts';
import { distBetweenUnits, sameTeam } from './query.ts';
import { terrainBlocksSight } from './sight.ts';

/**
 * 扩展包的 id。
 *
 * 关卡用 `expansions: { require: ['containment'] }` 引用它。
 * 存档里也记这个 id——**改了它等于把老存档的「收容」对局改成别的包**，别动。
 */
export const CONTAINMENT_ID = 'containment';

/**
 * 骨架期的占位状态（**不是给玩家玩的**）。
 *
 * 它只是让这个包在"空包骨架"阶段也有一个可挂的东西：
 * 以后真做收容进度 / 压制，状态就照这里的方式注册。
 *
 * ⚠️ 等第一只收容物做出来，**这条占位可以删掉**（换成真的状态）。
 * 现在「雕像」已经做出来了，占位仍在（后面的收容状态会用到）。
 */
export const CONTAINMENT_PLACEHOLDER_STATUS = 'containment-placeholder';

const PLACEHOLDER_STATUS: StatusDef = {
  id: CONTAINMENT_PLACEHOLDER_STATUS,
  name: '收容（占位）',
  summary: '骨架期的占位状态：目前没有任何效果。',
  polarity: 'neutral',
  tier: 0,
  from: CONTAINMENT_ID,
};
registerStatus(PLACEHOLDER_STATUS);

/* ══════════════════════════════════════════════════════════════════
 * 一、第一只收容物：雕像
 * ══════════════════════════════════════════════════════════════════ */

/** 雕像的兵种 id */
export const STATUE = 'statue';

/**
 * 「被注视停住」（id `statue-gaze`）的能力 id。
 *
 * 效果：雕像**被别人的视野罩住**时，移动力归 0 —— 有人盯着它就不能动。
 * 「别人的视野」= 敌方（非同一阵营）、**非城市、非雕像**单位的视野里看得到它。
 * 「看得到」按引擎的真视野算：距离 ≤ 该单位的视野（`visionOf`），**且**视线没被
 * 地形/挡视线的单位挡住（第 2~3 步做的遮挡；被注视者的「超感知」则无视遮挡）。
 *
 * 实现：`ExpansionHooks.modifyMove` 里把雕像的移动力改成 0（真走不动，
 * `searchMovement` 预算 0 直接空集）；单兵 AI 也走同一个 `statueIsWatched`。
 */
export const STATUE_GAZE = 'statue-gaze';

/** 「超感知」的兵种能力 id：这个单位的视野不被遮挡（地形/挡视线单位都挡不住它）。 */
export const SUPER_SENSE = 'super-sense';

/**
 * 雕像是否「被注视」：有没有一个**敌方**的、非城市 / 非雕像的单位，
 * 视野罩得住它（`visionOf(o)` ≥ 距离），并且视线没被挡住。
 *
 * 口径（作者 2026-12-16 定了两次，第二次为准）：
 *   · 是**别人的视野罩住它**，不是它自己看不看得见别人；
 *   · 「非城市」：城市 / 建筑单位不算盯它的眼睛；
 *   · 「非雕像」：雕像之间不互相盯；
 *   · 只看**敌方**（`!sameTeam`）：自己人盯着不算；
 *   · 视野的「罩得住」= 距离 ≤ 那个单位的视野（`visionOf`）；
 *   · 视线遮挡：那个单位到雕像的视线被地形/挡视线单位挡住 → 它看不见雕像、
 *     就不算被注视（除非那个单位有「超感知」——那它无视遮挡）。
 */
export function statueIsWatched(s: GameState, unit: Unit): boolean {
  const myBoard = boardIdOf(unit);
  for (const o of s.units) {
    if (o.hp <= 0) continue;
    if (o.id === unit.id) continue;
    if (sameTeam(s, o.owner, unit.owner)) continue;
    if (boardIdOf(o) !== myBoard) continue;
    if (o.type === STATUE) continue; // 同类不算
    const def = s.unitTypes[o.type];
    if (!def) continue;
    if (def.category === 'building') continue; // 城市/建筑不算
    const range = def.vision ?? 0;
    if (range <= 0) continue;
    if (distBetweenUnits(s, o, unit) > range) continue;
    // 视线被挡就看不见（除非观察者有「超感知」）
    if (!hasSuperSense(s, o) && terrainBlocksSight(s, myBoard, o.x, o.y, unit.x, unit.y)) continue;
    return true;
  }
  return false;
}

/** 这个单位有没有「超感知」：视野不被遮挡（不看地形高度、不看挡视线的单位） */
function hasSuperSense(s: GameState, u: Unit): boolean {
  const def = s.unitTypes[u.type];
  return !!def && (def.abilities ?? []).includes(SUPER_SENSE);
}

/**
 * 雕像的数值（作者 2026-12-16 定）。
 *
 * 血 100 / 甲 100 / 攻 150 / 移 8 / 射 1 / 视 9 / 攻击 1 次。
 * `summonedOnly: true`：只能由关卡生成，不进货架、不进选卡池、AI 不采购。
 */
const STATUE_DEF: UnitTypeDef = {
  id: STATUE,
  name: '雕像',
  short: '像',
  era: 1,
  category: 'combat',
  cost: 0,
  move: 8,
  atk: 150,
  armor: 100,
  maxHp: 100,
  range: 1,
  burst: 1,
  vision: 9,
  summonedOnly: true,
  // 友伤（2026-12-16，粉末雨 P2）：雕像可以攻击自己人
  canHitAllies: true,
  aiAutonomy: 1,
  aiProfile: 'statue-stalk',
  abilities: [STATUE_GAZE, SUPER_SENSE],
};

/* ══════════════════════════════════════════════════════════════════
 * 二、粉末雨（P3）：留痕只当「粉末」的可见标记；回合结算在 Expansion.hooks.onTurnStart
 * ══════════════════════════════════════════════════════════════════ */

/** 粉末雨留痕的 kind id（`state.marks` 里用） */
export const STATUE_DUST_KIND = 'statue-dust';

/** 粉末雨的半径（曼哈顿距离）：**距中心 3 格以内** */
export const STATUE_DUST_RADIUS = 3;

/** 粉末雨每回合伤害（走护甲，`api.hurtPhysical`） */
export const STATUE_DUST_DAMAGE = 150;

/** 粉末雨持续几个「自己方回合」 */
export const STATUE_DUST_TURNS = 3;

/**
 * 粉末雨的留痕种类。
 *
 * 只当**可见标记**（`hidden: false` 双方可见）——给界面画粉末、给
 * `CONTAINMENT.hooks.onTurnStart` 扫范围。**副作用（打 150、产雕像、复活）
 * 全写在 `onTurnStart` 里**：留痕的 `MarkApi` 没有 `spawn`（只有 utype/log/hurt/
 * hurtPhysical/putStatus），而 `Expansion.hooks.onTurnStart` 带完整的 `AbilityApi`。
 */
const STATUE_DUST_MARK: MarkKindDef = {
  id: STATUE_DUST_KIND,
  name: '雕像粉末',
  summary: '雕像的粉末。这片区域里的单位每回合受 150 点伤害（不分敌我），3 个自己方回合后聚合复活。',
  hidden: false,
};

/**
 * 一片粉末雨（一条 `statue-dust` 留痕）是否罩得住 (x, y)：
 * **曼哈顿距离 ≤ 3**（菱形，不含中心？——包含：中心格也算）。
 * `data.radius` 不填就用 `STATUE_DUST_RADIUS`。
 */
function dustCovers(mark: { x: number; y: number; data?: Record<string, number> }, x: number, y: number): boolean {
  const r = mark.data?.radius ?? STATUE_DUST_RADIUS;
  return Math.abs(mark.x - x) + Math.abs(mark.y - y) <= r;
}

/**
 * 粉末雨的回合结算（P3）：**每方回合开始**跑（`Expansion.hooks.onTurnStart`）。
 *
 * 口径（作者 2026-12-16/17 定）：
 *   · **只在 `player === mark.owner` 时计**——别的方回合触发时跳过（不消耗、不打）；
 *   · 对罩得住的**每个活着的单位**（不分敌我，遍历 `state.units`）各
 *     `api.hurtPhysical(state, u, 150)`（**走护甲**、返回实扣血，可能 0）；
 *   · 打之前记一份「谁活着、在哪」，打完之后比对谁死了（P5 用）；
 *   · `data.ticks` 累计（这次是第几次自己方回合），到 `STATUE_DUST_TURNS` 时 P6 处理复活。
 *
 * 现在**只做 P3** 的伤害；P5/P6 往这里续。
 */
function settleStatueDust(c: TurnStartCtx): void {
  const { state, player, api } = c;
  const dusts = marksOf(state).filter((m) => m.kind === STATUE_DUST_KIND);
  if (dusts.length === 0) return;
  /*
   * 2026-12-17 00:29：**一片粉末雨按批（batch）结算一次**，不是每格留痕各打一次
   * ——P4 在 25 格上各铺了一条留痕，如果每条都打 150，范围内单位一轮就吃 25 次
   * 150。同一批（原雕像死亡那次的 `custom['containment:batch']`）合在一起算。
   *
   * 没带 batch 的留痕（测试手插的、老存档）用 `owner:${owner}:${x},${y}` 当自己的批
   * —— 每条自成一摊。
   */
  const groups = new Map<string, typeof dusts>();
  for (const m of dusts) {
    // 只在自己方回合计（别的方回合：跳过这条，不动它）
    if (m.owner !== player) continue;
    const b = batchOf(m);
    const arr = groups.get(b);
    if (arr) arr.push(m);
    else groups.set(b, [m]);
  }
  if (groups.size === 0) return;

  for (const [batch, marks] of groups) {
    // 这一批的范围掩码：被批里任意一条留痕罩住的格子（同一次死亡 —— 25 格菱形）
    const covers = (x: number, y: number) => marks.some((m) => dustCovers(m, x, y));
    // 这一批的「原点」= 原雕像死亡格（没有就取批里第一条的位置）
    const origin = readOrigin(marks[0]!) ?? { x: marks[0]!.x, y: marks[0]!.y };
    // 打前快照：活着的单位——打完比对谁死了（给 P5）
    const before = new Map<string, Unit>();
    for (const u of state.units) if (u.hp > 0) before.set(u.id, u);
    // 罩得住的每个单位：不分敌我，各 150 物理伤（走护甲）—— 一批只打一次
    for (const u of [...state.units]) {
      if (u.hp <= 0) continue;
      if (!covers(u.x, u.y)) continue;
      api.hurtPhysical(state, u, STATUE_DUST_DAMAGE, {
        logText: `${utypeName(state, u.type)} 被雕像粉末侵蚀，损失 ${STATUE_DUST_DAMAGE} 点生命`,
      });
    }
    // 计数：这一批的每条留痕都过了一次「自己方回合」
    for (const m of marks) m.data = { ...(m.data ?? {}), ticks: (m.data?.ticks ?? 0) + 1 };

    /*
     * P5：粉末雨打死的人 → 原地生成一只雕像（不受玩家控制）。
     *
     * 判定「因这一下死掉」：打前 `before` 里活着（hp>0）、打后 `hp <= 0`（hurtPhysical
     * 只扣 hp 不删单位；清场由稍后的 sweepDead 做）。
     * 新雕像：`api.spawn(state, 死者.owner, 'statue', 死者.x, 死者.y, 死者.board)` —
     * 归属 = **死掉那个兵的主人**（作者 2026-12-16 定）；然后打上单位级
     * `custom['containment:uncontrolled'] = true`（不受玩家控制）。
     */
    for (const [id, _was] of before) {
      const now = state.units.find((u) => u.id === id);
      if (!now) continue;
      if (now.hp > 0) continue; // 还活着
      /*
       * P7（2026-12-17 00:36 用户）：**粉末雨打碎的是雕像的话，不原地生成新雕像**
       * ——否则一堆雕像互炸会无限自我复制（连锁）。其他兵种照旧变雕像。
       */
      if (now.type === STATUE) continue;
      const victim = now;
      state.units = state.units.filter((u) => u.id !== victim.id);
      api.spawn(state, victim.owner, STATUE, victim.x, victim.y, victim.board ?? undefined);
      const spawned = state.units[state.units.length - 1];
      if (spawned) markUnitUncontrolled(spawned);
      api.pushLog(
        state,
        victim.owner,
        `${utypeName(state, victim.type)} 在粉末中倒下——原地化作一尊雕像（不受控制）。`,
        true,
      );
    }

    /*
     * P6：3 个自己方回合后 → 雕像满血复活。
     *
     * 用户 00:29 定：**不是每个标记格都生成一个**——只在「被打碎的那只雕像死亡的那一格」
     * （`custom['containment:origin']`）**原地生成一只**。其余留痕到期只删除、不生成。
     * 那一格被占 → 找**最近的能站的格子**（按曼哈顿距离逐圈找）。
     * 归属 = 原雕像的主人（`mark.owner`）。
     */
    if ((marks[0]!.data?.ticks ?? 0) >= STATUE_DUST_TURNS) {
      const spot = nearestStandable(state, api, origin.x, origin.y, boardIdOfOfMark(state, marks[0]!));
      if (spot) {
        api.spawn(state, markOwnerOf(marks), STATUE, spot.x, spot.y);
        const born = state.units[state.units.length - 1];
        if (born) markUnitUncontrolled(born);
        api.pushLog(state, markOwnerOf(marks), '雕像粉末重新聚合——一尊满血雕像复活了。', true);
      }
      // 整批到期：全部移除
      for (const m of marks) removeMark(state, m.id);
    }
    void batch;
  }
}

/** 一条留痕属于哪一批粉末雨（同一次雕像死亡铺的 25 格共用）。 */
function batchOf(m: { id: string; owner: PlayerId; x: number; y: number; custom?: Record<string, unknown> }): string {
  const b = m.custom?.['containment:batch'];
  return typeof b === 'string' ? b : `solo:${m.owner}:${m.x},${m.y}:${m.id}`;
}

/** 一整批留痕的主人（同批同主人）。 */
function markOwnerOf(marks: Array<{ owner: PlayerId }>): PlayerId {
  return marks[0]!.owner;
}

/** 从某格开始按曼哈顿距离逐圈找「能站人」的格子（P6 复活落点）。 */
function nearestStandable(
  state: GameState,
  api: TurnStartCtx['api'],
  cx: number,
  cy: number,
  board: ReturnType<typeof boardIdOf>,
): { x: number; y: number } | null {
  const grid = boardOf(state, board);
  for (let r = 0; r <= 13; r += 1) {
    for (let dy = -r; dy <= r; dy += 1) {
      for (let dx = -r; dx <= r; dx += 1) {
        if (Math.abs(dx) + Math.abs(dy) !== r) continue;
        const x = cx + dx;
        const y = cy + dy;
        if (x < 0 || y < 0 || x >= grid.w || y >= grid.h) continue;
        if (!api.canStandAt(state, board, x, y, STATUE)) continue;
        return { x, y };
      }
    }
  }
  return null;
}

/** 留痕上记的「原雕像死亡格」（P6 复活点）：`custom['containment:origin'] = { x, y }`。 */
function readOrigin(mark: { custom?: Record<string, unknown> }): { x: number; y: number } | null {
  const raw = mark.custom?.['containment:origin'];
  if (!raw || typeof raw !== 'object') return null;
  const o = raw as { x?: unknown; y?: unknown };
  if (typeof o.x !== 'number' || typeof o.y !== 'number') return null;
  return { x: o.x, y: o.y };
}

/** 留痕的图：marks 目前没有 board 字段（先按地球）。 */
function boardIdOfOfMark(_s: GameState, _mark: { owner: PlayerId }): ReturnType<typeof boardIdOf> {
  return 'earth';
}

/** 给单位打上「不受控制」的单位级标记（P5：粉末雨炸出来的新雕像） */
function markUnitUncontrolled(u: Unit): void {
  u.custom = { ...(u.custom ?? {}), 'containment:uncontrolled': true };
}

function utypeName(s: GameState, type: string): string {
  return s.unitTypes[type]?.name ?? type;
}

/**
 * 雕像死亡 → 铺 3 圈留痕（P4）。
 *
 * 在 `Expansion.hooks.onUnitKilled` 里调：`victim.type === 'statue'` 时，
 * 以雕像脚下为中心、**曼哈顿距离 ≤ 3** 的菱形每一格上各放一条 `statue-dust`
 * 留痕（`owner = victim.owner`、`charges: 3`、`data: { radius: 3, ticks: 0 }`），
 * 写一条战报。
 *
 * 之后：这些留痕的结算全在 `settleStatueDust`（P3 已做）——**只在 victim.owner 的
 * 回合开始时**对范围内每个单位打 150（走护甲）。
 *
 * ⚠️ `onUnitKilled` 里 victim 已经从 `s.units` 里摘掉了（`killUnit` 先 filter 再
 * 喊钩子），所以只能从 victim 身上读坐标/owner/图——不能查 `s.units` 找它。
 */
function scatterStatueDust(s: GameState, victim: Unit, api: { pushLog: (s: GameState, p: PlayerId, text: string, open?: boolean) => void }): void {
  const board = boardIdOf(victim);
  const grid = boardOf(s, board);
  const radius = STATUE_DUST_RADIUS;
  let placed = 0;
  /*
   * 同一批（同一次雕像死亡）的留痕共用一个 `batch` 标识 —— P6 复活时靠它认出
   * 「这一批只复活**一只**雕像」，不会 25 格各长一只（2026-12-17）。
   */
  const batch = `${s.turn}:${victim.x},${victim.y}:${s.nextMarkSeq ?? 1}`;
  for (let dy = -radius; dy <= radius; dy += 1) {
    for (let dx = -radius; dx <= radius; dx += 1) {
      if (Math.abs(dx) + Math.abs(dy) > radius) continue; // 曼哈顿菱形
      const x = victim.x + dx;
      const y = victim.y + dy;
      if (x < 0 || y < 0 || x >= grid.w || y >= grid.h) continue;
      addMark(s, {
        kind: STATUE_DUST_KIND,
        owner: victim.owner,
        x,
        y,
        charges: STATUE_DUST_TURNS,
        data: { radius, ticks: 0 },
        custom: { 'containment:batch': batch, 'containment:origin': { x: victim.x, y: victim.y } },
      });
      placed += 1;
    }
  }
  api.pushLog(
    s,
    victim.owner,
    `雕像碎裂了——四面八方扬起雕像粉末（${placed} 格，3 回合内每回合 ${STATUE_DUST_DAMAGE} 伤）。`,
    true,
  );
}

/* ── 能力：被注视就停住 ──────────────────────────────────────────── */

const STATUE_GAZE_ABILITY: AbilityDef = {
  id: STATUE_GAZE,
  name: '凝视',
  summary:
    '被任何敌方（非城市、非雕像）单位的视野罩住时，移动力归 0；不被罩住就能动。',
  group: 'move',
  hooks: {
    // 移动力归 0 的唯一入口：能力的 baseStats.finalMove
    //（只拿得到 def/unit/value，拿不到 state → 所以真正的判定写在
    //  规则的 `modifyMove` 扩展钩子 + AI 里，见下面 CONTAINMENT.hooks.modifyMove）
  },
};

/**
 * 「超感知」：这个单位的**视野不被遮挡**（地形高度、挡视线的单位都挡不住它）。
 *
 * 实现不在能力钩子里，而是引擎在算视野时认这个能力 id（`query.inNaturalVision` /
 * `rules.visibleTilesOn` / `rules.tileVisibleTo` 里查 `abilities.includes('super-sense')`）——
 * 视野是几何，挂在能力上只登记这个名字和说明。
 */
const SUPER_SENSE_ABILITY: AbilityDef = {
  id: SUPER_SENSE,
  name: '超感知',
  summary: '视野不被遮挡：丘陵、台地、挡视线的单位都挡不住它的视线。',
  group: 'move',
};

/* ── 单兵 AI：朝自己视野内最近的目标走，攻击它；不打城市 ────────────── */

/** 雕像的视野里、算数得上的敌方目标（非城市、非建筑）。 */
function statueTargets(c: UnitAiCtx): Unit[] {
  const s = c.state;
  const range = c.def.vision ?? 0;
  const myBoard = boardIdOf(c.unit);
  /*
   * 作者 2026-12-16 23:37 定：**打所有「不是雕像、不是城市」的单位**——不分敌我
   * （配合 `canHitAllies`），排除只有两样：
   *   · 同类：`type === 'statue'`（雕像不互相打）；
   *   · 城市/建筑：`category === 'building'`（不攻击城市）；
   *   · 自己（`id !== c.unit.id`）。
   *
   * 不从 `c.foes` 筛：那一份只有敌方，打自己人得自己从 `s.units` 里拿。
   * 仍在**同一张图**、**自己视野（9 格）内**。
   */
  return s.units.filter(
    (f) =>
      f.id !== c.unit.id &&
      f.hp > 0 &&
      boardIdOf(f) === myBoard &&
      f.type !== STATUE &&
      s.unitTypes[f.type]?.category !== 'building' &&
      Math.abs(f.x - c.unit.x) + Math.abs(f.y - c.unit.y) <= range,
  );
}

/**
 * 雕像的单兵 AI：
 *   1. 视野里**没有**目标 → 原地不动（`claim` 空动作 = 接管但不动）；
 *   2. 挑一个**最近**的（同距离按坐标稳定排序）；
 *   3. 已经够得着（射程 1 贴脸）→ 打它；
 *   4. 够不着 → 朝它走：从可走落点里挑一个离目标最近的，走过去之后还够得着就顺手打；
 *      走不了（移动力被凝视归 0）→ 原地不动。
 *
 * 不攻击城市：目标筛掉了 `category === 'building'`（城本身不是 `unit`，
 * 城市在 `s.cities` 里，不在 `foes` 里——所以天然不会被当成目标）。
 */
const STATUE_AI: UnitAiProfile = {
  id: 'statue-stalk',
  handler: (c: UnitAiCtx): UnitAiResult => {
    const me = c.unit;
    const range = c.def.range ?? 1;

    const targets = statueTargets(c);
    if (targets.length === 0) return { claim: { actions: [], reason: '雕像：视野里没有目标' } };

    const target = [...targets].sort(
      (a, b) =>
        Math.abs(a.x - me.x) + Math.abs(a.y - me.y) - (Math.abs(b.x - me.x) + Math.abs(b.y - me.y)) ||
        a.y - b.y ||
        a.x - b.x,
    )[0]!;

    const dist = Math.abs(target.x - me.x) + Math.abs(target.y - me.y);
    if (dist <= range) {
      return {
        claim: {
          actions: [{ type: 'ATTACK', unitId: me.id, targetId: target.id } as Action],
          reason: `雕像：打最近的 ${target.type}`,
        },
      };
    }

    // 够不着 → 找离目标最近的可走落点
    const spots = reachableSpots(c);
    if (spots.length === 0) {
      return { claim: { actions: [], reason: '雕像：走不动（被注视？）' } };
    }
    const best = spots
      .map((sp) => ({
        sp,
        d: Math.abs(target.x - sp.x) + Math.abs(target.y - sp.y),
      }))
      .sort((a, b) => a.d - b.d || a.sp.cost - b.sp.cost || a.sp.y - b.sp.y || a.sp.x - b.sp.x)[0]!;
    if (best.d >= dist) {
      // 走了也没更近（比如被围住）→ 原地
      return { claim: { actions: [], reason: '雕像：没有更近的落点' } };
    }
    const actions: Action[] = [{ type: 'MOVE', unitId: me.id, x: best.sp.x, y: best.sp.y } as Action];
    // 走完能打（射程 1 贴着）就顺手打
    if (best.d <= range) actions.push({ type: 'ATTACK', unitId: me.id, targetId: target.id } as Action);
    return {
      claim: { actions, reason: `雕像：朝 ${target.type} 走` },
    };
  },
};

/** 这一回合能走到的落点（含步数）。走不动（移动力 0）返回空。 */
function reachableSpots(c: UnitAiCtx): Array<{ x: number; y: number; cost: number }> {
  const s = c.state;
  const me = c.unit;
  const range = c.def.move ?? 0;
  if (range <= 0) return [];
  // BFS：按步数（不是步耗）——雕像移 8 够用了，简单直接
  const out: Array<{ x: number; y: number; cost: number }> = [];
  const seen = new Set<string>([`${me.x},${me.y}`]);
  let frontier = [{ x: me.x, y: me.y, cost: 0 }];
  while (frontier.length > 0) {
    const next: typeof frontier = [];
    for (const p of frontier) {
      for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]] as const) {
        const x = p.x + dx;
        const y = p.y + dy;
        const key = `${x},${y}`;
        if (seen.has(key)) continue;
        // 站不站得住由 api 判（地形、占位、友军）
        if (!c.api.canStandAt(s, boardIdOf(me), x, y, me.type)) continue;
        seen.add(key);
        const cost = p.cost + 1;
        out.push({ x, y, cost });
        next.push({ x, y, cost });
      }
    }
    if (next.length === 0) break;
    if ((next[0]?.cost ?? 0) > (c.def.move ?? 0)) break;
    frontier = next;
  }
  return out;
}

/* ══════════════════════════════════════════════════════════════════
 * 二、扩展对象
 * ══════════════════════════════════════════════════════════════════ */

export const CONTAINMENT: Expansion = {
  id: CONTAINMENT_ID,
  name: '收容',
  // 开局面板那一行（≤30 字，不列名单）
  blurb: '一群可怕的收容物，只在关卡里出现，不能造。',
  // 规则书用的完整说明（面板不印它）
  summary:
    '收容物只能由关卡生成，不进货架、不进选卡池；开在战役模式里没有兵可造。' +
    '它们各有自己的行为（单兵 AI），不能在关卡里被摧毁——要么后果很严重，要么打不死；' +
    '玩家要收容、控制它们，而不是摧毁。',
  scale: 'large',
  statuses: [PLACEHOLDER_STATUS],
  /*
   * 凝视：被盯着就不能动。
   *
   * 这里只在 `modifyMove` 钩子里判——只有「雕像」这一类兵种受影响，
   * 别的单位原样返回（和黑暗动乱一样按 id 判断，不碰别人的规则）。
   */
  hooks: {
    modifyMove: ({ state, unit, move }) => {
      if (unit.type !== STATUE) return move;
      return statueIsWatched(state, unit) ? 0 : move;
    },
    /*
     * 凝视也把**攻击次数**降为 0（2026-12-17 00:36 用户）——雕像被盯着时不该
     * 还手。`attacksPerTurn` 读这个钩子；挨打时的反击次数 `countersLeft` 初始值
     * 就是 `attacksPerTurn` → 0 就不反击了。
     */
    modifyAttacks: ({ state, unit, attacks }) => {
      if (unit.type !== STATUE) return attacks;
      return statueIsWatched(state, unit) ? 0 : attacks;
    },
    /*
     * 粉末雨回合结算（P3）：每方回合开始跑一次。
     * 放在这里而不是留痕的 `onTurnStart`：`MarkApi` 没有 `spawn`，而这里带完整的
     * `AbilityApi`（`hurtPhysical` / `spawn` / `pushLog`）。
     */
    onTurnStart: (c: TurnStartCtx) => settleStatueDust(c),
    /*
     * 雕像死亡 → 铺 3 圈粉末留痕（P4）。别的兵死了一律不管。
     */
    onUnitKilled: (c) => {
      if (c.victim.type !== STATUE) return;
      scatterStatueDust(c.state, c.victim, c.api);
    },
  },
  marks: [STATUE_DUST_MARK],
  abilities: [STATUE_GAZE_ABILITY, SUPER_SENSE_ABILITY],
  units: [STATUE_DEF],
  unitAi: [STATUE_AI],
};
