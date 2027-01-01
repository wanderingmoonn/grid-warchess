/**
 * 被收纳单位（货舱 / 太空舱口与货箱 / 在途火箭 / 航母甲板 / 烂柯棋局）的统一遍历与查询层。
 *
 * ── 为什么需要唯一出处 ──────────────────────────────────────────────────
 *
 * 单位进入运输机、运输船、火箭发射井、空间站货箱、在途航道或「烂柯棋局」时，
 * 会暂时从 `state.units` 摘除。如果规则层与各扩展只遍历 `state.units`，就会出现
 * 一整类「装进运输机就能逃避规则」的漏洞：
 *   1. 英雄/税官/无人机/召唤物/牢大进入运输机后，上限与唯一性判定失效（可无限复造）；
 *   2. 装甲素体进货舱后不再计入供电需求，绕过电网上限；
 *   3. 修真单位、尸骸仙帝、读碑者、化身与临时召唤物进货舱后停止增长年龄/寿元/倒计时；
 *   4. 中毒、灼烧、护盾、增益、技能冷却在货舱里永久冻结；
 *   5. 护送/保护目标（keepTarget）或击杀目标（killTarget）上运输机立刻误判胜负；
 *   6. 远征搜掠撤离时，运输机里的老兵被漏算并误判为阵亡；
 *   7. 放入货箱/火箭/棋局被 `recordDeaths` 误记进阵亡名单，可被招魂复制。
 *
 * 本模块只依赖 `types.ts`，绝不反向 import 规则或扩展，避免任何循环依赖。
 *
 * ── 两档口径 ────────────────────────────────────────────────────────────
 *
 *   · `includeTimeGap: false`（默认）：只包含时间正常流逝的收纳容器
 *     （`cargo` / `dock` / `transit`），用于年龄、寿元、中毒、衰减、冷却等回合结算；
 *   · `includeTimeGap: true`：额外包含「烂柯棋局」（时间静止但单位仍归玩家所有），
 *     用于唯一性、数量上限、供电核算、胜负保护、阵亡名单对照等归属查询。
 */

import type { GameState, PlayerId, Unit } from './types.ts';
import type { StowedPlane } from './naval-carrier.ts';

export type StowedSource = 'cargo' | 'dock' | 'transit' | 'timeGap';

export interface StowedEntry {
  /** 被收纳的单位对象（可直接原地修改 age / hp / status / custom 等） */
  unit: Unit;
  /** 所在收纳容器种类 */
  source: StowedSource;
  /** 宿主载具（cargo / dock 时有值；transit / timeGap 时为 undefined） */
  carrier?: Unit;
  /** 将此单位从所属容器中摘除（用于寿元耗尽、中毒/灼烧致死、分身到期等） */
  remove: () => void;
}

export interface StowedAirwingRecord {
  carrier: Unit;
  owner: PlayerId;
  plane: StowedPlane;
}

interface DockCargoLike {
  unit?: Unit;
}

function isUnitLike(v: unknown): v is Unit {
  return Boolean(v && typeof v === 'object' && typeof (v as Unit).id === 'string' && typeof (v as Unit).type === 'string');
}

function baseTypeOf(type: string): string {
  const cut = type.indexOf('#');
  const bare = cut >= 0 ? type.slice(0, cut) : type;
  return bare.replace(/~[LR]\d+$/g, '');
}

/**
 * 遍历战局里所有「被收纳在容器内」的单位。
 *
 * 默认 `includeTimeGap = false`（仅返回时间照常流逝的 `cargo` / `dock` / `transit`）；
 * 归属/唯一性/上限/胜负检查请显式传 `{ includeTimeGap: true }`。
 */
