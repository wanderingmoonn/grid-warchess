/**
 * 物品与装备（起）—— **单位级别**的、全仓一套形状。
 *
 * ══════════════════════════════════════════════════════════════════════
 *  C 步：定义 + 注册 + 槽位表 + 实例增删（全是纯函数 / 一张表）。
 *  动作（拾取/使用/放下）、旧三处并表、界面，在后面步骤里接——
 *  这里只立插座，不改任何现有玩法。
 * ══════════════════════════════════════════════════════════════════════
 *
 * ── 五条口径（用户 2026-12-20 拍板，见 docs/PLAN-ITEM-REFACTOR-2026-12-20.md §2）──
 *
 *   1. **定义跟着扩展走**：`Expansion.items`（`ItemDef[]`），核心本体写 `owner: 'core'`。
 *      注册表是**全量**的（像 `marks.ts` / `terrain-defs.ts`）：存档里的物品 id 要能跨局、
 *      跨机器查得到；"这一局能不能拿到"才看启用了哪些扩展（`itemTableFor`）。
 *   2. **实例存在 `Unit.items`**，每件只记「是哪件、占哪种槽、还剩几次、是否生效中」；
 *      效果不写函数——走能力（`ItemDef.ability` 指过去的能力的 hooks）。
 *   3. **槽位按「类型」不是物理格子**：`slot` 就是槽位类型的名字（`gear` / `main` / …）；
 *      "背包" = `bagOf` 这个按类型分组的容量视图。
 *      上限来源：兵种 `UnitTypeDef.slots`（装甲 5 类）∪ 各启用扩展的 `Expansion.slots`
 *      ∪ 默认 `gear: 3`（远征那 3 格）。
 *   4. **生效方式**（`activate`）：`passive` 进背包就生效；`active` 要点一下才生效。
 *   5. **可见性**（`visible`）：`always` / `never` / `whenActive`（激活时才被对手看见）。
 *      "装备了的" = 在单位背包里**生效中**的物品。
 *
 * ── 红线 ─────────────────────────────────────────────────────────────
 *
 * 本文件是纯函数 + 一张注册表：不许 import `rules.ts`（会和它成环）。
 * 类型只 `import type`，和 `marks.ts` 同一个写法。
 */
import type { GameState, ItemDef, ItemInstance, SlotDef, Unit } from './types.ts';
import type { AbilityHooks, ItemUseCtx } from './ability-hooks.ts';
import type { AbilityDef } from './abilities.ts';
import { godFreeItem } from './types.ts';
import { enabledExpansionIds, EXPANSIONS } from './expansions.ts';
import { notifyItemAdded } from './containment/common/item-added-hook.ts';
import { lookupAbility } from './containment/common/ability-lookup-hook.ts';

/** 默认槽位：每个单位都有 3 格通用的「装备/携带」格（远征 3 格的来源） */
export const DEFAULT_GEAR_SLOTS = 3;

/**
 * 「不占槽」的槽位类型（2026-12-22 R4 / C 步：收容物的物品型收容物用）。
 *
 * 口径：**任何单位都没有「这类槽」的上限，也永远不嫌它满**——写这个槽的物品
 * 放进背包什么都不占（不挤 `gear` 的 3 格），`canAddItem` 放行、`slotUsedOf`
 * 数它但不拦。它是给「收容物物品」留的那一类（`ItemDef.traits` 多形态归并同批）。
 *
 * 为什么不写 `slot: 'gear'`：那样会和远征装备抢 3 格（用户 2026-12-22：收容物
 * 都不占用槽位）。为什么只用一个固定名而不是让每件自己定：背包按 `slot` 分组，
 * 一个名字 = 一个「收容物物品」分组，面板/规则书自动归到一起。
 */
export const SLOT_ANOMALY = 'anomaly';

/** 槽位类型（自由字符串；内置这些是拿给查的常量） */
export const CORE_SLOTS = ['gear', 'pill', 'sea', 'book'] as const;

/**
 * 给玩家看的槽位名（面板上的小标题用；没登记的槽位就原样显示英文 id）。
 *
 * 2026-12-20 用户：面板上印着「pill 0/7」「gear」——那是给程序看的 id，不是给玩家看的。
 */
export const SLOT_NAMES: Record<string, string> = {
  gear: '装备',
  pill: '丹药',
  sea: '识海',
  book: '藏书',
  anomaly: '收容物',
  main: '主武器',
  sub: '副武器',
  plate: '装甲板',
  system: '系统',
  device: '设备',
};

