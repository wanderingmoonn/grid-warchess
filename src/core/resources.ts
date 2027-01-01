/**
 * 资源表与结算工具。
 *
 * 原版只流通金币，但规则层从第一天起就该认"资源不止一种"这件事：
 * 养兵吃粮、盖楼用材，这两条比金币更硬。之所以现在才补：
 * 金币在代码里是 `player.gold` 一个数字，散落在两百多处读写里，
 * 直接改成"资源表"会把每一处都变成 `?.` 容错；而先留出接口、
 * 让扩展去用，代价只有这个文件和几行 helper。
 *
 * 三条约定：
 *   1. gold 永远是"主资源"，读写仍然走 `player.gold`（快、直观、旧存档能读）。
 *   2. 其它资源一律走 `player.res[id]`，默认 0，不用初始化。
 *   3. 规则层不认识"粮食""建材"这些名字，只认 id；名字和颜色在这个表里，
 *      所以扩展加一种新资源只需要在这里注册一行。
 */

import { PLAYER_ORDER } from './types.ts';
import type { PlayerId, ResourceId } from './types.ts';

/** 主资源的 id。写死成常量，避免各处手打字符串。 */
export const GOLD: ResourceId = 'gold';

export interface ResourceDef {
  id: ResourceId;
  /** 中文全名（"粮食"） */
  name: string;
  /** 一个字的简称，印在 HUD 徽章和按钮上（"粮"） */
  short: string;
  /** HUD 徽章的主色 */
  color: string;
  summary: string;
  /**
   * 联动开关（2027-01-01，E1）：**要开着这个扩展包，本资源才注册进这一局**。
   *
   * 照 `UnitTypeDef.requiresPack` 的做法（兵种级前置）。没写这个字段的资源照旧：
   * 只要「拥有它的扩展」开着就注册。
   */
  requiresPack?: string;
  /**
   * 联动开关（2027-01-01 15:06，太空时代）：**这组包里有任意一个开着，本资源就注册**。
   * 例：石英砂 / 粗稀土——信息化或太空时代任一开着就算「这局有它」。
   * 与 `requiresPack` 同时写时，两个条件都要满足。
   */
  requiresAny?: string[];
}

/** 一个资源在「这些包开着」的局里要不要注册（setup / rules / 战后开规则三处共用）。 */
export function resourceLiveUnder(
  r: Pick<ResourceDef, 'requiresPack' | 'requiresAny'>,
  live: { has(id: string): boolean },
): boolean {
  if (r.requiresPack && !live.has(r.requiresPack)) return false;
  if (r.requiresAny && r.requiresAny.length > 0 && !r.requiresAny.some((id) => live.has(id))) return false;
  return true;
}

export const RESOURCES: ResourceDef[] = [
  {
    id: GOLD,
    name: '金币',
    short: '金',
    color: '#b8862b',
    summary: '通用通货：升级城市、造兵、修建筑都要它。原版唯一流通的资源。',
  },
  {
    id: 'food',
    name: '粮食',
    short: '粮',
    color: '#5f8f3e',
    summary: '生物单位的粮食：活人要吃饭，马也要。机械和建筑不吃它，改吃建材。',
  },
  {
    id: 'material',
    name: '建材',
    short: '材',
    color: '#6b7280',
    summary: '建材：盖房子、造投石机和船用的东西。木头、石头最后都算到这里。',
  },
];

/** 注册一种新资源。同 id 重复注册直接跳过——多局、HMR、多次 import 都安全。 */
export function registerResource(def: ResourceDef): void {
  if (RESOURCES.some((r) => r.id === def.id)) return;
  RESOURCES.push(def);
}

/**
 * 扩展资源的**名字兜底表**。
 *
 * `RESOURCES` 是"本局流通的资源"：只有在 `createMatch` 里按本局启用的扩展
 * 才会 push 进来。可很多显示路径根本没有一局游戏——规则书生成脚本、开局设置、
 * 兵种编辑器，以及**联机加入 / 读档**（这两种只恢复 state，不走 createMatch）。
 * 那些地方 `resourceShort('spirit-stone')` 查不到定义，只能把原始 id 印给玩家。
 *
 * 所以名字单独存一份全量表，模块加载时由 expansions.ts 填好；查询时
 * `RESOURCES` 优先、兜底补位。不直接塞进 `RESOURCES` 是有意的：那张表的
 * 长度和顺序被 RL 特征向量当槽位用（`RESOURCE_SLOTS`），不能被没启用的资源撑大。
 */
const RESOURCE_NAME_FALLBACK = new Map<string, ResourceDef>();

/** 登记扩展资源的名字（只管显示，不影响本局流通表）。同 id 重复登记无害。 */
export function registerResourceName(def: ResourceDef): void {
  if (!RESOURCE_NAME_FALLBACK.has(def.id)) RESOURCE_NAME_FALLBACK.set(def.id, def);
}

export function resourceById(id: ResourceId): ResourceDef | undefined {
  return RESOURCES.find((r) => r.id === id) ?? RESOURCE_NAME_FALLBACK.get(id);
}

