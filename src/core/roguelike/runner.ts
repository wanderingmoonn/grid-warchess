/**
 * 一轮战斗的"外壳"：撤离阶段 + 结算（2026-11-19）。
 *
 * 为什么放 core 而不是 UI：它是纯状态机——只读 GameState，产出一个新快照。
 * 这样能在 node 里直接跑真对局来测，不用开浏览器。
 *
 * **不改 rules.ts**：敌人清空、倒计时、入城判定都在这里看，规则层一个字没动。
 */

import type { GameState, PlayerId, Unit, UnitTypeDef } from '../types.ts';
import { canStandAt, cityTiles } from '../rules.ts';
import { distBetweenUnits, earthW, footprintOf, tilesOfUnit } from '../query.ts';
import { occupiedUnitCells } from './loot-spots.ts';
import { stowedEntries } from '../stowed-units.ts';
import { isCultivatorDef, isCultivatorUnit } from '../cultivation/identity.ts';
import { getExp, totalHpBonusForRank } from '../cultivation/progression.ts';
import type { ActiveRaid, RosterUnit, RunState } from './run-state.ts';
import { registerRankVariant, raidExp, rankFromExp, type RaidLootEntry } from './exp.ts';
import { ESCORT_SEAL, type RaidSummary } from './contracts.ts';
import { firstWaveTurn, pickPermitWeighted, spawnZoneReinforcement, waveInterval, zoneById, zoneHeroPermitPool, zonePermitPool, zoneScenario } from './zones.ts';
import { canonicalGearId, itemById, isPermitItem, makePermitId, itemPrice, keepBest, chestGoldRate, expeditionGear, itemRarity, lootFrom, padGear } from './items.ts';
import { addItem, canAddItem, itemDefIn, itemsOf, removeItem, slotCapOf, slotUsedOf } from '../items.ts';
import { itemDropFrom, isItemDrop, ITEM_DROP_PREFIX } from '../item-actions.ts';
import { ensureRosterIdentity, cityCapacity, settleRoster } from './roster.ts';
import { settleGold } from './rewards.ts';

/**
 * 铺兵时绑定永久身份，返回新的兵种表供下一名队员继续派生。
 *
 * 装备：**不再派生 `#g:` 兵种**，`roster.gear` 里的每件
 * 写进 `unit.items`（`slot:'gear'`，`addItem` 发 uid）；数值走 `ItemDef.mods`，由规则层
 * 读 `Unit.items` 叠上去。军衔仍是 `~R<等级>` 派生兵种（不受影响）。
 */
export function bindRosterUnit(
  types: Record<string, UnitTypeDef>,
  unit: Unit,
  roster: RosterUnit,
  state?: GameState,
) {
  const rank = rankFromExp(roster.exp ?? 0);
  const variant = registerRankVariant(types, roster.type, rank);
  const isCult = isCultivatorDef(types[roster.type]);
  const hpBonus = isCult ? totalHpBonusForRank(rank) : 0;
  const maxHp = variant.types[variant.id].maxHp + hpBonus;
  const hp = Math.min(roster.hp, maxHp);
  const bound: Unit = {
    ...unit,
    type: variant.id,
    hp,
    rosterUid: roster.uid,
    ...(isCult ? {
      ...(hpBonus > 0 ? { maxHpBonus: hpBonus } : {}),
      custom: { ...(unit.custom ?? {}), rank, exp: roster.exp ?? 0 },
    } : {}),
  };
  /* 装备写进背包（`slot:'gear'`）；有 `state` 就用它发 uid（`addItem`），没有就临时发号器 */
  bindGearItems(state, bound, roster.gear);
  return { types: variant.types, unit: bound };
}

/** 把一串装备 id（`RosterUnit.gear`，3 格、可含 null）写进 `Unit.items`（`slot:'gear'`） */
function bindGearItems(state: GameState | undefined, u: Unit, gear: readonly (string | null)[] | undefined): void {
  const ids = (gear ?? []).filter((g): g is string => typeof g === 'string' && g.length > 0).map(canonicalGearId);
  if (ids.length === 0) return;
  if (state) {
    for (const id of ids) {
      if (!itemDefIn(state, id)) continue;
      addItem(state, u, id, { slot: 'gear' });
    }
    return;
  }
  /* 没有 state（老单测只传 types/unit/roster）：直接往 items 里补实例，uid 用 `gear-` 前缀避免撞号 */
  const cur = itemsOf(u).slice();
  let seq = cur.length;
  for (const id of ids) {
    seq += 1;
    cur.push({ id, uid: `gear-${seq}`, slot: 'gear' });
  }
  u.items = cur;
}