/** 藏书槽的容量下限（藏经阁的「书架」写死 2） */
export const LIBRARY_BOOK_SLOTS = 2;

/** 槽位的中文名（没登记的返回原 id） */
export function slotNameOf(slot: string): string {
  return SLOT_NAMES[slot] ?? slot;
}

// ── 注册表（全量） ────────────────────────────────────────────────

const defs = new Map<string, ItemDef>();

/** 登记一种物品。同 id 重复登记：后来的覆盖（测试里临时挂假物品用得上） */
export function registerItem(def: ItemDef): void {
  defs.set(def.id, def);
  /* 放进某个扩展的 `Expansion.items` 里也登记一次（定义表全量可查；本局表仍按启用来） */
  for (const e of EXPANSIONS) {
    if (!Array.isArray(e.items)) continue;
    for (const d of e.items) if (d.id === def.id) defs.set(def.id, d);
    for (const r of e.subRules ?? []) for (const d of r.items ?? []) if (d.id === def.id) defs.set(def.id, d);
  }
}

export function itemDefOf(id: string): ItemDef | undefined {
  const reg = defs.get(id);
  if (reg) return reg;
  for (const e of [...EXPANSIONS, ...EXPANSIONS.flatMap((x) => x.subRules ?? [])]) {
    for (const d of e.items ?? []) if (d.id === id) return d;
  }
  return undefined;
}

export function allItemDefs(): ItemDef[] {
  return [...defs.values()];
}

/** 某个扩展声明了哪些物品 */
export function itemsOfExpansion(expansionId: string): ItemDef[] {
  return [...defs.values()].filter((d) => d.owner === expansionId);
}

// ── 游戏内的物品表（按启用的扩展过滤） ─────────────────────────────

/** 本局的物品定义表（id → 定义；存进 `state.itemTable`，JSON 可序列化） */
export type ItemTable = Record<string, ItemDef>;

/**
 * 这一局的物品定义表：按本局启用的扩展从 `Expansion.items` 拼出来。
 *
 * 什么时候重建：`createMatch`、`TOGGLE_RULE`、读档 `finishDecode`。
 * 查询一律走 `itemDefIn(s, id)`：**先查本局表、再退回全量注册表**——
 * 全量兜底是为了让"关掉扩展后的老存档里还躺着的物品"还能被读出来（只是拿不到新的）。
 */
export function itemTableFor(expansionIds: readonly string[]): ItemTable {
  const on = enabledExpansionIds(expansionIds);
  const out: ItemTable = {};
  /* 包本身开的：它自己 + 它的子条目里的物品（只开某条子条目时也认） */
  for (const e of EXPANSIONS) {
    if (on.has(e.id)) {
      for (const d of e.items ?? []) out[d.id] = d;
      for (const r of e.subRules ?? []) for (const d of r.items ?? []) out[d.id] = d;
    } else {
      for (const r of e.subRules ?? []) {
        if (!on.has(r.id)) continue;
        for (const d of r.items ?? []) out[d.id] = d;
      }
    }
  }
  /* 兜底：按 owner 直接查 `Expansion.items`（测试里临时 push 进 EXPANSIONS 的假包、或 `registerItem` 登记进来的物品） */
  for (const d of defs.values()) {
    if (!Object.hasOwn(out, d.id) && on.has(d.owner) && d.owner !== 'core') out[d.id] = d;
  }
  for (const e of EXPANSIONS) {
    if (!on.has(e.id)) continue;
    for (const d of e.items ?? []) if (!Object.hasOwn(out, d.id)) out[d.id] = d;
  }
  /* 核心本体（`owner:'core'`，比如远征那批装备）属于任何一局，总是在本局表里 */
  for (const d of defs.values()) {
    if (d.owner === 'core') out[d.id] = d;
  }
  return out;
}

/**
 * 物品**自己的那条能力**的 id 列表（2026-12-23「物品能力化」）。
 *
 * 口径：一件物品挂的能力 = `ItemDef.ability` 指的那条；没有 `ability` 但它的
 * 名称是能力 id 的（旧写法）——不盲猜，只认 `ability`。
 * 返回空数组 = 这件物品没挂能力。
 */
export function itemAbilityIdsOf(def: ItemDef | undefined): string[] {
  if (!def?.ability) return [];
  return [def.ability];
}

/** 物品挂没挂「带某个物品钩子」的能力（`onEquip` / `onUnequip` / `onUse` / `canUse`）——看定义在不在，不看运行态 */
export function itemHasHook(def: ItemDef | undefined, hook: 'onEquip' | 'onUnequip' | 'onUse' | 'canUse'): boolean {
  const id = def?.ability;
  if (!id) return false;
  const a = lookupAbility(id);
  return !!a?.hooks?.[hook];
}

