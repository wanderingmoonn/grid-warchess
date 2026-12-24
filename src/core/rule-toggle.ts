/**
 * 对局中途开关世界规则（R2 / D 步，2026-12-20）。
 *
 * `TOGGLE_RULE` 动作的「脑子」在这里：它只算「给了这串 config.expansionIds，
 * 把某条规则开了/关了之后应该长什么样」——纯函数，不改任何状态。
 * `rules.ts` 的 `doToggleRule` 和 `AbilityApi.setRuleOn` 都调这里。
 *
 * 语义（来自 `docs/PLAN-WORLD-RULE-REFACTOR-2026-12-20.md` §2）：
 *   · `ruleId` 可以是**包 id**（整包）也可以是**子条目 id**（那条规则）；
 *   · 开包 / 开子条目会把它的前置（`requires`）一起打开——不然 `enabledExpansionIds`
 *     会把它剔掉，「开了却没生效」；
 *   · 开之前先查冲突（和面板上勾选一样：冲突就拒绝并指名）；
 *   · 关一个还有别的规则依赖着的前置 → 拒绝并指名（别偷偷级联）；
 *   · 关掉只是从 `expansionIds` 里拿掉——已经落地的数值不回滚、`unitTypes` 不动。
 *
 * 写法的规矩和 `setup.ts` 一致：按扩展注册顺序排；整包 → 只写包 id；
 * 「包 + 同包只勾了几条」→ 包 id + 那几条；只写子条目 → 那几条子条目。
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
  /** 这次真的从关变开的规则 id（子条目粒度） */
  opened: string[];
  /** 这次真的从开变关的规则 id（子条目粒度） */
  closed: string[];
}

export type TogglePlanResult = (TogglePlan & { ok: true }) | { ok: false; reason: string };

/** 把一串 config.expansionIds 解析成「每个包现在是什么形态」 */
interface ParsedSelection {
  /** 整包开着的包 id */
  packAll: Set<string>;
  /** 「包 + 同包部分子条目」写法：包 id → 写着的那几条 */
  packPartial: Map<string, Set<string>>;
  /** 只写子条目的写法（包 id 不在）：集合。可能跨包（多个包的子条目单独写） */
  looseSubs: Set<string>;
  /** 不认识的 id（保留原样，别把人家的东西吞掉） */
  unknown: string[];
}

function parseSelection(ids: readonly string[]): ParsedSelection {
  const canon = aliasExpansionIds(ids);
  const packAll = new Set<string>();
  const packPartial = new Map<string, Set<string>>();
  const looseSubs = new Set<string>();
  const unknown: string[] = [];

  for (const e of EXPANSIONS) {
    const subs = (e.subRules ?? []).map((r) => r.id);
    const hasPack = canon.includes(e.id);
    const listed = subs.filter((id) => canon.includes(id));
    if (hasPack && (listed.length === 0 || listed.length === subs.length)) {
      // 包 id 在、没写子条目 = 整包；包 + 写全子条目 = 整包（setup 的规矩）
      packAll.add(e.id);
      continue;
    }
    if (hasPack) {
      packPartial.set(e.id, new Set(listed));
      continue;
    }
    if (listed.length === subs.length && subs.length > 0) {
      // 只写了子条目、但写全了 → 也等于整包
      packAll.add(e.id);
      continue;
    }
    for (const id of listed) looseSubs.add(id);
  }

  for (const id of canon) {
    if (expansionById(id) || subRuleOwnerOf(id)) continue;
    if (packAll.has(id) || packPartial.has(id) || looseSubs.has(id)) continue;
    unknown.push(id);
  }
  return { packAll, packPartial, looseSubs, unknown };
}

/** 把解析结果写回 `config.expansionIds` 的写法（按注册顺序 + 包内顺序） */
function encodeSelection(p: ParsedSelection): string[] {
  const out: string[] = [];
  for (const e of EXPANSIONS) {
    const subs = (e.subRules ?? []).map((r) => r.id);
    if (p.packAll.has(e.id)) {
      out.push(e.id);
      continue;
    }
    const partial = p.packPartial.get(e.id);
    if (partial && partial.size > 0) {
      out.push(e.id, ...subs.filter((id) => partial.has(id)));
      continue;
    }
    const loose = subs.filter((id) => p.looseSubs.has(id));
    out.push(...loose);
  }
  return [...out, ...p.unknown];
}

/** 当前真正生效的规则 id 集合（整包 → 展开成它的全部子条目；子条目 → 它自己） */
function activeRuleIds(p: ParsedSelection): Set<string> {
  const out = new Set<string>();
  for (const e of EXPANSIONS) {
    if (p.packAll.has(e.id)) {
      out.add(e.id);
      for (const r of e.subRules ?? []) out.add(r.id);
      continue;
    }
    const partial = p.packPartial.get(e.id);
    if (partial) for (const id of partial) out.add(id);
  }
  for (const id of p.looseSubs) out.add(id);
  return out;
}