/** 战斗和营地练习都按同一份花名册顺序入城，保留军衔、装备与编号。 */
export function deployRosterAtCity(state: GameState, roster: readonly RosterUnit[], seat: PlayerId): void {
  const city = state.cities.find(c => c.owner === seat && !c.ruined);
  if (!city) return;
  const spots = cityTiles(city);
  const width = earthW(state);
  const taken = occupiedUnitCells(state);
  for (const c of state.chests ?? []) taken.add(c.y * width + c.x);
  for (const r of roster) {
    const size = footprintOf(state, r.type);
    const free = ({ x, y }: { x: number; y: number }) =>
      canStandAt(state, x, y, r.type) &&
      cityTiles({ x, y, size }).every(p => !taken.has(p.y * width + p.x));
    // 大机体从右下角起放，锚点可向左上外扩，保证占地仍与城格相交。
    const offset = size - 1;
    const anchors = offset === 0 ? spots : cityTiles({
      x: city.x - offset, y: city.y - offset, size: city.size + offset,
    }).reverse();
    const spot = anchors.find(free);
    if (!spot) continue;
    const bound = bindRosterUnit(state.unitTypes, {
      id: 'u' + state.nextUnitSeq++, type: r.type, owner: seat, x: spot.x, y: spot.y,
      hp: r.hp, kills: 0, moved: false, acted: false,
    }, r, state);
    state.unitTypes = bound.types;
    state.units.push(bound.unit);
    for (const p of tilesOfUnit(state, bound.unit)) taken.add(p.y * width + p.x);
  }
}

export type Phase = 'battle' | 'evac' | 'done';

export interface RunnerSnapshot {
  phase: Phase;
  /** 撤离还剩几手（只在 evac 阶段有意义） */
  evacLeft: number;
  /** 敌人清空时是第几手（用来算"省了几手"） */
  clearedTurn: number | null;
}

export interface RunnerCtx {
  run: RunState;
  stageIndex: number;
  /** 普通关 2 / Boss 1 / 任务 3 */
  evacTurns: number;
  /** 期望手数：算"省下几手"的基准 */
  expectedTurns: number;
  /** 玩家席位（撤离只看"我的兵有没有进城"） */
  playerSeat: PlayerId;
  /** 遗物「军械」：带回来的兵按上限回满 */
  healIntake?: boolean;
}

export interface StageResult {
  discoveredInRaid?: string[];
  expGainByUid: Record<string, number>;
  permits: string[];
  fallen: RosterUnit[];
  nextSerial: number;
  summary: RaidSummary;
  surplus: string[];
  gold: number;
  /** 带走的人（已经受兵额限制） */
  taken: RosterUnit[];
  /** 没带走的人（城外 / 兵额溢出） */
  left: RosterUnit[];
  refund: number;
  /** 实际用了几手 */
  turnsUsed: number;
  /** 没清场就结束（败退） */
  halfDone: boolean;
  /** 战利品变现得到的金币（撤离时按"每类只留最好的一件"卖掉其余） */
  lootGold: number;
  /** 卖掉的东西（给提示用） */
  sold: string[];
  /** 本关结束时剩下的钥匙（写回 run.keys，跨关保留） */
  keys: number;
  /** 因为 3 格满了而丢掉的件数 */
  dropped: number;
}

/**
 * 撤离阶段必须**把胜负按下不表**（2026-11-19）。
 *
 * `applyAction` 开头就有一句 `if (s.winner) return { ok:false, reason:'对局已结束' }`，
 * 而"敌人清空"会立刻判赢——不处理的话倒计时一开始就动不了，玩家只能干看着。
 *
 * 做法：撤离期间把 `winner` 抹掉（记在 runner 的快照里），结算时再按快照恢复。
 * **不改 rules**：这里动的是这一局的状态副本，规则层的判定一个字没变。
 */
export function keepPlaying(state: GameState): GameState {
  if (state.winner) state.winner = null;
  return state;
}

export function initRunner(): RunnerSnapshot {
  return { phase: 'battle', evacLeft: 0, clearedTurn: null };
}

function foesOf(state: GameState, seat: PlayerId): number {
  // 守卫箱的塔不算敌人（2026-11-29）：不挡撤离，玩家可以绕开它们
  return state.units.filter((u) => u.owner !== seat && u.hp > 0 && !u.lootGuard).length;
}

/**
 * 每走一步之后调一次。
 *
 * 两条转移：
 *   · 敌人清空（且没分胜负）→ 进入撤离，倒计时 = `ctx.evacTurns`
 *   · 撤离中每次**换手**（`turn` 变化）→ 倒计时 -1，到 0 就结束
 *
 * 用 `turn` 变化而不是"每次 END_TURN"：AI 回合也会 END_TURN，
 * 按行动数扣会让倒计时凭空变短。
 */
export function observe(
  _prev: GameState,
  next: GameState,
  snap: RunnerSnapshot,
  ctx: RunnerCtx,
): RunnerSnapshot {
  if (snap.phase === 'done') return snap;

  if (snap.phase === 'battle') {
    // 输了就没得撤
    if (next.winner && next.winner !== ctx.playerSeat) return { ...snap, phase: 'done' };
    /*
     * 清场只记一个时间戳（算"省了几手"用），**不再触发撤离**。
     * 2026-11-29：上一版"敌人清空 → 自动撤离"是清版肉鸽的遗留，
     * 搜打撤里撤是你随时能做的决定，跟敌人死没死无关。
     */
    const clearedTurn = snap.clearedTurn ?? (foesOf(next, ctx.playerSeat) === 0 ? next.turn : null);
    /*
     * 2026-11-30：**撤离改成按钮**。这里不再自动进撤，只记清场时间；
     * 条件判定挪到 `evacReadiness()`，由顶栏那颗「撤离」按钮按需来问。
     */
    return { ...snap, clearedTurn };
  }

  /*
   * 撤离倒计时**不在这里扣**（2026-11-19 第三次修）。
   *
   * 试过两种信号都不成立：
   *   · 按 `turn` 变化 → 敌人被清空后它的回合空转，一个来回烧掉两手；
   *   · 按 `current` 回到玩家 → 敌人没兵时引擎直接把回合跳回玩家，
   *     `current` 从头到尾都是 A，信号根本不出现（实测 evacLeft 卡在 2）。
   * 现在改成**玩家每按一次"结束回合"扣一手**（见 `onPlayerEndTurn`），
   * 这才是"写 2 就真能走两个回合"的字面意思。
   */
  return snap;
}

