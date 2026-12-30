/**
 * 无双模式的规则（2026-12-11）。
 *
 * ── 三条约束怎么落地的 ──────────────────────────────────────────
 *
 * 1. **场上有一个己方城市 / 不能生产单位**：城市由关卡自己摆（`map.citiesA`）。
 *    "不能生产"没有另写一套产兵逻辑，而是**在 `produceAt` 里挡一道**——
 *    那是引擎唯一的产兵入口（城市、军营、AI、快捷键全走它）。
 *    把限制复制到界面上，AI 和快捷键立刻就能绕过去。
 *
 * 2. **开局给初始兵**：沿用关卡的 `deploy`，不新增字段。
 *
 * 3. **击杀拿钱**：`incomeResOf` 不计城市产金，`fireKilled` 按
 *    `musouKillReward` 结算主动攻击、反击和溅射击杀。
 *
 * ── 进化本身 ────────────────────────────────────────────────────
 *
 * 守城关使用专属树，新开自制关使用通用树。两者按本局兵种表裁剪，
 * 选项、扣金校验与满级判定共享同一来源。旧局仅使用冻结的边表。
 * 换兵种复用 `core/unit-transform.ts`——和孵化、晋升是同一份实现，
 * 血量按比例带过去。
 */

import type { ActionResult, GameState, PlayerId, Unit } from '../types.ts';
import { ammoOf } from '../ability-registry.ts';
import { EVOLUTION_EDGES } from './chains.ts';
import { defenseBranch, type EvolutionBranch } from './branches.ts';
import { generalBranch, generalPeak } from './general.ts';
import type { MusouConfig } from './types.ts';
import { transformUnitType } from '../unit-transform.ts';
import { isChallengeUnitBanned, primaryPlayerSeatOfLevel } from '../level-challenges.ts';
import type { LevelDef } from '../level.ts';

/** 这一局的无双配置；没写＝不是无双模式（所有函数据此短路） */
export function musouOf(state: GameState): MusouConfig | undefined {
  return state.config.level?.musou;
}

export function isMusou(state: GameState): boolean {
  return musouOf(state) !== undefined;
}

/** 无双模式下能不能产兵（缺省不能） */
export function musouAllowsProduce(state: GameState): boolean {
  const cfg = musouOf(state);
  if (!cfg) return true;
  return cfg.allowProduce === true;
}

/** 一条可选项：进化到哪里、叫什么、多少钱、现在买不买得起 */
export interface EvolutionOption {
  to: string;
  name: string;
  cost: number;
  affordable: boolean;
}

/** 未声明树的历史局面与 legacy 种子局只走旧规则。 */
export function usesEvolutionTree(state: GameState): boolean {
  const mode = musouOf(state)?.evolution;
  return mode === 'defense-v1' || mode === 'general-v1';
}

function branchOf(state: GameState, type: string): EvolutionBranch | undefined {
  return musouOf(state)?.evolution === 'general-v1' ? generalBranch(type) : defenseBranch(type);
}

function isLeaf(state: GameState, node: EvolutionBranch): boolean {
  return !node.children.length || (musouOf(state)?.evolution === 'general-v1' && generalPeak(state, node));
}

/** 一条路线必须能走到真正的终点。禁用中间兵种时不跳级、不把断头路当满级。 */
export function evolutionRoutes(state: GameState, type: string): EvolutionBranch[][] {
  if (!usesEvolutionTree(state)) return [];
  const root = branchOf(state, type);
  const level = state.config.level!;
  const seat = level.musou?.evolution === 'general-v1' ? primaryPlayerSeatOfLevel(level) : null;
  function paths(node: EvolutionBranch): EvolutionBranch[][] {
    const def = state.unitTypes[node.type];
    if (!def || def.category === 'building') return [];
    // 关卡禁用的兵不能靠进化获得。已经随开局或事件在场的兵仍可向下一阶进化。
    if (seat && node !== root &&
      (level.banUnits?.includes(node.type) || isChallengeUnitBanned(state, seat, node.type))) return [];
    if (isLeaf(state, node)) return [[node]];
    return node.children.flatMap(paths).map((route) => [node, ...route]);
  }
  return root ? paths(root) : [];
}