/** 资源名（给日志和提示用）；未注册的 id 原样返回，方便扩展自己带名字 */
export function resourceName(id: ResourceId): string {
  return resourceById(id)?.name ?? id;
}

/** 一个字的简称 */
export function resourceShort(id: ResourceId): string {
  return resourceById(id)?.short ?? id;
}

export interface PlayerResources {
  gold: number;
  res?: Partial<Record<ResourceId, number>>;
}

/** 读某方某种资源的余额 */
export function resOf(p: PlayerResources, id: ResourceId): number {
  if (id === GOLD) return p.gold;
  return p.res?.[id] ?? 0;
}

/** 加/减资源。减少不会变成负数——调用方应该先用 canPay 问一句。 */
export function addRes(p: PlayerResources, id: ResourceId, n: number): void {
  if (!n) return;
  if (id === GOLD) {
    p.gold = Math.max(0, p.gold + n);
    return;
  }
  const res = (p.res ??= {});
  res[id] = Math.max(0, (res[id] ?? 0) + n);
}

/** 一份价格表（id → 数量），金币也在里面 */
export type ResourceCost = Partial<Record<ResourceId, number>>;

/** 付得起吗 */
export function canPay(p: PlayerResources, cost: ResourceCost): boolean {
  for (const [id, n] of Object.entries(cost)) {
    if ((n ?? 0) > 0 && resOf(p, id) < (n as number)) return false;
  }
  return true;
}

/** 扣钱。只扣得起的部分不会被扣成负数——外部一定要先 canPay */
export function payRes(p: PlayerResources, cost: ResourceCost): void {
  for (const [id, n] of Object.entries(cost)) {
    if ((n ?? 0) > 0) addRes(p, id, -(n as number));
  }
}

/** 还差多少（给"资源不足"的提示用）；都够就返回空表 */
export function missingRes(p: PlayerResources, cost: ResourceCost): ResourceCost {
  const out: ResourceCost = {};
  for (const [id, n] of Object.entries(cost)) {
    const need = n ?? 0;
    if (need <= 0) continue;
    const have = resOf(p, id);
    if (have < need) out[id] = need - have;
  }
  return out;
}

/** 把一份价格印成人话："60 金 40 粮"，只用写非零项 */
export function costLabel(cost: ResourceCost): string {
  const parts: string[] = [];
  for (const [id, n] of Object.entries(cost)) {
    if (!n || n <= 0) continue;
    parts.push(`${n} ${resourceShort(id)}`);
  }
  return parts.length > 0 ? parts.join(' ') : '免费';
}

/** 资源不足的中文提示："粮食缺 12" */
export function missingLabel(p: PlayerResources, cost: ResourceCost): string {
  const miss = missingRes(p, cost);
  const parts = Object.entries(miss).map(([id, n]) => `${resourceName(id)}缺 ${n}`);
  return parts.length > 0 ? parts.join('，') : '';
}

/** 初始资源：只给金币，其它资源从 0 开始 */
export function startingResources(gold: number): PlayerResources {
  return { gold };
}

/** `{ food: 3 }` → 只保留正数的干净表（避免到处出现 0 值） */
export function cleanCost(cost: ResourceCost): ResourceCost {
  const out: ResourceCost = {};
  for (const [id, n] of Object.entries(cost)) {
    if (n && n > 0) out[id] = n;
  }
  return out;
}

/** 两方资源表都补齐（读档时用）：缺 res 字段的旧存档等价于"只有金币" */
export function normalizePlayerResources(p: { gold: number; res?: Partial<Record<ResourceId, number>> }): void {
  if (p.res) return;
  p.res = {};
}

/** 便于测试与调试：把玩家的资源打成一行（有几个席位打几段） */
export function resourceSnapshot(players: Record<PlayerId, PlayerResources>): string {
  // 2026-12-18 第 3.2 步：席位 id 开放后不再只认 PLAYER_ORDER 六座——
  // 收容物自己的席位（`@statue` 等）、第 7 家也要能打出来（先老顺序，再其余席位）
  const ids = [
    ...PLAYER_ORDER.filter((p) => players[p]),
    ...Object.keys(players).filter((p) => !PLAYER_ORDER.includes(p)),
  ];
  return ids
    .map((p) => {
      const extra = Object.entries(players[p].res ?? {})
        .filter(([, n]) => (n ?? 0) > 0)
        .map(([id, n]) => `${resourceShort(id)} ${n}`);
      return `${p}: 金 ${players[p].gold}${extra.length ? ' ' + extra.join(' ') : ''}`;
    })
    .join(' | ');
}

/** 
 * 收入战报的格式化。
 * 和 costLabel 的区别：价格要极简（金），收入要明确（金币），
 * 并且多个资源之间用顿号隔开更符合中文语境。
 */
export function incomeLabel(income: ResourceCost): string {
  const parts: string[] = [];
  for (const [id, n] of Object.entries(income)) {
    if (!n || n <= 0) continue;
    // 战报里用全名（金币、粮食、灵石）
    parts.push(`${n} ${resourceName(id)}`);
  }
  return parts.length > 0 ? parts.join('、') : '没有收入';
}