/**
 * 玩家结束了自己的一回合：撤离倒计时 -1，到 0 就结束。
 *
 * 只认玩家自己的动作，不猜状态变化——敌人有没有兵、引擎跳不跳回合都不影响。
 */
export function onPlayerEndTurn(snap: RunnerSnapshot, _ctx: RunnerCtx): RunnerSnapshot {
  if (snap.phase !== 'evac') return snap;
  const left = snap.evacLeft - 1;
  return left <= 0 ? { ...snap, phase: 'done', evacLeft: 0 } : { ...snap, evacLeft: left };
}

export function tickRaidEscalation(state: GameState, ctx: RunnerCtx) {
  const zone = zoneById(ctx.run.zoneId ?? state.config.extractZoneId);
  const spawned: Unit[] = [];
  let accelerated = false;
  if (!zone) return { spawned, alertLevel: 0, nextWaveTurn: 0, accelerated };
  const raid = ctx.run.activeRaid ??= { stageNode: ctx.run.node, snap: initRunner(), lootLog: [] };
  raid.alertLevel ??= 0;
  raid.nextWaveTurn ??= firstWaveTurn(zone);
  const cleared = !foesOf(state, ctx.playerSeat);
  if (cleared && raid.nextWaveTurn > state.turn + 2) {
    raid.nextWaveTurn = state.turn + 2;
    accelerated = true;
  }
  // 无兵时引擎可能直接跳回 A，不能一直等待 B。
  if (state.turn >= raid.nextWaveTurn && (state.current === 'B' || cleared)) {
    spawned.push(...spawnZoneReinforcement(state, zone, ctx.run.seed, ++raid.alertLevel));
    raid.nextWaveTurn = state.turn + waveInterval(zone);
  }
  return { spawned, alertLevel: raid.alertLevel, nextWaveTurn: raid.nextWaveTurn, accelerated };
}

export interface RaidLootEvent {
  unitId: string;
  itemId: string;
  tier: RaidLootEntry['tier'] | null;
  deep: boolean;
  placed: boolean;
}

function rollItem(state: GameState, ctx: RunnerCtx, u: Unit, source: string, slot: number, count: number, deep: boolean) {
  if (itemById(source) || isPermitItem(source) || source === ESCORT_SEAL) return canonicalGearId(source);
  const zone = zoneById(ctx.run.zoneId ?? state.config.extractZoneId);
  const tier = chestTier(source);
  const roll = (hash32([ctx.run.seed, u.id, source, slot, count].join('#')) % 1000) / 1000;
  const packs = ctx.run.expansions ?? state.config.expansionIds;
  if (!zone || !tier) return lootFrom(source, state.unitTypes[source], roll, packs);
  const bonus = zoneScenario(zone, ctx.run.seed, packs).mutator.lootTierBonus;
  // 装备、普通许可、英雄许可共用一次品质判定，不因多开许可池绕过战区概率。
  const key = [ctx.run.seed, u.id, count, source].join(':');
  const legendary = hash32('quality:' + key) % 10000 < Math.round(chestGoldRate(zone.era, tier, deep, bonus) * 100);
  if (tier === 3 || deep) {
    if (legendary && tier === 3) {
      const heroPool = zoneHeroPermitPool(zone, packs);
      const heroDraw = hash32(key + ':hero');
      if (heroPool.length && heroDraw % 100 < 35) {
        return makePermitId(heroPool[Math.floor(heroDraw / 100) % heroPool.length]!);
      }
    }
    const pool = zonePermitPool(zone, packs).filter(id => (itemRarity(makePermitId(id)) === 5) === legendary);
    const unlocked = ctx.run.unlockedUnits ?? [];
    const allUnlocked = pool.every(id => unlocked.includes(id));
    const chance = allUnlocked ? (tier === 3 ? 15 : 6) : (tier === 3 ? 40 : 15);
    const draw = hash32(key);
    if (pool.length && draw % 100 < chance) {
      const picked = pickPermitWeighted(pool, unlocked, Math.floor(draw / 100));
      if (picked) return makePermitId(picked);
    }
  }
  const quality = Math.max(zone.era, tier + 1) + Number(deep) + (tier > 1 || deep ? bonus : 0);
  return expeditionGear(legendary, quality, roll, packs);
}

/**
 * 这个兵旁边还挂着的**旧派生装备**：
 * 兵种 id 带 `#g:` 尾巴时把尾巴拆成 gear 列表；没有就是 undefined。
 */
