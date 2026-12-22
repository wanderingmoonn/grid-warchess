/**
 * 「收容」包 · 把多个收容物模块的钩子**按钩子名合并**（2026-12-17 加）。
 *
 * 为什么需要：以前 `CONTAINMENT.hooks` 用对象展开 `{...A.hooks, ...B.hooks}`——
 * 同名钩子（modifyArmor / modifyMove / modifyAttacks…）会被后一个直接覆盖。
 * 踩过的雷：不灭孽蜥的 modifyMove 把雕像的「凝视」modifyMove 顶掉（被凝视的雕像还能动）。
 *
 * 现在按钩子名分类合并：
 *   · **无值钩子**（onTurnStart / onUnitKilled / onUnitDamaged / onStrike / onTurnEnd …
 *     返回 void 的）：按模块顺序**逐个调用**；
 *   · **值钩子**（modifyArmor / modifyDamage / modifyMove / modifyVision / modifyRange /
 *     modifyAttacks / modifySplash / modifyStatAtk / modifyStepCost / absorbDamage /
 *     redirectDamage / extraVision / extraVisionBoard / getTilePanelLines / canEnterTile …）：
 *     按模块顺序**串联**——上一个的输出当下一格的输入（返回 boolean 的取 AND；数组合并）。
 *
 * 实现：不写死钩子名——用一个「是否为无值钩子」的白名单 + 默认当值钩子处理。
 */
import type { ExpansionHooks } from '../../expansions.ts';

/** 返回 void 的钩子名（逐个调用，不看返回值） */
const VOID_HOOKS = new Set<string>([
  'onTurnStart',
  'onTurnEnd',
  'onUnitKilled',
  'onUnitDamaged',
  'onDealDamage',
  'onMatchStart',
  'onUnitBuilt',
  /* 2026-12-21 R4 / B 步：单位每走一格（螺旋路等）——按模块顺序逐个调 */
  'onUnitStep',
]);

/** 返回布尔（AND）的钩子名 */
const BOOL_HOOKS = new Set<string>(['canEnterTile', 'hideUnit']);

/**
 * **数值型钩子的伴随深度**（2026-12-22，法棍的「攻击不能减小伤害」用）。
 *
 * `absorbDamageDepth` 不是函数，是 `absorbDamage` 那条钩子的**信息深度**。
 * `mergeHooks` 只合并函数（`typeof f === 'function'` 才收），数值字段会被整个丢掉
 * → 合并后 `CONTAINMENT.hooks.absorbDamageDepth` 是 undefined。这里按名字配对：
 * 合并完 `absorbDamage` 后，把各模块的 `absorbDamageDepth` 取**最大值**塞进
 * `extraNumberHooks`（显式数值字段），最后挂到合并结果上。
 */
const COMPANION_NUMBER_HOOKS: Array<[fn: string, field: string]> = [
  ['absorbDamage', 'absorbDamageDepth'],
];

/**
 * 「返回什么就用什么、谁先说了算」的钩子（2026-12-22 R4 / B 步）。
 *
 * `hideTerrain`：某个视角下这格"看起来是什么地形"——第一个返回了（非 undefined）的就用它的，
 * 后面的不再覆盖（多个收容物都想伪装同一格时，按模块顺序先到先得）。
 */
const FIRST_ANSWER_HOOKS = new Set<string>(['hideTerrain']);

/** 值钩子 → 入参里那个“值”的字段名（串联时写回这个字段） */
const VALUE_FIELD: Record<string, string> = {
  modifyArmor: 'armor',
  modifyDamage: 'damage',
  modifyMove: 'move',
  modifyVision: 'base',
  modifyRange: 'range',
  modifyAttacks: 'attacks',
  modifySplash: 'splash',
  modifyStatAtk: 'atk',
  modifySiegeDamage: 'damage',
  modifyCost: 'cost',
  modifyResourceCost: 'cost',
  modifyCityRegen: 'regen',
  modifyStepCost: 'cost',
  modifyRangeAgainst: 'range',
  modifyTrueDamage: 'damage',
  /* 2026-12-21 R4 / B 步：单位高度修正（入参 base → 返回值）——多个收容物挂时串起来 */
  unitHeightAdjust: 'base',
  /*
   * 2026-12-19：absorbDamage 是「返回吸收了多少点」的钩子（`hurtUnit` 里
   * `toHp = max(0, toHp - absorbed)`）。蜡像的锁血（ward.ts）与瘦长鬼影的锁血都在它上面；
   * 之前这里没登记 → 合并后只剩第一个（蜡像）的，第二个直接丢。照「伤害被一步步吃光」
   * 串起来：前一个把 amount 吃掉多少，入参 amount 就减多少（吃掉的总和就是返回值）。
   */
  absorbDamage: 'amount',
};

