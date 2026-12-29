/**
 * 对局中途开关世界规则（R2 / D 步，2026-12-20）。
 *
 * `TOGGLE_RULE` 动作的「脑子」在这里：它只算「给了这串 config.expansionIds，
 * 把某条规则开了/关了之后应该长什么样」——纯函数，不改任何状态。
 * `rules.ts` 的 `doToggleRule` 和 `AbilityApi.setRuleOn` 都调这里。
 *
 * 语义（2026-12-24 改：**包和子条目是两件独立的事**）：
 *   · `ruleId` 可以是**包 id**（包本体：它自己的兵种/钩子/规则）也可以是**子条目 id**（那条规则）；
 *   · **开包不会自动带出包里的子条目**（用户 2026-12-24 定）——子条目要自己勾；
 *   · 开子条目：包 id 不在时只写子条目 id（单独开）；包 id 已在（包本体开着）时
 *     保留包 id、把子条目 id 跟在后面（`['containment', 'halving']` 这种写法）；
 *   · 开包 / 开子条目会把它的前置（`requires`）一起打开——不然 `enabledExpansionIds`
 *     会把它剔掉，「开了却没生效」；
 *   · 开之前先查冲突（和面板上勾选一样：冲突就拒绝并指名）；
 *   · 关一个还有别的规则依赖着的前置 → 不拦，**连带把依赖它的包一起关掉**（2026-12-24 作者定）；
 *   · 关掉只是从 `expansionIds` 里拿掉——已经落地的数值不回滚、`unitTypes` 不动。
 *
 * 写法的规矩和 `setup.ts` 一致：按扩展注册顺序排；包 id 在 = 包本体；子条目 id 写出来 = 它开。
 */

import {
  EXPANSIONS,
  aliasExpansionIds,
  conflictsWith,
  expansionById,
  expansionNameOf,
  isKnownRuleId,
  subRuleOwnerOf,
  type Expansion,
} from './expansions.ts';

/** 这次开关的结果：新的写法 + 真正变了哪些规则（给 `onRuleEnabled` / 战报用） */
export interface TogglePlan {
  /** 新的 `config.expansionIds`（按注册顺序 + 包内顺序排好） */
  ids: string[];
  /** false = 幂等 no-op（本来就是这个状态） */
  changed: boolean;
  /** 这次真的从关变开的规则 id（包与子条目粒度） */
  opened: string[];
  /** 这次真的从开变关的规则 id（包与子条目粒度） */
  closed: string[];
}

export type TogglePlanResult = (TogglePlan & { ok: true }) | { ok: false; reason: string };

/** 把一串 config.expansionIds 解析成「开了哪些包本体 / 哪些子条目」 */
interface ParsedSelection {
  /** 包本体开着的包 id */
  packs: Set<string>;
  /** 开着的子条目 id（可能属于任何包） */
  subs: Set<string>;
  /** 不认识的 id（保留原样，别把人家的东西吞掉） */
  unknown: string[];
}

function parseSelection(ids: readonly string[]): ParsedSelection {
  const canon = aliasExpansionIds(ids);
  const packs = new Set<string>();
  const subs = new Set<string>();
  const unknown: string[] = [];
  for (const id of canon) {
    if (expansionById(id)) packs.add(id);
    else if (subRuleOwnerOf(id)) subs.add(id);
    else unknown.push(id);
  }
  return { packs, subs, unknown };
}

/** 把解析结果写回 `config.expansionIds` 的写法（按注册顺序 + 包内顺序） */
function encodeSelection(p: ParsedSelection): string[] {
  const out: string[] = [];
  for (const e of EXPANSIONS) {
    if (p.packs.has(e.id)) out.push(e.id);
    for (const r of e.subRules ?? []) if (p.subs.has(r.id)) out.push(r.id);
  }
  return [...out, ...p.unknown];
}

/** 当前真正生效的规则 id 集合：开着的包本体 + 开着的子条目 */
function activeRuleIds(p: ParsedSelection): Set<string> {
  const out = new Set<string>();
  for (const id of p.packs) out.add(id);
  for (const id of p.subs) out.add(id);
  return out;
}

/** 把所有「包本体或子条目有任一条开着」的包 id 找出来 —— 给依赖检查 / 级联关用 */
function activePacks(p: ParsedSelection): string[] {
  const out: string[] = [];
  for (const e of EXPANSIONS) {
    if (p.packs.has(e.id)) {
      out.push(e.id);
      continue;
    }
    const subs = e.subRules ?? [];
    if (subs.some((r) => p.subs.has(r.id))) out.push(e.id);
  }
  return out;
}

/** 按「当前写法」模拟：把 `ids` 当成已选，问新开 `id` 会和谁冲突 */
function clashWith(ids: readonly string[], id: string): string[] {
  const clashes = new Set(conflictsWith(ids, id));
  /* 子条目写法（`resolveExpansionSelection` 给的是子条目 id）也要按它所属的包判冲突 */
  const p = parseSelection(ids);
  for (const packId of activePacks(p)) {
    if (clashes.has(packId)) continue;
    const a = expansionById(packId);
    const b = expansionById(id);
    if (!a || !b) continue;
    const hit = (a.conflicts ?? []).includes(b.id) || (b.conflicts ?? []).includes(a.id);
    if (hit) clashes.add(packId);
  }
  return [...clashes];
}