/** 物品那条能力的能力定义（`ItemDef.ability` → 查表）；没有/查不到返回 undefined */
export function itemAbilityDefOf(def: ItemDef | undefined): AbilityDef | undefined {
  return def?.ability ? lookupAbility(def.ability) : undefined;
}

/** 本局这一局里能查到的物品定义（先查本局表，查不到退回全量） */
export function itemDefIn(s: GameState, id: string): ItemDef | undefined {
  if (s.itemTable && Object.hasOwn(s.itemTable, id)) return s.itemTable[id];
  const hit = resolveDef(id);
  if (hit) return hit;
  /* 远征许可（`permit:<兵种>`）是按兵种现造的：不在本局表里，查注册表也没有——按 id 认 */
  if (id.startsWith('permit:')) {
    return {
      id, name: id.slice(7), summary: '占1格 · 回基地解锁兵种',
      owner: 'core', slot: 'gear', activate: 'passive', visible: 'always',
    };
  }
  return undefined;
}

/** 找定义：本局表 → 全量注册表 → 扩展声明（没开/没登记时兜底认人） */
function resolveDef(id: string): ItemDef | undefined {
  const reg = defs.get(id);
  if (reg) return reg;
  for (const e of EXPANSIONS) {
    for (const d of e.items ?? []) if (d.id === id) return d;
    for (const r of e.subRules ?? []) for (const d of r.items ?? []) if (d.id === id) return d;
  }
  return undefined;
}

/** 本局能拿到的物品（按本局表） */
export function itemsAvailable(s: GameState): ItemDef[] {
  return Object.values(s.itemTable ?? {});
}

// ── 槽位表 ────────────────────────────────────────────────────────

/**
 * 一个单位此刻的槽位上限表（类型 → 数量）。
 *
 * 来源三处，叠起来：
 *   1. 兵种的 `UnitTypeDef.slots`（装甲 5 类）——直接抄成槽位上限；
 *   2. 本局启用扩展的 `Expansion.slots`（修真 `pill` 按境界算、`sea` 无上限）；
 *   3. 默认：没有声明 `gear` 的，给 `DEFAULT_GEAR_SLOTS`（远征的 3 格）。
 */
export function slotCapsOf(s: GameState, u: Unit): Array<{ slot: string; cap: number }> {
  const caps = new Map<string, number>();
  const def = s.unitTypes[u.type];

  // 1) 兵种的装甲槽位
  const armor = def?.slots;
  if (armor) {
    for (const [k, n] of Object.entries(armor)) {
      if (typeof n === 'number' && n > 0) caps.set(k, (caps.get(k) ?? 0) + n);
    }
  }

  // 2) 扩展声明的槽位（按包）：这一局开着的包都会给槽位（按 `cap(u, s)` 现算）
  const on = enabledExpansionIds(s.config.expansionIds ?? []);
  const seen = new Set<string>();
  for (const e of EXPANSIONS) {
    const list = [
      ...(on.has(e.id) ? (e.slots ?? []) : []),
      ...(e.subRules ?? []).flatMap((r) => (on.has(r.id) ? (r.slots ?? []) : [])),
    ];
    for (const sd of list) {
      const key = e.id + ':' + sd.slot;
      if (seen.has(key)) continue;
      seen.add(key);
      addSlotCap(caps, s, u, sd);
    }
  }
  /*
   * 3) 有些槽位是**跟着单位自己走的**，不属于任何扩展的 `Expansion.slots`：
   *   · 修士的 `book`（法术位）= ⌊境界 ÷ 2⌋ —— 法宝/法术书按法术位算。
   *     这里不 import 修真（会成环），只认**定义表里属于 `cultivation` 的 book 物品**的
   *     持有者给槽位：谁的 `unitTypes` 里带 `slots.book` 用兵种的，否则不给（藏经阁书架
   *     写在兵种 `slots` 上）。
   * 实现上：看单位是否「修士」——借 `s.unitTypes[u.type]?.slots?.book`；修士的 book 槽
   * 由 `cultivation` 扩展的 `slots` 声明里用 `cap: (u) => 0` 不行（要读境界）……
   * 所以这里只补一条：`unitTypes[u.type]?.slots?.book` 在兵种上**写了的**已经由第 1 步
   * 算过；修士的 book 槽由 `Expansion.slots` 的 `book` 声明给（见 `cultivation-packs.ts`，
   * 里面用 `getRank` 算 `⌊境界/2⌋`，但只给带 `qi` 系（有 mana）的单位）。
   */


  // 3) 默认 gear 3
  if (!caps.has('gear')) caps.set('gear', DEFAULT_GEAR_SLOTS);
  /* 4) 「不占槽」的槽（收容物物品，2026-12-22）：永远不设上限、任何单位都有——
   *    背包视图按它单独分一组（`slotNameOf('anomaly')` = 收容物）。 */
  caps.set(SLOT_ANOMALY, Number.POSITIVE_INFINITY);
  return [...caps.entries()].map(([slot, cap]) => ({ slot, cap }));
}

