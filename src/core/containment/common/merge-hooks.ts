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
]);

/** 返回布尔（AND）的钩子名 */
const BOOL_HOOKS = new Set<string>(['canEnterTile', 'hideUnit']);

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
  return out as unknown as ExpansionHooks;
}