export function stowedEntries(
  s: GameState,
  opts?: { includeTimeGap?: boolean },
): StowedEntry[] {
  const out: StowedEntry[] = [];
  const seen = new Set<Unit>();

  const walkNestedCargo = (
    host: Unit,
    source: StowedSource,
    topCarrier: Unit | undefined,
  ): void => {
    if (Array.isArray(host.cargo) && host.cargo.length > 0) {
      for (const pax of [...host.cargo]) {
        if (!isUnitLike(pax) || seen.has(pax)) continue;
        seen.add(pax);
        out.push({
          unit: pax,
          source,
          carrier: topCarrier ?? host,
          remove: () => {
            if (!Array.isArray(host.cargo)) return;
            host.cargo = host.cargo.filter((x) => x !== pax);
          },
        });
        walkNestedCargo(pax, source, topCarrier ?? host);
      }
    }

    const rawDock = host.custom?.cargo;
    if (Array.isArray(rawDock) && rawDock.length > 0) {
      const dockList = rawDock as DockCargoLike[];
      for (const item of [...dockList]) {
        const inner = item?.unit;
        if (!isUnitLike(inner)) continue;
        const isPack = inner.type === 'cargo-pod' || (Array.isArray(inner.cargo) && inner.cargo.length > 0);
        if (isPack) {
          for (const pax of [...(inner.cargo ?? [])]) {
            if (!isUnitLike(pax) || seen.has(pax)) continue;
            seen.add(pax);
            out.push({
              unit: pax,
              source: source === 'timeGap' ? 'timeGap' : 'dock',
              carrier: topCarrier ?? host,
              remove: () => {
                if (!Array.isArray(inner.cargo)) return;
                inner.cargo = inner.cargo.filter((x) => x !== pax);
                if (inner.cargo.length === 0) {
                  const cur = host.custom?.cargo;
                  if (Array.isArray(cur)) {
                    const nextDock = (cur as DockCargoLike[]).filter((entry) => entry !== item);
                    host.custom = { ...(host.custom ?? {}), cargo: nextDock };
                    if (nextDock.length === 0 && host.type === 'cargo-pod') {
                      s.units = s.units.filter((x) => x !== host);
                    }
                  }
                }
              },
            });
            walkNestedCargo(pax, source === 'timeGap' ? 'timeGap' : 'dock', topCarrier ?? host);
          }
        } else if (!seen.has(inner)) {
          seen.add(inner);
          out.push({
            unit: inner,
            source: source === 'timeGap' ? 'timeGap' : 'dock',
            carrier: topCarrier ?? host,
            remove: () => {
              const cur = host.custom?.cargo;
              if (!Array.isArray(cur)) return;
              const nextDock = (cur as DockCargoLike[]).filter((entry) => entry !== item);
              host.custom = { ...(host.custom ?? {}), cargo: nextDock };
              if (nextDock.length === 0 && host.type === 'cargo-pod') {
                s.units = s.units.filter((x) => x !== host);
              }
            },
          });
          walkNestedCargo(inner, source === 'timeGap' ? 'timeGap' : 'dock', topCarrier ?? host);
        }
      }
    }
  };

  for (const u of [...(s.units ?? [])]) {
    walkNestedCargo(u, 'cargo', u);
  }

  for (const t of [...(s.transit ?? [])]) {
    if (!Array.isArray(t.cargo)) continue;
    for (const pax of [...t.cargo]) {
      if (!isUnitLike(pax) || seen.has(pax)) continue;
      seen.add(pax);
      out.push({
        unit: pax,
        source: 'transit',
        remove: () => {
          t.cargo = t.cargo.filter((x) => x !== pax);
          if (t.cargo.length === 0 && s.transit) {
            s.transit = s.transit.filter((x) => x !== t);
          }
        },
      });
      walkNestedCargo(pax, 'transit', undefined);
    }
  }

  if (opts?.includeTimeGap) {
    for (const rec of [...(s.timeGap ?? [])]) {
      const u = rec?.unit;
      if (!isUnitLike(u) || seen.has(u)) continue;
      seen.add(u);
      out.push({
        unit: u,
        source: 'timeGap',
        remove: () => {
          if (!s.timeGap) return;
          s.timeGap = s.timeGap.filter((x) => x !== rec);
        },
      });
      walkNestedCargo(u, 'timeGap', undefined);
    }
  }

  return out;
}