function legacyGearOfType(type: string, gear?: readonly (string | null)[] | undefined): (string | null)[] | undefined {
  if (gear) return padGear(gear);
  const at = type.indexOf('#g:');
  if (at <= 0) return undefined;
  return padGear(type.slice(at + 3).split('+').filter(Boolean));
}

/** 这个兵身上**装备槽**里现在装着几件（`Unit.items` 里 `slot:'gear'` 的实例） */
function gearItemsOf(u: Unit) {
  return itemsOf(u).filter((it) => it.slot === 'gear');
}

/** `raid.unitGear` 的兼容入口：从 `Unit.items` 读出该兵 `slot:'gear'` 的 id 列表（空位补 null 到 3 格） */
function liveGearOf(u: Unit): (string | null)[] {
  const items = gearItemsOf(u);
  const out: (string | null)[] = items.map((it) => it.id);
  while (out.length < 3) out.push(null);
  return out;
}

/** 这个兵还能不能再装一件装备（`slot:'gear'` 的槽位上限；`Unit.items` 是唯一真相） */
function hasFreeGearSlot(state: GameState, u: Unit): boolean {
  return slotUsedOf(u, 'gear') < slotCapOf(state, u, 'gear');
}

function startingGear(ctx: RunnerCtx, u: Unit): (string | null)[] {
  const fromRoster = ctx.run.roster.find(r => r.uid && r.uid === u.rosterUid)?.gear;
  return padGear(fromRoster ?? legacyGearOfType(u.type));
}

/**
 * 捡到一件东西（`source`：`chest:N` 箱子 / `item:<id>` 物品掉落 / 直接给物品 id）：
 * 走物品层 `addItem` 塞进 `Unit.items`（`slot:'gear'`），满了就掉在脚下（`item:<id>` 掉落）。
 *
 * 返回值给界面/结算看：`itemId` 是最终那件物品的 id。
 */
function collect(state: GameState, ctx: RunnerCtx, raid: ActiveRaid, u: Unit, source: string, history?: RaidLootEntry[]): RaidLootEvent {
  const slot = gearItemsOf(u).length;
  const tier = chestTier(source);
  const zone = zoneById(ctx.run.zoneId ?? state.config.extractZoneId);
  const city = state.cities.find(c => c.owner === ctx.playerSeat && !c.ruined);
  const index = history?.findIndex(e => e.unitId === u.id && e.tier === tier) ?? -1;
  const deep = history ? index >= 0 && history.splice(index, 1)[0].deep
    : !!zone && !!city && Math.abs(u.x - city.x) + Math.abs(u.y - city.y) >= zone.deepRadius;
  if (tier) raid.lootLog.push({ unitId: u.id, tier, deep });
  const count = raid.lootLog.filter(e => e.unitId === u.id).length;
  const itemId = rollItem(state, ctx, u, source, slot, count, deep);
  const def = itemDefIn(state, itemId);
  const why = def ? canAddItem(state, u, def) : `不认识的物品「${itemId}」`;
  if (why) {
    (state.drops ??= []).push({ x: u.x, y: u.y, fromType: itemDropFrom(itemId) });
    raid.overflowCount = (raid.overflowCount ?? 0) + 1;
    return { unitId: u.id, itemId, tier, deep, placed: false };
  }
  const added = addItem(state, u, itemId, { slot: 'gear' });
  if (typeof added === 'string') {
    (state.drops ??= []).push({ x: u.x, y: u.y, fromType: itemDropFrom(itemId) });
    raid.overflowCount = (raid.overflowCount ?? 0) + 1;
    return { unitId: u.id, itemId, tier, deep, placed: false };
  }
  if (itemById(itemId) && !(raid.discoveredInRaid ??= []).includes(itemId)) raid.discoveredInRaid.push(itemId);
  return { unitId: u.id, itemId, tier, deep, placed: true };
}

/** 把第 `slot` 格（`Unit.items` 里 `slot:'gear'` 的第几个）的装备丢到脚下（`discardUnitGearSlot`；面板走物品层的 `drop:<uid>`） */
export function discardUnitGearSlot(state: GameState, ctx: RunnerCtx, unitId: string, slot: number) {
  const u = state.units.find(v => v.id === unitId && v.owner === ctx.playerSeat && v.hp > 0);
  if (!u || !Number.isInteger(slot) || slot < 0) return { ok: false };
  const items = gearItemsOf(u);
  const inst = items[slot];
  if (!inst) return { ok: false };
  const dropped = inst.id;
  removeItem(u, inst.uid);
  (state.drops ??= []).push({ x: u.x, y: u.y, fromType: itemDropFrom(dropped) });
  return { ok: true, dropped };
}

/**
 * 捡起脚下的掉落（`pickupFloorDrop`）：**具体物品**（`item:<id>`）走物品层 `addItem`
 * 塞进 `Unit.items`（和自动捡 `pickUpItemDrops` 同一个口径），箱子/许可等走 `collect` 开出。
 */
/** 召唤物属于战时临时单位，不计入远征撤离人数/遗落、不占装备槽也不带回营地 */
export function isSummonedUnit(state: GameState, u: Unit): boolean {
  return Boolean(u.summoned || state.unitTypes[u.type]?.summonedOnly);
}


