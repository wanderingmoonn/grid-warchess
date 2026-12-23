/**
 * 丹药：修士**藏在身上**的消耗品。
 *
 * ── 设计（2026-11-08 敲定）────────────────────────────────
 *
 * 三条边界，决定了后面每一处写法：
 *
 * 1. **丹药是"内服"的，不做投掷型。** 扔出去打人的东西是暗器，那是法术。
 *    所以服用永远作用于**自己**——这条让 `UNIT_ACTION` 不用带坐标，
 *    核心的动作通路一个字都不用改。
 * 2. **丹药是隐藏信息。** 对手看得见你身上的 buff（药力藏不住），
 *    但数不出你兜里还有几颗（那是底牌）。
 *    数量存在 `Unit.items`（`slot:'pill'`、`visible:'never'`），对手视图里
 *    整件抹掉（`fog.ts` 的 `redactUnit` → `redactItems` 按 `visible` 裁）。
 * 3. **携带是消耗品，不是能力。** 所以它比法术位宽松、也更容易失去：
 *    人死了药就没了（`custom` 跟着单位对象走，零代码），
 *    想补货就得回炼丹炉旁边站着炼。
 *
 * ── 存哪──────────────────────────────────────
 *
 * 丹药 = `Unit.items` 里 `slot:'pill'` 的实例（`ItemDef` 在 `PILL_ITEMS`，
 * 写 `ability` 指到它自己的能力 → 能力的 `onUse`/`canUse` 钩子做效果，
 * 见 `pillAbilityDef`；物品定义本身不带函数，2026-12-23「物品能力化」）。
 * `pillsOf/addPill/takePill` 保留函数名与签名，内部走物品层，
 * 调用方一个字不用动。老存档里的 `custom.pills` 由 `save-migrate` v16 搬进 `Unit.items`。
 *
 * ⚠️ 红线：本文件不许 import `../rules.ts` / `../auras.ts`（初始化链会成环，
 * 原因见 skills/sky-step.ts 顶部）。血量上限用 progression 的 `getMaxHp`，
 * 它和规则层的 `maxHpOf` 是同一个式子。
 */
import type { GameState, ItemDef, PlayerId, Unit } from '../types.ts';
import type { AbilityDef } from '../abilities.ts';
import { addItem, itemsOf, removeItem } from '../items.ts';
import { distBetweenUnits } from '../query.ts';
import { GOLD, addRes, resOf } from '../resources.ts';
import { getMaxHp, getRank } from './progression.ts';
import { manaOf, maxManaOf, setMana } from './mana.ts';
import { UNIT_IDS, isCultivatorUnit } from './identity.ts';
import { SPIRIT_STONE } from './resources.ts';

// ── 数值 ──────────────────────────────────────────

/** 身上最多能背几颗（还要加 ⌊境界/2⌋） */
export const PILL_CARRY_BASE = 3;
/** 回春丹：按生命上限回的比例 */
export const HEAL_PILL_RATIO = 0.12;
/** 回春丹：至少回这么多（0 期修士血薄，纯比例会回个位数） */
export const HEAL_PILL_FLOOR = 15;
/** 聚灵丹：回多少灵力（固定值，因为灵力上限只从 40 到 130，不需要按比例） */
export const SPIRIT_PILL_MANA = 40;
/** 护体丹：护甲加成比例 */
export const WARD_PILL_ARMOR_PCT = 0.25;
/** 护体丹：撑几个自己的回合 */
export const WARD_PILL_TURNS = 2;

/** 一颗丹药的数据。加一条 = 写一项 + 在 PILLS 里登记，别处一个字不用改 */
export interface PillDef {
  id: string;
  name: string;
  /** 一行话：吃下去会发生什么（面板、按钮小字、规则书共用这一份） */
  summary: string;
  /** 炼制花费。只有这两种资源，别再把资源表摊开 */
  cost: { gold: number; stone: number };
  /**
   * 什么时候**不该**吃（返回理由，不写 = 随时能吃）。
   *
   * 放在数据上而不是塞进 `pillUseProblem` 的 if：加第四颗丹的时候，
   * 不该还要回判定函数里补一条分支——那正是"加一条要改三处"的老毛病。
   */
  unusable?: (s: GameState, u: Unit) => string | null;
  /**
   * 实际效果。返回一句战报；返回 `null` 表示"这一颗不该吃"
   * （满血、满灵力）——调用方已经用 `pillUseProblem` 拦过一次，
   * 走到这里还返回 null 只可能是状态在两次判定之间变了。
   *
   * 同一个函数就是 `ItemDef.onUse` 钩子（`PILL_ITEMS` 里引用），
   * 不用再写第二份。**不写函数字段进存档**——定义跟着扩展走。
   */
  apply: (s: GameState, u: Unit) => string | null;
}