function evolutionTargets(state: GameState, type: string): string[] {
  const targets = new Set<string>();
  if (usesEvolutionTree(state)) {
    for (const route of evolutionRoutes(state, type)) {
      if (route[1]) targets.add(route[1].type);
    }
    return [...targets];
  }
  for (const e of EVOLUTION_EDGES) {
    if (e.from !== type) continue;
    const def = state.unitTypes[e.to];
    if (def && def.category !== 'building') targets.add(e.to);
  }
  return [...targets];
}

/** 终点按本局可选路线判断。没钱继续进化、手动升城都不算满级。 */
export function isMusouPeakType(state: GameState, type: string): boolean {
  if (usesEvolutionTree(state)) {
    const node = branchOf(state, type);
    const def = state.unitTypes[type];
    return !!def && def.category !== 'building' && !!node && isLeaf(state, node);
  }
  return !!state.unitTypes[type] && evolutionTargets(state, type).length === 0;
}

/** 只有以满级为条件的增援才算加波，和按回合排期的进攻分开。 */
export function musouBonusSize(level: LevelDef | null | undefined): number {
  if (!level?.musou) return 0;
  const bonus = level.events?.find((e) => 'kind' in e.when && e.when.kind === 'musouPeak');
  return bonus?.do.reduce((n, action) => n + (action.kind === 'spawn' ? action.units.length : 0), 0) ?? 0;
}

export function musouRecruitsLeft(state: GameState, me: PlayerId): number {
  const target = musouOf(state)?.chainTarget;
  return target ? state.units.filter((u) => u.type === target && u.owner !== me && u.hp > 0).length : 0;
}

/**
 * 这个单位现在能进化到哪些兵种。
 *
 * **按本局兵种表裁剪**：边表里写的是全库（本体 + 所有扩展），
 * 一局只开几个包，查不到 `state.unitTypes[to]` 的分支直接不出现。
 * 这就是"不开扩展只见本体链、开了立刻长出新分支"的实现，不需要重新生成表。
 */
export function evolutionsFrom(state: GameState, unit: Unit): EvolutionOption[] {
  if (!unit || unit.hp <= 0 || !isMusouPlayer(state, unit.owner)) return [];
  const gold = state.players[unit.owner]?.gold ?? 0;
  const out = evolutionTargets(state, unit.type).map((to) => {
    const cost = evolveCost(state, unit.type, to);
    return { to, name: state.unitTypes[to]!.name, cost, affordable: cost <= gold };
  });
  /* 便宜的在前：玩家点开就要看到"现在能买什么" */
  return out.sort((a, b) => a.cost - b.cost);
}

/** 这条进化要多少钱：先看关卡的定价表，再退回"两个兵种的造价差" */
export function evolveCost(state: GameState, from: string, to: string): number {
  const cfg = musouOf(state);
  if (cfg?.free) return 0;
  const fixed = cfg?.costTable?.[`${from}>${to}`];
  if (typeof fixed === 'number' && Number.isFinite(fixed)) return Math.max(0, Math.round(fixed));
  const a = state.unitTypes[from]?.cost ?? 0;
  const b = state.unitTypes[to]?.cost ?? 0;
  /*
   * 差价下限 10：同级蜕变（小史莱姆 → 史莱姆这种）差价可能是 0 甚至负数，
   * 免费进化会让"反复横跳"变成绕开费用的手段，所以兜一个底价。
   */
  return Math.max(10, Math.round(b - a));
}

/** 站位、货舱等依赖棋盘的临时限制由内核传入，不能让预览和落子各算一套。 */
type EvolutionRestriction = (state: GameState, unit: Unit, toType: string) => string | null;

/** 能不能进化：把"为什么不行"说清楚，界面和 AI 共用 */
export function canEvolve(
  state: GameState,
  unit: Unit | undefined,
  toType: string,
  restriction: EvolutionRestriction,
): { ok: true } | { ok: false; reason: string } {
  if (!isMusou(state)) return { ok: false, reason: '这一局不是无双模式' };
  if (!unit || unit.hp <= 0) return { ok: false, reason: '单位不存在' };
  if (unit.owner !== state.current || !isMusouPlayer(state, unit.owner)) {
    return { ok: false, reason: '只能在自己的回合进化己方守军' };
  }
  const to = state.unitTypes[toType];
  if (!to) return { ok: false, reason: '本局没有这个兵种' };
  if (to.category === 'building') return { ok: false, reason: '建筑不能进化' };
  if (unit.type === toType) return { ok: false, reason: '已经是这个兵种了' };
  const exists = evolutionTargets(state, unit.type).includes(toType);
  if (!exists) return { ok: false, reason: `「${utypeName(state, unit.type)}」进化不到「${to.name}」` };
  const blocked = restriction(state, unit, toType);
  if (blocked) return { ok: false, reason: blocked };
  const cost = evolveCost(state, unit.type, toType);
  const gold = state.players[unit.owner]?.gold ?? 0;
  if (gold < cost) return { ok: false, reason: `金币不足（需要 ${cost}）` };
  return { ok: true };
}

