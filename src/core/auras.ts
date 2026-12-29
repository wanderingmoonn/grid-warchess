// 光环的“范围”与“数值型光环的合并”。
// 效果型光环（治愈、灼烧、召唤……）不在这里——它们走自己的钩子，

// 只需要从 allyAuras / foeAuras 拿“范围内的人”。
import type { GameState, Unit, UnitTypeDef } from './types.ts';
import type {
  AuraSpec
} from './ability-hooks.ts';
import { distBetweenUnits, isSurfaceShip } from './query.ts';
import { aurasOf, hooksFor } from './ability-registry.ts';
import { itemActiveAbilityIdsOf } from './items.ts';
import { activeExpansions } from './expansions.ts';
import { memoByState, memoTable } from './memo.ts';

/** 本局兵种表。和 rules.ts 的 utype 同一口径，这里不抛新错。 */
function defOf(s: GameState, u: Unit): UnitTypeDef {
  const def = s.unitTypes[u.type];
  if (!def) throw new Error(`本局没有兵种: ${u.type}`);
  return def;
}

/**
 * 合并 extraAbilities 的 aurasOf，和 rules.ts 原来的私有版本同一口径。
 *
 * 结果在同一次决策里会被问上百遍（每个"我挨多少打"的估算都要扫一遍友军的光环），
 * 而它每次都新建一个数组、还要跑一遍动态光环钩子，所以在决策作用域里记一份。
 * 返回值是**共享的只读数组**：调用方只许遍历，不许往里 push。
 */
export function aurasOfUnit(s: GameState, u: Unit): AuraSpec[] {
  const cache = memoTable<Map<string, AuraSpec[]>>('aura-specs');
  if (!cache) return aurasOfUnitNow(s, u);
  const byUnit = memoByState(cache, s, () => new Map<string, AuraSpec[]>());
  const hit = byUnit.get(u.id);
  if (hit) return hit;
  const made = aurasOfUnitNow(s, u);
  byUnit.set(u.id, made);
  return made;
}

function aurasOfUnitNow(s: GameState, u: Unit): AuraSpec[] {
  const def = defOf(s, u);
  /* 物品**生效中**时它的能力也算进来（`ItemDef.ability`），
   * 否则物品授予的光环能力永远不生效（以前这里只读 `extraAbilities`，是漏的）。 */
  const extraIds = [...(u.extraAbilities ?? []), ...itemActiveAbilityIdsOf(s, u)];
  const out = aurasOf(def, extraIds);
  /*
   * 动态光环：半径/数值按"此刻场上有谁"现算（杀伐阵随相邻修士变半径）。
   *
   * 只在这里合并，所以攻击力面板、AI 威胁圈、实际伤害拿到的都是同一份——
   * 各写一遍必然会出现"面板写着 +10%、打出来是 +0"那种偏差。
   */
  for (const h of hooksFor(def, extraIds)) {
    if (!h.auraDynamic) continue;
    const extra = h.auraDynamic({ state: s, self: u });
    if (!extra) continue;
    if (Array.isArray(extra)) out.push(...extra);
    else out.push(extra);
  }
  /*
   * 扩展带来的光环（模块、车坞这类"不是兵种能力"的来源）。
   *
   * 合并进同一处，是为了让面板、AI 威胁圈、实际伤害拿到的永远是同一份——
   * 分开算就会出现"面板写着 +6 攻、打出来是 +0"。
   */
  for (const e of activeExpansions(s)) {
    const extra = e.hooks.extraAura?.({ state: s, unit: u });
    if (!extra) continue;
    if (Array.isArray(extra)) out.push(...extra);
    else out.push(extra);
  }
  return out;
}

/**
 * 半径内的友军（默认含自己）。
 * 效果型光环用它找“我照到了谁”，距离按矩形最近边算。
 */
export function allyAuras(
  s: GameState,
  self: Unit,
  radius: number,
  opts: { includeSelf?: boolean } = {},
): Unit[] {
  const includeSelf = opts.includeSelf ?? true;
  const out: Unit[] = includeSelf ? [self] : [];
  for (const u of s.units) {
    if (u.id === self.id) continue;
    if (u.owner !== self.owner) continue;
    if (distBetweenUnits(s, u, self) > radius) continue;
    out.push(u);
  }
  return out;
}

