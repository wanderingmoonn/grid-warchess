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
  /* 收入刚结算完（R4 / D1「半衰期」）——无值钩子，多个模块都挂时逐个调 */
  'onIncomeSettled',
  /* 一圈走完（R4 / D3「常态」）——无值钩子 */
  'onRoundEnd',
  'onWorldEvent',
  'onTurnEnd',
  'onUnitKilled',
  'onUnitDamaged',
  /* 真实攻城结算后的通知（2027-01-02：不灭孽蜥砸城不破防也翻倍）——无值钩子 */
  'onSiegeStrike',
  'onDealDamage',
  'onMatchStart',
  'onUnitBuilt',
  /* 单位每走一格（螺旋路等）——按模块顺序逐个调 */
  'onUnitStep',
  /* 规则「开始生效」的那一刻（R2 加的钩子，收容包的「世界规则型 / 能力型」
   * 收容物以后会用；之前没登记 → 多个模块都挂时会被当值钩子只留第一个）。 */
  'onRuleEnabled',
  /* 顺手查出来的：同是「事件 / 通知」的钩子，多个模块都挂也该逐个调，
   * 不是只留第一个（`BOOL_HOOKS` 里的 canEnterTile / hideUnit 仍然是 AND）。 */
  'onCityRazed',
  'onUnitSpawned',
  'onUnitEnteredFromOutside',
  'onItemEnteredFromOutside',
  'onTerrainEnteredFromOutside',
  /* ⚠️ 2026-12-25：不要放进 VOID_HOOKS——`on*EnteredFromOutside` 返回 boolean
   * （true = 我认领了这次纳入；核心 `fireExternalEnter` 看返回值，false 会掉进「默认落地」兜底，
   * 能力型（幸运儿/勺子）就会被当成「没人认领」而放成地上一个空单位）。 */
  /* 'onAbilityEnteredFromOutside', 已挪到 ANY_TRUE_HOOKS */
  'onRuleEnteredFromOutside',
  /* onUnitAction 返回「拒绝理由」字符串 / null（成功）——不是 void：
   * 多个模块都会挂，只会有「在 unitActions 里列出了这个 id」的那个返回非空，
   * 所以要保留它的返回值（FIRST_ANSWER_HOOKS），不能当无值钩子丢掉（2026-12-25 发现：
   * 以前被并到 VOID_HOOKS，锚升级时「金币不足」的拒绝理由被吞掉、applyAction 仍 ok=true）。 */
  'damageReduceDenied',
  /* 单位走完一步后改 moved（神速）——返回 boolean（false = 改回 false），
   * 多个模块都挂时要逐个调、任一 false 即 false，不能只留第一个。 */
  'afterMove',
]);

/** 返回布尔（AND）的钩子名 */
const BOOL_HOOKS = new Set<string>(['canEnterTile', 'hideUnit']);

/** 「任一说否决就算否决」的钩子（OR）：`rejectEffect` —— 多个模块任一返回 true → 无效化；
 *  `interceptDeath` —— 多个模块任一返回 true → 拦下这次死亡（R4 / D4「死亡终结」）。 */
const ANY_TRUE_HOOKS = new Set<string>(['rejectEffect', 'interceptDeath', 'onAbilityEnteredFromOutside']);


/**
 * 「返回什么就用什么、谁先说了算」的钩子。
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
  /* 注意：unitHeightAdjust 不在这里——它是「在 base 基础上加减一个修正量」，
   * 多个收容物同时挂时要**相加**（见下面 special 分支）。以前当成「返回新 base」
   * 串联，结果螺旋路（唯一挂着它的）把地形高度整段顶掉（base 1 → 0）：
   * 单位站在台地/丘陵上高度反而变成 0 → 视线全被遮挡（实机报「全台地地图
   * 射手的视野只有一圈」）。*/
  /*
   * 2026-12-19：absorbDamage 是「返回吸收了多少点」的钩子（`hurtUnit` 里
   * `toHp = max(0, toHp - absorbed)`）。蜡像的锁血（ward.ts）与瘦长鬼影的锁血都在它上面；
   * 之前这里没登记 → 合并后只剩第一个（蜡像）的，第二个直接丢。照「伤害被一步步吃光」
   * 串起来：前一个把 amount 吃掉多少，入参 amount 就减多少（吃掉的总和就是返回值）。
   */
  absorbDamage: 'amount',
};