function addSlotCap(caps: Map<string, number>, s: GameState, u: Unit, sd: SlotDef): void {
  const n = typeof sd.cap === 'function' ? sd.cap(u, s) : sd.cap;
  if (!Number.isFinite(n) || n <= 0) return;
  caps.set(sd.slot, Math.max(caps.get(sd.slot) ?? 0, Math.floor(n)));
}

/** 单位在某一类槽上有几个位置（0 = 没有这种槽） */
export function slotCapOf(s: GameState, u: Unit, slot: string): number {
  const hit = slotCapsOf(s, u).find((c) => c.slot === slot);
  return hit?.cap ?? 0;
}

/** 这一类槽已经用掉几个 */
export function slotUsedOf(u: Unit, slot: string): number {
  return itemsOf(u).filter((it) => it.slot === slot).length;
}

// ── 实例 ──────────────────────────────────────────────────────────

export function itemsOf(u: Unit): ItemInstance[] {
  return Array.isArray(u.items) ? u.items : [];
}

/** 这一件此刻生效着吗：被动生效的进背包就算；手动生效的看 `on` */
export function isItemActive(def: ItemDef, item: ItemInstance): boolean {
  return def.activate === 'passive' ? true : item.on === true;
}

export function itemUidOf(u: Unit, uid: string): ItemInstance | undefined {
  return itemsOf(u).find((it) => it.uid === uid);
}

/**
 * 能不能把这一件放进这个单位的背包。
 *
 * 只看两件事：定义认得（注册表里有 / 本局表里有）；它那种槽这个单位还有空位。
 * 返回 null = 可以；返回字符串 = 不能的原因（面板直接印）。
 */
export function canAddItem(s: GameState, u: Unit, def: ItemDef): string | null {
  /* 远征许可（`permit:<兵种>`）是按兵种现造的定义、不在本局表里：它属于核心本体，永远可拿 */
  const corePermit = def.id.startsWith('permit:') && def.owner === 'core';
  if (s.itemTable && !corePermit && !Object.hasOwn(s.itemTable, def.id)) return `本局没有「${def.name}」（扩展没开）`;
  const cap = slotCapOf(s, u, def.slot);
  if (cap <= 0) return `${s.unitTypes[u.type]?.name ?? u.type}没有「${slotNameOf(def.slot)}」这类槽`;
  /* 「不占槽」的槽（收容物物品，2026-12-22）：cap 是 Infinity，永远不嫌满——跳过上限检查 */
  if (cap === Number.POSITIVE_INFINITY) return null;
  if (slotUsedOf(u, def.slot) >= cap) {
    /* 上帝模式塞物品（`godFreeItem`）：**不算槽位上限**（槽位类型仍要认，见上） */
    if (!godFreeItem(s)) {
      return `「${slotNameOf(def.slot)}」槽满了（${slotUsedOf(u, def.slot)} / ${cap}）`;
    }
  }
  return null;
}

/** 能不能捡（走上去自动捡和点击拾取共用这一个判断） */
export function canPickUp(s: GameState, u: Unit, def: ItemDef): string | null {
  return canAddItem(s, u, def);
}

/** 发一个物品实例的唯一号（和 marks 的 `nextMarkSeq` 一个套路，保证可复现） */
function nextItemUid(s: GameState, u: Unit): string {
  let n = Math.max(1, s.nextItemSeq ?? 1);
  for (;;) {
    const uid = `i${n}`;
    n += 1;
    if (!itemUidOf(u, uid)) {
      s.nextItemSeq = n;
      return uid;
    }
  }
}

/**
 * 往单位背包里放一件。返回新实例；放不进（槽满了 / 不认识）返回字符串（原因）。
 *
 * 注意：这里**只加不扣**——扣钱、扣药、记战报、占不占行动都是调用方（物品动作）的事。
 */