/** 半径内的敌军 */
export function foeAuras(s: GameState, self: Unit, radius: number): Unit[] {
  const out: Unit[] = [];
  for (const u of s.units) {
    if (u.owner === self.owner) continue;
    if (distBetweenUnits(s, u, self) > radius) continue;
    out.push(u);
  }
  return out;
}

// 面板、普通移动查询和批量缓存必须用同一受益条件。
function grantedMove(s: GameState, unit: Unit, spec: AuraSpec): number {
  if (!spec.allyMove || (spec.allyMoveTarget === 'surfaceShip' && !isSurfaceShip(s, unit))) return 0;
  return spec.allyMove;
}

/**
 * 属性到兜底显示名的映射。
 *
 * 这是"attr 的命名"，不是"具体光环的名字"：引擎知道"攻击光环"这一类
 * 默认叫什么，不知道某个兵种的光环叫"威吓"还是"恐吓"。后者写在
 * 兵种数据的 AuraSpec.label 上。
 *
 * 所有现有兵种都不写 label，所以面板文字和以前完全一样。
 * 未来给某个光环起新名字，在数据里写 label 即可，这张表不用改。
 */
const ATTR_LABELS = {
  allyAtk: '指挥光环',
  allyArmor: '守护光环',
  allyMove: '疾行光环',
  foeAtk: '被威吓',
  foeAtkPct: '虚咒',
  foeArmor: '咒域',
  allyAtkPct: '攻击加成',
  allyArmorPct: '护甲加成',
  allyTrueDamagePct: '真元加成',
  foeMovePct: '迟缓',
  foeMoveFlat: '镇压',
} as const;

export interface AuraSource {
  label: string;
  value: number;
  sourceId: string;
}

/**
 * 覆盖到 unit 的某一种友军光环，按标签聚合成一条。
 *
 * 为什么聚合：面板原来只显示“指挥光环 +N”一条总数。不聚合的话，
 * 两个指挥光环会变成两行 +2，看起来像改坏了。聚合后和原来一致。
 */
export function auraSourcesOf(
  s: GameState,
  unit: Unit,
  kind: 'allyAtk' | 'allyArmor' | 'allyMove',
): AuraSource[] {
  // 按 label 分组：两条都叫"指挥光环"就合并成一条 +N，
  // 一条"指挥光环"一条"将军光环"就各显示一行。
  // 数据里没写 label 时，所有源都用兜底名，于是合并成一条——和以前一样。
  const groups = new Map<string, { value: number; sourceId: string }>();
  for (const ally of s.units) {
    if (ally.id === unit.id || ally.owner !== unit.owner) continue;
    const gap = distBetweenUnits(s, ally, unit);
    for (const a of aurasOfUnit(s, ally)) {
      const v = kind === 'allyMove' ? grantedMove(s, unit, a) : a[kind];
      if (!v) continue;
      if (gap > (a.radius ?? 1)) continue;
      const label = a.label ?? ATTR_LABELS[kind];
      const g = groups.get(label);
      if (g) g.value += v;
      else groups.set(label, { value: v, sourceId: ally.id });
    }
  }
  return [...groups.entries()].map(([label, g]) => ({
    label,
    value: g.value,
    sourceId: g.sourceId,
  }));
}

export interface AuraBonus {
  atk: number;
  armor: number;
  move: number;
}

const ZERO_BONUS: AuraBonus = { atk: 0, armor: 0, move: 0 };

/** 一个单位从友军光环里拿到的加成，单算一遍（不进缓存时的路径） */
function computeBonus(s: GameState, unit: Unit): AuraBonus {
  let atk = 0;
  let armor = 0;
  let move = 0;
  for (const ally of s.units) {
    if (ally.id === unit.id || ally.owner !== unit.owner) continue;
    const gap = distBetweenUnits(s, ally, unit);
    for (const a of aurasOfUnit(s, ally)) {
      if (gap > (a.radius ?? 1)) continue;
      // 和 `auraSourcesOf` 逐项相加完全等价：按 label 聚合后再求和 = 全部源直接求和，
      // 而且这里的累加顺序就是 s.units 的顺序，浮点结果逐位相同。
      if (a.allyAtk) atk += a.allyAtk;
      if (a.allyArmor) armor += a.allyArmor;
      if (a.allyMove) move += grantedMove(s, unit, a);
    }
  }
  return { atk, armor, move };
}

