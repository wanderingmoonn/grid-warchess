/**
 * 物品动作：**拾取 / 使用 / 放下**的纯逻辑。
 *
 * 口径（用户 2026-12-20 拍板，见 docs/PLAN-ITEM-REFACTOR-2026-12-20.md §2）：
 *
 *   · 拾取：走上去自动捡（`pickUpAt` 调 `pickUpItemDrops`）+ 面板上也能点「拾取」；
 *     槽位满了 → **不捡、留原地**（自动时静默、点击时给原因）。
 *   · 使用：`UNIT_ACTION` 的 `use:<物品 uid>`。只有 `activate: 'active'` 的物品要点；
 *     点完 `on = true`；`left` 减一，归零且 `consume` 就移出背包；**占一次非移动动作**
 *     （`acted = true`，和 `USE_DEVICE` 同口径）。`passive` 的物品不能 `use:`。
 *   · 放下：`UNIT_ACTION` 的 `drop:<物品 uid>`，掉到脚下 `state.drops`（`item:<itemId>`），
 *     不占行动；`ItemDef.onDrop === 'destroy'` 的物品（装甲模块）放下即销毁、不掉地上。
 *   · 死亡掉落：`onDropOnDeath` 不写 = 掉，掉到死者格子。
 *   · 动作原子：一件要么完整进背包、要么完全不动。
 *
 * 红线：纯函数 + `items.ts` / `types.ts`；**不 import rules.ts**（rules 反过来会调它）。
 */
import type { BoardId, GameState, ItemDef, ItemInstance, PlayerId, Unit } from './types.ts';
import {
  addItem,
  canPickUp,
  fireItemEquip,
  isItemActive,
  itemDefIn,
  itemDefOfUnitType,
  itemUidOf,
  itemsOf,
  removeItem,
  itemUseProblemOf,
  itemUseEffectOf,
} from './items.ts';
import { itemAbilityApi } from './item-ability-bridge.ts';
import { distBetweenUnits, tileAtOn, inBoundsOn, coversTile } from './query.ts';
import { boardIdOf } from './board.ts';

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
 * 这一局是不是「远征/搜打撤」（远征机制别泄漏到普通对局）。
 *
 * 判据就是 `state.lootOwner` —— 只有远征开局（main.ts 的 startRogueStage）会设它，
 * 普通对局 / 关卡 / 上帝模式都是 undefined。
 *
 * 只用来守**远征专属**的几样：兵种阵亡标记（地上的黄圈「1」）、画布上的金色标记、
 * 箱子 / 钥匙 / `picked` 账。**不是**「地上能不能有物品」的总开关——
 * 普通对局里玩家放下物品、身上物品随死亡掉落（`drop` 档）照样会落到 `state.drops`。
 */