/** 把 `pack` 打开（包本体 + 补前置一起） */
function openPackAll(p: ParsedSelection, pack: Expansion): void {
  if (!p.packs.has(pack.id)) p.packs.add(pack.id);
  /* 前置一起开（递归） */
  for (const need of pack.requires ?? []) {
    const q = expansionById(need);
    if (!q) continue;
    if (p.packs.has(q.id)) continue;
    const clash = clashWith(encodeSelection(p), q.id);
    if (clash.length > 0) {
      throw new ToggleError(`「${expansionNameOf(pack.id)}」不能开：它要的前置「${expansionNameOf(q.id)}」和「${clash.map((x) => expansionNameOf(x)).join('、')}」冲突`);
    }
    openPackAll(p, q);
  }
}

/**
 * 把一个包「整个关掉」+ 连带关掉所有依赖它的包（传递闭包）；返回被关掉的包 id 集合。
 *
 * 2026-12-24（用户）：**关包本体 = 把它所有子条目一起关掉**（包没了，子条目没有归属）；
 * 级联关的是**依赖这个包的其他包**（`requires` 指向它 / 指向被关的包）。
 */
function closePackCascade(p: ParsedSelection, pack: Expansion): Set<string> {
  p.packs.delete(pack.id);
  for (const r of pack.subRules ?? []) p.subs.delete(r.id);
  const closedPacks = new Set<string>([pack.id]);
  let grew = true;
  while (grew) {
    grew = false;
    for (const id of activePacks(p)) {
      if (closedPacks.has(id)) continue;
      const req = expansionById(id)?.requires ?? [];
      if (!req.some((need) => closedPacks.has(need))) continue;
      const dep = expansionById(id);
      if (!dep) continue;
      p.packs.delete(dep.id);
      for (const r of dep.subRules ?? []) p.subs.delete(r.id);
      closedPacks.add(dep.id);
      grew = true;
    }
  }
  return closedPacks;
}

class ToggleError extends Error {}

/**
 * 纯函数：给 `ids` 把 `ruleId` 打开 / 关上，返回新的 `config.expansionIds`。
 *
 * 不碰任何全局状态；`rules.ts` 的 `doToggleRule` 负责把结果写回 `state.config` 并补表。
 */
export function planToggleRule(ids: readonly string[], ruleId: string, on: boolean): TogglePlanResult {
  const canon = aliasExpansionIds([ruleId])[0];
  if (!canon || !isKnownRuleId(canon)) return { ok: false, reason: `没有这条规则：${ruleId}` };

  const p = parseSelection(ids);
  const beforeIds = encodeSelection(p);
  const beforeActive = activeRuleIds(p);

  const pack = expansionById(canon);
  const subOwner = subRuleOwnerOf(canon);

  try {
    if (pack) {
      if (on) {
        if (p.packs.has(pack.id)) {
          /* 已经开着：幂等 no-op */
        } else {
          const clash = clashWith(beforeIds, pack.id);
          if (clash.length > 0) {
            return {
              ok: false,
              reason: `「${expansionNameOf(pack.id)}」和「${clash.map((x) => expansionNameOf(x)).join('、')}」冲突：两套规则会互相拆台`,
            };
          }
          openPackAll(p, pack);
        }
      } else {
        /*
         * 关包：把这个包的所有子条目一起关（包没了，子条目没有归属）；
         * 再把**依赖它的包**一起关掉（2026-12-24 作者要求：不要拦住，要级联关）。
         */
        if (p.packs.has(pack.id) || activePacks(p).includes(pack.id)) {
          closePackCascade(p, pack);
        }
      }
    } else if (subOwner) {
      const sub = (subOwner.subRules ?? []).find((r) => r.id === canon);
      if (!sub) return { ok: false, reason: `没有这条规则：${ruleId}` };
      if (on) {
        if (p.subs.has(sub.id)) {
          /* 已经开着：幂等 no-op */
        } else {
          const clash = clashWith(beforeIds, subOwner.id);
          if (clash.length > 0) {
            return {
              ok: false,
              reason: `「${expansionNameOf(sub.id)}」和「${clash.map((x) => expansionNameOf(x)).join('、')}」冲突：两套规则会互相拆台`,
            };
          }
          /* 前置先开（子条目跟着它所属的包的要求） */
          for (const need of subOwner.requires ?? []) {
            const q = expansionById(need);
            if (!q || p.packs.has(q.id)) continue;
            openPackAll(p, q);
          }
          p.subs.add(sub.id);
        }
      } else {
        p.subs.delete(sub.id);
      }
    } else {
      return { ok: false, reason: `没有这条规则：${ruleId}` };
    }
  } catch (err) {
    if (err instanceof ToggleError) return { ok: false, reason: err.message };
    throw err;
  }

  const afterIds = encodeSelection(p);
  const changed = afterIds.length !== beforeIds.length || afterIds.some((x, i) => x !== beforeIds[i]);
  if (!changed) return { ok: true, ids: beforeIds, changed: false, opened: [], closed: [] };

  /* 真正「从关变开 / 从开变关」的规则：before 与 after 的生效集合差 */
  const afterActive = activeRuleIds(p);
  const realOpened = [...afterActive].filter((id) => !beforeActive.has(id));
  const realClosed = [...beforeActive].filter((id) => !afterActive.has(id));
  return {
    ok: true,
    ids: afterIds,
    changed: true,
    opened: realOpened,
    closed: realClosed,
  };
}
