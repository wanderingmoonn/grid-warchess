/**
 * 物品动作（R3 物品层 · D 步，2026-12-20）：**拾取 / 使用 / 放下**的纯逻辑。
 *
 * 口径（用户 2026-12-20 拍板，见 docs/PLAN-ITEM-REFACTOR-2026-12-20.md §2）：
 *
 *   · 拾取：走上去自动捡（`pickUpAt` 调 `pickUpItemDrops`）+ 面板上也能点「拾取」；
 *     槽位满了 → **不捡、留原地**（自动时静默、点击时给原因）。
 *   · 使用：`UNIT_ACTION` 的 `use:<物品 uid>`。只有 `activate: 'active'` 的物品要点；
 *     点完 `on = true`；`left` 减一，归零且 `consume` 就移出背包；**占一次非移动动作**
 *     （`acted = true`，和 `USE_DEVICE` 同口径）。`passive` 的物品不能 `use:`。
 *   · 放下：`UNIT_ACTION` 的 `drop:<物品 uid>`，掉到脚下 `state.drops`（`item:<itemId>`），
 *     不占行动。
 *   · 死亡掉落：`onDropOnDeath` 不写 = 掉，掉到死者格子。
 *   · 动作原子：一件要么完整进背包、要么完全不动。
 *
 * 红线：纯函数 + `items.ts` / `types.ts`；**不 import rules.ts**（rules 反过来会调它）。
 */
import type { GameState, ItemDef, ItemInstance, Unit } from './types.ts';
import {
  addItem,
  canPickUp,
  isItemActive,
  itemDefIn,
  itemUidOf,
  itemsOf,
  removeItem,
} from './items.ts';

/** 地上一条「具体物品」的掉落：`state.drops[].fromType = 'item:<ItemDef.id>'` */
export const ITEM_DROP_PREFIX = 'item:';

export function isItemDrop(fromType: string): boolean {
  return typeof fromType === 'string' && fromType.startsWith(ITEM_DROP_PREFIX);
}

export function itemDropId(fromType: string): string {
  return fromType.slice(ITEM_DROP_PREFIX.length);
}

export function itemDropFrom(id: string): string {
  return ITEM_DROP_PREFIX + id;
}

/**
 * 物品的「用一下」按钮上写什么字。
 *
 * 2026-12-20 用户：「激活」这个词放在丹药上很奇怪（丹药叫「服用」、卷轴叫「使用」）。
 * 这里按物品的**本质**给词：消耗品（`consume`）一律「使用」（丹药、卷轴、一次性道具）；
 * 非消耗品（装上去一直生效的东西）叫「启用 / 关闭」。
 */
export function useVerbOf(def: { consume?: boolean }): { on: string; off: string } {
  return def.consume ? { on: '使用', off: '关闭' } : { on: '启用', off: '关闭' };
}

/** 玩家能点的动作 id：`use:<uid>` / `drop:<uid>`（uid 是物品实例号，不是物品 id） */
export function useItemActionId(uid: string): string {
  return `use:${uid}`;
}
export function dropItemActionId(uid: string): string {
  return `drop:${uid}`;
}

/**
 * `use:` / `drop:` 的 uid 解析（不是物品操作 → null）。
 *
 * ⚠️ 修真包也有 `use:<丹药名>`（`use:healing-pill`）——那是**扩展的**单位动作。
 * 物品实例的 uid 是 `items.ts` 发的 `i1、i2…`；所以这里只认 `use:i<数字>` / `drop:i<数字>`，
 * 其余 `use:` 一律返回 null 让扩展自己接（否则会把修真的 `use:` 吞掉，2026-12-20 踩过）。
 */
export function parseItemActionId(actionId: string): { kind: 'use' | 'drop'; uid: string } | null {
  const m = /^(use|drop):(i\d+)$/.exec(actionId);
  if (!m) return null;
  return { kind: m[1] as 'use' | 'drop', uid: m[2]! };
}

// ── 拾取 ──────────────────────────────────────────────────────────

/** 拾取结果：捡了哪些、为什么没捡（给面板/点击按钮用） */
export interface PickUpResult {
  picked: ItemInstance[];
  /** 留在原地没捡的：物品定义（或掉落串）+ 原因 */
  left: Array<{ fromType: string; reason: string }>;
}

/**
 * 把「这一格上的 `item:<id>` 掉落」能捡的都捡进 `unit` 的背包。
 *
 * 自动捡（`pickUpAt`）和点击拾取共用它；**原子**：每件先过 `canPickUp`，
 * 过不了就留在原地（不改 `drops`）。
 */
export function pickUpItemDrops(s: GameState, unit: Unit): PickUpResult {
  const out: PickUpResult = { picked: [], left: [] };
  if (!s.drops || s.drops.length === 0) return out;
  const leftDrops: typeof s.drops = [];
  for (const d of s.drops) {
    if (d.x !== unit.x || d.y !== unit.y || !isItemDrop(d.fromType)) {
      leftDrops.push(d);
      continue;
    }
    const def = itemDefIn(s, itemDropId(d.fromType));
    if (!def) {
      out.left.push({ fromType: d.fromType, reason: `不认识的物品「${itemDropId(d.fromType)}」` });
      leftDrops.push(d);
      continue;
    }
    const why = canPickUp(s, unit, def);
    if (why) {
      out.left.push({ fromType: d.fromType, reason: why });
      leftDrops.push(d);
      continue;
    }
    const added = addItem(s, unit, def.id, { left: dropLeftOf(d) });
    if (typeof added === 'string') {
      out.left.push({ fromType: d.fromType, reason: added });
      leftDrops.push(d);
      continue;
    }
    out.picked.push(added);
  }
  s.drops = leftDrops;
  return out;
}

