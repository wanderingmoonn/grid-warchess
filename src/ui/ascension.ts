import { ascensionSources } from '../core/gods/actions.ts';
import { ASCEND_PRICE, ASCEND_RULE, ascensionGain } from '../core/gods/data.ts';
import { faith, titleOf } from '../core/gods/faith.ts';
import { gridLabel } from '../core/grid-label.ts';
import type { GameState, Unit } from '../core/types.ts';

/** 勾选只更新本地预览。确认时一次提交单位名单，不提交价格、信仰或加成。 */
export function chooseOfferings(s: GameState, altar: Unit, chosen: Unit, commit: (ids: string[]) => void) {
  const sources = ascensionSources(s, altar, chosen)
    .sort((a, b) => b.points - a.points || a.unit.y - b.unit.y || a.unit.x - b.unit.x);
  const total = faith(s, altar.owner);
  const dialog = document.createElement('dialog');
  dialog.className = 'ascension';
  dialog.setAttribute('aria-labelledby', 'ascension-title');
  dialog.innerHTML = `
    <header><h2 id="ascension-title"></h2><span>飞行 · 保留技能</span></header>
    <p>${ASCEND_RULE}</p>
    <div class="ascension-select"><b>选择献祭对象</b><button class="btn" type="button" data-toggle>全选</button></div>
    <div class="ascension-sources"></div>
    <div class="ascension-preview" aria-live="polite">
      <div><b></b><span></span></div>
      <div>${['生命','攻击','移动','射程'].map(key => '<span>' + key + '<strong></strong></span>').join('')}</div>
    </div>
    <p class="ascension-warning">确认后摧毁勾选的单位和建筑，不返金、不能复生。</p>
    <footer><button class="btn" type="button" data-cancel>取消</button>
    <button class="btn" type="button" data-commit disabled></button></footer>`;
  dialog.querySelector('h2')!.textContent = `${titleOf(s, chosen)} · ${gridLabel(chosen.x, chosen.y)} 登神`;
  const list = dialog.querySelector<HTMLElement>('.ascension-sources')!;
  const boxes = sources.map(({ unit, points }) => {
    const label = document.createElement('label');
    const box = document.createElement('input');
    box.type = 'checkbox';
    const name = document.createElement('span');
    name.textContent = titleOf(s, unit) + ' ' + gridLabel(unit.x, unit.y);
    const amount = document.createElement('b');
    amount.textContent = '−' + points;
    label.append(box, name, amount);
    list.append(label);
    return box;
  });
  if (!boxes.length) list.textContent = '没有可献祭的己方信仰来源。';
  const toggle = dialog.querySelector<HTMLButtonElement>('[data-toggle]')!;
  toggle.disabled = !boxes.length;
  const confirm = dialog.querySelector<HTMLButtonElement>('[data-commit]')!;
  const preview = dialog.querySelector<HTMLElement>('.ascension-preview')!;
  const selected = () => sources.filter((_, i) => boxes[i]!.checked);
  function refresh() {
    const picked = selected();
    const loss = picked.reduce((n, v) => n + v.points, 0);
    const gain = ascensionGain(loss);
    preview.querySelector('b')!.textContent = `信仰 ${total} → ${total - loss}`;
    preview.querySelector('span')!.textContent = `献祭 ${loss} 点`;
    const values = [gain.hp, gain.atk, gain.move, gain.range];
    preview.querySelectorAll('strong').forEach((el, i) => { el.textContent = '+' + values[i]; });
    toggle.textContent = boxes.length && picked.length === boxes.length ? '清空' : '全选';
    confirm.disabled = !picked.length;
    confirm.textContent = picked.length ? `摧毁 ${picked.length} 个并登神 · ${ASCEND_PRICE} 金` : `登神 · ${ASCEND_PRICE} 金`;
  }
  list.addEventListener('change', refresh);
  toggle.onclick = () => {
    const check = boxes.some(box => !box.checked);
    for (const box of boxes) box.checked = check;
    refresh();
  };
  dialog.querySelector<HTMLButtonElement>('[data-cancel]')!.onclick = () => dialog.close();
  confirm.onclick = () => {
    const ids = selected().map(({ unit }) => unit.id);
    if (!ids.length || !dialog.open) return;
    dialog.close();
    commit(ids);
  };
  dialog.addEventListener('keydown', e => e.stopPropagation());
  dialog.addEventListener('click', e => {
    e.stopPropagation();
    if (e.target !== dialog) return;
    const b = dialog.getBoundingClientRect();
    if (e.clientX < b.left || e.clientX > b.right || e.clientY < b.top || e.clientY > b.bottom) dialog.close();
  });
  dialog.addEventListener('close', () => dialog.remove(), { once: true });
  refresh();
  document.body.append(dialog);
  dialog.showModal();
}