export function addItem(
  s: GameState,
  u: Unit,
  id: string,
  extra: Partial<Pick<ItemInstance, 'left' | 'on' | 'slot'>> = {},
): ItemInstance | string {
  const def = itemDefIn(s, id);
  if (!def) return `没有「${id}」这种物品`;
  const why = canAddItem(s, u, def);
  if (why) return why;
  const item: ItemInstance = {
    id,
    uid: nextItemUid(s, u),
    slot: extra.slot ?? def.slot,
    ...(extra.left !== undefined ? { left: extra.left } : {}),
    ...(extra.on !== undefined ? { on: extra.on } : {}),
  };
  u.items = [...itemsOf(u), item];
  const stored = u.items[u.items.length - 1]!;
  /* 注入口已退役（2026-12-23「物品能力化」：占据面具「进背包就自动戴上」改由能力的 `onEquip` 做）——
   * 仍保留调用一行、现无注册者（空操作）；等确认没人再用再删。 */
  notifyItemAdded({ state: s, unit: u, item: stored });
  /* 2026-12-23「物品能力化」：物品**第一次生效**那一刻 → 问物品那条能力的 `onEquip`
   * （被动物品进背包即生效；主动物品要等 `useItemAction` 把 `on=true` 时另问，见 item-actions.ts）。 */
  if (isItemActive(def, stored)) fireItemEquip(s, u, def, stored, 'equip');
  /* 返回**背包里那一条**的引用（不是上面这个临时对象）：数组被整体替换/克隆之后，
   * 调用方拿旧对象去改（`inst.left -= 1`）就白改了——D 步的 `useItemAction` 踩过（2026-12-20 E 步）。 */
  return stored;
}

/**
 * 从单位背包里拿掉一件。拿不到返回 false。
 *
 * `s` 可选：给了 `s` 会在这件物品原本**生效中**时调它的 `onUnequip`（2026-12-23「物品能力化」）。
 * 老调用（只传 `u`，如修真自带的小工具）不传 `s` → 不触发钩子（行为与以前一致）。
 */
export function removeItem(u: Unit, uid: string, s?: GameState): boolean {
  const list = itemsOf(u);
  const inst = list.find((it) => it.uid === uid);
  if (!inst) return false;
  const next = list.filter((it) => it.uid !== uid);
  const wasActive = s ? (() => { const d = itemDefOfOn(s, u, inst); return !!d && isItemActive(d, inst); })() : false;
  if (next.length === 0) delete u.items;
  else u.items = next;
  if (wasActive && s) {
    const d = itemDefOfOn(s, u, inst);
    if (d) fireItemEquip(s, u, d, inst, 'unequip');
  }
  return true;
}

/**
 * 物品「第一次生效 / 不再生效」那一刻：问物品那条能力的 `onEquip` / `onUnequip`。
 *
 * 能力用 `ItemEquipCtx`（state/unit/item/inst）；一条物品只挂一条能力（`ItemDef.ability`）。
 * 幂等：同一件物品（同一个 uid）不会连续触发两次 `onEquip`——记在 `u.custom['item:equipped']` 里
 * （记了才触发，`onUnequip` 见这个记号在才触发、触发后清掉）。
 * 这里**不改 `extraAbilities`** ——「物品授予的能力」由 `abilitiesOf` 并入 `itemActiveAbilityIdsOf` 自动算（不用记账）。
 */
export function fireItemEquip(s: GameState, u: Unit, def: ItemDef, inst: ItemInstance, kind: 'equip' | 'unequip'): void {
  const ab = def.ability;
  if (!ab) return;
  const a = lookupAbility(ab);
  const fn = kind === 'equip' ? a?.hooks?.onEquip : a?.hooks?.onUnequip;
  if (!fn) return;
  const key = 'item:equipped';
  const seen = (u.custom?.[key] as Record<string, unknown> | undefined) ?? {};
  const marked = seen[inst.uid] === ab;
  if (kind === 'equip' && marked) return;      // 已经触发过，不再重复
  if (kind === 'unequip' && !marked) return;   // 没装备过 / 已卸下：空转
  const next = { ...seen };
  if (kind === 'equip') next[inst.uid] = ab;
  else delete next[inst.uid];
  u.custom = { ...(u.custom ?? {}), [key]: next };
  if (Object.keys(next).length === 0) {
    const c = { ...(u.custom ?? {}) } as Record<string, unknown>;
    delete c[key];
    u.custom = c;
  }
  fn({ state: s, unit: u, item: def, inst });
}

// ── 背包视图 ──────────────────────────────────────────────────────