export function raidLootOn(s: GameState): boolean {
  return s.lootOwner !== undefined;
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
export function parseItemActionId(
  actionId: string,
): { kind: 'use' | 'drop' | 'release'; uid: string } | { kind: 'pickup-unit'; unitId: string } | null {
  const m = /^(use|drop|release):(i\d+)$/.exec(actionId);
  if (m) return { kind: m[1] as 'use' | 'drop' | 'release', uid: m[2]! };
  /* 拾取贴着己方的双形态单位（法器）：`unit-pickup:<单位 id>`（点击「脚下物品」列表里的拾取） */
  const p = /^unit-pickup:(.+)$/.exec(actionId);
  if (p) return { kind: 'pickup-unit', unitId: p[1]! };
  return null;
}

/** 拾取一件指定的双形态单位（`unit-pickup:<单位 id>`）。成功 null，失败返回原因 */
export function pickUpUnitFormById(s: GameState, unit: Unit, targetId: string): string | null {
  const target = s.units.find((u) => u.id === targetId);
  if (!target) return '这里没有这个单位了';
  if (target.owner !== unit.owner) return '不是自己人';
  if (target.id === unit.id) return '不能捡自己';
  const def = itemDefOfUnitType(s, target.type);
  if (!def || !def.unitForm) return '这个单位不是能收起来的物品';
  if (distBetweenUnits(s, unit, target) > 1) return '离得太远';
  const why = canPickUp(s, unit, def);
  if (why) return why;
  const added = addItem(s, unit, def.id);
  if (typeof added === 'string') return added;
  s.units = s.units.filter((u) => u.id !== target.id);
  return null;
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
    /* 2026-12-21：普通对局也有 `item:` 掉落了——只认**这一格**的（按图 + 坐标对） */
    if ((d.board ?? 'earth') !== boardIdOf(unit) || d.x !== unit.x || d.y !== unit.y || !isItemDrop(d.fromType)) {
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
/**
 * 点格子面板里「拾取」按钮（点格子就能捡起地上的物品）。
 *
 * 和走上去自动捡（`pickUpItemDrops`）同一套判定（`canPickUp` → `addItem`）；
 * 只能由**站在这一格上**的己方单位捡（按 id 顺序取第一个能装下的，结果可复现）。
 * 返回：
 *   · `ok: true` → 捡起来了（`unitId` = 装进谁了）；
 *   · `ok: false, reason` → 这一格没有你的单位 / 槽满 / 不认识的物品。
 */
export function pickUpFloorItemAt(
  s: GameState,
  owner: PlayerId,
  board: BoardId | undefined,
  x: number,
  y: number,
  dropIndex: number,
): { ok: true; unitId: string; itemId: string } | { ok: false; reason: string } {
  const d = s.drops?.[dropIndex];
  if (!d) return { ok: false, reason: '这里没有东西' };
  if ((d.board ?? 'earth') !== (board ?? 'earth') || d.x !== x || d.y !== y) {
    return { ok: false, reason: '不在这里' };
  }
  if (!isItemDrop(d.fromType)) return { ok: false, reason: '这件东西不能捡' };
  const itemId = itemDropId(d.fromType);
  const def = itemDefIn(s, itemId);
  if (!def) return { ok: false, reason: `不认识的物品「${itemId}」` };
  /*
   * **必须有一个己方单位站在这一格上**（含跨格占地）才能点「拾取」；
   * 没有单位站在这儿就拒绝。
   */
  const standing = s.units.filter(
    (u) =>
      u.owner === owner &&
      u.hp > 0 &&
      boardIdOf(u) === (board ?? 'earth') &&
      coversTile(s, u, x, y),
  );
  if (standing.length === 0) return { ok: false, reason: '这一格没有你的单位' };
  const candidates = standing;
  let lastReason = '这一格没有能捡的单位';
  for (const u of candidates) {
    const why = canPickUp(s, u, def);
    if (why) {
      lastReason = why;
      continue;
    }
    const added = addItem(s, u, def.id, { left: dropLeftOf(d) });
    if (typeof added === 'string') {
      lastReason = added;
      continue;
    }
    s.drops = s.drops!.filter((_, i) => i !== dropIndex);
    return { ok: true, unitId: u.id, itemId: def.id };
  }
  return { ok: false, reason: lastReason };
}

export function floorItemsAt(
  s: GameState,
  unit: Unit,
  x: number,
  y: number,
): Array<{ index: number; id: string; name: string; canPick: boolean; reason?: string; unitId?: string }> {
  const out: Array<{ index: number; id: string; name: string; canPick: boolean; reason?: string; unitId?: string }> = [];
  (s.drops ?? []).forEach((d, index) => {
    if ((d.board ?? 'earth') !== boardIdOf(unit) || d.x !== x || d.y !== y || !isItemDrop(d.fromType)) return;
    const id = itemDropId(d.fromType);
    const def = itemDefIn(s, id);
    const why = def ? canPickUp(s, unit, def) : '不认识的物品';
    out.push({ index, id, name: def?.name ?? id, canPick: !why, ...(why ? { reason: why } : {}) });
  });
  /* R3 F 步：贴着己方的双形态单位（法器）也列在这里（同一个「脚下物品」列表） */
  for (const target of s.units) {
    if (target.id === unit.id || target.owner !== unit.owner || target.hp <= 0) continue;
    const def = itemDefOfUnitType(s, target.type);
    if (!def || !def.unitForm) continue;
    if (distBetweenUnits(s, unit, target) > 1) continue;
    const why = canPickUp(s, unit, def);
    out.push({
      index: -1,
      id: def.id,
      name: def.name,
      canPick: !why,
      ...(why ? { reason: why } : {}),
      unitId: target.id,
    });
  }
  return out;
}

/**
 * 「双形态单位」（法器）的拾取。
 *
 * 用户口径：法器相邻或者重合的时候也可以「拾取」，用同一个按钮和列表。
 * 这里找**贴着 `unit`（距离 ≤ 1、同阵营）**、且兵种对应某件 `unitForm` 物品（`slot:'sea'` …）
 * 的在场单位，逐件试 `canPickUp`；拼得进就把那个单位从 `s.units` 里删掉、物品进背包
 * （hp 记进 `on` 之外的 `hp` 字段？——ItemInstance 没有 hp 字段；放出来时回满血：
 * 用户口径「收进去是 item、放出来是单位」，没要求保留血量。见下面 `releaseItem` 注释）。
 */
export function pickUpUnitForm(s: GameState, unit: Unit): PickUpResult {
  const out: PickUpResult = { picked: [], left: [] };
  for (const target of [...s.units]) {
    if (target.id === unit.id || target.owner !== unit.owner || target.hp <= 0) continue;
    const def = itemDefOfUnitType(s, target.type);
    if (!def || !def.unitForm) continue;
    if (distBetweenUnits(s, unit, target) > 1) continue;
    const why = canPickUp(s, unit, def);
    if (why) {
      out.left.push({ fromType: `unit:${target.id}`, reason: why });
      continue;
    }
    const added = addItem(s, unit, def.id);
    if (typeof added === 'string') {
      out.left.push({ fromType: `unit:${target.id}`, reason: added });
      continue;
    }
    s.units = s.units.filter((u) => u.id !== target.id);
    out.picked.push(added);
  }
  return out;
}

/**
 * 把背包里一件「双形态」物品放出来（`release:<uid>`）：在 `unit` 旁边找一个空格生成那个单位。
 *
 * 生成规则：先找紧贴的四邻空格（同层、可站），找不到再找更外一圈；**必须**有空格才放。
 * 生成出来的单位是原来那个兵种（数值全新、满血），和"造出来的法器"一模一样。
 * 返回 null = 成功；字符串 = 不能放的原因。
 */
export function releaseItemAction(s: GameState, unit: Unit, uid: string): string | null {
  const inst = itemUidOf(unit, uid);
  if (!inst) return '背包里没有这件物品';
  const def = itemDefIn(s, inst.id);
  if (!def) return `不认识的物品「${inst.id}」`;
  if (!def.unitForm) return `「${def.name}」不是双形态物品，放不出来`;
  const type = def.unitForm.type;
  if (!s.unitTypes[type]) return `没有「${def.name}」对应的兵种`;
  const fp = s.unitTypes[unit.type]?.footprint ?? 1;
  const spots: Array<{ x: number; y: number }> = [];
  for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]] as const) {
    const x = unit.x + (dx > 0 ? fp : dx);
    const y = unit.y + (dy > 0 ? fp : dy);
    spots.push({ x, y });
  }
  /* 按**这个单位所在的图**判越界 / 地形（多图下地球坐标会静默出错） */
  const board = boardIdOf(unit);
  let spot: { x: number; y: number } | undefined;
  for (const p of spots) {
    if (!inBoundsOn(s, board, p.x, p.y)) continue;
    if (s.units.some((u) => u.hp > 0 && u.x === p.x && u.y === p.y)) continue;
    if (!canStandAtLite(s, board, p.x, p.y, type)) continue;
    spot = p;
    break;
  }
  if (!spot) return '旁边没有空位';
  removeItem(unit, inst.uid, s);
  const def2 = s.unitTypes[type]!;
  const fresh: Unit = {
    id: nextUnitId(s),
    type,
    owner: unit.owner,
    x: spot.x,
    y: spot.y,
    hp: def2.maxHp,
    moved: false,
    acted: false,
    kills: 0,
    bornTurn: s.turn,
  };
  s.units.push(fresh);
  return null;
}

