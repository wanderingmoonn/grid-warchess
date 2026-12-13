/**
 * 兵额与撤离结算。
 *
 * 兵额 = 城市容量（格子数）：2×2 = 4，3×3 = 9（加固两次升一级）。
 * 撤离时只有**站进城内**的单位能带走；带不走的按身价折半（阵亡抚恤），
 * 这是给玩家的止损出口——不给的话，"练三关一失误全没"会让人不想再开一局。
 */

import { UNIT_TYPES, isPseudoUnit } from '../config.ts';
import { rankFromExp } from './exp.ts';
import { ESCORT_SEAL } from './contracts.ts';
import { itemById, isPermitItem, padGear } from './items.ts';
import type { RosterUnit } from './run-state.ts';
import { healCost, itemPrice } from './items.ts';

/** 城市容量 = 边长² */
export function cityCapacity(citySize: number): number {
  const n = Math.floor(citySize);
  if (!Number.isFinite(n) || n < 1) return 0;
  return n * n;
}

/** 加固几次升一级（2 次：4 → 9） */
export const WALL_STEPS = 2;

export function citySizeFor(wallProgress: number, baseSize = 2): number {
  const steps = Math.floor(Math.max(0, wallProgress) / WALL_STEPS);
  return baseSize + steps;
}

export interface SettleRoster {
  /** 带进下一关的（不超过兵额） */
  taken: RosterUnit[];
  /** 留在城外的（已损失） */
  left: RosterUnit[];
  /** 抚恤金（身价的一半，向下取整） */
  refund: number;
}

/**
 * 撤离结算。
 *
 * - 城内的人先按**身价从高到低**抢位置：兵额满了的时候，玩家最想要的是保住贵的兵，
 *   引擎替他把顺序排好，不用在倒计时里一个个选；
 * - 城内人数超过兵额时，多出来的**回到 left**（没位置就是没位置）；
 * - 城外的人全部进 left，按身价折半。
 *
 * @param valueOf 身价（金币）。默认按 60 估，调用方传真实造价更准。
 */
export function settleRoster(
  inside: readonly RosterUnit[],
  outside: readonly RosterUnit[],
  capacity: number,
  valueOf: (u: RosterUnit) => number = () => 60,
): SettleRoster {
  const cap = Math.max(0, Math.floor(capacity));
  const ranked = [...inside].sort((a, b) => valueOf(b) - valueOf(a) || a.type.localeCompare(b.type));

  const taken = ranked.slice(0, cap);
  const overflow = ranked.slice(cap);
  const lost = [...overflow, ...outside];
  const refund = lost.reduce((sum, u) => sum + Math.floor(Math.max(0, valueOf(u)) / 2), 0);
  return { taken, left: lost, refund };
}

/** 城内格子的判定：城市占 size×size，从左上角算起 */
export function isInsideCity(x: number, y: number, city: { x: number; y: number }, size: number): boolean {
  return x >= city.x && x < city.x + size && y >= city.y && y < city.y + size;
}

export interface HealResult {
  /** 实际花掉的钱 */
  paid: number;
  /** 治好了几个 */
  healed: number;
  /** 钱不够、还带着伤的（原样保留 hp） */
  spared: number;
  roster: RosterUnit[];
}

/**
 * 撤离后的治疗（2026-11-29）。
 *
 * 口径：**按兵种单价百分比**——缺多少血补多少，最多 25% 单价（见 `items.ts` 的 `healCost`）。
 * 钱不够时**先治贵的**（贵的兵残血更亏），治不起的原样留在花名册里，下一趟还能带出去。
 * 不允许把金币扣成负数：宁可让兵带伤，也不能出现负资产。
 */
export function healRoster(
  units: readonly RosterUnit[],
  gold: number,
  costOf: (u: RosterUnit) => number,
  maxHpOf: (u: RosterUnit) => number,
): HealResult {
  let left = Math.max(0, Math.floor(gold));
  let paid = 0;
  let healed = 0;
  let spared = 0;
  const order = units
    .map((u, i) => ({ u, i, cost: costOf(u) }))
    .sort((a, b) => b.cost - a.cost || a.i - b.i);
  const out = [...units];
  for (const { u, i } of order) {
    const maxHp = Math.max(1, maxHpOf(u));
    if (u.hp >= maxHp) continue;
    const bill = healCost(costOf(u), u.hp, maxHp);
    if (bill <= left) {
      left -= bill;
      paid += bill;
      healed += 1;
      out[i] = { ...u, hp: maxHp };
    } else {
      spared += 1;
    }
  }
  return { paid, healed, spared, roster: out };
}