export function pickupFloorDrop(state: GameState, ctx: RunnerCtx, unitId: string, dropIndex: number) {
  const raid = ctx.run.activeRaid;
  const u = state.units.find(v => v.id === unitId && v.owner === ctx.playerSeat && v.hp > 0);
  const d = state.drops?.[dropIndex];
  if (!u || isSummonedUnit(state, u) || !d || d.x !== u.x || d.y !== u.y || d.fromType === 'key' || !raid) return { ok: false };
  if (isItemDrop(d.fromType)) {
    if (!hasFreeGearSlot(state, u)) return { ok: false };
    const id = d.fromType.slice(ITEM_DROP_PREFIX.length);
    const def = itemDefIn(state, id);
    if (!def) return { ok: false };
    const left = (d as { left?: number }).left;
    const added = addItem(state, u, id, { slot: 'gear', ...(typeof left === 'number' ? { left } : {}) });
    if (typeof added === 'string') return { ok: false };
    state.drops!.splice(dropIndex, 1);
    return { ok: true, itemId: id };
  }
  if (!raid.unitGear?.[unitId]?.includes(null)) return { ok: false };
  state.drops!.splice(dropIndex, 1);
  const event = collect(state, ctx, raid, u, d.fromType);
  return { ok: true, itemId: event.itemId };
}

/**
 * 每次走一步后同步活跃远征：
 *   · 进场的我方兵第一次出现 → 把花名册里的装备写进 `Unit.items`（`bindRosterUnit` 已经做过就跳过）；
 *   · 把 `state.picked` 里的账（老写法的箱子/战利品）逐条 `collect` 成物品；
 *   · `raid.unitGear` 只做**兼容快照**（给老代码/界面读一下），不是真相。
 */
export function updateActiveRaid(prev: GameState, next: GameState, snap: RunnerSnapshot, ctx: RunnerCtx,
  events: RaidLootEvent[] = []): ActiveRaid {
  const previous = ctx.run.activeRaid;
  const raid: ActiveRaid = {
    ...previous, stageNode: ctx.run.node, snap: observe(prev, next, snap, ctx),
    lootLog: [...previous?.lootLog ?? []],
    guardsKilled: (previous?.guardsKilled ?? 0) + prev.units.filter(u => u.lootGuard && u.owner !== ctx.playerSeat && u.hp > 0 &&
      !next.units.some(v => v.id === u.id && v.hp > 0)).length,
  };
  const zone = zoneById(ctx.run.zoneId ?? next.config.extractZoneId);
  if (!zone) return raid;
  raid.alertLevel ??= 0;
  raid.nextWaveTurn ??= firstWaveTurn(zone);
  raid.discoveredInRaid = [...previous?.discoveredInRaid ?? []];
  const allPlayerUnitsWithPos = (s: GameState): Array<{ unit: Unit; x: number; y: number }> => {
    const out: Array<{ unit: Unit; x: number; y: number }> = [];
    for (const u of s.units) {
      if (u.owner === ctx.playerSeat && u.hp > 0) out.push({ unit: u, x: u.x, y: u.y });
    }
    for (const entry of stowedEntries(s, { includeTimeGap: true })) {
      if (entry.unit.owner !== ctx.playerSeat || entry.unit.hp <= 0) continue;
      out.push({
        unit: entry.unit,
        x: entry.carrier?.x ?? entry.unit.x,
        y: entry.carrier?.y ?? entry.unit.y,
      });
    }
    return out;
  };
  for (const { unit: u } of allPlayerUnitsWithPos(next)) {
    if (gearItemsOf(u).length === 0) {
      /* 老存档 / 直接放到场上的花名册兵：补写装备进背包（有 roster 才补，避免给临时兵乱发） */
      const roster = u.rosterUid ? ctx.run.roster.find(r => r.uid === u.rosterUid) : undefined;
      if (roster?.gear?.some(Boolean)) bindGearItems(next, u, roster.gear);
      else {
        /* 老存档里 `#g:` 派生兵种 id：拆回基础兵种 + 装备进背包 */
        const at = u.type.indexOf('#g:');
        if (at > 0) {
          const legacy = padGear(u.type.slice(at + 3).split('+').filter(Boolean));
          u.type = u.type.slice(0, at);
          bindGearItems(next, u, legacy);
        }
      }
    }
  }
  /*
   * `state.picked` 这条旧账的处理——
   *   · 真实对局里 `pickUpAt` 已经把箱子/许可当场塞进 `Unit.items`，不会再有新 `picked`；
   *   · 但老存档 / 老单测 / 直接从 `picked` 塞进来的账（`chest:N`、`permit:`、`cargo:seal`）
   *     在这里逐条 `collect`：`item:<id>` / 许可 / 封条 → `addItem`；`chest:N` → 开出物品
   *     （同时补 `lootLog` 的箱子档位）；槽满的留回 `picked`（结算按老办法算）。
   *   · 对局里真开箱（`Unit.items` 比上一拍多出的 gear 物品）：按"这一拍开掉的箱子"补 `lootLog`。
   */
  {
    const prevById = new Map(prev.units.map(u => [u.id, u]));
    for (const u of next.units) {
      if (u.owner !== ctx.playerSeat) continue;
      const before = gearItemsOf(prevById.get(u.id) ?? u);
      const added = gearItemsOf(u).slice(before.length);
      if (added.length === 0) continue;
      const nowChests = next.chests ?? [];
      const opened = (prev.chests ?? []).filter(c => !nowChests.some(v => v.x === c.x && v.y === c.y) && c.x === u.x && c.y === u.y);
      for (const c of opened) {
        const tier = c.tier;
        if (!tier) continue;
        const city = next.cities.find(ci => ci.owner === ctx.playerSeat && !ci.ruined);
        const deep = !!city && Math.abs(u.x - city.x) + Math.abs(u.y - city.y) >= zone.deepRadius;
        raid.lootLog.push({ unitId: u.id, tier, deep });
      }
    }
    const remaining: NonNullable<GameState['picked']> = [];
    for (const p of next.picked ?? []) {
      const u = next.units.find(v => v.id === p.unitId && v.owner === ctx.playerSeat);
      if (u && !isSummonedUnit(next, u)) {
        const event = collect(next, ctx, raid, u, p.fromType);
        if (event.placed) {
          events.push(event);
          continue;
        }
        /* 槽满：留回 `picked`（结算时按老路算） */
      }
      remaining.push(p);
    }
    if ((next.picked?.length ?? 0) !== remaining.length) next.picked = remaining.length ? remaining : undefined;
  }
  /* 兼容快照：`unitGear` 记一份当前装备（老界面/老存档读它；结算/掉落一律读 `Unit.items`） */
  raid.unitGear = { ...previous?.unitGear };
  for (const { unit: u } of allPlayerUnitsWithPos(next)) {
    if (!isSummonedUnit(next, u)) raid.unitGear[u.id] = liveGearOf(u);
  }
  return raid;
}