/**
 * 执行进化：扣钱、换兵种。
 *
 * **不消耗行动**（不写 `moved` / `acted`）：这是"花钱变强"，和升级城市同一类，
 * 不是"这一步做了什么"。代价已经由金币承担了；再占掉一次行动，
 * 会让"刚要打就进化"变成惩罚，和这一模式"越杀越强"的节奏相反。
 *
 * 日志由调用方（`rules.ts` 的动作分发）写——这里只改状态，保持模块无环。
 */
export function doEvolve(state: GameState, unitId: string, toType: string, restriction: EvolutionRestriction): ActionResult {
  const unit = state.units.find((u) => u.id === unitId);
  const check = canEvolve(state, unit, toType, restriction);
  if (!check.ok) return check;

  const fromType = unit!.type;
  const cost = evolveCost(state, fromType, toType);
  if (cost > 0) state.players[unit!.owner].gold -= cost;

  /* 换兵种 + 按比例带血：同一份实现（孵化 / 晋升 / 进化共用） */
  if (!transformUnitType(state, unit!, toType)) {
    if (cost > 0) state.players[unit!.owner].gold += cost;
    return { ok: false, reason: '换型失败（目标兵种不在本局）' };
  }
  if (musouOf(state)?.evolution === 'general-v1') {
    const target = state.unitTypes[toType]!;
    const ammo = ammoOf(target);
    if (ammo > 0) {
      /* 弹药余量在 `Unit.custom.ammoPlus.left`；这里不引 rules.ts（会成环），直接写 */
      unit!.custom = { ...(unit!.custom ?? {}), ammoPlus: { left: ammo } };
    }
    if (state.unitTypes[fromType]?.abilities?.includes('hatch')) delete unit!.hatchLeft;
  }
  if (isMusouPeakType(state, toType)) {
    const level = state.levelState ?? { fired: [] };
    const previous = level.musouPeak;
    if (!previous?.unitIds.includes(unitId)) {
      state.levelState = {
        ...level,
        musouPeak: { turn: previous?.turn ?? state.turn, unitIds: [...(previous?.unitIds ?? []), unitId] },
      };
    }
  }
  return { ok: true, state };
}

/** 城里的回血比例（缺省 15%） */
export function musouCityHealPct(state: GameState): number {
  const cfg = musouOf(state);
  if (!cfg) return 0;
  const pct = cfg.cityHealPct;
  if (typeof pct === 'number' && Number.isFinite(pct)) return Math.max(0, pct);
  return 15;
}

/** 简报与结算共用一条赏金规则。关卡指定固定金额时，0 也有效。 */
export function musouRewardRule(cfg: MusouConfig) {
  const fixed = cfg.goldPerKill;
  return typeof fixed === 'number' && Number.isFinite(fixed)
    ? { fixed: Math.max(0, Math.round(fixed)) }
    : { percent: 100, minimum: 5 };
}

export function musouKillReward(state: GameState, victim: Unit): number {
  const cfg = musouOf(state);
  if (!cfg) return 0;
  const rule = musouRewardRule(cfg);
  if (rule.fixed !== undefined) return rule.fixed;
  const cost = state.unitTypes[victim.type]?.cost ?? 0;
  return Math.max(rule.minimum, Math.round((cost * rule.percent) / 100));
}

/** 这个席位是不是"无双模式里那个玩家"（只有他能进化、能不产兵） */
export function isMusouPlayer(state: GameState, seat: PlayerId): boolean {
  const level = state.config.level;
  if (!level?.musou) return false;
  /*
   * 复用困难模式那一套"主席位"判定（`primaryPlayerSeatOfLevel`）：
   * 它已经处理了"谁是 AI、哪一席是队友、隐藏席位怎么算"。
   * 自己再写一份启发式，迟早和关卡面板显示的那个"你"对不上。
   */
  return seat === primaryPlayerSeatOfLevel(level);
}

function utypeName(state: GameState, type: string): string {
  return state.unitTypes[type]?.name ?? type;
}
