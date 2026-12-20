/**
 * 物品与装备（R3 物品层，2026-12-20 起）—— **单位级别**的、全仓一套形状。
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
 *      效果不写函数——走能力（`grantsAbility`）或钩子。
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
import { godFreeItem } from './types.ts';
import { enabledExpansionIds, EXPANSIONS } from './expansions.ts';

/** 默认槽位：每个单位都有 3 格通用的「装备/携带」格（远征 3 格的来源） */
export const DEFAULT_GEAR_SLOTS = 3;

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
  main: '主武器',
  sub: '副武器',
  plate: '装甲板',
  system: '系统',
  device: '设备',
};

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
  return out;
}

/** 本局这一局里能查到的物品定义（先查本局表，查不到退回全量） */
export function itemDefIn(s: GameState, id: string): ItemDef | undefined {
  if (s.itemTable && Object.hasOwn(s.itemTable, id)) return s.itemTable[id];
  return resolveDef(id);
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

  // 2) 扩展声明的槽位（按包）
  const on = enabledExpansionIds(s.config.expansionIds ?? []);
  const seen = new Set<string>();
  for (const e of EXPANSIONS) {
    const list = [...(e.slots ?? []), ...(e.subRules ?? []).flatMap((r) => (on.has(r.id) ? (r.slots ?? []) : []))];
    for (const sd of list) {
      const key = e.id + ':' + sd.slot;
      if (seen.has(key)) continue;
      seen.add(key);
      addSlotCap(caps, s, u, sd);
    }
  }

  // 3) 默认 gear 3
  if (!caps.has('gear')) caps.set('gear', DEFAULT_GEAR_SLOTS);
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
  if (s.itemTable && !Object.hasOwn(s.itemTable, def.id)) return `本局没有「${def.name}」（扩展没开）`;
  const cap = slotCapOf(s, u, def.slot);
  if (cap <= 0) return `${s.unitTypes[u.type]?.name ?? u.type}没有「${def.slot}」这类槽`;
  /* 上帝模式塞物品（`godFreeItem`）：槽位类型仍要认（cap>0 已经过了），但**不算上限** */
  if (!godFreeItem(s) && slotUsedOf(u, def.slot) >= cap) {
    return `「${def.slot}」槽满了（${slotUsedOf(u, def.slot)} / ${cap}）`;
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
  const def = resolveDef(id);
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
  /* 返回**背包里那一条**的引用（不是上面这个临时对象）：数组被整体替换/克隆之后，
   * 调用方拿旧对象去改（`inst.left -= 1`）就白改了——D 步的 `useItemAction` 踩过（2026-12-20 E 步）。 */
  return u.items[u.items.length - 1]!;
}

/** 从单位背包里拿掉一件。拿不到返回 false */
export function removeItem(u: Unit, uid: string): boolean {
  const list = itemsOf(u);
  const next = list.filter((it) => it.uid !== uid);
  if (next.length === list.length) return false;
  if (next.length === 0) delete u.items;
  else u.items = next;
  return true;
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