/** 某个包现在有没有「任何一条规则」在生效（整包 / 部分子条目 / 单独子条目） */
function packActive(p: ParsedSelection, pack: Expansion): boolean {
  if (p.packAll.has(pack.id)) return true;
  if (p.packPartial.has(pack.id)) return true;
  const subs = pack.subRules ?? [];
  return subs.some((r) => p.looseSubs.has(r.id));
}

/** 把所有活着的「包」id（整开或部分开）找出来 —— 给依赖检查用 */
function activePacks(p: ParsedSelection): string[] {
  const out: string[] = [];
  for (const e of EXPANSIONS) if (packActive(p, e)) out.push(e.id);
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

/** 把 `pack` 整包打开（补前置一起） */
function openPackAll(p: ParsedSelection, pack: Expansion): void {
  if (!p.packAll.has(pack.id)) {
    p.packAll.add(pack.id);
    p.packPartial.delete(pack.id);
    for (const r of pack.subRules ?? []) p.looseSubs.delete(r.id);
  }
  /* 前置一起开（递归） */
  for (const need of pack.requires ?? []) {
    const q = expansionById(need);
    if (!q) continue;
    if (p.packAll.has(q.id)) continue;
    const clash = clashWith(encodeSelection(p), q.id);
    if (clash.length > 0) {
      throw new ToggleError(`「${expansionNameOf(pack.id)}」不能开：它要的前置「${expansionNameOf(q.id)}」和「${clash.map((x) => expansionNameOf(x)).join('、')}」冲突`);
    }
    openPackAll(p, q);
  }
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
        if (p.packAll.has(pack.id)) {
          /* 已经整包开着：幂等 no-op */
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
        if (packActive(p, pack)) {
          /*
           * 关之前：把依赖它的包**一起关掉**（2026-12-24 作者要求：不要拦住，要级联关）。
           * 依赖可以成链（A requires B、C requires A → 关 B 要连 A、C 一起关），
           * 所以做传递闭包：先关掉 `pack` 本身，再看所有还活着的包里谁的 requires
           * 指向「已经被关掉的那些」，一并关掉，直到没有新的为止。
           */
          p.packAll.delete(pack.id);
          p.packPartial.delete(pack.id);
          for (const r of pack.subRules ?? []) p.looseSubs.delete(r.id);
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
              p.packAll.delete(dep.id);
              p.packPartial.delete(dep.id);
              for (const r of dep.subRules ?? []) p.looseSubs.delete(r.id);
              closedPacks.add(dep.id);
              grew = true;
            }
          }
        }
      }
    } else if (subOwner) {
      const sub = (subOwner.subRules ?? []).find((r) => r.id === canon);
      if (!sub) return { ok: false, reason: `没有这条规则：${ruleId}` };
      if (on) {
        if (p.packAll.has(subOwner.id) || beforeActive.has(sub.id)) {
          /* 已经开着：幂等 no-op */
        } else {
          const clash = clashWith(beforeIds, subOwner.id);
          if (clash.length > 0) {
            return {
              ok: false,
              reason: `「${expansionNameOf(sub.id)}」和「${clash.map((x) => expansionNameOf(x)).join('、')}」冲突：两套规则会互相拆台`,
            };
          }
          /* 前置先开（子条目跟着它所属的包） */
          for (const need of subOwner.requires ?? []) {
            const q = expansionById(need);
            if (!q || p.packAll.has(q.id)) continue;
            openPackAll(p, q);
          }
          const subs = (subOwner.subRules ?? []).map((r) => r.id);
          const hadPartial = p.packPartial.get(subOwner.id);
          if (hadPartial) {
            hadPartial.add(sub.id);
            if (hadPartial.size === subs.length) {
              /* 凑满 → 收成整包 */
              p.packPartial.delete(subOwner.id);
              p.packAll.add(subOwner.id);
            }
          } else {
            /* 包 id 不在 → 只写这一条子条目（单独写法） */
            p.looseSubs.add(sub.id);
          }
        }
      } else {
        if (p.packAll.has(subOwner.id)) {
          /* 整包开着 → 变成「包 + 其余所有子条目」 */
          p.packAll.delete(subOwner.id);
          const rest = new Set((subOwner.subRules ?? []).map((r) => r.id).filter((x) => x !== sub.id));
          if (rest.size > 0) p.packPartial.set(subOwner.id, rest);
        } else if (p.packPartial.has(subOwner.id)) {
          const partial = p.packPartial.get(subOwner.id)!;
          if (partial.has(sub.id)) {
            partial.delete(sub.id);
            if (partial.size === 0) p.packPartial.delete(subOwner.id);
          }
        } else if (p.looseSubs.has(sub.id)) {
          p.looseSubs.delete(sub.id);
        }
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