/** 返回数组（合并）的钩子名 */
const ARRAY_HOOKS = new Set<string>(['extraVision', 'extraVisionBoard', 'getTilePanelLines', 'marks', 'redactUnit']);

type AnyHook = (c: any) => any;

export function mergeHooks(list: Array<ExpansionHooks | undefined>): ExpansionHooks {
  const out: Record<string, AnyHook> = {};
  const names = new Set<string>();
  for (const h of list) {
    if (!h) continue;
    for (const k of Object.keys(h)) {
      if ((h as Record<string, unknown>)[k] !== undefined) names.add(k);
    }
  }
  for (const name of names) {
    const fns = list.map((h) => (h as Record<string, unknown> | undefined)?.[name]).filter((f): f is AnyHook => typeof f === 'function');
    if (fns.length === 0) continue;
    if (fns.length === 1) {
      out[name] = fns[0]!;
      continue;
    }
    if (VOID_HOOKS.has(name)) {
      out[name] = (c: unknown) => {
        for (const f of fns) f(c);
      };
    } else if (FIRST_ANSWER_HOOKS.has(name)) {
      out[name] = (c: unknown) => {
        for (const f of fns) {
          const r = f(c);
          if (r !== undefined && r !== null && r !== false) return r;
        }
        return undefined;
      };
    } else if (BOOL_HOOKS.has(name)) {
      out[name] = (c: unknown) => {
        // 任一返回 false → false（比如 canEnterTile：任何一条说不能进就不能进）
        let ok = true;
        for (const f of fns) {
          const r = f(c);
          if (r === false) ok = false;
        }
        return ok;
      };
    } else if (ARRAY_HOOKS.has(name)) {
      out[name] = (c: unknown) => fns.flatMap((f) => (Array.isArray(f(c)) ? f(c) : []));
    } else {
      /*
       * 值钩子：串联——上一格的返回值写回入参的对应字段，再喂给下一格。
       * 字段名对照（入参里那个"值"的字段）：modifyArmor→armor、modifyDamage→damage、
       * modifyMove→move、modifyVision→base、modifyRange→range、modifyAttacks→attacks、
       * modifySplash→splash、modifyStatAtk→atk。其它没登记的：没有"值字段"，不串联
       * （只保留第一个的结果——一般没这种）。
       */
      const field = VALUE_FIELD[name];
      if (!field) {
        out[name] = fns[0]!;
      } else if (name === 'absorbDamage') {
        // 返回「吸收了多少」的钩子：逐个问，剩余量递减，返回总共吸收了多少
        out[name] = (c: unknown) => {
          let remaining = Number((c as { amount?: number })?.amount ?? 0);
          let total = 0;
          for (const f of fns) {
            if (remaining <= 0) break;
            const got = Number(f({ ...(c as object), amount: remaining }) ?? 0);
            if (got > 0) {
              total += got;
              remaining = Math.max(0, remaining - got);
            }
          }
          return total;
        };
      } else {
        out[name] = (c: unknown) => {
          let cur = { ...(c as Record<string, unknown>) };
          let last: unknown;
          for (const f of fns) {
            last = f(cur);
            cur = { ...cur, [field]: last };
          }
          return last;
        };
      }
    }
  }
  /* 2026-12-22：把各模块的 `absorbDamageDepth` 这类「伴随深度」合并成最大的一条 */
  for (const [fn, field] of COMPANION_NUMBER_HOOKS) {
    if (!out[fn]) continue;
    let best = 0;
    for (const h of list) {
      const v = (h as Record<string, unknown> | undefined)?.[field];
      if (typeof v === 'number' && Number.isFinite(v) && v > best) best = v;
    }
    (out as Record<string, unknown>)[field] = best;
  }
  return out as unknown as ExpansionHooks;
}