/**
 * 整张图一次算完：每个单位各拿多少光环加成。
 *
 * 为什么要有"整张"这一层：`computeDamage` 每算一对攻防就调一次 `auraBonusOf`，
 * 而它一次要扫全场友军、每扫一个还要重建那个友军的光环表。一次 AI 决策里
 * `computeDamage` 会被调几万次（每个候选 × 每个目标 × 前瞻的 6 个分身），
 * 于是这个 O(单位²) 的小循环被乘成了 O(单位²·对数)，实测占决策耗时的四成。
 *
 * 摊平成"每个状态算一次"之后，一对攻防只剩一次 Map 查表。
 * 结果与逐次调用完全相同：外层按 `s.units` 顺序遍历发光环的那一方，
 * 内层给被照到的单位累加——对某一个单位来说，累加顺序和原来一模一样。
 */
function computeBonusTable(s: GameState): Map<string, AuraBonus> {
  const table = new Map<string, AuraBonus>();
  // 先把每个单位的光环表建好（`aurasOfUnit` 里有动态光环钩子，只能按状态算一次）
  const specs = new Map<string, ReturnType<typeof aurasOfUnit>>();
  for (const u of s.units) specs.set(u.id, aurasOfUnit(s, u));
  for (const ally of s.units) {
    const list = specs.get(ally.id);
    if (!list || list.length === 0) continue;
    for (const unit of s.units) {
      if (unit.id === ally.id || unit.owner !== ally.owner) continue;
      const gap = distBetweenUnits(s, ally, unit);
      for (const a of list) {
        if (gap > (a.radius ?? 1)) continue;
        let got = table.get(unit.id);
        if (!got) {
          got = { atk: 0, armor: 0, move: 0 };
          table.set(unit.id, got);
        }
        if (a.allyAtk) got.atk += a.allyAtk;
        if (a.allyArmor) got.armor += a.allyArmor;
        if (a.allyMove) got.move += grantedMove(s, unit, a);
      }
    }
  }
  return table;
}

/**
 * 加成的缓存挂在 `memo.ts` 的决策作用域上（见那个文件的说明）：
 * 一次 AI 决策里 `computeDamage` 会被调几万次，同一个"局面对象"的光环表
 * 本该只算一次。作用域外（面板、渲染）照旧现算——那里一帧只问几十次，
 * 而且拿到的局面每帧都是新的，缓存也不会有命中。
 */
const BONUS_TABLE = 'aura-bonus';

/** 数值型友军光环的总和：攻击 / 护甲 / 移动力 */
export function auraBonusOf(s: GameState, unit: Unit): AuraBonus {
  const cache = memoTable<Map<string, AuraBonus>>(BONUS_TABLE);
  if (!cache) return computeBonus(s, unit);
  const table = memoByState(cache, s, () => computeBonusTable(s));
  return table.get(unit.id) ?? ZERO_BONUS;
}

/** 威吓：贴着几个会吓人的敌人，就少几分攻击（每源 cap 后累加） */
export function fearPenaltyOf(s: GameState, unit: Unit): number {
  let hit = 0;
  for (const foe of s.units) {
    if (foe.owner === unit.owner) continue;
    const gap = distBetweenUnits(s, foe, unit);
    for (const a of aurasOfUnit(s, foe)) {
      if (!a.foeAtk || a.foeAtk >= 0) continue;
      if (gap > (a.radius ?? 1)) continue;
      const cap = (a.maxLayers ?? Infinity) * -a.foeAtk;
      hit = Math.min(cap, hit - a.foeAtk);
    }
  }
  return hit;
}

/** 虚咒：范围内敌军攻击力按比例降低，取最强的一条，上限 0.9 */
export function hexWeakPctOf(s: GameState, unit: Unit): number {
  let pct = 0;
  for (const foe of s.units) {
    if (foe.owner === unit.owner) continue;
    const gap = distBetweenUnits(s, foe, unit);
    for (const a of aurasOfUnit(s, foe)) {
      if (!a.foeAtkPct || a.foeAtkPct <= 0) continue;
      if (gap > (a.radius ?? 1)) continue;
      if (a.foeAtkPct > pct) pct = a.foeAtkPct;
    }
  }
  return Math.min(0.9, pct);
}