/** 轻量的"能不能站"：只查格子地形（水/山等）和占位；规则层的 canStandAt 在 rules.ts（会成环） */
function canStandAtLite(s: GameState, board: BoardId, x: number, y: number, type: string): boolean {
  const t = tileAtOn(s, board, x, y);
  if (!t) return false;
  const def = s.unitTypes[type];
  if (!def) return false;
  if (def.domain === 'water') return t.terrain === 'water' || t.terrain === 'shallow' || t.terrain === 'bridge';
  if (t.terrain === 'water' || t.terrain === 'city') return false;
  return true;
}

function nextUnitId(s: GameState): string {
  let n = Math.max(1, s.nextUnitSeq ?? 1);
  for (;;) {
    const id = `u${n}`;
    n += 1;
    if (!s.units.some((u) => u.id === id)) {
      s.nextUnitSeq = n;
      return id;
    }
  }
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
  /* 物品自己说"现在用不了"（丹药满血/满灵力…）：
   * 先问物品那条能力的 `canUse`（2026-12-23「物品能力化」），再退回 `ItemDef.useProblem`。 */
  const api = itemAbilityApi();
  const problem = itemUseProblemOf(s, unit, inst, def, api as never);
  if (problem) return problem;
  /* 物品的「用一下」：先问物品那条能力的 `onUse`，再退回 `ItemDef.onUse`。
   * 返回 null = 这一下不该用（不扣次数、不生效）；返回字符串 = 战报；undefined = 两个都没写 = 视为成功。 */
  const log = api ? itemUseEffectOf(s, unit, inst, def, api) : (def.onUse ? def.onUse(s, unit, inst) : undefined);
  if (log === null) return `「${def.name}」现在用不上`;
  /* 记账：生效 + 扣一次 */
  const wasActive = isItemActive(def, inst);
  inst.on = true;
  if (inst.left !== undefined) inst.left -= 1;
  if (def.consume && (inst.left === undefined || inst.left <= 0)) {
    /* 消耗品：`left` 不写 = 这一件只能用一次（丹药每颗一个实例，`left` 是 undefined）；有 `left` 就看它归零没有 */
    removeItem(unit, inst.uid, s);
  }
  /* 2026-12-23「物品能力化」：这件物品**第一次**变成生效中（从没生效过 → 现在生效了）→ 问物品那条能力的 `onEquip`。
   * 注意顺序：先 `on = true`（`isItemActive` 已经是真）再触发，让 `onEquip` 里看到的是「已生效」态。 */
  if (!wasActive && isItemActive(def, inst)) fireItemEquip(s, unit, def, inst, 'equip');
  /* active 的那一下占一次非移动动作（和 USE_DEVICE 同口径）；
   * `noActionCost: true` 的物品（万能药瓶，2026-12-22）不占 */
  if (def.noActionCost !== true) unit.acted = true;
  void log;
  return null;
}