/** 乘员跟随载具的实际占地，不能把货舱里机体的尺寸算给载具。 */
function liveExtractableUnits(state: GameState, seat: PlayerId) {
  const out: Array<{ unit: Unit; onBoard: Unit }> = [];
  for (const u of state.units) {
    if (u.owner === seat && u.hp > 0 && !isSummonedUnit(state, u)) {
      out.push({ unit: u, onBoard: u });
    }
  }
  for (const entry of stowedEntries(state, { includeTimeGap: true })) {
    const u = entry.unit;
    if (u.owner !== seat || u.hp <= 0 || isSummonedUnit(state, u)) continue;
    out.push({ unit: u, onBoard: entry.carrier ?? u });
  }
  return out;
}

function chestTier(source: string) {
  if (source === 'chest:1') return 1;
  if (source === 'chest:2') return 2;
  if (source === 'chest:3') return 3;
  return null;
}

/** 和棋盘相同，机体与城市在同一张图上有重合格才算入城。 */
function evacuationCityTest(state: GameState, seat: PlayerId) {
  const city = state.cities.find((c) => c.owner === seat && !c.ruined);
  return city && ((u: Unit) => distBetweenUnits(state, u, city) === 0);
}

/** 玩家单位的"身价"：按招募价估，查不到就按 60 */
function valueOfUnit(state: GameState, type: string): number {
  const def = state.unitTypes[type];
  if (!def) return 60;
  return Math.max(30, def.cost ?? 60);
}

/**
 * 结束这一关并结算。
 *
 * 顺序很重要：**先按城内/城外分，再受兵额限制**——城外的人不管兵额多少都带不走，
 * 城内的人超过兵额才需要按身价排。
 */
/**
 * 远征搜掠的胜负判定（**走 `settleStage` 这一套，不走 `checkWinner`**）。
 *
 * 2026-12-18 胜负条件重构第 5 步的登记：`config.extractZoneId`（带撤离点的远征关）在
 * `outcomeOf(s)` 里归为 `manual` —— 规则层的 `checkWinner` 直接返回 `null`（不判胜负）。
 * 这一套读 `state.winner` 等局面量自己算：`winner` 不是玩家就输了、城里的人按兵额带走。
 * 三套 `manual` 入口（肉鸽 `outcomeOf` / 上帝 `runGodFight` / 远征 `settleStage`）**不合并**
 * （判定标准本来就不同），只在这里登记。
 */