/** 咒域：贴着几个带咒域的敌人，就少几点护甲（每源 cap 后累加） */
export function curseAuraPenaltyOf(s: GameState, unit: Unit): number {
  let hit = 0;
  for (const foe of s.units) {
    if (foe.owner === unit.owner) continue;
    const gap = distBetweenUnits(s, foe, unit);
    for (const a of aurasOfUnit(s, foe)) {
      if (!a.foeArmor || a.foeArmor >= 0) continue;
      if (gap > (a.radius ?? 1)) continue;
      const cap = (a.maxLayers ?? Infinity) * -a.foeArmor;
      hit = Math.min(cap, hit - a.foeArmor);
    }
  }
  return hit;
}

export function fearSourcesOf(s: GameState, unit: Unit): AuraSource[] {
  const penalty = fearPenaltyOf(s, unit);
  if (penalty === 0) return [];
  return [{ label: ATTR_LABELS.foeAtk, value: penalty, sourceId: '' }];
}

export function hexSourcesOf(s: GameState, unit: Unit): AuraSource[] {
  const pct = hexWeakPctOf(s, unit);
  if (pct === 0) return [];
  return [{ label: ATTR_LABELS.foeAtkPct, value: pct, sourceId: '' }];
}

export function curseSourcesOf(s: GameState, unit: Unit): AuraSource[] {
  const penalty = curseAuraPenaltyOf(s, unit);
  if (penalty === 0) return [];
  return [{ label: ATTR_LABELS.foeArmor, value: penalty, sourceId: '' }];
}

/**
 * 盖在 unit 身上的**友军攻击百分比**加成：取最强的一条，不叠乘。
 *
 * 返回来源是为了面板能写清"这 +10% 是谁给的"。两个杀伐阵重叠时
 * 仍然只有一个来源生效——和虚咒（foeAtkPct）同一条规矩。
 */
/**
 * 一条"按百分比给友军"的光环里，罩在 unit 身上最强的那个。
 *
 * 三个百分比光环（攻击 / 护甲 / 真元）的遍历逻辑一模一样，只有取哪个字段不同。
 * 抽出来是因为**取最强的比较方向必须是同一个**：分别写三份，迟早有一份写成
 * "取最后一个"或者"叠乘"，而那种错误在面板上看不出来。
 */
function bestAllyPctOf(
  s: GameState,
  unit: Unit,
  pick: (a: AuraSpec) => number | undefined,
  fallbackLabel: string,
): AuraSource | null {
  let best: AuraSource | null = null;
  for (const ally of s.units) {
    if (ally.id === unit.id || ally.owner !== unit.owner) continue;
    const gap = distBetweenUnits(s, ally, unit);
    for (const a of aurasOfUnit(s, ally)) {
      const pct = pick(a);
      if (!pct || pct <= 0) continue;
      if (gap > (a.radius ?? 1)) continue;
      if (!best || pct > best.value) {
        best = { label: a.label ?? fallbackLabel, value: pct, sourceId: ally.id };
      }
    }
  }
  return best;
}

export function allyAtkPctOf(s: GameState, unit: Unit): AuraSource | null {
  return bestAllyPctOf(s, unit, (a) => a.allyAtkPct, ATTR_LABELS.allyAtkPct);
}

/** 罩在 unit 身上的**友军护甲百分比**加成：取最强的一条，不叠乘。 */
export function allyArmorPctOf(s: GameState, unit: Unit): AuraSource | null {
  return bestAllyPctOf(s, unit, (a) => a.allyArmorPct, ATTR_LABELS.allyArmorPct);
}

/**
 * 罩在 `unit` 身上的**任意一条友军光环**，取最强的一条（不叠乘）。
 *
 * ── 为什么是"任意一条"而不是每个属性一个函数（2026-12-14）────────
 *
 * 这里原来只有三个具名函数：`allyAtkPctOf` / `allyArmorPctOf` /
 * `allyTrueDamagePctOf`。第三个是**核心为修真真元单开的**——
 * 而真元改回属性之后，那条就不该再是核心的专用设施了。
 *
 * 现在给一个通用口子：调用方说"我要 `allyTrueDamagePct` 这个键"，
 * 这里负责查表取最大。核心不知道那个键是什么含义。
 *
 * 老的三个具名函数**保留**（面板和 AI 还在用，且它们语义清楚），
 * 但以后新加属性走这一个，别再新开具名函数。
 */