// ── 放下 ──────────────────────────────────────────────────────────

/**
 * 这件东西被主动「放下」时怎么处理：`'destroy'` = 直接销毁，
 * 别的（不写 / `'drop'`）= 掉到脚下 `state.drops`，之后还能捡回来。
 */
export function dropModeOf(def: ItemDef): 'drop' | 'destroy' {
  return def.onDrop === 'destroy' ? 'destroy' : 'drop';
}

/**
 * 把背包里的一件物品放到脚下（`UNIT_ACTION` 的 `drop:<uid>`）。成功返回 null。
 *
 * `onDrop: 'destroy'` 的物品（装甲模块）**放下即销毁**：只从背包里移掉，不生成
 * 地上掉落物。不然拆模块退 50% 金 → 放下 → 捡回来再装，就是无限刷钱。
 */
export function dropItemAction(s: GameState, unit: Unit, uid: string): string | null {
  const inst = itemUidOf(unit, uid);
  if (!inst) return '背包里没有这件物品';
  const def = itemDefIn(s, inst.id);
  if (!def) return `不认识的物品「${inst.id}」`;
  removeItem(unit, inst.uid, s);
  if (dropModeOf(def) === 'destroy') return null;
  /* 普通对局里「扔下/放下」也要真的落在地上，别人（和本人）能捡起来——
     所以这里**不**看 raidLootOn（那个只管「阵亡掉落」和「画不画地上标记」）。 */
  /* 放到脚下那一格（方块左上角；和现有 drops 的坐标同一写法） */
  s.drops = s.drops ?? [];
  s.drops.push({
    x: unit.x,
    y: unit.y,
    board: boardIdOf(unit),
    fromType: itemDropFrom(inst.id),
    ...(inst.left !== undefined ? ({ left: inst.left } as { left: number }) : {}),
  });
  return null;
}

// ── 死亡处理（2026-12-21 扩成三档）──────────────────────────

/** 携带者死后这件东西怎么处理（`onDropOnDeath` 三档；旧布尔兼容） */
export type DeathDropMode = 'drop' | 'destroy' | 'unit';