export function settleStage(state: GameState, snap: RunnerSnapshot, ctx: RunnerCtx): StageResult {
  const defeated = !!state.winner && state.winner !== ctx.playerSeat;
  const inside = defeated ? undefined : evacuationCityTest(state, ctx.playerSeat);
  const mineEntries = liveExtractableUnits(state, ctx.playerSeat);
  const mine = mineEntries.map((e) => e.unit);
  const { roster, nextSerial } = ensureRosterIdentity(ctx.run.roster, ctx.run.nextSerial);
  const originals = new Map(roster.map(r => [r.uid, r]));
  const zone = zoneById(ctx.run.zoneId ?? state.config.extractZoneId);
  const logs = new Map<string, RaidLootEntry[]>();
  for (const entry of ctx.run.activeRaid?.lootLog ?? []) {
    const list = logs.get(entry.unitId) ?? [];
    list.push(entry);
    logs.set(entry.unitId, list);
  }
  const picks = new Map<string, string[]>();
  for (const p of state.picked ?? []) {
    const list = picks.get(p.unitId) ?? [];
    list.push(p.fromType);
    picks.set(p.unitId, list);
  }
  let dropped = ctx.run.activeRaid?.overflowCount ?? 0;
  const details = new Map<RosterUnit, { entries: RaidLootEntry[]; tiers: number[]; value: number; seal: boolean; cultExp: number; maxHp: number }>();
  const toRoster = (u: typeof mine[number]): RosterUnit => {
    const original = u.rosterUid ? originals.get(u.rosterUid) : undefined;
    if (original) originals.delete(original.uid);
    /* 兵种 id：去掉 `#g:`（老存档 / 老单测还会留）和 `~R<军衔>`，取花名册里的原兵种 */
    const at = u.type.indexOf('#g:');
    const baseType = at > 0 ? u.type.slice(0, at) : u.type;
    const type = original?.type ?? baseType.replace(/~R\d+$/, '');
    /*
     * 装备：**读 `Unit.items` 里 `slot:'gear'` 的实例**（唯一真相）。
     * 老单测 / 老存档没走 `updateActiveRaid`（没有 `activeRaid`、单位身上也没物品）时——
     * 看 `u.type` 里有没有 `#g:` 尾巴（老写法）或 `original.gear`（没进场的新兵）。
     */
    const items = gearItemsOf(u);
    const rawGear = items.length > 0 ? items.map(it => it.id) : null;
    const legacy = rawGear ?? legacyGearOfType(u.type) ?? original?.gear;
    const gear = padGear(legacy);
    /*
     * `activeRaid` 在 = 这一关正在/刚刚跑过 `updateActiveRaid`（背包就是真相，账已逐条 collect 过）；
     * 不在了（老单测直接调 `settleStage` 没调 `updateActiveRaid`），退回"拿 `state.picked` 逐条开箱"。
     */
    const live = (rawGear !== null || legacyGearOfType(u.type) !== undefined) && ctx.run.activeRaid !== undefined;
    const entries: RaidLootEntry[] = live ? logs.get(u.id) ?? [] : [];
    const tiers: number[] = entries.map(e => e.tier);
    let value = 0;
    if (live) {
      const starting = startingGear(ctx, u);
      for (const id of gear) {
        if (!id) continue;
        const index = starting.indexOf(id);
        if (index >= 0) starting.splice(index, 1);
        else value += itemPrice(id);
      }
    } else for (const source of picks.get(u.id) ?? []) {
      const tier = chestTier(source);
      const logged = logs.get(u.id)?.[entries.length];
      const deep = !!logged && logged.tier === tier && logged.deep;
      if (tier) entries.push({ unitId: u.id, tier, deep });
      const slot = gear.indexOf(null);
      if (slot < 0) { dropped++; continue; }
      if (tier) tiers.push(tier);
      const item = rollItem(state, ctx, u, source, slot, entries.length, deep);
      gear[slot] = item;
      value += itemPrice(item);
    }
    const maxHp = (state.unitTypes[baseType]?.maxHp ?? state.unitTypes[u.type]?.maxHp ?? 0) + (u.maxHpBonus ?? 0);
    const cultExp = isCultivatorUnit(state, u) ? getExp(u) : 0;
    const record = original?.record;
    const result: RosterUnit = {
      ...original, type, gear, hp: u.hp, cardLv: original?.cardLv ?? 0,
      record: {
        ...record, kills: (record?.kills ?? 0) + u.kills, sorties: (record?.sorties ?? 0) + 1,
        lastLayer: zone?.era ?? ctx.stageIndex + 1,
        wounds: (record?.wounds ?? 0) + Number(u.hp <= maxHp / 4),
      },
    };
    details.set(result, { entries, tiers, value, seal: gear.includes(ESCORT_SEAL), cultExp, maxHp });
    return result;
  };

  const inCity: RosterUnit[] = [];
  const outside: RosterUnit[] = [];
  for (const { unit: u, onBoard } of mineEntries) {
    if (inside?.(onBoard)) inCity.push(toRoster(u));
    else outside.push(toRoster(u));
  }

  /*
   * 兵额 = 城格数，**没有任何加成**（2026-11-21）。
   * 以前这里还有一项 `ctx.capacityBonus`（驮马遗物 +2），等于绕过"空间就是名额"
   * 凭空多塞两个人——和"城里挤满了就得当场选"这条设计正面冲突，已删除。
   */
  let lootGold = 0;
  const sold: string[] = [];
  const capacity = cityCapacity(state.config.citySize ?? 2);
  const valueOf = (u: RosterUnit): number => valueOfUnit(state, u.type);
  const split = settleRoster(inCity, outside, capacity, valueOf);
  const halfDone = snap.clearedTurn === null;
  const turnsUsed = snap.clearedTurn ?? state.turn;
  const gold = settleGold({
    stageIndex: ctx.stageIndex,
    taken: split.taken.length,
    turnsSaved: ctx.expectedTurns - turnsUsed,
    campDestroyed: false,
    halfDone,
  });

  /*
   * 变现（2026-11-29）：撤离成功后，**每类只留最好的一件穿身上**，其余卖掉。
   *
   * 掉落不再按击杀数算——现在靠"真的走过去捡"（`state.picked`），
   * 上面 `toRoster` 里已经把捡到的东西填进空格了。
   */
  const expGainByUid: Record<string, number> = {};
  const permits: string[] = [];
  const surplus: string[] = [];
  const summary: RaidSummary = {
    extracted: split.taken.length > 0, era: zone?.era ?? ctx.run.cityEra, chestTiers: [],
    guardsKilled: ctx.run.activeRaid?.guardsKilled ?? 0, escorted: false,
  };
  let serial = nextSerial;
  const taken = split.taken.map(u => {
    const detail = details.get(u)!;
    // 临时兵种可能不在全局表中；单独发号，不能因过滤了一名临时兵而串档。
    const identified = ensureRosterIdentity([u], serial);
    const identity = identified.roster[0];
    serial = identified.nextSerial;
    const gain = raidExp(detail.entries, true);
    const exp = Math.max((u.exp ?? 0) + gain, detail.cultExp);
    if (identity) expGainByUid[identity.uid] = exp - (u.exp ?? 0);
    const { keep, sell, permits: carried } = keepBest(u.gear);
    permits.push(...carried);
    summary.chestTiers.push(...detail.tiers);
    summary.escorted ||= detail.seal;
    if (zone) surplus.push(...sell);
    else for (const id of sell) {
      sold.push(id);
      lootGold += itemPrice(id);
    }
    return {
      ...u, uid: u.uid ?? identity?.uid, serial: u.serial ?? identity?.serial,
      hp: ctx.healIntake ? detail.maxHp || (state.unitTypes[u.type]?.maxHp ?? u.hp) : u.hp,
      gear: keep, exp, rank: rankFromExp(exp),
      record: { ...u.record, extracts: (u.record?.extracts ?? 0) + 1, loot: (u.record?.loot ?? 0) + detail.value },
    };
  });
  const fallen: RosterUnit[] = zone || mine.some(u => u.rosterUid) || !mine.length
    ? [...originals.values()].map(u => ({
      ...u, record: { ...u.record, sorties: u.record.sorties + 1, lastLayer: zone?.era ?? ctx.stageIndex + 1 },
    })) : [];
  for (const u of [...split.left, ...fallen]) if (u.uid) expGainByUid[u.uid] = 0;
  return {
    discoveredInRaid: ctx.run.activeRaid?.discoveredInRaid,
    gold, taken, left: split.left, refund: split.refund, turnsUsed, halfDone, lootGold, sold, dropped,
    keys: state.lootKeys ?? 0, expGainByUid, permits, fallen, nextSerial: serial, summary, surplus,
  };
}

