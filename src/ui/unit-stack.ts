import { unitDisplayName, unitLayer, utype } from '../core/rules.ts';
import { isNaval } from '../core/naval.ts';
import type { GameState, Unit } from '../core/types.ts';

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
 * 同格循环点选（2026-12-16 从 main.ts 的 `pickUnitId` 里抽出来的纯逻辑）。
 *
 * 点同一格时按顺序翻：单位们（`unitIds`，已在栈顶的排前面）…**最后才是城市**（`cityId`，有的话）。
 * 这解决"城市 4 格全被建筑/驻军占满时，玩家连点同一格能不能点到城市"：
 * 因为 cityId 排在最后，循环 1..n 次就会轮到它。
 * `prev` 是上一次的 pick 结果（用来判断是不是"又点了同一格"）。
 */
export type PickCycle = { key: number; ids: string[]; index: number };

export function cyclePick(
  prev: PickCycle | null,
  key: number,
  unitIds: readonly string[],
  cityId: string | null,
  /** 这一格有没有**落在地上的物品**（2026-12-30 用户：物品掉在城里时点不到，循环点同一格要能翻到"地形"看到地上的物品）。 */
  hasDrops = false,
): { picked: string | 'city' | 'tile' | null; next: PickCycle | null } {
  // 顺序：单位们 → 城市（这座城 4 格全占时）→ 地形（这一格地上有物品时，排在最后）。
  // `tile:` 是"地形"标记：main 收到它就走选中格子那条路（面板会显示「地上的物品」）。
  const ids = [...unitIds];
  if (cityId) ids.push('city:' + cityId);
  if (hasDrops) ids.push('tile:' + key);
  if (ids.length === 0) return { picked: null, next: null };
  const sameList =
    prev !== null && prev.key === key && prev.ids.length === ids.length && ids.every((id, i) => id === prev.ids[i]);
  const index = sameList ? (prev!.index + 1) % ids.length : 0;
  const hit = ids[index]!;
  const picked = hit.startsWith('city:') ? ('city' as const) : hit.startsWith('tile:') ? ('tile' as const) : hit;
  return { picked, next: { key, ids, index } };
}