export const HEAL_PILL: PillDef = {
  id: 'healing-pill',
  name: '回春丹',
  summary: `回复 ${Math.round(HEAL_PILL_RATIO * 100)}% 生命上限（至少 ${HEAL_PILL_FLOOR} 点）`,
  cost: { gold: 15, stone: 3 },
  unusable: (s, u) => (u.hp >= getMaxHp(s, u) ? '生命值已满' : null),
  apply: (s, u) => {
    const max = getMaxHp(s, u);
    const want = Math.max(HEAL_PILL_FLOOR, Math.round(max * HEAL_PILL_RATIO));
    const real = Math.min(want, max - u.hp);
    if (real <= 0) return null;
    u.hp += real;
    return `恢复 ${real} 点生命`;
  },
};

export const SPIRIT_PILL: PillDef = {
  id: 'spirit-pill',
  name: '聚灵丹',
  summary: `立刻回复 ${SPIRIT_PILL_MANA} 点灵力`,
  cost: { gold: 20, stone: 6 },
  unusable: (_s, u) => (manaOf(u) >= maxManaOf(u) ? '灵力已满' : null),
  apply: (_s, u) => {
    const before = manaOf(u);
    const after = Math.min(maxManaOf(u), before + SPIRIT_PILL_MANA);
    if (after <= before) return null;
    setMana(u, after);
    return `灵力 +${after - before}`;
  },
};

export const WARD_PILL: PillDef = {
  id: 'ward-pill',
  name: '护体丹',
  summary: `护甲 +${Math.round(WARD_PILL_ARMOR_PCT * 100)}%，持续 ${WARD_PILL_TURNS} 回合`,
  cost: { gold: 25, stone: 8 },
  apply: (_s, u) => {
    /*
     * 2026-12-04 状态并表 第 5 步：从 `u.buff` 改成写状态。
     *
     * 服用新药覆盖旧药效：**同时只能有一种药力在身上**（这是原本的语义，
     * 没变）。现在覆盖的是"自己这一条状态"的回合数和百分比，
     * 不会再像以前那样把圣旗整条顶掉——`Unit.buff` 那个单槽已经不存在了。
     *
     * 数值放 `statusData['ward-pill']`：百分比由常量决定，
     * 但记在数据里能让"面板显示的药效"和"实际算的"永远是同一份。
     */
    u.status = { ...(u.status ?? {}), 'ward-pill': WARD_PILL_TURNS };
    u.statusData = { ...(u.statusData ?? {}), 'ward-pill': { armorPct: WARD_PILL_ARMOR_PCT } };
    return `护甲 +${Math.round(WARD_PILL_ARMOR_PCT * 100)}%，${WARD_PILL_TURNS} 回合内有效`;
  },
};

export const PILLS: readonly PillDef[] = [HEAL_PILL, SPIRIT_PILL, WARD_PILL];

// ── 丹药的能力（2026-12-23「物品能力化」）────────────────────────
//
// 丹药的机制挂在**能力**上：每颗丹一条能力，`ItemDef.ability` 指过去，`ItemDef` 上不再写
// `onUse`/`useProblem` 函数（和收容包的四件物品同一套写法）。
//
// 能力 id = `pill-<丹药 id>`；能力定义由 `pillAbilityDef(p)` 现场拼出来（`CULTIVATION_ABILITIES`
// 里已经含这三条——不在 `CULTIVATION_ABILITIES` 里的能力 `abilityById` 查不到）。