/**
 * 整备：把某个兵身上第 `slot` 格的装备卖掉（2026-11-30）。
 *
 * 为什么先做"卖"而不是"换"：现在没有共享仓库，物品只能在"兵身上"和"钱"之间流转。
 * 能卖，3 格才第一次变成玩家能动的东西；"换给谁"要等仓库落地，否则卸下来没处放。
 *
 * 返回卖掉的物品 id 与进账；位置不合法（没这个人 / 这格是空的）返回 null。
 */
export function sellGearAt(
  run: { roster: RosterUnit[]; gold: number },
  idx: number,
  slot: number,
): { item: string; gold: number } | null {
  const unit = run.roster[idx];
  if (!unit) return null;
  const gear = unit.gear ?? [];
  const id = gear[slot];
  if (!id) return null;
  const price = itemPrice(id);
  // 就地改：run 是这一局的活对象，调用方负责存档
  gear[slot] = null;
  unit.gear = gear;
  run.gold += price;
  return { item: id, gold: price };
}

export function natural(n: unknown): number {
  return typeof n === 'number' && n >= 0 && Number.isSafeInteger(Math.floor(n)) ? Math.floor(n) : 0;
}

export function validUnitType(type: unknown): type is string {
  return typeof type === 'string' && Object.hasOwn(UNIT_TYPES, type) && !isPseudoUnit(type);
}

export function ensureRosterIdentity(units: readonly RosterUnit[], start = 1, reserved: readonly RosterUnit[] = []) {
  const used = new Set(reserved.map(u => u.uid));
  const numbers = new Set(reserved.map(u => serialNumber(u.serial)));
  function serialNumber(serial?: string | number) {
    const n = typeof serial === 'number' ? serial : Number(/^R-(\d+)$/.exec(serial ?? '')?.[1]);
    return Number.isSafeInteger(n) && n > 0 && n < 1e12 ? n : 0;
  }
  let nextSerial = natural(start) > 0 && start < 1e12 ? natural(start) : 1;
  for (const u of [...reserved, ...units]) {
    const suffix = /^u_(\d{1,12})$/.exec(u?.uid ?? '');
    nextSerial = Math.max(nextSerial, serialNumber(u?.serial) + 1, Number(suffix?.[1] ?? 0) + 1);
  }
  const roster = units.filter(u => typeof u?.type === 'string' && validUnitType(u.type.split('~L')[0]) &&
    /^[\w:-]+(?:~L\d+)?$/.test(u.type) && natural(u.hp) > 0).map(u => {
    let n = serialNumber(u.serial);
    const keep = n && !numbers.has(n);
    if (!keep) n = nextSerial++;
    numbers.add(n);
    const digits = String(n).padStart(4, '0');
    let uid = typeof u.uid === 'string' && /^[a-zA-Z0-9_-]{1,64}$/.test(u.uid) && !used.has(u.uid)
      && !Object.hasOwn(Object.prototype, u.uid) ? u.uid : 'u_' + digits;
    while (used.has(uid)) uid = 'u_' + String(nextSerial++).padStart(4, '0');
    used.add(uid);
    const exp = natural(u.exp);
    const r = u.record;
    const gear = padGear(Array.isArray(u.gear) ? u.gear : []).map(id =>
      typeof id === 'string' && (itemById(id) || isPermitItem(id) || id === ESCORT_SEAL) ? id : null);
    return {
      type: u.type, hp: Math.min(10000, natural(u.hp)), cardLv: natural(u.cardLv),
      uid, serial: keep ? u.serial! : 'R-' + digits, exp, rank: rankFromExp(exp), gear,
      record: {
        sorties: natural(r?.sorties), extracts: natural(r?.extracts), kills: natural(r?.kills),
        loot: natural(r?.loot), lastLayer: natural(r?.lastLayer), wounds: natural(r?.wounds),
      },
    };
  });
  return { roster, nextSerial };
}