/**
 * 掉落里有没有「还剩几次」这种参数：`fromType` 只带 `item:<id>`，
 * 左几次的额外数据放 `data.left`（可选，`LootDrop` 上不声明，靠 `as` 取）。
 */
function dropLeftOf(d: { fromType: string } & { left?: number }): number | undefined {
  return typeof d.left === 'number' ? d.left : undefined;
}

/** 地上这一格有哪些具体物品（点击拾取按钮列表用；带上能不能捡的原因） */
export function floorItemsAt(
  s: GameState,
  unit: Unit,
  x: number,
  y: number,
): Array<{ index: number; id: string; name: string; canPick: boolean; reason?: string }> {
  const out: Array<{ index: number; id: string; name: string; canPick: boolean; reason?: string }> = [];
  (s.drops ?? []).forEach((d, index) => {
    if (d.x !== x || d.y !== y || !isItemDrop(d.fromType)) return;
    const id = itemDropId(d.fromType);
    const def = itemDefIn(s, id);
    const why = def ? canPickUp(s, unit, def) : '不认识的物品';
    out.push({ index, id, name: def?.name ?? id, canPick: !why, ...(why ? { reason: why } : {}) });
  });
  return out;
}

// ── 使用 ──────────────────────────────────────────────────────────

/**
 * 使用一件物品（`UNIT_ACTION` 的 `use:<uid>`）。
 *
 * 返回 null = 成功；返回字符串 = 不能用的原因（规则层原样当拒绝理由）。
 * `passive` 物品不需要点 → 拒绝；`active` 点一次 `on = true` 并按 `left` 扣次数。
 */
export function useItemAction(s: GameState, unit: Unit, uid: string): string | null {
  const inst = itemUidOf(unit, uid);
  if (!inst) return '背包里没有这件物品';
  const def = itemDefIn(s, inst.id);
  if (!def) return `不认识的物品「${inst.id}」`;
  if (def.activate !== 'active') return `「${def.name}」是被动生效的，不用点`;
  if (inst.left !== undefined && inst.left <= 0) return `「${def.name}」已经用完了`;
  /* 物品自带的「用一下」钩子：返回 null = 这一下不该用（满血/满灵力…），不扣次数；返回字符串 = 战报 */
  let log: string | null = null;
  if (def.onUse) {
    log = def.onUse(s, unit, inst);
    if (log === null) return `「${def.name}」现在用不上`;
  }
  /* 记账：生效 + 扣一次 */
  inst.on = true;
  if (inst.left !== undefined) inst.left -= 1;
  if (def.consume && (inst.left === undefined || inst.left <= 0)) {
    /* 消耗品：`left` 不写 = 这一件只能用一次（丹药每颗一个实例，`left` 是 undefined）；有 `left` 就看它归零没有 */
    removeItem(unit, inst.uid);
  }
  /* active 的那一下占一次非移动动作（和 USE_DEVICE 同口径） */
  unit.acted = true;
  void log;
  return null;
}

// ── 放下 ──────────────────────────────────────────────────────────

/** 把背包里的一件物品放到脚下（`UNIT_ACTION` 的 `drop:<uid>`）。成功返回 null */
export function dropItemAction(s: GameState, unit: Unit, uid: string): string | null {
  const inst = itemUidOf(unit, uid);
  if (!inst) return '背包里没有这件物品';
  const def = itemDefIn(s, inst.id);
  if (!def) return `不认识的物品「${inst.id}」`;
  /* 放到脚下那一格（方块左上角；和现有 drops 的坐标同一写法） */
  s.drops = s.drops ?? [];
  s.drops.push({
    x: unit.x,
    y: unit.y,
    fromType: itemDropFrom(inst.id),
    ...(inst.left !== undefined ? ({ left: inst.left } as { left: number }) : {}),
  });
  removeItem(unit, inst.uid);
  return null;
}

// ── 死亡掉落 ──────────────────────────────────────────────────────

/** 这个单位死了之后，背包里哪些东西会掉到地上（`onDropOnDeath` 不写 = 掉） */
export function droppableItemsOf(s: GameState, unit: Unit): ItemInstance[] {
  return itemsOf(unit).filter((it) => {
    const def = itemDefIn(s, it.id);
    return !!def && def.onDropOnDeath !== false;
  });
}

/** 单位死亡时把可掉落的物品摊到 `state.drops`（`killUnit` 里调） */
export function dropItemsOnDeath(s: GameState, unit: Unit): void {
  const list = droppableItemsOf(s, unit);
  if (list.length === 0) return;
  s.drops = s.drops ?? [];
  for (const it of list) {
    s.drops.push({
      x: unit.x,
      y: unit.y,
      fromType: itemDropFrom(it.id),
      ...(it.left !== undefined ? ({ left: it.left } as { left: number }) : {}),
    });
  }
}

/** 面板/UI 用：`use` 这个物品现在能不能用（不给就不显示按钮） */
export function itemUsableNow(def: ItemDef, inst: ItemInstance): boolean {
  if (def.activate !== 'active') return false;
  if (inst.left !== undefined && inst.left <= 0) return false;
  return true;
}

/** 这个物品是不是"生效中"（面板上显示已生效/未生效） */
export function itemActiveNow(def: ItemDef, inst: ItemInstance): boolean {
  return isItemActive(def, inst);
}