/** 背包的一个格子组：这一类槽有几格、现在装着什么 */
export interface BagGroup {
  slot: string;
  cap: number;
  items: ItemInstance[];
}

/**
 * 「背包」——按槽位类型分组的容量视图（不是物理格子）。
 * 装备类槽（gear / main / sub / …）照远征的格子显示；其余（pill / sea / book）照修真的列表显示。
 */
export function bagOf(s: GameState, u: Unit): BagGroup[] {
  return slotCapsOf(s, u).map(({ slot, cap }) => ({
    slot,
    cap,
    items: itemsOf(u).filter((it) => it.slot === slot),
  }));
}

/** 背包里生效中的物品（对手视图只露这些，再按 visible 逐件裁） */
export function activeItemsOf(s: GameState, u: Unit): ItemInstance[] {
  return itemsOf(u).filter((it) => {
    const def = itemDefIn(s, it.id);
    return !!def && isItemActive(def, it);
  });
}


// ── 「物品挂的能力」（`ItemDef.ability`，2026-12-23）─────────────────────────
//
// 以前这里叫 `grantedAbilitiesOf`：物品写 `grantsAbility: [能力id]`，核心在 `abilitiesOf`
// 里**自动**把这几条能力算进单位的能力表——隐式规则。
// 2026-12-23 用户定：**删掉 `grantsAbility`**，物品的机制挂到「物品自己的那条能力」上：
//   · 物品写 `ability: '能力 id'`；
//   · 物品**生效中**（`isActive`：被动物品恒真 / 主动物品 `on === true`）时，
//     核心把这条能力**算进单位的能力表**（`abilitiesOf` 并入 `itemAbilityIdsOf`）；
//   · 放下 / 拿走 / 用完被消耗 → 不再生效 → 能力自动不在表里；
//   · 物品那条能力的 `onEquip`（第一次生效）/ `onUnequip`（不再生效）/ `onUse`（被使用）
//     / `canUse`（能不能用）由核心在对应时机调（见 `item-actions.ts`）。

/**
 * 单位背包里**生效中**的物品挂的能力 id（`ItemDef.ability`）——供 `abilitiesOf` 并入。
 *
 * 只列物品定义里写了 `ability` 且**此刻生效**的那些（不看能力定义在不在——那是
 * `abilityById` 的事，调用方自己去查）。
 */
export function itemActiveAbilityIdsOf(s: Pick<GameState, 'itemTable'> | undefined, u: Unit): string[] {
  const out: string[] = [];
  for (const it of itemsOf(u)) {
    const def = itemDefOfOn(s, u, it);
    if (!def?.ability) continue;
    if (!isItemActive(def, it)) continue;
    out.push(def.ability);
  }
  return out;
}

/** 背包里那一件物品的定义：先查本局表（有 state 就优先它），再退回注册表 */
function itemDefOfOn(s: Pick<GameState, 'itemTable'> | undefined, _u: Unit, it: ItemInstance): ItemDef | undefined {
  return (s?.itemTable && Object.hasOwn(s.itemTable, it.id) ? s.itemTable[it.id] : undefined) ?? defs.get(it.id) ?? resolveDef(it.id);
}

// ── 地上的物品：`item:<物品 id>` 掉落 与「双形态单位」（法器）─────────────────

/**
 * 地上"能捡的东西"的统一清单（R3 F 步 2026-12-20）。
 *
 * 两来源：
 *   1. `state.drops` 里的 `item:<id>` 掉落——每件一个条目；
 *   2. **在场的双形态单位**（`ItemDef.unitForm` 指向它的兵种，比如法器）：它
 *      和掉落物一样是"地上的一件物品"，走过去/贴上去就能「拾取」（用户口径：
 *      和拾取地面物品一样，法器相邻或者重合也可以拾取，同一个按钮和列表）。
 *
 * 只认**己方**的单位（别人的法器不能捡）——所以调用方必须传 `who`（通常是捡的人）。
 */
export interface GroundItem {
  kind: 'drop' | 'unit';
  /** 物品定义 id（`itemDefIn` 查得到） */
  id: string;
  /** 在 `state.drops` 里的下标（`kind:'drop'` 时有） */
  dropIndex?: number;
  /** 在场单位的 id（`kind:'unit'` 时有） */
  unitId?: string;
  /** 单位还剩多少血（`kind:'unit'` 时有；捡进背包后保留在实例上） */
  hp?: number;
  /** 单位最大血量（显示用） */
  maxHp?: number;
}