/** 读一件物品的死亡处理方式：不写 = `'drop'`；`false` = `'destroy'`；`true` = `'drop'` */
export function deathDropModeOf(def: ItemDef): DeathDropMode {
  const v = def.onDropOnDeath;
  if (v === false || v === 'destroy') return 'destroy';
  if (v === 'unit') return 'unit';
  return 'drop';
}

/** 这个单位死了之后，背包里哪些东西会掉到地上（`deathDropModeOf === 'drop'`） */
export function droppableItemsOf(s: GameState, unit: Unit): ItemInstance[] {
  return itemsOf(unit).filter((it) => {
    const def = itemDefIn(s, it.id);
    return !!def && deathDropModeOf(def) === 'drop';
  });
}

/** 死了会「变成单位」的东西（`deathDropModeOf === 'unit'`） */
export function unitFormOnDeathItemsOf(s: GameState, unit: Unit): ItemInstance[] {
  return itemsOf(unit).filter((it) => {
    const def = itemDefIn(s, it.id);
    return !!def && deathDropModeOf(def) === 'unit';
  });
}

/**
 * 单位死亡时的物品处理（`killUnit` 里调）。
 *
 * **身上所有物品都过一遍「放下物品」那个逻辑**——
 *   · 该变成地面物品的 → 掉在死者格子 `state.drops`（`item:<id>`）；
 *   · 该销毁的 → 什么都不留；
 *   · 该变成单位的 → 在死者格子（被占就找紧邻空格）生成 `unitForm.type` 那个单位。
 *
 * 「该不该掉地上」看 `deathDropModeOf`（`onDropOnDeath` 三档）。`drop` 档的东西
 * **普通对局也真的落到地上**（死亡时所有物品都过一遍放下逻辑；
 * 地上物品本身不是远征专属，远征独有的只有阵亡兵种标记那一条）。`unit` 档不受
 * `raidLootOn` 限制——死了变单位是物品本身的双形态，和远征无关。
 */
export function dropItemsOnDeath(s: GameState, unit: Unit): void {
  const all = itemsOf(unit);
  if (all.length === 0) return;
  for (const it of all) {
    const def = itemDefIn(s, it.id);
    if (!def) continue;
    const mode = deathDropModeOf(def);
    if (mode === 'destroy') continue;
    if (mode === 'unit') {
      const type = def.unitForm?.type;
      if (!type || !s.unitTypes[type]) continue;
      /* 站在死者格子；被占就找紧邻一圈的空格 */
      const spots: Array<{ x: number; y: number }> = [{ x: unit.x, y: unit.y }];
      for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]] as const) spots.push({ x: unit.x + dx, y: unit.y + dy });
      const deathBoard = boardIdOf(unit);
      const spot = spots.find(
        (p) =>
          inBoundsOn(s, deathBoard, p.x, p.y) &&
          !s.units.some((u) => u.hp > 0 && u.x === p.x && u.y === p.y),
      );
      if (!spot) continue;
      const td = s.unitTypes[type]!;
      s.units.push({
        id: nextUnitId(s),
        type,
        owner: unit.owner,
        x: spot.x,
        y: spot.y,
        hp: td.maxHp,
        moved: false,
        acted: false,
        kills: 0,
        bornTurn: s.turn,
      });
      continue;
    }
    /* mode === 'drop'：和玩家「放下」同一档——真的落到地上（普通对局也落，
       不再看 raidLootOn；那个只管「兵种标记」和「画不画金色标记」） */
    s.drops = s.drops ?? [];
    s.drops.push({
      x: unit.x,
      y: unit.y,
      board: boardIdOf(unit),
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

/**
 * 把一件「已经开出是什么」的战利品（物品 id）塞进 `unit` 的背包（`slot:'gear'`）。
 * 返回 null = 成功；返回字符串 = 放不进（槽满了）。规则层 `pickUpAt` 开箱子用。
 */
export function pickUpLootItem(s: GameState, unit: Unit, itemId: string): string | null {
  const def = itemDefIn(s, itemId);
  if (!def) return `不认识的物品「${itemId}」`;
  const why = canPickUp(s, unit, def);
  if (why) return why;
  const r = addItem(s, unit, itemId, { slot: 'gear' });
  return typeof r === 'string' ? r : null;
}
