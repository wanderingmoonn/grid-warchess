import { gridLabel } from '../../core/grid-label.ts';
import { createEvacPractice, type PracticeStep } from '../../core/roguelike/practice.ts';
import { MIN_EVAC_TURN } from '../../core/roguelike/runner.ts';
import { itemWithEffect } from '../../core/roguelike/items.ts';
import { resolveUnitDef } from '../../core/roguelike/packs.ts';
import { esc } from '../level-html.ts';

type Practice = ReturnType<typeof createEvacPractice>;
type PracticeView = ReturnType<Practice['view']>;

function contents(v: PracticeView): string {
  const { ready, result, step } = v;
  const atHome = step === 'camp' || step === 'home';
  const home = gridLabel(v.gate.x, v.gate.y);
  const box = gridLabel(v.chest.x, v.chest.y);
  const item = v.item ? esc(itemWithEffect(v.item)) : '';
  const button = (action: PracticeStep | 'exit' | 'reset', label: string, primary = false) =>
    `<button type="button" class="btn${primary ? ' btn-primary' : ''}" data-drill="${action}">${label}</button>`;
  const headline = {
    camp: '出城开第一箱', loot: '战利品已经入袋', gate: '谁还在城外？', home: '全员已回到城内',
    left: '只带回城内的守军', wiped: '全灭，没能撤离', safe: '全员撤离成功', equipped: '弓手已换装',
  }[step];
  const field = `<div class="evac-route" aria-label="己方城门与相邻散落箱">
    <div data-here="${atHome}"><small>城内 · ${home}</small><b>己方城门</b>
      <span>${atHome ? '◆ 民兵' : '留守 ' + ready.carried + ' 人'}</span></div>
    <span aria-hidden="true">${step === 'camp' ? '→' : '←'}</span>
    <div data-here="${!atHome}"><small>城外 · ${box}</small><b>${v.item ? '已开箱' : '一档散落箱'}</b>
      <span>${atHome ? (v.item ? '无人滞留' : '无需钥匙') : '◆ 民兵'}</span></div>
  </div>`;
  let detail = '';
  let actions = '';
  if (result) {
    const holder = result.holder && resolveUnitDef(result.holder)?.name;
    const refund = result.refund ? '（含抚恤 ' + result.refund + ' 金）' : '';
    detail = `<div class="evac-inventory">
      <b>回营 ${result.returned} 人 · 损失 ${result.lost} 人</b>
      <span>入账 ${result.gold} 金${refund} · 队员经验合计 +${result.exp}</span>
      <span>钥匙 ${result.keys} 把 · 许可 ${result.permits} 份</span>
      <strong>${holder ? esc(holder) + '携带' : '遗失'} · ${item}</strong></div>
      <p>${holder ? '装备随持有人回营。可在基地腾出空格，下次出勤再搜一箱。'
        : '没撤回的兵员和随身装备都会损失。仓库里的存货与留守兵员不受影响。'}</p>`;
    if (step === 'safe') actions += button('equipped', '把装备交给弓手', true);
    actions += button('reset', '重练一次') + button('exit', '回到基地', step !== 'safe');
  } else {
    detail = field + (item ? `<div class="evac-bag">背囊 1 / ${v.bagSize} · ${item}</div>` : '');
    switch (step) {
      case 'camp':
        detail += `<p>让一名民兵出城踩箱，同伴守在城里。每人有 ${v.bagSize} 格背囊，装备和新拾取的物品共用。</p>`;
        actions = button('loot', '移动到 ' + box + ' 开箱', true);
        break;
      case 'loot':
        detail += `<p>${esc(ready.reason)}。撤离时城中至少要有我方守军，不能有敌人。练习中敌军原地待命。</p>`;
        actions = button('gate', '跳到第 ' + MIN_EVAC_TURN + ' 回合', true);
        break;
      case 'gate':
        detail += `<p>现在撤离会带走 ${ready.carried} 人。城外的 ${ready.lost} 人和装备会留下。先回城就能一起撤离。</p>`;
        actions = button('home', '返回城门 ' + home, true) + button('left', '只撤城内 ' + ready.carried + ' 人') + button('wiped', '看看全灭的代价');
        break;
      case 'home':
        detail += `<p>城内 ${ready.carried} 人，城外 ${ready.lost} 人。已可撤离。正式出勤时，点战场顶部的「撤离」即可。</p>`;
        actions = button('safe', '撤离并查看收获', true);
        break;
    }
  }
  return `<header><div><small>撤离练习 · E1 ${esc(v.zone)} · 第 ${v.turn} 回合</small><h2 id="drill-title">${headline}</h2></div>
    ${button('exit', '退出练习')}</header>
    <div class="evac-copy" aria-live="polite">${detail}</div>
    <footer>${actions}</footer>
    <small class="evac-note">固定练习局 · 不消耗兵员或钥匙，练习收获不入库。</small>`;
}

export function openEvacPractice(trigger: HTMLElement): void {
  const doc = trigger.ownerDocument;
  const modal = doc.createElement('dialog');
  modal.className = 'evac-practice';
  modal.setAttribute('aria-labelledby', 'drill-title');
  let practice: Practice;
  function close() {
    modal.close?.();
    modal.remove();
    trigger.focus({ preventScroll: true });
  }
  function draw(view: PracticeView) {
    modal.dataset.stage = view.step;
    modal.innerHTML = contents(view);
    modal.scrollTop = 0;
    modal.querySelector<HTMLElement>('.btn-primary')?.focus({ preventScroll: true });
  }
  function act(action: string) {
    try {
      if (action === 'reset') {
        practice = createEvacPractice();
        draw(practice.view());
      } else if (action === 'exit') close();
      else draw(practice.advance(action as PracticeStep));
    } catch {
      modal.innerHTML = '<p role="alert">练习未能继续，真实仓库没有变化。</p><button type="button" class="btn" data-drill="exit">回到基地</button>';
      modal.querySelector('button')?.focus();
    }
  }
  modal.addEventListener('click', e => {
    const action = (e.target as Element).closest<HTMLElement>('[data-drill]')?.dataset.drill;
    if (action) act(action);
  });
  modal.addEventListener('cancel', e => { e.preventDefault(); close(); });
  modal.addEventListener('keydown', e => {
    e.stopPropagation();
    if (e.key === 'Escape') { e.preventDefault(); close(); }
  });
  doc.body.append(modal);
  if (modal.showModal) modal.showModal();
  else modal.setAttribute('open', '');
  act('reset');
}