/** 丹药能力 id 的前缀 */
export const PILL_ABILITY_PREFIX = 'pill-';
/** 一颗丹药对应的能力 id */
export function pillAbilityIdOf(pillId: string): string {
  return `${PILL_ABILITY_PREFIX}${pillId}`;
}
/** 一颗丹药的能力定义（`onUse` / `canUse` 钩子 = 原来的 `apply` / `unusable`） */
export function pillAbilityDef(p: PillDef): AbilityDef {
  return {
    id: pillAbilityIdOf(p.id),
    name: p.name,
    summary: p.summary,
    group: 'support',
    hooks: {
      onUse: (c) => p.apply(c.state, c.unit),
      canUse: (c) => p.unusable?.(c.state, c.unit) ?? null,
    },
  };
}
/** 三颗丹药的能力（挂进 `CULTIVATION_ABILITIES`） */
export const PILL_ABILITIES: AbilityDef[] = PILLS.map(pillAbilityDef);

export function pillOf(id: string): PillDef | undefined {
  return PILLS.find((p) => p.id === id);
}

// ── 携带 ──────────────────────────────────────────

/** 这个修士能背几颗：3 + ⌊境界/2⌋（2 期 4 颗、9 期 7 颗） */
export function pillCarryCap(u: Unit): number {
  return PILL_CARRY_BASE + Math.floor(Math.max(0, getRank(u)) / 2);
}

/** 背包里 `slot:'pill'` 的实例 */
function pillInstancesOf(u: Unit) {
  return itemsOf(u).filter((it) => it.slot === 'pill');
}

/** 身上的袋子（种类 → 颗数）。永远返回一份新对象，随便改不影响真实数据 */
export function pillsOf(u: Unit): Record<string, number> {
  const out: Record<string, number> = {};
  for (const it of pillInstancesOf(u)) out[it.id] = (out[it.id] ?? 0) + 1;
  return out;
}

/** 一共背了几颗（上限按"颗数"算，不按种类） */
export function pillCountOf(u: Unit): number {
  return pillInstancesOf(u).length;
}

/**
 * 往身上装一颗。背包满了返回 false。
 *
 * 走 `items.addItem`（槽位 `pill`，上限由 `Expansion.slots` 的
 * `pill` 槽 = `pillCarryCap` 给）。定义要能在本局表里查到（`s.itemTable`）；
 * 直接调要传 `s`，老签名只有 `u` 的调用方改成传 `s`——见下方重载。
 */
export function addPill(u: Unit, id: string): boolean {
  return addPillIn(undefined, u, id);
}

/**
 * 带 `s` 的版本：走 `items.addItem` 的正规路径（会看 `s.itemTable`：扩展没开就不让放）。
 *
 * 规则层（`hooks.ts` 炼丹）用这个；老调用方（测试里 `addPill(qi, id)`）没有 `s`
 * 仍然是放得进的——只要总数没超过 `pillCarryCap`。
 */
export function addPillIn(s: GameState | undefined, u: Unit, id: string): boolean {
  const cap = pillCarryCap(u);
  if (s) {
    /*
     * 正规路径（炼丹）：先判"颗数上限"（和原来一个口径：按颗数，不按种类），
     * 再走 `items.addItem`（槽位 `pill`、uid 发号、本局表都在那边）。
     * 不直接用 `canAddItem` 判上限：它按 `slot:'pill'` 的**实例数**算，是一个口径的近似；
     * 丹药的规则是 `pillCarryCap`（`3 + ⌊境界/2⌋`），这里以它为准。
     */
    if (pillCountOf(u) >= cap) return false;
    const r = addItem(s, u, id, { slot: 'pill' });
    return typeof r !== 'string';
  }
  if (pillCountOf(u) >= cap) return false;
  /* 没有 s（老调用方：测试里 `addPill(qi, id)`）：uid 走物品层同一个发号器。
   * 假状态要带够 `addItem` 会读的字段（`unitTypes`：查槽位类型；`config.expansionIds`）——
   * 上限前面自己判过了，这里只让它别抛。 */
  const fake = {
    nextItemSeq: (u as unknown as { __pillSeq?: number }).__pillSeq ?? 1,
    unitTypes: { [u.type]: { id: u.type, slots: { pill: cap } } },
    config: { expansionIds: [] as string[] },
  } as unknown as GameState;
  const r = addItem(fake, u, id, { slot: 'pill' });
  if (typeof r === 'string') return false;
  (u as unknown as { __pillSeq?: number }).__pillSeq = fake.nextItemSeq;
  return true;
}