/** 某个兵种对应的物品定义（`unitForm.type === 兵种 id` 的那件东西）。找不到返回 undefined */
export function itemDefOfUnitType(s: GameState, type: string): ItemDef | undefined {
  const pool = s.itemTable && Object.keys(s.itemTable).length > 0 ? Object.values(s.itemTable) : allItemDefs();
  return pool.find((d) => d.unitForm?.type === type);
}

/**
 * 捡的人 `picker` 脚下/贴着能看见的地上物品清单（掉落 + 可收的双形态单位）。
 *
 * 距离口径用 `distBetweenUnits`（贴住 = 距离 ≤ 1，和「相邻或者重合」一致）；
 * 单位那一档只看**同阵营**的（己方单位是"我自己的东西"）。
 */
export function groundItemsAt(s: GameState, picker: Unit, distBetweenUnits: (s: GameState, a: Unit, b: Unit) => number): GroundItem[] {
  const out: GroundItem[] = [];
  /* 掉落物是 1 格（x,y）：和单位占的方块（左上 x/y、边长 footprint）最近距离 ≤ 1 算"贴着" */
  const fp = s.unitTypes[picker.type]?.footprint ?? 1;
  const px2 = picker.x + fp - 1;
  const py2 = picker.y + fp - 1;
  for (let i = 0; i < (s.drops ?? []).length; i += 1) {
    const d = s.drops![i]!;
    if (!d.fromType.startsWith('item:')) continue;
    const dx = Math.max(0, Math.max(d.x - px2, picker.x - d.x));
    const dy = Math.max(0, Math.max(d.y - py2, picker.y - d.y));
    if (dx + dy > 1) continue;
    out.push({ kind: 'drop', id: d.fromType.slice('item:'.length), dropIndex: i });
  }
  for (const u of s.units) {
    if (u.id === picker.id || u.owner !== picker.owner) continue;
    const def = itemDefOfUnitType(s, u.type);
    if (!def || !def.unitForm) continue;
    if (distBetweenUnits(s, picker, u) > 1) continue;
    out.push({ kind: 'unit', id: def.id, unitId: u.id, hp: u.hp });
  }
  return out;
}

// ── 物品的数值修正─────────────────────
//
// 装备 = `Unit.items` 里 `slot:'gear'` 的实例，`ItemDef.mods` 写它加什么；
// 不派生兵种。规则层（`rules.ts` 的若干函数）读下面的 `itemModsOf(s, u)` 把数值叠到
// 面板与实际结算上——两处读同一个函数，就不会出现"面板写 +14%、打出来 +0"。
//
// 口径：**同类只生效一件**——`group` 相同的被动生效物品里，
// 只取「最强」的那一件（按 `rank` 排序，同 rank 按 id 稳定排序），其余忽略。

/** 一件物品给携带者加的数值（数字口径，全是指"加多少"） */
export interface ItemMods {
  atk?: number;
  /** 攻击百分比（整数，25 = +25%） */
  atkPct?: number;
  armor?: number;
  armorPct?: number;
  maxHp?: number;
  maxHpPct?: number;
  range?: number;
  vision?: number;
}

/** 算出来的加成合计（8 项，没有就是 0） */
export type ModTotals = Required<ItemMods>;

/** `itemModsOf` 的返回值：哪件给了多少（面板列明细用） */
export interface ItemModEntry {
  id: string;
  def: ItemDef;
  mods: ModTotals;
}

const EMPTY_MODS: ModTotals = { atk: 0, atkPct: 0, armor: 0, armorPct: 0, maxHp: 0, maxHpPct: 0, range: 0, vision: 0 };

/** 某个单位**生效中**的物品给的数值明细（被动=true 或 active 且 on）。`group` 相同的只留最强的一件 */
export function itemModEntriesOf(
  s: Pick<GameState, 'itemTable'> | undefined,
  u: Unit,
  items?: ReadonlyArray<{ def: ItemDef }>,
): ItemModEntry[] {
  const best = new Map<string, { def: ItemDef; mods: ModTotals }>();
  const src = items ?? itemsOf(u).map((it) => ({ def: (s?.itemTable && Object.hasOwn(s.itemTable, it.id) ? s.itemTable[it.id] : undefined) ?? resolveDef(it.id) })).filter((x): x is { def: ItemDef } => !!x.def);
  for (const x of src) {
    const def = x.def;
    if (!def || def.activate !== 'passive') continue;
    const m = def.mods;
    if (!m) continue;
    const group = groupKeyOf(def);
    const cur = best.get(group);
    if (!cur || betterRank(def, cur.def)) {
      best.set(group, {
        def,
        mods: {
          atk: m.atk ?? 0, atkPct: m.atkPct ?? 0, armor: m.armor ?? 0, armorPct: m.armorPct ?? 0,
          maxHp: m.maxHp ?? 0, maxHpPct: m.maxHpPct ?? 0, range: m.range ?? 0, vision: m.vision ?? 0,
        },
      });
    }
  }
  return [...best.values()].map((v) => ({ id: v.def.id, def: v.def, mods: v.mods }));
}