/** 递归读取单个载具（货舱 + 空间站货箱/舱口）里装的全部单位。 */
export function stowedUnitsOfCarrier(carrier: Unit): Unit[] {
  const out: Unit[] = [];
  const seen = new Set<Unit>();
  const walk = (host: Unit): void => {
    if (Array.isArray(host.cargo)) {
      for (const pax of host.cargo) {
        if (!isUnitLike(pax) || seen.has(pax)) continue;
        seen.add(pax);
        out.push(pax);
        walk(pax);
      }
    }
    const rawDock = host.custom?.cargo;
    if (Array.isArray(rawDock)) {
      for (const item of rawDock as DockCargoLike[]) {
        const inner = item?.unit;
        if (!isUnitLike(inner)) continue;
        const isPack = inner.type === 'cargo-pod' || (Array.isArray(inner.cargo) && inner.cargo.length > 0);
        if (isPack) {
          for (const pax of inner.cargo ?? []) {
            if (!isUnitLike(pax) || seen.has(pax)) continue;
            seen.add(pax);
            out.push(pax);
            walk(pax);
          }
        } else if (!seen.has(inner)) {
          seen.add(inner);
          out.push(inner);
          walk(inner);
        }
      }
    }
  };
  walk(carrier);
  return out;
}

/** 航母甲板（`custom.airwing`）里当前停放的全部舰载机记录。 */
export function stowedAirwingRecords(s: GameState): StowedAirwingRecord[] {
  const out: StowedAirwingRecord[] = [];
  for (const u of s.units ?? []) {
    if (u.hp <= 0) continue;
    const raw = u.custom?.airwing;
    if (!Array.isArray(raw)) continue;
    for (const p of raw) {
      if (p && typeof p === 'object' && typeof (p as { type?: unknown }).type === 'string') {
        const plane = p as StowedPlane;
        if (plane.hp > 0) out.push({ carrier: u, owner: u.owner, plane });
      }
    }
  }
  return out;
}

/**
 * 场上 + 所有收纳容器里当前存活的全部单位。
 * 默认 `includeTimeGap = true`（用于唯一性、数量上限、供电与胜负判定）。
 */
export function allLiveUnits(
  s: GameState,
  opts?: { includeTimeGap?: boolean },
): Unit[] {
  const includeTimeGap = opts?.includeTimeGap ?? true;
  const out: Unit[] = [];
  for (const u of s.units ?? []) {
    if (u.hp > 0) out.push(u);
  }
  for (const entry of stowedEntries(s, { includeTimeGap })) {
    if (entry.unit.hp > 0) out.push(entry.unit);
  }
  return out;
}

/** 某方当前存活的全部单位（含货舱、货箱、在途火箭、烂柯棋局）。 */
export function allOwnedUnits(
  s: GameState,
  owner: PlayerId,
  opts?: { includeTimeGap?: boolean },
): Unit[] {
  return allLiveUnits(s, opts).filter((u) => u.owner === owner);
}

/** 判断某方是否拥有满足条件的存活单位（同时覆盖甲板停放的舰载机）。 */
export function hasOwnedUnitMatching(
  s: GameState,
  owner: PlayerId,
  pred: (type: string, unit?: Unit, plane?: StowedPlane) => boolean,
  opts?: { includeTimeGap?: boolean; includeAirwing?: boolean },
): boolean {
  for (const u of allOwnedUnits(s, owner, opts)) {
    if (pred(u.type, u)) return true;
  }
  if (opts?.includeAirwing !== false) {
    for (const rec of stowedAirwingRecords(s)) {
      if (rec.owner === owner && pred(rec.plane.type, undefined, rec.plane)) return true;
    }
  }
  return false;
}

/** 同步载具坐标与所在棋盘到其收纳的全部单位，避免移动后货舱内坐标陈旧。 */
export function syncCarrierCargoCoords(carrier: Unit): void {
  for (const pax of stowedUnitsOfCarrier(carrier)) {
    pax.x = carrier.x;
    pax.y = carrier.y;
    if (carrier.board !== undefined) pax.board = carrier.board;
    else delete pax.board;
  }
}

/** 记入一笔被收纳单位的战损（与规则层 `killUnit` 同口径）。 */
export function recordStowedLoss(s: GameState, unit: Pick<Unit, 'owner' | 'type'>): void {
  if (s.unitTypes[unit.type]?.category === 'building') return;
  const losses = (s.lossTally ??= {});
  losses[unit.owner] = (losses[unit.owner] ?? 0) + 1;
  const byType = (s.lossByType ??= {});
  const side = (byType[unit.owner] ??= {});
  const base = baseTypeOf(unit.type);
  side[base] = (side[base] ?? 0) + 1;
}
