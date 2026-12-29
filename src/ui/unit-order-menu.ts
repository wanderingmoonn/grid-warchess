import { gridLabel } from '../core/grid-label.ts';
import type { GameState, Unit } from '../core/types.ts';
import { uiIcon } from './icons.ts';
import { formatShortcut, getKeybinding } from './keybindings.ts';
import { esc } from './level-html.ts';
import { groups, type OrderSnapshot, type UnitGroup } from './unit-orders.ts';

const items = [
  ['all', 'ready', '尚可移动、攻击或重建，跳过留守部队'],
  ['targets', 'swords', '能立即攻击视野内的敌军或城池'],
  ['relief', 'flag', '可重建、入城驻防或打击威胁城池的敌军'],
  ['held', 'eye', '已安排本轮留守，仍可手动操作'],
] as const;

export function unitOrderMenu(s: GameState, orders: OrderSnapshot, filter: UnitGroup, picked?: Unit): string {
  const rows = items.map(([group, icon, hint]) => {
    const list = orders.list(group);
    const first = list[0];
    const detail = group === 'relief' && first
      ? `${s.unitTypes[first.type]?.name} ${gridLabel(first.x, first.y)} · ${orders.detail(first)}`
      : hint;
    return `<button type="button" class="idle-option" data-act="idle-choose" data-group="${group}"
        aria-pressed="${filter === group}" ${first ? '' : 'disabled'}>
      ${uiIcon(icon)}<span><strong>${groups[group]}</strong><small>${esc(detail)}</small></span><b>${list.length}</b>
    </button>`;
  });
  const held = picked && orders.held.some(u => u.id === picked.id);
  const canHold = picked && (held || orders.all.some(u => u.id === picked.id));
  const nextKey = getKeybinding('nextIdle') ? formatShortcut('nextIdle') : null;
  const prevKey = getKeybinding('prevIdle') ? formatShortcut('prevIdle') : null;
  const keyHint = nextKey && prevKey
    ? `点轮巡按钮或按 ${esc(nextKey)} 切到下一名，${esc(prevKey)} 返回上一名。`
    : nextKey
      ? `点轮巡按钮或按 ${esc(nextKey)} 切到下一名。`
      : '点轮巡按钮切换待命单位（可在「设置 → 自定义快捷键」中绑定按键）。';
  return `<header><h2 id="idle-menu-title">部队轮巡</h2>
      <button type="button" class="btn btn-sm" data-act="idle-close" aria-label="关闭筛选">${uiIcon('close')}</button></header>
    <div class="idle-options">${rows.join('')}</div>
    ${canHold || orders.held.length ? `<div class="idle-marks">
      ${canHold ? `<button type="button" class="btn btn-sm" data-act="idle-hold">
        ${esc(s.unitTypes[picked.type]!.name)} ${gridLabel(picked.x, picked.y)} · ${held ? '解除留守' : '本轮留守'}</button>` : ''}
      ${orders.held.length ? '<button type="button" class="btn btn-sm" data-act="idle-release">全部解除</button>' : ''}
    </div>` : ''}
    <p>留守兵受击或附近发现新敌军时会重新加入待命。换回合或读档后清除标记。</p>
    <p>${keyHint}</p>`;
}