/** 返回数组（合并）的钩子名 */
const ARRAY_HOOKS = new Set<string>(['extraVision', 'extraVisionBoard', 'getTilePanelLines', 'marks', 'redactUnit', 'unitActions']);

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
    if (fns.length === 1 && name !== 'unitHeightAdjust') {
      out[name] = fns[0]!;
      continue;
    }
    if (VOID_HOOKS.has(name)) {
      out[name] = (c: unknown) => {
        for (const f of fns) f(c);
      };
    } else if (name === 'onUnitAction') {
      /* 每个模块的 onUnitAction 只认领它自己 unitActions 里列了的那几个 id；对别的 id
       * 有的模块返回 `'不认识的操作'`（弹力球），有的返回 `'不认识的锚操作'`（现实稳定锚）。
       * 调用方（`doUnitAction`）已经先按「谁在 unitActions 里列了它」挑过扩展，但这里拿到的是
       * **合并后的**钩子，所以要把所有模块都问一遍、**以「成功（null/undefined）」为准**：
       *   · 有模块返回 null / undefined → 它认领了这个操作并成功 → 返回 null（成功）；
       *   · 所有模块都返回字符串 → 取第一个（拒绝理由）。
       * 以前这里被并到 VOID_HOOKS（返回值直接丢掉）→ 拒绝理由全失效（2026-12-25 发现）。 */
      out[name] = (c: unknown) => {
        let firstReject: string | undefined;
        for (const f of fns) {
          const r = f(c);
          if (r === null || r === undefined) return null;
          if (firstReject === undefined && typeof r === 'string') firstReject = r;
        }
        return firstReject ?? null;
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
    } else if (ANY_TRUE_HOOKS.has(name)) {
      out[name] = (c: unknown) => {
        // 任一返回 true → true（rejectEffect：有谁说要无效化就算无效化）；
        // interceptDeath 可以返回 `{ block: true, depth }`（带拦截方自己的能力深度）——
        // 保留对象结果（取第一个带 block 的对象），不被吞成 false。
        let obj: { block: boolean; depth?: number; blockLog?: boolean } | null = null;
        for (const f of fns) {
          const r = f(c) as boolean | { block: boolean; depth?: number; blockLog?: boolean } | undefined;
          if (r === true) return true;
          if (r && typeof r === 'object' && r.block === true && obj === null) obj = r;
        }
        return obj ?? false;
      };
    } else if (ARRAY_HOOKS.has(name)) {
      /* 每个函数只调一次：以前 `Array.isArray(f(c)) ? f(c) : []` 把 f 调了两遍（纯函数看不出，带副作用的会算两次） */
      out[name] = (c: unknown) => fns.flatMap((f) => { const r = f(c); return Array.isArray(r) ? r : []; });
    } else {
      /*
       * 值钩子：串联——上一格的返回值写回入参的对应字段，再喂给下一格。
       * 字段名对照（入参里那个"值"的字段）：modifyArmor→armor、modifyDamage→damage、
       * modifyMove→move、modifyVision→base、modifyRange→range、modifyAttacks→attacks、
       * modifySplash→splash、modifyStatAtk→atk。其它没登记的：没有"值字段"，不串联
       * （只保留第一个的结果——一般没这种）。
       */
      const field = VALUE_FIELD[name];
      if (name === 'unitHeightAdjust') {
        /*
         * 单位高度修正：每个模块返回「在 base 上加减多少」，**相加**（base + Σdelta）。
         * 没有一个模块返回（都是 undefined）→ 用 base。
         */
        out[name] = (c: unknown) => {
          const cc = c as { base?: number };
          const base = Number(cc?.base ?? 0);
          let delta = 0;
          let any = false;
          for (const f of fns) {
            const v = Number(f(c) ?? 0);
            if (Number.isFinite(v)) { delta += v; any = true; }
          }
          return any ? base + delta : base;
        };
      } else if (name === 'absorbDamageDepth' || name === 'onBeforeLoseHpDepth') {
        /* 按 victim 报深度（absorb：蜡像 100 / 瘦长 1000；onBeforeLoseHp：生物力场 37）→ 取最大 */
        out[name] = (c: unknown) => {
          let max = 0;
          for (const f of fns) {
            const v = Number(f(c) ?? 0);
            if (Number.isFinite(v) && v > max) max = v;
          }
          return max;
        };
      } else if (name === 'onBeforeLoseHp') {
        /* 「即将掉血前」减伤：多个模块各自返回「减掉多少」→ 累加（剩余量递减） */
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
      } else if (!field) {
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
  return out as unknown as ExpansionHooks;
}