/** 32 位字符串哈希：只用来把"兵+序号"变成稳定的 [0, 2^32) 整数 */
function hash32(s: string): number {
  let h = 2166136261;
  for (let i = 0; i < s.length; i += 1) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}
/**
 * 现在能不能撤（2026-11-29 定稿：**城市本身就是撤离点**）。
 *
 * 三个条件同时成立才开撤：
 *   ① 有自己人站在城里——城内就是"带走的区域"，和结算口径是同一个集合；
 *   ② 城里没有敌人——被围城时撤走等于白送一座城，那不叫撤离；
 *   ③ 过了最低回合（`MIN_EVAC_TURN`）——否则开局站在城里就能直接收工，
 *      前几关会被刷成白给。
 */
export const MIN_EVAC_TURN = 5;

export interface EvacReadiness {
  /** 现在能不能撤 */
  ok: boolean;
  /** 不能撤的一句话原因（能撤时是空串） */
  reason: string;
  /** 城里会被带走的兵数 */
  carried: number;
  /** 城外会被丢下的兵数 */
  lost: number;
}

/**
 * 现在按「撤离」会怎样（2026-11-30 改成按钮制）。
 *
 * 按钮必须能提前说清代价——"带走 3 个、丢下 2 个"比事后一句"你丢了两个兵"有用得多。
 * 三个门槛没变：在城里、城里没敌人、过了最低回合；无城的关卡退回"清场即可"。
 */
export function evacReadiness(state: GameState, seat: PlayerId): EvacReadiness {
  const inside = evacuationCityTest(state, seat);
  const mine = liveExtractableUnits(state, seat);
  const carried = mine.filter(e => inside?.(e.onBoard)).length;
  const lost = mine.length - carried;
  const out = (ok: boolean, reason: string): EvacReadiness => ({ ok, reason, carried, lost });

  if (state.turn < MIN_EVAC_TURN) return out(false, `第 ${MIN_EVAC_TURN} 回合起才能撤（现在第 ${state.turn}）`);
  if (!inside) {
    // 没有城的关卡（守城战）：退回"清场即可撤"
    return foesOf(state, seat) === 0 ? out(true, '') : out(false, '先把敌人清空才能撤');
  }
  if (carried === 0) return out(false, '城里没有兵，走回自己的城市才能撤');
  const foeInside = state.units.some(u => u.owner !== seat && u.hp > 0 && inside(u));
  if (foeInside) return out(false, '城里有敌人，先清掉才能撤');
  return out(true, '');
}