export function allyAuraOf<K extends keyof AuraSpec>(
  s: GameState,
  unit: Unit,
  key: K,
): AuraSpec[K] | undefined {
  let best: AuraSpec | null = null;
  let bestVal = -Infinity;
  for (const ally of s.units) {
    if (ally.id === unit.id || ally.owner !== unit.owner) continue;
    const gap = distBetweenUnits(s, ally, unit);
    for (const a of aurasOfUnit(s, ally)) {
      const v = a[key];
      if (typeof v !== 'number' || v <= 0) continue;
      if (gap > (a.radius ?? 1)) continue;
      if (v > bestVal) {
        bestVal = v;
        best = a;
      }
    }
  }
  return best?.[key];
}

/*
 * 这里原来是 `allyTrueDamagePctOf` —— **核心为修真真元单开的**第三个具名函数。
 *
 * 2026-12-14 真元改回属性之后，修真是通过 `TrueDamageAddCtx.allyAuraPct
 * ('allyTrueDamagePct')` 走通用的 `allyAuraOf` 取数的，核心不再需要一个
 * 专门查"真元加成"的函数。删掉它，`ATTR_LABELS.allyTrueDamagePct`
 * 留着（面板要显示"真元加成"这四个字）。
 */

/** 多兵同时查路线时，施加迟缓、镇压的来源只找一次。距离仍按每个候选落点单独算。 */
function movementAuraSources(s: GameState): Unit[] {
  const cache = memoTable<Unit[]>('movement-aura-sources');
  if (!cache) return s.units;
  return memoByState(cache, s, () => s.units.filter(u =>
    aurasOfUnit(s, u).some(a => a.foeMovePct !== undefined || a.foeMoveFlat !== undefined)));
}

/**
 * 盖在 unit 身上的**敌军移动力留存率**：取最小（最强的那个封锁），没有就是 1。
 *
 * 和 allyAtkPctOf 相反，这里比较的是"越小越强"，所以不能共用同一个比较器。
 */
export function foeMovePctOf(s: GameState, unit: Unit): AuraSource {
  let best: AuraSource = { label: ATTR_LABELS.foeMovePct, value: 1, sourceId: '' };
  for (const foe of movementAuraSources(s)) {
    if (foe.owner === unit.owner) continue;
    const gap = distBetweenUnits(s, foe, unit);
    for (const a of aurasOfUnit(s, foe)) {
      const pct = a.foeMovePct;
      if (!pct || pct >= 1) continue;
      if (gap > (a.radius ?? 1)) continue;
      if (pct < best.value) {
        best = { label: a.label ?? ATTR_LABELS.foeMovePct, value: pct, sourceId: foe.id };
      }
    }
  }
  return best;
}

/**
 * 盖在 unit 身上的**敌军移动力固定扣减**：取最大的一条（最强的那个封锁）。
 *
 * 和 foeMovePctOf 分开是刻意的：一个按比例、一个按固定值，
 * 合并在一个函数里会让"该先乘还是先减"变得含糊。结算顺序由 rules 定：
 * 先乘比例，再减固定值。
 */
export function foeMoveFlatOf(s: GameState, unit: Unit): AuraSource {
  let best: AuraSource = { label: ATTR_LABELS.foeMoveFlat, value: 0, sourceId: '' };
  for (const foe of movementAuraSources(s)) {
    if (foe.owner === unit.owner) continue;
    const gap = distBetweenUnits(s, foe, unit);
    for (const a of aurasOfUnit(s, foe)) {
      const flat = a.foeMoveFlat;
      if (!flat || flat <= 0) continue;
      if (gap > (a.radius ?? 1)) continue;
      if (flat > best.value) {
        best = { label: a.label ?? ATTR_LABELS.foeMoveFlat, value: flat, sourceId: foe.id };
      }
    }
  }
  return best;
}
