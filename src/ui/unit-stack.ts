import { unitAbilityIdsOf, unitDisplayName, unitLayer, utype } from '../core/rules.ts';
import { abilityById } from '../core/ability-registry.ts';
import { isNaval } from '../core/naval.ts';
import type { GameState, Unit } from '../core/types.ts';

/**
 * 这个单位身上有没有「碾压」能力（`crush` 钩子，2027-01-02 用户定）。
 *
 * 只看此刻生效的能力（兵种天赋 + 后天 / 临时 / 物品授予，被屏蔽的先天能力不算）。
 * 三个入口（主战场 / 肉鸽战斗屏 / 借兵战斗屏）点棋盘时用它决定
 * 「可达格优先移动、Shift 才攻击」。
 */
export function hasCrushAbility(s: GameState, u: Unit | undefined): boolean {
  return !!u && unitAbilityIdsOf(s, u).some((id) => abilityById(id)?.hooks?.crush === true);
}

export function stackRank(s: GameState, u: Unit): number {
  if (utype(s, u.type).category === 'building') return 3;
  return { air: 0, ground: 1, underwater: 2 }[unitLayer(s, u)];
}

export function layerName(s: GameState, u: Unit): string {
  const def = utype(s, u.type);
  if (def.category === 'building') return '建筑';
  const layer = unitLayer(s, u);
  if (layer === 'ground') return isNaval(def) ? '水面' : '地面';
  return layer === 'air' ? '空中层' : '水下层';
}

/** 调用者只传当前视野中合法的目标。点取消保留原选中单位。 */
export function chooseStackTarget(s: GameState, options: Unit[], attack: (id: string) => void): void {
  const dialog = document.createElement('dialog');
  dialog.className = 'stack-targets';
  dialog.setAttribute('aria-label', '选择攻击目标');
  dialog.textContent = '选择攻击目标';
  const add = (label: string, id?: string) => {
    const button = document.createElement('button');
    button.textContent = label;
    if (id) button.dataset.targetId = id;
    button.onclick = () => {
      dialog.remove();
      if (id) attack(id);
    };
    dialog.append(button);
  };
  for (const u of options) {
    add([layerName(s, u), unitDisplayName(s, u), u.hp + ' 生命'].join(' · '), u.id);
  }
  add('取消');
  dialog.oncancel = () => dialog.remove();
  document.body.append(dialog);
  if (dialog.showModal) dialog.showModal();
  else dialog.open = true;
}

/**
 * 同格循环点选（2026-12-16 从 main.ts 的 `pickUnitId` 里抽出来的纯逻辑；2026-12-31 改成
 * 「任何一格都能一直翻下去」）。
 *
 * ── 2026-12-31 用户定的循环顺序（反复点同一个格子，按这个顺序翻）────────────
 *   空中层 → 陆军 → 建筑 → 城市 → 海军 → 水下 → 地形
 *
 *   · 某几类这一格上没有（比如没有海军、不是城市）就跳过；
 *   · **城市**：只要这一格属于一座城（城 4 格全占也行、只占了 1-2 格也行——只要这一格
 *     是这座城的格子）就参与循环。原来只在「城 4 格全被占（`cityOccupied`）」时才把城市
 *     放进循环，于是城里站了一个兵就永远点不到城；
 *   · **地形**：这一格地上有物品（`hasDrops`）时才有——翻到它就选中这一格（面板显示地形卡 +
 *     地上的物品，`tile:` 标记）；
 *   · 单位之间里同一类（比如两个陆军）按**栈顶优先**（渲染层谁画在上面谁先）。
 *   · 城市项插在「建筑」之后、「海军」之前（`CITY_PICK_RANK`）。
 *
 * `prev` 是上一次的 pick 结果（用来判断是不是"又点了同一格"）。
 */
export type PickCycle = { key: number; ids: string[]; index: number };

/**
 * 同格循环点选用的**层级序号**（升序 = 先翻到的）：`pickOrderRank(s, u)`。
 *
 * 和渲染用的 `stackRank` 不同：`stackRank` 是「谁画在上面」（建筑 → 水下 → 地面 → 空中，
 * 大的后画），这里是「点格子的翻层顺序」。两者各自服务不同目的，别混着改。
 *
 * 顺序 = 用户 2026-12-31 定的：空中层(0) → 陆军(1) → 建筑(2) → **城市(3)** → 海军(4)
 * → 水下(5) → 地形（永远最后）。城市和地形不是单位：城市项的 rank 见 `CITY_PICK_RANK`。
 */
export const CITY_PICK_RANK = 3;

export function pickOrderRank(s: GameState, u: Unit): number {
  const def = utype(s, u.type);
  if (def.category === 'building') return 2;
  const layer = unitLayer(s, u);
  if (layer === 'air') return 0;
  if (layer === 'underwater') return 5;
  /* ground 层：海军（水面/水下能力）排在陆军之后 */
  return isNaval(def) ? 4 : 1;
}

/** 这一格上同层单位的循环顺序：按 layerName 的层级排，同类里保持输入顺序（栈顶优先由调用方先排好） */
export function sortForPickCycle(s: GameState, list: readonly Unit[]): Unit[] {
  return [...list].sort((a, b) => pickOrderRank(s, a) - pickOrderRank(s, b));
}

export function cyclePick(
  prev: PickCycle | null,
  key: number,
  /** 这一格上的单位，**已按上层序排好**（`sortForPickCycle`：空中层 → 陆军 → 建筑 → 海军 → 水下） */
  unitIds: readonly string[],
  cityId: string | null,
  /** 这一格有没有**落在地上的物品**（2026-12-30 用户：物品掉在城里时点不到，循环点同一格要能翻到"地形"看到地上的物品）。 */
  hasDrops = false,
  /** 每个 id 的循环层序（和 `pickOrderRank` 同口径）；不给就按旧口径「单位们 → 城市 → 地形」拼 */
  unitRanks?: Readonly<Record<string, number>>,
): { picked: string | 'city' | 'tile' | null; next: PickCycle | null } {
  // 顺序（用户 2026-12-31 定的）：空中层 → 陆军 → 建筑 → **城市** → 海军 → 水下 → 地形。
  //   · 城市项插在「建筑」之后、「海军」之前（`CITY_PICK_RANK`）；
  //   · 地形永远排最后（`tile:` 标记：main 收到它就走选中格子那条路，面板显示地上的物品）；
  //   · 不给 `unitRanks`（旧的单测调用）时退回老排序：单位们原样 → 城市 → 地形。
  const withRank: Array<{ id: string; rank: number }> = unitIds.map((id, i) => ({
    id, rank: unitRanks ? (unitRanks[id] ?? 0) : i,
  }));
  if (cityId) withRank.push({ id: 'city:' + cityId, rank: unitRanks ? CITY_PICK_RANK : withRank.length });
  if (hasDrops) withRank.push({ id: 'tile:' + key, rank: Number.POSITIVE_INFINITY });
  if (withRank.length === 0) return { picked: null, next: null };
  /* 稳定排序：同 rank 保留输入顺序（同层里谁画在上面谁先翻） */
  withRank.sort((a, b) => a.rank - b.rank);
  const ids = withRank.map((x) => x.id);
  const sameList =
    prev !== null && prev.key === key && prev.ids.length === ids.length && ids.every((id, i) => id === prev.ids[i]);
  const index = sameList ? (prev!.index + 1) % ids.length : 0;
  const hit = ids[index]!;
  const picked = hit.startsWith('city:') ? ('city' as const) : hit.startsWith('tile:') ? ('tile' as const) : hit;
  return { picked, next: { key, ids, index } };
}

