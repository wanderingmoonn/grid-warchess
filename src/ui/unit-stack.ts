import { unitLayer, utype } from '../core/rules.ts';
import type { GameState, Unit } from '../core/types.ts';

export function stackRank(s: GameState, u: Unit): number {
  if (utype(s, u.type).category === 'building') return 3;
  return { air: 0, ground: 1, underwater: 2 }[unitLayer(s, u)];
}

export function layerName(s: GameState, u: Unit): string {
  const def = utype(s, u.type);
  if (def.category === 'building') return '建筑';
  const layer = unitLayer(s, u);
  if (layer === 'ground') return def.domain === 'water' ? '水面' : '地面';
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
    add([layerName(s, u), utype(s, u.type).name, u.hp + ' 生命'].join(' · '), u.id);
  }
  add('取消');
  dialog.oncancel = () => dialog.remove();
  document.body.append(dialog);
  if (dialog.showModal) dialog.showModal();
  else dialog.open = true;
}