/** 同类判定的键：`ItemDef.group` → 没有就用 `slot`（同一种槽算一类） */
export function groupKeyOf(def: ItemDef): string {
  return def.group ?? def.slot;
}

/** 两件同类谁更强：`rank` 大者胜；同 rank 按 id 升序（和旧 `gearBonus` 的稳定排序一致） */
function betterRank(a: ItemDef, b: ItemDef): boolean {
  const ra = a.rank ?? 0;
  const rb = b.rank ?? 0;
  if (ra !== rb) return ra > rb;
  return a.id < b.id;
}

/** 这个单位背包里生效中的物品给的数值合计（没有物品 = 全 0） */
export function itemModsOf(s: Pick<GameState, 'itemTable'> | undefined, u: Unit): ModTotals {
  const out: ModTotals = { ...EMPTY_MODS };
  for (const e of itemModEntriesOf(s, u)) {
    for (const k of Object.keys(EMPTY_MODS) as Array<keyof ModTotals>) out[k] += e.mods[k];
  }
  return out;
}

/** 这个单位背包里生效中的物品给的数值合计（按 `ItemDef` 列表算，远征局外/面板用：`itemById` 口径） */
export function itemModsOfDefs(defs: readonly (ItemDef | undefined)[]): ModTotals {
  const out: ModTotals = { ...EMPTY_MODS };
  const best = new Map<string, ItemDef>();
  for (const def of defs) {
    if (!def?.mods || def.activate !== 'passive') continue;
    const g = groupKeyOf(def);
    const cur = best.get(g);
    if (!cur || betterRank(def, cur)) best.set(g, def);
  }
  for (const def of best.values()) {
    const m = def.mods!;
    out.atk += m.atk ?? 0; out.atkPct += m.atkPct ?? 0;
    out.armor += m.armor ?? 0; out.armorPct += m.armorPct ?? 0;
    out.maxHp += m.maxHp ?? 0; out.maxHpPct += m.maxHpPct ?? 0;
    out.range += m.range ?? 0; out.vision += m.vision ?? 0;
  }
  return out;
}


// ── 「物品能力的物品向钩子」（2026-12-23）────────────────────────────────

/**
 * 问「这件物品现在能不能用」：先问物品那条能力的 `canUse`，再退回 `ItemDef.useProblem`。
 * 面板置灰（`panel.ts`）与规则拒绝（`useItemAction`）共用这一份。
 * 返回字符串 = 不能用的理由；`null` = 能用。
 */
export function itemUseProblemOf(
  s: GameState,
  u: Unit,
  inst: ItemInstance,
  def: ItemDef,
  api: ItemUseCtxApi,
): string | null {
  const a = def.ability ? lookupAbility(def.ability) : undefined;
  const why = a?.hooks?.canUse?.({ state: s, unit: u, item: def, inst, api });
  if (why) return why;
  return def.useProblem?.(s, u, inst) ?? null;
}

/**
 * 物品被「使用」：先问物品那条能力的 `onUse`，再退回 `ItemDef.onUse`。
 * 返回 `null` = 这一下不该用（调用方不扣次数）；返回字符串 = 战报；返回 undefined 也当"没用上"。
 * 两个都没写 = 视为成功（保持旧行为：点了就算用了）。
 */
export function itemUseEffectOf(
  s: GameState,
  u: Unit,
  inst: ItemInstance,
  def: ItemDef,
  api: ItemUseCtxApi,
): string | null | undefined {
  const a = def.ability ? lookupAbility(def.ability) : undefined;
  const h = a?.hooks?.onUse;
  if (h) return h({ state: s, unit: u, item: def, inst, api });
  if (def.onUse) return def.onUse(s, u, inst);
  return undefined;
}

/** `itemUseProblemOf` / `itemUseEffectOf` 要的 api 形状（= `ItemUseCtx.api`，即 `AbilityApi`） */
export type ItemUseCtxApi = NonNullable<NonNullable<NonNullable<AbilityHooks['canUse']>>> extends never ? never : ItemUseCtx['api'];