/** 从身上拿掉一颗。没有返回 false */
export function takePill(u: Unit, id: string): boolean {
  const inst = pillInstancesOf(u).find((it) => it.id === id);
  if (!inst) return false;
  return removeItem(u, inst.uid);
}

/**
 * 丹药的 `ItemDef`。
 *
 * 同一种丹药在背包里是**每颗一个实例**（`left` 不写、`on` 不写）：能背三颗回春丹
 * 就是三条 `i1/i2/i3`。`activate:'active'` 表示要点一下才生效（吃），
 * `visible:'never'` 表示对手视图里整件抹掉（原来的 `custom.pills` 隐藏）。
 * 效果走 `onUse` 钩子（= 原来的 `apply`），不写进存档。
 */
function pillItem(p: PillDef): ItemDef {
  return {
    id: p.id,
    name: p.name,
    summary: p.summary,
    owner: 'cultivation',
    slot: 'pill',
    activate: 'active',
    visible: 'never',
    consume: true,
    onDropOnDeath: 'destroy',
    /* 2026-12-23「物品能力化」：效果挂在能力 `pill-<id>` 的 onUse / canUse 上，物品定义不带函数 */
    ability: pillAbilityIdOf(p.id),
  };
}

/** 丹药的物品定义（`Expansion.items` 引用它们） */
export const PILL_ITEMS: ItemDef[] = PILLS.map(pillItem);

/** 按 id 查丹药的物品定义（`PILL_ITEMS` 按列表查太慢/易错；`s.itemTable` 里可能是克隆过的副本） */
export function pillItemDefOf(id: string): ItemDef | undefined {
  return PILL_ITEMS.find((d) => d.id === id);
}

// ── 炼丹炉 ────────────────────────────────────────

/** 脚下挨着的、活着的自家炼丹炉（和藏经阁/libraryNextTo 同一口径） */
export function furnaceNextTo(s: GameState, u: Unit): Unit | null {
  for (const b of s.units) {
    if (b.type !== UNIT_IDS.ALCHEMY_FURNACE) continue;
    if (b.owner !== u.owner || b.hp <= 0) continue;
    if (distBetweenUnits(s, b, u) <= 1) return b;
  }
  return null;
}

// ── 判定（面板置灰与规则拒绝共用同一份）───────────────

/**
 * 能不能吃这一颗。返回字符串 = 不能，字符串是给玩家看的理由。
 *
 * 和 `spellLearnProblem` 一个模式：`unitActions` 拿它决定灰不灰，
 * `onUnitAction` 拿它决定放不放行。各写一遍必然变成"按钮能点、点下去被拒"。
 */
export function pillUseProblem(s: GameState, u: Unit, pill: PillDef): string | null {
  if ((pillsOf(u)[pill.id] ?? 0) <= 0) return `身上没有「${pill.name}」`;
  return pill.unusable?.(s, u) ?? null;
}

/**
 * 能不能在炼丹炉旁边炼这一颗。
 *
 * 三条：站炉子旁、资源够、背包没满。**炼丹是瞬时的**——不走生产队列，
 * 因为丹药是消耗品，一颗一颗等回合会把"补给"变成"排队"。
 */
export function pillBrewProblem(s: GameState, owner: PlayerId, u: Unit, pill: PillDef): string | null {
  if (!isCultivatorUnit(s, u)) return '只有修士才炼丹';
  if (!furnaceNextTo(s, u)) return '要站在炼丹炉旁边才能炼';
  if (pillCountOf(u) >= pillCarryCap(u)) {
    return `装不下了（${pillCountOf(u)} / ${pillCarryCap(u)}）`;
  }
  const gold = resOf(s.players[owner], GOLD);
  if (gold < pill.cost.gold) return `金币不足（${gold} / ${pill.cost.gold}）`;
  const stones = resOf(s.players[owner], SPIRIT_STONE);
  if (stones < pill.cost.stone) return `灵石不足（${stones} / ${pill.cost.stone}）`;
  return null;
}

/** 真的扣资源。调用前必须先过 `pillBrewProblem` */
export function payForPill(s: GameState, owner: PlayerId, pill: PillDef): void {
  addRes(s.players[owner], GOLD, -pill.cost.gold);
  addRes(s.players[owner], SPIRIT_STONE, -pill.cost.stone);
}
