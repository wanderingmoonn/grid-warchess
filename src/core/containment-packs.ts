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

import type { Action, GameState, Unit, UnitTypeDef } from './types.ts';
import type { Expansion, UnitAiCtx, UnitAiProfile, UnitAiResult } from './expansions.ts';
import type { AbilityDef } from './abilities.ts';
import { registerStatus, type StatusDef } from './statuses.ts';
import { boardIdOf } from './board.ts';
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
  },
  abilities: [STATUE_GAZE_ABILITY, SUPER_SENSE_ABILITY],
  units: [STATUE_DEF],
  unitAi: [STATUE_AI],
};
