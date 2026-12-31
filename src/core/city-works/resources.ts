/**
 * 「城郭与物料」——新资源表（2026-12-31 立）。
 *
 * 每个时代 2 个新资源：一个**主要资源**、一个**次要资源**（§四 草案，名字占位、边做边改）。
 * 资源 id 用 `cw-` 前缀，避免和核心（食物/建材）或别的扩展（灵石）撞。
 *
 * 读取方：`era-table.ts` 的配方算法按时代取主/次资源；`Expansion.resources` 注册它们。
 */

import type { ResourceDef } from '../resources.ts';

/** 每个时代的两个新资源：主 + 次 */
export interface EraResources {
  /** 主要资源（本代 + 往前累加的那一份） */
  primary: ResourceDef;
  /** 次要资源（只看当代） */
  secondary: ResourceDef;
}

const def = (id: string, name: string, short: string, color: string, summary: string): ResourceDef => ({
  id,
  name,
  short,
  color,
  summary,
});

/* ── 8 个时代（名字占位，用户说「先用着这个占位，属于细节可以边做边改」） ── */

export const COPPER = def('cw-copper', '铜', '铜', '#b87333', '青铜时代的主要资源：铜矿炼出的铜，是所有铜器的底料。');
export const PELT = def('cw-pelt', '兽皮', '皮', '#a0714f', '青铜时代的次要资源：猎物与牲畜身上的皮。');

export const IRON = def('cw-iron', '铁', '铁', '#6b7280', '铁器时代的主要资源：铁矿石炼出的铁。');
export const COAL = def('cw-coal', '煤', '煤', '#3f3f46', '铁器时代的次要资源：炼铁烧的煤。');

export const NITER = def('cw-niter', '硝石', '硝', '#d6cf6a', '火器时代的主要资源：火药的主料。');
export const LEAD = def('cw-lead', '铅', '铅', '#8a8f98', '火器时代的次要资源：弹丸与枪管的料。');

export const STEEL = def('cw-steel', '钢', '钢', '#9aa4b0', '蒸汽时代的主要资源：铁进一步炼成的钢。');
export const RUBBER = def('cw-rubber', '橡胶', '胶', '#3b4a3a', '蒸汽时代的次要资源：密封与轮胎用的橡胶。');

export const OIL = def('cw-oil', '石油', '油', '#14181c', '机械化时代的主要资源：内燃机的燃料。');
export const ALUMINUM = def('cw-aluminum', '铝', '铝', '#c6cdd4', '机械化时代的次要资源：飞机与轻结构用的铝。');

export const SILICON = def('cw-silicon', '硅', '硅', '#7c8a99', '信息化时代的主要资源：芯片的底料。');
export const RARE_EARTH = def('cw-rare-earth', '稀土', '稀', '#8c6f3f', '信息化时代的次要资源：磁材与荧光粉用的稀土。');

export const TITANIUM = def('cw-titanium', '钛', '钛', '#a8b3bd', '装甲时代的主要资源：钛合金的底料（与太空时代联动）。');
export const HELIUM = def('cw-helium', '氦', '氦', '#c2e6f0', '装甲时代的次要资源：低温与升力用的氦。');

export const NUCLEAR_FUEL = def('cw-nuclear-fuel', '核燃料', '核', '#7bd389', '聚变时代的主要资源：聚变堆吃的燃料。');
export const LITHIUM = def('cw-lithium', '锂', '锂', '#9fd7e8', '聚变时代的次要资源：电池与储能用的锂。');

/** 时代 1..8 的两个资源（下标 0 = 时代 1） */
export const ERA_RESOURCES: readonly EraResources[] = [
  { primary: COPPER, secondary: PELT },
  { primary: IRON, secondary: COAL },
  { primary: NITER, secondary: LEAD },
  { primary: STEEL, secondary: RUBBER },
  { primary: OIL, secondary: ALUMINUM },
  { primary: SILICON, secondary: RARE_EARTH },
  { primary: TITANIUM, secondary: HELIUM },
  { primary: NUCLEAR_FUEL, secondary: LITHIUM },
];

/** 全部新资源（注册用） */
export const ALL_ERA_RESOURCES: readonly ResourceDef[] = ERA_RESOURCES.flatMap((e) => [e.primary, e.secondary]);

/** 某个时代（1..8，越界取边缘）的主资源 / 次资源 */
export function eraResourceOf(era: number): EraResources {
  const i = Math.max(0, Math.min(ERA_RESOURCES.length - 1, Math.round(era) - 1));
  return ERA_RESOURCES[i]!;
}
